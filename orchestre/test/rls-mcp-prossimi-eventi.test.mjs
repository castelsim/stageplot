/* MCP Q3 (migrazione 0121): `prossimi_eventi`, la domanda di palco in UNA chiamata, provata sul Postgres locale.
   Riusa la regola della data della 0119 (documento + scheda, discordi = nessuna data scelta, mai il titolo). Qui si prova la RPC: isolamento fra account, Cestino,
   telefoni oscurati (anche per il filtro), tetto di 10 eventi, `senza_data`, la scheda che si apre da sola, il cancello dei token OAuth.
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
  const r = await rpc(env, a.tok, "mcp_chiave_crea", { p_nome: "Prova", p_condivisione: true });   // sic_6: i telefoni in chiaro chiedono il permesso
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
/** una scheda completa (nove sezioni) con i testi dati, come dopo la prima apertura */
async function scheda(uid, id, testi = {}) {
  const r = await psql(`insert into public.stageplot_schede (project_id, user_id, revisione) values ('${id}', '${uid}', 1) on conflict do nothing;
    insert into public.stageplot_scheda_sezioni (project_id, sezione, user_id, testo, versione, aggiornato_da)
      select '${id}', n, '${uid}', coalesce(($j$${JSON.stringify(testi)}$j$::jsonb) ->> n, ''), 1, 'app'
        from unnest(array['info','convocazioni','organico','logistica','pasti','scaletta','mixerini','note','post_concerto']) n
      on conflict (project_id, sezione) do update set testo = excluded.testo;`);
  assert.equal(r.code, 0, r.err);
}
const ORG = "| Ruolo | Nome | Note |\n|---|---|---|\n| Voce | Anna Prova | |\n| Tastiere | Mario Inventato | tel. +39 345 1234567 |\n| Chitarra | Luca Finto | |";
const CONV = "| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n| 15:30 | Soundcheck | Band | Palco | |\n| 16:00 | Prove | Orchestra a leggio | Palco | |";
const via = {
  chiave: (k) => (args = {}) => rpc(env, env.ANON_KEY, "mcp_prossimi_eventi", { p_chiave: k, p_dal: "2026-12-24", p_al: "2026-12-30", ...args }),
  token: (t) => (args = {}) => rpc(env, t, "mcp_utente_prossimi_eventi", { p_dal: "2026-12-24", p_al: "2026-12-30", ...args }),
};
async function conTutto(nome) {
  const a = await account(nome, s);
  const k = await chiave(a);
  const t = await tokenViva(a.uid);
  return { a, k, t, key: via.chiave(k), tok: via.token(t) };
}
const ev = (r, id) => r.d.eventi.find((e) => e.id === id);

run("«domenica chi c'è alla tastiera?»: UNA chiamata, la riga della tastiera (telefono oscurato); stessa risposta con la chiave e con il token", async () => {
  const { a, key, tok } = await conTutto("q3collaudo");
  const id = await progetto(a.uid, "Concerto di prova", docDi({ evDate: "2026-12-27", evTime: "18:00", luogo: "Teatro Finto" }));
  await scheda(a.uid, id, { info: "Evento: Concerto di prova\nData: 27/12/2026 (domenica)\nOra: 18:00\nLuogo: Teatro Finto", organico: ORG, convocazioni: CONV });
  for (const chiama of [key, tok]) {
    const r = await chiama({ p_sezione: "organico", p_cerca: "tastiera" });
    assert.equal(r.d.ok, true, JSON.stringify(r.d));
    assert.deepEqual(Object.keys(r.d).sort(), ["altri", "eventi", "ok", "senza_data"]);
    const e = ev(r, id);
    assert.deepEqual([e.data, e.fonte_data, e.ora, e.luogo], ["2026-12-27", "documento+scheda", "18:00", "Teatro Finto"]);
    assert.equal(e.sezione.sezione, "organico");
    assert.equal(e.sezione.righe, 1);
    assert.match(e.sezione.testo, /Tastiere \| Mario Inventato/);
    assert.match(e.sezione.testo, /^\| Ruolo \| Nome \| Note \|/, "l'intestazione resta");
    assert.doesNotMatch(e.sezione.testo, /Chitarra/);
    assert.match(e.sezione.testo, /••• 4567/); assert.doesNotMatch(e.sezione.testo, /1234567/, "telefono oscurato");
    assert.equal(e.sezione.filtro_senza_esito, undefined);
  }
  // con i telefoni, a richiesta
  const con = await key({ p_sezione: "organico", p_cerca: "tastiera", p_telefoni: true });
  assert.match(ev(con, id).sezione.testo, /345 1234567/);
  // le cifre del telefono oscurato NON trovano la riga: sezione intera + filtro_senza_esito
  const cifre = await key({ p_sezione: "organico", p_cerca: "4567" });
  assert.equal(ev(cifre, id).sezione.filtro_senza_esito, true);
  assert.match(ev(cifre, id).sezione.testo, /Chitarra/);
  // nessuna parola trovata: la sezione intera, con l'avviso
  const oboe = await key({ p_sezione: "organico", p_cerca: "oboe" });
  assert.deepEqual([ev(oboe, id).sezione.filtro_senza_esito, ev(oboe, id).sezione.righe], [true, 3]);
  // singolare/plurale e accenti: «tastiere» trova «Tastiere»; più parole = una qualsiasi
  const due = await key({ p_sezione: "organico", p_cerca: "voce, chitarre" });
  assert.equal(ev(due, id).sezione.righe, 2);
  // le convocazioni: la riga dell'orchestra, mai quella della band
  const orch = await key({ p_sezione: "convocazioni", p_cerca: "orchestra" });
  assert.match(ev(orch, id).sezione.testo, /16:00/); assert.doesNotMatch(ev(orch, id).sezione.testo, /15:30/);
});

