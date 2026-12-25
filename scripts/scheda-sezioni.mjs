/* Le sezioni della scheda evento: `supabase/functions/_shared/scheda-sezioni.json`.
   GENERATO da `node build.mjs` leggendo `src/scheda-sezioni.js` (la fonte unica: elenco, nomi, colonne, maschera dei telefoni).
   `node build.mjs --check` fallisce finché il JSON non è allineato (stessa idea di `mcp-tipi.json`). */
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

export const FILE_SEZIONI_SCHEDA = "supabase/functions/_shared/scheda-sezioni.json";
const radice = join(dirname(fileURLToPath(import.meta.url)), "..");

export function generaSezioniScheda() {
  const ctx = {}; vm.createContext(ctx);
  vm.runInContext(readFileSync(join(radice, "src/scheda-sezioni.js"), "utf8"), ctx);
  const def = ctx.SCHEDA_DEF;
  if (!def || !Array.isArray(def.sezioni) || !def.maschera) throw new Error("src/scheda-sezioni.js: SCHEDA_DEF mancante o incompleto");
  return JSON.stringify(JSON.parse(JSON.stringify(def)), null, 2) + "\n";   // il giro per JSON toglie ciò che non è JSON puro
}
