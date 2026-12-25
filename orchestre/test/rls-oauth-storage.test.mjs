/* O1b (migrazione 0103): un token OAuth di Supabase (claim `client_id`) non tocca lo Storage. Prova sull'API VERA del Supabase locale:
   il token con `client_id` è firmato con il segreto locale (stesso `role`, `aud` e `sub` di una sessione), così l'unica differenza con la
   sessione normale è il claim. Lettura, scrittura, aggiornamento, cancellazione ed elenco su `storage.objects` falliscono; la sessione normale
   (login vero, o lo stesso token senza `client_id`) fa tutto come oggi. Lista degli AMMESSI: oggi vuota, quindi nessun bucket fa eccezione.
   Utenti @example.invalid, file finti. */
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { env, run, stamp, account, psql } from "./_bgl.mjs";

const s = stamp();
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
function firma(uid, extra = {}) {
  const h = b64({ alg: "HS256", typ: "JWT" }), p = b64({ role: "authenticated", aud: "authenticated", sub: uid, exp: Math.floor(Date.now() / 1000) + 900, ...extra });
  return `${h}.${p}.${createHmac("sha256", env.JWT_SECRET).update(h + "." + p).digest("base64url")}`;
}
const S = () => env.API_URL + "/storage/v1";
const head = (tok, extra = {}) => ({ apikey: env.ANON_KEY, Authorization: "Bearer " + tok, ...extra });
const carica = (tok, bucket, path, testo = "%PDF-1.4 prova") => fetch(`${S()}/object/${bucket}/${path}`, { method: "POST", headers: head(tok, { "Content-Type": "application/pdf", "x-upsert": "false" }), body: testo });
const sostituisci = (tok, bucket, path, testo) => fetch(`${S()}/object/${bucket}/${path}`, { method: "PUT", headers: head(tok, { "Content-Type": "application/pdf" }), body: testo });
const leggi = (tok, bucket, path) => fetch(`${S()}/object/authenticated/${bucket}/${path}`, { headers: head(tok) });
const elenca = async (tok, bucket, prefix) => { const r = await fetch(`${S()}/object/list/${bucket}`, { method: "POST", headers: head(tok, { "Content-Type": "application/json" }), body: JSON.stringify({ prefix, limit: 50 }) }); return { status: r.status, d: await r.json().catch(() => null) }; };
const togli = async (tok, bucket, path) => { const r = await fetch(`${S()}/object/${bucket}`, { method: "DELETE", headers: head(tok, { "Content-Type": "application/json" }), body: JSON.stringify({ prefixes: [path] }) }); return { status: r.status, d: await r.json().catch(() => null) }; };
const esiste = async (path) => { const r = await psql(`select count(*) from storage.objects where bucket_id='orc-files' and name='${path}';`); return Number(r.out.trim()) === 1; };

run("0103: la sessione normale carica, legge, elenca, sostituisce e cancella i propri file come prima (è la baseline che il token OAuth non ha)", async () => {
  const a = await account("oas-a", s);
  await psql(`insert into public.orc_musician_profiles (user_id) values (\'${a.uid}\') on conflict do nothing;`);   // sic_11: senza profilo musicista l\'upload in orc-files è negato
  const p = `profiles/${a.uid}/base-${s}.pdf`;
  assert.equal((await carica(a.tok, "orc-files", p)).status, 200, "upload con la sessione di login");
  assert.equal((await leggi(a.tok, "orc-files", p)).status, 200);
  const l = await elenca(a.tok, "orc-files", `profiles/${a.uid}`);
  assert.deepEqual(l.d.map((x) => x.name), [`base-${s}.pdf`]);
  assert.equal((await sostituisci(a.tok, "orc-files", p, "%PDF-1.4 nuova")).status, 200);
  // lo stesso utente con un token firmato SENZA client_id: identico alla sessione
  const senza = firma(a.uid);
  assert.equal((await leggi(senza, "orc-files", p)).status, 200, "token firmato senza client_id = sessione");
  assert.equal((await carica(senza, "orc-files", `profiles/${a.uid}/base2-${s}.pdf`)).status, 200);
  const t = await togli(a.tok, "orc-files", p);
  assert.equal(t.status, 200);
  assert.equal(await esiste(p), false, "cancellato davvero");
});

