import { describe, it, expect, beforeEach } from "vitest";
import worker from "../src/index.js";
import { EPOCA_DISEGNO, INTERVALLO_MARCA_MS, TTL_VIVO_S, VALVOLA_BROWSER_MS, dimenticaVivo, disegnaVivo, gestisciVivo, impacchetta, spacchetta, testoStriscia } from "../src/vivo.js";

// L2e: il link vivo /s/<codice>. Tutto finto (KV, browser, database): nessuna rete, nessun dato vero.
const COD = "aB3dE5gH7jK9";
const SEG = "segreto-vivo-di-prova-0123456789abcdef-non-vero";
const PNG = btoa("PNGFINTO-BYTE");
const PREV = btoa("MINIATURA");
const MARCA1 = "2026-12-24T10:00:00.123456+00:00";
const MARCA2 = "2026-12-24T11:30:00.654321+00:00";
const dati = (extra = {}) => ({ ok: true, titolo: "Prova", scena_id: "V2", scena_nome: "Scena due", aggiornato_il: MARCA1, scena: { items: [{ id: "i1", type: "vlnpost" }], stage: { w: 1000, d: 800 } }, documento_campi: { titolo: "T2" }, venue_image: null, ...extra });
const stato = (m = MARCA1) => ({ ok: true, progetto_id: "5d0c0000-0000-4000-8000-000000000000", titolo: "Prova", scena_id: "V2", scena_nome: "Scena due", aggiornato_il: m });
const ND = { ok: false, errore: "non_disponibile" };

class KvFinto {
  constructor() { this.m = new Map(); this.puts = []; this.gets = 0; }
  async get(k, tipo) {
    this.gets++; const v = this.m.get(k); if (v === undefined) return null;
    if (tipo === "json") return JSON.parse(typeof v === "string" ? v : new TextDecoder().decode(v));
    return typeof v === "string" ? new TextEncoder().encode(v).buffer : v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength);
  }
  async put(k, v, o) { this.puts.push({ k, o }); this.m.set(k, v instanceof Uint8Array ? v.slice() : v); }
}
let kv, rete, log, risposte, browser, ora;
const deps = (extra = {}) => ({
  fetch: async (u, init) => {
    const nome = String(u).split("/rpc/")[1];
    const corpo = JSON.parse(init.body);
    rete.push({ nome, corpo, init });
    const r = risposte[nome];
    if (!r) return new Response("{}", { status: 500 });
    const v = typeof r === "function" ? r(corpo) : r;
    if (v instanceof Response) return v;
    return new Response(JSON.stringify(v), { status: 200 });
  },
  anon: "chiave-pubblica-finta", ora: () => ora, log: (r) => log.push(r), puppeteer: async () => ({}), attendi: async () => {},
  disegna: async (env, p, doc, venue, opz, striscia) => { browser.push({ doc, opz, striscia }); return { ok: true, base64: PNG, anteprima: { b64: PREV, mime: "image/png" } }; },
  ...extra,
});
const env = (x = {}) => ({ RENDER: kv, BROWSER: {}, VIVO_SEGRETO: SEG, ...x });
const apri = (path = "/s/" + COD, init = {}, e = env(), d = deps()) => gestisciVivo(new Request("https://mcp.stageplot.it" + path, init), e, d);
const nomi = () => rete.map((r) => r.nome);
const scrL = () => kv.puts.filter((p) => p.k.startsWith("L:"));   // le scritture del blob (le altre sono la misura dei consumi)
beforeEach(() => {
  kv = new KvFinto(); rete = []; log = []; browser = []; ora = 1_800_000_000_000; dimenticaVivo();
  risposte = { mcp_link_vivo_stato: () => stato(), mcp_link_vivo_dati: () => dati(), mcp_link_vivo_conta: { ok: true } };
});

