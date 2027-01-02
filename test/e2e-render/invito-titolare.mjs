/* INVITO CON UN LINK, lato titolare, a schermo (02/01/2027), FUORI dalla CI come gli altri e2e-*. Nessuna rete e nessun dato vero: cloud finto, le RPC cnd_* e la porta
   condiviso-link finte qui sotto (la porta vera è provata in supabase/tests/invito-link, sopra il database vero).
   Uso: zsh ~/COWORK/AGENTE/strumenti/a_turno.sh browser node test/e2e-render/invito-titolare.mjs     SCHERMATE=<cartella> salva le schermate */
import { createRequire } from "node:module";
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
const prova = (n, c, extra) => { if (c) bene++; else { male.push(n); console.log("  ✗ " + n + (extra === undefined ? "" : " · " + String(extra).slice(0, 300))); } };

const MARTA = { id: "11111111-1111-4111-8111-111111111111", email: "marta.conti@example.com", nome: "Marta Conti" };
const CODICE = "Ab3-_6789012345678901x", LINK = "https://stageplot.it/invito/#" + CODICE;
let COND, ACCESO = true, RISPOSTA, PERSA = false, chiamate, porte, n;
const db = new Db();
const messaggio = () => ({ it: "Ciao, ti ho dato accesso a un mio concerto su stageplot.it: vedi stage plot, orari e scaletta, sempre aggiornati.\n\nApri questo link ed entra con il tuo account Google:\n" + LINK + "\n\nÈ gratuito. Il link è personale e vale 7 giorni.",
  en: "Hi, I've given you access to one of my concerts on stageplot.it: you can see the stage plot, schedule and set list, always up to date.\n\nOpen this link and sign in with your Google account:\n" + LINK.replace("/#", "/?lang=en#") + "\n\nIt's free. The link is personal and valid for 7 days." });
const scade = () => new Date(Date.now() + 7 * 864e5).toISOString();
const riga = (o) => ({ id: "44444444-4444-4444-8444-44444444444" + n++, livello: "guarda", parti: ["palco", "orari", "scaletta"], stato: "invitato", link: true, etichetta: null, email: null, nome: null, scade_il: scade(), risposto_il: null, vede: { id: "V1", numero: 1, nome: "Versione 1" }, ...o });
function rpc(fn, a) {
  chiamate.push({ fn, a });
  if (fn === "cnd_miei") return { ok: true, attivo: ACCESO, inviti: [], concerti: [] };
  if (fn === "cnd_chi") return { ok: true, attivo: ACCESO, link: true, condivisi: COND.slice().reverse() };
  if (fn === "cnd_togli") { COND.find((x) => x.id === a.p_id).stato = "tolto"; return { ok: true, link_attivi: 0, inviti_aperti: 0 }; }
  return null;
}
function porta(q) {
  porte.push(q);
  if (RISPOSTA) return RISPOSTA;
  if (q.azione === "crea") { const x = riga({ etichetta: q.nome || null, parti: q.parti }); COND.push(x); return [200, { ok: true, id: x.id, link: LINK, messaggio: messaggio(), scade: x.scade_il, parti: x.parti, nome: x.etichetta }]; }
  const x = COND.find((c) => c.id === q.invito);
  return x ? [200, { ok: true, id: x.id, link: LINK, messaggio: messaggio(), scade: x.scade_il, parti: x.parti, nome: x.etichetta }] : [200, { ok: false, errore: "non_trovato" }];
}
const CORS = { "access-control-allow-origin": "https://stageplot.it", "access-control-allow-headers": "authorization,apikey,content-type,x-client-info" };
const browser = await pw[process.env.PW_BROWSER || "chromium"].launch(), errori = [];
async function contesto(telefono, lingua) {
  const ctx = await browser.newContext({ viewport: telefono ? { width: 390, height: 844 } : { width: 1440, height: 900 }, deviceScaleFactor: FOTO ? 2 : 1, isMobile: !!telefono, hasTouch: !!telefono, serviceWorkers: "block", locale: "it-IT", timezoneId: "Europe/Rome" });
  if (process.env.PW_BROWSER === "webkit") await ctx.addInitScript(() => { let t = ""; Object.defineProperty(navigator, "clipboard", { value: { writeText: (x) => { t = String(x); return Promise.resolve(); }, readText: () => Promise.resolve(t) } }); });   /* WebKit non ha il permesso: blocco appunti finto */
  else await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://stageplot.it" });
  await ctx.exposeFunction("__dbRun", (st, sc) => db.run(JSON.parse(st), sc));
  await ctx.exposeFunction("__cndRpc", (fn, a) => rpc(fn, JSON.parse(a)));
  const finto = FINTO_JS.replace(/var USER=\{.*?\};/, "var USER=" + JSON.stringify({ id: MARTA.id, email: MARTA.email }) + ";").replace(/rpc:function\(fn, args\)\{.*?error:null\}\); \}/,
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