run("0103: lo STESSO utente con un token OAuth (client_id) non carica, non legge, non elenca, non sostituisce, non cancella", async () => {
  const a = await account("oas-b", s);
  await psql(`insert into public.orc_musician_profiles (user_id) values (\'${a.uid}\') on conflict do nothing;`);   // sic_11: senza profilo musicista l\'upload in orc-files è negato
  const p = `profiles/${a.uid}/mio-${s}.pdf`;
  assert.equal((await carica(a.tok, "orc-files", p)).status, 200);
  const oauth = firma(a.uid, { client_id: "client-finto-claude" });

  const up = await carica(oauth, "orc-files", `profiles/${a.uid}/oauth-${s}.pdf`);
  assert.ok(!up.ok && [400, 401, 403].includes(up.status), "upload con token OAuth → " + up.status);
  assert.equal(await esiste(`profiles/${a.uid}/oauth-${s}.pdf`), false, "il file non è stato scritto");

  const rd = await leggi(oauth, "orc-files", p);
  assert.ok(!rd.ok, "lettura con token OAuth → " + rd.status);

  const l = await elenca(oauth, "orc-files", `profiles/${a.uid}`);
  assert.deepEqual(l.d, [], "elenco vuoto per il token OAuth (la riga c'è, ma non la vede)");

  const sost = await sostituisci(oauth, "orc-files", p, "%PDF-1.4 sabotato");
  assert.ok(!sost.ok, "sostituzione con token OAuth → " + sost.status);

  await togli(oauth, "orc-files", p);
  assert.equal(await esiste(p), true, "il file NON è stato cancellato dal token OAuth");

  // e la sessione vera lo vede ancora intatto
  const ok = await leggi(a.tok, "orc-files", p);
  assert.equal(ok.status, 200);
  assert.equal(await ok.text(), "%PDF-1.4 prova", "contenuto invariato");
});

run("0103: client_id vuoto (stringa) conta come token OAuth: la policy guarda `->> 'client_id' is null`, quindi vale per ogni valore non nullo; vale per ogni bucket", async () => {
  const a = await account("oas-c", s);
  await psql(`insert into public.orc_musician_profiles (user_id) values (\'${a.uid}\') on conflict do nothing;`);   // sic_11: senza profilo musicista l\'upload in orc-files è negato
  const p = `profiles/${a.uid}/v-${s}.pdf`;
  assert.equal((await carica(a.tok, "orc-files", p)).status, 200);
  const vuoto = firma(a.uid, { client_id: "" });
  assert.ok(!(await leggi(vuoto, "orc-files", p)).ok, "client_id vuoto non legge");
  assert.deepEqual((await elenca(vuoto, "orc-files", `profiles/${a.uid}`)).d, []);
  // bucket pubblico della biglietteria: un token OAuth non elenca nemmeno la propria cartella
  const mio = firma(a.uid, { client_id: "x" });
  assert.deepEqual((await elenca(mio, "bgl-locandine", a.uid)).d, [], "bgl-locandine: nessuna riga per il token OAuth");
});

run("0103: la policy è RESTRICTIVE, su storage.objects, per authenticated e per ogni comando; nessuna eccezione per bucket (lista ammessi vuota)", async () => {
  const r = await psql(`select polpermissive, polcmd, array_to_string(array(select rolname from pg_roles where oid = any(polroles)), ',') from pg_policy
    where polrelid = 'storage.objects'::regclass and polname = 'o1b_oauth_storage_nega';`);
  assert.equal(r.code, 0, r.err);
  assert.equal(r.out.trim(), "f|*|authenticated", "restrictive (f), tutti i comandi (*), solo authenticated");
  const q = await psql(`select pg_get_expr(polqual, polrelid), pg_get_expr(polwithcheck, polrelid) from pg_policy
    where polrelid = 'storage.objects'::regclass and polname = 'o1b_oauth_storage_nega';`);
  for (const parte of q.out.trim().split("|")) {
    assert.match(parte, /client_id/);
    assert.match(parte, /IS NULL/i);
    assert.doesNotMatch(parte, /IS NOT NULL/i);
    assert.match(parte, /ARRAY\[\]::text\[\]/i, "la lista degli ammessi è vuota");
  }
});
