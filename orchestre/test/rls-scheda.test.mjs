/* Scheda evento (migrazione 0116): provata sul Postgres locale (stack Supabase vero). Utenti @example.invalid, dati finti.
   Decisioni di Simone (24/12/2026): conflitto solo se è cambiata LA STESSA SEZIONE; scheda scrivibile anche a progetto bloccato; ripristino dell'intera scheda
   o di una sezione; telefoni oscurati in uscita; accesso del proprietario con chiave `spk_` O con l'app collegata (OAuth). */
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { env, run, rest, rpc, psql, account, stamp } from "./_bgl.mjs";

const s = stamp();
async function sql(q) { const r = await psql(q); assert.equal(r.code, 0, r.err || q); const t = r.out.trim(); return t ? JSON.parse(t) : null; }
const abilita = (uid) => psql(`insert into public.mcp_abilitati (user_id) values ('${uid}') on conflict do nothing;`);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
function oauth(uid, sid, client = "client-finto") {
  const h = b64({ alg: "HS256", typ: "JWT" }), p = b64({ role: "authenticated", aud: "authenticated", sub: uid, exp: Math.floor(Date.now() / 1000) + 900, client_id: client, session_id: sid });
  return `${h}.${p}.${createHmac("sha256", env.JWT_SECRET).update(h + "." + p).digest("base64url")}`;
}
async function tokenViva(uid, client) {
  const sid = randomUUID();
  const r = await psql(`insert into auth.sessions (id, user_id, created_at, updated_at) values ('${sid}', '${uid}', now(), now());`);
  assert.equal(r.code, 0, r.err);
  return oauth(uid, sid, client);
}
async function chiave(a, flags = {}) {
  await abilita(a.uid);
  const r = await rpc(env, a.tok, "mcp_chiave_crea", { p_nome: "Prova", ...flags });
  assert.equal(r.d.ok, true, JSON.stringify(r.d));
  return r.d.chiave;
}
const scena = (extra = {}) => ({ _v: 5, stage: { w: 1000, d: 800 }, items: [{ id: "i1", type: "vlnpost", x: 100, y: 200 }], inputs: [], outputs: [],
  titolo: "Concerto di prova", luogo: "Teatro di prova", evDate: "2026-03-14", evTime: "18.30",
  orari: { loadIn: "14:00", soundcheck: "16:00", concerto: "18:30 (TBC)" },
  scaletta: [{ tipo: "brano", titolo: "Primo brano", durata: "3:30", note: "" }, { tipo: "brano", titolo: "Secondo | brano", durata: "4:00" }, { tipo: "bis", titolo: "Bis di prova" }, { tipo: "brano", titolo: "", durata: "" }],
  rider: { camerini: "Due camerini al primo piano", parcheggi: "Parcheggio dietro il teatro" },
  contacts: [{ role: "Tecnico sala", name: "Persona di prova", contact: "+39 345 1234567", note: "int. 1" }], ...extra });
const doc = () => ({ _doc: 1, _v: 5, active: "V2", variants: [{ id: "V1", name: "Scena 1", state: scena({ titolo: "Altra scena", luogo: "Altro posto" }) }, { id: "V2", name: "Scena 2", state: scena() }] });
async function progetto(uid, titolo = "Progetto di prova", data = doc()) {
  const id = randomUUID();
  const r = await psql(`insert into public.stageplot_projects (id, user_id, title, data, schema_version) values ('${id}', '${uid}', '${titolo}', $j$${JSON.stringify(data)}$j$::jsonb, 5);`);
  assert.equal(r.code, 0, r.err);
  return id;
}
const impronta = (id) => sql(`select to_json(md5(data::text)) from public.stageplot_projects where id = '${id}';`);
// le tre vie: app (sessione normale), chiave spk_, token OAuth
const via = {
  app: (a) => (fn, args) => rpc(env, a.tok, "scheda_" + fn, args),
  chiave: (k) => (fn, args) => rpc(env, env.ANON_KEY, "mcp_scheda_" + fn, { p_chiave: k, ...args }),
  token: (t) => (fn, args) => rpc(env, t, "mcp_utente_scheda_" + fn, args),
};
async function conTutto(nome, { scrittura = true, aggiunte = true, condivisione = true } = {}) {
  const a = await account(nome, s);
  const k = await chiave(a, { p_scrittura: scrittura, p_aggiunte: aggiunte, p_condivisione: condivisione });
  const client = "client-" + nome;
  await psql(`insert into public.mcp_permessi (user_id, client_id, scrittura, aggiunte, condivisione) values ('${a.uid}', '${client}', ${scrittura}, ${aggiunte}, ${condivisione}) on conflict do nothing;`);
  const t = await tokenViva(a.uid, client);
  return { a, k, t, app: via.app(a), key: via.chiave(k), tok: via.token(t) };
}
const sez = (r, nome) => r.d.sezioni.find((x) => x.sezione === nome);
const TAB_SCALETTA = "| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n| 1 | Brano uno | Persona A | in apertura |\n| 2 | Brano due | Persona B | |";

run("primo riempimento: le nove sezioni nascono dalla scena ATTIVA (info, orari, scaletta, logistica), il documento non cambia, è idempotente", async () => {
  const { a, app } = await conTutto("riemp");
  const id = await progetto(a.uid);
  const prima = await impronta(id);
  const r = await app("leggi", { p_id: id });
  assert.equal(r.d.ok, true, JSON.stringify(r.d));
  assert.equal(r.d.sezioni.length, 9);
  assert.deepEqual(r.d.sezioni.map((x) => x.sezione), ["info", "convocazioni", "organico", "logistica", "pasti", "scaletta", "mixerini", "note", "post_concerto"]);
  assert.equal(r.d.revisione, 1);
  assert.equal(sez(r, "info").testo, "Evento: Concerto di prova\nData: 14/03/2026\nOra: 18:30\nLuogo: Teatro di prova");
  assert.equal(sez(r, "convocazioni").testo, "| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n| 14:00 | Load in | | | |\n| 16:00 | Soundcheck | | | |\n| 18:30 (TBC) | Concerto | | | |");
  assert.equal(sez(r, "scaletta").testo, "| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n| 1 | Primo brano | | durata 3:30 |\n| 2 | Secondo \\| brano | | durata 4:00 |\n| Bis | Bis di prova | | |");
  assert.match(sez(r, "logistica").testo, /^Camerini: Due camerini al primo piano\nParcheggio: Parcheggio dietro il teatro\nReferente \(Tecnico sala\): Persona di prova, \+39 345 1234567 — int\. 1$/, "con telefoni interi nel database");
  assert.equal(sez(r, "pasti").testo, ""); assert.equal(sez(r, "note").testo, "");
  assert.equal(sez(r, "note").versione, 1);
  assert.equal(sez(r, "pasti").formato, undefined, "il formato si dà solo per le tabelle vuote");
  assert.match(sez(r, "organico").formato, /^\| Ruolo \| Nome \| Note \|\n\|---\|---\|---\|$/);
  assert.equal(sez(r, "organico").testo, "", "l'Organico parte vuoto: nessun dato inventato");
  assert.match(sez(r, "mixerini").formato, /^\| Musicista \| Canali \| Nomi \|\n\|---\|---\|---\|$/);
  // la seconda apertura non cambia nulla; riempire due volte = stesse righe
  const riga = await sql(`select to_json(md5(string_agg(testo || versione::text, '|' order by sezione))) from public.stageplot_scheda_sezioni where project_id = '${id}';`);
  await psql(`select public.sch_riempi('${id}'); select public.sch_riempi('${id}');`);
  assert.equal(await sql(`select to_json(md5(string_agg(testo || versione::text, '|' order by sezione))) from public.stageplot_scheda_sezioni where project_id = '${id}';`), riga);
  assert.equal(await sql(`select count(*) from public.stageplot_scheda_sezioni where project_id = '${id}';`), 9);
  assert.equal(await impronta(id), prima, "il documento del progetto non si tocca");
  // un documento senza nulla: scheda vuota, revisione 0
  const id2 = await progetto(a.uid, "Vuoto", { _doc: 1, variants: [] });
  const v = await app("leggi", { p_id: id2 });
  assert.equal(v.d.revisione, 0); assert.ok(v.d.sezioni.every((x) => x.testo === "" && x.versione === 1));
});

