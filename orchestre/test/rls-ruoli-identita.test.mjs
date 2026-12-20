/* «Ruoli e identità» (migrazione 0099, revisione di sicurezza del 20/12/2026): difese in profondità sull'identità e sui ruoli di
   Orchestre e dell'inventario. Ogni prova ha il suo controllo positivo (chi ha diritto ci riesce), altrimenti un «negato» dovuto a una
   chiamata sbagliata non varrebbe niente. Le gare fra due operazioni simultanee si fanno con due sessioni psql vere.
   Dati finti: utenti @example.invalid, nessun nome o id vero. */
import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { mkUser, login, rest, rpc, admin } from "./_local.mjs";
import { env, run, psql, dbContainer } from "./_bgl.mjs";

const stamp = "r" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const mail = (n) => `sp-ri-${n}-${stamp}@example.invalid`;
const U = {}, T = {}, D = {};
const nome = (e) => (e && e.message) || (e && e.d && e.d.message) || "";
const messaggio = (r) => JSON.stringify(r.d || "");

/* togliere/rimettere la conferma dell'email di un account: il token già in mano resta valido e continua a dire «email: …» */
async function conferma(email, si) {
  const r = await psql(`update auth.users set email_confirmed_at = ${si ? "now()" : "null"} where email = '${email}';`);
  assert.equal(r.code, 0, r.err);
}

/* rimette i ruoli dell'organizzazione A come in partenza (su un database difettoso un test rosso li ha cambiati: i test dopo
   di lui non devono fallire per colpa sua) */
async function ripristina() {
  for (const [n, ruolo] of [["ownerA", "owner"], ["adminA", "admin"], ["prodA", "production"], ["viewerA", "viewer"]])
    await rest(env, admin(env), `orc_memberships?org_id=eq.${D.A}&user_id=eq.${U[n]}`, { method: "PATCH", body: { role: ruolo } });
}

/* una sessione psql che resta aperta: serve per far partire due chiamate nello stesso istante */
function sessione(uid) {
  const p = spawn("docker", ["exec", "-i", dbContainer(), "psql", "-U", "postgres", "-At", "-v", "ON_ERROR_STOP=0"]);
  let out = "", err = "";
  p.stdout.on("data", (d) => { out += d; }); p.stderr.on("data", (d) => { err += d; });
  const chiusa = new Promise((ok) => p.on("close", () => ok({ out, err })));
  const scrivi = (s) => p.stdin.write(s + "\n");
  scrivi("begin;");
  scrivi(`select set_config('request.jwt.claim.sub', '${uid}', true), set_config('request.jwt.claims', '{"sub":"${uid}","role":"authenticated"}', true);`);
  scrivi("set local role authenticated;");
  return { scrivi, fine: () => { p.stdin.end(); return chiusa; }, commit: () => scrivi("commit;") };
}
const pausa = (ms) => new Promise((ok) => setTimeout(ok, ms));
/* la sessione 1 fa la sua chiamata e la TIENE APERTA; la 2 parte dopo e (col blocco) aspetta; poi la 1 conferma */
async function gara(uid1, sql1, uid2, sql2) {
  const s1 = sessione(uid1); s1.scrivi(sql1);
  await pausa(700);
  const s2 = sessione(uid2); s2.scrivi(sql2);
  await pausa(900);
  s1.commit(); const r1 = s1.fine();
  await pausa(300);
  s2.commit(); const r2 = s2.fine();
  return [await r1, await r2];
}

