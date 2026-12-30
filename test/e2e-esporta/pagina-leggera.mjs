/* Pagina dell'editor senza commenti (scripts/pagina-leggera.mjs) contro quella del repo, nel browser vero (27/12/2026).
   1. a pagina ferma (senza JavaScript): stesso albero, nodo per nodo, tolti i commenti; stesse regole CSS lette dal browser; nessun elemento
      che cominciava o finiva con un commento di quelli che il codice raggiunge con firstChild/lastChild senza accorgersene;
   2. ad app partita con un disegno sul palco: stessi elementi e stessi STILI CALCOLATI (tutte le proprietà tranne transizioni e animazioni, che cambiano da sole; anche ::before e ::after),
      a 390 e 1440, chiaro e scuro, veste di oggi e veste «Tavola»; nessun errore in più.
   Mutazione: MUTA=1 cambia un colore nella pagina leggera e il banco deve diventare rosso.
   Uso: node test/e2e-esporta/pagina-leggera.mjs   (E2E_SOLO_CHROMIUM=1 salta WebKit) */
import { createRequire } from "node:module"; import { readFileSync, existsSync, statSync } from "node:fs"; import { join, extname } from "node:path"; import { homedir } from "node:os";
import { ROOT } from "./comune.mjs"; import { paginaLeggera } from "../../scripts/pagina-leggera.mjs";
const pw = createRequire((process.env.REVIEW_DIR || homedir() + "/COWORK/STAGEPLOT/review") + "/package.json")("playwright");
const T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2" };
const intera = readFileSync(join(ROOT, "app/index.html"), "utf8"); let leggera = process.env.UGUALE ? intera : paginaLeggera(intera);   /* UGUALE=1: la pagina contro sé stessa, per vedere il rumore del banco */
if (process.env.MUTA) { const i = leggera.lastIndexOf("</style>"); leggera = leggera.slice(0, i) + "\n#projTitle,h1,button{letter-spacing:.013em}" + leggera.slice(i); }
let ok = 0, ko = 0; const c = (v, m, x = "") => { v ? ok++ : ko++; console.log((v ? "  ✓ " : "  ✗ ") + m + (v ? "" : "  → " + String(x).slice(0, 700))); };

async function apri(b, html, { w, mob, scuro, tavola, js = true }) {
  const ctx = await b.newContext({ viewport: { width: w, height: mob ? 844 : 900 }, isMobile: mob, hasTouch: mob, javaScriptEnabled: js, serviceWorkers: "block", locale: "it-IT", timezoneId: "Europe/Rome", colorScheme: scuro ? "dark" : "light", reducedMotion: "reduce" });
  await ctx.addInitScript(() => { try { localStorage.setItem("sp_onboarded", "1"); localStorage.setItem("sp_welcome", "1"); } catch (e) {} });
  await ctx.route("**/*", (r) => { const u = new URL(r.request().url()); if (u.hostname !== "stageplot.it") return r.abort(); if (u.pathname === "/app/") return r.fulfill({ status: 200, contentType: T[".html"], body: html });
    const f = join(ROOT, decodeURIComponent(u.pathname)); if (!existsSync(f) || statSync(f).isDirectory()) return r.fulfill({ status: 404, body: "" }); r.fulfill({ status: 200, contentType: T[extname(f)] || "application/octet-stream", body: readFileSync(f) }); });
  const p = await ctx.newPage(); p.__err = []; p.on("pageerror", (e) => p.__err.push(e.message));
  await p.goto("https://stageplot.it/app/", { waitUntil: "load" });
  if (js) {
    await p.waitForFunction(() => window.__appPronta === true && _iconeStato === 2, null, { timeout: 30000 }); await p.waitForTimeout(1200);
    await p.evaluate(([scuro, tavola]) => { document.querySelectorAll(".modal").forEach((m) => (m.hidden = true)); document.body.classList.toggle("dark", scuro); document.documentElement.classList.toggle("veste-tavola", tavola);
      state.titolo = "Prova"; state.stage = { w: 1400, d: 900, blocks: [{ x: 0, y: 0, w: 1400, d: 900 }] }; recalcStageBBox(); state.items = [];
      for (const [t, x, y] of [["batteria", 700, 300], ["cantante", 700, 650], ["wedge", 700, 760], ["bassamp", 300, 300]]) { const it = addItem(t, { x, y }, true); if (it) Object.assign(it, { x, y }); } fit(); render(); }, [scuro, tavola]);
    /* la barra «PDF pronto» la decide un orologio ogni 1,5 s: la si chiama qui, così c'è (o non c'è) in tutte e due le pagine */
    await p.evaluate(() => pdfProntoAggiorna()); await p.waitForTimeout(700);
  }
  return { ctx, p };
}
/* la barra «pronto» compare con un timer di 1,5 s e, appena nata, cambia larghezza finché non ha il suo carattere: si fa comparire subito su tutte e due
   le pagine e si aspetta che sia ferma, o una la mostra e l'altra non ancora (rosso a caso nella CI, 27/12) */
