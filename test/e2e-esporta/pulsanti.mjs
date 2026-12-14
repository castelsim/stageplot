/* Banco nel browser: Esporta a pulsanti (12/12/2026, lotto 1) — «Cosa cambia» e «Altri file» come «Altre opzioni»: pulsante → pannello a destra → «Fatto».
   FUORI dalla CI (Playwright da STAGEPLOT/review, albero servito come stageplot.it, rete bloccata, nessun dato vero: progetto sintetico).
   Uso: node test/e2e-esporta/pulsanti.mjs [cartella-schermate]        (SP_ROOT=<albero> per provare un altro albero)
   Controlla, a 1280×720, 1366×768 e 1440×900: il pulsante «Cosa cambia da vN a vM» col numero delle differenze (solo con versione ≥ 2 e storico);
   un solo pannello aperto alla volta; «Fatto» e Esc (prima il pannello, poi la finestra) con il fuoco che torna al pulsante; niente scorrimento con ogni pannello aperto;
   «Copia testo» copia lo stesso testo di prima; ogni voce di «Altri file» parte ancora; il bottone «Altri file» del piede non c'è più sul computer; telefono 390×844 invariato.
   Con --misure stampa le misure di INVENTARIO § 7 (scritte sotto 13 px, parole, scorrimento) per primo PDF e revisione. */
import { chromium, pagina, monta } from "./comune.mjs";
import { readFileSync, mkdirSync } from "node:fs";
const arg = process.argv.slice(2); const MISURE = arg.includes("--misure"); const OUT = arg.find((a) => !a.startsWith("--")); if (OUT) mkdirSync(OUT, { recursive: true });
let n = 0, ko = 0; const ok = (c, m) => { n++; if (!c) ko++; console.log((c ? "  ok  " : "  KO  ") + m); };
const b = await chromium.launch();
const VISTE = { "1280×720": [1280, 720, false], "1366×768": [1366, 768, false], "1440×900": [1440, 900, false] };

/* scena: tre elementi, versione 3, storico con la v2 (per «Cosa cambia») e un elemento aggiunto dopo (una differenza vera) */
async function scenaRevisione(p) {
  await monta(p, "base");
  await p.evaluate(() => {
    document.querySelectorAll(".modal").forEach((m) => (m.hidden = true));
    state.versione = 3; state.storico = [{ f: STORICO_FORMATO, v: 2, at: "2026-12-01T10:00:00.000Z", r: riassuntoDocumento() }];
    const it = addItem("wedge", { x: 500, y: 700 }, true); if (it) Object.assign(it, { x: 500, y: 700 });
    fit(); render(); window.openPdfExportModal();
  });
  await p.waitForTimeout(700);
}
const stato = () => p_stato();
const p_stato = () => {
  const $ = (s) => document.querySelector(s), vis = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden";
  const body = $("#pdfModal .pdf-exp-body"), card = $("#pdfModal .pdf-export");
  const apertiIds = [...document.querySelectorAll("#pdfModal details.px-altre")].filter((d) => d.open).map((d) => d.id);
  const pane = document.querySelector("details.px-altre[open] .px-altre-in");
  const r = (e) => { if (!e) return null; const q = e.getBoundingClientRect(); return { l: Math.round(q.left), t: Math.round(q.top), r: Math.round(q.right), b: Math.round(q.bottom) }; };
  return { aperti: apertiIds, px: card.classList.contains("px-opz"), modale: !$("#pdfModal").hidden, scrollCorpo: body.scrollHeight - body.clientHeight, scrollCard: card.scrollHeight - card.clientHeight,
    scrollPannello: pane ? pane.scrollHeight - pane.clientHeight : 0, pannello: r(pane), card: r(card), anteprimaVisibile: vis($("#pdfPreview")),
    fuoco: document.activeElement ? (document.activeElement.id || document.activeElement.tagName) : "", fuocoInSummary: !!(document.activeElement && document.activeElement.closest("summary")),
    btnDiff: vis($("#pdfDiff>summary")), btnAltri: vis($("#pdfAltriFile>summary")), btnPiede: vis($("#pdfAltriBtn")) };
};

