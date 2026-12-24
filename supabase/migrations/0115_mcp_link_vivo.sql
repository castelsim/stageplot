-- 0115 — MCP L2e: il «link vivo» (https://mcp.stageplot.it/s/<codice>): un link permanente per progetto che mostra l'IMMAGINE dell'ultima versione salvata.
-- Lotto «MCP L2e LINK VIVO 24-12». Richiede la 0114 (L2d: `mcp_render_nuovi`, `mcp_impostazioni`, `mcp_render_conta_per`): NON unire prima.
-- Progetto e motivi: STAGEPLOT/analisi/2026-12-21_MCP/L2e_LINK_VIVO.md (§ 10 = correzioni dopo la rilettura).
--
-- PERCHÉ UNA TABELLA NUOVA E NON `share_token`: `share_token` apre l'EDITOR in sola lettura (`?view=`), cioè tutto il progetto; il link vivo mostra solo un'immagine,
-- senza contatti, e deve potersi revocare senza spegnere il link dell'editor.
--
-- COSA FA
--  1. `mcp_link_vivi`: un link per (progetto, scena o «segue la scena attiva»), codice di 12 caratteri base62 (71 bit). Senza FK verso auth.users (come
--     `mcp_render_uso`): la vita del link segue quella del progetto (FK con cascade), così il test «ogni tabella che punta a un account» non cambia.
--     Tetti: 3 link vivi per progetto, 20 per account. RLS accesa, nessun permesso, policy RESTRICTIVE `o3_oauth_nega`.
--  2. Con credenziale (token OAuth o chiave `spk_`): `mcp_utente_link_vivo(p_id, p_azione, p_scena)` e `mcp_link_vivo(p_chiave, p_id, p_azione, p_scena)`,
--     azioni crea | leggi | revoca | rigenera; corpo comune `mcp_link_vivo_per(uid, …)`.
--  3. Per il Worker, protette dal SEGRETO del Worker (`VIVO_SEGRETO`; qui sta solo la sua impronta in `mcp_segreti`): `mcp_link_vivo_stato`, `mcp_link_vivo_dati`
--     (senza contatti, orari, scaletta, intestazione PDF, firma di approvazione e, salvo etichette «persona/entrambi», senza i nomi delle persone: le stesse
--     regole del link di condivisione dell'app, più prudenti), `mcp_link_vivo_conta` (presa atomica anti-doppio-disegno + quota). Ogni caso negativo è LO STESSO
--     `non_disponibile`: nessun oracolo su codici, revoche, Cestino o segreto.
--  4. Quota: contatore proprio `'v'` (tetto `render_tetto_vivo` = 10 disegni NUOVI al giorno, tutti insieme) FUORI dalla riserva degli export; gli account fuori
--     riserva pagano anche la quota per account di L2d (`u:<uid>`, 10). I disegni del link vivo contano per il proprietario, mai per chi apre il link.
--  5. `sicurezza.oauth_ammessi()`: dall'ULTIMA definizione (0114, 6 voci) con la settima. Le tre RPC del Worker NON ci sono (solo anon).
--
-- RITORNO INDIETRO (NON ricreare `sicurezza.oauth_ammessi()` da un elenco scritto a mano: cancellerebbe le voci aggiunte da altre migrazioni, es. la scheda evento 0116):
--   do $r$ declare v text[] := array_remove(sicurezza.oauth_ammessi(), 'POST /rpc/mcp_utente_link_vivo');
--   begin execute format('create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable set search_path = %L as $f$ select %L::text[] $f$', '', v); end $r$;
-- poi: delete dalle righe `chiave='v'` di `mcp_render_nuovi` e ripristino del check (`^(g|r|u:[0-9a-f-]{36})$`); poi
--   drop function public.mcp_utente_link_vivo(uuid, text, text), public.mcp_link_vivo(text, uuid, text, text), public.mcp_link_vivo_per(uuid, uuid, text, text),
--     public.mcp_link_vivo_stato(text, text), public.mcp_link_vivo_dati(text, text), public.mcp_link_vivo_conta(text, text, text), public.mcp_link_vivo_risolvi(text),
--     public.mcp_link_vivo_scena(jsonb, text), public.mcp_link_vivo_pulisci(jsonb), public.mcp_link_vivo_codice(), public.mcp_render_conta_vivo(uuid),
--     public.mcp_vivo_segreto_ok(text), public.mcp_imposta_segreto(text, text);
--   drop table public.mcp_link_vivi, public.mcp_segreti;  delete from public.mcp_impostazioni where chiave = 'render_tetto_vivo';
set lock_timeout = '5s';

-- ───────────────────────────────────────────────────────── tabelle
create table if not exists public.mcp_link_vivi (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  project_id uuid not null references public.stageplot_projects(id) on delete cascade,
  scena text check (scena is null or scena ~ '^[A-Za-z][A-Za-z0-9]{0,39}$'),   -- solo l'ID della scena (mai un indice: deriverebbe); null = segue la scena attiva
  codice text not null unique check (codice ~ '^[0-9A-Za-z]{12}$'),
  creato_il timestamptz not null default now(),
  revocato_il timestamptz,
  hash_in_corso text check (hash_in_corso is null or hash_in_corso ~ '^[0-9a-f]{64}$'),
  in_corso_fino timestamptz
);
create unique index if not exists mcp_link_vivi_uno_per_scena on public.mcp_link_vivi (project_id, coalesce(scena, '')) where revocato_il is null;
create index if not exists mcp_link_vivi_utente on public.mcp_link_vivi (user_id) where revocato_il is null;
alter table public.mcp_link_vivi enable row level security;
revoke all on table public.mcp_link_vivi from public, anon, authenticated;
drop policy if exists o3_oauth_nega on public.mcp_link_vivi;
create policy o3_oauth_nega on public.mcp_link_vivi as restrictive for all to authenticated
  using (not coalesce((select auth.jwt()) ? 'client_id', false))
  with check (not coalesce((select auth.jwt()) ? 'client_id', false));

-- il segreto del Worker: solo impronte (due, per ruotarlo senza spegnere i link)
create table if not exists public.mcp_segreti (
  nome text primary key check (nome ~ '^[a-z_]{1,40}$'),
  imp1 text not null check (imp1 ~ '^[0-9a-f]{64}$'),
  imp2 text check (imp2 is null or imp2 ~ '^[0-9a-f]{64}$')
);
alter table public.mcp_segreti enable row level security;
revoke all on table public.mcp_segreti from public, anon, authenticated;
drop policy if exists o3_oauth_nega on public.mcp_segreti;
create policy o3_oauth_nega on public.mcp_segreti as restrictive for all to authenticated
  using (not coalesce((select auth.jwt()) ? 'client_id', false))
  with check (not coalesce((select auth.jwt()) ? 'client_id', false));

insert into public.mcp_impostazioni (chiave, valore) values ('render_tetto_vivo', 10) on conflict (chiave) do nothing;
alter table public.mcp_render_nuovi drop constraint if exists mcp_render_nuovi_chiave_check;
alter table public.mcp_render_nuovi add constraint mcp_render_nuovi_chiave_check check (chiave ~ '^(g|r|v|u:[0-9a-f-]{36})$');

-- ───────────────────────────────────────────────────────── aiuti interni (nessuno li esegue dall'API)
create or replace function public.mcp_link_vivo_codice()
returns text language plpgsql volatile security definer set search_path = '' as $$
declare a constant text := '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'; c text := ''; b bytea; i integer;
begin
  while length(c) < 12 loop
    b := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
    for i in 0..15 loop
      exit when length(c) >= 12;
      continue when i in (6, 8);                 -- i byte di versione e variante dell'uuid non sono uniformi
      if get_byte(b, i) < 248 then c := c || substr(a, (get_byte(b, i) % 62) + 1, 1); end if;   -- scarto ≥ 248 (62·4): nessun carattere più probabile
    end loop;
  end loop;
  return c;
end $$;

-- la scena di un documento: p_scena null = la ATTIVA all'ultimo salvataggio (altrimenti la prima); altrimenti l'ID. Null se non esiste.
create or replace function public.mcp_link_vivo_scena(p_data jsonb, p_scena text)
returns jsonb language plpgsql immutable security definer set search_path = '' as $$
declare v_vars jsonb; v_idx integer; v_att text; v_v jsonb;
begin
  if jsonb_typeof(p_data -> 'variants') = 'array' then v_vars := p_data -> 'variants';
  elsif jsonb_typeof(p_data) = 'object' then v_vars := jsonb_build_array(jsonb_build_object('id', 'V1', 'name', 'Scena 1', 'state', p_data));
  else return null; end if;
  if jsonb_array_length(v_vars) = 0 then return null; end if;
  if p_scena is null then
    v_att := case when jsonb_typeof(p_data -> 'active') = 'string' then p_data ->> 'active' end;
    select (z.o - 1)::integer into v_idx from jsonb_array_elements(v_vars) with ordinality as z(val, o) where v_att is not null and z.val ->> 'id' = v_att limit 1;
    v_idx := coalesce(v_idx, 0);
  else
    select (z.o - 1)::integer into v_idx from jsonb_array_elements(v_vars) with ordinality as z(val, o) where z.val ->> 'id' = p_scena limit 1;
  end if;
  if v_idx is null or v_idx > 19 then return null; end if;
  v_v := v_vars -> v_idx;
  if jsonb_typeof(v_v -> 'state') <> 'object' then return null; end if;
  return jsonb_build_object('idx', v_idx, 'id', left(v_v ->> 'id', 40), 'nome', left(coalesce(v_v ->> 'name', ''), 80), 'state', v_v -> 'state');
end $$;

-- ciò che un link PUBBLICO e senza scadenza non deve mai portare (regole del link di condivisione dell'app, `stateForPublicShare`, ma sempre applicate)
create or replace function public.mcp_link_vivo_pulisci(p_state jsonb)
returns jsonb language plpgsql immutable security definer set search_path = '' as $$
declare v jsonb := p_state - array['contacts', 'techContact', 'pdfHeader', 'orari', 'scaletta'];
begin
  if jsonb_typeof(v -> 'approval') = 'object' then v := jsonb_set(v, '{approval}', (v -> 'approval') - 'by'); end if;
  if coalesce(v ->> 'etichette', '') not in ('persona', 'entrambi') and jsonb_typeof(v -> 'items') = 'array' then
    v := jsonb_set(v, '{items}', coalesce((select jsonb_agg(case when jsonb_typeof(e) = 'object' then e - 'persona' else e end order by o)
                                             from jsonb_array_elements(v -> 'items') with ordinality as t(e, o)), '[]'::jsonb));
  end if;
  return v;
end $$;

create or replace function public.mcp_vivo_segreto_ok(p_segreto text)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_segreto is not null and char_length(p_segreto) between 32 and 200
    and exists (select 1 from public.mcp_segreti s where s.nome = 'vivo' and encode(sha256(convert_to(p_segreto, 'utf8')), 'hex') in (s.imp1, s.imp2))
$$;

-- imposta (o ruota) il segreto: solo service_role; per ruotare: (nuova, vecchia), poi (nuova, null) quando il Worker usa la nuova
create or replace function public.mcp_imposta_segreto(p_imp1 text, p_imp2 text default null)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  insert into public.mcp_segreti (nome, imp1, imp2) values ('vivo', p_imp1, p_imp2)
    on conflict (nome) do update set imp1 = excluded.imp1, imp2 = excluded.imp2;
  return true;
end $$;

-- il link, il progetto e la scena risolti; ogni caso negativo è lo stesso `non_disponibile`
create or replace function public.mcp_link_vivo_risolvi(p_codice text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_l public.mcp_link_vivi%rowtype; v_p record; v_s jsonb;
begin
  if p_codice is null or p_codice !~ '^[0-9A-Za-z]{12}$' then return jsonb_build_object('ok', false, 'errore', 'non_disponibile'); end if;
  select * into v_l from public.mcp_link_vivi where codice = p_codice and revocato_il is null;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_disponibile'); end if;
  if exists (select 1 from public.mcp_bloccati b where b.user_id = v_l.user_id) then return jsonb_build_object('ok', false, 'errore', 'non_disponibile'); end if;
  select p.title, p.data, p.venue_image, p.updated_at into v_p from public.stageplot_projects p
    where p.id = v_l.project_id and p.user_id = v_l.user_id and p.deleted_at is null;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_disponibile'); end if;
  v_s := public.mcp_link_vivo_scena(v_p.data, v_l.scena);
  if v_s is null then return jsonb_build_object('ok', false, 'errore', 'non_disponibile'); end if;
  return jsonb_build_object('ok', true, 'link_id', v_l.id, 'uid', v_l.user_id, 'progetto_id', v_l.project_id, 'titolo', left(v_p.title, 120),
    'aggiornato_il', v_p.updated_at, 'scena_id', v_s ->> 'id', 'scena_nome', v_s ->> 'nome', 'state', v_s -> 'state', 'venue', v_p.venue_image);
end $$;

-- ───────────────────────────────────────────────────────── per il Worker (anon + segreto)
create or replace function public.mcp_link_vivo_stato(p_codice text, p_segreto text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  if not public.mcp_vivo_segreto_ok(p_segreto) then return jsonb_build_object('ok', false, 'errore', 'non_disponibile'); end if;
  v := public.mcp_link_vivo_risolvi(p_codice);
  if (v ->> 'ok')::boolean is not true then return v; end if;
  return jsonb_build_object('ok', true, 'progetto_id', v -> 'progetto_id', 'titolo', v -> 'titolo', 'scena_id', v -> 'scena_id', 'scena_nome', v -> 'scena_nome', 'aggiornato_il', v -> 'aggiornato_il',
    'riserva', exists (select 1 from public.mcp_abilitati a where a.user_id = (v ->> 'uid')::uuid));   -- serve alla valvola a tempo del Worker (fuori riserva si ferma prima)
end $$;

-- i dati per il disegno: NESSUN contatore (il conto sta in `mcp_link_vivo_conta`, solo se si disegna davvero)
create or replace function public.mcp_link_vivo_dati(p_codice text, p_segreto text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v jsonb; v_st jsonb; v_campi jsonb;
  v_chiavi text[] := array['etichette','docLang','docUnits','allegatiRichiesti','dotazioni','misureStile','pedMisure','pdfOrganico','quoteDaTerra','coloreFamiglie',
    'organicoOrdine','titolo','luogo','evDate','evTime','tipoEvento','pdfPesi','statoDoc','latiTeatro','zonaGap','sonorizzazione','customModels','sicurezzaSito','funzioniAutore'];
begin
  if not public.mcp_vivo_segreto_ok(p_segreto) then return jsonb_build_object('ok', false, 'errore', 'non_disponibile'); end if;
  v := public.mcp_link_vivo_risolvi(p_codice);
  if (v ->> 'ok')::boolean is not true then return v; end if;
  v_st := public.mcp_link_vivo_pulisci(v -> 'state');
  select coalesce(jsonb_object_agg(k.key, k.value), '{}'::jsonb) into v_campi from jsonb_each(v_st) k where k.key = any (v_chiavi);
  return jsonb_build_object('ok', true, 'titolo', v -> 'titolo', 'scena_id', v -> 'scena_id', 'scena_nome', v -> 'scena_nome', 'aggiornato_il', v -> 'aggiornato_il',
    'scena', v_st, 'documento_campi', v_campi, 'venue_image', v -> 'venue');
end $$;

-- la quota del link vivo (corpo interno): contatore proprio 'v' fuori dalla riserva; fuori riserva anche la quota per account di L2d
create or replace function public.mcp_render_conta_vivo(p_uid uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_giorno date := (now() at time zone 'UTC')::date;
  v_viv integer := coalesce((select valore from public.mcp_impostazioni where chiave = 'render_tetto_vivo'), 10);
  v_acc integer := coalesce((select valore from public.mcp_impostazioni where chiave = 'render_tetto_account'), 10);
  v_fuori boolean := not exists (select 1 from public.mcp_abilitati a where a.user_id = p_uid);
  v_k text := 'u:' || p_uid::text;
  v_n integer;
begin
  delete from public.mcp_render_nuovi where giorno < v_giorno - 2;
  if v_fuori then
    if v_acc <= 0 then return jsonb_build_object('ok', false, 'errore', 'troppe_richieste'); end if;
    insert into public.mcp_render_nuovi as c (giorno, chiave, n) values (v_giorno, v_k, 1)
      on conflict (giorno, chiave) do update set n = c.n + 1 where c.n < v_acc returning c.n into v_n;
    if v_n is null then return jsonb_build_object('ok', false, 'errore', 'troppe_richieste'); end if;
  end if;
  v_n := null;
  if v_viv > 0 then
    insert into public.mcp_render_nuovi as c (giorno, chiave, n) values (v_giorno, 'v', 1)
      on conflict (giorno, chiave) do update set n = c.n + 1 where c.n < v_viv returning c.n into v_n;
  end if;
  if v_n is null then
    if v_fuori then update public.mcp_render_nuovi set n = n - 1 where giorno = v_giorno and chiave = v_k and n > 0; end if;   -- chi chiama a vuoto non brucia la propria quota
    return jsonb_build_object('ok', false, 'errore', 'limite_servizio');
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- «sto per disegnare questo contenuto»: presa atomica (un solo disegno alla volta per link e contenuto, 90 s), poi la quota del proprietario
create or replace function public.mcp_link_vivo_conta(p_codice text, p_segreto text, p_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb; v_id uuid; v_q jsonb;
begin
  if not public.mcp_vivo_segreto_ok(p_segreto) or p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then return jsonb_build_object('ok', false, 'errore', 'non_disponibile'); end if;
  v := public.mcp_link_vivo_risolvi(p_codice);
  if (v ->> 'ok')::boolean is not true then return v; end if;
  update public.mcp_link_vivi set hash_in_corso = p_hash, in_corso_fino = now() + interval '90 seconds'
    where id = (v ->> 'link_id')::uuid and (hash_in_corso is distinct from p_hash or in_corso_fino is null or in_corso_fino < now())
    returning id into v_id;
  if v_id is null then return jsonb_build_object('ok', false, 'errore', 'in_corso'); end if;
  v_q := public.mcp_render_conta_vivo((v ->> 'uid')::uuid);
  if (v_q ->> 'ok')::boolean is not true then
    update public.mcp_link_vivi set hash_in_corso = null, in_corso_fino = null where id = v_id;   -- niente quota, niente presa: il prossimo riprova
    return v_q;
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- ───────────────────────────────────────────────────────── con credenziale: crea | leggi | revoca | rigenera
create or replace function public.mcp_link_vivo_per(p_uid uuid, p_id uuid, p_azione text, p_scena text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_data jsonb; v_sc text := null; v_l public.mcp_link_vivi%rowtype; v_n integer; v_pr integer; v_i integer; v_rev integer := 0; v_lista jsonb; v_nuovo boolean := false;
begin
  if p_azione is null or p_azione not in ('crea', 'leggi', 'revoca', 'rigenera') then return jsonb_build_object('ok', false, 'errore', 'azione_non_valida'); end if;
  select p.data into v_data from public.stageplot_projects p where p.id = p_id and p.user_id = p_uid and p.deleted_at is null;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  perform pg_advisory_xact_lock(hashtext('mcp_link_vivo:' || p_uid::text));   -- un'azione alla volta per account: i tetti non si superano

  if p_azione <> 'leggi' and p_scena is not null and btrim(p_scena) <> '' then
    if p_scena ~ '^[0-9]{1,2}$' then   -- un indice si converte nell'ID (l'indice deriverebbe se le scene si riordinano)
      select z.val ->> 'id' into v_sc from jsonb_array_elements(case when jsonb_typeof(v_data -> 'variants') = 'array' then v_data -> 'variants'
                                                                     else jsonb_build_array(jsonb_build_object('id', 'V1')) end) with ordinality as z(val, o) where z.o - 1 = p_scena::integer;
      if v_sc is null then return jsonb_build_object('ok', false, 'errore', 'scena_non_trovata'); end if;
    elsif p_scena ~ '^[A-Za-z][A-Za-z0-9]{0,39}$' then v_sc := p_scena;
    else return jsonb_build_object('ok', false, 'errore', 'scena_non_valida'); end if;
    if v_sc !~ '^[A-Za-z][A-Za-z0-9]{0,39}$' then return jsonb_build_object('ok', false, 'errore', 'scena_non_valida'); end if;
    if p_azione in ('crea', 'rigenera') and public.mcp_link_vivo_scena(v_data, v_sc) is null then return jsonb_build_object('ok', false, 'errore', 'scena_non_trovata'); end if;
  end if;

  if p_azione = 'leggi' then
    select coalesce(jsonb_agg(jsonb_build_object('codice', l.codice, 'scena', l.scena, 'creato_il', l.creato_il) order by l.creato_il), '[]'::jsonb) into v_lista
      from public.mcp_link_vivi l where l.project_id = p_id and l.user_id = p_uid and l.revocato_il is null;
    return jsonb_build_object('ok', true, 'link', v_lista);
  end if;

  if p_azione in ('revoca', 'rigenera') then
    update public.mcp_link_vivi set revocato_il = now() where project_id = p_id and user_id = p_uid and revocato_il is null and coalesce(scena, '') = coalesce(v_sc, '');
    get diagnostics v_rev = row_count;
    if p_azione = 'revoca' then return jsonb_build_object('ok', true, 'revocati', v_rev); end if;
  end if;

  -- crea (o rigenera, dopo aver spento il vecchio): idempotente, un link per (progetto, scena)
  select * into v_l from public.mcp_link_vivi where project_id = p_id and revocato_il is null and coalesce(scena, '') = coalesce(v_sc, '');
  if not found then
    select count(*) filter (where project_id = p_id), count(*) into v_pr, v_n from public.mcp_link_vivi where user_id = p_uid and revocato_il is null;
    if v_pr >= 3 or v_n >= 20 then return jsonb_build_object('ok', false, 'errore', 'troppi_link'); end if;
    for v_i in 1..5 loop
      begin
        insert into public.mcp_link_vivi (user_id, project_id, scena, codice) values (p_uid, p_id, v_sc, public.mcp_link_vivo_codice()) returning * into v_l;
        v_nuovo := true; exit;
      exception when unique_violation then v_l := null;
      end;
    end loop;
    if v_l.id is null then return jsonb_build_object('ok', false, 'errore', 'non_disponibile'); end if;
  end if;
  return jsonb_build_object('ok', true, 'codice', v_l.codice, 'scena', v_l.scena, 'creato_il', v_l.creato_il, 'nuovo', v_nuovo, 'revocati', v_rev);
end $$;

create or replace function public.mcp_utente_link_vivo(p_id uuid, p_azione text, p_scena text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb;
begin
  v_a := public.mcp_utente_apri();
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  return public.mcp_link_vivo_per((v_a ->> 'user_id')::uuid, p_id, p_azione, p_scena);
end $$;

create or replace function public.mcp_link_vivo(p_chiave text, p_id uuid, p_azione text, p_scena text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb;
begin
  v_a := public.mcp_chiave_apri(p_chiave);
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  return public.mcp_link_vivo_per((v_a ->> 'user_id')::uuid, p_id, p_azione, p_scena);
end $$;

-- la lista degli ammessi: UNICA fonte (0104 § 2), dall'ULTIMA definizione (0114, 6 voci) con la settima
create or replace function sicurezza.oauth_ammessi()
returns text[] language sql immutable set search_path = '' as $$
  select array[
    'POST /rpc/mcp_utente_abilitato',
    'POST /rpc/mcp_utente_crea',
    'POST /rpc/mcp_utente_elenco',
    'POST /rpc/mcp_utente_leggi',
    'POST /rpc/mcp_utente_dati_render',
    'POST /rpc/mcp_utente_render_conta',
    'POST /rpc/mcp_utente_link_vivo'
  ]::text[]
$$;

-- ───────────────────────────────────────────────────────── permessi, funzione per funzione
revoke all on function public.mcp_link_vivo_codice() from public, anon, authenticated;
grant execute on function public.mcp_link_vivo_codice() to service_role;
revoke all on function public.mcp_link_vivo_scena(jsonb, text) from public, anon, authenticated;
grant execute on function public.mcp_link_vivo_scena(jsonb, text) to service_role;
revoke all on function public.mcp_link_vivo_pulisci(jsonb) from public, anon, authenticated;
grant execute on function public.mcp_link_vivo_pulisci(jsonb) to service_role;
revoke all on function public.mcp_vivo_segreto_ok(text) from public, anon, authenticated;
grant execute on function public.mcp_vivo_segreto_ok(text) to service_role;
revoke all on function public.mcp_imposta_segreto(text, text) from public, anon, authenticated;
grant execute on function public.mcp_imposta_segreto(text, text) to service_role;
revoke all on function public.mcp_link_vivo_risolvi(text) from public, anon, authenticated;
grant execute on function public.mcp_link_vivo_risolvi(text) to service_role;
revoke all on function public.mcp_render_conta_vivo(uuid) from public, anon, authenticated;
grant execute on function public.mcp_render_conta_vivo(uuid) to service_role;
revoke all on function public.mcp_link_vivo_per(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.mcp_link_vivo_per(uuid, uuid, text, text) to service_role;
-- le tre del Worker: solo anon (con il segreto) e service_role; mai un token OAuth (fuori da `oauth_ammessi`)
revoke all on function public.mcp_link_vivo_stato(text, text) from public, anon, authenticated;
grant execute on function public.mcp_link_vivo_stato(text, text) to anon, service_role;
revoke all on function public.mcp_link_vivo_dati(text, text) from public, anon, authenticated;
grant execute on function public.mcp_link_vivo_dati(text, text) to anon, service_role;
revoke all on function public.mcp_link_vivo_conta(text, text, text) from public, anon, authenticated;
grant execute on function public.mcp_link_vivo_conta(text, text, text) to anon, service_role;
revoke all on function public.mcp_utente_link_vivo(uuid, text, text) from public, anon, authenticated;
grant execute on function public.mcp_utente_link_vivo(uuid, text, text) to authenticated, service_role;   -- il cancello (0104) la lascia ai soli token con client_id
revoke all on function public.mcp_link_vivo(text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.mcp_link_vivo(text, uuid, text, text) to anon, authenticated, service_role;   -- con la chiave `spk_`, come mcp_leggi
