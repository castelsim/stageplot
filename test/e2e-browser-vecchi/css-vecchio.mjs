/* Banco di prova nel browser dei ripieghi CSS «browser vecchi» (A6-04 color-mix, A6-05 :has(), 23/12/2026; FUORI dalla CI come avviso.mjs).
   Playwright da STAGEPLOT/review, WebKit e Chromium, albero del repo servito come https://stageplot.it (nessuna rete, nessun dato vero).
   Due modi:
     moderno  → il CSS com'è: serve a confrontare le schermate col ramo di partenza (SP_ROOT=<albero di main>) e a vedere che NON cambi niente;
     vecchio  → il CSS con «:has(» e «color-mix(» storpiati: il browser li scarta come farebbe Safari < 15.4 / Firefox < 121 / Chrome < 105.
   Uso:  node test/e2e-browser-vecchi/css-vecchio.mjs [cartella-schermate]    Esito 0 = tutto verde. */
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
const VISTE = { pc: [1440, 800, false], iphone: [390, 844, true] };
const storpia = (html) => html.replace(/:has\(/g, ":ha-s(").replace(/color-mix\(/g, "colormix-(");
let fail = 0;
const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };
const trasparente = (c) => !c || c === "transparent" || /^rgba\(\s*0,\s*0,\s*0,\s*0\s*\)$/.test(c);

for (const [mn, motore] of Object.entries({ chromium, webkit })) {
  const b = await motore.launch();
  for (const modo of ["moderno", "vecchio"]) {
    for (const [vn, [w, h, mob]] of Object.entries(VISTE)) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: mob, hasTouch: mob, deviceScaleFactor: mob ? 2 : 1, serviceWorkers: "block", locale: "it-IT", timezoneId: "Europe/Rome", reducedMotion: "reduce" });
      await ctx.addInitScript(() => { try { localStorage.setItem("sp_onboarded", "1"); localStorage.setItem("sp_welcome", "1"); localStorage.setItem("sp_pp2", "x"); } catch (e) {} });
      await ctx.route("**/*", (r) => {
        const u = new URL(r.request().url()); if (u.hostname !== "stageplot.it") return r.abort();
        let f = join(ROOT, decodeURIComponent(u.pathname)); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
        if (!existsSync(f)) return r.fulfill({ status: 404, body: "" });
        const corpo = readFileSync(f);
        if (modo === "vecchio" && /\/app\/index\.html$/.test(f)) return r.fulfill({ status: 200, contentType: T[".html"], body: storpia(corpo.toString("utf8")) });
        r.fulfill({ status: 200, contentType: T[extname(f)] || "application/octet-stream", body: corpo });
      });
      const p = await ctx.newPage(); await p.goto("https://stageplot.it/app/", { waitUntil: "load" });
      await p.waitForTimeout(1800);
      const et = `${mn} · ${vn} · ${modo}`;
      const snap = async (nome) => { if (OUT) writeFileSync(join(OUT, `${mn}_${vn}_${modo}_${nome}.png`), await p.screenshot()); };
      await snap("editor");

      /* (1) bande sul palco (A6-04): sfondo mai trasparente */
      for (const id of ["verBanner", "cambioBanner"]) {
        const bg = await p.evaluate((id) => { const e = document.getElementById(id); if (!e) return "assente"; e.hidden = false; return getComputedStyle(e).backgroundColor; }, id);
        ok(bg !== "assente" && !trasparente(bg), `${et}: #${id} ha uno sfondo (${bg})`);
        if (id === "verBanner") await snap("verBanner");
        await p.evaluate((id) => { document.getElementById(id).hidden = true; }, id);
      }
      await p.evaluate(() => { const e = document.getElementById("verBanner"); e.hidden = false; e.setAttribute("data-stato", "superato"); });
      const bgS = await p.evaluate(() => getComputedStyle(document.getElementById("verBanner")).backgroundColor);
      ok(!trasparente(bgS), `${et}: #verBanner «superato» ha uno sfondo (${bgS})`);
      await p.evaluate(() => { const e = document.getElementById("verBanner"); e.hidden = true; e.removeAttribute("data-stato"); });

      /* (2) barra «Progetto bloccato» sotto «I tuoi progetti» (A6-05, la più seria) */
      await p.evaluate(() => { let l = document.getElementById("lockBar"); if (!l) { l = document.createElement("div"); l.id = "lockBar"; l.textContent = "Progetto bloccato"; document.body.appendChild(l); } l.hidden = false; });
      const prima = await p.evaluate(() => getComputedStyle(document.getElementById("lockBar")).display);
      ok(prima !== "none", `${et}: barra «bloccato» visibile con le finestre chiuse (${prima})`);
      await p.evaluate(() => { document.getElementById("cloudModal").style.display = "flex"; });
      await p.waitForTimeout(150);
      await snap("lockBar_cloud");
      const dopo = await p.evaluate(() => getComputedStyle(document.getElementById("lockBar")).display);
      ok(dopo === "none", `${et}: con «I tuoi progetti» aperta la barra «bloccato» sparisce (${dopo})`);
      await p.evaluate(() => { document.getElementById("cloudModal").style.display = "none"; });
      await p.waitForTimeout(150);
      const richiusa = await p.evaluate(() => getComputedStyle(document.getElementById("lockBar")).display);
      ok(richiusa !== "none", `${et}: chiusa «I tuoi progetti» la barra torna (${richiusa})`);
      await p.evaluate(() => { document.getElementById("lockBar").remove(); });

      /* (3) messaggio sopra le finestre (solo ≤ 880 px): con una .modal aperta sta in alto */
      if (mob) {
        /* all'apertura c'è la finestra «Quanto è grande il tuo palco?»: si chiude, poi si misura l'avviso a finestre chiuse */
        await p.evaluate(() => { const m = document.getElementById("stageSize"); if (m) m.hidden = true; });
        await p.waitForTimeout(150);
        await p.evaluate(() => { const t = document.getElementById("cloudToast"); t.textContent = "Messaggio di prova"; t.hidden = false; });
        const giu = await p.evaluate(() => document.getElementById("cloudToast").getBoundingClientRect().top);
        await p.evaluate(() => { const m = document.getElementById("stageSize"); m.hidden = false; });
        await p.waitForTimeout(150);
        const su = await p.evaluate(() => document.getElementById("cloudToast").getBoundingClientRect().top);
        await snap("toast_modal");
        ok(giu > h / 2 && su < 60, `${et}: l'avviso sta in basso (${Math.round(giu)}) e con una finestra aperta va in alto (${Math.round(su)})`);
        await p.evaluate(() => { const m = document.getElementById("stageSize"); m.hidden = true; document.getElementById("cloudToast").hidden = true; });
        await p.waitForTimeout(150);

        /* (4) dock durante il trascinamento */
        const fermo = await p.evaluate(() => getComputedStyle(document.getElementById("mDock")).transform);
        await p.evaluate(() => { document.getElementById("svg").classList.add("dragging"); });
        await p.waitForTimeout(300);
        const via = await p.evaluate(() => getComputedStyle(document.getElementById("mDock")).transform);
        await snap("dock_trascinamento");
        ok(via !== fermo && via !== "none", `${et}: il dock scende mentre si trascina (${fermo} → ${via})`);
        await p.evaluate(() => { document.getElementById("svg").classList.remove("dragging"); });
        await p.waitForTimeout(300);
        const torna = await p.evaluate(() => getComputedStyle(document.getElementById("mDock")).transform);
        ok(torna === fermo, `${et}: finito il trascinamento il dock torna (${torna})`);
      }
      await ctx.close();
    }
  }
  await b.close();
}
console.log(fail ? `✗ ${fail} falliti` : "✓ banco CSS browser vecchi verde"); process.exit(fail ? 1 : 0);
