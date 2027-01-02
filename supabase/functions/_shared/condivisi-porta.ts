// supabase/functions/_shared/condivisi-porta.ts
//
// La porta del collaboratore (condivisione, lotto 1a, 29/12/2026): il giro di una richiesta a `condiviso-leggi`, senza rete né database propri, così si prova.
//
// 401  senza token, token scaduto o di un'app esterna (OAuth)
// 404  tutto il resto che non si può vedere: mai invitato, tolto, uscito, scaduto, nel Cestino, interruttore spento, concerto inesistente, codice malscritto.
//      Sempre la stessa risposta, parola per parola: chi prova non impara niente
// 429  oltre il limite per utente · 503 database o contatore che non risponde. Per la pagina valgono come «rete assente», mai come 404 (che la svuota)
import { leggiCorpoLimitato } from "./corpo-limitato.ts";
import { type DatiGrezzi, rispostaCollaboratore, segnoOpaco, titoliPerCollaboratore } from "./condivisi.ts";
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

const PARTI = ["palco", "orari", "scaletta", "nomi", "note", "pasti", "logistica"];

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
  const completa = async (d: { data: unknown; error: { message: string } | null }, come: string | null, conNascoste: boolean): Promise<Response> => {
    if (d.error) { (deps.log ?? console.error)("condiviso-leggi, dati: " + d.error.message); return riprova(); }
    const dati = d.data as (DatiGrezzi & { ok?: unknown; segno?: unknown }) | null;
    if (!dati || dati.ok !== true || typeof dati.segno !== "string") return nonTrovato();
    return json(rispostaCollaboratore(dati, await segnoOpaco(dati.segno, come), conNascoste));
  };
  try {
    const uid = await deps.utente(jwt);
    if (!uid || !UUID.test(uid)) return json({ error: "non_autenticato" }, 401);

    const corpo = await leggiCorpoLimitato(req, 2000);
    let q: Record<string, unknown> = {};
    try { const x = JSON.parse(corpo.testo); if (x && typeof x === "object" && !Array.isArray(x)) q = x; } catch { /* corpo malscritto: come un concerto che non c'è */ }
    const segno = typeof q.segno === "string" && /^[0-9a-f]{64}$/.test(q.segno) ? q.segno : null;
    const come = q.come === undefined || q.come === null ? null : String(q.come);

    /* titoli e luoghi di inviti e concerti: il database al browser non li dà, passano dallo stesso filtro della pagina. Chi non ha niente riceve elenchi vuoti */
    if (q.miei === true) {
      const no = await conta(deps, "cndr:", uid, RINFRESCHI_ORA); if (no) return no;
      const m = await deps.rpc("cnd_miei_per", { p_uid: uid });
      if (m.error) { (deps.log ?? console.error)("condiviso-leggi, elenco: " + m.error.message); return riprova(); }
      return json(titoliPerCollaboratore(m.data));
    }
    if (segno) { const no = await conta(deps, "cndr:", uid, RINFRESCHI_ORA); if (no) return no; }
    else { const no = await conta(deps, "cnd:", uid, LETTURE_ORA); if (no) return no; }
    if (typeof q.progetto !== "string" || !UUID.test(q.progetto) || (come !== null && !UUID.test(come))) return nonTrovato();
    /* «Prova come» prima dell'invito (1b): le parti scelte, senza nessun invito. Se è il titolare lo decide il database; mai insieme a un segno. Con l'invito (parti nuove a chi c'è già) la versione è la sua. */
    if (q.prova !== undefined && q.prova !== null) {
      if (segno || !Array.isArray(q.prova) || !q.prova.length || q.prova.length > PARTI.length || !q.prova.every((x) => typeof x === "string" && PARTI.includes(x))) return nonTrovato();
      /* la posizione di «Pasti» che si sta provando (0170): si passa solo se c'è, così senza resta la chiamata di prima */
      if (q.solo !== undefined && typeof q.solo !== "boolean") return nonTrovato();
      return completa(await deps.rpc("cnd_anteprima", { p_uid: uid, p_progetto: q.progetto, p_parti: q.prova, p_come: come, ...(q.solo === undefined ? {} : { p_solo: q.solo }) }), come, true);
    }
    const args = { p_uid: uid, p_progetto: q.progetto, p_come: come };

    if (segno) {   // il segno si guarda DOPO l'appartenenza: chi non c'entra riceve 404 anche con il segno giusto
      const s = await deps.rpc("cnd_segno", args);
      if (s.error) { (deps.log ?? console.error)("condiviso-leggi, segno: " + s.error.message); return riprova(); }
      if (typeof s.data !== "string") return nonTrovato();
      if (await segnoOpaco(s.data, come) === segno) return json({ segno, uguale: true });
      const no = await conta(deps, "cnd:", uid, LETTURE_ORA); if (no) return no;   // è cambiato: da qui è una lettura completa
    }
    return completa(await deps.rpc("cnd_dati", args), come, come !== null);
  } catch (e) {
    (deps.log ?? console.error)("condiviso-leggi: " + (e instanceof Error ? e.name : "errore"));   // mai il messaggio: può contenere pezzi del concerto
    return riprova();
  }
}
