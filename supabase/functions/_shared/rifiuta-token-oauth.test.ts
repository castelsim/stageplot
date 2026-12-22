// Guard dei token OAuth (lotto O1b, 22/12/2026). Funzione pura: nessuna rete, nessun segreto.
import { assert, assertEquals } from "jsr:@std/assert@1";
import { CODICE_TOKEN_ILLEGGIBILE, CODICE_TOKEN_OAUTH, motivoRifiuto, rifiutaTokenOAuth, tokenOAuthDaRifiutare } from "./rifiuta-token-oauth.ts";

const b64 = (o: unknown) => btoa(typeof o === "string" ? o : JSON.stringify(o)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const jwt = (payload: unknown) => `${b64({ alg: "ES256", typ: "JWT" })}.${b64(payload)}.firma-finta`;

Deno.test("token di sessione (senza client_id): passa", () => {
  assertEquals(tokenOAuthDaRifiutare(jwt({ role: "authenticated", sub: "u", aud: "authenticated" })), false);
  assertEquals(rifiutaTokenOAuth(jwt({ role: "authenticated", sub: "u" })), null);
});

Deno.test("token OAuth (con client_id): rifiutato con 401 e corpo chiaro", async () => {
  const t = jwt({ role: "authenticated", sub: "u", client_id: "abc-123" });
  assertEquals(tokenOAuthDaRifiutare(t), true);
  const r = rifiutaTokenOAuth(t, { "access-control-allow-origin": "*" });
  assert(r);
  assertEquals(r.status, 401);
  assertEquals(r.headers.get("content-type"), "application/json");
  assertEquals(r.headers.get("access-control-allow-origin"), "*");
  const c = await r.json();
  assertEquals(c.error, CODICE_TOKEN_OAUTH);
  assert(typeof c.messaggio === "string" && c.messaggio.length > 20);
  assert(!JSON.stringify(c).includes("abc-123"), "il corpo non ripete il client_id");
});

Deno.test("client_id vuoto, null o non stringa: rifiutato (conta la presenza del claim)", () => {
  for (const v of ["", null, 0, false, {}]) assertEquals(tokenOAuthDaRifiutare(jwt({ role: "authenticated", client_id: v })), true, JSON.stringify(v));
});

Deno.test("anon e service role (JWT senza client_id): passano invariati", () => {
  assertEquals(tokenOAuthDaRifiutare(jwt({ iss: "supabase", role: "anon", exp: 2000000000 })), false);
  assertEquals(tokenOAuthDaRifiutare(jwt({ iss: "supabase", role: "service_role", exp: 2000000000 })), false);
});

Deno.test("chiavi API nuove (sb_publishable_ / sb_secret_) non sono JWT utente: passano", () => {
  assertEquals(tokenOAuthDaRifiutare("sb_publishable_abc123"), false);
  assertEquals(tokenOAuthDaRifiutare("sb_secret_abc123"), false);
});

Deno.test("nessuna credenziale (assente, vuota, spazi): comportamento attuale invariato, il guard non risponde", () => {
  for (const v of [undefined, null, "", "   "]) {
    assertEquals(tokenOAuthDaRifiutare(v), false);
    assertEquals(rifiutaTokenOAuth(v), null);
  }
});

Deno.test("payload malformato: rifiutato (fail-closed)", () => {
  const casi = [
    "abc",                                   // non è un JWT
    "a.b",                                   // due parti
    "a.b.c.d",                               // quattro parti
    `${b64({})}..firma`,                     // payload vuoto
    `${b64({})}.!!!non-base64!!!.firma`,     // base64 non valido
    `${b64({})}.${b64("non json")}.firma`,   // non è JSON
    `${b64({})}.${b64("[1,2]")}.firma`,      // JSON ma array
    `${b64({})}.${b64("null")}.firma`,       // JSON null
    `${b64({})}.${b64("\"stringa\"")}.firma`, // JSON stringa
  ];
  for (const t of casi) {
    assertEquals(tokenOAuthDaRifiutare(t), true, t);
    assertEquals(motivoRifiuto(t), "illeggibile", t);
  }
});

Deno.test("illeggibile: 401 con codice proprio (non finge di essere un token OAuth)", async () => {
  const r = rifiutaTokenOAuth("non-un-jwt");
  assert(r);
  assertEquals(r.status, 401);
  assertEquals((await r.json()).error, CODICE_TOKEN_ILLEGGIBILE);
  assertEquals(motivoRifiuto(jwt({ client_id: "x" })), "oauth");
  assertEquals(motivoRifiuto(jwt({ role: "authenticated" })), null);
});

Deno.test("base64url con e senza padding, con caratteri non ASCII nel payload", () => {
  const p = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify({ role: "authenticated", nome: "Càrlo ♪" })))).replaceAll("+", "-").replaceAll("/", "_");
  assertEquals(tokenOAuthDaRifiutare(`${b64({})}.${p}.f`), false);
  assertEquals(tokenOAuthDaRifiutare(`${b64({})}.${p}==.f`), false);
  const q = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify({ client_id: "x", nome: "♪" })))).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  assertEquals(tokenOAuthDaRifiutare(`${b64({})}.${q}.f`), true);
});

Deno.test("il claim va cercato come chiave propria, non come testo: un valore che contiene la parola non basta", () => {
  assertEquals(tokenOAuthDaRifiutare(jwt({ role: "authenticated", note: "client_id" })), false);
  assertEquals(tokenOAuthDaRifiutare(jwt({ role: "authenticated", app_metadata: { client_id: "x" } })), false, "solo il claim di primo livello è quello di Supabase");
});
