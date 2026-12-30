// supabase/functions/_shared/mcp-oauth.ts
//
// SERVER MCP di stageplot.it, lotto O1 (22/12/2026) — l'ingresso con TOKEN UTENTE (OAuth 2.1 di Supabase Auth), accanto alla chiave `spk_…`.
// Modulo puro: niente rete né segreti, la rete (JWKS, Auth, database) arriva iniettata, così si prova con `deno test`.
//
// PERCHÉ A MANO E NON `@supabase/server`. La verifica sono 60 righe di WebCrypto (nessuna dipendenza nuova nel `deno.lock`, nessun
// percorso dei metadata imposto alla radice di `supabase.co`, dove una Edge Function non può servire nulla).
//
// COSA SI VERIFICA (piano OAUTH_PIANO.md § c). I token OAuth di Supabase hanno `aud = authenticated`, NON l'URL del nostro server, e non
// hanno scope. La specifica MCP chiede di verificare che il token sia destinato al server «o altrimenti» che il server sia il destinatario
// previsto: la verifica «altrimenti» è: firma ES256 dal JWKS del progetto, `iss`, `aud`, `exp`, `role`, `sub` e soprattutto `client_id`
// PRESENTE e FRA I CLIENT AMMESSI. Un normale token di sessione del browser non ha `client_id` e non vale: vale solo un token emesso
// dal flusso OAuth a uno dei nostri client (preregistrati, DCR spenta). Il resto lo fa il database: gli strumenti lavorano come l'UTENTE
// (`auth.uid()` del token), solo attraverso 4 RPC (migrazione 0104, O3), mai con la service role e mai su una tabella.

/** URL esatto del server MCP, come lo vedono i client (Worker Cloudflare `mcp.stageplot.it`, decisione di Simone 21/12/2026).
 *  Il campo `resource` dei metadata (RFC 9728 §3.3) DEVE coincidere con questa stringa. */
export const RISORSA_MCP = "https://mcp.stageplot.it/";
export const PERCORSO_METADATA = "/.well-known/oauth-protected-resource";
/** Dove il 401 manda il client a leggere i metadata (RFC 9728 §5.1). */
export const URL_METADATA = RISORSA_MCP.replace(/\/$/, "") + PERCORSO_METADATA;
/** Scope che i client possono chiedere. Supabase non ne impone per tabella: il token vale come una sessione, limitato dai client ammessi. [DA VERIFICARE in O4: offline_access] */
export const SCOPES_SUPPORTATI = ["openid", "email", "profile", "offline_access"];

export type Identita = { uid: string; clientId: string };
export type EsitoToken = ({ ok: true } & Identita) | { ok: false; motivo: string };
/** Una chiave pubblica del JWKS. */
export type ChiaveJwk = JsonWebKey & { kid?: string };
export type ConfigVerifica = {
  /** `https://<ref>.supabase.co/auth/v1` */
  issuer: string;
  /** client OAuth ammessi (variabile di configurazione non segreta); vuoto = nessun token utente vale */
  clientIdAmmessi: readonly string[];
  /** la chiave pubblica con questo `kid`, o null; può lanciare se il JWKS non è raggiungibile */
  chiave: (kid: string) => Promise<ChiaveJwk | null>;
  /** secondi Unix */
  adesso?: () => number;
};

const PARTE = /^[A-Za-z0-9_-]+$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_TOKEN = 6000;
/** Forma di un JWT (tre parti base64url): serve a smistare, non a fidarsi. */
export const FORMA_JWT = /^[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}$/;

