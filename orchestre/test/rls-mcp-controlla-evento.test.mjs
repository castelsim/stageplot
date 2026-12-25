/* MCP L9a (migrazione 0129): `controlla_evento`, i punti fondamentali sulla scheda. Qui si prova la RPC `ce_dati_per` (i DATI: il controllo vero è in TypeScript):
   isolamento fra account, Cestino, scheda oscurata, scena attiva dal documento, `dal_luogo` solo del titolare e solo progetti passati, il cancello dei token OAuth.
   Utenti @example.invalid, nomi e luoghi INVENTATI (repo pubblico). */
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { env, run, rpc, psql, account, stamp } from "./_bgl.mjs";

const s = stamp();
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
function oauth(uid, sid, client = "client-finto") {
  const h = b64({ alg: "HS256", typ: "JWT" }), p = b64({ role: "authenticated", aud: "authenticated", sub: uid, exp: Math.floor(Date.now() / 1000) + 900, client_id: client, session_id: sid });
  return `${h}.${p}.${createHmac("sha256", env.JWT_SECRET).update(h + "." + p).digest("base64url")}`;
}
async function tokenViva(uid) {
  const sid = randomUUID();
  const r = await psql(`insert into auth.sessions (id, user_id, created_at, updated_at) values ('${sid}', '${uid}', now(), now());`);
  assert.equal(r.code, 0, r.err);
  return oauth(uid, sid);
}
async function chiave(a) {
  await psql(`insert into public.mcp_abilitati (user_id) values ('${a.uid}') on conflict do nothing;`);
  const r = await rpc(env, a.tok, "mcp_chiave_crea", { p_nome: "Prova" });
  assert.equal(r.d.ok, true, JSON.stringify(r.d));
  return r.d.chiave;
}
const stato = (extra = {}, items = [{ id: "i1", type: "vlnpost", x: 100, y: 200 }]) => ({ _v: 5, stage: { w: 1000, d: 800 }, items, inputs: [], outputs: [], ...extra });
const docDi = (extra = {}, items) => ({ _doc: 1, _v: 5, active: "V1", variants: [{ id: "V1", name: "Scena 1", state: stato(extra, items) }] });
async function progetto(uid, titolo, data, extra = "") {
  const id = randomUUID();
  const r = await psql(`insert into public.stageplot_projects (id, user_id, title, data, schema_version${extra ? ", " + extra.split("=")[0] : ""}) values ('${id}', '${uid}', $t$${titolo}$t$, $j$${JSON.stringify(data)}$j$::jsonb, 5${extra ? ", " + extra.split("=")[1] : ""});`);
  assert.equal(r.code, 0, r.err);
  return id;
}
async function scheda(uid, id, testi = {}) {
  const r = await psql(`insert into public.stageplot_schede (project_id, user_id, revisione) values ('${id}', '${uid}', 1) on conflict do nothing;
    insert into public.stageplot_scheda_sezioni (project_id, sezione, user_id, testo, versione, aggiornato_da)
      select '${id}', n, '${uid}', coalesce(($j$${JSON.stringify(testi)}$j$::jsonb) ->> n, ''), 1, 'app'
        from unnest(array['info','convocazioni','organico','logistica','pasti','scaletta','mixerini','note','post_concerto']) n
      on conflict (project_id, sezione) do update set testo = excluded.testo;`);
  assert.equal(r.code, 0, r.err);
}
const via = {
  chiave: (k) => (args = {}) => rpc(env, env.ANON_KEY, "mcp_controlla_evento", { p_chiave: k, p_dal: "2026-12-24", p_al: "2026-12-30", ...args }),
  token: (t) => (args = {}) => rpc(env, t, "mcp_utente_controlla_evento", { p_dal: "2026-12-24", p_al: "2026-12-30", ...args }),
};
async function conTutto(nome) {
  const a = await account(nome, s);
  const k = await chiave(a);
  const t = await tokenViva(a.uid);
  return { a, k, t, key: via.chiave(k), tok: via.token(t) };
}
const ev = (r, id) => r.d.eventi.find((e) => e.id === id);

