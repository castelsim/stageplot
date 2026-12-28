import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { z } from "npm:zod@4.6.7";
import { campiIgnoti } from "./mcp-campi.ts";
import { codiceMisura } from "./mcp-misura.ts";
import { type Deps, type EsitoEventi, gestisciMcp } from "./mcp-server.ts";
import { SCHEMI_USCITA } from "./mcp-schemi.ts";
import SCHEMA_PRECEDENTE from "./fixtures/mcp-output-schema-precedente.json" with { type: "json" };

// 28/12/2026: i campi che uno strumento non conosce si scartavano in silenzio. Dati inventati (repo pubblico).
const CHIAVE = "spk_" + "ab12".repeat(16);
const ID = "5d0c0000-0000-4000-8000-000000000000";
function ambiente() {
  const scritte: unknown[] = [];
  const no = () => Promise.reject(new Error("x"));
  const deps = {
    creaProgetto: (...a: unknown[]) => { scritte.push(a); return Promise.resolve({ ok: true, id: ID, titolo: "x" }); },
    elenco: () => Promise.resolve({ ok: true, progetti: [], altri: false }), leggi: no,
    eventi: () => Promise.resolve({ ok: true, altri: 0, eventi: [] } as EsitoEventi),
    scheda: (_c: string, fn: string, args: unknown) => { scritte.push([fn, args]); return Promise.resolve({ ok: true, sezione: "note", versione: 2, revisione: 2, aggiunta_il: "24/12/2026 15:40" }); },
    adesso: () => new Date("2026-12-24T15:40:00+01:00"),
  } as unknown as Deps;
  return { deps, scritte };
}
async function usa(deps: Deps, name: string, args: unknown) {
  const r = await gestisciMcp(new Request("https://funzioni.example.invalid/functions/v1/mcp", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer " + CHIAVE }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), deps);
  const t = await r.text(), riga = t.split("\n").find((l) => l.startsWith("data:"));
  const j = JSON.parse(riga ? riga.slice(5) : t).result;
  return { errore: j.isError === true, d: JSON.parse(j.content[0].text), sc: j.structuredContent };
}
const ELEMENTO = { tipo: "vlnpost", x: 300, y: 300 };

Deno.test("campi: chi scrive si ferma PRIMA di scrivere e dice quali campi non conosce e quali accetta", async () => {
  const { deps, scritte } = ambiente();
  const a = await usa(deps, "crea_progetto", { titolo: "Prova", palco: { w: 800, d: 600 }, elements: [ELEMENTO] });
  assertEquals([a.errore, a.d.codice, a.d.campi], [true, "campo_sconosciuto", ["elements"]]);
  assert(a.d.ammessi.includes("elementi"), "l'elenco dei campi giusti");
  const b = await usa(deps, "crea_progetto", { titolo: "Prova", elementi: [{ ...ELEMENTO, label: "Anna" }, { ...ELEMENTO, x: 500, label: "Bea" }] });
  assertEquals([b.errore, b.d.campi], [true, ["elementi.label"]], "anche dentro gli elementi, una volta sola");
  assert(b.d.ammessi.includes("etichetta"));
  const c = await usa(deps, "aggiungi_nota", { id: ID, testo: "ciao", section: "pasti" });
  assertEquals([c.errore, c.d.campi], [true, ["section"]]);
  assertEquals(scritte, [], "niente è arrivato al database");
  assertEquals(codiceMisura(a.d.errore), "ingresso", "nella misura è un errore di ingresso, non «altro»");
});
Deno.test("campi: senza campi in più tutto resta com'era; null, `_…` e i campi ricopiati da leggi_progetto non fermano la scrittura", async () => {
  const { deps, scritte } = ambiente();
  const a = await usa(deps, "crea_progetto", { titolo: "Prova", palco: { w: 800, d: 600 }, elementi: [{ ...ELEMENTO, id: "i1", persone: 2, indice: 0, nota: null }], _meta: {}, note: null });
  assertEquals([a.errore, a.d.elementi_creati, "campi_ignorati" in a.d], [false, 1, false]);
  const b = await usa(deps, "aggiungi_nota", { id: ID, testo: "ciao" });
  assertEquals([b.errore, scritte.length], [false, 2]);
  const c = await usa(deps, "tipi_elemento", {});
  assertEquals("campi_ignorati" in c.d, false);
});
Deno.test("campi: chi legge risponde e dice quali campi ha ignorato, nel testo e in structuredContent; valido anche con lo schema precedente", async () => {
  const { deps } = ambiente();
  for (const [nome, args, campo, giusto] of [["prossimi_eventi", { days: 60 }, "days", "giorni"], ["elenco_progetti", { search: "natale" }, "search", "cerca"], ["controlla_disposizione", { elementi: [{ ...ELEMENTO, label: "Anna" }] }, "elementi.label", "etichetta"]] as const) {
    const r = await usa(deps, nome, args);
    assertEquals([r.errore, r.d.campi_ignorati, r.sc.campi_ignorati], [false, [campo], [campo]], nome);
    assert(r.d.campi_ammessi.includes(giusto), nome);
    assertEquals(r.sc, r.d, nome + ": testo e structuredContent uguali");
    assert(SCHEMI_USCITA[nome].safeParse(r.sc).success, nome + ": schema di oggi");
    const prec = (SCHEMA_PRECEDENTE as Record<string, unknown>)[nome];
    if (prec) assert(z.fromJSONSchema(prec as never).safeParse(r.sc).success, nome + ": schema precedente");
  }
});
Deno.test("campi: un errore di chi legge porta anche i campi ignorati (l'id sotto un altro nome)", async () => {
  const r = await usa(ambiente().deps, "leggi_progetto", { id: "non-un-id", scene: 1 });
  assertEquals([r.errore, r.d.campi_ignorati], [true, ["scene"]]);
  assertStringIncludes(r.d.errore, "Invalid id");
});
Deno.test("campi: i nomi arrivano da fuori: si puliscono, si tagliano e non sono mai più di 10; oggetti larghi e mappe non si guardano", () => {
  const s = z.object({ a: z.number().optional(), largo: z.looseObject({}).optional(), mappa: z.record(z.string(), z.number()).optional(), lista: z.array(z.object({ b: z.number() })).max(3).optional() });
  assertEquals(campiIgnoti(s, { a: 1, largo: { x: 1 }, mappa: { y: 2 }, lista: [{ b: 1 }] }), null);
  assertEquals(campiIgnoti(s, { "`\n<b>x": 1 })!.campi, ["bx"]);
  assertEquals(campiIgnoti(s, { ["k".repeat(500)]: 1 })!.campi[0].length, 40);
  assertEquals(campiIgnoti(s, Object.fromEntries(Array.from({ length: 50 }, (_, i) => ["z" + i, 1])))!.campi.length, 10);
  assertEquals(campiIgnoti(s, { id: 1, lista: [{ b: 1, c: 2 }] }), { campi: ["id", "lista.c"], ammessi: ["a", "largo", "mappa", "lista"] }, "`ammessi` = i campi del posto del PRIMO; `id` si perdona solo dentro `elementi`");
  assertEquals(campiIgnoti(s, { lista: [{ b: 1, c: 2 }, { b: 1, c: 3 }], toString: 1 })!.campi, ["lista.c", "toString"]);
  for (const v of [undefined, null, 5, "x", []]) assertEquals(campiIgnoti(s, v), null);
});

// rilettura indipendente (28/12/2026): ciò che NON deve fermare chi scrive
Deno.test("campi: i `conti` ricevuti e rimandati in `atteso` non fermano crea_progetto; si dice quali non sono stati controllati", async () => {
  const { deps, scritte } = ambiente();
  const conti = (await usa(deps, "controlla_disposizione", { palco: { w: 800, d: 600 }, elementi: [ELEMENTO] })).d.conti;
  const r = await usa(deps, "crea_progetto", { titolo: "Prova", palco: { w: 800, d: 600 }, elementi: [ELEMENTO], atteso: conti });
  assertEquals([r.errore, scritte.length, r.d.stato], [false, 1, "ok"]);
  assert(r.d.campi_ignorati.includes("atteso.direttore"), JSON.stringify(r.d.campi_ignorati));
  assert(r.d.campi_ammessi.includes("musicisti"), "i nomi giusti, per chi ha scritto «musicians»");
  assert(SCHEMI_USCITA.crea_progetto.safeParse(r.sc).success);
});
Deno.test("campi: quelli che il programma aggiunge da solo (n8n) non fermano e non si dicono; dentro gli elementi sì", async () => {
  const { deps, scritte } = ambiente();
  const suoi = { toolCallId: "c1", sessionId: "s1", chatInput: "ciao" };
  const r = await usa(deps, "aggiungi_nota", { id: ID, testo: "ciao", ...suoi });
  assertEquals([r.errore, scritte.length, "campi_ignorati" in r.d], [false, 1, false]);
  const az = await usa(deps, "aggiungi_nota", { id: ID, testo: "ciao", ...suoi, action: "check_only" });
  assertEquals([az.errore, scritte.length, az.d.campi_ignorati, "campi_ammessi" in az.d], [false, 2, ["action"], false], "non ferma, ma si dice");
  assertEquals((await usa(deps, "crea_progetto", { titolo: "Prova", elementi: [{ ...ELEMENTO, action: "x" }] })).d.campi, ["elementi.action"]);
});
Deno.test("campi: sgabello, secondo leggio e poltrona ricopiati da un progetto letto: si crea, ma si dice che si sono persi", async () => {
  const { deps, scritte } = ambiente();
  const r = await usa(deps, "crea_progetto", { titolo: "Prova", palco: { w: 800, d: 600 }, elementi: [{ ...ELEMENTO, sgab: true, leggio2: true, poltrona: false }] });
  assertEquals([r.errore, scritte.length, r.d.campi_ignorati], [false, 1, ["elementi.sgab", "elementi.leggio2"]]);
  const n = await usa(deps, "crea_progetto", { titolo: "Prova", elementi: [{ ...ELEMENTO, dati_utente: { etichetta: "Anna" } }] });
  assertEquals(n.errore, true); assertStringIncludes(n.d.errore, "goes in `etichetta`");
});
