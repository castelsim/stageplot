import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import worker, { inFinestraPing, ping } from "../src/index.js";
import { dimenticaBuild, gestisciRender, registraUso } from "../src/render.js";

// L2d: quote dei disegni nuovi, Server-Timing, misura dei consumi, ping programmato. Tutto finto (KV, browser, rete, orologio): nessun dato vero.
const KEY = "spk_" + "cd34".repeat(16);
const JWT = "eee.fff.ggg";
const ID = "5d0c0000-0000-4000-8000-000000000001";
const PNG = btoa("PNGFINTO");
const URL_DATI = "https://vsodplqkuvnsdiikvmjb.supabase.co/rest/v1/rpc/";
const UPSTREAM = "https://vsodplqkuvnsdiikvmjb.supabase.co/functions/v1/mcp";
const SCENA = { ok: true, titolo: "Prova", scena_indice: 0, scena_id: "V1", scena: { items: [{ id: "i1", type: "vlnpost" }], stage: { w: 1000, d: 800 } }, documento_campi: { titolo: "Prova" }, venue_image: null };

class KvFinto {
  constructor() { this.m = new Map(); this.put_calls = []; this.rotto = false; }
  async get(k, tipo) {
    const v = this.m.get(k); if (v === undefined) return null;
    if (tipo === "json") return JSON.parse(v);
    if (tipo === "arrayBuffer") return v instanceof Uint8Array ? v.buffer.slice(0) : new TextEncoder().encode(v).buffer;
    if (tipo === "stream") return { cancel() {} };
    return typeof v === "string" ? v : new TextDecoder().decode(v);
  }
  async put(k, v, o) { if (this.rotto && k.startsWith("uso:")) throw new Error("kv"); this.put_calls.push({ k, o }); this.m.set(k, v); }
}
let rete, log, kv, lanciati, ora, conta, tempoBrowser;
const puppeteerFinto = () => ({
  launch: async () => { lanciati.push("aperto"); return {
    createBrowserContext: async () => ({ newPage: async () => ({
      setRequestInterception: async () => {}, on: () => {}, goto: async () => {}, waitForFunction: async () => {},
      evaluate: async () => { ora += tempoBrowser; return { ok: true, pieno: { ok: true, formato: "png", base64: PNG, nome_file: "Prova.png", larghezza_px: 100, altezza_px: 100, avvisi: [] }, anteprima: { b64: PNG, mime: "image/png" } }; },
    }) }),
    close: async () => { lanciati.push("chiuso"); },
  }; },
});
const deps = () => ({
  fetch: async (u, init) => {
    u = String(u); rete.push({ u, init });
    if (u.endsWith("/rpc/mcp_dati_render") || u.endsWith("/rpc/mcp_utente_dati_render")) return new Response(JSON.stringify(SCENA), { status: 200 });
    if (u.includes("/rpc/mcp_render_conta") || u.includes("/rpc/mcp_utente_render_conta")) { lanciati.push("conta"); return conta(); }
    return new Response('<script>window.__BUILD_ID__="205ed43";</script>', { status: 206 });
  },
  anon: "chiave-pubblica-finta", puppeteer: async () => puppeteerFinto(), ora: () => ora, log: (r) => log.push(r),
});
const env = () => ({ RENDER: kv, BROWSER: {}, RENDER_FIRMA: "segreto-finto-di-prova-0123456789-ok" });
const chiedi = (auth = "Bearer " + KEY, extra = {}) => new Request("https://mcp.stageplot.it/_render", { method: "POST", headers: { authorization: auth, "content-type": "application/json" }, body: JSON.stringify({ id: ID, ...extra }) });
const contaRete = () => rete.filter((r) => r.u.includes("render_conta"));
beforeEach(() => { rete = []; log = []; kv = new KvFinto(); lanciati = []; ora = 1_800_000_000_000; tempoBrowser = 3200; conta = () => new Response('{"ok":true}', { status: 200 }); dimenticaBuild(); });

