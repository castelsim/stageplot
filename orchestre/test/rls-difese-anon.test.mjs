/* «Difese anon» (migrazione 0095): l'anonimo — chiunque abbia la chiave pubblica del sito — non ha più nemmeno il permesso di
   toccare le tabelle private; il catalogo `equip_*` resta in sola lettura; le RPC delle pagine pubbliche restano chiamabili; gli
   utenti con account lavorano come prima; ogni tabella nuova che regali permessi ad `anon` fa fallire questa prova.
   Dati finti (utenti @example.invalid, prodotto «prova-difese-…»). */
import test from "node:test";
import assert from "node:assert/strict";
import { env, run, rest, rpc, psql, account, stamp } from "./_bgl.mjs";

const s = stamp();

/* una query che restituisce UN solo valore JSON (json_agg) dal Postgres locale */
async function sql(q) {
  const r = await psql(q);
  assert.equal(r.code, 0, r.err || q);
  const t = r.out.trim();
  return t ? JSON.parse(t) : null;
}

/* (0121: + `mcp_prossimi_eventi`, con la chiave, come le altre dell'agente)
   le 26 RPC pubbliche (biglietteria, inventario /i/, programma di sala, richiesta/candidatura Orchestre, server MCP): le sole
   funzioni non-trigger che `anon` può eseguire. Una nuova RPC pubblica va aggiunta qui di proposito, mai per caso.
   `mcp_crea_progetto` (0101, 21/12/2026): la chiama la Edge Function `mcp` con la sola chiave pubblica del sito, per non avere la
   service role. Non fidata di nessun parametro: la chiave `spk_…` è riconosciuta dalla sua impronta, il proprietario del progetto è
   quello della chiave, i limiti di frequenza e di numero di progetti stanno dentro. Prova: `rls-mcp.test.mjs`.
   `mcp_elenco` e `mcp_leggi` (0102, lotto 2): stesso motivo e stesse regole (chiave riconosciuta dall'impronta, revocata o scaduta = rifiutata,
   frequenza contata); leggono solo i progetti vivi del proprietario della chiave e non fanno mai uscire share_token, contatti, note, planimetria.    `mcp_dati_render` (0113, L2b): la chiama il Worker mcp.stageplot.it con la chiave `spk_…` per disegnare una scena: stesse regole (chiave riconosciuta dall'impronta, frequenza e tetto 20/h·100/g); restituisce la scena e la planimetria SOLO al Worker, mai share_token né account. Prova: `rls-mcp-render.test.mjs`.
   `mcp_render_conta` (0114, L2d): la chiama lo stesso Worker, a cache mancata e prima di aprire Chromium, per contare il disegno NUOVO nelle quote giornaliere (globale, per account, riserva); stesse regole d'ingresso (chiave riconosciuta dall'impronta, solo account abilitati); non restituisce dati, solo ok o il tipo di limite. Prova: `rls-mcp-quote.test.mjs`.    `mcp_link_vivo` (0115, L2e): la chiave personale crea, legge, revoca e rigenera i link vivi (stessa porta d'ingresso di mcp_leggi); `mcp_link_vivo_stato`, `_dati`, `_conta` le chiama SOLO il Worker mcp.stageplot.it con un segreto proprio (impronta in `mcp_segreti`): senza il segreto, qualunque sia il codice, rispondono `non_disponibile`; non danno mai contatti, orari, scaletta né share_token. Prova: `rls-mcp-link-vivo.test.mjs`. */
/* `mcp_cestina_progetto` (0143, Q7): la chiave personale sposta nel Cestino (mai elimina) un progetto SOLO se lo ha creato il connettore (colonna `creato_da_mcp`, scritta soltanto da
   `mcp_crea_per` e protetta da un trigger: non la cambia né l'editor né l'API), nelle ultime 24 ore e mai toccato dall'editor (`updated_at = created_at`); chiave riconosciuta dall'impronta,
   proprietario = quello della chiave, un id altrui o inesistente risponde `non_trovato`. Prova: `rls-mcp-cestina.test.mjs`. */
/* `mcp_palco_annulla` e `mcp_palco_esportata` (0149): con la chiave `spk_`, come le altre della porta del palco (annulla chiede il permesso `palco`; esportata registra solo il PDF fatto su un progetto proprio). Prova: `supabase/tests/palco_porta`. */
/* `mcp_palco_stato` (0150): con la chiave `spk_`, sola lettura: dice se la modifica del palco è visibile a QUESTA chiave (e i secondi nomi di un progetto proprio). Prova: `supabase/tests/palco_porta/stato.sql`. */
/* `mcp_scheda_*` (0116, scheda evento): le sei funzioni con la chiave `spk_…` (leggi, aggiorna, nota, cronologia, ripristina, cerca): la chiave è riconosciuta dall'impronta,
   il proprietario è quello della chiave, i permessi di scrittura/note sono della chiave. Prova: `rls-scheda.test.mjs`. */
