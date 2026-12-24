-- 0119 (24/12/2026) — MCP Q2: l'elenco dei progetti porta la DATA DELL'EVENTO, `ha_scheda`, una finestra «dal/al» e un cursore.
--
-- REGOLA DELLA DATA (una sola, in queste funzioni: la riusa anche Q3 «prossimi eventi»; vedi lotti_cartellina/Q3_PROSSIMI_EVENTI.md § 2):
--   · data del documento = `evDate` della scena dell'alternativa ATTIVA (stessa logica di `sch_riempi`: la scena con id = `active`, altrimenti la prima),
--     solo se ha la forma AAAA-MM-GG ed è una data vera; altrimenti nulla;
--   · data della scheda = la prima riga della sezione `info` che comincia con «Data: GG/MM/AAAA» (il resto della riga, es. «(domenica)», si ignora), se è una data vera;
--   · uguali → quella, fonte `documento+scheda`; ce n'è una sola → quella, con la sua fonte; DIVERSE → `data` nulla e `date_discordi {documento, scheda}`:
--     MAI scegliere (regola di Simone «fonti discordi = si chiede»);
--   · ora: stessa regola con `evTime` e la riga `Ora:` (HH:MM o HH.MM), `ore_discordi`;
--   · il TITOLO del progetto non si usa mai.
--   `ev_in_finestra`: l'evento è nella finestra se la sua data c'è e cade dentro, oppure (date discordi) se una delle due cade dentro; senza data non è mai dentro.
--
-- `mcp_elenco_per(p_uid, p_cerca, p_dal, p_al, p_cursore)`: stesso ordine di prima (più recente per primo, poi id); in più, per ogni progetto, `data` / `fonte_data` / `date_discordi`,
-- `ora` / `fonte_ora` / `ore_discordi` (nomi interni: la funzione MCP li presenta) e `ha_scheda` (la scheda ha almeno una revisione con contenuto). Con `p_dal`/`p_al` restano i soli
-- progetti con un evento nella finestra (`totale` conta quelli). `prossimo_cursore` c'è se restano altri progetti dopo i 50 mostrati; forma «<microsecondi>_<id>», opaca.
-- Cambia la FIRMA: le tre funzioni vecchie (`mcp_elenco_per(uuid,text)`, `mcp_elenco(text,text)`, `mcp_utente_elenco(text)`) sono sostituite da quelle con i parametri nuovi,
-- tutti con valore di serie: la Edge Function di prima (`p_chiave`, `p_cerca`) continua a funzionare identica.
-- RITORNO INDIETRO (in quest'ordine):
--   1. rimettere la versione precedente della Edge Function `mcp` (chiama `mcp_elenco` con i soli `p_chiave`, `p_cerca`);
--   2. `drop function public.mcp_utente_elenco(text, date, date, text), public.mcp_elenco(text, text, date, date, text), public.mcp_elenco_per(uuid, text, date, date, text);`
--      (senza questo drop la chiamata a 2 argomenti resta ambigua fra la firma vecchia e quella nuova);
--   3. rimettere i corpi delle tre funzioni della 0104 (`mcp_elenco_per(uuid, text)`, `mcp_elenco(text, text)`, `mcp_utente_elenco(text)`) con i loro revoke/grant;
--   4. `drop function public.ev_evento(jsonb, text), public.ev_in_finestra(jsonb, date, date), public.ev_ora_scheda(text), public.ev_data_scheda(text), public.ev_ora_doc(jsonb),
--      public.ev_data_doc(jsonb), public.ev_stato_attivo(jsonb), public.mcp_elenco_voce(uuid, text, timestamptz, timestamptz, boolean, jsonb, boolean);`
set lock_timeout = '5s';

-- ═══════════════════════════════════════════════ 1. la regola della data
create or replace function public.ev_stato_attivo(p_doc jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select case
    when jsonb_typeof(p_doc -> 'variants') = 'array' and jsonb_array_length(p_doc -> 'variants') > 0 then
      coalesce((select z.val -> 'state' from jsonb_array_elements(p_doc -> 'variants') z(val)
                 where jsonb_typeof(p_doc -> 'active') = 'string' and z.val ->> 'id' = p_doc ->> 'active' limit 1),
               p_doc -> 'variants' -> 0 -> 'state')
    when jsonb_typeof(p_doc) = 'object' then p_doc
  end
$$;

create or replace function public.ev_data_doc(p_doc jsonb)
returns date language plpgsql immutable set search_path = '' as $$
declare v jsonb := public.ev_stato_attivo(p_doc) -> 'evDate'; s text;
begin
  if jsonb_typeof(v) is distinct from 'string' then return null; end if;
  s := v #>> '{}';
  if s !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return null; end if;
  return make_date(substr(s, 1, 4)::integer, substr(s, 6, 2)::integer, substr(s, 9, 2)::integer);
exception when others then return null;   -- mese o giorno che non esistono
end $$;

create or replace function public.ev_ora_doc(p_doc jsonb)
returns text language sql immutable set search_path = '' as $$
  select split_part(public.sch_ora(public.ev_stato_attivo(p_doc) -> 'evTime'), ' ', 1)   -- «18:30 (TBC)» → «18:30»; ora non valida → vuota → null sotto
$$;

create or replace function public.ev_data_scheda(p_info text)
returns date language plpgsql immutable set search_path = '' as $$
declare m text[];
begin
  -- 'n': ^ vale a inizio di ogni riga; si guarda la PRIMA riga «Data:» e basta
  m := regexp_match(coalesce(p_info, ''), '^[ \t]*Data[ \t]*:[ \t]*([0-9]{1,2})/([0-9]{1,2})/([0-9]{4})', 'ni');
  if m is null then return null; end if;
  return make_date(m[3]::integer, m[2]::integer, m[1]::integer);
exception when others then return null;
end $$;

create or replace function public.ev_ora_scheda(p_info text)
returns text language plpgsql immutable set search_path = '' as $$
declare m text[];
begin
  m := regexp_match(coalesce(p_info, ''), '^[ \t]*Ora[ \t]*:[ \t]*([0-9]{1,2})(?:[:.]([0-9]{2}))?', 'ni');
  if m is null then return null; end if;
  return split_part(public.sch_ora(to_jsonb(m[1] || ':' || coalesce(m[2], '00'))), ' ', 1);
end $$;

-- l'evento di un progetto: documento (alternativa attiva) + riga «Data:» / «Ora:» della sezione Info della scheda (testo, o nullo se la scheda non c'è)
create or replace function public.ev_evento(p_doc jsonb, p_info text)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  dd date := public.ev_data_doc(p_doc); ds date := public.ev_data_scheda(p_info);
  od text := nullif(public.ev_ora_doc(p_doc), ''); os text := nullif(public.ev_ora_scheda(p_info), '');
  o jsonb := '{}'::jsonb;
begin
  if dd is not null and ds is not null and dd <> ds then
    o := o || jsonb_build_object('data', null, 'date_discordi', jsonb_build_object('documento', dd, 'scheda', ds));
  else
    o := o || jsonb_build_object('data', coalesce(dd, ds),
      'fonte_data', case when dd is not null and ds is not null then 'documento+scheda' when dd is not null then 'documento' when ds is not null then 'scheda' end);
  end if;
  if od is not null and os is not null and od <> os then
    o := o || jsonb_build_object('ora', null, 'ore_discordi', jsonb_build_object('documento', od, 'scheda', os));
  else
    o := o || jsonb_build_object('ora', coalesce(od, os),
      'fonte_ora', case when od is not null and os is not null then 'documento+scheda' when od is not null then 'documento' when os is not null then 'scheda' end);
  end if;
  return o;
end $$;

-- l'evento (risposta di ev_evento) cade nella finestra [p_dal, p_al]? Un estremo nullo = aperto da quella parte. Date discordi: dentro se UNA delle due è dentro. Senza data: mai.
create or replace function public.ev_in_finestra(p_ev jsonb, p_dal date, p_al date)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(bool_or(d is not null and (p_dal is null or d >= p_dal) and (p_al is null or d <= p_al)), false)
    from (select (p_ev ->> 'data')::date as d
          union all select (p_ev #>> '{date_discordi,documento}')::date
          union all select (p_ev #>> '{date_discordi,scheda}')::date) q
$$;

-- ═══════════════════════════════════════════════ 2. l'elenco
-- una voce dell'elenco: i campi di sempre + l'evento (`data`, `fonte_data`, `date_discordi`, `ora`, `fonte_ora`, `ore_discordi`) + `ha_scheda`
create or replace function public.mcp_elenco_voce(p_id uuid, p_titolo text, p_agg timestamptz, p_creato timestamptz, p_bloccato boolean, p_ev jsonb, p_ha_scheda boolean)
returns jsonb language sql immutable security definer set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object('id', p_id, 'titolo', left(p_titolo, 120), 'aggiornato_il', p_agg, 'creato_il', p_creato, 'bloccato', coalesce(p_bloccato, false),
           'ha_scheda', coalesce(p_ha_scheda, false)) || coalesce(p_ev, '{}'::jsonb))
$$;

drop function if exists public.mcp_utente_elenco(text);
drop function if exists public.mcp_elenco(text, text);
drop function if exists public.mcp_elenco_per(uuid, text);

create or replace function public.mcp_elenco_per(p_uid uuid, p_cerca text default null, p_dal date default null, p_al date default null, p_cursore text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_q text := left(btrim(regexp_replace(coalesce(p_cerca, ''), '[[:cntrl:]]', ' ', 'g')), 60);
  v_like text;
  v_tot integer;
  v_elenco jsonb;
  v_n integer;
  v_cur_t timestamptz;
  v_cur_id uuid;
  v_prossimo text;
begin
  -- la ricerca è testo semplice: % _ \ non hanno significato speciale
  v_like := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  if p_dal is not null and p_al is not null and p_dal > p_al then return jsonb_build_object('ok', false, 'errore', 'finestra_non_valida'); end if;
  if p_cursore is not null then
    begin
      if p_cursore !~ '^[0-9]{1,18}_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'cursore'; end if;
      v_cur_t := timestamptz 'epoch' + split_part(p_cursore, '_', 1)::bigint * interval '1 microsecond';
      v_cur_id := split_part(p_cursore, '_', 2)::uuid;
    exception when others then return jsonb_build_object('ok', false, 'errore', 'cursore_non_valido');
    end;
  end if;

  if p_dal is null and p_al is null then
    select count(*) into v_tot from public.stageplot_projects p
      where p.user_id = p_uid and p.deleted_at is null and (v_q = '' or p.title ilike v_like escape '\');
    -- 51 chiavi (senza il documento), poi si legge il documento solo dei 50 che escono; la 51ª dice solo che c'è una pagina dopo
    with k as (select p.id, p.updated_at from public.stageplot_projects p
                where p.user_id = p_uid and p.deleted_at is null and (v_q = '' or p.title ilike v_like escape '\')
                  and (v_cur_id is null or (p.updated_at < v_cur_t or (p.updated_at = v_cur_t and p.id > v_cur_id)))
                order by p.updated_at desc, p.id limit 51),
         pag as (select id, updated_at from k order by updated_at desc, id limit 50)
    select (select count(*) from k),
           coalesce(jsonb_agg(public.mcp_elenco_voce(s.id, s.title, s.updated_at, s.created_at, s.is_locked,
                      public.ev_evento(s.data, i.testo), exists (select 1 from public.stageplot_schede sc where sc.project_id = s.id and sc.revisione > 0))
                    order by s.updated_at desc, s.id), '[]'::jsonb)
      into v_n, v_elenco
      from pag join public.stageplot_projects s on s.id = pag.id
      left join public.stageplot_scheda_sezioni i on i.project_id = s.id and i.sezione = 'info';
    if v_n > 50 then
      select (extract(epoch from q.updated_at) * 1000000)::bigint::text || '_' || q.id::text into v_prossimo
        from (select updated_at, id from (select p.updated_at, p.id from public.stageplot_projects p
                where p.user_id = p_uid and p.deleted_at is null and (v_q = '' or p.title ilike v_like escape '\')
                  and (v_cur_id is null or (p.updated_at < v_cur_t or (p.updated_at = v_cur_t and p.id > v_cur_id)))
                order by p.updated_at desc, p.id limit 50) z order by updated_at asc, id desc limit 1) q;
    end if;
  else
    -- con la finestra bisogna leggere la data di TUTTI i progetti del titolare (poi si prendono i primi 50 della pagina)
    with t as (select p.id, p.title, p.updated_at, p.created_at, p.is_locked, e.ev,
                      exists (select 1 from public.stageplot_schede sc where sc.project_id = p.id and sc.revisione > 0) as ha
                 from public.stageplot_projects p
                 left join public.stageplot_scheda_sezioni i on i.project_id = p.id and i.sezione = 'info'
                 cross join lateral (select public.ev_evento(p.data, i.testo) as ev) e
                where p.user_id = p_uid and p.deleted_at is null and (v_q = '' or p.title ilike v_like escape '\')
                  and public.ev_in_finestra(e.ev, p_dal, p_al)),
         pag as (select * from t where (v_cur_id is null or (t.updated_at < v_cur_t or (t.updated_at = v_cur_t and t.id > v_cur_id))) order by t.updated_at desc, t.id limit 51)
    select (select count(*) from t),
           (select count(*) from pag),
           coalesce((select jsonb_agg(public.mcp_elenco_voce(x.id, x.title, x.updated_at, x.created_at, x.is_locked, x.ev, x.ha) order by x.updated_at desc, x.id)
                       from (select * from pag order by updated_at desc, id limit 50) x), '[]'::jsonb),
           (select (extract(epoch from y.updated_at) * 1000000)::bigint::text || '_' || y.id::text
              from (select * from pag order by updated_at desc, id limit 50) y order by y.updated_at asc, y.id desc limit 1)
      into v_tot, v_n, v_elenco, v_prossimo;
    if v_n <= 50 then v_prossimo := null; end if;
  end if;
  return jsonb_strip_nulls(jsonb_build_object('ok', true, 'totale', v_tot, 'progetti', v_elenco, 'prossimo_cursore', v_prossimo));
end $$;

create or replace function public.mcp_elenco(p_chiave text, p_cerca text default null, p_dal date default null, p_al date default null, p_cursore text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb;
begin
  v_a := public.mcp_chiave_apri(p_chiave);
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  return public.mcp_elenco_per((v_a ->> 'user_id')::uuid, p_cerca, p_dal, p_al, p_cursore);
end $$;

create or replace function public.mcp_utente_elenco(p_cerca text default null, p_dal date default null, p_al date default null, p_cursore text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb;
begin
  v_a := public.mcp_utente_apri();
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  return public.mcp_elenco_per((v_a ->> 'user_id')::uuid, p_cerca, p_dal, p_al, p_cursore);
end $$;

-- ═══════════════════════════════════════════════ 3. permessi (come la 0104)
revoke all on function public.ev_stato_attivo(jsonb) from public, anon, authenticated;
grant execute on function public.ev_stato_attivo(jsonb) to service_role;
revoke all on function public.ev_data_doc(jsonb) from public, anon, authenticated;
grant execute on function public.ev_data_doc(jsonb) to service_role;
revoke all on function public.ev_ora_doc(jsonb) from public, anon, authenticated;
grant execute on function public.ev_ora_doc(jsonb) to service_role;
revoke all on function public.ev_data_scheda(text) from public, anon, authenticated;
grant execute on function public.ev_data_scheda(text) to service_role;
revoke all on function public.ev_ora_scheda(text) from public, anon, authenticated;
grant execute on function public.ev_ora_scheda(text) to service_role;
revoke all on function public.ev_evento(jsonb, text) from public, anon, authenticated;
grant execute on function public.ev_evento(jsonb, text) to service_role;
revoke all on function public.ev_in_finestra(jsonb, date, date) from public, anon, authenticated;
grant execute on function public.ev_in_finestra(jsonb, date, date) to service_role;
revoke all on function public.mcp_elenco_voce(uuid, text, timestamptz, timestamptz, boolean, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.mcp_elenco_voce(uuid, text, timestamptz, timestamptz, boolean, jsonb, boolean) to service_role;
revoke all on function public.mcp_elenco_per(uuid, text, date, date, text) from public, anon, authenticated;
grant execute on function public.mcp_elenco_per(uuid, text, date, date, text) to service_role;
-- con la chiave: la Edge Function le chiama con la sola chiave pubblica del sito, come prima
revoke all on function public.mcp_elenco(text, text, date, date, text) from public, anon, authenticated;
grant execute on function public.mcp_elenco(text, text, date, date, text) to anon, authenticated, service_role;
-- con il token OAuth: solo chi ha un account
revoke all on function public.mcp_utente_elenco(text, date, date, text) from public, anon, authenticated;
grant execute on function public.mcp_utente_elenco(text, date, date, text) to authenticated, service_role;
