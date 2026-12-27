/* sic_10 B12: la lista dei campi AMMESSI del link vivo (`mcp_link_vivo_pulisci`, ultima migrazione che la definisce) deve coincidere con le chiavi
   di primo livello dello stato che l'app conosce: quelle dello stato iniziale, quelle lette come `state.<chiave>` in `index.template.html` e `src/*.js`,
   e `CAMPI_DOCUMENTO`, MENO le cinque che il link non porta mai. Una chiave nuova aggiunta all'app senza decidere qui (ammessa o esclusa) fa diventare rosso il test:
   chi la aggiunge la mette nella lista della funzione (con una migrazione) oppure, se è privata, nelle ESCLUSE di questo file. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const ESCLUSE = ["contacts", "techContact", "pdfHeader", "orari", "scaletta"];   // mai nel link VIVO; nel link ?view= orari e scaletta sono voluti, contatti solo col consenso

function chiaviApp() {
  const t = readFileSync(join(root, "index.template.html"), "utf8");
  const src = readdirSync(join(root, "src")).filter((f) => f.endsWith(".js")).map((f) => readFileSync(join(root, "src", f), "utf8")).join("\n");
  const K = new Set([...(t + "\n" + src).matchAll(/\bstate\.([A-Za-z_][A-Za-z0-9_]*)/g)].map((m) => m[1]));
  const campi = t.match(/var CAMPI_DOCUMENTO=\[([^\]]*)\]/);
  assert.ok(campi, "CAMPI_DOCUMENTO trovato");
  for (const m of campi[1].matchAll(/"([^"]+)"/g)) K.add(m[1]);
  const i = t.indexOf("var state = {"), j = t.indexOf("dv:1, ordineAuto:true };", i);
  assert.ok(i > 0 && j > i, "stato iniziale trovato");
  let d = 0;
  for (const m of t.slice(i + 13, j).matchAll(/([{}\[\]])|(?:^|[,\s{])([A-Za-z_][A-Za-z0-9_]*)\s*:/g)) {
    if (m[1]) d += "{[".includes(m[1]) ? 1 : -1; else if (d === 0) K.add(m[2]);
  }
  K.add("dv"); K.add("ordineAuto");
  return K;
}
function listaAmmessi() {
  const dir = join(root, "supabase/migrations");
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  let ultima = null;
  for (const f of files) if (/create or replace function public\.mcp_link_vivo_pulisci/i.test(readFileSync(join(dir, f), "utf8"))) ultima = f;
  assert.ok(ultima, "una migrazione definisce mcp_link_vivo_pulisci");
  const m = readFileSync(join(dir, ultima), "utf8").match(/v_ammessi text\[\] := array\[([\s\S]*?)\];/);
  assert.ok(m, "l'ultima definizione (" + ultima + ") ha la lista v_ammessi");
  return new Set([...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]));
}

test("link vivo: i campi ammessi = le chiavi dello stato dell'app meno le cinque escluse", () => {
  const K = chiaviApp(), A = listaAmmessi();
  const mancanti = [...K].filter((k) => !A.has(k) && !ESCLUSE.includes(k));
  const inPiu = [...A].filter((k) => !K.has(k));
  assert.deepEqual(mancanti, [], "chiavi dell'app né ammesse né escluse: aggiungerle alla lista di mcp_link_vivo_pulisci (migrazione) o alle ESCLUSE");
  assert.deepEqual(inPiu, [], "chiavi ammesse che l'app non usa più: toglierle dalla lista");
  for (const k of ESCLUSE) { assert.ok(!A.has(k), k + " non dev'essere ammessa"); assert.ok(K.has(k), k + " è ancora una chiave dell'app (se non lo è, toglierla dalle ESCLUSE)"); }
});
