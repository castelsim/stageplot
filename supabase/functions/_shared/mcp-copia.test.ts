import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { preparaCopia } from "./mcp-copia.ts";
import { azzeraCacheSpazi, type Deps, type EsitoScheda, type FunzioneScheda, gestisciMcp } from "./mcp-server.ts";

// `copia_da` con il database finto (le risposte sono quelle della 0125/0134). Dati inventati. Stessi casi del tasto dell'app (test/engines.test.mjs, «Da un altro concerto»).
const CHIAVE = "spk_" + "ab12".repeat(16);
const URL_MCP = "https://funzioni.example.invalid/functions/v1/mcp";
const X = "11111111-1111-4111-8111-111111111111", Y = "22222222-2222-4222-8222-222222222222", ALTRUI = "99999999-9999-4999-8999-999999999999";
const ORA = 1_800_000_000_000;
const VOCI_X = [
  { id: "s1", tipo: "porte", titolo: "Apertura porte", ora: "20:30", microfoni: 0 },
  { id: "s2", tipo: "brano", titolo: "Canzone uno", canta: "Anna Esempio e Bruno Prova", canta_p: ["p1", "p2"], n: 1, microfoni: 2, durata: "3:30", ora: "21:10", note: "privata", note_fonico: "radio", fonte: "vocale", scena: "sc1", eseguito: false, stato: "ok" },
  { id: "s3", tipo: "parlato", titolo: "Saluti", parla: "Il presentatore", parla_p: ["p7"], microfoni_manuale: { n: 3 }, microfoni: 3 },
  { id: "s4", tipo: "bis", titolo: "Bis", canta: "Carla Doppia", n: 2, microfoni: 0 },
];
const PERSONE_Y = [{ id: "p9", nome: "Anna Esempio" }, { id: "p4", nome: "Carla Doppia" }, { id: "p5", nome: "carla doppia" }, { id: "p1", nome: "Un'altra persona" }];

