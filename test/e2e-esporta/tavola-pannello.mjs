/* Banco di prova nel browser: PANNELLO ELEMENTO, PANNELLI DI DESTRA E CATALOGO NELLA VESTE «TAVOLA» (26/12), chiaro e scuro, computer e telefono.
   Etichetta, cursore e valore sulla stessa riga; pulsanti secondari che si vedono e scritte che non toccano i bordi; pulsanti della stessa riga alti uguale;
   nessun titolo senza niente sotto; testo leggibile (AA); in scuro gli oggetti neri del catalogo si vedono. Uso: node test/e2e-esporta/tavola-pannello.mjs */
import { chromium, pagina, monta } from "./comune.mjs";
import { AIUTI } from "./tavola-comune.mjs";
let ko = 0, n = 0; const ok = (c, m) => { n++; if (!c) { ko++; console.log("  ✗", m); } };
const ELEMENTI = ["cantante", "pedana", "dimono", "testo", "forma", "stagebox", "tastiera"];
const PANNELLI = [["scelta multipla", () => { selectMany(state.items.slice(0, 3).map((i) => i.id)); render(); }], ["palco", () => toggleStageEdit()], ["planimetria", () => toggleVenueEdit()],
  ["area di stampa", () => toggleFrameEdit()], ["punti di ripristino", () => toggleVersionEdit()], ["scaletta", () => toggleScaletta()], ["cambi", () => toggleCambi()]];