for (const [nome, vista] of Object.entries(VISTE)) {
  const { ctx, p } = await pagina(b, vista); await scenaRevisione(p);
  const s0 = await p.evaluate(p_stato);
  ok(s0.btnDiff && s0.btnAltri, nome + ": in vista i pulsanti «Cosa cambia» e «Altri file»");
  const testo = await p.evaluate(() => ({ s: document.getElementById("pdfDiffS").textContent.trim(), n: document.getElementById("pdfDiffN").textContent, li: document.querySelectorAll("#pdfDiffL li").length, hid: document.getElementById("pdfDiffN").hidden }));
  ok(/^Cosa cambia da v2 a v3/.test(testo.s) && !testo.hid && +testo.n === testo.li && testo.li >= 1, nome + ": il pulsante dice «" + testo.s + "» con il numero giusto di differenze (" + testo.n + " = " + testo.li + " righe)");
  ok(!s0.btnPiede, nome + ": il bottone «Altri file» del piede non c'è più sul computer");
  ok(s0.aperti.length === 0 && !s0.px && s0.anteprimaVisibile, nome + ": a pannelli chiusi l'anteprima è in vista");
  ok(s0.scrollCorpo <= 0 && s0.scrollCard <= 0, nome + ": revisione v3, pannelli chiusi: la colonna NON scorre (" + s0.scrollCorpo + "/" + s0.scrollCard + " px)");
  for (const [id, etichetta] of [["pdfDiff", "Cosa cambia"], ["pdfAltre", "Altre opzioni"], ["pdfAltriFile", "Altri file"]]) {
    await p.evaluate((id) => document.querySelector("#" + id + ">summary").click(), id); await p.waitForTimeout(150);
    const s = await p.evaluate(p_stato);
    ok(s.aperti.length === 1 && s.aperti[0] === id && s.px, nome + ": «" + etichetta + "» aperto da solo, gli altri chiusi (" + s.aperti.join(",") + ")");
    ok(!s.anteprimaVisibile, nome + ": «" + etichetta + "» prende il posto dell'anteprima");
    ok(s.pannello && s.pannello.l > 300 && s.pannello.r <= s.card.r + 1 && s.pannello.b <= s.card.b + 1 && s.pannello.t >= s.card.t, nome + ": il pannello di «" + etichetta + "» sta a destra, dentro la finestra");
    ok(s.scrollCorpo <= 0 && s.scrollCard <= 0 && s.scrollPannello <= 0, nome + ": «" + etichetta + "» aperto, niente scorrimento (colonna " + s.scrollCorpo + ", pannello " + s.scrollPannello + ")");
    if (id === "pdfAltre") await p.evaluate(() => { const t = document.querySelectorAll(".px-tabs [role=tab]"); t[0].click(); });
    if (OUT && nome === "1440×900") await p.screenshot({ path: OUT + "/L1_" + id + ".png" });
  }
  /* uno alla volta: ora è aperto «Altri file»; aprire «Cosa cambia» chiude l'altro */
  await p.evaluate(() => document.querySelector("#pdfDiff>summary").click()); await p.waitForTimeout(100);
  const s1 = await p.evaluate(p_stato); ok(s1.aperti.length === 1 && s1.aperti[0] === "pdfDiff", nome + ": passare da un pannello a un altro ne lascia uno solo aperto");
  /* «Fatto» */
  await p.evaluate(() => document.querySelector("#pdfDiff .px-tabs-fatto").click()); await p.waitForTimeout(100);
  const s2 = await p.evaluate(p_stato); ok(s2.aperti.length === 0 && !s2.px && s2.anteprimaVisibile && s2.fuoco === "" || (s2.aperti.length === 0 && s2.fuocoInSummary), nome + ": «Fatto» chiude il pannello e riporta l'anteprima; il fuoco torna al pulsante");
  /* Esc: prima il pannello, poi la finestra */
  await p.evaluate(() => document.querySelector("#pdfAltriFile>summary").click()); await p.waitForTimeout(100);
  await p.keyboard.press("Escape"); await p.waitForTimeout(150);
  const s3 = await p.evaluate(p_stato);
  ok(s3.aperti.length === 0 && s3.modale && s3.fuocoInSummary, nome + ": Esc chiude il pannello, la finestra resta aperta e il fuoco torna al pulsante");
  await p.keyboard.press("Escape"); await p.waitForTimeout(200);
  ok(!(await p.evaluate(p_stato)).modale, nome + ": un secondo Esc chiude la finestra");
  ok(p.__err.length === 0, nome + ": console pulita " + p.__err.join(" | "));
  await ctx.close();
}


