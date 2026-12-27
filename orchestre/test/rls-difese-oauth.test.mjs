/* O3 (migrazione 0104): un token OAuth di Supabase (claim `client_id`) non apre né tabelle né RPC, tranne quattro RPC `mcp_utente_*`.
   Due serrature, provate a parte: il CANCELLO (`pgrst.db_pre_request` → `sicurezza.oauth_cancello`, prima di ogni richiesta REST/RPC) e le policy
   RESTRICTIVE `o3_oauth_nega` su ogni tabella di `public` e su `realtime.messages`. Si prova sull'API VERA del Supabase locale: il token con
   `client_id` è firmato con il segreto locale, stesso `role`, `aud` e `sub` di una sessione, quindi l'UNICA differenza con la sessione normale è il claim.
   L'INVENTARIO (tabelle e RPC) si legge dal catalogo, non da un elenco scritto a mano: una tabella o una RPC nuova è provata da sola e, senza il
   cancello, farebbe fallire questo test. Utenti @example.invalid, dati finti. */
import test from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { env, run, stamp, account, psql, dbContainer, admin } from "./_bgl.mjs";

const s = stamp();
/* LA lista degli ammessi, scritta a mano di proposito: se `sicurezza.oauth_ammessi()` cambia senza cambiare qui (e senza la rilettura), il test è rosso. */
const AMMESSI = ["POST /rpc/mcp_utente_abilitato", "POST /rpc/mcp_utente_crea", "POST /rpc/mcp_utente_elenco", "POST /rpc/mcp_utente_leggi", "POST /rpc/mcp_utente_dati_render", "POST /rpc/mcp_utente_render_conta", "POST /rpc/mcp_utente_link_vivo",
  "POST /rpc/mcp_utente_scheda_leggi", "POST /rpc/mcp_utente_scheda_aggiorna", "POST /rpc/mcp_utente_scheda_nota", "POST /rpc/mcp_utente_scheda_cronologia", "POST /rpc/mcp_utente_scheda_ripristina", "POST /rpc/mcp_utente_scheda_cerca", "POST /rpc/mcp_utente_prossimi_eventi",
  "POST /rpc/mcp_utente_spazio_leggi", "POST /rpc/mcp_utente_spazio_modifica", "POST /rpc/mcp_utente_palco_cronologia", "POST /rpc/mcp_utente_controlla_evento", "POST /rpc/mcp_utente_render_rendi", "POST /rpc/mcp_utente_cestina_progetto",
  "POST /rpc/mcp_utente_palco_leggi", "POST /rpc/mcp_utente_palco_scrivi", "POST /rpc/mcp_utente_palco_ripristina",
  "POST /rpc/mcp_utente_palco_annulla", "POST /rpc/mcp_utente_palco_esportata", "POST /rpc/mcp_utente_palco_stato"];
const MESSAGGIO = "token_oauth_non_ammesso";
const lib = (p) => readFileSync(fileURLToPath(new URL("../../" + p, import.meta.url)), "utf8");

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
function firma(uid, extra = {}) {
  const h = b64({ alg: "HS256", typ: "JWT" }), p = b64({ role: "authenticated", aud: "authenticated", sub: uid, exp: Math.floor(Date.now() / 1000) + 900, ...extra });
  return `${h}.${p}.${createHmac("sha256", env.JWT_SECRET).update(h + "." + p).digest("base64url")}`;
}
const oauth = (uid, extra = {}) => firma(uid, { client_id: "client-finto-claude", ...extra });
/* U1 (0107): il token OAuth vero porta `session_id`, e le RPC pretendono che la sessione esista ancora in auth.sessions (revoca immediata). Qui la sessione si crea a mano. */
async function oauthViva(uid, extra = {}) {
  const sid = randomUUID();
  const r = await psql(`insert into auth.sessions (id, user_id, created_at, updated_at) values ('${sid}', '${uid}', now(), now());`);
  assert.equal(r.code, 0, r.err);
  return { tok: oauth(uid, { session_id: sid, ...extra }), sid };
}
async function api(tok, metodo, percorso, { body, h = {} } = {}) {
  const r = await fetch(env.API_URL + "/rest/v1/" + percorso, {
    method: metodo, headers: { apikey: env.ANON_KEY, Authorization: "Bearer " + tok, "Content-Type": "application/json", ...h },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const t = await r.text();
  let d = null; try { d = JSON.parse(t); } catch { /* non JSON */ }
  return { status: r.status, d, t };
}
const negato = (r) => r.status === 403 && !!r.d && r.d.code === "PT403" && r.d.message === MESSAGGIO;
const sql = async (q) => { const r = await psql(q); assert.equal(r.code, 0, r.err || q); const t = r.out.trim(); return t ? JSON.parse(t) : null; };
/* la prima riga dell'uscita (con `insert … returning` psql aggiunge poi il tag del comando) */
const primaRiga = async (q) => { const r = await psql(q); assert.equal(r.code, 0, r.err || q); return JSON.parse(r.out.trim().split("\n")[0]); };
const abilita = (uid) => psql(`insert into public.mcp_abilitati (user_id) values ('${uid}') on conflict do nothing;`);
const doc = () => ({ _doc: 1, _v: 5, active: "v1", variants: [{ id: "v1", name: "Scena 1",
  state: { _v: 5, stage: { w: 1000, d: 800, blocks: [{ x: 0, y: 0, w: 1000, d: 800 }] }, items: [{ id: "i1", type: "vlnpost", x: 100, y: 200, rot: 90, w: 50, d: 60, label: "Violino" }], inputs: [], outputs: [] } }] });
async function inParallelo(lavori, n = 8) {
  const out = []; let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < lavori.length) { const k = i++; out[k] = await lavori[k](); } }));
  return out;
}
/* come psql() ma senza fermarsi al primo errore: serve a leggere gli esiti (NOTICE) di una serie di istruzioni */
function psqlTutto(testo) {
  return new Promise((ok) => {
    const p = spawn("docker", ["exec", "-i", dbContainer(), "psql", "-U", "postgres", "-At"]);
    let out = "", err = "";
    p.stdout.on("data", (d) => { out += d; }); p.stderr.on("data", (d) => { err += d; });
    p.on("close", (code) => ok({ code, out, err }));
    p.stdin.end(testo);
  });
}
/* come psql() ma da `supabase_admin`: lo schema graphql_public non è di `postgres` */
function psqlAdmin(testo) {
  return new Promise((ok) => {
    const p = spawn("docker", ["exec", "-i", dbContainer(), "psql", "-U", "supabase_admin", "-d", "postgres", "-At", "-v", "ON_ERROR_STOP=1"]);
    let out = "", err = "";
    p.stdout.on("data", (d) => { out += d; }); p.stderr.on("data", (d) => { err += d; });
    p.on("close", (code) => ok({ code, out, err }));
    p.stdin.end(testo);
  });
}
const DOLLARO = "$" + "x" + "$";
/* Esegue dei passi COME `authenticated` (uid e claims dati) in una transazione che poi si annulla. Prima concede i permessi di serie di Supabase sulle
   tabelle indicate (il database locale non li ha su tutte, in produzione sì: qui interessa la policy, non il grant). Passo = [etichetta, istruzione sql
   che può dare un errore]; esito = "ok" o il messaggio d'errore. Se `conte` è vero l'istruzione è un `select count(*)` e l'esito è il numero. */
