/* Server MCP, lotto 1 (migrazione 0101): chiavi personali `spk_…` e `mcp_crea_progetto`. Si prova sul Postgres locale:
   la chiave di A scrive solo nell'account di A (mai in quello di B, qualunque cosa dica il documento), una chiave revocata o
   di un account non più abilitato non funziona, nel database resta solo l'impronta, il tetto dei 500 progetti e i limiti di
   frequenza (60 al minuto, 2000 al giorno) scattano. Utenti @example.invalid, nessun dato vero. */
import assert from "node:assert/strict";
import { env, run, rest, rpc, psql, account, stamp } from "./_bgl.mjs";

const s = stamp();
async function sql(q) {
  const r = await psql(q);
  assert.equal(r.code, 0, r.err || q);
  const t = r.out.trim();
  return t ? JSON.parse(t) : null;
}
const abilita = (uid) => psql(`insert into public.mcp_abilitati (user_id) values ('${uid}') on conflict do nothing;`);
const doc = (extra = {}) => ({ _doc: 1, _v: 5, active: "v1", variants: [{ id: "v1", name: "Scena 1",
  state: { _v: 5, stage: { w: 1000, d: 800, blocks: [{ x: 0, y: 0, w: 1000, d: 800 }] }, items: [], inputs: [], outputs: [], _generatore: "mcp" } }], ...extra });
const crea = (chiave, titolo = "Prova MCP", data = doc()) => rpc(env, env.ANON_KEY, "mcp_crea_progetto", { p_chiave: chiave, p_titolo: titolo, p_data: data });
async function chiave(a, nome = "Prova") {
  const r = await rpc(env, a.tok, "mcp_chiave_crea", { p_nome: nome });
  assert.equal(r.d.ok, true, JSON.stringify(r.d));
  return r.d;
}

run("0101: chi non è abilitato non crea chiavi e non vede la voce; l'anonimo non può nemmeno chiamare la gestione", async () => {
  const x = await account("mcp-x", s);
  const r = await rpc(env, x.tok, "mcp_chiave_crea", { p_nome: "x" });
  assert.deepEqual([r.d.ok, r.d.errore], [false, "non_abilitato"]);
  const m = await rpc(env, x.tok, "mcp_chiavi_mie", {});
  assert.deepEqual(m.d, { abilitato: false, chiavi: [] });
  for (const f of ["mcp_chiave_crea", "mcp_chiave_revoca", "mcp_chiavi_mie"]) {
    const an = await rpc(env, env.ANON_KEY, f, f === "mcp_chiave_crea" ? { p_nome: "x" } : f === "mcp_chiave_revoca" ? { p_id: "00000000-0000-0000-0000-000000000000" } : {});
    assert.ok([401, 403, 404].includes(an.status), f + " da anonimo → " + an.status);
  }
});

run("0101: le tabelle non si leggono né si scrivono dall'API, nemmeno da chi è abilitato (la chiave e l'impronta non escono da una SELECT)", async () => {
  const a = await account("mcp-t", s); await abilita(a.uid); await chiave(a);
  for (const t of ["mcp_chiavi", "mcp_uso"]) {
    const l = await rest(env, a.tok, t + "?select=*");
    assert.ok(!l.ok && [401, 403, 404].includes(l.status), `${t} letta da authenticated → ${l.status} ${JSON.stringify(l.d).slice(0, 100)}`);
    const w = await rest(env, a.tok, t, { method: "POST", body: { user_id: a.uid } });
    assert.ok(!w.ok, t + " scritta da authenticated");
  }
  const ab = await rest(env, a.tok, "mcp_abilitati?select=user_id");
  assert.deepEqual(ab.d.map((x) => x.user_id), [a.uid], "vede solo la propria riga di mcp_abilitati");
  const ins = await rest(env, a.tok, "mcp_abilitati", { method: "POST", body: { user_id: a.uid } });
  assert.ok(!ins.ok, "non si abilita da solo");
  for (const t of ["mcp_abilitati", "mcp_chiavi", "mcp_uso"]) {
    const an = await rest(env, env.ANON_KEY, t + "?select=*");
    assert.ok(!an.ok && [401, 403, 404].includes(an.status), t + " letta da anon");
  }
});

run("0101: la chiave si mostra una volta; nel database c'è solo l'impronta; l'elenco non la contiene", async () => {
  const a = await account("mcp-a1", s); await abilita(a.uid);
  const k = await chiave(a, "Il mio Mac");
  assert.match(k.chiave, /^spk_[0-9a-f]{64}$/);
  assert.equal(k.prefisso, k.chiave.slice(0, 8));
  const rigaOgg = await sql(`select row_to_json(c) from public.mcp_chiavi c where c.id = '${k.id}';`);
  const riga = JSON.stringify(rigaOgg);
  assert.ok(!riga.includes(k.chiave), "la chiave in chiaro NON deve stare nella riga");
  const imp = await sql(`select json_build_object('uguale', c.impronta = encode(sha256(convert_to('${k.chiave}', 'utf8')), 'hex')) from public.mcp_chiavi c where c.id = '${k.id}';`);
  assert.equal(imp.uguale, true, "l'impronta è lo sha256 della chiave");
  const dovunque = await sql(`select count(*) from (select row_to_json(t)::text x from public.mcp_chiavi t union all select row_to_json(t)::text from public.mcp_uso t) y where x like '%${k.chiave}%';`);
  assert.equal(dovunque, 0);
  const m = await rpc(env, a.tok, "mcp_chiavi_mie", {});
  assert.equal(m.d.abilitato, true);
  assert.equal(m.d.chiavi.length, 1);
  assert.deepEqual(Object.keys(m.d.chiavi[0]).sort(), ["aggiunte", "condivisione", "creata_il", "id", "nome", "palco", "prefisso", "revocata_il", "scrittura", "usata_il"]);
  assert.ok(!JSON.stringify(m.d).includes(k.chiave) && !JSON.stringify(m.d).includes(rigaOgg.impronta), "né la chiave né l'impronta nell'elenco");
});

