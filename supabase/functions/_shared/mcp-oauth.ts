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
// dal flusso OAuth a uno dei nostri client (preregistrati, DCR spenta). Il resto lo fa il database: gli strumenti lavorano come l'UTENTE,
// sotto RLS, mai con la service role.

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
/** La parte del client Supabase che serve a leggere la propria riga di `mcp_abilitati` (sotto RLS, col token dell'utente). */
export type ClienteSelect = {
  from: (t: string) => {
    select: (c: string) => { eq: (k: string, v: string) => { maybeSingle: () => PromiseLike<{ data: { user_id?: unknown } | null; error: unknown }> } };
  };
};
/** L'account è abilitato solo se la riga letta è la SUA: un errore lancia (503), una riga di un altro uid non vale. */
export async function utenteAbilitato(cliente: ClienteSelect, uid: string): Promise<boolean> {
  const { data, error } = await cliente.from("mcp_abilitati").select("user_id").eq("user_id", uid).maybeSingle();
  if (error) throw new Error("db");
  return data?.user_id === uid;
}

// ───────────────────────────────────────────────────────────────────────────────── scrivere come l'utente (sotto RLS)
/** La parte del client Supabase che serve: `from(t).insert(r).select(c).single()`. Il client è creato con il token DELL'UTENTE e la chiave pubblica. */
export type ClienteInsert = {
  from: (t: string) => {
    insert: (riga: Record<string, unknown>) => {
      select: (c: string) => { single: () => PromiseLike<{ data: { id?: unknown; updated_at?: unknown } | null; error: { code?: string } | null }> };
    };
  };
};
export type EsitoCrea = { ok?: boolean; errore?: string; id?: string; titolo?: string; aggiornato_il?: string };

/** Le stesse regole di `mcp_crea_progetto` (0101), applicate fuori dal database: titolo, forma del documento, dimensione. Il tetto dei 500
 *  progetti lo fa il trigger `stageplot_projects_quota` (0071), che per il ruolo `authenticated` scatta da solo. */
export function controllaPerInsert(titolo: string, documento: unknown): string | null {
  const t = (titolo ?? "").trim();
  if (!t || t.length > 120 || /\p{Cc}/u.test(t)) return "titolo_non_valido";
  const d = documento as { _doc?: unknown; variants?: unknown } | null;
  if (!d || typeof d !== "object" || Array.isArray(d) || d._doc !== 1 || !Array.isArray(d.variants) || d.variants.length < 1 || d.variants.length > 20) return "documento_non_valido";
  if (new TextEncoder().encode(JSON.stringify(documento)).length > 2 * 1024 * 1024) return "documento_troppo_grande";
  return null;
}

/** Inserisce il progetto nell'account `uid` (quello del token verificato: mai altro) con il client dell'utente. La RLS («auth.uid() = user_id»)
 *  è la seconda difesa: anche se `uid` fosse sbagliato, il database rifiuta. Gli errori si riportano per codice, mai per messaggio. */
export async function creaProgettoUtente(cliente: ClienteInsert, uid: string, titolo: string, documento: unknown): Promise<EsitoCrea> {
  const rifiuto = controllaPerInsert(titolo, documento);
  if (rifiuto) return { ok: false, errore: rifiuto };
  const v = (documento as { _v?: unknown })._v;
  const { data, error } = await cliente.from("stageplot_projects")
    .insert({ user_id: uid, schema_version: typeof v === "number" && Number.isInteger(v) ? v : 5, title: titolo.trim(), data: documento })
    .select("id,updated_at").single();
  if (error) {
    const c = error.code ?? "";
    if (c === "54000") return { ok: false, errore: "troppi_progetti" };               // trigger dei 500 progetti
    if (c === "23514") return { ok: false, errore: "documento_troppo_grande" };       // vincoli di dimensione della tabella
    if (c.startsWith("PGRST3")) return { ok: false, errore: "chiave_non_valida" };   // JWT scaduto o rifiutato dall'API (PGRST301/303); l'RLS (42501) è un errore del servizio, non del token
    throw new Error("db");
  }
  if (!data || typeof data.id !== "string") throw new Error("db");
  return { ok: true, id: data.id, titolo: titolo.trim(), aggiornato_il: typeof data.updated_at === "string" ? data.updated_at : undefined };
}