async function comeAuth(claims, tabelle, passi) {
  const corpo = passi.map(([, st, conte], i) => conte
    ? `do ${DOLLARO} declare n bigint; begin ${st} into n; raise notice 'R:${i}:%', n; exception when others then raise notice 'R:${i}:ERR %', sqlerrm; end ${DOLLARO};`
    : `do ${DOLLARO} begin ${st}; raise notice 'R:${i}:ok'; exception when others then raise notice 'R:${i}:ERR %', sqlerrm; end ${DOLLARO};`).join("\n");
  const r = await psqlTutto(`begin;\ngrant select, insert, update, delete on ${tabelle.map((t) => "public." + t).join(", ")} to authenticated;\nset local role authenticated;\n` +
    `select set_config('request.jwt.claims', '${JSON.stringify(claims)}', true);\n${corpo}\nrollback;\n`);
  const out = {};
  for (const l of r.err.split("\n")) { const m = /R:(\d+):(.*)$/.exec(l); if (m) out[passi[+m[1]][0]] = m[2]; }
  assert.equal(Object.keys(out).length, passi.length, "esito per ogni passo: " + r.err.slice(-800));
  return out;
}

/* ───────────────────────────────────────────────────────────────────────────── catalogo (l'inventario non è scritto a mano) */
async function inventario() {
  const tabelle = await sql(`select coalesce(json_agg(json_build_object('t', c.relname, 'col', (select a.attname from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped order by a.attnum limit 1)) order by c.relname), '[]'::json)
    from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relispartition;`);
  const rpcs = await sql(`select coalesce(json_agg(json_build_object('f', p.proname, 'args', to_json(coalesce(p.proargnames[1:p.pronargs], '{}'::text[])), 'n', p.pronargs, 'vol', p.provolatile) order by p.proname, p.oid), '[]'::json)
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace join pg_type t on t.oid = p.prorettype
    where n.nspname = 'public' and p.prokind = 'f' and t.typname not in ('trigger', 'event_trigger') and has_function_privilege('authenticated', p.oid, 'execute')
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e');`);
  return { tabelle, rpcs };
}
const ammessaF = (f) => AMMESSI.includes("POST /rpc/" + f);

run("O3 (1): con un token OAuth OGNI tabella e OGNI RPC eseguibile da authenticated è chiusa dal cancello (403 `token_oauth_non_ammesso`), tranne le 4 ammesse; con la sessione normale no", async () => {
  const a = await account("o3-inv", s);
  const tok = oauth(a.uid);
  const { tabelle, rpcs } = await inventario();
  assert.ok(tabelle.length >= 88, "tabelle di public lette dal catalogo: " + tabelle.length);
  assert.ok(rpcs.length >= 130, "RPC eseguibili da authenticated lette dal catalogo: " + rpcs.length);
  const senzaNomi = rpcs.filter((x) => x.n > 0 && x.args.length < x.n);
  const lavori = [], fallite = [];
  let prove = 0;
  const prova = (et, p) => lavori.push(async () => { prove++; const r = await p(); if (!negato(r)) fallite.push(`${et} → ${r.status} ${String(r.t).slice(0, 90)}`); });
  for (const { t, col } of tabelle) {
    prova("GET " + t, () => api(tok, "GET", `${t}?limit=1`));
    prova("POST " + t, () => api(tok, "POST", t, { body: {} }));
    prova("PATCH " + t, () => api(tok, "PATCH", `${t}?${col}=is.null`, { body: { [col]: null } }));
    prova("DELETE " + t, () => api(tok, "DELETE", `${t}?${col}=is.null`));
  }
  for (const { f, args, vol } of rpcs) {
    if (ammessaF(f)) continue;
    const nulli = Object.fromEntries(args.map((x) => [x, null]));
    prova(`POST rpc/${f}(${args.join(",")})`, () => api(tok, "POST", "rpc/" + f, { body: nulli }));
    if (vol !== "v") prova(`GET rpc/${f}(${args.join(",")})`, () => api(tok, "GET", "rpc/" + f + (args.length ? "?" + args.map((x) => x + "=").join("&") : "")));
  }
  await inParallelo(lavori);
  assert.deepEqual(fallite, [], `non chiuse dal cancello (${fallite.length} su ${prove}; RPC senza nomi degli argomenti: ${senzaNomi.length}): ` + fallite.slice(0, 12).join(" | "));
  assert.ok(prove >= tabelle.length * 4 + rpcs.length - 4, "prove eseguite: " + prove);
  // controllo: lo STESSO utente con la sessione normale (login vero) passa il cancello su un campione, quindi il rosso sopra viene dal claim e non da altro
  const pass = await api(a.tok, "GET", "stageplot_projects?limit=1");
  assert.equal(pass.status, 200, pass.t);
  const rp = await api(a.tok, "POST", "rpc/mcp_chiavi_mie", { body: {} });
  assert.ok(!negato(rp) && rp.status === 200, "sessione normale su una RPC: " + rp.status + " " + rp.t);
});

run("O3 (1b): le 4 coppie ammesse sono ammesse SOLO con il verbo giusto: GET, PUT, PATCH, DELETE sullo stesso percorso → 403", async () => {
  const a = await account("o3-verbi", s);
  const tok = oauth(a.uid);
  for (const voce of AMMESSI) {
    const perc = voce.split(" ")[1].slice(1);
    for (const m of ["GET", "PUT", "PATCH", "DELETE"]) {
      // i parametri nell'indirizzo, o PostgREST non trova la funzione (404) prima ancora del cancello
const ID = "p_id=00000000-0000-4000-8000-000000000000";
      const Q = { scheda_leggi: "?" + ID, scheda_cronologia: "?" + ID, scheda_aggiorna: "?" + ID + "&p_sezione=note&p_testo=x&p_versione=1", scheda_nota: "?" + ID + "&p_testo=x",
        scheda_ripristina: "?" + ID + "&p_revisione=1", scheda_cerca: "?p_parole=xx", palco_cronologia: "?" + ID, palco_leggi: "?" + ID, palco_scrivi: "?" + ID + "&p_scena=V1&p_versione_scena=x&p_stato=%7B%7D", palco_ripristina: "?" + ID + "&p_punto=1", palco_annulla: "?" + ID + "&p_punto=1", palco_esportata: "?" + ID, prossimi_eventi: "?p_dal=2026-12-24&p_al=2026-12-30", controlla_evento: "?p_dal=2026-12-24&p_al=2026-12-30",
        cestina_progetto: "?" + ID, render_rendi: "?p_ricevuta=00000000-0000-4000-8000-000000000000", spazio_leggi: "?" + ID + "&p_spazio=scaletta", spazio_modifica: "?" + ID + "&p_spazio=scaletta&p_operazioni=%5B%5D&p_versione=1" };
            const q = m === "GET" && /crea$/.test(perc) ? "?p_titolo=x&p_data=%7B%7D" : m === "GET" && /link_vivo$/.test(perc) ? "?p_id=00000000-0000-4000-8000-000000000000&p_azione=leggi" : m === "GET" && /(leggi|dati_render)$/.test(perc) && !/scheda|spazio/.test(perc) ? "?" + ID : m === "GET" && Q[perc.replace(/^rpc\/mcp_utente_/, "")] ? Q[perc.replace(/^rpc\/mcp_utente_/, "")] : "";
      const r = await api(tok, m, perc + q, { body: m === "GET" || m === "DELETE" ? undefined : {} });
      // GET arriva al database (le funzioni sono volatili): lì deve fermarlo il cancello. Gli altri verbi su una RPC li rifiuta già PostgREST (405) senza eseguire nulla.
      assert.ok(negato(r) || (m !== "GET" && r.status === 405 && r.d?.code === "PGRST101"), `${m} ${perc} → ${r.status} ${r.t.slice(0, 100)}`);
    }
  }
  // e un percorso quasi uguale, ma diverso, non passa
  for (const perc of ["rpc/mcp_utente_crea/", "rpc/MCP_utente_crea", "rpc/mcp_chiave_crea", "rpc/mcp_crea_progetto", "rpc/mcp_elenco", "rpc/mcp_leggi", "rpc/mcp_crea_per", "rpc/mcp_utente_apri", "rpc/orc_invite", "rpc/orc_quote_send"]) {
    const r = await api(tok, "POST", perc, { body: {} });
    assert.ok(r.status === 404 || negato(r), `${perc} → ${r.status} ${r.t.slice(0, 100)}`);   // 404: nome sbagliato, PostgREST non esegue niente
  }
  for (const perc of ["rpc/mcp_chiave_crea", "rpc/mcp_crea_progetto", "rpc/mcp_elenco", "rpc/mcp_leggi", "rpc/orc_invite", "rpc/orc_quote_send"]) {
    const r = await api(tok, "POST", perc, { body: {} });
    assert.ok(negato(r) || r.status === 404, perc);
  }
  // la radice dell'API (documento OpenAPI con tutti i nomi) e la richiesta dello schema grafico non sono ammesse
  assert.ok(negato(await api(tok, "GET", "")), "GET /rest/v1/ (OpenAPI)");
});

