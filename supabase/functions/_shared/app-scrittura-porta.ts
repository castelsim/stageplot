// supabase/functions/_shared/app-scrittura-porta.ts
//
// La porta di `app-scrivi` (31/12/2026): cambiare un orario o un pasto dall'app, senza rete né database propri, così si prova. La strada di scrittura è quella
// del sito (`spazio_modifica` "orari"), chiamata col token dell'utente: proprietà, token delle app esterne e interruttore degli orari valgono già lì.
//
//   { concerto, gesto: "ora"|"scegli"|"pasto"|"annulla", … }   (app-scrittura.ts, leggiRichiesta)
//
// 200 {esito: "salvato"|"gia_cosi", annulla?, rimasta?} · 400 richiesta · 401 senza accesso, scaduto o app esterna · 403 spento | solo_titolare
// 409 cambiato (con `adesso`) | riga_sparita · 422 sul_sito · 429 · 503 riprova (non scritto) | incerto (la scrittura è partita: non si sa).
// «annulla» manca quando non si potrebbe rimettere tutto com'era. Mai 404: per le app vuol dire «togli la copia».
import { leggiCorpoLimitato } from "./corpo-limitato.ts";
import { concertoMio } from "./app-lettura.ts";
import { conCodici, type Dove, leggiRichiesta, operazioniContrarie, preparaGesto, type Scheda } from "./app-scrittura.ts";
import { giornoCalendario, giornoOperativo } from "./mcp-eventi.ts";
import { rifiutaTokenOAuth } from "./rifiuta-token-oauth.ts";

type Rec = Record<string, unknown>;
/* dell'errore del database serve solo il codice: il messaggio può citare un valore della scheda e finirebbe nei registri */
type Esito = { data: unknown; error: { code?: string } | null };
type Chiama = (fn: string, args: Rec) => Promise<Esito>;
export type ScriviDeps = {
  /** l'utente del token, verificato da Supabase Auth; null = token non valido; un'eccezione = servizio che non risponde */
  utente: (jwt: string) => Promise<string | null>;
  /** `mcp_impostazioni.app_scrittura` = 1. Riga assente, zero o illeggibile = spento */
  acceso: () => Promise<boolean>;
  /** con la chiave di servizio: contatore e lettura del concerto */
  servizio: Chiama;
  /** col token di chi chiede: le stesse funzioni del sito */
  come: (jwt: string) => Chiama;
  adesso?: () => Date;
  log?: (m: string) => void;
};
export const APP_SCRITTURE_ORA = 200;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/* token scaduto o di un'app esterna, detto dal database: si rientra, non si riprova */
const SCADUTO = ["PGRST301", "PGRST302", "PGRST303", "PT401", "PT403"];
/* un codice del database o di PostgREST: ha risposto e la scrittura non è passata. Senza codice (rete, tempo scaduto) non si sa */
const RISPOSTO = /^([0-9A-Z]{5}|PGRST\d{3})$/;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff" } });
const errore = (error: string, status: number) => json({ error }, status);
const eRec = (x: unknown): x is Rec => typeof x === "object" && x !== null && !Array.isArray(x);
const lista = (x: unknown): Rec[] => (Array.isArray(x) ? x : []).filter(eRec);

/** il `ok:false` delle funzioni del sito → la risposta dell'app. Il loro messaggio non esce. */
function rifiuto(d: Rec): Response | null {
  switch (d.errore) {
    case "non_autenticato": return errore("non_autenticato", 401);
    case "non_trovato": return errore("solo_titolare", 403);
    case "spazi_spenti": return errore("spento", 403);
    case "versione_cambiata": return errore("cambiato", 409);
    case "testo_non_convertibile":
    case "forma_non_valida": return errore("sul_sito", 422);
    default: return null;
  }
}

