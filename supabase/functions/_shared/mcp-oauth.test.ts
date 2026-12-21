import { assert, assertEquals, assertRejects, assertStringIncludes, assertThrows } from "jsr:@std/assert@1";
import {
  type ChiaveJwk, controllaPerInsert, creaProgettoUtente, fornitoreJwks, leggiClientAmmessi, metadataRisorsa, sessioneViva, sessioneVivaDaStato, utenteAbilitato, PERCORSO_METADATA, RISORSA_MCP, SFIDA_401, SFIDA_401_TOKEN, URL_METADATA,
  verificaTokenUtente,
} from "./mcp-oauth.ts";
import { type Deps, type DepsUtente, gestisciMcp } from "./mcp-server.ts";

// Lotto O1: l'ingresso con token utente (OAuth di Supabase), i metadata RFC 9728 e le annotazioni. Chiavi generate qui, dati inventati.
const ISS = "https://prova.example.invalid/auth/v1";
const KID = "kid-di-prova";
const CLIENT = "11111111-1111-4111-8111-111111111111";
const UID_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const UID_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ADESSO = 1_800_000_000;
const ID = "5d0c0000-0000-4000-8000-000000000000";
const URL_MCP = "https://funzioni.example.invalid/functions/v1/mcp";

const enc = (s: string) => new TextEncoder().encode(s);
const b64u = (b: Uint8Array | string) => {
  const u = typeof b === "string" ? enc(b) : b;
  return btoa(String.fromCharCode(...u)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
async function coppia(kid = KID) {
  const p = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const pub = await crypto.subtle.exportKey("jwk", p.publicKey);
  return { priv: p.privateKey, jwk: { ...pub, kid, alg: "ES256", use: "sig" } as ChiaveJwk };
}
async function firma(priv: CryptoKey, header: Record<string, unknown>, payload: Record<string, unknown>) {
  const h = b64u(JSON.stringify(header)), p = b64u(JSON.stringify(payload));
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, priv, enc(h + "." + p)));
  return h + "." + p + "." + b64u(sig);
}
const buoni = (extra: Record<string, unknown> = {}) => ({
  iss: ISS, aud: "authenticated", exp: ADESSO + 3600, iat: ADESSO - 10, sub: UID_A, role: "authenticated", client_id: CLIENT, ...extra,
});

const K = await coppia();
const ALTRA = await coppia();   // stessa `kid`, chiave diversa: firma falsa
const cfg = (extra: Record<string, unknown> = {}) => ({
  issuer: ISS, clientIdAmmessi: [CLIENT], chiave: (kid: string) => Promise.resolve(kid === KID ? K.jwk : null), adesso: () => ADESSO, ...extra,
});
const token = (claims: Record<string, unknown> = {}, header: Record<string, unknown> = {}, chiave = K.priv) =>
  firma(chiave, { alg: "ES256", typ: "JWT", kid: KID, ...header }, buoni(claims));
const motivo = async (t: string, c = cfg()) => {
  const r = await verificaTokenUtente(t, c);
  return r.ok ? "ok" : r.motivo;
};

