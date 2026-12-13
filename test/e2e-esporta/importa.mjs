/* Banco di prova nel browser di «IMPORTA O COPIA UNA SCENA» (lotto 5, 13/12/2026, sopra le Alternative), FUORI dalla CI come gli altri e2e-esporta.
   Account FINTO: il cloud è un oggetto in memoria (progetti inventati, nessun dato vero, nessuna rete) con la stessa forma di `window.__cloud`; conta ogni lettura e ogni scrittura.
   Prova, a 1440, 984 e 390 px: dalla voce «Importa o copia una scena…» (tendina; sul telefono dalla finestra delle alternative) si apre la finestra, che sta nello schermo;
   si sceglie un altro progetto e una scheda; dice cosa porta e che numero prende DENTRO l'alternativa di arrivo; arriva come nuova versione di una alternativa e come nuova alternativa
   (da progetto e da file); l'origine NON cambia (documento, updated_at, zero scritture, nessuna chiave di link).
   Uso: node test/e2e-esporta/importa.mjs [cartella-foto]   (SP_ROOT=<albero servito> per provare un altro albero) */
import { chromium, pagina } from "./comune.mjs";
import { mkdirSync } from "node:fs"; import { join } from "node:path";
const OUT = process.argv[2]; if (OUT) mkdirSync(OUT, { recursive: true });
let n = 0, ko = 0; const ok = (c, m) => { n++; if (!c) { ko++; console.log("  ✗", m); } else console.log("  ✓", m); };
const b = await chromium.launch();
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const it = (id, x) => ({ id, type: "batteria", x, y: 300, rot: 0 });
const scena = (id, name, v, extra) => ({ id, name, state: Object.assign({ titolo: "Lora 2027 – orchestra completa", luogo: "Teatro Finto", evDate: "2027-03-01", items: [it("y1", 300), it("y2", 500)], inputs: [], outputs: [], versione: v }, extra || {}) });
const cur = (id, name, v, alt, extra) => ({ id, name, state: Object.assign({ titolo: "Lora 2027", luogo: "Teatro Finto", evDate: "2027-03-01", items: [it("i" + id, 300)], inputs: [], outputs: [], versione: v, variante: alt }, extra || {}) });
const CORRENTE = { _doc: 1, active: "r2", variants: [cur("c1", "Versione 1", 1, "Orchestra completa", { status: "revisione", statusAt: "2026-12-10" }), cur("r1", "Versione 1", 1, "Orchestra ridotta", { status: "superato", statusAt: "2026-12-09" }), cur("r2", "Versione 2", 2, "Orchestra ridotta")] };
const RIGHE = {
  p2: { title: "Lora 2027 – prova teatro", updated_at: "2026-12-12T10:00:00Z", venue_image: JSON.stringify({ _venueDoc: 1, active: "o4", images: { o4: { name: "pianta", _dataUrl: PNG, _imgW: 1, _imgH: 1 } } }),
    data: { _doc: 1, active: "o4", shareLinks: { o4: "TOKEN-SEGRETO" }, shareLegacy: "o4", variants: [
      scena("o4", "completa · pedana unica", 1, { variante: "Orchestra completa", venue: { name: "pianta" }, nataDa: "Boh", cosaCambiato: "nota interna", cambi: [{ id: "c1", nome: "Cambio 1", quando: "dopo il 3° brano", esce: ["y1"], entra: [], sposta: [] }] }),
      scena("o5", "due pedane 1 m", 5, { variante: "Due pedane 1 m", status: "revisione" })] } },
  p3: { title: "Pooh – ensemble", updated_at: "2026-12-10T09:00:00Z", venue_image: null, data: { _doc: 1, active: "z1", variants: [scena("z1", "Versione 1", 1)] } } };
