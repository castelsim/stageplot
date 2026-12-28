# AGENTS.md — Regole per lo sviluppo (umani e agenti AI)

Questo repository è **StagePlot** (tool live: https://stageplot.it). Documento unico di convenzioni:
right-sized per la realtà del progetto, non un framework enterprise. Leggilo prima di lavorare.

---

## 1. Realtà del progetto (cosa stai toccando)

- Il tool è una web app **local-first**: funziona offline, si condivide come singolo file, il deploy è
  **GitHub Pages da `main`** (un file servito staticamente). Nessun backend obbligatorio.
- Storicamente è **un solo `index.html`** (~7.500 righe). Per permettere a più persone/agenti di
  lavorare in parallelo senza conflitti, lo stiamo **modularizzando**: si sviluppa in `src/`, e un
  build ricompone la **shell** dell'app per il deploy. Come si estrae un modulo (da `build.mjs`):
  - il file va in `src/` (es. `src/mio-modulo.js`);
  - nel template `index.template.html` si mette il marcatore `/*__MIO_MODULO__*/` dove il codice deve finire;
  - in `build.mjs` si aggiunge una voce `{ marker, file }` all'array `INJECTIONS` (marcatore mancante = il build si ferma);
  - **non sono ES module**: il testo viene iniettato inline, nello stesso scope globale dell'app, quindi conta l'ordine dei marcatori.
- **Due pagine diverse, non confonderle** (dall'08/08/2026):
  - `/` → `index.html` in radice = **landing di prodotto**, scritta a mano, indicizzata. Il build NON la tocca.
  - `/app/` → `app/index.html` = **l'editor**, generato da `index.template.html`. È `noindex`.
  - I link storici alla radice (`?view=`, `?model=`, `#p=`, `#d=`, PWA) rimbalzano su `/app/` con uno
    script sincrono in testa alla landing: GitHub Pages non ha redirect lato server.
- Niente framework, niente bundler pesante. Build = un solo script Node senza dipendenze (`build.mjs`).

## 2. Fonte di verità e build

- **Si modifica `src/` e `index.template.html`, NON `app/index.html` a mano.** `app/index.html` è **generato**.
- Dopo ogni modifica ai sorgenti: `node build.mjs` (rigenera `app/index.html` + `app.js`).
- **Ciò che va online non è identico al repo**: il deploy toglie spazi e commenti da `app.js` (`scripts/minifica-app.sh`) e i commenti da `app/index.html`
  (`scripts/pagina-leggera.mjs`, 27/12/2026; se non riesce pubblica il file intero con un avviso). I commenti nei sorgenti non pesano agli utenti: non si tolgono.
- Prima di un merge/commit di release: `node build.mjs --check` deve passare (shell allineata ai sorgenti).
- Finché un modulo non è ancora estratto, vive ancora dentro `index.template.html` (modularizzazione incrementale).

## 3. Rami (Git) — come si lavora oggi (aggiornato 24/09/2026)

- `main` è ciò che è pubblicato: **ogni merge su `main` va online** su stageplot.it (workflow `pages.yml`).
- Si lavora su un ramo di lavoro (da settembre 2026 il worktree `.claude/worktrees/telefono-nuovo`,
  ramo `telefono-nuovo`) e si porta su `main` con **una PR per lotto**, poi merge.
- Prima di ogni commit: `git fetch && git merge --ff-only origin/main` (o merge normale se il ramo ha
  lavoro suo) e verifica di branch e HEAD: più sessioni e agenti lavorano sullo stesso repository.
- Mai `git stash` nudo: la pila è condivisa fra i worktree. Meglio un commit temporaneo.
- I vecchi rami `tool` / `seo` descritti nelle versioni precedenti di questo file non si usano più.

## 4. Un lotto, dall'inizio alla fine

1. Aggiornare il ramo (sopra) e leggere in cima il diario tecnico `../note/handoff_codice.md` (cartella privata
   accanto al repo, come `collaudo/`; dal 29/10 fuori dal repo pubblico): dice cosa è cambiato di recente.
2. Modificare `index.template.html` / `src/` (mai `app/index.html`), poi `node build.mjs`.
3. **Ogni correzione ha il suo test** in `test/engines.test.mjs` (o `orchestre/test/`), e il test va
   provato **con mutazioni**: base verde, si rompe il codice apposta, il test deve diventare rosso,
   si rimette e la base torna verde. Un test che resta verde sul codice rotto non protegge niente.
4. Le suite: `node build.mjs --check` · `node test/engines.test.mjs` · `node --test orchestre/test/*.test.mjs`
   · `deno test --lock=deno.lock --frozen --allow-read=supabase supabase/functions/_shared/*.test.ts`.
   · **`node test/collaudo.test.mjs`** (dal 27/09): apre 30 progetti veri anonimizzati e confronta, scena per
   scena, canali, monitor, RF, avvisi, totali e (dal 28/12) conteggi del cartiglio con l'atteso, più il giro salva-riapri. I progetti NON sono nel
   repo (pubblico): stanno nella cartella privata `collaudo/` accanto al repo; senza di essa il test dice
   «SALTATO» ed esce 0, quindi in CI non gira: **va lanciato in locale prima di ogni merge**. Se fallisce,
   leggere la differenza: se è un errore si corregge il codice; se è voluta, `--aggiorna` e il perché nel commit.
5. **Scelte visive e flussi: guardarli nel browser** su un server locale (`python3 -m http.server <porta>`),
   con una **porta nuova a ogni prova** (il service worker serve il codice vecchio) oppure con
   unregister del SW + `caches.delete()`.
6. Commit con il perché, PR, merge; poi **verificare in produzione** che il codice nuovo sia su
   stageplot.it (es. `curl https://stageplot.it/app.js | grep <funzione nuova>`). Si dice «fatto» solo dopo.
7. Edge Function toccate (anche solo un modulo in `_shared/`): ridistribuire tutte quelle che lo importano
   con `supabase functions deploy <nome> --project-ref vsodplqkuvnsdiikvmjb --use-api`.
   Il Worker `mcp.stageplot.it` ha il sorgente in `workers/mcp-proxy/` (CI `worker-mcp-proxy.yml`, solo controlli); il suo deploy (`npx wrangler deploy` da quella cartella) lo fa la regia.
8. Fine sessione: una sezione nuova **in cima** al diario tecnico `../note/handoff_codice.md`. Mai un `handoff.md`
   dentro il repo: è in `.gitignore`.

## 5. Commit (Conventional Commits)

Formato: `tipo: descrizione breve all'imperativo` (es. `style: aumenta contrasto pannello proprietà`).

| Tipo | Quando |
|------|--------|
| `feat` | nuova funzionalità utente |
| `fix` | correzione di un bug |
| `style` | CSS/aspetto/spaziatura/colori (nessun cambiamento di logica) |
| `refactor` | ristrutturazione senza cambiare comportamento |
| `perf` | ottimizzazione prestazioni |
| `docs` | documentazione |
| `build` | script di build, deploy, config |
| `chore` | manutenzione varia (no codice prodotto) |

## 6. Ownership (per modulo, cresce con la modularizzazione)

| Area | File | Tocca |
|------|------|-------|
| UI / design | `src/styles.css` | solo CSS, layout, tipografia, colori, responsive. **Mai logica.** |
| Tool (resto) | `index.template.html` | markup + JS finché non estratti in moduli `src/*.js` |
| Contenuti/SEO | `guida/`, `stage-plot/`, `sitemap.xml`, `llms.txt` | pagine statiche, meta |
| Build/infra | `build.mjs`, `index.template.html`, `CNAME`, `manifest.webmanifest` | toolchain e deploy |

I prossimi moduli previsti (vedi piano): `src/` per canvas, objects, data/serializzazione, export.

## 7. Regole assolute

- Non modificare `app/index.html` a mano (è generato — perderesti le modifiche al prossimo build).
  L'`index.html` in radice è invece la landing: quello si modifica a mano ed è il build a non toccarlo.
- Non committare `app/index.html` disallineato dai sorgenti (gira `node build.mjs` prima).
- Pubblicare solo ciò che l'utente ha chiesto o approvato in quella sessione (la richiesta vale come OK).
- Database di produzione: **solo lettura**; le modifiche passano da migrazioni in `supabase/migrations/`.
- Niente dati reali di clienti, musicisti o fornitori nel repo: è pubblico.
- Non cambiare la logica di business mentre fai lavoro UI (e viceversa).
- In dubbio su una scelta architetturale: fermati, spiega i trade-off, chiedi.

## 8. Trappole note (costate ore: leggerle prima)

- **CSS, regole annidate per sbaglio**: `.tbar-ico{` in `src/styles.css` non si chiude sulla sua riga;
  una regola inserita dopo la prima riga finisce annidata e il browser la ignora. Inserire dopo la `}`.
- **CSS, ordine**: a parità di specificità vince l'ultima scritta; una regola base scritta *dopo* un
  gradino `@media` lo annulla. Dentro `#props` ogni regola nuova va scritta almeno `#props .x`.
- **Boot**: una `var` definita più in basso nel file è `undefined` per il codice di avvio sopra di lei.
- **Modo rendering** (`/app/?render=1`, 24/12/2026): uno script in testa alla pagina mette `window.__RENDER=true`, sostituisce `localStorage`/`sessionStorage` con una memoria e rende `window.supabase` sempre vuoto; `track`, `usoConta`, `erroreConta`, avvisi di errore, service worker e banner «browser vecchio» escono subito. Controlli SEMPRE con `window.__RENDER===true` (nei sandbox dei test `window.X` è uno stub truthy: un `if(window.__RENDER)` nudo spegnerebbe tutto). `window.__stageplotRender(doc, opzioni)` esiste solo lì e usa `pngCostruisci` / `pdfCostruisciDoc`, le stesse funzioni dei bottoni: mai una copia del disegno. Dopo `loadDoc` serve `render()` (le etichette si spostano lì) e, per il PNG, `proEsportaAttendi()` (icone realistiche a richiesta). Banco: `node test/e2e-render/banco.mjs` (fuori CI).
- **Migrazioni provate solo «a pezzi»** (07/10): sullo stack locale `supabase migration up` applica ogni file sopra lo stato già
  presente, e se un file viene ritoccato dopo essere stato applicato la versione nuova non gira mai da zero. La 0074 è passata in
  locale e fu rifiutata in produzione (funzione `language sql` che citava colonne create più sotto: il corpo `sql` si controlla
  alla creazione). **Prima di ogni `db push` in produzione**: `supabase db reset --local` (catena intera) e, se ci sono dati veri,
  anche `db reset --local --version <ultima in produzione>` + dati di prova + `migration up`. Dopo un reset lo storage locale
  (immagine vecchia) vuole l'indice unico `(bucket_id, name)` su `storage.objects`: crearlo come `supabase_admin`, solo in locale.
- **PDF**: molte funzioni `*Pdf` hanno un `function trow(...)` identico: sostituire dentro la funzione
  giusta, mai la prima occorrenza nel file.
- **Ricerca del catalogo**: un nome nuovo che contiene «mic» o «monitor» ruba i risultati ad aste e wedge;
  si usa `qaCede` sul tipo nuovo.
- **Modelli**: ogni modello ha due strade — con la finestra dell'organico e con «Formazione tipica»
  (`formazione` nullo). Vanno provate tutte e due.
- **Voci**: `VOCE` è il punto di aggancio per chiunque parli o canti (cantante, corista, relatore,
  moderatore): microfono dal pannello, canale, sedia, leggio. Un tipo nuovo di persona va aggiunto lì.
- **Tipo di evento**: `state.tipoEvento` (`concerto`/`conferenza`, per variante) cambia parole del PDF,
  avvisi e testi di partenza tramite `eventoConferenza()` / `nomeDocumento()`, non il disegno.
- **Edge Function**: non rispondere prima di aver letto il corpo della richiesta (causa 503 dopo due minuti).
- **Prove multi-browser**: Playwright (Chromium, WebKit, Firefox) su una copia `git archive origin/main`
  servita in locale, con la rete verso l'esterno bloccata (`ctx.route`) per non toccare dati veri.
- **Sandbox dei test e progetti interi**: `importProject()` nel sandbox si blocca (flusso cloud/autosave);
  per aprire un progetto salvato usare `loadDoc(JSON)` e `switchVariant(id)` per le scene (vedi
  `test/sandbox.mjs`, `test/collaudo.test.mjs`).
- **Aprire un progetto nel browser dei test**: `loadDoc(json)` da console non riallinea gli id (`ensureItemIds`):
  un `addItem` dopo crea id già esistenti e l'annulla sembra rotto. Usare `importProject(testo)`, come l'app
  (revisione del 28/09). Nel sandbox Node va bene per leggere, non per aggiungere elementi.
- **«Annulla» dell'Esporta e «Chiudi» di Condividi sono rossi per scelta di Simone** (test «i bottoni che chiudono
  senza fare niente sono rossi»): una revisione che li trova «incoerenti con Elimina» non li cambia.
- **`getSession()` con `session:null` NON vuol dire «uscito»** (29/09): con il token scaduto e senza rete,
  supabase-js 2.110 risponde `session:null` + `AuthRetryableFetchError` e LASCIA la sessione salvata. Chi decide
  «nessuna sessione → nascondo il progetto» deve prima guardare l'errore (`sessioneNonRaggiungibile`), o chiude
  fuori chi lavora in un locale senza campo. Una sessione revocata risponde con un errore del server: quella sì.
- **Una chiave nuova in localStorage/sessionStorage va classificata** nella tabella «USCITA PULITA»
  (`USCITA_TIENI_*` / `uscitaChiaveDaCancellare`): un test legge ogni `setItem` e fallisce se non c'è. Se contiene
  progetti o dati dell'account si cancella all'uscita; se è una preferenza si tiene.
- **Collegamenti = mappe per id, e gli id si riusano** (05/10): `elec.manual`, `elec.uplinks`, `cab.manual`, `mond.manual`
  hanno per chiave l'id di un elemento e per valore (distro/box/hub) un altro id. `uid()` riparte dal massimo esistente
  (anche dopo Annulla, cambio scena, riapertura), quindi un elemento nuovo eredita la voce di uno cancellato. Non
  tenere mai in una mappa nuova un id senza elemento: la pulizia è `dropOrphanLinks` (in `normalizeState` e `save()`);
  una mappa nuova indicizzata per id va aggiunta lì, con test e mutazione. Ricostruire una voce nel normalizzatore
  scartando campi la rende invisibile a quella pulizia ma anche all'utente: ogni campo nuovo di `*.manual` va
  elencato nel ricostruttore di `normalizeState` (dal 22/10 ci sono `line`/`conn`/`seg` di `elec.manual`, `seg` di
  `mond.manual` e `via` di `cab.manual`, che prima si perdevano; test «linea, connettore, cavo squadrato e via del computer»).
- **Pianta dei posti** (area biglietteria): `biglietteria/pianta-posti.js` è GENERATO da `src/pianta-posti.js` (`node build.mjs`);
  nel template c'è solo il marcatore PIANTA_POSTI. Una funzione della pianta riscritta nel template o in `gst*.js` è una seconda
  copia: il test `bgl-pianta-posti` lo vieta (il confronto «sala cambiata» diventerebbe falso).
- **Locandine**: i file dello spazio `bgl-locandine` si cancellano con la Storage API (browser o `retention-purge`), MAI con un
  DELETE in SQL (Supabase lo rifiuta, 0062). `bgl_elimina` restituisce il percorso da togliere, e la policy di delete rifiuta
  un file ancora citato (`bgl_locandina_citata`): si toglie solo DOPO il salvataggio che smette di citarlo.
- **`bgl_prenota` ha 8 argomenti dalla 0078** (`p_user_id`): la migrazione va online PRIMA della Edge Function che lo passa;
  la funzione di prima (7 argomenti) continua a funzionare con la migrazione nuova.
- **Account da cancellare** (biglietteria, 12 mesi / «Elimina il mio account»): una tabella nuova con un riferimento ad
  `auth.users` va aggiunta a `bgl_account_solo_biglietteria`, o la pulizia porterebbe via (cascade) o lascerebbe staccati
  (set null) i suoi dati. Il test «ogni tabella che punta a un account» in `rls-bgl-google` fallisce finché non c'è.
- **Tabelle nuove e permessi di `authenticated`** (migrazione 0100, 21/12/2026): una tabella creata da migrazione NON parte più con INSERT/UPDATE/DELETE
  per `authenticated` (restano SELECT, filtrato da RLS). Chi scrive dal client concede esplicitamente (`grant insert, update on public.<t> to authenticated`,
  meglio per colonna) e scrive la policy dello stesso comando; il test `rls-difese-authenticated` fallisce se resta un permesso senza policy. Il database
  locale NON ha i permessi di serie di Supabase su tutte le tabelle (la produzione sì): per provare una policy come utente concedi il grant nel test, non fidarti del locale.
- **Email di contatto dell'organizzatore**: in pagina va solo quella salvata (vuota = nessuna). Mai un ripiego su
  `auth.users.email` nelle letture pubbliche: è spesso l'email personale (revisione del 07/10).
- **Contorni (16/10/2026)**: una `poly` di «Crea elemento» può avere il terzo numero nel punto (`[x, y, b]`, bulge: b > 0 =
  antiorario a vista, esempio fisso nel test) e `holes`. `custNorm` li legge, non pulisce e non riordina (un documento di
  oggi esce identico); i gesti stanno dietro `custContorniAttivi()`. Un'app vecchia che salva un contorno lo perde (archi
  dritti, fori via): **ogni cambio di formato delle forme si rilascia in due fasi** (lettore, poi 24–48 h dopo i gesti) e
  si spegne con `false`, mai con un revert. La modalità contorno è uno stato dell'interfaccia (`window.__custContorno`):
  `applyHistory` la riallinea (`custContornoDopoStoria`), non va mai nel documento. Le booleane (Unisci/Sottrai/Interseca, 20/10)
  usano `vendor/clipper.min.js` (caricata al primo uso): se la si aggiorna, lo SHA-256 in `vendor/README.md` va rifatto (un test
  lo confronta) e `custBooleana` riceve la libreria come parametro (nei test: la stessa, caricata nel sandbox).
- **Cancello PostgREST (`pgrst.db_pre_request = sicurezza.oauth_cancello`, migrazione 0104)**: mai `alter role authenticator reset all`
  (toglie anche `statement_timeout`, `lock_timeout` e `session_preload_libraries`); si spegne con `reset pgrst.db_pre_request` PRIMA di
  cancellare o rinominare la funzione o lo schema `sicurezza` (nessun `drop schema … cascade` con il cancello acceso: ferma tutta l'API).
