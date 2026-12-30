/* Ritocchi del 27/12: Render 3D leggibile sul telefono; niente scritte sotto 11 px nell'editor. Playwright da STAGEPLOT/review, albero servito come stageplot.it, rete bloccata, progetto sintetico.
   Uso: node test/e2e-esporta/ritocchi.mjs [cartella-schermate]   (SP_ROOT=<albero> per provare un altro albero) */
import { chromium, pagina, monta } from "./comune.mjs";
import { mkdirSync } from "node:fs";
const OUT = process.argv[2]; if (OUT) mkdirSync(OUT, { recursive: true });
let n = 0, ko = 0; const ok = (c, m) => { n++; if (!c) ko++; console.log((c ? "  ok  " : "  KO  ") + m); };
const b = await chromium.launch();

/* 1. Render 3D: la voce scelta (anche la più lunga di ogni tendina) ci sta per intero */
for (const lang of ["it", "en"]) for (const w of [360, 390]) {
  const { ctx, p } = await pagina(b, [w, 740, true]);
  if (lang === "en") { await p.goto("https://stageplot.it/app/?lang=en", { waitUntil: "load" }); await p.waitForTimeout(2000); }
  await p.evaluate(() => { document.querySelectorAll(".modal").forEach((m) => (m.hidden = true)); document.getElementById("renderModal").hidden = false; });
  await p.waitForTimeout(300);
  const tagliate = await p.evaluate(() => [...document.querySelectorAll("#renderOpts select")].flatMap((s) => { const st = getComputedStyle(s), c = document.createElement("canvas").getContext("2d"); c.font = st.fontWeight + " " + st.fontSize + " " + st.fontFamily;
    const largo = Math.max(...[...s.options].map((o) => c.measureText(o.textContent).width)), dentro = s.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight) - 20;   /* 20: la freccia */
    return largo > dentro + 0.5 ? [s.id + " " + Math.round(largo) + ">" + Math.round(dentro)] : []; }));
  ok(tagliate.length === 0, w + " " + lang + ": Render 3D, nessuna tendina con la voce tagliata " + tagliate.join(", "));
  const basse = await p.evaluate(() => [...document.querySelectorAll("#renderOpts select, #renderModal button")].filter((e) => e.getClientRects().length && e.getBoundingClientRect().height < 44).map((e) => (e.id || e.tagName) + " " + Math.round(e.getBoundingClientRect().height)));
  ok(basse.length === 0, w + " " + lang + ": Render 3D, tendine e bottoni da almeno 44 px " + basse.join(", "));
  const oltre = await p.evaluate(() => { const c = document.querySelector("#renderModal .mcard"); return c.scrollHeight - c.clientHeight; });
  ok(oltre <= 1, w + " " + lang + ": Render 3D, a 740 di altezza sta tutto senza scorrere (in più " + oltre + " px)");
  if (OUT) await p.screenshot({ path: OUT + "/render3d_" + w + "_" + lang + ".png" });
  await ctx.close();
}
/* 2. Niente scritte sotto 11 px e frecce da almeno 12 px nell'editor (le scritte disegnate sul palco, che vanno nel PDF, non si toccano) */
const piccole = () => { const vis = (e) => { for (let x = e; x; x = x.parentElement) { const s = getComputedStyle(x); if (s.display === "none" || s.visibility === "hidden" || +s.opacity === 0) return false; } return true; };
  const out = new Set(), w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), FRECCE = ".caret,.chev,.alt-car,.cl-caret,.layer-arr,.layer-chev,.adv-caret,.sc-car";
  for (let t = w.nextNode(); t; t = w.nextNode()) { const e = t.parentElement, tx = t.textContent.trim(); if (!tx || !e || e.closest("#svg,#pdfPreview,.sr-only,script,style") || e.namespaceURI.includes("svg") || !vis(e)) continue;
    const r = e.getBoundingClientRect(); if (r.width <= 2 || r.height <= 2 || r.right <= 0 || r.left >= innerWidth) continue;
    const f = parseFloat(getComputedStyle(e).fontSize), min = e.matches(FRECCE) ? 12 : 10.8;   /* 10.8: lo <small> di serie dentro 13 px */
    /* 0 = testo di un pulsante a icona (Tavola, livelli): nascosto apposta */
    if (f > 0 && f < min - 0.01) out.add((e.id ? "#" + e.id : e.tagName.toLowerCase() + "." + (e.getAttribute("class") || "").split(" ")[0]) + " " + f.toFixed(1)); }
  return [...out]; };
