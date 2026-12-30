#!/usr/bin/env node
/* Icone, colore del browser e anteprime nella <head> di TUTTE le pagine, uguali e con la stessa versione.
 *
 *   node scripts/testata-sito.mjs           allinea le pagine
 *   node scripts/testata-sito.mjs --check   esce con errore se una pagina è rimasta indietro (gira nei test)
 *
 * PERCHÉ LE VERSIONI. I telefoni e le chat tengono l'icona e l'anteprima per URL: con lo stesso indirizzo chi ha già visto il
 * sito continua a vedere quelle vecchie, anche per mesi. Si alza il numero qui (ICONE quando cambiano le icone, ANTEPRIMA quando
 * si rifà preview.png, BIGLIETTI per biglietteria/anteprima.png) e si rilancia: mai a mano su 70 pagine.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
export const ICONE = 5, ANTEPRIMA = 6, BIGLIETTI = 2, COLORE = "#17233d";

export function allinea(html) {
  return html
    .replace(/(<meta name="theme-color" content=")#\w+(")/g, `$1${COLORE}$2`)
    .replace(/(<link rel="icon" href="\/favicon\.(?:svg|ico))(?:\?v=\d+)?(")/g, `$1?v=${ICONE}$2`)
    /* iPhone e iPad non leggono un SVG come icona della schermata Home: ci vuole il PNG da 180 */
    .replace(/(<link rel="apple-touch-icon" href=")\/(?:favicon\.svg|apple-touch-icon\.png)(?:\?v=\d+)?(")/g, `$1/apple-touch-icon.png?v=${ICONE}$2`)
    .replace(/(https:\/\/stageplot\.it\/preview\.png)(?:\?v=\d+)?/g, `$1?v=${ANTEPRIMA}`)
    .replace(/(https:\/\/stageplot\.it\/biglietteria\/anteprima\.png)(?:\?v=\d+)?/g, `$1?v=${BIGLIETTI}`);
}
/* app/index.html la scrive build.mjs da index.template.html */
export const file = () => execFileSync("git", ["ls-files", "*.html", "ops/genera-catalogo-mic.mjs"], { cwd: root }).toString().trim().split("\n")
  .filter((f) => f !== "app/index.html" && !/^(vendor|docs|test)\//.test(f));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes("--check"), fuori = [];
  for (const f of file()) {
    const p = join(root, f), ora = readFileSync(p, "utf8"), voluto = allinea(ora);
    if (ora === voluto) continue;
    fuori.push(f);
    if (!check) writeFileSync(p, voluto);
  }
  if (check && fuori.length) { console.error("Testate da allineare (node scripts/testata-sito.mjs):\n  " + fuori.join("\n  ")); process.exit(1); }
  console.log(check ? "Testate allineate." : `Allineate ${fuori.length} pagine.`);
}
