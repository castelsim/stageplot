/* Prova nel browser di «Scarica PDF» nel link condiviso (13/12/2026, scheda S3). FUORI dalla CI, come le altre di questa cartella.
   Progetto FINTO (nessun dato vero), «condiviso» in locale: la risposta di get-shared-project è simulata con ctx.route, la rete esterna è bloccata.
   Controlla: pulsante visibile a 1440 e 390 px; il PDF del link ha lo stesso testo, le stesse pagine e lo stesso nome di quello dell'editor
   con le impostazioni di serie; la vista resta in sola lettura (nessuna scrittura nel progetto, classe viewmode rimessa).
   Uso: node test/e2e-esporta/scarica-link.mjs   (SCHERMI=<cartella> per le schermate; SP_ROOT=<albero> per un altro albero) */
import { chromium, pagina, VISTE, ROOT } from "./comune.mjs";
import { mkdirSync, writeFileSync, readFileSync, existsSync, statSync } from "node:fs";
import { join, extname } from "node:path";
import { execFileSync } from "../aiuti/processi.mjs";
import { tmpdir } from "node:os";
const SCHERMI = process.env.SCHERMI || ""; if (SCHERMI) mkdirSync(SCHERMI, { recursive: true });
const TMP = join(process.env.CLAUDE_JOB_DIR || tmpdir(), "pdflink-" + process.pid); mkdirSync(TMP, { recursive: true });
let n = 0, ko = 0; const ok = (c, m) => { n++; if (!c) ko++; console.log((c ? "  ok  " : "  KO  ") + m); };
const b = await chromium.launch();

/* 1) l'autore: progetto finto in editor, poi il suo PDF con i valori di serie dell'Esporta (finestra vera, «Scarica PDF») */
const { ctx: ca, p: pa } = await pagina(b, VISTE.pc);
const doc = await pa.evaluate(() => {
  state.titolo = "Band di prova v3"; state.versione = 3; state.stage = { w: 1400, d: 900, blocks: [{ x: 0, y: 0, w: 1400, d: 900 }] }; recalcStageBBox(); state.items = [];
  const pon = (t, x, y, label) => { const it = addItem(t, { x, y }, true); if (it) { Object.assign(it, { x, y }); if (label) it.label = label; } };
  pon("batteria", 700, 300); pon("cantante", 700, 650, "Voce"); pon("wedge", 700, 760, "MIX 1"); pon("tastiera", 300, 400, "Tasti"); pon("bassstand", 1100, 500, "Basso"); pon("gtstand", 1000, 650, "Chitarra"); pon("wedge", 2200, 200, "MIX fuori");   /* un elemento fuori dal palco: dà un avviso, quindi la pagina «Criticità» */
  try { autoInputs(); autoOutputs(); } catch (e) {} fit(); render();
  return docToJSON();
});
const nomeAutore = async () => { const [dl] = await Promise.all([pa.waitForEvent("download"), (async () => { await pa.evaluate(() => window.openPdfExportModal()); await pa.waitForTimeout(800); await pa.click("#pdfGo"); })()]); const f = join(TMP, "autore.pdf"); await dl.saveAs(f); return { nome: dl.suggestedFilename(), f }; };
const A = await nomeAutore();
await ca.close();