run("isolamento: l'account B non vede gli eventi di A, né nei conteggi; il Cestino è escluso e non apre la scheda", async () => {
  const x = await conTutto("q3x"), y = await conTutto("q3y");
  const mio = await progetto(x.a.uid, "Mio", docDi({ evDate: "2026-12-27" }));
  const cestino = await progetto(x.a.uid, "Cestinato", docDi({ evDate: "2026-12-27" }), "deleted_at=now()");
  const mioSenza = await progetto(x.a.uid, "Mio senza data", docDi());
  const altrui = await progetto(y.a.uid, "Di un altro", docDi({ evDate: "2026-12-27" }));
  const r = await x.key({ p_sezione: "organico" });
  assert.deepEqual(r.d.eventi.map((e) => e.id), [mio]);
  assert.equal(r.d.altri, 0);
  assert.equal(r.d.senza_data.totale, 1, "solo i miei senza data");
  assert.deepEqual(r.d.senza_data.recenti.map((p) => p.id), [mioSenza]);
  const rr = await y.tok({ p_sezione: "organico" });
  assert.deepEqual(rr.d.eventi.map((e) => e.id), [altrui]);
  assert.equal(rr.d.senza_data.totale, 0);
  const sch = await psql(`select count(*) from public.stageplot_schede where project_id = '${cestino}';`);
  assert.equal(sch.out.trim(), "0", "il Cestino non apre la scheda");
  // un account senza progetti: tutto vuoto
  const z = await conTutto("q3z");
  const v = await z.key();
  assert.deepEqual([v.d.ok, v.d.eventi, v.d.altri, v.d.senza_data.totale], [true, [], 0, 0]);
});

run("regola della data riusata: discordi (nessuna data scelta, dentro se UNA cade nella finestra), solo scheda, titolo con una data = senza data, 30 febbraio = nulla; alternativa attiva", async () => {
  const { a, key } = await conTutto("q3data");
  const solo = await progetto(a.uid, "Solo scheda", docDi());
  await scheda(a.uid, solo, { info: "Data: 28/12/2026 (lunedì)\nOra: 19.30\nLuogo: Sala Prova" });
  const disc = await progetto(a.uid, "Discordi", docDi({ evDate: "2026-12-29", evTime: "20:00" }));
  await scheda(a.uid, disc, { info: "Data: 30/12/2026\nOra: 20:00" });
  const titolo = await progetto(a.uid, "Serata 28.12.26 (solo nel titolo)", docDi());
  const invalida = await progetto(a.uid, "Impossibile", docDi({ evDate: "2026-02-30" }));
  const alt = await progetto(a.uid, "Attiva la seconda", { _doc: 1, _v: 5, active: "V2", variants: [{ id: "V1", name: "A", state: stato({ evDate: "2026-12-26" }) }, { id: "V2", name: "B", state: stato({ evDate: "2026-12-25" }) }] });
  const r = await key();
  assert.deepEqual(r.d.eventi.map((e) => e.id), [alt, solo, disc], "ordine per data: 25, 28, (29/30 discordi)");
  assert.deepEqual([ev(r, solo).data, ev(r, solo).fonte_data, ev(r, solo).ora, ev(r, solo).luogo], ["2026-12-28", "scheda", "19:30", "Sala Prova"]);
  assert.equal(ev(r, disc).data, undefined);
  assert.deepEqual(ev(r, disc).date_discordi, { documento: "2026-12-29", scheda: "2026-12-30" });
  assert.equal(ev(r, alt).data, "2026-12-25");
  assert.equal(r.d.senza_data.totale, 2);
  const un = await key({ p_dal: "2026-12-30", p_al: "2026-12-30" });
  assert.deepEqual(un.d.eventi.map((e) => e.id), [disc], "dentro se una delle due date cade nella finestra");
  assert.deepEqual(r.d.senza_data.recenti.map((p) => p.id).sort(), [titolo, invalida].sort());
});

