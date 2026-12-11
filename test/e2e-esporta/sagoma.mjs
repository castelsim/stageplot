/* Banco di prova nel browser della SAGOMA DIPINTA e dell'area di clic sull'oggetto vero (11/12/2026, segnalazione 85295deb), FUORI dalla CI
   come gli altri e2e-esporta: Chromium pulito, progetto di prova NON salvato (nessun progetto vero), clic veri col mouse.
   Cosa prova, a tre zoom (≈ 50 / 100 / 200 %): dentro la sagoma si prende il musicista · nel vuoto fra sedia e leggio si prende la pedana ·
   a 3 px dal disegno si prende il musicista, a 8 px no · una DI minuscola si prende da 24 px · la pedana si prende a 3 px dal bordo, non a 8 ·
   le maniglie stanno sugli angoli veri e il riquadro verde a 2 px dal disegno.
   Uso: node test/e2e-esporta/sagoma.mjs [cartella-foto] */
import { chromium, VISTE, pagina } from "./comune.mjs";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
const OUT = process.argv[2]; if (OUT) mkdirSync(OUT, { recursive: true });
let n = 0, ko = 0;
const ok = (c, m) => { n++; if (!c) { ko++; console.log("  ✗", m); } else console.log("  ✓", m); };
const b = await chromium.launch();
const { ctx, p } = await pagina(b, [1440, 900, false]);

/* scena: palco 1400×900, una pedana con violinista e cantante, una DI sulla pedana (affollata) e uno scalino */
await p.evaluate(() => {
  state.titolo = "PROVA SAGOMA"; state.stage = { w: 1400, d: 900, blocks: [{ x: 0, y: 0, w: 1400, d: 900 }] }; recalcStageBBox(); state.items = [];
  const pon = (t, x, y, o) => { const it = addItem(t, { x, y }, true); if (it) { Object.assign(it, { x, y }, o || {}); } return it; };
  window.__ids = {
    ped: pon("pedana", 500, 450, { w: 400, d: 260 }).id,
    vln: pon("vlnpost", 420, 450).id,
    can: pon("cantante", 600, 450).id,
    di: pon("dimono", 500, 545).id,
    sca: pon("scala", 1000, 700).id,
  };
  fit(); render(); sel = null; selSet = {};
});
await p.waitForTimeout(600);

const zoomA = async (larg) => { await p.evaluate((w) => { fitTo(500 - w / 2, 450 - w * 0.31, 500 + w / 2, 450 + w * 0.31); }, larg); await p.waitForTimeout(500); };
/* punto di schermo di un punto del palco */
const sch = (x, y) => p.evaluate(([x, y]) => { const m = svg.getScreenCTM(), pt = svg.createSVGPoint(); pt.x = x; pt.y = y; const q = pt.matrixTransform(m); return [q.x, q.y]; }, [x, y]);
const chi = (x, y) => p.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); const g = e && e.closest ? e.closest("#svg .item") : null; return g ? g.getAttribute("data-id") : (e ? "(" + (e.tagName || "?") + ")" : null); }, [x, y]);
const clic = async (x, y) => { await p.evaluate(() => { sel = null; selSet = {}; render(); }); await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.up(); await p.waitForTimeout(120); return p.evaluate(() => sel); };
const ids = await p.evaluate(() => window.__ids);

/* griglia di campionamento sul rettangolo di schermo dell'elemento: quali punti sono del musicista */
async function mappa(id) {
  return p.evaluate((id) => {
    const g = svg.querySelector('#layItems .item[data-id="' + id + '"]'), r = g.getBoundingClientRect(), pts = [];
    for (let y = Math.floor(r.top) - 10; y <= Math.ceil(r.bottom) + 10; y += 2) for (let x = Math.floor(r.left) - 10; x <= Math.ceil(r.right) + 10; x += 2) {
      const e = document.elementFromPoint(x, y), gg = e && e.closest ? e.closest("#svg .item") : null;
      if (gg && gg.getAttribute("data-id") === id) pts.push([x, y]);
    }
    return { r: [r.left, r.top, r.right, r.bottom], pts };
  }, id);
}
const dist = (pts, x, y) => pts.reduce((m, q) => Math.min(m, Math.hypot(q[0] - x, q[1] - y)), 1e9);