run("0101: al massimo 5 chiavi attive; revocandone una se ne può creare un'altra; B non revoca le chiavi di A", async () => {
  const a = await account("mcp-a2", s); await abilita(a.uid);
  const b = await account("mcp-b2", s); await abilita(b.uid);
  const ks = [];
  for (let i = 0; i < 5; i++) ks.push(await chiave(a, "k" + i));
  const sesta = await rpc(env, a.tok, "mcp_chiave_crea", { p_nome: "sesta" });
  assert.deepEqual([sesta.d.ok, sesta.d.errore], [false, "troppe_chiavi"]);
  const altrui = await rpc(env, b.tok, "mcp_chiave_revoca", { p_id: ks[0].id });
  assert.equal(altrui.d.ok, false, "B non revoca la chiave di A");
  assert.equal((await crea(ks[0].chiave)).d.ok, true, "la chiave di A funziona ancora");
  assert.equal((await rpc(env, a.tok, "mcp_chiave_revoca", { p_id: ks[0].id })).d.ok, true);
  assert.equal((await rpc(env, a.tok, "mcp_chiave_revoca", { p_id: ks[0].id })).d.ok, false, "già revocata");
  assert.equal((await rpc(env, a.tok, "mcp_chiave_crea", { p_nome: "dopo" })).d.ok, true);
});

run("0101: la chiave di A crea il progetto nell'account di A, mai in quello di B, qualunque cosa dica il documento", async () => {
  const a = await account("mcp-a3", s); await abilita(a.uid);
  const b = await account("mcp-b3", s); await abilita(b.uid);
  const ka = await chiave(a);
  const veleno = doc({ user_id: b.uid, userId: b.uid, owner: b.uid });
  veleno.variants[0].state.user_id = b.uid;
  const r = await crea(ka.chiave, "Quartetto", veleno);
  assert.equal(r.d.ok, true, JSON.stringify(r.d));
  const p = await sql(`select row_to_json(p) from public.stageplot_projects p where p.id = '${r.d.id}';`);
  assert.equal(p.user_id, a.uid, "il proprietario è quello della chiave");
  assert.equal(p.title, "Quartetto");
  assert.equal(p.data._doc, 1);
  assert.equal(p.data.variants[0].state._generatore, "mcp", "il marcatore del generatore sopravvive");
  assert.equal(p.deleted_at, null);
  const daA = await rest(env, a.tok, "stageplot_projects?select=id&id=eq." + r.d.id);
  assert.equal(daA.d.length, 1, "A lo vede");
  const daB = await rest(env, b.tok, "stageplot_projects?select=id&id=eq." + r.d.id);
  assert.equal(daB.d.length, 0, "B non lo vede");
  const inB = await sql(`select count(*) from public.stageplot_projects where user_id = '${b.uid}';`);
  assert.equal(inB, 0, "nessun progetto è nato nell'account di B");
});

run("0101: chiavi sbagliate, inventate o con la forma giusta ma sconosciuta non entrano", async () => {
  for (const c of [null, "", "x", "spk_corta", "ABC_" + "a".repeat(64), "spk_" + "0".repeat(64), "spk_" + "a".repeat(400)]) {
    const r = await crea(c);
    assert.equal(r.d.ok, false, String(c).slice(0, 20));
    assert.equal(r.d.errore, "chiave_non_valida", String(c).slice(0, 20) + " " + JSON.stringify(r.d));
  }
});

run("0101: una chiave revocata viene rifiutata; così una chiave il cui account non è più abilitato", async () => {
  const a = await account("mcp-a4", s); await abilita(a.uid);
  const k1 = await chiave(a, "da revocare");
  const k2 = await chiave(a, "da disabilitare");
  assert.equal((await crea(k1.chiave)).d.ok, true);
  await rpc(env, a.tok, "mcp_chiave_revoca", { p_id: k1.id });
  const dopo = await crea(k1.chiave);
  assert.deepEqual([dopo.d.ok, dopo.d.errore], [false, "chiave_non_valida"], "chiave revocata");
  const n0 = await sql(`select count(*) from public.stageplot_projects where user_id = '${a.uid}';`);
  assert.equal((await crea(k2.chiave)).d.ok, true);
  await psql(`delete from public.mcp_abilitati where user_id = '${a.uid}';`);
  const fuori = await crea(k2.chiave);
  assert.deepEqual([fuori.d.ok, fuori.d.errore], [false, "chiave_non_valida"], "account non più abilitato");
  assert.equal(await sql(`select count(*) from public.stageplot_projects where user_id = '${a.uid}';`), n0 + 1, "nessun progetto in più dopo i rifiuti");
});

