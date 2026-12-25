/* «Professionisti in zona», lotto 1 (migrazioni 0096-0097): schede, configurazione, stato.
   Criteri (PROGETTO § 5, lotto 1): un altro account non legge né modifica la mia scheda; l'anonimo non ha niente; i vincoli
   rifiutano ruoli fuori elenco, 4 ruoli, email o telefono nella descrizione, minorenni; la scheda è dato di lavoro per la
   pulizia degli account. Dati inventati: utenti @example.invalid, comuni di fantasia con codice 99xxxx (mai righe vere). */
import test from "node:test";
import assert from "node:assert/strict";
import { env, run, rest, rpc, psql, account, stamp } from "./_bgl.mjs";
import { admin } from "./_local.mjs";
import { createRequire } from "node:module";
const K = createRequire(import.meta.url)("../../professionisti/src/cerca.js");

const S = stamp();
const C1 = "990001", C2 = "990002";
const sql = async (q) => { const r = await psql(q); assert.equal(r.code, 0, r.err || q); return r.out.trim(); };
const adm = () => admin(env);

/* una scheda valida; `x` sovrascrive i campi */
const scheda = (uid, x = {}) => ({ user_id: uid, nome_mostrato: "Prova Uno", ruoli: ["fonico_sala"], comune_istat: C1, raggio_km: 100,
  maggiorenne: true, consenso_versione: "2026-12-bozza", ...x });
const crea = (a, x) => rest(env, a.tok, "pro_profili", { method: "POST", body: scheda(a.uid, x) });
const mie = (a) => rest(env, a.tok, "pro_profili?select=*&user_id=eq." + a.uid);

async function prepara() {
  await sql(`insert into public.geo_comuni (istat, nome, provincia, regione, lat, lng) values
    ('${C1}', 'Comune di Prova Uno', 'ZZ', 'Regione di Prova', 45.5, 12.0), ('${C2}', 'Comune di Prova Due', 'ZZ', 'Regione di Prova', 45.9, 12.4)
    on conflict (istat) do nothing;
    update public.pro_config set raccolta_aperta = true, ricerca_aperta = false, anteprima = '{}', banner_fino = null;   /* lotto 2: i test di lotto 1 creano schede, quindi la raccolta è aperta (di serie è spenta: pro 10) */
    delete from public.pro_profili;`);   /* base locale di prova: nessuna scheda avanzata da una corsa interrotta */
}
async function pulisci() {
  await sql(`delete from public.pro_profili where user_id in (select id from auth.users where email like 'sp-bgl-%-${S}@example.invalid');
    delete from public.geo_comuni where istat in ('${C1}', '${C2}');`);
}

/* ───────────────────────────────────────────────────────────── 1. proprietario e altri */

run("pro 1: la scheda è del proprietario; un altro account non la legge, non la modifica, non la cancella", async () => {
  await prepara();
  const a = await account("pro-a", S), b = await account("pro-b", S);
  const c = await crea(a);
  assert.ok(c.ok, "il proprietario crea la sua scheda: " + JSON.stringify(c.d));
  assert.equal((await mie(a)).d.length, 1, "la vede");
  assert.equal((await rest(env, b.tok, "pro_profili?select=*")).d.length, 0, "B non vede nessuna scheda (neanche per elenco)");
  assert.equal((await rest(env, b.tok, "pro_profili?select=*&user_id=eq." + a.uid)).d.length, 0, "B non la trova nemmeno per account");
  const m = await rest(env, b.tok, "pro_profili?user_id=eq." + a.uid, { method: "PATCH", body: { nome_mostrato: "Rubata" } });
  assert.deepEqual(m.d, [], "B non modifica nessuna riga");
  const d = await rest(env, b.tok, "pro_profili?user_id=eq." + a.uid, { method: "DELETE" });
  assert.deepEqual(d.d, [], "B non cancella nessuna riga");
  assert.equal((await mie(a)).d[0].nome_mostrato, "Prova Uno", "la scheda di A è intatta");
  /* B non crea una scheda a nome di un altro, nemmeno se quell'altro non ne ha ancora una (niente conflitto di chiave: conta solo la RLS) */
  const terzo = await account("pro-b2", S);
  const i = await rest(env, b.tok, "pro_profili", { method: "POST", body: scheda(terzo.uid, { nome_mostrato: "Intruso" }) });
  assert.equal(i.ok, false, "B non crea una scheda a nome di un terzo");
  assert.equal(await sql(`select count(*) from public.pro_profili where user_id = '${terzo.uid}'`), "0");
  await pulisci();
});

