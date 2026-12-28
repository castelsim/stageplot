/* Banco di prova nel browser: LA TESTATA NELLA VESTE «TAVOLA» (26/12), in Palco e in Produzione, italiano e inglese, chiaro e scuro.
   I comandi senza dicitura sono al centro della barra, i valori con la dicitura sopra stanno tutti sulla stessa riga, niente
   si sovrappone, il nome del progetto si taglia solo se la barra è già compatta, lo stato non tocca il filetto in fondo.
   Uso: node test/e2e-esporta/tavola-testata.mjs   ·   TAVOLA_TUTTE=1 per tutte le larghezze, lingue e temi */
import { chromium, pagina, monta } from "./comune.mjs";
let ko = 0, n = 0; const ok = (c, m) => { n++; if (!c) { ko++; console.log("  ✗", m); } };
const TUTTE = !!process.env.TAVOLA_TUTTE;
/* di serie (CI, sotto i 2 minuti): quattro larghezze, italiano chiaro e inglese scuro; TAVOLA_TUTTE=1 fa tutto il resto */
const LARGHE = TUTTE ? [881, 960, 984, 1009, 1010, 1024, 1210, 1280, 1366, 1440, 1521, 1601, 1700, 1920, 2560] : [881, 1024, 1280, 1440, 1700];
const VESTI = TUTTE ? [["it", false], ["it", true], ["en", false], ["en", true]] : [["it", false], ["en", true]];
const NOMI = ["Concerto", "Capodanno a Conegliano con orchestra", "Gran concerto di Capodanno con orchestra, coro e solisti a Conegliano"];
const SCHEDA = () => {
  /* le intestazioni sono quelle che l'app salva sempre, anche in inglese */
  const H = "| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n";
  const sez = { info: "Event: Test show", convocazioni: H + "| 09:00 | Load in | Crew | Door | |\n| 10:00 | Set up | Band | Stage | carry the ladders |", logistica: "Parking: Main Square", pasti: "Dinner: 19:00", note: "Test note" };
  const db = {}; for (const k of ["info", "convocazioni", "organico", "logistica", "pasti", "scaletta", "mixerini", "note", "post_concerto"]) db[k] = { sezione: k, nome: k, versione: 1, testo: sez[k] || "" };
  window.__cloud = Object.assign({}, window.__cloud, { currentId: () => "11111111-1111-1111-1111-111111111111", user: () => ({ id: "u1", email: "x@example.invalid" }),
    scheda: { rpc: (fn, a, cb) => setTimeout(() => cb(fn === "scheda_leggi" ? { ok: true, progetto: "Test show", revisione: 1, sezioni: JSON.parse(JSON.stringify(a.p_sezione ? [db[a.p_sezione]] : Object.values(db))) } : null, fn === "scheda_leggi" ? null : "rete"), 30) } });
  for (const id of ["bScheda", "mScheda"]) { const e = document.getElementById(id); if (e) e.hidden = false; }
};

