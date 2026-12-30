// MCP P1 (25/12/2026): la data e l'ora dell'evento scritte nella sezione `info` della scheda. Il database (`ev_data_scheda` / `ev_ora_scheda`, 0119)
// legge solo «Data: GG/MM/AAAA» e le prime cifre di «Ora:»: qui si ripetono le sue DUE regole per dire all'utente quando non ha capito (o ha capito male).
// Si avvisa e basta: il testo dell'utente non si riscrive MAI. Il giorno che P4 allarga le forme lette dal database, questo file va allineato.

const DB_DATA = /^[ \t]*Data[ \t]*:[ \t]*([0-9]{1,2})\/([0-9]{1,2})\/([0-9]{4})/im;
const DB_ORA = /^[ \t]*Ora[ \t]*:[ \t]*([0-9]{1,2})(?:[:.]([0-9]{2}))?/im;
/** una riga che VUOLE dire la data o l'ora: davanti al più segni di elenco o di Markdown, poi l'etichetta (con poche parole ammesse: «Data evento», «Ora di inizio»),
 *  poi «:» o una cifra. «Date le premesse…», «Ora cena», «Data di consegna rider», «Orario biglietteria» non lo sono. */
const INIZIO = String.raw`^[ \t*\-#>•_]*`;
const DI = String.raw`(?:(?:di|d['’]|del|dello|dell['’])[ \t]*)?`;
const FINE = String.raw`[ \t*_]*(?:\([^)\n]{0,40}\)[ \t*_]*)?(?::|[0-9])`;
const RIGA_DATA = new RegExp(INIZIO + String.raw`(?:event[ \t]+date|data|date|giorno|quando|when)\b(?:[ \t]+e[ \t]+ora(?:rio)?|[ \t]+${DI}(?:evento|concerto|spettacolo|show|definitiva|confermata))?` + FINE, "im");
const RIGA_ORA = new RegExp(INIZIO + String.raw`(?:(?:event|start)[ \t]+time|ora|orario|time)\b(?:[ \t]+${DI}(?:inizio|evento|concerto|spettacolo|show)){0,2}` + FINE, "im");

function dataLetta(t: string): boolean {
  const m = DB_DATA.exec(t);
  if (!m) return false;
  const [g, me, a] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(Date.UTC(a, me - 1, g));
  return d.getUTCFullYear() === a && d.getUTCMonth() === me - 1 && d.getUTCDate() === g;
}

/** l'ora è letta ED è quella scritta: «9pm», «12am», «21h30», «9,30» il database li prende a metà */
function oraLetta(t: string): boolean {
  const m = DB_ORA.exec(t);
  if (!m) return false;
  const h = Number(m[1]);
  if (h > 23 || Number(m[2] ?? 0) > 59) return false;
  let dopo = t.slice(m.index + m[0].length).split("\n")[0];
  if (m[2] !== undefined) dopo = dopo.replace(/^:[0-5][0-9](?![0-9])/, "");   // «21:00:00»: i secondi non cambiano niente
  const ap = /^[ \t]*([ap])\.?[ \t]?m\b/i.exec(dopo)?.[1].toLowerCase();
  if ((ap === "p" && h < 12) || (ap === "a" && h === 12)) return false;
  // «9 di sera» il database lo legge 09:00, «11 di notte» le 11
  if (h < 12 && /^[ \t,(]*(?:(?:di|della|del|in|nel)[ \t]+(?:la[ \t]+)?(?:sera|serata|pomeriggio)\b|stasera\b|tonight\b|in the (?:evening|afternoon)\b)/i.test(dopo)) return false;
  if (h >= 5 && h <= 12 && /^[ \t,(]*(?:(?:di|della|nella|la)[ \t]+notte\b|at night\b)/i.test(dopo)) return false;
  // minuti persi: «1930», «21 30», «9,30», «21h30»
  if (/^[0-9]/.test(dopo) || (m[2] === undefined && /^[ \t]+[0-5][0-9](?![0-9/.:-])/.test(dopo))) return false;
  return !/^(?:[,h:.'’][0-9]|[ \t]+h[ \t]*[0-9]{2})/i.test(dopo);
}

/** gli avvisi per il testo di `info` (vuoto = tutto capito, oppure nessuna riga di data o ora) */
export function avvisiEvento(testo: string): string[] {
  const out: string[] = [];
  if (RIGA_DATA.test(testo) && !dataLetta(testo)) {
    out.push('the event date was not understood: write the line as "Data: 30/12/2026", otherwise the event does not appear in prossimi_eventi (unless the date is set in the editor)');
  }
  if (RIGA_ORA.test(testo) && !oraLetta(testo)) out.push('the event time was not understood: write the line as "Ora: 21:00" (24-hour), otherwise the event shows no time or a wrong one');
  return out;
}

/** una nota in `info` non diventa mai data o ora dell'evento (0138: la riga comincia con la data della nota) */
export function avvisiNotaEvento(testo: string): string[] {
  return RIGA_DATA.test(testo) || RIGA_ORA.test(testo)
    ? ['a note is never read as the event date or time: put "Data: 30/12/2026" and "Ora: 21:00" in the `info` section with aggiorna_sezione']
    : [];
}

export const FORMA_EVENTO = "In `info` the event is written as `Data: DD/MM/YYYY`, `Ora: HH:MM` (24 h), `Luogo: …`";