run("pro 1b: le quattro policy di pro_profili sono tutte «solo il proprietario» (auth.uid() = user_id), per authenticated e nessun altro ruolo", async () => {
  const r = JSON.parse(await sql(`select json_agg(json_build_object('cmd', cmd, 'roles', roles::text, 'qual', qual, 'check', with_check) order by cmd)
    from pg_policies where schemaname = 'public' and tablename = 'pro_profili' and permissive = 'PERMISSIVE';`));   /* O3: la policy RESTRICTIVE o3_oauth_nega non è una di queste */
  assert.deepEqual(r.map((x) => x.cmd), ["DELETE", "INSERT", "SELECT", "UPDATE"], "esattamente quattro policy, una per comando");
  for (const x of r) {
    assert.equal(x.roles, "{authenticated}", x.cmd + ": solo authenticated");
    const e = x.cmd === "INSERT" ? x.check : x.qual;
    assert.match(e, /^\(?auth\.uid\(\) = user_id\)?$/, x.cmd + ": condizione = proprietario, trovato " + e);
    if (x.cmd === "UPDATE") assert.match(x.check, /^\(?auth\.uid\(\) = user_id\)?$/, "UPDATE: anche il valore nuovo resta del proprietario");
  }
});

run("pro 2: il proprietario non cambia user_id né scheda_id, e non li sceglie alla creazione", async () => {
  await prepara();
  const a = await account("pro-c", S), b = await account("pro-d", S);
  const sceltoId = "11111111-1111-4111-8111-111111111111";
  assert.equal((await crea(a, { scheda_id: sceltoId })).ok, false, "scheda_id non si sceglie");
  assert.ok((await crea(a)).ok);
  const id0 = (await mie(a)).d[0].scheda_id;
  assert.match(id0, /^[0-9a-f-]{36}$/, "scheda_id nasce da solo");
  assert.equal((await rest(env, a.tok, "pro_profili?user_id=eq." + a.uid, { method: "PATCH", body: { scheda_id: sceltoId } })).ok, false, "scheda_id non si cambia");
  assert.equal((await rest(env, a.tok, "pro_profili?user_id=eq." + a.uid, { method: "PATCH", body: { user_id: b.uid } })).ok, false, "user_id non si cambia");
  assert.equal((await mie(a)).d[0].scheda_id, id0);
  const ok = await rest(env, a.tok, "pro_profili?user_id=eq." + a.uid, { method: "PATCH", body: { nome_mostrato: "Nome Nuovo", in_pausa: true } });
  assert.ok(ok.ok && ok.d.length === 1, "i campi suoi si cambiano: " + JSON.stringify(ok.d));
  await pulisci();
});

/* ───────────────────────────────────────────────────────────── 2. anonimo */

run("pro 3: l'anonimo non ha nessun permesso su schede, configurazione, comuni né sulle funzioni", async () => {
  await prepara();
  for (const t of ["pro_profili?select=*", "pro_config?select=*", "geo_comuni?select=*"]) {
    const r = await rest(env, env.ANON_KEY, t);
    assert.ok(r.status === 401 || r.status === 403, t + ": anonimo rifiutato (" + r.status + ")");
  }
  const ins = await rest(env, env.ANON_KEY, "pro_profili", { method: "POST", body: scheda("00000000-0000-0000-0000-000000000000") });
  assert.ok(ins.status === 401 || ins.status === 403, "anonimo non scrive (" + ins.status + ")");
  const f = await rpc(env, env.ANON_KEY, "pro_stato", {});
  assert.ok(f.status === 401 || f.status === 403 || f.status === 404, "anonimo non chiama pro_stato (" + f.status + ")");
  const p = await sql(`select json_build_object('anon_tab', has_table_privilege('anon','public.pro_profili','select,insert,update,delete'),
    'anon_cfg', has_table_privilege('anon','public.pro_config','select,insert,update,delete'), 'anon_geo', has_table_privilege('anon','public.geo_comuni','select,insert,update,delete'),
    'anon_fn', has_function_privilege('anon','public.pro_stato()','execute'), 'pub_fn', has_function_privilege('public','public.pro_stato()','execute'));`);
  assert.deepEqual(JSON.parse(p), { anon_tab: false, anon_cfg: false, anon_geo: false, anon_fn: false, pub_fn: false });
  await pulisci();
});

