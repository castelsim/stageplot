import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { type Deps, gestisciMcp, INFO_SERVER, VERSIONE_SERVER } from "./mcp-server.ts";
import { SCHEMI_USCITA } from "./mcp-schemi.ts";

// Q1 (24/12/2026): annotazioni giuste, structuredContent + outputSchema su tutti i 18 strumenti, identità del server. Database finto, dati inventati.
const CHIAVE = "spk_" + "ab12".repeat(16);
const ID = "5d0c0000-0000-4000-8000-000000000000";
const URL_MCP = "https://funzioni.example.invalid/functions/v1/mcp";
const COD = "aB3dE5gH7jK9";
const PNG_1PX = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

const deps: Deps = {
  creaProgetto: () => Promise.resolve({ ok: true, id: ID, titolo: "Prova", aggiornato_il: "2026-12-24T10:00:00Z" }),
  elenco: () => Promise.resolve({ ok: true, totale: 1, progetti: [{ id: ID, titolo: "Serata di prova", aggiornato_il: "2026-12-24T10:00:00Z", bloccato: false }] }),
  leggi: () => Promise.resolve({
    ok: true, id: ID, titolo: "Serata di prova", aggiornato_il: "2026-12-24T10:00:00Z", bloccato: false, attiva: "Vabc",
    scene: [{ id: "Vabc", nome: "Base", palco: { w: 1000, d: 800 }, elementi_totali: 1, elementi: [{ id: "i1", tipo: "cantante", x: 500, y: 300, rot: 0, etichetta: "Voce" }] }],
  }),
  scheda: (_c, fn) => Promise.resolve(({
    leggi: { ok: true, id: ID, revisione: 4, progetto: "Serata di prova", telefoni_oscurati: true, sezioni: [{ sezione: "info", nome: "Info evento", versione: 2, testo: "Evento: prova" }] },
    aggiorna: { ok: true, sezione: "info", versione: 3, revisione: 5 },
    nota: { ok: true, sezione: "note", versione: 2, revisione: 6, aggiunta_il: "24/12 11:00" },
    cronologia: { ok: true, revisione: 6, revisioni: [{ revisione: 6, quando_roma: "24/12/2026 11:00", fonte: "mcp", tipo: "nota", sezioni: [{ sezione: "note", versione: 2, caratteri: 20 }] }] },
    ripristina: { ok: true, revisione: 7, ripristinate_a: 4, sezioni: [{ sezione: "info", versione: 4 }] },
    cerca: { ok: true, risultati: [{ id: ID, data: "27/12/2026", sezione: "info", progetto: "Serata di prova", estratto: "Evento: prova" }] },
  } as Record<string, Record<string, unknown>>)[fn]),
  palco: () => Promise.resolve({ ok: true, id: ID, versione_palco: "1798152064942367", totale: 1, punti: [{ punto: 7, quando_roma: "24/12/2026 11:00", fonte: "app", tipo: "salvataggio", scene: 1, elementi_per_scena: [3], riassunto: {} }] }),
  controllo: () => Promise.resolve({ ok: true, eventi: [{ id: ID, titolo: "Serata di prova", luogo: "Teatro Finto", data: "2026-12-27", fonte_data: "documento", ora: "18:00", sezioni: { info: "Data: 27/12/2026", pasti: "Nessun pasto organizzato: ognuno per sé" }, scena: null, dal_luogo: [] }], altri: 0 }),
  eventi: () => Promise.resolve({ ok: true, eventi: [{ id: ID, titolo: "Serata di prova", data: "2026-12-27", fonte_data: "documento", ora: "18:00", luogo: "Teatro Finto" }], altri: 0, senza_data: { totale: 0, recenti: [] } }),
  render: () => Promise.resolve({ ok: true, link: "https://mcp.stageplot.it/f/abc", scade_il: "2026-12-24T11:00:00Z", nome_file: "prova.png", formato: "png", larghezza_px: 100, altezza_px: 80, anteprima_b64: PNG_1PX, anteprima_mime: "image/png", generato_il: "2026-12-24T10:00:00Z" }),
  cestina: () => Promise.resolve({ ok: true, id: ID, titolo: "Prova", cestinato_il: "2026-12-24T10:00:00Z", gia_nel_cestino: false }),
  linkVivo: (_c, _id, azione) => Promise.resolve(azione === "leggi"
    ? { ok: true, link: [{ codice: COD, scena: null, creato_il: "2026-12-24T10:00:00Z" }] }
    : azione === "revoca" ? { ok: true, revocati: 1 } : { ok: true, codice: COD, scena: null, creato_il: "2026-12-24T10:00:00Z", nuovo: true }),
};

