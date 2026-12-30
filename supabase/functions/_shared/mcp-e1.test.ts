import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { z } from "npm:zod@4.6.7";
import { azzeraCacheSpazi, type Deps, type EsitoLeggi, gestisciMcp } from "./mcp-server.ts";
import { SCHEMA_LEGGI_PROGETTO_STORICO } from "./mcp-schemi.ts";
import RIF from "./fixtures/mcp-main-leggi-progetto.json" with { type: "json" };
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

const PROBE = "00000000-0000-0000-0000-000000000000";
// lotto D: `stato` (0150, la domanda «la scrittura del palco è visibile?») è un'altra sonda, con le sue prove in mcp-modifica.test.ts
const fuoriSonda = (c: { fn: string; args: Record<string, unknown> }[]) => c.filter((x) => x.args.p_id !== PROBE && x.fn !== "stato");
const lista = async (deps: Deps) => (await leggi(await gestisciMcp(post({ jsonrpc: "2.0", id: 2, method: "tools/list" }), deps))).result.tools as { name: string; description: string; inputSchema: { properties: Record<string, unknown>; required?: string[] }; outputSchema: { properties: Record<string, unknown>; required?: string[] }; annotations: Record<string, unknown> }[];
/** database finto con l'interruttore `palco_storico` acceso (la sonda con il progetto nullo risponde «non trovato») o spento (`cronologia_spenta`) */
function conInterruttore(acceso: boolean, dopoLaSonda?: Deps["palco"]) {
  const chiamate: { fn: string; args: Record<string, unknown> }[] = [];
  const base = finto((_c, fn, args) => {
    chiamate.push({ fn, args });
    if (args.p_id === PROBE) return Promise.resolve(acceso ? { ok: false, errore: "non_trovato" } : { ok: false, errore: "cronologia_spenta" });
    return dopoLaSonda ? dopoLaSonda(_c, fn, args) : Promise.resolve({ ok: true, id: ID, versione_palco: "1798152064942367", totale: 2, punti: PUNTI, documento: { variants: [] } });
  });
  azzeraCacheSpazi();
  return { deps: base.deps, chiamate };
}

Deno.test("N14 leggi_progetto(cronologia): forma dell'uscita, quando in ora di Roma, riassunto dell'agente dentro dati_utente e ripulito, nessun documento", async () => {
  const { deps, chiamate } = conInterruttore(true);
  const r = await usa(deps, "leggi_progetto", { id: ID.toUpperCase(), cronologia: true, quante: 5 });
  assert(!r.isError, JSON.stringify(r.content));
  assertEquals(fuoriSonda(chiamate), [{ fn: "cronologia", args: { p_id: ID, p_quante: 5 } }]);
  const sc = r.structuredContent;
  assertEquals(sc.id, ID); assertEquals(sc.scene_totali, 0, "il resto della risposta di leggi_progetto c'è sempre");
  const c = sc.cronologia;
  assertEquals(c.totale, 2);
  assertEquals(c.punti.length, 2);
  assertEquals(c.punti[0].punto, 12); assertEquals(c.punti[0].quando_roma, "24/12/2026 11:00");
  assertEquals(c.punti[0].elementi_per_scena, [5, 3]);
  assertEquals(c.punti[0].dati_utente.riassunto.scena, "Vabc");
  const ops: string[] = c.punti[0].dati_utente.riassunto.operazioni;
  assertEquals(ops[0], "sposta i1");
  assert([...ops[1]].every((x) => x.charCodeAt(0) > 31), "caratteri di controllo tolti");
  assert(ops[2].length <= 100, "operazioni tagliate a 100 caratteri");
  assertEquals(c.punti[1].dati_utente, undefined, "punto dell'editor: nessun riassunto");
  assertEquals(r.content[0].text, JSON.stringify(sc), "testo = JSON di structuredContent");
  assert(!("data" in c.punti[0]) && !("documento" in c) && !r.content[0].text.includes('"variants"'), "mai il documento");
  assert(SCHEMA_LEGGI_PROGETTO_STORICO.safeParse(sc).success, "rispetta l'outputSchema nuovo");
});