/* ───────────────────────────────────────────────────────────────── preparazione */
run("preparazione: due organizzazioni, ruoli, un musicista, un inventario, un account con l'email da confermare", async () => {
  for (const n of ["ownerA", "adminA", "adminA2", "prodA", "viewerA", "ownerB", "estraneo", "membro", "musico", "nuovo", "owner2", "cliente"]) {
    U[n] = await mkUser(env, mail(n)); T[n] = await login(env, mail(n));
  }
  D.A = (await rpc(env, admin(env), "orc_bootstrap_org", { org_name: "RI A", org_slug: "ri-a-" + stamp, owner_email: mail("ownerA") })).d;
  D.B = (await rpc(env, admin(env), "orc_bootstrap_org", { org_name: "RI B", org_slug: "ri-b-" + stamp, owner_email: mail("ownerB") })).d;
  assert.ok(D.A && D.B);
  for (const [n, ruolo] of [["adminA", "admin"], ["prodA", "production"], ["viewerA", "viewer"]])
    assert.ok((await rpc(env, T.ownerA, "orc_add_member_by_email", { org: D.A, member_email: mail(n), new_role: ruolo })).ok, "aggiunge " + n);
  /* un musicista in rubrica di A con l'email di «musico»; uno di B */
  assert.ok((await rpc(env, T.ownerA, "orc_import_musicians", { org: D.A, rows: [{ first_name: "Anna", last_name: "Prova" + stamp, email: mail("musico"), instruments: [{ code: "violino", primary: true, level: 4 }] }] })).ok);
  D.M = (await rpc(env, T.ownerA, "orc_musicians_list", { org: D.A })).d[0].id;
  assert.ok((await rpc(env, T.ownerB, "orc_import_musicians", { org: D.B, rows: [{ first_name: "Bruno", last_name: "ProvaB" + stamp, email: mail("estraneo"), instruments: [{ code: "violino", primary: true, level: 4 }] }] })).ok);
  D.MB = (await rpc(env, T.ownerB, "orc_musicians_list", { org: D.B })).d[0].id;
  /* produzione, ruolo e ciclo di selezione in A e in B */
  for (const [k, org, tok] of [["A", D.A, T.ownerA], ["B", D.B, T.ownerB]]) {
    D["P" + k] = (await rest(env, tok, "orc_productions", { method: "POST", body: { org_id: org, title: "RI " + k + " " + stamp, status: "planning" } })).d[0].id;
    D["R" + k] = (await rest(env, tok, "orc_staffing_roles", { method: "POST", body: { production_id: D["P" + k], instrument_code: "violino", name: "Violini", seats: 2 } })).d[0].id;
    const run_ = await rpc(env, tok, "orc_matching_save_run", { production: D["P" + k], role: D["R" + k], weights: {}, results: [] });
    assert.ok(run_.ok, messaggio(run_)); D["RUN" + k] = run_.d;
  }
  /* un inventario di «ownerA» con un oggetto, e «membro» tra i membri */
  D.slug = "ri-" + stamp.slice(0, 18);
  const c = await rpc(env, T.ownerA, "inv_crea", { p_nome: "Ente RI", p_slug: D.slug });
  assert.ok(c.ok && c.d.ok, messaggio(c)); D.INV = c.d.id;
  assert.ok((await rpc(env, T.ownerA, "inv_tipo_salva", { p_inv: D.INV, p_prefisso: "TAS", p_singolare: "Tastiera", p_plurale: "tastiere" })).d.ok);
  assert.ok((await rpc(env, T.ownerA, "inv_aggiungi", { p_inv: D.INV, p_prefisso: "TAS", p_qta: 1, p_modello: "M", p_stato: "in_sede", p_note: "" })).d.ok);
  D.COD = (await rest(env, T.ownerA, "inv_articoli?select=codice&inventario_id=eq." + D.INV)).d[0].codice;
  const ag = await rpc(env, T.ownerA, "inv_membro_aggiungi", { p_inv: D.INV, p_email: mail("membro") });
  assert.ok(ag.d && ag.d.ok, messaggio(ag));
});

/* ───────────────────────────────────────────────────────────────── M1 · l'email conta solo se confermata */
run("M1: un membro dell'inventario con email confermata entra (controllo positivo)", async () => {
  const e = await rpc(env, T.membro, "inv_e_membro", { p_inv: D.INV });
  assert.equal(e.d, true);
  const m = await rpc(env, T.membro, "inv_movimento", { p_slug: D.slug, p_codice: D.COD, p_tipo: "consegna", p_a_chi: "Chi", p_data: null, p_nota: "" });
  assert.equal(m.d && m.d.ok, true, messaggio(m));
});

run("M1: senza conferma dell'email l'inventario resta chiuso, anche con il token (e con l'email) di prima", async () => {
  await conferma(mail("membro"), false);
  try {
    assert.equal((await rpc(env, T.membro, "inv_e_membro", { p_inv: D.INV })).d, false, "inv_e_membro");
    const m = await rpc(env, T.membro, "inv_movimento", { p_slug: D.slug, p_codice: D.COD, p_tipo: "rientro", p_a_chi: "", p_data: null, p_nota: "" });
    assert.equal(m.d && m.d.errore, "non_autorizzato", messaggio(m));
    assert.equal((await rpc(env, T.membro, "inv_scheda_membro", { p_slug: D.slug, p_codice: D.COD })).d, null, "scheda");
  } finally { await conferma(mail("membro"), true); }
  assert.equal((await rpc(env, T.membro, "inv_e_membro", { p_inv: D.INV })).d, true, "riconfermata: di nuovo dentro");
});

