/* Banco di prova nel browser dell'ARCHIVIO PIENO (23/12/2026), FUORI dalla CI come gli altri e2e-*.
   Caso reale: archivio del browser pieno, ogni punto di ripristino una copia intera del progetto; un Salva (⌘S) di un progetto già online
   toglieva 3 punti vecchi con l'avviso rosso «Spazio esaurito… per creare il punto di recupero».
   La quota si simula: Storage.prototype.setItem rifiuta (QuotaExceededError) quando il totale delle chiavi supera window.__quota.
   Uso:  node test/e2e-salvataggio/spazio.mjs [online|anonimo|doppio]
         SP_ROOT=<albero da provare> PW_BROWSER=chromium|webkit  node test/e2e-salvataggio/spazio.mjs
   Playwright viene da STAGEPLOT/review (REVIEW_DIR). Cloud finto, nessuna rete, nessun dato vero. Esce con 1 se un controllo fallisce. */
import { createRequire } from "node:module";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { Db, FINTO_JS, PID } from "./cloud-finto.mjs";
const require = createRequire((process.env.REVIEW_DIR || homedir() + "/COWORK/STAGEPLOT/review") + "/package.json");
const pw = require("playwright");
const ROOT = process.env.SP_ROOT || join(dirname(fileURLToPath(import.meta.url)), "../..");
const T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".txt": "text/plain" };
let n = 0, ko = 0; const ok = (c, m) => { n++; if (!c) ko++; console.log((c ? "  ok  " : "  KO  ") + m); };
const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await pw[process.env.PW_BROWSER || "chromium"].launch();

/* tre punti vecchi da ~10 mila caratteri; il più vecchio è «conflitto» (modifiche mai arrivate online) */
const vecchio = (nome, ore, tipo) => Object.assign({ name: nome, date: Date.now() - ore * 3600000, cloudId: null,
  data: JSON.stringify({ _doc: 1, active: "v", variants: [{ id: "v", name: "Principale", state: { titolo: nome, riempi: "x".repeat(10000) } }] }) }, tipo ? { tipo } : {});
const VECCHI = [vecchio("Vecchio tre", 1), vecchio("Vecchio due", 2), vecchio("Vecchio uno", 3), vecchio("Mai online", 4, "conflitto")];

async function contesto(db, conAccount) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 800 }, serviceWorkers: "block", locale: "it-IT", timezoneId: "Europe/Rome" });
  await ctx.exposeFunction("__dbRun", (spec, scheda) => db.run(JSON.parse(spec), scheda));
  await ctx.addInitScript(([conAcc, vecchi]) => {
    window.__quota = Infinity;
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (this === window.localStorage && window.__quota !== Infinity) {
        let tot = 0; for (let i = 0; i < this.length; i++) { const kk = this.key(i); if (kk !== k) tot += kk.length + (this.getItem(kk) || "").length; }
        if (tot + String(k).length + String(v).length > window.__quota) { const e = new DOMException("quota", "QuotaExceededError"); throw e; }
      }
      return set.call(this, k, v);
    };
    try { if (!localStorage.getItem("__seeded")) { localStorage.setItem("__seeded", "1"); localStorage.setItem("sp_onboarded", "1"); localStorage.setItem("sp_welcome", "1");
      localStorage.setItem("stageplot_versions", vecchi);
      if (conAcc) localStorage.setItem("sb-vsodplqkuvnsdiikvmjb-auth-token", JSON.stringify({ access_token: "finto", user: { id: "11111111-1111-4111-8111-111111111111" } })); } } catch (e) {}
  }, [conAccount, JSON.stringify(VECCHI)]);
  await ctx.route("**/*", (r) => {
    const u = new URL(r.request().url()); if (u.hostname !== "stageplot.it") return r.abort();
    if (u.pathname === "/vendor/supabase.min.js") return r.fulfill({ status: 200, contentType: "text/javascript", body: FINTO_JS });
    let f = join(ROOT, decodeURIComponent(u.pathname)); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
    if (!existsSync(f)) return r.fulfill({ status: 404, body: "" });
    r.fulfill({ status: 200, contentType: T[extname(f)] || "application/octet-stream", body: readFileSync(f) });
  });
  return ctx;
}
async function apri(ctx, url, quanti) {
  const p = await ctx.newPage(); p.__err = [];
  p.on("pageerror", (e) => p.__err.push(e.message));
  /* l'avviso dura pochi secondi: lo si registra appena compare */
  await p.addInitScript(() => { window.__avvisi = []; document.addEventListener("DOMContentLoaded", () => new MutationObserver(() => { const t = document.getElementById("cloudToast"); if (t && !t.hidden) {
    const testo = (t.firstChild && t.firstChild.nodeType === 3 ? t.firstChild.textContent : t.textContent);
    const ultimo = window.__avvisi[window.__avvisi.length - 1];
    if (!ultimo || ultimo.testo !== testo) window.__avvisi.push({ testo, sfondo: t.style.background, tasti: [...t.querySelectorAll("button")].map((b) => b.textContent) }); } })
    .observe(document.documentElement, { subtree: true, attributes: true, childList: true, characterData: true })); });
  await p.goto(url, { waitUntil: "load" });
  await p.waitForFunction(() => window.__cloudAuthResolved === true, null, { timeout: 15000 }).catch(() => {});
  await p.waitForFunction((q) => typeof state !== "undefined" && state.items && state.items.length >= q, quanti, { timeout: 15000 });
  await dorme(1200);
  return p;
}
/* quota = quello che c'è adesso + 600 caratteri: il punto nuovo non entra senza togliere un punto vecchio da ~10 mila */
const stringi = (p) => p.evaluate(() => { let t = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); t += k.length + localStorage.getItem(k).length; } window.__quota = t + 600; return t; });
const punti = (p) => p.evaluate(() => JSON.parse(localStorage.getItem("stageplot_versions") || "[]").map((v) => v.name));
const salva = async (p) => { await p.keyboard.press("ControlOrMeta+s"); await dorme(1500); };
const scenari = {};

