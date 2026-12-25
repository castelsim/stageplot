// supabase/functions/_shared/corpo-limitato.ts
//
// Leggere il corpo di una richiesta pubblica CONTANDO i byte (revisione di sicurezza 20/12/2026, B19). Prima si
// faceva `req.text()` e si misurava dopo: il corpo intero finiva in memoria prima del controllo. Qui il corpo si
// consuma a pezzi: finché sta nel tetto si tiene, oltre il tetto si smette di tenerlo (la memoria resta ferma) ma
// si continua a leggerlo fino in fondo, perché rispondere senza aver consumato il corpo lascia la connessione
// appesa e il client riceve un 503 dopo due minuti invece del 413 (16/09, provato con 4,7 MB).
export type CorpoLetto = { testo: string; byte: number; troppoGrande: boolean; interrotto?: boolean };

export async function leggiCorpoLimitato(req: Request, max: number): Promise<CorpoLetto> {
  if (!req.body) return { testo: "", byte: 0, troppoGrande: false };
  const lettore = req.body.getReader();
  const pezzi: Uint8Array[] = [];
  let byte = 0;
  try {
    for (;;) {
      const { done, value } = await lettore.read();
      if (done) break;
      byte += value.byteLength;
      if (byte <= max) pezzi.push(value);
      else pezzi.length = 0;   // oltre il tetto: non si tiene più niente
    }
  } catch {
    return { testo: "", byte, troppoGrande: byte > max, interrotto: true };   // flusso caduto a metà: non è un corpo vuoto
  }
  if (byte > max) return { testo: "", byte, troppoGrande: true };
  const tutto = new Uint8Array(byte);
  let o = 0;
  for (const p of pezzi) { tutto.set(p, o); o += p.byteLength; }
  pezzi.length = 0;   // sic_12: i pezzi non servono più, il picco di memoria resta uno solo (non due copie)
  return { testo: new TextDecoder().decode(tutto), byte, troppoGrande: false };
}

/**
 * Corpo JSON di una richiesta pubblica, letto con il tetto (sic_7, B2: orc-respond, setup-request, track-landing e
 * le tre orc-*-notify leggevano il corpo per intero con `req.json()`/`req.text()` prima di controllarne la misura).
 * `valore` è null se il corpo è vuoto o non è JSON; `troppoGrande` dice di rispondere 413.
 */
export async function leggiJsonLimitato(
  req: Request,
  max: number,
): Promise<{ valore: unknown; troppoGrande: boolean; testo: string; interrotto?: boolean }> {
  const c = await leggiCorpoLimitato(req, max);
  if (c.troppoGrande) return { valore: null, troppoGrande: true, testo: "" };
  if (c.interrotto) return { valore: null, troppoGrande: false, testo: "", interrotto: true };
  let valore: unknown = null;
  try { valore = JSON.parse(c.testo); } catch { valore = null; }
  return { valore, troppoGrande: false, testo: c.testo };
}

/** Le tre orc-*-notify ricevono solo un UUID in un oggetto: 4 KB sono cento volte tanto. */
export const MAX_BODY_NOTIFY = 4 * 1024;

/** Webhook di Stripe: un evento sta in qualche KB (i più grossi, con molti oggetti annidati, qualche decina); 1 MB è il largo. */
export const MAX_CORPO_STRIPE = 1024 * 1024;