run("M1: la scheda di un musicista si aggancia solo con l'email confermata", async () => {
  await conferma(mail("musico"), false);
  try {
    assert.equal((await rpc(env, T.musico, "orc_link_my_musician_rows", {})).d, 0, "email non confermata: nessun aggancio");
    const r = await rest(env, admin(env), "orc_musicians?select=user_id&id=eq." + D.M);
    assert.equal(r.d[0].user_id, null, "la scheda resta libera");
  } finally { await conferma(mail("musico"), true); }
  assert.equal((await rpc(env, T.musico, "orc_link_my_musician_rows", {})).d, 1, "confermata: si aggancia");
});

run("M1: «aggiungi membro» cerca solo account con l'email confermata", async () => {
  await conferma(mail("nuovo"), false);
  try {
    const r = await rpc(env, T.ownerA, "orc_add_member_by_email", { org: D.A, member_email: mail("nuovo"), new_role: "viewer" });
    assert.ok(!r.ok, "account non confermato: nessun membro");
    assert.match(messaggio(r), /nessun account/i);
  } finally { await conferma(mail("nuovo"), true); }
  assert.ok((await rpc(env, T.ownerA, "orc_add_member_by_email", { org: D.A, member_email: mail("nuovo"), new_role: "viewer" })).ok, "confermato: entra");
});

run("M1: mia_email_verificata() non è eseguibile dall'anonimo", async () => {
  const r = await rpc(env, env.ANON_KEY, "mia_email_verificata", {});
  assert.ok(!r.ok, "anon: " + messaggio(r));
  assert.equal((await rpc(env, T.ownerA, "mia_email_verificata", {})).d, mail("ownerA").toLowerCase());
});

run("M1: la candidatura accettata si aggancia a una scheda per email solo se l'email dell'account è confermata", async () => {
  const email = mail("cand");
  U.cand = await mkUser(env, email); T.cand = await login(env, email);
  /* in rubrica c'è già una scheda con la sua email */
  assert.ok((await rpc(env, T.ownerA, "orc_import_musicians", { org: D.A, rows: [{ first_name: "Cleo", last_name: "Cand" + stamp, email, instruments: [{ code: "violino", primary: true, level: 4 }] }] })).ok);
  const scheda = (await rest(env, admin(env), `orc_musicians?select=id,user_id&org_id=eq.${D.A}&email=eq.${encodeURIComponent(email.toLowerCase())}`)).d[0];
  assert.ok(scheda && scheda.user_id === null, "scheda libera in rubrica");
  /* profilo completo, candidatura, invito reclamato */
  const pr = await rpc(env, T.cand, "orc_ensure_musician_profile", {});
  assert.ok(pr.ok, messaggio(pr));
  assert.ok((await rest(env, T.cand, "orc_musician_profiles?id=eq." + pr.d.id, { method: "PATCH", body: { first_name: "Cleo", last_name: "Cand", phone: "340 000 0000", city: "Vicenza", province: "vi" } })).ok);
  assert.ok((await rest(env, T.cand, "orc_profile_instruments", { method: "POST", body: { profile_id: pr.d.id, instrument_code: "violino", is_primary: true, level: 4 } })).ok);
  assert.ok((await rest(env, T.cand, "orc_consents", { method: "POST", body: { user_id: U.cand, kind: "privacy", version: "2026-09-09" } })).ok);
  assert.ok((await rest(env, T.cand, "orc_musician_profiles?id=eq." + pr.d.id, { method: "PATCH", body: { consent_privacy_version: "2026-09-09", consent_privacy_at: new Date().toISOString() } })).ok);
  const tok = randomBytes(32).toString("hex");
  assert.ok((await rpc(env, T.ownerA, "orc_musician_invite_create", { org: D.A, hash: createHash("sha256").update(tok).digest("hex"), label: "Cand", email: "", note: "", days: 7 })).ok);
  assert.equal((await rpc(env, T.cand, "orc_musician_invite_claim", { token: tok })).d[0].ok, true);
  assert.ok((await rpc(env, T.ownerA, "orc_set_accepting", { org: D.A, accepting: true, intro: "Benvenuti" })).ok);
  const app = await rpc(env, T.cand, "orc_apply", { org: D.A });
  assert.ok(app.ok, messaggio(app));
  await conferma(email, false);
  try {
    const no = await rpc(env, T.cand, "orc_submit_application", { app: app.d.id, msg: "" });
    assert.ok(!no.ok, "email non confermata: nessun aggancio automatico alla scheda esistente " + messaggio(no).slice(0, 120));
    assert.equal((await rest(env, admin(env), "orc_musicians?select=user_id&id=eq." + scheda.id)).d[0].user_id, null, "la scheda resta libera");
  } finally { await conferma(email, true); }
  const si = await rpc(env, T.cand, "orc_submit_application", { app: app.d.id, msg: "" });
  assert.ok(si.ok, "email confermata: la candidatura passa " + messaggio(si).slice(0, 160));
  assert.equal((await rest(env, admin(env), "orc_musicians?select=user_id&id=eq." + scheda.id)).d[0].user_id, U.cand, "e la scheda si aggancia");
});

