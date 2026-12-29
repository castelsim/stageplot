/* Test dei testi dell'interfaccia in più lingue (lotto I18N L2, 30/11/2026).
 * Uso:  node build.mjs && node --test test/i18n.test.mjs
 *
 * Cosa controlla (vedi note/2026-11-22_INTERNAZIONALIZZAZIONE_L0_PROPOSTA.md § 4.3):
 *  1. ogni chiave scritta nel codice (uiT / docT / marcatore nell'HTML) esiste in i18n/it.json;
 *  2. nessuna chiave orfana (in it.json ma mai usata);
 *  3. ogni lingua: solo chiavi che esistono in italiano, stessi segnaposto, plurali completi, e TUTTE le chiavi se è «completa»;
 *  4. il modulo runtime (uiT, docT, plurali, pseudo-lingua, ?lang=, applicazione ai testi dell'HTML) fa quello che dice;
 *  5. il build: marcatori → italiano identico + elemento segnato; errori chiari;
 *  6. il cricchetto delle stringhe italiane ancora scritte a mano (può solo scendere; blocca solo se i18n/cricchetto.json dice blocca:true).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import {
  radice, leggiJson, applicaMarcatori, chiaviJs, baseChiave, sottoinsiemeJs, scriptApp, contaSciolte, cricchettoEsito, MARC,
} from "../scripts/i18n-build.mjs";

const it = leggiJson("i18n/it.json");
const lingue = leggiJson("i18n/lingue.json");
const template = readFileSync(join(radice, "index.template.html"), "utf8");
const appjs = readFileSync(join(radice, "app.js"), "utf8");
const shell = readFileSync(join(radice, "app/index.html"), "utf8");
const FAMIGLIA = /^(.*)_(zero|one|two|few|many|other)$/;
const segnaposto = (s) => [...String(s).matchAll(/\{([A-Za-z0-9_]+)\}/g)].map((m) => m[1]).sort().join(",");

/* le chiavi scritte nel codice dell'app: dentro i template e i moduli src/ (non i18n.js, che le definisce) */
function sorgentiApp() {
  const s = scriptApp(template);
  for (const f of readdirSync(join(radice, "src"))) if (f.endsWith(".js") && f !== "i18n.js") s.push(readFileSync(join(radice, "src", f), "utf8"));
  return s;
}
const usateJs = chiaviJs(sorgentiApp());
const usateHtml = new Set([...template.matchAll(MARC)].map((m) => m[1]));
const esiste = (k) => it[k] != null || it[k + "_other"] != null;

test("it.json: chiavi ben formate e testi non vuoti", () => {
  for (const [k, v] of Object.entries(it)) {
    assert.match(k, /^[a-z][A-Za-z0-9]*(\.[A-Za-z0-9_]+)+$/, "chiave malformata: " + k);
    assert.equal(typeof v, "string", k);
    assert.ok(v.trim().length > 0, "testo vuoto: " + k);
  }
});

test("1. ogni chiave usata nel codice esiste in it.json", () => {
  for (const k of usateJs) assert.ok(esiste(k), "uiT/docT(«" + k + "») non è in i18n/it.json");
  for (const k of usateHtml) assert.ok(it[k] != null, "marcatore ⟦" + k + "⟧ non è in i18n/it.json");
  assert.ok(usateJs.size > 0 && usateHtml.size > 0, "l'area campione deve avere chiavi sia da JS sia da HTML");
});

test("2. nessuna chiave orfana: ogni chiave di it.json è usata dall'HTML o da JS", () => {
  const orfane = Object.keys(it).filter((k) => !(usateHtml.has(k) || usateJs.has(k) || usateJs.has(baseChiave(k))));
  assert.deepEqual(orfane, [], "chiavi mai usate: " + orfane.join(", "));
});

