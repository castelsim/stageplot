/* Libreria dei testi dell'interfaccia (lotto I18N L2, 30/11/2026). Usata da build.mjs e da test/i18n.test.mjs.
 *
 * - applicaMarcatori(): nel template HTML ogni ⟦chiave⟧ diventa il testo italiano di i18n/it.json e l'elemento
 *   riceve data-t / data-t-title / data-t-aria-label / data-t-placeholder / data-t-alt (a runtime servono per
 *   le altre lingue; in italiano non fanno niente).
 * - chiaviJs(): le chiavi usate da JS (uiT("…") / docT("…")): solo queste finiscono dentro app.js.
 * - contaSciolte(): quante stringhe italiane «a mano» restano nel codice (il cricchetto può solo scendere).
 *
 * Uso da riga di comando:  node scripts/i18n-build.mjs --scrivi-cricchetto   (riscrive i18n/cricchetto.json con i numeri di oggi)
 *                          node scripts/i18n-build.mjs --conta               (stampa i numeri senza scrivere)
 */
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

export const radice = join(dirname(fileURLToPath(import.meta.url)), "..");
export const leggiJson = (rel) => JSON.parse(readFileSync(join(radice, rel), "utf8"));

/* ---------- HTML ---------- */
const ATTR = ["title", "aria-label", "placeholder", "alt"];
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const ATT_Q = "(?:[^>\"']|\"[^\"]*\"|'[^']*')*";
export const TOKEN_HTML = new RegExp(
  "<!--[\\s\\S]*?-->" +
  "|<script\\b" + ATT_Q + ">[\\s\\S]*?<\\/script>" +
  "|<style\\b" + ATT_Q + ">[\\s\\S]*?<\\/style>" +
  "|<\\/?[a-zA-Z][^\\s>\\/]*" + ATT_Q + ">" +
  "|<[^>]*>|[^<]+|<", "g");
export const MARC = /⟦([A-Za-z0-9_.]+)⟧/g;

export const escTesto = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const escAttr = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
export const decTesto = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
export const decAttr = (s) => s.replace(/&lt;/g, "<").replace(/&quot;/g, "\"").replace(/&amp;/g, "&");

/* Sostituisce i marcatori con l'italiano e annota gli elementi. Errori chiari: una chiave mancante in it.json, due
   marcatori nello stesso testo, un marcatore che non è il primo testo del suo elemento (va avvolto in uno <span>). */
export function applicaMarcatori(html, it) {
  const toks = html.match(TOKEN_HTML) || [];
  const out = toks.slice();
  const pila = [];
  const usate = new Set();
  const manca = (k) => { throw new Error("i18n: la chiave «" + k + "» non è in i18n/it.json"); };
  for (let i = 0; i < toks.length; i++) {
    const tok = toks[i];
    if (tok[0] !== "<") {                                           /* testo */
      const m = [...tok.matchAll(MARC)];
      if (m.length > 1) throw new Error("i18n: due marcatori nello stesso testo: " + tok.trim().slice(0, 80));
      const nonVuoto = /\S/.test(tok);
      if (m.length === 1) {
        const k = m[0][1];
        if (tok.replace(MARC, "").trim() !== "") throw new Error("i18n: il marcatore ⟦" + k + "⟧ deve essere tutto il testo del nodo (il resto va nella frase di it.json)");
        const padre = pila[pila.length - 1];
        if (!padre) throw new Error("i18n: il marcatore ⟦" + k + "⟧ non sta dentro un elemento");
        if (padre.sawText) throw new Error("i18n: ⟦" + k + "⟧ non è il primo testo del suo elemento <" + padre.name + ">: avvolgilo in uno <span>");
        if (padre.haKey) throw new Error("i18n: <" + padre.name + "> ha già un marcatore di testo");
        if (it[k] == null) manca(k);
        out[i] = tok.replace(MARC, () => escTesto(it[k]));
        out[padre.idx] = out[padre.idx].replace(/(\s*\/?>)$/, ' data-t="' + k + '"$1');
        padre.haKey = true; padre.sawText = true; usate.add(k);
      } else if (nonVuoto) {
        const padre = pila[pila.length - 1]; if (padre) padre.sawText = true;
      }
      continue;
    }
    if (/^<(!--|script|style)/i.test(tok) || tok[1] === "!") continue;   /* commenti, script, stile, doctype */
    if (tok[1] === "/") {                                              /* chiusura */
      const nome = (/^<\/([a-zA-Z][^\s>]*)/.exec(tok) || [])[1];
      if (nome) { for (let j = pila.length - 1; j >= 0; j--) { if (pila[j].name === nome.toLowerCase()) { pila.length = j; break; } } }
      continue;
    }
    const nome = (/^<([a-zA-Z][^\s>\/]*)/.exec(tok) || [])[1];         /* apertura */
    if (!nome) continue;
    let t2 = tok;
    t2 = t2.replace(new RegExp("\\s(" + ATTR.join("|") + ")=\"⟦([A-Za-z0-9_.]+)⟧\"", "g"), (_, a, k) => {
      if (it[k] == null) manca(k);
      usate.add(k);
      return " " + a + "=\"" + escAttr(it[k]) + "\" data-t-" + a + "=\"" + k + "\"";
    });
    if (t2 !== tok) out[i] = t2;
    if (/⟦/.test(t2)) throw new Error("i18n: marcatore in un posto non previsto: " + t2.slice(0, 100));
    if (!VOID.has(nome.toLowerCase()) && !/\/>$/.test(tok)) pila.push({ name: nome.toLowerCase(), idx: i, sawText: false, haKey: false });
  }
  return { html: out.join(""), usate };
}

