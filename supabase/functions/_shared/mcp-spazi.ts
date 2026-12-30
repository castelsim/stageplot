// supabase/functions/_shared/mcp-spazi.ts
//
// N8-2 (25/12/2026): gli SPAZI DEDICATI (scaletta, organico) visti dal connettore MCP. Le porte SQL sono quelle della 0125
// (`mcp_spazio_leggi`, `mcp_spazio_modifica` e le due `mcp_utente_*`): qui sta la parte TypeScript:
//   · la tabella dei campi di ogni spazio (UNA sola, da cui escono la validazione, l'elenco `campi` della lettura e i test);
//   · la validazione delle operazioni nella forma PIATTA pubblicata (`{op, id?, dopo?, valori?, voci?, righe?}`), per spazio, dentro il server;
//   · la traduzione verso le operazioni dell'SQL e la rimappatura degli errori in messaggi che dicono cosa fare;
//   · la forma delle uscite (ogni testo dell'utente solo dentro `dati_utente`).
// Niente SQL nuovo: l'SQL resta l'ultima parola (rifà la validazione intera e scrive tutto o niente).
import { pulisciTesto } from "./mcp-documento.ts";

export type Spazio = "scaletta" | "organico";
export const SPAZI: readonly Spazio[] = ["scaletta", "organico"];

type Tipo =
  | { t: "testo"; max: number }
  | { t: "enum"; v: readonly string[] }
  | { t: "bool" }
  | { t: "ids"; max: number }
  | { t: "intero"; min: number; max: number }
  | { t: "oggetto"; chiavi: readonly string[]; nota: string };

const TIPI_VOCE = ["brano", "intro", "pausa", "bis", "cambio", "porte", "parlato", "intervento", "fine"] as const;
const IN_SCENA = ["tutti", "orchestra", "band", "voci", "nessuno", "altro"] as const;
const FAMIGLIE = ["archi", "legni", "ottoni", "percussioni", "ritmica", "voci", "direzione", "ospiti", "presentazione", "interventi"] as const;
const MICROFONI = ["radio_mano", "radio_asta", "bodypack", "headset", "filo", "condiviso", "nessuno"] as const;

/** i campi scrivibili di ogni spazio (gli stessi che accetta `sp_scaletta_norm` / `sp_organico_norm`) */
export const CAMPI: Record<Spazio, Record<string, Tipo>> = {
  scaletta: {
    tipo: { t: "enum", v: TIPI_VOCE }, titolo: { t: "testo", max: 100 }, canta: { t: "testo", max: 160 }, canta_p: { t: "ids", max: 40 },
    parla: { t: "testo", max: 160 }, parla_p: { t: "ids", max: 40 }, in_scena: { t: "enum", v: IN_SCENA }, in_scena_nota: { t: "testo", max: 80 },
    scena: { t: "testo", max: 40 }, microfoni_manuale: { t: "oggetto", chiavi: ["n", "tipo", "nota"], nota: "{n: 0-99, tipo?, nota?}" },
    ora: { t: "testo", max: 20 }, durata: { t: "testo", max: 8 }, dove: { t: "testo", max: 40 }, note_fonico: { t: "testo", max: 160 },
    note: { t: "testo", max: 160 }, fonte: { t: "testo", max: 80 }, stato: { t: "enum", v: ["ok", "da_chiarire"] }, eseguito: { t: "bool" },
  },
  organico: {
    nome: { t: "testo", max: 60 }, ruolo: { t: "testo", max: 40 }, famiglia: { t: "enum", v: FAMIGLIE }, posto: { t: "oggetto", chiavi: ["item", "seat"], nota: "{item, seat: 1|2}" },
    microfono: { t: "enum", v: MICROFONI }, quanti: { t: "intero", min: 1, max: 99 }, stato: { t: "enum", v: ["confermato", "da_chiarire", "assente"] },
    note: { t: "testo", max: 160 }, fonte: { t: "testo", max: 80 },
  },
};
/** in sola lettura: li aggiunge la lettura (numero progressivo e microfoni calcolati); la scrittura li rifiuta, quindi si tolgono prima di riscrivere */
export const SOLO_LETTURA: Record<Spazio, readonly string[]> = { scaletta: ["n", "microfoni"], organico: [] };

