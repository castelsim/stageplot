// Workflow dei worker (revisione di sicurezza 20/12/2026, B15 e B16). Il repo è pubblico: i log dei run li
// legge chiunque. Qui si controlla che (B15) la risposta di retention-purge non finisca nel log e (B16) ogni
// worker usi il suo segreto, con ripiego sul vecchio finché il nuovo non esiste.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const leggi = (f) => readFileSync(join(root, ".github/workflows", f), "utf8");
const senzaCommenti = (t) => t.split("\n").filter((r) => !/^\s*#/.test(r)).join("\n");

test("B15 retention-purge.yml: la risposta della funzione non si stampa mai (nemmeno nell'errore)", () => {
  const wf = senzaCommenti(leggi("retention-purge.yml"));
  assert.doesNotMatch(wf, /echo\s+"?\$response/, "niente echo della risposta");
  assert.doesNotMatch(wf, /::error::[^\n]*\$(response|\{response)/, "niente risposta dentro i messaggi d'errore");
  assert.doesNotMatch(wf, /fail-with-body/, "il corpo di un errore non va su stderr");
  assert.match(wf, /--output "\$out"/, "il corpo va su file");
  assert.match(wf, /select\(\.value \| type == "number"\)/, "si stampano solo i numeri");
  assert.doesNotMatch(wf, /cat "\$out"|cat \$out/, "il file non si stampa intero");
});

test("B15 consultation-notification-worker.yml: nemmeno il passo di orc-notify stampa la risposta", () => {
  const wf = senzaCommenti(leggi("consultation-notification-worker.yml"));
  assert.doesNotMatch(wf, /::error::[^\n]*\$response/);
});

test("B16: ogni worker ha il suo segreto, con ripiego sul vecchio", () => {
  const ret = leggi("retention-purge.yml");
  assert.match(ret, /secrets\.RETENTION_WORKER_SECRET \|\| secrets\.CONSULTATION_WORKER_SECRET/);
  const w = leggi("consultation-notification-worker.yml");
  assert.match(w, /ORC_SECRET: \$\{\{ secrets\.ORC_WORKER_SECRET \|\| secrets\.CONSULTATION_WORKER_SECRET \}\}/);
  /* il passo di orc-notify manda il SUO segreto, quello delle consulenze il suo */
  const i = w.indexOf("Convocazioni Orchestre");
  assert.match(w.slice(i), /x-stageplot-worker-secret: \$ORC_SECRET/);
  assert.doesNotMatch(w.slice(i), /x-stageplot-worker-secret: \$WORKER_SECRET/);
  assert.match(w.slice(0, i), /x-stageplot-worker-secret: \$WORKER_SECRET/);
});
