import { assert, assertEquals } from "jsr:@std/assert@1";
import { type Deps, gestisciMcp } from "./mcp-server.ts";
import { CATALOGO, cercaSoloLettura, cercaTipi, cercaTipiEsito, MESTIERI } from "./mcp-documento.ts";

// 28/12/2026: «metti un bassista», «un violoncellista», «casse per la sala»: tipi_elemento non li trovava o metteva in testa la grancassa.
const primo = (q: string) => cercaTipi(q)[0]?.tipo;

Deno.test("tipi_elemento: chi suona trova lo strumento con il musicista, in testa (italiano, inglese, plurale)", () => {
  const casi: [string, string][] = [["bassista", "bassstand"], ["bassist", "bassstand"], ["bass player", "bassstand"], ["bass guitar", "bassstand"], ["chitarrista", "gtstand"], ["guitarist", "gtstand"], ["guitar players", "gtstand"],
    ["batterista", "batteria"], ["drummer", "batteria"], ["drums", "batteria"], ["violinista", "vlnpost"], ["violin player", "vlnpost"], ["violinisti", "vlnpost"], ["violoncellisti", "violoncello"], ["trombettisti", "tromba"], ["violista", "violapost"], ["violoncellista", "violoncello"], ["cellist", "violoncello"],
    ["contrabbassista", "contrabbasso"], ["trombettista", "tromba"], ["trumpet player", "tromba"], ["trombonista", "trombone"], ["cornista", "corno"], ["flautista", "flauto"], ["flutist", "flauto"], ["oboista", "oboe"], ["clarinettista", "clarinetto"],
    ["sassofonista", "saxalto"], ["sax player", "saxalto"], ["arpista", "arpa"], ["tastierista", "tastiera"], ["keyboardist", "tastiera"], ["percussionisti", "percussioni"], ["presenter", "relatore"], ["cantante", "cantante"], ["singer", "cantante"]];
  for (const [q, tipo] of casi) assertEquals(primo(q), tipo, q);
});
Deno.test("tipi_elemento: ogni mestiere porta a un tipo che esiste, e i risultati di prima restano tutti", () => {
  for (const [frase, tipi] of Object.entries(MESTIERI)) for (const t of tipi) assert(t in CATALOGO, `${frase}: ${t}`);
  const b = cercaTipi("bassist").map((t) => t.tipo);
  assert(b.includes("contrabbasso") && b.includes("bassamp"));
  assertEquals(new Set(b).size, b.length, "nessun doppione");
});
Deno.test("tipi_elemento: articoli e preposizioni si saltano solo se la frase intera non trova niente", () => {
  assertEquals(primo("una spia"), "wedge");
  assertEquals(primo("un leggio"), "leggio");
  assertEquals(cercaTipi("piano a coda").map((t) => t.tipo), ["grancoda"], "la frase intera basta: «a» resta");
  assertEquals(primo("un violoncellista"), "violoncello");
  assertEquals(cercaTipi("per la"), []);
  assert(cercaSoloLettura("un djset").trovati.includes("un djset"));
});
Deno.test("tipi_elemento: una formazione lunga in una chiamata; dal 25° termine in poi lo dice", () => {
  const nomi = ["violin", "viola", "cello", "double bass", "flute", "oboe", "clarinet", "bassoon", "horn", "trumpet", "trombone", "tuba", "timpani", "harp", "grand piano", "conductor", "singer", "wedge"];
  const q = nomi.join(", ");
  assert(q.length > 120 && nomi.length > 12);
  const r = cercaTipiEsito(q);
  assertEquals(r.senza_esito, []);
  for (const t of ["tuba", "timpani", "arpa", "grancoda", "direttore", "cantante", "wedge"]) assert(r.tipi.some((x) => x.tipo === t), t);
  const tanti = cercaTipiEsito(Array.from({ length: 26 }, (_, i) => "zz" + i).join(","));
  assertEquals([tanti.senza_esito.length, tanti.troncato, tanti.troncati], [24, true, ["zz24", "zz25"]]);
  assertEquals(cercaSoloLettura(Array.from({ length: 13 }, (_, i) => "zz" + i).join(",") + ", djset").trovati, ["djset"]);
});