run("tetto di 10 eventi, `altri`, forma non valida e telefoni oscurati nel titolo", async () => {
  const { a, key } = await conTutto("q3tetto");
  for (let i = 1; i <= 12; i++) await progetto(a.uid, "Massa " + i + (i === 1 ? " chiama 335 7654321" : ""), docDi({ evDate: "2026-12-26", evTime: String(8 + i).padStart(2, "0") + ":00" }));
  const r = await key();
  assert.equal(r.d.eventi.length, 10);
  assert.equal(r.d.altri, 2);
  assert.equal(r.d.eventi[0].ora, "09:00");
  assert.match(r.d.eventi[0].titolo, /••• 4321/); assert.doesNotMatch(JSON.stringify(r.d), /7654321/);
  const trentuno = await key({ p_dal: "2026-12-24", p_al: "2027-01-23" });
  assert.equal(trentuno.d.ok, true, "31 giorni sono ammessi (come `giorni` dello strumento)");
  assert.equal(trentuno.d.eventi.length, 10, "fino a 31 giorni il tetto resta 10");
  const anno = await key({ p_dal: "2026-12-24", p_al: "2027-12-24" });
  assert.equal(anno.d.ok, true, "366 giorni sono ammessi (0154)");
  assert.equal(anno.d.eventi.length, 12); assert.equal(anno.d.altri, 0, "oltre i 31 giorni il tetto è 50");
  const con = await key({ p_telefoni: true });
  assert.match(JSON.stringify(con.d), /7654321/);
  for (const args of [{ p_dal: "2026-12-30", p_al: "2026-12-24" }, { p_dal: "2026-01-01", p_al: "2027-01-02" }, { p_dal: "2026-12-24", p_al: "2027-12-25" }, { p_sezione: "inesistente" }, { p_cerca: "tastiera" }]) {
    const e = await key(args);
    assert.equal(e.d.errore, "forma_non_valida", JSON.stringify(args) + " " + JSON.stringify(e.d));
  }
});

run("la scheda si apre come per leggi_scheda quando si chiede una sezione; senza sezione nessuna scheda si apre", async () => {
  const { a, key } = await conTutto("q3apri");
  const id = await progetto(a.uid, "Senza scheda", docDi({ evDate: "2026-12-27", evTime: "21:00", luogo: "Sala Finta" }));
  const n = async () => (await psql(`select count(*) from public.stageplot_schede where project_id = '${id}';`)).out.trim();
  assert.equal(await n(), "0");
  await key();
  assert.equal(await n(), "0", "senza sezione nessuna scheda si apre");
  const r = await key({ p_sezione: "info" });
  assert.equal(await n(), "1");
  assert.match(ev(r, id).sezione.testo, /Luogo: Sala Finta/);
});

run("cancello e permessi: la RPC con la chiave rifiuta una chiave sbagliata; il token OAuth passa SOLO dalla sua RPC (non da quella con la chiave); il corpo comune non è chiamabile", async () => {
  const { a, t, k } = await conTutto("q3cancello");
  const no = await rpc(env, env.ANON_KEY, "mcp_prossimi_eventi", { p_chiave: "spk_" + "0".repeat(64), p_dal: "2026-12-24", p_al: "2026-12-30" });
  assert.equal(no.d.errore, "chiave_non_valida");
  const ok = await rpc(env, t, "mcp_utente_prossimi_eventi", { p_dal: "2026-12-24", p_al: "2026-12-30" });
  assert.equal(ok.d.ok, true, JSON.stringify(ok.d));
  // il token OAuth sulla RPC con la chiave: chiusa dal cancello (non è in oauth_ammessi)
  const nega = await rpc(env, t, "mcp_prossimi_eventi", { p_chiave: k, p_dal: "2026-12-24", p_al: "2026-12-30" });
  assert.notEqual(nega.s, 200, JSON.stringify(nega.d));
  // la RPC del token con un token senza client_id o senza sessione viva non passa
  const senzaClient = await rpc(env, a.tok, "mcp_utente_prossimi_eventi", { p_dal: "2026-12-24", p_al: "2026-12-30" });
  assert.equal(senzaClient.d.errore, "solo_oauth");
  // il corpo comune e il filtro non sono chiamabili da anon né da authenticated
  for (const [fn, args] of [["pe_eventi_per", { p_uid: a.uid, p_dal: "2026-12-24", p_al: "2026-12-30", p_sezione: null, p_cerca: null, p_tel: false }], ["pe_filtra", { p_testo: "x", p_sezione: "organico", p_cerca: "x", p_tel: false }]]) {
    for (const tok of [env.ANON_KEY, a.tok]) {
      const r = await rpc(env, tok, fn, args);
      assert.notEqual(r.s, 200, fn + " non deve essere chiamabile: " + JSON.stringify(r.d));
    }
  }
});

run("date discordi: l'ordine segue la data che cade nella finestra, non quella fuori (le finestre sono quelle dello strumento)", async () => {
  const { a, key } = await conTutto("q3ordine");
  const alfa = await progetto(a.uid, "Alfa", docDi({ evDate: "2026-12-27", evTime: "18:00" }));
  const eps = await progetto(a.uid, "Epsilon", docDi({ evDate: "2026-12-01", evTime: "10:00" }));
  await scheda(a.uid, eps, { info: "Data: 28/12/2026\nOra: 10:00" });
  const r = await key({ p_dal: "2026-12-26", p_al: "2026-12-28" });
  assert.deepEqual(r.d.eventi.map((e) => e.id), [alfa, eps], "Alfa 27/12 prima di Epsilon (28/12 dentro; il 01/12 fuori finestra non conta)");
});