describe("quote: il disegno NUOVO si conta PRIMA di aprire il browser", () => {
  it("cache mancata con la chiave: mcp_render_conta con p_chiave e chiave pubblica, e SOLO dopo viene aperto il browser", async () => {
    const r = await gestisciRender(chiedi(), env(), deps());
    expect(r.status).toBe(200);
    const c = contaRete()[0];
    expect(c.u).toBe(URL_DATI + "mcp_render_conta");
    expect(JSON.parse(c.init.body)).toEqual({ p_chiave: KEY });
    expect(c.init.headers.authorization).toBe("Bearer chiave-pubblica-finta");
    expect(lanciati).toEqual(["conta", "aperto", "chiuso"]);
  });
  it("con il token OAuth: mcp_utente_render_conta, Authorization = il token (corpo vuoto, nessun account scelto dal chiamante)", async () => {
    await gestisciRender(chiedi("Bearer " + JWT), env(), deps());
    const c = contaRete()[0];
    expect(c.u).toBe(URL_DATI + "mcp_utente_render_conta");
    expect(JSON.parse(c.init.body)).toEqual({});
    expect(c.init.headers.authorization).toBe("Bearer " + JWT);
  });
  it("cache colpita: il conteggio NON parte (e il browser nemmeno)", async () => {
    await gestisciRender(chiedi(), env(), deps());
    rete.length = 0; lanciati.length = 0; ora += 60_000;
    const r = await gestisciRender(chiedi(), env(), deps());
    expect(r.status).toBe(200);
    expect(contaRete().length).toBe(0);
    expect(lanciati).toEqual([]);
  });
  it("limite_servizio → 429 con errore limite_servizio, browser MAI aperto, nessun file in KV", async () => {
    conta = () => new Response(JSON.stringify({ ok: false, errore: "limite_servizio" }), { status: 200 });
    const r = await gestisciRender(chiedi(), env(), deps());
    expect(r.status).toBe(429);
    expect((await r.json()).errore).toBe("limite_servizio");
    expect(lanciati).toEqual(["conta"]);
    expect(kv.put_calls.length).toBe(0);
  });
  it("troppe_richieste (i 10 dell'account) → 429, browser mai aperto; chiave o sessione rifiutate → 401", async () => {
    for (const [errore, stato] of [["troppe_richieste", 429], ["chiave_non_valida", 401], ["sessione_chiusa", 401], ["bloccato", 403]]) {
      lanciati.length = 0; conta = () => new Response(JSON.stringify({ ok: false, errore }), { status: 200 });
      const r = await gestisciRender(chiedi(), env(), deps());
      expect(r.status).toBe(stato);
      expect((await r.json()).errore).toBe(errore);
      expect(lanciati).toEqual(["conta"]);
    }
  });
  it("il database non risponde (500, 401 del gateway, rete caduta, errore sconosciuto): NON si apre il browser (fail closed)", async () => {
    for (const mk of [() => new Response("boom", { status: 500 }), () => new Response("{}", { status: 401 }), () => { throw new Error("rete"); }, () => new Response(JSON.stringify({ ok: false, errore: "<script>" }), { status: 200 }), () => new Response("non json", { status: 200 })]) {
      lanciati.length = 0; conta = mk;
      const r = await gestisciRender(chiedi(), env(), deps());
      expect([401, 503]).toContain(r.status);
      expect(["render_fallito", "chiave_non_valida"]).toContain((await r.json()).errore);   // mai un testo del database
      expect(lanciati).toEqual(["conta"]);
    }
  });
});

