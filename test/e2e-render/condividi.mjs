/* CONDIVISIONE CON LE PERSONE, a schermo (lotto 1b, 29/12/2026), FUORI dalla CI come gli altri e2e-*. Nessuna rete e nessun dato vero: cloud finto (e2e-salvataggio/cloud-finto.mjs),
   le RPC cnd_* finte qui sotto, e la risposta di condiviso-leggi fatta dal filtro VERO (condividi-risposta.ts, serve deno).
   Uso: zsh ~/COWORK/AGENTE/strumenti/a_turno.sh browser node test/e2e-render/condividi.mjs     SOLO=base|inviti|pasti|proposte una parte sola, TEL=0|1 solo computer o solo telefono, PICCOLO=1 telefono 360×640     SCHERMATE=<cartella> salva le schermate */
import { createRequire } from "node:module";
import { execFileSync } from "../aiuti/processi.mjs";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { Db, FINTO_JS, PID } from "../e2e-salvataggio/cloud-finto.mjs";
const pw = createRequire((process.env.REVIEW_DIR || homedir() + "/COWORK/STAGEPLOT/review") + "/package.json")("playwright");
const ROOT = process.env.APP_ROOT || join(dirname(fileURLToPath(import.meta.url)), "../.."), FOTO = process.env.SCHERMATE || "";
const T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };
if (FOTO) mkdirSync(FOTO, { recursive: true });
let bene = 0; const male = [], fai = (n) => !process.env.SOLO || process.env.SOLO === n, FORME = process.env.TEL ? [process.env.TEL === "1"] : [false, true];
const prova = (n, c, extra) => { if (c) bene++; else { male.push(n + (extra === undefined ? "" : " · " + String(extra).slice(0, 300))); console.log("  ✗ " + n + (extra === undefined ? "" : " · " + String(extra).slice(0, 300))); } };

