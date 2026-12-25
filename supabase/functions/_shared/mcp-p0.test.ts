import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { type Deps, type EsitoRender, gestisciMcp } from "./mcp-server.ts";

// MCP P0 (25/12/2026): le quote dei disegni dette come sono (10 nuovi al giorno per account + un limite di tutto il servizio),
// e a ogni limite il link all'editor del progetto, dove l'esportazione funziona sempre. Database e Worker finti, dati inventati.
const CHIAVE = "spk_" + "ab12".repeat(16);
const ID = "5d0c0000-0000-4000-8000-000000000000";
const EDITOR = "https://stageplot.it/app/?p=" + ID;

function ambiente(render: EsitoRender) {
  return {
    adesso: () => new Date(1_800_000_000_000),
    creaProgetto: () => Promise.reject(new Error("non atteso")), elenco: () => Promise.reject(new Error("non atteso")), leggi: () => Promise.reject(new Error("non atteso")),
    render: () => Promise.resolve(render),
  } as unknown as Deps;
}
const post = (corpo: unknown) =>
  new Request("https://funzioni.example.invalid/functions/v1/mcp", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer " + CHIAVE }, body: JSON.stringify(corpo) });
// deno-lint-ignore no-explicit-any -- messaggio JSON-RPC letto a pezzi dal test
async function leggi(r: Response): Promise<any> {
  const t = await r.text();
  const riga = t.split("\n").find((l) => l.startsWith("data:"));
  return JSON.parse(riga ? riga.slice(5) : t);
}
const esporta = (render: EsitoRender) => gestisciMcp(post({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "esporta", arguments: { id: ID.toUpperCase() } } }), ambiente(render));

for (const errore of ["limite_servizio", "limite_disegni"]) {
  Deno.test(`P0: ${errore} → errore con il link all'editor del progetto, nessun 429`, async () => {
    const r = await esporta({ ok: false, errore });
    assertEquals(r.status, 200);
    const j = await leggi(r);
    assertEquals(j.result.isError, true);
    assertStringIncludes(j.result.content[0].text, EDITOR);
    assertStringIncludes(j.result.content[0].text, "editor");
  });
}

Deno.test("P0: troppe_richieste durante un'esportazione → 429 con Retry-After, e il link all'editor nel messaggio", async () => {
  const r = await esporta({ ok: false, errore: "troppe_richieste" });
  assertEquals(r.status, 429);
  assertEquals(r.headers.get("Retry-After"), "60");
  const j = await leggi(r);
  assertStringIncludes(j.error.message, "Too many requests");
  assertStringIncludes(j.error.message, EDITOR);
});

Deno.test("P0: la descrizione di `esporta` dice i limiti veri (10 al giorno per account, più il limite del servizio)", async () => {
  const j = await leggi(await gestisciMcp(post({ jsonrpc: "2.0", id: 1, method: "tools/list" }), ambiente({ ok: false })));
  const d: string = j.result.tools.find((t: { name: string }) => t.name === "esporta").description;
  assertStringIncludes(d, "up to 10 new drawings a day per account");
  assertStringIncludes(d, "daily limit");
  assertStringIncludes(d, "editor");
  assert(!/100 a day|20 exports an hour/.test(d), d);
});
