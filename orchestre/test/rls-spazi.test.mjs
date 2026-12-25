/* Spazi dedicati (lotto N8-1): scaletta e organico del progetto sul server, provati sul Postgres locale (stack Supabase vero).
   Si prova ciò che il banco SQL usa-e-getta (supabase/tests/spazi) non può provare: i ruoli veri (RLS, GRANT), il cancello dei token OAuth, le tre porte (app, chiave `spk_`, token).
   Utenti @example.invalid, dati INVENTATI (repo pubblico). L'interruttore `spazi` si accende all'inizio e si rimette spento alla fine. */
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { env, run, rest, rpc, psql, account, stamp } from "./_bgl.mjs";

const s = stamp();
async function sql(q) { const r = await psql(q); assert.equal(r.code, 0, r.err || q); const t = r.out.trim(); return t ? JSON.parse(t) : null; }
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
  await psql(`insert into public.mcp_abilitati (user_id) values ('${a.uid}') on conflict do nothing;`);
  const r = await rpc(env, a.tok, "mcp_chiave_crea", { p_nome: "Prova", ...flags });
  assert.equal(r.d.ok, true, JSON.stringify(r.d));
  return r.d.chiave;
}
const scena = () => ({ _v: 5, stage: { w: 1000, d: 800 }, items: [{ id: "i1", type: "vlnpost", x: 100, y: 200, persona: "Persona Prova" }], inputs: [], outputs: [], titolo: "Concerto di prova", luogo: "Teatro di prova",
  scaletta: [{ tipo: "brano", titolo: "Primo brano", durata: "3:30" }, { tipo: "brano", titolo: "Secondo brano" }, { tipo: "bis", titolo: "Bis di prova" }] });
async function progetto(uid) {
  const id = randomUUID();
  const doc = { _doc: 1, _v: 5, active: "V1", variants: [{ id: "V1", name: "Scena 1", state: scena() }] };
  const r = await psql(`insert into public.stageplot_projects (id, user_id, title, data, schema_version) values ('${id}', '${uid}', 'Progetto di prova', $j$${JSON.stringify(doc)}$j$::jsonb, 5);`);
  assert.equal(r.code, 0, r.err);
  return id;
}
const via = {
  app: (a) => (fn, args) => rpc(env, a.tok, "spazio_" + fn, args),
  chiave: (k) => (fn, args) => rpc(env, env.ANON_KEY, "mcp_spazio_" + fn, { p_chiave: k, ...args }),
  token: (t) => (fn, args) => rpc(env, t, "mcp_utente_spazio_" + fn, args),
};
async function conTutto(nome, { scrittura = true } = {}) {
  const a = await account(nome, s);
  const k = await chiave(a, { p_scrittura: scrittura });
  const client = "client-" + nome;
  await psql(`insert into public.mcp_permessi (user_id, client_id, scrittura, aggiunte) values ('${a.uid}', '${client}', ${scrittura}, true) on conflict do nothing;`);
  const t = await tokenViva(a.uid, client);
  return { a, k, t, app: via.app(a), key: via.chiave(k), tok: via.token(t) };
}

run("interruttore: spento le porte rispondono spazi_spenti (tre vie); acceso funzionano", async () => {
  const A = await conTutto("spento");
  const id = await progetto(A.a.uid);
  await psql(`insert into public.mcp_impostazioni (chiave, valore) values ('spazi', 0) on conflict (chiave) do update set valore = 0;`);
  for (const v of [A.app, A.key, A.tok]) {
    assert.equal((await v("leggi", { p_id: id, p_spazio: "scaletta" })).d.errore, "spazi_spenti");
    assert.equal((await v("modifica", { p_id: id, p_spazio: "scaletta", p_operazioni: [], p_versione: 1 })).d.errore, "spazi_spenti");
  }
  await psql(`update public.mcp_impostazioni set valore = 1 where chiave = 'spazi';`);
  for (const v of [A.app, A.key, A.tok]) assert.equal((await v("leggi", { p_id: id, p_spazio: "scaletta" })).d.ok, true);
});

