/* «Professionisti in zona», lotto 1: i dati dei comuni. Una sola fonte (professionisti/dati/comuni.csv), da cui nascono
   professionisti/comuni.json e la migrazione 0098: qui si controlla che siano gli stessi, righe valide e coordinate sensate.
   Nessun database, nessun dato personale (i comuni sono un elenco pubblico). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { costruisci, leggiCsv, valida, PERCORSI } from "../professionisti/dati/genera.mjs";

const csv = readFileSync(PERCORSI.csv, "utf8");
const comuni = leggiCsv(csv);

test("comuni 1: il csv ha tutte le righe valide e un numero credibile di comuni", () => {
  assert.deepEqual(valida(comuni), []);
  assert.ok(comuni.length >= 7700 && comuni.length <= 7900, "righe: " + comuni.length);
});

test("comuni 2: comuni.json e la migrazione 0098 sono quelli generati dal csv (stesse righe)", () => {
  const r = costruisci(csv);
  assert.equal(readFileSync(PERCORSI.json, "utf8"), r.json, "comuni.json non allineato: node professionisti/dati/genera.mjs");
  assert.equal(readFileSync(PERCORSI.sql, "utf8"), r.sql, "0098 non allineata: node professionisti/dati/genera.mjs");
  assert.equal(JSON.parse(r.json).length, comuni.length);
  const nSql = (readFileSync(PERCORSI.sql, "utf8").match(/^  \('/gm) || []).length;
  assert.equal(nSql, comuni.length, "una riga SQL per comune");
});

test("comuni 3: le coordinate sono al posto giusto (latitudine e longitudine non scambiate, regioni nel loro riquadro)", () => {
  const per = (n) => comuni.find((c) => c.nome === n);
  const cfv = per("Castelfranco Veneto"), cas = per("Cassola");
  assert.ok(cfv && cas, "Castelfranco Veneto e Cassola ci sono");
  assert.ok(Math.abs(cfv.lat - 45.67) < 0.1 && Math.abs(cfv.lng - 11.93) < 0.1, JSON.stringify(cfv));
  assert.ok(Math.abs(cas.lat - 45.74) < 0.1 && Math.abs(cas.lng - 11.78) < 0.1, JSON.stringify(cas));
  const veneto = comuni.filter((c) => c.regione === "Veneto");
  assert.ok(veneto.length > 500);
  for (const c of veneto) assert.ok(c.lat > 44.7 && c.lat < 46.7 && c.lng > 10.6 && c.lng < 13.2, "fuori dal Veneto: " + c.nome);
  /* il codice ISTAT comincia col codice della regione: Veneto = 02x… provincia di Treviso 026 */
  assert.equal(cfv.istat.slice(0, 3), "026");
  assert.equal(cfv.provincia, "TV");
});

test("comuni 4: nessun comune duplicato per codice e nessun nome vuoto o con spazi ai bordi", () => {
  assert.equal(new Set(comuni.map((c) => c.istat)).size, comuni.length);
  for (const c of comuni) assert.equal(c.nome, c.nome.trim());
});

test("comuni 5: nessun comune è lontano dal centro della sua provincia (abbinamento sbagliato col luogo di un'altra regione)", () => {
  const per = new Map();
  for (const c of comuni) { if (!per.has(c.provincia)) per.set(c.provincia, []); per.get(c.provincia).push(c); }
  const mediana = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
  const fuori = [];
  for (const [sigla, l] of per) {
    const ml = mediana(l.map((c) => c.lat)), mn = mediana(l.map((c) => c.lng));
    for (const c of l) if (Math.abs(c.lat - ml) > 1.5 || Math.abs(c.lng - mn) > 1.5) fuori.push(sigla + " " + c.nome);
  }
  assert.deepEqual(fuori, [], "troppo lontani dalla loro provincia");
});

test("comuni 6: i comuni di lavoro indispensabili ci sono, con la provincia giusta", () => {
  const attesi = { "Jesolo": "VE", "Reggio nell'Emilia": "RE", "Reggio di Calabria": "RC", "Castelfranco Veneto": "TV", "Cassola": "VI", "Roma": "RM", "Milano": "MI", "Sappada": "UD" };
  for (const [n, p] of Object.entries(attesi)) assert.equal(comuni.find((c) => c.nome === n)?.provincia, p, n);
});
