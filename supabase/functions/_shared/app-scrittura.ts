// supabase/functions/_shared/app-scrittura.ts
//
// Cambiare un orario o un pasto dall'app (31/12/2026). Funzioni pure: dalla richiesta dell'app alle operazioni di `spazio_modifica`.
// Le operazioni le compongono le funzioni del foglio dell'editor (`scheda-gesti.js`, generato dai sorgenti dell'app): qui non c'è una seconda regola.
//
// L'app dice che cosa vedeva (`prima`) e che cosa vuole. Se ciò che c'è adesso è già quello che vuole, non si scrive; se non è più ciò che vedeva, non si
// scrive e si risponde col valore di adesso. La versione, controllata dalla SQL col lucchetto, copre l'istante fra la lettura e la scrittura.
import * as GESTI from "./scheda-gesti.js";

type Rec = Record<string, unknown>;
// deno-lint-ignore no-explicit-any
const G = GESTI as any;
const eRec = (x: unknown): x is Rec => typeof x === "object" && x !== null && !Array.isArray(x);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const RIGA = /^[op][a-z0-9]{1,30}$/;
const VOCE = /^o\d{1,9}$/;
/** i campi che l'annullamento di un gesto di qui può rimettere: mai il nome della riga o di chi */
const CAMPI_ANNULLA = ["ora", "quando", "fine", "nota", "stato", "detto_da", "detto_il", "quanti", "se_ne_occupa", "testo"];
const MAX_ANNULLA = 4;

export type Dove = { sez: "convocazioni" | "pasti"; n: number };
export type Scheda = { sezioni: { sezione: string; testo: string; versione: number }[]; versione: number; voci: Rec[] };
export type Richiesta =
  & { concerto: string }
  & (
    | { gesto: "ora"; riga: string; pasto: boolean; ora: string; prima: Rec }
    | { gesto: "scegli"; riga: string; ora: string; prima: Rec }
    | { gesto: "pasto"; riga: string; ora?: string; persone?: number; fornitore?: string; prima: Rec }
    | { gesto: "annulla"; versione: number; operazioni: Rec[] }
  );

/** null = richiesta fatta male. Ogni campo si controlla qui: niente di ciò che arriva passa per com'è, tranne ciò che è elencato. */
export function leggiRichiesta(x: unknown): Richiesta | null {
  if (!eRec(x) || typeof x.concerto !== "string" || !UUID.test(x.concerto)) return null;
  const concerto = x.concerto.toLowerCase(), riga = (v: unknown) => typeof v === "string" && RIGA.test(v) ? v : null, ora = typeof x.ora === "string" && ORA.test(x.ora) ? x.ora : null;
  if (x.gesto === "annulla") {
    const a = x.annulla;
    if (!eRec(a) || !Number.isInteger(a.versione) || (a.versione as number) < 1 || !Array.isArray(a.operazioni) || !a.operazioni.length || a.operazioni.length > MAX_ANNULLA) return null;
    const operazioni: Rec[] = [];
    for (const o of a.operazioni) {
      if (!eRec(o) || typeof o.id !== "string" || !VOCE.test(o.id)) return null;
      if (o.op === "com_era") { operazioni.push({ op: "com_era", id: o.id }); continue; }
      if (o.op !== "cambia" || !eRec(o.campi)) return null;
      const campi = Object.entries(o.campi);
      if (!campi.length || campi.some(([k, v]) => !CAMPI_ANNULLA.includes(k) || !(v === null || typeof v === "string" && v.length <= 500))) return null;
      operazioni.push({ op: "cambia", id: o.id, campi: Object.fromEntries(campi) });
    }
    return { concerto, gesto: "annulla", versione: a.versione as number, operazioni };
  }
  if (!eRec(x.prima)) return null;
  const prima = x.prima;
  if (x.gesto === "ora") {
    const orario = riga(x.orario), pasto = riga(x.pasto);
    if (!ora || !orario === !pasto) return null;
    return { concerto, gesto: "ora", riga: (orario ?? pasto)!, pasto: !orario, ora, prima };
  }
  const pasto = riga(x.pasto);
  if (!pasto) return null;
  if (x.gesto === "scegli") return ora ? { concerto, gesto: "scegli", riga: pasto, ora, prima } : null;
  if (x.gesto !== "pasto") return null;
  if (x.ora !== undefined && !ora) return null;
  const persone = x.persone;
  if (persone !== undefined && !(Number.isInteger(persone) && (persone as number) >= 1 && (persone as number) <= 999)) return null;
  let fornitore: string | undefined;
  if (x.fornitore !== undefined) {
    /* virgole, punti e virgola e sbarre dividono la riga del pasto: un nome che le contiene resterebbe a metà */
    if (typeof x.fornitore !== "string" || /[,;|\p{Cc}]/u.test(x.fornitore)) return null;
    fornitore = x.fornitore.trim();
    if (!fornitore || fornitore.length > 100) return null;
  }
  if (ora === null && persone === undefined && fornitore === undefined) return null;
  return { concerto, gesto: "pasto", riga: pasto, ora: ora ?? undefined, persone: persone as number | undefined, fornitore, prima };
}