run("O3 (2): la lista degli ammessi nel database è ESATTAMENTE la lista fissa del test (25 voci, tutte POST /rpc/mcp_utente_*)", async () => {
  const r = await sql(`select to_json(sicurezza.oauth_ammessi());`);
  assert.deepEqual(r, AMMESSI);
  for (const v of r) assert.match(v, /^POST \/rpc\/mcp_utente_(abilitato|crea|elenco|leggi|dati_render|render_conta|render_rendi|link_vivo|prossimi_eventi|controlla_evento|cestina_progetto|palco_(cronologia|leggi|scrivi|ripristina|annulla|esportata)|spazio_(leggi|modifica)|scheda_(leggi|aggiorna|nota|cronologia|ripristina|cerca))$/);
});

run("O3 (3): catalogo — ogni tabella di public e realtime.messages ha `o3_oauth_nega` RESTRICTIVE, per ogni comando, per authenticated, con l'espressione esatta; il cancello è acceso", async () => {
  const mancanti = await sql(`select coalesce(json_agg(x.n), '[]'::json) from (
    select n.nspname || '.' || c.relname as n, c.oid from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where (n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relispartition) or (n.nspname = 'realtime' and c.relname = 'messages')) x
    where not exists (select 1 from pg_policy p where p.polrelid = x.oid and p.polname = 'o3_oauth_nega' and not p.polpermissive and p.polcmd = '*'
      and array(select rolname from pg_roles where oid = any(p.polroles)) = array['authenticated']::name[]);`);
  assert.deepEqual(mancanti, [], "senza la policy o3_oauth_nega: " + JSON.stringify(mancanti) + " — una tabella nuova la vuole (modello: 0104 § 6)");
  const strane = await sql(`select coalesce(json_agg(distinct pg_get_expr(polqual, polrelid) || ' / ' || coalesce(pg_get_expr(polwithcheck, polrelid), 'NULL')), '[]'::json)
    from pg_policy where polname = 'o3_oauth_nega';`);
  assert.equal(strane.length, 1, "un'unica espressione per tutte: " + JSON.stringify(strane));
  const e = "(NOT COALESCE((( SELECT auth.jwt() AS jwt) ? 'client_id'::text), false))";
  assert.equal(strane[0], e + " / " + e, "presenza del claim (non `->> is null`) e `select auth.jwt()` (valutato una volta per interrogazione)");
  const cfg = await sql(`select to_json(array(select c from pg_roles r, unnest(r.rolconfig) c where r.rolname = 'authenticator' and c like 'pgrst.%'));`);
  assert.deepEqual(cfg, ["pgrst.db_pre_request=sicurezza.oauth_cancello"], "il cancello è acceso");
  const f = await sql(`select json_build_object('inv', not p.prosecdef, 'sp', coalesce(p.proconfig::text, ''), 'ret', pg_get_function_result(p.oid), 'ex', has_function_privilege('anon', p.oid, 'execute') and has_function_privilege('authenticated', p.oid, 'execute') and has_function_privilege('service_role', p.oid, 'execute') and not has_function_privilege('public', p.oid, 'execute'))
    from pg_proc p where p.oid = 'sicurezza.oauth_cancello()'::regprocedure;`);
  assert.deepEqual([f.inv, f.ret, f.ex], [true, "void", true], "security invoker, void, eseguibile da anon/authenticated/service_role e non da PUBLIC");
  assert.match(f.sp, /search_path/);
  const esposto = await sql(`select to_json(has_schema_privilege('anon', 'sicurezza', 'usage') and has_schema_privilege('authenticated', 'sicurezza', 'usage'));`);
  assert.equal(esposto, true, "usage per i ruoli dell'API (serve al cancello)");
  const nonEsposto = lib("supabase/config.toml");
  assert.doesNotMatch(nonEsposto, /schemas\s*=\s*\[[^\]]*sicurezza/, "lo schema sicurezza non è fra quelli esposti");
});

run("O3 (4): SECONDA SERRATURA senza cancello — come `authenticated` (psql) con `client_id` si leggono 0 righe e non si scrive; senza `client_id` le righe ci sono", async () => {
  const a = await account("o3-lock", s);
  const p = await primaRiga(`insert into public.stageplot_projects (user_id, title, data) values ('${a.uid}', 'Serratura', '{}'::jsonb) returning json_build_object('id', id);`);
  const fix = await psql(`insert into public.stageplot_contacts (user_id, name) values ('${a.uid}', 'Serratura');
    insert into public.sp_requests (user_id, project_id, token_hash, status) values ('${a.uid}', '${p.id}', encode(sha256(convert_to('${s}', 'utf8')), 'hex'), 'created');
    insert into public.prg_programmi (slug, user_id, dati) values ('o3-${s}', '${a.uid}', '{"v":1}'::jsonb);
    insert into public.inv_inventari (user_id, nome, slug) values ('${a.uid}', 'Serratura', 'o3-${s}');`);
  assert.equal(fix.code, 0, fix.err);
  const org = await primaRiga(`insert into public.orc_organizations (name, slug, created_by) values ('Org prova', 'o3-${s}', '${a.uid}') returning json_build_object('id', id);`);
  const fix2 = await psql(`insert into public.orc_memberships (org_id, user_id, role) values ('${org.id}', '${a.uid}', 'owner');
    insert into public.orc_productions (org_id, title) values ('${org.id}', 'Produzione prova');`);
  assert.equal(fix2.code, 0, fix2.err);
  const T = ["stageplot_projects", "stageplot_contacts", "sp_requests", "prg_programmi", "inv_inventari", "orc_productions"];
  const passi = [];
  for (const t of T) passi.push([t, `select count(*) from public.${t}`, true]);
  passi.push(["ins projects", `insert into public.stageplot_projects (user_id, title, data) values ('${a.uid}', 'x', '{}'::jsonb)`]);
  passi.push(["ins contacts", `insert into public.stageplot_contacts (user_id, name) values ('${a.uid}', 'x')`]);
  passi.push(["upd projects", `with u as (update public.stageplot_projects set title = 'cambiato' where user_id = '${a.uid}' returning 1) select count(*) from u`, true]);
  passi.push(["del contacts", `with d as (delete from public.stageplot_contacts where user_id = '${a.uid}' returning 1) select count(*) from d`, true]);
  const con = await comeAuth({ sub: a.uid, role: "authenticated", aud: "authenticated", client_id: "client-finto-claude" }, T, passi);
  const senza = await comeAuth({ sub: a.uid, role: "authenticated", aud: "authenticated" }, T, passi);
  for (const t of T) {
    assert.ok(Number(senza[t]) >= 1, `${t}: la sessione normale vede le sue righe (${senza[t]})`);
    assert.equal(con[t], "0", `${t}: con client_id nessuna riga (${con[t]})`);
  }
  assert.equal(senza["ins projects"], "ok"); assert.equal(senza["ins contacts"], "ok");
  assert.ok(Number(senza["upd projects"]) >= 1 && Number(senza["del contacts"]) >= 1, "la sessione normale aggiorna e cancella le sue righe: " + JSON.stringify(senza));
  assert.match(con["ins projects"], /row-level security/, con["ins projects"]);
  assert.match(con["ins contacts"], /row-level security/, con["ins contacts"]);
  assert.equal(con["upd projects"], "0", "con client_id l'update non tocca nulla");
  assert.equal(con["del contacts"], "0", "con client_id il delete non tocca nulla");
});

