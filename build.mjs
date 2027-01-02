#!/usr/bin/env node
/* Build StagePlot: assembla i moduli sorgente negli artefatti di deploy.
 *
 * Output:
 *   app/index.html → shell leggera (HTML + CSS + versione + <script defer src="/app.js">)
 *   app.js         → tutto il JS dell'app (i blocchi <script data-app> del template, concatenati) — caricato DEFER
 *   biglietteria/pianta-posti.js → copia di src/pianta-posti.js (lo stesso testo è dentro app.js) per l'area della
 *                    biglietteria: una sola fonte per la foto della sala (specifica area §4.2)
 *   supabase/functions/_shared/mcp-tipi.json → catalogo dei tipi del server MCP, letto dai motori veri (scripts/mcp-tipi.mjs)
 *   supabase/functions/_shared/scheda-sezioni.json → le sezioni della scheda evento (elenco, nomi, colonne, maschera), da src/scheda-sezioni.js (scripts/scheda-sezioni.mjs)
 *   supabase/functions/_shared/mcp-compositore-tabelle.json → tabelle del compositore MCP (archi KB, orchestra, preset), dai motori veri (scripts/mcp-compositore.mjs)
 *   supabase/functions/_shared/mcp-controlli-tabelle.json → tabelle dei controlli MCP («davanti» dei tipi, ruoli), dai motori veri (scripts/mcp-controlli.mjs)
 *   supabase/functions/_shared/scheda-filtro.js → il filtro dei dati riservati (`fogliGiudica` e ciò che usa), preso da app.js per il server (scripts/scheda-filtro.mjs)
 *   supabase/functions/_shared/scheda-pronta.js → le regole della «giornata pronta» (catalogo, doppioni, posto delle righe, riga veloce), prese da app.js
 *                    per il connettore (scripts/scheda-filtro.mjs)
 *   supabase/functions/_shared/condivisi-catalogo.json → nomi e valori ammessi per il palco condiviso con i collaboratori (scripts/condivisi-catalogo.mjs)
 *   (icons.js e' un asset statico a se', non generato qui: libreria icone; la chiede app.js, src/icone-base.js)
 *
 * NB: l'editor vive su /app/, la root e' la landing di prodotto (index.html, scritta a mano, NON generata qui):
 *     il build ne riscrive SOLO la fascia «Aggiornato il…» (tra FRESCA-INIZIO e FRESCA-FINE), `dateModified` del JSON-LD
 *     e il <lastmod> della home in sitemap.xml, sempre con la stessa data (scripts/landing-fascia.mjs, 02/12/2026).
 *     Gli asset dell'app restano in radice (/app.js, /icons.js, /vendor/…) e sono referenziati con path assoluti,
 *     quindi il livello di annidamento della shell non conta.
 *
 * Perche': local-first + deploy semplice su GitHub Pages, ma per l'LCP la shell HTML deve restare piccola e
 * dipingere PRIMA di eseguire ~1,4 MB di JS. Lo sviluppo resta modulare (template + src/), lo script ricompone.
 *
 * Uso:  node build.mjs        → genera app/index.html + app.js da index.template.html + src/*
 *       node build.mjs --check → verifica che app/index.html e app.js siano allineati ai sorgenti (CI/pre-merge)
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";
import { applicaMarcatori, chiaviJs, sottoinsiemeJs, jsonSicuro, scriptApp } from "./scripts/i18n-build.mjs";
import { generaTipiMcp, FILE_TIPI_MCP } from "./scripts/mcp-tipi.mjs";
import { generaSezioniScheda, FILE_SEZIONI_SCHEDA } from "./scripts/scheda-sezioni.mjs";
import { generaFiltroScheda, FILE_FILTRO_SCHEDA, generaContoScheda, FILE_CONTO_SCHEDA, generaAppScheda, FILE_APP_SCHEDA, generaGestiScheda, FILE_GESTI_SCHEDA, generaProntaScheda, FILE_PRONTA_SCHEDA } from "./scripts/scheda-filtro.mjs";
import { generaCatalogoCondivisi, FILE_CATALOGO_CONDIVISI } from "./scripts/condivisi-catalogo.mjs";
import { generaTabelleControlli, FILE_CONTROLLI_MCP } from "./scripts/mcp-controlli.mjs";
import { generaTabelleCompositore, FILE_COMPOSITORE_MCP } from "./scripts/mcp-compositore.mjs";
import { contaModelli, giornoLocale, leggiDataModifica, leggiFascia, applicaFascia, leggiLastmodHome, applicaLastmodHome } from "./scripts/landing-fascia.mjs";

const root = dirname(fileURLToPath(import.meta.url));
const r = (p) => join(root, p);

/* marcatore -> file sorgente da iniettare (inline). Aggiungere qui i moduli futuri. */
const INJECTIONS = [
  { marker: "/*__STAGEPLOT_STYLES__*/", file: "src/styles.css" },
  /* la pianta dei posti: dentro l'editor E, uguale, in biglietteria/pianta-posti.js (specifica area §4.2) */
  { marker: "/*__PIANTA_POSTI__*/", file: "src/pianta-posti.js" },
  /* catalogo pro (16/11/2026): registro dei modelli veri (console, stage rack) con misure e fonti */
  { marker: "/*__CATALOGO_PRO__*/", file: "src/catalogo-pro.js" },
  /* icone approvate da Simone il 16/11/2026 (tavola v1 del 07/11): prese, appendimenti, teatro, uscite */
  { marker: "/*__ICONE_APPROVATE__*/", file: "src/icone-approvate.js" },
  /* documento per l'estero (17/11/2026): lingua del documento IT/EN, unità m / ft-in, traduttore dei PDF; poi il dizionario inglese */
  { marker: "/*__DOCUMENTO_ESTERO__*/", file: "src/documento-estero.js" },
  { marker: "/*__DOCUMENTO_ESTERO_EN__*/", file: "src/documento-estero-en.js" },
  { marker: "/*__AVVISI_EN__*/", file: "src/avvisi-en.js" },
  { marker: "/*__UI_EN__*/", file: "src/ui-en.js" },
  /* dalla scheda evento ai PDF della cartellina (24/12/2026, S4): scaletta per il fonico, convocazioni e orari, logistica, retro dell'A3 */
  /* le sezioni della scheda (elenco, nomi, colonne, maschera dei telefoni): UNA fonte, anche per il server MCP (scheda-sezioni.json) e i test SQL (25/12/2026, N12_sem_5) */
  { marker: "/*__SCHEDA_SEZIONI__*/", file: "src/scheda-sezioni.js" },
  { marker: "/*__SCHEDA_PDF__*/", file: "src/scheda-pdf.js" },
  /* piano di produzione (PDP L1, 25/12/2026): la scheda letta come un piano; funzioni pure e HTML, dopo scheda-sezioni.js */
  { marker: "/*__SCHEDA_PIANO__*/", file: "src/scheda-piano.js" },
  /* voci a due colonne (31/12): Logistica, Pasti e Info «Voce | Testo»; prima le regole, poi il disegno */
  { marker: "/*__SCHEDA_VOCI__*/", file: "src/scheda-voci.js" },
  { marker: "/*__SCHEDA_VOCI_VISTA__*/", file: "src/scheda-voci-vista.js" },
  { marker: "/*__INVII__*/", file: "src/invii.js" },
  { marker: "/*__SCHEDA_SCRIVI__*/", file: "src/scheda-scrivi.js" },
  /* la Giornata al telefono (28/12), dietro interruttore: dopo scheda-piano.js */
  { marker: "/*__SCHEDA_GIORNATA__*/", file: "src/scheda-giornata.js" },
  /* gli orari a righe (29/12/2026): li accende il server */
  { marker: "/*__SCHEDA_ORARI__*/", file: "src/scheda-orari.js" },
  /* la giornata pronta (02/01/2027): catalogo delle voci e regole pure, dopo scheda-giornata.js e scheda-orari.js; poi il catalogo nel suo marcatore */
  { marker: "/*__SCHEDA_PRONTA__*/", file: "src/scheda-pronta.js" },
  { marker: "/*__GIORNATA_VOCI__*/null", file: "src/giornata-voci.json" },
  /* la Produzione in una pagina (30/12): dopo scheda-giornata.js, di cui usa le righe */
  { marker: "/*__SCHEDA_TENDE__*/", file: "src/scheda-tende.js" },
  /* chiedi a chi lo sa (29/12/2026): il modulo, poi il catalogo dentro il suo marcatore */
  { marker: "/*__SCHEDA_DOMANDE__*/", file: "src/scheda-domande.js" },
  { marker: "/*__PIANO_VOCI__*/null", file: "src/piano-voci.json" },
  { marker: "/*__SCHEDA_FOGLI__*/", file: "src/scheda-fogli.js" },
  /* la finestra «Esporta» di Produzione (29/12/2026): sei fogli, parti e righe a scelta; con ?produzione=vecchia tornano i fogli di prima */
  { marker: "/*__ESPORTA_PRODUZIONE__*/", file: "src/esporta-produzione.js" },
  /* mixerini (L1, 28/12/2026): la mappa «un tasto = una fonte» nella sezione Mixerini della scheda; il suo CSS a parte */
  { marker: "/*__MIXERINI_SPAZIO__*/", file: "src/mixerini-spazio.js" },
  { marker: "/*__MIXERINI_STRISCE__*/", file: "src/mixerini-strisce.js" },
  { marker: "/*__MIXERINI_CSS__*/", file: "src/mixerini.css" },
  /* scaletta V2 (25/12/2026, N8-3): lo spazio dedicato «scaletta» — funzioni pure e pannello sui momenti del server */
  { marker: "/*__SCALETTA_SPAZIO__*/", file: "src/scaletta-spazio.js" },
  /* «Da un altro concerto» (29/12/2026): la pulizia è il file che importa anche l'MCP (senza la riga export), poi l'elenco comune e la scaletta */
  { marker: "/*__SCALETTA_COPIA__*/", file: "supabase/functions/_shared/scaletta-copia.js", senzaExport: true },
  { marker: "/*__DA_ALTRO__*/", file: "src/da-altro.js" },
  { marker: "/*__SCALETTA_ALTRO__*/", file: "src/scaletta-altro.js" },
  /* veste «Tavola» (lotto 3, 25/12/2026): la parte in JavaScript; il suo CSS passa da isolaVeste() */
  { marker: "/*__VESTE_TAVOLA_JS__*/", file: "src/veste-tavola.js" },
  /* condivisione con le persone (lotto 1b, 29/12/2026), dietro l'interruttore `condivisi`: il suo CSS a parte */
  { marker: "/*__CONDIVIDI__*/", file: "src/condividi.js" },
  { marker: "/*__CONDIVIDI_CSS__*/", file: "src/condividi.css" },
  /* chi vede un pasto (01/01/2027), dietro `condivisi_pasti`: la posizione nel pannello e i nomi nel foglio del pasto */
  { marker: "/*__PASTI_CHI__*/", file: "src/pasti-chi.js" },
  /* proposte dei collaboratori (01/01/2027), dietro `condivisi_proposte`: ruoli, chi propone, chi decide */
  { marker: "/*__PROPOSTE__*/", file: "src/proposte.js" },
  /* icons.js dopo app.js (27/12/2026): caricamento, sagome e attesa delle uscite; ICONE_VB la scrive misureIcone() */
  { marker: "/*__ICONE_BASE__*/", file: "src/icone-base.js" },
  /* icone «in piedi» (19/11/2026): secondo file pigro icons-piedi.js, attesa e stop dell'export (lotto L1 dello split di icons.js) */
  { marker: "/*__ICONE_PIEDI__*/", file: "src/icone-piedi.js" },
  /* testi dell'interfaccia in più lingue (30/11/2026, lotto I18N L2): uiT(), docT(), applicazione ai testi dell'HTML, pseudo-lingua */
  { marker: "/*__I18N__*/", file: "src/i18n.js" },
];
/* le misure (vb) di ogni figura di icons.js: app.js le ha da subito, prima del file. Lette dal file vero, quindi mai diverse */
function misureIcone() {
  const c = { window: {} }; vm.createContext(c); vm.runInContext(readFileSync(r("icons.js"), "utf8"), c, { timeout: 60000 });
  const L = c.window.LIB_ICONS;
  return JSON.stringify(Object.fromEntries(Object.keys(L).map((k) => [k, L[k].vb])));
}
const PIANTA_PUBBLICA = "biglietteria/pianta-posti.js";
function piantaPubblica() {
  return "/* GENERATO da src/pianta-posti.js con `node build.mjs`: NON modificare questo file.\n" +
    "   Lo stesso testo è dentro l'editor (app.js): una sola fonte per la foto della sala (specifica area §4.2). */\n" +
    readFileSync(r("src/pianta-posti.js"), "utf8");
}

