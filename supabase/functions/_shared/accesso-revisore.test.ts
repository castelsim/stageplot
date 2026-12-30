// Accesso del revisore (P8, 25/12/2026): la porta si apre SOLO per l'utente d'esempio e solo con l'interruttore acceso. Nessuna rete.
import { assert, assertEquals } from "jsr:@std/assert@1";
import { type DepsRevisore, gestisciRevisore, MAX_CORPO_REVISORE, MAX_ORA_IP_REVISORE, MIN_PASSWORD_REVISORE } from "./accesso-revisore.ts";

const UID = "00000000-0000-4000-8000-000000000001", ALTRO = "00000000-0000-4000-8000-000000000002";
const EMAIL = "esempio@example.org";
const PW = "x".repeat(MIN_PASSWORD_REVISORE - 1) + "Y";   // finta, solo per il test
const TUTTI = { REVISORE_USER_ID: UID, REVISORE_PASSWORD: PW, LANDING_IP_SALT: "sale" };

function ambiente(o: { env?: Record<string, string>; utente?: Awaited<ReturnType<DepsRevisore["utente"]>>; idDelCodice?: string; colpi?: number | null; erroreConta?: boolean } = {}) {
  const chiamate: string[] = [], log: string[] = [], impronte: unknown[] = [];
  const env: Record<string, string> = o.env ?? TUTTI;
  const deps: DepsRevisore = {
    env: { get: (n) => env[n] },
    utente: (id) => { chiamate.push("utente:" + id); return Promise.resolve(o.utente === undefined ? { id: UID, email: EMAIL, identita: ["email"] } : o.utente); },
    codice: (email) => { chiamate.push("codice:" + email); return Promise.resolve({ id: o.idDelCodice ?? UID, tokenHash: "codice-monouso" }); },
    rpc: (fn, args) => {
      chiamate.push("rpc:" + fn); impronte.push(args.p_ip_hash);
      return Promise.resolve(o.erroreConta ? { data: null, error: { message: "giù" } } : { data: o.colpi === undefined ? 1 : o.colpi, error: null });
    },
    log: (m) => log.push(m),
  };
  return { deps, chiamate, log, impronte };
}
const post = (corpo: unknown, h: Record<string, string> = { "cf-connecting-ip": "192.0.2.1" }) =>
  new Request("https://x.example/accesso-revisore", { method: "POST", headers: h, body: typeof corpo === "string" ? corpo : JSON.stringify(corpo) });
const giusto = { email: EMAIL, password: PW };
const esito = async (r: Response) => ({ s: r.status, d: await r.json() });

Deno.test("email e password giuste → codice monouso dell'utente d'esempio, mai in cache", async () => {
  const a = ambiente();
  const r = await gestisciRevisore(post(giusto), a.deps);
  assertEquals(r.headers.get("cache-control"), "no-store");
  assertEquals(r.headers.get("access-control-allow-origin"), "https://stageplot.it");
  assertEquals(await esito(r), { s: 200, d: { ok: true, token_hash: "codice-monouso" } });
  assertEquals(a.chiamate, ["rpc:landing_throttle_hit", "utente:" + UID, "codice:" + EMAIL]);
});

Deno.test("maiuscole e spazi attorno all'email non contano", async () => {
  assertEquals((await esito(await gestisciRevisore(post({ email: "  Esempio@Example.org ", password: PW }), ambiente().deps))).s, 200);
});

Deno.test("altra email, anche con la password giusta → 401 e nessun codice", async () => {
  for (const email of ["altro@example.org", "", EMAIL + ".evil", "%", "*"]) {
    const a = ambiente();
    assertEquals(await esito(await gestisciRevisore(post({ email, password: PW }), a.deps)), { s: 401, d: { ok: false, errore: "credenziali_non_valide" } }, email);
    assert(!a.chiamate.some((c) => c.startsWith("codice")), email);
  }
});

Deno.test("password sbagliata → stesso 401, l'utente non si legge nemmeno", async () => {
  for (const password of [PW + "z", PW.slice(0, -1), PW.toLowerCase(), "", null, 12, [PW]]) {
    const a = ambiente();
    assertEquals(await esito(await gestisciRevisore(post({ email: EMAIL, password }), a.deps)), { s: 401, d: { ok: false, errore: "credenziali_non_valide" } });
    assertEquals(a.chiamate, ["rpc:landing_throttle_hit"]);
  }
});

Deno.test("un account con Google (cioè un utente vero) non si apre mai, nemmeno se il segreto punta a lui", async () => {
  for (const identita of [["google"], ["email", "google"], ["google", "email"], []]) {
    const a = ambiente({ utente: { id: UID, email: EMAIL, identita } });
    assertEquals((await esito(await gestisciRevisore(post(giusto), a.deps))).s, 401, identita.join());
    assert(!a.chiamate.some((c) => c.startsWith("codice")));
    assert(a.log.length > 0, "l'errore di configurazione si dice nel log");
  }
});

