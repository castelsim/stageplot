/* Banco di prova nel browser della SAGOMA DIPINTA e dell'area di clic sull'oggetto vero (11/12/2026, segnalazione 85295deb), FUORI dalla CI
   come gli altri e2e-esporta: Chromium pulito, progetto di prova NON salvato (nessun progetto vero), clic veri col mouse.
   Cosa prova, a tre zoom (≈ 50 / 100 / 200 %): dentro la sagoma si prende il musicista · nel vuoto fra sedia e leggio si prende la pedana ·
   a 3 px dal disegno si prende il musicista, a 8 px no · una DI minuscola si prende da 24 px · la pedana si prende a 3 px dal bordo, non a 8 ·
   le maniglie stanno sugli angoli veri e il riquadro verde a 3 px dal disegno.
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
/* campionamento a 1 px attorno a un punto: nessun pixel dell'oggetto entro r px (il campionamento a 2 px di «mappa» perde scritte e tratti sottili) */
const liberoFine = (id, x, y, r) => p.evaluate(([id, x, y, r]) => { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { if (dx * dx + dy * dy > r * r) continue; const e = document.elementFromPoint(x + dx, y + dy), g = e && e.closest ? e.closest("#svg .item") : null; if (g && g.getAttribute("data-id") === id) return false; } return true; }, [id, x, y, r]);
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
  ok(g.box && Math.abs(g.art[0] - g.box[0]) <= 4 && Math.abs(g.box[2] - g.art[2]) <= 4, "riquadro verde a ~3 px dal disegno (scarti " + (g.box ? (g.art[0] - g.box[0]).toFixed(1) + " / " + (g.box[2] - g.art[2]).toFixed(1) : "?") + " px, tratto compreso)");
  if (OUT) await p.screenshot({ path: join(OUT, "sagoma_" + nome.replace("%", "") + ".png") });
}