const catalogo = async (p) => { await p.evaluate(() => { const c = document.querySelector("#catalog"); c.querySelectorAll(".cat-head").forEach((h, i) => { if (i === 0) h.click(); }); }); await p.waitForTimeout(300); };
for (const [w, h, mob, stati] of [[1440, 900, false, ["catalogo", "scelto", "canali"]], [390, 844, true, ["aggiungi", "scelto"]]]) {
  for (const st of stati) {
    const { ctx, p } = await pagina(b, [w, h, mob]); await monta(p, "base"); await p.evaluate(() => document.querySelectorAll(".modal").forEach((m) => (m.hidden = true))); await p.waitForTimeout(200);
    if (st === "catalogo") await catalogo(p);
    if (st === "aggiungi") { await p.evaluate(() => document.querySelector('#mDock [data-dock="add"]').click()); await p.waitForTimeout(400); await catalogo(p); }
    if (st === "scelto") { await p.evaluate(() => { selectOne(state.items.find((i) => i.type === "cantante").id); render(); const x = document.getElementById("mPeekExp"); if (x && x.getClientRects().length) x.click(); }); await p.waitForTimeout(400); }
    if (st === "canali") await p.evaluate(() => toggleChan());
    await p.waitForTimeout(500);
    const pc = await p.evaluate(piccole); ok(pc.length === 0, w + " " + st + ": nessuna scritta sotto 11 px, frecce da 12 " + pc.join(", "));
    if (st === "aggiungi") { const basse = await p.evaluate(() => [...document.querySelectorAll("#catalog .cat-head, #catalog .sub-head")].filter((e) => e.getClientRects().length && e.getBoundingClientRect().height < 44).map((e) => e.textContent.trim().slice(0, 20) + " " + Math.round(e.getBoundingClientRect().height)));
      ok(basse.length === 0, w + " catalogo: voci da almeno 44 px " + basse.slice(0, 4).join(", ")); }
    if (OUT) await p.screenshot({ path: OUT + "/piccole_" + st + "_" + w + ".png" });
    await ctx.close();
  }
}
/* 4 · il tema scuro c'è già al PRIMO disegno (app.js bloccato): se la pagina nasce chiara, Safari iOS 26 campiona il bianco e,
   con la finestra «Nuovo palco» che si apre da sola, lascia bianche la barra di stato e la sua barra (provato sul 16e, 27/12) */
{
  const { ROOT } = await import("./comune.mjs"); const { readFileSync } = await import("node:fs");
  for (const [tema, query, atteso] of [["dark", "", true], ["light", "", false], [null, "", false], ["dark", "?render=1", false]]) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block" });
    await ctx.addInitScript((t) => { try { if (t) localStorage.setItem("stageplot_theme", t); } catch (e) {} }, tema);
    await ctx.route("**/*", (r) => { const u = new URL(r.request().url()); if (u.hostname === "stageplot.it" && u.pathname === "/app/") return r.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: readFileSync(ROOT + "/app/index.html") }); return r.abort(); });
    const p = await ctx.newPage(); await p.goto("https://stageplot.it/app/" + query, { waitUntil: "domcontentloaded" });
    const scuro = await p.evaluate(() => document.body.classList.contains("dark"));
    ok(scuro === atteso, `primo disegno, tema ${tema || "mai scelto"}${query}: ${atteso ? "scuro" : "chiaro"}`);
    await ctx.close();
  }
}
await b.close();
console.log((ko ? "KO " + ko + " su " + n : "TUTTE VERDI " + n + "/" + n)); process.exit(ko ? 1 : 0);