export type Piano =
  | { tipo: "risposta"; stato: number; corpo: Rec }
  /** `v` = la voce della riga, `g` = l'altra riga dello stesso pasto; `poi` = il secondo tentativo dell'editor per un pasto scritto a parole */
  | { tipo: "scrivi"; ops: Rec[]; poi: Rec[] | null; v: Rec; g: Rec | null; altra: "convocazioni" | "pasti" };

const risposta = (stato: number, corpo: Rec): Piano => ({ tipo: "risposta", stato, corpo });
const giaCosi = () => risposta(200, { ok: true, esito: "gia_cosi" });
const cambiato = (adesso: Rec) => risposta(409, { error: "cambiato", adesso });
const sulSito = () => risposta(422, { error: "sul_sito" });
const scegli = (r: Rec, chiavi: string[]): Rec => Object.fromEntries(chiavi.flatMap((k) => r[k] === undefined ? [] : [[k, r[k]]]));
const uguali = (a: Rec, b: Rec, chiavi: string[]) => chiavi.every((k) => (a[k] ?? null) === (b[k] ?? null));

/** La riga aperta come la apre l'editor (`schedaVoceApri`): voce, campi e l'altra riga dello stesso pasto. */
function apri(scheda: Scheda, dove: Dove): Rec | null {
  const s: Rec = { sezioni: scheda.sezioni, orari: { versione: scheda.versione, voci: scheda.voci }, vista: "lista" };
  G.usaScheda(s);
  const testo = String(scheda.sezioni.find((z) => z.sezione === dove.sez)?.testo ?? ""), idx = G.pianoRigaIdx(testo, dove.n) as number;
  if (idx < 0) return null;
  const riga = testo.split("\n")[idx], c = G.pianoCampi(dove.sez, riga, dove.sez === "convocazioni" ? G.pianoColonne(testo) : null);
  const e: Rec = { sez: dove.sez, n: dove.n, idx, riga, base: testo, tipo: c.tipo, col: c.col, campi0: c.campi, campi: { ...c.campi }, msg: "" };
  G.orariApri(s, e);
  if (!e.voce) return null;
  e.gemello = G.orariGemello(s, e);
  return e;
}

/** Dal gesto alle operazioni. `vista` = il concerto come lo riceve l'app, `dove` = da quale riga del testo viene ogni suo codice. */
export function preparaGesto(q: Exclude<Richiesta, { gesto: "annulla" }>, vista: Rec, dove: Map<string, Dove>, scheda: Scheda): Piano {
  const pasto = q.gesto !== "ora" || q.pasto;
  const ora = (vista[pasto ? "pasti" : "orari"] as Rec[]).find((r) => r.id === q.riga), posto = dove.get(q.riga);
  if (!ora || !posto) return risposta(409, { error: "riga_sparita" });
  const altra = posto.sez === "pasti" ? "convocazioni" : "pasti";
  const scrivi = (e: Rec, ops: Rec[], poi: Rec[] | null): Piano => ({ tipo: "scrivi", ops, poi, v: e.voce as Rec, g: (e.gemello as Rec | null)?.voce as Rec ?? null, altra });

  if (q.gesto === "scegli") {
    const e = apri(scheda, posto);
    if (!e) return sulSito();
    const g = e.gemello as { mia: string; ora: string } | null;
    if (!g) return ora.ora === q.ora ? giaCosi() : cambiato(scegli({ nome: ora.nome, oraPasti: ora.ora }, ["nome", "oraPasti"]));
    if (g.mia === q.ora && g.ora === q.ora) return giaCosi();
    const adesso: Rec = { nome: ora.nome, oraOrari: g.ora, oraPasti: g.mia, ...scegli(ora, ["testo"]) };
    if (!uguali(q.prima, adesso, ["nome", "oraOrari", "oraPasti", "testo"])) return cambiato(adesso);
    if (q.ora !== g.ora && q.ora !== g.mia) return risposta(400, { error: "richiesta" });
    return scrivi(e, G.orariOpsScelta(e, q.ora), null);
  }

  /* tutto ciò che distingue una riga da un'altra: i codici dipendono da titolo e posizione, e due righe omonime se li scambiano quando una sparisce */
  const chiavi = pasto ? ["nome", "ora", "persone", "fornitore", "testo"] : ["titolo", "ora", "quando", "dettaglio", "nota"];
  const voluto: Rec = q.gesto === "pasto" ? { ora: q.ora, persone: q.persone, fornitore: q.fornitore } : { ora: q.ora };
  const adesso = scegli(ora, chiavi);
  if (Object.entries(voluto).every(([k, v]) => v === undefined || adesso[k] === v)) return giaCosi();
  if (!uguali(q.prima, adesso, chiavi)) return cambiato(adesso);

  const e = apri(scheda, posto);
  /* una riga che non è di tabella, o un pasto a parole che non si divide in campi: si cambia il testo, sul sito */
  if (!e || (e.tipo !== "tab" && e.tipo !== "pasto")) return sulSito();
  const campi = e.campi as Rec;
  if (q.gesto === "pasto") {
    if (e.tipo !== "pasto") return sulSito();
    /* persone o nome che l'app legge dalle parole della riga, non da un loro campo: scriverli nel campo li raddoppierebbe */
    const z = e.campi0 as Rec, aParole = (v: unknown, visto: unknown, k: string) => v !== undefined && visto !== undefined && !String(z[k] ?? "").trim();
    if (aParole(q.persone, adesso.persone, "quanti") || aParole(q.fornitore, adesso.fornitore, "se_ne_occupa")) return sulSito();
    if (q.ora !== undefined) campi.ora = q.ora;
    if (q.persone !== undefined) campi.quanti = String(q.persone);
    if (q.fornitore !== undefined) campi.se_ne_occupa = q.fornitore;
  } else if (e.sez === "convocazioni" && e.tipo === "tab" && G.giornataSenzaOra((e.campi0 as Rec).ora)) G.giornataScegliOra(e, q.ora);
  else campi.ora = q.ora;

  const x = G.orariOpera(e) as { ops?: Rec[]; poi?: Rec[]; no?: unknown; testo?: boolean };
  if (x.no || x.testo || !x.ops) return sulSito();
  /* niente da scrivere, ma ciò che l'app vede è diverso da ciò che chiede: non è «già così» */
  if (!x.ops.length) return sulSito();
  return scrivi(e, G.orariOpsGemello(e, x.ops), x.poi ? G.orariOpsGemello(e, x.poi) : null);
}

