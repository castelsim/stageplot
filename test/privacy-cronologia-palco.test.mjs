// La frase di privacy sulla cronologia del palco (§ 10) approvata da Simone il 25/12/2026 deve restare IDENTICA.
// E la migrazione di accensione deve essere idempotente e portare con sé il ritorno indietro.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const FRASE = "Conserviamo per 30 giorni copie delle versioni precedenti del palco dei tuoi progetti, per permetterti di tornare indietro (e in ogni caso le ultime tre versioni di ogni progetto); le copie sono cancellate con il progetto o con l'account.";

test('privacy § 10: frase esatta, una sola volta, dentro il § 10', () => {
  const html = readFileSync(new URL('../privacy/index.html', import.meta.url), 'utf8');
  assert.equal(html.split(FRASE).length - 1, 1);
  const i10 = html.indexOf('<h2 id="agenti">10.');
  const i11 = html.indexOf('<h2>11.');
  const pos = html.indexOf(FRASE);
  assert.ok(i10 > 0 && i11 > i10 && pos > i10 && pos < i11);
  assert.match(html, /Ultimo aggiornamento: 25 dicembre 2026/);
});

test('migrazione di accensione: valore 1, idempotente, ritorno indietro in testa', () => {
  const f = readdirSync(new URL('../supabase/migrations/', import.meta.url)).find((n) => n.endsWith('_palco_storico_accensione.sql'));
  assert.ok(f);
  const sql = readFileSync(new URL('../supabase/migrations/' + f, import.meta.url), 'utf8');
  assert.match(sql.split('set lock_timeout')[0], /RITORNO INDIETRO[\s\S]*valore = 0 where chiave = 'palco_storico'/);
  assert.match(sql, /values \('palco_storico', 1\)\s+on conflict \(chiave\) do update set valore = 1/);
});
