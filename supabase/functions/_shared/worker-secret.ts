// supabase/functions/_shared/worker-secret.ts
//
// I segreti dei worker (revisione di sicurezza 20/12/2026, B16). Prima UN segreto (CONSULTATION_WORKER_SECRET)
// apriva tre funzioni, una delle quali (retention-purge) cancella file e account: se trapelava da un uso,
// valeva per tutti. Ora ognuno ha il suo:
//   · process-consultation-notifications → CONSULTATION_WORKER_SECRET (resta quello di sempre)
//   · orc-notify                          → ORC_WORKER_SECRET
//   · retention-purge                     → RETENTION_WORKER_SECRET
// RIPIEGO TEMPORANEO: finché il segreto dedicato NON è impostato, orc-notify e retention-purge accettano ancora
// il vecchio, così il deploy non ferma i worker. Appena il dedicato esiste, il vecchio non apre più quella
// funzione: il ripiego si spegne da solo, senza un secondo deploy. (Il confronto è a tempo costante, come prima.)
import type { EnvLike } from "./service-role-key.ts";

export type NomeWorker = "consultation" | "orc" | "retention";
export const SEGRETI_WORKER: Record<NomeWorker, string> = {
  consultation: "CONSULTATION_WORKER_SECRET",
  orc: "ORC_WORKER_SECRET",
  retention: "RETENTION_WORKER_SECRET",
};

/** Il segreto che questo worker deve ricevere: il suo, o (solo se il suo non c'è) il vecchio condiviso. */
export function segretoAtteso(env: EnvLike, worker: NomeWorker): string {
  const suo = (env.get(SEGRETI_WORKER[worker]) ?? "").trim();
  if (suo) return suo;
  /* ripiego: per le consulenze `suo` È già il vecchio nome, quindi qui arriva vuoto e resta vuoto */
  return (env.get(SEGRETI_WORKER.consultation) ?? "").trim();
}

/** Confronto a tempo costante sugli hash SHA-256; un valore vuoto non è mai valido. */
export async function segretoCorrisponde(ricevuto: string, atteso: string): Promise<boolean> {
  if (!ricevuto || !atteso) return false;
  const enc = new TextEncoder();
  const [l, r] = await Promise.all([crypto.subtle.digest("SHA-256", enc.encode(ricevuto)), crypto.subtle.digest("SHA-256", enc.encode(atteso))]);
  const a = new Uint8Array(l), b = new Uint8Array(r);
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.min(a.length, b.length); i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export type EsitoWorker = { ok: true } | { ok: false; status: 401 | 503; error: string };

/** 503 se il worker non ha nessun segreto configurato, 401 se l'intestazione non corrisponde. */
export async function autorizzaWorker(req: Request, env: EnvLike, worker: NomeWorker): Promise<EsitoWorker> {
  const atteso = segretoAtteso(env, worker);
  if (!atteso) return { ok: false, status: 503, error: "worker not configured" };
  const ricevuto = req.headers.get("x-stageplot-worker-secret") ?? "";
  if (!await segretoCorrisponde(ricevuto, atteso)) return { ok: false, status: 401, error: "unauthorized" };
  return { ok: true };
}
