/* Banco delle LETTURE all'apertura (28/12/2026), FUORI dalla CI come gli altri e2e-*.
   Differenza da salvataggio.mjs: qui gira la libreria Supabase VERA (vendor/supabase.min.js) contro un server HTTP finto, perché è la libreria a mandare
   SIGNED_IN + INITIAL_SESSION all'avvio, SIGNED_IN a ogni ritorno sulla scheda e i suoi tentativi in più sui 503: con il client finto non si vedrebbero.
   Si contano le richieste che arrivano al server. Nessuna rete, nessun dato vero.
   Uso: node test/e2e-salvataggio/letture.mjs [scenario...]     SP_ROOT=<albero> PW_BROWSER=chromium|webkit   (Playwright da STAGEPLOT/review, REVIEW_DIR) */
import { createRequire } from "node:module";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { Db, USER, PID } from "./cloud-finto.mjs";
const require = createRequire((process.env.REVIEW_DIR || homedir() + "/COWORK/STAGEPLOT/review") + "/package.json");
const pw = require("playwright");
const ROOT = process.env.SP_ROOT || join(dirname(fileURLToPath(import.meta.url)), "../..");
const T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".txt": "text/plain" };
let n = 0, ko = 0; const ok = (c, m) => { n++; if (!c) ko++; console.log((c ? "  ok  " : "  KO  ") + m); };
const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await pw[process.env.PW_BROWSER || "chromium"].launch();
const CHIAVE = "sb-vsodplqkuvnsdiikvmjb-auth-token";
const PID2 = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const USER2 = { id: "22222222-2222-4222-8222-222222222222", email: "seconda@collaudo.invalid" };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const sessione = (u) => { const exp = Math.floor(Date.now() / 1000) + 86400; return { access_token: b64({ alg: "HS256", typ: "JWT" }) + "." + b64({ sub: u.id, exp, role: "authenticated" }) + ".finta", refresh_token: "finto-" + u.id, expires_in: 86400, expires_at: exp, token_type: "bearer", user: { ...u, aud: "authenticated", app_metadata: {}, user_metadata: {} } }; };
const PNG1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const pianta = (byte) => JSON.stringify({ _venueDoc: 1, active: "v1", images: { v1: { name: "pianta", _dataUrl: "data:image/png;base64," + Buffer.concat([PNG1, Buffer.alloc(byte, 7)]).toString("base64"), _imgW: 1, _imgH: 1 } } });

/* Il server: Db di cloud-finto dietro le richieste HTTP di PostgREST. `tempoLettura` = ms prima di rispondere a una lettura; `guasto(req)` = risposta d'errore. */
class Server {
  constructor(db) { this.db = db; this.letture = []; this.scritture = []; this.tempoLettura = 60; this.guasto = null; this.staccata = false; this.t0 = Date.now(); }
  azzera() { this.letture = []; this.scritture = []; this.t0 = Date.now(); }
  intere(id) { return this.letture.filter((l) => /venue_image|\bdata\b(?!->)/.test(l.cols) && (!id || l.id === id)); }
  del(id) { return this.letture.filter((l) => l.id === id); }
  async rispondi(route) {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "*" };
    const via = (status, corpo) => route.fulfill({ status, headers: { ...cors, "content-type": "application/json" }, body: corpo == null ? "" : JSON.stringify(corpo) }).catch(() => {});
    if (m === "OPTIONS") return via(200, {});
    if (this.staccata) return route.abort("internetdisconnected").catch(() => {});
    if (u.pathname !== "/rest/v1/stageplot_projects") return via(200, u.pathname.startsWith("/rest/") ? [] : {});
    const st = { table: "stageplot_projects", op: { GET: "select", POST: "insert", PATCH: "update" }[m] || "select", f: [], ord: [], lim: null, mode: null, payload: null, ret: /return=representation/.test(req.headers().prefer || "") };
    for (const [k, v] of u.searchParams) {
      if (k === "select") st.cols = /->|\*/.test(v) ? null : v; else if (k === "limit") st.lim = +v; else if (k === "order") st.ord.push({ c: v.split(".")[0], asc: !/\.desc/.test(v) });
      else if (v.startsWith("eq.")) st.f.push({ k: "eq", c: k, v: v === "eq.false" ? false : v === "eq.true" ? true : v.slice(3) }); else if (v === "is.null") st.f.push({ k: "is", c: k, v: null });
    }
    if (m === "POST" || m === "PATCH") { st.payload = JSON.parse(req.postData() || "{}"); if (Array.isArray(st.payload)) st.payload = st.payload[0]; }
    const chi = JSON.parse(Buffer.from((req.headers().authorization || "..").split(".")[1] || "", "base64url").toString() || "{}").sub || null;
    const voce = { t: Date.now() - this.t0, id: (st.f.find((x) => x.c === "id") || {}).v || null, cols: u.searchParams.get("select") || "", tentativo: +(req.headers()["x-retry-count"] || 0), chi, pagina: (req.frame() && req.frame().page().__nome) || "" };
    (m === "GET" ? this.letture : this.scritture).push(voce);
    if (m === "GET") { const g = this.guasto && this.guasto(voce); await dorme(this.tempoLettura); if (g) return via(g.status, g.corpo); }
    if (chi) st.f.push({ k: "eq", c: "user_id", v: chi });   /* RLS: ognuno vede solo le sue righe */
    if (/vnd\.pgrst\.object/.test(req.headers().accept || "")) st.mode = "single";
    const r = this.db.runSync(st, "http");
    if (r.error) return via(r.error.code === "PGRST116" ? 406 : r.status || 400, r.error);
    return via(m === "POST" ? 201 : 200, r.data);
  }
}
async function contesto(srv, utente = USER) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 800 }, serviceWorkers: "block", locale: "it-IT", timezoneId: "Europe/Rome" });
  await ctx.addInitScript(([k, s]) => { try { if (!localStorage.getItem("__seeded")) { localStorage.setItem("__seeded", "1"); localStorage.setItem("sp_onboarded", "1"); localStorage.setItem("sp_welcome", "1"); localStorage.setItem(k, s); } } catch (e) {} }, [CHIAVE, JSON.stringify(sessione(utente))]);
  await ctx.route("**/*", (r) => {
    const u = new URL(r.request().url());
    if (u.hostname.endsWith(".supabase.co")) return srv.rispondi(r);
    if (u.hostname !== "stageplot.it") return r.abort();
    let f = join(ROOT, decodeURIComponent(u.pathname)); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
    if (!existsSync(f)) return r.fulfill({ status: 404, body: "" });
    r.fulfill({ status: 200, contentType: T[extname(f)] || "application/octet-stream", body: readFileSync(f) });
  });
  return ctx;
}
async function scheda(ctx, nome, url = "https://stageplot.it/app/?p=" + PID, attesa = 2500) {
  const p = await ctx.newPage(); p.__nome = nome; p.__err = [];
  p.on("pageerror", (e) => { p.__err.push(e.message); if (process.env.SP_DEBUG) console.log("   [errore " + nome + "]", e.message.slice(0, 200)); });
  await p.goto(url, { waitUntil: "load" }); await p.waitForFunction(() => window.__cloudAuthResolved === true, null, { timeout: 15000 }); await dorme(attesa);
  return p;
}
const ricarica = async (p, attesa = 2500, url = "https://stageplot.it/app/") => { await p.goto(url, { waitUntil: "load" }); await p.waitForFunction(() => window.__cloudAuthResolved === true, null, { timeout: 15000 }); await dorme(attesa); };
const info = (p) => p.evaluate(() => ({ n: state.items.length, titolo: state.titolo, id: window.__cloud.currentId(), barra: !!document.getElementById("conflictBar"), img: !!venueImageBundleSig(), manca: window.__bootVenueUnavailable === true, chip: ((document.getElementById("docState") || {}).textContent || "").trim() }));
const aggiungi = (p, k) => p.evaluate((k) => { for (let i = 0; i < k; i++) addItem("wedge", { x: 100 + i * 120, y: 100 }); }, k);
const salvaOra = (p) => p.evaluate(() => new Promise((r) => flushCloudAutosave((x) => r(x))));
/* la scheda va in secondo piano e torna: è l'evento su cui la libreria rimanda SIGNED_IN */
const secondoPiano = (p) => p.evaluate(async () => { const v = (s) => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => s }); Object.defineProperty(document, "hidden", { configurable: true, get: () => s === "hidden" }); document.dispatchEvent(new Event("visibilitychange", { bubbles: true })); }; v("hidden"); await new Promise((r) => setTimeout(r, 60)); v("visible"); });
/* progetto con planimetria oltre la quota del browser: nello spazio locale c'è il documento senza immagine, quindi a ogni avvio serve la riga intera */
async function grande(byte = 4500000) { const db = new Db(); const r = db.seed("Prova", 1); r.venue_image = pianta(byte); const srv = new Server(db); const ctx = await contesto(srv); const A = await scheda(ctx, "A"); return { db, srv, ctx, A }; }
const secondo = (db, user = USER.id, id = PID2) => { const y = JSON.parse(JSON.stringify(db.rows[0])); y.id = id; y.user_id = user; y.title = "Altro"; y.venue_image = null; y.data.variants[0].state.titolo = "Altro"; y.data.variants[0].state.items = [{ id: "s1", type: "cantante", x: 200, y: 200, rot: 0, label: "A1" }, { id: "s2", type: "cantante", x: 400, y: 200, rot: 0, label: "A2" }]; y.updated_at = db.now(); db.rows.push(y); return y; };
const elenco = (l) => l.map((x) => x.t + "ms" + (x.tentativo ? " (tentativo " + x.tentativo + ")" : "")).join(", ");
const TIMEOUT = { status: 500, corpo: { code: "57014", message: "canceling statement due to statement timeout" } };
const scenari = {};

