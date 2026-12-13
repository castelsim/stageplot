/* Banco nel browser: correzioni CSS dopo la rilettura Opus di #290 (13/12/2026). FUORI dalla CI (come pulsanti.mjs).
   Uso: node test/e2e-esporta/correzioni.mjs [cartella-schermate]   (SP_ROOT=<albero> per provare un altro albero, es. main)
   1) telefono 390×844, «Opzioni» aperte: «Cosa cambia» tiene bordo, sfondo e margine di .pdf-diff; «Altre opzioni» tiene il rientro laterale (12 px) di main;
   2) computer, tema chiaro e scuro: «Copia testo» e le voci di «Altri file» si distinguono dal pannello (sfondo diverso e bordo). */
import { chromium, pagina, monta } from "./comune.mjs";
import { mkdirSync } from "node:fs";
const OUT = process.argv.slice(2).find((a) => !a.startsWith("--")); if (OUT) mkdirSync(OUT, { recursive: true });
let n = 0, ko = 0; const ok = (c, m) => { n++; if (!c) ko++; console.log((c ? "  ok  " : "  KO  ") + m); };
const b = await chromium.launch();
async function scena(p) {
  await monta(p, "base");
  await p.evaluate(() => { document.querySelectorAll(".modal").forEach((m) => (m.hidden = true));
    state.versione = 3; state.storico = [{ f: STORICO_FORMATO, v: 2, at: "2026-12-01T10:00:00.000Z", r: riassuntoDocumento() }];
    const it = addItem("wedge", { x: 500, y: 700 }, true); if (it) Object.assign(it, { x: 500, y: 700 }); fit(); render(); window.openPdfExportModal(); });
  await p.waitForTimeout(700);
}
const rgb = (s) => (s.match(/[\d.]+/g) || []).map(Number);
const trasp = (s) => { const c = rgb(s); return c.length === 4 && c[3] === 0; };
/* telefono */
{
  const { ctx, p } = await pagina(b, [390, 844, true]); await scena(p);
  await p.evaluate(() => document.getElementById("m1OpzBtn").click()); await p.waitForTimeout(400);
  const m = await p.evaluate(() => { const g = (s) => { const e = document.querySelector(s); const c = getComputedStyle(e); return { bordo: parseFloat(c.borderTopWidth), sfondo: c.backgroundColor, mT: parseFloat(c.marginTop), pT: parseFloat(c.paddingTop), pL: parseFloat(c.paddingLeft) }; };
    return { diff: g("#pdfDiff"), altre: g("#pdfAltre"), altreIn: g("#pdfAltre .px-altre-in"), diffIn: g("#pdfDiff .px-altre-in") }; });
  ok(m.diff.bordo >= 1 && !trasp(m.diff.sfondo) && m.diff.mT >= 8 && m.diff.pL >= 10, "telefono: «Cosa cambia» ha bordo (" + m.diff.bordo + "), sfondo (" + m.diff.sfondo + "), margine (" + m.diff.mT + ") e rientro (" + m.diff.pL + ") come .pdf-diff");
  ok(m.altre.bordo === 0 && m.altre.mT === 0, "telefono: «Altre opzioni» resta senza riquadro (bordo " + m.altre.bordo + ")");
  ok(m.altreIn.pL === 12, "telefono: il contenuto di «Altre opzioni» tiene i 12 px di rientro di main (" + m.altreIn.pL + ")");
  ok(m.diffIn.pL === 0, "telefono: dentro «Cosa cambia» nessun rientro doppio (" + m.diffIn.pL + ")");
  if (OUT) { await p.screenshot({ path: OUT + "/telefono_390.png" }); }
  ok(p.__err.length === 0, "telefono: console pulita " + p.__err.join(" | "));
  await ctx.close();
}
/* computer, chiaro e scuro */
for (const dark of [false, true]) for (const [w, h] of [[1440, 900]]) {
  const T = dark ? "scuro" : "chiaro";
  const { ctx, p } = await pagina(b, [w, h, false], { dark }); await scena(p);
  if (dark) await p.evaluate(() => document.body.classList.add("dark"));
  for (const [id, sel, nome] of [["pdfDiff", "#pdfDiffCopia", "Copia testo"], ["pdfAltriFile", "#pdfAltriPannello .pdf-altri-voce>.btn", "voci di «Altri file»"]]) {
    await p.evaluate((id) => { document.querySelectorAll("#pdfModal details.px-altre[open]").forEach((d) => (d.open = false)); document.querySelector("#" + id + ">summary").click(); }, id); await p.waitForTimeout(150);
    const r = await p.evaluate(([sel, id]) => { const e = document.querySelector(sel), pan = document.querySelector("#" + id + " .px-altre-in"); const c = getComputedStyle(e);
      return { sfondo: c.backgroundColor, bordo: parseFloat(c.borderTopWidth), bordoCol: c.borderTopColor, pannello: getComputedStyle(pan).backgroundColor }; }, [sel, id]);
    ok(r.sfondo !== r.pannello && r.bordo >= 1 && r.bordoCol !== r.pannello, T + ": «" + nome + "» si distingue dal pannello (sfondo " + r.sfondo + " contro " + r.pannello + ", bordo " + r.bordo + "px " + r.bordoCol + ")");
    if (OUT) await p.screenshot({ path: OUT + "/computer_" + w + "_" + T + "_" + id + ".png" });
  }
  ok(p.__err.length === 0, T + ": console pulita " + p.__err.join(" | "));
  await ctx.close();
}
await b.close();
console.log("\n" + (ko ? "KO " + ko + " su " + n : "TUTTE VERDI " + n + "/" + n)); process.exit(ko ? 1 : 0);
