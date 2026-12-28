// MODIFICARE UNO STAGE PLOT (lotto D, 27/12/2026): l'anteprima dentro `controlla_disposizione` e lo strumento `modifica_palco`, con l'annulla.
// Il lavoro vero sta altrove: il MOTORE (`mcp-motore.ts`, puro) calcola la scena nuova, la PORTA del database (0146 + 0149) la scrive e la ripristina.
// Qui: destinazione (in sede / versione nuova / alternativa), codice di conferma, sì della persona, domande in più che il motore non può fare, risposte.
// Regole: gli eliminati si leggono da `tolti`, MAI da `chiedi[].elementi`; ogni testo scritto dagli utenti esce solo dentro `dati_utente`.
import { leggiOperazioni, applicaOperazioni, codiceConferma, type EsitoMotore, type Motivo, tipoNoto } from "./mcp-motore.ts";
import { type Controllo, controlla, type ElDoc } from "./mcp-controlli.ts";
import { linkProgetto, pulisciTesto } from "./mcp-documento.ts";

export type Esito = { ok?: boolean; errore?: string; [campo: string]: unknown };
export type PortaModifica = {
  /** le RPC `mcp_palco_*` (o `mcp_utente_palco_*`) */
  palco: (fn: "stato" | "leggi" | "scrivi" | "annulla", args: Record<string, unknown>) => Promise<Esito>;
  /** il testo della sezione «mixerini» della scheda, o "" */
  mixerini: (id: string) => Promise<string>;
  /** le persone dello spazio organico (vuoto se gli spazi sono spenti) */
  organico: (id: string) => Promise<Record<string, unknown>[]>;
  adesso: () => Date;
  log: (riga: string) => void;
};
export type Richiesta = { id: string; scena?: number | string; operazioni: unknown; nuova_versione?: boolean; alternativa?: string; ancora?: boolean };
/** il fallimento, come lo restituisce lo strumento: messaggio nostro in inglese e campi in più */
export type Rifiuto = { messaggio: string; extra: Record<string, unknown> };
export type Risultato = { ok: true; risposta: Record<string, unknown> } | ({ ok: false } & Rifiuto);
type Riuscito = Extract<EsitoMotore, { ok: true }>;

export const MAX_SCENE = 20;   // disegno e link vivo si fermano alla ventesima (la porta ne accetterebbe 30)
const TETTI = { cambia: 40, chiedi: 20, proposte: 15, avvisi: 20, elementi: 40, etichette: 80 };
const rifiuta = (messaggio: string, codice: string, extra: Record<string, unknown> = {}): { ok: false } & Rifiuto => ({ ok: false, messaggio, extra: { codice, ...extra } });
const lista = (x: unknown): Record<string, unknown>[] => (Array.isArray(x) ? x.filter((v) => v && typeof v === "object") as Record<string, unknown>[] : []);
const oggetto = (x: unknown): Record<string, unknown> => (x && typeof x === "object" && !Array.isArray(x) ? x as Record<string, unknown> : {});
const corti = <T extends { elementi?: string[]; simili?: string[]; per?: string[] }>(v: T[], n: number): T[] =>
  v.slice(0, n).map((x) => ({ ...x, ...(x.elementi ? { elementi: x.elementi.slice(0, TETTI.elementi) } : {}), ...(x.simili ? { simili: x.simili.slice(0, TETTI.elementi) } : {}), ...(x.per ? { per: x.per.slice(0, TETTI.elementi) } : {}) }));
const primi = (o: Record<string, string> | undefined, n: number) => (o && Object.keys(o).length ? Object.fromEntries(Object.entries(o).slice(0, n)) : undefined);
const compatto = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