describe("blob e striscia", () => {
  const meta = { marca: MARCA1, scena: "V2", h: "a".repeat(64), nome: "Prova - stage plot", aprev: "image/png" };
  it("impacchetta/spacchetta: roundtrip", () => {
    const b = spacchetta(impacchetta(meta, new Uint8Array([1, 2, 3]), new Uint8Array([9, 9])));
    expect([...b.png], [...b.anteprima]).toBeTruthy();
    expect([...b.png]).toEqual([1, 2, 3]); expect([...b.anteprima]).toEqual([9, 9]); expect(b.meta.marca).toBe(MARCA1);
    expect(spacchetta(impacchetta(meta, new Uint8Array([1]), null)).anteprima).toBeNull();
  });
  it("un blob troncato, allungato o con intestazione sbagliata NON si legge", () => {
    const ok = impacchetta(meta, new Uint8Array([1, 2, 3]), new Uint8Array([9]));
    expect(spacchetta(ok.subarray(0, ok.length - 1))).toBeNull();
    expect(spacchetta(new Uint8Array([...ok, 0]))).toBeNull();
    expect(spacchetta(new Uint8Array(0))).toBeNull();
    expect(spacchetta(new Uint8Array([0, 0, 255, 255, 1, 2]))).toBeNull();
    expect(spacchetta(impacchetta({ ...meta, h: "zz" }, new Uint8Array([1]), null))).toBeNull();
  });
  it("striscia: scena e data/ora di Roma; il nome è ripulito e tagliato", () => {
    expect(testoStriscia("Scena due", "2026-12-24T10:05:00Z")).toBe("Scena: Scena due · aggiornato 24/12/2026 11:05");
    expect(testoStriscia("Estate", "2026-07-01T10:05:00Z")).toBe("Scena: Estate · aggiornato 01/07/2026 12:05");
    expect(testoStriscia("a‮b\nc", "2026-12-24T10:05:00Z")).toBe("Scena: a b c · aggiornato 24/12/2026 11:05");
    expect(testoStriscia("x".repeat(200), "2026-12-24T10:05:00Z").length).toBeLessThan(140);
    expect(testoStriscia("", "non una data")).toBe("Scena");
  });
});

describe("/s/<codice>: ingresso", () => {
  it("codice malformato, percorsi strani, metodi non ammessi", async () => {
    for (const p of ["/s/", "/s/corto", "/s/" + COD + "x", "/s/" + COD + "/x", "/s/../etc", "/s/" + COD + "/p/q"]) expect((await apri(p)).status, p).toBe(404);
    expect(rete.length).toBe(0);
    expect((await apri("/s/" + COD, { method: "POST" })).status).toBe(405);
  });
  it("senza segreto o KV configurati: 503, mai un'immagine, mai una chiamata", async () => {
    expect((await apri("/s/" + COD, {}, env({ VIVO_SEGRETO: undefined }))).status).toBe(503);
    expect((await apri("/s/" + COD, {}, env({ RENDER: undefined }))).status).toBe(503);
    expect(rete.length).toBe(0);
  });
  it("il database dice non_disponibile (sconosciuto, revocato, Cestino…): sempre la STESSA paginetta 404, noindex; database giù = 503", async () => {
    risposte.mcp_link_vivo_stato = ND;
    const a = await apri(); const ta = await a.text();
    expect(a.status).toBe(404);
    expect(a.headers.get("x-robots-tag")).toContain("noindex");
    dimenticaVivo(); kv.m.clear();   // sic_4: il 404 è ricordato 60 s (vedi sotto): qui si riparte puliti
    risposte.mcp_link_vivo_stato = () => new Response("boom", { status: 500 });
    const b = await apri(); expect(b.status).toBe(503); expect(b.headers.get("content-type")).not.toContain("image");
    risposte.mcp_link_vivo_stato = ND;
    expect(await (await apri("/s/" + "Z".repeat(12))).text()).toBe(ta);
  });
  it("il segreto e il codice vanno al database nel corpo (mai nell'URL), con la chiave pubblica; mai nei log né nella risposta", async () => {
    const r = await apri();
    expect(rete[0].nome).toBe("mcp_link_vivo_stato");
    expect(rete[0].corpo).toEqual({ p_codice: COD, p_segreto: SEG });
    expect(rete[0].init.headers.apikey).toBe("chiave-pubblica-finta");
    expect(JSON.stringify(log)).not.toContain(SEG); expect(JSON.stringify(log)).not.toContain(COD);
    expect(await r.arrayBuffer()).toBeTruthy();
  });
});

