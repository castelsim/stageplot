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
    if (r.__drop) return route.abort("connectionreset").catch(() => {});   /* scritta, ma la risposta si perde */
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

/* PLANIMETRIE IN ARRIVO (29/12/2026): finché ne manca una, importarne o toglierne una non parte (prima cancellava online quelle delle altre scene). Una prova per strada. */
scenari.bloccoPiante = async () => {
  console.log("BLOCCO-PIANTE: due scene con le planimetrie ancora in arrivo; ogni strada che ne importa o toglie una aspetta, e online restano tutte");
  const nomi = (db) => { const v = db.riga().venue_image; return v ? Object.entries(JSON.parse(v).images).map(([k, x]) => k + ":" + x.name).sort().join() : ""; }, TUTTE = "v1:pianta,v2:seconda";
  const due = () => { const db = new Db(), r = db.seed("Prova", 1), v = r.data.variants, b = JSON.parse(pianta(2300000)); v.push({ id: "v2", name: "Versione 2", state: JSON.parse(JSON.stringify(v[0].state)) }); v[0].state.venue = { name: "pianta" }; v[1].state.venue = { name: "seconda" };
    b.images.v2 = { ...JSON.parse(pianta(2300300)).images.v1, name: "seconda" }; r.venue_image = JSON.stringify(b); return db; };
  const lente = (srv) => { srv.guasto = (v) => { srv.tempoLettura = /venue_image/.test(v.cols) ? 5000 : 60; return null; }; };   /* le immagini arrivano molto dopo i controlli leggeri, come succede davvero */
  const firma = (A) => A.evaluate(() => Object.keys(venueImgCache).sort().map((k) => k + ":" + venueImgCache[k].name).join());
  const png = (A) => A.evaluate(() => { const c = document.createElement("canvas"); c.width = 60; c.height = 40; c.getContext("2d").fillRect(5, 5, 20, 20); return c.toDataURL("image/png").split(",")[1]; });
  const pulsante = (id) => async (A) => { const b = Buffer.from(await png(A), "base64"), fc = A.waitForEvent("filechooser", { timeout: 1500 }).catch(() => null); await A.evaluate((id) => document.getElementById(id).click(), id); const c = await fc; if (c) await c.setFiles({ name: "nuova.png", mimeType: "image/png", buffer: b }); };
  const trascina = (tipo, nome) => async (A) => { const b = tipo === "application/pdf" ? Buffer.from("%PDF-1.4 prova").toString("base64") : await png(A); await A.evaluate(([b, tipo, nome]) => { const d = new DataTransfer(); d.items.add(new File([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], nome, { type: tipo })); document.querySelector("main").dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: d })); }, [b, tipo, nome]); };
  const togliPannello = async (A) => { await A.evaluate(() => document.getElementById("venueBtnDel").click()); await dorme(300); await A.evaluate(() => { const m = document.getElementById("confirmModal"); if (m && !m.hidden) document.getElementById("cfmOk").click(); }); };
  const togliLivelli = (A) => A.evaluate(() => layerRegistry().find((l) => l.id === "venue").remove());
  const scenaImportata = async (A) => { const b = await png(A); await A.evaluate((b) => { const st = JSON.parse(JSON.stringify(state)); st.venue = { name: "nuova", _dataUrl: "data:image/png;base64," + b, _imgW: 60, _imgH: 40 }; importaEsegui(prepareDoc({ variants: [{ id: "a", name: "Altra", state: st }], active: "a" }), "altra.json", { dove: "versione", gruppoChiave: varianteGruppoAttivo().chiave }); }, b); };
  const avviso = (A) => A.evaluate(() => { const t = document.getElementById("cloudToast"); return !!t && t.textContent.indexOf(uiT("venue.inArrivo")) >= 0; });
  const STRADE = [["importa, dal pulsante", pulsante("venueBtnImport"), "nuova.png"], ["sostituisci, dal pulsante", pulsante("venueBtnReload"), "nuova.png"], ["trascina un'immagine", trascina("image/png", "nuova.png"), "nuova.png"], ["trascina un PDF", trascina("application/pdf", "nuova.pdf")], ["togli, dal pannello", togliPannello, ""], ["togli, dai Livelli", togliLivelli, ""], ["importa una scena con la sua planimetria", scenaImportata]];
  for (const [nome, fai, dopo] of STRADE) { const db = due(), srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A"); lente(srv); await ricarica(A, 300); const manca = (await info(A)).manca; await fai(A); await dorme(500); const detto = await avviso(A); await aggiungi(A, 1); await salvaOra(A); await dorme(5500); srv.guasto = null; srv.tempoLettura = 60; await salvaOra(A); await dorme(1000);
    const i = await info(A), qui = await firma(A), scene = await A.evaluate(() => VARIANTS.length); ok(manca && detto && nomi(db) === TUTTE && qui === TUTTE && scene === 2 && db.nItems() === i.n && !i.barra && !i.manca, nome + ": avviso " + detto + ", online «" + nomi(db) + "», in pagina «" + qui + "», elementi " + db.nItems() + " di " + i.n);
    if (dopo !== undefined) { await A.evaluate(() => { const t = document.getElementById("cloudToast"); if (t) t.textContent = ""; }); await fai(A); await dorme(800); await salvaOra(A); await dorme(1000); const att = (dopo ? "v1:" + dopo + "," : "") + "v2:seconda"; ok(!(await avviso(A)) && nomi(db) === att, "  arrivate tutte, la stessa strada funziona: online «" + nomi(db) + "»"); }
    await ctx.close(); }
  { /* sessione scaduta: non sta arrivando niente finché non si accede, e l'avviso lo dice */
    const db = due(), srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A"), testo = () => A.evaluate(() => { const t = document.getElementById("cloudToast"); return !!t && t.textContent.indexOf(uiT("venue.inArrivoAccedi")) >= 0; }); await A.evaluate((k) => localStorage.removeItem(k), CHIAVE); await A.goto("https://stageplot.it/app/", { waitUntil: "load" }); await dorme(3000);
    await pulsante("venueBtnImport")(A); await dorme(500); const detto = await testo(); await A.evaluate(([k, s]) => localStorage.setItem(k, s), [CHIAVE, JSON.stringify(sessione(USER))]); await ricarica(A, 3500); await salvaOra(A); await dorme(800); ok(detto && nomi(db) === TUTTE && await firma(A) === TUTTE, "sessione scaduta: l'avviso dice di accedere (" + detto + "), dopo l'accesso online e in pagina «" + await firma(A) + "»"); await ctx.close(); }
  { /* strade che non toccano la planimetria: non si fermano e non perdono niente */
    const db = due(), srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A"); lente(srv); await ricarica(A, 300); await aggiungi(A, 2); await A.evaluate(() => { undo(); redo(); switchVariant("v2"); }); await aggiungi(A, 1); await A.evaluate(() => { undo(); redo(); switchVariant("v1"); }); const fermo = await avviso(A); await dorme(6500); srv.guasto = null; srv.tempoLettura = 60; await salvaOra(A); await dorme(1000);
    ok(!fermo && nomi(db) === TUTTE && await firma(A) === TUTTE && db.nItems() === (await info(A)).n, "elementi, Annulla, Ripeti e cambio scena: nessun avviso, online «" + nomi(db) + "»"); await ctx.close(); }
};

/* SCENA ELIMINATA IN ATTESA (29/12/2026): la sua immagine è ancora online e serve al punto «Prima di eliminare…»: anche lei tiene ferme importa e togli finché non arriva */
scenari.eliminataAttesa = async () => {
  console.log("ELIMINATA-IN-ATTESA: elimino la scena con la planimetria mentre arriva, poi ne importo una nell'altra: quella eliminata resta online e il punto la riporta");
  const nomi = (db) => { const v = db.riga().venue_image; return v ? Object.entries(JSON.parse(v).images).map(([k, x]) => k + ":" + x.name).sort().join() : ""; }, qui = (A) => A.evaluate(() => { syncActiveVariant(); return VARIANTS.map((v) => v.id + ":" + (v.state.venue && venueImgCache[v.id] ? venueImgCache[v.id].name : "-")).sort().join(); });
  const importa = async (A) => { const b = await A.evaluate(() => { const c = document.createElement("canvas"); c.width = 60; c.height = 40; c.getContext("2d").fillRect(5, 5, 20, 20); return c.toDataURL("image/png").split(",")[1]; }), fc = A.waitForEvent("filechooser", { timeout: 1500 }).catch(() => null); await A.evaluate(() => document.getElementById("venueBtnImport").click()); const c = await fc; if (c) await c.setFiles({ name: "nuova.png", mimeType: "image/png", buffer: Buffer.from(b, "base64") }); await dorme(600); };
  for (const [caso, attiva, prima] of [["v2 eliminata", "v1", null], ["v2 eliminata mentre è aperta", "v2", null], ["v2 eliminata, poi ricaricato", "v1", (A) => ricarica(A, 300)]]) {
    const db = new Db(), r = db.seed("Prova", 1), v = r.data.variants, b = JSON.parse(pianta(4600000)); v.push({ id: "v2", name: "Versione 2", state: JSON.parse(JSON.stringify(v[0].state)) }); v[1].state.venue = { name: "seconda" }; r.data.active = attiva; r.venue_image = JSON.stringify({ _venueDoc: 1, active: "v2", images: { v2: { ...b.images.v1, name: "seconda" } } });
    const srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A"); srv.guasto = (x) => { srv.tempoLettura = /venue_image/.test(x.cols) ? 6000 : 60; return null; }; await ricarica(A, 300);
    const manca = (await info(A)).manca, via = await A.evaluate(() => deleteVariant("v2")); await dorme(300); if (prima) await prima(A); await importa(A); const detto = await A.evaluate(() => { const t = document.getElementById("cloudToast"); return !!t && t.textContent.indexOf(uiT("venue.inArrivo")) >= 0; });
    await aggiungi(A, 1); await dorme(8000); srv.guasto = null; srv.tempoLettura = 60; await salvaOra(A); await dorme(1000); const i = await info(A), o1 = nomi(db);
    ok(manca && via && detto && o1 === "v2:seconda" && !i.barra && !i.manca && db.nItems() === i.n && db.riga().data.variants.length === 1, caso + ": avviso " + detto + ", online «" + o1 + "», stato «" + i.chip + "»");
    await A.evaluate(() => { const t = document.getElementById("cloudToast"); if (t) t.textContent = ""; }); if (o1 === "v2:seconda") { await importa(A); await salvaOra(A); await dorme(1000); } const o2 = nomi(db); ok(o2 === "v1:nuova.png,v2:seconda", "  arrivata, l'importazione funziona e quella eliminata resta: online «" + o2 + "»");
    await A.evaluate(() => { restoreVersion(loadVersions().findIndex((x) => /^Prima di eliminare/.test(x.name))); }); await dorme(900); await A.evaluate(() => { const m = document.getElementById("confirmModal"); if (m && !m.hidden) document.getElementById("cfmOk").click(); }); await dorme(1200); await salvaOra(A); await dorme(1000); const q = await qui(A); await ricarica(A, 3500); ok(/v2:seconda/.test(q) && /v2:seconda/.test(nomi(db)) && await qui(A) === q, "  ripristinato «Prima di eliminare»: in pagina «" + q + "», online «" + nomi(db) + "»"); await ctx.close(); }
};