const post = (corpo: unknown) =>
  new Request(URL_MCP, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer " + CHIAVE }, body: JSON.stringify(corpo) });
// deno-lint-ignore no-explicit-any -- messaggio JSON-RPC letto a pezzi dal test
async function leggi(r: Response): Promise<any> {
  const t = await r.text();
  const riga = t.split("\n").find((l) => l.startsWith("data:"));
  return JSON.parse(riga ? riga.slice(5) : t);
}
const chiama = (nome: string, args: Record<string, unknown>) => ({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: nome, arguments: args } });
const lista = async () => (await leggi(await gestisciMcp(post({ jsonrpc: "2.0", id: 2, method: "tools/list" }), deps))).result.tools as {
  name: string; outputSchema?: { type?: string }; annotations: Record<string, boolean>;
}[];

/** una chiamata riuscita per ognuno dei 18 strumenti */
const CASI: [string, Record<string, unknown>][] = [
  ["tipi_elemento", { cerca: "violin" }],
  ["crea_progetto", { titolo: "Prova", elementi: [{ tipo: "cantante", x: 500, y: 300 }] }],
  ["controlla_disposizione", { elementi: [{ tipo: "cantante", x: 500, y: 300 }] }],
  ["controlla_disposizione", { id: ID }],
  ["elenco_progetti", {}],
  ["leggi_progetto", { id: ID }],
  ["leggi_scheda", { id: ID }],
  ["aggiorna_sezione", { id: ID, sezione: "info", testo: "x", versione: 2 }],
  ["aggiungi_nota", { id: ID, testo: "x" }],
  ["cronologia_scheda", { id: ID }],
  ["ripristina_scheda", { id: ID, revisione: 4 }],
  ["cerca_schede", { parole: "prova" }],
  ["esporta_stageplot", { id: ID }],
  ["link_vivo", { id: ID, azione: "crea" }],
  ["link_vivo", { id: ID, azione: "leggi" }],
  ["link_vivo", { id: ID, azione: "revoca" }],
  ["prossimi_eventi", { giorni: 7 }],
  ["controlla_evento", { id: ID }],
  ["cestina_progetto", { id: ID }],
];

Deno.test("Q1: initialize porta title, description, websiteUrl, icone PNG e versione stabile (senza «-pre»); nessun listChanged", async () => {
  const r = await gestisciMcp(post({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "prova", version: "1" } } }), deps);
  const j = await leggi(r);
  const si = j.result.serverInfo;
  assertEquals(si.name, "stageplot");
  assertEquals(si.title, "stageplot.it");
  assertEquals(si.version, VERSIONE_SERVER);
  assert(!/-pre|-rc|-beta|-alpha/.test(si.version), "versione stabile: " + si.version);
  assert(/^\d+\.\d+\.\d+$/.test(si.version));
  assert(typeof si.description === "string" && si.description.length > 20 && si.description.length < 200);
  assertEquals(si.websiteUrl, INFO_SERVER.websiteUrl);
  assertEquals(si.websiteUrl, "https://stageplot.it/guida/");   // provvisorio fino alla #410 (vedi il TODO in mcp-server.ts)
  assertEquals(si.icons.length, 3);
  for (const i of si.icons) {
    assert(i.src.startsWith("https://stageplot.it/") && i.src.endsWith(".png"), i.src);
    assertEquals(i.mimeType, "image/png");
    assert(/^\d+x\d+$/.test(i.sizes[0]));
  }
  assertEquals(j.result.capabilities.tools.listChanged, false);
});

Deno.test("Q1: tutti i 18 strumenti dichiarano un outputSchema di tipo object", async () => {
  const tools = await lista();
  assertEquals(tools.length, 18);
  for (const t of tools) assertEquals(t.outputSchema?.type, "object", t.name);
  assertEquals(Object.keys(SCHEMI_USCITA).sort(), tools.map((t) => t.name).sort());
});

Deno.test("Q1: annotazioni di ogni strumento (tabella intera): chi sostituisce testo è distruttivo, l'export non è idempotente, il link vivo è mondo aperto", async () => {
  const A = (readOnlyHint: boolean, destructiveHint: boolean, idempotentHint: boolean, openWorldHint: boolean) => ({ readOnlyHint, destructiveHint, idempotentHint, openWorldHint });
  const attese: Record<string, Record<string, boolean>> = {
    tipi_elemento: A(true, false, true, false), crea_progetto: A(false, false, false, false), controlla_disposizione: A(true, false, true, false), componi_formazione: A(true, false, true, false),
    elenco_progetti: A(true, false, true, false), leggi_progetto: A(true, false, true, false), leggi_scheda: A(true, false, true, false),
    aggiorna_sezione: A(false, true, false, false), aggiungi_nota: A(false, false, false, false), cronologia_scheda: A(true, false, true, false),
    ripristina_scheda: A(false, true, false, false), cerca_schede: A(true, false, true, false),
    esporta_stageplot: A(true, false, false, false), esporta_scheda: A(true, false, false, false), link_vivo: A(false, true, false, true), prossimi_eventi: A(true, false, true, false), controlla_evento: A(true, false, true, false),
    cestina_progetto: A(false, true, true, false),
  };
  for (const t of await lista()) {
    const { title: _t, ...resto } = t.annotations;
    assertEquals(resto, attese[t.name], t.name);
  }
});

