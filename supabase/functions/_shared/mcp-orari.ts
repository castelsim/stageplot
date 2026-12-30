// supabase/functions/_shared/mcp-orari.ts
//
// Lo spazio `orari` (0157, 29/12/2026) visto dal connettore: convocazioni e pasti, una riga alla volta. Esiste solo con l'interruttore `spazi_orari` acceso:
// spento, elenco degli strumenti e risposte sono quelli di prima, byte per byte (test con le impronte).
// Diverso da scaletta e organico: il TESTO delle sezioni resta la fonte e `aggiorna_sezione` / `aggiungi_nota` continuano a funzionare; qui non esiste «riscrivi tutto»
// (#641: spostare un orario riscrivendo la tabella aveva cancellato gli altri). Le regole le rifà l'SQL: qui stanno i nomi dei campi, la forma delle uscite e i messaggi in inglese.
import { pulisciTesto } from "./mcp-documento.ts";
import type { ErroreOp, OperazionePiatta } from "./mcp-spazi.ts";

const COMUNI = ["ora", "fine", "dove", "nota", "stato", "detto_da", "detto_il", "chiesto_a", "chiesto_il"] as const;
export const CAMPI_ORARI = {
  orario: ["giorno", "quando", "cosa", "chi", "presenza", ...COMUNI],
  pasto: ["testo", "quale", "per_chi", "quanti", "giorno", "se_ne_occupa", "paga", ...COMUNI],
} as const;
/** li aggiunge la lettura: chi copia una riga letta non deve toglierli a mano */
const SOLO_LETTURA = ["id", "giorno_vale", "dopo", "riga", "com_era", "cambiata_da", "cambiata_il", "manca"];
export const OPERAZIONI_ORARI = ["aggiungi", "cambia", "togli", "sposta", "com_era"] as const;

export const campiOrari = () => ({
  orario: {
    cosa: "text", giorno: "DD/MM or DD/MM/YYYY (without it the row takes the day of the row above: `giorno_vale`)", ora: "HH:MM", fine: "HH:MM", quando: "words instead of a time («sera», «circa 15:00»); not together with `ora`",
    chi: "text", dove: "text", nota: "text", presenza: "arrivo|a_leggio|sul_palco", stato: "da_chiarire|confermato", detto_da: "who said it", detto_il: "when", chiesto_a: "organizzatore|service|teatro|produzione", chiesto_il: "DD/MM (default today)",
  },
  pasto: {
    testo: "the whole line, OR the fields:", quale: "pranzo, cena…", per_chi: "text", quanti: "1-999", giorno: "DD/MM", ora: "HH:MM", fine: "HH:MM", dove: "text", se_ne_occupa: "who takes care of it", paga: "who pays (no commas), never how much",
    nota: "text", stato: "da_chiarire|confermato|non_serve", detto_da: "who said it", detto_il: "when", chiesto_a: "organizzatore|service|teatro|produzione", chiesto_il: "DD/MM (default today)",
  },
  solo_lettura: SOLO_LETTURA, operazioni: OPERAZIONI_ORARI,
  nota: "`aggiungi`: `valori` with `tipo` orario or pasto. `cambia` touches only that row and only those fields; null removes a field. A free-text meal takes `ora` alone only if it has a single time: otherwise send `testo`, or the fields starting from `quale`. " +
    "A new call time with no `giorno`, in a table with several days, is refused: ask which day. For a meal it is NOT asked: in an event of several days always send `giorno`. A confirmation (`stato`, `detto_da`) lapses when the time changes. `detto_da` and `detto_il` are kept as fields, not in the text. `chiesto_a` = the user has already asked them (never set it for a question nobody sent): the row then reads «chiesto il … da confermare» until `se_ne_occupa`, stato confermato or `chiesto_a` null. `com_era` puts a row back to its first words: check `giorno_vale`, those words may have no day of their own. If `manca` lists se_ne_occupa, ask who takes care of that meal.",
});

