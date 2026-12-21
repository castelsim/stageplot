import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { type Deps, type EsitoRpc, gestisciMcp, MAX_CORPO } from "./mcp-server.ts";

// Server MCP: protocollo, errori, limiti e validazione, con il database finto. Dati inventati.
const CHIAVE = "spk_" + "ab12".repeat(16);
const ID = "5d0c0000-0000-4000-8000-000000000000";
const URL_MCP = "https://funzioni.example.invalid/functions/v1/mcp";

type Chiamata = { chiave: string; titolo: string; documento: Record<string, unknown> };
function finto(rpc: EsitoRpc | (() => Promise<EsitoRpc>) = { ok: true, id: ID, titolo: "Prova", aggiornato_il: "2026-12-21T10:00:00Z" }) {
  const chiamate: Chiamata[] = [], log: string[] = [];
  const deps: Deps = {
    creaProgetto: (chiave, titolo, documento) => {
      chiamate.push({ chiave, titolo, documento: documento as Record<string, unknown> });
      return typeof rpc === "function" ? rpc() : Promise.resolve(rpc);
    },
    log: (r) => log.push(r),
  };
  return { deps, chiamate, log };
}
const intest = (extra: Record<string, string> = {}, chiave: string | null = CHIAVE) => ({
  "Content-Type": "application/json", Accept: "application/json, text/event-stream",
  ...(chiave ? { Authorization: "Bearer " + chiave } : {}), ...extra,
});
const post = (corpo: unknown, h: Record<string, string> = {}, chiave: string | null = CHIAVE) =>
  new Request(URL_MCP, { method: "POST", headers: intest(h, chiave), body: typeof corpo === "string" ? corpo : JSON.stringify(corpo) });
// La risposta può essere JSON o SSE (`data: {...}`): si legge il primo messaggio JSON-RPC in ogni caso.
// deno-lint-ignore no-explicit-any -- messaggio JSON-RPC letto a pezzi dal test
async function leggi(r: Response): Promise<any> {
  const t = await r.text();
  const riga = t.split("\n").find((l) => l.startsWith("data:"));
  return JSON.parse(riga ? riga.slice(5) : t);
}
const chiama = (nome: string, args: Record<string, unknown>, id = 7) =>
  ({ jsonrpc: "2.0", id, method: "tools/call", params: { name: nome, arguments: args } });
const BUSTA_2026 = { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientCapabilities": {}, "io.modelcontextprotocol/clientInfo": { name: "prova", version: "1" } };

// ─────────────────────────────────────────────────────────────────────────────────────────── protocollo
Deno.test("versione precedente (2025-11-25): initialize e tools/list rispondono, senza sessione", async () => {
  const { deps } = finto();
  const ini = await gestisciMcp(post({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "prova", version: "1" } } }), deps);
  assertEquals(ini.status, 200);
  assertEquals(ini.headers.get("mcp-session-id"), null, "nessuna sessione");
  const j = await leggi(ini);
  assertEquals(j.result.serverInfo.name, "stageplot");
  const lista = await gestisciMcp(post({ jsonrpc: "2.0", id: 2, method: "tools/list" }, { "MCP-Protocol-Version": "2025-11-25" }), deps);
  assertEquals(lista.status, 200);
  assertEquals(lista.headers.get("mcp-session-id"), null);
  const nomi = (await leggi(lista)).result.tools.map((t: { name: string }) => t.name).sort();
  assertEquals(nomi, ["crea_progetto", "tipi_elemento"]);
});

