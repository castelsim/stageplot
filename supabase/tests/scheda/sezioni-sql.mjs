#!/usr/bin/env node
// N12_sem_5: le sezioni della scheda evento stanno in UN posto (src/scheda-sezioni.js → supabase/functions/_shared/scheda-sezioni.json).
// L'SQL (0116/0117: sch_ordine, sch_nome, sch_colonne, sch_sezione, sch_maschera) non si tocca: questo script stampa le prove SQL che le confrontano con quel JSON.
// Uso: node supabase/tests/scheda/sezioni-sql.mjs > /tmp/sezioni.sql && sh supabase/tests/scheda/banco.sh /tmp/sezioni.sql
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";

const J = JSON.parse(readFileSync(process.env.SEZIONI_JSON || join(dirname(fileURLToPath(import.meta.url)), "../../functions/_shared/scheda-sezioni.json"), "utf8"));   // SEZIONI_JSON: solo per le mutazioni
const q = (t) => "$q$" + String(t) + "$q$";   // letterale tra dollari: nessun apice o barra da raddoppiare
const out = ["do $t$", "declare v text[];", "begin"];
J.sezioni.forEach((s, i) => {
  out.push(`  assert public.sch_sezione(${q(s.chiave)}) = ${q(s.chiave)}, ${q("sch_sezione(" + s.chiave + ")")};`);
  out.push(`  assert public.sch_ordine(${q(s.chiave)}) = ${i + 1}, ${q("sch_ordine(" + s.chiave + ") deve essere " + (i + 1))} || ': ' || coalesce(public.sch_ordine(${q(s.chiave)})::text, 'null');`);
  out.push(`  assert public.sch_nome(${q(s.chiave)}) is not distinct from ${q(s.nome)}, ${q("sch_nome(" + s.chiave + ")")} || ': ' || coalesce(public.sch_nome(${q(s.chiave)}), 'null');`);
  const col = s.colonne ? "array[" + s.colonne.map(q).join(", ") + "]::text[]" : "null::text[]";
  out.push(`  assert public.sch_colonne(${q(s.chiave)}) is not distinct from ${col}, ${q("sch_colonne(" + s.chiave + ")")} || ': ' || coalesce(public.sch_colonne(${q(s.chiave)})::text, 'null');`);
});
// niente sezioni in più nell'SQL: l'elenco dentro sch_ordine è lo stesso del JSON
out.push(`  v := (select regexp_split_to_array(replace(replace((regexp_match(pg_get_functiondef('public.sch_ordine(text)'::regprocedure), 'array\\[([^\\]]*)\\]'))[1], '''', ''), ' ', ''), ','));`);
out.push(`  assert v = array[${J.sezioni.map((s) => q(s.chiave)).join(", ")}]::text[], 'sch_ordine ha un elenco diverso dal JSON: ' || coalesce(v::text, 'null');`);
// la forma della maschera dei telefoni
out.push(`  assert public.sch_maschera('3331234567') ~ ${q("^" + J.maschera.forma + "$")}, 'sch_maschera: ' || public.sch_maschera('3331234567');`);
out.push(`  assert public.sch_maschera('+39 345 1234567') ~ ${q("^" + J.maschera.forma + "$")}, 'sch_maschera con prefisso: ' || public.sch_maschera('+39 345 1234567');`);
out.push(`  assert public.sch_maschera('data 24/12/2026 ore 18') = 'data 24/12/2026 ore 18', 'le date non si oscurano';`);
out.push("end $t$;", "");
process.stdout.write(out.join("\n"));
