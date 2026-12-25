// MCP P1 (25/12/2026): la data e l'ora dell'evento scritte nella sezione `info` della scheda. Il database (`ev_data_scheda` / `ev_ora_scheda`, 0119)
// legge solo «Data: GG/MM/AAAA» e le prime cifre di «Ora:»: qui si ripetono le sue DUE regole per dire all'utente quando non ha capito (o ha capito male).
// Si avvisa e basta: il testo dell'utente non si riscrive MAI. Il giorno che P4 allarga le forme lette dal database, questo file va allineato.

const DB_DATA = /^[ \t]*Data[ \t]*:[ \t]*([0-9]{1,2})\/([0-9]{1,2})\/([0-9]{4})/im;
const DB_ORA = /^[ \t]*Ora[ \t]*:[ \t]*([0-9]{1,2})(?:[:.]([0-9]{2}))?/im;
/** una riga che VUOLE dire la data o l'ora: l'etichetta in testa e poi «:» (anche dopo poche parole) o una cifra. «Date le premesse…» non lo è. */
const RIGA_DATA = /^[ \t]*(?:data|date|giorno)\b(?:[^\n:]{0,25}:|[ \t]*[0-9])/im;
const RIGA_ORA = /^[ \t]*(?:ora|orario|time)\b(?:[^\n:]{0,25}:|[ \t]*[0-9])/im;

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
  const dopo = t.slice(m.index + m[0].length);
  const ap = /^[ \t]*([ap])\.?[ \t]?m\b/i.exec(dopo)?.[1].toLowerCase();
  if ((ap === "p" && h < 12) || (ap === "a" && h === 12)) return false;
  return !/^(?:[,h:.][0-9]|[ \t]+h[ \t]*[0-9]{2})/i.test(dopo);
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

export const FORMA_EVENTO = "In `info` write the event as `Data: DD/MM/YYYY`, `Ora: HH:MM` (24 h), `Luogo: …`";
