/* Banco di FEDELTÀ del modo rendering (L2a, 24/12/2026), FUORI dalla CI come gli altri e2e-*: Playwright da STAGEPLOT/review, l'albero del repo servito come
   se fosse https://stageplot.it, rete bloccata fuori da stageplot.it. Per ogni progetto del collaudo (cartella privata accanto al repo: senza, SALTATO, exit 0):
   - PNG: il bottone dell'editor (exportPng, download vero) contro window.__stageplotRender sulla STESSA scena: differenza pixel per pixel (soglia: canale ≤ SOGLIA_CANALE
     su al più SOGLIA_PX pixel, cioè solo antialiasing);
   - PDF: pagina «Palco» dell'editor (pdfCostruisciDoc) contro il render: stesso numero di pagine e stesso testo estratto;
   - modo rendering pulito: nessuna richiesta fuori da stageplot.it né verso Supabase, nessun service worker, localStorage vero mai toccato, nessun modale visibile.
   Misura i tempi (caricamento e disegno) su una scena da 158 e una da 632 elementi. Risultati in L2a_MISURE (fuori dal repo).
   Uso: node test/e2e-render/banco.mjs [cartella-risultati] [--rapido] */
import { createRequire } from "node:module";
import { readFileSync, existsSync, statSync, readdirSync, mkdirSync, writeFileSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { homedir } from "node:os";
import { inflateSync } from "node:zlib";
import { fileURLToPath } from "node:url";
const require = createRequire((process.env.REVIEW_DIR || homedir() + "/COWORK/STAGEPLOT/review") + "/package.json");
const { chromium } = require("playwright");
const ROOT = process.env.SP_ROOT || join(dirname(fileURLToPath(import.meta.url)), "../..");
const T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".txt": "text/plain" };
const SOGLIA_CANALE = 8, SOGLIA_PX = 0.0005;   /* per un canale 0-255: fino a 8 di scarto, e al più lo 0,05 % dei pixel (bordi antialias) */
const args = process.argv.slice(2), RAPIDO = args.includes("--rapido"), OUT = args.find((a) => !a.startsWith("--"));

function cartella() {
  if (process.env.STAGEPLOT_COLLAUDO) return process.env.STAGEPLOT_COLLAUDO;
  for (let d = ROOT, i = 0; i < 8; i++, d = dirname(d)) { const c = join(d, "collaudo"); if (existsSync(join(c, "progetti"))) return c; }
  return null;
}
const BASE = cartella();
if (!BASE) { console.log("banco di fedeltà SALTATO: cartella privata dei progetti non trovata."); process.exit(0); }
if (OUT) mkdirSync(OUT, { recursive: true });
const SCELTI = ["01", "02", "03", "05", "12", "17", "22", "25"];
const progetti = SCELTI.map((n) => ({ n, doc: JSON.parse(readFileSync(join(BASE, "progetti", n + ".json"), "utf8")) }));

let n = 0, ko = 0; const righe = [];
const ok = (c, m) => { n++; if (!c) { ko++; console.log("  ✗", m); } else console.log("  ✓", m); righe.push((c ? "OK  " : "KO  ") + m); };

