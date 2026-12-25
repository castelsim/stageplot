import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { azzeraCacheSpazi, type Deps, gestisciMcp } from "./mcp-server.ts";
import { CATALOGO, costruisciDocumento } from "./mcp-documento.ts";

// MCP P3 (25/12/2026): una persona chiesta IN PIEDI è disegnata in piedi (posa: "piedi", misure della figura) e contata senza sedia. Di serie: seduti.
const palco = { w: 1200, d: 800 };
// deno-lint-ignore no-explicit-any
function el(e: Record<string, unknown>): any {
  const r = costruisciDocumento({ titolo: "x", palco, elementi: [{ x: 600, y: 400, ...e }] });
  assert(r.ok, JSON.stringify(r));
  return { it: (r as unknown as { documento: { variants: { state: { items: unknown[] } }[] } }).documento.variants[0].state.items[0], avvisi: (r as { avvisi?: string[] }).avvisi ?? [] };
}

Deno.test("P3: il catalogo porta le misure «in piedi» di fiati, archi, chitarre e basso (prese dal motore dell'app)", () => {
  for (const k of ["saxalto", "saxtenore", "tromba", "trombone", "flauto", "clarinetto", "vlnpost", "violapost", "contrabbasso", "corno", "tuba", "oboe", "fagotto", "gtstand", "gtacustica", "bassstand", "stagepiano"]) {
    assert((CATALOGO[k] as { piedi?: unknown }).piedi, k);
  }
  assert(!(CATALOGO.violoncello as { piedi?: unknown }).piedi, "il violoncello si suona seduto");
  assert(!(CATALOGO.batteria as { piedi?: unknown }).piedi);
});

Deno.test("P3: in_piedi scrive posa «piedi», sedia false e la misura della figura", () => {
  const sax = el({ tipo: "saxalto", in_piedi: true });
  assertEquals([sax.it.posa, sax.it.sedia, sax.it.w, sax.it.d], ["piedi", false, 70, 110]);
  assertEquals(sax.avvisi, []);
  const chit = el({ tipo: "gtstand", in_piedi: true });
  assertEquals(chit.it.posa, "piedi");
  assert(chit.it.w !== CATALOGO.gtstand.serie.w || chit.it.d !== CATALOGO.gtstand.serie.d);
  assertEquals(el({ tipo: "bassstand", in_piedi: true }).it.posa, "piedi");
});

Deno.test("P3: sedia:false su chi ha la figura in piedi vale come in_piedi; di serie si resta seduti", () => {
  assertEquals(el({ tipo: "tromba", sedia: false }).it.posa, "piedi");
  assertEquals(el({ tipo: "gtacustica", sedia: false }).it.posa, "piedi");
  for (const e of [{ tipo: "tromba" }, { tipo: "tromba", sedia: true }, { tipo: "tromba", in_piedi: false }, { tipo: "tromba", sedia: false, in_piedi: false }, { tipo: "gtstand" }]) {
    assertEquals(el(e).it.posa, undefined, JSON.stringify(e));
  }
});

Deno.test("P3: richieste contraddittorie o impossibili → avviso, mai in silenzio", () => {
  const due = el({ tipo: "flauto", in_piedi: true, sedia: true });
  assertEquals([due.it.posa, due.it.sedia], ["piedi", false]);
  assertStringIncludes(due.avvisi.join(" "), "in_piedi wins");
  const vc = el({ tipo: "violoncello", in_piedi: true });
  assertEquals([vc.it.posa, vc.it.sedia], [undefined, true]);
  assertStringIncludes(vc.avvisi.join(" "), "no standing figure");
  // chi sta già in piedi: nessun rumore
  assertEquals(el({ tipo: "cantante", in_piedi: true }).avvisi, []);
  const r = costruisciDocumento({ titolo: "x", palco, elementi: [{ tipo: "tromba", x: 1, y: 1, in_piedi: "si" }] });
  assert(!r.ok);
});

