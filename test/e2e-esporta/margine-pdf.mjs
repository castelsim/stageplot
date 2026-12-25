/* Banco nel browser del MARGINE SU MISURA del PDF (25/12/2026, rilettura della #515): il margine stretto (8 × 6 in A4 a 1:50 invece di 1:100) si applica
   solo se nella striscia che toglie non è dipinto niente. Qui si disegna la scena sul riquadro scelto per il PDF e si misura ogni segno. Solo dati finti.
   Uso: node test/e2e-esporta/margine-pdf.mjs */
import { chromium, pagina } from "./comune.mjs";
let n = 0, ko = 0;
const ok = (c, m) => { n++; if (!c) { ko++; console.log("  ✗", m); } else console.log("  ✓", m); };
const b = await chromium.launch();
const { ctx, p } = await pagina(b, [1280, 720, false]);
await p.evaluate(() => {
  window.__palco = (W, D, blocchi) => { delete state.printFrame; delete state.zonaGap; state.titolo = "Prova"; state.stage = { w: W, d: D, blocks: blocchi || [{ x: 0, y: 0, w: W, d: D }] }; state.items = []; if (state.cab) { state.cab.on = false; delete state.cab.home; } recalcStageBBox(); };
  window.__pon = (t, x, y, altro) => { const it = addItem(t, { x, y }, true); if (it) Object.assign(it, { x, y }, altro || {}); return it; };
  /* cosa esce dal riquadro del PDF: la scena intera (e la pagina «Tutti i cavi»), disegnata come nel file */
  window.__taglio = (carta) => {
    const o = pdfBestOrient(carta, "auto", ""), ch = cartHFor("", carta, o), N = resolveScale(carta, "auto", o, ch), B = pdfStageBox(N, carta, o, ch), vb = B.vb;
    const fuori = [], scritte = [];
    for (const focus of ["clean", null, "cavi"]) {
      const h = document.createElement("div"); h.style.cssText = "position:fixed;left:0;top:0;width:2000px;height:2000px;z-index:-1";
      const sh = h.attachShadow({ mode: "open" }); document.body.appendChild(h);
      sh.innerHTML = stageSceneSvg(vb, { focus, textK: pdfTextK(N) }).replace(/^<svg /, '<svg width="' + vb.w + '" height="' + vb.h + '" ');
      const s = sh.querySelector("svg"), M = s.getScreenCTM().inverse();
      s.querySelectorAll("text,path,rect,circle,ellipse,line,polygon,polyline,use,image").forEach((e) => {
        if (e.closest("defs,clipPath,mask,pattern,symbol")) return; const cs = getComputedStyle(e); if (cs.display === "none" || cs.visibility === "hidden" || +cs.opacity === 0) return;
        if (e.tagName === "text") scritte.push(e.textContent); else if ((cs.fill === "none" || cs.fillOpacity === "0") && cs.stroke === "none") return;
        const r = e.getBoundingClientRect(); if (!r.width && !r.height) return;
        const x0 = r.left * M.a + M.e, x1 = r.right * M.a + M.e, y0 = r.top * M.d + M.f, y1 = r.bottom * M.d + M.f;
        if (Math.max(vb.x - x0, vb.y - y0, x1 - vb.x - vb.w, y1 - vb.y - vb.h) > 1) fuori.push(e.tagName === "text" ? "«" + e.textContent.slice(0, 30) + "»" : e.tagName);
      });
      h.remove();
    }
    return { N, stretto: !!B.suMisura, fuori: [...new Set(fuori)].slice(0, 6), scritte };
  };
});
const prova = (fn) => p.evaluate(fn);
/* il margine stretto non taglia niente; dove non si stringe il riquadro è quello di sempre */
const intero = (r, nome) => ok(!r.stretto || r.fuori.length === 0, nome + ": il margine stretto non taglia (1:" + r.N + (r.stretto ? ", margine stretto" : "") + ")" + (r.fuori.length ? " · fuori: " + r.fuori.join(", ") : ""));

const band = await prova(() => { __palco(800, 600); __pon("batteria", 400, 150); __pon("bassamp", 550, 80, { label: "Basso" }); __pon("cantante", 400, 450, { label: "Voce" }); __pon("wedge", 400, 565, { label: "Monitor voce" }); __pon("wedge", 200, 565, { label: "Monitor SX" }); __pon("wedge", 600, 565, { label: "Monitor DX" }); render(); return __taglio("a4"); });
ok(band.N === 50 && band.stretto, "8 × 6 in A4 con una band normale: resta a 1:50 (preso 1:" + band.N + ")");
ok(band.fuori.length === 0, "band 8 × 6: niente fuori dal riquadro");

const t = await prova(() => { __palco(1600, 1350, [{ x: 0, y: 0, w: 1600, d: 1150 }, { x: 400, y: 1150, w: 800, d: 200 }]); __pon("cantante", 800, 600, { label: "Voce" }); render(); return __taglio("a4"); });
ok(t.scritte.includes("PUBBLICO") && t.scritte.includes("FONDO PALCO"), "palco a T 16 × 13,5 in A4: FONDO PALCO e PUBBLICO ci sono (1:" + t.N + ")");
intero(t, "palco a T");

const avv = await prova(() => { __palco(1000, 700); __pon("batteria", 500, 130); __pon("cantante", 500, 520, { label: "Voce" }); __pon("wedge", 500, 640, { label: "Monitor" }); render(); adattaPalcoApplica(800, 600, false); adattaAvvertenza(1000, 700, 800, 600, false); render(); return { ...__taglio("a4"), avvisi: state.items.filter((i) => i.avvertenza).length }; });
ok(avv.avvisi === 1, "l'avvertenza c'è"); intero(avv, "8 × 6 con l'avvertenza di «Adatta il palco»");

const mon = await prova(() => { __palco(800, 600); __pon("wedge", 650, 560, { rot: -90, label: "Monitor 3 del cantante solista" }); __pon("cantante", 400, 350, { label: "Voce" }); render(); return __taglio("a4"); });
intero(mon, "8 × 6 con un monitor girato e nome lungo sul bordo del pubblico");

const rack = await prova(() => { __palco(800, 600); __pon("cantante", 266, 450, { label: "Voce" }); __pon("batteria", 400, 150, { label: "Batteria" }); __pon("wedge", 266, 560, { label: "Monitor" }); state.cab = state.cab || {}; state.cab.on = true; state.cab.home = { kind: "stagerack" }; render(); return __taglio("a4"); });
intero(rack, "8 × 6 col punto cavi «Stage rack»");

const sedie = await prova(() => { __palco(800, 600); for (let x = 100; x <= 700; x += 60) __pon("sediapubblico", x, 650); __pon("cantante", 400, 350, { label: "Voce" }); render(); return __taglio("a4"); });
intero(sedie, "8 × 6 con la prima fila di sedie del pubblico");

const errori = p.__err.filter((e) => !/Failed to load resource/.test(e));
ok(errori.length === 0, "nessun errore in console" + (errori.length ? ": " + errori.slice(0, 3).join(" | ") : ""));
await ctx.close(); await b.close();
console.log(ko ? "✗ " + ko + " FALLITI su " + n : "✓ TUTTI VERDI — " + n + " prove");
process.exit(ko ? 1 : 0);