const b = await chromium.launch();
async function contesto() {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block", locale: "it-IT", timezoneId: "Europe/Rome" });
  const fuori = []; ctx.__fuori = fuori;
  await ctx.route("**/*", (r) => {
    const u = new URL(r.request().url());
    if (u.hostname !== "stageplot.it") { fuori.push(u.href); return r.abort(); }
    let f = join(ROOT, decodeURIComponent(u.pathname)); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
    if (!existsSync(f)) return r.fulfill({ status: 404, body: "" });
    r.fulfill({ status: 200, contentType: T[extname(f)] || "application/octet-stream", body: readFileSync(f) });
  });
  return ctx;
}
async function editor(onboardato = true) {
  const ctx = await contesto();
  if (onboardato) await ctx.addInitScript(() => { try { localStorage.setItem("sp_onboarded", "1"); localStorage.setItem("sp_welcome", "1"); } catch (e) {} });
  const p = await ctx.newPage(); p.__err = []; p.on("pageerror", (e) => p.__err.push(e.message));
  await p.goto("https://stageplot.it/app/", { waitUntil: "load" }); await p.waitForTimeout(1500);
  await p.evaluate(() => document.querySelectorAll(".modal").forEach((m) => (m.hidden = true)));
  return { ctx, p };
}
async function rendering() {
  const ctx = await contesto();
  /* sonde PRIMA di ogni script della pagina: localStorage vero, service worker, fetch */
  await ctx.addInitScript(() => {
    window.__sonda = { lsSet: 0, swReg: 0, fetchSb: 0, xhrSb: 0 };
    try { const so = Storage.prototype.setItem; Storage.prototype.setItem = function () { window.__sonda.lsSet++; return so.apply(this, arguments); }; } catch (e) {}
    try { if (navigator.serviceWorker) { const r = navigator.serviceWorker.register; navigator.serviceWorker.register = function () { window.__sonda.swReg++; return r.apply(this, arguments); }; } } catch (e) {}
    const f = window.fetch; window.fetch = function (u) { try { if (/supabase/i.test(String(u && u.url || u))) window.__sonda.fetchSb++; } catch (e) {} return f.apply(this, arguments); };
  });
  const p = await ctx.newPage(); p.__err = []; p.on("pageerror", (e) => p.__err.push(e.message));
  const t0 = Date.now();
  await p.goto("https://stageplot.it/app/?render=1", { waitUntil: "load" });
  await p.waitForFunction(() => window.__stageplotRenderPronto === true, null, { timeout: 30000 });
  return { ctx, p, caricamento_ms: Date.now() - t0 };
}
/* confronto pixel: due PNG (base64) nello stesso contesto di pagina */
async function confronta(p, a64, b64) {
  return p.evaluate(async ([a, b]) => {
    const dec = async (x) => { const u8 = Uint8Array.from(atob(x), (ch) => ch.charCodeAt(0)); const bl = new Blob([u8], { type: "image/png" }); const bm = await createImageBitmap(bl); const c = document.createElement("canvas"); c.width = bm.width; c.height = bm.height; const g = c.getContext("2d"); g.drawImage(bm, 0, 0); return { w: bm.width, h: bm.height, d: g.getImageData(0, 0, bm.width, bm.height).data }; };
    const A = await dec(a), B = await dec(b);
    if (A.w !== B.w || A.h !== B.h) return { dim: [A.w, A.h, B.w, B.h] };
    let diff = 0, max = 0; for (let i = 0; i < A.d.length; i += 4) { let m = 0; for (let k = 0; k < 3; k++) m = Math.max(m, Math.abs(A.d[i + k] - B.d[i + k])); if (m > 0) diff++; if (m > max) max = m; }
    return { w: A.w, h: A.h, diff, max, tot: A.w * A.h };
  }, [a64, b64]);
}
const apriEditor = (p, doc, i) => p.evaluate(([doc, i]) => { loadDoc(doc); if (i != null && VARIANTS[i] && VARIANTS[i].id !== activeVar) switchVariant(VARIANTS[i].id); render(); return state.items.length; }, [doc, i]);
async function pngEditor(p) {
  await p.evaluate(() => (typeof proEsportaAttendi === "function" ? proEsportaAttendi() : null));   /* l'utente ha l'editor aperto da un po': le icone realistiche sono arrivate */
  const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 60000 }), p.evaluate(() => exportPng())]);
  const path = await dl.path(); return readFileSync(path).toString("base64");
}
/* testo di un PDF jsPDF: si decomprimono gli stream Flate e si leggono le stringhe dei comandi Tj/TJ; pagine = oggetti /Type /Page */
function pdfInfo(b64) {
  const buf = Buffer.from(b64, "base64"), txt = buf.toString("latin1"); let testo = "", i = 0;
  while ((i = txt.indexOf("stream", i)) >= 0) {
    let s0 = i + 6; if (txt[s0] === "\r") s0++; if (txt[s0] === "\n") s0++;
    const e = txt.indexOf("endstream", s0); if (e < 0) break;
    try { const d = inflateSync(buf.subarray(s0, e)).toString("latin1"); for (const m of d.matchAll(/\(((?:\\.|[^\\)])*)\)\s*Tj|\[((?:[^\]])*)\]\s*TJ/g)) testo += (m[1] ?? (m[2].match(/\(((?:\\.|[^\\)])*)\)/g) || []).join("")) + "\n"; } catch (e2) {}
    i = e + 9;
  }
  return { pagine: (txt.match(/\/Type\s*\/Page[^s]/g) || []).length, testo };
}
console.log("== modo rendering pulito ==");
{
  const { ctx, p, caricamento_ms } = await rendering();
  const dati = await p.evaluate(() => ({ r: !!window.__RENDER, f: typeof window.__stageplotRender, sb: typeof window.supabase, modali: [...document.querySelectorAll(".modal,[role=dialog],#updToast,#avvisoBrowserVecchio,.toast")].filter((e) => !e.hidden && e.offsetParent !== null).map((e) => e.id || e.className), ls: localStorage.length, sonda: window.__sonda }));
  ok(dati.r && dati.f === "function", "__stageplotRender esiste con ?render=1");
  ok(dati.sb === "undefined", "window.supabase non nasce");
  ok(dati.sonda.lsSet === 0, "localStorage vero mai toccato (setItem " + dati.sonda.lsSet + ")");
  ok(dati.sonda.swReg === 0, "service worker mai registrato");
  ok(dati.sonda.fetchSb === 0 && !ctx.__fuori.some((u) => /supabase/i.test(u)), "nessuna richiesta a Supabase");
  ok(ctx.__fuori.length === 0, "nessuna richiesta fuori da stageplot.it" + (ctx.__fuori.length ? ": " + ctx.__fuori.slice(0, 3).join(" ") : ""));
  ok(dati.modali.length === 0, "nessun modale, avviso o banner visibile" + (dati.modali.length ? ": " + dati.modali.join(",") : ""));
  ok(p.__err.length === 0, "nessun errore di pagina" + (p.__err.length ? ": " + p.__err[0] : ""));
  const bad = await p.evaluate(async () => [await __stageplotRender(null, {}), await __stageplotRender("testo", {}), await __stageplotRender({ _doc: 1, active: "a", variants: "no" }, { formato: "png" }), await __stageplotRender({ _doc: 1, active: "a", variants: [] }, { scena: 3 }), await __stageplotRender({ _doc: 1, active: "a", variants: [{ id: "a", state: { items: [] } }] }, { documento: "boh" })]);
  ok(bad.every((r) => r && r.ok === false && typeof r.errore === "string"), "documento non valido" + (bad.every((r) => r && r.ok === false) ? "" : " " + JSON.stringify(bad.map((r) => r && r.ok)))+ " → {ok:false, errore}, nessuna eccezione");
  await ctx.close();
}
console.log("== senza ?render=1 la funzione non esiste e l'editor è quello di sempre ==");
{
  const { ctx, p } = await editor();
  const d = await p.evaluate(() => ({ f: typeof window.__stageplotRender, r: window.__RENDER, sb: typeof window.supabase, att: document.documentElement.getAttribute("data-render") }));
  ok(d.f === "undefined" && !d.r && !d.att, "nessun __stageplotRender né __RENDER nell'editor normale");
  ok(d.sb === "object", "nell'editor normale window.supabase c'è (CDN self-hosted)");
  await ctx.close();
}