/** i rifiuti della porta (RAPPORTO_B) detti in inglese, con che cosa fare */
const RIFIUTI: Record<string, string> = {
  scrittura_palco_spenta: "Editing stage plots is switched off at the moment: nothing was changed.",
  scrittura_palco_non_permessa: "This connection is not allowed to edit stage plots: the user must turn on \"Edit the stage plot\" (Modifica il palco) in stageplot.it, connected apps.",
  non_trovato: "Project not found (it does not exist, it is in the Trash or it does not belong to your account).",
  scena_non_trovata: "Scene not found in this project.",
  documento_senza_scene: "This project is in an old format: the user must open and save it once in the editor.",
  cronologia_spenta: "The stage plot history is not active, so a change could not be undone: nothing was changed.",
  cronologia_non_scritta: "The safety copy could not be saved (storage almost full?): nothing was changed.",
  troppe_scritture_palco: "Too many changes to stage plots in a short time: wait a minute and try again.",
  bloccato_progetto: "The project is locked: the user must unlock it in the editor first.",
  conflitto: "The scene changed after it was read: nothing was written. Run the preview again.",
  versione_chiusa: "This version is closed: run the preview again with `nuova_versione: true`.",
  versione_esportata: "This version was already exported to PDF: run the preview again with `nuova_versione: true`.",
  versione_con_link: "This version has been shared with a link: run the preview again with `nuova_versione: true`, so that what was sent does not change.",
  alternativa_esistente: "An alternative with this name already exists: make a new version of it instead.",
  troppe_scene: "The project has too many scenes: the user must remove some in the editor.",
  troppe_versioni: "Too many versions: the user must remove some in the editor.",
  spazio_esaurito: "The account's storage is almost full: the user must delete old projects, then try again.",
  forma_non_valida: "The database did not accept the change: nothing was written.",
  non_annullabile: "There is no change by the assistant to undo at this point (or it is too old): the user can restore an earlier version from the online history in the editor.",
  gia_annullata: "That change has already been undone.",
  punto_non_trovato: "That history point does not exist (any more).",
  punto_non_ripristinabile: "That history point can no longer be restored.",
  versione_condivisa: "The version created by that change has been shared with a link, so it is kept: the previous version is still in the project, the user can just reopen it.",
  versione_toccata: "Someone has worked on the version created by that change, so it is kept: the previous version is still in the project, the user can just reopen it.",
  scena_toccata: "The scene was changed after that edit, so it is not overwritten: the user can restore an earlier version from the online history in the editor.",
  versione_superata: "Another version was created after that one: it is kept. The previous version is still in the project, the user can just reopen it.",
  scena_non_nel_punto: "The previous state of this scene is not available any more: nothing was changed.",
  chiave_non_valida: "Invalid, expired or revoked key.",
  sessione_chiusa: "Connection revoked or expired: reconnect stageplot.it.",
  troppe_richieste: "Too many requests: try again in a minute.",
  bloccato: "This account has been blocked from the stageplot.it connector.",
};
/** gli stessi codici detti per l'ANNULLA: la versione già consegnata resta com'è; non si spinge a crearne un'altra */
const PRIMA_DOV_E = "Offer the person to reopen the state before from the project's online history (if that change had made a new version, the previous one is also in the version bar); do not make another version unless they ask.";
const RIFIUTI_ANNULLA: Record<string, string> = {
  versione_esportata: "That version has already been delivered as a PDF, so it stays as it is and nothing was changed. " + PRIMA_DOV_E,
  versione_condivisa: "That version has been shared with a link, so it stays as it is and nothing was changed. " + PRIMA_DOV_E,
  versione_chiusa: "That version has been closed, so it stays as it is and nothing was changed. " + PRIMA_DOV_E,
};
export const rifiutoDellaPorta = (r: Esito | null | undefined, annullando = false): { ok: false } & Rifiuto => {
  const c = typeof r?.errore === "string" && Object.hasOwn(RIFIUTI, r.errore) ? r.errore : "errore_del_servizio";
  return rifiuta((annullando ? RIFIUTI_ANNULLA[c] : undefined) ?? RIFIUTI[c] ?? "The service could not do it right now: nothing was changed. Try again shortly.", c);
};

type Letto = {
  scena: { id: string; indice: number; nome: string; versione: string; stato: Record<string, unknown> };
  scene: Record<string, unknown>[]; r: Esito;
  /** porta 0150 con `p_id`: versioni con un link, chi ha fatto l'ultimo salvataggio, id più alto mai usato, punto di ogni versione nata. Vuoto se non si sa. */
  info: Record<string, unknown>;
};
/** legge la scena chiesta (id, numero da 0, o quella aperta nell'editor) */
async function leggiScena(p: PortaModifica, id: string, scena: number | string | undefined): Promise<Letto | ({ ok: false } & Rifiuto)> {
  let r = await p.palco("leggi", { p_id: id, p_scena: typeof scena === "string" ? scena : null });
  if (r?.ok === true && typeof scena === "number") {
    const voluta = lista(r.scene)[scena]?.id;
    if (typeof voluta !== "string") return rifiuta(RIFIUTI.scena_non_trovata, "scena_non_trovata");
    if (voluta !== oggetto(r.scena).id) r = await p.palco("leggi", { p_id: id, p_scena: voluta });
  }
  if (r?.ok !== true) return rifiutoDellaPorta(r);
  const s = oggetto(r.scena);
  if (typeof s.id !== "string" || typeof s.versione_scena !== "string" || !s.stato) return rifiutoDellaPorta(null);
  let info: Record<string, unknown> = {};
  try {
    const x = await p.palco("stato", { p_id: id });
    if (x?.ok === true) info = x;
  } catch (e) {
    p.log("mcp: errore dello stato del palco: " + (e instanceof Error ? e.name : "?"));
  }
  return { scena: { id: s.id, indice: Number(s.indice) || 1, nome: String(s.nome ?? ""), versione: s.versione_scena, stato: oggetto(s.stato) }, scene: lista(r.scene), r, info };
}

type Dove = { tipo: "sede" | "nuova_versione" | "alternativa"; chiave: string; nome?: string };
const conLink = (l: Letto) => Array.isArray(l.info.condivise) && l.info.condivise.includes(l.scena.id);
/** in sede solo su una bozza creata oggi dall'assistente e non ancora consegnata; altrimenti nasce una versione */
function destinazione(l: Letto, q: Richiesta): Dove {
  const nome = pulisciTesto(q.alternativa ?? "", 60).trim();
  if (nome) return { tipo: "alternativa", chiave: "alternativa:" + nome, nome };
  const s = l.scene.find((x) => x.id === l.scena.id);
  if (conLink(l)) return { tipo: "nuova_versione", chiave: "versione" };
  if (!q.nuova_versione && s?.stato === "bozza" && s.esportata !== true && s.bozza_agente_recente === true) return { tipo: "sede", chiave: "sede" };
  return { tipo: "nuova_versione", chiave: "versione" };
}

type Domanda = Omit<Motivo, "codice"> & { codice: string };
type Preparato = { l: Letto; e: Riuscito; dove: Dove; richiesta: string; rifatta: "tutta" | "parte" | null; punto?: number; voluta: boolean; conferma: string; accettati: string[]; varianti: string[]; chiedi: Domanda[]; note: string[]; persone: Record<string, string>; originali: Record<string, string>; vero: (v: unknown) => unknown };