run("la scheda oscurata e la scena attiva: stessa risposta con la chiave e con il token; il telefono non esce", async () => {
  const { a, key, tok } = await conTutto("l9collaudo");
  const id = await progetto(a.uid, "Concerto di prova", { _doc: 1, _v: 5, active: "V2", variants: [
    { id: "V1", name: "Prima", state: stato({ evDate: "2026-12-27", evTime: "18:00", luogo: "Teatro Finto" }) },
    { id: "V2", name: "Seconda", state: stato({ evDate: "2026-12-27", evTime: "18:00", luogo: "Teatro Finto" }, [{ id: "i1", type: "stagepiano", x: 1, y: 2 }, { id: "i2", type: "cantante", x: 3, y: 4 }]) }] });
  await scheda(a.uid, id, { info: "Data: 27/12/2026\nOra: 18:00\nLuogo: Teatro Finto", organico: "| Ruolo | Nome | Note |\n|---|---|---|\n| Tastiere | Mario Inventato | tel. +39 345 1234567 |", pasti: "Ognuno per sé" });
  for (const chiama of [key, tok]) {
    const r = await chiama();
    assert.equal(r.d.ok, true, JSON.stringify(r.d));
    assert.deepEqual(Object.keys(r.d).sort(), ["altri", "eventi", "ok"]);
    const e = ev(r, id);
    assert.deepEqual([e.data, e.ora, e.luogo, e.fonte_data], ["2026-12-27", "18:00", "Teatro Finto", "documento+scheda"]);
    assert.equal(e.scena.id, "V2", "la scena attiva, non la prima");
    assert.equal(e.scena.elementi.length, 2);
    assert.equal(e.sezioni.pasti, "Ognuno per sé");
    assert.match(e.sezioni.organico, /••• 4567/); assert.doesNotMatch(JSON.stringify(r.d), /1234567/, "telefono oscurato");
    assert.deepEqual(Object.keys(e.sezioni).sort(), ["convocazioni", "info", "logistica", "mixerini", "note", "organico", "pasti", "post_concerto", "scaletta"]);
    assert.deepEqual(e.dal_luogo, []);
  }
  // con `p_id`: quel progetto, qualunque data
  const lontano = await progetto(a.uid, "Lontano", docDi({ evDate: "2027-06-01" }));
  const r = await key({ p_id: lontano });
  assert.deepEqual(r.d.eventi.map((e) => e.id), [lontano]);
  assert.equal((await key()).d.eventi.some((e) => e.id === lontano), false, "senza id solo la finestra");
});

run("isolamento: l'account B non vede gli eventi di A, né con `p_id`; il Cestino è escluso (finestra e `p_id`) e non apre la scheda", async () => {
  const x = await conTutto("l9x"), y = await conTutto("l9y");
  const mio = await progetto(x.a.uid, "Mio", docDi({ evDate: "2026-12-27" }));
  const cestino = await progetto(x.a.uid, "Cestinato", docDi({ evDate: "2026-12-27" }), "deleted_at=now()");
  const altrui = await progetto(y.a.uid, "Di un altro", docDi({ evDate: "2026-12-27" }));
  const r = await x.key();
  assert.deepEqual(r.d.eventi.map((e) => e.id), [mio]);
  assert.deepEqual((await y.tok()).d.eventi.map((e) => e.id), [altrui]);
  for (const chiama of [y.key, y.tok]) assert.equal((await chiama({ p_id: mio })).d.errore, "non_trovato", "B non legge il progetto di A");
  assert.equal((await x.key({ p_id: cestino })).d.errore, "non_trovato", "il Cestino non si legge nemmeno per id");
  const sch = await psql(`select count(*) from public.stageplot_schede where project_id = '${cestino}';`);
  assert.equal(sch.out.trim(), "0", "il Cestino non apre la scheda");
  const z = await conTutto("l9z");
  const v = await z.key();
  assert.deepEqual([v.d.ok, v.d.eventi, v.d.altri], [true, [], 0]);
});

run("`dal_luogo`: solo progetti PASSATI e vivi dello stesso titolare con lo stesso luogo, mai di altri account, mai del Cestino; massimo 3; ricerca per radice", async () => {
  const x = await conTutto("l9luogo"), y = await conTutto("l9luogoy");
  const info = (d, l) => `Data: ${d}\nLuogo: ${l}`;
  const oggi = await progetto(x.a.uid, "Questo", docDi({ evDate: "2026-12-27", luogo: "Teatro Finto Comunale" }));
  await scheda(x.a.uid, oggi, { info: info("27/12/2026", "Teatro Finto Comunale") });
  const passati = [];
  for (const [d, t] of [["10/05/2025", "Il camerino era freddo"], ["11/05/2025", "Il varco era stretto"], ["12/05/2025", "Il service ha tardato"], ["13/05/2025", "Un quarto, non deve uscire"]]) {
    const p = await progetto(x.a.uid, "Passato " + d, docDi());
    await scheda(x.a.uid, p, { info: info(d, "Teatro Finto"), post_concerto: t });
    passati.push(p);
  }
  const futuro = await progetto(x.a.uid, "Futuro", docDi());
  await scheda(x.a.uid, futuro, { info: info("10/06/2027", "Teatro Finto"), post_concerto: "Non è ancora successo" });
  const cest = await progetto(x.a.uid, "Cestinato", docDi(), "deleted_at=now()");
  await scheda(x.a.uid, cest, { info: info("01/05/2025", "Teatro Finto"), post_concerto: "Dal Cestino" });
  const altro = await progetto(y.a.uid, "Di un altro", docDi());
  await scheda(y.a.uid, altro, { info: info("14/05/2025", "Teatro Finto"), post_concerto: "Di un altro account" });
  const altroLuogo = await progetto(x.a.uid, "Altrove", docDi());
  await scheda(x.a.uid, altroLuogo, { info: info("15/05/2025", "Sala Diversa"), post_concerto: "Altro posto" });
  for (const chiama of [x.key, x.tok]) {
    const r = await chiama({ p_id: oggi });
    const lp = ev(r, oggi).dal_luogo;
    assert.equal(lp.length, 3, JSON.stringify(lp));
    assert.deepEqual(lp.map((z) => z.data), ["2025-05-13", "2025-05-12", "2025-05-11"], "i più recenti prima, solo passati");
    const testo = JSON.stringify(lp);
    assert.doesNotMatch(testo, /Dal Cestino|Di un altro account|Altro posto|Non è ancora successo/);
    assert.ok(lp.every((z) => z.sezione === "post_concerto" && z.estratto.length <= 300));
  }
});