for (const tel of [true, false]) {
  const D = tel ? "telefono" : "computer"; console.log(D); COND = []; chiamate = []; porte = []; RISPOSTA = null; n = 0;
  const c = await contesto(tel), m = await pagina(c, "/app/");
  await m.evaluate((id) => new Promise((ok) => window.__cloud.open(id, ok, true)), PID); await m.waitForFunction(() => CND.attivo === true);
  await m.evaluate(() => document.getElementById("bShare").click()); await m.waitForSelector("#cndPan [data-cnd=nuovo]");
  let t = await testo(m);
  prova(D + ": «Collaboratori», col titolo e la data del concerto", /Collaboratori Note d’inverno, venerdì 08\/01/.test(t), t);
  prova(D + ": nessuna domanda dell'indirizzo", !(await m.locator("#cndPan #cndMail, #cndPan input[type=email]").count()));
  prova(D + ": vuoto, e «Invita»", /Chi può entrare, 0 Ancora nessuno\./.test(t) && /Telefoni, targhe e note private li vedi solo tu\./.test(t), t);
  await foto(m, `titolare-0-vuoto-${D}`);

  /* 1. che cosa vede */
  await m.click("#cndPan [data-cnd=nuovo]"); await m.waitForSelector("#cndPan .cnd-fg");
  prova(D + ": di serie stage plot, orari e scaletta", (await m.evaluate(() => [...document.querySelectorAll(".cnd-fg input[type=checkbox]:checked")].map((x) => x.value).join())) === "palco,orari,scaletta");
  prova(D + ": le caselle stanno in colonna", await m.evaluate(() => new Set([...document.querySelectorAll(".cnd-fg .cnd-ck label")].map((l) => Math.round(l.getBoundingClientRect().left))).size === 1));
  await m.fill("#cndChiE", "Anna");
  await m.locator(".cnd-fg label", { hasText: "Pasti" }).click();
  prova(D + ": cambiare le parti non perde il nome", (await m.inputValue("#cndChiE")) === "Anna");
  await m.locator(".cnd-fg label", { hasText: "Pasti" }).click();
  prova(D + ": «Crea l’invito» si vede senza scorrere", await sopra(m, ".cnd-fg [data-cnd=crea]"));
  prova(D + ": primo foglio, niente testo tagliato", !(await largo(m, "#cndPan")).length, (await largo(m, "#cndPan")).join(" | "));
  await foto(m, `titolare-1-che-cosa-vede-${D}`);
  /* l'anteprima è facoltativa: si apre sopra, chiudendola il foglio è ancora lì */
  await m.click(".cnd-fg [data-cnd=prova]"); await m.waitForSelector("#cndFrame");
  prova(D + ": «Prova come» si apre sopra il foglio", await sopra(m, "#cndProva [data-cnd=chiudiProva].x"));
  await m.click("#cndProva [data-cnd=chiudiProva].x"); prova(D + ": chiusa l'anteprima si torna al foglio", (await m.locator(".cnd-fg #cndChiE").count()) === 1 && (await m.inputValue("#cndChiE")) === "Anna");

  /* 2. manda l'invito */
  await m.click(".cnd-fg [data-cnd=crea]"); await m.waitForSelector("#cndTesto");
  const q = porte.find((x) => x.azione === "crea");
  prova(D + ": «crea» col concerto, le parti, il nome e l'accesso", q && q.concerto === PID && q.parti.join() === "palco,orari,scaletta" && q.nome === "Anna" && q.token.length > 0, JSON.stringify(q));
  prova(D + ": un invito solo", porte.filter((x) => x.azione === "crea").length === 1);
  t = await testo(m, ".cnd-fg");
  prova(D + ": «Manda l’invito» e per chi", /Manda l’invito Anna: stage plot, orari e scaletta/.test(t), t);
  prova(D + ": il messaggio si legge tutto, col link", (await m.inputValue("#cndTesto")).includes(LINK) && await m.evaluate(() => { const a = document.getElementById("cndTesto"); return a.scrollHeight <= a.clientHeight + 2; }));
  prova(D + ": l'avviso «una persona sola»", /entra chi lo accetta per primo\. Mandalo nella chat di quella persona, non in un gruppo\./.test(t), t);
  prova(D + ": secondo foglio, niente testo tagliato", !(await largo(m, "#cndPan")).length, (await largo(m, "#cndPan")).join(" | "));
  await foto(m, `titolare-2-manda-${D}`);
  await m.click(".cnd-fg [data-cnd=copiaMsg]"); await m.waitForFunction(() => /Copiato/.test(document.body.innerText));
  prova(D + ": copia il messaggio italiano", (await m.evaluate(() => navigator.clipboard.readText())) === messaggio().it);
  await m.click(".cnd-fg [data-cnd=lingua][data-v=en]");
  prova(D + ": in inglese cambia il messaggio e il link di WhatsApp", (await m.inputValue("#cndTesto")) === messaggio().en && (await m.getAttribute(".cnd-fg a[href^='https://wa.me/']", "href")) === "https://wa.me/?text=" + encodeURIComponent(messaggio().en));
  await m.click(".cnd-fg [data-cnd=lingua][data-v=it]");
  if (tel) {
    prova(D + ": «Condividi…» accanto a WhatsApp", await m.evaluate(() => { const w = document.querySelector(".cnd-fg a[href^='https://wa.me/']").getBoundingClientRect(), s = document.querySelector(".cnd-fg [data-cnd=mandaMsg]"); return !!s && Math.abs(s.getBoundingClientRect().top - w.top) < 2; }));
    await m.click(".cnd-fg [data-cnd=mandaMsg]");
    prova(D + ": al foglio di sistema va il messaggio, e solo quello", (await m.evaluate(() => JSON.stringify(window.__mandati))) === JSON.stringify([{ text: messaggio().it }]));
  }
  await m.keyboard.press("Escape");
  prova(D + ": Esc chiude il foglio, non il pannello", (await m.locator(".cnd-fg").count()) === 0 && (await m.locator("#cndPan").count()) === 1);

  /* in attesa: si ricopia */
  await m.waitForFunction(() => /Inviti in attesa, 1/.test(document.getElementById("cndPan").innerText));
  t = await testo(m);
  prova(D + ": in attesa, col nome dato e la scadenza", /Anna Non ancora usato, scade il \d\d\/\d\d Stage plot, orari, scaletta/.test(t), t);
  await m.click("#cndPan [data-cnd=copiaLink]"); await m.waitForSelector("#cndTesto");
  prova(D + ": «Copia di nuovo» riapre il messaggio, senza creare un altro invito", porte.at(-1).azione === "copia" && porte.at(-1).invito === COND[0].id && COND.length === 1, JSON.stringify(porte.at(-1)));
  await m.click(".cnd-fg .cnd-largo[data-cnd=chiudiFoglio]");

  /* 4. chi è entrato */
  Object.assign(COND[0], { stato: "attivo", email: "anna.prova@example.com", nome: "Anna Prova", risposto_il: new Date().toISOString(), scade_il: null });
  COND.push(riga({ etichetta: "Luca", parti: ["orari", "logistica"] }));
  await m.evaluate(() => cndChi()); await m.waitForFunction(() => /Chi può entrare, 1/.test(document.getElementById("cndPan").innerText));
  t = await testo(m);
  prova(D + ": chi è entrato e con quale indirizzo", /Anna anna\.prova@example\.com Accesso oggi alle \d\d:\d\d Stage plot, orari, scaletta Togli/.test(t), t);
  prova(D + ": e l'invito che aspetta", /Inviti in attesa, 1 Luca Non ancora usato, scade il \d\d\/\d\d Orari, logistica Copia di nuovo Annulla/.test(t), t);
  prova(D + ": elenco, niente testo tagliato", !(await largo(m, "#cndPan")).length, (await largo(m, "#cndPan")).join(" | "));
  await foto(m, `titolare-4-collaboratori-${D}`);
  await m.click("#cndPan .cnd-pd >> nth=0");
  prova(D + ": toccando la riga si cambia che cosa vede", (await m.locator("#cndPan .cnd-sotto input[type=checkbox]").count()) === 7);
  await m.locator("#cndPan .cnd-sotto label", { hasText: "Logistica" }).click();
  prova(D + ": cambiato, compare «Salva»", (await m.locator("#cndPan [data-cnd=salvaRiga]").count()) === 1);
  await m.click("#cndPan .cnd-pd >> nth=0");

  /* annulla e togli, sempre con conferma */
  await m.click(`#cndPan [data-cnd=togliRiga][data-id="${COND[1].id}"]`); await m.waitForSelector("#confirmModal:not([hidden])");
  prova(D + ": annullare chiede conferma", /Annullare l’invito\?/.test(await testo(m, "#confirmModal")) && /Il link smette di funzionare\./.test(await testo(m, "#confirmModal")) && !chiamate.some((x) => x.fn === "cnd_togli"));
  await m.locator("#confirmModal button", { hasText: "Annulla l’invito" }).click(); await m.waitForFunction(() => /Invito annullato\./.test(document.getElementById("cndPan").innerText));
  prova(D + ": l'invito annullato sparisce", !/Luca/.test(await testo(m)), await testo(m));
  await m.click(`#cndPan [data-cnd=togliRiga][data-id="${COND[0].id}"]`); await m.waitForSelector("#confirmModal:not([hidden])");
  prova(D + ": togliere chiede conferma, col nome", /Togliere l’accesso a Anna\?/.test(await testo(m, "#confirmModal")));
  await m.locator("#confirmModal button", { hasText: "Togli l’accesso" }).click(); await m.waitForFunction(() => /non ha più accesso/.test(document.getElementById("cndPan").innerText));
  prova(D + ": tolto", COND[0].stato === "tolto" && /Chi può entrare, 0/.test(await testo(m)), await testo(m));

  /* il servizio che dice no */
  for (const [r, atteso] of [[[200, { ok: false, errore: "spento" }], /La condivisione con le persone non è attiva\./], [[429, { ok: false, errore: "troppi_tentativi" }], /numero massimo/]]) {
    RISPOSTA = r; await m.click("#cndPan [data-cnd=nuovo]"); await m.click(".cnd-fg [data-cnd=crea]");
    await m.waitForFunction(() => !CND.P.busy && !!document.querySelector(".cnd-fg .cnd-err"));
    prova(D + ": errore " + r[0] + " detto nel foglio", atteso.test(await testo(m, ".cnd-fg")), await testo(m, ".cnd-fg"));
    await m.click(".cnd-fg .cnd-bk"); RISPOSTA = null;
  }
  /* la risposta persa (rilettura della #767): l'invito c'è ma non si è visto; senza avviso il secondo tentativo ne fa un altro */
  for (const [come, prepara] of [["rete caduta", () => { PERSA = true; }], ["503", () => { RISPOSTA = [503, { ok: false, errore: "riprova" }]; }]]) {
    await m.click("#cndPan [data-cnd=nuovo]"); await m.fill("#cndChiE", "Persa " + come);
    const prima = { crea: porte.filter((x) => x.azione === "crea").length, chi: chiamate.filter((x) => x.fn === "cnd_chi").length };
    prepara(); await m.click(".cnd-fg [data-cnd=crea]");
    await m.waitForFunction(() => /Non so se l’invito è stato creato/.test(document.getElementById("cndPan").innerText), null, { timeout: 8000 }).catch(() => {});
    PERSA = false; RISPOSTA = null;
    t = await testo(m);
    prova(D + ", " + come + ": si dice di guardare in «Inviti in attesa»", /Non so se l’invito è stato creato: guarda in «Inviti in attesa» prima di crearne un altro\./.test(t), t);
    prova(D + ", " + come + ": l'elenco è riletto e il foglio si chiude", chiamate.filter((x) => x.fn === "cnd_chi").length > prima.chi && !(await m.locator(".cnd-fg").count()) && porte.filter((x) => x.azione === "crea").length === prima.crea + 1);
    if (come === "rete caduta") { prova(D + ": l'invito creato si vede", /Persa rete caduta Non ancora usato/.test(t), t); prova(D + ": l'avviso si vede senza scorrere", await sopra(m, "#cndMsg")); }
    if (await m.locator(".cnd-fg .cnd-bk").count()) await m.click(".cnd-fg .cnd-bk");
  }
  prova(D + ": il link non resta nel browser", !(await m.evaluate((k) => JSON.stringify({ ...localStorage, ...sessionStorage }).includes(k), CODICE)));
  await c.close();
}

