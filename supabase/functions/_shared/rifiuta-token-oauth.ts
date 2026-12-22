// supabase/functions/_shared/rifiuta-token-oauth.ts
//
// Lotto O1b (22/12/2026, rilettura PR #353 § C2): un token OAuth di Supabase Auth NON ha scope, vale come una sessione intera
// (stessi `role = authenticated` e `aud = authenticated`); l'unica traccia è il claim `client_id`. Il connettore MCP è l'unico
// posto dove quel token deve valere (la funzione `mcp` lo verifica da sé). Ogni ALTRA Edge Function che accetta un JWT utente
// deve respingerlo: altrimenti un agente tratto in inganno (prompt injection) o un token trapelato potrebbe fare, da qui, tutto
// ciò che l'utente fa nell'app, comprese le funzioni che spediscono email a suo nome.
//
// Il guard decodifica il payload SENZA verificare la firma e non fa nessuna rete: può solo RIFIUTARE, mai concedere. La verifica
// resta al gateway (verify_jwt=true) e/o a `auth.getUser` sulla STESSA stringa, che nelle funzioni con verify_jwt=false viene dopo.
// I gestori `bgl-*` rifiutano solo `"oauth"` (l'illeggibile prosegue verso getUser, che dà 401 come prima); le funzioni con il
// guard nel file rifiutano anche `"illeggibile"`: la differenza è innocua. Va chiamato PRIMA di `auth.getUser(jwt)`, con il token appena letto dall'intestazione.
//   · senza credenziale (assente, vuota)         → null: il guard non risponde, la funzione fa quello che faceva
//   · chiave API nuova (`sb_publishable_…`, `sb_secret_…`) → null: non è un JWT utente e non ha `client_id`
//   · JWT con il claim `client_id` (anche vuoto) → 401 `token_oauth_non_ammesso`
//   · payload illeggibile o non-oggetto          → 401 `token_non_leggibile` (fail-closed: non si lascia passare ciò che non si capisce)
//   · JWT senza `client_id` (sessione, anon, service role) → null, invariato
// La funzione `mcp` NON lo usa (è la sola a dover accettare il token OAuth). Il test `oauth-guard-funzioni` (orchestre/test)
// fallisce se una funzione che legge un JWT utente non passa di qui.

export const CODICE_TOKEN_OAUTH = "token_oauth_non_ammesso";
export const CODICE_TOKEN_ILLEGGIBILE = "token_non_leggibile";
const MESSAGGIO_ILLEGGIBILE = "Il token di accesso non è leggibile: esci e rientra nell'app stageplot.it.";
const MESSAGGIO =
  "Questo accesso (collegamento di un'app esterna) non può usare questa funzione: vale solo per il connettore stageplot.it. " +
  "Usa l'app stageplot.it con il tuo account.";

const PREFISSI_CHIAVI_API = ["sb_publishable_", "sb_secret_"];

/** Il payload del JWT come oggetto, o null se non è leggibile (tre parti base64url, JSON, oggetto non-array). */
function payloadDa(jwt: string): Record<string, unknown> | null {
  const parti = jwt.split(".");
  if (parti.length !== 3 || !parti[1]) return null;
  try {
    let b64 = parti[1].replaceAll("-", "+").replaceAll("_", "/").replace(/=+$/, "");
    if (!/^[A-Za-z0-9+/]+$/.test(b64) || b64.length % 4 === 1) return null;
    b64 += "=".repeat((4 - (b64.length % 4)) % 4);
    const bin = atob(b64);
    const testo = new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
    const x = JSON.parse(testo);
    return x !== null && typeof x === "object" && !Array.isArray(x) ? x as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

/** Perché il token va respinto: "oauth" (ha `client_id`), "illeggibile" (non è un JWT con payload oggetto), o null = può proseguire.
 *  Assente/vuoto = null: decide la funzione, come prima. */
export function motivoRifiuto(jwt: string | null | undefined): "oauth" | "illeggibile" | null {
  const t = (jwt ?? "").trim();
  if (!t) return null;
  if (PREFISSI_CHIAVI_API.some((p) => t.startsWith(p))) return null;
  const p = payloadDa(t);
  if (!p) return "illeggibile";
  return Object.prototype.hasOwnProperty.call(p, "client_id") ? "oauth" : null;
}

/** true = il token va respinto (ha `client_id`, o non si capisce). */
export function tokenOAuthDaRifiutare(jwt: string | null | undefined): boolean {
  return motivoRifiuto(jwt) !== null;
}

/** La risposta 401 da restituire, oppure null se il token può proseguire. `intestazioni` = le CORS della funzione. */
export function rifiutaTokenOAuth(
  jwt: string | null | undefined,
  intestazioni: Record<string, string> = {},
): Response | null {
  const motivo = motivoRifiuto(jwt);
  if (!motivo) return null;
  const corpo = motivo === "oauth"
    ? { error: CODICE_TOKEN_OAUTH, messaggio: MESSAGGIO }
    : { error: CODICE_TOKEN_ILLEGGIBILE, messaggio: MESSAGGIO_ILLEGGIBILE };
  return new Response(JSON.stringify(corpo), {
    status: 401,
    headers: { ...intestazioni, "Content-Type": "application/json" },
  });
}
