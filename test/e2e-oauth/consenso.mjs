/* Banco di prova nel browser della pagina di consenso OAuth (/oauth/consent/, O2 22/12/2026), FUORI dalla CI come gli altri e2e.
   Il sito si serve dall'albero del repo come se fosse https://stageplot.it; Supabase è FINTO (un oggetto in memoria, nessuna rete);
   ogni indirizzo fuori da stageplot.it riceve una pagina vuota ed è registrato (così si vede dove il browser avrebbe portato l'utente).
   Prova, in Chromium e WebKit, a 390 px (iPhone) e 1280 px: consenso (Consenti, Nega), login (ritorno con lo stesso id),
   già consentito, richiesta scaduta, id mancante o malformato. Uso: node test/e2e-oauth/consenso.mjs [cartella-foto] */
import { createRequire } from "node:module";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
const require = createRequire((process.env.REVIEW_DIR || homedir() + "/COWORK/STAGEPLOT/review") + "/package.json");
const { chromium, webkit } = require("playwright");
const ROOT = process.env.SP_ROOT || join(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = process.argv[2]; if (OUT) mkdirSync(OUT, { recursive: true });
const T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png" };
let n = 0, ko = 0; const ok = (c, m) => { n++; if (!c) { ko++; console.log("  ✗", m); } else console.log("  ✓", m); };
const ID = "auth_Abc123-xyz";

/* il finto Supabase: window.__SCEN decide cosa risponde; window.__LOG registra le chiamate */
const FINTO = `(function(){
  var S=window.__SCEN||{}, L=window.__LOG=[]; var push=L.push.bind(L); L.push=function(x){ console.log("LOG "+JSON.stringify(x)); return push(x); };
  var ok=function(d){return Promise.resolve({data:d,error:null});};
  var dett=S.dettagli===undefined?{authorization_id:${JSON.stringify(ID)},redirect_uri:"https://claude.ai/api/mcp/auth_callback",client:{name:"Claude",uri:"https://claude.ai"},user:{email:"prova@example.org"}}:S.dettagli;
  window.supabase={createClient:function(){return{auth:{
    getSession:function(){return ok({session:(window.__uscito||S.senzaSessione||(S.serveCode&&!window.__scambiato))?null:{user:{email:"prova@example.org"}}});},
    exchangeCodeForSession:function(c){L.push(["scambio",c]);window.__scambiato=true;return ok({});},
    signOut:function(o){L.push(["esci",o&&o.scope]);window.__uscito=true;return ok({});},
    signInWithOAuth:function(o){L.push(["riserva",o.options.redirectTo]);return ok({});},
    oauth:{
      getAuthorizationDetails:function(id){L.push(["dettagli",id]);return S.dettagliErrore?Promise.resolve({data:null,error:{message:"scaduta",status:S.dettagliErrore===401?401:404}}):ok(dett);},
      approveAuthorization:function(id,o){L.push(["approva",id,!!(o&&o.skipBrowserRedirect)]);return new Promise(function(r){setTimeout(function(){r({data:{redirect_url:"https://claude.ai/api/mcp/auth_callback?code=C1"},error:null});},150);});},
      denyAuthorization:function(id,o){L.push(["nega",id,!!(o&&o.skipBrowserRedirect)]);return ok({redirect_url:"https://claude.ai/api/mcp/auth_callback?error=access_denied"});}
    }}};}};
})();`;

async function apri(br, [w, h, mob], scen, query, { dark = false } = {}) {
  const ctx = await br.newContext({ viewport: { width: w, height: h }, isMobile: mob, hasTouch: mob, deviceScaleFactor: mob ? 2 : 1, serviceWorkers: "block", locale: "it-IT", colorScheme: dark ? "dark" : "light" });
  const p = await ctx.newPage(); p.__err = []; p.__fuori = [];
  p.on("pageerror", (e) => p.__err.push(e.message)); p.__log = []; p.on("console", (m) => { if (m.text().startsWith("LOG ")) p.__log.push(JSON.parse(m.text().slice(4))); if (m.type() === "error" && !/Failed to load resource|ERR_FAILED|net::|frame-ancestors/.test(m.text())) p.__err.push(m.text()); });
  await p.addInitScript((s) => { window.__SCEN = s; const f = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { console.log("LOG " + JSON.stringify(["ss", k, v])); return f.call(this, k, v); }; }, scen);
  await ctx.route("**/*", (r) => {
    const u = new URL(r.request().url());
    if (u.hostname !== "stageplot.it") { p.__fuori.push(u.href); return r.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>fuori</title>" }); }
    if (u.pathname === "/vendor/supabase.min.js") return r.fulfill({ status: 200, contentType: "text/javascript", body: FINTO });
    let f = join(ROOT, decodeURIComponent(u.pathname)); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
    if (!existsSync(f)) return r.fulfill({ status: 404, body: "" });
    r.fulfill({ status: 200, contentType: T[extname(f)] || "application/octet-stream", body: readFileSync(f) });
  });
  await p.goto("https://stageplot.it/oauth/consent/" + query, { waitUntil: "load" });
  await p.waitForTimeout(500);
  return { ctx, p };
}
const log = async (p) => p.__log;
const senzaScorrimento = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const dentro = async (p, sel) => { const b = await p.locator(sel).first().boundingBox(); const v = p.viewportSize(); return !!b && b.x >= 0 && b.y >= 0 && b.x + b.width <= v.width && b.y + b.height <= v.height + 400; };

for (const [nome, motore] of [["chromium", chromium], ["webkit", webkit]]) {
  const br = await motore.launch();
  for (const vista of [[390, 844, true], [1280, 720, false]]) {
    const tag = `${nome} ${vista[0]}`;
    console.log(`\n== ${tag} ==`);
    // 1. consenso → Consenti
    let { ctx, p } = await apri(br, vista, {}, "?authorization_id=" + ID);
    ok(await p.locator("h1").innerText() === "Claude vuole collegarsi al tuo account", "titolo con il nome dell'app");
    const testo = await p.locator("#app").innerText();
    ok(/creare nuovi stage plot/.test(testo) && /cancellare i tuoi progetti né sostituire/.test(testo) && !/password|modificare i progetti/.test(testo), "dice cosa potrà e cosa no");
    ok(/prova@example\.org/.test(testo) && /claude\.ai/.test(testo), "dice chi entra e dove si torna");
    ok(await senzaScorrimento(p), "nessuno scorrimento orizzontale");
    ok(p.__err.length === 0, "nessun errore in console " + p.__err.join("|"));   /* prima della foto: lo screenshot di WebKit inietta uno stile e la CSP lo segnala */
    ok(await dentro(p, "button:has-text('Consenti')") && await dentro(p, "button:has-text('Nega')"), "Consenti e Nega sono nello schermo");
    ok((await p.locator("button:has-text('Consenti')").boundingBox()).height >= 44, "bersagli da 44 px");
    if (OUT) await p.screenshot({ path: join(OUT, `consenso_${tag.replace(" ", "_")}.png`), fullPage: true });
    ok(JSON.stringify(await log(p)) === JSON.stringify([["dettagli", ID]]), "all'apertura si leggono solo i dettagli (nessuna approvazione da sola)");
    await p.click("button:has-text('Consenti')"); await p.waitForTimeout(500);
    ok(JSON.stringify((await log(p)).slice(1)) === JSON.stringify([["approva", ID, true]]), "Consenti → approvazione con l'id dell'indirizzo, rimando deciso dalla pagina");
    ok(p.__fuori.some((u) => u === "https://claude.ai/api/mcp/auth_callback?code=C1"), "il browser va a redirect_url con il codice");
    await ctx.close();
    // 2. Nega
    ({ ctx, p } = await apri(br, vista, {}, "?authorization_id=" + ID));
    await p.click("button:has-text('Nega')"); await p.waitForTimeout(400);
    ok(JSON.stringify((await log(p)).slice(1)) === JSON.stringify([["nega", ID, true]]), "Nega → solo negazione, mai approvazione");
    ok(p.__fuori.some((u) => /error=access_denied/.test(u)), "il browser torna all'app con access_denied");
    await ctx.close();
    // 3. login: senza sessione
    ({ ctx, p } = await apri(br, vista, { senzaSessione: true }, "?authorization_id=" + ID));
    ok(await p.locator("h1").innerText() === "Accedi per continuare", "senza sessione: schermata di accesso");
    ok(JSON.stringify(await log(p)) === "[]", "senza sessione non si leggono i dettagli");
    if (OUT) await p.screenshot({ path: join(OUT, `login_${tag.replace(" ", "_")}.png`), fullPage: true });
    await p.click("button:has-text('Accedi con Google')"); await p.waitForTimeout(500);
    ok(p.__fuori.some((u) => u.startsWith("https://accounts.google.com/o/oauth2/v2/auth")), "parte il login Google");
    const riga = p.__log.find((x) => x[0] === "ss" && x[1] === "sp_google_accesso"); const back = riga && JSON.parse(riga[2]);
    ok(back && back.back === "/oauth/consent/?authorization_id=" + ID, "il ritorno da Google è qui, con lo stesso authorization_id");
    await ctx.close();
    ({ ctx, p } = await apri(br, vista, { senzaSessione: true }, "?authorization_id=" + ID));
    await p.click("button:has-text('accesso di riserva')"); await p.waitForTimeout(300);
    ok(JSON.stringify(await log(p)) === JSON.stringify([["riserva", "https://stageplot.it/oauth/consent/?authorization_id=" + ID]]), "accesso di riserva: torna qui con lo stesso id");
    await ctx.close();
    // 3b. ritorno dall'accesso con ?code= (C1 della rilettura): scambio, indirizzo ripulito, consenso
    ({ ctx, p } = await apri(br, vista, { serveCode: true }, "?authorization_id=" + ID + "&code=cod-1234-abcd"));
    ok(JSON.stringify(await log(p)) === JSON.stringify([["scambio", "cod-1234-abcd"], ["dettagli", ID]]), "ritorno con ?code=: scambio e poi i dettagli con lo stesso id");
    ok(await p.locator("button:has-text('Consenti')").count() === 1, "ritorno con ?code=: si vede il consenso, non il login");
    ok(!/code=/.test(p.url()) && p.url().includes("authorization_id=" + ID), "il code sparisce dall'indirizzo, resta authorization_id");
    ok(await p.evaluate(() => document.activeElement && document.activeElement.tagName === "H1"), "il fuoco è sul titolo, non su Consenti");
    await ctx.close();
    // 4. già consentito
    ({ ctx, p } = await apri(br, vista, { dettagli: { redirect_url: "https://claude.ai/cb?code=OLD" } }, "?authorization_id=" + ID));
    ok(p.__fuori.includes("https://claude.ai/cb?code=OLD"), "già consentito: rimando immediato");
    ok(!(await p.locator("button:has-text('Consenti')").count()), "già consentito: nessun pulsante");
    await ctx.close();
    // 5. scaduta, id mancante, id malformato, rimando non sicuro
    ({ ctx, p } = await apri(br, vista, { dettagliErrore: true }, "?authorization_id=" + ID));
    ok(/scaduta o è già stata usata/.test(await p.locator("#app").innerText()) && !(await p.locator("button:has-text('Consenti')").count()), "richiesta scaduta: messaggio, nessun pulsante");
    await ctx.close();
    for (const q of ["", "?authorization_id=../../x", "?authorization_id=ab"]) {
      ({ ctx, p } = await apri(br, vista, {}, q));
      ok(/si apre solo da quell'app/.test(await p.locator("#app").innerText()) && JSON.stringify(await log(p)) === "[]", "id mancante o malformato (" + q + "): messaggio e nessuna chiamata");
      await ctx.close();
    }
    // D1: redirect_uri non sicuro → errore subito, nessun pulsante, nessuna approvazione
    ({ ctx, p } = await apri(br, vista, { dettagli: { authorization_id: ID, redirect_uri: "cursor://x/cb", client: { name: "X" } } }, "?authorization_id=" + ID));
    ok(!(await p.locator("button:has-text('Consenti')").count()) && /non è sicuro/.test(await p.locator("#app").innerText()) && !(await log(p)).some((x) => x[0] === "approva"), "D1: rimando non sicuro bloccato PRIMA del consenso");
    await ctx.close();
    // D2: «Non sei tu?»
    ({ ctx, p } = await apri(br, vista, {}, "?authorization_id=" + ID));
    ok(/Sei dentro come prova@example\.org/.test(await p.locator("#app").innerText()) && await dentro(p, "button.esci"), "D2: «Sei dentro come» e il link per uscire sono nello schermo");
    ok(await p.locator("#app p.nota").count() === 1, "D8: una sola nota");
    if (OUT) await p.screenshot({ path: join(OUT, `consenso2_${tag.replace(" ", "_")}.png`), fullPage: true });
    await p.click("button.esci"); await p.waitForTimeout(400);
    ok(JSON.stringify((await log(p)).slice(1)) === JSON.stringify([["esci", "local"]]) && await p.locator("h1").innerText() === "Accedi per continuare", "D2: esce (locale) e torna al login");
    await p.click("button:has-text('accesso di riserva')"); await p.waitForTimeout(300);
    ok((await log(p)).some((x) => x[0] === "riserva" && x[1] === "https://stageplot.it/oauth/consent/?authorization_id=" + ID), "D2: il ritorno conserva authorization_id");
    await ctx.close();
    // D3: 401 → login con avviso, sessione locale chiusa
    ({ ctx, p } = await apri(br, vista, { dettagliErrore: 401 }, "?authorization_id=" + ID));
    ok(/La sessione è scaduta/.test(await p.locator("#app").innerText()) && await p.locator("h1").innerText() === "Accedi per continuare" && (await log(p)).some((x) => x[0] === "esci"), "D3: 401 → «sessione scaduta» e login");
    ok(p.__err.length === 0, "D3: nessun errore in console");
    await ctx.close();
    ({ ctx, p } = await apri(br, vista, { dettagli: { redirect_url: "javascript:alert(1)" } }, "?authorization_id=" + ID));
    ok(p.__fuori.length === 0 && /non è sicuro/.test(await p.locator("#app").innerText()), "rimando non sicuro: bloccato");
    await ctx.close();
  }
  // tema scuro
  const { ctx, p } = await apri(br, [390, 844, true], {}, "?authorization_id=" + ID, { dark: true });
  if (OUT) await p.screenshot({ path: join(OUT, `consenso_${nome}_scuro.png`), fullPage: true });
  ok(await senzaScorrimento(p), nome + " scuro: nessuno scorrimento orizzontale");
  await ctx.close(); await br.close();
}
console.log(`\n${n - ko}/${n} ok`); process.exit(ko ? 1 : 0);
