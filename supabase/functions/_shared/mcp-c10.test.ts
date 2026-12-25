import { assert, assertEquals } from "jsr:@std/assert@1";
import { controlla } from "./mcp-controlli.ts";
import { cercaTipiEsito } from "./mcp-documento.ts";
import { type Deps, type EsitoLeggi, type EsitoScheda, gestisciMcp, type FunzioneScheda } from "./mcp-server.ts";

// C10 (25/12/2026): difetti del collaudo MCP (D1 voci e microfoni, D2 parole ignorate in cerca_schede, D4 termini troncati, D5 `cerca` vuoto). Dati inventati.
const palco = { w: 1200, d: 800 };
const mic = (items: Record<string, unknown>[]) => controlla({ palco, items, modo: "esistente" }).conti.microfoni;
const voce = (tipo: string, extra: Record<string, unknown> = {}, id = "i1") => ({ id, type: tipo, x: 300, y: 300, rot: 0, ...extra });

// ── D1: una voce ha il suo microfono (1 canale), salvo la panoramica (0), come nell'app (micModeOf / input list)
Deno.test("C10-D1: cantante, corista, relatore, moderatore e attore contano 1 canale; in panoramica (micMode pano, o il vecchio nomic) 0", () => {
  for (const t of ["cantante", "corista", "relatore", "moderatore", "attore"]) assertEquals(mic([voce(t)]), 1, `${t}: il suo microfono`);
  for (const m of ["tonda", "giraffa", "mano", "archetto", "lavalier"]) assertEquals(mic([voce("cantante", { micMode: m })]), 1, `micMode ${m}`);
  assertEquals(mic([voce("corista", { micMode: "pano" })]), 0, "coro panoramico: nessun canale suo");
  assertEquals(mic([voce("cantante", { nomic: true })]), 0, "vecchio flag nomic = panoramico");
  assertEquals(mic([voce("cantante", { nomic: true, mano: true })]), 1, "mano vince su nomic (come micModeOf)");
  assertEquals(mic([voce("cantante", { micMode: "tonda", nomic: true })]), 1, "micMode valido vince sul vecchio flag");
  assertEquals(mic([voce("cantante", { micMode: "inventato", nomic: true })]), 0, "micMode non valido: si guarda il vecchio flag");
  assertEquals(mic([voce("relatore", { nomic: true })]), 0, "anche il relatore: nomic senza mano = panoramico");
  assertEquals(mic([voce("batteria", { micMode: "pano" })]), 0, "micMode vale solo per le voci");
});

Deno.test("C10-D1: cinque cantanti, un radiomicrofono e un'asta = 7 canali (il caso del collaudo: prima 1)", () => {
  const items = [1, 2, 3, 4, 5].map((n) => voce("cantante", {}, "i" + n)).map((v, k) => ({ ...v, x: 100 + k * 120 }));
  items.push({ id: "i6", type: "wireless", x: 700, y: 300, rot: 0 } as never, { id: "i7", type: "astamic", x: 800, y: 300, rot: 0 } as never);
  assertEquals(mic(items), 7);
  assertEquals(controlla({ palco, items, modo: "esistente", atteso: { microfoni: 7 } }).errori.filter((x) => x.id === "C08").length, 0);
});

// la lettura di un progetto (RPC mcp_leggi_per, 0140): micMode, mano e nomic arrivano fino al conto
const CHIAVE = "spk_" + "ab12".repeat(16);
const IDP = "5d0c0000-0000-4000-8000-000000000000";
const URL_MCP = "https://funzioni.example.invalid/functions/v1/mcp";
const richiesta = (corpo: unknown) => new Request(URL_MCP, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer " + CHIAVE }, body: JSON.stringify(corpo) });
// deno-lint-ignore no-explicit-any
async function leggiRisposta(r: Response): Promise<any> { const t = await r.text(); const riga = t.split("\n").find((l) => l.startsWith("data:")); return JSON.parse(riga ? riga.slice(5) : t); }
const chiama = async (deps: Deps, nome: string, args: Record<string, unknown>) => {
  const j = await leggiRisposta(await gestisciMcp(richiesta({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: nome, arguments: args } }), deps));
  return { errore: j.result.isError === true, testo: j.result.content[0].text as string };
};
const NO = () => Promise.reject(new Error("non atteso"));

Deno.test("C10-D1: controlla_disposizione(id) conta le voci lette dal database, con la panoramica a 0", async () => {
  const el = (tipo: string, k: number, extra: Record<string, unknown> = {}) => ({ id: "i" + k, tipo, x: 100 + k * 100, y: 300, rot: 0, ...extra });
  const letto = { ok: true, id: IDP, titolo: "t", aggiornato_il: "2026-12-25T10:00:00Z", bloccato: false, attiva: "V1", scene: [{ id: "V1", nome: "A", palco, elementi_totali: 4,
    elementi: [el("cantante", 1), el("cantante", 2, { micMode: "mano" }), el("corista", 3, { micMode: "pano" }), el("corista", 4, { nomic: true })] }] } as unknown as EsitoLeggi;
  const deps = { creaProgetto: NO, elenco: NO, leggi: () => Promise.resolve(letto) } as unknown as Deps;
  const r = JSON.parse((await chiama(deps, "controlla_disposizione", { id: IDP, atteso: { microfoni: 2 } })).testo);
  assertEquals(r.conti.microfoni, 2, "due voci col microfono, due in panoramica");
  assert(!r.errori.some((x: { id: string }) => x.id === "C08"), JSON.stringify(r.errori));
});