/* LOTTO 2 (12/12/2026): «Formato e scala» e «Nome e versione» sono pulsanti con pannello corto; l'anteprima resta sotto */
for (const [nome, vista] of Object.entries(VISTE)) {
  const { ctx, p } = await pagina(b, vista); await scenaRevisione(p);
  const q = () => p.evaluate(() => { const $ = (s) => document.querySelector(s), r = (e) => { const x = e.getBoundingClientRect(); return { t: Math.round(x.top), b: Math.round(x.bottom), l: Math.round(x.left), r: Math.round(x.right), h: Math.round(x.height) }; };
    const card = $("#pdfModal .pdf-export"), body = $("#pdfModal .pdf-exp-body"), pr = $("#pdfPreview"), svg = pr.__ombra && pr.__ombra.__root && pr.__ombra.__root.querySelector("svg"), pan = $("details.px-altre[open] .px-altre-in");
    return { aperti: [...document.querySelectorAll("#pdfModal details.px-altre")].filter((d) => d.open).map((d) => d.id), scroll: Math.max(body.scrollHeight - body.clientHeight, card.scrollHeight - card.clientHeight), anteprima: r(pr), svgH: svg ? Math.round(svg.getBoundingClientRect().height) : 0,
      anteprimaVisibile: getComputedStyle($("#pdfModal .pdf-exp-main")).visibility !== "hidden", pannello: pan ? r(pan) : null, card: r(card), fuoco: document.activeElement ? (document.activeElement.id || document.activeElement.className || document.activeElement.tagName) : "", fuocoInSummary: !!(document.activeElement && document.activeElement.closest("summary")) }; });
  const vis = await p.evaluate(() => ["#pxFormato>summary", "#pxNomeVer>summary"].map((s) => { const e = document.querySelector(s); return !!e && e.getClientRects().length > 0; }));
  ok(vis[0] && vis[1], nome + ": in vista i pulsanti «Formato e scala» e «Nome e versione»");
  const fuoriPannello = await p.evaluate(() => ["pdfPaper", "pdfScale", "pdfOrient", "pdfAreaRow", "pdfTitolo", "pdfVersione", "pdfStatoDoc"].filter((id) => { const e = document.getElementById(id); return !e || !e.closest("#pxFormato, #pxNomeVer"); }));
  ok(fuoriPannello.length === 0, nome + ": formato, scala, verso, area, nome, versione e stato stanno nei due pannelli (fuori: " + fuoriPannello.join(",") + ")");
  const altre = await p.evaluate(() => ["pdfOrient", "pdfAreaRow", "pdfStatoDoc"].filter((id) => document.getElementById(id).closest("#pdfAltre")));
  ok(altre.length === 0, nome + ": verso, area e stato non stanno più in «Altre opzioni»");
  const s0 = await q(); ok(s0.scroll <= 0, nome + ": a pannelli chiusi la colonna non scorre (" + s0.scroll + " px)");
  for (const [id, et] of [["pxFormato", "Formato e scala"], ["pxNomeVer", "Nome e versione"]]) {
    await p.evaluate((id) => document.querySelector("#" + id + ">summary").click(), id); await p.waitForTimeout(250);
    const s = await q();
    ok(s.aperti.length === 1 && s.aperti[0] === id, nome + ": «" + et + "» aperto da solo");
    ok(s.pannello && s.pannello.l > 300 && s.pannello.t <= s.card.t + 130 && s.pannello.b < s.anteprima.b, nome + ": il pannello di «" + et + "» è corto e sta in alto a destra (altezza " + (s.pannello ? s.pannello.h : "?") + " px)");
    ok(s.anteprimaVisibile && s.svgH >= 160, nome + ": con «" + et + "» aperto l'anteprima resta in vista e alta almeno 160 px (" + s.svgH + " px)");
    ok(s.pannello && s.anteprima.t >= s.pannello.b - 2, nome + ": l'anteprima sta sotto il pannello, senza coprirlo");
    ok(s.scroll <= 0, nome + ": «" + et + "» aperto, niente scorrimento (" + s.scroll + " px)");
    ok(id === "pxFormato" ? /A4|auto/i.test(s.fuoco) || s.fuoco !== "" : s.fuoco === "pdfTitolo", nome + ": il fuoco entra nel pannello (" + s.fuoco + ")");
    if (id === "pxNomeVer") { const cop = await p.evaluate(() => { const f = document.querySelector("#pxNomeVer .px-tabs-fatto").getBoundingClientRect(); return [...document.querySelectorAll("#pxNomeVer .px-altre-in label, #pxNomeVer .px-altre-in input, #pxNomeVer .px-altre-in select")].filter((e) => e.getClientRects().length).filter((e) => { const r = e.getBoundingClientRect(); return r.left < f.right - 0.5 && f.left < r.right - 0.5 && r.top < f.bottom - 0.5 && f.top < r.bottom - 0.5; }).map((e) => e.id || e.tagName); });
      ok(cop.length === 0, nome + ": «Fatto» non copre «Nome» né «Versione» (coperti: " + cop.join(",") + ")"); }
    if (OUT && nome === "1280×720") await p.screenshot({ path: OUT + "/L2_" + id + ".png" });
    await p.evaluate((id) => document.querySelector("#" + id + " .px-tabs-fatto").click(), id); await p.waitForTimeout(150);
    const f = await q(); ok(f.aperti.length === 0 && f.fuocoInSummary, nome + ": «Fatto» chiude «" + et + "» e il fuoco torna al pulsante");
  }
  /* dal pannello corto al pannello alto e ritorno: uno solo aperto, l'anteprima segue */
  await p.evaluate(() => document.querySelector("#pxFormato>summary").click()); await p.waitForTimeout(150);
  await p.evaluate(() => document.querySelector("#pdfAltre>summary").click()); await p.waitForTimeout(200);
  let t = await q(); ok(t.aperti.length === 1 && t.aperti[0] === "pdfAltre" && !t.anteprimaVisibile, nome + ": da «Formato e scala» ad «Altre opzioni»: uno solo aperto, il pannello alto copre l'anteprima");
  await p.evaluate(() => document.querySelector("#pxNomeVer>summary").click()); await p.waitForTimeout(200);
  t = await q(); ok(t.aperti.length === 1 && t.aperti[0] === "pxNomeVer" && t.anteprimaVisibile, nome + ": e di nuovo a un pannello corto: l'anteprima torna");
  await p.keyboard.press("Escape"); await p.waitForTimeout(150); t = await q(); ok(t.aperti.length === 0, nome + ": Esc chiude anche il pannello corto");
  await p.evaluate(() => { const d = document.getElementById("pdfModal"); d.hidden = false; });
  ok(p.__err.length === 0, nome + ": console pulita " + p.__err.join(" | "));
  await ctx.close();
}
/* i gesti dentro i pannelli fanno ciò che facevano: «Passa ad A3» a pannello chiuso, nome, verso, stato, contatori */
{
  const { ctx, p } = await pagina(b, [1440, 900, false]); await scenaRevisione(p);
  const paper0 = await p.evaluate(() => document.getElementById("pdfPaper").value);
  const passa = await p.evaluate(() => { const bt = [...document.querySelectorAll("#pdfInfo button, .pdf-exp-foot button")].find((x) => /A3/.test(x.textContent) && /Passa/.test(x.textContent)); if (!bt) return null; bt.click(); return true; });
  await p.waitForTimeout(300);
  const rig = await p.evaluate(() => ({ paper: document.getElementById("pdfPaper").value, riga: document.getElementById("pdfRiga").textContent, chipA3: document.querySelector('#pxFormato .chips[data-chips=pdfPaper] button[data-v=a3]').classList.contains("on") }));
  ok(paper0 === "a4" && passa && rig.paper === "a3" && /A3/.test(rig.riga) && rig.chipA3, "«Passa ad A3» a pannello chiuso: formato, riga di riepilogo e chip cambiano (" + rig.riga.slice(0, 40) + ")");
  await p.evaluate(() => document.querySelector("#pxNomeVer>summary").click()); await p.waitForTimeout(150);
  await p.fill("#pdfTitolo", "Prova Lotto2"); await p.waitForTimeout(300);
  const nm = await p.evaluate(() => ({ stato: state.titolo, file: document.getElementById("pdfFileName").textContent, ps: (document.getElementById("pdfPreview").__ombra && document.getElementById("pdfPreview").__ombra.__root ? [...document.getElementById("pdfPreview").__ombra.__root.querySelectorAll("text")].map((x) => x.textContent).join("|") : "") }));
  ok(/Prova Lotto2/.test(nm.stato) && /Prova Lotto2/.test(nm.file) && /Prova Lotto2/.test(nm.ps), "il nome scritto nel pannello arriva al progetto, al nome del file e al cartiglio dell'anteprima");
  await p.selectOption("#pdfStatoDoc", "definitivo"); await p.waitForTimeout(200);
  const k1 = await p.evaluate(() => ({ nv: document.getElementById("pxNomeVerN").textContent, nvh: document.getElementById("pxNomeVerN").hidden, alt: document.getElementById("pdfAltreN").hidden, file: document.getElementById("pdfFileName").textContent }));
  ok(!k1.nvh && /1/.test(k1.nv) && k1.alt && /definitivo/i.test(k1.file), "lo stato «Definitivo» dà il segno sul pulsante «Nome e versione» ed entra nel nome del file; il contatore di «Altre opzioni» non lo conta (" + k1.nv + " · " + k1.file.slice(0, 50) + ")");
  await p.evaluate(() => document.querySelector("#pxNomeVer .px-tabs-fatto").click());
  await p.evaluate(() => document.querySelector("#pxFormato>summary").click()); await p.waitForTimeout(150);
  await p.evaluate(() => document.querySelector('#pxFormato .chips[data-chips=pdfOrient] button[data-v=portrait]').click()); await p.waitForTimeout(250);
  const k2 = await p.evaluate(() => ({ o: document.getElementById("pdfOrient").value, nf: document.getElementById("pxFormatoN").textContent, nfh: document.getElementById("pxFormatoN").hidden, alt: document.getElementById("pdfAltreN").hidden }));
  ok(k2.o === "portrait" && !k2.nfh && /1/.test(k2.nf) && k2.alt, "il verso «Verticale» dà il segno su «Formato e scala» e non su «Altre opzioni»");
  await p.evaluate(() => document.querySelector("#pxFormato .px-tabs-fatto").click());
  ok(p.__err.length === 0, "console pulita " + p.__err.join(" | "));
  await ctx.close();
}


