import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { z } from "npm:zod@4.6.7";
import { type Deps, type EsitoScheda, gestisciMcp } from "./mcp-server.ts";
import { avvisiEvento } from "./mcp-evento-scheda.ts";
import PRIMA from "./fixtures/mcp-tools-list-main.json" with { type: "json" };

// MCP P1 (25/12/2026): data e ora dell'evento. Il database legge solo «Data: GG/MM/AAAA» e le prime cifre di «Ora:» (0119): se non capisce,
// l'evento sparisce da prossimi_eventi senza dire niente, e «Ora: 9pm» diventa le 09:00. Il connettore AVVISA; il testo non si tocca mai.
const data = (t: string) => avvisiEvento(t).filter((a) => a.includes("event date"));
const ora = (t: string) => avvisiEvento(t).filter((a) => a.includes("event time"));

Deno.test("P1 data: le forme che il database non legge danno l'avviso", () => {
  for (const t of ["Data: 30 dicembre 2026", "Data: 2026-12-30", "Date: 30/12/2026", "Giorno: 30/12/2026", "data 30.12.2026", "Data: 31/02/2027", "Data: 12/30/2026"]) {
    assertEquals(data("Evento: prova\n" + t).length, 1, t);
  }
});

Deno.test("P1 data: la forma giusta, nessuna riga o una riga che parla d'altro non danno avvisi", () => {
  for (const t of ["Data: 30/12/2026", "  data : 3/1/2027 (da confermare)", "DATA: 30/12/2026\nDate: boh", "Evento: prova", "", "Giorno libero per la band", "Date le premesse, si prova"]) {
    assertEquals(avvisiEvento(t), [], JSON.stringify(t));
  }
  // il database prende la PRIMA riga che ha la forma giusta: una riga storta sopra non conta
  assertEquals(data("Data: boh\nData: 30/12/2026"), []);
});

Deno.test("P1 ora: non capita o capita MALE (pm, 12 am, 21h30) → avviso", () => {
  for (const t of ["Ora: 9pm", "Ora: 9:30 PM", "Ora: 9 p.m.", "Ora: 12am", "Ora: ore 21", "Orario: 21:00", "Time: 21:00", "Ora: 21h30", "Ora: 25:00", "Ora: stasera alle 21"]) {
    assertEquals(ora("Data: 30/12/2026\n" + t).length, 1, t);
  }
});

Deno.test("P1 ora: le forme lette giuste non danno avvisi", () => {
  for (const t of ["Ora: 21:00", "Ora: 21.00", "Ora: 21", "ora: 9 am", "Ora: 12pm", "Ora: 18:30 (TBC)", "Ora: 18:30-23:00", "Orari soundcheck da definire"]) {
    assertEquals(ora("Data: 30/12/2026\n" + t), [], t);
  }
  assertEquals(ora("Ora: 21:00\nOrario soundcheck: 18"), []);
});

// Ritocchi #493
Deno.test("P1 etichette: elenchi e grassetto Markdown, «Event date», «When», «Quando» (il database non li legge) → avviso", () => {
  for (const t of ["- Data: 30/12/2026", "* Data: 30/12/2026", "# Data: 30/12/2026", "**Data:** 30/12/2026", "**Data**: 30/12/2026", "Event date: 30/12/2026", "When: 30/12/2026", "Quando: 30 dicembre", "Data evento: 30/12/2026", "Data del concerto: 30/12/2026", "Data e ora: 30/12/2026 21:00", "Data (da confermare): 30/12/2026"]) {
    assertEquals(data(t).length, 1, t);
  }
  for (const t of ["- Ora: 21:00", "**Ora:** 21:00", "**Orario**: 21:00", "Ora di inizio: 21:00", "Orario inizio concerto: 21", "Start time: 21:00"]) {
    assertEquals(ora(t).length, 1, t);
  }
  // una riga decorata non conta se più sotto c'è quella che il database legge
  assertEquals(avvisiEvento("- Data: 30/12/2026\nData: 30/12/2026\n## Ora: 21\nOra: 21:00"), []);
});