run("cancello e permessi: chiave sbagliata rifiutata; il token OAuth passa SOLO dalla sua RPC; il corpo comune non è chiamabile da anon né authenticated; finestra non valida", async () => {
  const { a, t, k, key } = await conTutto("l9cancello");
  const no = await rpc(env, env.ANON_KEY, "mcp_controlla_evento", { p_chiave: "spk_" + "0".repeat(64), p_dal: "2026-12-24", p_al: "2026-12-30" });
  assert.equal(no.d.errore, "chiave_non_valida");
  const ok = await rpc(env, t, "mcp_utente_controlla_evento", { p_dal: "2026-12-24", p_al: "2026-12-30" });
  assert.equal(ok.d.ok, true, JSON.stringify(ok.d));
  const nega = await rpc(env, t, "mcp_controlla_evento", { p_chiave: k, p_dal: "2026-12-24", p_al: "2026-12-30" });
  assert.notEqual(nega.s, 200, JSON.stringify(nega.d));
  const senzaClient = await rpc(env, a.tok, "mcp_utente_controlla_evento", { p_dal: "2026-12-24", p_al: "2026-12-30" });
  assert.equal(senzaClient.d.errore, "solo_oauth");
  for (const tok of [env.ANON_KEY, a.tok]) {
    const r = await rpc(env, tok, "ce_dati_per", { p_uid: a.uid, p_dal: "2026-12-24", p_al: "2026-12-30", p_id: null });
    assert.notEqual(r.s, 200, "ce_dati_per non deve essere chiamabile: " + JSON.stringify(r.d));
  }
  for (const args of [{ p_dal: "2026-12-30", p_al: "2026-12-24" }, { p_dal: "2026-12-24", p_al: "2027-02-24" }]) {
    assert.equal((await key(args)).d.errore, "forma_non_valida", JSON.stringify(args));
  }
});

run("tetto di 5 eventi e `altri`; ordine per data e ora", async () => {
  const { a, key } = await conTutto("l9tetto");
  for (let i = 1; i <= 7; i++) await progetto(a.uid, "Massa " + i, docDi({ evDate: "2026-12-26", evTime: String(8 + i).padStart(2, "0") + ":00" }));
  const r = await key();
  assert.equal(r.d.eventi.length, 5);
  assert.equal(r.d.altri, 2);
  assert.deepEqual(r.d.eventi.map((e) => e.ora), ["09:00", "10:00", "11:00", "12:00", "13:00"]);
});

run("peso 2: una chiamata con la chiave pesa 2 nella quota (`mcp_uso.n` +2), una con il token pesa 2 in `mcp_uso_utente`", async () => {
  const { a, k, t } = await conTutto("l9peso");
  const conta = async (sql) => Number((await psql(sql)).out.trim() || 0);
  const nChiave = () => conta(`select coalesce(sum(n), 0) from public.mcp_uso where chiave_id in (select id from public.mcp_chiavi where user_id = '${a.uid}');`);
  const nToken = () => conta(`select coalesce(sum(n), 0) from public.mcp_uso_utente where user_id = '${a.uid}';`);
  const c0 = await nChiave(), u0 = await nToken();
  assert.equal((await via.chiave(k)()).d.ok, true);
  const c1 = await nChiave();
  assert.equal(c1 - c0, 2, "con la chiave: +2");
  assert.equal((await via.token(t)()).d.ok, true);
  assert.equal((await nToken()) - u0, 2, "con il token: +2");
  assert.equal(await nChiave(), c1, "il token non tocca la quota della chiave");
});
