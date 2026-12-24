/* MCP Q2 (migrazione 0119): l'elenco dei progetti con la data dell'evento, `ha_scheda`, la finestra dal/al e il cursore, provati sul Postgres locale.
   Regola della data (una sola, in funzioni SQL): documento (alternativa ATTIVA) + riga «Data:» della scheda Info; discordi = nessuna data scelta; il titolo non si usa mai.
   Utenti @example.invalid, dati finti. */
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { env, run, rpc, psql, account, stamp } from "./_bgl.mjs";

const s = stamp();
async function sql(q) { const r = await psql(q); assert.equal(r.code, 0, r.err || q); const t = r.out.trim(); return t ? JSON.parse(t) : null; }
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
const stato = (extra = {}) => ({ _v: 5, stage: { w: 1000, d: 800 }, items: [{ id: "i1", type: "vlnpost", x: 100, y: 200 }], inputs: [], outputs: [], ...extra });
const docDi = (extra = {}) => ({ _doc: 1, _v: 5, active: "V1", variants: [{ id: "V1", name: "Scena 1", state: stato(extra) }] });
async function progetto(uid, titolo, data, extra = "") {
  const id = randomUUID();
  const r = await psql(`insert into public.stageplot_projects (id, user_id, title, data, schema_version${extra ? ", " + extra.split("=")[0] : ""}) values ('${id}', '${uid}', $t$${titolo}$t$, $j$${JSON.stringify(data)}$j$::jsonb, 5${extra ? ", " + extra.split("=")[1] : ""});`);
  assert.equal(r.code, 0, r.err);
  return id;
}
/** una scheda con la sola sezione Info (testo dato), come dopo la prima apertura */
async function scheda(uid, id, info, revisione = 1) {
  const r = await psql(`insert into public.stageplot_schede (project_id, user_id, revisione) values ('${id}', '${uid}', ${revisione}) on conflict do nothing;
    insert into public.stageplot_scheda_sezioni (project_id, sezione, user_id, testo, versione, aggiornato_da)
      select '${id}', n, '${uid}', case when n = 'info' then $t$${info}$t$ else '' end, 1, 'app'
        from unnest(array['info','convocazioni','organico','logistica','pasti','scaletta','mixerini','note','post_concerto']) n
      on conflict (project_id, sezione) do update set testo = excluded.testo;`);   // tutte e nove, come una scheda vera: gli altri test RLS le trovano complete
  assert.equal(r.code, 0, r.err);
}
const elenco = {
  chiave: (k) => (args = {}) => rpc(env, env.ANON_KEY, "mcp_elenco", { p_chiave: k, ...args }),
  token: (t) => (args = {}) => rpc(env, t, "mcp_utente_elenco", args),
};
async function conTutto(nome) {
  const a = await account(nome, s);
  const k = await chiave(a);
  const t = await tokenViva(a.uid);
  return { a, k, t, key: elenco.chiave(k), tok: elenco.token(t) };
}
const per = (r, id) => r.d.progetti.find((p) => p.id === id);

run("data dell'evento: documento e scheda uguali, solo uno dei due, DISCORDI, nessuno (il titolo non conta mai); stessa risposta con la chiave e con il token", async () => {
  const { a, key, tok } = await conTutto("q2data");
  const uguali = await progetto(a.uid, "Uguali", docDi({ evDate: "2026-12-27", evTime: "18.30" }));
  await scheda(a.uid, uguali, "Evento: X\nData: 27/12/2026 (domenica)\nOra: 18:30");
  const soloDoc = await progetto(a.uid, "Solo documento", docDi({ evDate: "2026-12-28", evTime: "21:00 (TBC)" }));
  const soloScheda = await progetto(a.uid, "Solo scheda", docDi());
  await scheda(a.uid, soloScheda, "Data: 29/12/2026\nOra: 9.05");
  const discordi = await progetto(a.uid, "Discordi", docDi({ evDate: "2026-12-27", evTime: "18:00" }));
  await scheda(a.uid, discordi, "Data: 28/12/2026\nOra: 19:00");
  const senza = await progetto(a.uid, "Serata 27.12.26 alle 18 (il titolo dice la data ma non conta)", docDi());
  const invalida = await progetto(a.uid, "Data impossibile", docDi({ evDate: "2026-02-31" }));
  for (const via of [key, tok]) {
    const r = await via();
    assert.equal(r.d.ok, true, JSON.stringify(r.d));
    assert.deepEqual([per(r, uguali).data, per(r, uguali).fonte_data, per(r, uguali).ora, per(r, uguali).fonte_ora], ["2026-12-27", "documento+scheda", "18:30", "documento+scheda"]);
    assert.deepEqual([per(r, soloDoc).data, per(r, soloDoc).fonte_data, per(r, soloDoc).ora, per(r, soloDoc).fonte_ora], ["2026-12-28", "documento", "21:00", "documento"], "«(TBC)» non è nell'ora");
    assert.deepEqual([per(r, soloScheda).data, per(r, soloScheda).fonte_data, per(r, soloScheda).ora], ["2026-12-29", "scheda", "09:05"]);
    const d = per(r, discordi);
    assert.equal(d.data ?? null, null, "discordi: nessuna data scelta"); assert.equal(d.ora ?? null, null);
    assert.deepEqual(d.date_discordi, { documento: "2026-12-27", scheda: "2026-12-28" });
    assert.deepEqual(d.ore_discordi, { documento: "18:00", scheda: "19:00" });
    assert.equal(per(r, senza).data ?? null, null, "il titolo non si usa mai"); assert.equal(per(r, senza).date_discordi, undefined);
    assert.equal(per(r, invalida).data ?? null, null, "una data che non esiste è nulla");
    assert.equal(r.d.totale, 6);
  }
});

