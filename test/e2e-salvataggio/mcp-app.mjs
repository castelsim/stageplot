/* Banco di prova nel browser del lotto A «modifica del palco» (27/12/2026), FUORI dalla CI come gli altri e2e-*.
   Editor aperto + un «assistente» che cambia il progetto sul cloud FINTO (cloud-finto.mjs): nessuna rete, nessun dato vero.
   L'interruttore MCP_APP_ATTIVO si accende SOLO nella copia di app.js servita al banco (nel repo resta false).
   Uso:  node test/e2e-salvataggio/mcp-app.mjs [scenario...]     (ritorno intervallo nascosta trascina scrive sospese rete bloccato chiusa cronologia permesso nata comearrivate campi campiricarica niente pannello numeri schede condivisa dialogo punti puntomio indietro riapro tetto consegne nomepunto duelavori spento)
         SP_SHOTS=<cartella> node test/e2e-salvataggio/mcp-app.mjs foto     PW_BROWSER=chromium|webkit     SP_IPHONE=1 (iPhone 13 simulato)
   Playwright viene da STAGEPLOT/review (REVIEW_DIR). Esce con codice 1 se un controllo fallisce. */
import { createRequire } from "node:module";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { Db, FINTO_JS, PID, USER } from "./cloud-finto.mjs";
const require = createRequire((process.env.REVIEW_DIR || homedir() + "/COWORK/STAGEPLOT/review") + "/package.json");
const pw = require("playwright");
const ROOT = process.env.SP_ROOT || join(dirname(fileURLToPath(import.meta.url)), "../..");
const T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".txt": "text/plain" };
let n = 0, ko = 0; const ok = (c, m) => { n++; if (!c) ko++; console.log((c ? "  ok  " : "  KO  ") + m); };
const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await pw[process.env.PW_BROWSER || "chromium"].launch();

/* il cloud finto con in più la cronologia del palco (0127), le RPC del lotto B e le app collegate */
class DbMcp extends Db {
  constructor() { super(); this.punti = []; this.pid = 0; this.porta = true; this.cronoAccesa = true; this.rpcLog = []; this.permessi = []; this.chiavi = []; }
  punto(fonte, riassunto, extra) {
    const r = this.rows[0], d = JSON.parse(JSON.stringify(r.data));
    this.punti.unshift(Object.assign({ punto: ++this.pid, id: this.pid, project_id: PID, quando_roma: "27/12/2026 14:0" + (this.pid % 10), fonte, tipo: fonte === "app" ? "salvataggio" : "agente",
      scene: d.variants.length, elementi_per_scena: d.variants.map((v) => v.state.items.length), riassunto: riassunto || {}, data: d }, extra || {}));
  }
  runSync(st, scheda) {
    if (this.offline.has(scheda)) return { __drop: true, soloPrima: true };
    if (st.table === "stageplot_palco_storico") {
      const f = (c) => (st.f.find((x) => x.c === c) || {}).v, p = this.punti.find((x) => x.id === f("id") && x.project_id === f("project_id"));
      return { data: p ? { id: p.id, data: JSON.parse(JSON.stringify(p.data)) } : null, error: null };
    }
    if (st.table === "stageplot_projects" && st.op === "update" && st.payload && st.payload.data) {
      const match = this.rows.find((r) => st.f.every((x) => (x.v === null ? r[x.c] == null : r[x.c] === x.v)));
      if (match) this.punto("app");
    }
    return super.runSync(st, scheda);
  }
  /* la modifica di un assistente, come la porta del server: stesso progetto, scena attiva o versione nuova (che diventa l'attiva) */
  agente(fn, opz = {}) {
    const r = this.rows[0], d = r.data;
    this.punto("mcp", { operazioni: opz.ops || ["Spostato: Voce 1"], scena: d.active }, { applicazione: opz.app === undefined ? "Claude" : opz.app, client: "c1" });
    const i = d.variants.findIndex((v) => v.id === d.active);
    if (opz.nuova) {
      const c = JSON.parse(JSON.stringify(d.variants[i])); c.id = "Vagente" + this.pid; c.name = "Versione " + (d.variants.length + 1); c.state.versione = d.variants.length + 1; c.state.status = "bozza"; delete c.state.pdfEsportato;
      fn(c.state); d.variants.push(c); d.active = c.id;
    } else fn(d.variants[i].state);
    r.updated_at = this.now();
  }
  scena(id) { return this.rows[0].data.variants.find((v) => v.id === (id || this.rows[0].data.active)); }
  quante() { return this.rows[0].data.variants.length; }
  rpc(fn, a) {
    this.rpcLog.push({ fn, a });
    if (fn === "palco_cronologia") return { data: this.cronoAccesa ? { ok: true, punti: this.punti.map((p) => { const o = Object.assign({}, p); delete o.data; return o; }) } : { ok: false, errore: "cronologia_spenta" }, error: null };
    if (fn === "palco_consegne_mie") return this.consegne === "errore" ? { data: null, error: { message: "function does not exist" } } : { data: { ok: true, fisse: this.consegne || [] }, error: null };
    if (fn === "palco_scrittura_disponibile") return { data: { ok: true, disponibile: this.porta }, error: null };
    if (fn === "mcp_permessi_mie") return { data: { ok: true, app: this.permessi }, error: null };
    if (fn === "mcp_permessi_imposta") { const p = this.permessi.find((x) => x.client_id === a.p_client); if (p) Object.keys(a).forEach((k) => { if (k !== "p_client") p[k.slice(2)] = a[k]; }); return { data: { ok: true }, error: null }; }
    if (fn === "mcp_chiavi_mie") return { data: { abilitato: true, chiavi: this.chiavi }, error: null };
    return { data: null, error: null };
  }
}
const OAUTH = ',oauth:{listGrants:function(){ return Promise.resolve({data:[{client:{id:"c1",name:"Claude"},granted_at:"2026-12-20T10:00:00Z"}],error:null}); },revokeGrant:function(){ return Promise.resolve({error:null}); }},';
const FINTO = FINTO_JS
  .replace("rpc:function(){ return Promise.resolve({data:null,error:null}); }", "rpc:function(fn,a){ return window.__rpcRun(fn,JSON.stringify(a||{})); }")
  .replace("auth:{ getSession", "auth:{ " + OAUTH.slice(1) + " getSession");

