// `copia_da` (29/12/2026): «prendi la scaletta del concerto X e mettila in Y». La pulizia è quella del tasto dell'app (scaletta-copia.js):
// una sola, così le due strade danno lo stesso risultato. Qui solo la parte senza rete: dalle due letture alle operazioni per la RPC.
import { scalettaCopiaPulisci } from "./scaletta-copia.js";
import { MAX_OPERAZIONI, SOLO_LETTURA } from "./mcp-spazi.ts";

export const DESCRIZIONE_COPIA = " copia_da: project `da`'s setlist into this one, without clock times and sources.";

type Voce = Record<string, unknown>;
export type Copiati = { brani: number; momenti: number; fuori: { ore: number; note: number; fonti: number }; nomi_collegati: number; nomi_solo_testo: number };
type Esito = { ok: true; sql: Record<string, unknown>[]; copiati: Copiati } | { ok: false; codice: string; messaggio: string };

const QUINDICI = 15 * 60 * 1000;
const chiave = (v: Voce) => JSON.stringify([v.tipo || "brano", String(v.titolo ?? "").trim().toLowerCase(), String(v.canta ?? "").trim().toLowerCase()]);
const elenco = (x: unknown): Voce[] => (Array.isArray(x) ? x.filter((v) => v && typeof v === "object") as Voce[] : []);

export function preparaCopia(o: {
  daVoci: unknown; arrivoVoci: unknown; arrivoAggiornato: unknown; persone: unknown; come: string; conNote: boolean; ripeti: boolean; adesso: Date;
}): Esito {
  const sorgente = elenco(o.daVoci);
  if (!sorgente.length) return { ok: false, codice: "scaletta_vuota", messaggio: "The source project has no setlist: nothing was written." };
  const p = scalettaCopiaPulisci(sorgente, { persone: elenco(o.persone), conNote: o.conNote }) as { voci: Voce[]; fuori: Copiati["fuori"]; collegati: number; soloTesto: number };
  if (JSON.stringify(p.voci).includes("•••")) return { ok: false, codice: "telefono_oscurato", messaggio: "A text of the source setlist holds a masked phone number: remove it in the app, then copy. Nothing was written." };
  const prima = elenco(o.arrivoVoci).map((v) => Object.fromEntries(Object.entries(v).filter(([k]) => !SOLO_LETTURA.scaletta.includes(k))));
  const quando = Date.parse(String(o.arrivoAggiornato ?? ""));
  if (!o.ripeti && o.adesso.getTime() - quando < QUINDICI) {
    const nuove = p.voci.map(chiave).join("\n");
    const gia = o.come === "aggiungi" ? prima.slice(-p.voci.length).map(chiave).join("\n") === nuove : prima.map(chiave).join("\n") === nuove;
    if (gia) return { ok: false, codice: "forse_ripetuta", messaggio: "These moments are already in this setlist, written less than 15 minutes ago: nothing was written. Ask the person whether they really want them again; only after a yes, send the same operation with `ripeti: true`." };
  }
  const tutte = o.come === "aggiungi" ? [...prima, ...p.voci] : p.voci;
  if (tutte.length > 200) return { ok: false, codice: "troppe_voci", messaggio: "A setlist holds at most 200 moments: nothing was written." };
  // aggiungendo, finché si può non si riscrivono le righe che ci sono già
  const sql = o.come === "aggiungi" && p.voci.length <= MAX_OPERAZIONI ? p.voci.map((voce) => ({ op: "aggiungi", voce })) : [{ op: "sostituisci_tutto", voci: tutte }];
  const brani = p.voci.filter((v) => v.tipo === "brano" || v.tipo === "bis").length;
  // oltre 50 momenti «aggiungi» riscrive tutta Y da come la leggiamo: con un numero oscurato dentro, il database la rifiuterebbe
  if (sql[0].op === "sostituisci_tutto" && JSON.stringify(sql[0]).includes("•••")) return { ok: false, codice: "telefono_oscurato", messaggio: "The destination setlist holds a masked phone number, so this many moments cannot be appended from here: the person can copy them in the app. Nothing was written." };
  return { ok: true, sql, copiati: { brani, momenti: p.voci.length, fuori: p.fuori, nomi_collegati: p.collegati, nomi_solo_testo: p.soloTesto } };
}