const OPERAZIONI: Record<Spazio, readonly string[]> = {
  scaletta: ["aggiungi", "cambia", "togli", "sposta", "sostituisci_tutto", "copia_da"],
  organico: ["aggiungi", "cambia", "togli", "importa", "sostituisci_tutto"],
};
export const MAX_OPERAZIONI = 50;

const compatta = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const descriviTipo = (t: Tipo): string =>
  t.t === "testo" ? `text ≤${t.max}` : t.t === "enum" ? t.v.join("|") : t.t === "bool" ? "true|false" : t.t === "ids" ? "person ids from organico (p1…), ≤" + t.max
  : t.t === "intero" ? `integer ${t.min}-${t.max}` : t.nota;

/** `campi` della lettura: cosa ha ogni voce e cosa si può scrivere (≤ ~900 caratteri di JSON) */
export function campiDi(spazio: Spazio): Record<string, unknown> {
  const c = CAMPI[spazio];
  return compatta({
    scrivibili: Object.fromEntries(Object.entries(c).map(([k, t]) => [k, descriviTipo(t)])),
    solo_lettura: SOLO_LETTURA[spazio].length ? ["id", ...SOLO_LETTURA[spazio]] : ["id"],
    operazioni: OPERAZIONI[spazio],
    nota: spazio === "scaletta"
      ? "id is given by the server (s1…). ora «HH:MM»; durata digits only. `cambia` merges `valori`; null removes a field. Only brano and bis are numbered; `n` and `microfoni` are computed (ignored if you send back what you read)."
      : "id is given by the server (p1…). Name and role in separate fields. No phone numbers or emails. `importa` takes `righe` [{ruolo, nome}].",
  });
}

export type ErroreOp = { errore: string; spazio: Spazio | "orari"; op?: string; posizione?: number; campo?: string; ammessi?: unknown; come_correggere: string };
const chiaveVuota = (v: unknown) => typeof v !== "object" || v === null || Array.isArray(v);

/** convalida UN valore di un campo; ritorna il messaggio del problema o null */
function controllaCampo(t: Tipo, v: unknown): string | null {
  if (v === null) return null;   // null = toglie il campo (cambia) o lo lascia vuoto
  switch (t.t) {
    case "testo": return typeof v === "string" || typeof v === "number" ? (String(v).length > t.max ? `at most ${t.max} characters` : null) : "must be text";
    case "enum": return typeof v === "string" && t.v.includes(v) ? null : "one of: " + t.v.join(", ");
    case "bool": return typeof v === "boolean" ? null : "true or false";
    case "intero": return typeof v === "number" && Number.isInteger(v) && v >= t.min && v <= t.max ? null : `integer from ${t.min} to ${t.max}`;
    case "ids": return Array.isArray(v) && v.length <= t.max && v.every((x) => typeof x === "string" && /^p[0-9]{1,6}$/.test(x)) ? null : `a list of person ids like "p3" (at most ${t.max}), taken from leggi_scheda(spazio: "organico")`;
    case "oggetto": return !chiaveVuota(v) && Object.keys(v as object).every((k) => t.chiavi.includes(k)) ? null : "an object " + t.nota;
  }
}

/** una voce o persona nella forma della LETTURA (testi dentro `dati_utente`, più `n` e `microfoni`) → la forma di scrittura (campi piatti, senza i calcolati).
 *  Chi rilegge e riscrive (sostituisci_tutto) o copia una voce (aggiungi) non deve toglierli a mano. Un `dati_utente` non-oggetto resta com'è (poi lo rifiuta la convalida). */
export function daLettura(spazio: Spazio, v: unknown): unknown {
  if (chiaveVuota(v)) return v;
  const { dati_utente: du, ...resto } = v as Record<string, unknown>;
  for (const k of SOLO_LETTURA[spazio]) delete resto[k];
  if (du === undefined) return resto;
  return chiaveVuota(du) ? { ...resto, dati_utente: du } : { ...resto, ...(du as Record<string, unknown>) };
}

