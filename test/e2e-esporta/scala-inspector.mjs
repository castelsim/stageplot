/* Scala nell'inspector (22/12/2026): icona di lato, gradini (automatico o 1-8), larghezza rapida, riga di riepilogo, nel browser vero.
   FUORI dalla CI (come gli altri e2e dell'Esporta). Uso: node test/e2e-esporta/scala-inspector.mjs [cartella-schermate]
   Chromium e WebKit, a 1440 e a 390. Nessun dato vero: palco e pedana finti. */
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { pagina, VISTE } from "./comune.mjs";
const require = createRequire((process.env.REVIEW_DIR || homedir() + "/COWORK/STAGEPLOT/review") + "/package.json");
const { chromium, webkit } = require("playwright");
const out = process.argv[2] || ""; let falliti = 0; const ok = (c, m) => { console.log((c ? "✓ " : "✗ ") + m); if (!c) falliti++; };
/* E2E_SOLO_CHROMIUM=1 (lo mette ci.sh): in CI c'è solo Chromium, WebKit si prova sul Mac */
for (const [motore, B] of [["chromium", chromium], ["webkit", webkit]].filter(([m]) => !(process.env.E2E_SOLO_CHROMIUM && m !== "chromium"))) {
  const b = await B.launch();
  for (const nome of ["pc", "iphone"]) {
    const { ctx, p } = await pagina(b, VISTE[nome]); const et = motore + "-" + nome;
    await p.evaluate(() => {
      state.stage = { w: 1000, d: 700, blocks: [{ x: 0, y: 0, w: 1000, d: 700 }] }; recalcStageBBox(); state.items = [];
      const ped = addItem("pedana", { x: 500, y: 300 }, true); Object.assign(ped, { x: 500, y: 300, w: 200, d: 100, h: 60 });
      const s = addItem("scala", { x: 500, y: 395 }, true); Object.assign(s, { x: 500, y: 395 });
      window.__s = s.id; selectOne(s.id); fit(); render(); renderProps();
    });
    await p.waitForTimeout(500);
    if (nome === "iphone") {   /* sul telefono il pannello è un cassetto: si apre dalla linguetta dell'elemento scelto */
      await p.click("#mPeek", { timeout: 5000 }).catch(() => {}); await p.waitForTimeout(600);
      if (!(await p.evaluate(() => document.body.classList.contains("props-expanded")))) { await p.evaluate(() => document.body.classList.add("props-expanded")); await p.waitForTimeout(400); }
    }
    const vis = await p.evaluate(() => { const w = document.getElementById("pScalaWrap"); const r = w && w.getBoundingClientRect(); return w && getComputedStyle(w).display !== "none" && r.width > 0; });
    ok(vis, et + ": il blocco della scala è nel pannello");
    const opz = await p.evaluate(() => [...document.querySelectorAll("#pScalaNg option")].map((o) => o.textContent));
    ok(opz.length === 9 && /Automatico/.test(opz[0]) && opz[1] === "1 gradino" && opz[8] === "8 gradini", et + ": «Automatico» + 1-8 gradini: " + opz.join(" | "));
    ok(/^2 gradini \+ pedana · alzata 20 cm · lunga 60 cm$/.test(await p.evaluate(() => document.getElementById("pScalaRiep").textContent)), et + ": riepilogo automatico, h60");
    if (out) await p.screenshot({ path: out + "/scala-" + et + "-1-automatico.png" });
    await p.selectOption("#pScalaNg", "4"); await p.waitForTimeout(300);
    const r4 = await p.evaluate(() => { const s = state.items.find((x) => x.id === window.__s); return [s.ng, s.d, document.getElementById("pScalaRiep").textContent, document.getElementById("pScalaNg").value]; });
    ok(r4[0] === 4 && r4[1] === 120 && r4[3] === "4" && /^4 gradini \+ pedana · alzata 12 cm · lunga 120 cm$/.test(r4[2]), et + ": 4 gradini → ng 4, lunga 120: " + JSON.stringify(r4));
    await p.click('#pScalaRap button[title="100 cm"]'); await p.waitForTimeout(300);
    const w100 = await p.evaluate(() => { const s = state.items.find((x) => x.id === window.__s); return [s.w, document.querySelector('#pScalaRap button.on').textContent]; });
    ok(w100[0] === 100 && w100[1] === "100", et + ": scelta rapida 100 cm: " + JSON.stringify(w100));
    ok(await p.evaluate(() => (document.querySelector("#catalog button[data-mini-k='scala'] svg.mini, #catalog svg.mini") || {}).outerHTML.length > 0), et + ": catalogo con le miniature");
    if (out) await p.screenshot({ path: out + "/scala-" + et + "-2-quattro-gradini.png" });
    await p.selectOption("#pScalaNg", "0"); await p.waitForTimeout(300);
    ok(await p.evaluate(() => { const s = state.items.find((x) => x.id === window.__s); return s.ng === undefined && s.d === 60; }), et + ": «Automatico» toglie ng e rimette 60");
    const errV = p.__err.filter((m) => !/ERR_FAILED/.test(m)); ok(errV.length === 0, et + ": nessun errore nella pagina " + errV.slice(0, 2).join(" | "));
    await ctx.close();
  }
  await b.close();
}
console.log(falliti ? "✗ " + falliti + " falliti" : "✓ tutto ok"); process.exit(falliti ? 1 : 0);
