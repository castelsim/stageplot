/* Banco di prova nel browser (FUORI dalla CI): barra «Il tuo palco è pronto · Scarica il PDF» (onboarding P2, 30/11/2026).
   Uso: node test/e2e-esporta/pronto.mjs */
import { chromium, pagina, VISTE } from "./comune.mjs";
let ko = 0; const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) ko++; };
const b = await chromium.launch();
const stato = (p) => p.evaluate(() => { window.pdfProntoAggiorna(); const e = document.getElementById("pdfPronto"); return { visibile: !!(e && !e.hidden && e.getClientRects().length), testo: e ? e.innerText : "" }; });
const pon = (p, n) => p.evaluate((n) => { state.titolo = ""; state.stage = { w: 1400, d: 900, blocks: [{ x: 0, y: 0, w: 1400, d: 900 }] }; recalcStageBBox(); state.items = [];
  const t = ["batteria", "cantante", "wedge", "bassamp", "cantante"]; for (let i = 0; i < n; i++) { const it = addItem(t[i % t.length], { x: 300 + i * 120, y: 400 }, true); if (it) Object.assign(it, { x: 300 + i * 120, y: 400 }); } fit(); render(); }, n);
// desktop: 2 elementi no, 3 sì
{ const { ctx, p } = await pagina(b, VISTE.pc); await p.evaluate(() => localStorage.removeItem("sp_exportNudge"));
  await pon(p, 2); ok(!(await stato(p)).visibile, "2 elementi: barra assente");
  await pon(p, 3); let s = await stato(p); ok(s.visibile && /Il tuo palco è pronto/.test(s.testo) && /Scarica il PDF/.test(s.testo) && /Cosa c.è nel PDF/.test(s.testo), "3 elementi: barra con le due azioni (" + s.testo.replace(/\n/g, " | ") + ")");
  ok(/manca il nome/.test(s.testo), "senza nome lo dice");
  const r = await p.evaluate(() => { const e = document.getElementById("pdfPronto").getBoundingClientRect(); return { bottom: innerHeight - e.bottom, w: e.width, h: e.height }; });
  ok(r.bottom >= 8 && r.h < 60, "in basso, piccola (" + Math.round(r.w) + "×" + Math.round(r.h) + ", a " + Math.round(r.bottom) + " px dal fondo)");
  // UN clic: finestra aperta + download
  const dl = p.waitForEvent("download", { timeout: 25000 }).catch(() => null);
  await p.click("#pdfProntoGo"); const d = await dl;
  ok(!!d && /\.pdf$/i.test(d.suggestedFilename()), "un clic → scarica un PDF (" + (d && d.suggestedFilename()) + ")");
  await p.waitForTimeout(800);
  const f = await p.evaluate(() => ({ modal: !document.getElementById("pdfModal").hidden, info: (document.getElementById("pdfInfo") || document.querySelector("#pdfModal .mstatus") || {}).textContent || "", pagine: document.getElementById("pdfScRiepilogo").textContent }));
  ok(f.modal && /PDF scaricato/.test(f.info), "la finestra resta aperta sul «✓ PDF scaricato» (" + f.info.slice(0, 60) + ")");
  ok(/palco/i.test(f.pagine), "pagine preimpostate: " + f.pagine);
  await p.evaluate(() => { document.getElementById("pdfModal").hidden = true; });
  s = await stato(p); ok(!s.visibile, "dopo il primo PDF la barra si spegne (stato «fatto»)");
  ok(p.__err.length === 0, "console pulita " + p.__err.join(" | ")); await ctx.close(); }
// «Cosa c'è nel PDF ›» apre senza scaricare; «✕» spegne per sempre
{ const { ctx, p } = await pagina(b, VISTE.pc); await p.evaluate(() => localStorage.removeItem("sp_exportNudge")); await pon(p, 4); await stato(p);
  let scaricato = false; p.on("download", () => { scaricato = true; });
  await p.click("#pdfProntoVedi"); await p.waitForTimeout(700);
  ok(await p.evaluate(() => !document.getElementById("pdfModal").hidden) && !scaricato, "«Cosa c'è nel PDF ›»: apre la finestra, non scarica");
  await p.evaluate(() => { document.getElementById("pdfModal").hidden = true; }); ok((await stato(p)).visibile, "chiusa la finestra senza esportare, la barra torna");
  await p.click("#pdfPronto .pp-x"); ok(!(await stato(p)).visibile && (await p.evaluate(() => localStorage.getItem("sp_exportNudge"))) === "no", "«✕»: sparisce e resta «no»");
  await ctx.close(); }
