/* Banco di prova nel browser di «IMPORTA E COPIA» (lotto 5, 13/12/2026), FUORI dalla CI come gli altri e2e-esporta.
   Account FINTO: il cloud è un oggetto in memoria (progetti inventati, nessun dato vero, nessuna rete) con la stessa forma di `window.__cloud`; conta ogni lettura e ogni scrittura.
   Prova, a 1440, 984 e 390 px: la finestra «Aggiungi una scena a…» sta nello schermo; si sceglie un altro progetto e una scheda; dice cosa porta (planimetria, cambi) e che numero prende;
   la variante nuova entra con numero e nome del progetto d'origine; l'origine NON cambia (documento, updated_at, zero scritture); poi la strada «da un file» come nuova versione.
   Uso: node test/e2e-esporta/importa.mjs [cartella-foto]   */
import { chromium, pagina } from "./comune.mjs";
import { mkdirSync } from "node:fs"; import { join } from "node:path";
const OUT = process.argv[2]; if (OUT) mkdirSync(OUT, { recursive: true });
let n = 0, ko = 0; const ok = (c, m) => { n++; if (!c) { ko++; console.log("  ✗", m); } else console.log("  ✓", m); };
const b = await chromium.launch();
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const it = (id, x) => ({ id, type: "batteria", x, y: 300, rot: 0 });
const scena = (id, name, v, extra) => ({ id, name, state: Object.assign({ titolo: "Lora 2027 – orchestra completa", luogo: "Teatro Finto", evDate: "2027-03-01", items: [it("y1", 300), it("y2", 500)], inputs: [], outputs: [], versione: v }, extra || {}) });
const CORRENTE = { _doc: 1, active: "c1", variants: [{ id: "c1", name: "Versione 3", state: { titolo: "Lora 2027 – orchestra ridotta", luogo: "Teatro Finto", evDate: "2027-03-01", items: [it("i1", 300)], inputs: [], outputs: [], versione: 3 } }] };
const RIGHE = {
  p2: { title: "Lora 2027 – orchestra completa", updated_at: "2026-12-12T10:00:00Z", venue_image: JSON.stringify({ _venueDoc: 1, active: "o4", images: { o4: { name: "pianta", _dataUrl: PNG, _imgW: 1, _imgH: 1 } } }),
    data: { _doc: 1, active: "o4", shareLinks: { o4: "TOKEN-SEGRETO" }, shareLegacy: "o4", variants: [
      scena("o4", "organico 27 · pedana unica 8×2 h40", 4, { variante: "Pedana unica 8×2 h40", venue: { name: "pianta" }, cambi: [{ id: "c1", nome: "Cambio 1", quando: "dopo il 3° brano", esce: ["y1"], entra: [], sposta: [] }] }),
      scena("o5", "organico 27 · due pedane 1 m", 5, { variante: "Due pedane 1 m", status: "revisione" })] } },
  p3: { title: "Pooh – ensemble", updated_at: "2026-12-10T09:00:00Z", venue_image: null, data: { _doc: 1, active: "z1", variants: [scena("z1", "Versione 1", 1)] } } };
async function apri(w, h, mob) {
  const { ctx, p } = await pagina(b, [w, h, mob]);
  await p.evaluate(([d, righe]) => {
    window.__fake = { righe: JSON.parse(JSON.stringify(righe)), prima: JSON.stringify(righe), scritture: 0, letture: [] };
    const F = window.__fake, w = () => { F.scritture++; };
    window.__cloudNeedsFlush = () => false;   /* l'autosave vero non c'è: niente salvataggi in sospeso da aspettare */
    window.__cloud = Object.assign(window.__cloud || {}, { user: () => ({ id: "u" }), currentId: () => "p1", currentRev: () => "r1", setCurrentId: () => {}, allinea: (cb) => cb({ esito: "ok", condiviso: false }),
      elencoProgetti: (cb) => setTimeout(() => cb([{ id: "p1", title: "Lora 2027 – orchestra ridotta", updated_at: "2026-12-13T09:00:00Z" }].concat(Object.keys(F.righe).map((k) => ({ id: k, title: F.righe[k].title, updated_at: F.righe[k].updated_at })))), 80),
      leggiProgetto: (id, cb) => { F.letture.push(id); setTimeout(() => cb(F.righe[id] ? JSON.parse(JSON.stringify(F.righe[id])) : null), 120); },
      creaProgetto: w, save: w, clearShareTokenFor: w, ensureShareTokenFor: w, open: w });
    loadDoc(d); if (typeof setEventInputs === "function") setEventInputs(); render(); renderChannels(); fit(); renderVariantBar();
  }, [CORRENTE, RIGHE]);
  await p.waitForTimeout(600); return { ctx, p };
}
async function apriFinestra(p, mob) {
  if (mob) await p.evaluate(() => document.getElementById("mVarImp").click());   /* sul telefono il gruppo «Versioni» del menu compare solo con più di una versione (M3, 12/12): con una sola, si apre da codice */
  else { await p.evaluate(() => document.querySelector(".vtab-addm").click());   /* a 984 px con un titolo lungo il titolo copre «+ ▾» (c'era già prima del lotto 4: segnalato): si apre da codice */
    await p.waitForTimeout(250); await p.click('#variantAddMenu [data-va="imp"]'); }
  await p.waitForSelector("#impNewModal .impBox"); await p.waitForTimeout(400);
}
const dentro = (p) => p.evaluate(() => { const bx = document.querySelector("#impNewModal .impBox"), q = bx.getBoundingClientRect(), a = document.getElementById("impAggiungi").getBoundingClientRect();
  return { dentro: q.top >= 0 && q.bottom <= innerHeight && q.left >= 0 && q.right <= innerWidth, bottoneVisibile: a.bottom <= innerHeight && a.top >= 0, sx: document.documentElement.scrollWidth - innerWidth, scroll: bx.scrollHeight > bx.clientHeight + 1 }; });
