/* Banco del CLIC PERSO (28/12/2026), FUORI dalla CI come gli altri e2e-*: la risposta del server arriva mentre il pulsante è premuto,
   il pannello si ridisegna sotto il dito e il clic non trova più il suo pulsante. Le risposte si trattengono e si lasciano andare a comando.
   Uso:  node test/e2e-salvataggio/premuta.mjs [mixerini|piano|giornata|testo|scaletta]
         SP_ROOT=<albero da provare> PW_BROWSER=chromium|webkit  node test/e2e-salvataggio/premuta.mjs
   Playwright viene da STAGEPLOT/review (REVIEW_DIR). Nessuna rete, dati inventati. Esce con 1 se un controllo fallisce. */
import { createRequire } from "node:module";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
const require = createRequire((process.env.REVIEW_DIR || homedir() + "/COWORK/STAGEPLOT/review") + "/package.json");
const pw = require("playwright");
const ROOT = process.env.SP_ROOT || join(dirname(fileURLToPath(import.meta.url)), "../..");
const T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png" };
let n = 0, ko = 0; const ok = (c, m) => { n++; if (!c) ko++; console.log((c ? "  ok  " : "  KO  ") + m); };
const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await pw[process.env.PW_BROWSER || "chromium"].launch();

/* il server, dentro la pagina: con window.__trattieni le risposte aspettano __lascia() */
const FINTO = () => {
  const db = {}; for (const k of ["info", "convocazioni", "organico", "logistica", "pasti", "scaletta", "mixerini", "note", "post_concerto"]) db[k] = { sezione: k, nome: k, versione: 1, testo: "" };
  db.info.testo = "Evento: Concerto di prova"; db.mixerini.testo = "| Musicista | Canali | Nomi |\n|---|---|---|\n| Tutti | 1 | TAST |";
  db.convocazioni.testo = "| Ora | Chi | Cosa | Note |\n|---|---|---|---|\n| 09:00 | Tecnici | Montaggio | |\n| 16:00 | Band | Prove | |\n| 21:00 | Tutti | Concerto | |";
  db.logistica.testo = "Scarico: retro del teatro\nParcheggio: cortile";
  window.__db = db; window.__coda = []; window.__trattieni = false; window.__chiamate = [];
  const spazio = window.__spazio = { versione: 1, voci: ["Primo", "Secondo", "Terzo"].map((t, i) => ({ id: "s" + (i + 1), tipo: "brano", titolo: t })) };
  const copia = (x) => JSON.parse(JSON.stringify(x));
  const manda = (cb, r) => { const via = () => cb(r, null); if (window.__trattieni) window.__coda.push(via); else setTimeout(via, 5); };
  window.__lascia = () => { const c = window.__coda; window.__coda = []; c.forEach((f) => f()); return c.length; };
  window.__cloud = Object.assign({}, window.__cloud, {
    currentId: () => "11111111-1111-4111-8111-111111111111", user: () => ({ id: "u1", email: "x@example.invalid" }),
    scheda: { rpc: (fn, a, cb) => {
      window.__chiamate.push(fn);
      if (fn === "scheda_leggi") return manda(cb, { ok: true, progetto: "Concerto di prova", revisione: 1, sezioni: copia(a.p_sezione ? [db[a.p_sezione]] : Object.values(db)) });
      if (fn === "scheda_aggiorna") { const s = db[a.p_sezione]; if (a.p_versione !== s.versione) return manda(cb, { ok: false, errore: "versione_cambiata", versione_attuale: s.versione }); s.testo = a.p_testo; s.versione++; return manda(cb, { ok: true, versione: s.versione, revisione: s.versione }); }
      cb(null, "rete");
    } },
    spazio: { rpc: (fn, a, cb) => {
      window.__chiamate.push(fn);
      if (fn === "spazio_leggi") return manda(cb, { ok: true, versione: spazio.versione, voci: copia(spazio.voci) });
      if (a.p_versione !== spazio.versione) return manda(cb, { ok: false, errore: "versione_cambiata", versione_attuale: spazio.versione, dati_attuali: { voci: copia(spazio.voci) } });
      spazio.voci = a.p_operazioni[0].voci.map((v, i) => Object.assign({}, v, { id: v.id || "s" + (90 + i) })); spazio.versione++; manda(cb, { ok: true, versione: spazio.versione, voci: copia(spazio.voci) });
    } },
  });
  for (const id of ["bScheda", "mScheda"]) { const e = document.getElementById(id); if (e) e.hidden = false; }
};
async function apri(largo, prima) {
  const ctx = await browser.newContext({ viewport: largo ? { width: 1440, height: 900 } : { width: 390, height: 844 }, serviceWorkers: "block", locale: "it-IT", timezoneId: "Europe/Rome" });
  await ctx.addInitScript(() => { try { localStorage.setItem("sp_onboarded", "1"); localStorage.setItem("sp_welcome", "1"); } catch (e) {} });
  await ctx.route("**/*", (r) => {
    const u = new URL(r.request().url()); if (u.hostname !== "stageplot.it") return r.abort();
    let f = join(ROOT, decodeURIComponent(u.pathname)); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
    if (!existsSync(f)) return r.fulfill({ status: 404, body: "" });
    r.fulfill({ status: 200, contentType: T[extname(f)] || "application/octet-stream", body: readFileSync(f) });
  });
  const p = await ctx.newPage(); p.__err = []; p.on("pageerror", (e) => p.__err.push(e.message));
  await p.goto("https://stageplot.it/app/", { waitUntil: "load" });
  await p.waitForFunction(() => typeof schedaApri === "function" && typeof state !== "undefined"); await dorme(1000);
  await p.evaluate(() => document.querySelectorAll('.modal, #primoPasso, #primoPasso2').forEach((e) => { e.hidden = true; }));
  await p.evaluate(FINTO); if (prima) await p.evaluate(prima);
  return { ctx, p };
}
/* preme, lascia arrivare le risposte finché ce ne sono, rilascia */
async function premi(p, sel, conRisposte = true) {
  const q = await p.locator(sel).first().boundingBox(); if (!q) throw new Error("non si vede " + sel);
  await p.mouse.move(q.x + q.width / 2, q.y + q.height / 2); await p.mouse.down(); await dorme(30);
  let arrivate = 0; if (conRisposte) for (let i = 0; i < 4; i++) { arrivate += await p.evaluate(() => window.__lascia()); await dorme(20); }
  await p.mouse.up(); await dorme(60);
  return arrivate;
}
const trattieni = (p, si) => p.evaluate((s) => { window.__trattieni = s; if (!s) window.__lascia(); }, si);
const fine = async (nome, { ctx, p }) => { ok(!p.__err.length, nome + ": nessun errore JS " + p.__err.join(" / ").slice(0, 200)); await ctx.close(); };
const scenari = {};

