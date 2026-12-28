/* Veste «Tavola», colonna destra: liste tecniche Input, Output, Elettrico, Luci su un palco pieno (27/12/2026).
   La testata della lista Input è controllata anche con la grafica di prima: lì i due pulsanti uscivano dal pannello. */
import { chromium, pagina } from "./comune.mjs";
import { AIUTI } from "./tavola-comune.mjs";
let n = 0; const ko = []; const ok = (v, t) => { n++; if (!v) { ko.push(t); console.log("  ✗ " + t); } };
const b = await chromium.launch();
const TIPI = ["batteria", "gtstand", "tastiera", "cantante", "wedge", "testamobile", "testamobile", "truss40", "arraylarge", "quadro", "stagebox", "mixer"];
const apriLista = (p, id) => p.evaluate(([id, tipi]) => { if (!state.items.length) tipi.forEach((t, i) => addItem(t, 150 + (i % 6) * 160, 150 + Math.floor(i / 6) * 300)); funzImposta({ tutto: true, liste: true }); apriListaDaRicerca(id); }, [id, TIPI]);
async function giro({ w, h, dark, veste }) {
  const { p, ctx } = await pagina(b, [w, h, w < 880], { dark }); await p.goto(`https://stageplot.it/app/?veste=${veste || "tavola"}&lang=it`, { waitUntil: "load" }); await p.waitForTimeout(1500);
  await p.evaluate(() => document.querySelectorAll(".modal").forEach((m) => (m.hidden = true))); await p.evaluate(AIUTI); const d0 = `${w} ${dark ? "scuro" : "chiaro"}${veste === "no" ? " grafica di prima" : ""}`;
  for (const id of ["cabin", "cabout", "elec", "luci"]) {
    await apriLista(p, id); await p.waitForTimeout(500); const d = d0 + " · " + id;
    const m = await p.evaluate(() => {
      const R = (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; }, body = document.querySelector(".layer-accbody"); if (!body) return null;
      const vis = (e) => e.getClientRects().length && e.offsetHeight > 0, figli = [...body.children].filter(vis), testa = body.previousElementSibling;
      const bar = body.querySelector(".cab-bar"), pezzi = bar ? [...bar.children].filter(vis) : [];
      const sopra = []; for (const a of pezzi) for (const c of pezzi) if (a !== c) { const A = R(a), C = R(c); if (Math.min(A.r, C.r) - Math.max(A.x, C.x) > 1 && Math.min(A.b, C.b) - Math.max(A.y, C.y) > 1) sopra.push(a.textContent.trim().slice(0, 16) + " × " + c.textContent.trim().slice(0, 16)); }
      const grp = body.querySelector("#cabRackSw"), righe = []; if (grp) { let g; for (const e of grp.children) { if (e.classList.contains("adv-lbl")) righe.push(g = { nome: e.textContent, y: [] }); else g.y.push(Math.round(R(e).y)); } }
      const chk = body.querySelector("label.layer-adv.chk"), inp = chk && chk.querySelector("input"); let testo = null; if (chk) { const r = document.createRange(); r.selectNodeContents([...chk.childNodes].find((x) => x.nodeType === 3 && x.textContent.trim())); testo = [...r.getClientRects()].map((q) => q.left); }
      const riga = body.querySelector(".patch-lite,.patch-row:not(.patch-hd)"), cavo = body.querySelector(".cab-one"), bc = cavo && getComputedStyle(cavo), nome = body.querySelector(".bus-add input"), lg = body.querySelector(".lg-row>span:last-child");
      return { veste: document.documentElement.classList.contains("veste-tavola"), primo: figli.length ? R(figli[0]).y - R(testa.closest(".layer-row,.lrow-wrap") || testa).b : 0, dist: figli.slice(1).map((e, i) => R(e).y - R(figli[i]).b), sx: figli.map((e) => R(e).x),
        bar: bar && { w: R(bar).r, pezzi: pezzi.map((e) => ({ t: e.textContent.trim(), r: R(e).r, taglio: e.scrollWidth - e.clientWidth })) }, sopra, righe, testo: testo && testo.map((x) => x - R(inp).r),
        filetto: riga && window.__m.contrasto ? getComputedStyle(riga).borderBottomColor : null, bordo: getComputedStyle(document.body).getPropertyValue("--border").trim(), cavo: bc && [bc.borderTopStyle, bc.borderRadius], nome: nome && R(nome).w, legenda: lg && window.__m.contrasto(lg),
        raggi: [...body.querySelectorAll(".bus-chip,.nopatch")].filter(vis).map((e) => getComputedStyle(e).borderRadius) }; });
    ok(m, d + ": la lista si apre"); if (!m) continue; ok(m.veste === (veste !== "no"), d + ": è la grafica che si voleva provare");
    if (id === "cabin") { ok(m.bar && m.bar.pezzi.length >= 4, d + ": testata con conteggio e due pulsanti"); ok(!m.sopra.length, d + ": testi uno sull'altro: " + m.sopra.join(", ")); for (const x of m.bar.pezzi) ok(x.r <= m.bar.w + 0.5 && x.taglio <= 1, `${d}: «${x.t}» esce dalla barra`); }
    if (veste === "no") continue;
    ok(m.primo >= 7.5, `${d}: il contenuto parte a ${m.primo.toFixed(1)} px dalla riga`); m.dist.forEach((x, i) => ok(x >= 7.5, `${d}: gruppo ${i + 2} a ${x.toFixed(1)} px da quello sopra`)); ok(Math.max(...m.sx) - Math.min(...m.sx) <= 1, `${d}: gruppi non a filo (${m.sx.map(Math.round).join(", ")})`);
    for (const g of m.righe) ok(new Set(g.y).size === 1 && g.y.length >= 3, `${d}: «${g.nome}» su ${new Set(g.y).size} righe`);
    if (m.testo) ok(Math.min(...m.testo) >= 7.5 && Math.max(...m.testo) - Math.min(...m.testo) <= 1, `${d}: testo dell'interruttore a ${m.testo.map((x) => x.toFixed(0)).join(", ")} px`);
    if (m.legenda != null) ok(m.legenda >= 4.5, `${d}: legenda a contrasto ${m.legenda.toFixed(2)}`); if (m.cavo) ok(m.cavo[0] === "solid" && m.cavo[1] !== "0px", `${d}: fulmine ${m.cavo}`); if (m.nome != null) ok(m.nome >= 120, `${d}: campo del nome largo ${m.nome}`);
    for (const r of m.raggi) ok(r === "3px", `${d}: raggio ${r}`);
    if (dark && m.filetto) { const l = m.filetto.match(/\d+/g).slice(0, 3).map(Number); ok(Math.max(...l) < 160, `${d}: filetto delle righe quasi bianco (${m.filetto})`); }
  }
  /* «Contatto» vuole l'account: qui bastano campo, riga e filetto con gli stili veri. Nello scuro il campo e il filetto erano bianchi */
  const cq = await p.evaluate(() => { const h = document.createElement("div"); h.innerHTML = '<input id="icQ" value="Prova"><input class="ic-i" value="Prova"><div class="ic-riga">Prova</div>'; document.body.appendChild(h); const [e, i, r] = h.children, n = (c) => c.match(/\d+/g).slice(0, 3).map(Number);
    const o = { cr: window.__m.contrasto(e), fondo: n(getComputedStyle(e).backgroundColor), riga: n(getComputedStyle(r).borderBottomColor), alti: [e.offsetHeight, i.offsetHeight] }; h.remove(); return o; });
  if (dark) { ok(cq.cr >= 4.5 && Math.max(...cq.fondo) < 90, `${d0}: campo della rubrica su ${cq.fondo}, contrasto ${cq.cr.toFixed(2)}`); ok(Math.max(...cq.riga) < 160, `${d0}: filetto della rubrica quasi bianco (${cq.riga})`); }
  if (veste !== "no") {
    if (dark) { const sel = await p.evaluate(() => { const g = getComputedStyle(document.getElementById("catSearch"), "::selection"), n = window.__m.rgb; return [window.__m.cr(n(g.color), n(g.backgroundColor)), n(g.backgroundColor)[3]]; }); ok(sel[0] >= 4.5 && sel[1] === 1, `${d0}: testo selezionato: contrasto ${sel[0].toFixed(2)}, fondo deciso dalla veste: ${sel[1] === 1}`); }
    if (w < 880) ok(Math.min(...cq.alti) >= 40, `${d0}: campi del contatto alti ${cq.alti} px`);
    /* progetto bloccato: spento ma leggibile (era a 0,55: contrasto 2,4) */
    const op = await p.evaluate(() => { document.body.classList.add("proj-ro"); const o = ["catalog", "props"].map((i) => +getComputedStyle(document.getElementById(i)).opacity); document.body.classList.remove("proj-ro"); return o; });
    ok(op.every((x) => x >= 0.8 && x < 1), `${d0}: progetto bloccato a opacità ${op}`);
    if (w >= 880) for (const l of [881, 1024, 1100, 1440]) { await p.setViewportSize({ width: l, height: h }); await p.waitForTimeout(250); const tagli = await p.evaluate(() => [...document.querySelectorAll("#catalog .cat-name")].filter((e) => e.clientWidth && e.scrollWidth > e.clientWidth).map((e) => e.textContent)); ok(!tagli.length, `${d0}: a ${l} px categorie tagliate: ${tagli}`); }
  }
  ok(!p.__err.filter((e) => !/Failed to load|ERR_|net::/.test(e)).length, d0 + ": errori: " + p.__err.join(" | ").slice(0, 200)); await ctx.close();
}
await Promise.all([{ w: 1440, h: 900 }, { w: 1440, h: 900, dark: true }, { w: 390, h: 844, dark: true }, { w: 390, h: 844 }, { w: 1440, h: 900, veste: "no" }].map(giro));
await b.close(); console.log(ko.length ? `KO ${ko.length} su ${n}` : `ok ${n} controlli`); process.exit(ko.length ? 1 : 0);