/**
 * **Chi può scrivere: si decide qui e solo qui.** Oggi soltanto il proprietario: `app_leggi_per` con `p_solo` rende solo i suoi progetti, con la
 * stessa lettura di `app-leggi` (così i codici delle righe sono quelli che l'app ha davanti). Per un collaboratore che può cambiare si aggiunge qui,
 * insieme a `spazio_modifica` (che ricontrolla la proprietà col token dell'utente) e al segno «scrivi» di `app-leggi`.
 */
async function concertoScrivibile(deps: ScriviDeps, uid: string, id: string, oggi: string, calendario: string, riprova: (dove: string, e?: Esito["error"]) => Response): Promise<Rec | Response> {
  const propri = await deps.servizio("app_leggi_per", { p_uid: uid, p_dal: oggi, p_al: calendario, p_solo: id });
  if (propri.error || !eRec(propri.data) || propri.data.ok !== true) return riprova("concerto", propri.error);
  const c = lista(propri.data.concerti).find((x) => x.id === id);
  if (c) return c;
  return lista(propri.data.senza_giorno).some((x) => x.id === id) ? errore("sul_sito", 422) : errore("solo_titolare", 403);
}

export async function gestisciAppScrivi(req: Request, deps: ScriviDeps): Promise<Response> {
  const log = deps.log ?? console.error;
  const riprova = (dove: string, e?: Esito["error"]) => {
    if (e && SCADUTO.includes(e.code ?? "")) return errore("non_autenticato", 401);
    log("app-scrivi, " + dove + ": " + (e ? e.code || "senza codice" : "risposta inattesa"));
    return errore("riprova", 503);
  };
  let scrivendo = false;   // da qui in poi un guasto non vuol più dire «non salvato»
  const forse = (dove: string) => { log("app-scrivi, " + dove + ": esito non noto"); return errore("incerto", 503); };
  if (req.method !== "POST") return errore("metodo_non_ammesso", 405);
  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\b\s*/i, "").trim();
  if (!jwt) return errore("non_autenticato", 401);   // esplicito: il guard qui sotto lascia passare chi non ha token
  const oauth = rifiutaTokenOAuth(jwt);
  if (oauth) return oauth;
  try {
    const uid = await deps.utente(jwt);
    if (!uid || !UUID.test(uid)) return errore("non_autenticato", 401);
    const impronta = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("app-scrivi:" + uid)))].map((x) => x.toString(16).padStart(2, "0")).join("");
    const colpi = await deps.servizio("landing_throttle_hit", { p_ip_hash: impronta });
    if (colpi.error || typeof colpi.data !== "number") return riprova("contatore", colpi.error);
    if (colpi.data > APP_SCRITTURE_ORA) return errore("troppe_richieste", 429);
    if (!await deps.acceso()) return errore("spento", 403);

    const corpo = await leggiCorpoLimitato(req, 8000);
    if (corpo.interrotto) return riprova("corpo a metà");
    let q: ReturnType<typeof leggiRichiesta> = null;
    if (!corpo.troppoGrande) try { q = leggiRichiesta(JSON.parse(corpo.testo)); } catch { q = null; }
    if (!q) return errore("richiesta", 400);

    const ora = deps.adesso?.() ?? new Date(), oggi = giornoOperativo(ora);
    const mio = await concertoScrivibile(deps, uid, q.concerto, oggi, giornoCalendario(ora), riprova);
    if (mio instanceof Response) return mio;
    const c = mio;

    const utente = deps.come(jwt);
    /** una scrittura: una sola chiamata, tutte le righe o nessuna */
    const modifica = async (operazioni: Rec[], versione: number): Promise<{ fine: Response } | { d: Rec }> => {
      scrivendo = true;
      const r = await utente("spazio_modifica", { p_id: q!.concerto, p_spazio: "orari", p_operazioni: operazioni, p_versione: versione });
      if (r.error) return { fine: RISPOSTO.test(r.error.code ?? "") ? riprova("scrittura", r.error) : forse("scrittura") };
      if (!eRec(r.data)) return { fine: forse("scrittura") };
      return { d: r.data };
    };
    const rifiutata = (d: Rec) => rifiuto(d) ?? riprova("scrittura rifiutata");

    if (q.gesto === "annulla") {
      /* la versione è quella di dopo la nostra scrittura: se orari o pasti sono cambiati, la SQL rifiuta */
      const r = await modifica(q.operazioni, q.versione);
      if ("fine" in r) return r.fine;
      if (r.d.ok !== true) return rifiutata(r.d);
      return json({ ok: true, esito: r.d.nessun_cambiamento ? "gia_cosi" : "salvato" });
    }

    /* testo e voci della stessa versione: se non tornano, in mezzo ha scritto qualcuno. Si rilegge una volta */
    let scheda: Scheda | null = null;
    for (let giro = 0; giro < 2 && !scheda; giro++) {
      const [t, v] = await Promise.all([utente("scheda_leggi", { p_id: q.concerto }), utente("spazio_leggi", { p_id: q.concerto, p_spazio: "orari" })]);
      if (v.error || !eRec(v.data)) return riprova("orari", v.error);
      if (v.data.ok !== true) return v.data.errore === "forma_non_valida" ? errore("spento", 403) : rifiuto(v.data) ?? riprova("orari rifiutati");
      if (t.error || !eRec(t.data)) return riprova("scheda", t.error);
      if (t.data.ok !== true) return rifiuto(t.data) ?? riprova("scheda rifiutata");
      const sezioni = lista(t.data.sezioni).map((z) => ({ sezione: String(z.sezione), testo: typeof z.testo === "string" ? z.testo : "", versione: Number(z.versione) || 0 }));
      const sez = (k: string) => sezioni.find((z) => z.sezione === k), letto = eRec(c.sezioni) ? c.sezioni : {};
      const stesso = ["convocazioni", "pasti"].every((k) => (sez(k)?.testo ?? "") === String(letto[k] ?? ""));
      if (stesso && Number(v.data.versione) === (sez("convocazioni")?.versione ?? 0) + (sez("pasti")?.versione ?? 0)) scheda = { sezioni, versione: Number(v.data.versione), voci: lista(v.data.voci) };
      else if (!stesso) c.sezioni = { ...letto, convocazioni: sez("convocazioni")?.testo ?? "", pasti: sez("pasti")?.testo ?? "" };
    }
    if (!scheda) return errore("cambiato", 409);

    const dove = new Map<string, Dove>(), vista = concertoMio(c, "", oggi, false, dove);
    const piano = preparaGesto(q, vista, dove, scheda);
    if (piano.tipo === "risposta") return json(piano.corpo, piano.stato);

    /* come il foglio dell'editor: se l'altra riga del pasto non si può cambiare, si salva la propria e si dice; un pasto a parole ha un secondo tentativo */
    let ops = piano.ops, poi = piano.poi, rimasta = false;
    for (;;) {
      const scritte = conCodici(ops, piano.v, piano.g);
      const r = await modifica(scritte, scheda.versione);
      if ("fine" in r) return r.fine;
      const d = r.d;
      if (d.ok === true) {
        if (d.nessun_cambiamento) return json({ ok: true, esito: "gia_cosi" });
        const contrarie = operazioniContrarie(scritte, piano.v, piano.g);
        return json({ ok: true, esito: "salvato", ...(rimasta ? { rimasta: piano.altra } : {}), ...(contrarie ? { annulla: { versione: d.versione, operazioni: contrarie } } : {}) });
      }
      if (d.errore !== "versione_cambiata" && ops.some((o) => o.gemello === "segue")) { ops = ops.filter((o) => !o.gemello); rimasta = true; continue; }
      if (d.errore === "forma_non_valida" && poi) { ops = poi; poi = null; rimasta = false; continue; }
      return rifiutata(d);
    }
  } catch (e) {
    log("app-scrivi: " + (e instanceof Error ? e.name : "errore"));   // mai il messaggio: può contenere pezzi del concerto
    return errore(scrivendo ? "incerto" : "riprova", 503);
  }
}