describe("Server-Timing e misura dei consumi", () => {
  const FORMA = /^fn;dur=\d+(, render;dur=\d+)?(, cache;desc=(hit|miss))?$/;
  it("sulle risposte di /_render: fn, render (solo se il browser si è aperto) e cache=miss|hit; nient'altro", async () => {
    const r1 = await gestisciRender(chiedi(), env(), deps());
    const t1 = r1.headers.get("server-timing");
    expect(t1).toMatch(FORMA);
    expect(t1).toContain("cache;desc=miss");
    expect(t1).toContain("render;dur=3200");
    ora += 60_000;
    const r2 = await gestisciRender(chiedi(), env(), deps());
    expect(r2.headers.get("server-timing")).toMatch(FORMA);
    expect(r2.headers.get("server-timing")).toContain("cache;desc=hit");
    expect(r2.headers.get("server-timing")).not.toContain("render;");
  });
  it("anche sugli errori (400, 401, 429) c'è, e non contiene credenziali, id, titoli né link", async () => {
    conta = () => new Response(JSON.stringify({ ok: false, errore: "limite_servizio" }), { status: 200 });
    for (const r of [await gestisciRender(chiedi("Bearer corta"), env(), deps()), await gestisciRender(chiedi(), env(), deps())]) {
      const t = r.headers.get("server-timing");
      expect(t).toMatch(FORMA);
      for (const v of [KEY, JWT, ID, "Prova", "mcp.stageplot.it/f/"]) expect(t).not.toContain(v);
    }
  });
  it("la misura dei consumi: una chiave KV per giorno UTC con aperture e millisecondi del browser", async () => {
    await gestisciRender(chiedi(), env(), deps());
    const u = JSON.parse(kv.m.get("uso:2027-01-15"));
    expect(u).toEqual({ aperture: 1, browser_ms: 3200, falliti: 0 });
    expect(kv.put_calls.find((c) => c.k.startsWith("uso:")).o.expirationTtl).toBe(14 * 86400);
    ora += 30_000; kv.m.delete("m:x");
    await registraUso(env(), deps(), 1000, false);
    expect(JSON.parse(kv.m.get("uso:2027-01-15"))).toEqual({ aperture: 2, browser_ms: 4200, falliti: 1 });
  });
  it("se la misura non si può scrivere, il disegno riesce lo stesso; il disegno servito dalla cache non la tocca", async () => {
    kv.rotto = true;
    expect((await gestisciRender(chiedi(), env(), deps())).status).toBe(200);
    kv.rotto = false; kv.m.delete("uso:2027-01-15");
    const n = kv.put_calls.filter((c) => c.k.startsWith("uso:")).length;
    ora += 60_000;
    await gestisciRender(chiedi(), env(), deps());
    expect(kv.put_calls.filter((c) => c.k.startsWith("uso:")).length).toBe(n);
  });
  it("nessuna credenziale in nessuna riga di log, nemmeno quelle nuove", async () => {
    await gestisciRender(chiedi("Bearer " + JWT), env(), deps());
    conta = () => new Response("boom " + KEY, { status: 500 });
    await gestisciRender(chiedi(), env(), deps());
    const tutto = JSON.stringify(log);
    for (const v of [KEY, JWT, "eee.fff", "authorization", "Bearer"]) expect(tutto).not.toContain(v);
    expect(log.some((r) => /^render: \d{3} fn=\d+ms/.test(r))).toBe(true);
  });
});

describe("valvola a tempo (6 minuti di browser al giorno, fuori dalla riserva)", () => {
  const giorno = () => "uso:" + new Date(ora).toISOString().slice(0, 10);
  const conRiserva = (riserva) => { conta = () => new Response(JSON.stringify({ ok: true, riserva }), { status: 200 }); };
  it("a 6 minuti fuori riserva: 429 limite_servizio e il browser NON si apre; sotto soglia passa", async () => {
    conRiserva(false);
    kv.m.set(giorno(), JSON.stringify({ aperture: 40, browser_ms: 360000, falliti: 0 }));
    const r = await gestisciRender(chiedi(), env(), deps());
    expect(r.status).toBe(429);
    expect((await r.json()).errore).toBe("limite_servizio");
    expect(lanciati).toEqual(["conta"]);
    kv.m.set(giorno(), JSON.stringify({ aperture: 40, browser_ms: 359999, falliti: 0 }));
    expect((await gestisciRender(chiedi(), env(), deps())).status).toBe(200);
  });
  it("a valvola chiusa il conto preso TORNA (il browser non è partito): con la chiave e con il token; con la valvola aperta no", async () => {
    const RICEVUTA = "5d0c0000-0000-4000-8000-00000000000f";
    const rese = () => rete.filter((x) => x.u.includes("render_rendi"));
    conta = () => new Response(JSON.stringify({ ok: true, riserva: false, ricevuta: RICEVUTA }), { status: 200 });
    kv.m.set(giorno(), JSON.stringify({ aperture: 40, browser_ms: 360000, falliti: 0 }));
    await gestisciRender(chiedi(), env(), deps());
    expect(rese().map((x) => [x.u, JSON.parse(x.init.body)])).toEqual([[URL_DATI + "mcp_render_rendi", { p_chiave: KEY, p_ricevuta: RICEVUTA }]]);
    await gestisciRender(chiedi("Bearer " + JWT), env(), deps());
    expect([rese()[1].u, JSON.parse(rese()[1].init.body)]).toEqual([URL_DATI + "mcp_utente_render_rendi", { p_ricevuta: RICEVUTA }]);
    kv.m.delete(giorno());
    expect((await gestisciRender(chiedi(), env(), deps())).status).toBe(200);
    expect(rese().length).toBe(2);
  });
  it("la riserva (account abilitato) passa anche a valvola chiusa", async () => {
    conRiserva(true);
    kv.m.set(giorno(), JSON.stringify({ aperture: 90, browser_ms: 900000, falliti: 0 }));
    expect((await gestisciRender(chiedi(), env(), deps())).status).toBe(200);
  });
  it("risposta del conteggio senza «riserva»: si tratta come NON riserva; misura illeggibile o di un altro giorno: non ferma nessuno", async () => {
    conta = () => new Response('{"ok":true}', { status: 200 });
    kv.m.set(giorno(), JSON.stringify({ browser_ms: 400000 }));
    expect((await gestisciRender(chiedi(), env(), deps())).status).toBe(429);
    kv.m.set(giorno(), "non json");
    expect((await gestisciRender(chiedi("Bearer " + KEY, { formato: "pdf" }), env(), deps())).status).toBe(200);
    kv.m.delete(giorno()); kv.m.set("uso:2020-01-01", JSON.stringify({ browser_ms: 999999 }));
    expect((await gestisciRender(chiedi("Bearer " + KEY, { etichette: "persona" }), env(), deps())).status).toBe(200);
  });
});