/* VESTE «TAVOLA»: i token che la veste cambia si ridanno al valore di oggi dove non deve arrivare.
   - data-foglio e anteprime del foglio (.pdf-sheet-svg, .pdf-list-sheet = le liste su carta): SVG, PDF e PNG leggono gli stili calcolati, che erediterebbero la veste;
   - il disegno a schermo (#svg): resta com'è, tranne ciò che è comando dell'editor (accento, selezione, fondo attorno al foglio).
   I valori si leggono da src/styles.css (:root e body.dark): mai una seconda copia scritta a mano. */
const VESTE_DISEGNO_SEGUE = /^--(accent(?!-night)|select|focus-ring|guide|canvas-bg)/;
export function isolaVeste(veste, stili) {
  const pulito = stili.replace(/\/\*[\s\S]*?\*\//g, "");
  const blocco = (sel) => {
    const i = pulito.search(new RegExp("(^|\\})\\s*" + sel.replace(".", "\\.") + "\\{"));
    if (i < 0) throw new Error("isolaVeste: manca " + sel);
    const a = pulito.indexOf("{", i);
    return new Map(pulito.slice(a + 1, pulito.indexOf("}", a)).split(";").map((d) => d.trim()).filter((d) => d.startsWith("--"))
      .map((d) => [d.slice(0, d.indexOf(":")).trim(), d.slice(d.indexOf(":") + 1).trim()]));
  };
  const chiaro = blocco(":root"), scuro = blocco("body.dark");
  const cambiati = [...new Set([...veste.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]))].filter((n) => chiaro.has(n));
  const regola = (sel, nomi, valori) => sel + "{" + nomi.map((n) => n + ":" + valori(n)).join(";") + ";font-family:var(--font-ui);color:var(--text)}";
  const diScuro = (n) => scuro.has(n) ? scuro.get(n) : chiaro.get(n);
  const disegno = cambiati.filter((n) => !VESTE_DISEGNO_SEGUE.test(n));
  const fogli = ":is([data-foglio],.pdf-sheet-svg,.pdf-list-sheet)";
  const isola = [
    regola("html.veste-tavola body " + fogli, cambiati, (n) => chiaro.get(n)),
    regola("html.veste-tavola body.dark " + fogli, cambiati, diScuro),
    regola("html.veste-tavola body #svg", disegno, (n) => chiaro.get(n)),
    regola("html.veste-tavola body.dark #svg", disegno, diScuro),
    /* i segni di chi lavora sul disegno (selezione, maniglie, guide) sono blu nei due temi: il foglio è bianco anche nello scuro, dove l'accento
       della veste è quasi bianco e sparirebbe. #2f6bea sta a 4,7:1 sul foglio, a 3,6 sul fondo chiaro attorno, a 3,9 su quello scuro */
    "html.veste-tavola body:is(.dark,:not(.dark)) :is(#svg,#defs-master){--accent:#2f6bea;--accent-strong:#1d56cf;--accent-bright:#2f6bea;--accent-fill:#2f6bea;--accent-rgb:47,107,234;--accent-tint:#e4ecfd;--select:#2f6bea;--guide:#2f6bea;--select-fill:rgba(47,107,234,.05)}",
  ].join("\n");
  if (!veste.includes("/*__VESTE_ISOLA__*/")) throw new Error("Marcatore mancante: /*__VESTE_ISOLA__*/");
  return veste.replace("/*__VESTE_ISOLA__*/", () => isola);
}

