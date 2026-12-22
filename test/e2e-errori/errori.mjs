/* Banco di prova nel browser dei CONTATORI ANONIMI DEGLI ERRORI (22/12/2026, lotto 3 qualità, A5-01), FUORI dalla CI come gli altri e2e-*.
   Lancia errori finti nell'editor servito in locale (host finto stageplot.it, nessuna rete vera) e conta i colpi che escono verso
   track-landing: UN SOLO colpo per tipo e per scheda, solo le quattro parole dell'elenco chiuso, mai il testo dell'errore né un URL.
   Uso:  node test/e2e-errori/errori.mjs        (SP_ROOT=<albero da provare>  PW_BROWSER=chromium|webkit)
   Playwright viene da STAGEPLOT/review (REVIEW_DIR). Esce con codice 1 se un controllo fallisce. */
import { createRequire } from "node:module";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
const require = createRequire((process.env.REVIEW_DIR || homedir() + "/COWORK/STAGEPLOT/review") + "/package.json");
const pw = require("playwright");
const ROOT = process.env.SP_ROOT || join(dirname(fileURLToPath(import.meta.url)), "../..");
const T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".txt": "text/plain" };
let n = 0, ko = 0; const ok = (c, m) => { n++; if (!c) ko++; console.log((c ? "  ok  " : "  KO  ") + m); };
const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await pw[process.env.PW_BROWSER || "chromium"].launch();

async function apri(colpi, { sessione } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block", locale: "it-IT" });
  await ctx.addInitScript(() => {
    try { Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false }); } catch (e) {}   /* il contatore non conta le automazioni: qui lo fingiamo umano */
    try { localStorage.setItem("sp_onboarded", "1"); localStorage.setItem("sp_welcome", "1"); } catch (e) {}
  });
  await ctx.route("**/*", (r) => {
    const rq = r.request(), u = new URL(rq.url());
    if (u.pathname.endsWith("/functions/v1/track-landing")) { if (rq.method() === "POST") colpi.push(rq.postData()); return r.fulfill({ status: 204, body: "", headers: { "access-control-allow-origin": "*" } }); }
    if (u.hostname !== "stageplot.it") return r.abort();
    let f = join(ROOT, decodeURIComponent(u.pathname)); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
    if (!existsSync(f)) return r.fulfill({ status: 404, body: "" });
    r.fulfill({ status: 200, contentType: T[extname(f)] || "application/octet-stream", body: readFileSync(f) });
  });
  const p = await ctx.newPage();
  await p.addInitScript(() => { window.__BUILD_ID__ = "5c988d07a1b2c3d4"; });   /* l'app lo riscrive: lo rimettiamo dopo il caricamento (vedi sotto) */
  await p.goto("https://stageplot.it/app/", { waitUntil: "load" });
  await p.waitForFunction(() => typeof window.erroreConta === "function", null, { timeout: 15000 });
  await p.evaluate(() => { window.__BUILD_ID__ = "5c988d07a1b2c3d4"; });
  return { ctx, p };
}
const parse = (colpi) => colpi.map((b) => JSON.parse(b)).filter((c) => c.event === "errore");

console.log("Errore JS finto lanciato 5 volte → UN colpo js_error:");
{
  const colpi = []; const { ctx, p } = await apri(colpi);
  await p.evaluate(() => { for (let i = 0; i < 5; i++) setTimeout(() => { throw new Error("segreto-progetto-Valdagno " + i); }, 0); });
  await dorme(800);
  const c = parse(colpi);
  ok(c.length === 1, "un solo colpo per 5 errori della stessa scheda (" + c.length + ")");
  ok(c[0] && c[0].tipo === "js_error", "tipo js_error");
  ok(c[0] && /^[0-9a-f]{7,12}$/.test(c[0].build) && ["chrome", "safari", "firefox", "edge", "samsung", "altro"].includes(c[0].browser) && ["ios", "android", "mac", "windows", "linux", "altro"].includes(c[0].os), "build, browser e sistema dall'elenco chiuso: " + JSON.stringify(c[0]));
  ok(colpi.every((b) => !/segreto|Valdagno|stageplot\.it\/app|Error/.test(b)), "nessun testo dell'errore, nome del progetto o URL nel corpo");
  ok(Object.keys(c[0] || {}).sort().join() === "browser,build,event,os,tipo", "solo le cinque chiavi previste");
  await p.evaluate(() => { setTimeout(() => { throw new Error("ancora"); }, 0); });
  await dorme(500);
  ok(parse(colpi).length === 1, "altro errore dopo: ancora un solo colpo");
  await p.reload({ waitUntil: "load" }); await p.waitForFunction(() => typeof window.erroreConta === "function");
  await p.evaluate(() => { setTimeout(() => { throw new Error("dopo ricarica"); }, 0); });
  await dorme(500);
  ok(parse(colpi).length === 1, "ricarica della stessa scheda: il segno in sessionStorage tiene (ancora uno)");
  await ctx.close();
}

console.log("Promise rifiutata e altri tipi:");
{
  const colpi = []; const { ctx, p } = await apri(colpi);
  await p.evaluate(() => { Promise.reject(new Error("rifiutata")); Promise.reject(new Error("rifiutata 2")); });
  await dorme(600);
  let c = parse(colpi);
  ok(c.length === 1 && c[0].tipo === "promise", "due promise rifiutate → un colpo «promise»");
  await p.evaluate(() => { window.erroreConta("salvataggio_fallito"); window.erroreConta("salvataggio_fallito"); window.erroreConta("png"); window.erroreConta("librerie_pdf"); window.erroreConta("quota_locale"); window.erroreConta("tipo inventato"); });
  await dorme(600);
  c = parse(colpi);
  ok(c.map((x) => x.tipo).sort().join() === "librerie_pdf,png,promise,quota_locale,salvataggio_fallito", "un colpo per ciascun tipo, il tipo inventato scartato: " + c.map((x) => x.tipo).join());
  await ctx.close();
}

console.log("Un errore vero dell'app: il caricamento delle librerie PDF che fallisce:");
{
  const colpi = []; const { ctx, p } = await apri(colpi);
  await ctx.route("**/vendor/pdf.min.js", (r) => r.abort());
  await p.evaluate(() => { try { return window.loadJsPDF && window.loadJsPDF().catch(() => {}); } catch (e) {} });
  await dorme(800);
  const c = parse(colpi);
  ok(c.some((x) => x.tipo === "librerie_pdf"), "librerie PDF non caricate → «librerie_pdf»");
  await ctx.close();
}

console.log("Chi non vuole essere contato:");
{
  const colpi = []; const { ctx, p } = await apri(colpi);
  await p.evaluate(() => { localStorage.setItem("sp_founder", "1"); sessionStorage.clear(); window.__erroriVisti = {}; setTimeout(() => { throw new Error("del fondatore"); }, 0); });
  await dorme(500);
  ok(parse(colpi).length === 0, "il segno del fondatore: nessun colpo");
  await ctx.close();
}

await browser.close();
console.log("\n" + (n - ko) + "/" + n + " controlli ok" + (ko ? " — " + ko + " KO" : ""));
process.exit(ko ? 1 : 0);
