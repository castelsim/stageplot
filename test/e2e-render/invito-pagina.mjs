/* LA PAGINA DELL'INVITO CON LINK, a schermo (02/01/2027), FUORI dalla CI come gli altri e2e-*. Nessuna rete e nessun dato vero: il sito è servito dai file,
   il servizio e l'accesso sono finti qui sotto. Il giro di Google passa dal VERO /accedi/google/ (ritorno.js), con Google finto al posto di accounts.google.com.
   Uso: zsh ~/COWORK/AGENTE/strumenti/a_turno.sh browser node test/e2e-render/invito-pagina.mjs     SCHERMATE=<cartella> salva le schermate */
import { createRequire } from "node:module";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
const pw = createRequire((process.env.REVIEW_DIR || homedir() + "/COWORK/STAGEPLOT/review") + "/package.json")("playwright");
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../.."), FOTO = process.env.SCHERMATE || "";
const T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };
if (FOTO) mkdirSync(FOTO, { recursive: true });
let bene = 0; const male = [];
const prova = (n, c, extra) => { if (c) bene++; else { male.push(n); console.log("  ✗ " + n + (extra === undefined ? "" : " · " + String(extra).slice(0, 300))); } };

const SB = "https://vsodplqkuvnsdiikvmjb.supabase.co", CODICE = "Ab3-_6789012345678901x", PID = "10000000-0000-4000-8000-0000000000a1";
const ANNA = { id: "22222222-2222-4222-8222-222222222222", email: "anna.prova@example.com" };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
let emessi = 0;   // ogni token emesso è diverso da quelli di prima
const sessione = (u) => { const exp = Math.floor(Date.now() / 1000) + 3600; return { access_token: b64({ alg: "HS256" }) + "." + b64({ sub: u.id, email: u.email, exp, jti: ++emessi }) + ".x", token_type: "bearer", expires_in: 3600, expires_at: exp, refresh_token: "finto", user: { id: u.id, aud: "authenticated", email: u.email, user_metadata: {}, app_metadata: { provider: "google" } } }; };

/* che cosa risponde la porta finta: si cambia caso per caso */
let G, richieste, indirizzi, errori, accessi;
function nuovoCaso(extra) { G = { guarda: [200, { ok: true, stato: "aperto", parti: ["palco", "orari", "scaletta"] }], accetta: [200, { ok: true, progetto: PID }], utente: ANNA, ...extra }; richieste = []; indirizzi = []; errori = []; accessi = []; }

