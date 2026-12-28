import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { type Deps, type EsitoEventi, type EsitoLinkVivo, type EsitoScheda, gestisciMcp } from "./mcp-server.ts";

// sic_6 (0145): il permesso «Condivisione». Il controllo vive nel database (errore `condivisione_non_permessa`); qui si prova che il server lo
// traduca in un messaggio chiaro (non un errore generico) in ogni strumento, per la chiave e per il token, e che le azioni libere restino libere.
// Database finto, dati inventati.
const CHIAVE = "spk_" + "ab12".repeat(16);
const TOKEN = "aaaa.bbbb.cccc";
const ID = "5d0c0000-0000-4000-8000-000000000000";
const URL_MCP = "https://funzioni.example.invalid/functions/v1/mcp";
const NO = { ok: false, errore: "condivisione_non_permessa" };
const MSG = "Sharing is not enabled for this connection. Only the user can turn it on, at https://stageplot.it/app/: 'Connect an agent' → 'Connected apps' → 'Sharing' (in Italian: 'Collega un agente' → 'App collegate' → 'Condivisione').";

type Visto = { fn: string; args: unknown };
function ambiente(opz: { link?: (azione: string) => EsitoLinkVivo; scheda?: EsitoScheda; eventi?: EsitoEventi }) {
  const viste: Visto[] = [];
  const link = (_c: string, _id: string, azione: string) => { viste.push({ fn: "link:" + azione, args: null }); return Promise.resolve(opz.link ? opz.link(azione) : NO); };
  const scheda = (_c: string, fn: string, args: Record<string, unknown>) => { viste.push({ fn: "scheda:" + fn, args }); return Promise.resolve(opz.scheda ?? NO); };
  const eventi = (_c: string, args: unknown) => { viste.push({ fn: "eventi", args }); return Promise.resolve(opz.eventi ?? NO); };
  const deps: Deps = {
    creaProgetto: () => Promise.reject(new Error("non atteso")), elenco: () => Promise.reject(new Error("non atteso")), leggi: () => Promise.reject(new Error("non atteso")),
    linkVivo: link as Deps["linkVivo"], scheda: scheda as Deps["scheda"], eventi: eventi as Deps["eventi"],
    render: () => Promise.reject(new Error("il disegno non deve partire senza permesso")),
    utente: {
      authServer: "https://x.example.invalid/auth/v1",
      verifica: () => Promise.resolve({ ok: true, sub: "u", clientId: "c" } as never), sessioneViva: () => Promise.resolve(true), abilitato: () => Promise.resolve(true),
      creaProgetto: () => Promise.reject(new Error("non atteso")), elenco: () => Promise.reject(new Error("non atteso")), leggi: () => Promise.reject(new Error("non atteso")),
      linkVivo: link as never, scheda: scheda as never, eventi: eventi as never,
    },
  };
  return { deps, viste };
}
const post = (nome: string, args: Record<string, unknown>, cred: string) =>
  new Request(URL_MCP, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer " + cred },
    body: JSON.stringify({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: nome, arguments: args } }) });
// deno-lint-ignore no-explicit-any -- messaggio JSON-RPC letto a pezzi dal test
async function usa(deps: Deps, nome: string, args: Record<string, unknown>, cred = CHIAVE): Promise<any> {
  const t = await (await gestisciMcp(post(nome, args, cred), deps)).text();
  const riga = t.split("\n").find((l) => l.startsWith("data:"));
  return JSON.parse(riga ? riga.slice(5) : t).result;
}
/** i `p_telefoni` delle sole chiamate che li portano (la sonda degli spazi della chiave non conta) */
const telefoniChiesti = (v: Visto[]) => v.map((x) => (x.args as Record<string, unknown> | null)?.p_telefoni).filter((x) => x !== undefined);
const testoDi = (r: { content: { text: string }[] }) => r.content[0].text;

