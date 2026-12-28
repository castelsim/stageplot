// L2b (24/12/2026): il disegno degli stage plot dal telefono. Due rotte, entrambe SOLO per questo Worker (mai inoltrate alla funzione):
//   POST /_render           la funzione `mcp` ci manda {id, scena?, formato, etichette?} con la STESSA Authorization del client (chiave `spk_…` o token OAuth)
//   GET  /f/<chiave>?e&s    il file, per 60 minuti, con firma HMAC (segreto RENDER_FIRMA, solo qui)
//
// /_render: legge i dati della scena con la RPC giusta (`mcp_dati_render` con la chiave, `mcp_utente_dati_render` con il token: controlli di proprietà, Cestino,
// sessione viva e frequenza stanno nel database), poi cache KV, poi Chromium headless (Cloudflare Browser Rendering) che apre l'app VERA in modo rendering
// (`?render=1`, L2a) con la rete bloccata fuori da https://stageplot.it/. I dati restano in memoria: mai nell'URL, mai in un log. L'Authorization non si scrive mai.
const SUPABASE = "https://vsodplqkuvnsdiikvmjb.supabase.co";
const PAGINA = "https://stageplot.it/app/";
const PAGINA_RENDER = PAGINA + "?render=1";
export const LINK_BASE = "https://mcp.stageplot.it/f/";
// UNICO punto dove si decide quanto vive un link: il codice breve, la firma del link lungo e il testo `scade_il` ne dipendono. (Il testo «60 minutes» dello strumento in mcp-server.ts va cambiato insieme: vedi COMANDI_REGIA_L2c.md.)
export const VALIDITA_LINK_S = 3600;          // 60 minuti
export const LUNGHEZZA_CODICE = 12;           // base62: 62^12 ≈ 3,2·10^21 ≈ 71 bit
export const TTL_KV_S = 86400;                // 24 ore
export const MARGINE_RIUSO_CODICE_S = 1800; // un codice già dato si riusa finché gli restano più di 30 minuti
export const MAX_FILE_BYTE = 24 * 1024 * 1024; // il limite di un valore KV è 25 MiB: si resta sotto
export const MAX_ANTEPRIMA_BYTE = 500 * 1024;
const LATO_ANTEPRIMA_PX = 1200;
const TEMPO_BROWSER_MS = 25000;
const MAX_CORPO = 4096;
// S4 (24/12/2026): i fogli dalla scheda evento portano il testo delle sezioni (9 × 20.000 caratteri al massimo, la funzione `mcp` ne manda al più 150.000): solo per loro il corpo può essere grande
const MAX_CORPO_SCHEDA = 400000;
export const DOCUMENTI_SCHEDA = ["scaletta_fonico", "convocazioni_orari", "logistica", "cartellina_a3"];
// copia dichiarata di `supabase/functions/_shared/scheda-sezioni.json` (N12_sem_5): `test/render.test.js` la confronta con il JSON
export const SEZIONI_SCHEDA = ["info", "convocazioni", "organico", "logistica", "pasti", "scaletta", "mixerini", "note", "post_concerto"];

const RE_CHIAVE = /^spk_[0-9a-f]{64}$/;
const RE_JWT = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RE_SCENA_ID = /^[A-Za-z][A-Za-z0-9]{0,39}$/;
const RE_HASH = /^[0-9a-f]{64}$/;
const RE_CODICE = new RegExp("^[0-9A-Za-z]{" + LUNGHEZZA_CODICE + "}$");
const ALFABETO = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
/** codice casuale non indovinabile: crypto.getRandomValues con scarto dei byte ≥ 248 (62·4), così nessun carattere è più probabile di un altro */
export function nuovoCodice(casuali = (u8) => crypto.getRandomValues(u8)) {
  let c = "";
  while (c.length < LUNGHEZZA_CODICE) {
    const b = casuali(new Uint8Array(LUNGHEZZA_CODICE * 2));
    for (let i = 0; i < b.length && c.length < LUNGHEZZA_CODICE; i++) if (b[i] < 248) c += ALFABETO[b[i] % 62];
  }
  return c;
}

const json = (o, status = 200, extra = {}) =>
  new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...extra } });
const nonTrovato = () => new Response("Not Found", { status: 404, headers: { "cache-control": "no-store" } });

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
export async function sha256Hex(testo) { return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(testo))); }
/** sic_4 (25/12/2026): un segreto più corto di 32 byte non vale: il Worker risponde 503 (fail closed), senza scrivere il valore nel log */
export const MIN_SEGRETO_BYTE = 32;
export const segretoValido = (s) => typeof s === "string" && new TextEncoder().encode(s).length >= MIN_SEGRETO_BYTE;
const base64DaByte = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const byteDaBase64 = (b64) => { const s = atob(b64); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };

// ───────────────────────────────────────────────────────────── la build dell'app (parte della chiave della cache)
// `window.__BUILD_ID__` sta nei primi byte della pagina: si legge con una richiesta a intervallo e si ricorda 5 minuti. Sconosciuta = niente cache (si ridisegna).
let buildNota = { id: null, fino: 0 };
export function dimenticaBuild() { buildNota = { id: null, fino: 0 }; }
export async function buildId(fetcher, ora) {
  if (buildNota.id && ora < buildNota.fino) return buildNota.id;
  try {
    const r = await fetcher(PAGINA, { headers: { Range: "bytes=0-16000" }, redirect: "manual" });
    if (r.status !== 200 && r.status !== 206) return null;
    const m = /__BUILD_ID__="([0-9a-f]{7,40})"/.exec((await r.text()).slice(0, 20000));
    if (!m) return null;
    buildNota = { id: m[1], fino: ora + 300000 };
    return m[1];
  } catch { return null; }
}

// ───────────────────────────────────────────────────────────── POST /_render
/** sic_4: chi chiede entra nella chiave della cache, così due account con un disegno identico non condividono mai il codice. Chiave spk_ → impronta della chiave; token → il `sub`
 *  del suo payload (il database lo ha già accettato) o, se manca, l'impronta del token (nessun riuso, mai un errore). Mai la credenziale in chiaro. */
export async function proprietarioCache(cr) {
  if (cr.tipo === "utente") {
    try {
      const p = JSON.parse(new TextDecoder().decode(byteDaBase64(cr.cred.split(".")[1].replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(cr.cred.split(".")[1].length / 4) * 4, "="))));
      if (typeof p.sub === "string" && RE_UUID.test(p.sub)) return "u:" + p.sub.toLowerCase();
    } catch { /* senza sub leggibile: impronta */ }
  }
  return (cr.tipo === "chiave" ? "k:" : "t:") + await sha256Hex(cr.cred);
}
export function tipoCredenziale(auth) {
  const c = /^Bearer (\S+)$/i.exec(auth || "")?.[1] || "";
  if (RE_CHIAVE.test(c)) return { tipo: "chiave", cred: c };
  if (RE_JWT.test(c) && c.length < 4096) return { tipo: "utente", cred: c };
  return null;
}
/** errore del database → stato HTTP: la funzione `mcp` lo traduce in 401/429/messaggio gentile */
const STATO_ERRORE = { chiave_non_valida: 401, sessione_chiusa: 401, non_autenticato: 401, solo_oauth: 401, troppe_richieste: 429, limite_disegni: 429, occupato: 429, limite_servizio: 429, non_trovato: 404, scena_non_trovata: 404, scena_non_valida: 400, scheda_vuota: 422, non_abilitato: 403, bloccato: 403 };

/** sic_4: il tetto vale PRIMA di leggere. Content-Length oltre il tetto → rifiuto subito; senza (o con un valore falso) si legge a pezzi e ci si ferma al tetto. null = troppo grande */
export async function leggiTestoConTetto(request, tetto) {
  const dichiarato = request.headers.get("content-length");
  if (dichiarato !== null && /^[0-9]+$/.test(dichiarato) && Number(dichiarato) > tetto) { try { await request.body?.cancel(); } catch { /* già chiuso */ } return null; }
  if (!request.body) return "";
  const lettore = request.body.getReader(), dec = new TextDecoder();
  let testo = "", byte = 0;
  for (;;) {
    const { done, value } = await lettore.read();
    if (done) break;
    byte += value.length;
    if (byte > tetto) { try { await lettore.cancel(); } catch { /* già chiuso */ } return null; }
    testo += dec.decode(value, { stream: true });
  }
  return testo + dec.decode();
}
async function leggiCorpo(request) {
  const t = await leggiTestoConTetto(request, MAX_CORPO_SCHEDA);
  if (t === null) return "troppo_grande";
  try {
    const o = JSON.parse(t);
    if (!o || typeof o !== "object" || Array.isArray(o)) return null;
    if (t.length > MAX_CORPO && o.documento === undefined) return null;   // un disegno dello stage plot resta una richiesta piccola
    return o;
  } catch { return null; }
}
function opzioniDaCorpo(c) {
  if (!c || typeof c.id !== "string" || !RE_UUID.test(c.id)) return null;
  let scena = null;
  if (c.scena !== undefined && c.scena !== null) {
    if (Number.isInteger(c.scena) && c.scena >= 0 && c.scena <= 19) scena = String(c.scena);
    else if (typeof c.scena === "string" && RE_SCENA_ID.test(c.scena)) scena = c.scena;
    else return null;
  }
  const documento = c.documento === undefined ? "stageplot" : c.documento;
  if (documento !== "stageplot" && !DOCUMENTI_SCHEDA.includes(documento)) return null;
  const formato = c.formato === undefined ? (documento === "stageplot" ? "png" : "pdf") : c.formato;
  if (formato !== "png" && formato !== "pdf") return null;
  if (documento !== "stageplot" && formato !== "pdf") return null;
  const etichette = c.etichette === undefined ? undefined : c.etichette;
  if (etichette !== undefined && !["strumento", "persona", "entrambi"].includes(etichette)) return null;
  if (documento === "stageplot") return { id: c.id.toLowerCase(), scena, formato, etichette, documento };
  // fogli dalla scheda: la scena serve solo alla cartellina A3; le sezioni sono testo, solo i nomi noti, al massimo 20.000 caratteri
  const scheda = {};
  if (c.scheda !== undefined && (!c.scheda || typeof c.scheda !== "object" || Array.isArray(c.scheda))) return null;
  for (const [k, v] of Object.entries(c.scheda || {})) {
    if (!SEZIONI_SCHEDA.includes(k)) continue;
    if (typeof v !== "string" || v.length > 20000) return null;
    scheda[k] = v;
  }
  if (c.con_telefoni !== undefined && typeof c.con_telefoni !== "boolean") return null;
  return { id: c.id.toLowerCase(), scena: documento === "cartellina_a3" ? scena : null, formato: "pdf", etichette: undefined, documento, scheda, con_telefoni: c.con_telefoni === true };
}

