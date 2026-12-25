import { senzaAggiunti } from "./mcp-n12-compat.ts";
import { assert, assertEquals } from "jsr:@std/assert@1";
import { z } from "npm:zod@4.6.7";
import { azzeraCacheSpazi, type Deps, type EsitoScheda, type FunzioneScheda, gestisciMcp } from "./mcp-server.ts";
import GOLD_ELENCO from "./fixtures/mcp-tools-list-main.json" with { type: "json" };

// C1 (25/12/2026): gli schemi di uscita con gli interruttori ACCESI sono un'aggiunta pura a quelli di main a interruttori spenti
// (i client tengono in memoria lo schema della connessione: incidente #443). Database finto, dati inventati.
const CHIAVE = "spk_" + "ab12".repeat(16);
const ID = "5d0c0000-0000-4000-8000-000000000000";
const NULLO = "00000000-0000-0000-0000-000000000000";
const URL_MCP = "https://funzioni.example.invalid/functions/v1/mcp";
const post = (corpo: unknown) => new Request(URL_MCP, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer " + CHIAVE }, body: JSON.stringify(corpo) });
// deno-lint-ignore no-explicit-any
async function leggi(r: Response): Promise<any> {
  const t = await r.text();
  const riga = t.split("\n").find((l) => l.startsWith("data:"));
  return JSON.parse(riga ? riga.slice(5) : t);
}
// deno-lint-ignore no-explicit-any
type Strumento = { name: string; description: string; inputSchema: any; outputSchema: any; annotations?: unknown };

/** `acceso`: spazi e palco_storico accesi (la sonda risponde «non trovato») oppure spenti (la sonda risponde «spenti») */
function ambiente(acceso: boolean): Deps {
  azzeraCacheSpazi();
  const LETTURA = { ok: true, id: ID, spazio: "scaletta", versione: 4, revisione: 9, aggiornato_il: "2026-12-24T10:00:00Z", aggiornato_da: "app", brani: 1, momenti: 1, max_microfoni: 1, organico_presente: true,
    voci: [{ id: "s1", tipo: "brano", titolo: "Brano inventato", n: 1, microfoni: 1 }], persone: [{ id: "p1", nome: "Persona inventata", ruolo: "Voce" }], conti: { musicisti: 1 } } as unknown as EsitoScheda;
  const scheda = (_c: string, fn: FunzioneScheda, args: Record<string, unknown>) => {
    if (fn === "spazio_leggi" && args.p_id === NULLO) return Promise.resolve(acceso ? { ok: false, errore: "non_trovato" } : { ok: false, errore: "spazi_spenti" } as EsitoScheda);
    if (fn === "spazio_leggi") return Promise.resolve(LETTURA);
    if (fn === "leggi") return Promise.resolve({ ok: true, id: ID, revisione: 9, progetto: "Titolo inventato", telefoni_oscurati: true, sezioni: [{ sezione: "info", nome: "Info", versione: 2, aggiornato_il: "2026-12-24T10:00:00Z", testo: "Evento: prova" }] } as unknown as EsitoScheda);
    return Promise.resolve({ ok: false, errore: "non_trovato" } as EsitoScheda);
  };
  const palco = (_c: string, _fn: string, args: Record<string, unknown>) =>
    Promise.resolve(args.p_id === NULLO ? (acceso ? { ok: false, errore: "non_trovato" } : { ok: false, errore: "cronologia_spenta" }) : { ok: true, id: ID, versione_palco: "1798152064942367", totale: 1, punti: [{ punto: 3, quando_roma: "24/12/2026 09:30", fonte: "app", tipo: "salvataggio", scene: 1, elementi_per_scena: [2], riassunto: {} }], documento: { variants: [] } });
  return {
    creaProgetto: () => Promise.reject(new Error("non atteso")), elenco: () => Promise.reject(new Error("non atteso")),
    leggi: () => Promise.resolve({ ok: true, id: ID, titolo: "Prova", aggiornato_il: "2026-12-24T10:00:00Z", bloccato: false, attiva: "Vabc", scene: [] }),
    scheda, palco,
  } as unknown as Deps;
}
const elenco = async (deps: Deps) => (await leggi(await gestisciMcp(post({ jsonrpc: "2.0", id: 2, method: "tools/list" }), deps))).result.tools as Strumento[];
const chiama = async (deps: Deps, nome: string, args: Record<string, unknown>) => (await leggi(await gestisciMcp(post({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: nome, arguments: args } }), deps))).result;

