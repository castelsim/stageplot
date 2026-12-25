// N12_sem_5 (25/12/2026): i testi che nominano le sezioni della scheda evento e le loro colonne, costruiti da `scheda-sezioni.json`
// (generato da `node build.mjs` a partire da `src/scheda-sezioni.js`: l'UNICA fonte di elenco, nomi e colonne). Prima stavano scritti a mano in
// `mcp-server.ts`: una sezione o una colonna nuova dimenticata là diceva al modello cose false. `tools/list` resta identico a prima (test).
import definizione from "./scheda-sezioni.json" with { type: "json" };

type Sezione = { chiave: string; nome: string; colonne?: string[]; accettaNote: boolean; en?: string; enSenzaSpazi?: string };
const SEZIONI = definizione.sezioni as Sezione[];

/** `| Ora | Cosa | … |` tra apici inversi */
const colonneMd = (s: Sezione) => "`| " + (s.colonne ?? []).join(" | ") + " |`";
const qui = (t: string, s: Sezione) => t.replaceAll("{colonne}", colonneMd(s));

/** «Sections: `info` (Info evento), …; the Italian names work too.» — con gli spazi dedicati accesi la riga dell'organico dice «Organico, a table …», spenti «Organico: who plays what, a table …» (come prima del lotto) */
export function testoSezioni(spazi: boolean): string {
  const voci = SEZIONI.map((s) => {
    const en = !spazi && s.enSenzaSpazi ? s.enSenzaSpazi : s.en;
    return "`" + s.chiave + "`" + (en ? " (" + qui(en, s) + ")" : "");
  });
  return "Sections: " + voci.join(", ") + "; the Italian names work too.";
}

const tabelle = () => SEZIONI.filter((s) => s.colonne);
/** «`convocazioni`, `organico`, `scaletta` and `mixerini`» */
export function elencoTabelle(): string {
  const k = tabelle().map((s) => "`" + s.chiave + "`");
  return k.length < 2 ? k.join("") : k.slice(0, -1).join(", ") + " and " + k[k.length - 1];
}
/** «convocazioni `| Ora | … |`, organico `| Ruolo | … |`, …» */
export function colonneTabelle(): string {
  return tabelle().map((s) => s.chiave + " " + colonneMd(s)).join(", ");
}
/** «`info`, `logistica`, `pasti`, `post_concerto`»: le sezioni di testo libero che accettano una nota, oltre a `note` (la predefinita) */
export function altreSezioniNote(): string {
  return SEZIONI.filter((s) => s.accettaNote && s.chiave !== "note").map((s) => "`" + s.chiave + "`").join(", ");
}
/** le chiavi delle sezioni, nell'ordine della cartellina */
export type ChiaveSezione = "info" | "convocazioni" | "organico" | "logistica" | "pasti" | "scaletta" | "mixerini" | "note" | "post_concerto";   // solo il TIPO: i valori vengono dal JSON (il test confronta i due)
export const CHIAVI_SEZIONI: readonly ChiaveSezione[] = SEZIONI.map((s) => s.chiave as ChiaveSezione);