const misura = () => {
  const h = document.querySelector("header"), H = h.getBoundingClientRect(), filo = H.bottom - parseFloat(getComputedStyle(h).borderBottomWidth), c = (H.top + filo) / 2;
  const pallino = h.querySelector("#projStatus") && h.querySelector("#projStatus").getBoundingClientRect().width <= 16;
  const vedi = (q) => [...h.querySelectorAll(q)].filter((e) => e.getBoundingClientRect().width > 1 && getComputedStyle(e).visibility !== "hidden");
  const scarto = (e) => { const x = e.getBoundingClientRect(); return (x.top + x.bottom) / 2 - c; };
  const nome = (e) => e.id || String(e.getAttribute("class") || e.textContent.trim() || e.tagName);
  const pezzi = vedi(":scope>.brand a, #fileBtn, #titolo, #evChip, #variantBar, #projStatus, #docState>*, #helpBtn, #bTheme, #bUndo, #bRedo, #bFit, #pdpTabs button, .snapwrap select, .hdr-actions button");
  const sopra = [];
  for (let i = 0; i < pezzi.length; i++) for (let j = i + 1; j < pezzi.length; j++) { const a = pezzi[i], b = pezzi[j]; if (a.contains(b) || b.contains(a)) continue; const A = a.getBoundingClientRect(), B = b.getBoundingClientRect(), x = Math.min(A.right, B.right) - Math.max(A.left, B.left), y = Math.min(A.bottom, B.bottom) - Math.max(A.top, B.top); if (x > 1 && y > 1) sopra.push(nome(a) + " / " + nome(b) + " " + x.toFixed(0) + " px"); }
  const et = vedi(".veste-cella b").map((e) => [e.textContent, e.getBoundingClientRect()]);
  for (let i = 0; i < et.length; i++) for (let j = i + 1; j < et.length; j++) if (Math.min(et[i][1].right, et[j][1].right) - Math.max(et[i][1].left, et[j][1].left) > 1) sopra.push("diciture " + et[i][0] + " / " + et[j][0]);
  const V = document.getElementById("variantBar"), av = vedi("#variantBar .alt-btn")[0];
  if (av && av.getBoundingClientRect().right > V.getBoundingClientRect().right + 1) sopra.push("versione tagliata di " + Math.round(av.getBoundingClientRect().right - V.getBoundingClientRect().right) + " px");
  /* le icone restano icone: la regola globale svg{width:100%;height:100%} gonfiava il calendario a 85 px sopra i 1600 (26/12) */
  const grandi = vedi("svg").filter((s) => !s.closest(".brand")).map((s) => [nome(s.parentElement), s.getBoundingClientRect()]).filter(([, r]) => r.width > 24 || r.height > 24).map(([n, r]) => n + " " + Math.round(r.width) + "×" + Math.round(r.height));
  const ic = document.querySelector("#evChip svg"), lb = document.querySelector("#evChip .hdr-lbl"), I = ic && ic.getBoundingClientRect(), L = lb && lb.getBoundingClientRect();
  const data = I && L && L.width ? (I.top + I.bottom) / 2 - (L.top + L.bottom) / 2 : null;   /* null = etichetta nascosta */
  const T = document.getElementById("titolo");
  /* nessun testo tagliato: la pastiglia del salvataggio a 1700 px finiva con «Acce…» (26/12). Fuori il nome del progetto (ha il suo criterio, sotto) e gli avvisi */
  const tagliati = vedi("*").filter((e) => e !== T && !e.closest("svg, .warn") && getComputedStyle(e).display !== "inline" && getComputedStyle(e).overflowX !== "visible" && e.scrollWidth > e.clientWidth + 1 && (e.textContent.trim() || e.value)).map((e) => nome(e) + " " + e.scrollWidth + "/" + e.clientWidth);
  /* IL CRITERIO: il nome si taglia solo se la barra è compatta, e la barra è compatta solo se il nome intero non ci sta */
  const compatta = h.classList.contains("bar-compatta");
  const sta = () => { const m = titoloVisMisura(T); return [Math.round(m.w(T.value)), Math.round(m.avail)]; };
  const ora = sta(); let estesa = ora;
  if (compatta) { barraApplica(false); vesteCelle(); adattaCondividi(); estesa = sta(); barraCompattaAggiorna(); }
  return {
    veste: document.documentElement.classList.contains("veste-tavola"), compatta, ora, estesa, sopra, tagliati, grandi, data, testata: H.height, trabocca: h.scrollWidth - h.clientWidth,
    titolo: vedi("#titolo").length ? T.clientWidth : 0,
    senza: vedi(".brand a, #fileBtn, #helpBtn, #bTheme, #bUndo, #bRedo, #bFit, .hdr-actions button, #pdpTabs button").concat(pallino ? vedi("#projStatus, #docState > *") : []).map((e) => [nome(e), scarto(e)]),
    valori: vedi(pallino ? "#titolo, #evChip, #variantBar .alt-btn, .snapwrap select" : "#titolo, #evChip, #variantBar .alt-btn, #projStatus, .snapwrap select").map((e) => [nome(e), scarto(e)]),
    stato: vedi("#projStatus, #docState > *").map((e) => [nome(e), filo - e.getBoundingClientRect().bottom]),
    linguette: vedi("#pdpTabs button").length,
  };
};
/* NESSUN BORDO DI CAMPO a meno di 8 px dalla riga della sua cella (26/12: il riquadro dello Stato stava sopra la riga) */
const campi = () => {
  const h = document.querySelector("header");
  const righe = [...h.querySelectorAll(".veste-cella")].filter((c) => c.getBoundingClientRect().width).map((c) => c.getBoundingClientRect().left);
  const pieno = (c) => c !== "transparent" && !/, 0\)$/.test(c);
  return [...h.querySelectorAll("input, select, button, #docState, #evChip")].filter((e) => {
    if (e.closest(".brand, .hdr-actions") || e.getBoundingClientRect().width < 2) return false;
    const s = getComputedStyle(e); if (s.visibility === "hidden") return false;
    return (parseFloat(s.borderLeftWidth) > 0 && pieno(s.borderLeftColor)) || pieno(s.backgroundColor);
  }).map((e) => { const r = e.getBoundingClientRect(), sx = Math.max(-1e4, ...righe.filter((x) => x <= r.left + 0.5)), dx = Math.min(1e5, ...righe.filter((x) => x >= r.right - 0.5));
    return { nome: e.id || e.textContent.trim().slice(0, 12), sinistra: +(r.left - sx).toFixed(1), destra: +(dx - r.right).toFixed(1), dentro: righe.filter((x) => x > r.left + 0.5 && x < r.right - 0.5).length }; });
};
const scrivi = (p, t) => p.evaluate((t) => { const e = document.getElementById("titolo"); e.value = t; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); }, t);
const forma = (p) => p.evaluate(() => document.querySelector("header").classList.contains("bar-compatta"));
const apri = async (w, dark, lingua) => {
  const { ctx, p } = await pagina(b, [w, 800, false], { dark });
  await p.goto("https://stageplot.it/app/?veste=tavola&lang=" + lingua, { waitUntil: "load" }); await p.waitForTimeout(1200);
  await p.evaluate(() => document.querySelectorAll(".modal").forEach((m) => (m.hidden = true)));
  await monta(p, "base", "Concerto"); await p.evaluate(SCHEDA);
  await p.evaluate(() => { for (const [i, v] of [["evDate", "2027-01-01"], ["evTime", "18:30"]]) { const e = document.getElementById(i); e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); } setDocState("online"); schedaPastigliaAggiorna(); });
  await p.waitForTimeout(500);
  return { ctx, p };
};
const b = await chromium.launch();
for (const w of LARGHE) for (const [lingua, dark] of VESTI) {
  const { ctx, p } = await apri(w, dark, lingua);
  for (const nome of NOMI) for (const vista of ["palco", "produzione"]) {
    await p.evaluate((v) => { if (v === "produzione") schedaApri(); else { const t = document.getElementById("pdpTabPalco"); if (document.body.classList.contains("pdp-pieno")) t.click(); } }, vista);
    await scrivi(p, nome); await p.evaluate(() => document.activeElement && document.activeElement.blur());
    await p.waitForTimeout(350);
    const r = await p.evaluate(misura), dove = `${w} ${lingua} ${dark ? "scuro" : "chiaro"} ${vista} «${nome.slice(0, 10)}»`;
    if (process.env.TAVOLA_FOTO && !dark && lingua === "it" && nome === NOMI[1]) await p.screenshot({ path: `${process.env.TAVOLA_FOTO}/t_${w}_${vista}.png`, clip: { x: 0, y: 0, width: w, height: 60 } });
    ok(r.veste, dove + ": veste accesa");
    ok(!r.grandi.length, dove + ": icone gonfiate " + r.grandi.join(" · "));
    ok(r.testata <= 60, dove + ": testata alta " + r.testata);
    ok(!r.tagliati.length, dove + ": testo tagliato nella barra: " + r.tagliati.join(", "));
    if (w > 1600 && !r.compatta) ok(r.data !== null && Math.abs(r.data) <= 2, dove + ": icona e data sulla stessa riga " + r.data);
    ok(r.compatta || r.ora[0] <= r.ora[1], `${dove}: nome tagliato (${r.ora[0]} px in ${r.ora[1]}) con la barra estesa`);
    ok(!r.compatta || r.estesa[0] > r.estesa[1] - 16, `${dove}: barra compatta ma il nome (${r.estesa[0]} px) nella barra estesa ci starebbe (${r.estesa[1]})`);
    ok(r.senza.length >= 5, dove + ": i comandi senza dicitura ci sono (" + r.senza.length + ")");
    ok(!r.sopra.length, dove + ": sovrapposizioni " + r.sopra.join(" · "));
    ok(r.trabocca <= (w <= 900 ? 7 : 1), dove + ": la barra trabocca di " + r.trabocca);   /* sotto i 900 main senza veste trabocca già di 7: la veste non deve fare peggio */
    ok(r.titolo >= 56, dove + ": nome del progetto largo " + r.titolo);
    for (const [e, d] of r.senza) ok(Math.abs(d) <= 1, `${dove}: ${e} fuori centro di ${d.toFixed(1)} px`);
    const righe = r.valori.map((v) => v[1]);
    ok(Math.max(...righe) - Math.min(...righe) <= 1, dove + ": valori non in riga " + JSON.stringify(r.valori));
    for (const [e, d] of r.stato) ok(d >= 4, `${dove}: ${e} a ${d.toFixed(1)} px dal filetto`);
    for (const c of await p.evaluate(campi)) ok(c.sinistra >= 7.5 && c.destra >= 7.5 && !c.dentro, `${dove}: ${c.nome} a ${c.sinistra} px dalla riga a sinistra, ${c.destra} a destra`);
    if (vista === "produzione") ok(r.linguette >= 1, dove + ": c'è il ritorno al palco");
  }
  ok(!p.__err.filter((e) => !/Failed to load|net::|ERR_/.test(e)).length, `${w} ${lingua}: errori ${p.__err.join(" · ")}`);
  await ctx.close();
}
/* tutti gli stati del progetto, il più lungo compreso */
for (const w of TUTTE ? [881, 1024, 1210, 1440, 1700, 2001, 2560] : [1440, 2001]) for (const [lingua, dark] of VESTI) {
  const { ctx, p } = await apri(w, dark, lingua);
  await scrivi(p, NOMI[0]);
  const stati = await p.evaluate(() => [...document.getElementById("projStatus").options].map((o) => o.value));
  ok(stati.length >= 3, `${w}: gli stati ci sono (${stati.length})`);
  for (const st of stati) {
    await p.evaluate((v) => { const e = document.getElementById("projStatus"); e.value = v; e.dispatchEvent(new Event("change", { bubbles: true })); document.querySelectorAll(".modal").forEach((m) => (m.hidden = true)); }, st);
    await p.waitForTimeout(350);
    for (const c of await p.evaluate(campi)) ok(c.sinistra >= 7.5 && c.destra >= 7.5 && !c.dentro, `${w} ${lingua} ${dark ? "scuro" : "chiaro"} stato ${st}: ${c.nome} a ${c.sinistra} px a sinistra, ${c.destra} a destra`);
  }
  await ctx.close();
}
/* NON BALLA: mentre si scrive e si cancella, e stringendo e allargando la finestra, la barra cambia forma una volta sola per verso e poi resta ferma */
const cambi = (v) => v.reduce((n, x, i) => n + (i && x !== v[i - 1] ? 1 : 0), 0);
for (const w of TUTTE ? [1210, 1440, 1700, 1920] : [1440]) {
  const { ctx, p } = await apri(w, false, "it");
  const lungo = NOMI[2], su = [], giu = []; let ferma = true;
  const leggi = async (dove) => { await p.waitForTimeout(70); const a = await forma(p); await p.waitForTimeout(70); if (a !== await forma(p)) ferma = false; dove.push(a); };
  for (let n = 4; n <= lungo.length; n += 3) { await scrivi(p, lungo.slice(0, n)); await leggi(su); }
  for (let n = lungo.length; n >= 4; n -= 3) { await scrivi(p, lungo.slice(0, n)); await leggi(giu); }
  ok(cambi(su) <= 1 && cambi(giu) <= 1, `${w}: scrivendo il nome la barra balla (${su.map(Number).join("")} / ${giu.map(Number).join("")})`);
  await scrivi(p, NOMI[1]);
  const stretta = [], larga = [];
  for (let x = w + 200; x >= w - 200; x -= 25) { await p.setViewportSize({ width: x, height: 800 }); await p.waitForTimeout(60); await leggi(stretta); }
  for (let x = w - 200; x <= w + 200; x += 25) { await p.setViewportSize({ width: x, height: 800 }); await p.waitForTimeout(60); await leggi(larga); }
  ok(ferma, `${w}: la barra cambia forma da sola, a finestra ferma`);
  console.log(`  ridimensiono ${w}: ${stretta.map(Number).join("")} / ${larga.map(Number).join("")} · scrivo: ${su.map(Number).join("")}`);
  await ctx.close();
}
/* FINESTRA STRETTA (28/12): titolo e riga «Palco … m» non si toccano mai, col mouse (561-880) e col dito; un titolo lungo non esce e non va sotto */
for (const [w, h, mob] of [[561, 900, false], [700, 900, false], [768, 900, false], [880, 900, false], [390, 844, true], [768, 1024, true]]) for (const dark of [false, true]) {
  const { p, ctx } = await pagina(b, [w, h, mob], { dark }); await p.evaluate(() => { document.documentElement.classList.add("veste-tavola"); state.titolo = "Concerto di fine anno con orchestra, coro e ospiti nel teatro grande"; const t = document.getElementById("mTitle"); t.value = state.titolo; state.items = []; addItem("cantante", { x: 500, y: 400 }); render(); }); await p.evaluate(() => document.fonts.ready);
  const r = await p.evaluate(() => { const T = document.getElementById("mTitle"), S = document.querySelector(".mtop-sub"), c = getComputedStyle(T), t = T.getBoundingClientRect(), g = document.createRange(); g.selectNodeContents(S); const s = g.getBoundingClientRect(), riga = parseFloat(c.lineHeight) || parseFloat(c.fontSize) * 1.25, giu = t.top + t.height / 2 + riga / 2, f = document.querySelector(".mtop-id").getBoundingClientRect();
    return { visti: t.height > 0 && s.height > 0, aria: +(s.top - giu).toFixed(1), dentro: s.bottom <= f.bottom + 0.5 && t.right <= innerWidth, alto: Math.round(t.height) }; });
  ok(r.visti && r.aria >= 0 && r.dentro, `testata ${w}${mob ? " dito" : " mouse"}${dark ? " scuro" : ""}: titolo e misura del palco staccati ${JSON.stringify(r)}`); await ctx.close(); }
await b.close();
console.log(ko ? `✗ ${ko} su ${n}` : `✓ ${n} controlli`);
process.exit(ko ? 1 : 0);