run("B non vede, non legge e non scrive la scheda di A, anche conoscendo l'id (app, chiave, token); il Cestino = non trovato; la ricerca non esce dall'account", async () => {
  const A = await conTutto("iso-a"), B = await conTutto("iso-b");
  const id = await progetto(A.a.uid);
  await A.app("apri", { p_id: id });
  for (const v of [B.app, B.key, B.tok]) {
    for (const [fn, args] of [["leggi", { p_id: id }], ["cronologia", { p_id: id }], ["aggiorna", { p_id: id, p_sezione: "note", p_testo: "x", p_versione: 1 }],
      ["nota", { p_id: id, p_testo: "x" }], ["ripristina", { p_id: id, p_revisione: 1 }]]) {
      assert.equal((await v(fn, args)).d.errore, "non_trovato", fn);
    }
    assert.deepEqual((await v("cerca", { p_parole: "Concerto di prova" })).d.risultati, []);
  }
  assert.equal((await rest(env, B.a.tok, `stageplot_scheda_sezioni?project_id=eq.${id}`)).d.length, 0);
  assert.equal((await rest(env, B.a.tok, `stageplot_schede?project_id=eq.${id}`)).d.length, 0);
  assert.equal((await rest(env, B.a.tok, `stageplot_scheda_storico?project_id=eq.${id}`)).d.length, 0);
  assert.equal((await rest(env, A.a.tok, `stageplot_scheda_sezioni?project_id=eq.${id}`)).d.length, 9, "A le vede (lettura diretta del proprietario)");
  // nessuna scrittura diretta dall'API, nemmeno per il proprietario
  for (const [t, body] of [["stageplot_scheda_sezioni", { project_id: id, sezione: "note", user_id: A.a.uid, testo: "x" }], ["stageplot_schede", { project_id: id, user_id: A.a.uid }], ["stageplot_scheda_storico", { project_id: id, user_id: A.a.uid, revisione: 9, sezione: "note", versione: 1, testo: "x", fonte: "app", tipo: "nota" }]]) {
    assert.ok(!(await rest(env, A.a.tok, t, { method: "POST", body })).ok, "insert diretto " + t);
  }
  assert.ok(!(await rest(env, A.a.tok, `stageplot_scheda_sezioni?project_id=eq.${id}&sezione=eq.note`, { method: "PATCH", body: { testo: "forzato" } })).ok || (await sql(`select to_json(testo) from public.stageplot_scheda_sezioni where project_id = '${id}' and sezione = 'note';`)) === "", "update diretto");
  await psql(`update public.stageplot_projects set deleted_at = now() where id = '${id}';`);
  for (const v of [A.app, A.key, A.tok]) assert.equal((await v("leggi", { p_id: id })).d.errore, "non_trovato", "nel Cestino");
  assert.equal((await A.app("nota", { p_id: id, p_testo: "x" })).d.errore, "non_trovato");
  assert.deepEqual((await A.key("cerca", { p_parole: "Concerto di prova" })).d.risultati, [], "la ricerca esclude il Cestino");
});

run("token OAuth: nessun accesso diretto alle tabelle (403 dal cancello, vuote anche saltando il cancello); le sei funzioni ammesse rispondono", async () => {
  const A = await conTutto("oa");
  const id = await progetto(A.a.uid);
  await A.app("apri", { p_id: id });
  for (const t of ["stageplot_schede", "stageplot_scheda_sezioni", "stageplot_scheda_storico", "mcp_permessi"]) {
    assert.equal((await rest(env, A.t, t + "?select=*")).status, 403, t + " lettura");
    assert.equal((await rest(env, A.t, t, { method: "POST", body: t === "mcp_permessi" ? { user_id: A.a.uid, client_id: "x" } : { project_id: id, user_id: A.a.uid } })).status, 403, t + " scrittura");
    const r = await psql(`begin; set local role authenticated; select set_config('request.jwt.claims', '{"sub":"${A.a.uid}","role":"authenticated","client_id":"x"}', true); select count(*) from public.${t}; rollback;`);
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /(^|\n)0(\n|$)/, t + ": vuota per un token, anche senza cancello");
  }
  assert.equal((await A.tok("leggi", { p_id: id })).d.ok, true);
  assert.equal((await A.tok("cerca", { p_parole: "Concerto" })).d.ok, true);
  assert.equal((await A.tok("aggiorna", { p_id: id, p_sezione: "note", p_testo: "scritta col telefono", p_versione: 1 })).d.ok, true);
  assert.equal((await A.tok("nota", { p_id: id, p_testo: "una nota" })).d.ok, true);
  assert.equal((await A.tok("cronologia", { p_id: id })).d.ok, true);
  assert.equal((await A.tok("ripristina", { p_id: id, p_revisione: 1 })).d.ok, true);
  const amm = await sql(`select to_json(sicurezza.oauth_ammessi());`);
  for (const n of ["leggi", "aggiorna", "nota", "cronologia", "ripristina", "cerca"]) assert.ok(amm.includes("POST /rpc/mcp_utente_scheda_" + n), n + " è ammessa");
  assert.ok(amm.includes("POST /rpc/mcp_utente_leggi"), "le voci di prima restano");
  // la sessione normale (senza client_id) non passa dalla via del connettore
  assert.notEqual((await via.token(A.a.tok)("leggi", { p_id: id })).d.ok, true);
});

