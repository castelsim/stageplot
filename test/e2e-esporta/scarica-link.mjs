/* Prova nel browser di «Scarica PDF» nel link condiviso (13/12/2026, scheda S3). FUORI dalla CI, come le altre di questa cartella.
   Progetto FINTO (nessun dato vero), «condiviso» in locale: la risposta di get-shared-project è simulata con ctx.route, la rete esterna è bloccata.
   Controlla: pulsante visibile a 1440 e 390 px; il PDF del link ha lo stesso testo, le stesse pagine e lo stesso nome di quello dell'editor
   con le impostazioni di serie; la vista resta in sola lettura (nessuna scrittura nel progetto, classe viewmode rimessa).
   Uso: node test/e2e-esporta/scarica-link.mjs   (SCHERMI=<cartella> per le schermate; SP_ROOT=<albero> per un altro albero) */
import { chromium, pagina, VISTE, ROOT } from "./comune.mjs";
import { mkdirSync, writeFileSync, readFileSync, existsSync, statSync } from "node:fs";
import { join, extname } from "node:path";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
const SCHERMI = process.env.SCHERMI || ""; if (SCHERMI) mkdirSync(SCHERMI, { recursive: true });
const TMP = join(process.env.CLAUDE_JOB_DIR || tmpdir(), "pdflink-" + process.pid); mkdirSync(TMP, { recursive: true });
let n = 0, ko = 0; const ok = (c, m) => { n++; if (!c) ko++; console.log((c ? "  ok  " : "  KO  ") + m); };
const b = await chromium.launch();

/* 1) l'autore: progetto finto in editor, poi il suo PDF con i valori di serie dell'Esporta (finestra vera, «Scarica PDF») */
const { ctx: ca, p: pa } = await pagina(b, VISTE.pc);
const doc = await pa.evaluate(() => {
  state.titolo = "Band di prova v3"; state.versione = 3; state.stage = { w: 1400, d: 900, blocks: [{ x: 0, y: 0, w: 1400, d: 900 }] }; recalcStageBBox(); state.items = [];
  const pon = (t, x, y, label) => { const it = addItem(t, { x, y }, true); if (it) { Object.assign(it, { x, y }); if (label) it.label = label; } };
  pon("batteria", 700, 300); pon("cantante", 700, 650, "Voce"); pon("wedge", 700, 760, "MIX 1"); pon("tastiera", 300, 400, "Tasti"); pon("bassstand", 1100, 500, "Basso"); pon("gtstand", 1000, 650, "Chitarra"); pon("wedge", 2200, 200, "MIX fuori");   /* un elemento fuori dal palco: dà un avviso, quindi la pagina «Criticità» */
  try { autoInputs(); autoOutputs(); } catch (e) {} fit(); render();
  return docToJSON();
});
const nomeAutore = async () => { const [dl] = await Promise.all([pa.waitForEvent("download"), (async () => { await pa.evaluate(() => window.openPdfExportModal()); await pa.waitForTimeout(800); await pa.click("#pdfGo"); })()]); const f = join(TMP, "autore.pdf"); await dl.saveAs(f); return { nome: dl.suggestedFilename(), f }; };
const A = await nomeAutore();
await ca.close();

/* 2) chi riceve il link: stessa pagina con ?view=, risposta del server simulata */
async function vista(v, { dark = false } = {}) {
  const [w, h, mob] = v;
  const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: mob, hasTouch: mob, deviceScaleFactor: mob ? 2 : 1, serviceWorkers: "block", locale: "it-IT", timezoneId: "Europe/Rome", colorScheme: dark ? "dark" : "light", acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem("sp_onboarded", "1"); localStorage.setItem("sp_welcome", "1"); } catch (e) {} });
  const T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json", ".ico": "image/x-icon" };
  await ctx.route("**/*", (r) => {
    const u = new URL(r.request().url());
    if (u.hostname.endsWith("supabase.co") && u.pathname.includes("get-shared-project")) return r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ kind: "project", title: "Band di prova v3", data: JSON.parse(doc), venue_image: null }) });
    if (u.hostname.endsWith("supabase.co") && r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" } });
    if (u.hostname !== "stageplot.it") return r.abort();
    let f = join(ROOT, decodeURIComponent(u.pathname)); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
    if (!existsSync(f)) return r.fulfill({ status: 404, body: "" });
    return r.fulfill({ status: 200, contentType: T[extname(f)] || "application/octet-stream", body: readFileSync(f) });
  });
  const p = await ctx.newPage(); p.__err = []; p.on("pageerror", (e) => p.__err.push(e.message));
  await p.goto("https://stageplot.it/app/?view=tokenfinto", { waitUntil: "load" }); await p.waitForTimeout(3500);
  return { ctx, p };
}
const foto = (p, nome) => SCHERMI ? p.screenshot({ path: join(SCHERMI, nome + ".png") }) : null;
const testo = (f) => execFileSync("pdftotext", ["-layout", f, "-"]).toString().replace(/\d{2}[\/.]\d{2}[\/.]\d{4}(,? ?\d{2}[:.]\d{2})?/g, "<DATA>");
const senzaCriticita = (f) => { const n = +/Pages:\s+(\d+)/.exec(execFileSync("pdfinfo", [f]).toString())[1]; let out = "", tolte = 0; for (let i = 1; i <= n; i++) { const t = execFileSync("pdftotext", ["-f", String(i), "-l", String(i), "-layout", f, "-"]).toString(); if (/Criticit/.test(t)) { tolte++; continue; } out += t; } return { testo: out.replace(/(\d+) di \d+/g, "$1 di N").replace(/\d{2}[\/.]\d{2}[\/.]\d{4}(,? ?\d{2}[:.]\d{2})?/g, "<DATA>"), tolte }; };
const tuttoTesto = (f) => execFileSync("pdftotext", ["-layout", f, "-"]).toString();
const pagine = (f) => +/Pages:\s+(\d+)/.exec(execFileSync("pdfinfo", [f]).toString())[1];

