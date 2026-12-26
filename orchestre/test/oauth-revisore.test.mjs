/* P8 (25/12/2026): accesso del revisore nella pagina di consenso. Interruttore spento = nessun modulo e nessuna chiamata; acceso, il modulo
   compare solo se il server dice di sì, solo nella schermata di accesso, solo in questa pagina. Logica con un finto Supabase, nessuna rete. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const C = require("../../oauth/consent/consenso.js");
const RADICE = new URL("../../", import.meta.url);
const sorgente = readFileSync(new URL("oauth/consent/consenso.js", RADICE), "utf8");
const ID = "auth_Abc123-xyz";

function banco({ sessione = null, acceso = true, esito = { token_hash: "codice" }, verifica = null, revisore = true } = {}) {
  const L = [];
  let s = sessione;
  const sb = { auth: {
    getSession: async () => ({ data: { session: s } }),
    verifyOtp: async (o) => { L.push(["verifica", o]); if (verifica) return verifica; s = { user: { email: "esempio@example.org" } }; return { data: { session: s }, error: null }; },
    oauth: { getAuthorizationDetails: async (id) => { L.push(["dettagli", id]); return { data: { authorization_id: id, redirect_uri: "https://chatgpt.com/cb", client: { name: "ChatGPT" } }, error: null }; } },
  } };
  const ui = { caricamento() {}, login: (a) => L.push(["login", a]), errore: (c) => L.push(["err", c]), consenso: (i) => L.push(["cons", i]), vai() {}, revisore: (f) => L.push(["modulo", f]) };
  const env = { id: ID, sb };
  if (revisore) env.revisore = {
    stato: async () => { L.push(["stato"]); if (acceso instanceof Error) throw acceso; return acceso; },
    entra: async (e, p) => { L.push(["entra", e, p]); if (esito instanceof Error) throw esito; return esito; },
  };
  return { L, avvia: async () => { await C.flusso(env, ui); await new Promise((r) => setTimeout(r, 5)); }, nomi: () => L.map((x) => x[0]) };
}

test("nel repo l'interruttore è SPENTO", () => {
  assert.equal(C.ACCESSO_REVISORE, false);
  assert.match(sorgente, /revisore: ACCESSO_REVISORE \? revisoreDa\(/, "senza interruttore la pagina non passa l'accesso del revisore al flusso");
});

test("spento: la schermata di accesso è quella di sempre, nessuna chiamata", async () => {
  const b = banco({ revisore: false }); await b.avvia();
  assert.deepEqual(b.nomi(), ["login"]);
});

test("acceso nella pagina ma spento sul server, o server che non risponde: nessun modulo", async () => {
  for (const acceso of [false, new Error("rete")]) {
    const b = banco({ acceso }); await b.avvia();
    assert.deepEqual(b.nomi(), ["login", "stato"]);
  }
});

test("chi è già dentro non vede il modulo e la pagina non chiede lo stato", async () => {
  const b = banco({ sessione: { user: { email: "a@b.it" } } }); await b.avvia();
  assert.deepEqual(b.nomi(), ["dettagli", "cons"]);
});

test("credenziali giuste: codice monouso → sessione → consenso con lo stesso id (mai un'approvazione da sola)", async () => {
  const b = banco(); await b.avvia();
  assert.deepEqual(b.nomi(), ["login", "stato", "modulo"]);
  assert.equal(await b.L[2][1]("esempio@example.org", "finta"), null);
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(b.L.slice(3).map((x) => x.slice(0, 2)), [["entra", "esempio@example.org"], ["verifica", { token_hash: "codice", type: "magiclink" }], ["dettagli", ID], ["cons", { app: "ChatGPT", host: "chatgpt.com", email: "esempio@example.org" }]]);
});

test("credenziali rifiutate, codice scaduto o rete giù: un messaggio, nessuna sessione, nessun consenso", async () => {
  for (const [o, atteso] of [[{ esito: { errore: "revNo" } }, "revNo"], [{ esito: { errore: "revTroppe" } }, "revTroppe"], [{ esito: new Error("rete") }, "eRete"],
    [{ verifica: { data: {}, error: { message: "scaduto" } } }, "eInvio"], [{ verifica: { data: { session: null }, error: null } }, "eInvio"]]) {
    const b = banco(o); await b.avvia();
    assert.equal(await b.L[2][1]("x@example.org", "y"), atteso);
    await new Promise((r) => setTimeout(r, 5));
    assert.ok(!b.nomi().includes("cons") && !b.nomi().includes("dettagli"), atteso);
    assert.ok(C.testi("it")[atteso] && C.testi("en")[atteso], "il messaggio esiste in due lingue");
  }
});

test("revisoreDa: password solo nel corpo di un POST, mai nell'indirizzo; risposte tradotte in messaggi", async () => {
  const viste = []; let risposta = [200, { ok: true, token_hash: "h" }];
  const r = C.revisoreDa(async (u, o) => { viste.push([u, o]); return { ok: risposta[0] === 200, status: risposta[0], json: async () => risposta[1] }; }, "https://x.example/f");
  assert.deepEqual(await r.entra("e@example.org", "segreta"), { token_hash: "h" });
  assert.equal(viste[0][0], "https://x.example/f"); assert.equal(viste[0][1].method, "POST");
  assert.deepEqual(JSON.parse(viste[0][1].body), { email: "e@example.org", password: "segreta" });
  for (const [stato, codice] of [[401, "revNo"], [429, "revTroppe"], [403, "eInvio"], [503, "eInvio"]]) { risposta = [stato, { ok: false }]; assert.deepEqual(await r.entra("a", "b"), { errore: codice }); }
  for (const [d, atteso] of [[{ attivo: true }, true], [{ attivo: false }, false], [{ attivo: "si" }, false], [null, false]]) { risposta = [200, d]; assert.equal(await r.stato(), atteso); }
});

test("il modulo sta SOLO nella pagina di consenso: nessun'altra pagina o script del sito nomina la funzione", () => {
  const file = execFileSync("git", ["grep", "-lE", "accesso-revisore|ACCESSO_REVISORE|signInWithPassword\\(", "--", "*.js", "*.mjs", "*.html", ":!orchestre/test", ":!test", ":!**/vendor/**", ":!vendor"], { cwd: RADICE, encoding: "utf8" }).trim().split("\n");
  assert.deepEqual(file, ["oauth/consent/consenso.js"]);
});