Deno.test("P1 ora: minuti persi o sera letta come mattina → avviso", () => {
  for (const t of ["Ora: 1930", "Ora: 21 30", "Ora: 9 30", "Ora: 213", "Ora: 9 di sera", "Ora: 9:30 di sera", "Ora: 9 della sera", "Ora: 3 del pomeriggio", "Ora: 11 di notte", "Ora: 12 di notte", "Ora: 9 in the evening", "Ora: 9 stasera", "Ora: 9, in serata", "Ora: 9:00:00 pm"]) {
    assertEquals(ora(t).length, 1, t);
  }
});

Deno.test("P1: nessun falso avviso per righe che parlano d'altro, né per i secondi o «di sera» in 24 ore", () => {
  for (const t of ["Ora cena: 20:00", "Ora soundcheck: 18", "Orario biglietteria: 18-21", "Data di consegna rider: 1/12", "Data entro cui rispondere: 5/12", "Quando arriviamo: parcheggio dietro", "When the band arrives: call me", "- Ora cena 20", "Ora: 21:00:00", "Ora: 21 di sera", "Ora: 18 del pomeriggio", "Ora: 2 di notte", "Ora: 9 di mattina", "Ora: 21 - 23", "Ora: 18:30 (30 minuti prima)"]) {
    assertEquals(avvisiEvento("Data: 30/12/2026\n" + t), [], t);
  }
});

Deno.test("P1: una riga lunghissima di spazi o asterischi non blocca il controllo", () => {
  const t0 = performance.now();
  avvisiEvento(["*".repeat(20000) + "x", "data" + " ".repeat(20000) + "x", "ora" + " *".repeat(10000) + "x"].join("\n"));
  assert(performance.now() - t0 < 2000);
});

Deno.test("P1: l'avviso dice come scrivere la riga", () => {
  assertStringIncludes(data("Data: 30 dicembre 2026")[0], '"Data: 30/12/2026"');
  assertStringIncludes(data("Data: 30 dicembre 2026")[0], "prossimi_eventi");
  assertStringIncludes(ora("Ora: 9pm")[0], '"Ora: 21:00"');
});

