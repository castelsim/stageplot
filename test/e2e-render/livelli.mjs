/* I TRE LIVELLI E L'INVITO DIRETTO, a schermo (02/01/2027), FUORI dalla CI come gli altri e2e-*. Due account finti: chi invita e chi riceve. Nessuna rete e nessun dato vero:
   cloud finto, RPC cnd_* e porte finte qui sotto (le vere sono provate in supabase/tests/livelli e invito-link).
   Uso: zsh ~/COWORK/AGENTE/strumenti/a_turno.sh browser node test/e2e-render/livelli.mjs     SCHERMATE=<cartella> salva le schermate, PW_BROWSER=webkit
   IMPRONTA=<file> [APP_ROOT=<altra copia>]: a proposte spente scrive il pannello passo per passo; due copie devono dare lo stesso file. */
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { Db, FINTO_JS, PID } from "../e2e-salvataggio/cloud-finto.mjs";
const pw = createRequire((process.env.REVIEW_DIR || homedir() + "/COWORK/STAGEPLOT/review") + "/package.json")("playwright");
const ROOT = process.env.APP_ROOT || join(dirname(fileURLToPath(import.meta.url)), "../.."), FOTO = process.env.SCHERMATE || "";
const T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };
if (FOTO) mkdirSync(FOTO, { recursive: true });
let bene = 0; const male = [];
const prova = (n, c, extra) => { if (c) bene++; else { male.push(n); console.log("  ✗ " + n + (extra === undefined ? "" : " · " + String(extra).slice(0, 300))); } };

const MARTA = { id: "11111111-1111-4111-8111-111111111111", email: "marta.conti@example.com", nome: "Marta Conti" }, ANNA = { id: "55555555-5555-4555-8555-555555555555", email: "anna.fini@example.com", nome: "Anna Fini" };
let PRP = false, LAVORATO = [], INVITI = [], nonRisponde = false;
const CODICE = "Ab3-_6789012345678901x", LINK = "https://stageplot.it/invito/#" + CODICE;
let COND, ACCESO = true, RISPOSTA, PERSA = false, chiamate, porte, n;
const db = new Db();
const messaggio = () => ({ it: "Ciao, ti ho dato accesso a un mio concerto su stageplot.it: vedi stage plot, orari e scaletta, sempre aggiornati.\n\nApri questo link ed entra con il tuo account Google:\n" + LINK + "\n\nÈ gratuito. Il link è personale e vale 7 giorni.",
  en: "Hi, I've given you access to one of my concerts on stageplot.it: you can see the stage plot, schedule and set list, always up to date.\n\nOpen this link and sign in with your Google account:\n" + LINK.replace("/#", "/?lang=en#") + "\n\nIt's free. The link is personal and valid for 7 days." });