const RPC_PUBBLICHE = [
  "bgl_disdici", "bgl_evento_pubblico", "bgl_mia_prenotazione", "bgl_organizzatore_pubblico", "bgl_spettacolo_pubblico",
  "inv_articolo_pubblico", "inv_elenco_pubblico", "mcp_cestina_progetto", "mcp_controlla_evento", "mcp_crea_progetto", "mcp_dati_render", "mcp_elenco", "mcp_leggi", "mcp_link_vivo", "mcp_link_vivo_conta", "mcp_link_vivo_dati", "mcp_link_vivo_rilascia", "mcp_link_vivo_stato", "mcp_palco_annulla", "mcp_palco_cronologia", "mcp_palco_esportata", "mcp_palco_leggi", "mcp_palco_ripristina", "mcp_palco_scrivi", "mcp_palco_stato", "mcp_prossimi_eventi", "mcp_render_conta", "mcp_render_rendi", "mcp_scheda_aggiorna", "mcp_scheda_cerca", "mcp_scheda_cronologia", "mcp_scheda_leggi", "mcp_scheda_nota", "mcp_scheda_ripristina", "mcp_spazio_leggi", "mcp_spazio_modifica", "orc_service_org_public", "prg_programma_pubblico",
];

/* ───────────────────────────────────────────────────────────── catalogo: i permessi veri, letti dal database */

run("0095: nessuna tabella di public, a parte il catalogo equip_*, ha permessi per anon", async () => {
  const r = await sql(`select coalesce(json_agg(c.relname order by c.relname), '[]'::json) from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r','p','v','m','f') and c.relname !~ '^equip_'
      and (has_table_privilege('anon', c.oid, 'select, insert, update, delete, truncate, references, trigger')
           or has_any_column_privilege('anon', c.oid, 'select, insert, update, references'));`);
  assert.deepEqual(r, [], "tabelle con permessi per anon: " + JSON.stringify(r) + " — chiudile con un revoke (modello: 0095) o, se devono essere pubbliche, discutine nella PR");
});

run("0095: equip_* ad anon dà solo SELECT (catalogo in sola lettura pubblica)", async () => {
  const r = await sql(`select json_agg(json_build_object('t', table_name, 'p', privilege_type) order by table_name, privilege_type)
    from information_schema.role_table_grants where table_schema = 'public' and table_name like 'equip\\_%' and grantee = 'anon';`);
  assert.ok(r && r.length >= 6, "le tabelle equip_* devono restare leggibili: " + JSON.stringify(r));
  assert.deepEqual([...new Set(r.map((x) => x.p))], ["SELECT"], "solo SELECT: " + JSON.stringify(r));
});

run("0095: una tabella creata ORA da migrazione non parte con i permessi di anon (permessi predefiniti)", async () => {
  const nome = "zz_prova_difese_anon_" + s;
  /* crea, legge i permessi e butta via: tutto in una sola sessione psql (come il ruolo postgres che applica le migrazioni) */
  const q = await psql(`create table public.${nome} (id int);\nselect json_build_object('anon', has_table_privilege('anon', 'public.${nome}', 'select, insert, update, delete, truncate, references, trigger'));\ndrop table public.${nome};\n`);
  assert.equal(q.code, 0, q.err);
  const j = JSON.parse(q.out.split("\n").filter((x) => x.startsWith("{")).pop());
  assert.equal(j.anon, false, "anon non deve avere permessi sulla tabella nuova");
});

run("0095: anon esegue solo le RPC pubbliche dell'elenco (nessuna altra funzione non-trigger)", async () => {
  const r = await sql(`select coalesce(json_agg(p.proname order by p.proname), '[]'::json) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    join pg_type t on t.oid = p.prorettype
    where n.nspname = 'public' and p.prokind = 'f' and t.typname not in ('trigger', 'event_trigger') and has_function_privilege('anon', p.oid, 'execute')
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e');`);
  assert.deepEqual(r, RPC_PUBBLICHE, "RPC eseguibili da anon: " + JSON.stringify(r));
});

run("0095: le funzioni trigger stageplot_guard_active_consultation_project e rls_auto_enable non sono eseguibili da anon, authenticated né PUBLIC", async () => {
  const r = await sql(`select coalesce(json_agg(json_build_object('f', p.proname, 'anon', has_function_privilege('anon', p.oid, 'execute'),
      'auth', has_function_privilege('authenticated', p.oid, 'execute'), 'public', coalesce(p.proacl::text, '') ~ '(^\\{|,)=X')), '[]'::json)
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('stageplot_guard_active_consultation_project', 'rls_auto_enable');`);
  assert.ok(r.some((x) => x.f === "stageplot_guard_active_consultation_project"), "la funzione deve esistere");
  for (const x of r) assert.deepEqual([x.anon, x.auth, x.public], [false, false, false], x.f + ": " + JSON.stringify(x));
});