async function contesto(db, opz = {}) {
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 1440, height: 800 }, serviceWorkers: "block", locale: "it-IT", timezoneId: "Europe/Rome" }, process.env.SP_IPHONE ? pw.devices["iPhone 13"] : {}, opz.ctx || {}));
  await ctx.exposeFunction("__dbRun", (spec, scheda) => db.run(JSON.parse(spec), scheda));
  await ctx.exposeFunction("__rpcRun", (fn, a) => db.rpc(fn, JSON.parse(a)));
  await ctx.addInitScript((scuro) => { try { if (!localStorage.getItem("__seeded")) { localStorage.setItem("__seeded", "1"); localStorage.setItem("sp_onboarded", "1"); localStorage.setItem("sp_welcome", "1");
    if (scuro) localStorage.setItem("sp_theme", "dark");
    localStorage.setItem("sb-vsodplqkuvnsdiikvmjb-auth-token", JSON.stringify({ access_token: "finto", user: { id: "11111111-1111-4111-8111-111111111111" } })); } } catch (e) {} }, !!opz.scuro);
  await ctx.route("**/*", (r) => {
    const u = new URL(r.request().url()); if (u.hostname !== "stageplot.it") return r.abort();
    if (u.pathname === "/vendor/supabase.min.js") return r.fulfill({ status: 200, contentType: "text/javascript", body: FINTO });
    let f = join(ROOT, decodeURIComponent(u.pathname)); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
    if (!existsSync(f)) return r.fulfill({ status: 404, body: "" });
    let body = readFileSync(f);
    if (u.pathname === "/app.js" && opz.acceso !== false) body = body.toString().replace("var MCP_APP_ATTIVO=false;", "var MCP_APP_ATTIVO=true;").replace("MCP_OGNI_MS=60000, MCP_RITENTA_MS=5000", "MCP_OGNI_MS=" + (opz.ogni || 60000) + ", MCP_RITENTA_MS=700");
    if (u.pathname === "/app.js" && process.env.SP_MUTA) { const [da, a] = JSON.parse(process.env.SP_MUTA), t = body.toString(); if (!t.includes(da)) { console.log("MUTAZIONE NON APPLICATA: " + da); process.exit(3); } body = t.replace(da, a); }
    r.fulfill({ status: 200, contentType: T[extname(f)] || "application/octet-stream", body });
  });
  return ctx;
}
async function scheda(ctx, nome, opz = {}) {
  const p = await ctx.newPage(); p.__err = [];
  await p.addInitScript((n) => { window.__scheda = n; }, nome);
  p.on("pageerror", (e) => { p.__err.push(e.message); console.log("   [errore " + nome + "]", e.message.slice(0, 200)); });
  if (process.env.SP_DEBUG) p.on("console", (m) => console.log("   [console " + nome + "]", m.text().slice(0, 200)));
  await p.goto("https://stageplot.it/app/?p=" + PID + (opz.query || ""), { waitUntil: "load" });
  await p.waitForFunction(() => window.__cloudAuthResolved === true, null, { timeout: 15000 });
  await p.waitForFunction(() => typeof state !== "undefined" && state.items && state.items.length >= 1 && window.__cloud && window.__cloud.currentId(), null, { timeout: 15000 });
  await dorme(900);
  return p;
}
const info = (p) => p.evaluate(() => ({ n: state.items.length, x: state.items.map((i) => Math.round(i.x)), attiva: activeVar, versioni: VARIANTS.length, pid: window.__cloud.currentId(),
  barra: document.getElementById("conflictBar") ? document.getElementById("cbCopy").textContent : null, vb: [vb.x, vb.y, vb.w, vb.h].map(Math.round), sel: selIds(),
  toast: (document.getElementById("cloudToast") || {}).textContent || "" }));
const ritorna = (p) => p.evaluate(() => { window.dispatchEvent(new Event("focus")); });
const attesa = (p, fn, arg, ms = 9000) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
const inserts = (db) => db.log.filter((l) => l.tab === "stageplot_projects" && l.op === "insert").length;
const sposta = (st) => { st.items[0].x = 640; };
const scenari = {};

scenari.ritorno = async () => {
  console.log("ritorno: l'assistente sposta e aggiunge mentre l'editor è aperto e senza modifiche in sospeso");
  const db = new DbMcp(); db.seed("Prova", 3); const ctx = await contesto(db); const p = await scheda(ctx, "A");
  await p.evaluate(() => { selSet = {}; selSet[state.items[1].id] = 1; sel = state.items[1].id; vb = { x: 10, y: 20, w: 700, h: 460 }; vistaUtente = true; render(); });
  const u0 = db.log.filter((l) => l.op !== "select").length;
  db.agente((st) => { st.items[0].x = 640; st.items.push({ id: "i9", type: "cantante", x: 700, y: 500, rot: 0, label: "Voce 4" }); });
  await dorme(3200); await ritorna(p);
  ok(await attesa(p, () => state.items.length === 4), "l'editor mostra la modifica (4 elementi)");
  const a = await info(p);
  ok(a.x[0] === 640, "lo spostamento è arrivato (x=" + a.x[0] + ")");
  ok(JSON.stringify(a.vb) === "[10,20,700,460]", "vista e zoom restano (" + a.vb + ")");
  ok(a.sel.join() === "i2", "la selezione resta (" + a.sel + ")");
  ok(db.log.filter((l) => l.op !== "select").length === u0 && inserts(db) === 0, "nessuna scrittura verso il cloud");
  await dorme(11500);
  ok(db.log.filter((l) => l.op !== "select").length === u0, "neanche dopo l'attesa del salvataggio automatico (l'aggiornamento non riscrive)");
  console.log("  … e con una versione nuova fatta dall'assistente");
  db.agente((st) => { st.items[0].x = 100; }, { nuova: true }); await dorme(3200); await ritorna(p);
  ok(await attesa(p, () => VARIANTS.length === 2), "compare la versione nuova");
  const b = await info(p);
  ok(b.attiva === db.rows[0].data.active && b.x[0] === 100, "ed è quella aperta (" + b.attiva + ")");
  await ctx.close();
};

scenari.intervallo = async () => {
  console.log("intervallo: senza toccare la pagina, il controllo ogni tot");
  const db = new DbMcp(); db.seed("Prova", 2); const ctx = await contesto(db, { ogni: 1500 }); const p = await scheda(ctx, "A");
  const sel0 = () => db.log.filter((l) => l.cols === "updated_at,deleted_at").length;
  const prima = sel0(); await dorme(3600);
  ok(sel0() > prima, "partono i controlli leggeri (" + (sel0() - prima) + " in 3,6 s)");
  ok(!db.log.some((l) => l.cols && /data,title,updated_at,venue_image/.test(l.cols) && l.cols.startsWith("id,")), "se non è cambiato niente il documento non si scarica");
  db.agente(sposta);
  ok(await attesa(p, () => Math.round(state.items[0].x) === 640), "la modifica arriva da sola");
  await ctx.close();
};

scenari.nascosta = async () => {
  console.log("nascosta/senza rete: nessuna richiesta");
  const db = new DbMcp(); db.seed("Prova", 2); const ctx = await contesto(db, { ogni: 700 }); const p = await scheda(ctx, "A");
  const conta = () => db.log.length;
  await p.evaluate(() => { Object.defineProperty(document, "hidden", { configurable: true, get: () => true }); });
  await dorme(900); db.agente(sposta); const c0 = conta(); await dorme(2600);
  ok(conta() === c0, "a scheda nascosta: " + (conta() - c0) + " richieste");
  await p.evaluate(() => { Object.defineProperty(document, "hidden", { configurable: true, get: () => false }); Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false }); });
  const c1 = conta(); await dorme(2600);
  ok(conta() === c1, "senza rete: " + (conta() - c1) + " richieste");
  ok((await info(p)).x[0] === 300, "il documento non si è mosso");
  await p.evaluate(() => { Object.defineProperty(navigator, "onLine", { configurable: true, get: () => true }); window.dispatchEvent(new Event("online")); });
  ok(await attesa(p, () => Math.round(state.items[0].x) === 640), "quando la rete torna si aggiorna");
  await ctx.close();
};

scenari.trascina = async () => {
  console.log("trascinamento in corso: niente sostituzione finché il dito è giù");
  const db = new DbMcp(); db.seed("Prova", 2); const ctx = await contesto(db, { ogni: 800 }); const p = await scheda(ctx, "A");
  const vuoto = await p.evaluate(() => { const r = svg.getBoundingClientRect(); return { x: r.left + 40, y: r.top + 40 }; });
  await p.mouse.move(vuoto.x, vuoto.y); await p.mouse.down();
  db.agente(sposta); await dorme(3000);
  ok((await info(p)).x[0] === 300, "col puntatore giù il palco non cambia");
  await p.mouse.up();
  ok(await attesa(p, () => Math.round(state.items[0].x) === 640), "al rilascio si aggiorna");
  await ctx.close();
};

