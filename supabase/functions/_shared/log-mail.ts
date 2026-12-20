// supabase/functions/_shared/log-mail.ts
//
// Le righe di log di orc-notify (revisione di sicurezza 20/12/2026, I10): prima stampavano l'indirizzo del
// destinatario (dato personale, e i log restano per la retention di Supabase). Il destinatario si passa solo
// per chiarezza di chi chiama: nella riga NON compare.
export function rigaLogMail(tipo: string, _destinatario: string, oggetto: string): string {
  return `orc-notify [log] ${tipo} → (destinatario omesso) ${oggetto}`;
}
export function rigaLogMailSaltata(_destinatario: string): string {
  return "orc-notify: conferma non spedita (indirizzo riservato o assente)";
}
