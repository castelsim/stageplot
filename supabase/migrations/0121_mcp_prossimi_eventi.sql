-- 0121 (24/12/2026) — MCP Q3: lo strumento `prossimi_eventi` (sola lettura): gli eventi del titolare in una finestra di date, con UNA sezione della scheda, in una sola chiamata.
--
-- RIUSA la regola della data della 0119 (`ev_evento`, `ev_in_finestra`): documento (alternativa attiva) + riga «Data:» / «Ora:» della sezione Info; discordi = nessuna data scelta; il TITOLO non si usa mai.
-- Non c'è colonna generata: misure su dati veri (p95 33-48 ms; 168 progetti ≈ 168 ms con finestra; soglia 300 ms). Da rimisurare oltre ~150 progetti per account.
-- La funzione NON legge l'orologio: le date `p_dal`/`p_al` (giorno operativo di Roma, il giorno finisce alle 06:00) le calcola il server TypeScript e le passa qui.
--
--  1. `pe_filtra(testo, sezione, cerca, con_telefoni)`: tiene le righe che contengono le parole (radice della 0118: tastiera/tastiere); il confronto è sul testo GIÀ oscurato
--     e senza le ultime quattro cifre del telefono («••• 4567»), così le cifre di un numero non fanno trovare nulla. Tabella: intestazione + righe trovate; testo libero: le sole righe trovate.
--     Zero righe trovate → la sezione intera con `senza_esito: true` (mai «nessuno suona la tastiera» per colpa di un plurale). Una riga è tenuta se contiene UNA qualsiasi delle parole.
--  2. `pe_eventi_per(uid, dal, al, sezione, cerca, con_telefoni)`: al massimo 10 eventi (`altri` = quanti oltre), per ognuno data/ora/luogo e, se chiesta, la sezione (la scheda si
--     apre come fa `leggi_scheda`: `sch_assicura`); `senza_data` = progetti senza data (totale) e i 5 aggiornati nei 30 giorni prima di `dal`. Solo progetti del titolare, mai il Cestino.
--  3. `mcp_prossimi_eventi` (chiave `spk_`) e `mcp_utente_prossimi_eventi` (token OAuth, nell'elenco `sicurezza.oauth_ammessi()`, che si AMPLIA senza riscriverlo). Nessuna gemella «dell'app».
--
-- RITORNO INDIETRO (in quest'ordine):
--   1. rimettere la versione precedente della Edge Function `mcp` (non chiama le RPC nuove);
--   2. togliere dall'elenco la voce: do $r$ declare v text[] := array_remove(sicurezza.oauth_ammessi(), 'POST /rpc/mcp_utente_prossimi_eventi');
--        begin execute format('create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable set search_path = %L as $f$ select %L::text[] $f$', '', v); end $r$;
--   3. drop function public.mcp_utente_prossimi_eventi(date, date, text, text, boolean), public.mcp_prossimi_eventi(text, date, date, text, text, boolean),
--        public.pe_eventi_per(uuid, date, date, text, text, boolean), public.pe_filtra(text, text, text, boolean);
set lock_timeout = '5s';

-- ═══════════════════════════════════════════════ 1. il filtro delle righe
create or replace function public.pe_filtra(p_testo text, p_sezione text, p_cerca text, p_tel boolean)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  v_masc text := case when coalesce(p_tel, false) then coalesce(p_testo, '') else public.sch_maschera(coalesce(p_testo, '')) end;
  v_rad text[];
  v_righe text[] := string_to_array(v_masc, E'\n');
  v_tab boolean := public.sch_colonne(p_sezione) is not null;
  v_out text[] := '{}'; v_corpo text[] := '{}'; v_trovate text[] := '{}';
  v_i integer; v_riga text; v_conf text; v_testa integer := 0; v_ok boolean; v_x text;
begin
  select coalesce(array_agg(public.sch_radice(x)), '{}') into v_rad
    from (select x from unnest(regexp_split_to_array(btrim(coalesce(p_cerca, '')), '[\s,;]+')) x where char_length(x) >= 2 limit 6) q;
  -- le righe che non sono la tabella della sezione: intestazione = la prima riga di tabella e il suo separatore `|---|---|`
  for v_i in 1 .. coalesce(cardinality(v_righe), 0) loop
    v_riga := v_righe[v_i];
    if v_tab and v_testa < 2 and public.sch_celle(v_riga) is not null and (v_testa = 0 or v_riga ~ '^\s*\|[\s:|-]+\|\s*$') then
      v_out := v_out || v_riga; v_testa := v_testa + 1; continue;
    end if;
    if btrim(v_riga) = '' then continue; end if;
    v_corpo := v_corpo || v_riga;
  end loop;
  if cardinality(v_rad) = 0 or cardinality(v_corpo) = 0 then   -- niente parole, o niente righe da filtrare (sezione vuota): il testo com'è, senza «filtro senza esito»
    return jsonb_build_object('testo', array_to_string(v_out || v_corpo, E'\n'), 'righe', cardinality(v_corpo), 'senza_esito', false);
  end if;
  foreach v_riga in array v_corpo loop
    v_conf := public.sch_fold(case when coalesce(p_tel, false) then v_riga else regexp_replace(v_riga, '••• [0-9]{4}', ' ', 'g') end);
    v_ok := false;
    foreach v_x in array v_rad loop if strpos(v_conf, v_x) > 0 then v_ok := true; end if; end loop;
    if v_ok then v_trovate := v_trovate || v_riga; end if;
  end loop;
  if cardinality(v_trovate) = 0 then
    return jsonb_build_object('testo', array_to_string(v_out || v_corpo, E'\n'), 'righe', cardinality(v_corpo), 'senza_esito', true);
  end if;
  return jsonb_build_object('testo', array_to_string(v_out || v_trovate, E'\n'), 'righe', cardinality(v_trovate), 'senza_esito', false);
end $$;

-- ═══════════════════════════════════════════════ 2. il corpo comune (`p_uid` è l'account già verificato: mai un parametro dell'API)
create or replace function public.pe_eventi_per(p_uid uuid, p_dal date, p_al date, p_sezione text, p_cerca text, p_tel boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_sez text; v_q text := left(btrim(regexp_replace(coalesce(p_cerca, ''), '[[:cntrl:]]', ' ', 'g')), 60); v_tel boolean := coalesce(p_tel, false);
  v_eventi jsonb := '[]'::jsonb; v_tutti jsonb; v_in integer; v_sd integer; v_rec jsonb; r record; v_sezione jsonb; v_f jsonb; v_s record; v_o jsonb;
begin
  if p_dal is null or p_al is null or p_dal > p_al or p_al - p_dal > 30 then
    return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('finestra: da 1 a 31 giorni'));
  end if;
  if p_sezione is not null then
    v_sez := public.sch_sezione(p_sezione);
    if v_sez is null then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('sezione sconosciuta')); end if;
  end if;
  if v_q <> '' and v_sez is null then
    return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('cerca richiede sezione'));
  end if;

  -- UNA sola lettura dei documenti del titolare (la parte pesante): per ogni progetto l'evento (regola della 0119) e il luogo; il resto si ricava da questo elenco leggero
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'titolo', p.title, 'agg', p.updated_at, 'ev', e.ev,
                  'luogo', coalesce(nullif(public.sch_t(public.ev_stato_attivo(p.data) -> 'luogo', 120), ''),
                                    (regexp_match(i.testo, '^[ \t]*Luogo[ \t]*:[ \t]*(.+?)[ \t]*$', 'ni'))[1]))), '[]'::jsonb)
    into v_tutti
    from public.stageplot_projects p
    left join public.stageplot_scheda_sezioni i on i.project_id = p.id and i.sezione = 'info'
    cross join lateral (select public.ev_evento(p.data, i.testo) as ev) e
   where p.user_id = p_uid and p.deleted_at is null;

  select count(*) filter (where public.ev_in_finestra(x.ev, p_dal, p_al)),
         count(*) filter (where x.ev ->> 'data' is null and x.ev -> 'date_discordi' is null)
    into v_in, v_sd
    from jsonb_to_recordset(v_tutti) as x(id uuid, titolo text, agg timestamptz, ev jsonb, luogo text);

  -- gli eventi nella finestra, in ordine di data e di ora (senza ora in fondo al giorno); date discordi: per l'ordine conta la data che cade nella finestra
  for r in
    select x.id, x.titolo, x.ev, x.luogo
      from jsonb_to_recordset(v_tutti) as x(id uuid, titolo text, agg timestamptz, ev jsonb, luogo text)
     where public.ev_in_finestra(x.ev, p_dal, p_al)
     order by coalesce((x.ev ->> 'data')::date, (select min(d) from unnest(array[(x.ev #>> '{date_discordi,documento}')::date, (x.ev #>> '{date_discordi,scheda}')::date]) d where d between p_dal and p_al)), coalesce(x.ev ->> 'ora', '99:99'), x.id
     limit 10
  loop
    v_sezione := null;
    if v_sez is not null then
      -- come `leggi_scheda`: la scheda si apre alla prima richiesta (proprietario e Cestino li ricontrolla `sch_assicura`)
      if public.sch_assicura(p_uid, r.id) then
        select s.versione, s.testo into v_s from public.stageplot_scheda_sezioni s where s.project_id = r.id and s.sezione = v_sez;
        if found then
          v_f := public.pe_filtra(v_s.testo, v_sez, v_q, v_tel);
          v_sezione := jsonb_build_object('sezione', v_sez, 'nome', public.sch_nome(v_sez), 'versione', v_s.versione, 'righe', v_f -> 'righe',
                                          'testo', v_f ->> 'testo', 'filtro_senza_esito', case when (v_f ->> 'senza_esito')::boolean then true end);
        end if;
      end if;
    end if;
    v_o := r.ev || jsonb_build_object('id', r.id, 'titolo', case when v_tel then r.titolo else public.sch_maschera(r.titolo) end,
                   'luogo', case when v_tel then r.luogo else public.sch_maschera(r.luogo) end, 'sezione', v_sezione);
    v_eventi := v_eventi || jsonb_build_array(v_o);
  end loop;

  -- i 5 progetti senza data più recenti: aggiornati nei 30 giorni prima di `dal` (ora di Roma: nessun orologio)
  select coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'titolo', case when v_tel then z.titolo else public.sch_maschera(z.titolo) end, 'aggiornato_il', z.agg)
                            order by z.agg desc, z.id), '[]'::jsonb)
    into v_rec
    from (select x.id, x.titolo, x.agg from jsonb_to_recordset(v_tutti) as x(id uuid, titolo text, agg timestamptz, ev jsonb, luogo text)
           where x.ev ->> 'data' is null and x.ev -> 'date_discordi' is null
             and x.agg >= (p_dal::timestamp at time zone 'Europe/Rome') - interval '30 days'
           order by x.agg desc, x.id limit 5) z;

  return jsonb_build_object('ok', true, 'eventi', jsonb_strip_nulls(v_eventi), 'altri', greatest(v_in - 10, 0),
                            'senza_data', jsonb_build_object('totale', v_sd, 'recenti', v_rec));
end $$;

-- ═══════════════════════════════════════════════ 3. le due porte
create or replace function public.mcp_prossimi_eventi(p_chiave text, p_dal date, p_al date, p_sezione text default null, p_cerca text default null, p_telefoni boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb;
begin
  v_a := public.mcp_chiave_apri(p_chiave);
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  return public.pe_eventi_per((v_a ->> 'user_id')::uuid, p_dal, p_al, p_sezione, p_cerca, p_telefoni);
end $$;

create or replace function public.mcp_utente_prossimi_eventi(p_dal date, p_al date, p_sezione text default null, p_cerca text default null, p_telefoni boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb;
begin
  v_a := public.mcp_utente_apri();
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  return public.pe_eventi_per((v_a ->> 'user_id')::uuid, p_dal, p_al, p_sezione, p_cerca, p_telefoni);
end $$;

-- ═══════════════════════════════════════════════ 4. permessi (come la 0116)
revoke all on function public.pe_filtra(text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.pe_filtra(text, text, text, boolean) to service_role;
revoke all on function public.pe_eventi_per(uuid, date, date, text, text, boolean) from public, anon, authenticated;
grant execute on function public.pe_eventi_per(uuid, date, date, text, text, boolean) to service_role;
revoke all on function public.mcp_prossimi_eventi(text, date, date, text, text, boolean) from public, anon, authenticated;
grant execute on function public.mcp_prossimi_eventi(text, date, date, text, text, boolean) to anon, authenticated, service_role;   -- con la chiave `spk_`
revoke all on function public.mcp_utente_prossimi_eventi(date, date, text, text, boolean) from public, anon, authenticated;
grant execute on function public.mcp_utente_prossimi_eventi(date, date, text, text, boolean) to authenticated, service_role;   -- il cancello la lascia ai soli token con client_id

-- ═══════════════════════════════════════════════ 5. il cancello dei token OAuth: si AGGIUNGE la voce all'elenco che c'è (qualunque sia)
do $$
declare v text[]; x text;
begin
  v := sicurezza.oauth_ammessi();
  foreach x in array array['POST /rpc/mcp_utente_prossimi_eventi'] loop
    if not (x = any (v)) then v := v || x; end if;
  end loop;
  execute format('create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable set search_path = '''' as $q$ select %L::text[] $q$', v);
end $$;