async function leggiDati(deps, cr, o) {
  const url = SUPABASE + "/rest/v1/rpc/" + (cr.tipo === "chiave" ? "mcp_dati_render" : "mcp_utente_dati_render");
  const corpo = cr.tipo === "chiave" ? { p_chiave: cr.cred, p_id: o.id, p_scena: o.scena } : { p_id: o.id, p_scena: o.scena };
  const r = await deps.fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", apikey: deps.anon, authorization: "Bearer " + (cr.tipo === "chiave" ? deps.anon : cr.cred) },
    body: JSON.stringify(corpo),
    redirect: "manual",
  });
  if (r.status === 401 || r.status === 403) return { ok: false, errore: "chiave_non_valida" };   // JWT scaduto o rifiutato da PostgREST / dal cancello
  if (!r.ok) throw new Error("rpc");
  return await r.json();
}

/**
 * L2d: conta il disegno NUOVO nelle quote giornaliere (0114): globale, per account, riserva. Si chiama SOLO a cache mancata e PRIMA di aprire Chromium,
 * con la stessa credenziale del client. Se il database non risponde NON si apre il browser (i minuti di browser sono la risorsa da proteggere).
 * La risposta dice anche `riserva` (account in `mcp_abilitati`): la valvola a tempo non ferma la riserva.
 */
async function contaNuovo(deps, cr) {
  const url = SUPABASE + "/rest/v1/rpc/" + (cr.tipo === "chiave" ? "mcp_render_conta" : "mcp_utente_render_conta");
  const r = await deps.fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", apikey: deps.anon, authorization: "Bearer " + (cr.tipo === "chiave" ? deps.anon : cr.cred) },
    body: JSON.stringify(cr.tipo === "chiave" ? { p_chiave: cr.cred } : {}),
    redirect: "manual",
  });
  if (r.status === 401 || r.status === 403) return { ok: false, errore: "chiave_non_valida" };
  if (!r.ok) throw new Error("rpc");
  return await r.json();
}

/** C2: il disegno non è stato fatto per colpa del servizio → il conto preso torna (ricevuta monouso del database). Mai un errore verso il client: la restituzione è un di più. */
async function rendiConto(deps, cr, ricevuta) {
  if (typeof ricevuta !== "string" || !RE_UUID.test(ricevuta)) return;
  try {
    const url = SUPABASE + "/rest/v1/rpc/" + (cr.tipo === "chiave" ? "mcp_render_rendi" : "mcp_utente_render_rendi");
    await deps.fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", apikey: deps.anon, authorization: "Bearer " + (cr.tipo === "chiave" ? deps.anon : cr.cred) },
      body: JSON.stringify(cr.tipo === "chiave" ? { p_chiave: cr.cred, p_ricevuta: ricevuta } : { p_ricevuta: ricevuta }),
      redirect: "manual",
    });
  } catch { deps.log?.("render: conto non restituito"); }
}

/** il documento minimo per `__stageplotRender`: una sola scena, con i campi del documento sopra */
export function costruisciDocumento(d) {
  const id = typeof d.scena_id === "string" && d.scena_id ? d.scena_id : "V1";
  const state = { ...(d.scena || {}), ...(d.documento_campi || {}) };
  return { _doc: 1, active: id, variants: [{ id, name: typeof d.titolo === "string" ? d.titolo : "Stage plot", state }] };
}