// ─────────────────────────────────────────────────────────────────────────────────── verifica del token
Deno.test("token valido: esce l'account (sub) e il client", async () => {
  const r = await verificaTokenUtente(await token(), cfg());
  assertEquals(r, { ok: true, uid: UID_A, clientId: CLIENT });
});
Deno.test("aud come elenco che contiene «authenticated»: valido; elenco senza: no", async () => {
  assertEquals(await motivo(await token({ aud: ["altro", "authenticated"] })), "ok");
  assertEquals(await motivo(await token({ aud: ["altro"] })), "aud");
});
Deno.test("scaduto (o scade adesso): rifiutato; senza exp: rifiutato", async () => {
  assertEquals(await motivo(await token({ exp: ADESSO - 1 })), "exp");
  assertEquals(await motivo(await token({ exp: ADESSO })), "exp");
  assertEquals(await motivo(await token({ exp: undefined })), "exp");
  assertEquals(await motivo(await token({ exp: "domani" })), "exp");
});
Deno.test("firma sbagliata (altra chiave con la stessa kid) o contenuto cambiato dopo la firma: rifiutato", async () => {
  assertEquals(await motivo(await token({}, {}, ALTRA.priv)), "firma");
  const t = (await token()).split(".");
  const manomesso = t[0] + "." + b64u(JSON.stringify(buoni({ sub: UID_B }))) + "." + t[2];
  assertEquals(await motivo(manomesso), "firma");
  assertEquals(await motivo(t[0] + "." + t[1] + "." + b64u(new Uint8Array(10))), "firma");   // firma di lunghezza sbagliata
});
Deno.test("alg diverso da ES256 (none, HS256): rifiutato prima di guardare il resto", async () => {
  for (const alg of ["none", "HS256", "RS256"]) assertEquals(await motivo(await token({}, { alg })), "alg");
  assertEquals(await motivo(b64u('{"alg":"none"}') + "." + b64u(JSON.stringify(buoni())) + "." + b64u("x".repeat(64))), "alg");
});
Deno.test("kid sconosciuta o mancante: rifiutato", async () => {
  assertEquals(await motivo(await token({}, { kid: "altra" })), "kid");
  assertEquals(await motivo(await token({}, { kid: undefined })), "kid");
});
Deno.test("iss sbagliato: rifiutato (anche se la firma è buona)", async () => {
  assertEquals(await motivo(await token({ iss: "https://altro.example.invalid/auth/v1" })), "iss");
  assertEquals(await motivo(await token({ iss: undefined })), "iss");
});
Deno.test("aud sbagliato o assente: rifiutato", async () => {
  assertEquals(await motivo(await token({ aud: "anon" })), "aud");
  assertEquals(await motivo(await token({ aud: RISORSA_MCP })), "aud");
  assertEquals(await motivo(await token({ aud: undefined })), "aud");
});
Deno.test("senza client_id (sessione del browser): rifiutato anche se tutto il resto è perfetto", async () => {
  assertEquals(await motivo(await token({ client_id: undefined })), "client_id_assente");
  assertEquals(await motivo(await token({ client_id: "" })), "client_id_assente");
  assertEquals(await motivo(await token({ client_id: 5 })), "client_id_assente");
});
Deno.test("client_id non ammesso (un client sconosciuto): rifiutato; elenco vuoto = nessuno entra", async () => {
  assertEquals(await motivo(await token({ client_id: "22222222-2222-4222-8222-222222222222" })), "client_id_non_ammesso");
  assertEquals(await motivo(await token(), cfg({ clientIdAmmessi: [] })), "client_id_non_ammesso");
});
Deno.test("ruolo diverso da authenticated, sub che non è un uuid, nbf nel futuro: rifiutati", async () => {
  assertEquals(await motivo(await token({ role: "anon" })), "ruolo");
  assertEquals(await motivo(await token({ sub: "admin" })), "sub");
  assertEquals(await motivo(await token({ nbf: ADESSO + 3600 })), "nbf");
  assertEquals(await motivo(await token({ nbf: ADESSO - 5 })), "ok");
});
Deno.test("forma: stringhe che non sono JWT, token enormi, parti non base64url: rifiutati senza lanciare", async () => {
  for (const t of ["", "a.b", "a.b.c.d", "....", "x".repeat(7000), "eyJ!.eyJ!.eyJ!", "spk_abc"]) assertEquals(await motivo(t), "forma");
  assertEquals(await motivo(b64u("non json") + "." + b64u("non json") + "." + b64u("x".repeat(64))), "forma");
});
Deno.test("JWKS non raggiungibile: la verifica LANCIA (il chiamante risponde 503, non 401)", async () => {
  await assertRejects(async () => { await verificaTokenUtente(await token(), cfg({ chiave: () => Promise.reject(new Error("rete")) })); });
});