const assesta = async (p) => { await p.evaluate(async () => { window.pdfProntoAggiorna?.(); await document.fonts.ready; });
  await p.waitForFunction(() => { const e = document.getElementById("pdfPronto"), w = e ? e.getBoundingClientRect().width + "|" + e.hidden : "no"; const f = window.__fermo || (window.__fermo = { w: "", n: 0 }); f.n = f.w === w ? f.n + 1 : 0; f.w = w; return f.n >= 5; }, null, { polling: 60, timeout: 10000 }); };
/* albero senza commenti, testo dei <style> a parte (lì i commenti spariscono per forza: si confrontano le regole) */
const fermo = () => { const l = [], capi = []; const giro = (n) => { for (const k of [...n.childNodes]) { if (k.nodeType === 8) { if (n.firstChild === k || n.lastChild === k) capi.push(n.nodeName + "#" + (n.id || "")); k.remove(); } else if (k.nodeType === 1) { if (k.nodeName === "STYLE") k.textContent = ""; giro(k); if (k.nodeName === "TEMPLATE") giro(k.content); } } };
  const regole = [...document.styleSheets].map((s) => { const g = (r) => [...r].map((x) => x.cssText).join("\n"); return g(s.cssRules); });
  giro(document); document.normalize(); const v = (n) => { l.push(n.nodeType + "|" + n.nodeName + "|" + (n.nodeType === 1 ? [...n.attributes].map((a) => a.name + "=" + a.value).join("¦") : (n.nodeValue || ""))); for (const k of n.childNodes) v(k); l.push("/"); }; v(document);
  return { l, capi, regole }; };
/* stili calcolati: una riga per elemento, tutte le proprietà; gli pseudo-elementi che non esistono (content: none) si segnano e basta */
const calcolati = () => { const nomi = [...getComputedStyle(document.body)], ESC = /^(transition|animation)/, prop = nomi.filter((n) => !ESC.test(n)).sort();   /* in ordine: il browser elenca le variabili CSS in un ordine suo */
  const out = [prop.join()];
  /* il numero in «L310_» è un contatore dei disegni fatti: dipende da quando arriva icons.js, non dalla pagina, e finisce anche nei valori (fill: url("#L310_…")). Si confronta l'ordine di comparsa, così due disegni diversi restano diversi */
  const visti = new Map(), senzaN = (t) => t.replace(/\bL\d+_/g, (m) => { if (!visti.has(m)) visti.set(m, "L§" + visti.size + "_"); return visti.get(m); });
  const imp = (s) => { let h = 5381; for (const n of prop) { const v = senzaN(s.getPropertyValue(n)); for (let i = 0; i < v.length; i++) h = (h * 33 ^ v.charCodeAt(i)) >>> 0; h = (h * 33 ^ 59) >>> 0; } return h.toString(36); };
  const psd = (e, q) => { const s = getComputedStyle(e, q); return s.content === "none" || s.content === "normal" ? "-" : imp(s); };
  for (const e of document.body.querySelectorAll("*")) out.push(e.nodeName + "#" + senzaN((e.id || "") + "." + (e.getAttribute("class") || "")) + " " + imp(getComputedStyle(e)) + " " + psd(e, "::before") + " " + psd(e, "::after"));
  return out; };
