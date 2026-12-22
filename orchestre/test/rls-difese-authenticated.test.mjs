/* «Difese authenticated» (migrazione 0100): chi ha un account non ha più il permesso di scrivere (o leggere) dove nessuna policy lo
   prevede; le scritture volute restano; stato e assegnatario dell'inventario solo da funzioni; progetto e contatto delle richieste ai
   tecnici sono dell'utente; date della biglietteria finite e ragionevoli; organizzatore disabilitato fuori dal pubblico; l'email delle
   segnalazioni non sopravvive all'account; nessuna funzione trigger eseguibile come RPC.
   Dati finti (utenti @example.invalid, «Teatro di prova»). Elenco fisso come in rls-difese-anon.test.mjs. */
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { env, run, stamp, fra, rest, rpc, admin, psql, dbContainer, docSala, account, abilita, progetto, paginaOrganizzatore, spettacolo, prenota } from "./_bgl.mjs";

const s = stamp();
const FILE_0100 = readFileSync(fileURLToPath(new URL("../../supabase/migrations/0100_difese_authenticated.sql", import.meta.url)), "utf8");

async function sql(q) {
  const r = await psql(q);
  assert.equal(r.code, 0, r.err || q);
  const t = r.out.trim();
  return t ? JSON.parse(t) : null;
}
/* come psql() ma senza fermarsi al primo errore: serve a contare i «permission denied» di una serie di istruzioni */
function psqlTutto(testo) {
  return new Promise((ok) => {
    const p = spawn("docker", ["exec", "-i", dbContainer(), "psql", "-U", "postgres", "-At"]);
    let out = "", err = "";
    p.stdout.on("data", (d) => { out += d; }); p.stderr.on("data", (d) => { err += d; });
    p.on("close", (code) => ok({ code, out, err }));
    p.stdin.end(testo);
  });
}



/* Una copia dello SCHEMA (non dei dati) in un database a parte: la prova «stato di produzione» concede e revoca su tutte le tabelle, e
   sul database condiviso bloccherebbe per un attimo le altre prove che creano utenti in parallelo. */
function inContenitore(args, input) {
  return new Promise((ok) => {
    const p = spawn("docker", ["exec", "-i", dbContainer(), ...args]);
    let out = "", err = "";
    p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (err += d));
    p.on("close", (code) => ok({ code, out, err }));
    p.stdin.end(input || "");
  });
}
async function copiaSchema() {
  const nome = "scratch_l2_" + s.replace(/\W/g, "").toLowerCase().slice(-8);
  const c = await inContenitore(["psql", "-U", "postgres", "-qAt", "-c", `drop database if exists ${nome}`, "-c", `create database ${nome}`]);
  assert.equal(c.code, 0, c.err);
  const d = await inContenitore(["pg_dump", "-U", "postgres", "--schema-only", "--no-owner", "--no-privileges", "-n", "public", "-n", "auth", "-n", "storage", "-n", "extensions", "postgres"]);
  assert.equal(d.code, 0, d.err.slice(0, 300));
  await inContenitore(["psql", "-U", "postgres", "-d", nome, "-q", "-At"], d.out);   /* qualche errore di estensioni è atteso e non conta */
  return nome;
}

/* Esegue dei passi COME `authenticated` (con l'uid dato) in una transazione che poi si annulla. Prima concede i permessi di serie di
   Supabase sulle tabelle indicate: il database locale non li ha su tutte (in produzione sì), e qui interessa la policy, non il grant.
   Ogni passo è [etichetta, istruzione]; risultato: { etichetta: "ok" | messaggio d'errore }. */
async function comeUtente(uid, tabelle, passi) {
  const dollaro = "$" + "x" + "$";
  const corpo = passi.map(([et, st], i) => `do ${dollaro} begin ${st}; raise notice 'R:${i}:ok'; exception when others then raise notice 'R:${i}:%', sqlerrm; end ${dollaro};`).join("\n");
  const r = await psqlTutto(`begin;\ngrant select, insert, update, delete on ${tabelle.map((t) => "public." + t).join(", ")} to authenticated;\nset local role authenticated;\n` +
    `select set_config('request.jwt.claims', '{"sub":"${uid}","role":"authenticated"}', true);\n${corpo}\nrollback;\n`);
  const out = {};
  for (const l of r.err.split("\n")) { const m = /R:(\d+):(.*)$/.exec(l); if (m) out[passi[+m[1]][0]] = m[2]; }
  assert.equal(Object.keys(out).length, passi.length, "esito per ogni passo: " + r.err.slice(-700));
  return out;
}