run("ogni funzione dell'app, chiamata con un token OAuth, risponde 403 (dal cancello E dentro il corpo, anche saltando il cancello); con la sessione normale funzionano", async () => {
  const A = await conTutto("app403");
  const id = await progetto(A.a.uid);
  const chiaveId = (await rpc(env, A.a.tok, "mcp_chiavi_mie", {})).d.chiavi[0].id;
  const rpcApp = [
    ["scheda_apri", { p_id: id }], ["scheda_leggi", { p_id: id }], ["scheda_aggiorna", { p_id: id, p_sezione: "note", p_testo: "x", p_versione: 1 }], ["scheda_nota", { p_id: id, p_testo: "x" }],
    ["scheda_cronologia", { p_id: id }], ["palco_cronologia", { p_id: id }], ["scheda_ripristina", { p_id: id, p_revisione: 1 }], ["scheda_cerca", { p_parole: "prova" }],
    ["mcp_permessi_imposta", { p_client: "client-app403", p_scrittura: true }], ["mcp_permessi_mie", {}], ["mcp_chiave_permessi_imposta", { p_id: chiaveId, p_scrittura: true }], ["mcp_chiave_crea", { p_nome: "x" }],
  ];
  const argsSql = (a) => Object.entries(a).map(([k, v]) => `${k} => ${typeof v === "object" ? `$j$${JSON.stringify(v)}$j$::jsonb` : typeof v === "number" || typeof v === "boolean" ? v : `'${v}'`}`).join(", ");
  for (const [fn, args] of rpcApp) {
    assert.equal((await rpc(env, A.t, fn, args)).status, 403, fn + " col token (cancello)");
    const d = await psql(`begin; set local role authenticated; select set_config('request.jwt.claims', '{"sub":"${A.a.uid}","role":"authenticated","client_id":"x"}', true); select public.${fn}(${argsSql(args)}); rollback;`);
    assert.notEqual(d.code, 0, fn + ": il corpo respinge il token OAuth");
    assert.match(d.err, /token_oauth_non_ammesso/, fn);
  }
  for (const [fn, args] of rpcApp.slice(0, 7)) { const r = await rpc(env, A.a.tok, fn, args); assert.equal(r.status, 200, fn); assert.ok(r.d.ok !== undefined, fn); }
  assert.equal((await rpc(env, A.a.tok, "mcp_permessi_mie", {})).d.ok, true);
});

run("conflitti: si rifiuta SOLO se è cambiata LA STESSA SEZIONE (versione_cambiata con il testo attuale); sezioni diverse passano; la nota fa salire la versione", async () => {
  const A = await conTutto("conf");
  const id = await progetto(A.a.uid);
  const l = (await A.app("leggi", { p_id: id }));
  const vInfo = sez(l, "info").versione, vScal = sez(l, "scaletta").versione, vLog = sez(l, "logistica").versione;
  // l'«altro» (app) cambia la scaletta; io (chiave) avevo letto prima: sulla stessa sezione no, su un'altra sì
  const m1 = (await A.app("aggiorna", { p_id: id, p_sezione: "scaletta", p_testo: TAB_SCALETTA, p_versione: vScal })).d;
  assert.deepEqual([m1.ok, m1.versione, m1.revisione], [true, vScal + 1, 2], JSON.stringify(m1));
  const c = (await A.key("aggiorna", { p_id: id, p_sezione: "Scaletta", p_testo: TAB_SCALETTA.replace("Brano uno", "Altro"), p_versione: vScal })).d;
  assert.equal(c.errore, "versione_cambiata");
  assert.equal(c.versione_attuale, vScal + 1);
  assert.equal(c.testo_attuale, TAB_SCALETTA);
  const m2 = (await A.key("aggiorna", { p_id: id, p_sezione: "info", p_testo: "Evento: Cambiato", p_versione: vInfo })).d;
  assert.equal(m2.ok, true, "un'altra sezione passa: " + JSON.stringify(m2));
  assert.equal(m2.revisione, 3);
  // la stessa modifica con la versione aggiornata passa
  assert.equal((await A.key("aggiorna", { p_id: id, p_sezione: "scaletta", p_testo: TAB_SCALETTA.replace("Brano uno", "Altro"), p_versione: vScal + 1 })).d.ok, true);
  // una nota nella Logistica fa salire la versione: chi aveva letto prima è in conflitto (la nota non si perde)
  const n = (await A.app("nota", { p_id: id, p_testo: "ricordare il badge", p_sezione: "Logistica" })).d;
  assert.equal(n.ok, true); assert.equal(n.versione, vLog + 1);
  assert.equal((await A.key("aggiorna", { p_id: id, p_sezione: "logistica", p_testo: "sovrascrivo", p_versione: vLog })).d.errore, "versione_cambiata");
  // stesso testo = nessun cambiamento, senza versione né cronologia
  const rev = (await A.app("leggi", { p_id: id })).d.revisione;
  const st = (await A.key("aggiorna", { p_id: id, p_sezione: "info", p_testo: "Evento: Cambiato", p_versione: (await A.app("leggi", { p_id: id, p_sezione: "info" })).d.sezioni[0].versione })).d;
  assert.deepEqual([st.ok, st.nessun_cambiamento, st.revisione], [true, true, rev]);
  assert.equal((await A.app("aggiorna", { p_id: id, p_sezione: "info", p_testo: "x", p_versione: 0 })).d.errore, "forma_non_valida");
  assert.equal((await A.app("aggiorna", { p_id: id, p_sezione: "inesistente", p_testo: "x", p_versione: 1 })).d.errore, "forma_non_valida");
});

run("gara: due scritture dello STESSO testo-sezione con la stessa versione partono insieme → una sola passa; due note insieme passano entrambe", async () => {
  const A = await conTutto("gara");
  const id = await progetto(A.a.uid);
  await A.app("apri", { p_id: id });
  for (let giro = 0; giro < 4; giro++) {
    const v = sez(await A.app("leggi", { p_id: id, p_sezione: "post_concerto" }), "post_concerto").versione;
    const [r1, r2] = await Promise.all([
      A.app("aggiorna", { p_id: id, p_sezione: "post_concerto", p_testo: "uno " + giro, p_versione: v }),
      A.key("aggiorna", { p_id: id, p_sezione: "post_concerto", p_testo: "due " + giro, p_versione: v }),
    ]);
    assert.equal([r1.d, r2.d].filter((x) => x.ok).length, 1, JSON.stringify([r1.d, r2.d]));
    assert.equal([r1.d, r2.d].find((x) => !x.ok).errore, "versione_cambiata");
  }
  const antes = (await A.app("leggi", { p_id: id, p_sezione: "note" })).d.sezioni[0].versione;
  const [n1, n2] = await Promise.all([A.app("nota", { p_id: id, p_testo: "prima" }), A.key("nota", { p_id: id, p_testo: "seconda" }), A.tok("nota", { p_id: id, p_testo: "terza" })]);
  assert.ok(n1.d.ok && n2.d.ok);
  const note = (await A.app("leggi", { p_id: id, p_sezione: "note" })).d.sezioni[0];
  assert.equal(note.versione, antes + 3);
  assert.equal(note.testo.split("\n").length, 3, "nessuna nota persa: " + note.testo);
});

