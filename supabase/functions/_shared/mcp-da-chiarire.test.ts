import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { type Deps, gestisciMcp } from "./mcp-server.ts";

// 30/12/2026: `controlla_evento` dice anche quante righe della scheda sono aperte, col numero in alto nella pagina Produzione.
const CHIAVE = "spk_" + "ab12".repeat(16);
const ID = "5d0c0000-0000-4000-8000-000000000000";
const post = (corpo: unknown) => new Request("https://funzioni.example.invalid/functions/v1/mcp", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer " + CHIAVE }, body: JSON.stringify(corpo) });
// deno-lint-ignore no-explicit-any
async function rpc(deps: Partial<Deps>, method: string, params: unknown = {}): Promise<any> {
  const t = await (await gestisciMcp(post({ jsonrpc: "2.0", id: 7, method, params }), deps as Deps)).text();
  const l = t.split("\n").find((x) => x.startsWith("data:"));
  return JSON.parse(l ? l.slice(5) : t).result;
}
const SEZIONI = {
  info: "Data: 30/12/2026\nOra: 21:00",
  convocazioni: "| Ora | Cosa |\n|---|---|\n| 14:00 | Prova cuffie (da chiarire) |\n| 21:00 | Concerto |",
  pasti: "Acqua in camerino: da chiarire",
  note: "Chiave del retro, riga riservata: da chiarire",
};
const evento = (sezioni: Record<string, string>) => ({ id: ID, titolo: "Concerto", luogo: "Teatro", data: "2026-12-30", ora: "21:00", fonte_data: "scheda", sezioni, scena: null, dal_luogo: [] });
const chiama = async (sezioni: Record<string, string>) => {
  const r = await rpc({ controllo: () => Promise.resolve({ ok: true, eventi: [evento(sezioni)], altri: 0 }), adesso: () => new Date("2026-12-26T10:00:00+01:00") } as Partial<Deps>, "tools/call", { name: "controlla_evento", arguments: { id: ID } });
  assert(!r.isError, r.content?.[0]?.text?.slice(0, 300));
  return r.structuredContent.eventi[0];
};

Deno.test("controlla_evento: scheda_da_chiarire = righe aperte per sezione, solo numeri", async () => {
  const e = await chiama(SEZIONI);
  assertEquals(e.scheda_da_chiarire, { totale: 3, per_sezione: { convocazioni: 1, pasti: 1, note: 1 } });
  assert(!JSON.stringify(e.scheda_da_chiarire).includes("riservata"), "nessun testo della scheda");
});

Deno.test("controlla_evento: senza scheda il campo non c'è; con una scheda senza righe aperte è zero", async () => {
  assertEquals((await chiama({})).scheda_da_chiarire, undefined);
  assertEquals((await chiama({ note: "Tutto confermato." })).scheda_da_chiarire, { totale: 0, per_sezione: {} });
});

Deno.test("controlla_evento: la descrizione distingue `riepilogo` da `scheda_da_chiarire`", async () => {
  const t = (await rpc({}, "tools/list")).tools.find((x: { name: string }) => x.name === "controlla_evento");
  assertStringIncludes(t.description, "`scheda_da_chiarire`");
  assertStringIncludes(t.description, "`riepilogo`");
  assert(t.outputSchema.properties.eventi.items.properties.scheda_da_chiarire, "dichiarato nello schema di uscita");
  assert(!(t.outputSchema.properties.eventi.items.required || []).includes("scheda_da_chiarire"), "solo un'aggiunta: non obbligatorio");
});