scenari.scrive = async () => {
  console.log("mentre si scrive: niente sostituzione");
  const db = new DbMcp(); db.seed("Prova", 2); const ctx = await contesto(db, { ogni: 800 }); const p = await scheda(ctx, "A");
  await p.evaluate(() => { const i = document.createElement("input"); i.id = "prova-scrivo"; document.body.appendChild(i); i.focus(); });
  db.agente(sposta); await dorme(3000);
  ok((await info(p)).x[0] === 300, "col cursore in un campo il palco non cambia");
  await p.evaluate(() => document.getElementById("prova-scrivo").blur());
  ok(await attesa(p, () => Math.round(state.items[0].x) === 640), "usciti dal campo si aggiorna");
  await p.evaluate(() => { const m = document.createElement("div"); m.id = "prova-dlg"; m.setAttribute("role", "dialog"); m.setAttribute("aria-modal", "true"); m.style.cssText = "position:fixed;left:10px;top:10px;width:40px;height:40px"; document.body.appendChild(m); });
  db.agente((st) => { st.items[0].x = 200; }); await dorme(2500);
  ok((await info(p)).x[0] === 640, "con una finestra aperta non si sostituisce");
  await p.evaluate(() => document.getElementById("prova-dlg").remove());
  ok(await attesa(p, () => Math.round(state.items[0].x) === 200), "chiusa la finestra si aggiorna");
  await ctx.close();
};

scenari.sospese = async () => {
  console.log("modifiche in sospeso: niente sovrascritture; «Tieni le mie come versione nuova» nello stesso progetto");
  const db = new DbMcp(); db.seed("Prova", 2); const ctx = await contesto(db); const p = await scheda(ctx, "A");
  await p.evaluate(() => { addItem("wedge", { x: 500, y: 100 }); });
  db.agente(sposta, { ops: ["Spostato: Voce 1"] }); await ritorna(p); await dorme(1500);
  ok((await info(p)).n === 3, "con il lavoro in sospeso l'editor non si aggiorna da solo");
  ok(await attesa(p, () => !!document.getElementById("conflictBar"), null, 16000), "il salvataggio trova l'online cambiato e apre la barra");
  const a = await info(p);
  ok(/Tieni le mie come versione nuova/.test(a.barra || ""), "la barra offre «" + a.barra + "», non «copia»");
  await p.evaluate(() => document.getElementById("cbCopy").click());
  ok(await attesa(p, () => VARIANTS.length === 2 && !document.getElementById("conflictBar")), "nasce la versione nuova");
  await dorme(2500);
  const b = await info(p);
  ok(db.rows.length === 1 && inserts(db) === 0 && b.pid === PID, "nessun progetto nuovo (righe " + db.rows.length + ", insert " + inserts(db) + ")");
  ok(db.quante() === 2, "online ci sono due versioni (" + db.quante() + ")");
  const prima = db.rows[0].data.variants[0], mia = db.rows[0].data.variants[1];
  ok(prima.state.items.length === 2 && prima.state.items[0].x === 640, "quella dell'assistente è intatta (spostamento tenuto, senza il mio wedge)");
  ok(mia.state.items.length === 3 && mia.state.items[0].x === 300 && mia.state.status === "bozza", "la mia ha il wedge e il mio disegno, in bozza");
  ok(db.rows[0].data.active === mia.id && b.attiva === mia.id, "la mia è la versione aperta");
  await ritorna(p); await dorme(3500);
  ok((await info(p)).versioni === 2 && db.quante() === 2, "un altro giro di controllo non aggiunge versioni");
  await ctx.close();
};

scenari.rete = async () => {
  console.log("rete che cade a metà: nel controllo e in «Tieni le mie»");
  const db = new DbMcp(); db.seed("Prova", 2); const ctx = await contesto(db); const p = await scheda(ctx, "A");
  db.agente(sposta); const vero = db.runSync.bind(db);
  db.runSync = (st, s) => (st.op === "select" && st.cols && st.cols.startsWith("id,data") ? { __drop: true } : vero(st, s));
  await dorme(3200); await ritorna(p); await dorme(1500);
  const a = await info(p);
  ok(a.x[0] === 300 && !a.barra && p.__err.length === 0, "scaricamento caduto: documento intatto, nessun errore in pagina");
  db.runSync = vero; await dorme(3200); await ritorna(p);
  ok(await attesa(p, () => Math.round(state.items[0].x) === 640), "al giro dopo si aggiorna");
  await p.evaluate(() => { addItem("wedge", { x: 500, y: 100 }); });
  db.agente((st) => { st.items[1].x = 700; });
  ok(await attesa(p, () => !!document.getElementById("conflictBar"), null, 16000), "barra del conflitto");
  db.offline.add("A"); await p.evaluate(() => document.getElementById("cbCopy").click()); await dorme(1500);
  const b = await info(p);
  ok(b.barra && b.n === 3 && db.quante() === 1, "senza rete: la barra resta, il lavoro resta, niente versioni a metà");
  db.offline.delete("A"); db.dropNextUpdate = true; await p.evaluate(() => document.getElementById("cbCopy").click());
  ok(await attesa(p, () => VARIANTS.length === 2), "con la rete tornata si ripete");
  await dorme(14000);
  ok(db.quante() === 2 && inserts(db) === 0 && !(await info(p)).barra, "risposta del salvataggio persa: versioni 2, nessun doppione, nessuna barra falsa");
  await ctx.close();
};

scenari.bloccato = async () => {
  console.log("progetto bloccato altrove");
  let db = new DbMcp(); db.seed("Prova", 2); let ctx = await contesto(db); let p = await scheda(ctx, "A");
  db.agente(sposta); db.esterno({ is_locked: true }); await dorme(3200); await ritorna(p);
  ok(await attesa(p, () => Math.round(state.items[0].x) === 640 && window.__projLocked === true), "senza modifiche in sospeso: arriva il contenuto e il lucchetto");
  await ctx.close();
  db = new DbMcp(); db.seed("Prova", 2); ctx = await contesto(db); p = await scheda(ctx, "A");
  await p.evaluate(() => { addItem("wedge", { x: 500, y: 100 }); });
  db.agente(sposta); db.esterno({ is_locked: true });
  ok(await attesa(p, () => !!document.getElementById("conflictBar"), null, 16000), "con modifiche in sospeso: barra");
  await p.evaluate(() => document.getElementById("cbCopy").click()); await dorme(1500);
  const a = await info(p);
  ok(a.barra && a.n === 3 && db.quante() === 1 && inserts(db) === 0, "«Tieni le mie» rifiuta sul bloccato e dice di caricare: " + a.toast.slice(0, 60));
  await ctx.close();
};

scenari.chiusa = async () => {
  console.log("versione chiusa (approvata) online mentre la si modifica");
  const db = new DbMcp(); db.seed("Prova", 2); const ctx = await contesto(db); const p = await scheda(ctx, "A");
  await p.evaluate(() => { addItem("wedge", { x: 500, y: 100 }); });
  db.contenutoEsterno((st) => { st.status = "approvato"; st.versione = 1; });
  ok(await attesa(p, () => !!document.getElementById("conflictBar"), null, 16000), "barra");
  await p.evaluate(() => document.getElementById("cbCopy").click());
  ok(await attesa(p, () => VARIANTS.length === 2), "le mie in una versione nuova");
  await dorme(2000);
  const [a, b] = db.rows[0].data.variants;
  ok(a.state.status === "approvato" && a.state.items.length === 2, "la versione approvata non è stata toccata");
  ok(b.state.status === "bozza" && b.state.items.length === 3 && b.state.versione === 2, "la mia è la v2 in bozza");
  await ctx.close();
};

