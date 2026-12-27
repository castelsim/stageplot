/* Porta di scrittura del palco (E2a, migrazione 0146), provata sul Postgres locale (stack Supabase vero): ruoli veri (RLS, GRANT), cancello dei token OAuth, le due vie (chiave `spk_`, token).
   Il banco SQL usa-e-getta (supabase/tests/palco_scrittura) prova la logica; qui si prova ciò che solo lo stack ha: chi può chiamare cosa, e che A e B non si vedono.
   Utenti @example.invalid, dati INVENTATI (repo pubblico). Gli interruttori `palco_scrittura` e `palco_storico` si accendono all'inizio e si rimettono com'erano alla fine. */
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { env, run, rest, rpc, psql, account, stamp } from "./_bgl.mjs";

const s = stamp();
async function sql(q) { const r = await psql(q); assert.equal(r.code, 0, r.err || q); const t = r.out.trim(); return t ? JSON.parse(t) : null; }
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
function oauth(uid, sid, client) {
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
  return r.d;
}
const scena = (extra = {}) => ({ _v: 5, stage: { w: 1000, d: 800 }, items: [{ id: "i1", type: "vlnpost", x: 100, y: 200 }, { id: "i2", type: "vlnpost", x: 200, y: 200 }], titolo: "Concerto di prova", luogo: "Teatro di prova", ...extra });
async function progetto(uid, scene) {
  const id = randomUUID();
  const doc = { _doc: 1, _v: 5, active: "V1", variants: scene || [{ id: "V1", name: "Scena 1", state: scena() }] };
  const r = await psql(`insert into public.stageplot_projects (id, user_id, title, data, schema_version) values ('${id}', '${uid}', 'Progetto di prova', $j$${JSON.stringify(doc)}$j$::jsonb, 5);`);
  assert.equal(r.code, 0, r.err);
  return id;
}
const dati = (id) => sql(`select data from public.stageplot_projects where id = '${id}';`);
async function conTutto(nome, { palco = true } = {}) {
  const a = await account(nome, s);
  const k = await chiave(a, { p_palco: palco });
  const client = "client-" + nome;
  await psql(`insert into public.mcp_permessi (user_id, client_id, scrittura, aggiunte, palco) values ('${a.uid}', '${client}', false, true, ${palco}) on conflict do nothing;`);
  const t = await tokenViva(a.uid, client);
  return { a, k, t, client,
    chiave: (fn, args) => rpc(env, env.ANON_KEY, "mcp_palco_" + fn, { p_chiave: k.chiave, ...(fn === "scrivi" ? { p_scena: null } : {}), ...args }),
    token: (fn, args) => rpc(env, t, "mcp_utente_palco_" + fn, { ...(fn === "scrivi" ? { p_scena: null } : {}), ...args }) };
}
async function acceso(si) {
  await psql(`insert into public.mcp_impostazioni (chiave, valore) values ('palco_scrittura', ${si ? 1 : 0}), ('palco_storico', 1), ('palco_scritture_minuto', ${si ? 1000 : 30}) on conflict (chiave) do update set valore = excluded.valore;`);
}

