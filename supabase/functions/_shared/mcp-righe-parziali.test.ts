import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { z } from "npm:zod@4.6.7";
import { type Deps, type EsitoEventi, gestisciMcp } from "./mcp-server.ts";
import { SCHEMI_USCITA } from "./mcp-schemi.ts";
import SCHEMA_PRECEDENTE from "./fixtures/mcp-output-schema-precedente.json" with { type: "json" };

// 28/12/2026: `prossimi_eventi` con `cerca` dava SOLO le righe trovate ma anche la `versione` che autorizza a riscrivere la sezione. Un modello che spostava un orario
// riscriveva la tabella con quella riga sola: le altre sparivano. La `versione` esce solo con il testo intero. Dati inventati (repo pubblico).
const CHIAVE = "spk_" + "ab12".repeat(16);
const ID = "5d0c0000-0000-4000-8000-000000000000";
const TESTA = "| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n";
const post = (corpo: unknown) => new Request("https://funzioni.example.invalid/functions/v1/mcp", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer " + CHIAVE }, body: JSON.stringify(corpo) });
// deno-lint-ignore no-explicit-any
async function rpc(method: string, params: unknown, deps: Deps): Promise<any> {
  const t = await (await gestisciMcp(post({ jsonrpc: "2.0", id: 1, method, params }), deps)).text();
  const riga = t.split("\n").find((l) => l.startsWith("data:"));
  return JSON.parse(riga ? riga.slice(5) : t).result;
}
function ambiente(...sezioni: Record<string, unknown>[]): Deps {
  const no = () => Promise.reject(new Error("x"));
  const esito: EsitoEventi = { ok: true, altri: 0, eventi: sezioni.map((s, i) => ({ id: ID.slice(0, -1) + i, titolo: "x", data: "2026-12-27", sezione: { sezione: "convocazioni", nome: "Convocazioni e orari", versione: 4, ...s } })) };
  return { creaProgetto: no, elenco: no, leggi: no, eventi: () => Promise.resolve(esito), adesso: () => new Date("2026-12-24T15:40:00+01:00") } as Deps;
}
// deno-lint-ignore no-explicit-any
async function sezioni(deps: Deps, args: Record<string, unknown>): Promise<any[]> {
  const r = await rpc("tools/call", { name: "prossimi_eventi", arguments: { sezione: "convocazioni", ...args } }, deps);
  assert(z.fromJSONSchema(SCHEMA_PRECEDENTE.prossimi_eventi as never).safeParse(r.structuredContent).success, "schema PRECEDENTE");
  assert(SCHEMI_USCITA.prossimi_eventi.safeParse(r.structuredContent).success, "schema nuovo");
  return JSON.parse(r.content[0].text).eventi.map((e: { sezione: unknown }) => e.sezione);
}

Deno.test("righe parziali: con `cerca` escono solo le righe trovate, quindi NIENTE `versione`; dice `parziale` e dove sta il testo intero", async () => {
  const [s] = await sezioni(ambiente({ righe: 1, testo: TESTA + "| 16:30 | Prova suono | Band | palco |  |" }), { cerca: "prova suono" });
  assertEquals("versione" in s, false, "la versione autorizza a riscrivere tutta la sezione: con una riga sola non deve uscire");
  assertEquals([s.parziale, s.completa_con, s.righe], [true, "leggi_scheda", 1]);
  assertStringIncludes(s.dati_utente.testo, "Prova suono");
});
Deno.test("righe parziali: un testo tagliato (oltre 3.000 caratteri, o oltre il tetto di tutta la risposta) non porta la `versione`; uno intero sì", async () => {
  const lunga = TESTA + Array.from({ length: 200 }, (_, i) => `| 10:00 | Voce ${i} | Tutti | palco |  |`).join("\n");
  const [a] = await sezioni(ambiente({ testo: lunga }), {});
  assertEquals(["versione" in a, a.troncato, a.parziale, a.completa_con], [false, true, true, "leggi_scheda"]);
  const [b] = await sezioni(ambiente({ testo: TESTA + "| 21:00 | Concerto | Tutti | palco |  |" }), {});
  assertEquals([b.versione, "parziale" in b, "completa_con" in b], [4, false, false]);
  const quattro = await sezioni(ambiente({ testo: lunga }, { testo: lunga }, { testo: lunga }, { testo: lunga }), {});
  assertEquals(quattro.map((s) => "versione" in s), [false, false, false, false]);
});
Deno.test("righe parziali: se il filtro non trova niente o si ignora, il database dà la sezione intera: la `versione` resta", async () => {
  const testo = TESTA + "| 21:00 | Concerto | Tutti | palco |  |";
  const [n] = await sezioni(ambiente({ righe: 1, testo, filtro_senza_esito: true }), { cerca: "oboe" });
  const [i] = await sezioni(ambiente({ righe: 1, testo, filtro_ignorato: true }), { cerca: "a" });
  assertEquals([n.versione, "parziale" in n, i.versione, "parziale" in i], [4, false, 4, false]);
  const [v] = await sezioni(ambiente({ righe: 0, testo: TESTA }), { cerca: "scarico" });
  assertEquals([v.versione, "parziale" in v], [4, false], "sezione senza righe: è già tutta lì");
});
Deno.test("righe parziali: la descrizione dice che la `versione` c'è solo con la sezione intera", async () => {
  const d = (await rpc("tools/list", {}, ambiente())).tools.find((t: { name: string }) => t.name === "prossimi_eventi").description as string;
  assertStringIncludes(d, "`parziale`");
  assertStringIncludes(d, "leggi_scheda");
});