run("alternativa attiva: la data è quella della scena attiva (`active`), non della prima; senza `active` valido la prima", async () => {
  const { a, tok } = await conTutto("q2alt");
  const doc = (active) => ({ _doc: 1, _v: 5, active, variants: [{ id: "V1", name: "A", state: stato({ evDate: "2026-01-10" }) }, { id: "V2", name: "B", state: stato({ evDate: "2026-02-20" }) }] });
  const v2 = await progetto(a.uid, "Attiva la seconda", doc("V2"));
  const v1 = await progetto(a.uid, "Active sbagliata", doc("V9"));
  const nudo = await progetto(a.uid, "Vecchio stato nudo", stato({ evDate: "2026-03-30" }));
  const r = await tok();
  assert.equal(per(r, v2).data, "2026-02-20");
  assert.equal(per(r, v1).data, "2026-01-10");
  assert.equal(per(r, nudo).data, "2026-03-30");
});

run("ha_scheda: vera solo se la scheda ha contenuto (revisione > 0); isolamento fra account e Cestino escluso", async () => {
  const x = await conTutto("q2ha"), y = await conTutto("q2altro");
  const con = await progetto(x.a.uid, "Con scheda", docDi());
  await scheda(x.a.uid, con, "Evento: Z", 3);
  const vuota = await progetto(x.a.uid, "Scheda vuota", docDi());
  await scheda(x.a.uid, vuota, "", 0);
  const senza = await progetto(x.a.uid, "Senza scheda", docDi());
  const cestino = await progetto(x.a.uid, "Nel cestino", docDi({ evDate: "2026-12-27" }), "deleted_at=now()");
  const altrui = await progetto(y.a.uid, "Di un altro", docDi({ evDate: "2026-12-27" }));
  const r = await x.tok();
  assert.deepEqual([per(r, con).ha_scheda, per(r, vuota).ha_scheda, per(r, senza).ha_scheda], [true, false, false]);
  assert.equal(per(r, cestino), undefined, "il Cestino non c'è"); assert.equal(per(r, altrui), undefined, "i progetti di un altro non ci sono");
  assert.equal(r.d.totale, 3);
  const f = await x.tok({ p_dal: "2026-12-01", p_al: "2026-12-31" });
  assert.equal(f.d.totale, 0, "neanche con la finestra: il Cestino e gli altri account non entrano");
});

run("finestra dal/al: dentro se la data cade nella finestra (estremi compresi); discordi = dentro se UNA delle due cade dentro; senza data mai; `totale` conta i dentro", async () => {
  const { a, key, tok } = await conTutto("q2fin");
  const d27 = await progetto(a.uid, "27", docDi({ evDate: "2026-12-27" }));
  const d28 = await progetto(a.uid, "28", docDi({ evDate: "2026-12-28" }));
  const gen = await progetto(a.uid, "Gennaio", docDi({ evDate: "2027-01-15" }));
  const disc = await progetto(a.uid, "Discordi", docDi({ evDate: "2026-12-27" })); await scheda(a.uid, disc, "Data: 10/02/2027");
  const nulla = await progetto(a.uid, "Senza data", docDi());
  const ids = (r) => r.d.progetti.map((p) => p.id).sort();
  for (const via of [key, tok]) {
    assert.deepEqual(ids(await via({ p_dal: "2026-12-27", p_al: "2026-12-27" })), [d27, disc].sort(), "estremi compresi; discordi dentro con la sua data del 27");
    assert.deepEqual(ids(await via({ p_dal: "2026-12-28" })), [d28, gen, disc].sort(), "solo `dal`: da quel giorno in poi (il discorde ha il 10/02)");
    assert.deepEqual(ids(await via({ p_al: "2026-12-27" })), [d27, disc].sort());
    assert.deepEqual(ids(await via({ p_dal: "2027-02-10", p_al: "2027-02-10" })), [disc], "discordi: dentro anche con la data della scheda");
    const nessuno = await via({ p_dal: "2030-01-01" });
    assert.deepEqual([nessuno.d.totale, nessuno.d.progetti.length], [0, 0]);
    const tutti = await via({ p_dal: "2000-01-01" });
    assert.equal(tutti.d.totale, 4, "il progetto senza data non c'è mai con la finestra: " + nulla);
    assert.equal((await via({ p_dal: "2026-12-27", p_al: "2026-12-27", p_cerca: "27" })).d.totale, 1, "la ricerca per titolo si somma alla finestra");
  }
  const rovescia = await tok({ p_dal: "2026-12-28", p_al: "2026-12-27" });
  assert.equal(rovescia.d.ok, false); assert.equal(rovescia.d.errore, "finestra_non_valida");
});

