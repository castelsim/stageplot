/* M3 mobile, 12/12/2026 — schermate prima/dopo e prova su progetti del collaudo (FUORI dalla CI).
   Uso: SP_ROOT=<radice del sito> COLLAUDO=<cartella collaudo/progetti> node test/e2e-esporta/m3-progetti.mjs <prefisso> <cartella-foto> [n-progetti]
   Per ogni vista (390×664, 360×740): menu e catalogo di un palco semplice; poi N progetti veri aperti con loadDoc: gli elementi del progetto restano
   sul disegno (stesso numero prima/dopo il menu), le categorie con elementi sono nel catalogo, il menu ha ≤ 11 righe + quelle «in uso». */
import { chromium, pagina } from "./comune.mjs";
import { readFileSync, readdirSync, mkdirSync } from "node:fs";
import { join } from "node:path";
const [PRE, OUT, NP = "5"] = process.argv.slice(2); mkdirSync(OUT, { recursive: true });
const COLL = process.env.COLLAUDO; let n = 0, ko = 0;
const ok = (c, m) => { n++; if (!c) { ko++; console.log("  ✗", m); } else console.log("  ✓", m); };
const b = await chromium.launch();
const BASE = ["cantante", "batteria", "gtstand", "bassstand", "tastiera"];
const apri = async (v) => { const r = await pagina(b, v); const g = await r.p.$("#ssGo"); if (g && await g.isVisible()) { await g.click(); await r.p.waitForTimeout(900); } return r; };
const righe = (p) => p.evaluate(() => [...document.querySelectorAll("#mActions .mrow")].filter((e) => !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).display !== "none").length);
const cat = (p) => p.evaluate(() => [...document.querySelectorAll("#catWrap .cat-head")].filter((e) => e.getClientRects().length > 0 && getComputedStyle(e).display !== "none").length);
for (const [nome, v] of [["390", [390, 664, true]], ["360", [360, 740, true]]]) {
  const { ctx, p } = await apri(v);
  await p.evaluate((t) => { state.stage = { w: 1400, d: 900, blocks: [{ x: 0, y: 0, w: 1400, d: 900 }] }; recalcStageBBox(); state.items = []; t.forEach((k, i) => { const it = addItem(k, { x: 200 + i * 150, y: 400 }, true); if (it) { it.x = 200 + i * 150; it.y = 400; } }); fit(); render(); window.toggleMobileMenu(true); }, BASE);
  await p.waitForTimeout(600); await p.screenshot({ path: join(OUT, `${PRE}_${nome}_menu.png`) });
  console.log(`${PRE} ${nome}: righe menu ${await righe(p)}`);
  await p.evaluate(() => { window.toggleMobileMenu(false); document.querySelector('[data-dock="add"]').click(); }); await p.waitForTimeout(600);
  await p.screenshot({ path: join(OUT, `${PRE}_${nome}_catalogo.png`) }); console.log(`${PRE} ${nome}: categorie viste ${await cat(p)}`); await ctx.close();
}
if (COLL && PRE === "dopo") {
  const files = readdirSync(COLL).filter((f) => f.endsWith(".json")).sort();
  const scelti = files.filter((f, i) => i % Math.max(1, Math.floor(files.length / +NP)) === 0).slice(0, +NP);
  for (const f of scelti) {
    console.log("== progetto " + f);
    const { ctx, p } = await apri([390, 664, true]); const doc = JSON.parse(readFileSync(join(COLL, f), "utf8"));
    const r = await p.evaluate((d) => { loadDoc(d); render(); const prima = state.items.length; const cats = {}; state.items.forEach((it) => { const c = catOf(it.type); cats[c] = (cats[c] || 0) + 1; });
      window.toggleMobileMenu(true); const dopo = state.items.length; return { prima, dopo, cats, tel: document.body.classList.contains("m3-tel") }; }, doc);
    await p.waitForTimeout(500);
    const nr = await righe(p), tutti = await p.evaluate(() => ["mVarGrid", "mSnap", "mDocLangRow", "mUnitRow", "mCaviRow", "venuePanel", "chanlist", "versPanel", "areaEditPanel", "cabSec", "elecSec"].filter((i) => !document.getElementById(i)));
    ok(r.tel && r.prima === r.dopo && r.prima > 0, `elementi sul disegno intatti (${r.prima}) e telefono attivo`);
    ok(tutti.length === 0, "nodi dell'avvio ancora nel DOM" + (tutti.length ? ": mancano " + tutti.join(",") : ""));
    console.log("     righe menu:", nr, "· categorie del progetto:", JSON.stringify(r.cats));
    await p.evaluate(() => { window.toggleMobileMenu(false); document.querySelector('[data-dock="add"]').click(); }); await p.waitForTimeout(500);
    const vis = await p.evaluate(() => [...document.querySelectorAll("#catWrap .cat-head")].filter((e) => e.getClientRects().length > 0 && getComputedStyle(e).display !== "none").map((e) => e.dataset.cat));
    const avv = ["Audio", "Luci e video", "Elettrico", "Dispositivi", "Allestimento"];
    ok(avv.filter((c) => r.cats[c]).every((c) => vis.includes(c)), "categorie avanzate in uso visibili: " + avv.filter((c) => r.cats[c]).join(",") + " → viste " + vis.length);
    ok(avv.filter((c) => !r.cats[c]).every((c) => !vis.includes(c)), "le avanzate non usate restano nascoste");
    ok(p.__err.length === 0, "nessun errore di pagina" + (p.__err[0] ? ": " + p.__err[0] : ""));
    await ctx.close();
  }
}
await b.close(); console.log(`\n${n - ko}/${n} controlli ok`); process.exit(ko ? 1 : 0);