run("0095: nessuna funzione di public senza search_path fisso", async () => {
  const r = await sql(`select coalesce(json_agg(p.oid::regprocedure::text order by p.proname), '[]'::json) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f' and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e');`);
  assert.deepEqual(r, [], "funzioni con search_path modificabile: " + JSON.stringify(r) + " — aggiungi `set search_path` (advisor function_search_path_mutable)");
});

/* ───────────────────────────────────────────────────── dalla porta: quello che vede chi arriva con la sola chiave pubblica */

run("0095: l'anonimo non legge nessuna tabella privata dall'API (401/403/404, mai righe)", async () => {
  const tabelle = await sql(`select json_agg(c.relname order by c.relname) from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and c.relname !~ '^equip_';`);
  assert.ok(tabelle.length > 60, "attese oltre 60 tabelle private, trovate " + tabelle.length);
  const male = [];
  for (const t of tabelle) {
    const r = await rest(env, env.ANON_KEY, t + "?select=*&limit=1");
    if (r.ok || ![401, 403, 404].includes(r.status) || Array.isArray(r.d)) male.push(t + " → " + r.status);
  }
  assert.deepEqual(male, [], "tabelle ancora aperte all'anonimo: " + male.join(", "));
});

run("0095: l'anonimo non scrive nelle tabelle di progetti, richieste, feedback e contatori", async () => {
  const U0 = "00000000-0000-0000-0000-000000000000";
  /* tabella, riga da inserire, colonna da aggiornare, filtro: colonne vere, così un rifiuto è dei permessi e non di una colonna sbagliata */
  for (const [t, ins, col, filtro] of [
    ["stageplot_projects", { user_id: U0, title: "x", data: {} }, { title: "y" }, "id=eq." + U0],
    ["stageplot_contacts", { user_id: U0, name: "x" }, { name: "y" }, "id=eq." + U0],
    ["feedback", { message: "x" }, { message: "y" }, "id=eq." + U0],
    ["uso_counters", { day: "2026-01-01", event: "x", lang: "it", device: "d", account: "a" }, { count: 5 }, "event=eq.x"],
    ["errori_counters", { day: "2026-01-01", tipo: "js_error", build: "0123456", browser: "chrome", os: "mac" }, { count: 5 }, "tipo=eq.js_error"],
    ["analytics_events", { event: "app_open", session_id: "x", props: {} }, { event: "export" }, "id=eq.0"],
    ["orc_musicians", { org_id: U0, first_name: "x", last_name: "y" }, { first_name: "z" }, "id=eq." + U0],
  ]) {
    for (const [method, path, body] of [["POST", t, ins], ["PATCH", t + "?" + filtro, col], ["DELETE", t + "?" + filtro, undefined]]) {
      const r = await rest(env, env.ANON_KEY, path, { method, body });
      assert.ok(!r.ok && [401, 403, 404].includes(r.status), `${method} ${t} da anonimo → ${r.status} ${JSON.stringify(r.d).slice(0, 140)}`);
      assert.notEqual(r.d && r.d.code, "PGRST204", `${method} ${t}: colonna sbagliata nel test, non è un rifiuto dei permessi`);
    }
  }
});

run("0095: il catalogo equip_* resta leggibile da anonimo (l'editor lo cerca senza account) ma non scrivibile", async () => {
  const id = "prova-difese-" + s;
  /* seminato con psql (ruolo postgres): in locale il service_role non ha DML sulle tabelle senza grant esplicito, in produzione sì */
  const ins = await psql(`insert into public.equip_product (id, brand, model, category) values ('${id}', 'Marca di prova', 'Modello di prova', 'microfono');`);
  assert.equal(ins.code, 0, "preparazione: " + ins.err);
  try {
    const l = await rest(env, env.ANON_KEY, "equip_product?select=id,brand,model&id=eq." + id);
    assert.ok(l.ok && l.d.length === 1 && l.d[0].model === "Modello di prova", "anon legge il catalogo: " + JSON.stringify(l.d));
    const ric = await rest(env, env.ANON_KEY, `equip_product?select=id,brand,model,category&or=(brand.ilike.%25Marca%25,model.ilike.%25Marca%25)&order=brand&limit=10`);
    assert.ok(ric.ok, "la ricerca dell'editor (or + ilike + order + limit) funziona da anonimo: " + JSON.stringify(ric.d).slice(0, 150));
    assert.ok(!(await rest(env, env.ANON_KEY, "equip_product", { method: "POST", body: { id: id + "x", brand: "x", model: "x", category: "x" } })).ok, "anon non inserisce");
    const up = await rest(env, env.ANON_KEY, "equip_product?id=eq." + id, { method: "PATCH", body: { model: "Manomesso" } });
    assert.ok(!up.ok, "anon non aggiorna: " + JSON.stringify(up.d));
    assert.ok(!(await rest(env, env.ANON_KEY, "equip_product?id=eq." + id, { method: "DELETE" })).ok, "anon non cancella");
    const dopo = await sql(`select json_agg(model) from public.equip_product where id = '${id}';`);
    assert.deepEqual(dopo, ["Modello di prova"], "il prodotto è intatto");
  } finally {
    await psql(`delete from public.equip_product where id in ('${id}', '${id}x');`);
  }
});

