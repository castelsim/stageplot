// supabase/functions/_shared/proposte-porta.ts
//
// La porta di `proposte` (31/12/2026), senza rete né database propri, così si prova.
//   collaboratore  {azione: "manda", concerto, messaggio?, voci} · {azione: "mie", concerto, righe?} · {azione: "ritira", proposta}
//   proprietario   {azione: "elenco", concerto} · {azione: "accetta", proposta, confermo?} · {azione: "rifiuta"|"annulla"|"vista", proposta}
//                  {azione: "altra_ora", proposta, ora, confermo?} · {azione: "interruttore", condiviso, acceso}
// Il collaboratore passa da funzioni per la chiave di servizio, che controllano appartenenza, ruolo e interruttore; il proprietario da funzioni e da
// `spazio_modifica` col PROPRIO token. Mai 404: per le app vuol dire «togli la copia».
import { leggiCorpoLimitato } from "./corpo-limitato.ts";
import { conCodici, operazioniContrarie, type Piano, type Scheda } from "./app-scrittura.ts";
import { CORS_CONDIVISO } from "./condivisi-porta.ts";
import { decidiAccetta, leggiInvio, type Proposta, righeProponibili, traduci, vistaCollaboratore, vistaTitolare, type Voce } from "./proposte.ts";
import { rifiutaTokenOAuth } from "./rifiuta-token-oauth.ts";

type Rec = Record<string, unknown>;
/* dell'errore del database serve solo il codice: il messaggio può citare un valore della scheda e finirebbe nei registri */
type Esito = { data: unknown; error: { code?: string } | null };
type Chiama = (fn: string, args: Rec) => Promise<Esito>;
export type ProposteDeps = {
  /** l'utente del token, verificato da Supabase Auth; null = token non valido; un'eccezione = servizio che non risponde */
  utente: (jwt: string) => Promise<string | null>;
  /** con la chiave di servizio: contatore e porte del collaboratore */
  servizio: Chiama;
  /** col token di chi chiede: porte del proprietario e scritture, come dal sito */
  come: (jwt: string) => Chiama;
  log?: (m: string) => void;
};
export const PROPOSTE_ORA = 300;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, ORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const SCADUTO = ["PGRST301", "PGRST302", "PGRST303", "PT401", "PT403"];
/* un codice del database o di PostgREST: ha risposto e la scrittura non è passata. Senza codice (rete, tempo scaduto) non si sa */
const RISPOSTO = /^([0-9A-Z]{5}|PGRST\d{3})$/;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS_CONDIVISO, "Content-Type": "application/json", "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff" } });
const errore = (error: string, status: number) => json({ error }, status);
const eRec = (x: unknown): x is Rec => typeof x === "object" && x !== null && !Array.isArray(x);
const lista = (x: unknown): Rec[] => (Array.isArray(x) ? x : []).filter(eRec);
/** il `ok:false` delle funzioni → la risposta. I loro messaggi non escono. */
const STATI: Record<string, [string, number]> = {
  non_autenticato: ["non_autenticato", 401], non_trovato: ["non_trovato", 403], spento: ["spento", 403], spazi_spenti: ["spento", 403], solo_lettura: ["solo_lettura", 403],
  gia_decisa: ["gia_decisa", 409], in_corso: ["in_corso", 409], non_collaboratore: ["non_collaboratore", 409], cambiata: ["cambiata", 409], versione_cambiata: ["cambiato", 409],
  dati_non_validi: ["richiesta", 400], testo_non_convertibile: ["sul_sito", 422], forma_non_valida: ["sul_sito", 422],
};
class Fine extends Error {
  constructor(readonly risposta: Response) { super("fine"); }
}

/** Una scrittura come la fa il foglio dell'editor: se l'altra riga del pasto non si può cambiare si salva la propria e si dice; un pasto a parole ha un secondo tentativo. */
async function scriviPiano(piano: Extract<Piano, { tipo: "scrivi" }>, modifica: (ops: Rec[]) => Promise<Rec>): Promise<{ d: Rec; scritte: Rec[]; rimasta: boolean }> {
  let ops = piano.ops, poi = piano.poi, rimasta = false;
  for (;;) {
    const scritte = conCodici(ops, piano.v, piano.g), d = await modifica(scritte);
    if (d.ok !== true) {
      if (d.errore !== "versione_cambiata" && ops.some((o) => o.gemello === "segue")) { ops = ops.filter((o) => !o.gemello); rimasta = true; continue; }
      if (d.errore === "forma_non_valida" && poi) { ops = poi; poi = null; rimasta = false; continue; }
    }
    return { d, scritte, rimasta };
  }
}
const sezioniDi = (x: unknown) => lista(x).map((z) => ({ sezione: String(z.sezione), testo: typeof z.testo === "string" ? z.testo : "", versione: Number(z.versione) || 0 }));
/** testo e voci della stessa versione; null = in mezzo ha scritto qualcuno */
function scheda(sezioni: ReturnType<typeof sezioniDi>, orari: Rec): Scheda | null {
  const due = sezioni.filter((z) => z.sezione === "convocazioni" || z.sezione === "pasti");
  return Number(orari.versione) === due.reduce((s, z) => s + z.versione, 0) ? { sezioni: due, versione: Number(orari.versione), voci: lista(orari.voci) } : null;
}

