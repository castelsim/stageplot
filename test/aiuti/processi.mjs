/* I programmi lanciati dalle prove (29/12/2026) hanno un tempo massimo: un `node -e` rimasto appeso ha tenuto ferma la suite per 50 minuti senza dire
   niente. Alla scadenza il processo si chiude e la prova FALLISCE dicendo quale programma era: mai verde, mai «saltata».
   Firma e risultati sono quelli di node:child_process; `timeout` nelle opzioni cambia il limite di quel lancio. */
import * as cp from "node:child_process";

export const LIMITE_MS = 180000;   /* i lanci veri durano pochi secondi: tre minuti bastano anche col computer carico */

/** L'errore di un programma fermato. `code` non è ENOENT: chi salta la prova se il programma manca non deve saltarla se si è bloccato. */
export class ProcessoFermo extends Error {
  constructor(programma, args, ms) {
    super("PROCESSO BLOCCATO: «" + [programma, ...args].join(" ").replace(/\s+/g, " ").slice(0, 160) + "» non ha finito in " + ms / 1000 + " secondi ed è stato chiuso. Il controllo non è stato fatto");
    this.name = "ProcessoFermo"; this.code = "PROCESSO_FERMO";
  }
}
/* come in node, `args` si può omettere e le opzioni stanno al suo posto */
const conLimite = (args, o) => { if (args && !Array.isArray(args)) { o = args; args = []; } return [args || [], { killSignal: "SIGKILL", ...o, timeout: (o && o.timeout) || LIMITE_MS }]; };

export function spawnSync(programma, args, opzioni) {
  const [a, o] = conLimite(args, opzioni), r = cp.spawnSync(programma, a, o);
  if (r.error && r.error.code === "ETIMEDOUT") throw new ProcessoFermo(programma, a, o.timeout);
  return r;
}
export function execFileSync(programma, args, opzioni) {
  const [a, o] = conLimite(args, opzioni);
  try { return cp.execFileSync(programma, a, o); }
  catch (e) { if (e && e.code === "ETIMEDOUT") throw new ProcessoFermo(programma, a, o.timeout); throw e; }
}