Deno.test("Q1: ogni chiamata riuscita ha structuredContent (convalidato dall'SDK contro l'outputSchema) e il testo è IDENTICO al JSON serializzato", async () => {
  for (const [nome, args] of CASI) {
    const j = await leggi(await gestisciMcp(post(chiama(nome, args)), deps));
    const e = nome + " " + JSON.stringify(args);
    assert(!j.result.isError, e + ": " + JSON.stringify(j.result.content?.[0]?.text).slice(0, 200));
    const sc = j.result.structuredContent;
    assert(sc && typeof sc === "object" && !Array.isArray(sc), e + ": structuredContent");
    assertEquals(j.result.content[0].type, "text", e);
    assertEquals(j.result.content[0].text, JSON.stringify(sc), e + ": testo = JSON di structuredContent");
  }
});

Deno.test("Q1: esporta_stageplot e link_vivo tengono immagine e resource_link accanto al structuredContent", async () => {
  const ex = (await leggi(await gestisciMcp(post(chiama("esporta_stageplot", { id: ID })), deps))).result;
  assertEquals(ex.content.map((b: { type: string }) => b.type), ["text", "image", "resource_link"]);
  assertEquals(ex.structuredContent.link, "https://mcp.stageplot.it/f/abc");
  const lv = (await leggi(await gestisciMcp(post(chiama("link_vivo", { id: ID, azione: "crea" })), deps))).result;
  assertEquals(lv.content.map((b: { type: string }) => b.type), ["text", "resource_link"]);
  assertEquals(lv.structuredContent.link, "https://mcp.stageplot.it/s/" + COD);
  assertStringIncludes(lv.structuredContent.avviso, "Anyone with this link");
});

Deno.test("Q1: gli errori restano errori di strumento (isError) senza structuredContent, e non fanno fallire la convalida", async () => {
  for (const [nome, args] of [["leggi_progetto", { id: "non-un-uuid" }], ["aggiorna_sezione", { id: "x", sezione: "info", testo: "t", versione: 1 }], ["crea_progetto", { titolo: "" }]] as [string, Record<string, unknown>][]) {
    const j = await leggi(await gestisciMcp(post(chiama(nome, args)), deps));
    assertEquals(j.result.isError, true, nome);
    assertEquals(j.result.structuredContent, undefined, nome);
  }
});

Deno.test("Q1: lo schema respinge un'uscita sbagliata (manca un campo obbligatorio, tipo diverso)", () => {
  assertEquals(SCHEMI_USCITA.tipi_elemento.safeParse({ tipi: [] }).success, false);
  assertEquals(SCHEMI_USCITA.tipi_elemento.safeParse({ totale: "3", tipi: [] }).success, false);
  assertEquals(SCHEMI_USCITA.aggiorna_sezione.safeParse({ versione: 3 }).success, false);
  assertEquals(SCHEMI_USCITA.elenco_progetti.safeParse({ avviso: "a", totale: 1, mostrati: 1, progetti: [{ link: "x" }] }).success, false);
  assertEquals(SCHEMI_USCITA.tipi_elemento.safeParse({ totale: 1, tipi: [{ tipo: "cantante" }], campo_in_piu: 1 }).success, true, "i campi in più passano (schema largo)");
});

Deno.test("Q1: crea_progetto con un `titolo` della RPC che non è testo NON fa fallire la convalida dopo la creazione (niente doppioni al secondo tentativo)", async () => {
  let create = 0;
  const d: Deps = { ...deps, creaProgetto: () => { create++; return Promise.resolve({ ok: true, id: ID, titolo: 42 as unknown as string, aggiornato_il: "2026-12-24T10:00:00Z" }); } };
  const j = await leggi(await gestisciMcp(post(chiama("crea_progetto", { titolo: "Serata di prova", elementi: [{ tipo: "cantante", x: 500, y: 300 }] })), d));
  assert(!j.result.isError, JSON.stringify(j.result.content?.[0]?.text).slice(0, 200));
  assertEquals(j.result.structuredContent.titolo, "Serata di prova", "se la RPC non dà un testo vale il titolo chiesto");
  assertEquals(j.result.structuredContent.id, ID);
  assertEquals(create, 1);
});