/* ───────────────────────────────────────────────────────────────────────────── il cancello come funzione (psql, come authenticated) */
run("O3 (5): il cancello, caso per caso — passa chi non ha `client_id`, con `client_id` passa solo il verbo e il percorso ESATTI sullo schema public", async () => {
  const OK = "ok", NO = "ERR " + MESSAGGIO;
  const casi = [
    // [etichetta, claims (testo), metodo, percorso, headers (testo o null), atteso]
    ["nessuna claim", "", "GET", "/stageplot_projects", "{}", OK],
    ["anon", '{"role":"anon"}', "GET", "/geo_comuni", "{}", OK],
    ["sessione", '{"role":"authenticated","sub":"x"}', "POST", "/rpc/orc_invite", "{}", OK],
    ["service role", '{"role":"service_role"}', "DELETE", "/stageplot_projects", "{}", OK],
    ["client_id annidato non conta", '{"role":"authenticated","app_metadata":{"client_id":"x"}}', "POST", "/rpc/orc_invite", "{}", OK],
    ["altra chiave simile", '{"role":"authenticated","client":"x","clientid":"x","CLIENT_ID":"x"}', "POST", "/rpc/orc_invite", "{}", OK],
    ["claim che è un array", "[]", "POST", "/rpc/orc_invite", "{}", OK],
    ["claim che è una stringa JSON", '"client_id"', "POST", "/rpc/orc_invite", "{}", OK],
    ["JSON illeggibile senza client_id", "{non json", "POST", "/rpc/orc_invite", "{}", OK],
    ["JSON illeggibile con client_id: vale come OAuth (percorso non ammesso)", '{"client_id": rotto', "POST", "/rpc/orc_invite", "{}", NO],
    ["JSON illeggibile con client_id: vale come OAuth (percorso ammesso)", '{"client_id": rotto', "POST", "/rpc/mcp_utente_crea", "{}", OK],
    ["oauth, ammessa: crea", '{"role":"authenticated","client_id":"c"}', "POST", "/rpc/mcp_utente_crea", "{}", OK],
    ["oauth, ammessa: abilitato", '{"role":"authenticated","client_id":"c"}', "POST", "/rpc/mcp_utente_abilitato", '{"content-profile":"public"}', OK],
    ["oauth, ammessa: elenco con accept-profile public", '{"role":"authenticated","client_id":"c"}', "POST", "/rpc/mcp_utente_elenco", '{"accept-profile":"public"}', OK],
    ["oauth, ammessa: leggi", '{"role":"authenticated","client_id":"c"}', "POST", "/rpc/mcp_utente_leggi", "{}", OK],
    ["client_id null conta", '{"role":"authenticated","client_id":null}', "POST", "/rpc/orc_invite", "{}", NO],
    ["client_id vuoto conta", '{"role":"authenticated","client_id":""}', "POST", "/rpc/orc_invite", "{}", NO],
    ["oauth: verbo sbagliato GET", '{"client_id":"c"}', "GET", "/rpc/mcp_utente_crea", "{}", NO],
    ["oauth: verbo sbagliato PUT", '{"client_id":"c"}', "PUT", "/rpc/mcp_utente_crea", "{}", NO],
    ["oauth: verbo sbagliato PATCH", '{"client_id":"c"}', "PATCH", "/rpc/mcp_utente_leggi", "{}", NO],
    ["oauth: verbo sbagliato DELETE", '{"client_id":"c"}', "DELETE", "/rpc/mcp_utente_elenco", "{}", NO],
    ["oauth: percorso con barra finale", '{"client_id":"c"}', "POST", "/rpc/mcp_utente_crea/", "{}", NO],
    ["oauth: maiuscole", '{"client_id":"c"}', "POST", "/rpc/MCP_UTENTE_CREA", "{}", NO],
    ["oauth: con il prefisso /rest/v1", '{"client_id":"c"}', "POST", "/rest/v1/rpc/mcp_utente_crea", "{}", NO],
    ["oauth: prefisso del nome", '{"client_id":"c"}', "POST", "/rpc/mcp_utente_crea_x", "{}", NO],
    ["oauth: mcp_chiave_crea", '{"client_id":"c"}', "POST", "/rpc/mcp_chiave_crea", "{}", NO],
    ["oauth: mcp_crea_progetto", '{"client_id":"c"}', "POST", "/rpc/mcp_crea_progetto", "{}", NO],
    ["oauth: mcp_utente_apri (non ammessa)", '{"client_id":"c"}', "POST", "/rpc/mcp_utente_apri", "{}", NO],
    ["oauth: orc_invite", '{"client_id":"c"}', "POST", "/rpc/orc_invite", "{}", NO],
    ["oauth: tabella", '{"client_id":"c"}', "GET", "/stageplot_projects", "{}", NO],
    ["oauth: radice", '{"client_id":"c"}', "GET", "/", "{}", NO],
    ["oauth: ammessa ma schema graphql_public (accept)", '{"client_id":"c"}', "POST", "/rpc/mcp_utente_crea", '{"accept-profile":"graphql_public"}', NO],
    ["oauth: ammessa ma schema altro (content)", '{"client_id":"c"}', "POST", "/rpc/mcp_utente_crea", '{"content-profile":"auth"}', NO],
    ["oauth: ammessa ma intestazioni assenti", '{"client_id":"c"}', "POST", "/rpc/mcp_utente_crea", null, NO],
    ["oauth: ammessa ma intestazioni illeggibili", '{"client_id":"c"}', "POST", "/rpc/mcp_utente_crea", "non json", NO],
  ];
  const corpo = casi.map(([, cl, m, p, h], i) => `do ${DOLLARO} begin
    perform set_config('request.jwt.claims', $c$${cl}$c$, true); perform set_config('request.method', '${m}', true); perform set_config('request.path', '${p}', true);
    perform set_config('request.headers', ${h === null ? "''" : `$h$${h}$h$`}, true);
    perform sicurezza.oauth_cancello(); raise notice 'R:${i}:ok';
  exception when others then raise notice 'R:${i}:ERR %', sqlerrm; end ${DOLLARO};`).join("\n");
  const r = await psqlTutto(`begin;\nset local role authenticated;\n${corpo}\nrollback;\n`);
  const out = {};
  for (const l of r.err.split("\n")) { const m = /R:(\d+):(.*)$/.exec(l); if (m) out[+m[1]] = m[2]; }
  assert.equal(Object.keys(out).length, casi.length, "un esito per caso: " + r.err.slice(-600));
  casi.forEach(([et, , , , , atteso], i) => assert.equal(out[i], atteso, et));
  // per anon e service_role la funzione è eseguibile (PostgREST la chiama col ruolo della richiesta)
  for (const ruolo of ["anon", "service_role"]) {
    const q = await psql(`set local role ${ruolo}; select sicurezza.oauth_cancello();`);
    assert.equal(q.code, 0, ruolo + ": " + q.err);
  }
});

