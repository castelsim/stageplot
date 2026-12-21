-- 0103 — Connettori ufficiali, lotto O1b: i token OAuth non toccano lo Storage (rilettura PR #353, C2).
--
-- PERCHÉ. Quando l'OAuth server di Supabase sarà acceso, un agente (Claude, ChatGPT) entra con un token OAuth: stesso `role = authenticated`
-- e stesso `aud = authenticated` di una sessione dell'app, nessuno scope; l'unica traccia è il claim `client_id`. Il connettore MCP deve poter
-- creare e leggere progetti e basta. Senza questa migrazione, un token OAuth (agente ingannato da un testo, o token trapelato) potrebbe
-- caricare, leggere e cancellare i file dell'utente (locandine della biglietteria, immagini dei programmi, file di Orchestre) con le stesse
-- policy permissive dell'utente.
--
-- COSA FA. UNA policy RESTRICTIVE su `storage.objects` per il ruolo `authenticated`, per OGNI comando (select/insert/update/delete):
-- una riga passa solo se il token NON ha il claim `client_id` (sessione normale dell'app: invariata), oppure se il bucket è nella lista
-- degli AMMESSI qui sotto. Le policy RESTRICTIVE si combinano in AND con quelle permissive: non ne apre nessuna, ne chiude una per tutti
-- i token OAuth. I token anon e service role non passano di qui (anon non è `authenticated`; service role ignora l'RLS).
--
-- LISTA DEGLI AMMESSI (bucket che un token OAuth può toccare): OGGI È VUOTA — `array[]::text[]` — perché nessuno strumento del connettore
-- usa lo Storage. Per ammettere un bucket in futuro (decisione di Simone, con test): aggiungere il suo id all'array, in una migrazione nuova
-- che sostituisce la policy (drop + create), e un test in `orchestre/test/rls-oauth-storage.test.mjs`.
--
-- NON FA (lotto O3, separato): le TABELLE. Per le tabelle di `public` la regola sarà una lista di ammessi, non di vietati: restano aperte ai
-- token OAuth solo `stageplot_projects` (INSERT e SELECT proprio) e `mcp_abilitati` (SELECT proprio); tutte le altre con una policy
-- RESTRICTIVE `(select auth.jwt() ->> 'client_id') is null`, più il test `rls-difese-oauth` che prova ogni tabella con un token finto.
--
-- Provata: `orchestre/test/rls-oauth-storage.test.mjs` (Supabase locale). Idempotente.

drop policy if exists o1b_oauth_storage_nega on storage.objects;
create policy o1b_oauth_storage_nega on storage.objects
  as restrictive
  for all
  to authenticated
  using ((select auth.jwt() ->> 'client_id') is null or bucket_id = any (array[]::text[]))
  with check ((select auth.jwt() ->> 'client_id') is null or bucket_id = any (array[]::text[]));

-- (niente COMMENT ON POLICY: su storage.objects serve essere owner della tabella, e `postgres` non lo è)