run("pro 4: chi ha un account non legge né scrive pro_config e geo_comuni direttamente", async () => {
  await prepara();
  const a = await account("pro-e", S);
  for (const t of ["pro_config?select=*", "geo_comuni?select=*"]) assert.equal((await rest(env, a.tok, t)).ok, false, t + ": nessun accesso diretto");
  assert.equal((await rest(env, a.tok, "pro_config", { method: "PATCH", body: { ricerca_aperta: true } })).ok, false, "non apre la ricerca da solo");
  assert.equal((await sql("select ricerca_aperta from public.pro_config")), "f");
  await pulisci();
});

/* ───────────────────────────────────────────────────────────── 3. vincoli */

run("pro 5: i vincoli rifiutano ruoli, strumenti, generi, testo, raggio, link e minorenni fuori regola", async () => {
  await prepara();
  const a = await account("pro-f", S);
  const casi = {
    "ruolo fuori elenco": { ruoli: ["mago"] },
    "nessun ruolo": { ruoli: [] },
    "4 ruoli": { ruoli: ["luci", "video", "backliner", "rigger"] },
    "ruolo ripetuto": { ruoli: ["luci", "luci"] },
    "strumenti senza essere musicista": { ruoli: ["luci"], strumenti: ["chitarra"] },
    "musicista senza strumento": { ruoli: ["musicista"], strumenti: [] },
    "musicista con 4 strumenti": { ruoli: ["musicista"], strumenti: ["a", "b", "c", "d"] },
    "generi senza essere DJ": { ruoli: ["luci"], generi: ["latino"] },
    "genere fuori elenco": { ruoli: ["dj"], generi: ["polka"] },
    "4 generi": { ruoli: ["dj"], generi: ["latino", "lounge", "liscio", "matrimoni"] },
    "email nella descrizione": { descrizione: "scrivimi a prova@example.invalid" },
    "telefono nella descrizione": { descrizione: "chiamami al 333 123 4567" },
    "telefono con trattini": { descrizione: "tel 0423-123-456" },
    "telefono con prefisso tra parentesi": { descrizione: "tel (0423) 123456" },
    "telefono con parentesi senza spazio": { descrizione: "0423)123456" },
    "telefono con prefisso internazionale": { descrizione: "chiama +39 333 1234567" },
    "sette cifre di fila (soglia)": { descrizione: "1234567" },
    "email nel nome visibile": { nome_mostrato: "mario@example.invalid" },
    "telefono nel nome visibile": { nome_mostrato: "Mario 333 1234567" },
    "telefono con parentesi nel nome visibile": { nome_mostrato: "Mario (0423) 123456" },
    "descrizione di 281 caratteri": { descrizione: "a".repeat(281) },
    "minorenne": { maggiorenne: false },
    "raggio 30 km": { raggio_km: 30 },
    "link senza https": { link: "http://example.invalid/pagina" },
    "link con spazi": { link: "https://example.invalid/una pagina" },
    "nome di un carattere": { nome_mostrato: "X" },
    "nome di 61 caratteri": { nome_mostrato: "N".repeat(61) },
    "nome con spazi ai bordi": { nome_mostrato: " Prova " },
    "comune inesistente": { comune_istat: "999999" },
    "consenso senza versione": { consenso_versione: "" },
  };
  for (const [nome, x] of Object.entries(casi)) assert.equal((await crea(a, x)).ok, false, "dovrebbe essere rifiutato: " + nome);
  assert.equal((await mie(a)).d.length, 0, "nessuna scheda è passata");
  /* e le schede in regola passano (anche i casi limite) */
  const buone = [
    { ruoli: ["musicista"], strumenti: ["chitarra-elettrica"] },
    { ruoli: ["dj", "luci", "video"], generi: ["latino", "lounge", "liscio"] },
    { raggio_km: null, descrizione: "Lavoro da vent'anni nei teatri del Veneto e dintorni.", link: "https://example.invalid/me" },
    { descrizione: "x".repeat(280), in_pausa: true },
    { descrizione: "123456" },                                   /* sei cifre: sotto la soglia delle 7 */
    { descrizione: "Lavoro dal 2019 al 2024 nei teatri." },      /* gli anni scritti «dal… al…» passano */
    { nome_mostrato: "Mario Rossi 2" },
  ];
  for (const x of buone) {
    await sql(`delete from public.pro_profili where user_id = '${a.uid}'`);
    const r = await crea(a, x);
    assert.ok(r.ok, "dovrebbe passare " + JSON.stringify(x) + ": " + JSON.stringify(r.d));
  }
  await pulisci();
});

