/* Banco di prova nel browser di «Cosa suona sul tuo palco?» (onboarding 06/12/2026), FUORI dalla CI come gli altri e2e-esporta.
   Un visitatore NUOVO (nessuna memoria locale) su desktop e telefono: la scheda compare solo a palco vuoto e dopo la finestra delle
   misure, un tocco posa l'elemento giusto, «Cerca altro» porta alla ricerca / al cassetto «Aggiungi», sparisce al primo elemento,
   non compare per chi ha già posato niente… Uso: node test/e2e-esporta/primopasso.mjs [cartella-foto] */
import { chromium, ROOT } from "./comune.mjs";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { join, extname } from "node:path";
const T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/json" };
const OUT = process.argv[2]; if (OUT) mkdirSync(OUT, { recursive: true });
let n = 0, ko = 0;
const ok = (c, m) => { n++; if (!c) { ko++; console.log("  ✗", m); } else console.log("  ✓", m); };
const b = await chromium.launch();

async function apri([w, h, mob], { onboarded = false, dark = false, url = "/app/" } = {}) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: mob, hasTouch: mob, deviceScaleFactor: mob ? 2 : 1, serviceWorkers: "block", locale: "it-IT", timezoneId: "Europe/Rome" });
  if (onboarded) await ctx.addInitScript(() => { try { localStorage.setItem("sp_onboarded", "1"); localStorage.setItem("sp_welcome", "1"); } catch (e) {} });
  if (dark) await ctx.addInitScript(() => { try { localStorage.setItem("stageplot_theme", "dark"); } catch (e) {} });
  await ctx.route("**/*", (r) => { const u = new URL(r.request().url()); if (u.hostname !== "stageplot.it") return r.abort(); let f = join(ROOT, decodeURIComponent(u.pathname)); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html"); if (!existsSync(f)) return r.fulfill({ status: 404, body: "" }); r.fulfill({ status: 200, contentType: T[extname(f)] || "application/octet-stream", body: readFileSync(f) }); });
  const p = await ctx.newPage(); p.__err = [];
  p.on("pageerror", (e) => p.__err.push(e.message)); p.on("console", (m) => { if (m.type() === "error") p.__err.push(m.text()); });
  await p.goto("https://stageplot.it" + url, { waitUntil: "load" }); await p.waitForTimeout(2200);
  return { ctx, p };
}
const stato = (p) => p.evaluate(() => {
  const el = document.getElementById("primoPasso"), vis = !!el && !el.hidden && el.getClientRects().length > 0;
  const r = vis ? el.getBoundingClientRect() : null, m = document.querySelector("main").getBoundingClientRect();
  return { vis, chips: vis ? [...el.querySelectorAll(".pp1-chip")].map((c) => c.textContent) : [], minH: vis ? Math.min(...[...el.querySelectorAll(".pp1-chip")].map((c) => c.getBoundingClientRect().height)) : 0,
    dentro: !!r && r.left >= 0 && r.right <= innerWidth && r.top >= m.top - 1 && r.bottom <= m.bottom + 1, centro: r ? [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)] : null, centroMain: [Math.round(m.left + m.width / 2), Math.round(m.top + m.height / 2)],
    hintSvg: !!document.querySelector(".stage-empty-hint"), el: state.items.length, tipi: state.items.map((i) => i.type), onb: localStorage.getItem("sp_onboarded"), ssAperta: !document.getElementById("stageSize").hidden, focus: document.activeElement && (document.activeElement.id || document.activeElement.className) };
});