const scade = () => new Date(Date.now() + 7 * 864e5).toISOString();
const riga = (o) => ({ id: "44444444-4444-4444-8444-44444444444" + n++, livello: "guarda", parti: ["palco", "orari", "scaletta"], stato: "invitato", link: true, etichetta: null, email: null, nome: null, scade_il: scade(), risposto_il: null, vede: { id: "V1", numero: 1, nome: "Versione 1" }, ...o });
function rpc(fn, a) {
  chiamate.push({ fn, a });
  if (fn === "cnd_miei") return a.__chi === ANNA.id ? { ok: true, attivo: false, inviti: INVITI, concerti: [] } : { ok: true, attivo: ACCESO, inviti: [], concerti: [], ...(PRP ? { proposte: true } : {}) };
  if (fn === "cnd_lavorato") return { ok: true, persone: LAVORATO };
  if (fn === "cnd_diretto") { COND.push(riga({ link: false, email: ANNA.email, etichetta: "Anna", parti: a.p_parti, livello: a.p_livello === "guarda" ? "guarda" : "propone", auto: a.p_livello === "modifica", chiede_modifica: false })); LAVORATO = []; return { ok: true, id: COND.at(-1).id }; }
  if (fn === "cnd_livello") { const x = COND.find((c) => c.id === a.p_condiviso); Object.assign(x, { livello: a.p_livello === "guarda" ? "guarda" : "propone", auto: a.p_livello === "modifica" && x.stato === "attivo", chiede_modifica: a.p_livello === "modifica" && x.stato !== "attivo" }); return { ok: true, livello: a.p_livello }; }
  if (fn === "cnd_rispondi") { INVITI = []; return { ok: true, progetto: PID }; }
  if (fn === "cnd_chi") return { ok: true, attivo: ACCESO, link: true, condivisi: COND.slice().reverse() };
  if (fn === "cnd_togli") { COND.find((x) => x.id === a.p_id).stato = "tolto"; return { ok: true, link_attivi: 0, inviti_aperti: 0 }; }
  return null;
}
function porta(q) {
  porte.push(q);
  if (RISPOSTA) return RISPOSTA;
  if (q.azione === "crea") { const x = riga({ etichetta: q.nome || null, parti: q.parti, ...(PRP ? { livello: q.livello && q.livello !== "guarda" ? "propone" : "guarda", chiede_modifica: q.livello === "modifica", auto: false } : {}) }); COND.push(x); return [200, { ok: true, id: x.id, link: LINK, messaggio: messaggio(), scade: x.scade_il, parti: x.parti, nome: x.etichetta }]; }
  const x = COND.find((c) => c.id === q.invito);
  return x ? [200, { ok: true, id: x.id, link: LINK, messaggio: messaggio(), scade: x.scade_il, parti: x.parti, nome: x.etichetta }] : [200, { ok: false, errore: "non_trovato" }];
}
const CORS = { "access-control-allow-origin": "https://stageplot.it", "access-control-allow-headers": "authorization,apikey,content-type,x-client-info" };
const browser = await pw[process.env.PW_BROWSER || "chromium"].launch(), errori = [];
async function contesto(telefono, lingua, io = MARTA) {
  const ctx = await browser.newContext({ viewport: telefono ? { width: 375, height: 667 } : { width: 1440, height: 900 }, deviceScaleFactor: FOTO ? 2 : 1, isMobile: !!telefono, hasTouch: !!telefono, serviceWorkers: "block", locale: "it-IT", timezoneId: "Europe/Rome" });
  if (process.env.PW_BROWSER === "webkit") await ctx.addInitScript(() => { let t = ""; Object.defineProperty(navigator, "clipboard", { value: { writeText: (x) => { t = String(x); return Promise.resolve(); }, readText: () => Promise.resolve(t) } }); });   /* WebKit non ha il permesso: blocco appunti finto */
  else await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://stageplot.it" });
  await ctx.exposeFunction("__dbRun", (st, sc) => db.run(JSON.parse(st), sc));
  await ctx.exposeFunction("__cndRpc", (fn, a) => rpc(fn, { ...JSON.parse(a), ...(fn === "cnd_miei" ? { __chi: io.id } : {}) }));
  const finto = FINTO_JS.replace(/var USER=\{.*?\};/, "var USER=" + JSON.stringify({ id: io.id, email: io.email }) + ";").replace(/rpc:function\(fn, args\)\{.*?error:null\}\); \}/,
    "rpc:function(fn,a){ if(/^cnd_/.test(fn)) return window.__cndRpc(fn,JSON.stringify(a||{})).then(function(d){ return {data:d,error:null}; }); return Promise.resolve({data:null,error:null}); }");
  if (!finto.includes("__cndRpc")) throw new Error("la rete finta non si aggancia: è cambiato FINTO_JS");
  await ctx.route("**/*", async (r) => {
    const u = new URL(r.request().url());
    if (u.pathname.endsWith("/condiviso-link")) {
      if (r.request().method() === "OPTIONS") return r.fulfill({ status: 200, headers: CORS, body: "ok" });
      const [st, d] = porta({ ...JSON.parse(r.request().postData()), token: (r.request().headers().authorization || "").replace(/^Bearer /, "") });
      if (PERSA) return r.abort();   // il servizio ha fatto il suo lavoro, la risposta non arriva
      return r.fulfill({ status: st, headers: CORS, contentType: "application/json", body: JSON.stringify(d) });
    }
    if (/\/functions\/v1\/(proposte|condiviso-leggi)$/.test(u.pathname)) {
      if (r.request().method() === "OPTIONS") return r.fulfill({ status: 200, headers: CORS, body: "ok" });
      const q = JSON.parse(r.request().postData());
      const d = u.pathname.endsWith("/proposte")
        ? { ok: true, proposte: [], auto: COND.filter((x) => x.auto).map((x) => x.id), da_confermare: COND.filter((x) => x.chiede_modifica && x.stato === "attivo").map((x) => ({ condiviso: x.id, email: x.email, nome: x.etichetta })) }
        : { inviti: INVITI.map((v) => ({ id: v.id, titolo: "Note d’inverno", luogo: "Teatro di Montelago" })), concerti: [] };
      return r.fulfill({ status: 200, headers: CORS, contentType: "application/json", body: JSON.stringify(d) });
    }
    if (u.hostname !== "stageplot.it") return r.abort();
    if (u.pathname === "/vendor/supabase.min.js") return r.fulfill({ status: 200, contentType: "text/javascript", body: finto });
    let f = join(ROOT, decodeURIComponent(u.pathname)); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
    if (!existsSync(f)) return r.fulfill({ status: 404, body: "" });
    r.fulfill({ status: 200, contentType: T[extname(f)] || "application/octet-stream", body: readFileSync(f) });
  });
  if (telefono) await ctx.addInitScript(() => { window.__mandati = []; navigator.share = (d) => { window.__mandati.push(d); return Promise.resolve(); }; });   /* il foglio di sistema del telefono */
  await ctx.addInitScript((lg) => { try { localStorage.setItem("sp_welcome", "1"); localStorage.setItem("sp_onboarded", "1"); if (lg) localStorage.setItem("sp_lang", lg); if (!sessionStorage.getItem("__gia")) { localStorage.setItem("sb-vsodplqkuvnsdiikvmjb-auth-token", "x"); sessionStorage.setItem("__gia", "1"); } } catch (e) { /* */ } }, lingua || "");
  return ctx;
}
async function pagina(ctx, url) {
  const p = await ctx.newPage(); p.on("pageerror", (e) => errori.push(e.message)); p.on("dialog", (d) => { errori.push("dialogo: " + d.message()); d.dismiss(); });
  await p.goto("https://stageplot.it" + url, { waitUntil: "load" }); await p.waitForFunction(() => window.__appPronta === true, null, { timeout: 60000 }); return p;
}
const foto = async (p, nome) => { if (FOTO) { await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(400); await p.screenshot({ path: join(FOTO, nome + ".png") }); } };
const testo = async (p, s = "#cndPan") => (await p.locator(s).innerText()).replace(/\s+/g, " ");
const largo = (p, s) => p.evaluate((q) => { const r = document.querySelector(q); return [...r.querySelectorAll("*"), r].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== "visible" && !e.closest("svg") && e.tagName !== "TEXTAREA" && e.clientWidth).map((e) => e.className + ": " + e.textContent.slice(0, 40)); }, s);
const sopra = (p, s) => p.evaluate((q) => { const b = document.querySelector(q), r = b.getBoundingClientRect(); return r.bottom <= innerHeight + 1 && r.top >= 0 && b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }, s);

