/* Il riquadro «L'hai mandato a qualcuno?» se ne va (Simone 29/12/2026: «o lui va via dopo un po', o… sparisce quando premiamo in un altro posto»).
   App vera nel browser, server finto, dati inventati. FOTO=<cartella> salva le schermate; MOTORE=webkit prova Safari. */
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { pagina, VISTE } from "./comune.mjs";
const require = createRequire((process.env.REVIEW_DIR || homedir() + "/COWORK/STAGEPLOT/review") + "/package.json"), motore = process.env.MOTORE || "chromium";
const b = await require("playwright")[motore].launch(); let ko = 0; const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) ko++; };
const Q = "#inviiCard", S = { chiudi: Q + ' [data-inv="chiudi"]', altro: Q + ' [data-inv="altro"]', nome: Q + ' input[name="a"]', annulla: Q + ' [data-inv="annulla"]' };
async function apri(vista, opz = {}) {
  const { ctx, p } = await pagina(b, VISTE[vista], opz); if (opz.fermo) await p.emulateMedia({ reducedMotion: "reduce" });
  await p.evaluate(() => {
    let n = 0; const segnate = []; window.__togli = { ok: true }; window.__no2 = false; window.__giuRete = false;
    window.__cloud = Object.assign({}, window.__cloud || {}, { currentId: () => "p-1", user: () => ({ id: "u-1", email: "prova@example.com" }), invii: { rpc: (fn, a, cb) => setTimeout(() => {
      if (fn === "invii_stato") return cb({ ok: true, attivo: true, fogli: true, scaletta: true }, null);
      if (/^invii_(impronta|foglio|scaletta)$/.test(fn)) return cb({ ok: true, id: "imp-" + (++n), esportata_il: "2026-12-29T13:50:00Z" }, null);
      if (fn === "invii_leggi") return cb({ ok: true, righe: [], impronte: {}, ultime: [] }, null);
      if (__giuRete && fn === "invii_segna") return cb(null, "rete");
      if (fn === "invii_segna") { segnate.push(a.p_a); return cb(window.__no2 && segnate.length > 1 ? null : { ok: true, id: "riga-" + segnate.length }, window.__no2 && segnate.length > 1 ? "rete" : null); }
      if (fn === "invii_togli") return cb(window.__togli, window.__togli ? null : "rete");
      cb({ ok: true }, null);
    }, 5) } });
    state.titolo = "Concerto di prova"; state.scaletta = [{ tipo: "brano", titolo: "Brano A" }, { tipo: "brano", titolo: "Brano B" }]; addItem("wedge", { x: 400, y: 400 }, true); fit(); render(); inviiAzzera("u-1");
    window.__detti = []; const el = document.getElementById("a11yLive"); new MutationObserver(() => { if (el.textContent) __detti.push(el.textContent); }).observe(el, { childList: true, characterData: true, subtree: true });
  });
  const o = { ctx, p, c: () => p.evaluate(() => { const e = document.getElementById("inviiCard"); return !!e && !e.hidden && e.getClientRects().length > 0; }), t: () => p.evaluate((q) => { const e = document.querySelector(q); return e ? e.innerText : ""; }, Q) };
  o.domanda = async (che = "pdf") => {
    await p.evaluate((che) => { inviiCardChiudi(); if (che === "pdf") inviiDopoEsportazione(null, null, false); else if (che === "pdf+scaletta") inviiDopoEsportazione(null, null, true);
      else if (che === "scaletta") inviiDopoScaletta(inviiScalettaDelPannello());
      else inviiDopoFoglio("service", foglioModello("service", {}, { ev: { titolo: "Concerto di prova" }, disegno: fogliDisegnoDati(new Date()), tel: null, rimessi: {} })); }, che);
    await p.waitForSelector(S.altro, { timeout: 5000 }); };
  o.segna = async (nome = "Prova Due") => { await p.click(S.altro); await p.fill(S.nome, nome); await p.press(S.nome, "Enter"); await p.waitForSelector(S.annulla, { timeout: 5000 }); await via(); };
  const mob = VISTE[vista][2]; const via = async () => { if (!mob) await p.mouse.move(700, 120); };
  o.fuori = async () => { const [x, y] = await p.evaluate(() => { const r = document.querySelector("main").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 3]; }); if (mob) await p.touchscreen.tap(x, y); else await p.mouse.click(x, y); await p.waitForTimeout(150); };
  o.att = (ms) => p.waitForTimeout(ms);
  o.foto = async (n) => { if (process.env.FOTO) await p.screenshot({ path: process.env.FOTO + "/" + n + ".png" }); };
  o.fine = async (m) => { const e = p.__err.filter((x) => !/ERR_FAILED|net::|Failed to load|supabase|access control|Load failed/i.test(x)); ok(!e.length, m + ": nessun errore in pagina " + JSON.stringify(e.slice(0, 2))); await ctx.close(); };
  return o;
}
/* «Annulla» rosso contornato e «Chiudi» blu pieno alla sua destra, alti uguali, 44 px sul telefono, contrasto AA (Simone 29/12) */
async function pulsanti(p, nome, vista) {
  const r = await p.evaluate(() => { const L = (c) => { const v = c.match(/[\d.]+/g).slice(0, 3).map((x) => { x /= 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; };
    return ["annulla", "chiudi"].map((k) => { const e = document.querySelectorAll('#inviiCard [data-inv="' + k + '"]'), b = e[0].getBoundingClientRect(), s = getComputedStyle(e[0]), a = L(s.color), f = L(s.backgroundColor); return { n: e.length, t: e[0].innerText.trim(), x: b.left, y: b.top, w: b.width, h: b.height, c: s.color, f: s.backgroundColor, k: +((Math.max(a, f) + .05) / (Math.min(a, f) + .05)).toFixed(2) }; }); });
  const [a, c] = r; ok(a.n === 1 && c.n === 1 && a.y === c.y && a.h === c.h && c.x >= a.x + a.w && a.h >= (vista === "pc" ? 32 : 44) && a.k >= 4.5 && c.k >= 4.5, nome + " pulsanti: " + JSON.stringify(r));
}
for (const [vista, opz] of [["pc", {}], ["pc", { dark: true }], ["iphone", { fermo: true }], ["iphone", { dark: true }]]) {
  const nome = vista + (opz.dark ? "_scuro" : "_chiaro"), o = await apri(vista, opz), { p } = o; console.log("\n" + nome + " · " + motore);
  await o.domanda("foglio"); await o.foto(nome + "_1_domanda");
  const vero = await p.evaluate(() => INVII_CONTO_MS); ok(vero === 6000, "il conto è di 6 secondi"); const intero = vista === "pc" && !opz.dark; if (!intero) await p.evaluate(() => { INVII_CONTO_MS = 1500; }); const T = intero ? 6000 : 1500;   /* i 6 secondi veri una volta sola */
  const x = await p.evaluate((q) => { const e = document.querySelector(q), r = e.getBoundingClientRect(), c = document.getElementById("inviiCard").getBoundingClientRect(); return { t: e.innerText.trim(), w: r.width, h: r.height, dentro: r.right <= c.right && r.top >= c.top - 1 }; }, S.chiudi);
  ok(x.t === "Chiudi" && x.dentro && (vista === "pc" || (x.h >= 44 && x.w >= 44)), "pulsante in parole: " + JSON.stringify(x));
  await o.att(T + 600); ok(await o.c(), "la domanda non sparisce a tempo");
  await o.fuori(); ok(!(await o.c()), "domanda vuota: un tocco altrove la chiude");
  await o.domanda(); await p.click(S.altro); await p.fill(S.nome, "Prova Uno"); await o.fuori(); ok(await o.c() && await p.inputValue(S.nome) === "Prova Uno", "con un nome scritto resta, e il nome c'è ancora");
  await p.focus(S.nome); await p.keyboard.press("Escape"); ok(!(await o.c()), "Esc la chiude comunque");
  for (const che of ["pdf", "foglio", "scaletta"]) {
    await o.domanda(che); await o.segna(); ok(/Segnat/.test(await o.t()) && await o.c(), che + ": conferma: " + (await o.t()).replace(/\s+/g, " ")); if (che === "foglio") { await o.foto(nome + "_2_conferma"); await pulsanti(p, nome, vista); }
    await o.att(T - 1100); ok(await o.c(), che + ": poco prima c'è ancora"); await o.att(1700); ok(!(await o.c()), che + ": dopo " + T / 1000 + " s è sparita da sola");
  }
  ok((await p.evaluate(() => __detti)).filter((t) => /Prova Due/.test(t)).length === 3, "lettore di schermo: ogni conferma annunciata una volta");
  await o.domanda(); await o.segna(); const pri = await p.evaluate(() => { window.__giu = 0; document.querySelector("main").addEventListener("pointerdown", () => __giu++, true); return __giu; }); await o.fuori();
  ok(!(await o.c()) && await p.evaluate(() => __giu) === pri + 1, "conferma: un tocco altrove la chiude e arriva al palco");
  await o.domanda(); await o.segna(); await p.click(S.annulla); await p.waitForSelector(S.altro); ok(true, "«Annulla» riporta alla domanda"); await p.click(S.chiudi); ok(!(await o.c()), "«Chiudi» chiude");
  await p.evaluate(() => { __togli = null; }); await o.domanda(); await o.segna(); await p.click(S.annulla); await o.att(200); await p.evaluate(() => document.activeElement.blur()); if (vista === "pc") await p.mouse.move(700, 120);
  await o.att(T + 600); ok(await o.c() && /\n/.test(await o.t()), "«Annulla» non riuscito: lo dice e resta: " + (await o.t()).replace(/\s+/g, " ")); await o.fuori(); ok(await o.c(), "un guasto non sparisce toccando altrove"); await p.evaluate(() => { __togli = { ok: true }; });
  /* la rete cade su «Segna»: il fuoco non finisce su «Chiudi», un altro Invio riprova e il nome resta (rilettura del 29/12) */
  for (const dove of ["button", "nome"]) { await o.domanda(); await p.click(S.altro); await p.fill(S.nome, "Prova Uno"); await p.evaluate(() => { __giuRete = true; }); await p.focus(dove === "nome" ? S.nome : Q + ' button[type="submit"]'); await p.keyboard.press("Enter"); await p.waitForSelector(Q + " .inv-err");
    const f = await p.evaluate(() => { const a = document.activeElement; return a.name || a.type || a.tagName; }); await p.keyboard.press("Enter"); await o.att(150); ok(await o.c() && await p.inputValue(S.nome) === "Prova Uno", "errore di rete (" + dove + "): fuoco su " + f + ", il nome resta");
    await p.evaluate(() => { __giuRete = false; }); await p.keyboard.press("Enter"); await p.waitForSelector(S.annulla); ok(true, "tornata la rete, Invio segna"); await p.click(S.chiudi); }
  await o.domanda(); await o.segna(); await p.focus(S.annulla); await p.keyboard.press("Enter"); await p.waitForSelector(S.altro); ok(await p.evaluate(() => document.activeElement.getAttribute("data-inv")) !== "chiudi", "«Annulla» da tastiera: il fuoco non finisce su «Chiudi»"); await p.keyboard.press("Escape");
  await p.evaluate(() => { document.getElementById("pdfModal").hidden = false; }); await o.domanda(); await p.evaluate(() => { const x = document.getElementById("pdfCancel"); x.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); x.click(); document.getElementById("pdfModal").hidden = true; }); ok(await o.c(), "chiudere Esporta non toglie la domanda"); await p.keyboard.press("Escape");
  if (vista === "pc") {
    { await p.evaluate(() => { INVII_CONTO_MS = 1500; }); await o.domanda(); await p.click(S.altro); await p.fill(S.nome, "Prova Uno"); await p.click(Q + ' button[type="submit"]'); await p.waitForSelector(S.annulla); await o.att(1900); ok(!(await o.c()), "mouse fermo dove ha cliccato «Segna»: sparisce lo stesso"); }
    await p.evaluate(() => { INVII_CONTO_MS = 1500; }); const T = 1500;
    await o.domanda(); await o.segna(); const r = await (await p.$(Q)).boundingBox(); await p.mouse.move(r.x + 20, r.y + 15); await p.mouse.move(r.x + 24, r.y + 15); await o.att(T + 600); ok(await o.c(), "puntatore sopra: il conto è fermo"); await p.mouse.move(700, 120); await o.att(T + 400); ok(!(await o.c()), "tolto il puntatore, sparisce");
    await o.domanda(); await o.segna(); await p.focus(S.annulla); await o.att(T + 600); ok(await o.c(), "fuoco sopra: il conto è fermo"); await p.evaluate(() => document.activeElement.blur()); await o.att(T + 400); ok(!(await o.c()), "tolto il fuoco, sparisce");
    await p.evaluate(() => { const k = document.createElement("button"); k.id = "daQui"; k.textContent = "x"; k.style.cssText = "position:fixed;top:0;left:0;z-index:9"; document.body.appendChild(k); }); await o.domanda(); await p.focus("#daQui"); await p.focus(S.altro); await p.keyboard.press("Enter"); await p.keyboard.type("Prova Tre"); await p.keyboard.press("Enter"); await p.waitForSelector(S.annulla); ok(await p.evaluate(() => document.activeElement.id) === "daQui", "solo tastiera: dopo «Segna» il fuoco torna dov'era");
    await p.evaluate(() => document.getElementById("daQui").click()); ok(!(await o.c()), "clic senza puntatore (lettore di schermo) altrove: chiude");
    await o.domanda(); await p.click(S.altro); await p.fill(S.nome, "Prova Uno"); const i = await (await p.$(S.nome)).boundingBox(); await p.mouse.move(i.x + 60, i.y + 10); await p.mouse.down(); await p.mouse.move(i.x - 200, i.y - 200); await p.mouse.up(); ok(await o.c(), "selezionare il testo trascinando fuori non chiude"); await p.keyboard.press("Escape");
  }
  await o.fine(nome);
}
{ const o = await apri("pc"), { p } = o; console.log("\ncasi a parte"); await p.evaluate(() => { __no2 = true; }); await o.domanda("pdf+scaletta"); await o.segna(); await o.att(6600); ok(await o.c() && /scaletta/i.test(await o.t()), "scaletta non segnata: resta: " + (await o.t()).replace(/\s+/g, " ")); await o.fine("guasto a metà"); }
await b.close(); console.log(ko ? `\n✗ ${ko} FALLITI` : "\n✓ TUTTO VERDE"); process.exit(ko ? 1 : 0);
