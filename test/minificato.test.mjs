/* StagePlot — prova dell'app MINIFICATA (L7.4, 23/12/2026).
 *
 * Perché: in deploy `app.js` è minificato con esbuild (solo spazi e commenti, nomi intatti: scripts/minifica-app.sh); il file del repo resta
 * leggibile perché i test ne leggono il testo. Il codice servito è quindi DIVERSO da quello provato dagli altri test. Qui si prova proprio il
 * file che verrà servito, col sandbox di test/sandbox.mjs (stesso codice vero dell'app, DOM finto):
 *   1. si avvia (arriva all'ultima riga, `window.__appPronta=true`, come richiede l'avviso «browser vecchi»);
 *   2. espone gli STESSI nomi globali dell'app in chiaro (gli onclick dell'HTML e window.* dipendono da quelli): nessun nome rinominato;
 *   3. dà gli STESSI risultati: su 4 stage plot di prova (test/fixtures, nessun dato vero) lista canali, monitor, radio, avvisi, cavi, corrente e il
 *      documento salvato escono identici byte per byte dall'app in chiaro e da quella minificata.
 *
 * Uso:  node test/minificato.test.mjs <percorso di app.js minificato>        (o STAGEPLOT_APPJS_MIN=<percorso>)
 *       senza percorso il test lo DICE ed esce 0 (in locale non c'è il file minificato); in CI e nel deploy il percorso c'è sempre.
 */
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { loadApp, root } from "./sandbox.mjs";

const percorso = process.argv[2] || process.env.STAGEPLOT_APPJS_MIN;
if (!percorso) { console.log("minificato SALTATO: manca il percorso dell'app.js minificato (node test/minificato.test.mjs <app.js>)."); process.exit(0); }
if (!existsSync(percorso)) { console.log("✗ minificato: " + percorso + " non esiste"); process.exit(1); }

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log("  ✓ " + m); } else { fail++; console.log("  ✗ " + m); } };

const sorgente = readFileSync(join(root, "app.js"), "utf8");
const minificato = readFileSync(percorso, "utf8");

/* 0. è davvero minificato, e non è il file del repo */
ok(minificato.length < sorgente.length * 0.8, `è più corto del sorgente (${(minificato.length / 1048576).toFixed(2)} contro ${(sorgente.length / 1048576).toFixed(2)} MB)`);
ok(/window\.__appPronta=true/.test(minificato.slice(-400)), "l'ultima riga imposta window.__appPronta=true (segnale di «app partita»)");
ok(/^\s*"use strict"/.test(minificato) || /^"use strict"/.test(minificato.replace(/^\s+/, "")), "resta in strict mode");
ok(!/\/\/# sourceMappingURL=app\.js\.map\s*$/.test(minificato) || existsSync(percorso + ".map"), "se cita la source map, il file app.js.map c'è accanto");

const O = loadApp({ codice: sorgente });
const M = loadApp({ codice: minificato });

/* 1. parte: arriva fino all'ultima riga (nel sandbox il DOM è finto, ma __appPronta si imposta solo se TUTTO il codice è girato) */
ok(O.__appPronta === true, "premessa: l'app in chiaro nel sandbox arriva a __appPronta");
ok(M.__appPronta === true, "l'app minificata nel sandbox arriva a __appPronta");

/* 2. stessi nomi globali, stesso tipo, stessa arità (esbuild con --minify-whitespace non rinomina) */
const firma = (c) => Object.keys(c).filter((k) => !/^(console|navigator|localStorage|matchMedia|setTimeout|clearTimeout|setInterval|clearInterval|requestAnimationFrame|addEventListener|removeEventListener|dispatchEvent|Event|CustomEvent|fetch|location|performance|atob|btoa|URL|URLSearchParams|XMLSerializer|document|window|self|globalThis)$/.test(k))
  .sort().map((k) => k + ":" + typeof c[k] + (typeof c[k] === "function" ? ":" + c[k].length : ""));
const fO = firma(O), fM = firma(M);
ok(fO.length > 500, `premessa: l'app in chiaro espone ${fO.length} nomi globali`);
const soloO = fO.filter((x) => !fM.includes(x)), soloM = fM.filter((x) => !fO.includes(x));
ok(!soloO.length && !soloM.length, "stessi nomi globali, tipi e arità" + (soloO.length || soloM.length ? " — differenze: " + soloO.slice(0, 5).join(", ") + " | " + soloM.slice(0, 5).join(", ") : ""));

/* 3. stessi risultati su stage plot di prova */
const fix = (n) => JSON.parse(readFileSync(join(root, "test/fixtures/cavi-l2", "geo_" + n + ".json"), "utf8"));
function impronta(A, g) {
  A.state.items = []; A.state.stage = { w: g.W, d: g.D, blocks: [{ x: 0, y: 0, w: g.W, d: g.D }] };
  g.items.forEach((o) => { const it = A.addItem(o.type, { x: o.x, y: o.y }, true); if (it) { Object.assign(it, { x: o.x, y: o.y, w: o.w, d: o.d, rot: o.rot || 0 }); if (o.label) it.label = o.label; } });
  A.state.cab.on = true; A.state.cab.mode = "auto"; A.__cabRes = null;
  const R = A.cabResult(true), E = A.elecResult(true), au = A.auditEngine();
  return JSON.stringify({
    n: A.state.items.length,
    canali: A.patchList().rows.map((r) => [r.n, r.name, r.mic, r.p48, r.stand, r.patch]),
    monitor: A.monitorList().rows.map((r) => [r.n, r.name, r.tipo, r.stereo]),
    rf: A.rfList().rows.map((r) => [r.name, r.kind, r.band, r.rx]),
    avvisi: au.findings.map((f) => f.lvl + "|" + (f.rule || f.msg)),
    cavi: [R.totIn, (R.mixes || []).length, (R.boxes || []).length, Math.round(au.totCableM || 0)],
    corrente: [(E.loads || []).length, A.powerTotalW(), A.backlineList().count, A.busList().count, A.netEngine().runs.length],
    documento: A.docToJSON().replace(/"V[a-z0-9]{8,}"/g, '"V#"'),   /* l'id della variante è casuale (data + caso): non è una differenza di codice */
  });
}
for (const n of ["band5", "band11", "conferenza", "orch"]) {
  const g = fix(n);
  let a, b, errA = null, errB = null;
  try { a = impronta(O, g); } catch (e) { errA = e; }
  try { b = impronta(M, g); } catch (e) { errB = e; }
  ok(!errA && !errB, `${n}: i motori girano su entrambe` + (errA || errB ? " — " + (errA || errB).message : ""));
  ok(a != null && a === b, `${n}: risultati identici (${a ? Math.round(a.length / 1024) : 0} KB di uscite confrontate)` + (a !== b && a && b ? " — primo punto diverso a " + [...a].findIndex((c, i) => c !== b[i]) : ""));
}

console.log(fail ? `✗ minificato: ${fail} falliti, ${pass} ok` : `✓ minificato: ${pass} controlli ok`);
process.exit(fail ? 1 : 0);