const diff = (a, b) => { const o = []; for (let i = 0; i < Math.max(a.length, b.length) && o.length < 3; i++) if (a[i] !== b[i]) o.push(i + ": " + String(a[i]).slice(0, 140) + " ≠ " + String(b[i]).slice(0, 140)); return o.join(" || "); };
const uguali = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

async function giro(nome, casi) {
  const b = await pw[nome].launch(); console.log("== " + nome);
  try {
    const f = await Promise.all([intera, leggera].map(async (h) => { const { ctx, p } = await apri(b, h, { w: 1440, js: false }); const r = await p.evaluate(fermo); await ctx.close(); return r; }));
    c(uguali(f[0].l, f[1].l), `pagina ferma: stesso albero, tolti i commenti (${f[0].l.length} passi)`, diff(f[0].l, f[1].l));
    /* tre fogli: l'app, la condivisione (data-cnd, a parte) e la veste «Tavola» */
    c(f[0].regole.length === 3 && f[0].regole[0].length > 1e5 && uguali(f[0].regole, f[1].regole), `stesse regole CSS lette dal browser (${f[0].regole.map((x) => x.length).join(" + ")} caratteri)`, f[0].regole.length + " fogli");
    console.log("    elementi che cominciavano o finivano con un commento: " + (f[0].capi.join(", ") || "nessuno"));
    for (const k of casi) {
      const t0 = Date.now(), [A, B] = await Promise.all([intera, leggera].map(async (h) => { const { ctx, p } = await apri(b, h, k); await assesta(p); return { s: await p.evaluate(calcolati), e: p.__err, p, ctx }; }));
      const n = `${k.w}${k.scuro ? " scuro" : " chiaro"}${k.tavola ? " Tavola" : ""}`, primo = A.s.findIndex((x, i) => x !== B.s[i]); let quali = "";
      if (primo >= 0) { const [x, y] = await Promise.all([A, B].map((z) => z.p.evaluate((i) => { const s = getComputedStyle(document.body.querySelectorAll("*")[i - 1] || document.body); return Object.fromEntries([...s].map((q) => [q, s.getPropertyValue(q)])); }, primo))); quali = Object.keys(x).filter((q) => x[q] !== y[q]).map((q) => q + ": " + x[q] + " ≠ " + y[q]).slice(0, 6).join(" · "); }
      c(A.s.length > 3000 && uguali(A.s, B.s), `${n}: stessi stili calcolati su ${A.s.length} elementi (e ::before, ::after) · ${((Date.now() - t0) / 1000).toFixed(0)} s`, A.s.length + "/" + B.s.length + " diversi " + A.s.filter((x, i) => x !== B.s[i]).length + " · " + quali + " || " + diff(A.s, B.s));
      await A.ctx.close(); await B.ctx.close();
      c(uguali(A.e, B.e), `${n}: nessun errore in più`, JSON.stringify([A.e, B.e]));
    }
  } finally { await b.close(); }
}
let tutti = []; for (const [w, mob] of [[390, true], [1440, false]]) for (const scuro of [false, true]) for (const tavola of [false, true]) tutti.push({ w, mob, scuro, tavola });
if (process.env.CASO) tutti = [tutti[+process.env.CASO]];
await giro("chromium", tutti);
if (!process.env.E2E_SOLO_CHROMIUM) await giro("webkit", tutti.filter((k) => k.scuro === k.tavola));
console.log(ko ? `✗ ${ko} rossi, ${ok} verdi` : `✓ ${ok} verdi`); process.exit(ko ? 1 : 0);
