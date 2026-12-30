/* «Scrivici: bug, idee» su tutte le pagine pubbliche (29/12/2026). Una pagina nuova senza casella fa fallire questo file:
   o le si aggiunge <script src="/biglietteria/scrivici.js?v=1" defer></script> (e la CSP), o la si mette fra le
   ESCLUSE col perché. node --test test/scrivici-pagine.test.mjs */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const req = createRequire(import.meta.url);
const SG = req(join(root, "biglietteria/segnala.js"));
const leggi = (p) => readFileSync(join(root, p), "utf8");
const RIGA = '<script src="/biglietteria/scrivici.js?v=1" defer></script>';
const HOST = "https://vsodplqkuvnsdiikvmjb.supabase.co";

/* [espressione sul percorso, perché] */
const ESCLUSE = [
  [/^app\/|^index\.template\.html$/, "l'editor ha la sua casella"],
  [/^biglietteria\//, "ce l'hanno già (segnala.js con bgl.js: test/bgl-segnala.test.mjs)"],
  [/^orchestre\/admin\//, "area riservata dell'organizzatore (compresa la pagina da stampare)"],
  [/^accedi\//, "solo ritorno dall'accesso: reindirizza"],
  [/^oauth\//, "consenso all'accesso: niente che distragga o copra «Autorizza»"],
  [/^voce\//, "copia del programma separato GPL (github.com/castelsim/voce): si cambia là"],
  [/^workshop\//, "strumento del workshop, altro progetto Supabase, ha già la sua casella delle domande"],
];
const NON_SITO = new Set(["node_modules", ".git", ".claude", "test", "supabase", "ops", "scripts", "src", "vendor", "workers", "_site"]);
function pagine(dir = root) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = join(dir, d.name);
    if (d.isDirectory()) return NON_SITO.has(d.name) || /\/orchestre\/(test|demo)$/.test(p) ? [] : pagine(p);
    return d.name.endsWith(".html") ? [relative(root, p)] : [];
  });
}
const tutte = pagine(), esclusa = (p) => ESCLUSE.some(([re]) => re.test(p)), coperte = tutte.filter((p) => !esclusa(p));

test("ogni pagina pubblica ha la casella, una volta sola", () => {
  assert.ok(coperte.length > 50, "trovate " + coperte.length);
  for (const p of ["index.html", "404.html", "guida/index.html", "stage-plot/band/index.html", "alternative/index.html", "privacy/index.html",
    "termini/index.html", "en/guide/connector/index.html", "orchestre/index.html", "orchestre/rispondi/index.html"]) assert.ok(coperte.includes(p), p);
  const senza = coperte.filter((p) => leggi(p).split(RIGA).length !== 2);
  assert.deepEqual(senza, [], "senza casella");
});

test("ogni esclusione serve ancora, e le escluse non la caricano", () => {
  for (const [re, perche] of ESCLUSE) assert.ok(tutte.some((p) => re.test(p)), "esclusione senza pagine: " + perche);
  for (const p of tutte.filter(esclusa)) assert.ok(!leggi(p).includes("scrivici.js"), p);
});

test("la CSP delle pagine lascia caricare la casella e spedire, senza indirizzi di sviluppo nuovi", () => {
  for (const p of coperte) {
    const csp = (leggi(p).match(/Content-Security-Policy" content="([^"]+)"/) || [])[1];
    assert.ok(csp, p + ": senza CSP");
    const d = Object.fromEntries(csp.split(";").map((x) => x.trim().split(/\s+/)).map(([k, ...v]) => [k, v]));
    const di = (k) => d[k] || d["default-src"] || [];
    assert.ok(di("script-src").includes("'self'"), p + ": script-src");
    assert.ok(di("style-src").includes("'self'"), p + ": style-src");
    assert.ok(di("connect-src").includes(HOST), p + ": connect-src");
    assert.ok(di("img-src").includes("data:"), p + ": img-src (l'immagine allegata)");
  }
});

test("il caricatore: un solo destinatario, quello dell'editor; file pubblicati; niente dentro le cornici", () => {
  const js = leggi("biglietteria/scrivici.js");
  assert.deepEqual([...js.matchAll(/https:\/\/[a-z0-9.\-]+/g)].map((m) => m[0]), [HOST]);
  assert.match(js, /w\.self !== w\.top/);
  assert.equal(SG.urlInvio(HOST), leggi("index.template.html").match(/var SUBMIT_URL = "([^"]+)"/)[1]);
  assert.match(leggi(".github/workflows/pages.yml"), /biglietteria consulenza/);
});

test("indirizzo delle pagine del sito: origine e percorso, mai query, frammento o codici", () => {
  const u = (h) => SG.corpo({ messaggio: "ciao ciao", pagina: "sito", href: h });
  assert.equal(u("https://stageplot.it/richiesta/?t=0123456789abcdef0123456789abcdef#k=1").meta.page_url, "https://stageplot.it/richiesta/");
  assert.equal(u("https://stageplot.it/orchestre/rispondi/?token=abc&o=ava-sound&e=abcdefgh23").meta.page_url, "https://stageplot.it/orchestre/rispondi/");
  assert.equal(u("https://stageplot.it/guida/assorbimento-elettrico-palco/").meta.page_url, "https://stageplot.it/guida/assorbimento-elettrico-palco/");
  /* la 404 risponde a qualunque indirizzo */
  assert.equal(u("https://stageplot.it/x/0123456789abcdef0123456789abcdef").meta.page_url, "https://stageplot.it/x/…");
  assert.equal(u("https://stageplot.it/mario%40example.com/a@b.it").meta.page_url, "https://stageplot.it/…/…");
  const b = u("https://stageplot.it/guida/");
  assert.equal(b.meta.app_version, "sito");
  assert.deepEqual(b.tech_context, { origine: "sito", pagina: "sito" });
});

test("testi nella lingua della pagina; segnaposto, «Chiudi» a parole, nessuna nota sulle prenotazioni", () => {
  const it = SG.testi("sito", "it"), en = SG.testi("sito", "en");
  assert.equal(it.titolo, "Scrivici: bug, idee");
  assert.equal(it.segnaposto, "Scrivi cosa manca, cosa non funziona o cosa vorresti migliorare…");
  assert.equal(it.notaPubblico, ""); assert.equal(it.chiudi, "Chiudi");
  assert.equal(en.titolo, "Write to us: bugs, ideas"); assert.equal(en.chiudi, "Close"); assert.equal(en.notaPubblico, "");
  assert.deepEqual(en.tipi.map((t) => t[0]), SG.HINTS);
  assert.match(SG.erroreMessaggio("x", "en"), /at least 5/);
  assert.match(SG.esitoInvio(429, {}, "en").testo, /later/);
  assert.match(leggi("en/guide/connector/index.html"), /<html lang="en">/);
});

test("la casella sta sotto il velo delle finestre della pagina (e in Orchestre sopra la testata fissa)", () => {
  const css = leggi("biglietteria/scrivici.css");
  const z = (sel) => +css.match(new RegExp("(?:^|\\n)" + sel.replace(/[.()]/g, "\\$&") + "\\{z-index:(\\d+)\\}"))[1];
  const zDi = (f, re) => +leggi(f).match(re)[1];
  const veli = [zDi("inventario/inv-area.css", /\.sch-velo\{[^}]*z-index:(\d+)/), zDi("orchestre/ui.css", /--z-modal:(\d+)/),
    zDi("consulenza/index.html", /#orderOverlay \{[^}]*z-index: (\d+)/)];
  for (const s of [".sg-velo.sg-autonomo", ".sg-tasto.sg-autonomo", ".sg-pannello.sg-autonomo"]) {
    assert.ok(z(s) < Math.min(...veli), s + " sotto ogni velo");
    const orc = z("body:has(.o-top) " + s);
    assert.ok(orc < zDi("orchestre/ui.css", /--z-modal:(\d+)/) && orc > zDi("orchestre/ui.css", /--z-menu:(\d+)/), s + " in Orchestre");
  }
});

test("in stampa la casella non esce e non lascia spazio (etichette, guide, privacy)", () => {
  const blocco = leggi("biglietteria/scrivici.css").match(/@media print\{([\s\S]*)\}\s*$/)[1];
  for (const s of [".sg-tasto", ".sg-pannello", ".sg-velo", ".sg-voce", ".sg-punto", ".sg-piede"]) assert.match(blocco, new RegExp("\\" + s + "[,{][^}]*display:none!important"), s);
  assert.match(blocco, /body\.sg-on\{padding-bottom:0!important\}/);
});

test("pagina a due lingue (#en): la casella segue l'ancora, le altre pagine la lingua di <html>", () => {
  /* 30/12/2026: /guida/novita/#en mostrava la pagina in inglese e la casella in italiano. */
  assert.equal(SG.linguaSito("it", true, "#en"), "en");
  assert.equal(SG.linguaSito("it", true, "#it"), "it");
  assert.equal(SG.linguaSito("it", true, ""), "it");
  assert.equal(SG.linguaSito("it", false, "#en"), "it");
  assert.equal(SG.linguaSito("en", false, ""), "en");
  assert.equal(SG.testi("sito", SG.linguaSito("it", true, "#en")).titolo, "Write to us: bugs, ideas");
});

test("nel piè di pagina il «·» della voce «Scrivici» sparisce insieme alla voce (niente «Privacy · · Termini»)", () => {
  const js = leggi("biglietteria/segnala.js");
  assert.match(js, /sep\.className = "sg-punto"; sep\.textContent = " · ";/);
  const computer = js.match(/MEDIA_COMPUTER = "([^"]+)"/)[1];
  const blocco = (f) => leggi(f).split("@media " + computer + "{")[1].split("\n}")[0];
  assert.match(blocco("biglietteria/segnala.css"), /\.sg-voce,\.sg-piede\{display:none\}/);
  assert.match(blocco("biglietteria/scrivici.css"), /\.sg-punto\{display:none\}/);
});
