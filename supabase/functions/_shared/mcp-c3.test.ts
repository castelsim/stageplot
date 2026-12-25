import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { type Deps, type EsitoEventi, type EsitoLeggi, type EsitoRender, type EsitoScheda, gestisciMcp, sezioneCanonica } from "./mcp-server.ts";
import { cercaTipi } from "./mcp-documento.ts";
import PRE from "./fixtures/mcp-tools-list-pre-c3.json" with { type: "json" };

// C3 (25/12/2026): «risposte che non ingannano» — difetti 10, 15, 16, 17, 18, 19, 20, 21, 26 del rapporto MCP. Database finto, dati inventati.
const CHIAVE = "spk_" + "ab12".repeat(16);
const ID = "5d0c0000-0000-4000-8000-000000000000";
const URL_MCP = "https://funzioni.example.invalid/functions/v1/mcp";
const post = (corpo: unknown) => new Request(URL_MCP, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer " + CHIAVE }, body: JSON.stringify(corpo) });
// deno-lint-ignore no-explicit-any
async function leggi(r: Response): Promise<any> {
  const t = await r.text();
  const riga = t.split("\n").find((l) => l.startsWith("data:"));
  return JSON.parse(riga ? riga.slice(5) : t);
}
const chiama = async (deps: Deps, nome: string, args: Record<string, unknown>) => {
  const j = await leggi(await gestisciMcp(post({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: nome, arguments: args } }), deps));
  const testo = j.result?.content?.[0]?.text as string ?? "";
  let d; try { d = JSON.parse(testo); } catch { d = { errore: testo }; }
  return { errore: !!j.result?.isError, d, testo, sc: j.result?.structuredContent };
};
const base = (extra: Partial<Deps> = {}): Deps => ({
  creaProgetto: () => Promise.reject(new Error("non atteso")), elenco: () => Promise.reject(new Error("non atteso")), leggi: () => Promise.reject(new Error("non atteso")), ...extra,
} as Deps);

// ── 10: PDF senza i «pixel» (erano millimetri)
Deno.test("C3-10: un PDF non porta larghezza_px/altezza_px (erano mm): porta pagina_mm; il PNG resta com'era", async () => {
  const pdf: EsitoRender = { ok: true, link: "https://mcp.stageplot.it/f/chiave123?e=1&s=abc", scade_il: "2026-12-24T12:00:00Z", formato: "pdf", larghezza_px: 210, altezza_px: 297, avvisi: [] };
  const a = await chiama(base({ render: () => Promise.resolve(pdf) }), "esporta_stageplot", { id: ID, formato: "pdf" });
  assertEquals(a.errore, false);
  assertEquals([a.d.larghezza_px, a.d.altezza_px], [undefined, undefined]);
  assertEquals(a.d.pagina_mm, { larghezza: 210, altezza: 297 });
  const png = await chiama(base({ render: () => Promise.resolve({ ...pdf, formato: "png", larghezza_px: 2176, altezza_px: 4000 }) }), "esporta_stageplot", { id: ID });
  assertEquals([png.d.larghezza_px, png.d.altezza_px, png.d.pagina_mm], [2176, 4000, undefined]);
});

// ── 15 e 16: prossimi_eventi di notte e senza eventi
const roma = (iso: string) => new Date(iso + "+01:00");
const eventiDeps = (eventi: EsitoEventi["eventi"], adesso: Date) => base({ eventi: () => Promise.resolve({ ok: true, eventi, altri: 0, senza_data: { totale: 0, recenti: [] } }), adesso: () => adesso });
const EV = [{ id: ID, titolo: "Prova", data: "2026-12-27", ora: "18:00" }];
Deno.test("C3-15: tra mezzanotte e le 06:00 `oggi` è il giorno prima: la risposta lo dice (giorno_operativo) e dà anche il conto da calendario", async () => {
  const n = await chiama(eventiDeps(EV, roma("2026-12-25T04:43:00")), "prossimi_eventi", {});
  assertEquals(n.d.oggi, "24/12/2026");
  assertEquals(n.d.giorno_operativo, true);
  assertEquals([n.d.eventi[0].tra_giorni, n.d.eventi[0].tra_giorni_calendario], [3, 2]);
  assert(n.sc && n.testo === JSON.stringify(n.sc));
  const g = await chiama(eventiDeps(EV, roma("2026-12-25T10:00:00")), "prossimi_eventi", {});
  assertEquals([g.d.giorno_operativo, g.d.eventi[0].tra_giorni, g.d.eventi[0].tra_giorni_calendario], [undefined, 2, undefined], "di giorno i campi nuovi non ci sono");
});
Deno.test("C3-16: `sezione` della risposta viene dalla richiesta anche con zero eventi", async () => {
  const r = await chiama(eventiDeps([], roma("2026-12-25T10:00:00")), "prossimi_eventi", { sezione: "cibo" });
  assertEquals(r.errore, false);
  assert(sezioneCanonica("cibo"));
  assertEquals(r.d.sezione, sezioneCanonica("cibo"));
});