scenari.apertura = async () => {
  console.log("APERTURA: ricarico un progetto con planimetria oltre quota → la riga intera si legge UNA volta");
  const { srv, ctx, A } = await grande();
  ok((await info(A)).img, "planimetria caricata alla prima apertura");
  srv.azzera(); await ricarica(A);
  const l = srv.intere(PID), i = await info(A);
  ok(l.length === 1, "letture della riga intera: " + l.length + " (" + elenco(l) + ")");
  ok(srv.del(PID).length === 1, "letture in tutto dello stesso progetto: " + srv.del(PID).length);
  ok(i.img && !i.manca && !i.barra && i.n === 1, "planimetria tornata, nessun conflitto (" + JSON.stringify(i) + ")");
  srv.azzera(); for (let k = 0; k < 6; k++) { await A.goto("https://stageplot.it/app/", { waitUntil: "load" }); await dorme(500); } await dorme(2500);
  ok(srv.intere(PID).length <= 6, "sei ricariche in fila: " + srv.intere(PID).length + " letture della riga intera (al massimo 6; il 28/12 erano 18)");
  await ctx.close();
};
scenari.leggera = async () => {
  console.log("LEGGERA: progetto senza planimetria: alla ricarica un solo controllo di revisione, mai la riga intera");
  const db = new Db(); db.seed("Prova", 1); const srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A");
  srv.azzera(); await ricarica(A);
  ok(srv.intere(PID).length === 0 && srv.del(PID).length === 1, "righe intere " + srv.intere(PID).length + ", controlli " + srv.del(PID).length + " (" + srv.del(PID).map((l) => l.cols).join(" | ") + ")");
  /* un ritorno sulla scheda DOPO la fine rilegge la revisione: è così che ci si accorge di una modifica fatta altrove */
  db.contenutoEsterno((st) => st.items.push({ id: "x9", type: "cantante", x: 900, y: 300, rot: 0, label: "Altro" }));
  srv.azzera(); await secondoPiano(A); await dorme(1500);
  ok((await info(A)).barra, "tornando sulla scheda una modifica fatta altrove si vede ancora (barra di conflitto)");
  await ctx.close();
};
scenari.link = async () => {
  console.log("LINK: ?p=<lo stesso progetto dello spazio locale> → la riga intera si legge una volta, non una per l'apertura e altre per il riavvio");
  const { srv, ctx, A } = await grande();
  srv.azzera(); await ricarica(A, 3000, "https://stageplot.it/app/?p=" + PID);
  await A.evaluate(() => { const m = document.getElementById("confirmModal"); if (m && !m.hidden) document.getElementById("cfmOk").click(); }); await dorme(1500);
  const i = await info(A); ok(srv.intere(PID).length === 1, "letture della riga intera: " + srv.intere(PID).length + " (" + elenco(srv.intere(PID)) + ")");
  ok(i.id === PID && i.img && !i.barra, "progetto aperto con la planimetria (" + JSON.stringify(i) + ")"); await ctx.close();
};
scenari.revisione = async () => {
  console.log("REVISIONE: serve la riga intera E online la revisione è cambiata a contenuto uguale (lucchetto messo e tolto) → la riga già letta non si rilegge");
  const { db, srv, ctx, A } = await grande(450000);
  await aggiungi(A, 1); await salvaOra(A); await dorme(500); ok(db.nItems() === 2, "preparazione: un salvataggio dall'app (il documento online è quello che l'app scrive)");
  await A.evaluate(() => { const s = JSON.parse(localStorage.getItem(LS_KEY)); delete s._local.cloudImgSig; localStorage.setItem(LS_KEY, JSON.stringify(s)); });   /* spazio locale scritto dal codice di prima del 22/12: la firma della planimetria si legge dal cloud */
  db.esterno({}); srv.azzera(); await ricarica(A);
  const i = await info(A); ok(srv.intere(PID).length === 1, "letture della riga intera: " + srv.intere(PID).length);
  ok(!i.barra && i.img, "nessun falso conflitto (" + JSON.stringify(i) + ")");
  await aggiungi(A, 1); await salvaOra(A); await dorme(500); ok(db.nItems() === 3, "e si salva (" + db.nItems() + " elementi online)"); await ctx.close();
};
scenari.lenta = async () => {
  console.log("LENTA: la lettura dura 5 s; intanto si va e si torna sulla scheda tre volte e un'altra scheda si apre → resta una sola lettura per scheda, il lavoro fatto intanto si salva");
  const { db, srv, ctx, A } = await grande(); srv.tempoLettura = 5000; srv.azzera();
  await ricarica(A, 300); await aggiungi(A, 2); for (let k = 0; k < 3; k++) { await secondoPiano(A); await dorme(300); }
  ok(srv.intere(PID).length === 1, "a metà: " + srv.intere(PID).length + " letture della riga intera (" + elenco(srv.intere(PID)) + ")");
  const B = await ctx.newPage(); B.__nome = "B"; await B.goto("https://stageplot.it/app/", { waitUntil: "load" }); await dorme(1000);
  ok(srv.intere(PID).filter((l) => l.pagina === "A").length === 1, "l'avvio di un'altra scheda non fa rileggere A (" + srv.intere(PID).map((l) => l.pagina).join(",") + ")");
  await dorme(6500); srv.tempoLettura = 60; await dorme(12000);
  const i = await info(A); ok(i.img && !i.barra && i.n === 3, "A: planimetria arrivata, lavoro intatto (" + JSON.stringify(i) + ")");
  ok(db.nItems() === 3 && db.riga().venue_image.length > 6000000, "online: 3 elementi (" + db.nItems() + "), planimetria intatta"); await ctx.close();
};
async function guasto(nome, g, quanteMax, stacca) {
  const { db, srv, ctx, A } = await grande(); srv.guasto = () => g; srv.azzera(); if (stacca) { /* la pagina è servita, solo il cloud non risponde */ srv.staccata = true; }
  await ricarica(A, 300); await aggiungi(A, 2); await dorme(45000);
  const l = srv.intere(PID), inizi = l.filter((x) => !x.tentativo).map((x) => x.t), passi = inizi.slice(1).map((t, k) => t - inizi[k]);
  if (!stacca) { ok(l.length >= 3 && l.length <= quanteMax, nome + ": in 45 s " + l.length + " letture (da 3 a " + quanteMax + "): " + elenco(l));
    ok(passi.length >= 2 && passi[passi.length - 1] > passi[0] * 1.5, nome + ": le attese crescono (" + passi.join(", ") + " ms)"); }
  const i = await info(A); ok(i.n === 3 && !i.barra, nome + ": il lavoro resta in pagina, nessun falso conflitto (" + JSON.stringify(i) + ")");
  ok(srv.scritture.length === 0 && db.riga().venue_image.length > 6000000, nome + ": niente scritto online senza aver riletto (planimetria intatta)");
  return { db, srv, ctx, A };
}
scenari.guasto = async () => {
  console.log("GUASTO: il database va in timeout (500, 57014) → tentativi sempre più radi; ripreso il server il lavoro va online");
  const { db, srv, ctx, A } = await guasto("timeout", TIMEOUT, 6);
  srv.guasto = null; await A.evaluate(() => window.dispatchEvent(new Event("online"))); await dorme(14000);
  const i = await info(A); ok(i.img && !i.manca && db.nItems() === 3, "server ripreso: planimetria tornata e lavoro online (" + db.nItems() + " elementi, " + JSON.stringify(i) + ")"); await ctx.close();
};
scenari.guasto503 = async () => {
  console.log("GUASTO-503: il server risponde 503 → i tentativi della libreria non si sommano ai nostri");
  const { srv, ctx } = await guasto("503", { status: 503, corpo: { message: "Service Unavailable" } }, 6);
  ok(srv.intere(PID).every((l) => !l.tentativo), "nessun tentativo automatico della libreria sulla riga intera"); await ctx.close();
};
scenari.staccata = async () => {
  console.log("STACCATA: ricarico senza rete, si lavora, la rete torna → si riprende subito (evento «online») e il lavoro va online");
  const { db, srv, ctx, A } = await guasto("senza rete", null, 0, true);
  srv.staccata = false; srv.azzera(); await A.evaluate(() => window.dispatchEvent(new Event("online"))); await dorme(4000);
  ok(srv.intere(PID).length === 1, "entro 4 s dal ritorno della rete una lettura, una sola (" + srv.intere(PID).length + ")");
  await dorme(10000); const i = await info(A); ok(i.img && db.nItems() === 3, "planimetria e lavoro online (" + db.nItems() + ", " + JSON.stringify(i) + ")"); await ctx.close();
};
/* un'altra persona entra nello stesso browser mentre la lettura della prima è in volo: la risposta della prima non si applica e la seconda legge con la SUA sessione */
scenari.utente = async () => {
  console.log("UTENTE: cambio di account durante la lettura → la risposta del primo non tocca niente");
  const { db, srv, ctx, A } = await grande(); secondo(db, USER2.id); srv.tempoLettura = 3000; srv.azzera();
  await ricarica(A, 400); ok(srv.intere(PID).length === 1, "lettura del primo account in volo (" + srv.intere(PID).length + ")");
  /* come fa la libreria quando l'accesso cambia in un'altra scheda: messaggio sul canale condiviso */
  const cambia = (u) => A.evaluate(([k, s]) => { localStorage.setItem(k, s); const c = new BroadcastChannel(k); c.postMessage({ event: "SIGNED_IN", session: JSON.parse(s) }); setTimeout(() => c.close(), 200); }, [CHIAVE, JSON.stringify(sessione(u))]);
  await cambia(USER2); await dorme(700);
  const di2 = srv.del(PID).filter((l) => l.chi === USER2.id);
  ok(di2.length === 1, "il secondo account fa la SUA lettura, non riusa quella del primo (" + srv.del(PID).map((l) => (l.chi || "").slice(0, 4)).join(",") + ")");
  await dorme(5000); const i = await info(A);
  ok(i.manca && !i.img, "la planimetria letta dal primo account NON è entrata nella pagina del secondo (" + JSON.stringify(i) + ")");
  ok(srv.scritture.length === 0 && db.rows[0].user_id === USER.id && db.nItems() === 1 && db.rows.length === 2, "niente scritto online"); await ctx.close();
};
scenari.progetto = async () => {
  console.log("PROGETTO: si apre un altro progetto mentre la lettura del primo è in volo → la planimetria del primo non finisce nel secondo");
  const { db, srv, ctx, A } = await grande(); secondo(db); srv.tempoLettura = 2500; srv.azzera();
  await ricarica(A, 300); await A.evaluate((id) => window.__cloud.open(id), PID2); await dorme(400);
  ok(srv.intere(PID2).length === 1, "il secondo progetto ha la sua lettura (" + srv.intere(PID2).length + ")");
  for (let k = 0; k < 12; k++) { await A.evaluate(() => { const m = document.getElementById("confirmModal"); if (m && !m.hidden) document.getElementById("cfmOk").click(); }); await dorme(500); }
  const i = await info(A); ok(i.id === PID2 && i.titolo === "Altro" && i.n === 2 && !i.img && !i.barra, "aperto il secondo, senza la planimetria del primo (" + JSON.stringify(i) + ")");
  ok(db.rows[0].venue_image.length > 6000000 && db.nItems() === 1 && db.rows[1].venue_image == null, "online tutti e due intatti"); await ctx.close();
};