const oggetto = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
/** riga nella forma della lettura (testi dentro `dati_utente`) → campi piatti da scrivere */
function piatta(v: Record<string, unknown>): Record<string, unknown> {
  const { dati_utente: du, ...resto } = v;
  const o: Record<string, unknown> = du === undefined ? { ...resto } : oggetto(du) ? { ...resto, ...du } : { ...v };
  for (const k of SOLO_LETTURA) delete o[k];
  return o;
}

export function preparaOrari(operazioni: OperazionePiatta[]): { ok: true; sql: Record<string, unknown>[] } | { ok: false; errore: ErroreOp } {
  const sql: Record<string, unknown>[] = [];
  for (let i = 0; i < operazioni.length; i++) {
    const o = operazioni[i], base = { spazio: "orari" as const, op: o.op, posizione: i + 1 };
    const no = (campo: string, come_correggere: string, ammessi?: unknown): { ok: false; errore: ErroreOp } => ({ ok: false, errore: { errore: "campo_non_valido", ...base, campo, ammessi, come_correggere } });
    if (!(OPERAZIONI_ORARI as readonly string[]).includes(o.op)) {
      return { ok: false, errore: { errore: "operazione_non_valida_per_spazio", ...base, ammessi: OPERAZIONI_ORARI, come_correggere: "Call times and meals are changed one row at a time, so the other rows are never lost: use `aggiungi`, `cambia`, `togli`, `sposta` or `com_era`." } };
    }
    if (o.op === "aggiungi") {
      if (!oggetto(o.valori)) return no("valori", "`aggiungi` needs `valori`, with `tipo` = orario or pasto and its fields.");
      const v = piatta(o.valori);
      if (v.tipo !== "orario" && v.tipo !== "pasto") return no("tipo", "`tipo` says what the row is: orario (a call time) or pasto (a meal).", ["orario", "pasto"]);
      const ammessi = ["tipo", ...CAMPI_ORARI[v.tipo]];
      const ignoto = Object.keys(v).find((k) => !ammessi.includes(k));
      if (ignoto) return no(pulisciTesto(ignoto, 30), "Use only the fields listed in `ammessi`.", ammessi);
      sql.push({ op: "aggiungi", voce: v, ...(o.dopo === undefined ? {} : { dopo: o.dopo }) });
      continue;
    }
    if (!o.id) return no("id", `\`${o.op}\` needs the \`id\` of the row (from leggi_scheda with spazio "orari").`);
    if (o.op === "cambia") {
      if (!oggetto(o.valori) || Object.keys(o.valori).length === 0) return no("valori", "`cambia` needs `valori`: only the fields to change (null removes a field).");
      const ammessi: string[] = [...new Set([...CAMPI_ORARI.orario, ...CAMPI_ORARI.pasto])];
      const ignoto = Object.keys(o.valori).find((k) => !ammessi.includes(k));
      if (ignoto) return no(pulisciTesto(ignoto, 30), "Send only the fields that change, from those in `ammessi` (`id` and `tipo` never change).", ammessi);
      sql.push({ op: "cambia", id: o.id, campi: o.valori });
    } else if (o.op === "sposta") {
      if (!o.dopo) return no("dopo", "`sposta` needs `dopo`: the id it goes after, or \"inizio\". To change a time use `cambia` with `ora`: the Giornata view sorts by time by itself.");
      sql.push({ op: "sposta", id: o.id, dopo: o.dopo });
    } else sql.push({ op: o.op, id: o.id });
  }
  return { ok: true, sql };
}

const uno = (v: unknown, ammessi: readonly string[]) => (typeof v === "string" && ammessi.includes(v) ? v : undefined);
const ora = (v: unknown) => (typeof v === "string" && /^[0-9]{2}:[0-9]{2}$/.test(v) ? v : undefined);
const senzaVuoti = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== ""));
const TESTI = ["giorno", "giorno_vale", "quando", "cosa", "chi", "dove", "nota", "quale", "per_chi", "quanti", "se_ne_occupa", "paga", "detto_da", "detto_il", "chiesto_il", "com_era", "cambiata_il"] as const;

