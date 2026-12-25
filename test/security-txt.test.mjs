/* security.txt (RFC 9116), richiesto dai Directory Terms di Anthropic (25/12/2026).
   Controlla i campi obbligatori, che Expires sia nel futuro (ogni anno va rinnovato), che la casella sia
   la stessa pubblicata nella guida del connettore e che il workflow di deploy lo pubblichi davvero. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const leggi = (p) => readFileSync(join(root, p), "utf8");
const txt = leggi(".well-known/security.txt");
const campo = (n) => (txt.match(new RegExp("^" + n + ": (.+)$", "m")) || [])[1];

test("security.txt: Contact è la casella di supporto della guida del connettore", () => {
  const c = campo("Contact");
  assert.match(c, /^mailto:[^\s@]+@[^\s@]+$/);
  for (const g of ["guida/connettore/index.html", "en/guide/connector/index.html"]) assert.ok(leggi(g).includes(c), g + " non contiene " + c);
});
test("security.txt: Expires è ISO con fuso, nel futuro e entro ~1 anno e mezzo", () => {
  const e = campo("Expires");
  assert.match(e, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$/);
  const ms = Date.parse(e) - Date.now();
  assert.ok(ms > 0, "Expires scaduto: rinnovare " + e);
  assert.ok(ms < 550 * 864e5, "Expires troppo lontano");
});
test("security.txt: lingue, Canonical e Policy", () => {
  assert.equal(campo("Preferred-Languages"), "it, en");
  assert.equal(campo("Canonical"), "https://stageplot.it/.well-known/security.txt");
  assert.match(campo("Policy"), /^https:\/\/stageplot\.it\/en\/guide\/connector\/$/);
});
test("security.txt: nessun altro dato (solo campi RFC 9116)", () => {
  for (const r of txt.split("\n").filter(Boolean)) assert.match(r, /^(Contact|Expires|Preferred-Languages|Canonical|Policy|Encryption|Acknowledgments|Hiring): /);
});
test("deploy: la cartella .well-known è nell'allowlist di Pages e il Worker ha lo stesso Expires", () => {
  assert.match(leggi(".github/workflows/pages.yml"), /\.nojekyll \.well-known /);
  assert.ok(leggi("workers/mcp-proxy/src/index.js").includes("Expires: " + campo("Expires")));
});