/* ───────────────────────────────────────────────────────────────────────────── i quattro strumenti ammessi */
const R = (tok, f, body) => api(tok, "POST", "rpc/" + f, { body });

run("O3 (6): le 4 RPC ammesse funzionano con il token OAuth e isolano gli account (A non vede B, `leggi` non fa uscire share_token, contatti, note)", async () => {
  const a = await account("o3-a", s), b = await account("o3-b", s), c = await account("o3-c", s), x = await account("o3-x", s);
  await abilita(a.uid); await abilita(b.uid);                       // c NON è in mcp_abilitati: dal 24/12 (U4) passa lo stesso, il connettore è aperto a tutti
  await psql(`insert into public.mcp_bloccati (user_id, motivo) values ('${x.uid}', 'prova');`);   // x è in elenco di blocco
  const ta = (await oauthViva(a.uid)).tok, tb = (await oauthViva(b.uid)).tok, tc = (await oauthViva(c.uid)).tok, tx = (await oauthViva(x.uid)).tok;

  assert.deepEqual([(await R(ta, "mcp_utente_abilitato", {})).d, (await R(tb, "mcp_utente_abilitato", {})).d, (await R(tc, "mcp_utente_abilitato", {})).d, (await R(tx, "mcp_utente_abilitato", {})).d],
    [true, true, true, false], "U4: passa chiunque, tranne chi è in mcp_bloccati (c non è abilitato per le chiavi ma entra con OAuth)");
  assert.equal((await R(a.tok, "mcp_utente_abilitato", {})).d, true, "la sessione normale può chiedere se è bloccata (nessun dato: è già un fatto suo)");
  const an = await R(env.ANON_KEY, "mcp_utente_abilitato", {});
  assert.ok([401, 403, 404].includes(an.status) && !an.ok, "anon non esegue: " + an.status);

  // crea: nell'account del token, qualunque cosa dica il documento
  const d = doc(); d.user_id = b.uid; d.variants[0].state.user_id = b.uid;
  const cr = await R(ta, "mcp_utente_crea", { p_titolo: "  Creato da OAuth  ", p_data: d });
  assert.equal(cr.status, 200, cr.t);
  assert.equal(cr.d.ok, true, JSON.stringify(cr.d));
  assert.equal(cr.d.titolo, "Creato da OAuth");
  const riga = await sql(`select json_build_object('u', user_id, 't', title, 'v', schema_version, 'dt', deleted_at is null, 'l', is_locked, 'sh', share_token) from public.stageplot_projects where id = '${cr.d.id}';`);
  assert.deepEqual(riga, { u: a.uid, t: "Creato da OAuth", v: 5, dt: true, l: false, sh: null });
  assert.equal(await sql(`select count(*) from public.stageplot_projects where user_id = '${b.uid}';`), 0, "niente nell'account di B");

  // elenco: solo i propri; la ricerca è testo semplice
  const crB = await R(tb, "mcp_utente_crea", { p_titolo: "Di B", p_data: doc() });
  assert.equal(crB.d.ok, true);
  const el = await R(ta, "mcp_utente_elenco", { p_cerca: null });
  assert.deepEqual([el.d.ok, el.d.totale, el.d.progetti.map((p) => p.titolo)], [true, 1, ["Creato da OAuth"]]);
  assert.deepEqual(Object.keys(el.d.progetti[0]).sort(), ["aggiornato_il", "bloccato", "creato_il", "ha_scheda", "id", "titolo"]);
  assert.equal((await R(ta, "mcp_utente_elenco", { p_cerca: "%" })).d.totale, 0, "% non è un jolly");
  assert.equal((await R(ta, "mcp_utente_elenco", { p_cerca: "OAUTH" })).d.totale, 1);
  // leggi: proiezione fissa
  await psql(`update public.stageplot_projects set share_token = 'TOKEN-CONDIVISIONE-SEGRETO', thumbnail = 'MINIATURA-SEGRETA',
    data = jsonb_set(jsonb_set(data, '{variants,0,state,pdfHeader}', '{"cliente":"PDFHEADER-SEGRETO"}'), '{variants,0,state,contacts}', '[{"nome":"CONTATTO-SEGRETO"}]') where id = '${cr.d.id}';`);
  const lg = await R(ta, "mcp_utente_leggi", { p_id: cr.d.id });
  assert.equal(lg.d.ok, true, JSON.stringify(lg.d));
  const tutto = JSON.stringify(lg.d).toLowerCase();
  for (const veleno of ["segret", "token", "share_token", "pdfheader", "contatt", "thumbnail", "miniatura"]) assert.ok(!tutto.includes(veleno), "non deve uscire: " + veleno);
  assert.deepEqual(Object.keys(lg.d).sort(), ["aggiornato_il", "attiva", "bloccato", "id", "ok", "scene", "titolo", "versione_palco"]);
  assert.equal(lg.d.scene[0].elementi[0].tipo, "vlnpost");
  // B non legge il progetto di A (e un id inesistente risponde allo stesso modo)
  for (const id of [cr.d.id, "00000000-0000-4000-8000-000000000000"]) assert.deepEqual((await R(tb, "mcp_utente_leggi", { p_id: id })).d, { ok: false, errore: "non_trovato" });
  await psql(`update public.stageplot_projects set deleted_at = now() where id = '${cr.d.id}';`);
  assert.deepEqual((await R(ta, "mcp_utente_leggi", { p_id: cr.d.id })).d, { ok: false, errore: "non_trovato" }, "Cestino");
  assert.equal((await R(ta, "mcp_utente_elenco", {})).d.totale, 0, "il Cestino non si elenca");

  // U4: un account QUALUNQUE (c, mai messo in mcp_abilitati) crea, elenca e legge solo il proprio; non vede il progetto di B
  const crC = await R(tc, "mcp_utente_crea", { p_titolo: "Di C", p_data: doc() });
  assert.equal(crC.d.ok, true, JSON.stringify(crC.d));
  assert.equal((await R(tc, "mcp_utente_elenco", {})).d.totale, 1);
  assert.deepEqual((await R(tc, "mcp_utente_leggi", { p_id: crB.d.id })).d, { ok: false, errore: "non_trovato" });
  // account in elenco di blocco: tutto rifiutato (`bloccato`), niente scritto, nemmeno un conteggio
  const bloccato = [["crea", await R(tx, "mcp_utente_crea", { p_titolo: "x", p_data: doc() })], ["elenco", await R(tx, "mcp_utente_elenco", {})], ["leggi", await R(tx, "mcp_utente_leggi", { p_id: crB.d.id })]];
  for (const [n, r] of bloccato) assert.deepEqual([r.d.ok, r.d.errore], [false, "bloccato"], n);
  assert.equal(await sql(`select count(*) from public.stageplot_projects where user_id = '${x.uid}';`), 0);
  assert.equal(await sql(`select count(*) from public.mcp_uso_utente where user_id = '${x.uid}';`), 0, "chi è bloccato non lascia nemmeno un conteggio");
  // tolto dall'elenco, rientra subito
  await psql(`delete from public.mcp_bloccati where user_id = '${x.uid}';`);
  assert.equal((await R(tx, "mcp_utente_abilitato", {})).d, true, "sbloccato");
  assert.equal((await R(tx, "mcp_utente_elenco", {})).d.ok, true);

  // la sessione normale (senza client_id) non entra: le strade del browser sono altre
  for (const [n, r] of [["crea", await R(a.tok, "mcp_utente_crea", { p_titolo: "x", p_data: doc() })], ["elenco", await R(a.tok, "mcp_utente_elenco", {})], ["leggi", await R(a.tok, "mcp_utente_leggi", { p_id: crB.d.id })]]) {
    assert.deepEqual([r.d.ok, r.d.errore], [false, "solo_oauth"], n);
  }
  // senza `sub`: nessun account
  const senzaSub = oauth(undefined);          // nessun `sub` nel token
  assert.deepEqual((await R(senzaSub, "mcp_utente_elenco", {})).d, { ok: false, errore: "non_autenticato" });
  // titolo e documento: gli stessi controlli della chiave, e la richiesta rifiutata conta
  const prima = await sql(`select coalesce(sum(n), 0) from public.mcp_uso_utente where user_id = '${a.uid}';`);
  assert.deepEqual((await R(ta, "mcp_utente_crea", { p_titolo: "", p_data: doc() })).d, { ok: false, errore: "titolo_non_valido" });
  assert.deepEqual((await R(ta, "mcp_utente_crea", { p_titolo: "x", p_data: { _doc: 2 } })).d, { ok: false, errore: "documento_non_valido" });
  assert.deepEqual((await R(ta, "mcp_utente_crea", { p_titolo: "x", p_data: { ...doc(), _v: "7" } })).d, { ok: false, errore: "documento_non_valido" });
  assert.equal(await sql(`select coalesce(sum(n), 0) from public.mcp_uso_utente where user_id = '${a.uid}';`), prima + 3, "le richieste rifiutate sono contate");
  // la tabella dei conteggi non si legge né si scrive dall'API (nemmeno con la sessione)
  for (const t of [a.tok, ta]) {
    const l = await api(t, "GET", "mcp_uso_utente?select=*");
    assert.ok(!l.ok && [401, 403, 404].includes(l.status), "mcp_uso_utente: " + l.status);
  }
  assert.ok(!(await api(a.tok, "POST", "mcp_uso_utente", { body: { user_id: a.uid, minuto: new Date().toISOString(), n: 0 } })).ok);
});

