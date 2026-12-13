/* Banco nel browser: difetti di interfaccia della finestra «Esporta PDF in scala» (13/12/2026, segnalazione di Simone con due schermate).
   FUORI dalla CI (Playwright da STAGEPLOT/review, albero servito come stageplot.it, rete bloccata, nessun dato vero: progetto sintetico).
   Uso: node test/e2e-esporta/finestra-ui.mjs [cartella-schermate]
   Progetto finto: nome lungo, 45+ canali, versione 4 con storico (le differenze fanno comparire «N cambiate»).
   Larghezze 984 e 1180 (le schermate di Simone: schermo a 1476 px con zoom 150% = 984 px CSS), 1280, 1440, 1480, 1920 e 390; «Solo palco» e «Palco e scheda tecnica»; «Altre opzioni» chiuso e aperto.
   Controlla: la riga dei pulsanti («Altre opzioni» · «Altri file») è una riga sola con i pulsanti affiancati e senza sovrapposizioni, il contatore sta dentro il pulsante,
   l'avviso «Channel list … non inclusa» sta SOPRA la riga, il nome non è tagliato di serie, le etichette «Nome» e «Versione» stanno sulla stessa riga,
   la scelta ha un solo bordo, le frecce dell'anteprima sono simmetriche e l'etichetta di pagina è centrata, niente scorrimento orizzontale. */
import { chromium, pagina } from "./comune.mjs";
import { mkdirSync } from "node:fs";
const OUT = process.argv.slice(2).find((a) => !a.startsWith("--")); if (OUT) mkdirSync(OUT, { recursive: true });
let n = 0, ko = 0; const ok = (c, m) => { n++; if (!c) ko++; console.log((c ? "  ok  " : "  KO  ") + m); };
const b = await chromium.launch();
const VISTE = { "984": [984, 656, false], "1180": [1180, 740, false], "1280": [1280, 800, false], "1440": [1440, 900, false], "1480": [1480, 960, false], "1920": [1920, 1080, false], "390": [390, 844, true] };
const NOME = "Musica italiana 27.12.26 Teatro Comunale Esempio Lungo Cittadella";

