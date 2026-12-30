// P7 (28/12/2026): il cambio e il rinnovo dei token OAuth passano dal Worker, che inoltra a Supabase e traduce SOLO gli errori.
// Perché: Supabase risponde a un refresh non più valido con {"code":400,"error_code":"…"} senza il campo `error`; la regola (RFC 6749 § 5.2, chiesta dai connettori) è
// `invalid_grant`, che dice al client «ricollegati» invece di un errore generico.
// Regole: corpo inoltrato byte per byte; UNA sola richiesta (il refresh ruota: un secondo tentativo brucia il token); un guasto di Supabase non diventa MAI `invalid_grant`
// (scollegherebbe tutti); mai log di corpi, intestazioni o messaggi dell'upstream.
const SUPABASE = "https://vsodplqkuvnsdiikvmjb.supabase.co/auth/v1/oauth";
export const TOKEN_UPSTREAM = SUPABASE + "/token";
export const EMITTENTE = "https://mcp.stageplot.it";
export const MAX_CORPO_TOKEN = 16 * 1024;
export const TEMPO_TOKEN_MS = 9000;   // i client concedono 10 secondi

// Metadata del server di autorizzazione. Niente openid / jwks / userinfo: l'id_token di Supabase ha un altro `iss` e il connettore non lo usa. Solo S256.
export const METADATA_AS = {
  issuer: EMITTENTE,
  authorization_endpoint: SUPABASE + "/authorize",
  token_endpoint: EMITTENTE + "/oauth/token",
  response_types_supported: ["code"],
  response_modes_supported: ["query"],
  grant_types_supported: ["authorization_code", "refresh_token"],
  token_endpoint_auth_methods_supported: ["client_secret_basic", "client_secret_post", "none"],
  code_challenge_methods_supported: ["S256"],
  scopes_supported: ["email", "profile", "offline_access"],
};
/** L'interruttore: spento (di serie) i metadata restano quelli di oggi e i client parlano direttamente con Supabase. */
export const asProprio = (env) => Boolean(env) && env.AS_PROPRIO === "acceso";
/** I metadata della risorsa (dalla funzione) con il nostro server di autorizzazione; se il documento non è quello atteso torna null e si lascia l'originale. */
export function prmConAs(testo) {
  try {
    const d = JSON.parse(testo);
    if (!d || typeof d !== "object" || !Array.isArray(d.authorization_servers)) return null;
    return JSON.stringify({ ...d, authorization_servers: [EMITTENTE], scopes_supported: METADATA_AS.scopes_supported });
  } catch { return null; }
}

const DESCRIZIONE = {
  invalid_grant: "The connection has expired or was revoked: connect stageplot.it again.",
  invalid_client: "Client authentication failed.",
  invalid_request: "The token request is not valid.",
  temporarily_unavailable: "The sign-in service is not responding: try again shortly.",
};
// `temporarily_unavailable` nella RFC 6749 è definito per l'autorizzazione (§ 4.1.2.1), non fra i codici del token (§ 5.2): si usa lo stesso, con lo stato 503 o 429,
// perché dice «riprova» a chi legge e nessun codice del § 5.2 lo dice.
const CORS = { "access-control-allow-origin": "*" };
function errore(stato, codice, altre = {}) {
  return new Response(JSON.stringify({ error: codice, error_description: DESCRIZIONE[codice] }), { status: stato, headers: { "content-type": "application/json", "cache-control": "no-store", ...CORS, ...altre } });
}
const NON_VALIDO = new Set(["refresh_token_not_found", "refresh_token_already_used", "session_not_found", "session_expired", "user_not_found", "user_banned"]);

async function leggiCorpo(request) {
  const pezzi = []; let byte = 0;
  if (!request.body) return new Uint8Array(0);
  const lettore = request.body.getReader();
  for (;;) {
    const { done, value } = await lettore.read();
    if (done) break;
    byte += value.byteLength;
    if (byte > MAX_CORPO_TOKEN) { try { await lettore.cancel(); } catch { /* già chiuso */ } return null; }
    pezzi.push(value);
  }
  const tutto = new Uint8Array(byte); let da = 0;
  for (const p of pezzi) { tutto.set(p, da); da += p.byteLength; }
  return tutto;
}