run("0146: porta chiusa di serie e dopo l'accensione le due vie leggono e scrivono; la lettura non porta i campi del documento", async () => {
  const A = await conTutto("base");
  const id = await progetto(A.a.uid);
  await acceso(false);
  const l0 = await A.chiave("leggi", { p_id: id });
  assert.equal(l0.d.errore, "scrittura_palco_spenta", "la lettura cruda con la porta chiusa: " + JSON.stringify(l0.d));
  const w0 = await A.chiave("scrivi", { p_id: id, p_versione_scena: "aaaaaaaaaaaa", p_stato: { items: [] } });
  assert.equal(w0.d.errore, "scrittura_palco_spenta");
  await acceso(true);
  try {
    const l = await A.chiave("leggi", { p_id: id });
    assert.ok(!JSON.stringify(l.d.scena.stato).includes("Teatro di prova"), "il luogo non è nella lettura");
    const st = { ...l.d.scena.stato, items: l.d.scena.stato.items.map((x) => (x.id === "i1" ? { ...x, x: 150 } : x)) };
    const w = await A.chiave("scrivi", { p_id: id, p_versione_scena: l.d.scena.versione_scena, p_stato: st });
    assert.equal(w.d.ok, true, JSON.stringify(w.d));
    assert.equal((await dati(id)).variants[0].state.items[0].x, 150);
    assert.equal((await sql(`select json_build_object('n', count(*)) from public.stageplot_palco_storico where project_id = '${id}' and fonte = 'chiave' and tipo = 'agente';`)).n, 1, "un punto di sicurezza");
    // la via OAuth con il permesso della sua app
    const lt = await A.token("leggi", { p_id: id });
    assert.equal(lt.d.ok, true, JSON.stringify(lt.d));
    const wt = await A.token("scrivi", { p_id: id, p_versione_scena: lt.d.scena.versione_scena, p_stato: { ...lt.d.scena.stato, items: lt.d.scena.stato.items.map((x) => (x.id === "i2" ? { ...x, y: 260 } : x)) } });
    assert.equal(wt.d.ok, true, JSON.stringify(wt.d));
    assert.equal((await sql(`select json_build_object('n', count(*)) from public.stageplot_palco_storico where project_id = '${id}' and fonte = 'mcp';`)).n, 1);
    // ripristino: torna com'era (il punto più vecchio), e il punto del ripristino nasce prima
    const punto = (await sql(`select json_build_object('id', min(id)) from public.stageplot_palco_storico where project_id = '${id}';`)).id;
    const lr = await A.chiave("leggi", { p_id: id });
    const rp = await A.chiave("ripristina", { p_id: id, p_punto: punto, p_versione: lr.d.scena.versione_scena });
    assert.equal(rp.d.ok, true, JSON.stringify(rp.d));
    assert.equal((await dati(id)).variants[0].state.items[0].x, 100);
    assert.equal((await sql(`select json_build_object('n', count(*)) from public.stageplot_palco_storico where project_id = '${id}' and tipo = 'ripristino';`)).n, 1);
  } finally { await acceso(false); }
});

run("0146: A e B non si vedono, permesso spento = rifiuto, chiave revocata = rifiuto, token senza `palco` = rifiuto", async () => {
  const A = await conTutto("acc-a"), B = await conTutto("acc-b"), S = await conTutto("acc-s", { palco: false });
  const idA = await progetto(A.a.uid);
  const idS = await progetto(S.a.uid);
  await acceso(true);
  try {
    const lA = await A.chiave("leggi", { p_id: idA });
    const st = { ...lA.d.scena.stato, items: [] };
    // B con permesso: il progetto di A non esiste per lui (nessun oracolo)
    assert.equal((await B.chiave("leggi", { p_id: idA })).d.errore, "non_trovato");
    assert.equal((await B.chiave("scrivi", { p_id: idA, p_versione_scena: lA.d.scena.versione_scena, p_stato: st })).d.errore, "non_trovato");
    assert.equal((await B.token("scrivi", { p_id: idA, p_versione_scena: lA.d.scena.versione_scena, p_stato: st })).d.errore, "non_trovato");
    assert.equal((await B.chiave("ripristina", { p_id: idA, p_punto: 1, p_tutto: true, p_versione: "1" })).d.errore, "non_trovato");
    // senza permesso `palco` (chiave e app): rifiuto, anche sul proprio progetto
    assert.equal((await S.chiave("leggi", { p_id: idS })).d.errore, "scrittura_palco_non_permessa", "senza `palco` nemmeno la lettura cruda");
    assert.equal((await S.token("leggi", { p_id: idS })).d.errore, "scrittura_palco_non_permessa");
    assert.equal((await S.chiave("scrivi", { p_id: idS, p_versione_scena: "aaaaaaaaaaaa", p_stato: { items: [] } })).d.errore, "scrittura_palco_non_permessa");
    assert.equal((await S.token("scrivi", { p_id: idS, p_versione_scena: "aaaaaaaaaaaa", p_stato: { items: [] } })).d.errore, "scrittura_palco_non_permessa");
    assert.equal((await dati(idS)).variants[0].state.items.length, 2, "nulla è cambiato");
    // l'app accende il permesso della chiave; il token NON può accenderselo
    const tk = await rpc(env, S.t, "mcp_permessi_imposta", { p_client: S.client, p_palco: true });
    assert.equal(tk.status, 403, "il token non cambia i permessi");
    const acc = await rpc(env, S.a.tok, "mcp_chiave_permessi_imposta", { p_id: S.k.id, p_palco: true });
    assert.equal(acc.d.palco, true, JSON.stringify(acc.d));
    const lS = await S.chiave("leggi", { p_id: idS });
    assert.equal(lS.d.ok, true, JSON.stringify(lS.d));
    assert.equal((await S.chiave("scrivi", { p_id: idS, p_versione_scena: lS.d.scena.versione_scena, p_stato: { ...lS.d.scena.stato, items: [{ id: "i1", type: "vlnpost", x: 5, y: 5 }] } })).d.ok, true);
    // chiave revocata
    assert.equal((await rpc(env, S.a.tok, "mcp_chiave_revoca", { p_id: S.k.id })).d.ok, true);
    assert.equal((await S.chiave("scrivi", { p_id: idS, p_versione_scena: "x", p_stato: lS.d.scena.stato })).d.errore, "chiave_non_valida");
    assert.equal((await S.chiave("leggi", { p_id: idS })).d.errore, "chiave_non_valida");
  } finally { await acceso(false); }
});