Deno.test("versione 2026-07-28: tools/list e tools/call senza initialize né sessione", async () => {
  const { deps, chiamate } = finto();
  const h = { "MCP-Protocol-Version": "2026-07-28", "Mcp-Method": "tools/list" };
  const l = await gestisciMcp(post({ jsonrpc: "2.0", id: 3, method: "tools/list", params: { _meta: BUSTA_2026 } }, h), deps);
  assertEquals(l.status, 200, await l.clone().text());
  assertEquals(l.headers.get("mcp-session-id"), null);
  assertEquals((await leggi(l)).result.tools.length, 2);
  const c = await gestisciMcp(post({ ...chiama("tipi_elemento", { cerca: "violoncello" }), params: { name: "tipi_elemento", arguments: { cerca: "violoncello" }, _meta: BUSTA_2026 } },
    { "MCP-Protocol-Version": "2026-07-28", "Mcp-Method": "tools/call", "Mcp-Name": "tipi_elemento" }), deps);
  assertEquals(c.status, 200, await c.clone().text());
  assertStringIncludes((await leggi(c)).result.content[0].text, "violoncello");
  assertEquals(chiamate.length, 0, "tipi_elemento non tocca il database");
});

Deno.test("GET, DELETE e altri metodi: 405 con Allow, anche con la chiave giusta", async () => {
  const { deps } = finto();
  for (const metodo of ["GET", "DELETE", "PUT", "PATCH"]) {
    const r = await gestisciMcp(new Request(URL_MCP, { method: metodo, headers: intest() }), deps);
    assertEquals(r.status, 405, metodo);
    assertStringIncludes(r.headers.get("allow") ?? "", "POST");
    await r.body?.cancel();
  }
});

Deno.test("Origin: sconosciuta → 403 (anche con chiave giusta); ammessa → CORS; OPTIONS risponde 204 solo alle origini ammesse", async () => {
  const { deps } = finto();
  const cattiva = await gestisciMcp(post({ jsonrpc: "2.0", id: 1, method: "tools/list" }, { Origin: "https://sito-cattivo.example.invalid" }), deps);
  assertEquals(cattiva.status, 403);
  await cattiva.body?.cancel();
  const buona = await gestisciMcp(post({ jsonrpc: "2.0", id: 1, method: "tools/list" }, { Origin: "https://claude.ai" }), deps);
  assertEquals(buona.status, 200);
  assertEquals(buona.headers.get("access-control-allow-origin"), "https://claude.ai");
  await buona.body?.cancel();
  const pre = await gestisciMcp(new Request(URL_MCP, { method: "OPTIONS", headers: { Origin: "https://claude.ai", "Access-Control-Request-Method": "POST" } }), deps);
  assertEquals(pre.status, 204);
  assertStringIncludes(pre.headers.get("access-control-allow-headers") ?? "", "authorization");
  const pre2 = await gestisciMcp(new Request(URL_MCP, { method: "OPTIONS", headers: { Origin: "https://sito-cattivo.example.invalid" } }), deps);
  assertEquals(pre2.status, 403);
  await pre2.body?.cancel();
});

// ─────────────────────────────────────────────────────────────────────────────────────────── autenticazione e limiti
Deno.test("senza chiave o con una chiave di forma sbagliata: 401 con WWW-Authenticate, il database non è toccato", async () => {
  for (const chiave of [null, "x", "spk_corta", "spk_" + "G".repeat(64), "spk_" + "a".repeat(63), "ABC_" + "a".repeat(64), "spk_" + "a".repeat(65)]) {
    const { deps, chiamate } = finto();
    const r = await gestisciMcp(post(chiama("crea_progetto", { titolo: "x" }), {}, chiave), deps);
    assertEquals(r.status, 401, String(chiave));
    assertEquals(r.headers.get("www-authenticate"), "Bearer");
    assertEquals(chiamate.length, 0);
    await r.body?.cancel();
  }
  const { deps } = finto();
  const senzaSchema = await gestisciMcp(new Request(URL_MCP, { method: "POST", headers: { ...intest({}, null), Authorization: CHIAVE }, body: "{}" }), deps);
  assertEquals(senzaSchema.status, 401);
  await senzaSchema.body?.cancel();
});