run("formato: tabelle a colonne fisse (scaletta, convocazioni, mixerini), maschera dei telefoni rifiutata, tetto 20.000, testi puliti; il documento resta identico", async () => {
  const A = await conTutto("forma");
  const id = await progetto(A.a.uid);
  const imp = await impronta(id);
  const v = async (n) => sez(await A.app("leggi", { p_id: id, p_sezione: n }), n).versione;
  const prova = async (nome, testo) => (await A.key("aggiorna", { p_id: id, p_sezione: nome, p_testo: testo, p_versione: await v(({ "Scaletta": "scaletta", "Mixerini personal": "mixerini", "Convocazioni e orari": "convocazioni", "Pasti": "pasti", "Organico": "organico" })[nome] || nome) })).d;
  const casi = [
    ["scaletta", "| Titolo | N° | Chi canta | Note |\n|---|---|---|---|\n| a | 1 | | |", /intestazione/],
    ["scaletta", "| N° | Titolo | Chi canta | Note |\n| 1 | a | b | c |", /trattini/],
    ["scaletta", "| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n| 1 | a | b |", /attese 4 colonne, trovate 3/],
    ["scaletta", "| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\nun testo qualsiasi", /cominciare e finire con \|/],
    ["convocazioni", "| Ora | Cosa | Chi | Dove |\n|---|---|---|---|", /intestazione/],
    ["Mixerini personal", "| Musicista | Canali |\n|---|---|", /intestazione/],
    ["organico", "| Nome | Ruolo | Note |\n|---|---|---|", /intestazione/],
    ["Organico", "| Ruolo | Nome | Note |\n|---|---|---|\n| Tastiera | Persona A |", /attese 3 colonne, trovate 2/],
    ["organico", "| Ruolo | Nome | Note |\n| Tastiera | Persona A | |", /trattini/],
    ["info", "Telefono: ••• 4567", /oscurati/],
    ["note", "x".repeat(20001), /oltre 20000/],
  ];
  for (const [n, t, re] of casi) {
    const r = await prova(n, t);
    assert.equal(r.errore, "forma_non_valida", n + " → " + JSON.stringify(r));
    assert.match(JSON.stringify(r.elenco), re);
  }
  // valide: tabella intera, tabella vuota, nome con accento e maiuscole, barra dentro una cella
  assert.equal((await prova("Scaletta", TAB_SCALETTA)).ok, true);
  assert.equal((await prova("Mixerini personal", "| Musicista | Canali | Nomi |\n|---|---|---|\n| Persona A | 1-2 | voce, chitarra |")).ok, true);
  assert.equal((await prova("Convocazioni e orari", "| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n| 14:00 | Carico | Tutti | Palco | a \\| b |")).ok, true);
  assert.equal((await prova("Organico", "| Ruolo | Nome | Note |\n|---|---|---|\n| Tastiera | Persona A | domenica |\n| Voce | Persona B | |")).ok, true);
  assert.equal((await prova("scaletta", "")).ok, true, "una tabella si può svuotare");
  // pulizia: caratteri di controllo tolti, a capo normalizzati, spazi finali
  const ok = (await prova("Pasti", "Pranzo\u0007 alle 13:00  \r\nCena dopo il concerto\r\n\r\n")).ok;
  assert.equal(ok, true);
  assert.equal(sez(await A.app("leggi", { p_id: id, p_sezione: "pasti" }), "pasti").testo, "Pranzo alle 13:00\nCena dopo il concerto");
  assert.equal(await impronta(id), imp, "il documento del progetto non è cambiato");
});

run("telefoni: oscurati in lettura, conflitto, ricerca; interi con `con_telefoni` e nell'app; le date non si toccano; una scrittura con la maschera è rifiutata", async () => {
  const A = await conTutto("tel");
  const id = await progetto(A.a.uid);
  const l = await A.key("leggi", { p_id: id, p_sezione: "logistica" });
  assert.equal(l.d.telefoni_oscurati, true);
  assert.match(l.d.sezioni[0].testo, /Persona di prova, ••• 4567/);
  assert.doesNotMatch(JSON.stringify(l.d), /1234567/);
  assert.match((await A.key("leggi", { p_id: id, p_sezione: "logistica", p_telefoni: true })).d.sezioni[0].testo, /\+39 345 1234567/);
  assert.match((await A.tok("leggi", { p_id: id, p_sezione: "logistica", p_telefoni: true })).d.sezioni[0].testo, /\+39 345 1234567/);
  assert.match((await A.app("leggi", { p_id: id, p_sezione: "logistica" })).d.sezioni[0].testo, /\+39 345 1234567/, "nel pannello dell'app i numeri sono interi");
  // date, orari e numeri brevi non sono telefoni
  await A.key("aggiorna", { p_id: id, p_sezione: "pasti", p_testo: "Il 14/03/2026 18:30 alle 2026-03-14 pranzo, 14.00-16.30, tel 0423 123456 e +39 333 9876543", p_versione: 1 });
  const p = sez(await A.key("leggi", { p_id: id, p_sezione: "pasti" }), "pasti").testo;
  assert.equal(p, "Il 14/03/2026 18:30 alle 2026-03-14 pranzo, 14.00-16.30, tel ••• 3456 e ••• 6543");
  // conflitto e ricerca non rivelano i numeri
  const c = (await A.key("aggiorna", { p_id: id, p_sezione: "logistica", p_testo: "x", p_versione: 99 })).d;
  assert.equal(c.errore, "versione_cambiata");
  assert.doesNotMatch(c.testo_attuale, /1234567/); assert.match(c.testo_attuale, /••• 4567/);
  const cerca = (await A.key("cerca", { p_parole: "Persona di prova" })).d.risultati;
  assert.ok(cerca.length >= 1); assert.doesNotMatch(JSON.stringify(cerca), /1234567/);
  // riscrivere con la maschera: rifiutato (i numeri veri non si perdono)
  const r = (await A.key("aggiorna", { p_id: id, p_sezione: "logistica", p_testo: p, p_versione: 1 })).d;
  assert.equal(r.errore, "forma_non_valida"); assert.match(JSON.stringify(r.elenco), /oscurati/);
  assert.equal((await A.key("nota", { p_id: id, p_testo: "chiamare ••• 4567" })).d.errore, "forma_non_valida");
  // la cronologia dà solo nomi e conteggi, mai il testo
  assert.doesNotMatch(JSON.stringify((await A.key("cronologia", { p_id: id })).d), /1234567|9876543|Persona di prova/);
});

