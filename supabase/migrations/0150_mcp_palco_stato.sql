-- 0150 · MODIFICA DEL PALCO, lotto D: «lo strumento che modifica è visibile a questa connessione?»
-- Serve al server MCP per decidere che cosa mostrare: con `palco_scrittura` = 2 lo strumento `modifica_palco` compare solo all'account in prova con il permesso «Modifica il palco»,
-- e con 0 l'elenco degli strumenti e le risposte restano quelli di sempre. Con `p_id` dà anche il nome del secondo musicista di ogni postazione doppia (`label2`), che `mcp_leggi` non restituisce.
--
-- Con `p_id` dà anche ciò che serve a non sbagliare una scrittura: le versioni che hanno un link (`condivise`), se il progetto ha un link di qualunque tipo (`link`), se l'ultimo salvataggio
-- è dell'assistente (`salvato_da_assistente`), il numero di elemento più alto mai usato (`id_massimo`, anche nella cronologia) e il punto che ha fatto nascere ogni versione (`punti`).
-- In fondo, gli involucri pubblici (i corpi `_per` non cambiano): le due `scrivi` rifiutano la scrittura in sede su una versione che ha un link (`versione_con_link`),
-- le due `annulla` rifiutano di annullare una modifica in sede se intanto quella versione ha avuto un link, e le due `ripristina` di una scena sola fanno lo stesso (`versione_condivisa`).
-- Il rifiuto per il link viene DOPO il permesso, e conta nella quota delle scritture come gli altri.
--
-- * `mcp_palco_stato`: sola lettura, `security definer`, `search_path` vuoto. NON conta nella frequenza e non aggiorna `usata_il`: si chiama a ogni elenco degli strumenti.
-- * A interruttore chiuso risponde subito, senza guardare la chiave. Una chiave non valida, revocata, scaduta o bloccata riceve la stessa risposta di una senza permesso.
-- * Idempotente. Niente tabelle, niente dati cambiati. Ritorno indietro: `drop function` delle tre funzioni `stato` (il server, senza la porta, tratta tutto come spento)
--   Il file è `supabase/tests/palco_porta/ritorno_indietro_0150.sql` (provato in CI): PRIMA si riapplicano le `scrivi` e le `ripristina` pubbliche della 0146 e le `annulla`
--   pubbliche della 0149, POI il file (drop delle tre `stato` e riga tolta dal cancello OAuth), POI, se serve, il ritorno indietro della 0149.

-- che cosa ha mosso o aggiunto ogni scrittura (la riempiono le `scrivi` qui sotto): se si richiede la stessa misura entro un quarto d'ora, si chiede alla persona
alter table public.mcp_palco_scritture add column if not exists richiesta text;

-- ═ potatura (quarta rilettura, difetto 4): i punti delle scritture dell'assistente dell'ultimo quarto d'ora non si tolgono mai, né per il tetto del progetto né per quello dell'account:
-- servono a chiedere «lo rifaccio?» e ad annullare. Le due funzioni sono quelle della 0127 e della 0146, con la sola esclusione in più.
create or replace function public.palco_storico_pota_progetto(p_id uuid)
returns integer language plpgsql security definer set search_path = '' set lock_timeout = '200ms' as $$
declare v_n integer;
begin
  with r as (
    select h.id, h.quando, h.tipo, h.byte,
           row_number() over (order by h.id desc) as rn,
           row_number() over (partition by (h.quando at time zone 'Europe/Rome')::date order by h.id desc) as rg
      from public.stageplot_palco_storico h where h.project_id = p_id
  ), k as (
    select r.id, r.rn, r.byte,
           (r.rn <= 3 or (r.quando > now() - interval '30 days' and (r.rn <= 20 or r.tipo <> 'salvataggio' or r.rg = 1))) as tieni
      from r
  ), k2 as (
    select k.id, k.rn, k.tieni,
           sum(k.byte) filter (where k.tieni) over (order by k.rn) as cum,
           count(*) filter (where k.tieni) over (order by k.rn) as n_tenuti
      from k
  ), da_togliere as (
    select k2.id from k2 where not k2.tieni or (k2.rn > 3 and (k2.n_tenuti > 80 or k2.cum > 31457280))
  ), via as (
    delete from public.stageplot_palco_storico h
     where h.id in (select s.id from public.stageplot_palco_storico s where s.id in (select d.id from da_togliere d)
                    and s.id not in (select w.punto from public.mcp_palco_scritture w where w.annullata_il is null and w.fatto_il > now() - interval '15 minutes') for update skip locked)
    returning 1
  )
  select count(*) into v_n from via;
  return v_n;
