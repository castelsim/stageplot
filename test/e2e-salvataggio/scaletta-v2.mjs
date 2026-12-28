/* Banco nel browser del pannello SCALETTA V2 (N8-3, 25/12/2026), FUORI dalla CI come gli altri e2e-*.
   Cloud finto (nessuna rete, nessun dato vero) + un «server» degli spazi che sta in questo processo: spazio_leggi / spazio_modifica con la `versione`.
   Uso:  node test/e2e-salvataggio/scaletta-v2.mjs [spento|acceso|conflitto|offline|spazio_dedicato|volo|altro|tolto|doppio|senzacopia|tastiera|ricarica|corretto]   (senza argomenti: tutti)
         SP_ROOT=<albero da provare> PW_BROWSER=chromium|webkit SP_SHOT=<cartella schermate> VISTA=390x844|375x667|1440x900  node …
   Esce con 1 se un controllo fallisce. */
import { createRequire } from "node:module";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { Db, FINTO_JS, PID } from "./cloud-finto.mjs";
const require = createRequire((process.env.REVIEW_DIR || homedir() + "/COWORK/STAGEPLOT/review") + "/package.json");
const pw = require("playwright");
const ROOT = process.env.SP_ROOT || join(dirname(fileURLToPath(import.meta.url)), "../..");
const SHOT = process.env.SP_SHOT || ""; if (SHOT) mkdirSync(SHOT, { recursive: true });
const [VW, VH] = (process.env.VISTA || "390x844").split("x").map(Number), MOB = VW < 900;
const T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".txt": "text/plain" };
let n = 0, ko = 0; const ok = (c, m) => { n++; if (!c) ko++; console.log((c ? "  ok  " : "  KO  ") + m); };
const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await pw[process.env.PW_BROWSER || "chromium"].launch();
const NOME = process.env.PW_BROWSER || "chromium";

/* ── il «server» degli spazi: stessa forma di risposta della migrazione 0125 (solo ciò che l'app usa) ── */
class Spazi {
  constructor(acceso) { this.acceso = acceso; this.versione = 1; this.ultimo = 0; this.voci = []; this.chiamate = []; this.rete = true; this.errNext = null; this.ritardo = 0; this.forzaNC = false; }
  metti(voci) { this.voci = voci.map((v) => Object.assign({}, v)); this.ultimo = this.voci.length; }
  vista() { return this.voci.map((v) => Object.assign({}, v, { microfoni: v.microfoni_manuale ? v.microfoni_manuale.n : (v.tipo === "brano" ? 1 : 0) })); }
  rpc(fn, a) {
    this.chiamate.push({ fn, a });
    if (!this.rete) return { rete: true };
    if (this.errNext) { const e = this.errNext; this.errNext = null; return { data: e }; }
    if (!/^spazio_/.test(fn)) return { data: [] };
    if (!this.acceso) return { data: { ok: false, errore: "spazi_spenti" } };
    if (fn === "spazio_leggi") return { data: { ok: true, versione: this.versione, revisione: this.versione, voci: this.vista(), organico_presente: false } };
    if (fn === "spazio_modifica") {
      if (a.p_versione !== this.versione) return { data: { errore: "versione_cambiata", versione_attuale: this.versione, dati_attuali: { voci: this.vista() } } };
      if (this.forzaNC) { this.forzaNC = false; return { data: { ok: true, nessun_cambiamento: true, versione: this.versione } }; }   /* il server «ha già» questi momenti */
      const mx = a.p_operazioni[0].voci.find((v) => v.id && !this.voci.some((w) => w.id === v.id) && +v.id.slice(1) <= this.ultimo);
      if (mx) return { data: { ok: false, errore: "forma_non_valida", elenco: ["sostituisci_tutto: un id nuovo è già stato usato in passato (i numeri non si riusano)"] } };   /* 0138, sp_modifica_per */
      const nuove = a.p_operazioni[0].voci.map((v) => { const o = Object.assign({}, v); if (!o.id) o.id = "s" + (++this.ultimo); return o; });
      this.voci = nuove; this.versione++;
      if (this.perdiRisposta) { this.perdiRisposta = false; return { rete: true }; }   /* scritto, ma la risposta non torna */
      return { data: { ok: true, spazio: "scaletta", versione: this.versione, revisione: this.versione, voci: this.vista() } };
    }
    return { data: [] };
  }
}
const PATCH_RPC = "rpc:function(fn,a){ return window.__rpcRun(fn,JSON.stringify(a||{})).then(function(r){ if(r&&r.rete) return {data:null,error:{message:'Failed to fetch'}}; return {data:r.data,error:null}; }); },";
const FINTO2 = FINTO_JS.replace("rpc:function(){ return Promise.resolve({data:null,error:null}); },", PATCH_RPC);
if (FINTO2 === FINTO_JS) throw new Error("il cloud finto non ha più la riga rpc attesa");