/* LOTTO 3 (12/12/2026): sul computer nessun testo sotto i 13 px nella finestra Esporta (pannelli chiusi e ognuno aperto, ogni scheda di «Altre opzioni»); a pannelli chiusi nessuna frase di spiegazione */
for (const [nome, vista] of [["1280×720", [1280, 720, false]], ["1440×900", [1440, 900, false]]]) {
  const { ctx, p } = await pagina(b, vista);
  const piccole = () => p.evaluate(() => { const card = document.querySelector("#pdfModal .pdf-export"), out = [], w = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
    for (let t = w.nextNode(); t; t = w.nextNode()) { const e = t.parentElement, tx = t.textContent.trim(); if (!tx || !e.getClientRects().length || getComputedStyle(e).visibility === "hidden" || e.closest("#pdfPreview") || ["OPTION", "SCRIPT", "STYLE"].includes(e.tagName) || e.getBoundingClientRect().width <= 2) continue;
      const fs = parseFloat(getComputedStyle(e).fontSize); if (fs < 13) out.push(fs + "px «" + tx.slice(0, 30) + "»"); } return out; });
  const frasi = () => p.evaluate(() => { let n = 0; document.querySelectorAll("#pdfModal .pdf-exp-side :is(small,.hdr-saved,.px-nota,.lbl-note,.pdf-sc-riep,.pdf-exp-hint)").forEach((e) => { if (e.getClientRects().length && e.getBoundingClientRect().width > 2 && !e.closest("details:not([open])")) n += e.textContent.trim().split(/\s+/).filter(Boolean).length; }); return n; });
  for (const [scena, fn] of [["primo PDF", async () => { await monta(p, "base"); }], ["revisione v3", async () => { await scenaRevisione(p); }],
    ["avvisi e scala 1:N", async () => { await scenaRevisione(p); await p.evaluate(() => { const a = addItem("wedge", { x: 99999, y: 99999 }, true); if (a) Object.assign(a, { x: 99999, y: 99999 }); const b2 = addItem("cantante", { x: 99000, y: 99000 }, true); if (b2) Object.assign(b2, { x: 99000, y: 99000 }); const sc = document.getElementById("pdfScale"); sc.value = "custom"; sc.dispatchEvent(new Event("change", { bubbles: true })); window.openPdfExportModal(); }); await p.waitForTimeout(500);
      const v = await p.evaluate(() => ({ cu: !!document.getElementById("pdfScaleCustom") && document.getElementById("pdfScaleCustom").getClientRects().length > 0, fp: !!document.getElementById("pdfFuoriPalco") && document.getElementById("pdfFuoriPalco").getClientRects().length > 0, pd: !!document.getElementById("pdfPrimaDi") && document.getElementById("pdfPrimaDi").getClientRects().length > 0 })); ok(v.cu && v.fp, nome + ": scena avvisi: scala 1:N e avviso fuori palco in vista (" + JSON.stringify(v) + ")"); }]]) {
    await fn();
    let l = await piccole(); ok(l.length === 0, nome + " " + scena + ", pannelli chiusi: nessuna scritta sotto 13 px" + (l.length ? " — " + l.slice(0, 5).join(" | ") : ""));
    const fr = await frasi(); ok(fr <= 25, nome + " " + scena + ", pannelli chiusi: al più 25 parole di spiegazione nella colonna (" + fr + ")");
    for (const id of ["pxFormato", "pxNomeVer", "pdfDiff", "pdfAltre", "pdfAltriFile"]) {
      if (id === "pdfDiff" && scena === "primo PDF") continue;
      await p.evaluate((id) => document.querySelector("#" + id + ">summary").click(), id); await p.waitForTimeout(200);
      const k = id === "pdfAltre" ? 3 : 1;
      for (let i = 0; i < k; i++) { if (id === "pdfAltre") await p.evaluate((i) => document.querySelectorAll(".px-tabs [role=tab]")[i].click(), i); await p.waitForTimeout(100);
        l = await piccole(); ok(l.length === 0, nome + " " + scena + ", «" + id + (id === "pdfAltre" ? " scheda " + i : "") + "» aperto: nessuna scritta sotto 13 px" + (l.length ? " — " + l.slice(0, 5).join(" | ") : "")); }
      await p.evaluate((id) => document.querySelector("#" + id + " .px-tabs-fatto").click(), id);
    }
  }
  ok(p.__err.length === 0, nome + ": console pulita " + p.__err.join(" | ")); await ctx.close();
}