async function apri(w, h, mob) {
  const { ctx, p } = await pagina(b, [w, h, mob]);
  await p.evaluate(([d, righe]) => {
    window.__fake = { righe: JSON.parse(JSON.stringify(righe)), prima: JSON.stringify(righe), scritture: 0, letture: [] };
    const F = window.__fake, w = () => { F.scritture++; };
    window.__cloudNeedsFlush = () => false;   /* l'autosave vero non c'è: niente salvataggi in sospeso da aspettare */
    window.__cloud = Object.assign(window.__cloud || {}, { user: () => ({ id: "u" }), currentId: () => "p1", currentRev: () => "r1", setCurrentId: () => {}, allinea: (cb) => cb({ esito: "ok", condiviso: false }),
      elencoProgetti: (cb) => setTimeout(() => cb([{ id: "p1", title: "Lora 2027", updated_at: "2026-12-13T09:00:00Z" }].concat(Object.keys(F.righe).map((k) => ({ id: k, title: F.righe[k].title, updated_at: F.righe[k].updated_at })))), 80),
      leggiProgetto: (id, cb) => { F.letture.push(id); setTimeout(() => cb(F.righe[id] ? JSON.parse(JSON.stringify(F.righe[id])) : null), 120); },
      creaProgetto: w, save: w, clearShareTokenFor: w, ensureShareTokenFor: w, open: w });
    window.__toasts = []; const t0 = window.__toast; window.__toast = (m, e) => { window.__toasts.push(m); if (t0) t0(m, e); };
    loadDoc(d); if (typeof setEventInputs === "function") setEventInputs(); render(); renderChannels(); fit(); renderVariantBar();
  }, [CORRENTE, RIGHE]);
  await p.waitForTimeout(600); return { ctx, p };
}
/* la voce «Importa o copia una scena…»: dalla tendina (desktop) o dalla finestra delle alternative (telefono) */
async function apriFinestra(p, mob, tag, foto) {
  if (mob) { await p.evaluate(() => window.toggleMobileMenu && window.toggleMobileMenu(true)); await p.waitForTimeout(400); await p.click("#mAltOpen"); await p.waitForSelector("#altWin .alt-box"); await p.waitForTimeout(300);
    if (foto && OUT) await p.screenshot({ path: join(OUT, `lotto5_${tag}_tendina.png`) });
    await p.click('#altWin [data-aw="imp"]'); }
  else { await p.click("#altBtn"); await p.waitForTimeout(250);
    if (foto && OUT) await p.screenshot({ path: join(OUT, `lotto5_${tag}_tendina.png`), clip: { x: 0, y: 0, width: Math.min(1440, +tag.slice(0, -2)), height: 460 } });
    await p.click('#variantMenu [data-vm="imp"]'); }
  await p.waitForSelector("#impNewModal .impBox"); await p.waitForTimeout(400);
}
const dentro = (p) => p.evaluate(() => { const bx = document.querySelector("#impNewModal .impBox"), q = bx.getBoundingClientRect(), a = document.getElementById("impAggiungi").getBoundingClientRect();
  return { dentro: q.top >= 0 && q.bottom <= innerHeight && q.left >= 0 && q.right <= innerWidth, bottoneVisibile: a.bottom <= innerHeight && a.top >= 0, sx: document.documentElement.scrollWidth - innerWidth, scroll: bx.scrollHeight > bx.clientHeight + 1 }; });
const stato = (p) => p.evaluate(() => { syncActiveVariant(); return { vs: VARIANTS.map((v) => [v.state.variante || "", v.state.versione]), att: [state.variante, state.versione, state.status, state.items.length], cambi: (state.cambi || []).length, pianta: !!(venueImgCache[activeVar] && venueImgCache[activeVar]._dataUrl),
  titolo: state.titolo, extra: !!(state.nataDa || state.cosaCambiato), token: JSON.stringify(VARIANTS).includes("TOKEN-SEGRETO") || JSON.stringify(DOC_EXTRA || {}).includes("TOKEN-SEGRETO"), aperta: !!document.getElementById("impNewModal"),
  gruppi: gruppiVarianti().map((g) => [g.nome, g.idx.length]) }; });
