import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { type Deps, type EsitoLeggi, gestisciMcp } from "./mcp-server.ts";
import { SCHEMI_USCITA } from "./mcp-schemi.ts";
import { palcoCronologiaUtente } from "./mcp-oauth.ts";

// E1 (25/12/2026): lo strumento `cronologia_palco` e i campi di versione di `leggi_progetto`. Database finto, dati inventati.
const CHIAVE = "spk_" + "ab12".repeat(16);
const ID = "5d0c0000-0000-4000-8000-000000000000";
const URL_MCP = "https://funzioni.example.invalid/functions/v1/mcp";

const post = (corpo: unknown) =>
  new Request(URL_MCP, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer " + CHIAVE }, body: JSON.stringify(corpo) });
// deno-lint-ignore no-explicit-any -- messaggio JSON-RPC letto a pezzi dal test
async function leggi(r: Response): Promise<any> {
  const t = await r.text();
  const riga = t.split("\n").find((l) => l.startsWith("data:"));
  return JSON.parse(riga ? riga.slice(5) : t);
}
const chiama = (nome: string, args: Record<string, unknown>) => ({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: nome, arguments: args } });

const PUNTI = [
  { punto: 12, quando: "2026-12-24T10:00:00Z", quando_roma: "24/12/2026 11:00", fonte: "mcp", tipo: "agente", scene: 2, elementi_per_scena: [5, 3], data: { variants: [] },
    riassunto: { scena: "Vabc", operazioni: ["sposta i1", "aggiungi i2\u0007\u0000x", "x".repeat(300)] } },
  { punto: 9, quando_roma: "24/12/2026 09:30", fonte: "app", tipo: "salvataggio", scene: 1, elementi_per_scena: [4], riassunto: {} },
];
function finto(palco?: Deps["palco"], leggiR?: EsitoLeggi) {
  const chiamate: { fn: string; args: Record<string, unknown> }[] = [];
  const deps: Deps = {
    creaProgetto: () => Promise.resolve({ ok: true }),
    elenco: () => Promise.resolve({ ok: true, totale: 0, progetti: [] }),
    leggi: () => Promise.resolve(leggiR ?? { ok: true, id: ID, titolo: "Prova", aggiornato_il: "2026-12-24T10:00:00Z", bloccato: false, attiva: "Vabc", scene: [] }),
    palco: palco === undefined ? (_c, fn, args) => { chiamate.push({ fn, args }); return Promise.resolve({ ok: true, id: ID, versione_palco: "1798152064942367", totale: 2, punti: PUNTI, documento: { variants: [] } }); } : palco,
  };
  return { deps, chiamate };
}
const usa = async (deps: Deps, nome: string, args: Record<string, unknown>) => (await leggi(await gestisciMcp(post(chiama(nome, args)), deps))).result;

Deno.test("E1 cronologia_palco: forma dell'uscita, quando in ora di Roma, riassunto dell'agente dentro dati_utente e ripulito, nessun documento", async () => {
  const { deps, chiamate } = finto();
  const r = await usa(deps, "cronologia_palco", { id: ID.toUpperCase(), quante: 5 });
  assert(!r.isError, JSON.stringify(r.content));
  assertEquals(chiamate, [{ fn: "cronologia", args: { p_id: ID, p_quante: 5 } }]);
  const sc = r.structuredContent;
  assertEquals(sc.id, ID); assertEquals(sc.versione_palco, "1798152064942367"); assertEquals(sc.totale, 2);
  assertStringIncludes(sc.avviso, "dati_utente");
  assertEquals(sc.punti.length, 2);
  assertEquals(sc.punti[0].punto, 12); assertEquals(sc.punti[0].quando_roma, "24/12/2026 11:00");
  assertEquals(sc.punti[0].elementi_per_scena, [5, 3]);
  assertEquals(sc.punti[0].dati_utente.riassunto.scena, "Vabc");
  const ops: string[] = sc.punti[0].dati_utente.riassunto.operazioni;
  assertEquals(ops[0], "sposta i1");
  assert([...ops[1]].every((c) => c.charCodeAt(0) > 31), "caratteri di controllo tolti");
  assert(ops[2].length <= 100, "operazioni tagliate a 100 caratteri");
  assertEquals(sc.punti[1].dati_utente, undefined, "punto dell'editor: nessun riassunto");
  assertEquals(r.content[0].text, JSON.stringify(sc), "testo = JSON di structuredContent");
  assert(!("data" in sc.punti[0]) && !("documento" in sc) && !r.content[0].text.includes('"variants"'), "mai il documento");
  assert(SCHEMI_USCITA.cronologia_palco.safeParse(sc).success, "rispetta l'outputSchema");
});

Deno.test("E1 cronologia_palco: al massimo 50 punti, anche se il database ne desse di più", async () => {
  const molti = Array.from({ length: 60 }, (_, i) => ({ punto: 100 - i, quando_roma: "24/12/2026 11:00", fonte: "app", tipo: "salvataggio", scene: 1, elementi_per_scena: [1], riassunto: {} }));
  const r = await usa(finto(() => Promise.resolve({ ok: true, id: ID, totale: 60, punti: molti })).deps, "cronologia_palco", { id: ID });
  assertEquals(r.structuredContent.punti.length, 50);
});

