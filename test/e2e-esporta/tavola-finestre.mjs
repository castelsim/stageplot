/* Banco di prova nel browser: LE FINESTRE NELLA VESTE «TAVOLA» (26/12), chiaro e scuro, computer e telefono; e la barra del link condiviso.
   Un fondo solo per finestra, pulsanti secondari che si vedono, testo al centro del pulsante, pulsanti della stessa riga alti uguale,
   numeri degli organici incolonnati, testo leggibile (AA). Uso: node test/e2e-esporta/tavola-finestre.mjs */
import { chromium, pagina, monta } from "./comune.mjs";
let ko = 0, n = 0; const ok = (c, m) => { n++; if (!c) { ko++; console.log("  ✗", m); } };
const LINK = "/get-shared-project", TOKEN = "c0nd1v150c0nd1v150c0nd1v1500000";
const FINESTRE = [
  ["archi", () => (document.getElementById("stringModal").hidden = false)], ["orchestra", () => (document.getElementById("orchModal").hidden = false)],
  ["ottoni", () => (document.getElementById("ottoniModal").hidden = false)], ["stage box", () => (document.getElementById("cabModal").hidden = false)],
  ["render", () => (document.getElementById("renderModal").hidden = false)], ["csv", () => openCsvExport()], ["misure", () => showStageSizeModal()],
  ["anello", () => apriAnello()], ["conferma", () => { confirmDialog({ title: "Titolo di prova", msg: "Testo di prova.", ok: "Conferma", danger: true }); }],
];
/* conti sul colore: composizione dei fondi trasparenti fino al primo pieno, poi contrasto WCAG */
const AIUTI = () => {
  const rgb = (s) => { const m = (s.match(/[\d.]+/g) || [0, 0, 0, 0]).map(Number); return [m[0], m[1], m[2], m.length > 3 ? m[3] : 1]; };
  const lum = (c) => { const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)); return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const sopra = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
  const fondo = (e) => { const pila = []; for (let x = e; x; x = x.parentElement) { const c = rgb(getComputedStyle(x).backgroundColor); if (c[3] > 0) pila.push(c); if (c[3] === 1) break; } return pila.reverse().reduce((b, a) => sopra(a, b), [255, 255, 255, 1]); };
  const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const vis = (e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 2 && r.height > 2 && c.visibility !== "hidden" && c.display !== "none"; };
  const testo = (e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); };
  window.__m = { rgb, fondo, cr, vis, testo, contrasto: (e) => cr(sopra(rgb(getComputedStyle(e).color), fondo(e)), fondo(e)) };
};
const FINESTRA = () => {
  const M = window.__m, W = [...document.querySelectorAll(".modal:not([hidden]),[id$=Modal]")].filter((e) => M.vis(e) && getComputedStyle(e).position === "fixed").pop();
  if (!W) return null;
  const scheda = [...W.querySelectorAll("*")].find((e) => M.rgb(getComputedStyle(e).backgroundColor)[3] === 1 && e.getBoundingClientRect().width > 150);
  const bt = [...W.querySelectorAll(".btn")].filter(M.vis), num = [...W.querySelectorAll(".ogrid input")].filter(M.vis).map((e) => e.getBoundingClientRect());
  const nome = (e) => e.id || e.textContent.trim().slice(0, 24);
  const righe = {}; for (const e of bt) { const r = e.getBoundingClientRect(); (righe[Math.round((r.top + r.bottom) / 2)] = righe[Math.round((r.top + r.bottom) / 2)] || []).push([nome(e), r.height, e.parentElement]); }
  return {
    fondo: getComputedStyle(scheda).backgroundColor, surface: (() => { const x = document.createElement("i"); x.style.background = "var(--surface)"; W.appendChild(x); const c = getComputedStyle(x).backgroundColor; x.remove(); return c; })(),
    /* si vede se il fondo stacca dalla finestra o se ha un filo che stacca */
    persi: bt.filter((e) => { const c = getComputedStyle(e), f = M.fondo(e.parentElement), filo = c.boxShadow !== "none" ? M.rgb(c.boxShadow) : parseFloat(c.borderTopWidth) ? M.rgb(c.borderTopColor) : null; return M.cr(M.fondo(e), f) < 1.6 && !(filo && M.cr(filo, f) >= 1.25); }).map(nome),
    storti: bt.filter((e) => e.childElementCount === 0).map((e) => { const r = e.getBoundingClientRect(), t = M.testo(e); return [nome(e), (t.left + t.right - r.left - r.right) / 2]; }).filter(([, d]) => Math.abs(d) > 1),
    altezze: Object.values(righe).filter((g) => g.length > 1 && g.every((x) => x[2] === g[0][2]) && Math.max(...g.map((x) => x[1])) - Math.min(...g.map((x) => x[1])) > 1).map((g) => g.map((x) => x[0] + " " + x[1].toFixed(1)).join(" / ")),
    colonne: new Set(num.map((r) => Math.round(r.right))).size, passi: new Set(num.map((r) => Math.round(r.width) + "×" + Math.round(r.height))).size, numeri: num.length,
    chiari: [...W.querySelectorAll("h3,p,label,small,b,.btn,.csvfmt")].filter((e) => M.vis(e) && e.textContent.trim() && !e.disabled).map((e) => [nome(e), M.contrasto(e)]).filter(([, c]) => c < 4.5).map(([a, c]) => a + " " + c.toFixed(2)),
  };
};
const LETTORE = () => {
  const M = window.__m, B = document.getElementById("viewBar"), h = B.getBoundingClientRect().height;
  return { h, avviso: document.getElementById("viewPiuRecente").getBoundingClientRect().top, bt: ["viewPdf", "viewCopy"].map((i) => { const e = document.getElementById(i), r = e.getBoundingClientRect(), c = getComputedStyle(e), f = M.fondo(B), filo = c.boxShadow !== "none" ? M.rgb(c.boxShadow) : null;
    const misto = filo && [0, 1, 2].map((k) => filo[k] * filo[3] + f[k] * (1 - filo[3])); return { i, testo: M.contrasto(e), stacco: Math.max(M.cr(M.fondo(e), f), misto ? M.cr(misto, f) : 1), h: r.height, y: (r.top + r.bottom) / 2 }; }),
    invito: M.vis(document.querySelector("#viewBar .vb-cta")) ? M.contrasto(document.querySelector("#viewBar .vb-cta")) : 99 };
};
const b = await chromium.launch();
await Promise.all([[1440, 900, false], [390, 844, true]].flatMap((v) => [false, true].map(async (dark) => {
  const dove = `${v[0]} ${dark ? "scuro" : "chiaro"}`, { ctx, p } = await pagina(b, v, { dark });
  await p.goto("https://stageplot.it/app/?veste=tavola&lang=it", { waitUntil: "load" }); await p.waitForTimeout(1500);
  await p.evaluate(() => document.querySelectorAll(".modal").forEach((m) => (m.hidden = true))); await monta(p, "base", "Prova"); await p.evaluate(() => (document.getElementById("pdfModal").hidden = true)); await p.evaluate(AIUTI);
  ok(await p.evaluate(() => document.documentElement.classList.contains("veste-tavola")), dove + ": veste accesa");
  ok(await p.evaluate(() => document.body.classList.contains("dark")) === dark, dove + ": il tema è quello detto");
  const doc = await p.evaluate(() => JSON.parse(docToJSON()));
  for (const [nome, apri] of FINESTRE) {
    await p.evaluate(apri); await p.waitForTimeout(350); await p.mouse.move(2, 2);
    const r = await p.evaluate(FINESTRA), d = `${dove} · ${nome}`;
    ok(!!r, d + ": la finestra si apre"); if (r) {
      ok(r.fondo === r.surface, `${d}: fondo ${r.fondo}, atteso ${r.surface}`);
      ok(!r.persi.length, d + ": pulsanti che non si vedono: " + r.persi.join(" · "));
      ok(!r.storti.length, d + ": testo fuori centro: " + JSON.stringify(r.storti));
      ok(!r.altezze.length, d + ": pulsanti della stessa riga alti diversi: " + r.altezze.join(" · "));
      ok(!r.chiari.length, d + ": contrasto sotto 4,5: " + r.chiari.join(" · "));
      if (r.numeri) { ok(r.colonne <= 2, `${d}: numeri su ${r.colonne} colonne`); ok(r.passi === 1, d + ": campi dei numeri di misure diverse"); }
    }
    await p.keyboard.press("Escape"); await p.evaluate(() => document.querySelectorAll(".modal").forEach((m) => (m.hidden = true))); await p.waitForTimeout(120);
  }
  /* il link condiviso: la barra è scura anche in chiaro, i comandi si devono vedere in tutti e due i temi */
  await ctx.route((u) => u.pathname.endsWith(LINK), (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ kind: "project", title: "Concerto di prova", data: doc, venue_image: null, piuRecente: true }) }));
  await p.goto("https://stageplot.it/app/?veste=tavola&view=" + TOKEN, { waitUntil: "load" }); await p.waitForFunction(() => document.body.classList.contains("viewmode") && !document.getElementById("viewPdf").hidden, null, { timeout: 15000 }); await p.waitForTimeout(400);
  await p.evaluate(AIUTI); const l = await p.evaluate(LETTORE), d = dove + " · link";
  ok(l.h <= l.avviso, `${d}: la barra (${l.h}) copre l'avviso che parte a ${l.avviso}`); ok(l.invito >= 4.5, `${d}: invito a contrasto ${l.invito.toFixed(2)}`);
  for (const x of l.bt) { ok(x.testo >= 4.5, `${d}: ${x.i} testo a ${x.testo.toFixed(2)}`); ok(x.stacco >= 3, `${d}: ${x.i} non si distingue dalla barra (${x.stacco.toFixed(2)})`); }
  ok(Math.abs(l.bt[0].h - l.bt[1].h) <= 1 && Math.abs(l.bt[0].y - l.bt[1].y) <= 1, d + ": i due comandi alti uguale e in riga " + JSON.stringify(l.bt.map((x) => [x.h, x.y])));
  await ctx.close();
})));
await b.close(); console.log(ko ? `KO ${ko} su ${n}` : `ok ${n} controlli`); process.exit(ko ? 1 : 0);