/* ───────────────────────────────────────────────────────────── 4. pro_stato() */

run("pro 6: pro_stato dice se la ricerca è aperta per me (chiusa, anteprima, aperta) e il numero solo da 10 schede", async () => {
  await prepara();
  const a = await account("pro-g", S), b = await account("pro-h", S);
  const st = async (x) => (await rpc(env, x.tok, "pro_stato", {})).d;
  assert.deepEqual(await st(a), { ok: true, aperta: false, raccolta: true, banner: false, schede: null }, "chiusa di serie (banner spento)");
  await sql(`update public.pro_config set anteprima = array['${a.uid}']::uuid[] where id`);
  assert.equal((await st(a)).aperta, true, "in anteprima vede aperta");
  assert.equal((await st(b)).aperta, false, "gli altri no");
  await sql(`update public.pro_config set anteprima = '{}'`);
  await sql(`update public.pro_config set ricerca_aperta = true where id`);
  assert.equal((await st(b)).aperta, true, "ricerca aperta a tutti");
  await sql(`update public.pro_config set ricerca_aperta = false where id`);
  /* il numero: 9 schede attive = niente; 10 = il numero; una in pausa non conta */
  const conti = [];
  for (let i = 0; i < 10; i++) conti.push(await account("pro-n" + i, S));
  for (let i = 0; i < 9; i++) assert.ok((await crea(conti[i])).ok);
  assert.equal((await st(a)).schede, null, "9 schede: il numero non si dice");
  assert.ok((await crea(conti[9])).ok);
  assert.equal((await st(a)).schede, 10, "10 schede: si dice");
  assert.ok((await rest(env, conti[0].tok, "pro_profili?user_id=eq." + conti[0].uid, { method: "PATCH", body: { in_pausa: true } })).ok);
  assert.equal((await st(a)).schede, null, "una in pausa non conta: 9");
  await pulisci();
});

/* ───────────────────────────────────────────────────────────── 5. account e cancellazione */

run("pro 7: chi ha una scheda non è «solo biglietteria» (la pulizia automatica non lo tocca); cancellare l'account cancella la scheda", async () => {
  await prepara();
  const a = await account("pro-i", S);
  assert.equal((await rpc(env, a.tok, "bgl_pubblico_registra", {})).d.ok, true);
  const solo = async () => (await rpc(env, adm(), "bgl_account_solo_biglietteria", { p_uid: a.uid })).d;
  assert.equal(await solo(), true, "senza scheda: solo biglietteria");
  assert.ok((await crea(a)).ok);
  assert.equal(await solo(), false, "con la scheda: dato di lavoro, non si pulisce");
  /* la cancellazione dell'account porta via la scheda (cascade) */
  const d = await fetch(env.API_URL + "/auth/v1/admin/users/" + a.uid, { method: "DELETE", headers: { apikey: adm(), Authorization: "Bearer " + adm() } });
  assert.ok(d.ok, "account cancellato");
  assert.equal(await sql(`select count(*) from public.pro_profili where user_id = '${a.uid}'`), "0", "la scheda è sparita con l'account");
  await pulisci();
});

run("pro 8: aggiornato_il cambia a ogni modifica, creato_il no", async () => {
  await prepara();
  const a = await account("pro-l", S);
  assert.ok((await crea(a)).ok);
  const p = (await mie(a)).d[0];
  await new Promise((ok) => setTimeout(ok, 30));
  assert.ok((await rest(env, a.tok, "pro_profili?user_id=eq." + a.uid, { method: "PATCH", body: { descrizione: "Nuova." } })).ok);
  const q = (await mie(a)).d[0];
  assert.ok(q.aggiornato_il > p.aggiornato_il, "aggiornato_il avanza");
  assert.equal(q.creato_il, p.creato_il, "creato_il resta");
  await pulisci();
});

/* ───────────────────────────────────────────────────────────── 6. i dati dei comuni (0096-0098) */