Deno.test("utente cancellato, senza email o con un altro id → 401 e nessun codice (generate_link creerebbe l'account)", async () => {
  for (const utente of [null, { id: UID, email: "", identita: ["email"] }, { id: ALTRO, email: EMAIL, identita: ["email"] }]) {
    const a = ambiente({ utente });
    assertEquals((await esito(await gestisciRevisore(post({ email: utente?.email ?? EMAIL, password: PW }), a.deps))).s, 401);
    assert(!a.chiamate.some((c) => c.startsWith("codice")));
  }
});

Deno.test("il codice di un altro utente non esce", async () => {
  const r = await esito(await gestisciRevisore(post(giusto), ambiente({ idDelCodice: ALTRO }).deps));
  assertEquals(r, { s: 503, d: { ok: false, errore: "non_disponibile" } });
});

Deno.test("interruttore spento (di serie): stato = no, nessun accesso, nessuna chiamata al database", async () => {
  const spenti: Record<string, string>[] = [{}, { ...TUTTI, REVISORE_PASSWORD: "" }, { ...TUTTI, REVISORE_USER_ID: "" }, { ...TUTTI, REVISORE_USER_ID: "non-un-id" },
    { ...TUTTI, REVISORE_PASSWORD: "x".repeat(MIN_PASSWORD_REVISORE - 1) }];
  for (const env of spenti) {
    const a = ambiente({ env });
    assertEquals(await esito(await gestisciRevisore(new Request("https://x.example/"), a.deps)), { s: 200, d: { ok: true, attivo: false } });
    const r = await esito(await gestisciRevisore(post({ email: EMAIL, password: env.REVISORE_PASSWORD ?? "" }), a.deps));
    assertEquals(r, { s: 403, d: { ok: false, errore: "spento" } });
    assertEquals(a.chiamate, []);
  }
  assertEquals((await esito(await gestisciRevisore(new Request("https://x.example/"), ambiente().deps))).d, { ok: true, attivo: true });
});

Deno.test("tentativi a raffica: oltre il limite 429 anche con la password giusta; il limite è per IP", async () => {
  assertEquals((await esito(await gestisciRevisore(post(giusto), ambiente({ colpi: MAX_ORA_IP_REVISORE }).deps))).s, 200);
  const a = ambiente({ colpi: MAX_ORA_IP_REVISORE + 1 });
  assertEquals(await esito(await gestisciRevisore(post(giusto), a.deps)), { s: 429, d: { ok: false, errore: "troppe_richieste" } });
  assertEquals(a.chiamate, ["rpc:landing_throttle_hit"]);
  const b = ambiente();
  await gestisciRevisore(post(giusto), b.deps);
  await gestisciRevisore(post(giusto, { "cf-connecting-ip": "192.0.2.2" }), b.deps);
  assert(b.impronte[0] !== b.impronte[1]);
  assert(b.impronte.every((x) => /^[0-9a-f]{64}$/.test(String(x))));
});

Deno.test("se non si possono contare i tentativi la porta resta chiusa (contatore giù, sale o IP mancanti)", async () => {
  const chiuso = { s: 503, d: { ok: false, errore: "non_disponibile" } };
  assertEquals(await esito(await gestisciRevisore(post(giusto), ambiente({ erroreConta: true }).deps)), chiuso);
  assertEquals(await esito(await gestisciRevisore(post(giusto), ambiente({ colpi: null }).deps)), chiuso);
  assertEquals(await esito(await gestisciRevisore(post(giusto), ambiente({ env: { ...TUTTI, LANDING_IP_SALT: "" } }).deps)), chiuso);
  assertEquals(await esito(await gestisciRevisore(post(giusto, {}), ambiente().deps)), chiuso);
});

Deno.test("corpo rotto, troppo grande o metodo sbagliato", async () => {
  assertEquals((await esito(await gestisciRevisore(post("{"), ambiente().deps))).s, 401);
  assertEquals((await esito(await gestisciRevisore(post("null"), ambiente().deps))).s, 401);
  assertEquals((await esito(await gestisciRevisore(post("x".repeat(MAX_CORPO_REVISORE + 1)), ambiente().deps))).s, 413);
  assertEquals((await esito(await gestisciRevisore(new Request("https://x.example/", { method: "DELETE" }), ambiente().deps))).s, 405);
  assertEquals((await gestisciRevisore(new Request("https://x.example/", { method: "OPTIONS" }), ambiente().deps)).status, 200);
});

Deno.test("password, email e IP non finiscono mai nel log", async () => {
  const casi = [ambiente(), ambiente({ utente: null }), ambiente({ erroreConta: true }), ambiente({ idDelCodice: ALTRO }), ambiente({ utente: { id: UID, email: EMAIL, identita: ["google"] } })];
  for (const a of casi) {
    await (await gestisciRevisore(post(giusto), a.deps)).body?.cancel();
    const tutto = a.log.join("\n");
    assert(tutto.length > 0);
    for (const x of [PW, EMAIL, "192.0.2.1", "codice-monouso"]) assert(!tutto.includes(x), x);
  }
});
