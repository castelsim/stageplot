// Ogni regola della 0172 rotta di proposito deve far diventare rosso il banco. Uso: node supabase/tests/livelli/mutazioni.mjs  (serve Docker; PARTE=1/3 per dividere)
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const QUI = fileURLToPath(new URL(".", import.meta.url)), MIG = join(QUI, "../../migrations"), F = "0172_tre_livelli.sql";
const originale = readFileSync(join(MIG, F), "utf8");
/** [regola, regex o testo da togliere, al suo posto] */
const ROTTURE = JSON.parse(readFileSync(join(QUI, "rotture.json"), "utf8"));
const dir = mkdtempSync(join(tmpdir(), "livelli-mut-"));
cpSync(MIG, dir, { recursive: true });
const [n, di] = (process.env.PARTE || "1/1").split("/").map(Number);
let male = 0;
for (const [i, [nome, a, b]] of ROTTURE.entries()) {
  if (i % di !== n - 1) continue;
  if (originale.split(a).length !== 2) { console.log("NON APPLICABILE " + nome); male++; continue; }
  writeFileSync(join(dir, F), originale.replace(a, () => b));
  const r = spawnSync("sh", [join(QUI, "banco.sh")], { env: { ...process.env, M: dir, SOLO_SQL: "1" }, encoding: "utf8" });
  const rossa = r.status !== 0 || !/LIVELLI_SQL_OK/.test(r.stdout);
  console.log((rossa ? "rossa      " : "SOPRAVVIVE ") + nome);
  if (!rossa) male++;
}
rmSync(dir, { recursive: true, force: true });
if (male) { console.error(male + " rotture non colte"); process.exit(1); }
console.log("LIVELLI_MUTAZIONI_OK");