// ── 17: tipi_elemento
Deno.test("C3-17: tipi_elemento con più termini dice quali non hanno esito e se un termine è stato tagliato", async () => {
  const r = await chiama(base(), "tipi_elemento", { cerca: "zzzfoo, drums, mic" });
  assertEquals(r.d.senza_esito, ["zzzfoo"]);
  assertEquals(r.d.troncato, true, "«mic» ha 13 risultati: ne escono 12");
  const ok = await chiama(base(), "tipi_elemento", { cerca: "drums, grand piano" });
  assertEquals([ok.d.senza_esito, ok.d.troncato], [undefined, undefined]);
  const uno = await chiama(base(), "tipi_elemento", { cerca: "zzzfoo" });
  assertEquals([uno.d.totale, uno.d.senza_esito], [0, ["zzzfoo"]]);
});
Deno.test("C3-17: parole intere prima delle sottostringhe; sotto le 3 lettere solo parole intere", () => {
  assert(cercaTipi("pa").length < 43, "«pa» non è più una sottostringa di tutto");
  assertEquals(cercaTipi("dj").length, 0, "«dj» non trova «djembe»");
  assertEquals(cercaTipi("djembe")[0]?.tipo, "djembe");
  assert(cercaTipi("bass")[0].tipo !== "fagotto", "con «bass» non apre il fagotto (bassoon)");
});

// ── 18: annotazioni
Deno.test("C3-18: esporta_scheda non è idempotente (come esporta_stageplot: ogni chiamata fa un link nuovo e consuma quota)", async () => {
  const j = await leggi(await gestisciMcp(post({ jsonrpc: "2.0", id: 2, method: "tools/list" }), base()));
  // deno-lint-ignore no-explicit-any
  for (const n of ["esporta_scheda", "esporta_stageplot"]) assertEquals(j.result.tools.find((t: any) => t.name === n).annotations.idempotentHint, false, n);
});

// ── 19, 21, 26: scene
const scena = (i: number) => ({ id: "V" + i, nome: "S" + i, palco: { w: 1200, d: 800 }, elementi_totali: 1, elementi: [{ id: "i1", tipo: "vlnpost", x: 600, y: 400, rot: 0 }] });
const progetto = (n: number, attiva?: string): EsitoLeggi => ({ ok: true, id: ID, titolo: "T", aggiornato_il: "2026-12-24T10:00:00Z", bloccato: false, attiva, scene: Array.from({ length: n }, (_, i) => scena(i)) });
const conScene = (r: EsitoLeggi) => base({ leggi: () => Promise.resolve(r) });
Deno.test("C3-19: «the project has 1 scene», non «1 scenes»", async () => {
  for (const nome of ["leggi_progetto", "controlla_disposizione"]) {
    const a = await chiama(conScene(progetto(1)), nome, { id: ID, scena: 5 });
    assertStringIncludes(a.d.errore, "has 1 scene (numbered");
    const b = await chiama(conScene(progetto(2)), nome, { id: ID, scena: 5 });
    assertStringIncludes(b.d.errore, "has 2 scenes (numbered");
  }
});
Deno.test("C3-21: controlla_disposizione accetta la scena anche come id; con `elementi` + `scena` risponde con un errore", async () => {
  const a = await chiama(conScene(progetto(3, "V0")), "controlla_disposizione", { id: ID, scena: "V2" });
  assertEquals([a.errore, a.d.scena], [false, 2]);
  const b = await chiama(conScene(progetto(3)), "controlla_disposizione", { id: ID, scena: "Vxx" });
  assertEquals(b.errore, true);
  const c = await chiama(base(), "controlla_disposizione", { elementi: [{ tipo: "vlnpost", x: 600, y: 400 }], scena: 1 });
  assertEquals(c.errore, true);
  assertStringIncludes(c.d.errore, "scena");
});
Deno.test("C3-26: con più di 20 scene e la scena attiva oltre la ventesima si legge davvero quella", async () => {
  const r = await chiama(conScene(progetto(23, "V21")), "leggi_progetto", { id: ID });
  assertEquals(r.d.scena_attiva.indice, 21);
  assertEquals([r.d.scene.length, r.d.scene[0].indice, r.d.scene[0].id], [1, 21, "V21"]);
});

