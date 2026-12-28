/* Il logo nella finestra «Usa con Claude» è QUELLO della barra: stessa immagine e stessi colori calcolati, in chiaro, scuro e senza la veste
   (28/12/2026: la copia usciva con «.it» tutto blu). FUORI dalla CI, come gli altri banchi: node test/e2e-esporta/logo-usa-con-claude.mjs */
import { chromium, pagina } from "./comune.mjs";
const b = await chromium.launch(); let ko = 0;
for (const [nome, dark, veste] of [["chiaro", false, true], ["scuro", true, true], ["senza veste", false, false]]) {
  const { ctx, p } = await pagina(b, [1440, 900, false], { dark });
  if (!veste) await p.evaluate(() => document.documentElement.classList.remove("veste-tavola"));
  await p.evaluate(() => window.__openAgenteModal()); await p.waitForTimeout(600);
  const c = await p.evaluate(() => { const f = (q) => { const s = document.querySelector(q); return JSON.stringify([getComputedStyle(s).backgroundImage, [...s.children].map((e) => { const g = getComputedStyle(e); return g.display === "none" ? "nascosto" : g.fill; })]); };
    return { barra: f("h1.brand svg.brand-full"), finestra: f("#agModal .uc-marchio svg") }; });
  const uguali = c.barra === c.finestra; if (!uguali) ko++;
  console.log(uguali ? "  ✓" : "  ✗", nome, uguali ? "" : "\n    barra    " + c.barra + "\n    finestra " + c.finestra);
  await ctx.close();
}
await b.close(); process.exit(ko ? 1 : 0);
