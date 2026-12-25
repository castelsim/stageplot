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
