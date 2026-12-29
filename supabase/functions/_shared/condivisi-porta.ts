// supabase/functions/_shared/condivisi-porta.ts
//
// La porta del collaboratore (condivisione, lotto 1a, 29/12/2026): il giro di una richiesta a `condiviso-leggi`, senza rete né database propri, così si prova.
//
// 401  senza token, token scaduto o di un'app esterna (OAuth)
// 404  tutto il resto che non si può vedere: mai invitato, tolto, uscito, scaduto, nel Cestino, interruttore spento, concerto inesistente, codice malscritto.
//      Sempre la stessa risposta, parola per parola: chi prova non impara niente
// 429  oltre il limite per utente · 503 database o contatore che non risponde. Per la pagina valgono come «rete assente», mai come 404 (che la svuota)
import { leggiCorpoLimitato } from "./corpo-limitato.ts";
import { type DatiGrezzi, rispostaCollaboratore, segnoOpaco } from "./condivisi.ts";
import { rifiutaTokenOAuth } from "./rifiuta-token-oauth.ts";

export const CORS_CONDIVISO = {
  "Access-Control-Allow-Origin": "https://stageplot.it",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
/** Letture complete e rinfreschi («è cambiato qualcosa?», ogni 30 secondi) per UTENTE in un'ora. */
export const LETTURE_ORA = 300;
export const RINFRESCHI_ORA = 1200;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PortaDeps = {
  /** l'utente del token, verificato da Supabase Auth; null = token non valido; un'eccezione = servizio che non risponde */
  utente: (jwt: string) => Promise<string | null>;
  /** chiamata al database con la chiave di servizio */
  rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
  log?: (m: string) => void;
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_CONDIVISO, "Content-Type": "application/json", "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff" },
  });
}
const nonTrovato = () => json({ error: "non_trovato" }, 404);
const riprova = () => json({ error: "riprova" }, 503);

/** Conta una richiesta. A differenza dei limiti per IP, se il contatore non risponde si NEGA: qui ci sono dati di altri. */
async function conta(deps: PortaDeps, prefisso: string, uid: string, max: number): Promise<Response | null> {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(prefisso + uid));
  const impronta = [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
  const { data, error } = await deps.rpc("landing_throttle_hit", { p_ip_hash: impronta });
  if (error || typeof data !== "number") { (deps.log ?? console.error)("condiviso-leggi, contatore: " + (error?.message ?? "risposta inattesa")); return riprova(); }
  return data > max ? json({ error: "troppe_richieste" }, 429) : null;
}

export async function gestisciCondiviso(req: Request, deps: PortaDeps): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_CONDIVISO });
  if (req.method !== "POST") return json({ error: "metodo_non_ammesso" }, 405);
  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\b\s*/i, "").trim();
  if (!jwt) return json({ error: "non_autenticato" }, 401);   // esplicito: il guard qui sotto lascia passare chi non ha token
  const oauth = rifiutaTokenOAuth(jwt, CORS_CONDIVISO);
  if (oauth) return oauth;
  try {
    const uid = await deps.utente(jwt);
    if (!uid || !UUID.test(uid)) return json({ error: "non_autenticato" }, 401);

    const corpo = await leggiCorpoLimitato(req, 2000);
    let q: Record<string, unknown> = {};
    try { const x = JSON.parse(corpo.testo); if (x && typeof x === "object" && !Array.isArray(x)) q = x; } catch { /* corpo malscritto: come un concerto che non c'è */ }
    const segno = typeof q.segno === "string" && /^[0-9a-f]{64}$/.test(q.segno) ? q.segno : null;
    const come = q.come === undefined || q.come === null ? null : String(q.come);

    if (segno) { const no = await conta(deps, "cndr:", uid, RINFRESCHI_ORA); if (no) return no; }
    else { const no = await conta(deps, "cnd:", uid, LETTURE_ORA); if (no) return no; }
    if (typeof q.progetto !== "string" || !UUID.test(q.progetto) || (come !== null && !UUID.test(come))) return nonTrovato();
    const args = { p_uid: uid, p_progetto: q.progetto, p_come: come };

    if (segno) {   // il segno si guarda DOPO l'appartenenza: chi non c'entra riceve 404 anche con il segno giusto
      const s = await deps.rpc("cnd_segno", args);
      if (s.error) { (deps.log ?? console.error)("condiviso-leggi, segno: " + s.error.message); return riprova(); }
      if (typeof s.data !== "string") return nonTrovato();
      if (await segnoOpaco(s.data, come) === segno) return json({ segno, uguale: true });
      const no = await conta(deps, "cnd:", uid, LETTURE_ORA); if (no) return no;   // è cambiato: da qui è una lettura completa
    }
    const d = await deps.rpc("cnd_dati", args);
    if (d.error) { (deps.log ?? console.error)("condiviso-leggi, dati: " + d.error.message); return riprova(); }
    const dati = d.data as (DatiGrezzi & { ok?: unknown; segno?: unknown }) | null;
    if (!dati || dati.ok !== true || typeof dati.segno !== "string") return nonTrovato();
    return json(rispostaCollaboratore(dati, await segnoOpaco(dati.segno, come), come !== null));
  } catch (e) {
    (deps.log ?? console.error)("condiviso-leggi: " + (e instanceof Error ? e.name : "errore"));   // mai il messaggio: può contenere pezzi del concerto
    return riprova();
  }
}
