/* «Chi ha quale versione» contro le funzioni SQL VERE (0151, 0153 e la scaletta), in un Postgres in memoria: nessun database esterno, nessuna rete, dati finti.
   Perché (28/12/2026): ogni copia del palco portava «poltrone: null» e il server la rifiutava, ma i banchi usavano un server finto che accettava tutto.
   Serve @electric-sql/pglite accanto a Playwright (REVIEW_DIR). Sul Mac, se manca, il banco si salta; in CI è un errore. */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { pathToFileURL } from "node:url";
import { chromium, pagina, ROOT } from "./comune.mjs";
const PG = (process.env.PG_DIR || process.env.REVIEW_DIR || homedir() + "/COWORK/STAGEPLOT/review") + "/node_modules/@electric-sql/pglite/dist/index.js";
if (!existsSync(PG)) { console.log((process.env.CI ? "✗" : "SALTATO:") + " manca @electric-sql/pglite in " + PG); process.exit(process.env.CI ? 1 : 0); }
const { PGlite } = await import(pathToFileURL(PG).href);
let ko = 0; const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) ko++; };
const U = "00000000-0000-0000-0000-0000000000a1", P = "20000000-0000-0000-0000-000000000001";

/* la stessa preparazione di supabase/tests/invii/banco.sh */
const M = ROOT + "/supabase/migrations/", leggi = (f) => readFileSync(f, "utf8"), una = (re) => { const l = readdirSync(M).filter((f) => re.test(f)); if (l.length !== 1) throw new Error("migrazione non unica: " + re); return leggi(M + l[0]); };
const finoA = (t, re) => { const i = t.search(re); if (i < 0) throw new Error("taglio non trovato: " + re); return t.slice(0, i); };
const db = new PGlite();
await db.exec(leggi(ROOT + "/supabase/tests/spazi/setup.sql")); await db.exec(leggi(ROOT + "/supabase/tests/spazi/apri.sql"));
await db.exec("create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable as $f$ select array['POST /rpc/mcp_utente_abilitato']::text[] $f$;");
await db.exec(finoA(una(/^0116_/), /^-- la pulizia degli account «solo biglietteria»/m));
for (const n of ["0117", "0118", "0119", "0120", "0121", "0122"]) await db.exec(una(new RegExp("^" + n + "_")));
await db.exec(finoA(una(/_spazi_dedicati\.sql$/), /^-- ═+ 12\. pulizia degli account/m));
const invii = una(/_invii\.sql$/);
for (const m of invii.matchAll(/from public\.([a-z_]+) where ([a-z_]+) = p_uid/g)) if (!/^stageplot_(impronte|invii)$/.test(m[1])) await db.exec(`create table if not exists public.${m[1]} (${m[2]} uuid); alter table public.${m[1]} add column if not exists ${m[2]} uuid;`);
await db.exec(invii); await db.exec(una(/_invii_fogli\.sql$/)); await db.exec(una(/_invii_scaletta\.sql$/));
await db.exec(`grant usage on schema auth to authenticated, anon; insert into auth.users (id) values ('${U}'); insert into public.stageplot_projects (id, user_id, title, data) values ('${P}', '${U}', 'Prova', '{}');
  update public.mcp_impostazioni set valore = 1 where chiave in ('invii', 'invii_fogli', 'invii_scaletta');`);
const rpc = (fn, args) => db.transaction(async (tx) => {
  await tx.query("select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)", [U, JSON.stringify({ sub: U })]); await tx.exec("set local role authenticated");
  const k = Object.keys(args); return (await tx.query(`select public.${fn}(${k.map((x, i) => x + " => $" + (i + 1)).join(", ")}) as r`, k.map((x) => args[x]))).rows[0].r;
});