const ID_PULITO = /^i\d{1,9}$/;
/** tipi fuori dalle tabelle che il motore riconosce comunque per nome: non si mascherano */
const TIPI_PER_NOME = /^(testo|forma|ciabatta|presa[A-Za-z]{0,12}|timpani[23])$/;
/** Tipi e id che non sono nostri (li ha scritti chi ha salvato il documento) non entrano nel motore: al loro posto un segnaposto, così nessun messaggio li può ripetere.
 *  `vero` rimette gli originali nel documento da scrivere; le risposte li dicono solo sotto `dati_utente.originali`, tagliati. */
/** i campi dove lo stato cita un elemento (APP e motore, `pulisciCollegamenti`): SOLO lì un id si sostituisce. Altrove un id uguale a una parola del documento non la tocca */
const RIFERIMENTI = ["diId", "diFor", "rackId", "distOf", "ascoltoId", "sbTo", "rxId"];
const CITANO = new Set(["id", ...RIFERIMENTI, "linked_item_id", "boxId", "distro", "to", "box", "items"]);
/** mappe che hanno per chiave l'id di un elemento */
const PER_ID = new Set(["elec.manual", "elec.uplinks", "elec.feeds", "mond.manual", "cab.manual"]);
function maschera(stato: Record<string, unknown>) {
  const ids = new Map<string, string>(), tipi = new Map<string, string>();
  const elementi = lista(stato.items);
  for (const e of elementi) {
    if (typeof e.id === "string" && !ID_PULITO.test(e.id) && !ids.has(e.id)) ids.set(e.id, "unknown_id_" + (ids.size + 1));
    if (typeof e.type === "string" && !tipoNoto(e.type) && !TIPI_PER_NOME.test(e.type) && !tipi.has(e.type)) tipi.set(e.type, "unknown_type_" + (tipi.size + 1));
  }
  let riferimenti = 0;
  for (const e of elementi) {
    for (const k of RIFERIMENTI) {
      const v = e[k];
      if (typeof v === "string" && v && !ID_PULITO.test(v) && !ids.has(v)) ids.set(v, "unknown_ref_" + ++riferimenti);
    }
  }
  const gira = (v: unknown, m: Map<string, string>, t: Map<string, string>, campo = "id", dove = ""): unknown => {
    if (typeof v === "string") return campo === "type" ? t.get(v) ?? v : CITANO.has(campo) ? m.get(v) ?? v : v;
    if (Array.isArray(v)) return v.map((x) => gira(x, m, t, campo, dove));
    if (!v || typeof v !== "object") return v;
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [PER_ID.has(dove) ? m.get(k) ?? k : k, gira(x, m, t, k, dove ? dove + "." + k : k)]));
  };
  const niente = !ids.size && !tipi.size;
  const rovescia = (m: Map<string, string>) => new Map([...m].map(([a, b]) => [b, a]));
  return {
    stato: niente ? stato : gira(stato, ids, tipi) as Record<string, unknown>,
    vero: (v: unknown) => niente ? v : gira(v, rovescia(ids), rovescia(tipi)),
    /** un'operazione che cita un id originale lavora sul segnaposto (così l'errore non lo ripete) */
    operazioni: (ops: unknown) => !ids.size || !Array.isArray(ops) ? ops : ops.map((o) => !o || typeof o !== "object" ? o : { ...o, ...("id" in o ? { id: gira((o as { id: unknown }).id, ids, new Map()) } : {}) }),
    originali: Object.fromEntries([...ids, ...tipi].slice(0, 20).map(([a, b]) => [b, pulisciTesto(a, 60)])),
  };
}
/** le righe che vanno in cronologia: la porta ne tiene 12 da 100 caratteri, entro 2.048 byte */
const vociDi = (e: Riuscito) => e.riassunto.slice(0, 12).map((x) => pulisciTesto(x, 100));
/* Ripetizioni. Solo due cose, rifatte, si sommano: uno spostamento di tanto (dx/dy) e un'aggiunta. Il resto (cambi, rimozioni, rotazioni, posizioni assolute) rifatto non cambia niente.
 * Di ogni scrittura si tiene: per elemento mosso il posto prima e dopo (in decimi di cm), per le aggiunte tipo, posto e id nati, e la richiesta intera.
 * «Già fatto» si decide sulla scena di ADESSO, sommando per elemento ciò che è chiesto (una o più operazioni, unite o divise). Il motore arrotonda al cm: si tollera TOLLERANZA. */