for (const [w, h, mob] of (process.env.SOLO_W ? [[+process.env.SOLO_W, 800, process.env.SOLO_W < 500]] : [[1440, 800, false], [984, 700, false], [390, 844, true]])) {
  const tag = w + "px";
  console.log("\n" + tag);
  const { ctx, p } = await apri(w, h, mob);
  await apriFinestra(p, mob, tag, true);
  let e = await p.evaluate(() => ({ progetti: [...document.querySelectorAll("#impProj option")].map((o) => o.textContent), da: document.querySelector('input[name="impDa"]:checked').value, agg: document.getElementById("impAggiungi").disabled, tit: document.getElementById("impNewTit").textContent }));
  ok(e.progetti.length === 3 && /Scegli un progetto/.test(e.progetti[0]) && !e.progetti.some((x) => /^Lora 2027 ·/.test(x)) && /prova teatro/.test(e.progetti[1]), tag + ": l'elenco ha gli ALTRI progetti, non quello aperto: " + e.progetti.join(" | "));
  ok(e.da === "progetto" && e.agg && /Importa o copia una scena in «Lora 2027»/.test(e.tit), tag + ": parte da «un altro mio progetto», «Aggiungi» spento finché non c'è una scheda («" + e.tit + "»)");
  if (OUT) await p.screenshot({ path: join(OUT, `lotto5_${tag}_finestra.png`) });
  await p.selectOption("#impProj", "p2"); await p.waitForSelector("#impSchedaBox:not([hidden])"); await p.waitForTimeout(300);
  e = await p.evaluate(() => ({ opz: [...document.querySelectorAll("#impScheda option")].map((o) => o.textContent), porta: document.getElementById("impPorta").textContent, num: document.getElementById("impNum").textContent, nome: document.getElementById("impNome").value,
    dove: document.querySelector('input[name="impDove"]:checked').value, gr: [...document.querySelectorAll("#impGr option")].map((o) => o.textContent), agg: document.getElementById("impAggiungi").disabled, letture: window.__fake.letture.slice() }));
  ok(e.opz.length === 2 && /v1/.test(e.opz[0]) && /v5/.test(e.opz[1]), tag + ": le schede del progetto scelto: " + e.opz.join(" | "));
  ok(/planimetria/.test(e.porta) && /1 cambio di palco/.test(e.porta) && /2 elementi/.test(e.porta), tag + ": dice cosa porta: «" + e.porta + "»");
  ok(e.dove === "versione" && e.gr.length === 2 && /Orchestra completa · v1/.test(e.gr[0]) && /Orchestra ridotta · v2/.test(e.gr[1]), tag + ": la scena viene da «Orchestra completa», che qui c'è: parte come nuova versione di quella: " + e.gr.join(" | "));
  ok(/v2/.test(e.num) && /c'è già/.test(e.num) && e.nome === "completa · pedana unica" && !e.agg && e.letture.join() === "p2", tag + ": la v1 c'è già in «Orchestra completa» → v2; il nome libero si tiene («" + e.num + "»); letto solo p2");
  const d1 = await dentro(p); ok(d1.dentro && d1.bottoneVisibile && d1.sx <= 1, tag + ": la finestra sta nello schermo, «Aggiungi» si vede, niente scorrimento laterale" + (d1.scroll ? " (scorre dentro)" : ""));
  if (OUT) await p.screenshot({ path: join(OUT, `lotto5_${tag}_finestra_scelta.png`) });
  /* nella «Ridotta» la v1 e la v2 ci sono: la stessa scena diventa v3 */
  await p.selectOption("#impGr", { index: 1 }); await p.waitForTimeout(150);
  ok(await p.evaluate(() => /v3/.test(document.getElementById("impNum").textContent)), tag + ": scegliendo «Orchestra ridotta» (v1, v2) la scena diventa la v3");
  await p.selectOption("#impGr", { index: 0 }); await p.waitForTimeout(150);
  await p.click("#impAggiungi"); await p.waitForTimeout(700);
  e = await stato(p);
  ok(e.vs.length === 4 && e.att.join() === "Orchestra completa,2,bozza,2" && e.cambi === 1 && e.pianta && e.titolo === "Lora 2027" && !e.extra, tag + ": nuova versione v2 di «Orchestra completa», Bozza, con cambi e planimetria; titolo del progetto; niente note interne: " + JSON.stringify(e.att));
  ok(JSON.stringify(e.gruppi) === JSON.stringify([["Orchestra completa", 2], ["Orchestra ridotta", 2]]) && !e.token && !e.aperta, tag + ": «Completa» ha 2 versioni, «Ridotta» resta con 2; nessuna chiave di link dell'origine; finestra chiusa");
  if (OUT) await p.screenshot({ path: join(OUT, `lotto5_${tag}_dopo.png`) });
  const F = await p.evaluate(() => ({ scritture: window.__fake.scritture, uguale: JSON.stringify(window.__fake.righe) === window.__fake.prima, upd: window.__fake.righe.p2.updated_at }));
  ok(F.scritture === 0 && F.uguale && F.upd === "2026-12-12T10:00:00Z", tag + ": l'origine è intatta: " + F.scritture + " scritture, stesso documento, updated_at " + F.upd);
  /* da un file: nuova alternativa */
  await apriFinestra(p, mob, tag, false);
  await p.click('input[name="impDa"][value="file"]'); await p.waitForTimeout(200);
  const file = { _doc: 1, active: "f1", variants: [{ id: "f1", name: "Versione 4", state: { titolo: "Altro", items: [it("q1", 100), it("q2", 200), it("q3", 300)], inputs: [], outputs: [], versione: 4, variante: "Terzo teatro" } }] };
  await p.setInputFiles("#importVersionFile", { name: "altro.stageplot.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) });
  await p.waitForSelector("#impSchedaBox:not([hidden])"); await p.waitForTimeout(300);
  e = await p.evaluate(() => ({ dove: document.querySelector('input[name="impDove"]:checked').value, nome: document.getElementById("impVarNome").value, num: document.getElementById("impNum").textContent, porta: document.getElementById("impPorta").textContent, nota: document.getElementById("impNonCambia").textContent,
    att: !document.getElementById("impAttBox") || document.getElementById("impAttBox").hidden }));
  ok(e.dove === "alternativa" && e.nome === "Terzo teatro" && /v4/.test(e.num) && /libera|libero|tenia/i.test(e.num) && /3 elementi/.test(e.porta) && /file non cambia/i.test(e.nota) && e.att, tag + ": dal file, alternativa che qui non c'è → «nuova alternativa» col suo nome, v4 libera, nessun nome da dare all'alternativa aperta (ne ha già uno): «" + e.num + "»");
  const d2 = await dentro(p); ok(d2.dentro && d2.bottoneVisibile && d2.sx <= 1, tag + ": anche dal file e con «nuova alternativa» la finestra sta nello schermo");
  if (OUT) await p.screenshot({ path: join(OUT, `lotto5_${tag}_da_file.png`) });
  await p.click("#impAggiungi"); await p.waitForTimeout(700);
  e = await stato(p);
  ok(e.vs.length === 5 && e.att.join() === "Terzo teatro,4,bozza,3" && e.gruppi.length === 3 && e.gruppi[2].join() === "Terzo teatro,1", tag + ": nuova alternativa «Terzo teatro» con la v4 del file: " + JSON.stringify(e.gruppi));
  ok(p.__err.length === 0, tag + ": nessun errore in console" + (p.__err.length ? " — " + p.__err.slice(0, 2).join(" | ") : ""));
  await ctx.close();
}
await b.close(); console.log(`\n${n - ko}/${n} ok`); process.exit(ko ? 1 : 0);