run("proprietario sì, altri no: lettura e scrittura da app, chiave e token; B non trova niente anche conoscendo l'id; Cestino = non trovato", async () => {
  const A = await conTutto("iso-a"), B = await conTutto("iso-b");
  const id = await progetto(A.a.uid);
  // riempimento dal documento (scena attiva), poi una scrittura per ciascuna via, la versione sale sempre di uno
  let r = await A.app("leggi", { p_id: id, p_spazio: "scaletta" });
  assert.equal(r.d.ok, true, JSON.stringify(r.d));
  assert.equal(r.d.momenti, 3); assert.equal(r.d.brani, 3);
  assert.equal(await sql(`select to_json(count(*)) from public.stageplot_spazi where project_id = '${id}';`), 0, "C8: la lettura non crea lo spazio");
  let ver = r.d.versione;
  for (const v of [A.app, A.key, A.tok]) {
    r = await v("modifica", { p_id: id, p_spazio: "scaletta", p_operazioni: [{ op: "aggiungi", voce: { titolo: "Aggiunto" } }], p_versione: ver });
    assert.equal(r.d.ok, true, JSON.stringify(r.d));
    assert.equal(r.d.versione, ver + 1);
    ver = r.d.versione;
  }
  const sez = await sql(`select to_json(testo) from public.stageplot_scheda_sezioni where project_id = '${id}' and sezione = 'scaletta';`);
  assert.match(sez, /^\| N° \| Titolo \| Chi canta \| Note \|/, "specchio con le colonne della scheda");
  assert.equal((sez.match(/Aggiunto/g) || []).length, 3, "tre scritture, tre righe nello specchio");
  // conflitto: versione vecchia
  r = await A.key("modifica", { p_id: id, p_spazio: "scaletta", p_operazioni: [{ op: "togli", id: "s1" }], p_versione: 1 });
  assert.equal(r.d.errore, "versione_cambiata");
  // la sezione-specchio non si scrive più dalla scheda
  r = await rpc(env, A.a.tok, "scheda_aggiorna", { p_id: id, p_sezione: "scaletta", p_testo: "| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n| 1 | x | | |", p_versione: 1 });
  assert.equal(r.d.errore, "spazio_dedicato");
  // B: niente, in nessuna delle tre vie
  for (const v of [B.app, B.key, B.tok]) {
    assert.equal((await v("leggi", { p_id: id, p_spazio: "scaletta" })).d.errore, "non_trovato");
    assert.equal((await v("modifica", { p_id: id, p_spazio: "scaletta", p_operazioni: [{ op: "togli", id: "s1" }], p_versione: ver })).d.errore, "non_trovato");
  }
  assert.equal((await rest(env, B.a.tok, `stageplot_spazi?project_id=eq.${id}`)).d.length, 0, "B non vede la riga");
  assert.equal((await rest(env, A.a.tok, `stageplot_spazi?project_id=eq.${id}`)).d.length, 1, "A la vede (lettura diretta del proprietario)");
  await psql(`update public.stageplot_projects set deleted_at = now() where id = '${id}';`);
  for (const v of [A.app, A.key, A.tok]) assert.equal((await v("leggi", { p_id: id, p_spazio: "scaletta" })).d.errore, "non_trovato", "nel Cestino");
});

run("nessuna scrittura diretta dall'API, nemmeno per il proprietario; token OAuth: tabella chiusa (403) e vuota anche saltando il cancello", async () => {
  const A = await conTutto("diretto");
  const id = await progetto(A.a.uid);
  await A.app("leggi", { p_id: id, p_spazio: "organico" });
  assert.ok(!(await rest(env, A.a.tok, "stageplot_spazi", { method: "POST", body: { project_id: id, spazio: "scaletta", user_id: A.a.uid, dati: { voci: [] } } })).ok, "insert diretto");
  assert.ok(!(await rest(env, A.a.tok, `stageplot_spazi?project_id=eq.${id}`, { method: "PATCH", body: { dati: { persone: [] } } })).ok
    || (await sql(`select to_json(count(*)) from public.stageplot_spazi where project_id = '${id}' and dati = '{"persone":[]}'::jsonb;`)) === 0, "update diretto");
  assert.ok(!(await rest(env, A.a.tok, `stageplot_spazi?project_id=eq.${id}`, { method: "DELETE" })).ok || (await sql(`select to_json(count(*)) from public.stageplot_spazi where project_id = '${id}';`)) >= 1, "delete diretto");
  assert.equal((await rest(env, A.t, "stageplot_spazi?select=*")).status, 403, "token: lettura");
  assert.equal((await rest(env, A.t, "stageplot_spazi", { method: "POST", body: { project_id: id, spazio: "scaletta", user_id: A.a.uid, dati: {} } })).status, 403, "token: scrittura");
  const r = await psql(`begin; set local role authenticated; select set_config('request.jwt.claims', '{"sub":"${A.a.uid}","role":"authenticated","client_id":"x"}', true); select count(*) from public.stageplot_spazi; rollback;`);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /(^|\n)0(\n|$)/, "vuota per un token, anche senza cancello");
});