/** una riga come la vede l'agente: i testi dell'utente solo dentro `dati_utente` */
export function orarioLetto(v: Record<string, unknown>): Record<string, unknown> {
  const pasto = v.tipo === "pasto";
  const du: Record<string, unknown> = {};
  for (const k of TESTI) if (typeof v[k] === "string") du[k] = pulisciTesto(v[k] as string, 2000);
  if (typeof v.testo === "string") { if (pasto) du.testo = pulisciTesto(v.testo, 2000); else if (v.cosa === undefined) du.riga = pulisciTesto(v.testo, 2000); }   // la riga intera solo se non si è lasciata dividere
  const sopra = typeof v.dopo === "string" && /^(o[0-9]{1,6}|inizio)$/.test(v.dopo) ? v.dopo : undefined;
  return senzaVuoti({
    id: typeof v.id === "string" && /^o[0-9]{1,6}$/.test(v.id) ? v.id : undefined, tipo: pasto ? "pasto" : "orario", dopo: sopra, ora: ora(v.ora), fine: ora(v.fine),
    presenza: uno(v.presenza, ["arrivo", "a_leggio", "sul_palco"]), stato: uno(v.stato, ["da_chiarire", "confermato", "non_serve"]), cambiata_da: uno(v.cambiata_da, ["app", "chiave", "mcp"]),
    chiesto_a: uno(v.chiesto_a, ["organizzatore", "service", "teatro", "produzione"]),
    manca: Array.isArray(v.manca) && v.manca.includes("se_ne_occupa") ? ["se_ne_occupa"] : undefined, dati_utente: du,
  });
}

