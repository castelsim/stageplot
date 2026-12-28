/* I bordi veri delle figure di icons.js (27/12/2026): src/icone-bordi.json, che build.mjs mette in app.js (ICONE_BORDI, src/icone-base.js).
   Finché icons.js è in arrivo la sagoma prende il bordo del disegno e i nomi non si spostano quando arriva. Un bordo si misura solo in un browser,
   quindi il file tiene anche l'impronta di OGNI figura: test/engines.test.mjs la ricalcola da icons.js e fallisce se una figura è nuova, tolta o cambiata.
   Uso, dopo ogni modifica a icons.js:  node scripts/icone-bordi.mjs  &&  node build.mjs      (Playwright da review/, come i banchi) */
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
const radice = join(dirname(fileURLToPath(import.meta.url)), "..");
/* sotto questa differenza (cm) dalla vb la sagoma usa la vb: mezzo millimetro */
export const SOGLIA = 0.05;
export const impronta = (f) => createHash("sha256").update(JSON.stringify([f.vb, f.body])).digest("hex").slice(0, 10);
export function figure(testo = readFileSync(join(radice, "icons.js"), "utf8")) { const c = { window: {} }; vm.createContext(c); vm.runInContext(testo, c, { timeout: 60000 }); return c.window.LIB_ICONS; }
/* che cosa non torna fra le figure e il file dei bordi; [] = tutto a posto */
export function differenze(G, F) {
  const o = [];
  for (const k of Object.keys(G)) if (!F.impronte[k]) o.push(k + ": figura nuova"); else if (F.impronte[k] !== impronta(G[k])) o.push(k + ": disegno cambiato");
  for (const k of new Set([...Object.keys(F.impronte), ...Object.keys(F.bordi)])) if (!G[k]) o.push(k + ": non c'è più");
  return o;
}
async function misura(G) {
  const pw = createRequire((process.env.REVIEW_DIR || homedir() + "/COWORK/STAGEPLOT/review") + "/package.json")("playwright"), b = await pw.chromium.launch();
  try {
    const p = await b.newPage(); await p.setContent("<svg xmlns='http://www.w3.org/2000/svg'></svg>");
    return await p.evaluate(([G, SOGLIA]) => {
      const s = document.querySelector("svg"), o = {};
      for (const k of Object.keys(G).sort()) {
        const v = G[k].vb, cx = v[0] + v[2] / 2, cy = v[1] + v[3] / 2;
        s.innerHTML = "<g><g transform='translate(" + -cx + "," + -cy + ")'>" + G[k].body + "</g></g>"; const r = s.firstChild.getBBox();
        const q = [r.x, r.y, r.x + r.width, r.y + r.height], d = [q[0] + v[2] / 2, q[1] + v[3] / 2, q[2] - v[2] / 2, q[3] - v[3] / 2];
        if (Math.max(...d.map(Math.abs)) > SOGLIA) o[k] = q.map((x) => +x.toFixed(1));
      }
      return o;
    }, [G, SOGLIA]);
  } finally { await b.close(); }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const G = figure(), bordi = await misura(G), impronte = Object.fromEntries(Object.keys(G).sort().map((k) => [k, impronta(G[k])]));
  const righe = (o) => Object.entries(o).map(([k, v]) => "    " + JSON.stringify(k) + ": " + JSON.stringify(v)).join(",\n");
  writeFileSync(join(radice, "src/icone-bordi.json"), '{\n  "nota": "GENERATO da scripts/icone-bordi.mjs dopo ogni modifica a icons.js: non a mano",\n  "bordi": {\n' + righe(bordi) + '\n  },\n  "impronte": {\n' + righe(impronte) + "\n  }\n}\n");
  console.log("src/icone-bordi.json: " + Object.keys(bordi).length + " bordi diversi dalla vb, " + Object.keys(impronte).length + " figure");
}