const MAX_VOCI = 500, TOLLERANZA = 1;
const breve = async (v: unknown) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(v)))).slice(0, 4), (b) => b.toString(16).padStart(2, "0")).join("");
const ordinato = (v: unknown): unknown => Array.isArray(v) ? v.map(ordinato) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => a < b ? -1 : 1).map(([c, x]) => [c, ordinato(x)])) : v;
const dec = (v: unknown) => Math.round((Number(v) || 0) * 10);
type Mosso = Record<string, unknown> & { op: string; id?: string[] };
const tipoAggiunta = ({ x: _x, y: _y, ...resto }: Record<string, unknown>) => breve(ordinato({ ...resto, rot: Math.round(Number(resto.rot) || 0) || undefined }));
/** la richiesta intera e dove stanno gli elementi che nomina: rifatta tale e quale si riconosce anche quando il conto per elemento non basta */
async function intera(operazioni: Mosso[], stato: unknown, vero: (v: unknown) => unknown): Promise<string | null> {
  const ids = [...new Set(operazioni.filter((o) => o.op === "sposta").flatMap((o) => o.id ?? []).map((i) => String(vero(i))))].sort();
  if (!ids.length) return null;
  const per = new Map(lista(stato).map((e) => [String(e.id), e]));
  return "=" + await breve(ordinato(operazioni)) + ":" + await breve(ids.map((i) => [i, Math.round(Number(per.get(i)?.x)), Math.round(Number(per.get(i)?.y))]));
}
async function improntaScrittura(operazioni: unknown, prima: unknown, dopo: unknown, vero: (v: unknown) => unknown): Promise<string> {
  const l = leggiOperazioni(operazioni);
  if (!l.ok) return "";
  const ops = l.operazioni as unknown as Mosso[];
  const era = new Map(lista(prima).map((e) => [String(e.id), e])), voci: string[] = [], nati: Record<string, unknown>[] = [];
  for (const e of lista(dopo)) {
    const id = String(e.id), p = era.get(id);
    if (!p) { nati.push(e); continue; }
    if (dec(e.x) !== dec(p.x) || dec(e.y) !== dec(p.y)) voci.push([await breve(id), dec(p.x), dec(p.y), dec(e.x), dec(e.y)].join(":"));
  }
  const aggiunte = ops.filter((o) => o.op === "aggiungi");
  // se un'aggiunta fa nascere più elementi (DI, coppie) ogni id si scrive una volta sola, ripartito: ripeterli tutti farebbe crescere l'impronta col quadrato
  const sue = (i: number) => nati.slice(Math.floor(i * nati.length / aggiunte.length), Math.floor((i + 1) * nati.length / aggiunte.length));
  for (const [i, o] of aggiunte.entries()) {
    const nata = aggiunte.length === nati.length ? nati[i] : undefined;
    voci.push(["+" + await tipoAggiunta(o), dec(o.x), dec(o.y), nata ? String(nata.id) : sue(i).map((e) => String(e.id)).join("+")].join(":"));
  }
  const tutta = await intera(ops, dopo, vero);
  // oltre il tetto niente tagli: resta solo la richiesta intera
  return [...(voci.length > MAX_VOCI ? [] : voci), ...(tutta ? [tutta] : [])].join(",");
}
type Fatta = { quanto: "tutta" | "parte"; punto?: number };
/** le stesse mosse (tutte, o una parte) risultano nella scena di adesso, scritte poco fa: rifarle applicherebbe due volte. Senza `ancora` non si scrive */
async function giaFatta(l: Letto, operazioni: unknown, vero: (v: unknown) => unknown): Promise<Fatta | null> {
  const lette = leggiOperazioni(operazioni);
  if (!lette.ok) return null;
  const ops = lette.operazioni as unknown as Mosso[];
  const scene = new Set([l.scena.id]), scritte: { voci: string[]; punto?: number; ultima: boolean }[] = [];
  for (const [n, u] of lista(l.info.recenti).entries()) {   // dalla più nuova: si risale da quale scena è nata questa
    if (!(typeof u.secondi === "number" && u.secondi < 15 * 60) || !scene.has(String(u.scena))) continue;
    if (typeof u.scena_da === "string") scene.add(u.scena_da);
    scritte.push({ voci: typeof u.richiesta === "string" && u.richiesta ? u.richiesta.split(",") : [], punto: typeof u.punto === "number" ? u.punto : undefined, ultima: n === 0 });
  }
  if (!scritte.length) return null;
  let punto: number | undefined;
  const segna = (s: { punto?: number; ultima: boolean }) => { if (s.ultima) punto = s.punto; };
  const adesso = new Map(lista(l.scena.stato.items).map((e) => [String(e.id), e]));
  // ciò che è chiesto, sommato per elemento
  const somma = new Map<string, { dx: number; dy: number }>(), assoluti = new Set<string>();
  let altre = false, chieste = 0, fatte = 0;
  for (const o of ops) {
    if (o.op === "aggiungi") continue;
    if (o.op !== "sposta") { altre = true; continue; }
    for (const i of o.id ?? []) {
      const id = String(vero(i)), e = adesso.get(id), v = somma.get(id) ?? { dx: 0, dy: 0 };
      if (o.x != null || o.y != null) assoluti.add(id);
      if (o.rot != null && Math.abs((((Number(o.rot) - (Number(e?.rot) || 0)) % 360) + 540) % 360 - 180) > TOLLERANZA) altre = true;
      somma.set(id, { dx: v.dx + (Number(o.dx) || 0), dy: v.dy + (Number(o.dy) || 0) });
    }
  }
  const tutta = await intera(ops, l.scena.stato.items, vero);
  const identica = tutta ? scritte.find((s) => s.voci.includes(tutta)) : undefined;
  const relative = [...somma].filter(([id, d]) => !assoluti.has(id) && (d.dx || d.dy));
  if (identica && relative.length) { segna(identica); return { quanto: "tutta", punto }; }
  if (somma.size && somma.size !== relative.length) altre = true;
  for (const [id, d] of relative) {
    chieste++;
    const e = adesso.get(id);
    if (!e) continue;
    const chiave = await breve(id), qui = [dec(e.x), dec(e.y)], vicini = (a: number, b: number) => Math.abs(a - b) <= TOLLERANZA * 10;
    let cur = qui;
    const stati = [qui], passi: number[][] = [];
    for (const s of scritte) {   // si torna indietro dal posto di adesso, una scrittura alla volta
      const voce = s.voci.map((x) => x.split(":")).find((v) => v.length === 5 && v[0] === chiave && vicini(Number(v[3]), cur[0]) && vicini(Number(v[4]), cur[1]));
      if (!voce) continue;
      const da = [Number(voce[1]), Number(voce[2])];
      passi.push([cur[0] - da[0], cur[1] - da[1]]);
      cur = da;
      // la mossa è ancora in vigore se da lì al posto di adesso si va tuttora nel verso chiesto, e i passi sommati non sono sullo stesso asse
      // «ancora» oltre la tolleranza: andata e ritorno da un mezzo centimetro lasciano mezzo centimetro di scarto, che non è una mossa
      const inVigore = [d.dx, d.dy].every((v, k) => !v || (qui[k] - da[k]) * Math.sign(v) > Math.min(TOLLERANZA * 10, Math.abs(dec(v)) / 2));
      const trovata = inVigore && stati.some((st, i) => {
        const fra = passi.slice(i);
        return [0, 1].every((k) => fra.filter((p) => p[k]).length <= 1 && vicini(st[k] - da[k], dec(k ? d.dy : d.dx)));
      });
      stati.push(da);
      if (trovata) { fatte++; segna(s); break; }
    }
  }
  const nate = scritte.flatMap((s) => s.voci.filter((x) => x.startsWith("+")).map((x) => ({ s, v: x.slice(1).split(":") })));
  for (const o of ops.filter((x) => x.op === "aggiungi")) {
    chieste++;
    const h = await tipoAggiunta(o), i = nate.findIndex(({ v }) => v[0] === h && Math.abs(Number(v[1]) - dec(o.x)) <= TOLLERANZA * 10 && Math.abs(Number(v[2]) - dec(o.y)) <= TOLLERANZA * 10 && !!v[3] && v[3].split("+").every((id) => adesso.has(id)));
    if (i >= 0) { segna(nate[i].s); nate.splice(i, 1); fatte++; }
  }
  return !fatte ? null : { quanto: fatte === chieste && !altre ? "tutta" : "parte", punto };
}
/** modifica già scritta: la scena che si legge è quella DOPO, e un modello piccolo la scambia per la partenza. Gli si dice dov'era ogni elemento spostato */
function giaApplicato(pr: Preparato, operazioni: unknown[]) {
  const elementi = lista(pr.l.scena.stato.items);
  return operazioni.map(oggetto).filter((o) => o.op === "sposta" && (Number(o.dx) || Number(o.dy))).flatMap((o) =>
    (Array.isArray(o.id) ? o.id : [o.id]).flatMap((id): Record<string, unknown>[] => {
      const e = elementi.find((x) => String(x.id) === String(pr.vero(id))), x = Number(e?.x), y = Number(e?.y);
      return e && Number.isFinite(x) && Number.isFinite(y) ? [{ id, prima: { x: Math.round(x - (Number(o.dx) || 0)), y: Math.round(y - (Number(o.dy) || 0)) }, adesso: { x: Math.round(x), y: Math.round(y) } }] : [];
    })).slice(0, 20);
}
/** uno scatto del codice di conferma, e quante scritture recenti rende la porta (0150) */
const SCATTO = 5 * 60_000, TETTO_RECENTI = 60;
/** le domande che dipendono dal momento, non dalla richiesta */
const DEL_MOMENTO = ["salvato_adesso", "gia_fatta"];
/** ciò che la persona ha visto fra le domande: entra nel codice di conferma */
const firma = (chiedi: Domanda[]) => chiedi.map((c) => c.codice + ":" + [...c.elementi].sort().join(",")).sort().join(";");
/** tutto ciò che anteprima e scrittura calcolano allo stesso modo: la scena, il motore, la destinazione, le domande */
async function prepara(p: PortaModifica, q: Richiesta, l: Letto): Promise<Preparato | ({ ok: false } & Rifiuto)> {
  const masc = maschera(l.scena.stato);
  const esito = applicaOperazioni(masc.stato, masc.operazioni(q.operazioni), { idMassimoNoto: typeof l.info.id_massimo === "number" ? l.info.id_massimo : undefined });
  if (!esito.ok) {
    const errori = esito.errori.slice(0, 10).map((x) => ({ ...x, testo: x.testo.slice(0, 300) }));
    return rifiuta("Change not possible: nothing was written. " + errori[0].testo, "operazioni_non_valide", { errori });
  }
  if (l.r.bloccato === true) return rifiuta(RIFIUTI.bloccato_progetto, "bloccato_progetto");
  const dove = destinazione(l, q);
  if (dove.tipo !== "sede" && l.scene.length >= MAX_SCENE) return rifiuta(`The project already has ${l.scene.length} scenes (at most ${MAX_SCENE}): the user must remove some in the editor before a new version can be made.`, "troppe_scene");
  let chiedi: Domanda[] = [...esito.chiedi];
  const note: string[] = [], persone: Record<string, string> = {};
  const tolti = new Set(esito.tolti);
  // in-ear rimasto senza persona: il motore lo dice due volte (proposta e avviso C14); alla persona si fa UNA domanda sola
  const inEar = new Set(esito.proposte.filter((x) => x.codice === "in_ear").flatMap((x) => x.elementi));
  if (inEar.size && chiedi.some((c) => c.codice === "toglie")) {
    chiedi = chiedi.filter((c) => !(c.regola === "C14" && c.elementi.some((x) => inEar.has(x)))).map((c) => c.codice === "toglie" ? { ...c, testo: c.testo + "; their in-ear would stay: ask in the SAME question whether to remove it too (see `proposte`)" } : c);
  }
  const prima = lista(masc.stato.items);
  const mixer = prima.filter((e) => tolti.has(String(e.id)) && /mix|hearback|aviom/i.test(String(e.type)));
  if (mixer.length) {
    const tabella = await p.mixerini(q.id);
    if (tabella.trim()) {
      const citato = mixer.some((e) => typeof e.label === "string" && e.label.trim() && tabella.toLowerCase().includes(e.label.trim().toLowerCase()));
      chiedi.push({ codice: "mixer_in_tabella", elementi: mixer.map((e) => String(e.id)), testo: `a personal mixer is removed and the event sheet has a mixer table (section mixerini)${citato ? " that names it" : ""}: the table is not updated by this change` });
    }
  }
  if (tolti.size) {
    const alias = new Map([...tolti].map((x) => [String(masc.vero(x)), String(x)]));
    const citate = (await p.organico(q.id)).filter((x) => alias.has(String(oggetto(x.posto).item)));
    const posto = (x: Record<string, unknown>) => alias.get(String(oggetto(x.posto).item))!;
    if (citate.length) {
      for (const x of citate.slice(0, 20)) persone[posto(x)] = pulisciTesto(String(x.nome ?? ""), 60);
      chiedi.push({ codice: "persona_in_organico", elementi: citate.map(posto), testo: "a person of the line-up (organico) is seated at a removed element: they would be left without a place (names in dati_utente.persone_in_organico)" });
    }
  }
  // l'ora del salvataggio del PROGETTO (non dei punti di cronologia, che nascono ogni 10 minuti); «non lo so» vale come «una persona»
  const secondi = typeof l.r.salvato_da_secondi === "number" ? l.r.salvato_da_secondi : null;
  if (secondi === null || (secondi < 60 && l.info.salvato_da_assistente !== true)) {
    chiedi.push({ codice: "salvato_adesso", elementi: [], testo: "the project may have been saved less than a minute ago by the editor: someone may be drawing right now" });
  } else if (secondi < 60) note.push("The project was saved less than a minute ago (by the assistant).");
  const siSomma = (Array.isArray(q.operazioni) ? q.operazioni : []).map(oggetto).some((o) => o.op === "aggiungi" || (o.op === "sposta" && (Number(o.dx) || Number(o.dy))));
  // senza l'elenco delle scritture recenti non si può escludere un doppione: lo si dice e non si scrive
  if (siSomma && !Array.isArray(l.info.recenti)) return rifiuta("The recent changes could not be read, so a repeat cannot be excluded: nothing was written. Try again in a moment.", "controllo_non_riuscito");
  const fatta = await giaFatta(l, q.operazioni, masc.vero), rifatta = fatta?.quanto ?? null;
  const richiesta = await improntaScrittura(q.operazioni, l.scena.stato.items, oggetto(masc.vero(esito.stato)).items, masc.vero);
  if (!rifatta && siSomma && lista(l.info.recenti).length >= TETTO_RECENTI) chiedi.push({ codice: "troppe_recenti", elementi: [], testo: "many changes in the last minutes: it cannot be checked whether this one was already made" });
  if (rifatta) chiedi.push({ codice: "gia_fatta", elementi: [], testo: "this change IS ALREADY APPLIED (written a few minutes ago): the positions you read now already include it. This preview shows a SECOND application on top of it" });
  if (conLink(l)) note.push("This version has been shared with a link: it is left as it is and a new version is made.");
  if (l.r.link_attivi === true || l.info.link === true) note.push("The project is shared with a link: whoever has a link that follows the latest version sees the change at once.");
  // il codice comprende le domande mostrate. L'unica che dipende dall'ora può sparire fra anteprima e scrittura: allora vale anche il codice che la comprendeva
  // vale dai 10 ai 15 minuti (quanto si guardano le scritture recenti) e non torna buono dopo un annulla
  const ora = Math.floor(Date.now() / SCATTO), annulli = String(l.info.ultimo_annullo ?? "");
  const codice = (domande: Domanda[], scatto = ora) => codiceConferma({ progetto: q.id, scena: l.scena.id, versione: l.scena.versione, dove: [dove.chiave, firma(domande), scatto, annulli].join("|") }, q.operazioni);
  const conferma = await codice(chiedi);
  if (!conferma) return rifiuta("Invalid operations.", "operazioni_non_valide");
  const accettati: string[] = [], varianti: string[] = [];
  // si SCRIVE col codice di adesso (o con quello che aveva in più la domanda sparita); si RICONOSCE la richiesta ripetuta con ogni combinazione delle domande «del momento»
  const ferme = chiedi.filter((c) => !DEL_MOMENTO.includes(c.codice));
  for (const scatto of [ora, ora - 1, ora - 2]) {
    accettati.push((await codice(chiedi, scatto))!);
    if (!chiedi.some((c) => c.codice === "salvato_adesso")) accettati.push((await codice([...chiedi, { codice: "salvato_adesso", elementi: [], testo: "" }], scatto))!);
    for (let n = 0; n < 1 << DEL_MOMENTO.length; n++) {
      varianti.push((await codice([...ferme, ...DEL_MOMENTO.filter((_, i) => n & (1 << i)).map((c) => ({ codice: c, elementi: [], testo: "" }))], scatto))!);
    }
  }
  return { l, e: esito, dove, richiesta, rifatta, punto: fatta?.punto, voluta: q.ancora === true, conferma, accettati, varianti, chiedi, note, persone, originali: masc.originali, vero: masc.vero };
}