// ───────────────────────────────────────────────────────────── il browser
/** codice che gira DENTRO la pagina (stringa: nessuna dipendenza dal bundle del Worker) */
const NELLA_PAGINA = `
async function (doc, venue, opz, latoAnteprima, maxAnteprima) {
  var d = doc;
  if (venue && typeof importaDocumentoDaFileInterno === "function") { try { d = importaDocumentoDaFileInterno({ data: doc, venue_image: venue }); } catch (e) { d = doc; } }
  var pieno = await window.__stageplotRender(d, opz);
  if (!pieno || pieno.ok !== true) return { ok: false, errore: String((pieno && pieno.errore) || "render") };
  var anteprima = null;
  if (opz.documento && opz.documento !== "stageplot") return { ok: true, pieno: pieno, anteprima: null };   // i fogli dalla scheda sono testo: niente miniatura
  try {
    var o2 = Object.assign({}, opz, { formato: "png", lato_max_px: latoAnteprima });
    var p = opz.formato === "png" && pieno.larghezza_px <= latoAnteprima && pieno.altezza_px <= latoAnteprima ? pieno : await window.__stageplotRender(d, o2);
    if (p && p.ok === true) {
      var mime = "image/png", b64 = p.base64;
      if (b64.length * 0.75 > maxAnteprima) {
        var img = new Image();
        await new Promise(function (ok, ko) { img.onload = ok; img.onerror = ko; img.src = "data:image/png;base64," + b64; });
        var c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight;
        var x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0);
        b64 = null;
        var qs = [0.8, 0.65, 0.5, 0.35];
        for (var i = 0; i < qs.length && !b64; i++) {
          var u = c.toDataURL("image/jpeg", qs[i]).split(",")[1];
          if (u.length * 0.75 <= maxAnteprima) b64 = u;
        }
        mime = "image/jpeg";
      }
      if (b64) anteprima = { b64: b64, mime: mime };
    }
  } catch (e) { anteprima = null; }
  return { ok: true, pieno: pieno, anteprima: anteprima };
}`;

/** apre Chromium, disegna, chiude SEMPRE il browser (ogni minuto aperto si paga) */
/** C2 (25/12/2026): due esportazioni insieme (PNG + PDF, o due fogli della scheda) facevano rifiutare da Cloudflare l'avvio del secondo browser; i 3 tentativi a 8 s fissi si
 *  riscontravano e dopo 17-19 s usciva «servizio non disponibile» col conto già preso. Ora: (1) UNA sessione di browser alla volta per isolate (la seconda aspetta la prima);
 *  (2) l'avvio rifiutato per limiti si riprova con attese a scarto casuale dentro un tetto di tempo; (3) oltre il tetto errore CHIARO `occupato` con `riprova_tra_s`, e il conto torna. */