run("note: data e ora di Roma, in coda, solo nelle sezioni a testo libero (in tabella: errore chiaro); tetti; permesso «aggiunte»", async () => {
  const A = await conTutto("nota");
  const id = await progetto(A.a.uid);
  const n = (await A.app("nota", { p_id: id, p_testo: "primo\nsu due righe" })).d;
  assert.equal(n.ok, true);
  assert.match(n.aggiunta_il, /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/);
  const romaOra = await sql(`select to_json(to_char(now() at time zone 'Europe/Rome', 'DD/MM/YYYY HH24:MI'));`);
  assert.ok(n.aggiunta_il === romaOra || n.aggiunta_il.slice(0, 11) === romaOra.slice(0, 11), "ora di Roma: " + n.aggiunta_il + " vs " + romaOra);
  assert.equal((await A.key("nota", { p_id: id, p_testo: "seconda", p_sezione: "Post-concerto" })).d.sezione, "post_concerto");
  assert.equal(sez(await A.app("leggi", { p_id: id, p_sezione: "note" }), "note").testo, `- ${n.aggiunta_il} — primo\n  › su due righe`);
  for (const t of ["scaletta", "Convocazioni e orari", "mixerini", "Organico"]) assert.equal((await A.app("nota", { p_id: id, p_testo: "x", p_sezione: t })).d.errore, "sezione_a_tabella", t);
  assert.equal((await A.app("nota", { p_id: id, p_testo: "   " })).d.errore, "forma_non_valida");
  assert.equal((await A.app("nota", { p_id: id, p_testo: "x".repeat(2001) })).d.errore, "forma_non_valida");
  assert.equal((await A.app("nota", { p_id: id, p_testo: "x", p_sezione: "boh" })).d.errore, "forma_non_valida");
  // sezione piena
  await psql(`update public.stageplot_scheda_sezioni set testo = repeat('a', 19990) where project_id = '${id}' and sezione = 'pasti';`);
  assert.equal((await A.app("nota", { p_id: id, p_testo: "una nota di più di dieci caratteri", p_sezione: "pasti" })).d.errore, "sezione_piena");
  // senza il permesso «aggiunte»
  const B = await conTutto("nota-b", { scrittura: false, aggiunte: false });
  const id2 = await progetto(B.a.uid);
  for (const v of [B.key, B.tok]) assert.equal((await v("nota", { p_id: id2, p_testo: "x" })).d.errore, "aggiunte_non_permesse");
  assert.equal((await B.app("nota", { p_id: id2, p_testo: "x" })).d.ok, true, "l'app è del proprietario");
});

run("permessi: sola lettura (scrittura spenta) e app senza permesso → scrittura_non_permessa; le note sono accese di serie; si accendono solo dall'app con la sessione normale", async () => {
  const sola = await conTutto("perm-sola", { scrittura: false, aggiunte: true });
  const id = await progetto(sola.a.uid);
  for (const v of [sola.key, sola.tok]) {
    assert.equal((await v("aggiorna", { p_id: id, p_sezione: "note", p_testo: "x", p_versione: 1 })).d.errore, "scrittura_non_permessa");
    assert.equal((await v("ripristina", { p_id: id, p_revisione: 1 })).d.errore, "scrittura_non_permessa");
    assert.equal((await v("leggi", { p_id: id })).d.ok, true);
    assert.equal((await v("cerca", { p_parole: "Concerto" })).d.ok, true);
    assert.equal((await v("nota", { p_id: id, p_testo: "una nota passa" })).d.ok, true);
  }
  const r = await sql(`select json_build_object('s', public.mcp_permesso('${sola.a.uid}', 'app-mai-vista', null, 'scrittura'), 'a', public.mcp_permesso('${sola.a.uid}', 'app-mai-vista', null, 'aggiunte'), 'x', public.mcp_permesso('${sola.a.uid}', null, null, 'scrittura'), 'q', public.mcp_permesso('${sola.a.uid}', 'x', null, 'contatti'));`);
  assert.deepEqual(r, { s: false, a: true, x: false, q: false });
  // un token che non è mai stato configurato (app nuova): scrittura no, note sì
  const nuova = await tokenViva(sola.a.uid, "app-nuova");
  assert.equal((await via.token(nuova)("aggiorna", { p_id: id, p_sezione: "note", p_testo: "x", p_versione: 1 })).d.errore, "scrittura_non_permessa");
  assert.equal((await via.token(nuova)("nota", { p_id: id, p_testo: "x" })).d.ok, true);
  // si accendono dall'app
  assert.equal((await rpc(env, sola.t, "mcp_permessi_imposta", { p_client: "client-perm-sola", p_scrittura: true })).status, 403, "il token non si accende i permessi");
  const acc = await rpc(env, sola.a.tok, "mcp_permessi_imposta", { p_client: "client-perm-sola", p_scrittura: true });
  assert.deepEqual([acc.d.ok, acc.d.scrittura, acc.d.aggiunte], [true, true, true], JSON.stringify(acc.d));
  const v0 = sez(await sola.tok("leggi", { p_id: id, p_sezione: "pasti" }), "pasti").versione;
  assert.equal((await sola.tok("aggiorna", { p_id: id, p_sezione: "pasti", p_testo: "Pranzo", p_versione: v0 })).d.ok, true, "il permesso acceso vale subito");
  const ch = (await rpc(env, sola.a.tok, "mcp_chiavi_mie", {})).d.chiavi[0];
  assert.deepEqual([ch.scrittura, ch.aggiunte], [false, true]);
  assert.equal((await rpc(env, sola.a.tok, "mcp_chiave_permessi_imposta", { p_id: ch.id, p_scrittura: true })).d.scrittura, true);
  assert.equal((await sola.key("aggiorna", { p_id: id, p_sezione: "pasti", p_testo: "Cena", p_versione: v0 + 1 })).d.ok, true);
  assert.equal((await rpc(env, (await account("perm-altro", s)).tok, "mcp_chiave_permessi_imposta", { p_id: ch.id, p_scrittura: false })).d.errore, "non_trovata", "un altro account non cambia le chiavi di A");
  assert.equal((await rpc(env, sola.a.tok, "mcp_permessi_imposta", { p_client: "", p_scrittura: true })).d.errore, "client_non_valido");
  assert.ok((await rpc(env, sola.a.tok, "mcp_permessi_mie", {})).d.app.some((x) => x.client_id === "client-perm-sola" && x.scrittura === true));
  const nc = await rpc(env, sola.a.tok, "mcp_chiave_crea", { p_nome: "Con flag", p_scrittura: true, p_aggiunte: false });
  assert.deepEqual([nc.d.ok, nc.d.scrittura, nc.d.aggiunte], [true, true, false], JSON.stringify(nc.d));
});

