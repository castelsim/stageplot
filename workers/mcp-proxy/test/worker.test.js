import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import worker from "../src/index.js";

const UP = "https://vsodplqkuvnsdiikvmjb.supabase.co/functions/v1/mcp";
let calls;
let upstreamResp;
beforeEach(() => {
  calls = [];
  upstreamResp = () => new Response('{"ok":1}', { status: 200, headers: { "content-type": "application/json", "mcp-session-id": "S1" } });
  vi.stubGlobal("fetch", async (u, init) => { calls.push({ u: String(u), init }); return upstreamResp(); });
});
afterEach(() => vi.restoreAllMocks());

const req = (path, init) => new Request("https://mcp.stageplot.it" + path, init);

describe("proxy", () => {
  it("passa tutti gli header in andata", async () => {
    await worker.fetch(req("/", { method: "POST", headers: { Authorization: "Bearer abc", "Mcp-Session-Id": "S0", "content-type": "application/json", "x-altro": "1" }, body: "{}" }), {});
    const h = calls[0].init.headers;
    expect(h.get("authorization")).toBe("Bearer abc");
    expect(h.get("mcp-session-id")).toBe("S0");
    expect(h.get("content-type")).toBe("application/json");
    expect(h.get("x-altro")).toBe("1");
  });
  it("passa il body come stream", async () => {
    await worker.fetch(req("/", { method: "POST", body: "{}", headers: { "content-type": "application/json" } }), {});
    expect(calls[0].init.body).toBeInstanceOf(ReadableStream);
  });
  it("401 con WWW-Authenticate intatto", async () => {
    const wa = 'Bearer resource_metadata="https://mcp.stageplot.it/.well-known/oauth-protected-resource"';
    upstreamResp = () => new Response("no", { status: 401, headers: { "www-authenticate": wa } });
    const r = await worker.fetch(req("/", { method: "POST", body: "{}" }), {});
    expect(r.status).toBe(401);
    expect(r.headers.get("www-authenticate")).toBe(wa);
  });
  it("sic_4: il set-cookie dell'upstream NON arriva al client (gli altri header sì)", async () => {
    const h = new Headers({ "content-type": "application/json", "mcp-session-id": "S1" });
    h.append("set-cookie", "a=1; Path=/"); h.append("set-cookie", "b=2; Path=/");
    upstreamResp = () => new Response("{}", { status: 200, headers: h });
    const r = await worker.fetch(req("/", { method: "GET" }), {});
    expect(r.headers.get("set-cookie")).toBeNull();
    expect(r.headers.getSetCookie?.() ?? []).toEqual([]);
    expect(r.headers.get("mcp-session-id")).toBe("S1");
  });
  it("restituisce Mcp-Session-Id e content-type", async () => {
    const r = await worker.fetch(req("/", { method: "GET" }), {});
    expect(r.headers.get("mcp-session-id")).toBe("S1");
    expect(r.headers.get("content-type")).toBe("application/json");
  });
  it("upstream fisso: host e percorso del client non contano", async () => {
    await worker.fetch(req("/https://evil.example/x?u=https://evil.example", { method: "GET" }), {});
    expect(calls[0].u.startsWith(UP)).toBe(true);
    expect(new URL(calls[0].u).host).toBe("vsodplqkuvnsdiikvmjb.supabase.co");
    expect(new URL(calls[0].u).pathname).toBe("/functions/v1/mcp");
  });
  it("metodo non ammesso: 405 senza chiamare upstream", async () => {
    for (const m of ["PUT", "PATCH"]) {
      const r = await worker.fetch(req("/", { method: m, body: "x" }), {});
      expect(r.status).toBe(405);
    }
    expect(calls.length).toBe(0);
  });
  it("OPTIONS, GET, DELETE ammessi", async () => {
    for (const m of ["OPTIONS", "GET", "DELETE"]) await worker.fetch(req("/", { method: m }), {});
    expect(calls.length).toBe(3);
  });
});