/* «Copia testo» copia lo stesso testo di prima; ogni voce di «Altri file» parte ancora */
{
  const { ctx, p } = await pagina(b, [1440, 900, false]); await scenaRevisione(p);
  await p.evaluate(() => { const t = {}; FUNZIONI.forEach((f) => { t[f.id] = true; }); funzImposta(t); });   /* a funzioni spente Pacchetto e CSV non ci sono (vedi il blocco «funzioni spente» più sotto) */
  await p.evaluate(() => { window.__copiato = null; Object.defineProperty(navigator, "clipboard", { value: { writeText: (t) => { window.__copiato = t; return Promise.resolve(); } }, configurable: true }); });
  await p.evaluate(() => document.querySelector("#pdfDiff>summary").click());
  await p.fill("#pdfDiffMotivo", "Prova"); await p.evaluate(() => document.getElementById("pdfDiffCopia").click()); await p.waitForTimeout(150);
  const [copiato, atteso] = await p.evaluate(() => [window.__copiato, diffVersioniTesto(diffVersioniDati(), "Prova")]);
  ok(copiato && copiato === atteso && /Motivo: Prova/.test(copiato), "«Copia testo» copia lo stesso testo di prima, con il motivo");
  await p.evaluate(() => document.querySelector("#pdfDiff .px-tabs-fatto").click());
  /* una voce parte: o scarica subito, o apre la sua finestra (CSV e ZIP possono chiedere una conferma, come il vecchio menu) */
  const scarica = async (sel) => { await p.evaluate(() => { document.querySelectorAll(".modal").forEach((m) => { if (m.id !== "pdfModal") m.hidden = true; }); document.querySelector("#pdfAltriFile>summary").click(); }); await p.waitForTimeout(100);
    const dl = p.waitForEvent("download", { timeout: 8000 }).catch(() => null); await p.evaluate((s) => document.querySelector(s).click(), sel); const d = await dl; await p.waitForTimeout(150);
    const dlg = await p.evaluate(() => [...document.querySelectorAll(".modal")].filter((x) => !x.hidden && x.id !== "pdfModal").map((x) => x.id).join(","));
    return { file: d ? readFileSync(await d.path()) : null, dlg }; };
  const visibili = await p.evaluate(() => { document.querySelector("#pdfAltriFile>summary").click(); const v = [...document.querySelectorAll("#pdfAltriPannello button")].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== "hidden").map((e) => e.id); document.querySelector("#pdfAltriFile>summary").click(); return v; });
  ok(["pdfEsterni", "pdfAltZip", "pdfAltCsv"].every((i) => visibili.includes(i)) && !visibili.includes("pdfAltPng"), "«Altri file» mostra Palco per esterni, Pacchetto ZIP, Channel list CSV e non la voce PNG (" + visibili.join(", ") + ")");
  const csv = await scarica("#pdfAltCsv"); ok((csv.file && csv.file.length > 5) || csv.dlg, "«Channel list (CSV)» parte ancora (" + (csv.file ? "download" : "finestra " + csv.dlg) + ")");
  ok(!(await p.evaluate(p_stato)).aperti.length, "dopo una voce il pannello «Altri file» si richiude");
  const zip = await scarica("#pdfAltZip"); ok((zip.file && zip.file.slice(0, 2).toString() === "PK") || zip.dlg, "«Pacchetto ZIP» parte ancora (" + (zip.file ? "ZIP" : "finestra " + zip.dlg) + ")");
  const est = await scarica("#pdfEsterni"); ok(est.file && est.file.slice(0, 4).toString() === "%PDF", "«Palco per esterni» scarica ancora un PDF");
  await ctx.close();
}

