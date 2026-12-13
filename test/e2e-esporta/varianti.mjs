/* Banco di prova nel browser delle VARIANTI NELL'EDITOR (lotto 4, 13/12/2026), FUORI dalla CI come gli altri e2e-esporta.
   Progetto FINTO (nessun dato vero, nessun account): A) 2 varianti e 4 versioni; B) una sola variante (progetto di oggi, 3 versioni «Versione N»);
   C) schede a nome libero («Primo tempo» / «Secondo tempo»). A 1440 e 390 px: una scheda per variante, tendina con le versioni, menu «+ ▾»,
   finestra «Nuova variante», telefono (selettori Variante e Versione); nessuno scorrimento orizzontale, nessun errore in console.
   Uso: node test/e2e-esporta/varianti.mjs [cartella-foto]   (SP_ROOT=<albero servito> per la prova «prima» su main) */
import { chromium, pagina } from "./comune.mjs";
import { mkdirSync } from "node:fs"; import { join } from "node:path";
const OUT = process.argv[2]; if (OUT) mkdirSync(OUT, { recursive: true });
const PREFISSO = process.env.PREFISSO || "dopo";
let n = 0, ko = 0; const ok = (c, m) => { n++; if (!c) { ko++; console.log("  ✗", m); } else console.log("  ✓", m); };
const b = await chromium.launch();
const itm = (id, x) => ({ id, type: "batteria", x, y: 300, rot: 0 });
const MK = (spec) => ({ _doc: 1, active: spec.attiva, variants: spec.schede.map((x) => ({ id: x.id, name: x.name || "Versione " + x.v,
  state: Object.assign({ titolo: "Concerto di prova", evDate: "2026-12-22", luogo: "Teatro Prova", items: [itm("i1", 300 + (x.dx || 0))], inputs: [], outputs: [] },
    x.variante ? { variante: x.variante } : {}, x.v ? { versione: x.v } : {}, x.status ? { status: x.status } : {}, x.at ? { statusAt: x.at } : {}) })) });
const A = MK({ attiva: "b4", schede: [{ id: "a1", v: 1, variante: "Pedana unica 8×2 h40", status: "superato", at: "2026-12-09", dx: 10 }, { id: "a2", v: 2, variante: "Pedana unica 8×2 h40", status: "superato", at: "2026-12-10", dx: 20 },
  { id: "a3", v: 3, variante: "Pedana unica 8×2 h40", status: "revisione", at: "2026-12-11", dx: 30 }, { id: "b4", v: 4, variante: "Due pedane 1 m", dx: 40 }] });
const B = MK({ attiva: "w3", schede: [{ id: "w1", v: 1, dx: 10, status: "superato", at: "2026-12-09" }, { id: "w2", v: 2, dx: 20, status: "revisione", at: "2026-12-11" }, { id: "w3", v: 3, dx: 30 }] });
const C = MK({ attiva: "t1", schede: [{ id: "t1", name: "Primo tempo", dx: 10 }, { id: "t2", name: "Secondo tempo", dx: 20 }] });
async function apri(w, h, mob, doc) {
  const { ctx, p } = await pagina(b, [w, h, mob]);
  await p.evaluate((d) => { loadDoc(d); if (typeof setEventInputs === "function") setEventInputs(); render(); renderChannels(); fit(); renderVariantBar(); }, doc);
  await p.waitForTimeout(600); return { ctx, p };
}
const misura = (p) => p.evaluate(() => { const hdr = document.querySelector("header"); const bar = document.getElementById("variantBar"), q = bar.getBoundingClientRect();
  return { schede: [...bar.querySelectorAll(".vtab")].map((t) => ((t.getAttribute("aria-label") || t.firstChild.nodeValue) + " " + t.querySelector(".vtab-stt").textContent).replace(/\s+/g, " ").trim()), scroll: hdr.scrollWidth - hdr.clientWidth, barW: Math.round(q.width), visibile: !bar.hidden && q.width > 0, sx: document.documentElement.scrollWidth - innerWidth }; });
