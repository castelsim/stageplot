/* MCP Q7 (migrazione 0143): `cestina_progetto`. Provato sul Postgres locale con la porta vera (PostgREST).
   Il connettore sposta nel Cestino SOLO un progetto che ha creato lui (colonna `creato_da_mcp`, messa da `mcp_crea_per` e protetta da un trigger),
   nelle ultime 24 ore, mai toccato dall'editor (`updated_at = created_at`), mai eliminando per sempre. Utenti @example.invalid, dati finti. */
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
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
async function chiave(a) { const r = await rpc(env, a.tok, "mcp_chiave_crea", { p_nome: "Prova" }); assert.equal(r.d.ok, true, JSON.stringify(r.d)); return r.d; }
const doc = { _doc: 1, _v: 5, active: "V1", variants: [{ id: "V1", name: "Scena 1", state: { _v: 5, stage: { w: 1000, d: 800 }, items: [], inputs: [], outputs: [] } }] };
const crea = async (k, titolo = "Bozza di prova") => { const r = await rpc(env, env.ANON_KEY, "mcp_crea_progetto", { p_chiave: k, p_titolo: titolo, p_data: doc }); assert.equal(r.d.ok, true, JSON.stringify(r.d)); return r.d.id; };
const cestina = (k, id) => rpc(env, env.ANON_KEY, "mcp_cestina_progetto", { p_chiave: k, p_id: id });
const riga = async (id) => JSON.parse((await psql(`select row_to_json(x) from (select deleted_at is not null as nel_cestino, creato_da_mcp, updated_at = created_at as intatto from public.stageplot_projects where id = '${id}') x;`)).out.trim());
async function nuovo(nome) { const a = await account(nome, s); await abilita(a.uid); const c = await chiave(a); return { ...a, k: c.chiave, kid: c.id }; }

run("0143: il progetto creato dal connettore, appena fatto, va nel Cestino (non cancellato); chiamarlo di nuovo è sicuro; l'editor lo ripristina", async () => {
  const a = await nuovo("ce-a");
  const id = await crea(a.k);
  assert.deepEqual(await riga(id), { nel_cestino: false, creato_da_mcp: true, intatto: true });
  const r = await cestina(a.k, id);
  assert.equal(r.d.ok, true, JSON.stringify(r.d)); assert.equal(r.d.gia_nel_cestino, false);
  assert.equal((await riga(id)).nel_cestino, true, "deleted_at scritto, la riga esiste ancora");
  const di = await rest(env, a.tok, "stageplot_projects?id=eq." + id + "&select=id,deleted_at"); assert.ok(di.d[0].deleted_at, "l'editor lo vede nel Cestino");
  const ancora = await cestina(a.k, id); assert.equal(ancora.d.ok, true); assert.equal(ancora.d.gia_nel_cestino, true, "idempotente");
  // ripristino dall'editor (come il bottone «Ripristina»): torna vivo
  const rip = await rest(env, a.tok, "stageplot_projects?id=eq." + id, { method: "PATCH", body: { deleted_at: null }, prefer: "return=minimal" });
  assert.ok(rip.ok, JSON.stringify(rip.d)); assert.equal((await riga(id)).nel_cestino, false);
});

run("0143: B non cestina il progetto di A (stessa risposta di un id che non esiste); la chiave revocata è rifiutata", async () => {
  const a = await nuovo("ce-a2"), b = await nuovo("ce-b2");
  const id = await crea(a.k);
  assert.equal((await cestina(b.k, id)).d.errore, "non_trovato");
  assert.equal((await cestina(b.k, randomUUID())).d.errore, "non_trovato", "nessun oracolo");
  assert.equal((await riga(id)).nel_cestino, false);
  assert.equal((await rpc(env, a.tok, "mcp_chiave_revoca", { p_id: a.kid })).d.ok, true);
  assert.equal((await cestina(a.k, id)).d.errore, "chiave_non_valida");
  assert.equal((await riga(id)).nel_cestino, false);
});