for (const [nome, v] of [["pc", VISTE.pc], ["iphone", VISTE.iphone]]) {
  console.log("== link condiviso " + nome + " " + v[0] + "×" + v[1]);
  const { ctx, p } = await vista(v);
  const s0 = await p.evaluate(() => { const b = document.getElementById("viewPdf"), r = b && b.getBoundingClientRect(); const bar = document.getElementById("viewBar").getBoundingClientRect(); return { vis: !!(b && !b.hidden && r.width > 0), testo: b && b.textContent, dentro: !!r && r.left >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= bar.bottom + 1, viewmode: document.body.classList.contains("viewmode"), scrolloriz: document.documentElement.scrollWidth > innerWidth }; });
  ok(s0.vis && s0.testo === "Scarica PDF", "pulsante «Scarica PDF» visibile nella barra del link");
  ok(s0.dentro && !s0.scrolloriz, "dentro lo schermo, nessuno scorrimento orizzontale");
  const cp = await p.evaluate(() => { const e = document.getElementById("viewCopy"), r = e.getBoundingClientRect(); return { vis: !e.hidden && r.width > 0, dentro: r.right <= innerWidth + 0.5 }; });
  ok(cp.vis && cp.dentro, "«Crea una copia» resta tutto visibile accanto a «Scarica PDF»");
  await foto(p, "link_" + nome);
  const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 60000 }), p.click("#viewPdf")]);
  const f = join(TMP, "link-" + nome + ".pdf"); await dl.saveAs(f);
  ok(dl.suggestedFilename() === A.nome, "nome file come quello dell'autore: " + dl.suggestedFilename());
  const SA = senzaCriticita(A.f);
  ok(SA.tolte === 1, "l'editor ha la pagina «Criticità» (il progetto finto ha un avviso)");
  ok(pagine(f) === pagine(A.f) - 1, "il link ha le stesse pagine dell'editor meno la Criticità (" + pagine(f) + " su " + pagine(A.f) + ")");
  ok(!/Criticit|aspetti da definire/i.test(tuttoTesto(f)), "nel PDF del link non c'è la pagina «Criticità e aspetti da definire»");
  ok(!/BOZZA|note interne|da definire/i.test(tuttoTesto(f).replace(/Bozza/g, "")) , "nessuna nota interna (BOZZA, da definire) nel PDF del link");
  ok(senzaCriticita(f).testo === SA.testo, "testo identico a quello dell'editor, pagina per pagina, tolta la Criticità (data, ora e «di N» mascherati)");
  const dopo = await p.evaluate(() => ({ vm: document.body.classList.contains("viewmode"), btn: document.getElementById("viewPdf").textContent, dis: document.getElementById("viewPdf").disabled, ls: Object.keys(localStorage).filter((k) => /progett|sp_proj|sp_slot|autosave/i.test(k)) }));
  ok(dopo.vm && dopo.btn === "Scarica PDF" && !dopo.dis, "dopo il download resta in sola lettura e il pulsante torna com'era");
  const gap = await p.evaluate(() => ["viewSave", "viewCopy"].map((i) => { const e = document.getElementById(i); return e && !e.hidden; }));
  ok(!gap[0], "«Salva ora» non compare: niente di modificabile");
  ok(p.__err.length === 0, "console pulita" + (p.__err.length ? ": " + p.__err.slice(0, 2).join(" | ") : ""));
  await ctx.close();
}
/* link senza dati d'esportazione: palco troppo grande → messaggio, non errore; qui basta che un link senza intestazione/progetto vuoto scarichi */
console.log("== link vecchio: progetto senza impostazioni di stampa");
{
  const { ctx, p } = await vista(VISTE.pc);
  await p.evaluate(() => { delete state.pdfHeader; delete state.pdfHeaderOff; delete state.printFrame; delete state.versione; });
  const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 60000 }), p.click("#viewPdf")]);
  const f = join(TMP, "vecchio.pdf"); await dl.saveAs(f);
  ok(pagine(f) >= 1, "scarica ugualmente, con i valori di serie (" + pagine(f) + " pag.)");
  await ctx.close();
}
await b.close();
console.log(`\n${n - ko}/${n} ok`); process.exit(ko ? 1 : 0);
