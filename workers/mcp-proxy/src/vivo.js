// L2e (24/12/2026): il «link vivo» https://mcp.stageplot.it/s/<codice>[/p]. Un link PERMANENTE per progetto che mostra l'IMMAGINE dell'ultima versione salvata
// (o di una scena fissata). Progetto: STAGEPLOT/analisi/2026-12-21_MCP/L2e_LINK_VIVO.md (§ 10 = correzioni dopo la rilettura).
//
// Il Worker parla col database SOLO con tre RPC protette da un segreto proprio (VIVO_SEGRETO; nel database sta l'impronta):
//   mcp_link_vivo_stato(codice, segreto)        piccola: la marca della versione (aggiornato_il) e la scena risolta; chiamata a OGNI apertura (la revoca è immediata)
//   mcp_link_vivo_dati(codice, segreto)         il documento per il disegno, GIÀ ripulito dei campi privati (contatti, orari, scaletta, nomi…); non conta nulla
//   mcp_link_vivo_conta(codice, segreto, hash)  presa atomica «sto disegnando questo contenuto» + quota del proprietario
// Ogni caso negativo del database è lo stesso `non_disponibile` (nessun oracolo): qui diventa la stessa paginetta 404.
//
// In KV UNA chiave per link, `L:<codice>`, un blob (intestazione JSON + PNG + miniatura) scritto in un colpo solo, TTL 30 giorni. Una versione nuova che non cambia il
// disegno (stesso hash del contenuto) costa solo la riscrittura della marca; una che lo cambia costa un disegno (quota del proprietario) e una scrittura.
import { BrowserLimiteGiornaliero, BrowserOccupato, VALVOLA_BROWSER_MS, browserOltreValvola, lanciaBrowser, marcaAvvio, prendiTurno, restituibile, contentDisposition, costruisciDocumento, nomeSicuro, registraUso, segretoValido, sha256Hex } from "./render.js";

const SUPABASE = "https://vsodplqkuvnsdiikvmjb.supabase.co";
const PAGINA_RENDER = "https://stageplot.it/app/?render=1";
export const LINK_VIVO_BASE = "https://mcp.stageplot.it/s/";
/** si alza A MANO quando cambia davvero il modo di disegnare (la build dell'app NON entra nell'hash: ogni merge rifarebbe tutti i link e brucerebbe la quota) */
export const EPOCA_DISEGNO = "1";
export const TTL_VIVO_S = 30 * 86400;
/** una versione che non cambia il disegno NON riscrive il blob (un PNG di ~1 MB per scrittura): la marca si aggiorna in KV al massimo ogni 10 minuti per link; nel frattempo la ricorda l'isolate */
export const INTERVALLO_MARCA_MS = 10 * 60 * 1000;
export { VALVOLA_BROWSER_MS };   // la valvola è di render.js (unica fonte: `uso:<giorno>`)
export const MAX_FILE_BYTE = 24 * 1024 * 1024;
const MAX_ANTEPRIMA_BYTE = 500 * 1024;
const LATO_ANTEPRIMA_PX = 1200;
const TEMPO_BROWSER_MS = 25000;
const RE_CODICE = /^[0-9A-Za-z]{12}$/;
const RE_HASH = /^[0-9a-f]{64}$/;
const ATTESA_PRESA_MS = 2500, TENTATIVI_ATTESA = 8;

const BASE = {
  "cache-control": "no-cache", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer",
  "x-robots-tag": "noindex, nofollow, noarchive",
};
const RE_ANTEPRIMA_BOT = /(whatsapp|facebookexternalhit|facebot|telegrambot|twitterbot|slackbot|linkedinbot|discordbot|skypeuripreview|signal|imessage|applebot)/i;
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pagina = (status, titolo, testo, extra = {}) => new Response(
  `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${esc(titolo)}</title>` +
  `<style>body{font:16px system-ui,sans-serif;margin:0;display:grid;place-items:center;min-height:100vh;background:#f6f6f4;color:#222}main{max-width:26rem;padding:1.5rem;text-align:center}</style></head>` +
  `<body><main><h1 style="font-size:1.1rem">${esc(titolo)}</h1><p>${esc(testo)}</p></main></body></html>`,
  { status, headers: { "content-type": "text/html; charset=utf-8", ...BASE, "cache-control": "no-store", ...extra } });
