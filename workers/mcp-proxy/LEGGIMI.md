# Worker `mcp.stageplot.it` (mcp-proxy)

Cloudflare Worker davanti alla funzione Supabase `mcp`: proxy dei token OAuth (metadata, 401), disegno degli stage plot
(Browser Rendering, file in KV 24 ore, link firmato 60 minuti), link vivo, quote e ping ogni 5 minuti.
Sorgente di verità: **questa cartella** (dal 25/12/2026; prima stava fuori dal repo).

## Cosa c'è
- `src/index.js` proxy e instradamento · `src/render.js` disegno e quote · `src/vivo.js` link pubblici · `test/` prove e mutazioni
- `wrangler.toml`: nessun segreto. `SUPABASE_ANON_KEY` è la chiave **pubblica** del sito. Segreti (solo `wrangler secret put`):
  `OPENAI_CHALLENGE`, `RENDER_FIRMA`, `VIVO_SEGRETO` (questi ultimi due ≥ 32 byte, altrimenti il Worker risponde 503).

## Prove (la CI le lancia a ogni PR che tocca questa cartella)
    npm ci && npm test && npm run mut:all && npm run audit:prod
`mut:all` inietta difetti nel sorgente e verifica che almeno un test diventi rosso («UCCISA»); esce con errore se uno sopravvive.
Mai dati veri nei test (il repo è pubblico): id e segreti finti.

## Deploy (SOLO la regia, mai dalla CI)
    cd workers/mcp-proxy && npm ci && npx wrangler deploy
poi `npx wrangler deployments list` e annotare la versione. Vincolo: nessun deploy il 27/12 e l'01/01 dopo le 12:00.
Versione di partenza di questi file: 7c6de1b8 (sic_4), sorgente `src/` identico (`diff -r`).


## C2 (25/12/2026): esportazioni una alla volta
Una sessione di browser alla volta per isolate (`prendiTurno`); avvio rifiutato per limiti → tentativi con scarto casuale fino a 26 s (`BUDGET_AVVIO_MS`), poi `occupato` + `riprova_tra_s` (429, Retry-After) e conto restituito (ricevuta monouso del database, migrazione 0137); quota dei disegni = `limite_disegni`. Ordine di messa online: Worker e funzione `mcp` PRIMA, `db push` DOPO.

## P7 (28/12/2026): errori dei token come vuole la RFC 6749
`src/token.js`. `POST /oauth/token` inoltra a Supabase e traduce solo gli errori (refresh non più valido → `invalid_grant`); un guasto di Supabase è sempre 503 `temporarily_unavailable`, e lo sono anche 408, 409 (rinnovi in gara) e ogni 4xx senza corpo JSON (risposte del gateway).
`AS_PROPRIO` in `wrangler.toml`: `spento` = metadata identici a prima, nessun client passa da qui. Prima di metterlo `acceso`:
1. a interruttore spento: `/.well-known/oauth-protected-resource` identico a prima; un refresh finto a `/oauth/token` senza un client valido → 401 `invalid_client`;
2. leggere nel pannello di Supabase il limite dei rinnovi per indirizzo IP: dietro il Worker tutti gli utenti arrivano da pochi indirizzi;
3. acceso: collegamento completo con un client di PROVA, un rinnovo vero, revoca da «App collegate» e rinnovo → `invalid_grant`; il collegamento fatto prima funziona ancora dopo un'ora;
4. Anthropic: i cambi agli endpoint OAuth si notificano per mail (la manda la regia).
Ritorno indietro: `AS_PROPRIO = "spento"` e deploy; la rotta del token resta, così chi si è collegato nel frattempo continua a rinnovare.
