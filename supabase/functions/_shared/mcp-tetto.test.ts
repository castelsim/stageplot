import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { type Deps, type EsitoLeggi, type EsitoScheda, gestisciMcp, quantiEntrano, TETTO_LETTURA } from "./mcp-server.ts";

// Le letture più grandi hanno un tetto, e ciò che resta fuori è dichiarato. Dati inventati.
const CHIAVE = "spk_" + "ab12".repeat(16);
const ID = "5d0c0000-0000-4000-8000-000000000000";
const no = () => Promise.reject(new Error("non atteso"));
async function usa(deps: Partial<Deps>, name: string, args: unknown) {
  const r = await gestisciMcp(new Request("https://x.example.invalid/functions/v1/mcp", { method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer " + CHIAVE },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), { creaProgetto: no, elenco: no, leggi: no, ...deps } as Deps);
  const t = await r.text(), riga = t.split("\n").find((l) => l.startsWith("data:")), res = JSON.parse(riga ? riga.slice(5) : t).result;
  assert(!res.isError, res.content[0].text);
  assertEquals(res.structuredContent, JSON.parse(res.content[0].text));
  return { d: res.structuredContent, car: res.content[0].text.length as number };
}
const progetto = (scene: number, elementi: number, attiva = 0): EsitoLeggi => ({ ok: true, id: ID, titolo: "Prova", attiva: "V" + attiva,
  scene: Array.from({ length: scene }, (_, k) => ({ id: "V" + k, nome: "Scena " + k, palco: { w: 1800, d: 1400 }, elementi_totali: elementi,
    elementi: Array.from({ length: elementi }, (_y, i) => ({ id: "i" + (i + 1), tipo: "vlnpost", x: 100 + i, y: 200, rot: 45, w: 60, d: 60, sedia: true, leggio: true, etichetta: "Violino I leggio " + i })) })) });
const leggi = (p: EsitoLeggi) => ({ leggi: () => Promise.resolve(p) });

Deno.test("tetto: `tutte` su un progetto enorme sta nel tetto, dice quali scene mancano e come leggerle; insieme ci sono tutte, una volta sola", async () => {
  const { d, car } = await usa(leggi(progetto(20, 300)), "leggi_progetto", { id: ID, tutte: true });
  assert(car < TETTO_LETTURA * 1.1, String(car));
  assert(d.scene.length >= 1 && d.scene_non_incluse.length > 0);
  assertEquals([...d.scene.map((s: { indice: number }) => s.indice), ...d.scene_non_incluse], Array.from({ length: 20 }, (_, i) => i));
  assertEquals(d.altre_scene.map((s: { indice: number }) => s.indice), d.scene_non_incluse);
  for (const s of d.scene) assertEquals(s.elementi.length, 300);   // una scena o è intera o non c'è
  assertStringIncludes(d.nota, "scena");
  // la scena rimasta fuori si legge davvero, intera, nel modo che dice la nota
  const una = await usa(leggi(progetto(20, 300)), "leggi_progetto", { id: ID, scena: d.scene_non_incluse[0] });
  assertEquals([una.d.scene.length, una.d.scene[0].elementi.length, una.d.scene_non_incluse], [1, 300, undefined]);
});

Deno.test("tetto: i progetti normali rispondono come prima (tutte le scene, nessun campo in più)", async () => {
  const { d } = await usa(leggi(progetto(5, 60)), "leggi_progetto", { id: ID, tutte: true });
  assertEquals([d.scene.length, d.altre_scene, d.scene_non_incluse, d.nota], [5, undefined, undefined, undefined]);
  const attiva = await usa(leggi(progetto(20, 300, 7)), "leggi_progetto", { id: ID });
  assertEquals([attiva.d.scene[0].indice, attiva.d.altre_scene.length, attiva.d.scene_non_incluse], [7, 19, undefined]);
});

const SEZIONI = ["info", "convocazioni", "organico", "logistica", "pasti", "scaletta", "mixerini", "note", "post_concerto"];
const scheda = (car: number) => ({ scheda: (_c: string, fn: string, a: Record<string, unknown>) => Promise.resolve((fn === "leggi"
  ? { ok: true, id: ID, progetto: "Prova", revisione: 3, telefoni_oscurati: true, sezioni: SEZIONI.filter((s) => !a.p_sezione || s === a.p_sezione).map((sezione, i) => ({ sezione, nome: sezione, versione: i + 1, testo: "riga\n".repeat(car / 5) })) }
  : { ok: false, errore: "spazi_spenti" }) as EsitoScheda) });

Deno.test("tetto: la scheda piena dichiara le sezioni rimaste fuori (mai come vuote); una sezione sola passa intera", async () => {
  const { d, car } = await usa(scheda(20000), "leggi_scheda", { id: ID });
  assert(car < TETTO_LETTURA * 1.2, String(car));
  assertEquals([...d.sezioni.map((s: { sezione: string }) => s.sezione), ...d.sezioni_non_incluse], SEZIONI);
  for (const s of d.sezioni) assertEquals(s.dati_utente.testo.length, 20000);
  assertStringIncludes(d.nota, "NOT empty");
  const una = await usa(scheda(20000), "leggi_scheda", { id: ID, sezione: d.sezioni_non_incluse[0] });
  assertEquals([una.d.sezioni.length, una.d.sezioni[0].dati_utente.testo.length, una.d.sezioni_non_incluse], [1, 20000, undefined]);
  const normale = await usa(scheda(2000), "leggi_scheda", { id: ID });
  assertEquals([normale.d.sezioni.length, normale.d.sezioni_non_incluse, normale.d.nota], [9, undefined, undefined]);
});

Deno.test("tetto: quantiEntrano: almeno uno anche se da solo supera il tetto; il conto è sui caratteri", () => {
  assertEquals(quantiEntrano([]), 0);
  assertEquals(quantiEntrano(["x".repeat(500)], 100), 1);
  assertEquals(quantiEntrano(["x".repeat(47), "x".repeat(47), "x"], 100), 2);
  assertEquals(quantiEntrano(["x", "x", "x"], 100), 3);
});