scenari.online = async () => {
  console.log("Salva (⌘S) di un progetto ONLINE con l'archivio pieno");
  const db = new Db(); db.seed("Prova online", 2); const ctx = await contesto(db, true);
  const p = await apri(ctx, "https://stageplot.it/app/?p=" + PID, 2);
  ok(await p.evaluate(() => !!(window.__cloud && window.__cloud.user && window.__cloud.user() && window.__cloud.currentId())), "progetto online, con l'account");
  const prima = await punti(p); ok(prima.length === 4, "4 punti vecchi: " + prima.join(" | "));
  await stringi(p); await salva(p);
  const dopo = await punti(p), avvisi = await p.evaluate(() => window.__avvisi);
  ok(JSON.stringify(dopo) === JSON.stringify(prima), "nessun punto vecchio tolto: " + dopo.join(" | "));
  ok(!avvisi.some((a) => /Spazio esaurito|punti? di ripristino vecchi?|eliminat/.test(a.testo)), "nessun avviso di punti tolti: " + JSON.stringify(avvisi.map((a) => a.testo)));
  ok(p.__err.length === 0, "nessun errore JS " + p.__err.join(" / ").slice(0, 200));
  await ctx.close();
};
scenari.anonimo = async () => {
  console.log("Salva (⌘S) SENZA account con l'archivio pieno: si toglie UN punto, non il «conflitto»; avviso chiaro, non rosso, con il tasto");
  const db = new Db(); const ctx = await contesto(db, false);
  const p = await apri(ctx, "https://stageplot.it/app/", 0);
  await p.evaluate(() => { const m = document.getElementById("stageModal"); if (m && !m.hidden) { const c = m.querySelector("[data-close], .modal-close, button.ghost"); if (c) c.click(); } });
  await p.evaluate(() => { for (let i = 0; i < 3; i++) addItem("wedge", { x: 100 + i * 120, y: 100 }); save(); });
  await dorme(500);
  await stringi(p); await salva(p);
  const dopo = await punti(p), avvisi = await p.evaluate(() => window.__avvisi);
  ok(dopo.length === 4 && /^Salvato il /.test(dopo[0]), "il punto del Salva c'è: " + dopo.join(" | "));
  ok(JSON.stringify(dopo.slice(1)) === JSON.stringify(["Vecchio tre", "Vecchio due", "Mai online"]), "tolto solo «Vecchio uno», il «conflitto» resta");
  const a = avvisi.find((x) => /punt[oi] di ripristino vecch/.test(x.testo));
  ok(!!a, "avviso nuovo: " + JSON.stringify(avvisi.map((x) => x.testo)));
  if (a) {
    ok(/1 punto di ripristino vecchio/.test(a.testo) && /online non cambiano/.test(a.testo), "dice quanti e che i progetti online non cambiano");
    ok(!/danger/.test(a.sfondo), "non è rosso: " + a.sfondo);
    ok(a.tasti.includes("Punti di ripristino"), "con il tasto «Punti di ripristino»: " + a.tasti.join(","));
    await p.evaluate(() => { const b = [...document.querySelectorAll("#cloudToast button")].find((x) => x.textContent === "Punti di ripristino"); if (b) b.click(); });
    await dorme(400);
    ok(await p.evaluate(() => { const v = document.getElementById("versPanel"); return !!v && !v.hidden && document.querySelectorAll("#versList .ver-row").length === 4; }), "il tasto apre il pannello con i 4 punti");
  }
  ok(!avvisi.some((x) => /Spazio esaurito/.test(x.testo)), "niente più «Spazio esaurito… per creare il punto di recupero»");
  ok(p.__err.length === 0, "nessun errore JS " + p.__err.join(" / ").slice(0, 200));
  await ctx.close();
};
scenari.doppio = async () => {
  console.log("Salva due volte senza modifiche: un punto solo");
  const db = new Db(); const ctx = await contesto(db, false);
  const p = await apri(ctx, "https://stageplot.it/app/", 0);
  await p.evaluate(() => { localStorage.setItem("stageplot_versions", "[]"); for (let i = 0; i < 2; i++) addItem("wedge", { x: 100 + i * 120, y: 100 }); save(); });
  await salva(p); await salva(p);
  const dopo = await punti(p);
  ok(dopo.length === 1 && /^Salvato il /.test(dopo[0]), "un punto solo: " + dopo.join(" | "));
  await p.evaluate(() => { addItem("wedge", { x: 600, y: 100 }); save(); }); await salva(p);
  ok((await punti(p)).length === 2, "dopo una modifica: due punti");
  await ctx.close();
};

const scelti = process.argv.slice(2).filter((s) => scenari[s]);
for (const s of (scelti.length ? scelti : Object.keys(scenari))) {
  try { await scenari[s](); } catch (e) { ko++; console.log("  KO  scenario " + s + " interrotto: " + e.message.slice(0, 300)); }
}
await browser.close();
console.log("\n" + (process.env.PW_BROWSER || "chromium") + ": " + (n - ko) + " ok, " + ko + " KO");
process.exit(ko ? 1 : 0);
