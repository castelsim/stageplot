-- 0100 — «Difese authenticated»: la seconda serratura dietro le policy RLS, per gli utenti con account
-- (revisione di sicurezza del 20/12/2026: M5, B5, B9, B10, B14, B20, B23, I11).
--
-- PERCHÉ. Supabase dà di serie al ruolo `authenticated` (chiunque abbia un account) i permessi INSERT/UPDATE/DELETE su ogni
-- tabella di `public`. Oggi nessun dato è esposto perché, dove manca la policy per quel comando, RLS rifiuta la scrittura:
-- ma è UNA sola difesa. Una policy sbagliata in futuro (es. `using (true)`) aprirebbe il catalogo `equip_*`, i contatori, le
-- segnalazioni o il registro delle Orchestre a qualsiasi utente registrato. Qui si toglie la prima serratura: dove non c'è
-- nessuna policy per un comando, `authenticated` non ha nemmeno il permesso di provarlo. È lo stesso modello della 0095 (per `anon`).
--
-- COSA NON CAMBIA PER GLI UTENTI (verificato nel codice del 21/12 e sul catalogo di produzione, in sola lettura):
--   · si revoca SOLO ciò per cui non esiste nessuna policy di quel comando per `authenticated` (né «for all»): una scrittura di quel
--     tipo veniva già rifiutata (o, per UPDATE/DELETE, non toccava nessuna riga) dalla policy;
--   · l'app (editor, Orchestre, biglietteria, inventario, programma) scrive solo dove la policy lo prevede, o tramite funzioni
--     `security definer` (che non dipendono dai permessi di chi chiama); le Edge Functions usano `service_role`;
--   · i permessi per COLONNA di `pro_profili` e `inv_articoli` (modello, note, aggiornato) non cambiano.
--
-- COSA CAMBIA per chi scrive dove non può: invece di «0 righe» (o «violazione RLS») riceve 401/403 (permission denied).
--
-- 1. M5 — tabelle: via i permessi senza policy; MAINTAIN (VACUUM/ANALYZE/LOCK…) via da tutte; permessi predefiniti delle tabelle future.
-- 2. B14 — `sp_requests`: progetto e contatto devono essere dell'utente.
-- 3. B5  — `pro_link_chk`: niente `" ' < >` nel link.
-- 4. B9  — `bgl_ts`: niente `infinity` e date fuori da [oggi − 1 anno, oggi + 5 anni].
-- 5. B10 — biglietteria e programmi: un organizzatore non più abilitato non resta online (pagina evento, programma, nuove prenotazioni).
-- 6. B20 — inventario: `stato`, `assegnato_a`, date di consegna/rientro si cambiano solo da funzioni (`inv_movimento`, `inv_stato_imposta`).
-- 7. B23 — `feedback.user_email` si azzera quando l'account non esiste più.
-- 8. I11 — le funzioni trigger non sono eseguibili da anon/authenticated/PUBLIC.
--
-- Idempotente: si può ripassare senza effetti. Prova: `orchestre/test/rls-difese-authenticated.test.mjs` (con Supabase locale), girata
-- da `.github/workflows/orchestre-rls.yml` (le migrazioni cambiano → il workflow parte).

-- ═══════════════════════════════════════════════════════════════ 1. M5 — tabelle: via ciò che non ha policy
-- Elenco calcolato sul catalogo di produzione il 21/12 (privilegio concesso ad `authenticated` e nessuna policy di quel comando).
-- `analytics_events`: resta solo INSERT (policy «analytics insert authenticated», lista chiusa di eventi); nessuno legge né cambia le righe.
revoke select, update, delete on table public.analytics_events from authenticated;
-- Catalogo attrezzatura: lettura a tutti, scrittura solo `service_role` (nessuna policy di scrittura).
revoke insert, update, delete on table
  public.equip_accessory, public.equip_compat_rule, public.equip_connection,
  public.equip_document, public.equip_product, public.equip_product_document
