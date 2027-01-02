/* CONDIVISIONE CON LE PERSONE, a schermo (lotto 1b, 29/12/2026), FUORI dalla CI come gli altri e2e-*. Nessuna rete e nessun dato vero: cloud finto (e2e-salvataggio/cloud-finto.mjs),
   le RPC cnd_* finte qui sotto, e la risposta di condiviso-leggi fatta dal filtro VERO (condividi-risposta.ts, serve deno).
   Uso: zsh ~/COWORK/AGENTE/strumenti/a_turno.sh browser node test/e2e-render/condividi.mjs     SCHERMATE=<cartella> salva le schermate */
import { createRequire } from "node:module";
import { execFileSync } from "../aiuti/processi.mjs";
import { createHash } from "node:crypto";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { Db, FINTO_JS, PID } from "../e2e-salvataggio/cloud-finto.mjs";
const pw = createRequire((process.env.REVIEW_DIR || homedir() + "/COWORK/STAGEPLOT/review") + "/package.json")("playwright");
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../.."), FOTO = process.env.SCHERMATE || "";
const T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };
if (FOTO) mkdirSync(FOTO, { recursive: true });
let bene = 0; const male = [];
const prova = (n, c, extra) => { if (c) bene++; else { male.push(n + (extra === undefined ? "" : " · " + String(extra).slice(0, 300))); console.log("  ✗ " + n + (extra === undefined ? "" : " · " + String(extra).slice(0, 300))); } };

