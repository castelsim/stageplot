import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { type ArgomentiEventi, type Deps, type EsitoEventi, type EsitoScheda, type FunzioneScheda, gestisciMcp, SEZIONI_ALIAS, SEZIONI_CHIAVI, sezioneCanonica } from "./mcp-server.ts";

// N11 usa 1: sezioni con sinonimi, errore giusto per la sezione sconosciuta, `versione` in prossimi_eventi, descrizione di `giorni`. Dati inventati.
const CHIAVE = "spk_" + "ab12".repeat(16);
const ID = "5d0c0000-0000-4000-8000-000000000000";
const URL_MCP = "https://funzioni.example.invalid/functions/v1/mcp";

const sch: { fn: FunzioneScheda; args: Record<string, unknown> }[] = [];
const ev: ArgomentiEventi[] = [];
function ambiente(rs: EsitoScheda, re: EsitoEventi = { ok: true, eventi: [], altri: 0, senza_data: { totale: 0, recenti: [] } }): Deps {
  sch.length = 0; ev.length = 0;
  return {
    creaProgetto: () => Promise.reject(new Error("non atteso")), elenco: () => Promise.reject(new Error("non atteso")), leggi: () => Promise.reject(new Error("non atteso")),
    scheda: (_c, fn, args) => {
      if (fn === "spazio_leggi") return Promise.resolve({ ok: false, errore: "spazi_spenti" });   // la sonda dell'interruttore (N8-2): non è una chiamata dello strumento
      sch.push({ fn, args }); return Promise.resolve(rs);
    },
    eventi: (_c, a) => { ev.push(a); return Promise.resolve(re); },
    adesso: () => new Date("2026-12-24T15:40:00+01:00"),
  };
}
const post = (corpo: unknown) => new Request(URL_MCP, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer " + CHIAVE }, body: JSON.stringify(corpo) });
// deno-lint-ignore no-explicit-any
async function leggiRisposta(r: Response): Promise<any> {
  const t = await r.text();
  const riga = t.split("\n").find((l) => l.startsWith("data:"));
  return JSON.parse(riga ? riga.slice(5) : t);
}
async function usa(deps: Deps, nome: string, args: Record<string, unknown>) {
  const j = await leggiRisposta(await gestisciMcp(post({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: nome, arguments: args } }), deps));
  const t = j.result?.content?.[0]?.text as string ?? "";
  let d; try { d = JSON.parse(t); } catch { d = { errore: t }; }
  return { errore: !!j.result?.isError, d, testo: t };
}
const OK_LEGGI: EsitoScheda = { ok: true, id: ID, revisione: 1, sezioni: [{ sezione: "pasti", nome: "Pasti", versione: 2, testo: "Pranzo alle 13" }] };
const OK_CRONO: EsitoScheda = { ok: true, revisione_attuale: 1, revisioni: [] };

Deno.test("N11 B2: ogni sinonimo → una sola chiave; la mappa non esce dalle nove", () => {
  const attese: Record<string, string[]> = {
    pasti: ["cibo", "cibo_dell_orchestra", "Cibo dell'orchestra", "mangiare", "pranzo", "cena", "catering"],
    organico: ["formazione", "musicisti", "line-up", "lineup", "line_up", "chi_suona", "Chi suona"],
    scaletta: ["setlist", "brani", "scaletta_brani"],
    mixerini: ["ascolti", "in-ear", "in_ear", "aviom"],
    convocazioni: ["convocazione", "orario", "orari", "Convocazioni e orari"],
  };
  for (const [chiave, nomi] of Object.entries(attese)) for (const n of nomi) assertEquals(sezioneCanonica(n), chiave, n);
  for (const c of SEZIONI_CHIAVI) assertEquals(sezioneCanonica(c), c);
  assertEquals(sezioneCanonica("Info evento"), "info");
  assertEquals(sezioneCanonica("Post-concerto"), "post_concerto");
  assertEquals(sezioneCanonica("boh"), null);
  assertEquals(sezioneCanonica(""), null);
  for (const [alias, chiave] of Object.entries(SEZIONI_ALIAS)) {
    assert((SEZIONI_CHIAVI as readonly string[]).includes(chiave), alias + " punta fuori dalle nove");
    assert(!(SEZIONI_CHIAVI as readonly string[]).includes(alias), alias + " è anche una chiave: ambiguo");
  }
});

