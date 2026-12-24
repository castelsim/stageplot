import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { type Deps, type EsitoCestina, gestisciMcp } from "./mcp-server.ts";

// Q7 (0123): `cestina_progetto` sul server TS, con il database finto. Le regole vere (24 ore, mai toccato dall'editor, origine, titolare) stanno nella RPC e si provano
// sul Postgres (`orchestre/test/rls-mcp-cestina.test.mjs`); qui: forma dello strumento, messaggi, id, risposte strane, log senza chiave. Dati inventati.
const CHIAVE = "spk_" + "ab12".repeat(16);
const ID = "5d0c0000-0000-4000-8000-000000000000";
const URL_MCP = "https://funzioni.example.invalid/functions/v1/mcp";

function finto(esito: EsitoCestina | (() => Promise<EsitoCestina>)) {
  const viste: { chiave: string; id: string }[] = [], log: string[] = [];
  const deps: Deps = {
    creaProgetto: () => Promise.reject(new Error("non atteso")),
    elenco: () => Promise.reject(new Error("non atteso")),
    leggi: () => Promise.reject(new Error("non atteso")),
    cestina: (chiave, id) => { viste.push({ chiave, id }); return typeof esito === "function" ? esito() : Promise.resolve(esito); },
    log: (r) => log.push(r),
  };
  return { deps, viste, log };
}
const post = (corpo: unknown) =>
  new Request(URL_MCP, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer " + CHIAVE }, body: JSON.stringify(corpo) });
// deno-lint-ignore no-explicit-any -- messaggio JSON-RPC letto a pezzi dal test
async function leggi(r: Response): Promise<any> {
  const t = await r.text();
  const riga = t.split("\n").find((l) => l.startsWith("data:"));
  return JSON.parse(riga ? riga.slice(5) : t);
}
const cestina = (args: Record<string, unknown>) => ({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "cestina_progetto", arguments: args } });
const OK: EsitoCestina = { ok: true, id: ID, titolo: "Prova di bozza", cestinato_il: "2026-12-24T10:00:00Z", gia_nel_cestino: false };

Deno.test("Q7: riuscita = id, titolo, ora di Roma e nota «nel Cestino, non cancellato»; passa la STESSA chiave e l'id in minuscolo", async () => {
  const { deps, viste } = finto(OK);
  const j = await leggi(await gestisciMcp(post(cestina({ id: ID.toUpperCase() })), deps));
  assert(!j.result.isError, JSON.stringify(j.result));
  const d = JSON.parse(j.result.content[0].text);
  assertEquals([d.id, d.titolo, d.cestinato_il_roma, d.gia_nel_cestino], [ID, "Prova di bozza", "24/12/2026 11:00", false]);
  assertStringIncludes(d.nota, "not deleted");
  assertEquals(j.result.structuredContent, d);
  assertEquals(viste, [{ chiave: CHIAVE, id: ID }]);
});

Deno.test("Q7: già nel Cestino = ok idempotente, con l'avviso «nothing was changed»", async () => {
  const { deps } = finto({ ...OK, gia_nel_cestino: true });
  const d = JSON.parse((await leggi(await gestisciMcp(post(cestina({ id: ID })), deps))).result.content[0].text);
  assertEquals(d.gia_nel_cestino, true);
  assertStringIncludes(d.nota, "nothing was changed");
});

Deno.test("Q7: ogni condizione non rispettata dà un errore chiaro che dice QUALE (e rimanda all'app)", async () => {
  const casi: [string, string][] = [
    ["creato_nell_editor", "made in the editor"],
    ["oltre_24_ore", "more than 24 hours ago"],
    ["modificato_nell_editor", "edited in the editor"],
    ["lavoro_nell_app", "Work was added"],
    ["consulenza_attiva", "active consultation"],
    ["non_trovato", "not found"],
    ["bloccato", "blocked"],
  ];
  for (const [errore, atteso] of casi) {
    const { deps } = finto({ ok: false, errore });
    const j = await leggi(await gestisciMcp(post(cestina({ id: ID })), deps));
    assert(j.result.isError, errore);
    assertStringIncludes(j.result.content[0].text, atteso);
    if (errore !== "non_trovato" && errore !== "bloccato") assertStringIncludes(j.result.content[0].text, "from the");
  }
});

Deno.test("Q7: id non valido rifiutato PRIMA del database", async () => {
  const { deps, viste } = finto(OK);
  for (const id of ["../x", "", "5d0c0000", ID + "x"]) {
    const j = await leggi(await gestisciMcp(post(cestina({ id })), deps));
    assert(j.error || j.result?.isError, "rifiutata: " + id);
  }
  assertEquals(viste.length, 0);
});

Deno.test("Q7: chiave revocata (chiave_non_valida) → 401; troppe richieste → 429", async () => {
  const a = await gestisciMcp(post(cestina({ id: ID })), finto({ ok: false, errore: "chiave_non_valida" }).deps);
  assertEquals(a.status, 401);
  const b = await gestisciMcp(post(cestina({ id: ID })), finto({ ok: false, errore: "troppe_richieste" }).deps);
  assertEquals(b.status, 429);
});

Deno.test("Q7: RPC che lancia o servizio assente = errore generico, senza la chiave nei log; risposta ok senza id valido = errore, mai un successo inventato", async () => {
  const { deps, log } = finto(() => Promise.reject(new Error("rpc " + CHIAVE)));
  const j = await leggi(await gestisciMcp(post(cestina({ id: ID })), deps));
  assert(j.result.isError);
  assert(!JSON.stringify(j).includes(CHIAVE) && !log.join("\n").includes(CHIAVE));
  const senzaId = await leggi(await gestisciMcp(post(cestina({ id: ID })), finto({ ok: true, id: "../x" }).deps));
  assert(senzaId.result.isError);
  const nessuno: Deps = { creaProgetto: () => Promise.reject(new Error("x")), elenco: () => Promise.reject(new Error("x")), leggi: () => Promise.reject(new Error("x")) };
  assert((await leggi(await gestisciMcp(post(cestina({ id: ID })), nessuno))).result.isError);
});

Deno.test("Q7: il titolo del progetto è testo dell'utente: tagliato e senza controlli; descrizione e annotazioni come decise (destructive, idempotent, non open-world)", async () => {
  const { deps } = finto({ ...OK, titolo: "A\u0007" + "b".repeat(300) });
  const d = JSON.parse((await leggi(await gestisciMcp(post(cestina({ id: ID })), deps))).result.content[0].text);
  assert(d.titolo.length <= 120 && ![...d.titolo].some((c: string) => c.charCodeAt(0) < 32));
  const t = (await leggi(await gestisciMcp(post({ jsonrpc: "2.0", id: 2, method: "tools/list" }), deps))).result.tools.find((x: { name: string }) => x.name === "cestina_progetto");
  assertEquals(t.annotations, { title: "Move a draft to the Trash", readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false });
  for (const frase of ["NOT a delete", "last 24 hours", "never opened and saved in the editor", "never erased for good"]) assertStringIncludes(t.description, frase);
});