/* 2) chi riceve il link: stessa pagina con ?view=, risposta del server simulata */
async function vista(v, { dark = false, kind = "project", dati = null, piuRecente = false, ritardo = {}, query = "", funzChi = "spento" } = {}) {   /* funzChi: le funzioni avanzate di CHI GUARDA («acceso» = tutte accese nel suo browser) */
  const [w, h, mob] = v;
  const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: mob, hasTouch: mob, deviceScaleFactor: mob ? 2 : 1, serviceWorkers: "block", locale: "it-IT", timezoneId: "Europe/Rome", colorScheme: dark ? "dark" : "light", acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem("sp_onboarded", "1"); localStorage.setItem("sp_welcome", "1"); localStorage.setItem("stageplot_v1", "PROGETTO-LOCALE-DI-CHI-GUARDA"); } catch (e) {} });
  if (funzChi === "acceso") await ctx.addInitScript(() => { try { localStorage.setItem("sp_funzioni", JSON.stringify({ conn: true, liste: true, opzioni: true, esporta: true, controllo: true })); } catch (e) {} });
  const T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json", ".ico": "image/x-icon" };
  await ctx.route("**/*", async (r) => {
    const u = new URL(r.request().url());
    if (u.hostname.endsWith("supabase.co") && u.pathname.includes("get-shared-project")) return r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ kind, title: "Band di prova v3", data: dati || JSON.parse(doc), venue_image: null, updated_at: "2026-12-10T10:00:00Z", is_locked: false, piuRecente }) });
    if (u.hostname.endsWith("supabase.co") && r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" } });
    if (u.hostname !== "stageplot.it") return r.abort();
    let f = join(ROOT, decodeURIComponent(u.pathname)); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
    if (!existsSync(f)) return r.fulfill({ status: 404, body: "" });
    if (ritardo[u.pathname]) await new Promise((res) => setTimeout(res, ritardo[u.pathname]));
    return r.fulfill({ status: 200, contentType: T[extname(f)] || "application/octet-stream", body: readFileSync(f) });
  });
  const p = await ctx.newPage(); p.__err = []; p.on("pageerror", (e) => p.__err.push(e.message));
  await p.goto("https://stageplot.it/app/?view=tokenfinto" + query, { waitUntil: "load" }); await p.waitForTimeout(kind === "consultation" ? 5000 : 3500);
  return { ctx, p };
}
const foto = (p, nome) => SCHERMI ? p.screenshot({ path: join(SCHERMI, nome + ".png") }) : null;
const testo = (f) => execFileSync("pdftotext", ["-layout", f, "-"]).toString().replace(/\d{2}[\/.]\d{2}[\/.]\d{4}(,? ?\d{2}[:.]\d{2})?/g, "<DATA>");
const senzaCriticita = (f) => { const n = +/Pages:\s+(\d+)/.exec(execFileSync("pdfinfo", [f]).toString())[1]; let out = "", tolte = 0; for (let i = 1; i <= n; i++) { const t = execFileSync("pdftotext", ["-f", String(i), "-l", String(i), "-layout", f, "-"]).toString(); if (/Criticit/.test(t)) { tolte++; continue; } out += t; } return { testo: out.replace(/(\d+) di \d+/g, "$1 di N").replace(/\d{2}[\/.]\d{2}[\/.]\d{4}(,? ?\d{2}[:.]\d{2})?/g, "<DATA>"), tolte }; };
const tuttoTesto = (f) => execFileSync("pdftotext", ["-layout", f, "-"]).toString();
const pagine = (f) => +/Pages:\s+(\d+)/.exec(execFileSync("pdfinfo", [f]).toString())[1];