function daBase64Url(s: string): Uint8Array<ArrayBuffer> {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "="));
  const u = new Uint8Array(new ArrayBuffer(b.length));
  for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
  return u;
}
function json(parte: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(new TextDecoder().decode(daBase64Url(parte)));
    return v && typeof v === "object" && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

/** Verifica un token utente. NON lancia per un token sbagliato (esito `ok:false` con un motivo breve, mai il contenuto del token);
 *  lancia solo se `cfg.chiave` lancia (JWKS non raggiungibile): il chiamante risponde 503, non 401. */
export async function verificaTokenUtente(token: string, cfg: ConfigVerifica): Promise<EsitoToken> {
  const no = (motivo: string): EsitoToken => ({ ok: false, motivo });
  if (typeof token !== "string" || token.length > MAX_TOKEN) return no("forma");
  const parti = token.split(".");
  if (parti.length !== 3 || !parti.every((p) => PARTE.test(p))) return no("forma");
  const [pi, pp, ps] = parti;
  const intestazione = json(pi);
  const claims = json(pp);
  if (!intestazione || !claims) return no("forma");
  if (intestazione.alg !== "ES256") return no("alg");          // mai «none», mai HS256
  if (typeof intestazione.kid !== "string" || !intestazione.kid) return no("kid");

  const jwk = await cfg.chiave(intestazione.kid);
  if (!jwk) return no("kid");
  try {
    const chiave = await crypto.subtle.importKey("jwk", { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, ext: true }, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    const firma = daBase64Url(ps);
    if (firma.length !== 64) return no("firma");
    const buono = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, chiave, firma, new TextEncoder().encode(pi + "." + pp) as Uint8Array<ArrayBuffer>);
    if (!buono) return no("firma");
  } catch {
    return no("firma");
  }

  // da qui il contenuto è autentico: si controlla che sia per noi
  if (claims.iss !== cfg.issuer) return no("iss");
  const aud = claims.aud;
  if (!(aud === "authenticated" || (Array.isArray(aud) && aud.includes("authenticated")))) return no("aud");
  const ora = (cfg.adesso ?? (() => Math.floor(Date.now() / 1000)))();
  if (typeof claims.exp !== "number" || !(claims.exp > ora)) return no("exp");
  if (claims.nbf !== undefined && (typeof claims.nbf !== "number" || claims.nbf > ora + 30)) return no("nbf");
  if (claims.role !== "authenticated") return no("ruolo");
  if (typeof claims.sub !== "string" || !UUID.test(claims.sub)) return no("sub");
  // il controllo che distingue un token OAuth da una sessione del browser (che non ha `client_id`) e un client nostro da uno sconosciuto
  if (typeof claims.client_id !== "string" || !claims.client_id) return no("client_id_assente");
  if (!cfg.clientIdAmmessi.includes(claims.client_id)) return no("client_id_non_ammesso");
  return { ok: true, uid: claims.sub.toLowerCase(), clientId: claims.client_id };
}

/** JWKS con cache: ricarica dopo `ttlMs` (sotto i 10 minuti della guida Supabase) e, se arriva un `kid` sconosciuto, al massimo una volta ogni
 *  `riprovaMs` (rotazione delle chiavi). Se la ricarica fallisce si usa la copia vecchia solo fino a 10 minuti, poi si lancia. */
export function fornitoreJwks(
  carica: () => Promise<{ keys: ChiaveJwk[] }>,
  opz: { ttlMs?: number; riprovaMs?: number; adesso?: () => number } = {},
): (kid: string) => Promise<ChiaveJwk | null> {
  const ttl = opz.ttlMs ?? 5 * 60_000, riprova = opz.riprovaMs ?? 60_000, adesso = opz.adesso ?? Date.now;
  const MAX_VECCHIA = 10 * 60_000;
  let chiavi: ChiaveJwk[] | null = null, caricataIl = 0, ultimoTentativo = 0;
  let inCorso: Promise<void> | null = null;
  const ricarica = () => {
    if (!inCorso) {
      ultimoTentativo = adesso();
      inCorso = carica().then((j) => {
        if (!Array.isArray(j?.keys)) throw new Error("jwks");
        chiavi = j.keys; caricataIl = adesso();
      }).catch((e) => {
        if (!chiavi || adesso() - caricataIl > MAX_VECCHIA) throw e;
      }).finally(() => { inCorso = null; });
    }
    return inCorso;
  };
  return async (kid) => {
    if (!chiavi || adesso() - caricataIl > ttl) await ricarica();
    let k = chiavi?.find((x) => x.kid === kid) ?? null;
    if (!k && adesso() - ultimoTentativo > riprova) {   // chiave sconosciuta: forse ruotata
      await ricarica();
      k = chiavi?.find((x) => x.kid === kid) ?? null;
    }
    return k;
  };
}

/** I metadata della risorsa protetta (RFC 9728). `resource` è l'URL del server, identico a quello che i client usano. */
export function metadataRisorsa(authServer: string) {
  return {
    resource: RISORSA_MCP,
    authorization_servers: [authServer],
    scopes_supported: SCOPES_SUPPORTATI,
    resource_name: "stageplot.it",
    bearer_methods_supported: ["header"],
  };
}

/** Il valore dell'intestazione `WWW-Authenticate` dei 401. */
export const SFIDA_401 = `Bearer resource_metadata="${URL_METADATA}"`;
/** Credenziale presente ma respinta (token scaduto, revocato, non nostro): RFC 6750 §3 vuole `error="invalid_token"`; il client capisce che deve rifare il login. */
export const SFIDA_401_TOKEN = `Bearer error="invalid_token", resource_metadata="${URL_METADATA}"`;
/** Chiave `spk_…` respinta: `invalid_token` ma SENZA `resource_metadata`, così un client con chiave sbagliata non avvia il flusso OAuth. */
export const SFIDA_401_CHIAVE = 'Bearer error="invalid_token"';

// ───────────────────────────────────────────────────────────────────────────────── logica di sicurezza di `mcp/index.ts`, con rete e database iniettati
/** Che cosa dice il server Auth (`GET /auth/v1/user`) della sessione del token: 200 viva; 401/403 chiusa o revocata; ogni altro stato è un guasto (lancia → 503, mai «viva» per sbaglio). */
export function sessioneVivaDaStato(status: number): boolean {
  if (status === 200) return true;
  if (status === 401 || status === 403) return false;
  throw new Error("auth");
}
/** Chiede al server Auth se la sessione del token esiste ancora: una revoca da «App collegate» vale subito, non alla scadenza del JWT. */
export async function sessioneViva(
  fetchFn: (url: string, init: RequestInit) => Promise<{ status: number; body?: { cancel: () => Promise<void> } | null }>,
  authServer: string, chiavePubblica: string, token: string,
): Promise<boolean> {
  const r = await fetchFn(authServer + "/user", { headers: { Authorization: "Bearer " + token, apikey: chiavePubblica }, signal: AbortSignal.timeout(5000) });
  await r.body?.cancel();
  return sessioneVivaDaStato(r.status);
}
/** `MCP_OAUTH_CLIENT_IDS`: elenco separato da virgole; spazi e voci vuote si scartano; vuota o assente = nessun client ammesso. */
export function leggiClientAmmessi(valore: string | undefined | null): string[] {
  return (valore ?? "").split(",").map((x) => x.trim()).filter(Boolean);
}
// ───────────────────────────────────────────────────────────────────────────────── il database come l'utente: SOLO le 4 RPC ammesse (migrazione 0104, O3)
// Il token OAuth non apre nessuna tabella: il cancello di PostgREST (`sicurezza.oauth_cancello`) lascia passare soltanto `POST /rpc/mcp_utente_abilitato|crea|elenco|leggi`.
// Qui NON si usa mai `.from(tabella)`: un test (`rls-difese-oauth`, caso 10) legge questo file e fallisce se compare, o se un nome qui sotto non è nella lista del cancello.
// L'account è quello del TOKEN (`auth.uid()` dentro la RPC); nessuna di queste funzioni passa un `user_id`.

/** La parte del client Supabase che serve: `rpc(nome, argomenti)`. Il client è creato con il token DELL'UTENTE e la chiave pubblica. */
export type ClienteRpc = {
  rpc: (nome: string, argomenti?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string } | null }>;
};
export type EsitoCrea = { ok?: boolean; errore?: string; id?: string; titolo?: string; aggiornato_il?: string };
/** Il json che rispondono le RPC (`{ok, errore, …}`): la funzione `mcp` lo restringe al tipo di ogni strumento. */
export type EsitoGenerico = { ok?: boolean; errore?: string; [campo: string]: unknown };