const nonDisponibile = () => pagina(404, "Link non più disponibile", "Questo stage plot non è più condiviso. / This stage plot is no longer shared.");
const inPreparazione = () => pagina(503, "Immagine in preparazione", "Riprova tra qualche secondo. / Please try again in a few seconds.", { "retry-after": "10" });

// ───────────────────────────────────────────────────────────── il blob in KV
const enc = new TextEncoder(), dec = new TextDecoder();
/** [4 byte: lunghezza dell'intestazione][intestazione JSON][PNG][miniatura]; l'intestazione dice le lunghezze, così si controlla che il blob sia intero */
export function impacchetta(meta, png, anteprima) {
  const head = enc.encode(JSON.stringify({ ...meta, v: 1, png: png.length, prev: anteprima ? anteprima.length : 0 }));
  const out = new Uint8Array(4 + head.length + png.length + (anteprima ? anteprima.length : 0));
  new DataView(out.buffer).setUint32(0, head.length);
  out.set(head, 4); out.set(png, 4 + head.length);
  if (anteprima) out.set(anteprima, 4 + head.length + png.length);
  return out;
}
export function spacchetta(buf) {
  try {
    const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    if (u.length < 8) return null;
    const n = new DataView(u.buffer, u.byteOffset, u.byteLength).getUint32(0);
    if (n < 2 || n > 4096 || 4 + n > u.length) return null;
    const m = JSON.parse(dec.decode(u.subarray(4, 4 + n)));
    if (!m || m.v !== 1 || !Number.isInteger(m.png) || !Number.isInteger(m.prev) || m.png < 1 || m.prev < 0) return null;
    if (typeof m.marca !== "string" || typeof m.h !== "string" || !RE_HASH.test(m.h) || typeof m.scena !== "string" || typeof m.nome !== "string") return null;
    if (4 + n + m.png + m.prev !== u.length) return null;
    const png = u.subarray(4 + n, 4 + n + m.png);
    return { meta: m, png, anteprima: m.prev ? u.subarray(4 + n + m.png) : null };
  } catch { return null; }
}

// ───────────────────────────────────────────────────────────── database
async function rpc(deps, nome, corpo) {
  const r = await deps.fetch(SUPABASE + "/rest/v1/rpc/" + nome, {
    method: "POST", headers: { "content-type": "application/json", apikey: deps.anon, authorization: "Bearer " + deps.anon }, body: JSON.stringify(corpo), redirect: "manual",
  });
  if (!r.ok) throw new Error("rpc");
  return await r.json();
}

