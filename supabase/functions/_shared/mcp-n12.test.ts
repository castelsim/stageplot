import { senzaAggiunti } from "./mcp-n12-compat.ts";
import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import PRE_SPENTI from "./fixtures/mcp-tools-list-pre-n12-spenti.json" with { type: "json" };
import PRE_ACCESI from "./fixtures/mcp-tools-list-pre-n12-accesi.json" with { type: "json" };
import { azzeraCacheSpazi, type Deps, type EsitoRender, type EsitoScheda, gestisciMcp, ISTRUZIONI, ISTRUZIONI_SPAZI, type OpzioniRender, strumentoRinominato } from "./mcp-server.ts";
import { ingressoSoloAggiunte, uscitaSoloAggiunte } from "./mcp-n12-compat.ts";

// N12_sem_3 (25/12/2026): meno strumenti. `esporta` (al posto di esporta_stageplot ed esporta_scheda), la cronologia della scheda dentro `leggi_scheda`,
// `link_vivo` senza `leggi` (l'elenco dei link sta in `leggi_progetto.link_vivi`). Database e Worker finti, dati inventati.
// Le fixture `mcp-tools-list-pre-n12-*.json` sono ciò che main pubblicava PRIMA (3a162ad3): gli strumenti che restano possono solo CRESCERE (outputSchema solo additivo).
const CHIAVE = "spk_" + "ab12".repeat(16);
const TOKEN = "aaaa.bbbb.cccc";
const ID = "5d0c0000-0000-4000-8000-000000000000";
const ID_NULLO = "00000000-0000-0000-0000-000000000000";
const URL_MCP = "https://funzioni.example.invalid/functions/v1/mcp";
const COD = "aB3dE5gH7jK9";
const PNG_1PX = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const OK_PNG: EsitoRender = { ok: true, link: "https://mcp.stageplot.it/f/chiave123?e=1&s=abc", scade_il: "2026-12-24T12:00:00Z", formato: "png", larghezza_px: 100, altezza_px: 80, anteprima_b64: PNG_1PX, anteprima_mime: "image/png", generato_il: "2026-12-24T10:00:00Z" };
const OK_PDF: EsitoRender = { ok: true, link: "https://mcp.stageplot.it/f/chiave123?e=1&s=abc", scade_il: "2026-12-24T12:00:00Z", formato: "pdf", larghezza_px: 210, altezza_px: 297, generato_il: "2026-12-24T10:00:00Z" };
const SEZIONI_FINTE = [{ sezione: "info", nome: "Info evento", versione: 2, testo: "Evento: prova" }, { sezione: "scaletta", nome: "Scaletta", versione: 1, testo: "| N° | Titolo |\n|---|---|\n| 1 | Brano \u0001finto |" }];
const CRONO = { ok: true, revisione_attuale: 6, revisioni: [{ revisione: 6, quando_roma: "24/12/2026 11:00", fonte: "mcp", client: "client-segreto", tipo: "nota", riassunto: "Nota: Note", sezioni: [{ sezione: "note", versione: 2, caratteri: 20, testo: "NON DEVE USCIRE" }] }] };