describe("KV: il codice breve si riusa (le scritture sono 1.000 al giorno in tutto)", () => {
  const scrittureCodici = () => kv.put_calls.filter((c) => c.k.startsWith("c:") || c.k.startsWith("k:")).length;
  it("lo stesso disegno servito dalla cache entro 30 minuti: stesso link, NESSUNA scrittura", async () => {
    const a = await (await gestisciRender(chiedi(), env(), deps())).json();
    const prima = kv.put_calls.length;
    for (const minuti of [1, 10, 29]) {
      ora += minuti * 60_000 - (minuti === 1 ? 0 : (minuti === 10 ? 60_000 : 600_000));
      const b = await (await gestisciRender(chiedi(), env(), deps())).json();
      expect(b.link).toBe(a.link);
      expect(b.scade_il).toBe(a.scade_il);
    }
    expect(kv.put_calls.length).toBe(prima);
  });
  it("con 30 minuti o meno davanti si crea un codice nuovo (2 scritture: c: e k:), valido 60 minuti da adesso", async () => {
    const a = await (await gestisciRender(chiedi(), env(), deps())).json();
    ora += 31 * 60_000;
    const n0 = scrittureCodici();
    const b = await (await gestisciRender(chiedi(), env(), deps())).json();
    expect(b.link).not.toBe(a.link);
    expect(scrittureCodici() - n0).toBe(2);
    expect(new Date(b.scade_il).getTime()).toBe(ora + 3600_000 - (ora % 1000));
  });
  it("un disegno diverso (formato) ha il suo codice; un k: rovinato o scaduto non si riusa", async () => {
    const a = await (await gestisciRender(chiedi(), env(), deps())).json();
    const p = await (await gestisciRender(chiedi("Bearer " + KEY, { formato: "pdf" }), env(), deps())).json();
    expect(p.link).not.toBe(a.link);
    for (const k of [...kv.m.keys()].filter((x) => x.startsWith("k:"))) kv.m.set(k, "non json");
    const c = await (await gestisciRender(chiedi(), env(), deps())).json();
    expect(c.link).not.toBe(a.link);
    for (const k of [...kv.m.keys()].filter((x) => x.startsWith("k:"))) kv.m.set(k, JSON.stringify({ c: "ABCDEFGHIJKL", e: Math.floor(ora / 1000) + 100 }));
    const d = await (await gestisciRender(chiedi(), env(), deps())).json();
    expect(d.link).not.toContain("ABCDEFGHIJKL");
    for (const k of [...kv.m.keys()].filter((x) => x.startsWith("k:"))) kv.m.set(k, JSON.stringify({ c: "../../etc/pw", e: Math.floor(ora / 1000) + 3000 }));
    expect((await (await gestisciRender(chiedi(), env(), deps())).json()).link).toMatch(/\/f\/[0-9A-Za-z]{12}$/);
  });
});

