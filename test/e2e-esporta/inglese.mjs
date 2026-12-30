/* Banco di prova nel browser: CON L'APP IN INGLESE NON RESTA ITALIANO A VISTA (26/12).
   Apre finestre, menu, pannelli, catalogo, Esporta e Piano di produzione (account finto, dati inventati) a 390 e 1440 px e
   raccoglie testo, placeholder, title e aria-label VISIBILI che contengono parole italiane. I nomi scritti dall'utente non
   contano: i dati di prova hanno nomi inglesi o sigle.
   Uso: node test/e2e-esporta/inglese.mjs   ·   INGLESE_ELENCO=1 stampa tutto l'elenco trovato (serve a tradurre). */
import { chromium, pagina } from "./comune.mjs";
let ko = 0, n = 0; const ok = (c, m) => { n++; if (!c) { ko++; console.log("  ✗", m); } else console.log("  ✓", m); };

const PAROLE = "aggiungi|aggiunto|aggiunti|aiuto|allega|altezza|altro|altri|altre|annulla|apri|archi|ascolto|ascolti|asta|aste|avanti|avviso|bassi|basso|batteria|blocca|blocco|calcola|cambia|canale|canali|cancella|cantante|carica|cassa|casse|cavi|cavo|cerca|chi|chitarra|chiudi|clicca|colore|come|con|condividi|contatto|contorno|controlla|copia|coristi|coro|cosa|crea|crealo|da|dal|dalla|davanti|dei|del|della|delle|dentro|dietro|di|direttore|disegno|distanza|dopo|dove|elemento|elementi|elimina|entra|entrambi|esci|esporta|etichetta|etichette|evento|fai|fatto|fiati|fila|foglio|fondo|forma|formazione|gira|girata|giù|gradoni|gruppo|indietro|inferiore|ingrandisci|inserisci|intero|larghezza|lato|legni|leggio|leggii|lingua|luci|luogo|metri|mettere|metti|microfono|microfoni|mio|miei|misura|misure|modifica|mostra|musicista|musicisti|nascondi|nascosto|nel|nella|nessun|nessuno|nome|nomi|nota|nuova|nuovo|occupa|oggi|ogni|oppure|ora|orchestra di|ordine|orizz|ottoni|palco|pannello|pedana|pedane|per|percussioni|persona|persone|più|poi|posa|posto|posti|preferiti|prima|primo|profondità|progetto|progetti|pubblico|quanto|quante|questa|questo|recapiti|resta|rimuovi|ripeti|ritorna|ruota|salva|salvato|salvataggio|scala|scarica|scegli|scena|scheda|scrivi|scritte|se|sedia|sedie|segna|sei|senza|serata|sinistra|destra|sgabello|soprani|sono|sopra|sotto|sposta|spostare|strumento|strumenti|suona|sul|sulla|taglia|tasti|tastiera|tipo|tocca|togli|tutti|tutto|uguale|uscita|uscite|vai|vedi|versione|vicino|violini|violino|viola|violoncello|voce|voci|vuoi|vuoto|zona|flauto|oboe basso|clarinetto|fagotto|corno|tromba|trombone basso|contrabbasso|spia|spie|cuffia|mandata|arpa|organo|pianoforte|sassofono|corrente|presa|prese|americana|faro|fari|piantana|transenna|scalette|ringhiera|tenda|quinta|fonico|regia|tavolo|sistemare|guardare|voto|ingressi|manca|mancano|quadro|sovraccarico|terminatore|caduta|misura|leggero|grande|piccolo|medio|alto|alta|basso/a";
/* parole che in inglese esistono uguali: non contano */
const UGUALI = new Set(["da", "di", "se", "ora", "piano", "viola", "basso/a", "chi", "con", "per", "come", "forma", "scala", "tempo", "dei", "sei", "alto", "fila", "basso"]);
const RE = PAROLE.split("|").filter((w) => !UGUALI.has(w));

