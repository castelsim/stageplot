-- 0143 (25/12/2026) — Q7: lo strumento MCP `cestina_progetto`. Decisione di Simone del 24/12/2026: «sì, con questi limiti».
--
-- COSA FA
--  1. Colonna `stageplot_projects.creato_da_mcp boolean not null default false`: il SEGNO DI ORIGINE. Lo mette a `true` SOLO `mcp_crea_per` (l'unico punto da cui il
--     connettore crea progetti: chiave `spk_` e token OAuth passano da lì). Mai dedotto da campi che l'utente può cambiare (titolo, dati, ecc.): la colonna è protetta
--     da un trigger (`stageplot_projects_origine_guard`) che, per chi arriva dall'API (anon, authenticated, service_role, authenticator), forza `false` in inserimento
--     e tiene il valore vecchio in modifica. Così né l'editor, né «duplica», né un utente con un token possono marcare un progetto come «del connettore».
--     I progetti creati dal connettore PRIMA di questa migrazione restano `false`: non si possono cestinare dall'MCP (non c'è prova della loro origine). Scelta voluta.
--  2. `mcp_cestina_per(uid, id)`: sposta nel Cestino (`deleted_at = now()`, lo stesso Cestino dell'editor: si ripristina da lì) un progetto SOLO se TUTTE valgono:
--       · è dell'account del titolare della chiave o del token (altrimenti `non_trovato`, uguale al «non esiste»: nessun oracolo sugli id degli altri);
--       · `creato_da_mcp` è vero (altrimenti `creato_nell_editor`);
--       · creato nelle ultime 24 ore (altrimenti `oltre_24_ore`);
--       · MAI toccato dall'editor: `updated_at = created_at`. Il trigger 0011 porta `updated_at` a `now()` a OGNI update, e l'editor salva con un update (dati, titolo,
--         miniatura, link di condivisione, blocco): quindi basta un solo salvataggio dall'app perché i due istanti differiscano (altrimenti `modificato_nell_editor`).
--         Nessuno strumento MCP aggiorna la riga del progetto (la scheda e i link vivi stanno in tabelle proprie), quindi l'MCP non sporca la prova.
--         Un'apertura in sola lettura, senza salvataggio, non lascia traccia sul server: è un limite noto (il progetto finisce comunque nel Cestino, recuperabile);
--       · non bloccato (`is_locked`) e senza link di condivisione (`share_token`): sono scelte dell'utente nell'editor (altrimenti `modificato_nell_editor`);
--       · senza lavoro umano fatto altrove sullo stesso progetto: scheda scritta dall'app (storico con fonte 'app' e tipo diverso da 'riempimento'), reparti e contatti,
--         richieste di setup, biglietteria, consulenza, collegamenti di Orchestre (altrimenti `lavoro_nell_app`): non muovono `updated_at`;
--       · senza una consulenza attiva (la guardia 0023 solleva 23503: `consulenza_attiva`).
--     Idempotente: un progetto del connettore GIÀ nel Cestino risponde `ok` con `gia_nel_cestino: true` (il secondo tentativo non fallisce e non cambia nulla).
--     MAI eliminazione definitiva: solo `deleted_at`. Il link di condivisione dell'editor e il link vivo (che filtrano `deleted_at`) smettono di mostrare il progetto.
--  3. Le due porte: `mcp_cestina_progetto(chiave, id)` e `mcp_utente_cestina_progetto(id)`; entrambe passano da `mcp_chiave_apri` / `mcp_utente_apri` (chiave revocata o
--     account bloccato = rifiuto; le quote al minuto e al giorno si contano come per gli altri strumenti che scrivono). Il cancello dei token OAuth riceve la voce nuova.
--  4. `mcp_crea_per` riscritta SENZA altro cambiamento dalla 0104, salvo `creato_da_mcp = true` nell'inserimento.
--
-- Nessun dato dell'utente nelle risposte oltre a id e titolo del progetto (troncato come altrove). La Edge Function `mcp` va ridistribuita (RPC nuove).
--
-- RITORNO INDIETRO (nessun dato perso: i progetti restano, la colonna si può togliere):
--   drop function if exists public.mcp_utente_cestina_progetto(uuid), public.mcp_cestina_progetto(text, uuid), public.mcp_cestina_per(uuid, uuid);
--   do $r$ declare v text[] := array_remove(sicurezza.oauth_ammessi(), 'POST /rpc/mcp_utente_cestina_progetto');
--     begin execute format('create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable set search_path = '''' as $q$ select %L::text[] $q$', v); end $r$;
--   drop trigger if exists stageplot_projects_origine_guard on public.stageplot_projects; drop function if exists public.stageplot_origine_guard();
--   (e `mcp_crea_per` della 0104 per togliere `creato_da_mcp` dall'inserimento; poi `alter table public.stageplot_projects drop column creato_da_mcp;`)
set lock_timeout = '5s';

-- ═══════════════════════════════════════════════ 1. il segno di origine
alter table public.stageplot_projects add column if not exists creato_da_mcp boolean not null default false;

create or replace function public.stageplot_origine_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  -- `current_user` dentro una funzione security definer è il suo proprietario: solo lì il valore può essere `true`.
  -- Chi arriva dall'API (anche con la service_role: la Edge Function non marca mai) non lo cambia.
  if current_user in ('anon', 'authenticated', 'service_role', 'authenticator') then
    if tg_op = 'INSERT' then new.creato_da_mcp := false;
    else new.creato_da_mcp := old.creato_da_mcp;
    end if;
  elsif tg_op = 'UPDATE' then
    new.creato_da_mcp := old.creato_da_mcp;   -- nemmeno una funzione cambia l'origine dopo la creazione
  end if;
  return new;
end $$;
revoke all on function public.stageplot_origine_guard() from public, anon, authenticated;

drop trigger if exists stageplot_projects_origine_guard on public.stageplot_projects;
create trigger stageplot_projects_origine_guard
  before insert or update on public.stageplot_projects
  for each row execute function public.stageplot_origine_guard();

-- ═══════════════════════════════════════════════ 2. la creazione marca l'origine (0104, una riga in più)
create or replace function public.mcp_crea_per(p_uid uuid, p_titolo text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_titolo text := btrim(coalesce(p_titolo, ''));
  v_id uuid;
  v_agg timestamptz;
begin
  -- titolo e documento: controllo minimo (il resto lo fa il costruttore della funzione e, alla fine, l'editor)
  if v_titolo = '' or char_length(v_titolo) > 120 or v_titolo ~ '[[:cntrl:]]' then
    return jsonb_build_object('ok', false, 'errore', 'titolo_non_valido');
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' or p_data -> '_doc' is distinct from '1'::jsonb
     or jsonb_typeof(p_data -> 'variants') is distinct from 'array'
     or (case when jsonb_typeof(p_data -> 'variants') = 'array' then jsonb_array_length(p_data -> 'variants') else 0 end) not between 1 and 20 then
    return jsonb_build_object('ok', false, 'errore', 'documento_non_valido');
  end if;
  -- D4: `_v`, se c'è, è un intero da 1 a 99 (D5). Senza questo controllo il cast sotto solleva un'eccezione (testo, 5.5, 1e3, numeri enormi)
  -- e la transazione si annulla con il conto di `mcp_uso`: chi ha la chiave potrebbe aggirare i limiti di frequenza.
  if p_data ? '_v' and (jsonb_typeof(p_data -> '_v') is distinct from 'number' or (p_data ->> '_v') !~ '^[1-9][0-9]?$') then
    return jsonb_build_object('ok', false, 'errore', 'documento_non_valido');
  end if;
  if octet_length(p_data::text) > 2 * 1024 * 1024 then
    return jsonb_build_object('ok', false, 'errore', 'documento_troppo_grande');
  end if;

  -- tetto di progetti vivi per account (stesso numero del trigger 0071)
  perform pg_advisory_xact_lock(hashtextextended('mcp_crea_progetto:' || p_uid::text, 0));
  if (select count(*) from (select 1 from public.stageplot_projects p where p.user_id = p_uid and p.deleted_at is null limit 500) x) >= 500 then
    return jsonb_build_object('ok', false, 'errore', 'troppi_progetti');
  end if;

  insert into public.stageplot_projects (user_id, schema_version, title, data, creato_da_mcp)
    values (p_uid, coalesce((p_data ->> '_v')::integer, 5), v_titolo, p_data, true)
    returning id, updated_at into v_id, v_agg;
  return jsonb_build_object('ok', true, 'id', v_id, 'titolo', v_titolo, 'aggiornato_il', v_agg);
end $$;

-- ═══════════════════════════════════════════════ 3. il corpo unico del Cestino
create or replace function public.mcp_cestina_per(p_uid uuid, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_p record;
  v_ora timestamptz := now();
begin
  -- la riga si blocca: due richieste insieme non si sorpassano, e un salvataggio dell'editor in corso aspetta o ci precede
  select p.id, p.title, p.creato_da_mcp, p.created_at, p.updated_at, p.deleted_at, p.is_locked, p.share_token into v_p
    from public.stageplot_projects p
   where p.id = p_id and p.user_id = p_uid
     for update;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if v_p.creato_da_mcp is not true then
    -- nel Cestino e dell'editor: per lo strumento «non esiste» (come per le altre RPC); vivo e dell'editor: errore chiaro
    if v_p.deleted_at is not null then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
    return jsonb_build_object('ok', false, 'errore', 'creato_nell_editor');
  end if;
  -- già nel Cestino (di questo strumento o dell'utente): idempotente, nessuna scrittura
  if v_p.deleted_at is not null then
    return jsonb_build_object('ok', true, 'id', v_p.id, 'titolo', left(v_p.title, 120), 'cestinato_il', v_p.deleted_at, 'gia_nel_cestino', true);
  end if;
  if v_p.created_at < v_ora - interval '24 hours' then return jsonb_build_object('ok', false, 'errore', 'oltre_24_ore'); end if;
  -- mai toccato dall'editor: ogni update (trigger 0011) porta updated_at a now(); alla creazione i due istanti sono uguali
  if v_p.updated_at is distinct from v_p.created_at or v_p.is_locked is true or v_p.share_token is not null then
    return jsonb_build_object('ok', false, 'errore', 'modificato_nell_editor');
  end if;
  -- lavoro UMANO sul progetto che non passa dalla riga del progetto (nessun update, quindi `updated_at` non si muove): la scheda scritta dall'app, i contatti e i reparti,
  -- le richieste di setup, i biglietti, la consulenza, i collegamenti di Orchestre. Il «riempimento» automatico della scheda all'apertura non conta (lo fa l'app da sola).
  if exists (select 1 from public.stageplot_scheda_storico x where x.project_id = v_p.id and x.fonte = 'app' and x.tipo <> 'riempimento')
     or exists (select 1 from public.stageplot_dept_assign x where x.project_id = v_p.id)
     or exists (select 1 from public.stageplot_item_contacts x where x.project_id = v_p.id)
     or exists (select 1 from public.sp_requests x where x.project_id = v_p.id)
     or exists (select 1 from public.bgl_eventi x where x.project_id = v_p.id)
     or exists (select 1 from public.consultation_requests x where x.project_id = v_p.id)
     or exists (select 1 from public.orc_stageplot_links x where x.project_id = v_p.id) then
    return jsonb_build_object('ok', false, 'errore', 'lavoro_nell_app');
  end if;

  begin
    update public.stageplot_projects set deleted_at = v_ora where id = v_p.id and user_id = p_uid and deleted_at is null;
  exception when sqlstate '23503' then   -- guardia 0023: consulenza attiva sul progetto
    return jsonb_build_object('ok', false, 'errore', 'consulenza_attiva');
  end;
  return jsonb_build_object('ok', true, 'id', v_p.id, 'titolo', left(v_p.title, 120), 'cestinato_il', v_ora, 'gia_nel_cestino', false);
end $$;

-- ═══════════════════════════════════════════════ 4. le due porte
create or replace function public.mcp_cestina_progetto(p_chiave text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb;
begin
  v_a := public.mcp_chiave_apri(p_chiave);
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  return public.mcp_cestina_per((v_a ->> 'user_id')::uuid, p_id);
end $$;

create or replace function public.mcp_utente_cestina_progetto(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb;
begin
  v_a := public.mcp_utente_apri();
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  return public.mcp_cestina_per((v_a ->> 'user_id')::uuid, p_id);
end $$;

-- ═══════════════════════════════════════════════ 5. permessi
revoke all on function public.mcp_cestina_per(uuid, uuid) from public, anon, authenticated;
grant execute on function public.mcp_cestina_per(uuid, uuid) to service_role;
revoke all on function public.mcp_cestina_progetto(text, uuid) from public, anon, authenticated;
grant execute on function public.mcp_cestina_progetto(text, uuid) to anon, authenticated, service_role;   -- con la chiave `spk_`
revoke all on function public.mcp_utente_cestina_progetto(uuid) from public, anon, authenticated;
grant execute on function public.mcp_utente_cestina_progetto(uuid) to authenticated, service_role;   -- il cancello la lascia ai soli token con client_id

-- ═══════════════════════════════════════════════ 6. il cancello dei token OAuth: si AGGIUNGE la voce all'elenco che c'è (qualunque sia)
do $$
declare v text[]; x text;
begin
  v := sicurezza.oauth_ammessi();
  foreach x in array array['POST /rpc/mcp_utente_cestina_progetto'] loop
    if not (x = any (v)) then v := v || x; end if;
  end loop;
  execute format('create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable set search_path = '''' as $q$ select %L::text[] $q$', v);
end $$;
