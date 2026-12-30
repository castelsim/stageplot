/* La linguetta «Produzione» segue il progetto aperto, da qualunque strada arrivi (30/12/2026). Prima si ricalcolava solo quando cambiava
   lo stato del salvataggio: aprendo un progetto da collegamento, in un browser che non l'aveva, la linguetta non c'era fino a una modifica.
   App vera, cloud finto (../e2e-salvataggio/cloud-finto.mjs): nessuna rete, nessun dato vero.
   Uso: node test/e2e-esporta/linguetta-produzione.mjs · MOTORE=webkit · SP_ROOT=<altro albero> */
import { createRequire } from "node:module";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { Db, FINTO_JS, PID } from "../e2e-salvataggio/cloud-finto.mjs";
const motore = createRequire((process.env.REVIEW_DIR || homedir() + "/COWORK/STAGEPLOT/review") + "/package.json")("playwright")[process.env.MOTORE || "chromium"];
const ROOT = process.env.SP_ROOT || join(dirname(fileURLToPath(import.meta.url)), "../..");
const T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png" };
const PID2 = "cccccccc-cccc-4ccc-8ccc-cccccccccccc", APP = "https://stageplot.it/app/";
let ko = 0; const ok = (c, m) => { if (!c) ko++; if (!c || process.env.TUTTO) console.log((c ? "  ✓ " : "  ✗ ") + m); };
const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await motore.launch();

function cloud() {
  const db = new Db(); db.seed("Prova", 2);
  const y = JSON.parse(JSON.stringify(db.rows[0])); y.id = PID2; y.title = "Altro"; y.data.variants[0].state.titolo = "Altro"; db.rows.push(y);
  return db;
}
async function contesto(db, telefono) {
  const ctx = await b.newContext({ viewport: telefono ? { width: 390, height: 844 } : { width: 1440, height: 800 }, isMobile: !!telefono, hasTouch: !!telefono, serviceWorkers: "block", locale: "it-IT", timezoneId: "Europe/Rome" });
  await ctx.exposeFunction("__dbRun", (spec, scheda) => db.run(JSON.parse(spec), scheda));
  await ctx.addInitScript(() => { try { if (!localStorage.getItem("__seeded")) { localStorage.setItem("__seeded", "1"); localStorage.setItem("sp_onboarded", "1"); localStorage.setItem("sp_welcome", "1");
    localStorage.setItem("sb-vsodplqkuvnsdiikvmjb-auth-token", JSON.stringify({ access_token: "finto", user: { id: "11111111-1111-4111-8111-111111111111" } })); } } catch (e) {} });
  await ctx.route("**/*", (r) => {
    const u = new URL(r.request().url()); if (u.hostname !== "stageplot.it") return r.abort();
    if (u.pathname === "/vendor/supabase.min.js") return r.fulfill({ status: 200, contentType: "text/javascript", body: FINTO_JS });
    let f = join(ROOT, decodeURIComponent(u.pathname)); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
    if (!existsSync(f)) return r.fulfill({ status: 404, body: "" });
    r.fulfill({ status: 200, contentType: T[extname(f)] || "application/octet-stream", body: readFileSync(f) });
  });
  return ctx;
}
const errori = [];
async function scheda(ctx, url, nome = "A") {
  const p = await ctx.newPage(); p.on("pageerror", (e) => errori.push(e.message.slice(0, 200)));
  await p.addInitScript((n) => { window.__scheda = n; }, nome);
  await p.goto(url, { waitUntil: "load" }); await p.waitForFunction(() => window.__cloudAuthResolved === true, null, { timeout: 30000 }); await dorme(1500);
  return p;
}
/* quello che vede l'utente: al computer le linguette Palco | Produzione, al telefono il pulsante «Produzione» */
const stato = (p) => p.evaluate(() => { const e = document.getElementById(innerWidth <= 880 ? "mScheda" : "pdpTabs"), o = document.getElementById("schedaOv");
  return { c: !!e && !e.hidden, id: window.__cloud.currentId(), pannello: !!o && !o.hidden }; });