run("cronologia e ripristino: ogni scrittura è una revisione col testo intero; ripristino dell'intera scheda o di una sezione come scrittura NUOVA; la cronologia non si modifica", async () => {
  const A = await conTutto("rip");
  const id = await progetto(A.a.uid);
  const l = await A.app("leggi", { p_id: id });                        // revisione 1 (riempimento)
  const w1 = (await A.key("aggiorna", { p_id: id, p_sezione: "scaletta", p_testo: TAB_SCALETTA, p_versione: sez(l, "scaletta").versione })).d;       // rev 2
  const w2 = (await A.tok("aggiorna", { p_id: id, p_sezione: "pasti", p_testo: "Pranzo alle 13:00", p_versione: 1 })).d;                                  // rev 3
  const w3 = (await A.app("nota", { p_id: id, p_testo: "portare le prolunghe" })).d;                                                                      // rev 4
  const w4 = (await A.key("aggiorna", { p_id: id, p_sezione: "scaletta", p_testo: TAB_SCALETTA.replace("Brano uno", "Cambiato"), p_versione: w1.versione })).d; // rev 5
  assert.deepEqual([w1.revisione, w2.revisione, w3.revisione, w4.revisione], [2, 3, 4, 5]);
  const cr = (await A.app("cronologia", { p_id: id })).d;
  assert.equal(cr.revisione_attuale, 5);
  assert.deepEqual(cr.revisioni.map((x) => x.revisione), [5, 4, 3, 2, 1]);
  assert.deepEqual(cr.revisioni.map((x) => x.fonte), ["chiave", "app", "mcp", "chiave", "app"]);
  assert.equal(cr.revisioni[1].tipo, "nota"); assert.match(cr.revisioni[0].riassunto, /^Scrittura: Scaletta$/); assert.match(cr.revisioni[0].quando_roma, /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/);
  assert.equal(cr.revisioni[2].client, "client-rip");
  const filtro = (await A.app("cronologia", { p_id: id, p_sezione: "Scaletta", p_quante: 2 })).d;
  assert.deepEqual(filtro.revisioni.map((x) => x.revisione), [5, 2]);
  // ripristino di UNA sezione alla revisione 2: la scaletta torna com'era, il resto no
  const r1 = (await A.key("ripristina", { p_id: id, p_revisione: 2, p_sezione: "scaletta" })).d;
  assert.equal(r1.ok, true, JSON.stringify(r1));
  assert.equal(r1.revisione, 6); assert.deepEqual(r1.sezioni.map((x) => x.sezione), ["scaletta"]);
  assert.equal(sez(await A.app("leggi", { p_id: id }), "scaletta").testo, TAB_SCALETTA);
  assert.equal(sez(await A.app("leggi", { p_id: id }), "pasti").testo, "Pranzo alle 13:00");
  // ripristino dell'INTERA scheda alla revisione 1 (com'era al riempimento): scaletta, pasti e note tornano come allora; ogni cosa in una revisione nuova
  const r2 = (await A.tok("ripristina", { p_id: id, p_revisione: 1 })).d;
  assert.equal(r2.ok, true); assert.equal(r2.revisione, 7);
  assert.deepEqual(r2.sezioni.map((x) => x.sezione).sort(), ["note", "pasti", "scaletta"]);
  const t = await A.app("leggi", { p_id: id });
  assert.equal(sez(t, "pasti").testo, ""); assert.equal(sez(t, "note").testo, "");
  assert.match(sez(t, "scaletta").testo, /Primo brano/);
  // si può ripristinare il ripristino: niente si è perso
  assert.equal((await A.app("ripristina", { p_id: id, p_revisione: 5 })).d.ok, true);
  assert.equal(sez(await A.app("leggi", { p_id: id }), "note").testo.includes("portare le prolunghe"), true);
  assert.match(sez(await A.app("leggi", { p_id: id }), "scaletta").testo, /Cambiato/);
  // a una revisione uguale all'attuale non cambia nulla; revisioni sbagliate
  const attuale = (await A.app("leggi", { p_id: id })).d.revisione;
  const nulla = (await A.app("ripristina", { p_id: id, p_revisione: attuale })).d;
  assert.deepEqual([nulla.ok, nulla.nessun_cambiamento], [true, true]);
  assert.equal((await A.app("ripristina", { p_id: id, p_revisione: 0 })).d.errore, "revisione_non_trovata");
  assert.equal((await A.app("ripristina", { p_id: id, p_revisione: 999 })).d.errore, "revisione_non_trovata");
  assert.equal((await A.app("ripristina", { p_id: id, p_revisione: 1, p_sezione: "boh" })).d.errore, "forma_non_valida");
  // la cronologia non si modifica (né dall'API né da SQL con un ruolo qualsiasi); sparisce solo col progetto
  const mia = await rest(env, A.a.tok, `stageplot_scheda_storico?project_id=eq.${id}&select=id&limit=1`);
  assert.ok(!(await rest(env, A.a.tok, `stageplot_scheda_storico?id=eq.${mia.d[0].id}`, { method: "PATCH", body: { testo: "falso" } })).ok);
  assert.ok(!(await rest(env, A.a.tok, `stageplot_scheda_storico?id=eq.${mia.d[0].id}`, { method: "DELETE" })).ok);
  const upd = await psql(`update public.stageplot_scheda_storico set testo = 'falso' where project_id = '${id}';`);
  assert.notEqual(upd.code, 0); assert.match(upd.err, /non si modifica/);
  await psql(`delete from public.stageplot_projects where id = '${id}';`);
  assert.equal(await sql(`select count(*) from public.stageplot_scheda_storico where project_id = '${id}';`), 0, "«elimina per sempre» porta via anche la cronologia");
  assert.equal(await sql(`select count(*) from public.stageplot_scheda_sezioni where project_id = '${id}';`), 0);
});

run("progetto bloccato: la scheda resta scrivibile (il blocco protegge il disegno); il documento non cambia mai", async () => {
  const A = await conTutto("blocc");
  const id = await progetto(A.a.uid);
  const imp = await impronta(id);
  await psql(`update public.stageplot_projects set is_locked = true where id = '${id}';`);
  const imp2 = await impronta(id);
  assert.equal((await A.app("aggiorna", { p_id: id, p_sezione: "post_concerto", p_testo: "Tutto bene", p_versione: 1 })).d.ok, true);
  assert.equal((await A.key("nota", { p_id: id, p_testo: "scritta a progetto bloccato" })).d.ok, true);
  assert.equal((await A.tok("ripristina", { p_id: id, p_revisione: 1 })).d.ok, true);
  assert.equal(await impronta(id), imp2); assert.equal(imp2, imp);
  assert.equal(await sql(`select to_json(is_locked) from public.stageplot_projects where id = '${id}';`), true);
});

