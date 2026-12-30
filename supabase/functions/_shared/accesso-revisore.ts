// supabase/functions/_shared/accesso-revisore.ts
//
// Accesso del revisore (P8, 25/12/2026). Chi rivede il connettore per una directory deve poter entrare con email e password in un account
// d'ESEMPIO: nessun codice, nessuna conferma. Il sito accetta solo Google e così resta: il provider Email di Supabase Auth rimane SPENTO
// (iscrizioni, recupero password e link via email continuano a essere rifiutati da Supabase). La password la controlla questa funzione;
// se è giusta chiede un codice monouso per UN SOLO utente, indicato per id in un segreto, e la pagina di consenso ci apre la sessione.
//
//   · Interruttore: senza REVISORE_USER_ID e REVISORE_PASSWORD (almeno 20 caratteri) la funzione è SPENTA. Per spegnere: togliere REVISORE_PASSWORD.
//   · L'utente si cerca per id, mai per l'email scritta nel modulo, e deve avere SOLO l'identità «email» (creato dal pannello): un account vero
//     entra con Google, quindi non si apre nemmeno se il segreto puntasse a lui per errore.
//   · `generate_link` su un'email sconosciuta CREA l'account: per questo l'utente si legge prima e l'id si ricontrolla dopo.
//   · Tentativi contati per impronta di IP. A differenza degli altri contatori questo CHIUDE se non può contare: è una porta, non una statistica.
//     Nessun tetto globale: chiunque potrebbe esaurirlo apposta e lasciare fuori il revisore; contro i tentativi distribuiti vale la lunghezza.
//   · Stesso errore per email, password o utente non validi. Password, email, IP e codice mai nei log.
import { corsHeaders } from "./cors.ts";
import { leggiJsonLimitato } from "./corpo-limitato.ts";
import { clientIp } from "./feedback-limits.ts";
import { improntaIp, type Rpc } from "./limite-ip.ts";
import type { EnvLike } from "./service-role-key.ts";

export const MIN_PASSWORD_REVISORE = 20;
export const MAX_ORA_IP_REVISORE = 20;
export const MAX_CORPO_REVISORE = 1024;
const PREFISSO = "revisore:";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type UtenteEsempio = { id: string; email: string; identita: string[] };
export type DepsRevisore = {
  env: EnvLike;
  /** l'utente con quell'id e i nomi delle sue identità, o null */
  utente: (id: string) => Promise<UtenteEsempio | null>;
  /** il codice monouso per quell'email (Admin API: non spedisce niente) e l'id dell'utente a cui appartiene */
  codice: (email: string) => Promise<{ id: string; tokenHash: string } | null>;
  rpc: Rpc;
  log?: (m: string) => void;
};

function configurazione(env: EnvLike): { id: string; password: string } | null {
  const id = (env.get("REVISORE_USER_ID") ?? "").trim().toLowerCase();
  const password = (env.get("REVISORE_PASSWORD") ?? "").trim();
  return UUID.test(id) && password.length >= MIN_PASSWORD_REVISORE ? { id, password } : null;
}

/** Confronto a tempo costante sulle impronte (stessa lunghezza qualunque sia il testo). */
async function uguali(a: string, b: string): Promise<boolean> {
  const [x, y] = (await Promise.all([a, b].map((s) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))))).map((d) => new Uint8Array(d));
  let diverso = 0;
  for (let i = 0; i < x.length; i++) diverso |= x[i] ^ y[i];
  return diverso === 0;
}

export async function gestisciRevisore(req: Request, deps: DepsRevisore): Promise<Response> {
  const log = (m: string) => (deps.log ?? console.error)("accesso-revisore: " + m);
  const json = (b: unknown, status = 200) =>
    new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" } });
  const no = (errore: string, status: number) => json({ ok: false, errore }, status);

  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const cfg = configurazione(deps.env);
  if (req.method === "GET") return json({ ok: true, attivo: cfg !== null });
  const corpo = await leggiJsonLimitato(req, MAX_CORPO_REVISORE);
  if (req.method !== "POST") return no("metodo_non_ammesso", 405);
  if (!cfg) return no("spento", 403);
  if (corpo.troppoGrande) return no("richiesta_troppo_grande", 413);

  try {
    const ip = clientIp(req.headers);
    const sale = (deps.env.get("LANDING_IP_SALT") || deps.env.get("FEEDBACK_IP_SALT") || "").trim();
    if (!ip || !sale) { log("IP o sale assenti, tentativi non contabili: chiuso"); return no("non_disponibile", 503); }
    const colpi = await deps.rpc("landing_throttle_hit", { p_ip_hash: await improntaIp(PREFISSO, ip, sale) });
    if (colpi.error || typeof colpi.data !== "number") { log("contatore non disponibile: chiuso"); return no("non_disponibile", 503); }
    if (colpi.data > MAX_ORA_IP_REVISORE) { log("troppi tentativi da un indirizzo"); return no("troppe_richieste", 429); }

    const x = (corpo.valore ?? {}) as Record<string, unknown>;
    const email = typeof x.email === "string" ? x.email.trim().toLowerCase() : "";
    const password = typeof x.password === "string" ? x.password.trim() : "";
    if (!(await uguali(password, cfg.password))) { log("credenziali rifiutate"); return no("credenziali_non_valide", 401); }

    const u = await deps.utente(cfg.id);
    if (!u || u.id !== cfg.id || !u.email) { log("l'utente d'esempio non esiste: controllare REVISORE_USER_ID"); return no("credenziali_non_valide", 401); }
    if (!u.identita.length || u.identita.some((p) => p !== "email")) {
      log("REVISORE_USER_ID punta a un account che non è solo d'esempio: rifiutato");
      return no("credenziali_non_valide", 401);
    }
    if (email !== u.email.toLowerCase()) { log("credenziali rifiutate"); return no("credenziali_non_valide", 401); }

    const c = await deps.codice(u.email);
    if (!c || c.id !== cfg.id || !c.tokenHash) { log("codice monouso non ottenuto per l'utente d'esempio"); return no("non_disponibile", 503); }
    log("entrato");
    return json({ ok: true, token_hash: c.tokenHash });
  } catch {
    log("errore interno");   // mai il testo dell'errore: potrebbe citare l'email
    return no("non_disponibile", 503);
  }
}
