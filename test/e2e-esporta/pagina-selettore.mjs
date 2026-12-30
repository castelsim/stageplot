/* Il selettore di pagina «‹ Pag 2/2 ›» sotto l'anteprima si vede intero (28/12/2026). Con «Palco e scheda tecnica», a 1280×720 la
   pagina della lista era più alta del foglio disegnato (56vh contro 54vh − 32px) e spingeva il selettore sotto il piede della finestra.
   Uso: node test/e2e-esporta/pagina-selettore.mjs [cartella-schermate]. Progetto finto, rete bloccata. */
import { chromium, pagina } from "./comune.mjs";
import { mkdirSync } from "node:fs";
const OUT = process.argv[2]; if (OUT) mkdirSync(OUT, { recursive: true });
let n = 0, ko = 0; const ok = (c, m) => { n++; if (!c) ko++; console.log((c ? "  ok  " : "  KO  ") + m); };
const VISTE = { "1280x720": [1280, 720, false], "1366x768": [1366, 768, false], "1440x900": [1440, 900, false], "1920x1080": [1920, 1080, false], "tablet-1024x768": [1024, 768, false], "tablet-820x1180": [820, 1180, false], "390x844": [390, 844, true] };
const b = await chromium.launch();
for (const grande of [false, true]) for (const [vis, vista] of Object.entries(VISTE)) {
  const nome = vis + (grande ? "-palco-grande" : "");   /* palco grande: nel piede compare l'avviso «Passa ad A3» e il posto per l'anteprima è meno */
  const { ctx, p } = await pagina(b, vista);
  await p.evaluate((grande) => {
    funzApplicaClassi({ liste: true, esporta: true });
    state.titolo = "Band di prova"; const W = grande ? 2600 : 1150, D = grande ? 1600 : 650; state.stage = { w: W, d: D, blocks: [{ x: 0, y: 0, w: W, d: D }] }; recalcStageBBox(); state.items = [];
    const pon = (t, x, y) => { const it = addItem(t, { x, y }, true); if (it) Object.assign(it, { x, y }); };
    pon("batteria", 580, 150); pon("musBasso", 300, 250); pon("musChitElettrica", 850, 250); pon("tastiera", 200, 400); pon("cantante", 580, 450); pon("cantante", 800, 450);
    fit(); render(); window.openPdfExportModal();
  }, grande);
  await p.waitForTimeout(900);
  await p.evaluate(() => document.getElementById("pdfScScheda").click()); await p.waitForTimeout(600);
  await p.evaluate(() => { const x = document.getElementById("pdfNext"); if (x && !x.disabled) x.click(); }); await p.waitForTimeout(700);
  const m = await p.evaluate(() => {
    const q = (s) => document.querySelector(s), r = (e) => e.getBoundingClientRect();
    const nav = q("#pdfModal .pdf-nav"), body = q("#pdfModal .pdf-exp-body"), foot = q("#pdfModal .pdf-exp-foot"), lista = q("#pdfPreview .pdf-list-sheet"), vis = getComputedStyle(nav).display !== "none";
    return { vis, label: q("#pdfPageLabel").textContent, navT: vis ? r(nav).top : 0, navB: vis ? r(nav).bottom : 0, bodyB: r(body).bottom, footT: r(foot).top, win: innerHeight,
      lista: lista ? r(lista).height : 0, tagliaX: document.documentElement.scrollWidth - innerWidth };
  });
  if (OUT) await p.screenshot({ path: OUT + "/" + nome + ".png" });
  ok(p.__err.length === 0, nome + ": nessun errore in console " + p.__err.slice(0, 2).join(" | "));
  ok(m.tagliaX <= 0, nome + ": niente scorrimento di lato");
  if (vista[2]) ok(!m.vis, nome + ": sul telefono le frecce restano nascoste, com'era");
  else {
    ok(/2\/\d/.test(m.label), nome + ": siamo sulla pagina 2 («" + m.label + "»)");
    ok(m.vis && m.navB <= Math.min(m.bodyB, m.footT, m.win) + 0.5, nome + ": selettore intero (finisce a " + Math.round(m.navB) + ", il piede inizia a " + Math.round(m.footT) + ")");
    ok(m.lista >= 150, nome + ": la lista resta leggibile (" + Math.round(m.lista) + " px)");
  }
  await ctx.close();
}
await b.close();
console.log(n - ko + "/" + n + " ok"); process.exit(ko ? 1 : 0);
