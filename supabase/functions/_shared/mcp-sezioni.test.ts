import { senzaAggiunti } from "./mcp-n12-compat.ts";
import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import GOLD from "./fixtures/mcp-tools-list-sezioni.json" with { type: "json" };
import SEZIONI_JSON from "./scheda-sezioni.json" with { type: "json" };
import { azzeraCacheSpazi, type Deps, type EsitoScheda, gestisciMcp, SEZIONI_CHIAVI, sezioneCanonica } from "./mcp-server.ts";

// N12_sem_5: le sezioni della scheda stanno in UN posto (`src/scheda-sezioni.js` → `scheda-sezioni.json`). Il server costruisce da lì i testi
// `SEZIONI` e le colonne di aggiorna_sezione: `tools/list` deve restare IDENTICO a prima, byte per byte (golden = sha256 del JSON intero,
// preso dal server di main PRIMA del lotto). Dati inventati.
const CHIAVE = "spk_" + "ab12".repeat(16);
const TOKEN = "aaaa.bbbb.cccc";
const ID_NULLO = "00000000-0000-0000-0000-000000000000";
const URL_MCP = "https://funzioni.example.invalid/functions/v1/mcp";

function ambiente(spazi: boolean): Deps {
  azzeraCacheSpazi();
  const dai = (_c: string, fn: FunzioneScheda, args: Record<string, unknown>): Promise<EsitoScheda> =>
    Promise.resolve(fn === "spazio_leggi" && args.p_id === ID_NULLO ? (spazi ? { ok: false, errore: "non_trovato" } : { ok: false, errore: "spazi_spenti" }) : { ok: false, errore: "non_atteso" });
  return {
    adesso: () => new Date(1_800_000_000_000),
    creaProgetto: () => Promise.reject(new Error("non atteso")), elenco: () => Promise.reject(new Error("non atteso")), leggi: () => Promise.reject(new Error("non atteso")),
    scheda: dai,
    utente: {
      authServer: "https://x.example.invalid/auth/v1",
      verifica: () => Promise.resolve({ ok: true, sub: "u", clientId: "c" } as never), sessioneViva: () => Promise.resolve(true), abilitato: () => Promise.resolve(true),
      creaProgetto: () => Promise.reject(new Error("non atteso")), elenco: () => Promise.reject(new Error("non atteso")), leggi: () => Promise.reject(new Error("non atteso")),
      scheda: dai,
    },
  };
}
type FunzioneScheda = Parameters<NonNullable<Deps["scheda"]>>[1];
const post = (corpo: unknown, cred: string) =>
  new Request(URL_MCP, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer " + cred }, body: JSON.stringify(corpo) });
// deno-lint-ignore no-explicit-any -- messaggio JSON-RPC
async function elenco(spazi: boolean, cred: string): Promise<any[]> {
  const r = await gestisciMcp(post({ jsonrpc: "2.0", id: 2, method: "tools/list" }, cred), ambiente(spazi));
  const t = await r.text();
  const riga = t.split("\n").find((l) => l.startsWith("data:"));
  return JSON.parse(riga ? riga.slice(5) : t).result.tools;
}
async function sha(s: string) {
  const b = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

Deno.test("tools/list è IDENTICO a prima del lotto, byte per byte (chiave e token, spazi spenti e accesi)", async () => {
  const visto: Record<string, { sha256: string; byte: number }> = {};
  for (const [nome, spazi, cred] of [["chiave_spenti", false, CHIAVE], ["token_spenti", false, TOKEN], ["chiave_accesi", true, CHIAVE], ["token_accesi", true, TOKEN]] as const) {
    const t = JSON.stringify(senzaAggiunti(await elenco(spazi, cred)));
    visto[nome] = { sha256: await sha(t), byte: new TextEncoder().encode(t).length };
  }
  assertEquals(visto, GOLD);
});

Deno.test("le sezioni del JSON sono nove, nell'ordine della cartellina, e i testi dello strumento le citano tutte", async () => {
  const chiavi = SEZIONI_JSON.sezioni.map((s) => s.chiave);
  assertEquals(chiavi, ["info", "convocazioni", "organico", "logistica", "pasti", "scaletta", "mixerini", "note", "post_concerto"]);
  const t = await elenco(false, CHIAVE);
  const agg = t.find((x) => x.name === "aggiorna_sezione").description as string;
  for (const s of SEZIONI_JSON.sezioni) {
    assertStringIncludes(agg, "`" + s.chiave + "`");
    if (s.colonne) assertStringIncludes(agg, s.chiave + " `| " + s.colonne.join(" | ") + " |`");
  }
  assert(!agg.includes("undefined"));
});

Deno.test("aggiungi_nota e prossimi_eventi nominano le sezioni giuste (dal JSON, non a mano)", async () => {
  const t = await elenco(false, CHIAVE);
  const nota = t.find((x) => x.name === "aggiungi_nota").description as string;
  const libere = SEZIONI_JSON.sezioni.filter((s) => s.accettaNote && s.chiave !== "note").map((s) => "`" + s.chiave + "`").join(", ");
  assertStringIncludes(nota, "also allowed " + libere + "; not the table sections");
  const prossimi = t.find((x) => x.name === "prossimi_eventi").description as string;
  for (const s of SEZIONI_JSON.sezioni) assertStringIncludes(prossimi, s.chiave);
  // le sezioni a tabella e solo quelle non accettano note
  for (const s of SEZIONI_JSON.sezioni) assertEquals(s.accettaNote, !("colonne" in s), s.chiave);
});

Deno.test("le chiavi che il server riconosce (e i nomi italiani) sono quelle del JSON", () => {
  assertEquals([...SEZIONI_CHIAVI], SEZIONI_JSON.sezioni.map((s) => s.chiave));
  for (const s of SEZIONI_JSON.sezioni) { assertEquals(sezioneCanonica(s.chiave), s.chiave); assertEquals(sezioneCanonica(s.nome), s.chiave, s.nome); }
});
