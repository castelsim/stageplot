// «Cancella il mio account» (0165), provato contro un database VERO locale (`supabase start`): due account finti nati
// dall'autenticazione, dati in ogni tabella che li riguarda, file nello storage. A si cancella passando dalle stesse funzioni
// della pagina e dallo stesso codice del giro notturno, con guasti a metà; B non deve perdere niente.
// Si lancia con `zsh supabase/tests/cancella_account/prova.sh`. Solo in locale: rifiuta qualunque altro indirizzo.

import { createClient } from "jsr:@supabase/supabase-js@2.108.2";
import { type CancellaDeps, eseguiCancellazioni, type Mail } from "../../functions/_shared/cancella-account.ts";
import { fileDepsDaStorage } from "../../functions/_shared/file-utente.ts";

const API = Deno.env.get("SB_URL") ?? "", SERVICE = Deno.env.get("SB_SERVICE") ?? "", ANON = Deno.env.get("SB_ANON") ?? "";
const DB = Deno.env.get("SB_DB_CONTAINER") ?? "";
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(API)) throw new Error("solo sullo stack locale");

function ok(c: unknown, m: string): asserts c {
  if (!c) throw new Error(m);
}
const uguale = (a: unknown, b: unknown, m: string) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: ${JSON.stringify(a)} invece di ${JSON.stringify(b)}`);

async function sql(testo: string): Promise<string> {
  const p = new Deno.Command("docker", {
    args: ["exec", "-i", DB, "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-qtA"],
    stdin: "piped", stdout: "piped", stderr: "piped",
  }).spawn();
  const w = p.stdin.getWriter();
  await w.write(new TextEncoder().encode(testo));
  await w.close();
  const r = await p.output();
  if (!r.success) throw new Error("sql: " + new TextDecoder().decode(r.stderr));
  return new TextDecoder().decode(r.stdout).trim();
}

const slug = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (n) => "abcdefghjkmnpqrstuvwxyz23456789"[n % 31]).join("");
const servizio = createClient(API, SERVICE, { auth: { persistSession: false } });
const persona = () => createClient(API, ANON, { auth: { persistSession: false, autoRefreshToken: false } });

async function nasce(nome: string) {
  const email = `${nome}-${crypto.randomUUID().slice(0, 8)}@example.test`, password = crypto.randomUUID();
  const c = await servizio.auth.admin.createUser({ email, password, email_confirm: true });
  ok(!c.error && c.data.user, "creazione: " + c.error?.message);
  const cli = persona();
  const l = await cli.auth.signInWithPassword({ email, password });
  ok(!l.error, "accesso: " + l.error?.message);
  return { id: c.data.user.id, email, password, cli };
}

async function carica(bucket: string, path: string, tipo: string) {
  const r = await servizio.storage.from(bucket).upload(path, new Blob(["finto"], { type: tipo }), { contentType: tipo });
  ok(!r.error, `carico ${bucket}/${path}: ${r.error?.message}`);
}
const nomiFile = () => sql("select coalesce(string_agg(bucket_id||'/'||name, ',' order by bucket_id, name),'') from storage.objects")
  .then((s) => s ? s.split(",") : []);

/* tutte le righe di tutte le tabelle public, per contare ciò che non doveva muoversi */
const FOTO = `select coalesce(jsonb_agg(x order by x), '[]') from (select t || ' ' || r as x from prova.righe()) q`;
const PREPARA_FOTO = `
create schema if not exists prova;
create or replace function prova.righe() returns table (t text, r text) language plpgsql as $f$
declare n text; begin
  for n in select tablename from pg_tables where schemaname = 'public' and tablename <> 'mcp_impostazioni' order by 1 loop
    return query execute format('select %L::text, (to_jsonb(x) - ''updated_at'')::text from public.%I x', n, n);
  end loop;
