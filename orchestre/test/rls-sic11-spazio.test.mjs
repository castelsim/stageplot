/* sic_11 «spazio contato ovunque» (migrazione 0133): rubrica, segnalazioni, cronologia del palco, Cestino, storico della scheda, bucket orc-files.
   Le prove stanno in supabase/tests/spazio_ovunque/tests.sql (una transazione con rollback, dati inventati); qui si lanciano sul Supabase locale. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { psql } from "./_bgl.mjs";

const SQL = readFileSync(fileURLToPath(new URL("../../supabase/tests/spazio_ovunque/tests.sql", import.meta.url)), "utf8");

test("sic_11: i casi che prima passavano ora vengono rifiutati, e il contatore conta anche la cronologia", { skip: !process.env.ORC_RLS && "serve ORC_RLS=1 (Supabase locale)" }, async () => {
  const r = await psql(SQL);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /SPAZIO_OVUNQUE_OK/);
});