/* ───────────────────────────── l'elenco FISSO dei privilegi revocati ad `authenticated` (calcolato sul catalogo di produzione, 21/12) */
const EQUIP = ["equip_accessory", "equip_compat_rule", "equip_connection", "equip_document", "equip_product", "equip_product_document"];
const ORC_DIU = ["orc_application_events", "orc_audit_log", "orc_client_request_slots", "orc_client_requests", "orc_instruments",
  "orc_invitation_dates", "orc_invitation_events", "orc_invitations", "orc_matching_results", "orc_matching_rulesets", "orc_matching_runs",
  "orc_memberships", "orc_musician_invites", "orc_quote_lines", "orc_quotes", "orc_role_candidates", "orc_skills", "orc_slot_events",
  "orc_staffing_slots", "orc_stageplot_links", "orc_team_members", "orc_teams"];
const REVOCATI = [];   // [tabella, privilegio]
const rev = (tabelle, privs) => { for (const t of tabelle) for (const p of privs) REVOCATI.push([t, p]); };
rev(["analytics_events"], ["SELECT", "UPDATE", "DELETE"]);
rev(EQUIP, ["INSERT", "UPDATE", "DELETE"]);
rev(["feedback", "uso_counters"], ["SELECT", "INSERT", "UPDATE", "DELETE"]);
rev(ORC_DIU, ["INSERT", "UPDATE", "DELETE"]);
rev(["orc_applications", "orc_organizations", "orc_profiles"], ["INSERT", "DELETE"]);
rev(["orc_files"], ["UPDATE"]);
rev(["sp_request_events"], ["UPDATE", "DELETE"]);

/* ───────────────────────────────────────────────────────────── catalogo: i permessi veri, letti dal database */

run("0100: l'elenco fisso conta 104 privilegi tolti ad authenticated, e nessuno è rimasto", async () => {
  assert.equal(REVOCATI.length, 104, "l'elenco fisso deve restare di 104 voci (aggiornalo di proposito)");
  const rimasti = await sql(`select coalesce(json_agg(t.nome || ':' || t.priv), '[]'::json) from (values ${REVOCATI.map(([t, p]) => `('${t}', '${p}')`).join(",")}) t(nome, priv)
    where has_table_privilege('authenticated', ('public.' || t.nome)::regclass, t.priv);`);
  assert.deepEqual(rimasti, [], "privilegi ancora concessi ad authenticated: " + JSON.stringify(rimasti));
});

/* O3 (0104): ogni tabella ha anche una policy RESTRICTIVE `o3_oauth_nega` (per i token OAuth). Una RESTRICTIVE non concede niente, solo restringe: qui «ha una policy» vuol dire
   una policy PERMISSIVE, altrimenti la restrittiva coprirebbe ogni permesso e queste prove non fermerebbero più un grant lasciato senza policy. */
run("0100: nessun (tabella, privilegio) resta ad authenticated senza una policy di quel comando", async () => {
  const r = await sql(`select coalesce(json_agg(c.relname || ':' || p.priv order by c.relname, p.priv), '[]'::json)
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) p(priv)
    where n.nspname = 'public' and c.relkind in ('r', 'p') and has_table_privilege('authenticated', c.oid, p.priv)
      and not exists (select 1 from pg_policies pl where pl.schemaname = 'public' and pl.tablename = c.relname and pl.permissive = 'PERMISSIVE' and pl.cmd in ('ALL', p.priv)
                      and pl.roles && array['authenticated', 'public']::name[]);`);
  assert.deepEqual(r, [], "authenticated ha ancora permessi senza policy: " + JSON.stringify(r) + " — revocali (modello: 0100) o scrivi la policy");
});

run("0100: nessuna tabella di public ha MAINTAIN, TRUNCATE, REFERENCES o TRIGGER per authenticated", async () => {
  const r = await sql(`select coalesce(json_agg(c.relname order by c.relname), '[]'::json) from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') and has_table_privilege('authenticated', c.oid, 'MAINTAIN, TRUNCATE, REFERENCES, TRIGGER');`);
  assert.deepEqual(r, [], JSON.stringify(r));
});

run("0100: una tabella creata ORA da migrazione non parte con INSERT/UPDATE/DELETE per authenticated (permessi predefiniti)", async () => {
  const nome = "zz_prova_difese_auth_" + s;
  const q = await psql(`create table public.${nome} (id int);\nselect json_build_object('scrive', has_table_privilege('authenticated', 'public.${nome}', 'insert, update, delete, maintain'),
    'legge', has_table_privilege('authenticated', 'public.${nome}', 'select'));\ndrop table public.${nome};\n`);
  assert.equal(q.code, 0, q.err);
  const j = JSON.parse(q.out.split("\n").filter((x) => x.startsWith("{")).pop());
  assert.equal(j.scrive, false, "authenticated non deve poter scrivere sulla tabella nuova senza un grant esplicito");
});