/** un oggetto di valori (di una voce o di una persona) contro la tabella dei campi; `conId` = l'id è ammesso (aggiungi, sostituisci_tutto) */
function controllaValori(spazio: Spazio, op: string, pos: number, valori: unknown, conId: boolean): ErroreOp | null {
  const c = CAMPI[spazio];
  const base = { spazio, op, posizione: pos };
  if (chiaveVuota(valori)) return { errore: "campo_non_valido", ...base, campo: "valori", come_correggere: "`valori` must be an object of fields: see `campi` in leggi_scheda(spazio)." };
  for (const [k, v] of Object.entries(valori as Record<string, unknown>)) {
    if (k === "id") {
      if (!conId) return { errore: "campo_non_valido", ...base, campo: "id", come_correggere: "The id of an existing item never changes: pass it as `id` of the operation, not inside `valori`." };
      if (typeof v !== "string" || !/^[sp][0-9]{1,6}$/.test(v)) return { errore: "campo_non_valido", ...base, campo: "id", come_correggere: "An explicit id looks like s12 (scaletta) or p12 (organico). Leave `id` out and the server assigns the next free one." };
      continue;
    }
    if (SOLO_LETTURA[spazio].includes(k)) {
      return { errore: "campo_non_valido", ...base, campo: k, ammessi: Object.keys(c), come_correggere: `\`${k}\` is computed by the server and cannot be written: remove it (leggi_scheda adds it only for reading).` };
    }
    const t = c[k];
    if (!t) {
      const contatto = /^(tel|telefono|cellulare|email|mail|contatto|contatti)$/i.test(k);
      return { errore: "campo_non_valido", ...base, campo: k, ammessi: ["id", ...Object.keys(c)],
        come_correggere: contatto ? "No phone numbers or emails in these spaces: contacts stay in the sheet sections (logistica, info)." : `Unknown field «${pulisciTesto(k, 30)}»: use only the fields listed in \`ammessi\`.` };
    }
    const problema = controllaCampo(t, v);
    if (problema) return { errore: "campo_non_valido", ...base, campo: k, ammessi: descriviTipo(t), come_correggere: `\`${k}\`: ${problema}.` };
  }
  return null;
}

/** la forma piatta di un'operazione, come arriva dallo schema pubblicato */
export type OperazionePiatta = { op: string; id?: string; dopo?: string; valori?: Record<string, unknown>; voci?: Record<string, unknown>[]; righe?: Record<string, unknown>[] };

