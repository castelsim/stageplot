/* sic_5 (M8, migrazione 0126): oltre al CANCELLO (`pgrst.db_pre_request`, 0104) le RPC che mandano mail a terzi, cancellano o esportano rifiutano
   il token OAuth (claim `client_id`) DENTRO il corpo, con `sicurezza.rifiuta_token_oauth()` (o `mcp_uid_app()` per le funzioni mcp_*, `mcp_chiavi_mie` compresa dalla 0126).
   Si prova chiamando le funzioni DIRETTAMENTE nel database come `authenticated` (il cancello, che sta davanti all'API, qui non c'entra: è proprio
   il caso «il cancello è sparito»). Con il token → 403 `token_oauth_non_ammesso` prima di qualunque altra cosa; con la sessione dell'app → un altro
   esito (di solito «non autorizzato»: i dati sono finti), mai quel rifiuto. Utenti finti, nessun dato vero. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { run, dbContainer } from "./_bgl.mjs";

/* L'ELENCO, scritto a mano di proposito: una funzione nuova che manda mail, cancella o esporta si aggiunge qui (e alla 0126). */
const FUNZIONI = ["orc_invite", "orc_quote_send", "orc_invitation_action", "orc_invitation_relink", "orc_reconfirm_request", "orc_musician_purge",
  "orc_team_delete", "bgl_elimina", "orc_export_my_data", "orc_request_deletion",
  "orc_add_member_by_email", "inv_membro_aggiungi", "orc_set_member_role", "bgl_annulla", "bgl_sposta", "orc_import_musicians",
  "mcp_chiave_crea", "mcp_chiave_revoca", "mcp_chiave_permessi_imposta", "mcp_permessi_imposta", "mcp_chiavi_mie"];
const MESSAGGIO = "token_oauth_non_ammesso";
const D = "$" + "x" + "$";

function psqlTutto(testo) {
  return new Promise((ok) => {
    const p = spawn("docker", ["exec", "-i", dbContainer(), "psql", "-U", "postgres", "-At"]);
    let out = "", err = "";
    p.stdout.on("data", (d) => { out += d; }); p.stderr.on("data", (d) => { err += d; });
    p.on("close", (code) => ok({ code, out, err }));
    p.stdin.end(testo);
  });
}

/* chiama `f` con tutti gli argomenti nulli come `authenticated` con i claims dati; restituisce «sqlstate|messaggio» ("ok" se non solleva) */
async function chiama(f, claims) {
  const q = `begin;
set local role authenticated;
select set_config('request.jwt.claims', '${JSON.stringify(claims)}', true);
select set_config('request.jwt.claim.sub', '${claims.sub}', true);
do ${D} declare a text; st text; m text; begin
  select string_agg('null::' || format_type(t, null), ', ' order by o) into a from (select unnest(p.proargtypes::oid[]) t, generate_subscripts(p.proargtypes::oid[], 1) o
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = '${f}') x;
  begin execute format('select public.%I(%s)', '${f}', coalesce(a, '')); raise notice 'R:ok';
  exception when others then get stacked diagnostics st = returned_sqlstate, m = message_text; raise notice 'R:%|%', st, m; end;
end ${D};
rollback;`;
  const r = await psqlTutto(q);
  const m = /R:(.*)$/m.exec(r.err);
  assert.ok(m, `${f}: nessun esito: ` + r.err.slice(-400));
  return m[1];
}

run("sic_5 (1): con il token OAuth ognuna delle RPC sensibili dice 403 `token_oauth_non_ammesso` (anche senza il cancello)", async () => {
  const uid = randomUUID();
  for (const f of FUNZIONI) {
    const esito = await chiama(f, { role: "authenticated", aud: "authenticated", sub: uid, client_id: "client-finto" });
    assert.equal(esito, `PT403|${MESSAGGIO}`, `${f}: il token OAuth non è rifiutato → ${esito}`);
  }
});

run("sic_5 (2): con la sessione dell'app (senza `client_id`) la guardia non scatta: la funzione fa il suo lavoro e dà il suo esito", async () => {
  const uid = randomUUID();
  for (const f of FUNZIONI) {
    const esito = await chiama(f, { role: "authenticated", aud: "authenticated", sub: uid });
    assert.ok(!esito.includes(MESSAGGIO), `${f}: la sessione dell'app è rifiutata → ${esito}`);
  }
});

run("sic_5 (3): l'elenco copre tutte le funzioni che mettono mail in coda o cancellano e che un utente può chiamare: ognuna è nell'elenco o ha il suo motivo", async () => {
  /* inventario dal catalogo: funzioni di `public` eseguibili da authenticated, SECURITY DEFINER, il cui testo contiene un `delete from` o una
     coda di notifiche e che usano l'identità (auth.uid / orc_is_staff). Quelle fuori elenco devono stare qui con il motivo. */
  const FUORI = {
    bgl_disdici_mia: "disdetta della PROPRIA prenotazione (l'utente cancella solo il suo)",
    orc_quote_save: "salva la bozza del preventivo (cancella le righe della bozza, non manda nulla)",
    orc_stageplot_unlink: "scollega un collegamento (nessun dato cancellato oltre al legame)",
    mcp_utente_apri: "interna del connettore: è fatta per i token OAuth (ammessa dal cancello)",
    invii_impronta: "copia del palco per «Chi ha quale versione» (0151): cancella solo le proprie copie vecchie, nessuna mail; ai token OAuth risponde solo_app",
    invii_foglio: "copia degli orari di un foglio (0153): cancella solo le proprie copie vecchie, nessuna mail; ai token OAuth risponde solo_app",
    invii_scaletta: "copia della scaletta, solo impronte (0159): cancella solo le proprie copie vecchie, nessuna mail; ai token OAuth risponde solo_app",
  invii_togli: "toglie una propria riga di «Chi ha quale versione» (0151): nessuna mail; ai token OAuth risponde solo_app",
  };

  const r = await psqlTutto(`select coalesce(json_agg(p.proname order by p.proname), '[]') from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.prosecdef
    and has_function_privilege('authenticated', p.oid, 'execute') and (p.prosrc ~* 'delete\\s+from' or p.prosrc ~* 'notif\\w*_status\\s*=\\s*''pending''|notify_status\\s*=\\s*''pending''')
    and (p.prosrc ~* 'auth\\.uid\\(\\)' or p.prosrc ~* 'orc_is_staff');`);
  const trovate = JSON.parse(r.out.trim().split("\n")[0]);
  const scoperte = trovate.filter((n) => !FUNZIONI.includes(n) && !(n in FUORI));
  assert.deepEqual(scoperte, [], "funzione nuova che cancella o mette in coda notifiche: aggiungila a FUNZIONI (e alla migrazione) o a FUORI con il motivo");
});
