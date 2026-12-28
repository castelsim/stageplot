/* Banco di prova nel browser di «E poi?» (onboarding L2, 06/12/2026), FUORI dalla CI come gli altri e2e-esporta.
   Dopo la scheda del primo elemento, sul telefono, finché i posati sono 1-5 e solo per chi l'ha vista: una riga bassa con i tasti non
   ancora posati. Verifica: tasti giusti, un tocco = un elemento, c'è ancora al 3°, sparisce al 6°, ✕ la spegne per sempre, NON copre il palco né i
   comandi (fascia riservata a `main`), solo telefono, solo nuovi, mai nel disegno/PDF/progetto salvato, una sola chiave locale nuova.
   Uso: node test/e2e-esporta/primopasso2.mjs [cartella-foto] */
import { chromium, ROOT } from "./comune.mjs";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { join, extname } from "node:path";
const T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/json" };
const OUT = process.argv[2]; if (OUT) mkdirSync(OUT, { recursive: true });
let n = 0, ko = 0;
const ok = (c, m) => { n++; if (!c) { ko++; console.log("  ✗", m); } else console.log("  ✓", m); };
const b = await chromium.launch();

async function apri([w, h, mob], { onboarded = false, dark = false, ctx0 = null } = {}) {
  const ctx = ctx0 || await b.newContext({ viewport: { width: w, height: h }, isMobile: mob, hasTouch: mob, deviceScaleFactor: mob ? 2 : 1, serviceWorkers: "block", locale: "it-IT", timezoneId: "Europe/Rome" });
  if (!ctx0) {
    if (onboarded) await ctx.addInitScript(() => { try { if (!sessionStorage.getItem("__init")) { localStorage.setItem("sp_onboarded", "1"); localStorage.setItem("sp_welcome", "1"); sessionStorage.setItem("__init", "1"); } } catch (e) {} });
    if (dark) await ctx.addInitScript(() => { try { localStorage.setItem("stageplot_theme", "dark"); } catch (e) {} });
    await ctx.route("**/*", (r) => { const u = new URL(r.request().url()); if (u.hostname !== "stageplot.it") return r.abort(); let f = join(ROOT, decodeURIComponent(u.pathname)); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html"); if (!existsSync(f)) return r.fulfill({ status: 404, body: "" }); r.fulfill({ status: 200, contentType: T[extname(f)] || "application/octet-stream", body: readFileSync(f) }); });
  }
  const p = await ctx.newPage(); p.__err = [];
  p.on("pageerror", (e) => p.__err.push(e.message)); p.on("console", (m) => { if (m.type() === "error") p.__err.push(m.text()); });
  await p.goto("https://stageplot.it/app/", { waitUntil: "load" }); await p.waitForTimeout(2200);
  return { ctx, p };
}
const stato = (p) => p.evaluate(() => {
  const R = (e) => { if (!e || !e.getClientRects().length) return null; const q = e.getBoundingClientRect(); return { l: Math.round(q.left), t: Math.round(q.top), r: Math.round(q.right), b: Math.round(q.bottom), w: Math.round(q.width), h: Math.round(q.height) }; };
  const el = document.getElementById("primoPasso2"), vis = !!el && !el.hidden && el.getClientRects().length > 0;
  const chips = vis ? [...el.querySelectorAll(".pp2-chip")] : [];
  const svg = document.querySelector("main svg"), ents = svg ? svg.getBoundingClientRect() : null;
  /* il pezzo trovato con 60 caratteri attorno, o "" */
  const pezzo = (t, re) => { const m = re.exec(t || ""); return m ? t.slice(Math.max(0, m.index - 60), m.index + m[0].length + 60) : ""; };
  return { vis, rect: vis ? R(el) : null, titolo: vis ? el.querySelector(".pp2-t").textContent : "", chips: chips.map((c) => c.textContent), minH: chips.length ? Math.min(...chips.map((c) => c.getBoundingClientRect().height)) : 0,
    main: R(document.querySelector("main")), peek: R(document.getElementById("mPeek")), dock: R(document.getElementById("mDock")), l1: !!document.getElementById("primoPasso") && !document.getElementById("primoPasso").hidden,
    pp2on: document.body.classList.contains("pp2-on"), hasSel: document.body.classList.contains("m-has-sel"), ppH: getComputedStyle(document.body).getPropertyValue("--pp2-h").trim(),
    el: state.items.length, tipi: state.items.map((i) => i.type), onb: localStorage.getItem("sp_onboarded"), pp2: localStorage.getItem("sp_pp2"),
    /* cose precise: «pp2» da solo può uscire da un id casuale (rosso in CI sulla #555) */
    nelDisegno: svg ? pezzo(svg.innerHTML, /E poi\?|primoPasso2|class="[^"]*\bpp2-/) : "", nelProgetto: pezzo(localStorage.getItem("stageplot_v1"), /E poi\?|sp_pp2|primoPasso2|"pp2[A-Za-z0-9_-]*"\s*:/),
    chiavi: Object.keys(localStorage).sort(), cat: document.getElementById("catalog") ? document.getElementById("catalog").classList.contains("open") : false };
});
const nuovo = async (p) => { await p.click("#ssGo"); await p.waitForTimeout(1200); };   /* chiude «Quanto è grande il tuo palco?» */

for (const [nome, vista] of [["iphone", [390, 844, true]], ["telefono_piccolo", [375, 667, true]]]) {
  console.log("== " + nome + ": visitatore nuovo, dal primo elemento al sesto");
  const { ctx, p } = await apri(vista);
  await nuovo(p);
  let s = await stato(p);
  ok(s.l1 && !s.vis && s.pp2 === "1", "a palco vuoto c'è la scheda del primo elemento, non la riga; il telefono ha visto la scheda (sp_pp2=1)");
  const chiaviPrima = s.chiavi;
  if (OUT) await p.screenshot({ path: join(OUT, `dopo_${nome}_0_scheda_primo_elemento.png`) });
  await p.click('.pp1-chip[data-tipo="cantante"]'); await p.waitForTimeout(1300);
  s = await stato(p);
  ok(s.el === 1 && s.tipi[0] === "cantante", "un tocco su «Voce» posa 1 elemento");
  ok(s.vis && s.titolo === "E poi?", "compare la riga «E poi?»");
  ok(s.chips.join("|") === "Batteria|Chitarra|Basso|Tastiera|Altro ›", "i tasti sono quelli non ancora posati (la Voce non c'è): " + s.chips.join(" · "));
  ok(s.minH >= 36, "tasti alti almeno 36 px (" + Math.round(s.minH) + ")");
  ok(s.pp2on && s.ppH === "44px", "riserva 44 px a `main` (--pp2-h)");
  ok(s.rect.t >= s.main.b - 1 && s.rect.t <= s.main.b + 1, `sta subito sotto il palco: nessuna sovrapposizione con \`main\` (riga ${s.rect.t}, palco finisce a ${s.main.b})`);
  ok(s.hasSel && s.peek && s.rect.b <= s.peek.t + 1 && s.rect.b >= s.peek.t - 1, "con l'elemento selezionato sta sopra il suo foglio (Ruota · Duplica · Copia · Elimina), senza coprirlo");
  ok(s.rect.l >= 0 && s.rect.r <= vista[0] + 1 && s.rect.h === 44, "dentro lo schermo, alta 44 px");
  const sv = await p.evaluate(() => { const q = document.querySelector("main svg").getBoundingClientRect(), m = document.querySelector("main").getBoundingClientRect(); return { dentro: q.bottom <= m.bottom + 1 && q.top >= m.top - 1 }; });
  ok(sv.dentro, "il disegno resta tutto dentro `main`, sopra la riga");
  ok(!s.nelDisegno && !s.nelProgetto, "non è nel disegno (PDF/PNG) né nel progetto salvato" + (s.nelDisegno ? " · nel disegno: …" + s.nelDisegno + "…" : "") + (s.nelProgetto ? " · nel progetto: …" + s.nelProgetto + "…" : ""));
  ok(JSON.stringify(s.chiavi.filter((k) => !chiaviPrima.includes(k)).sort()) === JSON.stringify(["sp_dragHint", "sp_onboarded"]) && chiaviPrima.includes("sp_pp2"), "chiavi locali: solo sp_pp2 è nuova (scritta alla scheda); sp_onboarded e sp_dragHint le scrive già il primo elemento di sempre");
  if (OUT) await p.screenshot({ path: join(OUT, `dopo_${nome}_1_un_elemento.png`) });
  /* un tocco = un elemento, il tasto posato sparisce */
  await p.click('#primoPasso2 .pp2-chip[data-tipo="batteria"]'); await p.waitForTimeout(1100);
  s = await stato(p);
  ok(s.tipi.includes("batteria") && s.el <= 2, "«Batteria» posa la batteria (" + s.el + " elementi)");
  ok(s.vis ? !s.chips.includes("Batteria") && !s.chips.includes("Voce") : s.el >= 3, "il tasto della batteria sparisce dalla riga");
  if (OUT && s.vis) await p.screenshot({ path: join(OUT, `dopo_${nome}_2_due_elementi.png`) });
  /* «Altro ›»: il cassetto «Aggiungi» */
  if (s.vis) {
    await p.evaluate(() => document.querySelector("#primoPasso2 .pp2-altro").scrollIntoView({ inline: "end" })); await p.waitForTimeout(300);
    await p.click("#primoPasso2 .pp2-altro"); await p.waitForTimeout(700);
    s = await stato(p); ok(s.cat, "«Altro ›» apre «Aggiungi»");
    await p.evaluate(() => window.openDrawer("x")); await p.waitForTimeout(700);
  }
  /* al terzo c'è ancora (UX L4), al sesto si spegne per sempre */
  await p.evaluate(() => { while (state.items.length < 3) addItem("gtstand", rotPosaCatalogo("gtstand")); render(); }); await p.waitForTimeout(1200);
  s = await stato(p); ok(s.vis, "a 3 elementi la riga c'è ancora");
  await p.evaluate(() => { while (state.items.length < 6) addItem("cantante", rotPosaCatalogo("cantante")); render(); }); await p.waitForTimeout(1200);
  s = await stato(p);
  ok(s.el >= 6 && !s.vis && !s.pp2on && s.pp2 === "0", "a 6 elementi la riga sparisce, la fascia torna al palco e il telefono la segna spenta (sp_pp2=0)");
  await p.evaluate(() => { state.items.length = 1; render(); }); await p.waitForTimeout(1000);
  s = await stato(p); ok(!s.vis, "togliendo elementi dopo non torna più");
  ok(p.__err.length === 0, "console pulita" + (p.__err.length ? ": " + p.__err.slice(0, 2).join(" | ") : ""));
  await ctx.close();
}

console.log("== iphone: ✕ la spegne per sempre (anche ricaricando)");
{
  const { ctx, p } = await apri([390, 844, true]); await nuovo(p);
  await p.click('.pp1-chip[data-tipo="cantante"]'); await p.waitForTimeout(1300);
  let s = await stato(p); ok(s.vis, "la riga c'è col primo elemento");
  const dim = await p.evaluate(() => { const x = document.querySelector("#primoPasso2 .pp2-x").getBoundingClientRect(); return [Math.round(x.width), Math.round(x.height)]; });
  ok(dim[0] >= 44 && dim[1] >= 44, "la ✕ è un bersaglio da 44 px (" + dim.join("×") + ")");
  await p.click("#primoPasso2 .pp2-x"); await p.waitForTimeout(900);
  s = await stato(p); ok(!s.vis && !s.pp2on && s.pp2 === "0" && s.el === 1, "✕: la riga se ne va, il progetto resta com'era");
  await p.reload({ waitUntil: "load" }); await p.waitForTimeout(2500);
  s = await stato(p); ok(s.el === 1 && !s.vis, "ricaricando (1 elemento salvato) non torna");
  await ctx.close();
}

console.log("== iphone: tocco sul palco vuoto (nessun elemento selezionato) → la riga sta sopra il dock");
{
  const { ctx, p } = await apri([390, 844, true]); await nuovo(p);
  await p.click('.pp1-chip[data-tipo="cantante"]'); await p.waitForTimeout(1300);
  await p.touchscreen.tap(60, 130); await p.waitForTimeout(900);
  const s = await stato(p);
  if (!s.hasSel) {
    ok(s.vis && s.rect.b >= s.dock.t - 2 && s.rect.b <= s.dock.t + 2 && s.rect.t >= s.main.b - 1 && s.rect.t <= s.main.b + 1, `senza selezione sta sopra il dock (${s.rect && s.rect.b} / ${s.dock && s.dock.t}) e `+ "sotto il palco");
    if (OUT) await p.screenshot({ path: join(OUT, "dopo_iphone_3_nessuna_selezione.png") });
  } else ok(true, "(il tocco non ha tolto la selezione: caso già coperto)");
  await ctx.close();
}

console.log("== iphone: una finestra aperta la nasconde");
{
  const { ctx, p } = await apri([390, 844, true]); await nuovo(p);
  await p.click('.pp1-chip[data-tipo="cantante"]'); await p.waitForTimeout(1300);
  await p.evaluate(() => { const m = document.getElementById("stageSize"); if (m) m.hidden = false; }); await p.waitForTimeout(900);
  let s = await stato(p); ok(!s.vis && !s.pp2on, "con una finestra aperta: niente riga, niente fascia riservata");
  await p.evaluate(() => { const m = document.getElementById("stageSize"); if (m) m.hidden = true; }); await p.waitForTimeout(900);
  s = await stato(p); ok(s.vis, "chiusa la finestra, la riga torna");
  await ctx.close();
}

console.log("== chi ha già posato qualcosa (sp_onboarded, mai vista la scheda) non la vede");
for (const [nome, vista] of [["iphone", [390, 844, true]], ["desktop", [1280, 720, false]]]) {
  const { ctx, p } = await apri(vista, { onboarded: true });
  await p.evaluate(() => { addItem("cantante", rotPosaCatalogo("cantante")); }); await p.waitForTimeout(1200);
  const s = await stato(p); ok(!s.vis && !s.pp2on && s.pp2 === null, nome + ": niente riga, niente sp_pp2 (" + s.el + " elementi)");
  await ctx.close();
}

console.log("== computer: visitatore nuovo, la riga non c'è e il palco non cambia");
{
  const { ctx, p } = await apri([1280, 720, false]); await nuovo(p);
  let s0 = await stato(p); const m0 = s0.main;
  await p.click('.pp1-chip[data-tipo="cantante"]'); await p.waitForTimeout(1300);
  const s = await stato(p);
  ok(s.el === 1 && !s.vis && !s.pp2on, "col primo elemento: nessuna riga");
  ok(JSON.stringify(s.main) === JSON.stringify(m0), "il palco ha le stesse misure di prima (nessuna fascia riservata)");
  ok(s.pp2 === null, "nessuna chiave sp_pp2 scritta sul computer");
  await p.evaluate(() => { addItem("batteria", rotPosaCatalogo("batteria")); }); await p.waitForTimeout(900);
  ok(!(await stato(p)).vis, "nemmeno col secondo");
  await ctx.close();
}

console.log("== documento altrui / vista condivisa: niente");
{
  const { ctx, p } = await apri([390, 844, true]);
  await p.evaluate(() => localStorage.setItem("sp_pp2", "1"));
  await p.goto("https://stageplot.it/app/?view=1", { waitUntil: "load" }); await p.waitForTimeout(2000);
  const s = await stato(p); ok(!s.vis && !s.pp2on, "?view=: niente riga");
  await ctx.close();
}

console.log("== scuro e stampa (foto)");
{
  const { ctx, p } = await apri([390, 844, true], { dark: true }); await nuovo(p);
  await p.click('.pp1-chip[data-tipo="cantante"]'); await p.waitForTimeout(1300);
  const s = await stato(p); ok(s.vis, "in scuro compare uguale");
  if (OUT) await p.screenshot({ path: join(OUT, "dopo_iphone_4_scuro.png") });
  await p.emulateMedia({ media: "print" });
  ok(await p.evaluate(() => getComputedStyle(document.getElementById("primoPasso2")).display === "none"), "in stampa non c'è");
  await ctx.close();
}

await b.close();
console.log(`\n${n - ko}/${n} verifiche${ko ? " — " + ko + " ROSSE" : " ✓"}`);
process.exit(ko ? 1 : 0);
