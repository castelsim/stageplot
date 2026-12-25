/* Banco di prova nel browser dell'Esporta DA TELEFONO (lotto M1, 09/12/2026), FUORI dalla CI come gli altri e2e-esporta.
   Criteri: (1) a 320×568, 375×667, 390×664 e 750×340 «Scarica PDF» e «Scarica immagine» stanno nello schermo senza scorrere, alti 40-44 px (N11_usa_3, 25/12: misure compatte; tocco reale ≥ 44 px, anche con ::before);
   (2) con «Opzioni» chiuse nessun controllo visibile sotto i 44 px; (3) «Opzioni» apre e chiude, e dentro si cambiano formato, nome e contenuto;
   (4) da telefono il PDF di serie e' «Solo palco» (decisione di Simone 09/12), «Palco e scheda tecnica» resta a un tocco;
   (5) sopra 880 px niente cambia: scheda tecnica di serie, nessun tasto «Opzioni», «Altri file» al suo posto; (6) il PDF e' identico a parita' di scelte.
   Uso: node test/e2e-esporta/mobile-esporta.mjs [cartella-foto] */
import { chromium, ROOT } from "./comune.mjs";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { join, extname } from "node:path";
const T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/json" };
const OUT = process.argv[2]; if (OUT) mkdirSync(OUT, { recursive: true });
let n = 0, ko = 0;
const ok = (c, m) => { n++; if (!c) { ko++; console.log("  ✗", m); } else console.log("  ✓", m); };
const b = await chromium.launch();
const FISSA = () => { const D = Date, t0 = new D("2026-12-09T10:00:00Z").getTime(); class F extends D { constructor(...a) { if (a.length) super(...a); else super(t0); } static now() { return t0; } } window.Date = F; };

