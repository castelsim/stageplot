/* MCP L2d (migrazione 0114): le quote dei disegni NUOVI (chiamate dal Worker a cache mancata, prima di Chromium). `mcp_utente_render_conta` (token OAuth) e
   `mcp_render_conta` (chiave `spk_…`) contano in `mcp_render_nuovi` con un solo comando atomico per contatore: 10 al giorno per account fuori riserva,
   32 in tutto per chi è fuori riserva, 30 per gli account in `mcp_abilitati` (riserva). Numeri in `mcp_impostazioni`. Il giorno è il giorno UTC.
   Qui i tetti si abbassano a pochi disegni per non fare centinaia di chiamate; il banco con i numeri di serie e le chiamate in parallelo è
   `STAGEPLOT/analisi/2026-12-21_MCP/_lavoro/l2d/banco.sh`. Utenti @example.invalid, dati finti. */
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { env, run, rest, rpc, psql, account, stamp } from "./_bgl.mjs";

const s = stamp();
async function sql(q) { const r = await psql(q); assert.equal(r.code, 0, r.err || q); const t = r.out.trim(); return t ? JSON.parse(t) : null; }
const abilita = (uid) => psql(`insert into public.mcp_abilitati (user_id) values ('${uid}') on conflict do nothing;`);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
function oauth(uid, sid) {
  const h = b64({ alg: "HS256", typ: "JWT" }), p = b64({ role: "authenticated", aud: "authenticated", sub: uid, exp: Math.floor(Date.now() / 1000) + 900, client_id: "client-finto", session_id: sid });
  return `${h}.${p}.${createHmac("sha256", env.JWT_SECRET).update(h + "." + p).digest("base64url")}`;
}
async function tokenViva(uid) {
  const sid = randomUUID();
  const r = await psql(`insert into auth.sessions (id, user_id, created_at, updated_at) values ('${sid}', '${uid}', now(), now());`);
  assert.equal(r.code, 0, r.err);
  return oauth(uid, sid);
}
async function chiave(a) { const r = await rpc(env, a.tok, "mcp_chiave_crea", { p_nome: "Prova" }); assert.equal(r.d.ok, true, JSON.stringify(r.d)); return r.d.chiave; }
const conta = (tok) => rpc(env, tok, "mcp_utente_render_conta", {});
const contaChiave = (k) => rpc(env, env.ANON_KEY, "mcp_render_conta", { p_chiave: k });
const imposta = (g, a, r) => psql(`update public.mcp_impostazioni set valore = case chiave when 'render_tetto_globale' then ${g} when 'render_tetto_account' then ${a} when 'render_riserva' then ${r} end where chiave in ('render_tetto_globale','render_tetto_account','render_riserva'); delete from public.mcp_render_nuovi;`);
const serie = () => imposta(32, 10, 30);
const giorno = "(now() at time zone 'UTC')::date";
const n = (chiave) => sql(`select coalesce((select n from public.mcp_render_nuovi where giorno = ${giorno} and chiave = '${chiave}'), 0);`);

run("0114: valori di serie 32 / 10 / 30; impostazioni e contatori non si leggono né si scrivono dall'API (anon, sessione, token OAuth)", async () => {
  // `palco_scrittura` e `palco_scritture_minuto` li accende per qualche secondo rls-mcp-palco-scrittura (i file girano in parallelo): qui si controlla che esistano, non il valore del momento
  const imp = await sql(`select json_object_agg(chiave, valore) from public.mcp_impostazioni;`);
  assert.ok([0, 1].includes(imp.palco_scrittura) && [30, 1000].includes(imp.palco_scritture_minuto), "interruttore e tetto del palco presenti");
  delete imp.palco_scrittura; delete imp.palco_scritture_minuto;
  assert.deepEqual(imp, { render_tetto_globale: 32, render_tetto_account: 10, render_riserva: 30, render_tetto_vivo: 10, render_tetto_vivo_account: 3, render_tetto_vivo_nuovi: 4, render_tetto_nuovi: 16, spazi: 0, palco_storico: 1, feedback_snapshot_giorni: 0, palco_scritture_giorno: 300, palco_bozza_agente_ore: 12, invii: 0, invii_fogli: 0, invii_scaletta: 0, spazi_orari: 0, condivisi: 0, cancella_account: 0, condivisi_mail: 0, condivisi_proposte: 0, condivisi_pasti: 0 });   // invii (0151): spento di serie; 0146: porta di scrittura del palco, spenta di serie   // palco_storico: acceso dalla 0142 (25/12); spazi (0125): interruttore degli spazi dedicati, spento di serie
  const a = await account("qt-tab", s), tok = await tokenViva(a.uid);
  for (const t of [a.tok, tok, env.ANON_KEY]) for (const tab of ["mcp_impostazioni", "mcp_render_nuovi"]) {
    const l = await rest(env, t, tab + "?select=*");
    assert.ok(!l.ok || (Array.isArray(l.d) && l.d.length === 0), `${tab} lettura → ${l.status}`);
    const w = await rest(env, t, tab, { method: "POST", body: tab === "mcp_impostazioni" ? { chiave: "render_riserva", valore: 100000 } : { giorno: "2026-12-24", chiave: "g", n: 0 } });
    assert.ok(!w.ok, `${tab} scrittura → ${w.status}`);
    const u = await rest(env, t, tab + "?chiave=eq.render_riserva", { method: "PATCH", body: { valore: 100000 } });
    assert.ok(!u.ok || u.status === 204 && (await sql(`select valore from public.mcp_impostazioni where chiave = 'render_riserva';`)) === 30, `${tab} modifica → ${u.status}`);
  }
  assert.equal(await sql(`select valore from public.mcp_impostazioni where chiave = 'render_riserva';`), 30, "la riserva è rimasta 30");
  for (const f of ["mcp_render_conta_per"]) {
    const r = await rpc(env, a.tok, f, { p_uid: a.uid });
    assert.ok(!r.ok && [401, 403, 404].includes(r.status), f + " non è esposta: " + r.status);
  }
});

