/* icons.js dopo app.js (27/12/2026, src/icone-base.js): prova nel browser con icons.js rallentato, bloccato o rotto. Solo dati finti.
   Le uscite (PDF, PNG, miniatura, anteprima, link di sola lettura, modo rendering) aspettano le figure o si fermano con un errore: mai un foglio con le
   sagome. Il documento, gli ingombri e la vista non cambiano quando le figure arrivano.
   Uso: node test/e2e-esporta/icone-dopo.mjs   (MOTORE=webkit per Safari; SP_ROOT=<albero>; SCHERMI=<cartella>) */
import { createRequire } from "node:module";
import { existsSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { extname, join } from "node:path";
import { ROOT } from "./comune.mjs";
const pw = createRequire((process.env.REVIEW_DIR || homedir() + "/COWORK/STAGEPLOT/review") + "/package.json")("playwright");
const MOTORE = process.env.MOTORE || "chromium", b = await pw[MOTORE].launch();
const FRENO = +process.env.FRENO || 1;   /* CPU più lenta di N volte mentre arrivano le figure (solo chromium) */
let ko = 0; const ok = (c, m) => { if (!c) ko++; console.log((c ? "  ok  " : "  KO  ") + m); };
const T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };
const FIGURE = ["/icons.js", "/icons-pro.js", "/icons-piedi.js"];
/* tardi: quale dei tre file di figure si tiene fermo. icone: "aspetta" = fermo finché non si chiama via() · "no" = rete caduta · "rotte" = file troncato · "subito" */
async function apri({ icone = "aspetta", tel = false, query = "", condiviso = null, appjs = null, prima = false, tardi = "/icons.js", largo = 1440 } = {}) {
  const c = await b.newContext({ viewport: tel ? { width: 390, height: 844 } : { width: largo, height: 900 }, isMobile: tel, hasTouch: tel, serviceWorkers: "block", locale: "it-IT", timezoneId: "Europe/Rome", acceptDownloads: true });
  await c.addInitScript(() => { try { localStorage.setItem("sp_onboarded", "1"); localStorage.setItem("sp_welcome", "1"); } catch (e) {} window.__piediPrefetch = false; });
  if (prima) for (const f of FIGURE) await c.addInitScript({ path: join(ROOT, f) });   /* le figure ci sono già quando parte app.js: il catalogo nasce giusto, senza ridisegni */
  let via; const cancello = new Promise((r) => (via = r)), S = { chiesti: [], icone, via: () => { S.icone = "subito"; via(); } };
  await c.route("**/*", async (r) => {
    const u = new URL(r.request().url());
    if (!/^http/.test(u.protocol)) return r.continue();   /* WebKit fa passare di qui anche i blob: del PNG */
    if (condiviso && u.pathname.includes("get-shared-project")) return r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(condiviso) });
    if (u.hostname !== "stageplot.it") return r.abort();
    S.chiesti.push(u.pathname);
    if (u.pathname === tardi) {
      if (S.icone === "aspetta") await cancello;
      if (S.icone === "no") return r.abort();
      if (S.icone === "rotte") return r.fulfill({ contentType: T[".js"], body: readFileSync(join(ROOT, "icons.js"), "utf8").slice(0, 90000) }).catch(() => {});
    }
    if (appjs && u.pathname === "/app.js") return r.fulfill({ contentType: T[".js"], body: appjs });
    let f = join(ROOT, decodeURIComponent(u.pathname)); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
    return (existsSync(f) ? r.fulfill({ contentType: T[extname(f)] || "application/octet-stream", body: readFileSync(f) }) : r.fulfill({ status: 404, body: "" })).catch(() => {});
  });
  const p = await c.newPage(); await p.clock.setFixedTime(new Date("2026-12-27T12:00:00+01:00"));   /* il PDF porta l'ora: due PDF a cavallo di un minuto differivano di un byte */
  S.err = []; p.on("pageerror", (e) => S.err.push(e.message.slice(0, 160))); p.on("dialog", (d) => d.dismiss()); S.file = []; p.on("download", (d) => S.file.push(d.suggestedFilename()));
  await p.goto("https://stageplot.it/app/" + query, { waitUntil: "commit" });
  await p.waitForFunction(() => window.__appPronta === true, null, { timeout: 60000 });
  return { c, p, S };
}
const monta = (p) => p.evaluate(() => {
  state.titolo = "Prova figure"; state.stage = { w: 1400, d: 900, blocks: [{ x: 0, y: 0, w: 1400, d: 900 }] }; recalcStageBBox(); state.items = [];
  const pon = (t, x, y, o) => { const it = addItem(t, Object.assign({ x, y }, o || {}), true); if (it) Object.assign(it, { x, y }); };
  pon("batteria", 700, 250); pon("cantante", 700, 650); pon("wedge", 700, 800); pon("arpa", 250, 300); pon("vlnpost", 300, 550); pon("clarinetto", 480, 550); pon("gtstand", 1000, 600); pon("bassstand", 1200, 550); pon("grancoda", 1150, 250); pon("corista", 900, 450);
  pon("trombone", 250, 700, { leggio: true }); pon("trombone", 300, 800, { leggio: true }); pon("hearback", 560, 760);
  render();   /* un pianoforte con un angolo sopra la sigla del secondo trombone: la figura la copre o no, la sagoma non lo può dire */
  const t2 = state.items.filter((i) => i.type === "trombone")[1], q = _sigleSchermo.posa[t2.id].Q; pon("grancoda", 0, 0); const g = state.items[state.items.length - 1]; g.x = t2.x + (q[0][0] + q[2][0]) / 2 + g.w / 2 - 8; g.y = t2.y + (q[0][1] + q[2][1]) / 2 + g.d / 2 - 6;
  fit(); render(); return docToJSON();
});
const foto = (p) => p.evaluate(() => ({ testi: [...document.querySelectorAll("#svg text")].filter((x) => getComputedStyle(x).visibility !== "hidden").map((x) => { const r = x.getBoundingClientRect(); return x.textContent + "@" + Math.round(r.x) + "," + Math.round(r.y); }), dubbi: (_sigleSchermo.dubbie || []).length, nascosti: [...document.querySelectorAll("#svg .lbl-leg")].filter((x) => getComputedStyle(x).visibility === "hidden").length, sag: document.querySelectorAll("#svg .ico-sag").length, mini: document.querySelectorAll("svg.mini[data-sag]").length, doc: JSON.stringify(state), vista: document.getElementById("svg").getAttribute("viewBox"), area: JSON.stringify(frameContentRect()), cat: (document.getElementById("catalog") || {}).scrollHeight, stato: _iconeStato }));
/* Arrivate le figure, l'app rifà le miniature a gruppi di 24: su un runner carico ci mette quanto ci mette (7 s col processore 6 volte più lento). Non si
   aspetta un tempo fisso in tutto, ma che il numero di quelle da rifare scenda: rosso solo se si ferma (31/12/2026, «uscite» scaduta a 20 s in CI). */
