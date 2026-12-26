/* Banco di prova nel browser: LA TESTATA NELLA VESTE «TAVOLA» (26/12), in Palco e in Produzione, italiano e inglese, chiaro e scuro.
   I comandi senza dicitura sono al centro della barra, i valori con la dicitura sopra stanno tutti sulla stessa riga, niente
   si sovrappone, il nome del progetto si legge, lo stato non tocca il filetto in fondo.
   Uso: node test/e2e-esporta/tavola-testata.mjs   ·   TAVOLA_TUTTE=1 per tutte le larghezze */
import { chromium, pagina, monta } from "./comune.mjs";
let ko = 0, n = 0; const ok = (c, m) => { n++; if (!c) { ko++; console.log("  ✗", m); } };
const LARGHE = process.env.TAVOLA_TUTTE ? [881, 960, 984, 1009, 1010, 1024, 1210, 1280, 1440, 1601, 1700, 1920, 2560] : [881, 1024, 1440, 1700];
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
  return {
    veste: document.documentElement.classList.contains("veste-tavola"), sopra, grandi, data, testata: H.height, trabocca: h.scrollWidth - h.clientWidth,
    titolo: vedi("#titolo").length ? T.clientWidth : 0,
    senza: vedi(".brand a, #fileBtn, #helpBtn, #bTheme, #bUndo, #bRedo, #bFit, .hdr-actions button, #pdpTabs button").map((e) => [nome(e), scarto(e)]),
    valori: vedi("#titolo, #evChip, #variantBar .alt-btn, #projStatus, .snapwrap select").map((e) => [nome(e), scarto(e)]),
    stato: vedi("#projStatus, #docState > *").map((e) => [nome(e), filo - e.getBoundingClientRect().bottom]),
    linguette: vedi("#pdpTabs button").length,
  };
};
const b = await chromium.launch();
for (const w of LARGHE) for (const dark of [false, true]) for (const lingua of ["it", "en"]) {
  const { ctx, p } = await pagina(b, [w, 800, false], { dark });
  await p.goto("https://stageplot.it/app/?veste=tavola&lang=" + lingua, { waitUntil: "load" }); await p.waitForTimeout(1500);
  await p.evaluate(() => document.querySelectorAll(".modal").forEach((m) => (m.hidden = true)));
  await monta(p, "base", w > 1600 ? "Orchestra ritmico sinfonica, concerto di Capodanno in teatro" : "Concerto"); await p.evaluate(SCHEDA); await p.evaluate(() => schedaPastigliaAggiorna()); await p.waitForTimeout(600);
  /* data e ora scritte, progetto online */
  await p.evaluate(() => { for (const [i, v] of [["evDate", "2027-01-01"], ["evTime", "18:30"]]) { const e = document.getElementById(i); e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); } setDocState("online"); });
  await p.waitForTimeout(400);
  for (const vista of ["palco", "produzione"]) {
    if (vista === "produzione") await p.evaluate(() => schedaApri());
    await p.waitForTimeout(700);
    const r = await p.evaluate(misura), dove = `${w} ${lingua} ${dark ? "scuro" : "chiaro"} ${vista}`;
    if (process.env.TAVOLA_FOTO && !dark && lingua === "it") await p.screenshot({ path: `${process.env.TAVOLA_FOTO}/t_${w}_${vista}.png`, clip: { x: 0, y: 0, width: w, height: 60 } });
    ok(r.veste, dove + ": veste accesa");
    ok(!r.grandi.length, dove + ": icone gonfiate " + r.grandi.join(" · "));
    ok(r.testata <= 60, dove + ": testata alta " + r.testata);
    if (w > 1600) ok(r.data !== null && Math.abs(r.data) <= 2, dove + ": icona e data sulla stessa riga " + r.data);
    ok(r.senza.length >= 5, dove + ": i comandi senza dicitura ci sono (" + r.senza.length + ")");
    ok(!r.sopra.length, dove + ": sovrapposizioni " + r.sopra.join(" · "));
    ok(r.trabocca <= (w <= 900 ? 7 : 1), dove + ": la barra trabocca di " + r.trabocca);   /* sotto i 900 main senza veste trabocca già di 7: la veste non deve fare peggio */
    ok(r.titolo >= 56, dove + ": nome del progetto largo " + r.titolo);
    for (const [e, d] of r.senza) ok(Math.abs(d) <= 1, `${dove}: ${e} fuori centro di ${d.toFixed(1)} px`);
    const righe = r.valori.map((v) => v[1]);
    ok(Math.max(...righe) - Math.min(...righe) <= 1, dove + ": valori non in riga " + JSON.stringify(r.valori));
    for (const [e, d] of r.stato) ok(d >= 4, `${dove}: ${e} a ${d.toFixed(1)} px dal filetto`);
    if (vista === "produzione") ok(r.linguette >= 1, dove + ": c'è il ritorno al palco");
  }
  ok(!p.__err.filter((e) => !/Failed to load|net::|ERR_/.test(e)).length, `${w} ${lingua}: errori ${p.__err.join(" · ")}`);
  await ctx.close();
}
/* IL NOME DEL PROGETTO HA ALMENO LO SPAZIO CHE HA SENZA VESTE (26/12: a 1440 ne perdeva fino a 92 px) */
const campo = async (w, q, lingua, titolo) => {
  const { ctx, p } = await pagina(b, [w, 800, false]);
  await p.goto("https://stageplot.it/app/?" + q + "lang=" + lingua, { waitUntil: "load" }); await p.waitForTimeout(1200);
  await p.evaluate(() => document.querySelectorAll(".modal").forEach((m) => (m.hidden = true)));
  await monta(p, "base", titolo); await p.evaluate(SCHEDA);
  await p.evaluate(() => { for (const [i, v] of [["evDate", "2027-01-01"], ["evTime", "18:30"]]) { const e = document.getElementById(i); e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); } setDocState("online"); schedaPastigliaAggiorna(); });
  const out = [];
  for (const vista of ["palco", "produzione"]) { if (vista === "produzione") await p.evaluate(() => schedaApri()); await p.waitForTimeout(700); out.push(await p.evaluate(() => document.getElementById("titolo").clientWidth)); }
  await ctx.close(); return out;
};
for (const w of (process.env.TAVOLA_TUTTE ? LARGHE : [1440, 1700])) for (const lingua of ["it", "en"]) for (const titolo of ["Concerto", "Concerto di Capodanno in teatro"]) {
  const senza = await campo(w, "", lingua, titolo), con = await campo(w, "veste=tavola&", lingua, titolo);
  ["palco", "produzione"].forEach((v, i) => ok(con[i] >= senza[i], `${w} ${lingua} ${v} «${titolo.slice(0, 10)}»: nome del progetto ${con[i]} px con la veste, ${senza[i]} senza`));
}
await b.close();
console.log(ko ? `✗ ${ko} su ${n}` : `✓ ${n} controlli`);
process.exit(ko ? 1 : 0);
