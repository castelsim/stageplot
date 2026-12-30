import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { codiceMisura } from "./mcp-misura.ts";
import { azzeraCacheSpazi, type Deps, type EsitoScheda, gestisciMcp } from "./mcp-server.ts";

// 28/12/2026: se la risposta del database si perde DOPO la scrittura, «try again shortly» faceva ripetere: due progetti uguali, due note uguali. Dati inventati (repo pubblico).
const CHIAVE = "spk_" + "ab12".repeat(16);
const ID = "5d0c0000-0000-4000-8000-000000000000";
const giu = () => Promise.reject(new Error("rete"));
const deps = { creaProgetto: giu, elenco: giu, leggi: giu, scheda: giu, eventi: giu } as unknown as Deps;
async function usa(name: string, args: unknown, dip: Deps = deps) {
  const r = await gestisciMcp(new Request("https://funzioni.example.invalid/functions/v1/mcp", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer " + CHIAVE }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), dip);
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

Deno.test("esito incerto: crea_progetto dice come riconoscere il progetto appena creato da un omonimo vecchio, e `cerca` sta nei 60 caratteri", async () => {
  const r = await usa("crea_progetto", { titolo: "Prova", elementi: [] }, { ...deps, adesso: () => new Date("2026-12-28T21:40:30+01:00") } as unknown as Deps);
  assertEquals(r.d.chiesto_il_roma, "28/12/2026 21:39");
  assertStringIncludes(r.d.errore, "at most 60 characters");
  assertStringIncludes(r.d.errore, "not earlier than `chiesto_il_roma`");
});
Deno.test("esito incerto: modifica_spazio senza risposta fa rileggere, e il conflitto dice di non ripetere ciò che c'è già", async () => {
  const con = (esito: () => Promise<EsitoScheda>) => {
    azzeraCacheSpazi();
    return { ...deps, scheda: (_c: string, fn: string) => fn === "spazio_leggi" ? Promise.resolve({ ok: false, errore: "non_trovato" } as EsitoScheda) : esito() } as unknown as Deps;
  };
  const args = { id: ID, spazio: "scaletta", versione: 1, operazioni: [{ op: "aggiungi", valori: { tipo: "brano", titolo: "Brano Uno" } }] };
  const persa = await usa("modifica_spazio", args, con(giu));
  assertEquals([persa.errore, persa.d.codice, persa.d.usa], [true, "esito_incerto", "leggi_scheda"]);
  assertStringIncludes(persa.d.errore, "may or may not"); assertEquals(/try again/.test(persa.d.errore), false);
  assertStringIncludes(persa.d.errore, "send again only what is missing");
  assertEquals(codiceMisura(persa.d.errore), "servizio");
  const conflitto = await usa("modifica_spazio", args, con(() => Promise.resolve({ ok: false, errore: "versione_cambiata", versione_attuale: 2, dati_attuali: { voci: [] } } as unknown as EsitoScheda)));
  assertEquals(conflitto.d.codice, "versione_cambiata");
  assertStringIncludes(conflitto.d.errore, "do not send it again");
  azzeraCacheSpazi();
});
