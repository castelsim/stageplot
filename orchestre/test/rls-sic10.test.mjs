/* sic_10 (migrazione 0128): B13 la chiave `spk_` non sopravvive al blocco · B14 le policy di scrittura controllano l'appartenenza (repertorio dell'organizzazione,
   autore) · B15 il formato del share_token. B12 (lista dei campi del link vivo) e B17 (tetto dei nuovi) hanno il banco SQL del lotto
   (`STAGEPLOT/analisi/2026-12-21_MCP/_lavoro/sic10/banco.sql`, in una transazione, con le mutazioni). `stageplot_item_contacts` e `stageplot_dept_assign` oggi non hanno
   permessi per `authenticated` (0100): la loro policy si prova nel banco SQL concedendo i permessi dentro la transazione. Utenti @example.invalid, dati finti. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { env, run, rest, rpc, psql, account, stamp } from "./_bgl.mjs";
import { admin, mkUser, login } from "./_local.mjs";

const s = stamp();

run("0128 B13: un account bloccato non apre più nulla con la sua chiave `spk_`", async () => {
  const a = await account("s10-b13", s);
  assert.equal((await psql(`insert into public.mcp_abilitati (user_id) values ('${a.uid}') on conflict do nothing;`)).code, 0);
  const c = await rpc(env, a.tok, "mcp_chiave_crea", { p_nome: "Prova" });
  assert.equal(c.d.ok, true, JSON.stringify(c.d));
  const k = c.d.chiave;
  assert.equal((await rpc(env, env.ANON_KEY, "mcp_elenco", { p_chiave: k })).d.ok, true, "controllo positivo: prima del blocco la chiave apre");
  assert.equal((await psql(`insert into public.mcp_bloccati (user_id, motivo) values ('${a.uid}', 'prova') on conflict do nothing;`)).code, 0);
  assert.equal((await rpc(env, env.ANON_KEY, "mcp_elenco", { p_chiave: k })).d.errore, "chiave_non_valida", "dopo il blocco la stessa chiave non apre");
});

run("0128 B15: il share_token ha un formato (22-64 caratteri base64url); i token veri passano", async () => {
  const a = await account("s10-b15", s);
  const base = { user_id: a.uid, title: "Prova token", data: { _doc: 1 } };
  const ok = await rest(env, a.tok, "stageplot_projects", { method: "POST", body: { ...base, share_token: randomUUID() } });
  assert.ok(ok.ok, "controllo positivo: un UUID passa " + JSON.stringify(ok.d));
  for (const t of ["corto", "a".repeat(21), "a".repeat(65), "a".repeat(30) + "<>"]) {
    const r = await rest(env, a.tok, "stageplot_projects", { method: "POST", body: { ...base, share_token: t } });
    assert.ok(!r.ok, "token fuori formato rifiutato: " + t.length);
  }
  const id = ok.d[0].id;
  assert.ok(!(await rest(env, a.tok, "stageplot_projects?id=eq." + id, { method: "PATCH", body: { share_token: "debole" } })).ok, "anche in modifica");
});

run("0128 B14: il repertorio dev'essere della stessa organizzazione; l'autore, se scritto, è chi scrive", async () => {
  const mail = (n) => `s10-${n}-${s}@example.invalid`;
  const U = {}, T = {};
  for (const n of ["ownerA", "ownerB"]) { U[n] = await mkUser(env, mail(n)); T[n] = await login(env, mail(n)); }
  const A = (await rpc(env, admin(env), "orc_bootstrap_org", { org_name: "S10 A", org_slug: "s10a-" + s, owner_email: mail("ownerA") })).d;
  const B = (await rpc(env, admin(env), "orc_bootstrap_org", { org_name: "S10 B", org_slug: "s10b-" + s, owner_email: mail("ownerB") })).d;
  const mus = (await rest(env, T.ownerA, "orc_musicians", { method: "POST", body: { org_id: A, first_name: "Mu", last_name: "Prova" } })).d[0].id;
  const prod = (await rest(env, T.ownerA, "orc_productions", { method: "POST", body: { org_id: A, title: "S10 " + s, status: "planning" } })).d[0].id;
  const repA = (await rest(env, T.ownerA, "orc_repertoire", { method: "POST", body: { org_id: A, kind: "work", name: "Opera A " + s } })).d[0].id;
  const repB = (await rest(env, T.ownerB, "orc_repertoire", { method: "POST", body: { org_id: B, kind: "work", name: "Opera B " + s } })).d[0].id;
  assert.ok((await rest(env, T.ownerA, "orc_production_repertoire", { method: "POST", body: { production_id: prod, repertoire_id: repA } })).ok, "controllo positivo: il proprio");
  assert.ok(!(await rest(env, T.ownerA, "orc_production_repertoire", { method: "POST", body: { production_id: prod, repertoire_id: repB } })).ok, "production_repertoire: voce altrui rifiutata");
  assert.ok((await rest(env, T.ownerA, "orc_musician_repertoire", { method: "POST", body: { musician_id: mus, repertoire_id: repA } })).ok, "controllo positivo: il proprio");
  assert.ok(!(await rest(env, T.ownerA, "orc_musician_repertoire", { method: "POST", body: { musician_id: mus, repertoire_id: repB } })).ok, "musician_repertoire: voce altrui rifiutata");
  assert.ok((await rest(env, T.ownerA, "orc_evaluations", { method: "POST", body: { org_id: A, musician_id: mus, kind: "general" } })).ok, "valutazione senza autore (come il client)");
  assert.ok((await rest(env, T.ownerA, "orc_evaluations", { method: "POST", body: { org_id: A, musician_id: mus, kind: "general", author_id: U.ownerA } })).ok, "valutazione col proprio autore");
  assert.ok(!(await rest(env, T.ownerA, "orc_evaluations", { method: "POST", body: { org_id: A, musician_id: mus, kind: "general", author_id: U.ownerB } })).ok, "evaluations: autore altrui rifiutato");
  assert.ok(!(await rest(env, T.ownerA, "orc_performance_feedback", { method: "POST", body: { org_id: A, production_id: prod, musician_id: mus, author_id: U.ownerB } })).ok, "performance_feedback: autore altrui rifiutato");
  assert.ok((await rest(env, T.ownerA, "orc_performance_feedback", { method: "POST", body: { org_id: A, production_id: prod, musician_id: mus, author_id: U.ownerA } })).ok, "performance_feedback: autore proprio");
});
