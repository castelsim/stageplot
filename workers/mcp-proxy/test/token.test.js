import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index.js";
import { gestisciToken, MAX_CORPO_TOKEN, METADATA_AS, TOKEN_UPSTREAM } from "../src/token.js";

// Tutto inventato: nessun token, client o segreto vero.
const CORPO = "grant_type=refresh_token&refresh_token=finto%2B1&client_id=cliente-finto&client_secret=segreto-finto";
let calls, risposta, righe;
const up = (stato, corpo, headers = {}) => () => new Response(typeof corpo === "string" ? corpo : JSON.stringify(corpo), { status: stato, headers });
beforeEach(() => {
  calls = []; righe = []; risposta = up(200, { access_token: "A", refresh_token: "B" }, { "set-cookie": "x=1", "content-type": "application/json" });
  vi.stubGlobal("fetch", async (u, init) => { calls.push({ u: String(u), init }); return risposta(); });
  vi.spyOn(console, "error").mockImplementation((r) => righe.push(String(r)));
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const chiama = (init = {}, env = {}) => worker.fetch(new Request("https://mcp.stageplot.it/oauth/token", { method: "POST", body: CORPO, ...init, headers: { "content-type": "application/x-www-form-urlencoded", ...init.headers } }), env);
const esito = async (r) => [r.status, (await r.json()).error];

describe("POST /oauth/token", () => {
  it("inoltra il corpo byte per byte all'indirizzo fisso, con le sole intestazioni che servono", async () => {
    await chiama({ headers: { authorization: "Basic Zm9vOmJhcg==", cookie: "a=b", "x-altro": "1" } });
    expect(calls).toHaveLength(1);
    expect(calls[0].u).toBe(TOKEN_UPSTREAM);
    expect(new TextDecoder().decode(calls[0].init.body)).toBe(CORPO);
    expect(calls[0].init.headers).toEqual({ "content-type": "application/x-www-form-urlencoded", accept: "application/json", authorization: "Basic Zm9vOmJhcg==" });
    expect(calls[0].init.redirect).toBe("manual");
  });
  it("riuscita: corpo identico, mai in cache, nessun cookie", async () => {
    const r = await chiama();
    expect(r.status).toBe(200);
    expect(await r.text()).toBe('{"access_token":"A","refresh_token":"B"}');
    expect([r.headers.get("cache-control"), r.headers.get("set-cookie")]).toEqual(["no-store", null]);
  });
  it("refresh non più valido → 400 invalid_grant, con un testo nostro", async () => {
    for (const c of ["refresh_token_not_found", "refresh_token_already_used", "session_not_found", "session_expired", "user_not_found", "user_banned"]) {
      risposta = up(c === "user_banned" ? 403 : 400, { code: 400, error_code: c, msg: "DETTAGLIO-INTERNO" });
      const r = await chiama(); const t = await r.text();
      expect([r.status, JSON.parse(t).error, t.includes("DETTAGLIO"), r.headers.get("cache-control")]).toEqual([400, "invalid_grant", false, "no-store"]);
    }
  });
  it("client sbagliato → 401 invalid_client; WWW-Authenticate solo se il client ha usato Basic", async () => {
    risposta = up(400, { code: 400, error_code: "invalid_credentials", msg: "x" });
    const a = await chiama(); expect(a.headers.get("www-authenticate")).toBeNull(); expect(await esito(a)).toEqual([401, "invalid_client"]);
    const b = await chiama({ headers: { authorization: "Basic eA==" } }); expect(b.headers.get("www-authenticate")).toMatch(/^Basic /);
  });
  it("un errore già a norma passa identico", async () => {
    risposta = up(400, '{"error":"invalid_grant","error_description":"già a norma"}');
    const r = await chiama(); expect([r.status, await r.text()]).toEqual([400, '{"error":"invalid_grant","error_description":"già a norma"}']);
  });
  it("un guasto non è MAI invalid_grant, anche se il corpo dice altro: 5xx, 3xx, rete, tempo scaduto → 503", async () => {
    for (const s of [500, 502, 503, 504, 302]) { risposta = up(s, { error: "invalid_grant", error_code: "refresh_token_not_found" }); expect(await esito(await chiama())).toEqual([503, "temporarily_unavailable"]); }
    risposta = () => { throw new TypeError("rete"); }; expect(await esito(await chiama())).toEqual([503, "temporarily_unavailable"]);
    const lento = (_u, i) => new Promise((_, no) => i.signal.addEventListener("abort", () => no(new Error("fermo"))));
    const r = await gestisciToken(new Request("https://mcp.stageplot.it/oauth/token", { method: "POST", body: CORPO, headers: { "content-type": "application/x-www-form-urlencoded" } }), { fetch: lento, tempoMs: 20 });
    expect(await esito(r)).toEqual([503, "temporarily_unavailable"]);
  });
  it("una sola richiesta all'upstream, qualunque sia l'esito (il refresh ruota)", async () => {
    for (const f of [up(500, {}), up(429, {}), up(400, { error_code: "refresh_token_not_found" }), () => { throw new Error("rete"); }]) { calls = []; risposta = f; await chiama(); expect(calls).toHaveLength(1); }
  });
  it("429: resta 429 con Retry-After solo se è un numero", async () => {
    risposta = up(429, { error_code: "over_request_rate_limit" }, { "retry-after": "30" });
    let r = await chiama(); expect(r.headers.get("retry-after")).toBe("30"); expect(await esito(r)).toEqual([429, "temporarily_unavailable"]);
    risposta = up(429, {}, { "retry-after": "domani" }); r = await chiama(); expect(r.headers.get("retry-after")).toBeNull();
  });
  it("409 e 408 sono passeggeri (rinnovi in gara, tempo scaduto): 503, anche se il corpo dice altro", async () => {
    for (const s of [409, 408]) {
      for (const c of [{ code: s, error_code: "conflict", msg: "Too many concurrent token refresh requests" }, { error: "invalid_grant" }, ""]) {
        risposta = up(s, c); expect([s, ...await esito(await chiama())]).toEqual([s, 503, "temporarily_unavailable"]);
      }
    }
  });
  it("un 4xx con corpo non JSON viene dal gateway, non da Supabase Auth: 503, e nel log solo lo stato", async () => {
    for (const c of ["<html>segreto-finto</html>", "", "null", '"testo"']) { risposta = up(403, c); expect(await esito(await chiama())).toEqual([503, "temporarily_unavailable"]); }
    righe.length = 0; risposta = up(404, "<html>"); expect(await esito(await chiama())).toEqual([503, "temporarily_unavailable"]);
    expect(righe).toEqual(["token: errore sconosciuto 404 senza codice"]);
  });
  it("invalid_client già a norma: con Authorization diventa 401 con WWW-Authenticate e corpo identico, senza resta com'è", async () => {
    const corpo = '{"error":"invalid_client","error_description":"x"}';
    risposta = up(400, corpo);
    const a = await chiama(); expect([a.status, a.headers.get("www-authenticate"), await a.text()]).toEqual([400, null, corpo]);
    const b = await chiama({ headers: { authorization: "Basic eA==" } });
    expect([b.status, b.headers.get("www-authenticate"), await b.text(), b.headers.get("cache-control")]).toEqual([401, 'Basic realm="stageplot.it"', corpo, "no-store"]);
    risposta = up(400, '{"error":"invalid_grant"}'); const c = await chiama({ headers: { authorization: "Basic eA==" } }); expect([c.status, c.headers.get("www-authenticate")]).toEqual([400, null]);
  });
  it("validation_failed in un rinnovo (token di un altro server) → invalid_grant; nel cambio del codice resta invalid_request", async () => {
    risposta = up(400, { code: 400, error_code: "validation_failed", msg: "Invalid Refresh Token: Not Issued By This Server" });
    expect(await esito(await chiama())).toEqual([400, "invalid_grant"]);
    expect(await esito(await chiama({ body: "grant_type=authorization_code&code=finto" }))).toEqual([400, "invalid_request"]);
    expect(righe).toEqual([]);
  });
  it("access_denied (utente bloccato al cambio del codice) non è fra i codici del token: invalid_grant", async () => {
    risposta = up(400, '{"error":"access_denied","error_description":"User is banned"}');
    const r = await chiama({ body: "grant_type=authorization_code&code=finto" }); const t = await r.text();
    expect([r.status, JSON.parse(t).error, t.includes("banned")]).toEqual([400, "invalid_grant", false]);
  });
  it("altri 4xx → invalid_request; nel log solo il codice, mai corpo, token o messaggi", async () => {
    risposta = up(400, { error_code: "bad_json", msg: "x" }); expect(await esito(await chiama())).toEqual([400, "invalid_request"]); expect(righe).toEqual([]);
    risposta = up(422, { error_code: "codice_nuovo", msg: "segreto-finto" }); expect(await esito(await chiama())).toEqual([400, "invalid_request"]);
    risposta = up(400, { error_code: "finto+1 segreto-finto" }); await chiama(); risposta = up(404, {}); expect(await esito(await chiama())).toEqual([400, "invalid_request"]);
    expect(righe).toEqual(["token: errore sconosciuto 422 codice_nuovo", "token: errore sconosciuto 400 senza codice", "token: errore sconosciuto 404 senza codice"]);
  });
  it("richieste fuori forma: 405, 415, 413 senza chiamare l'upstream; OPTIONS per i client nel browser", async () => {
    expect((await worker.fetch(new Request("https://mcp.stageplot.it/oauth/token"), {})).status).toBe(405);
    expect(await esito(await chiama({ headers: { "content-type": "application/json" } }))).toEqual([415, "invalid_request"]);
    expect(await esito(await chiama({ body: "a".repeat(MAX_CORPO_TOKEN + 1) }))).toEqual([413, "invalid_request"]);
    const o = await worker.fetch(new Request("https://mcp.stageplot.it/oauth/token", { method: "OPTIONS" }), {});
    expect([o.status, o.headers.get("access-control-allow-origin")]).toEqual([204, "*"]);
    expect(calls).toHaveLength(0);
    await chiama({ body: "a".repeat(MAX_CORPO_TOKEN) }); expect(calls).toHaveLength(1);
  });
});

describe("interruttore AS_PROPRIO", () => {
  const PRM = '{"resource":"https://mcp.stageplot.it/","authorization_servers":["https://as.esempio.invalid/auth/v1"],"scopes_supported":["openid","email","profile","offline_access"],"resource_name":"stageplot.it"}';
  const leggi = (p, env) => worker.fetch(new Request("https://mcp.stageplot.it/.well-known/" + p), env);
  it("spento (o con un valore qualsiasi): documento della funzione identico al byte e nessun metadata nostro", async () => {
    risposta = up(200, PRM);
    for (const env of [{}, undefined, { AS_PROPRIO: "spento" }, { AS_PROPRIO: "true" }]) {
      expect(await (await leggi("oauth-protected-resource", env)).text()).toBe(PRM);
      expect((await leggi("oauth-authorization-server", env)).status).toBe(404);
    }
  });
  it("acceso: la risorsa indica questo Worker, l'emittente è identico alla voce, il resto del documento resta", async () => {
    risposta = up(200, PRM); const env = { AS_PROPRIO: "acceso" };
    const d = await (await leggi("oauth-protected-resource", env)).json(), m = await (await leggi("oauth-authorization-server", env)).json();
    expect(d).toEqual({ ...JSON.parse(PRM), authorization_servers: ["https://mcp.stageplot.it"], scopes_supported: ["email", "profile", "offline_access"] });
    expect(m).toEqual(METADATA_AS);
    expect(m.issuer).toBe(d.authorization_servers[0]);
    expect([m.token_endpoint, m.code_challenge_methods_supported, "jwks_uri" in m, "registration_endpoint" in m]).toEqual(["https://mcp.stageplot.it/oauth/token", ["S256"], false, false]);
  });
  it("acceso ma documento inatteso o in errore: passa l'originale", async () => {
    const env = { AS_PROPRIO: "acceso" };
    risposta = up(200, "non json"); expect(await (await leggi("oauth-protected-resource", env)).text()).toBe("non json");
    risposta = up(503, PRM); const r = await leggi("oauth-protected-resource", env); expect([r.status, await r.text()]).toEqual([503, PRM]);
  });
  it("wrangler.toml: spento di serie e niente log automatici delle richieste", async () => {
    const { readFileSync } = await import("node:fs"); const t = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
    expect(t).toMatch(/^AS_PROPRIO = "spento"$/m); expect(t).toMatch(/\[observability\.logs\]\nenabled = true\ninvocation_logs = false/);
  });
});