async function apri([w, h, mob], { fissa = false } = {}) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: mob, hasTouch: mob, deviceScaleFactor: mob ? 2 : 1, serviceWorkers: "block", locale: "it-IT", timezoneId: "Europe/Rome", acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem("sp_onboarded", "1"); localStorage.setItem("sp_welcome", "1"); } catch (e) {} });
  if (fissa) await ctx.addInitScript(FISSA);
  await ctx.route("**/*", (r) => { const u = new URL(r.request().url()); if (u.hostname !== "stageplot.it") return r.abort(); let f = join(ROOT, decodeURIComponent(u.pathname)); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html"); if (!existsSync(f)) return r.fulfill({ status: 404, body: "" }); r.fulfill({ status: 200, contentType: T[extname(f)] || "application/octet-stream", body: readFileSync(f) }); });
  const p = await ctx.newPage(); p.__err = [];
  p.on("pageerror", (e) => p.__err.push(e.message)); p.on("console", (m) => { if (m.type() === "error") p.__err.push(m.text()); });
  await p.goto("https://stageplot.it/app/", { waitUntil: "load" }); await p.waitForTimeout(2200);
  await p.evaluate(() => document.querySelectorAll(".modal").forEach((m) => (m.hidden = true)));
  /* funzioni avanzate accese (14/12/2026): a funzioni spente la finestra Esporta non ha scelta, zip e CSV; qui si prova la versione piena */
  await p.evaluate(() => { const t = {}; FUNZIONI.forEach((f) => { t[f.id] = true; }); funzImposta(t); });
  /* un palco con canali (batteria, voce, chitarra + monitor): la scheda tecnica e' disponibile */
  await p.evaluate(() => {
    state.titolo = "Prova M1"; state.stage = { w: 1400, d: 900, blocks: [{ x: 0, y: 0, w: 1400, d: 900 }] }; recalcStageBBox(); state.items = [];
    const pon = (t, x, y) => { const it = addItem(t, { x, y }, true); if (it) Object.assign(it, { x, y }); };
    pon("batteria", 700, 300); pon("cantante", 700, 650); pon("wedge", 700, 760);
    fit(); render(); window.openPdfExportModal();
  });
  await p.waitForTimeout(1200);
  return { ctx, p };
}
const misura = (p) => p.evaluate(() => {
  const vis = (e) => e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden";
  const R = (id) => { const e = document.querySelector(id); if (!vis(e)) return null; const q = e.getBoundingClientRect(); return { l: q.left, t: q.top, r: q.right, b: q.bottom, w: q.width, h: q.height }; };
  const mod = document.getElementById("pdfModal");
  const piccoli = [...mod.querySelectorAll("button,select,input,summary,a")].filter(vis).filter((e) => { const r = e.getBoundingClientRect(); if (r.width === 0) return false;
    if (e.type === "checkbox") { const l = e.closest("label"); if (l) { const q = l.getBoundingClientRect(); return q.height < 44; } }
    const bf = getComputedStyle(e, '::before'); const extra = (bf.content !== 'none' && bf.position === 'absolute') ? Math.abs(parseFloat(bf.top) || 0) + Math.abs(parseFloat(bf.bottom) || 0) : 0; return r.height + extra < 44 || r.width < 44; })   /* tocco reale = riquadro + ::before invisibile */.map((e) => (e.id || e.className || e.tagName) + ":" + Math.round(e.getBoundingClientRect().width) + "x" + Math.round(e.getBoundingClientRect().height));
  const body = document.querySelector(".pdf-exp-body");
  return { go: R("#pdfGo"), png: R("#pdfPngBtn"), opz: R("#m1OpzBtn"), canc: R("#pdfCancel"), formato: R("#pxFormato"), nome: R("#pdfTitolo"), scelte: R("#pdfScelte"), altri: R("#pdfAltriBtn"), esterni: R("#pdfEsterni"), zip: R("#pdfAltZip"), csv: R("#pdfAltCsv"),
    altPng: R("#pdfAltPng"), sheet: R("#pdfPreview"), iw: innerWidth, ih: innerHeight, piccoli, esp: document.getElementById("m1OpzBtn").getAttribute("aria-expanded"),
    solo: document.getElementById("pdfScSolo").getAttribute("aria-checked"), scheda: document.getElementById("pdfScScheda").getAttribute("aria-checked"),
    classi: document.querySelector(".pdf-export").className, altriInAct: !!document.querySelector(".pdf-exp-actions>.pdf-altri"),
    scroll: body ? [body.scrollHeight, body.clientHeight] : null, bg: body ? getComputedStyle(body).backgroundImage.length : 0,
    righe: document.querySelectorAll("#pdfPills .pill").length };
});
const dentro = (r, iw, ih) => r && r.l >= -0.5 && r.r <= iw + 0.5 && r.t >= -0.5 && r.b <= ih + 0.5;

for (const [nome, vista] of [["iphoneSE1", [320, 568, true]], ["iphoneSE", [375, 667, true]], ["iphone13", [390, 664, true]], ["orizzontale", [750, 340, true]]]) {
  console.log("== " + nome + " (" + vista[0] + "×" + vista[1] + ")");
  const { ctx, p } = await apri(vista);
  let m = await misura(p);
  ok(m.classi.includes("m1") && m.opz, "telefono: la scheda ha il tasto «Opzioni»");
  ok(dentro(m.go, m.iw, m.ih) && dentro(m.png, m.iw, m.ih), "«Scarica PDF» e «Scarica immagine» stanno nello schermo senza scorrere");
  ok(m.go.h >= 39.5 && m.go.h <= 44.5 && m.png.h >= 39.5 && m.png.h <= 44.5, "alti 40-44 px (" + Math.round(m.go.h) + " e " + Math.round(m.png.h) + "), «PNG» su una riga");
  ok(m.solo === "true" && m.scheda === "false", "da telefono il PDF di serie e' «Solo palco»");
  ok(!m.formato && !m.nome && !m.scelte && !m.altri, "chiuse: niente formato, nome, scelte, «Altri file»");
  ok(m.piccoli.length === 0, "nessun controllo visibile sotto i 44 px: " + m.piccoli.join(" "));
  ok(m.sheet && m.sheet.h >= 60, "l'anteprima resta visibile (" + Math.round(m.sheet.h) + " px)");
  if (OUT) await p.screenshot({ path: join(OUT, `dopo_${nome}_1_chiuso.png`) });
  await p.tap("#m1OpzBtn"); await p.waitForTimeout(500);
  m = await misura(p);
  ok(m.esp === "true" && m.formato && m.nome && m.scelte, "«Opzioni» apre: formato, nome e contenuto del PDF compaiono");
  ok(dentro(m.go, m.iw, m.ih) && dentro(m.png, m.iw, m.ih) && m.go.h >= 39.5, "con le opzioni aperte i due tasti grandi restano in vista");
  ok(m.altPng === null && m.esterni && m.zip && m.csv, "dentro: Palco per esterni, Pacchetto e CSV (il PNG e' gia' il tasto grande)");
  ok(m.piccoli.length === 0, "aperte: nessun controllo sotto i 44 px: " + m.piccoli.join(" "));
  ok(m.scroll[0] > m.scroll[1] ? m.bg > 40 : true, "se il corpo scorre c'e' l'ombra di scorrimento (" + m.scroll.join("/") + ")");
  await p.tap('.chips[data-chips="pdfPaper"] button[data-v="a3"]'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => document.getElementById("pdfPaper").value) === "a3", "da «Opzioni» si cambia il formato (A3)");
  await p.tap("#pdfTitolo"); await p.fill("#pdfTitolo", "Prova nome"); await p.waitForTimeout(200);
  ok(await p.evaluate(() => state.titolo) === "Prova nome", "e il nome del progetto");
  if (OUT) await p.screenshot({ path: join(OUT, `dopo_${nome}_2_opzioni.png`) });
  await p.tap("#pdfScScheda"); await p.waitForTimeout(400);
  m = await misura(p);
  ok(m.scheda === "true" && m.righe > 0, "«Palco e scheda tecnica» resta disponibile a un tocco");
  await p.tap("#m1OpzBtn"); await p.waitForTimeout(400);
  m = await misura(p);
  ok(m.esp === "false" && !m.formato && dentro(m.go, m.iw, m.ih), "«Opzioni» richiude e i tasti restano al loro posto");
  ok(p.__err.length === 0, "nessun errore in console " + p.__err.join("|"));
  await ctx.close();
}