run("M1: la richiesta del cliente non porta l'indirizzo di un account con l'email non confermata", async () => {
  const email = mail("cli2");
  U.cli2 = await mkUser(env, email); T.cli2 = await login(env, email);
  const q = (conf) => `begin;
update public.orc_organizations set is_service_provider = false where is_service_provider;
update public.orc_organizations set is_service_provider = true where id = '${D.A}';
update auth.users set email_confirmed_at = ${conf ? "now()" : "null"} where id = '${U.cli2}';
select set_config('request.jwt.claim.sub', '${U.cli2}', true), set_config('request.jwt.claims', '{"sub":"${U.cli2}","role":"authenticated"}', true);
set local role authenticated;
select public.orc_client_request_create(null, '{}'::jsonb, '{"event_title":"Prova ${stamp}","contact_name":"Cli Due","contact_email":"contatto@example.invalid"}'::jsonb, '[]'::jsonb);
reset role;
select 'ACC|' || account_email from public.orc_client_requests where user_id = '${U.cli2}';
rollback;`;
  const letto = async (conf) => { const r = await psql(q(conf)); assert.equal(r.code, 0, r.err); return (r.out.match(/ACC\|([^\n]*)/) || [, "?"])[1]; };
  assert.equal(await letto(false), "", "email non confermata: nessun indirizzo");
  assert.equal(await letto(true), email.toLowerCase(), "confermata: l'indirizzo c'è (controllo positivo)");
});

/* ───────────────────────────────────────────────────────────────── M2 · il proprietario non si declassa */
run("M2: un admin non declassa il proprietario con «aggiungi membro»; nemmeno il proprietario stesso da lì", async () => {
  try { await m2a(); } finally { await ripristina(); }
});
async function m2a() {
  const a = await rpc(env, T.adminA, "orc_add_member_by_email", { org: D.A, member_email: mail("ownerA"), new_role: "viewer" });
  assert.ok(!a.ok, "admin → owner: negato");
  assert.equal(a.d && a.d.code, "42501", messaggio(a));
  const o = await rpc(env, T.ownerA, "orc_add_member_by_email", { org: D.A, member_email: mail("ownerA"), new_role: "viewer" });
  assert.ok(!o.ok, "anche il proprietario: il suo ruolo non si cambia da qui");
  const ruolo = await rest(env, admin(env), `orc_memberships?select=role&org_id=eq.${D.A}&user_id=eq.${U.ownerA}`);
  assert.equal(ruolo.d[0].role, "owner", "il proprietario è ancora proprietario");
}

/* Gli admin si gestiscono con le stesse regole di orc_set_member_role (dove un admin nomina e declassa gli
   admin): «aggiungi membro» non è più severo dell'elenco dei membri, altrimenti la voce «Amministratore»
   del modulo si rompe senza proteggere niente. Chi non è owner/admin resta fuori. */
run("M2: «aggiungi membro» tratta gli admin come l'elenco dei membri; production e owner restano ai loro limiti", async () => {
  try { await m2b(); } finally { await ripristina(); }
});
async function m2b() {
  const a = await rpc(env, T.adminA, "orc_add_member_by_email", { org: D.A, member_email: mail("adminA2"), new_role: "admin" });
  assert.ok(a.ok, "un admin nomina un admin, come dall'elenco dei membri " + messaggio(a));
  const b = await rpc(env, T.adminA, "orc_add_member_by_email", { org: D.A, member_email: mail("adminA2"), new_role: "viewer" });
  assert.ok(b.ok, "un admin declassa un admin, come dall'elenco dei membri " + messaggio(b));
  const viaElenco = await rpc(env, T.adminA, "orc_set_member_role", { org: D.A, target: U.adminA2, new_role: "admin" });
  assert.ok(viaElenco.ok, "stessa regola in orc_set_member_role " + messaggio(viaElenco));
  const p = await rpc(env, T.prodA, "orc_add_member_by_email", { org: D.A, member_email: mail("adminA2"), new_role: "viewer" });
  assert.ok(!p.ok && p.d.code === "42501", "production non gestisce i membri " + messaggio(p));
  const o = await rpc(env, T.adminA, "orc_add_member_by_email", { org: D.A, member_email: mail("adminA2"), new_role: "owner" });
  assert.ok(!o.ok && o.d.code === "22023", "owner non si assegna da «aggiungi membro» " + messaggio(o));
  assert.ok((await rpc(env, T.adminA, "orc_add_member_by_email", { org: D.A, member_email: mail("cliente"), new_role: "section" })).ok, "l'admin gestisce gli altri ruoli (controllo positivo)");
  const ruolo = await rest(env, admin(env), `orc_memberships?select=role&org_id=eq.${D.A}&user_id=eq.${U.adminA2}`);
  assert.equal(ruolo.d[0].role, "admin", "esito finale coerente");
}