scenari.cronologia = async () => {
  console.log("cronologia online: righe, Annulla, Ripristina");
  const db = new DbMcp(); db.seed("Prova", 2); const ctx = await contesto(db); const p = await scheda(ctx, "A");
  db.agente((st) => { st.items[0].x = 640; }, { nuova: true, ops: ["Spostato: Voce 1", "<img src=x onerror=window.__xss=1>"] }); await dorme(3200); await ritorna(p);
  ok(await attesa(p, () => VARIANTS.length === 2), "l'editor è sulla versione dell'assistente");
  await p.evaluate(() => toggleVersionEdit());
  ok(await attesa(p, () => !!document.querySelector("#cronoBox .crono-row")), "il pannello ha la cronologia");
  const r = await p.evaluate(() => ({ t: document.getElementById("cronoBox").textContent, b: document.querySelector("#cronoBox button[data-punto]").textContent, x: window.__xss || null }));
  ok(/Claude/.test(r.t) && /27\/12/.test(r.t) && /Spostato: Voce 1/.test(r.t), "ora, applicazione e cosa è cambiato: " + r.t.slice(-90));
  ok(r.x === null, "il testo dell'applicazione non diventa HTML");
  ok(r.b === "Annulla", "l'ultima modifica dell'assistente ha «Annulla» (" + r.b + ")");
  await p.evaluate(() => document.querySelector("#cronoBox button[data-punto]").click());
  await p.waitForFunction(() => { const m = document.getElementById("confirmModal"); return m && !m.hidden; }, null, { timeout: 8000 });
  await p.evaluate(() => document.getElementById("cfmOk").click());
  ok(await attesa(p, () => VARIANTS.length === 1 && Math.round(state.items[0].x) === 300), "annullata: la versione nuova sparisce e il palco torna");
  await dorme(2500);
  ok(db.quante() === 1 && db.scena().state.items[0].x === 300 && inserts(db) === 0, "anche online, nello stesso progetto");
  ok(await attesa(p, () => document.querySelectorAll("#cronoBox .crono-row").length >= 2), "l'annullamento è in cronologia");
  const az = await p.evaluate(() => [...document.querySelectorAll("#cronoBox button[data-punto]")].map((b) => b.textContent));
  ok(az[0] === "Ripristina" && az.length >= 2, "dopo un salvataggio dell'editor il bottone è «Ripristina» (" + az.join(",") + ")");
  await p.evaluate(() => [...document.querySelectorAll("#cronoBox button[data-punto]")][0].click());
  await p.waitForFunction(() => { const m = document.getElementById("confirmModal"); return m && !m.hidden; }, null, { timeout: 8000 });
  await p.evaluate(() => document.getElementById("cfmOk").click());
  ok(await attesa(p, () => VARIANTS.length === 2), "«Ripristina» rimette la versione di prima dell'annullo");
  const lp = await p.evaluate(() => JSON.parse(localStorage.getItem("stageplot_versions") || "[]").map((v) => v.name));
  ok(lp.some((x) => /cronologia/i.test(x)), "prima di ripristinare c'è un punto di ripristino locale (" + lp.join(" · ") + ")");
  db.cronoAccesa = false; await p.evaluate(() => mcpCronoRicarica()); await dorme(600);
  ok(/non è ancora attiva/.test(await p.evaluate(() => document.getElementById("cronoBox").textContent)), "cronologia spenta sul server: lo dice");
  await ctx.close();
};

scenari.permesso = async () => {
  console.log("«Modifica il palco» per connessione");
  for (const porta of [true, false]) {
    const db = new DbMcp(); db.seed("Prova", 1); db.porta = porta;
    db.permessi = [{ client_id: "c1", scrittura: false, aggiunte: true, condivisione: false, palco: false }];
    db.chiavi = [{ id: "k1", nome: "Agente", prefisso: "spk_ab", creata_il: "2026-12-20T10:00:00Z", scrittura: false, aggiunte: true, condivisione: false, palco: false }];
    const ctx = await contesto(db); const p = await scheda(ctx, "A");
    await p.evaluate(() => { const h = document.createElement("div"); h.innerHTML = '<div id="agAppSez"><div id="agApp"></div></div><div id="agElenco"></div>'; h.id = "prova-ag"; document.body.appendChild(h); agenteDisegnaApp(); agenteDisegnaElenco(); });
    await dorme(900);
    const sw = await p.evaluate(() => ({ app: [...document.querySelectorAll("#agApp .agsw")].map((b) => b.textContent + "=" + b.getAttribute("aria-checked")), ch: document.querySelectorAll("#agElenco .agsw").length }));
    if (porta) {
      ok(sw.app.length === 4 && /Modifica il palco.*=false/.test(sw.app[3]), "porta aperta: quarto interruttore, spento di serie");
      ok(sw.ch === 4, "anche sulle chiavi");
      await p.evaluate(() => document.querySelectorAll("#agApp .agsw")[3].click()); await dorme(500);
      const c = db.rpcLog.filter((x) => x.fn === "mcp_permessi_imposta").pop();
      ok(c && c.a.p_palco === true && c.a.p_client === "c1" && Object.keys(c.a).length === 2, "il tocco manda solo p_palco=true: " + JSON.stringify(c && c.a));
    } else ok(sw.app.length === 3 && sw.ch === 3, "porta chiusa: nessun interruttore (" + sw.app.length + "/" + sw.ch + ")");
    await ctx.close();
  }
};

/* la domanda del lotto: un progetto con una scena appena nata (scritta dal server, non normalizzata) viene riscritto dall'app da sola? */
scenari.nata = async () => {
  console.log("scena appena nata: aprendo il progetto l'app la riscrive da sola?");
  for (const acceso of [false, true]) {
    const db = new DbMcp(); db.seed("Prova", 2);
    db.agente((st) => { st.items.push({ id: "i9", type: "wedge", x: 500, y: 700, rot: 0 }); }, { nuova: true });
    const grezza = JSON.stringify(db.rows[0].data), rev = db.rows[0].updated_at;
    const ctx = await contesto(db, { acceso }); const p = await scheda(ctx, "A"); await dorme(14000);
    const w = db.log.filter((l) => l.op !== "select");
    ok(true, "interruttore " + (acceso ? "acceso" : "spento") + ": " + w.length + " scritture dopo 15 s senza toccare" + (w.length ? " (" + w.map((l) => l.op + " " + l.chiavi).join("; ") + ")" : ""));
    console.log("      documento online identico: " + (JSON.stringify(db.rows[0].data) === grezza) + " · revisione identica: " + (db.rows[0].updated_at === rev));
    /* un gesto che non cambia il disegno (cambio scena e ritorno) */
    await p.evaluate(() => { const a = activeVar, o = VARIANTS.find((v) => v.id !== a).id; switchVariant(o); switchVariant(a); }); await dorme(13000);
    const s0 = JSON.parse(grezza).variants[1].state, s1 = db.scena().state;
    const k0 = Object.keys(s0), agg = Object.keys(s1).filter((k) => !k0.includes(k)), it = JSON.stringify(s1.items[2]) === JSON.stringify(s0.items[2]);
    console.log("      dopo cambio scena e ritorno: scritture " + db.log.filter((l) => l.op !== "select").length + " · campi aggiunti alla scena: " + (agg.join(",") || "nessuno") + " · elemento nuovo identico: " + it + (it ? "" : " " + JSON.stringify(s1.items[2])));
    await ctx.close();
  }
};

