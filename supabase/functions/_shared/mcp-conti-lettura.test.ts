import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { z } from "npm:zod@4.6.7";
import { contiScena } from "./mcp-controlli.ts";
import { type Deps, type EsitoLeggi, gestisciMcp } from "./mcp-server.ts";
import { SCHEMI_USCITA } from "./mcp-schemi.ts";
import SCHEMA_PRECEDENTE from "./fixtures/mcp-output-schema-precedente.json" with { type: "json" };

// 28/12/2026: «quante sedie devo caricare?» — leggi_progetto dava solo gli elementi e due modelli su due contavano 39 sedie invece di 37 (i contrabbassi stanno sullo sgabello).
// Dati inventati (repo pubblico).
const CHIAVE = "spk_" + "ab12".repeat(16);
const ID = "5d0c0000-0000-4000-8000-000000000000";
const ELEMENTI = [
  { id: "i1", tipo: "vlnpost", x: 300, y: 700, rot: 0, w: 150, d: 120, sedia: true, leggio: true, doppia: true, sep: 90 },
  { id: "i2", tipo: "contrabbasso", x: 700, y: 500, rot: 0, w: 100, d: 120, leggio: true },
  { id: "i3", tipo: "flauto", x: 500, y: 400, rot: 0, w: 60, d: 90, sedia: true, leggio: true },
  { id: "i4", tipo: "direttore", x: 500, y: 850, rot: 0, w: 60, d: 60, leggio: true },
  { id: "i5", tipo: "pedana", x: 500, y: 200, rot: 0, w: 300, d: 200, h: 40 },
];
const scena = (id: string, elementi: unknown[], totali?: number) => ({ id, nome: "S", palco: { w: 1000, d: 900 }, elementi, ...(totali ? { elementi_totali: totali } : {}) });
// deno-lint-ignore no-explicit-any
async function usa(scene: unknown[], name: string, args: Record<string, unknown> = {}): Promise<any> {
  const no = () => Promise.reject(new Error("x"));
  const deps = { creaProgetto: no, elenco: no, leggi: () => Promise.resolve({ ok: true, id: ID, titolo: "x", scena_attiva: "V1", scene } as unknown as EsitoLeggi) } as unknown as Deps;
  const r = await gestisciMcp(new Request("https://funzioni.example.invalid/functions/v1/mcp", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer " + CHIAVE }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: { id: ID, ...args } } }) }), deps);
  const t = await r.text(), riga = t.split("\n").find((l) => l.startsWith("data:"));
  const j = JSON.parse(riga ? riga.slice(5) : t).result;
  if (name === "leggi_progetto") {
    assert(SCHEMI_USCITA.leggi_progetto.safeParse(j.structuredContent).success, "schema di oggi");
    assert(z.fromJSONSchema(SCHEMA_PRECEDENTE.leggi_progetto as never).safeParse(j.structuredContent).success, "schema precedente");
  }
  return JSON.parse(j.content[0].text);
}

Deno.test("conti: leggi_progetto dà i totali della scena, gli STESSI di controlla_disposizione", async () => {
  const scene = [scena("V1", ELEMENTI)];
  const c = (await usa(scene, "leggi_progetto")).scene[0].conti;
  assertEquals([c.musicisti, c.direttore, c.sedie, c.sgabelli, c.leggii, c.leggio_direttore, c.pedane, c.elementi], [4, 1, 3, 1, 3, 1, 1, 5]);
  assertEquals(c, Object.fromEntries(Object.entries((await usa(scene, "controlla_disposizione")).conti).filter(([k]) => k in c)));
});
Deno.test("conti: ogni scena letta per intero ha i suoi; quelle in breve no", async () => {
  const scene = [scena("V1", ELEMENTI), scena("V2", ELEMENTI.slice(0, 1))];
  const una = await usa(scene, "leggi_progetto");
  assertEquals([una.scene.length, "conti" in una.altre_scene[0]], [1, false]);
  const tutte = await usa(scene, "leggi_progetto", { tutte: true });
  assertEquals(tutte.scene.map((s: { conti: { sedie: number } }) => s.conti.sedie), [3, 2]);
});
Deno.test("conti: una scena non arrivata intera non ha conti (parziali ingannerebbero); una vuota ha zeri", async () => {
  assertEquals("conti" in (await usa([scena("V1", ELEMENTI, 340)], "leggi_progetto")).scene[0], false);
  assertEquals((await usa([scena("V1", [])], "leggi_progetto")).scene[0].conti.sedie, 0);
  assertEquals(contiScena({ palco: { w: 1000, d: 900 }, items: Array.from({ length: 301 }, () => ({ type: "flauto", x: 1, y: 1 })) as never }), null);
});
Deno.test("conti: il campo è dichiarato nello schema pubblicato", () => {
  const src = JSON.stringify(z.toJSONSchema(SCHEMI_USCITA.leggi_progetto));
  assertStringIncludes(src, "\"conti\"");
});
Deno.test("conti: sedie da orchestra sciolte, poltrone e leggii per tablet hanno la loro voce, solo se ci sono", async () => {
  const e = (tipo: string, i: number, altro = {}) => ({ id: "i" + i, tipo, x: 100 * i, y: 300, rot: 0, w: 44, d: 48, ...altro });
  const c = (await usa([scena("V1", [e("sediaorch", 1), e("sediaorch", 2), e("poltrona", 3), e("cantante", 4, { poltrona: true }), e("leggiotablet", 5), e("sedia", 6)])], "leggi_progetto")).scene[0].conti;
  assertEquals([c.sedie, c.sedie_sciolte_orchestra, c.poltrone, c.leggii, c.leggii_tablet, "sedie_pubblico" in c], [1, 2, 2, 0, 1, false]);
  const d = (await usa([scena("V1", ELEMENTI)], "leggi_progetto")).scene[0].conti;
  assertEquals(["poltrone", "sedie_sciolte_orchestra", "leggii_tablet"].filter((k) => k in d), []);
});
