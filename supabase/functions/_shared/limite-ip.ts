// supabase/functions/_shared/limite-ip.ts
//
// Limite di richieste per impronta di IP (revisione di sicurezza 20/12/2026, B7), con la STESSA tabella di
// track-landing (`landing_throttle_hit`: 64 esadecimali, finestra oraria, nessun IP in chiaro): nessuna migrazione.
// Il prefisso separa le famiglie di contatori (la chiave globale di track-landing è «0»×64 e qui non si può
// ottenere); senza IP o senza sale il limite è spento e si dice nel log; un errore del database non blocca
// nessuno (un contatore non deve mai fermare una funzione che serve utenti veri).
export type Rpc = (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;

export async function improntaIp(prefisso: string, ip: string, salt: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(prefisso + ip + salt));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function oltreLimiteIp(o: { rpc: Rpc; ip: string; salt: string; prefisso: string; max: number; log?: (m: string) => void }): Promise<boolean> {
  if (!o.ip || !o.salt) return false;
  const { data, error } = await o.rpc("landing_throttle_hit", { p_ip_hash: await improntaIp(o.prefisso, o.ip, o.salt) });
  if (error) { (o.log ?? console.error)("limite per IP: " + error.message); return false; }
  return typeof data === "number" && data > o.max;
}

/** get-shared-project (B7): caricamenti del link (senza `since`) per impronta di IP in un'ora. Chi apre un link ne fa
 *  pochi; dietro un Wi-Fi condiviso (un locale, uno studio) ce ne vogliono molti di più per arrivarci. */
export const LINK_MAX_ORA_CARICO = 300;
/** get-shared-project: i rinfreschi (`since`) della consulenza in diretta partono ogni 2,5 s (1440/ora per scheda aperta). */
export const LINK_MAX_ORA_RINFRESCO = 6000;
export const LINK_PREFISSO_CARICO = "gsp:";
export const LINK_PREFISSO_RINFRESCO = "gspp:";