// ─────────────────────────────────────────────────────────────────────────────────── cache del JWKS
Deno.test("JWKS: una sola lettura nel tempo di vita; ricarica scaduto; kid sconosciuta ricarica al massimo una volta al minuto", async () => {
  let t = 0, n = 0;
  const f = fornitoreJwks(() => { n++; return Promise.resolve({ keys: [K.jwk] }); }, { ttlMs: 300_000, riprovaMs: 60_000, adesso: () => t });
  assertEquals((await f(KID))?.kid, KID); assertEquals((await f(KID))?.kid, KID);
  assertEquals(n, 1);
  assertEquals(await f("ruotata"), null); assertEquals(n, 1, "appena caricato: niente seconda lettura");
  t = 61_000; assertEquals(await f("ruotata"), null); assertEquals(n, 2);
  assertEquals(await f("ruotata"), null); assertEquals(n, 2, "una volta al minuto");
  t = 400_000; await f(KID); assertEquals(n, 3, "scaduto dopo 5 minuti");
});
Deno.test("JWKS: se la ricarica fallisce si usa la copia vecchia fino a 10 minuti, poi si lancia", async () => {
  let t = 0, ok = true;
  const f = fornitoreJwks(() => ok ? Promise.resolve({ keys: [K.jwk] }) : Promise.reject(new Error("rete")), { ttlMs: 300_000, adesso: () => t });
  await f(KID);
  ok = false; t = 400_000; assertEquals((await f(KID))?.kid, KID);
  t = 700_000; await assertRejects(() => f(KID));
});

// ─────────────────────────────────────────────────────────────────────────────────── metadata e 401
Deno.test("metadata: `resource` è IDENTICO all'URL del server e la sfida 401 punta alla stessa risorsa", () => {
  const m = metadataRisorsa(ISS);
  assertEquals(m.resource, "https://mcp.stageplot.it/");
  assertEquals(m.resource, RISORSA_MCP);
  assertEquals(m.authorization_servers, [ISS]);
  assertEquals(m.bearer_methods_supported, ["header"]);
  assert(m.scopes_supported.length > 0 && m.resource_name);
  assertEquals(new URL(URL_METADATA).origin + "/", m.resource, "l'indirizzo dei metadata sta sullo stesso server");
  assertEquals(SFIDA_401, `Bearer resource_metadata="https://mcp.stageplot.it${PERCORSO_METADATA}"`);
  assertEquals(SFIDA_401_TOKEN, `Bearer error="invalid_token", resource_metadata="https://mcp.stageplot.it${PERCORSO_METADATA}"`);
});

// ─────────────────────────────────────────────────────────────────────────────────── il gestore, con il token utente
type Salvata = { token: string; uid: string; titolo: string; documento: unknown };
function ambiente(opz: { viva?: boolean; abilitato?: boolean; jwksKo?: boolean; esito?: Record<string, unknown> } = {}) {
  const salvate: Salvata[] = [], log: string[] = [], chiamate = { chiave: 0, sessione: 0, abilitato: 0 };
  const utente: DepsUtente = {
    authServer: ISS,
    verifica: (t) => verificaTokenUtente(t, cfg(opz.jwksKo ? { chiave: () => Promise.reject(new Error("rete")) } : {})),
    sessioneViva: () => { chiamate.sessione++; return Promise.resolve(opz.viva ?? true); },
    abilitato: () => { chiamate.abilitato++; return Promise.resolve(opz.abilitato ?? true); },
    creaProgetto: (token, uid, titolo, documento) => {
      salvate.push({ token, uid, titolo, documento });
      return Promise.resolve((opz.esito ?? { ok: true, id: ID, titolo, aggiornato_il: "2026-12-22T10:00:00Z" }) as never);
    },
  };
  const deps: Deps = {
    utente, log: (r) => log.push(r),
    creaProgetto: () => { chiamate.chiave++; return Promise.reject(new Error("RPC a chiave non attesa")); },
    elenco: () => { chiamate.chiave++; return Promise.reject(new Error("RPC a chiave non attesa")); },
    leggi: () => { chiamate.chiave++; return Promise.reject(new Error("RPC a chiave non attesa")); },
  };
  return { deps, salvate, log, chiamate };
}
const post = (corpo: unknown, credenziale: string | null, h: Record<string, string> = {}) =>
  new Request(URL_MCP, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...(credenziale ? { Authorization: "Bearer " + credenziale } : {}), ...h },
    body: JSON.stringify(corpo),
  });