const VOCI = [
  { id: "s1", tipo: "porte", titolo: "Apertura porte", stato: "da_chiarire" },
  { id: "s2", tipo: "parlato", titolo: "Saluti iniziali", parla: "Presentatrice", ora: "21:05", microfoni_manuale: { n: 2 } },
  { id: "s3", tipo: "brano", titolo: "Primo brano di prova", canta: "Voce solista A", ora: "21:10", durata: "3:30", in_scena: "tutti" },
  { id: "s4", tipo: "brano", titolo: "Secondo brano con un titolo parecchio lungo che deve andare a capo o tagliarsi", canta: "Voce solista B e Voce solista C", durata: "4:10" },
  { id: "s5", tipo: "pausa", titolo: "Pausa", durata: "10:00" },
  { id: "s6", tipo: "brano", titolo: "Terzo brano", canta: "Coro", durata: "2:45" },
  { id: "s7", tipo: "bis", titolo: "Brano finale", canta: "Tutti", durata: "3:00" },
  { id: "s8", tipo: "fine", titolo: "" },
];
async function contesto(db, sp, conAccount = true) {
  const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, isMobile: MOB, hasTouch: MOB, deviceScaleFactor: 2, serviceWorkers: "block", locale: "it-IT", timezoneId: "Europe/Rome" });
  await ctx.exposeFunction("__dbRun", (spec, scheda) => db.run(JSON.parse(spec), scheda));
  await ctx.exposeFunction("__rpcRun", async (fn, a) => { if (sp.ritardo) await dorme(sp.ritardo); return sp.rpc(fn, JSON.parse(a)); });
  await ctx.addInitScript((conAcc) => { try { if (!localStorage.getItem("__seeded")) { localStorage.setItem("__seeded", "1"); localStorage.setItem("sp_onboarded", "1"); localStorage.setItem("sp_welcome", "1");
    if (conAcc) localStorage.setItem("sb-vsodplqkuvnsdiikvmjb-auth-token", JSON.stringify({ access_token: "finto", user: { id: "11111111-1111-4111-8111-111111111111" } })); } } catch (e) {} }, conAccount);
  await ctx.route("**/*", (r) => {
    const u = new URL(r.request().url()); if (u.hostname !== "stageplot.it") return r.abort();
    if (u.pathname === "/vendor/supabase.min.js") return r.fulfill({ status: 200, contentType: "text/javascript", body: FINTO2 });
    let f = join(ROOT, decodeURIComponent(u.pathname)); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
    if (!existsSync(f)) return r.fulfill({ status: 404, body: "" });
    r.fulfill({ status: 200, contentType: T[extname(f)] || "application/octet-stream", body: readFileSync(f) });
  });
  return ctx;
}
async function apri(ctx) {
  const p = await ctx.newPage(); p.__err = [];
  p.on("pageerror", (e) => p.__err.push(e.message));
  await p.goto("https://stageplot.it/app/?p=" + PID, { waitUntil: "load" });
  await p.waitForFunction(() => window.__cloudAuthResolved === true, null, { timeout: 15000 }).catch(() => {});
  await p.waitForFunction(() => typeof state !== "undefined" && state.items && state.items.length >= 1, null, { timeout: 15000 });
  await dorme(1000);
  return p;
}
const apriPannello = async (p) => { await p.evaluate(() => { if (!scalettaEdit) toggleScaletta(); }); await dorme(SHOT ? 4200 : 900); };   /* con le schermate si aspetta che il toast «Progetto aperto» sparisca */
const shot = async (p, nome) => { if (SHOT) await p.screenshot({ path: join(SHOT, `${nome}_${NOME}_${VW}x${VH}.png`) }); };
const sx = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
/* clic veri: ogni bottone/campo visibile del pannello ha un'area di tocco reale ≥ 40 px (lato corto) */
const tocco = (p) => p.evaluate(() => [...document.querySelectorAll("#scalettaSec button, #scalettaSec select, #scalettaSec input:not([type=checkbox])")]
  .filter((e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && !e.closest("[hidden]") && !e.disabled; })
  .map((e) => { const r = e.getBoundingClientRect(); return { n: (e.getAttribute("data-spz") || e.getAttribute("data-spz-add") || e.id || e.getAttribute("data-f") || e.className || e.tagName) + ":" + (e.textContent || "").trim().slice(0, 16), w: Math.round(r.width), h: Math.round(r.height) }; })
  .filter((x) => Math.min(x.w, x.h) < 36));