Deno.test("C10-D1: la descrizione di `atteso.microfoni` dice cosa conta (voci, panoramica, ×2 dedicata)", async () => {
  const j = await leggiRisposta(await gestisciMcp(richiesta({ jsonrpc: "2.0", id: 1, method: "tools/list" }), { creaProgetto: NO, elenco: NO, leggi: NO } as unknown as Deps));
  const t = (j.result.tools as { name: string; inputSchema: { properties: { atteso: { properties: { microfoni: { description: string } } } } } }[]).find((x) => x.name === "controlla_disposizione")!;
  const d = t.inputSchema.properties.atteso.properties.microfoni.description;
  assert(/a voice 1/.test(d) && /panoramic/.test(d) && /dedicated ×2 stand/.test(d), d);
});

// ── D2: cerca_schede dice quali parole non ha cercato
const schedaCerca = (risultati: unknown[], parziale?: boolean) => ((_c: string, fn: FunzioneScheda, _a: Record<string, unknown>) =>
  Promise.resolve(fn === "cerca" ? { ok: true, risultati, ...(parziale ? { parziale: true } : {}) } as EsitoScheda : { ok: false, errore: "non_atteso" } as EsitoScheda));
const RIGA = { id: IDP, progetto: "Concerto inventato", data: "10/01/2027", sezione: "scaletta", estratto: "Brano uno" };
Deno.test("C10-D2: «scaletta 7» dice che il 7 non è stato cercato (parole_ignorate); senza parole di una lettera niente avviso", async () => {
  const deps = { creaProgetto: NO, elenco: NO, leggi: NO, scheda: schedaCerca([RIGA]) } as unknown as Deps;
  const r = JSON.parse((await chiama(deps, "cerca_schede", { parole: "scaletta 7" })).testo);
  assertEquals(r.parole_ignorate, ["7"]);
  assertEquals(r.trovati, 1);
  const r2 = JSON.parse((await chiama(deps, "cerca_schede", { parole: "scaletta brano" })).testo);
  assert(r2.parole_ignorate === undefined , "nessuna parola scartata, nessun avviso");
  const r3 = JSON.parse((await chiama(deps, "cerca_schede", { parole: "a b scaletta" })).testo);
  assertEquals(r3.parole_ignorate, ["a", "b"]);
});

// ── D4: troncato dice quale termine
Deno.test("C10-D4: `troncato` elenca i termini con più risultati di quelli mostrati; con un solo termine è lui", () => {
  const multi = cercaTipiEsito("mic, zzzzqq");
  assert(multi.troncato && multi.troncati?.includes("mic") && !multi.troncati?.includes("zzzzqq"), JSON.stringify(multi.troncati));
  const uno = cercaTipiEsito("mic", undefined, 5);
  assert(uno.troncato && uno.troncati?.length === 1 && uno.troncati[0] === "mic", JSON.stringify(uno.troncati));
  const nessuno = cercaTipiEsito("zzzzqq");
  assert(!nessuno.troncato && nessuno.troncati === undefined);
});
Deno.test("C10-D4: tipi_elemento risponde `troncato_termini` accanto a `troncato`", async () => {
  const deps = { creaProgetto: NO, elenco: NO, leggi: NO } as unknown as Deps;
  const r = JSON.parse((await chiama(deps, "tipi_elemento", { cerca: "mic, violin, pa" })).testo);
  if (r.troncato) assert(Array.isArray(r.troncato_termini) && r.troncato_termini.length > 0, JSON.stringify(r.troncato_termini));
  assert(r.troncato === true, "con il catalogo vero «mic» ha più di 12 risultati");
  assert(r.troncato_termini.includes("mic"));
});

// ── D5: `cerca` fatto di soli spazi
Deno.test("C10-D5: prossimi_eventi con `cerca` di soli spazi dà un errore chiaro; `cerca` assente o parole vere come prima", async () => {
  const deps = { creaProgetto: NO, elenco: NO, leggi: NO, scheda: () => Promise.resolve({ ok: true, eventi: [], altri: 0, senza_data: { totale: 0, recenti: [] } } as EsitoScheda) } as unknown as Deps;
  for (const v of [" ", "   ", "\t", "​"]) {
    const r = await chiama(deps, "prossimi_eventi", { sezione: "organico", cerca: v });
    assert(r.errore && /`cerca` is empty/.test(r.testo), JSON.stringify(v) + " → " + r.testo);
  }
  const senza = await chiama(deps, "prossimi_eventi", { sezione: "organico" });
  assert(!/`cerca` is empty/.test(senza.testo), "senza cerca non c'è l'errore sul filtro vuoto: " + senza.testo);
});
