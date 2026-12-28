import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { codiceMisura } from "./mcp-misura.ts";
import { type Deps, gestisciMcp } from "./mcp-server.ts";

// 28/12/2026: se la risposta del database si perde DOPO la scrittura, «try again shortly» faceva ripetere: due progetti uguali, due note uguali. Dati inventati (repo pubblico).
const CHIAVE = "spk_" + "ab12".repeat(16);
const ID = "5d0c0000-0000-4000-8000-000000000000";
const giu = () => Promise.reject(new Error("rete"));
const deps = { creaProgetto: giu, elenco: giu, leggi: giu, scheda: giu, eventi: giu } as unknown as Deps;
async function usa(name: string, args: unknown) {
  const r = await gestisciMcp(new Request("https://funzioni.example.invalid/functions/v1/mcp", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer " + CHIAVE }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), deps);
  const t = await r.text(), riga = t.split("\n").find((l) => l.startsWith("data:"));
  const j = JSON.parse(riga ? riga.slice(5) : t).result;
  return { errore: j.isError === true, d: JSON.parse(j.content[0].text) };
}
for (const [nome, args, dove] of [
  ["crea_progetto", { titolo: "Prova", palco: { w: 800, d: 600 }, elementi: [{ tipo: "vlnpost", x: 300, y: 300 }] }, "elenco_progetti"],
  ["aggiungi_nota", { id: ID, testo: "ciao" }, "leggi_scheda"],
] as const) {
  Deno.test(`esito incerto: ${nome} senza risposta non dice «riprova», dice di controllare prima con ${dove}`, async () => {
    const r = await usa(nome, args);
    assertEquals([r.errore, r.d.codice, r.d.usa], [true, "esito_incerto", dove]);
    assertStringIncludes(r.d.errore, "may or may not");
    assertStringIncludes(r.d.errore, dove);
    assertEquals(/try again/i.test(r.d.errore), false);
    assertEquals(codiceMisura(r.d.errore), "servizio", "nella misura resta un guasto nostro");
  });
}
Deno.test("esito incerto: chi legge e chi scrive con la `versione` può ripetere senza danno: il messaggio resta «try again»", async () => {
  for (const [nome, args] of [["elenco_progetti", {}], ["leggi_scheda", { id: ID }], ["aggiorna_sezione", { id: ID, sezione: "note", testo: "x", versione: 1 }], ["ripristina_scheda", { id: ID, revisione: 1 }]] as const) {
    assertStringIncludes((await usa(nome, args)).d.errore, "try again shortly", nome);
  }
});
