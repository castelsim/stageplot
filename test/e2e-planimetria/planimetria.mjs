/* Banco nel browser del TETTO ALLA PLANIMETRIA (22/12/2026), FUORI dalla CI come gli altri e2e-*.
   Genera nel browser immagini grandi sintetiche (nessun dato vero), le passa da venueLoadFile e misura peso e lato dopo l'import.
   Uso:  node test/e2e-planimetria/planimetria.mjs        SP_ROOT=<albero da provare>  PW_BROWSER=chromium|webkit
   Playwright viene da STAGEPLOT/review (REVIEW_DIR). Esce con codice 1 se un controllo fallisce. */
import { createRequire } from "node:module";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
const require = createRequire((process.env.REVIEW_DIR || homedir() + "/COWORK/STAGEPLOT/review") + "/package.json");
const pw = require("playwright");
const ROOT = process.env.SP_ROOT || join(dirname(fileURLToPath(import.meta.url)), "../..");
const T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json" };
let n = 0, ko = 0; const ok = (c, m) => { n++; if (!c) ko++; console.log((c ? "  ok  " : "  KO  ") + m); };
const browser = await pw[process.env.PW_BROWSER || "chromium"].launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 800 }, serviceWorkers: "block", locale: "it-IT" });
await ctx.addInitScript(() => { try { localStorage.setItem("sp_onboarded", "1"); localStorage.setItem("sp_welcome", "1"); } catch (e) {} });
await ctx.route("**/*", (r) => {
  const u = new URL(r.request().url()); if (u.hostname !== "stageplot.it") return r.abort();
  let f = join(ROOT, decodeURIComponent(u.pathname)); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
  if (!existsSync(f)) return r.fulfill({ status: 404, body: "" });
  r.fulfill({ status: 200, contentType: T[extname(f)] || "application/octet-stream", body: readFileSync(f) });
});
const p = await ctx.newPage(); const err = []; p.on("pageerror", (e) => err.push(e.message));
await p.goto("https://stageplot.it/app/", { waitUntil: "load" });
await p.waitForTimeout(1500);