run("0095: le RPC delle pagine pubbliche restano chiamabili da anonimo (rispondono, non rifiutano il permesso)", async () => {
  const f = await sql(`select json_agg(json_build_object('n', p.proname, 'a', coalesce((select json_agg(u.nm) from unnest(p.proargnames, coalesce(p.proargmodes, array_fill('i'::"char", array[coalesce(array_length(p.proargnames, 1), 0)]))) as u(nm, md) where u.md in ('i', 'b', 'v')), '[]'::json)) order by p.proname)
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = any(array['${RPC_PUBBLICHE.join("','")}']);`);
  assert.equal(f.length, RPC_PUBBLICHE.length);
  for (const x of f) {
    const args = Object.fromEntries(x.a.map((nome) => [nome, "x"]));
    const r = await rpc(env, env.ANON_KEY, x.n, args);
    assert.ok(![401, 403, 404].includes(r.status), `${x.n} da anonimo → ${r.status} ${JSON.stringify(r.d).slice(0, 150)}`);
    assert.notEqual(r.d && r.d.code, "42501", x.n + ": permesso negato");
  }
});

/* ─────────────────────────────────────────────────────────────── gli utenti con account lavorano come prima */

run("0095: un utente con account crea, legge, aggiorna, blocca e cancella i suoi progetti; un altro non li vede", async () => {
  const a = await account("difa-a", s);
  const x = await account("difa-x", s);
  const p = await rest(env, a.tok, "stageplot_projects", { method: "POST", body: { user_id: a.uid, title: "Progetto di prova", data: { items: [] } } });
  assert.ok(p.ok, JSON.stringify(p.d));
  const id = p.d[0].id, prima = p.d[0].updated_at;
  assert.equal((await rest(env, a.tok, "stageplot_projects?select=id&id=eq." + id)).d.length, 1, "lo vede il proprietario");
  assert.equal((await rest(env, x.tok, "stageplot_projects?select=id&id=eq." + id)).d.length, 0, "non lo vede un estraneo (RLS intatta)");
  assert.ok(!(await rest(env, env.ANON_KEY, "stageplot_projects?select=id&id=eq." + id)).ok, "non lo vede l'anonimo");

  /* touch_updated_at() ora con search_path fisso: il trigger scatta ancora */
  const up = await rest(env, a.tok, "stageplot_projects?id=eq." + id, { method: "PATCH", body: { title: "Titolo nuovo" } });
  assert.ok(up.ok && up.d.length === 1, JSON.stringify(up.d));
  assert.ok(new Date(up.d[0].updated_at) > new Date(prima), "updated_at aggiornato dal trigger: " + prima + " → " + up.d[0].updated_at);

  /* stageplot_projects_lock_guard() con search_path fisso: un progetto bloccato non si modifica */
  assert.equal((await psql(`update public.stageplot_projects set is_locked = true where id = '${id}';`)).code, 0);
  const bl = await rest(env, a.tok, "stageplot_projects?id=eq." + id, { method: "PATCH", body: { title: "Cambio su bloccato" } });
  assert.ok(!bl.ok && /locked/i.test(JSON.stringify(bl.d)), "il blocco regge: " + JSON.stringify(bl.d).slice(0, 160));
  assert.equal((await psql(`update public.stageplot_projects set is_locked = false where id = '${id}';`)).code, 0);

  /* la cancellazione fa scattare stageplot_guard_active_consultation_project(), a cui authenticated non ha più EXECUTE:
     un trigger non controlla il permesso di chi lo fa scattare → deve riuscire lo stesso */
  const del = await rest(env, a.tok, "stageplot_projects?id=eq." + id, { method: "DELETE" });
  assert.ok(del.ok && del.d.length === 1, "cancellazione del proprio progetto: " + JSON.stringify(del.d));
});

run("0095: i trigger con search_path fisso funzionano ancora (orc_public_status e guardie)", async () => {
  const r = await sql(`select json_build_object('rifiutata', public.orc_public_status('rejected'), 'sconosciuta', public.orc_public_status('zzz'), 'colloquio', public.orc_public_status('interview_to_schedule'));`);
  assert.deepEqual(r, { rifiutata: "rejected", sconosciuta: "evaluating", colloquio: "evaluating" });
});