for (const [w, h, mob] of [[1440, 800, false], [390, 844, true]]) {
  const tag = w + "px";
  console.log("\n" + tag);
  /* A: 2 varianti, 4 versioni */
  let { ctx, p } = await apri(w, h, mob, A);
  if (!mob) {
    const m = await misura(p);
    ok(m.schede.length === 2 && /Pedana unica 8×2 h40 · v3 Inviata/.test(m.schede[0]) && /Due pedane 1 m · v4 Bozza/.test(m.schede[1]), tag + " A: 4 versioni = 2 schede: " + m.schede.join(" | "));
    ok(m.scroll <= 1 && m.sx <= 1, tag + " A: la riga alta non scorre in orizzontale");
    if (OUT) await p.screenshot({ path: join(OUT, `${PREFISSO}_A_barra_${w}.png`), clip: { x: 0, y: 0, width: w, height: 70 } });
    await p.evaluate(() => { const t = document.querySelector('.vtab[data-var="a3"]'); if (t && t.offsetParent !== null) t.click(); else switchVariant("a3"); }); await p.waitForTimeout(300);   /* passa alla variante A */
    await p.click(".vtab.on"); await p.waitForTimeout(300);   /* apre la tendina */
    const t = await p.evaluate(() => { const m = document.getElementById("variantMenu"), v = m.querySelectorAll("#variantMenuVer .mi-ver"), q = m.getBoundingClientRect();
      return { aperta: !m.hidden, ver: [...v].map((x) => x.textContent.replace(/\s+/g, " ").trim()), dentro: q.right <= innerWidth && q.bottom <= innerHeight, voci: [...m.querySelectorAll(".mi:not([hidden])")].map((x) => x.textContent.trim()) }; });
    ok(t.aperta && t.ver.length === 3 && /v3.*Inviata 11\/12/.test(t.ver[0]) && /v1.*Superata/.test(t.ver[2]), tag + " A: la tendina elenca le 3 versioni della variante: " + t.ver.join(" | "));
    ok(t.dentro && !t.voci.some((x) => /Nuova variante|Importa/.test(x)) && t.voci.some((x) => /Rinomina la variante/.test(x)) && !t.voci.some((x) => /^Rinomina…/.test(x)) && t.voci.length <= 12, tag + " A: la tendina sta nello schermo, «Rinomina la variante…» senza «Rinomina…» doppio, «Nuova variante»/«Importa» solo nel «+ ▾» (" + t.voci.join(" | ") + ")");
    if (OUT) await p.screenshot({ path: join(OUT, `${PREFISSO}_A_tendina_${w}.png`), clip: { x: 0, y: 0, width: w, height: 420 } });
    await p.keyboard.press("Escape");
    await p.click(".vtab-addm"); await p.waitForTimeout(300);
    const am = await p.evaluate(() => { const m = document.getElementById("variantAddMenu"); return { aperto: !m.hidden, voci: [...m.querySelectorAll(".mi")].map((x) => x.textContent.trim()) }; });
    ok(am.aperto && am.voci.length === 3 && /Nuova versione/.test(am.voci[0]) && /Nuova variante/.test(am.voci[1]) && /Importa/.test(am.voci[2]), tag + " A: il menu «+ ▾»: " + am.voci.join(" | "));
    if (OUT) await p.screenshot({ path: join(OUT, `${PREFISSO}_A_menu_piu_${w}.png`), clip: { x: 0, y: 0, width: w, height: 220 } });
    await p.click('#variantAddMenu [data-va="var"]'); await p.waitForTimeout(400);
    const d = await p.evaluate(() => { const o = document.getElementById("varNewModal"), q = o && o.querySelector(".dupBox").getBoundingClientRect(); return { c: !!o, att: !document.getElementById("varNewAttBox").hidden, sara: o && o.querySelector(".varNewSara").textContent, dentro: q && q.top >= 0 && q.bottom <= innerHeight }; });
    ok(d.c && !d.att && /Sarà la v5/.test(d.sara) && d.dentro, tag + " A: finestra «Nuova variante»: la variante ha già il nome, non lo richiede; «" + d.sara + "»");
    if (OUT) await p.screenshot({ path: join(OUT, `${PREFISSO}_A_finestra_nuova_${w}.png`) });
    await p.fill("#varNewNome", "Terza richiesta"); await p.click("#varNewCrea"); await p.waitForTimeout(500);
    const dopo = await misura(p);
    ok(dopo.schede.length === 3 && /Terza richiesta · v5 Bozza/.test(dopo.schede[2]), tag + " A: creata, 3 schede: " + dopo.schede.join(" | "));
  } else {
    await p.evaluate(() => window.toggleMobileMenu && window.toggleMobileMenu(true)); await p.waitForTimeout(500);
    const r = await p.evaluate(() => { const v = (id) => { const e = document.getElementById(id); return e && !e.hidden && e.offsetParent !== null; };
      return { var: v("mVarRow"), ver: v("mVerRow"), opzV: [...document.querySelectorAll("#mVariantSel option")].map((o) => o.textContent), opzW: [...document.querySelectorAll("#mVersionSel option")].map((o) => o.textContent), nuova: v("mVarNewVar"), ren: v("mVarRenVar") }; });
    ok(r.var && r.opzV.length === 2 && /Due pedane 1 m · v4/.test(r.opzV[1]), tag + " A: selettore Variante con 2 voci: " + r.opzV.join(" | "));
    ok(!r.ver, tag + " A: la variante aperta ha una versione sola: nessun selettore Versione");
    ok(r.nuova && r.ren, tag + " A: «+ Nuova variante…» e «Rinomina la variante…» in vista");
    await p.selectOption("#mVariantSel", "a3"); await p.waitForTimeout(300);
    await p.evaluate(() => window.toggleMobileMenu && window.toggleMobileMenu(true)); await p.waitForTimeout(400);
    const r2 = await p.evaluate(() => ({ ver: !document.getElementById("mVerRow").hidden, opz: [...document.querySelectorAll("#mVersionSel option")].map((o) => o.textContent) }));
    ok(r2.ver && r2.opz.length === 3 && /v3 · Inviata 11\/12/.test(r2.opz[0]), tag + " A: aperta l'altra variante: selettore Versione con 3 voci: " + r2.opz.join(" | "));
    if (OUT) await p.screenshot({ path: join(OUT, `${PREFISSO}_A_menu_telefono_${w}.png`) });
    await p.evaluate(() => window.toggleMobileMenu && window.toggleMobileMenu(false));
    await p.evaluate(() => promptNuovaVariante()); await p.waitForTimeout(400);
    const d = await p.evaluate(() => { const q = document.querySelector("#varNewModal .dupBox").getBoundingClientRect(); return { dentro: q.top >= 0 && q.bottom <= innerHeight && q.left >= 0 && q.right <= innerWidth, alto: document.getElementById("varNewNome").getBoundingClientRect().height }; });
    ok(d.dentro && d.alto >= 40, tag + " A: la finestra sta nello schermo e il campo è da dito (" + Math.round(d.alto) + " px)");
    if (OUT) await p.screenshot({ path: join(OUT, `${PREFISSO}_A_finestra_nuova_${w}.png`) });
  }
  ok(p.__err.length === 0, tag + " A: nessun errore in console" + (p.__err.length ? " — " + p.__err.slice(0, 2).join(" | ") : ""));
  await ctx.close();
  /* B: progetto di oggi, tre «Versione N» = una variante */
  ({ ctx, p } = await apri(w, h, mob, B));
  if (!mob) {
    const m = await misura(p);
    ok(m.schede.length === 1 && /^Versione 3 Bozza/.test(m.schede[0]), tag + " B: tre versioni senza variante = una scheda «Versione 3 ● Bozza ▾»: " + m.schede.join(" | "));
    if (OUT) await p.screenshot({ path: join(OUT, `${PREFISSO}_B_barra_${w}.png`), clip: { x: 0, y: 0, width: w, height: 70 } });
    await p.click(".vtab.on"); await p.waitForTimeout(300);
    const t = await p.evaluate(() => [...document.querySelectorAll("#variantMenuVer .mi-ver")].map((x) => x.textContent.replace(/\s+/g, " ").trim()));
    ok(t.length === 3 && /v2.*Inviata 11\/12/.test(t[1]), tag + " B: la tendina ha le 3 versioni: " + t.join(" | "));
    if (OUT) await p.screenshot({ path: join(OUT, `${PREFISSO}_B_tendina_${w}.png`), clip: { x: 0, y: 0, width: w, height: 420 } });
    await p.click('#variantMenuVer [data-vgo="w2"]'); await p.waitForTimeout(400);
    const s = await p.evaluate(() => ({ act: activeVar, banner: !document.getElementById("verBanner").hidden, tab: (document.querySelector(".vtab.on").getAttribute("aria-label") + " " + document.querySelector(".vtab.on .vtab-stt").textContent).trim() }));
    ok(s.act === "w2" && s.banner && /^Versione 2 Inviata/.test(s.tab), tag + " B: aperta la v2 (Inviata): sola lettura con banner, la scheda dice «" + s.tab + "»");
    if (OUT) await p.screenshot({ path: join(OUT, `${PREFISSO}_B_v2_chiusa_${w}.png`), clip: { x: 0, y: 0, width: w, height: 160 } });
    /* prima variante: il primo campo chiede il nome della disposizione che c'è */
    await p.evaluate(() => promptNuovaVariante()); await p.waitForTimeout(300);
    const d = await p.evaluate(() => ({ att: !document.getElementById("varNewAttBox").hidden }));
    ok(d.att, tag + " B: la prima volta la finestra chiede come si chiama la disposizione che c'è");
    await p.fill("#varNewAtt", "Con pedana"); await p.fill("#varNewNome", "Senza pedana"); await p.click("#varNewCrea"); await p.waitForTimeout(500);
    const dopo = await misura(p);
    ok(dopo.schede.length === 2 && /^Con pedana · v3 Bozza/.test(dopo.schede[0]) && /^Senza pedana · v4 Bozza/.test(dopo.schede[1]), tag + " B: dopo la prima variante: " + dopo.schede.join(" | "));
    if (OUT) await p.screenshot({ path: join(OUT, `${PREFISSO}_B_dopo_prima_variante_${w}.png`), clip: { x: 0, y: 0, width: w, height: 70 } });
  } else {
    await p.evaluate(() => window.toggleMobileMenu && window.toggleMobileMenu(true)); await p.waitForTimeout(500);
    const r = await p.evaluate(() => ({ var: !document.getElementById("mVarRow").hidden, ver: !document.getElementById("mVerRow").hidden, n: document.querySelectorAll("#mVersionSel option").length }));
    ok(!r.var && r.ver && r.n === 3, tag + " B: una sola variante, tre versioni: solo il selettore Versione (3 voci)");
    if (OUT) await p.screenshot({ path: join(OUT, `${PREFISSO}_B_menu_telefono_${w}.png`) });
  }
  ok(p.__err.length === 0, tag + " B: nessun errore in console" + (p.__err.length ? " — " + p.__err.slice(0, 2).join(" | ") : ""));
  await ctx.close();
  /* C: schede a nome libero, come prima */
  ({ ctx, p } = await apri(w, h, mob, C));
  if (!mob) {
    const m = await misura(p);
    ok(m.schede.length === 2 && /^Primo tempo/.test(m.schede[0]) && /^Secondo tempo/.test(m.schede[1]), tag + " C: «Primo tempo» e «Secondo tempo» una scheda ciascuno, come prima: " + m.schede.join(" | "));
    if (OUT) await p.screenshot({ path: join(OUT, `${PREFISSO}_C_barra_${w}.png`), clip: { x: 0, y: 0, width: w, height: 70 } });
    if (await p.locator('.vtab[data-var="t2"]').isVisible()) await p.click('.vtab[data-var="t2"]');
    else { await p.click(".vtab-all"); await p.waitForTimeout(200); await p.click('#variantAll [data-vgo="t2"]'); }   /* barra stretta: solo la aperta + «Tutte (N)» */
    await p.waitForTimeout(300);
    ok(await p.evaluate(() => activeVar === "t2"), tag + " C: un clic sull'altra scheda la apre");
  } else {
    await p.evaluate(() => window.toggleMobileMenu && window.toggleMobileMenu(true)); await p.waitForTimeout(500);
    const r = await p.evaluate(() => ({ var: !document.getElementById("mVarRow").hidden, ver: !document.getElementById("mVerRow").hidden, opz: [...document.querySelectorAll("#mVariantSel option")].map((o) => o.textContent) }));
    ok(r.var && !r.ver && r.opz.length === 2, tag + " C: due schede a nome libero: selettore Variante con 2 voci, nessun selettore Versione: " + r.opz.join(" | "));
  }
  ok(p.__err.length === 0, tag + " C: nessun errore in console" + (p.__err.length ? " — " + p.__err.slice(0, 2).join(" | ") : ""));
  await ctx.close();
}
/* LARGHEZZE DEL COMPUTER (rilettura 13/12 + verifica della regia): una scheda per variante DEVE vedersi a 1440 e a 1280 (con 2 varianti tutte e due; con 3 tutte e tre
   a 1440); «solo la aperta + Tutte» solo quando davvero non ci stanno. A 1440, 1280, 984: la scheda aperta si legge per intero o finisce con «…», nessuna scheda è
   tagliata dal bordo della barra, i rettangoli dei controlli della riga alta NON si sovrappongono, il titolo non scende sotto 96 px sopra i 1100 px. */