for (const cred of [CHIAVE, TOKEN]) {
  const via = cred === CHIAVE ? "chiave" : "token";
  Deno.test(`sic_6 (${via}): link_vivo crea e rigenera senza permesso → messaggio chiaro, non l'errore generico`, async () => {
    for (const azione of ["crea", "rigenera"]) {
      const { deps } = ambiente({});
      const r = await usa(deps, "link_vivo", { id: ID, azione }, cred);
      assertEquals(r.isError, true, azione);
      assertStringIncludes(testoDi(r), MSG);
      assert(!testoDi(r).includes("not available right now"), "non deve sembrare un guasto");
    }
  });
  // N12_sem_3: l'elenco dei link già creati non è più `link_vivo` con `leggi`: sta in `link_vivi` di leggi_progetto, e resta libero da permessi come prima
  Deno.test(`sic_6 (${via}): i link già creati (link_vivi di leggi_progetto) e revoca restano liberi (revocare deve sempre funzionare)`, async () => {
    const { deps, viste } = ambiente({ link: (a) => (a === "leggi" ? { ok: true, link: [{ codice: "aB3dE5gH7jK9", scena: null, creato_il: "2026-12-24T10:00:00Z" }] } : { ok: true, revocati: 1, rimasti: 0 }) });
    const progetto = () => Promise.resolve({ ok: true, id: ID, titolo: "Prova", aggiornato_il: "2026-12-24T10:00:00Z", bloccato: false, attiva: "Vabc", scene: [] });
    deps.leggi = progetto as Deps["leggi"];
    (deps.utente as unknown as { leggi: unknown }).leggi = progetto;
    const l = await usa(deps, "leggi_progetto", { id: ID }, cred);
    assert(!l.isError, "leggi_progetto");
    assertEquals(l.structuredContent.link_vivi, [{ link: "https://mcp.stageplot.it/s/aB3dE5gH7jK9", scena: null, creato_il_roma: "24/12/2026 11:00" }]);
    const v = await usa(deps, "link_vivo", { id: ID, azione: "revoca" }, cred);
    assert(!v.isError, "revoca");
    assertEquals(viste.map((x) => x.fn), ["link:leggi", "link:revoca"]);
  });
  Deno.test(`sic_6 (${via}): con_telefoni true senza permesso = errore chiaro in leggi_scheda, esporta (fogli) e prossimi_eventi (mai mascheramento silenzioso)`, async () => {
    const { deps, viste } = ambiente({});
    for (const [nome, args] of [["leggi_scheda", { id: ID, con_telefoni: true }], ["esporta", { id: ID, documento: "logistica", con_telefoni: true }], ["prossimi_eventi", { con_telefoni: true }]] as [string, Record<string, unknown>][]) {
      const r = await usa(deps, nome, args, cred);
      assertEquals(r.isError, true, nome);
      assertStringIncludes(testoDi(r), MSG);
    }
    // la richiesta di telefoni è partita davvero verso il database (è lui a decidere): niente scorciatoie nel server
    assertEquals(telefoniChiesti(viste), [true, true, true]);
  });
  Deno.test(`sic_6 (${via}): senza con_telefoni le stesse letture non chiedono telefoni e funzionano`, async () => {
    const { deps, viste } = ambiente({ scheda: { ok: true, id: ID, progetto: "Prova", revisione: 1, sezioni: [] }, eventi: { ok: true, eventi: [], altri: 0, senza_data: { totale: 0, recenti: [] } } });
    const a = await usa(deps, "leggi_scheda", { id: ID }, cred);
    const b = await usa(deps, "prossimi_eventi", {}, cred);
    assert(!a.isError && !b.isError, "letture normali");
    assertEquals(telefoniChiesti(viste), [false, false]);
  });
}

Deno.test("sic_6: le descrizioni dicono che serve il permesso (link_vivo e i tre con_telefoni) senza cambiare l'elenco degli strumenti", async () => {
  const { deps } = ambiente({});
  const t = await (await gestisciMcp(new Request(URL_MCP, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer " + CHIAVE }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) }), deps)).text();
  const riga = t.split("\n").find((l) => l.startsWith("data:"));
  const tools = JSON.parse(riga ? riga.slice(5) : t).result.tools as { name: string; description: string; inputSchema: { properties: Record<string, { description?: string }> } }[];
  assertEquals(tools.length, 17, "nessuno strumento in più o in meno");
  assertStringIncludes(tools.find((x) => x.name === "link_vivo")!.description, "Sharing permission");
  for (const n of ["leggi_scheda", "prossimi_eventi", "esporta"]) {
    assertStringIncludes(tools.find((x) => x.name === n)!.inputSchema.properties.con_telefoni.description ?? "", "Sharing permission");
  }
});