run("0146: versione chiusa = versione nuova, la chiusa non cambia; ripristino «tutto» non tocca le chiuse", async () => {
  const A = await conTutto("versioni");
  const id = await progetto(A.a.uid, [{ id: "V1", name: "Scena 1", state: scena({ status: "approvato", versione: 1 }) }, { id: "V2", name: "Scena 2", state: scena() }]);
  await acceso(true);
  try {
    const l = await A.chiave("leggi", { p_id: id, p_scena: "V1" });
    assert.equal(l.d.scene[0].stato, "chiusa");
    const st = { ...l.d.scena.stato, items: l.d.scena.stato.items.map((x) => (x.id === "i1" ? { ...x, x: 1 } : x)) };
    const w = await A.chiave("scrivi", { p_id: id, p_scena: "V1", p_versione_scena: l.d.scena.versione_scena, p_stato: st });
    assert.equal(w.d.errore, "versione_chiusa");
    const wn = await A.chiave("scrivi", { p_id: id, p_scena: "V1", p_versione_scena: l.d.scena.versione_scena, p_stato: st, p_nuova: { tipo: "versione", id_nuovo: "Vnuova1", cosa_cambiato: "sposta il primo" } });
    assert.equal(wn.d.ok, true, JSON.stringify(wn.d));
    const d = await dati(id);
    assert.equal(d.variants.length, 3);
    assert.equal(d.variants[0].state.items[0].x, 100, "la versione chiusa è come prima");
    assert.equal(d.variants[2].state.status, "bozza");
    assert.equal(d.variants[2].state.versione, 3, "0149: la seconda scena, senza numero, per l'app è la 2: la nuova è la 3");
    assert.equal(d.active, "Vnuova1", "0149: la versione nata dalla scena attiva diventa l'attiva");
  } finally { await acceso(false); }
});

run("0146: mcp_palco_uso e le funzioni interne non sono raggiungibili dall'API; il cancello OAuth ha le tre voci", async () => {
  const A = await conTutto("grant");
  const r = await rest(env, A.a.tok, "mcp_palco_uso?select=*");
  assert.ok(!r.ok || (Array.isArray(r.d) && r.d.length === 0), "authenticated non legge mcp_palco_uso: " + JSON.stringify(r.d));
  const an = await rest(env, env.ANON_KEY, "mcp_palco_uso?select=*");
  assert.ok(!an.ok || (Array.isArray(an.d) && an.d.length === 0));
  for (const f of ["mcp_palco_scrivi_per", "mcp_palco_leggi_per", "mcp_palco_ripristina_per"]) {
    const x = await rpc(env, A.a.tok, f, { p_uid: A.a.uid, p_id: randomUUID() });
    assert.ok(x.status === 404 || x.status === 401 || x.status === 403, f + " non è chiamabile dall'API: " + x.status);
  }
  const amm = await sql(`select to_json(sicurezza.oauth_ammessi());`);
  for (const v of ["leggi", "scrivi", "ripristina"]) assert.ok(amm.includes(`POST /rpc/mcp_utente_palco_${v}`), v);
  assert.ok(!amm.some((v) => /mcp_palco_|mcp_permessi_imposta/.test(v) && !/mcp_utente_/.test(v)), "né la chiave né i permessi nel cancello");
});