Deno.test("P3: la tastiera semplice in piedi si gira come nell'editor (il musicista resta dalla sua parte), e lo si dice", () => {
  const t = el({ tipo: "tastiera", in_piedi: true, rot: 30 });
  assertEquals([t.it.posa, t.it.rot], ["piedi", 210]);
  assertStringIncludes(t.avvisi.join(" "), "180");
  assertEquals(el({ tipo: "doppiatastiera", in_piedi: true, rot: 30 }).it.rot, 30);
});

const CHIAVE = "spk_" + "ab12".repeat(16);
const ID = "5d0c0000-0000-4000-8000-000000000000";
// deno-lint-ignore no-explicit-any
async function rpc(deps: Deps, method: string, params?: unknown): Promise<any> {
  azzeraCacheSpazi();
  const r = await gestisciMcp(new Request("https://funzioni.example.invalid/functions/v1/mcp", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer " + CHIAVE }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }), deps);
  const t = await r.text();
  const riga = t.split("\n").find((l) => l.startsWith("data:"));
  return JSON.parse(riga ? riga.slice(5) : t).result;
}
const no = () => Promise.reject(new Error("non atteso"));

Deno.test("P3: lo schema d'ingresso ha in_piedi e controlla_disposizione conta zero sedie", async () => {
  const deps = { adesso: () => new Date(1_800_000_000_000), creaProgetto: no, elenco: no, leggi: no, scheda: () => Promise.resolve({ ok: false, errore: "spazi_spenti" }) } as unknown as Deps;
  const tools = (await rpc(deps, "tools/list")).tools as { name: string; inputSchema: { properties: { elementi?: { items: { properties: Record<string, { description?: string }> } } } } }[];
  for (const n of ["crea_progetto", "controlla_disposizione"]) assert(tools.find((t) => t.name === n)!.inputSchema.properties.elementi!.items.properties.in_piedi, n);
  const conta = async (extra: Record<string, unknown>) => (await rpc(deps, "tools/call", { name: "controlla_disposizione", arguments: { palco, elementi: ["saxalto", "saxtenore", "tromba", "gtstand"].map((tipo, i) => ({ tipo, x: 200 + i * 250, y: 400, ...extra })) } })).structuredContent;
  assertStringIncludes(JSON.stringify(await conta({ in_piedi: true })), '"sedie":0');
  assert(!JSON.stringify(await conta({})).includes('"sedie":0'));
});

Deno.test("P3: leggi_progetto restituisce in_piedi (solo quando è in piedi)", async () => {
  const deps = { adesso: () => new Date(1_800_000_000_000), creaProgetto: no, elenco: no, leggi: () => Promise.resolve({ ok: true, id: ID, titolo: "x", scene: [{ id: "V1", palco, elementi_totali: 2, elementi: [{ id: "i1", tipo: "tromba", x: 1, y: 1, rot: 0, w: 70, d: 118, posa: "piedi" }, { id: "i2", tipo: "tromba", x: 2, y: 2, rot: 0, w: 71, d: 116 }] }] }) } as unknown as Deps;
  const r = await rpc(deps, "tools/call", { name: "leggi_progetto", arguments: { id: ID } });
  const e = r.structuredContent.scene[0].elementi;
  assertEquals([e[0].in_piedi, e[1].in_piedi], [true, undefined]);
});

Deno.test("P3: girando la tastiera la sua DI resta dov'era (diOff girato con l'elemento)", () => {
  const di = (extra: Record<string, unknown>) => {
    const r = costruisciDocumento({ titolo: "x", palco, elementi: [{ tipo: "tastiera", x: 600, y: 400, rot: 30, ...extra }] });
    assert(r.ok);
    const items = (r as unknown as { documento: { variants: { state: { items: Record<string, unknown>[] } }[] } }).documento.variants[0].state.items;
    return items;
  };
  const seduti = di({}), piedi = di({ in_piedi: true });
  assertEquals(seduti.length, 2);
  assertEquals([piedi[1].x, piedi[1].y], [seduti[1].x, seduti[1].y]);
  const [ox, oy] = seduti[0].diOff as number[];
  assertEquals(piedi[0].diOff, [-ox, -oy]);
});
