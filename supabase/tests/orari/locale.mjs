// Le prove di questa cartella SENZA Docker, con PGlite (Postgres in memoria). Uso: PGLITE=<cartella con node_modules> node locale.mjs [mutazioni]
// In CI gira banco.sh su Postgres 16; questo serve sul portatile. Non è una dipendenza dell'app.
import { createRequire } from "node:module"; import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url"; import { spawn } from "node:child_process";
const QUI = path.dirname(fileURLToPath(import.meta.url)), M = path.join(QUI, "../../migrations/"), leggi = (f) => fs.readFileSync(f, "utf8");
const mut = JSON.parse(leggi(path.join(QUI, "mutazioni.json")));
async function giro(muta) {
  const { PGlite } = await import(createRequire(path.resolve(process.env.PGLITE || ".", "package.json")).resolve("@electric-sql/pglite"));
  const db = new PGlite(), x = async (n, s) => { try { await db.exec(s); } catch (e) { throw new Error(n + ": " + e.message + (e.where ? " @ " + e.where.split("\n").pop() : "")); } };
  await x("setup", leggi(path.join(QUI, "../spazi/setup.sql"))); await x("apri", leggi(path.join(QUI, "../spazi/apri.sql")));
  await x("oauth", "create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable as $f$ select array['POST /rpc/mcp_utente_abilitato']::text[] $f$;");
  await x("0116", leggi(M + "0116_scheda_evento.sql").split(/^-- la pulizia degli account «solo biglietteria»/m)[0]);
  for (const f of ["0117_scheda_organico", "0118_scheda_cerca_radice", "0119_mcp_elenco_eventi", "0120_mcp_leggi_doppia", "0121_mcp_prossimi_eventi", "0122_scheda_pannello_app"]) await x(f, leggi(M + f + ".sql"));
  await x("0125", leggi(M + "0125_spazi_dedicati.sql").split(/^-- ═+ 12\. pulizia degli account/m)[0]);
  await x("0133 (guardia del ripristino)", "alter function public.sch_ripristina_per(" + leggi(M + "0133_sic11_spazio_ovunque.sql").split("\nalter function public.sch_ripristina_per(")[1].split(/^commit;/m)[0]);
  for (const f of ["0134_spazi_lettura_senza_scrivere", "0138_sic14_scheda_telefoni", "0155_scheda_link_maps"]) await x(f, leggi(M + f + ".sql"));
  const porte = async () => JSON.stringify((await db.query("select p.proname, pg_get_functiondef(p.oid) d, p.proacl::text a from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' order by 1,2")).rows);
  const prima = await porte(); let s = leggi(M + "0157_spazio_orari.sql"), c = leggi(M + "0162_orari_chiesto.sql");
  if (muta) {   // la 0162 riscrive alcune funzioni della 0157: la mutazione va dove il codice vale adesso
    const una = (f) => f.split(muta[1]).length === 2;
    if (una(c)) c = c.replace(muta[1], () => muta[2]); else if (una(s) && !c.includes(muta[1])) s = s.replace(muta[1], () => muta[2]); else throw new Error("MUTAZIONE NON APPLICABILE");
  }
  await x("0157", s); if (!muta) await x("0157 due volte", s);
  const solo0157 = await porte(); await x("0162", c);
  if (!muta) { await x("0162 due volte", c); await x("ritorno 0162", leggi(path.join(QUI, "ritorno_0162.sql"))); if ((await porte()) !== solo0157) throw new Error("il ritorno della 0162 non riporta la 0157"); await x("0162 rimessa", c); }
  for (const b of leggi(path.join(QUI, "tests.sql")).split(/(?<=^end \$t\$;)\n/m)) await x("tests", b);   // un blocco = una transazione, come psql
  if (!muta) { await x("ritorno", leggi(path.join(QUI, "ritorno_indietro.sql"))); if ((await porte()) !== prima) throw new Error("il ritorno indietro non riporta le funzioni e i permessi di prima"); }
}
if (process.argv[2] === "una") { await giro(mut[+process.argv[3]]); process.exit(0); }
await giro(); console.log("ORARI_SQL_OK");
if (process.argv[2] === "mutazioni") {
  let i = 0, male = 0; const uno = async () => { while (i < mut.length) { const n = i++; let e = ""; const c = spawn(process.execPath, [fileURLToPath(import.meta.url), "una", n], { stdio: ["ignore", "ignore", "pipe"] }); c.stderr.on("data", (d) => e += d);
    const cod = await new Promise((r) => c.on("close", r)); const m = (/Error: (.*)/.exec(e) || [])[1] || ""; const ok = cod !== 0 && m.startsWith("tests:"); if (!ok) male++; console.log(ok ? "rosso, come deve" : "NON VISTA", "·", mut[n][0], "·", m.slice(0, 110)); } };
  await Promise.all([uno(), uno(), uno()]); process.exit(male ? 1 : 0);
}
