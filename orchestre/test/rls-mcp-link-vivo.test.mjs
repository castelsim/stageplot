/* MCP L2e (migrazione 0115): il «link vivo». Provato sul Postgres locale con la porta vera (PostgREST): la chiave crea/legge/revoca/rigenera,
   B non tocca il progetto di A, le tabelle non si aprono dall'API (nemmeno col token OAuth), le RPC del Worker rispondono `non_disponibile` senza il
   segreto e non portano mai contatti. La logica fine (tetti, presa atomica, quote, rotazione del segreto, privacy dei campi) sta nel banco SQL del
   lotto (`_lavoro/l2e/tests.sql`, con mutazioni). Utenti @example.invalid, dati finti. */
import assert from "node:assert/strict";
import { createHmac, createHash, randomBytes, randomUUID } from "node:crypto";
import { env, run, rest, rpc, psql, account, stamp } from "./_bgl.mjs";

const s = stamp();
const abilita = (uid) => psql(`insert into public.mcp_abilitati (user_id) values ('${uid}') on conflict do nothing;`);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
async function tokenViva(uid) {
  const sid = randomUUID();
  assert.equal((await psql(`insert into auth.sessions (id, user_id, created_at, updated_at) values ('${sid}', '${uid}', now(), now());`)).code, 0);
  const h = b64({ alg: "HS256", typ: "JWT" }), p = b64({ role: "authenticated", aud: "authenticated", sub: uid, exp: Math.floor(Date.now() / 1000) + 900, client_id: "client-finto", session_id: sid });
  return `${h}.${p}.${createHmac("sha256", env.JWT_SECRET).update(h + "." + p).digest("base64url")}`;
}
async function chiave(a, flags = { p_condivisione: true }) { const r = await rpc(env, a.tok, "mcp_chiave_crea", { p_nome: "Prova", ...flags }); assert.equal(r.d.ok, true, JSON.stringify(r.d)); return r.d.chiave; }
async function progetto(uid) {
  const id = randomUUID();
  const data = { _doc: 1, active: "V2", variants: [
    { id: "V1", name: "Uno", state: { items: [], titolo: "T1" } },
    { id: "V2", name: "Due", state: { items: [{ type: "vlnpost", persona: "Nome Segreto" }], titolo: "T2", contacts: "tel segreto", orari: "orario segreto" } }] };
  const r = await psql(`insert into public.stageplot_projects (id, user_id, title, data, schema_version, share_token) values ('${id}', '${uid}', 'Prova link', $d$${JSON.stringify(data)}$d$::jsonb, 5, 'share-segreto-${id}');`);
  assert.equal(r.code, 0, r.err);
  return id;
}
const link = (k, id, azione, scena = null) => rpc(env, env.ANON_KEY, "mcp_link_vivo", { p_chiave: k, p_id: id, p_azione: azione, p_scena: scena });
const seg = randomBytes(32).toString("hex");

run("0115: la chiave crea (idempotente), legge, rigenera e revoca; B non tocca il progetto di A", async () => {
  const a = await account("lv-a", s); await abilita(a.uid); const k = await chiave(a);
  const b = await account("lv-b", s); await abilita(b.uid); const kb = await chiave(b);
  const id = await progetto(a.uid);
  const c1 = await link(k, id, "crea");
  assert.equal(c1.d.ok, true, JSON.stringify(c1.d));
  assert.match(c1.d.codice, /^[0-9A-Za-z]{12}$/);
  assert.equal((await link(k, id, "crea")).d.codice, c1.d.codice, "idempotente");
  assert.equal((await link(k, id, "leggi")).d.link.length, 1);
  const r = await link(k, id, "rigenera");
  assert.notEqual(r.d.codice, c1.d.codice, "rigenera dà un codice nuovo");
  for (const az of ["crea", "leggi", "revoca", "rigenera"]) assert.equal((await link(kb, id, az)).d.errore, "non_trovato", "B: " + az);
  assert.equal((await link(k, id, "revoca")).d.revocati, 1);
  assert.equal((await link(k, id, "leggi")).d.link.length, 0);
});

run("0115: tabelle chiuse (anon, sessione, token OAuth); le RPC interne non sono esposte; il token OAuth usa la sua RPC, la sessione normale no", async () => {
  const a = await account("lv-t", s); await abilita(a.uid);
  const tok = await tokenViva(a.uid);
  await psql(`insert into public.mcp_permessi (user_id, client_id, condivisione) values ('${a.uid}', 'client-finto', true) on conflict (user_id, client_id) do update set condivisione = true;`);
  for (const t of [a.tok, tok, env.ANON_KEY]) for (const tab of ["mcp_link_vivi", "mcp_segreti"]) {
    assert.ok(!(await rest(env, t, tab + "?select=*")).ok, tab + " non si legge");
    assert.ok(!(await rest(env, t, tab, { method: "POST", body: { nome: "vivo" } })).ok, tab + " non si scrive");
  }
  for (const [nome, corpo] of [["mcp_link_vivo_per", { p_uid: a.uid, p_id: randomUUID(), p_azione: "leggi", p_scena: null }], ["mcp_link_vivo_risolvi", { p_codice: "aB3dE5gH7jK9" }],
    ["mcp_imposta_segreto", { p_imp1: "a".repeat(64), p_imp2: null }], ["mcp_render_conta_vivo", { p_uid: a.uid }], ["mcp_vivo_segreto_ok", { p_segreto: seg }]]) {
    const x = await rpc(env, a.tok, nome, corpo);
    assert.ok(!x.ok && [401, 403, 404].includes(x.status), nome + " non è esposta: " + x.status);
  }
  const id = await progetto(a.uid);
  assert.equal((await rpc(env, tok, "mcp_utente_link_vivo", { p_id: id, p_azione: "crea", p_scena: null })).d.ok, true, "token OAuth");
  assert.equal((await rpc(env, a.tok, "mcp_utente_link_vivo", { p_id: id, p_azione: "leggi", p_scena: null })).d.errore, "solo_oauth", "sessione normale");
});