/** L'esito di una RPC del token. Gli errori del database si riportano per codice, mai per messaggio. PGRST301/303 = il JWT non vale per l'API (scaduto, rifiutato): token da rifare
 *  (401). Ogni altro errore, risposta non-oggetto o `403 PT403` del cancello (una RPC ammessa che non passa è un guasto nostro) lancia: la funzione risponde 503, mai «token sbagliato».
 *  `non_autenticato` e `solo_oauth` (il token non ha `sub` o `client_id`: la funzione li aveva già verificati) valgono come token da rifare. */
function esitoRpc(r: { data: unknown; error: { code?: string } | null }): EsitoGenerico {
  if (r.error) {
    const c = r.error.code ?? "";
    if (c === "PGRST301" || c === "PGRST303") return { ok: false, errore: "chiave_non_valida" };
    throw new Error("db");
  }
  const d = r.data;
  if (!d || typeof d !== "object" || Array.isArray(d) || typeof (d as EsitoGenerico).ok !== "boolean") throw new Error("db");
  const e = (d as EsitoGenerico).errore;
  if (e === "non_autenticato" || e === "solo_oauth") return { ok: false, errore: "chiave_non_valida" };
  return d as EsitoGenerico;
}

/** L'account del token può usare il connettore (sessione viva e non in `mcp_bloccati`)? La RPC risponde un booleano: solo `true` vale; un errore lancia (503). */
export async function utenteAbilitato(cliente: ClienteRpc): Promise<boolean> {
  const { data, error } = await cliente.rpc("mcp_utente_abilitato", {});
  if (error) throw new Error("db");
  return data === true;
}
/** Crea il progetto nell'account del token. Titolo, forma del documento, dimensione, tetto di 500 progetti e frequenza li controlla la RPC (stesse regole della chiave). */
export async function creaProgettoUtente(cliente: ClienteRpc, titolo: string, documento: unknown): Promise<EsitoCrea> {
  const r = esitoRpc(await cliente.rpc("mcp_utente_crea", { p_titolo: titolo, p_data: documento }));
  if (r.ok === true && typeof r.id !== "string") throw new Error("db");
  return r as EsitoCrea;
}
/** gli argomenti della RPC dell'elenco: la ricerca sempre; finestra e cursore (0119) solo se chiesti, così la chiamata di prima resta identica */
export function argomentiElenco(cerca: string | null, opz?: { dal?: string; al?: string; cursore?: string }): Record<string, string | null> {
  return { p_cerca: cerca, ...(opz?.dal ? { p_dal: opz.dal } : {}), ...(opz?.al ? { p_al: opz.al } : {}), ...(opz?.cursore ? { p_cursore: opz.cursore } : {}) };
}
export async function elencoUtente(cliente: ClienteRpc, cerca: string | null, opz?: { dal?: string; al?: string; cursore?: string }): Promise<EsitoGenerico> {
  return esitoRpc(await cliente.rpc("mcp_utente_elenco", argomentiElenco(cerca, opz)));
}
export async function leggiUtente(cliente: ClienteRpc, id: string): Promise<EsitoGenerico> {
  return esitoRpc(await cliente.rpc("mcp_utente_leggi", { p_id: id }));
}
/** L2e: link vivo (crea | leggi | revoca | rigenera) nell'account del token; tetti (3 per progetto, 20 per account), proprietà e Cestino li controlla la RPC */
export async function linkVivoUtente(cliente: ClienteRpc, id: string, azione: string, scena: string | null): Promise<EsitoGenerico> {
  return esitoRpc(await cliente.rpc("mcp_utente_link_vivo", { p_id: id, p_azione: azione, p_scena: scena }));
}