/* in inglese, dal telefono */
{
  COND = []; chiamate = []; porte = []; RISPOSTA = null; n = 0; console.log("inglese");
  const c = await contesto(true, "en"), m = await pagina(c, "/app/");
  await m.evaluate((id) => new Promise((ok) => window.__cloud.open(id, ok, true)), PID); await m.waitForFunction(() => CND.attivo === true && document.documentElement.lang === "en");
  await m.evaluate(() => document.getElementById("bShare").click()); await m.waitForSelector("#cndPan [data-cnd=nuovo]");
  let t = await testo(m); prova("inglese: il pannello", /Collaborators/.test(t) && /Who can get in, 0/.test(t) && !/Collaboratori|Chi può/.test(t), t);
  await m.click("#cndPan [data-cnd=nuovo]"); t = await testo(m, ".cnd-fg");
  prova("inglese: primo foglio", /Who is it for\? \(optional\)/.test(t) && /Create invitation/.test(t) && !/Che cosa|invito/i.test(t), t);
  await foto(m, "titolare-5-che-cosa-vede-en");
  await m.click(".cnd-fg [data-cnd=crea]"); await m.waitForSelector("#cndTesto");
  prova("inglese: il messaggio parte in inglese", (await m.inputValue("#cndTesto")) === messaggio().en);
  t = await testo(m, ".cnd-fg"); prova("inglese: secondo foglio", /Send the invitation/.test(t) && /whoever accepts it first gets in/.test(t), t);
  prova("inglese: niente testo tagliato", !(await largo(m, "#cndPan")).length, (await largo(m, "#cndPan")).join(" | "));
  await foto(m, "titolare-6-manda-en");
  await c.close();
}

prova("nessun errore nella pagina", !errori.length, errori.join(" | "));
await browser.close();
console.log("invito, titolare: " + bene + " bene, " + male.length + " male");
process.exit(male.length ? 1 : 0);