describe("l'indirizzo del connettore aperto in un browser", () => {
  const HTML = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8";
  it("porta alla guida, in italiano o in inglese, senza chiamare l'upstream", async () => {
    for (const [lingua, dove] of [["it-IT,it;q=0.9,en;q=0.8", "https://stageplot.it/guida/connettore/"], ["it", "https://stageplot.it/guida/connettore/"], ["en-US,en;q=0.9,it;q=0.8", "https://stageplot.it/en/guide/connector/"], ["de-DE", "https://stageplot.it/en/guide/connector/"], [null, "https://stageplot.it/en/guide/connector/"]]) {
      const r = await worker.fetch(req("/", { method: "GET", headers: { accept: HTML, ...(lingua ? { "accept-language": lingua } : {}) } }), {});
      expect([r.status, r.headers.get("location"), r.headers.get("cache-control")]).toEqual([302, dove, "no-store"]);
    }
    expect(calls).toHaveLength(0);
  });
  it("i client MCP passano come prima: flusso, JSON, nessun accept, credenziali, POST, altri percorsi", async () => {
    const casi = [["/", { headers: { accept: "text/event-stream" } }], ["/", { headers: { accept: "text/html, text/event-stream" } }], ["/", { headers: { accept: "application/json" } }], ["/", { headers: { accept: "*/*" } }], ["/", {}],
      ["/", { headers: { accept: HTML, authorization: "Bearer x" } }], ["/", { method: "POST", body: "{}", headers: { accept: HTML } }], ["/altro", { headers: { accept: HTML } }]];
    for (const [p, i] of casi) expect((await worker.fetch(req(p, i), {})).status).toBe(200);
    expect(calls).toHaveLength(casi.length);
  });
});

describe("security.txt (RFC 9116)", () => {
  it("serve i campi obbligatori, Expires nel futuro, senza toccare l'upstream", async () => {
    const r = await worker.fetch(req("/.well-known/security.txt"), {});
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toMatch(/^text\/plain/);
    const t = await r.text();
    expect(t).toMatch(/^Contact: mailto:info@stageplot\.it$/m);
    expect(t).toMatch(/^Canonical: https:\/\/mcp\.stageplot\.it\/\.well-known\/security\.txt$/m);
    const exp = t.match(/^Expires: (.+)$/m)[1];
    expect(Date.parse(exp)).toBeGreaterThan(Date.now());
    expect(calls.length).toBe(0);
  });
  it("solo GET/HEAD; POST dà 405", async () => {
    expect((await worker.fetch(req("/.well-known/security.txt", { method: "POST", body: "x" }), {})).status).toBe(405);
    expect((await worker.fetch(req("/.well-known/security.txt", { method: "HEAD" }), {})).status).toBe(200);
  });
});

describe("well-known", () => {
  it("challenge: text/plain col token", async () => {
    const r = await worker.fetch(req("/.well-known/openai-apps-challenge"), { OPENAI_CHALLENGE: "tok123" });
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toMatch(/^text\/plain/);
    expect(await r.text()).toBe("tok123");
    expect(calls.length).toBe(0);
  });
  it("challenge vuoto: 404", async () => {
    expect((await worker.fetch(req("/.well-known/openai-apps-challenge"), { OPENAI_CHALLENGE: "" })).status).toBe(404);
    expect((await worker.fetch(req("/.well-known/openai-apps-challenge"), {})).status).toBe(404);
  });
});