run("ricerca: per parole (tutte nella stessa sezione), solo i propri progetti non nel Cestino, caratteri speciali presi alla lettera, ordine per data dell'evento", async () => {
  const A = await conTutto("cerca"), B = await conTutto("cerca-b");
  const mk = (data, titolo) => progetto(A.a.uid, titolo, { _doc: 1, variants: [{ id: "V1", name: "S", state: scena({ evDate: data, titolo: "Serata " + titolo }) }] });
  const [i1, i2, i3] = [await mk("2026-03-14", "Borgoalto"), await mk("2025-05-10", "Vecchio"), await mk("2027-02-01", "Futuro")];
  await B.app("apri", { p_id: await progetto(B.a.uid, "Altro", { _doc: 1, variants: [{ id: "V1", name: "S", state: scena({ titolo: "Serata Borgoalto di B" }) }] }) });
  for (const i of [i1, i2, i3]) await A.app("apri", { p_id: i });
  await A.key("aggiorna", { p_id: i2, p_sezione: "post_concerto", p_testo: "Il 100% del pubblico_vero ha applaudito", p_versione: 1 });
  const r = (await A.key("cerca", { p_parole: "serata" })).d.risultati.filter((x) => x.sezione === "info");
  assert.deepEqual(r.map((x) => x.id), [i3, i1, i2], "dal più recente");
  assert.deepEqual(r.map((x) => x.data), ["01/02/2027", "14/03/2026", "10/05/2025"]);
  assert.ok(r.every((x) => x.estratto.length > 0 && !x.estratto.includes("\n")));
  assert.equal((await A.key("cerca", { p_parole: "100%" })).d.risultati.length, 1, "il % non è un jolly");
  assert.equal((await A.key("cerca", { p_parole: "pubblico_vero" })).d.risultati.length, 1);
  assert.equal((await A.key("cerca", { p_parole: "pubblico_xxxx" })).d.risultati.length, 0, "il _ non è un jolly");
  assert.equal((await A.key("cerca", { p_parole: "applaudito pubblico" })).d.risultati.length, 1, "più parole = tutte");
  // C4 (difetto 8): se nessuna sezione ha tutte le parole il ripiego «almeno una» c'è, ma è DICHIARATO `parziale` (prima: 0 risultati e nessun aiuto)
  const parz = (await A.key("cerca", { p_parole: "applaudito Borgoalto" })).d;
  assert.equal(parz.parziale, true, "tutte le parole nella stessa sezione: qui non c'è, il ripiego è dichiarato");
  assert.ok(parz.risultati.length > 0 && parz.risultati.every((x) => x.id !== undefined));
  assert.equal((await A.key("cerca", { p_parole: "applaudito pubblico" })).d.parziale, undefined, "con tutte le parole nella stessa sezione niente `parziale`");
  assert.equal((await A.key("cerca", { p_parole: "uno due tre quattro cinque sei sette" })).d.errore, "forma_non_valida", "oltre 6 parole: errore, non zero risultati");
  assert.equal((await A.key("cerca", { p_parole: "a" })).d.errore, "forma_non_valida");
  assert.equal((await A.key("cerca", { p_parole: "x".repeat(101) })).d.errore, "forma_non_valida");
  assert.ok(!JSON.stringify((await A.key("cerca", { p_parole: "Borgoalto" })).d).includes("di B"), "mai i progetti di un altro account");
  assert.ok((await A.key("cerca", { p_parole: "serata", p_quante: 2 })).d.risultati.length <= 2);
  await psql(`update public.stageplot_projects set deleted_at = now() where id = '${i1}';`);
  assert.ok(!(await A.key("cerca", { p_parole: "Borgoalto" })).d.risultati.some((x) => x.id === i1));
});

run("riempimento: un documento strano o senza scene non ferma nessuno e dà una scheda valida; i progetti nel Cestino non si riempiono", async () => {
  const A = await conTutto("strano");
  const brutti = [
    { _doc: 1, variants: [] }, { variants: "no" }, { evDate: 5, luogo: { x: 1 }, scaletta: "no", contacts: 7, orari: [] }, {},
    { _doc: 1, variants: [{ id: "V1", state: { evDate: "2026-02-30", evTime: "99", titolo: "x".repeat(500), scaletta: [{ tipo: "boh", titolo: "t".repeat(300), durata: "3,30abc" }, 5, null], contacts: [{ role: 1 }, { name: "N", contact: "a@b.invalid" }] } }] },
  ];
  for (const d of brutti) {
    const id = await progetto(A.a.uid, "Strano", d);
    const r = await A.app("leggi", { p_id: id });
    assert.equal(r.d.ok, true, JSON.stringify(d) + " → " + JSON.stringify(r.d));
    assert.equal(r.d.sezioni.length, 9);
  }
  const idC = await progetto(A.a.uid, "Cestino", doc());
  await psql(`update public.stageplot_projects set deleted_at = now() where id = '${idC}';`);
  await psql(`select public.sch_riempi('${idC}');`);
  assert.equal(await sql(`select count(*) from public.stageplot_schede where project_id = '${idC}';`), 0);
});

run("Organico (0117): nona sezione dopo «Convocazioni e orari»; presente in TUTTE le schede, vuota; domanda «chi suona alla tastiera»: si legge da tutte e tre le vie; cronologia e ripristino come le altre", async () => {
  const A = await conTutto("organico");
  const id = await progetto(A.a.uid);
  assert.equal(await sql(`select count(*) from public.stageplot_schede s where not exists (select 1 from public.stageplot_scheda_sezioni z where z.project_id = s.project_id and z.sezione = 'organico');`), 0, "nessuna scheda senza Organico");
  assert.deepEqual(await sql(`select to_json(array[public.sch_sezione('Organico'), public.sch_sezione('ORGANICO'), public.sch_nome('organico')]);`), ["organico", "organico", "Organico"]);
  assert.equal(await sql(`select public.sch_ordine('organico') - public.sch_ordine('convocazioni');`), 1);
  const TAB = "| Ruolo | Nome | Note |\n|---|---|---|\n| Tastiera | Persona A | domenica |\n| Voce solista | Persona B | |";
  for (const [nome, f] of [["app", A.app], ["chiave", A.key], ["token", A.tok]]) {
    const r = await f("leggi", { p_id: id, p_sezione: "Organico" });
    assert.equal(r.d.ok, true, nome + JSON.stringify(r.d));
    assert.deepEqual(r.d.sezioni.map((x) => x.sezione), ["organico"], nome);
  }
  const v = sez(await A.key("leggi", { p_id: id, p_sezione: "organico" }), "organico").versione;
  const w = await A.tok("aggiorna", { p_id: id, p_sezione: "Organico", p_testo: TAB, p_versione: v });
  assert.equal(w.d.ok, true, JSON.stringify(w.d));
  for (const f of [A.app, A.key, A.tok]) assert.equal(sez(await f("leggi", { p_id: id, p_sezione: "organico" }), "organico").testo, TAB);
  const rev = (await A.key("cronologia", { p_id: id, p_sezione: "organico" })).d.revisioni;
  assert.equal(rev.length, 1);
  assert.equal(rev[0].sezioni[0].sezione, "organico");
  // ripristino della sola sezione: torna vuota; gli altri testi non si toccano
  const p = await A.key("ripristina", { p_id: id, p_revisione: 1, p_sezione: "organico" });
  assert.equal(p.d.ok, true, JSON.stringify(p.d));
  assert.equal(sez(await A.key("leggi", { p_id: id, p_sezione: "organico" }), "organico").testo, "");
  // la ricerca trova l'Organico
  await A.key("aggiorna", { p_id: id, p_sezione: "organico", p_testo: TAB, p_versione: sez(await A.key("leggi", { p_id: id, p_sezione: "organico" }), "organico").versione });
  const c = await A.key("cerca", { p_parole: "tastiera persona" });
  assert.ok(c.d.risultati.some((x) => x.sezione === "organico"), JSON.stringify(c.d));
});

