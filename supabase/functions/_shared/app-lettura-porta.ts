// supabase/functions/_shared/app-lettura-porta.ts
//
// La porta delle app (30/12/2026): il giro di una richiesta ad `app-leggi`, senza rete né database propri, così si prova.
//
//   {}                       i concerti da ieri ai prossimi 60 giorni, propri e condivisi
//   {concerto: "<id>"}       uno solo
//   … segno: "<l'ultimo>"    se non è cambiato niente, risposta corta
//
// Legge e basta. I concerti propri vengono da `app_leggi_per`, quelli altrui da `cnd_miei_per` e `cnd_dati`: la stessa appartenenza e lo stesso filtro della pagina condivisa.
// 401 senza accesso, scaduto o di un'app esterna (OAuth) · 404 tutto ciò che non si può vedere, sempre uguale · 429 troppe richieste · 503 non risponde: mai come 404, che svuota la copia.
import { leggiCorpoLimitato } from "./corpo-limitato.ts";
import { type DatiGrezzi, rispostaCollaboratore, titoliPerCollaboratore } from "./condivisi.ts";
import { APP_MINIMA, concertoCondiviso, concertoMio, CONTRATTO, isoSecondi, ORE_COPIA, segnoApp } from "./app-lettura.ts";
import { giornoCalendario, giornoOperativo, sommaGiorni } from "./mcp-eventi.ts";
import { rifiutaTokenOAuth } from "./rifiuta-token-oauth.ts";

type Rec = Record<string, unknown>;
/* Dell'errore del database alla porta serve solo il codice: il messaggio può citare un valore («invalid input syntax…: "…"») e finirebbe nei registri. */
type Esito = { data: unknown; error: { code?: string } | null };
export type AppDeps = {
  /** l'utente del token, verificato da Supabase Auth; null = token non valido; un'eccezione = servizio che non risponde */
  utente: (jwt: string) => Promise<string | null>;
  rpc: (fn: string, args: Rec) => Promise<Esito>;
  /** questo account può cambiare orari e pasti dall'app (`app-scrivi` acceso e orari a righe attivi per lui). Assente o rotto = no */
  scrive?: (jwt: string) => Promise<boolean>;
  adesso?: () => Date;
  log?: (m: string) => void;
};
export const APP_LETTURE_ORA = 300;
export const APP_GIORNI = 60;
/** Concerti condivisi letti in una volta: ognuno è una lettura intera del database. Gli altri si dicono (`incompleto`). */
export const APP_CONDIVISI = 20;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// niente intestazioni CORS: la usano le app, non una pagina. Un sito qualunque non può leggere la risposta
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff" } });
const nonTrovato = () => json({ error: "non_trovato" }, 404);
const eRec = (x: unknown): x is Rec => typeof x === "object" && x !== null && !Array.isArray(x);
const lista = (x: unknown): Rec[] => (Array.isArray(x) ? x : []).filter(eRec);