end $$;

create or replace function public.palco_storico_pota_account(p_uid uuid)
returns integer language plpgsql security definer set search_path = '' set lock_timeout = '200ms' as $$
declare v_n integer := 0;
begin
  if coalesce((select sum(h.byte) from public.stageplot_palco_storico h where h.user_id = p_uid), 0) <= 31457280 then return 0; end if;
  with r as (
    select h.id, h.byte, row_number() over (partition by h.project_id order by h.id desc) as rp
      from public.stageplot_palco_storico h where h.user_id = p_uid
  ), t as (select sum(r.byte) as tot from r),
  c as (select r.id, r.byte, sum(r.byte) over (order by r.id) as cs from r where r.rp > 3 and r.id not in (select w.punto from public.mcp_palco_scritture w where w.annullata_il is null and w.fatto_il > now() - interval '15 minutes')),
  da_togliere as (select c.id from c, t where t.tot - (c.cs - c.byte) > 31457280),
  via as (
    delete from public.stageplot_palco_storico h
     where h.id in (select s.id from public.stageplot_palco_storico s where s.id in (select d.id from da_togliere d)
                    and s.id not in (select w.punto from public.mcp_palco_scritture w where w.annullata_il is null and w.fatto_il > now() - interval '15 minutes') for update skip locked)
    returning 1
  )
  select count(*) into v_n from via;
  return v_n;
end $$;