const browser = await pw[process.env.PW_BROWSER || "chromium"].launch();
async function apri({ telefono = true, ua, dentro, url = "https://stageplot.it/invito/#" + CODICE } = {}) {
  const ctx = await browser.newContext({ viewport: telefono ? { width: 390, height: 844 } : { width: 1440, height: 900 }, deviceScaleFactor: FOTO ? 2 : 1, isMobile: !!telefono, hasTouch: !!telefono, serviceWorkers: "block", locale: "it-IT", timezoneId: "Europe/Rome", ...(ua ? { userAgent: ua } : {}) });
  if (process.env.PW_BROWSER === "webkit") await ctx.addInitScript(() => { let t = ""; Object.defineProperty(navigator, "clipboard", { value: { writeText: (x) => { t = String(x); return Promise.resolve(); }, readText: () => Promise.resolve(t) } }); });   /* WebKit non ha il permesso: blocco appunti finto */
  else await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://stageplot.it" });
  if (dentro) await ctx.addInitScript((s) => { if (location.hostname === "stageplot.it" && !sessionStorage.getItem("giaMesso")) { sessionStorage.setItem("giaMesso", "1"); localStorage.setItem("sb-vsodplqkuvnsdiikvmjb-auth-token", s); } }, JSON.stringify(sessione(dentro)));
  await ctx.route("**/*", async (route) => {
    const req = route.request(), u = new URL(req.url());
    indirizzi.push({ url: req.url(), referer: req.headers().referer || "" });
    const json = (status, body) => route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" }, body: JSON.stringify(body) });
    if (u.origin === SB) {
      if (req.method() === "OPTIONS") return json(200, {});
      if (u.pathname === "/functions/v1/condiviso-link") {
        const q = JSON.parse(req.postData() || "{}"), tok = (req.headers().authorization || "").replace(/^Bearer /, "");
        richieste.push({ ...q, token: tok, apikey: !!req.headers().apikey });
        const risposta = typeof G[q.azione] === "function" ? G[q.azione](q, tok) : G[q.azione];
        const [st, corpo] = risposta || [400, { ok: false, errore: "richiesta_non_valida" }];
        return json(st, corpo);
      }
      if (u.pathname === "/functions/v1/submit-feedback") { richieste.push({ segnalazione: req.postData() || "" }); return json(200, { ok: true }); }
      if (u.pathname.startsWith("/auth/v1/")) accessi.push(u.pathname.slice(9) + (u.searchParams.get("grant_type") ? ":" + u.searchParams.get("grant_type") : ""));
      if (u.pathname === "/auth/v1/token") return G.authGiu ? route.abort() : json(200, sessione(G.utente));
      if (u.pathname === "/auth/v1/user") return json(200, sessione(G.utente).user);
      if (u.pathname === "/auth/v1/logout") return json(204, {});
      return json(404, {});
    }
    if (u.hostname === "accounts.google.com") {
      const torna = u.searchParams.get("redirect_uri") + "#id_token=finto&state=" + u.searchParams.get("state");
      return route.fulfill({ status: 200, contentType: T[".html"], body: "<script>location.replace(" + JSON.stringify(torna) + ")</script>" });
    }
    if (u.hostname === "stageplot.it") {
      if (u.pathname === "/app/") return route.fulfill({ status: 200, contentType: T[".html"], body: "<!doctype html><title>app finta</title><p>app" });
      let f = join(ROOT, decodeURIComponent(u.pathname));
      if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
      if (!f.startsWith(ROOT) || !existsSync(f)) return route.fulfill({ status: 404, body: "no" });
      return route.fulfill({ status: 200, contentType: T[extname(f)] || "application/octet-stream", body: readFileSync(f) });
    }
    return route.abort();
  });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errori.push(String(e)));
  page.on("console", (m) => { if (/Content Security Policy|Refused to/i.test(m.text()) && !/frame-ancestors' is ignored/.test(m.text())) errori.push(m.text()); });   // l'avviso su frame-ancestors è di tutte le pagine del sito
  await page.goto(url);
  return { ctx, page };
}
const testo = (page) => page.evaluate(() => (document.querySelector("main")?.innerText || "(fuori dalla pagina: " + location.href + ")").replace(/\s+/g, " ").trim());
const aspetta = async (page, re) => { try { await page.waitForFunction((s) => new RegExp(s).test(document.querySelector("main")?.innerText.replace(/\s+/g, " ") || ""), re.source, { timeout: 8000 }); return true; } catch { return false; } };
const foto = async (page, nome) => { if (FOTO) { await page.evaluate(() => document.fonts.ready); await page.screenshot({ path: join(FOTO, nome + ".png") }); } };
const nonEsce = (nome) => {
  prova(nome + ": il codice non è in nessun indirizzo richiesto né nella provenienza", !indirizzi.slice(1).some((x) => (x.url + " " + x.referer).includes(CODICE)), JSON.stringify(indirizzi.slice(1).filter((x) => (x.url + x.referer).includes(CODICE))));
  prova(nome + ": niente errori nella pagina e niente bloccato dalla regola di sicurezza", !errori.length, errori.join(" | "));
};

/* 1. il giro intero, dal telefono: aprire, entrare con Google, accettare */
{
  nuovoCaso();
  const { ctx, page } = await apri();
  prova("si vede l'invito", await aspetta(page, /Ti hanno invitato a un concerto/), await testo(page));
  const t = await testo(page);
  prova("dice che cosa si vedrà", /Entra per vedere stage plot, orari e scaletta, sempre aggiornati\./.test(t), t);
  prova("prima di entrare avvisa che nome e indirizzo si vedranno", /Chi ti ha invitato vedrà il nome e l’indirizzo del tuo account\./.test(t), t);
  prova("il codice è tolto dalla barra", page.url() === "https://stageplot.it/invito/", page.url());
  prova("aprire non accetta", richieste.length === 1 && richieste[0].azione === "guarda" && richieste[0].codice === CODICE && !richieste[0].token && richieste[0].apikey, JSON.stringify(richieste));
  prova("niente scorre di lato", await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await foto(page, "pagina-1-entra-telefono");
  await page.reload();
  prova("ricaricando l'invito resta", await aspetta(page, /Ti hanno invitato a un concerto/), await testo(page));
  await page.getByRole("button", { name: "Entra con Google" }).click();
  prova("tornati da Google si dice con quale indirizzo, e si chiede di accettare", await aspetta(page, /Sei entrato come anna\.prova@example\.com/), await testo(page));
  prova("entrare non accetta da sé", !richieste.some((r) => r.azione === "accetta"), JSON.stringify(richieste));
  prova("l'avviso su nome e indirizzo resta", /vedrà il nome e l’indirizzo/.test(await testo(page)));
  await foto(page, "pagina-2-accetta-telefono");
  await page.getByRole("button", { name: "Accetta", exact: true }).click();
  await page.waitForURL(/\/app\/\?condiviso=/, { timeout: 8000 }).catch(() => {});
  prova("accettato: si apre il concerto", page.url() === "https://stageplot.it/app/?condiviso=" + PID, page.url());
  const a = richieste.find((r) => r.azione === "accetta");
  prova("l'accettazione porta il codice e l'accesso della persona", a && a.codice === CODICE && a.token.split(".").length === 3, JSON.stringify(a));
  prova("il codice non resta nel browser", !(await page.evaluate((c) => JSON.stringify([sessionStorage, localStorage].map((s) => Object.entries(s))).includes(c), CODICE)));
  nonEsce("giro intero");
  await ctx.close();
}

/* 2. già usato, scaduto, link inventato, senza codice */
{
  nuovoCaso({ guarda: [200, { ok: true, stato: "usato" }] });
  const { ctx, page } = await apri();
  prova("usato: lo dice e dice che cosa fare", await aspetta(page, /Questo invito è già stato usato\. Chiedi un link nuovo a chi ti ha invitato\./), await testo(page));
  prova("usato, fuori: c'è «L’hai già accettato tu? Entra», non il pulsante grande", /L’hai già accettato tu\? Entra/.test(await testo(page)) && !(await page.getByRole("button", { name: "Entra con Google" }).count()));
  await foto(page, "pagina-3-usato-telefono");
  G.guarda = [200, { ok: true, stato: "dentro", progetto: PID }];
  await page.getByRole("button", { name: /L’hai già accettato tu/ }).click();
  await page.waitForURL(/\/app\/\?condiviso=/, { timeout: 8000 }).catch(() => {});
  prova("chi l'aveva accettato rientra e va al concerto", page.url() === "https://stageplot.it/app/?condiviso=" + PID, page.url());
  nonEsce("usato");
  await ctx.close();
}
{
  nuovoCaso({ guarda: [200, { ok: true, stato: "scaduto" }] });
  const { ctx, page } = await apri();
  prova("scaduto", await aspetta(page, /Questo invito è scaduto\. Chiedi un link nuovo a chi ti ha invitato\./), await testo(page));
  prova("scaduto: nessun pulsante per entrare", !(await page.locator("main").getByRole("button").count()), await testo(page));
  await ctx.close();
}
{
  nuovoCaso({ guarda: [200, { ok: false, errore: "non_valido" }] });
  const { ctx, page } = await apri();
  prova("link inventato", await aspetta(page, /Questo link non è valido\./), await testo(page));
  prova("link inventato: non si dice niente di un concerto", !/Ti hanno invitato|stage plot, orari/.test(await testo(page)));
  await ctx.close();
}
{
  nuovoCaso();
  const { ctx, page } = await apri({ url: "https://stageplot.it/invito/" });
  prova("senza codice: link non valido, senza chiedere niente al servizio", await aspetta(page, /Questo link non è valido\./) && !richieste.length, await testo(page));
  await page.goto("https://stageplot.it/invito/#" + CODICE.slice(3));   // cambia solo il cancelletto: la pagina si ricarica da sé
  prova("codice tagliato: non valido", await aspetta(page, /Questo link non è valido\./) && !richieste.length, await testo(page));
  await ctx.close();
}

/* 3. il proprio invito, chi è già dentro, l'account sbagliato, i limiti e la rete */
{
  nuovoCaso({ guarda: [200, { ok: true, stato: "tuo", progetto: PID }] });
  const { ctx, page } = await apri({ dentro: ANNA });
  prova("il proprio invito lo si dice", await aspetta(page, /Questo è un tuo invito\./), await testo(page));
  prova("e non si accetta", !(await page.getByRole("button", { name: "Accetta", exact: true }).count()));
  prova("si può aprire il concerto", (await page.getByRole("link", { name: "Apri il concerto" }).getAttribute("href")) === "/app/?p=" + PID);
  prova("chi è già entrato nel sito manda il suo accesso", richieste[0] && richieste[0].token.split(".").length === 3, JSON.stringify(richieste));
  await ctx.close();
}
{
  nuovoCaso({ guarda: [200, { ok: true, stato: "dentro", progetto: PID }] });
  const { ctx, page } = await apri({ dentro: ANNA });
  await page.waitForURL(/\/app\/\?condiviso=/, { timeout: 8000 }).catch(() => {});
  prova("già dentro: diritto al concerto, senza consumare il link", page.url() === "https://stageplot.it/app/?condiviso=" + PID && !richieste.some((r) => r.azione === "accetta"), page.url());
  await ctx.close();
}
{
  nuovoCaso({ accetta: [200, { ok: false, errore: "usato" }] });
  const { ctx, page } = await apri({ dentro: ANNA });
  await aspetta(page, /Sei entrato come/);
  await page.getByRole("button", { name: "Accetta", exact: true }).click();
  prova("l'ha accettato un altro nel frattempo: lo si dice", await aspetta(page, /Questo invito è già stato usato\./), await testo(page));
  prova("con quale account si era, e si può cambiare", /Sei entrato come anna\.prova@example\.com/.test(await testo(page)) && await page.getByRole("button", { name: "Cambia account" }).count() === 1, await testo(page));
  G.guarda = [200, { ok: true, stato: "aperto", parti: ["orari"] }];
  G.utente = { id: "33333333-3333-4333-8333-333333333333", email: "altra@example.com" };
  await page.getByRole("button", { name: "Cambia account" }).click();
  prova("cambiando account si ripassa da Google e l'invito è ancora lì", await aspetta(page, /Sei entrato come altra@example\.com/), await testo(page));
  nonEsce("cambio account");
  await ctx.close();
}
{
  nuovoCaso({ guarda: [429, { ok: false, errore: "troppi_tentativi" }] });
  const { ctx, page } = await apri();
  prova("troppi tentativi", await aspetta(page, /Troppi tentativi\. Riprova fra un’ora\./), await testo(page));
  await ctx.close();
}
{
  nuovoCaso({ guarda: [503, { ok: false, errore: "riprova" }] });
  const { ctx, page } = await apri();
  prova("servizio che non risponde", await aspetta(page, /Non riesco a collegarmi\./), await testo(page));
  G.guarda = [200, { ok: true, stato: "aperto", parti: ["orari"] }];
  await page.getByRole("button", { name: "Riprova" }).click();
  prova("«Riprova» riprova con lo stesso codice", await aspetta(page, /Entra per vedere orari, sempre aggiornati\./) && richieste.at(-1).codice === CODICE, await testo(page));
  await ctx.close();
}
{
  nuovoCaso();
  const { ctx, page } = await apri();
  await aspetta(page, /Ti hanno invitato/);
  await page.goto("https://stageplot.it/invito/#" + CODICE.slice(1));
  prova("un link rotto non ripiega sull'invito aperto prima", await aspetta(page, /Questo link non è valido\./), await testo(page));
  await ctx.close();
}

/* 4. dentro un'app dove Google non fa entrare */
{
  nuovoCaso();
  const { ctx, page } = await apri({ ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0" });
  prova("si consiglia Safari o Chrome", await aspetta(page, /Se Google non ti fa entrare, apri questo link in Safari o Chrome\./), await testo(page));
  await page.getByRole("button", { name: "Copia il link" }).click();
  prova("il link copiato è quello intero, col codice", await page.evaluate(() => navigator.clipboard.readText()) === "https://stageplot.it/invito/#" + CODICE);
  prova("lo dice", await aspetta(page, /Copiato/));
  await ctx.close();
}

/* 5. in inglese, dal computer */
{
  nuovoCaso();
  const { ctx, page } = await apri({ telefono: false, url: "https://stageplot.it/invito/?lang=en#" + CODICE });
  prova("in inglese", await aspetta(page, /You have been invited to a concert Sign in to see the stage plot, schedule and set list, always up to date\./), await testo(page));
  prova("la pagina si dichiara in inglese", await page.evaluate(() => document.documentElement.lang === "en" && /invit/i.test(document.title)));
  await foto(page, "pagina-4-entra-computer-en");
  await page.getByRole("button", { name: "Sign in with Google" }).click();
  prova("tornati da Google resta inglese", await aspetta(page, /You are signed in as anna\.prova@example\.com/), await testo(page));
  await page.getByRole("button", { name: "Accept", exact: true }).click();
  await page.waitForURL(/\/app\/\?condiviso=/, { timeout: 8000 }).catch(() => {});
  prova("e il concerto si apre in inglese", page.url() === "https://stageplot.it/app/?condiviso=" + PID + "&lang=en", page.url());
  nonEsce("inglese");
  await ctx.close();
}
/* 7. «Scrivici», come su tutte le pagine pubbliche: ciò che parte non porta il codice */
{
  nuovoCaso();
  const { ctx, page } = await apri({ dentro: ANNA });
  await aspetta(page, /Sei entrato come/);
  const casella = await page.waitForSelector(".sg-voce:visible", { timeout: 8000 }).catch(() => null);   // sul telefono: la voce in fondo alla pagina
  prova("c'è la casella «Scrivici»", !!casella);
  if (casella) {
    await foto(page, "pagina-6-scrivici-telefono");
    await casella.click(); await page.fill("#sg-msg", "Non riesco ad accettare l'invito, mi aiutate?"); await page.click("#sg-invia");
    for (let i = 0; i < 40 && !richieste.some((r) => r.segnalazione); i++) await page.waitForTimeout(100);
    const s = richieste.find((r) => r.segnalazione);
    prova("la segnalazione parte, con l'indirizzo della pagina e senza il codice", !!s && s.segnalazione.includes("https://stageplot.it/invito/") && !s.segnalazione.includes(CODICE), s && s.segnalazione);
  }
  nonEsce("scrivici");
  await ctx.close();
}

/* 6. lo scuro del telefono */
{
  nuovoCaso();
  const { ctx, page } = await apri();
  await page.emulateMedia({ colorScheme: "dark" });
  await aspetta(page, /Ti hanno invitato/);
  await foto(page, "pagina-5-scuro-telefono");
  await ctx.close();
}

/* 8. la pagina lasciata aperta (la rilettura della #767): l'accesso si rilegge a ogni chiamata, al 401 si rinnova una volta, e nessuno viene buttato fuori */
const CHIAVE_AUTH = "sb-vsodplqkuvnsdiikvmjb-auth-token", BEA = { id: "33333333-3333-4333-8333-333333333333", email: "bea@example.com" };
const salva = (page, x) => page.evaluate(([k, v]) => localStorage.setItem(k, v), [CHIAVE_AUTH, JSON.stringify(x)]);
const salvato = (page) => page.evaluate((k) => localStorage.getItem(k), CHIAVE_AUTH);
const premiAccetta = (page) => page.getByRole("button", { name: "Accetta", exact: true }).click({ timeout: 5000 }).catch(() => {});
const alConcerto = (page, ms = 8000) => page.waitForURL(/\/app\/\?condiviso=/, { timeout: ms }).then(() => true, () => false);
const accettate = () => richieste.filter((r) => r.azione === "accetta");
{
  nuovoCaso();
  const { ctx, page } = await apri({ dentro: ANNA });
  await aspetta(page, /Sei entrato come/);
  const vecchio = sessione(ANNA); vecchio.expires_at = Math.floor(Date.now() / 1000) - 60; await salva(page, vecchio);
  await premiAccetta(page);
  prova("token scaduto a pagina aperta: si rinnova prima di accettare", await alConcerto(page) && accettate().length === 1 && accettate()[0].token !== vecchio.access_token && accettate()[0].token !== richieste[0].token && accessi.includes("token:refresh_token"), JSON.stringify({ accessi, n: accettate().length }));
  prova("nessuna uscita", !accessi.includes("logout"), accessi.join());
  await ctx.close();
}
{
  let n = 0;
  nuovoCaso({ accetta: () => (++n === 1 ? [401, { ok: false, errore: "non_autenticato" }] : [200, { ok: true, progetto: PID }]) });
  const { ctx, page } = await apri({ dentro: ANNA });
  await aspetta(page, /Sei entrato come/);
  await premiAccetta(page);
  prova("401: una seconda prova col token rinnovato, e si entra", await alConcerto(page) && accettate().length === 2 && accettate()[0].token !== accettate()[1].token && !accessi.includes("logout"), JSON.stringify({ accessi, t: accettate().map((r) => r.token.slice(-20)) }));
  await ctx.close();
}
{
  nuovoCaso({ accetta: [401, { ok: false, errore: "non_autenticato" }] });
  const { ctx, page } = await apri({ dentro: ANNA });
  await aspetta(page, /Sei entrato come/);
  await premiAccetta(page);
  prova("401 anche dopo: si chiede di entrare", await aspetta(page, /Entra con Google/) && accettate().length === 2, await testo(page) + " " + accettate().length);
  prova("senza uscire: l'accesso dell'editor resta", !accessi.includes("logout") && !!(await salvato(page)), accessi.join());
  await ctx.close();
}
{
  nuovoCaso();
  const { ctx, page } = await apri({ dentro: ANNA });
  await aspetta(page, /Sei entrato come/);
  G.utente = BEA; await salva(page, sessione(BEA));
  await premiAccetta(page);
  prova("account cambiato in un'altra scheda: non si accetta, si mostra quello nuovo", await aspetta(page, /Sei entrato come bea@example\.com/) && !accettate().length, await testo(page) + " " + accettate().length);
  await premiAccetta(page);
  prova("e poi si accetta con quello che si legge", await alConcerto(page) && accettate().length === 1, JSON.stringify(accettate().length));
  await ctx.close();
}
/* 9. rete lenta o giù con un accesso salvato: chi è già dentro non deve leggere «già stato usato» */
{
  nuovoCaso({ authGiu: true, guarda: (q, tok) => [200, tok ? { ok: true, stato: "dentro", progetto: PID } : { ok: true, stato: "usato" }] });
  const vecchia = sessione(ANNA); vecchia.expires_at = Math.floor(Date.now() / 1000) - 60;
  const { ctx, page } = await apri({ url: "https://stageplot.it/invito/" });
  await salva(page, vecchia);
  await page.goto("https://stageplot.it/invito/#" + CODICE);
  const giu = await page.waitForFunction(() => /Non riesco a collegarmi\./.test(document.querySelector("main")?.innerText || ""), null, { timeout: 20000 }).then(() => true, () => false);
  prova("accesso salvato e rete giù: «Non riesco a collegarmi», non «già usato»", giu && !richieste.length, await testo(page) + " " + JSON.stringify(richieste));
  G.authGiu = false;
  if (giu) await page.getByRole("button", { name: "Riprova" }).click();
  prova("tornata la rete si va al concerto", await alConcerto(page, 45000), page.url());
  await ctx.close();
}
/* 10. il ritorno dal login di riserva di Supabase (?code=, senza una sessione già salvata) */
async function ritorno(url) {
  const { ctx, page } = await apri({ url: "https://stageplot.it/invito/nulla-prima" });
  await page.evaluate(([c]) => { sessionStorage.setItem("sp_invito", c); localStorage.setItem("sb-vsodplqkuvnsdiikvmjb-auth-token-code-verifier", JSON.stringify("verificatore-di-prova-abbastanza-lungo")); }, [CODICE]);
  await page.goto(url);
  return { ctx, page };
}
for (const [lg, url, dopo, chi] of [["it", "https://stageplot.it/invito/?code=codice-di-prova", "https://stageplot.it/invito/", /Sei entrato come anna\.prova@example\.com/],
  ["en", "https://stageplot.it/invito/?lang=en&code=codice-di-prova", "https://stageplot.it/invito/?lang=en", /You are signed in as anna\.prova@example\.com/]]) {
  nuovoCaso();
  const { ctx, page } = await ritorno(url);
  prova(lg + ", ritorno con ?code=: si è dentro, non di nuovo «Entra con Google»", await aspetta(page, chi), await testo(page) + " " + accessi.join());
  prova(lg + ": il codice è stato scambiato", accessi.includes("token:pkce"), accessi.join());
  prova(lg + ": la barra è pulita", page.url() === dopo, page.url());
  await ctx.close();
}
{
  nuovoCaso();
  const { ctx, page } = await ritorno("https://stageplot.it/invito/?error=access_denied&error_description=x#error=access_denied&error_description=x");
  prova("ritorno con un errore: l'invito è ancora lì, non «link non valido»", await aspetta(page, /Ti hanno invitato a un concerto/), await testo(page));
  prova("e la barra è pulita", page.url() === "https://stageplot.it/invito/", page.url());
  await ctx.close();
}

await browser.close();
console.log("invito, pagina di arrivo: " + bene + " bene, " + male.length + " male");
process.exit(male.length ? 1 : 0);