run("0114: 10 disegni nuovi al giorno per account (token e chiave sommati); l'11° è limite_disegni (non troppe_richieste né limite_servizio)", async () => {
  await serie();
  const b = await account("qt-acc-b", s), tok = await tokenViva(b.uid);
  for (let i = 0; i < 10; i++) { const r = await conta(tok); assert.equal(r.d.ok, true, "n. " + (i + 1)); assert.equal(r.d.riserva, false, "fuori riserva"); }
  assert.equal((await conta(tok)).d.errore, "limite_disegni");
  assert.equal(await n("u:" + b.uid), 10);
  assert.equal(await n("g"), 10);
  // sessione normale e chiave sbagliata non toccano niente
  assert.equal((await conta(b.tok)).d.errore, "solo_oauth");
  assert.equal((await contaChiave("spk_" + "0".repeat(64))).d.errore, "chiave_non_valida");
  assert.equal(await n("g"), 10);
});

run("0114: tetto globale: oltre il tetto è limite_servizio e chi chiama a vuoto non consuma né la propria quota né quella altrui", async () => {
  await imposta(3, 2, 30);
  const u = [await account("qt-g1", s), await account("qt-g2", s), await account("qt-g3", s)], e = await account("qt-g4", s);
  const t = await Promise.all(u.map((x) => tokenViva(x.uid))), te = await tokenViva(e.uid);
  assert.equal((await conta(t[0])).d.ok, true); assert.equal((await conta(t[0])).d.ok, true);   // 2 (tetto dell'account)
  assert.equal((await conta(t[1])).d.ok, true);                                                 // 3 = tetto globale
  assert.equal((await conta(t[2])).d.errore, "limite_servizio");
  for (let i = 0; i < 6; i++) assert.equal((await conta(te)).d.errore, "limite_servizio");
  assert.equal(await n("u:" + e.uid), 0, "E non ha consumato la propria quota");
  assert.equal(await n("u:" + u[2].uid), 0);
  assert.equal(await n("g"), 3, "il globale non supera il tetto");
  assert.equal(await n("u:" + u[0].uid), 2); assert.equal(await n("u:" + u[1].uid), 1);
  await serie();
});

run("0114: riserva (account in mcp_abilitati): conta a parte, funziona col globale pieno, non ha i 10 per account; oltre è limite_servizio; chi non è abilitato non la usa", async () => {
  await imposta(2, 1, 3);
  const r1 = await account("qt-r1", s); await abilita(r1.uid); const k = await chiave(r1), t = await tokenViva(r1.uid);
  const x = await account("qt-x", s), y = await account("qt-y", s), tx = await tokenViva(x.uid), ty = await tokenViva(y.uid);
  assert.equal((await conta(tx)).d.ok, true); assert.equal((await conta(ty)).d.ok, true);   // globale 2/2 pieno
  assert.equal((await conta(tx)).d.errore, "limite_disegni");
  const r1t = await conta(t); assert.equal(r1t.d.ok, true, "riserva 1 (token)"); assert.equal(r1t.d.riserva, true, "la risposta dice «riserva»: la valvola a tempo del Worker non la ferma");
  assert.equal((await contaChiave(k)).d.ok, true, "riserva 2 (chiave)");
  assert.equal((await conta(t)).d.ok, true, "riserva 3: oltre il tetto per account di 1");
  assert.equal((await conta(t)).d.errore, "limite_servizio", "4° della riserva");
  assert.equal((await contaChiave(k)).d.errore, "limite_servizio");
  assert.equal(await n("r"), 3); assert.equal(await n("g"), 2, "la riserva non tocca il globale");
  assert.equal(await n("u:" + r1.uid), 0);
  await serie();
});

run("0114: chiamate in parallelo: 12 account × 5 chiamate con tetto globale 8 → esattamente 8 ok e contatore 8", async () => {
  await imposta(8, 5, 30);
  const conti = await Promise.all(Array.from({ length: 12 }, async (_, i) => { const a = await account("qt-p" + i, s); return tokenViva(a.uid); }));
  const esiti = await Promise.all(conti.flatMap((t) => Array.from({ length: 5 }, () => conta(t))));
  const ok = esiti.filter((r) => r.d.ok === true).length;
  assert.equal(ok, 8, "ok: " + ok);
  assert.ok(esiti.every((r) => r.d.ok === true || r.d.errore === "limite_servizio"));
  assert.equal(await n("g"), 8);
  assert.equal(await sql(`select coalesce(sum(n), 0) from public.mcp_render_nuovi where giorno = ${giorno} and chiave like 'u:%';`), 8, "la somma dei conti degli account = il globale (nessuna quota rimasta «bruciata»)");
  await serie();
});

run("0114: il giorno è il giorno UTC (non Roma) e i contatori oltre 2 giorni si potano da soli", async () => {
  await serie();
  const a = await account("qt-gg", s), tok = await tokenViva(a.uid);
  await psql(`insert into public.mcp_render_nuovi values (${giorno} - 5, 'g', 40), (${giorno} - 1, 'g', 7);`);
  assert.equal((await conta(tok)).d.ok, true);
  assert.equal(await sql(`select count(*) from public.mcp_render_nuovi where giorno = ${giorno} - 5;`), 0, "potato");
  assert.equal(await sql(`select n from public.mcp_render_nuovi where giorno = ${giorno} - 1 and chiave = 'g';`), 7, "ieri resta, non tocca oggi");
  assert.equal(await n("g"), 1);
  await serie();
});