/* ───────────────────────────────────────────────────────────────── M3 · niente cancellazione diretta dei musicisti */
run("M3: lo staff (anche «production») non cancella un musicista con la cancellazione diretta; lo archivia, e il proprietario lo elimina con conferma", async () => {
  const m3 = await rest(env, admin(env), "orc_musicians", { method: "POST", body: { org_id: D.A, first_name: "Dino", last_name: "Cancella" + stamp, source: "manual" } });
  assert.ok(m3.ok, messaggio(m3)); D.M3 = m3.d[0].id;
  for (const [tok, chi] of [[T.prodA, "production"], [T.adminA, "admin"], [T.ownerA, "owner"]]) {
    const d = await rest(env, tok, "orc_musicians?id=eq." + D.M3, { method: "DELETE" });
    const resta = (await rest(env, admin(env), "orc_musicians?select=id&id=eq." + D.M3)).d;
    assert.equal(resta.length, 1, chi + ": il musicista c'è ancora (" + d.status + ")");
    assert.ok(!d.ok || (Array.isArray(d.d) && d.d.length === 0), chi + ": cancellazione rifiutata");
  }
  /* controlli positivi: lo staff legge, modifica, archivia; il proprietario elimina davvero con la conferma del nome */
  assert.equal((await rest(env, T.prodA, "orc_musicians?select=id&id=eq." + D.M)).d.length, 1, "production legge");
  assert.ok((await rest(env, T.prodA, "orc_musicians?id=eq." + D.M, { method: "PATCH", body: { city: "Città di prova" } })).ok, "production modifica");
  assert.equal((await rest(env, T.prodA, "orc_musicians?select=id&id=eq." + D.M, {})).ok, true);
  const ins = await rest(env, T.prodA, "orc_musicians", { method: "POST", body: { org_id: D.A, first_name: "Carla", last_name: "Nuova" + stamp, source: "manual" } });
  assert.ok(ins.ok, "production aggiunge: " + messaggio(ins)); D.MN = ins.d[0].id;
  assert.ok((await rest(env, T.prodA, "orc_musicians?id=eq." + D.MN, { method: "PATCH", body: { deleted_at: new Date().toISOString() } })).ok, "production archivia");
  const p = await rpc(env, T.ownerA, "orc_musician_purge", { musician: D.MN, confirm_name: "Nuova" + stamp + " Carla" });
  assert.ok(p.ok && p.d.ok === true, "owner elimina con conferma: " + messaggio(p));
  assert.equal((await rest(env, admin(env), "orc_musicians?select=id&id=eq." + D.MN)).d.length, 0, "eliminata davvero");
});

/* ───────────────────────────────────────────────────────────────── B11 · gare */
run("B11: due account che prendono lo stesso invito insieme: ne passa uno solo", async () => {
  const tok = randomBytes(32).toString("hex");
  const hash = createHash("sha256").update(tok).digest("hex");
  const inv = await rpc(env, T.ownerA, "orc_musician_invite_create", { org: D.A, hash, label: "Gara", email: "", note: "", days: 7 });
  assert.ok(inv.ok, messaggio(inv));
  const q = (uid) => `select 'ESITO|' || ok::text || '|' || motivo from public.orc_musician_invite_claim('${tok}');`;
  const [r1, r2] = await gara(U.estraneo, q(), U.owner2, q());
  const esiti = [r1.out, r2.out].map((o) => (o.match(/ESITO\|[^\n]*/) || ["?"])[0]);
  assert.equal(esiti.filter((e) => e.startsWith("ESITO|true")).length, 1, "uno solo ha il link: " + esiti.join(" ; ") + " " + r1.err + r2.err);
  const inviti = await rest(env, admin(env), `orc_musician_invites?select=claimed_by&token_hash=eq.${hash}`);
  assert.equal(inviti.d[0].claimed_by, U.estraneo, "resta di chi l'ha preso per primo");
});