console.log("== fedeltà pixel PNG e PDF sui progetti del collaudo ==");
const MIS = { png: [], pdf: [] };
{
  const E = await editor(), R = await rendering();
  for (const { n: nome, doc } of progetti) {
    const nScene = (doc.variants || []).length || 1;
    const scene = RAPIDO ? [null] : (nScene > 1 && nome === "01" ? [null, 1] : [null]);
    for (const i of scene) {
      const tag = nome + (i == null ? "" : "/scena" + i);
      const nit = await apriEditor(E.p, doc, i);
      const t0 = Date.now(); const eB64 = await pngEditor(E.p); const tE = Date.now() - t0;
      const t1 = Date.now(); const r = await R.p.evaluate(([doc, i]) => __stageplotRender(doc, { formato: "png", scena: i == null ? undefined : i }), [doc, i]); const tR = Date.now() - t1;
      if (!r.ok) { ok(false, tag + " PNG render: " + r.errore); continue; }
      const c = await confronta(E.p, eB64, r.base64);
      const bene = c.dim ? false : (c.max <= SOGLIA_CANALE ? true : c.diff / c.tot <= SOGLIA_PX);
      ok(bene, `${tag} PNG ${nit} elementi: ${c.dim ? "DIMENSIONI " + c.dim : c.w + "×" + c.h + ", pixel diversi " + c.diff + " (" + (100 * c.diff / c.tot).toFixed(4) + " %), scarto max " + c.max}`);
      if (OUT) writeFileSync(join(OUT, "png_" + tag.replace("/", "_") + "_render.png"), Buffer.from(r.base64, "base64"));
      MIS.png.push({ tag, elementi: nit, editor_ms: tE, render_ms: tR, diff: c.diff ?? null, max: c.max ?? null, w: c.w, h: c.h });
    }
  }
  /* PDF: stesso numero di pagine e stesso testo, editor (pdfCostruisciDoc, foglio palco) contro render */
  for (const { n: nome, doc } of progetti.slice(0, RAPIDO ? 2 : 8)) {
    const eP = await E.p.evaluate(async (doc) => {
      loadDoc(doc); render();
      const paper = document.getElementById("pdfPaper").value || "a4", sel = pdfScaleValue(), hd = (document.getElementById("pdfHeader") || {}).value || "", o = pdfOrientValue(paper, sel, hd), N = resolveScale(paper, sel, o, cartHFor(hd, paper, o));
      if (!N) return { skip: true };
      const t = performance.now(); const r = await pdfCostruisciDoc(paper, N, o, hd, "palco"); const d = r.doc.output("datauristring");
      return { b64: d.slice(d.indexOf("base64,") + 7), nome: r.nome, ms: Math.round(performance.now() - t) };
    }, doc);
    if (eP.skip) { console.log("  – " + nome + " PDF: il palco non entra, saltato"); continue; }
    const t1 = Date.now();
    const rP = await R.p.evaluate((doc) => __stageplotRender(doc, { formato: "pdf" }), doc);
    if (!rP.ok) { ok(false, nome + " PDF render: " + rP.errore); continue; }
    const A = pdfInfo(eP.b64), B = pdfInfo(rP.base64);
    ok(A.pagine === B.pagine && A.pagine >= 1, `${nome} PDF: pagine editor ${A.pagine} = render ${B.pagine}`);
    ok(A.testo.length > 0 && A.testo === B.testo, `${nome} PDF: stesso testo estratto (${A.testo.length} caratteri)`);
    ok(rP.nome_file.toLowerCase().endsWith(".pdf"), `${nome} PDF: nome file «${rP.nome_file}»`);
    if (OUT) writeFileSync(join(OUT, "pdf_" + nome + "_render.pdf"), Buffer.from(rP.base64, "base64"));
    MIS.pdf.push({ nome, pagine: A.pagine, editor_ms: eP.ms, render_ms: Date.now() - t1 });
  }
  /* tempi: scena da 158 elementi (progetto 01, scena 0) e da 632 (la stessa ×4, sfalsata): caricamento della pagina, disegno PNG, disegno PDF «Palco» */
  console.log("== tempi ==");
  const base = progetti[0].doc, v0 = base.variants[0], clone = (k) => JSON.parse(JSON.stringify(v0.state.items)).map((it, j) => ({ ...it, id: "c" + k + "_" + j, x: (it.x || 0) + (k % 2) * 60, y: (it.y || 0) + (k >> 1) * 60 }));
  const grande = JSON.parse(JSON.stringify(base)); const st = grande.variants[0].state; st.items = [0, 1, 2, 3].flatMap(clone);
  for (const [et, d] of [["158", { ...base, active: v0.id, variants: [v0] }], ["632", { ...base, active: v0.id, variants: [grande.variants[0]] }]]) {
    const r = await rendering(); const nit = d.variants[0].state.items.length;
    const png = await r.p.evaluate(async (d) => { const t = performance.now(); const x = await __stageplotRender(d, { formato: "png" }); return { ok: x.ok, errore: x.errore, ms: Math.round(performance.now() - t), kb: x.ok ? Math.round(x.base64.length * 0.75 / 1024) : 0 }; }, d);
    const pdf = await r.p.evaluate(async (d) => { const t = performance.now(); const x = await __stageplotRender(d, { formato: "pdf" }); return { ok: x.ok, errore: x.errore, ms: Math.round(performance.now() - t), kb: x.ok ? Math.round(x.base64.length * 0.75 / 1024) : 0 }; }, d);
    ok(png.ok && pdf.ok, `${nit} elementi: caricamento pagina ${r.caricamento_ms} ms · PNG ${png.ms} ms (${png.kb} KB) · PDF ${pdf.ms} ms (${pdf.kb} KB)` + (png.errore || pdf.errore ? " ERRORE " + (png.errore || pdf.errore) : ""));
    MIS.tempi = (MIS.tempi || []).concat([{ elementi: nit, caricamento_ms: r.caricamento_ms, png_ms: png.ms, png_kb: png.kb, pdf_ms: pdf.ms, pdf_kb: pdf.kb }]);
    await r.ctx.close();
  }
  await E.ctx.close(); await R.ctx.close();
}
await b.close();
console.log(`\n${n - ko}/${n} ok`);
if (OUT) writeFileSync(join(OUT, "banco_risultati.txt"), righe.join("\n") + "\n\n" + JSON.stringify(MIS, null, 1));
process.exit(ko ? 1 : 0);