function build() {
  let out = readFileSync(r("index.template.html"), "utf8");
  for (const { marker, file, senzaExport } of INJECTIONS) {
    if (!out.includes(marker)) throw new Error(`Marcatore mancante nel template: ${marker}`);
    let content = readFileSync(r(file), "utf8");
    if (senzaExport) content = content.replace(/^export .*$/gm, "");
    out = out.replace(marker, () => content); // replacer fn: nessun carattere speciale ($&, $1) interpretato
  }
  if (!out.includes("/*__ICONE_VB__*/{}")) throw new Error("Marcatore mancante: /*__ICONE_VB__*/{} (src/icone-base.js)");
  out = out.replace("/*__ICONE_VB__*/{}", () => misureIcone());
  if (!out.includes("/*__ICONE_BORDI__*/{}")) throw new Error("Marcatore mancante: /*__ICONE_BORDI__*/{} (src/icone-base.js)");
  out = out.replace("/*__ICONE_BORDI__*/{}", () => JSON.stringify(JSON.parse(readFileSync(r("src/icone-bordi.json"), "utf8")).bordi));
  if (!out.includes("/*__VESTE_TAVOLA__*/")) throw new Error("Marcatore mancante: /*__VESTE_TAVOLA__*/");
  const veste = isolaVeste(readFileSync(r("src/veste-tavola.css"), "utf8"), readFileSync(r("src/styles.css"), "utf8"));
  out = out.replace("/*__VESTE_TAVOLA__*/", () => veste);
  const version = new Date().toISOString().slice(0, 10).replace(/-/g, "."); // YYYY.MM.DD
  if (!out.includes("/*__APP_VERSION__*/")) throw new Error("Marcatore mancante: /*__APP_VERSION__*/");
  out = out.replaceAll("/*__APP_VERSION__*/", version);

  /* I18N (30/11/2026): i18n/it.json è la fonte dei testi. Nell'HTML ogni ⟦chiave⟧ diventa il testo italiano (e l'elemento
     si segna per le altre lingue); dentro app.js finiscono SOLO le chiavi usate da JS con uiT()/docT(). L'inglese è un file a parte. */
  const it = JSON.parse(readFileSync(r("i18n/it.json"), "utf8"));
  const lingue = JSON.parse(readFileSync(r("i18n/lingue.json"), "utf8"));
  const usateJs = chiaviJs(scriptApp(out));
  const mark = applicaMarcatori(out, it);
  out = mark.html;
  const buildI18n = { it: sottoinsiemeJs(it, usateJs), lingue: Object.keys(lingue).filter((l) => l !== "it") };
  if (!out.includes("/*__I18N_BUILD__*/{}")) throw new Error("Marcatore mancante: /*__I18N_BUILD__*/{} (src/i18n.js)");
  out = out.replace("/*__I18N_BUILD__*/{}", () => jsonSicuro(buildI18n));

  /* Estrai i blocchi <script data-app> nel bundle app.js (defer). Sono NON contigui nel template
     (in mezzo c'e' HTML: pannello SEO, feedback box) → il PRIMO diventa <script defer src="/app.js">,
     gli altri spariscono, l'HTML in mezzo resta. Ordine di concatenazione = ordine nel documento. */
  const appParts = [];
  out = out.replace(/<script data-app>([\s\S]*?)<\/script>/g, (m, code) => {
    appParts.push(code);
    return appParts.length === 1 ? '<script defer src="/app.js"></script>' : "";
  });
  if (appParts.length === 0) throw new Error("Nessun blocco <script data-app> nel template (marcatura persa?)");
  const appjs = appParts.join("\n;\n");
  return { html: out, appjs };
}