run("0100: una scrittura (o lettura) per ogni voce dell'elenco → «permission denied», eseguita come authenticated", async () => {
  const tab = [...new Set(REVOCATI.map(([t]) => t))];
  const colonne = await sql(`select json_object_agg(table_name, col) from (select table_name, min(column_name) col from information_schema.columns
    where table_schema = 'public' and table_name in (${tab.map((t) => `'${t}'`).join(",")}) group by 1) x;`);
  const istruzioni = REVOCATI.map(([t, p]) => ({
    SELECT: `select 1 from public.${t} limit 1;`,
    INSERT: `insert into public.${t} default values;`,
    UPDATE: `update public.${t} set "${colonne[t]}" = "${colonne[t]}" where false;`,
    DELETE: `delete from public.${t} where false;`,
  }[p]));
  const r = await psqlTutto(`set role authenticated;\nselect set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000aa","role":"authenticated"}', false);\n${istruzioni.join("\n")}\n`);
  const errori = r.err.split("\n").filter((l) => /ERROR/.test(l));
  assert.equal(errori.length, REVOCATI.length, "un errore per voce: " + errori.length + " su " + REVOCATI.length + "\n" + r.err.slice(0, 600));
  REVOCATI.forEach(([t, p], i) => assert.match(errori[i], new RegExp(`permission denied for table ${t}$`), `${p} su ${t}: ${errori[i]}`));
});

run("0100: dall'API un utente con account riceve 403 sulle tabelle chiuse; resta la scrittura permessa di analytics_events", async () => {
  const a = await account("dau-a", s);
  for (const [metodo, percorso, body] of [
    ["POST", "equip_product", { id: "prova-" + s, brand: "x", model: "x", category: "x" }],
    ["POST", "feedback", { message: "x" }],
    ["GET", "feedback?select=id&limit=1"],
    ["GET", "uso_counters?select=*&limit=1"],
    ["GET", "analytics_events?select=id&limit=1"],
    ["PATCH", "orc_instruments?code=eq.x", { name: "y" }],
    ["DELETE", "orc_audit_log?id=eq.0"],
  ]) {
    const r = await rest(env, a.tok, percorso, { method: metodo, body });
    assert.ok(!r.ok && r.status === 403, `${metodo} ${percorso} da authenticated → ${r.status} ${JSON.stringify(r.d).slice(0, 140)}`);
    assert.equal(r.d && r.d.code, "42501", `${metodo} ${percorso}: ${JSON.stringify(r.d).slice(0, 140)}`);
  }
  /* come fa l'editor (sb.from("analytics_events").insert(rec)): senza SELECT sulla tabella l'inserimento permesso deve riuscire lo stesso */
  const ins = await rest(env, a.tok, "analytics_events", { method: "POST", prefer: "return=minimal",
    body: { event: "app_open", user_id: a.uid, session_id: "prova-" + s, props: { logged: true } } });
  assert.ok(ins.ok, "analytics_events: l'INSERT con policy deve restare: " + ins.status + " " + JSON.stringify(ins.d).slice(0, 160));
});