run("pro 9: geo_comuni contiene esattamente le righe di professionisti/comuni.json (stessi codici, nomi e coordinate)", async () => {
  const { readFileSync } = await import("node:fs");
  const json = JSON.parse(readFileSync(new URL("../../professionisti/comuni.json", import.meta.url), "utf8"));
  const n = await sql("select count(*) from public.geo_comuni where istat !~ '^99'");
  assert.equal(Number(n), json.length, "numero di righe");
  /* una firma di tutte le righe: stessa stringa dal json e dal database */
  const firmaJson = json.map((c) => c.join("|")).sort().join("\n");
  const db = await sql("select string_agg(istat || '|' || nome || '|' || provincia || '|' || regione || '|' || lat::text || '|' || lng::text, E'\n' order by istat || '|' || nome || '|' || provincia || '|' || regione || '|' || lat::text || '|' || lng::text) from public.geo_comuni where istat !~ '^99'");
  assert.equal(db, firmaJson, "il database e comuni.json differiscono");
});

/* ───────────────────────────────────────────────────────────── 7. data del consenso (decide il server) */

run("pro 10: consenso_il lo decide il server: il client non la sceglie, si aggiorna solo se cambia la versione del consenso", async () => {
  await prepara();
  const a = await account("pro-m", S);
  const futura = "2099-01-01T00:00:00Z", passata = "2001-01-01T00:00:00Z";
  assert.equal((await crea(a, { consenso_il: futura })).ok, false, "alla creazione consenso_il non si sceglie (futura)");
  assert.equal((await crea(a, { consenso_il: passata })).ok, false, "alla creazione consenso_il non si sceglie (passata)");
  const r = await crea(a);
  assert.ok(r.ok, JSON.stringify(r.d));
  const p = (await mie(a)).d[0];
  assert.ok(Math.abs(Date.parse(p.consenso_il) - Date.now()) < 60000, "alla creazione è l'ora del server");
  assert.equal((await rest(env, a.tok, "pro_profili?user_id=eq." + a.uid, { method: "PATCH", body: { consenso_il: passata } })).ok, false, "consenso_il non si cambia dal client");
  assert.equal((await mie(a)).d[0].consenso_il, p.consenso_il, "intatta");
  /* una modifica che non tocca il consenso lascia la data com'è; cambiare versione la porta all'ora del server */
  await sql(`update public.pro_profili set consenso_il = '2020-01-01T00:00:00Z' where user_id = '${a.uid}'`);
  assert.ok((await rest(env, a.tok, "pro_profili?user_id=eq." + a.uid, { method: "PATCH", body: { descrizione: "Solo la descrizione." } })).ok);
  assert.ok(Date.parse((await mie(a)).d[0].consenso_il) === Date.parse("2020-01-01T00:00:00Z"), "descrizione cambiata: consenso_il resta");
  assert.ok((await rest(env, a.tok, "pro_profili?user_id=eq." + a.uid, { method: "PATCH", body: { consenso_versione: "2026-12-v2" } })).ok);
  assert.ok(Math.abs(Date.parse((await mie(a)).d[0].consenso_il) - Date.now()) < 60000, "versione nuova: consenso_il = ora del server");
  assert.equal(await sql(`select has_column_privilege('authenticated','public.pro_profili','consenso_il','insert') or has_column_privilege('authenticated','public.pro_profili','consenso_il','update')`), "f");
  await pulisci();
});

/* ───────────────────────────────────────────────────────────── 7. raccolta spenta di serie (lotto 2, migrazione 0105) */