/* ── CONTORNO al posto del rettangolo (11/12/2026, 19:19): il segno di selezione dei musicisti è il bordo dell'area prendibile ── */
console.log("== contorno della sagoma (violinista ruotato 30° e specchiato, pedana selezionata)");
await p.evaluate((id) => { const it = state.items.find((x) => x.id === id); it.rot = 30; it.mir = true; render(); }, ids.vln);
const accento = await p.evaluate(() => { const c = document.createElement("canvas").getContext("2d"); c.fillStyle = getComputedStyle(document.getElementById("svg")).getPropertyValue("--accent").trim() || "#2563eb"; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); });
for (const [nome, larg] of [["50%", 1700], ["100%", 850], ["200%", 420]]) {
  await zoomA(larg);
  const m = await mappa(ids.vln);
  await clic((m.r[0] + m.r[2]) / 2, (m.r[1] + m.r[3]) / 2);   /* può cadere nel vuoto: seleziona comunque dal modello */
  await p.evaluate((id) => { sel = id; selSet = {}; selSet[id] = true; render(); aderisciSelezione(); const h = document.getElementById("layHandles"); if (h) h.style.display = "none"; }, ids.vln);
  await p.mouse.move(5, 5); await p.waitForTimeout(300);
  const st = await p.evaluate((id) => {
    const g = svg.querySelector('#layItems .item[data-id="' + id + '"]'), sb = g.querySelector(".selbox"), u = g.querySelector(".sag-cont");
    return { sb: sb ? getComputedStyle(sb).display : "assente", u: u ? getComputedStyle(u).display : "assente", f: u ? getComputedStyle(u).filter : "", rect: g.querySelectorAll("rect.selbox").length };
  }, ids.vln);
  ok(st.sb === "none", nome + ": nessun rettangolo di selezione sul musicista (selbox " + st.sb + ")");
  ok(st.u !== "none" && /sagC/.test(st.f), nome + ": il contorno è acceso col filtro verde (" + st.f + ")");
  const m2 = await mappa(ids.vln);
  const x0 = Math.max(0, Math.floor(m2.r[0]) - 16), y0 = Math.max(0, Math.floor(m2.r[1]) - 16), w = Math.ceil(m2.r[2] - m2.r[0]) + 32, h = Math.ceil(m2.r[3] - m2.r[1]) + 32;
  const png = (await p.screenshot({ clip: { x: x0, y: y0, width: w, height: h } })).toString("base64");
  /* la stessa figura col contorno spento: contano solo i pixel che cambiano (l'accento blu notte della Tavola sta anche dentro le sagome) */
  const spegni = await p.addStyleTag({ content: "#layItems .sag-cont{display:none!important}" }); await p.waitForTimeout(150);
  const senza = (await p.screenshot({ clip: { x: x0, y: y0, width: w, height: h } })).toString("base64"); await spegni.evaluate((e) => e.remove()); await p.waitForTimeout(150);
  const px = await p.evaluate(async ([b64, acc, b64s]) => {
    const bm = await new Promise((r) => { const im = new Image(); im.onload = () => r(im); im.src = "data:image/png;base64," + b64; }), c = document.createElement("canvas"); c.width = bm.naturalWidth; c.height = bm.naturalHeight;
    const cx = c.getContext("2d"); cx.drawImage(bm, 0, 0); const d = cx.getImageData(0, 0, c.width, c.height).data, out = [];
    const bs = await new Promise((r) => { const im = new Image(); im.onload = () => r(im); im.src = "data:image/png;base64," + b64s; }); cx.clearRect(0, 0, c.width, c.height); cx.drawImage(bs, 0, 0); const z = cx.getImageData(0, 0, c.width, c.height).data;
    /* quanto accento c'è nel pixel (0-1): la linea della Tavola è larga ~1 px e a 1× cade spesso fra due pixel, che non sono mai dell'accento pieno.
       Conta solo se il colore si sposta verso l'accento (resto piccolo), non per un cambio qualsiasi. */
    const copre = (i) => { const u = [0, 1, 2].map((k) => acc[k] - z[i + k]), v = [0, 1, 2].map((k) => d[i + k] - z[i + k]), uu = u[0] ** 2 + u[1] ** 2 + u[2] ** 2; if (uu < 3600) return 0; const t = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / uu; return Math.hypot(...v.map((x, k) => x - t * u[k])) < 40 ? t : 0; };
    for (let i = 0; i < d.length; i += 4) if (copre(i) >= 0.45) { const k = i / 4; out.push([k % c.width, Math.floor(k / c.width)]); }
    return { out };
  }, [png, accento, senza]);
  const pts = m2.pts.map((q) => [q[0] - x0, q[1] - y0]);
  ok(px.out.length >= 40, nome + ": pixel del contorno trovati (" + px.out.length + ")");
  const dd = px.out.map((q) => dist(pts, q[0], q[1])).sort((a, c) => a - c);
  const q5 = dd[Math.floor(dd.length * 0.05)], q95 = dd[Math.floor(dd.length * 0.95)];
  ok(q5 >= 1.0 && q95 <= 8, nome + ": il contorno sta a " + q5.toFixed(1) + "–" + q95.toFixed(1) + " px dal disegno (5°–95° percentile; ammesso 1–8: nei vuoti chiusi passa di fuori)");
  /* e non è un rettangolo: la maggior parte dei pixel NON sta sul perimetro del riquadro del disegno */
  const rw = m2.r[2] - m2.r[0], rh = m2.r[3] - m2.r[1], sulPer = px.out.filter((q) => { const X = q[0] - (m2.r[0] - x0), Y = q[1] - (m2.r[1] - y0); return Math.min(Math.abs(X), Math.abs(X - rw), Math.abs(Y), Math.abs(Y - rh)) < 6 && X > -8 && X < rw + 8 && Y > -8 && Y < rh + 8; }).length;
  ok(sulPer < px.out.length * 0.7, nome + ": non è un rettangolo (" + Math.round(100 * sulPer / px.out.length) + " % dei pixel vicino al perimetro del riquadro)");
  if (OUT) await p.screenshot({ path: join(OUT, "contorno_" + nome.replace("%", "") + ".png"), clip: { x: x0, y: y0, width: w, height: h } });
  /* pedana selezionata: rettangolo come prima, nessun contorno di sagoma */
  await p.evaluate((id) => { sel = id; selSet = {}; selSet[id] = true; render(); aderisciSelezione(); }, ids.ped);
  const sp = await p.evaluate((id) => { const g = svg.querySelector('#layItems .item[data-id="' + id + '"]'), sb = g.querySelector(".selbox"); return { sb: sb ? getComputedStyle(sb).display : "assente", u: g.querySelectorAll(".sag-cont").length, st: sb ? getComputedStyle(sb).stroke : "" }; }, ids.ped);
  ok(sp.sb !== "none" && sp.u === 0, nome + ": la pedana ha ancora il suo rettangolo e nessun contorno di sagoma (selbox " + sp.sb + ")");
  /* hover: nessuna selezione, mouse sul musicista → contorno grigio */
  await p.evaluate(() => { sel = null; selSet = {}; render(); });
  const dentro = m2.pts.slice().sort((a, c) => Math.hypot(a[0] - (m2.r[0] + m2.r[2]) / 2, a[1] - (m2.r[1] + m2.r[3]) / 2) - Math.hypot(c[0] - (m2.r[0] + m2.r[2]) / 2, c[1] - (m2.r[1] + m2.r[3]) / 2))[0];
  await p.mouse.move(dentro[0], dentro[1]); await p.waitForTimeout(200);
  const hv = await p.evaluate((id) => { const u = svg.querySelector('#layItems .item[data-id="' + id + '"] .sag-cont'); return u ? getComputedStyle(u).filter + "|" + getComputedStyle(u).display : "assente"; }, ids.vln);
  ok(/sagH/.test(hv) && !/none$/.test(hv), nome + ": in hover il contorno è quello grigio (" + hv + ")");
}
/* ── TUTTE LE ICONE (11/12/2026 ~20:00): ogni famiglia ha sagoma dipinta + contorno; pedane, forme, testo e metro restano sul rettangolo ── */
console.log("== tutte le famiglie: un oggetto per famiglia su una pedana, a due zoom");
const FAMIGLIE = [
  ["strumenti", "tastiera"], ["strumenti", "contrabbasso"], ["strumenti", "arpa"], ["backline", "stagepiano"], ["microfoni", "astamic"], ["microfoni", "giraffa"], ["microfoni", "dimono"], ["microfoni", "wireless"],
  ["monitor", "wedge"], ["audio", "mixer"], ["audio", "stagebox"], ["audio", "foh"], ["luci", "parluci"], ["luci", "followspot"], ["luci", "americana"], ["video", "camera"], ["video", "schermo"],
  ["elettrico", "torrefaro"], ["dispositivi", "flightcase"], ["allestimento", "scala"], ["allestimento", "sedia"], ["allestimento", "leggio"], ["allestimento", "transenna"], ["allestimento", "fondale"],
  ["allestimento", "cabregia"], ["persone", "relatore"], ["persone", "cantante"],
];
const RETTANGOLO = [["pedana", "pedana"], ["allestimento", "tenda63"], ["testo", "testo"], ["metro", "metro"], ["forma", "forma"]];
const mettiSolo = (k) => p.evaluate((k) => {
  state.items = []; selSet = {}; sel = null;
  const ped = addItem("pedana", { x: 700, y: 450 }, true); Object.assign(ped, { x: 700, y: 450, w: 900, d: 600 });
  const it = addItem(k, { x: 700, y: 450 }, true); Object.assign(it, { x: 700, y: 450 });
  render(); return { ped: ped.id, id: it.id, w: it.w, d: it.d };
}, k);
const vedi = (id) => p.evaluate((id) => { const g = svg.querySelector('#layItems .item[data-id="' + id + '"]'); return g ? { sag: g.classList.contains("sag"), rect: g.querySelectorAll("rect.hit:not(.hit-min)").length, min: g.querySelectorAll(".hit-min").length } : null; }, id);
for (const [fam, k] of FAMIGLIE) {
  const o = await mettiSolo(k); const larg = Math.max(180, Math.max(o.w, o.d) * 2.4);
  for (const [nome, W] of [["zoom largo", larg * 2], ["zoom stretto", larg]]) {
    await p.evaluate((W) => fitTo(700 - W / 2, 450 - W * 0.31, 700 + W / 2, 450 + W * 0.31), W); await p.waitForTimeout(250);
    await p.evaluate(() => { sel = null; selSet = {}; render(); }); await p.mouse.move(5, 5); await p.waitForTimeout(80);   /* senza selezione: le maniglie di un giro prima coprirebbero i punti campionati */
    const v = await vedi(o.id);
    ok(v && v.sag && v.rect === 0, fam + " / " + k + " (" + nome + "): sagoma dipinta, nessun rettangolo di clic");
    const m = await mappa(o.id);
    if (!m.pts.length) { ok(false, fam + " / " + k + ": nessun punto prendibile"); continue; }
    const cx = (m.r[0] + m.r[2]) / 2, cy = (m.r[1] + m.r[3]) / 2;
    const dentro = m.pts.slice().sort((a, c) => Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(c[0] - cx, c[1] - cy))[0];
    eqq(await clic(dentro[0], dentro[1]), o.id, fam + " / " + k + " (" + nome + "): clic sul disegno → l'oggetto");
    let bordo = null;
    for (const q of m.pts) { if (dist(m.pts, q[0] - 3, q[1]) > 2.5 && Math.abs(dist(m.pts, q[0] - 3, q[1]) - 3) < 2.2 && dist(m.pts, q[0] - 9, q[1]) > 6 && await liberoFine(o.id, q[0] - 9, q[1], 6)) { bordo = q; break; } }
    if (bordo) {
      eqq(await clic(bordo[0] - 3, bordo[1]), o.id, fam + " / " + k + " (" + nome + "): a 3 px dal disegno → l'oggetto");
      const l = await clic(bordo[0] - 9, bordo[1]); ok(l !== o.id, fam + " / " + k + " (" + nome + "): a 9 px dal disegno → non l'oggetto (preso: " + (l === o.ped ? "pedana" : l) + ", bersaglio " + await p.evaluate(() => window.__ult) + ", punto " + Math.round(bordo[0] - 9) + "," + Math.round(bordo[1]) + ")");
    }
    let vuoto = null;
    for (let y = m.r[1] + 4; y < m.r[3] - 4 && !vuoto; y += 2) for (let x = m.r[0] + 4; x < m.r[2] - 4; x += 2) if (dist(m.pts, x, y) >= 9) { vuoto = [x, y]; break; }
    if (vuoto) { const c = await clic(vuoto[0], vuoto[1]); ok(c === o.ped, fam + " / " + k + " (" + nome + "): vuoto dentro il vecchio rettangolo → la pedana (preso: " + (c === o.ped ? "pedana" : c) + ")"); }
    if (Math.min(o.w, o.d) <= 60) {
      const [qx, qy] = await sch(700, 450);   /* il punto minimo sta nell'origine dell'oggetto, non al centro del riquadro (che comprende nomi e accessori) */
      eqq(await clic(qx + 10, qy), o.id, fam + " / " + k + " (" + nome + "): oggetto minuscolo, a 10 px dal centro → l'oggetto (area minima 24 px)");
    }
  }
  /* segno di selezione: contorno verde al posto del rettangolo; in hover grigio */
  await p.evaluate(() => fitTo(700 - 450, 450 - 280, 700 + 450, 450 + 280)); await p.waitForTimeout(150);
  await p.evaluate((id) => { sel = id; selSet = {}; selSet[id] = true; render(); aderisciSelezione(); }, o.id); await p.mouse.move(5, 5); await p.waitForTimeout(150);
  const st = await p.evaluate((id) => { const g = svg.querySelector('#layItems .item[data-id="' + id + '"]'), sb = g.querySelector(".selbox"), u = g.querySelector(".sag-cont"); return { sb: sb ? getComputedStyle(sb).display : "assente", f: u ? getComputedStyle(u).filter + "|" + getComputedStyle(u).display : "assente" }; }, o.id);
  ok(st.sb === "none" && /sagC/.test(st.f) && !/none$/.test(st.f), fam + " / " + k + ": selezionato = contorno verde, nessun rettangolo (" + st.f + ")");
}
for (const [fam, k] of RETTANGOLO) {
  const o = await mettiSolo(k);
  await p.evaluate(() => fitTo(700 - 700, 450 - 430, 700 + 700, 450 + 430)); await p.waitForTimeout(200);
  const v = await vedi(o.id);
  ok(v && !v.sag, fam + " / " + k + ": resta sul rettangolo (nessuna sagoma)");
  await p.evaluate((id) => { sel = id; selSet = {}; selSet[id] = true; render(); aderisciSelezione(); }, o.id); await p.mouse.move(5, 5); await p.waitForTimeout(150);
  const st = await p.evaluate((id) => { const g = svg.querySelector('#layItems .item[data-id="' + id + '"]'), sb = g.querySelector(".selbox"); return { sb: sb ? getComputedStyle(sb).display : "assente", u: g.querySelectorAll(".sag-cont").length }; }, o.id);
  ok(st.sb !== "none" && st.u === 0, fam + " / " + k + ": selezionato = rettangolo, nessun contorno di sagoma (selbox " + st.sb + ")");
  if (k !== "pedana") { const [cx2, cy2] = await sch(700, 450); eqq(await clic(cx2, cy2), o.id, fam + " / " + k + ": clic al centro dell'ingombro → l'oggetto"); }
}