for (const [w, h, mob] of (process.env.SOLO_W ? [[+process.env.SOLO_W, 800, process.env.SOLO_W < 500]] : [[1440, 800, false], [984, 700, false], [390, 844, true]])) {
  const tag = w + "px";
  console.log("\n" + tag);
  const { ctx, p } = await apri(w, h, mob);
  await apriFinestra(p, mob);
  let e = await p.evaluate(() => ({ progetti: [...document.querySelectorAll("#impProj option")].map((o) => o.textContent), da: document.querySelector('input[name="impDa"]:checked').value, agg: document.getElementById("impAggiungi").disabled }));
  ok(e.progetti.length === 3 && /Scegli un progetto/.test(e.progetti[0]) && !e.progetti.some((x) => /orchestra ridotta/.test(x)) && /orchestra completa/.test(e.progetti[1]), tag + ": l'elenco ha gli ALTRI progetti, non quello aperto: " + e.progetti.join(" | "));
  ok(e.da === "progetto" && e.agg, tag + ": parte da «un altro mio progetto» e «Aggiungi» è spento finché non c'è una scheda");
  if (OUT) await p.screenshot({ path: join(OUT, `${tag}_1_finestra.png`) });
  await p.selectOption("#impProj", "p2"); await p.waitForSelector("#impSchedaBox:not([hidden])"); await p.waitForTimeout(300);
  e = await p.evaluate(() => ({ opz: [...document.querySelectorAll("#impScheda option")].map((o) => o.textContent), porta: document.getElementById("impPorta").textContent, num: document.getElementById("impNum").textContent, nome: document.getElementById("impNome").value,
    varNome: document.getElementById("impVarNome").value, attBox: !document.getElementById("impAttBox").hidden, agg: document.getElementById("impAggiungi").disabled, letture: window.__fake.letture.slice() }));
  ok(e.opz.length === 2 && /v4/.test(e.opz[0]) && /v5/.test(e.opz[1]), tag + ": le schede del progetto scelto: " + e.opz.join(" | "));
  ok(/planimetria/.test(e.porta) && /1 cambio di palco/.test(e.porta) && /2 elementi/.test(e.porta), tag + ": dice cosa porta: «" + e.porta + "»");
  ok(/v4/.test(e.num) && /libera/.test(e.num) && e.nome === "organico 27 · pedana unica 8×2 h40" && e.varNome === "Pedana unica 8×2 h40", tag + ": numero e nome liberi si tengono («" + e.num + "»)");
  ok(e.attBox && !e.agg && e.letture.join() === "p2", tag + ": la principale va nominata; «Aggiungi» acceso; letto solo p2");
  const d1 = await dentro(p); ok(d1.dentro && d1.bottoneVisibile && d1.sx <= 1, tag + ": la finestra sta nello schermo, «Aggiungi» si vede, niente scorrimento laterale" + (d1.scroll ? " (scorre dentro)" : ""));
  if (OUT) await p.screenshot({ path: join(OUT, `${tag}_2_progetto_scelto.png`) });
  /* i due nomi uguali → errore; poi nome buono */
  await p.fill("#impAtt", "Pedana unica 8×2 h40"); await p.click("#impAggiungi"); await p.waitForTimeout(200);
  ok(await p.evaluate(() => !document.getElementById("impErr").hidden && /diversi/.test(document.getElementById("impErr").textContent) && !!document.getElementById("impNewModal")), tag + ": due nomi uguali → errore, la finestra resta");
  await p.fill("#impAtt", "Organico ridotto");
  await p.click("#impAggiungi"); await p.waitForTimeout(700);
  e = await p.evaluate(() => { syncActiveVariant(); return { n: VARIANTS.length, vs: VARIANTS.map((v) => [v.state.variante, v.state.versione, v.name]), att: [state.variante, state.versione, state.status], cambi: (state.cambi || []).length, pianta: !!(venueImgCache[activeVar] && venueImgCache[activeVar]._dataUrl),
    titolo: state.titolo, token: JSON.stringify(VARIANTS).includes("TOKEN-SEGRETO") || JSON.stringify(DOC_EXTRA || {}).includes("TOKEN-SEGRETO"), aperta: !!document.getElementById("impNewModal"),
    barra: [...document.querySelectorAll("#variantBar .vtab")].filter((t) => getComputedStyle(t).display !== "none").map((t) => (t.getAttribute("aria-label") || t.textContent).replace(/\s+/g, " ").trim()) }; });
  ok(e.n === 2 && e.vs[0][0] === "Organico ridotto" && e.vs[1][0] === "Pedana unica 8×2 h40" && e.vs[1][1] === 4 && e.vs[1][2] === "organico 27 · pedana unica 8×2 h40", tag + ": variante nuova, v4 e nome del progetto d'origine; la principale ha il nome: " + JSON.stringify(e.vs));
  ok(e.att.join() === "Pedana unica 8×2 h40,4,bozza" && e.cambi === 1 && e.pianta && e.titolo === "Lora 2027 – orchestra ridotta", tag + ": Bozza, con i cambi e la planimetria; il titolo resta quello di questo progetto");
  ok(!e.token && !e.aperta, tag + ": nessuna chiave di link dell'origine nel progetto; finestra chiusa");
  if (!mob) ok(w >= 1280 ? e.barra.length === 2 : e.barra.length >= 1, tag + ": la barra ha una scheda per variante (sotto i 1280 px solo l'aperta più «Tutte»): " + e.barra.join(" | "));
  if (OUT) await p.screenshot({ path: join(OUT, `${tag}_3_dopo.png`) });
  const F = await p.evaluate(() => ({ scritture: window.__fake.scritture, uguale: JSON.stringify(window.__fake.righe) === window.__fake.prima, upd: window.__fake.righe.p2.updated_at, letture: window.__fake.letture.slice() }));
  ok(F.scritture === 0 && F.uguale && F.upd === "2026-12-12T10:00:00Z", tag + ": l'origine è intatta: " + F.scritture + " scritture, stesso documento, updated_at " + F.upd);
  /* da un file: nuova versione della variante appena creata */
  await apriFinestra(p, mob);
  await p.click('input[name="impDa"][value="file"]'); await p.waitForTimeout(200);
  const file = { _doc: 1, active: "f1", variants: [{ id: "f1", name: "Versione 4", state: { titolo: "Altro", items: [it("q1", 100), it("q2", 200), it("q3", 300)], inputs: [], outputs: [], versione: 4 } }] };
  await p.setInputFiles("#importVersionFile", { name: "altro.stageplot.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) });
  await p.waitForSelector("#impSchedaBox:not([hidden])"); await p.waitForTimeout(300);
  e = await p.evaluate(() => ({ num: document.getElementById("impNum").textContent, porta: document.getElementById("impPorta").textContent, nota: document.getElementById("impNonCambia").textContent }));
  ok(/La v4 c'è già/.test(e.num) && /v5/.test(e.num) && /3 elementi/.test(e.porta) && /file non cambia/i.test(e.nota), tag + ": la v4 c'è già → diventa la v5 («" + e.num + "»); dal file: «" + e.nota.slice(0, 40) + "…»");
  await p.click('input[name="impDove"][value="versione"]'); await p.waitForTimeout(200);
  const gr = await p.evaluate(() => [...document.querySelectorAll("#impGr option")].map((o) => o.textContent));
  ok(gr.length === 2 && /Organico ridotto/.test(gr[0]) && /Pedana unica/.test(gr[1]), tag + ": «nuova versione della variante» elenca le varianti che ci sono: " + gr.join(" | "));
  const d2 = await dentro(p); ok(d2.dentro && d2.bottoneVisibile && d2.sx <= 1, tag + ": anche dal file la finestra sta nello schermo");
  if (OUT) await p.screenshot({ path: join(OUT, `${tag}_4_da_file.png`) });
  await p.evaluate(() => { window.__toasts = []; const t0 = window.__toast; window.__toast = (m, e) => { window.__toasts.push(m); if (t0) t0(m, e); }; });
  await p.selectOption("#impGr", { index: 1 }); await p.click("#impAggiungi"); await p.waitForTimeout(700);
  e = await p.evaluate(() => { syncActiveVariant(); return { vs: VARIANTS.map((v) => [v.state.variante, v.state.versione]), att: [state.variante, state.versione, state.items.length], gruppi: gruppiVarianti().map((g) => [g.nome, g.idx.length]) }; });
  if (e.vs.length !== 3) console.log("     toast:", JSON.stringify(await p.evaluate(() => ({ t: window.__toasts, aperta: !!document.getElementById("impNewModal"), err: (document.getElementById("impErr") || {}).textContent, gr: (document.getElementById("impGr") || {}).value }))));
  ok(e.vs.length === 3 && e.att.join() === "Pedana unica 8×2 h40,5,3" && e.gruppi[1][1] === 2, tag + ": nuova versione v5 nella variante scelta: " + JSON.stringify(e.gruppi));
  ok(p.__err.length === 0, tag + ": nessun errore in console" + (p.__err.length ? " — " + p.__err.slice(0, 2).join(" | ") : ""));
  await ctx.close();
}
await b.close(); console.log(`\n${n - ko}/${n} ok`); process.exit(ko ? 1 : 0);
