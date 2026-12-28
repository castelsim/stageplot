/* L5 (27/12/2026): la testata del link condiviso (data, luogo, palco, organico; titolo su due righe). FUORI dalla CI, come le altre di questa cartella.
   Dati finti; la risposta di get-shared-project è simulata. Uso: node test/e2e-esporta/ux-l5.mjs   (SCHERMI=<cartella> per le schermate) */
import { chromium, pagina, VISTE, ROOT } from "./comune.mjs";
import { mkdirSync, readFileSync, existsSync, statSync } from "node:fs";
import { join, extname } from "node:path";
const SCHERMI = process.env.SCHERMI || ""; if (SCHERMI) mkdirSync(SCHERMI, { recursive: true });
let n = 0, ko = 0; const ok = (c, m) => { n++; if (!c) { ko++; console.log("  KO  " + m); } };
const b = await chromium.launch();
const casi = {
  pieno: { titolo: "Concerto di prova dell'orchestra e coro", luogo: "Teatro di prova, sala grande", data: "2027-03-06", ora: "21:00", orchestra: true },
  nudo: { titolo: "Band di prova v3" },
  lungo: { titolo: "Rassegna di prova dei complessi musicali della zona, serata finale con tutti i gruppi e il coro dei bambini" },
  corto: { titolo: "Trio" },
  soloLuogo: { titolo: "Band di prova", luogo: "Circolo di prova con un nome piuttosto lungo per vedere come va a capo la riga" },
};
const { ctx: ca, p: pa } = await pagina(b, VISTE.pc);
const docs = {};
for (const [k, o] of Object.entries(casi)) docs[k] = await pa.evaluate((o) => {
  state.titolo = o.titolo; state.stage = { w: 1400, d: 900, blocks: [{ x: 0, y: 0, w: 1400, d: 900 }] }; recalcStageBBox(); state.items = [];
  const pon = (t, x, y) => { const it = addItem(t, { x, y }, true); if (it) Object.assign(it, { x, y }); };
  if (o.orchestra) { for (let i = 0; i < 10; i++) pon("cantante", 200 + i * 100, 500); pon("direttore", 700, 750); } else { pon("batteria", 700, 300); pon("cantante", 700, 650); pon("wedge", 700, 760); }
  state.luogo = o.luogo || ""; state.evDate = o.data || ""; state.evTime = o.ora || ""; if (o.orchestra) state.pdfOrganico = true; else delete state.pdfOrganico;
  try { autoInputs(); autoOutputs(); } catch (e) {} fit(); render(); return docToJSON();
}, o);
await ca.close();
async function vista([w, h, mob], caso, { dark = false, lang = "it", veste = false, piuRecente = false } = {}) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: mob, hasTouch: mob, deviceScaleFactor: mob ? 2 : 1, serviceWorkers: "block", locale: "it-IT", timezoneId: "Europe/Rome", colorScheme: dark ? "dark" : "light" });
  await ctx.addInitScript(() => { try { localStorage.setItem("sp_onboarded", "1"); localStorage.setItem("sp_welcome", "1"); } catch (e) {} });
  const T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };
  await ctx.route("**/*", async (r) => {
    const u = new URL(r.request().url());
    if (u.hostname.endsWith("supabase.co") && u.pathname.includes("get-shared-project")) return r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ kind: "project", title: casi[caso].titolo, data: JSON.parse(docs[caso]), venue_image: null, updated_at: "2026-12-10T10:00:00Z", is_locked: false, piuRecente }) });
    if (u.hostname !== "stageplot.it") return r.abort();
    let f = join(ROOT, decodeURIComponent(u.pathname)); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
    if (!existsSync(f)) return r.fulfill({ status: 404, body: "" });
    return r.fulfill({ status: 200, contentType: T[extname(f)] || "application/octet-stream", body: readFileSync(f) });
  });
  const p = await ctx.newPage(); p.__err = []; p.on("pageerror", (e) => p.__err.push(e.message));
  await p.goto("https://stageplot.it/app/?view=tokenfinto&lang=" + lang + "&veste=" + (veste ? "tavola" : "no"), { waitUntil: "load" }); await p.waitForTimeout(3000);
  return { ctx, p };
}
const misura = (p) => p.evaluate(() => {
  const r = (id) => { const e = document.getElementById(id); if (!e || e.hidden || !e.offsetParent && getComputedStyle(e).position !== "fixed") return null; const q = e.getBoundingClientRect(); return { t: q.top, b: q.bottom, l: q.left, r: q.right, h: q.height, w: q.width }; };
  const main = document.querySelector("main").getBoundingClientRect(), piu = r("viewPiuRecente"), tit = document.getElementById("viewRole"), dati = document.getElementById("viewDati");
  return { bar: r("viewBar"), tit: r("viewRole"), dati: r("viewDati"), datiTesto: !dati || dati.hidden ? "" : dati.textContent.replace(/\u00a0/g, " "), pdf: r("viewPdf"), copia: r("viewCopy"), mainTop: main.top, piu, titolo: tit.title,
    righe: Math.round(tit.getBoundingClientRect().height / parseFloat(getComputedStyle(tit).lineHeight) || 1), testa: document.body.classList.contains("view-testa"), iw: innerWidth, ih: innerHeight, sw: document.documentElement.scrollWidth,
    testoVisibile: ["viewBar", "viewLists"].map((i) => document.getElementById(i).innerText).join(" ") + " " + document.querySelector("main").innerText, svg: (() => { const s = document.querySelector("main svg"); if (!s) return null; const q = s.getBoundingClientRect(); return { t: q.top, b: q.bottom }; })() };
});
const larghezze = [[320, 640, true], VISTE.iphone, [768, 1024, true], [900, 700, false], VISTE.pc];
for (const caso of Object.keys(casi)) for (const v of larghezze) for (const g of [{}, { veste: true, dark: true, lang: "en" }]) {
  const eti = caso + " " + v[0] + (g.veste ? " tavola scuro en" : "");
  const { ctx, p } = await vista(v, caso, g); const s = await misura(p);
  ok(p.__err.length === 0, eti + ": console " + p.__err.slice(0, 2).join(" | "));
  ok(s.tit && s.tit.h > 10 && s.tit.w > 10, eti + ": titolo visibile (alto " + (s.tit && s.tit.h) + ", largo " + (s.tit && s.tit.w) + ")");
  ok(s.titolo === casi[caso].titolo, eti + ": la frase intera è nel title");
  ok(s.pdf && s.pdf.r <= s.iw + 0.5 && s.pdf.l >= 0 && s.pdf.b <= s.ih, eti + ": «Scarica PDF» tutto dentro lo schermo");
  ok(s.copia && s.copia.r <= s.iw + 0.5, eti + ": «Crea una copia» dentro lo schermo");
  ok(s.sw <= s.iw, eti + ": niente scorrimento orizzontale");
  ok(s.tit.b <= s.bar.b + 0.5 && s.pdf.b <= s.bar.b + 0.5 && (!s.dati || s.dati.b <= s.bar.b + 0.5), eti + ": titolo, dati e PDF dentro la barra scura");
  ok(s.mainTop >= s.bar.b - 0.5, eti + ": il disegno parte sotto la barra (" + s.mainTop + " / " + s.bar.b + ")");
  ok(s.tit.r <= (s.pdf.t < s.tit.b && s.pdf.b > s.tit.t ? s.pdf.l + 0.5 : s.iw + 0.5), eti + ": il titolo non finisce sotto i bottoni");
  ok(!s.dati === !(casi[caso].data || casi[caso].luogo), eti + ": la riga dei dati c'è solo con data o luogo");
  if (caso === "corto" && v[0] >= 390) ok(!s.testa && s.bar.h === 44, eti + ": senza dati e titolo che ci sta la barra è com'era (44 px, " + s.bar.h + ")");
  if (caso === "lungo" && v[0] <= 390) ok(s.righe === 2, eti + ": titolo lungo su due righe (" + s.righe + ")");
  if (caso === "pieno") ok(/2027/.test(s.datiTesto) && /21:00/.test(s.datiTesto) && /Teatro di prova, sala grande/.test(s.datiTesto) && (g.lang === "en" ? /Sat.*6 Mar 2027.*stage 14 × 9 m.*Lineup: / : /sab 6 mar 2027.*palco 14 × 9 m.*Organico: /).test(s.datiTesto), eti + ": riga «" + s.datiTesto + "»");
  if (g.lang === "en") ok(!/Bozza|Sola lettura/.test(s.testoVisibile) && (v[0] < 900 || /Draft/.test(s.testoVisibile)), eti + ": in inglese il bollino dice «Draft», niente scritte dell'app in italiano");
  const m = s.testoVisibile.match(/.{0,30}(channel|canali|monitor|microfon).{0,30}/i); ok(!m, eti + ": niente canali o monitor (funzioni chiuse, M-113): " + JSON.stringify(m && m[0]));
  if (SCHERMI && (v[0] === 390 || v[0] === 1440)) await p.screenshot({ path: join(SCHERMI, caso + "_" + v[0] + (g.veste ? "_tavola-scuro-en" : "") + ".png") });
  await ctx.close();
}
/* link fisso superato: l'avviso giallo sta sotto la barra alta, e il disegno sotto l'avviso; poi si allarga la finestra */
for (const g of [{}, { veste: true }]) {
  const { ctx, p } = await vista(VISTE.iphone, "pieno", { piuRecente: true, ...g }); let s = await misura(p);
  ok(s.piu && s.piu.t >= s.bar.b - 0.5 && s.mainTop >= s.piu.b - 0.5, "avviso versione recente: sotto la barra, disegno sotto l'avviso " + JSON.stringify([s.bar.b, s.piu, s.mainTop]));
  await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(700); s = await misura(p);
  ok(s.tit.h > 10 && s.mainTop >= s.piu.b - 0.5 && s.piu.t >= s.bar.b - 0.5, "telefono girato: barra, avviso e disegno ancora in fila " + JSON.stringify([s.bar.b, s.piu, s.mainTop]));
  await ctx.close();
}
await b.close();
console.log(ko ? "✗ " + ko + " KO su " + n : "✓ " + n + " controlli");
process.exit(ko ? 1 : 0);