run("0101: titolo e documento: controllo minimo (tipo, scene, dimensione); la richiesta rifiutata conta nella frequenza", async () => {
  const a = await account("mcp-a5", s); await abilita(a.uid);
  const k = await chiave(a);
  const casi = [
    ["titolo_non_valido", "", doc()], ["titolo_non_valido", "   ", doc()], ["titolo_non_valido", "x".repeat(121), doc()], ["titolo_non_valido", "a\u0007b", doc()],
    ["documento_non_valido", "ok", null], ["documento_non_valido", "ok", [1]], ["documento_non_valido", "ok", doc({ _doc: 2 })],
    ["documento_non_valido", "ok", { _doc: 1 }], ["documento_non_valido", "ok", doc({ variants: [] })], ["documento_non_valido", "ok", doc({ variants: "x" })],
    ["documento_non_valido", "ok", doc({ variants: Array.from({ length: 21 }, (_, i) => ({ id: "v" + i, name: "n", state: {} })) })],
    ["documento_troppo_grande", "ok", doc({ grosso: "x".repeat(2 * 1024 * 1024 + 10) })],
  ];
  for (const [att, t, d] of casi) {
    const r = await crea(k.chiave, t, d);
    assert.equal(r.d.errore, att, `${att}: ${JSON.stringify(r.d)}`);
  }
  assert.equal(await sql(`select count(*) from public.stageplot_projects where user_id = '${a.uid}';`), 0, "nessun progetto creato");
  const conta = await sql(`select coalesce(sum(n), 0) from public.mcp_uso where chiave_id = '${k.id}';`);
  assert.equal(conta, casi.length, "anche le richieste rifiutate sono contate");
  assert.equal((await crea(k.chiave, "venti scene", doc({ variants: Array.from({ length: 20 }, (_, i) => ({ id: "v" + i, name: "n" + i, state: {} })) }))).d.ok, true, "20 scene vanno bene");
});

run("0101: tetto di 500 progetti per account, ricontrollato nella RPC (il trigger scatta solo per authenticated)", async () => {
  const a = await account("mcp-a6", s); await abilita(a.uid);
  const k = await chiave(a);
  await psql(`insert into public.stageplot_projects (user_id, title, data) select '${a.uid}', 'p' || g, '{"_doc":1}'::jsonb from generate_series(1, 499) g;`);
  assert.equal((await crea(k.chiave, "il cinquecentesimo")).d.ok, true);
  const r = await crea(k.chiave, "il 501");
  assert.deepEqual([r.d.ok, r.d.errore], [false, "troppi_progetti"]);
  await psql(`update public.stageplot_projects set deleted_at = now() where user_id = '${a.uid}' and title = 'p1';`);
  assert.equal((await crea(k.chiave, "dopo il Cestino")).d.ok, true, "i progetti nel Cestino non contano");
});

run("0101: frequenza: oltre 60 richieste al minuto e oltre 2000 nelle ultime 24 ore la chiave viene fermata", async () => {
  const a = await account("mcp-a7", s); await abilita(a.uid);
  const k = await chiave(a);
  // nella stessa transazione now() non cambia: nessun rischio di scavalcare il minuto
  const q = await psql(`begin;
    insert into public.mcp_uso (chiave_id, minuto, n) values ('${k.id}', date_trunc('minute', now()), 59);
    select public.mcp_crea_progetto('${k.chiave}', 'sessantesima', '${JSON.stringify(doc())}'::jsonb)->>'ok';
    select public.mcp_crea_progetto('${k.chiave}', 'sessantunesima', '${JSON.stringify(doc())}'::jsonb)->>'errore';
    rollback;`);
  assert.equal(q.code, 0, q.err);
  assert.deepEqual(q.out.trim().split("\n").filter((l) => l && !/^(BEGIN|INSERT|ROLLBACK)/.test(l)), ["true", "troppe_richieste"]);
  const g = await psql(`begin;
    insert into public.mcp_uso (chiave_id, minuto, n) values ('${k.id}', now() - interval '3 hours', 1999);
    select public.mcp_crea_progetto('${k.chiave}', 'ok', '${JSON.stringify(doc())}'::jsonb)->>'ok';
    select public.mcp_crea_progetto('${k.chiave}', 'oltre', '${JSON.stringify(doc())}'::jsonb)->>'errore';
    rollback;`);
  assert.equal(g.code, 0, g.err);
  assert.deepEqual(g.out.trim().split("\n").filter((l) => l && !/^(BEGIN|INSERT|ROLLBACK)/.test(l)), ["true", "troppe_richieste"], "tetto giornaliero (1999 + 1 = 2000 passa, la successiva è la 2001ª)");
  // la richiesta normale, dopo, passa
  assert.equal((await crea(k.chiave)).d.ok, true);
});

run("0101: `usata_il` si aggiorna quando la chiave viene usata", async () => {
  const a = await account("mcp-a8", s); await abilita(a.uid);
  const k = await chiave(a);
  assert.equal(await sql(`select to_json(usata_il is null) from public.mcp_chiavi where id = '${k.id}';`), true);
  await crea(k.chiave);
  assert.equal(await sql(`select to_json(usata_il is not null) from public.mcp_chiavi where id = '${k.id}';`), true);
});