Deno.test("E1 cronologia_palco: quante di serie 20, id non valido, database fermo, non trovato, strumento non disponibile", async () => {
  const a = finto();
  await usa(a.deps, "cronologia_palco", { id: ID });
  assertEquals(a.chiamate[0].args.p_quante, 20);
  assertEquals((await usa(a.deps, "cronologia_palco", { id: "no" })).isError, true);
  const tropi = await leggi(await gestisciMcp(post(chiama("cronologia_palco", { id: ID, quante: 51 })), a.deps));
  assert(tropi.error || tropi.result?.isError, "oltre 50 rifiutato");
  const rotto = await usa(finto(() => Promise.reject(new Error("db"))).deps, "cronologia_palco", { id: ID });
  assertEquals(rotto.isError, true); assertStringIncludes(rotto.content[0].text, "try again");
  const nt = await usa(finto(() => Promise.resolve({ ok: false, errore: "non_trovato" })).deps, "cronologia_palco", { id: ID });
  assertEquals(nt.isError, true);
  assert(!JSON.stringify(nt.content).includes("db"), "nessun dettaglio interno");
  const spenta = await usa(finto(() => Promise.resolve({ ok: false, errore: "cronologia_spenta" })).deps, "cronologia_palco", { id: ID });
  assertEquals(spenta.isError, true); assertStringIncludes(spenta.content[0].text, "not active yet");
  const nd = await usa({ ...finto().deps, palco: undefined }, "cronologia_palco", { id: ID });
  assertEquals(nd.isError, true); assertStringIncludes(nd.content[0].text, "not available");
});

Deno.test("E1 cronologia_palco: sola lettura, descrizione in inglese ≤ 700 caratteri che non cita il ripristino", async () => {
  const j = await leggi(await gestisciMcp(post({ jsonrpc: "2.0", id: 2, method: "tools/list" }), finto().deps));
  const t = j.result.tools.find((x: { name: string }) => x.name === "cronologia_palco");
  assertEquals(t.annotations, { title: "Stage plot history", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });
  assert(t.description.length <= 700, "lunghezza " + t.description.length);
  assertStringIncludes(t.description, "earlier versions");
  assert(!/ripristina_palco|modifica_palco/.test(t.description), "non cita strumenti che non ci sono ancora");
});

Deno.test("E1 leggi_progetto: versione_palco e, per ogni scena, versione_scena, versione, stato, esportata (anche in altre_scene); forme strane scartate", async () => {
  const scene = [
    { id: "Va", nome: "Uno", elementi_totali: 0, elementi: [], versione_scena: "0123456789ab", versione: 2, stato: "bozza", esportata: false },
    { id: "Vb", nome: "Due", elementi_totali: 0, elementi: [], versione_scena: "0123456789AB", versione: 1000, stato: "approvato", esportata: "sì" },
    { id: "Vc", nome: "Tre", elementi_totali: 0, elementi: [], versione_scena: "ffffffffffff", versione: 3, stato: "chiusa", esportata: true },
  ];
  const { deps } = finto(undefined, { ok: true, id: ID, titolo: "Prova", aggiornato_il: "2026-12-24T10:00:00Z", bloccato: false, attiva: "Va", versione_palco: "1798152064942367", scene });
  const r = await usa(deps, "leggi_progetto", { id: ID });
  assert(!r.isError, JSON.stringify(r.content));
  const sc = r.structuredContent;
  assertEquals(sc.versione_palco, "1798152064942367");
  assertEquals(sc.scene[0].versione_scena, "0123456789ab"); assertEquals(sc.scene[0].versione, 2); assertEquals(sc.scene[0].stato, "bozza"); assertEquals(sc.scene[0].esportata, false);
  const [b, c] = sc.altre_scene;
  assertEquals([b.versione_scena, b.versione, b.stato, b.esportata], [undefined, undefined, undefined, undefined], "forme fuori elenco: assenti");
  assertEquals([c.versione_scena, c.versione, c.stato, c.esportata], ["ffffffffffff", 3, "chiusa", true]);
  const senza = await usa(finto(undefined, { ok: true, id: ID, titolo: "x", versione_palco: "abc", scene: [] }).deps, "leggi_progetto", { id: ID });
  assertEquals(senza.structuredContent.versione_palco, undefined, "versione_palco non numerica: assente");
});

Deno.test("E1 token OAuth: palcoCronologiaUtente chiama SOLO la RPC mcp_utente_palco_cronologia con gli argomenti dati", async () => {
  const viste: { fn: string; a: unknown }[] = [];
  const cliente = { rpc: (fn: string, a: unknown) => { viste.push({ fn, a }); return Promise.resolve({ data: { ok: true, punti: [] }, error: null }); } };
  // deno-lint-ignore no-explicit-any -- il client finto ha solo `rpc`
  const r = await palcoCronologiaUtente(cliente as any, { p_id: ID, p_quante: 3 });
  assertEquals(viste, [{ fn: "mcp_utente_palco_cronologia", a: { p_id: ID, p_quante: 3 } }]);
  assertEquals(r.ok, true);
});