/* prestazioni: 60 musicisti selezionati (Seleziona tutto) */
console.log("== prestazioni con 60 musicisti + 80 oggetti selezionati");
await p.evaluate(() => {
  state.items = []; const tipi = ["vlnpost", "cantante", "batteria"];
  for (let i = 0; i < 60; i++) { const it = addItem(tipi[i % tipi.length], { x: 150 + (i % 10) * 110, y: 150 + Math.floor(i / 10) * 110 }, true); if (it) { it.x = 150 + (i % 10) * 110; it.y = 150 + Math.floor(i / 10) * 110; } }
  const altri = ["wedge", "mixer", "parluci", "astamic", "flightcase", "stagebox", "dimono", "americana"];
  for (let i = 0; i < 80; i++) { const x = 100 + (i % 16) * 80, y = 760 + Math.floor(i / 16) * 18, it = addItem(altri[i % altri.length], { x, y }, true); if (it) { it.x = x; it.y = y; } }
  fit(); render(); sel = null; selSet = {};
});
await p.waitForTimeout(500);
const tempo = async (sel1) => p.evaluate(async (sel1) => {
  const raf = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  if (sel1) { state.items.forEach((x) => (selSet[x.id] = true)); sel = state.items[0].id; } else { sel = null; selSet = {}; }
  render(); await raf();
  const t0 = performance.now(), N = 10;
  for (let i = 0; i < N; i++) { const w = 1200 + (i % 2) * 200; fitTo(700 - w / 2, 450 - w * 0.31, 700 + w / 2, 450 + w * 0.31); aderisciSelezionePresto(); await raf(); }
  return (performance.now() - t0) / N;
}, sel1);
const t0m = await tempo(false), t1m = await tempo(true);
await p.addStyleTag({ content: ".sag-cont{display:none!important}", id: "sp-test-nocont" }).then(() => p.waitForTimeout(100));
const t2m = await tempo(true);   /* stessi 60 selezionati, filtro spento: quanto pesa il solo contorno */
await p.evaluate(() => document.querySelectorAll("style").forEach((s) => { if (s.textContent === ".sag-cont{display:none!important}") s.remove(); }));
console.log("   (stessi 60 selezionati col filtro sempre spento: " + t2m.toFixed(1) + " ms → il contorno costa " + (t1m - t2m).toFixed(1) + " ms a fotogramma di zoom in Chromium headless senza GPU)");
await p.waitForTimeout(400);   /* a riposo i contorni sono tornati */
const nm = await p.evaluate(() => svg.querySelectorAll("#layItems .item.sag.selected").length);
const acc = await p.evaluate(() => [...svg.querySelectorAll("#layItems .item.sag.selected .sag-cont")].filter((u) => getComputedStyle(u).display !== "none").length);
ok(acc === nm, "a riposo tutti i " + nm + " contorni sono accesi (" + acc + ")");
console.log("   60 musicisti: " + nm + " con contorno · per fotogramma di zoom (render+misura): " + t0m.toFixed(1) + " ms senza selezione, " + t1m.toFixed(1) + " ms tutti selezionati");
ok(nm >= 130, "Seleziona tutto: " + nm + " oggetti con il contorno (60 musicisti + 80 altri)");
ok(t1m < t0m * 1.25, "con 60 contorni lo zoom non rallenta in modo visibile (" + t1m.toFixed(1) + " ms contro " + t0m.toFixed(1) + " ms senza selezione; soglia +25 %)");
const tSel = await p.evaluate(async () => { const raf = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); sel = null; selSet = {}; render(); await raf();
  const t = performance.now(); state.items.forEach((x) => (selSet[x.id] = true)); sel = state.items[0].id; render(); await raf(); return performance.now() - t; });
console.log("   «Seleziona tutto» a riposo (render + 2 fotogrammi con 60 filtri): " + tSel.toFixed(0) + " ms");
ok(tSel < 1500, "Seleziona tutto con 60 musicisti: " + tSel.toFixed(0) + " ms (soglia 1500 ms)");
function eqq(a, e, m) { ok(a === e, m + (a === e ? "" : " (preso: " + a + ", atteso: " + e + ")")); }
const errori = p.__err.filter((e) => !/Failed to load resource/.test(e));   /* le risorse esterne il banco le blocca di proposito */
ok(errori.length === 0, "nessun errore in console" + (errori.length ? ": " + errori.slice(0, 3).join(" | ") : ""));
await ctx.close(); await b.close();
console.log(ko ? "✗ " + ko + " FALLITI su " + n : "✓ TUTTI VERDI — " + n + " prove");
process.exit(ko ? 1 : 0);
