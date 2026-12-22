// Biglietteria: «Elimina il mio account» (Edge Function `bgl-account`) con database, account e Admin API finti. Dati inventati.
import { assertEquals } from "jsr:@std/assert@1";
import { type DepsAccount, gestisciAccount } from "./bgl-account.ts";
import type { Utente } from "./bgl-utente.ts";
const BUONO = (() => { const b = (o: unknown) => btoa(JSON.stringify(o)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, ""); return `${b({ alg: "ES256" })}.${b({ role: "authenticated", sub: "u1" })}.firma`; })();

const MARIA: Utente = { id: "9a8b0000-0000-4000-8000-000000000009", email: "maria@example.invalid", verificata: true };
function finto(o: { db?: unknown; elimina?: { message: string } | null; file?: { message: string } | null } = {}) {
  const ordine: string[] = [];
  const deps: DepsAccount = {
    utente: (t) => Promise.resolve(t === BUONO ? MARIA : null),
    rpc: (fn, args) => { ordine.push(fn + ":" + String(args.p_uid)); return Promise.resolve({ data: o.db ?? { ok: true, disdette: 1, anonimizzate: 2 }, error: null }); },
    elimina: (uid) => { ordine.push("elimina:" + uid); return Promise.resolve({ error: o.elimina ?? null }); },
    fileUtente: (uid) => { ordine.push("file:" + uid); return Promise.resolve({ error: o.file ?? null }); },
    env: { get: () => undefined }, log: () => {},
  };
  return { deps, ordine };
}
const req = (body: unknown, tok: string | null = BUONO, method = "POST") => new Request("http://x/functions/v1/bgl-account", {
  method, body: method === "POST" ? JSON.stringify(body) : undefined,
  headers: { "content-type": "application/json", origin: "https://stageplot.it", ...(tok ? { authorization: "Bearer " + tok } : {}) } });

Deno.test("elimina: PRIMA il database (disdette e anonimizzazione), POI l'account con l'Admin API", async () => {
  const f = finto();
  const r = await gestisciAccount(req({ azione: "elimina" }), f.deps);
  assertEquals([r.status, await r.json()], [200, { ok: true, disdette: 1, anonimizzate: 2 }]);
  assertEquals(f.ordine, ["bgl_account_prepara_eliminazione:" + MARIA.id, "file:" + MARIA.id, "elimina:" + MARIA.id],
    "B22: tra la preparazione e la cancellazione dell'account si tolgono i suoi file");
});

Deno.test("elimina: un account che usa StagePlot non si cancella da qui (409) e l'Admin API non si chiama", async () => {
  const f = finto({ db: { ok: false, errore: "account_in_uso" } });
  assertEquals((await gestisciAccount(req({ azione: "elimina" }), f.deps)).status, 409);
  assertEquals(f.ordine.some((x) => x.startsWith("elimina:")), false);
});

Deno.test("elimina: senza token 401; azione sbagliata 400; GET 405; Admin API giù 500", async () => {
  assertEquals((await gestisciAccount(req({ azione: "elimina" }, null), finto().deps)).status, 401);
  assertEquals((await gestisciAccount(req({ azione: "cancella-tutto" }), finto().deps)).status, 400);
  assertEquals((await gestisciAccount(req(null, BUONO, "GET"), finto().deps)).status, 405);
  assertEquals((await gestisciAccount(req({ azione: "elimina" }), finto({ elimina: { message: "giù" } }).deps)).status, 500);
});

Deno.test("elimina (B22): se i file non si tolgono l'account NON si cancella (500, si può riprovare)", async () => {
  const f = finto({ file: { message: "storage giù" } });
  const r = await gestisciAccount(req({ azione: "elimina" }), f.deps);
  assertEquals(r.status, 500);
  assertEquals(f.ordine.some((x) => x.startsWith("elimina:")), false);
});

const OAUTH = (() => { const b = (o: unknown) => btoa(JSON.stringify(o)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, ""); return `${b({ alg: "ES256" })}.${b({ role: "authenticated", sub: "u1", client_id: "client-finto" })}.firma`; })();

Deno.test("elimina (O1b): un token OAuth (client_id) non cancella nessun account: 401 chiaro, nulla di toccato", async () => {
  const f = finto();
  const r = await gestisciAccount(req({ azione: "elimina" }, OAUTH), f.deps);
  assertEquals([r.status, (await r.json()).errore], [401, "token_oauth_non_ammesso"]);
  assertEquals(f.ordine, []);
});