Deno.test("corpo oltre 256 KB: 413, e il corpo è letto fino in fondo PRIMA di rispondere (anche con la chiave sbagliata → 401)", async () => {
  const pezzo = new Uint8Array(64 * 1024).fill(97);
  for (const [chiave, atteso] of [[CHIAVE, 413], ["spk_sbagliata", 401]] as const) {
    let letti = 0;
    const totale = 10;   // 640 KB
    const corpo = new ReadableStream<Uint8Array>({
      pull(c) { if (letti >= totale) { c.close(); return; } letti++; c.enqueue(pezzo); },
    });
    const { deps, chiamate } = finto();
    const req = new Request(URL_MCP, { method: "POST", headers: intest({}, chiave), body: corpo, duplex: "half" } as RequestInit);
    const r = await gestisciMcp(req, deps);
    assertEquals(r.status, atteso);
    assertEquals(letti, totale, "il corpo va consumato per intero prima della risposta");
    assertEquals(chiamate.length, 0);
    await r.body?.cancel();
  }
  assertEquals(MAX_CORPO, 256 * 1024);
});

Deno.test("corpo appena sotto il tetto: passa (non rifiutato dal limite)", async () => {
  const { deps } = finto();
  const r = await gestisciMcp(post({ jsonrpc: "2.0", id: 1, method: "tools/list", params: { _meta: { riempi: "x".repeat(200 * 1024) } } }), deps);
  assert(r.status !== 413, String(r.status));
  await r.body?.cancel();
});

Deno.test("JSON rotto o metodo sconosciuto: errore del protocollo, mai 500, il database non è toccato", async () => {
  const { deps, chiamate } = finto();
  const rotto = await gestisciMcp(post("{non json"), deps);
  assert(rotto.status >= 400 && rotto.status < 500, String(rotto.status));
  await rotto.body?.cancel();
  const strano = await gestisciMcp(post({ jsonrpc: "2.0", id: 9, method: "non/esiste" }), deps);
  assert(strano.status < 500, String(strano.status));
  await strano.body?.cancel();
  assertEquals(chiamate.length, 0);
});

Deno.test("il database rifiuta la chiave → 401; limite di frequenza → 429 con Retry-After; nient'altro cambia", async () => {
  const a = finto({ ok: false, errore: "chiave_non_valida" });
  const r1 = await gestisciMcp(post(chiama("crea_progetto", { titolo: "x" })), a.deps);
  assertEquals(r1.status, 401);
  assertEquals(r1.headers.get("www-authenticate"), "Bearer");
  await r1.body?.cancel();
  const b = finto({ ok: false, errore: "troppe_richieste" });
  const r2 = await gestisciMcp(post(chiama("crea_progetto", { titolo: "x" })), b.deps);
  assertEquals(r2.status, 429);
  assertEquals(r2.headers.get("retry-after"), "60");
  await r2.body?.cancel();
});

// ─────────────────────────────────────────────────────────────────────────────────────────── strumenti
Deno.test("tipi_elemento: elenco completo e ricerca; le chiavi sono quelle del catalogo", async () => {
  const { deps } = finto();
  const tutti = JSON.parse((await leggi(await gestisciMcp(post(chiama("tipi_elemento", {})), deps))).result.content[0].text);
  assert(tutti.totale >= 90);
  const cerca = JSON.parse((await leggi(await gestisciMcp(post(chiama("tipi_elemento", { cerca: "violino" })), deps))).result.content[0].text);
  assert(cerca.tipi.some((t: { tipo: string }) => t.tipo === "vlnpost"));
  const nulla = JSON.parse((await leggi(await gestisciMcp(post(chiama("tipi_elemento", { cerca: "zzzz-niente" })), deps))).result.content[0].text);
  assertEquals(nulla.totale, 0);
});

