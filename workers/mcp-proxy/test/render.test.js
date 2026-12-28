import { describe, it, expect, beforeEach, vi } from "vitest";
import worker from "../src/index.js";
import { readFileSync } from "node:fs";
import { prendiTurno, TURNO_MAX_MS, buildId, contentDisposition, nomeSicuro, nuovoCodice, LUNGHEZZA_CODICE, costruisciDocumento, SEZIONI_SCHEDA, dimenticaBuild, disegnaConBrowser, gestisciFile, leggiTestoConTetto, proprietarioCache, segretoValido, gestisciRender, LINK_BASE, MAX_FILE_BYTE, sha256Hex } from "../src/render.js";

// L2b: /_render e /f/. Tutto finto (KV, browser, rete): nessuna rete, nessun dato vero, utenti e progetti inventati.
const KEY = "spk_" + "ab12".repeat(16);
const JWT = "aaa.bbb.ccc";
const ID = "5d0c0000-0000-4000-8000-000000000000";
const RICEVUTA = "7e000000-0000-4000-8000-0000000000aa";
const SEGRETO = "segreto-di-prova-non-vero-0123456789";
const PNG = btoa("PNGFINTO");
const SCENA = { ok: true, titolo: "Prova", scena_indice: 0, scena_id: "V1", scena: { items: [{ id: "i1", type: "vlnpost" }], stage: { w: 1000, d: 800 } }, documento_campi: { titolo: "Prova", evDate: "2026-12-24" }, venue_image: null };

class KvFinto {
  constructor() { this.m = new Map(); this.put_calls = []; }
  async get(k, tipo) {
    const v = this.m.get(k); if (v === undefined) return null;
    if (tipo === "json") return JSON.parse(v);
    if (tipo === "stream") { this.flussi = (this.flussi || 0) + 1; return new Response(v).body; }
    if (tipo === "arrayBuffer") return v instanceof Uint8Array ? v.buffer.slice(0) : new TextEncoder().encode(v).buffer;
    if (tipo === "stream") return { cancel() {} };
    return typeof v === "string" ? v : new TextDecoder().decode(v);
  }
  // L2d: la misura dei consumi («uso:…») ha i suoi test in quote.test.js; qui non entra nei conti dei file scritti
  async put(k, v, o) { if (!k.startsWith("uso:")) this.put_calls.push({ k, o }); this.m.set(k, v); }
}
let rete, log, kv, lanciati, esitoBrowser, ora, valutato, avviiFalliti, attese;
const puppeteerFinto = () => ({
  launch: async () => { lanciati.push(1); if (avviiFalliti > 0) { avviiFalliti--; throw new Error("Unable to create new browser: code: 429: Rate limit exceeded"); } return {
    createBrowserContext: async () => ({ newPage: async () => ({
      setRequestInterception: async () => {}, on: () => {}, goto: async () => {}, waitForFunction: async () => {},
      evaluate: async (src) => { valutato = src; if (esitoBrowser instanceof Error) throw esitoBrowser; return esitoBrowser; },
    }) }),
    close: async () => { lanciati.push("chiuso"); },
  }; },
});
const deps = () => ({
  fetch: async (u, init) => { rete.push({ u: String(u), init }); return rispostaRete(String(u), init); },
  anon: "chiave-pubblica-finta", puppeteer: async () => puppeteerFinto(), ora: () => ora, log: (r) => log.push(r), attendi: async (ms) => { attese.push(ms); ora += ms; },
});
let rispostaRete;
const RPC_OK = () => new Response(JSON.stringify(SCENA), { status: 200 });
const BUILD_OK = () => new Response('<script>window.__BUILD_ID__="205ed43";</script>', { status: 206 });
beforeEach(() => {
  rete = []; log = []; kv = new KvFinto(); lanciati = []; avviiFalliti = 0; attese = []; ora = 1_800_000_000_000; dimenticaBuild();
  esitoBrowser = { ok: true, pieno: { ok: true, formato: "png", base64: PNG, nome_file: "Prova - stage plot.png", larghezza_px: 3272, altezza_px: 4000, avvisi: [] }, anteprima: { b64: PNG, mime: "image/png" } };
  rispostaRete = (u) => u.includes("/rest/v1/rpc/") ? RPC_OK() : BUILD_OK();
});
const env = () => ({ RENDER: kv, BROWSER: {}, RENDER_FIRMA: SEGRETO });
const chiedi = (corpo, auth = "Bearer " + KEY, metodo = "POST") => new Request("https://mcp.stageplot.it/_render", { method: metodo, headers: auth ? { authorization: auth, "content-type": "application/json" } : {}, body: metodo === "POST" ? JSON.stringify(corpo) : undefined });
const rpc = () => rete.filter((r) => r.u.includes("/rest/v1/rpc/"));

describe("/_render: ingresso", () => {
  it("senza credenziale o con forma sbagliata: 401, il database non è toccato", async () => {
    for (const a of [null, "Bearer", "Bearer corta", "Basic abc", "Bearer spk_" + "x".repeat(64)]) {
      const r = await gestisciRender(chiedi({ id: ID }, a), env(), deps());
      expect(r.status).toBe(401);
    }
    expect(rete.length).toBe(0);
  });
  it("GET: 405", async () => { expect((await gestisciRender(chiedi({}, "Bearer " + KEY, "GET"), env(), deps())).status).toBe(405); });
  it("richiesta sbagliata (id, scena, formato, etichette, JSON, corpo enorme): 400, database non toccato", async () => {
    for (const c of [{}, { id: "x" }, { id: ID, scena: 20 }, { id: ID, scena: "../x" }, { id: ID, formato: "svg" }, { id: ID, etichette: "tutte" }, { id: ID, junk: "x".repeat(5000) }]) {
      expect((await gestisciRender(chiedi(c), env(), deps())).status).toBe(400);
    }
    expect((await gestisciRender(new Request("https://x/_render", { method: "POST", headers: { authorization: "Bearer " + KEY }, body: "non json" }), env(), deps())).status).toBe(400);
    expect(rete.length).toBe(0);
  });
  it("configurazione incompleta (senza RENDER_FIRMA): 503, mai un link non firmato", async () => {
    const r = await gestisciRender(chiedi({ id: ID }), { RENDER: kv, BROWSER: {} }, deps());
    expect(r.status).toBe(503);
  });
});

