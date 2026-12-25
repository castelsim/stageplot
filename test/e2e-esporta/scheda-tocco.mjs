/* Banco FUORI dalla CI (N11_usa_3, 25/12/2026): tocco VERO della pastiglia «Scheda» sul telefono, Chromium e WebKit, 375 e 390 px.
   Criteri: la pastiglia risponde ai clic in ≥ 40 px di altezza (page.mouse.click su più punti); il titolo riceve ancora i suoi clic;
   il chip «Vista girata» riceve centro, angoli e punti dei bordi; nessuno scorrimento orizzontale. Uso: node test/e2e-esporta/scheda-tocco.mjs */
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { pagina, chromium } from "./comune.mjs";
const webkit = createRequire((process.env.REVIEW_DIR || homedir() + "/COWORK/STAGEPLOT/review") + "/package.json")("playwright").webkit;
let n = 0, ko = 0; const ok = (c, m) => { n++; if (!c) { ko++; console.log("  ✗", m); } else console.log("  ✓", m); };
for (const [bn, br] of [["chromium", chromium], ["webkit", webkit]]) {
  const b = await br.launch();
  for (const [w, h] of [[375, 667], [390, 844]]) {
    const { ctx, p } = await pagina(b, [w, h, true]);
    await p.evaluate(() => { document.querySelectorAll(".modal").forEach((m) => (m.hidden = true)); state.stage.w = 1200; state.stage.d = 800; render(); document.getElementById("mScheda").hidden = false; window.__c = { scheda: 0, chip: 0, titolo: 0 };
      document.getElementById("mScheda").addEventListener("click", (e) => { e.stopImmediatePropagation(); window.__c.scheda++; }, true);
      document.getElementById("mRotChip").addEventListener("click", (e) => { e.stopImmediatePropagation(); window.__c.chip++; }, true);
      document.getElementById("mTitle").addEventListener("click", () => window.__c.titolo++, true); });
    await p.waitForTimeout(500);
    const R = await p.evaluate(() => { const q = (id) => { const r = document.getElementById(id).getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; }; return { pill: q("mScheda"), chip: q("mRotChip"), titolo: q("mTitle"), sx: document.documentElement.scrollWidth - innerWidth }; });
    const clic = async (x, y, k) => { await p.evaluate(() => { window.__c = { scheda: 0, chip: 0, titolo: 0 }; }); await p.mouse.click(x, y); return (await p.evaluate(() => window.__c))[k]; };
    const tag = `${bn} ${w}×${h}`; const cx = (R.pill.l + R.pill.r) / 2;
    /* altezza reale di tocco: dal primo all'ultimo y (passo 1 px) in cui il clic arriva alla pastiglia */
    let ys = []; for (let y = Math.floor(R.pill.t) - 20; y <= Math.ceil(R.pill.b) + 30; y++) if ((await clic(cx, y, "scheda")) === 1) ys.push(y);
    const alt = ys.length ? ys[ys.length - 1] - ys[0] + 1 : 0;
    ok(alt >= 40, tag + ": la pastiglia risponde in " + alt + " px di altezza (y " + ys[0] + "-" + ys[ys.length - 1] + ", era 18)");
    ok((await clic(R.pill.l - 4, R.pill.t + 9, "scheda")) === 1 && (await clic(R.pill.r + 4, R.pill.t + 9, "scheda")) === 1, tag + ": risponde anche poco fuori dai lati");
    ok((await clic(R.titolo.l + 20, R.titolo.t + 10, "titolo")) === 1, tag + ": il titolo riceve ancora il suo clic");
    const c = R.chip, mx = (c.l + c.r) / 2, my = (c.t + c.b) / 2;
    const punti = { centro: [mx, my], "angolo alto-sx": [c.l + 9, c.t + 9], "angolo alto-dx": [c.r - 9, c.t + 9], "angolo basso-sx": [c.l + 9, c.b - 9], "angolo basso-dx": [c.r - 9, c.b - 9], "bordo alto sotto la pastiglia": [cx, c.t + 3], "bordo alto (sx)": [c.l + (c.r - c.l) * 0.2, c.t + 3], "bordo basso": [mx, c.b - 3], "bordo sinistro": [c.l + 3, my], "bordo destro": [c.r - 3, my] };
    for (const [nome, [x, y]] of Object.entries(punti)) ok((await clic(x, y, "chip")) === 1, tag + ": il chip «Vista girata» riceve " + nome);
    ok(R.sx <= 0, tag + ": nessuno scorrimento orizzontale (" + R.sx + ")");
    /* riga del palco e titolo lunghi: la pastiglia, «Annulla» e «Ripeti» restano nello schermo, toccabili, e non si coprono */
    for (const [nc, titolo] of [[40, "x"], [66, "T".repeat(81)]]) {
      await p.evaluate(([nc, titolo]) => { document.getElementById("mStageSum").textContent = "Palco " + "9".repeat(nc - 6); const t = document.getElementById("mTitle"); t.value = titolo; }, [nc, titolo]);
      await p.waitForTimeout(200);
      const G = await p.evaluate(() => { const q = (id) => { const e = document.getElementById(id), r = e.getBoundingClientRect(), h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { l: r.left, r: r.right, ok: !!h && (h === e || e.contains(h)), w: r.width }; }; return { pill: q("mScheda"), undo: q("mUndo"), redo: q("mRedo"), sx: document.documentElement.scrollWidth - innerWidth, iw: innerWidth }; });
      const t2 = tag + " riga " + nc + " car., titolo " + titolo.length;
      ok(G.pill.l >= 0 && G.pill.r <= G.iw && G.pill.ok, t2 + ": la pastiglia sta nello schermo e riceve il suo centro (x " + Math.round(G.pill.l) + "-" + Math.round(G.pill.r) + ")");
      ok(G.undo.ok && G.redo.ok && G.undo.r <= G.iw && G.redo.r <= G.iw, t2 + ": Annulla e Ripeti visibili e non coperti");
      ok(G.sx <= 0, t2 + ": nessuno scorrimento orizzontale");
      ok((await clic(G.pill.l + G.pill.w / 2, R.pill.t + 9, "scheda")) === 1, t2 + ": un clic vero sulla pastiglia la apre");
    }
    await ctx.close();
  }
  await b.close();
}
console.log(ko ? `\nKO ${ko} su ${n}` : `\n${n}/${n} verifiche ok`); process.exit(ko ? 1 : 0);