for (const [nome, v] of [["pc", VISTE.pc], ["iphone", VISTE.iphone]]) {
  console.log("== link condiviso " + nome + " " + v[0] + "×" + v[1]);
  const { ctx, p } = await vista(v);
  const s0 = await p.evaluate(() => { const b = document.getElementById("viewPdf"), r = b && b.getBoundingClientRect(); const bar = document.getElementById("viewBar").getBoundingClientRect(); return { vis: !!(b && !b.hidden && r.width > 0), testo: b && b.textContent, dentro: !!r && r.left >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= bar.bottom + 1, viewmode: document.body.classList.contains("viewmode"), scrolloriz: document.documentElement.scrollWidth > innerWidth }; });
  ok(s0.vis && s0.testo === "Scarica PDF", "pulsante «Scarica PDF» visibile nella barra del link");
  ok(s0.dentro && !s0.scrolloriz, "dentro lo schermo, nessuno scorrimento orizzontale");
  const cp = await p.evaluate(() => { const e = document.getElementById("viewCopy"), r = e.getBoundingClientRect(); return { vis: !e.hidden && r.width > 0, dentro: r.right <= innerWidth + 0.5 }; });
  ok(cp.vis && cp.dentro, "«Crea una copia» resta tutto visibile accanto a «Scarica PDF»");
  ok(await p.evaluate(() => { const h = document.getElementById("railHandle"); return !h || !h.getClientRects().length; }), "in sola lettura non resta la maniglia del pannello destro (stanghetta a destra, 31/12)");
  await foto(p, "link_" + nome);
  const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 60000 }), p.click("#viewPdf")]);
  const f = join(TMP, "link-" + nome + ".pdf"); await dl.saveAs(f);
  ok(dl.suggestedFilename() === A.nome, "nome file come quello dell'autore: " + dl.suggestedFilename());
  const SA = senzaCriticita(A.f);
  ok(SA.tolte === 0, "l'editor, con le impostazioni di serie, NON ha la pagina «Criticità» (E7, 13/12/2026: è una nota per l'autore; il progetto finto ha un avviso)");
  ok(pagine(f) === pagine(A.f), "il link ha le stesse pagine dell'editor di serie (" + pagine(f) + " su " + pagine(A.f) + ")");
  ok(!/Criticit|aspetti da definire/i.test(tuttoTesto(f)), "nel PDF del link non c'è la pagina «Criticità e aspetti da definire»");
  ok(!/BOZZA|note interne|da definire/i.test(tuttoTesto(f).replace(/Bozza/g, "")) , "nessuna nota interna (BOZZA, da definire) nel PDF del link");
  ok(senzaCriticita(f).testo === SA.testo, "testo identico a quello dell'editor di serie, pagina per pagina (data, ora e «di N» mascherati)");
  const dopo = await p.evaluate(() => ({ vm: document.body.classList.contains("viewmode"), btn: document.getElementById("viewPdf").textContent, dis: document.getElementById("viewPdf").disabled, ls: Object.keys(localStorage).filter((k) => /progett|sp_proj|sp_slot|autosave/i.test(k)) }));
  ok(dopo.vm && dopo.btn === "Scarica PDF" && !dopo.dis, "dopo il download resta in sola lettura e il pulsante torna com'era");
  const gap = await p.evaluate(() => ["viewSave", "viewCopy"].map((i) => { const e = document.getElementById(i); return e && !e.hidden; }));
  ok(!gap[0], "«Salva ora» non compare: niente di modificabile");
  ok(p.__err.length === 0, "console pulita" + (p.__err.length ? ": " + p.__err.slice(0, 2).join(" | ") : ""));
  await ctx.close();
}
/* link senza dati d'esportazione: palco troppo grande → messaggio, non errore; qui basta che un link senza intestazione/progetto vuoto scarichi */
console.log("== link vecchio: progetto senza impostazioni di stampa");
{
  const { ctx, p } = await vista(VISTE.pc);
  await p.evaluate(() => { delete state.pdfHeader; delete state.pdfHeaderOff; delete state.printFrame; delete state.versione; });
  const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 60000 }), p.click("#viewPdf")]);
  const f = join(TMP, "vecchio.pdf"); await dl.saveAs(f);
  ok(pagine(f) >= 1, "scarica ugualmente, con i valori di serie (" + pagine(f) + " pag.)");
  await ctx.close();
}
/* BLOCCANTE 1 (rilettura Opus 13/12): durante la generazione la pagina resta in sola lettura. jsPDF rallentato di 5 s: nella finestra un clic sul catalogo
   non deve aggiungere elementi, non deve scrivere nel progetto locale di chi guarda (stageplot_v1), il cartello copre tutto e il PDF non cambia. */