function banco(y: { voci?: unknown[]; versione?: number; aggiornato?: string; organico?: boolean } = {}) {
  azzeraCacheSpazi();
  const scritture: Record<string, unknown>[] = [];
  const stato = { voci: y.voci ?? [], versione: y.versione ?? 1 };
  const scheda = (_c: string, fn: FunzioneScheda, a: Record<string, unknown>): Promise<EsitoScheda> => {
    const r = (x: unknown) => Promise.resolve(x as EsitoScheda);
    if (a.p_id !== X && a.p_id !== Y) return r({ ok: false, errore: "non_trovato" });
    if (fn === "spazio_modifica") {
      scritture.push(a);
      if (a.p_versione !== stato.versione) return r({ ok: false, errore: "versione_cambiata", versione_attuale: stato.versione, dati_attuali: { voci: stato.voci } });
      return r({ ok: true, versione: stato.versione + 1, revisione: 2, voci: [] });
    }
    if (a.p_spazio === "organico") return r({ ok: true, persone: PERSONE_Y });
    if (a.p_id === X) return r({ ok: true, id: X, spazio: "scaletta", versione: 3, voci: VOCI_X });
    return r({ ok: true, id: Y, spazio: "scaletta", versione: stato.versione, voci: stato.voci, aggiornato_il: y.aggiornato ?? "2026-01-01T00:00:00Z", organico_presente: y.organico ?? false });
  };
  const no = () => Promise.reject(new Error("non atteso"));
  const deps = { adesso: () => new Date(ORA), creaProgetto: no, elenco: no, leggi: no, scheda } as unknown as Deps;
  return { deps, scritture };
}
// deno-lint-ignore no-explicit-any
async function copia(deps: Deps, args: Record<string, unknown> = {}, op: Record<string, unknown> = {}): Promise<any> {
  const corpo = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "modifica_spazio", arguments: { id: Y, spazio: "scaletta", versione: 1, operazioni: [{ op: "copia_da", da: X, come: "sostituisci", ...op }], ...args } } };
  const r = await gestisciMcp(new Request(URL_MCP, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer " + CHIAVE }, body: JSON.stringify(corpo) }), deps);
  const t = await r.text(), riga = t.split("\n").find((l) => l.startsWith("data:"));
  const j = JSON.parse(riga ? riga.slice(5) : t).result;
  let d; try { d = JSON.parse(j.content[0].text); } catch { d = j.content[0].text; }
  return { errore: !!j.isError, testo: j.content[0].text as string, d, sc: j.structuredContent };
}
// deno-lint-ignore no-explicit-any
const scritte = (b: ReturnType<typeof banco>) => (b.scritture[0].p_operazioni as any[]);

Deno.test("copia_da sostituisci: restano brani, momenti, bis, chi canta e durate; fuori id, ore, fonte, note, scena; microfoni scritti; la risposta dice cosa è rimasto fuori", async () => {
  const b = banco(), r = await copia(b.deps);
  assert(!r.errore, r.testo);
  const voci = scritte(b)[0].voci;
  assertEquals(voci.map((v: { tipo: string }) => v.tipo), ["porte", "brano", "parlato", "bis"]);
  for (const v of voci) for (const k of ["id", "ora", "fonte", "note", "scena", "eseguito", "n", "microfoni", "canta_p", "parla_p"]) assert(!(k in v), k + " è passato");
  assertEquals(voci.map((v: { microfoni_manuale?: unknown }) => v.microfoni_manuale), [undefined, { n: 2 }, { n: 3 }, undefined]);
  assertEquals(voci[1].canta, "Anna Esempio e Bruno Prova");
  assertEquals(r.d.copiati, { brani: 2, momenti: 4, fuori: { ore: 2, note: 1, fonti: 1 }, nomi_collegati: 0, nomi_solo_testo: 4 });
});
Deno.test("copia_da: ci si collega solo alle persone di Y col nome intero e unico; con_note porta le note", async () => {
  const b = banco({ organico: true }), r = await copia(b.deps, {}, { con_note: true });
  assert(!r.errore, r.testo);
  const voci = scritte(b)[0].voci;
  assertEquals(voci[1].canta_p, ["p9"]); assert(!voci[3].canta_p && !voci[2].parla_p); assertEquals(voci[1].note, "privata");
});
Deno.test("copia_da aggiungi: le righe di Y non si riscrivono; con la versione vecchia è il solito conflitto", async () => {
  const gia = [{ id: "s1", tipo: "brano", titolo: "Già qui", n: 1, microfoni: 0 }];
  const b = banco({ voci: gia }), r = await copia(b.deps, {}, { come: "aggiungi" });
  assert(!r.errore, r.testo);
  assertEquals(scritte(b).map((o) => o.op), ["aggiungi", "aggiungi", "aggiungi", "aggiungi"]);
  const c = await copia(banco({ voci: gia, versione: 5 }).deps, {}, { come: "aggiungi" });
  assert(c.errore); assertStringIncludes(c.testo, "changed after the version");
});
Deno.test("copia_da: un progetto altrui e uno che non esiste danno la stessa risposta, e non si scrive niente", async () => {
  const a = banco(), r1 = await copia(a.deps, {}, { da: ALTRUI }), r2 = await copia(a.deps, {}, { da: "00000000-0000-4000-8000-000000000001" });
  assert(r1.errore); assertEquals(r1.testo, r2.testo); assertEquals(a.scritture.length, 0);
});
Deno.test("copia_da: ripetuta entro 15 minuti chiede; con ripeti o dopo 15 minuti passa", async () => {
  const stesse = [{ id: "s5", tipo: "porte", titolo: "Apertura porte" }, { id: "s6", tipo: "brano", titolo: "Canzone uno", canta: "Anna Esempio e Bruno Prova" }, { id: "s7", tipo: "parlato", titolo: "Saluti" }, { id: "s8", tipo: "bis", titolo: "Bis", canta: "Carla Doppia" }];
  const appena = { voci: stesse, aggiornato: new Date(ORA - 60_000).toISOString() };
  const b = banco(appena), r = await copia(b.deps, {}, { come: "aggiungi" });
  assert(r.errore); assertStringIncludes(r.testo, "ripeti"); assertEquals(b.scritture.length, 0);
  assert(!(await copia(banco(appena).deps, {}, { come: "aggiungi", ripeti: true })).errore);
  assert(!(await copia(banco({ voci: stesse, aggiornato: new Date(ORA - 20 * 60_000).toISOString() }).deps, {}, { come: "aggiungi" })).errore);
});
Deno.test("copia_da: da sola, sulla scaletta, con da e come, non sullo stesso progetto", async () => {
  for (const [args, op] of [[{ spazio: "organico" }, {}], [{}, { da: "x" }], [{}, { come: undefined }], [{}, { da: Y }], [{ operazioni: [{ op: "copia_da", da: X, come: "aggiungi" }, { op: "togli", id: "s1" }] }, {}]] as const) {
    const b = banco(), r = await copia(b.deps, args, op);
    assert(r.errore, JSON.stringify([args, op])); assertEquals(b.scritture.length, 0);
  }
});
Deno.test("copia_da: oltre 99 microfoni calcolati si scrive 99 (di più il database rifiuta tutta la scaletta)", async () => {
  const b = banco();
  const prima = VOCI_X[1].microfoni;
  VOCI_X[1].microfoni = 120;
  try { assert(!(await copia(b.deps)).errore); } finally { VOCI_X[1].microfoni = prima; }
  assertEquals(scritte(b)[0].voci[1].microfoni_manuale, { n: 99 });
});
Deno.test("copia_da: campi in più nell'operazione si rifiutano; «aggiungi» oltre 50 su una Y con un numero oscurato dice cosa fare", async () => {
  const b = banco(), r = await copia(b.deps, {}, { dopo: "s3" });
  assert(r.errore); assertEquals(b.scritture.length, 0);
  const tanti = Array.from({ length: 51 }, (_, i) => ({ tipo: "brano", titolo: "B" + i }));
  const c = preparaCopia({ daVoci: tanti, arrivoVoci: [{ id: "s1", tipo: "brano", titolo: "Y", note: "•••" }], arrivoAggiornato: null, persone: [], come: "aggiungi", conNote: false, ripeti: false, adesso: new Date() });
  assert(!c.ok); assertEquals(c.codice, "telefono_oscurato");
});