/** convalida le operazioni per lo spazio e le traduce per la RPC; il primo errore ferma tutto (tutte o nessuna) */
export function preparaOperazioni(spazio: Spazio, operazioni: OperazionePiatta[]): { ok: true; sql: Record<string, unknown>[] } | { ok: false; errore: ErroreOp } {
  const el = spazio === "scaletta" ? "voce" : "persona";
  const elenco = spazio === "scaletta" ? "voci" : "persone";
  const sql: Record<string, unknown>[] = [];
  for (let i = 0; i < operazioni.length; i++) {
    const o = operazioni[i], pos = i + 1, base = { spazio, op: o.op, posizione: pos };
    if (!OPERAZIONI[spazio].includes(o.op)) {
      return { ok: false, errore: { errore: "operazione_non_valida_per_spazio", ...base, ammessi: OPERAZIONI[spazio],
        come_correggere: o.op === "sposta" ? "Only the scaletta can be reordered (the organico has no order that matters): use `cambia`/`togli`." : o.op === "importa" ? "`importa` (a list of {ruolo, nome}) exists only for the organico: for the scaletta use `aggiungi` or `sostituisci_tutto`." : `Use one of: ${OPERAZIONI[spazio].join(", ")}.` } };
    }
    const manca = (campo: string, perche: string): { ok: false; errore: ErroreOp } => ({ ok: false, errore: { errore: "campo_non_valido", ...base, campo, come_correggere: perche } });
    if (o.op === "aggiungi") {
      if (o.valori === undefined) return manca("valori", "`aggiungi` needs `valori` (the fields of the new item); `dopo` = an id or \"inizio\" (default: at the end).");
      const valori = daLettura(spazio, o.valori);
      const e = controllaValori(spazio, "aggiungi", pos, valori, true); if (e) return { ok: false, errore: e };
      sql.push(compatta({ op: "aggiungi", [el]: valori, dopo: o.dopo }));
    } else if (o.op === "cambia") {
      if (!o.id) return manca("id", "`cambia` needs the `id` of the item (from leggi_scheda).");
      if (o.valori === undefined) return manca("valori", "`cambia` needs `valori`: only the fields to change (null removes a field).");
      const e = controllaValori(spazio, "cambia", pos, o.valori, false); if (e) return { ok: false, errore: e };
      sql.push({ op: "cambia", id: o.id, campi: o.valori });
    } else if (o.op === "togli") {
      if (!o.id) return manca("id", "`togli` needs the `id` of the item to remove.");
      sql.push({ op: "togli", id: o.id });
    } else if (o.op === "sposta") {
      if (!o.id) return manca("id", "`sposta` needs the `id` of the moment to move and `dopo` (the id it goes after, or \"inizio\").");
      if (!o.dopo) return manca("dopo", "`sposta` needs `dopo`: the id it goes after, or \"inizio\" for the top.");
      sql.push({ op: "sposta", id: o.id, dopo: o.dopo });
    } else if (o.op === "importa") {
      if (!Array.isArray(o.righe) || o.righe.length === 0) return manca("righe", "`importa` needs `righe`: a list of {ruolo, nome}, at most 300.");
      if (o.righe.length > 300) return manca("righe", "At most 300 rows per `importa`: split the list.");
      for (const r of o.righe) {
        if (chiaveVuota(r) || Object.keys(r).some((k) => k !== "ruolo" && k !== "nome")) return manca("righe", "Each row is exactly {ruolo, nome}: other fields are set afterwards with `cambia`.");
      }
      sql.push({ op: "importa", righe: o.righe });
    } else {   // sostituisci_tutto
      if (!Array.isArray(o.voci)) return manca("voci", `\`sostituisci_tutto\` needs \`voci\`: the complete new list of items (${el === "voce" ? "scaletta moments" : "organico people"}); anything not listed is removed.`);
      if (o.voci.length > (spazio === "scaletta" ? 200 : 300)) return manca("voci", `At most ${spazio === "scaletta" ? 200 : 300} items.`);
      const piatte = o.voci.map((x) => daLettura(spazio, x));
      for (let j = 0; j < piatte.length; j++) {
        const e = controllaValori(spazio, "sostituisci_tutto", pos, piatte[j], true);
        if (e) return { ok: false, errore: { ...e, come_correggere: `voci[${j}]: ` + e.come_correggere } };
      }
      sql.push({ op: "sostituisci_tutto", [elenco]: piatte });
    }
  }
  return { ok: true, sql };
}