const NOMI = ["Pedana unica 8×2 h40", "Due pedane 1 m", "Con rampa", "Senza pedana"];
const AN = (nv) => nv === 2 ? A : MK({ attiva: "z" + (nv - 1), schede: Array.from({ length: nv }, (_, k) => ({ id: "z" + k, v: k + 1, variante: NOMI[k], dx: 10 * k, status: k === 0 ? "revisione" : undefined, at: k === 0 ? "2026-12-11" : undefined })) });
for (const titolo of ["Concerto di prova", "Concerto di fine anno al Teatro Comunale 2026"]) for (const w of [1440, 1280, 984]) for (const nv of [2, 4]) {
  const tag = w + "px " + (titolo.length > 20 ? "titolo lungo" : "titolo corto") + " " + nv + " varianti";
  const doc = JSON.parse(JSON.stringify(AN(nv))); doc.variants.forEach((v) => { v.state.titolo = titolo; });
  const { ctx, p } = await apri(w, 800, false, doc);
  await p.evaluate(() => { const i = document.getElementById("titolo"); i && i.dispatchEvent(new Event("input", { bubbles: true })); barraCompattaAggiorna(); mostraVarianteAttiva(); });
  await p.waitForTimeout(300);
  const m = await p.evaluate(() => { const hdr = document.querySelector("header"), bar = document.getElementById("variantBar"), q = bar.getBoundingClientRect(), on = bar.querySelector(".vtab.on"), o = on.getBoundingClientRect(), ti = document.getElementById("titolo").getBoundingClientRect();
    const vis = [...bar.querySelectorAll(".vtab")].filter((t) => getComputedStyle(t).display !== "none");
    const tutte = bar.querySelector(".vtab-all"), tutteV = !!tutte && getComputedStyle(tutte).display !== "none";
    /* controlli della riga alta, visibili e con una larghezza vera (i divisori da 1 px e i contenitori vuoti non contano) */
    const ctrl = [...hdr.children].filter((e) => { const c = getComputedStyle(e); const r = e.getBoundingClientRect(); return c.display !== "none" && c.visibility !== "hidden" && !e.hidden && r.width > 8 && r.height > 8 && !/^(tbdiv|tl-vis)$/.test(e.className) && e.id !== "variantMenu"; })
      .map((e) => ({ n: (e.id || e.className || e.tagName).toString().slice(0, 18), r: e.getBoundingClientRect() }));
    const sovr = []; for (let a = 0; a < ctrl.length; a++) for (let b2 = a + 1; b2 < ctrl.length; b2++) { const x = Math.min(ctrl[a].r.right, ctrl[b2].r.right) - Math.max(ctrl[a].r.left, ctrl[b2].r.left), y = Math.min(ctrl[a].r.bottom, ctrl[b2].r.bottom) - Math.max(ctrl[a].r.top, ctrl[b2].r.top); if (x > 1 && y > 1) sovr.push(ctrl[a].n + " × " + ctrl[b2].n + " (" + Math.round(x) + " px)"); }
    return { testo: (on.getAttribute("aria-label") || on.firstChild.nodeValue) + "", intera: o.left >= q.left - 1 && o.right <= q.right + 1, troncata: on.scrollWidth > on.clientWidth + 1 && !/…$/.test(on.firstChild.nodeValue),
      tagliata: vis.some((t) => { const r = t.getBoundingClientRect(); return r.left < q.left - 1 || r.right > q.right + 1; }), n: vis.length, tutte: tutteV, tutteTesto: tutteV ? tutte.innerText.trim() : "", solo: bar.classList.contains("solo-attiva"),
      tit: Math.round(ti.width), scroll: hdr.scrollWidth - hdr.clientWidth, sx: document.documentElement.scrollWidth - innerWidth, sovr, leggibile: /v\d/.test(on.textContent) }; });
  ok(m.intera && !m.troncata && !m.tagliata && m.leggibile, tag + ": scheda aperta intera e leggibile, nessuna tagliata dal bordo («" + m.testo + "», " + m.n + " in vista" + (m.solo ? ", solo l'aperta + «" + m.tutteTesto + "»" : "") + ")");
  ok(m.sovr.length === 0, tag + ": nessun controllo della riga alta ne copre un altro" + (m.sovr.length ? " — " + m.sovr.join("; ") : ""));
  ok(m.scroll <= 1 && m.sx <= 1, tag + ": la riga alta non scorre (" + m.scroll + " px)");
  if (w > 1100) ok(m.tit >= 96, tag + ": il titolo non scende sotto 96 px (" + m.tit + ")");
  if (w >= 1280) ok(!m.solo && m.n === nv, tag + ": con " + nv + " varianti si vedono TUTTE le schede, non solo l'aperta (" + m.n + " in vista) " + JSON.stringify({ solo: m.solo, tit: m.tit, scroll: m.scroll, sovr: m.sovr }));
  if (m.solo) ok(m.tutte && /^(Tutte \(\d+\)|\+\d+)$/.test(m.tutteTesto), tag + ": con la sola aperta compare «Tutte (N)» / «+N» (" + m.tutteTesto + ")");
  if (OUT) await p.screenshot({ path: join(OUT, `${PREFISSO}_${nv}varianti_barra_${w}${titolo.length > 20 ? "_titololungo" : ""}.png`), clip: { x: 0, y: 0, width: w, height: 70 } });
  ok(p.__err.length === 0, tag + ": nessun errore in console");
  await ctx.close();
}
/* telefono a 390 px, con 2 e con 4 varianti: selettore Variante con tutte le varianti */
for (const nv of [2, 4]) {
  const { ctx, p } = await apri(390, 844, true, AN(nv)); await p.evaluate(() => window.toggleMobileMenu && window.toggleMobileMenu(true)); await p.waitForTimeout(500);
  const r = await p.evaluate(() => ({ n: document.querySelectorAll("#mVariantSel option").length, vis: !document.getElementById("mVarRow").hidden }));
  ok(r.vis && r.n === nv, "390px " + nv + " varianti: il selettore Variante ha " + nv + " voci (" + r.n + ")");
  if (OUT) await p.screenshot({ path: join(OUT, `${PREFISSO}_${nv}varianti_menu_telefono_390.png`) });
  await ctx.close();
}
await b.close(); console.log(`\n${n - ko}/${n} ok`); process.exit(ko ? 1 : 0);