/* PUNTO COMPLETO RIPRISTINATO IN ATTESA (29/12/2026): le sue planimetrie prendevano il posto di quelle online non ancora arrivate, che si perdevano al primo salvataggio */
scenari.completoAttesa = async () => {
  console.log("PUNTO-COMPLETO-IN-ATTESA: finché le planimetrie online non sono arrivate un punto che ne porta aspetta, resta nell'elenco e dopo funziona");
  const nomi = (db) => { const v = db.riga().venue_image; return v ? Object.entries(JSON.parse(v).images).map(([k, x]) => k + ":" + x.name).sort().join() : ""; }, qui = (A) => A.evaluate(() => { syncActiveVariant(); return VARIANTS.map((v) => v.id + ":" + (v.state.venue && venueImgCache[v.id] ? venueImgCache[v.id].name : "-")).sort().join(); });
  const ripristina = async (A) => { await A.evaluate(() => { const t = document.getElementById("cloudToast"); if (t) t.textContent = ""; restoreVersion(loadVersions().findIndex((x) => x.name === "Vecchio")); }); await A.waitForFunction(() => { const m = document.getElementById("confirmModal"), t = document.getElementById("cloudToast"); return (m && !m.hidden) || (t && t.textContent.trim()); }, null, { timeout: 30000 }).catch(() => {}); /* senza rete il controllo della versione online ci mette di più */ await dorme(300); const c = await A.evaluate(() => { const m = document.getElementById("confirmModal"); if (!m || m.hidden) return null; const x = m.textContent.replace(/\s+/g, " ").trim(); document.getElementById("cfmOk").click(); return x; }); await dorme(1000); return { chiesto: c, detto: await A.evaluate(() => { const t = document.getElementById("cloudToast"); return t ? t.textContent.trim() : ""; }), elenco: await A.evaluate(() => loadVersions().some((x) => x.name === "Vecchio")) }; };
  for (const stato of ["collegato", "sessione scaduta", "senza rete", "senza rete e accesso scaduto"]) for (const caso of ["completo", "senza planimetrie"]) {
    const db = new Db(), r = db.seed("Prova", 1); r.data.variants[0].state.venue = { name: "pianta", x: 0, y: 0, w: 100, h: 80 }; r.venue_image = pianta(4600000);
    const srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A");
    await A.evaluate(([caso, img]) => { const d = JSON.parse(docToJSON()), row = { name: "Vecchio", date: Date.now() - 1000, cloudId: window.__cloud.currentId(), rev: window.__cloud.currentRev() }; d.variants[0].state.items.push({ ...d.variants[0].state.items[0], id: "vecchio" }); if (caso === "completo") { const b = { _venueDoc: 1, active: "v1", images: { v1: { ...img, name: "vecchia" } } }; d.variants[0].state.venue.name = "vecchia"; row.venueSig = venueImageBundleSig(b); row.venueKey = venueStorageKey(row.venueSig); localStorage.setItem(row.venueKey, JSON.stringify(b)); } else delete d.variants[0].state.venue; row.data = JSON.stringify(d); localStorage.setItem(VER_KEY, JSON.stringify([row])); }, [caso, JSON.parse(pianta(50)).images.v1]);
    if (stato === "collegato") { srv.guasto = (x) => { srv.tempoLettura = /venue_image/.test(x.cols) ? 7000 : 60; return null; }; await ricarica(A, 300); } else { if (stato === "sessione scaduta") await A.evaluate((k) => localStorage.removeItem(k), CHIAVE); else srv.staccata = true; if (stato === "senza rete e accesso scaduto") await A.evaluate(([k, s]) => localStorage.setItem(k, s), [CHIAVE, JSON.stringify({ ...sessione(USER), expires_at: Math.floor(Date.now() / 1000) - 3600, expires_in: -3600 })]);   /* l'unico modo in cui l'app lascia lavorare senza accesso su un progetto dell'account: niente finestra «Sessione scaduta» */ await A.goto("https://stageplot.it/app/", { waitUntil: "load" }); await dorme(3000); }
    const coperto = await A.evaluate(() => window.__invitoAccesso || ""), manca = (await info(A)).manca, prima = await A.evaluate(() => docToJSON()), e = await ripristina(A), uguale = await A.evaluate((x) => docToJSON() === x, prima);
    if (stato === "collegato") { await dorme(8000); srv.guasto = null; srv.tempoLettura = 60; } else { srv.staccata = false; await A.evaluate(([k, s]) => localStorage.setItem(k, s), [CHIAVE, JSON.stringify(sessione(USER))]); await ricarica(A, 4000); }
    await salvaOra(A); await dorme(1000); const o = nomi(db), i = await info(A), testi = await A.evaluate(() => [uiT("ripristino.pianteInArrivo"), uiT("ripristino.pianteInArrivoAccedi")]), giusti = stato === "sessione scaduta" ? [testi[1]] : stato === "senza rete e accesso scaduto" ? testi : [testi[0]];   /* accesso scaduto e niente rete: finché la libreria prova a rinnovarlo è «forse manca la rete», poi «accedi» */
    ok(manca && coperto === (stato === "sessione scaduta" ? "scaduta" : "") && /v1:pianta/.test(o) && !i.manca && !i.barra && (caso !== "completo" ? e.chiesto !== null && (/scadut/.test(stato) ? !uguale : uguale && /Cambio progetto sospeso/.test(e.detto)) : (uguale && e.chiesto === null && giusti.some((t) => e.detto.includes(t)) && e.elenco)), stato + ", punto " + caso + ": detto «" + e.detto + "», finestra «" + e.chiesto + "», poi online «" + o + "»");
    if (caso === "completo" && /v1:pianta/.test(o)) { const d = await ripristina(A); await salvaOra(A); await dorme(1200); const q = await qui(A), n = db.nItems(); ok(d.chiesto !== null && q === "v1:vecchia" && nomi(db) === q && n === 2, "  arrivate, il punto si ripristina: online «" + nomi(db) + "», elementi " + n); }
    await ctx.close(); }
};

