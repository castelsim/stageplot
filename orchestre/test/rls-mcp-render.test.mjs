/* MCP L2b (migrazione 0113): `mcp_dati_render` (chiave) e `mcp_utente_dati_render` (token OAuth) danno i dati di UNA scena al Worker che disegna.
   Provato sul Postgres locale: B non disegna il progetto di A (né con la chiave né con il token), il Cestino è «non trovato», il 21° disegno in un'ora e
   il 101° in un giorno sono `troppe_richieste`, il risultato non contiene mai share_token, user_id o altre colonne, la tabella dei conti non si apre
   dall'API, la RPC col token non si apre alla sessione normale e quella con la chiave non regge una chiave sbagliata. Utenti @example.invalid, dati finti. */
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { env, run, rest, rpc, psql, account, stamp } from "./_bgl.mjs";

const s = stamp();
async function sql(q) { const r = await psql(q); assert.equal(r.code, 0, r.err || q); const t = r.out.trim(); return t ? JSON.parse(t) : null; }
const abilita = (uid) => psql(`insert into public.mcp_abilitati (user_id) values ('${uid}') on conflict do nothing;`);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
function oauth(uid, sid) {
  const h = b64({ alg: "HS256", typ: "JWT" }), p = b64({ role: "authenticated", aud: "authenticated", sub: uid, exp: Math.floor(Date.now() / 1000) + 900, client_id: "client-finto", session_id: sid });
  return `${h}.${p}.${createHmac("sha256", env.JWT_SECRET).update(h + "." + p).digest("base64url")}`;
}
async function tokenViva(uid) {
  const sid = randomUUID();
  const r = await psql(`insert into auth.sessions (id, user_id, created_at, updated_at) values ('${sid}', '${uid}', now(), now());`);
  assert.equal(r.code, 0, r.err);
  return oauth(uid, sid);
}
async function chiave(a) { const r = await rpc(env, a.tok, "mcp_chiave_crea", { p_nome: "Prova" }); assert.equal(r.d.ok, true, JSON.stringify(r.d)); return r.d.chiave; }
const scena = (w) => ({ _v: 5, stage: { w, d: 800, blocks: [{ x: 0, y: 0, w, d: 800 }] }, items: [{ id: "i1", type: "vlnpost", x: 100, y: 200 }], inputs: [], outputs: [], titolo: "Titolo " + w, luogo: "Luogo " + w });
const doc = () => ({ _doc: 1, _v: 5, active: "V2", variants: [{ id: "V1", name: "Scena 1", state: scena(1000) }, { id: "V2", name: "Scena 2", state: scena(1200) }] });
async function progetto(uid, titolo = "Prova render") {
  const id = randomUUID();
  const r = await psql(`insert into public.stageplot_projects (id, user_id, title, data, schema_version) values ('${id}', '${uid}', '${titolo}', '${JSON.stringify(doc())}'::jsonb, 5);`);
  assert.equal(r.code, 0, r.err);
  return id;
}
const render = (chiaveSpk, id, sc = null) => rpc(env, env.ANON_KEY, "mcp_dati_render", { p_chiave: chiaveSpk, p_id: id, p_scena: sc });
const renderToken = (tok, id, sc = null) => rpc(env, tok, "mcp_utente_dati_render", { p_id: id, p_scena: sc });

run("0113: il proprietario riceve la scena attiva (o quella scelta), i campi del documento e nient'altro; mai share_token né user_id", async () => {
  const a = await account("rnd-a", s); await abilita(a.uid); const k = await chiave(a);
  const id = await progetto(a.uid);
  await psql(`update public.stageplot_projects set share_token = 'segreto-di-prova-share' where id = '${id}';`);
  const r = await render(k, id);
  assert.equal(r.d.ok, true, JSON.stringify(r.d));
  assert.deepEqual([r.d.scena_id, r.d.scena_indice, r.d.scena.stage.w, r.d.titolo], ["V2", 1, 1200, "Prova render"], "di serie la scena ATTIVA");
  assert.equal(r.d.documento_campi.titolo, "Titolo 1200");
  assert.equal(r.d.documento_campi.luogo, "Luogo 1200");
  assert.deepEqual(Object.keys(r.d).sort(), ["documento_campi", "ok", "scena", "scena_id", "scena_indice", "titolo", "venue_image"]);
  assert.doesNotMatch(JSON.stringify(r.d), /segreto-di-prova-share|share_token|user_id/);
  assert.equal((await render(k, id, "0")).d.scena.stage.w, 1000, "per indice");
  assert.equal((await render(k, id, "V1")).d.scena.stage.w, 1000, "per id");
  assert.equal((await render(k, id, "7")).d.errore, "scena_non_trovata");
  assert.equal((await render(k, id, "V9")).d.errore, "scena_non_trovata");
  assert.equal((await render(k, id, "../x")).d.errore, "scena_non_valida");
});

