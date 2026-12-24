// supabase/functions/_shared/log-sicuro.ts
//
// Un indirizzo email non deve finire nei log (sic_7, B5): con ORC_EMAIL_MODE=log le notifiche scrivevano il
// destinatario per intero. Si tiene l'iniziale e il dominio, abbastanza per capire dove sarebbe arrivata.

/** «mario.rossi@example.org» → «m***@example.org»; qualunque altra cosa → «***». */
export function mascheraEmail(v: unknown): string {
  const s = typeof v === "string" ? v.trim() : "";
  const at = s.lastIndexOf("@");
  if (at < 1 || at === s.length - 1) return "***";
  return s[0] + "***" + s.slice(at);
}
