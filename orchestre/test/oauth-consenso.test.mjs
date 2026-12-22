/* Pagina di consenso OAuth (/oauth/consent/, O2 22/12/2026): la logica, con un finto Supabase in memoria. Nessuna rete. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const C = require("../../oauth/consent/consenso.js");

const ID = "auth_Abc123-xyz";
function finto({ sessione = { user: { email: "a@b.it" } }, dettagli, scelta } = {}) {
  const chiamate = [];
  const sb = { auth: {
    getSession: async () => ({ data: { session: sessione } }),
    oauth: {
      getAuthorizationDetails: async (id) => { chiamate.push(["dettagli", id]); return dettagli ?? { data: { authorization_id: id, redirect_uri: "https://claude.ai/api/mcp/auth_callback", client: { name: "Claude", uri: "https://claude.ai" }, user: { email: "a@b.it" } }, error: null }; },
      approveAuthorization: async (id, o) => { chiamate.push(["approva", id, o]); return scelta ?? { data: { redirect_url: "https://claude.ai/api/mcp/auth_callback?code=1" }, error: null }; },
      denyAuthorization: async (id, o) => { chiamate.push(["nega", id, o]); return scelta ?? { data: { redirect_url: "https://claude.ai/api/mcp/auth_callback?error=access_denied" }, error: null }; },
    } } };
  return { sb, chiamate };
}
function conUscita(sb) { const u = []; sb.auth.signOut = async (o) => { u.push(o); return { error: null }; }; return u; }
function conScambio(sb, esito) {
  const sc = []; let sessione = false;
  sb.auth.getSession = async () => ({ data: { session: sessione ? { user: { email: "a@b.it" } } : null } });
  sb.auth.exchangeCodeForSession = async (c) => { sc.push(c); if (esito === "ko") return { data: null, error: { message: "x" } }; sessione = true; return { data: {}, error: null }; };
  return sc;
}
function uiFinta() {
  const ev = [];
  return { ev, ui: {
    caricamento: () => ev.push(["car"]), login: (a, v) => ev.push(["login", a, v]), errore: (c) => ev.push(["err", c]),
    consenso: (i, a) => ev.push(["cons", i, a]), vai: (u) => ev.push(["vai", u]) } };
}
const ultimo = (ev) => ev[ev.length - 1];

test("leggiId: solo caratteri innocui, mai percorsi", () => {
  assert.equal(C.leggiId("?authorization_id=" + ID), ID);
  assert.equal(C.leggiId("?x=1&authorization_id=" + ID + "&y=2"), ID);
  for (const c of ["", "?", "?authorization_id=", "?authorization_id=../x", "?authorization_id=a/b/cdefgh", "?authorization_id=abc", "?authorization_id=a%2Fbcdefgh", "?authorization_id=a%00bcdefg", "?authorization_id=%E0%A4%A", "?xauthorization_id=" + ID, null])
    assert.equal(C.leggiId(c), null, "rifiutato: " + c);
});

test("redirectSicuro: https e loopback, nient'altro", () => {
  assert.equal(C.redirectSicuro("https://claude.ai/cb?code=1"), "https://claude.ai/cb?code=1");
  assert.equal(C.redirectSicuro("http://localhost:33418/callback?code=1"), "http://localhost:33418/callback?code=1");
  assert.equal(C.redirectSicuro("http://127.0.0.1:5/cb"), "http://127.0.0.1:5/cb");
  for (const c of ["javascript:alert(1)", "data:text/html,x", "http://evil.example/cb", "https://u:p@claude.ai/cb", "//evil.example", "/relativo", "", null, "http://localhost.evil.example/cb"])
    assert.equal(C.redirectSicuro(c), null, "rifiutato: " + c);
});

test("senza id valido: errore, nessuna chiamata", async () => {
  const { sb, chiamate } = finto(); const { ev, ui } = uiFinta();
  await C.flusso({ id: null, sb }, ui);
  assert.deepEqual(ev, [["err", "eManca"]]); assert.equal(chiamate.length, 0);
});

test("senza sessione: login; accedi torna qui con lo stesso authorization_id", async () => {
  const { sb, chiamate } = finto({ sessione: null }); const { ev, ui } = uiFinta();
  const dati = []; 
  await C.flusso({ id: ID, sb, accedi: async (b) => { dati.push(["g", b]); return true; }, riserva: (b) => dati.push(["r", b]) }, ui);
  assert.equal(ultimo(ev)[0], "login"); assert.equal(chiamate.length, 0, "senza sessione non si leggono i dettagli");
  await ultimo(ev)[1].accedi();
  assert.deepEqual(dati, [["g", "/oauth/consent/?authorization_id=" + ID]]);
  await ultimo(ev)[1].riserva();
  assert.deepEqual(dati[1], ["r", "/oauth/consent/?authorization_id=" + ID]);
});

test("se Google non può partire, si ripiega sull'accesso di riserva con lo stesso ritorno", async () => {
  const { sb } = finto({ sessione: null }); const { ev, ui } = uiFinta(); const dati = [];
  await C.flusso({ id: ID, sb, accedi: async () => false, riserva: (b) => dati.push(b) }, ui);
  await ultimo(ev)[1].accedi();
  assert.deepEqual(dati, ["/oauth/consent/?authorization_id=" + ID]);
});

test("dentro: i dettagli si chiedono con l'id dell'indirizzo e si mostra il consenso", async () => {
  const { sb, chiamate } = finto(); const { ev, ui } = uiFinta();
  await C.flusso({ id: ID, sb }, ui);
  assert.deepEqual(chiamate, [["dettagli", ID]]);
  const [t, info] = ultimo(ev);
  assert.equal(t, "cons");
  assert.deepEqual(info, { app: "Claude", host: "claude.ai", email: "a@b.it" });
});

test("già consentito (solo redirect_url): rimando immediato", async () => {
  const { sb } = finto({ dettagli: { data: { redirect_url: "https://claude.ai/cb?code=9" }, error: null } }); const { ev, ui } = uiFinta();
  await C.flusso({ id: ID, sb }, ui);
  assert.deepEqual(ultimo(ev), ["vai", "https://claude.ai/cb?code=9"]);
});

test("già consentito ma verso un indirizzo non sicuro: nessun rimando", async () => {
  const { sb } = finto({ dettagli: { data: { redirect_url: "javascript:alert(1)" }, error: null } }); const { ev, ui } = uiFinta();
  await C.flusso({ id: ID, sb }, ui);
  assert.deepEqual(ultimo(ev), ["err", "eDest"]);
  assert.ok(!ev.some((e) => e[0] === "vai"));
});

test("richiesta scaduta o errore del server: messaggio, nessun pulsante", async () => {
  for (const dettagli of [{ data: null, error: { message: "x" } }, { data: {}, error: null }]) {
    const { sb } = finto({ dettagli }); const { ev, ui } = uiFinta();
    await C.flusso({ id: ID, sb }, ui);
    assert.deepEqual(ultimo(ev), ["err", "eScaduta"]);
  }
});

test("Consenti approva con l'id dell'indirizzo e rimanda; mai deny", async () => {
  const { sb, chiamate } = finto(); const { ev, ui } = uiFinta();
  await C.flusso({ id: ID, sb }, ui);
  await ultimo(ev)[2].consenti();
  assert.deepEqual(chiamate.slice(1), [["approva", ID, { skipBrowserRedirect: true }]]);
  assert.deepEqual(ultimo(ev), ["vai", "https://claude.ai/api/mcp/auth_callback?code=1"]);
});

test("Nega nega con l'id dell'indirizzo e rimanda con l'errore; mai approve", async () => {
  const { sb, chiamate } = finto(); const { ev, ui } = uiFinta();
  await C.flusso({ id: ID, sb }, ui);
  await ultimo(ev)[2].nega();
  assert.deepEqual(chiamate.slice(1), [["nega", ID, { skipBrowserRedirect: true }]]);
  assert.match(ultimo(ev)[1], /error=access_denied/);
  assert.ok(!chiamate.some((c) => c[0] === "approva"));
});

test("un secondo tocco mentre si invia non approva due volte", async () => {
  const { sb, chiamate } = finto(); const { ev, ui } = uiFinta();
  await C.flusso({ id: ID, sb }, ui);
  const az = ultimo(ev)[2];
  await Promise.all([az.consenti(), az.consenti(), az.nega()]);
  assert.equal(chiamate.filter((c) => c[0] !== "dettagli").length, 1);
});

test("dopo la scelta il rimando verso un indirizzo non sicuro non parte", async () => {
  const { sb } = finto({ scelta: { data: { redirect_url: "http://evil.example/cb" }, error: null } }); const { ev, ui } = uiFinta();
  await C.flusso({ id: ID, sb }, ui);
  await ultimo(ev)[2].consenti();
  assert.equal(ultimo(ev)[0], "err"); assert.ok(!ev.some((e) => e[0] === "vai"));
});

test("errore del server nell'approvazione: messaggio e si può riprovare", async () => {
  const { sb, chiamate } = finto({ scelta: { data: null, error: { message: "boom" } } }); const { ev, ui } = uiFinta();
  await C.flusso({ id: ID, sb }, ui);
  const az = ultimo(ev)[2];
  await az.consenti();
  assert.deepEqual(ultimo(ev), ["err", "eInvio"]);
  await az.consenti();
  assert.equal(chiamate.filter((c) => c[0] === "approva").length, 2);
});

test("testi: italiano di serie, inglese se il browser è inglese; stesse chiavi", () => {
  assert.equal(C.testi("it-IT").consenti, "Consenti"); assert.equal(C.testi("en-GB").consenti, "Allow"); assert.equal(C.testi(undefined).consenti, "Consenti");
  assert.deepEqual(Object.keys(C.testi("it")).sort(), Object.keys(C.testi("en")).sort());
});

test("la pagina: noindex, CSP stretta, niente script in linea, niente storage proprio", () => {
  const html = readFileSync(new URL("../../oauth/consent/index.html", import.meta.url), "utf8");
  const js = readFileSync(new URL("../../oauth/consent/consenso.js", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.match(html, /name="robots" content="noindex,nofollow"/);
  assert.match(html, /script-src 'self'; style-src 'self'/);
  assert.match(html, /frame-ancestors|orchestre\/src\/frame\.js/);
  assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/i.test(html), "nessuno script in linea");
  assert.ok(!/localStorage|sessionStorage|innerHTML/.test(js), "la pagina non scrive storage proprio e non usa innerHTML");
});

test("C1 · ritorno dall'accesso con ?code=: scambio del code, indirizzo ripulito, poi il consenso con lo stesso id", async () => {
  const { sb, chiamate } = finto(); const sc = conScambio(sb); const { ev, ui } = uiFinta(); const pul = [];
  await C.flusso({ id: ID, sb, code: "cod-1234-abcd", pulisci: (b) => pul.push(b) }, ui);
  assert.deepEqual(sc, ["cod-1234-abcd"]);
  assert.deepEqual(pul, ["/oauth/consent/?authorization_id=" + ID]);
  assert.deepEqual(chiamate, [["dettagli", ID]]);
  assert.equal(ultimo(ev)[0], "cons");
});

test("C1 · scambio fallito: indirizzo ripulito lo stesso e si mostra il login, non «scaduta»", async () => {
  const { sb } = finto(); conScambio(sb, "ko"); const { ev, ui } = uiFinta(); const pul = [];
  await C.flusso({ id: ID, sb, code: "cod-1234-abcd", pulisci: (b) => pul.push(b) }, ui);
  assert.equal(pul.length, 1); assert.equal(ultimo(ev)[0], "login");
});

test("C1 · senza code lo scambio non parte; leggiCode accetta solo caratteri innocui", () => {
  assert.equal(C.leggiCode("?authorization_id=" + ID + "&code=abc-123_DEF.x"), "abc-123_DEF.x");
  for (const c of ["", "?code=", "?code=a/b/cdefgh", "?code=abc", "?xcode=abcdefgh", null]) assert.equal(C.leggiCode(c), null, "rifiutato: " + c);
});

test("C1 · senza code nell'indirizzo exchangeCodeForSession non viene chiamato", async () => {
  const { sb } = finto(); const sc = conScambio(sb); const { ui } = uiFinta();
  await C.flusso({ id: ID, sb, code: null }, ui);
  assert.deepEqual(sc, []);
});

test("C3 · i testi «Non potrà» non promettono il falso: si possono modificare i progetti (aggiungi_elementi), niente «password»", () => {
  for (const l of ["it", "en"]) {
    const T = C.testi(l);
    assert.ok(!("n3" in T), "n3 tolta");
    assert.ok(!/modificare i progetti|edit the projects|password/i.test([T.n1, T.n2].join(" ")), l + ": promessa falsa");
    assert.match(T.n1, l === "it" ? /cancellare i tuoi progetti/ : /delete your projects/);
    assert.match(T.n2, l === "it" ? /altre parti del tuo account/ : /other parts of your account/);
  }
});

test("D4 · il fuoco non va su «Consenti»", () => {
  const js = readFileSync(new URL("../../oauth/consent/consenso.js", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.ok(!/si\.focus/.test(js), "fuoco su Consenti");
  assert.match(js, /h1\.focus/);
});

test("D1 · redirect_uri non sicuro (o assente): errore PRIMA del consenso, nessun pulsante, nessuna approvazione", async () => {
  for (const ru of ["cursor://anysphere.cursor/cb", "javascript:alert(1)", "http://evil.example/cb", undefined]) {
    const { sb, chiamate } = finto({ dettagli: { data: { authorization_id: ID, redirect_uri: ru, client: { name: "X" } }, error: null } }); const { ev, ui } = uiFinta();
    await C.flusso({ id: ID, sb }, ui);
    assert.deepEqual(ultimo(ev), ["err", "eDest"], String(ru));
    assert.ok(!ev.some((e) => e[0] === "cons") && !chiamate.some((c) => c[0] === "approva"));
  }
});

test("D1 · loopback http resta ammesso", async () => {
  const { sb } = finto({ dettagli: { data: { authorization_id: ID, redirect_uri: "http://localhost:33418/callback", client: { name: "Claude Code" } }, error: null } }); const { ev, ui } = uiFinta();
  await C.flusso({ id: ID, sb }, ui);
  assert.equal(ultimo(ev)[0], "cons");
});

test("D2 · «Non sei tu?»: signOut locale e di nuovo il login con lo stesso authorization_id", async () => {
  const { sb } = finto(); const u = conUscita(sb); const { ev, ui } = uiFinta(); const dati = [];
  await C.flusso({ id: ID, sb, accedi: async (b) => { dati.push(["g", b]); return true; }, riserva: () => {} }, ui);
  const az = ultimo(ev)[2]; assert.equal(typeof az.esci, "function");
  await az.esci();
  assert.deepEqual(u, [{ scope: "local" }]);
  assert.equal(ultimo(ev)[0], "login");
  await ultimo(ev)[1].accedi();
  assert.deepEqual(dati, [["g", "/oauth/consent/?authorization_id=" + ID]]);
});

test("D2 · l'email mostrata è quella del server, non della sessione locale", async () => {
  const { sb } = finto({ sessione: { user: { email: "locale@x.it" } } }); const { ev, ui } = uiFinta();
  await C.flusso({ id: ID, sb }, ui);
  assert.equal(ultimo(ev)[1].email, "a@b.it");
});

test("D3 · 401/403 sui dettagli: signOut locale e login con avviso, non «scaduta»; altri errori restano «scaduta»", async () => {
  for (const status of [401, 403]) {
    const { sb } = finto({ dettagli: { data: null, error: { status, message: "jwt" } } }); const u = conUscita(sb); const { ev, ui } = uiFinta();
    await C.flusso({ id: ID, sb, accedi: async () => true, riserva: () => {} }, ui);
    assert.deepEqual(u, [{ scope: "local" }]);
    assert.equal(ultimo(ev)[0], "login"); assert.equal(ultimo(ev)[2], "loginSessione");
  }
  const { sb } = finto({ dettagli: { data: null, error: { status: 404, message: "x" } } }); const { ev, ui } = uiFinta();
  await C.flusso({ id: ID, sb }, ui);
  assert.deepEqual(ultimo(ev), ["err", "eScaduta"]);
});

test("D8 · una sola nota (host + revoca), testi it/en con le stesse chiavi", () => {
  const js = readFileSync(new URL("../../oauth/consent/consenso.js", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.equal((js.match(/nodo\("p", "nota"/g) || []).length, 1);
  for (const l of ["it", "en"]) { const T = C.testi(l); assert.match(T.nota, /\{host\}/); assert.ok(T.esci && T.loginSessione && T.notaSenzaHost); }
});
