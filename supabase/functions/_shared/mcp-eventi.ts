// supabase/functions/_shared/mcp-eventi.ts
//
// Q3 (24/12/2026): i calcoli di data e di ora dello strumento `prossimi_eventi`. Tutto in ora di Roma, tutto puro (l'orologio arriva da fuori: i test sono deterministici).
// «Oggi» = il GIORNO OPERATIVO: fino alle 05:59 (orologio di Roma) è ancora il giorno prima, perché il concerto della sera prima non è finito: il giorno finisce alle 06:00.
// (Si guarda l'orologio a muro, non «adesso − 6 ore» assolute: la notte del cambio d'ora il confine resterebbe alle 05:00 o alle 07:00.)
// Il database NON legge l'orologio: riceve da qui l'inizio e la fine della finestra.

import { romaParti } from "./roma.ts";
export const ORA_FINE_GIORNO = 6;
const GIORNI = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];

/** l'ora a muro di Roma (anno, mese, giorno, ore, minuti) di un istante */
function muro(t: number) {
  const p = romaParti(t);
  return { a: Number(p.year), m: Number(p.month), g: Number(p.day), h: Number(p.hour), mi: Number(p.minute) };
}
const iso = (a: number, m: number, g: number) => `${String(a).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(g).padStart(2, "0")}`;

/** la data operativa di Roma (AAAA-MM-GG) */
export function giornoOperativo(adesso: Date): string {
  const w = muro(adesso.getTime());
  return w.h < ORA_FINE_GIORNO ? sommaGiorni(iso(w.a, w.m, w.g), -1) : iso(w.a, w.m, w.g);
}
/** C3-15: la data di calendario di Roma (AAAA-MM-GG), senza lo scarto delle 06:00 del giorno operativo */
export function giornoCalendario(adesso: Date): string {
  const w = muro(adesso.getTime());
  return iso(w.a, w.m, w.g);
}
/** «GG/MM/AAAA HH:MM» di Roma, senza secondi */
export function oraRoma(adesso: Date): string {
  const w = muro(adesso.getTime());
  const d = (n: number) => String(n).padStart(2, "0");
  return `${d(w.g)}/${d(w.m)}/${w.a} ${d(w.h)}:${d(w.mi)}`;
}
const daIso = (s: string) => Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
/** AAAA-MM-GG + n giorni di calendario (puro: nessun fuso, nessun cambio d'ora) */
export function sommaGiorni(s: string, n: number): string {
  const d = new Date(daIso(s) + n * 86400000);
  return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}
/** giorni di calendario da `da` ad `a` (a − da) */
export function traGiorni(da: string, a: string): number {
  return Math.round((daIso(a) - daIso(da)) / 86400000);
}
export function giornoSettimana(s: string): string {
  return GIORNI[new Date(daIso(s)).getUTCDay()];
}
/** «AAAA-MM-GG» → «GG/MM/AAAA» */
export const dataItDa = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;

/** l'istante (ms UTC) in cui a Roma l'orologio segna `s` alle `h:mi` (due passaggi: tiene conto dell'ora legale) */
export function istanteRoma(s: string, h: number, mi: number): number {
  const voluto = Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)), h, mi);
  let t = voluto;
  for (let i = 0; i < 2; i++) {
    const w = muro(t);
    t -= Date.UTC(w.a, w.m - 1, w.g, w.h, w.mi) - voluto;
  }
  return t;
}

/** le celle di una riga di tabella Markdown `| a | b |` (`\\|` dentro una cella resta `|`); una riga che non è di tabella = null. L'unico lettore di celle: lo usano anche i controlli di `mcp-punti.ts` */
export function celleTabella(riga: string): string[] | null {
  const r = riga.trim();
  if (!r.startsWith("|") || !r.endsWith("|")) return null;
  return r.slice(1, -1).replace(/\\\|/g, "\uE000").split("|").map((c) => c.replace(/\uE000/g, "|").trim());
}

export type Voce = { ora: string; cosa: string; chi: string; tra_minuti: number };
/** le righe di una tabella Markdown `| Ora | Cosa | Chi | … |` che cominciano con un'ora; le ore 00:00-05:59 sono dopo la mezzanotte (giorno di calendario dopo) */
export function prossimaVoce(testo: string, oggi: string, adesso: Date): { prossima?: Voce; ultima?: { ora: string } } {
  const voci: { ora: string; cosa: string; chi: string; t: number }[] = [];
  for (const riga of testo.split("\n")) {
    const r = riga.trim();
    if (!r.startsWith("|") || !r.endsWith("|")) continue;
    const celle = celleTabella(r)!;
    const m = /^([0-2]?\d)[:.]([0-5]\d)(?:\s|$)/.exec(celle[0] ?? "");
    if (!m || Number(m[1]) > 23) continue;
    const h = Number(m[1]), mi = Number(m[2]);
    voci.push({ ora: `${String(h).padStart(2, "0")}:${m[2]}`, cosa: celle[1] ?? "", chi: celle[2] ?? "", t: istanteRoma(h < ORA_FINE_GIORNO ? sommaGiorni(oggi, 1) : oggi, h, mi) });
  }
  if (!voci.length) return {};
  const ora = adesso.getTime();
  const avanti = voci.filter((v) => v.t >= ora).sort((x, y) => x.t - y.t)[0];
  if (avanti) return { prossima: { ora: avanti.ora, cosa: avanti.cosa, chi: avanti.chi, tra_minuti: Math.ceil((avanti.t - ora) / 60000) } };
  return { ultima: { ora: voci.sort((x, y) => y.t - x.t)[0].ora } };
}
