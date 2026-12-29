/* Banco di prova nel browser di «Menu e catalogo essenziali sul telefono» (M3 mobile, 12/12/2026), FUORI dalla CI come gli altri e2e-esporta.
   Verifica: a 390/360/320 px il menu ha ≤ 11 righe e il catalogo 6 categorie; un progetto con luci/elettrico/audio mostra quelle categorie
   e mantiene gli elementi sul disegno; versioni, scaletta, lingua ecc. restano visibili se in uso; sopra la soglia (iPad 820, computer) niente
   cambia; i nodi non vengono rimossi (tutti gli id restano nel DOM); l'invito c'è solo sul telefono e «Copia il link» apre Condividi.
   Uso: node test/e2e-esporta/m3.mjs [cartella-foto] */
import { chromium, pagina } from "./comune.mjs";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { join, extname } from "node:path";
const T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/json" };
const OUT = process.argv[2]; if (OUT) mkdirSync(OUT, { recursive: true });
let n = 0, ko = 0;
const ok = (c, m) => { n++; if (!c) { ko++; console.log("  ✗", m); } else console.log("  ✓", m); };
const b = await chromium.launch();
async function apri(vista) {
  const { ctx, p } = await pagina(b, vista);
  const g = await p.$("#ssGo"); if (g && await g.isVisible()) { await g.click(); await p.waitForTimeout(900); }
  return { ctx, p };
}
const monta = (p, tipi) => p.evaluate((tipi) => { state.stage = { w: 1400, d: 900, blocks: [{ x: 0, y: 0, w: 1400, d: 900 }] }; recalcStageBBox(); state.items = [];
  tipi.forEach((t, i) => { const it = addItem(t, { x: 200 + (i % 8) * 150, y: 250 + Math.floor(i / 8) * 180 }, true); if (it) { it.x = 200 + (i % 8) * 150; it.y = 250 + Math.floor(i / 8) * 180; } });
  fit(); render(); }, tipi);
const menu = async (p) => { await p.evaluate(() => window.toggleMobileMenu(true)); await p.waitForTimeout(500);
  return p.evaluate(() => { const rows = [...document.querySelectorAll("#mActions .mrow")].filter((e) => !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).display !== "none");
    const sh = document.getElementById("mActions");
    return { righe: rows.length, testi: rows.map((e) => (e.querySelector(".mrow-t") || e).textContent.trim().slice(0, 28)), invito: (() => { const e = document.getElementById("m3Invito"); return !!e && getComputedStyle(e).display !== "none" && e.getClientRects().length > 0; })(),
      alt: Math.round(sh.scrollHeight), vis: Math.round(sh.clientHeight), tel: document.body.classList.contains("m3-tel"), nodi: ["mVarGrid", "mVarStatoRow", "mSnap", "mDocLangRow", "mUnitRow"].every((i) => !!document.getElementById(i)) }; }); };
const catalogo = async (p) => { await p.evaluate(() => window.toggleMobileMenu(false)); await p.evaluate(() => document.querySelector('[data-dock="add"]').click()); await p.waitForTimeout(500);
  return p.evaluate(() => { const hs = [...document.querySelectorAll("#catWrap .cat-head")]; const vis = hs.filter((e) => e.getClientRects().length > 0 && getComputedStyle(e).display !== "none");
    return { tutte: hs.length, viste: vis.map((e) => e.dataset.cat), body: document.querySelectorAll("#catWrap .cat-body[data-cat]").length }; }); };
const chiudi = (p) => p.evaluate(() => { window.toggleMobileMenu(false); document.getElementById("catalog").classList.remove("open"); const bd = document.querySelector(".backdrop,#bd"); try { closeMobileDrawers(); } catch (e) {} });
const BASE = ["cantante", "batteria", "gtstand", "bassstand", "tastiera"];
const AVANZATO = ["parluci", "ciabatta", "mixer", "notebook", "truss"];
const SEI = ["Strumenti", "Persone", "Backline", "Microfoni e DI", "Monitor", "Palco e pedane"];

