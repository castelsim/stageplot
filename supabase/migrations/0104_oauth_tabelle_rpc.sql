-- 0104 — Connettori ufficiali, lotto O3: un token OAuth non apre né tabelle né RPC, tranne quattro RPC fatte apposta
-- (progetto «MCP O3», 22/12/2026; requisiti: rilettura PR #353 § C2 e rilettura PR #355 § A1-A3).
--
-- PERCHÉ. Supabase non ha «scope»: un token OAuth (agente Claude/ChatGPT, claim `client_id`) ha lo stesso `role = authenticated` e lo
-- stesso `sub` di una sessione dell'app, quindi con le sole policy di oggi potrebbe leggere e cancellare progetti, rubrica e dati di terzi
-- (musicisti, preventivi) e soprattutto chiamare le 140 RPC dell'utente (numeri letti prima di questa migrazione; con le 4 nuove sono 144): `mcp_chiave_crea` (trasforma un token breve e revocabile in una
-- chiave `spk_` PERMANENTE), `orc_invite`/`orc_quote_send` (mettono in coda email a terzi), cancellazioni, pubblicazioni, esportazioni.
-- Il connettore deve poter fare quattro cose e basta: sapere se l'account è abilitato, creare un progetto, elencare i propri progetti,
-- leggerne uno. Questa migrazione chiude tutto il resto PER DIFETTO, in due strati:
--
--  1. IL CANCELLO (`pgrst.db_pre_request`): PostgREST chiama `sicurezza.oauth_cancello()` prima di OGNI richiesta REST/RPC. Se il token ha
--     il claim `client_id` e la coppia «METODO /percorso» non è nella lista `sicurezza.oauth_ammessi()` (4 voci, tutte POST /rpc/mcp_utente_*),
--     o la richiesta chiede uno schema diverso da `public`, risponde 403 `token_oauth_non_ammesso`. Copre tabelle E funzioni (anche le 137
--     SECURITY DEFINER, dove le policy non valgono: il proprietario aggira l'RLS). Una tabella o una RPC creata domani è chiusa da subito.
--     [Provato in locale il 22/12/2026: PostgREST 14 legge `pgrst.db_pre_request`; `request.path` è `/rpc/<f>` o `/<tabella>`, SENZA `/rest/v1`.]
--  2. LA SECONDA SERRATURA: una policy RESTRICTIVE `o3_oauth_nega` su ognuna delle 89 tabelle di `public` (le 88 di prima più `mcp_uso_utente`) e su `realtime.messages` (90 policy): con il
--     claim `client_id` nessuna riga si legge o si scrive. Vale se il cancello venisse tolto (`alter role … reset`), per Realtime (che non passa
--     da PostgREST) e per ogni percorso futuro. Non apre nulla: si combina in AND con le policy che già ci sono.
--
-- Il token OAuth non ha NESSUN grant su tabelle. Le quattro RPC `mcp_utente_*` (security definer, `auth.uid()`, claim `client_id` obbligatorio)
-- usano gli STESSI corpi delle RPC con la chiave `spk_`, estratti in `mcp_crea_per` / `mcp_elenco_per` / `mcp_leggi_per` (nessun cambiamento di
-- comportamento per la chiave): colonne fisse (niente `share_token`, contatti, note: la proiezione è quella di 0102), lucchetto dei progetti,
-- tetto dei 500 progetti serializzato (il trigger 0071 non serializza gli insert concorrenti) e frequenza 60/minuto, 2000/24 ore per account
-- (tabella `mcp_uso_utente`). Un INSERT/SELECT diretto avrebbe lasciato scegliere colonne come `share_token`, `is_locked`, `deleted_at`.
--
-- COSA NON CAMBIA PER GLI UTENTI DI OGGI: nessun token con `client_id` esiste ancora (OAuth server spento): il cancello lascia passare ogni
-- richiesta senza quel claim (anon, sessioni, service role) e le policy nuove, per loro, valgono sempre «vero».
-- ORDINE: `db push` 0104 PRIMA del deploy della funzione `mcp` che chiama le RPC nuove. RITORNO INDIETRO (cancello soltanto, in 1 secondo):
--   alter role authenticator reset pgrst.db_pre_request; notify pgrst, 'reload config';
-- ATTENZIONE: mai `alter role authenticator reset all` (toglierebbe anche `statement_timeout`, `lock_timeout` e `session_preload_libraries=supautils, safeupdate`);
-- il cancello si spegne PRIMA di cancellare o rinominare `sicurezza.oauth_cancello` o lo schema `sicurezza`: con il cancello acceso e la funzione assente
-- si ferma tutta l'API (l'editor SQL del pannello funziona comunque).
--
-- Prova: `orchestre/test/rls-difese-oauth.test.mjs` (Supabase locale, API vera, ogni tabella e ogni RPC generate dal catalogo) e `rls-mcp`.
-- Idempotente: si può ripassare senza effetti.

