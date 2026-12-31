-- 0164_app_lettura.sql · 30/12/2026 · le app (iPhone, orologio, widget, Android): i concerti PROPRI in una lettura sola
--
-- Che cosa aggiunge: due funzioni che leggono e basta (`stable`: Postgres stesso rifiuta una scrittura). Nessuna tabella, nessun dato cambiato, nessuna funzione di prima toccata.
--   `app_leggi_per(utente, dal, al, solo)` → i concerti dell'utente nella finestra, con le sezioni, la scaletta, l'organico, gli elementi del palco e i collaboratori. La chiama solo la
--                                             Edge Function `app-leggi`, con la chiave di servizio: chi è l'utente lo dice il suo token, verificato là.
--   `app_concerto(progetto)`               → il corpo di un concerto; nessuno la può chiamare da fuori, nemmeno la chiave di servizio.
-- I concerti ALTRUI non passano di qui: li dà `cnd_dati`, con l'appartenenza e il filtro della condivisione.
-- Leggere non crea la scheda: dove manca, il testo di partenza si ricava dal documento (`sch_seed`, `sp_calcola`) e non si salva.
--
-- RITORNO INDIETRO: togliere la funzione `app-leggi`, poi `drop function public.app_leggi_per(uuid, date, date, uuid), public.app_concerto(uuid);`. Nessun dato cambia.
set lock_timeout = '5s';