run("B11: due titolari che si declassano a vicenda insieme: l'organizzazione non resta senza proprietario", async () => {
  await ripristina();
  assert.ok((await rpc(env, T.ownerA, "orc_add_member_by_email", { org: D.A, member_email: mail("owner2"), new_role: "viewer" })).ok);
  assert.ok((await rpc(env, T.ownerA, "orc_set_member_role", { org: D.A, target: U.owner2, new_role: "owner" })).ok, "secondo proprietario");
  const q = (target) => `select public.orc_set_member_role('${D.A}', '${target}', 'viewer');`;
  await gara(U.ownerA, q(U.owner2), U.owner2, q(U.ownerA));
  const proprietari = await rest(env, admin(env), `orc_memberships?select=user_id&org_id=eq.${D.A}&role=eq.owner`);
  await ripristina();   /* su un database difettoso l'organizzazione resterebbe senza proprietario: i test dopo non devono pagarla */
  assert.equal(proprietari.d.length, 1, "resta un proprietario, non zero: " + JSON.stringify(proprietari.d));
});

run("B11: due risposte opposte allo stesso preventivo insieme: vale la prima", async () => {
  const orgSvc = await rest(env, admin(env), "orc_client_requests", { method: "POST", body: { org_id: D.A, user_id: U.cliente, contact_name: "Cli", contact_email: mail("cliente"), event_title: "Serata " + stamp } });
  assert.ok(orgSvc.ok, messaggio(orgSvc)); D.REQ = orgSvc.d[0].id;
  const q = await rpc(env, T.ownerA, "orc_quote_save", { request: D.REQ, margin: 20, vat: 22, description: "Duo", notes: "", lines: [{ label: "Violino", qty: 2, fee_cents: 25000 }] });
  assert.ok(q.ok, messaggio(q)); D.Q = q.d;
  assert.ok((await rpc(env, T.ownerA, "orc_quote_send", { quote: D.Q })).ok);
  await gara(U.cliente, `select public.orc_quote_answer('${D.Q}', true);`, U.cliente, `select public.orc_quote_answer('${D.Q}', false);`);
  const st = (await rest(env, admin(env), "orc_quotes?select=status&id=eq." + D.Q)).d[0].status;
  assert.equal(st, "accepted", "la seconda risposta non cancella la prima");
});

run("B11: due clic insieme su «crea la produzione» danno una sola produzione", async () => {
  const q = `select public.orc_production_from_request('${D.REQ}');`;
  await gara(U.ownerA, q, U.adminA, q);
  const prod = await rest(env, admin(env), "orc_productions?select=id&title=eq." + encodeURIComponent("Serata " + stamp));
  assert.equal(prod.d.length, 1, "una sola produzione: " + prod.d.length);
});

run("B11: il codice dell'invito dev'essere esadecimale di 64 caratteri", async () => {
  const r = await rpc(env, T.ownerA, "orc_musician_invite_create", { org: D.A, hash: "z".repeat(64), label: "", email: "", note: "", days: 7 });
  assert.ok(!r.ok && r.d.code === "22023", messaggio(r));
});

/* ───────────────────────────────────────────────────────────────── B12 · funzioni di supporto */
run("B12: le funzioni di supporto non rivelano a un estraneo a chi appartiene un id (il titolare invece le legge)", async () => {
  const prof = await rpc(env, T.musico, "orc_ensure_musician_profile", {});
  assert.ok(prof.ok, messaggio(prof)); D.PROF = prof.d.id;
  const casi = [
    ["orc_musician_org", { mid: D.M }, D.A], ["orc_production_org", { pid: D.PA }, D.A], ["orc_role_org", { rid: D.RA }, D.A],
    ["orc_run_org", { rid: D.RUNA }, D.A],
  ];
  for (const [f, args, atteso] of casi) {
    assert.equal((await rpc(env, T.ownerA, f, args)).d, atteso, f + ": lo staff dell'organizzazione la legge");
    assert.equal((await rpc(env, T.estraneo, f, args)).d, null, f + ": l'estraneo no");
    assert.equal((await rpc(env, T.viewerA, f, args)).d, null, f + ": un «visualizzatore» non è staff");
  }
  assert.equal((await rpc(env, T.musico, "orc_profile_owner", { pid: D.PROF })).d, U.musico, "il proprietario del profilo lo legge");
  assert.equal((await rpc(env, T.estraneo, "orc_profile_owner", { pid: D.PROF })).d, null, "l'estraneo no");
  assert.equal((await rpc(env, T.ownerA, "orc_profile_owner", { pid: D.PROF })).d, null, "nemmeno lo staff: l'account della persona non si dà");
  const mancanti = (await rpc(env, T.musico, "orc_profile_missing", { pid: D.PROF })).d;
  assert.ok(Array.isArray(mancanti) && mancanti.length > 0, "il proprietario vede cosa manca");
  assert.equal((await rpc(env, T.estraneo, "orc_profile_missing", { pid: D.PROF })).d, null, "l'estraneo no");
});

