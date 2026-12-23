/* Banco di prova nel browser: «Esc chiude la finestra, e la finestra si può riaprire» (23/12/2026, FUORI dalla CI come avviso.mjs e css-vecchio.mjs).
   Difetto preesistente dal 06/08 (b31c0d3c): Esc su «I tuoi progetti» (e sulla rubrica) metteva hidden=true, e la riapertura rimetteva solo
   style.display="flex": [hidden]{display:none!important} vinceva e la finestra non tornava più fino al ricaricamento.
   Per ogni finestra che Esc chiude (ESC_MODALS) si fa: apri → Esc → deve essere sparita → riapri → deve esserci → Esc → sparita di nuovo.
   Uso:  node test/e2e-browser-vecchi/esc-riapri.mjs   ·   SP_ROOT=<albero di main> per provarlo su un altro albero. Playwright da STAGEPLOT/review, Chromium e WebKit,
   l'albero del repo servito come https://stageplot.it (nessuna rete verso l'esterno, nessun account, nessun dato vero). */
import { createRequire } from "node:module";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
const require = createRequire((process.env.REVIEW_DIR || homedir() + "/COWORK/STAGEPLOT/review") + "/package.json");
const { chromium, webkit } = require("playwright");
const ROOT = process.env.SP_ROOT || join(dirname(fileURLToPath(import.meta.url)), "../..");
const T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".txt": "text/plain" };
/* come si apre ciascuna finestra di ESC_MODALS dal gesto normale; `prima` = preparazione (un progetto con qualche canale per la channel list e l'esportazione CSV) */
const FINESTRE = [
  { id: "cloudModal", apri: () => document.getElementById("bCloud").click() },
  { id: "rubModal", apri: () => window.__openRubricaModal() },
  { id: "prodModal", apri: () => window.openProdHub() },
  { id: "learn", apri: () => document.getElementById("bLearn").click() },
  { id: "clDlg", prima: () => { addItem("batteria", { x: 400, y: 400 }); }, apri: () => window.clShow(true) },
  { id: "csvPicker", prima: () => { addItem("batteria", { x: 400, y: 400 }); }, apri: () => window.openCsvExport() },
];
const visibile = (id) => { const m = document.getElementById(id); return !!(m && !m.hidden && m.getClientRects().length && getComputedStyle(m).display !== "none" && getComputedStyle(m).visibility !== "hidden"); };
let fail = 0;
const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };
for (const [mn, motore] of Object.entries({ chromium, webkit })) {
  const b = await motore.launch();
  for (const [vn, [w, h]] of Object.entries({ pc: [1440, 900], telefono: [390, 844] })) {
    for (const F of FINESTRE) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, serviceWorkers: "block", locale: "it-IT", timezoneId: "Europe/Rome" });
      await ctx.addInitScript(() => { try { localStorage.setItem("sp_onboarded", "1"); localStorage.setItem("sp_welcome", "1"); } catch (e) {} });
      await ctx.route("**/*", (r) => {
        const u = new URL(r.request().url()); if (u.hostname !== "stageplot.it") return r.abort();
        let f = join(ROOT, decodeURIComponent(u.pathname)); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
        if (!existsSync(f)) return r.fulfill({ status: 404, body: "" });
        r.fulfill({ status: 200, contentType: T[extname(f)] || "application/octet-stream", body: readFileSync(f) });
      });
      const p = await ctx.newPage(); const errori = []; p.on("pageerror", (e) => errori.push(e.message));
      await p.goto("https://stageplot.it/app/", { waitUntil: "load" }); await p.waitForTimeout(2500);
      const et = `${mn} · ${vn} · ${F.id}`;
      if (!(await p.evaluate((i) => !!document.getElementById(i) || i === "rubModal", F.id))) { ok(false, `${et}: la finestra non c'è`); await ctx.close(); continue; }
      if (F.prima) await p.evaluate(F.prima);
      const apri = async () => { await p.evaluate(F.apri); await p.waitForTimeout(350); };
      const stato = (i) => p.evaluate(visibile, i);
      await apri(); const a1 = await stato(F.id);
      await p.keyboard.press("Escape"); await p.waitForTimeout(250); const c1 = await stato(F.id);
      await apri(); const a2 = await stato(F.id);
      await p.keyboard.press("Escape"); await p.waitForTimeout(250); const c2 = await stato(F.id);
      await apri(); const a3 = await stato(F.id);
      ok(a1 && !c1 && a2 && !c2 && a3, `${et}: apri ${a1 ? "sì" : "NO"} · Esc chiude ${!c1 ? "sì" : "NO"} · riapri ${a2 ? "sì" : "NO (resta nascosta)"} · Esc chiude ${!c2 ? "sì" : "NO"} · riapri ancora ${a3 ? "sì" : "NO"}`);
      ok(errori.length === 0, `${et}: nessun errore di pagina${errori.length ? " (" + errori[0] + ")" : ""}`);
      await ctx.close();
    }
  }
  await b.close();
}
console.log(fail ? `✗ ${fail} falliti` : "✓ banco Esc → riapri verde"); process.exit(fail ? 1 : 0);
