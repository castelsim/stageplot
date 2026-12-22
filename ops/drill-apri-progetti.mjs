/* Drill di ripristino — apre i progetti ripristinati con i MOTORI VERI dell'app (app.js in sandbox node).
 *
 * Uso:  node ops/drill-apri-progetti.mjs <cartella-con-i-json>
 *   La cartella contiene un file NNN.json per progetto (il contenuto di stageplot_projects.data), estratto
 *   dal database EFFIMERO del drill. I dati sono di produzione: la cartella sta fuori dal repo
 *   (es. nella tmp del job) e va cancellata a fine drill. Lo script stampa SOLO conteggi, mai contenuti.
 *
 * Per ogni progetto: loadDoc → in ogni scena cabResult / elecResult / patchList / monitorList / auditEngine
 * (gli stessi motori che alimentano PDF e liste) → docToJSON riletto. Esito: aperti / con errore / vuoti.
 * Exit 1 se almeno un progetto non si apre.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { loadApp } from "../test/sandbox.mjs";

const dir = process.argv[2];
if (!dir) { console.error("uso: node ops/drill-apri-progetti.mjs <cartella-json>"); process.exit(2); }
const A = loadApp();
const files = readdirSync(dir).filter((f) => /\.json$/.test(f)).sort();
let ok = 0, ko = 0, senzaElementi = 0, scene = 0, elementi = 0, canali = 0;
const errori = new Map();
for (const f of files) {
  try {
    const doc = JSON.parse(readFileSync(join(dir, f), "utf8"));
    A.loadDoc(doc);
    let el = 0;
    for (const v of A.VARIANTS.slice()) {
      A.switchVariant(v.id); scene++;
      A.cabResult(true); A.elecResult(true); A.monitorList();
      canali += A.patchList().rows.length;
      A.auditEngine();
      el += (A.state.items || []).length;
    }
    elementi += el; if (!el) senzaElementi++;
    JSON.parse(A.docToJSON());   /* il file salvato è JSON valido */
    ok++;
  } catch (e) {
    ko++; const k = String(e && e.message || e).slice(0, 90); errori.set(k, (errori.get(k) || 0) + 1);
  }
}
console.log(`progetti ${files.length} · aperti ${ok} · con errore ${ko} · senza elementi ${senzaElementi} · scene ${scene} · elementi ${elementi} · righe canale ${canali}`);
for (const [k, n] of errori) console.log(`  errore ×${n}: ${k}`);
process.exit(ko ? 1 : 0);