/* ATTESA VISIBILE (29/12/2026): finché le planimetrie non sono arrivate una riga dice perché online non si salva, e «Nuovo» lascia il lavoro in un punto riletto */
scenari.attesaVisibile = async () => {
  console.log("ATTESA-VISIBILE: la riga, «Riprova», la scheda chiusa e riaperta, il browser pieno, «Nuovo» e il ritorno dal punto di ripristino");
  const nomi = (db) => { const v = db.riga().venue_image; return v ? Object.entries(JSON.parse(v).images).map(([k, x]) => k + ":" + x.name).sort().join() : ""; };
  const riga = (A) => A.evaluate(() => { const e = document.getElementById("attesaRiga"); if (!e) return null; const r = e.getBoundingClientRect(), t = document.querySelector("header").getBoundingClientRect(); return { testo: e.querySelector(".ar-t").textContent.trim(), bottone: e.querySelector("button").textContent, sotto: r.top >= t.bottom - 1, dentro: r.left >= 0 && r.right <= innerWidth }; });
  const testi = (A) => A.evaluate(() => ({ piante: uiT("attesa.piante") + " " + uiT("attesa.soloQui"), rete: uiT("attesa.rete") + " " + uiT("attesa.soloQui"), piena: uiT("attesa.piena") + " " + uiT("attesa.pienaCosa") }));
  const finestra = (A, si) => A.evaluate((si) => { const m = document.getElementById("confirmModal"); if (!m || m.hidden) return null; const x = m.textContent.replace(/\s+/g, " ").trim(); if (si !== undefined) document.getElementById(si ? "cfmOk" : "cfmCancel").click(); return x; }, si);
  const riempi = (A) => A.evaluate(() => { let k = 0; for (let n = 1 << 20; n >= 1; n >>= 1) for (;;) { try { localStorage.setItem("zz_" + k, "x".repeat(n)); k++; } catch (e) { break; } } }), svuota = (A) => A.evaluate(() => Object.keys(localStorage).filter((k) => /^zz_/.test(k)).forEach((k) => localStorage.removeItem(k)));
  const avviso = (A) => A.evaluate(() => { const t = document.getElementById("cloudToast"); return t && !t.hidden ? t.textContent : ""; }), rete = (A, c) => A.evaluate((c) => { Object.defineProperty(navigator, "onLine", { configurable: true, get: () => c }); window.dispatchEvent(new Event(c ? "online" : "offline")); }, c);
  /* `lento`: la lettura intera fallisce sempre; il documento locale resta senza le planimetrie */
  const apri = async (k = 1) => { const db = new Db(), r = db.seed("Prova", 1); r.data.variants[0].state.venue = { name: "pianta", x: 0, y: 0, w: 100, h: 80 }; r.venue_image = pianta(4600000); const srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A"); srv.guasto = (x) => (/venue_image/.test(x.cols) ? TIMEOUT : null); await ricarica(A, 300); if (k) await aggiungi(A, k); return { db, srv, ctx, A, T: await testi(A) }; };
  { const { db, srv, ctx, A, T } = await apri(); await dorme(1500); const presto = await riga(A); await dorme(8500); const r = await riga(A), i = await info(A);
    ok(presto === null && r && r.testo === T.piante && r.sotto && r.dentro && !/salvat[oa] online|salvataggio…/i.test(i.chip), "attesa lunga: prima niente riga, poi «" + (r && r.testo) + "», stato «" + i.chip + "»"); ok(db.nItems() === 1, "  intanto online non cambia niente");
    for (const [w, h] of [[1440, 800], [1280, 720], [1024, 768], [390, 844], [320, 568]]) { await A.setViewportSize({ width: w, height: h }); await dorme(300); await A.evaluate(() => { clearSelection(); render(); fit(); }); await dorme(300);
      const sopra = await A.evaluate(() => { const r = document.getElementById("attesaRiga")?.getBoundingClientRect(); if (!r) return ["la riga manca"]; return [...document.querySelectorAll("#svg text"), ...document.querySelectorAll("main button")].filter((x) => !x.closest("#attesaRiga")).filter((x) => { const b = x.getBoundingClientRect(); return b.width && b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top; }).map((x) => x.id || x.textContent.trim()); });
      ok(sopra.length === 0, "  " + w + "×" + h + ": la riga non copre scritte né comandi (" + sopra + ")"); } await A.setViewportSize({ width: 1440, height: 800 }); await dorme(300);
    srv.guasto = null; srv.azzera(); await A.click("#attesaRiga button").catch(() => {}); await dorme(200); const b = await riga(A); await dorme(6000); const j = await info(A); ok((!b || b.bottone === "Riprovo…") && (await riga(A)) === null && !j.manca && j.img && db.nItems() === 2 && nomi(db) === "v1:pianta" && srv.intere(PID).length === 1, "  Riprova: planimetrie arrivate, riga sparita, online " + db.nItems() + " elementi e «" + nomi(db) + "», letture intere " + srv.intere(PID).length); await ctx.close(); }
  { const { db, srv, ctx, A, T } = await apri(); srv.staccata = true; await rete(A, false); await dorme(200); const r = await riga(A); ok(r && r.testo === T.rete, "senza rete: subito «" + (r && r.testo) + "»"); srv.staccata = false; srv.guasto = null; await rete(A, true); await dorme(7000); ok((await riga(A)) === null && db.nItems() === 2 && nomi(db) === "v1:pianta", "  tornata la rete parte da solo: online " + db.nItems() + " elementi e «" + nomi(db) + "»"); await ctx.close(); }
  { const { db, srv, ctx, A } = await apri(2); await dorme(500); await A.close(); srv.guasto = null; const B = await scheda(ctx, "B", "https://stageplot.it/app/", 5000), i = await info(B); ok(i.n === 3 && i.img && !i.manca && !i.barra && db.nItems() === 3 && nomi(db) === "v1:pianta" && (await riga(B)) === null, "scheda chiusa in attesa e riaperta: in pagina " + i.n + " elementi, online " + db.nItems() + " e «" + nomi(db) + "»"); await ctx.close(); }
  { const { db, srv, ctx, A, T } = await apri(); await riempi(A); await aggiungi(A, 6); await dorme(900); const r = await riga(A); ok(r && r.testo === T.piena, "browser pieno: subito «" + (r && r.testo) + "»");
    await A.evaluate(() => proxyClick("bNew")); await dorme(500); const f = await finestra(A, true); await dorme(900); const i = await info(A), a = await avviso(A); ok(f && i.id === PID && i.n === 8 && a.includes(await A.evaluate(() => uiT("nuovo.attesaPiena"))), "  «Nuovo» non va avanti e lo dice: «" + a + "», elementi " + i.n);
    await svuota(A); await A.click("#attesaRiga button").catch(() => {}); await dorme(300); const q = await riga(A), qui = await A.evaluate(() => { const d = JSON.parse(localStorage.getItem(LS_KEY)); return (d.variants ? d.variants[0].state : d).items.length; }); ok(qui === 8 && (!q || q.testo !== T.piena), "  fatto spazio, Riprova salva qui: " + qui + " elementi, riga «" + (q && q.testo) + "»");
    srv.guasto = null; await dorme(300); await A.evaluate(() => window.__cloud.riprovaPiante && window.__cloud.riprovaPiante()); await dorme(6000); ok(db.nItems() === 8 && nomi(db) === "v1:pianta", "  arrivate: online " + db.nItems() + " elementi e «" + nomi(db) + "»"); await ctx.close(); }
  for (const via of ["Nuovo", "modello"]) for (const poi of ["dall'avviso", "ricaricato"]) {
    const { db, srv, ctx, A } = await apri(2); await dorme(400); const fai = () => A.evaluate((v) => { if (v === "Nuovo") proxyClick("bNew"); else startFromTemplate("band", { skipConfirm: true }); }, via);
    await fai(); await dorme(500); const f = await finestra(A, false); await dorme(500); const fermo = await info(A); await fai(); await dorme(500); await finestra(A, true); await dorme(1200); const i = await info(A), p = await A.evaluate(() => loadVersions().filter((v) => v.soloQui).map((v) => JSON.parse(v.data).variants?.[0].state.items.length ?? JSON.parse(v.data).items.length));
    ok(f && f.includes(await A.evaluate(() => uiT("nuovo.attesa", { titolo: "Prova" }))) && fermo.n === 3 && fermo.id === PID && i.id !== PID && i.n !== 3 && p.join() === "3" && (await riga(A)) === null && db.nItems() === 1, via + ": finestra «" + f + "»; il no resta qui, il sì va avanti (" + i.n + " elementi, " + (i.id === null ? "non ancora online" : i.id === PID ? "ANCORA IL VECCHIO" : "già online come progetto suo") + "), punto con " + p + " elementi, riga " + JSON.stringify(await riga(A)) + ", online il vecchio ha " + db.nItems() + " elementi");
    if (poi === "ricaricato") await ricarica(A, 3000);
    await A.evaluate(() => { const m = document.querySelector(".modal:not([hidden]) .x, #stageSizeModal:not([hidden]) button"); if (m) m.click(); const v = loadVersions().find((x) => x.soloQui); if (v) riapriPuntoPrima(chiavePunto(v)); }); for (let k = 0; k < 4; k++) { await dorme(700); await finestra(A, true); }
    const g = await info(A); ok(g.id === PID && g.n === 3 && g.manca && !g.barra && db.nItems() === 1, "  ripreso " + poi + " mentre il server continua a non rispondere: in pagina " + g.n + " elementi, stato «" + g.chip + "»"); srv.guasto = null; await A.evaluate(() => window.__cloud.riprovaPiante && window.__cloud.riprovaPiante()); await dorme(5000); await salvaOra(A); await dorme(1200);
    const j = await info(A), segno = await A.evaluate(() => loadVersions().some((v) => v.soloQui)); ok(j.id === PID && j.n === 3 && j.img && !j.barra && db.nItems() === 3 && nomi(db) === "v1:pianta" && !segno, "  ripreso " + poi + ": in pagina " + j.n + " elementi con la planimetria, online " + db.nItems() + " e «" + nomi(db) + "», segno «solo qui» " + (segno ? "RIMASTO" : "tolto")); await ctx.close(); }
};

/* I casi trovati dalla rilettura (29/12/2026): progetto solo aperto, senza rete, accesso finito, «Inizia senza account», spazio tornato */
scenari.attesaCasi = async () => {
  console.log("ATTESA-CASI: niente «Salvato online» in attesa, il punto si riapre senza rete, «Inizia senza account» chiede, il motivo è quello vero");
  const nomi = (db) => { const v = db.riga().venue_image; return v ? Object.entries(JSON.parse(v).images).map(([k, x]) => k + ":" + x.name).sort().join() : ""; };
  const riga = (A) => A.evaluate(() => { const e = document.getElementById("attesaRiga"); return e ? e.querySelector(".ar-t").textContent.trim() : null; }), finestra = (A, si) => A.evaluate((si) => { const m = document.getElementById("confirmModal"); if (!m || m.hidden) return null; const x = m.textContent.replace(/\s+/g, " ").trim(); if (si !== undefined) document.getElementById(si ? "cfmOk" : "cfmCancel").click(); return x; }, si);
  const avviso = (A) => A.evaluate(() => { const t = document.getElementById("cloudToast"); return t && !t.hidden ? t.textContent : ""; }), punti = (A) => A.evaluate(() => loadVersions().filter((v) => v.soloQui).map((v) => { const d = JSON.parse(v.data); return (d.variants ? d.variants[0].state : d).items.length; }));
  const apri = async (scene = 1) => { const db = new Db(), r = db.seed("Prova", 1), v = r.data.variants; v[0].state.venue = { name: "pianta", x: 0, y: 0, w: 100, h: 80 }; r.venue_image = pianta(4600000); if (scene === 2) { v.push({ id: "v2", name: "Versione 2", state: JSON.parse(JSON.stringify(v[0].state)) }); v[1].state.venue.name = "seconda"; const b = JSON.parse(pianta(2300000)); b.images.v2 = { ...JSON.parse(pianta(2300300)).images.v1, name: "seconda" }; r.venue_image = JSON.stringify(b); } const srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A"); return { db, srv, ctx, A }; };
  const guasta = (srv) => { srv.guasto = (x) => (/venue_image/.test(x.cols) ? TIMEOUT : null); }, nuovo = async (A) => { await A.evaluate(() => proxyClick("bNew")); await dorme(500); const f = await finestra(A, true); await dorme(1000); return f; };
  const riapri = async (A) => { await A.evaluate(() => { const v = loadVersions().find((x) => x.soloQui && x.cloudId); if (v) riapriPuntoPrima(chiavePunto(v)); }); const f = []; for (let k = 0; k < 4; k++) { await dorme(700); const x = await finestra(A, true); if (x) f.push(x); } return f; };
  { const { db, srv, ctx, A } = await apri(); srv.tempoLettura = 12000; await ricarica(A, 100); const detti = new Set(); let r = null; for (let k = 0; k < 20; k++) { detti.add((await info(A)).chip); await dorme(500); } r = await riga(A); srv.tempoLettura = 60; await dorme(5000); const i = await info(A);
    ok(![...detti].some((x) => /salvat[oa] online|salvataggio/i.test(x)) && r === await A.evaluate(() => uiT("attesa.piante")), "solo aperto, lettura di 12 s: pastiglia «" + [...detti].join("» «") + "», riga «" + r + "»"); ok(/online/i.test(i.chip) && i.img && (await riga(A)) === null && db.nItems() === 1, "  arrivate: «" + i.chip + "»"); await ctx.close(); }
  for (const scene of [1, 2]) for (const poi of ["Nuovo", "modello"]) { const { db, srv, ctx, A } = await apri(scene); guasta(srv); await ricarica(A, 300); await aggiungi(A, 2); await dorme(300); srv.staccata = true; await A.evaluate(() => { Object.defineProperty(navigator, "onLine", { configurable: true, get: () => !!window.__rete }); window.dispatchEvent(new Event("offline")); });
    if (poi === "Nuovo") await nuovo(A); else { await A.evaluate(() => startFromTemplate("band", { skipConfirm: true })); await dorme(500); await finestra(A, true); await dorme(1000); await aggiungi(A, 1); await dorme(300); } const f = await riapri(A), i = await info(A), p = await punti(A), n = await A.evaluate(() => VARIANTS.length);
    ok(i.id === PID && i.n === 3 && i.manca && n === scene && db.nItems() === 1 && p.join() === (poi === "Nuovo" ? "" : "13"), "senza rete, da «" + poi + "», " + scene + " scene: riaperto con " + i.n + " elementi, finestre " + JSON.stringify(f) + ", lavoro messo da parte " + JSON.stringify(p) + ", avviso «" + await avviso(A) + "»");
    srv.staccata = false; srv.guasto = null; await A.evaluate(() => { window.__rete = true; window.dispatchEvent(new Event("online")); }); await dorme(8000); await salvaOra(A); await dorme(1000); const j = await info(A); ok(j.id === PID && j.n === 3 && !j.manca && !j.barra && db.nItems() === 3 && nomi(db) === (scene === 2 ? "v1:pianta,v2:seconda" : "v1:pianta") && db.rows.filter((x) => !x.deleted_at && x.title === "Prova").length === 1, "  tornata la rete: online " + db.nItems() + " elementi e «" + nomi(db) + "», nessun doppione (" + db.rows.length + " progetti)"); await ctx.close(); }
  /* il progetto messo da parte per riaprire l'altro è online e NON aspettava planimetrie: torna con le sue, nessun falso conflitto */
  for (const caso of ["senza planimetria", "planimetria cambiata", "planimetria tolta"]) { const { db, srv, ctx, A } = await apri(); guasta(srv); await ricarica(A, 300); await aggiungi(A, 2); await dorme(300); await nuovo(A);
    const metti = (nome, w) => A.evaluate(([nome, w]) => { const c = document.createElement("canvas"); c.width = w; c.height = 40; c.getContext("2d").fillRect(5, 5, w / 2, 20); state.venue = normalizeVenue({ name: nome, _dataUrl: c.toDataURL("image/png"), _imgW: w, _imgH: 40, w: w }); cacheVenueImg(state.venue, activeVar); save(); }, [nome, w]);
    await A.evaluate(() => { state.titolo = "Secondo"; save(); }); await aggiungi(A, 1); if (caso !== "senza planimetria") await metti("vecchia", 300); await salvaOra(A); await dorme(800); const N = (await info(A)).id, riN = () => db.rows.find((x) => x.id === N), pN = () => { const v = riN().venue_image; return v ? Object.values(JSON.parse(v).images).map((x) => x.name + ":" + x._imgW).join() : ""; }, prima = pN();
    srv.staccata = true; await A.evaluate(() => { Object.defineProperty(navigator, "onLine", { configurable: true, get: () => !!window.__rete }); window.dispatchEvent(new Event("offline")); }); if (caso === "planimetria cambiata") await metti("nuova", 777); else if (caso === "planimetria tolta") await A.evaluate(() => { clearVenueImg(); state.venue = null; save(); }); await aggiungi(A, 2); await dorme(300);
    await riapri(A); const p = await info(A); await A.evaluate((N) => { const v = loadVersions().find((x) => x.soloQui && x.cloudId === N); if (v) riapriPuntoPrima(chiavePunto(v)); }, N); for (let k = 0; k < 4; k++) { await dorme(700); await finestra(A, true); } const q = await info(A);
    srv.staccata = false; srv.guasto = null; await A.evaluate(() => { window.__rete = true; window.dispatchEvent(new Event("online")); }); await dorme(6000); await salvaOra(A); await dorme(1000); const j = await info(A), atteso = caso === "planimetria cambiata" ? "nuova:777" : "";
    ok(N && p.id === PID && p.n === 3 && q.id === N && q.n === 3 && !j.barra && !j.manca && pN() === atteso && riN().data.variants[0].state.items.length === 3 && ((riN().data.variants[0].state.venue || {}).name || "") === atteso.split(":")[0], "secondo progetto, " + caso + ": online da «" + prima + "» a «" + pN() + "» con " + riN().data.variants[0].state.items.length + " elementi, barra " + j.barra + ", pastiglia «" + j.chip + "»");
    await riapri(A); await dorme(5000); await salvaOra(A); await dorme(800); ok(db.nItems() === 3 && nomi(db) === "v1:pianta" && db.rows.length === 2, "  e il primo: online " + db.nItems() + " elementi e «" + nomi(db) + "», progetti " + db.rows.length); await ctx.close(); }
  /* il punto è vecchio: dopo, lo stesso progetto è stato riaperto e salvato da qui. Niente falso «modificato altrove», si chiede e si torna alla versione del punto */
  for (const tocchi of ["dopo averlo chiuso", "due tocchi, rete lenta", "aperto dall'elenco prima della risposta"]) { const { db, srv, ctx, A } = await apri(); guasta(srv); await ricarica(A, 300); await aggiungi(A, 2); await dorme(300); await nuovo(A); srv.guasto = null;
    const k0 = await A.evaluate(() => chiavePunto(loadVersions().find((x) => x.soloQui && x.cloudId))), apriP = async () => { await A.evaluate((id) => window.__cloud.open(id, () => {}), PID); for (let k = 0; k < 4; k++) { await dorme(500); await finestra(A, true); } };
    if (tocchi === "dopo averlo chiuso") { await apriP(); await aggiungi(A, 4); await salvaOra(A); await dorme(800); await nuovo(A); }
    const prima = db.nItems(), lente = tocchi !== "dopo averlo chiuso"; if (lente) srv.tempoLettura = 2500;
    await A.evaluate((k) => riapriPuntoPrima(k), k0); if (tocchi.startsWith("due")) { await dorme(200); await A.evaluate((k) => riapriPuntoPrima(k), k0); } if (tocchi.startsWith("aperto")) { await dorme(100); await A.evaluate((id) => window.__cloud.open(id, () => {}), PID); }
    const f = []; let nPrima = null; for (let k = 0; k < 16; k++) { await dorme(700); const i = await info(A); if (lente && nPrima === null && i.id === PID && i.n) { srv.tempoLettura = 60; nPrima = i.n; } const x = await finestra(A, true); if (x) f.push(x); } await salvaOra(A); await dorme(1000); const i = await info(A);
    ok(i.id === PID && !i.barra && !i.manca && i.n === 3 && db.nItems() === 3 && nomi(db) === "v1:pianta" && db.rows.filter((x) => x.title === "Prova").length === 1 && (tocchi !== "dopo averlo chiuso" || (prima === 5 && f.length >= 1)), "punto vecchio, " + tocchi + ": online da " + prima + " a " + db.nItems() + " elementi, «" + nomi(db) + "», barra " + i.barra + ", finestre " + JSON.stringify(f)); await ctx.close(); }
  /* la creazione online è riuscita ma la risposta si è persa: il progetto messo da parte e poi ripreso non diventa un doppione */
  { const { db, srv, ctx, A } = await apri(); guasta(srv); await ricarica(A, 300); await aggiungi(A, 2); await dorme(300); await nuovo(A); await A.evaluate(() => { state.titolo = "Secondo"; save(); }); await aggiungi(A, 1); db.dropNextInsert = true; await A.evaluate(() => { window.flushCloudAutosave(() => {}); }); await dorme(700); srv.staccata = true; await A.evaluate(() => { Object.defineProperty(navigator, "onLine", { configurable: true, get: () => !!window.__rete }); window.dispatchEvent(new Event("offline")); }); await dorme(300); const creati = db.rows.filter((x) => x.title === "Secondo"); { const n = creati[0]; for (let k = 0; k < 7; k++) n.data.variants[0].state.items.push({ id: "z" + k, type: "cantante", x: 100 + k * 90, y: 300, rot: 0, label: "Altrove" }); n.updated_at = new Date(Date.now() + 1000).toISOString(); } const altrove = JSON.stringify(creati[0].data); await riapri(A); const p = await info(A); srv.staccata = false; srv.guasto = null; await A.evaluate(() => { window.__rete = true; window.dispatchEvent(new Event("online")); }); await dorme(6000);
    await A.evaluate(() => { const i = loadVersions().findIndex((x) => x.soloQui && !x.cloudId); if (i >= 0) restoreVersion(i); }); for (let k = 0; k < 5; k++) { await dorme(700); await finestra(A, true); } await aggiungi(A, 1); await salvaOra(A); await dorme(1500); const q = db.rows.filter((x) => x.title === "Secondo"), i = await info(A);
    const suo = q.find((x) => x.id === i.id), n = (x) => (x ? x.data.variants[0].state.items.length : null); ok(creati.length === 1 && p.id === PID && JSON.stringify(creati[0].data) === altrove && q.length === 2 && suo && suo !== creati[0] && n(suo) === 2 && !i.barra && db.nItems() === 3, "creazione senza risposta, poi cambiato altrove: quello online resta com'è (" + n(creati[0]) + " elementi), il punto ripreso va online a parte (" + n(suo) + "), barra " + i.barra); await ctx.close(); }
  { const { db, srv, ctx, A } = await apri(); guasta(srv); await ricarica(A, 300); await aggiungi(A, 2); await dorme(300); await nuovo(A); db.rows.find((x) => x.id === PID).updated_at = new Date(Date.now() + 1000).toISOString();
    const atteso = await A.evaluate(() => uiT("ripristino.nonAperto")), primo = riapri(A); let a = ""; for (let k = 0; k < 30 && !a.includes(atteso); k++) { await dorme(200); a = await avviso(A); } await primo; const p = await punti(A); srv.guasto = null; const f = await riapri(A); await dorme(800); const i = await info(A); ok(a.includes(atteso) && p.join() === "3" && i.id === PID && i.n === 3 && db.nItems() === 1, "online è cambiato e le planimetrie sono ancora ferme: dice dov'è il lavoro («" + a + "»), poi si riapre (" + i.n + " elementi, «" + f.join() + "»)"); await ctx.close(); }
  { const { db, srv, ctx, A } = await apri(); guasta(srv); await ricarica(A, 300); await aggiungi(A, 2); await dorme(300); await nuovo(A); db.rows.length = 0; srv.guasto = null; const f = await riapri(A); await salvaOra(A); await dorme(800); const i = await info(A);
    ok(!i.barra && i.n === 3 && i.id !== PID && f.length === 1, "eliminato online dopo il punto: torna come progetto nuovo e lo dice («" + f.join() + "»), elementi " + i.n); await ctx.close(); }
  { const { db, srv, ctx, A } = await apri(); guasta(srv); await ricarica(A, 300); await aggiungi(A, 2); await dorme(300); await nuovo(A); await aggiungi(A, 1); await salvaOra(A); await dorme(800); await A.evaluate((k) => localStorage.removeItem(k), CHIAVE); await ricarica(A, 2500);
    const coperto = await A.evaluate(() => window.__invitoAccesso || ""); await A.evaluate(() => document.getElementById("aiSenza").click()); await dorme(500); const f = await finestra(A, false); await dorme(400); const p = await punti(A); ok(coperto === "scaduta" && /viene cancellato da questo computer/.test(f || "") && p.join() === "3", "«Inizia senza account» con un punto solo qui: chiede («" + f + "»), dopo il no il punto c'è (" + p + ")");
    await A.evaluate(([k, s]) => localStorage.setItem(k, s), [CHIAVE, JSON.stringify(sessione(USER))]); srv.guasto = null; await ricarica(A, 3000); await riapri(A); await dorme(4000); await salvaOra(A); await dorme(800); ok(db.nItems() === 3 && nomi(db) === "v1:pianta", "  rifatto l'accesso il lavoro torna: online " + db.nItems() + " elementi e «" + nomi(db) + "»"); await ctx.close(); }
  { const { db, srv, ctx, A } = await apri(); guasta(srv); await ricarica(A, 300); await aggiungi(A, 2); await dorme(300); await A.evaluate((k) => { const v = localStorage.getItem(k); localStorage.removeItem(k); const c = new BroadcastChannel(k); c.postMessage({ event: "SIGNED_OUT", session: null }); c.close(); }, CHIAVE); await dorme(1200);
    const fuori = await A.evaluate(() => !window.__cloud.user()), f = await nuovo(A), i = await info(A), a = await avviso(A), tutti = await A.evaluate(() => loadVersions().map((v) => !!v.soloQui)); ok(fuori && f && f.includes(await A.evaluate(() => uiT("nuovo.attesaAccedi"))) && i.id === null && !/spazio/.test(a) && tutti.includes(true), "accesso finito a pagina aperta: «" + f + "», va avanti, avviso «" + a + "»"); await ctx.close(); }
  { const { srv, ctx, A } = await apri(); guasta(srv); await ricarica(A, 300); await aggiungi(A, 1); await A.evaluate(() => { let k = 0; for (let n = 1 << 20; n >= 1; n >>= 1) for (;;) { try { localStorage.setItem("zz_" + k, "x".repeat(n)); k++; } catch (e) { break; } } }); await aggiungi(A, 6); await dorme(400); const r = await riga(A); await A.evaluate(() => Object.keys(localStorage).filter((k) => /^zz_/.test(k)).forEach((k) => localStorage.removeItem(k))); await aggiungi(A, 1); const q = await riga(A), i = await info(A);
    ok(/Browser pieno/.test(r || "") && !/Browser pieno/.test(q || "") && !/memoria/i.test(i.chip), "spazio tornato, una modifica qualsiasi: la riga da «" + r + "» a «" + q + "», pastiglia «" + i.chip + "»"); await ctx.close(); }
};

/* DOCUMENTO VUOTO, SENZA ACCOUNT (29/12/2026): riaprire da un avviso un punto a cui mancano le planimetrie lo dice prima, anche se non c'è niente da sostituire */
scenari.puntoVuoto = async () => {
  console.log("PUNTO-VUOTO: palco vuoto e senza account, un punto a cui mancano le planimetrie chiede prima; uno completo si riapre subito");
  for (const [caso, pianta] of [["mancano le planimetrie", true], ["punto senza planimetrie", false]]) for (const conferma of pianta ? [false, true] : [true]) {
    const db = new Db(), r = db.seed("Prova", 1), srv = new Server(db), ctx = await contesto(srv); if (pianta) r.data.variants[0].state.venue = { name: "pianta", x: 0, y: 0, w: 100, h: 80 }; await ctx.addInitScript((k) => { localStorage.removeItem(k); }, CHIAVE);
    const A = await ctx.newPage(); await A.goto("https://stageplot.it/app/", { waitUntil: "load" }); await dorme(3000);
    const vuoto = await A.evaluate((d) => { const v = !hasMeaningfulDocument(); localStorage.setItem(VER_KEY, JSON.stringify([{ name: "Prima di nuovo progetto", date: Date.now(), data: d }])); riapriPuntoPrima(chiavePunto(loadVersions()[0])); return v; }, JSON.stringify(r.data)); await dorme(900);
    const detto = await A.evaluate((si) => { const m = document.getElementById("confirmModal"); if (!m || m.hidden) return null; const x = m.textContent.replace(/\s+/g, " ").trim(); document.getElementById(si ? "cfmOk" : "cfmCancel").click(); return x; }, conferma); await dorme(900); const n = await A.evaluate(() => state.items.length);
    ok(vuoto && (pianta ? /mancano una o più planimetrie/.test(detto || "") && !/punto di recupero/.test(detto) : detto === null) && n === (conferma ? 1 : 0), caso + (pianta ? (conferma ? ", confermo" : ", annullo") : "") + ": finestra «" + detto + "», elementi " + n); await ctx.close(); }
};

/* LA CHIAVE DI PRIMA DEL 23/07 (29/12/2026): un'immagine rimasta in `stageplot_v1_venue` non entra mai in un progetto che ha le sue planimetrie online, e non si cancella */
scenari.chiaveVecchia = async () => {
  console.log("CHIAVE-VECCHIA: l'immagine di luglio rimasta nel browser non prende il posto delle planimetrie del progetto, e resta dov'è");
  const nomi = (db) => { const v = db.riga().venue_image; return v ? Object.entries(JSON.parse(v).images).map(([k, x]) => k + ":" + x.name + ":" + x._dataUrl.length).sort().join() : ""; }, firma = (A) => A.evaluate(() => Object.keys(venueImgCache).sort().map((k) => k + ":" + venueImgCache[k].name + ":" + venueImgCache[k]._dataUrl.length).join());
  const metti = (A) => A.evaluate(() => { const c = document.createElement("canvas"); c.width = 60; c.height = 40; c.getContext("2d").fillRect(5, 5, 20, 20); const v = JSON.stringify({ name: "luglio", _dataUrl: c.toDataURL("image/png"), _imgW: 60, _imgH: 40 }); localStorage.setItem(LS_KEY_VENUE, v); return v; });
  const progetto = (scene, byte) => { const db = new Db(), r = db.seed("Prova", 1), v = r.data.variants; if (scene === 2) v.push({ id: "v2", name: "Versione 2", state: JSON.parse(JSON.stringify(v[0].state)) }); if (byte) { v[0].state.venue = { name: "pianta" }; const b = JSON.parse(pianta(byte)); if (scene === 2) { v[1].state.venue = { name: "seconda" }; b.images.v2 = { ...JSON.parse(pianta(byte + 300)).images.v1, name: "seconda" }; } r.venue_image = JSON.stringify(b); } return db; };
  for (const scene of [1, 2]) for (const [tipo, byte] of [["oltre la quota", scene === 1 ? 4500000 : 2300000], ["che entra nel browser", 30000], ["nessuna", 0]]) for (const chiave of [true, false]) {
    const db = progetto(scene, byte), srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A"), prima = nomi(db), v = chiave ? await metti(A) : null; srv.tempoLettura = 2500; await ricarica(A, 300); await aggiungi(A, 1); await salvaOra(A); await dorme(4500); srv.tempoLettura = 60; await salvaOra(A); await dorme(1000); await ricarica(A, 3000); await salvaOra(A); await dorme(800);
    const i = await info(A), qui = await firma(A), resta = await A.evaluate(() => localStorage.getItem(LS_KEY_VENUE)); ok(nomi(db) === prima && qui === prima && !i.barra && !i.manca && db.nItems() === i.n && resta === v, scene + (scene === 1 ? " scena" : " scene") + ", online " + tipo + ", chiave di luglio " + (chiave ? "sì" : "no") + ": online «" + nomi(db) + "», in pagina «" + qui + "», elementi " + db.nItems() + " di " + i.n + ", chiave " + (resta === v ? "intatta" : "CAMBIATA")); await ctx.close(); }
  { /* progetto solo locale nel formato di luglio (documento senza `_local`): la chiave è la SUA planimetria e deve tornare */
    const db = new Db(); db.seed("Prova", 1); const srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A"), v = await metti(A); await A.evaluate(() => { const d = JSON.parse(localStorage.getItem(LS_KEY)); delete d._local; d.variants[0].state.venue = { name: "luglio" }; window.__luglio = JSON.stringify(d); }); const doc = await A.evaluate(() => window.__luglio);
    await A.goto("https://stageplot.it/robots.txt"); await A.evaluate(([doc, v]) => { for (const k of Object.keys(localStorage)) if (/^stageplot_v1/.test(k)) localStorage.removeItem(k); localStorage.setItem("stageplot_v1", doc); localStorage.setItem("stageplot_v1_venue", v); }, [doc, v]); await ricarica(A, 2500);
    ok(/luglio/.test(await firma(A)) && nomi(db) === "", "progetto locale di luglio: la sua planimetria torna in pagina («" + await firma(A) + "»)"); await ctx.close(); }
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
/* PUNTO DI RIPRISTINO NATO MENTRE LE PLANIMETRIE ARRIVANO (29/12/2026): non le contiene; ripristinarlo dopo non deve toglierle, né in pagina né online */
scenari.puntoIncompleto = async () => {
  console.log("PUNTO-INCOMPLETO: un punto salvato durante l'attesa, ripristinato dopo l'arrivo, tiene le planimetrie di adesso");
  const nomi = (db) => { const v = db.riga().venue_image; return v ? Object.entries(JSON.parse(v).images).map(([k, x]) => k + ":" + x.name).sort().join() : ""; }, TUTTE = "v1:pianta,v2:seconda", firma = (A) => A.evaluate(() => Object.keys(venueImgCache).sort().map((k) => k + ":" + venueImgCache[k].name).join());
  const due = () => { const db = new Db(), r = db.seed("Prova", 1), v = r.data.variants, b = JSON.parse(pianta(2300000)); v.push({ id: "v2", name: "Versione 2", state: JSON.parse(JSON.stringify(v[0].state)) }); v[0].state.venue = { name: "pianta" }; v[1].state.venue = { name: "seconda" }; b.images.v2 = { ...JSON.parse(pianta(2300300)).images.v1, name: "seconda" }; r.venue_image = JSON.stringify(b); return db; };
  const conferma = (A) => A.evaluate(() => { const m = document.getElementById("confirmModal"); if (!m || m.hidden) return null; const x = m.textContent; document.getElementById("cfmOk").click(); return x; }), scene = (A) => A.evaluate(() => VARIANTS.length);
  { /* scene che condividono la stessa immagine: nel punto è scritta una volta (`_sameAs`). Il punto è COMPLETO: torna com'era e non dice che manca qualcosa */
    const T3 = "v1:pianta,v2:pianta,v3:pianta";
    for (const [caso, cambia] of [["una scena eliminata dopo", () => deleteVariant("v3")], ["una scena con un'altra planimetria dopo", () => { const c = document.createElement("canvas"); c.width = 60; c.height = 40; venueImgCache.v3 = venueImageRecord({ name: "nuova", _dataUrl: c.toDataURL("image/png"), _imgW: 60, _imgH: 40 }); VARIANTS.find((v) => v.id === "v3").state.venue = { name: "nuova", x: 0, y: 0, w: 5000, h: 80 }; save(); }]]) {
      const db = new Db(), r = db.seed("Prova", 1), v = r.data.variants, b = JSON.parse(pianta(30000)); v[0].state.venue = { name: "pianta" }; for (const id of ["v2", "v3"]) { v.push({ id, name: id, state: JSON.parse(JSON.stringify(v[0].state)) }); b.images[id] = b.images.v1; } r.venue_image = JSON.stringify(b);
      const srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A"), rimando = await A.evaluate(() => { const data = docToJSONFull(), vs = loadVersions(); vs.unshift({ name: "Completo", date: Date.now(), cloudId: __cloud.currentId(), uid: __cloud.user().id, rev: __cloud.currentRev(), data }); localStorage.setItem(VER_KEY, JSON.stringify(vs)); return /_sameAs/.test(data); });
      await A.evaluate(cambia); await dorme(400); await salvaOra(A); await dorme(800); const prima = nomi(db); await A.evaluate(() => { restoreVersion(loadVersions().findIndex((v) => v.name === "Completo")); }); await dorme(900); const detto = await conferma(A); await dorme(1200); await salvaOra(A); await dorme(1200); const online = nomi(db), qui = await firma(A); await ricarica(A, 3000); const dopo = await firma(A);
      ok(rimando && prima !== T3 && detto !== null && !/mancano/.test(detto) && online === T3 && qui === T3 && dopo === T3, "immagine condivisa, " + caso + ": prima «" + prima + "», dopo il ripristino online «" + online + "», in pagina «" + qui + "», ricaricata «" + dopo + "»"); await ctx.close(); }
  }
  const STRADE = [["⌘S", (A) => A.keyboard.press(process.platform === "darwin" ? "Meta+s" : "Control+s"), /^Salvato il/], ["«Prima di eliminare» una scena", (A) => A.evaluate(() => deleteVariant("v2")), /^Prima di eliminare/], ["«Carica la versione più recente»", null, null]];
  for (const [nome, fai, quale] of STRADE) for (const vecchio of [false, true]) {
    const db = due(), srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A"); srv.guasto = (v) => { srv.tempoLettura = /venue_image/.test(v.cols) ? 5000 : 60; return null; }; await ricarica(A, 300); const manca = (await info(A)).manca; await aggiungi(A, 2); const nel = (await info(A)).n;
    if (fai) { await fai(A); await dorme(400); } else db.contenutoEsterno((st) => st.items.push({ id: "x9", type: "cantante", x: 900, y: 300, rot: 0, label: "Altro" }));
    await dorme(6500); srv.guasto = null; srv.tempoLettura = 60; if (!fai) { await A.evaluate(() => { const b = document.getElementById("cbLoad"); if (b) b.click(); }); await dorme(2000); } await salvaOra(A); await dorme(800); const prima = nomi(db);
    const c = await A.evaluate(([re, vecchio]) => { const vs = loadVersions(), i = vs.findIndex((v) => re ? new RegExp(re).test(v.name) : v.tipo === "conflitto"); if (i < 0) return "NESSUN PUNTO"; const segno = vs[i].incompleto === true; if (vecchio) { delete vs[i].incompleto; localStorage.setItem(VER_KEY, JSON.stringify(vs)); } restoreVersion(i); return segno; }, [quale && quale.source, vecchio]); await dorme(900);
    const detto = await conferma(A); await dorme(1200); await salvaOra(A); await dorme(1200); const online = nomi(db), qui = await firma(A), i = await info(A); await ricarica(A, 3500); const dopo = await firma(A);
    ok(manca && c === true && /restano le attuali/.test(detto || "") && online === TUTTE && qui === TUTTE && dopo === TUTTE && i.n === nel && db.nItems() === nel && await scene(A) === 2, nome + (vecchio ? ", punto senza segno" : "") + ": prima «" + prima + "», dopo il ripristino online «" + online + "», in pagina «" + qui + "», ricaricata «" + dopo + "», elementi " + i.n + " di " + nel + ", segno " + c); await ctx.close(); }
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

/* «INIZIA SENZA ACCOUNT» E I PUNTI DI RIPRISTINO (29/12/2026): a sessione scaduta toglie i dati dell'account, anche i punti con lavoro mai arrivato online: prima chiede */
scenari.senzaAccountPunti = async () => {
  console.log("SENZA-ACCOUNT-PUNTI: sessione scaduta e un punto nato da un conflitto → «Inizia senza account» chiede prima di cancellarlo");
  const finestra = (A, si) => A.evaluate((si) => { const m = document.getElementById("confirmModal"); if (!m || m.hidden) return null; const x = m.textContent.replace(/\s+/g, " ").trim(); if (si !== undefined) document.getElementById(si ? "cfmOk" : "cfmCancel").click(); return x; }, si);
  const punti = (A) => A.evaluate(() => loadVersions().filter((v) => v.tipo === "conflitto").map((v) => { const d = JSON.parse(v.data); return (d.variants ? d.variants[0].state : d).items.length; }).join());
  for (const [caso, conPunto, scelta] of [["punto da un conflitto, poi «Resta»", true, false], ["punto da un conflitto, poi «Inizia comunque»", true, true], ["nessun punto", false, null]]) {
    const db = new Db(); db.seed("Prova", 1); const srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A");
    if (conPunto) { db.contenutoEsterno((st) => st.items.push({ id: "x9", type: "cantante", x: 900, y: 300, rot: 0, label: "Altro" })); await aggiungi(A, 3); await salvaOra(A); await dorme(1200); await A.evaluate(() => document.getElementById("cbLoad").click()); await dorme(2500); for (let k = 0; k < 2; k++) { await finestra(A, true); await dorme(900); } }
    const prima = await punti(A), i = await info(A); await A.evaluate((k) => localStorage.removeItem(k), CHIAVE); await ricarica(A, 2500); const coperto = await A.evaluate(() => window.__invitoAccesso || "");
    await A.evaluate(() => document.getElementById("aiSenza").click()); await dorme(600); const f = await finestra(A, scelta === null ? undefined : scelta); await dorme(900); const dopo = await punti(A), ancora = await A.evaluate(() => window.__invitoAccesso || "");
    if (!conPunto) ok(coperto === "scaduta" && f === null && ancora === "", caso + ": nessuna domanda in più, si comincia");
    else ok(prima === "4" && !i.barra && coperto === "scaduta" && /Punti di ripristino|punto di ripristino/.test(f || "") && dopo === (scelta ? "" : "4") && ancora === (scelta ? "" : "scaduta"), caso + ": finestra «" + f + "», punti da «" + prima + "» a «" + dopo + "»");
    if (scelta === false) { await A.evaluate(([k, s]) => localStorage.setItem(k, s), [CHIAVE, JSON.stringify(sessione(USER))]); await ricarica(A, 2500); await A.evaluate(() => restoreVersion(loadVersions().findIndex((v) => v.tipo === "conflitto"))); for (let k = 0; k < 4; k++) { await dorme(700); await finestra(A, true); } await salvaOra(A); await dorme(800); ok(db.nItems() === 4, "  rifatto l'accesso, il punto si ripristina: online " + db.nItems() + " elementi"); }
    await ctx.close(); }
};

/* UN DISEGNO FATTO SENZA ACCOUNT (29/12/2026): dopo «Nuovo progetto» sta solo in un punto di ripristino. Chi poi accede e lavora ad altro lo perdeva con
   «Esci» o con «Continua senza account», senza una domanda. */
scenari.disegnoSenzaAccount = async () => {
  console.log("DISEGNO-SENZA-ACCOUNT: disegno senza accesso, «Nuovo progetto», accesso, un altro progetto online → uscendo si chiede prima di cancellare il disegno");
  const finestra = (A, si) => A.evaluate((si) => { const m = document.getElementById("confirmModal"); if (!m || m.hidden) return null; const x = m.textContent.replace(/\s+/g, " ").trim(); if (si !== undefined) document.getElementById(si ? "cfmOk" : "cfmCancel").click(); return x; }, si);
  const punti = (A) => A.evaluate(() => loadVersions().map((v) => { const d = JSON.parse(v.data), s = d.variants ? d.variants[0].state : d; return s.titolo + ":" + s.items.length; }).filter((x) => /^Disegno/.test(x)).join());
  const entra = (A) => A.evaluate(([k, s]) => localStorage.setItem(k, s), [CHIAVE, JSON.stringify(sessione(USER))]), nuovo = async (A) => { await A.evaluate(() => proxyClick("bNew")); for (let k = 0; k < 3; k++) { await dorme(600); await finestra(A, true); } };
  const titola = (A, t) => A.evaluate((t) => { state.titolo = t; save(); }, t);
  for (const [strada, scelta] of [["Continua senza account", false], ["Continua senza account", true], ["Esci", false], ["Esci", true]]) for (const conDisegno of scelta ? [true] : [true, false]) {
    const db = new Db(); db.seed("Prova", 1); const srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A");
    await A.evaluate(() => { const tieni = ["__seeded", "sp_onboarded", "sp_welcome"]; window.save = () => {}; Object.keys(localStorage).filter((k) => !tieni.includes(k)).forEach((k) => localStorage.removeItem(k)); });
    if (!conDisegno) await entra(A); await ricarica(A, 1500); await finestra(A, false);
    await titola(A, "Disegno di prova"); await aggiungi(A, 3); await dorme(800); if (!conDisegno) await salvaOra(A); await dorme(800); const chi = await A.evaluate(() => !!(window.__cloud && window.__cloud.user && window.__cloud.user()));
    await nuovo(A); const nato = await punti(A); if (conDisegno) { await entra(A); await ricarica(A, 2500); }
    await titola(A, "Altro lavoro"); await aggiungi(A, 1); await salvaOra(A); await dorme(1200); const online = db.rows.map((x) => x.title).sort().join(), prima = await punti(A);
    if (strada === "Esci") { await A.evaluate(() => document.getElementById("accountBtn").click()); await A.waitForSelector("#cloudSignout", { state: "attached", timeout: 8000 }); await A.evaluate(() => document.getElementById("cloudSignout").click()); }
    else { await A.evaluate((k) => localStorage.removeItem(k), CHIAVE); await ricarica(A, 2500); await A.evaluate(() => document.getElementById("aiSenza").click()); }
    let f = null; for (let k = 0; k < 8 && f === null; k++) { await dorme(500); f = await finestra(A, scelta); } await dorme(1500); const dopo = await punti(A), nome = strada + (conDisegno ? ", «" + (scelta ? "sì" : "Resta") + "»" : ", disegno già online");
    if (!conDisegno) ok(chi && /Disegno di prova/.test(online) && f === null && dopo === "", nome + ": nessuna domanda («" + f + "»), online «" + online + "»");
    else ok(!chi && nato === "Disegno di prova:3" && prima === nato && !/Disegno/.test(online) && /mai arrivate online/.test(f || "") && dopo === (scelta ? "" : nato), nome + ": finestra «" + f + "», disegno da «" + prima + "» a «" + dopo + "», online «" + online + "»");
    if (conDisegno && !scelta) { if (strada !== "Esci") { await entra(A); await ricarica(A, 2500); } await A.evaluate(() => restoreVersion(loadVersions().findIndex((v) => /Disegno di prova/.test(v.data)))); for (let k = 0; k < 4; k++) { await dorme(700); await finestra(A, true); } await salvaOra(A); await dorme(1000); const r = db.rows.find((x) => x.title === "Disegno di prova"); ok(r && r.data.variants[0].state.items.length === 3 && db.rows.length === db.rows.filter((x) => x).length && db.rows.some((x) => x.title === "Altro lavoro"), "  ripristinato: il disegno va online come progetto suo (" + db.rows.map((x) => x.title).join() + ")"); }
    await ctx.close(); }
  const finestraDi = async (A, si) => { let f = null; for (let k = 0; k < 8 && f === null; k++) { await dorme(500); f = await finestra(A, si); } await dorme(1000); return f; }, esce = async (A) => { await A.evaluate(() => document.getElementById("accountBtn").click()); await A.waitForSelector("#cloudSignout", { state: "attached", timeout: 8000 }); await A.evaluate(() => document.getElementById("cloudSignout").click()); return finestraDi(A, false); };
  { const db = new Db(); db.seed("Prova", 1); const srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A");   /* «Salva» due volte senza accesso, poi l'accesso: il disegno va online lui, i punti sono copie */
    await A.evaluate(() => { const tieni = ["__seeded", "sp_onboarded", "sp_welcome"]; window.save = () => {}; Object.keys(localStorage).filter((k) => !tieni.includes(k)).forEach((k) => localStorage.removeItem(k)); });
    await ricarica(A, 1500); await finestra(A, false); await titola(A, "Disegno di prova"); await aggiungi(A, 3); await dorme(600);
    for (let k = 0; k < 2; k++) { await A.evaluate(() => document.querySelector('.mi[data-file="save"]').click()); await dorme(900); await finestra(A, false); await aggiungi(A, 1); await dorme(600); }
    const nati = await punti(A); await entra(A); await ricarica(A, 2500); await salvaOra(A); await dorme(1500); const r = db.rows.find((x) => x.title === "Disegno di prova"), f = await esce(A);
    ok(/Disegno/.test(nati) && r && r.data.variants[0].state.items.length === 5 && f === null, "«Salva» senza accesso, poi accesso ed «Esci»: nessuna domanda («" + f + "»), online " + (r && r.data.variants[0].state.items.length) + " elementi, punti «" + nati + "»"); await ctx.close(); }
  { const db = new Db(); db.seed("Prova", 1); const srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A");   /* la sessione si chiude altrove mentre la pagina è aperta: ciò che nasce dopo non è online, anche se l'ultimo account è noto */
    await A.evaluate((k) => { localStorage.removeItem(k); const c = new BroadcastChannel(k); c.postMessage({ event: "SIGNED_OUT", session: null }); }, CHIAVE); await dorme(1500); const fuori = await A.evaluate(() => !window.__cloud.user());
    await nuovo(A); await titola(A, "Disegno di prova"); await aggiungi(A, 3); await dorme(800); await nuovo(A); const nato = await punti(A); await entra(A); await ricarica(A, 2500); await titola(A, "Altro lavoro"); await aggiungi(A, 1); await salvaOra(A); await dorme(1200);
    const f = await esce(A), dopo = await punti(A); ok(fuori && nato === "Disegno di prova:3" && !db.rows.some((x) => x.title === "Disegno di prova") && /mai arrivate online/.test(f || "") && dopo === nato, "sessione chiusa a pagina aperta, disegno, «Nuovo», di nuovo dentro, «Esci»: finestra «" + f + "», disegno da «" + nato + "» a «" + dopo + "»"); await ctx.close(); }
};

/* ARCHIVIO DEL BROWSER PIENO (29/12/2026): i punti di ripristino occupano quasi tutto e la copia del progetto aperto non ci sta. Quota VERA del browser:
   si riempie con punti finti e poi, un carattere alla volta, con una chiave di zavorra. `riempiPunti(A, punti)` rende i nomi dei punti scritti. */
const riempiPunti = (A, punti) => A.evaluate((punti) => {
  localStorage.setItem("stageplot_versions", JSON.stringify(punti.map((p, i) => { const { peso, ...v } = p; return { date: Date.now() - (i + 1) * 3600000, ...v, data: JSON.stringify({ _doc: 1, active: "v", variants: [{ id: "v", name: "Principale", state: { titolo: v.name, items: [], riempi: "x".repeat(peso) } }] }) }; })));
  let z = "", passo = 1048576; while (passo >= 1) { try { localStorage.setItem("zz_zavorra", z + "z".repeat(passo)); z += "z".repeat(passo); } catch (e) { passo = Math.floor(passo / 2); } }
  return loadVersions().map((v) => v.name).join();
}, punti);
const locale = (A) => A.evaluate(() => { try { const d = JSON.parse(localStorage.getItem("stageplot_v1") || "null"); return d ? d.variants[0].state.items.length : null; } catch (e) { return "rotto"; } });
const nomiPunti = (A) => A.evaluate(() => loadVersions().map((v) => v.name).join());
const ascolta = (A) => A.evaluate(() => { window.__avvisi = []; const t = window.__toast; window.__toast = function (m, rosso) { window.__avvisi.push((rosso ? "ROSSO " : "") + m); return t.apply(this, arguments); }; });
const avvisi = (A) => A.evaluate(() => window.__avvisi.join(" | "));
const premiSalva = async (A) => { await A.evaluate(() => document.querySelector('.mi[data-file="save"]').click()); await dorme(1800); };
const R1 = "2026-12-20T10:00:00.000001+00:00", R2 = "2026-12-21T10:00:00.000001+00:00", ALTRO = "dddddddd-dddd-4ddd-8ddd-dddddddddddd", U = USER.id;
/* due punti di un progetto già online, di cui si conosce una revisione successiva: il più vecchio si può togliere, il più recente del progetto no */
const COPIE = [{ name: "copia-recente", cloudId: ALTRO, uid: U, rev: R2, peso: 300000 }, { name: "copia-vecchia", cloudId: ALTRO, uid: U, rev: R1, peso: 300000 }];
const PREZIOSI = [{ name: "conflitto", cloudId: ALTRO, uid: U, rev: R1, tipo: "conflitto", peso: 300000 }, { name: "uscita", cloudId: ALTRO, uid: U, rev: R1, tipo: "conflitto", uscita: true, peso: 300000 },
  { name: "senza-account", cloudId: null, senzaAccount: true, peso: 300000 }, { name: "mai-online", cloudId: ALTRO, uid: U, rev: R1, online: 0, peso: 300000 }, { name: "senza-prova", cloudId: ALTRO, uid: U, peso: 300000 }];
scenari.spazioPieno = async () => {
  console.log("SPAZIO-PIENO: archivio del browser pieno di punti di ripristino → la copia del progetto aperto ci sta sempre, il lavoro mai arrivato online non si tocca");
  const via = (nomi, tolto) => nomi.split(",").filter((x) => x !== tolto).join();
  for (const rete of ["con rete", "senza rete", "senza account"]) {
    const db = new Db(); db.seed("Prova", 1); const srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A");
    if (rete === "senza account") { await A.evaluate((k) => { const tieni = ["__seeded", "sp_onboarded", "sp_welcome"]; window.save = () => {}; Object.keys(localStorage).filter((x) => !tieni.includes(x)).forEach((x) => localStorage.removeItem(x)); }, CHIAVE); await ricarica(A, 1500); await aggiungi(A, 1); await dorme(800); }
    const nomi = await riempiPunti(A, [...PREZIOSI, ...COPIE]); await ascolta(A);
    if (rete === "senza rete") { srv.staccata = true; await ctx.setOffline(true); }
    await aggiungi(A, 6); await dorme(1500); const qui = await locale(A), resto = await nomiPunti(A), detto = await avvisi(A);
    ok(qui === 7 && resto === via(nomi, "copia-vecchia") && !/ROSSO/.test(detto), rete + ": copia locale " + qui + " elementi (attesi 7), punti rimasti «" + resto + "», avvisi «" + detto + "»");
    if (rete === "con rete") { await premiSalva(A); const d = await avvisi(A), r = db.rows.find((x) => x.id === PID); ok(r.data.variants[0].state.items.length === 7 && !/ROSSO/.test(d) && (await nomiPunti(A)).endsWith("," + resto), "con rete, Salva: online " + r.data.variants[0].state.items.length + ", avvisi «" + d + "»"); }
    if (rete === "senza rete") { srv.staccata = false; await ctx.setOffline(false); await A.evaluate(() => { window.flushCloudAutosave = () => {}; }); const B = await scheda(ctx, "B", "https://stageplot.it/app/", 6000); await salvaOra(B); await dorme(800); const r = db.rows.find((x) => x.id === PID); ok(r.data.variants[0].state.items.length === 7, "senza rete, scheda riaperta con la rete: online " + r.data.variants[0].state.items.length + " elementi (attesi 7)"); }
    await ctx.close();
  }
  /* niente da togliere: nessun punto si perde, e se online è salvato non è un errore */
  for (const rete of ["con rete", "senza rete", "server che non risponde"]) {
    const db = new Db(); db.seed("Prova", 1); const srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A"), nomi = await riempiPunti(A, PREZIOSI); await ascolta(A);
    if (rete !== "con rete") { srv.staccata = true; if (rete === "senza rete") await ctx.setOffline(true); }
    await aggiungi(A, 6); let sec = 0; if (rete === "server che non risponde") while (sec < 30 && !/ROSSO/.test(await avvisi(A))) { await dorme(1000); sec++; } else await dorme(1200); const subito = await avvisi(A); await premiSalva(A); const d = await avvisi(A), resto = await nomiPunti(A), r = db.rows.find((x) => x.id === PID).data.variants[0].state.items.length, chip = (await info(A)).chip;
    if (rete === "con rete") ok(r === 7 && resto === nomi && !/ROSSO/.test(d) && /Salvato online/.test(d) && !/Accedi/.test(d), "solo punti da tenere, con rete: online " + r + ", punti tutti «" + (resto === nomi) + "», avvisi «" + d + "», stato «" + chip + "»");
    else ok(r === 1 && resto === nomi && /ROSSO La memoria/.test(subito) && !/Accedi/.test(d) && !/✓/.test(d), "solo punti da tenere, " + rete + ": si avvisa senza aspettare Salva (" + sec + " s), punti tutti «" + (resto === nomi) + "», avvisi «" + d + "», stato «" + chip + "»");
    await ctx.close();
  }
  { /* due schede: A ha un progetto con la planimetria; B ne apre un altro e l'archivio si riempie. Basta togliere la planimetria di A, che B non vede citata: nessun punto si perde, e A la riscrive invece di citare una chiave vuota */
    const db = new Db(); db.seed("Prova", 1).venue_image = pianta(60000); secondo(db); const srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A"), B = await scheda(ctx, "B", "https://stageplot.it/app/?p=" + PID2);
    const nomi = await riempiPunti(B, [...PREZIOSI, ...COPIE]); await aggiungi(B, 6); await salvaOra(B); await dorme(1500); const resto = await nomiPunti(B); await B.close();
    await A.evaluate(() => localStorage.removeItem("zz_zavorra")); await aggiungi(A, 2); await dorme(2500);
    const rif = await A.evaluate(() => { const d = JSON.parse(localStorage.getItem("stageplot_v1")); return { id: d._local.cloudId, n: d.variants[0].state.items.length, k: d._local.venueKey, c: !!localStorage.getItem(d._local.venueKey) }; });
    ok(resto === nomi && rif.id === PID && rif.n === 3 && rif.k && rif.c, "due schede: B fa posto («" + resto + "»), nello spazio locale il progetto di A «" + (rif.id === PID) + "», A salva " + rif.n + " elementi con la sua planimetria presente «" + rif.c + "»"); await ctx.close(); }
  { /* un punto nato oggi: lo si toglie solo se il suo contenuto è arrivato online */
    const db = new Db(); db.seed("Prova", 1); const srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A"); await aggiungi(A, 2); await premiSalva(A);
    srv.staccata = true; await ctx.setOffline(true); await aggiungi(A, 1); await premiSalva(A); await aggiungi(A, 1); await dorme(500); srv.staccata = false; await ctx.setOffline(false); await salvaOra(A); await dorme(1000);
    const segni = await A.evaluate(() => loadVersions().map((v) => JSON.parse(v.data).variants[0].state.items.length + ":" + v.online).join()); ok(segni === "4:2,3:1", "segno del punto: Salva online 1, Salva senza rete 2 = superato, perché dopo è andata online una versione più nuova («" + segni + "», atteso «4:2,3:1»)"); await ctx.close(); }
};

/* PUNTI MAI ARRIVATI ONLINE (30/12/2026): browser pieno (quota VERA) o trentunesimo punto. L'unica copia di un lavoro non sparisce per fare posto, e chi si ferma ha un'uscita. */
/* LA TABELLA DEGLI STATI della scheda in conflitto (30/12/2026). Per ogni fase (copia che non entra, copia scritta, browser non pieno) e per ogni cosa che può
   succedere dopo: che cosa dice la pastiglia, se il browser chiede conferma, dove sta il lavoro dopo la ricarica. La regola: mai «ricarica» con il lavoro solo
   nella pagina, e la domanda c'è sempre. */
scenari.statiConflitto = async () => {
  console.log("STATI-CONFLITTO: due schede in conflitto, pastiglia, domanda all'uscita e dove sta il lavoro");
  const casi = {
    "niente altro": async () => {},
    "disegno cambiato": async (B) => { await B.evaluate(() => { state.note += "SEGNO-B"; save(); }); return "SEGNO-B"; },
    "planimetria cambiata, stesso nome di file": async (B) => { const b = await B.evaluate(() => { const c = document.createElement("canvas"); c.width = 300; c.height = 200; const x = c.getContext("2d"), d = x.createImageData(300, 200); for (let i = 0; i < d.data.length; i++) d.data[i] = Math.random() * 256; x.putImageData(d, 0, 0); return c.toDataURL("image/png").split(",")[1]; });
      await B.setInputFiles("#venueFile", { name: "pianta.png", mimeType: "image/png", buffer: Buffer.from(b, "base64") }); await dorme(1200); return B.evaluate(() => state.venue._dataUrl.slice(-200)); },
    "variante nuova": async (B) => { await B.evaluate(() => { createVariant("SEGNO-VAR", activeVar); }); return "SEGNO-VAR"; },
    "Produzione con una voce a metà": async (B) => { await B.evaluate(() => { state.note += "SEGNO-P"; save(); SC_SOSPESE = { x: {} }; }); return "SEGNO-P"; },
    "l'altra scheda libera spazio": async (B, A) => { await B.evaluate(() => { state.note += "SEGNO-L"; save(); }); await dorme(3500); await A.evaluate(() => { if (loadVersions().some((v) => v.name === "punto-grande")) deleteVersion(loadVersions().findIndex((v) => v.name === "punto-grande")); }); return "SEGNO-L"; },
    "«Crea elemento» aperto subito dopo una modifica e annullato": async (B) => { await B.evaluate(() => { state.note += "SEGNO-E"; save(); custApriEditor({ x: 100, y: 100, w: 200, d: 100 }, true); }); await dorme(4000); const aperto = await B.evaluate(() => { const a = !!window.__custEditor; custEditorAnnulla(); return a && !window.__custEditor; }); ok(aperto, "«Crea elemento» si è aperto e chiuso"); return "SEGNO-E"; },
    "torna la rete": async (B, A, srv) => { await B.evaluate(() => { state.note += "SEGNO-R"; save(); }); srv.staccata = false; return "SEGNO-R"; },
  };
  for (const fase of ["copia che non entra", "copia scritta", "browser non pieno"]) for (const [caso, fai] of Object.entries(casi)) {
    if (/^l'altra/.test(caso) && fase !== "copia che non entra") continue;   /* c'è spazio da liberare solo lì */
    const db = new Db(); db.seed("Prova", 1); const srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A"), pieno = fase !== "browser non pieno";
    await A.setInputFiles("#venueFile", { name: "pianta.png", mimeType: "image/png", buffer: PNG1 }); await dorme(600); await A.evaluate(() => { state.venue.calibration = { realW: 1000 }; save(); }); await salvaOra(A); await dorme(600); const B = await scheda(ctx, "B");
    if (pieno) await A.evaluate(([ALTRO, U]) => { const d = JSON.parse(docToJSON()); d.variants[0].state.note = "n".repeat(300000); localStorage.setItem(VER_KEY, JSON.stringify([{ name: "punto-grande", date: Date.now() - 3600000, cloudId: ALTRO, uid: U, tipo: "conflitto", data: JSON.stringify(d) }])); let z = "", passo = 1048576; while (passo >= 1) { try { localStorage.setItem("zz_zavorra", z + "z".repeat(passo)); z += "z".repeat(passo); } catch (e) { passo = Math.floor(passo / 2); } } localStorage.setItem("zz_zavorra", z.slice(0, z.length - 1500)); }, [ALTRO, U]);
    await B.evaluate(() => { state.note = "m".repeat(20000); }); srv.staccata = true; await aggiungi(A, 1); await dorme(900); await aggiungi(B, 2); await dorme(4500);
    if (fase === "copia scritta") { await B.evaluate(() => { deleteVersion(loadVersions().findIndex((v) => v.name === "punto-grande")); }); await dorme(500); ok(/^Fatto/.test(await B.evaluate(() => document.getElementById("cloudToast").textContent)), "eliminato un punto: «Fatto»"); await A.evaluate(() => { let z = localStorage.getItem("zz_zavorra"), passo = 1048576; while (passo >= 1) { try { localStorage.setItem("zz_zavorra", z + "z".repeat(passo)); z += "z".repeat(passo); } catch (e) { passo = Math.floor(passo / 2); } } }); }   /* e lo spazio liberato si riempie di nuovo */
    const segno = await fai(B, A, srv); await dorme(4500);
    const s = await B.evaluate(() => ({ p: document.getElementById("docState").textContent.trim(), t: document.getElementById("docState").title, chiede: uscitaDaChiedere(), conf: window.__localConflict === true, n: state.items.length }));
    const cerca = ([segno, n]) => { const cerca = segno && JSON.stringify(segno).slice(1, -1), qui = []; for (const v of loadVersions()) { const st = JSON.parse(v.data).variants[0].state; if (cerca ? (v.data.includes(cerca) || (v.venueKey && (localStorage.getItem(v.venueKey) || "").includes(cerca))) : st.items.length >= n) qui.push("punto «" + v.name + "»"); } return qui.join(", ") || "solo nella pagina"; }, prima = await B.evaluate(cerca, [segno || null, s.n]);   /* prima della ricarica: uscendo si riprova a scrivere, e nasconderebbe un «ricarica» detto senza copia */
    const domande = []; B.on("dialog", (d) => { domande.push(d.type()); d.accept().catch(() => {}); }); await B.mouse.click(600, 300); await B.keyboard.press("Escape"); await B.reload({ waitUntil: "load" }); await dorme(1500);
    const dove = await B.evaluate(cerca, [segno || null, s.n]);
    const invita = !/Non ricaricare/.test(s.p), perso = prima === "solo nella pagina", allarme = !invita && !perso; ok(s.conf && s.chiede && domande[0] === "beforeunload" && !(invita && perso) && !allarme && (fase !== "browser non pieno" || dove !== "solo nella pagina"), fase + " · " + caso + ": pastiglia «" + s.p + "», chiede " + (domande[0] === "beforeunload") + ", il lavoro sta in: " + prima + (dove === prima ? "" : ", dopo la ricarica in: " + dove)); await ctx.close();
  }
};
/* Il conflitto arriva mentre «Crea elemento» o un cambio di palco è aperto (30/12): si dice di chiuderlo, mai di ricaricare; alla chiusura la copia c'è. */
scenari.conflittoEditor = async () => {
  console.log("CONFLITTO-EDITOR: l'altra scheda salva mentre qui l'editor è aperto");
  const vede = (B) => B.evaluate(() => ({ p: document.getElementById("docState").textContent.trim(), t: document.getElementById("docState").title, a: document.getElementById("cloudToast").hidden ? "" : document.getElementById("cloudToast").textContent, chiede: uscitaDaChiedere(), conf: window.__localConflict === true }));
  for (const [caso, apri, chiudi] of [["«Crea elemento»", () => { custApriEditor({ x: 100, y: 100, w: 200, d: 100 }, true); return !!window.__custEditor; }, () => custEditorAnnulla()], ["cambio di palco", () => { state.cambi = [{ id: "c1", nome: "Cambio", quando: "", esce: [], entra: [], sposta: [] }]; return cambioEditorApri(0) !== false && !!window.__custEditor; }, () => cambioEditorChiudi(false)]]) {
    const db = new Db(); db.seed("Prova", 1); const srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A"), B = await scheda(ctx, "B");
    srv.staccata = true; await B.evaluate(() => { state.note = "SEGNO-B"; }); /* senza save(): scriverebbe lo spazio locale e in conflitto ci andrebbe A */ ok(await B.evaluate(apri), caso + ": aperto"); await aggiungi(A, 1); await dorme(1500);
    let v = await vede(B); ok(v.conf && /Non ricaricare/.test(v.p) && /chiudi prima/.test(v.t) && /chiudi prima/.test(v.a) && !/ricarica la pagina/.test(v.a) && v.chiede, caso + " aperto: pastiglia «" + v.p + "», avviso «" + v.a.slice(0, 90) + "»");
    await B.evaluate(chiudi); await dorme(500); v = await vede(B); const dove = await B.evaluate(() => loadVersions().filter((x) => x.data.includes("SEGNO-B")).map((x) => x.name.replace(/ \d\d:\d\d$/, "")));
    ok(v.conf && !/Non ricaricare/.test(v.p) && dove.length > 0, caso + " chiuso: pastiglia «" + v.p + "», il lavoro sta in " + JSON.stringify(dove)); await ctx.close();
  }
};
scenari.maiOnline = async () => {
  console.log("MAI-ONLINE: un punto con lavoro mai arrivato online non si toglie da solo; senza posto ci si ferma, e cancellando un punto a mano si riparte");
  const finestra = async (A) => { let detto = null; for (let k = 0; k < 6; k++) { await dorme(500); const f = await A.evaluate(() => { const m = document.getElementById("confirmModal"); if (!m || m.hidden) return null; const x = m.textContent.replace(/\s+/g, " ").trim(); document.getElementById("cfmOk").click(); return x; }); if (f) detto = f; } return detto; };
  const nuovo = async (A) => { await A.evaluate(() => proxyClick("bNew")); return finestra(A); };
  /* punti veri (un documento dell'app con 5 pedane e il titolo dato) + peso, poi zavorra fino all'ultimo carattere */
  const colma = (A, punti) => A.evaluate((punti) => {
    const base = JSON.parse(docToJSON()); localStorage.removeItem("zz_zavorra"); localStorage.setItem(VER_KEY, JSON.stringify(punti.map((p, i) => { const { peso, titolo, ...v } = p, d = JSON.parse(JSON.stringify(base)), s = d.variants[0].state; delete d._local; s.titolo = titolo || v.name; s.items = Array.from({ length: 5 }, (_, k) => ({ id: "w" + k, type: "wedge", x: 100 + k * 120, y: 100, rot: 0 })); s.note = "n".repeat(peso); return { date: Date.now() - (i + 1) * 3600000, ...v, data: JSON.stringify(d) }; })));
    let z = "", passo = 1048576; while (passo >= 1) { try { localStorage.setItem("zz_zavorra", z + "z".repeat(passo)); z += "z".repeat(passo); } catch (e) { passo = Math.floor(passo / 2); } }
    return loadVersions().map((v) => v.name).join();
  }, punti);
  const ripristina = async (A, nome) => { await A.evaluate((nome) => { if (!versEdit) toggleVersionEdit(); renderVersionPanel(); rigaRipristina(loadVersions().findIndex((v) => v.name === nome)); }, nome); await dorme(1500); const d = await finestra(A); await dorme(1500); return d; };
  /* a mano, dal pannello vero: il ✕ della riga */
  const aMano = async (A, nome) => { await A.evaluate(() => { const m = document.getElementById("stageSize"); if (m) m.hidden = true;   /* la finestra delle misure del primo avvio */
    if (!versEdit) toggleVersionEdit(); renderVersionPanel(); }); const i = await A.evaluate((n) => loadVersions().findIndex((v) => v.name === n), nome); await A.locator('#versList button[onclick="rigaElimina(' + i + ')"]').click({ timeout: 6000 }).catch(async (e) => { if (process.env.SP_FOTO) await A.screenshot({ path: process.env.SP_FOTO }); throw new Error("✕ non raggiungibile: " + String(e.message).split("\n").filter((x) => /intercepts|visible|resolved/.test(x)).slice(0, 2).join(" ")); }); await dorme(400); return !(await nomiPunti(A)).split(",").includes(nome); };
  const MIO = (x) => ({ name: "lavoro-solo-qui", titolo: "Mai online", cloudId: PID, uid: U, rev: R1, tipo: "conflitto", peso: 300000, ...x }), ALTRI = [{ name: "altro-conflitto", cloudId: ALTRO, uid: U, tipo: "conflitto", peso: 300000 }, { name: "senza-rete", cloudId: ALTRO, uid: U, online: 0, peso: 300000 }];
  const cartaDi = async () => { const db = new Db(); db.seed("Prova", 1); secondo(db); const srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A", "https://stageplot.it/app/?p=" + PID2); return { db, srv, ctx, A }; };
  { /* il caso della rilettura: aperto Due, tutto online; «Ripristina» sul lavoro di Uno. Con una copia online nell'elenco va da solo */
    const { db, ctx, A } = await cartaDi(); await colma(A, [...COPIE, MIO(), ...ALTRI]); await ascolta(A); await ripristina(A, "lavoro-solo-qui"); await salvaOra(A); await dorme(1200); const i = await info(A), resto = await nomiPunti(A), r = db.riga(PID).data.variants[0].state;
    ok(i.id === PID && i.n === 5 && i.titolo === "Mai online" && r.items.length === 5 && ["lavoro-solo-qui", "altro-conflitto", "senza-rete"].every((x) => resto.includes(x)), "«Ripristina» da un altro progetto, con copie online da togliere: aperto «" + i.titolo + "» con " + i.n + " elementi, online " + r.items.length + ", punti «" + resto + "»"); await ctx.close(); }
  { /* nessuna copia da togliere: si apre Uno, ci si ferma prima di sostituirlo, il lavoro c'è ancora; tolto un punto a mano si riesce */
    const { db, ctx, A } = await cartaDi(), nomi = await colma(A, [MIO(), ...ALTRI]); await ascolta(A); await ripristina(A, "lavoro-solo-qui"); const prima = await info(A), detto = await avvisi(A), resto = await nomiPunti(A);
    ok(prima.id === PID && prima.titolo !== "Mai online" && resto === nomi && /ROSSO La memoria del browser è piena: non c'è posto/.test(detto) && /elimina un punto/.test(detto), "solo lavori mai online, tutto online il resto: ci si ferma, punti intatti «" + (resto === nomi) + "», avviso «" + detto + "»");
    const tolto = await aMano(A, "altro-conflitto"); await ripristina(A, "lavoro-solo-qui"); await salvaOra(A); await dorme(1200); const i = await info(A), r = db.riga(PID).data.variants[0].state;
    ok(tolto && i.titolo === "Mai online" && i.n === 5 && r.items.length === 5 && (await nomiPunti(A)).includes("lavoro-solo-qui"), "tolto un punto a mano dal pannello, «Ripristina» riesce: aperto «" + i.titolo + "» con " + i.n + " elementi, online " + r.items.length); await ctx.close(); }
  { /* con l'account e il browser pieno: «Nuovo» salva prima online; senza rete si ferma */
    const db = new Db(); db.seed("Prova", 1); const srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A"), nomi = await colma(A, ALTRI); await ascolta(A); await aggiungi(A, 2); srv.staccata = true; await ctx.setOffline(true); await nuovo(A);
    const fermo = await info(A), detto = await avvisi(A); srv.staccata = false; await ctx.setOffline(false); await dorme(500); await nuovo(A); await dorme(800); const dopo = await info(A), r = db.rows.find((x) => x.id === PID).data.variants[0].state;
    ok(fermo.id === PID && fermo.n === 3 && /non è ancora online: resta aperto/.test(detto) && dopo.n === 0 && r.items.length === 3 && (await nomiPunti(A)) === nomi, "«Nuovo» senza rete: resta aperto con " + fermo.n + " elementi, avviso «" + detto + "»; con la rete va avanti e online ce ne sono " + r.items.length + ", punti intatti"); await ctx.close(); }
  { /* ospite: ci si ferma, poi un punto tolto a mano basta */
    const db = new Db(), srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A"); await A.evaluate((k) => { const tieni = ["__seeded", "sp_onboarded", "sp_welcome"]; window.save = () => {}; Object.keys(localStorage).filter((x) => !tieni.includes(x)).forEach((x) => localStorage.removeItem(x)); }, CHIAVE); await ricarica(A, 1500); await aggiungi(A, 2); await dorme(800); const n0 = (await info(A)).n;
    const O = { cloudId: null, senzaAccount: true, peso: 300000 }, nomi = await colma(A, [{ name: "Prima di nuovo progetto", ...O }, { name: "Prima di modello Trio", ...O }, { name: "Versione buona", ...O, senzaAccount: false }]); await ascolta(A); await nuovo(A); const fermo = await info(A), detto = await avvisi(A), resto = await nomiPunti(A);
    ok(fermo.n === n0 && resto === nomi && /Accedi per salvarlo online/.test(detto), "senza account: «Nuovo» si ferma con " + fermo.n + " elementi, punti intatti, avviso «" + detto + "»");
    const apriFile = async () => { await A.setInputFiles("#importFile", { name: "dal-file.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ titolo: "Dal file", items: [{ id: "f1", type: "wedge", x: 100, y: 100, rot: 0 }], inputs: [], outputs: [] })) }); await dorme(500); return finestra(A); };
    await A.evaluate(() => { window.__avvisi.length = 0; }); await apriFile(); const f1 = await info(A), d1 = await avvisi(A); ok(f1.n === n0 && f1.titolo !== "Dal file" && (await nomiPunti(A)) === nomi && /Accedi per salvarlo online/.test(d1), "senza account: «Apri file» si ferma con " + f1.n + " elementi, punti intatti, avviso «" + d1 + "»");
    const tolto = await aMano(A, "Prima di modello Trio"); await nuovo(A); await dorme(600); const dopo = await info(A), uno = await A.evaluate(() => { const v = loadVersions()[0]; return v.name + ":" + JSON.parse(v.data).variants[0].state.items.length; });
    ok(tolto && dopo.n === 0 && uno === "Prima di nuovo progetto:" + n0, "tolto un punto a mano, «Nuovo» va avanti e il disegno è nei punti («" + uno + "»)");
    await colma(A, [{ name: "Salvato il 3/12 10:00", titolo: "Stesso", ...O, senzaAccount: false }, { name: "Salvato il 2/12 10:00", titolo: "Stesso", ...O, senzaAccount: false }, { name: "Salvato il 1/12 10:00", titolo: "Diverso", ...O, senzaAccount: false }]); await aggiungi(A, 1); await nuovo(A); await dorme(600); const s = (await nomiPunti(A)).split(",");
    ok((await info(A)).n === 0 && s.includes("Salvato il 3/12 10:00") && !s.includes("Salvato il 2/12 10:00") && s.includes("Salvato il 1/12 10:00"), "senza account, «Salva» superati: esce solo quello di cui c'è una versione più nuova (rimasti «" + s + "»)");
    await colma(A, [{ name: "Prima di nuovo progetto", ...O }, { name: "Prima di modello Trio", ...O }]); await aggiungi(A, 2); await dorme(600); const viaUno = await aMano(A, "Prima di modello Trio"); await apriFile(); await dorme(800); const f2 = await info(A), p2 = await A.evaluate(() => { const v = loadVersions()[0]; return v.name + ":" + JSON.parse(v.data).variants[0].state.items.length; });
    ok(viaUno && f2.titolo === "Dal file" && f2.n === 1 && p2 === "Prima di aprire dal-file.json:2", "tolto un punto a mano, «Apri file» va avanti: aperto «" + f2.titolo + "», il disegno di prima è nei punti («" + p2 + "»)"); await ctx.close(); }
  { /* due schede sullo stesso progetto, archivio pieno: il punto del conflitto non ne caccia altri, e il lavoro della seconda resta aperto */
    const db = new Db(); db.seed("Prova", 1); const srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A"), B = await scheda(ctx, "B"), nomi = await colma(A, [MIO({ cloudId: ALTRO }), ...ALTRI]); await A.evaluate(() => { const z = localStorage.getItem("zz_zavorra"); localStorage.setItem("zz_zavorra", z.slice(0, Math.max(0, z.length - 1500))); }); srv.staccata = true; await aggiungi(A, 1); await dorme(800); await aggiungi(B, 3); await dorme(2500);
    const b = await info(B), resto = (await nomiPunti(B)).split(","); ok(nomi.split(",").every((x) => resto.includes(x)) && b.n === 4, "due schede in conflitto: punti di prima tutti presenti («" + resto + "»), la seconda ha ancora i suoi " + b.n + " elementi"); await ctx.close(); }
  for (const ospite of [false, true]) { /* CONFLITTO SENZA COPIA: niente invita a ricaricare, il browser chiede, l'avviso resta; un punto piccolo non basta, uno grande sì, e dopo la ricarica il lavoro c'è */
    const chi = ospite ? "ospite" : "account senza rete", db = new Db(); db.seed("Prova", 1); const srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A"); let B;
    if (ospite) { await A.evaluate(() => { const tieni = ["__seeded", "sp_onboarded", "sp_welcome"]; window.save = () => {}; Object.keys(localStorage).filter((x) => !tieni.includes(x)).forEach((x) => localStorage.removeItem(x)); }); await ricarica(A, 1500); await A.evaluate(() => { state.titolo = "Prova"; }); await aggiungi(A, 1); await dorme(800); B = await scheda(ctx, "B", "https://stageplot.it/app/"); }
    else B = await scheda(ctx, "B");
    const X = ospite ? { cloudId: null, uid: null, senzaAccount: true } : { cloudId: ALTRO, uid: U, tipo: "conflitto" }; await colma(A, [{ name: "punto-piccolo", ...X, peso: 1 }, { name: "punto-grande", ...X, peso: 300000 }]);
    await A.evaluate(() => { const z = localStorage.getItem("zz_zavorra"); localStorage.setItem("zz_zavorra", z.slice(0, z.length - 1500)); }); await B.evaluate(() => { state.note = "m".repeat(20000); });
    await ascolta(B); srv.staccata = true; await aggiungi(A, 1); await dorme(1200); await aggiungi(B, 3); await dorme(5000);
    const vede = () => B.evaluate(() => { const t = document.getElementById("cloudToast"), c = document.getElementById("docState"); return { avviso: t.hidden ? "" : t.firstChild.textContent, tasti: [...t.querySelectorAll("button")].map((b) => b.textContent).join(), pastiglia: c.textContent.trim(), chiede: uscitaDaChiedere(), intera: !!c.querySelector(".dc-k") && c.scrollWidth <= c.clientWidth + 1 }; });
    const uno = await vede(), nB = (await info(B)).n; await nuovo(B); const detto = await B.evaluate(() => window.__avvisi.at(-1) || ""); if (process.env.SP_FOTO) await B.screenshot({ path: process.env.SP_FOTO + (ospite ? "ospite" : "account") + ".png" });
    ok(/Non ricaricare e non chiudere/.test(uno.avviso) && uno.tasti === "OK" && uno.pastiglia === "Non ricaricare" && uno.intera && uno.chiede && /Non ricaricare/.test(JSON.stringify(detto)) && (await info(B)).n === nB, chi + ": dopo 5 secondi l'avviso c'è ancora «" + uno.avviso.slice(0, 60) + "…», pastiglia «" + uno.pastiglia + "», «Nuovo» si ferma e dice lo stesso, uscendo si chiede " + uno.chiede);
    /* la domanda vera del browser, a «Resta» */
    const domande = []; B.on("dialog", (d) => { domande.push(d.type()); (domande.length === 1 ? d.dismiss() : d.accept()).catch(() => {}); }); await B.mouse.click(600, 300); await B.keyboard.press("Escape"); B.reload({ timeout: 4000 }).catch(() => {}); await dorme(4500); ok(domande[0] === "beforeunload" && (await info(B)).n === nB, chi + ": ricaricando il browser chiede («" + domande + "»), a «Resta» gli elementi sono " + nB);
    const p1 = await aMano(B, "punto-piccolo"), due = await vede(), p2 = await aMano(B, "punto-grande"), tre = await vede();
    ok(p1 && /Non basta ancora/.test(due.avviso) && due.chiede && /Non ricaricare/.test(due.pastiglia), chi + ": tolto un punto piccolo «" + due.avviso + "»"); ok(p2 && /^Fatto/.test(tre.avviso) && tre.chiede && !/Non ricaricare/.test(tre.pastiglia), chi + ": tolto uno grande «" + tre.avviso + "», uscendo si chiede " + tre.chiede + ", pastiglia «" + tre.pastiglia + "»");
    const primaDi = domande.length; srv.staccata = false; await B.reload({ waitUntil: "load" }); await B.waitForFunction(() => window.__cloudAuthResolved === true, null, { timeout: 15000 }); await dorme(6000); const copie = await B.evaluate(() => loadVersions().map((v) => JSON.parse(v.data).variants[0].state.items.length)), offre = await B.evaluate(() => document.getElementById("recuperoOfferta") ? "Riprendi" : (window.__avvisi || []).join(" ") || document.getElementById("cloudToast").textContent);
    ok(domande.length === primaDi + 1 && copie.includes(nB) && (ospite ? offre === "Riprendi" : /Punti di ripristino/.test(offre)), chi + ": ricarica, il browser chiede e si accetta: il lavoro di quella scheda è nei punti (" + copie + " elementi), e lo si dice: «" + offre + "»"); await ctx.close(); }
  { /* due schede dello STESSO progetto, browser pieno, una senza rete: A va online, il lavoro di B non sparisce e B lo sa; tolto un punto a mano il lavoro di B è scritto */
    const db = new Db(); db.seed("Prova", 1); const srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A"), B = await scheda(ctx, "B"), nomi = (await colma(A, [MIO({ cloudId: ALTRO }), ...ALTRI])).split(",");
    await ascolta(B); await B.route("**/*.supabase.co/**", (r) => r.abort()); await aggiungi(A, 1); await salvaOra(A); await dorme(1000); await aggiungi(B, 3); for (let q = 0; q < 25 && !(await avvisi(B)); q++) await dorme(1000);   /* l'avviso arriva finiti i tentativi di rete, circa 10 secondi */
    const a = db.rows.find((x) => x.id === PID).data.variants[0].state.items.length, b = await info(B), resto = (await nomiPunti(B)).split(","), detto = await avvisi(B);
    ok(a === 2 && b.n === 4 && nomi.every((x) => resto.includes(x)) && /ROSSO/.test(detto), "due schede, B senza rete: A online con " + a + " elementi, B ne ha ancora " + b.n + ", punti di prima tutti presenti, B avvisa «" + detto + "»");
    const tolto = await aMano(B, "altro-conflitto"); await aggiungi(B, 1); await dorme(6000); const suoi = await B.evaluate(() => loadVersions().filter((v) => !["lavoro-solo-qui", "senza-rete"].includes(v.name)).map((v) => v.name + ":" + JSON.parse(v.data).variants[0].state.items.length)), prima = (await nomiPunti(B)).split(","), slot = await locale(B);
    ok(tolto && (suoi.some((x) => /:5$/.test(x)) || slot === 5) && ["lavoro-solo-qui", "senza-rete"].every((x) => prima.includes(x)), "tolto un punto a mano, il lavoro di B (5 elementi) è scritto nel browser: punti «" + suoi + "», spazio locale " + slot); await ctx.close(); }
  { /* «Salva» senza rete: superati quando questo browser torna online e salva, anche dopo una ricarica; un altro dispositivo che salva più tardi non li tocca */
    const segni = (P) => P.evaluate(() => loadVersions().filter((v) => /^Salvato il /.test(v.name)).map((v) => v.online).join()), salva = async (P) => { await premiSalva(P); await dorme(500); };
    const db = new Db(); db.seed("Prova", 1); const srv = new Server(db), ctx = await contesto(srv), A = await scheda(ctx, "A"); srv.staccata = true; for (let k = 0; k < 3; k++) { await aggiungi(A, 1); await salva(A); } const senza = await segni(A);
    await ricarica(A, 1500); await aggiungi(A, 1); await dorme(800); srv.staccata = false; await salvaOra(A); await dorme(1200); const dopo = await segni(A), online = db.rows.find((x) => x.id === PID).data.variants[0].state.items.length;
    ok(senza === "0,0,0" && dopo === "2,2,2" && online === 5, "tre «Salva» senza rete (" + senza + "), ricarica, torna la rete: online " + online + " elementi, sono superati (" + dopo + ")"); await ctx.close();
    const db2 = new Db(); db2.seed("Prova", 1); const s1 = new Server(db2), s2 = new Server(db2), c1 = await contesto(s1), c2 = await contesto(s2), P = await scheda(c1, "A"), Q = await scheda(c2, "B"); s1.staccata = true; for (let k = 0; k < 2; k++) { await aggiungi(P, 1); await salva(P); } await dorme(800);
    await aggiungi(Q, 5); await salvaOra(Q); await dorme(800); s1.staccata = false; await ricarica(P, 2500); const barra = await info(P), uno = await segni(P); await P.evaluate(() => { const b = [...document.querySelectorAll("#conflictBar button")].find((x) => /recente/i.test(x.textContent)); if (b) b.click(); }); await dorme(1500); await finestra(P); await dorme(1000); await aggiungi(P, 1); await salvaOra(P); await dorme(1200); const due = await P.evaluate(() => loadVersions().filter((v) => v.online !== 2 && v.online !== 1).map((v) => JSON.parse(v.data).variants[0].state.items.length).join()), fine = db2.rows.find((x) => x.id === PID).data.variants[0].state.items.length;
    ok(uno === "0,0" && /(^|,)3,2$/.test(due) && fine === 7, "due dispositivi: i «Salva» del primo restano (" + uno + ", conflitto " + barra.barra + "), anche dopo aver caricato la versione dell'altro e salvato sopra quella (punti mai online con " + due + " elementi, online " + fine + ")"); await c1.close(); await c2.close(); }
  { /* trentuno */
    const { ctx, A } = await cartaDi(); await A.evaluate(([U, ALTRO]) => localStorage.setItem(VER_KEY, JSON.stringify(Array.from({ length: 30 }, (_, i) => ({ name: "c" + i, date: Date.now() - i * 1000, cloudId: ALTRO, uid: U, tipo: "conflitto", data: JSON.stringify({ n: i }) })))), [U, ALTRO]); await nuovo(A); await dorme(500); const n = (await nomiPunti(A)).split(",");
    ok(n.length === 31 && n.includes("c29"), "trentunesimo punto: i trenta mai arrivati online ci sono tutti (" + n.length + " in elenco)"); await ctx.close(); }
};

const scelti = process.argv.slice(2).filter((a) => scenari[a]); const lista = scelti.length ? scelti : Object.keys(scenari);
for (const s of lista) { try { await scenari[s](); } catch (e) { ok(false, s + " ECCEZIONE: " + String(e.message).split("\n")[0]); } }
await browser.close();
console.log("\n" + (ko ? "KO: " + ko + " su " + n : "tutto ok: " + n + " controlli"));
process.exit(ko ? 1 : 0);