/* due scene con la planimetria: aiuti di pianteScene e pianteUnite */
const nomi = (db) => { const v = db.riga().venue_image; return v ? Object.entries(JSON.parse(v).images).map(([k, x]) => k + ":" + x.name).sort().join() : ""; };
const due = (byte, vecchio, img = [1, 1]) => { const db = new Db(), r = db.seed("Prova", 1), v = r.data.variants, b = JSON.parse(pianta(byte)); v.push({ id: "v2", name: "Versione 2", state: JSON.parse(JSON.stringify(v[0].state)) });
  v[0].state.venue = { name: "pianta" }; if (!vecchio) v[1].state.venue = { name: "seconda" }; b.images.v2 = { ...JSON.parse(pianta(byte + 300)).images.v1, name: "seconda" }; if (!img[0]) delete b.images.v1; if (!img[1]) delete b.images.v2; r.venue_image = Object.keys(b.images).length ? JSON.stringify(b) : null; return db; };
const importa = (A, n = "nuova", b = 30000) => A.evaluate(([v, n]) => { state.venue = normalizeVenue(Object.assign({}, v, { name: n })); cacheVenueImg(state.venue, activeVar); save(); }, [JSON.parse(pianta(b)).images.v1, n]);
const togli = (A) => A.evaluate(() => { state.venue = null; clearVenueImg(); save(); });
const firma = (A) => A.evaluate(() => Object.keys(venueImgCache).sort().map((k) => k + ":" + venueImgCache[k].name).join());
const scena = async (A, id) => { await A.evaluate((id) => { if (activeVar !== id) switchVariant(id); }, id); await dorme(200); };
/* PLANIMETRIE IN ARRIVO, SCENA PER SCENA (29/12/2026): ricaricato il progetto, le immagini arrivano dopo; importarne o toglierne una intanto non tocca quelle delle altre scene */
scenari.pianteScene = async () => {
  console.log("PIANTE-SCENE: due scene con le planimetrie ancora in arrivo; ne importo o tolgo una → l'altra resta, in pagina e online");
  const prova = async (nome, { byte = 2300000, vecchio = false, apri = "v1", fai, atteso, annullato, barra = false, prima, img }) => {
    const db = due(byte, vecchio, img), srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A"); if (apri === "v2") { await scena(A, "v2"); await aggiungi(A, 1); await salvaOra(A); await dorme(800); }
    const online = nomi(db); srv.tempoLettura = 4000; await ricarica(A, 300); const manca = (await info(A)).manca; if (prima) await prima(A, srv, ctx); const visto = await fai(A, srv, db); await salvaOra(A); await dorme(300); const intanto = visto === undefined ? nomi(db) : visto;   /* un gesto che dura oltre l'arrivo dice da sé cosa c'era online prima */
    await dorme(5000); srv.tempoLettura = 60; await salvaOra(A); await dorme(1500); const i = await info(A), qui = await firma(A), on = nomi(db);
    ok(manca && intanto === online && on === atteso && qui === atteso && i.barra === barra && !i.manca, nome + ": online «" + on + "», in pagina «" + qui + "» (" + JSON.stringify([manca, intanto === online, i.barra, i.manca, i.chip]) + ")");
    if (annullato != null) { await A.evaluate(() => { while (undoStack.length) undo(); }); await dorme(300); await salvaOra(A); await dorme(1500); const q = await firma(A), s = await A.evaluate(() => state.venue && state.venue.name + (state.venue._dataUrl ? "" : " senza immagine")); ok(nomi(db) === annullato && q === annullato, nome + ", poi Annulla fino all'inizio: online «" + nomi(db) + "», in pagina «" + q + "», scena " + s); }
    await ricarica(A, 4000); const j = await info(A); ok(!j.barra && !j.manca && await firma(A) === (annullato != null ? annullato : atteso), nome + ", ricaricato: in pagina «" + await firma(A) + "»"); await ctx.close(); };
  const TUTTE = "v1:pianta,v2:seconda";
  for (const vecchio of [false, true]) { const v = vecchio ? ", seconda senza il segno" : "";
    await prova("importata nella prima" + v, { vecchio, fai: (A) => importa(A), atteso: "v1:nuova,v2:seconda", annullato: TUTTE });
    await prova("tolta dalla prima" + v, { vecchio, fai: togli, atteso: "v2:seconda", annullato: TUTTE });
    await prova("importata e ricaricato prima dell'arrivo" + v, { vecchio, fai: async (A) => { await importa(A); await dorme(300); await ricarica(A, 300); }, atteso: "v1:nuova,v2:seconda" });
    await prova("tolta e ricaricato prima dell'arrivo" + v, { vecchio, fai: async (A) => { await togli(A); await dorme(300); await ricarica(A, 300); }, atteso: "v2:seconda" }); }
  await prova("importata nella seconda, aperta", { apri: "v2", fai: (A) => importa(A), atteso: "v1:pianta,v2:nuova", annullato: TUTTE });
  await prova("tolta dalla seconda, aperta", { apri: "v2", fai: togli, atteso: "v1:pianta", annullato: TUTTE });
  await prova("tolta e subito Annulla", { fai: async (A) => { await togli(A); await A.evaluate(() => undo()); }, atteso: TUTTE });
  await prova("tolta, Annulla, Ripeti", { fai: async (A) => { await togli(A); await A.evaluate(() => { undo(); redo(); }); }, atteso: "v2:seconda", annullato: TUTTE });
  await prova("importata e subito Annulla", { fai: async (A) => { await importa(A); await A.evaluate(() => undo()); }, atteso: TUTTE });
  await prova("tolta, poi importata", { fai: async (A) => { await togli(A); await importa(A); }, atteso: "v1:nuova,v2:seconda", annullato: TUTTE });
  await prova("importata, poi tolta", { fai: async (A) => { await importa(A); await togli(A); }, atteso: "v2:seconda", annullato: TUTTE });
  await prova("tolta dalla prima, poi si va nella seconda", { fai: async (A) => { await togli(A); await scena(A, "v2"); await aggiungi(A, 1); }, atteso: "v2:seconda", annullato: "v2:seconda" });
  await prova("tolta con «Crea elemento» aperto all'arrivo", { fai: async (A, srv, db) => { await togli(A); await salvaOra(A); await A.evaluate(() => custEditorApri({ x: 300, y: 300, w: 120, d: 80 }, { includi: true })); await dorme(1500); const primaDellArrivo = nomi(db); await dorme(3500); await A.evaluate(() => custRipristina()); await aggiungi(A, 1); return primaDellArrivo; }, atteso: "v2:seconda", annullato: TUTTE });
  await prova("importata a rete giù", { fai: async (A, srv) => { srv.staccata = true; await importa(A); await dorme(2500); srv.staccata = false; await A.evaluate(() => window.dispatchEvent(new Event("online"))); }, atteso: "v1:nuova,v2:seconda" });
  await prova("oltre quota anche quella importata", { byte: 2300000, fai: (A) => importa(A, "nuova", 4600000), atteso: "v1:nuova,v2:seconda" });
  for (const [nome, gesto, atteso] of [["importate in tutte e due", async (A) => { await importa(A); await scena(A, "v2"); await importa(A, "altra", 26000); }, "v1:nuova,v2:altra"], ["tolte da tutte e due", async (A) => { await togli(A); await scena(A, "v2"); await togli(A); }, ""]]) {   /* non manca più niente: si salva subito, senza aspettare */
    const db = due(2300000), srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A"); srv.tempoLettura = 6000; await ricarica(A, 300); await gesto(A); await salvaOra(A); await dorme(800); const subito = nomi(db); await dorme(7000); srv.tempoLettura = 60; await ricarica(A, 3500); const i = await info(A);
    ok(subito === atteso && nomi(db) === atteso && await firma(A) === atteso && !i.barra, nome + ": online subito «" + subito + "», ricaricato «" + await firma(A) + "»"); await ctx.close(); }
  { /* cambiato altrove mentre si aspetta: resta il conflitto, niente sovrascritto */
    const db = due(2300000), srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A"); srv.tempoLettura = 4000; await ricarica(A, 300); await importa(A); const d = JSON.parse(JSON.stringify(db.riga().data)); d.variants[0].state.items = []; db.esterno({ data: d }); await dorme(5500); srv.tempoLettura = 60; await salvaOra(A); await dorme(1000);
    ok((await info(A)).barra && db.nItems() === 0 && nomi(db) === TUTTE, "cambiato altrove mentre si aspetta: barra, online intatto («" + nomi(db) + "»)"); await ctx.close(); }
};