run("B12: copiare l'organico di un'altra organizzazione resta vietato (il confronto con NULL non lascia passare)", async () => {
  const r = await rpc(env, T.ownerA, "orc_duplicate_staffing", { src: D.PB, dst: D.PA });
  assert.ok(!r.ok && r.d.code === "42501", "produzione di B come sorgente: " + messaggio(r));
});

run("B12: inviare la candidatura di un altro resta vietato", async () => {
  const ap = await rpc(env, T.musico, "orc_ensure_musician_profile", {});
  assert.ok(ap.ok);
  assert.ok((await rpc(env, T.ownerA, "orc_set_accepting", { org: D.A, accepting: true, intro: "Benvenuti" })).ok);
  const cand = await rpc(env, T.musico, "orc_apply", { org: D.A });
  assert.ok(cand.ok, messaggio(cand));
  const r = await rpc(env, T.estraneo, "orc_submit_application", { app: cand.d.id, msg: "" });
  assert.ok(!r.ok && r.d.code === "42501", "un estraneo non invia la candidatura di un altro: " + messaggio(r));
  const mio = await rpc(env, T.musico, "orc_submit_application", { app: cand.d.id, msg: "" });
  assert.ok(!(mio.d && mio.d.code === "42501"), "il proprietario non è respinto per autorizzazione: " + messaggio(mio));
});

/* ───────────────────────────────────────────────────────────────── B13 · contenuti di un'altra organizzazione */
run("B13: i risultati del matching non possono riguardare musicisti di un'altra organizzazione", async () => {
  const mio = { musician_id: D.M, eligible: true, score: 10, rank: 1, reasons: [], missing: [], warnings: [] };
  const altro = { ...mio, musician_id: D.MB };
  const ok = await rpc(env, T.ownerA, "orc_matching_save_run", { production: D.PA, role: D.RA, weights: {}, results: [mio] });
  assert.ok(ok.ok, "con un suo musicista passa: " + messaggio(ok));
  const no = await rpc(env, T.ownerA, "orc_matching_save_run", { production: D.PA, role: D.RA, weights: {}, results: [mio, altro] });
  assert.ok(!no.ok && no.d.code === "23503", "con un musicista altrui no: " + messaggio(no));
});

run("B13: un invito non può citare il ciclo di selezione di un'altra organizzazione", async () => {
  const okk = await rpc(env, T.ownerA, "orc_invite", { production: D.PA, role: D.RA, musicians: [D.M], deadline: null, note: "", run: D.RUNA });
  assert.ok(okk.ok, "con il suo ciclo: " + messaggio(okk));
  const no = await rpc(env, T.ownerA, "orc_invite", { production: D.PA, role: D.RA, musicians: [D.M], deadline: null, note: "", run: D.RUNB });
  assert.ok(!no.ok && no.d.code === "42501", "con il ciclo di B no: " + messaggio(no));
});

/* ───────────────────────────────────────────────────────────────── B18 · tetti */
run("B18: richiesta del cliente con copia del palco o elenco di posti enormi: respinta (prima di ogni altro controllo)", async () => {
  const grande = { items: [{ note: "x".repeat(1_200_000) }] };
  const a = await rpc(env, T.cliente, "orc_client_request_create", { project: null, snap: grande, fields: {}, slots: [] });
  assert.ok(!a.ok && /troppo grande/.test(messaggio(a)), "copia enorme: " + messaggio(a).slice(0, 120));
  const posti = Array.from({ length: 301 }, (_, i) => ({ item_id: "i" + i, label: "Posto " + i, qty: 1 }));
  const b = await rpc(env, T.cliente, "orc_client_request_create", { project: null, snap: {}, fields: {}, slots: posti });
  assert.ok(!b.ok && /troppo grande/.test(messaggio(b)), "301 posti: " + messaggio(b).slice(0, 120));
  const c = await rpc(env, T.cliente, "orc_client_request_create", { project: null, snap: {}, fields: {}, slots: posti.slice(0, 300) });
  assert.ok(!/troppo grande/.test(messaggio(c)), "300 posti non sono «troppo grandi» (controllo positivo): " + messaggio(c).slice(0, 120));
});