// ───────────────────────────────────────────────────────────── la striscia in fondo: «Scena: <nome> · aggiornato GG/MM/AAAA HH:MM» (ora di Roma)
export function testoStriscia(nomeScena, isoModifica) {
  const d = new Date(isoModifica);
  let quando = "";
  if (!Number.isNaN(d.getTime())) {
    const p = Object.fromEntries(new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(d).map((x) => [x.type, x.value]));
    quando = `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
  }
  const nome = String(nomeScena ?? "").replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  return (nome ? "Scena: " + nome : "Scena") + (quando ? " · aggiornato " + quando : "");
}

// ───────────────────────────────────────────────────────────── il browser: disegna col motore dell'app, poi aggiunge la striscia sul canvas (testo come TESTO, mai HTML)
const NELLA_PAGINA = `
async function (doc, venue, opz, striscia, latoAnteprima, maxAnteprima) {
  var d = doc;
  if (venue && typeof importaDocumentoDaFileInterno === "function") { try { d = importaDocumentoDaFileInterno({ data: doc, venue_image: venue }); } catch (e) { d = doc; } }
  var pieno = await window.__stageplotRender(d, opz);
  if (!pieno || pieno.ok !== true) return { ok: false, errore: String((pieno && pieno.errore) || "render") };
  var img = new Image();
  await new Promise(function (ok, ko) { img.onload = ok; img.onerror = ko; img.src = "data:image/png;base64," + pieno.base64; });
  var W = img.naturalWidth, H = img.naturalHeight, F = Math.max(28, Math.round(Math.min(W, H) * 0.03));
  var c = document.createElement("canvas"); c.width = W; c.height = H + F;
  var x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, W, H + F); x.drawImage(img, 0, 0);
  x.strokeStyle = "#d8d8d8"; x.lineWidth = 1; x.beginPath(); x.moveTo(0, H + 0.5); x.lineTo(W, H + 0.5); x.stroke();
  var px = Math.round(F * 0.5), pad = Math.round(F * 0.6);
  x.fillStyle = "#555"; x.textBaseline = "middle"; x.textAlign = "left";
  do { x.font = px + "px sans-serif"; px -= 1; } while (x.measureText(striscia).width > W - 2 * pad && px > 8);
  x.fillText(striscia, pad, H + F / 2);
  var png = c.toDataURL("image/png").split(",")[1];
  var anteprima = null;
  try {
    var k = Math.min(1, latoAnteprima / Math.max(c.width, c.height));
    var c2 = document.createElement("canvas"); c2.width = Math.max(1, Math.round(c.width * k)); c2.height = Math.max(1, Math.round(c.height * k));
    var x2 = c2.getContext("2d"); x2.fillStyle = "#fff"; x2.fillRect(0, 0, c2.width, c2.height); x2.drawImage(c, 0, 0, c2.width, c2.height);
    var mime = "image/png", b64 = c2.toDataURL("image/png").split(",")[1];
    if (b64.length * 0.75 > maxAnteprima) {
      b64 = null; mime = "image/jpeg";
      var qs = [0.8, 0.65, 0.5, 0.35];
      for (var i = 0; i < qs.length && !b64; i++) { var u = c2.toDataURL("image/jpeg", qs[i]).split(",")[1]; if (u.length * 0.75 <= maxAnteprima) b64 = u; }
    }
    if (b64) anteprima = { b64: b64, mime: mime };
  } catch (e) { anteprima = null; }
  return { ok: true, base64: png, larghezza_px: c.width, altezza_px: c.height, avvisi: pieno.avvisi || [], anteprima: anteprima };
}`;

/** apre Chromium, disegna, chiude SEMPRE il browser (ogni minuto aperto si paga). Stessa rete chiusa di L2b: solo https://stageplot.it/ */
/** C2: stessa fila e stessi tentativi degli export (un browser alla volta); chi aspetta oltre `scadenza` riceve BrowserOccupato */
export const BUDGET_AVVIO_VIVO_MS = 15000;
export async function disegnaVivo(env, puppeteer, doc, venue, opz, striscia, attendi = (ms) => new Promise((ok) => setTimeout(ok, ms)), ora = Date.now, scadenza = Infinity) {
  const rilascia = await prendiTurno(ora, scadenza);
  let browser;
  try { browser = await lanciaBrowser(env, puppeteer, attendi, ora, scadenza); } catch (e) { rilascia(); throw marcaAvvio(e); }
  try {
    const contesto = await browser.createBrowserContext();
    const pag = await contesto.newPage();
    await pag.setRequestInterception(true);
    pag.on("request", (rq) => {
      const u = rq.url();
      if (u.startsWith("https://stageplot.it/") || u.startsWith("data:") || u.startsWith("blob:") || u === "about:blank") rq.continue(); else rq.abort();
    });
    const lavoro = (async () => {
      await pag.goto(PAGINA_RENDER, { waitUntil: "load", timeout: TEMPO_BROWSER_MS });
      await pag.waitForFunction("window.__stageplotRenderPronto===true", { timeout: TEMPO_BROWSER_MS });
      return await pag.evaluate(`(${NELLA_PAGINA})(${JSON.stringify(doc)}, ${JSON.stringify(venue ?? null)}, ${JSON.stringify(opz)}, ${JSON.stringify(striscia)}, ${LATO_ANTEPRIMA_PX}, ${MAX_ANTEPRIMA_BYTE})`);
    })();
    let timer;
    const scaduto = new Promise((_, ko) => { timer = setTimeout(() => ko(new Error("timeout")), TEMPO_BROWSER_MS + 5000); });
    try { return await Promise.race([lavoro, scaduto]); } finally { clearTimeout(timer); lavoro.catch(() => {}); }
  } finally {
    try { await browser.close(); } catch { /* già chiuso */ }
    rilascia();
  }
}

const byteDaBase64 = (b64) => { const s = atob(b64); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
const confermate = new Map();   // codice → {marca, scena, h}: «questa marca ha lo stesso disegno» ricordato in memoria (KV non si riscrive a ogni salvataggio)
const ricorda = (codice, v) => { if (confermate.size >= 500) confermate.clear(); confermate.set(codice, v); };
export function dimenticaVivo() { confermate.clear(); inFlight.clear(); negativiMemoria.clear(); }
/** cache negativa SOLO nella memoria dell'isolate (25/12/2026, rilettura Opus): una put in KV per ogni codice inventato brucerebbe le 1.000 scritture/giorno del piano Free (si fermerebbero export e link vivi per tutti).
 *  La difesa vera contro chi prova codici a caso è la regola di rate limit di Cloudflare (G1). */
export const TTL_NEGATIVO_S = 60;
const negativiMemoria = new Map();   // chiave → scadenza (ms)
function ricordaNegativo(deps, chiave) {
  if (negativiMemoria.size >= 500) negativiMemoria.clear();
  negativiMemoria.set(chiave, deps.ora() + TTL_NEGATIVO_S * 1000);
}
const inFlight = new Map();   // una sola lavorazione per (link, hash) dentro lo stesso isolate; fra isolate decide la presa del database

// ───────────────────────────────────────────────────────────── la rotta
/**
 * deps = { fetch, anon, ora: () => ms, puppeteer: () => Promise<modulo>, disegna?: (env, puppeteer, doc, venue, opz, striscia) => esito, attendi?: (ms) => Promise, log? }
 * env  = { RENDER (KV), BROWSER, VIVO_SEGRETO }
 */
export async function gestisciVivo(request, env, deps) {
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
  const m = /^\/s\/([0-9A-Za-z]+)(\/p)?$/.exec(new URL(request.url).pathname);
  if (!m || !RE_CODICE.test(m[1])) return nonDisponibile();
  const codice = m[1], soloAnteprima = !!m[2];
  if (!segretoValido(env.VIVO_SEGRETO) || !env.RENDER || !deps.anon) { deps.log?.("vivo: configurazione incompleta o segreto troppo corto"); return inPreparazione(); }
  const segreto = env.VIVO_SEGRETO;

  // sic_4: cache NEGATIVA di 60 s per i codici che il database dice inesistenti (o revocati): chi prova codici a caso non carica il database a ogni richiesta. Chiave = impronta del codice, mai il codice.
  const chiaveNeg = "neg:" + await sha256Hex(codice);
  if (negativiMemoria.get(chiaveNeg) > deps.ora()) return nonDisponibile();

  let st;
  try { st = await rpc(deps, "mcp_link_vivo_stato", { p_codice: codice, p_segreto: segreto }); } catch { deps.log?.("vivo: database non raggiungibile"); return inPreparazione(); }
  if (!st || st.ok !== true || typeof st.aggiornato_il !== "string" || typeof st.scena_id !== "string") {
    if (st && st.ok === false) ricordaNegativo(deps, chiaveNeg);   // risposta chiara del database; un errore di rete o una risposta strana NON si ricorda
    return nonDisponibile();
  }

  const chiave = "L:" + codice;
  let blob = null;
  try { const b = await env.RENDER.get(chiave, "arrayBuffer"); blob = b ? spacchetta(b) : null; } catch { blob = null; }
  const conf = blob ? confermate.get(codice) : null;
  const aggiornato = blob && ((blob.meta.marca === st.aggiornato_il && blob.meta.scena === st.scena_id) ||
    (conf && conf.marca === st.aggiornato_il && conf.scena === st.scena_id && conf.h === blob.meta.h));

  if (!aggiornato) {
    const esito = await aggiorna(env, deps, codice, segreto, st, blob, chiave);
    if (esito.blob) blob = esito.blob;
    else if (!blob) return inPreparazione();
    // altrimenti si serve l'ultima immagine che c'è (la striscia dice di quando è)
  }
  return rispondi(request, blob, st, codice, soloAnteprima);
}

function rispondi(request, blob, st, codice, soloAnteprima) {
  const etag = '"' + blob.meta.h.slice(0, 16) + '"';
  if (soloAnteprima) {
    if (!blob.anteprima) return nonDisponibile();
    return new Response(blob.anteprima, { status: 200, headers: { "content-type": blob.meta.aprev === "image/jpeg" ? "image/jpeg" : "image/png", ...BASE, etag } });
  }
  // chi costruisce le anteprime delle chat (WhatsApp, Telegram…) riceve una paginetta con titolo e miniatura; una persona riceve l'immagine
  if (RE_ANTEPRIMA_BOT.test(request.headers.get("user-agent") || "")) {
    const titolo = esc(String(st.titolo || "Stage plot").slice(0, 120));
    const img = blob.anteprima ? `<meta property="og:image" content="${LINK_VIVO_BASE}${codice}/p"><meta name="twitter:card" content="summary_large_image">` : "";
    return new Response(`<!doctype html><html lang="it"><head><meta charset="utf-8"><title>${titolo}</title><meta name="robots" content="noindex,nofollow"><meta property="og:type" content="website"><meta property="og:title" content="${titolo}"><meta property="og:site_name" content="stageplot.it">${img}</head><body>${titolo}</body></html>`,
      { status: 200, headers: { "content-type": "text/html; charset=utf-8", ...BASE } });
  }
  if (request.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers: { ...BASE, etag } });
  const nome = nomeSicuro(blob.meta.nome, "png");
  return new Response(blob.png, { status: 200, headers: { "content-type": "image/png", "content-disposition": contentDisposition(nome), ...BASE, etag } });
}

/** la marca è cambiata: dati → hash del contenuto → (se uguale) solo la marca; (se diverso) presa atomica + quota + disegno. Restituisce {blob} nuovo o {} (si serve il vecchio). */
async function aggiorna(env, deps, codice, segreto, st, vecchio, chiave) {
  let d;
  try { d = await rpc(deps, "mcp_link_vivo_dati", { p_codice: codice, p_segreto: segreto }); } catch { deps.log?.("vivo: dati non raggiungibili"); return {}; }
  if (!d || d.ok !== true) return {};
  const doc = costruisciDocumento(d);
  const venue = typeof d.venue_image === "string" || (d.venue_image && typeof d.venue_image === "object") ? d.venue_image : null;
  const nomeScena = typeof d.scena_nome === "string" ? d.scena_nome : "";
  const marca = typeof d.aggiornato_il === "string" ? d.aggiornato_il : st.aggiornato_il;
  const scena = typeof d.scena_id === "string" ? d.scena_id : st.scena_id;
  const opz = { documento: "stageplot", scena: 0, formato: "png" };
  // l'hash è sul CONTENUTO (e sul nome della scena, che compare nella striscia), mai sulla data: un salvataggio che non cambia il disegno non lo rifà
  const h = await sha256Hex(JSON.stringify([doc, venue, opz, nomeScena, EPOCA_DISEGNO]));

  if (vecchio && vecchio.meta.h === h) {
    // stesso disegno: NIENTE riscrittura del PNG a ogni salvataggio. Si riscrive (1 scrittura) solo se l'ultima è di oltre 10 minuti fa; altrimenti si ricorda in memoria.
    ricorda(codice, { marca, scena, h });
    const scr = Number.isFinite(vecchio.meta.scr) ? vecchio.meta.scr : 0;
    if (deps.ora() - scr >= INTERVALLO_MARCA_MS) {
      const meta = { ...vecchio.meta, marca, scena, scr: deps.ora() };
      try { await env.RENDER.put(chiave, impacchetta(meta, vecchio.png, vecchio.anteprima), { expirationTtl: TTL_VIVO_S }); } catch { deps.log?.("vivo: KV non scrive la marca"); }
    }
    return { blob: vecchio };
  }

  // valvola a tempo: fuori dalla riserva, oltre ~6 minuti di browser al giorno non si aprono nuovi disegni (si serve l'ultima immagine)
  if (st.riserva !== true && await browserOltreValvola(env, deps)) return {};
  const k = codice + ":" + h;
  if (inFlight.has(k)) return await inFlight.get(k);
  const lavoro = disegnaEScrivi(env, deps, codice, segreto, { doc, venue, opz, h, marca, scena, nomeScena, titolo: d.titolo }, vecchio, chiave).finally(() => inFlight.delete(k));
  inFlight.set(k, lavoro);
  return await lavoro;
}

async function disegnaEScrivi(env, deps, codice, segreto, c, vecchio, chiave) {
  // la presa atomica nel database + la quota del proprietario (a cache mancata, PRIMA di aprire Chromium)
  let q;
  try { q = await rpc(deps, "mcp_link_vivo_conta", { p_codice: codice, p_segreto: segreto, p_hash: c.h }); } catch { deps.log?.("vivo: conta non raggiungibile"); return {}; }
  if (!q || q.ok !== true) {
    if (q?.errore === "in_corso" && !vecchio) {
      // un altro disegno è già in corso per questo contenuto: si aspetta che compaia in KV (poche letture)
      const attendi = deps.attendi ?? ((ms) => new Promise((ok) => setTimeout(ok, ms)));
      for (let i = 0; i < TENTATIVI_ATTESA; i++) {
        await attendi(ATTESA_PRESA_MS);
        try { const b = await env.RENDER.get(chiave, "arrayBuffer"); const s = b ? spacchetta(b) : null; if (s && s.meta.h === c.h) return { blob: s }; } catch { /* riprova */ }
      }
    }
    return {};   // tetto finito o presa altrui: si serve l'immagine che c'è (o «in preparazione»)
  }
  const striscia = testoStriscia(c.nomeScena || c.scena, c.marca);
  let esito;
  const tB = deps.ora();
  try {
    const puppeteer = await deps.puppeteer();
    esito = await (deps.disegna ?? disegnaVivo)(env, puppeteer, c.doc, c.venue, c.opz, striscia, deps.attendi, deps.ora, deps.ora() + BUDGET_AVVIO_VIVO_MS);
  } catch (e) {
    // C2: SOLO se il browser non è partito (occupato, minuti finiti, avvio fallito) si libera subito la presa (non 90 s) e si restituisce il conto
    if (restituibile(e)) {
      try { await rpc(deps, "mcp_link_vivo_rilascia", { p_codice: codice, p_segreto: segreto, p_hash: c.h, p_ricevuta: typeof q.ricevuta === "string" ? q.ricevuta : null }); } catch { deps.log?.("vivo: presa non rilasciata"); }
    }
    if (e instanceof BrowserOccupato || e instanceof BrowserLimiteGiornaliero) { deps.log?.("vivo: browser occupato o minuti finiti"); return {}; }
    await registraUso(env, deps, deps.ora() - tB, false);   // la misura dei consumi (regia): i disegni del link vivo contano come quelli degli export
    deps.log?.("vivo: browser: " + (e instanceof Error ? e.name + (e.message === "timeout" ? " timeout" : "") : "?"));
    return {};
  }
  await registraUso(env, deps, deps.ora() - tB, !!(esito && esito.ok === true));
  if (!esito || esito.ok !== true || typeof esito.base64 !== "string") { deps.log?.("vivo: l'app ha rifiutato il documento"); return {}; }
  let png, anteprima = null;
  try {
    png = byteDaBase64(esito.base64);
    if (esito.anteprima && typeof esito.anteprima.b64 === "string" && /^[A-Za-z0-9+/]+={0,2}$/.test(esito.anteprima.b64)) anteprima = byteDaBase64(esito.anteprima.b64);
  } catch { deps.log?.("vivo: immagine non valida dal browser"); return {}; }
  if (png.length < 1 || png.length > MAX_FILE_BYTE) { deps.log?.("vivo: immagine vuota o troppo grande"); return {}; }
  const meta = { marca: c.marca, scena: c.scena, h: c.h, nome: typeof c.titolo === "string" && c.titolo ? c.titolo + " - stage plot" : "stage-plot", aprev: esito.anteprima?.mime === "image/jpeg" ? "image/jpeg" : "image/png", gen: new Date(deps.ora()).toISOString(), scr: deps.ora() };
  const pacco = impacchetta(meta, png, anteprima);
  try { await env.RENDER.put(chiave, pacco, { expirationTtl: TTL_VIVO_S }); } catch { deps.log?.("vivo: KV non scrive"); return {}; }
  ricorda(codice, { marca: c.marca, scena: c.scena, h: c.h });
  return { blob: spacchetta(pacco) };
}

/** robots.txt di mcp.stageplot.it: niente indicizzazione (le pagine /s/ hanno già X-Robots-Tag) */
export function gestisciRobots(request) {
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
  return new Response("User-agent: *\nDisallow: /\n", { status: 200, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=86400" } });
}
