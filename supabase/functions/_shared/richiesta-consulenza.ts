// supabase/functions/_shared/richiesta-consulenza.ts
//
// create-consultation, la parte che si prova senza rete (revisione di sicurezza 20/12/2026, B19): il progetto è un
// UUID (altrimenti 400, non un 500 dal database), un utente non apre richieste all'infinito, il nome che arriva
// dal profilo (modificabile dall'utente) si pulisce prima di finire in una mail.
export const PRODOTTI_CONSULENZA = new Set(["pro-review", "rider-pronto", "production-pack"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Il corpo di una richiesta sta in poche decine di byte. */
export const MAX_CORPO_CONSULENZA = 2048;
/** Richieste che un utente può aprire in 24 ore (senza pagare niente): oltre, 429. */
export const MAX_RICHIESTE_24H = 10;

export type RichiestaValida = { ok: true; project_id: string; product: string } | { ok: false };

export function validaRichiestaConsulenza(x: unknown): RichiestaValida {
  if (!x || typeof x !== "object" || Array.isArray(x)) return { ok: false };
  const p = x as Record<string, unknown>;
  if (typeof p.project_id !== "string" || !UUID.test(p.project_id)) return { ok: false };
  if (typeof p.product !== "string" || !PRODOTTI_CONSULENZA.has(p.product)) return { ok: false };
  return { ok: true, project_id: p.project_id.toLowerCase(), product: p.product };
}

/** Con `n` richieste già aperte nelle ultime 24 ore da questo utente, la prossima va rifiutata? */
export function troppeRichieste(n: number | null | undefined): boolean {
  return typeof n === "number" && n >= MAX_RICHIESTE_24H;
}

// deno-lint-ignore no-control-regex -- i caratteri di controllo e di direzione si cercano apposta, per toglierli
const INVISIBILI = /[\u0000-\u001f\u007f-\u009f​‎‏‪-‮⁦-⁩]/g;
/** Una riga sola, senza caratteri di controllo o di direzione, al massimo 100 caratteri. */
export function nomeUtentePulito(v: unknown): string {
  if (typeof v !== "string") return "";
  return v.replace(INVISIBILI, " ").replace(/\s+/g, " ").trim().slice(0, 100);
}