/** i rifiuti dell'SQL in inglese, ognuno con che cosa fare */
const RIMEDI: [RegExp, string, string][] = [
  [/oscurati|•••/, "testo_oscurato", "Phone numbers are read masked («•••») and cannot be written back: leave that field out, the real number stays where it is."],
  [/insieme oltre 60 caratteri/, "troppo_grande", "`quale` and `per_chi` together are at most 60 characters: shorten them, or move words to `nota`."],
  // prima i limiti: «quando: oltre 60 caratteri» non deve finire nel consiglio di `quando`
  [/oltre [0-9]+ (righe|caratteri)|troppe righe|da 1 a 50/, "troppo_grande", "Too much text or too many rows: at most 50 operations, and 60 rows in the table of call times. Shorten it or split the change."],
  [/^(quale|per_chi): senza/, "dati_non_validi", "`quale` and `per_chi` cannot contain «:» or «|»: write them without, or put those words in `nota`."],
  [/^testo: vuoto|resterebbe vuota/, "riga_vuota", "That would leave an empty row: to remove the row use `togli` with its `id`."],
  [/deve essere un testo/, "dati_non_validi", "Every field is a plain text (`quanti` a number), never a list or an object; null removes it."],
  [/«dopo»/, "id_non_trovato", "`dopo` must be the id of a row of the same kind (orario after orario, pasto after pasto), or \"inizio\"."],
  [/id \S+ non trovato/, "id_non_trovato", "No row has that id: read the current ids with leggi_scheda (spazio \"orari\")."],
  [/^giorno: di che giorno/, "giorno_da_chiedere", "This sheet has more than one day: ask which day it is and send `giorno`."],
  [/^giorno: le righe sotto/, "giorno_ambiguo", "The rows below have no day of their own and would take this one: write `giorno` in those rows too, starting from the last one."],
  [/^giorno: /, "dati_non_validi", "`giorno` is an existing date, DD/MM or DD/MM/YYYY."],
  [/^pasti: /, "testo_libero", "This meal is free text: send `testo` (the whole new line), or the fields starting from `quale`."],
  [/^nota: questa riga/, "parole_da_tenere", "This line has other words that would be lost: put the ones to keep in `nota` (null if none), in the same `valori`."],
  [/^ora: la cella/, "parole_da_tenere", "The time cell also says something else: write it all in `quando`, or move the other words to `nota` and clear `quando` (null) before setting `ora`; for a range send `ora` and `fine` after clearing it."],
  [/^stato: la riga dice/, "ancora_da_chiarire", "The row still says something is to be clarified: send the right value of that field together with stato confermato."],
  [/^chiesto_a: in questa riga/, "testo_libero", "This row holds more than one question: change them in the text (`nota`, or `testo` for a meal)."],
  [/^chiesto_a: se è/, "dati_non_validi", "A row cannot be confirmed (or not needed) and still waiting for an answer: send either `stato` or `chiesto_a`."],
  [/^chiesto_/, "dati_non_validi", "`chiesto_a` is organizzatore, service, teatro or produzione, never a name; `chiesto_il` (DD/MM, default today) only together with it."],
  [/^paga: scrivi/, "dati_non_validi", "`paga` takes names only, without commas or brackets: join them with «e» / «and»."],
  [/^paga: /, "dati_non_validi", "`paga` is who pays, never an amount."],
  [/viene prima dell'inizio/, "fine_prima_dell_inizio", "The end time would come before the start: ask for the new end and send `fine` with `ora` (`fine` null removes it)."],
  [/^(ora|fine): scrivila/, "dati_non_validi", "Times are HH:MM. For a call time that is not exact use `quando`."],
  [/^fine: serve/, "dati_non_validi", "`fine` needs `ora` too."],
  [/^quando: /, "dati_non_validi", "`quando` replaces `ora`: do not send both."],
  [/^testo: o la riga/, "dati_non_validi", "Send either `testo` (the whole line) or the fields starting from `quale`, not both."],
  [/^cosa: /, "dati_non_validi", "A call time needs `cosa` (what happens)."],
  [/^quale: manca/, "dati_non_validi", "A meal needs `quale` (pranzo, cena…) or `testo`."],
  [/non è nella forma|intestazione/, "riga_non_modificabile", "This row cannot be changed on its own: read the section with leggi_scheda and use aggiorna_sezione."],
  [/^campo sconosciuto/, "campo_non_valido", "That field does not belong to this kind of row: orario and pasto have different fields (see `campi` in leggi_scheda)."],
];
export function rimedioOrari(righe: string[]): { codice: string; come_correggere: string } {
  for (const r of righe) {   // «cosa: oltre 300 caratteri»: il campo e il numero li dice l'SQL, il campo si ripete solo se è uno dei nostri
    const m = /^([a-z_]+): oltre ([0-9]+) caratteri$/.exec(r);
    if (m && [...CAMPI_ORARI.orario, ...CAMPI_ORARI.pasto].some((c) => c === m[1])) return { codice: "troppo_grande", come_correggere: `\`${m[1]}\` is at most ${m[2]} characters: shorten it, or move words to \`nota\`.` };
  }
  for (const r of righe) for (const [re, codice, come_correggere] of RIMEDI) if (re.test(r)) return { codice, come_correggere };
  return { codice: "dati_non_validi", come_correggere: "Check the fields against `campi` in leggi_scheda (spazio \"orari\")." };
}

export const DESCRIZIONE_LEGGI_ORARI = " `spazio` \"orari\" = call times and meals, one item per row with its id (the text of `convocazioni` and `pasti` stays as it is).";
export const DESCRIZIONE_MODIFICA_ORARI = " Spazio \"orari\" (call times and meals): the way to change ONE time or meal, the other rows stay untouched; aggiungi {valori: {tipo: orario|pasto, …}} · cambia · togli · sposta · com_era {id} (back to its first words); no sostituisci_tutto. " +
  "Here phone numbers are accepted and kept in full; they are only masked when read. " +
  "The answer lists the rows changed. Undo: ripristina_scheda with `revisione_prima` AND `sezione`, once for each of `sezioni_cambiate`: that section goes back to that moment, with any later change to it (if there is one, put the single row back with `cambia` or `togli` instead); without `sezione` the whole sheet goes back, later notes included. No `revisione_prima` (first change ever): remove the new rows with `togli`.";
export const DESCRIZIONE_SEZIONE_ORARI = " To change one call time or one meal use modifica_spazio (spazio \"orari\") instead of rewriting the section.";