console.log("== computer (1280×800): niente cambia");
{
  const { ctx, p } = await apri([1280, 800, false]);
  const m = await misura(p);
  ok(!m.classi.includes("m1") && !m.opz, "nessuna classe m1 e nessun tasto «Opzioni»");
  ok(m.altriInAct && !m.altri, "«Altri file» torna al suo posto nel piede (sul computer, dal lotto 1 del 12/12, il bottone è nascosto: il gruppo sta nel pannello «Altri file»)");
  ok(m.scheda === "true" && m.solo === "false", "sul computer di serie c'e' ancora «Palco e scheda tecnica»");
  ok(m.formato && m.nome && m.scelte, "formato, nome e scelte sono visibili come prima");
  await ctx.close();
}

for (const [nome, vista] of [["iPad mini", [744, 1133, true]], ["tablet 810", [810, 1080, true]], ["iPad Air", [820, 1180, true]], ["iPad Pro 11", [834, 1194, true]]]) {
  console.log("== " + nome + " in verticale (" + vista[0] + "×" + vista[1] + "): iPad = computer (Simone 09/12)");
  const { ctx, p } = await apri(vista);
  const m = await misura(p);
  ok(!m.classi.includes("m1") && !m.opz && m.formato, "nessun cambio di layout");
  ok(m.scheda === "true" && m.solo === "false", "il PDF di serie e' «Palco e scheda tecnica», come sul computer");
  await ctx.close();
}

console.log("== PDF identico a parita' di scelte (data fissa)");
{
  const scarica = async (vista, prima) => {
    const { ctx, p } = await apri(vista, { fissa: true });
    if (prima) await prima(p);
    const dl = p.waitForEvent("download", { timeout: 20000 });
    await p.evaluate(() => document.getElementById("pdfGo").click());
    const d = await dl; const f = await d.path(); const buf = Buffer.from(readFileSync(f).toString("latin1").replace(/\/ID \[[^\]]*\]/, "/ID []"), "latin1");   /* l'unica cosa casuale di un PDF di jsPDF e' il suo /ID nel trailer */
    const pagine = await p.evaluate(() => window.__pdfPages ? Object.keys(window.__pdfPages).length : -1);
    await ctx.close(); return { buf, pagine };
  };
  const pc = await scarica([1280, 800, false]);                       /* computer: palco + scheda (di serie) */
  const tel = await scarica([390, 664, true], async (p) => { await p.tap("#m1OpzBtn"); await p.tap("#pdfScScheda"); await p.waitForTimeout(500); });
  ok(pc.buf.length > 5000 && pc.buf.equals(tel.buf), "stessa scelta (palco + scheda): computer e telefono producono lo stesso file, byte per byte, salvo l'/ID casuale del trailer (" + pc.buf.length + " / " + tel.buf.length + ")");
  const telSolo = await scarica([390, 664, true]);
  const pcSolo = await scarica([1280, 800, false], async (p) => { await p.click("#pdfScSolo"); await p.waitForTimeout(500); });
  ok(telSolo.buf.equals(pcSolo.buf), "«Solo palco»: telefono (di serie) e computer (scelto) producono lo stesso file (" + telSolo.buf.length + ")");
}
await b.close();
console.log(`\n${n - ko}/${n} ok`); process.exit(ko ? 1 : 0);