/* 4c: dopo il primo salvataggio le scene non toccate restano quelle ricevute dal server */
scenari.comearrivate = async () => {
  console.log("4c: al salvataggio le scene non toccate si riscrivono com'erano arrivate");
  const campi = JSON.parse(readFileSync(join(ROOT, "index.template.html"), "utf8").match(/var CAMPI_DOCUMENTO=(\[[^\]]*\])/)[1]);
  const scena = (st) => { const o = Object.assign({}, st); campi.forEach((k) => delete o[k]); return JSON.stringify(o, (k, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((x) => [x, v[x]])) : v)); };
  for (const caso of ["apertura", "ricarica", "aggiornamento"]) {
    const db = new DbMcp(); db.seed("Prova", 2);
    const scrivi = () => db.agente((st) => { st.items.push({ id: "i9", type: "wedge", x: 500, y: 700, rot: 0 }); }, { nuova: true });
    if (caso !== "aggiornamento") scrivi();
    const ctx = await contesto(db); const p = await scheda(ctx, "A");
    if (caso === "ricarica") { await p.reload({ waitUntil: "load" }); await p.waitForFunction(() => window.__cloudAuthResolved === true && state.items.length === 3); await dorme(1500); }
    if (caso === "aggiornamento") { scrivi(); await dorme(3200); await ritorna(p); await attesa(p, () => VARIANTS.length === 2); }
    const ricevute = db.rows[0].data.variants.map((v) => scena(v.state));
    console.log("   dopo " + caso);
    /* si gira fra le scene e si torna: caricare una scena non la deve rendere «toccata» */
    await p.evaluate(() => { const a = activeVar, o = VARIANTS.find((v) => v.id !== a).id; switchVariant(o); switchVariant(a); }); await dorme(13000);
    await p.evaluate(() => { state.scaletta = [{ titolo: "Brano di prova" }]; save(); });
    ok(await attesa(p, () => !window.__cloudNeedsFlush(), null, 16000), "la scaletta si salva");
    await dorme(600);
    let dopo = db.rows[0].data.variants;
    ok(JSON.stringify(dopo[0].state.scaletta || "").includes("Brano di prova") && JSON.stringify(dopo[1].state.scaletta || "").includes("Brano di prova"), "la scaletta è in tutte le scene");
    ok(scena(dopo[0].state) === ricevute[0] && scena(dopo[1].state) === ricevute[1], "solo la scaletta: le scene sono identiche a quelle ricevute (" + [0, 1].map((i) => scena(dopo[i].state) === ricevute[i]).join(",") + ")");
    await p.evaluate(() => { addItem("wedge", { x: 800, y: 100 }); });
    await attesa(p, () => !window.__cloudNeedsFlush(), null, 16000); await dorme(600);
    dopo = db.rows[0].data.variants;
    ok(dopo[1].state.items.length === 4 && scena(dopo[1].state) !== ricevute[1], "la scena davvero modificata si salva nuova (" + dopo[1].state.items.length + " elementi)");
    ok(scena(dopo[0].state) === ricevute[0], "l'altra resta identica");
    /* e al ricaricamento il documento è quello giusto, senza conflitti */
    await p.reload({ waitUntil: "load" }); await p.waitForFunction(() => window.__cloudAuthResolved === true && state.items.length >= 3); await dorme(2500);
    const i = await info(p);
    ok(!i.barra && i.n === 4 && (await p.evaluate(() => JSON.stringify(state.scaletta))).includes("Brano di prova"), "ricaricando: 4 elementi, scaletta, nessuna barra");
    await ctx.close();
  }
};

/* ===== i difetti della rilettura della #590 (RILETTURA_590.md, 27/12) ===== */
const sc = (db, i = 0) => db.rows[0].data.variants[i].state;
const conflitto = async (p) => { await p.evaluate(() => flushCloudAutosave(() => {})); return attesa(p, () => !!document.getElementById("conflictBar"), null, 9000); };
const spiaToast = (p) => p.evaluate(() => { window.__t = []; const v = window.__toast; new MutationObserver(() => { const t = (document.getElementById("cloudToast") || {}).textContent; if (t && window.__t[window.__t.length - 1] !== t) window.__t.push(t); }).observe(document.body, { childList: true, subtree: true, characterData: true }); });
const tieni = async (p) => { await spiaToast(p); await p.evaluate(() => document.getElementById("cbCopy").click()); await dorme(3500); return p.evaluate(() => window.__t.join(" | ")); };
const punti = (p) => p.evaluate(() => loadVersions().map((v) => ({ nome: v.name, doc: JSON.parse(v.data) })));
const dueScene = (db) => { const c = JSON.parse(JSON.stringify(db.rows[0].data.variants[0])); c.id = "v2"; c.name = "Versione 2"; c.state.versione = 2; db.rows[0].data.variants.push(c); };

