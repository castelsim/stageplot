/* Banco di prova nel browser: LA TESTATA NELLA VESTE «TAVOLA» (26/12). I comandi senza dicitura sono al centro della barra,
   i valori con la dicitura sopra stanno tutti sulla stessa riga, lo stato non tocca il filetto in fondo.
   Uso: node test/e2e-esporta/tavola-testata.mjs */
import { chromium, pagina, monta } from "./comune.mjs";
let ko = 0, n = 0; const ok = (c, m) => { n++; if (!c) { ko++; console.log("  ✗", m); } };
const b = await chromium.launch();
for (const w of [1024, 1280, 1440]) for (const dark of [false, true]) for (const piena of [false, true]) {
  const { ctx, p } = await pagina(b, [w, 800, false], { dark });
  await p.goto("https://stageplot.it/app/?veste=tavola", { waitUntil: "load" }); await p.waitForTimeout(1500);
  await p.evaluate(() => document.querySelectorAll(".modal").forEach((m) => (m.hidden = true)));
  if (piena) await monta(p, "base", "Concerto");
  await p.waitForTimeout(600);
  const r = await p.evaluate(() => {
    const h = document.querySelector("header"), H = h.getBoundingClientRect(), filo = H.bottom - parseFloat(getComputedStyle(h).borderBottomWidth), c = (H.top + filo) / 2;
    const vedi = (q) => [...h.querySelectorAll(q)].filter((e) => e.getBoundingClientRect().width && getComputedStyle(e).visibility !== "hidden");
    const scarto = (e) => { const x = e.getBoundingClientRect(); return (x.top + x.bottom) / 2 - c; };
    const nome = (e) => e.id || String(e.getAttribute("class") || e.tagName);
    return {
      veste: document.documentElement.classList.contains("veste-tavola"),
      senza: vedi(".brand a, #fileBtn, #helpBtn, #bTheme, #bUndo, #bRedo, #bFit, .hdr-actions button, #pdpTabs").map((e) => [nome(e), scarto(e)]),
      valori: vedi("#titolo, #evChip, #variantBar .alt-btn, #projStatus, .snapwrap select").map((e) => [nome(e), scarto(e)]),
      stato: vedi("#projStatus, #docState > *").map((e) => [nome(e), filo - e.getBoundingClientRect().bottom]),
    };
  });
  const dove = `${w} ${dark ? "scuro" : "chiaro"} ${piena ? "con palco" : "vuoto"}`;
  ok(r.veste, dove + ": veste accesa");
  ok(r.senza.length >= 7, dove + ": i comandi senza dicitura ci sono (" + r.senza.length + ")");
  for (const [e, d] of r.senza) ok(Math.abs(d) <= 1, `${dove}: ${e} fuori centro di ${d.toFixed(1)} px`);
  const righe = r.valori.map((v) => v[1]);
  ok(Math.max(...righe) - Math.min(...righe) <= 1, dove + ": valori non in riga " + JSON.stringify(r.valori));
  for (const [e, d] of r.stato) ok(d >= 4, `${dove}: ${e} a ${d.toFixed(1)} px dal filetto`);
  ok(!p.__err.length, dove + ": errori " + p.__err.join(" · "));
  await ctx.close();
}
await b.close();
console.log(ko ? `✗ ${ko} su ${n}` : `✓ ${n} controlli`);
process.exit(ko ? 1 : 0);