/* il palco: la dimostrazione dell'app, senza niente di vero */
{ chiamate = []; porte = []; COND = []; const c = await contesto(false), p = await pagina(c, "/app/?demo=1"); const doc = await p.evaluate(() => { state.titolo = "Note d’inverno"; state.evDate = "2027-01-08"; state.luogo = "Teatro di Montelago"; return JSON.parse(docToJSON()); }); db.seed("Note d’inverno"); db.riga().user_id = MARTA.id; db.riga().data = doc; await c.close(); }

const apriPannello = async (c) => { const m = await pagina(c, "/app/"); await m.evaluate((id) => new Promise((ok) => window.__cloud.open(id, ok, true)), PID); await m.waitForFunction(() => CND.attivo === true); await m.evaluate(() => document.getElementById("bShare").click()); await m.waitForSelector("#cndPan [data-cnd=nuovo]"); return m; };
const azzera = () => { COND = []; chiamate = []; porte = []; RISPOSTA = null; LAVORATO = []; INVITI = []; n = 0; };

if (process.env.IMPRONTA) {
  /* a proposte spente: ogni schermata del pannello e ogni richiesta, per confrontare due copie dell'app */
  const passi = [];
  for (const tel of [true, false]) {
    azzera(); PRP = false;
    COND.push(riga({ etichetta: "Anna", stato: "attivo", email: ANNA.email, risposto_il: "2026-01-01T10:00:00Z" }), riga({ etichetta: "Luca", parti: ["orari"], scade_il: "2099-01-01T10:00:00Z" }));
    const c = await contesto(tel), m = await apriPannello(c);
    const segna = async (nome) => { await m.waitForTimeout(300); passi.push([nome, (await m.evaluate(() => document.getElementById("cndPan").innerHTML)).replace(/\d\d:\d\d|\d\d\/\d\d/g, "X"), JSON.stringify(porte.map(({ token: _t, ...q }) => q))]); };
    await segna("pannello"); await m.click("#cndPan .cnd-pd >> nth=0"); await segna("riga");
    await m.click("#cndPan [data-cnd=nuovo]"); await segna("che cosa vede"); await m.click(".cnd-fg [data-cnd=crea]"); await m.waitForSelector("#cndTesto"); await segna("manda"); await c.close();
    azzera(); INVITI = [{ id: "i1", livello: "guarda", parti: ["palco", "orari"], data: "2027-01-08", titolare: { nome: MARTA.nome, email: MARTA.email } }];
    const ca = await contesto(tel, "", ANNA), a = await pagina(ca, "/app/"); await a.waitForSelector("#cndAvviso");
    passi.push(["avviso", await a.evaluate(() => document.getElementById("cndAvviso").innerHTML + (document.getElementById("cndFinestra") ? "FINESTRA" : "")), ""]); await ca.close();
  }
  writeFileSync(process.env.IMPRONTA, JSON.stringify(passi, null, 1)); console.log("impronta: " + passi.length + " passi, " + passi.reduce((k, x) => k + x[1].length, 0) + " caratteri");
} else for (const tel of [true, false]) {
  const D = tel ? "telefono" : "computer"; console.log(D); azzera(); PRP = true;
  LAVORATO = [{ id: "44444444-4444-4444-8444-000000000001", nome: "Anna", email: ANNA.email }];
  const c = await contesto(tel), m = await apriPannello(c);
  /* 1. «Hai già lavorato con»: un tocco, le due scelte, «Invita» */
  await m.waitForFunction(() => CND.P.lavorato && CND.P.lavorato.length === 1);
  await m.click("#cndPan [data-cnd=nuovo]"); let t = await testo(m, ".cnd-fg");
  prova(D + ": prima chi ha già lavorato", /Hai già lavorato con Anna anna\.fini@example\.com Un’altra persona/.test(t), t);
  await foto(m, `livelli-1-lavorato-${D}`);
  await m.click(".cnd-fg [data-cnd=persona]"); t = await testo(m, ".cnd-fg");
  prova(D + ": che cosa vede e che cosa può fare", /Che cosa vede/.test(t) && /Che cosa può fare/i.test(t) && /Solo guardare Propone, decido io Modifica orari e pasti; il resto si guarda/.test(t), t);
  prova(D + ": di serie «Solo guardare»", (await m.getAttribute(".cnd-fg .prp-liv [data-v=guarda]", "aria-checked")) === "true");
  await m.click(".cnd-fg .prp-liv [data-v=modifica]");
  prova(D + ": «Invita» si vede senza scorrere", await sopra(m, ".cnd-fg [data-cnd=diretto]"));
  prova(D + ": foglio, niente testo tagliato", !(await largo(m, "#cndPan")).length, (await largo(m, "#cndPan")).join(" | "));
  await foto(m, `livelli-2-scelte-${D}`);
  await m.click(".cnd-fg [data-cnd=diretto]"); await m.waitForFunction(() => /Invito mandato a Anna/.test(document.getElementById("cndPan").innerText));
  const d = chiamate.find((x) => x.fn === "cnd_diretto");
  prova(D + ": invito diretto con l'id della riga, mai l'indirizzo", d && d.a.p_persona.endsWith("000000000001") && d.a.p_livello === "modifica" && !JSON.stringify(d.a).includes("@") && !porte.length, JSON.stringify(d));
  prova(D + ": nell'elenco il livello", /Modifica/.test(await testo(m)), await testo(m));
  /* 2. un'altra persona: il link, col livello; «Modifica» si conferma dopo */
  await m.click("#cndPan [data-cnd=nuovo]"); await m.waitForSelector(".cnd-fg .prp-liv");
  await m.click(".cnd-fg .prp-liv [data-v=modifica]"); t = await testo(m, ".cnd-fg");
  prova(D + ": si dice che dal link entra come «Propone»", /Dal link entra come «Propone»/.test(t), t);
  await m.fill("#cndChiE", "Luca"); await m.click(".cnd-fg [data-cnd=crea]"); await m.waitForSelector("#cndTesto");
  prova(D + ": al servizio va il livello", porte.at(-1).azione === "crea" && porte.at(-1).livello === "modifica", JSON.stringify(porte.at(-1)));
  prova(D + (tel ? ": sul telefono «Condividi…» resta" : ": al computer «Condividi…» non c’è"), (await m.locator(".cnd-fg [data-cnd=mandaMsg]").count()) === (tel ? 1 : 0));
  prova(D + ": la lingua in piccolo", (await m.locator(".cnd-fg .cnd-lg [data-cnd=lingua]").count()) === 1);
  await foto(m, `livelli-3-manda-${D}`);
  await m.click(".cnd-fg .cnd-largo[data-cnd=chiudiFoglio]");
  prova(D + ": in attesa si legge «da confermare»", /Modifica, da confermare quando entra/.test(await testo(m)), await testo(m));
  const luca = COND.at(-1); Object.assign(luca, { stato: "attivo", email: "luca.neri@example.com", nome: "Luca Neri", scade_il: null, risposto_il: new Date().toISOString() });
  await m.evaluate(() => { cndChi(); prpLeggi(); }); await m.waitForSelector("#cndPan .prp-conf");
  t = await testo(m, "#cndPan .prp-conf");
  prova(D + ": la conferma con l'indirizzo vero", /Ora c’è anche luca\.neri@example\.com: può modificare\?/.test(t), t);
  prova(D + ": conferma, niente testo tagliato", !(await largo(m, "#cndPan")).length, (await largo(m, "#cndPan")).join(" | "));
  await foto(m, `livelli-4-conferma-${D}`);
  await m.click("#cndPan [data-cnd=prpSi]"); await m.waitForFunction(() => !document.querySelector("#cndPan .prp-conf"));
  prova(D + ": «Sì» accende Modifica", luca.auto === true && chiamate.some((x) => x.fn === "cnd_livello" && x.a.p_condiviso === luca.id && x.a.p_livello === "modifica"));
  /* 3. cambiare dopo, dalla riga */
  await m.click(`#cndPan [data-cnd=apriRiga][data-id="${luca.id}"]`);
  prova(D + ": le tre voci nella riga", (await m.locator("#cndPan .cnd-sotto .prp-liv [data-cnd=prpLivello]").count()) === 3 && (await m.getAttribute("#cndPan .cnd-sotto .prp-liv [data-v=modifica]", "aria-checked")) === "true");
  await foto(m, `livelli-5-riga-${D}`);
  await m.click("#cndPan .cnd-sotto .prp-liv [data-v=guarda]"); await m.waitForFunction((id) => document.querySelector(`#cndPan [data-cnd=apriRiga][data-id="${id}"]`).innerText.includes("Solo guardare"), luca.id);
  prova(D + ": tornato a «Solo guardare»", luca.livello === "guarda" && !luca.auto);
  await c.close();

  /* 4. chi riceve */
  azzera(); PRP = true;
  INVITI = [{ id: "33333333-3333-4333-8333-333333333331", livello: "propone", puo: "modifica", finestra: true, parti: ["palco", "orari", "pasti"], data: "2027-01-08", ora: "21:00", titolare: { nome: MARTA.nome, email: MARTA.email } }];
  const ca = await contesto(tel, "", ANNA), a = await pagina(ca, "/app/"); await a.waitForSelector("#cndFinestra");
  t = await testo(a, "#cndFinestra");
  prova(D + ": la finestra dice chi, quale concerto, dove, che cosa si vede e si può fare", /Marta Conti ti ha invitato/.test(t) && /Note d’inverno/.test(t) && /08\/01, 21:00 · Teatro di Montelago/.test(t) && /Stage plot, orari e pasti/.test(t) && /Modificare orari e pasti: entra subito\./.test(t), t);
  prova(D + ": «Accetta» si vede senza scorrere", await sopra(a, "#cndFinestra [data-cnd=accettaFinestra]"));
  prova(D + ": finestra, niente testo tagliato", !(await largo(a, "#cndFinestra")).length, (await largo(a, "#cndFinestra")).join(" | "));
  await foto(a, `livelli-6-ricevente-${D}`);
  await a.click("#cndFinestra [data-cnd=nonOraAvviso]");
  prova(D + ": «Non ora» chiude senza rifiutare", !(await a.locator("#cndFinestra").count()) && !chiamate.some((x) => x.fn === "cnd_rispondi") && INVITI.length === 1);
  await a.reload(); await a.waitForSelector("#cndFinestra");
  await a.click("#cndFinestra [data-cnd=accettaFinestra]"); await a.waitForURL(/condiviso=/);
  const r = chiamate.find((x) => x.fn === "cnd_rispondi");
  prova(D + ": «Accetta» accetta quell'invito e apre il concerto", r && r.a.p_si === true && r.a.p_id.endsWith("331"), JSON.stringify(r));
  await ca.close();
}

prova("nessun errore nella pagina", !errori.length, errori.join(" | "));
await browser.close();
console.log("tre livelli a schermo: " + bene + " bene, " + male.length + " male");
process.exit(male.length ? 1 : 0);