run("U1 (0107): REVOCA IMMEDIATA — senza `session_id`, con sessione inesistente, di un altro account o cancellata a metà, le RPC rispondono `sessione_chiusa` e non scrivono né contano nulla", async () => {
  const a = await account("u1-a", s), b = await account("u1-b", s);
  await abilita(a.uid); await abilita(b.uid);
  const chiusa = (r, n) => assert.deepEqual([r.d.ok, r.d.errore], [false, "sessione_chiusa"], n);
  const tutte = async (tok) => [["crea", await R(tok, "mcp_utente_crea", { p_titolo: "x", p_data: doc() })], ["elenco", await R(tok, "mcp_utente_elenco", {})], ["leggi", await R(tok, "mcp_utente_leggi", { p_id: "00000000-0000-4000-8000-000000000000" })]];
  // 1. senza session_id (è il token finto di prima)
  for (const [n, r] of await tutte(oauth(a.uid))) chiusa(r, "senza session_id: " + n);
  assert.equal((await R(oauth(a.uid), "mcp_utente_abilitato", {})).d, false, "abilitato senza session_id");
  // 2. session_id che non è un uuid, o uuid inesistente
  for (const sid of ["non-un-uuid", "", 42, "00000000-0000-4000-8000-000000000000", randomUUID()]) {
    const t = oauth(a.uid, { session_id: sid });
    for (const [n, r] of await tutte(t)) chiusa(r, `session_id ${JSON.stringify(sid)}: ${n}`);
    assert.equal((await R(t, "mcp_utente_abilitato", {})).d, false, `abilitato, session_id ${JSON.stringify(sid)}`);
  }
  // 3. la sessione di un ALTRO account
  const dib = await oauthViva(b.uid);
  const rubata = oauth(a.uid, { session_id: dib.sid });
  for (const [n, r] of await tutte(rubata)) chiusa(r, "sessione di B nel token di A: " + n);
  assert.equal((await R(rubata, "mcp_utente_abilitato", {})).d, false, "abilitato, sessione di B nel token di A");
  assert.equal(await sql(`select count(*) from public.stageplot_projects where user_id = '${a.uid}';`), 0, "niente scritto");
  assert.equal(await sql(`select coalesce(sum(n), 0) from public.mcp_uso_utente where user_id = '${a.uid}';`), 0, "niente contato");
  // 4. sessione viva: funziona; poi cancellata (= revoca da «App collegate»): la chiamata dopo è chiusa
  const va = await oauthViva(a.uid);
  assert.equal((await R(va.tok, "mcp_utente_abilitato", {})).d, true);
  assert.equal((await R(va.tok, "mcp_utente_elenco", {})).d.ok, true, "prima della revoca funziona");
  assert.equal((await R(va.tok, "mcp_utente_crea", { p_titolo: "Prima della revoca", p_data: doc() })).d.ok, true);
  await psql(`delete from auth.sessions where id = '${va.sid}';`);
  assert.equal((await R(va.tok, "mcp_utente_abilitato", {})).d, false, "abilitato dopo la revoca");
  for (const [n, r] of await tutte(va.tok)) chiusa(r, "dopo la revoca: " + n);
  assert.equal(await sql(`select count(*) from public.stageplot_projects where user_id = '${a.uid}';`), 1, "dopo la revoca non si scrive");
  // 5. la sessione di B è rimasta viva: la revoca di A non la tocca
  assert.equal((await R(dib.tok, "mcp_utente_elenco", {})).d.ok, true);
});