/* Tetto 13 dal 28/12: la riga «Usa con Claude» è voluta (ok di Simone), come «Etichette» l'aveva portato a 12. */
for (const [nome, vista] of [["iphone_390", [390, 664, true]], ["android_360", [360, 740, true]], ["se_320", [320, 568, true]]]) {
  console.log("== " + nome + ": palco semplice");
  const { ctx, p } = await apri(vista);
  await monta(p, BASE); const m = await menu(p);
  ok(m.tel, "classe m3-tel accesa"); ok(m.righe <= 13 && m.testi.some((t) => /Usa con Claude/.test(t)), "menu ≤ 13 righe, con «Usa con Claude» (" + m.righe + "): " + m.testi.join(" · ")); ok(m.invito, "l'invito «apri dal computer» c'è");
  ok(m.nodi, "i nodi avanzati sono ancora nel DOM (solo nascosti)");
  if (OUT) await p.screenshot({ path: join(OUT, nome + "_menu_dopo.png") });
  const c = await catalogo(p);
  ok(JSON.stringify(c.viste) === JSON.stringify(SEI), "catalogo con le 6 categorie del telefono: " + c.viste.join(", "));
  ok(c.tutte === 11 && c.body === 11, "le 11 categorie sono ancora nel DOM (" + c.tutte + ")");
  if (OUT) await p.screenshot({ path: join(OUT, nome + "_catalogo_dopo.png") });
  await chiudi(p);
  console.log("   — stesso telefono, progetto CON luci / elettrico / audio / dispositivi / allestimento");
  await monta(p, BASE.concat(AVANZATO)); const c2 = await catalogo(p);
  ok(["Audio", "Luci e video", "Elettrico", "Dispositivi", "Allestimento"].every((x) => c2.viste.includes(x)), "categorie in uso visibili: " + c2.viste.join(", "));
  const sul = await p.evaluate(() => state.items.length); ok(sul >= 10, "gli elementi avanzati sono sul disegno (" + sul + ")");
  await chiudi(p);
  ok(p.__err.length === 0, "nessun errore di pagina" + (p.__err.length ? ": " + p.__err[0] : ""));
  await ctx.close();
}

console.log("== in uso: versioni, scaletta, lingua, unità, aggancio, area, funzioni");
{ const { ctx, p } = await apri([390, 664, true]); await monta(p, BASE);
  const r0 = await p.evaluate(() => { const r = m3Applica(); return JSON.stringify(r.menu); }); ok(!r0.includes("true"), "a riposo nessuna voce avanzata: " + r0);
  const r = await p.evaluate(() => { nuovaVersione(); state.status = "inviata"; window.toggleMobileMenu(true); return JSON.stringify(m3Applica().menu); });
  ok(JSON.parse(r).versioni === true, "con 2 versioni compaiono le voci delle versioni");
  const r2 = await p.evaluate(() => { snapImposta("25"); return JSON.stringify(m3Applica().menu); }); ok(JSON.parse(r2).aggancio === true, "aggancio cambiato: la riga resta visibile");
  const r3 = await p.evaluate(() => { state.cambi = [{ id: "x", titolo: "Cambio", } ]; return JSON.stringify(m3Applica().menu); }); ok(JSON.parse(r3).cambi === true, "con un cambio di palco la voce c'è");
  const r4 = await p.evaluate(() => { document.body.classList.add("f-conn"); return JSON.stringify(m3Applica().menu); }); ok(JSON.parse(r4).funzioni === true, "con una funzione avanzata accesa la voce c'è");
  await ctx.close(); }

console.log("== sopra la soglia: iPad verticale 820, 744, computer 1280: niente cambia");
for (const [nome, vista] of [["ipad_820", [820, 1180, true]], ["ipad_744", [744, 1133, true]], ["pc_1280", [1280, 720, false]]]) {
  const { ctx, p } = await apri(vista); await monta(p, BASE);
  const x = await p.evaluate(() => { m3Applica(); return { tel: document.body.classList.contains("m3-tel"), nasc: document.querySelectorAll(".m3-nascosta").length }; });
  ok(!x.tel && x.nasc === 0, nome + ": nessuna classe m3, nessun nodo nascosto"); 
  if (vista[0] < 881) { const m = await menu(p); ok(m.righe > 15 && !m.invito, nome + ": menu completo (" + m.righe + " righe), niente invito"); }
  await ctx.close(); }

console.log("== telefono in orizzontale basso 750×340");
{ const { ctx, p } = await apri([750, 340, true]); await monta(p, BASE); const m = await menu(p); ok(m.tel && m.righe <= 13, "menu ridotto anche in orizzontale (" + m.righe + ")"); await ctx.close(); }

console.log("== «Copia il link» apre Condividi");
{ const { ctx, p } = await apri([390, 664, true]); await monta(p, BASE); await menu(p);
  await p.evaluate(() => document.querySelector("#m3Invito [data-act=share]").click()); await p.waitForTimeout(800);
  const o = await p.evaluate(() => { const m = [...document.querySelectorAll(".modal,[role=dialog]")].filter((e) => !e.hidden && e.getClientRects().length > 0 && /ondivid|ink/.test(e.textContent)); return m.length; });
  ok(o > 0, "si apre il foglio Condividi"); await ctx.close(); }

await b.close();
console.log(`\n${n - ko}/${n} controlli ok`); process.exit(ko ? 1 : 0);