run("cursore: 120 progetti si leggono tutti in 3 pagine (50+50+20), senza doppioni né buchi, anche con la STESSA data di aggiornamento; con la finestra uguale", async () => {
  const { a, key, tok } = await conTutto("q2cur");
  // un solo insert: updated_at identico per tutti (`now()`): il pareggio lo risolve l'id
  const r0 = await psql(`insert into public.stageplot_projects (user_id, title, data, schema_version)
      select '${a.uid}', 'Serie ' || g, '{"_doc":1,"_v":5,"active":"V1","variants":[{"id":"V1","name":"S","state":{"evDate":"2026-12-27"}}]}'::jsonb, 5 from generate_series(1, 120) g;`);
  assert.equal(r0.code, 0, r0.err);
  for (const via of [key, tok]) for (const finestra of [{}, { p_dal: "2026-12-01", p_al: "2026-12-31" }]) {
    const visti = [], misure = [];
    let cur = null;
    for (let i = 0; i < 5; i++) {
      const r = await via({ ...finestra, ...(cur ? { p_cursore: cur } : {}) });
      assert.equal(r.d.ok, true, JSON.stringify(r.d));
      misure.push(r.d.progetti.length);
      assert.equal(r.d.totale, i === 0 ? 120 : r.d.totale, "totale della ricerca, pagina per pagina");
      visti.push(...r.d.progetti.map((p) => p.id));
      cur = r.d.prossimo_cursore;
      if (!cur) break;
    }
    assert.deepEqual(misure, [50, 50, 20], JSON.stringify(finestra));
    assert.equal(new Set(visti).size, 120, "nessun doppione, nessun buco");
  }
  const cattivo = await tok({ p_cursore: "ciao" });
  assert.deepEqual([cattivo.d.ok, cattivo.d.errore], [false, "cursore_non_valido"]);
  const cattivo2 = await tok({ p_cursore: "1_non-un-uuid" });
  assert.equal(cattivo2.d.errore, "cursore_non_valido");
});

run("compatibilità: la chiamata di prima (solo `p_chiave` e `p_cerca`) funziona identica; gli aiutanti della data non sono chiamabili da anon/authenticated", async () => {
  const { a, k, t } = await conTutto("q2compat");
  const id = await progetto(a.uid, "Quartetto di prova", docDi({ evDate: "2026-12-27" }));
  const vecchia = await rpc(env, env.ANON_KEY, "mcp_elenco", { p_chiave: k, p_cerca: "quartetto" });
  assert.equal(vecchia.d.ok, true, JSON.stringify(vecchia.d));
  assert.deepEqual(vecchia.d.progetti.map((p) => p.id), [id]);
  const senzaCerca = await rpc(env, t, "mcp_utente_elenco", {});
  assert.equal(senzaCerca.d.ok, true);
  for (const [fn, args] of [["ev_evento", { p_doc: {}, p_info: "" }], ["ev_data_doc", { p_doc: {} }], ["mcp_elenco_per", { p_uid: a.uid }]]) {
    for (const tok of [env.ANON_KEY, t]) {
      const r = await rpc(env, tok, fn, args);
      assert.notEqual(r.s, 200, fn + " non deve essere chiamabile: " + JSON.stringify(r.d));
    }
  }
  // chiave sbagliata: come prima
  const no = await rpc(env, env.ANON_KEY, "mcp_elenco", { p_chiave: "spk_" + "0".repeat(64) });
  assert.equal(no.d.errore, "chiave_non_valida");
});