/* Immagini sintetiche: «pianta» a tratto sottile + rumore (scansione), PNG pesanti come quelle vere. */
const casi = [
  { nome: "scansione 6000×4000 (PNG rumoroso)", w: 6000, h: 4000, rumore: 40, alpha: false },
  { nome: "pianta 4000×2800 (PNG, rumore leggero)", w: 4000, h: 2800, rumore: 14, alpha: false },
  { nome: "pianta con trasparenza 2800×2000 (PNG alpha)", w: 2800, h: 2000, rumore: 30, alpha: true },
  { nome: "piccola 1200×800 (resta com'è)", w: 1200, h: 800, rumore: 0, alpha: false, piccola: true },
];
const out = [];
for (const c of casi) {
  const r = await p.evaluate(async (c) => {
    const cv = document.createElement("canvas"); cv.width = c.w; cv.height = c.h; const g = cv.getContext("2d");
    if (!c.alpha) { g.fillStyle = "#fff"; g.fillRect(0, 0, c.w, c.h); }
    g.strokeStyle = "#222"; g.lineWidth = Math.max(1, c.w / 3000); g.fillStyle = "#222"; g.font = Math.round(c.w / 150) + "px sans-serif";
    for (let i = 0; i < 40; i++) { g.strokeRect(c.w * (0.05 + (i % 8) * 0.11), c.h * (0.08 + Math.floor(i / 8) * 0.17), c.w * 0.09, c.h * 0.14); g.fillText("Sala " + i, c.w * (0.06 + (i % 8) * 0.11), c.h * (0.12 + Math.floor(i / 8) * 0.17)); }
    if (c.rumore) { const id = g.getImageData(0, 0, c.w, c.h), d = id.data; let s = 12345; for (let i = 0; i < d.length; i += 4) { s = (s * 1103515245 + 12345) & 0x7fffffff; const v = ((s >> 8) % (c.rumore * 2)) - c.rumore; d[i] = Math.max(0, Math.min(255, d[i] + v)); d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + v)); d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + v)); if (c.alpha) d[i + 3] = 255 - ((s >> 3) % 40); } g.putImageData(id, 0, 0); }
    const blob = await new Promise((res) => cv.toBlob(res, c.piccola ? "image/jpeg" : "image/png", 0.8));
    const file = new File([blob], "prova.png", { type: blob.type });
    window.__toasts = []; const tp = window.__toast; window.__toast = (m, e) => { window.__toasts.push([m, !!e]); };
    state.venue = null; const prima = blob.size;
    venueLoadFile(file);
    for (let i = 0; i < 200 && !(state.venue && state.venue._dataUrl) && !window.__toasts.some((t) => t[1]); i++) await new Promise((r) => setTimeout(r, 100));
    const du = state.venue && state.venue._dataUrl || "", b64 = du.slice(du.indexOf(",") + 1);
    const res = { prima, dopo: du ? Math.floor(b64.length * 3 / 4) : 0, lato: state.venue ? Math.max(state.venue._imgW, state.venue._imgH) : 0, tipo: du.slice(5, du.indexOf(";")), toasts: window.__toasts };
    window.__toast = tp; return res;
  }, c);
  out.push([c, r]);
  const MB = (b) => (b / 1048576).toFixed(2) + " MB";
  console.log("· " + c.nome + " [" + r.prima + "→" + r.dopo + "]: " + MB(r.prima) + " → " + MB(r.dopo) + ", lato " + r.lato + " px, " + r.tipo + (r.toasts.length ? " | «" + r.toasts.map((t) => t[0]).join("» «") + "»" : ""));
}
const TETTO = 2 * 1048576;
for (const [c, r] of out) {
  if (c.piccola) { ok(Math.abs(r.dopo - r.prima) <= 2 && r.lato === c.w && !r.toasts.length, "«" + c.nome + "»: invariata, nessun messaggio"); continue; }
  /* rilettura #370: mai rifiutata, nemmeno su Safari (niente WebP): PNG ridotto o JPEG su fondo bianco */
  ok(r.dopo > 0 && r.dopo <= TETTO, "«" + c.nome + "»: peso entro 2 MB, mai rifiutata");
  if (c.alpha && r.tipo === "image/jpeg") ok(r.toasts.some((t) => /fondo bianco/.test(t[0])), "«" + c.nome + "»: JPEG su fondo bianco, detto nel messaggio");
  ok(r.toasts.some((t) => /ridotta/i.test(t[0])), "«" + c.nome + "»: messaggio «ridotta»");
}
ok(out.slice(0, 2).every(([, r]) => r.lato >= 2000), "lato lungo ≥ 2000 px (leggibile in A3 1:100)");
/* ===== Percorsi senza «Importa planimetria» (22/12/2026, «TETTO PLANIMETRIA 2»): documento preparato, colonna cloud, Alleggerisci ===== */
for (const alpha of [false, true]) {
  const r = await p.evaluate(async (alpha) => {
    const W = 6000, H = 4000, cv = document.createElement("canvas"); cv.width = W; cv.height = H; const g = cv.getContext("2d");
    if (!alpha) { g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); }
    g.strokeStyle = "#222"; g.lineWidth = 2; for (let i = 0; i < 40; i++) g.strokeRect(W * (0.05 + (i % 8) * 0.11), H * (0.08 + Math.floor(i / 8) * 0.17), W * 0.09, H * 0.14);
    const id = g.getImageData(0, 0, W, H), d = id.data; let sd = 777;
    for (let i = 0; i < d.length; i += 4) { sd = (sd * 1103515245 + 12345) & 0x7fffffff; const q = alpha ? ((sd >> 8) & 3) * 20 : ((sd >> 8) & 31) * 8; d[i] = Math.abs(d[i] - q); d[i + 1] = Math.abs(d[i + 1] - q); d[i + 2] = Math.abs(d[i + 2] - q);   /* sottratto: sul bianco una somma si fermerebbe a 255 */ if (alpha) d[i + 3] = 90; }
    g.putImageData(id, 0, 0);
    const durl = cv.toDataURL("image/png"), pesoB = (u) => Math.floor((u.length - u.indexOf(",") - 1) * 3 / 4);
    const cal = { p1: { x: 100, y: 200 }, p2: { x: 900, y: 200 }, realCm: 800 };
    const mkVen = () => ({ enabled: true, locked: true, name: "p", x: 12.5, y: -30, w: 1850, h: 1233.3, rot: 2, opacity: 40, calibration: JSON.parse(JSON.stringify(cal)), _dataUrl: durl, _imgW: W, _imgH: H });
    const misure = (v) => JSON.stringify([v.x, v.y, v.w, v.h, v.rot, v.opacity, v.calibration]);
    const toasts = []; const tp = window.__toast; window.__toast = (m, e) => { toasts.push([m, !!e]); };
    const out = { prima: pesoB(durl) };
    /* 1. documento preparato (file .stageplot.json, copia da un altro progetto, duplica versione) */
    const prep = { variants: [{ id: "a", state: { venue: mkVen() } }, { id: "b", state: { venue: mkVen() } }], active: "a", extra: {} };
    await new Promise((res) => venueRiduciPreparato(prep, res));
    const v0 = prep.variants[0].state.venue; out.prep = { dopo: pesoB(v0._dataUrl), lato: Math.max(v0._imgW, v0._imgH), misure: misure(v0) === misure(mkVen()), asp: (v0._imgW / v0._imgH) / (W / H), tipo: v0._dataUrl.slice(5, v0._dataUrl.indexOf(";")) };
    /* il file ridotto è davvero un'immagine leggibile con le misure dichiarate */
    const im = new Image(); await new Promise((res) => { im.onload = res; im.onerror = res; im.src = v0._dataUrl; }); out.prep.reale = [im.naturalWidth, im.naturalHeight, v0._imgW, v0._imgH];
    out.prep.toast = toasts.length;
    /* 2. colonna venue_image del cloud (copia dal cloud o da link) */
    const col = JSON.stringify({ _venueDoc: 1, active: "a", images: { a: { name: "p", _dataUrl: durl, _imgW: W, _imgH: H } } });
    toasts.length = 0; const ris = await new Promise((res) => venueRiduciBundle(col, (raw, info) => res({ raw, info })));
    const bb = JSON.parse(ris.raw); out.col = { dopo: pesoB(bb.images.a._dataUrl), lato: bb.images.a._imgW };
    /* 3. Alleggerisci su una planimetria già caricata */
    state.venue = mkVen(); cacheVenueImg(state.venue, activeVar); toasts.length = 0;
    venueLightenCurrent();
    for (let i = 0; i < 300 && state.venue._dataUrl === durl && !toasts.some((t) => t[1] || /minimo/.test(t[0])); i++) await new Promise((res) => setTimeout(res, 100));
    out.all = { dopo: pesoB(state.venue._dataUrl), misure: misure(state.venue) === misure(mkVen()), toasts: toasts.map((t) => t[0]) };
    window.__toast = tp; return out;
  }, alpha);
  const nome = alpha ? "PNG con trasparenza 6000×4000" : "PNG opaco 6000×4000";
  console.log("· " + nome + ": " + (r.prima / 1048576).toFixed(1) + " MB → doc " + (r.prep.dopo / 1048576).toFixed(2) + " MB (" + r.prep.lato + " px, " + r.prep.tipo + "), colonna " + (r.col.dopo / 1048576).toFixed(2) + " MB, Alleggerisci " + (r.all.dopo / 1048576).toFixed(2) + " MB");
  ok(r.prep.dopo > 0 && r.prep.dopo <= TETTO, "«" + nome + "»: documento preparato entro 2 MB");
  ok(r.prep.misure, "«" + nome + "»: x, y, w, h, rotazione, opacità e calibrazione identiche dopo la riduzione");
  ok(Math.abs(r.prep.asp - 1) < 0.002, "«" + nome + "»: proporzioni conservate (scala in cm per pixel coerente)");
  ok(r.prep.reale[0] === r.prep.reale[2] && r.prep.reale[1] === r.prep.reale[3], "«" + nome + "»: _imgW/_imgH dicono la misura vera del file ridotto " + JSON.stringify(r.prep.reale));
  ok(r.prep.toast === 1, "«" + nome + "»: un solo messaggio, e c'è");
  ok(r.col.dopo > 0 && r.col.dopo <= TETTO, "«" + nome + "»: colonna venue_image entro 2 MB");
  ok(r.all.dopo > 0 && r.all.dopo <= TETTO && r.all.misure && !r.all.toasts.some((t) => /minimo/.test(t)), "«" + nome + "»: Alleggerisci porta sotto 2 MB senza toccare la scala, mai «già al minimo» " + JSON.stringify(r.all.toasts));
}
ok(!err.length, "nessun errore di pagina" + (err.length ? ": " + err[0] : ""));
console.log((ko ? "KO " : "OK ") + (n - ko) + "/" + n); await browser.close(); process.exit(ko ? 1 : 0);