const MISURA = () => {
  const M = window.__m, P = document.getElementById("props"), v = (q) => [...P.querySelectorAll(q)].filter((e) => M.vis(e) && !e.closest("[hidden]")), nome = (e) => e.id || e.textContent.trim().slice(0, 24), cy = (e) => { const r = e.getBoundingClientRect(); return (r.top + r.bottom) / 2; };
  const bt = v(".btn, .chips button, .blkchip").filter((e) => !e.disabled), righe = {};
  for (const e of bt) { const k = [...P.querySelectorAll("*")].indexOf(e.parentElement) + ":" + Math.round(cy(e)); (righe[k] = righe[k] || []).push(e); }
  const orfani = v("#selProps .pgrp, #selProps .pdetails, #selProps .pnest").filter((g) => [...g.children].every((k) => k.matches("summary, .pgh, h4") || !(g.matches(".chiusa") ? k.getClientRects().length : M.vis(k))))   /* sezione chiusa: il contenuto non si vede ma ci deve essere */.map(nome);
  return {
    storte: v("#selProps .sldrow").map((r) => { const s = r.querySelector("input[type=range]"); return s && M.vis(s) ? [...r.querySelectorAll("label, output")].filter(M.vis).map((e) => [nome(e), cy(e) - cy(s)]) : []; }).flat().filter(([, d]) => Math.abs(d) > 1),
    persi: bt.filter((e) => { const c = getComputedStyle(e), f = M.fondo(e.parentElement), fili = [c.boxShadow !== "none" ? M.rgb(c.boxShadow.match(/rgba?\([^)]*\)/)[0]) : null, parseFloat(c.borderTopWidth) ? M.rgb(c.borderTopColor) : null].filter((x) => x && x[3] > 0.5); return M.cr(M.fondo(e), f) < 1.6 && !fili.some((x) => M.cr(x, f) >= 1.3); }).map(nome),
    attaccati: bt.filter((e) => e.childElementCount === 0 && getComputedStyle(e).whiteSpace !== "normal").map((e) => { const r = e.getBoundingClientRect(), t = M.testo(e); return [nome(e), Math.min(t.left - r.left, r.right - t.right)]; }).filter(([, d]) => d < 3).map(([a, d]) => a + " " + d.toFixed(1)),
    altezze: Object.values(righe).filter((g) => g.length > 1).map((g) => g.map((e) => e.getBoundingClientRect().height)).filter((h) => Math.max(...h) - Math.min(...h) > 1).length,
    orfani, pallidi: v("h3, h4, label, small, b, p, .hint, .btn, .chips button, .layer-name, .layer-actbadge, .layer-cnt").filter((e) => e.textContent.trim() && !e.disabled && !e.closest("[disabled]")).map((e) => [nome(e), M.contrasto(e)]).filter(([, c]) => c < 4.5).map(([a, c]) => a + " " + c.toFixed(2)),
  };
};
const b = await chromium.launch();
await Promise.all([[1440, 900, false], [390, 844, true]].flatMap((v) => [false, true].map(async (dark) => {
  const dove = `${v[0]} ${dark ? "scuro" : "chiaro"}`, { ctx, p } = await pagina(b, v, { dark });
  await p.goto("https://stageplot.it/app/?veste=tavola&lang=it", { waitUntil: "load" }); await p.waitForTimeout(1500);
  await p.evaluate(() => document.querySelectorAll(".modal").forEach((m) => (m.hidden = true))); await monta(p, "base", "Prova"); await p.evaluate(() => (document.getElementById("pdfModal").hidden = true)); await p.evaluate(AIUTI);
  ok(await p.evaluate(() => document.documentElement.classList.contains("veste-tavola")), dove + ": veste accesa");
  ok(await p.evaluate(() => document.body.classList.contains("dark")) === dark, dove + ": il tema è quello detto");
  const guarda = async (nome) => {
    await p.waitForTimeout(250); await p.mouse.move(2, 2); const r = await p.evaluate(MISURA), d = `${dove} · ${nome}`;
    ok(!r.storte.length, d + ": etichetta o valore fuori dalla riga del cursore: " + JSON.stringify(r.storte)); ok(!r.persi.length, d + ": pulsanti che non si vedono: " + r.persi.join(" · "));
    ok(!r.attaccati.length, d + ": scritta attaccata al bordo del pulsante: " + r.attaccati.join(" · ")); ok(!r.altezze, `${d}: ${r.altezze} righe con pulsanti alti diversi`);
    ok(!r.orfani.length, d + ": titolo senza niente sotto: " + r.orfani.join(" · ")); ok(!r.pallidi.length, d + ": contrasto sotto 4,5: " + r.pallidi.join(" · "));
  };
  await guarda("liste");
  for (const t of ELEMENTI) {
    ok(await p.evaluate((t) => { addItem(t, { x: 600, y: 400 }); selectOne(state.items[state.items.length - 1].id); render(); if (window.matchMedia("(max-width:880px)").matches) document.body.classList.add("props-expanded"); return !!sel; }, t), dove + ": aggiunto " + t);
    await guarda(t);
  }
  for (const [nome, apri] of PANNELLI) { await p.evaluate(apri); await guarda(nome); await p.evaluate(nome === "scelta multipla" ? () => { selectOne(null); render(); } : apri); }
  if (dark) {
    if (v[2]) await p.evaluate(() => document.getElementById("catalog").classList.add("open"));
    await p.evaluate(() => { const c = document.getElementById("catSearch"); c.value = "mic"; c.dispatchEvent(new Event("input", { bubbles: true })); }); await p.waitForTimeout(400);
    const m = await p.evaluate(() => [...document.querySelectorAll("#catResults .mini")].map((s) => [s.parentElement.textContent.trim().slice(0, 20), /^-/.test(s.getAttribute("viewBox")), window.__m.fondo(s)]));  
    ok(m.some((x) => x[1]) && m.some((x) => !x[1]), dove + ": nel catalogo ci sono oggetti e funzioni");
    ok(m.every(([, ogg, f]) => ogg === f.slice(0, 3).every((c) => c > 180)), dove + ": oggetti su fondo chiaro, icone di funzione no: " + JSON.stringify(m.filter(([, o, f]) => o !== f.slice(0, 3).every((c) => c > 180)).slice(0, 3)));
  }
  await ctx.close();
})));
await b.close(); console.log(ko ? `KO ${ko} su ${n}` : `ok ${n} controlli`); process.exit(ko ? 1 : 0);