describe("/_render: la RPC giusta con la credenziale giusta", () => {
  it("chiave spk_: mcp_dati_render con p_chiave, Authorization = chiave pubblica del sito", async () => {
    await gestisciRender(chiedi({ id: ID, scena: 3 }), env(), deps());
    const c = rpc()[0];
    expect(c.u).toBe("https://vsodplqkuvnsdiikvmjb.supabase.co/rest/v1/rpc/mcp_dati_render");
    expect(JSON.parse(c.init.body)).toEqual({ p_chiave: KEY, p_id: ID, p_scena: "3" });
    expect(c.init.headers.apikey).toBe("chiave-pubblica-finta");
    expect(c.init.headers.authorization).toBe("Bearer chiave-pubblica-finta");
  });
  it("token utente: mcp_utente_dati_render, Authorization = il token, nessuna chiave nel corpo", async () => {
    await gestisciRender(chiedi({ id: ID }, "Bearer " + JWT), env(), deps());
    const c = rpc()[0];
    expect(c.u.endsWith("/rpc/mcp_utente_dati_render")).toBe(true);
    expect(JSON.parse(c.init.body)).toEqual({ p_id: ID, p_scena: null });
    expect(c.init.headers.authorization).toBe("Bearer " + JWT);
  });
  it("errori del database → stato giusto (429 con Retry-After, 401, 404), browser mai aperto", async () => {
    for (const [errore, stato] of [["troppe_richieste", 429], ["non_trovato", 404], ["chiave_non_valida", 401], ["sessione_chiusa", 401], ["scena_non_trovata", 404], ["bloccato", 403]]) {
      rispostaRete = () => new Response(JSON.stringify({ ok: false, errore }), { status: 200 });
      const r = await gestisciRender(chiedi({ id: ID }), env(), deps());
      expect(r.status).toBe(stato);
      expect((await r.json()).errore).toBe(errore);
      if (stato === 429) expect(r.headers.get("retry-after")).toBe("60");
    }
    expect(lanciati.length).toBe(0);
  });
  it("PostgREST 401 (token scaduto) → 401; 500 → 503 render_fallito; errore sconosciuto non passa", async () => {
    rispostaRete = () => new Response("{}", { status: 401 });
    expect((await gestisciRender(chiedi({ id: ID }, "Bearer " + JWT), env(), deps())).status).toBe(401);
    rispostaRete = () => new Response("boom", { status: 500 });
    const r = await gestisciRender(chiedi({ id: ID }), env(), deps());
    expect(r.status).toBe(503);
    rispostaRete = () => new Response(JSON.stringify({ ok: false, errore: "<script>" }), { status: 200 });
    const r2 = await gestisciRender(chiedi({ id: ID }), env(), deps());
    expect((await r2.json()).errore).toBe("render_fallito");
  });
  it("nessuna credenziale in nessun log, in nessuna risposta d'errore", async () => {
    rispostaRete = () => new Response("boom " + KEY, { status: 500 });
    const r = await gestisciRender(chiedi({ id: ID }), env(), deps());
    expect(JSON.stringify(log) + (await r.text())).not.toContain(KEY);
    esitoBrowser = new Error("errore con " + JWT);
    rispostaRete = (u) => u.includes("/rpc/") ? RPC_OK() : BUILD_OK();
    await gestisciRender(chiedi({ id: ID }, "Bearer " + JWT), env(), deps());
    expect(JSON.stringify(log)).not.toContain(JWT);
    expect(JSON.stringify(log)).not.toContain("aaa.bbb");
  });
});