run("0100 (stato di produzione simulato): con i permessi di serie di Supabase, la migrazione toglie solo ciò che non ha policy, due volte di fila", async () => {
  /* Il database locale non ha i permessi di serie di `authenticated` su tutte le tabelle (la produzione sì): qui li si concede a tutte, si
     applica il file 0100 (due volte: è idempotente) e si guarda il risultato; poi ROLLBACK, nessuna traccia per le altre prove. */
  const lista = REVOCATI.map(([t, p]) => `('${t}', '${p}')`).join(",");
  const q = `begin;
grant select, insert, update, delete, maintain on all tables in schema public to authenticated;
-- la 0100 gira in produzione PRIMA della 0104: si tolgono le policy restrittive di O3 dalla copia, altrimenti la rete di sicurezza della 0100 (che conta ogni policy) non revocherebbe le tabelle senza policy di scrittura
do $o3$ declare r record; begin
  for r in select schemaname, tablename from pg_policies where policyname = 'o3_oauth_nega' and schemaname = 'public' loop
    execute format('drop policy o3_oauth_nega on %I.%I', r.schemaname, r.tablename);
  end loop;
end $o3$;
create temp table prima as select c.relname t, p.priv, has_table_privilege('authenticated', c.oid, p.priv) ha,
  exists (select 1 from pg_policies pl where pl.schemaname = 'public' and pl.tablename = c.relname and pl.permissive = 'PERMISSIVE' and pl.cmd in ('ALL', p.priv)
          and pl.roles && array['authenticated', 'public']::name[]) pol
  from pg_class c join pg_namespace n on n.oid = c.relnamespace cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) p(priv)
  where n.nspname = 'public' and c.relkind in ('r', 'p');
${FILE_0100}
${FILE_0100}
select json_build_object(
  'fissi_rimasti', (select coalesce(json_agg(t.nome || ':' || t.priv), '[]'::json) from (values ${lista}) t(nome, priv) where has_table_privilege('authenticated', ('public.' || t.nome)::regclass, t.priv)),
  'senza_policy', (select coalesce(json_agg(c.relname || ':' || p.priv), '[]'::json) from pg_class c join pg_namespace n on n.oid = c.relnamespace
      cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) p(priv)
      where n.nspname = 'public' and c.relkind in ('r', 'p') and has_table_privilege('authenticated', c.oid, p.priv)
        and not exists (select 1 from pg_policies pl where pl.schemaname = 'public' and pl.tablename = c.relname and pl.permissive = 'PERMISSIVE' and pl.cmd in ('ALL', p.priv) and pl.roles && array['authenticated', 'public']::name[])),
  'persi_con_policy', (select coalesce(json_agg(pr.t || ':' || pr.priv), '[]'::json) from prima pr join pg_class c on c.relname = pr.t and c.relnamespace = 'public'::regnamespace
      where pr.ha and pr.pol and not has_table_privilege('authenticated', c.oid, pr.priv)),
  'revocati_n', (select count(*) from prima pr join pg_class c on c.relname = pr.t and c.relnamespace = 'public'::regnamespace where pr.ha and not has_table_privilege('authenticated', c.oid, pr.priv)),
  'maintain', (select coalesce(json_agg(c.relname), '[]'::json) from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and has_table_privilege('authenticated', c.oid, 'MAINTAIN')),
  'editor_resta', (select json_agg(t.nome || ':' || t.priv) from (values ('stageplot_contacts', 'INSERT'), ('stageplot_contacts', 'DELETE'), ('stageplot_projects', 'UPDATE'), ('sp_requests', 'INSERT'),
      ('analytics_events', 'INSERT'), ('equip_product', 'SELECT'), ('orc_organizations', 'UPDATE'), ('orc_files', 'INSERT'), ('orc_files', 'DELETE'), ('inv_articoli', 'DELETE'), ('sp_request_events', 'INSERT')) t(nome, priv)
      where not has_table_privilege('authenticated', ('public.' || t.nome)::regclass, t.priv)));
rollback;`;
  const nome = await copiaSchema();
  let r;
  try { r = await inContenitore(["psql", "-U", "postgres", "-d", nome, "-At", "-v", "ON_ERROR_STOP=1"], q); }
  finally { await inContenitore(["psql", "-U", "postgres", "-qAt", "-c", `drop database if exists ${nome} with (force)`]); }
  assert.equal(r.code, 0, r.err.slice(-700));
  const j = JSON.parse(r.out.split("\n").filter((x) => x.startsWith("{")).pop());
  assert.deepEqual(j.fissi_rimasti, [], "ancora concessi: " + JSON.stringify(j.fissi_rimasti));
  assert.deepEqual(j.senza_policy, [], "restano senza policy: " + JSON.stringify(j.senza_policy));
  assert.deepEqual(j.persi_con_policy, [], "tolti per sbaglio (hanno una policy): " + JSON.stringify(j.persi_con_policy));
  assert.ok(j.revocati_n >= 104, "almeno i 104 dell'elenco fisso: " + j.revocati_n);
  assert.deepEqual(j.maintain, [], "MAINTAIN rimasto: " + JSON.stringify(j.maintain));
  assert.equal(j.editor_resta, null, "scritture volute rimaste? mancano: " + JSON.stringify(j.editor_resta));
});

run("0100: le scritture volute dell'editor restano (progetti)", async () => {
  const a = await account("dau-b", s);
  const p = await rest(env, a.tok, "stageplot_projects", { method: "POST", body: { user_id: a.uid, title: "Prova", data: { items: [] } } });
  assert.ok(p.ok, JSON.stringify(p.d));
  assert.ok((await rest(env, a.tok, "stageplot_projects?id=eq." + p.d[0].id, { method: "PATCH", body: { title: "Titolo nuovo" } })).ok);
  assert.ok((await rest(env, a.tok, "stageplot_projects?id=eq." + p.d[0].id, { method: "DELETE" })).ok);
});

/* ───────────────────────────────────────────────────────────────────────── B14 — sp_requests */

