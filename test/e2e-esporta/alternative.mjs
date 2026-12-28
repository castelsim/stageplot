/* Banco di prova nel browser delle ALTERNATIVE (lotto «A+B», 13/12/2026), FUORI dalla CI come gli altri e2e-esporta. Sostituisce varianti.mjs (le schede non ci sono più).
   Progetti FINTI (nessun dato vero, nessun account): 1, 2 e 4 alternative (una «nata da»), titolo corto e lungo, nomi lunghi.
   A 1440, 1280, 984 e 390 px: UN pulsante «Nome · v7 ▾» senza sovrapposizioni e senza scorrimento orizzontale, tendina e finestra dentro lo schermo,
   «Riparti da questa» (la vecchia resta com'è), campo «cosa è cambiato», telefono = pannello dal basso; nessun errore in console.
   Uso: node test/e2e-esporta/alternative.mjs [cartella-foto]   (SP_ROOT=<albero servito> per provare un altro albero) */
import { chromium, pagina } from "./comune.mjs";
import { mkdirSync } from "node:fs"; import { join } from "node:path";
const OUT = process.argv[2]; if (OUT) mkdirSync(OUT, { recursive: true });
/* L'app usa il font di sistema (San Francisco sul Mac, Roboto/Liberation su Linux): su Linux le stesse lettere larghe 3 px in più lasciano al nome 92 px invece di 95 (CI, 23/12/2026). Sul Mac la soglia resta 95. */
const SOGLIA_NOME = process.platform === "darwin" ? 95 : 88;
let n = 0, ko = 0; const ok = (c, m) => { n++; if (!c) { ko++; console.log("  ✗", m); } else console.log("  ✓", m); };
const b = await chromium.launch();
const itm = (id, x) => ({ id, type: "batteria", x, y: 300, rot: 0 });
const MK = (spec, titolo) => ({ _doc: 1, active: spec.attiva, variants: spec.schede.map((x) => ({ id: x.id, name: x.name || "Versione " + x.v,
  state: Object.assign({ titolo: titolo || "Lora 2027", evDate: "2026-12-22", luogo: "Teatro Prova", items: [itm("i1", 300 + (x.dx || 0))], inputs: [], outputs: [] },
    x.variante ? { variante: x.variante } : {}, x.nataDa ? { nataDa: x.nataDa } : {}, x.cosa ? { cosaCambiato: x.cosa } : {}, x.v ? { versione: x.v } : {}, x.status ? { status: x.status } : {}, x.at ? { statusAt: x.at } : {}) })) });
const D1 = MK({ attiva: "w3", schede: [{ id: "w1", v: 1, dx: 10, status: "superato", at: "2026-12-09" }, { id: "w2", v: 2, dx: 20, status: "revisione", at: "2026-12-11" }, { id: "w3", v: 3, dx: 30 }] });
const D2 = MK({ attiva: "a7", schede: [{ id: "a5", v: 5, variante: "Orchestra completa", status: "superato", at: "2026-12-09", cosa: "Prima disposizione" }, { id: "a6", v: 6, variante: "Orchestra completa", status: "revisione", at: "2026-12-11", cosa: "Archi a coppie" },
  { id: "a7", v: 7, variante: "Orchestra completa", cosa: "Spostati i corni (richiesta teatro)" }, { id: "r8", v: 1, variante: "Orchestra ridotta" }] });
const D4 = MK({ attiva: "p9", schede: [{ id: "a7", v: 7, variante: "Orchestra completa", status: "revisione", at: "2026-12-11" }, { id: "p8", v: 1, variante: "1 pedana", nataDa: "Orchestra completa" }, { id: "p9", v: 1, variante: "3 pedane con nome molto lungo per il teatro", nataDa: "Orchestra completa", cosa: "Tre pedane" }, { id: "r10", v: 1, variante: "Orchestra ridotta" }] },
  "Concerto di Natale con orchestra e coro, edizione speciale 2027");