type VistaScheda = { fn: string; args: Record<string, unknown> };
type VistaLink = { id: string; azione: string; scena: string | null };
function ambiente(opz: { link?: unknown; linkErrore?: boolean; senzaLink?: boolean; spazi?: boolean } = {}) {
  azzeraCacheSpazi();
  const schede: VistaScheda[] = [], render: { cred: string; opz: OpzioniRender }[] = [], link: VistaLink[] = [];
  const dbScheda = (_c: string, fn: string, args: Record<string, unknown>): Promise<EsitoScheda> => {
    if (fn === "spazio_leggi" && args.p_id === ID_NULLO) return Promise.resolve(opz.spazi ? { ok: false, errore: "non_trovato" } : { ok: false, errore: "spazi_spenti" });
    schede.push({ fn, args });
    if (fn === "cronologia") return Promise.resolve(CRONO as EsitoScheda);
    return Promise.resolve({ ok: true, id: ID, revisione: 4, progetto: "Prova", telefoni_oscurati: true, sezioni: SEZIONI_FINTE } as EsitoScheda);
  };
  const dbRender = (cred: string, o: OpzioniRender) => { render.push({ cred, opz: o }); return Promise.resolve(o.formato === "pdf" ? OK_PDF : OK_PNG); };
  const dbLink = (_c: string, id: string, azione: string, scena: string | null) => {
    link.push({ id, azione, scena });
    if (opz.linkErrore) return Promise.reject(new Error("giù"));
    return Promise.resolve((opz.link ?? { ok: true, link: [{ codice: COD, scena: null, creato_il: "2026-12-24T10:00:00Z" }] }) as never);
  };
  const progetto = () => Promise.resolve({ ok: true, id: ID, titolo: "Prova", aggiornato_il: "2026-12-24T10:00:00Z", bloccato: false, attiva: "Vabc", scene: [{ id: "Vabc", nome: "Base", palco: { w: 1000, d: 800 }, elementi_totali: 0, elementi: [] }] });
  const deps = {
    adesso: () => new Date(1_800_000_000_000),
    creaProgetto: () => Promise.reject(new Error("non atteso")), elenco: () => Promise.reject(new Error("non atteso")), leggi: progetto,
    scheda: dbScheda, render: dbRender, ...(opz.senzaLink ? {} : { linkVivo: dbLink }),
    utente: {
      authServer: "https://x.example.invalid/auth/v1",
      verifica: () => Promise.resolve({ ok: true, sub: "u", clientId: "c" }), sessioneViva: () => Promise.resolve(true), abilitato: () => Promise.resolve(true),
      creaProgetto: () => Promise.reject(new Error("non atteso")), elenco: () => Promise.reject(new Error("non atteso")), leggi: progetto,
      scheda: dbScheda, ...(opz.senzaLink ? {} : { linkVivo: dbLink }),
    },
  } as unknown as Deps;
  return { deps, schede, render, link };
}
const post = (corpo: unknown, cred = CHIAVE) =>
  new Request(URL_MCP, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer " + cred }, body: JSON.stringify(corpo) });
// deno-lint-ignore no-explicit-any -- messaggio JSON-RPC letto a pezzi dal test
async function leggi(r: Response): Promise<any> {
  const t = await r.text();
  const riga = t.split("\n").find((l) => l.startsWith("data:"));
  return JSON.parse(riga ? riga.slice(5) : t);
}
const chiama = (nome: string, args: Record<string, unknown>) => ({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: nome, arguments: args } });
// deno-lint-ignore no-explicit-any
const usa = async (deps: Deps, nome: string, args: Record<string, unknown>, cred = CHIAVE): Promise<any> => (await leggi(await gestisciMcp(post(chiama(nome, args), cred), deps)));
const testoDi = (j: { result: { content: { text: string }[] } }) => j.result.content[0].text;
const errorePerSDK = (j: { error?: unknown; result?: { isError?: boolean } }) => !!(j.error || j.result?.isError);
// deno-lint-ignore no-explicit-any
const elencoTools = async (deps: Deps): Promise<any[]> => (await leggi(await gestisciMcp(post({ jsonrpc: "2.0", id: 2, method: "tools/list" }), deps))).result.tools;

// ── 1. `esporta` manda al Worker le STESSE opzioni di prima, per ogni vecchio caso d'uso
Deno.test("N12 esporta: il palco (png/pdf, scena, etichette) manda al Worker le STESSE opzioni di esporta_stageplot; nessuna RPC della scheda", async () => {
  const { deps, render, schede } = ambiente();
  await usa(deps, "esporta", { id: ID.toUpperCase() });
  await usa(deps, "esporta", { id: ID, documento: "stage_plot", scena: 2, formato: "pdf", etichette: "persona" });
  await usa(deps, "esporta", { id: ID, scena: "Vab12" });
  assertEquals(render.map((r) => r.opz), [
    { id: ID, formato: "png" },                                                           // ← era: esporta_stageplot({ id }) ; `documento` NON parte per il palco
    { id: ID, scena: 2, formato: "pdf", etichette: "persona" },
    { id: ID, scena: "Vab12", formato: "png" },
  ]);
  assertEquals(render.map((r) => r.cred), [CHIAVE, CHIAVE, CHIAVE], "la stessa credenziale del client va al Worker");
  assertEquals(schede.length, 0, "il palco non legge la scheda");
});