describe("/_render: browser, cache, KV", () => {
  it("cache vuota: browser aperto UNA volta e chiuso; file e metadati in KV con TTL 24 h; risposta con link firmato 60 min", async () => {
    const r = await gestisciRender(chiedi({ id: ID }), env(), deps());
    expect(r.status).toBe(200);
    const j = await r.json();
    expect(lanciati).toEqual([1, "chiuso"]);
    expect(kv.put_calls.map((c) => [c.k.slice(0, 2), c.o.expirationTtl])).toEqual([["f:", 86400], ["m:", 86400], ["c:", 3660], ["k:", 3660]]);
    expect(j.link).toMatch(/^https:\/\/mcp\.stageplot\.it\/f\/[0-9A-Za-z]{12}$/);
    expect(new URL(j.link).search).toBe("");
    expect(JSON.parse(kv.m.get("c:" + j.link.slice(LINK_BASE.length))).e).toBe(1_800_000_000 + 3600);
    expect(j.scade_il).toBe(new Date((1_800_000_000 + 3600) * 1000).toISOString());
    expect(j).toMatchObject({ ok: true, nome_file: "Prova - stage plot.png", formato: "png", larghezza_px: 3272, altezza_px: 4000, anteprima_b64: PNG, anteprima_mime: "image/png" });
  });
  it("cache colpita: il browser NON viene chiamato e il link nuovo scarica lo stesso file", async () => {
    await gestisciRender(chiedi({ id: ID }), env(), deps());
    lanciati.length = 0;
    ora += 120_000;
    const r2 = await (await gestisciRender(chiedi({ id: ID }), env(), deps())).json();
    expect(lanciati.length).toBe(0);
    expect(r2.anteprima_b64).toBe(PNG);
    const g = await worker.fetch(new Request(r2.link), env());
    expect(g.status).toBe(200);
  });
  it("la cache cambia con scena, formato, etichette o build dell'app", async () => {
    await gestisciRender(chiedi({ id: ID }), env(), deps());
    for (const c of [{ id: ID, formato: "pdf" }, { id: ID, etichette: "persona" }]) { lanciati.length = 0; await gestisciRender(chiedi(c), env(), deps()); expect(lanciati.length).toBe(2); }
    rispostaRete = (u) => u.includes("/rpc/") ? RPC_OK() : new Response('window.__BUILD_ID__="bbbbbbb"', { status: 206 });
    dimenticaBuild(); lanciati.length = 0;
    await gestisciRender(chiedi({ id: ID }), env(), deps());
    expect(lanciati.length).toBe(2);
    rispostaRete = (u) => u.includes("/rpc/") ? new Response(JSON.stringify({ ...SCENA, scena: { ...SCENA.scena, items: [] } })) : BUILD_OK();
    dimenticaBuild(); lanciati.length = 0;
    await gestisciRender(chiedi({ id: ID }), env(), deps());
    expect(lanciati.length).toBe(2);
  });
  it("build dell'app sconosciuta (rete giù): niente cache, si ridisegna sempre", async () => {
    rispostaRete = (u) => u.includes("/rpc/") ? RPC_OK() : new Response("no", { status: 500 });
    await gestisciRender(chiedi({ id: ID }), env(), deps());
    lanciati.length = 0; dimenticaBuild();
    await gestisciRender(chiedi({ id: ID }), env(), deps());
    expect(lanciati).toEqual([1, "chiuso"]);
  });
  it("browser in errore o app che rifiuta: 503/502 render_fallito, browser chiuso, niente in KV", async () => {
    esitoBrowser = new Error("timeout");
    let r = await gestisciRender(chiedi({ id: ID }), env(), deps());
    expect([r.status, (await r.json()).errore]).toEqual([503, "render_fallito"]);
    expect(lanciati).toEqual([1, "chiuso"]);
    esitoBrowser = { ok: false, errore: "documento non valido" };
    r = await gestisciRender(chiedi({ id: ID }), env(), deps());
    expect(r.status).toBe(502);
    expect(kv.put_calls.length).toBe(0);
  });
  it("C2: avvio rifiutato per limiti → si riprova con attese a scarto (2 rifiuti e poi riesce: 200); mai un guasto vero a vuoto", async () => {
    avviiFalliti = 2;
    const r = await gestisciRender(chiedi({ id: ID }), env(), deps());
    expect(r.status).toBe(200);
    expect(attese.length).toBe(2);
    expect(attese[0]).toBeGreaterThanOrEqual(2250); expect(attese[0]).toBeLessThanOrEqual(3750);
    expect(attese[1]).toBeGreaterThanOrEqual(3750); expect(attese[1]).toBeLessThanOrEqual(6250);
    expect(lanciati).toEqual([1, 1, 1, "chiuso"]);
  });
  it("C2: sempre rifiutato → entro il tetto di tempo errore CHIARO `occupato` con riprova_tra_s (mai «servizio non disponibile»), 429 con Retry-After, il conto torna", async () => {
    avviiFalliti = 99;
    rispostaRete = (u) => u.includes("mcp_render_conta") ? new Response(JSON.stringify({ ok: true, riserva: false, ricevuta: RICEVUTA }), { status: 200 }) : u.includes("/rest/v1/rpc/") ? (u.includes("rendi") ? new Response("{}", { status: 200 }) : RPC_OK()) : BUILD_OK();
    const r = await gestisciRender(chiedi({ id: ID }), env(), deps());
    const c = await r.json();
    expect([r.status, c.errore, c.riprova_tra_s, r.headers.get("retry-after")]).toEqual([429, "occupato", 20, "20"]);
    expect(lanciati.length).toBeGreaterThanOrEqual(4); expect(lanciati.length).toBeLessThanOrEqual(5);
    expect(attese.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(26000);
    const rendi = rete.filter((x) => x.u.includes("mcp_render_rendi"));
    expect(rendi.length).toBe(1);
    expect(JSON.parse(rendi[0].init.body)).toEqual({ p_chiave: KEY, p_ricevuta: RICEVUTA });
  });
  it("C2: errore di avvio che NON è un limite (guasto vero) → niente tentativi a vuoto: 503 subito, conto restituito", async () => {
    rispostaRete = (u) => u.includes("mcp_render_conta") ? new Response(JSON.stringify({ ok: true, riserva: false, ricevuta: RICEVUTA }), { status: 200 }) : u.includes("/rest/v1/rpc/") ? (u.includes("rendi") ? new Response("{}", { status: 200 }) : RPC_OK()) : BUILD_OK();
    const d = deps(); d.puppeteer = async () => ({ launch: async () => { lanciati.push(1); throw new Error("Chromium crashed"); } });
    const r = await gestisciRender(chiedi({ id: ID }), env(), d);
    expect([r.status, (await r.json()).errore]).toEqual([503, "render_fallito"]);
    expect(lanciati).toEqual([1]);
    expect(attese).toEqual([]);
    expect(rete.filter((x) => x.u.includes("mcp_render_rendi")).length).toBe(1);
  });
  it("C2: la quota giornaliera dei disegni è `limite_disegni` (429 del Worker, nessun Retry-After: non è il limite al minuto); il browser non si apre", async () => {
    rispostaRete = (u) => u.includes("mcp_render_conta") ? new Response(JSON.stringify({ ok: false, errore: "limite_disegni" }), { status: 200 }) : u.includes("/rest/v1/rpc/") ? RPC_OK() : BUILD_OK();
    const r = await gestisciRender(chiedi({ id: ID }), env(), deps());
    expect([r.status, (await r.json()).errore, r.headers.get("retry-after")]).toEqual([429, "limite_disegni", null]);
    expect(lanciati).toEqual([]);
  });
  it("C2: due e tre esportazioni INSIEME → una sessione di browser alla volta, tutte riescono (nessun avvio sovrapposto)", async () => {
    let attivi = 0, massimo = 0;
    const d = deps();
    d.puppeteer = async () => ({ launch: async () => {
      attivi++; massimo = Math.max(massimo, attivi);
      await new Promise((ok) => setTimeout(ok, 25));
      return { createBrowserContext: async () => ({ newPage: async () => ({ setRequestInterception: async () => {}, on: () => {}, goto: async () => {}, waitForFunction: async () => {}, evaluate: async () => esitoBrowser }) }),
        close: async () => { attivi--; } };
    } });
    const corpi = [{ id: ID, formato: "png" }, { id: ID, formato: "pdf" }, { id: ID, etichette: "persona" }];
    for (const n of [2, 3]) {
      const rr = await Promise.all(corpi.slice(0, n).map((c) => gestisciRender(chiedi({ ...c, scena: n }), env(), d)));
      expect(rr.map((r) => r.status)).toEqual(new Array(n).fill(200));
    }
    expect(massimo).toBe(1);
  });
  const CONTA_CON_RICEVUTA = () => { rispostaRete = (u) => /render_conta/.test(u) ? new Response(JSON.stringify({ ok: true, riserva: false, ricevuta: RICEVUTA }), { status: 200 }) : u.includes("/rest/v1/rpc/") ? (u.includes("rendi") ? new Response("{}", { status: 200 }) : RPC_OK()) : BUILD_OK(); };
  const rendi = () => rete.filter((x) => x.u.includes("mcp_render_rendi") || x.u.includes("mcp_utente_render_rendi"));
  it("C2: il conto NON torna se il browser è partito: timeout/crash della pagina e documento rifiutato (502) hanno speso il minuto", async () => {
    CONTA_CON_RICEVUTA();
    esitoBrowser = new Error("timeout");
    let r = await gestisciRender(chiedi({ id: ID }), env(), deps());
    expect(r.status).toBe(503);
    esitoBrowser = { ok: false, errore: "documento non valido" };
    r = await gestisciRender(chiedi({ id: ID, etichette: "persona" }), env(), deps());
    expect(r.status).toBe(502);
    expect(rendi().length).toBe(0);
  });
  it("C2: minuti di browser del giorno finiti (Cloudflare 429 «time limit … today») → `limite_servizio`, UN solo avvio, nessun «occupato», nessuna riga di consumi, il conto torna", async () => {
    CONTA_CON_RICEVUTA();
    const d = deps(); d.puppeteer = async () => ({ launch: async () => { lanciati.push(1); throw new Error("Unable to create new browser: code: 429: Browser time limit exceeded for today"); } });
    const r = await gestisciRender(chiedi({ id: ID }), env(), d);
    expect([r.status, (await r.json()).errore]).toEqual([429, "limite_servizio"]);
    expect(lanciati).toEqual([1]); expect(attese).toEqual([]);
    expect([...kv.m.keys()].some((k) => k.startsWith("uso:"))).toBe(false);
    expect(rendi().length).toBe(1);
  });
  it("C2: con il token OAuth il conto si restituisce con la RPC del TOKEN (mai quella della chiave), col JWT nell'Authorization e senza p_chiave", async () => {
    CONTA_CON_RICEVUTA();
    avviiFalliti = 99;
    const r = await gestisciRender(chiedi({ id: ID }, "Bearer " + JWT), env(), deps());
    expect((await r.json()).errore).toBe("occupato");
    const x = rendi();
    expect(x.length).toBe(1);
    expect(x[0].u.endsWith("/mcp_utente_render_rendi")).toBe(true);
    expect(JSON.parse(x[0].init.body)).toEqual({ p_ricevuta: RICEVUTA });
    expect(x[0].init.headers.authorization).toBe("Bearer " + JWT);
  });
  it("C2: un turno «perso» (chi lo teneva si è scollegato e il finally non gira) si libera da solo dopo TURNO_MAX_MS: l'isolate non resta occupato per sempre", async () => {
    vi.useFakeTimers();
    try {
      const ora = () => Date.now();
      await prendiTurno(ora, Infinity);                 // turno preso e mai rilasciato
      let ottenuto = false;
      const secondo = prendiTurno(ora, Infinity).then((rilascia) => { ottenuto = true; return rilascia; });
      await vi.advanceTimersByTimeAsync(TURNO_MAX_MS - 1000);
      expect(ottenuto).toBe(false);
      await vi.advanceTimersByTimeAsync(2000);
      (await secondo)();                                // il secondo turno si rilascia: gli altri test non restano in fila
      expect(ottenuto).toBe(true);
    } finally { vi.useRealTimers(); }
  });
  it("file oltre 24 MiB: rifiutato con troppo_grande, niente in KV (il limite KV è 25 MiB)", async () => {
    esitoBrowser = { ok: true, pieno: { ok: true, formato: "pdf", base64: "A".repeat(Math.ceil((MAX_FILE_BYTE + 10) / 3) * 4), nome_file: "x.pdf" }, anteprima: null };
    const r = await gestisciRender(chiedi({ id: ID, formato: "pdf" }), env(), deps());
    expect([r.status, (await r.json()).errore]).toEqual([413, "troppo_grande"]);
    expect(kv.put_calls.length).toBe(0);
  });
  it("il documento passato al browser ha la scena e i campi del documento, e i dati NON stanno in nessun URL", async () => {
    const d = costruisciDocumento(SCENA);
    expect(d.variants[0].state).toMatchObject({ items: [{ id: "i1" }], titolo: "Prova", evDate: "2026-12-24" });
    await gestisciRender(chiedi({ id: ID }), env(), deps());
    for (const r of rete) expect(r.u).not.toContain("vlnpost");
    expect(rete.filter((r) => !r.u.includes("supabase.co")).map((r) => r.u)).toEqual(["https://stageplot.it/app/"]);
  });
});

describe("browser: rete chiusa fuori da stageplot.it", () => {
  it("richieste a siti esterni abortite; stageplot.it, data: e blob: passano", async () => {
    let gestore; const viste = { abortite: [], passate: [] };
    const pup = { launch: async () => ({
      createBrowserContext: async () => ({ newPage: async () => ({
        setRequestInterception: async () => {}, on: (_e, f) => { gestore = f; }, goto: async () => {}, waitForFunction: async () => {}, evaluate: async () => ({ ok: true }),
      }) }),
      close: async () => {},
    }) };
    await disegnaConBrowser({ BROWSER: {} }, pup, {}, null, {});
    const rq = (u) => ({ url: () => u, abort: () => viste.abortite.push(u), continue: () => viste.passate.push(u) });
    for (const u of ["https://stageplot.it/app/app.js", "https://stageplot.it.evil.example/x", "http://stageplot.it/x", "https://evil.example/", "https://vsodplqkuvnsdiikvmjb.supabase.co/rest/v1/x", "https://fonts.googleapis.com/css", "data:image/png;base64,AA", "blob:https://stageplot.it/abc", "https://www.stageplot.it/x"]) gestore(rq(u));
    expect(viste.passate).toEqual(["https://stageplot.it/app/app.js", "data:image/png;base64,AA", "blob:https://stageplot.it/abc"]);
    expect(viste.abortite.length).toBe(6);
  });
  it("il browser si chiude anche se goto lancia", async () => {
    let chiuso = false;
    const pup = { launch: async () => ({ createBrowserContext: async () => ({ newPage: async () => ({ setRequestInterception: async () => {}, on: () => {}, goto: async () => { throw new Error("rete"); } }) }), close: async () => { chiuso = true; } }) };
    await expect(disegnaConBrowser({ BROWSER: {} }, pup, {}, null, {})).rejects.toThrow();
    expect(chiuso).toBe(true);
  });
});

describe("sic_4: il link lungo firmato non esiste più", () => {
  const hmac = async (chiave, e) => [...new Uint8Array(await crypto.subtle.sign("HMAC", await crypto.subtle.importKey("raw", new TextEncoder().encode(SEGRETO), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]), new TextEncoder().encode(chiave + "." + e)))].map((b) => b.toString(16).padStart(2, "0")).join("");
  it("hash + scadenza + firma HMAC GIUSTA, con il file in KV: 404 (il ramo è tolto)", async () => {
    const H = "a".repeat(64), e = 1_800_000_000 + 100;
    await kv.put("m:" + H, JSON.stringify({ nome_file: "x.png", mime: "image/png" })); await kv.put("f:" + H, new TextEncoder().encode("FILE"));
    const r = await gestisciFile(new Request(`https://mcp.stageplot.it/f/${H}?e=${e}&s=${await hmac(H, e)}`), env(), { ora: () => ora });
    expect(r.status).toBe(404);
    expect(await r.text()).not.toContain("FILE");
  });
  it("percorsi e parametri strani su /f/: 404, KV mai letto con una chiave scelta dal client", async () => {
    const letti = []; const kv2 = { get: async (k) => { letti.push(k); return null; } };
    for (const u of ["/f/xyz", "/f/../x", "/f/" + "c".repeat(64) + "?e=1&s=" + "d".repeat(64), "/f/"]) {
      expect((await gestisciFile(new Request("https://mcp.stageplot.it" + u), { RENDER: kv2, RENDER_FIRMA: SEGRETO }, { ora: () => ora })).status).toBe(404);
    }
    expect(letti).toEqual([]);
  });
});