/** Q7 (0143): sposta nel Cestino un progetto creato dal connettore (24 ore, mai toccato dall'editor); le condizioni le controlla la RPC con l'account del token */
export async function cestinaProgettoUtente(cliente: ClienteRpc, id: string): Promise<EsitoGenerico> {
  return esitoRpc(await cliente.rpc("mcp_utente_cestina_progetto", { p_id: id }));
}

/** Scheda evento (0116): le sei RPC ammesse del token. Stesse regole della chiave; l'account è quello del token. */
export async function schedaLeggiUtente(cliente: ClienteRpc, a: Record<string, unknown>): Promise<EsitoGenerico> {
  return esitoRpc(await cliente.rpc("mcp_utente_scheda_leggi", a));
}
export async function schedaAggiornaUtente(cliente: ClienteRpc, a: Record<string, unknown>): Promise<EsitoGenerico> {
  return esitoRpc(await cliente.rpc("mcp_utente_scheda_aggiorna", a));
}
export async function schedaNotaUtente(cliente: ClienteRpc, a: Record<string, unknown>): Promise<EsitoGenerico> {
  return esitoRpc(await cliente.rpc("mcp_utente_scheda_nota", a));
}
export async function schedaCronologiaUtente(cliente: ClienteRpc, a: Record<string, unknown>): Promise<EsitoGenerico> {
  return esitoRpc(await cliente.rpc("mcp_utente_scheda_cronologia", a));
}
export async function schedaRipristinaUtente(cliente: ClienteRpc, a: Record<string, unknown>): Promise<EsitoGenerico> {
  return esitoRpc(await cliente.rpc("mcp_utente_scheda_ripristina", a));
}
export async function schedaCercaUtente(cliente: ClienteRpc, a: Record<string, unknown>): Promise<EsitoGenerico> {
  return esitoRpc(await cliente.rpc("mcp_utente_scheda_cerca", a));
}
/** N8-2 (0125): gli spazi dedicati (scaletta, organico) con il token. Stesse regole della chiave; l'account è quello del token. */
export async function spazioLeggiUtente(cliente: ClienteRpc, a: Record<string, unknown>): Promise<EsitoGenerico> {
  return esitoRpc(await cliente.rpc("mcp_utente_spazio_leggi", a));
}
export async function spazioModificaUtente(cliente: ClienteRpc, a: Record<string, unknown>): Promise<EsitoGenerico> {
  return esitoRpc(await cliente.rpc("mcp_utente_spazio_modifica", a));
}
/** E1 (0127): la cronologia del palco con il token. Stesse regole della chiave; l'account è quello del token. */
export async function palcoCronologiaUtente(cliente: ClienteRpc, a: Record<string, unknown>): Promise<EsitoGenerico> {
  return esitoRpc(await cliente.rpc("mcp_utente_palco_cronologia", a));
}
/** Lotto D (0146/0149/0150): le porte del palco con il token. I nomi stanno scritti per intero (la prova O3 (10) li confronta con l'elenco ammesso); il client non ne sceglie mai uno. */
const PORTE_PALCO = {
  stato: (c: ClienteRpc, a: Record<string, unknown>) => c.rpc("mcp_utente_palco_stato", a),
  leggi: (c: ClienteRpc, a: Record<string, unknown>) => c.rpc("mcp_utente_palco_leggi", a),
  scrivi: (c: ClienteRpc, a: Record<string, unknown>) => c.rpc("mcp_utente_palco_scrivi", a),
  annulla: (c: ClienteRpc, a: Record<string, unknown>) => c.rpc("mcp_utente_palco_annulla", a),
  esportata: (c: ClienteRpc, a: Record<string, unknown>) => c.rpc("mcp_utente_palco_esportata", a),
};
export async function palcoUtente(cliente: ClienteRpc, fn: keyof typeof PORTE_PALCO | "cronologia", a: Record<string, unknown>): Promise<EsitoGenerico> {
  if (fn === "cronologia") return await palcoCronologiaUtente(cliente, a);
  return esitoRpc(await PORTE_PALCO[fn](cliente, a));
}
/** Q3 (0121): prossimi eventi con il token. Stesse regole della chiave; l'account è quello del token; le date della finestra le dà il server TS (il database non legge l'orologio). */
export async function prossimiEventiUtente(cliente: ClienteRpc, a: Record<string, unknown>): Promise<EsitoGenerico> {
  return esitoRpc(await cliente.rpc("mcp_utente_prossimi_eventi", a));
}

/** L9a (0129): «cosa manca per un evento» con il token. Stesse regole della chiave; l'account è quello del token; la finestra di date la dà il server TS. */
export async function controllaEventoUtente(cliente: ClienteRpc, a: Record<string, unknown>): Promise<EsitoGenerico> {
  return esitoRpc(await cliente.rpc("mcp_utente_controlla_evento", a));
}