run("B14: una richiesta ai tecnici può puntare solo a un progetto e a un contatto dell'utente", async () => {
  const a = await account("spr-a", s), x = await account("spr-x", s);
  const mioProg = await progetto(a, { items: [] }, "Mio"), altrui = await progetto(x, { items: [] }, "Altrui");
  /* i contatti si seminano come postgres (in locale authenticated non ha il grant di serie su stageplot_contacts) */
  const mioC = await sql(`with i as (insert into public.stageplot_contacts (user_id, name) values ('${a.uid}', 'Mio contatto') returning id) select to_json(id) from i;`);
  const altruiC = await sql(`with i as (insert into public.stageplot_contacts (user_id, name) values ('${x.uid}', 'Contatto altrui') returning id) select to_json(id) from i;`);
  const h = (n) => n.repeat(64);
  const ins = (h1, proj, cont) => `insert into public.sp_requests (user_id, project_id, contact_id, token_hash) values ('${a.uid}', '${proj}', ${cont ? `'${cont}'` : "null"}, '${h1}')`;
  const r = await comeUtente(a.uid, ["sp_requests", "stageplot_projects", "stageplot_contacts"], [
    ["proprio", ins(h("a"), mioProg, null)],
    ["proprio_con_contatto", ins(h("b"), mioProg, mioC)],
    ["progetto_altrui", ins(h("c"), altrui, null)],
    ["contatto_altrui", ins(h("d"), mioProg, altruiC)],
    ["sposta_su_progetto_altrui", `update public.sp_requests set project_id = '${altrui}' where token_hash = '${h("a")}'`],
    ["update_normale", `update public.sp_requests set status = 'sent' where token_hash = '${h("a")}'; if not found then raise exception 'nessuna riga'; end if`],
  ]);
  assert.equal(r.proprio, "ok", JSON.stringify(r));
  assert.equal(r.proprio_con_contatto, "ok", JSON.stringify(r));
  for (const k of ["progetto_altrui", "contatto_altrui"]) assert.match(r[k], /row-level security/, k + ": " + r[k]);
  assert.match(r.sposta_su_progetto_altrui, /row-level security/, r.sposta_su_progetto_altrui);
  assert.equal(r.update_normale, "ok", "un UPDATE normale resta possibile: " + r.update_normale);
});

/* ───────────────────────────────────────────────────────────────────────── B5 — pro_link_chk */

run("B5: il link del professionista rifiuta virgolette, apici, < e >; un https normale passa", async () => {
  const c = "9900" + (Date.now() % 90 + 10);
  await sql(`insert into public.geo_comuni (istat, nome, provincia, regione, lat, lng) values ('${c}', 'Comune di prova', 'ZZ', 'Regione di prova', 45.5, 12.0) on conflict (istat) do nothing;`).catch(() => {});
  const scheda = (uid, link) => ({ user_id: uid, nome_mostrato: "Prova Link", ruoli: ["fonico_sala"], comune_istat: c, raggio_km: 100, maggiorenne: true, consenso_versione: "2026-12-bozza", link });
  const veri = await sql(`select json_agg(link) from (values ('https://esempio.example.invalid/a?b=1'), ('https://x.example.invalid/pagina')) v(link);`);
  assert.equal(veri.length, 2);
  await sql(`update public.pro_config set raccolta_aperta = true where id;`).catch(() => {});   /* 0105: di serie la raccolta è spenta e il trigger rifiuta ogni creazione */
  const a = await account("prolink", s);
  const r0 = await rest(env, a.tok, "pro_profili", { method: "POST", body: scheda(a.uid, 'https://x.example.invalid/a"onmouseover="x') });
  assert.ok(!r0.ok && /pro_link_chk|23514/.test(JSON.stringify(r0.d)), "virgolette: " + JSON.stringify(r0.d).slice(0, 160));
  for (const male of ["https://x.example.invalid/<b>", "https://x.example.invalid/'a", "https://x.example.invalid/a>", "https://x.example.invalid/a b"]) {
    const r = await rest(env, a.tok, "pro_profili", { method: "POST", body: scheda(a.uid, male) });
    assert.ok(!r.ok && /pro_link_chk|23514/.test(JSON.stringify(r.d)), male + " → " + JSON.stringify(r.d).slice(0, 160));
  }
  const buono = await rest(env, a.tok, "pro_profili", { method: "POST", body: scheda(a.uid, "https://x.example.invalid/pagina?q=1&r=2") });
  assert.ok(buono.ok, "link normale: " + JSON.stringify(buono.d).slice(0, 200));
  await sql(`delete from public.pro_profili where user_id = '${a.uid}'; delete from public.geo_comuni where istat = '${c}'; update public.pro_config set raccolta_aperta = false where id;`).catch(() => {});
});

/* ───────────────────────────────────────────────────────────────────────── B9 — bgl_ts */

