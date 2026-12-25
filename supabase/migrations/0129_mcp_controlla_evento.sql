-- 0129 (25/12/2026; numero PROVVISORIO: il definitivo lo dà l'ordine di merge) — MCP L9a: lo strumento `controlla_evento` (sola lettura, «cosa manca per sabato?»).
-- Progetto: analisi/2026-12-21_MCP/L9_PROGETTO.md (§ 3-4). Il controllo vero sta nel server TypeScript (`mcp-punti.ts`, puro): qui il database dà SOLO i dati, in una chiamata.
--
--  1. `ce_dati_per(uid, dal, al, id)`: con `p_id` un progetto del titolare (qualunque data), senza `p_id` gli eventi del titolare nella finestra `[dal, al]` (al massimo 5, nell'ordine
--     di `pe_eventi_per`; `altri` = quanti oltre). Per ogni evento: l'evento di `ev_evento` (regola della data della 0119), titolo e luogo come `pe_eventi_per` (oscurati), le nove sezioni della scheda
--     con il testo OSCURATO da `sch_maschera` (la scheda si apre con `sch_assicura`, come `leggi_scheda`), la SCENA ATTIVA presa da `mcp_leggi_per` (0127: mai una seconda lettura del documento)
--     e `dal_luogo` (sostituto di L8: post-concerto e note di altri progetti PASSATI DELLO STESSO TITOLARE con lo stesso luogo, massimo 3; ricerca per radice della 0118 su due parole del luogo).
--     Mai il Cestino, mai altri account. NON legge l'orologio: `p_dal`/`p_al` li passa il server (giorno operativo di Roma).
--  2. Porte: `mcp_controlla_evento` (chiave `spk_`) e `mcp_utente_controlla_evento` (token OAuth, nell'elenco `sicurezza.oauth_ammessi()`, che si AMPLIA senza riscriverlo). Peso 2 nel conteggio per minuto.
--
-- RITORNO INDIETRO (in quest'ordine):
--   1. rimettere la versione precedente della Edge Function `mcp` (non chiama le RPC nuove);
--   2. togliere dall'elenco la voce: do $r$ declare v text[] := array_remove(sicurezza.oauth_ammessi(), 'POST /rpc/mcp_utente_controlla_evento');
--        begin execute format('create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable set search_path = %L as $f$ select %L::text[] $f$', '', v); end $r$;
--   3. drop function public.mcp_utente_controlla_evento(date, date, uuid), public.mcp_controlla_evento(text, date, date, uuid), public.ce_dati_per(uuid, date, date, uuid);
set lock_timeout = '5s';

-- ═══════════════════════════════════════════════ 1. il corpo comune (`p_uid` è l'account già verificato: mai un parametro dell'API)
create or replace function public.ce_dati_per(p_uid uuid, p_dal date, p_al date, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_tutti jsonb; v_in integer; v_eventi jsonb := '[]'::jsonb; r record; v_sez jsonb; v_pal jsonb; v_lp jsonb; v_sc jsonb; v_att text;
  v_tok text[]; v_rad text[]; v_data date;
begin
  if p_id is null and (p_dal is null or p_al is null or p_dal > p_al or p_al - p_dal > 30) then
    return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('finestra: da 1 a 31 giorni'));
  end if;

  -- UNA sola lettura dei documenti (la parte pesante), come `pe_eventi_per`: con `p_id` solo quel progetto, senza solo i progetti del titolare non nel Cestino
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'titolo', p.title, 'ev', e.ev,
                  'luogo', coalesce(nullif(public.sch_t(public.ev_stato_attivo(p.data) -> 'luogo', 120), ''),
                                    (regexp_match(i.testo, '^[ \t]*Luogo[ \t]*:[ \t]*(.+?)[ \t]*$', 'ni'))[1]))), '[]'::jsonb)
    into v_tutti
    from public.stageplot_projects p
    left join public.stageplot_scheda_sezioni i on i.project_id = p.id and i.sezione = 'info'
    cross join lateral (select public.ev_evento(p.data, i.testo) as ev) e
   where p.user_id = p_uid and p.deleted_at is null and (p_id is null or p.id = p_id);

  if p_id is not null then
    if jsonb_array_length(v_tutti) = 0 then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
    v_in := 1;
  else
    select count(*) filter (where public.ev_in_finestra(x.ev, p_dal, p_al)) into v_in
      from jsonb_to_recordset(v_tutti) as x(id uuid, titolo text, ev jsonb, luogo text);
  end if;

  for r in
    select x.id, x.titolo, x.ev, x.luogo
      from jsonb_to_recordset(v_tutti) as x(id uuid, titolo text, ev jsonb, luogo text)
     where p_id is not null or public.ev_in_finestra(x.ev, p_dal, p_al)
     order by coalesce((x.ev ->> 'data')::date, (select min(d) from unnest(array[(x.ev #>> '{date_discordi,documento}')::date, (x.ev #>> '{date_discordi,scheda}')::date]) d where p_id is not null or d between p_dal and p_al)),
              coalesce(x.ev ->> 'ora', '99:99'), x.id
     limit 5
  loop
    -- la scheda (nove sezioni, testo oscurato): si apre come fa `leggi_scheda`; senza scheda utilizzabile resta vuota
    v_sez := '{}'::jsonb;
    if public.sch_assicura(p_uid, r.id) then
      select coalesce(jsonb_object_agg(s.sezione, public.sch_maschera(s.testo)), '{}'::jsonb) into v_sez
        from public.stageplot_scheda_sezioni s where s.project_id = r.id;
    end if;

    -- la scena attiva dal risultato di `mcp_leggi_per` (ultima definizione 0127): quella con l'id di `attiva`, altrimenti la prima
    v_pal := public.mcp_leggi_per(p_uid, r.id);
    v_att := v_pal ->> 'attiva';
    v_sc := null;
    if (v_pal ->> 'ok')::boolean is true and jsonb_typeof(v_pal -> 'scene') = 'array' then
      select z.val into v_sc from jsonb_array_elements(v_pal -> 'scene') with ordinality as z(val, o)
       where v_att is null or z.val ->> 'id' = v_att order by z.o limit 1;
    end if;

    -- dal_luogo: altri progetti PASSATI dello stesso titolare con lo stesso luogo (le due parole più lunghe del luogo, senza «teatro», «comunale», «piazza», «via»…, cifre escluse)
    v_lp := '[]'::jsonb;
    v_data := coalesce((r.ev ->> 'data')::date, (r.ev #>> '{date_discordi,documento}')::date, (r.ev #>> '{date_discordi,scheda}')::date);
    if coalesce(r.luogo, '') <> '' and v_data is not null then
      select array_agg(w order by char_length(w) desc, w) into v_tok
        from (select w from (select distinct w from regexp_split_to_table(regexp_replace(public.sch_fold(r.luogo), '[^a-z]+', ' ', 'g'), ' ') w
               where char_length(w) >= 4 and w not in ('teatro', 'comunale', 'piazza', 'via', 'viale', 'corso', 'largo', 'sala', 'palazzo', 'auditorium', 'chiesa', 'della', 'delle', 'degli', 'dello')) d
               order by char_length(w) desc, w limit 2) q;
      if v_tok is not null and cardinality(v_tok) > 0 then
        select array_agg(public.sch_radice(t)) into v_rad from unnest(v_tok) t;
        select coalesce(jsonb_agg(jsonb_build_object('data', y.data, 'sezione', y.sezione, 'estratto', y.estratto) order by y.d desc, y.sezione), '[]'::jsonb) into v_lp from (
          select z.d, to_char(z.d, 'YYYY-MM-DD') as data, z.sezione, left(replace(z.t, E'\n', ' '), 300) as estratto
            from (
              select public.ev_data_scheda(i.testo) as d, s.sezione,
                     case when s.sezione = 'note'
                          then (select string_agg(l, E'\n') from (select l from regexp_split_to_table(public.sch_maschera(s.testo), E'\n') l
                                 where public.sch_fold(l) ~ '(da chiarire|da verificare|da confermare|discord|problem)' limit 2) q2)
                          else btrim(public.sch_maschera(s.testo)) end as t
                from public.stageplot_projects p2
                join public.stageplot_scheda_sezioni i on i.project_id = p2.id and i.sezione = 'info'
                join public.stageplot_scheda_sezioni s on s.project_id = p2.id and s.sezione in ('post_concerto', 'note')
               where p2.user_id = p_uid and p2.deleted_at is null and p2.id <> r.id and s.user_id = p_uid
                 and not exists (select 1 from unnest(v_rad) t where strpos(public.sch_fold(coalesce((regexp_match(i.testo, '^[ \t]*Luogo[ \t]*:[ \t]*(.+?)[ \t]*$', 'ni'))[1], '')), t) = 0)
            ) z
           where z.d is not null and z.d < v_data and coalesce(z.t, '') <> ''
           order by z.d desc, z.sezione limit 3) y;
      end if;
    end if;

    v_eventi := v_eventi || jsonb_build_array(r.ev || jsonb_build_object('id', r.id, 'titolo', public.sch_maschera(r.titolo), 'luogo', public.sch_maschera(r.luogo),
                   'sezioni', v_sez, 'scena', v_sc, 'dal_luogo', v_lp));
  end loop;

  return jsonb_build_object('ok', true, 'eventi', jsonb_strip_nulls(v_eventi), 'altri', greatest(v_in - 5, 0));
end $$;

-- ═══════════════════════════════════════════════ 2. le due porte (peso 2: la lettura pesa 1 e l'ha già pagato l'apertura)
create or replace function public.mcp_controlla_evento(p_chiave text, p_dal date, p_al date, p_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_r jsonb;
begin
  v_a := public.mcp_chiave_apri(p_chiave);
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_r := public.ce_dati_per((v_a ->> 'user_id')::uuid, p_dal, p_al, p_id);
  perform public.mcp_peso_chiave(p_chiave, 1);
  return v_r;
end $$;

create or replace function public.mcp_utente_controlla_evento(p_dal date, p_al date, p_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_r jsonb;
begin
  v_a := public.mcp_utente_apri();
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_r := public.ce_dati_per((v_a ->> 'user_id')::uuid, p_dal, p_al, p_id);
  perform public.mcp_peso_utente((v_a ->> 'user_id')::uuid, 1);
  return v_r;
end $$;

-- ═══════════════════════════════════════════════ 3. permessi (come la 0121)
revoke all on function public.ce_dati_per(uuid, date, date, uuid) from public, anon, authenticated;
grant execute on function public.ce_dati_per(uuid, date, date, uuid) to service_role;
revoke all on function public.mcp_controlla_evento(text, date, date, uuid) from public, anon, authenticated;
grant execute on function public.mcp_controlla_evento(text, date, date, uuid) to anon, authenticated, service_role;   -- con la chiave `spk_`
revoke all on function public.mcp_utente_controlla_evento(date, date, uuid) from public, anon, authenticated;
grant execute on function public.mcp_utente_controlla_evento(date, date, uuid) to authenticated, service_role;   -- il cancello la lascia ai soli token con client_id

-- ═══════════════════════════════════════════════ 4. il cancello dei token OAuth: si AGGIUNGE la voce all'elenco che c'è (qualunque sia)
do $$
declare v text[]; x text;
begin
  v := sicurezza.oauth_ammessi();
  foreach x in array array['POST /rpc/mcp_utente_controlla_evento'] loop
    if not (x = any (v)) then v := v || x; end if;
  end loop;
  execute format('create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable set search_path = '''' as $q$ select %L::text[] $q$', v);
end $$;