/** Le operazioni pronte per la SQL: l'editor le scrive con il codice della riga aperta, l'altra riga porta il segno `gemello`. */
export function conCodici(ops: Rec[], v: Rec, g: Rec | null): Rec[] {
  return ops.map((o) => {
    const { gemello, scelta: _s, ...resto } = o;
    return { ...resto, id: gemello ? g!.id : v.id };
  });
}

/** una riga già toccata si ricompone dai campi: una domanda in attesa di risposta o un «non serve» la SQL non li ridà */
const DOMANDA = /chiest|\basked\b|da confermare|to be confirmed/i;
const nonTorna = (x: Rec) => !!x.toccata && (x.stato === "non_serve" || x.chiesto_a !== undefined || DOMANDA.test(String(x.testo ?? "")));

/**
 * «Annulla»: le operazioni contrarie a quelle appena scritte. `v`, `g` = le voci lette PRIMA di scrivere. Una riga mai toccata torna parola per parola.
 * `null` = non si può rimettere tutto com'era: «Annulla» non si offre, invece di rimettere a metà e dire «salvato».
 */
export function operazioniContrarie(scritte: Rec[], v: Rec, g: Rec | null): Rec[] | null {
  const perVoce = new Map<string, Set<string>>();
  for (const o of scritte) {
    const chiavi = perVoce.get(String(o.id)) ?? new Set<string>();
    for (const k of Object.keys((o.campi ?? {}) as Rec)) chiavi.add(k);
    perVoce.set(String(o.id), chiavi);
  }
  if ([...perVoce.keys()].some((id) => nonTorna(id === v.id ? v : g!))) return null;
  return [...perVoce].map(([id, chiavi]) => {
    const x = id === v.id ? v : g!;
    if (!x.toccata) return { op: "com_era", id };
    const campi: Rec = {};
    if (chiavi.has("ora") || chiavi.has("quando")) {
      /* la cella dell'ora torna come nell'«Annulla» dell'editor, conferma compresa */
      const r = G.orariRitorno(x, { voce: x }, [{ op: "cambia", campi: { ora: "" } }]) as { campi: Rec }[];
      Object.assign(campi, r[0].campi);
      /* la riga non aveva un'ora: quella appena messa si toglie (un campo senza valore sparirebbe nel viaggio e l'ora resterebbe) */
      if (campi.ora === "" || chiavi.has("ora") && campi.ora === undefined && campi.quando === undefined && campi.testo === undefined) campi.ora = null;
    }
    if (!("testo" in campi)) {
      for (const k of chiavi) if (CAMPI_ANNULLA.includes(k) && !["ora", "quando", "testo"].includes(k) && !(k in campi)) campi[k] = x[k] ?? null;
    }
    if (campi.quando !== undefined) { delete campi.ora; delete campi.fine; }   // le parole dicono già tutta la cella: la SQL non le vuole insieme a un'ora
    return { op: "cambia", id, campi };
  });
}