/* DOPO L'ARRIVO (rilettura della #671): insieme unito oltre la quota e invio non finito, versione ricaricata, scena eliminata */
scenari.pianteUnite = async () => {
  console.log("PIANTE-UNITE: arrivate e unite, ma l'invio non è riuscito e si ricarica → niente si perde; dopo «Carica la versione più recente» si salva ancora");
  const patch = (srv) => { const o = srv.rispondi.bind(srv); srv.patch = null; srv.rispondi = async (route) => { if (route.request().method() !== "PATCH" || !srv.patch) return o(route);
    if (srv.patch === "persa") await o({ request: () => route.request(), fulfill: async () => {} }); return route.abort("internetdisconnected").catch(() => {}); }; };
  const arrivata = (A) => A.waitForFunction(() => window.__bootVenueUnavailable !== true, null, { timeout: 12000, polling: 50 }).catch(() => {});
  for (const [gesto, fai, atteso] of [["importata", (A) => importa(A), "v1:nuova,v2:seconda"], ["tolta", togli, "v2:seconda"]]) for (const modo of ["giu", "persa"]) {
    const db = due(4600000), srv = new Server(db); patch(srv); const ctx = await contesto(srv), A = await scheda(ctx, "A"), prima = (await info(A)).n; srv.tempoLettura = 3000; await ricarica(A, 300); await fai(A); if (modo === "persa") await aggiungi(A, 2); srv.patch = modo; await arrivata(A); if (modo === "giu") await aggiungi(A, 2); await salvaOra(A); await dorme(700);
    srv.patch = null; srv.tempoLettura = 60; await ricarica(A, 4500); const i = await info(A), qui = await firma(A); await salvaOra(A); await dorme(1200);
    ok(i.n === prima + 2 && !i.barra && !i.manca && qui === atteso && db.nItems() === prima + 2 && nomi(db) === atteso, gesto + ", risposta " + (modo === "giu" ? "mai partita" : "persa") + ", ricaricato: elementi " + prima + "→" + i.n + ", online " + db.nItems() + " e «" + nomi(db) + "», in pagina «" + qui + "», barra " + i.barra);
    await ricarica(A, 3000); const j = await info(A); ok(j.n === prima + 2 && !j.barra && await firma(A) === atteso, "  e ricaricato ancora: elementi " + j.n + ", «" + await firma(A) + "», barra " + j.barra); await ctx.close(); }
  for (const [gesto, fai] of [["importata", (A) => importa(A)], ["tolta", togli]]) {
    const db = due(2300000), srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A"); srv.tempoLettura = 3000; await ricarica(A, 300); await fai(A); db.esterno({ venue_image: null }); await dorme(4500); srv.tempoLettura = 60; const barra = (await info(A)).barra; await A.evaluate(() => document.getElementById("cbLoad").click()); await dorme(1500); await aggiungi(A, 3); await salvaOra(A); await dorme(1000); const n = (await info(A)).n;
    ok(barra && db.nItems() === n, gesto + ", online sparita e cambiata altrove, «Carica la versione più recente», 3 elementi: online " + db.nItems() + " di " + n); await ricarica(A, 3000); const j = await info(A); ok(!j.barra && j.n === n, "  ricaricato: elementi " + j.n + ", barra " + j.barra); await ctx.close(); }
  { const db = due(4600000, false, [1, 0]), srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A"); await aggiungi(A, 1); await salvaOra(A); await dorme(600); await A.goto("https://stageplot.it/robots.txt"); await A.evaluate(() => { for (const k of Object.keys(localStorage)) { try { const s = JSON.parse(localStorage.getItem(k)); if (s && s._local) { delete s._local.cloudImgSig; localStorage.setItem(k, JSON.stringify(s)); } } catch (e) {} } });
    srv.tempoLettura = 3000; await ricarica(A, 300); const manca = (await info(A)).manca; await togli(A); await scena(A, "v2"); await dorme(4500); srv.tempoLettura = 60; await aggiungi(A, 1); await salvaOra(A); await dorme(1000); const i = await info(A); ok(manca && !i.barra && !i.manca && nomi(db) === "" && db.riga().data.variants[1].state.items.length === i.n, "spazio locale senza firma, tolta la prima e aperta la seconda che non ha niente online: salvato, barra " + i.barra + ", online «" + nomi(db) + "»"); await ctx.close(); }
  { const db = due(2300000), srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A"); srv.guasto = () => TIMEOUT; await ricarica(A, 300); await togli(A); await A.evaluate(() => deleteVariant("v2")); await aggiungi(A, 1); await salvaOra(A); await dorme(1000); const i = await info(A); ok(nomi(db) === "" && db.riga().data.variants.length === 1 && db.nItems() === i.n && !i.manca, "tolta la prima ed eliminata la seconda, lettura che non riesce mai: salvato online (" + db.nItems() + " elementi)"); await ctx.close(); }
};

/* ANNULLA E PLANIMETRIA (28/12/2026): il primo passo della cronologia nasce prima che l'immagine arrivi dal cloud; tornarci non deve toglierla, né in pagina né online */
scenari.annullaPianta = async () => {
  console.log("ANNULLA-PIANTA: apro, una modifica, Annulla → la planimetria resta in pagina e online; toglierla davvero resta possibile e annullabile");
  const dallElenco = async (A) => { await A.evaluate((id) => window.__cloud.open(id), PID); await dorme(600); await A.evaluate(() => { const m = document.getElementById("confirmModal"); if (m && !m.hidden) document.getElementById("cfmOk").click(); }); await dorme(2500); };
  for (const [peso, byte] of [["normale", 20000], ["oltre quota", 4500000]]) for (const vecchio of [false, true]) for (const [come, apri] of [["dal link", async () => {}], ["dall'elenco", dallElenco], ["ricaricato", (A) => ricarica(A, 3000)]]) {
    const db = new Db(), r = db.seed("Prova", 1); r.venue_image = pianta(byte); if (!vecchio) r.data.variants[0].state.venue = { name: "pianta" };
    const srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A"); await apri(A); const nome = peso + ", " + come + (vecchio ? ", documento senza il segno della pianta" : ""), online = r.venue_image, c0 = (await info(A)).img;
    await A.evaluate(() => { addItem("wedge", { x: 500, y: 500 }); save(); }); await dorme(300); await A.evaluate(() => undo()); await dorme(300); const c1 = await info(A);
    await A.evaluate(() => redo()); await dorme(200); const c2 = await info(A); await A.evaluate(() => undo()); await aggiungi(A, 1); await salvaOra(A); await dorme(800);
    ok(c0 && c1.img && c1.n === 1 && c2.img && c2.n === 2 && db.nItems() === 2 && (db.riga().venue_image || "").length >= online.length - 40, nome + ": in pagina " + [c0, c1.img, c2.img] + ", online " + (db.riga().venue_image || "").length + " byte"); 
    if (peso === "normale" && !vecchio) {
      await A.evaluate(() => { clearVenueImg(); state.venue = null; save(); }); await dorme(300); await salvaOra(A); await dorme(600); ok(!(await info(A)).img && db.riga().venue_image === null, nome + ": tolta davvero, sparisce anche online");
      await A.evaluate(() => undo()); await dorme(300); await salvaOra(A); await dorme(600); ok((await info(A)).img && !!db.riga().venue_image, nome + ": e l'Annulla la rimette, anche online"); }
    await ctx.close();
  }
  const conPianta = (byte) => { const db = new Db(), r = db.seed("Prova", 1); r.data.variants[0].state.venue = { name: "pianta" }; r.venue_image = pianta(byte); return db; };
  { /* Annulla mentre l'immagine sta ancora arrivando */
    const db = conPianta(4500000), srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A"), online = db.riga().venue_image; srv.tempoLettura = 4000; await ricarica(A, 300); ok((await info(A)).manca, "immagine in arrivo");
    for (let k = 0; k < 2; k++) { await A.evaluate(() => { addItem("wedge", { x: 500, y: 500 }); save(); }); await dorme(200); } await A.evaluate(() => undo()); await dorme(5000); srv.tempoLettura = 60;
    const c1 = await info(A); await A.evaluate(() => undo()); await dorme(200); const c2 = await info(A); await A.evaluate(() => { redo(); redo(); }); await dorme(200); const c3 = await info(A); await salvaOra(A); await dorme(1500);
    ok(c1.img && c2.img && c2.n === 1 && c3.img && c3.n === 3 && !c3.barra && db.nItems() === 3 && db.riga().venue_image === online, "Annulla prima e dopo l'arrivo, poi Ripeti: planimetria in pagina e online (" + JSON.stringify([c1.img, c2.img, c3.img, db.riga().venue_image.length]) + ")"); await ctx.close(); }
  for (const byte of [20000, 2300000]) { /* due scene con due planimetrie diverse */
    const db = conPianta(byte), r = db.riga(), due = JSON.parse(r.venue_image); due.images.v2 = { ...JSON.parse(pianta(byte + 300)).images.v1, name: "seconda" }; r.venue_image = JSON.stringify(due); r.data.variants.push({ id: "v2", name: "Versione 2", state: { ...JSON.parse(JSON.stringify(r.data.variants[0].state)), venue: { name: "seconda" } } });
    const srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A"), firma = () => A.evaluate(() => venueImageBundleSig()), nome = "due scene (" + byte + " byte l'una)"; const f0 = await firma(); const passo = async () => { await A.evaluate(() => { addItem("wedge", { x: 500, y: 500 }); save(); }); await dorme(200); await A.evaluate(() => undo()); await dorme(200); };
    await passo(); const f1 = await firma(); await A.evaluate(() => switchVariant("v2")); await dorme(300); await passo(); const f2 = await firma(), qui = await A.evaluate(() => state.venue && state.venue.name); await A.evaluate(() => switchVariant("v1")); await dorme(300); await passo(); const f3 = await firma(); await aggiungi(A, 1); await salvaOra(A); await dorme(800);
    ok(f0.split("|").length === 2 && f1 === f0 && f2 === f0 && f3 === f0 && qui === "seconda" && await A.evaluate(() => window.__bootCloudImgSig) === f0 && /seconda/.test(db.riga().venue_image) && /"pianta"/.test(db.riga().venue_image), nome + ": Annulla in ognuna, restano tutte e due e al loro posto");
    await A.evaluate(() => { state.venue = null; clearVenueImg(); save(); }); await dorme(300); await salvaOra(A); await dorme(800); const tolta = db.riga().venue_image; ok(/seconda/.test(tolta) && !/"pianta"/.test(tolta), nome + ": tolta la prima, resta la seconda");
    await A.evaluate(() => undo()); await dorme(300); await salvaOra(A); await dorme(800); ok(await firma() === f0 && /"pianta"/.test(db.riga().venue_image), nome + ": l'Annulla rimette la prima, anche online"); await ctx.close(); }
  for (const byte of [20000, 2300000]) for (const ricaricata of [false, true]) { /* documento vecchio a due scene: la seconda ha l'immagine online ma non la dichiara */
    const db = conPianta(byte), r = db.riga(), due = JSON.parse(r.venue_image); due.images.v2 = { ...JSON.parse(pianta(byte + 300)).images.v1, name: "seconda" }; r.venue_image = JSON.stringify(due); const st = JSON.parse(JSON.stringify(r.data.variants[0].state)); delete st.venue; r.data.variants.push({ id: "v2", name: "Versione 2", state: st });
    const srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A"), firma = () => A.evaluate(() => venueImageBundleSig()); if (ricaricata) await ricarica(A, 3000); const f0 = await firma(); await A.evaluate(() => switchVariant("v2")); await dorme(300);
    await A.evaluate(() => { addItem("wedge", { x: 500, y: 500 }); save(); }); await dorme(200); await A.evaluate(() => undo()); await dorme(200); await aggiungi(A, 1); await salvaOra(A); await dorme(800); const f1 = await firma(), online = Object.keys(JSON.parse(db.riga().venue_image || "{}").images || {}).sort().join();
    await ricarica(A, 3500); const i = await info(A); ok(f0.split("|").length === 2 && f1 === f0 && online === "v1,v2" && i.img && !i.barra && await firma() === f0, "documento vecchio, seconda scena senza il segno (" + byte + " byte" + (ricaricata ? ", ricaricato" : "") + "): Annulla lì non toglie la planimetria, né in pagina né online (" + online + ")"); await ctx.close(); }
  for (const vecchio of [false, true]) for (const byte of [20000, 4500000]) { /* la prima cosa che si fa è sostituirla: Annulla rimette QUELLA DI PRIMA */
    const db = conPianta(byte); if (vecchio) db.riga().data.variants[0].state.venue = null; const srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A"), firma = () => A.evaluate(() => venueImageBundleSig()), f0 = await firma();
    await A.evaluate((v) => { state.venue = normalizeVenue(Object.assign({ name: "altra" }, v)); cacheVenueImg(state.venue, activeVar); save(); }, JSON.parse(pianta(30000)).images.v1); await dorme(300); const f1 = await firma(); await salvaOra(A); await dorme(600);
    await A.evaluate(() => undo()); await dorme(300); await salvaOra(A); await dorme(800); const online = db.riga().venue_image || "";
    ok(f0 && f1 !== f0 && await firma() === f0 && /"pianta"/.test(online) && !/altra/.test(online) && online.length > byte, "sostituita come prima cosa (" + byte + " byte" + (vecchio ? ", documento senza il segno" : "") + "): Annulla rimette quella di prima, anche online"); await ctx.close(); }
  for (const vecchio of [false, true]) for (const cambio of [false, true]) { /* l'immagine arriva mentre è aperto «Crea elemento» o un cambio di palco */
    const db = conPianta(4500000); if (vecchio) db.riga().data.variants[0].state.venue = null; const srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A"), online = db.riga().venue_image; srv.tempoLettura = 4000; await ricarica(A, 300);
    await aggiungi(A, 1); const aperto = await A.evaluate((c) => { if (c) { state.cambi = [{ id: cambioIdNuovo([]), nome: "Cambio", esce: [], entra: [], sposta: [] }]; save(); cambioEditorApri(0, false); } else custEditorApri({ x: 300, y: 300, w: 120, d: 80 }, { includi: true }); return !!window.__custEditor; }, cambio); await dorme(5000); srv.tempoLettura = 60;
    await A.evaluate(() => custRipristina()); await dorme(300); const c1 = await info(A); await A.evaluate(() => { while (undoStack.length) undo(); }); await dorme(300); const c2 = await info(A); await A.evaluate(() => { addItem("wedge", { x: 500, y: 500 }); save(); }); await salvaOra(A); await dorme(1500);
    ok(aperto && c1.img && c2.img && db.riga().venue_image && db.riga().venue_image.length >= online.length - 40, (cambio ? "cambio di palco" : "«Crea elemento»") + " aperto mentre arriva" + (vecchio ? ", documento senza il segno" : "") + ": alla chiusura la planimetria c'è, Annulla la tiene, online resta (" + JSON.stringify([aperto, c1.img, c2.img, (db.riga().venue_image || "").length]) + ")"); await ctx.close(); }
  { /* due scene: l'immagine arriva mentre si è sull'altra, e si torna indietro */
    const db = conPianta(2300000), r = db.riga(), due = JSON.parse(r.venue_image); due.images.v2 = { ...JSON.parse(pianta(2300300)).images.v1, name: "seconda" }; r.venue_image = JSON.stringify(due); r.data.variants.push({ id: "v2", name: "Versione 2", state: { ...JSON.parse(JSON.stringify(r.data.variants[0].state)), venue: { name: "seconda" } } });
    const srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A"), online = await A.evaluate(() => venueImageBundleSig()); srv.tempoLettura = 4000; await ricarica(A, 300); const manca = (await info(A)).manca;
    await aggiungi(A, 1); await A.evaluate(() => switchVariant("v2")); await aggiungi(A, 1); await dorme(5000); srv.tempoLettura = 60; const qui = () => A.evaluate(() => [state.venue.name, venueImgCache[activeVar] && venueImgCache[activeVar].name, lastSnap.venueSig === (venueImgCache[activeVar] || {})._sig]);
    await A.evaluate(() => undo()); const a = await qui(); await A.evaluate(() => switchVariant("v1")); await aggiungi(A, 1); await A.evaluate(() => undo()); const b = await qui(); await salvaOra(A); await dorme(1500);
    ok(manca && JSON.stringify([a, b]) === '[["seconda","seconda",true],["pianta","pianta",true]]' && await A.evaluate(() => venueImageBundleSig()) === online && JSON.stringify(Object.values(JSON.parse(db.riga().venue_image).images).map((x) => x.name)) === '["pianta","seconda"]', "due scene, arriva mentre si è sull'altra: ognuna la sua (" + JSON.stringify([a, b]) + ")"); await ctx.close(); }
  for (const byte of [20000, 4500000]) { /* punto di ripristino con planimetria */
    const db = conPianta(byte), srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A"), f0 = await A.evaluate(() => venueImageBundleSig()); await A.evaluate(() => saveVersion("prova", true, undefined, { soloCloud: true })); await aggiungi(A, 2); await salvaOra(A); await dorme(600);
    await A.evaluate(() => { restoreVersion(0); }); await dorme(1000); await A.evaluate(() => { const m = document.getElementById("confirmModal"); if (m && !m.hidden) document.getElementById("cfmOk").click(); }); await dorme(1500); const c1 = await info(A);
    await aggiungi(A, 1); await A.evaluate(() => { while (undoStack.length) undo(); }); await dorme(300); const c2 = await info(A); await A.evaluate(() => { addItem("wedge", { x: 500, y: 500 }); addItem("wedge", { x: 600, y: 500 }); save(); }); await salvaOra(A); await dorme(1200);
    ok(c1.n === 1 && c1.img && c2.img && await A.evaluate(() => venueImageBundleSig()) === f0 && db.nItems() === 3 && (db.riga().venue_image || "").length > byte, "ripristino di una versione (" + byte + " byte), una modifica, Annulla: la planimetria resta (" + JSON.stringify([c1.n, c1.img, c2.img, db.nItems(), (db.riga().venue_image || "").length]) + ")"); await ctx.close(); }
};

/* FALSI «Modificato altrove» alla ricarica (28/12/2026). Da un altro dispositivo cambia solo il resto della riga (titolo, lucchetto, link, Cestino e ritorno), non il documento.
   Ogni caso gira con la planimetria oltre quota (alla ricarica l'immagine non c'è ancora) e senza; `lavoro` = c'è una modifica non ancora online. */
async function altrove({ pianta: conPianta, lavoro, fuori, prima }) {
  const db = new Db(); const r = db.seed("Prova", 1); if (conPianta) r.venue_image = pianta(4500000);
  const srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A");
  await aggiungi(A, 1); await salvaOra(A); await dorme(400);   /* da qui il documento online è quello che scrive l'app */
  if (prima) await prima(A, db, srv);
  if (lavoro) { srv.staccata = true; await lavoro(A); await A.evaluate(() => { save(); }); await dorme(500); srv.staccata = false; }
  fuori(db); srv.azzera(); await ricarica(A, 3500);
  return { db, srv, ctx, A, i: await info(A), scritte: srv.scritture.length };
}
const unElemento = (p) => aggiungi(p, 1), peso = (db) => (db.riga().venue_image || "").length;
const casi = async (titolo, prova) => { for (const conPianta of [true, false]) { const nome = titolo + (conPianta ? " · con planimetria" : " · senza"); await prova(conPianta, nome); } };
scenari.altrovePulito = async () => {
  console.log("ALTROVE-PULITO: qui niente di fatto, online cambiati solo titolo o link → alla ricarica nessun «Modificato altrove», niente scritto");
  await casi("rinomina", async (pi, nome) => { const { db, srv, ctx, A, i, scritte } = await altrove({ pianta: pi, fuori: (d) => d.esterno({ title: "Dal telefono" }) }); const intatta = db.riga().venue_image;
    ok(!i.barra && i.titolo === "Dal telefono" && i.n === 2 && i.img === pi && scritte === 0, nome + ": " + JSON.stringify(i));
    for (const [cosa, c] of [["link", { share_token: "x" }], ["seconda rinomina", { title: "Terzo" }], ["lucchetto messo e tolto", { is_locked: false }]]) { db.esterno(c); srv.azzera(); await ricarica(A, 2500); const x = await info(A);
      ok(!x.barra && x.titolo === db.riga().title && x.n === 2 && x.img === pi && srv.scritture.length === 0 && await A.evaluate(() => !!window.__projLocked) === db.riga().is_locked, nome + ", poi " + cosa + ": " + JSON.stringify(x)); }
    await A.evaluate(() => { addItem("wedge", { x: 500, y: 500 }); save(); }); await dorme(300); await A.evaluate(() => undo()); await dorme(300); ok((await info(A)).titolo === "Terzo", nome + ": un Annulla non riporta il titolo vecchio");
    await aggiungi(A, 1); await salvaOra(A); await dorme(800); const f = await info(A); ok(!f.barra && db.nItems() === 3 && db.riga().title === "Terzo" && db.riga().venue_image === intatta, nome + ": e poi si salva (" + db.nItems() + " elementi, «" + db.riga().title + "»)"); await ctx.close(); });
};
scenari.altroveVero = async () => {
  console.log("ALTROVE-VERO: conflitto vero → la barra c'è e online non si tocca niente");
  const vero = async (nome, o, resta) => { const { db, ctx, i, scritte } = await altrove(o); await dorme(2500); ok(i.barra && scritte === 0 && resta(db), nome + ": barra " + i.barra + ", scritture " + scritte + " (" + i.chip + ")"); await ctx.close(); };
  const altro = (d) => d.contenutoEsterno((st) => st.items.push({ id: "x9", type: "cantante", x: 900, y: 300, rot: 0, label: "Altro" }));
  await casi("contenuto cambiato altrove", (pi, nome) => vero(nome, { pianta: pi, fuori: altro }, (d) => d.nItems() === 3));
  await casi("contenuto cambiato altrove e qui lavoro in sospeso", (pi, nome) => vero(nome, { pianta: pi, lavoro: unElemento, fuori: altro }, (d) => d.nItems() === 3 && JSON.stringify(d.riga().data).includes('"x9"')));
  await casi("titolo cambiato qui e altrove", (pi, nome) => vero(nome, { pianta: pi, lavoro: (p) => p.evaluate(() => { state.titolo = "Dal PC"; }), fuori: (d) => d.esterno({ title: "Dal telefono" }) }, (d) => d.riga().title === "Dal telefono"));
  await casi("rinomina e qui lavoro in sospeso", (pi, nome) => vero(nome, { pianta: pi, lavoro: unElemento, fuori: (d) => d.esterno({ title: "Dal telefono" }) }, (d) => d.nItems() === 2 && d.riga().title === "Dal telefono"));
  await casi("lucchetto acceso e qui lavoro in sospeso", (pi, nome) => vero(nome, { pianta: pi, lavoro: unElemento, fuori: (d) => d.esterno({ is_locked: true }) }, (d) => d.nItems() === 2));
  await casi("lucchetto acceso altrove, qui niente di fatto", (pi, nome) => vero(nome, { pianta: pi, fuori: (d) => d.esterno({ is_locked: true }) }, (d) => d.nItems() === 2));
  const altra = pianta(4500100).replace('"pianta"', '"altra"');
  await vero("planimetria sostituita altrove", { pianta: true, fuori: (d) => d.esterno({ venue_image: altra }) }, (d) => d.riga().venue_image === altra);
  await vero("planimetria sostituita altrove e qui lavoro in sospeso", { pianta: true, lavoro: unElemento, fuori: (d) => d.esterno({ venue_image: altra }) }, (d) => d.riga().venue_image === altra);
  await vero("planimetria tolta altrove", { pianta: true, fuori: (d) => { d.riga().venue_image = null; d.contenutoEsterno((st) => { st.venue = null; }); } }, (d) => d.riga().venue_image === null);
  await vero("immagine tolta online e qui lavoro in sospeso", { pianta: true, lavoro: unElemento, fuori: (d) => d.esterno({ venue_image: null }) }, (d) => d.riga().venue_image === null && d.nItems() === 2);
  await vero("planimetria aggiunta altrove", { pianta: false, fuori: (d) => d.esterno({ venue_image: altra }) }, (d) => d.riga().venue_image === altra);
};
/* i casi trovati dalla rilettura del 28/12: prima di togliere l'avviso, niente deve andare perso */
scenari.altroveAttenti = async () => {
  console.log("ALTROVE-ATTENTI: qualcosa è aperto o è stato fatto in questa pagina → resta la barra, il lavoro e il titolo degli altri non si perdono");
  const base = async (conPianta) => { const db = new Db(), r = db.seed("Prova", 1); if (conPianta) { r.venue_image = pianta(200000); r.data.variants[0].state.venue = { name: "pianta" }; } const srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A"); await aggiungi(A, 1); await salvaOra(A); await dorme(400); await ricarica(A, 2500); return { db, srv, ctx, A }; };
  for (const [cosa, c] of [["lucchetto", { is_locked: true }], ["rinomina", { title: "Dal telefono" }]]) {
    let { db, ctx, A } = await base(); await A.evaluate(() => { custEditorApri({ x: 300, y: 300, w: 120, d: 80 }, { includi: true }); }); db.esterno(c); await secondoPiano(A); await dorme(1500);
    ok((await info(A)).barra && db.nItems() === 2 && db.riga().title === (c.title || "Prova"), "«Crea elemento» aperto e " + cosa + ": resta la barra"); await ctx.close();
    ({ db, ctx, A } = await base()); await aggiungi(A, 1); await salvaOra(A); await dorme(500); db.esterno(c); await secondoPiano(A); await dorme(1500);
    ok((await info(A)).barra, "cronologia non vuota e " + cosa + ": resta la barra"); await ctx.close();
    ({ db, ctx, A } = await base()); await A.evaluate(() => { const i = document.createElement("input"); document.body.appendChild(i); i.focus(); }); db.esterno(c); await secondoPiano(A); await dorme(1500);
    ok((await info(A)).barra, "si sta scrivendo in un campo e " + cosa + ": resta la barra"); await ctx.close();
  }
  /* un gesto a metà quando arriva la risposta: col lucchetto resta la barra, con la rinomina si salva; in tutti e due i casi il lavoro c'è ancora dopo la ricarica */
  const gesti = {
    "trascinamento": async (A, srv, arriva) => { srv.tempoLettura = 700; const c = await A.evaluate(() => { const r = document.querySelector("#svg .item").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }); await arriva(); await A.mouse.move(c.x, c.y); await A.mouse.down(); await dorme(2200); await A.mouse.move(c.x + 60, c.y + 20, { steps: 6 }); await A.mouse.up(); await dorme(600); srv.tempoLettura = 60; },
    "planimetria in lettura": async (A, srv, arriva) => { await A.evaluate(async () => { const F = window.FileReader; window.FileReader = function () { const f = new F(), r = f.readAsDataURL.bind(f); f.readAsDataURL = (b) => setTimeout(() => r(b), 3000); return f; }; const c = document.createElement("canvas"); c.width = 400; c.height = 300; c.getContext("2d").fillRect(0, 0, 90, 90); const b = await new Promise((r) => c.toBlob(r, "image/png")); venueLoadFile(new File([b], "pianta.png", { type: "image/png" })); }); await arriva(); await dorme(4800); await A.evaluate(() => { try { venueCalibCancel(); } catch (e) {} }); },
    "calibrazione": async (A, srv, arriva) => { await A.evaluate(() => { venueCalibStart(); }); await arriva(); await dorme(1800); await A.evaluate(() => { venueCalibPts = [{ x: 100, y: 100 }, { x: 300, y: 100 }]; venueCalibShowPop(); document.getElementById("venueCalibDist").value = 9; venueCalibApply(); }); await dorme(600); } };
  const lavoro = (p) => p.evaluate(() => JSON.stringify([state.items.map((i) => [i.x, i.y]), state.venue && [state.venue.w, !!state.venue.calibration], !!venueImageBundleSig()]));
  for (const [gesto, fai] of Object.entries(gesti)) for (const [cosa, c] of [["lucchetto", { is_locked: true }], ["rinomina", { title: "Dal telefono" }]]) {
    const { db, srv, ctx, A } = await base(gesto === "calibrazione"); const prima = await lavoro(A); await fai(A, srv, async () => { db.esterno(c); await secondoPiano(A); }); const fatto = await lavoro(A);
    if (!c.is_locked) { await salvaOra(A); await dorme(800); } await ricarica(A, 3500); const dopo = await lavoro(A), i = await info(A);
    ok(fatto !== prima && dopo === fatto && i.barra === !!c.is_locked && i.titolo === (c.title || "Prova"), gesto + " a metà e " + cosa + ": il lavoro resta, barra " + i.barra + (dopo === fatto ? "" : " — PERSO " + fatto + " → " + dopo)); await ctx.close();
  }
  { const { db, srv, ctx, A } = await base(); db.esterno({ title: "Dal telefono" }); await ricarica(A, 2500); srv.staccata = true; await A.evaluate(() => { state.titolo = "Prova"; save(); }); await dorme(500); srv.staccata = false; db.esterno({ share_token: "x" }); await ricarica(A, 3500);
    const i = await info(A); ok(i.barra && i.titolo === "Prova" && db.riga().title === "Dal telefono", "titolo rimesso qui com'era, altrove un link: decide l'utente (" + JSON.stringify(i) + ")"); await ctx.close(); }
  { const { db, ctx, A } = await base(); db.esterno({ title: "Dal telefono" }); await ricarica(A, 2500); await A.evaluate(() => { state.titolo = "Prova"; addItem("wedge", { x: 500, y: 500 }); save(); }); db.esterno({ share_token: "x" }); await salvaOra(A); await dorme(1000);
    const i = await info(A); ok(i.barra && i.titolo === "Prova" && db.nItems() === 2, "come sopra senza ricaricare: il titolo scritto qui non si perde (" + JSON.stringify(i) + ")"); await ctx.close(); }
  { const db = new Db(), r = db.seed("Prova", 1); const due = JSON.parse(pianta(2300000)); due.images.v2 = { ...JSON.parse(pianta(2300100)).images.v1, name: "seconda" }; r.data.variants[0].state.venue = { name: "pianta" }; r.data.variants.push({ id: "v2", name: "Versione 2", state: { ...JSON.parse(JSON.stringify(r.data.variants[0].state)), venue: { name: "seconda" } } }); r.venue_image = JSON.stringify(due);
    const srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A"); await aggiungi(A, 1); await salvaOra(A); await dorme(500); const online = db.riga().venue_image; srv.guasto = () => TIMEOUT; await ricarica(A, 1000);
    ok((await info(A)).manca, "due scene con pianta: alla ricarica le immagini mancano"); await A.evaluate(() => { clearVenueImg(); state.venue = null; save(); }); await dorme(500); db.esterno({ share_token: "x" }); srv.guasto = null; await ricarica(A, 4000);
    ok((await info(A)).barra && db.riga().venue_image === online, "tolta la pianta di una scena prima che arrivasse l'altra: resta la barra, online le piante ci sono"); await ctx.close(); }
};

const scelti = process.argv.slice(2).filter((a) => scenari[a]); const lista = scelti.length ? scelti : Object.keys(scenari);
for (const s of lista) { try { await scenari[s](); } catch (e) { ok(false, s + " ECCEZIONE: " + String(e.message).split("\n")[0]); } }
await browser.close();
console.log("\n" + (ko ? "KO: " + ko + " su " + n : "tutto ok: " + n + " controlli"));
process.exit(ko ? 1 : 0);
