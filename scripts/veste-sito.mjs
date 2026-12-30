#!/usr/bin/env node
/* Veste «Tavola» sul sito (tutto tranne l'editor, che ha la sua in src/veste-tavola.css).
 *
 * Le pagine non si ritoccano una per una: i sorgenti stanno in src/veste-sito/, questo script li accoda, fra due marcatori,
 * ai fogli di stile e agli <style> che le pagine hanno già. Il blocco viene DOPO le regole di oggi, quindi a parità vince.
 * Il testo delle pagine non viene mai toccato: solo stili e, nella testa, colore del browser e icone (vedi ICONE).
 *
 *   node scripts/veste-sito.mjs            mette (o aggiorna) la veste, se l'interruttore ACCESA è true
 *   node scripts/veste-sito.mjs --check    esce con errore se una pagina non è allineata ai sorgenti
 *   node scripts/veste-sito.mjs --spegni   ACCESA = false qui sotto e via i blocchi: gli stili tornano uguali a prima, e i test restano verdi
 *   node scripts/veste-sito.mjs --accendi  il contrario
 *
 * Conflitto con main dentro una pagina o un CSS: si tiene la parte di main e si rilancia lo script.
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/* L'interruttore: lo scrivono --spegni e --accendi, lo leggono i test. Spenta non vuol dire «non allineata». */
export const ACCESA = true;

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const INIZIO = "/* TAVOLA: blocco generato da scripts/veste-sito.mjs, sorgenti in src/veste-sito/ */";
const FINE = "/* fine TAVOLA */";

/* Ogni sorgente dice in testa quali file veste: «bersagli: a.css b/index.html»; «(senza base)» se si carica insieme a un foglio
   che ha già carattere e colori comuni. Una superficie nuova = un file nuovo, qui non si tocca niente. */
const dir = join(root, "src/veste-sito");
export function bersagli() {
  const out = {};
  for (const n of readdirSync(dir).filter((f) => f.endsWith(".css") && f[0] !== "_").sort()) {
    const css = readFileSync(join(dir, n), "utf8"), m = css.match(/^\/\* bersagli: ([^*]+?)( \(senza base\))? \*\//);
    if (!m) throw new Error("src/veste-sito/" + n + ": manca la riga «bersagli»");
    for (const file of m[1].trim().split(/\s+/)) out[file] = (m[2] ? "" : stringi(readFileSync(join(dir, "_base.css"), "utf8")) + "\n") + stringi(css);
  }
  return out;
}
export function stringi(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s*\n\s*/g, "").replace(/\}(?=[^}])/g, "}\n").trim();
}
const RE = /\n?\/\* TAVOLA: blocco generato[\s\S]*?\/\* fine TAVOLA \*\/\n?/g;
export const spoglia = (testo) => testo.replace(RE, "");
export function vesti(file, testo, css) {
  const nudo = spoglia(testo), b = INIZIO + "\n" + css + "\n" + FINE;
  if (file.endsWith(".css")) return nudo + "\n" + b + "\n";
  const i = nudo.lastIndexOf("</style>");
  if (i < 0) throw new Error(file + ": non ha uno <style>");
  return nudo.slice(0, i) + "\n" + b + "\n" + nudo.slice(i);
}
/* il file come deve essere adesso, secondo l'interruttore */
export const atteso = (file, testo, css, accesa = ACCESA) => accesa ? vesti(file, testo, css) : spoglia(testo);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes("--check"), accesa = process.argv.includes("--spegni") ? false : process.argv.includes("--accendi") ? true : ACCESA;
  if (accesa !== ACCESA && !check) {
    const io = fileURLToPath(import.meta.url);
    writeFileSync(io, readFileSync(io, "utf8").replace(/^export const ACCESA = \w+;$/m, "export const ACCESA = " + accesa + ";"));
  }
  const fuori = [];
  for (const [file, css] of Object.entries(bersagli())) {
    const p = join(root, file), ora = readFileSync(p, "utf8"), voluto = atteso(file, ora, css, accesa);
    if (ora === voluto) continue;
    fuori.push(file);
    if (!check) writeFileSync(p, voluto);
  }
  if (check && fuori.length) { console.error("Non allineati alla veste (node scripts/veste-sito.mjs):\n  " + fuori.join("\n  ")); process.exit(1); }
  console.log(check ? "Veste del sito allineata." : (accesa ? "Messa in " : "Tolta da ") + fuori.length + " file.");
}