Deno.test("N12 esporta: ognuno dei 4 fogli legge la scheda e manda al Worker le STESSE opzioni di esporta_scheda (formato pdf, testo pulito, telefoni e scena come prima)", async () => {
  for (const documento of ["scaletta_fonico", "convocazioni_orari", "logistica", "cartellina_a3"] as const) {
    const { deps, render, schede } = ambiente();
    const j = await usa(deps, "esporta", { id: ID, documento });
    assert(!j.result.isError, documento);
    assertEquals(schede.map((s) => s.fn), ["leggi"]);
    assertEquals(schede[0].args, { p_id: ID, p_sezione: null, p_telefoni: false });
    assertEquals(render.length, 1);
    assertEquals(render[0].opz, { id: ID, documento, formato: "pdf", scheda: { info: "Evento: prova", scaletta: "| N° | Titolo |\n|---|---|\n| 1 | Brano finto |" } });   // il carattere di controllo è tolto
    assertEquals(JSON.parse(testoDi(j)).documento, documento);
    assertEquals(j.result.structuredContent.documento, documento);
  }
  // con telefoni e scena: la RPC chiede i numeri in chiaro (decide il database con il permesso), la scena parte solo per la cartellina
  const c = ambiente();
  await usa(c.deps, "esporta", { id: ID, documento: "cartellina_a3", con_telefoni: true, scena: 1 });
  assertEquals(c.schede[0].args.p_telefoni, true);
  assertEquals(c.render[0].opz.con_telefoni, true);
  assertEquals(c.render[0].opz.scena, 1);
  const l = ambiente();
  await usa(l.deps, "esporta", { id: ID, documento: "logistica", formato: "pdf" });
  assertEquals(l.render[0].opz.formato, "pdf");
  assertEquals(l.render[0].opz.con_telefoni, undefined);
  assertEquals(l.render[0].opz.scena, undefined);
});

Deno.test("N12 esporta: con il token OAuth la credenziale al Worker è il token, e il PNG porta anteprima + link come prima", async () => {
  const { deps, render } = ambiente();
  const j = await usa(deps, "esporta", { id: ID }, TOKEN);
  assertEquals(render[0].cred, TOKEN);
  assertEquals(j.result.content.map((b: { type: string }) => b.type), ["text", "image", "resource_link"]);
  assertEquals(j.result.structuredContent.documento, "stage_plot");
  assertEquals(j.result.structuredContent.larghezza_px, 100);
});

// ── 2. combinazioni non valide: errore chiaro e azionabile, nulla parte
Deno.test("N12 esporta: combinazioni non valide = errore che dice cosa usare, e né il database né il Worker vengono disturbati", async () => {
  const { deps, render, schede } = ambiente();
  const casi: [Record<string, unknown>, string][] = [
    [{ id: ID, documento: "logistica", formato: "png" }, "PDF only"],
    [{ id: ID, documento: "scaletta_fonico", etichette: "persona" }, "`etichette` is only for documento stage_plot"],
    [{ id: ID, documento: "logistica", scena: 1 }, "`scena` is only for documento stage_plot and cartellina_a3"],
    [{ id: ID, con_telefoni: true }, "`con_telefoni` is only for the sheets"],
    [{ id: ID, documento: "stage_plot", con_telefoni: true }, "`con_telefoni` is only for the sheets"],
    [{ id: "../x" }, "Invalid id"],
  ];
  for (const [args, frase] of casi) {
    const j = await usa(deps, "esporta", args);
    assertEquals(j.result?.isError, true, JSON.stringify(args));
    assertStringIncludes(testoDi(j), frase);
  }
  // documento sconosciuto, formato sconosciuto, etichette sconosciute: lo schema li rifiuta prima di ogni codice nostro
  for (const args of [{ id: ID, documento: "organico" }, { id: ID, documento: "cartellina" }, { id: ID, formato: "svg" }, { id: ID, etichette: "tutte" }, { id: ID, documento: "STAGE_PLOT" }, {}]) {
    assert(errorePerSDK(await usa(deps, "esporta", args)), "rifiutata: " + JSON.stringify(args));
  }
  assertEquals(schede.length, 0);
  assertEquals(render.length, 0);
  // `con_telefoni: false` e `etichette` con il palco restano valide (nessun errore inutile)
  assert(!(await usa(deps, "esporta", { id: ID, con_telefoni: false, etichette: "entrambi" })).result.isError);
  assertEquals(render.length, 1);
});

