import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { z } from "npm:zod@4.6.7";
import { type ArgomentiEventi, type Deps, type EsitoEventi, type EsitoScheda, type FunzioneScheda, gestisciMcp } from "./mcp-server.ts";
import { SCHEMI_USCITA } from "./mcp-schemi.ts";
import SCHEMA_PRECEDENTE from "./fixtures/mcp-output-schema-precedente.json" with { type: "json" };

// C4 (25/12/2026): ricerche e filtri. `cerca_schede` porta `parziale`, `prossimi_eventi` porta `filtro_ignorato` nella sezione: campi NUOVI e FACOLTATIVI.
// Dati inventati (repo pubblico). Le risposte vanno validate anche contro lo schema di uscita PRECEDENTE (fixture di main).
const CHIAVE = "spk_" + "ab12".repeat(16);
const ID = "5d0c0000-0000-4000-8000-000000000000";
const URL_MCP = "https://funzioni.example.invalid/functions/v1/mcp";
const post = (corpo: unknown) => new Request(URL_MCP, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer " + CHIAVE }, body: JSON.stringify(corpo) });
// deno-lint-ignore no-explicit-any
async function leggi(r: Response): Promise<any> {
  const t = await r.text();
  const riga = t.split("\n").find((l) => l.startsWith("data:"));
  return JSON.parse(riga ? riga.slice(5) : t);
}
const chiama = (nome: string, args: Record<string, unknown>) => ({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: nome, arguments: args } });
const base = (): Deps => ({ creaProgetto: () => Promise.reject(new Error("x")), elenco: () => Promise.reject(new Error("x")), leggi: () => Promise.reject(new Error("x")), adesso: () => new Date("2026-12-24T15:40:00+01:00") });
// deno-lint-ignore no-explicit-any
async function usa(deps: Deps, nome: string, args: Record<string, unknown>): Promise<{ errore: boolean; d: any; sc: any }> {
  const j = await leggi(await gestisciMcp(post(chiama(nome, args)), deps));
  const t = j.result.content[0].text as string;
  let d; try { d = JSON.parse(t); } catch { d = { errore: t }; }
  return { errore: !!j.result.isError, d, sc: j.result.structuredContent };
}
const prec = (n: keyof typeof SCHEMA_PRECEDENTE) => z.fromJSONSchema(SCHEMA_PRECEDENTE[n] as never);
const valida = (nome: "cerca_schede" | "prossimi_eventi", sc: unknown) => {
  assert(prec(nome).safeParse(sc).success, "schema PRECEDENTE: " + nome);
  assert(SCHEMI_USCITA[nome].safeParse(sc).success, "schema nuovo: " + nome);
};

function conScheda(r: EsitoScheda) {
  const viste: { fn: FunzioneScheda; args: Record<string, unknown> }[] = [];
  const deps = { ...base(), scheda: (_c: string, fn: FunzioneScheda, args: Record<string, unknown>) => { viste.push({ fn, args }); return Promise.resolve(r); } } as Deps;
  return { deps, viste };
}
const HIT = { id: ID, progetto: "Concerto Alfa", data: "10/01/2027", sezione: "mixerini", estratto: "Piero: canale 1" };

Deno.test("C4 difetto 8: cerca_schede dice `parziale` solo quando il database lo dice e ci sono risultati; le parole passano com'erano; schema precedente valido", async () => {
  const p = await usa(conScheda({ ok: true, parziale: true, risultati: [HIT] }).deps, "cerca_schede", { parole: "mixerini zzzz" });
  assertEquals(p.d.parziale, true);
  assertEquals(p.d.trovati, 1);
  valida("cerca_schede", p.sc);
  const n = await usa(conScheda({ ok: true, risultati: [HIT] }).deps, "cerca_schede", { parole: "mixerini" });
  assertEquals("parziale" in n.d, false, "senza ripiego il campo non c'è");
  valida("cerca_schede", n.sc);
  const v = await usa(conScheda({ ok: true, parziale: true, risultati: [] }).deps, "cerca_schede", { parole: "uno due" });
  assertEquals("parziale" in v.d, false, "zero risultati non è «parziale»");
  const { deps, viste } = conScheda({ ok: true, risultati: [] });
  await usa(deps, "cerca_schede", { parole: "mixerini vocalist" });
  assertEquals(viste[0].args, { p_parole: "mixerini vocalist", p_quante: 10 });
});
Deno.test("C4 difetto 8: «più di 6 parole» e «forma non valida» del database arrivano all'utente con il loro elenco (mai «0 risultati»)", async () => {
  const r = await usa(conScheda({ ok: false, errore: "forma_non_valida", elenco: ["parole: al massimo 6 (cerca meno parole)"] }).deps, "cerca_schede", { parole: "a1 b2 c3 d4 e5 f6 g7" });
  assertEquals(r.errore, true);
  assertStringIncludes(JSON.stringify(r.d), "al massimo 6");
});
Deno.test("C4 descrizioni: cerca_schede spiega nome della sezione, ripiego e 6 parole; prossimi_eventi spiega il numero e `filtro_ignorato`", async () => {
  const j = await leggi(await gestisciMcp(post({ jsonrpc: "2.0", id: 1, method: "tools/list" }), base()));
  // deno-lint-ignore no-explicit-any
  const d = (n: string) => j.result.tools.find((t: any) => t.name === n).description as string;
  for (const f of ["its name counts too", "parziale: true", "6 words"]) assertStringIncludes(d("cerca_schede"), f);
  // deno-lint-ignore no-explicit-any
  const cerca = j.result.tools.find((t: any) => t.name === "prossimi_eventi").inputSchema.properties.cerca.description as string;
  for (const f of ["a number alone", "filtro_ignorato"]) assertStringIncludes(cerca, f);
});

function conEventi(sezione: Record<string, unknown>) {
  const viste: ArgomentiEventi[] = [];
  const esito: EsitoEventi = { ok: true, altri: 0, eventi: [{ id: ID, titolo: "x", data: "2026-12-27", sezione }] };
  const deps = { ...base(), eventi: (_c: string, a: ArgomentiEventi) => { viste.push(a); return Promise.resolve(esito); } } as Deps;
  return { deps, viste };
}
Deno.test("C4 difetto 7: prossimi_eventi con un numero in `cerca` lo passa intero al database; `filtro_ignorato` esce solo se c'è un filtro; schema precedente valido", async () => {
  const sez = { sezione: "scaletta", nome: "Scaletta", versione: 1, righe: 1, testo: "| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n| 7 | Brano sette | Voce | |" };
  const a = conEventi(sez);
  const r = await usa(a.deps, "prossimi_eventi", { sezione: "scaletta", cerca: "7" });
  assertEquals(a.viste[0].p_cerca, "7");
  assertEquals(r.d.eventi[0].sezione.righe, 1);
  valida("prossimi_eventi", r.sc);
  const b = conEventi({ ...sez, righe: 30, filtro_ignorato: true });
  const i = await usa(b.deps, "prossimi_eventi", { sezione: "scaletta", cerca: "a" });
  assertEquals(i.d.eventi[0].sezione.filtro_ignorato, true, "il filtro scartato si DICE");
  assertEquals(i.d.eventi[0].sezione.filtro_senza_esito, undefined);
  valida("prossimi_eventi", i.sc);
  const s = await usa(b.deps, "prossimi_eventi", { sezione: "scaletta" });
  assertEquals("filtro_ignorato" in s.d.eventi[0].sezione, false, "senza `cerca` nessun «ignorato»");
});