const check = process.argv.includes("--check");
const { html, appjs } = build();
const tipiMcp = generaTipiMcp(appjs);
const controlliMcp = generaTabelleControlli(appjs);
const compositoreMcp = generaTabelleCompositore(appjs);
const sezioniScheda = generaSezioniScheda();
const filtroScheda = generaFiltroScheda(appjs);
const contoScheda = generaContoScheda(appjs);
const appScheda = generaAppScheda(appjs, JSON.parse(readFileSync(r("i18n/it.json"), "utf8")));
const gestiScheda = generaGestiScheda(appjs);
const prontaScheda = generaProntaScheda(appjs);
const catalogoCondivisi = generaCatalogoCondivisi(appjs);
/* le domande del piano per `controlla_evento` (29/12/2026): stesso catalogo dell'app, solo i campi che servono al connettore */
const FILE_DOMANDE_MCP = "supabase/functions/_shared/piano-voci.json";
const domandeMcp = "[\n" + JSON.parse(readFileSync(r("src/piano-voci.json"), "utf8")).filter((v) => v.p)
  .map((v) => " " + JSON.stringify({ p: v.p, a: v.a, parole: [...v.parole, ...v.parole_app], anche: v.anche, tranne: v.tranne, salvo: v.salvo, cerca: v.cerca, msg: v.it.msg })).join(",\n") + "\n]\n";