describe("link corto /f/<codice>", () => {
  const rendi = async () => (await (await gestisciRender(chiedi({ id: ID }), env(), deps())).json()).link;
  const apri = (link, init = {}) => gestisciFile(new Request(link, init), env(), { ora: () => ora });
  it("il link corto scarica il file con nome leggibile, inline, e un solo passaggio dal Worker vero", async () => {
    const link = await rendi();
    const r = await worker.fetch(new Request(link), env());
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("image/png");
    expect(r.headers.get("content-disposition")).toBe(`inline; filename="Prova - stage plot.png"; filename*=UTF-8''Prova%20-%20stage%20plot.png`);
    expect(r.headers.get("cache-control")).toBe("private, no-store");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(r.headers.get("referrer-policy")).toBe("no-referrer");
    expect(await r.text()).toBe("PNGFINTO");
  });
  it("HEAD: stesso stato e intestazioni di GET, senza corpo; scaduto 404; POST resta 404", async () => {
    const link = await rendi();
    const r = await worker.fetch(new Request(link, { method: "HEAD" }), env());
    expect([r.status, r.headers.get("content-type"), await r.text(), kv.flussi]).toEqual([200, "image/png", "", 1]);   // letto come flusso e chiuso, non portato in memoria
    const g = await apri(link); expect([...r.headers]).toEqual([...g.headers]);
    expect((await apri(link, { method: "POST" })).status).toBe(404);
    ora += 7200_000; expect((await apri(link, { method: "HEAD" })).status).toBe(404);
  });
  it("scaduto (un secondo dopo): 404; un secondo prima: 200", async () => {
    const link = await rendi();
    ora += 3600_000 - 1000; expect((await apri(link)).status).toBe(200);
    ora += 2000; expect((await apri(link)).status).toBe(404);
  });
  it("la scadenza si controlla sul valore anche se KV non ha ancora tolto la chiave", async () => {
    const link = await rendi(); ora += 7200_000;
    expect(kv.m.has("c:" + link.slice(LINK_BASE.length))).toBe(true);
    expect((await apri(link)).status).toBe(404);
  });
  it("codici inventati, di lunghezza o caratteri sbagliati, con parametri strani o percorsi: 404", async () => {
    await rendi();
    for (const c of ["Abcdefghijkl", "A".repeat(11), "A".repeat(13), "Abcdefghij-l", "Abcdefghijk%", "..", "../x", "Abcdefghijkl/x", "Abcdefghijkl/", "a".repeat(64)])
      expect((await apri("https://mcp.stageplot.it/f/" + c)).status, c).toBe(404);
    expect((await apri("https://mcp.stageplot.it/f/")).status).toBe(404);
  });
  it("codice che punta a un file sparito o a un hash non valido: 404", async () => {
    await kv.put("c:" + "A".repeat(12), JSON.stringify({ h: "b".repeat(64), e: 1_800_000_000 + 100 }));
    await kv.put("c:" + "B".repeat(12), JSON.stringify({ h: "zz", e: 1_800_000_000 + 100 }));
    expect((await apri("https://mcp.stageplot.it/f/" + "A".repeat(12))).status).toBe(404);
    expect((await apri("https://mcp.stageplot.it/f/" + "B".repeat(12))).status).toBe(404);
  });
  it("un codice che punta a un hash non valido non tocca mai KV con quella chiave (anche se la chiave esiste)", async () => {
    await kv.put("m:x", JSON.stringify({ nome_file: "x.png", mime: "image/png" })); await kv.put("f:x", new TextEncoder().encode("SEGRETO"));
    await kv.put("c:" + "C".repeat(12), JSON.stringify({ h: "x", e: 1_800_000_000 + 100 }));
    expect((await apri("https://mcp.stageplot.it/f/" + "C".repeat(12))).status).toBe(404);
  });
  it("senza segreto configurato nessun link corto vale; metodo diverso da GET: 404", async () => {
    const link = await rendi();
    expect((await gestisciFile(new Request(link), { RENDER: kv }, { ora: () => ora })).status).toBe(404);
    expect((await apri(link, { method: "POST", body: "x" })).status).toBe(404);
  });
  it("lo stesso disegno richiesto due volte dà lo stesso codice (riuso, L2d) e il link porta al file; un disegno diverso un codice diverso", async () => {
    const a = await rendi(), b = await rendi();
    expect(a).toBe(b);
    expect(await (await apri(a)).text()).toBe(await (await apri(b)).text());
  });
  it("anteprima per le chat: i bot ricevono titolo e miniatura (stessa scadenza), le persone l'immagine", async () => {
    const link = await rendi();
    const bot = await apri(link, { headers: { "user-agent": "WhatsApp/2.23 A" } });
    expect(bot.headers.get("content-type")).toContain("text/html");
    const html = await bot.text();
    expect(html).toContain('property="og:title" content="Prova - stage plot"');
    expect(html).toContain(`property="og:image" content="${link}/p"`);
    expect(html).not.toContain("PNGFINTO");
    const mini = await apri(link + "/p");
    expect(mini.status).toBe(200); expect(await mini.text()).toBe("PNGFINTO");
    expect((await apri(link, { headers: { "user-agent": "Mozilla/5.0 iPhone Safari" } })).headers.get("content-type")).toBe("image/png");
    ora += 3601_000;
    expect((await apri(link + "/p")).status).toBe(404);
    expect((await apri(link, { headers: { "user-agent": "WhatsApp/2.23 A" } })).status).toBe(404);
  });
  it("anteprima: il titolo è escapato e senza miniatura non c'è og:image", async () => {
    esitoBrowser = { ...esitoBrowser, pieno: { ...esitoBrowser.pieno, nome_file: `<script>"x"&'y'.png` }, anteprima: null };
    const link = await rendi();
    const html = await (await apri(link, { headers: { "user-agent": "facebookexternalhit/1.1" } })).text();
    expect(html).not.toContain("<script>");
    expect(html).toContain("script x &amp;&#39;y&#39;");   // < > " tolti dal nome; & e ' escapati
    expect(html).not.toMatch(/content="[^"]*[<>'][^"]*"/);
    expect(html).not.toContain("og:image");
    expect((await apri(link + "/p")).status).toBe(404);
  });
});

describe("nome del file e intestazione", () => {
  it("accenti e caratteri speciali: ASCII di riserva + filename* UTF-8", () => {
    const n = nomeSicuro("Musica italiana 27.12.26 — Orchestra Città & Coro.png", "png");
    expect(n).toBe("Musica italiana 27.12.26 — Orchestra Città & Coro.png");
    const cd = contentDisposition(n);
    expect(cd).toContain('filename="Musica italiana 27.12.26 - Orchestra Citta & Coro.png"');
    expect(cd).toContain("filename*=UTF-8''Musica%20italiana%2027.12.26%20%E2%80%94%20Orchestra%20Citt%C3%A0%20%26%20Coro.png");
  });
  it("niente CR/LF, virgolette, barre, '..', percorsi, caratteri bidi: l'intestazione resta una riga sola", () => {
    for (const brutto of ["a\u001bb\u0010c.png", 'a\r\nSet-Cookie: x=1.png', 'x"; filename="evil.exe', "../../etc/passwd", "a\\b/c.png", "..", "\u202egnp.exe", "a\u0000b", "%0d%0a", "'(*)"]) {
      const n = nomeSicuro(brutto, "png"); const cd = contentDisposition(n);
      expect(cd, brutto).not.toMatch(/[\r\n\u0000]/);
      expect(n, brutto).not.toMatch(/[\u0000-\u001f\u007f-\u009f]/);
      expect(n, brutto).not.toMatch(/\.\.|[\/\\"]/);
      expect(cd.split(";").length, brutto).toBe(3);
      expect(cd).toMatch(/^inline; filename="[\x20-\x7e]*"; filename\*=UTF-8''[A-Za-z0-9%._~!-]*$/);
    }
  });
  it("vuoto, assente o lunghissimo: nome di ripiego con l'estensione giusta", () => {
    expect(nomeSicuro("", "png")).toBe("stage-plot.png");
    expect(nomeSicuro(null, "pdf")).toBe("stage-plot.pdf");
    expect(nomeSicuro("x".repeat(500), "png").length).toBeLessThanOrEqual(124);
    expect(nomeSicuro("Piano.pdf", "png")).toBe("Piano.png");
  });
});

describe("codice casuale", () => {
  it("12 caratteri base62, mai uguali, senza bias (byte ≥ 248 scartati)", () => {
    expect(nuovoCodice()).toMatch(/^[0-9A-Za-z]{12}$/);
    expect(new Set(Array.from({ length: 500 }, () => nuovoCodice())).size).toBe(500);
    // byte 248..255 devono essere scartati: con soli 255 il generatore deve proseguire con quelli buoni
    let giro = 0;
    const c = nuovoCodice((u8) => { u8.fill(giro++ === 0 ? 255 : 61); return u8; });
    expect(c).toBe("z".repeat(12));   // il primo giro (255) è scartato per intero; 61 → 'z' (con 255 sarebbe uscito '7')
  });
  it("lunghezza ≥ 60 bit", () => { expect(LUNGHEZZA_CODICE * Math.log2(62)).toBeGreaterThanOrEqual(60); });
});

describe("instradamento", () => {
  it("/_render e /f/ non vanno mai alla funzione upstream", async () => {
    const viste = [];
    const orig = globalThis.fetch;
    globalThis.fetch = async (u) => { viste.push(String(u)); return new Response("{}", { status: 200 }); };
    try {
      await worker.fetch(new Request("https://mcp.stageplot.it/_render", { method: "POST", body: "{}" }), env());
      await worker.fetch(new Request("https://mcp.stageplot.it/f/" + "a".repeat(64) + "?e=1&s=" + "a".repeat(64)), env());
    } finally { globalThis.fetch = orig; }
    expect(viste.filter((u) => u.includes("/functions/v1/mcp")).length).toBe(0);
  });
  it("buildId legge il commit dai primi byte e lo ricorda 5 minuti", async () => {
    let n = 0; const f = async () => { n++; return new Response('x window.__BUILD_ID__="0123abc" y', { status: 206 }); };
    expect(await buildId(f, 1000)).toBe("0123abc"); expect(await buildId(f, 2000)).toBe("0123abc"); expect(n).toBe(1);
    expect(await buildId(f, 1000 + 400000)).toBe("0123abc"); expect(n).toBe(2);
    dimenticaBuild();
    expect(await buildId(async () => new Response("niente", { status: 200 }), 1)).toBe(null);
  });
  it("sha256Hex è quello standard", async () => { expect(await sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"); });
});

// ───────────────────────────────────────────────────────────── S4 (24/12/2026): i fogli dalla scheda evento
describe("/_render: documento + scheda (S4)", () => {
  const SCHEDA = { info: "Evento: Serata\nData: 27/12/2026", scaletta: "| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n| 1 | Brano | Ada | x |" };
  const PDF_OK = () => ({ ok: true, pieno: { ok: true, formato: "pdf", base64: PNG, nome_file: "Scaletta - Luogo 27.12.26 - 2026-12-24 1230.pdf", larghezza_px: 210, altezza_px: 297, pagine: 1, avvisi: [] }, anteprima: null });
  const doc = (extra = {}) => ({ id: ID, documento: "scaletta_fonico", formato: "pdf", scheda: SCHEDA, ...extra });
  beforeEach(() => { esitoBrowser = PDF_OK(); });

  it("richiesta valida: il browser riceve documento e testo della scheda; risposta PDF senza anteprima; stessa credenziale e RPC dei dati", async () => {
    const r = await gestisciRender(chiedi(doc()), env(), deps());
    expect(r.status).toBe(200);
    const j = await r.json();
    expect(j).toMatchObject({ ok: true, formato: "pdf", nome_file: "Scaletta - Luogo 27.12.26 - 2026-12-24 1230.pdf", anteprima_b64: null });
    expect(lanciati).toEqual([1, "chiuso"]);
    expect(valutato).toContain('"documento":"scaletta_fonico"');
    expect(valutato).toContain("Brano");
    expect(valutato).not.toContain(KEY);
    expect(JSON.parse(rpc()[0].init.body)).toEqual({ p_chiave: KEY, p_id: ID, p_scena: null });
    expect(rete.filter((x) => !x.u.includes("supabase.co") && !x.u.includes("stageplot.it/app")).length).toBe(0);
  });
  it("la scena conta solo per la cartellina A3; i telefoni solo se richiesti (booleano vero)", async () => {
    await gestisciRender(chiedi(doc({ documento: "cartellina_a3", scena: 1 })), env(), deps());
    expect(JSON.parse(rpc()[0].init.body).p_scena).toBe("1");
    rete.length = 0; kv = new KvFinto();
    await gestisciRender(chiedi(doc({ scena: 1, con_telefoni: true })), env(), deps());
    expect(JSON.parse(rpc()[0].init.body).p_scena).toBe(null);
    expect(valutato).toContain('"con_telefoni":true');
    kv = new KvFinto(); lanciati = [];
    await gestisciRender(chiedi(doc()), env(), deps());
    expect(valutato).not.toContain("con_telefoni");
  });
  it("richieste sbagliate: 400, database non toccato (documento ignoto, png, scheda non oggetto, sezione troppo lunga o non testo, telefoni non booleani)", async () => {
    for (const c of [doc({ documento: "organico" }), doc({ formato: "png" }), doc({ scheda: "testo" }), doc({ scheda: ["x"] }), doc({ scheda: { info: "x".repeat(20001) } }), doc({ scheda: { info: 5 } }), doc({ con_telefoni: "si" })]) {
      expect((await gestisciRender(chiedi(c), env(), deps())).status).toBe(400);
    }
    expect(rete.length).toBe(0);
  });
  it("il tetto grande vale solo per i fogli dalla scheda: un disegno dello stage plot oltre 4 KB resta 400; 8 sezioni da 20.000 caratteri passano", async () => {
    expect((await gestisciRender(chiedi({ id: ID, scheda: { info: "x".repeat(6000) } }), env(), deps())).status).toBe(400);
    const piena = {}; for (const k of ["info", "convocazioni", "organico", "logistica", "pasti", "scaletta", "mixerini", "note"]) piena[k] = "a".repeat(20000);
    expect((await gestisciRender(chiedi(doc({ scheda: piena })), env(), deps())).status).toBe(200);
  });
  it("un corpo oltre 400.000 caratteri è rifiutato anche se le sezioni vere sono piccole (sezioni sconosciute gonfiate)", async () => {
    expect((await gestisciRender(chiedi(doc({ scheda: { ...SCHEDA, zz: "x".repeat(410000) } })), env(), deps())).status).toBe(413);
    expect(rete.length).toBe(0);
  });
  it("sezioni sconosciute non arrivano al browser", async () => {
    await gestisciRender(chiedi(doc({ scheda: { ...SCHEDA, segreto: "NON_DEVE_PASSARE" } })), env(), deps());
    expect(valutato).not.toContain("NON_DEVE_PASSARE");
  });
  it("la cache segue il testo della scheda: stessa scheda = browser non riaperto; una virgola in più = disegno nuovo", async () => {
    await gestisciRender(chiedi(doc()), env(), deps());
    lanciati.length = 0;
    await gestisciRender(chiedi(doc()), env(), deps());
    expect(lanciati).toEqual([]);
    await gestisciRender(chiedi(doc({ scheda: { ...SCHEDA, info: SCHEDA.info + "," } })), env(), deps());
    expect(lanciati).toEqual([1, "chiuso"]);
  });
  it("sezione senza dati (l'app dice scheda_vuota): 422 scheda_vuota, niente in KV, browser chiuso", async () => {
    esitoBrowser = { ok: false, errore: "scheda_vuota: scaletta" };
    const r = await gestisciRender(chiedi(doc()), env(), deps());
    expect(r.status).toBe(422);
    expect(await r.json()).toEqual({ ok: false, errore: "scheda_vuota" });
    expect(kv.put_calls.length).toBe(0);
    expect(lanciati).toEqual([1, "chiuso"]);
  });
  it("niente miniatura per i fogli di testo (il codice nella pagina esce prima del PNG di anteprima)", async () => {
    await gestisciRender(chiedi(doc()), env(), deps());
    expect(valutato).toContain('opz.documento && opz.documento !== "stageplot"');
  });
});

describe("sic_4: tetti, utente nella chiave, segreti", () => {
  const conStream = (pezzi, intestazioni = {}) => {
    let letti = 0;
    const body = new ReadableStream({ pull(c) { if (letti < pezzi.length) c.enqueue(new TextEncoder().encode(pezzi[letti++])); else c.close(); } });
    return { rq: new Request("https://mcp.stageplot.it/_render", { method: "POST", body, duplex: "half", headers: { authorization: "Bearer " + KEY, ...intestazioni } }), letti: () => letti };
  };
  it("Content-Length oltre il tetto: 413 PRIMA di leggere il corpo, database e browser mai toccati", async () => {
    const { rq, letti } = conStream(["x".repeat(1000)], { "content-length": "999999999" });
    const r = await gestisciRender(rq, env(), deps());
    expect([r.status, (await r.json()).errore]).toEqual([413, "troppo_grande"]);
    expect(letti()).toBe(0);
    expect(rete.length).toBe(0);
  });
  it("senza Content-Length (o con un valore falso) si legge a pezzi e ci si ferma al tetto: 413, non si legge tutto", async () => {
    const pezzo = "y".repeat(100000);
    const { rq, letti } = conStream(Array(40).fill(pezzo), { "content-length": "10" });
    const r = await gestisciRender(rq, env(), deps());
    expect(r.status).toBe(413);
    expect(letti()).toBeLessThan(10);   // tetto 400.000 byte = 4 pezzi; il lettore si ferma al quinto, non arriva a 40
    expect(rete.length).toBe(0);
  });
  it("leggiTestoConTetto: un corpo sotto il tetto passa intero, anche con caratteri multibyte spezzati fra i pezzi", async () => {
    const bytes = new TextEncoder().encode('{"a":"è€"}');
    const body = new ReadableStream({ start(c) { c.enqueue(bytes.slice(0, 7)); c.enqueue(bytes.slice(7)); c.close(); } });
    const t = await leggiTestoConTetto(new Request("https://x/", { method: "POST", body, duplex: "half" }), 100);
    expect(t).toBe('{"a":"è€"}');
  });
  it("la chiave della cache include l'utente: stesso disegno, due chiavi spk_ diverse = due codici e DUE disegni (niente file condiviso)", async () => {
    const KEY2 = "spk_" + "cd34".repeat(16);
    const a = await (await gestisciRender(chiedi({ id: ID }), env(), deps())).json();
    const b = await (await gestisciRender(chiedi({ id: ID }, "Bearer " + KEY2), env(), deps())).json();
    expect(a.link).not.toBe(b.link);
    expect(lanciati.filter((x) => x === 1).length).toBe(2);
    const c = await (await gestisciRender(chiedi({ id: ID }), env(), deps())).json();   // stesso utente: riuso
    expect(c.link).toBe(a.link);
  });
  it("token utente: conta il `sub` (due token dello stesso account condividono, due account no); niente credenziale in chiaro nella chiave", async () => {
    const jwt = (sub) => "aaa." + btoa(JSON.stringify({ sub })).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_") + ".ccc";
    const U1 = "11111111-1111-4111-8111-111111111111", U2 = "22222222-2222-4222-8222-222222222222";
    expect(await proprietarioCache({ tipo: "utente", cred: jwt(U1) })).toBe("u:" + U1);
    expect(await proprietarioCache({ tipo: "utente", cred: jwt(U1) + "x" })).toBe("u:" + U1);   // firma diversa, stesso account
    expect(await proprietarioCache({ tipo: "utente", cred: jwt(U2) })).toBe("u:" + U2);
    expect((await proprietarioCache({ tipo: "utente", cred: "aaa.bbb.ccc" })).startsWith("t:")).toBe(true);   // payload illeggibile: impronta, nessun errore
    expect(await proprietarioCache({ tipo: "chiave", cred: KEY })).not.toContain(KEY);
  });
  it("segreto più corto di 32 byte (RENDER_FIRMA): 503 fail closed, il valore non finisce nel log; 32 byte vanno", async () => {
    const corto = "x".repeat(31);
    const r = await gestisciRender(chiedi({ id: ID }), { RENDER: kv, BROWSER: {}, RENDER_FIRMA: corto }, deps());
    expect(r.status).toBe(503);
    expect(log.join("\n")).not.toContain(corto);
    expect(rete.length).toBe(0);
    expect(segretoValido("x".repeat(32))).toBe(true);
    expect(segretoValido("è".repeat(16))).toBe(true);   // 32 byte, non 16 caratteri
    expect(segretoValido("x".repeat(31))).toBe(false);
    expect(segretoValido(undefined)).toBe(false);
    expect((await gestisciRender(chiedi({ id: ID }), { RENDER: kv, BROWSER: {}, RENDER_FIRMA: "x".repeat(32) }, deps())).status).toBe(200);
  });
});

// N12_sem_5: l'elenco delle sezioni del Worker è una copia dichiarata; la fonte è `src/scheda-sezioni.js` (→ scheda-sezioni.json, generato dal build)
describe("sezioni della scheda: la copia del Worker = la fonte unica", () => {
  const JSON_SEZ = JSON.parse(readFileSync(new URL("../../../supabase/functions/_shared/scheda-sezioni.json", import.meta.url), "utf8"));
  it("stesse sezioni, nello stesso ordine", () => {
    expect(SEZIONI_SCHEDA).toEqual(JSON_SEZ.sezioni.map((s) => s.chiave));
  });
});
