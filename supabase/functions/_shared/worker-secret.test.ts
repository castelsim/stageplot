// Segreti dei worker (revisione di sicurezza 20/12/2026, B16): tre worker, tre segreti.
import { assertEquals } from "jsr:@std/assert@1";
import { autorizzaWorker, segretoAtteso, segretoCorrisponde, SEGRETI_WORKER } from "./worker-secret.ts";

const env = (o: Record<string, string>) => ({ get: (k: string) => o[k] });
const req = (secret?: string) => new Request("http://x/f", { method: "POST", headers: secret === undefined ? {} : { "x-stageplot-worker-secret": secret } });

Deno.test("segreto: nomi fissi, uno per worker", () => {
  assertEquals(SEGRETI_WORKER, { consultation: "CONSULTATION_WORKER_SECRET", orc: "ORC_WORKER_SECRET", retention: "RETENTION_WORKER_SECRET" });
});

Deno.test("segreto: confronto esatto, vuoti mai validi", async () => {
  assertEquals(await segretoCorrisponde("abc", "abc"), true);
  assertEquals(await segretoCorrisponde("abd", "abc"), false);
  assertEquals(await segretoCorrisponde("abc", "abcd"), false);
  assertEquals(await segretoCorrisponde("", ""), false);
  assertEquals(await segretoCorrisponde("abc", ""), false);
});

Deno.test("segreto dedicato impostato: vale SOLO quello, il vecchio non apre più orc-notify e retention-purge", async () => {
  const e = env({ CONSULTATION_WORKER_SECRET: "vecchio", ORC_WORKER_SECRET: "o-nuovo", RETENTION_WORKER_SECRET: "r-nuovo" });
  assertEquals((await autorizzaWorker(req("o-nuovo"), e, "orc")).ok, true);
  assertEquals((await autorizzaWorker(req("vecchio"), e, "orc")).ok, false);
  assertEquals((await autorizzaWorker(req("r-nuovo"), e, "orc")).ok, false, "il segreto della purga non apre le convocazioni");
  assertEquals((await autorizzaWorker(req("r-nuovo"), e, "retention")).ok, true);
  assertEquals((await autorizzaWorker(req("vecchio"), e, "retention")).ok, false);
  assertEquals((await autorizzaWorker(req("o-nuovo"), e, "retention")).ok, false);
  /* le consulenze tengono il loro: gli altri due non lo aprono */
  assertEquals((await autorizzaWorker(req("vecchio"), e, "consultation")).ok, true);
  assertEquals((await autorizzaWorker(req("o-nuovo"), e, "consultation")).ok, false);
  assertEquals((await autorizzaWorker(req("r-nuovo"), e, "consultation")).ok, false);
});

Deno.test("segreto dedicato NON impostato: ripiego temporaneo sul vecchio, così il deploy non ferma i worker", async () => {
  const e = env({ CONSULTATION_WORKER_SECRET: "vecchio" });
  assertEquals(segretoAtteso(e, "orc"), "vecchio");
  assertEquals(segretoAtteso(e, "retention"), "vecchio");
  assertEquals((await autorizzaWorker(req("vecchio"), e, "orc")).ok, true);
  assertEquals((await autorizzaWorker(req("vecchio"), e, "retention")).ok, true);
  /* un valore solo spazi conta come non impostato */
  assertEquals(segretoAtteso(env({ CONSULTATION_WORKER_SECRET: "vecchio", ORC_WORKER_SECRET: "  " }), "orc"), "vecchio");
});

Deno.test("segreto: nessuno configurato = 503; intestazione sbagliata o assente = 401", async () => {
  const nessuno = await autorizzaWorker(req("x"), env({}), "orc");
  assertEquals(nessuno, { ok: false, status: 503, error: "worker not configured" });
  const e = env({ ORC_WORKER_SECRET: "o" });
  assertEquals(await autorizzaWorker(req("sbagliato"), e, "orc"), { ok: false, status: 401, error: "unauthorized" });
  assertEquals(await autorizzaWorker(req(), e, "orc"), { ok: false, status: 401, error: "unauthorized" });
});