export const BUDGET_AVVIO_MS = 26000;          // la funzione `mcp` aspetta 40 s; il disegno vero ne chiede 5-6
export const RIPROVA_TRA_S = 20;               // quanto aspettare prima di richiedere, detto al client
const ATTESE_AVVIO_MS = [3000, 5000, 8000, 10000];
export class BrowserOccupato extends Error { constructor() { super("occupato"); this.name = "BrowserOccupato"; } }
/** i minuti di browser del giorno sono finiti: non si riprova (non è «occupato») e il tetto vero è del servizio */
export class BrowserLimiteGiornaliero extends Error { constructor() { super("limite_giornaliero"); this.name = "BrowserLimiteGiornaliero"; this.avvioFallito = true; } }
/** i minuti di browser del giorno esauriti (Cloudflare risponde 429 anche per questo): da riconoscere PRIMA del limite di frequenza */
export const erroreDiMinuti = (e) => /time limit|daily|per day|for today|minutes? (limit|quota)/i.test(String((e && e.message) || e));
/** gli errori di avvio che Cloudflare dà per i limiti di frequenza (429, «rate limit», troppi browser insieme): solo questi si riprovano */
export const erroreDiLimite = (e) => /429|rate.?limit|too many|concurrent|capacity/i.test(String((e && e.message) || e));
/** il browser NON è partito per colpa del servizio (occupato, limite dei minuti, avvio fallito): solo allora il conto (e la presa del link vivo) tornano */
export const restituibile = (e) => e instanceof BrowserOccupato || !!(e && e.avvioFallito === true);
export const marcaAvvio = (e) => { if (e && typeof e === "object" && !(e instanceof BrowserOccupato)) e.avvioFallito = true; return e; };
/** un turno «perso» (il chiamante si è scollegato e il `finally` non gira) non blocca l'isolate per sempre: dopo questo tempo si considera libero */
export const TURNO_MAX_MS = 40000;
let codaBrowser = Promise.resolve();
/** una sessione di browser alla volta in questo isolate: restituisce `rilascia()`; se il turno non arriva entro `scadenza` (ms, ora di deps) lancia BrowserOccupato */
export async function prendiTurno(ora, scadenza) {
  const precedente = codaBrowser;
  let rilascia;
  codaBrowser = new Promise((ok) => { rilascia = ok; });
  let timer;
  const attesaMax = Math.min(2147483647, Math.max(0, scadenza - ora()));   // setTimeout non regge Infinity (scatterebbe subito)
  const scaduto = new Promise((ok) => { timer = setTimeout(() => ok(false), attesaMax); });
  const arrivato = await Promise.race([precedente.then(() => true), scaduto]);
  clearTimeout(timer);
  if (!arrivato) { precedente.then(rilascia); throw new BrowserOccupato(); }   // la catena resta ordinata: il nostro turno passa dopo il precedente
  const scade = setTimeout(rilascia, TURNO_MAX_MS);
  return () => { clearTimeout(scade); rilascia(); };
}
export async function lanciaBrowser(env, puppeteer, attendi, ora = Date.now, scadenza = Infinity, casuale = Math.random) {
  for (let tentativo = 0; ; tentativo++) {
    try { return await puppeteer.launch(env.BROWSER); }
    catch (e) {
      if (erroreDiMinuti(e)) throw new BrowserLimiteGiornaliero();   // minuti del giorno finiti: inutile riprovare
      if (!erroreDiLimite(e)) throw e;                         // un guasto vero non si riprova a vuoto
      const base = ATTESE_AVVIO_MS[Math.min(tentativo, ATTESE_AVVIO_MS.length - 1)];
      const attesa = Math.round(base * (0.75 + casuale() * 0.5));   // scarto casuale ±25 %: due richieste insieme non si riscontrano di nuovo
      if (ora() + attesa > scadenza) throw new BrowserOccupato();
      await attendi(attesa);
    }
  }
}
export async function disegnaConBrowser(env, puppeteer, doc, venue, opz, attendi = (ms) => new Promise((ok) => setTimeout(ok, ms)), ora = Date.now, scadenza = Infinity) {
  const rilascia = await prendiTurno(ora, scadenza);
  let browser;
  try { browser = await lanciaBrowser(env, puppeteer, attendi, ora, scadenza); } catch (e) { rilascia(); throw marcaAvvio(e); }
  try {
    const contesto = await browser.createBrowserContext();   // incognito: niente cookie né cache di altri
    const pagina = await contesto.newPage();
    await pagina.setRequestInterception(true);
    pagina.on("request", (rq) => {
      const u = rq.url();
      // rete chiusa: solo stageplot.it (e dati inline). Ogni altra richiesta cade.
      if (u.startsWith("https://stageplot.it/") || u.startsWith("data:") || u.startsWith("blob:") || u === "about:blank") rq.continue(); else rq.abort();
    });
    const lavoro = (async () => {
      await pagina.goto(PAGINA_RENDER, { waitUntil: "load", timeout: TEMPO_BROWSER_MS });
      await pagina.waitForFunction("window.__stageplotRenderPronto===true", { timeout: TEMPO_BROWSER_MS });
      return await pagina.evaluate(`(${NELLA_PAGINA})(${JSON.stringify(doc)}, ${JSON.stringify(venue ?? null)}, ${JSON.stringify(opz)}, ${LATO_ANTEPRIMA_PX}, ${MAX_ANTEPRIMA_BYTE})`);
    })();
    let timer;
    const scaduto = new Promise((_, ko) => { timer = setTimeout(() => ko(new Error("timeout")), TEMPO_BROWSER_MS + 5000); });
    try { return await Promise.race([lavoro, scaduto]); } finally { clearTimeout(timer); lavoro.catch(() => {}); }
  } finally {
    try { await browser.close(); } catch { /* già chiuso */ }
    rilascia();
  }
}

// ───────────────────────────────────────────────────────────── la rotta
/**
 * deps = { fetch, anon, puppeteer: () => Promise<modulo>, ora: () => ms, log?: (riga) => void }
 * env  = { RENDER (KV), BROWSER, RENDER_FIRMA }
 */
export async function gestisciRender(request, env, deps) {
  const t0 = deps.ora();
  const mis = { cache: null, render: null };   // solo tempi e hit|miss: mai dati, mai credenziali
  const r = await gestisciRenderInterno(request, env, deps, mis);
  const dur = Math.max(0, Math.round(deps.ora() - t0));
  const h = new Headers(r.headers);
  h.set("server-timing", "fn;dur=" + dur + (mis.render !== null ? ", render;dur=" + mis.render : "") + (mis.cache ? ", cache;desc=" + mis.cache : ""));
  deps.log?.("render: " + r.status + " fn=" + dur + "ms" + (mis.render !== null ? " browser=" + mis.render + "ms" : "") + (mis.cache ? " cache=" + mis.cache : ""));
  return new Response(r.body, { status: r.status, headers: h });
}

/** VALVOLA A TEMPO (regia, 24/12): oltre ~6 minuti di browser nel giorno UTC (la misura `uso:<giorno>`, UNICA fonte, scritta da `registraUso` per gli export E per il link vivo)
 *  i disegni NUOVI si fermano per chi è FUORI dalla riserva; la riserva continua. I tetti contano i disegni, non il tempo: un disegno può durare fino a 30 s. */
export const VALVOLA_BROWSER_MS = 6 * 60 * 1000;
export async function browserOltreValvola(env, deps) {
  try {
    const u = await env.RENDER.get("uso:" + new Date(deps.ora()).toISOString().slice(0, 10), "json");
    return !!u && Number.isFinite(u.browser_ms) && u.browser_ms >= VALVOLA_BROWSER_MS;
  } catch { return false; }   // la misura è un di più: se non si legge non si ferma il servizio (restano i tetti del database)
}