run("pro 10: raccolta SPENTA di serie: nessuno crea una scheda; anteprima sì; accesa a tutti sì; modificare e cancellare restano sempre possibili", async () => {
  await prepara();
  const a = await account("pro-r1", S), b = await account("pro-r2", S);
  const st = async (x) => (await rpc(env, x.tok, "pro_stato", {})).d;
  /* la colonna nasce falsa: una base nuova (db reset) parte spenta */
  assert.equal(await sql(`select column_default from information_schema.columns where table_schema='public' and table_name='pro_config' and column_name='raccolta_aperta'`), "false", "default spento");
  await sql(`update public.pro_config set raccolta_aperta = false where id`);
  assert.equal((await st(a)).raccolta, false, "pro_stato: raccolta chiusa");
  const no = await crea(a);
  assert.equal(no.ok, false, "con la raccolta chiusa la scheda non si crea (neanche chiamando l'API a mano)");
  assert.match(JSON.stringify(no.d), /raccolta_chiusa/, "il motivo è dichiarato");
  assert.equal(await sql(`select count(*) from public.pro_profili where user_id = '${a.uid}'`), "0");
  /* anteprima: solo gli account indicati */
  await sql(`update public.pro_config set anteprima = array['${a.uid}']::uuid[] where id`);
  assert.equal((await st(a)).raccolta, true, "in anteprima vede la raccolta aperta");
  assert.equal((await st(b)).raccolta, false, "gli altri no");
  assert.ok((await crea(a)).ok, "l'account in anteprima crea la scheda");
  assert.equal((await crea(b)).ok, false, "B, fuori anteprima, no");
  /* acceso a tutti */
  await sql(`update public.pro_config set anteprima = '{}', raccolta_aperta = true where id`);
  assert.equal((await st(b)).raccolta, true);
  assert.ok((await crea(b)).ok, "raccolta aperta: B crea");
  /* richiusa: chi ha una scheda la modifica e la toglie comunque */
  await sql(`update public.pro_config set raccolta_aperta = false where id`);
  assert.ok((await rest(env, b.tok, "pro_profili?user_id=eq." + b.uid, { method: "PATCH", body: { descrizione: "Ancora modificabile." } })).ok, "modifica con raccolta chiusa");
  const d = await rest(env, b.tok, "pro_profili?user_id=eq." + b.uid, { method: "DELETE" });
  assert.ok(d.ok, "cancella con raccolta chiusa");
  assert.equal(await sql(`select count(*) from public.pro_profili where user_id = '${b.uid}'`), "0", "riga cancellata davvero");
  await pulisci();
  await sql(`update public.pro_config set raccolta_aperta = false, anteprima = '{}' where id`);   /* a fine corsa la base torna com'è in produzione */
});

run("pro 10b: lato server (psql, chiave di servizio) la creazione non passa dall'interruttore: solo chi chiama con un account è soggetto", async () => {
  await prepara();
  await sql(`update public.pro_config set raccolta_aperta = false, anteprima = '{}' where id`);
  const a = await account("pro-r4", S);
  const r = await psql(`insert into public.pro_profili (user_id, nome_mostrato, ruoli, comune_istat, raggio_km, maggiorenne, consenso_versione)
    values ('${a.uid}', 'Prova Server', array['luci'], '${C1}', 100, true, '2026-12-bozza')`);
  assert.equal(r.code, 0, "inserimento lato server con raccolta chiusa: " + r.err);
  assert.equal(await sql(`select count(*) from public.pro_profili where user_id = '${a.uid}'`), "1");
  await pulisci();
});

run("pro 11: la funzione pro_raccolta_per e il trigger non si chiamano da fuori (solo il server)", async () => {
  const q = JSON.parse(await sql(`select json_build_object(
    'anon_r', has_function_privilege('anon','public.pro_raccolta_per(uuid)','execute'),
    'auth_r', has_function_privilege('authenticated','public.pro_raccolta_per(uuid)','execute'),
    'auth_t', has_function_privilege('authenticated','public.pro_profili_solo_se_raccolta()','execute'),
    'sec_def', (select prosecdef from pg_proc where proname='pro_raccolta_per'))`));
  assert.deepEqual(q, { anon_r: false, auth_r: false, auth_t: false, sec_def: true });
  const a = await account("pro-r3", S);
  const r = await rpc(env, a.tok, "pro_raccolta_per", { p_uid: a.uid });
  assert.equal(r.ok, false, "un utente non chiama pro_raccolta_per");
});

