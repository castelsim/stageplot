import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { azzeraCacheSpazi, type Deps, type EsitoScheda, gestisciMcp, ISTRUZIONI, ISTRUZIONI_SPAZI } from "./mcp-server.ts";
import { cercaTipi, cercaTipiEsito, costruisciDocumento } from "./mcp-documento.ts";
import { GUIDA_COORDINATE } from "./mcp-prompt.ts";
import { controllaEvento, type DatiEvento } from "./mcp-punti.ts";
import { inglese } from "./mcp-errori-inglese.ts";

// MCP P2 (25/12/2026): testi che mandano fuori strada (D4-D9, D11, D12, D14).
const CHIAVE = "spk_" + "ab12".repeat(16);
const ID = "5d0c0000-0000-4000-8000-000000000000";
// deno-lint-ignore no-explicit-any
async function rpc(deps: Deps, method: string, params?: unknown): Promise<any> {
  const r = await gestisciMcp(new Request("https://funzioni.example.invalid/functions/v1/mcp", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer " + CHIAVE }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }), deps);
  const t = await r.text();
  const riga = t.split("\n").find((l) => l.startsWith("data:"));
  return JSON.parse(riga ? riga.slice(5) : t).result;
}
function ambiente(esito: unknown = { ok: false, errore: "spazi_spenti" }, spazi = false) {
  azzeraCacheSpazi();
  const scheda = (_c: string, fn: string, args: Record<string, unknown>) => {
    if (fn === "spazio_leggi" && args.p_id === "00000000-0000-0000-0000-000000000000") return Promise.resolve({ ok: false, errore: spazi ? "non_trovato" : "spazi_spenti" } as EsitoScheda);
    return Promise.resolve(esito as EsitoScheda);
  };
  const no = () => Promise.reject(new Error("non atteso"));
  return { adesso: () => new Date(1_800_000_000_000), creaProgetto: no, elenco: no, leggi: no, scheda } as unknown as Deps;
}
const descrizione = async (nome: string) => (await rpc(ambiente(), "tools/list")).tools.find((t: { name: string }) => t.name === nome);

Deno.test("P2-D5: ogni tipo che a rot 0 guarda il fondale oltre ai quattro di sempre è nominato nella guida e nel campo rot (ricavato dal catalogo)", async () => {
  const altri = cercaTipi().filter((t) => t.a_rot_0 === "fondale").map((t) => t.tipo).filter((t) => !["direttore", "podio", "coppiast", "wedge"].includes(t));
  assert(altri.includes("tastiera") && altri.includes("doppiatastiera") && altri.includes("pianoverticale") && altri.includes("spdsx"));
  const rot = (await descrizione("crea_progetto")).inputSchema.properties.elementi.items.properties.rot.description;
  for (const t of altri) {
    assertStringIncludes(GUIDA_COORDINATE, "`" + t + "`");
    assertStringIncludes(rot, t);
  }
  for (const testo of [ISTRUZIONI, ISTRUZIONI_SPAZI]) assertStringIncludes(testo, "keyboards face the backdrop at rot 0");
  for (const n of ["crea_progetto", "controlla_disposizione"]) assertStringIncludes((await descrizione(n)).description, "keyboards face the BACKDROP at rot 0 (`a_rot_0` in tipi_elemento says it for each type");
});

Deno.test("P2-D4: i nomi comuni trovano il tipo giusto, in testa", () => {
  const casi: [string, string][] = [["pianoforte a coda", "grancoda"], ["piano a coda", "grancoda"], ["pedana batteria", "pedana"], ["drum riser", "pedana"], ["praticabile", "pedana"],
    ["microfono voce", "astamic"], ["vocal mic", "astamic"], ["violinista", "vlnpost"], ["host", "moderatore"]];
  for (const [q, tipo] of casi) assert(cercaTipiEsito(q).tipi.slice(0, 3).some((t) => t.tipo === tipo), `${q}: ${cercaTipiEsito(q).tipi.map((t) => t.tipo)}`);
  assert(cercaTipi("microfono voce").some((t) => t.tipo === "wireless"));
});

Deno.test("P2-D4: «PA», «bass», «DJ», «batteria», «mic» in testa come prima", () => {
  assertEquals(cercaTipi("PA").map((t) => t.tipo), ["sub18", "wedge", "sidefill", "topattivo"]);
  assertEquals(cercaTipi("bass").map((t) => t.tipo), ["grancassa", "bassamp", "contrabbasso", "musTromboneBasso", "bassstand", "musContrabbasso", "batteria", "fagotto", "astabassa", "musChitClassica", "gtstand", "gtacustica"]);
  assertEquals(cercaTipi("DJ"), []);
  assertEquals(cercaTipi("batteria")[0].tipo, "batteria");
});

Deno.test("P2-D4: senza esito si propone di riprovare, non si dice che il tipo non esiste", async () => {
  const d = (await descrizione("tipi_elemento")).description;
  assertStringIncludes(d, "`senza_esito` = no match (simpler or English words match more often: `grand piano`, `riser`, `violin`)");
  assert(!/do not exist/.test(d));
});

Deno.test("P2-D6: con errori di disposizione si consiglia cestina_progetto, non il cestino a mano", async () => {
  const no = () => Promise.reject(new Error("no"));
  const deps = { adesso: () => new Date(1_800_000_000_000), elenco: no, leggi: no, creaProgetto: () => Promise.resolve({ ok: true, id: ID, titolo: "x" }) } as unknown as Deps;
  // due persone una sopra l'altra: il controllo trova errori
  const r = await rpc(deps, "tools/call", { name: "crea_progetto", arguments: { titolo: "prova", palco: { w: 600, d: 400 }, elementi: [{ tipo: "cantante", x: 300, y: 200 }, { tipo: "cantante", x: 300, y: 200 }] } });
  assertStringIncludes(r.structuredContent.nota, "move this draft to the Trash with cestina_progetto, then create the project again with crea_progetto");
});

const ev = (sezioni: Record<string, string>, extra: Partial<DatiEvento> = {}): DatiEvento => ({ id: ID, data: null, ora: null, sezioni, scena: null, ...extra } as unknown as DatiEvento);
const OGGI = "2026-12-25";
const punto = (e: ReturnType<typeof controllaEvento>, p: string) => e.punti.find((x) => x.p === p)!;

Deno.test("P2-D7: senza data le domande cominciano con «Per l'evento:», e P15 chiede la data invece di parlare di fonti discordi", () => {
  const c = controllaEvento(ev({}), OGGI, null);
  for (const p of c.punti) if (p.domanda && p.p !== "Palco" && p.p !== "Post") {   // le domande di Palco e Post non portano la data
    assert(!/Per il la|Per il evento/.test(p.domanda.testo), p.domanda.testo);
    assert(p.domanda.testo.startsWith("Per l'evento:"), p.domanda.testo);
  }
  const q = punto(c, "P15").domanda!.testo;
  assert(!/discordi/.test(q), q);
  assertStringIncludes(q, "data");
  const d = punto(controllaEvento(ev({}, { date_discordi: { documento: "2026-12-27", scheda: "2026-12-28" } }), OGGI, null), "P15").domanda!.testo;
  assertStringIncludes(d, "Le fonti sono discordi");
  assertStringIncludes(punto(controllaEvento(ev({}, { data: "2026-12-30", ore_discordi: { documento: "18:00", scheda: "19:00" } }), OGGI, null), "P15").domanda!.testo, "Per il 30/12/2026: quali data e ora valgono?");
});

Deno.test("P2-D9: nota su scaletta o organico con gli spazi accesi → si indica modifica_spazio; spenti o su un'altra tabella resta aggiorna_sezione", async () => {
  const esito = { ok: false, errore: "sezione_a_tabella" };
  for (const sezione of ["scaletta", "organico"]) {
    const r = await rpc(ambiente(esito, true), "tools/call", { name: "aggiungi_nota", arguments: { id: ID, testo: "prova", sezione } });
    assertStringIncludes(r.content[0].text, "modifica_spazio");
    assert(!r.content[0].text.includes("aggiorna_sezione"));
  }
  for (const [spazi, sezione] of [[false, "scaletta"], [true, "mixerini"]] as const) {
    const r = await rpc(ambiente(esito, spazi), "tools/call", { name: "aggiungi_nota", arguments: { id: ID, testo: "prova", sezione } });
    assertStringIncludes(r.content[0].text, "aggiorna_sezione");
  }
});

Deno.test("P2-D8: le righe d'errore dell'SQL escono in inglese (le intestazioni delle colonne restano quelle fisse)", async () => {
  const casi: [string, string][] = [
    ["riga 1: deve cominciare e finire con |", "row 1: must start and end with |"],
    ["riga 1: intestazione attesa «| N° | Titolo |»", "row 1: expected header «| N° | Titolo |»"],
    ["riga 2: serve la riga dei trattini (|---|---|…) con lo stesso numero di colonne", "row 2: the dashes row (|---|---|…) with the same number of columns is required"],
    ["riga 3: attese 4 colonne, trovate 3", "row 3: expected 4 columns, found 3"],
    ["tabella: oltre 200 righe", "table: more than 200 rows"],
    ["testo: oltre 20000 caratteri", "text: more than 20000 characters"],
    ["nota: vuota", "note: empty"],
    ["cambia: id s9 non trovato", "change (cambia): id s9 not found"],
    ["sposta: «dopo» s4: id non trovato", "move (sposta): «dopo» s4: id not found"],
    ["qualcosa di sconosciuto", "qualcosa di sconosciuto"],
  ];
  for (const [it, en] of casi) assertEquals(inglese(it), en);
  const r = await rpc(ambiente({ ok: false, errore: "forma_non_valida", elenco: ["riga 1: deve cominciare e finire con |"] }), "tools/call", { name: "aggiorna_sezione", arguments: { id: ID, sezione: "scaletta", testo: "x", versione: 1 } });
  assertStringIncludes(r.content[0].text, "row 1: must start and end with |");
});

Deno.test("P2-D11: una data lunga in `dal`/`al` riceve l'errore gentile, non quello del validatore", async () => {
  const r = await rpc(ambiente(), "tools/call", { name: "elenco_progetti", arguments: { dal: "30 dicembre 2026" } });
  assertStringIncludes(r.content[0].text, "Invalid `dal`: use a real date as DD/MM/YYYY or YYYY-MM-DD.");
});

Deno.test("P2-D12: un palco scritto in metri riceve il suggerimento dei centimetri", () => {
  const r = costruisciDocumento({ titolo: "x", palco: { w: 8, d: 6 }, elementi: [] });
  assert(!r.ok);
  assertStringIncludes(r.dettagli!.join(" "), "the size is in centimetres: 8 m = 800");
  const g = costruisciDocumento({ titolo: "x", palco: { w: 100, d: 600 }, elementi: [] });
  assert(!g.ok && !g.dettagli!.join(" ").includes("8 m = 800"));
});