run("0143: progetto creato nell'editor = rifiutato; l'origine non si falsifica né in inserimento né in modifica, con la sessione normale", async () => {
  const a = await nuovo("ce-e");
  const ins = await rest(env, a.tok, "stageplot_projects", { method: "POST", body: { user_id: a.uid, title: "Fatto a mano", data: doc, creato_da_mcp: true } });
  assert.ok(ins.ok, JSON.stringify(ins.d)); const id = ins.d[0].id;
  assert.equal(ins.d[0].creato_da_mcp, false, "il trigger forza false");
  assert.equal((await cestina(a.k, id)).d.errore, "creato_nell_editor");
  const mod = await rest(env, a.tok, "stageplot_projects?id=eq." + id, { method: "PATCH", body: { creato_da_mcp: true }, prefer: "return=representation" });
  assert.ok(mod.ok); assert.equal(mod.d[0].creato_da_mcp, false, "nemmeno in modifica");
  assert.equal((await cestina(a.k, id)).d.errore, "creato_nell_editor");
  // il progetto del connettore non perde il segno se l'editor lo riscrive
  const m = await crea(a.k); await rest(env, a.tok, "stageplot_projects?id=eq." + m, { method: "PATCH", body: { creato_da_mcp: false, title: "Rinominato" }, prefer: "return=minimal" });
  assert.equal((await riga(m)).creato_da_mcp, true, "il segno resta");
  assert.equal((await cestina(a.k, m)).d.errore, "modificato_nell_editor", "ma l'editor l'ha toccato");
  // un progetto di un account NON fatto dal connettore e già nel Cestino è, per lo strumento, inesistente
  await rest(env, a.tok, "stageplot_projects?id=eq." + id, { method: "PATCH", body: { deleted_at: new Date().toISOString() }, prefer: "return=minimal" });
  assert.equal((await cestina(a.k, id)).d.errore, "non_trovato");
});

run("0143: modificato nell'editor (anche un solo salvataggio, blocco o link di condivisione) = rifiutato e NON cestinato", async () => {
  const a = await nuovo("ce-m");
  for (const cambio of [{ data: { ...doc, active: "V1", ritocco: 1 } }, { title: "Altro titolo" }, { is_locked: true }, { share_token: "tok-" + randomUUID() }]) {
    const id = await crea(a.k);
    const p = await rest(env, a.tok, "stageplot_projects?id=eq." + id, { method: "PATCH", body: cambio, prefer: "return=minimal" });
    assert.ok(p.ok, JSON.stringify(p.d));
    assert.equal((await cestina(a.k, id)).d.errore, "modificato_nell_editor", JSON.stringify(Object.keys(cambio)));
    assert.equal((await riga(id)).nel_cestino, false);
  }
});

run("0143: più vecchio di 24 ore = rifiutato (anche se intatto); a 23 ore va", async () => {
  const a = await nuovo("ce-t");
  const vecchio = await crea(a.k), quasi = await crea(a.k);
  // la sola scrittura che si può fare come amministratore: indietro created_at E updated_at insieme (il trigger tocca updated_at, quindi lo si rimette dopo)
  const vai = (id, ore) => psql(`alter table public.stageplot_projects disable trigger stageplot_projects_touch; update public.stageplot_projects set created_at = now() - interval '${ore} hours', updated_at = now() - interval '${ore} hours' where id = '${id}'; alter table public.stageplot_projects enable trigger stageplot_projects_touch;`);
  assert.equal((await vai(vecchio, 25)).code, 0); assert.equal((await vai(quasi, 23)).code, 0);
  assert.equal((await cestina(a.k, vecchio)).d.errore, "oltre_24_ore");
  assert.equal((await riga(vecchio)).nel_cestino, false);
  assert.equal((await cestina(a.k, quasi)).d.ok, true);
});

run("0143: il token OAuth usa la sua RPC (stesse regole); la sessione normale e la chiave non usano quella del token; la RPC interna non è esposta", async () => {
  const a = await nuovo("ce-o");
  const tok = await tokenViva(a.uid);
  const id = await crea(a.k);
  assert.equal((await rpc(env, a.tok, "mcp_utente_cestina_progetto", { p_id: id })).d.errore, "solo_oauth", "sessione normale");
  assert.equal((await riga(id)).nel_cestino, false);
  const r = await rpc(env, tok, "mcp_utente_cestina_progetto", { p_id: id });
  assert.equal(r.d.ok, true, JSON.stringify(r.d));
  const x = await rpc(env, a.tok, "mcp_cestina_per", { p_uid: a.uid, p_id: id });
  assert.ok(!x.ok && [401, 403, 404].includes(x.status), "mcp_cestina_per non è esposta: " + x.status);
  const b = await nuovo("ce-o2"); const tb = await tokenViva(b.uid);
  assert.equal((await rpc(env, tb, "mcp_utente_cestina_progetto", { p_id: await crea(a.k) })).d.errore, "non_trovato", "il token di B non tocca i progetti di A");
});

run("0143: le quote al minuto contano come per gli altri strumenti che scrivono (anche le richieste che falliscono)", async () => {
  const a = await nuovo("ce-q");
  const id = await crea(a.k);
  let ultimo;
  for (let i = 0; i < 70; i++) { ultimo = await cestina(a.k, randomUUID()); if (ultimo.d.errore === "troppe_richieste") break; }
  assert.equal(ultimo.d.errore, "troppe_richieste", "oltre 60 al minuto");
  assert.equal((await riga(id)).nel_cestino, false);
});