async function apri(w, h, mob, doc) {
  const { ctx, p } = await pagina(b, [w, h, mob]);
  await p.evaluate((d) => { loadDoc(d); if (typeof setEventInputs === "function") setEventInputs(); render(); renderChannels(); fit(); renderVariantBar(); }, doc);
  await p.waitForTimeout(600); return { ctx, p };
}
/* nessuna sovrapposizione fra i controlli visibili della riga alta; la riga non scorre; il pulsante intero (nome con «…», «· vN» e pallino interi) */
const barra = (p) => p.evaluate(() => {
  const h = document.querySelector("header"), btn = document.getElementById("altBtn"), q = btn.getBoundingClientRect();
  const vis = [...h.children].filter((e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 4 && r.height > 4 && cs.display !== "none" && cs.visibility !== "hidden" && !e.hidden && r.top < 80 && !e.classList.contains("tl-vis") && !e.classList.contains("veste-cella"); });   /* veste-cella = la casella disegnata DIETRO ogni comando della Tavola (la controlla tavola-testata) */
  const ov = []; for (let i = 0; i < vis.length; i++) for (let j = i + 1; j < vis.length; j++) { const a = vis[i].getBoundingClientRect(), c = vis[j].getBoundingClientRect(); if (a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1) ov.push((vis[i].id || vis[i].className || vis[i].tagName) + " × " + (vis[j].id || vis[j].className || vis[j].tagName)); }
  const v = btn.querySelector(".alt-v"), rv = v.getBoundingClientRect(), nm = btn.querySelector(".alt-n");
  return { testo: btn.textContent.replace(/\s+/g, " ").trim(), w: Math.round(q.width), scroll: h.scrollWidth - h.clientWidth, sx: document.documentElement.scrollWidth - innerWidth, ov,
    vIntero: rv.right <= q.right + 0.5 && rv.left >= q.left - 0.5, nomeTagliato: nm ? nm.scrollWidth > nm.clientWidth + 1 : false, nomeW: nm ? Math.round(nm.clientWidth) : 0, nomeIntero: nm ? nm.scrollWidth <= nm.clientWidth + 1 : true, titolo: Math.round(document.getElementById("titolo").getBoundingClientRect().width), visibile: q.width > 20 && q.right <= innerWidth };
});
for (const [w, h, mob] of [[1440, 800, false], [1280, 720, false], [984, 700, false], [390, 844, true]]) {
  const tag = w + "px";
  console.log("\n" + tag);
  for (const [nome, doc, nAlt] of [["1 alternativa", D1, 1], ["2 alternative", D2, 2], ["4 alternative", D4, 4]]) {
    const { ctx, p } = await apri(w, h, mob, doc);
    if (!mob) {
      const m = await barra(p);
      if (nAlt > 1) { const min = w >= 1101 ? SOGLIA_NOME : 65; ok(m.nomeIntero || m.nomeW >= min, `${tag} ${nome}: del nome dell'alternativa si leggono ${m.nomeW} px (≥ ${min}, o per intero)`); }
      ok(m.w <= 181 && m.w >= (w >= 1101 ? 169 : 139) || nAlt === 1, `${tag} ${nome}: il pulsante sta entro 180 px (${m.w})`);
      ok(m.visibile && m.vIntero && m.scroll <= 1 && m.sx <= 1 && m.ov.length === 0, `${tag} ${nome}: «${m.testo}» (${m.w} px) — nessuna sovrapposizione, riga non scorre, «· vN» intero${m.ov.length ? " ✗ " + m.ov.join(", ") : ""}`);
      ok(m.titolo >= 50, `${tag} ${nome}: il titolo resta leggibile (${m.titolo} px)`);
      if (OUT) await p.screenshot({ path: join(OUT, `${w}_${nAlt}alt_chiusa.png`), clip: { x: 0, y: 0, width: w, height: 64 } });
      await p.click("#altBtn"); await p.waitForTimeout(250);
      const t = await p.evaluate(() => { const m = document.getElementById("variantMenu"), q = m.getBoundingClientRect(); return { aperta: !m.hidden, righe: [...m.querySelectorAll(".alt-row")].map((x) => x.textContent.replace(/\s+/g, " ").trim()), ind: m.querySelectorAll(".alt-row.ind").length, dentro: q.left >= 0 && q.right <= innerWidth && q.bottom <= innerHeight, exp: document.getElementById("altBtn").getAttribute("aria-expanded"),
        voci: [...m.querySelectorAll(":scope > .mi")].map((x) => x.textContent.trim()) }; });
      ok(t.aperta && t.exp === "true" && t.righe.length === nAlt && t.dentro, `${tag} ${nome}: la tendina elenca ${nAlt} alternative, dentro lo schermo: ${t.righe.join(" | ")}`);
      ok(nAlt !== 4 || t.ind === 2, `${tag} ${nome}: le «nate da» sono rientrate (${t.ind})`);
      ok(t.voci.includes("Tutte le versioni…") && t.voci.includes("+ Nuova alternativa…"), `${tag} ${nome}: «Tutte le versioni…» e «+ Nuova alternativa…»`);
      if (OUT) await p.screenshot({ path: join(OUT, `${w}_${nAlt}alt_tendina.png`), clip: { x: 0, y: 0, width: w, height: Math.min(h, 420) } });
      await p.click('#variantMenu [data-vm="all"]'); await p.waitForTimeout(300);
    } else {
      await p.evaluate(() => window.toggleMobileMenu && window.toggleMobileMenu(true)); await p.waitForTimeout(500);
      const r = await p.evaluate(() => { const e = document.getElementById("mAltOpen"); return { vis: !!e && !e.hidden && e.offsetParent !== null, lbl: document.getElementById("mAltLbl").textContent }; });
      ok(r.vis && /v\d+/.test(r.lbl), `${tag} ${nome}: nel menu del telefono la riga «Alternative e versioni…» dice «${r.lbl}»`);
      if (OUT) await p.screenshot({ path: join(OUT, `${w}_${nAlt}alt_chiusa.png`) });
      await p.click("#mAltOpen"); await p.waitForTimeout(400);
    }
    /* finestra */
    const f = await p.evaluate(() => { const o = document.getElementById("altWin"), bx = o && o.querySelector(".alt-box"), q = bx && bx.getBoundingClientRect();
      return { c: !!o, alt: o ? o.querySelectorAll("[data-agp]").length : 0, ver: o ? o.querySelectorAll(".alt-vr").length : 0, dentro: !!q && q.left >= -0.5 && q.right <= innerWidth + 0.5 && q.top >= -0.5 && q.bottom <= innerHeight + 0.5, basso: !!q && Math.abs(q.bottom - innerHeight) < 2,
        rien: o ? o.querySelectorAll(".alt-lr.ind").length : 0, scrollO: document.documentElement.scrollWidth - innerWidth }; });
    ok(f.c && f.alt === nAlt && f.dentro && f.scrollO <= 1, `${tag} ${nome}: la finestra c'è, ${f.alt} alternative a sinistra, ${f.ver} versioni a destra, dentro lo schermo`);
    if (mob) ok(f.basso, `${tag} ${nome}: sul telefono è un pannello dal basso`);
    if (OUT) await p.screenshot({ path: join(OUT, `${w}_${nAlt}alt_finestra.png`) });
    if (nAlt === 2) {
      /* tastiera: Tab e Maiusc+Tab restano nella finestra; Esc la chiude e il fuoco torna al pulsante (desktop) */
      let fuori = 0; for (let i = 0; i < 16; i++) { await p.keyboard.press("Tab"); if (!(await p.evaluate(() => !!document.activeElement.closest("#altWin")))) fuori++; }
      for (let i = 0; i < 4; i++) { await p.keyboard.press("Shift+Tab"); if (!(await p.evaluate(() => !!document.activeElement.closest("#altWin")))) fuori++; }
      ok(fuori === 0, `${tag}: Tab e Maiusc+Tab girano dentro la finestra (usciti ${fuori} volte su 20)`);
      await p.keyboard.press("Escape"); await p.waitForTimeout(150);
      const chiusa = await p.evaluate(() => ({ via: !document.getElementById("altWin"), btn: document.activeElement && document.activeElement.id }));
      ok(chiusa.via, `${tag}: Esc chiude la finestra`);
      if (!mob) ok(chiusa.btn === "altBtn", `${tag}: alla chiusura il fuoco torna al pulsante (${chiusa.btn})`);
      if (!mob) { await p.click("#altBtn"); await p.waitForTimeout(200); await p.keyboard.press("ArrowDown"); await p.waitForTimeout(100);
        const fr = await p.evaluate(() => document.activeElement.className); ok(/alt-row|mi/.test(fr), `${tag}: nella tendina le frecce muovono il fuoco (${fr})`);
        await p.keyboard.press("Escape"); await p.waitForTimeout(100); ok(await p.evaluate(() => document.getElementById("variantMenu").hidden), `${tag}: Esc chiude la tendina`);
      }
      await p.evaluate(() => (typeof apriFinestraAlternative === "function") && apriFinestraAlternative()); await p.waitForTimeout(300);
      /* «cosa è cambiato»: si scrive nel campo della versione scelta e resta */
      const v0 = await p.evaluate(() => JSON.stringify(VARIANTS.find((v) => v.id === "a6").state));
      await p.evaluate(() => document.querySelector('#altWin [data-vsel="a6"]').click()); await p.waitForTimeout(200);
      await p.fill("#altWin .alt-nota", "Violini in due gruppi"); await p.keyboard.press("Enter"); await p.waitForTimeout(300);
      const nota = await p.evaluate(() => VARIANTS.find((v) => v.id === "a6").state.cosaCambiato);
      ok(nota === "Violini in due gruppi", `${tag}: la riga «cosa è cambiato» si scrive sulla versione scelta (anche se Inviata)`);
      await p.evaluate(() => document.querySelector('#altWin [data-vsel="a6"]').click()); await p.waitForTimeout(150);
      await p.click('#altWin [data-aw="riparti"]'); await p.waitForTimeout(600);
      const rp = await p.evaluate(() => { syncActiveVariant(); const v = VARIANTS.find((x) => x.id === "a6"), nuova = VARIANTS[VARIANTS.length - 1]; return { chiusa: !document.getElementById("altWin"), n: VARIANTS.length, vecchia: JSON.stringify(v.state), nuovaN: nuova.state.versione, att: activeVar === nuova.id, alt: nuova.state.variante, cosa: nuova.state.cosaCambiato }; });
      ok(rp.chiusa && rp.n === 5 && rp.nuovaN === 8 && rp.att && rp.alt === "Orchestra completa" && rp.cosa === undefined, `${tag}: «Riparti da questa» crea la v8 nella stessa alternativa e la apre (senza la riga della v6)`);
      ok(rp.vecchia.replace(/"cosaCambiato":"[^"]*",?/, "") === v0.replace(/"cosaCambiato":"[^"]*",?/, "") && /Violini in due gruppi/.test(rp.vecchia), `${tag}: la v6 resta com'era (con la riga appena scritta)`);
      const m2 = await barra(p); ok(m2.ov.length === 0 && m2.vIntero, `${tag}: dopo la v8 il pulsante dice «${m2.testo}» senza sovrapposizioni`);
    } else await p.keyboard.press("Escape");
    ok(p.__err.length === 0, `${tag} ${nome}: nessun errore in console${p.__err.length ? " — " + p.__err[0] : ""}`);
    await ctx.close();
  }
}
console.log(`\n${n - ko}/${n} verifiche ok`);
await b.close(); process.exit(ko ? 1 : 0);
