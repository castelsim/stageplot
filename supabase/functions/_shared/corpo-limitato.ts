// supabase/functions/_shared/corpo-limitato.ts
//
// Leggere il corpo di una richiesta pubblica CONTANDO i byte (revisione di sicurezza 20/12/2026, B19). Prima si
// faceva `req.text()` e si misurava dopo: il corpo intero finiva in memoria prima del controllo. Qui il corpo si
// consuma a pezzi: finché sta nel tetto si tiene, oltre il tetto si smette di tenerlo (la memoria resta ferma) ma
// si continua a leggerlo fino in fondo, perché rispondere senza aver consumato il corpo lascia la connessione
// appesa e il client riceve un 503 dopo due minuti invece del 413 (16/09, provato con 4,7 MB).
export type CorpoLetto = { testo: string; byte: number; troppoGrande: boolean };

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
    return { testo: "", byte, troppoGrande: byte > max };
  }
  if (byte > max) return { testo: "", byte, troppoGrande: true };
  const tutto = new Uint8Array(byte);
  let o = 0;
  for (const p of pezzi) { tutto.set(p, o); o += p.byteLength; }
  return { testo: new TextDecoder().decode(tutto), byte, troppoGrande: false };
}