const rig = (p) => p.evaluate(() => [...document.querySelectorAll("#scRows .spz-row")].map((r) => (r.querySelector(".spz-n").textContent + "|" + r.querySelector(".spz-t").textContent).trim()));
const sc = {};

sc.spento = async () => {
  console.log("INTERRUTTORE SPENTO: il pannello di sempre, nessuna scrittura, nessuna differenza");
  const db = new Db(); db.seed("Prova spenta", 2); const sp = new Spazi(false); const ctx = await contesto(db, sp); const p = await apri(ctx);
  await apriPannello(p);
  ok(await p.evaluate(() => !document.body.classList.contains("spz-on")), "body senza spz-on");
  ok(await p.evaluate(() => { const a = document.getElementById("spzAdd"), m = document.getElementById("spzMsg"); return (!a || a.offsetHeight === 0) && (!m || m.offsetHeight === 0); }), "nodi nuovi nascosti");
  ok(await p.evaluate(() => document.querySelectorAll("#scRows .spz-row").length === 0 && getComputedStyle(document.querySelector("#scalettaSec .sc-add:not(.spz-add)")).display !== "none"), "i cinque tasti di sempre sono visibili");
  await p.evaluate(() => { scalettaAggiungi("brano"); }); await dorme(300);
  await p.fill("#scRows .sc-row input, #scRows input", "Brano di sempre").catch(() => {});
  await dorme(1200);
  const sz = sp.chiamate.filter((c) => /^spazio_/.test(c.fn)); ok(sz.length === 1 && sz[0].fn === "spazio_leggi", "degli spazi: una sola chiamata (la lettura, risposta spazi_spenti), nessuna scrittura: " + sz.map((c) => c.fn).join(","));
  ok(await p.evaluate(() => state.scaletta && state.scaletta.length >= 1 && !state.scaletta.some((v) => v.v2)), "la scaletta nel documento resta di sempre (nessun v2)");
  ok(Math.abs(await sx(p)) <= 0, "niente scroll orizzontale");
  await shot(p, "spento"); ok(p.__err.length === 0, "nessun errore JS " + p.__err.join(" / ").slice(0, 200));
  await ctx.close();
};
sc.acceso = async () => {
  console.log("INTERRUTTORE ACCESO: una riga per momento, scrittura con la versione, PDF dai momenti");
  const db = new Db(); db.seed("Prova accesa", 2); const sp = new Spazi(true); sp.metti(VOCI); const ctx = await contesto(db, sp); const p = await apri(ctx);
  await apriPannello(p);
  ok(await p.evaluate(() => document.body.classList.contains("spz-on")), "modo spazio attivo");
  const r0 = await rig(p); ok(r0.length === 8 && r0[2].startsWith("1|") && r0[3].startsWith("2|") && r0[5].startsWith("3|") && r0[6].startsWith("4|"), "8 righe, brani e bis numerati 1-4: " + r0.join(" ; "));
  ok(await p.evaluate(() => document.querySelector('#scRows .spz-row[data-tipo="porte"]').classList.contains("spz-fascia")), "i momenti senza numero sono fasce");
  ok(/Totale.*23:25.*4 brani.*8 momenti/.test(await p.evaluate(() => document.getElementById("scTot").textContent)), "totale: " + await p.evaluate(() => document.getElementById("scTot").textContent));
  ok(await p.evaluate(() => { const f = document.querySelector('#scRows .spz-row[data-tipo="fine"]'), pt = document.querySelector('#scRows .spz-row[data-tipo="porte"]'), pa = document.querySelector('#scRows .spz-row[data-tipo="pausa"]');
    return f.querySelector(".spz-k").hidden && f.querySelector(".spz-t").textContent === "Fine" && pt.querySelector(".spz-k").hidden && pt.querySelector(".spz-t").textContent === "Apertura porte" && pa.querySelector(".spz-k").hidden && document.querySelector('#scRows .spz-row[data-id="s2"] .spz-k').hidden === false; }), "titolo uguale al tipo (o vuoto): solo l'etichetta, senza doppione");
  ok(/2 a mano/.test(await p.evaluate(() => document.querySelector('#scRows .spz-row[data-id="s2"] .spz-s').textContent)) && !/·a mano/.test(await p.evaluate(() => document.body.textContent)), "«🎙2 a mano», senza lo spazio sbagliato");
  const alt = await p.evaluate(() => { const r = document.querySelector('#scRows .spz-row[data-id="s3"] .spz-r1').getBoundingClientRect(); const g = document.querySelector('#scRows .spz-row[data-id="s3"] .spz-grip').getBoundingClientRect(); return { h: Math.round(r.height), gw: Math.round(g.width), gh: Math.round(g.height) }; });
  ok(alt.h <= 54, "riga compatta (" + alt.h + " px)"); if (MOB) ok(alt.gw >= 36 && alt.gh >= 40, "area della maniglia " + alt.gw + "×" + alt.gh);
  await shot(p, "acceso_lista");
  ok(Math.abs(await sx(p)) <= 0, "niente scroll orizzontale");
  const pic = MOB ? await tocco(p) : []; ok(pic.length === 0, "bersagli di tocco ≥ 36 px (letti): " + JSON.stringify(pic).slice(0, 300));
  /* tocco = si apre la riga; scrivo nel titolo con la tastiera */
  await p.click('#scRows .spz-row[data-id="s3"] .spz-main'); await dorme(300);
  ok(await p.evaluate(() => !!document.querySelector('#scRows .spz-row[data-id="s3"] .spz-ed')), "il tocco apre il modulo della riga");
  await shot(p, "acceso_riga_aperta");
  ok(Math.abs(await sx(p)) <= 0, "niente scroll orizzontale con la riga aperta");
  const tit = p.locator('#scRows .spz-row[data-id="s3"] [data-f="titolo"]'); await tit.click(); await tit.evaluate((e) => e.setSelectionRange(e.value.length, e.value.length)); await p.keyboard.type(" (rivisto)");
  await dorme(1600);
  const m = sp.chiamate.filter((c) => c.fn === "spazio_modifica");
  ok(m.length === 1 && m[0].a.p_versione === 1 && m[0].a.p_operazioni[0].op === "sostituisci_tutto", "UNA scrittura, con la versione letta (1): " + m.length);
  ok(sp.voci[2].titolo === "Primo brano di prova (rivisto)", "il titolo è arrivato al server: " + sp.voci[2].titolo);
  ok(await p.evaluate(() => state.scaletta && state.scaletta.some((v) => v.v2 && /rivisto/.test(v.titolo))), "la copia nel documento è aggiornata (v2)");
  /* aggiungi un brano e riordina con ↑ */
  await p.click('#spzAdd [data-spz-add="brano"]'); await dorme(400);
  await p.keyboard.type("Brano aggiunto"); await dorme(1600);
  ok(sp.voci.length === 9 && sp.voci[8].titolo === "Brano aggiunto" && /^s\d+$/.test(sp.voci[8].id), "il brano nuovo è sul server con un id vero");
  await p.click('#scRows .spz-row:last-child [data-spz="su"]'); await dorme(1600);
  ok(sp.voci[7].titolo === "Brano aggiunto", "«↑» sposta e salva");
  /* togli: due tocchi */
  await p.click('#scRows .spz-row[data-id="' + sp.voci[7].id + '"] [data-spz="via"]'); await dorme(200);
  await p.click('#scRows .spz-row[data-id="' + sp.voci[7].id + '"] [data-spz="via"]'); await dorme(1600);
  ok(sp.voci.length === 8, "«Togli» chiede conferma e poi toglie");
  /* PDF: dai momenti */
  const pdf = await p.evaluate(async () => { const r = await spzPdfCostruisci(); return { n: r.doc.getNumberOfPages(), nome: r.nome }; });
  ok(pdf.n === 1 && /scaletta/i.test(pdf.nome), "PDF: una facciata, nome " + pdf.nome);
  ok(p.__err.length === 0, "nessun errore JS " + p.__err.join(" / ").slice(0, 200));
  await ctx.close();
};
sc.conflitto = async () => {
  console.log("CONFLITTO: qualcuno cambia la scaletta mentre scrivo → unione e avviso, nessuna parola persa");
  const db = new Db(); db.seed("Prova conflitto", 2); const sp = new Spazi(true); sp.metti(VOCI); const ctx = await contesto(db, sp); const p = await apri(ctx);
  await apriPannello(p);
  /* un altro cambia il campo ORA del brano 1 e la versione sale */
  sp.voci[2].ora = "21:15"; sp.versione = 5;
  await p.click('#scRows .spz-row[data-id="s4"] .spz-main'); await dorme(300);
  await p.locator('#scRows .spz-row[data-id="s4"] [data-f="canta"]').fill("Mia nota di chi canta"); await dorme(2200);
  ok(sp.voci[3].canta === "Mia nota di chi canta" && sp.voci[2].ora === "21:15", "sul server ci sono la mia modifica E quella loro");
  ok(/unito/.test(await p.evaluate(() => document.getElementById("spzMsg").textContent)), "avviso chiaro: " + await p.evaluate(() => document.getElementById("spzMsg").textContent));
  ok(await p.evaluate(() => document.querySelector('#scRows .spz-row[data-id="s4"] [data-f="canta"]').value === "Mia nota di chi canta"), "ciò che avevo scritto è ancora sullo schermo");
  await shot(p, "conflitto");
  ok(p.__err.length === 0, "nessun errore JS " + p.__err.join(" / ").slice(0, 200));
  await ctx.close();
};
sc.offline = async () => {
  console.log("OFFLINE: copia in sola lettura con avviso; se la scrittura non parte le modifiche restano e c'è «Riprova»");
  const db = new Db(); db.seed("Prova offline", 2); const sp = new Spazi(true); sp.metti(VOCI); const ctx = await contesto(db, sp); const p = await apri(ctx);
  await apriPannello(p); await p.evaluate(() => toggleScaletta()); await dorme(300);
  sp.rete = false; await p.reload({ waitUntil: "load" }); await p.waitForFunction(() => typeof state !== "undefined" && state.items && state.items.length >= 1, null, { timeout: 15000 }); await dorme(1200);
  await apriPannello(p);
  const t = await p.evaluate(() => document.getElementById("spzMsg").textContent);
  ok(/Senza rete/.test(t) && (await rig(p)).length === 8, "copia con avviso: " + t);
  ok(await p.evaluate(() => document.querySelector('#scRows .spz-row .spz-grip').disabled && document.getElementById("spzAdd").hidden), "sola lettura: niente maniglie né tasti di aggiunta");
  await shot(p, "offline");
  /* rete che cade mentre scrivo */
  sp.rete = true; await p.evaluate(() => { toggleScaletta(); }); await dorme(300); await apriPannello(p); await dorme(600);
  await p.click('#scRows .spz-row[data-id="s6"] .spz-main'); sp.rete = false;
  await p.locator('#scRows .spz-row[data-id="s6"] [data-f="titolo"]').fill("Scritto senza rete"); await dorme(1800);
  const e = await p.evaluate(() => document.getElementById("spzMsg").textContent);
  ok(/manca la rete|restano qui/.test(e), "avviso di mancata rete: " + e);
  ok(await p.evaluate(() => document.querySelector('#scRows .spz-row[data-id="s6"] [data-f="titolo"]').value === "Scritto senza rete"), "il testo resta sullo schermo");
  sp.rete = true; await p.click('#spzMsg [data-spz="riprova"]'); await dorme(1500);
  ok(sp.voci[5].titolo === "Scritto senza rete", "«Riprova» salva");
  await ctx.close();
};
sc.spazio_dedicato = async () => {
  console.log("SCHEDA: la sezione scaletta è lo specchio in sola lettura, con «Apri Scaletta»");
  const db = new Db(); db.seed("Prova scheda", 2); const sp = new Spazi(true); sp.metti(VOCI); const ctx = await contesto(db, sp); const p = await apri(ctx);
  const s = await p.evaluate(() => ({ e: typeof schedaEsito === "function" ? schedaEsito({ errore: "spazio_dedicato", spazio: "scaletta", usa: "modifica_scaletta" }, null) : null, f: typeof schedaSpecchioHtml === "function" ? schedaSpecchioHtml({ sezione: "scaletta", spazio: "scaletta" }) : "" }));
  ok(s.e && s.e.tipo === "spazio" && s.e.spazio === "scaletta", "l'errore spazio_dedicato è riconosciuto: " + JSON.stringify(s.e));
  ok(/Apri Scaletta/.test(s.f) && /sola lettura/.test(s.f), "la sezione-specchio dice «sola lettura» e ha «Apri Scaletta»");
  ok(!/Apri Scaletta/.test(await p.evaluate(() => schedaSpecchioHtml({ sezione: "organico", spazio: "organico" }))), "l'organico: solo la nota");
  await ctx.close();
};
sc.volo = async () => {
  console.log("DURANTE IL SALVATAGGIO: ciò che scrivo mentre la richiesta è in volo parte dopo; i campi non si ricostruiscono; «da chiarire» da solo si salva");
  const db = new Db(); db.seed("Prova volo", 2); const sp = new Spazi(true); sp.metti(VOCI); const ctx = await contesto(db, sp); const p = await apri(ctx);
  await apriPannello(p);
  await p.click('#scRows .spz-row[data-id="s6"] .spz-main'); await dorme(300);
  const tit = p.locator('#scRows .spz-row[data-id="s6"] [data-f="titolo"]'); await tit.click(); await tit.evaluate((e) => { e.__marca = 1; e.setSelectionRange(e.value.length, e.value.length); });
  sp.ritardo = 1500; sp.forzaNC = true;   /* la prima risposta è «nessun cambiamento»: la base NON deve assorbire il «B» scritto nel frattempo */
  await p.keyboard.type(" A"); await dorme(1100);   /* la richiesta è partita (0,8 s) e risponde tra 1,5 s */
  await p.keyboard.type("B"); await dorme(4500);
  ok(sp.voci[5].titolo === "Terzo brano AB", "il testo scritto durante il volo è arrivato: " + sp.voci[5].titolo);
  ok(await p.evaluate(() => document.querySelector('#scRows .spz-row[data-id="s6"] [data-f="titolo"]').__marca === 1 && document.activeElement.getAttribute("data-f") === "titolo"), "il campo è lo stesso (non ricostruito) e ha ancora il fuoco");
  sp.ritardo = 0;
  await p.click('#spzAdd [data-spz-add="brano"]'); await dorme(300);
  await p.locator('#scRows .spz-row:last-child [data-f="stato"]').check(); await dorme(1800);
  ok(sp.voci.length === 9 && sp.voci[8].stato === "da_chiarire", "un momento con solo «Da chiarire» arriva al server");
  ok(p.__err.length === 0, "nessun errore JS " + p.__err.join(" / ").slice(0, 200));
  await ctx.close();
};
/* ── perdita di dati (28/12/2026): due progetti, risposte perse, letture fallite. ── */
const PID2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const docT = (p) => p.evaluate(() => (state.scaletta || []).map((v) => v.titolo));
const msg = (p) => p.evaluate(() => { const e = document.getElementById("spzMsg"); return e.offsetHeight ? e.textContent : ""; });
const scrivi = async (p, id, f, t) => { if (!(await p.locator(`#scRows .spz-row[data-id="${id}"] .spz-ed`).count())) await p.click(`#scRows .spz-row[data-id="${id}"] .spz-main`); await p.locator(`#scRows .spz-row[data-id="${id}"] [data-f="${f}"]`).fill(t); };
/* due progetti con due spazi separati: A = VOCI, B = un brano */
async function dueProgetti() {
  const db = new Db(); db.seed("Progetto A", 2); const r = structuredClone(db.rows[0]); r.id = PID2; r.title = "Progetto B"; r.data.variants[0].state.titolo = "Progetto B"; r.data.variants[0].state.scaletta = [{ tipo: "brano", titolo: "Brano di B", durata: "3:00", note: "" }]; db.rows.push(r);
  const a = new Spazi(true), b = new Spazi(true); a.metti(VOCI); b.metti([{ id: "s1", tipo: "brano", titolo: "Brano di B", durata: "3:00" }]);
  const sp = { a, b, ritardo: 0, rpc: (fn, x) => (x.p_id === PID2 ? b : a).rpc(fn, x) }; const ctx = await contesto(db, sp); const p = await apri(ctx); return { db, sp, a, b, ctx, p };
}
const apriAltro = async (p, id) => { await p.evaluate((x) => window.__cloud.open(x), id); for (let i = 0; i < 40; i++) { await dorme(150); if (await p.evaluate((x) => window.__cloud.currentId() === x, id)) break; const k = p.locator("#confirmModal button:visible", { hasText: /Apri progetto/ }); if (await k.count()) await k.first().click(); } await dorme(300); return p.evaluate((x) => window.__cloud.currentId() === x, id); };
sc.altro = async () => {
  console.log("ALTRO PROGETTO: il salvataggio di A (lento, poi senza rete) non tocca la scaletta di B; il pannello aperto legge quella di B");
  const { db, sp, a, b, ctx, p } = await dueProgetti(); await apriPannello(p);
  await scrivi(p, "s6", "titolo", "Modifica in A"); sp.ritardo = 4000; await dorme(900); ok(await apriAltro(p, PID2), "aperto B"); sp.ritardo = 0; await dorme(5000);
  ok(JSON.stringify(await docT(p)) === '["Brano di B"]', "documento di B dopo la risposta di A: " + JSON.stringify(await docT(p)));
  ok(a.voci[5].titolo === "Modifica in A" && b.voci.length === 1, "la modifica è nello spazio di A");
  ok((await rig(p)).join() === "1|Brano di B", "il pannello aperto mostra lo spazio di B: " + (await rig(p)).join(" ; "));
  await scrivi(p, "s1", "titolo", "Scritto in B"); a.rete = b.rete = false; await dorme(1500); ok(/Riprova/.test(await msg(p)), "in B: " + await msg(p));
  ok(await apriAltro(p, PID), "tornato ad A"); await dorme(800); ok(!(await docT(p)).includes("Scritto in B") && !/Scritto in B/.test((await rig(p)).join()), "la modifica di B non entra in A");
  a.rete = b.rete = true; ok(await apriAltro(p, PID2), "riaperto B"); await dorme(2500); ok(b.voci[0].titolo === "Scritto in B" && (await docT(p)).join() === "Scritto in B", "riaprendo B la modifica si salva da sola");
  await dorme(11000); ok(db.rows[1].data.variants[0].state.scaletta.map((v) => v.titolo).join() === "Scritto in B", "B online ha la sua scaletta"); ok(p.__err.length === 0, "nessun errore JS " + p.__err.join(" / ").slice(0, 200)); await ctx.close();
};
sc.tolto = async () => {
  console.log("TOLTO ALTROVE ma modificato qui: resta, e i salvataggi dopo passano");
  const { a, ctx, p } = await dueProgetti(); await apriPannello(p); await p.click('#scRows .spz-row[data-id="s4"] .spz-main'); a.voci = a.voci.filter((v) => v.id !== "s4"); a.versione++;
  await p.locator('#scRows .spz-row[data-id="s4"] [data-f="canta"]').click(); await p.locator('#scRows .spz-row[data-id="s4"] [data-f="canta"]').fill("Voce nuova"); await dorme(2500);
  ok(a.voci.some((v) => v.canta === "Voce nuova" && v.id === "s9"), "tenuto con un id nuovo"); ok(await p.evaluate(() => document.activeElement.getAttribute("data-f") === "canta"), "il cursore resta nel campo");
  await scrivi(p, "s6", "titolo", "Corretto dopo"); await dorme(1500); ok(a.voci.some((v) => v.titolo === "Corretto dopo"), "le modifiche dopo arrivano"); await ctx.close();
};
sc.doppio = async () => {
  console.log("RISPOSTA PERSA: il momento aggiunto resta uno solo");
  const { a, ctx, p } = await dueProgetti(); await apriPannello(p); await p.click('#spzAdd [data-spz-add="brano"]'); await dorme(300); a.perdiRisposta = true; await p.keyboard.type("Brano nuovo"); await dorme(1500);
  await p.click('#spzMsg [data-spz="riprova"]'); await dorme(2000); ok(a.voci.filter((v) => v.titolo === "Brano nuovo").length === 1 && a.voci.length === 9, "uno solo: " + a.voci.map((v) => v.id).join()); ok((await rig(p)).length === 9, "anche a schermo"); await ctx.close();
};
sc.senzacopia = async () => {
  console.log("PRIMA APERTURA CON LETTURA FALLITA: copia del documento in sola lettura, «Riprova» legge");
  for (const guasto of ["rete", "errore"]) { const { a, ctx, p } = await dueProgetti(); await p.evaluate((v) => { state.scaletta = scalettaNorm(spzCopiaDoc(v)); save(); }, VOCI); await dorme(300);
    if (guasto === "rete") a.rete = false; else a.errNext = { ok: false, errore: "errore_interno" }; await apriPannello(p);
    ok((await rig(p)).length === 8 && /sola lettura.*Riprova/.test(await msg(p)), guasto + ": " + await msg(p)); ok(await p.locator("#scRows .sc-tit").count() === 0 && await p.evaluate(() => document.getElementById("spzAdd").hidden), "niente da scrivere");
    await shot(p, "senzacopia_" + guasto); a.rete = true; await p.click('#spzMsg [data-spz="riprova"]'); await dorme(900); await scrivi(p, "s6", "titolo", "Corretto"); await dorme(1500); ok(a.voci[5].titolo === "Corretto", "dopo «Riprova» si scrive"); await ctx.close(); }
};
sc.tastiera = async () => {
  console.log("TASTIERA NUMERICA: «2110» e «4,30»");
  const { a, ctx, p } = await dueProgetti(); await apriPannello(p); await p.click('#scRows .spz-row[data-id="s6"] .spz-main'); const L = (f) => p.locator(`#scRows .spz-row[data-id="s6"] [data-f="${f}"]`);
  await L("ora").fill(""); await L("ora").pressSequentially("2110", { delay: 60 }); await L("durata").fill(""); await L("durata").pressSequentially("4,30", { delay: 60 }); await L("titolo").click(); await dorme(1500);
  ok(a.voci[5].ora === "21:10" && a.voci[5].durata === "4:30", a.voci[5].ora + " · " + a.voci[5].durata); ok(await L("ora").inputValue() === "21:10" && await L("durata").inputValue() === "4:30", "a schermo lo stesso"); await ctx.close();
};
sc.ricarica = async () => {
  console.log("PAGINA RICARICATA con modifiche non salvate: senza rete e subito dopo l'ultimo tasto");
  for (const rete of [false, true]) { const { a, ctx, p } = await dueProgetti(); p.on("dialog", (d) => d.accept()); await apriPannello(p); a.rete = rete; await scrivi(p, "s6", "titolo", "Scritto e chiuso");
    if (!rete) { await p.evaluate(() => { window.__t = []; const o = window.__toast; window.__toast = function (m) { window.__t.push(m); return o.apply(this, arguments); }; toggleScaletta(); }); await dorme(1200); ok(await p.evaluate(() => window.__t.some((x) => /non è ancora salvata/.test(x)) && uscitaDaChiedere()), "avviso, e chiudendo la pagina si chiede"); }
    await p.reload({ waitUntil: "load" }); await dorme(2500); a.rete = true; await apriPannello(p); await dorme(2000);
    ok(a.voci[5].titolo === "Scritto e chiuso" && (await rig(p)).some((x) => /Scritto e chiuso/.test(x)), (rete ? "con" : "senza") + " rete: il testo c'è ed è online"); ok(a.voci.length === 8, "nessun doppione");
    ok(await p.evaluate(() => !Object.keys(localStorage).some((k) => /bozzascaletta/.test(k)) && !uscitaDaChiedere()), "bozza tolta"); ok(p.__err.length === 0, "nessun errore JS " + p.__err.join(" / ").slice(0, 200)); await ctx.close(); }
};
sc.corretto = async () => {
  console.log("PAGINA CHIUSA CON L'INVIO IN VOLO, arrivato, e poi un altro corregge: la correzione resta e il brano non raddoppia");
  const { a, sp, ctx, p } = await dueProgetti(); p.on("dialog", (d) => d.accept()); await apriPannello(p); await scrivi(p, "s6", "titolo", "Mio titolo");
  await p.click('#spzAdd [data-spz-add="brano"]'); await dorme(200); a.perdiRisposta = true; await p.keyboard.type("Brano nuovo"); await dorme(1300); ok(a.voci.length === 9 && a.versione === 2, "l'invio è arrivato");
  await p.goto("about:blank"); a.voci[5].titolo = "Titolo corretto da un altro"; a.versione++;
  await p.goto("https://stageplot.it/app/?p=" + PID, { waitUntil: "load" }); await dorme(2500); { const k = p.locator("#confirmModal button:visible", { hasText: /Apri/ }); if (await k.count()) await k.first().click(); await dorme(1500); } await apriPannello(p); await dorme(2000);
  ok(a.versione === 3 && a.voci.length === 9 && a.voci[5].titolo === "Titolo corretto da un altro", "server intatto: v" + a.versione + ", " + a.voci.length + " momenti, " + a.voci[5].titolo);
  const m = await msg(p), scritture = a.chiamate.filter((c) => c.fn === "spazio_modifica").length; ok(/non sono salvate/.test(m) && /Brano · .*Mio titolo/.test(m) && /Brano · Brano nuovo/.test(m) && !/Rimetti/.test(m), "avviso: " + m); ok((await rig(p)).length === 9 && Math.abs(await sx(p)) <= 0, "9 righe, niente scroll orizzontale"); await shot(p, "bozza_da_parte");
  await p.evaluate(() => { window.__cop = null; Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: (x) => { window.__cop = x; return Promise.resolve(); } } }); }); await p.click('#spzMsg [data-spz="copia"]'); ok(/Mio titolo[\s\S]*\n.*Brano nuovo/.test(await p.evaluate(() => window.__cop)), "«Copia»");
  await p.click('#spzMsg [data-spz="visto"]'); await dorme(1500); ok(!(await msg(p)) && await p.evaluate(() => !Object.keys(localStorage).some((k) => /bozzascaletta/.test(k))), "«Ho visto»: scartata"); ok(a.versione === 3 && a.chiamate.filter((c) => c.fn === "spazio_modifica").length === scritture, "nessuna scrittura"); ok(p.__err.length === 0, "nessun errore JS " + p.__err.join(" / ").slice(0, 200)); await ctx.close();
};
const elenco = process.argv[2] ? [process.argv[2]] : Object.keys(sc);
for (const k of elenco) { if (!sc[k]) { console.log("scenario sconosciuto: " + k); ko++; continue; } await sc[k](); }
await browser.close();
console.log("\n" + (ko === 0 ? "✓ TUTTO OK" : "✗ " + ko + " KO") + " — " + n + " controlli (" + NOME + " " + VW + "x" + VH + ")");
process.exit(ko === 0 ? 0 : 1);
