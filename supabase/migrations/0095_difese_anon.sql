-- 0095 — «Difese anon»: la seconda serratura dietro le policy RLS (audit di sicurezza del 06/12/2026, punti 1, 6, 7).
--
-- PERCHÉ. Supabase dà di serie al ruolo `anon` (chiunque, senza account, con la chiave pubblica del sito) i permessi
-- SELECT/INSERT/UPDATE/DELETE su ogni tabella di `public`. Oggi non esce nessun dato perché ogni policy chiede
-- `auth.uid()`, che per l'anonimo è vuoto; ma è UNA sola difesa: una policy sbagliata in futuro (es. `using (true)`
-- per errore) aprirebbe la tabella a chiunque su internet. Qui si toglie la prima serratura: l'anonimo non ha più nemmeno
-- il permesso di provare. È lo stesso modello già usato da 0072 (biglietteria) e 0085 (inventario), esteso al resto.
--
-- COSA NON CAMBIA PER GLI UTENTI (verificato nel codice, nelle policy e sul database di produzione in sola lettura il 07/12):
--   · gli utenti con account sono il ruolo `authenticated`: non si tocca nessun loro permesso;
--   · le Edge Functions e gli script usano la chiave `service_role` (nessuna usa la chiave `anon`): non cambia niente;
--   · tutte le chiamate dell'editor, di Orchestre e di consulenza alle tabelle private partono solo con un account
--     (`cloudUser` / sessione): per l'anonimo oggi rispondevano già «nessuna riga»;
--   · le pagine pubbliche (biglietteria, inventario /i/, programma di sala, richiesta/candidatura Orchestre) passano
--     da funzioni RPC con i loro permessi: qui NON si tocca nessuna RPC pubblica (bgl_*_pubblico, bgl_mia_prenotazione,
--     bgl_disdici, inv_*_pubblico, prg_programma_pubblico, orc_service_org_public);
--   · il catalogo attrezzatura `equip_*` resta in LETTURA pubblica (l'editor lo cerca anche senza account): all'anonimo
--     resta solo SELECT, si tolgono INSERT/UPDATE/DELETE/TRUNCATE (la scrittura è già solo service_role).
--   · `analytics_events`: l'inserimento anonimo era già chiuso dalla 0026 (nessuna policy per anon); qui si toglie il permesso.
--
-- COSA CAMBIA per chi chiama le tabelle da anonimo (un bot, uno scraper): invece di «0 righe» riceve 401 (permission denied).
--
-- 1. Tabelle private: nessun permesso ad `anon`.
-- 2. Catalogo `equip_*`: solo SELECT ad `anon`.
-- 3. Permessi predefiniti: le tabelle FUTURE create da migrazione non partono più con i grant di `anon`.
-- 4. Due funzioni trigger non eseguibili da nessuno come RPC (punto 6 dell'audit).
-- 5. `search_path` fisso sulle 15 funzioni normali/trigger che non lo avevano (punto 7 dell'audit).
--
-- Idempotente: si può ripassare senza effetti. Prova: `orchestre/test/rls-difese-anon.test.mjs` (con Supabase locale), girata da
-- `.github/workflows/orchestre-rls.yml` (le migrazioni cambiano → il workflow parte).

-- ───────────────────────────────────────────────────────────────────── 1. tabelle private: via `anon`
-- Nessuna di queste tabelle è letta o scritta da una pagina senza account (vedi sopra). `revoke all` toglie anche
-- REFERENCES/TRIGGER/TRUNCATE/MAINTAIN.
revoke all on table
  public.analytics_events,
  public.feedback,
  public.uso_counters,
  public.sp_requests,
  public.sp_request_events,
  public.sp_request_versions,
  public.stageplot_projects,
  public.stageplot_contacts,
  public.stageplot_item_contacts,
  public.stageplot_dept_assign,
  public.orc_application_events,
  public.orc_applications,
  public.orc_audit_log,
  public.orc_client_request_slots,
  public.orc_client_requests,
  public.orc_consents,
  public.orc_evaluations,
  public.orc_files,
  public.orc_instruments,
  public.orc_invitation_dates,
  public.orc_invitation_events,
  public.orc_invitations,
  public.orc_matching_results,
  public.orc_matching_rulesets,
  public.orc_matching_runs,
  public.orc_memberships,
  public.orc_musician_exclusions,
  public.orc_musician_instruments,
  public.orc_musician_invites,
  public.orc_musician_profiles,
  public.orc_musician_repertoire,
  public.orc_musician_skills,
  public.orc_musician_tags,
  public.orc_musicians,
  public.orc_organizations,
  public.orc_performance_feedback,
  public.orc_production_dates,
  public.orc_production_repertoire,
  public.orc_productions,
  public.orc_profile_instruments,
  public.orc_profile_repertoire,
  public.orc_profiles,
  public.orc_quote_lines,
  public.orc_quotes,
  public.orc_repertoire,
  public.orc_role_candidates,
  public.orc_role_requirements,
  public.orc_skills,
  public.orc_slot_events,
  public.orc_staffing_roles,
  public.orc_staffing_sections,
  public.orc_staffing_slots,
  public.orc_stageplot_links,
  public.orc_team_members,
  public.orc_teams
from anon;

-- ───────────────────────────────────────────────────────────── 2. catalogo attrezzatura: solo lettura
-- L'editor cerca i modelli (`equip_product`, `__equip.search/get`) anche senza account: la policy `select using (true)`
-- resta e a `anon` resta il solo SELECT. Scrivere è già riservato a service_role (nessuna policy di scrittura).
revoke all on table
  public.equip_accessory,
  public.equip_compat_rule,
  public.equip_connection,
  public.equip_document,
  public.equip_product,
  public.equip_product_document
from anon;
grant select on table
  public.equip_accessory,
  public.equip_compat_rule,
  public.equip_connection,
  public.equip_document,
  public.equip_product,
  public.equip_product_document
to anon;

-- ─────────────────────────────────────────────────────── rete di sicurezza per le tabelle non elencate sopra
-- Se in `public` esiste (ancora) una tabella, vista o vista materializzata con permessi di `anon` che non sta né nelle
-- liste sopra né nel catalogo `equip_*`, la si chiude lo stesso e lo si dice (NOTICE). Così la migrazione non lascia
-- indietro niente anche se tra la lettura del 07/12 e il `db push` è arrivata una tabella nuova.
do $$
declare r record;
begin
  for r in
    select c.oid::regclass as rel, c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p', 'v', 'm', 'f')
      and c.relname !~ '^equip_'
      and (   has_table_privilege('anon', c.oid, 'select, insert, update, delete, truncate, references, trigger')
           or has_any_column_privilege('anon', c.oid, 'select, insert, update, references'))
  loop
    raise notice '0095: tolgo i permessi di anon anche da %', r.rel;
    execute format('revoke all on table %s from anon', r.rel);
  end loop;
end $$;

-- ───────────────────────────────────────── 3. permessi predefiniti: le tabelle future non regalano più `anon`
-- Le tabelle create da migrazione (ruolo `postgres`) in `public` partivano con `anon = arwdm`. Da ora partono senza:
-- chi serve all'anonimo (rarissimo) lo scrive esplicitamente con un `grant`, come 0072/0085 già fanno con `revoke`.
-- Non tocca `authenticated` né `service_role`, né le tabelle già esistenti.
alter default privileges for role postgres in schema public revoke all on tables from anon;

-- ───────────────────────────────────────────────── 4. due funzioni trigger: non si chiamano come RPC da nessuno
-- Sono trigger / event trigger: PostgreSQL le rifiuta come RPC, ma erano eseguibili da `anon` e `authenticated`
-- (il permesso EXECUTE non serve per far scattare un trigger: si controlla solo quando lo si crea).
revoke all on function public.stageplot_guard_active_consultation_project() from public, anon, authenticated;
-- `rls_auto_enable()` la crea la piattaforma Supabase (non una nostra migrazione): si tocca solo se esiste.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke all on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;

-- ────────────────────────────────────────────────────────── 5. search_path fisso sulle 15 funzioni senza
-- Funzioni normali o trigger (NON security definer): rischio teorico, ma l'advisor le segnala (function_search_path_mutable).
-- `''` vuoto: i corpi usano solo funzioni di pg_catalog (now, current_setting, to_jsonb, coalesce…) e tabelle già qualificate
-- (`public.orc_quotes`), letti uno per uno sul database di produzione il 07/12. pg_catalog si cerca sempre, anche con path vuoto.
alter function public.orc_application_events_guard()   set search_path = '';
alter function public.orc_client_request_slots_guard() set search_path = '';
alter function public.orc_client_requests_guard()      set search_path = '';
alter function public.orc_condition_versions_guard()   set search_path = '';
alter function public.orc_invitation_events_guard()    set search_path = '';
alter function public.orc_invitations_reserve_reset()  set search_path = '';
alter function public.orc_public_status(text)          set search_path = '';
alter function public.orc_quote_lines_guard()          set search_path = '';
alter function public.orc_quotes_guard()               set search_path = '';
alter function public.orc_slot_events_guard()          set search_path = '';
alter function public.orc_staffing_versions_guard()    set search_path = '';
alter function public.sp_request_versions_guard()      set search_path = '';
alter function public.sp_requests_touch()              set search_path = '';
alter function public.stageplot_projects_lock_guard()  set search_path = '';
alter function public.touch_updated_at()               set search_path = '';