describe("ping programmato (Cron Trigger ogni 5 minuti, 08:00-02:00 di Roma)", () => {
  const roma = (iso) => Date.parse(iso);
  it("finestra: dalle 08:00 alle 02:00 di Roma, con l'ora solare e con quella legale", () => {
    // inverno (UTC+1)
    expect(inFinestraPing(roma("2027-01-15T06:55:00Z"))).toBe(false);   // 07:55
    expect(inFinestraPing(roma("2027-01-15T07:00:00Z"))).toBe(true);    // 08:00
    expect(inFinestraPing(roma("2027-01-15T00:55:00Z"))).toBe(true);    // 01:55
    expect(inFinestraPing(roma("2027-01-15T01:00:00Z"))).toBe(false);   // 02:00
    expect(inFinestraPing(roma("2027-01-15T04:00:00Z"))).toBe(false);   // 05:00
    // estate (UTC+2)
    expect(inFinestraPing(roma("2027-07-15T05:55:00Z"))).toBe(false);   // 07:55
    expect(inFinestraPing(roma("2027-07-15T06:00:00Z"))).toBe(true);    // 08:00
    expect(inFinestraPing(roma("2027-07-15T23:55:00Z"))).toBe(true);    // 01:55
    expect(inFinestraPing(roma("2027-07-16T00:00:00Z"))).toBe(false);   // 02:00
  });
  const dpingi = (stato = 405, errore = false) => ({ chiamate: [], fetch(u, init) { this.chiamate.push({ u, init }); if (errore) throw new Error("rete"); return Promise.resolve(new Response("no", { status: stato })); }, log: (r) => log.push(r) });
  it("dentro la finestra: UNA sola GET verso l'upstream fisso, senza credenziali, senza corpo, senza query; una riga di log (stato e tempo)", async () => {
    const d = dpingi(); d.ora = () => roma("2027-01-15T10:00:00Z");
    expect(await ping({ fetch: (...a) => d.fetch(...a), ora: d.ora, log: d.log })).toBe("405");
    expect(d.chiamate.length).toBe(1);
    const c = d.chiamate[0];
    expect(c.u).toBe(UPSTREAM);
    expect(c.init.method).toBe("GET");
    expect(c.init.headers).toBeUndefined();
    expect(c.init.body).toBeUndefined();
    expect(c.u).not.toContain("/rest/v1/");
    expect(log).toEqual([expect.stringMatching(/^ping: 405 \d+ms$/)]);
  });
  it("fuori finestra: nessuna chiamata, nessun log", async () => {
    const d = dpingi(); d.ora = () => roma("2027-01-15T03:00:00Z");
    expect(await ping({ fetch: (...a) => d.fetch(...a), ora: d.ora, log: d.log })).toBeNull();
    expect(d.chiamate.length).toBe(0); expect(log.length).toBe(0);
  });
  it("rete caduta: nessuna eccezione, riga «ping: errore …ms»", async () => {
    const d = dpingi(0, true); d.ora = () => roma("2027-01-15T10:00:00Z");
    expect(await ping({ fetch: (...a) => d.fetch(...a), ora: d.ora, log: d.log })).toBe("errore");
    expect(log[0]).toMatch(/^ping: errore \d+ms$/);
  });
  describe("worker.scheduled", () => {
    const chiamate = [];
    beforeEach(() => { chiamate.length = 0; vi.useFakeTimers(); vi.stubGlobal("fetch", async (u, init) => { chiamate.push({ u: String(u), init }); return new Response("no", { status: 405 }); }); });
    afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
    it("alle 10:00 UTC una GET all'upstream, alle 03:00 UTC (04:00 a Roma) nessuna; mai il database", async () => {
      vi.setSystemTime(new Date("2027-01-15T10:00:00Z"));
      await worker.scheduled({ cron: "*/5 * * * *" }, {}, { waitUntil: (p) => p });
      await Promise.resolve();
      vi.setSystemTime(new Date("2027-01-15T03:00:00Z"));
      await worker.scheduled({ cron: "*/5 * * * *" }, {}, undefined);
      expect(chiamate.map((c) => c.u)).toEqual([UPSTREAM]);
      expect(chiamate.every((c) => !c.u.includes("/rest/v1/") && !c.init?.headers)).toBe(true);
    });
  });
});

describe("proxy: Server-Timing", () => {
  beforeEach(() => { vi.stubGlobal("fetch", async () => new Response('{"ok":1}', { status: 200, headers: { "content-type": "application/json", "mcp-session-id": "S1" } })); });
  afterEach(() => vi.unstubAllGlobals());
  it("aggiunge solo fn;dur=…; il corpo e le altre intestazioni passano intatti", async () => {
    const r = await worker.fetch(new Request("https://mcp.stageplot.it/", { method: "POST", body: "{}", headers: { authorization: "Bearer segreto" } }), {});
    expect(r.headers.get("server-timing")).toMatch(/^fn;dur=\d+$/);
    expect(r.headers.get("mcp-session-id")).toBe("S1");
    expect(await r.text()).toBe('{"ok":1}');
    expect(r.headers.get("server-timing")).not.toContain("segreto");
  });
});