run("B18: elenchi e testi dello staff hanno un tetto (riconferme, regole, righe del preventivo, invitati)", async () => {
  const uuids = (n) => Array.from({ length: n }, () => "00000000-0000-4000-8000-" + randomBytes(6).toString("hex"));
  const rc = await rpc(env, T.ownerA, "orc_reconfirm_request", { production: D.PA, invitation_ids: uuids(501), note: "" });
  assert.ok(!rc.ok && /troppi inviti/.test(messaggio(rc)), "riconferme: " + messaggio(rc).slice(0, 100));
  assert.ok((await rpc(env, T.ownerA, "orc_reconfirm_request", { production: D.PA, invitation_ids: uuids(5), note: "" })).ok, "5 riconferme: passa");
  const pesi = { a: "x".repeat(25000) };
  const rs = await rpc(env, T.ownerA, "orc_save_ruleset", { org: D.A, ruleset_name: "R", weights: pesi });
  assert.ok(!rs.ok && /pesi troppo grandi/.test(messaggio(rs)), "regole: " + messaggio(rs).slice(0, 100));
  assert.ok((await rpc(env, T.ownerA, "orc_save_ruleset", { org: D.A, ruleset_name: "R", weights: { a: 1 } })).ok, "regole normali: passano");
  const righe = Array.from({ length: 101 }, (_, i) => ({ label: "R" + i, qty: 1, fee_cents: 100 }));
  const qs = await rpc(env, T.ownerA, "orc_quote_save", { request: D.REQ, margin: 20, vat: 22, description: "", notes: "", lines: righe });
  assert.ok(!qs.ok && /troppe righe/.test(messaggio(qs)), "preventivo: " + messaggio(qs).slice(0, 100));
  const inv = await rpc(env, T.ownerA, "orc_invite", { production: D.PA, role: D.RA, musicians: uuids(501), deadline: null, note: "", run: null });
  assert.ok(!inv.ok && /massimo 500/.test(messaggio(inv)), "invitati: " + messaggio(inv).slice(0, 100));
  const mr = await rpc(env, T.ownerA, "orc_matching_save_run", { production: D.PA, role: D.RA, weights: { a: "x".repeat(25000) }, results: [] });
  assert.ok(!mr.ok && /troppo grandi/.test(messaggio(mr)), "pesi del matching: " + messaggio(mr).slice(0, 100));
});

run("B18: presentazione e motivo di un posto liberato sono accorciati; gli elenchi dell'import del palco hanno un tetto", async () => {
  assert.ok((await rpc(env, T.ownerA, "orc_set_accepting", { org: D.A, accepting: true, intro: "y".repeat(1500) })).ok);
  const o = await rest(env, T.ownerA, "orc_organizations?select=application_intro&id=eq." + D.A);
  assert.equal(o.d[0].application_intro.length, 1000);
  const slot = (await rest(env, admin(env), "orc_staffing_slots?select=id&role_id=eq." + D.RA + "&limit=1")).d[0].id;
  assert.ok((await rpc(env, T.ownerA, "orc_assign_slot", { slot, musician: D.M, reason: "" })).ok, "assegna il posto");
  assert.ok((await rpc(env, T.ownerA, "orc_release_slot", { slot, event: "revoked", reason: "r".repeat(900) })).ok, "libera il posto");
  const ev = await rest(env, admin(env), "orc_slot_events?select=reason&slot_id=eq." + slot + "&event=eq.revoked");
  assert.equal(ev.d[0].reason.length, 500, "motivo accorciato");
  const pr = await rest(env, T.ownerA, "stageplot_projects", { method: "POST", body: { user_id: U.ownerA, title: "Prova " + stamp, data: {} } });
  assert.ok(pr.ok, messaggio(pr));
  const gruppi = Array.from({ length: 501 }, (_, i) => ({ id: "g" + i }));
  const imp = await rpc(env, T.ownerA, "orc_stageplot_import", { production: D.PA, project: pr.d[0].id, variant: "V1", groups: gruppi });
  assert.ok(!imp.ok && /troppi gruppi/.test(messaggio(imp)), "troppi gruppi: " + messaggio(imp).slice(0, 100));
  const poco = await rpc(env, T.ownerA, "orc_stageplot_import", { production: D.PA, project: pr.d[0].id, variant: "V1", groups: [] });
  assert.ok(!/troppi gruppi/.test(messaggio(poco)), "elenco vuoto: non è il tetto a fermarlo (controllo positivo): " + messaggio(poco).slice(0, 100));
});

run("pulizia: la gara sui proprietari non lascia l'organizzazione di prova senza nessuno", async () => {
  const p = await rest(env, admin(env), `orc_memberships?select=user_id&org_id=eq.${D.A}&role=eq.owner`);
  assert.ok(p.d.length >= 1);
});