// deno-lint-ignore no-explicit-any -- messaggio JSON-RPC letto a pezzi dal test
async function leggi(r: Response): Promise<any> {
  const t = await r.text();
  const riga = t.split("\n").find((l) => l.startsWith("data:"));
  return JSON.parse(riga ? riga.slice(5) : t);
}
const lista = { jsonrpc: "2.0", id: 2, method: "tools/list" };
const chiama = (nome: string, args: Record<string, unknown>) => ({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: nome, arguments: args } });

Deno.test("senza credenziali: 401 con WWW-Authenticate che indica i metadata, nulla è toccato", async () => {
  const { deps, chiamate } = ambiente();
  const r = await gestisciMcp(post({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "p", version: "1" } } }, null), deps);
  assertEquals(r.status, 401);
  assertEquals(r.headers.get("www-authenticate"), 'Bearer resource_metadata="https://mcp.stageplot.it/.well-known/oauth-protected-resource"');
  assertEquals(chiamate, { chiave: 0, sessione: 0, abilitato: 0 });
});
Deno.test("token rifiutato (client_id mancante, scaduto, firma): 401 con la stessa sfida; il token non finisce nei log né nella risposta", async () => {
  for (const t of [await token({ client_id: undefined }), await token({ exp: ADESSO - 5 }), await token({}, {}, ALTRA.priv)]) {
    const { deps, log, chiamate } = ambiente();
    const r = await gestisciMcp(post(lista, t), deps);
    assertEquals(r.status, 401);
    assertEquals(r.headers.get("www-authenticate"), SFIDA_401_TOKEN);
    const corpo = await r.text();
    assert(!corpo.includes(t) && !log.join("\n").includes(t) && !log.join("\n").includes(t.split(".")[1]), "il token non si riporta");
    assertEquals(chiamate, { chiave: 0, sessione: 0, abilitato: 0 }, "nessuna chiamata a rete dopo un token rifiutato");
  }
});
Deno.test("token valido: tools/list mostra solo tipi_elemento e crea_progetto; i JWT non passano mai per le RPC a chiave", async () => {
  const { deps, chiamate } = ambiente();
  const r = await gestisciMcp(post(lista, await token()), deps);
  assertEquals(r.status, 200);
  const nomi = (await leggi(r)).result.tools.map((t: { name: string }) => t.name).sort();
  assertEquals(nomi, ["crea_progetto", "tipi_elemento"]);
  assertEquals(chiamate.chiave, 0);
});
Deno.test("crea_progetto con token utente: scrive come l'utente del token (sub), mai un altro; il corpo non può cambiare l'account", async () => {
  const { deps, salvate, chiamate } = ambiente();
  const t = await token();   // utente A
  // l'agente (o un testo iniettato) prova a indicare un altro account: gli argomenti sconosciuti non contano
  const r = await gestisciMcp(post(chiama("crea_progetto", { titolo: "Prova OAuth", user_id: UID_B, uid: UID_B, palco: { w: 1000, d: 800 }, elementi: [{ tipo: "vlnpost", x: 300, y: 300, user_id: UID_B }] }), t), deps);
  assertEquals(r.status, 200);
  const j = await leggi(r);
  assert(!j.result.isError, JSON.stringify(j));
  const out = JSON.parse(j.result.content[0].text);
  assertEquals(out.id, ID);
  assertEquals(out.link, "https://stageplot.it/app/?p=" + ID);
  assertEquals(salvate.length, 1);
  assertEquals(salvate[0].uid, UID_A);
  assertEquals(salvate[0].token, t);
  assertEquals(salvate[0].titolo, "Prova OAuth");
  const d = salvate[0].documento as { variants: { state: { _generatore: string; items: unknown[] } }[] };
  assertEquals(d.variants[0].state._generatore, "mcp");
  assert(!JSON.stringify(d).includes(UID_B), "nel documento non c'è l'altro account");
  assertEquals(chiamate.chiave, 0);
  assertEquals([chiamate.sessione, chiamate.abilitato], [1, 1]);
});
Deno.test("l'utente B (altro token) scrive nel proprio account, non in quello di A", async () => {
  const { deps, salvate } = ambiente();
  const tB = await token({ sub: UID_B });
  await gestisciMcp(post(chiama("crea_progetto", { titolo: "Di B" }), tB), deps);
  assertEquals(salvate.map((s) => s.uid), [UID_B]);
});
Deno.test("elenco_progetti e leggi_progetto con token utente: non esistono (arrivano in O3), nessuna RPC a chiave", async () => {
  const { deps, chiamate } = ambiente();
  for (const nome of ["elenco_progetti", "leggi_progetto"]) {
    const r = await gestisciMcp(post(chiama(nome, { id: ID }), await token()), deps);
    const j = await leggi(r);
    assert(j.error || j.result?.isError, nome + " non deve funzionare con il token utente");
  }
  assertEquals(chiamate.chiave, 0);
});
Deno.test("sessione revocata (App collegate → Revoca): 401 subito, anche se il JWT non è ancora scaduto", async () => {
  const { deps, salvate } = ambiente({ viva: false });
  const r = await gestisciMcp(post(chiama("crea_progetto", { titolo: "x" }), await token()), deps);
  assertEquals(r.status, 401);
  assertEquals(r.headers.get("www-authenticate"), SFIDA_401_TOKEN);
  assertEquals(salvate.length, 0);
});
Deno.test("account non abilitato al connettore: 403, nulla viene scritto", async () => {
  const { deps, salvate } = ambiente({ abilitato: false });
  const r = await gestisciMcp(post(chiama("crea_progetto", { titolo: "x" }), await token()), deps);
  assertEquals(r.status, 403);
  assertEquals(salvate.length, 0);
});
Deno.test("JWKS non raggiungibile: 503 con Retry-After (non 401: il token potrebbe essere buono)", async () => {
  const { deps, log } = ambiente({ jwksKo: true });
  const r = await gestisciMcp(post(lista, await token()), deps);
  assertEquals(r.status, 503);
  assertEquals(r.headers.get("retry-after"), "5");
  assert(log.length === 1 && !log[0].includes("rete"));
});
Deno.test("token rifiutato dall'API del database (JWT scaduto lì): 401, non un errore del servizio", async () => {
  const { deps } = ambiente({ esito: { ok: false, errore: "chiave_non_valida" } });
  const r = await gestisciMcp(post(chiama("crea_progetto", { titolo: "x" }), await token()), deps);
  assertEquals(r.status, 401);
  assertEquals(r.headers.get("www-authenticate"), SFIDA_401_TOKEN);
});
Deno.test("tetto dei 500 progetti con token utente: messaggio chiaro, nessun 401", async () => {
  const { deps } = ambiente({ esito: { ok: false, errore: "troppi_progetti" } });
  const r = await gestisciMcp(post(chiama("crea_progetto", { titolo: "x" }), await token()), deps);
  assertEquals(r.status, 200);
  assertStringIncludes((await leggi(r)).result.content[0].text, "500 progetti");
});
Deno.test("un JWT senza dipendenza utente (funzione senza OAuth) è un 401 come una chiave sbagliata", async () => {
  const { deps } = ambiente();
  delete deps.utente;
  const r = await gestisciMcp(post(lista, await token()), deps);
  assertEquals(r.status, 401);
});
Deno.test("la chiave spk_ resta com'era: 4 strumenti, nessuna verifica del token, nessuna chiamata di rete d'autenticazione", async () => {
  const { deps, chiamate } = ambiente();
  const chiave = "spk_" + "ab12".repeat(16);
  const r = await gestisciMcp(post(lista, chiave), deps);
  assertEquals(r.status, 200);
  const nomi = (await leggi(r)).result.tools.map((t: { name: string }) => t.name).sort();
  assertEquals(nomi, ["crea_progetto", "elenco_progetti", "leggi_progetto", "tipi_elemento"]);
  assertEquals([chiamate.sessione, chiamate.abilitato], [0, 0]);
});