// ── Uscite ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const txt = (v: unknown, max: number) => (typeof v === "string" ? pulisciTesto(v, max) : "");
const vuoto = (s: string) => (s === "" ? undefined : s);
const ID_VOCE = /^[sp][0-9]{1,6}$/;
const idOk = (v: unknown) => (typeof v === "string" && ID_VOCE.test(v) ? v : undefined);
const idsOk = (v: unknown) => (Array.isArray(v) ? v.filter((x) => typeof x === "string" && /^p[0-9]{1,6}$/.test(x)).slice(0, 40) : undefined);
const ORA = /^[0-9]{2}:[0-9]{2}( \(TBC\))?$/;
const DURATA = /^[0-9:.']{1,8}$/;

/** una voce della scaletta come la vede l'agente: i testi dell'utente solo dentro `dati_utente` */
export function voceLetta(v: Record<string, unknown>): Record<string, unknown> {
  const mm = v.microfoni_manuale && typeof v.microfoni_manuale === "object" ? v.microfoni_manuale as Record<string, unknown> : undefined;
  return compatta({
    id: idOk(v.id), n: num(v.n), tipo: typeof v.tipo === "string" && (TIPI_VOCE as readonly string[]).includes(v.tipo) ? v.tipo : undefined,
    ora: typeof v.ora === "string" && ORA.test(v.ora) ? v.ora : undefined, durata: typeof v.durata === "string" && DURATA.test(v.durata) ? v.durata : undefined,
    in_scena: typeof v.in_scena === "string" && (IN_SCENA as readonly string[]).includes(v.in_scena) ? v.in_scena : undefined,
    canta_p: idsOk(v.canta_p)?.length ? idsOk(v.canta_p) : undefined, parla_p: idsOk(v.parla_p)?.length ? idsOk(v.parla_p) : undefined,
    microfoni: num(v.microfoni),
    stato: v.stato === "da_chiarire" ? "da_chiarire" : v.stato === "ok" ? "ok" : undefined, eseguito: v.eseguito === false ? false : undefined,
    dati_utente: compatta({
      titolo: vuoto(txt(v.titolo, 100)), canta: vuoto(txt(v.canta, 160)), parla: vuoto(txt(v.parla, 160)), in_scena_nota: vuoto(txt(v.in_scena_nota, 80)),
      scena: vuoto(txt(v.scena, 40)), dove: vuoto(txt(v.dove, 40)), note_fonico: vuoto(txt(v.note_fonico, 160)), note: vuoto(txt(v.note, 160)), fonte: vuoto(txt(v.fonte, 80)),
      microfoni_manuale: mm && num(mm.n) !== undefined ? compatta({ n: num(mm.n), tipo: vuoto(txt(mm.tipo, 20)), nota: vuoto(txt(mm.nota, 80)) }) : undefined,
    }),
  });
}
/** una persona dell'organico */
export function personaLetta(p: Record<string, unknown>): Record<string, unknown> {
  const posto = p.posto && typeof p.posto === "object" ? p.posto as Record<string, unknown> : undefined;
  return compatta({
    id: idOk(p.id), famiglia: typeof p.famiglia === "string" && (FAMIGLIE as readonly string[]).includes(p.famiglia) ? p.famiglia : undefined,
    microfono: typeof p.microfono === "string" && (MICROFONI as readonly string[]).includes(p.microfono) ? p.microfono : undefined,
    quanti: num(p.quanti), stato: p.stato === "da_chiarire" || p.stato === "assente" || p.stato === "confermato" ? p.stato : undefined,
    dati_utente: compatta({
      nome: vuoto(txt(p.nome, 60)), ruolo: vuoto(txt(p.ruolo, 40)), note: vuoto(txt(p.note, 160)), fonte: vuoto(txt(p.fonte, 80)),
      posto: posto && txt(posto.item, 40) ? compatta({ item: txt(posto.item, 40), seat: num(posto.seat) }) : undefined,
    }),
  });
}
/** la lista breve della risposta a una scrittura: id e cosa lo riconosce, niente altro */
export function voceBreve(spazio: Spazio, v: Record<string, unknown>): Record<string, unknown> {
  return spazio === "scaletta"
    ? compatta({ id: idOk(v.id), tipo: typeof v.tipo === "string" && (TIPI_VOCE as readonly string[]).includes(v.tipo) ? v.tipo : undefined, dati_utente: compatta({ titolo: vuoto(txt(v.titolo, 100)) }) })
    : compatta({ id: idOk(v.id), dati_utente: compatta({ ruolo: vuoto(txt(v.ruolo, 40)), nome: vuoto(txt(v.nome, 60)) }) });
}

/** gli errori che l'SQL dà con `forma_non_valida`: le righe restano (pulite), e quelle che hanno una cura nota la dicono */
export function medicinaSql(righe: string[]): { codice: string; come_correggere?: string } {
  const t = righe.join(" ");
  if (/oscurati|•••/.test(t)) return { codice: "testo_oscurato", come_correggere: "The text read through this connection hides phone numbers and emails as «•••»: those masked texts can NOT be written back. Send only the fields that change (use `cambia`), never a whole list copied from a read, or put the real numbers in the app." };
  if (/id doppio|già usato in passato|id: forma/.test(t)) return { codice: "id_non_valido", come_correggere: "Do not choose ids: leave `id` out and the server gives the next free one. Ids of removed items are never reused." };
  if (/non è nell'organico/.test(t)) return { codice: "persona_non_trovata", come_correggere: "`canta_p`/`parla_p` take ids of people already in the organico: read them with leggi_scheda(spazio: \"organico\") (or add them with modifica_spazio first)." };
  if (/non trovato/.test(t)) return { codice: "id_non_trovato", come_correggere: "No item has that id: read the current ids with leggi_scheda(spazio) (the list may have changed)." };
  if (/oltre 200|oltre 300|da 1 a 50|supererebbe/.test(t)) return { codice: "troppo_grande", come_correggere: "Too much data for one call or for the sheet mirror: split the change into smaller operations." };
  return { codice: "dati_non_validi" };
}