const MARTA = { id: "11111111-1111-4111-8111-111111111111", email: "marta.conti@example.com", nome: "Marta Conti" }, TOMMASO = { id: "22222222-2222-4222-8222-222222222222", email: "tommaso.riva@example.com", nome: "Tommaso Riva" };
const SEGRETI = ["347 111 2233", "3471112233", "AB123CD", "trecento euro", "nota privatissima"];
const SCHEDA = {
  convocazioni: "| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n| 11:00 | Scarico e montaggio | Service | Ingresso sul retro | furgone AB123CD |\n| 14:30 | Band a leggio | Ugo Prova | Palco | nota privatissima |\n| 17:15 | Prova generale | | Palco | |\n| 20:15 | Apertura porte | | | |\n| 21:00 | Concerto | | | |\n| | Smontaggio | | | |",
  scaletta: "| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n| 1 | Apertura | | |\n| 2 | Neve sul lago | Pia Finta | nota privatissima |\n| 3 | " + (FOTO ? "Valzer di gennaio" : "<img src=x onerror=window.__rotto=1>") + " | | |\n| 4 | Chiamare Ugo 347 111 2233 | | |",
  pasti: "Pranzo: ore 13:00, trattoria in piazza\nCompenso di Ugo: trecento euro\nCena: dopo il concerto", logistica: "Scarico: dal retro\nParcheggio: cortile\nTarga: AB123CD",
};
let COND = [], ACCESO = true, STATO_PORTA = 0, versione = 0, letture = 0, rev = 0; const chiamate = [];
const db = new Db();
/* collaboratori salvati e mail d’invito (lotto 1c): RUB null = database senza la 0166 (o spento), come nelle prove qui sotto */
let RUB = null, MAIL = false, ESITO = { ok: true, inviata: true }; const spedite = [];
const invito = (extra) => ({ id: "33333333-3333-4333-8333-33333333333" + COND.length, email: TOMMASO.email, livello: "guarda", parti: ["palco", "orari", "scaletta"], stato: "invitato", user_id: null, ...extra });
function chi(uid) { return uid === MARTA.id ? MARTA : TOMMASO; }
const testa = () => ({ titolo: db.riga().title, data: "2027-01-16", ora: "21:00", luogo: "Teatro di Montelago", titolare: { nome: MARTA.nome, email: MARTA.email } });
const visto = () => createHash("sha256").update(JSON.stringify(db.riga().data) + rev).digest("hex");   // come cnd_visto: ultimo salvataggio e scheda
const filtro = (x) => JSON.parse(execFileSync("deno", ["run", "--no-check", "--allow-read=" + join(ROOT, "supabase"), join(ROOT, "test/e2e-render/condividi-risposta.ts")], { cwd: ROOT, input: JSON.stringify(x) }).toString());
const senzaTitoli = (d) => { for (const k of ["inviti", "concerti"]) d[k].forEach((v) => { delete v.titolo; delete v.luogo; }); return d; };   // come cnd_miei della 0163
function miei(uid) {
  const io = chi(uid);
  return { ok: true, attivo: ACCESO, inviti: ACCESO ? COND.filter((c) => c.stato === "invitato" && c.email === io.email).map((c) => ({ id: c.id, livello: c.livello, parti: c.parti, ...testa() })) : [],
    concerti: ACCESO ? COND.filter((c) => c.stato === "attivo" && c.user_id === uid).map((c) => ({ id: PID, invito: c.id, livello: c.livello, parti: c.parti, ...testa() })) : [] };
}
function rpc(uid, fn, a) {
  chiamate.push({ uid, fn, a }); const io = chi(uid), mio = uid === MARTA.id;
  if (fn === "cnd_miei") return senzaTitoli(miei(uid));
  if (fn === "cnd_chi") return mio ? { ok: true, attivo: ACCESO, condivisi: COND.slice().reverse().map((c) => ({ ...c, user_id: undefined, nome: c.stato === "attivo" ? chi(c.user_id).nome : null, vede: { id: "V1", numero: 1, nome: "Versione 1" } })) } : { ok: false, errore: "non_trovato" };
  if (fn === "cnd_rubrica") return RUB && mio ? { ok: true, attivo: ACCESO, mail: MAIL, collaboratori: RUB.map((x) => ({ ...x })) } : null;
  if (fn === "cnd_rubrica_salva") { const x = RUB.find((y) => (a.p_id ? y.id === a.p_id : y.email === a.p_email)); if (x) Object.assign(x, { nome: a.p_nome, email: a.p_email, parti: a.p_parti || x.parti }); else RUB.unshift({ id: "r" + (RUB.length + 1), nome: a.p_nome, email: a.p_email, parti: a.p_parti }); return { ok: true, id: x ? x.id : RUB[0].id }; }
  if (fn === "cnd_rubrica_togli") { RUB = RUB.filter((x) => x.id !== a.p_id); return { ok: true }; }
  if (!ACCESO) return { ok: false, errore: "condivisi_spenti" };
  const c = COND.find((x) => x.id === a.p_id);
  if (fn === "cnd_invita") { if (a.p_email === MARTA.email) return { ok: false, errore: "sei_tu" }; if (a.p_visto !== visto()) return { ok: false, errore: "versione_cambiata" }; const n = invito({ email: a.p_email, parti: a.p_parti }); COND.push(n); return { ok: true, id: n.id }; }
  if (fn === "cnd_cambia") { if (a.p_visto !== visto()) return { ok: false, errore: "versione_cambiata" }; c.parti = a.p_parti; versione++; return { ok: true }; }
  if (fn === "cnd_togli") { c.stato = "tolto"; return { ok: true, link_attivi: 1, inviti_aperti: 0 }; }
  if (fn === "cnd_rispondi") { if (!c) return { ok: false, errore: "non_trovato" }; if (c.email !== io.email) return { ok: false, errore: "altro_indirizzo" }; c.stato = a.p_si ? "attivo" : "rifiutato"; c.user_id = uid; return { ok: true, progetto: a.p_si ? PID : null }; }
  if (fn === "cnd_esci") { COND.filter((x) => x.user_id === uid && x.stato === "attivo").forEach((x) => { x.stato = "uscito"; }); return { ok: true }; }
  return null;
}
function porta(uid, q) {
  letture++; if (STATO_PORTA) return [STATO_PORTA, { error: "x" }];
  if (q.miei) return [200, filtro({ miei: miei(uid) })];
  const c = COND.find((x) => x.stato === "attivo" && x.user_id === uid), parti = q.prova ? (uid === MARTA.id ? q.prova : null) : c && c.parti;
  if (!ACCESO || !parti || q.progetto !== PID) return [404, { error: "non_trovato" }];
  const segno = (versione + 1).toString(16).padStart(64, "0"); if (q.segno === segno) return [200, { segno, uguale: true }];
  const doc = db.riga().data, dati = { titolo: db.riga().title, documento: doc, eventi: { [doc.active]: { data: "2027-01-16", ora: "21:00", luogo: "Teatro di Montelago" } }, planimetria: null, ancora: doc.active, ancora_gruppo: null, parti, livello: "guarda", titolare: { nome: MARTA.nome, email: MARTA.email }, sezioni: SCHEDA, visto: q.prova ? visto() : undefined, scaletta_note: parti.includes("note") };
  return [200, filtro({ dati, segno, nascoste: !!q.prova })];
}
const CORS = { "access-control-allow-origin": "https://stageplot.it", "access-control-allow-headers": "authorization,apikey,content-type,x-client-info" };
const browser = await pw[process.env.PW_BROWSER || "chromium"].launch(), errori = [];
async function contesto(utente, telefono) {
  const ctx = await browser.newContext({ viewport: telefono ? { width: 390, height: 844 } : { width: 1440, height: 900 }, deviceScaleFactor: FOTO ? 2 : 1, isMobile: !!telefono, hasTouch: !!telefono, serviceWorkers: "block", locale: "it-IT", timezoneId: "Europe/Rome" });
  await ctx.exposeFunction("__dbRun", (st, sc) => { const s = JSON.parse(st); return db.run(s, sc); });
  await ctx.exposeFunction("__cndRpc", (uid, fn, a) => rpc(uid, fn, JSON.parse(a)));
  const chi = { io: utente || TOMMASO }; ctx.entra = (u) => { chi.io = u; };   // lo stesso browser, un altro account
  const finto = () => { const io = chi.io; return FINTO_JS.replace(/var USER=\{.*?\};/, "var USER=" + JSON.stringify({ id: io.id, email: io.email }) + ";").replace(/rpc:function\(fn, args\)\{.*?error:null\}\); \}/,
    "rpc:function(fn,a){ if(/^cnd_/.test(fn)) return window.__cndRpc(USER.id,fn,JSON.stringify(a||{})).then(function(d){ return {data:d,error:null}; }); return Promise.resolve({data:null,error:null}); }"); };
  if (!finto().includes("__cndRpc")) throw new Error("la rete finta non si aggancia: è cambiato FINTO_JS");
  await ctx.route("**/*", async (r) => {
    const u = new URL(r.request().url());
    if (u.pathname.endsWith("/condiviso-leggi")) { if (r.request().method() === "OPTIONS") return r.fulfill({ status: 200, headers: CORS, body: "ok" }); if (STATO_PORTA < 0) return r.abort(); const [st, d] = porta(chi.io.id, JSON.parse(r.request().postData())); return r.fulfill({ status: st, headers: CORS, contentType: "application/json", body: JSON.stringify(d) }); }
    if (u.pathname.endsWith("/condiviso-invita")) { if (r.request().method() === "OPTIONS") return r.fulfill({ status: 200, headers: CORS, body: "ok" }); const q = JSON.parse(r.request().postData()); spedite.push(q); const d = q.basta ? { ok: true } : ESITO.inviata ? { ...ESITO, email: TOMMASO.email } : ESITO; return r.fulfill({ status: 200, headers: CORS, contentType: "application/json", body: JSON.stringify(d) }); }
    if (u.hostname !== "stageplot.it") return r.abort();
    if (u.pathname === "/vendor/supabase.min.js") return r.fulfill({ status: 200, contentType: "text/javascript", body: finto() });
    let f = join(ROOT, decodeURIComponent(u.pathname)); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
    if (!existsSync(f)) return r.fulfill({ status: 404, body: "" });
    r.fulfill({ status: 200, contentType: T[extname(f)] || "application/octet-stream", body: readFileSync(f) });
  });
  await ctx.addInitScript((dentro) => { try { localStorage.setItem("sp_welcome", "1"); localStorage.setItem("sp_onboarded", "1"); if (dentro && !sessionStorage.getItem("__gia")) { localStorage.setItem("sb-vsodplqkuvnsdiikvmjb-auth-token", "x"); sessionStorage.setItem("__gia", "1"); } } catch (e) { /* */ } }, !!utente);
  return ctx;
}
async function pagina(ctx, url) {
  const p = await ctx.newPage(); p.on("pageerror", (e) => errori.push(e.message)); p.on("dialog", (d) => { errori.push("dialogo: " + d.message()); d.dismiss(); });
  await p.goto("https://stageplot.it" + url, { waitUntil: "load" }); await p.waitForFunction(() => window.__appPronta === true, null, { timeout: 60000 }); return p;
}
const foto = async (p, n) => { if (FOTO) { await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(500); await p.screenshot({ path: join(FOTO, n + ".png") }); } };
const testo = (p, s) => p.locator(s).innerText();
const largo = (p, s) => p.evaluate((q) => { const r = document.querySelector(q); return [...r.querySelectorAll("*"), r].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== "visible" && !e.closest("svg") && e.clientWidth).map((e) => e.className + ": " + e.textContent.slice(0, 40)); }, s);