test("2b. uiT()/docT() solo con chiavi scritte per intero (niente uiT(«a.»+x))", () => {
  for (const s of sorgentiApp()) assert.ok(!/\b(?:uiT|docT)\(\s*["'][A-Za-z0-9_.]+["']\s*\+/.test(s), "chiave costruita a pezzi");
});

test("2c. uiT/docT sono SOLO chiamate: nessuna dichiarazione locale, nessun parametro, e nessun t(«chiave») / td(«chiave») rimasto", () => {
  /* L3.0 (06/12/2026, D1 della rilettura di #256): «t» è una variabile locale in 380 funzioni del bundle; uiT/docT no, e devono restare così. */
  for (const s of sorgentiApp()) {
    const testo = s.replace(/\/\*[\s\S]*?\*\//g, "");           /* i commenti possono nominarle */
    for (const m of testo.matchAll(/\b(uiT|docT)\b(?!\s*\()/g)) assert.fail("«" + m[1] + "» usato senza chiamata (dichiarazione, parametro o assegnazione): …" + testo.slice(Math.max(0, m.index - 40), m.index + 30).replace(/\s+/g, " ") + "…");
    const vecchia = testo.match(/(?:^|[^A-Za-z0-9_$.])(td?)\(\s*(["'])[a-z][A-Za-z0-9]*(?:\.[A-Za-z0-9_]+)+\2/);
    assert.equal(vecchia, null, "chiamata alla vecchia t()/td() con una chiave: " + (vecchia && vecchia[0]));
  }
  assert.ok(usateJs.size > 0);
});

test("3. ogni lingua: chiavi note, stessi segnaposto, plurali completi, e tutte le chiavi se è «completa»", () => {
  for (const [l, meta] of Object.entries(lingue)) {
    if (meta.fonte) continue;
    const f = join(radice, "i18n", l + ".json");
    assert.ok(existsSync(f), "manca i18n/" + l + ".json");
    const d = JSON.parse(readFileSync(f, "utf8"));
    for (const [k, v] of Object.entries(d)) {
      assert.ok(it[k] != null, l + ": la chiave «" + k + "» non esiste in italiano");
      assert.equal(typeof v, "string", l + "." + k);
      assert.equal(segnaposto(v), segnaposto(it[k]), l + ": segnaposto diversi in «" + k + "»");
    }
    if (meta.completa) {
      const mancano = Object.keys(it).filter((k) => d[k] == null);
      assert.deepEqual(mancano, [], l + " è dichiarata completa ma mancano: " + mancano.join(", "));
    }
    /* plurali: ogni famiglia ha le categorie che la lingua richiede (l'italiano senza «many», che vale solo per i milioni) */
    const cat = new Set(new Intl.PluralRules(l).resolvedOptions().pluralCategories); cat.delete("many");
    const basi = new Set(Object.keys(it).map((k) => (FAMIGLIA.exec(k) || [])[1]).filter(Boolean));
    for (const b of basi) for (const c of cat) if (meta.completa) assert.ok(d[b + "_" + c] != null || (c === "other" && d[b + "_other"] != null), l + ": manca il plurale «" + b + "_" + c + "»");
  }
  const basiIt = new Set(Object.keys(it).map((k) => (FAMIGLIA.exec(k) || [])[1]).filter(Boolean));
  for (const b of basiIt) { assert.ok(it[b + "_one"] != null && it[b + "_other"] != null, "it: la famiglia «" + b + "» vuole _one e _other"); assert.equal(it[b], undefined, "«" + b + "» esiste sia come chiave sia come famiglia"); }
});

test("3b. deploy e service worker conoscono ogni lingua: precache, rsync con le 3 esclusioni, rete-prima su /i18n/ (D3 della rilettura di #256)", () => {
  const sw = readFileSync(join(radice, "sw.js"), "utf8");
  const wf = readFileSync(join(radice, ".github/workflows/pages.yml"), "utf8");
  const pre = sw.slice(sw.indexOf("var PRECACHE = ["), sw.indexOf("];", sw.indexOf("var PRECACHE = [")));
  assert.ok(pre.includes("PRECACHE"), "premessa: c'è il PRECACHE");
  const da = Object.entries(lingue).filter(([, meta]) => !meta.fonte).map(([l]) => l);
  assert.ok(da.length >= 1, "premessa: almeno una lingua non fonte");
  for (const l of da) assert.ok(pre.includes('"/i18n/' + l + '.json"'), "sw.js: «/i18n/" + l + ".json» manca dal PRECACHE (offline non si apre in quella lingua)");
  const i = wf.indexOf("rsync -a"), j = wf.indexOf("./_site/", i);
  assert.ok(i > -1 && j > i, "premessa: c'è il passo rsync di pages.yml");
  const rs = wf.slice(i, j).replace(/\\\n/g, " ").split(/\s+/);
  assert.ok(rs.includes("i18n"), "pages.yml: la cartella «i18n» non è fra quelle pubblicate (404 online sull'inglese)");
  for (const f of ["it.json", "lingue.json", "cricchetto.json"]) assert.ok(rs.includes("--exclude='i18n/" + f + "'"), "pages.yml: i18n/" + f + " non deve essere pubblicato (--exclude mancante)");
  assert.ok(/var shell\s*=[^;]*indexOf\("\/i18n\/"\)\s*===\s*0/.test(sw), "sw.js: /i18n/ deve essere «rete prima» (i testi vanno d'accordo con l'app.js pubblicato)");
});

/* ---------- il modulo runtime, da solo, in un vm ---------- */
function Elemento(attrs, figli) {
  const e = { nodeType: 1, attrs: { ...attrs }, childNodes: [], getAttribute(a) { return this.attrs[a] == null ? null : this.attrs[a]; }, setAttribute(a, v) { this.attrs[a] = String(v); } };
  for (const f of figli || []) { f.parent = e; e.childNodes.push(f); }
  Object.defineProperty(e, "firstChild", { get() { return e.childNodes[0] || null; } });
  return e;
}
function Testo(v) { const n = { nodeType: 3, nodeValue: v }; Object.defineProperty(n, "nextSibling", { get() { const c = n.parent.childNodes; return c[c.indexOf(n) + 1] || null; } }); return n; }
function tutti(e, out = []) { if (e.nodeType === 1) { out.push(e); (e.childNodes || []).forEach((c) => tutti(c, out)); } return out; }
function modulo({ search = "", fetchFn, docLang, albero, storage } = {}) {
  let src = readFileSync(join(radice, "src/i18n.js"), "utf8");
  const sub = { it: sottoinsiemeJs(it, new Set([...usateJs])), lingue: Object.keys(lingue).filter((l) => l !== "it") };
  src = src.replace("/*__I18N_BUILD__*/{}", () => JSON.stringify(sub));
  const doc = { readyState: "complete", documentElement: { lang: "it" }, querySelectorAll: () => tutti(albero || Elemento({}, [])).filter((e) => Object.keys(e.attrs).some((a) => /^data-t/.test(a))), addEventListener() {} };
  const ctx = { document: doc, location: { search }, fetch: fetchFn || (() => Promise.reject(new Error("no net"))), Intl, WeakMap, Promise,
    docLingua: () => docLang || "it" };
  if (storage) ctx.localStorage = storage;
  vm.createContext(ctx); vm.runInContext(src, ctx);
  return ctx;
}

test("4a. uiT(): italiano, segnaposto, plurali (1 → _one, altri → _other), chiave mancante = la chiave", () => {
  const m = modulo();
  assert.equal(m.uiT("esporta.generoFoglioCambi"), "Genero il foglio dei cambi…");
  assert.equal(m.uiT("esporta.foglioCambiScaricato", { n: 1 }), "✓ Foglio dei cambi scaricato (1 pagina).");
  assert.equal(m.uiT("esporta.foglioCambiScaricato", { n: 3 }), "✓ Foglio dei cambi scaricato (3 pagine).");
  assert.equal(m.uiT("esporta.foglioTeatroScaricato", { n: 2 }), "✓ Foglio per il teatro scaricato (2 pagine, A4).");
  assert.equal(m.uiT("esporta.errore", { msg: "boom" }), "Errore: boom");
  assert.equal(m.uiT("esporta.pacchettoProgresso", { i: 2, n: 5, nome: "Stage plot" }), "Genero 2 di 5: Stage plot…");
  assert.equal(m.uiT("esporta.errore"), "Errore: {msg}", "segnaposto senza valore: resta visibile");
  assert.equal(m.uiT("esporta.foglioCambiScaricato", { n: 0 }), "✓ Foglio dei cambi scaricato (0 pagine).", "il valore 0 è un valore (non «manca»)");
  assert.equal(m.uiT("esporta.errore", { msg: 0 }), "Errore: 0");
  assert.equal(m.uiT("non.esiste"), "non.esiste");
});

test("4b. i testi delle frasi di Esporta tornano IDENTICI a prima (italiano)", () => {
  const m = modulo();
  const prima = {
    scaricato: "Palco per esterni scaricato (A3 orizzontale, scala 1:50).",
    parziale: "Palco per esterni scaricato (A3 verticale, scala 1:100) — stampata solo la parte centrale che ci sta nel foglio.",
  };
  assert.equal(m.uiT("esporta.palcoEsterniScaricato", { foglio: "A3", orient: m.uiT("esporta.orientOrizzontale"), scala: 50 }), prima.scaricato);
  assert.equal(m.uiT("esporta.palcoEsterniScaricatoParziale", { foglio: "A3", orient: m.uiT("esporta.orientVerticale"), scala: 100 }), prima.parziale);
});

test("4c. docT(): segue la lingua del DOCUMENTO e ripiega sull'italiano finché la lingua non è caricata", () => {
  const m = modulo({ docLang: "en" });
  assert.equal(m.docT("esporta.generoFoglioCambi"), "Genero il foglio dei cambi…");
  m.I18N.dict.en = leggiJson("i18n/en.json");
  assert.equal(m.docT("esporta.generoFoglioCambi"), "Generating the changeover sheet…");
  assert.equal(m.docT("esporta.foglioCambiScaricato", { n: 1 }), "✓ Changeover sheet downloaded (1 page).");
  assert.equal(m.uiT("esporta.generoFoglioCambi"), "Genero il foglio dei cambi…", "uiT() resta nella lingua dell'app");
});

test("4d. pseudo-lingua: più lunga del 35 %, segnaposto e tag intatti, lettere accentate", () => {
  const m = modulo({ search: "?lang=xx" });
  assert.equal(m.I18N.lang, "xx", "?lang=xx vale subito, senza scaricare niente");
  const s = m.uiT("esporta.pacchettoProgresso", { i: 1, n: 2, nome: "X" });
  assert.match(s, /^\[.*\]$/); assert.ok(s.includes("1") && s.includes("2"), s);
  const base = it["esporta.pacchettoProgresso"].length;
  assert.ok(m.i18nPseudo(it["esporta.pacchettoProgresso"]).length >= base * 1.35, "troppo corta");
  assert.equal(m.i18nPseudo("a <b>{n}</b> &amp;").includes("<b>{n}</b> &amp;"), true);
  assert.ok(!/[a-z]/.test(m.i18nPseudo("casa").slice(1, 5)), "le lettere ASCII diventano accentate");
});

test("4e. ?lang=en: scarica /i18n/en.json, cambia lingua e riscrive i testi dell'HTML; in italiano tutto torna com'era", async () => {
  const en = leggiJson("i18n/en.json");
  const nodo = Testo("\n  Esporta ");
  const btn = Elemento({ "data-t": "barra.esporta", "data-t-title": "barra.esportaIlPdfP", title: it["barra.esportaIlPdfP"] }, [nodo, Elemento({}, [Testo("▾")])]);
  const inp = Elemento({ "data-t-placeholder": "barra.esempioLuogo", placeholder: it["barra.esempioLuogo"] }, []);
  const senzaEn = Elemento({ "data-t": "chiave.cheNonEsisteInInglese" }, [Testo("Solo italiano")]);
  const tolto = Elemento({ "data-t-aria-label": "barra.statoDellaVersione" }, []);                       /* il JS ha tolto l'aria-label */
  const cambiato = Elemento({ "data-t-title": "barra.annullaZ", title: it["barra.annullaZ"] }, []);       /* il JS cambia il title mentre l'app gira */
  const radiceDom = Elemento({}, [btn, inp, senzaEn, tolto, cambiato]);
  let chiesto = null;
  const m = modulo({ search: "?lang=en", albero: radiceDom, fetchFn: (u) => { chiesto = u; return Promise.resolve({ ok: true, json: () => Promise.resolve(en) }); } });
  assert.equal(chiesto, "/i18n/en.json");
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(m.I18N.lang, "en");
  assert.equal(m.document.documentElement.lang, "en");
  assert.equal(nodo.nodeValue, "\n  Export ", "spazi attorno al testo conservati");
  assert.equal(btn.attrs.title, "Export the PDF (⌘P)");
  assert.equal(inp.attrs.placeholder, "E.g. Civic Theatre, Vicenza");
  assert.equal(senzaEn.firstChild.nodeValue, "Solo italiano", "chiave mancante in inglese: resta l'italiano");
  assert.equal(m.uiT("esporta.foglioCambiScaricato", { n: 3 }), "✓ Changeover sheet downloaded (3 pages).");
  assert.equal(tolto.attrs["aria-label"], undefined, "un attributo che non c'è non si crea");
  assert.equal(cambiato.attrs.title, "Undo (⌘Z)");
  cambiato.attrs.title = "Annulla: 3 modifiche";       /* il JS riscrive il title dopo di noi */
  await m.i18nImposta("it");
  assert.equal(cambiato.attrs.title, "Annulla: 3 modifiche", "il valore scritto dal JS non viene ripristinato a uno vecchio");
  assert.equal(tolto.attrs["aria-label"], undefined, "tornando all'italiano nemmeno");
  assert.equal(nodo.nodeValue, "\n  Esporta ", "tornando all'italiano il testo è quello di prima");
  assert.equal(btn.attrs.title, it["barra.esportaIlPdfP"]);
  await m.i18nImposta("de");     /* lingua non disponibile: resta l'italiano */
  assert.equal(m.I18N.lang, "it");
});

test("4f. in italiano il modulo non fa niente all'avvio (nemmeno una lettura del DOM) e un file che non arriva non rompe l'app", async () => {
  let toccato = false;
  const m = modulo({ albero: new Proxy({}, { get() { toccato = true; } }) });
  await new Promise((r) => setTimeout(r, 5));          /* D2: l'avvio parte in un microtask; senza attesa il test non vedrebbe un avvio sbagliato */
  assert.equal(toccato, false); assert.equal(m.I18N.lang, "it");
  const m2 = modulo({ search: "?lang=en", fetchFn: () => Promise.reject(new Error("offline")) });
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(m2.I18N.lang, "it", "senza il file l'app resta in italiano");
});

/* ---------- il build ---------- */
test("5a. build: il marcatore diventa l'italiano di it.json e l'elemento viene segnato", () => {
  const d = { "a.x": "Esporta", "a.t": "Titolo \"x\" & <y>", "a.p": "Es. 1" };
  const r = applicaMarcatori('<button id="b" class="c">⟦a.x⟧ <span>▾</span></button><input placeholder="⟦a.p⟧" title="⟦a.t⟧"><p>⟦a.t⟧</p>', d);
  assert.equal(r.html, '<button id="b" class="c" data-t="a.x">Esporta <span>▾</span></button><input placeholder="Es. 1" data-t-placeholder="a.p" title="Titolo &quot;x&quot; &amp; &lt;y>" data-t-title="a.t"><p data-t="a.t">Titolo "x" &amp; &lt;y&gt;</p>');
  assert.deepEqual([...r.usate].sort(), ["a.p", "a.t", "a.x"]);
});
test("5b. build: errori chiari (chiave mancante, due marcatori, testo non primo, marcatore dove non va)", () => {
  assert.throws(() => applicaMarcatori("<b>⟦x.y⟧</b>", {}), /non è in i18n\/it\.json/);
  assert.throws(() => applicaMarcatori("<b>⟦a⟧ e ⟦b⟧</b>", { a: "1", b: "2" }), /due marcatori/);
  assert.throws(() => applicaMarcatori("<b>testo ⟦a⟧</b>", { a: "1" }), /tutto il testo del nodo/);
  assert.throws(() => applicaMarcatori("<p><i>x</i>prima ok<b>y</b>⟦a⟧</p>", { a: "1" }), /primo testo/);
  assert.throws(() => applicaMarcatori('<a href="⟦a⟧">x</a>', { a: "1" }), /posto non previsto/);
  assert.equal(applicaMarcatori("<script data-app>var s='⟦a⟧';</script>", {}).html.includes("⟦a⟧"), true, "gli script non si toccano");
});
test("5c. build: la shell italiana contiene il testo di it.json per ogni marcatore (bytes dell'italiano invariati)", () => {
  for (const k of usateHtml) {
    const v = it[k].replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const va = it[k].replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
    assert.ok(shell.includes(v) || shell.includes("=\"" + va + "\""), "nella shell non c'è il testo di «" + k + "»");
    assert.ok(shell.includes("data-t=\"" + k + "\"") || shell.includes("data-t-title=\"" + k + "\"") || shell.includes("data-t-aria-label=\"" + k + "\"") || shell.includes("data-t-placeholder=\"" + k + "\"") || shell.includes("data-t-alt=\"" + k + "\""), "elemento non segnato per «" + k + "»");
  }
  assert.ok(!shell.includes("⟦"), "marcatori rimasti nella shell");
});
test("5d. app.js contiene SOLO le chiavi usate da JS (non i testi dell'HTML)", () => {
  const sub = sottoinsiemeJs(it, usateJs);
  assert.ok(appjs.includes('"esporta.foglioCambiScaricato_one"'));
  for (const k of usateHtml) if (!usateJs.has(k)) assert.ok(!appjs.includes('"' + k + '":'), "«" + k + "» è solo HTML: non deve stare in app.js");
  assert.equal(Object.keys(sub).every((k) => usateJs.has(k) || usateJs.has(baseChiave(k))), true);
});

/* ---------- il cricchetto ---------- */
test("6a. cricchetto: sale = errore (se blocca), scende = si può abbassare", () => {
  assert.equal(cricchettoEsito({ html: 11, js: 5 }, { html: 10, js: 5, blocca: true }).bloccato, true);
  assert.equal(cricchettoEsito({ html: 11, js: 5 }, { html: 10, js: 5, blocca: false }).bloccato, false);
  assert.deepEqual(cricchettoEsito({ html: 9, js: 5 }, { html: 10, js: 5, blocca: true }).scende, ["html 10 → 9"]);
  assert.equal(cricchettoEsito({ html: 9, js: 5 }, { html: 10, js: 5, blocca: true }).bloccato, false);
});
test("6b. cricchetto: le stringhe italiane scritte a mano non superano il salvato (blocca solo se i18n/cricchetto.json dice blocca:true)", () => {
  const salvato = leggiJson("i18n/cricchetto.json"), att = contaSciolte();
  const e = cricchettoEsito(att, salvato);
  console.log("  cricchetto: html " + att.html + " (salvato " + salvato.html + "), js " + att.js + " (salvato " + salvato.js + "), blocca=" + salvato.blocca);
  if (e.scende.length) console.log("  → si può abbassare: node scripts/i18n-build.mjs --scrivi-cricchetto  (" + e.scende.join("; ") + ")");
  if (e.sale.length) console.log("  ⚠ testo italiano nuovo fuori dal catalogo: " + e.sale.join("; ") + " — usa ⟦chiave⟧ nell'HTML o uiT(«chiave») in JS, con la chiave in i18n/it.json");
  assert.equal(e.bloccato, false, "testo italiano nuovo fuori da i18n/it.json: " + e.sale.join("; "));
});

/* ---------- la lingua scelta si ricorda (L3.0, 06/12/2026) ---------- */
/* localStorage finto: registra ogni chiamata; con lancia:true ogni accesso lancia (Safari privato) */
function memoria(init = {}, { lancia = false } = {}) {
  const d = { ...init }, log = [];
  const f = (nome, fn) => (...a) => { log.push(nome + (a.length ? ":" + a.join("=") : "")); if (lancia) throw new Error("SecurityError"); return fn(...a); };
  return { d, log, getItem: f("get", (k) => (k in d ? d[k] : null)), setItem: f("set", (k, v) => { d[k] = String(v); }), removeItem: f("del", (k) => { delete d[k]; }) };
}
const rete = (en, chiesti = []) => (u) => { chiesti.push(u); return Promise.resolve({ ok: true, json: () => Promise.resolve(en) }); };
const attesa = () => new Promise((r) => setTimeout(r, 5));

test("4g. ?lang=en si ricorda: sp_lang=«en», e alla visita dopo (senza parametro) l'app parte in inglese con <html lang=en>", async () => {
  const en = leggiJson("i18n/en.json"), chiesti = [];
  const st = memoria();
  const m1 = modulo({ search: "?lang=en", storage: st, fetchFn: rete(en, chiesti) });
  await attesa();
  assert.equal(m1.I18N.lang, "en"); assert.equal(st.d.sp_lang, "en", "?lang=en salva la scelta");
  /* visita dopo: nessun parametro, la chiave c'è */
  const nodo = Testo("Esporta");
  const btn = Elemento({ "data-t": "barra.esporta" }, [nodo]);
  const m2 = modulo({ storage: st, albero: Elemento({}, [btn]), fetchFn: rete(en, chiesti) });
  await attesa();
  assert.equal(m2.I18N.lang, "en", "senza parametro, dalla chiave"); assert.equal(m2.document.documentElement.lang, "en", "<html lang> segue la lingua ricordata");
  assert.equal(nodo.nodeValue, "Export"); assert.equal(chiesti.filter((u) => u === "/i18n/en.json").length, 2);
});

test("4h. ordine ?lang= → sp_lang → it: ?lang=it cancella la chiave e vince su di lei; ?lang=xx non si salva e non tocca la chiave", async () => {
  const en = leggiJson("i18n/en.json"), chiesti = [];
  const st = memoria({ sp_lang: "en" });
  const m = modulo({ search: "?lang=it", storage: st, fetchFn: rete(en, chiesti) });
  await attesa();
  assert.equal(m.I18N.lang, "it"); assert.ok(!("sp_lang" in st.d), "?lang=it cancella sp_lang"); assert.deepEqual(chiesti, [], "in italiano non si scarica niente");
  const st2 = memoria({ sp_lang: "en" });
  const x = modulo({ search: "?lang=xx", storage: st2, fetchFn: rete(en, chiesti) });
  await attesa();
  assert.equal(x.I18N.lang, "xx"); assert.equal(st2.d.sp_lang, "en", "xx non cancella la lingua ricordata");
  const st3 = memoria();
  modulo({ search: "?lang=xx", storage: st3 }); await attesa();
  assert.deepEqual(st3.log, [], "xx non scrive niente (nemmeno legge: l'URL vince)");
  assert.ok(!("sp_lang" in st3.d), "xx non si salva mai");
  const st4 = memoria({ sp_lang: "en" });
  const p = modulo({ search: "?lang=en&x=1", storage: st4, fetchFn: rete(en, chiesti) }); await attesa();
  assert.equal(p.I18N.lang, "en"); assert.equal(st4.d.sp_lang, "en");
});

test("4i. chiave sporca o lingua che non c'è: italiano, nessun download, chiave cancellata (anche «xx» trovato nello storage)", async () => {
  const chiesti = [];
  for (const v of ["xx", "de", "EN", "english", "", "it"]) {
    const st = memoria({ sp_lang: v });
    const m = modulo({ storage: st, fetchFn: rete({}, chiesti) }); await attesa();
    assert.equal(m.I18N.lang, "it", "sp_lang=«" + v + "»"); assert.ok(!("sp_lang" in st.d), "sp_lang=«" + v + "» va cancellata");
  }
  const st5 = memoria();
  const m5 = modulo({ search: "?lang=de", storage: st5, fetchFn: rete({}, chiesti) }); await attesa();
  assert.equal(m5.I18N.lang, "it"); assert.ok(!("sp_lang" in st5.d)); assert.deepEqual(chiesti, [], "mai scaricato niente");
});

test("4j. il file che non arriva: italiano e sp_lang cancellata (non resta una preferenza che non funziona)", async () => {
  const st = memoria({ sp_lang: "en" });
  const m = modulo({ storage: st, fetchFn: () => Promise.reject(new Error("offline")) }); await attesa();
  assert.equal(m.I18N.lang, "it"); assert.ok(!("sp_lang" in st.d));
  const st2 = memoria();
  const m2 = modulo({ search: "?lang=en", storage: st2, fetchFn: () => Promise.resolve({ ok: false, status: 404 }) }); await attesa();
  assert.equal(m2.I18N.lang, "it"); assert.ok(!("sp_lang" in st2.d), "con 404 non si salva niente");
});

test("4k. localStorage che lancia (Safari privato) o assente: nessun errore, ?lang=en funziona per quella pagina, senza parametro italiano", async () => {
  const en = leggiJson("i18n/en.json");
  const m = modulo({ search: "?lang=en", storage: memoria({}, { lancia: true }), fetchFn: rete(en) }); await attesa();
  assert.equal(m.I18N.lang, "en");
  const m2 = modulo({ storage: memoria({}, { lancia: true }) }); await attesa();
  assert.equal(m2.I18N.lang, "it");
  const m3 = modulo({ search: "?lang=it", storage: memoria({}, { lancia: true }) }); await attesa();
  assert.equal(m3.I18N.lang, "it");
  const m4 = modulo({ search: "?lang=en", fetchFn: rete(en) }); await attesa();       /* nessun localStorage nel contesto */
  assert.equal(m4.I18N.lang, "en");
});

test("4l. in italiano senza chiave: nessuna scrittura, nessun download, nessun DOM (solo la lettura della chiave)", async () => {
  const st = memoria(); let toccato = false; const chiesti = [];
  const m = modulo({ storage: st, albero: new Proxy({}, { get() { toccato = true; } }), fetchFn: rete({}, chiesti) }); await attesa();
  assert.equal(m.I18N.lang, "it"); assert.equal(toccato, false); assert.deepEqual(chiesti, []);
  assert.deepEqual(st.log, ["get:sp_lang"], "l'unica cosa che fa è leggere la chiave");
});

/* ---------- L3.1 (09/12/2026): telefono, catalogo e pannello dell'elemento ---------- */
test("4m. L3.1 telefono: dock, Menu, elenco «Sul palco», barra in alto e «Nuovo palco» non hanno testo italiano senza marcatore", () => {
  const a = template.indexOf('<nav id="mDock"'), b = template.indexOf("<!-- pannello Esporta");
  const c = template.indexOf('<div class="modal" id="stageSize"'), d = template.indexOf("<!-- Adatta a un palco di misura diversa");
  const e = template.indexOf('<div id="mTop">'), f = template.indexOf("<header>", e);
  assert.ok(a > 0 && b > a && c > 0 && d > c && e > 0 && f > e, "le zone esistono");
  const TOKEN = /<!--[\s\S]*?-->|<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>|<[^>]*>|[^<]+/g;
  const AMMESSI = new Set(["Italiano", "English", "m", "cm", "25 cm", "50 cm", "1 m", "Richiedi musicisti →", "m + ft-in"]);   /* nomi di lingua, unità e il link a Orchestre (non tradotto: strategia § 3) */
  const resto = [];
  for (const zona of [template.slice(a, b), template.slice(c, d), template.slice(e, f)]) {
    for (const tok of zona.match(TOKEN) || []) {
      if (tok[0] !== "<") { const t = tok.replace(MARC, "").replace(/\s+/g, " ").trim(); if (t && /[A-Za-zÀ-ÿ]{2}/.test(t) && !AMMESSI.has(t)) resto.push("T:" + t); continue; }
      if (/^<(!--|script|style)/i.test(tok)) continue;
      for (const m of tok.matchAll(/\s(title|aria-label|placeholder)="([^"]*)"/g)) if (!m[2].includes("⟦") && /[A-Za-zÀ-ÿ]{2}/.test(m[2])) resto.push("A:" + m[2]);
    }
  }
  assert.deepEqual(resto, [], "testi italiani senza marcatore nel telefono: " + resto.slice(0, 5).join(" | "));
});

test("4n. L3.1 le chiavi del telefono, del catalogo e del pannello esistono in italiano e in inglese con gli stessi segnaposto; l'inglese non è l'italiano (salvo i nomi uguali)", () => {
  const en = leggiJson("i18n/en.json");
  const SAME = new Set(["Backline", "Audio", "DMX", "DI", "Menu", "Rigging", "Video", "Yamaha", "Allen & Heath", "DiGiCo · Midas", "Mallets", "Stage box", "Mono", "Stereo", "Account", "App", "Standard", "standard", "Personal mixer", "In-ear (bodypack)", "es. KM184", "Area", "Monitor list", "Channel list", "Palco 12 m", "Etichetta", "Online · ", "Lavalier", "Account"]);
  const chiavi = Object.keys(it).filter((k) => /^(tel|cat|pan|palco)\./.test(k));
  assert.ok(chiavi.length > 300, "ci sono (" + chiavi.length + ")");
  for (const k of chiavi) {
    assert.ok(en[k] != null && en[k] !== "", "manca in inglese: " + k);
    assert.equal(segnaposto(en[k]), segnaposto(it[k]), "segnaposto diversi: " + k);
    if (!SAME.has(it[k])) assert.notEqual(en[k], it[k], "inglese uguale all'italiano: " + k + " «" + it[k] + "»");
  }
});

test("4o. L3.1 il catalogo e il pannello riscrivono i testi al cambio di lingua: catRilingua e panRilingua partono da i18nLinguaCambiata, e ogni voce della mappa chiama uiT con la sua chiave", () => {
  const hook = template.slice(template.indexOf("function i18nLinguaCambiata(){"), template.indexOf("function docEsteroSincronizza()"));
  assert.match(hook, /catRilingua\(\);\s*panRilingua\(\);/);
  assert.match(hook, /renderMobileMenu/); assert.match(hook, /renderMobileList/); assert.match(hook, /setDocState\(window\.__docStateUltimo\)/);
  for (const nome of ["CAT_I18N", "PAN_I18N"]) {
    const i = template.indexOf("var " + nome + "={"), j = template.indexOf("\n};", i);
    const righe = template.slice(i, j).split("\n").slice(1).filter((r) => r.trim());
    assert.ok(righe.length > 50 || nome === "PAN_I18N", nome + " ha le sue voci");
    for (const r of righe) { const m = /function\(\)\{ return uiT\("([A-Za-z0-9_.]+)"\); \}/.exec(r); assert.ok(m && it[m[1]] != null, nome + ": riga senza chiave valida: " + r.slice(0, 60)); }
  }
});

/* ---------- L6 (26/12/2026): la riga «English» si mostra solo con l'app completa: finestre e pannelli scritti nel template ---------- */
test("4p. L6 nessun testo italiano senza marcatore nel markup: visore del link, catalogo, pannelli, finestre e guida (la testata ha il test 4m, l'Esporta ha il suo lotto)", () => {
  const i = (s) => { const n = template.indexOf(s); assert.ok(n > 0, "c'è " + s); return n; };
  const zone = [
    template.slice(i('<div id="viewBar"'), i('<div id="mTop">')),
    template.slice(i('<aside id="catalog"'), i('<div class="modal" id="pdfModal"')),
    template.slice(i('<div class="modal" id="svcOrdModal"'), i("<script data-app>")),
    template.slice(i('<section id="learn"'), template.indexOf("<script", i('<section id="learn"'))),
  ];
  /* nomi propri, sigle, unità e parole che in inglese sono identiche */
  const AMMESSI = new Set(["stageplot.it", "Stage plot", "Channel list", "Channel list (CSV)", "Monitor list", "1 cm", "2 cm", "3 cm", "5 cm", "10 cm", "25 cm", "50 cm", "90 cm", "cm", "X (cm)", "Y (cm)", "HH:MM", "4 mm²", "6 mm²", "10 mm²", "m + ft-in", "48 kHz", "96 kHz", "192 kHz", "100 Mbps", "Gigabit", "Device ID", "Dante Virtual Soundcard", "Intro", "PDF", "Auto", "standard", "Standard", "File", "No", "Personal monitor", "lavalier", "Soundcheck", "Input patch", "Monitor / Output", "+ mix", "Bug", "Idea", "⛶ Screenshot", "Privacy", "Italiano", "English", "Preset", "Tuba", "link", "Email", "WhatsApp", "QR", ".it", "Account", "Allen &amp; Heath Director", "Behringer X32 / Midas M32", "Club", "stage plot", "stage plan", "channel list", "input list"]);
  const TOKEN = /<!--[\s\S]*?-->|<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>|<[^>]*>|[^<]+/g;
  const resto = [];
  for (const z of zone) for (const tok of z.match(TOKEN) || []) {
    if (tok[0] !== "<") { const t = tok.replace(MARC, "").replace(/\s+/g, " ").trim(); if (t && /[A-Za-zÀ-ÿ]{2}/.test(t) && !AMMESSI.has(t)) resto.push("T:" + t); continue; }
    if (/^<(!--|script|style)/i.test(tok)) continue;
    for (const m of tok.matchAll(/\s(title|aria-label|placeholder|alt)="([^"]*)"/g)) if (!m[2].includes("⟦") && /[A-Za-zÀ-ÿ]{2}/.test(m[2]) && !AMMESSI.has(m[2])) resto.push("A:" + m[2]);
  }
  assert.deepEqual(resto, [], "testi italiani senza marcatore: " + resto.slice(0, 5).join(" | "));
});

/* Stessa scritta breve italiana (un comando, un'etichetta) = stesso inglese, salvo i casi dichiarati qui con il perché */
test("4q. L6 la stessa parola italiana di un comando non ha due inglesi diversi, salvo l'elenco dichiarato", () => {
  const en = leggiJson("i18n/en.json");
  const DIVERSI = {
    "Annulla": ["Undo", "Cancel"],                 /* disfare un'azione / chiudere una finestra */
    "Allestimento": ["Staging", "Set-up"],         /* categoria del catalogo / fase degli orari */
    "Luogo": ["Venue", "Place"],                   /* il luogo del concerto / la colonna dei fogli */
    "Scala": ["Scale", "Stair"],                   /* scala del disegno / scala fisica */
    "Scaletta": ["Setlist", "Set list"],           /* i fogli stampati usano «Set list» */
    "Voce": ["Vocals", "Label"],                   /* chi canta / voce di un elenco */
    "e": ["and", " and "],
    "Sigla": ["Short", "Short label"],             /* etichetta a vista / nome accessibile */
    "da chiarire": ["to clarify", "to be confirmed"],
    "Musicista": ["Musician", "Player"],           /* conteggio / nome sul disegno */
    "mix": ["mixes", "mix"],                       /* in italiano singolare e plurale coincidono */
    "riservato": ["reserved", "confidential"],     /* classe di un elemento / riga di un foglio che non va girata */
  };
  const g = new Map();
  for (const [k, v] of Object.entries(it)) {
    if (/_(one|other)$/.test(k) || en[k] == null || v.trim().split(/\s+/).length > 4) continue;
    if (!g.has(v.trim())) g.set(v.trim(), new Set());
    g.get(v.trim()).add(en[k]);
  }
  const fuori = [];
  for (const [v, s] of g) if (s.size > 1 && ![...s].every((x) => (DIVERSI[v] || []).includes(x))) fuori.push(v + " → " + [...s].join(" / "));
  assert.deepEqual(fuori, []);
  /* le finestre si chiudono con «Cancel»: «Undo» resta a chi disfa */
  for (const k of ["guida.annulla", "fin.annulla", "pan.annulla"]) assert.equal(en[k], "Cancel", k);
  assert.ok(!Object.values(en).some((x) => /line-up/i.test(x)), "si scrive «lineup»");
});

/* i testi che l'interfaccia scrive dal codice (src/ui-en.js): in italiano non si tocca niente */
test("4r. L6 uiTr: frasi e schemi in inglese, in italiano tutto passa com'era", () => {
  const src = readFileSync(new URL("../src/ui-en.js", import.meta.url), "utf8");
  const banco = (lang) => new Function("I18N", src + "\nreturn uiTr;")({ lang });
  const en = banco("en"), ita = banco("it");
  const casi = {
    "Lavora su: Palco (mette a fuoco, sfuma gli altri)": "Work on: Stage (focus, dim the others)",
    "Solo: mostra soltanto Musicisti, nascondi il resto del palco": "Solo: show only Musicians, hide the rest of the stage",
    "Blocca le modifiche a Palco": "Lock changes to Stage",
    "Archi 2 · Totale 2": "Strings 2 · Total 2",
    "Violini I ×2 + leggio": "Violins I ×2 + music stand",
    "Acustico, 4 musicisti · palco 16 × 6,5 m": "Acoustic, 4 musicians · stage 16 × 6.5 m",
    "tutto il palco (12 m × 8 m) con le quote": "the whole stage (12 m × 8 m) with dimensions",
    "Pag 1/1 · Palco": "Page 1/1 · Stage",
    "Torna a Esporta": "Back to Export",
    "Colore testo: Giallo scuro": "Text colour: Dark yellow",
    "tratteggiata · la porta il service": "dashed · provided by the sound company",
  };
  for (const [da, a] of Object.entries(casi)) { assert.equal(en(da), a, da); assert.equal(ita(da), da, "italiano: " + da); }
  assert.equal(en("Quartetto Rossi 2027"), "Quartetto Rossi 2027", "un nome scritto dall'utente resta com'è");
  assert.equal(en("Viola"), "Viola", "lo strumento non è il colore");
  assert.equal(en("Colore testo: Viola"), "Text colour: Purple");
  /* si traduce solo nelle zone elencate: chi mostra nomi dell'utente non ci sta */
  const zone = src.match(/var UI_SI=\[([\s\S]*?)\]\.join/)[1];
  for (const z of ['"#mListBody"', '"#outRows"', '"#monRows"', '"#schedaModal"', '"#scalettaList"', '"body"']) assert.ok(!zone.includes(z), "zona con testo dell'utente: " + z);
});

/* la riga «English» / «Italiano» (L6): tre posti, nascosta di partenza, mai un cambio di lingua senza un tocco */
test("4s. L6 la riga della lingua: nei tre posti, nascosta di partenza, solo su tocco", () => {
  const h = readFileSync(new URL("../index.template.html", import.meta.url), "utf8");
  for (const id of ["ssLingua", "mLinguaRow", "fileLingua"]) assert.match(h, new RegExp('<button[^>]*id="' + id + '"[^>]*hidden'), id);
  const vedi = (lang, nav) => { const src = h.slice(h.indexOf("function browserItaliano()"), h.indexOf("function cambiaLinguaApp()"));
    const e = { hidden: true, textContent: "", setAttribute() {}, querySelector: () => null, closest: () => null };
    new Function("I18N", "navigator", "document", src + "\nrigaLinguaAggiorna();")({ lang }, { languages: [nav] }, { querySelectorAll: () => [e] });
    return e.hidden ? "" : e.textContent; };
  assert.equal(vedi("it", "en-US"), "English");
  assert.equal(vedi("it", "de-DE"), "English");
  assert.equal(vedi("it", "it-IT"), "", "chi ha il browser in italiano non vede differenze");
  assert.equal(vedi("en", "it-IT"), "Italiano");
  assert.equal((h.match(/cambiaLinguaApp\(\)/g) || []).length, 3, "la definizione, il tocco e la voce del menu File: nessun cambio automatico");
});