function datiUtente(pr: Preparato, extra: Record<string, unknown> = {}) {
  return compatto({
    scena_nome: pulisciTesto(pr.l.scena.nome, 80) || undefined,
    etichette: primi(pr.e.dati_utente.etichette, TETTI.etichette),
    etichette_prima: primi(pr.e.dati_utente.etichette_prima, TETTI.etichette),
    originali: primi(pr.originali, 20),
    persone_in_organico: primi(pr.persone, 20),
    riassunto: pr.e.riassunto.length ? pr.e.riassunto.slice(0, 12).map((x) => pulisciTesto(x, 100)) : undefined,
    ...extra,
  });
}

/** `controlla_disposizione` con `operazioni`: legge e calcola, non scrive niente */
export async function anteprima(p: PortaModifica, q: Richiesta): Promise<Risultato> {
  const l = await leggiScena(p, q.id, q.scena);
  if ("ok" in l) return l;
  const pr = await prepara(p, q, l);
  if ("ok" in pr) return pr;
  const stato = pr.e.stato as unknown as { stage?: { w?: number; d?: number; blocks?: { x: number; y: number; w: number; d: number }[] }; items: ElDoc[] };
  let c: Controllo;
  try {
    c = controlla({ palco: { w: stato.stage?.w ?? 0, d: stato.stage?.d ?? 0, blocks: stato.stage?.blocks }, items: stato.items, modo: "esistente", conAltezze: false, solo: pr.e.toccati });
  } catch (e) {
    p.log("mcp: controllo: errore interno nell'anteprima (" + (e instanceof Error ? e.name : "?") + ")");
    return rifiuta("The check failed (internal error): nothing was written.", "errore_del_servizio");
  }
  return {
    ok: true,
    risposta: {
      ...c, id: q.id, link: linkProgetto(q.id), scena: pr.l.scena.indice - 1, scene_totali: pr.l.scene.length,
      anteprima: compatto({
        scena_id: pr.l.scena.id, dove: pr.dove.tipo, conferma: pr.rifatta && !pr.voluta ? "gia_applicata" : pr.conferma, nessun_cambiamento: pr.e.nessun_cambiamento || undefined,
        punto_gia_scritto: pr.rifatta && !pr.voluta ? pr.punto : undefined,
        gia_applicato: pr.rifatta === "tutta" && !pr.voluta ? giaApplicato(pr, q.operazioni as unknown[]) : undefined,
        cambia: pr.rifatta === "tutta" && !pr.voluta ? [] : corti(pr.e.cambia, TETTI.cambia), conti: pr.e.conti, avvisi_nuovi: corti(pr.e.avvisi_nuovi, TETTI.avvisi),
        chiedi: corti(pr.chiedi as Motivo[], TETTI.chiedi), proposte: corti(pr.e.proposte, TETTI.proposte),
        note: ["`errori`, `avvisi`, `note` and `voto` above cover only the elements this change touches.", ...pr.note],
        prossimo_passo: pr.rifatta === "tutta" && !pr.voluta
          ? "THIS CHANGE IS ALREADY DONE: it was applied a few minutes ago and the positions you read now (here and in leggi_progetto) are its result, not the starting point: `gia_applicato` shows where each moved element was BEFORE and where it is now. Nothing to write, and there is no code to write it. Answer now: tell the person it is already done, once; do not say it is missing. Only if they say they want it a second time, run this preview again with `ancora: true`."
          : pr.rifatta === "parte" && !pr.voluta
          ? "PART OF THIS IS ALREADY DONE (applied a few minutes ago: what you read now includes it), so there is no code to write it all. Tell the person, and preview again with ONLY the operations that are still new. Only if they want the done part a second time too, preview with `ancora: true`."
          : pr.chiedi.length && pr.chiedi.every((c) => c.codice === "senza_nome")
          ? "Nothing has been written. If the person's words already pick the element (where it is, or which one), call modifica_palco now with the same id, scena = scena_id, operazioni, conferma and confermato_dalla_persona: true; otherwise ask which one."
          : pr.chiedi.length
          ? "Nothing has been written. Tell the person what changes, ask ONE question covering `chiedi` (and `proposte`), and only after their yes call modifica_palco with the same id, scena = scena_id, operazioni, conferma and confermato_dalla_persona: true."
          : "Nothing has been written. The change is small and clear: call modifica_palco with the same id, scena = scena_id, operazioni and conferma, then say what changed and offer to undo.",
      }),
      dati_utente: datiUtente(pr),
    },
  };
}