run("pro 12: fusione di comuni — pro_comuni_fusione sposta le schede sul comune nuovo e toglie i vecchi; da fuori nessuno la chiama; errori = niente a metà", async () => {
  await prepara();
  const V1 = "990011", V2 = "990012", NUOVO = "990013";
  await sql(`insert into public.geo_comuni (istat, nome, provincia, regione, lat, lng) values
    ('${V1}', 'Comune Vecchio Uno', 'ZZ', 'Regione di Prova', 45.5, 12.0), ('${V2}', 'Comune Vecchio Due', 'ZZ', 'Regione di Prova', 45.6, 12.1),
    ('${NUOVO}', 'Comune Fuso', 'ZZ', 'Regione di Prova', 45.55, 12.05) on conflict (istat) do nothing;`);
  const a = await account("pro-f1", S), b = await account("pro-f2", S), c = await account("pro-f3", S);
  assert.ok((await crea(a, { comune_istat: V1 })).ok, "scheda sul vecchio uno");
  assert.ok((await crea(b, { comune_istat: V2 })).ok, "scheda sul vecchio due");
  assert.ok((await crea(c, { comune_istat: C1 })).ok, "scheda su un comune che non c'entra");
  /* permessi: né l'anonimo né un utente con account */
  const q = JSON.parse(await sql(`select json_build_object(
    'anon', has_function_privilege('anon','public.pro_comuni_fusione(text[],text)','execute'),
    'auth', has_function_privilege('authenticated','public.pro_comuni_fusione(text[],text)','execute'),
    'srv',  has_function_privilege('service_role','public.pro_comuni_fusione(text[],text)','execute'),
    'sec_def', (select prosecdef from pg_proc where proname='pro_comuni_fusione'))`));
  assert.deepEqual(q, { anon: false, auth: false, srv: true, sec_def: true });
  assert.equal((await rpc(env, a.tok, "pro_comuni_fusione", { p_vecchi: [V1], p_nuovo: NUOVO })).ok, false, "un utente non la chiama");
  assert.equal(await sql(`select count(*) from public.geo_comuni where istat = '${V1}'`), "1", "il comune vecchio è ancora lì");
  /* errori: niente a metà (le schede restano dove sono, i comuni restano tutti) */
  const errori = [[[V1], "990099"], [[], NUOVO], [[V1], NUOVO.slice(1)], [[NUOVO, V1], NUOVO], [["12345"], NUOVO]];
  for (const [vecchi, nuovo] of errori) {
    const r = await rpc(env, admin(env), "pro_comuni_fusione", { p_vecchi: vecchi, p_nuovo: nuovo });
    assert.equal(r.ok, false, "da rifiutare: " + JSON.stringify([vecchi, nuovo]));
  }
  assert.equal(await sql(`select count(*) from public.pro_profili where comune_istat = '${V1}'`), "1", "dopo gli errori la scheda è ancora sul vecchio uno");
  assert.equal(await sql(`select count(*) from public.geo_comuni where istat in ('${V1}','${V2}','${NUOVO}')`), "3");
  /* la fusione vera */
  const ok = await rpc(env, admin(env), "pro_comuni_fusione", { p_vecchi: [V1, V2], p_nuovo: NUOVO });
  assert.ok(ok.ok, JSON.stringify(ok.d));
  assert.equal(ok.d, 2, "due schede spostate");
  assert.equal(await sql(`select count(*) from public.geo_comuni where istat in ('${V1}','${V2}')`), "0", "i comuni vecchi non ci sono più");
  assert.equal((await mie(a)).d[0].comune_istat, NUOVO);
  assert.equal((await mie(b)).d[0].comune_istat, NUOVO);
  assert.equal((await mie(c)).d[0].comune_istat, C1, "la scheda di un altro comune non si muove");
  /* chiamata ripetuta: nessun comune vecchio da togliere, nessuna scheda da spostare, nessun errore */
  const di_nuovo = await rpc(env, admin(env), "pro_comuni_fusione", { p_vecchi: [V1, V2], p_nuovo: NUOVO });
  assert.ok(di_nuovo.ok && di_nuovo.d === 0, "ripetuta = 0 schede");
  await sql(`delete from public.pro_profili where user_id in (select id from auth.users where email like 'sp-bgl-%-${S}@example.invalid');
    delete from public.geo_comuni where istat in ('${NUOVO}');`);
  await pulisci();
});