/* ---------- JS ---------- */
/* chiavi scritte per intero: uiT("a.b") / docT("a.b") (la convenzione è il doppio apice, ma si accetta anche il singolo) */
export function chiaviJs(testi) {
  const k = new Set();
  for (const s of testi) for (const m of s.matchAll(/\b(?:uiT|docT)\(\s*(["'])([A-Za-z0-9_.]+)\1/g)) k.add(m[2]);
  return k;
}
export const baseChiave = (k) => k.replace(/_(zero|one|two|few|many|other)$/, "");
/* il sottoinsieme di it.json che finisce dentro app.js: le chiavi usate da JS con le loro varianti di plurale */
export function sottoinsiemeJs(it, usate) {
  const out = {};
  for (const k of Object.keys(it).sort()) { if (usate.has(k) || usate.has(baseChiave(k))) out[k] = it[k]; }
  return out;
}
/* il JSON da mettere dentro uno <script>/file JS: niente "<" nudo */
export const jsonSicuro = (o) => JSON.stringify(o).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

/* gli <script data-app> del template (e basta: il resto è HTML) */
export function scriptApp(template) {
  const r = []; template.replace(/<script data-app>([\s\S]*?)<\/script>/g, (_, c) => { r.push(c); return ""; }); return r;
}

/* ---------- cricchetto: stringhe italiane ancora «a mano» ---------- */
const haLettere = (s) => /[A-Za-zÀ-ÿ]{2}/.test(s);
export function sciolteHtml(template) {
  const toks = template.match(TOKEN_HTML) || [];
  const set = new Set();
  for (const tok of toks) {
    if (tok[0] !== "<") { const s = tok.replace(MARC, "").replace(/\s+/g, " ").trim(); if (s && haLettere(s)) set.add("T:" + s); continue; }
    if (/^<(!--|script|style)/i.test(tok) || tok[1] === "!" || tok[1] === "/") continue;
    for (const a of tok.matchAll(new RegExp("\\s(" + ATTR.join("|") + ")=\"([^\"]*)\"", "g"))) {
      if (a[2].includes("⟦")) continue;
      const s = a[2].replace(/\s+/g, " ").trim(); if (s && haLettere(s)) set.add("A:" + s);
    }
  }
  return set.size;
}
/* tutte le stringhe «per l'utente» di un sorgente JS: tokenizzatore minimo (commenti, apici, backtick, regex) */
export function stringheJs(src) {
  const out = [];
  let i = 0, ultimo = "";                                    /* ultimo carattere significativo (per capire se «/» apre una regex) */
  const n = src.length;
  while (i < n) {
    const c = src[i], d = src[i + 1];
    if (c === "/" && d === "/") { while (i < n && src[i] !== "\n") i++; continue; }
    if (c === "/" && d === "*") { const j = src.indexOf("*/", i + 2); i = j < 0 ? n : j + 2; continue; }
    if (c === "\"" || c === "'") {
      let j = i + 1, s = "";
      while (j < n && src[j] !== c && src[j] !== "\n") { if (src[j] === "\\") { s += src[j + 1] || ""; j += 2; } else { s += src[j]; j++; } }
      out.push(s); i = j + 1; ultimo = "\""; continue;
    }
    if (c === "`") {
      let j = i + 1, s = "", prof = 0;
      while (j < n) {
        if (src[j] === "\\") { s += src[j + 1] || ""; j += 2; continue; }
        if (prof === 0 && src[j] === "`") break;
        if (src[j] === "$" && src[j + 1] === "{") { prof++; j += 2; s += " "; continue; }
        if (prof > 0 && src[j] === "{") prof++;
        else if (prof > 0 && src[j] === "}") { prof--; j++; continue; }
        if (prof === 0) s += src[j];
        j++;
      }
      out.push(s); i = j + 1; ultimo = "\""; continue;
    }
    if (c === "/" && (ultimo === "" || /[(,=:\[!&|?{};+\-*%<>~^]/.test(ultimo))) {          /* regex */
      let j = i + 1, cls = false;
      while (j < n && src[j] !== "\n") { if (src[j] === "\\") { j += 2; continue; } if (src[j] === "[") cls = true; else if (src[j] === "]") cls = false; else if (src[j] === "/" && !cls) break; j++; }
      i = j + 1; ultimo = ")"; continue;
    }
    if (!/\s/.test(c)) ultimo = c;
    i++;
  }
  return out;
}
export function eTestoUtente(raw) {
  const s = raw.replace(/<[^>]*>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").replace(/\$\{[^}]*\}/g, " ").replace(/\s+/g, " ").trim();
  if (s.length < 3 || !haLettere(s)) return false;
  if (/^(https?:|mailto:|data:|\/[\w\-./]*$|#[\w-]+$|\.[\w-]+$)/.test(s)) return false;
  if (/^[\w$.-]+$/.test(s) && !/[àèéìòù]/i.test(s) && !/^[A-ZÀ-Ý][a-zà-ÿ]{3,}$/.test(s)) return false;     /* identificatori */
  if (/^[#.\[]?[\w-]+([.#:\[][\w\-="'\]]+)+$/.test(s)) return false;                                      /* selettori */
  if (/[{};]/.test(s) && /:\s*[\w#-]/.test(s) && !/\s[a-zà-ÿ]{3,}\s[a-zà-ÿ]{3,}\s/.test(s)) return false; /* CSS */
  if (/^[MLHVCSQTAZmlhvcsqtaz0-9\s.,\-]+$/.test(s)) return false;                                         /* path SVG */
  if (/^(rgba?|hsla?|var|translate|rotate|scale|matrix|calc|url)\(/.test(s)) return false;
  if (/^[a-z]+\/[\w.+-]+$/.test(s)) return false;                                                         /* mime */
  /* sembra una frase o una parola da interfaccia: accento, due parole, o Parola maiuscola */
  return /[àèéìòù]/i.test(s) || /[A-Za-zÀ-ÿ]{2,}\s+[A-Za-zÀ-ÿ]{2,}/.test(s) || /^[A-ZÀ-Ý][a-zà-ÿ]{3,}[.…:]?$/.test(s);
}
/* moduli di sola banca dati (nomi di marca, dizionari, icone): non sono interfaccia da estrarre in L2 */
export const SRC_ESCLUSI = ["src/i18n.js", "src/catalogo-pro.js", "src/icone-approvate.js", "src/icone-piedi.js", "src/pianta-posti.js", "src/documento-estero.js", "src/documento-estero-en.js"];
export function contaSciolte() {
  const template = readFileSync(join(radice, "index.template.html"), "utf8");
  const html = sciolteHtml(template);
  const sorgenti = scriptApp(template).slice();
  for (const f of readdirSync(join(radice, "src"))) { const rel = "src/" + f; if (f.endsWith(".js") && !SRC_ESCLUSI.includes(rel)) sorgenti.push(readFileSync(join(radice, rel), "utf8")); }
  const js = new Set();
  /* le tabelle di ricerca «italiano → chiave» (CAT_I18N, PAN_I18N, L3.1): la chiave in italiano è il punto di partenza di una traduzione, non testo scritto a mano */
  const TABELLA = /(["'])(?:(?!\1)[^\\\n]|\\.)*\1(?=:function\(\)\{ return uiT\()/g;
  for (const s of sorgenti) for (const x of stringheJs(s.replace(TABELLA, '""'))) if (eTestoUtente(x)) js.add(x);
  return { html, js: js.size };
}

/* Il cricchetto: i numeri di oggi contro quelli salvati in i18n/cricchetto.json. Salgono = testo italiano nuovo fuori dal catalogo
   (errore, ma solo se `blocca` è true); scendono = si può abbassare il numero salvato (node scripts/i18n-build.mjs --scrivi-cricchetto). */
export function cricchettoEsito(attuale, salvato) {
  const sale = [], scende = [];
  for (const k of ["html", "js"]) { if (attuale[k] > salvato[k]) sale.push(k + " " + salvato[k] + " → " + attuale[k]); else if (attuale[k] < salvato[k]) scende.push(k + " " + salvato[k] + " → " + attuale[k]); }
  return { sale, scende, bloccato: sale.length > 0 && salvato.blocca === true };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const c = contaSciolte();
  if (process.argv.includes("--scrivi-cricchetto")) {
    const cur = leggiJson("i18n/cricchetto.json");
    cur.html = c.html; cur.js = c.js;
    writeFileSync(join(radice, "i18n/cricchetto.json"), JSON.stringify(cur, null, 2) + "\n");
    console.log("cricchetto scritto:", c);
  } else console.log(c);
}