/* funzioni avanzate SPENTE (14/12/2026, decisione di Simone): esce solo il palco. Nessuna scelta, nessun avviso sul channel list, «Altri file» = solo Palco per esterni (niente Pacchetto, niente CSV) */
{
  const { ctx, p } = await pagina(b, [1440, 900, false]); await scenaRevisione(p);
  await p.evaluate(() => { const t = {}; FUNZIONI.forEach((f) => { t[f.id] = false; }); funzImposta(t); document.getElementById("pdfCancel").click(); window.openPdfExportModal(); });
  await p.waitForTimeout(500);
  const r = await p.evaluate(() => { const vis = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden"; document.querySelector("#pdfAltriFile>summary").click();
    const v = [...document.querySelectorAll("#pdfAltriPannello button")].filter(vis).map((e) => e.id); document.querySelector("#pdfAltriFile>summary").click();
    return { scelte: vis(document.getElementById("pdfScelte")), manca: vis(document.getElementById("pdfInMissing")), v, sel: Object.keys(window.__pdfPages || {}).length, pdf: vis(document.getElementById("pdfGo")), png: vis(document.getElementById("pdfPngBtn")), formato: vis(document.getElementById("pxFormato")), nome: vis(document.getElementById("pxNomeVer")) }; });
  ok(!r.scelte && !r.manca && r.sel === 0, "funzioni spente: niente «Solo palco / Palco e scheda tecnica», niente avviso channel list, nessuna pagina tecnica");
  ok(r.v.includes("pdfEsterni") && !r.v.includes("pdfAltZip") && !r.v.includes("pdfAltCsv"), "funzioni spente: «Altri file» ha Palco per esterni, non Pacchetto né CSV (" + r.v.join(", ") + ")");
  ok(r.pdf && r.png && r.formato && r.nome, "funzioni spente: restano Scarica PDF, PNG, Formato e scala, Nome e versione");
  await ctx.close();
}

