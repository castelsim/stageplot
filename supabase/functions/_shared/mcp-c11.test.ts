import { assert, assertEquals } from "jsr:@std/assert@1";
import { type Deps, type EsitoLeggi, gestisciMcp } from "./mcp-server.ts";
import { SCHEMI_USCITA } from "./mcp-schemi.ts";

// C11 (25/12/2026): difetti del collaudo MCP D7 (nome della scena controllata). Dati inventati.
const CHIAVE = "spk_" + "ab12".repeat(16);
const IDP = "5d0c0000-0000-4000-8000-000000000000";
const URL_MCP = "https://funzioni.example.invalid/functions/v1/mcp";
const NO = () => Promise.reject(new Error("non atteso"));
const post = (corpo: unknown) => new Request(URL_MCP, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer " + CHIAVE }, body: JSON.stringify(corpo) });
// deno-lint-ignore no-explicit-any
async function chiama(deps: Deps, nome: string, args: Record<string, unknown>): Promise<any> {
  const t = await (await gestisciMcp(post({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: nome, arguments: args } }), deps)).text();
  const riga = t.split("\n").find((l) => l.startsWith("data:"));
  const j = JSON.parse(riga ? riga.slice(5) : t);
  return { errore: j.result?.isError === true, sc: j.result?.structuredContent, d: JSON.parse(j.result.content[0].text) };
}

const palco = { w: 1200, d: 800 };
const scena = (id: string, nome: string) => ({ id, nome, palco, elementi_totali: 1, elementi: [{ id: "i1", tipo: "cantante", x: 300, y: 300, rot: 0 }] });
const letto = { ok: true, id: IDP, titolo: "t", aggiornato_il: "2026-12-25T10:00:00Z", bloccato: false, attiva: "V1", scene: [scena("V1", "Versione uno"), scena("V2", "Alternativa B")] } as unknown as EsitoLeggi;
const depsLeggi = { creaProgetto: NO, elenco: NO, leggi: () => Promise.resolve(letto) } as unknown as Deps;

Deno.test("C11-D7: controlla_disposizione(id) dice il nome della scena controllata (attiva, per numero, per id)", async () => {
  const att = await chiama(depsLeggi, "controlla_disposizione", { id: IDP });
  assertEquals(att.d.scena, 0); assertEquals(att.d.dati_utente.scena_nome, "Versione uno");
  const due = await chiama(depsLeggi, "controlla_disposizione", { id: IDP, scena: 1 });
  assertEquals(due.d.dati_utente.scena_nome, "Alternativa B");
  const perId = await chiama(depsLeggi, "controlla_disposizione", { id: IDP, scena: "V2" });
  assertEquals(perId.d.dati_utente.scena_nome, "Alternativa B");
  assert(SCHEMI_USCITA.controlla_disposizione.safeParse(att.sc).success, "valido contro l'outputSchema");
});

Deno.test("C11-D7: senza nome della scena la risposta resta quella di prima (nessun `dati_utente` vuoto)", async () => {
  const l = { ...letto, scene: [scena("V1", "")] } as unknown as EsitoLeggi;
  const r = await chiama({ creaProgetto: NO, elenco: NO, leggi: () => Promise.resolve(l) } as unknown as Deps, "controlla_disposizione", { id: IDP });
  assert(!("dati_utente" in r.d), JSON.stringify(r.d.dati_utente));
});