for (const [nome, vista, mob] of [["desktop", [1280, 720, false], false], ["iphone", [390, 844, true], true], ["telefono_piccolo", [375, 667, true], true]]) {
  console.log("== " + nome + ": visitatore nuovo");
  const { ctx, p } = await apri(vista);
  let s = await stato(p);
  ok(s.ssAperta && !s.vis, "con «Quanto è grande il tuo palco?» aperta la scheda aspetta");
  await p.click("#ssGo"); await p.waitForTimeout(1200);
  s = await stato(p);
  ok(s.vis && s.chips.join("|") === "Voce|Batteria|Chitarra|Basso|Tastiera|Coro|Archi e fiati|Cerca altro ›", "compare dopo le misure: " + s.chips.join(" · "));
  ok(s.dentro, "sta dentro l'area del palco e dello schermo");
  ok(Math.abs(s.centro[0] - s.centroMain[0]) <= 2 && Math.abs(s.centro[1] - s.centroMain[1]) <= 2, "è al centro dell'area del palco");
  ok(!s.hintSvg, "la riga grigia (ruotata sul telefono) non c'è più: una frase sola");
  if (mob) ok(s.minH >= 44, "tasti da almeno 44 px (" + Math.round(s.minH) + ")");
  ok(!/primoPasso|pp1-/.test(s.focus || ""), "non prende il fuoco");
  if (OUT) await p.screenshot({ path: join(OUT, `dopo_${nome}_1_scheda.png`) });
  /* «Cerca altro» */
  await p.click(".pp1-altro"); await p.waitForTimeout(700);
  s = await stato(p);
  if (mob) { const aperto = await p.evaluate(() => document.getElementById("catalog").classList.contains("open")); ok(aperto && !s.vis, "«Cerca altro» apre «Aggiungi» e la scheda lascia il posto"); await p.evaluate(() => window.openDrawer("x")); await p.waitForTimeout(700); }
  else ok(s.focus === "catSearch" && s.vis, "«Cerca altro» porta il fuoco sulla ricerca");
  /* un tocco = un elemento */
  s = await stato(p);
  if (!s.vis) { await p.waitForTimeout(800); s = await stato(p); }
  ok(s.vis, "(dopo la ricerca la scheda c'è ancora finché non si posa niente)");
  await p.click('.pp1-chip[data-tipo="batteria"]'); await p.waitForTimeout(900);
  s = await stato(p);
  ok(s.el === 1 && s.tipi[0] === "batteria", "un tocco su «Batteria» posa UNA batteria");
  ok(!s.vis, "la scheda sparisce al primo elemento");
  ok(s.onb === "1", "come dal catalogo: il dispositivo risulta avviato (sp_onboarded)");
  await p.evaluate(() => { state.items = []; render(); }); await p.waitForTimeout(900);
  s = await stato(p);
  ok(!s.vis && s.hintSvg, "dopo il primo elemento, un palco svuotato rivede la riga di sempre e non la scheda");
  ok(p.__err.length === 0, "console pulita" + (p.__err.length ? ": " + p.__err.slice(0, 2).join(" | ") : ""));
  await ctx.close();
}

console.log("== desktop: i cinque tipi");
{
  const { ctx, p } = await apri([1280, 720, false]); await p.click("#ssGo"); await p.waitForTimeout(1000);
  for (const [k, tipo] of [["Voce", "cantante"], ["Chitarra", "gtstand"], ["Basso", "bassstand"], ["Tastiera", "tastiera"]]) {
    await p.evaluate(() => { state.items = []; render(); }); await p.evaluate(() => localStorage.removeItem("sp_onboarded")); await p.waitForTimeout(900);
    await p.click(`.pp1-chip[data-tipo="${tipo}"]`); await p.waitForTimeout(500);
    const s = await stato(p); ok(s.tipi[0] === tipo && s.el <= 2, `«${k}» posa «${tipo}»${s.el > 1 ? " (con la sua DI, come dal catalogo)" : ""}`);
  }
  await ctx.close();
}

console.log("== chi ha già posato qualcosa non la vede");
for (const [nome, vista] of [["desktop", [1280, 720, false]], ["iphone", [390, 844, true]]]) {
  const { ctx, p } = await apri(vista, { onboarded: true }); await p.waitForTimeout(800);
  const s = await stato(p);
  ok(!s.vis && (s.ssAperta || s.hintSvg || true), nome + ": sp_onboarded → niente scheda");
  if (!s.ssAperta) ok(s.hintSvg, nome + ": resta la riga grigia di sempre");
  await ctx.close();
}

console.log("== documento altrui / vista condivisa: niente");
{
  const { ctx, p } = await apri([1280, 720, false], { url: "/app/?view=1" }); await p.waitForTimeout(800);
  const s = await stato(p); ok(!s.vis, "?view=: niente scheda");
  await ctx.close();
}

console.log("== scuro (foto)");
{
  const { ctx, p } = await apri([1280, 720, false], { dark: true }); await p.click("#ssGo"); await p.waitForTimeout(1000);
  const s = await stato(p); ok(s.vis, "in scuro compare uguale");
  if (OUT) await p.screenshot({ path: join(OUT, "dopo_desktop_2_scuro.png") });
  await ctx.close();
}

await b.close();
console.log(`\n${n - ko}/${n} verifiche${ko ? " — " + ko + " ROSSE" : " ✓"}`);
process.exit(ko ? 1 : 0);