// correzioni della rilettura (01/12): «Cosa manca?» aperta, progetto già esportato, misura pulita, contrasto in scuro, larghezze intermedie
{ const { ctx, p } = await pagina(b, VISTE.pc); await p.evaluate(() => localStorage.removeItem("sp_exportNudge")); await pon(p, 4); await stato(p);
  await p.evaluate(() => { if (!auditActive) toggleAuditView(); }); ok(!(await stato(p)).visibile, "D3: con «Cosa manca?» aperta la barra tace");
  await p.evaluate(() => { if (auditActive) toggleAuditView(); }); ok((await stato(p)).visibile, "D3: chiusa «Cosa manca?», la barra torna");
  await p.evaluate(() => { state.pdfEsportato = { at: "2026-10-01T10:00:00Z", firma: "x" }; }); ok(!(await stato(p)).visibile, "D6: progetto già esportato: barra assente");
  await p.evaluate(() => { delete state.pdfEsportato; document.body.classList.add("dark"); });
  const c = await p.evaluate(() => { const L = (x) => { const m = x.match(/[\d.]+/g).map(Number).slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]; }; const e = document.querySelector("#pdfPronto .pp-go"), cs = getComputedStyle(e); const a = L(cs.color), g = L(cs.backgroundColor); return (Math.max(a, g) + 0.05) / (Math.min(a, g) + 0.05); });
  ok(c >= 4.5, "D1: «Scarica il PDF» in scuro leggibile (contrasto " + c.toFixed(2) + ":1)");
  await ctx.close(); }
{ const { ctx, p } = await pagina(b, [1024, 768, false]); await p.evaluate(() => localStorage.removeItem("sp_exportNudge")); await pon(p, 4); await stato(p);
  const r = await p.evaluate(() => { const R = document.getElementById("pdfPronto").getBoundingClientRect(), M = document.querySelector("main").getBoundingClientRect(); return { l: R.left - M.left, r: M.right - R.right }; });
  ok(r.l >= 0 && r.r >= 0, "D4: a 1024 px la barra sta dentro l'area del palco (margini " + Math.round(r.l) + " / " + Math.round(r.r) + " px)"); await ctx.close(); }
{ const { ctx, p } = await pagina(b, VISTE.pc); await p.evaluate(() => { localStorage.removeItem("sp_exportNudge"); window.__log = []; const u = window.usoConta; window.usoConta = function (e, pr) { window.__log.push({ e, pr: JSON.parse(JSON.stringify(pr || {})) }); }; });
  await pon(p, 4); await stato(p); await p.evaluate(() => { window.__pdfDaBarra = true; });   /* stato sporco lasciato da un export non partito */
  await p.click("#bExportHdr"); await p.waitForTimeout(600); ok(await p.evaluate(() => window.__pdfDaBarra === false), "D2/M4: aprire Esporta azzera l'etichetta «barra»");
  const dl = p.waitForEvent("download", { timeout: 25000 }).catch(() => null); await p.click("#pdfGo"); await dl; await p.waitForTimeout(400);
  ok(await p.evaluate(() => JSON.stringify(window.__log.filter((x) => x.e === "export").map((x) => x.pr)) === '[{"format":"pdf"}]'), "D2: l'export da «Esporta» dopo un percorso interrotto esce senza from:\"barra\""); await ctx.close(); }
// tetto di 3 sessioni (decisione di Simone 01/12): la prima volta che compare conta una sessione; alla quarta apertura non compare
{ const { ctx, p } = await pagina(b, VISTE.pc); await p.evaluate(() => localStorage.setItem("sp_exportNudge", "2")); await pon(p, 4);
  ok((await stato(p)).visibile, "tetto: con 2 sessioni già contate compare ancora");
  ok(await p.evaluate(() => localStorage.getItem("sp_exportNudge")) === "3", "tetto: compare → il contatore passa a 3 (una volta sola)");
  await stato(p); await stato(p); ok(await p.evaluate(() => localStorage.getItem("sp_exportNudge")) === "3", "tetto: ricalcoli nella stessa sessione non contano di nuovo");
  await p.evaluate(() => { document.getElementById("pdfModal").hidden = false; }); await stato(p); await p.evaluate(() => { document.getElementById("pdfModal").hidden = true; });
  ok((await stato(p)).visibile, "tetto: nella sessione in cui è comparsa resta anche dopo aver aperto/chiuso una finestra");
  await ctx.close(); }
{ const { ctx, p } = await pagina(b, VISTE.pc); await p.evaluate(() => localStorage.setItem("sp_exportNudge", "3")); await pon(p, 4);
  ok(!(await stato(p)).visibile, "tetto: dopo 3 sessioni la barra non compare più"); await ctx.close(); }
// telefono: mai
{ const { ctx, p } = await pagina(b, VISTE.iphone); await pon(p, 5); ok(!(await stato(p)).visibile, "telefono: barra assente"); await ctx.close(); }
await b.close(); console.log(ko ? "\n" + ko + " KO" : "\ntutto ok"); process.exit(ko ? 1 : 0);