scenari.mixerini = async () => {
  for (const largo of [false, true]) {
    const nome = "mixerini " + (largo ? 1440 : 390), B = await apri(largo), p = B.p; console.log(nome);
    await p.evaluate(() => schedaApri()); await dorme(200);
    if (largo) await p.evaluate(() => { mxDi(SC).sel = 0; }); else await p.click("#schedaOv [data-mx=apri]");
    if (largo && !(await p.$("#schedaOv .mx-k"))) await p.click("#schedaOv [data-mx=apri]");
    await dorme(100);
    await p.click('#schedaOv .mx-k[data-n="3"]'); await p.keyboard.type("DRUM");
    await trattieni(p, true);
    const a = await premi(p, "#schedaOv [data-mx=fine]");
    ok(a >= 2, nome + ": le risposte sono arrivate col pulsante premuto (" + a + ")");
    ok(await p.evaluate(() => SC.mx.sel === 0 && !document.querySelector("#schedaOv .mx-in")), nome + ": «Fine» chiude la casella al primo clic");
    await trattieni(p, false); await dorme(150);
    ok(await p.evaluate(() => /\| Tutti \| 3 \| DRUM \|/.test(window.__db.mixerini.testo) && !SC.mx.coda.length), nome + ": il tasto è salvato");
    ok(await p.evaluate(() => /✓/.test(document.querySelector("#schedaOv .mx-stato").textContent)), nome + ": e il pannello lo dice");
    /* un altro tasto della mappa, premuto mentre arriva il salvataggio di quello prima */
    await p.click('#schedaOv .mx-k[data-n="4"]'); await p.keyboard.type("BASS"); await trattieni(p, true);
    await premi(p, '#schedaOv .mx-k[data-n="5"]');
    ok(await p.evaluate(() => SC.mx.sel === 5 && document.activeElement.classList.contains("mx-in")), nome + ": un altro tasto si apre al primo clic, col cursore nella casella");
    /* si scrive mentre arriva la risposta: fuoco, testo e cursore restano */
    await p.keyboard.type("CHI"); await p.keyboard.press("ArrowLeft"); await p.evaluate(() => window.__lascia()); await dorme(20); await p.evaluate(() => window.__lascia()); await p.keyboard.type("T");
    ok(await p.evaluate(() => document.querySelector("#schedaOv .mx-in").value) === "CHTI", nome + ": mentre si scrive cursore e testo restano");
    /* premuto e portato via: nessun clic, ma il ridisegno rimandato arriva */
    await trattieni(p, false); await dorme(150); await p.click("#schedaOv [data-mx=fine]"); await dorme(150);
    await p.evaluate(() => { window.__db.mixerini.testo += "\n| Tutti | 9 | ARCHI |"; window.__db.mixerini.versione++; }); await trattieni(p, true); await p.evaluate(() => schedaLeggi());
    const q = await p.locator('#schedaOv .mx-k[data-n="2"]').boundingBox(); await p.mouse.move(q.x + 9, q.y + 9); await p.mouse.down(); await p.evaluate(() => window.__lascia()); await dorme(20);
    const tt = await p.locator("#schedaOv .sc-head").boundingBox(); await p.mouse.move(tt.x + tt.width / 2, tt.y + 6); await p.mouse.up(); await dorme(600);
    ok(await p.evaluate(() => /ARCHI/.test(document.querySelector('#schedaOv .mx-k[data-n="9"]').textContent)), nome + ": premuto e portato via, il pannello si aggiorna lo stesso");
    await fine(nome, B);
  }
};
/* si salva una voce del piano; mentre la scheda si rilegge si preme un'altra voce */
async function voci(nome, largo, prima) {
  const B = await apri(largo, prima), p = B.p; console.log(nome);
  await p.evaluate(() => schedaApri()); await dorme(200);
  const voce = (t) => `#schedaOv [data-sc="pp"][data-s="convocazioni"]:has-text("${t}")`, campo = '#schedaOv .pp-in[data-k="ora"]';
  await p.click(voce("Prove")); await dorme(80); await p.fill(campo, "16:15"); await trattieni(p, true);
  await p.click("#schedaOv [data-sc=pp-salva]"); await dorme(40); await p.evaluate(() => window.__lascia()); await dorme(40);   /* salvata: ora sta rileggendo */
  const a = await premi(p, voce("Montaggio"));
  ok(a >= 1, nome + ": la rilettura è arrivata col pulsante premuto (" + a + ")");
  ok(await p.evaluate(() => !!SC.ed && SC.ed.campi.ora === "09:00"), nome + ": la voce premuta si apre al primo clic");
  if (!(await p.$(campo))) { await trattieni(p, false); await p.click(voce("Montaggio")); await dorme(60); }
  /* si scrive in una voce mentre arriva una rilettura */
  await trattieni(p, true); await p.evaluate(() => schedaLeggi()); await p.click(campo); await p.evaluate((c) => document.querySelector(c).setSelectionRange(5, 5), campo); await p.keyboard.press("Backspace"); await p.evaluate(() => window.__lascia()); await dorme(30); await p.keyboard.type("5");
  ok(await p.evaluate((s) => { const e = document.querySelector(s); return !!e && e.value === "09:05" && document.activeElement === e && SC.ed.campi.ora === "09:05"; }, campo), nome + ": mentre si scrive il cursore resta nella casella");
  /* «Salva» premuto mentre arriva una rilettura */
  await p.evaluate(() => schedaLeggi()); await premi(p, "#schedaOv [data-sc=pp-salva]"); await trattieni(p, false); await dorme(200);
  ok(await p.evaluate(() => /09:05/.test(window.__db.convocazioni.testo) && /16:15/.test(window.__db.convocazioni.testo)), nome + ": «Salva» premuto durante una rilettura salva");
  /* la scheda cambia altrove proprio mentre si preme: mai la voce sbagliata */
  await dorme(100); await trattieni(p, true); await p.evaluate(() => { const c = window.__db.convocazioni; c.testo = c.testo.replace("| 09:05", "| 07:00 | Autisti | Partenza | |\n| 09:05"); c.versione++; schedaLeggi(); });
  await premi(p, voce("Prove")); await trattieni(p, false); await dorme(150);
  const e = await p.evaluate(() => [SC.ed && SC.ed.riga, document.querySelector("#schedaOv").textContent.includes("Partenza")]);
  ok((!e[0] || /Prove/.test(e[0])) && e[1], nome + ": scheda cambiata altrove mentre si preme, mai la voce sbagliata: " + JSON.stringify(e));
  await fine(nome, B);
}
scenari.piano = async () => { await voci("piano 390", false, () => { window.giornataNuovaAttiva = () => false; }); await voci("piano 1440", true, () => { window.giornataNuovaAttiva = () => false; }); };
scenari.giornata = async () => { await voci("giornata 390", false, () => { window.giornataNuovaAttiva = () => true; }); };
scenari.testo = async () => {
  const nome = "testo libero", B = await apri(false), p = B.p; console.log(nome);
  await p.evaluate(() => schedaApri()); await dorme(200); await trattieni(p, true);
  await p.evaluate(() => { schedaLeggi(); schedaModifica("logistica"); }); await dorme(30);
  await p.click("#scTa"); await p.evaluate(() => document.getElementById("scTa").setSelectionRange(3, 3)); await p.keyboard.type("A"); await p.evaluate(() => window.__lascia()); await dorme(30); await p.keyboard.type("B");
  ok(await p.evaluate(() => document.getElementById("scTa").value.startsWith("ScaABrico")), nome + ": il cursore resta dov'era: " + await p.evaluate(() => document.getElementById("scTa").value.slice(0, 14)));
  await fine(nome, B);
};
scenari.scaletta = async () => {
  const nome = "scaletta", B = await apri(true), p = B.p; console.log(nome);
  await p.evaluate(() => toggleScaletta()); await dorme(400);
  const righe = () => p.evaluate(() => SPZ.voci.map((v) => v.titolo).join(","));
  if ((await righe()) !== "Primo,Secondo,Terzo") throw new Error("scaletta non letta: " + await righe());
  const altrove = () => p.evaluate(() => { window.__spazio.voci.push({ id: "s50", tipo: "saluti", titolo: "Da un altro" }); window.__spazio.versione++; });
  const scrivi = (t) => p.evaluate((x) => { spzCampo(SPZ.voci[0].id, "titolo", x); spzFlush(); }, t);
  /* unione con le novità di un altro dispositivo mentre si preme una riga */
  await altrove(); await trattieni(p, true); await scrivi("Primo bis"); await premi(p, '#scRows .spz-row[data-id="s2"] [data-spz="apri"]');
  ok(await p.evaluate(() => SPZ.aperta === "s2"), nome + ": la riga premuta durante l'unione si apre al primo clic");
  await trattieni(p, false); await dorme(500);
  ok(/Primo bis,Secondo,Terzo,Da un altro/.test(await righe()) && await p.evaluate(() => document.querySelectorAll("#scRows .spz-row").length === 4), nome + ": e la novità c'è: " + await righe());
  /* trascinamento in corso mentre arriva l'unione */
  await p.evaluate(() => { SPZ.aperta = null; spzRender(true); window.__spazio.voci.push({ id: "s51", tipo: "saluti", titolo: "Ancora uno" }); window.__spazio.versione++; }); await trattieni(p, true); await scrivi("Primo ter");
  const g = await p.locator('#scRows .spz-row[data-id="s1"] [data-spz="grip"]').boundingBox(), t = await p.locator('#scRows .spz-row[data-id="s3"]').boundingBox();
  await p.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await p.mouse.down(); await p.mouse.move(g.x + 4, t.y + 4, { steps: 6 }); await p.evaluate(() => window.__lascia()); await dorme(30); await p.mouse.move(g.x + 4, t.y + t.height - 2, { steps: 6 }); await p.mouse.up(); await dorme(80);
  await trattieni(p, false); await dorme(700);
  ok(await righe() === "Secondo,Terzo,Primo ter,Da un altro,Ancora uno", nome + ": trascinamento durante l'unione, l'ordine nuovo resta: " + await righe());
  await fine(nome, B);
};
const quali = process.argv.slice(2); for (const k of quali.length ? quali : Object.keys(scenari)) { try { await scenari[k](); } catch (e) { ok(false, k + ": " + String(e.message).slice(0, 300)); } }
await browser.close();
console.log(ko ? `${ko} KO su ${n}` : `tutto ok (${n})`); process.exit(ko ? 1 : 0);