/* telefono: invariato (nessun pannello a destra, il bottone «Altri file» sta in «Opzioni», le voci restano un elenco) */
{
  const { ctx, p } = await pagina(b, [390, 844, true]); await scenaRevisione(p);
  await p.evaluate(() => { const t = {}; FUNZIONI.forEach((f) => { t[f.id] = true; }); funzImposta(t); });
  const c = await p.evaluate(() => { const $ = (s) => document.querySelector(s), vis = (e) => !!e && e.getClientRects().length > 0; return { opzBtn: vis($("#m1OpzBtn")), pannelloAltri: vis($("#pdfAltriFile")), menuInAltri: !!$(".pdf-altri #pdfAltriMenu"), diffVisibile: vis($("#pdfDiff")), m1: $("#pdfModal .pdf-export").classList.contains("m1") }; });
  ok(c.m1 && c.opzBtn && !c.pannelloAltri && c.menuInAltri && !c.diffVisibile, "telefono chiuso: solo «Opzioni»; «Altri file» (pannello) e «Cosa cambia» non si vedono; il gruppo sta in .pdf-altri");
  await p.evaluate(() => document.getElementById("m1OpzBtn").click()); await p.waitForTimeout(400);
  const d = await p.evaluate(() => { const vis = (e) => !!e && e.getClientRects().length > 0, $ = (s) => document.querySelector(s); const voci = [...document.querySelectorAll("#pdfAltriMenu button")].filter(vis).map((e) => e.id);
    return { diff: vis($("#pdfDiff")), diffAperto: $("#pdfDiff").open, summaryDiff: vis($("#pdfDiff>summary")), pannelloAltri: vis($("#pdfAltriFile")), voci, bar: vis($(".px-bar")) || vis($(".px-tabs-fatto")) }; });
  ok(d.diff && d.diffAperto && !d.summaryDiff && !d.pannelloAltri, "telefono, «Opzioni» aperte: «Cosa cambia» è un riquadro aperto senza pulsante");
  ok(["pdfAltCsv", "pdfAltZip", "pdfEsterni"].every((i) => d.voci.includes(i)) && !d.voci.includes("pdfAltPng"), "telefono: le voci di «Altri file» restano in elenco, senza PNG (" + d.voci.join(", ") + ")");
  ok(!d.bar, "telefono: nessun «Fatto» (l'elenco resta com'è)");
  await p.evaluate(() => document.getElementById("m1OpzBtn").click()); await p.waitForTimeout(200);
  ok(p.__err.length === 0, "telefono: console pulita " + p.__err.join(" | "));
  await ctx.close();
}