run("B9: bgl_ts rifiuta infinity e le date fuori da [oggi − 1 anno, oggi + 5 anni]; le date normali passano", async () => {
  const r = await sql(`select json_build_object(
    'inf', public.bgl_ts('infinity'), 'meno_inf', public.bgl_ts('-infinity'), 'lontana', public.bgl_ts('2100-01-01T20:00:00Z'),
    'antica', public.bgl_ts('2000-01-01T20:00:00Z'), 'vuota', public.bgl_ts(''), 'sporca', public.bgl_ts('non una data'),
    'tra_3_giorni', public.bgl_ts((now() + interval '3 days')::text) is not null, 'tra_4_anni', public.bgl_ts((now() + interval '4 years')::text) is not null,
    'ieri', public.bgl_ts((now() - interval '1 day')::text) is not null);`);
  assert.deepEqual(r, { inf: null, meno_inf: null, lontana: null, antica: null, vuota: null, sporca: null, tra_3_giorni: true, tra_4_anni: true, ieri: true });
});

run("B9: un organizzatore non può creare uno spettacolo con data infinita o lontana (dati_non_validi)", async () => {
  const o = await account("bgl9", s, { abilitato: true });
  const prog = await progetto(o, docSala());
  await paginaOrganizzatore(o, "teatro-b9-" + s.slice(-6));
  for (const inizio of ["infinity", "2100-01-01T20:00:00Z", "-infinity"]) {
    const r = await spettacolo(o, prog, { inizio });
    assert.equal(r.d.ok, false, inizio + ": " + JSON.stringify(r.d));
    assert.equal(r.d.errore, "dati_non_validi", inizio);
    assert.equal(r.d.campo, "inizio");
  }
  const bene = await spettacolo(o, prog, { inizio: fra(48) });
  assert.equal(bene.d.ok, true, JSON.stringify(bene.d));
});

/* ───────────────────────────────────────────────────────────────────────── B10 — organizzatore non più abilitato */

run("B10: togliendo l'abilitazione, pagina evento e programma spariscono dal pubblico e non si prenota più; chi ha già prenotato vede e disdice", async () => {
  const o = await account("bgl10", s, { abilitato: true });
  const prog = await progetto(o, docSala());
  await paginaOrganizzatore(o, "teatro-b10-" + s.slice(-6));
  const ev = (await spettacolo(o, prog, { pubblicato: true })).d;
  assert.equal(ev.ok, true, JSON.stringify(ev));
  const slugProg = "prog-b10-" + s.slice(-8);
  const pr = await rpc(env, o.tok, "prg_salva", { p_slug: slugProg, p_dati: { v: 1, titolo: "Programma di prova" }, p_pubblicato: true });
  assert.equal(pr.d.ok, true, JSON.stringify(pr.d));
  const prima = await prenota(ev.slug, ["Platea|A|1"]);
  assert.equal(prima.d.ok, true, JSON.stringify(prima.d));
  assert.equal((await rpc(env, env.ANON_KEY, "bgl_evento_pubblico", { p_slug: ev.slug })).d.ok, true, "con l'abilitazione la pagina c'è");
  assert.ok((await rpc(env, env.ANON_KEY, "prg_programma_pubblico", { p_slug: slugProg })).d, "con l'abilitazione il programma c'è");

  await abilita(o.uid, false);
  const d = await rpc(env, env.ANON_KEY, "bgl_evento_pubblico", { p_slug: ev.slug });
  assert.deepEqual([d.d.ok, d.d.errore], [false, "evento_inesistente"], JSON.stringify(d.d));
  assert.equal((await rpc(env, env.ANON_KEY, "prg_programma_pubblico", { p_slug: slugProg })).d, null, "il programma non è più pubblico");
  const nuova = await prenota(ev.slug, ["Platea|A|2"]);
  assert.ok(!nuova.d || nuova.d.ok !== true, "nessuna nuova prenotazione: " + JSON.stringify(nuova.d).slice(0, 160));
  /* chi aveva già prenotato conserva la sua prenotazione */
  const mia = await rpc(env, env.ANON_KEY, "bgl_mia_prenotazione", { p_slug: ev.slug, p_token: prima.d.token });
  assert.equal(mia.d.ok, true, JSON.stringify(mia.d));
  const disd = await rpc(env, env.ANON_KEY, "bgl_disdici", { p_slug: ev.slug, p_token: prima.d.token });
  assert.equal(disd.d.ok, true, JSON.stringify(disd.d));
  await abilita(o.uid, true);
  assert.equal((await rpc(env, env.ANON_KEY, "bgl_evento_pubblico", { p_slug: ev.slug })).d.ok, true, "riabilitato: la pagina torna");
});

/* ───────────────────────────────────────────────────────────────────────── B20 — inventario */