run("0101/0102/0104: le funzioni hanno search_path fisso e sono security definer; l'anonimo esegue solo le quattro dell'agente (0113: + dati_render; 0114: + render_conta; 0115: + link_vivo e le tre del Worker); authenticated solo la gestione delle chiavi e le 7 del token OAuth; i punti d'ingresso e i corpi `_per` nessuno", async () => {
  const r = await sql(`select json_agg(json_build_object('f', p.proname, 'def', p.prosecdef, 'sp', coalesce(p.proconfig::text, ''), 'anon', has_function_privilege('anon', p.oid, 'execute'),
      'auth', has_function_privilege('authenticated', p.oid, 'execute'), 'public', has_function_privilege('public', p.oid, 'execute')) order by p.proname)
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'mcp\\_%';`);
  const SCHEDA = ["leggi", "aggiorna", "nota", "cronologia", "ripristina", "cerca"];   // 0116: la scheda evento, in due vie (chiave e token OAuth)
  const SPAZIO = ["leggi", "modifica"];   // spazi dedicati (scaletta e organico), stesse due vie
  assert.deepEqual(r.map((x) => x.f), ["mcp_cestina_per", "mcp_cestina_progetto", "mcp_chiave_apri", "mcp_chiave_crea", "mcp_chiave_permessi_imposta", "mcp_chiave_revoca", "mcp_chiavi_mie", "mcp_crea_per", "mcp_crea_progetto", "mcp_dati_render", "mcp_dati_render_per", "mcp_elenco", "mcp_elenco_per", "mcp_elenco_voce", "mcp_imposta_segreto", "mcp_leggi", "mcp_leggi_per", "mcp_link_vivo", "mcp_link_vivo_codice", "mcp_link_vivo_conta", "mcp_link_vivo_dati", "mcp_link_vivo_per", "mcp_link_vivo_pulisci", "mcp_link_vivo_rilascia", "mcp_link_vivo_risolvi", "mcp_link_vivo_scena", "mcp_link_vivo_stato", "mcp_render_conta", "mcp_render_conta_per", "mcp_render_conta_vivo", "mcp_render_rendi", "mcp_render_rendi_ricevuta",
    "mcp_utente_abilitato", "mcp_utente_apri", "mcp_utente_cestina_progetto", "mcp_utente_crea", "mcp_utente_dati_render", "mcp_utente_elenco", "mcp_utente_leggi", "mcp_utente_link_vivo", "mcp_utente_render_conta", "mcp_utente_render_rendi", "mcp_vivo_segreto_ok",
    "mcp_controlla_evento", "mcp_utente_controlla_evento", "mcp_permesso", "mcp_permessi_imposta", "mcp_permessi_mie", "mcp_peso_chiave", "mcp_peso_utente", "mcp_prossimi_eventi", "mcp_uid_app", "mcp_utente_prossimi_eventi", "mcp_palco_cronologia", "mcp_utente_palco_cronologia", "mcp_palco_leggi", "mcp_palco_scrivi", "mcp_palco_ripristina", "mcp_utente_palco_leggi", "mcp_utente_palco_scrivi", "mcp_utente_palco_ripristina", "mcp_palco_leggi_per", "mcp_palco_scrivi_per", "mcp_palco_ripristina_per",
    "mcp_palco_annulla", "mcp_palco_annulla_per", "mcp_utente_palco_annulla", "mcp_palco_esportata", "mcp_palco_esportata_per", "mcp_utente_palco_esportata",   // 0149
    "mcp_palco_stato", "mcp_palco_stato_per", "mcp_utente_palco_stato",   // 0150
    ...SCHEDA.map((n) => "mcp_scheda_" + n), ...SCHEDA.map((n) => "mcp_utente_scheda_" + n), ...SPAZIO.map((n) => "mcp_spazio_" + n), ...SPAZIO.map((n) => "mcp_utente_spazio_" + n)].sort());
  const agente = ["mcp_cestina_progetto", "mcp_crea_progetto", "mcp_elenco", "mcp_prossimi_eventi", "mcp_controlla_evento", "mcp_palco_cronologia", "mcp_palco_leggi", "mcp_palco_scrivi", "mcp_palco_ripristina", "mcp_palco_annulla", "mcp_palco_esportata", "mcp_palco_stato", "mcp_leggi", "mcp_dati_render", "mcp_render_conta", "mcp_link_vivo", "mcp_link_vivo_stato", "mcp_link_vivo_dati", "mcp_link_vivo_conta", "mcp_link_vivo_rilascia", "mcp_render_rendi", ...SCHEDA.map((n) => "mcp_scheda_" + n), ...SPAZIO.map((n) => "mcp_spazio_" + n)];   // 0113: + mcp_dati_render (disegno); 0114: + mcp_render_conta (quote); 0115: + mcp_link_vivo (chiave) e le tre del Worker (anon + segreto); 0121: + mcp_prossimi_eventi (chiave); la via del token `mcp_utente_prossimi_eventi` sta con le altre `utente`; i corpi `pe_*` non iniziano per `mcp_` e restano solo a service_role
  const soloAnon = ["mcp_link_vivo_stato", "mcp_link_vivo_dati", "mcp_link_vivo_conta", "mcp_link_vivo_rilascia"];   // 0115: il Worker le chiama con la chiave anon; mai authenticated
  // nessuno li esegue: i punti d'ingresso e i corpi che ricevono l'account già verificato (un `p_uid` dall'API sarebbe una porta aperta)
  const interne = ["mcp_cestina_per", "mcp_chiave_apri", "mcp_utente_apri", "mcp_crea_per", "mcp_elenco_per", "mcp_elenco_voce", "mcp_leggi_per", "mcp_dati_render_per", "mcp_render_conta_per", "mcp_imposta_segreto", "mcp_link_vivo_codice", "mcp_link_vivo_per", "mcp_link_vivo_pulisci", "mcp_link_vivo_risolvi", "mcp_link_vivo_scena", "mcp_render_conta_vivo", "mcp_render_rendi_ricevuta", "mcp_vivo_segreto_ok", "mcp_permesso", "mcp_uid_app", "mcp_peso_chiave", "mcp_peso_utente", "mcp_palco_leggi_per", "mcp_palco_scrivi_per", "mcp_palco_ripristina_per", "mcp_palco_annulla_per", "mcp_palco_esportata_per", "mcp_palco_stato_per"];   // 0113, 0114, 0115
  for (const x of r) {
    assert.equal(x.def, true, x.f + " security definer");
    assert.match(x.sp, /search_path/, x.f + " search_path fisso");
    assert.equal(x.public, false, x.f + " non è di PUBLIC");
    assert.equal(x.auth, !interne.includes(x.f) && !soloAnon.includes(x.f), x.f + " per authenticated");
    assert.equal(x.anon, agente.includes(x.f), x.f + " anon");
  }
});