run("pro 14: pro_distanza_km è matematica pura, solo lato server, e dà gli stessi chilometri del JavaScript (cerca.js) sui comuni veri", async () => {
  const q = JSON.parse(await sql(`select json_build_object(
    'anon', has_function_privilege('anon','public.pro_distanza_km(double precision,double precision,double precision,double precision)','execute'),
    'auth', has_function_privilege('authenticated','public.pro_distanza_km(double precision,double precision,double precision,double precision)','execute'),
    'srv',  has_function_privilege('service_role','public.pro_distanza_km(double precision,double precision,double precision,double precision)','execute'),
    'imm',  (select provolatile from pg_proc where proname='pro_distanza_km'))`));
  assert.deepEqual(q, { anon: false, auth: false, srv: true, imm: "i" });
  const a = await account("pro-d1", S);
  assert.equal((await rpc(env, a.tok, "pro_distanza_km", { lat1: 45, lng1: 12, lat2: 46, lng2: 13 })).ok, false, "un utente non la chiama da fuori");
  const coppie = [["Bassano del Grappa", "Vicenza"], ["Roma", "Milano"], ["Jesolo", "Reggio di Calabria"], ["Roma", "Roma"], ["Lampedusa e Linosa", "Bolzano/Bozen"]];
  for (const [x, y] of coppie) {
    const r = JSON.parse(await sql(`select json_build_object('x', (select json_build_array(lat, lng) from public.geo_comuni where nome = '${x}' limit 1), 'y', (select json_build_array(lat, lng) from public.geo_comuni where nome = '${y}' limit 1))`));
    assert.ok(r.x && r.y, "comuni veri nel database: " + x + " / " + y);
    const sqlKm = Number(await sql(`select public.pro_distanza_km(${r.x[0]}, ${r.x[1]}, ${r.y[0]}, ${r.y[1]})`));
    const jsKm = K.distanzaKm(r.x[0], r.x[1], r.y[0], r.y[1]);
    assert.ok(Math.abs(sqlKm - jsKm) < 1e-6, `${x}-${y}: SQL ${sqlKm} contro JS ${jsKm}`);
  }
  assert.equal(await sql(`select public.pro_distanza_km(45, 12, 45, 12)`), "0", "stesso punto = 0");
  assert.equal(await sql(`select public.pro_distanza_km(null, 12, 45, 12) is null`), "t", "strict: un dato mancante dà null, non un errore");
  assert.ok(Math.abs(Number(await sql(`select public.pro_distanza_km(0, 0, 0, 180)`)) - Math.PI * 6371) < 1e-6, "antipodi: niente NaN per l'arrotondamento");
  await pulisci();
});

run("pro 13: banner — spento di serie; pro_stato().banner solo con raccolta aperta per me + data non scaduta + nessuna scheda mia; l'anonimo non ha niente", async () => {
  await prepara();
  const a = await account("pro-bn1", S), b = await account("pro-bn2", S);
  const banner = async (x) => { const r = await rpc(env, x.tok, "pro_stato", {}); assert.ok(r.ok, JSON.stringify(r.d)); return r.d; };
  const cfg = (raccolta, anteprima, fino) => sql(`update public.pro_config set raccolta_aperta = ${raccolta}, anteprima = ${anteprima}, banner_fino = ${fino};`);
  /* di serie: nulla = spento, per tutti */
  assert.equal(await sql(`select banner_fino is null from public.pro_config`), "t", "di serie banner_fino è nulla");
  await cfg("true", "'{}'", "null"); assert.equal((await banner(a)).banner, false, "raccolta aperta ma data nulla: niente banner");
  /* data nel futuro e raccolta aperta a tutti: sì, ma chi ha già una scheda no */
  await cfg("true", "'{}'", "current_date + 7"); assert.equal((await banner(a)).banner, true, "raccolta aperta + data futura: sì");
  assert.equal((await banner(a)).raccolta, true);
  await cfg("true", "'{}'", "current_date"); assert.equal((await banner(a)).banner, true, "ultimo giorno incluso");
  await cfg("true", "'{}'", "current_date - 1"); assert.equal((await banner(a)).banner, false, "scaduto ieri: si spegne da solo");
  /* senza raccolta aperta il banner non esiste, anche con la data futura */
  await cfg("false", "'{}'", "current_date + 7"); const chiusa = await banner(a);
  assert.equal(chiusa.banner, false, "raccolta chiusa: niente banner"); assert.equal(chiusa.raccolta, false);
  /* l'anteprima vede il banner (così Simone lo prova), gli altri no */
  await cfg("false", `array['${a.uid}']::uuid[]`, "current_date + 7");
  assert.equal((await banner(a)).banner, true, "account in anteprima: sì"); assert.equal((await banner(b)).banner, false, "gli altri: no");
  /* chi ha già una scheda non lo vede */
  await cfg("true", "'{}'", "current_date + 7");
  assert.ok((await crea(a)).ok, "A crea la scheda"); assert.equal((await banner(a)).banner, false, "chi è già in elenco: niente banner");
  assert.equal((await banner(b)).banner, true, "B senza scheda: sì");
  /* le chiavi di prima ci sono ancora */
  const d = await banner(b); for (const k of ["ok", "aperta", "raccolta", "schede", "banner"]) assert.ok(k in d, "chiave " + k);
  /* l'anonimo non chiama pro_stato */
  const anon = await rpc(env, env.ANON_KEY, "pro_stato", {}); assert.equal(anon.ok, false, "l'anonimo non ha niente");
  await sql(`update public.pro_config set raccolta_aperta = false, anteprima = '{}', banner_fino = null;`);
  await pulisci();
});