run("0115: il Worker (anon + segreto): senza segreto o con segreto sbagliato = non_disponibile; col segreto, stato e dati senza campi privati; revoca immediata", async () => {
  const a = await account("lv-w", s); await abilita(a.uid); const k = await chiave(a);
  const id = await progetto(a.uid);
  const cod = (await link(k, id, "crea")).d.codice;
  const nd = { ok: false, errore: "non_disponibile" };
  const stato = (c, sg) => rpc(env, env.ANON_KEY, "mcp_link_vivo_stato", { p_codice: c, p_segreto: sg });
  const dati = (c, sg) => rpc(env, env.ANON_KEY, "mcp_link_vivo_dati", { p_codice: c, p_segreto: sg });
  assert.deepEqual((await stato(cod, seg)).d, nd, "segreto non impostato");
  assert.equal((await psql(`select public.mcp_imposta_segreto('${createHash("sha256").update(seg).digest("hex")}');`)).code, 0);
  const st = (await stato(cod, seg)).d;
  assert.equal(st.ok, true, JSON.stringify(st));
  assert.equal(st.scena_id, "V2", "segue la scena attiva");
  assert.deepEqual((await stato(cod, "x".repeat(40))).d, nd);
  assert.deepEqual((await stato("abcdefghijkl", seg)).d, nd, "codice sconosciuto = stesso errore");
  const d = (await dati(cod, seg)).d;
  assert.equal(d.ok, true);
  assert.doesNotMatch(JSON.stringify(d), /tel segreto|orario segreto|Nome Segreto|share-segreto|share_token|user_id/, "nessun campo privato");
  assert.equal((await rpc(env, a.tok, "mcp_link_vivo_stato", { p_codice: cod, p_segreto: seg })).ok, false, "un utente loggato non usa la porta del Worker");
  assert.equal((await link(k, id, "revoca")).d.revocati, 1);
  assert.deepEqual((await stato(cod, seg)).d, nd, "revoca immediata");
  await psql(`delete from public.mcp_segreti;`);
});

run("sic_6 (0145): senza «condivisione» crea e rigenera sono rifiutati (chiave e app), leggi e revoca restano libere; si accende solo dall'app con la sessione normale", async () => {
  const a = await account("lv-c", s); await abilita(a.uid);
  const k = await chiave(a, {});   // di serie: condivisione spenta
  const id = await progetto(a.uid);
  const E = "condivisione_non_permessa";
  assert.equal((await link(k, id, "crea")).d.errore, E);
  assert.equal((await link(k, id, "rigenera")).d.errore, E);
  assert.equal((await link(k, id, "leggi")).d.ok, true, "leggi libera");
  assert.equal((await link(k, id, "revoca")).d.ok, true, "revoca libera");
  const tok = await tokenViva(a.uid);
  for (const az of ["crea", "rigenera"]) assert.equal((await rpc(env, tok, "mcp_utente_link_vivo", { p_id: id, p_azione: az, p_scena: null })).d.errore, E, "app senza riga: " + az);
  for (const az of ["leggi", "revoca"]) assert.equal((await rpc(env, tok, "mcp_utente_link_vivo", { p_id: id, p_azione: az, p_scena: null })).d.ok, true, "app: " + az);
  // il token OAuth non si accende i permessi; la sessione normale sì, solo per l'app e solo quel campo
  assert.equal((await rpc(env, tok, "mcp_permessi_imposta", { p_client: "client-finto", p_condivisione: true })).status, 403);
  const acc = await rpc(env, a.tok, "mcp_permessi_imposta", { p_client: "client-finto", p_condivisione: true });
  assert.deepEqual([acc.d.ok, acc.d.condivisione, acc.d.aggiunte, acc.d.scrittura], [true, true, true, false], JSON.stringify(acc.d));
  assert.equal((await rpc(env, tok, "mcp_utente_link_vivo", { p_id: id, p_azione: "crea", p_scena: null })).d.ok, true, "app con permesso");
  assert.equal((await link(k, id, "crea")).d.errore, E, "la chiave non eredita dall'app");
  const ch = (await rpc(env, a.tok, "mcp_chiavi_mie", {})).d.chiavi.find((x) => x.prefisso === k.slice(0, 8));
  assert.equal(ch.condivisione, false);
  assert.equal((await rpc(env, a.tok, "mcp_chiave_permessi_imposta", { p_id: ch.id, p_condivisione: true })).d.condivisione, true);
  assert.equal((await link(k, id, "crea")).d.ok, true, "chiave con permesso");
  assert.ok((await rpc(env, a.tok, "mcp_permessi_mie", {})).d.app.some((x) => x.client_id === "client-finto" && x.condivisione === true));
  await psql(`delete from public.mcp_segreti;`);
});