/** la stessa richiesta già scritta (rete caduta dopo la scrittura): la versione nuova ha per id il codice, non ne nasce una seconda */
function giaScritta(q: Richiesta, l: Letto, codici: string[]): Risultato | null {
  const sid = codici.filter((c) => /^[0-9a-f]{16}$/.test(c)).map((c) => "V" + c).find((v) => l.scene.some((x) => x.id === v));
  if (!sid) return null;
  const punto = oggetto(l.info.punti)[sid], aperta = l.r.attiva === sid;
  const note = ["This exact change had already been written: nothing was done a second time."];
  if (!aperta) note.push("That version exists but it is not the one open in the editor (the person may have gone back to another one): tell them.");
  return { ok: true, risposta: compatto({ ok: true, id: q.id, link: linkProgetto(q.id), scena_id: sid, gia_applicata: true, scena_attiva: aperta, punto: typeof punto === "number" ? punto : undefined, annulla: typeof punto === "number" ? `To undo: modifica_palco with id and annulla: ${punto}.` : undefined, note }) };
}

/** `modifica_palco` con le operazioni: scrive solo col codice dell'anteprima e, se c'è da chiedere, col sì della persona */
export async function scrivi(p: PortaModifica, q: Richiesta & { conferma: string; si?: boolean }): Promise<Risultato> {
  const l = await leggiScena(p, q.id, q.scena);
  if ("ok" in l) return l;
  const identica = giaScritta(q, l, [q.conferma]);
  if (identica) return identica;
  const pr = await prepara(p, q, l);
  if ("ok" in pr) return pr;
  // risposta persa e anteprima rifatta: la domanda «salvato adesso» può esserci o no, il codice cambia ma la modifica è la stessa
  const ripetuta = (pr.accettati.includes(q.conferma) || q.conferma === "gia_applicata") && giaScritta(q, l, pr.varianti);
  if (ripetuta) return ripetuta;
  if (pr.rifatta && !pr.accettati.includes(q.conferma)) {
    return rifiuta("Nothing was written: this change (or part of it) IS ALREADY APPLIED, a few minutes ago. Do not retry: tell the person. Only if they say they want it a second time, preview again with `ancora: true`." + (pr.punto !== undefined ? ` To take that change back instead: modifica_palco with annulla: ${pr.punto}.` : ""), "gia_fatta");
  }
  if (!pr.accettati.includes(q.conferma)) {
    return rifiuta("The confirmation code does not match: nothing was written. The scene or the request changed after the preview (or your change is already there: check with leggi_progetto). Run controlla_disposizione again with the same operazioni.", "conferma_non_valida");
  }
  if (pr.chiedi.length && q.si !== true) {
    return rifiuta("Ask the person first: nothing was written. After their yes, call again with confermato_dalla_persona: true.", "serve_il_si", { chiedi: corti(pr.chiedi as Motivo[], TETTI.chiedi) });
  }
  if (pr.e.nessun_cambiamento) return { ok: true, risposta: { ok: true, id: q.id, link: linkProgetto(q.id), scena_id: pr.l.scena.id, nessun_cambiamento: true } };
  const nuova = pr.dove.tipo === "sede" ? null : compatto({
    tipo: pr.dove.tipo === "alternativa" ? "alternativa" : "versione", id_nuovo: "V" + q.conferma, variante: pr.dove.nome,
    cosa_cambiato: pulisciTesto(pr.e.riassunto.join(" · "), 200) || undefined,
  });
  // la porta tiene il riassunto fino a 2048 byte: si accorcia finché ci sta
  const voci = vociDi(pr.e);
  const riassunto = () => ({ scena: pulisciTesto(pr.l.scena.nome, 40), operazioni: voci, impronta: pr.richiesta });
  while (voci.length && new TextEncoder().encode(JSON.stringify({ ...riassunto(), impronta: undefined })).length > 2000) voci.pop();
  const r = await p.palco("scrivi", { p_id: q.id, p_scena: pr.l.scena.id, p_versione_scena: pr.l.scena.versione, p_stato: pr.vero(pr.e.stato), p_nuova: nuova, p_riassunto: riassunto() });
  if (r?.ok !== true) {
    // due scritture identiche insieme: la seconda trova il lavoro già fatto, non un errore oscuro
    const dopo = await leggiScena(p, q.id, q.scena);
    if (!("ok" in dopo)) {
      // con `ancora` la prima è già scritta per definizione: vale solo il codice di QUESTA, sennò si direbbe «scritta» una seconda volta mai avvenuta
      const gia = giaScritta(q, dopo, pr.rifatta ? [q.conferma] : [q.conferma, ...pr.varianti]);
      if (gia) return gia;
      if (!pr.rifatta && dopo.scena.versione !== pr.l.scena.versione && (await giaFatta(dopo, q.operazioni, pr.vero))?.quanto === "tutta") {
        return { ok: true, risposta: { ok: true, id: q.id, link: linkProgetto(q.id), scena_id: dopo.scena.id, gia_applicata: true, note: ["This change had already been written: nothing was done a second time."] } };
      }
    }
    return rifiutoDellaPorta(r);
  }
  const scritta = oggetto(r.scena);
  if (r.nessun_cambiamento === true) return { ok: true, risposta: { ok: true, id: q.id, link: linkProgetto(q.id), scena_id: pr.l.scena.id, nessun_cambiamento: true } };
  const note = [...pr.note];
  if (nuova && r.planimetria === "troppo_grande") note.push("The new version has NO floor plan (background image): it was too large to copy. Tell the person.");
  if (nuova && r.planimetria === "assente") note.push("The new version has no floor plan (background image): the scene it comes from had none.");
  const avanzate = r.funzioni_avanzate_aperte === true;
  if (avanzate) note.push("Advanced functions are open in this project: the channel list and the other lists are not updated by this change.");
  return {
    ok: true,
    risposta: compatto({
      ok: true, id: q.id, link: linkProgetto(q.id), scena_id: typeof scritta.id === "string" ? scritta.id : pr.l.scena.id,
      dove: pr.dove.tipo, scena_attiva: r.attivata === true || undefined,
      punto: typeof r.punto === "number" ? r.punto : undefined,
      annulla: typeof r.punto === "number" ? `To undo: modifica_palco with id and annulla: ${r.punto}.` : undefined,
      cambia: corti(pr.e.cambia, TETTI.cambia), conti: pr.e.conti, proposte: pr.e.proposte.length ? corti(pr.e.proposte, TETTI.proposte) : undefined,
      righe_liste_tolte: avanzate && pr.e.righe_liste_tolte ? pr.e.righe_liste_tolte : undefined,
      note: note.length ? note : undefined,
      dati_utente: datiUtente(pr),
    }),
  };
}

/** `modifica_palco` con `annulla`: toglie la versione appena nata o riporta la scena, se nessuno l'ha toccata */
export async function annulla(p: PortaModifica, id: string, punto: number): Promise<Risultato> {
  const r = await p.palco("annulla", { p_id: id, p_punto: punto });
  if (r?.ok !== true) return rifiutoDellaPorta(r, true);
  return {
    ok: true,
    risposta: compatto({
      ok: true, id, link: linkProgetto(id), annullato_punto: punto, nessun_cambiamento: r.nessun_cambiamento === true || undefined,
      versione_tolta: typeof r.versione_tolta === "string" && /^V[a-z0-9]{1,20}$/.test(r.versione_tolta) ? r.versione_tolta : undefined,
      note: r.link_attivi === true ? ["The project is shared with a link: a link that follows the latest version shows the restored drawing at once."] : undefined,
    }),
  };
}