Deno.test("N14 leggi_progetto: senza `cronologia` la risposta non ha la chiave e la RPC della cronologia non si chiama", async () => {
  const { deps, chiamate } = conInterruttore(true);
  const r = await usa(deps, "leggi_progetto", { id: ID });
  assert(!r.isError); assertEquals("cronologia" in r.structuredContent, false);
  assertEquals(fuoriSonda(chiamate), []);
  const falso = await usa(deps, "leggi_progetto", { id: ID, cronologia: false, quante: 9 });
  assertEquals("cronologia" in falso.structuredContent, false); assertEquals(fuoriSonda(chiamate), []);
});

Deno.test("N14 leggi_progetto(cronologia): al massimo 50 punti, anche se il database ne desse di più", async () => {
  const molti = Array.from({ length: 60 }, (_, i) => ({ punto: 100 - i, quando_roma: "24/12/2026 11:00", fonte: "app", tipo: "salvataggio", scene: 1, elementi_per_scena: [1], riassunto: {} }));
  const r = await usa(conInterruttore(true, () => Promise.resolve({ ok: true, id: ID, totale: 60, punti: molti })).deps, "leggi_progetto", { id: ID, cronologia: true });
  assertEquals(r.structuredContent.cronologia.punti.length, 50);
});

Deno.test("N14 leggi_progetto(cronologia): quante di serie 20, oltre 50 rifiutato, database fermo, non trovato, cronologia spenta nel frattempo, porta assente", async () => {
  const a = conInterruttore(true);
  await usa(a.deps, "leggi_progetto", { id: ID, cronologia: true });
  assertEquals(fuoriSonda(a.chiamate)[0].args.p_quante, 20);
  const tropi = await leggi(await gestisciMcp(post(chiama("leggi_progetto", { id: ID, cronologia: true, quante: 51 })), a.deps));
  assert(tropi.error || tropi.result?.isError, "oltre 50 rifiutato");
  const zero = await leggi(await gestisciMcp(post(chiama("leggi_progetto", { id: ID, cronologia: true, quante: 0 })), a.deps));
  assert(zero.error || zero.result?.isError, "meno di 1 rifiutato");
  const rotto = await usa(conInterruttore(true, () => Promise.reject(new Error("db"))).deps, "leggi_progetto", { id: ID, cronologia: true });
  assertEquals(rotto.isError, true); assertStringIncludes(rotto.content[0].text, "try again");
  const nt = await usa(conInterruttore(true, () => Promise.resolve({ ok: false, errore: "non_trovato" })).deps, "leggi_progetto", { id: ID, cronologia: true });
  assertEquals(nt.isError, true);
  assert(!JSON.stringify(nt.content).includes("db"), "nessun dettaglio interno");
  const spenta = await usa(conInterruttore(true, () => Promise.resolve({ ok: false, errore: "cronologia_spenta" })).deps, "leggi_progetto", { id: ID, cronologia: true });
  assertEquals(spenta.isError, true); assertStringIncludes(spenta.content[0].text, "not active yet");
  assertEquals((await usa(a.deps, "leggi_progetto", { id: "no", cronologia: true })).isError, true);
});

Deno.test("N14 sonda: UNA lettura per richiesta, cache di 30 s; porta assente, errore o risposta strana = spento", async () => {
  let ora = Date.parse("2026-12-25T10:00:00Z");
  const { deps, chiamate } = conInterruttore(true);
  deps.adesso = () => new Date(ora);
  await lista(deps);
  assertEquals(chiamate.filter((x) => x.args.p_id === PROBE).length, 1, "una sonda per richiesta di elenco");
  await lista(deps); await usa(deps, "leggi_progetto", { id: ID });
  assertEquals(chiamate.filter((x) => x.args.p_id === PROBE).length, 1, "cache: nessuna sonda in più entro 30 s");
  ora += 31_000; await lista(deps);
  assertEquals(chiamate.filter((x) => x.args.p_id === PROBE).length, 2, "scaduta la cache si rilegge");
  // solo `tipi_elemento` e simili non leggono l'interruttore
  const n = chiamate.length; await usa(deps, "tipi_elemento", {});
  assertEquals(chiamate.length, n);
  for (const f of [{ ...finto().deps, palco: undefined }, finto(() => Promise.reject(new Error("db"))).deps, finto(() => Promise.resolve({ ok: false, errore: "chiave_non_valida" })).deps, finto(() => Promise.resolve({ ok: true, punti: [] })).deps]) {
    azzeraCacheSpazi();
    const t = (await lista(f as Deps)).find((x) => x.name === "leggi_progetto")!;
    assertEquals("cronologia" in t.inputSchema.properties, f.palco !== undefined && (await (f.palco!("spk_x", "cronologia", { p_id: PROBE, p_quante: 1 }).catch(() => ({})) as { ok?: boolean })).ok === true, "spento salvo risposta valida");
  }
});