Deno.test("N11 B1/B2: «cibo» su leggi_scheda (anche con `cronologia`), prossimi_eventi arriva alla RPC come `pasti`", async () => {
  const d = ambiente(OK_LEGGI);
  assertEquals((await usa(d, "leggi_scheda", { id: ID, sezione: "cibo" })).errore, false);
  assertEquals(sch[0].args.p_sezione, "pasti");
  const c = ambiente(OK_CRONO);
  assertEquals((await usa(c, "leggi_scheda", { id: ID, sezione: "Cibo", cronologia: true })).errore, false);
  assertEquals(sch[0].args.p_sezione, "pasti");
  const e = ambiente(OK_LEGGI);
  assertEquals((await usa(e, "prossimi_eventi", { sezione: "cibo" })).errore, false);
  assertEquals(ev[0].p_sezione, "pasti");
  const n = ambiente({ ok: true, sezione: "pasti", versione: 3, revisione: 4, aggiunta_il: "x" });
  await usa(n, "aggiungi_nota", { id: ID, testo: "ciao", sezione: "pranzo" });
  assertEquals(sch[0].args.p_sezione, "pasti");
});

Deno.test("N11 B1: sezione sconosciuta = errore proprio con l'elenco, MAI «nothing was written» nelle letture; la RPC non parte", async () => {
  for (const [nome, args] of [["leggi_scheda", { id: ID, sezione: "boh" }], ["leggi_scheda", { id: ID, sezione: "boh", cronologia: true }], ["prossimi_eventi", { sezione: "boh" }], ["ripristina_scheda", { id: ID, revisione: 1, sezione: "boh" }]] as [string, Record<string, unknown>][]) {
    const deps = ambiente(OK_LEGGI);
    const r = await usa(deps, nome, args);
    assertEquals(r.errore, true, nome);
    assertEquals(r.d.codice, "sezione_sconosciuta", nome);
    assertStringIncludes(r.d.errore, 'Unknown section "boh": use one of info, convocazioni, organico, logistica, pasti, scaletta, mixerini, note, post_concerto');
    if (nome !== "ripristina_scheda") assert(!r.testo.includes("nothing was written"), nome + ": messaggio delle scritture in una lettura");
    assertEquals(sch.length + ev.length, 0, nome + ": la RPC non doveva partire");
  }
  const w = ambiente(OK_LEGGI);
  const r = await usa(w, "aggiorna_sezione", { id: ID, sezione: "boh", testo: "x", versione: 1 });
  assertEquals(r.d.codice, "sezione_sconosciuta");
  assertEquals(sch.length, 0);
});

Deno.test("N11 B1: aggiorna_sezione con sezione valida e testo rifiutato → il messaggio delle scritture resta", async () => {
  const deps = ambiente({ ok: false, errore: "forma_non_valida", elenco: ["riga 1: intestazione attesa"] });
  const r = await usa(deps, "aggiorna_sezione", { id: ID, sezione: "cibo", testo: "x", versione: 1 });
  assertEquals(r.errore, true);
  assertStringIncludes(r.d.errore, "The text was not accepted: nothing was written.");
  assertEquals(sch[0].args.p_sezione, "pasti");
});

Deno.test("N11 B3: prossimi_eventi con `sezione` restituisce `versione` (numero); senza `sezione` non la mette", async () => {
  const evento = { id: ID, titolo: "Serata di prova", data: "2026-12-27", sezione: { sezione: "convocazioni", nome: "Convocazioni", versione: 7, righe: 1, testo: "| Ora | Cosa |\n|---|---|\n| 16:00 | Soundcheck |" } };
  const con = await usa(ambiente(OK_LEGGI, { ok: true, eventi: [evento], altri: 0, senza_data: { totale: 0, recenti: [] } }), "prossimi_eventi", { sezione: "orari", giorni: 4 });
  assertEquals(con.errore, false);
  assertEquals(con.d.eventi[0].sezione.versione, 7);
  assertEquals(typeof con.d.eventi[0].sezione.versione, "number");
  const { sezione: _s, ...senzaSez } = evento;
  const senza = await usa(ambiente(OK_LEGGI, { ok: true, eventi: [senzaSez], altri: 0, senza_data: { totale: 0, recenti: [] } }), "prossimi_eventi", {});
  assertEquals(senza.d.eventi[0].sezione, undefined);
  assert(!senza.testo.includes("versione"));
});

Deno.test("N11 B3/B4: le descrizioni dicono cosa fare con `versione` e che `giorni` conta oggi compreso", async () => {
  const deps = ambiente(OK_LEGGI);
  const j = await leggiRisposta(await gestisciMcp(post({ jsonrpc: "2.0", id: 1, method: "tools/list" }), deps));
  // deno-lint-ignore no-explicit-any
  const t = j.result.tools.find((x: any) => x.name === "prossimi_eventi");
  assertStringIncludes(JSON.stringify(t.inputSchema.properties.giorni), "including today");
  assertStringIncludes(t.description, "goes to aggiorna_sezione");
});