export async function gestisciProposte(req: Request, deps: ProposteDeps): Promise<Response> {
  const log = deps.log ?? console.error;
  const riprova = (dove: string, e?: Esito["error"]) => {
    if (e && SCADUTO.includes(e.code ?? "")) return errore("non_autenticato", 401);
    log("proposte, " + dove + ": " + (e ? e.code || "senza codice" : "risposta inattesa"));
    return errore("riprova", 503);
  };
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_CONDIVISO });
  if (req.method !== "POST") return errore("metodo_non_ammesso", 405);
  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\b\s*/i, "").trim();
  if (!jwt) return errore("non_autenticato", 401);   // esplicito: il guard qui sotto lascia passare chi non ha token
  const oauth = rifiutaTokenOAuth(jwt, CORS_CONDIVISO);
  if (oauth) return oauth;
  let scrivendo = false;   // da qui in poi un guasto non vuol più dire «non salvato»
  try {
    const uid = await deps.utente(jwt);
    if (!uid || !UUID.test(uid)) return errore("non_autenticato", 401);
    const impronta = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("proposte:" + uid)))].map((x) => x.toString(16).padStart(2, "0")).join("");
    const colpi = await deps.servizio("landing_throttle_hit", { p_ip_hash: impronta });
    if (colpi.error || typeof colpi.data !== "number") return riprova("contatore", colpi.error);
    if (colpi.data > PROPOSTE_ORA) return errore("troppe_richieste", 429);

    const corpo = await leggiCorpoLimitato(req, 20000);
    if (corpo.interrotto) return riprova("corpo a metà");
    let q: unknown = null;
    if (!corpo.troppoGrande) try { q = JSON.parse(corpo.testo); } catch { q = null; }
    if (!eRec(q)) return errore("richiesta", 400);
    const codice = (k: string) => { const v = (q as Rec)[k]; if (typeof v !== "string" || !UUID.test(v)) throw new Fine(errore("richiesta", 400)); return v.toLowerCase(); };

    /** una funzione del database che risponde `{ok, …}`: il rifiuto chiude la richiesta */
    const dati = async (chiama: Chiama, fn: string, args: Rec): Promise<Rec> => {
      const r = await chiama(fn, args);
      if (r.error || !eRec(r.data)) throw new Fine(riprova(fn, r.error));
      if (r.data.ok !== true) { const s = STATI[String(r.data.errore)]; throw new Fine(s ? errore(...s) : riprova(fn)); }
      return r.data;
    };
    /** una funzione che scrive la scheda: l'esito torna a chi chiama, perché ha un secondo tentativo */
    const scrive = async (chiama: Chiama, fn: string, args: Rec): Promise<Rec> => {
      scrivendo = true;
      const r = await chiama(fn, args);
      if (r.error && !RISPOSTO.test(r.error.code ?? "")) { log("proposte, " + fn + ": esito non noto"); throw new Fine(errore("incerto", 503)); }
      if (r.error || !eRec(r.data)) throw new Fine(riprova(fn, r.error));
      return r.data;
    };
    const servizio = deps.servizio, mio = deps.come(jwt);

    /** «Accetta da sole»: per conto del proprietario, dalle funzioni che lo ricontrollano. Qualunque intoppo = resta in attesa, decide lui. */
    const daSola = async (proposta: string): Promise<boolean> => {
      try {
        const r = await servizio("prp_scheda", { p_uid: uid, p_id: proposta });
        if (r.error || !eRec(r.data) || r.data.ok !== true || !eRec(r.data.orari) || r.data.orari.ok !== true) return false;
        const x = r.data, s = scheda(sezioniDi(x.sezioni), x.orari as Rec);
        if (!s) return false;
        const g = eRec(x.gesto) ? x.gesto : {}, voluto = Object.fromEntries(["ora", "persone", "fornitore"].flatMap((k) => g[k] === undefined ? [] : [[k, g[k]]]));
        const d = decidiAccetta({ concerto: String(x.concerto), gesto: g, campi: Object.keys(voluto), voluto, base: eRec(x.base) ? x.base : null, riga_titolare: typeof x.riga_titolare === "string" ? x.riga_titolare : null, giorno: String(x.giorno) }, s);
        if (d.tipo !== "scrivi") return false;
        /* senza il modo di rimettere com'era non entra: l'interruttore promette «Annulla». Niente «si salva a metà» */
        for (const ops of [d.piano.ops, d.piano.poi]) {
          if (!ops) continue;
          const scritte = conCodici(ops, d.piano.v, d.piano.g), contrarie = operazioniContrarie(scritte, d.piano.v, d.piano.g);
          if (!contrarie) return false;
          const w = await servizio("prp_applica", { p_uid: uid, p_id: proposta, p_operazioni: scritte, p_versione: s.versione, p_annulla: contrarie });
          if (w.error || !eRec(w.data)) return false;
          if (w.data.ok === true) return true;
          if (w.data.errore !== "forma_non_valida") return false;
        }
        return false;
      } catch (e) {
        log("proposte, da sola: " + (e instanceof Error ? e.name : "errore"));
        return false;
      }
    };

    // ───────── il collaboratore
    if (q.azione === "manda") {
      const invio = leggiInvio(q);
      if (!invio) return errore("richiesta", 400);
      if (invio === "testo") return errore("testo_non_ammesso", 400);
      const c = await dati(servizio, "prp_contesto", { p_uid: uid, p_progetto: invio.concerto });
      const sua = vistaCollaboratore(invio.concerto, c.dati as Rec);
      if (!sua) return errore("senza_giorno", 422);
      const suo = vistaTitolare(invio.concerto, sua.giorno, c.titolare as Rec);
      const tradotte = invio.voci.map((v: Voce) => traduci(v, sua, suo));
      const nuove = tradotte.flatMap((t) => t.esito === "manda" ? [t.voce] : []);
      let registrate: Rec[] = [], auto = false;
      if (nuove.length) {
        const r = await dati(servizio, "prp_registra", { p_uid: uid, p_progetto: invio.concerto, p_invio: crypto.randomUUID(), p_messaggio: invio.messaggio, p_voci: nuove });
        registrate = lista(r.voci); auto = r.auto === true;
      }
      let i = 0;
      const voci: Rec[] = [];
      for (const t of tradotte) {
        if (t.esito !== "manda") { voci.push(t); continue; }
        const r = registrate[i++] ?? { esito: "riga_sparita" };
        if (auto && typeof r.id === "string" && await daSola(r.id)) r.esito = "entrata";
        voci.push(r);
      }
      return json({ ok: true, voci });
    }
    if (q.azione === "mie") {
      const concerto = codice("concerto"), args = { p_uid: uid, p_progetto: concerto };
      if (q.righe !== true) return json({ ok: true, proposte: (await dati(servizio, "prp_mie", args)).proposte });
      const [m, c] = await Promise.all([dati(servizio, "prp_mie", args), dati(servizio, "prp_contesto", args)]);
      return json({ ok: true, proposte: m.proposte, righe: righeProponibili(concerto, c.dati as Rec), ...(m.subito === true ? { subito: true } : {}) });
    }
    if (q.azione === "ritira") { await dati(servizio, "prp_ritira", { p_uid: uid, p_id: codice("proposta") }); return json({ ok: true }); }

    // ───────── il proprietario
    /** orari e testo della stessa versione: se non tornano, in mezzo ha scritto qualcuno. Si rilegge una volta */
    const schedaMia = async (concerto: unknown): Promise<Scheda | null> => {
      for (let giro = 0; giro < 2; giro++) {
        const [t, v] = await Promise.all([dati(mio, "scheda_leggi", { p_id: concerto }), dati(mio, "spazio_leggi", { p_id: concerto, p_spazio: "orari" })]);
        const s = scheda(sezioniDi(t.sezioni), v);
        if (s) return s;
      }
      return null;
    };
    if (q.azione === "elenco") {
      const concerto = codice("concerto"), r = await dati(mio, "prp_elenco", { p_progetto: concerto }), tutte = lista(r.proposte);
      /* che cosa direbbe «Accetta» adesso: lo si sa prima del tocco. Se la scheda non si legge l'elenco esce lo stesso, e lo dirà «Accetta» */
      let s: Scheda | null = null;
      if (tutte.some((p) => eRec(p.interno))) try { s = await schedaMia(concerto); } catch (e) { if (!(e instanceof Fine)) throw e; }
      const proposte = tutte.map(({ interno, ...p }) => {
        if (!eRec(interno)) return p;
        const d = s && decidiAccetta({ ...interno, concerto, campi: p.campi, voluto: p.voluto } as unknown as Proposta, s), riga = interno.riga_titolare ?? undefined;
        return d?.tipo === "risposta" ? { ...p, riga, ostacolo: d.corpo.error, adesso: d.corpo.adesso } : { ...p, riga };
      });
      return json({ ok: true, proposte, auto: r.auto, ...(lista(r.da_confermare).length ? { da_confermare: r.da_confermare } : {}) });
    }
    if (q.azione === "vista") { await dati(mio, "prp_vista", { p_id: codice("proposta") }); return json({ ok: true }); }
    if (q.azione === "rifiuta") { await dati(mio, "prp_segna", { p_id: codice("proposta"), p_stato: "rifiutata" }); return json({ ok: true }); }
    if (q.azione === "annulla") { scrivendo = true; await dati(mio, "prp_annulla", { p_id: codice("proposta") }); return json({ ok: true }); }
    if (q.azione === "interruttore") {
      if (typeof q.acceso !== "boolean") return errore("richiesta", 400);
      await dati(mio, "prp_interruttore", { p_condiviso: codice("condiviso"), p_acceso: q.acceso });
      return json({ ok: true });
    }
    /* «Metti un'altra ora»: la stessa strada di «Accetta», con l'ora del proprietario al posto di quella chiesta. Prima si scrive, poi si risponde */
    const altraOra = q.azione === "altra_ora" ? q.ora : null;
    if (altraOra !== null && (typeof altraOra !== "string" || !ORA.test(altraOra))) return errore("richiesta", 400);
    if (q.azione !== "accetta" && altraOra === null || q.confermo !== undefined && !eRec(q.confermo)) return errore("richiesta", 400);
    const id = codice("proposta");
    const presa = await mio("prp_prendi", { p_id: id });
    if (presa.error || !eRec(presa.data)) return riprova("prp_prendi", presa.error);
    const p = presa.data;
    if (p.ok !== true) {
      if (p.errore === "gia_decisa" && p.stato === "accettata" && altraOra === null) return json({ ok: true, esito: "gia_cosi" });
      const s = STATI[String(p.errore)];
      return s ? errore(...s) : riprova("prp_prendi");
    }
    /* rilasciare non deve mai cambiare la risposta: se non riesce, la presa scade da sé */
    const rilascia = async () => { await mio("prp_segna", { p_id: id, p_stato: "in_attesa" }).catch(() => null); };
    /* dopo che il testo è scritto la risposta è «salvato», qualunque cosa succeda al segno: ripremendo «Accetta» risponde «era già così» e chiude */
    const accettata = async () => {
      const segna = () => mio("prp_segna", altraOra !== null ? { p_id: id, p_stato: "altra_ora", p_altra_ora: altraOra } : { p_id: id, p_stato: "accettata" }).catch(() => null);
      let r = await segna();
      if (r && eRec(r.data) && r.data.errore === "in_corso") { await rilascia(); r = await segna(); }   // prima della 0171 «altra ora» non si segna finché è presa
      if (!r || r.error || !eRec(r.data) || r.data.ok !== true) log("proposte, scritta ma non segnata: " + (r?.error?.code ?? "risposta inattesa"));
    };
    try {
      const s = await schedaMia(p.concerto);
      if (!s) { await rilascia(); return errore("cambiato", 409); }
      const d = decidiAccetta((altraOra === null ? p : { ...p, campi: ["ora"], voluto: { ora: altraOra } }) as unknown as Proposta, s, q.confermo as Rec | undefined);
      if (d.tipo === "gia") { await accettata(); return json({ ok: true, esito: "gia_cosi" }); }
      if (d.tipo === "risposta") { await rilascia(); return json(d.corpo, d.stato); }
      const versione = s.versione;
      const w = await scriviPiano(d.piano, (ops) => scrive(mio, "spazio_modifica", { p_id: p.concerto, p_spazio: "orari", p_operazioni: ops, p_versione: versione }));
      if (w.d.ok !== true) { await rilascia(); const x = STATI[String(w.d.errore)]; return x ? errore(...x) : riprova("scrittura rifiutata"); }
      await accettata();
      return json({ ok: true, esito: w.d.nessun_cambiamento ? "gia_cosi" : "salvato", ...(w.rimasta ? { rimasta: d.piano.altra } : {}) });
    } catch (e) {
      await rilascia();   // anche a esito incerto: il prossimo «Accetta» rilegge la scheda e non scrive due volte
      throw e;
    }

  } catch (e) {
    if (e instanceof Fine) return e.risposta;
    log("proposte: " + (e instanceof Error ? e.name : "errore"));   // mai il messaggio: può contenere pezzi del concerto
    return errore(scrivendo ? "incerto" : "riprova", 503);
  }
}
