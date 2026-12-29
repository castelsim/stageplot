-- 0161 — Condivisione di un concerto con i collaboratori, lotto 1a: la parte sul server, SPENTA (29/12/2026).
-- Specifica: analisi/2026-12-29_APP_STORE_PROGETTO/CONDIVISIONE.md §§ 5-10. Nessuna schermata, nessuna mail, nessuna proposta: sono i lotti dopo.
--
-- Le regole di accesso delle tabelle esistenti NON si toccano: progetti, schede e spazi restano leggibili solo dal titolare. Chi è invitato passa da una porta sola:
-- Edge Function `condiviso-leggi` → `cnd_dati` (solo service_role) → filtro in TypeScript.
--
--  1. Tabelle: `stageplot_condivisi` (invito e appartenenza), `stageplot_condivisi_eventi` (registro in sola aggiunta, senza indirizzi), `stageplot_condivisi_prova` (titolari ammessi con
--     l'interruttore a 2). RLS attiva e nessun permesso a nessuno, service_role compreso: ci arrivano solo le funzioni.
--  2. `cnd_membro` e `cnd_invitato` decidono l'appartenenza, per tutte le porte. `cnd_attivo_per(titolare)`: 0 spento (DI SERIE), 2 solo gli account in prova, 1 tutti.
--  3. Quale versione del palco (§ 6): `cnd_scelta`, gemella SQL di `sceltaVersioneCollaboratore` in project-sharing.ts (stesse fixture: test/fixtures/condivisi/versioni.json).
--  4. Account del collaboratore cancellato: `user_id` si svuota per la chiave esterna, il trigger `cnd_account_tolto` svuota l'indirizzo e chiude la riga. Titolare o progetto cancellato: sparisce tutto.
--  5. `bgl_account_solo_biglietteria` e `stageplot_purge_expired` partono dalle definizioni della 0151.
--
-- ACCENSIONE IN PROVA:  insert into public.stageplot_condivisi_prova (user_id) values ('<account titolare>');  update public.mcp_impostazioni set valore = 2 where chiave = 'condivisi';
--   prima: in Supabase la conferma dell'email dev'essere attiva (`cnd_invitato` si fida di auth.users.email_confirmed_at).
-- SPEGNERE (ferma anche la lettura; i dati restano):  update public.mcp_impostazioni set valore = 0 where chiave = 'condivisi';
-- Ritorno completo (solo se la regia lo decide; perde inviti e registro): spegnere, togliere la funzione `condiviso-leggi`, rimettere bgl_account_solo_biglietteria e
--   stageplot_purge_expired della 0151, poi (provato in supabase/tests/condivisi/banco.sh):
--   drop table public.stageplot_condivisi_eventi, public.stageplot_condivisi, public.stageplot_condivisi_prova;
--   drop function public.cnd_invita(uuid, text, text, text[]), public.cnd_cambia(uuid, text, text[]), public.cnd_togli(uuid), public.cnd_chi(uuid), public.cnd_miei(),
--     public.cnd_rispondi(uuid, boolean), public.cnd_esci(uuid), public.cnd_dati(uuid, uuid, uuid), public.cnd_segno(uuid, uuid, uuid), public.cnd_riga(uuid, uuid, uuid),
--     public.cnd_impronta(uuid), public.cnd_membro(uuid, uuid), public.cnd_invitato(uuid, uuid), public.cnd_attivo_per(uuid), public.cnd_pota(), public.cnd_account_tolto(),
--     public.cnd_parti(text[]), public.cnd_testo(text, integer), public.cnd_titolare(uuid), public.cnd_evento(jsonb, text), public.cnd_scelta(jsonb, text, text),
--     public.cnd_gruppo(jsonb, integer), public.cnd_numero(jsonb, integer), public.cnd_spazi_js(text);
--   delete from public.mcp_impostazioni where chiave = 'condivisi';
set lock_timeout = '5s';

-- ═══════════════════════════════════════════════ 1. tabelle
create table if not exists public.stageplot_condivisi (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.stageplot_projects(id) on delete cascade,
  email text check (email = lower(email) and char_length(email) between 3 and 254),
  user_id uuid references auth.users(id) on delete set null,
  livello text not null default 'guarda' check (livello in ('guarda', 'propone')),
  parti text[] not null check (parti <@ array['palco', 'orari', 'scaletta', 'nomi', 'note', 'pasti', 'logistica']::text[] and cardinality(parti) between 1 and 7),
  ancora text check (char_length(ancora) <= 100),
  ancora_gruppo text not null default '' check (char_length(ancora_gruppo) <= 200),
  stato text not null default 'invitato' check (stato in ('invitato', 'attivo', 'rifiutato', 'tolto', 'uscito', 'scaduto')),
  versione integer not null default 1 check (versione >= 1),
  creato_il timestamptz not null default now(),
  scade_il timestamptz not null default now() + interval '30 days',
  risposto_il timestamptz,
  chiuso_il timestamptz,
  constraint stageplot_condivisi_invitato_email check (stato <> 'invitato' or email is not null),
  constraint stageplot_condivisi_attivo_utente check (stato <> 'attivo' or user_id is not null)
);
create unique index if not exists stageplot_condivisi_email_aperta on public.stageplot_condivisi (project_id, email) where stato in ('invitato', 'attivo');
create unique index if not exists stageplot_condivisi_utente_aperto on public.stageplot_condivisi (project_id, user_id) where stato in ('invitato', 'attivo') and user_id is not null;
create index if not exists stageplot_condivisi_per_email on public.stageplot_condivisi (email) where stato = 'invitato';
create index if not exists stageplot_condivisi_per_utente on public.stageplot_condivisi (user_id);

create table if not exists public.stageplot_condivisi_eventi (
  id bigint generated always as identity primary key,
  condiviso_id uuid not null references public.stageplot_condivisi(id) on delete cascade,
  project_id uuid not null references public.stageplot_projects(id) on delete cascade,
  chi uuid references auth.users(id) on delete set null,
  cosa text not null check (cosa in ('invitato', 'cambiato', 'accettato', 'rifiutato', 'tolto', 'uscito', 'scaduto', 'account_tolto')),
  quando timestamptz not null default now()
);
create index if not exists stageplot_condivisi_eventi_condiviso on public.stageplot_condivisi_eventi (condiviso_id);
create index if not exists stageplot_condivisi_eventi_progetto on public.stageplot_condivisi_eventi (project_id);
create index if not exists stageplot_condivisi_eventi_chi on public.stageplot_condivisi_eventi (chi, quando desc);

create table if not exists public.stageplot_condivisi_prova (
  user_id uuid primary key references auth.users(id) on delete cascade,
  creato_il timestamptz not null default now()
);

do $r$ declare t text; begin
  foreach t in array array['stageplot_condivisi', 'stageplot_condivisi_eventi', 'stageplot_condivisi_prova'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated, service_role', t);   -- il registro è in sola aggiunta perché nessuno può scriverci direttamente
    execute format('drop policy if exists o3_oauth_nega on public.%I', t);
    execute format('create policy o3_oauth_nega on public.%I as restrictive for all to authenticated using (not coalesce((select auth.jwt()) ? ''client_id'', false)) with check (not coalesce((select auth.jwt()) ? ''client_id'', false))', t);
  end loop;
end $r$;

-- account del collaboratore cancellato: la chiave esterna svuota `user_id`; qui si svuota anche l'indirizzo e la riga si chiude
create or replace function public.cnd_account_tolto()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.user_id is not null and new.user_id is null then
    new.email := null;
    if new.stato in ('invitato', 'attivo') then
      new.stato := 'uscito'; new.versione := old.versione + 1; new.chiuso_il := now();
      insert into public.stageplot_condivisi_eventi (condiviso_id, project_id, cosa) values (old.id, old.project_id, 'account_tolto');
    end if;
  end if;
  return new;
end $$;
drop trigger if exists cnd_account_tolto on public.stageplot_condivisi;
create trigger cnd_account_tolto before update of user_id on public.stageplot_condivisi for each row execute function public.cnd_account_tolto();

-- ═══════════════════════════════════════════════ 2. interruttore, appartenenza, attrezzi
insert into public.mcp_impostazioni (chiave, valore) values ('condivisi', 0) on conflict (chiave) do nothing;

create or replace function public.cnd_attivo_per(p_uid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select case coalesce((select i.valore from public.mcp_impostazioni i where i.chiave = 'condivisi'), 0)
           when 1 then true
           when 2 then exists (select 1 from public.stageplot_condivisi_prova a where a.user_id = p_uid)
           else false end
$$;

-- LA regola di appartenenza. Ogni porta passa di qui
create or replace function public.cnd_membro(p_utente uuid, p_progetto uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_utente is not null and exists (
    select 1 from public.stageplot_condivisi c join public.stageplot_projects p on p.id = c.project_id
     where c.project_id = p_progetto and c.user_id = p_utente and c.stato = 'attivo'
       and p.deleted_at is null and public.cnd_attivo_per(p.user_id))
$$;

-- la gemella per gli inviti: aperto, non scaduto, indirizzo uguale a quello dell'account E confermato. Vale anche per il solo elenco
create or replace function public.cnd_invitato(p_utente uuid, p_invito uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_utente is not null and exists (
    select 1 from public.stageplot_condivisi c join public.stageplot_projects p on p.id = c.project_id join auth.users u on u.id = p_utente
     where c.id = p_invito and c.stato = 'invitato' and c.scade_il > now()
       and u.email_confirmed_at is not null and lower(u.email) = c.email
       and p.deleted_at is null and public.cnd_attivo_per(p.user_id))
$$;

-- le parti: elenco chiuso, senza doppioni, in ordine fisso. Null = non valide («nomi» e «note» da soli non mostrano niente)
create or replace function public.cnd_parti(p text[])
returns text[] language sql immutable set search_path = '' as $$
  select case when p is null or cardinality(p) not between 1 and 20 or array_position(p, null) is not null
                or not p <@ array['palco', 'orari', 'scaletta', 'nomi', 'note', 'pasti', 'logistica']::text[] or p <@ array['nomi', 'note']::text[] then null
         else array(select z.v from unnest(array['palco', 'orari', 'scaletta', 'nomi', 'note', 'pasti', 'logistica']::text[]) with ordinality z(v, n) where z.v = any(p) order by z.n) end
$$;

-- testo scritto dal titolare che esce prima del filtro in TypeScript, anche a chi non ha ancora accettato (titolo, luogo, nome): niente HTML, indirizzi web, email, telefoni
-- (nemmeno oscurati). Con soldi, IBAN, targa, codici, allergie o una fila di sette cifre comunque separate non esce niente
create or replace function public.cnd_testo(p text, p_max integer)
returns text language plpgsql immutable set search_path = '' as $$
declare v text := normalize(left(coalesce(p, ''), 1000), NFKC); w text;
begin
  v := regexp_replace(v, E'[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]', '', 'g');
  v := regexp_replace(v, E'[\\x01-\\x1f\\x7f-\\x9f]', ' ', 'g');
  v := regexp_replace(v, '<[^<>]*>', ' ', 'g');
  v := translate(v, '<>', '  ');
  v := regexp_replace(v, '[a-z][a-z0-9+.-]{1,20}://\S*|\mwww\.\S*|\m(?:javascript|data|mailto):\S*', ' ', 'gi');
  v := regexp_replace(v, '\S*@\S*', ' ', 'g');
  v := regexp_replace(v, '\m[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|it|net|org|eu|io|info|biz|me|app|dev|link|site|online|shop|xyz|top|ly|gl|co|cc|tv|fm|to|uk|de|fr|es|ch|ru|ai|cloud|zip|click)(?![[:alnum:]])(?:[/?#:]\S*)?', ' ', 'gi');
  v := regexp_replace(v, '\m[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,24}[/?#]\S*', ' ', 'gi');   -- qualunque dominio seguito da un percorso
  if v ~* '[€£$]|\m(?:euro|eur|chf|usd|gbp|iban|compens[a-z]*|cachet|ingaggio|fattur[a-z]*|rimbors[a-z]*|bonific[a-z]*|pagament[oi]|targ[ah]e?|password|psw|pwd|allerg[a-z]*|intolleran[a-z]*|celiac[a-z]*|vegan[a-z]*|vegetarian[a-z]*|a testa|nota privata|non dir(?:e|lo|gli|le))\M'
     or v ~* '\m(?:pin|cod|codic[ei]|combinazione)\M[^0-9:]{0,14}[0-9:]|\m(?:cancello|allarme|citofono|lucchetto|tastierino|badge)\M[^0-9:]{0,14}(?::|[0-9]{3})|\mchiav[ei] (?:sotto|dietro|dentro|nel|nella|in)\M'
     or v ~* '\m(?:porta|portone|wi-?fi|pass|serratura|cassaforte|sbarra|cancelletto)\M[ :.-]{0,4}[0-9]{3}'
     or v ~ '\m[A-Z]{2} ?[0-9]{5,6}\M'
     or v ~* '\m[a-z]{2}[ ./-]?[0-9]{3}[ ./-]?[a-z]{2}\M|\m[a-z]{6}[0-9]{2}[a-z][0-9]{2}[a-z][0-9]{3}[a-z]\M|\m[a-z]{2}[0-9]{2} ?(?:[a-z] ?)?[0-9][0-9 ]{9,}' then return null; end if;
  v := regexp_replace(public.sch_maschera_titolo(v), '•+ ?[0-9]{0,4}', ' ', 'g');
  -- date, orari e CAP non sono telefoni; il resto, sette cifre di fila comunque separate, sì
  w := regexp_replace(v, '(?<![0-9][^[:alnum:]]{0,3})\m(?:[0-9]{1,2} [0-9]{1,2} 20[0-9]{2}|(?:1[5-9]|20)[0-9]{2}(?: ?[‐‑–— -] ?(?:1[5-9]|20)[0-9]{2})?)\M(?![^[:alnum:]]{0,3}[0-9])', ' x ', 'g');
  w := regexp_replace(w, '(?<![0-9][^[:alnum:]]{0,3})\m(?:[1-9]|[12][0-9]|3[01])(?:, ?(?:[1-9]|[12][0-9]|3[01])){1,8} (?=(?:gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre)\M)', ' x ', 'gi');
  w := regexp_replace(w, '\m(?:[0-9]{1,2}[/.-][0-9]{1,2}(?:[/.-][0-9]{2,4})?|[0-9]{4}-[0-9]{2}-[0-9]{2}|[0-9]{1,2}[:.][0-9]{2}|(?:19|20)[0-9]{2}[/-](?:19|20)?[0-9]{2}|[0-9]{5}(?= +[[:alpha:]]))\M', ' x ', 'g');
  if w ~ '[0-9](?:[^[:alnum:]×]{0,3}[0-9]){6,}' then return null; end if;
  return nullif(btrim(left(btrim(regexp_replace(v, '\s+', ' ', 'g')), p_max), ' ,;:·–—-'), '');
end $$;

create or replace function public.cnd_titolare(p_uid uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('email', u.email, 'nome', coalesce(
      public.cnd_testo(u.raw_user_meta_data ->> 'full_name', 40), public.cnd_testo(u.raw_user_meta_data ->> 'name', 40)))
    from auth.users u where u.id = p_uid
$$;

-- ═══════════════════════════════════════════════ 3. quale versione del palco (§ 6), gemella di project-sharing.ts
-- gli spazi di JavaScript (\s e trim)
create or replace function public.cnd_spazi_js(p text)
returns text language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(coalesce(p, ''), E'[\\t\\n\\x0b\\f\\r \u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g'), ' ')
$$;

-- `numeroVisibile`: scritto, «vN» in fondo al titolo, nome di serie = posizione (da 0); 0 = nessuno
create or replace function public.cnd_numero(p_v jsonb, p_i integer)
returns integer language plpgsql immutable set search_path = '' as $$
declare s jsonb := p_v -> 'state'; n numeric; m text[]; nome text;
begin
  if jsonb_typeof(s -> 'versione') = 'number' then
    n := (s ->> 'versione')::numeric;
    if n = trunc(n) and n between 1 and 999 then return n::integer; end if;
  end if;
  if jsonb_typeof(s -> 'titolo') = 'string' then
    m := regexp_match(public.cnd_spazi_js(s ->> 'titolo'), '(?<![A-Za-z0-9_])v([0-9]{1,3})(?![A-Za-z0-9_])(?: ?[·–—-] ?[0-9]{1,2}[/.-][0-9]{1,2}[/.-][0-9]{2,4})?$', 'i');
    if m is not null and m[1]::integer between 1 and 999 then return m[1]::integer; end if;
  end if;
  nome := public.cnd_spazi_js(p_v ->> 'name');
  return case when nome = '' or nome ~* '^(?:Variante|Versione) [0-9]+$' then p_i + 1 else 0 end;
end $$;

-- `varianteDi`: il gruppo di versioni a cui una versione appartiene
create or replace function public.cnd_gruppo(p_v jsonb, p_i integer)
returns text language plpgsql immutable set search_path = '' as $$
declare n text := '';
begin
  if jsonb_typeof(p_v -> 'state' -> 'variante') = 'string' then n := lower(left(public.cnd_spazi_js(normalize(p_v -> 'state' ->> 'variante', nfc)), 60)); end if;
  if n <> '' then return 'n:' || n; end if;
  if public.cnd_numero(p_v, p_i) > 0 then return ''; end if;
  return 'l:' || left(lower(public.cnd_spazi_js(p_v ->> 'name')), 190);
end $$;

-- la versione che vede un collaboratore: {id, numero, gruppo, nome, stato}; null = l'àncora non c'è più e nemmeno la sua alternativa (nessun ripiego)
create or replace function public.cnd_scelta(p_doc jsonb, p_ancora text, p_gruppo text)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare r record; g text; v_out jsonb; v_best integer := -1;
begin
  if jsonb_typeof(p_doc) is distinct from 'object' then return null; end if;
  if jsonb_typeof(p_doc -> 'variants') is distinct from 'array' then   -- documento piatto (vecchio): una versione sola, senza codice
    return case when p_ancora is null then jsonb_build_object('id', null, 'numero', public.cnd_numero(jsonb_build_object('state', p_doc), 0), 'gruppo', '', 'nome', '', 'stato', p_doc) end;
  end if;
  for r in select z.v, (row_number() over (order by z.o))::integer - 1 as i from jsonb_array_elements(p_doc -> 'variants') with ordinality z(v, o)
            where jsonb_typeof(z.v) = 'object' and jsonb_typeof(z.v -> 'state') = 'object' and jsonb_typeof(z.v -> 'id') = 'string' order by z.o loop
    if r.v ->> 'id' = p_ancora then g := public.cnd_gruppo(r.v, r.i); exit; end if;
  end loop;
  g := coalesce(g, p_gruppo, '');
  for r in select z.v, (row_number() over (order by z.o))::integer - 1 as i from jsonb_array_elements(p_doc -> 'variants') with ordinality z(v, o)
            where jsonb_typeof(z.v) = 'object' and jsonb_typeof(z.v -> 'state') = 'object' and jsonb_typeof(z.v -> 'id') = 'string' order by z.o loop
    if public.cnd_gruppo(r.v, r.i) = g and public.cnd_numero(r.v, r.i) >= v_best then   -- a pari numero vince l'ultima nell'elenco, come il link
      v_best := public.cnd_numero(r.v, r.i);
      v_out := jsonb_build_object('id', r.v ->> 'id', 'numero', v_best, 'gruppo', g, 'nome', coalesce(r.v ->> 'name', ''), 'stato', r.v -> 'state');
    end if;
  end loop;
  return v_out;
end $$;

-- data, ora e luogo di UNA versione. `ev_evento` guarda la versione aperta: gli si passa un documento con la sola versione scelta, così aprirne un'altra non cambia la data del collaboratore
create or replace function public.cnd_evento(p_stato jsonb, p_info text)
returns jsonb language plpgsql stable set search_path = '' as $$
declare e jsonb;
begin
  if p_stato is null then return '{}'::jsonb; end if;
  e := public.ev_evento(jsonb_build_object('variants', jsonb_build_array(jsonb_build_object('id', 'x', 'state', p_stato)), 'active', 'x'), p_info);
  return jsonb_build_object('data', e -> 'data', 'ora', e -> 'ora', 'luogo', public.cnd_testo(p_stato ->> 'luogo', 120),
    'data_da_chiarire', e ? 'date_discordi', 'ora_da_chiarire', e ? 'ore_discordi');
end $$;

-- ═══════════════════════════════════════════════ 4. porte dell'app (sessione normale)
create or replace function public.cnd_invita(p_id uuid, p_email text, p_livello text, p_parti text[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v_email text := lower(btrim(coalesce(p_email, ''))); v_parti text[] := public.cnd_parti(p_parti); v_doc jsonb; v_a jsonb; v_i integer; v_id uuid;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if not exists (select 1 from public.stageplot_projects p where p.id = p_id and p.user_id = v_uid and p.deleted_at is null) then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not public.cnd_attivo_per(v_uid) then return jsonb_build_object('ok', false, 'errore', 'condivisi_spenti'); end if;
  if v_parti is null or p_livello is null or p_livello not in ('guarda', 'propone') or char_length(v_email) > 254
     or v_email !~ '^[^[:space:]@<>"(),:;\\]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$' then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi'); end if;
  if exists (select 1 from auth.users u where u.id = v_uid and lower(u.email) = v_email) then return jsonb_build_object('ok', false, 'errore', 'sei_tu'); end if;
  -- lucchetti sempre in quest'ordine: account (tetto del giorno), poi progetto
  perform pg_advisory_xact_lock(hashtextextended('cnd-account:' || v_uid::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('cnd:' || p_id::text, 0));
  with s as (update public.stageplot_condivisi c set stato = 'scaduto', versione = c.versione + 1, chiuso_il = now()
              where c.project_id = p_id and c.stato = 'invitato' and c.scade_il <= now() returning c.id)
  insert into public.stageplot_condivisi_eventi (condiviso_id, project_id, cosa) select s.id, p_id, 'scaduto' from s;
  if exists (select 1 from public.stageplot_condivisi c where c.project_id = p_id and c.email = v_email and c.stato in ('invitato', 'attivo')) then
    return jsonb_build_object('ok', false, 'errore', 'gia_invitato'); end if;
  if (select count(*) from public.stageplot_condivisi c where c.project_id = p_id and c.stato in ('invitato', 'attivo')) >= 20
     or (select count(*) from public.stageplot_condivisi_eventi e where e.chi = v_uid and e.cosa = 'invitato' and e.quando > now() - interval '1 day') >= 30 then
    return jsonb_build_object('ok', false, 'errore', 'troppi'); end if;
  -- l'àncora: la versione aperta adesso (la prima, se il documento non lo dice)
  select p.data into v_doc from public.stageplot_projects p where p.id = p_id and p.deleted_at is null;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if jsonb_typeof(v_doc -> 'variants') = 'array' then
    select x.v, x.i into v_a, v_i from (
      select z.v, (row_number() over (order by z.o))::integer - 1 as i from jsonb_array_elements(v_doc -> 'variants') with ordinality z(v, o)
       where jsonb_typeof(z.v) = 'object' and jsonb_typeof(z.v -> 'state') = 'object' and jsonb_typeof(z.v -> 'id') = 'string') x
     order by (x.v ->> 'id' = v_doc ->> 'active') desc nulls last, x.i limit 1;
  end if;
  insert into public.stageplot_condivisi (project_id, email, livello, parti, ancora, ancora_gruppo)
    values (p_id, v_email, p_livello, v_parti, v_a ->> 'id', case when v_a is null then '' else public.cnd_gruppo(v_a, v_i) end) returning id into v_id;
  insert into public.stageplot_condivisi_eventi (condiviso_id, project_id, chi, cosa) values (v_id, p_id, v_uid, 'invitato');
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

create or replace function public.cnd_cambia(p_id uuid, p_livello text, p_parti text[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v_parti text[] := public.cnd_parti(p_parti); v_prog uuid; v_ver integer;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  select c.project_id into v_prog from public.stageplot_condivisi c join public.stageplot_projects p on p.id = c.project_id
   where c.id = p_id and p.user_id = v_uid and p.deleted_at is null;
  if v_prog is null then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not public.cnd_attivo_per(v_uid) then return jsonb_build_object('ok', false, 'errore', 'condivisi_spenti'); end if;
  if v_parti is null or p_livello is null or p_livello not in ('guarda', 'propone') then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi'); end if;
  update public.stageplot_condivisi c set livello = p_livello, parti = v_parti, versione = c.versione + 1
   where c.id = p_id and (c.stato = 'attivo' or (c.stato = 'invitato' and c.scade_il > now())) returning c.versione into v_ver;
  if v_ver is null then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  insert into public.stageplot_condivisi_eventi (condiviso_id, project_id, chi, cosa) values (p_id, v_prog, v_uid, 'cambiato');
  return jsonb_build_object('ok', true, 'versione', v_ver);
end $$;

-- togliere si può sempre, anche a interruttore spento e col progetto nel Cestino
create or replace function public.cnd_togli(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v_prog uuid; v_n integer;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  update public.stageplot_condivisi c set stato = 'tolto', versione = c.versione + 1, chiuso_il = now()
   where c.id = p_id and c.stato in ('invitato', 'attivo') and exists (select 1 from public.stageplot_projects p where p.id = c.project_id and p.user_id = v_uid)
   returning c.project_id into v_prog;
  if v_prog is null then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  insert into public.stageplot_condivisi_eventi (condiviso_id, project_id, chi, cosa) values (p_id, v_prog, v_uid, 'tolto');
  -- togliere non chiude il link pubblico né le immagini vive: si contano, l'app lo dice
  select (select count(*) from public.stageplot_projects p where p.id = v_prog and p.share_token is not null)
       + (select count(*) from public.mcp_link_vivi l where l.project_id = v_prog and l.revocato_il is null) into v_n;
  return jsonb_build_object('ok', true, 'link_attivi', v_n, 'inviti_aperti', (select count(*) from public.stageplot_condivisi c where c.project_id = v_prog and c.stato = 'invitato' and c.scade_il > now()));
end $$;

create or replace function public.cnd_chi(p_progetto uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v_doc jsonb; v_out jsonb;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  select p.data into v_doc from public.stageplot_projects p where p.id = p_progetto and p.user_id = v_uid and p.deleted_at is null;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'email', c.email, 'livello', c.livello, 'parti', to_jsonb(c.parti), 'versione', c.versione,
           'stato', case when c.stato = 'invitato' and c.scade_il <= now() then 'scaduto' else c.stato end,
           'creato_il', c.creato_il, 'scade_il', c.scade_il, 'risposto_il', c.risposto_il, 'chiuso_il', c.chiuso_il,
           -- quale versione vede (§ 6). `null` = la sua alternativa non c'è più: vede «sta sistemando il palco» e il titolare lo deve sapere
           'vede', case when c.stato in ('invitato', 'attivo') then (select case when s.x is null then null else (s.x - 'stato') - 'gruppo' end from (select public.cnd_scelta(v_doc, c.ancora, c.ancora_gruppo) x) s) end)
           order by c.creato_il desc, c.id), '[]'::jsonb) into v_out
    from (select * from public.stageplot_condivisi y where y.project_id = p_progetto order by (y.stato in ('invitato', 'attivo')) desc, y.creato_il desc limit 200) c;
  return jsonb_build_object('ok', true, 'attivo', public.cnd_attivo_per(v_uid), 'condivisi', v_out);
end $$;

create or replace function public.cnd_miei()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v_inviti jsonb; v_concerti jsonb;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  with mie as (
    select c.*, 'invito' as cosa from public.stageplot_condivisi c
     where c.stato = 'invitato' and c.email = (select lower(u.email) from auth.users u where u.id = v_uid) and public.cnd_invitato(v_uid, c.id)
    union all
    select c.*, 'concerto' from public.stageplot_condivisi c where c.stato = 'attivo' and c.user_id = v_uid and public.cnd_membro(v_uid, c.project_id)
  ), voci as (
    select m.cosa, m.creato_il, m.id, jsonb_build_object('id', case when m.cosa = 'invito' then m.id else m.project_id end, 'titolo', public.cnd_testo(p.title, 60), 'livello', m.livello,
             'titolare', public.cnd_titolare(p.user_id))
           || public.cnd_evento(public.cnd_scelta(p.data, m.ancora, m.ancora_gruppo) -> 'stato',
                                (select s.testo from public.stageplot_scheda_sezioni s where s.project_id = p.id and s.sezione = 'info')) as v
      from mie m join public.stageplot_projects p on p.id = m.project_id order by m.creato_il desc limit 200
  )
  select coalesce(jsonb_agg(x.v order by x.creato_il desc, x.id) filter (where x.cosa = 'invito'), '[]'::jsonb),
         coalesce(jsonb_agg(x.v order by x.creato_il desc, x.id) filter (where x.cosa = 'concerto'), '[]'::jsonb) into v_inviti, v_concerti from voci x;
  return jsonb_build_object('ok', true, 'inviti', v_inviti, 'concerti', v_concerti);
end $$;

create or replace function public.cnd_rispondi(p_id uuid, p_si boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v_c record; v_mia text; v_n integer;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if p_si is null then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi'); end if;
  select c.project_id into v_c from public.stageplot_condivisi c where c.id = p_id;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  perform pg_advisory_xact_lock(hashtextextended('cnd:' || v_c.project_id::text, 0));
  select c.project_id, c.email, c.stato, c.scade_il, c.user_id, p.user_id as titolare, p.deleted_at into v_c
    from public.stageplot_condivisi c join public.stageplot_projects p on p.id = c.project_id where c.id = p_id;
  if not found or v_c.deleted_at is not null or not public.cnd_attivo_per(v_c.titolare) then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if v_c.stato = 'attivo' and v_c.user_id = v_uid then return jsonb_build_object('ok', false, 'errore', 'gia_dentro'); end if;
  if v_c.stato <> 'invitato' or v_c.scade_il <= now() then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  select lower(u.email) into v_mia from auth.users u where u.id = v_uid;
  if v_mia is distinct from v_c.email then return jsonb_build_object('ok', false, 'errore', 'altro_indirizzo'); end if;   -- l'invito esiste, ma non si dice per chi né per che cosa
  if not public.cnd_invitato(v_uid, p_id) then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;   -- indirizzo non confermato
  if p_si and (v_c.titolare = v_uid or exists (select 1 from public.stageplot_condivisi c where c.project_id = v_c.project_id and c.user_id = v_uid and c.stato = 'attivo')) then
    -- un secondo invito alla stessa persona, su un altro suo indirizzo, si chiude: «Togli» sul primo non deve lasciarle una porta aperta
    if v_c.titolare <> v_uid then
      update public.stageplot_condivisi c set stato = 'rifiutato', user_id = v_uid, versione = c.versione + 1, risposto_il = now(), chiuso_il = now() where c.id = p_id and c.stato = 'invitato';
      insert into public.stageplot_condivisi_eventi (condiviso_id, project_id, chi, cosa) values (p_id, v_c.project_id, v_uid, 'rifiutato');
    end if;
    return jsonb_build_object('ok', false, 'errore', 'gia_dentro'); end if;
  update public.stageplot_condivisi c set stato = case when p_si then 'attivo' else 'rifiutato' end, user_id = v_uid, versione = c.versione + 1, risposto_il = now(),
         chiuso_il = case when p_si then null else now() end
   where c.id = p_id and c.stato = 'invitato';
  get diagnostics v_n = row_count;
  if v_n <> 1 then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  insert into public.stageplot_condivisi_eventi (condiviso_id, project_id, chi, cosa) values (p_id, v_c.project_id, v_uid, case when p_si then 'accettato' else 'rifiutato' end);
  return case when p_si then jsonb_build_object('ok', true, 'progetto', v_c.project_id) else jsonb_build_object('ok', true) end;
end $$;

-- uscire si può sempre, anche a interruttore spento
create or replace function public.cnd_esci(p_progetto uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v_id uuid;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  update public.stageplot_condivisi c set stato = 'uscito', versione = c.versione + 1, chiuso_il = now()
   where c.project_id = p_progetto and c.user_id = v_uid and c.stato = 'attivo' returning c.id into v_id;
  if v_id is null then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  insert into public.stageplot_condivisi_eventi (condiviso_id, project_id, chi, cosa) values (v_id, p_progetto, v_uid, 'uscito');
  return jsonb_build_object('ok', true);
end $$;

-- ═══════════════════════════════════════════════ 5. la porta di `condiviso-leggi` (SOLO service_role; leggere non scrive niente)
-- quale riga vale: quella del membro, oppure (`p_come`) l'invito che il titolare del progetto vuole provare. Null = non trovato, qualunque sia il motivo
create or replace function public.cnd_riga(p_uid uuid, p_progetto uuid, p_come uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select case when p_come is null then
      (select c.id from public.stageplot_condivisi c where c.project_id = p_progetto and c.user_id = p_uid and c.stato = 'attivo' and public.cnd_membro(p_uid, p_progetto))
    else
      (select c.id from public.stageplot_condivisi c join public.stageplot_projects p on p.id = c.project_id
        where c.id = p_come and c.project_id = p_progetto and p.user_id = p_uid and p.deleted_at is null and public.cnd_attivo_per(p_uid)
          and (c.stato = 'attivo' or (c.stato = 'invitato' and c.scade_il > now())))
    end
$$;

-- segnatempo opaco (§ 8): aggiornamento del progetto + revisione della scheda + versione dell'invito + nome del titolare
create or replace function public.cnd_impronta(p_riga uuid)
returns text language sql stable security definer set search_path = '' as $$
  select encode(sha256(convert_to(concat_ws('|', c.id, c.versione, extract(epoch from p.updated_at), coalesce(s.revisione, -1), public.cnd_titolare(p.user_id)::text), 'UTF8')), 'hex')
    from public.stageplot_condivisi c join public.stageplot_projects p on p.id = c.project_id left join public.stageplot_schede s on s.project_id = p.id where c.id = p_riga
$$;

create or replace function public.cnd_segno(p_uid uuid, p_progetto uuid, p_come uuid default null)
returns text language sql stable security definer set search_path = '' as $$
  select public.cnd_impronta(public.cnd_riga(p_uid, p_progetto, p_come))
$$;

-- i dati GREZZI, già ridotti alle parti accese: palco spento = niente disegno né planimetria, parte spenta = nemmeno il testo della scheda. Il filtro fine è in _shared/condivisi.ts
create or replace function public.cnd_dati(p_uid uuid, p_progetto uuid, p_come uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_riga uuid := public.cnd_riga(p_uid, p_progetto, p_come); c record; v_info text; v_palco boolean; v_doc jsonb; v_eventi jsonb; v_sez jsonb; v_sc jsonb; v_org jsonb; v_note boolean := false;
begin
  if v_riga is null then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  select x.livello, x.parti, x.ancora, x.ancora_gruppo, p.user_id as titolare, p.title, p.data, p.venue_image into c
    from public.stageplot_condivisi x join public.stageplot_projects p on p.id = x.project_id where x.id = v_riga;
  v_palco := 'palco' = any(c.parti);
  select s.testo into v_info from public.stageplot_scheda_sezioni s where s.project_id = p_progetto and s.sezione = 'info';
  if jsonb_typeof(c.data -> 'variants') = 'array' then
    select jsonb_build_object('variants', coalesce(jsonb_agg(jsonb_build_object('id', z.v -> 'id', 'name', z.v -> 'name', 'state', case when v_palco then z.v -> 'state' else
               jsonb_strip_nulls(jsonb_build_object('titolo', z.v -> 'state' -> 'titolo', 'variante', z.v -> 'state' -> 'variante', 'versione', z.v -> 'state' -> 'versione')) end) order by z.o), '[]'::jsonb)),
           coalesce(jsonb_object_agg(z.v ->> 'id', public.cnd_evento(z.v -> 'state', v_info)), '{}'::jsonb)
      into v_doc, v_eventi
      from jsonb_array_elements(c.data -> 'variants') with ordinality z(v, o)
     where jsonb_typeof(z.v) = 'object' and jsonb_typeof(z.v -> 'state') = 'object' and jsonb_typeof(z.v -> 'id') = 'string';
  elsif jsonb_typeof(c.data) = 'object' then
    v_doc := case when v_palco then c.data else '{}'::jsonb end;
    v_eventi := jsonb_build_object('', public.cnd_evento(c.data, v_info));
  end if;
  select coalesce(jsonb_object_agg(s.sezione, s.testo), '{}'::jsonb) into v_sez from public.stageplot_scheda_sezioni s
   where s.project_id = p_progetto and s.sezione = any(array_remove(array[case when 'orari' = any(c.parti) then 'convocazioni' end, case when 'scaletta' = any(c.parti) then 'scaletta' end,
                                                                 case when 'pasti' = any(c.parti) then 'pasti' end, case when 'logistica' = any(c.parti) then 'logistica' end], null));
  -- la colonna «Note» della scaletta è una somma: nota per il fonico, microfoni, ora, ma anche la fonte («chi l'ha detto e quando») e il commento del titolare. Si riscrive dallo spazio
  -- senza gli ultimi due; se lo spazio non c'è, o il testo non viene da lì, `scaletta_note` resta falso e la colonna non esce
  if v_sez ? 'scaletta' then
    select z.dati into v_sc from public.stageplot_spazi z where z.project_id = p_progetto and z.spazio = 'scaletta';
    select z.dati into v_org from public.stageplot_spazi z where z.project_id = p_progetto and z.spazio = 'organico';
    if jsonb_typeof(v_sc -> 'voci') = 'array' and public.sp_tronca_md(public.sp_scaletta_md(v_sc, v_org), 'scaletta') = v_sez ->> 'scaletta' then
      v_sc := jsonb_set(v_sc, '{voci}', (select coalesce(jsonb_agg((z.v - 'fonte') - 'note' order by z.o), '[]'::jsonb) from jsonb_array_elements(v_sc -> 'voci') with ordinality z(v, o)));
      v_sez := jsonb_set(v_sez, '{scaletta}', to_jsonb(public.sp_tronca_md(public.sp_scaletta_md(v_sc, v_org), 'scaletta'))); v_note := true;
    end if;
  end if;
  return jsonb_build_object('ok', true, 'segno', public.cnd_impronta(v_riga), 'titolare', public.cnd_titolare(c.titolare), 'titolo', public.cnd_testo(c.title, 120), 'livello', c.livello, 'parti', to_jsonb(c.parti),
    'ancora', c.ancora, 'ancora_gruppo', c.ancora_gruppo, 'documento', v_doc, 'eventi', v_eventi, 'planimetria', case when v_palco then c.venue_image end, 'sezioni', v_sez, 'scaletta_note', v_note and 'note' = any(c.parti));
end $$;

-- inviti scaduti: si segnano. Inviti chiusi da più di 30 giorni: si svuotano indirizzo e account (il registro resta, senza indirizzi)
create or replace function public.cnd_pota()
returns integer language plpgsql security definer set search_path = '' as $$
declare a integer; b integer;
begin
  with s as (update public.stageplot_condivisi c set stato = 'scaduto', versione = c.versione + 1, chiuso_il = now()
              where c.stato = 'invitato' and c.scade_il <= now() returning c.id, c.project_id)
  insert into public.stageplot_condivisi_eventi (condiviso_id, project_id, cosa) select s.id, s.project_id, 'scaduto' from s;
  get diagnostics a = row_count;
  update public.stageplot_condivisi c set email = null, user_id = null
   where c.stato in ('rifiutato', 'tolto', 'uscito', 'scaduto') and c.chiuso_il < now() - interval '30 days' and (c.email is not null or c.user_id is not null);
  get diagnostics b = row_count;
  return a + b;
end $$;

-- ═══════════════════════════════════════════════ 6. permessi
do $r$ declare f record; begin
  for f in select p.oid::regprocedure as firma, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'cnd\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.firma);
    if f.proname in ('cnd_invita', 'cnd_cambia', 'cnd_togli', 'cnd_chi', 'cnd_miei', 'cnd_rispondi', 'cnd_esci') then execute format('grant execute on function %s to authenticated', f.firma);
    elsif f.proname in ('cnd_dati', 'cnd_segno', 'cnd_pota') then execute format('grant execute on function %s to service_role', f.firma); end if;
  end loop;
end $r$;

-- ═══════════════════════════════════════════════ 7. pulizie condivise (dalla 0151, con le tabelle nuove)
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
     -- U4 (0112): l'elenco di blocco del connettore (un account bloccato non è «solo biglietteria»)
     and not exists (select 1 from public.mcp_bloccati where user_id = p_uid)
     -- scheda evento (0116) e permessi per app collegata
     and not exists (select 1 from public.stageplot_schede where user_id = p_uid)
     and not exists (select 1 from public.stageplot_scheda_sezioni where user_id = p_uid)
     and not exists (select 1 from public.stageplot_scheda_storico where user_id = p_uid)
     and not exists (select 1 from public.mcp_permessi where user_id = p_uid)
     -- spazi dedicati
     and not exists (select 1 from public.stageplot_spazi where user_id = p_uid)
     -- cronologia del palco (0127)
     and not exists (select 1 from public.stageplot_palco_storico where user_id = p_uid)
     -- E2a (0146): i conteggi di frequenza delle scritture del palco
     and not exists (select 1 from public.mcp_palco_uso where user_id = p_uid)
     -- chi ha quale versione (0151)
     and not exists (select 1 from public.stageplot_impronte where user_id = p_uid)
     and not exists (select 1 from public.stageplot_invii where user_id = p_uid)
     -- condivisione con i collaboratori (0161)
     and not exists (select 1 from public.stageplot_condivisi where user_id = p_uid)
     and not exists (select 1 from public.stageplot_condivisi_eventi where chi = p_uid)
     and not exists (select 1 from public.stageplot_condivisi_prova where user_id = p_uid)
$$;

create or replace function public.stageplot_purge_expired()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare a int; f int; l int; bp int; bi int; bt int; pp int := 0; fs int := 0; ss int := 0; g int; pu int := 0; im int := 0; cn int := 0;
begin
  delete from public.analytics_events  where created_at   < now() - interval '30 days';
  get diagnostics a = row_count;
  delete from public.feedback_throttle where window_start < now() - interval '7 days';
  get diagnostics f = row_count;
  delete from public.landing_throttle  where window_start < now() - interval '7 days';
  get diagnostics l = row_count;
  update public.bgl_prenotazioni p
     set nome = null, cognome = null, email = null, email_norm = null, token_hash = null, ip_hash = null,
         anonimizzata_il = now()
    from public.bgl_eventi e
   where p.evento_id = e.id and p.anonimizzata_il is null and e.inizio < now() - interval '30 days';
  get diagnostics bp = row_count;
  update public.bgl_prenotazioni p set ip_hash = null
    from public.bgl_eventi e
   where p.evento_id = e.id and p.ip_hash is not null and e.inizio < now() - interval '1 day';
  get diagnostics bi = row_count;
  delete from public.bgl_throttle where window_start < now() - interval '7 days';
  get diagnostics bt = row_count;
  begin pp := public.palco_storico_pota(); exception when others then pp := -1; end;
  -- segnalazioni: la riga resta (testo, stato, risposta), l'istantanea del progetto e il contesto tecnico no. SPENTA di serie (valore 0): la accende Simone.
  -- Le segnalazioni «elemento» (hint) portano l'elemento in revisione in `tech_context`: non si toccano.
  begin
    select coalesce((select i.valore from public.mcp_impostazioni i where i.chiave = 'feedback_snapshot_giorni'), 0) into g;
    if g > 0 then
      update public.feedback fb set project_snapshot = null, tech_context = '{}'::jsonb
       where fb.created_at < now() - make_interval(days => g) and coalesce(fb.hint, '') <> 'elemento'
         and (fb.project_snapshot is not null or fb.tech_context <> '{}'::jsonb);
      get diagnostics fs = row_count;
    end if;
  exception when others then fs := -1; end;
  -- storico della scheda e degli spazi: ultime 200 revisioni per progetto e sezione
  begin
    delete from public.stageplot_scheda_storico h
     where h.id in (select r.id from (select s.id, row_number() over (partition by s.project_id, s.sezione order by s.id desc) as rn
                                        from public.stageplot_scheda_storico s) r where r.rn > 200);
    get diagnostics ss = row_count;
  exception when others then ss := -1; end;
  -- E2a (0146): i conteggi delle scritture del palco oltre i 2 giorni
  begin
    delete from public.mcp_palco_uso u where u.minuto < now() - interval '2 days';
    get diagnostics pu = row_count;
  exception when others then pu := -1; end;
  -- chi ha quale versione (0151): copie del palco mai collegate a un invio, oltre 30 giorni
  begin im := public.invii_pota(); exception when others then im := -1; end;
  -- condivisione (0161): inviti scaduti segnati, indirizzi degli inviti chiusi da più di 30 giorni svuotati
  begin cn := public.cnd_pota(); exception when others then cn := -1; end;
  return jsonb_build_object('analytics_events', a, 'feedback_throttle', f, 'landing_throttle', l,
    'bgl_anonimizzate', bp, 'bgl_impronte', bi, 'bgl_throttle', bt, 'palco_storico_potati', pp,
    'feedback_istantanee_tolte', fs, 'scheda_storico_potato', ss, 'palco_uso_tolto', pu, 'impronte_tolte', im, 'condivisi_potati', cn);
end;
$$;
revoke all on function public.stageplot_purge_expired() from public, anon, authenticated;
grant execute on function public.stageplot_purge_expired() to service_role;