console.log("== durante la generazione: niente editor");
{
  const { ctx, p } = await vista(VISTE.pc, { ritardo: { "/vendor/pdf.min.js": 5000 } });
  const prima = await p.evaluate(() => ({ el: state.items.length, ls: localStorage.getItem("stageplot_v1") }));
  await p.evaluate(() => { window.__lsScritti = []; const o = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { window.__lsScritti.push(k); return o.call(this, k, v); }; });
  const scarica = Promise.all([p.waitForEvent("download", { timeout: 90000 }), p.click("#viewPdf")]);
  await p.waitForTimeout(1500);
  const durante = await p.evaluate(() => { const v = document.getElementById("viewPdfWait"); const r = v && v.getBoundingClientRect(); const cat = document.querySelector("#catalog button, #catalog [data-type], #catalog .cat-item, #catalog li"); const pt = cat ? cat.getBoundingClientRect() : null; const sopra = pt ? document.elementFromPoint(pt.left + pt.width / 2 + 1, pt.top + pt.height / 2 + 1) : null; return { cartello: !!v && r.width >= innerWidth - 1 && r.height >= innerHeight - 1, testo: v && v.textContent, fd: foreignDoc(), vm: document.body.classList.contains("viewmode"), cm: window.__consultMode, coperto: sopra === v }; });
  ok(durante.cartello && /preparando il PDF/.test(durante.testo || ""), "cartello «Sto preparando il PDF…» a tutto schermo");
  ok(durante.coperto, "il cartello sta sopra il catalogo: un clic non lo raggiunge");
  ok(durante.fd && durante.vm && durante.cm === true, "foreignDoc() vero e sola lettura per tutta la generazione");
  await p.mouse.click(60, 200); await p.keyboard.press("Delete"); await p.keyboard.press("Control+z");
  const [dl] = await scarica; const f = join(TMP, "durante.pdf"); await dl.saveAs(f);
  const dopo = await p.evaluate(() => ({ el: state.items.length, ls: localStorage.getItem("stageplot_v1"), scritti: window.__lsScritti, cartello: !!document.getElementById("viewPdfWait") }));
  ok(dopo.el === prima.el, "gli elementi non cambiano (" + prima.el + " → " + dopo.el + ")");
  ok(dopo.ls === prima.ls && dopo.ls === "PROGETTO-LOCALE-DI-CHI-GUARDA", "stageplot_v1 (il progetto locale di chi guarda) resta intatto");
  ok(!dopo.scritti.some((k) => /stageplot_v1|sp_exportNudge|sp_proj|sp_slot/.test(k)), "nessuna scrittura nel localStorage durante e dopo la generazione: " + dopo.scritti.join(",") );
  ok(!dopo.cartello, "il cartello sparisce a fine lavoro");
  ok(testo(f) === testo(A.f).replace(/Criticità[\s\S]*$/, "") || senzaCriticita(f).testo === senzaCriticita(A.f).testo, "il PDF è quello di sempre (nessun elemento in più)");
  await ctx.close();
}
/* il rinfresco della diretta si ferma mentre si genera (stesso controllo nel codice che lo lancia). L7.4: tollera gli spazi, perché in deploy app.js è minificato. */
{
  const src = readFileSync(join(ROOT, "app.js"), "utf8");
  ok(/if\(busy\|\|document\.hidden\|\|window\.__pdfLinkInCorso\)\s*return;\s*busy=true;/.test(src), "il rinfresco ogni 2,5 s non parte durante «Scarica PDF»");
}

/* BLOCCANTE 2: il cliente della consulenza in diretta riceve la channel list MANUALE del consulente (come il consulente), non quella ricavata dagli elementi */
console.log("== consulenza in diretta (cliente anonimo)");
{
  const env = JSON.parse(doc); const att = env.variants.find((x) => x.id === env.active) || env.variants[0];
  att.state.inputs = [{ src: "MANKICK", mic: "MANMIC" }, { src: "MANVOX", mic: "MANMIC2" }]; att.state.outputs = [{ src: "MANOUT" }];
  const { ctx, p } = await vista(VISTE.pc, { kind: "consultation", dati: env });
  const vis = await p.evaluate(() => !document.getElementById("viewPdf").hidden && window.__consultMode === true);
  ok(vis, "il cliente della consulenza vede «Scarica PDF» e la pagina è in modalità consulenza");
  const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 90000 }), p.click("#viewPdf")]); const f = join(TMP, "consulenza.pdf"); await dl.saveAs(f);
  const t = tuttoTesto(f);
  ok(/MANKICK/.test(t) && /MANVOX/.test(t), "nel PDF c'è la channel list manuale del consulente (MANKICK, MANVOX)");
  ok(!/Rullante|Kick D6/.test(t), "e NON quella ricavata dagli elementi (Rullante, Kick D6)");
  ok(await p.evaluate(() => window.__consultMode === true && !window.__pdfLinkProgetto), "il segnale di consulenza non è mai stato spento");
  await ctx.close();
}