Deno.test("GET dei metadata: 200 JSON pubblico, senza credenziali, `resource` = URL del server; il resto dei GET resta 405", async () => {
  const { deps } = ambiente();
  const r = await gestisciMcp(new Request(URL_MCP + PERCORSO_METADATA, { method: "GET" }), deps);
  assertEquals(r.status, 200);
  assertStringIncludes(r.headers.get("content-type") ?? "", "application/json");
  const m = await r.json();
  assertEquals(m, metadataRisorsa(ISS));
  assertEquals(m.resource, "https://mcp.stageplot.it/");
  assertEquals(m.authorization_servers[0], ISS);
  assertEquals((await gestisciMcp(new Request(URL_MCP, { method: "GET" }), deps)).status, 405);
  assertEquals((await gestisciMcp(new Request(URL_MCP + "/.well-known/altro", { method: "GET" }), deps)).status, 405);
});

// ─────────────────────────────────────────────────────────────────────────────────── annotazioni (directory Anthropic e OpenAI)
Deno.test("ogni strumento ha title e annotazioni coerenti (readOnlyHint o destructiveHint, openWorldHint), nome ≤ 64, con la chiave e con il token", async () => {
  const { deps } = ambiente();
  for (const cred of ["spk_" + "ab12".repeat(16), await token()]) {
    const tools = (await leggi(await gestisciMcp(post(lista, cred), deps))).result.tools as {
      name: string; title?: string; description?: string; annotations?: Record<string, unknown>;
    }[];
    assert(tools.length >= 2);
    for (const t of tools) {
      assert(t.name.length <= 64 && /^[a-z_]+$/.test(t.name), t.name);
      assert(t.title && t.title.length > 2, t.name + ": title");
      assert(t.description && t.description.length > 40, t.name + ": descrizione");
      const a = t.annotations ?? {};
      assertEquals(typeof a.readOnlyHint, "boolean", t.name + ": readOnlyHint");
      assertEquals(typeof a.destructiveHint, "boolean", t.name + ": destructiveHint");
      assertEquals(typeof a.openWorldHint, "boolean", t.name + ": openWorldHint");
      assertEquals(a.openWorldHint, false, t.name + ": parla solo con stageplot.it");
      assertEquals(a.title, t.title, t.name + ": annotations.title");
      if (a.readOnlyHint) assertEquals(a.destructiveHint, false, t.name + ": uno strumento di sola lettura non distrugge");
    }
    // nessuno strumento è distruttivo: niente cancella né sovrascrive
    assert(tools.every((t) => t.annotations?.destructiveHint === false));
    // crea_progetto scrive (non è di sola lettura); gli altri leggono soltanto
    for (const t of tools) assertEquals(t.annotations?.readOnlyHint, t.name !== "crea_progetto", t.name);
  }
});