run("B20: un membro non cambia stato, assegnatario e date con un UPDATE diretto; modello e note sì; inv_stato_imposta e inv_movimento funzionano", async () => {
  const p = await account("inv-p", s), m = await account("inv-m", s), x = await account("inv-x", s);
  const slug = "prova-b20-" + s.slice(0, 18);
  const c = await rpc(env, p.tok, "inv_crea", { p_nome: "Ente di prova", p_slug: slug });
  assert.ok(c.d.ok, JSON.stringify(c.d));
  const INV = c.d.id;
  assert.ok((await rpc(env, p.tok, "inv_tipo_salva", { p_inv: INV, p_prefisso: "TAS", p_singolare: "Tastiera", p_plurale: "tastiere" })).d.ok);
  assert.ok((await rpc(env, p.tok, "inv_aggiungi", { p_inv: INV, p_prefisso: "TAS", p_qta: 2, p_modello: "Modello", p_stato: "in_sede", p_note: "" })).d.ok);
  assert.ok((await rpc(env, p.tok, "inv_membro_aggiungi", { p_inv: INV, p_email: m.email })).d.ok, "il membro è dentro");
  const riga = (await rest(env, m.tok, "inv_articoli?select=id,codice,stato&inventario_id=eq." + INV + "&order=numero")).d;
  assert.equal(riga.length, 2);
  const [uno, due] = riga;

  /* UPDATE diretto: le quattro colonne sono chiuse (42501), anche per il proprietario */
  for (const t of [p.tok, m.tok]) for (const body of [{ stato: "smarrito" }, { assegnato_a: "Chi vuole" }, { data_consegna: "2026-12-01" }, { data_rientro: "2026-12-02" }]) {
    const r = await rest(env, t, "inv_articoli?id=eq." + uno.id, { method: "PATCH", body });
    assert.ok(!r.ok && r.d && r.d.code === "42501", JSON.stringify(body) + " → " + r.status + " " + JSON.stringify(r.d).slice(0, 140));
  }
  /* modello e note restano scrivibili dai membri */
  const ok = await rest(env, m.tok, "inv_articoli?id=eq." + uno.id, { method: "PATCH", body: { modello: "Modello nuovo", note: "una nota", aggiornato: new Date().toISOString() } });
  assert.ok(ok.ok && ok.d.length === 1, JSON.stringify(ok.d).slice(0, 160));
  assert.equal((await sql(`select json_agg(stato) from public.inv_articoli where id = '${uno.id}';`))[0], "in_sede", "lo stato è invariato");

  /* inv_stato_imposta: solo membri, solo «in_sede» e «dismesso», solo se non assegnato */
  const imp = (tok, cod, st) => rpc(env, tok, "inv_stato_imposta", { p_slug: slug, p_codice: cod, p_stato: st });
  assert.equal((await imp(m.tok, uno.codice, "dismesso")).d.ok, true, "dismesso da un membro");
  assert.equal((await sql(`select json_agg(stato) from public.inv_articoli where id = '${uno.id}';`))[0], "dismesso");
  assert.equal((await imp(m.tok, uno.codice, "in_sede")).d.ok, true, "rimesso in sede");
  assert.equal((await imp(m.tok, uno.codice, "smarrito")).d.errore, "dati_non_validi", "lo smarrimento passa da inv_movimento, non da qui");
  assert.equal((await imp(m.tok, uno.codice, "a_casa")).d.errore, "dati_non_validi", "la consegna passa da inv_movimento");
  assert.equal((await imp(x.tok, uno.codice, "dismesso")).d.errore, "non_autorizzato", "un estraneo no");
  assert.equal((await imp(m.tok, "NONESISTE", "dismesso")).d.errore, "non_trovato");
  assert.ok(!(await rpc(env, env.ANON_KEY, "inv_stato_imposta", { p_slug: slug, p_codice: uno.codice, p_stato: "dismesso" })).ok, "l'anonimo non la chiama");
  /* con l'oggetto consegnato non si cambia stato da qui: prima il rientro (inv_movimento) */
  const cons = await rpc(env, m.tok, "inv_movimento", { p_slug: slug, p_codice: due.codice, p_tipo: "consegna", p_a_chi: "Mario Prova", p_data: null, p_nota: "" });
  assert.ok(cons.d.ok, JSON.stringify(cons.d));
  assert.equal((await imp(m.tok, due.codice, "dismesso")).d.errore, "gia_assegnato");
  assert.ok((await rpc(env, m.tok, "inv_movimento", { p_slug: slug, p_codice: due.codice, p_tipo: "rientro", p_a_chi: "", p_data: null, p_nota: "" })).d.ok);
  assert.equal((await imp(m.tok, due.codice, "dismesso")).d.ok, true);
});

/* ───────────────────────────────────────────────────────────────────────── B23 — feedback.user_email */