/** la misura dei consumi (regia): una chiave KV per giorno UTC con le aperture del browser e i millisecondi; una scrittura per disegno NUOVO (già limitate dai tetti del database, al massimo ~80 al giorno); non blocca mai il disegno */
export async function registraUso(env, deps, ms, riuscito) {
  try {
    const k = "uso:" + new Date(deps.ora()).toISOString().slice(0, 10);
    const v = (await env.RENDER.get(k, "json")) || { aperture: 0, browser_ms: 0, falliti: 0 };
    v.aperture = (Number.isInteger(v.aperture) ? v.aperture : 0) + 1;
    v.browser_ms = (Number.isFinite(v.browser_ms) ? v.browser_ms : 0) + Math.max(0, Math.round(ms));
    if (!riuscito) v.falliti = (Number.isInteger(v.falliti) ? v.falliti : 0) + 1;
    await env.RENDER.put(k, JSON.stringify(v), { expirationTtl: 14 * 86400 });
  } catch { /* la misura è un di più */ }
}

async function gestisciRenderInterno(request, env, deps, mis) {
  const inizio = deps.ora();
  if (request.method !== "POST") return new Response("Method Not Allowed", { status: 405, headers: { Allow: "POST" } });
  const cr = tipoCredenziale(request.headers.get("authorization"));
  if (!cr) return json({ ok: false, errore: "chiave_non_valida" }, 401);
  const corpo = await leggiCorpo(request);
  if (corpo === "troppo_grande") return json({ ok: false, errore: "troppo_grande" }, 413);
  const o = opzioniDaCorpo(corpo);
  if (!o) return json({ ok: false, errore: "richiesta_non_valida" }, 400);
  if (!segretoValido(env.RENDER_FIRMA) || !env.RENDER || !deps.anon) { deps.log?.("render: configurazione incompleta o segreto troppo corto"); return json({ ok: false, errore: "render_fallito" }, 503); }

  let dati;
  try { dati = await leggiDati(deps, cr, o); } catch { deps.log?.("render: database non raggiungibile"); return json({ ok: false, errore: "render_fallito" }, 503); }
  if (!dati || dati.ok !== true) {
    const e = typeof dati?.errore === "string" && STATO_ERRORE[dati.errore] ? dati.errore : "render_fallito";
    return json({ ok: false, errore: e }, STATO_ERRORE[e] ?? 503, e === "troppe_richieste" ? { "retry-after": "60" } : {});
  }

  const doc = costruisciDocumento(dati);
  const venue = typeof dati.venue_image === "string" || (dati.venue_image && typeof dati.venue_image === "object") ? dati.venue_image : null;
  const opz = o.documento === "stageplot"
    ? { documento: "stageplot", scena: 0, formato: o.formato, ...(o.etichette ? { etichette: o.etichette } : {}) }
    : { documento: o.documento, scena: 0, formato: "pdf", scheda: o.scheda, ...(o.con_telefoni ? { con_telefoni: true } : {}) };
  const build = await buildId(deps.fetch, deps.ora());
  // chiave della cache: tutto ciò che cambia il disegno. Senza build nota non si usa la cache (un disegno vecchio sarebbe peggio di uno lento).
  const h = await sha256Hex(JSON.stringify([await proprietarioCache(cr), doc, venue, opz, build]));
  const scadenza = Math.floor(deps.ora() / 1000) + VALIDITA_LINK_S;
  const rispondi = async (m) => {
    // link corto. Le scritture in KV sono 1.000 al giorno in tutto sul Free: se per questo disegno c'è già un codice con più di 30 minuti davanti si RIUSA (nessuna scrittura),
    // altrimenti se ne crea uno (`c:` = codice → hash, `k:` = hash → codice e scadenza). Vive quanto il link (KV: minimo 60 s, un minuto di margine, la scadenza vera sta nel valore).
    let codice = null, scad = scadenza;
    try {
      const k = await env.RENDER.get("k:" + h, "json");
      if (k && typeof k.c === "string" && RE_CODICE.test(k.c) && Number.isInteger(k.e) && k.e - Math.floor(deps.ora() / 1000) > MARGINE_RIUSO_CODICE_S) { codice = k.c; scad = k.e; }
    } catch { codice = null; }
    if (!codice) {
      codice = nuovoCodice(deps.casuali);
      try { await env.RENDER.put("c:" + codice, JSON.stringify({ h, e: scadenza }), { expirationTtl: VALIDITA_LINK_S + 60 }); }
      catch { deps.log?.("render: KV non scrive il codice"); return json({ ok: false, errore: "render_fallito" }, 503); }
      try { await env.RENDER.put("k:" + h, JSON.stringify({ c: codice, e: scadenza }), { expirationTtl: VALIDITA_LINK_S + 60 }); } catch { /* il codice vale lo stesso, solo non si riusa */ }
    }
    return json({
      ok: true, link: LINK_BASE + codice, scade_il: new Date(scad * 1000).toISOString(), nome_file: m.nome_file, formato: m.formato,
      larghezza_px: m.larghezza_px, altezza_px: m.altezza_px, generato_il: m.generato_il, anteprima_b64: m.anteprima_b64 ?? null, anteprima_mime: m.anteprima_mime ?? null, avvisi: m.avvisi ?? [],
    });
  };

  if (build) {
    const m = await env.RENDER.get("m:" + h, "json");
    if (m && await env.RENDER.get("f:" + h, "stream").then((s) => { if (s) s.cancel?.(); return !!s; })) { mis.cache = "hit"; return await rispondi(m); }
  }
  mis.cache = "miss";

  // L2d: cache mancata = il browser sta per aprirsi: si conta il disegno NUOVO nelle quote (globale, per account, riserva) PRIMA di aprirlo
  let conto;
  try { conto = await contaNuovo(deps, cr); } catch { deps.log?.("render: database non raggiungibile (quote)"); return json({ ok: false, errore: "render_fallito" }, 503); }
  if (!conto || conto.ok !== true) {
    const e = typeof conto?.errore === "string" && STATO_ERRORE[conto.errore] ? conto.errore : "render_fallito";
    return json({ ok: false, errore: e }, STATO_ERRORE[e] ?? 503);
  }
  // valvola a tempo: fuori dalla riserva, oltre ~6 minuti di browser al giorno non si apre più Chromium (la riserva continua)
  if (conto.riserva !== true && await browserOltreValvola(env, deps)) {
    await rendiConto(deps, cr, conto.ricevuta);   // il browser non parte: il disegno preso dalla quota del giorno torna
    return json({ ok: false, errore: "limite_servizio" }, STATO_ERRORE.limite_servizio);
  }

  let esito;
  const tB = deps.ora();
  try {
    const puppeteer = await deps.puppeteer();
    esito = await disegnaConBrowser(env, puppeteer, doc, venue, opz, deps.attendi, deps.ora, inizio + BUDGET_AVVIO_MS);
  } catch (e) {
    mis.render = Math.max(0, Math.round(deps.ora() - tB));
    if (restituibile(e)) await rendiConto(deps, cr, conto.ricevuta);   // SOLO se il browser non è partito: dopo un timeout o un documento rifiutato il minuto è speso
    if (e instanceof BrowserLimiteGiornaliero) {
      deps.log?.("render: minuti di browser del giorno finiti");
      return json({ ok: false, errore: "limite_servizio" }, STATO_ERRORE.limite_servizio);
    }
    if (e instanceof BrowserOccupato) {
      deps.log?.("render: browser occupato, riprova tra " + RIPROVA_TRA_S + " s");
      return json({ ok: false, errore: "occupato", riprova_tra_s: RIPROVA_TRA_S }, STATO_ERRORE.occupato, { "retry-after": String(RIPROVA_TRA_S) });
    }
    await registraUso(env, deps, mis.render, false);
    deps.log?.("render: browser: " + (e instanceof Error ? e.name + " " + (e.message === "timeout" ? "timeout" : "") : "?"));
    return json({ ok: false, errore: "render_fallito" }, 503);
  }
  mis.render = Math.max(0, Math.round(deps.ora() - tB));
  await registraUso(env, deps, mis.render, !!(esito && esito.ok === true));
  if (esito && esito.ok === false && /^scheda_vuota/.test(String(esito.errore))) return json({ ok: false, errore: "scheda_vuota" }, STATO_ERRORE.scheda_vuota);   // sezione senza dati: non è un guasto
  if (!esito || esito.ok !== true || !esito.pieno || typeof esito.pieno.base64 !== "string") { deps.log?.("render: l'app ha rifiutato il documento"); return json({ ok: false, errore: "render_fallito" }, 502); }
  const p = esito.pieno;
  const byte = byteDaBase64(p.base64);
  if (byte.length > MAX_FILE_BYTE) return json({ ok: false, errore: "troppo_grande" }, 413);
  const formato = p.formato === "pdf" ? "pdf" : "png";
  const meta = {
    nome_file: typeof p.nome_file === "string" ? p.nome_file.slice(0, 160) : "stage-plot." + formato, formato,
    larghezza_px: p.larghezza_px, altezza_px: p.altezza_px, mime: formato === "pdf" ? "application/pdf" : "image/png",
    avvisi: Array.isArray(p.avvisi) ? p.avvisi.filter((a) => typeof a === "string").slice(0, 5) : [],
    anteprima_b64: esito.anteprima?.b64 ?? null, anteprima_mime: esito.anteprima?.mime ?? null, generato_il: new Date(deps.ora()).toISOString(),
  };
  try {
    await env.RENDER.put("f:" + h, byte, { expirationTtl: TTL_KV_S });
    await env.RENDER.put("m:" + h, JSON.stringify(meta), { expirationTtl: TTL_KV_S });
  } catch { deps.log?.("render: KV non scrive"); return json({ ok: false, errore: "render_fallito" }, 503); }
  return await rispondi(meta);
}