// ─────────────────────────────────────────────────────────────────────────────────── scrivere come l'utente
function clienteFinto(esito: { data: { id?: unknown; updated_at?: unknown } | null; error: { code?: string } | null }) {
  const viste: { tabella: string; riga: Record<string, unknown>; colonne: string }[] = [];
  const cliente = {
    from: (tabella: string) => ({
      insert: (riga: Record<string, unknown>) => ({
        select: (colonne: string) => ({ single: () => { viste.push({ tabella, riga, colonne }); return Promise.resolve(esito); } }),
      }),
    }),
  };
  return { cliente, viste };
}
const DOC = { _doc: 1, _v: 5, active: "v1", variants: [{ id: "v1", name: "Scena 1", state: { _v: 5, items: [] } }] };
Deno.test("creaProgettoUtente: insert su stageplot_projects con user_id del token, schema e titolo; risponde con id e data", async () => {
  const { cliente, viste } = clienteFinto({ data: { id: ID, updated_at: "2026-12-22T10:00:00Z" }, error: null });
  const r = await creaProgettoUtente(cliente, UID_A, "  Il mio  ", DOC);
  assertEquals(r, { ok: true, id: ID, titolo: "Il mio", aggiornato_il: "2026-12-22T10:00:00Z" });
  assertEquals(viste.length, 1);
  assertEquals(viste[0].tabella, "stageplot_projects");
  assertEquals(viste[0].riga, { user_id: UID_A, schema_version: 5, title: "Il mio", data: DOC });
});
Deno.test("creaProgettoUtente: gli errori del database si leggono per codice (mai per messaggio)", async () => {
  const esito = (code: string) => clienteFinto({ data: null, error: { code } }).cliente;
  assertEquals((await creaProgettoUtente(esito("54000"), UID_A, "x", DOC)).errore, "troppi_progetti");
  assertEquals((await creaProgettoUtente(esito("23514"), UID_A, "x", DOC)).errore, "documento_troppo_grande");
  assertEquals((await creaProgettoUtente(esito("PGRST301"), UID_A, "x", DOC)).errore, "chiave_non_valida");
  await assertRejects(() => creaProgettoUtente(esito("42501"), UID_A, "x", DOC), Error, "db");   // RLS: errore nostro, non del token
  await assertRejects(() => creaProgettoUtente(esito("XX000"), UID_A, "x", DOC), Error, "db");
  await assertRejects(() => creaProgettoUtente(clienteFinto({ data: null, error: null }).cliente, UID_A, "x", DOC), Error, "db");
});
Deno.test("controllaPerInsert: stesse regole di mcp_crea_progetto (titolo, forma del documento, dimensione)", () => {
  assertEquals(controllaPerInsert("ok", DOC), null);
  assertEquals(controllaPerInsert("", DOC), "titolo_non_valido");
  assertEquals(controllaPerInsert("   ", DOC), "titolo_non_valido");
  assertEquals(controllaPerInsert("x".repeat(121), DOC), "titolo_non_valido");
  assertEquals(controllaPerInsert("x".repeat(120), DOC), null);
  assertEquals(controllaPerInsert("a\u0000b", DOC), "titolo_non_valido");
  assertEquals(controllaPerInsert("ok", null), "documento_non_valido");
  assertEquals(controllaPerInsert("ok", { ...DOC, _doc: 2 }), "documento_non_valido");
  assertEquals(controllaPerInsert("ok", { ...DOC, variants: [] }), "documento_non_valido");
  assertEquals(controllaPerInsert("ok", { ...DOC, variants: Array(21).fill(DOC.variants[0]) }), "documento_non_valido");
  assertEquals(controllaPerInsert("ok", { ...DOC, variants: Array(20).fill(DOC.variants[0]) }), null);
  assertEquals(controllaPerInsert("ok", { ...DOC, extra: "x".repeat(2 * 1024 * 1024 + 1) }), "documento_troppo_grande");
});
Deno.test("creaProgettoUtente: un documento non valido non arriva al database", async () => {
  const { cliente, viste } = clienteFinto({ data: { id: ID }, error: null });
  assertEquals((await creaProgettoUtente(cliente, UID_A, "", DOC)).errore, "titolo_non_valido");
  assertEquals(viste.length, 0);
});

