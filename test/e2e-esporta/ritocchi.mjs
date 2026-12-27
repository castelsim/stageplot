/* Ritocchi del 27/12: Render 3D leggibile sul telefono. Playwright da STAGEPLOT/review, albero servito come stageplot.it, rete bloccata, progetto sintetico.
   Uso: node test/e2e-esporta/ritocchi.mjs [cartella-schermate]   (SP_ROOT=<albero> per provare un altro albero) */
import { chromium, pagina } from "./comune.mjs";
import { mkdirSync } from "node:fs";
const OUT = process.argv[2]; if (OUT) mkdirSync(OUT, { recursive: true });
let n = 0, ko = 0; const ok = (c, m) => { n++; if (!c) ko++; console.log((c ? "  ok  " : "  KO  ") + m); };
const b = await chromium.launch();

/* 1. Render 3D: la voce scelta (anche la più lunga di ogni tendina) ci sta per intero */
for (const lang of ["it", "en"]) for (const w of [360, 390]) {
  const { ctx, p } = await pagina(b, [w, 740, true]);
  if (lang === "en") { await p.goto("https://stageplot.it/app/?lang=en", { waitUntil: "load" }); await p.waitForTimeout(2000); }
  await p.evaluate(() => { document.querySelectorAll(".modal").forEach((m) => (m.hidden = true)); document.getElementById("renderModal").hidden = false; });
  await p.waitForTimeout(300);
  const tagliate = await p.evaluate(() => [...document.querySelectorAll("#renderOpts select")].flatMap((s) => { const st = getComputedStyle(s), c = document.createElement("canvas").getContext("2d"); c.font = st.fontWeight + " " + st.fontSize + " " + st.fontFamily;
    const largo = Math.max(...[...s.options].map((o) => c.measureText(o.textContent).width)), dentro = s.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight) - 20;   /* 20: la freccia */
    return largo > dentro + 0.5 ? [s.id + " " + Math.round(largo) + ">" + Math.round(dentro)] : []; }));
  ok(tagliate.length === 0, w + " " + lang + ": Render 3D, nessuna tendina con la voce tagliata " + tagliate.join(", "));
  const basse = await p.evaluate(() => [...document.querySelectorAll("#renderOpts select, #renderModal button")].filter((e) => e.getClientRects().length && e.getBoundingClientRect().height < 44).map((e) => (e.id || e.tagName) + " " + Math.round(e.getBoundingClientRect().height)));
  ok(basse.length === 0, w + " " + lang + ": Render 3D, tendine e bottoni da almeno 44 px " + basse.join(", "));
  if (OUT) await p.screenshot({ path: OUT + "/render3d_" + w + "_" + lang + ".png" });
  await ctx.close();
}
await b.close();
console.log((ko ? "KO " + ko + " su " + n : "TUTTE VERDI " + n + "/" + n)); process.exit(ko ? 1 : 0);
