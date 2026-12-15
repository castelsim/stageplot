/* Prova nel browser delle taglie del wedge (15/12/2026). FUORI dalla CI. Progetto finto, nessun dato vero.
   Controlla: il selettore «Taglia» compare solo sul wedge; scegliere una taglia cambia misure, peso e watt; «Standard» le rimette;
   la taglia sopravvive a salva e riapri; console pulita.
   Uso: node test/e2e-esporta/wedge-taglie.mjs   (SCHERMI=<cartella> per le schermate) */
import { chromium, pagina, VISTE } from "./comune.mjs";
import { mkdirSync } from "node:fs";
const SCHERMI = process.env.SCHERMI || ""; if (SCHERMI) mkdirSync(SCHERMI, { recursive: true });
let n = 0, ko = 0; const ok = (c, m) => { n++; if (!c) ko++; console.log((c ? "  ok  " : "  KO  ") + m); };
const b = await chromium.launch();
const { ctx, p } = await pagina(b, VISTE.pc);
const err = []; p.on("pageerror", (e) => err.push(String(e)));
await p.evaluate(() => {
  state.titolo = "Prova wedge"; state.stage = { w: 900, d: 500, blocks: [{ x: 0, y: 0, w: 900, d: 500 }] }; recalcStageBBox(); state.items = [];
  [["wedge", 150, 250, "STD"], ["wedge", 300, 250, "8"], ["wedge", 450, 250, "10"], ["wedge", 600, 250, "12"], ["sidefill", 750, 250, "SF"]].forEach(([t, x, y, l]) => { const it = addItem(t, { x, y }, true); Object.assign(it, { x, y, label: l }); });
  fit(); render();
});
const scegli = async (idx, val) => { await p.evaluate(({ idx, val }) => { state.sel = [state.items[idx].id]; selectOnly && selectOnly(state.items[idx].id); }, { idx, val }).catch(() => {}); };
for (const [idx, val] of [[1, "8"], [2, "10"], [3, "12"]]) {
  await p.evaluate((i) => { const id = state.items[i].id; (typeof selectItem === "function" ? selectItem(id) : (state.sel = [id])); renderProps(); }, idx);
  const vis = await p.evaluate(() => getComputedStyle(document.getElementById("pWedgeWrap")).display);
  ok(vis === "block", "wedge #" + idx + ": selettore Taglia visibile");
  await p.selectOption("#pWedge", val);
  const r = await p.evaluate((i) => { const it = state.items[i]; return { w: it.w, d: it.d, t: it.taglia, kg: weightOf(it), watt: wattOf(it) }; }, idx);
  const att = { "8": [42, 28, 10, 250], "10": [45, 42, 14, 400], "12": [49, 46, 17, 400] }[val];
  ok(r.w === att[0] && r.d === att[1] && r.t === val && r.kg === att[2] && r.watt === att[3], "taglia " + val + "″: " + JSON.stringify(r));
}
await p.evaluate(() => { selectItem(state.items[4].id); renderProps(); });
ok((await p.evaluate(() => getComputedStyle(document.getElementById("pWedgeWrap")).display)) === "none", "side fill: nessun selettore Taglia");
/* salva e riapri */
const json = await p.evaluate(() => JSON.stringify(docToJSON()));
ok(JSON.parse(json).items.filter((i) => i.taglia).map((i) => i.taglia).join() === "8,10,12", "nel salvataggio: 8,10,12");
/* torna a Standard */
await p.evaluate(() => { selectItem(state.items[3].id); renderProps(); });
await p.selectOption("#pWedge", "");
const s = await p.evaluate(() => { const it = state.items[3]; return [it.w, it.d, it.taglia === undefined, weightOf(it)]; });
ok(JSON.stringify(s) === "[60,52,true,22]", "Standard: 60×52, nessuna taglia, 22 kg " + JSON.stringify(s));
await p.selectOption("#pWedge", "12");
await p.evaluate(() => { state.sel = []; renderProps(); render(); fit(); });
if (SCHERMI) await p.screenshot({ path: SCHERMI + "/wedge_taglie.png" });
ok(err.length === 0, "console senza errori JS " + err.join("|"));
await b.close(); console.log(n - ko + "/" + n); process.exit(ko ? 1 : 0);