/* il palco: la dimostrazione dell'app, senza niente di vero */
{ const c = await contesto(null), p = await pagina(c, "/app/?demo=1"); const doc = await p.evaluate(() => { state.titolo = "Note d’inverno"; state.evDate = "2027-01-16"; state.luogo = "Teatro di Montelago"; return JSON.parse(docToJSON()); }); db.seed("Note d’inverno"); db.riga().user_id = MARTA.id; db.riga().data = doc; await c.close(); }
const apri = async (p) => { await p.evaluate((id) => new Promise((ok) => window.__cloud.open(id, ok, true)), PID); await p.waitForFunction((id) => window.__cloud.currentId() === id, PID); };

for (const tel of [false, true]) {
  const D = tel ? "telefono" : "computer"; console.log(D); COND = []; ACCESO = true; STATO_PORTA = 0; versione = 0; chiamate.length = 0;
  /* ── il titolare ── */
  const cm = await contesto(MARTA, tel), m = await pagina(cm, "/app/"); await apri(m); await m.waitForFunction(() => CND.attivo === true);
  await m.evaluate(() => document.getElementById("bShare").click()); await m.waitForSelector("#cndPan .cnd-ck"); await m.waitForFunction(() => /Ancora nessuno/.test(document.getElementById("cndPan").innerText));
  prova(D + ": Condividi apre il pannello, non la finestra del link", await m.evaluate(() => document.getElementById("shareModal").hidden));
  prova(D + ": di serie palco, orari e scaletta", (await m.evaluate(() => [...document.querySelectorAll("#cndPan input:checked")].map((x) => x.value).join())) === "palco,orari,scaletta");
  prova(D + ": «Propone» non c'è", !/Propone/.test(await testo(m, "#cndPan")));
  await m.fill("#cndMail", "tommaso.riva@example.com"); prova(D + ": «Prova come Tommaso»", /Prova come Tommaso/.test(await testo(m, "#cndPan"))); await foto(m, `01 Condividi con, ${D}`);
  prova(D + ": il segnaposto dell'indirizzo si legge intero", await m.evaluate(() => { const i = document.getElementById("cndMail"), v = i.value, c = document.createElement("canvas").getContext("2d"); c.font = "400 14px Barlow"; return c.measureText(i.placeholder).width <= i.clientWidth - 18; }));
  if (!tel) {
    const mis = () => m.evaluate(() => { const s = document.getElementById("svg").getBoundingClientRect(), p = document.getElementById("cndPan"), k = s.width / vb.w; return { destra: s.left + (state.stage.w - vb.x) * k, sinistra: s.left - vb.x * k, tela: s.right, pan: p ? p.getBoundingClientRect().left : null, vb: [vb.x, vb.y, vb.w, vb.h].map(Math.round).join() }; });
    const a = await mis(); prova(D + ": il palco sta tutto accanto al pannello", a.destra <= a.pan && a.sinistra >= 0 && a.tela <= a.pan + 1, JSON.stringify(a));
    await m.evaluate(() => { cndPanChiudi(); vb.x = 100; vb.y = 50; vb.w = 700; vb.h = 500; vistaUtente = true; render(); }); const b = await mis();
    await m.evaluate(() => cndApri()); const c = await mis(); await m.evaluate(() => cndPanChiudi()); const d = await mis();
    prova(D + ": chiuso il pannello torna la vista di prima", c.vb !== b.vb && d.vb === b.vb && d.tela === b.tela, [b.vb, c.vb, d.vb].join(" / ")); await m.evaluate(() => cndApri()); await m.waitForFunction(() => /Ancora nessuno/.test(document.getElementById("cndPan").innerText)); await m.fill("#cndMail", "tommaso.riva@example.com");
  }
  prova(D + ": niente testo tagliato nel pannello", !(await largo(m, "#cndPan")).length, (await largo(m, "#cndPan")).join(" | "));
  await m.click("#cndInvitaB"); await m.waitForSelector("#cndFrame"); prova(D + ": Invita passa dall'anteprima, l'invito non è partito", !chiamate.some((c) => c.fn === "cnd_invita"));
  const f = m.frameLocator("#cndFrame"); await f.locator(".cnd-tb button").first().waitFor({ timeout: 60000 }); await m.waitForSelector("#cndProvaPie [data-cnd=avanti]"); await m.waitForTimeout(1500); await foto(m, `02 Prova come, palco, ${D}`);
  prova(D + ": nel riquadro niente «Esci»", !(await f.locator("#cndVista").innerText()).includes("Esci dal concerto"));
  await m.click("#cndProvaPie [data-cnd=avanti]"); await m.waitForFunction(() => CND.R.scheda === "orari"); prova(D + ": conta le cose nascoste", /cos[ae] non si mostra/.test(await testo(m, "#cndProvaPie")), await testo(m, "#cndProvaPie")); prova(D + ": a nomi spenti dice di controllare i nomi scritti a mano", /può contenere nomi/.test(await testo(m, "#cndProvaPie"))); await foto(m, `03 Prova come, orari, ${D}`);
  /* si torna sulla pagina, il riquadro rilegge e la scheda è cambiata: quello che si era guardato non vale più. Se non è cambiato niente, vale */
  const riletta = async () => { const n = letture; await f.locator("body").evaluate(() => cndVistaLeggi()); while (letture === n) await m.waitForTimeout(50); await f.locator("body").evaluate(() => new Promise((ok) => { const g = () => CND.V.inVolo ? setTimeout(g, 30) : setTimeout(ok, 60); g(); })); return m.evaluate(() => Object.keys(CND.R.viste).sort().join()); };
  prova(D + ": riletta uguale, resta guardata", (await riletta()) === "orari,palco"); rev++; prova(D + ": cambiata mentre si guarda, si ricomincia", (await riletta()) === "orari" && !(await m.locator("#cndProvaPie [data-cnd=finito]").count())); await m.click("#cndProvaPie [data-cnd=avanti]"); await m.waitForFunction(() => CND.R.scheda === "palco");
  prova(D + ": prima dell'ultima scheda non si invita", !(await m.locator("#cndProvaPie [data-cnd=finito]").count()));
  await m.click("#cndProvaPie [data-cnd=avanti]"); await m.waitForSelector("#cndProvaPie [data-cnd=finito]"); await m.click("#cndProvaPie [data-cnd=finito]"); await m.waitForSelector("#cndTesto");
  const inv = chiamate.find((c) => c.fn === "cnd_invita"); prova(D + ": invito con Guarda e le tre parti", inv && inv.a.p_livello === "guarda" && inv.a.p_parti.join() === "palco,orari,scaletta" && inv.a.p_email === TOMMASO.email, JSON.stringify(inv));
  const msg = await m.inputValue("#cndTesto"); prova(D + ": il messaggio ha link e indirizzo Google, non il titolo", msg.includes("https://stageplot.it/app/?invito=" + COND[0].id) && msg.includes("account Google") && msg.includes(TOMMASO.email) && !msg.includes("inverno"), msg);
  await m.waitForFunction(() => /non ha ancora accettato/.test(document.getElementById("cndPan").innerText)); await foto(m, `04 Invito pronto, ${D}`);

  /* ── chi è invitato ── */
  const c0 = await contesto(null, tel), p0 = await pagina(c0, "/app/?invito=" + COND[0].id); await p0.waitForSelector("#cndInvito [data-cnd=entra]", { timeout: 40000 });
  const t0 = await testo(p0, "#cndInvito"); prova(D + ": senza accesso dice l'account Google e niente del concerto", /account Google/.test(t0) && !/inverno|Marta/.test(t0), t0); await foto(p0, `05 Invito senza accesso, ${D}`); await c0.close();
  const ct = await contesto(TOMMASO, tel), t = await pagina(ct, "/app/?invito=" + COND[0].id); await t.waitForSelector("#cndInvito [data-cnd=accetta]"); await foto(t, `06 Invito ricevuto, ${D}`);
  prova(D + ": invito, niente testo tagliato", !(await largo(t, "#cndInvito")).length, (await largo(t, "#cndInvito")).join(" | "));
  /* il titolo dell'invito passa dal filtro; se la porta non risponde si legge «Concerto», mai il titolo grezzo */
  const titoloVero = db.riga().title; prova(D + ": l'invito dice il titolo e il luogo", (await testo(t, "#cndInvito")).includes(titoloVero) && /Montelago/.test(await testo(t, "#cndInvito")), await testo(t, "#cndInvito"));
  for (const [tit, st] of [["Gala budget 3000", 0], [titoloVero, 503]]) {
    db.riga().title = tit; STATO_PORTA = st; await t.evaluate(() => { CND.I.stato = "attesa"; cndInvitoDisegna(); cndInvitoLeggi(); }); await t.waitForSelector("#cndInvito [data-cnd=accetta]"); const ti = await testo(t, "#cndInvito");
    prova(D + ": titolo dell'invito, " + (st ? "porta giù" : "riservato") + " = «Concerto»", /Concerto/.test(ti) && !ti.includes(tit) && !/3000/.test(await t.evaluate(() => document.documentElement.innerText)), ti);
  }
  db.riga().title = titoloVero; STATO_PORTA = 0;
  prova(D + ": aprire l'invito non lo accetta", COND[0].stato === "invitato");
  const prima = await t.evaluate(() => JSON.stringify(Object.keys(localStorage).sort()));
  await t.click("#cndInvito [data-cnd=accetta]"); await t.waitForURL(/condiviso=/); await t.waitForSelector("#cndVista .cnd-tb button", { timeout: 60000 }); await t.waitForFunction(() => state.items.length > 3); await t.waitForTimeout(1500); await foto(t, `07 Concerto condiviso, palco, ${D}`);
  prova(D + ": il palco sta fra la testa e il piè", await t.evaluate(() => { const a = document.querySelector("main").getBoundingClientRect(), h = document.querySelector("#cndVista .cnd-tb").getBoundingClientRect(), f = document.querySelector("#cndVista .cnd-ft").getBoundingClientRect(); return Math.abs(a.top - h.bottom) < 2 && Math.abs(a.bottom - f.top) < 2; }));
  /* nomi sul palco: la stessa soglia dell'editor e del link pubblico (sotto 30 px al metro spariscono), e ingrandendo tornano */
  const nomi = await t.evaluate(() => { const v = { ppm: svg.clientWidth / vb.w * 100, via: svg.classList.contains("names-hidden"), et: state.items.map((i) => i.label) }; const o = { ...vb }; vb.x = 200; vb.y = 200; vb.w = 500; vb.h = 500 * svg.clientHeight / svg.clientWidth; render(); v.vicino = svg.classList.contains("names-hidden"); vb.x = o.x; vb.y = o.y; vb.w = o.w; vb.h = o.h; render(); return v; });
  prova(D + ": nomi del palco con la soglia di questa vista", nomi.via === nomi.ppm < 24 && !nomi.vicino, JSON.stringify(nomi)); console.log("   px al metro: " + nomi.ppm.toFixed(1));
  prova(D + ": «Voce lead», «DI piano» e «GT amp» restano", ["Voce lead", "DI piano", "GT amp"].every((x) => nomi.et.includes(x)), nomi.et.join(" | "));
  await t.click("#cndVista [data-v=orari]"); await foto(t, `08 Concerto condiviso, orari, ${D}`); const or = await testo(t, "#cndVista"); prova(D + ": orari in chiaro, nomi no", /Band a leggio/.test(or) && /da chiarire/.test(or) && !/Ugo/.test(or), or);
  await t.click("#cndVista [data-v=scaletta]"); await foto(t, `09 Concerto condiviso, scaletta, ${D}`);
  const tutto = await t.evaluate(() => document.documentElement.innerText + JSON.stringify(state) + JSON.stringify(CND.V.dati)); prova(D + ": nessun dato riservato in pagina", !SEGRETI.some((s) => tutto.includes(s)), SEGRETI.filter((s) => tutto.includes(s)));
  prova(D + ": un titolo con HTML resta testo (14)", await t.evaluate(() => !window.__rotto && !document.querySelector("#cndVista .cnd-c img")));
  prova(D + ": niente nello spazio locale (9)", await t.evaluate((k) => JSON.stringify(Object.keys(localStorage).sort()) === k && !JSON.stringify({ ...localStorage, ...sessionStorage }).includes("inverno"), prima), await t.evaluate(() => Object.keys(localStorage).join()));
  prova(D + ": sola lettura, niente salvataggi", await t.evaluate(() => { state.titolo += "x"; try { save(); } catch (e) { /* */ } const d = window.__cloud.currentId(); state.titolo = state.titolo.slice(0, -1); return d === null; }));
  /* rinfresco, rete assente, dati vecchi */
  db.riga().title = "Note d’inverno, seconda sera"; versione++; await t.evaluate(() => cndVistaLeggi()); await t.waitForFunction(() => /seconda sera/.test(document.querySelector("#cndVista h1").textContent)); prova(D + ": un cambio arriva da solo", true);
  STATO_PORTA = -1; await t.evaluate(() => cndVistaLeggi()); await t.waitForFunction(() => /Dati delle/.test(document.getElementById("cndFresco").textContent)); prova(D + ": senza rete il concerto resta, con l'ora dei dati", /Neve sul lago/.test(await testo(t, "#cndVista")));
  STATO_PORTA = 429; await t.evaluate(() => cndVistaLeggi()); await t.waitForFunction(() => !CND.V.inVolo); prova(D + ": 429 non svuota", /Neve sul lago/.test(await testo(t, "#cndVista")));
  await t.evaluate(() => { CND.V.ricevuti -= 13 * 3600e3; cndVistaRitorno(); }); await t.waitForFunction(() => !CND.V.dati && !CND.V.inVolo); prova(D + ": dopo dodici ore non si mostra più niente", !/Neve|inverno/.test(await t.evaluate(() => document.body.innerText + JSON.stringify(state))));
  STATO_PORTA = 0; await t.evaluate(() => { CND.V.stato = "attesa"; cndVistaLeggi(); }); await t.waitForFunction(() => !!CND.V.dati); prova(D + ": torna la rete, torna il concerto", true);
  const nomiVia = () => t.evaluate(() => [svg.classList.contains("names-hidden"), !!document.querySelector(".cnd-zoom") && getComputedStyle(document.querySelector(".cnd-zoom")).display !== "none", [...svg.querySelectorAll("#layLbl .lbl.sub")].filter((e) => / m · h/.test(e.textContent)).map((e) => getComputedStyle(e).display !== "none").join("+")].join());
  prova(D + ": sul palco di 12 m i nomi e la misura della pedana si leggono", (await nomiVia()) === "false,false,true", await nomiVia());
  await t.evaluate(() => { window.__w = state.stage.w; vb.w *= 2; aggiornaNomiZoom(); if (svg.clientWidth / vb.w * 100 >= 24) { vb.w *= 3; aggiornaNomiZoom(); } }); prova(D + ": quando i nomi sono nascosti lo sono anche le misure delle pedane, e si dice di ingrandire", (await nomiVia()) === "true,true,false", await nomiVia()); await t.evaluate(() => fit());
  /* la domanda «Uscire?» aperta mentre cambia l'account: si chiude da sola e non parte niente */
  { const q0 = chiamate.length; await t.evaluate(() => { CND.uid = cndUtente().id; cndEsci(); }); await t.waitForFunction(() => CND.domanda === true); await t.evaluate((id) => cndAccount("99999999-9999-4999-8999-999999999999"), 0); await t.waitForFunction(() => CND.domanda === false);
    prova(D + ": domanda aperta e cambio di account, si chiude e non esce nessuno", !chiamate.slice(q0).some((c) => c.fn === "cnd_esci") && !(await t.evaluate(() => /Uscire da/.test(document.body.innerText)))); await t.evaluate((id) => cndAccount(id), TOMMASO.id); await t.waitForFunction(() => !!CND.V.dati && !CND.V.inVolo); }
  /* cambio di account senza uscire, con la rete che manca: il concerto dell'altro sparisce subito */
  STATO_PORTA = -1; prova(D + ": cambio di account, si svuota subito", await t.evaluate((id) => { cndAccount("99999999-9999-4999-8999-999999999999"); const v = !CND.V.dati && !/Neve|inverno/.test(document.body.innerText + JSON.stringify(state) + document.title); cndAccount(id); return v; }, TOMMASO.id));
  STATO_PORTA = 0; await t.evaluate(() => cndVistaLeggi()); await t.waitForFunction(() => !!CND.V.dati); prova(D + ": il titolo della pagina non dice il concerto", !/inverno/.test(await t.title()), await t.title());
  const tr = await pagina(ct, "/app/?condiviso=abc"); await tr.waitForFunction(() => /non è completo/.test(document.body.innerText), null, { timeout: 40000 }).then(() => 0, () => 0); prova(D + ": link copiato a metà, si dice e resta l'editor", await tr.evaluate(() => /non è completo/.test(document.body.innerText) && !document.documentElement.classList.contains("view-attesa") && !window.__consultMode && !location.search)); await tr.close();
  /* il link dell'invito riporta al concerto; l'elenco */
  const t2 = await pagina(ct, "/app/?invito=" + COND[0].id); await t2.waitForURL(/condiviso=/, { timeout: 40000 }); prova(D + ": il link dell'invito riporta al concerto", true); await t2.close();
  const te = await pagina(ct, "/app/"); await te.waitForFunction(() => CND.miei && CND.miei.concerti.length); await te.evaluate(() => { CND.conMe = true; document.getElementById("bCloud").click(); }); await te.waitForSelector("#cndEle a"); await foto(te, `10 Condivisi con me, ${D}`); prova(D + ": elenco", /di Marta Conti/.test(await testo(te, "#cndEle"))); prova(D + ": «Apri» alto quanto «Esci» e sullo stesso bordo destro", await te.evaluate(() => { const a = document.querySelector("#cndEle .cloudApri").getBoundingClientRect(), e = document.getElementById("cloudSignout").getBoundingClientRect(); return Math.abs(a.height - e.height) < 1 && Math.abs(a.right - e.right) < 1; })); prova(D + ": «Apri» sta sulla riga del titolo, niente seconda riga di comandi", await te.evaluate(() => { const r = document.querySelector("#cndEle .cloudRiga"), t = r.querySelector(".cloudTesto").getBoundingClientRect(), b = r.querySelector(".cloudApri").getBoundingClientRect(); return b.top < t.bottom && b.bottom > t.top && b.left >= t.right - 1; })); await te.close();
  /* il titolare vede chi c'è e toglie */
  await m.evaluate(() => { CND.P.pronto = null; cndChi(); }); await m.waitForFunction(() => /Tommaso Riva/.test(document.getElementById("cndPan").innerText)); await m.click("#cndPan [data-cnd=apriRiga]"); await foto(m, `11 Chi ha accesso, ${D}`);
  await m.check("#cndPan input[data-dove=riga][value=pasti]"); await m.click("#cndPan [data-cnd=salvaRiga]"); await m.waitForSelector("#cndFrame"); prova(D + ": l'anteprima delle parti nuove usa la versione dell'invito", (await m.getAttribute("#cndFrame", "src")).includes("&come=" + COND[0].id)); prova(D + ": aggiungere i pasti passa dall'anteprima", !chiamate.some((c) => c.fn === "cnd_cambia"));
  for (let i = 0; i < 6 && !(await m.locator("#cndProvaPie [data-cnd=finito]").count()); i++) { await m.waitForSelector("#cndProvaPie [data-cnd=avanti], #cndProvaPie [data-cnd=finito]", { timeout: 60000 }); if (await m.locator("#cndProvaPie [data-cnd=avanti]").count()) await m.click("#cndProvaPie [data-cnd=avanti]"); await m.waitForTimeout(150); }
  await foto(m, `12 Prova come, pasti, ${D}`); await m.click("#cndProvaPie [data-cnd=finito]"); await m.waitForFunction(() => !CND.P.busy && CND.P.aperta === null); prova(D + ": parti cambiate", COND[0].parti.includes("pasti"));
  await m.waitForFunction(() => /Vede .*pasti/.test(document.getElementById("cndPan").innerText)); await m.click("#cndPan [data-cnd=apriRiga]"); await m.click("#cndPan [data-cnd=togli]"); await m.waitForSelector("#confirmModal:not([hidden])"); await foto(m, `13 Togli, ${D}`);
  prova(D + ": la conferma sta sopra il pannello", await m.evaluate(() => { const b = [...document.querySelectorAll("#confirmModal button")].find((x) => /Togli/.test(x.textContent)), r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }));
  await m.locator("#confirmModal button", { hasText: "Togli l’accesso" }).click(); await m.waitForFunction(() => /link da guardare di questo progetto è ancora acceso/.test(document.getElementById("cndPan").innerText)); prova(D + ": dopo Togli avvisa del link acceso (5)", COND[0].stato === "tolto");
  await t.evaluate(() => cndVistaLeggi()); await t.waitForFunction(() => CND.V.stato === "via"); prova(D + ": tolto, la pagina aperta si svuota (5)", !/Neve|inverno|Marta/.test(await t.evaluate(() => document.body.innerText + JSON.stringify(state) + document.title))); await foto(t, `14 Accesso tolto, ${D}`);
  /* account diverso */
  COND.push(invito({ email: "altra.persona@example.com" })); const ta = await pagina(ct, "/app/?invito=" + COND[1].id); await ta.waitForFunction(() => /altro indirizzo Google/.test(document.getElementById("cndInvito").innerText)); const ia = await testo(ta, "#cndInvito"); prova(D + ": altro indirizzo, non dice il concerto né chi invita", !/inverno|Marta/.test(ia), ia); await foto(ta, `15 Altro indirizzo, ${D}`); await ta.close();
  /* si è guardato tutto e invitato il primo; intanto la scheda cambia: il secondo invito non parte, si guarda di nuovo */
  const quantiPrima = COND.length, primaVisto = visto(); rev++; await m.evaluate(() => { const k = cndChiave(CND.P.id, ["palco", "orari", "scaletta"]); window.__v = CND.viste[k]; CND.P.parti = ["palco", "orari", "scaletta"]; CND.P.email = "x.y@example.com"; cndInvita(); });
  await m.waitForSelector("#cndFrame"); const uv = chiamate.filter((c) => c.fn === "cnd_invita").at(-1); prova(D + ": la scheda è cambiata dopo la prova, il secondo invitato non parte e si guarda di nuovo", (await m.evaluate(() => window.__v)) === primaVisto && uv.a.p_visto === primaVisto && COND.length === quantiPrima, JSON.stringify(uv.a));
  await m.evaluate(() => { cndProvaChiudi(); CND.P.email = ""; cndPanDisegna(); });
  const quanti = chiamate.length; prova(D + ": cambia il progetto sotto, il pannello si chiude e niente parte", await m.evaluate(() => { const P = CND.P, e = window.__docEpoch; P.email = "x.y@example.com"; bumpDocumentEpoch(); const chiuso = !CND.P && !document.getElementById("cndPan"); CND.P = P; cndInvita(); const fermo = !CND.P; window.__docEpoch = e; return chiuso && fermo; }) && !chiamate.slice(quanti).some((c) => c.fn === "cnd_invita"));
  await m.evaluate(() => cndApri()); await m.waitForFunction(() => CND.P && CND.P.lista);
  /* dal pannello al link di sempre */
  await m.click("#cndPan [data-cnd=link]"); prova(D + ": «Apri il link» apre la finestra di sempre", await m.evaluate(() => !document.getElementById("shareModal").hidden && !document.getElementById("cndPan")));
  /* tema scuro */
  if (FOTO) { COND.push(invito({ stato: "attivo", user_id: TOMMASO.id })); const s = await pagina(ct, "/app/?condiviso=" + PID); await s.waitForSelector("#cndVista [data-v=orari]"); await s.evaluate(() => document.body.classList.add("dark")); await s.click("#cndVista [data-v=orari]"); await foto(s, `16 Scuro, orari, ${D}`); await s.close(); await m.evaluate(() => { document.body.classList.add("dark"); document.getElementById("shareModal").hidden = true; cndApri(); }); await m.waitForSelector("#cndPan .cnd-ck"); await m.waitForTimeout(400); await foto(m, `17 Scuro, condividi, ${D}`); }
  await ct.close(); await cm.close();
  db.riga().title = "Note d’inverno";
}