from authenticated;
-- Segnalazioni e contatori d'uso: li scrivono solo le Edge Functions e le funzioni (service_role / security definer).
revoke all on table public.feedback, public.uso_counters from authenticated;
-- Orchestre: queste tabelle si leggono con la policy di SELECT e si scrivono SOLO da funzioni security definer.
revoke insert, update, delete on table
  public.orc_application_events, public.orc_audit_log, public.orc_client_request_slots, public.orc_client_requests,
  public.orc_instruments, public.orc_invitation_dates, public.orc_invitation_events, public.orc_invitations,
  public.orc_matching_results, public.orc_matching_rulesets, public.orc_matching_runs, public.orc_memberships,
  public.orc_musician_invites, public.orc_quote_lines, public.orc_quotes, public.orc_role_candidates, public.orc_skills,
  public.orc_slot_events, public.orc_staffing_slots, public.orc_stageplot_links, public.orc_team_members, public.orc_teams
from authenticated;
revoke insert, delete on table public.orc_applications, public.orc_organizations, public.orc_profiles from authenticated;
revoke update on table public.orc_files from authenticated;
revoke update, delete on table public.sp_request_events from authenticated;

-- MAINTAIN (PostgreSQL 17: VACUUM, ANALYZE, REINDEX, CLUSTER, LOCK TABLE…) non serve a nessun utente dell'app.
do $$
declare r record;
begin
  for r in
    select c.oid::regclass as rel
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') and has_table_privilege('authenticated', c.oid, 'MAINTAIN')
  loop
    execute format('revoke maintain on table %s from authenticated', r.rel);
  end loop;
end $$;

-- Rete di sicurezza: ogni (tabella, privilegio) ancora concesso ad `authenticated` per cui non esiste nessuna policy di quel
-- comando (né «for all») si revoca lo stesso e lo si dice (NOTICE). Così la migrazione non lascia indietro niente anche se tra la
-- lettura del 21/12 e il `db push` è arrivata una tabella nuova. Una policy conta se vale per `authenticated` o per PUBLIC.
do $$
declare r record;
begin
  for r in
    select c.oid::regclass as rel, p.priv
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) p(priv)
    where n.nspname = 'public' and c.relkind in ('r', 'p')
      and has_table_privilege('authenticated', c.oid, p.priv)
      and not exists (
        select 1 from pg_policies pl
        where pl.schemaname = 'public' and pl.tablename = c.relname
          and pl.cmd in ('ALL', p.priv)
          and pl.roles && array['authenticated', 'public']::name[])
  loop
    raise notice '0100: tolgo % su % ad authenticated (nessuna policy per quel comando)', r.priv, r.rel;
    execute format('revoke %s on table %s from authenticated', r.priv, r.rel);
  end loop;
end $$;

-- Permessi predefiniti: le tabelle FUTURE create da migrazione (ruolo `postgres`) non partono più con INSERT/UPDATE/DELETE/MAINTAIN
-- per `authenticated` (resta SELECT, comunque filtrato da RLS). Chi crea una tabella con policy di scrittura per gli utenti la
-- concede esplicitamente con un `grant` (modello: 0085 inventario, 0097 pro_profili). Non tocca `service_role` né le tabelle esistenti.
alter default privileges for role postgres in schema public revoke insert, update, delete, maintain on tables from authenticated;

-- ═══════════════════════════════════════════════════════════════ 2. B14 — sp_requests: progetto e contatto sono dell'utente
-- Prima: `with check (auth.uid() = user_id)`: nulla impediva di scrivere un `project_id` o un `contact_id` di un altro utente.
-- Oggi nessuna funzione legge progetto o contatto da qui, ma una futura potrebbe fidarsene: si chiude subito.
drop policy if exists sp_requests_own on public.sp_requests;
create policy sp_requests_own on public.sp_requests
  for all using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (select 1 from public.stageplot_projects p where p.id = project_id and p.user_id = auth.uid())
    and (contact_id is null
         or exists (select 1 from public.stageplot_contacts c where c.id = contact_id and c.user_id = auth.uid())));

-- ═══════════════════════════════════════════════════════════════ 3. B5 — pro_link_chk: niente caratteri da HTML
-- Il link del professionista finirà in una pagina: `" ' < >` (oltre agli spazi, già vietati) non servono a nessun indirizzo https
-- normale. NOT VALID = vale subito per ogni scrittura nuova; la verifica sulle righe esistenti si prova subito dopo, senza far
-- fallire la migrazione se ne trovasse una (in quel caso resta «non validato» e lo si dice).
alter table public.pro_profili drop constraint if exists pro_link_chk;
alter table public.pro_profili add constraint pro_link_chk
  check (link is null or (link ~ '^https://[^[:space:]"''<>]+$' and char_length(link) <= 200)) not valid;