const MARTA = { id: "11111111-1111-4111-8111-111111111111", email: "marta.conti@example.com", nome: "Marta Conti" }, TOMMASO = { id: "22222222-2222-4222-8222-222222222222", email: "tommaso.riva@example.com", nome: "Tommaso Riva" };
const LUCA = { id: "44444444-4444-4444-8444-444444444444", email: "luca.neri@example.com", nome: "Luca Neri" }, ANNA = { id: "55555555-5555-4555-8555-555555555555", email: "anna.fini@example.com", nome: "Anna Fini" };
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
function chi(uid) { return [MARTA, LUCA, ANNA].find((x) => x.id === uid) || TOMMASO; }
const testa = () => ({ titolo: db.riga().title, data: "2027-01-16", ora: "21:00", luogo: "Teatro di Montelago", titolare: { nome: MARTA.nome, email: MARTA.email } });
const visto = () => createHash("sha256").update(JSON.stringify(db.riga().data) + rev).digest("hex");   // come cnd_visto: ultimo salvataggio e scheda
const filtro = (x) => JSON.parse(execFileSync("deno", ["run", "--no-check", "--allow-read=" + join(ROOT, "supabase"), join(ROOT, "test/e2e-render/condividi-risposta.ts")], { cwd: ROOT, input: JSON.stringify(x) }).toString());
const senzaTitoli = (d) => { for (const k of ["inviti", "concerti"]) d[k].forEach((v) => { delete v.titolo; delete v.luogo; }); return d; };   // come cnd_miei della 0163
function miei(uid) {
  const io = chi(uid);
  return { ok: true, attivo: ACCESO, inviti: ACCESO ? COND.filter((c) => c.stato === "invitato" && c.email === io.email).map((c) => ({ id: c.id, livello: c.livello, parti: c.parti, ...testa() })) : [],
    concerti: ACCESO ? COND.filter((c) => c.stato === "attivo" && c.user_id === uid).map((c) => ({ id: PID, invito: c.id, livello: c.livello, parti: c.parti, ...testa() })) : [] };
}
/* PASTI (0170): PASTI_SU = `condivisi_pasti`. Le stesse regole della migrazione, provate sul database vero in supabase/tests/schermate */
let PASTI_SU = false, VIVA = null, NO_TOCCO = null;   // VIVA = la scheda che si può scrivere {sezione:{testo,versione}}
const chiave = (t) => String(t).toLowerCase().replace(/[^a-zà-ÿ0-9]+/g, " ").trim();
function rpc(uid, fn, a) {
  if (/^scheda_/.test(fn) && !VIVA) return null;
  if (fn === "scheda_leggi") return { ok: true, revisione: rev + 1, progetto: db.riga().title, sezioni: Object.keys(VIVA).map((k) => ({ sezione: k, ...VIVA[k] })) };
  if (fn === "scheda_aggiorna") { const z = VIVA[a.p_sezione]; z.testo = a.p_testo; z.versione++; rev++; const scritto = chiave(VIVA.pasti.testo + " " + VIVA.convocazioni.testo); COND.forEach((c) => { if (c.pasti_segnati) c.pasti_segnati = c.pasti_segnati.filter((s) => s.nome.split(" ").every((w) => scritto.split(" ").includes(w))); }); return { ok: true, revisione: rev + 1, sezioni: [{ sezione: a.p_sezione, versione: z.versione }], versione: z.versione }; }
  chiamate.push({ uid, fn, a }); const io = chi(uid), mio = uid === MARTA.id;
  if (fn === "cnd_miei") return { ...senzaTitoli(miei(uid)), ...(PASTI_SU ? { pasti: true } : {}), ...(PROP_SU ? { proposte: true } : {}) };
  if (fn === "cnd_pasto_tocca") { const c = COND.find((x) => x.id === a.p_invito); if (NO_TOCCO) return { ok: false, errore: NO_TOCCO }; if (!PASTI_SU || !mio || !c) return { ok: false, errore: "non_trovato" }; if (c.parti.includes("pasti") && !c.pasti_solo) return { ok: false, errore: "tutti" };
    if (a.p_vede && !c.parti.includes("pasti")) { c.parti = [...c.parti, "pasti"]; c.pasti_solo = true; c.pasti_segnati = []; }
    const segni = (c.pasti_segnati || []).filter((s) => !a.p_pasti.some((x) => x.nome === s.nome && (x.giorno || null) === (s.giorno || null))); c.pasti_segnati = a.p_vede ? segni.concat(a.p_pasti) : segni; versione++; return { ok: true, segnati: c.pasti_segnati }; }
  if (fn === "cnd_chi") return mio ? { ok: true, attivo: ACCESO, condivisi: COND.slice().reverse().map((c) => ({ ...c, user_id: undefined, nome: c.stato === "attivo" ? chi(c.user_id).nome : null, vede: { id: "V1", numero: 1, nome: "Versione 1" } })) } : { ok: false, errore: "non_trovato" };
  if (fn === "cnd_rubrica") return RUB && mio ? { ok: true, attivo: ACCESO, mail: MAIL, collaboratori: RUB.map((x) => ({ ...x })) } : null;
  if (fn === "cnd_rubrica_salva") { const x = RUB.find((y) => (a.p_id ? y.id === a.p_id : y.email === a.p_email)); if (x) Object.assign(x, { nome: a.p_nome, email: a.p_email, parti: a.p_parti || x.parti }); else RUB.unshift({ id: "r" + (RUB.length + 1), nome: a.p_nome, email: a.p_email, parti: a.p_parti, pasti_solo: a.p_solo === true }); return { ok: true, id: x ? x.id : RUB[0].id }; }
  if (fn === "cnd_rubrica_togli") { RUB = RUB.filter((x) => x.id !== a.p_id); return { ok: true }; }
  if (!ACCESO) return { ok: false, errore: "condivisi_spenti" };
  const c = COND.find((x) => x.id === a.p_id);
  if (fn === "cnd_invita") { if (a.p_email === MARTA.email) return { ok: false, errore: "sei_tu" }; if (a.p_visto !== visto()) return { ok: false, errore: "versione_cambiata" }; const n = invito({ email: a.p_email, livello: a.p_livello, parti: a.p_parti, ...("p_solo" in a ? { pasti_solo: a.p_solo, pasti_segnati: [] } : {}) }); COND.push(n); return { ok: true, id: n.id }; }
  if (fn === "cnd_cambia") { if (a.p_visto !== null && a.p_visto !== visto()) return { ok: false, errore: "versione_cambiata" }; c.parti = a.p_parti; c.livello = a.p_livello; if (c.livello === "guarda") { c.auto = false; PROP.forEach((p) => { if (p.condiviso === c.id && p.stato === "in_attesa") p.stato = "chiusa"; }); } if ("p_solo" in a) { c.pasti_solo = a.p_solo; c.pasti_segnati = c.pasti_segnati || []; } versione++; return { ok: true }; }
  if (fn === "cnd_togli") { c.stato = "tolto"; return { ok: true, link_attivi: 1, inviti_aperti: 0 }; }
  if (fn === "cnd_rispondi") { if (!c) return { ok: false, errore: "non_trovato" }; if (c.email !== io.email) return { ok: false, errore: "altro_indirizzo" }; c.stato = a.p_si ? "attivo" : "rifiutato"; c.user_id = uid; return { ok: true, progetto: a.p_si ? PID : null }; }
  if (fn === "cnd_esci") { COND.filter((x) => x.user_id === uid && x.stato === "attivo").forEach((x) => { x.stato = "uscito"; }); return { ok: true }; }
  return null;
}
let ULTIMA = null;
/* ── la porta `proposte`, col database finto: PROP_SU = `condivisi_proposte` ── */
let PROP_SU = false, PROP = [], NO_PORTA = null, nProp = 0; const gesti = [];
const celle = (nome) => VIVA.convocazioni.testo.split("\n").map((x) => x.split("|").map((y) => y.trim())).find((x) => x[2] === nome);
const pastoScritto = (nome) => VIVA.pasti.testo.split("\n").find((x) => x.startsWith(nome + ":"));
function adessoDi(p) { if (p.pasto) { const t = pastoScritto(p.nome); return t ? { nome: p.nome, ora: (/\d\d:\d\d/.exec(t) || [])[0], persone: +(/(\d+) persone/.exec(t) || [])[1] || undefined } : null; } const c = celle(p.nome); return c ? { titolo: p.nome, ora: c[1] } : null; }
function scriviProposta(nome, voluto) {   // la stessa cena negli orari e in Pasti
  const c = celle(nome), t = pastoScritto(nome); if (voluto.ora && c) VIVA.convocazioni.testo = VIVA.convocazioni.testo.replace("| " + c[1] + " | " + nome + " |", "| " + voluto.ora + " | " + nome + " |");
  if (t) VIVA.pasti.testo = VIVA.pasti.testo.replace(t, [["ora", /\d\d:\d\d/, (v) => v], ["persone", /\d+ persone/, (v) => v + " persone"]].reduce((x, [k, re, f]) => voluto[k] ? x.replace(re, f(voluto[k])) : x, t));
  versione++; rev++;
}
function proposte(uid, q) {
  gesti.push({ uid, ...q }); if (NO_PORTA) return NO_PORTA; if (!PROP_SU) return [403, { error: "spento" }];
  const c = COND.find((x) => x.stato === "attivo" && x.user_id === uid), ora = new Date().toISOString(), mio = uid === MARTA.id;
  if (["manda", "mie", "ritira"].includes(q.azione)) {
    if (!c || c.livello !== "propone") return [403, { error: "solo_lettura" }];
    if (q.azione === "ritira") { const p = PROP.find((x) => x.id === q.proposta && x.stato === "in_attesa"); if (!p) return [403, { error: "non_trovato" }]; p.stato = "ritirata"; return [200, { ok: true }]; }
    if (q.azione === "mie") return [200, { ok: true, proposte: PROP.filter((p) => p.condiviso === c.id).map(({ condiviso, chi: _c, riga: _r, pasto, ...p }) => ({ ...p, sez: pasto ? "pasti" : "orari", prima: Object.fromEntries((p.campi || []).filter((k) => k in (p.prima || {})).map((k) => [k, p.prima[k]])) })), righe: filtro({ righe: PID, dati: datiPer(c) }) }];
    const t = filtro({ manda: q, dati: datiPer(c) }); if (t.errore) return t.errore === "testo" ? [400, { error: "testo_non_ammesso" }] : [t.errore === "richiesta" ? 400 : 422, { error: t.errore }];
    return [200, { ok: true, voci: t.voci.map((v) => { if (v.esito !== "manda") return v;
      const p = { id: "44444444-4444-4444-8444-4444444444" + String(10 + nProp++), condiviso: c.id, chi: chi(uid).nome, stato: c.auto ? "entrata" : "in_attesa", nome: v.voce.nome, campi: v.voce.campi, prima: v.voce.prima, voluto: v.voce.voluto, messaggio: t.messaggio || undefined, creata_il: ora, decisa_il: c.auto ? ora : undefined, riga: (v.voce.gesto.pasto ? "p" : "o") + v.voce.nome, pasto: v.voce.gesto.pasto };
      PROP.unshift(p); if (c.auto) scriviProposta(p.nome, p.voluto); return { esito: c.auto ? "entrata" : "mandata", id: p.id }; }) }];
  }
  if (!mio) return [403, { error: "non_trovato" }];
  const ostacolo = (p) => { const a = adessoDi(p); return !a ? { ostacolo: "riga_sparita" } : a.ora !== p.prima.ora ? { ostacolo: "cambiata", adesso: a } : {}; };
  if (q.azione === "elenco") return [200, { ok: true, auto: COND.filter((x) => x.auto).map((x) => x.id), proposte: PROP.filter((p) => ["in_attesa", "entrata"].includes(p.stato) && !p.vista).map(({ pasto: _p, ...p }) => p.stato === "entrata" ? { ...p, annullabile: true } : { ...p, ...ostacolo({ ...p, pasto: _p }) }) }];
  if (q.azione === "interruttore") { COND.find((x) => x.id === q.condiviso).auto = q.acceso; return [200, { ok: true }]; }
  const p = PROP.find((x) => x.id === q.proposta); if (!p) return [403, { error: "non_trovato" }];
  if (q.azione === "vista") { p.vista = true; return [200, { ok: true }]; }
  if (q.azione === "annulla") { scriviProposta(p.nome, { ora: p.prima.ora }); p.stato = "annullata"; return [200, { ok: true }]; }
  if (p.stato !== "in_attesa") return [409, { error: "gia_decisa" }]; p.decisa_il = ora;
  if (q.azione === "rifiuta") { p.stato = "rifiutata"; return [200, { ok: true }]; }
  const o = ostacolo(p); if (o.ostacolo && !(q.confermo && o.adesso && q.confermo.ora === o.adesso.ora)) return [409, { error: o.ostacolo, adesso: o.adesso }];
  const v = q.azione === "altra_ora" ? { ora: q.ora } : p.voluto; scriviProposta(p.nome, v); if (q.azione === "altra_ora") { p.stato = "altra_ora"; p.altra_ora = q.ora; } else p.stato = "accettata";
  PROP.forEach((x) => { if (x !== p && x.stato === "in_attesa" && x.riga === p.riga && x.campi.some((k) => p.campi.includes(k))) { x.stato = JSON.stringify(x.voluto) === JSON.stringify(v) ? "accettata" : "rifiutata"; x.decisa_il = ora; } });
  return [200, { ok: true, esito: "salvato" }];
}
const sezioniOra = () => VIVA ? Object.fromEntries(Object.entries(VIVA).map(([k, z]) => [k, z.testo])) : SCHEDA;
const datiPer = (c) => { const doc = db.riga().data; return { titolo: db.riga().title, documento: doc, eventi: { [doc.active]: { data: "2027-01-16", ora: "21:00", luogo: "Teatro di Montelago" } }, planimetria: null, ancora: doc.active, ancora_gruppo: null, parti: c.parti, livello: c.livello, titolare: { nome: MARTA.nome, email: MARTA.email }, sezioni: sezioniOra() }; };
function porta(uid, q) {
  letture++; if (STATO_PORTA) return [STATO_PORTA, { error: "x" }];
  if (q.miei) return [200, filtro({ miei: miei(uid) })];
  const c = COND.find((x) => x.stato === "attivo" && x.user_id === uid), parti = q.prova ? (uid === MARTA.id ? q.prova : null) : c && c.parti;
  if (!ACCESO || !parti || q.progetto !== PID) return [404, { error: "non_trovato" }];
  const segno = (versione + 1).toString(16).padStart(64, "0"); if (q.segno === segno) return [200, { segno, uguale: true }];
  const doc = db.riga().data, dati = { titolo: db.riga().title, documento: doc, eventi: { [doc.active]: { data: "2027-01-16", ora: "21:00", luogo: "Teatro di Montelago" } }, planimetria: null, ancora: doc.active, ancora_gruppo: null, parti, livello: (!q.prova && c && c.livello) || "guarda", titolare: { nome: MARTA.nome, email: MARTA.email }, sezioni: VIVA ? Object.fromEntries(Object.entries(VIVA).map(([k, z]) => [k, z.testo])) : SCHEDA, visto: q.prova ? visto() : undefined, scaletta_note: parti.includes("note") };
  /* come cnd_dati e cnd_anteprima: la posizione provata, i segni dell'invito; senza invito nessun segno */
  const suo = q.prova ? COND.find((x) => x.id === q.come) : c, solo = typeof q.solo === "boolean" ? q.solo : !!(suo && suo.pasti_solo);
  if (PASTI_SU) dati.pasti_accesi = true;
  if (solo) Object.assign(dati, { pasti_solo: true, pasti_segnati: (suo && suo.pasti_segnati) || [] });
  ULTIMA = filtro({ dati, segno, nascoste: !!q.prova }); return [200, ULTIMA];
}
const CORS = { "access-control-allow-origin": "https://stageplot.it", "access-control-allow-headers": "authorization,apikey,content-type,x-client-info" };
const browser = await pw[process.env.PW_BROWSER || "chromium"].launch(), errori = [];
async function contesto(utente, telefono) {
  const ctx = await browser.newContext({ viewport: telefono ? (process.env.PICCOLO ? { width: 360, height: 640 } : { width: 390, height: 844 }) : { width: 1440, height: 900 }, deviceScaleFactor: FOTO ? 2 : 1, isMobile: !!telefono, hasTouch: !!telefono, serviceWorkers: "block", locale: "it-IT", timezoneId: "Europe/Rome" });
  await ctx.exposeFunction("__dbRun", (st, sc) => { const s = JSON.parse(st); return db.run(s, sc); });
  await ctx.exposeFunction("__cndRpc", (uid, fn, a) => rpc(uid, fn, JSON.parse(a)));
  const chi = { io: utente || TOMMASO }; ctx.entra = (u) => { chi.io = u; };   // lo stesso browser, un altro account
  const finto = () => { const io = chi.io; return FINTO_JS.replace(/var USER=\{.*?\};/, "var USER=" + JSON.stringify({ id: io.id, email: io.email }) + ";").replace(/rpc:function\(fn, args\)\{.*?error:null\}\); \}/,
    "rpc:function(fn,a){ if(/^(cnd|scheda)_/.test(fn)) return window.__cndRpc(USER.id,fn,JSON.stringify(a||{})).then(function(d){ return {data:d,error:null}; }); return Promise.resolve({data:null,error:null}); }"); };
  if (!finto().includes("__cndRpc")) throw new Error("la rete finta non si aggancia: è cambiato FINTO_JS");
  await ctx.route("**/*", async (r) => {
    const u = new URL(r.request().url());
    if (u.pathname.endsWith("/condiviso-leggi")) { if (r.request().method() === "OPTIONS") return r.fulfill({ status: 200, headers: CORS, body: "ok" }); if (STATO_PORTA < 0) return r.abort(); const [st, d] = porta(chi.io.id, JSON.parse(r.request().postData())); return r.fulfill({ status: st, headers: CORS, contentType: "application/json", body: JSON.stringify(d) }); }
    if (u.pathname.endsWith("/proposte")) { if (r.request().method() === "OPTIONS") return r.fulfill({ status: 200, headers: CORS, body: "ok" }); if (NO_PORTA === 0) { gesti.push(JSON.parse(r.request().postData())); return r.abort(); } const [st, d] = proposte(chi.io.id, JSON.parse(r.request().postData())); return r.fulfill({ status: st, headers: CORS, contentType: "application/json", body: JSON.stringify(d) }); }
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

for (const tel of fai("base") ? FORME : []) {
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
for (const tel of fai("inviti") ? FORME : []) {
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
if (fai("base")) { ACCESO = true; STATO_PORTA = 0; COND = [invito({ stato: "attivo", user_id: TOMMASO.id })]; const c = await contesto(MARTA), tutto = (p) => p.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.body.innerText, state])), dopo = (x) => SEGRETI.concat("Ugo Prova").filter((q) => x.includes(q)).join(", ");
  const m = await pagina(c, "/app/"); await apri(m); await m.evaluate(() => new Promise((ok) => window.__cloud.condivisi.esciPoi(ok))); const uscito = await tutto(m); prova("stesso browser: uscito il titolare, non resta il suo concerto", !/inverno|Montelago/.test(uscito) && !dopo(uscito), dopo(uscito)); await m.close();
  c.entra(TOMMASO); const t = await c.newPage(); await t.goto("https://stageplot.it/app/privacy/", { waitUntil: "load" }).catch(() => {}); await t.evaluate(() => localStorage.setItem("sb-vsodplqkuvnsdiikvmjb-auth-token", "x")); await t.close();
  const v = await pagina(c, "/app/?condiviso=" + PID); await v.waitForSelector("#cndVista [data-v=orari]"); await v.click("#cndVista [data-v=orari]"); const visto1 = await tutto(v); prova("stesso browser: il collaboratore vede il concerto senza le parti spente", /Scarico e montaggio/.test(visto1) && !dopo(visto1) && !/trattoria in piazza/.test(visto1), dopo(visto1));
  prova("stesso browser: niente del concerto condiviso resta scritto", !/inverno|Montelago|Scarico/.test(await v.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]))));
  c.entra(MARTA); await v.evaluate((id) => cndAccount(id), MARTA.id); await v.waitForFunction(() => !CND.V.dati && !CND.V.inVolo && CND.V.stato !== "attesa"); const cambiato = await tutto(v); prova("stesso browser: cambia l'account con la pagina aperta, la pagina si svuota", !/Scarico e montaggio|Montelago/.test(cambiato), (/.{60}(Scarico e montaggio|Montelago).{40}/.exec(cambiato) || [])[0]); await v.close();
  const r = await pagina(c, "/app/"); await apri(r); prova("stesso browser: il titolare ritrova il suo progetto intero, non la vista del collaboratore", await r.evaluate(() => !document.getElementById("cndVista") && !document.body.classList.contains("cnd-su") && /inverno/.test(state.titolo))); await c.close();
}
/* ── interruttore a 0: l'app è quella di oggi ── */
if (fai("base")) {
  ACCESO = false; COND = [invito({ stato: "attivo", user_id: MARTA.id })]; const c = await contesto(MARTA), p = await pagina(c, "/app/"); await apri(p); await p.waitForFunction(() => !!CND.miei);
  prova("a 0: nessun elemento della condivisione in pagina", (await p.evaluate(() => document.querySelectorAll('.cnd,[id^="cnd"]').length)) === 0);
  await p.evaluate(() => document.getElementById("bCloud").click()); await p.waitForTimeout(300); prova("a 0: elenco dei progetti senza schede", await p.evaluate(() => !document.getElementById("cndTab") && !document.getElementById("cloudBody").classList.contains("cnd-con"))); await p.evaluate(() => { document.getElementById("cloudModal").style.display = "none"; });
  await p.evaluate(() => document.getElementById("bShare").click()); prova("a 0: Condividi apre subito la finestra di oggi", await p.evaluate(() => !document.getElementById("shareModal").hidden && !document.getElementById("cndPan")));
  const v = await pagina(c, "/app/?condiviso=" + PID); await v.waitForFunction(() => CND.V.stato === "via"); prova("a 0: un indirizzo condiviso non mostra niente", !/inverno/.test(await v.evaluate(() => document.body.innerText))); await c.close();
}
/* ── PASTI: un pasto per alcune persone ── */
const scheda = () => ({
  convocazioni: { versione: 1, testo: "| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n| 11:00 | Scarico e montaggio | Service | | |\n| 13:00 | Pranzo | | | |\n| 15:00 | Soundcheck | Band | Palco | |\n| 19:45 | Cena | | | |\n| 21:00 | Concerto | | | |" },
  pasti: { versione: 1, testo: "Pranzo: 13:00, Trattoria del Ponte\nCena: 19:45, Locanda del Lago, 8 persone\nMerenda: 16:30, bar del teatro" }, logistica: { versione: 1, testo: "Scarico: dal retro" }, scaletta: { versione: 1, testo: "" }, info: { versione: 1, testo: "" }, organico: { versione: 1, testo: "" }, note: { versione: 1, testo: "" },
});
const persona = (x, extra) => invito({ id: x.id.replace(/^./, "9"), email: x.email, user_id: x.id, stato: "attivo", parti: ["palco", "orari", "scaletta"], pasti_solo: false, pasti_segnati: [], ...extra });
/* la stessa riga sta nella Giornata e, ripiegata, in «Pasti»: sez = da quale delle due aprirla (la Giornata tiene insieme le gemelle) */
const apriPasto = async (p, nome, sez) => { const clic = () => p.evaluate(([n, s]) => { const b = [...document.querySelectorAll("#schedaOv [data-sc=pp]")].find((x) => x.textContent.includes(n) && (!s || x.dataset.s === s)); if (b) b.click(); return !!b; }, [nome, sez || ""]);
  if (!(await clic())) { await p.evaluate(() => { const b = [...document.querySelectorAll("#schedaOv button[aria-expanded=false]")].find((x) => /^\W*Pasti/.test(x.textContent)); if (b) b.click(); }); await p.waitForTimeout(150); if (!(await clic())) throw new Error("riga non trovata: " + nome); } await p.waitForSelector("#schedaOv .pg-foglio"); };
