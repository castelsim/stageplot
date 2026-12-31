/* Il contatto pubblico è info@stageplot.it (Simone, 31/12/2026): la casella personale non torna nelle pagine. */
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
const radice = join(dirname(fileURLToPath(import.meta.url)), "..");
const pagine = execFileSync("git", ["ls-files", "--", "*.html", "*.txt", "LICENSE"], { cwd: radice, encoding: "utf8", timeout: 20000 }).split("\n").filter((f) => f && !/(^|\/)test\//.test(f));
test("nessuna pagina pubblica mostra la casella personale", () => {
  assert.ok(pagine.includes("privacy/index.html") && pagine.includes("LICENSE"));
  assert.deepEqual(pagine.filter((f) => /castellansimone@/i.test(readFileSync(join(radice, f), "utf8"))), []);
});
test("privacy, termini e consulenza danno info@stageplot.it", () => {
  for (const f of ["privacy/index.html", "termini/index.html", "consulenza/index.html"]) assert.match(readFileSync(join(radice, f), "utf8"), /mailto:info@stageplot\.it/, f);
});
