import { assert, assertEquals } from "jsr:@std/assert@1";
import { codiceMisura, misuraRisposta, rigaMisura, STRUMENTI_MISURATI, strumentoChiamato } from "./mcp-misura.ts";
import { type Deps, gestisciMcp } from "./mcp-server.ts";

// Una riga di misura per `tools/call`: utile a contare gli errori, mai un dato dell'utente. Dati inventati.
const CHIAVE = "spk_" + "ab12".repeat(16);
const ID = "5d0c0000-0000-4000-8000-000000000000";
const SEGRETO = "Titolo riservato 0422 123456";
const post = (metodo: string, params: unknown, cred = CHIAVE) => new Request("https://x.example.invalid/functions/v1/mcp", { method: "POST",
  headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...(cred ? { Authorization: "Bearer " + cred } : {}) }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: metodo, params }) });
const no = () => Promise.reject(new Error("db"));
function ambiente(extra: Partial<Deps> = {}) {
  const righe: string[] = [];
  const deps = { creaProgetto: no, elenco: no, leggi: no, misura: (r: string) => righe.push(r), ...extra } as Deps;
  return { deps, righe };
}
const chiama = async (deps: Deps, name: string, args: unknown, cred = CHIAVE) => { const r = await gestisciMcp(post("tools/call", { name, arguments: args }, cred), deps); return { stato: r.status, testo: await r.text() }; };
const letta = (r: string) => { assert(r.startsWith("mcp-misura ")); return JSON.parse(r.slice(11)); };

Deno.test("misura: una riga per chiamata, con i soli cinque campi e la dimensione vera della risposta", async () => {
  const { deps, righe } = ambiente();
  const r = await chiama(deps, "tipi_elemento", { cerca: SEGRETO });
  assertEquals(righe.length, 1);
  const m = letta(righe[0]);
  assertEquals(Object.keys(m).sort(), ["car", "esito", "ms", "strumento"]);
  assertEquals([m.strumento, m.esito, m.car], ["tipi_elemento", "ok", r.testo.length]);
  assert(Number.isInteger(m.ms) && m.ms >= 0);
});

Deno.test("misura: gli errori degli strumenti (HTTP 200) si contano, con un codice da un elenco chiuso; mai id, argomenti, testi o chiave", async () => {
  const casi: [string, unknown, Partial<Deps>, string][] = [
    ["leggi_progetto", { id: ID }, {}, "servizio"],
    ["leggi_progetto", { id: ID }, { leggi: () => Promise.resolve({ ok: false, errore: "non_trovato" }) }, "non_trovato"],
    ["leggi_progetto", { id: SEGRETO }, {}, "ingresso"],
    ["leggi_scheda", { id: ID, sezione: SEGRETO }, {}, "ingresso"],
    ["crea_progetto", { titolo: SEGRETO, elementi: [{ tipo: SEGRETO, x: 1, y: 1 }] }, {}, "ingresso"],
    ["crea_progetto", {}, {}, "ingresso"],
    ["aggiorna_sezione", { id: ID, sezione: "note", testo: SEGRETO, versione: 1 }, { scheda: () => Promise.resolve({ ok: false, errore: "scrittura_non_permessa" }) }, "permesso"],
    ["aggiorna_sezione", { id: ID, sezione: "note", testo: SEGRETO, versione: 1 }, { scheda: () => Promise.resolve({ ok: false, errore: "versione_cambiata", testo_attuale: SEGRETO }) }, "conflitto"],
    ["elenco_progetti", {}, { elenco: () => Promise.resolve({ ok: false, errore: "troppe_richieste" }) }, "limite"],
    ["elenco_progetti", {}, { elenco: () => Promise.resolve({ ok: false, errore: "chiave_non_valida" }) }, "accesso"],
    [SEGRETO, {}, {}, "ingresso"],
    ["esporta_scheda", { id: ID }, {}, "ingresso"],   // nome di prima (N12_sem_3): risponde senza passare dall'SDK
  ];
  for (const [nome, args, extra, atteso] of casi) {
    const { deps, righe } = ambiente(extra);
    await chiama(deps, nome, args);
    assertEquals(righe.length, 1, nome);
    const m = letta(righe[0]);
    assertEquals([m.esito, m.codice], ["errore", atteso], nome + " " + righe[0]);
    assertEquals(m.strumento, nome === SEGRETO || nome === "esporta_scheda" ? "sconosciuto" : nome);
    for (const vietato of [CHIAVE, ID, "Titolo", "riservato", "0422"]) assert(!righe[0].includes(vietato), vietato);
  }
});