run("O3 (7): tetto dei 500 progetti e limiti di frequenza (60 al minuto, 2000 nelle 24 ore) valgono anche per il token OAuth", async () => {
  const q = await account("o3-q", s); await abilita(q.uid);
  const tq = (await oauthViva(q.uid)).tok;
  const r = await psql(`insert into public.stageplot_projects (user_id, title, data, created_at) select '${q.uid}', 'p' || g, '${JSON.stringify(doc())}'::jsonb, now() - interval '3 days' from generate_series(1, 500) g;`);   // vecchi: non pesano sul tetto giornaliero (U4)
  assert.equal(r.code, 0, r.err);
  assert.deepEqual((await R(tq, "mcp_utente_crea", { p_titolo: "Il 501°", p_data: doc() })).d, { ok: false, errore: "troppi_progetti" });
  // un progetto nel Cestino non conta
  await psql(`update public.stageplot_projects set deleted_at = now() where id = (select id from public.stageplot_projects where user_id = '${q.uid}' limit 1);`);
  assert.equal((await R(tq, "mcp_utente_crea", { p_titolo: "Ora c'è posto", p_data: doc() })).d.ok, true);

  // al minuto: si porta il contatore a 60 e la richiesta dopo è la 61ª
  const f = await account("o3-f", s); await abilita(f.uid);
  const tf = (await oauthViva(f.uid)).tok;
  let esito;
  for (let tentativo = 0; tentativo < 3; tentativo++) {                // il minuto potrebbe cambiare fra la riga e la chiamata
    await psql(`delete from public.mcp_uso_utente where user_id = '${f.uid}'; insert into public.mcp_uso_utente (user_id, minuto, n) values ('${f.uid}', date_trunc('minute', now()), 60);`);
    esito = (await R(tf, "mcp_utente_elenco", {})).d;
    if (esito.errore === "troppe_richieste") break;
  }
  assert.deepEqual(esito, { ok: false, errore: "troppe_richieste" }, "61ª richiesta del minuto");
  // le altre, a 59, passano
  await psql(`delete from public.mcp_uso_utente where user_id = '${f.uid}'; insert into public.mcp_uso_utente (user_id, minuto, n) values ('${f.uid}', date_trunc('minute', now()), 58);`);
  const dopo = (await R(tf, "mcp_utente_elenco", {})).d;
  assert.ok(dopo.ok === true || dopo.errore === undefined, JSON.stringify(dopo));
  // nelle 24 ore: 2000 richieste in un minuto di quattro ore fa → la prossima (2001ª) è fermata, anche con il minuto corrente a 1
  await psql(`delete from public.mcp_uso_utente where user_id = '${f.uid}'; insert into public.mcp_uso_utente (user_id, minuto, n) values ('${f.uid}', now() - interval '4 hours', 2000);`);
  assert.deepEqual((await R(tf, "mcp_utente_elenco", {})).d, { ok: false, errore: "troppe_richieste" }, "2001ª nelle 24 ore");
  // e dopo 25 ore il conteggio non pesa più (e la riga vecchia si cancella)
  await psql(`delete from public.mcp_uso_utente where user_id = '${f.uid}'; insert into public.mcp_uso_utente (user_id, minuto, n) values ('${f.uid}', now() - interval '3 days', 5000);`);
  assert.equal((await R(tf, "mcp_utente_elenco", {})).d.ok, true);
  assert.equal(await sql(`select count(*) from public.mcp_uso_utente where user_id = '${f.uid}' and minuto < now() - interval '2 days';`), 0, "le righe oltre 2 giorni si cancellano");
});

run("U4 (0112): tetto di 50 progetti creati in 24 ore per account via OAuth (Cestino compreso), solo per quell'account; la tabella mcp_bloccati non si tocca da fuori", async () => {
  const d = await account("u4-d", s), e = await account("u4-e", s);                       // nessuno dei due è in mcp_abilitati
  const td = (await oauthViva(d.uid)).tok, te = (await oauthViva(e.uid)).tok;
  const ins = (uid, n, ore) => psql(`insert into public.stageplot_projects (user_id, title, data, created_at) select '${uid}', 'p' || g, '${JSON.stringify(doc())}'::jsonb, now() - interval '${ore} hours' from generate_series(1, ${n}) g;`);
  // 49 nelle ultime 24 ore + 100 di 30 ore fa: ne passa ancora uno (il 50°), il successivo no
  assert.equal((await ins(d.uid, 49, 2)).code, 0);
  assert.equal((await ins(d.uid, 100, 30)).code, 0);
  const cinquantesimo = await R(td, "mcp_utente_crea", { p_titolo: "Il 50°", p_data: doc() });
  assert.equal(cinquantesimo.d.ok, true, JSON.stringify(cinquantesimo.d));
  assert.deepEqual((await R(td, "mcp_utente_crea", { p_titolo: "Il 51°", p_data: doc() })).d, { ok: false, errore: "troppi_progetti_oggi" });
  assert.equal(await sql(`select count(*) from public.stageplot_projects where user_id = '${d.uid}' and title = 'Il 51°';`), 0, "niente scritto");
  // il Cestino non aggira il tetto
  await psql(`update public.stageplot_projects set deleted_at = now() where user_id = '${d.uid}';`);
  assert.deepEqual((await R(td, "mcp_utente_crea", { p_titolo: "Dopo il Cestino", p_data: doc() })).d, { ok: false, errore: "troppi_progetti_oggi" }, "Cestino compreso");
  // elenco e lettura restano disponibili; un altro account non è toccato
  assert.equal((await R(td, "mcp_utente_elenco", {})).d.ok, true);
  assert.equal((await R(te, "mcp_utente_crea", { p_titolo: "Di E", p_data: doc() })).d.ok, true, "il tetto è per account");
  // dopo 24 ore i progetti di oggi non pesano più
  await psql(`update public.stageplot_projects set created_at = now() - interval '25 hours' where user_id = '${d.uid}';`);
  assert.equal((await R(td, "mcp_utente_crea", { p_titolo: "Il giorno dopo", p_data: doc() })).d.ok, true);
  // il tetto vale solo per il connettore OAuth: la chiave non cambia (stesso corpo di prima: mcp_crea_per non ha il tetto giornaliero)
  assert.ok(!/troppi_progetti_oggi/.test(await sql(`select to_json(pg_get_functiondef('public.mcp_crea_per(uuid,text,jsonb)'::regprocedure));`)), "mcp_crea_per invariata");
  // mcp_bloccati: né tabelle né RLS aperte a chi ha un token (sessione o OAuth); la gestisce solo il service role
  for (const [et, tok] of [["sessione", d.tok], ["oauth", td]]) {
    const l = await api(tok, "GET", "mcp_bloccati?select=*");
    assert.ok(!l.ok || (Array.isArray(l.d) && l.d.length === 0), `${et} non legge mcp_bloccati: ${l.status} ${l.t.slice(0, 100)}`);
    const i = await api(tok, "POST", "mcp_bloccati", { body: { user_id: d.uid, motivo: "x" } });
    assert.ok(!i.ok, `${et} non scrive in mcp_bloccati: ${i.status}`);
  }
  assert.equal(await sql(`select count(*) from public.mcp_bloccati where user_id in ('${d.uid}', '${e.uid}');`), 0);
  assert.equal(await sql(`select to_json(has_table_privilege('authenticated', 'public.mcp_bloccati', 'select') or has_table_privilege('anon', 'public.mcp_bloccati', 'select'));`), false, "nessun permesso");
});