/* le copie come le fa l'app: ogni tipo del catalogo, e i tre fogli su un tipo ogni dodici */
const b = await chromium.launch(), { ctx, p } = await pagina(b, [1440, 900, false]);
const casi = await p.evaluate(() => {
  const o = [], mappa = { convocazioni: "| Ora | Cosa | Chi | Dove |\n|---|---|---|---|\n| 15:30 | Soundcheck | Band | Palco |\n| sera | Cena | Tutti | |", logistica: "Corrente: 32 A" };
  Object.keys(TYPES).forEach((t, i) => {
    state.stage = { w: 1200, d: 900, blocks: [{ x: 0, y: 0, w: 1200, d: 900 }] }; recalcStageBBox(); state.items = [];
    try { addItem(t, { x: 500, y: 400 }, true); } catch (e) { return; }
    const d = inviiImprontaDiScena(activeVar, state); o.push(["stageplot", t, d]);
    if (i % 12 === 0) for (const f of ["service", "teatro", "musicisti"]) o.push(["foglio_" + f, t, inviiCopiaFoglio(foglioModello(f, mappa, { ev: { titolo: "Prova", luogo: "Teatro", evDate: "2027-03-20" }, disegno: fogliDisegnoDati(new Date()), rimessi: {} }), "sale", d, activeVar, 1)]);
  });
  return JSON.parse(JSON.stringify(o));   /* come viaggia in rete: NaN diventa null */
});
const crea = (doc, d) => doc === "stageplot" ? rpc("invii_impronta", { p_id: P, p_scena: "V1", p_versione: 1, p_dati: d }) : rpc("invii_foglio", { p_id: P, p_documento: doc, p_dati: d });
const no = []; for (const [doc, t, d] of casi) { const r = await crea(doc, d); if (!r.ok) no.push(doc + " " + t + ": " + r.errore); }
ok(casi.length > 300 && !no.length, `${casi.length - no.length} copie accettate su ${casi.length}` + (no.length ? " — " + no.slice(0, 5).join(" · ") : ""));