// C1 (rilettura PR #353): i metadata li dà la funzione; il Worker li fa passare. Upstream finto con il documento della funzione.
const RISORSA = "https://mcp.stageplot.it/";
const AS = "https://vsodplqkuvnsdiikvmjb.supabase.co/auth/v1";
const metadataFunzione = () => ({ resource: RISORSA, authorization_servers: [AS], scopes_supported: ["openid", "offline_access"], resource_name: "stageplot.it", bearer_methods_supported: ["header"] });
describe("oauth-protected-resource (proxy alla funzione)", () => {
  beforeEach(() => { upstreamResp = () => new Response(JSON.stringify(metadataFunzione()), { status: 200, headers: { "content-type": "application/json" } }); });
  it("chiama la route della funzione sull'upstream fisso, senza header del client", async () => {
    await worker.fetch(req("/.well-known/oauth-protected-resource", { headers: { Authorization: "Bearer segreto", Cookie: "a=b" } }), {});
    expect(calls.length).toBe(1);
    expect(calls[0].u).toBe(UP + "/.well-known/oauth-protected-resource");
    const h = new Headers(calls[0].init.headers);
    expect(h.get("authorization")).toBeNull();
    expect(h.get("cookie")).toBeNull();
    expect(calls[0].init.redirect).toBe("manual");
  });
  it("authorization_servers presente e resource === https://mcp.stageplot.it/", async () => {
    const r = await worker.fetch(req("/.well-known/oauth-protected-resource"), {});
    expect(r.status).toBe(200);
    const j = await r.json();
    expect(j.resource).toBe(RISORSA);
    expect(Array.isArray(j.authorization_servers) && j.authorization_servers.length >= 1).toBe(true);
    expect(j.authorization_servers[0]).toBe(AS);
    expect(j.scopes_supported).toContain("offline_access");
  });
  it("intestazioni: json, cache 5 minuti, CORS aperto", async () => {
    const r = await worker.fetch(req("/.well-known/oauth-protected-resource"), {});
    expect(r.headers.get("content-type")).toBe("application/json");
    expect(r.headers.get("cache-control")).toBe("public, max-age=300");
    expect(r.headers.get("access-control-allow-origin")).toBe("*");
  });
  it("il documento è quello della funzione, non una copia del Worker (campo inventato dall'upstream arriva)", async () => {
    upstreamResp = () => new Response(JSON.stringify({ ...metadataFunzione(), resource_name: "solo-dalla-funzione" }), { status: 200 });
    expect((await (await worker.fetch(req("/.well-known/oauth-protected-resource"), {})).json()).resource_name).toBe("solo-dalla-funzione");
  });
  it("upstream in errore: lo stato passa e non si mette in cache", async () => {
    upstreamResp = () => new Response("giu", { status: 503 });
    const r = await worker.fetch(req("/.well-known/oauth-protected-resource"), {});
    expect(r.status).toBe(503);
    expect(r.headers.get("cache-control")).toBe("no-store");
  });
  it("altri metodi: 405; altri percorsi /.well-known/: 404; nessuna chiamata all'upstream", async () => {
    for (const m of ["POST", "PUT", "DELETE", "OPTIONS"]) expect((await worker.fetch(req("/.well-known/oauth-protected-resource", { method: m }), {})).status).toBe(405);
    for (const p of ["/.well-known/oauth-protected-resource/mcp", "/.well-known/oauth-authorization-server", "/.well-known/altro"]) expect((await worker.fetch(req(p), {})).status).toBe(404);
    expect(calls.length).toBe(0);
  });
  it("la risorsa dei test è la stessa della funzione (RISORSA_MCP in mcp-oauth.ts)", async () => {
    const { readFileSync, existsSync } = await import("node:fs");
    const f = new URL("../../wt-o1/supabase/functions/_shared/mcp-oauth.ts", import.meta.url);
    if (!existsSync(f)) return;   // il worktree della PR può non esserci più: il confronto vale finché c'è
    expect(readFileSync(f, "utf8")).toContain(`export const RISORSA_MCP = "${RISORSA}";`);
  });
});

describe("nessun log", () => {
  it("nessun console.* in nessun percorso", async () => {
    const spies = ["log", "info", "warn", "error", "debug"].map((k) => vi.spyOn(console, k).mockImplementation(() => {}));
    await worker.fetch(req("/", { method: "POST", headers: { Authorization: "Bearer segreto" }, body: "{}" }), {});
    await worker.fetch(req("/.well-known/openai-apps-challenge"), { OPENAI_CHALLENGE: "t" });
    await worker.fetch(req("/", { method: "PUT" }), {});
    spies.forEach((s) => expect(s).not.toHaveBeenCalled());
  });
});
