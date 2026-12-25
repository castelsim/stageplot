// supabase/functions/_shared/roma.ts
//
// N12 (25/12/2026) · UN SOLO fuso di Roma per il TypeScript delle funzioni: l'ora a muro di Roma di un istante, e «GG/MM/AAAA HH:MM».
// Copie dichiarate che NON possono importarlo (il test `engines.test.mjs` le confronta con questo file su sei istanti): `src/scheda-pdf.js` (app, `schOraRoma`)
// e il Worker di rendering (`vivo.js`, `testoStriscia`). Formati DIVERSI per scelta, lasciati dove sono: `orc-invitations.ts` (`fmtWhen`: «gio, 01/12/2026, 21:00»)
// e `bgl-mail.ts` (`dataLunga`: «venerdì 9 ottobre 2026, ore 21:00»): sono testi di mail, non la forma di `romaGMA`.

export const FORMATO_ROMA = new Intl.DateTimeFormat("it-IT", {
  timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

/** le parti (stringhe a due cifre, anno a quattro) dell'ora a muro di Roma di un istante */
export function romaParti(t: number | Date): Record<string, string> {
  const p: Record<string, string> = {};
  for (const x of FORMATO_ROMA.formatToParts(typeof t === "number" ? new Date(t) : t)) p[x.type] = x.value;
  return p;
}

/** Q2: ora di Roma «GG/MM/AAAA HH:MM», senza secondi né microsecondi; testo non ISO o data impossibile = undefined */
export function romaGMA(iso: unknown): string | undefined {
  if (typeof iso !== "string") return undefined;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return undefined;
  const p = romaParti(d);
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}