end $f$;`;

const progetto = (uid: string, titolo: string, extra = "") =>
  `insert into public.stageplot_projects (user_id, title, data${extra ? ", " + extra.split("=")[0] : ""}) values ('${uid}', '${titolo}', '{"v":1,"nome":"${titolo}"}'${extra ? ", " + extra.split("=")[1] : ""}) returning id`;

Deno.test({ name: "cancella account: nasce, sparisce del tutto, gli altri non perdono niente", sanitizeOps: false, sanitizeResources: false }, async (t) => {
  await sql(PREPARA_FOTO);
  await sql("update public.mcp_impostazioni set valore = 0 where chiave = 'cancella_account'; delete from public.account_cancellazioni;");
  await sql("insert into public.geo_comuni (istat, nome, provincia, regione, lat, lon) select '000001','Prova','PR','Prova',45,11 where not exists (select 1 from public.geo_comuni) on conflict do nothing;").catch(() => "");

  const B = await nasce("bruno");
  /* A nasce ora, ancora senza niente: B ha righe sue scritte con quello che oggi è l'indirizzo di A (l'aveva prima di cambiarlo) */
  const A = await nasce("anna");
  const bP = await sql(progetto(B.id, "Concerto di Bruno"));
  const bOrg = crypto.randomUUID(), bProd = crypto.randomUUID(), bEv = crypto.randomUUID(), bInv = crypto.randomUUID();
  await sql(`
    insert into public.stageplot_contacts (user_id) values ('${B.id}');
    insert into public.stageplot_schede (project_id, user_id) values ('${bP}', '${B.id}');
    insert into public.orc_organizations (id, name, slug) values ('${bOrg}', 'Orchestra di Bruno', 'bruno-${bOrg.slice(0, 8)}');
    insert into public.orc_memberships (org_id, user_id, role) values ('${bOrg}', '${B.id}', 'owner');
    insert into public.orc_productions (id, org_id, title) values ('${bProd}', '${bOrg}', 'Stagione');
    insert into public.inv_inventari (id, user_id, nome, slug) values ('${bInv}', '${B.id}', 'Magazzino Bruno', '${slug()}');
    insert into public.bgl_organizzatori (user_id, abilitato) values ('${B.id}', true);
    insert into public.bgl_eventi (id, slug, user_id, titolo, inizio, chiusura, luogo, pianta, posti_totali)
      values ('${bEv}', '${slug()}', '${B.id}', 'Saggio', now() + interval '30 days', now() + interval '29 days', 'Sala', '{}', 10);
  `);
  await sql(`
    insert into public.feedback (message, user_id, user_email) values ('di Bruno, col vecchio indirizzo', '${B.id}', '${A.email}');
    insert into public.consultation_requests (name, email, user_id, notes, attachments, paid) values ('Bruno Finto', '${A.email}', '${B.id}', 'nota di Bruno', '[]', false);
  `);
  /* i collegamenti agli assistenti: chiave, permesso, contatori e il consenso OAuth */
  const cliente = crypto.randomUUID();
  await sql(`
    do $$ begin
      if exists (select 1 from information_schema.columns where table_schema = 'auth' and table_name = 'oauth_clients' and column_name = 'token_endpoint_auth_method') then
        execute $q$insert into auth.oauth_clients (id, registration_type, redirect_uris, grant_types, token_endpoint_auth_method) values ('${cliente}', 'dynamic', 'https://assistente.esempio.test/cb', 'authorization_code', 'none')$q$;
      else
        execute $q$insert into auth.oauth_clients (id, registration_type, redirect_uris, grant_types) values ('${cliente}', 'dynamic', 'https://assistente.esempio.test/cb', 'authorization_code')$q$;
      end if;
    end $$;
  `);
  const collega = async (uid: string, impronta: string) => {
    const chiave = crypto.randomUUID();
    await sql(`
      insert into public.mcp_abilitati (user_id) values ('${uid}');
      insert into public.mcp_bloccati (user_id, motivo) values ('${uid}', 'prova');
      insert into public.mcp_chiavi (id, user_id, impronta, prefisso, nome) values ('${chiave}', '${uid}', repeat('${impronta}', 64), 'spk_prova', 'Chiave finta');
      insert into public.mcp_uso (chiave_id, minuto, n) values ('${chiave}', date_trunc('minute', now()), 1);
      insert into public.mcp_uso_utente (user_id, minuto, n) values ('${uid}', date_trunc('minute', now()), 1);
      insert into public.mcp_palco_uso (user_id, minuto, n) values ('${uid}', date_trunc('minute', now()), 1);
      insert into public.mcp_permessi (user_id, client_id, scrittura) values ('${uid}', '${cliente}', true);
      insert into public.mcp_render_nuovi (giorno, chiave, n) values (current_date, 'u:${uid}', 1);
      insert into auth.oauth_consents (id, user_id, client_id, scopes) values (gen_random_uuid(), '${uid}', '${cliente}', 'email');
    `);
  };
  const collegamenti = (uid: string) => sql(`select concat_ws(' ',
    (select count(*) from public.mcp_chiavi where user_id = '${uid}'),
    (select count(*) from public.mcp_uso u join public.mcp_chiavi c on c.id = u.chiave_id where c.user_id = '${uid}'),
    (select count(*) from public.mcp_permessi where user_id = '${uid}'),
    (select count(*) from public.mcp_abilitati where user_id = '${uid}'),
    (select count(*) from public.mcp_bloccati where user_id = '${uid}'),
    (select count(*) from public.mcp_uso_utente where user_id = '${uid}'),
    (select count(*) from public.mcp_palco_uso where user_id = '${uid}'),
    (select count(*) from public.mcp_render_nuovi where chiave = 'u:${uid}'),
    (select count(*) from auth.oauth_consents where user_id = '${uid}'),
    (select count(*) from auth.sessions where user_id = '${uid}') > 0,
    (select count(*) from auth.refresh_tokens where user_id = '${uid}') > 0)`);
  await collega(B.id, "b");
  await carica("bgl-locandine", `${B.id}/locandina.webp`, "image/webp");
  await carica("prg-immagini", `${B.id}/foto.webp`, "image/webp");
  const fileDiB = await nomiFile();
  const prima: string[] = JSON.parse(await sql(FOTO));
  ok(prima.length > 8, "la foto di prima è vuota");

  /* ---------------------------------------------------------------- A si riempie di dati dappertutto */
  await collega(A.id, "a");
  uguale(await collegamenti(A.id), "1 1 1 1 1 1 1 1 1 t t", "A ha i suoi collegamenti");
  const aP = await sql(progetto(A.id, "Concerto di Anna", "venue_image='data:image/png;base64,AAAA'"));
  await sql(progetto(A.id, "Vecchio di Anna", "deleted_at=now()"));
  await sql(progetto(A.id, "Bloccato di Anna", "is_locked=true"));
  const aOrg = crypto.randomUUID(), aProd = crypto.randomUUID(), aEv = crypto.randomUUID(), aInv = crypto.randomUUID(),
    aReq = crypto.randomUUID(), bart = crypto.randomUUID(), aart = crypto.randomUUID(), shot = `2026-12-30/${crypto.randomUUID()}.jpg`, aCont = crypto.randomUUID();
  await carica("bgl-locandine", `${A.id}/locandina.webp`, "image/webp");
  await carica("prg-immagini", `${A.id}/foto.webp`, "image/webp");
  await carica("orc-files", `profiles/${A.id}/cv/cv.pdf`, "application/pdf");
  await carica("consultation-uploads", `${A.id}/brief.pdf`, "application/pdf");
  await carica("consultation-uploads", `richiesta-anna/vecchio.pdf`, "application/pdf");
  await carica("feedback-shots", shot, "image/jpeg");
  await sql(`
    update public.stageplot_projects set share_token = 'tok${crypto.randomUUID().replace(/-/g, "")}' where id = '${aP}';
    insert into public.stageplot_schede (project_id, user_id) values ('${aP}', '${A.id}');
    insert into public.stageplot_contacts (id, user_id) values ('${aCont}', '${A.id}');
    insert into public.stageplot_item_contacts (user_id, project_id, item_id, contact_id) values ('${A.id}', '${aP}', 'x1', '${aCont}');
    insert into public.stageplot_dept_assign (user_id, project_id, dept_key, contact_id) values ('${A.id}', '${aP}', 'audio', '${aCont}');
    insert into public.stageplot_condivisi (project_id, user_id, email, parti, stato) values ('${aP}', '${B.id}', '${B.email}', '{palco}', 'attivo');
    insert into public.stageplot_condivisi (project_id, user_id, email, parti, stato) values ('${bP}', '${A.id}', '${A.email}', '{palco}', 'attivo');
    insert into public.analytics_events (event, user_id, session_id) values ('apri', '${A.id}', 'sess-anna');
    insert into public.mcp_link_vivi (user_id, project_id, codice) values ('${A.id}', '${aP}', '${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}');
    insert into public.mcp_render_uso (user_id) values ('${A.id}');
    insert into public.feedback (message, user_id, user_email, project_id, screenshot_path) values ('non mi salva', '${A.id}', '${A.email}', '${aP}', '${shot}');
    insert into public.feedback (message, user_email) values ('scritto da fuori', '${A.email}');
    insert into public.consultation_requests (name, email, user_id, notes, attachments, paid) values ('Anna Finta', '${A.email}', '${A.id}', 'mia nota', '["richiesta-anna/vecchio.pdf"]', false);
    insert into public.consultation_requests (name, email, user_id, project_id, notes, paid, status, share_expires_at, amount)
      values ('Anna Finta', '${A.email}', '${A.id}', '${aP}', 'nota pagata', true, 'paid', now() + interval '20 days', 5000);
    insert into public.consultation_payments (stripe_session_id, email) values ('cs_test_${A.id.slice(0, 8)}', '${A.email}');
    insert into public.prg_programmi (slug, user_id, dati) values ('${slug()}', '${A.id}', '{"v":1}');
    insert into public.inv_inventari (id, user_id, nome, slug) values ('${aInv}', '${A.id}', 'Magazzino Anna', '${slug()}');
    insert into public.inv_membri (inventario_id, email) values ('${aInv}', '${B.email}');
    insert into public.inv_tipi (inventario_id, prefisso, singolare, plurale) values ('${aInv}', 'CAV', 'cavo', 'cavi');
    insert into public.inv_articoli (id, inventario_id, tipo, numero, codice) values ('${aart}', '${aInv}', 'CAV', 1, 'CAV-001');
    insert into public.inv_movimenti (inventario_id, articolo_id, tipo, autore) values ('${aInv}', '${aart}', 'consegna', '${A.email}'), ('${aInv}', '${aart}', 'rientro', '${B.email}');
    insert into public.inv_membri (inventario_id, email) values ('${bInv}', '${A.email}');
    insert into public.inv_tipi (inventario_id, prefisso, singolare, plurale) values ('${bInv}', 'CAV', 'cavo', 'cavi');
    insert into public.inv_articoli (id, inventario_id, tipo, numero, codice) values ('${bart}', '${bInv}', 'CAV', 1, 'CAV-001');
    insert into public.inv_movimenti (inventario_id, articolo_id, tipo, autore) values ('${bInv}', '${bart}', 'consegna', '${A.email}');
    insert into public.bgl_organizzatori (user_id, abilitato) values ('${A.id}', true);
    insert into public.bgl_eventi (id, slug, user_id, titolo, inizio, chiusura, luogo, pianta, posti_totali)
      values ('${aEv}', '${slug()}', '${A.id}', 'Concerto in piazza', now() + interval '20 days', now() + interval '19 days', 'Piazza', '{}', 10);
    insert into public.bgl_prenotazioni (evento_id, codice, posti, user_id, nome, cognome, email, email_norm, token_hash)
      values ('${aEv}', 'ABCDE2', '{A1}', '${B.id}', 'Bruno', 'Finto', '${B.email}', '${B.email}', repeat('b', 64));
    insert into public.bgl_prenotazioni (id, evento_id, codice, posti, user_id, nome, cognome, email, email_norm, token_hash)
      values ('${aReq}', '${bEv}', 'ABCDE3', '{B1}', '${A.id}', 'Anna', 'Finta', '${A.email}', '${A.email}', repeat('c', 64));
    insert into public.bgl_posti (evento_id, posto, prenotazione_id) values ('${bEv}', 'B1', '${aReq}');
    insert into public.sp_requests (id, user_id, project_id, token_hash) values ('${crypto.randomUUID()}', '${A.id}', '${aP}', repeat('d', 64));
    insert into public.sp_orari_prova (user_id) values ('${A.id}');

    -- Orchestre: la sua (sola), quella di Bruno dove è amministratrice e ha cambiato le condizioni, il suo profilo con una candidatura
    insert into public.orc_organizations (id, name, slug, created_by) values ('${aOrg}', 'Gruppo di Anna', 'anna-${aOrg.slice(0, 8)}', '${A.id}');
    insert into public.orc_memberships (org_id, user_id, role) values ('${aOrg}', '${A.id}', 'owner');
    insert into public.orc_productions (id, org_id, title, created_by) values ('${aProd}', '${aOrg}', 'Prova di Anna', '${A.id}');
    insert into public.orc_condition_versions (org_id, production_id, version, snapshot, changed_by) values ('${aOrg}', '${aProd}', 90, '{}', '${A.id}');
    insert into public.orc_memberships (org_id, user_id, role) values ('${bOrg}', '${A.id}', 'admin');
    insert into public.orc_condition_versions (org_id, production_id, version, snapshot, changed_by) values ('${bOrg}', '${bProd}', 90, '{}', '${A.id}');
    insert into public.orc_musician_profiles (user_id, email) values ('${A.id}', '${A.email}');
    insert into public.orc_consents (user_id, kind, version) values ('${A.id}', 'privacy', 'v1');
    insert into public.orc_musicians (org_id, first_name, last_name, user_id) values ('${bOrg}', 'Anna', 'Finta', '${A.id}');
    insert into public.orc_applications (id, org_id, profile_id) select '${aCont}', '${bOrg}', p.id from public.orc_musician_profiles p where p.user_id = '${A.id}';
    insert into public.orc_application_events (application_id, to_status) values ('${aCont}', 'submitted');
    insert into public.orc_client_requests (id, org_id, user_id, contact_name, contact_email, event_title) values ('${aCont}', '${bOrg}', '${A.id}', 'Anna Finta', '${A.email}', 'Matrimonio');
    insert into public.orc_client_request_slots (request_id) values ('${aCont}');
    insert into public.orc_audit_log (action, entity, actor_id, org_id) values ('prova', 'prova', '${A.id}', '${bOrg}');
  `);

  /* 0166: la rubrica di chi invita, i «No, grazie» e il registro delle mail */
  await sql(`
    insert into public.stageplot_collaboratori (user_id, nome, email) values ('${A.id}', 'Bruno', '${B.email}'), ('${B.id}', 'Anna', '${A.email}'), ('${B.id}', 'Carla', 'carla@example.test');
    insert into public.stageplot_mail_no (impronta, titolare, perche) values (public.cnd_impronta_mail('${A.email}'), '${B.id}', 'rifiuto'), (repeat('1', 64), '${A.id}', 'rifiuto');
    insert into public.stageplot_mail_inviate (invito, titolare, impronta, esito) values (gen_random_uuid(), '${A.id}', repeat('2', 64), 'inviata');`);

  /* 0167: le proposte. Di A sul concerto di B (una in attesa, una entrata) e di B sul concerto di A */
  await sql(`
    insert into public.stageplot_proposte (invio, project_id, condiviso_id, gesto, campi, parti, nome, prima, voluto, messaggio, stato)
      select gen_random_uuid(), c.project_id, c.id, '{}', '{ora}', '{orari}', 'Prove di ' || x.chi, '{"ora":"17:00"}', jsonb_build_object('ora', x.ora), x.msg, x.stato
        from (values ('${bP}', 'Bruno', '18:00', 'scrivimi a ${A.email}', 'in_attesa'), ('${bP}', 'Bruno', '19:00', 'grazie, ${A.email}', 'entrata'), ('${aP}', 'Anna', '20:00', 'di Bruno', 'in_attesa')) x(progetto, chi, ora, msg, stato)
        join public.stageplot_condivisi c on c.project_id = x.progetto::uuid;`);

  /* 0168: a quali pasti va A sul concerto di B (e B su quello di A) */
  await sql(`update public.stageplot_condivisi set pasti_solo = true, pasti_segnati = '[{"nome":"cena","giorno":null}]' where project_id in ('${aP}', '${bP}');`);

  /* il gancio per le tabelle che verranno: un passo e uno scarico finti, trovati dal nome */
  await sql(`
    create table prova.passi (uid uuid, email text, inviti bigint);
    create function public.account_cancella_passo_zz_prova(p_uid uuid, p_email text) returns void language sql as $f$
      insert into prova.passi select p_uid, p_email, (select count(*) from public.stageplot_condivisi c where c.email = p_email) $f$;
    create function public.account_cancella_scarico_zz_prova(p_uid uuid) returns jsonb language sql stable as $f$ select jsonb_build_object('zz_prova', p_uid, 'progetti', 'mai') $f$;
    revoke all on function public.account_cancella_passo_zz_prova(uuid, text), public.account_cancella_scarico_zz_prova(uuid) from public, anon, authenticated, service_role;`);

  const esistono = async () => Number(await sql(`select count(*) from auth.users where id = '${A.id}'`));
  const rpcA = async (fn: string, args: Record<string, unknown> = {}) => {
    const r = await A.cli.rpc(fn, args);
    ok(!r.error, `${fn}: ${r.error?.message}`);
    return r.data as Record<string, unknown>;
  };
  const posta: Mail[] = [];
  let guasto: "" | "file" | "account" | "posta" = "";
  const file = fileDepsDaStorage(servizio);
  const deps: CancellaDeps = {
    rpc: async (fn, args) => {
      const r = await servizio.rpc(fn, args);
      return { data: r.data as unknown, error: r.error ? { message: r.error.message } : null };
    },
    file: { elenca: file.elenca, rimuovi: (b, n) => guasto === "file" ? Promise.resolve({ error: { message: "storage giù" } }) : file.rimuovi(b, n) },
    elimina: async (uid) => {
      if (guasto === "account") return { error: { message: "autenticazione giù" } };
      const { error } = await servizio.auth.admin.deleteUser(uid);
      return !error || error.status === 404 ? { error: null } : { error: { message: error.message } };
    },
    manda: (m) => {
      if (guasto === "posta") return Promise.resolve(false);
      posta.push(m);
      return Promise.resolve(true);
    },
    log: (m) => console.log("   [log] " + m),
  };

  await t.step("a interruttore spento non si chiede e non si cancella", async () => {
    uguale(await rpcA("account_cancella_stato"), { ok: true, attiva: false }, "stato");
    uguale((await rpcA("account_cancella_chiedi", { p_parola: "CANCELLA" })).errore, "spenta", "chiedi");
    await sql(`insert into public.account_cancellazioni (user_id, esegui_dal) values ('${A.id}', now() - interval '1 day')`);
    uguale((await eseguiCancellazioni(deps)).account_cancellati, 0, "giro a interruttore spento");
    uguale(await esistono(), 1, "account");
    await sql("delete from public.account_cancellazioni");
  });

  await sql("update public.mcp_impostazioni set valore = 1 where chiave = 'cancella_account'");

  await t.step("lo stato dice che cosa c'è; lo spettacolo futuro con prenotati blocca", async () => {
    const s = await rpcA("account_cancella_stato");
    const r = s.riepilogo as Record<string, number>;
    uguale([r.progetti, r.cestino, r.condivisi_dati, r.condivisi_ricevuti, r.inventari, r.spettacoli, r.prenotazioni, r.consulenze_pagate], [2, 1, 1, 1, 1, 1, 1, 1], "riepilogo");
    uguale((s.blocchi as { tipo: string }[]).map((b) => b.tipo), ["spettacolo"], "blocchi");
    uguale((await rpcA("account_cancella_chiedi", { p_parola: "CANCELLA" })).errore, "bloccata", "chiedi");
    await sql(`update public.bgl_eventi set inizio = now() - interval '2 days', chiusura = now() - interval '3 days' where id = '${aEv}'`);
    uguale([r.inventari_persone, r.orchestre_sole, r.orchestre_altrui], [1, 1, 1], "altri coinvolti");
  });

  const blocchi = async () => ((await rpcA("account_cancella_stato")).blocchi as { tipo: string }[]).map((b) => b.tipo);

  await t.step("un preventivo già mandato e i musicisti convocati bloccano: sono cose anche di altri", async () => {
    await sql(`insert into public.orc_quotes (org_id, request_id, status) values ('${bOrg}', '${aCont}', 'sent')`);
    uguale(await blocchi(), ["preventivo"], "preventivo mandato");
    await sql(`update public.orc_quotes set status = 'draft' where org_id = '${bOrg}'`);
    uguale(await blocchi(), [], "in bozza non blocca");
    const ruolo = crypto.randomUUID(), mus = crypto.randomUUID();
    await sql(`
      insert into public.orc_production_dates (production_id, starts_at) values ('${aProd}', now() + interval '10 days');
      insert into public.orc_staffing_roles (id, production_id, name) values ('${ruolo}', '${aProd}', 'Violino');
      insert into public.orc_musicians (id, org_id, first_name, last_name) values ('${mus}', '${aOrg}', 'Carla', 'Finta');
      insert into public.orc_invitations (org_id, production_id, role_id, musician_id, status, token_hash) values ('${aOrg}', '${aProd}', '${ruolo}', '${mus}', 'confirmed', repeat('e', 64));
    `);
    uguale(await blocchi(), ["convocati"], "convocati");
    await sql(`delete from public.orc_production_dates where production_id = '${aProd}'`);
    uguale(await blocchi(), ["convocati"], "convocati senza date");
    await sql(`update public.orc_invitations set status = 'cancelled' where org_id = '${aOrg}'`);
    uguale(await blocchi(), [], "convocazioni annullate");
    await sql(`
      insert into public.orc_musician_profiles (user_id, email) values ('${B.id}', '${B.email}');
      insert into public.orc_applications (org_id, profile_id, status) select '${aOrg}', p.id, 'submitted' from public.orc_musician_profiles p where p.user_id = '${B.id}';
    `);
    uguale(await blocchi(), ["candidature"], "candidatura di un altro da valutare");
    await sql(`update public.orc_applications set status = 'rejected' where org_id = '${aOrg}'`);
    uguale(await blocchi(), [], "candidatura chiusa");
    await sql(`delete from public.orc_musician_profiles where user_id = '${B.id}'`);
  });

  await t.step("servono la parola, un accesso recente e la sessione dell'app", async () => {
    uguale((await rpcA("account_cancella_chiedi", { p_parola: "cancella" })).errore, "parola", "parola");
    const come = (claims: string) => sql(`begin; set local role authenticated; set local request.jwt.claims = '${claims}'; select public.account_cancella_chiedi('CANCELLA', true); rollback;`);
    const vecchio = Math.floor(Date.now() / 1000) - 3600, adesso = Math.floor(Date.now() / 1000);
    ok((await come(`{"sub":"${A.id}","role":"authenticated","amr":[{"method":"oauth","timestamp":${vecchio}},{"method":"token_refresh","timestamp":${adesso}}]}`)).includes("accedi_di_nuovo"), "un rinnovo non è un accesso");
    ok((await come(`{"sub":"${A.id}","role":"authenticated"}`)).includes("accedi_di_nuovo"), "senza amr si chiude");
    let negato = false;
    await come(`{"sub":"${A.id}","role":"authenticated","client_id":"x","amr":[{"method":"oauth","timestamp":${adesso}}]}`).catch((e) => negato = /token_oauth_non_ammesso/.test(String(e)));
    ok(negato, "un assistente collegato non può chiedere la cancellazione");
    const anon = await persona().rpc("account_cancella_chiedi", { p_parola: "CANCELLA" });
    ok(anon.error, "senza accesso la funzione non si chiama");
    const preso = await B.cli.rpc("account_cancella_prendi", {});
    ok(preso.error, "le funzioni del giro non sono per gli utenti");
  });

  await t.step("si scarica solo il proprio", async () => {
    const e = await rpcA("account_cancella_esporta");
    uguale((e.progetti as unknown[]).length, 3, "progetti");
    const p = await rpcA("account_cancella_esporta", { p_id: aP });
    uguale([p.titolo, p.venue_image, (p.stageplot_schede as unknown[]).length], ["Concerto di Anna", "data:image/png;base64,AAAA", 1], "progetto");
    uguale((await rpcA("account_cancella_esporta", { p_id: bP })).errore, "non_trovato", "il progetto di un altro");
    ok(!JSON.stringify(e).includes(B.id), "nell'elenco non ci sono dati di altri");
    uguale((e.stageplot_collaboratori as { nome: string; email: string }[]).map((c) => `${c.nome} ${c.email}`), [`Bruno ${B.email}`], "i suoi collaboratori salvati, non quelli di Bruno");
    const prp = e.stageplot_proposte as { voluto: { ora: string }; messaggio: string; nome?: string }[];
    uguale(prp.map((x) => `${x.voluto.ora} ${x.messaggio} ${x.nome ?? "-"}`).sort(), [`18:00 scrivimi a ${A.email} -`, `19:00 grazie, ${A.email} -`], "le sue proposte, non quelle di Bruno");
    uguale((e.inv_movimenti as Record<string, unknown>[]).map((m) => `${m.tipo} ${m.autore ?? "-"}`).sort(), [`consegna ${A.email}`, "rientro -"], "chi ha mosso gli articoli: solo se è lei");
    ok(!("mancano" in e), "non manca niente");
    await sql("create function public.account_cancella_scarico_zz_rotto(p_uid uuid) returns jsonb language sql stable as $f$ select jsonb_build_object('x', 1 / 0) $f$");
    const r = await rpcA("account_cancella_esporta");
    uguale([r.ok, r.mancano, (r.progetti as unknown[]).length, r.zz_prova], [true, ["zz_rotto"], 3, A.id], "un pezzo rotto non toglie il resto, e si dice");
    await sql("drop function public.account_cancella_scarico_zz_rotto(uuid)");
    uguale(e.zz_prova, A.id, "lo scarico portato da una migrazione dopo");
    /* rilanciata dopo le altre migrazioni, la 0165 non deve aprire i loro pezzi */
    const permessi = /(?<=═ 5\. permessi\n)do \$r\$[\s\S]*?end \$r\$;/.exec(Deno.readTextFileSync("supabase/migrations/0165_cancella_account.sql"));
    ok(permessi && permessi[0].includes("service_role"), "il pezzo dei permessi della 0165");
    await sql(permessi![0]);
    uguale(await sql(`select coalesce(string_agg(p.proname || ' ' || ru, ', ' order by 1), '') from pg_proc p, unnest(array['anon', 'authenticated', 'service_role']) ru
      where p.pronamespace = 'public'::regnamespace and p.proname ~ '^account_cancella_(passo|scarico)_' and has_function_privilege(ru, p.oid, 'execute')`), "", "passi e scarichi non li chiama nessuno");
  });

  const chiusa = () => sql("select count(*) from public.account_cancellazioni").then(Number);
  const mailVecchia = () => sql("update public.account_cancellazioni set avvisata_il = now() - interval '13 hours'");
  const chiedi = async (subito: boolean) => uguale((await rpcA("account_cancella_chiedi", { p_parola: "CANCELLA", p_subito: subito })).ok, true, "chiedi");

  await t.step("si chiede, arriva la mail una volta, si annulla", async () => {
    await chiedi(false);
    let g = await eseguiCancellazioni(deps);
    uguale([g.avvisi_mandati, g.account_cancellati], [1, 0], "primo giro");
    g = await eseguiCancellazioni(deps);
    uguale(g.avvisi_mandati, 0, "secondo giro");
    uguale(posta.map((m) => m.to), [A.email], "posta");
    ok((await rpcA("account_cancella_stato")).richiesta, "richiesta visibile");
    uguale((await rpcA("account_cancella_annulla")).ok, true, "annulla");
    uguale((await rpcA("account_cancella_stato")).richiesta, null, "annullata");
  });

  await t.step("«subito» aspetta la mail; un blocco nato dopo, o una data vecchia, chiudono la richiesta e lo dicono", async () => {
    await chiedi(true);
    posta.length = 0;
    let g = await eseguiCancellazioni(deps);
    uguale([g.avvisi_mandati, g.account_cancellati, await esistono()], [1, 0, 1], "prima la mail, l'account resta");
    g = await eseguiCancellazioni(deps);
    uguale(g.account_cancellati, 0, "mail troppo fresca");
    await mailVecchia();
    await sql(`update public.bgl_eventi set inizio = now() + interval '20 days', chiusura = now() + interval '19 days' where id = '${aEv}'`);
    g = await eseguiCancellazioni(deps);
    uguale([g.cancellazioni_bloccate, g.account_cancellati, await esistono(), await chiusa()], [1, 0, 1, 0], "blocco nato dopo");
    ok(posta.at(-1)!.subject.includes("non è stata eseguita"), "lo si dice");
    await sql(`update public.bgl_eventi set inizio = now() - interval '2 days', chiusura = now() - interval '3 days' where id = '${aEv}'`);

    await chiedi(false);
    await sql("update public.account_cancellazioni set esegui_dal = now() - interval '8 days', richiesta_il = now() - interval '15 days'");
    posta.length = 0;
    g = await eseguiCancellazioni(deps);
    uguale([g.account_cancellati, await esistono(), await chiusa()], [0, 1, 0], "data passata da troppo");
    ok(posta.some((m) => m.html.includes("troppo tempo")), "lo si dice");
  });

  await t.step("posta guasta per più di 3 giorni: quando torna, prima la mail e almeno 12 ore dopo si cancella", async () => {
    await chiedi(true);
    await sql("update public.account_cancellazioni set richiesta_il = now() - interval '4 days', avvisata_il = now()");
    const g = await eseguiCancellazioni(deps);
    uguale([g.account_cancellati, await esistono()], [0, 1], "mail appena partita: si aspetta");
    uguale((await rpcA("account_cancella_annulla")).ok, true, "annulla");
  });

  await t.step("presa da un giro ma mai preparata: si annulla ancora, e a interruttore spento non parte", async () => {
    await chiedi(true);
    await sql("update public.account_cancellazioni set stato = 'in_corso', avvisata_il = now() - interval '13 hours', preso_il = now() - interval '1 hour'");
    uguale((await rpcA("account_cancella_stato")).richiesta && ((await rpcA("account_cancella_stato")).richiesta as { in_corso: boolean }).in_corso, false, "non è cominciata");
    await sql("update public.mcp_impostazioni set valore = 0 where chiave = 'cancella_account'");
    const g = await eseguiCancellazioni(deps);
    uguale([g.account_cancellati, await esistono()], [0, 1], "spento: non parte");
    uguale((await rpcA("account_cancella_annulla")).ok, true, "annulla");
    await sql("update public.mcp_impostazioni set valore = 1 where chiave = 'cancella_account'");
  });

  const aEv2 = crypto.randomUUID();
  await t.step("la mail vale per la data che diceva: rifatta la richiesta, non basta quella vecchia", async () => {
    await chiedi(false);
    const prima = (await servizio.rpc("account_cancella_avvisi", { p_limite: 5 })).data as { id: string; esegui_dal: string }[];
    await chiedi(true);
    await servizio.rpc("account_cancella_avvisata", { p_id: prima[0].id, p_dal: prima[0].esegui_dal });
    uguale(await sql("select avvisata_il is null from public.account_cancellazioni"), "t", "non è segnata come avvisata");
    const ora = (await servizio.rpc("account_cancella_avvisi", { p_limite: 5 })).data as { id: string; esegui_dal: string }[];
    await servizio.rpc("account_cancella_avvisata", { p_id: ora[0].id, p_dal: ora[0].esegui_dal });
    uguale(await sql("select avvisata_il is null from public.account_cancellazioni"), "f", "con la data giusta sì");
    uguale((await rpcA("account_cancella_annulla")).ok, true, "annulla");
  });

  await t.step("una prenotazione che arriva mentre si prepara viene vista: non si cancella", async () => {
    await sql(`insert into public.bgl_eventi (id, slug, user_id, titolo, inizio, chiusura, luogo, pianta, posti_totali)
      values ('${aEv2}', '${slug()}', '${A.id}', 'Replica', now() + interval '40 days', now() + interval '39 days', 'Sala', '{}', 10)`);
    await chiedi(true);
    await mailVecchia();
    const presi = (await servizio.rpc("account_cancella_prendi", { p_limite: 5 })).data as { id: string }[];
    uguale(presi.length, 1, "presa");
    const pubblico = sql(`begin;
      select 1 from public.bgl_eventi where id = '${aEv2}' for share;
      insert into public.bgl_prenotazioni (evento_id, codice, posti, nome, cognome, email, email_norm, token_hash)
        values ('${aEv2}', 'ABCDE4', '{C1}', 'Carlo', 'Finto', 'carlo@esempio.test', 'carlo@esempio.test', repeat('f', 64));
      select pg_sleep(4);
      commit;`);
    await new Promise((ok) => setTimeout(ok, 1500));
    const p = await servizio.rpc("account_cancella_prepara", { p_id: presi[0].id });
    await pubblico;
    uguale((p.data as { errore?: string } | null)?.errore, "bloccata", "la prenotazione appena arrivata blocca");
    await eseguiCancellazioni(deps);
    uguale([await esistono(), await chiusa()], [1, 0], "account intatto, richiesta chiusa");
    await sql(`delete from public.bgl_prenotazioni where evento_id = '${aEv2}'`);
  });

  await t.step("un guasto a metà si riprende", async () => {
    await chiedi(true);
    await eseguiCancellazioni(deps);
    await mailVecchia();
    posta.length = 0;
    guasto = "file";
    let g = await eseguiCancellazioni(deps);
    uguale([g.account_cancellati, g.cancellazioni_fallite, await esistono()], [0, 1, 1], "guasto sui file");
    uguale((await rpcA("account_cancella_annulla")).errore, "in_corso", "cominciata: non si annulla");
    const presto = await servizio.rpc("account_cancella_cancellata", { p_id: await sql("select id from public.account_cancellazioni") });
    ok(presto.error, "non si segna cancellato un account che c'è ancora");
    uguale(await sql(`select stato from public.bgl_eventi where id = '${aEv2}'`), "chiusa", "lo spettacolo futuro non prende più prenotazioni");
    /* un blocco comparso a dati già toccati ferma tutto: non si cancella e non si torna indietro da soli */
    await sql(`update public.bgl_eventi set inizio = now() + interval '20 days', chiusura = now() + interval '19 days' where id = '${aEv}'`);
    posta.length = 0;
    guasto = "";   // senza guasti finti: se i blocchi non si ricontrollassero, qui l'account sparirebbe
    g = await eseguiCancellazioni(deps);
    uguale([g.account_cancellati, g.cancellazioni_fallite, g.cancellazioni_bloccate, await esistono(), posta.length], [0, 1, 0, 1, 0], "da guardare a mano");
    const fermo = await servizio.rpc("account_cancella_prepara", { p_id: await sql("select id from public.account_cancellazioni") });
    uguale((fermo.data as { errore?: string } | null)?.errore, "da_guardare", "il database lo dice");
    uguale((await rpcA("account_cancella_annulla")).errore, "in_corso", "resta in corso");
    await sql(`update public.bgl_eventi set inizio = now() - interval '2 days', chiusura = now() - interval '3 days' where id = '${aEv}'`);
    guasto = "account";
    g = await eseguiCancellazioni(deps);
    uguale([g.account_cancellati, g.cancellazioni_fallite, g.cancellazioni_bloccate, await esistono()], [0, 1, 0, 1], "guasto sull'account");
    guasto = "posta";
    g = await eseguiCancellazioni(deps);
    uguale([g.account_cancellati, g.cancellazioni_fallite, await esistono()], [1, 0, 0], "account tolto, posta giù");
    uguale(await sql("select stato from public.account_cancellazioni"), "cancellata", "resta da mandare la conferma");
    guasto = "";
    g = await eseguiCancellazioni(deps);
    uguale([g.account_cancellati, g.cancellazioni_fallite], [0, 0], "ultimo giro");
    uguale(posta.map((m) => m.to), [A.email], "conferma una volta sola");
    uguale(await sql("select stato||' '||coalesce(email,'-') from public.account_cancellazioni"), "fatta -", "chiusa senza indirizzo");
  });

  await t.step("chiavi, permessi e collegamenti degli assistenti di A non esistono più; quelli di B sì", async () => {
    uguale(await collegamenti(A.id), "0 0 0 0 0 0 0 0 0 f f", "A");
    uguale(await sql("select count(*) from public.mcp_uso"), "1", "l'uso della chiave di A è andato con la chiave");
    uguale(await collegamenti(B.id), "1 1 1 1 1 1 1 1 1 t t", "B");
  });

  await t.step("di A non resta niente, se non ciò che è dichiarato", async () => {
    uguale((await nomiFile()).sort(), fileDiB.sort(), "file rimasti");
    uguale(await sql(`select distinct uid || ' ' || email from prova.passi`), `${A.id} ${A.email}`, "il passo portato da una migrazione dopo");
    ok(Number(await sql("select max(inviti) from prova.passi")) > 0, "il passo vede gli inviti prima che perdano l'indirizzo");
    const tracce = await sql(`
      create or replace function prova.tracce(ago text) returns table (dove text) language plpgsql as $f$
      declare r record; n bigint; begin
        for r in select schemaname s, tablename t from pg_tables where schemaname in ('public', 'auth', 'storage') loop
          execute format('select count(*) from %I.%I x where position(lower(%L) in lower(x::text)) > 0', r.s, r.t, ago) into n;
          if n > 0 then dove := r.s || '.' || r.t; return next; end if;
        end loop;
      end $f$;
      select 'id ' || dove from prova.tracce('${A.id}') union all select 'email ' || dove from prova.tracce('${A.email}') order by 1;`);
    uguale(tracce.split("\n").filter(Boolean), [
      "email public.consultation_payments",
      "email public.consultation_requests",
      "email public.feedback",
      "id public.account_cancellazioni",
    ], "tracce rimaste");
    uguale(await sql(`select count(*)||' '||count(notes)||' '||count(project_id)||' '||count(user_id) from public.consultation_requests where email = '${A.email}' and paid`), "1 0 0 0", "consulenza pagata: solo il pagamento");
  });

  await t.step("B non ha perso niente", async () => {
    const dopo = new Set<string>(JSON.parse(await sql(FOTO)));
    uguale(prima.filter((r) => !dopo.has(r)), [], "righe di prima cambiate o sparite");
    const r = await B.cli.rpc("account_cancella_stato");
    ok(!r.error, "B è ancora dentro");
    uguale(await sql(`select count(*) from public.bgl_prenotazioni where evento_id = '${bEv}' and nome is null and stato = 'disdetta'`), "1", "la prenotazione di A sullo spettacolo di B è anonima e disdetta");
    uguale(await sql(`select string_agg(nome, ' ') from public.stageplot_collaboratori`), "Carla", "dalla rubrica di B esce solo A; quella di A non c'è più");
    uguale(await sql(`select count(*) from public.stageplot_mail_no where impronta = public.cnd_impronta_mail('${A.email}') and titolare = '${B.id}'`), "1", "il «No, grazie» di A resta: non si torna a scriverle");
    uguale(await sql(`select (select count(*) from public.stageplot_mail_no)||' '||(select count(*) from public.stageplot_mail_inviate where titolare is null)`), "1 1", "i suoi blocchi vanno via, il registro resta senza di lei");
    uguale(await sql(`select string_agg(concat_ws(' ', stato, voluto ->> 'ora', coalesce(messaggio, '-')), ', ') from public.stageplot_proposte`), "entrata 19:00 -", "di A resta solo la modifica entrata nel concerto di B, senza messaggio");
    uguale(await sql(`select count(*) from public.stageplot_condivisi where pasti_segnati <> '[]'`), "0", "non resta scritto a quali pasti andava");
    uguale(await sql(`select autore from public.inv_movimenti where inventario_id = '${bInv}'`), "account cancellato", "il movimento resta, senza indirizzo");
    uguale(await sql(`select count(*)||' '||count(changed_by) from public.orc_condition_versions where production_id = '${bProd}' and version = 90`), "1 0", "le condizioni restano, senza autore");
  });

  await sql("update public.mcp_impostazioni set valore = 0 where chiave = 'cancella_account'; drop function public.account_cancella_passo_zz_prova(uuid, text), public.account_cancella_scarico_zz_prova(uuid); drop schema prova cascade;");
});