Deno.test("crea_progetto: costruisce il documento, lo passa al database con la chiave e risponde con id e link diretto", async () => {
  const { deps, chiamate } = finto();
  const r = await gestisciMcp(post(chiama("crea_progetto", {
    titolo: "Prova MCP", palco: { w: 1000, d: 800 },
    elementi: [{ tipo: "vlnpost", x: 400, y: 300, rot: 180, leggio: true }, { tipo: "violoncello", x: 700, y: 300, rot: 180, etichetta: "Cello" }],
  })), deps);
  assertEquals(r.status, 200);
  const res = (await leggi(r)).result;
  assert(!res.isError, JSON.stringify(res));
  const out = JSON.parse(res.content[0].text);
  assertEquals(out.id, ID);
  assertEquals(out.link, "https://stageplot.it/app/?p=" + ID);
  assertEquals(out.elementi_creati, 2);
  assert(!out.link.includes("google.com/url"));
  assertEquals(chiamate.length, 1);
  assertEquals(chiamate[0].chiave, CHIAVE);
  assertEquals(chiamate[0].titolo, "Prova MCP");
  const doc = chiamate[0].documento as { _doc: number; variants: { state: { items: { type: string }[]; _generatore: string } }[] };
  assertEquals([doc._doc, doc.variants[0].state._generatore, doc.variants[0].state.items.map((i) => i.type)], [1, "mcp", ["vlnpost", "violoncello"]]);
});

Deno.test("crea_progetto: richieste sbagliate → errore dello strumento con i dettagli, nessuna chiamata al database", async () => {
  const casi: Record<string, unknown>[] = [
    { titolo: "" }, { titolo: "x", elementi: [{ tipo: "non-esiste", x: 1, y: 1 }] },
    { titolo: "x", palco: { w: 1000, d: 800 }, elementi: [{ tipo: "vlnpost", x: 5000, y: 1 }] },
    { titolo: "x", elementi: Array.from({ length: 301 }, () => ({ tipo: "vlnpost", x: 1, y: 1 })) },
    { elementi: [] }, { titolo: 5 },
  ];
  for (const c of casi) {
    const { deps, chiamate } = finto();
    const r = await gestisciMcp(post(chiama("crea_progetto", c)), deps);
    assertEquals(r.status, 200);
    const j = await leggi(r);
    assert(j.result?.isError === true || j.error, "atteso errore: " + JSON.stringify(j).slice(0, 200));
    assertEquals(chiamate.length, 0, JSON.stringify(c).slice(0, 80));
  }
});

Deno.test("crea_progetto: errori del database tradotti, nessuna chiave nei messaggi, nei log o nelle risposte", async () => {
  const spia: string[] = [];
  const orig = { log: console.log, error: console.error, warn: console.warn, info: console.info };
  console.log = console.error = console.warn = console.info = (...a: unknown[]) => { spia.push(a.map(String).join(" ")); };
  try {
    for (const rpc of [{ ok: false, errore: "troppi_progetti" }, { ok: false, errore: "documento_non_valido" }, { ok: false }, () => Promise.reject(new Error("rpc " + CHIAVE))] as (EsitoRpc | (() => Promise<EsitoRpc>))[]) {
      const { deps, log } = finto(rpc);
      const r = await gestisciMcp(post(chiama("crea_progetto", { titolo: "x" })), deps);
      const t = await r.clone().text();
      assertEquals(r.status, 200);
      assertEquals((await leggi(r)).result.isError, true, t);
      assert(!t.includes(CHIAVE), "la chiave non deve comparire nella risposta");
      assert(!log.join("\n").includes(CHIAVE), "né nel log della funzione");
    }
  } finally { Object.assign(console, orig); }
  assert(!spia.join("\n").includes(CHIAVE), "né nella console");
});

Deno.test("l'intestazione Authorization non arriva all'SDK e non compare mai in una risposta", async () => {
  const { deps } = finto();
  const r = await gestisciMcp(post(chiama("tipi_elemento", {})), deps);
  const intestazioni = JSON.stringify([...r.headers.entries()]);
  assert(!intestazioni.includes(CHIAVE) && !(await r.text()).includes(CHIAVE));
});