Deno.test("N14 interruttore SPENTO: leggi_progetto identico a main byte per byte (descrizione, schema di ingresso e di uscita, annotazioni), nessun parametro, nessuno strumento cronologia_palco", async () => {
  const { deps, chiamate } = conInterruttore(false);
  const t = await lista(deps);
  const lp = t.find((x) => x.name === "leggi_progetto")!;
  const main = RIF.leggi_progetto;
  assertEquals(lp.description, main.description);
  assertEquals(JSON.stringify(lp.inputSchema), JSON.stringify(main.inputSchema));
  assertEquals(JSON.stringify(lp.outputSchema), JSON.stringify(main.outputSchema));
  assertEquals(JSON.stringify(lp.annotations), JSON.stringify(main.annotations));
  assert(!("cronologia" in lp.inputSchema.properties) && !("quante" in lp.inputSchema.properties));
  assert(!t.some((x) => x.name === "cronologia_palco"), "lo strumento vecchio non c'è");
  assertEquals(t.length, 16, "strumenti a spazi e cronologia spenti");
  // un client con lo schema vecchio in memoria che passa `cronologia`: il parametro non esiste, la chiamata dà la lettura di sempre, e la RPC non si chiama
  const r = await usa(deps, "leggi_progetto", { id: ID, cronologia: true, quante: 5 });
  assert(!r.isError); assertEquals("cronologia" in r.structuredContent, false);
  assertEquals(fuoriSonda(chiamate), []);
});

Deno.test("N14 interruttore ACCESO: compare `cronologia` + `quante` con UNA frase in più nella descrizione; l'uscita di main resta valida e ogni campo `required` resta", async () => {
  const t = await lista(conInterruttore(true).deps);
  const lp = t.find((x) => x.name === "leggi_progetto")!;
  const main = RIF.leggi_progetto as unknown as { description: string; inputSchema: { properties: Record<string, unknown>; required?: string[] }; outputSchema: { properties: Record<string, unknown>; required?: string[] }; annotations: Record<string, unknown> };
  assertEquals(Object.keys(lp.inputSchema.properties), [...Object.keys(main.inputSchema.properties), "cronologia", "quante"]);
  assertEquals(lp.inputSchema.required, main.inputSchema.required, "id resta l'unico obbligatorio");
  const FRASE = "With `cronologia: true` it also lists the earlier versions of the stage plot (answer key `cronologia`). ";
  assertEquals(lp.description.split(FRASE).join(""), main.description, "UNA frase in più, nient'altro");
  assertEquals(lp.description.split(FRASE).length - 1, 1, "la frase compare una volta sola");
  assertEquals(lp.annotations, main.annotations);
  // outputSchema solo additivo
  assertEquals(lp.outputSchema.required, main.outputSchema.required);
  const nuove = Object.keys(lp.outputSchema.properties).filter((k) => !(k in main.outputSchema.properties));
  assertEquals(nuove, ["cronologia"]);
  for (const k of Object.keys(main.outputSchema.properties)) assertEquals(JSON.stringify(lp.outputSchema.properties[k]), JSON.stringify(main.outputSchema.properties[k]), "campo di main invariato: " + k);
  assert(!(lp.outputSchema.required ?? []).includes("cronologia"), "la chiave nuova è FACOLTATIVA");
  assertEquals(t.length, 16, "con la sola cronologia accesa gli strumenti non crescono");
  // una risposta SENZA la chiave nuova e una CON, contro lo schema di uscita di main (convertito da JSON Schema)
  const schemaMain = z.fromJSONSchema(main.outputSchema as never);
  const senza = await usa(conInterruttore(true).deps, "leggi_progetto", { id: ID });
  const con = await usa(conInterruttore(true).deps, "leggi_progetto", { id: ID, cronologia: true });
  assert(schemaMain.safeParse(senza.structuredContent).success, "senza cronologia: valida contro lo schema di main");
  assert(schemaMain.safeParse(con.structuredContent).success, "con cronologia: valida contro lo schema di main (campo in più ammesso)");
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