// ── dal connettore
const CHIAVE = "spk_" + "ab12".repeat(16);
const ID = "5d0c0000-0000-4000-8000-000000000000";
function ambiente(info: string, opz: { leggiFallisce?: boolean; sezioni?: string[] } = {}) {
  const chiamate: { fn: string; args: Record<string, unknown> }[] = [];
  const scheda = (_c: string, fn: string, args: Record<string, unknown>) => {
    chiamate.push({ fn, args });
    if (fn === "spazio_leggi") return Promise.resolve({ ok: false, errore: "spazi_spenti" } as EsitoScheda);
    if (fn === "leggi") {
      if (opz.leggiFallisce) return Promise.reject(new Error("giù"));
      return Promise.resolve({ ok: true, id: ID, revisione: 5, sezioni: [{ sezione: "info", testo: info }] } as unknown as EsitoScheda);
    }
    if (fn === "ripristina") return Promise.resolve({ ok: true, revisione: 6, ripristinate_a: 3, sezioni: (opz.sezioni ?? ["info"]).map((sezione) => ({ sezione, versione: 3 })) } as unknown as EsitoScheda);
    return Promise.resolve({ ok: true, sezione: args.p_sezione ?? "note", versione: 3, revisione: 4 } as unknown as EsitoScheda);
  };
  const deps = { adesso: () => new Date(1_800_000_000_000), creaProgetto: () => Promise.reject(new Error("no")), elenco: () => Promise.reject(new Error("no")), leggi: () => Promise.reject(new Error("no")), scheda } as unknown as Deps;
  return { deps, chiamate };
}
// deno-lint-ignore no-explicit-any
async function usa(deps: Deps, name: string, args: Record<string, unknown>): Promise<any> {
  const r = await gestisciMcp(new Request("https://funzioni.example.invalid/functions/v1/mcp", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer " + CHIAVE }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), deps);
  const t = await r.text();
  const riga = t.split("\n").find((l) => l.startsWith("data:"));
  return JSON.parse(riga ? riga.slice(5) : t).result;
}
// deno-lint-ignore no-explicit-any
const schemaDiPrima = (nome: string) => z.fromJSONSchema((PRIMA.tools as any[]).find((t) => t.name === nome).outputSchema);

Deno.test("P1 aggiorna_sezione su info: la scrittura riesce e la risposta porta l'avviso, che passa lo schema di prima; il testo non si tocca", async () => {
  const testo = "Evento: prova\nData: 30 dicembre 2026\nOra: 9pm";
  const { deps, chiamate } = ambiente(testo);
  const r = await usa(deps, "aggiorna_sezione", { id: ID, sezione: "Info evento", testo, versione: 2 });
  assert(!r.isError);
  assertEquals(r.structuredContent.ok, true);
  assertEquals(r.structuredContent.avvisi.length, 2);
  assertEquals(chiamate.find((c) => c.fn === "aggiorna")!.args.p_testo, testo);
  assert(schemaDiPrima("aggiorna_sezione").safeParse(r.structuredContent).success);
});

Deno.test("P1 nessun avviso: info scritta bene, o un'altra sezione con la data storta", async () => {
  for (const [sezione, testo] of [["info", "Data: 30/12/2026\nOra: 21:00"], ["logistica", "Data: 30 dicembre 2026"]]) {
    const r = await usa(ambiente(testo).deps, "aggiorna_sezione", { id: ID, sezione, testo, versione: 2 });
    assertEquals(r.structuredContent.avvisi, undefined, sezione);
  }
});

Deno.test("P1 aggiungi_nota: una nota non è mai la data dell'evento (0138): in info con «Data:» lo si dice, anche se la forma è giusta", async () => {
  const r = await usa(ambiente("").deps, "aggiungi_nota", { id: ID, sezione: "info", testo: "Data: 30/12/2026" });
  assertEquals(r.structuredContent.avvisi.length, 1);
  assertStringIncludes(r.structuredContent.avvisi[0], "aggiorna_sezione");
  assert(schemaDiPrima("aggiungi_nota").safeParse(r.structuredContent).success);
  for (const args of [{ testo: "Data: 30 dicembre" }, { testo: "cena alle 19", sezione: "info" }]) {
    assertEquals((await usa(ambiente("").deps, "aggiungi_nota", { id: ID, ...args })).structuredContent.avvisi, undefined);
  }
});

Deno.test("P1 ripristina_scheda: se torna su info si rilegge e si avvisa; se info non c'è non si legge; se la lettura fallisce il ripristino resta riuscito", async () => {
  const a = ambiente("Date: 30/12/2026");
  const r = await usa(a.deps, "ripristina_scheda", { id: ID, revisione: 3 });
  assertEquals(r.structuredContent.avvisi.length, 1);
  assert(schemaDiPrima("ripristina_scheda").safeParse(r.structuredContent).success);
  const b = ambiente("Date: 30/12/2026", { sezioni: ["note"] });
  assertEquals((await usa(b.deps, "ripristina_scheda", { id: ID, revisione: 3 })).structuredContent.avvisi, undefined);
  assert(!b.chiamate.some((c) => c.fn === "leggi"));
  const c = await usa(ambiente("Date: 30/12/2026", { leggiFallisce: true }).deps, "ripristina_scheda", { id: ID, revisione: 3 });
  assert(!c.isError);
  assertEquals(c.structuredContent.ok, true);
  assertEquals(c.structuredContent.avvisi, undefined);
});

Deno.test("P1: la descrizione di aggiorna_sezione e la guida del formato dicono come scrivere la data", async () => {
  const { guidaFormatoScheda } = await import("./mcp-sezioni.ts");
  const riga = "In `info` the event is written as `Data: DD/MM/YYYY`, `Ora: HH:MM` (24 h), `Luogo: …`";
  assertStringIncludes(guidaFormatoScheda(), riga);
  const r = await gestisciMcp(new Request("https://funzioni.example.invalid/functions/v1/mcp", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer " + CHIAVE }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) }), ambiente("").deps);
  const t = await r.text();
  const elenco = JSON.parse(t.split("\n").find((l) => l.startsWith("data:"))!.slice(5)).result.tools;
  assertStringIncludes(elenco.find((x: { name: string }) => x.name === "aggiorna_sezione").description, riga);
});