export async function gestisciToken(request, deps) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...CORS, "access-control-allow-methods": "POST", "access-control-allow-headers": "authorization, content-type, mcp-protocol-version", "access-control-max-age": "3600" } });
  if (request.method !== "POST") return errore(405, "invalid_request", { allow: "POST, OPTIONS" });
  const tipo = (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (tipo !== "application/x-www-form-urlencoded") return errore(415, "invalid_request");
  const corpo = await leggiCorpo(request);
  if (corpo === null) return errore(413, "invalid_request");

  const headers = { "content-type": "application/x-www-form-urlencoded", accept: "application/json" };
  const credenziali = request.headers.get("authorization");
  if (credenziali) headers.authorization = credenziali;
  const freno = new AbortController(); const sveglia = setTimeout(() => freno.abort(), deps.tempoMs ?? TEMPO_TOKEN_MS);
  let stato, testo, riprova;
  try {
    const up = await deps.fetch(TOKEN_UPSTREAM, { method: "POST", headers, body: corpo, redirect: "manual", signal: freno.signal });
    stato = up.status; riprova = up.headers.get("retry-after"); testo = await up.text();
  } catch { return errore(503, "temporarily_unavailable"); } finally { clearTimeout(sveglia); }

  if (stato >= 200 && stato < 300) return new Response(testo, { status: stato, headers: { "content-type": "application/json", "cache-control": "no-store", pragma: "no-cache", ...CORS } });
  if (stato === 429) return errore(429, "temporarily_unavailable", riprova && /^[0-9]{1,6}$/.test(riprova) ? { "retry-after": riprova } : {});
  if (stato >= 500 || stato < 400) return errore(503, "temporarily_unavailable");
  let d = null; try { d = JSON.parse(testo); } catch { /* non è JSON */ }
  const nonJson = !d || typeof d !== "object";   // un 4xx così viene dal gateway, non da Supabase Auth
  // passeggeri anche questi: 409 = troppi rinnovi insieme con il database lento, 408 = tempo scaduto
  if (stato === 408 || stato === 409 || nonJson) {
    if (nonJson) deps.log?.("token: errore sconosciuto " + stato + " senza codice");
    return errore(503, "temporarily_unavailable");
  }
  const sfida = credenziali ? { "www-authenticate": 'Basic realm="stageplot.it"' } : {};
  if (d.error === "access_denied") return errore(400, "invalid_grant");   // utente bloccato: non è un codice del § 5.2
  if (typeof d.error === "string") {
    const basic = d.error === "invalid_client" && Boolean(credenziali);   // § 5.2: chi si è presentato con Authorization riceve 401 e la sfida
    return new Response(testo, { status: basic ? 401 : stato, headers: { "content-type": "application/json", "cache-control": "no-store", ...CORS, ...(basic ? sfida : {}) } });
  }
  const codice = typeof d.error_code === "string" ? d.error_code : "";
  if (NON_VALIDO.has(codice)) return errore(400, "invalid_grant");
  // in un rinnovo Supabase Auth usa validation_failed solo per «Not Issued By This Server» (tokens/service.go): quel token non vale più
  if (codice === "validation_failed" && new URLSearchParams(new TextDecoder().decode(corpo)).get("grant_type") === "refresh_token") return errore(400, "invalid_grant");
  if (codice === "invalid_credentials") return errore(401, "invalid_client", sfida);
  // sconosciuto: nel log solo il codice, e solo se ha la forma di un codice
  if (codice !== "validation_failed" && codice !== "bad_json") deps.log?.("token: errore sconosciuto " + stato + " " + (/^[a-z_]{1,60}$/.test(codice) ? codice : "senza codice"));
  return errore(400, "invalid_request");
}