/* RICHIESTA 3: link fisso a una versione Superata: «Superata» nel nome file e nel piè; la data resta quella di generazione */
console.log("== versione superata");
{
  const { ctx, p } = await vista(VISTE.pc, { piuRecente: true });
  const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 90000 }), p.click("#viewPdf")]); const f = join(TMP, "superata.pdf"); await dl.saveAs(f);
  ok(/Superata/.test(dl.suggestedFilename()), "il nome file dice «Superata»: " + dl.suggestedFilename());
  ok(/\d{2}\/\d{2}\/\d{4} \d{2}:\d{2} ·/.test(tuttoTesto(f)) && /v3 · Superata/.test(tuttoTesto(f)), "il piè dice «GG/MM/AAAA HH:MM · 1 di N» e «v3 · Superata» (la data sta accanto al numero di pagina, dal 25/12/2026)");
  ok(new RegExp("del " + new Date().toLocaleDateString("it-IT", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", year: "numeric" }).replace(/\//g, "-")).test(dl.suggestedFilename()), "la data è quella di generazione, come per ogni PDF");
  const [dl2] = await Promise.all([p.waitForEvent("download", { timeout: 90000 }), p.click("#viewPdf")]); await dl2.saveAs(join(TMP, "s2.pdf"));
  const flag = await p.evaluate(() => window.__pdfLinkSuperata);
  ok(flag === false, "dopo il download il marchio «Superata» è spento (non resta addosso al documento)");
  await ctx.close();
}
/* FUNZIONI AVANZATE NEL LINK: LA SCELTA DELL'AUTORE, NON IL BROWSER DI CHI GUARDA (23/12/2026, opzione A della rilettura PR #389; M-113 e M-118).
   Quattro combinazioni autore aperto/chiuso × chi guarda acceso/spento, sui PDF veri. Il progetto ha SEMPRE i motori accesi nei dati (cab.on) e la
   channel list ricavata: ciò che cambia è solo la scelta dell'autore scritta nel documento. Prima: autore APERTO + browser pulito = PDF senza channel
   list (un service la perdeva); autore CHIUSO + funzioni accese in chi guarda = channel list nel PDF (viola M-113). */
console.log("== funzioni avanzate nel link: la scelta dell'autore, non il browser di chi guarda");
async function autoreFunz(aperto) {
  const { ctx, p } = await pagina(b, VISTE.pc);
  const docF = await p.evaluate((aperto) => {
    if (aperto) funzImposta({ conn: true, liste: true, esporta: true });   /* come dal menu File → Funzioni avanzate: scrive anche la scelta nel progetto */
    state.titolo = "Band di prova v3"; state.versione = 3; state.stage = { w: 1400, d: 900, blocks: [{ x: 0, y: 0, w: 1400, d: 900 }] }; recalcStageBBox(); state.items = [];
    const pon = (t, x, y, label) => { const it = addItem(t, { x, y }, true); if (it) { Object.assign(it, { x, y }); if (label) it.label = label; } };
    pon("batteria", 700, 300); pon("cantante", 700, 650, "Voce"); pon("wedge", 700, 760, "MIX 1"); pon("tastiera", 300, 400, "Tasti"); pon("bassstand", 1100, 500, "Basso"); pon("gtstand", 1000, 650, "Chitarra");
    state.cab.on = true;   /* motori accesi nei dati in tutti e due i casi: è la scelta dell'autore a decidere, non il dato */
    try { autoInputs(); autoOutputs(); } catch (e) {} fit(); render();
    return docToJSON();
  }, aperto);
  const [dl] = await Promise.all([p.waitForEvent("download"), (async () => { await p.evaluate(() => window.openPdfExportModal()); await p.waitForTimeout(800); await p.click("#pdfGo"); })()]);
  const f = join(TMP, "autore-" + (aperto ? "aperto" : "chiuso") + ".pdf"); await dl.saveAs(f);
  await ctx.close();
  return { doc: JSON.parse(docF), f, nome: dl.suggestedFilename() };
}
const AF = { aperto: await autoreFunz(true), chiuso: await autoreFunz(false) };
ok(AF.aperto.doc.variants.every((v) => v.state.funzioniAutore && v.state.funzioniAutore.liste === true && v.state.funzioniAutore.esporta === true), "l'autore con le funzioni accese scrive la sua scelta nel documento (ogni scena)");
ok(AF.chiuso.doc.variants.every((v) => !("funzioniAutore" in v.state)), "l'autore con le funzioni spente non scrive niente: il documento resta quello di sempre");
ok(pagine(AF.aperto.f) > 1 && /Channel list/.test(tuttoTesto(AF.aperto.f)), "l'Esporta dell'autore APERTO ha la channel list (" + pagine(AF.aperto.f) + " pag.)");
ok(pagine(AF.chiuso.f) === 1 && !/Channel list/.test(tuttoTesto(AF.chiuso.f)), "l'Esporta dell'autore CHIUSO è solo il palco, anche coi motori accesi nei dati");
for (const autore of ["aperto", "chiuso"]) for (const chi of ["spento", "acceso"]) {
  const A2 = AF[autore];
  const etichetta = "autore " + autore.toUpperCase() + " · chi guarda con le funzioni " + chi;
  const { ctx, p } = await vista(VISTE.pc, { dati: A2.doc, funzChi: chi });
  const s0 = await p.evaluate(() => ({ fListe: document.body.classList.contains("f-liste"), cabOn: state.cab && state.cab.on === true, linkProg: window.__linkProgetto === true, schede: Array.from(document.querySelectorAll("#viewToggle button[data-vt]")).map((x) => x.getAttribute("data-vt")), datiCavi: (cablingMarkup() + netMarkup() + elecMarkup() + monDigMarkup()).length > 0, overlay: (document.getElementById("layOverlay") || {}).innerHTML || "" }));
  ok(s0.fListe === (chi === "acceso"), etichetta + ": il browser di chi guarda è davvero com'è dichiarato");
  ok(s0.linkProg && s0.cabOn, etichetta + ": nella vista i motori NON si spengono (cablaggio come l'ha lasciato l'autore)");
  /* IL PALCO DEL LINK (rilettura PR #391, 23/12/2026): cavi, rete, corrente e P.M. disegnati solo se l'autore ha «Connessioni» aperta, come nel suo editor
     (connessioniVisibili). La vista non spegne più i motori: senza questo controllo un progetto CHIUSO con cab.on nei dati li mostrava a tutti (M-118). */
  const caviSulPalco = /class="(cabgrp|cab-home|cab-inlayer|cab-retlayer)"/.test(s0.overlay);
  ok(s0.datiCavi, etichetta + ": nei dati il cablaggio c'è (la prova ha senso)");
  ok(caviSulPalco === (autore === "aperto"), etichetta + ": cavi e corrente sul palco del link " + (autore === "aperto" ? "SÌ" : "NO") + " (disegnati: " + caviSulPalco + ")");
  ok(s0.schede.includes("inputlist") === (autore === "aperto") && s0.schede.includes("monitorlist") === (autore === "aperto"), etichetta + ": le schede Channel list e Monitor list ci sono solo se l'autore ha aperto (" + s0.schede + ")");
  const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 60000 }), p.click("#viewPdf")]);
  const f = join(TMP, "link-" + autore + "-" + chi + ".pdf"); await dl.saveAs(f);
  ok(dl.suggestedFilename() === A2.nome, etichetta + ": nome file come quello dell'autore");
  ok(pagine(f) === pagine(A2.f), etichetta + ": stesse pagine dell'Esporta dell'autore (" + pagine(f) + " su " + pagine(A2.f) + ")");
  ok(/Channel list/.test(tuttoTesto(f)) === (autore === "aperto"), etichetta + ": channel list nel PDF " + (autore === "aperto" ? "SÌ" : "NO"));
  ok(senzaCriticita(f).testo === senzaCriticita(A2.f).testo, etichetta + ": testo identico a quello dell'Esporta dell'autore, pagina per pagina");
  ok(p.__err.length === 0, etichetta + ": console pulita" + (p.__err.length ? ": " + p.__err.slice(0, 2).join(" | ") : ""));
  await ctx.close();
}
await b.close();
console.log(`\n${n - ko}/${n} ok`); process.exit(ko ? 1 : 0);