const stripVer = (s) => s.replace(/window\.__APP_VERSION__="[^"]*"/g, 'window.__APP_VERSION__="__VER__"');

if (check) {
  let curHtml = "__MISSING__";
  try { curHtml = readFileSync(r("app/index.html"), "utf8"); } catch (e) { /* shell mancante → disallineata */ }
  let curApp = "__MISSING__";
  try { curApp = readFileSync(r("app.js"), "utf8"); } catch (e) { /* app.js mancante → disallineato */ }
  if (stripVer(curHtml) !== stripVer(html) || stripVer(curApp) !== stripVer(appjs)) {
    console.error("✗ app/index.html o app.js NON allineati ai sorgenti. Esegui: node build.mjs");
    process.exit(1);
  }
  let curPianta = "__MISSING__";
  try { curPianta = readFileSync(r(PIANTA_PUBBLICA), "utf8"); } catch (e) { /* mancante → disallineata */ }
  if (curPianta !== piantaPubblica()) {
    console.error("✗ " + PIANTA_PUBBLICA + " NON allineato a src/pianta-posti.js. Esegui: node build.mjs");
    process.exit(1);
  }
  let curTipi = "__MISSING__";
  try { curTipi = readFileSync(r(FILE_TIPI_MCP), "utf8"); } catch (e) { /* mancante → disallineato */ }
  if (curTipi !== tipiMcp) {
    console.error("✗ " + FILE_TIPI_MCP + " NON allineato ai tipi dell'app. Esegui: node build.mjs");
    process.exit(1);
  }
  let curCtrl = "__MISSING__";
  try { curCtrl = readFileSync(r(FILE_CONTROLLI_MCP), "utf8"); } catch (e) { /* mancante → disallineato */ }
  if (curCtrl !== controlliMcp) {
    console.error("✗ " + FILE_CONTROLLI_MCP + " NON allineato ai tipi dell'app. Esegui: node build.mjs");
    process.exit(1);
  }
  let curSez = "__MISSING__";
  try { curSez = readFileSync(r(FILE_SEZIONI_SCHEDA), "utf8"); } catch (e) { /* mancante → disallineato */ }
  if (curSez !== sezioniScheda) {
    console.error("✗ " + FILE_SEZIONI_SCHEDA + " NON allineato a src/scheda-sezioni.js. Esegui: node build.mjs");
    process.exit(1);
  }
  let curFiltro = "__MISSING__";
  try { curFiltro = readFileSync(r(FILE_FILTRO_SCHEDA), "utf8"); } catch (e) { /* mancante → disallineato */ }
  if (curFiltro !== filtroScheda) {
    console.error("✗ " + FILE_FILTRO_SCHEDA + " NON allineato al filtro dell'app (src/scheda-fogli.js e ciò che usa). Esegui: node build.mjs");
    process.exit(1);
  }
  let curConto = "__MISSING__";
  try { curConto = readFileSync(r(FILE_CONTO_SCHEDA), "utf8"); } catch (e) { /* mancante → disallineato */ }
  if (curConto !== contoScheda) {
    console.error("✗ " + FILE_CONTO_SCHEDA + " NON allineato al conto della pagina Produzione (src/scheda-tende.js e ciò che usa). Esegui: node build.mjs");
    process.exit(1);
  }
  let curAppScheda = "__MISSING__";
  try { curAppScheda = readFileSync(r(FILE_APP_SCHEDA), "utf8"); } catch (e) { /* mancante → disallineato */ }
  if (curAppScheda !== appScheda) {
    console.error("✗ " + FILE_APP_SCHEDA + " NON allineato alla giornata della pagina Produzione (src/scheda-giornata.js e ciò che usa). Esegui: node build.mjs");
    process.exit(1);
  }
  let curGesti = "__MISSING__";
  try { curGesti = readFileSync(r(FILE_GESTI_SCHEDA), "utf8"); } catch (e) { /* mancante → disallineato */ }
  if (curGesti !== gestiScheda) {
    console.error("✗ " + FILE_GESTI_SCHEDA + " NON allineato al foglio degli orari (src/scheda-orari.js e ciò che usa). Esegui: node build.mjs");
    process.exit(1);
  }
  let curPronta = "__MISSING__";
  try { curPronta = readFileSync(r(FILE_PRONTA_SCHEDA), "utf8"); } catch (e) { /* mancante → disallineato */ }
  if (curPronta !== prontaScheda) {
    console.error("✗ " + FILE_PRONTA_SCHEDA + " NON allineato alle regole della giornata pronta (src/scheda-pronta.js e ciò che usa). Esegui: node build.mjs");
    process.exit(1);
  }
  let curCatCond = "__MISSING__";
  try { curCatCond = readFileSync(r(FILE_CATALOGO_CONDIVISI), "utf8"); } catch (e) { /* mancante → disallineato */ }
  if (curCatCond !== catalogoCondivisi) {
    console.error("✗ " + FILE_CATALOGO_CONDIVISI + " NON allineato ai tipi dell'app. Esegui: node build.mjs");
    process.exit(1);
  }
  let curDom = "__MISSING__";
  try { curDom = readFileSync(r(FILE_DOMANDE_MCP), "utf8"); } catch (e) { /* mancante → disallineato */ }
  if (curDom !== domandeMcp) {
    console.error("✗ " + FILE_DOMANDE_MCP + " NON allineato a src/piano-voci.json. Esegui: node build.mjs");
    process.exit(1);
  }
  let curComp = "__MISSING__";
  try { curComp = readFileSync(r(FILE_COMPOSITORE_MCP), "utf8"); } catch (e) { /* mancante → disallineato */ }
  if (curComp !== compositoreMcp) {
    console.error("✗ " + FILE_COMPOSITORE_MCP + " NON allineato ai motori dell'app. Esegui: node build.mjs");
    process.exit(1);
  }
  /* fascia della landing: stessa data in fascia, dateModified e sitemap; numero di modelli = quelli di PRO_DB con fonte */
  const idx = readFileSync(r("index.html"), "utf8"), sm = readFileSync(r("sitemap.xml"), "utf8");
  const iso = leggiDataModifica(idx);
  if (applicaFascia(idx, { iso, modelli: contaModelli(readFileSync(r("src/catalogo-pro.js"), "utf8")) }) !== idx || leggiLastmodHome(sm) !== iso) {
    console.error("✗ la fascia «Aggiornato il…» di index.html (o il lastmod della home in sitemap.xml) NON è allineata. Esegui: node build.mjs");
    process.exit(1);
  }
  console.log("✓ app/index.html + app.js + biglietteria/pianta-posti.js + catalogo e tabelle dei controlli MCP + fascia della landing allineati ai sorgenti.");
} else {
  /* La data della fascia si sposta a «oggi» solo se il build vede una novità vera: app.js diverso (a parte la versione),
     numero di modelli diverso o fascia ancora assente. Rilanciare il build senza novità non cambia niente. */
  let curApp0 = "";
  try { curApp0 = readFileSync(r("app.js"), "utf8"); } catch (e) { /* primo build */ }
  const idx0 = readFileSync(r("index.html"), "utf8"), sm0 = readFileSync(r("sitemap.xml"), "utf8");
  const modelli = contaModelli(readFileSync(r("src/catalogo-pro.js"), "utf8"));
  const fasciaOra = leggiFascia(idx0);
  const novita = stripVer(curApp0) !== stripVer(appjs) || !fasciaOra || fasciaOra.modelli !== modelli;
  const iso = novita ? giornoLocale() : leggiDataModifica(idx0);
  const idx1 = applicaFascia(idx0, { iso, modelli }), sm1 = applicaLastmodHome(sm0, iso);
  if (idx1 !== idx0) writeFileSync(r("index.html"), idx1);
  if (sm1 !== sm0) writeFileSync(r("sitemap.xml"), sm1);
  mkdirSync(r("app"), { recursive: true });
  writeFileSync(r("app/index.html"), html);
  writeFileSync(r("app.js"), appjs);
  writeFileSync(r(PIANTA_PUBBLICA), piantaPubblica());
  writeFileSync(r(FILE_TIPI_MCP), tipiMcp);
  writeFileSync(r(FILE_CONTROLLI_MCP), controlliMcp);
  writeFileSync(r(FILE_COMPOSITORE_MCP), compositoreMcp);
  writeFileSync(r(FILE_SEZIONI_SCHEDA), sezioniScheda);
  writeFileSync(r(FILE_FILTRO_SCHEDA), filtroScheda);
  writeFileSync(r(FILE_CONTO_SCHEDA), contoScheda);
  writeFileSync(r(FILE_APP_SCHEDA), appScheda);
  writeFileSync(r(FILE_GESTI_SCHEDA), gestiScheda);
  writeFileSync(r(FILE_PRONTA_SCHEDA), prontaScheda);
  writeFileSync(r(FILE_CATALOGO_CONDIVISI), catalogoCondivisi);
  writeFileSync(r(FILE_DOMANDE_MCP), domandeMcp);
  console.log("✓ app/index.html + app.js + biglietteria/pianta-posti.js generati dai sorgenti" + (idx1 !== idx0 ? " · fascia della landing aggiornata al " + iso : "") + ".");
}