create or replace function public.app_concerto(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c record; v_st jsonb; v_sez jsonb; v_rev integer; v_vers jsonb; v_cond jsonb := '[]'::jsonb; v_spazi boolean := public.sp_attivo(); v_sc jsonb; v_org jsonb;
begin
  select p.id, p.user_id, p.title, p.updated_at, p.data into c from public.stageplot_projects p where p.id = p_id and p.deleted_at is null;
  if not found then return null; end if;
  v_st := public.ev_stato_attivo(c.data);
  select h.revisione into v_rev from public.stageplot_schede h where h.project_id = p_id;
  if found then select coalesce(jsonb_object_agg(s.sezione, s.testo), '{}'::jsonb) into v_sez from public.stageplot_scheda_sezioni s
                 where s.project_id = p_id and s.sezione in ('info', 'convocazioni', 'pasti', 'logistica', 'note');
  else v_sez := public.sch_seed(v_st) - 'scaletta' - 'organico'; end if;
  -- gli spazi se ci sono e sono accesi, altrimenti ricavati dal testo o dal documento, senza salvarli
  if v_spazi then
    select x.dati into v_sc from public.stageplot_spazi x where x.project_id = p_id and x.spazio = 'scaletta';
    select x.dati into v_org from public.stageplot_spazi x where x.project_id = p_id and x.spazio = 'organico';
  end if;
  v_sc := coalesce(v_sc, public.sp_calcola(p_id, 'scaletta')); v_org := coalesce(v_org, public.sp_calcola(p_id, 'organico'));
  if jsonb_typeof(c.data -> 'variants') = 'array' then
    select coalesce(jsonb_agg(jsonb_build_object('id', z.v ->> 'id', 'nome', left(coalesce(z.v ->> 'name', ''), 120), 'attiva', z.v ->> 'id' is not distinct from a.id,
                                                 'w', z.v -> 'state' -> 'stage' -> 'w', 'd', z.v -> 'state' -> 'stage' -> 'd') order by z.o), '[]'::jsonb) into v_vers
      from jsonb_array_elements(c.data -> 'variants') with ordinality z(v, o)
     cross join (select coalesce((select y ->> 'id' from jsonb_array_elements(c.data -> 'variants') y where y ->> 'id' = c.data ->> 'active' limit 1), c.data -> 'variants' -> 0 ->> 'id') as id) a
     where jsonb_typeof(z.v) = 'object' and jsonb_typeof(z.v -> 'state') = 'object' and jsonb_typeof(z.v -> 'id') = 'string';
  else v_vers := jsonb_build_array(jsonb_build_object('id', '', 'nome', '', 'attiva', true, 'w', v_st -> 'stage' -> 'w', 'd', v_st -> 'stage' -> 'd')); end if;
  if public.cnd_attivo_per(c.user_id) then
    select coalesce(jsonb_agg(jsonb_build_object('id', y.id, 'email', y.email, 'nome', case when y.stato = 'attivo' then public.cnd_titolare(y.user_id) ->> 'nome' end, 'livello', y.livello, 'parti', to_jsonb(y.parti), 'stato', y.stato) order by y.creato_il, y.id), '[]'::jsonb)
      into v_cond from public.stageplot_condivisi y where y.project_id = p_id and (y.stato = 'attivo' or y.stato = 'invitato' and y.scade_il > now());
  end if;
  return jsonb_build_object('id', c.id, 'titolo', c.title, 'modificato', c.updated_at, 'revisione', coalesce(v_rev, 0), 'evento', public.ev_evento(c.data, v_sez ->> 'info'),
    'luogo', coalesce(nullif(public.sch_t(v_st -> 'luogo', 120), ''), (regexp_match(v_sez ->> 'info', '^[ \t]*Luogo[ \t]*:[ \t]*(.+?)[ \t]*$', 'ni'))[1]),
    'ev_date', v_st -> 'evDate', 'ev_time', v_st -> 'evTime', 'sezioni', v_sez, 'scaletta', v_sc -> 'voci', 'organico', v_org -> 'persone', 'versioni', v_vers,
    'elementi', (select coalesce(jsonb_agg(e.v - array['cust', 'img', 'foto'] order by e.o), '[]'::jsonb) from jsonb_array_elements(case when jsonb_typeof(v_st -> 'items') = 'array' then v_st -> 'items' else '[]'::jsonb end) with ordinality e(v, o) where jsonb_typeof(e.v) = 'object'),
    'collaboratori', v_cond);
end $$;

create or replace function public.app_leggi_per(p_uid uuid, p_dal date, p_al date, p_solo uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_out jsonb;
begin
  if p_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  with mie as materialized (
    select p.id, p.title, p.updated_at, e.ev from public.stageplot_projects p
      left join public.stageplot_scheda_sezioni i on i.project_id = p.id and i.sezione = 'info'
     cross join lateral (select public.ev_evento(p.data, i.testo) as ev) e
     where p.user_id = p_uid and p.deleted_at is null and (p_solo is null or p.id = p_solo)
     order by p.updated_at desc, p.id limit 1000
  ), dentro as (
    select m.*, row_number() over (order by m.ev ->> 'data', m.ev ->> 'ora' nulls first, m.id) as r from mie m
     where m.ev ->> 'data' is not null and (p_solo is not null or public.ev_in_finestra(m.ev, p_dal, p_al))
  ), senza as (
    select m.*, row_number() over (order by m.updated_at desc, m.id) as r from mie m
     where m.ev ->> 'data' is null and (p_solo is not null or not m.ev ? 'date_discordi' or public.ev_in_finestra(m.ev, p_dal, p_al))
  )
  select jsonb_build_object('ok', true, 'titolare', (select public.cnd_titolare(p_uid)), 'condivisi', public.cnd_attivo_per(p_uid), 'in_piu', (select count(*) > 40 from dentro),
      'concerti', (select coalesce(jsonb_agg(public.app_concerto(d.id) order by d.r), '[]'::jsonb) from dentro d where d.r <= 40),
      'senza_giorno', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'titolo', s.title, 'due_date', s.ev ? 'date_discordi') order by s.r), '[]'::jsonb) from senza s where s.r <= 20)) into v_out;
  return v_out;
end $$;

-- una funzione nuova nasce aperta a tutti: si chiude e si riapre solo alla chiave di servizio
revoke all on function public.app_concerto(uuid) from public, anon, authenticated, service_role;
revoke all on function public.app_leggi_per(uuid, date, date, uuid) from public, anon, authenticated, service_role;
grant execute on function public.app_leggi_per(uuid, date, date, uuid) to service_role;
