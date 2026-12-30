/* Banco di prova nel browser di UX L4 (26/12), FUORI dalla CI come gli altri e2e-esporta: «Nuovo progetto» e «Riapri quello di prima», «E poi?» fino a sei,
   l'avviso del palco, la ricerca («spia», parole del registro, riapertura vuota), «Data e ora», Esporta a 260 px. In italiano e inglese, chiaro e scuro, con la veste «tavola».
   Uso: node test/e2e-esporta/ux-l4.mjs [cartella-foto] */
import { chromium, ROOT } from "./comune.mjs";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { join, extname } from "node:path";
const T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/json" };
const OUT = process.argv[2]; if (OUT) mkdirSync(OUT, { recursive: true });
let n = 0, ko = 0;
const ok = (c, m) => { n++; if (!c) ko++; console.log(c ? "  ✓" : "  ✗", m); };
const b = await chromium.launch();
async function apri([w, h], { lingua = "it", dark = false, veste = false, fatto = false } = {}) {
  const mob = w <= 880;
  const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: mob, hasTouch: mob, deviceScaleFactor: mob ? 2 : 1, serviceWorkers: "block", locale: lingua === "en" ? "en-GB" : "it-IT", timezoneId: "Europe/Rome", colorScheme: dark ? "dark" : "light" });
  await ctx.addInitScript(([dark, fatto]) => { try { if (dark) localStorage.setItem("stageplot_theme", "dark"); if (fatto) { localStorage.setItem("sp_onboarded", "1"); localStorage.setItem("sp_welcome", "1"); } } catch (e) {} }, [dark, fatto]);
  await ctx.route("**/*", (r) => { const u = new URL(r.request().url()); if (u.hostname !== "stageplot.it") return r.abort(); let f = join(ROOT, decodeURIComponent(u.pathname)); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html"); if (!existsSync(f)) return r.fulfill({ status: 404, body: "" }); r.fulfill({ status: 200, contentType: T[extname(f)] || "application/octet-stream", body: readFileSync(f) }); });
  const p = await ctx.newPage(); p.__err = [];
  p.on("pageerror", (e) => p.__err.push(e.message)); p.on("console", (m) => { if (m.type() === "error") p.__err.push(m.text()); });
  const q = [lingua === "en" ? "lang=en" : "", "veste=" + (veste ? "tavola" : "no")].filter(Boolean).join("&");
  await p.goto("https://stageplot.it/app/" + (q ? "?" + q : ""), { waitUntil: "load" }); await p.waitForTimeout(2200);
  return { ctx, p };
}
const foto = async (p, nome) => { if (OUT) await p.screenshot({ path: join(OUT, nome + ".png") }); };
const attesa = (p, ms = 700) => p.waitForTimeout(ms);
const toast = (p) => p.evaluate(() => { const t = document.getElementById("cloudToast"); return t && !t.hidden ? t.innerText : ""; });
const misure = async (p) => { if (await p.evaluate(() => { const m = document.getElementById("stageSize"); return !!m && !m.hidden; })) { await p.click("#ssGo"); await attesa(p, 1100); } };
const voceMenu = async (p, act) => { await p.click('#mDock [data-dock="menu"]'); await attesa(p); await p.click('#mActions button[data-act="' + act + '"]' + (act === "evento" ? " >> nth=0" : "")); await attesa(p); };
const dentro = (p, sel) => p.evaluate((sel) => [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length).map((e) => { const r = e.getBoundingClientRect(); return { id: e.id, l: r.left, r: r.right, t: r.top, b: r.bottom, W: innerWidth, H: innerHeight }; }), sel);

const GIRI = [{ nome: "it_chiaro", lingua: "it" }, { nome: "it_scuro", lingua: "it", dark: true }, { nome: "en_chiaro", lingua: "en" }, { nome: "it_tavola", lingua: "it", veste: true }, { nome: "en_tavola_scuro", lingua: "en", veste: true, dark: true }];
for (const g of GIRI) {
  console.log("== telefono 390 · " + g.nome);
  const { ctx, p } = await apri([390, 844], g);
  await misure(p);
  /* il tema è quello SALVATO dall'app, non quello del sistema: si controlla che il giro provi davvero quello che dice */
  const vero = await p.evaluate(() => ({ scuro: document.body.classList.contains("dark"), tasto: document.querySelector('#mDock [data-dock="add"]').innerText.trim(), veste: document.documentElement.classList.contains("veste-tavola") }));
  ok(vero.scuro === !!g.dark && vero.veste === !!g.veste && vero.tasto === (g.lingua === "en" ? "Add" : "Aggiungi"), "tema, lingua e veste sono quelli del giro: " + JSON.stringify(vero));
  /* E poi? */
  await p.click('.pp1-chip[data-tipo="cantante"]'); await attesa(p, 1200);
  for (const t of ["gtstand", "bassstand"]) { await p.click('#primoPasso2 .pp2-chip[data-tipo="' + t + '"]'); await attesa(p, 1200); }
  const riga = await p.evaluate(() => { const e = document.getElementById("primoPasso2"); return e && !e.hidden ? [...e.querySelectorAll(".pp2-chip")].map((c) => c.dataset.tipo || "altro") : null; });
  ok(!!riga && riga.includes("batteria"), "dopo Voce, Chitarra e Basso la riga c'è ancora, con la batteria: " + riga);
  await foto(p, g.nome + "_1_e_poi_al_terzo");
  await p.click('#primoPasso2 .pp2-chip[data-tipo="batteria"]'); await attesa(p, 1200);
  ok(await p.evaluate(() => state.items.filter((i) => !i.diFor).length === 4), "band di quattro senza aprire il catalogo");
  /* ricerca */
  await p.click('#mDock [data-dock="add"]'); await attesa(p);
  await p.fill("#catSearch", g.lingua === "en" ? "spia" : "spia"); await attesa(p);
  const primo = await p.evaluate(() => document.querySelector("#catResults button").innerText.replace(/\s+/g, " "));
  ok(/wedge/i.test(primo) && /(spia|floor monitor)/i.test(primo), "«spia»: primo il wedge, con la parola: " + primo);
  await foto(p, g.nome + "_2_spia");
  await p.fill("#catSearch", "soprano"); await attesa(p);
  const due = await p.evaluate(() => [...document.querySelectorAll("#catResults button")].slice(0, 2).map((x) => x.innerText.replace(/\s+/g, " ")));
  ok(due.length === 2, "«soprano»: " + due.join(" | ")); await foto(p, g.nome + "_3_soprano");
  await p.click(".cat-sheet-close"); await attesa(p); await p.click('#mDock [data-dock="add"]'); await attesa(p);
  ok(await p.evaluate(() => document.getElementById("catSearch").value === ""), "«Aggiungi» si riapre con la ricerca vuota");
  await p.click(".cat-sheet-close"); await attesa(p);
  /* Data e ora */
  await voceMenu(p, "dataora"); await attesa(p, 500);
  const dt = await dentro(p, "#evDateM, #evTimeM");
  const fondo = await p.evaluate(() => document.getElementById("mDock").getBoundingClientRect().top);
  ok(dt.length === 2 && dt.every((r) => r.t >= 0 && r.b <= fondo), "data e orario visibili senza scorrere: " + dt.map((r) => Math.round(r.t) + "-" + Math.round(r.b)).join(", ") + " (dock a " + Math.round(fondo) + ")");
  await foto(p, g.nome + "_4_data_e_ora");
  await p.click("#bEventoDone"); await attesa(p);
  /* Nuovo progetto */
  await p.click('#mDock [data-dock="menu"]'); await attesa(p);
  await p.locator('#mActions button[data-act="new"]').scrollIntoViewIfNeeded(); await p.click('#mActions button[data-act="new"]'); await attesa(p);
  if (await p.evaluate(() => { const m = document.getElementById("modelPicker"); return !!m && !m.hidden; })) { await p.click("#mpEmpty"); await attesa(p); }
  const dialogo = await p.evaluate(() => document.body.innerText);
  ok(g.lingua === "en" ? /Restore points/.test(dialogo) : /Punti di ripristino/.test(dialogo), "la conferma dice dove si ritrova");
  await foto(p, g.nome + "_5_nuovo_conferma");
  await p.getByRole("button", { name: "Azzera e ricomincia" }).or(p.getByRole("button", { name: "Clear and start over" })).first().click(); await attesa(p, 900);
  await misure(p); await attesa(p, 600);
  const av = await toast(p);
  ok(/Riapri quello di prima|Reopen the previous one/.test(av), "avviso dopo il palco nuovo: " + av.replace(/\n/g, " · "));
  ok(await p.evaluate(() => state.items.length === 0), "palco vuoto");
  await foto(p, g.nome + "_6_riapri_avviso");
  await p.click("#cloudToast .toast-go"); await attesa(p, 1200);
  ok(await p.evaluate(() => state.items.filter((i) => !i.diFor).length === 4 && !document.querySelector(".cdlg:not([hidden])")), "un tocco: il lavoro di prima è tornato");
  await p.click('#mDock [data-dock="menu"]'); await attesa(p);
  ok(await p.evaluate(() => { const v = document.querySelector('#mActions [data-act="vers"]'), nu = document.querySelector('#mActions [data-act="new"]'); return !!v && v.getClientRects().length > 0 && nu.nextElementSibling === v; }), "«Punti di ripristino» sotto «Nuovo progetto»");
  await p.locator('#mActions [data-act="vers"]').scrollIntoViewIfNeeded(); await foto(p, g.nome + "_7_menu_ripristino");
  ok(!p.__err.length, "nessun errore in pagina " + p.__err.slice(0, 2).join(" | "));
  await ctx.close();
}

console.log("== palco standard: telefono e computer");
for (const [nome, vista, re] of [["tel", [390, 844], /Misure e forma/], ["pc", [1440, 900], /«Palco»/]]) {
  const { ctx, p } = await apri(vista); await p.click("#ssUnknown"); await attesa(p, 800);
  const av = await toast(p); ok(re.test(av), nome + ": " + av.replace(/\n/g, " ")); await foto(p, "palco_standard_" + nome);
  await ctx.close();
}
console.log("== computer 1440: «spia» e «soprano» nel doppio clic e nel catalogo");
for (const g of [{ nome: "pc_chiaro" }, { nome: "pc_scuro_tavola", dark: true, veste: true }]) {
  const { ctx, p } = await apri([1440, 900], Object.assign({ fatto: true }, g)); await misure(p);
  await p.fill("#catSearch", "spia"); await attesa(p);
  ok(/wedge/i.test(await p.evaluate(() => document.querySelector("#catResults button").innerText)), g.nome + ": wedge primo"); await foto(p, g.nome + "_spia");
  await p.fill("#catSearch", "tenore"); await attesa(p); await foto(p, g.nome + "_tenore");
  ok(!p.__err.length, "nessun errore"); await ctx.close();
}
console.log("== Esporta a 260 px");
for (const g of [{ nome: "it", lingua: "it" }, { nome: "en_scuro", lingua: "en", dark: true }, { nome: "it_tavola", veste: true }]) {
  const { ctx, p } = await apri([260, 563], Object.assign({ fatto: true }, g)); await misure(p);
  await p.evaluate(() => { document.querySelectorAll(".modal").forEach((m) => (m.hidden = true)); for (let i = 0; i < 4; i++) addItem("cantante", { x: 200 + i * 200, y: 500 }, true); render(); });
  await p.click('#mDock [data-dock="export"]'); await attesa(p, 1500);
  const t = await dentro(p, "#pdfModal button");
  const fuori = t.filter((r) => r.l < -0.5 || r.r > r.W + 0.5);
  ok(t.length > 2 && !fuori.length, "260 " + g.nome + ": " + t.length + " pulsanti, fuori: " + fuori.map((r) => r.id + " " + Math.round(r.l) + ".." + Math.round(r.r)).join(", "));
  await foto(p, "esporta260_" + g.nome); await ctx.close();
}
await b.close();
console.log("\n" + (ko ? "✗ " + ko + " FALLITI" : "✓ TUTTI VERDI") + " — " + n + " verifiche"); process.exit(ko ? 1 : 0);