Deno.test("`scena` come testo («0»): il messaggio dice come scriverla, senza espressioni regolari", async () => {
  const no = () => Promise.reject(new Error("non atteso"));
  const deps = { creaProgetto: no, elenco: no, leggi: no } as unknown as Deps;
  for (const name of ["leggi_progetto", "controlla_disposizione", "esporta", "link_vivo"]) {
    const args = { id: "5d0c0000-0000-4000-8000-000000000000", scena: "0", ...(name === "esporta" ? { formato: "png" } : name === "link_vivo" ? { operazione: "crea" } : {}) };
    const r = await gestisciMcp(new Request("https://funzioni.example.invalid/functions/v1/mcp", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer spk_" + "ab12".repeat(16) }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), deps);
    const t = await r.text();
    assert(t.includes("without quotes (0 = the first scene)") && !t.includes("A-Za-z"), name + ": " + t.slice(0, 400));
  }
});

Deno.test("tipi_elemento: quantità, «player» e articoli con l'apostrofo si saltano; i mestieri con la taglia dello strumento", () => {
  const casi: [string, string][] = [["flute player", "flauto"], ["oboe player", "oboe"], ["clarinet player", "clarinetto"], ["bassoon player", "fagotto"], ["tuba player", "tuba"], ["harp player", "arpa"], ["tubista", "tuba"],
    ["2 violinisti", "vlnpost"], ["due chitarristi", "gtstand"], ["un'arpista", "arpa"], ["un’arpista", "arpa"], ["first violinist", "vlnpost"], ["tenor saxophonist", "saxtenore"], ["chitarrista classico", "musChitClassica"], ["cassa della batteria", "batteria"]];
  for (const [q, tipo] of casi) assertEquals(primo(q), tipo, q);
});
Deno.test("tipi_elemento: una parola che è anche un nome interno di JavaScript non fa cadere la ricerca", () => {
  for (const q of ["constructor", "toString", "__proto__", "hasOwnProperty"]) assertEquals(cercaTipiEsito(q).tipi, [], q);
  const r = cercaTipiEsito("violin, constructor, viola");
  assertEquals([r.senza_esito, r.tipi.some((t) => t.tipo === "vlnpost")], [["constructor"], true]);
});
Deno.test("tipi_elemento: i tipi di sola lettura, frase ridotta: dall'inizio di una parola («spia» non è «muSPIAnoGranCoda»)", () => {
  assertEquals(cercaSoloLettura("una spia").voci, []);
  assertEquals(cercaSoloLettura("di box").voci.filter((v) => v.tipo === "substg"), []);
  assert(cercaSoloLettura("un djset").voci.some((v) => v.tipo === "djset"));
  assert(cercaSoloLettura("due transenne").voci.some((v) => v.tipo === "transenna"));
});
Deno.test("tipi_elemento: i plurali italiani trovano il singolare, anche con la quantità; ciò che già trovava resta uguale", () => {
  const casi: [string, string][] = [["sedie", "sedia"], ["sei sedie", "sedia"], ["2 leggii", "leggio"], ["viole", "violapost"], ["violoncelli", "violoncello"], ["contrabbassi", "contrabbasso"], ["flauti", "flauto"], ["oboi", "oboe"], ["clarinetti", "clarinetto"], ["fagotti", "fagotto"],
    ["corni", "corno"], ["due trombe", "tromba"], ["tube", "tuba"], ["arpe", "arpa"], ["sgabelli", "sgabello"], ["pedane", "pedana"], ["direttori", "direttore"], ["moderatori", "moderatore"], ["tavoli", "tavolo"], ["pianoforti a coda", "grancoda"], ["voci", "cantante"], ["spie", "wedge"], ["casse", "sub18"]];
  for (const [q, tipo] of casi) assertEquals(primo(q), tipo, q);
  assertEquals(cercaTipiEsito("flauti, trombe, zzti").senza_esito, ["zzti"]);
});