for (const [nome, larg] of [["50%", 1700], ["100%", 850], ["200%", 420]]) {
  console.log("== zoom " + nome + " (finestra di " + larg + " cm)");
  await zoomA(larg);
  const ppc = await p.evaluate(() => svg.clientWidth / vb.w);
  console.log("   " + ppc.toFixed(2) + " px/cm");
  for (const [chiave, etichetta] of [["vln", "violinista"], ["can", "cantante"]]) {
    const m = await mappa(ids[chiave]);
    const area = (m.r[2] - m.r[0]) * (m.r[3] - m.r[1]);
    const dip = m.pts.length * 4;   /* passo 2 px → 4 px² a punto */
    ok(m.pts.length > 0, etichetta + ": la sagoma ha punti prendibili");
    ok(dip < area * 0.9, etichetta + ": area prendibile " + Math.round(dip) + " px² contro il rettangolo " + Math.round(area) + " px² (" + Math.round(100 * dip / area) + " %)");
    /* dentro la sagoma: il punto più centrale fra quelli prendibili */
    const cx = (m.r[0] + m.r[2]) / 2, cy = (m.r[1] + m.r[3]) / 2;
    const dentro = m.pts.slice().sort((a, c) => Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(c[0] - cx, c[1] - cy))[0];
    eqq(await clic(dentro[0], dentro[1]), ids[chiave], etichetta + ": clic dentro la sagoma → il musicista");
    /* a 3 px dal bordo, fuori: il musicista; a 8 px: no */
    const lontani = m.pts.filter((q) => dist(m.pts.filter((o) => o !== q), q[0] + 0, q[1]) >= 0).length; /* (solo per non lasciare variabili morte) */
    void lontani;
    /* cerca un punto di bordo: prendibile, con a sinistra a 3 px un punto NON del musicista e a 8 px niente del musicista */
    let bordo = null;
    for (const q of m.pts) { if (dist(m.pts, q[0] - 3, q[1]) > 2.5 && Math.abs(dist(m.pts, q[0] - 3, q[1]) - 3) < 2.2 && dist(m.pts, q[0] - 9, q[1]) > 6) { bordo = q; break; } }
    if (bordo) {
      eqq(await clic(bordo[0] - 3, bordo[1]), ids[chiave], etichetta + ": a 3 px dal disegno (nel vuoto) → il musicista");
      const lontano = await clic(bordo[0] - 9, bordo[1]);
      ok(lontano !== ids[chiave], etichetta + ": a 9 px dal disegno → non il musicista (preso: " + (lontano === ids.ped ? "pedana" : lontano) + ")");
    } else console.log("   (nessun punto di bordo adatto trovato per " + etichetta + ")");
    /* vuoto interno: un punto dentro il rettangolo, a ≥ 8 px da ogni punto prendibile */
    let vuoto = null;
    for (let y = m.r[1] + 4; y < m.r[3] - 4 && !vuoto; y += 2) for (let x = m.r[0] + 4; x < m.r[2] - 4; x += 2) if (dist(m.pts, x, y) >= 9) { vuoto = [x, y]; break; }
    if (vuoto) { const c = await clic(vuoto[0], vuoto[1]); ok(c === ids.ped, etichetta + ": vuoto dentro il rettangolo (a ≥ 9 px dal disegno) → la pedana, non il musicista (preso: " + (c === ids.ped ? "pedana" : c) + ")"); }
    else console.log("   (" + etichetta + ": nessun vuoto interno ≥ 9 px a questo zoom)");
  }
  /* DI minuscola: dal suo centro e fino a ~12 px; oltre 20 px no */
  const [dx, dy] = await p.evaluate((id) => { const g = svg.querySelector('#layItems .item[data-id="' + id + '"]'), r = g.getBoundingClientRect(); return [(r.left + r.right) / 2, (r.top + r.bottom) / 2]; }, ids.di);
  eqq(await clic(dx, dy), ids.di, "DI: centro → la DI");
  eqq(await clic(dx + 10, dy), ids.di, "DI: a 10 px dal centro → la DI (punto minimo di 24 px)");
  const l = await clic(dx + 24, dy + 24); ok(l !== ids.di, "DI: a 34 px dal centro → non la DI");
  /* pedana: a 3 px fuori dal bordo sì, a 8 no (bordo a destra della pedana, punto vuoto del palco) */
  const [bx, by] = await sch(500 + 200, 450 + 100);   /* lato destro, un po' in basso, lontano da cantante e violino */
  eqq(await clic(bx - 2, by), ids.ped, "pedana: 2 px dentro il bordo → la pedana");
  eqq(await clic(bx + 3, by), ids.ped, "pedana: 3 px fuori dal bordo → la pedana (bordino di 4 px)");
  const f8 = await clic(bx + 8, by); ok(f8 !== ids.ped, "pedana: 8 px fuori dal bordo → non la pedana");
  /* maniglie e riquadro della pedana selezionata */
  await clic(bx - 20, by);
  const g = await p.evaluate((id) => {
    const nodo = svg.querySelector('#layItems .item[data-id="' + id + '"]'), art = nodo.firstElementChild;
    const hit = [...art.children].filter((c) => (c.getAttribute("class") || "").indexOf("hit") === 0);
    hit.forEach((h) => h.setAttribute("display", "none"));
    const sb = [...art.children].find((c) => c.getAttribute("class") === "selbox"); if (sb) sb.setAttribute("display", "none");
    const ab = art.getBoundingClientRect(); hit.forEach((h) => h.removeAttribute("display")); if (sb) sb.removeAttribute("display");
    const rb = sb ? sb.getBoundingClientRect() : null;
    const hb = svg.querySelector(".rs-handle.rs-br") ? svg.querySelector(".rs-handle.rs-br").getBoundingClientRect() : null;
    return { art: [ab.left, ab.top, ab.right, ab.bottom], box: rb && [rb.left, rb.top, rb.right, rb.bottom], br: hb && [(hb.left + hb.right) / 2, (hb.top + hb.bottom) / 2] };
  }, ids.ped);
  ok(g.br && Math.hypot(g.br[0] - g.art[2], g.br[1] - g.art[3]) <= 2, "maniglia dell'angolo in basso a destra sull'angolo vero della pedana (scarto " + (g.br ? Math.hypot(g.br[0] - g.art[2], g.br[1] - g.art[3]).toFixed(1) : "?") + " px)");
  ok(g.box && Math.abs(g.art[0] - g.box[0]) <= 4 && Math.abs(g.box[2] - g.art[2]) <= 4, "riquadro verde a ~2 px dal disegno (scarti " + (g.box ? (g.art[0] - g.box[0]).toFixed(1) + " / " + (g.box[2] - g.art[2]).toFixed(1) : "?") + " px, tratto compreso)");
  if (OUT) await p.screenshot({ path: join(OUT, "sagoma_" + nome.replace("%", "") + ".png") });
}
function eqq(a, e, m) { ok(a === e, m + (a === e ? "" : " (preso: " + a + ", atteso: " + e + ")")); }
const errori = p.__err.filter((e) => !/Failed to load resource/.test(e));   /* le risorse esterne il banco le blocca di proposito */
ok(errori.length === 0, "nessun errore in console" + (errori.length ? ": " + errori.slice(0, 3).join(" | ") : ""));
await ctx.close(); await b.close();
console.log(ko ? "✗ " + ko + " FALLITI su " + n : "✓ TUTTI VERDI — " + n + " prove");
process.exit(ko ? 1 : 0);