run("B23: cancellando l'account, la segnalazione resta ma la sua email si azzera; quelle già orfane sono ripulite", async () => {
  const a = await account("fb23", s);
  const id = await sql(`with i as (insert into public.feedback (message, user_id, user_email) values ('segnalazione di prova ${s}', '${a.uid}', '${a.email}') returning id) select to_json(id) from i;`);
  const prima = await sql(`select json_agg(user_email) from public.feedback where id = '${id}';`);
  assert.deepEqual(prima, [a.email]);
  assert.equal((await psql(`delete from auth.users where id = '${a.uid}';`)).code, 0);
  const dopo = await sql(`select json_agg(json_build_object('u', user_id, 'e', user_email)) from public.feedback where id = '${id}';`);
  assert.deepEqual(dopo, [{ u: null, e: null }], "la riga resta, utente e email a NULL: " + JSON.stringify(dopo));
  await psql(`delete from public.feedback where id = '${id}';`);
});

/* ───────────────────────────────────────────────────────────────────────── I11 — funzioni trigger */

run("I11: nessuna funzione trigger di public è eseguibile da anon, authenticated o PUBLIC", async () => {
  const r = await sql(`select coalesce(json_agg(p.proname order by p.proname), '[]'::json) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    join pg_type t on t.oid = p.prorettype
    where n.nspname = 'public' and p.prokind = 'f' and t.typname in ('trigger', 'event_trigger')
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
      and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute')
           or coalesce(p.proacl::text, '') ~ '(^\\{|,)=X');`);
  assert.deepEqual(r, [], "funzioni trigger ancora eseguibili: " + JSON.stringify(r));
});

run("I11: i trigger scattano ancora senza EXECUTE (progetto, richiesta, quote…)", async () => {
  const a = await account("trg", s);
  const p = await rest(env, a.tok, "stageplot_projects", { method: "POST", body: { user_id: a.uid, title: "Prova trigger", data: {} } });
  assert.ok(p.ok, JSON.stringify(p.d));
  const up = await rest(env, a.tok, "stageplot_projects?id=eq." + p.d[0].id, { method: "PATCH", body: { title: "Titolo" } });
  assert.ok(up.ok && new Date(up.d[0].updated_at) > new Date(p.d[0].updated_at), "touch_updated_at scatta");
  assert.ok((await rest(env, a.tok, "stageplot_projects?id=eq." + p.d[0].id, { method: "DELETE" })).ok, "cancellazione con la guardia attiva");
});

/* ───────────────────────────────────────────────────────────────────────── l'app inventario (senza database)
   Dopo la 0100 `stato` non si scrive più con un UPDATE diretto: l'area passa da inv_stato_imposta; l'UPDATE resta solo come ripiego
   TEMPORANEO quando la funzione non esiste ancora (pagine pubblicate prima del `db push`). */
test("B20: inventario/inv-scheda.js cambia lo stato con inv_stato_imposta; l'UPDATE diretto di stato è solo il ripiego «funzione assente»", () => {
  const src = readFileSync(fileURLToPath(new URL("../../inventario/inv-scheda.js", import.meta.url)), "utf8");
  assert.match(src, /rpc\("inv_stato_imposta"/, "l'area usa inv_stato_imposta");
  const dirette = src.match(/from\("inv_articoli"\)\.update\(\{ stato/g) || [];
  assert.equal(dirette.length, 1, "un solo UPDATE diretto di stato (il ripiego)");
  assert.match(src, /PGRST202[^\n]*from\("inv_articoli"\)\.update\(\{ stato/, "…e sta dietro il controllo «funzione non trovata»");
  const area = readFileSync(fileURLToPath(new URL("../../inventario/inv-area.js", import.meta.url)), "utf8");
  for (const col of ["assegnato_a", "data_consegna", "data_rientro"]) assert.ok(!new RegExp(`update\\([^)]*${col}`).test(area), col + ": l'area non lo scrive con un UPDATE diretto");
  assert.ok(!/salva\("stato"/.test(area), "l'area non salva lo stato con salva()");
});

/* ritocchi dei client che accompagnano la 0100 (senza database) */
test("0100: i client seguono le nuove regole (cache dell'inventario, date invariate, errore 42501 della prenotazione)", () => {
  const leggi = (r) => readFileSync(fileURLToPath(new URL("../../" + r, import.meta.url)), "utf8");
  assert.match(leggi("inventario/index.html"), /inv-scheda\.js\?v=([2-9]|\d\d)/, "inv-scheda.js ha cambiato versione (cache del browser)");
  const gst = leggi("biglietteria/gestione/gst-modulo.js");
  assert.match(gst, /delete R\.dati\.inizio/, "uno spettacolo già salvato non rimanda la data invariata (bgl_ts rifiuta le date vecchie)");
  assert.match(leggi("supabase/functions/_shared/bgl-prenota.ts"), /"42501"[\s\S]{0,260}evento_inesistente/, "42501 dal database = evento_inesistente");
});