async function scena(p) {
  await p.evaluate((NOME) => {
    document.querySelectorAll(".modal").forEach((m) => (m.hidden = true));
    state.titolo = NOME; state.versione = 4;
    state.stage = { w: 1100, d: 800, blocks: [{ x: 0, y: 0, w: 1100, d: 800 }] }; recalcStageBBox(); state.items = [];
    const tipi = ["cantante", "chitarra_el", "batteria", "wedge", "cantante", "basso_el", "contrabbasso", "flauto"];
    for (let i = 0; i < 60; i++) { let it = null; try { it = addItem(tipi[i % tipi.length], { x: 80 + (i % 12) * 80, y: 80 + Math.floor(i / 12) * 130 }, true); } catch (e) {} if (it) Object.assign(it, { x: 80 + (i % 12) * 80, y: 80 + Math.floor(i / 12) * 130 }); }
    state.storico = [{ f: STORICO_FORMATO, v: 3, at: "2026-12-01T10:00:00.000Z", r: riassuntoDocumento() }];
    const it2 = addItem("wedge", { x: 500, y: 700 }, true); if (it2) Object.assign(it2, { x: 500, y: 700 });
    fit(); render(); window.openPdfExportModal();
  }, NOME);
  await p.waitForTimeout(900);
  /* due opzioni diverse da quelle di serie: compare il contatore «2 cambiate» nel pulsante «Altre opzioni» (come nelle schermate di Simone) */
  await p.evaluate(() => { const st = document.getElementById("pdfStatoDoc"); st.value = "provvisorio"; st.dispatchEvent(new Event("change", { bubbles: true }));
    const pe = document.getElementById("pdfPesi"); if (pe && !pe.checked) pe.click(); });
  await p.waitForTimeout(400);
}
const misura = () => {
  const $ = (s) => document.querySelector(s), vis = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden";
  const r = (e) => { if (!e) return null; const q = e.getBoundingClientRect(); return { l: q.left, t: q.top, r: q.right, b: q.bottom, w: q.width, h: q.height }; };
  const inter = (a, c) => a && c && a.l < c.r - 0.5 && c.l < a.r - 0.5 && a.t < c.b - 0.5 && c.t < a.b - 0.5;
  const card = $("#pdfModal .pdf-export");
  const sm = (id) => $("#" + id + ">summary");
  const sec = {
    altre: r(sm("pdfAltre")), altri: r(sm("pdfAltriFile")), diff: vis($("#pdfDiff")) ? r(sm("pdfDiff")) : null, n: r($("#pdfAltreN")), miss: vis($("#pdfInMissing")) ? r($("#pdfInMissing")) : null,
    pulsanti: r($(".px-pulsanti")), prev: r($("#pdfPrev")), next: r($("#pdfNext")), lbl: r($(".pdf-pagelbl")), nav: r($(".pdf-nav")),
    lblNome: r($("label[for=pdfTitolo]")), lblVer: r($("label[for=pdfVersione]")), inNome: $("#pdfTitolo"), sc: [$("#pdfScSolo"), $("#pdfScScheda")],
  };
  const tagliatoNome = $("#pdfTitolo").scrollWidth > $("#pdfTitolo").clientWidth + 1 && getComputedStyle($("#pdfTitolo")).textOverflow !== "ellipsis";
  const testoTagliato = (e) => !!e && e.scrollWidth > e.clientWidth + 1;
  const doc = document.documentElement;
  /* ombra del bordo: un solo bordo visibile = niente box-shadow inset/outline sovrapposto al bordo */
  const stile = (e) => { const s = getComputedStyle(e); return { bw: parseFloat(s.borderTopWidth), sh: s.boxShadow, os: s.outlineStyle, oc: s.outlineColor, bc: s.borderTopColor }; };
  const lblOverlap = sec.lbl && sec.prev && sec.next && (inter(sec.lbl, sec.prev) || inter(sec.lbl, sec.next));
  return {
    sec, tagliatoNome, scrollX: doc.scrollWidth - doc.clientWidth, cardScrollX: card.scrollWidth - card.clientWidth,
    sovrapp: { altreAltri: inter(sec.altre, sec.altri), nAltri: inter(sec.n, sec.altri), missAltre: inter(sec.miss, sec.altre), missAltri: inter(sec.miss, sec.altri), lblPrev: lblOverlap, nPrev: inter(sec.n, sec.prev) },
    nDentro: !vis($("#pdfAltreN")) || (sec.n.l >= sec.altre.l - 0.5 && sec.n.r <= sec.altre.r + 0.5),
    testoAltre: testoTagliato(sm("pdfAltre")) || [...sm("pdfAltre").children].some((c) => c.scrollWidth > c.clientWidth + 1),
    nomiAllineati: sec.lblNome && sec.lblVer ? Math.abs(sec.lblNome.b - sec.lblVer.b) : 0,
    navCentrata: sec.lbl && sec.prev && sec.next ? Math.abs((sec.lbl.l + sec.lbl.r) / 2 - (sec.prev.r + sec.next.l) / 2) : 0,
    navSimm: sec.prev && sec.next && sec.nav ? Math.abs((sec.prev.l - sec.nav.l) - (sec.nav.r - sec.next.r)) : 0,
    stSc: sec.sc.map((e) => { const s = stile(e); return { on: e.classList.contains("on"), ...s }; }),
    prevDis: $("#pdfPrev").disabled, prevVuoto: (() => { const q = $("#pdfPrev"); const s = getComputedStyle(q); return { op: s.opacity, bg: s.backgroundColor, bd: s.borderTopColor, vis: s.visibility, txt: q.textContent.trim() }; })(),
    nBtn: $("#pdfAltreN") && !$("#pdfAltreN").hidden ? $("#pdfAltreN").textContent : "", mis: document.getElementById("pdfInMissing") ? (document.getElementById("pdfInMissing").hidden ? "nascosto" : "visibile") : "assente",
  };
};
for (const [nome, vista] of Object.entries(VISTE)) {
  for (const scelta of ["Solo", "Scheda"]) {
    for (const aperto of [false, true]) {
      if (aperto && vista[2]) continue;
      const { ctx, p } = await pagina(b, vista); await scena(p);
      await p.evaluate((id) => document.getElementById(id).click(), scelta === "Solo" ? "pdfScSolo" : "pdfScScheda"); await p.waitForTimeout(500);
      if (aperto) { await p.evaluate(() => document.querySelector("#pdfAltre>summary").click()); await p.waitForTimeout(250); }
      const m = await p.evaluate(misura);
      const t = nome + "/" + scelta + (aperto ? "/aperto" : "") + ": ";
      if (!aperto) {
        ok(m.scrollX <= 0 && m.cardScrollX <= 0, t + "nessuno scorrimento orizzontale (" + m.scrollX + "/" + m.cardScrollX + ")");
        if (!vista[2]) {
          ok(!Object.values(m.sovrapp).some(Boolean), t + "nessuna sovrapposizione " + JSON.stringify(m.sovrapp));
          ok(m.nDentro && !m.testoAltre, t + "«N cambiate» dentro il pulsante «Altre opzioni» e senza testo tagliato");
          ok(m.sec.altre && m.sec.altri && Math.abs(m.sec.altre.t - m.sec.altri.t) < 1 && Math.abs(m.sec.altre.h - m.sec.altri.h) < 1, t + "«Altre opzioni» e «Altri file» sulla stessa riga e alti uguali");
          ok(!m.tagliatoNome, t + "il nome lungo, se non entra, finisce con i puntini (mai tagliato a metà lettera)");
          ok(m.nomiAllineati < 2, t + "«Nome» e «Versione» sulla stessa riga (scarto " + Math.round(m.nomiAllineati) + " px)");
          ok(m.navCentrata < 2 && m.navSimm < 2, t + "etichetta di pagina centrata fra le frecce (scarto " + m.navCentrata.toFixed(1) + " / simmetria " + m.navSimm.toFixed(1) + ")");
          const on = m.stSc.find((s) => s.on); ok(on && (on.os === "none" || on.oc === on.bc), t + "la scelta ha un solo bordo (anello fuori: " + (on && on.os + " " + on.oc) + ")");
        }
      }
      if (OUT) await p.screenshot({ path: OUT + "/" + nome + "_" + scelta + (aperto ? "_aperto" : "") + ".png" });
      const err = p.__err.filter((e) => !/ResizeObserver loop/.test(e)); ok(err.length === 0, t + "console pulita " + err.join(" | "));
      if (nome === "1440" && scelta === "Solo" && !aperto) console.log("  info  ", JSON.stringify({ n: m.nBtn, nDentro: m.nDentro, miss: m.mis, prevVuoto: m.prevVuoto, stSc: m.stSc }));
      await ctx.close();
    }
  }
}
await b.close();
console.log(`\n${n - ko}/${n} ok`); process.exit(ko ? 1 : 0);