const nomi = (p) => p.evaluate(() => [...document.querySelectorAll("#pgChi button")].map((b) => b.textContent + (b.getAttribute("aria-pressed") === "true" ? "+" : "-")).join(" "));
const produzione = async (p) => { await p.evaluate(() => { schedaApri(); }); await p.waitForFunction(() => SC && SC.letta); await p.waitForSelector("#schedaOv [data-sc=pp]"); };
for (const tel of fai("pasti") ? FORME : []) {
  const D = "pasti, " + (tel ? "telefono" : "computer"); console.log(D); ACCESO = true; STATO_PORTA = 0; MAIL = false; NO_TOCCO = null; RUB = [{ id: "r1", nome: "Luca", email: LUCA.email, parti: ["palco", "orari"], pasti_solo: false }]; VIVA = scheda();
  /* interruttore spento: né il pannello né il foglio cambiano, e non parte nessuna richiesta in più */
  PASTI_SU = false; COND = [persona(TOMMASO), persona(ANNA, { parti: ["orari", "pasti"] })]; chiamate.length = 0;
  const c0 = await contesto(MARTA, tel), s0 = await pagina(c0, "/app/"); await apri(s0); await s0.waitForFunction(() => CND.attivo === true); await produzione(s0); const prima = chiamate.length; await apriPasto(s0, "Cena"); await s0.waitForTimeout(400);
  prova(D + ", spento: nel foglio niente nomi e niente richieste", !(await s0.locator("#pgChi, .pg-chi").count()) && !chiamate.slice(prima).some((x) => /^cnd_/.test(x.fn)), JSON.stringify(chiamate.slice(prima).map((x) => x.fn)));
  await s0.evaluate(() => { schedaVoceChiudi(); schedaChiudi(true); cndApri(); }); await s0.waitForFunction(() => CND.P && CND.P.lista && CND.P.rubrica);
  prova(D + ", spento: la casella «Pasti» è quella di prima, nessun selettore", (await s0.locator("#cndPan input[value=pasti]").count()) === 1 && !(await s0.locator(".cnd-tre, [data-cnd=pasti], [data-cnd=comeVede]").count())); await c0.close();

  /* acceso: i nomi sul pasto */
  PASTI_SU = true; COND = [persona(TOMMASO), persona(LUCA, { stato: "invitato", user_id: null, parti: ["orari", "pasti"], pasti_solo: true }), persona(ANNA, { parti: ["orari", "pasti"] })]; chiamate.length = 0;
  const cm = await contesto(MARTA, tel), m = await pagina(cm, "/app/"); await apri(m); await m.waitForFunction(() => CND.pasti === true); await produzione(m); await apriPasto(m, "Cena"); await m.waitForFunction(() => document.querySelectorAll("#pgChi button").length === 2);
  prova(D + ": nessuno lo vede finché non si tocca un nome", (await nomi(m)) === "Tommaso- Luca-" && /Nessun invitato lo vede\. Tocca un nome\./.test(await testo(m, "#pgChi")), await testo(m, "#pgChi"));
  prova(D + ": chi li vede tutti non è da toccare", /Anna vede tutti i pasti\./.test(await testo(m, "#pgChi"))); await m.evaluate(() => document.getElementById("pgChi").scrollIntoView({ block: "center" })); await foto(m, `30 Pasto, nessuno, ${D}`);
  await m.click("#pgChi button:has-text('Luca')"); await m.waitForFunction(() => document.querySelector("#pgChi [aria-pressed=true]"));
  prova(D + ": toccato Luca lo vede Luca", (await nomi(m)) === "Tommaso- Luca+" && /Lo vede Luca\. Tommaso no\./.test(await testo(m, "#pgChi")), await testo(m, "#pgChi"));
  await m.click("#pgChi button:has-text('Tommaso')"); await m.waitForFunction(() => document.querySelectorAll("#pgChi [aria-pressed=true]").length === 2); prova(D + ": aveva Pasti spento, ora vede solo questo", COND[0].pasti_solo === true && COND[0].parti.includes("pasti") && COND[0].pasti_segnati.every((s) => s.nome === "cena"), JSON.stringify(COND[0]));
  prova(D + ": si toccano i nomi senza salvare il foglio", !chiamate.some((x) => x.fn === "scheda_aggiorna") && !(await m.evaluate(() => schedaVoceSporca()))); await foto(m, `31 Pasto, lo vedono due, ${D}`);
  prova(D + ": niente testo tagliato nel foglio", !(await largo(m, "#pgChi")).length, (await largo(m, "#pgChi")).join(" | "));
  /* un no del server: il nome non resta acceso */
  NO_TOCCO = "non_trovato"; await m.click("#pgChi button:has-text('Luca')"); await m.waitForSelector("#pgChi [role=alert]"); prova(D + ": un no del server si dice e non cambia niente", (await nomi(m)) === "Tommaso+ Luca+", await nomi(m)); NO_TOCCO = null;
  /* la riga negli orari è lo stesso pasto */
  await m.evaluate(() => schedaVoceChiudi()); await apriPasto(m, "Cena", "pasti"); await m.waitForSelector("#pgChi"); prova(D + ": la stessa cena in Pasti ha gli stessi nomi", (await nomi(m)) === "Tommaso+ Luca+", await nomi(m));
  await m.evaluate(() => schedaVoceChiudi()); await apriPasto(m, "Soundcheck", "convocazioni"); await m.waitForTimeout(200); prova(D + ": su una riga che non è un pasto niente nomi", !(await m.locator("#pgChi").count()));
  await m.evaluate(() => schedaVoceChiudi()); await apriPasto(m, "Merenda"); await m.waitForSelector("#pgChi"); prova(D + ": un altro pasto non lo vede nessuno", (await nomi(m)) === "Tommaso- Luca-", await nomi(m));
  await m.click("#pgChi button:has-text('Luca')"); await m.waitForSelector("#pgChi [aria-pressed=true]");
  /* cambia nome: chi lo vedeva lo vede ancora; con il nome non salvato si chiede di salvare */
  await m.evaluate(() => { const i = document.querySelector("#schedaOv .pg-foglio .pg-tit"); i.value = "Spuntino"; i.dispatchEvent(new Event("input", { bubbles: true })); }); await m.click("#pgChi button:has-text('Tommaso')"); prova(D + ": nome scritto e non salvato: prima si salva", /Salva prima il pasto/.test(await testo(m, "#pgChi")));
  await m.click("#schedaOv .pg-foglio [data-sc=pp-salva]"); await m.waitForFunction(() => SC && !SC.ed && !SC.salvando); await m.waitForTimeout(300); prova(D + ": rinominato, chi lo vedeva lo vede ancora", /Spuntino: /.test(VIVA.pasti.testo) && COND[1].pasti_segnati.some((s) => s.nome === "spuntino") && !COND[1].pasti_segnati.some((s) => s.nome === "merenda"), JSON.stringify([VIVA.pasti.testo, COND[1].pasti_segnati]));
  /* due pasti con lo stesso nome */
  VIVA.pasti.testo += "\nSpuntino: 23:00, in camerino"; await m.evaluate(() => new Promise((ok) => schedaLeggi(ok))); await apriPasto(m, "Spuntino"); await m.waitForSelector("#pgChi p.am"); prova(D + ": due pasti con lo stesso nome: si dice e non si tocca", /Due pasti hanno questo nome/.test(await testo(m, "#pgChi")) && (await m.locator("#pgChi button:not([disabled])").count()) === 0); VIVA.pasti.testo = VIVA.pasti.testo.replace(/\nSpuntino: 23:00.*$/, "");
  await m.evaluate(() => { schedaVoceChiudi(); schedaChiudi(true); });

  /* il pannello: tre posizioni */
  await m.evaluate(() => cndApri()); await m.waitForFunction(() => CND.P && CND.P.lista && CND.P.rubrica); prova(D + ": l'invito nuovo nasce con Pasti spento", (await m.evaluate(() => document.querySelector('#cndPan [data-cnd=pasti][data-dove=nuovo][aria-checked=true]').getAttribute("data-v"))) === "no");
  prova(D + ": chi vede alcuni pasti si legge dall'elenco", /i pasti segnati/.test(await testo(m, "#cndPan")));
  await m.click(`#cndPan [data-cnd=apriRiga][data-id="${COND[0].id}"]`); await m.waitForSelector("#cndPan [data-dove=riga][data-cnd=pasti]"); const riga = await testo(m, "#cndPan .cnd-sotto");
  prova(D + ": dove è segnato, e quali adesso", /Vede solo i pasti in cui c’è il suo nome\. Adesso: cena\./.test(riga) && /Un pasto nuovo non lo vede finché non lo segni\./.test(riga), riga); await m.evaluate(() => document.querySelector("#cndPan .cnd-sotto").scrollIntoView({ block: "center" })); await foto(m, `32 Condividi, dove è segnato, ${D}`);
  prova(D + ": il selettore sta su una riga e niente è tagliato", !(await largo(m, "#cndPan")).length && (await m.evaluate(() => [...document.querySelectorAll("#cndPan .cnd-sotto .cnd-tre button")].every((b) => b.offsetTop === b.parentNode.firstChild.offsetTop && b.scrollWidth <= b.clientWidth))), (await largo(m, "#cndPan")).join(" | "));
  /* «Come lo vede Tommaso» */
  await m.click("#cndPan [data-cnd=comeVede]"); const f = m.frameLocator("#cndFrame"); await f.locator(".cnd-tb button").first().waitFor({ timeout: 60000 }); prova(D + ": «Come lo vede Tommaso»", /Come lo vede Tommaso/.test(await testo(m, "#cndProva")));
  await f.locator('.cnd-tb [data-v="pasti"]').click(); await f.locator(".cnd-r").first().waitFor(); const visto1 = await f.locator("#cndVista").innerText(); prova(D + ": vede la cena e basta", /Cena/.test(visto1) && !/Pranzo|Ponte|Spuntino|Merenda/.test(visto1), visto1); await foto(m, `33 Come lo vede, ${D}`);
  prova(D + ": nella risposta non c'è traccia degli altri pasti", !/pranzo|ponte|spuntino|merenda|13:00|16:30|pasti_solo|segnat/i.test(JSON.stringify(ULTIMA)), JSON.stringify(ULTIMA).slice(0, 300)); await m.click("#cndProva [data-cnd=chiudiProva]"); prova(D + ": guardare non cambia niente", !chiamate.some((x) => x.fn === "cnd_cambia"));
  /* a «Tutti»: si guarda, poi si salva in un colpo solo */
  await m.click("#cndPan [data-dove=riga][data-v=tutti]"); await m.click("#cndPan [data-cnd=salvaRiga]"); await m.waitForSelector("#cndFrame"); prova(D + ": l'anteprima prova la posizione scelta", /&solo=0$/.test(await m.getAttribute("#cndFrame", "src")), await m.getAttribute("#cndFrame", "src"));
  for (let i = 0; i < 9 && !(await m.locator("#cndProvaPie [data-cnd=finito]").count()); i++) { await m.waitForSelector("#cndProvaPie [data-cnd=avanti], #cndProvaPie [data-cnd=finito]", { timeout: 60000 }); if (await m.locator("#cndProvaPie [data-cnd=avanti]").count()) await m.click("#cndProvaPie [data-cnd=avanti]"); await m.waitForTimeout(150); }
  await m.click("#cndProvaPie [data-cnd=finito]"); await m.waitForFunction(() => CND.P && !CND.P.aperta && !CND.P.busy); const cam = chiamate.filter((x) => x.fn === "cnd_cambia").pop(); prova(D + ": parti e posizione partono insieme", cam && cam.a.p_solo === false && cam.a.p_parti.includes("pasti") && COND[0].pasti_solo === false, JSON.stringify(cam));
  /* la rubrica ricorda la posizione; «Rifai l'invito» anche */
  RUB[0].parti = ["orari", "pasti"]; RUB[0].pasti_solo = true; COND[1].stato = "tolto"; await m.evaluate(() => { cndPanChiudi(); cndApri(); }); await m.waitForFunction(() => CND.P && CND.P.lista && CND.P.rubrica); const posiz = () => m.evaluate(() => document.querySelector("#cndPan [data-cnd=pasti][data-dove=nuovo][aria-checked=true]").getAttribute("data-v"));
  await m.fill("#cndMail", "Luc"); await m.click("#cndSugg [data-cnd=scegli]"); prova(D + ": scelto dalla rubrica, «dove è segnato» torna", (await posiz()) === "solo"); await m.evaluate(() => { cndPanChiudi(); cndApri(); }); await m.waitForFunction(() => CND.P && CND.P.lista && CND.P.rubrica);
  await m.click("#cndPan [data-cnd=rifai]"); prova(D + ": «Rifai l'invito» ricorda la posizione", (await posiz()) === "solo");
  await m.click("#cndInvitaB"); await m.waitForSelector("#cndFrame"); for (let i = 0; i < 9 && !(await m.locator("#cndProvaPie [data-cnd=finito]").count()); i++) { await m.waitForSelector("#cndProvaPie [data-cnd=avanti], #cndProvaPie [data-cnd=finito]", { timeout: 60000 }); if (await m.locator("#cndProvaPie [data-cnd=avanti]").count()) await m.click("#cndProvaPie [data-cnd=avanti]"); await m.waitForTimeout(150); }
  prova(D + ": l'anteprima di un invito nuovo non mostra pasti", !/Cena|Pranzo/.test(JSON.stringify(ULTIMA)), JSON.stringify(ULTIMA).slice(0, 200)); await m.click("#cndProvaPie [data-cnd=finito]"); await m.waitForSelector("#cndTesto"); const inv = chiamate.filter((x) => x.fn === "cnd_invita").pop();
  prova(D + ": l'invito nasce su «dove è segnato» e si dice che cosa fare", inv.a.p_solo === true && /tocca il suo nome/.test(await testo(m, ".cnd-pronto")), JSON.stringify(inv.a)); await cm.close();

  /* chi collabora: non segnato, non lo sa nemmeno */
  COND = [persona(TOMMASO, { parti: ["orari", "pasti"], pasti_solo: true, pasti_segnati: [] })]; const ct = await contesto(TOMMASO, tel), t = await pagina(ct, "/app/?condiviso=" + PID); await t.waitForSelector("#cndVista .cnd-tb button"); await t.locator('#cndVista [data-v="pasti"]').click(); await t.waitForSelector("#cndVista .cnd-vuoto");
  prova(D + ": senza pasti suoi la frase è neutra", /Per ora qui non c’è nessun pasto\./.test(await testo(t, "#cndVista")), await testo(t, "#cndVista")); prova(D + ": e la risposta non ne porta traccia", !/cena|pranzo|spuntino|locanda|ponte|19:45|13:00/i.test(JSON.stringify(ULTIMA)), JSON.stringify(ULTIMA)); await foto(t, `34 Chi non è segnato, ${D}`); await ct.close();
}
/* ── PROPOSTE (0171): ruoli, chi propone, chi decide ── */
for (const tel of fai("proposte") ? FORME : []) {
  const D = "proposte, " + (tel ? "telefono" : "computer"); console.log(D); ACCESO = true; STATO_PORTA = 0; MAIL = false; NO_PORTA = null; PASTI_SU = true; PROP = []; RUB = [{ id: "r1", nome: "Luca", email: LUCA.email, parti: ["palco", "orari"], pasti_solo: false }]; VIVA = scheda(); gesti.length = 0; chiamate.length = 0;
  const due = ["orari", "pasti", "logistica"], azioni = (x) => gesti.filter((g) => g.azione === x), nienteTagliato = async (p, s, n) => { const l = await largo(p, s); prova(D + ": niente testo tagliato, " + n, !l.length, l.join(" | ")); };
  const dentro = (p, s, n) => p.evaluate((q) => [...document.querySelectorAll(q + " button, " + q + " input")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > window.innerWidth + 1 || r.left < -1); }).map((e) => e.outerHTML.slice(0, 80)), s).then((x) => prova(D + ": tutto dentro lo schermo, " + n, !x.length, x.join(" | ")));

  /* spento: nessun ruolo, nessuna richiesta, nessun segno */
  PROP_SU = false; COND = [persona(TOMMASO, { parti: due })]; const c0 = await contesto(MARTA, tel), s0 = await pagina(c0, "/app/"); await apri(s0); await s0.waitForFunction(() => CND.attivo === true); await s0.evaluate(() => cndApri()); await s0.waitForFunction(() => CND.P && CND.P.lista && CND.P.rubrica); await s0.click("#cndPan [data-cnd=apriRiga]"); await s0.waitForTimeout(200);
  prova(D + ", spento: nel pannello niente ruoli né proposte", !(await s0.locator("[class*=prp-], [data-cnd^=prp]").count()) && /Può guardare\. Non può cambiare niente\./.test(await testo(s0, "#cndPan"))); await c0.close();
  const ct0 = await contesto(TOMMASO, tel), t0 = await pagina(ct0, "/app/?condiviso=" + PID); await t0.waitForSelector("#cndVista .cnd-r"); await t0.waitForTimeout(300); prova(D + ", spento: chi guarda non ha «Proponi»", !(await t0.locator("[class*=prp-], [data-cnd^=prp]").count())); prova(D + ", spento: nessuna richiesta alla porta", !gesti.length, JSON.stringify(gesti)); await ct0.close();

  /* i ruoli */
  PROP_SU = true; COND = [persona(TOMMASO, { parti: due }), persona(LUCA, { parti: ["orari"], livello: "propone" })];
  const cm = await contesto(MARTA, tel), m = await pagina(cm, "/app/"); await apri(m); await m.waitForFunction(() => CND.proposte === true && PRP && PRP.lista); const pannello = async () => { await m.evaluate(() => { cndPanChiudi(); cndApri(); }); await m.waitForFunction(() => CND.P && CND.P.lista && CND.P.rubrica && PRP && PRP.auto); };
  prova(D + ": senza proposte nessun numero sul pulsante", !(await m.locator(".prp-num").count())); await pannello();
  prova(D + ": invito nuovo in sola lettura", (await m.getAttribute("#cndPan [data-dove=nuovo][data-cnd=prpRuolo][aria-checked=true]", "data-v")) === "guarda" && /Guarda soltanto\. Non può cambiare niente\./.test(await testo(m, "#cndPan")));
  prova(D + ": nell'elenco si legge il ruolo", /Collaboratore/.test(await testo(m, `#cndPan [data-id="${COND[1].id}"]`)) && /Sola lettura/.test(await testo(m, `#cndPan [data-id="${COND[0].id}"]`)));
  await m.click(`#cndPan [data-cnd=apriRiga][data-id="${COND[0].id}"]`); prova(D + ": a chi guarda soltanto niente interruttore", !(await m.locator("#cndPan .prp-auto").count()));
  await m.click("#cndPan [data-dove=riga][data-v=propone]"); await m.waitForSelector("#cndPan .prp-auto"); const cb = chiamate.filter((x) => x.fn === "cnd_cambia").pop();
  prova(D + ": il ruolo vale subito, senza anteprima e senza toccare ciò che vede", cb.a.p_livello === "propone" && cb.a.p_visto === null && cb.a.p_parti.join() === due.join() && !(await m.locator("#cndFrame").count()), JSON.stringify(cb));
  prova(D + ": l'interruttore nasce spento", (await m.getAttribute("#cndPan .prp-auto", "aria-checked")) === "false" && /Spento: le modifiche di Tommaso valgono quando le accetti\./.test(await testo(m, "#cndPan .prp-auto"))); await m.evaluate(() => document.querySelector("#cndPan .cnd-sotto").scrollIntoView({ block: "center" })); await foto(m, `40 Ruoli, ${D}`);
  await nienteTagliato(m, "#cndPan", "pannello coi ruoli"); await dentro(m, "#cndPan", "pannello coi ruoli");

  /* chi propone */
  const ct = await contesto(TOMMASO, tel), t = await pagina(ct, "/app/?condiviso=" + PID); await t.waitForSelector("#cndVista [data-cnd=prpModo]"); await dentro(t, "#cndVista", "chi collabora"); await nienteTagliato(t, "#cndVista", "chi collabora"); await foto(t, `41 Chi collabora, ${D}`); prova(D + ": «Esci» resta", (await t.locator("#cndVista [data-cnd=esci]").count()) === 1);
  const vai = (v) => t.locator(`#cndVista .cnd-tb [data-v="${v}"]`).click(); await vai("logistica"); prova(D + ": in Logistica niente «Proponi»", !(await t.locator("[data-cnd=prpModo]").count())); await vai("orari");
  await t.click("[data-cnd=prpModo]"); prova(D + ": un «Cambia» per riga, «Manda» spento", (await t.locator("[data-cnd=prpCambia]").count()) === 5 && (await t.isDisabled("[data-cnd=prpManda]")), await testo(t, "#cndVista"));
  const riga = (n) => t.locator("#cndVista .cnd-r", { hasText: n }); await riga("Soundcheck").locator("[data-cnd=prpCambia]").click(); await riga("Soundcheck").locator("[data-cnd=prpPiu]").click();
  prova(D + ": +15, l'ora nuova e quella di prima barrata", /15:15\s*15:00/.test(await riga("Soundcheck").locator(".cnd-o").innerText()) && /1 modifica/.test(await testo(t, ".cnd-ft")), await riga("Soundcheck").innerText());
  await riga("Soundcheck").locator("[data-cnd=prpMeno]").click(); prova(D + ": tornata com'era non conta", /Nessuna modifica/.test(await testo(t, ".cnd-ft")) && (await t.isDisabled("[data-cnd=prpManda]"))); await riga("Soundcheck").locator("input.ora").fill("15:20");
  await riga("Soundcheck").locator("input.ora").fill("1520"); prova(D + ": «1520» è 15:20", /15:20\s*15:00/.test(await riga("Soundcheck").locator(".cnd-o").innerText())); await riga("Soundcheck").locator("input.ora").fill("27:90"); prova(D + ": un'ora che non c'è non conta", /Nessuna modifica/.test(await testo(t, ".cnd-ft"))); await riga("Soundcheck").locator("input.ora").blur(); prova(D + ": e torna quella di prima", (await riga("Soundcheck").locator("input.ora").inputValue()) === "15:00"); await riga("Soundcheck").locator("input.ora").fill("15.20");
  await t.fill("#prpMsg", "Alle 15 stiamo ancora puntando le luci."); await nienteTagliato(t, "#cndVista", "si propone"); await dentro(t, "#cndVista", "si propone"); await foto(t, `42 Si propone, ${D}`);
  /* il giro di aggiornamento non porta via ciò che si scrive */
  await t.focus("#prpMsg"); await t.evaluate(() => cndVistaLeggi()); await t.waitForFunction(() => !CND.V.inVolo); prova(D + ": l'aggiornamento non toglie il cursore", (await t.evaluate(() => document.activeElement.id)) === "prpMsg");
  versione++; await t.evaluate(() => cndVistaLeggi()); await t.waitForFunction(() => !CND.V.inVolo); await t.waitForTimeout(500); prova(D + ": nemmeno quando il concerto cambia", (await t.evaluate(() => document.activeElement.id + "|" + document.getElementById("prpMsg").value)) === "prpMsg|Alle 15 stiamo ancora puntando le luci." && /1 modifica/.test(await testo(t, ".cnd-ft")));
  await vai("pasti"); await riga("Cena").locator("[data-cnd=prpCambia]").click(); await riga("Cena").locator("[data-prp=persone]").fill("12"); await foto(t, `43 Si propone un pasto, ${D}`); await dentro(t, "#cndVista", "si propone un pasto"); await nienteTagliato(t, "#cndVista", "si propone un pasto");
  prova(D + ": due modifiche, da due schede", /2 modifiche/.test(await testo(t, ".cnd-ft"))); const testiPrima = JSON.stringify(VIVA); await t.click("[data-cnd=prpManda]"); await t.waitForFunction(() => !CND.V.prp.modo && CND.V.prp.mie.length === 2);
  const inv = azioni("manda").pop(); prova(D + ": partono ora e pasto, con il messaggio e i valori di prima", inv.voci.length === 2 && inv.voci.some((v) => v.gesto === "ora" && v.ora === "15:20" && v.prima.ora === "15:00") && inv.voci.some((v) => v.gesto === "pasto" && v.persone === 12 && !("ora" in v) && !("fornitore" in v)) && /luci/.test(inv.messaggio), JSON.stringify(inv));
  prova(D + ": proporre non cambia il concerto", JSON.stringify(VIVA) === testiPrima); prova(D + ": nei Pasti si legge in attesa", /Hai proposto 12 persone · in attesa di Marta/.test(await testo(t, "#cndVista")), await testo(t, "#cndVista")); await vai("orari");
  prova(D + ": negli Orari si legge in attesa", /Hai proposto le 15:20 · in attesa di Marta/.test(await riga("Soundcheck").innerText()) && !/Hai proposto/.test(await riga("Cena").innerText()), await testo(t, "#cndVista")); await foto(t, `44 In attesa, ${D}`);
  /* il concerto cambia fra «Cambia» e «Manda» */
  await t.click("[data-cnd=prpModo]"); await riga("Scarico").locator("[data-cnd=prpCambia]").click(); await riga("Scarico").locator("input.ora").click(); await t.keyboard.press("ControlOrMeta+A"); await t.keyboard.type("10.30"); /* col cursore ancora nel campo: il tocco su «Manda» deve valere */ scriviProposta("Scarico e montaggio", { ora: "12:00" }); const mandate = azioni("manda").length; await t.click("[data-cnd=prpManda]"); await t.waitForSelector("#cndVista .prp-st.am"); prova(D + ": uscendo dal campo con un tocco su «Manda», il tocco vale", azioni("manda").length === mandate + 1);
  prova(D + ": cambiato nel frattempo: si dice e non si manda", /adesso le 12:00/.test(await riga("Scarico").innerText()) && PROP.length === 2, await riga("Scarico").innerText()); await t.waitForFunction(() => !CND.V.inVolo); await t.waitForTimeout(500);
  await t.click("[data-cnd=prpManda]"); await t.waitForFunction(() => !CND.V.prp.modo && CND.V.prp.mie.length === 3); prova(D + ": rimandata, passa", PROP[0].voluto.ora === "10:30" && PROP[0].prima.ora === "12:00", JSON.stringify(PROP[0]));
  /* un no del server: la bozza resta */
  await t.click("[data-cnd=prpModo]"); await riga("Concerto").locator("[data-cnd=prpCambia]").click(); await riga("Concerto").locator("[data-cnd=prpPiu]").click(); NO_PORTA = [400, { error: "testo_non_ammesso" }]; await t.click("[data-cnd=prpManda]"); await t.waitForFunction(() => /simboli/.test(document.querySelector(".cnd-ft").innerText)); NO_PORTA = 0; await t.click("[data-cnd=prpManda]"); await t.waitForFunction(() => !CND.V.prp.busy);
  prova(D + ": senza rete si dice e la bozza resta", /15:|21:15/.test(await riga("Concerto").innerText()) && /Non riesco a collegarmi/.test(await testo(t, ".cnd-ft")), await testo(t, ".cnd-ft")); NO_PORTA = null; await t.click("[data-cnd=prpAnnulla]"); prova(D + ": «Annulla» torna alla vista di sempre", !(await t.locator("[data-prp], [data-cnd=prpCambia]").count()));
  /* ritira */
  await riga("Scarico").locator("[data-cnd=prpRitira]").click(); await t.waitForFunction(() => !/10:30/.test(document.getElementById("cndVista").innerText)); prova(D + ": ritirata", PROP[0].stato === "ritirata");
  /* un'omonima messa sopra prende il codice della riga: la bozza e ciò che parte restano sulla sua */
  await t.click("[data-cnd=prpModo]"); await riga("Soundcheck").locator("[data-cnd=prpCambia]").click(); await riga("Soundcheck").locator("input.ora").fill("15:40"); const eraConv = VIVA.convocazioni.testo; VIVA.convocazioni.testo = eraConv.replace(/(\|[-|]+\|\n)/, "$1| 10:00 | Soundcheck | | Bar | |\n"); versione++; rev++;
  await t.evaluate(() => cndVistaLeggi()); await t.waitForFunction(() => document.querySelectorAll("#cndVista .cnd-r").length === 6 && CND.V.prp.righe.filter((x) => x.prima.titolo === "Soundcheck").length === 2); await t.waitForTimeout(200);
  prova(D + ": un'omonima sopra non si prende la bozza", /15:00/.test(await t.locator("#cndVista .cnd-r.prp-su .cnd-o").innerText()) && !(await t.locator("#cndVista .prp-st.am").count()), await testo(t, "#cndVista"));
  /* mentre «Manda» è in viaggio non si scrive: andrebbe perso */
  await t.evaluate(() => { window.__porta = prpPorta; prpPorta = (c, cb) => { window.__ferma = [c, cb]; }; }); await t.click("[data-cnd=prpManda]"); prova(D + ": durante l'invio i campi sono fermi", await t.evaluate(() => [...document.querySelectorAll("#cndVista input, #cndVista .prp-c button")].every((e) => e.disabled)));
  await t.evaluate(() => { prpPorta = window.__porta; prpPorta(...window.__ferma); }); await t.waitForFunction(() => !CND.V.prp.modo); prova(D + ": parte la riga giusta", azioni("manda").pop().voci[0].prima.ora === "15:00", JSON.stringify(azioni("manda").pop())); await t.waitForSelector("#cndVista [data-cnd=prpRitira]");
  /* la riga sparisce: la richiesta in attesa si vede ancora e si ritira */
  VIVA.convocazioni.testo = eraConv.replace(/\|[^|\n]*\| Soundcheck[^\n]*\n/, ""); versione++; rev++; await t.evaluate(() => cndVistaLeggi()); await t.waitForSelector("#cndVista .prp-orf"); prova(D + ": in attesa su una riga sparita: si dice", /Soundcheck\s*Questa riga è cambiata o non c’è più\./.test(await testo(t, "#cndVista"))); await foto(t, `51 Riga sparita, ${D}`); await nienteTagliato(t, "#cndVista", "riga sparita");
  for (let i = 0; i < 2; i++) { await t.locator("#cndVista .prp-orf [data-cnd=prpRitira]").first().click(); await t.waitForFunction((n) => !CND.V.prp.busy && document.querySelectorAll("#cndVista .prp-orf").length === n, 1 - i); } VIVA.convocazioni.testo = eraConv; versione++; rev++; PROP.find((p) => p.voluto.ora === "15:20").stato = "in_attesa";
  /* la prima lettura non riesce: al giro dopo «Proponi» torna */
  await t.evaluate(() => cndVistaLeggi()); await t.waitForFunction(() => !CND.V.inVolo && /15:00/.test(document.getElementById("cndVista").innerText) && !document.querySelector(".prp-orf")); await t.waitForTimeout(300); const mieFin = azioni("mie").length;
  NO_PORTA = [503, { error: "riprova" }]; await t.evaluate(() => { CND.V.prp = null; prpMie(CND.V); cndVistaDisegna(); }); await t.waitForTimeout(200); const senza = await t.locator("[data-cnd=prpModo]").count(); NO_PORTA = null; await t.evaluate(() => cndVistaLeggi()); await t.waitForSelector("[data-cnd=prpModo]"); await t.evaluate(() => cndVistaLeggi()); await t.waitForTimeout(200); prova(D + ": dopo una lettura andata male si riprova", !senza && azioni("mie").length > mieFin + 1);

  /* chi decide */
  const nuova = (x) => { const p = { id: "55555555-5555-4555-8555-5555555555" + String(10 + nProp++), stato: "in_attesa", creata_il: new Date().toISOString(), campi: Object.keys(x.voluto), ...x, riga: (x.pasto ? "p" : "o") + x.nome }; PROP.unshift(p); return p; };
  const ieri = new Date(Date.now() - 864e5).toISOString(), gemella = nuova({ condiviso: COND[1].id, chi: LUCA.nome, nome: "Soundcheck", prima: { titolo: "Soundcheck", ora: "15:00" }, voluto: { ora: "15:30" } }); nuova({ condiviso: COND[1].id, chi: LUCA.nome, nome: "Scarico e montaggio", prima: { titolo: "Scarico e montaggio", ora: "11:00" }, voluto: { ora: "10:30" }, creata_il: ieri }); nuova({ condiviso: COND[1].id, chi: LUCA.nome, nome: "Concerto", prima: { titolo: "Concerto", ora: "21:00" }, voluto: { ora: "21:15" } });
  await m.evaluate(() => { cndPanChiudi(); prpLeggi(); }); await m.waitForSelector(".prp-num", { state: "attached" }); prova(D + ": il numero sul pulsante", (await m.evaluate(() => document.querySelector("#bShareHdr .prp-num").textContent)) === "5" && /5 proposte da decidere/.test(await m.getAttribute("#bShareHdr", "aria-label")));
  if (tel) { await m.waitForSelector("#prpAvviso"); await foto(m, `45 L'avviso, ${D}`); prova(D + ": dal telefono una riga in basso", /5 proposte da decidere/.test(await testo(m, "#prpAvviso"))); await m.click("#prpAvviso [data-cnd=prpApri]"); } else { await foto(m, `45 Il numero, ${D}`); await m.click("#bShareHdr"); await m.waitForSelector("#cndPan .prp-ing"); await m.click("#cndPan [data-cnd=prpVedi]"); }
  await m.waitForSelector("#cndPan .prp-p"); await m.waitForFunction(() => CND.P && CND.P.lista); const pagP = () => testo(m, "#cndPan"), blocco = (n, v) => m.locator("#cndPan .prp-p", { hasText: v }); await m.waitForTimeout(300);
  prova(D + ": raggruppate per riga, con chi e quando", /Soundcheck · 2 proposte/.test(await pagP()) && /Tommaso · oggi \d\d:\d\d/.test(await pagP()) && /Luca · ieri/.test(await pagP()) && /«Alle 15 stiamo ancora puntando le luci\.»/.test(await pagP()), await pagP()); await foto(m, `46 Proposte, ${D}`); await nienteTagliato(m, "#cndPan", "Proposte"); await dentro(m, "#cndPan", "Proposte");
  prova(D + ": nel frattempo l'hai cambiato: si vede prima del tocco", /Nel frattempo hai messo le 12:00\./.test(await blocco("", "10:30").innerText()) && !(await blocco("", "10:30").locator("[data-cnd=prpAccetta]").count()), await blocco("", "10:30").innerText());
  prova(D + ": in un colpo solo quelle senza conflitti", /Accetta le 2 senza conflitti/.test(await pagP()), await testo(m, "#cndPan .cnd-ft"));
  await blocco("", "15:20").locator("[data-cnd=prpAccetta]").click(); await m.waitForFunction(() => PRP && !PRP.busy && PRP.lista.length === 3); prova(D + ": accettata: entra, e l'altra sulla stessa riga si chiude", celle("Soundcheck")[1] === "15:20" && gemella.stato === "rifiutata" && /Fatto\. Soundcheck: le 15:20\./.test(await pagP()), await pagP());
  await blocco("", "10:30").locator("[data-cnd=prpComunque]").click(); await m.waitForFunction(() => PRP && !PRP.busy && PRP.lista.length === 2); prova(D + ": «Metti comunque» manda ciò che si è visto", azioni("accetta").pop().confermo.ora === "12:00" && celle("Scarico e montaggio")[1] === "10:30", JSON.stringify(azioni("accetta").pop()));
  await blocco("", "21:15").locator("[data-cnd=prpAltraOra]").click(); await m.fill("#prpAltra", "21:10"); await foto(m, `47 Un'altra ora, ${D}`); await dentro(m, "#cndPan", "un'altra ora"); scriviProposta("Concerto", { ora: "20:45" }); await m.click("[data-cnd=prpMetti]"); await m.waitForFunction(() => PRP && !PRP.busy && PRP.ora && PRP.ora.adesso); prova(D + ": un'altra ora su una riga cambiata: prima si dice", celle("Concerto")[1] === "20:45" && /cambiata/.test(await pagP()), await pagP()); await m.click("[data-cnd=prpMetti]"); await m.waitForFunction(() => PRP && !PRP.busy && PRP.lista.length === 1); prova(D + ": un'altra ora si scrive davvero", celle("Concerto")[1] === "21:10" && azioni("altra_ora").length === 2 && azioni("altra_ora")[1].confermo.ora === "20:45");
  /* la rete cade dopo il tocco: si dice, e si rilegge */
  NO_PORTA = 0; await blocco("", "12 persone").locator("[data-cnd=prpAccetta]").click(); await m.waitForFunction(() => PRP && !PRP.busy); prova(D + ": esito non noto: lo si dice", /Non sappiamo se è entrata/.test(await pagP()), await pagP()); NO_PORTA = null;
  await blocco("", "12 persone").locator("[data-cnd=prpRifiuta]").click(); await m.waitForFunction(() => PRP && !PRP.busy && !PRP.lista.length); prova(D + ": rifiutata, il concerto non cambia", /8 persone/.test(VIVA.pasti.testo) && /Nessuna proposta da decidere/.test(await pagP())); prova(D + ": finite, il numero sparisce", !(await m.locator(".prp-num").count()) && (await m.getAttribute("#bShareHdr", "aria-label")) === "Condividi", await m.getAttribute("#bShareHdr", "aria-label"));
  /* chi ha proposto lo sa */
  await t.evaluate(() => cndVistaRitorno()); await t.waitForFunction(() => /ha accettato/.test(document.getElementById("cndVista").innerText)); prova(D + ": il collaboratore legge l'esito", /15:20/.test(await riga("Soundcheck").locator(".cnd-o").innerText()) && /Marta ha accettato la tua proposta/.test(await riga("Soundcheck").innerText()), await testo(t, "#cndVista")); await foto(t, `48 Gli esiti, ${D}`); await vai("pasti"); prova(D + ": e il no", /Marta non ha accettato 12 persone/.test(await testo(t, "#cndVista")), await testo(t, "#cndVista"));

  /* «Accetta da sole» */
  await pannello(); await m.click(`#cndPan [data-cnd=apriRiga][data-id="${COND[0].id}"]`); await m.waitForSelector("#cndPan .prp-auto"); await m.click("#cndPan .prp-auto"); await m.waitForSelector("#cndPan .prp-auto[aria-checked=true]"); prova(D + ": acceso per Tommaso e solo per Tommaso", COND[0].auto === true && !COND[1].auto && /entrano subito/.test(await testo(m, "#cndPan .prp-auto"))); await m.evaluate(() => document.querySelector("#cndPan .cnd-sotto").scrollIntoView({ block: "center" })); await foto(m, `49 Accetta da sole, ${D}`);
  await vai("orari"); await t.click("[data-cnd=prpModo]"); await riga("Cena").locator("[data-cnd=prpCambia]").click(); await riga("Cena").locator("[data-cnd=prpPiu]").click(); await t.evaluate(() => { const era = cndVistaLeggi; window.__lette = 0; cndVistaLeggi = () => { window.__lette++; era(); }; }); await t.click("[data-cnd=prpManda]"); await t.waitForFunction(() => !CND.V.prp.modo); prova(D + ": entrata, la pagina si rilegge subito", (await t.evaluate(() => window.__lette)) >= 1); await t.waitForFunction(() => !CND.V.prp.modo && /20:00/.test(document.getElementById("cndVista").innerText)); await t.waitForFunction(() => /Entrata subito/.test(document.getElementById("cndVista").innerText), null, { timeout: 6000 }); prova(D + ": entra subito, e chi l'ha mandata lo legge", celle("Cena")[1] === "20:00" && /Cena: 20:00/.test(VIVA.pasti.testo));
  await pannello(); await m.click("#cndPan [data-cnd=prpVedi]"); await m.waitForSelector("#cndPan [data-cnd=prpTorna]"); await foto(m, `50 Entrata da sola, ${D}`); prova(D + ": il proprietario la trova", /Entrata da sola/.test(await pagP()) && /Cena · Tommaso · oggi/.test(await pagP()), await pagP()); await m.click("#cndPan [data-cnd=prpTorna]"); await m.waitForFunction(() => PRP && !PRP.busy && !PRP.lista.length); prova(D + ": annullata, torna com'era", celle("Cena")[1] === "19:45" && /Cena: rimesso com’era prima\./.test(await pagP()), await pagP());
  /* tornare a sola lettura chiude ciò che aspetta: si chiede prima */
  COND[0].auto = false; nuova({ condiviso: COND[0].id, chi: TOMMASO.nome, nome: "Concerto", prima: { titolo: "Concerto", ora: "21:10" }, voluto: { ora: "21:20" } }); await pannello(); await m.waitForFunction(() => PRP.lista.length === 1); await m.click(`#cndPan [data-cnd=apriRiga][data-id="${COND[0].id}"]`); await m.click("#cndPan [data-dove=riga][data-v=guarda]"); await m.waitForSelector("#confirmModal:not([hidden])"); prova(D + ": si chiede prima di chiudere le sue proposte", /ancora da decidere si chiudono/.test(await testo(m, "#confirmModal")) && COND[0].livello === "propone"); await m.click("#cfmOk"); await m.waitForFunction(() => PRP && PRP.lista && !PRP.lista.length);
  await t.evaluate(() => cndVistaRitorno()); await t.waitForFunction(() => !document.querySelector("[data-cnd=prpModo]")); prova(D + ": tolto il ruolo, sparisce «Proponi»", !(await t.locator("[class*=prp-]").count())); await cm.close(); await ct.close();
}
PROP_SU = false; PROP = [];
/* ── IMPRONTA=<file>: a `condivisi_pasti` spento ogni schermata e ogni richiesta, scritte in un file. Si lancia due volte, su questa versione e (APP_ROOT) su quella di prima: i due file devono essere uguali ── */
if (process.env.IMPRONTA) for (const tel of FORME) {
  const passi = []; PASTI_SU = false; ACCESO = true; STATO_PORTA = 0; MAIL = false; rev = 0; versione = 0; chiamate.length = 0;
  VIVA = scheda(); RUB = [{ id: "r1", nome: "Luca", email: LUCA.email, parti: ["palco", "orari", "pasti"] }]; COND = [persona(TOMMASO), persona(ANNA, { parti: ["orari", "pasti"] }), persona(LUCA, { stato: "invitato", user_id: null })]; COND.forEach((c) => { delete c.pasti_solo; delete c.pasti_segnati; });
  const segna = async (p, n) => { await p.waitForTimeout(250); passi.push([n, await p.evaluate(() => ["#cndPan", "#cndProva", "#cndVista", "#cndInvito", "#schedaOv"].map((q) => { const e = document.querySelector(q); return e ? q + e.outerHTML : ""; }).join("\n")), JSON.stringify(chiamate).replace(/[0-9a-f]{64}/g, "<visto>")]); };   /* <visto>: impronta di un documento di prova che nasce nuovo a ogni giro */
  const c = await contesto(MARTA, tel), m = await pagina(c, "/app/"); await apri(m); await m.waitForFunction(() => CND.attivo === true); await produzione(m); await segna(m, "produzione");
  for (const [n, sez] of [["Cena"], ["Merenda"], ["Soundcheck"], ["Pranzo", "pasti"]]) { await apriPasto(m, n, sez); await segna(m, "foglio " + n); await m.evaluate(() => schedaVoceChiudi()); }
  await apriPasto(m, "Merenda"); await m.evaluate(() => { const i = document.querySelector("#schedaOv .pg-foglio .pg-tit"); i.value = "Spuntino"; i.dispatchEvent(new Event("input", { bubbles: true })); }); await m.click("#schedaOv .pg-foglio [data-sc=pp-salva]"); await m.waitForFunction(() => SC && !SC.ed && !SC.salvando); await segna(m, "rinominato");
  await m.evaluate(() => { schedaChiudi(true); cndApri(); }); await m.waitForFunction(() => CND.P && CND.P.lista && CND.P.rubrica); await segna(m, "pannello");
  await m.check("#cndPan input[data-dove=nuovo][value=pasti]"); await segna(m, "pasti accesi"); await m.uncheck("#cndPan input[data-dove=nuovo][value=pasti]"); await segna(m, "pasti spenti");
  await m.click(`#cndPan [data-cnd=apriRiga][data-id="${COND[0].id}"]`); await segna(m, "riga"); await m.check("#cndPan input[data-dove=riga][value=pasti]"); await segna(m, "riga cambiata"); await m.click("#cndPan [data-cnd=salvaRiga]"); await m.waitForSelector("#cndFrame");
  const finoInFondo = async () => { for (let i = 0; i < 9 && !(await m.locator("#cndProvaPie [data-cnd=finito]").count()); i++) { await m.waitForSelector("#cndProvaPie [data-cnd=avanti], #cndProvaPie [data-cnd=finito]", { timeout: 60000 }); await segna(m, "prova " + i); if (await m.locator("#cndProvaPie [data-cnd=avanti]").count()) await m.click("#cndProvaPie [data-cnd=avanti]"); await m.waitForTimeout(150); } await m.click("#cndProvaPie [data-cnd=finito]"); };
  await finoInFondo(); await m.waitForFunction(() => CND.P && !CND.P.aperta && !CND.P.busy); await segna(m, "salvata");
  await m.fill("#cndMail", "nuova.prova@example.com"); await m.click("#cndInvitaB"); await m.waitForSelector("#cndFrame"); await finoInFondo(); await m.waitForSelector("#cndTesto"); await segna(m, "invitata"); await c.close();
  for (const [u, pasti] of [[ANNA, VIVA.pasti.testo], [ANNA, ""], [TOMMASO, VIVA.pasti.testo]]) { VIVA.pasti.testo = pasti; const ct = await contesto(u, tel), t = await pagina(ct, "/app/?condiviso=" + PID); await t.waitForSelector("#cndVista .cnd-tb button"); for (const v of await t.evaluate(() => [...document.querySelectorAll("#cndVista .cnd-tb [data-v]")].map((b) => b.dataset.v))) { await t.locator(`#cndVista .cnd-tb [data-v="${v}"]`).click(); await segna(t, u.nome + " " + v); } passi.push(["risposta " + u.nome, JSON.stringify(ULTIMA), ""]); await ct.close(); }
  writeFileSync(process.env.IMPRONTA, JSON.stringify(passi, null, 1)); console.log("impronta: " + passi.length + " passi, " + passi.reduce((n, x) => n + x[1].length, 0) + " caratteri");
}
VIVA = null; PASTI_SU = false;
await browser.close();
prova("nessun errore in pagina", !errori.length, errori.join(" | "));
console.log(`condivisione a schermo: ${bene} prove, ${male.length} fallite`); process.exit(male.length ? 1 : 0);