/* aspetta la condizione fino a 6 s: la linguetta può arrivare un attimo dopo il progetto */
async function fino(p, vale) { let s; for (let i = 0; i < 30; i++) { s = await stato(p); if (vale(s)) return s; await dorme(200); } return s; }
async function attendi(p, vale, m) { const s = await fino(p, vale); ok(vale(s), m + " " + JSON.stringify(s)); return s; }
const clic = (p, sel) => p.evaluate((sel) => { const e = document.querySelector(sel); if (!e) return false; e.click(); return true; }, sel);
const elenco = async (p) => { await clic(p, "#bCloud"); await p.waitForSelector(".cloudOpen", { state: "attached", timeout: 8000 }); };
const conferma = async (p) => { for (let i = 0; i < 10; i++) { if (await p.evaluate(() => { const m = document.getElementById("confirmModal"); if (!m || m.hidden) return false; document.getElementById("cfmOk").click(); return true; })) return; await dorme(200); } };
const apriDaElenco = async (p, id) => { await elenco(p); await clic(p, '.cloudOpen[data-id="' + id + '"]'); await dorme(400); await conferma(p); };

async function passo(nome, fn) { try { await fn(); } catch (e) { ok(false, nome + ": " + String(e.message || e).split("\n")[0]); } }

for (const telefono of [false, true]) {
  const dove = telefono ? "telefono" : "computer";
  await passo(dove + " collegamento", async () => {
    const ctx = await contesto(cloud(), telefono), p = await scheda(ctx, APP + "?p=" + PID);
    await attendi(p, (s) => s.id === PID && s.c, dove + " · ?p= in un browser che non aveva il progetto: la linguetta c'è"); await ctx.close();
  });
  await passo(dove + " collegamento alla Produzione", async () => {
    const ctx = await contesto(cloud(), telefono), p = await scheda(ctx, APP + "?p=" + PID + "&apri=produzione");
    await attendi(p, (s) => s.id === PID && s.c && s.pannello, dove + " · ?p=…&apri=produzione (widget, promemoria): Produzione aperta e linguetta");
    await p.evaluate(() => schedaChiudi(false)); await attendi(p, (s) => s.c && !s.pannello, dove + " · chiusa Produzione la linguetta resta"); await ctx.close();
  });
  await passo(dove + " elenco, cambio e progetto nuovo", async () => {
    const ctx = await contesto(cloud(), telefono), p = await scheda(ctx, APP);
    await attendi(p, (s) => !s.id && !s.c, dove + " · progetto mai salvato: niente linguetta");
    await apriDaElenco(p, PID); await attendi(p, (s) => s.id === PID && s.c, dove + " · aperto da «I tuoi progetti»: la linguetta c'è");
    await apriDaElenco(p, PID2); await attendi(p, (s) => s.id === PID2 && s.c, dove + " · cambiato progetto: la linguetta c'è");
    await p.evaluate(() => detachCloudDoc()); await attendi(p, (s) => !s.id && !s.c, dove + " · progetto nuovo mai salvato: la linguetta sparisce"); await ctx.close();
  });
  await passo(dove + " Cestino e ripristino", async () => {
    const db = cloud(), ctx = await contesto(db, telefono), p = await scheda(ctx, APP + "?p=" + PID);
    await elenco(p); await clic(p, '.cloudDel[data-id="' + PID + '"]'); await dorme(400); await conferma(p);
    await attendi(p, (s) => !s.id && !s.c, dove + " · il progetto aperto va nel Cestino: la linguetta sparisce");
    await p.waitForSelector('.cloudFiltro[data-f="cestino"]', { state: "attached", timeout: 8000 }); await clic(p, '.cloudFiltro[data-f="cestino"]');
    await p.waitForSelector('.cloudRipristina[data-id="' + PID + '"]', { state: "attached", timeout: 8000 }); await clic(p, '.cloudRipristina[data-id="' + PID + '"]'); await dorme(400); await conferma(p);
    await attendi(p, (s) => s.id === PID && s.c, dove + " · ripristinato dal Cestino: la linguetta torna"); await ctx.close();
  });
  await passo(dove + " seconda scheda", async () => {
    const db = cloud(), ctx = await contesto(db, telefono), A = await scheda(ctx, APP + "?p=" + PID, "A"), B = await scheda(ctx, APP + "?p=" + PID2, "B");
    await attendi(B, (s) => s.id === PID2 && s.c, dove + " · seconda scheda su un altro progetto: la linguetta c'è");
    await attendi(A, (s) => s.id === PID && s.c, dove + " · la prima scheda resta sul suo, con la linguetta"); await ctx.close();
  });
}
ok(!errori.length, "nessun errore di pagina " + JSON.stringify(errori.slice(0, 4)));
await b.close();
console.log(ko ? "✗ linguetta-produzione: " + ko + " FALLITI" : "✓ linguetta-produzione: tutto verde");
process.exit(ko ? 1 : 0);
