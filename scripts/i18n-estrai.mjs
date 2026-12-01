/* Estrae i testi dell'HTML del template in chiavi di i18n/it.json (lotto I18N L2, 30/11/2026; da riusare in L3).
 *
 * Uso:  node scripts/i18n-estrai.mjs --righe 118-224 --prefisso barra            (prova: stampa cosa farebbe)
 *       node scripts/i18n-estrai.mjs --righe 118-224 --prefisso barra --scrivi   (riscrive index.template.html e i18n/it.json)
 *       opzioni: --salta "testo esatto" (ripetibile)
 *
 * Estrae solo ciò che si può riportare IDENTICO byte per byte dal build: testo che è il primo testo del suo elemento,
 * su una riga, senza entità (tranne &amp; &lt; &gt;), e gli attributi title / aria-label / placeholder / alt.
 * Il resto lo elenca come «saltato» con il motivo: si tratta a mano (testi misti, frasi con tag dentro: L3). */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { radice, leggiJson, TOKEN_HTML, MARC, escTesto, escAttr, decTesto, decAttr } from "./i18n-build.mjs";

const arg = (n) => { const i = process.argv.indexOf(n); return i < 0 ? null : process.argv[i + 1]; };
const tutti = (n) => process.argv.flatMap((x, i) => (x === n ? [process.argv[i + 1]] : []));
const righe = (arg("--righe") || "").split("-").map(Number);
const prefisso = arg("--prefisso");
if (righe.length !== 2 || !prefisso) { console.error("serve --righe a-b e --prefisso nome"); process.exit(1); }
const salta = new Set(tutti("--salta"));
const scrivi = process.argv.includes("--scrivi");

const file = join(radice, "index.template.html");
const html = readFileSync(file, "utf8");
const toks = html.match(TOKEN_HTML);
if (toks.join("") !== html) throw new Error("il tokenizzatore non ricopre tutto il file");
const it = leggiJson("i18n/it.json");
/* lo stesso testo in aree diverse ha chiavi diverse (es. «Annulla» = Undo nella barra, Cancel nella finestra): un traduttore deve poterle distinguere */
const perTesto = new Map(Object.entries(it).filter(([k]) => k.startsWith(prefisso + ".")).map(([k, v]) => [v, k]));

/* offset di inizio e fine delle righe richieste */
let off = 0, a = null, b = null;
const ls = html.split("\n");
for (let i = 0; i < ls.length; i++) { if (i + 1 === righe[0]) a = off; off += ls[i].length + 1; if (i + 1 === righe[1]) { b = off; break; } }
if (a == null) throw new Error("righe fuori dal file");
if (b == null) b = html.length;

const slug = (s) => {
  const w = s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
  let out = ""; for (const x of w.slice(0, 4)) { const c = out ? x[0].toUpperCase() + x.slice(1) : x; if ((out + c).length > 34) break; out += c; }
  return out || "testo";
};
const nuove = {};
const chiaveDi = (testo) => {
  if (perTesto.has(testo)) return perTesto.get(testo);
  let k = prefisso + "." + slug(testo), n = 2;
  while (it[k] != null || nuove[k] != null) k = prefisso + "." + slug(testo) + n++;
  nuove[k] = testo; perTesto.set(testo, k); return k;
};

const pila = []; const out = toks.slice(); const saltati = []; let est = 0, pos = 0;
for (let i = 0; i < toks.length; i++) {
  const tok = toks[i], ini = pos; pos += tok.length;
  const dentro = ini >= a && ini < b;
  if (tok[0] !== "<") {
    if (/\S/.test(tok)) {
      const padre = pila[pila.length - 1];
      if (dentro && padre && !tok.includes("⟦")) {
        const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(tok); const grezzo = m[2];
        const motivo = !/[A-Za-zÀ-ÿ]{2}/.test(grezzo) ? "senza lettere" : padre.sawText ? "non è il primo testo dell'elemento" :
          /\n/.test(grezzo) ? "su più righe" : /&(?!amp;|lt;|gt;)[a-z#0-9]+;/i.test(grezzo) ? "ha un'entità" :
          salta.has(grezzo) ? "escluso a mano" : null;
        if (motivo) saltati.push([motivo, grezzo]);
        else {
          const dec = decTesto(grezzo);
          if (escTesto(dec) !== grezzo) saltati.push(["non reversibile", grezzo]);
          else { out[i] = m[1] + "⟦" + chiaveDi(dec) + "⟧" + m[3]; est++; }
        }
      }
      if (padre) padre.sawText = true;
    }
    continue;
  }
  if (/^<(!--|script|style)/i.test(tok) || tok[1] === "!") continue;
  if (tok[1] === "/") { const nome = (/^<\/([a-zA-Z][^\s>]*)/.exec(tok) || [])[1]; if (nome) for (let j = pila.length - 1; j >= 0; j--) if (pila[j].name === nome.toLowerCase()) { pila.length = j; break; } continue; }
  const nome = (/^<([a-zA-Z][^\s>\/]*)/.exec(tok) || [])[1]; if (!nome) continue;
  if (dentro) {
    out[i] = tok.replace(/\s(title|aria-label|placeholder|alt)="([^"]*)"/g, (all, at, val) => {
      if (val.includes("⟦")) return all;
      if (!/[A-Za-zÀ-ÿ]{2}/.test(val)) return all;
      if (salta.has(val)) { saltati.push(["escluso a mano", val]); return all; }
      if (/\n/.test(val)) { saltati.push(["su più righe", val.slice(0, 60)]); return all; }
      if (/&(?!amp;|quot;|lt;)[a-z#0-9]+;/i.test(val)) { saltati.push(["ha un'entità", val]); return all; }
      const dec = decAttr(val); if (escAttr(dec) !== val) { saltati.push(["non reversibile", val]); return all; }
      est++; return " " + at + "=\"⟦" + chiaveDi(dec) + "⟧\"";
    });
  }
  const VOID = /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/i;
  if (!VOID.test(nome) && !/\/>$/.test(tok)) pila.push({ name: nome.toLowerCase(), sawText: false });
}
console.log("estratte " + est + " occorrenze, " + Object.keys(nuove).length + " chiavi nuove, " + saltati.length + " saltate");
for (const [m, s] of saltati) console.log("  salto (" + m + "): " + s.slice(0, 90));
if (!scrivi) { for (const [k, v] of Object.entries(nuove)) console.log("  " + k + " = " + v.slice(0, 80)); process.exit(0); }
writeFileSync(file, out.join(""));
writeFileSync(join(radice, "i18n/it.json"), JSON.stringify({ ...it, ...nuove }, null, 2) + "\n");
console.log("scritto: index.template.html e i18n/it.json");