run("0113: con il token OAuth: stessa risposta; la sessione normale (senza client_id) e l'anonimo non passano; la chiave sbagliata → chiave_non_valida", async () => {
  const a = await account("rnd-t", s); await abilita(a.uid);
  const id = await progetto(a.uid);
  const tok = await tokenViva(a.uid);
  const r = await renderToken(tok, id);
  assert.equal(r.d.ok, true, JSON.stringify(r.d));
  assert.equal(r.d.scena_id, "V2");
  assert.equal((await renderToken(a.tok, id)).d.errore, "solo_oauth", "una sessione del browser non usa la via del connettore");
  const an = await rpc(env, env.ANON_KEY, "mcp_utente_dati_render", { p_id: id, p_scena: null });
  assert.ok([401, 403, 404].includes(an.status), "anonimo → " + an.status);
  assert.equal((await render("spk_" + "0".repeat(64), id)).d.errore, "chiave_non_valida");
});

run("0113: B non disegna il progetto di A, né con la chiave né con il token, anche conoscendo l'id; Cestino = non trovato", async () => {
  const a = await account("rnd-pa", s), b = await account("rnd-pb", s); await abilita(a.uid); await abilita(b.uid);
  const kb = await chiave(b), tb = await tokenViva(b.uid);
  const idA = await progetto(a.uid);
  assert.equal((await render(kb, idA)).d.errore, "non_trovato");
  assert.equal((await renderToken(tb, idA)).d.errore, "non_trovato");
  await psql(`update public.stageplot_projects set deleted_at = now() where id = '${idA}';`);
  const ka = await chiave(a), ta = await tokenViva(a.uid);
  assert.equal((await render(ka, idA)).d.errore, "non_trovato", "nel Cestino (chiave)");
  assert.equal((await renderToken(ta, idA)).d.errore, "non_trovato", "nel Cestino (token)");
  assert.equal(await sql(`select count(*) from public.mcp_render_uso where user_id = '${b.uid}';`), 0, "chi non trova il progetto non consuma disegni");
});

run("0113: 20 disegni all'ora, 100 al giorno per account (chiave e token sommati): il 21° e il 101° sono troppe_richieste", async () => {
  const a = await account("rnd-lim", s); await abilita(a.uid); const k = await chiave(a), tok = await tokenViva(a.uid);
  const id = await progetto(a.uid);
  await psql(`insert into public.mcp_render_uso (user_id, quando) select '${a.uid}', now() - (g || ' minutes')::interval from generate_series(1, 19) g;`);
  const venti = await render(k, id);
  assert.equal(venti.d.ok, true, "il 20° passa: " + JSON.stringify(venti.d));
  assert.equal((await renderToken(tok, id)).d.errore, "troppe_richieste", "il 21° (con l'altra via) no");
  assert.equal(await sql(`select count(*) from public.mcp_render_uso where user_id = '${a.uid}';`), 20, "il rifiutato non si conta");
  // giornaliero: 99 nelle ore precedenti + 0 nell'ultima ora → il 100° passa, il 101° no
  await psql(`delete from public.mcp_render_uso where user_id = '${a.uid}'; delete from public.mcp_uso_utente where user_id = '${a.uid}'; delete from public.mcp_uso where chiave_id in (select id from public.mcp_chiavi where user_id = '${a.uid}');`);
  await psql(`insert into public.mcp_render_uso (user_id, quando) select '${a.uid}', now() - ((100 + g * 10) || ' minutes')::interval from generate_series(1, 99) g;`);
  assert.equal((await render(k, id)).d.ok, true, "il 100°");
  assert.equal((await renderToken(tok, id)).d.errore, "troppe_richieste", "il 101°");
});

run("0113: il peso del disegno è 10 al minuto (6 disegni e il minuto è pieno) e solo i disegni riusciti lo pagano", async () => {
  const a = await account("rnd-peso", s); await abilita(a.uid); const k = await chiave(a);
  const id = await progetto(a.uid);
  await render(k, "00000000-0000-4000-8000-000000000000");   // non trovato: peso 1
  const n1 = await sql(`select coalesce(sum(n), 0) from public.mcp_uso where chiave_id in (select id from public.mcp_chiavi where user_id = '${a.uid}');`);
  assert.ok(n1 <= 3, "un disegno non riuscito pesa 1: " + n1);
  const esiti = [];
  for (let i = 0; i < 14 && !esiti.some((e) => e.errore === "troppe_richieste"); i++) esiti.push((await render(k, id)).d);   // 14 > 2 minuti di margine sul cambio di minuto
  assert.ok(esiti.some((e) => e.errore === "troppe_richieste"), "con peso 10 il tetto di 60 al minuto scatta dopo ~6 disegni: " + JSON.stringify(esiti.map((e) => e.ok || e.errore)));
});

run("0113: la tabella dei conti non si legge né si scrive dall'API, nemmeno col token OAuth; le RPC interne non sono chiamabili", async () => {
  const a = await account("rnd-tab", s); await abilita(a.uid);
  const tok = await tokenViva(a.uid);
  for (const t of [a.tok, tok, env.ANON_KEY]) {
    const l = await rest(env, t, "mcp_render_uso?select=*");
    assert.ok(!l.ok, "lettura → " + l.status);
    const w = await rest(env, t, "mcp_render_uso", { method: "POST", body: { user_id: a.uid } });
    assert.ok(!w.ok, "scrittura → " + w.status);
  }
  const interna = await rpc(env, a.tok, "mcp_dati_render_per", { p_uid: a.uid, p_id: randomUUID(), p_scena: null });
  assert.ok(!interna.ok && [401, 403, 404].includes(interna.status), "mcp_dati_render_per non è esposta: " + interna.status);
});