run("ricerca (0118): singolare e plurale e accenti si equivalgono (tastiera/tastiere, violino/violini, voce/voci, chitarra/chitarre); l'estratto di una tabella è l'INTERA riga", async () => {
  const A = await conTutto("radice"), B = await conTutto("radice-b");
  const id = await progetto(A.a.uid, "Radice");
  const idB = await progetto(B.a.uid, "Radice B");
  const org = "| Ruolo | Nome | Note |\n|---|---|---|\n| Tastiere | Persona A | domenica sera |\n| Violini | Persona B e Persona C | primi |\n| Voce solista | Persona D | |\n| Chitarre | Persona E | acustica |";
  const v = async (f, i) => sez(await f("leggi", { p_id: i, p_sezione: "organico" }), "organico").versione;
  assert.equal((await A.key("aggiorna", { p_id: id, p_sezione: "organico", p_testo: org, p_versione: await v(A.key, id) })).d.ok, true);
  assert.equal((await B.key("aggiorna", { p_id: idB, p_sezione: "organico", p_testo: org.replace("Persona A", "Persona Z"), p_versione: await v(B.key, idB) })).d.ok, true);
  const org1 = async (q, f = A.key) => (await f("cerca", { p_parole: q })).d.risultati.filter((x) => x.sezione === "organico");
  const riga = (r, id2) => r.find((x) => x.id === id2)?.estratto;
  for (const [q, atteso] of [["tastiera", "| Tastiere | Persona A | domenica sera |"], ["tastiere", "| Tastiere | Persona A | domenica sera |"], ["TASTIERA", "| Tastiere | Persona A | domenica sera |"],
    ["violino", "| Violini | Persona B e Persona C | primi |"], ["violini", "| Violini | Persona B e Persona C | primi |"],
    ["voce", "| Voce solista | Persona D | |"], ["voci", "| Voce solista | Persona D | |"],
    ["chitarra", "| Chitarre | Persona E | acustica |"], ["chitarre", "| Chitarre | Persona E | acustica |"]]) {
    const r = await org1(q);
    assert.equal(r.length, 1, q + " → " + JSON.stringify(r));
    assert.equal(riga(r, id), atteso, q + ": l'estratto è l'intera riga");
  }
  assert.equal((await org1("tastiera domenica")).length, 1, "più parole = tutte, anche con la radice");
  assert.equal((await org1("tastiera chitarra")).length, 1, "tutte nella stessa sezione");
  assert.equal((await org1("batteria")).length, 0, "una parola assente resta assente");
  assert.equal((await org1("tastiera", B.key)).some((x) => x.id === id), false, "mai i progetti di un altro account");
  assert.equal(await sql(`select to_json(public.sch_radice('Borgoaltè') = public.sch_radice('borgoalte'));`), true, "gli accenti non contano");
  // l'estratto di una sezione a testo libero resta una finestra di al massimo 160 caratteri senza a capo
  await A.key("nota", { p_id: id, p_testo: "Pranzo per la tastiera alle 13:00 " + "x".repeat(200), p_sezione: "pasti" });
  const t = (await A.key("cerca", { p_parole: "tastiere" })).d.risultati.find((x) => x.sezione === "pasti");
  assert.ok(t && t.estratto.length <= 160 && !t.estratto.includes("\n"), JSON.stringify(t));
});

run("pannello permessi (24/12): il tocco cambia UN campo e l'altro resta; ogni account vede e cambia solo le proprie app e chiavi; anon e token OAuth fuori", async () => {
  const P = await account("pann-a", s), Q = await account("pann-b", s);
  const app = "client-pann-" + s;
  // app mai configurata: nessuna riga (il pannello mostra i valori di serie: note sì, scrittura no)
  assert.deepEqual((await rpc(env, P.tok, "mcp_permessi_mie", {})).d.app.filter((x) => x.client_id === app), []);
  // accendere la scrittura: le note restano accese (come fa il pannello: solo p_scrittura)
  let r = await rpc(env, P.tok, "mcp_permessi_imposta", { p_client: app, p_scrittura: true });
  assert.deepEqual([r.d.ok, r.d.scrittura, r.d.aggiunte], [true, true, true], JSON.stringify(r.d));
  // spegnere le note: la scrittura resta accesa
  r = await rpc(env, P.tok, "mcp_permessi_imposta", { p_client: app, p_aggiunte: false });
  assert.deepEqual([r.d.ok, r.d.scrittura, r.d.aggiunte], [true, true, false], JSON.stringify(r.d));
  // spegnere la scrittura: le note restano spente
  r = await rpc(env, P.tok, "mcp_permessi_imposta", { p_client: app, p_scrittura: false });
  assert.deepEqual([r.d.scrittura, r.d.aggiunte], [false, false]);
  // prima azione = note spente su un'app nuova: la scrittura nasce spenta
  const app2 = app + "-b";
  r = await rpc(env, P.tok, "mcp_permessi_imposta", { p_client: app2, p_aggiunte: false });
  assert.deepEqual([r.d.scrittura, r.d.aggiunte], [false, false]);
  // Q non vede le app di P e non le cambia (la stessa app, per Q, è un'altra riga)
  assert.deepEqual((await rpc(env, Q.tok, "mcp_permessi_mie", {})).d.app.filter((x) => x.client_id.startsWith(app)), []);
  r = await rpc(env, Q.tok, "mcp_permessi_imposta", { p_client: app, p_scrittura: true });
  assert.equal(r.d.ok, true);
  const dopo = (await rpc(env, P.tok, "mcp_permessi_mie", {})).d.app.find((x) => x.client_id === app);
  assert.deepEqual([dopo.scrittura, dopo.aggiunte], [false, false], "la riga di P non è cambiata");
  // lettura diretta della tabella: ognuno solo le proprie righe
  const dir = await rest(env, Q.tok, "mcp_permessi?select=user_id,client_id");
  assert.ok(Array.isArray(dir.d) && dir.d.every((x) => x.user_id === Q.uid), "Q vede solo le proprie");
  // scrittura diretta alla tabella: negata
  assert.ok([401, 403].includes((await rest(env, P.tok, "mcp_permessi", { method: "POST", body: { user_id: P.uid, client_id: "x-diretto", scrittura: true } })).status));
  // senza accesso: nessuna delle tre funzioni
  for (const [fn, args] of [["mcp_permessi_mie", {}], ["mcp_permessi_imposta", { p_client: app, p_scrittura: true }], ["mcp_chiave_permessi_imposta", { p_id: randomUUID(), p_scrittura: true }]]) {
    const a = await rpc(env, null, fn, args);
    assert.ok(a.status === 401 || a.status === 403 || (a.d && a.d.ok === false), fn + " senza accesso: " + a.status);
  }
  // chiavi: stesso schema, un campo alla volta; revocata = non più modificabile
  await abilita(P.uid);
  const ch = await rpc(env, P.tok, "mcp_chiave_crea", { p_nome: "Pannello" });
  assert.equal(ch.d.ok, true);
  r = await rpc(env, P.tok, "mcp_chiave_permessi_imposta", { p_id: ch.d.id, p_scrittura: true });
  assert.deepEqual([r.d.ok, r.d.scrittura, r.d.aggiunte], [true, true, true]);
  r = await rpc(env, P.tok, "mcp_chiave_permessi_imposta", { p_id: ch.d.id, p_aggiunte: false });
  assert.deepEqual([r.d.scrittura, r.d.aggiunte], [true, false]);
  assert.equal((await rpc(env, P.tok, "mcp_chiave_revoca", { p_id: ch.d.id })).d.ok, true);
  assert.equal((await rpc(env, P.tok, "mcp_chiave_permessi_imposta", { p_id: ch.d.id, p_scrittura: false })).d.errore, "non_trovata", "una chiave revocata non si ritocca");
});