create or replace function public.mcp_palco_stato_per(p_uid uuid, p_puo boolean, p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_aperta boolean; v_visibile boolean; v_data jsonb; v_secondi jsonb; v_p record; v_extra jsonb := '{}'::jsonb;
begin
  v_aperta := p_uid is not null and public.palco_scrittura_attiva_per(p_uid);
  v_visibile := v_aperta and coalesce(p_puo, false) and public.palco_storico_attivo();
  if not v_visibile or p_id is null then return jsonb_build_object('ok', true, 'aperta', v_aperta, 'visibile', v_visibile); end if;
  select p.data, p.updated_at, p.share_token into v_p from public.stageplot_projects p where p.id = p_id and p.user_id = p_uid and p.deleted_at is null;
  if found then
    v_data := v_p.data;
    v_extra := jsonb_build_object(
      'condivise', coalesce((select jsonb_agg(left(z.val ->> 'id', 80)) from jsonb_array_elements(case when jsonb_typeof(v_data -> 'variants') = 'array' then v_data -> 'variants' else '[]'::jsonb end) z(val)
                              where jsonb_typeof(z.val) = 'object' and public.palco_condivisa_scena(p_id, v_data, z.val ->> 'id')), '[]'::jsonb),
      'link', v_p.share_token is not null or (v_data ->> 'shareLegacy') is not null or coalesce(jsonb_typeof(v_data -> 'shareLinks') = 'object' and v_data -> 'shareLinks' <> '{}'::jsonb, false)
              or exists (select 1 from public.mcp_link_vivi l where l.project_id = p_id and l.revocato_il is null),
      -- il punto di cronologia di una scrittura dell'assistente nasce nella stessa transazione del salvataggio: stessa ora. Se non combacia, non si sa
      'salvato_da_assistente', exists (select 1 from public.stageplot_palco_storico h where h.project_id = p_id and h.fonte in ('mcp', 'chiave') and h.quando = v_p.updated_at),
      -- il documento di oggi si scandisce per intero (anche i riferimenti rimasti appesi); dei punti di cronologia bastano gli id degli elementi:
      -- serializzare e scandire tutta la cronologia costava quasi tutto il tempo dello stato (300 ms su 200 punti; così 66)
      'id_massimo', greatest(
                      coalesce((select max(m.n[1]::bigint) from regexp_matches(v_data::text, '"i([0-9]{1,9})"', 'g') m(n)), 0),
                      coalesce((select max(substr(i.val ->> 'id', 2)::bigint) from public.stageplot_palco_storico h
                                  cross join lateral (select v from jsonb_path_query(h.data, '$.variants[*].state.items[*]') v
                                                      union all select v from jsonb_path_query(h.data, '$.items[*]') v) i(val)
                                 where h.project_id = p_id and i.val ->> 'id' ~ '^i[0-9]{1,9}$'), 0)),
      'punti', coalesce((select jsonb_object_agg(w.scena, w.punto order by w.punto) from public.mcp_palco_scritture w where w.project_id = p_id and w.nata and w.annullata_il is null), '{}'::jsonb),
      -- tutte le scritture dell'ultimo quarto d'ora, dalla più nuova: A, poi B, poi di nuovo A si deve chiedere
      'recenti', coalesce((select jsonb_agg(jsonb_build_object('punto', r.punto, 'richiesta', r.richiesta, 'annullata', r.annullata_il is not null, 'secondi', greatest(0, floor(extract(epoch from now() - r.fatto_il))::integer)) order by r.fatto_il desc, r.punto desc)
                   from (select w.punto, w.richiesta, w.fatto_il, w.annullata_il from public.mcp_palco_scritture w
                          where w.project_id = p_id and w.fatto_il > now() - interval '15 minutes' order by w.fatto_il desc, w.punto desc limit 60) r), '[]'::jsonb),
      -- quando è stato annullato l'ultima volta: entra nel codice di conferma, così un codice di prima non torna buono
      'ultimo_annullo', (select floor(extract(epoch from max(w.annullata_il)) * 1000)::bigint from public.mcp_palco_scritture w where w.project_id = p_id));
  end if;
  if coalesce(jsonb_typeof(v_data -> 'variants'), '') = 'array' then
    select jsonb_object_agg(s.sid, s.nomi) into v_secondi from (
      select left(v.val ->> 'id', 80) as sid, jsonb_object_agg(left(i.val ->> 'id', 80), public.palco_pulisci(i.val ->> 'label2', 80)) as nomi
        from (select z.val from jsonb_array_elements(v_data -> 'variants') with ordinality z(val, o) where jsonb_typeof(z.val) = 'object' and z.val ->> 'id' is not null order by z.o limit 20) v,
             lateral jsonb_array_elements(case when jsonb_typeof(v.val #> '{state,items}') = 'array' then v.val #> '{state,items}' else '[]'::jsonb end) i(val)
       where jsonb_typeof(i.val) = 'object' and i.val ->> 'id' is not null and i.val -> 'doppia' = 'true'::jsonb and jsonb_typeof(i.val -> 'label2') = 'string'
         and coalesce(public.palco_pulisci(i.val ->> 'label2', 80), '') <> ''
       group by v.val ->> 'id') s;
  end if;
  return jsonb_build_object('ok', true, 'aperta', v_aperta, 'visibile', v_visibile, 'secondi', coalesce(v_secondi, '{}'::jsonb)) || v_extra;
end $$;

create or replace function public.mcp_palco_stato(p_chiave text, p_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid;
begin
  if coalesce((select i.valore from public.mcp_impostazioni i where i.chiave = 'palco_scrittura'), 0) not in (1, 2)
     or p_chiave is null or char_length(p_chiave) < 20 or char_length(p_chiave) > 200 or left(p_chiave, 4) <> 'spk_' then
    return jsonb_build_object('ok', true, 'aperta', false, 'visibile', false);
  end if;
  -- le stesse condizioni di `mcp_chiave_apri` (0128), senza il conto delle richieste
  select c.user_id into v_uid from public.mcp_chiavi c
    where c.impronta = encode(sha256(convert_to(p_chiave, 'utf8')), 'hex') and c.revocata_il is null and (c.scade_il is null or c.scade_il > now())
      and exists (select 1 from public.mcp_abilitati a where a.user_id = c.user_id)
      and not exists (select 1 from public.mcp_bloccati b where b.user_id = c.user_id);
  if v_uid is null then return jsonb_build_object('ok', true, 'aperta', false, 'visibile', false); end if;
  return public.mcp_palco_stato_per(v_uid, public.mcp_permesso(v_uid, null, p_chiave, 'palco'), p_id);
end $$;

create or replace function public.mcp_utente_palco_stato(p_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_client text := (select auth.jwt()) ->> 'client_id'; v_sid text := (select auth.jwt()) ->> 'session_id';
begin
  -- le stesse condizioni di `mcp_utente_apri` (0112), senza il conto delle richieste
  if v_uid is null or v_client is null or v_sid is null or v_sid !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return jsonb_build_object('ok', true, 'aperta', false, 'visibile', false);
  end if;
  if not exists (select 1 from auth.sessions s where s.id = v_sid::uuid and s.user_id = v_uid)
     or exists (select 1 from public.mcp_bloccati b where b.user_id = v_uid) then
    return jsonb_build_object('ok', true, 'aperta', false, 'visibile', false);
  end if;
  return public.mcp_palco_stato_per(v_uid, public.mcp_permesso(v_uid, v_client, null, 'palco'), p_id);
end $$;

revoke all on function public.mcp_palco_stato_per(uuid, boolean, uuid) from public, anon, authenticated;
grant execute on function public.mcp_palco_stato_per(uuid, boolean, uuid) to service_role;
revoke all on function public.mcp_palco_stato(text, uuid) from public, anon, authenticated;
grant execute on function public.mcp_palco_stato(text, uuid) to anon, authenticated, service_role;   -- con la chiave `spk_`
revoke all on function public.mcp_utente_palco_stato(uuid) from public, anon, authenticated;
grant execute on function public.mcp_utente_palco_stato(uuid) to authenticated, service_role;   -- il cancello (0104) la lascia ai soli token con client_id

do $$
declare v text[];
begin
  v := sicurezza.oauth_ammessi();
  if not ('POST /rpc/mcp_utente_palco_stato' = any (v)) then v := v || 'POST /rpc/mcp_utente_palco_stato'::text; end if;
  execute format('create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable set search_path = '''' as $q$ select %L::text[] $q$', v);
end $$;

-- ═══ scrivi e annulla: mai in sede sotto un link (stesse firme e stessi permessi di 0146 e 0149: create or replace li conserva)
create or replace function public.mcp_palco_scrivi(p_chiave text, p_id uuid, p_scena text, p_versione_scena text, p_stato jsonb, p_nuova jsonb default null, p_riassunto jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_uid uuid; v_r jsonb; v_data jsonb; v_sid text; v_puo boolean;
begin
  v_a := public.mcp_chiave_apri(p_chiave);
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;
  v_puo := public.mcp_permesso(v_uid, null, p_chiave, 'palco');
  -- 0150: in sede mai su una versione mandata con un link (fisso o vivo). La riga resta bloccata fino alla fine: un link creato dall'editor aspetta.
  -- La scena si risolve come fa `mcp_palco_scrivi_per` (vuota, con spazi, mancante), sennò il controllo guarda un'altra scena
  if p_nuova is null and v_puo and public.palco_scrittura_attiva_per(v_uid) then
    select p.data into v_data from public.stageplot_projects p where p.id = p_id and p.user_id = v_uid and p.deleted_at is null for update;
    if found and jsonb_typeof(v_data -> 'variants') = 'array' then
      v_sid := coalesce(nullif(public.palco_pulisci(p_scena, 80), ''), case when jsonb_typeof(v_data -> 'active') = 'string' then v_data ->> 'active' end);
      if p_scena is null and not exists (select 1 from jsonb_array_elements(v_data -> 'variants') z where z ->> 'id' = v_sid) then
        select z.val ->> 'id' into v_sid from jsonb_array_elements(v_data -> 'variants') with ordinality z(val, o) where jsonb_typeof(z.val) = 'object' order by z.o limit 1;
      end if;
      if public.palco_condivisa_scena(p_id, v_data, v_sid) then
        perform public.mcp_peso_chiave(p_chiave, 1);
        if not public.palco_quota_scrittura(v_uid) then return jsonb_build_object('ok', false, 'errore', 'troppe_scritture_palco'); end if;
        return jsonb_build_object('ok', false, 'errore', 'versione_con_link', 'messaggio', 'la versione è stata mandata con un link: crea una versione nuova (dove = nuova_versione)');
      end if;
    end if;
  end if;
  -- il punto di cronologia di questa scrittura deve starci: oltre i 40 MB la 0147 lo scarterebbe in silenzio (niente annulla, niente «lo rifaccio?»)
  if v_puo and public.palco_scrittura_attiva_per(v_uid) then
    begin
      perform public.palco_storico_pota_account(v_uid);
    exception when lock_not_available or query_canceled then null;
    end;
    if coalesce((select sum(h.byte) from public.stageplot_palco_storico h where h.user_id = v_uid), 0)
       + coalesce((select octet_length(q.data::text) from public.stageplot_projects q where q.id = p_id and q.user_id = v_uid), 0) > 41943040 then
      perform public.mcp_peso_chiave(p_chiave, 1);
      -- «aspetta» solo se aspettare basta: passato il quarto d'ora restano le ultime tre versioni di ogni progetto (privacy), e quelle non si toccano
      if (select coalesce(sum(t.byte), 0) from (select h.byte, row_number() over (partition by h.project_id order by h.id desc) as rp from public.stageplot_palco_storico h where h.user_id = v_uid) t where t.rp <= 3)
         + coalesce((select octet_length(q.data::text) from public.stageplot_projects q where q.id = p_id and q.user_id = v_uid), 0) <= 41943040 then
        return jsonb_build_object('ok', false, 'errore', 'cronologia_piena', 'messaggio', 'la cronologia è piena di modifiche appena fatte: riprova fra un quarto d''ora');
      end if;
      return jsonb_build_object('ok', false, 'errore', 'cronologia_piena_progetti', 'messaggio', 'la cronologia è piena: elimina definitivamente dei progetti vecchi, anche dal Cestino');
    end if;
  end if;
  -- l'impronta ha un tetto (mai tagliata) e pesa nello spazio dell'account come le altre righe già salvate
  if v_puo and p_riassunto ->> 'impronta' is not null then
    if octet_length(p_riassunto ->> 'impronta') > 20000 then
      perform public.mcp_peso_chiave(p_chiave, 1);
      return jsonb_build_object('ok', false, 'errore', 'impronta_troppo_lunga', 'messaggio', 'richiesta troppo grande: falla in più volte');
    end if;
    if not public.palco_spazio_ok(v_uid, octet_length(p_riassunto ->> 'impronta') + coalesce((select sum(octet_length(w.richiesta)) from public.mcp_palco_scritture w join public.stageplot_projects p on p.id = w.project_id where p.user_id = v_uid), 0)) then
      perform public.mcp_peso_chiave(p_chiave, 1);
      return jsonb_build_object('ok', false, 'errore', 'spazio_esaurito', 'messaggio', 'lo spazio dell''account è quasi pieno: libera spazio o elimina progetti vecchi, poi riprova');
    end if;
  end if;
  v_r := public.mcp_palco_scrivi_per(v_uid, p_id, p_scena, p_versione_scena, p_stato, p_nuova, case when jsonb_typeof(p_riassunto) = 'object' then p_riassunto - 'impronta' else p_riassunto end, 'chiave', null, v_puo);
  if v_r ->> 'ok' = 'true' then
    update public.mcp_palco_scritture set richiesta = p_riassunto ->> 'impronta' where punto = (v_r ->> 'punto')::bigint and project_id = p_id;
  end if;
  perform public.mcp_peso_chiave(p_chiave, 1);
  return v_r;
end $$;

create or replace function public.mcp_utente_palco_scrivi(p_id uuid, p_scena text, p_versione_scena text, p_stato jsonb, p_nuova jsonb default null, p_riassunto jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_uid uuid; v_r jsonb; v_data jsonb; v_sid text; v_puo boolean; v_client text := (select auth.jwt()) ->> 'client_id';
begin
  v_a := public.mcp_utente_apri();
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;
  v_puo := public.mcp_permesso(v_uid, v_client, null, 'palco');
  -- 0150: in sede mai su una versione mandata con un link (fisso o vivo). La riga resta bloccata fino alla fine: un link creato dall'editor aspetta.
  -- La scena si risolve come fa `mcp_palco_scrivi_per` (vuota, con spazi, mancante), sennò il controllo guarda un'altra scena
  if p_nuova is null and v_puo and public.palco_scrittura_attiva_per(v_uid) then
    select p.data into v_data from public.stageplot_projects p where p.id = p_id and p.user_id = v_uid and p.deleted_at is null for update;
    if found and jsonb_typeof(v_data -> 'variants') = 'array' then
      v_sid := coalesce(nullif(public.palco_pulisci(p_scena, 80), ''), case when jsonb_typeof(v_data -> 'active') = 'string' then v_data ->> 'active' end);
      if p_scena is null and not exists (select 1 from jsonb_array_elements(v_data -> 'variants') z where z ->> 'id' = v_sid) then
        select z.val ->> 'id' into v_sid from jsonb_array_elements(v_data -> 'variants') with ordinality z(val, o) where jsonb_typeof(z.val) = 'object' order by z.o limit 1;
      end if;
      if public.palco_condivisa_scena(p_id, v_data, v_sid) then
        perform public.mcp_peso_utente(v_uid, 1);
        if not public.palco_quota_scrittura(v_uid) then return jsonb_build_object('ok', false, 'errore', 'troppe_scritture_palco'); end if;
        return jsonb_build_object('ok', false, 'errore', 'versione_con_link', 'messaggio', 'la versione è stata mandata con un link: crea una versione nuova (dove = nuova_versione)');
      end if;
    end if;
  end if;
  -- il punto di cronologia di questa scrittura deve starci: oltre i 40 MB la 0147 lo scarterebbe in silenzio (niente annulla, niente «lo rifaccio?»)
  if v_puo and public.palco_scrittura_attiva_per(v_uid) then
    begin
      perform public.palco_storico_pota_account(v_uid);
    exception when lock_not_available or query_canceled then null;
    end;
    if coalesce((select sum(h.byte) from public.stageplot_palco_storico h where h.user_id = v_uid), 0)
       + coalesce((select octet_length(q.data::text) from public.stageplot_projects q where q.id = p_id and q.user_id = v_uid), 0) > 41943040 then
      perform public.mcp_peso_utente(v_uid, 1);
      -- «aspetta» solo se aspettare basta: passato il quarto d'ora restano le ultime tre versioni di ogni progetto (privacy), e quelle non si toccano
      if (select coalesce(sum(t.byte), 0) from (select h.byte, row_number() over (partition by h.project_id order by h.id desc) as rp from public.stageplot_palco_storico h where h.user_id = v_uid) t where t.rp <= 3)
         + coalesce((select octet_length(q.data::text) from public.stageplot_projects q where q.id = p_id and q.user_id = v_uid), 0) <= 41943040 then
        return jsonb_build_object('ok', false, 'errore', 'cronologia_piena', 'messaggio', 'la cronologia è piena di modifiche appena fatte: riprova fra un quarto d''ora');
      end if;
      return jsonb_build_object('ok', false, 'errore', 'cronologia_piena_progetti', 'messaggio', 'la cronologia è piena: elimina definitivamente dei progetti vecchi, anche dal Cestino');
    end if;
  end if;
  -- l'impronta ha un tetto (mai tagliata) e pesa nello spazio dell'account come le altre righe già salvate
  if v_puo and p_riassunto ->> 'impronta' is not null then
    if octet_length(p_riassunto ->> 'impronta') > 20000 then
      perform public.mcp_peso_utente(v_uid, 1);
      return jsonb_build_object('ok', false, 'errore', 'impronta_troppo_lunga', 'messaggio', 'richiesta troppo grande: falla in più volte');
    end if;
    if not public.palco_spazio_ok(v_uid, octet_length(p_riassunto ->> 'impronta') + coalesce((select sum(octet_length(w.richiesta)) from public.mcp_palco_scritture w join public.stageplot_projects p on p.id = w.project_id where p.user_id = v_uid), 0)) then
      perform public.mcp_peso_utente(v_uid, 1);
      return jsonb_build_object('ok', false, 'errore', 'spazio_esaurito', 'messaggio', 'lo spazio dell''account è quasi pieno: libera spazio o elimina progetti vecchi, poi riprova');
    end if;
  end if;
  v_r := public.mcp_palco_scrivi_per(v_uid, p_id, p_scena, p_versione_scena, p_stato, p_nuova, case when jsonb_typeof(p_riassunto) = 'object' then p_riassunto - 'impronta' else p_riassunto end, 'mcp', v_client, v_puo);
  if v_r ->> 'ok' = 'true' then
    update public.mcp_palco_scritture set richiesta = p_riassunto ->> 'impronta' where punto = (v_r ->> 'punto')::bigint and project_id = p_id;
  end if;
  perform public.mcp_peso_utente(v_uid, 1);
  return v_r;
end $$;

create or replace function public.mcp_palco_annulla(p_chiave text, p_id uuid, p_punto bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_uid uuid; v_r jsonb; v_data jsonb; v_sid text; v_puo boolean;
begin
  v_a := public.mcp_chiave_apri(p_chiave);
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;
  v_puo := public.mcp_permesso(v_uid, null, p_chiave, 'palco');
  -- 0150: neppure l'annulla di una modifica IN SEDE riscrive una versione che intanto ha avuto un link (per le versioni nate lo dice già la 0149)
  if v_puo and public.palco_scrittura_attiva_per(v_uid) then
    select p.data into v_data from public.stageplot_projects p where p.id = p_id and p.user_id = v_uid and p.deleted_at is null for update;
    if found then
      select w.scena into v_sid from public.mcp_palco_scritture w where w.punto = p_punto and w.project_id = p_id and not w.nata and w.annullata_il is null;
      if found and public.palco_condivisa_scena(p_id, v_data, v_sid) then
        perform public.mcp_peso_chiave(p_chiave, 1);
        if not public.palco_quota_scrittura(v_uid) then return jsonb_build_object('ok', false, 'errore', 'troppe_scritture_palco'); end if;
        return jsonb_build_object('ok', false, 'errore', 'versione_condivisa', 'scena', v_sid, 'messaggio', 'questa versione è già condivisa con un link: l''ho lasciata com''è, per non cambiare ciò che ha ricevuto chi ha il link');
      end if;
    end if;
  end if;
  v_r := public.mcp_palco_annulla_per(v_uid, p_id, p_punto, 'chiave', null, v_puo);
  perform public.mcp_peso_chiave(p_chiave, 1);
  return v_r;
end $$;

create or replace function public.mcp_utente_palco_annulla(p_id uuid, p_punto bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_uid uuid; v_r jsonb; v_data jsonb; v_sid text; v_puo boolean; v_client text := (select auth.jwt()) ->> 'client_id';
begin
  v_a := public.mcp_utente_apri();
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;
  v_puo := public.mcp_permesso(v_uid, v_client, null, 'palco');
  -- 0150: neppure l'annulla di una modifica IN SEDE riscrive una versione che intanto ha avuto un link (per le versioni nate lo dice già la 0149)
  if v_puo and public.palco_scrittura_attiva_per(v_uid) then
    select p.data into v_data from public.stageplot_projects p where p.id = p_id and p.user_id = v_uid and p.deleted_at is null for update;
    if found then
      select w.scena into v_sid from public.mcp_palco_scritture w where w.punto = p_punto and w.project_id = p_id and not w.nata and w.annullata_il is null;
      if found and public.palco_condivisa_scena(p_id, v_data, v_sid) then
        perform public.mcp_peso_utente(v_uid, 1);
        if not public.palco_quota_scrittura(v_uid) then return jsonb_build_object('ok', false, 'errore', 'troppe_scritture_palco'); end if;
        return jsonb_build_object('ok', false, 'errore', 'versione_condivisa', 'scena', v_sid, 'messaggio', 'questa versione è già condivisa con un link: l''ho lasciata com''è, per non cambiare ciò che ha ricevuto chi ha il link');
      end if;
    end if;
  end if;
  v_r := public.mcp_palco_annulla_per(v_uid, p_id, p_punto, 'mcp', v_client, v_puo);
  perform public.mcp_peso_utente(v_uid, 1);
  return v_r;
end $$;

create or replace function public.mcp_palco_ripristina(p_chiave text, p_id uuid, p_punto bigint, p_scena text default null, p_tutto boolean default false, p_versione text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_uid uuid; v_r jsonb; v_data jsonb; v_sid text; v_puo boolean;
begin
  v_a := public.mcp_chiave_apri(p_chiave);
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;
  v_puo := public.mcp_permesso(v_uid, null, p_chiave, 'palco');
  -- 0150: il ripristino di UNA scena non riscrive una versione che ha un link (quello di tutto il progetto la salta già nella 0149)
  if v_puo and not coalesce(p_tutto, false) and public.palco_scrittura_attiva_per(v_uid) then
    select p.data into v_data from public.stageplot_projects p where p.id = p_id and p.user_id = v_uid and p.deleted_at is null for update;
    if found and jsonb_typeof(v_data -> 'variants') = 'array' then
      v_sid := coalesce(nullif(public.palco_pulisci(p_scena, 80), ''), case when jsonb_typeof(v_data -> 'active') = 'string' then v_data ->> 'active' end);
      if exists (select 1 from jsonb_array_elements(v_data -> 'variants') z where z ->> 'id' = v_sid) and public.palco_condivisa_scena(p_id, v_data, v_sid) then
        perform public.mcp_peso_chiave(p_chiave, 1);
        if not public.palco_quota_scrittura(v_uid) then return jsonb_build_object('ok', false, 'errore', 'troppe_scritture_palco'); end if;
        return jsonb_build_object('ok', false, 'errore', 'versione_condivisa', 'scena', v_sid, 'messaggio', 'questa versione è già condivisa con un link: l''ho lasciata com''è, per non cambiare ciò che ha ricevuto chi ha il link');
      end if;
    end if;
  end if;
  v_r := public.mcp_palco_ripristina_per(v_uid, p_id, p_punto, p_scena, p_tutto, p_versione, 'chiave', null, v_puo);
  perform public.mcp_peso_chiave(p_chiave, 1);
  return v_r;
end $$;

create or replace function public.mcp_utente_palco_ripristina(p_id uuid, p_punto bigint, p_scena text default null, p_tutto boolean default false, p_versione text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_uid uuid; v_r jsonb; v_data jsonb; v_sid text; v_puo boolean; v_client text := (select auth.jwt()) ->> 'client_id';
begin
  v_a := public.mcp_utente_apri();
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;
  v_puo := public.mcp_permesso(v_uid, v_client, null, 'palco');
  -- 0150: il ripristino di UNA scena non riscrive una versione che ha un link (quello di tutto il progetto la salta già nella 0149)
  if v_puo and not coalesce(p_tutto, false) and public.palco_scrittura_attiva_per(v_uid) then
    select p.data into v_data from public.stageplot_projects p where p.id = p_id and p.user_id = v_uid and p.deleted_at is null for update;
    if found and jsonb_typeof(v_data -> 'variants') = 'array' then
      v_sid := coalesce(nullif(public.palco_pulisci(p_scena, 80), ''), case when jsonb_typeof(v_data -> 'active') = 'string' then v_data ->> 'active' end);
      if exists (select 1 from jsonb_array_elements(v_data -> 'variants') z where z ->> 'id' = v_sid) and public.palco_condivisa_scena(p_id, v_data, v_sid) then
        perform public.mcp_peso_utente(v_uid, 1);
        if not public.palco_quota_scrittura(v_uid) then return jsonb_build_object('ok', false, 'errore', 'troppe_scritture_palco'); end if;
        return jsonb_build_object('ok', false, 'errore', 'versione_condivisa', 'scena', v_sid, 'messaggio', 'questa versione è già condivisa con un link: l''ho lasciata com''è, per non cambiare ciò che ha ricevuto chi ha il link');
      end if;
    end if;
  end if;
  v_r := public.mcp_palco_ripristina_per(v_uid, p_id, p_punto, p_scena, p_tutto, p_versione, 'mcp', v_client, v_puo);
  perform public.mcp_peso_utente(v_uid, 1);
  return v_r;
end $$;