// ─────────────────────────────────────────────────────────────────────────────────── C3: la logica di index.ts, ora provabile
Deno.test("sessioneVivaDaStato: 200 viva; 401 e 403 chiusa; ogni altro stato è un guasto (lancia, mai «viva»)", () => {
  assertEquals(sessioneVivaDaStato(200), true);
  assertEquals(sessioneVivaDaStato(401), false);
  assertEquals(sessioneVivaDaStato(403), false);
  for (const st of [204, 400, 404, 429, 500, 502, 503]) assertThrows(() => sessioneVivaDaStato(st), Error, "auth");
});
Deno.test("sessioneViva: chiede /user al server Auth col token e la chiave pubblica; rete giù → lancia", async () => {
  let visto: { url: string; auth: string | null; apikey: string | null } | null = null;
  const f = (stato: number) => (url: string, init: RequestInit) => {
    const h = new Headers(init.headers);
    visto = { url, auth: h.get("authorization"), apikey: h.get("apikey") };
    return Promise.resolve({ status: stato, body: null });
  };
  assertEquals(await sessioneViva(f(200), ISS, "pub", "tok"), true);
  assertEquals(visto, { url: ISS + "/user", auth: "Bearer tok", apikey: "pub" });
  assertEquals(await sessioneViva(f(403), ISS, "pub", "tok"), false);
  await assertRejects(() => sessioneViva(f(500), ISS, "pub", "tok"));
  await assertRejects(() => sessioneViva(() => Promise.reject(new Error("rete")), ISS, "pub", "tok"));
});
Deno.test("leggiClientAmmessi: spazi, virgole doppie e vuoto", () => {
  assertEquals(leggiClientAmmessi(" a , b,,c ,"), ["a", "b", "c"]);
  assertEquals(leggiClientAmmessi("a"), ["a"]);
  assertEquals(leggiClientAmmessi(""), []);
  assertEquals(leggiClientAmmessi(" , ,"), []);
  assertEquals(leggiClientAmmessi(undefined), []);
  assertEquals(leggiClientAmmessi(null), []);
});
const clienteAbilitati = (esito: { data: { user_id?: unknown } | null; error: unknown }) => {
  const visto: string[] = [];
  const c = {
    from: (t: string) => { visto.push("from:" + t); return {
      select: (col: string) => { visto.push("select:" + col); return {
        eq: (k: string, v: string) => { visto.push(`eq:${k}=${v}`); return { maybeSingle: () => Promise.resolve(esito) }; },
      }; },
    }; },
  };
  return { c, visto };
};
Deno.test("utenteAbilitato: vale solo la riga del PROPRIO uid; riga di un altro uid o assente = no; errore = lancia", async () => {
  const ok = clienteAbilitati({ data: { user_id: UID_A }, error: null });
  assertEquals(await utenteAbilitato(ok.c, UID_A), true);
  assertEquals(ok.visto, ["from:mcp_abilitati", "select:user_id", "eq:user_id=" + UID_A]);
  assertEquals(await utenteAbilitato(clienteAbilitati({ data: { user_id: UID_B }, error: null }).c, UID_A), false, "riga di un altro account");
  assertEquals(await utenteAbilitato(clienteAbilitati({ data: null, error: null }).c, UID_A), false);
  await assertRejects(() => utenteAbilitato(clienteAbilitati({ data: null, error: { code: "x" } }).c, UID_A));
  await assertRejects(() => utenteAbilitato(clienteAbilitati({ data: { user_id: UID_A }, error: { code: "x" } }).c, UID_A), Error, "db");
});
Deno.test("D4: i 401 si leggono dal browser (Expose-Headers con www-authenticate) e la chiave respinta non porta resource_metadata", async () => {
  const { deps } = ambiente();
  const r = await gestisciMcp(post(lista, null, { Origin: "https://claude.ai" }), deps);
  assertEquals(r.status, 401);
  assertStringIncludes((r.headers.get("access-control-expose-headers") ?? "").toLowerCase(), "www-authenticate");
  await r.body?.cancel();
});
