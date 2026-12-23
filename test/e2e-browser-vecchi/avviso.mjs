/* Banco di prova nel browser dell'avviso «browser vecchi» (A6-01, FUORI dalla CI come test/e2e-esporta): Playwright da STAGEPLOT/review,
   WebKit e Chromium, l'albero del repo servito come se fosse https://stageplot.it (nessuna rete, nessun dato vero).
   Uso:  node test/e2e-browser-vecchi/avviso.mjs [cartella-schermate]   ·   SP_ROOT=<albero di main> per il confronto visivo prima/dopo. */
import { createRequire } from "node:module";
import { readFileSync, existsSync, statSync, mkdirSync, writeFileSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
const require = createRequire((process.env.REVIEW_DIR || homedir() + "/COWORK/STAGEPLOT/review") + "/package.json");
const { chromium, webkit } = require("playwright");
const ROOT = process.env.SP_ROOT || join(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = process.argv[2]; if (OUT) mkdirSync(OUT, { recursive: true });
const T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".txt": "text/plain" };
const SCENARI = {
  buono: (corpo) => corpo,
  "sintassi rotta": () => "var x = ;\n)(",   /* come un browser che non capisce una freccia o un ?. */
  "app.js non arriva": null,                 /* richiesta caduta */
  /* L7.4 (23/12): tollera gli spazi, perché in deploy app.js è minificato (esbuild toglie spazi e «;» finale: try{window.__appPronta=true}catch(e){}).
     Se non trova la riga il banco si ferma: altrimenti lo scenario proverebbe un'app che parte e darebbe un falso rosso. */
  "app.js parte ma non finisce": (corpo) => { const r = /try\s*\{\s*window\.__appPronta\s*=\s*true\s*;?\s*\}\s*catch\s*\(e\)\s*\{\s*\}/; if (!r.test(corpo)) throw new Error("avviso.mjs: la riga window.__appPronta=true non si trova in app.js"); return corpo.replace(r, ""); },
};
const VISTE = { pc: [1440, 800, false], iphone: [390, 844, true] };
let fail = 0;
const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };
for (const [mn, motore] of Object.entries({ chromium, webkit })) {
  const b = await motore.launch();
  for (const [sn, ric] of Object.entries(SCENARI)) {
    for (const [vn, [w, h, mob]] of Object.entries(VISTE)) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: mob, hasTouch: mob, deviceScaleFactor: mob ? 2 : 1, serviceWorkers: "block", locale: "it-IT", timezoneId: "Europe/Rome" });
      await ctx.addInitScript(() => { try { localStorage.setItem("sp_onboarded", "1"); localStorage.setItem("sp_welcome", "1"); } catch (e) {} });
      await ctx.route("**/*", (r) => {
        const u = new URL(r.request().url()); if (u.hostname !== "stageplot.it") return r.abort();
        let f = join(ROOT, decodeURIComponent(u.pathname)); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
        if (!existsSync(f)) return r.fulfill({ status: 404, body: "" });
        if (u.pathname === "/app.js") { if (ric === null) return r.abort(); return r.fulfill({ status: 200, contentType: "text/javascript", body: ric(readFileSync(f, "utf8")) }); }
        r.fulfill({ status: 200, contentType: T[extname(f)] || "application/octet-stream", body: readFileSync(f) });
      });
      const p = await ctx.newPage(); await p.goto("https://stageplot.it/app/", { waitUntil: "load" });
      await p.waitForTimeout(sn === "sintassi rotta" || sn === "app.js non arriva" ? 600 : 4500);
      const n = await p.evaluate(() => document.querySelectorAll("#avvisoBrowserVecchio").length);
      const atteso = sn === "buono" ? 0 : 1;
      ok(n === atteso, `${mn} · ${vn} · ${sn}: avviso ${n ? "presente" : "assente"} (atteso ${atteso ? "presente" : "assente"})`);
      if (n) { const txt = await p.evaluate(() => document.getElementById("avvisoBrowserVecchio").innerText); ok(/non si è avviato/.test(txt) && /did not start/.test(txt) && /info@stageplot\.it/.test(txt), `  testo in italiano e inglese col contatto`);
        const r = await p.evaluate(() => { const e = document.getElementById("avvisoBrowserVecchio").getBoundingClientRect(); return [e.left, e.top, e.width, e.height]; }); ok(r[0] === 0 && r[1] === 0 && r[2] === w && r[3] < h * 0.5, `  banda in alto a tutta larghezza (${r.map(Math.round)})`); }
      if (OUT && (sn === "buono" || (sn === "sintassi rotta" && mn === "webkit"))) writeFileSync(join(OUT, `${mn}_${vn}_${sn.replace(/ /g, "-")}.png`), await p.screenshot());
      await ctx.close();
    }
  }
  await b.close();
}
console.log(fail ? `✗ ${fail} falliti` : "✓ banco browser vecchi verde"); process.exit(fail ? 1 : 0);