/* ───────────────────────────────────────────────────────────────────────────── lotto 2 (migrazione 0102) */
const elenco = (chiave, cerca = null) => rpc(env, env.ANON_KEY, "mcp_elenco", { p_chiave: chiave, p_cerca: cerca });
const leggi = (chiave, id) => rpc(env, env.ANON_KEY, "mcp_leggi", { p_chiave: chiave, p_id: id });
const conteggio = (k) => sql(`select coalesce(sum(n), 0) from public.mcp_uso where chiave_id = '${k.id}';`);
async function progettoDi(uid, titolo, data = doc()) {
  const r = await psql(`insert into public.stageplot_projects (user_id, title, data) values ('${uid}', $t$${titolo}$t$, $d$${JSON.stringify(data)}$d$::jsonb) returning id;`);
  assert.equal(r.code, 0, r.err);
  return r.out.trim().split("\n")[0].trim();
}
const item = (id, extra = {}) => ({ id, type: "vlnpost", x: 100, y: 200, rot: 90, w: 50, d: 60, label: "Violino " + id, ...extra });

run("0102 D1: una chiave scaduta non entra (crea, elenco, leggi); senza scadenza o con scadenza futura sì", async () => {
  const a = await account("mcp-d1", s); await abilita(a.uid);
  const k = await chiave(a);
  const pid = await progettoDi(a.uid, "Per la scadenza");
  assert.equal((await crea(k.chiave)).d.ok, true, "senza scadenza");
  await psql(`update public.mcp_chiavi set scade_il = now() + interval '1 day' where id = '${k.id}';`);
  assert.equal((await crea(k.chiave)).d.ok, true, "scadenza futura: crea");
  assert.equal((await elenco(k.chiave)).d.ok, true, "scadenza futura: elenco");
  assert.equal((await leggi(k.chiave, pid)).d.ok, true, "scadenza futura: leggi");
  await psql(`update public.mcp_chiavi set scade_il = now() - interval '1 second' where id = '${k.id}';`);
  for (const [nome, r] of [["crea", await crea(k.chiave)], ["elenco", await elenco(k.chiave)], ["leggi", await leggi(k.chiave, pid)]]) {
    assert.deepEqual([r.d.ok, r.d.errore], [false, "chiave_non_valida"], "scaduta: " + nome);
  }
  const m = await rpc(env, a.tok, "mcp_chiavi_mie", {});
  assert.ok(!JSON.stringify(m.d).includes("scade_il"), "nessuna interfaccia: l'elenco delle chiavi non cambia");
});

run("0102 D4: `_v` che non è un intero da 1 a 99 (D5) → documento_non_valido, e la richiesta resta contata (nessuna eccezione, nessuna transazione annullata)", async () => {
  const a = await account("mcp-d4", s); await abilita(a.uid);
  const k = await chiave(a);
  const cattivi = ["cinque", "5.5", 5.5, true, null, [5], { n: 5 }, 12345, -1, 0, 100, 9999, 1e3 + 0.1, "7", 99999999999];
  let n = 0;
  for (const v of cattivi) {
    const r = await crea(k.chiave, "Con _v storto", doc({ _v: v }));
    n++;
    assert.deepEqual([r.d.ok, r.d.errore], [false, "documento_non_valido"], "_v = " + JSON.stringify(v) + " → " + JSON.stringify(r.d));
  }
  assert.equal(await conteggio(k), n, "ogni richiesta rifiutata è contata in mcp_uso");
  assert.equal(await sql(`select count(*) from public.stageplot_projects where user_id = '${a.uid}';`), 0);
  for (const v of [1, 5, 99]) assert.equal((await crea(k.chiave, "ok " + v, doc({ _v: v }))).d.ok, true, "_v = " + v);
  const senza = doc(); delete senza._v;
  const rs = await crea(k.chiave, "senza _v", senza);
  assert.equal(rs.d.ok, true, "senza `_v` si usa 5 come prima");
  assert.equal(await sql(`select schema_version from public.stageplot_projects where id = '${rs.d.id}';`), 5);
});