const arriva = async (p, S) => {
  S.via(); await p.waitForFunction(() => _iconeStato === 2, null, { timeout: 20000 });
  for (let prima = Infinity, da = Date.now(); ;) {
    const n = await p.evaluate(() => document.querySelectorAll("svg.mini[data-sag]").length); if (!n) break;
    if (n < prima) { prima = n; da = Date.now(); } else if (Date.now() - da > 20000) throw new Error("miniature ferme: " + n + " da rifare");
    await new Promise((r) => setTimeout(r, 200));
  }
  await p.waitForTimeout(200);
};
const impronta = (p) => p.evaluate(async () => { const N = 100; const d = await buildPdfDoc("a3", N, "landscape", ""); return { byte: d.output().replace(/\/CreationDate \([^)]*\)|\/ID \[[^\]]*\]/g, "").length, pag: d.internal.getNumberOfPages() }; });
const CHIAVI = ["musTromboneBasso", "musViolaPiedi", "pro_x32"];
/* tutte le voci del catalogo e della sua ricerca, com'è scritto il disegno (il numero in «L310_» è un contatore: si confronta l'ordine di comparsa) */
const catalogo = (p) => p.evaluate(() => [...document.querySelectorAll("#catalog button")].filter((e) => e.querySelector("svg.mini")).map((e, i) => { const v = []; return [i + " " + (e.dataset.cn || e.textContent.trim()).slice(0, 60), e.querySelector("svg.mini").outerHTML.replace(/\bL\d+_/g, (m) => { if (!v.includes(m)) v.push(m); return "L§" + v.indexOf(m) + "_"; })]; }));
const casi = {
  /* Il difetto era online: con icons.js dopo l'app si rifacevano solo i tipi di LOOK_ART, e 166 voci su 391 (in «Archi» solo i leggii) restavano col
     disegno di riserva fino alla ricarica; lo stesso per i mixer (icons-pro.js) e le figure in piedi (icons-piedi.js). Il metro è una pagina in cui i tre file c'erano già prima dell'app. Tutte le voci, non un campione. */
  async catalogo() {
    const cerca = (p) => p.evaluate(() => { piediCarica(); const q = document.getElementById("catSearch"); q.value = "pos"; q.dispatchEvent(new Event("input", { bubbles: true })); });
    /* L'app rifà le miniature a gruppi di 24 (refreshMiniVecchie): su una macchina lenta ci mette secondi. Si aspetta che non ne resti nessuna da rifare, non un
       tempo fisso: con 1,2 s la CI trovava ancora la vecchia coda, le ultime 2 di 362 (28/12/2026). Se l'app ne lascia una indietro davvero, l'attesa scade e il controllo sotto è rosso. */
    const ferme = (p) => p.waitForFunction((F) => F.every((k) => window.LIB_ICONS && window.LIB_ICONS[k]) && !document.querySelector("#catalog svg.mini[data-sag], #catalog svg.mini[data-manca]"), CHIAVI, { timeout: 30000 }).catch(() => {});
    for (const [tardi, tel, min] of [["/icons.js", false, 300], ["/icons-pro.js", false, 30], ["/icons-piedi.js", false, 1], ["/icons.js", true, 300]]) {
      const N = await apri({ prima: true, icone: "subito", tel }), { c, p, S } = await apri({ tel, tardi }), dove = "catalogo a " + (tel ? "390" : "1440") + ", " + tardi.slice(1) + " in ritardo";
      for (const q of [N.p, p]) { await cerca(q); await q.waitForTimeout(1500); }
      const attesa = await catalogo(p); S.via(); if (FRENO > 1) await (await c.newCDPSession(p)).send("Emulation.setCPUThrottlingRate", { rate: FRENO }); await ferme(p);
      const giusto = await catalogo(N.p), dopo = await catalogo(p), diverse = (a) => giusto.filter((x, i) => !a[i] || a[i][0] !== x[0] || a[i][1] !== x[1]).map((x) => x[0]), d = diverse(dopo);
      ok(giusto.length >= 390 && dopo.length === giusto.length, dove + ": tutte le voci (" + dopo.length + " su " + giusto.length + ")");
      ok(diverse(attesa).length >= min, dove + ": prima dell'arrivo le voci sono davvero diverse (" + diverse(attesa).length + "), la prova guarda qualcosa");
      ok(!d.length, dove + ": alla fine il catalogo è quello normale" + (d.length ? ", " + d.length + " voci no: " + d.slice(0, 6).join(" | ") : "")); await N.c.close(); await c.close();
    }
  },
  /* nessun testo esce dal suo pulsante: tutte le voci, colonna larga e stretta, italiano e inglese, con e senza la veste Tavola */
  async voci() {
    for (const largo of [1920, 1440, 1024, 390]) { const { c, p } = await apri({ icone: "subito", largo, tel: largo === 390 });
      for (const lingua of ["it", "en"]) for (const tavola of [false, true]) {
        const r = await p.evaluate(async ([lingua, tavola]) => { i18nImposta(lingua); document.documentElement.classList.toggle("veste-tavola", tavola); const C = document.getElementById("catalog"), q = document.getElementById("catSearch"), fuori = []; let n = 0; C.classList.add("open");
          const misura = () => { for (const e of C.querySelectorAll("button")) { if (!e.getClientRects().length) continue; n++; const B = e.getBoundingClientRect().right - parseFloat(getComputedStyle(e).borderRightWidth), w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let t, x = 0; while ((t = w.nextNode())) { if (t.parentElement.closest("svg") || getComputedStyle(t.parentElement).textOverflow === "ellipsis") continue; const g = document.createRange(); g.selectNodeContents(t); for (const k of g.getClientRects()) x = Math.max(x, k.right - B); } if (x > 0.5) fuori.push((e.dataset.cn || e.textContent).slice(0, 40) + " +" + x.toFixed(0)); } };
          C.querySelectorAll(".cat-body,.sub-body").forEach((e) => e.classList.add("open")); C.querySelectorAll("[hidden]").forEach((e) => { e.hidden = false; }); q.value = ""; q.dispatchEvent(new Event("input", { bubbles: true })); await new Promise((z) => setTimeout(z, 250)); C.querySelectorAll(".cat-body,.sub-body").forEach((e) => e.classList.add("open")); misura();
          q.value = "pos"; q.dispatchEvent(new Event("input", { bubbles: true })); await new Promise((z) => setTimeout(z, 250)); misura(); return { n, fuori }; }, [lingua, tavola]);
        ok(r.n > 200 && !r.fuori.length, "voci dentro il pulsante, " + largo + " " + lingua + (tavola ? " Tavola" : "") + " (" + r.n + ")" + (r.fuori.length ? ": " + r.fuori.length + " fuori, " + r.fuori.slice(0, 5).join(" | ") : "")); }
      await c.close(); }
  },
  async palco() {
    for (const tel of [false, true]) {
      const { c, p, S } = await apri({ tel }), dove = tel ? "390" : "1440";
      /* __appPronta non dice che la richiesta di icons.js sia già arrivata fin qui (la route la vede quando può): si aspetta lei, non un tempo. Se non parte mai, scade ed è rosso. */
      for (let i = 0; i < 300 && !S.chiesti.includes("/icons.js"); i++) await new Promise((r) => setTimeout(r, 50));
      ok(S.chiesti.indexOf("/app.js") >= 0 && S.chiesti.indexOf("/icons.js") > S.chiesti.indexOf("/app.js") && S.chiesti.filter((x) => x === "/icons.js").length === 1, dove + ": icons.js si chiede una volta, dopo app.js");
      await monta(p); const a = await foto(p); if (process.env.SCHERMI) await p.screenshot({ path: join(process.env.SCHERMI, "sagome_" + dove + ".png") });
      ok(a.stato === 1 && a.sag >= 8, dove + ": in attesa si vedono le sagome (" + a.sag + ")");
      const posato = await p.evaluate(() => { const it = addItem("grancoda", { x: 400, y: 200 }, true); const m = [it.w, it.d]; state.items.pop(); return m; });
      /* un trascinamento in corso quando le figure arrivano: il ridisegno intero aspetta che finisca */
      await p.evaluate(() => { drag = { mode: "none" }; }); S.via(); await p.waitForFunction(() => _iconeStato === 2); await p.waitForTimeout(300);
      ok((await foto(p)).sag > 0, dove + ": con un trascinamento in corso il palco non si ridisegna"); await p.evaluate(() => { drag = null; });
      await arriva(p, S); const z = await foto(p);
      ok(z.sag === 0 && z.mini === 0, dove + ": arrivate le figure non resta nessuna sagoma, neanche nel catalogo (" + z.sag + ", " + z.mini + ")");
      const persi = a.testi.filter((x) => !z.testi.includes(x)); ok(persi.length === 0, dove + ": nessun nome cambia testo o posto (" + a.testi.length + " scritti prima, " + z.testi.length + " dopo" + (persi.length ? "; cambiati: " + persi.join(" | ") : "") + ")");
      ok(a.dubbi > 0 && a.nascosti === a.dubbi && z.nascosti === 0, dove + ": la sigla che una sagoma potrebbe coprire si scrive solo quando c'è la figura (" + a.dubbi + " → " + z.nascosti + ")");
      ok(a.doc === z.doc, dove + ": il documento non cambia"); ok(a.vista === z.vista && a.area === z.area, dove + ": vista e area di stampa non cambiano"); ok(a.cat === z.cat, dove + ": il catalogo non salta (" + a.cat + " → " + z.cat + ")");
      const dopo = await p.evaluate(() => { const it = addItem("grancoda", { x: 400, y: 200 }, true); const m = [it.w, it.d]; state.items.pop(); return m; });
      ok(String(posato) === String(dopo), dove + ": un elemento posato durante l'attesa ha già la sua misura (" + posato + ")");
      const bordi = await p.evaluate(() => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); document.body.appendChild(s); const o = []; for (const k in ICONE_VB) { s.innerHTML = "<g>" + libIconCon(k, "B_") + "</g>"; const r = s.firstChild.getBBox(), v = ICONE_VB[k], q = ICONE_BORDI[k] || [-v[2] / 2, -v[3] / 2, v[2] / 2, v[3] / 2]; if (Math.max(Math.abs(q[0] - r.x), Math.abs(q[1] - r.y), Math.abs(q[2] - r.x - r.width), Math.abs(q[3] - r.y - r.height)) > 0.11) o.push(k); } s.remove(); return o; });
      if (!tel) ok(bordi.length === 0, "la sagoma ha il bordo della sua figura" + (bordi.length ? ": aggiornare ICONE_BORDI per " + bordi.join(", ") : ""));
      ok(S.chiesti.filter((x) => x === "/icons.js").length === 1, dove + ": anche dopo, una richiesta sola di icons.js");
      ok(!S.err.length, dove + ": nessun errore " + (S.err[0] || "")); await c.close();
    }
  },
  async uscite() {
    const { c, p, S } = await apri(); await monta(p);
    await p.evaluate(() => { window.__u = {}; const segna = (k, q) => q.then((v) => { window.__u[k] = v; }, (e) => { window.__u[k] = "ERRORE " + e.message; });
      segna("pdf", buildPdfDoc("a3", 100, "landscape", "").then((d) => d.output().length)); segna("png", new Promise((s, n) => pngCostruisci({ latoMaxPx: 800 }, (r) => s(r.pxW), n))); segna("mini", genThumbnail().then((t) => String(t).slice(0, 15))); segna("esterni", buildPdfPalcoEsterni("a3", "auto", "auto").then((d) => d.output().length)); window.openPdfExportModal(); });
    await p.waitForTimeout(1500);
    const q = await p.evaluate(() => ({ u: Object.keys(window.__u), attesa: !!document.querySelector("#pdfPreview [data-attesa-icone]"), testo: document.getElementById("pdfPreview").textContent }));
    ok(q.u.length === 0, "PDF, PNG, miniatura e palco per esterni aspettano (" + q.u + ")"); ok(q.attesa && /Carico le figure/.test(q.testo), "l'anteprima dell'Esporta aspetta e lo dice");
    await p.click("#pdfGo"); await p.waitForTimeout(400); ok(S.file.length === 0, "«Scarica PDF» premuto in attesa: nessun file");
    await arriva(p, S); await p.waitForFunction(() => Object.keys(window.__u).length === 4, null, { timeout: 30000 });
    for (let i = 0; i < 60 && !S.file.length; i++) await p.waitForTimeout(250);
    const z = await p.evaluate(() => { const h = document.getElementById("pdfPreview"); const R = [h, ...h.querySelectorAll("*")].map((e) => e.shadowRoot).filter(Boolean); return { u: window.__u, attesa: !!h.querySelector("[data-attesa-icone]"), sag: R.reduce((n, r) => n + r.querySelectorAll(".ico-sag").length, 0), disegno: R.some((r) => r.querySelector("svg")) || !!h.querySelector("svg") }; });
    ok(z.u.pdf > 20000 && z.u.png === 800 && /^data:image\/jpeg/.test(z.u.mini) && z.u.esterni > 10000, "poi escono tutti " + JSON.stringify(z.u)); ok(!z.attesa && z.disegno && z.sag === 0, "l'anteprima si disegna da sola, con le figure"); ok(S.file.length === 1, "e il PDF chiesto prima si scarica, una volta (" + S.file.length + ")");
    const lento = await impronta(p); await c.close();
    const N = await apri({ icone: "subito" }); await monta(N.p); await N.p.waitForFunction(() => _iconeStato === 2); const solito = await impronta(N.p); ok(JSON.stringify(lento) === JSON.stringify(solito), "stesso PDF di chi le ha avute subito " + JSON.stringify([lento, solito])); ok(!S.err.length, "nessun errore " + (S.err[0] || "")); await N.c.close();
  },
  async bloccate() {
    for (const icone of ["no", "rotte"]) {
      const { c, p, S } = await apri({ icone }); await p.evaluate(() => { ICONE_RIPROVA_MS.length = 0; ICONE_ATTESA_MS = 1500; ICONE_ATTESA_MINIATURA_MS = 1000; }); await monta(p); await p.waitForFunction(() => _iconeStato === 3, null, { timeout: 15000 });
      const r = await p.evaluate(async () => { const e = (q) => q.then(() => "FATTO", (x) => x.message); return { pdf: await e(buildPdfDoc("a3", 100, "landscape", "")), png: await e(new Promise((s, n) => pngCostruisci(null, s, n))), mini: await e(genThumbnail()), sag: document.querySelectorAll("#svg .ico-sag").length }; });
      ok(/PDF non è stato creato/.test(r.pdf) && /PNG non è stato creato/.test(r.png) && r.mini !== "FATTO", icone + ": niente PDF, PNG né miniatura, con un messaggio chiaro"); ok(r.sag > 0, icone + ": sul palco restano le sagome, l'editor si usa");
      await p.evaluate(() => window.openPdfExportModal()); await p.waitForTimeout(500); await p.click("#pdfGo"); await p.waitForFunction(() => { const b = document.getElementById("pdfGo"); return !b.disabled; }, null, { timeout: 10000 }); ok(S.file.length === 0, icone + ": «Scarica PDF» non scarica niente e il bottone torna vivo");
      S.icone = "subito"; const poi = await p.evaluate(() => buildPdfDoc("a3", 100, "landscape", "").then((d) => d.output().length, (x) => x.message)); ok(poi > 20000, icone + ": tornata la rete, il PDF successivo le richiede ed esce (" + poi + ")"); await c.close();
    }
  },
  async vista() {
    const A = await apri({ icone: "subito" }), dati = JSON.parse(await monta(A.p)); await A.c.close();
    const { c, p, S } = await apri({ query: "?view=tokenfinto", condiviso: { kind: "project", data: dati, title: "Prova figure" }, tel: true }); await p.waitForTimeout(800);
    const a = await p.evaluate(() => ({ cartello: !!document.getElementById("viewWait"), n: state.items.length })); ok(a.cartello && a.n === 0, "link: il cartello resta finché le figure non arrivano");
    await arriva(p, S); await p.waitForFunction(() => !document.getElementById("viewWait")); const z = await p.evaluate(() => ({ n: state.items.length, sag: document.querySelectorAll("#svg .ico-sag").length, use: document.querySelectorAll("#svg use").length })); ok(z.n >= 14 && z.sag === 0 && z.use >= 5, "link: poi il disegno intero " + JSON.stringify(z)); await c.close();
    const F = await apri({ icone: "no", query: "?view=tokenfinto", condiviso: { kind: "project", data: dati, title: "Prova figure" } }); await F.p.evaluate(() => { ICONE_ATTESA_MS = 1200; }); await F.p.waitForFunction(() => document.body.classList.contains("view-failed"), null, { timeout: 25000 }); ok(/figure/.test(await F.p.textContent("#viewFailWhy")), "link: senza figure errore chiaro, nessun disegno"); await F.c.close();
    for (const icone of ["aspetta", "no"]) { const R = await apri({ icone, query: "?render=1" }); if (icone === "no") await R.p.evaluate(() => { ICONE_ATTESA_MS = 1200; });
      await R.p.evaluate((d) => { window.__r = null; window.__stageplotRender(d, { formato: "png", lato_max_px: 600 }).then((r) => { window.__r = { ok: r.ok, errore: r.errore, n: (r.base64 || "").length }; }); }, dati); await R.p.waitForTimeout(700); const prima = await R.p.evaluate(() => window.__r); if (icone === "no") { await R.p.waitForTimeout(2500); ok(await R.p.evaluate(() => window.__stageplotRenderPronto !== true), "rendering: senza figure la pagina non si dice mai pronta"); } if (icone === "aspetta") { ok(await R.p.evaluate(() => window.__stageplotRenderPronto !== true), "rendering: in attesa non è pronta"); ok(prima === null, "rendering: aspetta le figure"); R.S.via(); }
      await R.p.waitForFunction(() => window.__r, null, { timeout: 25000 }); const r = await R.p.evaluate(() => window.__r); ok(icone === "no" ? r.ok === false && /figure/.test(r.errore) : r.ok === true && r.n > 5000, "rendering, icone «" + icone + "»: " + JSON.stringify(r)); if (icone === "no") R.S.icone = "subito"; await R.p.waitForFunction(() => window.__stageplotRenderPronto === true, null, { timeout: 15000 }).then(() => ok(true, "rendering: arrivate le figure (" + icone + "), è pronta"), () => ok(false, "rendering: arrivate le figure, deve essere pronta")); await R.c.close(); }
  },
  /* Dal telefono: le figure arrivano 6,5 s dopo il tocco, quando per il browser quel tocco è già scaduto (navigator.userActivation, vero). Il foglio di
     condivisione è finto ma rifiuta come Safari: senza tocco attivo, NotAllowedError. Deve restare un secondo tocco col file pronto, mai un nulla di fatto.
     Fra il tocco e l'invio niente evaluate: Playwright lo esegue come un gesto e rinnoverebbe il tocco. La pagina parla con la console. */
  async telefono() {
    for (const cosa of ["pdf", "png"]) {
      const { c, p, S } = await apri({ tel: true }); await monta(p);
      await p.evaluate(() => { window.__sh = []; const mm = window.matchMedia.bind(window); window.matchMedia = (q) => (/pointer:\s*coarse/.test(q) ? { matches: true, addEventListener() {}, addListener() {} } : mm(q));
        const def = (k, v) => Object.defineProperty(navigator, k, { configurable: true, value: v }); def("canShare", () => true);
        def("share", (d) => { const vivo = navigator.userActivation.isActive; window.__sh.push([vivo, d.files[0].name, d.files[0].size]); console.log("INVIO"); return vivo ? Promise.resolve() : Promise.reject(new DOMException("tocco scaduto", "NotAllowedError")); });
        window.openPdfExportModal(); });
      const tasto = cosa === "pdf" ? "#pdfGo" : "#pdfPngBtn"; await p.waitForTimeout(500); let invii = 0; p.on("console", (m) => { if (m.text() === "INVIO") invii++; }); await p.tap(tasto); await p.waitForTimeout(6500);
      ok(invii === 0, cosa + " dal telefono: finché mancano le figure non si apre niente");
      S.via(); for (let i = 0; i < 160 && !invii; i++) await new Promise((r) => setTimeout(r, 250)); const manda = cosa === "pdf" ? "#pdfMandaBtn" : "#cfmOk"; await p.waitForSelector(manda, { state: "visible", timeout: 40000 }).catch(() => {});
      const uno = await p.evaluate(() => window.__sh); ok(uno.length === 1 && uno[0][0] === false && S.file.length === 0, cosa + ": Safari rifiuta il primo invio " + JSON.stringify(uno)); if (process.env.SCHERMI) await p.screenshot({ path: join(process.env.SCHERMI, "manda_" + cosa + "_" + MOTORE + ".png") });
      await p.tap(manda, { timeout: 5000 }).catch(() => {}); await p.waitForTimeout(500); const due = await p.evaluate((t) => ({ sh: window.__sh, vivo: !document.querySelector(t).disabled }), tasto);
      ok(due.sh.length === 2 && due.sh[1][0] === true && due.sh[1][2] > 5000, cosa + ": resta «Manda» col file pronto, e il secondo tocco lo manda " + JSON.stringify(due.sh[1] || null)); ok(due.vivo, cosa + ": il bottone torna vivo"); ok(!S.err.length, cosa + ": nessun errore " + (S.err[0] || "")); await c.close();
    }
  },
  async vecchio() {   /* pagina nuova con un app.js di prima (cache nei minuti dopo una pubblicazione): le figure si chiedono lo stesso */
    const { c, p, S } = await apri({ icone: "subito", appjs: "window.LIB_ICONS={};window.__onIconsReady=function(){};window.__appPronta=true;" }); await p.waitForFunction(() => window.LIB_ICONS && window.LIB_ICONS.musViolino1, null, { timeout: 15000 }); ok(S.chiesti.filter((x) => x === "/icons.js").length === 1, "app.js di prima: la pagina chiede icons.js da sé"); await c.close();
  },
};
const solo = process.env.CASO ? [process.env.CASO] : Object.keys(casi);
await Promise.all(solo.map((k) => casi[k]().catch((e) => ok(false, k + ": " + e.message.split("\n")[0]))));
await b.close(); console.log(ko ? "✗ " + ko + " KO" : "✓ icone dopo app.js: tutto a posto (" + MOTORE + ")"); process.exit(ko ? 1 : 0);