// ───────────────────────────────────────────────────────────── GET /f/<codice> (solo corto: il ramo lungo firmato è tolto, sic_4)
/** nome del file per l'intestazione: niente controlli, CR/LF, barre, virgolette; versione ASCII per i client vecchi + filename* UTF-8 */
export function nomeSicuro(nome, formato) {
  let n = String(nome ?? "").normalize("NFC").replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200e\u200f\u202a-\u202e\u2066-\u2069/\\:;*?"<>|]/g, " ").replace(/\.{2,}/g, ".").replace(/\s+/g, " ").trim();
  n = n.replace(/^\.+/, "").slice(0, 120).trim();
  const est = formato === "pdf" ? ".pdf" : ".png";
  if (!n) n = "stage-plot";
  if (!n.toLowerCase().endsWith(est)) n = n.replace(/\.(png|pdf)$/i, "") + est;
  return n;
}
export function contentDisposition(nome) {
  const ascii = nome.replace(/[\u2012-\u2015]/g, "-").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\x20-\x7e]/g, "_").replace(/%/g, "_");
  const utf8 = encodeURIComponent(nome).replace(/['()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
  return `inline; filename="${ascii}"; filename*=UTF-8''${utf8}`;
}
const RE_ANTEPRIMA_BOT = /(whatsapp|facebookexternalhit|facebot|telegrambot|twitterbot|slackbot|linkedinbot|discordbot|skypeuripreview|signal|imessage|applebot)/i;
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const BASE_INTESTAZIONI = { "cache-control": "private, no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" };

export async function gestisciFile(request, env, deps) {
  // HEAD = le stesse intestazioni senza corpo, come il link vivo: chi controlla il link prima di aprirlo non lo crede scaduto
  const testa = request.method === "HEAD";
  if (request.method !== "GET" && !testa) return nonTrovato();
  const url = new URL(request.url);
  const resto = url.pathname.slice("/f/".length);
  if (!segretoValido(env.RENDER_FIRMA) || !env.RENDER) return nonTrovato();
  const ora = deps.ora();

  // sic_4: il ramo «link lungo firmato» (hash + scadenza + HMAC) è TOLTO: la funzione `mcp` accetta solo link del Worker e il Worker dà solo codici brevi (revocabili con la scadenza sul valore).
  const corto = /^([0-9A-Za-z]+)(\/p)?$/.exec(resto);
  if (!corto || !RE_CODICE.test(corto[1])) return nonTrovato();
  // link corto: nessuna firma, il codice è il segreto (71 bit). La scadenza si controlla sul valore, non solo sul TTL di KV.
  const c = await env.RENDER.get("c:" + corto[1], "json");
  if (!c || typeof c.h !== "string" || !RE_HASH.test(c.h) || !Number.isInteger(c.e) || c.e * 1000 < ora) return nonTrovato();
  const hash = c.h, anteprima = !!corto[2];

  const m = await env.RENDER.get("m:" + hash, "json");
  if (!m) return nonTrovato();
  const formato = m.mime === "application/pdf" ? "pdf" : "png";
  const nome = nomeSicuro(m.nome_file, formato);

  // miniatura per le chat: stessa scadenza e stessa riservatezza del file, solo se c'è un'anteprima
  if (anteprima) {
    if (typeof m.anteprima_b64 !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(m.anteprima_b64)) return nonTrovato();
    return new Response(testa ? null : byteDaBase64(m.anteprima_b64), { status: 200, headers: { "content-type": m.anteprima_mime === "image/jpeg" ? "image/jpeg" : "image/png", ...BASE_INTESTAZIONI } });
  }
  // chi costruisce le anteprime delle chat (WhatsApp, Telegram…) riceve una paginetta con titolo e miniatura; una persona riceve l'immagine
  if (corto && RE_ANTEPRIMA_BOT.test(request.headers.get("user-agent") || "")) {
    const titolo = esc(nome.replace(/\.(png|pdf)$/i, ""));
    const img = typeof m.anteprima_b64 === "string" ? `<meta property="og:image" content="${LINK_BASE}${corto[1]}/p"><meta name="twitter:card" content="summary_large_image">` : "";
    const html = `<!doctype html><html lang="it"><head><meta charset="utf-8"><title>${titolo}</title><meta name="robots" content="noindex,nofollow"><meta property="og:type" content="website"><meta property="og:title" content="${titolo}"><meta property="og:site_name" content="stageplot.it">${img}</head><body>${titolo}</body></html>`;
    return new Response(testa ? null : html, { status: 200, headers: { "content-type": "text/html; charset=utf-8", ...BASE_INTESTAZIONI } });
  }
  const f = await env.RENDER.get("f:" + hash, testa ? "stream" : "arrayBuffer");   // HEAD: il file (fino a 5 MB) non si porta in memoria
  if (!f) return nonTrovato();
  if (testa) await f.cancel();
  return new Response(testa ? null : f, { status: 200, headers: { "content-type": formato === "pdf" ? "application/pdf" : "image/png", "content-disposition": contentDisposition(nome), ...BASE_INTESTAZIONI } });
}