run("0102: elenco: solo i progetti vivi di chi ha la chiave, non il Cestino, non quelli di B; la ricerca è testo semplice; al massimo 50", async () => {
  const a = await account("mcp-e1", s); await abilita(a.uid);
  const b = await account("mcp-e2", s); await abilita(b.uid);
  const ka = await chiave(a);
  const p1 = await progettoDi(a.uid, "Quartetto di prova");
  const p2 = await progettoDi(a.uid, "Orchestra 100% sinfonica");
  const p3 = await progettoDi(a.uid, "Orchestra 100x sinfonica");
  const cestino = await progettoDi(a.uid, "Nel Cestino");
  await psql(`update public.stageplot_projects set deleted_at = now() where id = '${cestino}';`);
  const dib = await progettoDi(b.uid, "Progetto di B");
  const r = await elenco(ka.chiave);
  assert.equal(r.d.ok, true, JSON.stringify(r.d));
  const ids = r.d.progetti.map((x) => x.id).sort();
  assert.deepEqual(ids, [p1, p2, p3].sort(), "solo i vivi di A");
  assert.ok(!ids.includes(cestino) && !ids.includes(dib));
  assert.equal(r.d.totale, 3);
  assert.deepEqual(Object.keys(r.d.progetti[0]).sort(), ["aggiornato_il", "bloccato", "creato_il", "ha_scheda", "id", "titolo"]);
  const c1 = await elenco(ka.chiave, "quartetto");
  assert.deepEqual(c1.d.progetti.map((x) => x.id), [p1], "ricerca senza distinzione di maiuscole");
  const c2 = await elenco(ka.chiave, "100%");
  assert.deepEqual(c2.d.progetti.map((x) => x.id), [p2], "il % della ricerca non è un jolly");
  const c3 = await elenco(ka.chiave, "100_");
  assert.equal(c3.d.progetti.length, 0, "il _ della ricerca non è un jolly");
  assert.equal((await elenco(ka.chiave, "Progetto di B")).d.progetti.length, 0, "i progetti di B non si trovano nemmeno cercandoli");
  await psql(`insert into public.stageplot_projects (user_id, title, data) select '${a.uid}', 'massa ' || g, '{"_doc":1}'::jsonb from generate_series(1, 60) g;`);
  const molti = await elenco(ka.chiave);
  assert.equal(molti.d.progetti.length, 50, "al massimo 50");
  assert.equal(molti.d.totale, 63, "il totale dice quanti sono davvero");
  const date = molti.d.progetti.map((x) => x.aggiornato_il);
  assert.deepEqual(date, [...date].sort().reverse(), "dal più recente");
});

run("0102: leggi: campi del progetto e degli elementi; mai share_token, contatti, pdfHeader, note, planimetria, luogo, canali", async () => {
  const a = await account("mcp-l1", s); await abilita(a.uid);
  const ka = await chiave(a);
  const d = doc();
  const st = d.variants[0].state;
  st.items = [item("i1", { sedia: true, leggio: false, nota: "NOTA-SEGRETA", contatto: "CONTATTO-SEGRETO", extra: { x: 1 } }), item("i2", { type: "astamic", label: "Mic" })];
  Object.assign(st, { luogo: "LUOGO-SEGRETO", pdfHeader: { cliente: "PDFHEADER-SEGRETO" }, notes: "NOTE-SEGRETE", planimetria: { pdf: "PLANIMETRIA-SEGRETA" },
    contacts: [{ nome: "CONTATTO-SEGRETO" }], inputs: [{ nome: "CANALE-SEGRETO" }], titolo: "TITOLO-STATO" });
  d.contatti = "CONTATTI-DOC-SEGRETI";
  const pid = await progettoDi(a.uid, "Progetto da leggere", d);
  await psql(`update public.stageplot_projects set share_token = 'TOKEN-CONDIVISIONE-SEGRETO', thumbnail = 'MINIATURA-SEGRETA' where id = '${pid}';`);
  const r = await leggi(ka.chiave, pid);
  assert.equal(r.d.ok, true, JSON.stringify(r.d));
  const tutto = JSON.stringify(r.d);
  for (const veleno of ["SEGRET", "TOKEN", "share_token", "pdfHeader", "planimetria", "contatt", "thumbnail", "MINIATURA", "TITOLO-STATO"]) {
    assert.ok(!tutto.toLowerCase().includes(veleno.toLowerCase()), "non deve uscire: " + veleno);
  }
  assert.deepEqual(Object.keys(r.d).sort(), ["aggiornato_il", "attiva", "bloccato", "id", "ok", "scene", "titolo", "versione_palco"]);
  assert.equal(r.d.id, pid); assert.equal(r.d.titolo, "Progetto da leggere"); assert.equal(r.d.bloccato, false);
  assert.equal(r.d.scene.length, 1);
  const sc = r.d.scene[0];
  assert.deepEqual([sc.id, sc.nome, sc.palco, sc.elementi_totali], ["v1", "Scena 1", { w: 1000, d: 800 }, 2]);
  assert.deepEqual(sc.elementi[0], { id: "i1", tipo: "vlnpost", etichetta: "Violino i1", x: 100, y: 200, rot: 90, w: 50, d: 60, sedia: true, leggio: false });
  assert.equal(sc.elementi[1].tipo, "astamic");
});

run("0102: leggi: il progetto di B, uno nel Cestino e uno inesistente rispondono tutti `non_trovato`", async () => {
  const a = await account("mcp-l2", s); await abilita(a.uid);
  const b = await account("mcp-l3", s); await abilita(b.uid);
  const ka = await chiave(a);
  const dib = await progettoDi(b.uid, "Segreto di B");
  const cest = await progettoDi(a.uid, "Cestinato");
  await psql(`update public.stageplot_projects set deleted_at = now() where id = '${cest}';`);
  const vivo = await progettoDi(a.uid, "Vivo");
  assert.equal((await leggi(ka.chiave, vivo)).d.ok, true);
  const esiti = [await leggi(ka.chiave, dib), await leggi(ka.chiave, cest), await leggi(ka.chiave, "00000000-0000-4000-8000-000000000000")];
  for (const r of esiti) assert.deepEqual(r.d, { ok: false, errore: "non_trovato" });
  assert.ok(!JSON.stringify(esiti).includes("Segreto"));
});