-- Tempo massimo di attesa dei lock (vale solo per la connessione di questa `db push`). PERCHÉ: `create policy` prende un lock esclusivo su ogni
-- tabella, 90 volte nella stessa transazione, e il ruolo che applica la migrazione non ha né `lock_timeout` né `statement_timeout`. Il backup orario
-- (`supabase db dump`, cioè pg_dump) tiene un lock di lettura su tutte le tabelle per tutta la durata del dump: se la migrazione parte durante un
-- dump, resta in attesa e dietro di lei si mettono in coda le richieste dell'app, che falliscono dopo 8 s. Con 5 s la `db push` si ferma con
-- «canceling statement due to lock timeout», tutto torna indietro e si ripete dopo.
set lock_timeout = '5s';

-- ═══════════════════════════════════════════════════════════════ 1. lo schema «sicurezza» (non esposto dall'API)
create schema if not exists sicurezza;
revoke all on schema sicurezza from public;
grant usage on schema sicurezza to anon, authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════ 2. la lista degli ammessi: UNICA fonte (la legge anche il test)
-- Per aggiungere uno strumento al connettore (es. `mcp_utente_aggiungi`): una voce qui, in una migrazione nuova, con il test e la rilettura.
create or replace function sicurezza.oauth_ammessi()
returns text[] language sql immutable set search_path = '' as $$
  select array[
    'POST /rpc/mcp_utente_abilitato',
    'POST /rpc/mcp_utente_crea',
    'POST /rpc/mcp_utente_elenco',
    'POST /rpc/mcp_utente_leggi'
  ]::text[]
$$;
revoke all on function sicurezza.oauth_ammessi() from public;
grant execute on function sicurezza.oauth_ammessi() to anon, authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════ 3. il cancello (`pgrst.db_pre_request`)
-- ATTENZIONE: gira prima di OGNI richiesta all'API di TUTTI gli utenti; un errore qui ferma l'app. Per questo: nessuna lettura di tabelle,
-- solo variabili di sessione; chi NON ha il claim `client_id` esce subito; un JSON illeggibile non solleva mai (nel dubbio si guarda il testo).
-- `client_id` conta se è PRESENTE come chiave (anche `null` o vuoto), come nel controllo della funzione `mcp` e delle altre Edge Function.
create or replace function sicurezza.oauth_cancello()
returns void language plpgsql security invoker set search_path = '' as $$
declare
  v_raw text := nullif(current_setting('request.jwt.claims', true), '');
  v_oauth boolean;
  v_h jsonb;
begin
  if v_raw is null then return; end if;
  begin
    v_oauth := jsonb_typeof(v_raw::jsonb) = 'object' and (v_raw::jsonb) ? 'client_id';
  exception when others then
    v_oauth := position('client_id' in v_raw) > 0;
  end;
  if not coalesce(v_oauth, false) then return; end if;

  -- token OAuth: ammesso solo «METODO /percorso» esatto della lista, e solo sullo schema `public`
  if (coalesce(current_setting('request.method', true), '') || ' ' || coalesce(current_setting('request.path', true), '')) = any (sicurezza.oauth_ammessi()) then
    begin
      v_h := nullif(current_setting('request.headers', true), '')::jsonb;
    exception when others then
      v_h := null;
    end;
    if v_h is not null and jsonb_typeof(v_h) = 'object'
       and coalesce(v_h ->> 'accept-profile', 'public') = 'public' and coalesce(v_h ->> 'content-profile', 'public') = 'public' then
      return;
    end if;
  end if;
  raise sqlstate 'PT403' using message = 'token_oauth_non_ammesso';
end $$;
revoke all on function sicurezza.oauth_cancello() from public;
grant execute on function sicurezza.oauth_cancello() to anon, authenticated, service_role;

-- Lo si accende (come da «Securing your API» di Supabase). Una sola impostazione, un solo comando per spegnerla (vedi in testa).
alter role authenticator set pgrst.db_pre_request = 'sicurezza.oauth_cancello';
notify pgrst, 'reload config';

-- ═══════════════════════════════════════════════════════════════ 4. i corpi unici (le RPC con la chiave `spk_` li chiamano dopo `mcp_chiave_apri`)
-- Estratti dalle RPC di 0101/0102 SENZA cambiarne il comportamento: `p_uid` è l'account verificato (dalla chiave o dal token), mai un parametro dell'API:
-- non sono eseguibili da anon né authenticated.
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

  insert into public.stageplot_projects (user_id, schema_version, title, data)
    values (p_uid, coalesce((p_data ->> '_v')::integer, 5), v_titolo, p_data)
    returning id, updated_at into v_id, v_agg;
  return jsonb_build_object('ok', true, 'id', v_id, 'titolo', v_titolo, 'aggiornato_il', v_agg);
end $$;

create or replace function public.mcp_elenco_per(p_uid uuid, p_cerca text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_q text := left(btrim(regexp_replace(coalesce(p_cerca, ''), '[[:cntrl:]]', ' ', 'g')), 60);
  v_like text;
  v_tot integer;
  v_elenco jsonb;
begin
  -- la ricerca è testo semplice: % _ \ non hanno significato speciale
  v_like := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';

  select count(*) into v_tot from public.stageplot_projects p
    where p.user_id = p_uid and p.deleted_at is null and (v_q = '' or p.title ilike v_like escape '\');
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'titolo', left(s.title, 120), 'aggiornato_il', s.updated_at,
                                                'creato_il', s.created_at, 'bloccato', coalesce(s.is_locked, false))
                            order by s.updated_at desc, s.id), '[]'::jsonb)
    into v_elenco
    from (select p.id, p.title, p.updated_at, p.created_at, p.is_locked from public.stageplot_projects p
            where p.user_id = p_uid and p.deleted_at is null and (v_q = '' or p.title ilike v_like escape '\')
            order by p.updated_at desc, p.id limit 50) s;
  return jsonb_build_object('ok', true, 'totale', v_tot, 'progetti', v_elenco);
end $$;

create or replace function public.mcp_leggi_per(p_uid uuid, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_p record;
  v_vars jsonb;
  v_scene jsonb;
begin
  select p.id, p.title, p.updated_at, p.is_locked, p.data into v_p from public.stageplot_projects p
    where p.id = p_id and p.user_id = p_uid and p.deleted_at is null;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;

  -- documento con scene (`variants`) oppure vecchio stato nudo (una scena sola); altro = nessuna scena
  if jsonb_typeof(v_p.data -> 'variants') = 'array' then v_vars := v_p.data -> 'variants';
  elsif jsonb_typeof(v_p.data) = 'object' then
    v_vars := jsonb_build_array(jsonb_build_object('id', 'V1', 'name', 'Scena 1', 'state', v_p.data));
  else v_vars := '[]'::jsonb;
  end if;

  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id', case when jsonb_typeof(v.val -> 'id') in ('string', 'number') then left(v.val ->> 'id', 40) end,
      'nome', case when jsonb_typeof(v.val -> 'name') = 'string' then left(v.val ->> 'name', 80) end,
      'palco', case when jsonb_typeof(v.val #> '{state,stage}') = 'object' then jsonb_build_object(
                 'w', case when jsonb_typeof(v.val #> '{state,stage,w}') = 'number' then v.val #> '{state,stage,w}' end,
                 'd', case when jsonb_typeof(v.val #> '{state,stage,d}') = 'number' then v.val #> '{state,stage,d}' end) end,
      'elementi_totali', (select count(*) from jsonb_array_elements(case when jsonb_typeof(v.val #> '{state,items}') = 'array' then v.val #> '{state,items}' else '[]'::jsonb end) z where jsonb_typeof(z) = 'object'),
      'elementi', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
          'id', case when jsonb_typeof(i.val -> 'id') in ('string', 'number') then left(i.val ->> 'id', 40) end,
          'tipo', case when jsonb_typeof(i.val -> 'type') = 'string' then left(i.val ->> 'type', 60) end,
          'etichetta', case when jsonb_typeof(i.val -> 'label') = 'string' then left(i.val ->> 'label', 80) end,
          'x', case when jsonb_typeof(i.val -> 'x') = 'number' then i.val -> 'x' end,
          'y', case when jsonb_typeof(i.val -> 'y') = 'number' then i.val -> 'y' end,
          'rot', case when jsonb_typeof(i.val -> 'rot') = 'number' then i.val -> 'rot' end,
          'w', case when jsonb_typeof(i.val -> 'w') = 'number' then i.val -> 'w' end,
          'd', case when jsonb_typeof(i.val -> 'd') = 'number' then i.val -> 'd' end,
          'sedia', case when jsonb_typeof(i.val -> 'sedia') = 'boolean' then i.val -> 'sedia' end,
          'leggio', case when jsonb_typeof(i.val -> 'leggio') = 'boolean' then i.val -> 'leggio' end,
          'ampli', case when jsonb_typeof(i.val -> 'ampli') = 'boolean' then i.val -> 'ampli' end
        )) order by i.o), '[]'::jsonb)
        from (select z.val, z.o from jsonb_array_elements(case when jsonb_typeof(v.val #> '{state,items}') = 'array' then v.val #> '{state,items}' else '[]'::jsonb end)
                with ordinality as z(val, o) where jsonb_typeof(z.val) = 'object' order by z.o limit 300) i)
    )) order by v.o), '[]'::jsonb)
    into v_scene
    from (select z.val, z.o from jsonb_array_elements(v_vars) with ordinality as z(val, o) where jsonb_typeof(z.val) = 'object' order by z.o limit 20) v;

  return jsonb_build_object('ok', true, 'id', v_p.id, 'titolo', left(v_p.title, 120), 'aggiornato_il', v_p.updated_at,
                            'bloccato', coalesce(v_p.is_locked, false), 'scene', v_scene);
end $$;

-- le tre RPC con la chiave: stessa firma, stessi esiti; cambia solo che il corpo sta nelle funzioni `_per`
create or replace function public.mcp_crea_progetto(p_chiave text, p_titolo text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb;
begin
  v_a := public.mcp_chiave_apri(p_chiave);
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  return public.mcp_crea_per((v_a ->> 'user_id')::uuid, p_titolo, p_data);
end $$;

create or replace function public.mcp_elenco(p_chiave text, p_cerca text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb;
begin
  v_a := public.mcp_chiave_apri(p_chiave);
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  return public.mcp_elenco_per((v_a ->> 'user_id')::uuid, p_cerca);
end $$;

create or replace function public.mcp_leggi(p_chiave text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb;
begin
  v_a := public.mcp_chiave_apri(p_chiave);
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  return public.mcp_leggi_per((v_a ->> 'user_id')::uuid, p_id);
end $$;

-- ═══════════════════════════════════════════════════════════════ 5. l'ingresso del TOKEN OAUTH: frequenza per account e punto d'ingresso unico
create table if not exists public.mcp_uso_utente (
  user_id uuid not null references auth.users(id) on delete cascade,
  minuto timestamptz not null,
  n integer not null default 0,
  primary key (user_id, minuto)
);
alter table public.mcp_uso_utente enable row level security;
revoke all on table public.mcp_uso_utente from public, anon, authenticated;

-- Riconosce l'account dal token (`auth.uid()`): serve il claim `client_id` (il browser non ne ha bisogno: ha le sue strade), l'abilitazione, e conta
-- la frequenza (la riga si scrive anche se la richiesta viene rifiutata). Non è eseguibile da anon né da authenticated (service_role sì, per i privilegi predefiniti di `postgres`: innocuo, scrive già ovunque): la chiamano solo le tre RPC qui sotto.
create or replace function public.mcp_utente_apri()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_min timestamptz := date_trunc('minute', now());
  v_n integer;
  v_giorno bigint;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if not coalesce((select auth.jwt()) ? 'client_id', false) then return jsonb_build_object('ok', false, 'errore', 'solo_oauth'); end if;
  if not exists (select 1 from public.mcp_abilitati a where a.user_id = v_uid) then
    return jsonb_build_object('ok', false, 'errore', 'non_abilitato');
  end if;
  insert into public.mcp_uso_utente (user_id, minuto, n) values (v_uid, v_min, 1)
    on conflict (user_id, minuto) do update set n = public.mcp_uso_utente.n + 1
    returning n into v_n;
  delete from public.mcp_uso_utente where user_id = v_uid and minuto < now() - interval '2 days';
  select coalesce(sum(u.n), 0) into v_giorno from public.mcp_uso_utente u where u.user_id = v_uid and u.minuto > now() - interval '24 hours';
  if v_n > 60 or v_giorno > 2000 then
    return jsonb_build_object('ok', false, 'errore', 'troppe_richieste');
  end if;
  return jsonb_build_object('ok', true, 'user_id', v_uid);
end $$;

-- le quattro RPC del connettore (le sole che il cancello lascia passare)
create or replace function public.mcp_utente_abilitato()
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (select 1 from public.mcp_abilitati a where a.user_id = auth.uid())
$$;

create or replace function public.mcp_utente_crea(p_titolo text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb;
begin
  v_a := public.mcp_utente_apri();
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  return public.mcp_crea_per((v_a ->> 'user_id')::uuid, p_titolo, p_data);
end $$;

create or replace function public.mcp_utente_elenco(p_cerca text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb;
begin
  v_a := public.mcp_utente_apri();
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  return public.mcp_elenco_per((v_a ->> 'user_id')::uuid, p_cerca);
end $$;

create or replace function public.mcp_utente_leggi(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb;
begin
  v_a := public.mcp_utente_apri();
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  return public.mcp_leggi_per((v_a ->> 'user_id')::uuid, p_id);
end $$;

-- ═══════════════════════════════════════════════════════════════ permessi
revoke all on function public.mcp_crea_per(uuid, text, jsonb), public.mcp_elenco_per(uuid, text), public.mcp_leggi_per(uuid, uuid),
                       public.mcp_utente_apri(), public.mcp_utente_abilitato(), public.mcp_utente_crea(text, jsonb),
                       public.mcp_utente_elenco(text), public.mcp_utente_leggi(uuid)
  from public, anon, authenticated;
-- le tre RPC con la chiave: come prima (la Edge Function le chiama con la sola chiave pubblica del sito)
revoke all on function public.mcp_crea_progetto(text, text, jsonb), public.mcp_elenco(text, text), public.mcp_leggi(text, uuid) from public, anon, authenticated;
grant execute on function public.mcp_crea_progetto(text, text, jsonb), public.mcp_elenco(text, text), public.mcp_leggi(text, uuid) to anon, authenticated, service_role;
-- le quattro del token OAuth: solo chi ha un account (`auth.uid()`), e il cancello le lascia ai soli token con `client_id`
grant execute on function public.mcp_utente_abilitato(), public.mcp_utente_crea(text, jsonb), public.mcp_utente_elenco(text), public.mcp_utente_leggi(uuid) to authenticated;

-- La pulizia degli account «solo biglietteria» deve guardare anche la tabella nuova: un riferimento ad auth.users non elencato lì
-- farebbe sparire i conteggi (cascade) senza che nessuno lo sappia. Il test «ogni tabella che punta a un account» (rls-bgl-google) lo verifica.
create or replace function public.bgl_account_solo_biglietteria(p_uid uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.bgl_pubblico where user_id = p_uid)
     and not exists (select 1 from public.stageplot_projects where user_id = p_uid)
     and not exists (select 1 from public.stageplot_contacts where user_id = p_uid)
     and not exists (select 1 from public.bgl_organizzatori where user_id = p_uid)
     and not exists (select 1 from public.bgl_eventi where user_id = p_uid)
     and not exists (select 1 from public.orc_profiles where id = p_uid)
     and not exists (select 1 from public.orc_memberships where user_id = p_uid)
     and not exists (select 1 from public.orc_musician_profiles where user_id = p_uid)
     -- e nessun altro dato che la cancellazione dell'account porterebbe via con sé (on delete cascade) o
     -- staccherebbe da lui: richieste, consensi, file, musicisti, reparti, consulenze. Meglio un «scrivici» in più
     -- che un dato di lavoro perso per una pulizia automatica.
     and not exists (select 1 from public.sp_requests where user_id = p_uid)
     and not exists (select 1 from public.orc_client_requests where user_id = p_uid)
     and not exists (select 1 from public.orc_consents where user_id = p_uid)
     and not exists (select 1 from public.orc_files where owner_user_id = p_uid)
     and not exists (select 1 from public.orc_musicians where user_id = p_uid)
     and not exists (select 1 from public.stageplot_dept_assign where user_id = p_uid)
     and not exists (select 1 from public.stageplot_item_contacts where user_id = p_uid)
     and not exists (select 1 from public.consultation_requests where user_id = p_uid)
     -- revisione T23: una segnalazione dall'editor (feedback, on delete set null) terrebbe l'email in chiaro staccata
     -- dall'account; e le colonne «creato da» di Orchestre. Un test controlla che ogni riferimento ad auth.users sia qui.
     and not exists (select 1 from public.feedback where user_id = p_uid)
     and not exists (select 1 from public.sp_request_versions where reopened_by = p_uid)
     and not exists (select 1 from public.orc_organizations where created_by = p_uid)
     and not exists (select 1 from public.orc_musicians where created_by = p_uid)
     and not exists (select 1 from public.orc_musician_exclusions where created_by = p_uid)
     and not exists (select 1 from public.orc_productions where created_by = p_uid)
     and not exists (select 1 from public.orc_matching_rulesets where created_by = p_uid)
     and not exists (select 1 from public.orc_matching_runs where ran_by = p_uid)
     and not exists (select 1 from public.orc_invitations where created_by = p_uid)
     and not exists (select 1 from public.orc_performance_feedback where author_id = p_uid)
     and not exists (select 1 from public.orc_evaluations where author_id = p_uid)
     and not exists (select 1 from public.orc_musician_invites where claimed_by = p_uid)
     and not exists (select 1 from public.prg_programmi where user_id = p_uid)
     and not exists (select 1 from public.orc_condition_versions where changed_by = p_uid)
     and not exists (select 1 from public.inv_inventari where user_id = p_uid)
     and not exists (select 1 from public.pro_profili where user_id = p_uid)
     -- server MCP (0101): chi è abilitato o ha una chiave non è «solo biglietteria»
     and not exists (select 1 from public.mcp_abilitati where user_id = p_uid)
     and not exists (select 1 from public.mcp_chiavi where user_id = p_uid)
     -- server MCP, token OAuth (0104): i conteggi di frequenza dell'account
     and not exists (select 1 from public.mcp_uso_utente where user_id = p_uid)
$$;

-- ═══════════════════════════════════════════════════════════════ 6. la seconda serratura: una policy RESTRICTIVE su ogni tabella di public e su realtime.messages
-- `not coalesce(auth.jwt() ? 'client_id', false)`: la sessione dell'app (senza `client_id`) passa sempre, come prima; con `client_id` nessuna riga.
-- `(select auth.jwt())` è valutato una volta per interrogazione (initplan), non per riga. Un test del catalogo fallisce se una tabella nuova non ce l'ha.
do $o3$
declare t record;
begin
  for t in
    select n.nspname as s, c.relname as r from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relispartition
    union all
    select 'realtime', 'messages' where to_regclass('realtime.messages') is not null
    order by 1, 2
  loop
    execute format('drop policy if exists o3_oauth_nega on %I.%I', t.s, t.r);
    execute format($f$create policy o3_oauth_nega on %I.%I as restrictive for all to authenticated
      using (not coalesce((select auth.jwt()) ? 'client_id', false))
      with check (not coalesce((select auth.jwt()) ? 'client_id', false))$f$, t.s, t.r);
  end loop;
end $o3$;