scenari.campi = async () => {
  console.log("1 · campi del documento: io il luogo, l'altro l'ora; e l'ora la cambiamo tutti e due");
  const db = new DbMcp(); db.seed("Prova", 2); sc(db).evTime = "20:00"; const ctx = await contesto(db); const p = await scheda(ctx, "A");
  await p.evaluate(() => { state.luogo = "Teatro mio"; state.evTime = "19:00"; save(); });
  db.contenutoEsterno((s) => { s.evTime = "21:30"; s.contacts = [{ role: "Fonico", name: "Nome Inventato", contact: "x@example.test" }]; });
  ok(await conflitto(p), "barra");
  const t = await tieni(p);
  ok(sc(db).luogo === "Teatro mio", "il campo che ho cambiato solo io resta mio (" + sc(db).luogo + ")");
  ok(sc(db).contacts.length === 1, "il campo che ha cambiato solo l'altro resta suo");
  ok(sc(db).evTime === "21:30", "cambiato da entrambi: vale quello online (" + sc(db).evTime + ")");
  ok((await punti(p)).some((x) => x.doc.variants[0].state.evTime === "19:00"), "il mio è in un punto di ripristino");
  ok(/ora/i.test(t) && /punto di ripristino/i.test(t), "il messaggio lo dice: " + t);
  await ctx.close();
};
scenari.campiricarica = async () => {
  console.log("1 · dopo una ricarica (nessuna base): ho mosso solo un elemento");
  const db = new DbMcp(); db.seed("Prova", 2); sc(db).evTime = "20:00"; const ctx = await contesto(db); const p = await scheda(ctx, "A");
  await p.evaluate(() => { state.items[0].x = 555; save(); });
  db.contenutoEsterno((s) => { s.evTime = "21:30"; s.contacts = [{ role: "Fonico", name: "Nome Inventato", contact: "x@example.test" }]; });
  await conflitto(p);
  await p.goto("https://stageplot.it/app/", { waitUntil: "load" }); await dorme(3500);
  if (!(await p.evaluate(() => !!document.getElementById("conflictBar")))) await conflitto(p);
  await tieni(p);
  ok(db.rows[0].data.variants.every((v) => v.state.evTime === "21:30" && v.state.contacts.length === 1), "ora e contatti dell'altro restano (" + db.rows[0].data.variants.map((v) => v.state.evTime) + ")");
  ok(db.rows[0].data.variants.some((v) => v.state.items[0].x === 555), "e il mio spostamento c'è");
  await ctx.close();
};
scenari.niente = async () => {
  console.log("2 · «Le tue modifiche c'erano già» solo quando è vero");
  const casi = [["nome", () => { VARIANTS[0].name = "Con pedana alta"; save(); }, (db) => db.rows[0].data.variants[0].name === "Con pedana alta"],
    ["area di stampa", () => { state.printFrame = { x: 10, y: 10, w: 300, h: 200 }; save(); }, (db) => db.rows[0].data.variants.some((v) => v.state.printFrame)],
    ["versione tolta", () => { VARIANTS = VARIANTS.filter((v) => v.id !== "v2"); save(); }, (db) => db.rows[0].data.variants.length === 2 /* l'altro ha toccato v1, v2 è intatta: la mia rimozione passa → 1 */],
    ["segno PDF", () => { state.pdfEsportato = { at: "2026-12-27T10:00:00.000Z", firma: "abc" }; save(); }, null]];
  for (const [nome, fn, tiene] of casi) {
    const db = new DbMcp(); db.seed("Prova", 2); dueScene(db); const ctx = await contesto(db); const p = await scheda(ctx, "A");
    await p.evaluate(fn); db.contenutoEsterno((s) => { s.items[0].x = 640; });
    await conflitto(p); const t = await tieni(p);
    ok(!/c'erano già/.test(t), nome + ": non dice «c'erano già» (" + t + ")");
    if (nome === "versione tolta") ok(db.quante() === 1, "la versione che ho tolto, intatta online, resta tolta (" + db.quante() + ")");
    else if (tiene) ok(tiene(db), nome + ": la mia modifica è online");
    else ok(/punto di ripristino/i.test(t), nome + ": dice dove sta ciò che non ha riportato");
    await ctx.close();
  }
  const db = new DbMcp(); db.seed("Prova", 2); const ctx = await contesto(db); const p = await scheda(ctx, "A");
  await p.evaluate(() => { state.items[0].x = 640; save(); }); db.contenutoEsterno((s) => { s.items[0].x = 640; s.items[1].x = 700; });
  await conflitto(p); await tieni(p); ok(db.quante() <= 2 && inserts(db) === 0, "caso vero di modifica uguale: nessun progetto nuovo");
  await ctx.close();
};
scenari.pannello = async () => {
  console.log("3 · «Annulla» da un pannello rimasto aperto, dopo che ho lavorato ancora");
  const db = new DbMcp(); db.seed("Prova", 2); const ctx = await contesto(db); const p = await scheda(ctx, "A");
  db.agente(sposta); await dorme(3200); await ritorna(p); await attesa(p, () => state.items[0].x === 640);
  await p.evaluate(() => toggleVersionEdit()); await attesa(p, () => !!document.querySelector("#cronoBox button[data-punto]"));
  await p.evaluate(() => { addItem("wedge", { x: 500, y: 100 }); flushCloudAutosave(() => {}); }); await dorme(3000);
  await spiaToast(p); await p.evaluate(() => document.querySelector("#cronoBox button[data-punto]").click()); await dorme(2000);
  const aperta = await p.evaluate(() => { const m = document.getElementById("confirmModal"); return !!m && !m.hidden; });
  ok(!aperta, "nessuna conferma: il punto non è più il primo");
  if (aperta) await p.evaluate(() => document.getElementById("cfmOk").click());
  await dorme(2500);
  ok(sc(db).items.length === 3, "il mio lavoro è rimasto (" + sc(db).items.length + " elementi)");
  ok(/dopo/i.test(await p.evaluate(() => window.__t.join(" | "))), "e lo spiega");
  ok((await p.evaluate(() => document.querySelector("#cronoBox button[data-punto]").textContent)) === "Ripristina", "il pannello si è aggiornato");
  await ctx.close();
};
scenari.numeri = async () => {
  console.log("4 · io creo la Versione 2, l'assistente pure");
  const db = new DbMcp(); db.seed("Prova", 2); sc(db).versione = 1; const ctx = await contesto(db); const p = await scheda(ctx, "A");
  await p.evaluate(() => { syncActiveVariant(); const c = JSON.parse(JSON.stringify(VARIANTS[0])); c.id = newVarId(); c.state.versione = versioneNumeroNuovo(); c.name = "Versione " + c.state.versione; c.state.items[0].x = 222; VARIANTS.push(c); save(); });
  db.agente((s) => { s.items[0].x = 640; }, { nuova: true });
  await conflitto(p); await tieni(p);
  const v = db.rows[0].data.variants.map((x) => [x.name, x.state.versione]);
  ok(new Set(v.map((x) => x[1])).size === v.length && new Set(v.map((x) => x[0])).size === v.length, "numeri e nomi tutti diversi: " + JSON.stringify(v));
  await ctx.close();
};
scenari.schede = async () => {
  console.log("5 · due schede dello stesso browser senza modifiche mie");
  const db = new DbMcp(); db.seed("Prova", 2); const ctx = await contesto(db, { ogni: 1500 }); const a = await scheda(ctx, "A"), b = await scheda(ctx, "B"); await dorme(2500);
  const s = (p) => p.evaluate(() => ({ x: state.items[0].x, conf: !!window.__localConflict || !!document.getElementById("conflictBar") }));
  db.agente(sposta); await dorme(5000);
  let A = await s(a), B = await s(b); ok(A.x === 640 && B.x === 640 && !A.conf && !B.conf, "tutte e due aggiornate, nessuna sospesa " + JSON.stringify([A, B]));
  db.agente((q) => { q.items[0].x = 111; }); await dorme(5000);
  A = await s(a); B = await s(b); ok(A.x === 111 && B.x === 111 && !A.conf && !B.conf, "anche alla seconda " + JSON.stringify([A, B]));
  await b.evaluate(() => { state.items[1].x = 777; save(); flushCloudAutosave(() => {}); }); await dorme(3500);
  ok(sc(db).items[1].x === 777 && sc(db).items[0].x === 111, "il lavoro fatto poi in B arriva online");
  await ctx.close();
};
scenari.condivisa = async () => {
  console.log("6 · versione con link o esportata: l'app non la riporta indietro sul posto");
  for (const caso of ["link", "esportata"]) {
    const db = new DbMcp(); db.seed("Prova", 2); if (caso === "link") db.rows[0].data.shareLinks = { abcdefghijklmnopqrstuv: { v: "v1" } };
    const ctx = await contesto(db); const p = await scheda(ctx, "A");
    db.agente((s) => { s.items[0].x = 640; if (caso === "esportata") s.pdfEsportato = { at: "2026-12-27T10:00:00.000Z", firma: "abc" }; }); await dorme(3200); await ritorna(p); await attesa(p, () => state.items[0].x === 640);
    await spiaToast(p); await p.evaluate(() => window.__cloud.mcp.riporta(1, "ripristina", () => {})); await dorme(2000);
    const aperta = await p.evaluate(() => { const m = document.getElementById("confirmModal"); return !!m && !m.hidden; });
    if (aperta) await p.evaluate(() => document.getElementById("cfmOk").click());
    await dorme(2500);
    ok(sc(db).items[0].x === 640, caso + ": la versione resta com'è");
    const t = await p.evaluate(() => window.__t.join(" | "));
    ok(/link|esportat/i.test(t) && !/già così/.test(t), caso + ": e lo dice (" + t + ")");
    await ctx.close();
  }
};
scenari.dialogo = async () => {
  console.log("8 · conferma, inglese, cronologia leggibile; punti dell'utente");
  const db = new DbMcp(); db.seed("Prova", 2); const ctx = await contesto(db); const p = await scheda(ctx, "A");
  db.agente(sposta); await dorme(3200); await ritorna(p); await attesa(p, () => state.items[0].x === 640);
  await p.evaluate(() => window.__cloud.mcp.riporta(1, "annulla", () => {}));
  await p.waitForFunction(() => { const m = document.getElementById("confirmModal"); return m && !m.hidden; }, null, { timeout: 8000 });
  const bt = await p.evaluate(() => [...document.querySelectorAll("#confirmModal button")].filter((b) => b.getClientRects().length).map((b) => b.textContent.trim()).filter(Boolean));
  ok(bt.includes("Annulla la modifica") && bt.includes("Chiudi") && !bt.includes("Annulla"), "bottoni distinti: " + bt.join(" / "));
  await p.evaluate(() => document.getElementById("cfmNo") ? document.getElementById("cfmNo").click() : document.getElementById("confirmModal").hidden = true);
  await p.evaluate(() => toggleVersionEdit()); await attesa(p, () => !!document.querySelector("#cronoBox button[data-punto]"));
  const a = await p.evaluate(() => ({ e: document.querySelector("#cronoBox button[data-punto]").getAttribute("aria-label"), l: document.getElementById("cronoBox").getAttribute("aria-live") }));
  ok(/Claude/.test(a.e || "") && a.l === "polite", "bottone con riferimento alla riga e zona annunciata: " + JSON.stringify(a));
  await ctx.close();
  const db2 = new DbMcp(); db2.seed("Prova", 2); const c2 = await contesto(db2); const q = await scheda(c2, "A", { query: "&lang=en" });
  await q.evaluate(() => { state.items[1].x = 777; save(); }); db2.agente(sposta); await conflitto(q);
  const testo = await q.evaluate(() => document.getElementById("conflictBar").innerText);
  ok(!/Questo progetto|Carica la versione/.test(testo), "barra tutta in inglese: " + testo.replace(/\n/g, " "));
  await c2.close();
};
scenari.punti = async () => {
  console.log("8 · gli aggiornamenti automatici non tolgono i punti dell'utente");
  const db = new DbMcp(); db.seed("Prova", 2); const ctx = await contesto(db, { ogni: 300 }); const p = await scheda(ctx, "A");
  await p.evaluate(() => { for (let i = 0; i < 30; i++) { state.titolo = "t" + i; saveVersion("mio " + i, true); } state.titolo = "Prova"; }); await dorme(500);
  for (let i = 0; i < 6; i++) { db.agente((s) => { s.items[0].x = 600 + i; }); await attesa(p, (x) => state.items[0].x === x, 600 + i, 5000); }
  const r = await p.evaluate(() => [loadVersions().filter((v) => /^mio/.test(v.name)).length, loadVersions().length]);
  ok(r[0] === 30, "i 30 punti dell'utente ci sono tutti (" + r[0] + ")");
  ok(r[1] <= 33, "gli automatici restano pochi (" + (r[1] - r[0]) + ")");
  await ctx.close();
};

/* ===== seconda rilettura (RILETTURA_590_BIS.md) ===== */
const nomiPunti = (p) => p.evaluate(() => loadVersions().map((v) => v.name));
const barra = (p) => p.evaluate(() => !!document.getElementById("conflictBar"));
scenari.puntomio = async () => {
  console.log("A · un punto automatico non sostituisce né fa sparire il punto fatto a mano");
  const db = new DbMcp(); db.seed("Prova", 2); const ctx = await contesto(db, { ogni: 300 }); const p = await scheda(ctx, "A");
  await dorme(800); await p.evaluate(() => saveVersion("Prima della prova", true));
  db.agente(sposta); await attesa(p, () => state.items[0].x === 640, null, 6000);
  ok((await nomiPunti(p)).includes("Prima della prova"), "a contenuto uguale resta il punto della persona: " + await nomiPunti(p));
  for (let i = 0; i < 5; i++) {
    await p.evaluate((i) => { state.items[1].x = 700 + i; save(); flushCloudAutosave(() => {}); }, i); await dorme(1200);
    db.agente((s) => { s.items[0].x = 100 + i; }); await attesa(p, (x) => state.items[0].x === x, 100 + i, 6000);
  }
  ok((await nomiPunti(p)).includes("Prima della prova"), "e dopo altri cinque aggiornamenti c'è ancora");
  await ctx.close();
};
scenari.indietro = async () => {
  console.log("B · due schede, una rimasta indietro (cursore in un campo): barra con la scelta, non «sospeso»");
  const db = new DbMcp(); db.seed("Prova", 2); const ctx = await contesto(db, { ogni: 1200 }); const a = await scheda(ctx, "A"), b = await scheda(ctx, "B"); await dorme(2500);
  await b.evaluate(() => { const i = document.createElement("input"); i.id = "scrivo"; document.body.appendChild(i); i.focus(); });
  db.agente(sposta); await attesa(a, () => state.items[0].x === 640, null, 8000); await dorme(1500);
  ok((await b.evaluate(() => state.items[0].x)) !== 640, "B è rimasta indietro");
  await b.evaluate(() => { state.items[1].x = 777; save(); document.getElementById("scrivo").remove(); flushCloudAutosave(() => {}); }); await dorme(3500);
  ok(!(await b.evaluate(() => !!window.__localConflict)) && !(await a.evaluate(() => !!window.__localConflict)), "nessuna delle due in «Salvataggio sospeso»");
  ok(await barra(b), "in B compare la barra con la scelta");
  if (await barra(b)) { await b.evaluate(() => document.getElementById("cbCopy").click()); await dorme(3500); }
  const xs = db.rows[0].data.variants.map((v) => v.state.items.map((i) => i.x));
  ok(xs.some((v) => v[1] === 777) && xs.some((v) => v[0] === 640), "online ci sono il mio lavoro e quello dell'assistente " + JSON.stringify(xs));
  await ctx.close();
};
scenari.riapro = async () => {
  console.log("C · senza sospesi, alla riapertura l'app si aggiorna da sola");
  for (const acceso of [true, false]) {
    const db = new DbMcp(); db.seed("Prova", 2); const ctx = await contesto(db, { acceso }); const p = await scheda(ctx, "A"); await dorme(2500);
    await p.goto("about:blank"); db.agente(sposta);
    await p.goto("https://stageplot.it/app/", { waitUntil: "load" }); await dorme(4000);
    const r = await p.evaluate(() => ({ x: state.items[0].x, n: state.items.length, b: !!document.getElementById("conflictBar") }));
    if (acceso) { ok(!r.b && r.x === 640, "acceso: aggiornata senza barra " + JSON.stringify(r)); ok((await p.evaluate(() => loadVersions().length)) > 0, "e il palco di prima è in un punto"); }
    else ok(r.b && r.x !== 640, "spento: la barra di sempre " + JSON.stringify(r));
    await ctx.close();
  }
};
scenari.tetto = async () => {
  console.log("D · tetto dei punti automatici sul totale; archivio pieno: un avviso");
  const db = new DbMcp(); db.seed("Prova", 2); const ctx = await contesto(db, { ogni: 300 }); const p = await scheda(ctx, "A"); await dorme(800);
  await p.evaluate(() => { const v = []; for (let i = 0; i < 8; i++) v.push({ name: "auto altro " + i, date: 1000 + i, cloudId: "altro-" + i, data: "{}", auto: "agg" }); v.push({ name: "mio", date: 1, cloudId: null, data: "{\"m\":1}" }); localStorage.setItem(VER_KEY, JSON.stringify(v)); });
  db.agente(sposta); await attesa(p, () => state.items[0].x === 640, null, 6000);
  const r = await p.evaluate(() => [loadVersions().filter((v) => v.auto === "agg").length, loadVersions().filter((v) => v.name === "mio").length]);
  ok(r[0] <= 6 && r[1] === 1, "automatici al massimo 6 in tutto (" + r[0] + "), il mio c'è");
  /* archivio pieno: entra una sola riga in più di quelle della persona */
  await p.evaluate(() => { const orig = Storage.prototype.setItem; window.__pieno = 2; Storage.prototype.setItem = function (k, v) { if (k === VER_KEY && JSON.parse(v).length > window.__pieno) throw new DOMException("pieno", "QuotaExceededError"); return orig.call(this, k, v); }; });
  await p.evaluate(() => saveVersion("a mano", true));
  const q = await nomiPunti(p);
  ok(q.includes("a mano") && q.includes("mio"), "a spazio finito se ne vanno prima gli automatici: " + q);
  await p.evaluate(() => { window.__pieno = 0; window.__t = []; new MutationObserver(() => { const t = (document.getElementById("cloudToast") || {}).textContent; if (t && window.__t[window.__t.length - 1] !== t) window.__t.push(t); }).observe(document.body, { childList: true, subtree: true, characterData: true }); });
  await p.evaluate(() => { state.items[1].x = 912; save(); flushCloudAutosave(() => {}); }); await dorme(1500);   /* un contenuto che nessun punto ha */
  db.agente((s) => { s.items[0].x = 111; }); await dorme(3500);
  const t = await p.evaluate(() => [state.items[0].x, window.__t]);
  ok(t[0] === 640, "senza posto per il punto il palco non si sostituisce");
  ok(t[1].filter((x) => /spazio/i.test(x)).length === 1, "e lo dice, una volta sola: " + JSON.stringify(t[1]));
  await ctx.close();
};

/* ===== rilettura finale (RILETTURA_FINALE.md) ===== */
scenari.consegne = async () => {
  console.log("F1 · consegnata solo per il server (link vivo, PDF dell'assistente): mai riscritta; nel dubbio, versione nuova");
  for (const [caso, consegne] of [["fissa", ["v1"]], ["errore", "errore"], ["libera", []]]) {
    const db = new DbMcp(); db.seed("Prova", 2); db.consegne = consegne; const ctx = await contesto(db); const p = await scheda(ctx, "A");
    db.agente(sposta); await dorme(3200); await ritorna(p); await attesa(p, () => state.items[0].x === 640); await spiaToast(p);
    await p.evaluate(() => window.__cloud.mcp.riporta(1, "annulla", () => {})); await dorme(1500);
    if (await p.evaluate(() => { const m = document.getElementById("confirmModal"); return !!m && !m.hidden; })) await p.evaluate(() => document.getElementById("cfmOk").click());
    await dorme(2500);
    const xs = db.rows[0].data.variants.map((v) => v.state.items[0].x), t = await p.evaluate(() => window.__t.join(" | "));
    if (caso === "fissa") ok(JSON.stringify(xs) === "[640]" && /consegnata|link/i.test(t), "fissa: resta com'è e lo dice " + JSON.stringify(xs) + " " + t);
    else if (caso === "errore") ok(JSON.stringify(xs) === "[640,300]" && db.rows[0].data.variants[1].state.status === "bozza", "lettura fallita: la versione resta, quella di prima torna come versione nuova " + JSON.stringify(xs));
    else ok(JSON.stringify(xs) === "[300]", "non consegnata: sul posto, come prima " + JSON.stringify(xs));
    await ctx.close();
  }
};
scenari.nomepunto = async () => {
  console.log("F2 · «Tieni le mie» non cambia nome a un punto fatto a mano di uguale contenuto");
  const db = new DbMcp(); db.seed("Prova", 2); const ctx = await contesto(db); const p = await scheda(ctx, "A");
  await p.evaluate(() => { state.items[1].x = 777; save(); saveVersion("La mia prova", true); });
  db.agente(sposta); await conflitto(p); const t = await tieni(p);
  ok((await nomiPunti(p)).includes("La mia prova"), "il nome resta: " + await nomiPunti(p));
  ok(!/Prima dell'aggiornamento/.test(t), "e il messaggio non nomina un punto che non c'è: " + t);
  await ctx.close();
};
scenari.duelavori = async () => {
  console.log("F3 · due schede tutte e due con lavoro proprio: nessuna resta sospesa senza scelta");
  const db = new DbMcp(); db.seed("Prova", 2); const ctx = await contesto(db, { ogni: 60000 }); const a = await scheda(ctx, "A"), b = await scheda(ctx, "B"); await dorme(2500);
  db.offline.add("A");
  await a.evaluate(() => { state.items[0].x = 111; save(); flushCloudAutosave(() => {}); }); await dorme(1500);
  await b.evaluate(() => { state.items[1].x = 888; save(); flushCloudAutosave(() => {}); }); await dorme(3500);
  const susp = (q) => q.evaluate(() => !!window.__localConflict);
  ok(!(await susp(b)), "B non è in «Salvataggio sospeso»");
  ok(sc(db).items[1].x === 888 || (await barra(b)), "il lavoro di B va online, o B ha la barra");
  ok((await a.evaluate(() => state.items[0].x)) === 111, "il lavoro di A è intatto");
  db.offline.delete("A"); await a.evaluate(() => flushCloudAutosave(() => {})); await dorme(4000);
  ok(!(await susp(a)) && (await barra(a)), "tornata la rete, A ha la barra con la scelta");
  if (await barra(a)) { await a.evaluate(() => document.getElementById("cbCopy").click()); await dorme(3500); }
  const xs = db.rows[0].data.variants.map((v) => v.state.items.map((i) => i.x));
  ok(xs.some((v) => v[0] === 111) && xs.some((v) => v[1] === 888), "online ci sono tutti e due i lavori " + JSON.stringify(xs));
  await ctx.close();
};

scenari.spento = async () => {
  console.log("interruttore spento: identico a oggi");
  const db = new DbMcp(); db.seed("Prova", 2); db.permessi = [{ client_id: "c1", palco: true }]; const ctx = await contesto(db, { acceso: false }); const p = await scheda(ctx, "A");
  db.agente(sposta); const c0 = db.log.length; await ritorna(p); await p.evaluate(() => window.dispatchEvent(new Event("online"))); await dorme(2500);
  ok(db.log.length === c0 && (await info(p)).x[0] === 300, "nessuna richiesta al ritorno sulla pagina, documento com'era");
  await p.evaluate(() => toggleVersionEdit()); await dorme(600);
  ok(!(await p.evaluate(() => document.getElementById("cronoBox"))), "nessuna «Cronologia online»");
  await p.evaluate(() => toggleVersionEdit());
  await p.evaluate(() => { addItem("wedge", { x: 500, y: 100 }); });
  ok(await attesa(p, () => !!document.getElementById("conflictBar"), null, 16000), "barra del conflitto come prima");
  ok((await info(p)).barra === "Continua qui come copia", "con il bottone di prima");
  ok(!db.rpcLog.some((x) => /palco/.test(x.fn)), "nessuna chiamata palco_*");
  await ctx.close();
};

scenari.foto = async () => {
  const dir = process.env.SP_SHOTS; if (!dir) throw new Error("SP_SHOTS mancante"); mkdirSync(dir, { recursive: true });
  const iphone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
  for (const [nome, ctxOpz, scuro, en] of [["1440_chiaro_it", {}, false, false], ["1440_scuro_en", {}, true, true], ["390_chiaro_it", iphone, false, false], ["390_scuro_en", iphone, true, true]]) {
    const db = new DbMcp(); db.seed("Prova", 3);
    db.permessi = [{ client_id: "c1", scrittura: false, aggiunte: true, condivisione: false, palco: false }];
    const ctx = await contesto(db, { ctx: ctxOpz, scuro }); const p = await scheda(ctx, "A", { query: en ? "&lang=en" : "" });
    db.agente(sposta, { ops: ["Spostato: Voce 1 di 3,40 m"] }); db.agente((st) => { st.items.push({ id: "i9", type: "wedge", x: 500, y: 700, rot: 0 }); }, { ops: ["Aggiunto: Spia 1"] });
    await dorme(3200); await ritorna(p); await attesa(p, () => state.items.length === 4);
    await dorme(3500); await p.evaluate(() => toggleVersionEdit()); await dorme(1200);
    await p.screenshot({ path: join(dir, "cronologia_" + nome + ".png") });
    await p.evaluate(() => toggleVersionEdit()); await dorme(400);
    await p.evaluate(() => { addItem("wedge", { x: 500, y: 100 }); }); db.agente((st) => { st.items[0].x = 200; });   /* diverso da prima, sennò online non cambia niente */
    await attesa(p, () => !!document.getElementById("conflictBar"), null, 16000); await dorme(2500);
    await p.screenshot({ path: join(dir, "conflitto_" + nome + ".png") });
    const misure = await p.evaluate(() => { const b = document.getElementById("cbCopy"); if (!b) return null; const r = b.getBoundingClientRect(); return { w: Math.round(r.width), dx: Math.round(r.right), sc: b.scrollWidth - b.clientWidth }; });
    ok(!!misure && misure.dx <= (ctxOpz.viewport ? 390 : 1440) && misure.sc <= 0, nome + ": il bottone della barra sta nello schermo " + JSON.stringify(misure));
    await p.evaluate(() => { document.getElementById("conflictBar").remove(); const h = document.createElement("div"); h.innerHTML = '<div id="agAppSez"><div id="agApp"></div></div>'; h.id = "prova-ag"; h.style.cssText = "position:fixed;left:12px;right:12px;top:80px;max-width:460px;z-index:999;background:var(--surface);color:var(--text);border:1px solid var(--border);border-radius:12px;padding:4px 14px 10px"; document.body.appendChild(h); agenteDisegnaApp(); });
    await dorme(900); await p.screenshot({ path: join(dir, "permesso_" + nome + ".png") });
    await ctx.close();
  }
};

const quali = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(scenari).filter((s) => s !== "foto");
for (const s of quali) { try { await scenari[s](); } catch (e) { ok(false, s + ": " + e.message.split("\n")[0]); } }
await browser.close();
console.log("\n" + (ko ? "KO " : "OK ") + (n - ko) + "/" + n);
process.exit(ko ? 1 : 0);