do $$
begin
  alter table public.pro_profili validate constraint pro_link_chk;
exception when check_violation then
  raise notice '0100: pro_link_chk resta NOT VALID: esistono link con caratteri vietati (si correggono a mano)';
end $$;

-- ═══════════════════════════════════════════════════════════════ 4. B9 — bgl_ts: date finite e ragionevoli
-- `infinity` e anni lontani (o passati da tempo) darebbero un evento «eterno», mai purgato, che rompe le pagine dell'organizzatore.
-- I chiamanti (bgl_apri, bgl_modifica, bgl_spettacolo_salva) trattano già NULL come «dati_non_validi».
create or replace function public.bgl_ts(p text)
returns timestamptz
language plpgsql
stable
set search_path = 'public', 'pg_temp'
as $$
declare v timestamptz;
begin
  if p is null or btrim(p) = '' then return null; end if;
  v := p::timestamptz;
  if not isfinite(v) or v < now() - interval '1 year' or v > now() + interval '5 years' then return null; end if;
  return v;
exception when others then
  return null;
end $$;

-- ═══════════════════════════════════════════════════════════════ 5. B10 — organizzatore non più abilitato = fuori dal pubblico
-- Pagina pubblica dell'evento: se l'organizzatore non è (più) abilitato, risponde come un evento inesistente. Le pagine
-- dell'organizzatore e dello spettacolo (bgl_organizzatore_pubblico / bgl_spettacolo_pubblico) lo controllavano già.
-- Le prenotazioni già fatte restano leggibili e disdicibili da chi ha il suo token (bgl_mia_prenotazione, bgl_disdici non cambiano).
create or replace function public.bgl_evento_pubblico(p_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = 'public', 'pg_temp'
as $$
declare e public.bgl_eventi; o public.bgl_organizzatori; occ text[]; ris text[];
begin
  if p_slug is null or p_slug !~ '^[a-z2-9]{10}$' then
    return jsonb_build_object('ok', false, 'errore', 'evento_inesistente');
  end if;
  select * into e from public.bgl_eventi where slug = p_slug;
  if e.id is null or not e.pubblicato or not public.bgl_abilitato_uid(e.user_id) then
    return jsonb_build_object('ok', false, 'errore', 'evento_inesistente');
  end if;
  select * into o from public.bgl_organizzatori where user_id = e.user_id and abilitato and slug is not null;
  select coalesce(array_agg(posto order by posto), '{}') into occ from public.bgl_posti where evento_id = e.id;
  select coalesce(array_agg(r order by r), '{}') into ris from unnest(e.riservati) r where not (r = any(occ));
  return jsonb_build_object(
    'ok', true,
    'evento', jsonb_build_object('slug', e.slug, 'titolo', e.titolo, 'inizio', e.inizio, 'chiusura', e.chiusura,
      'luogo', e.luogo, 'note', e.note, 'stato', public.bgl_stato_pubblico(e.stato, e.inizio, e.chiusura),
      'max_per_email', 4, 'descrizione', e.descrizione, 'locandina', e.locandina_path,
      's', case when o.user_id is not null then e.slug_breve end),
    'organizzatore', case when o.user_id is null then null else public.bgl_organizzatore_pubblico_json(o) end,
    'pianta', e.pianta,
    'occupati', to_jsonb(occ),
    'riservati', to_jsonb(ris),
    'liberi', greatest(e.posti_totali - cardinality(occ) - cardinality(ris), 0),
    'ora', now());
end $$;

-- Programma di sala pubblico: solo se il proprietario è abilitato.
create or replace function public.prg_programma_pubblico(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = 'public', 'pg_temp'
as $$
  select jsonb_build_object('dati', g.dati, 'aggiornato', g.aggiornato)
    from public.prg_programmi g
   where g.slug = lower(btrim(coalesce(p_slug, ''))) and g.pubblicato and public.bgl_abilitato_uid(g.user_id)
$$;

-- Nuove prenotazioni: nessuna per gli eventi di un organizzatore non abilitato (stessa difesa in profondità della 0073 per gli eventi).
-- Il trigger scatta solo all'INSERT; non cambia bgl_prenota.
create or replace function public.bgl_prenotazioni_solo_abilitati()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not public.bgl_abilitato_uid((select e.user_id from public.bgl_eventi e where e.id = new.evento_id)) then
    raise exception 'bgl: organizzatore non abilitato' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.bgl_prenotazioni_solo_abilitati() from public, anon, authenticated;
drop trigger if exists bgl_prenotazioni_solo_abilitati on public.bgl_prenotazioni;
create trigger bgl_prenotazioni_solo_abilitati before insert on public.bgl_prenotazioni
  for each row execute function public.bgl_prenotazioni_solo_abilitati();

-- ═══════════════════════════════════════════════════════════════ 6. B20 — inventario: stato e assegnatario solo da funzioni
-- Prima un membro poteva scrivere `stato`, `assegnato_a`, `data_consegna`, `data_rientro` con un UPDATE diretto, senza storico e
-- senza i controlli di inv_movimento (consegna, rientro, rottura, smarrimento). Ora quelle quattro colonne si cambiano solo da funzioni.
-- Restano scrivibili dai membri `modello`, `note`, `aggiornato` (la tabella dell'area li salva a ogni modifica).
-- I due cambi di stato che l'area faceva senza storico (rimettere «in sede» un oggetto fermo, «dismettere») passano da questa funzione:
-- stessi controlli di inv_movimento (membro, oggetto dentro l'inventario, riga bloccata) e solo con l'oggetto non assegnato.
create or replace function public.inv_stato_imposta(p_slug text, p_codice text, p_stato text)
returns jsonb
language plpgsql
security definer
set search_path = 'public', 'pg_temp'
as $$
declare uid uuid := auth.uid(); inv_id uuid; a public.inv_articoli;
begin
  if uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  select i.id into inv_id from public.inv_inventari i where i.slug = lower(btrim(coalesce(p_slug, '')));
  if inv_id is null or not public.inv_e_membro(inv_id) then return jsonb_build_object('ok', false, 'errore', 'non_autorizzato'); end if;
  if p_stato is null or p_stato not in ('in_sede', 'dismesso') then
    return jsonb_build_object('ok', false, 'errore', 'dati_non_validi', 'campo', 'stato');
  end if;
  select * into a from public.inv_articoli x
   where x.inventario_id = inv_id and x.codice = upper(btrim(coalesce(p_codice, ''))) for update;
  if a.id is null then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if a.assegnato_a <> '' then return jsonb_build_object('ok', false, 'errore', 'gia_assegnato', 'assegnato_a', a.assegnato_a); end if;
  update public.inv_articoli set stato = p_stato, aggiornato = now() where id = a.id;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.inv_stato_imposta(text, text, text) from public, anon;
grant execute on function public.inv_stato_imposta(text, text, text) to authenticated, service_role;

revoke update (stato, assegnato_a, data_consegna, data_rientro) on public.inv_articoli from authenticated;

-- ═══════════════════════════════════════════════════════════════ 7. B23 — feedback.user_email non sopravvive all'account
-- L'account cancellato lascia `user_id` a NULL (SET NULL): la segnalazione resta, l'email della persona no.
create or replace function public.feedback_email_azzera()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.user_id is null then new.user_email := null; end if;
  return new;
end $$;
revoke all on function public.feedback_email_azzera() from public, anon, authenticated;
drop trigger if exists feedback_email_azzera on public.feedback;
create trigger feedback_email_azzera before update of user_id on public.feedback
  for each row execute function public.feedback_email_azzera();
-- Le segnalazioni già orfane: l'email viene scritta solo con un account verificato (Edge Function), quindi `user_id` NULL + email = account cancellato.
update public.feedback set user_email = null where user_id is null and user_email is not null;

-- ═══════════════════════════════════════════════════════════════ 8. I11 — funzioni trigger: nessuno le esegue come RPC
-- Un trigger non controlla EXECUTE di chi lo fa scattare (solo alla creazione del trigger): il permesso non serve a nessuno.
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as f
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    join pg_type t on t.oid = p.prorettype
    where n.nspname = 'public' and p.prokind = 'f' and t.typname in ('trigger', 'event_trigger')
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', r.f);
  end loop;
end $$;