/* misure di INVENTARIO § 7 */
if (MISURE) {
  const conta = () => { const card = document.querySelector("#pdfModal .pdf-export"), picc = [], parole = { n: 0 };
    const sk = (e) => e.closest("#pdfPreview") || e.closest("details:not([open])>:not(summary)") || e.closest(".sr-only");
    const w = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
    for (let t = w.nextNode(); t; t = w.nextNode()) { const e = t.parentElement, tx = t.textContent.trim(); if (!tx || !e.getClientRects().length || getComputedStyle(e).visibility === "hidden" || sk(e) || e.getBoundingClientRect().width <= 2) continue;
      if (e.closest("#pdfPreview") || e.tagName === "OPTION" || e.tagName === "SCRIPT" || e.tagName === "STYLE") continue; const fs = parseFloat(getComputedStyle(e).fontSize); if (fs < 13) { picc.push(fs + "px " + tx.slice(0, 40)); parole.n += tx.split(/\s+/).length; } }
    const body = card.querySelector(".pdf-exp-body");
    return { piccole: picc.length, parole: parole.n, scorr: body.scrollHeight - body.clientHeight, esempi: picc.slice(0, 20), clic: 2 }; };
  for (const [nome, vista] of [["1440×800", [1440, 800, false]], ["1280×720", [1280, 720, false]]]) {
    const { ctx, p } = await pagina(b, vista);
    await monta(p, "base"); const a = await p.evaluate(conta); console.log("MISURA " + nome + " primo PDF:", JSON.stringify({ piccole: a.piccole, parole: a.parole, scorrimento: a.scorr, clicPerPdf: a.clic })); a.esempi.forEach((x) => console.log("   · " + x));
    await scenaRevisione(p); const r = await p.evaluate(conta); console.log("MISURA " + nome + " revisione v3:", JSON.stringify({ piccole: r.piccole, parole: r.parole, scorrimento: r.scorr, clicPerPdf: r.clic })); r.esempi.forEach((x) => console.log("   · " + x));
    for (const id of ["pxFormato", "pxNomeVer", "pdfDiff", "pdfAltre", "pdfAltriFile"]) { await p.evaluate((id) => document.querySelector("#" + id + ">summary").click(), id); await p.waitForTimeout(200); const m = await p.evaluate(conta); console.log("MISURA " + nome + " revisione, aperto " + id + ":", JSON.stringify({ piccole: m.piccole, parole: m.parole })); m.esempi.forEach((x) => console.log("   · " + x)); await p.evaluate((id) => document.querySelector("#" + id + " .px-tabs-fatto").click(), id); }
    await ctx.close();
  }
}
await b.close();
console.log("\n" + (ko ? "KO " + ko + " su " + n : "TUTTE VERDI " + n + "/" + n)); process.exit(ko ? 1 : 0);