export async function gestisciAppLeggi(req: Request, deps: AppDeps): Promise<Response> {
  const log = deps.log ?? console.error, codice = (e: { code?: string }) => e.code || "senza codice";
  const riprova = (dove: string, e?: Esito["error"]) => { log("app-leggi, " + dove + ": " + (e ? codice(e) : "risposta inattesa")); return json({ error: "riprova" }, 503); };
  if (req.method !== "POST") return json({ error: "metodo_non_ammesso" }, 405);
  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\b\s*/i, "").trim();
  if (!jwt) return json({ error: "non_autenticato" }, 401);   // esplicito: il guard qui sotto lascia passare chi non ha token
  const oauth = rifiutaTokenOAuth(jwt);
  if (oauth) return oauth;
  try {
    const uid = await deps.utente(jwt);
    if (!uid || !UUID.test(uid)) return json({ error: "non_autenticato" }, 401);
    const impronta = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("app:" + uid)))].map((x) => x.toString(16).padStart(2, "0")).join("");
    const colpi = await deps.rpc("landing_throttle_hit", { p_ip_hash: impronta });
    if (colpi.error || typeof colpi.data !== "number") return riprova("contatore", colpi.error);   // se il contatore non risponde si nega
    if (colpi.data > APP_LETTURE_ORA) return json({ error: "troppe_richieste" }, 429);

    const corpo = await leggiCorpoLimitato(req, 2000);
    if (corpo.troppoGrande) return nonTrovato();
    if (corpo.interrotto) return riprova("corpo a metà");   // non è una richiesta vuota
    let q: Rec = {};
    if (corpo.testo.trim()) { try { const x = JSON.parse(corpo.testo); if (!eRec(x)) return nonTrovato(); q = x; } catch { return nonTrovato(); } }
    const solo = q.concerto === undefined || q.concerto === null ? null : typeof q.concerto === "string" && UUID.test(q.concerto) ? q.concerto.toLowerCase() : "";
    if (solo === "") return nonTrovato();
    const segnoSuo = typeof q.segno === "string" && /^[0-9a-f]{64}$/.test(q.segno) ? q.segno : null;

    const ora = deps.adesso?.() ?? new Date(), oggi = giornoOperativo(ora), dal = sommaGiorni(oggi, -1), al = sommaGiorni(giornoCalendario(ora), APP_GIORNI);
    const scade = isoSecondi(ora.getTime() + ORE_COPIA * 3600_000);
    let concerti: Rec[] = [], senzaGiorno: Rec[] = [], incompleto = false;

    const [propri, elenco] = await Promise.all([deps.rpc("app_leggi_per", { p_uid: uid, p_dal: dal, p_al: al, p_solo: solo }), solo ? null : deps.rpc("cnd_miei_per", { p_uid: uid })]);
    if (propri.error || !eRec(propri.data) || propri.data.ok !== true) return riprova("propri", propri.error);
    if (elenco && (elenco.error || !eRec(elenco.data) || elenco.data.ok !== true)) return riprova("condivisi", elenco.error);
    const propriDati = propri.data;
    const titolare = eRec(propri.data.titolare) && typeof propri.data.titolare.nome === "string" ? propri.data.titolare.nome : "";
    concerti = lista(propri.data.concerti).map((c) => concertoMio(c, titolare, oggi, propriDati.condivisi === true));
    senzaGiorno = lista(propri.data.senza_giorno).map((c) => ({ id: String(c.id), titolo: String(c.titolo ?? "").replace(/\s+/g, " ").trim().slice(0, 200) || "Concerto", mio: true, motivo: c.due_date === true ? "dueDate" : "manca" }));
    incompleto = propri.data.in_piu === true;
    /* solo sui propri, e solo se sì: a scrittura spenta la risposta è identica a prima, `segno` compreso */
    if (concerti.length && deps.scrive && await deps.scrive(jwt).catch(() => false)) concerti = concerti.map((c) => ({ ...c, scrivi: true }));

    // ───── concerti altrui: prima quali, poi uno per uno dalla stessa porta della pagina condivisa
    let altrui: string[] = [];
    if (solo) { if (!concerti.length && !senzaGiorno.length) altrui = [solo]; }
    else if (elenco) {
      const titoli = new Map(lista(titoliPerCollaboratore(elenco.data).concerti).map((x) => [x.id, x.titolo])), miei = lista((elenco.data as Rec).concerti).filter((x) => typeof x.id === "string" && UUID.test(x.id));
      const conData = miei.filter((x) => typeof x.data === "string" && x.data_da_chiarire !== true && x.data >= dal && x.data <= al).sort((a, b) => String(a.data) < String(b.data) ? -1 : 1);
      altrui = conData.slice(0, APP_CONDIVISI).map((x) => String(x.id)); if (conData.length > APP_CONDIVISI) incompleto = true;
      senzaGiorno.push(...miei.filter((x) => typeof x.data !== "string" || x.data_da_chiarire === true).slice(0, APP_CONDIVISI).map((x) => ({ id: String(x.id), titolo: String(titoli.get(x.id) ?? "Concerto"), mio: false, motivo: x.data_da_chiarire === true ? "dueDate" : "manca" })));
    }
    for (let i = 0; i < altrui.length; i += 5) {
      const esiti = await Promise.all(altrui.slice(i, i + 5).map((id) => deps.rpc("cnd_dati", { p_uid: uid, p_progetto: id, p_come: null })));
      for (const [j, e] of esiti.entries()) {
        if (e.error) { if (solo) return riprova("condiviso", e.error); log("app-leggi, condiviso: " + codice(e.error)); incompleto = true; continue; }
        if (!eRec(e.data) || e.data.ok !== true) continue;   // tolto proprio adesso: non c'è più
        const r = rispostaCollaboratore(e.data as DatiGrezzi, ""), c = concertoCondiviso(r, altrui[i + j], scade);
        if (c) concerti.push(c); else if (solo) senzaGiorno.push({ id: solo, titolo: String((r.evento as Rec).titolo), mio: false, motivo: (r.evento as Rec).data_da_chiarire === true ? "dueDate" : "manca" });
      }
    }
    if (solo && !concerti.length && !senzaGiorno.length) return nonTrovato();

    const chiave = (c: Rec) => `${c.giorno} ${c.inizio ?? ""} ${c.id}`;
    concerti.sort((a, b) => chiave(a) < chiave(b) ? -1 : 1);
    const segno = await segnoApp(concerti, senzaGiorno, incompleto), testa = { contratto: CONTRATTO, appMinima: APP_MINIMA, aggiornato: isoSecondi(ora), segno };
    if (segno === segnoSuo) return json({ ...testa, scade, uguale: true });
    return json({ ...testa, finestra: { dal, al }, concerti, senzaGiorno, incompleto });
  } catch (e) {
    log("app-leggi: " + (e instanceof Error ? e.name : "errore"));   // mai il messaggio: può contenere pezzi del concerto
    return json({ error: "riprova" }, 503);
  }
}
