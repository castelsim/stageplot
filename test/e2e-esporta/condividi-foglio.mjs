/* Dal telefono il foglio della Produzione si CONDIVIDE (Simone, 2/1/2027): il tocco apre il pannello del telefono, non uno scarico. Sul computer si scarica come prima.
   La casella di una sezione seleziona tutte le righe. Dati finti, nessuna rete. Uso: node test/e2e-esporta/condividi-foglio.mjs · FOTO=<cartella> */
import { chromium, pagina } from "./comune.mjs";
let ko = 0; const ok = (c, m) => { if (!c) ko++; console.log((c ? "  ✓ " : "  ✗ ") + m); };
const SCHEDA = () => {
  const H = "| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n";
  const sez = { info: "Evento: Prova", convocazioni: H + "| 09:00 | Scarico | Tecnici | Porta | da chiarire |\n| 10:00 | Prove | Band | Palco | da chiarire |", logistica: "Parcheggio: Piazza" };
  const db = {}; for (const k of ["info", "convocazioni", "organico", "logistica", "pasti", "scaletta", "mixerini", "note", "post_concerto"]) db[k] = { sezione: k, nome: k, versione: 1, testo: sez[k] || "" };
  window.__cloud = Object.assign({}, window.__cloud, { currentId: () => "11111111-1111-1111-1111-111111111111", user: () => ({ id: "u1", email: "x@example.invalid" }),
    scheda: { rpc: (fn, a, cb) => setTimeout(() => cb(fn === "scheda_leggi" ? { ok: true, progetto: "Prova", revisione: 1, sezioni: JSON.parse(JSON.stringify(a.p_sezione ? [db[a.p_sezione]] : Object.values(db))) } : null, fn === "scheda_leggi" ? null : "rete"), 30) } });
};
/* il pannello del telefono, finto: risponde come dice window.__esiti (un esito per volta) */
const PANNELLO = () => {
  window.__mandati = []; window.__esiti = [];
  Object.defineProperty(navigator, "canShare", { configurable: true, value: (d) => !!(d && d.files && d.files.length) });
  Object.defineProperty(navigator, "share", { configurable: true, value: (d) => { window.__mandati.push({ nome: d.files[0].name, tipo: d.files[0].type, peso: d.files[0].size }); const e = window.__esiti.shift(); return e ? Promise.reject(Object.assign(new Error(e), { name: e })) : Promise.resolve(); } });
};
const b = await chromium.launch();
for (const [dove, vista] of [["telefono", [390, 844, true]], ["telefono piccolo", [320, 568, true]], ["computer", [1440, 900, false]]]) {
  const tel = dove !== "computer", { ctx, p } = await pagina(b, vista); const scarichi = [], errori = [];
  p.on("download", (d) => scarichi.push(d.suggestedFilename())); p.on("pageerror", (e) => errori.push(e.message));
  await p.addInitScript(PANNELLO);
  await p.goto("https://stageplot.it/app/?lang=it", { waitUntil: "load" }); await p.waitForTimeout(2500);
  await p.evaluate(() => { document.querySelectorAll(".modal").forEach((m) => (m.hidden = true)); });
  const apri = async () => { await p.evaluate(SCHEDA); await p.evaluate(() => schedaApri()); await p.waitForTimeout(500); await p.evaluate(() => esportaApri("teatro")); await p.waitForTimeout(400); };
  const st = () => p.evaluate(() => { const o = document.getElementById("espOv"), q = (s) => o && !o.hidden && o.querySelector(s), t = (s) => { const e = q(s); return e ? e.textContent : null; };
    const r = (s) => { const e = q(s); if (!e) return null; const x = e.getBoundingClientRect(); return [x.left, x.right, x.height]; };
    return { aperta: !!q(".esp-pan"), titolo: t("#espTit"), vai: t(".esp-scarica"), solo: t(".esp-solo"), msg: t(".esp-poi"), rVai: r(".esp-scarica"), rSolo: r(".esp-solo"), w: innerWidth, mandati: window.__mandati.length }; });
  const premi = async (s) => { await p.click("#espOv " + s); await p.waitForTimeout(2500); };
  await apri(); let s = await st();
  if (tel) ok((await p.evaluate(() => document.querySelector(".esp-testa-b").textContent)).trim() === "Condividi", dove + ": in testa alla Produzione si legge «Condividi»");
  ok(s.vai === (tel ? "Condividi" : "Scarica PDF") && s.titolo === (tel ? "Condividi PDF" : "Esporta PDF") && !!s.solo === tel, dove + ": parole giuste " + JSON.stringify([s.titolo, s.vai, s.solo]));
  /* la casella della sezione */
  const box = '#espOv input[data-esp="parte"][data-k="orari"]', stato = () => p.evaluate((q) => { const e = document.querySelector(q); return e.indeterminate ? "mista" : e.checked ? "piena" : "vuota"; }, box);
  const righe = () => p.evaluate(() => EX.calc.parti.find((x) => x.id === "orari").righe.map((r) => r.on));
  ok(await stato() === "vuota" && (await righe()).every((x) => !x), dove + ": righe da chiarire fuori, casella vuota");
  await p.click(box); await p.waitForTimeout(200); ok(await stato() === "piena" && (await righe()).every(Boolean), dove + ": premuta, tutte le righe");
  if (!(await p.$('#espOv input[data-esp="riga"]'))) await p.click('#espOv [data-esp="apri"][data-k="orari"]');
  const riga = await p.evaluate(() => EX.calc.parti.find((x) => x.id === "orari").righe[0].key);
  await p.evaluate((k) => [...document.querySelectorAll('#espOv input[data-esp="riga"]')].find((e) => e.getAttribute("data-k") === k).click(), riga); await p.waitForTimeout(200);
  ok(await stato() === "mista" && JSON.stringify(await righe()) === "[false,true]", dove + ": tolta una riga, trattino e resta l'altra");
  if (process.env.FOTO) await p.screenshot({ path: process.env.FOTO + "/" + dove.replace(/ /g, "-") + ".png" });
  if (tel) {
    s = await st(); ok(s.rVai[1] <= s.w && s.rSolo[0] >= 0 && s.rSolo[1] <= s.rVai[0] && s.rSolo[2] >= 44 && s.rVai[2] >= 44, dove + ": i due pulsanti ci stanno e non si toccano " + JSON.stringify([s.rSolo, s.rVai]));
    await p.evaluate(() => { window.__esiti = ["AbortError"]; }); await premi(".esp-scarica"); s = await st();
    ok(s.mandati === 1 && s.aperta && s.vai === "Condividi" && !scarichi.length, dove + ": chiuso il pannello senza mandare, la finestra resta e non scarica " + JSON.stringify(s));
    await p.evaluate(() => { window.__esiti = ["NotAllowedError"]; }); await premi(".esp-scarica"); s = await st();
    ok(s.mandati === 2 && s.aperta && /pronto/.test(s.msg) && !scarichi.length, dove + ": tocco scaduto, il PDF aspetta " + JSON.stringify(s.msg));
    await premi(".esp-scarica"); s = await st(); const f = await p.evaluate(() => window.__mandati[2]);
    ok(s.mandati === 3 && !s.aperta && f.tipo === "application/pdf" && f.peso > 2000 && /\.pdf$/.test(f.nome) && !scarichi.length, dove + ": condiviso, la finestra si chiude " + JSON.stringify(f));
    await apri(); await premi(".esp-solo"); ok((await st()).mandati === 3 && scarichi.length === 1, dove + ": «Scarica» scarica e basta");
    await apri(); await p.evaluate(() => { window.__esiti = ["DataError"]; }); await premi(".esp-scarica"); ok(scarichi.length === 2, dove + ": condivisione fallita, almeno si scarica");
  } else { await premi(".esp-scarica"); s = await st(); ok(s.mandati === 0 && scarichi.length === 1, dove + ": scarica come prima"); }
  ok(!errori.length, dove + ": nessun errore " + errori.join(" | ")); await ctx.close();
}
await b.close(); console.log(ko ? "✗ " + ko + " rossi" : "✓ tutto verde"); process.exit(ko ? 1 : 0);