Deno.test("C1: con spazi e palco_storico spenti `tools/list` è IDENTICO a main, byte per byte (fixture, tutti gli strumenti)", async () => {
  const t = await elenco(ambiente(false));
  assertEquals(JSON.stringify(senzaAggiunti(t)), JSON.stringify(GOLD_ELENCO.tools));
});

Deno.test("C1: per OGNI strumento lo schema a interruttori accesi è un'aggiunta pura: ogni proprietà e ogni `required` di main restano uguali", async () => {
  const spenti = await elenco(ambiente(false)), accesi = await elenco(ambiente(true));
  for (const s of spenti) {
    const a = accesi.find((x) => x.name === s.name);
    assert(a, "strumento sparito con gli interruttori accesi: " + s.name);
    const so = s.outputSchema, ao = a.outputSchema;
    if (!so) continue;
    for (const r of so.required ?? []) assert((ao.required ?? []).includes(r), `${s.name}: il campo obbligatorio «${r}» non è più obbligatorio`);
    for (const [k, v] of Object.entries(so.properties ?? {})) assertEquals(JSON.stringify(ao.properties?.[k]), JSON.stringify(v), `${s.name}: la proprietà «${k}» è cambiata`);
    // anche gli ingressi: solo aggiunte facoltative
    for (const r of a.inputSchema.required ?? []) assert((s.inputSchema.required ?? []).includes(r), `${s.name}: nuovo ingresso obbligatorio «${r}»`);
  }
});

Deno.test("C1: ogni risposta prodotta a interruttori ACCESI (compresi `spazio` e `cronologia`) è valida contro lo schema di main a interruttori spenti, e contro quello in fixture", async () => {
  const spenti = await elenco(ambiente(false));   // prima gli spenti: la cache dell'interruttore è di processo, ambiente() la azzera
  const accesi = ambiente(true);
  const casi: [string, Record<string, unknown>][] = [
    ["leggi_scheda", { id: ID }],
    ["leggi_scheda", { id: ID, sezione: "info" }],
    ["leggi_scheda", { id: ID, spazio: "scaletta" }],
    ["leggi_scheda", { id: ID, spazio: "organico" }],
    ["leggi_progetto", { id: ID }],
    ["leggi_progetto", { id: ID, cronologia: true, quante: 5 }],
  ];
  for (const [nome, args] of casi) {
    const r = await chiama(accesi, nome, args);
    assert(!r.isError, nome + " " + JSON.stringify(args) + " " + JSON.stringify(r.content));
    for (const fonte of [spenti, GOLD_ELENCO.tools as Strumento[]]) {
      const schema = z.fromJSONSchema(fonte.find((t) => t.name === nome)!.outputSchema as never);
      const e = schema.safeParse(r.structuredContent);
      assert(e.success, `${nome} ${JSON.stringify(args)}: ${e.success ? "" : JSON.stringify(e.error.issues).slice(0, 300)}`);
    }
  }
  // e le novità ci sono davvero (altrimenti la prova non proverebbe niente)
  const sp = (await chiama(accesi, "leggi_scheda", { id: ID, spazio: "scaletta" })).structuredContent;
  assertEquals(sp.spazio, "scaletta"); assertEquals(sp.sezioni, []); assert(sp.dati_utente_progetto && typeof sp.dati_utente_progetto === "object");
  const cr = (await chiama(accesi, "leggi_progetto", { id: ID, cronologia: true })).structuredContent;
  assert(cr.cronologia, "senza `cronologia` questo caso non prova niente");
});