run("0102: leggi: documento vecchio (stato nudo), campi di tipo sbagliato e testi lunghi non fanno eccezioni; 300 elementi al massimo, 20 scene", async () => {
  const a = await account("mcp-l4", s); await abilita(a.uid);
  const ka = await chiave(a);
  const nudo = await progettoDi(a.uid, "Vecchio", { _v: 3, stage: { w: 900, d: 700 }, items: [item("n1")] });
  const rn = await leggi(ka.chiave, nudo);
  assert.equal(rn.d.ok, true, JSON.stringify(rn.d));
  assert.deepEqual([rn.d.scene.length, rn.d.scene[0].palco, rn.d.scene[0].elementi[0].id], [1, { w: 900, d: 700 }, "n1"]);
  const strano = await progettoDi(a.uid, "Strano", { _doc: 1, variants: [{ id: 7, name: 5, state: { stage: "x", items: [1, "a", null, { id: {}, type: 5, label: 7, x: "1", y: [2], rot: null, w: true, sedia: "si" }] } }, "x", 5] });
  const rs = await leggi(ka.chiave, strano);
  assert.equal(rs.d.ok, true, JSON.stringify(rs.d));
  assert.match(rs.d.scene[0].versione_scena, /^[0-9a-f]{12}$/, "E1: la versione della scena c'è anche sui documenti strani");
  assert.deepEqual(rs.d.scene.map(({ versione_scena, ...resto }) => resto), [{ id: "7", stato: "bozza", esportata: false, elementi_totali: 1, elementi: [{}] }], "i campi di tipo sbagliato spariscono, nessun errore");
  const lunghi = await progettoDi(a.uid, "T".repeat(100), { _doc: 1, variants: [{ id: "x".repeat(200), name: "n".repeat(300), state: { items: [item("e", { label: "L".repeat(500), type: "t".repeat(500) })] } }] });
  const rl = await leggi(ka.chiave, lunghi);
  const sl = rl.d.scene[0];
  assert.deepEqual([sl.id.length, sl.nome.length, sl.elementi[0].etichetta.length, sl.elementi[0].tipo.length], [40, 80, 80, 60]);
  const tanti = await progettoDi(a.uid, "Tanti", { _doc: 1, variants: Array.from({ length: 20 }, (_, i) => ({ id: "v" + i, name: "s" + i, state: { items: i === 0 ? Array.from({ length: 450 }, (_, j) => item("e" + j)) : [] } })) });
  const rt = await leggi(ka.chiave, tanti);
  assert.equal(rt.d.scene.length, 20);
  assert.deepEqual([rt.d.scene[0].elementi.length, rt.d.scene[0].elementi_totali], [300, 450], "300 elementi, ma il totale dice la verità");
  assert.equal(rt.d.scene[0].elementi[299].id, "e299", "i primi 300, nell'ordine del documento");
});

run("0102: chiave revocata, inventata o di un account non più abilitato non vede l'elenco né legge; ogni richiesta conta nella frequenza", async () => {
  const a = await account("mcp-l5", s); await abilita(a.uid);
  const k1 = await chiave(a, "da revocare"), k2 = await chiave(a, "da disabilitare"), k3 = await chiave(a, "per i limiti");
  const pid = await progettoDi(a.uid, "Mio");
  assert.equal((await elenco(k1.chiave)).d.ok, true);
  await rpc(env, a.tok, "mcp_chiave_revoca", { p_id: k1.id });
  for (const r of [await elenco(k1.chiave), await leggi(k1.chiave, pid)]) assert.deepEqual([r.d.ok, r.d.errore], [false, "chiave_non_valida"], "revocata");
  for (const c of [null, "", "spk_corta", "spk_" + "0".repeat(64)]) {
    for (const r of [await elenco(c), await leggi(c, pid)]) assert.deepEqual([r.d.ok, r.d.errore], [false, "chiave_non_valida"], String(c));
  }
  await psql(`delete from public.mcp_abilitati where user_id = '${a.uid}';`);
  for (const r of [await elenco(k2.chiave), await leggi(k2.chiave, pid)]) assert.deepEqual([r.d.ok, r.d.errore], [false, "chiave_non_valida"], "non più abilitato");
  await abilita(a.uid);
  await elenco(k3.chiave); await leggi(k3.chiave, pid); await leggi(k3.chiave, "00000000-0000-4000-8000-000000000000");
  assert.equal(await conteggio(k3), 3, "elenco, lettura e lettura non trovata sono tutte contate");
  // 58 già usate nel minuto: elenco = 59ª (passa), lettura = 60ª (passa, errore vuoto), elenco = 61ª (fermata)
  const q = await psql(`begin;
    insert into public.mcp_uso (chiave_id, minuto, n) values ('${k3.id}', date_trunc('minute', now()), 58) on conflict (chiave_id, minuto) do update set n = 58;
    select public.mcp_elenco('${k3.chiave}')->>'ok';
    select coalesce(public.mcp_leggi('${k3.chiave}', '${pid}')->>'errore', 'nessuno');
    select public.mcp_elenco('${k3.chiave}')->>'errore';
    rollback;`);
  assert.equal(q.code, 0, q.err);
  assert.deepEqual(q.out.trim().split("\n").filter((l) => l && !/^(BEGIN|INSERT|ROLLBACK)/.test(l)), ["true", "nessuno", "troppe_richieste"], "60 al minuto anche per elenco e lettura");
});

