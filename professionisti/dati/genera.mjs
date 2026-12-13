/* «Professionisti in zona»: dall'unico file sorgente `comuni.csv` genera
     · `professionisti/comuni.json`  (per il completamento del campo comune e per riconoscere il comune in un testo)
     · `supabase/migrations/0098_geo_comuni_dati.sql`  (riempie `geo_comuni`)
   Uso: node professionisti/dati/genera.mjs          (scrive i due file)
        node professionisti/dati/genera.mjs --check  (esce con 1 se i file non sono allineati al csv)
   Il test `test/professionisti-dati.test.mjs` fa lo stesso confronto.
   Fonti: codice ISTAT, nome ufficiale, sigla e regione dall'«Elenco dei comuni italiani» ISTAT (21/02/2026, CC BY 4.0);
   coordinate (centro del comune) da GeoNames, dump principale dell'Italia, record ADM3 con lo stesso codice ISTAT (CC BY 4.0, www.geonames.org). Vedi professionisti/dati/FONTI.md. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const radice = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const PERCORSI = {
  csv: join(radice, "professionisti/dati/comuni.csv"),
  json: join(radice, "professionisti/comuni.json"),
  sql: join(radice, "supabase/migrations/0098_geo_comuni_dati.sql"),
};

/* il csv è semplice (nessun campo con virgole né virgolette): una riga = un comune */
export function leggiCsv(testo) {
  const righe = testo.split("\n").filter((r) => r.trim());
  assertTesta(righe[0]);
  return righe.slice(1).map((r) => {
    const c = r.split(",");
    if (c.length !== 6) throw new Error("riga con " + c.length + " campi: " + r);
    return { istat: c[0], nome: c[1], provincia: c[2], regione: c[3], lat: Number(c[4]), lng: Number(c[5]) };
  });
}
function assertTesta(t) { if (t !== "istat,nome,provincia,regione,lat,lng") throw new Error("intestazione inattesa: " + t); }

export function valida(comuni) {
  const visti = new Set(), err = [];
  for (const c of comuni) {
    if (!/^[0-9]{6}$/.test(c.istat)) err.push("istat " + c.istat);
    if (visti.has(c.istat)) err.push("istat doppio " + c.istat);
    visti.add(c.istat);
    if (!c.nome || c.nome.length > 80) err.push("nome " + c.istat);
    if (!/^[A-Z]{2}$/.test(c.provincia)) err.push("provincia " + c.istat);
    if (!c.regione || c.regione.length > 40) err.push("regione " + c.istat);
    if (!(c.lat >= 35 && c.lat <= 48 && c.lng >= 6 && c.lng <= 19)) err.push("coordinate " + c.istat);
  }
  return err;
}

const q = (s) => "'" + s.replace(/'/g, "''") + "'";
export function costruisci(testoCsv) {
  const comuni = leggiCsv(testoCsv);
  const err = valida(comuni);
  if (err.length) throw new Error("csv non valido: " + err.slice(0, 5).join("; "));
  const json = JSON.stringify(comuni.map((c) => [c.istat, c.nome, c.provincia, c.regione, c.lat, c.lng])) + "\n";
  const blocchi = [];
  for (let i = 0; i < comuni.length; i += 500) {
    blocchi.push("insert into public.geo_comuni (istat, nome, provincia, regione, lat, lng) values\n" +
      comuni.slice(i, i + 500).map((c) => `  (${q(c.istat)}, ${q(c.nome)}, ${q(c.provincia)}, ${q(c.regione)}, ${c.lat}, ${c.lng})`).join(",\n") +
      "\non conflict (istat) do update set nome = excluded.nome, provincia = excluded.provincia, regione = excluded.regione, lat = excluded.lat, lng = excluded.lng;\n");
  }
  const sql = `-- 0098 — «Professionisti in zona», lotto 1: i dati di geo_comuni (${comuni.length} comuni). FILE GENERATO: non si modifica a mano.
-- Si rigenera con \`node professionisti/dati/genera.mjs\` dal file \`professionisti/dati/comuni.csv\`; il test
-- \`test/professionisti-dati.test.mjs\` fallisce se non sono allineati.
--
-- Fonti e licenze (dettaglio in professionisti/dati/FONTI.md):
--   · codice ISTAT, nome, sigla della provincia e regione: ISTAT, «Elenco dei comuni italiani» aggiornato al 21/02/2026,
--     licenza Creative Commons Attribuzione 4.0 (CC BY 4.0);
--   · coordinate (il centro del comune): GeoNames, dump principale dell'Italia (download.geonames.org/export/dump/IT.zip),
--     CC BY 4.0, www.geonames.org: il record ADM3 che ha lo stesso codice ISTAT del comune (abbinamento per codice, non per nome).
-- Idempotente (on conflict do update).

${blocchi.join("\n")}`;
  return { comuni, json, sql };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const r = costruisci(readFileSync(PERCORSI.csv, "utf8"));
  if (process.argv.includes("--check")) {
    const ok = readFileSync(PERCORSI.json, "utf8") === r.json && readFileSync(PERCORSI.sql, "utf8") === r.sql;
    console.log(ok ? "allineati (" + r.comuni.length + " comuni)" : "NON allineati: rigenera con node professionisti/dati/genera.mjs");
    process.exit(ok ? 0 : 1);
  }
  writeFileSync(PERCORSI.json, r.json); writeFileSync(PERCORSI.sql, r.sql);
  console.log(r.comuni.length + " comuni → comuni.json e 0098_geo_comuni_dati.sql");
}