/* ── collaboratori salvati e mail d’invito ── */
for (const tel of [false, true]) {
  const D = tel ? "telefono" : "computer"; console.log("inviti, " + D); COND = []; ACCESO = true; RUB = []; MAIL = true; ESITO = { ok: true, inviata: true }; chiamate.length = 0; spedite.length = 0;
  const c = await contesto(MARTA, tel), m = await pagina(c, "/app/"); await apri(m); await m.waitForFunction(() => CND.attivo === true);
  await m.evaluate(() => document.getElementById("bShare").click()); await m.waitForFunction(() => CND.P && CND.P.rubrica && CND.P.lista);
  const invita = async () => { await m.click("#cndInvitaB"); await m.waitForSelector("#cndFrame, .cnd-pronto"); if (!(await m.locator("#cndFrame").count())) return;   /* anteprima già guardata per queste parti: invita subito */ for (let i = 0; i < 8 && !(await m.locator("#cndProvaPie [data-cnd=finito]").count()); i++) { await m.waitForSelector("#cndProvaPie [data-cnd=avanti], #cndProvaPie [data-cnd=finito]", { timeout: 60000 }); if (await m.locator("#cndProvaPie [data-cnd=avanti]").count()) await m.click("#cndProvaPie [data-cnd=avanti]"); await m.waitForTimeout(150); } await m.click("#cndProvaPie [data-cnd=finito]"); await m.waitForSelector("#cndTesto"); };
  /* prima volta: il nome, poi l'indirizzo */
  await m.fill("#cndMail", "Tommaso"); await m.click("#cndSugg [data-cnd=nuovoNome]"); await m.fill("#cndMail", TOMMASO.email); prova(D + ": il nome scritto passa nel campo del nome", (await m.inputValue("#cndNome")) === "Tommaso"); prova(D + ": scritto l'indirizzo, «Ora scrivi il suo indirizzo» sparisce", !/Ora scrivi/.test(await testo(m, "#cndPan")));
  prova(D + ": mentre si scrive il cursore resta nel campo", await m.evaluate(() => document.activeElement && document.activeElement.id === "cndMail")); await foto(m, `20 Nuovo collaboratore, ${D}`);
  await m.check("#cndPan input[data-dove=nuovo][value=pasti]"); await m.click("#cndSugg [data-cnd=salvaNuovo]"); await m.waitForFunction(() => CND.P.rubrica.length === 1);
  prova(D + ": «Salva collaboratore» salva nome, indirizzo e parti, senza invitare", RUB[0].nome === "Tommaso" && RUB[0].email === TOMMASO.email && RUB[0].parti.includes("pasti") && !chiamate.some((x) => x.fn === "cnd_invita") && !spedite.length, JSON.stringify(RUB));
  /* poi un tocco */
  await m.evaluate(() => { CND.P.email = ""; CND.P.parti = ["palco"]; CND.P.msg = ""; cndPanDisegna(); }); await m.waitForSelector("#cndSugg [data-cnd=scegli]"); await foto(m, `21 Suggerimenti, ${D}`);
  await m.click("#cndSugg [data-cnd=scegli]"); prova(D + ": un tocco mette l'indirizzo e le parti dell'ultima volta", (await m.inputValue("#cndMail")) === TOMMASO.email && (await m.locator("#cndPan input[data-dove=nuovo][value=pasti]").isChecked()));
  await invita(); await m.waitForFunction(() => /Inviata a/.test(document.getElementById("cndPan").innerText));
  prova(D + ": un clic su Invita crea l'invito e fa partire la mail", chiamate.filter((x) => x.fn === "cnd_invita").length === 1 && spedite.length === 1 && spedite[0].invito === COND[0].id && spedite[0].lingua === "it", JSON.stringify(spedite));
  prova(D + ": dopo l'invito le caselle restano quelle scelte", await m.locator("#cndPan input[data-dove=nuovo][value=pasti]").isChecked());
  const tx = await m.evaluate(() => { const t = document.getElementById("cndTesto"); return { alto: t.clientHeight, pieno: t.scrollHeight, su: t.scrollTop }; }); prova(D + ": il messaggio si legge dalla prima riga, tutto", tx.su === 0 && tx.pieno <= tx.alto + 1, JSON.stringify(tx));
  prova(D + ": inviti, niente testo tagliato", !(await largo(m, "#cndPan")).length, (await largo(m, "#cndPan")).join(" | ")); await m.locator(".cnd-pronto").scrollIntoViewIfNeeded(); await foto(m, `22 Inviata, ${D}`);
  /* rimanda, e la mail che non parte: l'invito resta */
  ESITO = { ok: true, inviata: false, motivo: "presto" }; await m.waitForFunction(() => CND.P.lista.length === 1); await m.click("#cndPan [data-cnd=apriRiga]"); await m.click("#cndPan [data-cnd=rimanda]"); await m.waitForFunction(() => /fra dieci minuti/.test(document.getElementById("cndPan").innerText)); prova(D + ": «Rimanda la mail» dice perché no", spedite.length === 2 && COND[0].stato === "invitato"); await foto(m, `23 Rimanda, ${D}`);
  ESITO = { ok: true, inviata: false, motivo: "destinatario" }; await m.evaluate(() => { CND.P.email = "altra.persona@example.com"; CND.P.pronto = null; CND.P.msg = ""; cndPanDisegna(); }); await invita(); await m.waitForFunction(() => /non è partita/.test(document.getElementById("cndPan").innerText));
  prova(D + ": la mail non parte, l'invito resta e si manda a mano", COND.length === 2 && COND[1].stato === "invitato" && /L’invito vale lo stesso/.test(await testo(m, "#cndPan")) && !!(await m.locator("#cndPan [data-cnd=copiaTesto]").count())); await m.locator(".cnd-pronto").scrollIntoViewIfNeeded(); await foto(m, `24 Non partita, ${D}`);
  /* correggi e cancella */
  await m.click("#cndPan [data-cnd=gest]"); await m.click("#cndPan [data-cnd=correggi]"); await m.fill("#cndCorrNome", "Tommaso R."); await m.locator("#cndCorrNome").scrollIntoViewIfNeeded(); await foto(m, `25 Correggi, ${D}`); await m.click("#cndPan [data-cnd=corrSalva]"); await m.waitForFunction(() => !CND.P.corr && CND.P.rubrica[0].nome === "Tommaso R."); prova(D + ": il nome si corregge", RUB[0].nome === "Tommaso R.");
  await m.click("#cndPan [data-cnd=cancella]"); await m.waitForSelector("#confirmModal:not([hidden])"); await m.locator("#confirmModal button", { hasText: "Cancella" }).click(); await m.waitForFunction(() => CND.P.rubrica.length === 0); prova(D + ": si cancella, e l'accesso resta", RUB.length === 0 && COND[0].stato === "invitato");
  await c.close();
  /* «Non scrivermi più», senza account */
  const cb = await contesto(null, tel); spedite.length = 0; const b = await pagina(cb, "/app/?basta=" + "ab".repeat(64)); await b.waitForSelector("#cndBasta [data-cnd=basta]", { timeout: 40000 });
  prova(D + ": aprire «Non scrivermi più» non blocca niente e il codice sparisce dall'indirizzo", !spedite.length && !(await b.evaluate(() => location.search))); await foto(b, `26 Non scrivermi, ${D}`);
  await b.click("#cndBasta [data-cnd=basta]"); await b.waitForFunction(() => /Fatto/.test(document.getElementById("cndBasta").innerText)); prova(D + ": il tocco conferma", spedite.length === 1 && spedite[0].basta === "ab".repeat(64)); await foto(b, `27 Non scrivermi, fatto, ${D}`); await cb.close();
}
RUB = null; MAIL = false;
/* DUE ACCOUNT NELLO STESSO BROWSER: esce il titolare, entra il collaboratore, poi torna il titolare */
{ ACCESO = true; STATO_PORTA = 0; COND = [invito({ stato: "attivo", user_id: TOMMASO.id })]; const c = await contesto(MARTA), tutto = (p) => p.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.body.innerText, state])), dopo = (x) => SEGRETI.concat("Ugo Prova").filter((q) => x.includes(q)).join(", ");
  const m = await pagina(c, "/app/"); await apri(m); await m.evaluate(() => new Promise((ok) => window.__cloud.condivisi.esciPoi(ok))); const uscito = await tutto(m); prova("stesso browser: uscito il titolare, non resta il suo concerto", !/inverno|Montelago/.test(uscito) && !dopo(uscito), dopo(uscito)); await m.close();
  c.entra(TOMMASO); const t = await c.newPage(); await t.goto("https://stageplot.it/app/privacy/", { waitUntil: "load" }).catch(() => {}); await t.evaluate(() => localStorage.setItem("sb-vsodplqkuvnsdiikvmjb-auth-token", "x")); await t.close();
  const v = await pagina(c, "/app/?condiviso=" + PID); await v.waitForSelector("#cndVista [data-v=orari]"); await v.click("#cndVista [data-v=orari]"); const visto1 = await tutto(v); prova("stesso browser: il collaboratore vede il concerto senza le parti spente", /Scarico e montaggio/.test(visto1) && !dopo(visto1) && !/trattoria in piazza/.test(visto1), dopo(visto1));
  prova("stesso browser: niente del concerto condiviso resta scritto", !/inverno|Montelago|Scarico/.test(await v.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]))));
  c.entra(MARTA); await v.evaluate((id) => cndAccount(id), MARTA.id); await v.waitForFunction(() => !CND.V.dati && !CND.V.inVolo && CND.V.stato !== "attesa"); const cambiato = await tutto(v); prova("stesso browser: cambia l'account con la pagina aperta, la pagina si svuota", !/Scarico e montaggio|Montelago/.test(cambiato), (/.{60}(Scarico e montaggio|Montelago).{40}/.exec(cambiato) || [])[0]); await v.close();
  const r = await pagina(c, "/app/"); await apri(r); prova("stesso browser: il titolare ritrova il suo progetto intero, non la vista del collaboratore", await r.evaluate(() => !document.getElementById("cndVista") && !document.body.classList.contains("cnd-su") && /inverno/.test(state.titolo))); await c.close();
}
/* ── interruttore a 0: l'app è quella di oggi ── */
{
  ACCESO = false; COND = [invito({ stato: "attivo", user_id: MARTA.id })]; const c = await contesto(MARTA), p = await pagina(c, "/app/"); await apri(p); await p.waitForFunction(() => !!CND.miei);
  prova("a 0: nessun elemento della condivisione in pagina", (await p.evaluate(() => document.querySelectorAll('.cnd,[id^="cnd"]').length)) === 0);
  await p.evaluate(() => document.getElementById("bCloud").click()); await p.waitForTimeout(300); prova("a 0: elenco dei progetti senza schede", await p.evaluate(() => !document.getElementById("cndTab") && !document.getElementById("cloudBody").classList.contains("cnd-con"))); await p.evaluate(() => { document.getElementById("cloudModal").style.display = "none"; });
  await p.evaluate(() => document.getElementById("bShare").click()); prova("a 0: Condividi apre subito la finestra di oggi", await p.evaluate(() => !document.getElementById("shareModal").hidden && !document.getElementById("cndPan")));
  const v = await pagina(c, "/app/?condiviso=" + PID); await v.waitForFunction(() => CND.V.stato === "via"); prova("a 0: un indirizzo condiviso non mostra niente", !/inverno/.test(await v.evaluate(() => document.body.innerText))); await c.close();
}
await browser.close();
prova("nessun errore in pagina", !errori.length, errori.join(" | "));
console.log(`condivisione a schermo: ${bene} prove, ${male.length} fallite`); process.exit(male.length ? 1 : 0);