/* O1 (22/12/2026): l'ingresso con TOKEN UTENTE (OAuth). La Edge Function scrive come l'utente con la sola chiave pubblica del sito: qui si prova,
   con un token vero dell'API locale, ciò su cui si appoggia — la RLS e il trigger dei 500 progetti — e la lettura di `mcp_abilitati` (l'account
   abilitato vede la propria riga, gli altri niente). Il resto (firma, client_id, sessione) è in `_shared/mcp-oauth.test.ts`.
   O3 (0104): questi due test restano per la SESSIONE normale dell'app (stessa tabella, stessa RLS). Un token OAuth non scrive più così: il cancello
   gli nega ogni tabella e passa solo dalle RPC `mcp_utente_*` (prove in `rls-difese-oauth.test.mjs`). */
run("O1 (sessione normale): come l'utente (RLS) si scrive solo a proprio nome; un altro account è rifiutato; B non vede ciò che crea A", async () => {
  const a = await account("mcp-o1a", s), b = await account("mcp-o1b", s);
  const mio = await rest(env, a.tok, "stageplot_projects?select=id,updated_at", { method: "POST", body: { user_id: a.uid, schema_version: 5, title: "Via OAuth", data: doc() }, prefer: "return=representation" });
  assert.ok(mio.ok, JSON.stringify(mio.d));
  assert.equal(typeof mio.d[0].id, "string");
  const altrui = await rest(env, a.tok, "stageplot_projects", { method: "POST", body: { user_id: b.uid, schema_version: 5, title: "Nel conto di B", data: doc() } });
  assert.ok(!altrui.ok, "A non scrive nell'account di B");
  assert.equal(altrui.d.code, "42501", "rifiutato dalla RLS: " + JSON.stringify(altrui.d));
  const visti = await rest(env, b.tok, "stageplot_projects?select=id&title=eq.Via%20OAuth");
  assert.deepEqual(visti.d, [], "B non vede il progetto di A");
  const n = await sql(`select count(*) from public.stageplot_projects where user_id = '${b.uid}';`);
  assert.equal(n, 0);
});

run("O1 (sessione normale): il tetto dei 500 progetti scatta (54000) e l'abilitazione si legge solo sulla propria riga", async () => {
  const q = await account("mcp-o1q", s);
  const r = await psql(`insert into public.stageplot_projects (user_id, title, data)
    select '${q.uid}', 'p' || g, '${JSON.stringify(doc())}'::jsonb from generate_series(1, 500) g;`);
  assert.equal(r.code, 0, r.err);
  const oltre = await rest(env, q.tok, "stageplot_projects", { method: "POST", body: { user_id: q.uid, schema_version: 5, title: "Il 501°", data: doc() } });
  assert.ok(!oltre.ok);
  assert.equal(oltre.d.code, "54000", JSON.stringify(oltre.d));
  // abilitazione: chi è in mcp_abilitati vede la propria riga; chi non c'è non vede niente (e non vede quella degli altri)
  const c = await account("mcp-o1c", s); await abilita(c.uid);
  const sua = await rest(env, c.tok, `mcp_abilitati?select=user_id&user_id=eq.${c.uid}`);
  assert.deepEqual(sua.d.map((x) => x.user_id), [c.uid]);
  const altra = await rest(env, q.tok, `mcp_abilitati?select=user_id&user_id=eq.${c.uid}`);
  assert.deepEqual(altra.d, [], "un account non abilitato non vede le righe degli altri");
});

/* ───────────────────────────────────────────────────────────────────────────── L1 (migrazione 0111): scena attiva */
run("0111: leggi: `attiva` e `alternativa` escono per il titolare; forma sbagliata o scena assente → null; B non legge `attiva` del progetto di A", async () => {
  const a = await account("mcp-s1", s); await abilita(a.uid);
  const b = await account("mcp-s2", s); await abilita(b.uid);
  const ka = await chiave(a), kb = await chiave(b);
  const dati = (active) => ({ active, variants: [
    { id: "V1", name: "Prima", state: { stage: { w: 1000, d: 800 }, items: [] } },
    { id: "V2", name: "Seconda", state: { variante: "Piano B", stage: { w: 1000, d: 800 }, items: [] } },
  ] });
  const ok = await progettoDi(a.uid, "Con attiva", dati("V2"));
  const r = (await leggi(ka.chiave, ok)).d;
  assert.equal(r.ok, true);
  assert.equal(r.attiva, "V2");
  assert.equal(r.scene[1].alternativa, "Piano B");
  assert.equal(r.scene[0].alternativa, undefined);
  for (const brutta of ["../x", "v2", "V99", 7, null]) {
    const p = await progettoDi(a.uid, "Attiva brutta", dati(brutta));
    assert.equal((await leggi(ka.chiave, p)).d.attiva ?? null, null, String(brutta));
  }
  const dalAltro = (await leggi(kb.chiave, ok)).d;
  assert.deepEqual(dalAltro, { ok: false, errore: "non_trovato" });
  assert.ok(!JSON.stringify(dalAltro).includes("V2"), "B non vede la scena attiva di A");
});