Deno.test("N12 esporta: annotazioni oneste e descrizione nella forma «Use this when… / Do not use…» con tutti e cinque i documenti, sotto i 1.300 caratteri", async () => {
  const t = (await elencoTools(ambiente().deps)).find((x) => x.name === "esporta");
  assertEquals(t.annotations, { title: "Export a stage plot or a sheet", readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: false });
  assertEquals(t.inputSchema.required, ["id"]);
  assertEquals(t.inputSchema.properties.documento.enum, ["stage_plot", "scaletta_fonico", "convocazioni_orari", "logistica", "cartellina_a3"]);
  assertEquals(t.inputSchema.properties.formato.enum, ["png", "pdf"]);
  assertStringIncludes(t.description, "Use this when");
  assertStringIncludes(t.description, "Do not use it");
  for (const d of ["stage_plot", "scaletta_fonico", "convocazioni_orari", "logistica", "cartellina_a3", "60 minutes", "20 exports an hour", "100 a day", "Sharing permission"]) assertStringIncludes(t.description, d);
  assert(t.description.length <= 1300, "descrizione di " + t.description.length);
  assertEquals(t.outputSchema.type, "object");
});

// ── 3. i nomi vecchi
Deno.test("N12 nomi vecchi: esporta_stageplot, esporta_scheda, cronologia_scheda e link_vivo con `leggi` ricevono un errore chiaro con il nome nuovo, senza toccare nulla", async () => {
  for (const cred of [CHIAVE, TOKEN]) {
    const { deps, schede, render, link } = ambiente();
    const casi: [string, Record<string, unknown>, string, string][] = [
      ["esporta_stageplot", { id: ID, formato: "pdf" }, "esporta", "call `esporta`"],
      ["esporta_scheda", { id: ID, documento: "logistica" }, "esporta", "`documento` = scaletta_fonico"],
      ["cronologia_scheda", { id: ID }, "leggi_scheda", "`cronologia: true`"],
      ["link_vivo", { id: ID, azione: "leggi" }, "leggi_progetto", "`link_vivi` of `leggi_progetto`"],
    ];
    for (const [nome, args, usare, frase] of casi) {
      const j = await usa(deps, nome, args, cred);
      assertEquals(j.id, 7, nome);
      assertEquals(j.result.isError, true, nome);
      const d = JSON.parse(testoDi(j));
      assertEquals(d.codice, "strumento_rinominato", nome);
      assertEquals(d.usa, usare, nome);
      assertStringIncludes(d.errore, frase);
    }
    assertEquals([schede.length, render.length, link.length], [0, 0, 0], "nessuna chiamata a database, Worker o link");
  }
  // le azioni che restano non sono toccate dall'avviso
  assertEquals(strumentoRinominato(JSON.stringify(chiama("link_vivo", { id: ID, azione: "crea" }))), null);
  assertEquals(strumentoRinominato(JSON.stringify(chiama("esporta", { id: ID }))), null);
  assertEquals(strumentoRinominato(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" })), null);
  assertEquals(strumentoRinominato("{non json"), null);
  assertEquals(strumentoRinominato(JSON.stringify({ method: "tools/call", params: { name: "constructor" } })), null, "nome di prototipo, non uno strumento rinominato");
});

Deno.test("N12 nomi vecchi: senza credenziale valida si risponde 401 come sempre (l'avviso non apre una porta)", async () => {
  const { deps } = ambiente();
  const r = await gestisciMcp(new Request(URL_MCP, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: JSON.stringify(chiama("esporta_stageplot", { id: ID })) }), deps);
  assertEquals(r.status, 401);
});

// ── 4. cronologia dentro leggi_scheda
Deno.test("N12 leggi_scheda `cronologia`: stessa porta e stessa forma di prima sotto `revisioni`, senza testi della scheda e senza client", async () => {
  const { deps, schede } = ambiente();
  const j = await usa(deps, "leggi_scheda", { id: ID, cronologia: true, quante: 5, sezione: "Cibo" });
  assert(!j.result.isError, testoDi(j));
  assertEquals(schede.map((s) => s.fn), ["cronologia"]);
  assertEquals(schede[0].args, { p_id: ID, p_sezione: "pasti", p_quante: 5 });
  const d = JSON.parse(testoDi(j));
  assertEquals(d.revisione_attuale, 6);
  assertEquals(d.revisioni, [{ revisione: 6, quando_roma: "24/12/2026 11:00", fonte: "mcp", tipo: "nota", riassunto: "Nota: Note", sezioni: [{ sezione: "note", versione: 2, caratteri: 20 }] }]);
  assert(!testoDi(j).includes("NON DEVE USCIRE") && !testoDi(j).includes("client-segreto"), "mai testi della scheda né nomi di client");
  assertEquals(d.sezioni, [], "i campi obbligatori dello schema di leggi_scheda restano (client con lo schema in memoria)");
  assertEquals(typeof d.avviso, "string");
  assertEquals(j.result.structuredContent, d);
  // default 20; `quante` fuori misura rifiutata dallo schema
  await usa(deps, "leggi_scheda", { id: ID, cronologia: true });
  assertEquals(schede[1].args.p_quante, 20);
  assert(errorePerSDK(await usa(deps, "leggi_scheda", { id: ID, cronologia: true, quante: 101 })));
  assert(errorePerSDK(await usa(deps, "leggi_scheda", { id: ID, cronologia: true, quante: 0 })));
  // sezione sconosciuta: errore proprio, la RPC non parte
  const n = schede.length;
  assertEquals((await usa(deps, "leggi_scheda", { id: ID, cronologia: true, sezione: "boh" })).result.isError, true);
  assertEquals(schede.length, n);
});

Deno.test("N12 leggi_scheda: senza `cronologia` (o con `cronologia: false`) legge il testo come prima; `cronologia` + `spazio` = errore chiaro", async () => {
  const { deps, schede } = ambiente({ spazi: true });
  for (const args of [{ id: ID }, { id: ID, cronologia: false, quante: 3 }]) {
    const d = JSON.parse(testoDi(await usa(deps, "leggi_scheda", args)));
    assertEquals(d.sezioni.map((s: { sezione: string }) => s.sezione), ["info", "scaletta"]);
    assertEquals(d.revisioni, undefined);
  }
  assertEquals(schede.map((s) => s.fn), ["leggi", "leggi"]);
  const j = await usa(deps, "leggi_scheda", { id: ID, cronologia: true, spazio: "scaletta" });
  assertEquals(j.result.isError, true);
  assertStringIncludes(testoDi(j), "cannot be used together");
  assertEquals(schede.length, 2);
});

Deno.test("N12 ripristina_scheda e gli errori rimandano a leggi_scheda (nessun riferimento a cronologia_scheda nei testi verso il modello)", async () => {
  const { deps } = ambiente();
  for (const spazi of [false, true]) {
    const tools = await elencoTools(ambiente({ spazi }).deps);
    for (const t of tools) assert(!/esporta_stageplot|esporta_scheda|cronologia_scheda/.test(t.description + JSON.stringify(t.inputSchema)), t.name + ": nome vecchio nei testi");
  }
  for (const i of [ISTRUZIONI, ISTRUZIONI_SPAZI]) {
    assert(!/esporta_stageplot|esporta_scheda|cronologia_scheda/.test(i));
    assertStringIncludes(i, "esporta");
  }
  const ri = (await elencoTools(deps)).find((t) => t.name === "ripristina_scheda");
  assertStringIncludes(ri.description, "cronologia: true");
  // prompt e risorse
  const prompts = await leggi(await gestisciMcp(post({ jsonrpc: "2.0", id: 1, method: "prompts/get", params: { name: "prepare_concert_folder", arguments: { event: "SERATA" } } }), deps));
  const p = prompts.result.messages[0].content.text as string;
  assert(!/esporta_scheda|esporta_stageplot/.test(p));
  assertStringIncludes(p, "esporta");
});

// ── 5. link_vivo senza `leggi`; link_vivi in leggi_progetto
Deno.test("N12 link_vivo: `azione` è solo crea | revoca | rigenera (tutte scritture); `leggi` è rifiutata", async () => {
  const t = (await elencoTools(ambiente().deps)).find((x) => x.name === "link_vivo");
  assertEquals(t.inputSchema.properties.azione.enum, ["crea", "revoca", "rigenera"]);
  assertEquals(t.annotations.readOnlyHint, false);
  assert(!/`leggi`/.test(t.description), "la descrizione non offre più la lettura");
  assertStringIncludes(t.description, "link_vivi");
  assertStringIncludes(t.description, "Sharing permission");
  const { deps, link } = ambiente({ link: { ok: true, codice: COD, scena: null, creato_il: "2026-12-24T10:00:00Z", nuovo: true } });
  assert(errorePerSDK(await usa(deps, "link_vivo", { id: ID, azione: "leggi" })));
  assertEquals(link.length, 0);
  for (const azione of ["crea", "rigenera", "revoca"]) assert(!(await usa(deps, "link_vivo", { id: ID, azione })).result.isError, azione);
  assertEquals(link.map((l) => l.azione), ["crea", "rigenera", "revoca"]);
});

Deno.test("N12 leggi_progetto: `link_vivi` elenca i link già creati (solo codici validi, al massimo 5), stessa porta di prima, nessun permesso", async () => {
  const lista = [
    { codice: COD, scena: null, creato_il: "2026-12-24T10:00:00Z" }, { codice: "corto", scena: "V1" }, { codice: "../../etc/passwd" },
    { codice: "bBBBBBBBBBB1", scena: "V2", creato_il: "2026-12-24T10:00:00Z" }, ...[2, 3, 4, 5, 6].map((n) => ({ codice: "cCCCCCCCCC" + n + "0", scena: null })),
  ];
  for (const cred of [CHIAVE, TOKEN]) {
    const { deps, link } = ambiente({ link: { ok: true, link: lista } });
    const j = await usa(deps, "leggi_progetto", { id: ID.toUpperCase() }, cred);
    assert(!j.result.isError, testoDi(j));
    const d = JSON.parse(testoDi(j));
    assertEquals(d.link_vivi.length, 5);
    assertEquals(d.link_vivi[0], { link: "https://mcp.stageplot.it/s/" + COD, scena: null, creato_il_roma: "24/12/2026 11:00" });
    assertEquals(d.link_vivi[1], { link: "https://mcp.stageplot.it/s/bBBBBBBBBBB1", scena: "V2", creato_il_roma: "24/12/2026 11:00" });
    assert(d.link_vivi.every((x: { link: string }) => /^https:\/\/mcp\.stageplot\.it\/s\/[0-9A-Za-z]{12}$/.test(x.link)), "mai un link inventato");
    assertEquals(j.result.structuredContent, d);
    assertEquals(link, [{ id: ID, azione: "leggi", scena: null }]);
  }
});

Deno.test("N12 leggi_progetto: nessun link, servizio dei link giù o assente = il campo manca, il progetto si legge lo stesso", async () => {
  for (const opz of [{ link: { ok: true, link: [] } }, { link: { ok: false, errore: "troppe_richieste" } }, { link: { ok: false, errore: "condivisione_non_permessa" } }, { linkErrore: true }, { senzaLink: true }, { link: { ok: true, link: [{ codice: "../x" }] } }]) {
    const { deps } = ambiente(opz as Parameters<typeof ambiente>[0]);
    const j = await usa(deps, "leggi_progetto", { id: ID });
    assert(!j.result.isError, JSON.stringify(opz));
    const d = JSON.parse(testoDi(j));
    assertEquals(d.id, ID);
    assertEquals("link_vivi" in d, false, JSON.stringify(opz));
  }
});

// ── 6. outputSchema solo additivo contro le fixture di main
for (const [etichetta, fixture, spazi] of [["spazi spenti", PRE_SPENTI, false], ["spazi ACCESI (come online)", PRE_ACCESI, true]] as const) {
  Deno.test(`N12 additività (${etichetta}): ogni strumento che resta può solo crescere (ingresso e outputSchema), i tre tolti stanno in esporta / leggi_scheda`, async () => {
    const dopo = await elencoTools(ambiente({ spazi }).deps);
    // deno-lint-ignore no-explicit-any
    const prima = (fixture as any).tools as any[];
    const tolti = ["esporta_stageplot", "esporta_scheda", "cronologia_scheda"];
    assertEquals(senzaAggiunti(dopo).map((t) => t.name).sort(), [...prima.map((t) => t.name).filter((n: string) => !tolti.includes(n)), "esporta"].sort());
    for (const v of prima) {
      if (tolti.includes(v.name)) continue;
      const n = dopo.find((t) => t.name === v.name)!;
      assertEquals(n.title, v.title, v.name);
      assertEquals(ingressoSoloAggiunte(v.inputSchema, n.inputSchema, v.name + ":ingresso"), [], v.name);
      assertEquals(uscitaSoloAggiunte(v.outputSchema, n.outputSchema, v.name + ":uscita"), [], `${v.name}: outputSchema non additivo (i client lo tengono in memoria)`);
    }
    // gli schemi dei due strumenti di esportazione di prima stanno dentro quello di `esporta`
    const esporta = dopo.find((t) => t.name === "esporta")!;
    for (const v of prima.filter((t: { name: string }) => t.name.startsWith("esporta_"))) {
      assertEquals(uscitaSoloAggiunte(v.outputSchema, esporta.outputSchema, v.name + ":uscita"), [], v.name);
      assertEquals(ingressoSoloAggiunte(v.inputSchema, esporta.inputSchema, v.name + ":ingresso"), [], v.name);
    }
  });
}

Deno.test("N12 le risposte nuove convalidano contro lo schema di main (client che lo tengono in memoria)", async () => {
  const { z } = await import("npm:zod@4.6.7");
  // deno-lint-ignore no-explicit-any
  const vecchio = (n: string) => z.fromJSONSchema((PRE_SPENTI.tools as any[]).find((t) => t.name === n).outputSchema);
  const { deps } = ambiente({ link: { ok: true, codice: COD, scena: null, creato_il: "2026-12-24T10:00:00Z", nuovo: true, revocati: 1 } });
  for (const [nome, args, schema] of [
    ["leggi_progetto", { id: ID }, "leggi_progetto"], ["leggi_scheda", { id: ID }, "leggi_scheda"], ["leggi_scheda", { id: ID, cronologia: true }, "leggi_scheda"],
    ["link_vivo", { id: ID, azione: "crea" }, "link_vivo"], ["link_vivo", { id: ID, azione: "revoca" }, "link_vivo"],
    ["esporta", { id: ID }, "esporta_stageplot"], ["esporta", { id: ID, documento: "logistica" }, "esporta_scheda"], ["esporta", { id: ID, formato: "pdf" }, "esporta_stageplot"],
  ] as [string, Record<string, unknown>, string][]) {
    const j = await usa(deps, nome, args);
    assert(!j.result.isError, nome + " " + testoDi(j));
    const e = vecchio(schema).safeParse(j.result.structuredContent);
    assert(e.success, `${nome} ${JSON.stringify(args)} contro lo schema di main di ${schema}: ${e.success ? "" : JSON.stringify(e.error.issues).slice(0, 300)}`);
  }
});

Deno.test("N12 elenco: 17 strumenti a spazi spenti, 18 a spazi accesi; nessun nome vecchio, `esporta` c'è", async () => {
  const off = await elencoTools(ambiente({ spazi: false }).deps), on = await elencoTools(ambiente({ spazi: true }).deps);
  assertEquals([off.length, on.length], [17, 18]);
  for (const t of [...off, ...on]) assert(!["esporta_stageplot", "esporta_scheda", "cronologia_scheda"].includes(t.name), t.name);
  assert(off.some((t) => t.name === "esporta") && on.some((t) => t.name === "esporta"));
  // regola «lettura e scrittura in strumenti separati» (review-criteria): uno strumento di scrittura non ha un'azione di lettura
  for (const t of on) {
    const azioni = t.inputSchema?.properties?.azione?.enum as string[] | undefined;
    if (azioni) assert(!azioni.includes("leggi"), t.name + ": mescola lettura e scrittura");
  }
});