describe("/s/<codice>: la cache", () => {
  it("prima apertura: dati → conta (con l'hash) → UN disegno → UNA scrittura KV con TTL 30 giorni; risposta PNG, noindex, no-cache", async () => {
    const r = await apri();
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("image/png");
    expect(r.headers.get("x-robots-tag")).toContain("noindex");
    expect(r.headers.get("cache-control")).toBe("no-cache");
    expect(r.headers.get("referrer-policy")).toBe("no-referrer");
    expect(new TextDecoder().decode(await r.arrayBuffer())).toBe("PNGFINTO-BYTE");
    expect(nomi()).toEqual(["mcp_link_vivo_stato", "mcp_link_vivo_dati", "mcp_link_vivo_conta"]);
    expect(rete[2].corpo.p_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(browser.length).toBe(1);
    expect(browser[0].striscia).toBe("Scena: Scena due · aggiornato 24/12/2026 11:00");
    expect(scrL().map((p) => [p.k, p.o.expirationTtl])).toEqual([["L:" + COD, TTL_VIVO_S]]);
    const uso = JSON.parse(kv.m.get("uso:" + new Date(ora).toISOString().slice(0, 10)));   // la misura dei consumi della regia (registraUso): un'apertura del browser
    expect(uso.aperture).toBe(1); expect(uso.falliti).toBe(0);
  });
  it("aperture ripetute senza cambiamenti: 0 disegni, 0 scritture, 0 chiamate dati/conta (solo `stato`)", async () => {
    await apri(); rete.length = 0; browser.length = 0; kv.puts.length = 0;
    for (let i = 0; i < 5; i++) expect((await apri()).status).toBe(200);
    expect(nomi()).toEqual(Array(5).fill("mcp_link_vivo_stato"));
    expect(browser.length + kv.puts.length).toBe(0);
  });
  it("salvataggio che NON cambia il disegno: niente disegno, niente quota, e il PNG NON si riscrive a ogni salvataggio (al massimo una volta ogni 10 minuti per link); le aperture successive costano solo `stato`", async () => {
    await apri(); rete.length = 0; browser.length = 0; kv.puts.length = 0;
    risposte.mcp_link_vivo_stato = () => stato(MARCA2); risposte.mcp_link_vivo_dati = () => dati({ aggiornato_il: MARCA2 });
    ora += 60_000;   // 1 minuto dopo il disegno
    const r = await apri(); expect(r.status).toBe(200);
    expect(nomi()).toEqual(["mcp_link_vivo_stato", "mcp_link_vivo_dati"]);
    expect(browser.length).toBe(0); expect(scrL().length).toBe(0);
    rete.length = 0; for (let i = 0; i < 4; i++) await apri();
    expect(nomi()).toEqual(Array(4).fill("mcp_link_vivo_stato"));   // la marca nuova la ricorda l'isolate: niente `dati`, niente scritture
    expect(scrL().length).toBe(0);
    // un nuovo salvataggio senza cambiamenti DOPO 10 minuti: ora sì, UNA scrittura (con TTL), e il disegno resta quello
    ora += INTERVALLO_MARCA_MS; const MARCA3 = "2026-12-24T12:30:00.000000+00:00";
    risposte.mcp_link_vivo_stato = () => stato(MARCA3); risposte.mcp_link_vivo_dati = () => dati({ aggiornato_il: MARCA3 });
    await apri(); expect(browser.length).toBe(0);
    expect(scrL().length).toBe(1); expect(scrL()[0].o.expirationTtl).toBe(TTL_VIVO_S);
  });
  it("valvola a tempo: oltre ~6 minuti di browser nel giorno, FUORI dalla riserva niente disegni nuovi (si serve l'ultima immagine); la riserva continua; sotto soglia tutti", async () => {
    await apri(); browser.length = 0;
    const giorno = "uso:" + new Date(ora).toISOString().slice(0, 10);
    const cambia = (riserva) => { risposte.mcp_link_vivo_stato = () => ({ ...stato(MARCA2), riserva }); risposte.mcp_link_vivo_dati = () => dati({ aggiornato_il: MARCA2, scena: { items: [], stage: { w: 5, d: 5 } } }); };
    await kv.put(giorno, JSON.stringify({ aperture: 40, browser_ms: VALVOLA_BROWSER_MS, falliti: 0 }));
    cambia(false); rete.length = 0;
    const a = await apri(); expect(a.status).toBe(200); expect(browser.length).toBe(0); expect(nomi()).not.toContain("mcp_link_vivo_conta");   // nemmeno la quota si consuma
    cambia(true); dimenticaVivo();
    await apri(); expect(browser.length).toBe(1);   // la riserva (account abilitati) disegna comunque
    await kv.put(giorno, JSON.stringify({ aperture: 5, browser_ms: VALVOLA_BROWSER_MS - 1, falliti: 0 }));
    risposte.mcp_link_vivo_stato = () => ({ ...stato("2026-12-24T13:00:00.000000+00:00"), riserva: false });
    risposte.mcp_link_vivo_dati = () => dati({ aggiornato_il: "2026-12-24T13:00:00.000000+00:00", scena: { items: [], stage: { w: 6, d: 6 } } });
    browser.length = 0; await apri(); expect(browser.length).toBe(1);
    kv.get = async () => { throw new Error("kv"); };   // misura illeggibile: non ferma il servizio
  });
  it("contenuto cambiato: conta + disegno + scrittura; la striscia porta la data della NUOVA modifica", async () => {
    await apri(); rete.length = 0; browser.length = 0; kv.puts.length = 0;
    risposte.mcp_link_vivo_stato = () => stato(MARCA2);
    risposte.mcp_link_vivo_dati = () => dati({ aggiornato_il: MARCA2, scena: { items: [{ id: "i1", type: "vlnpost" }, { id: "i2", type: "cello" }], stage: { w: 1000, d: 800 } } });
    await apri();
    expect(nomi()).toEqual(["mcp_link_vivo_stato", "mcp_link_vivo_dati", "mcp_link_vivo_conta"]);
    expect(browser.length).toBe(1); expect(browser[0].striscia).toContain("24/12/2026 12:30");
  });
  it("rinominare la scena rifà il disegno (il nome sta nella striscia); la data da sola no", async () => {
    await apri(); browser.length = 0;
    risposte.mcp_link_vivo_stato = () => stato(MARCA2); risposte.mcp_link_vivo_dati = () => dati({ aggiornato_il: MARCA2, scena_nome: "Altro nome" });
    await apri(); expect(browser.length).toBe(1);
  });
  it("la scena attiva cambia (un'altra scena diventa la «ultima»): si ridisegna", async () => {
    await apri(); browser.length = 0;
    risposte.mcp_link_vivo_stato = () => ({ ...stato(MARCA2), scena_id: "V1" });
    risposte.mcp_link_vivo_dati = () => dati({ aggiornato_il: MARCA2, scena_id: "V1", scena_nome: "Uno", scena: { items: [], stage: { w: 900, d: 700 } } });
    await apri(); expect(browser.length).toBe(1);
  });
  it("stessa marca ma scena risolta diversa: si ridisegna (il blob non è più quello giusto)", async () => {
    await apri(); browser.length = 0;
    risposte.mcp_link_vivo_stato = () => ({ ...stato(MARCA1), scena_id: "V1" });
    risposte.mcp_link_vivo_dati = () => dati({ scena_id: "V1", scena_nome: "Uno", scena: { items: [], stage: { w: 900, d: 700 } } });
    await apri(); expect(browser.length).toBe(1);
  });
  it("tetto finito (limite_servizio / troppe_richieste): si serve l'ULTIMA immagine, senza browser; se non c'è nessuna immagine: 503 «in preparazione», mai un PNG finto", async () => {
    await apri(); browser.length = 0;
    risposte.mcp_link_vivo_stato = () => stato(MARCA2);
    risposte.mcp_link_vivo_dati = () => dati({ aggiornato_il: MARCA2, scena: { items: [], stage: { w: 1, d: 1 } } });
    for (const e of ["limite_servizio", "troppe_richieste"]) {
      risposte.mcp_link_vivo_conta = { ok: false, errore: e };
      const r = await apri(); expect(r.status).toBe(200); expect(r.headers.get("content-type")).toBe("image/png");
    }
    expect(browser.length).toBe(0);
    kv.m.clear();
    const v = await apri(); expect(v.status).toBe(503); expect(v.headers.get("retry-after")).toBe("10");
  });
  it("presa altrui (in_corso): senza immagine si aspetta e poi si serve quella comparsa in KV; con immagine vecchia si serve subito; mai un secondo disegno", async () => {
    risposte.mcp_link_vivo_conta = { ok: false, errore: "in_corso" };
    let giri = 0;
    const d = deps({ attendi: async () => { if (++giri === 2) await kv.put("L:" + COD, impacchetta({ marca: MARCA1, scena: "V2", h: (await (async () => { const { sha256Hex } = await import("../src/render.js"); return sha256Hex(JSON.stringify([{ _doc: 1, active: "V2", variants: [{ id: "V2", name: "Prova", state: { ...dati().scena, ...dati().documento_campi } }] }, null, { documento: "stageplot", scena: 0, formato: "png" }, "Scena due", EPOCA_DISEGNO])); })()), nome: "Prova - stage plot", aprev: "image/png" }, new TextEncoder().encode("ALTRO-PNG"), null)); } });
    const r = await apri("/s/" + COD, {}, env(), d);
    expect(r.status).toBe(200); expect(new TextDecoder().decode(await r.arrayBuffer())).toBe("ALTRO-PNG");
    expect(browser.length).toBe(0);
    kv.m.clear(); giri = -100;
    const r2 = await apri("/s/" + COD, {}, env(), deps({ attendi: async () => {} }));
    expect(r2.status).toBe(503);
  });
  it("due aperture simultanee dello stesso contenuto: UN solo disegno (stesso isolate)", async () => {
    let sblocca; const blocco = new Promise((ok) => { sblocca = ok; });
    const d = deps({ disegna: async (e, p, doc, v, o, s) => { browser.push(1); await blocco; return { ok: true, base64: PNG, anteprima: null }; } });
    const a = apri("/s/" + COD, {}, env(), d), b = apri("/s/" + COD, {}, env(), d);
    await new Promise((ok) => setTimeout(ok, 20)); sblocca();
    expect([(await a).status, (await b).status]).toEqual([200, 200]);
    expect(browser.length).toBe(1);
  });
  it("un disegno che fallisce nel browser conta lo stesso nei consumi (il minuto è speso), come «fallito»", async () => {
    await apri("/s/" + COD, {}, env(), deps({ disegna: async () => { throw new Error("timeout"); } }));
    const uso = JSON.parse(kv.m.get("uso:" + new Date(ora).toISOString().slice(0, 10)));
    expect([uso.aperture, uso.falliti]).toEqual([1, 1]);
  });
  it("C2: il browser non parte → la presa si libera subito (mcp_link_vivo_rilascia con ricevuta e hash) e il conto torna; browser occupato: nessun conto di consumi", async () => {
    const RIC = "7e000000-0000-4000-8000-0000000000bb";
    risposte.mcp_link_vivo_conta = { ok: true, ricevuta: RIC };
    risposte.mcp_link_vivo_rilascia = { ok: true };
    const { BrowserOccupato } = await import("../src/render.js");
    await apri("/s/" + COD, {}, env(), deps({ disegna: async () => { throw new BrowserOccupato(); } }));
    const r = rete.find((x) => x.nome === "mcp_link_vivo_rilascia");
    expect(r.corpo.p_ricevuta).toBe(RIC); expect(r.corpo.p_hash).toMatch(/^[0-9a-f]{64}$/); expect(r.corpo.p_codice).toBe(COD);
    expect(kv.m.get("uso:" + new Date(ora).toISOString().slice(0, 10))).toBeUndefined();
  });
  it("C2: errore DOPO l'avvio del browser (timeout, crash): presa e conto NON si rilasciano (il minuto è speso); avvio fallito: sì", async () => {
    risposte.mcp_link_vivo_conta = { ok: true, ricevuta: "7e000000-0000-4000-8000-0000000000cc" };
    risposte.mcp_link_vivo_rilascia = { ok: true };
    await apri("/s/" + COD, {}, env(), deps({ disegna: async () => { throw new Error("timeout"); } }));
    expect(nomi()).not.toContain("mcp_link_vivo_rilascia");
    rete.length = 0; dimenticaVivo();
    const puppeteerRotto = async () => ({ launch: async () => { throw new Error("Chromium non parte"); } });
    await apri("/s/" + COD, {}, env(), deps({ puppeteer: puppeteerRotto, disegna: undefined }));
    expect(nomi()).toContain("mcp_link_vivo_rilascia");
  });
  it("C2: il link vivo passa dalla STESSA fila degli export: due disegni insieme non hanno mai due browser attivi", async () => {
    let attivi = 0, massimo = 0;
    const puppeteer = { launch: async () => { attivi++; massimo = Math.max(massimo, attivi); await new Promise((ok) => setTimeout(ok, 25));
      return { createBrowserContext: async () => ({ newPage: async () => ({ setRequestInterception: async () => {}, on: () => {}, goto: async () => {}, waitForFunction: async () => {}, evaluate: async () => ({ ok: true, base64: PNG, anteprima: null }) }) }), close: async () => { attivi--; } }; } };
    await Promise.all([1, 2, 3].map(() => disegnaVivo({ BROWSER: {} }, puppeteer, {}, null, {}, "s", async () => {}, () => Date.now(), Infinity)));
    expect(massimo).toBe(1);
  });
  it("browser che fallisce / documento rifiutato / KV che non scrive: nessun PNG finto, niente scrittura, nessun dato nei log", async () => {
    for (const d of [deps({ disegna: async () => { throw new Error("timeout"); } }), deps({ disegna: async () => ({ ok: false, errore: "x" }) }), deps({ disegna: async () => ({ ok: true, base64: btoa("x".repeat(100)).slice(0, 0) + 5 }) })]) {
      kv = new KvFinto(); const r = await apri("/s/" + COD, {}, env(), d);
      expect(r.status).toBe(503); expect(scrL().length).toBe(0);
    }
    kv = new KvFinto(); const vuota = await apri("/s/" + COD, {}, env(), deps({ disegna: async () => ({ ok: true, base64: "", anteprima: null }) }));
    expect(vuota.status).toBe(503); expect(scrL().length).toBe(0);
    kv = new KvFinto(); kv.put = async () => { throw new Error("kv"); };
    expect((await apri()).status).toBe(503);
    expect(JSON.stringify(log)).not.toMatch(/Scena due|T2|Prova/);
  });
});

describe("/s/<codice>: revoca, anteprima, ETag", () => {
  it("DOPO la revoca il file in KV non si serve più (lo stato è chiesto a OGNI apertura)", async () => {
    expect((await apri()).status).toBe(200);
    risposte.mcp_link_vivo_stato = ND;
    const r = await apri(); expect(r.status).toBe(404);
    expect(await r.text()).not.toContain("PNGFINTO");
    expect((await apri("/s/" + COD + "/p")).status).toBe(404);
    expect((await apri("/s/" + COD, { headers: { "user-agent": "WhatsApp/2.23" } })).status).toBe(404);
  });
  it("bot di anteprima: paginetta con titolo e og:image = /p; persone: l'immagine", async () => {
    const r = await apri("/s/" + COD, { headers: { "user-agent": "WhatsApp/2.23 A" } });
    const t = await r.text();
    expect(r.headers.get("content-type")).toContain("text/html");
    expect(t).toContain('og:image" content="https://mcp.stageplot.it/s/' + COD + '/p"');
    expect(t).toContain("noindex");
    expect(t).not.toContain(SEG);
  });
  it("anteprima per i bot: il titolo è escapato (nessun HTML dal titolo del progetto)", async () => {
    risposte.mcp_link_vivo_stato = () => ({ ...stato(), titolo: '<script>alert(1)</script>"><b>' });
    const t = await (await apri("/s/" + COD, { headers: { "user-agent": "facebookexternalhit/1.1" } })).text();
    expect(t).not.toContain("<script>alert"); expect(t).not.toContain("<b>"); expect(t).toContain("&lt;script&gt;");
  });
  it("/p: la miniatura (anche al primo colpo); senza miniatura 404", async () => {
    const r = await apri("/s/" + COD + "/p"); expect(r.status).toBe(200); expect(r.headers.get("content-type")).toBe("image/png");
    expect(new TextDecoder().decode(await r.arrayBuffer())).toBe("MINIATURA");
    kv = new KvFinto(); const nuovo = deps({ disegna: async () => ({ ok: true, base64: PNG, anteprima: null }) });
    expect((await apri("/s/" + COD + "/p", {}, env(), nuovo)).status).toBe(404);
  });
  it("ETag: stessa immagine → 304; il titolo con caratteri strani non rompe l'intestazione", async () => {
    const r = await apri(); const e = r.headers.get("etag");
    expect(e).toMatch(/^"[0-9a-f]{16}"$/);
    expect((await apri("/s/" + COD, { headers: { "if-none-match": e } })).status).toBe(304);
    kv = new KvFinto(); risposte.mcp_link_vivo_dati = () => dati({ titolo: 'Ciao"\r\nX-Injected: 1/../é' });
    const h = (await apri()).headers;
    expect(h.get("x-injected")).toBeNull(); expect(h.get("content-disposition")).toMatch(/^inline; filename="/);
  });
});

describe("il browser", () => {
  const finto = (valuta) => {
    const chiamate = { chiuso: 0, richieste: null, striscia: null };
    const pag = { setRequestInterception: async () => {}, on: (e, f) => { chiamate.richieste = f; }, goto: async () => {}, waitForFunction: async () => {}, evaluate: async (s) => { chiamate.striscia = s; return valuta(s); } };
    return { chiamate, p: { launch: async () => ({ createBrowserContext: async () => ({ newPage: async () => pag }), close: async () => { chiamate.chiuso++; } }) } };
  };
  it("rete chiusa: passa solo https://stageplot.it/ (e data:/blob:); ogni altra richiesta cade; il browser si chiude SEMPRE, anche se il disegno lancia", async () => {
    const { chiamate, p } = finto(() => { throw new Error("boom"); });
    await expect(disegnaVivo({ BROWSER: {} }, p, {}, null, {}, "striscia")).rejects.toThrow();
    expect(chiamate.chiuso).toBe(1);
    const esito = (u) => { let r = ""; chiamate.richieste({ url: () => u, continue: () => { r = "continua"; }, abort: () => { r = "abort"; } }); return r; };
    for (const u of ["https://stageplot.it/app/?render=1", "data:image/png;base64,AA", "blob:https://stageplot.it/x", "about:blank"]) expect(esito(u), u).toBe("continua");
    for (const u of ["https://stageplot.it.evil.example/x", "http://stageplot.it/", "https://evil.example/", "https://stageplot.it@evil.example/", "file:///etc/passwd"]) expect(esito(u), u).toBe("abort");
  });
  it("la striscia viaggia come DATO (JSON) verso la pagina, mai incollata come codice", async () => {
    const { chiamate, p } = finto(() => ({ ok: true }));
    const strana = 'x"); alert(1); ("';
    await disegnaVivo({ BROWSER: {} }, p, {}, null, {}, strana);
    expect(chiamate.striscia).toContain(JSON.stringify(strana));
  });
});

describe("integrazione con il Worker", () => {
  it("/s/ e /robots.txt sono del Worker (mai inoltrati alla funzione)", async () => {
    let inoltrato = 0; const f = globalThis.fetch; globalThis.fetch = async () => { inoltrato++; return new Response("x"); };
    try {
      const rb = await worker.fetch(new Request("https://mcp.stageplot.it/robots.txt"), {});
      expect(await rb.text()).toContain("Disallow: /");
      const r = await worker.fetch(new Request("https://mcp.stageplot.it/s/" + COD), {});   // senza segreto: 503, e NON arriva alla funzione
      expect(r.status).toBe(503);
      expect(inoltrato).toBe(0);
    } finally { globalThis.fetch = f; }
  });
});

describe("sic_4: cache negativa (solo memoria) dei codici inesistenti", () => {
  const chiamate = () => rete.filter((r) => r.nome === "mcp_link_vivo_stato").length;
  it("lo stesso codice inesistente 20 volte in 60 s = UNA sola chiamata al database; il 404 resta identico per forma", async () => {
    risposte.mcp_link_vivo_stato = ND;
    const prima = await apri(); const t = await prima.text();
    for (let i = 0; i < 19; i++) { const r = await apri(); expect(r.status).toBe(404); expect(await r.text()).toBe(t); }
    expect(chiamate()).toBe(1);
  });
  it("la cache negativa NON scrive mai in KV (le 1.000 scritture/giorno del Free servono a export e link vivi)", async () => {
    risposte.mcp_link_vivo_stato = ND;
    for (let i = 0; i < 50; i++) await apri("/s/" + String(i).padStart(12, "A"));
    expect(kv.puts.length).toBe(0);
    expect(kv.m.size).toBe(0);
  });
  it("dopo 60 secondi si richiede al database (un link creato o ripristinato torna a funzionare)", async () => {
    risposte.mcp_link_vivo_stato = ND;
    await apri(); ora += 61_000;
    await apri();
    expect(chiamate()).toBe(2);
  });
  it("database giù o risposta strana NON si ricorda: appena torna, il link funziona", async () => {
    risposte.mcp_link_vivo_stato = () => new Response("boom", { status: 500 });
    expect((await apri()).status).toBe(503);
    risposte.mcp_link_vivo_stato = () => ({});   // ok mancante: non è un «no» del database
    expect((await apri()).status).toBe(404);
    risposte.mcp_link_vivo_stato = () => stato();
    expect((await apri()).status).toBe(200);
    expect(kv.puts.filter((p) => p.k.startsWith("neg:")).length).toBe(0);
  });
  it("un link valido non entra mai nella cache negativa", async () => {
    expect((await apri()).status).toBe(200);
    expect((await apri()).status).toBe(200);
    expect(kv.puts.filter((p) => p.k.startsWith("neg:")).length).toBe(0);
  });
  it("40 codici diversi inventati: 40 chiamate la prima volta, zero la seconda (tutto in memoria)", async () => {
    risposte.mcp_link_vivo_stato = ND;
    for (let i = 0; i < 40; i++) await apri("/s/" + String(i).padStart(12, "A"));
    const n = chiamate(); expect(n).toBe(40);
    for (let i = 0; i < 40; i++) await apri("/s/" + String(i).padStart(12, "A"));
    expect(chiamate()).toBe(n);
  });
  it("VIVO_SEGRETO più corto di 32 byte: 503 fail closed, nessuna chiamata, il valore non è nel log", async () => {
    const corto = "s".repeat(31);
    const r = await apri("/s/" + COD, {}, env({ VIVO_SEGRETO: corto }));
    expect(r.status).toBe(503);
    expect(rete.length).toBe(0);
    expect(log.join("\n")).not.toContain(corto);
  });
});