/* ciò che «Già detto» salva, per ogni tipo aggiunto e per i fogli */
const esiti = await p.evaluate(() => {
  const o = {}, vuoto = { v: 1, pal: [1000, 800], el: {}, ped: {}, n: { mus: 0, sed: 0, pol: 0, sg: 0, leg: 0, ld: 0 }, items: [] }, riga = (doc) => ({ a: "Andrea Prova", ruolo: "service", documento: doc, scena: "V1" });
  Object.keys(TYPES).forEach((t) => { state.items = []; try { addItem(t, { x: 500, y: 400 }, true); } catch (e) { return; } Object.assign(o, inviiMettiDaParte(riga("stageplot"), inviiAvviso(riga("stageplot"), vuoto, inviiImprontaDiScena(activeVar, state), { tecnico: false }), "gia", "2026-12-28T10:00:00.000Z")); });
  const or = (ora) => inviiOrari([{ giorno: "20/03", ora, cosa: "Soundcheck", chi: "Band", dove: "" }], "sale"), f = (ora, h) => ({ palco: vuoto, orari: or(ora), tutti: or(ora), h: h, h2: h, hm: h });
  for (const ora of ["16:00", "sera", ""]) Object.assign(o, inviiMettiDaParte(riga("foglio_service"), inviiAvviso(riga("foglio_service"), { v: 2, palco: vuoto, orari: or("15:30").map((r) => ({ g: r.g, o: r.s, r: r.r, d: r.d })), h: "0123456789abcdef", h2: "0123456789abcdef", hm: "0123456789abcdef" }, f(ora, "fedcba9876543210"), {}), "gia", "2026-12-28T10:00:00.000Z"));
  return Object.keys(o).map((k) => ({ [k]: o[k], ["sa:" + k]: o[k] }));   /* `sa:` = ciò che sa, tenuto da un «Non serve» successivo */
});
const copia = await crea("stageplot", casi[0][2]), segno = await rpc("invii_segna", { p_id: P, p_impronta: copia.id, p_a: "Andrea Prova", p_ruolo: "service", p_canale: "mail" }); ok(segno.ok, "segnato");
const male = []; for (const e of esiti) if (!(await rpc("invii_cambia", { p_riga: segno.id, p_campi: { esito: "gia_detto", esito_dati: e } })).ok) male.push(JSON.stringify(e));
ok(esiti.length > 50 && !male.length, `${esiti.length} esiti di «Già detto» accettati` + (male.length ? " — no: " + male.slice(0, 5).join(" · ") : ""));
const l = await rpc("invii_leggi", { p_id: P }); ok(l.ok && l.righe.length === 1 && l.righe[0].a === "Andrea Prova", "la riga si rilegge");
ok(JSON.stringify((await rpc("invii_copia", { p_id: P, p_impronta: copia.id })).dati.n) !== "", "la copia si rilegge");
ok((await rpc("invii_togli", { p_riga: segno.id })).ok && (await rpc("invii_copia", { p_id: P, p_impronta: copia.id })).errore === "impronta_assente", "tolta la riga, via la copia");
/* la scaletta: le copie come le fa l'app dalle due strade, il suo «Già detto» (anche tenuto da un «Non serve») e l'avviso con la copia riletta dal server */
const sc = await p.evaluate(() => {
  const voci = [{ id: "a", tipo: "porte", titolo: "" }, { id: "b", tipo: "brano", titolo: "Aurora", canta: "Anna", note_fonico: "due radio" }, { id: "c", tipo: "parlato", titolo: "Saluto", parla: "Bruno" }, { id: "d", tipo: "brano", titolo: "", stato: "da_chiarire" }, { id: "e", tipo: "bis", titolo: "Cielo" }];
  const foglio = { f: "foglio", righe: inviiScalettaDaMd(spzMd(voci)) }, lista = { f: "lista", righe: inviiScalettaDaLista([{ tipo: "brano", titolo: "Aurora", durata: "3:00", note: "x" }, { tipo: "pausa" }, { tipo: "bis", titolo: "Cielo" }]) };
  const lunga = { f: "foglio", righe: inviiScalettaDaMd(spzMd(Array.from({ length: 230 }, (_, i) => ({ id: "n" + i, tipo: "brano", titolo: "Brano " + i })))) };
  const corta = { f: "foglio", righe: foglio.righe.slice(0, -1) }, riga = { a: "Andrea Prova", ruolo: "musicisti", documento: "scaletta", scena: "scaletta" };
  const carta = inviiScalettaCopia(foglio, "scheda", "sale"), av = inviiAvviso(riga, carta, { copia: inviiScalettaCopia(corta, "scheda", "sale"), righe: corta.righe }, {});
  const gia = inviiMettiDaParte(riga, av, "gia", "2026-12-28T10:00:00.000Z"), av2 = inviiAvviso(Object.assign({}, riga, { esito_dati: gia }), carta, { copia: carta, righe: foglio.righe }, {});
  return JSON.parse(JSON.stringify({ copie: [carta, inviiScalettaCopia(lista, "pannello", "sale"), inviiScalettaCopia(lunga, "pannello", "sale")], esiti: [gia, inviiMettiDaParte(Object.assign({}, riga, { esito_dati: gia }), av2, "non", "2026-12-28T11:00:00.000Z")] }));
});
const idSc = []; for (const d of sc.copie) { const r = await rpc("invii_scaletta", { p_id: P, p_dati: d }); ok(r.ok, "copia scaletta " + d.f + " di " + d.righe.length + " righe accettata" + (r.ok ? "" : ": " + r.errore)); idSc.push(r.id); }
const riSc = await rpc("invii_segna", { p_id: P, p_impronta: idSc[idSc.length - 1], p_a: "Andrea Prova", p_ruolo: "musicisti", p_canale: "mano" }); ok(riSc.ok, "scaletta segnata" + (riSc.ok ? "" : ": " + riSc.errore));
for (const e of sc.esiti) { const r = await rpc("invii_cambia", { p_riga: riSc.id, p_campi: { esito: "gia_detto", esito_dati: e } }); ok(r.ok, "«Già detto» della scaletta accettato " + Object.keys(e).join(",") + (r.ok ? "" : ": " + r.errore)); }
ok(sc.esiti[1].sl && sc.esiti[1]["sa:sl"], "dopo «Non serve» resta ciò che sa");
const tutto = JSON.stringify((await db.query("select dati, impronta from public.stageplot_impronte where documento = 'scaletta'")).rows) + JSON.stringify((await db.query("select esito_dati from public.stageplot_invii where documento = 'scaletta'")).rows);
ok(!/Aurora|Cielo|Anna|Bruno|Saluto|radio|Brano \d/.test(tutto), "nel database nessun titolo, nome o nota della scaletta");
await ctx.close(); await b.close(); await db.close();
console.log(ko ? `\n✗ ${ko} FALLITI` : "\n✓ TUTTO VERDE"); process.exit(ko ? 1 : 0);