const raccogli = (p, dove) => p.evaluate(([parole, dove]) => {
  const re = new RegExp("(^|[^\\p{L}])(" + parole.join("|") + ")(?=$|[^\\p{L}])", "iu");
  const out = [], visto = (e) => { if (!e.getClientRects().length) return false; const s = getComputedStyle(e); if (s.visibility === "hidden" || +s.opacity === 0) return false; const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
  const nome = (e) => e.id || (e.closest("[id]") ? e.closest("[id]").id + " " : "") + e.tagName.toLowerCase() + "." + String(e.getAttribute("class") || "").split(" ")[0];
  /* non si contano: i nomi automatici sul disegno («Cantante 1», lingua del DOCUMENTO), le righe bilingui volute sulla lingua del documento, «timpani» (uguale in inglese) */
  const fuori = (e) => e.closest("#espOv .esp-foglio[lang=it],#docChip,#docLangWrap,#mDocLangRow,#docLangSelM,#mLinguaRow,.cl-name,.cl-numin,.ml-nome,.ml-chk,.cl-zap,#pPunta,#pDiForNote b,#pDiFor,#bsGo");
  const nota = (e, t) => { if (fuori(e)) return; t = t.replace(/\s+/g, " ").trim(); if (t.length > 1 && re.test(t)) out.push(dove + " | " + nome(e) + " | " + t.slice(0, 140)); };
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let x; while ((x = w.nextNode())) { const e = x.parentElement; if (!e || e.closest("script,style,svg")) continue; if (e.tagName === "OPTION") { if (visto(e.parentElement)) nota(e, x.nodeValue); continue; } if (visto(e)) nota(e, x.nodeValue); }
  document.querySelectorAll("[placeholder],[title],[aria-label]").forEach((e) => { if (e.closest("svg") || !visto(e)) return; ["placeholder", "title", "aria-label"].forEach((a) => { if (e.getAttribute(a)) nota(e, e.getAttribute(a)); }); });
  return out;
}, [RE, dove]);

const SCHEDA = () => {
  /* le intestazioni sono quelle che l'app salva sempre, anche in inglese */
  const H = "| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n";
  const sez = { info: "Event: Test show", convocazioni: H + "| 09:00 | Load in | Crew | Door | |\n| 10:00 | Set up | Band | Stage | carry the ladders |", logistica: "Parking: Main Square", pasti: "Dinner: 19:00", note: "Test note" };
  const db = {}; for (const k of ["info", "convocazioni", "organico", "logistica", "pasti", "scaletta", "mixerini", "note", "post_concerto"]) db[k] = { sezione: k, nome: k, versione: 1, testo: sez[k] || "" };
  window.__cloud = Object.assign({}, window.__cloud, { currentId: () => "11111111-1111-1111-1111-111111111111", user: () => ({ id: "u1", email: "x@example.invalid" }),
    scheda: { rpc: (fn, a, cb) => setTimeout(() => cb(fn === "scheda_leggi" ? { ok: true, progetto: "Test show", revisione: 1, sezioni: JSON.parse(JSON.stringify(a.p_sezione ? [db[a.p_sezione]] : Object.values(db))) } : null, fn === "scheda_leggi" ? null : "rete"), 30) } });
  for (const id of ["bScheda", "mScheda"]) { const e = document.getElementById(id); if (e) e.hidden = false; }
};

/* «Cosa manca?»: un palco che fa parlare i motori (corrente, luci, DMX, uscite di potenza, pedane alte, orientamento, canali).
   I nomi sono sigle: quelli automatici sono nella lingua del documento e non sono dell'interfaccia. */
const PALCO_AVVISI = () => {
  state.items = []; state.inputs = []; state.outputs = []; state.stage.w = 1200; state.stage.d = 800; state.stage.blocks = [{ x: 0, y: 0, w: 1200, d: 800 }]; recalcStageBBox();
  const metti = (t, x, y, k) => { if (!TYPES[t]) return null; const it = addItem(t, { x, y }, true); if (it) { it.x = x; it.y = y; it.label = "X" + state.items.length; Object.assign(it, k || {}); } return it; };
  metti("cantante", 600, 500); metti("chitarra", 450, 450); metti("batteria", 600, 200); metti("wedge", 450, 580, { rot: 180 }); metti("cassa", 100, 700); metti("console", 1100, 700); metti("stagebox", 100, 100, { sbId: 1 }); metti("stagebox", 1100, 100, { sbId: 1 });
  metti("pedana", 900, 250, { h: 220 }); metti("movinghead", 300, 100); metti("parluci", 350, 100); metti("distro16", 1100, 100); for (let n = 0; n < 8; n++) metti("movinghead", 150 + n * 100, 60); metti("direttore", 600, 650, { rot: 180 }); metti("mic", 1500, 300);
  const f = state.items.find((i) => i.type === "parluci"); if (f) mountSet(f, { mode: "hung" });
  try { dmxAccendi(true); } catch (e) {}
  /* un errore vero, per il rosso del verdetto: un indirizzo che esce dall'universo */
  if (f) dmxImposta(f, { ch: 16, u: 1, a: 510, fix: true });
  save(); render(); if (!auditActive) toggleAuditView(); render();
};

const b = await chromium.launch();
const trovati = [];
for (const [tag, vista] of [["tel", [390, 844, true]], ["pc", [1440, 900, false]]]) {
  const { ctx, p } = await pagina(b, vista);
  await p.goto("https://stageplot.it/app/?lang=en", { waitUntil: "load" }); await p.waitForTimeout(2500);
  const passo = async (dove, fn) => {
    try {
      await p.evaluate(() => { document.querySelectorAll(".modal").forEach((m) => (m.hidden = true)); ["altWin", "impNewModal"].forEach((i) => { const e = document.getElementById(i); if (e) e.remove(); }); if (window.schedaChiudi) try { window.schedaChiudi(); } catch (e) {} if (window.clShow) try { clShow(false); } catch (e) {} try { clearSelection(); } catch (e) {} document.body.classList.remove("props-expanded"); if (window.toggleMobileMenu) toggleMobileMenu(false); render(); });
      if (fn) await fn(); await p.waitForTimeout(450);
      trovati.push(...await raccogli(p, tag + " " + dove));
    } catch (e) { console.log("  !", tag, dove, "non aperto:", String(e.message).split("\n").slice(0, process.env.INGLESE_ELENCO ? 14 : 1).join(" ¦ ")); ko++; }
  };
  const js = (f, a) => p.evaluate(f, a);
  /* ?produzione=vecchia (ritorno indietro): le finestre dei fogli di prima restano in inglese */
  await p.goto("https://stageplot.it/app/?lang=en&produzione=vecchia", { waitUntil: "load" }); await p.waitForTimeout(2500);
  await p.evaluate(() => document.querySelectorAll(".modal").forEach((m) => (m.hidden = true)));
  for (const tipo of ["teatro", "service", "musicisti", "me"]) {
    await passo("foglio (vecchia) " + tipo, async () => { await js(SCHEDA); await js(() => schedaApri()); await p.waitForTimeout(400); await p.click('[data-sc="fg-apri"][data-s="' + tipo + '"]'); await p.waitForTimeout(250); await js(() => document.querySelectorAll("#schedaOv details").forEach((d) => (d.open = true))); });
    if (tipo === "teatro") ok(await js(() => /Note: carry the ladders/.test(document.getElementById("schedaOv").textContent)), tag + ": la nota nelle voci del foglio (vecchia) si legge «Note:»");
    await js(() => { const x = document.querySelector('#schedaOv [data-sc="fg-chiudi"]'); if (x) x.click(); if (window.schedaChiudi) schedaChiudi(); });   /* in «Produzione» l'anteprima resta aperta: si torna indietro prima di chiudere */
  }
  await p.goto("https://stageplot.it/app/?lang=en", { waitUntil: "load" }); await p.waitForTimeout(2500);
  await passo("nuovo palco", () => js(() => { document.getElementById("stageSize").hidden = false; }));
  await passo("palco vuoto", () => js(() => { state.items = []; render(); if (window.primoPassoAggiorna) primoPassoAggiorna(); }));
  await passo("coro: quante voci", () => js(() => chiediOrganico("coro", () => {})));
  await passo("band: chi sale", () => js(() => chiediOrganico("band", () => {})));
  await passo("importa organico", () => js(() => { orgImportApri(); const t = document.querySelector("#orgImpTesto"); t.value = "4 vl1\n2 fl\n3 xyz\n1 soprano"; t.dispatchEvent(new Event("input", { bubbles: true })); }));
  await js(() => { state.stage.w = 1600; state.stage.d = 1100; state.stage.blocks = [{ x: 0, y: 0, w: 1600, d: 1100 }]; recalcStageBBox(); state.items = [];
    ["cantante", "batteria", "basso", "chitarra", "tastiera", "piano", "violino", "violoncello", "contrabbasso", "flauto", "tromba", "corista", "direttore", "wedge", "mic", "di", "stagebox", "riser", "pedana", "leggio", "sedia", "podio", "cassa", "sub", "console", "arpa", "timpani", "percussioni", "sax", "truss", "faro"].forEach((t, i) => { if (!TYPES[t]) return; const it = addItem(t, { x: 150 + (i % 8) * 180, y: 150 + Math.floor(i / 8) * 220 }, true); if (it) { it.x = 150 + (i % 8) * 180; it.y = 150 + Math.floor(i / 8) * 220; } });
    fit(); render(); });
  await passo("palco pieno");
  await passo("catalogo", async () => { if (tag === "tel") await p.click("#mDock button:first-child"); });
  if (tag === "tel") await js(() => { const x = document.querySelector(".cat-sheet-close"); if (x) x.click(); });
  await passo("ricerca catalogo", () => js(() => { const s = document.getElementById("catSearch"); if (tag === undefined) return; if (s) { s.value = "a"; s.dispatchEvent(new Event("input", { bubbles: true })); } }).catch(() => {}));
  await js(() => { const s = document.getElementById("catSearch"); if (s) { s.value = ""; s.dispatchEvent(new Event("input", { bubbles: true })); } const x = document.querySelector(".cat-sheet-close"); if (x) x.click(); });
  const tipi = await js(() => [...new Set(state.items.map((i) => i.type))]);
  for (const t of tipi) await passo("scheda " + t, () => js((t) => { const it = state.items.find((i) => i.type === t); selectOne(it.id); render(); document.body.classList.add("props-expanded"); renderProps();
    document.querySelectorAll("#props details").forEach((d) => (d.open = true)); const adv = [...document.querySelectorAll("#props button")].find((x) => /echnical options|pzioni/.test(x.textContent) && x.getClientRects().length); if (adv) adv.click(); }, t));
  await passo("più elementi", () => js(() => { if (window.selectMany) selectMany(state.items.slice(0, 5).map((i) => i.id)); else { selectOne(state.items[0].id); state.items.slice(1, 5).forEach((i) => toggleSelect(i.id)); } render(); document.body.classList.add("props-expanded"); renderProps(); }));
  if (tag === "tel") {
    await passo("menu", () => js(() => toggleMobileMenu(true)));
    await passo("elementi", () => p.click("#mDock button:nth-child(2)"));
    await js(() => { const x = [...document.querySelectorAll("button")].find((e) => e.textContent.trim() === "Done" && e.getClientRects().length); if (x) x.click(); });
  }
  await passo("esporta", () => js(() => window.openPdfExportModal()));
  await passo("esporta opzioni", async () => { await js(() => window.openPdfExportModal()); await p.waitForTimeout(500); await js(() => { const o = [...document.querySelectorAll("#pdfModal button")].find((x) => /^Options/.test(x.textContent.trim()) && x.getClientRects().length); if (o) o.click(); document.querySelectorAll("#pdfModal details").forEach((d) => (d.open = true)); const t = document.getElementById("pdfTitolo"); t.value = "Test"; t.dispatchEvent(new Event("input", { bubbles: true })); }); });
  await passo("condividi", () => js(() => { const x = document.querySelector('[data-act="share"]') || document.getElementById("bShare"); if (x) x.click(); }));
  await passo("piano di produzione", async () => { await js(SCHEDA); await js(() => schedaApri()); });
  /* la finestra «Esporta» della Produzione (di serie dal 29/12): le sei scelte, con le parti aperte; una nota in più in tabella, le voci dal palco */
  for (const tipo of ["teatro", "service", "musicisti", "fonico", "a3", "me"]) {
    await passo("esporta " + tipo, async () => { await js(SCHEDA); await js(() => schedaApri()); await p.waitForTimeout(400); await p.click(tag === "tel" ? "#schedaOv .esp-testa-b" : "#bExportHdr"); await p.waitForTimeout(250);
      await p.click('#espOv [data-esp="preset"][data-k="' + tipo + '"]'); await p.waitForTimeout(250);
      for (const k of await js(() => [...document.querySelectorAll('#espOv [data-esp="apri"]')].map((e) => e.getAttribute("data-k")))) await p.click('#espOv [data-esp="apri"][data-k="' + k + '"]');
      await p.waitForTimeout(250); });
    if (tipo === "teatro") ok(await js(() => /Note: carry the ladders/.test(document.getElementById("espOv").textContent)), tag + ": la nota nelle voci del foglio si legge «Note:»");
    await js(() => { esportaChiudi(); if (window.schedaChiudi) schedaChiudi(); });
  }
  await passo("channel list", () => js(() => { if (window.clShow) clShow(true); }));
  await passo("testata e menu computer", () => js(() => { const x = document.getElementById("bMore") || document.getElementById("moreBtn"); if (x) x.click(); }));
  /* la finestra «Organico troppo grande»: titolo e bottoni (sul Simulatore erano rimasti in italiano) */
  await passo("avviso organico", () => js(() => { loadDoc({ titolo: "Test", stage: { w: 1000, d: 600, blocks: [{ x: 0, y: 0, w: 1000, d: 600 }] }, inputs: [], outputs: [], items: [] }); render();
    orgImportApplica(orgImportParse("16-14-12-10-8; cr4-tr2-trb3-tu1; fl2-o2-cl2-fg2; arpa; timpani").varianti[0].counts, { clear: true, fit: true }); }));
  ok(await js(() => !document.getElementById("orchWarnModal").hidden && /Lineup too large/.test(document.getElementById("orchWarnModal").textContent)), tag + ": la finestra dell'organico è aperta, in inglese");
  await js(() => { document.getElementById("orchWarnReview").click(); document.querySelectorAll(".modal").forEach((m) => (m.hidden = true)); });
  await passo("cosa manca", async () => { await js(PALCO_AVVISI); await p.waitForTimeout(500); await js(() => { const x = document.getElementById("auditAltre"); if (x) x.click(); }); });
  const cm = await js(() => ({ voci: cosaManca().voci.length, visto: (document.getElementById("auditScore") || {}).textContent || "", colori: [...document.querySelectorAll("#auditScore .cm-verdetto span")].map((e) => e.style.color + "|" + e.textContent) }));
  ok(cm.voci >= 5 && /to fix/.test(cm.visto) && /to check/.test(cm.visto) && cm.colori.length === 2, tag + ": «Cosa manca?» aperto, " + cm.voci + " voci — " + cm.visto);
  ok(cm.colori.every((c) => /to fix/.test(c) === /danger/.test(c)), tag + ": rosso solo ciò che è da sistemare — " + cm.colori.join(" · "));
  if (process.env.INGLESE_FOTO) await p.screenshot({ path: process.env.INGLESE_FOTO + "/cosa-manca-en-" + tag + ".png" });
  await js(() => { if (auditActive) toggleAuditView(); });
  /* 26/12 (L6): i testi scritti dal codice (pannello, barra dei livelli, modelli, organici, funzioni) */
  await passo("pannello e livelli", () => js(() => { loadDoc({ titolo: "Test", stage: { w: 1200, d: 800, blocks: [{ x: 0, y: 0, w: 1200, d: 800 }] }, inputs: [], outputs: [], items: [] }); render(); addItem("vln1x2", { x: 400, y: 400 }); addItem("testo", { x: 700, y: 400 }); document.body.classList.add("props-expanded"); renderProps(); }));
  const l6 = await js(() => ({ titoli: [...document.querySelectorAll("#layerRows [title]")].map((e) => e.title).join(" / "), colore: (document.querySelector("#pTxtSwatches button") || {}).title || "" }));
  ok(/Work on: /.test(l6.titoli) && !/Lavora su|Blocca le|Apri la/.test(l6.titoli), tag + ": la barra dei livelli parla inglese");
  ok(l6.colore === "Black", tag + ": i colori del testo sono in inglese (" + l6.colore + ")");
  /* i NOMI SCRITTI DALL'UTENTE non si traducono, anche quando sono parole del dizionario (etichette, titolo, brani, note, modello suo) */
  const SUOI = ["Giallo scuro", "Ombrello", "Della venue", "Batteria", "Coro", "Archi", "Nuovo", "Viola", "Rampa terminale", "Generatori"];
  const UI_DI_QUELLE = ["Dark yellow", "Umbrella", "Provided by the venue", "End ramp", "Generators"];   /* l'app non le scrive altrove in questi pannelli */
  const NEUTRI = SUOI.map((_, i) => "Zq" + i);
  const scena = (S) => js((S) => { const q = (i) => S[i % S.length]; loadDoc({ titolo: q(6), stage: { w: 1200, d: 800, blocks: [{ x: 0, y: 0, w: 1200, d: 800 }] }, inputs: [], outputs: [], items: [],
      scaletta: [{ tipo: "brano", titolo: q(0), durata: "3:00", note: q(1) }, { tipo: "brano", titolo: q(9), durata: "3:00", note: q(2) }], customModels: [{ id: "m1", nome: q(8), w: 100, d: 100, shapes: [] }] });
    ["cantante", "gtstand", "batteria", "wedge", "vln1x2", "stagebox"].forEach((k, i) => { const it = addItem(k, { x: 200 + i * 150, y: 400 }, true); if (it) { it.label = q(i); it.note = q(i + 1); } }); save(); render(); }, S);
  const conta = (parole) => js((W) => { const t = [...document.querySelectorAll("body *")].filter((e) => !e.closest("#catalog,svg,script,style")).map((e) => [...e.childNodes].filter((c) => c.nodeType === 3).map((c) => c.nodeValue).join("") + " " + (e.getAttribute("title") || "") + " " + (e.getAttribute("aria-label") || "")).join("\n"); return W.map((w) => t.split(w).length - 1); }, parole);
  const giro = async (S) => { const n = [];
    const guarda = async (dove, fn) => { await passo("nomi · " + dove, async () => { await scena(S); if (fn) await fn(); }); n.push([dove, await conta(UI_DI_QUELLE), await conta(S)]); };
    await guarda("elementi", () => js(() => { if (window.renderMobileList) renderMobileList(); }));
    await guarda("pannello", () => js(() => { selectOne(state.items[0].id); render(); renderProps(); document.body.classList.add("props-expanded"); }));
    await guarda("channel list", () => js(() => { clShow(true); }));
    await guarda("scheda", async () => { await js(SCHEDA); await js(() => schedaApri()); });
    return n; };
  const neutro = await giro(NEUTRI), suoi = await giro(SUOI);
  const sporchi = [];
  suoi.forEach(([dove, ing], i) => ing.forEach((c, j) => { if (c !== neutro[i][1][j]) sporchi.push(dove + ": «" + UI_DI_QUELLE[j] + "» " + neutro[i][1][j] + " → " + c); }));
  ok(suoi.length === 4 && sporchi.length === 0, tag + ": i nomi scritti dall'utente restano com'erano — " + sporchi.slice(0, 6).join(" · "));
  ok(suoi.some(([, , c]) => c[0] > 0 && c[1] > 0), tag + ": i nomi dell'utente si vedono davvero nei pannelli guardati");
  await passo("catalogo viola", () => js(() => { const s = document.getElementById("catSearch"); s.value = "viola"; s.dispatchEvent(new Event("input", { bubbles: true })); }));
  ok(await js(() => { const t = document.getElementById("catResults").textContent; return /Viola/.test(t) && !/Purple/.test(t); }), tag + ": lo strumento «Viola» non diventa il colore");
  await js(() => { const s = document.getElementById("catSearch"); s.value = ""; s.dispatchEvent(new Event("input", { bubbles: true })); });
  await passo("organico pronto", () => js(() => { document.getElementById("orchModal").hidden = false; }));
  ok(await js(() => /Violins I/.test(document.getElementById("orchGrid").textContent) && /String quartet/.test(document.getElementById("orchPreset").textContent)), tag + ": griglia e organici pronti in inglese");
  ok(!p.__err.filter((e) => !/Failed to load|net::|ERR_/.test(e)).length, tag + ": nessun errore JS " + JSON.stringify(p.__err.slice(0, 3)));
  await ctx.close();
}
/* LA RIGA «English» / «Italiano» (L6): browser non italiano → un tocco, il lavoro resta, la scelta si ricorda; browser italiano → niente */
for (const [tag, vista] of [["tel", [390, 844, true]], ["pc", [1440, 900, false]]]) {
  for (const browser of ["en-US", "it-IT"]) {
    const { ctx, p } = await pagina(b, vista);
    await ctx.addInitScript((l) => { Object.defineProperty(navigator, "languages", { get: () => [l] }); }, browser);
    await p.goto("https://stageplot.it/app/", { waitUntil: "load" }); await p.waitForTimeout(2500);
    const stato = () => p.evaluate(() => ({ lang: document.documentElement.lang, riga: ((e) => e.hidden ? "" : e.textContent)(document.getElementById("ssLingua")), alta: document.getElementById("ssLingua").getBoundingClientRect().height, scelta: localStorage.getItem("sp_lang"), lavoro: JSON.stringify(state.items) }));
    const prima = await stato();
    if (browser === "it-IT") { ok(prima.riga === "" && prima.alta === 0, tag + " browser italiano: nessuna riga nella finestra delle misure"); await ctx.close(); continue; }
    ok(prima.lang === "it" && prima.riga === "English" && prima.alta >= 44, tag + ": browser inglese, app italiana con la riga «English» (44 px) — mai un cambio da sola");
    await p.click("#ssLingua"); await p.waitForTimeout(900);
    const dopo = await stato();
    ok(dopo.lang === "en" && dopo.riga === "Italiano" && dopo.scelta === "en", tag + ": un tocco, app in inglese e scelta ricordata — " + JSON.stringify([dopo.lang, dopo.riga, dopo.scelta]));
    await p.reload({ waitUntil: "load" }); await p.waitForTimeout(2500);
    ok((await stato()).lang === "en", tag + ": alla riapertura resta in inglese");
    await p.evaluate(() => { document.querySelectorAll(".modal").forEach((m) => (m.hidden = true)); addItem("batteria", { x: 500, y: 200 }); save(); render(); });
    const conLavoro = await stato();
    await p.evaluate((mob) => { if (mob) { clearSelection(); render(); document.querySelector('#mActions [data-act="appLang"]').click(); } else document.getElementById("fileLingua").click(); }, vista[2]);
    await p.waitForTimeout(900);
    const fine = await stato();
    ok(fine.lang === "it" && fine.scelta === null && fine.lavoro === conLavoro.lavoro, tag + ": da " + (vista[2] ? "Menu" : "File") + " si torna in italiano senza perdere il lavoro");
    await ctx.close();
  }
}
await b.close();
const unici = [...new Map(trovati.map((r) => [r.split(" | ")[2], r])).values()];
if (process.env.INGLESE_ELENCO) console.log(unici.join("\n"));
ok(unici.length === 0, "nessun testo italiano a vista con l'app in inglese (trovati " + unici.length + ")" + (unici.length ? ": " + unici.slice(0, 8).map((r) => r.split(" | ").slice(0, 3).join(" · ")).join(" // ") : ""));
console.log("\ninglese: " + (n - ko) + "/" + n); process.exit(ko ? 1 : 0);