Deno.test("misura: solo le chiamate agli strumenti di chi è entrato; senza `misura` niente cambia", async () => {
  const { deps, righe } = ambiente();
  await (await gestisciMcp(post("tools/list", {}), deps)).text();
  assertEquals((await chiama(deps, "tipi_elemento", {}, "")).stato, 401);
  assertEquals(righe, []);
  const con = await chiama(deps, "tipi_elemento", { cerca: "wedge" });
  const senza = await chiama({ ...deps, misura: undefined }, "tipi_elemento", { cerca: "wedge" });
  assertEquals(con, senza);
});

Deno.test("misura: autenticazione ferma (503) = «servizio»; un log che lancia non tocca la risposta", async () => {
  const utente = { authServer: "https://a.example.invalid", verifica: () => Promise.resolve({ ok: true }), sessioneViva: no, abilitato: () => Promise.resolve(true) } as unknown as Deps["utente"];
  const { deps, righe } = ambiente({ utente });
  assertEquals((await chiama(deps, "tipi_elemento", {}, "aaaa.bbbb.cccc")).stato, 503);
  assertEquals([letta(righe[0]).codice, letta(righe[0]).car], ["servizio", 0]);
  assertEquals((await chiama(ambiente({ misura: () => { throw new Error("log"); } }).deps, "tipi_elemento", {})).stato, 200);
});

Deno.test("misura: ogni strumento pubblicato è fra quelli misurati (altrimenti finirebbe in «sconosciuto»)", async () => {
  const utente = { authServer: "https://a.example.invalid", verifica: () => Promise.resolve({ ok: true }), sessioneViva: () => Promise.resolve(true), abilitato: () => Promise.resolve(true),
    scheda: () => Promise.resolve({ ok: false, errore: "non_trovato" }) } as unknown as Deps["utente"];
  const t = await (await gestisciMcp(post("tools/list", {}, "aaaa.bbbb.cccc"), ambiente({ utente }).deps)).text();
  const riga = t.split("\n").find((l) => l.startsWith("data:"));
  const nomi = JSON.parse(riga ? riga.slice(5) : t).result.tools.map((x: { name: string }) => x.name) as string[];
  assert(nomi.length >= 17);
  for (const n of nomi) assert((STRUMENTI_MISURATI as readonly string[]).includes(n), n);
});

Deno.test("misura: ogni messaggio d'errore scritto nel server ha un codice (niente «altro» nuovi senza accorgersene)", async () => {
  const sorgente = await Deno.readTextFile(new URL("./mcp-server.ts", import.meta.url));
  const messaggi = [...sorgente.matchAll(/errore(?:Con)?\(\s*["`]((?:[^"`\\]|\\.)*)/g)].map((m) => m[1].replaceAll("\\`", "`").replace(/\$\{(?:[^{}]|\{[^}]*\})*\}/g, "1")).filter((m) => m.length > 12);
  assert(messaggi.length > 50, String(messaggi.length));
  const altro = [...new Set(messaggi.filter((m) => codiceMisura(m) === "altro"))];
  assertEquals(altro.filter((m) => !/^(?:This project|Work was added|`|Dedicated spaces|The export is too large|The stage plot history is not active)/.test(m)), []);
});

Deno.test("misura: forme pure (corpo che non è JSON, SSE, metodo diverso)", () => {
  assertEquals(strumentoChiamato("{"), null);
  assertEquals(strumentoChiamato('{"method":"initialize"}'), null);
  assertEquals(misuraRisposta("esporta", "non json", -3), { strumento: "esporta", ms: 0, car: 8, esito: "errore", codice: "altro" });
  assertEquals(misuraRisposta("esporta", 'event: message\ndata: {"result":{"content":[]}}\n\n', 12.6).esito, "ok");
  assertEquals(misuraRisposta("esporta", '{"error":{"code":-32602}}', 1).codice, "ingresso");
  assertEquals(rigaMisura({ strumento: "esporta", esito: "ok", ms: 1, car: 2 }), 'mcp-misura {"strumento":"esporta","esito":"ok","ms":1,"car":2}');
});