/* ───────────────────────────────────────────────────────────────────────────── nessuna regressione per chi non è OAuth */
run("O3 (8): anon, sessione, service role e un token SENZA client_id passano il cancello; `client_id` nullo o vuoto conta come OAuth", async () => {
  const a = await account("o3-reg", s);
  const nonNegato = (et, r) => assert.ok(!negato(r), `${et}: ${r.status} ${r.t.slice(0, 120)}`);
  // sessione vera (login) e lo stesso token firmato a mano senza client_id
  for (const [et, tok] of [["sessione", a.tok], ["firmato senza client_id", firma(a.uid)], ["client_id annidato", firma(a.uid, { app_metadata: { client_id: "x" } })]]) {
    const r = await api(tok, "GET", "stageplot_projects?limit=1");
    assert.equal(r.status, 200, et + " " + r.t.slice(0, 120));
    nonNegato(et + " rpc", await R(tok, "mcp_chiavi_mie", {}));
  }
  // service role e anon
  assert.equal((await api(admin(env), "GET", "stageplot_projects?limit=1")).status, 200, "service role");
  const pubbliche = await sql(`select coalesce(json_agg(json_build_object('f', p.proname, 'args', to_json(coalesce(p.proargnames[1:p.pronargs], '{}'::text[])))), '[]'::json) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    join pg_type t on t.oid = p.prorettype where n.nspname = 'public' and p.prokind = 'f' and t.typname not in ('trigger', 'event_trigger') and has_function_privilege('anon', p.oid, 'execute');`);
  assert.ok(pubbliche.length >= 12, "RPC pubbliche: " + pubbliche.length);
  for (const { f, args } of pubbliche) nonNegato("anon " + f, await R(env.ANON_KEY, f, Object.fromEntries(args.map((x) => [x, null]))));
  nonNegato("anon tabella", await api(env.ANON_KEY, "GET", "geo_comuni?limit=1"));
  // le chiavi spk_ passano dalla RPC con la sola chiave pubblica (anon): il cancello non le ferma
  nonNegato("mcp_crea_progetto con la chiave pubblica", await R(env.ANON_KEY, "mcp_crea_progetto", { p_chiave: "spk_" + "0".repeat(64), p_titolo: "x", p_data: doc() }));
  // client_id presente ma nullo o vuoto: stesso trattamento (la funzione `mcp` e le altre funzioni lo rifiutano con la stessa regola)
  for (const v of [null, ""]) assert.ok(negato(await api(firma(a.uid, { client_id: v }), "GET", "stageplot_projects?limit=1")), "client_id = " + JSON.stringify(v));
});

run("O3 (9): una richiesta con un altro schema (Content-Profile / Accept-Profile) non passa nemmeno sul percorso ammesso", async () => {
  const a = await account("o3-prof", s); await abilita(a.uid);
  // una funzione con lo STESSO nome e un altro schema esposto (graphql_public), creata solo per la prova
  const c = await psqlAdmin(`create or replace function graphql_public.mcp_utente_leggi(p_id uuid) returns text language sql as $f$ select 'sonda'::text $f$;
    grant execute on function graphql_public.mcp_utente_leggi(uuid) to authenticated; notify pgrst, 'reload schema';`);
  assert.equal(c.code, 0, c.err);
  try {
    let base;
    for (let i = 0; i < 40; i++) {                                       // la cache di PostgREST si ricarica in un attimo
      base = await api(a.tok, "POST", "rpc/mcp_utente_leggi", { body: { p_id: "00000000-0000-4000-8000-000000000000" }, h: { "Content-Profile": "graphql_public" } });
      if (base.status === 200) break;
      await new Promise((r) => setTimeout(r, 250));
    }
    assert.equal(base.status, 200, "la sessione normale arriva alla funzione dell'altro schema (controllo della prova): " + base.t);
    assert.equal(base.d, "sonda");
    const tok = oauth(a.uid);
    const oc = await api(tok, "POST", "rpc/mcp_utente_leggi", { body: { p_id: "00000000-0000-4000-8000-000000000000" }, h: { "Content-Profile": "graphql_public" } });
    assert.ok(negato(oc), "Content-Profile graphql_public con token OAuth: " + oc.status + " " + oc.t);
    const oa = await api(tok, "POST", "rpc/mcp_utente_leggi", { body: { p_id: "00000000-0000-4000-8000-000000000000" }, h: { "Accept-Profile": "graphql_public" } });
    assert.ok(negato(oa), "Accept-Profile graphql_public con token OAuth: " + oa.status + " " + oa.t);
    const buona = await api(tok, "POST", "rpc/mcp_utente_leggi", { body: { p_id: "00000000-0000-4000-8000-000000000000" }, h: { "Content-Profile": "public" } });
    assert.ok(!negato(buona), "lo schema public passa: " + buona.status + " " + buona.t);
  } finally {
    await psqlAdmin(`drop function if exists graphql_public.mcp_utente_leggi(uuid); notify pgrst, 'reload schema';`);
  }
});

/* ───────────────────────────────────────────────────────────────────────────── statico: la funzione chiama SOLO le RPC ammesse (senza database) */
test("O3 (10): la funzione `mcp` parla con il database, per il token utente, SOLO con le 4 RPC ammesse (nessuna tabella), e usa tutte e 4 i nomi esatti", () => {
  const oauthTs = lib("supabase/functions/_shared/mcp-oauth.ts"), indexTs = lib("supabase/functions/mcp/index.ts"), serverTs = lib("supabase/functions/_shared/mcp-server.ts");
  const nomi = (t) => [...t.matchAll(/\.rpc\(\s*["'`]([A-Za-z0-9_]+)["'`]/g)].map((m) => m[1]);
  // `mcp_utente_dati_render` (L2b) e `mcp_utente_render_conta` (L2d) e `mcp_utente_render_rendi` (C2) le chiama il Worker mcp.stageplot.it (Browser Rendering), non la funzione `mcp`: non stanno in mcp-oauth.ts
  const ammessiNomi = AMMESSI.map((v) => v.split("/rpc/")[1]).filter((n) => n !== "mcp_utente_dati_render" && n !== "mcp_utente_render_conta" && n !== "mcp_utente_render_rendi" && !/^mcp_utente_palco_(leggi|scrivi|ripristina|annulla|esportata)$/.test(n));   // 0149: annulla ed esportata le collegano i lotti C/D   // E2a (0146): le tre porte del palco le chiamerà mcp-oauth.ts con E2b (strumenti); finché non ci sono, sono nel cancello ma non nel TS   // N8-2: le due RPC degli spazi (0125) ora le chiama mcp-oauth.ts, quindi sono nell'elenco
  const inOauth = nomi(oauthTs);
  assert.deepEqual([...new Set(inOauth)].sort(), ammessiNomi.slice().sort(), "mcp-oauth.ts chiama esattamente le 4 RPC ammesse: " + inOauth.join(","));
  // le RPC con la chiave (anon) stanno in index.ts e passano dal client `db`, mai dal client dell'utente
  for (const m of indexTs.matchAll(/(\w+)\.rpc\(\s*["'`]([A-Za-z0-9_]+)["'`]/g)) assert.equal(m[1], "db", `index.ts: ${m[2]} deve passare dal client con la chiave pubblica (db), non da ${m[1]}`);
  const tutte = (indexTs.replace(/\/\/.*$/gm, "").match(/\.rpc\(/g) || []).length, daDb = (indexTs.replace(/\/\/.*$/gm, "").match(/\bdb\.rpc\(/g) || []).length;
  assert.equal(tutte, daDb, "ogni .rpc( di index.ts passa dal client `db` (chiave pubblica): " + tutte + " chiamate, " + daDb + " da db");
  assert.deepEqual(nomi(indexTs).filter((n) => /utente/.test(n)), [], "le RPC del token stanno solo in mcp-oauth.ts");
  // nessun accesso diretto a tabelle con un client: né per l'utente né per altro
  for (const [f, t] of [["mcp-oauth.ts", oauthTs], ["index.ts", indexTs], ["mcp-server.ts", serverTs]]) assert.doesNotMatch(t.replace(/\/\/.*$/gm, ""), /\.from\(\s*["'`]/, f + ": nessuna .from('tabella'): il token OAuth non apre tabelle");
  assert.doesNotMatch(oauthTs + indexTs, /service_role|SERVICE_ROLE|SUPABASE_SERVICE/i, "mai la service role");
});