// ── 20: cerca_schede
Deno.test("C3-20: una sola lettera in cerca_schede → errore nostro, non quello grezzo della libreria", async () => {
  const r = await chiama(base({ scheda: () => Promise.reject(new Error("non atteso")) } as Partial<Deps>), "cerca_schede", { parole: "a" });
  assertEquals(r.errore, true);
  assert(!r.testo.includes("Too small"), r.testo);
  assertStringIncludes(r.d.errore, "2 or more characters");
});

// ── additività contro lo schema di main prima di C3 (fixture)
/** `nuovo` è un'aggiunta pura a `vecchio`: stessi tipi, ogni proprietà e ogni `required` di prima restano (anche dentro oggetti e liste), il resto è libero */
// deno-lint-ignore no-explicit-any
function aggiunta(vecchio: any, nuovo: any, percorso: string): void {
  assert(nuovo !== undefined, `${percorso}: sparito`);
  if (vecchio?.properties || nuovo?.properties) {
    for (const r of vecchio.required ?? []) assert((nuovo.required ?? []).includes(r), `${percorso}: «${r}» non più obbligatorio`);
    for (const r of nuovo.required ?? []) assert((vecchio.required ?? []).includes(r), `${percorso}: nuovo campo obbligatorio «${r}»`);
    for (const [k, v] of Object.entries(vecchio.properties ?? {})) aggiunta(v, nuovo.properties?.[k], `${percorso}.${k}`);
  } else if (vecchio?.items) aggiunta(vecchio.items, nuovo.items, percorso + "[]");
  else assertEquals(JSON.stringify(nuovo), JSON.stringify(vecchio), `${percorso}: il tipo è cambiato`);
}
Deno.test("C3: ogni strumento resta un'aggiunta pura allo schema di prima: required, proprietà (anche annidate) e ingressi", async () => {
  const j = await leggi(await gestisciMcp(post({ jsonrpc: "2.0", id: 2, method: "tools/list" }), base()));
  // deno-lint-ignore no-explicit-any
  const ora = j.result.tools as any[];
  // deno-lint-ignore no-explicit-any
  for (const s of PRE.tools as any[]) {
    const a = ora.find((x) => x.name === s.name);
    assert(a, "strumento sparito: " + s.name);
    if (s.outputSchema) aggiunta(s.outputSchema, a.outputSchema, s.name + ":uscita");
    for (const r of a.inputSchema.required ?? []) assert((s.inputSchema.required ?? []).includes(r), `${s.name}: nuovo ingresso obbligatorio «${r}»`);
    for (const k of Object.keys(s.inputSchema.properties ?? {})) assert(a.inputSchema.properties?.[k], `${s.name}: ingresso sparito «${k}»`);
  }
});
Deno.test("C3: le risposte nuove convalidano contro lo schema di prima (client con lo schema in memoria)", async () => {
  const j = await leggi(await gestisciMcp(post({ jsonrpc: "2.0", id: 2, method: "tools/list" }), base()));
  void j;
  const { z } = await import("npm:zod@4.6.7");
  // deno-lint-ignore no-explicit-any
  const vecchio = (n: string) => z.fromJSONSchema((PRE.tools as any[]).find((t) => t.name === n).outputSchema);
  const e = await chiama(eventiDeps(EV, roma("2026-12-25T04:43:00")), "prossimi_eventi", {});
  assert(vecchio("prossimi_eventi").safeParse(e.sc).success);
  const t = await chiama(base(), "tipi_elemento", { cerca: "zzzfoo, drums" });
  assert(vecchio("tipi_elemento").safeParse(t.sc).success);
  const pdf = await chiama(base({ render: () => Promise.resolve({ ok: true, link: "https://mcp.stageplot.it/f/chiave123?e=1&s=abc", formato: "pdf", larghezza_px: 210, altezza_px: 297 } as EsitoRender) }), "esporta_stageplot", { id: ID, formato: "pdf" });
  assert(vecchio("esporta_stageplot").safeParse(pdf.sc).success);
});
void ({} as EsitoScheda);