run("le funzioni dell'app con un token OAuth rispondono 403 (cancello E corpo); le due del token sono ammesse; le sp_* non si chiamano dall'API", async () => {
  const A = await conTutto("spazi403");
  const id = await progetto(A.a.uid);
  const argsSql = (a) => Object.entries(a).map(([k, v]) => `${k} => ${typeof v === "object" ? `$j$${JSON.stringify(v)}$j$::jsonb` : typeof v === "number" || typeof v === "boolean" ? v : `'${v}'`}`).join(", ");
  for (const [fn, args] of [["spazio_leggi", { p_id: id, p_spazio: "scaletta" }], ["spazio_modifica", { p_id: id, p_spazio: "scaletta", p_operazioni: [], p_versione: 1 }]]) {
    assert.equal((await rpc(env, A.t, fn, args)).status, 403, fn + " col token (cancello)");
    const d = await psql(`begin; set local role authenticated; select set_config('request.jwt.claims', '{"sub":"${A.a.uid}","role":"authenticated","client_id":"x"}', true); select public.${fn}(${argsSql(args)}); rollback;`);
    assert.notEqual(d.code, 0, fn + ": il corpo respinge il token OAuth");
    assert.match(d.err, /token_oauth_non_ammesso/, fn);
  }
  const amm = await sql(`select to_json(sicurezza.oauth_ammessi());`);
  for (const n of ["leggi", "modifica"]) assert.ok(amm.includes("POST /rpc/mcp_utente_spazio_" + n), n + " è ammessa");
  assert.ok(amm.includes("POST /rpc/mcp_utente_scheda_leggi") && amm.includes("POST /rpc/mcp_utente_leggi"), "le voci di prima restano");
  // le funzioni interne non sono chiamabili da nessun ruolo dell'API
  for (const [fn, args] of [["sp_leggi_per", { p_uid: A.a.uid, p_id: id, p_spazio: "scaletta" }], ["sp_modifica_per", { p_uid: A.a.uid, p_id: id, p_spazio: "scaletta", p_operazioni: [], p_versione: 1, p_fonte: "app", p_client: null, p_puo: true }]]) {
    assert.ok(![200, 204].includes((await rpc(env, A.a.tok, fn, args)).status), fn + " non è per l'API (utente)");
    assert.ok(![200, 204].includes((await rpc(env, env.ANON_KEY, fn, args)).status), fn + " non è per l'API (anon)");
  }
  // sessione normale: le due dell'app funzionano
  assert.equal((await rpc(env, A.a.tok, "spazio_leggi", { p_id: id, p_spazio: "scaletta" })).d.ok, true);
});

run("permessi di scrittura: una chiave e un'app senza scrittura non scrivono (scrittura_non_permessa) ma leggono; l'app dell'utente (sessione normale) scrive sempre", async () => {
  const A = await conTutto("perm", { scrittura: false });
  const id = await progetto(A.a.uid);
  for (const v of [A.key, A.tok]) {
    const r = await v("leggi", { p_id: id, p_spazio: "organico" });
    assert.equal(r.d.ok, true);
    const w = await v("modifica", { p_id: id, p_spazio: "organico", p_operazioni: [{ op: "aggiungi", persona: { nome: "Persona Finta" } }], p_versione: r.d.versione });
    assert.equal(w.d.errore, "scrittura_non_permessa");
  }
  const r = await A.app("leggi", { p_id: id, p_spazio: "organico" });
  const w = await A.app("modifica", { p_id: id, p_spazio: "organico", p_operazioni: [{ op: "aggiungi", persona: { nome: "Persona Finta", ruolo: "Violino I" } }], p_versione: r.d.versione });
  assert.equal(w.d.ok, true, JSON.stringify(w.d));
  const l = await A.key("leggi", { p_id: id, p_spazio: "organico" });
  assert.equal(l.d.conti.persone, 2, "la persona del documento (it.persona) + quella aggiunta");
});

run("(fine) l'interruttore si rimette spento", async () => {
  await psql(`update public.mcp_impostazioni set valore = 0 where chiave = 'spazi';`);
  assert.equal(await sql(`select to_json(valore) from public.mcp_impostazioni where chiave = 'spazi';`), 0);
});

run("telefoni: la chiave e il token ricevono i testi senza telefoni né email; l'app li riceve interi; il conflitto di versione non li restituisce alla chiave", async () => {
  await psql(`update public.mcp_impostazioni set valore = 1 where chiave = 'spazi';`);
  try {
  const A = await conTutto("tel");
  const id = await progetto(A.a.uid);
  let r = await A.app("leggi", { p_id: id, p_spazio: "scaletta" });
  const w = await A.app("modifica", { p_id: id, p_spazio: "scaletta", p_operazioni: [{ op: "aggiungi", voce: { titolo: "Brano", canta: "Anna, tel +39 345 1234567", note: "anna.prova@example.invalid" } }], p_versione: r.d.versione });
  assert.equal(w.d.ok, true, JSON.stringify(w.d));
  assert.match(JSON.stringify(w.d), /1234567/, "l'app: interi");
  for (const v of [A.key, A.tok]) {
    const l = await v("leggi", { p_id: id, p_spazio: "scaletta" });
    assert.equal(l.d.ok, true);
    assert.doesNotMatch(JSON.stringify(l.d), /1234567|example\.invalid/, "senza telefoni né email");
    assert.equal(l.d.telefoni_oscurati, true);
    const c = await v("modifica", { p_id: id, p_spazio: "scaletta", p_operazioni: [{ op: "togli", id: "s1" }], p_versione: w.d.versione - 1 });
    assert.equal(c.d.errore, "versione_cambiata");
    assert.doesNotMatch(JSON.stringify(c.d), /1234567|example\.invalid/, "il conflitto non rimanda i contatti");
  }
  } finally { await psql(`update public.mcp_impostazioni set valore = 0 where chiave = 'spazi';`); }
});
