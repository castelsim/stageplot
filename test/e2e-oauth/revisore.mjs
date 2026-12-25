/* Banco nel browser dell'accesso del revisore (P8, 25/12/2026), FUORI dalla CI come consenso.mjs. Supabase e la funzione sono FINTI, nessuna rete.
   Spento (com'è nel repo): nessun modulo, nessuna chiamata. Acceso (l'interruttore si cambia solo nella copia servita qui): modulo, errore,
   ingresso, consenso; e server spento → nessun modulo. Uso: node test/e2e-oauth/revisore.mjs [cartella-foto] */
import { createRequire } from "node:module";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
const require = createRequire((process.env.REVIEW_DIR || homedir() + "/COWORK/STAGEPLOT/review") + "/package.json");
const { chromium, webkit } = require("playwright");
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = process.argv[2]; if (OUT) mkdirSync(OUT, { recursive: true });
const TIPI = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
let n = 0, ko = 0; const ok = (c, m) => { n++; if (!c) { ko++; console.log("  ✗", m); } else console.log("  ✓", m); };
const ID = "auth_Abc123-xyz";
const FINTO = `window.supabase={createClient:function(){var s=null;return{auth:{
  getSession:function(){return Promise.resolve({data:{session:s}});},
  verifyOtp:function(o){window.__otp=o;s={user:{email:"esempio@example.org"}};return Promise.resolve({data:{session:s},error:null});},
  signOut:function(){s=null;return Promise.resolve({});},
  oauth:{getAuthorizationDetails:function(id){return Promise.resolve({data:{authorization_id:id,redirect_uri:"https://chatgpt.com/connector/oauth/x",client:{name:"ChatGPT"}},error:null});}}
}};}};`;

async function apri(br, [w, h, mob], { acceso, attivo = true, dark = false, locale = "en-US" }) {
  const ctx = await br.newContext({ viewport: { width: w, height: h }, isMobile: mob, hasTouch: mob, deviceScaleFactor: 2, serviceWorkers: "block", locale, colorScheme: dark ? "dark" : "light" });
  const p = await ctx.newPage(); p.__err = []; p.__f = [];
  p.on("pageerror", (e) => p.__err.push(e.message));
  p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|frame-ancestors/.test(m.text())) p.__err.push(m.text()); });
  await ctx.route("**/*", (r) => {
    const q = r.request(), u = new URL(q.url());
    if (u.pathname === "/functions/v1/accesso-revisore") {
      const cors = { "access-control-allow-origin": "https://stageplot.it", "access-control-allow-headers": "content-type" };
      if (q.method() !== "OPTIONS") p.__f.push([q.method(), q.postData(), u.search]);
      if (q.method() === "GET") return r.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify({ ok: true, attivo }) });
      const giusta = /"password":"giusta"/.test(q.postData() || "");
      return r.fulfill({ status: giusta || q.method() === "OPTIONS" ? 200 : 401, headers: cors, contentType: "application/json", body: JSON.stringify(giusta ? { ok: true, token_hash: "codice" } : { ok: false, errore: "credenziali_non_valide" }) });
    }
    if (u.hostname !== "stageplot.it") return r.fulfill({ status: 200, contentType: "text/html", body: "" });
    if (u.pathname === "/vendor/supabase.min.js") return r.fulfill({ status: 200, contentType: "text/javascript", body: FINTO });
    let f = join(ROOT, decodeURIComponent(u.pathname)); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
    if (!existsSync(f)) return r.fulfill({ status: 404, body: "" });
    let body = readFileSync(f);
    if (acceso && u.pathname === "/oauth/consent/consenso.js") body = String(body).replace("var ACCESSO_REVISORE = false;", "var ACCESSO_REVISORE = true;");
    r.fulfill({ status: 200, contentType: TIPI[extname(f)] || "application/octet-stream", body });
  });
  await p.goto("https://stageplot.it/oauth/consent/?authorization_id=" + ID, { waitUntil: "load" });
  await p.waitForTimeout(400);
  return { ctx, p };
}
/* lo screenshot di WebKit inietta uno stile e la CSP lo segnala: quell'errore è della foto, non della pagina */
const foto = async (p, nome) => { if (!OUT) return; const prima = p.__err.length; await p.screenshot({ path: join(OUT, nome + ".png"), fullPage: true }); await p.waitForTimeout(50); p.__err.length = prima; };
const largo = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);

for (const [nome, motore] of [["chromium", chromium], ["webkit", webkit]].filter(([m]) => !process.env.MOTORE || process.env.MOTORE === m)) {
  const br = await motore.launch();
  for (const vista of [[390, 844, true], [1280, 800, false]]) {
    const tag = `${nome}_${vista[0]}`; console.log("\n== " + tag);
    let { ctx, p } = await apri(br, vista, { acceso: false });
    ok(await p.locator(".rev").count() === 0 && await p.locator("input").count() === 0, "spento: nessun modulo");
    ok(p.__f.length === 0, "spento: nessuna chiamata alla funzione");
    await foto(p, "1_spento_" + tag); await ctx.close();
    ({ ctx, p } = await apri(br, vista, { acceso: true, attivo: false }));
    ok(await p.locator(".rev").count() === 0 && p.__f.length === 1, "acceso qui, spento sul server: nessun modulo");
    await ctx.close();
    ({ ctx, p } = await apri(br, vista, { acceso: true }));
    ok(await p.locator("text=Sign in with Google").count() === 1 && await p.locator("input").count() === 0, "acceso: Google resta il primo, il modulo è chiuso");
    await foto(p, "2_acceso_" + tag);
    await p.click("text=Reviewer sign-in");
    ok(await p.evaluate(() => document.activeElement.id === "rev-email"), "il fuoco va sull'email");
    ok(await p.locator("#rev-password").getAttribute("type") === "password", "la password è nascosta");
    await p.fill("#rev-email", "esempio@example.org"); await p.fill("#rev-password", "sbagliata"); await p.keyboard.press("Enter"); await p.waitForTimeout(300);
    ok(/Wrong email or password/.test(await p.locator(".rev [role=alert]").innerText()) && await largo(p), "password sbagliata: messaggio, nessuno scorrimento orizzontale");
    ok(!/sbagliata/.test(p.url()), "niente password nell'indirizzo");
    const errori = p.__err.slice();
    await foto(p, "3_errore_" + tag);
    await p.fill("#rev-password", "giusta"); await p.click(".rev button[type=submit]"); await p.waitForTimeout(400);
    ok(/ChatGPT wants to connect/.test(await p.locator("h1").innerText()) && /esempio@example\.org/.test(await p.locator("#app").innerText()), "password giusta: consenso dell'account d'esempio");
    ok(await p.locator(".rev").count() === 0, "nel consenso il modulo non c'è");
    ok(p.__f.every((x) => x[2] === ""), "email e password mai nella query");
    ok(errori.length === 0, "nessun errore in console " + errori.join("|"));
    await foto(p, "4_consenso_" + tag); await ctx.close();
  }
  await br.close();
}
console.log(`\n${n - ko}/${n}`); process.exit(ko ? 1 : 0);
