import { assert, assertEquals } from "jsr:@std/assert@1";
import { type Deps, type EsitoLeggi, gestisciMcp } from "./mcp-server.ts";
import { contaPalco, filtroSezioni, sezioneDiRuolo } from "./mcp-conta.ts";

// MCP CONTA B (25/12/2026): `conta_evento`. Dati INVENTATI.
const CHIAVE = "spk_" + "ab12".repeat(16);
const ID = "20000000-0000-0000-0000-0000000000b1";
const ID2 = "20000000-0000-0000-0000-0000000000b2";
const el = (id: string, tipo: string, altro: Record<string, unknown> = {}) => ({ id, tipo, x: Number(id.slice(1)) * 90, y: 300, rot: 0, ...altro });
const elementi = [
  el("i1", "direttore", { leggio: true }),
  el("i2", "vlnpost", { vsec: 1, doppia: true, sedia: true }),
  el("i3", "vlnpost", { vsec: 1, sedia: true }),
  el("i4", "vlnpost", { vsec: 2, sedia: true }),
  el("i5", "batteria", { parti: { stool: true, leggio: true, mus: true } }),
  el("i6", "oboe", { sedia: true }),
  el("i7", "sedia"),
  el("i8", "pedana", { w: 200, d: 100, h: 20 }),
  el("i9", "pedana", { w: 200, d: 100, h: 20 }),
  el("i10", "pedana", { w: 100, d: 30, h: 15 }),
  el("i11", "wedge"), el("i12", "wedge"), el("i13", "dimono"), el("i14", "corrente"), el("i15", "giraffa"),
];
const scena: NonNullable<EsitoLeggi["scene"]>[number] = { id: "V1", nome: "Palco", stato: "bozza", versione: 2, palco: { w: 1600, d: 900 }, elementi_totali: elementi.length, elementi };
const riga = (r: string, n: string, note = "") => `| ${r} | ${n} | ${note} |`;
const organico = ["| Ruolo | Nome | Note |", "|---|---|---|",
  riga("Direttore", "Dora Finta"), riga("Violino I", "Anna Prova"), riga("Violino I", "Bea Prova"), riga("Violino I", "Carla Prova"), riga("Violino I", "Dina Prova"),
  riga("Violino II", "—"), riga("Violino II", "Elsa Prova", "da chiarire"), riga("Oboe / corno inglese", "Franco Prova"),
  riga("Voce", "Gino Prova", "2 persone"), riga("Batteria", "Ivo Prova", "assente"),
].join("\n");
const logistica = "Scarico dal retro\nSedie e leggii li porta il service (••• 1234)\nParcheggio libero";
type Opz = { eventi?: string[]; organico?: string | null };
const deps = (o: Opz = {}) => ({
  adesso: () => new Date(1_800_000_000_000),
  creaProgetto: () => Promise.reject(new Error("non atteso")), elenco: () => Promise.reject(new Error("non atteso")),
  leggi: () => Promise.resolve({ ok: true, id: ID, titolo: "Concerto finto", attiva: "V1", scene: [scena] } satisfies EsitoLeggi),
  scheda: (_k: string, fn: string, a: Record<string, unknown>) => {
    assertEquals([fn, a.p_telefoni], ["leggi", false], "solo lettura, telefoni oscurati");
    return Promise.resolve(o.organico === null ? { ok: false, errore: "non_disponibile" } : { ok: true, id: ID, sezioni: [{ sezione: "organico", testo: o.organico ?? organico }, { sezione: "logistica", testo: logistica }] });
  },
  eventi: (_k: string, a: { p_dal: string; p_al: string }) => {
    assertEquals([a.p_dal, a.p_al], ["2027-01-01", "2027-01-01"]);
    return Promise.resolve({ ok: true, eventi: (o.eventi ?? [ID]).map((id) => ({ id, titolo: "Concerto finto " + id.slice(-2), data: "2027-01-01" })), altri: 0 });
  },
}) as unknown as Deps;
async function chiama(args: Record<string, unknown>, o: Opz = {}) {
  const req = new Request("https://funzioni.example.invalid/functions/v1/mcp", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer " + CHIAVE }, body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "conta_evento", arguments: args } }) });
  const t = await (await gestisciMcp(req, deps(o))).text();
  const r = JSON.parse(t.split("\n").find((l) => l.startsWith("data:"))?.slice(5) ?? t).result;
  return { r, s: r.structuredContent, t: JSON.stringify(r) };
}
type Riga = { sezione: string; palco?: number; organico?: number; posti_aperti?: number; dati_utente?: { nomi?: string[] } };
const sez = (s: { organico: { sezioni: Riga[] } }, k: string) => s.organico.sezioni.find((x) => x.sezione === k);

Deno.test("conta_evento: organico, numeri dal palco, nomi dall'Organico, differenze con entrambe le cifre", async () => {
  const { s, t } = await chiama({ id: ID, cosa: "tutto" });
  assertEquals(s.scena, { indice: 0, di: 1, stato: "bozza", versione: 2, dati_utente: { nome: "Palco" } });
  assertEquals(sez(s, "violino_1"), { sezione: "violino_1", palco: 3, organico: 4, dati_utente: { nomi: ["Anna Prova", "Bea Prova", "Carla Prova", "Dina Prova"] } });
  assertEquals(sez(s, "violino_2"), { sezione: "violino_2", palco: 1, organico: 1, posti_aperti: 1, dati_utente: { nomi: ["Elsa Prova"] } });
  assertEquals(sez(s, "oboe")?.organico, 1, "doppio ruolo = una persona");
  assertEquals(sez(s, "voci")?.organico, 2);
  assertEquals(sez(s, "corno"), undefined, "«corno inglese» non è un corno");
  assertEquals([s.organico.totale.palco, s.organico.totale.organico, s.organico.totale.posti_aperti], [6, 8, 1], "senza direttore: palco 3+1+1+1");
  assertEquals(s.organico.direttore, { palco: 1, organico: 1, dati_utente: { nomi: ["Dora Finta"] } });
  assertEquals([s.organico.con_direttore.palco, s.organico.con_direttore.organico], [7, 9]);
  assert(s.differenze.some((d: Riga) => d.sezione === "violino_1" && d.palco === 3 && d.organico === 4), "differenza con le due cifre");
  assert(!s.differenze.some((d: Riga) => d.sezione === "violino_2" || d.sezione === "oboe"));
  assertEquals(s.anomalie.da_chiarire.length, 1);
  assertEquals(s.anomalie.assenti.length, 1);
  assert(!t.includes("1234"), "nessun telefono, nemmeno le ultime cifre");
});

Deno.test("conta_evento: materiale con il direttore a parte, pedane per misura e altezza, gradini a parte, solo il disegnato", async () => {
  const { s } = await chiama({ id: ID, cosa: "materiale" });
  assertEquals(s.materiale.totale, { leggii: 6, leggii_direttore: 1, sedie: 6, sgabelli: 1, pedane: 2, gradini: 1, microfoni_disegnati: 1, aste_disegnate: 1, di_disegnate: 1, ascolti_disegnati: 2, prese_disegnate: 1 });
  assertEquals(s.materiale.pedane, [{ w: 200, d: 100, h: 20, n: 2 }]);
  assertEquals(s.materiale.gradini, [{ w: 100, d: 30, h: 15, n: 1 }]);
  const m = (k: string) => s.materiale.per_sezione.find((x: Riga) => x.sezione === k);
  assertEquals(m("oboe"), { sezione: "oboe", leggii: 1, sedie: 1 });
  assertEquals(m("violino_1"), { sezione: "violino_1", leggii: 2, sedie: 3 });
  assertEquals(m("direttore"), { sezione: "direttore", leggii: 1 });
  assertEquals(m("non_assegnato").sedie, 1);
  assert(!("organico" in s) && !("differenze" in s));
  assertEquals(s.logistica_chi_porta.dati_utente.righe, ["Sedie e leggii li porta il service (•••)"]);
});

Deno.test("conta_evento: filtro con un OGGETTO (leggii, sedie, spie…) dà il materiale di tutte le sezioni, non un errore", async () => {
  const tutto = (await chiama({ id: ID, cosa: "materiale" })).s.materiale;
  for (const filtro of ["leggii", "Leggio", "music stands", "stands", "sedie", "chairs", "sgabelli", "stools", "pedane", "risers", "gradini", "microfoni", "mics",
    "aste", "mic stands", "DI", "spie", "wedges", "in-ear", "IEM", "ascolti", "monitors", "prese", "sockets"]) {
    const { r, s } = await chiama({ id: ID, filtro });
    assert(!r.isError, filtro);
    assertEquals(s.materiale, tutto, filtro);
    assertEquals(s.organico, undefined, filtro);
    assertEquals((await chiama({ id: ID, filtro, cosa: "organico" })).s.materiale, tutto, `${filtro} con cosa=organico`);
  }
});

Deno.test("conta_evento: filtro — «violino I» non pesca «violino II»; famiglie in italiano e inglese; filtro ignoto = errore", async () => {
  const nomi = async (filtro: string) => (await chiama({ id: ID, cosa: "organico", filtro })).s.organico.sezioni.map((x: Riga) => x.sezione);
  assertEquals(await nomi("violino I"), ["violino_1"]);
  assertEquals(await nomi("violin II"), ["violino_2"]);
  assertEquals(await nomi("violini"), ["violino_1", "violino_2"]);
  assertEquals(await nomi("strings"), ["violino_1", "violino_2"]);
  assertEquals(await nomi("singers"), ["voci"]);
  assertEquals(await nomi("fiati"), ["oboe"]);
  assertEquals(await nomi("corno inglese"), ["oboe"]);
  const uno = (await chiama({ id: ID, filtro: "violino I" })).s;
  assertEquals([uno.organico.totale.palco, uno.materiale.totale.leggii], [3, 2]);
  assertEquals(uno.organico.direttore, undefined);
  assert((await chiama({ id: ID, filtro: "zampogna" })).r.isError);
});

Deno.test("conta_evento: per data — più progetti = elenco e nessun conto; nessuno; uno solo = conta", async () => {
  const due = await chiama({ data: "01/01/2027" }, { eventi: [ID, ID2] });
  assertEquals(due.s.progetti.map((p: { id: string }) => p.id), [ID, ID2]);
  assert(!("organico" in due.s) && !("materiale" in due.s));
  const zero = await chiama({ data: "01/01/2027" }, { eventi: [] });
  assertEquals(zero.s.progetti, []);
  const uno = await chiama({ data: "01/01/2027", cosa: "organico" });
  assertEquals(uno.s.data, "01/01/2027");
  assertEquals(sez(uno.s, "violino_1")?.palco, 3);
  for (const a of [{}, { id: ID, data: "01/01/2027" }, { data: "31/02/2027" }]) assert((await chiama(a)).r.isError, JSON.stringify(a));
});

Deno.test("conta_evento: senza Organico leggibile restano i numeri del palco e lo si dice", async () => {
  for (const [o, motivo] of [[{ organico: null }, "non_letto"], [{ organico: "" }, "vuoto"], [{ organico: "Anna e Bea ai violini" }, "testo_libero"]] as const) {
    const { s } = await chiama({ id: ID }, o);
    assertEquals(s.organico.fonte_nomi, motivo);
    assertEquals(sez(s, "violino_1"), { sezione: "violino_1", palco: 3 });
    assertEquals(s.differenze, undefined);
    assertEquals(s.materiale.totale.leggii, 6);
  }
});

Deno.test("conta_evento: pedane uguali ma di altezza diversa restano separate; con `cosa: organico` la Logistica non esce", async () => {
  const p = contaPalco([{ tipo: "pedana", w: 200, d: 100, h: 20 }, { tipo: "pedana", w: 200, d: 100, h: 40 }], { palco: { w: 900, d: 600 }, items: [{ type: "pedana", x: 100, y: 100 }, { type: "pedana", x: 400, y: 100 }], modo: "esistente" }, null);
  assertEquals(p.pedane, [{ w: 200, d: 100, h: 20, n: 1 }, { w: 200, d: 100, h: 40, n: 1 }]);
  assertEquals((await chiama({ id: ID, cosa: "organico" })).s.logistica_chi_porta, undefined);
});

Deno.test("conta_evento: gli strumenti senza esecutore (tam-tam, tom, gran cassa) non sono percussionisti, come nell'app", () => {
  const items = ["timpani", "tamtam", "tomR", "grancassa", "vibrafono"].map((type, i) => ({ id: "i" + i, type, x: 100 + i * 150, y: 300 }));
  const p = contaPalco(items.map((e) => ({ tipo: e.type })), { palco: { w: 900, d: 600 }, items, modo: "esistente" }, null);
  assertEquals(p.sezioni.get("percussioni")?.persone, 1, "il solo timpanista");
});

Deno.test("conta: ruoli e filtri", () => {
  const casi: [string, string][] = [["Violino I", "violino_1"], ["Violini primi", "violino_1"], ["Violin 2", "violino_2"], ["Secondo violino", "violino_2"], ["Violino", "violino"], ["Viola", "viola"], ["Cello", "violoncello"],
    ["Contrabbasso", "contrabbasso"], ["Basso elettrico", "basso"], ["Trombone basso", "trombone"], ["Sax baritono", "sax"], ["Corno", "corno"], ["Corno inglese", "oboe"], ["Flicorno", "tromba"], ["Tromba", "tromba"],
    ["Clarinetto / sax", "clarinetto"], ["Tastiere", "tastiere"], ["Pianoforte", "tastiere"], ["Chitarra", "chitarra"], ["Corista", "voci"], ["Tenore", "voci"], ["Timpani", "percussioni"], ["Direttore d'orchestra", "direttore"], ["Fonico", "altro"]];
  for (const [ruolo, atteso] of casi) assertEquals(sezioneDiRuolo(ruolo), atteso, ruolo);
  assertEquals(filtroSezioni("ottoni"), ["corno", "tromba", "trombone", "tuba"]);
  assertEquals(filtroSezioni("Archi"), ["violino_1", "violino_2", "violino", "viola", "violoncello", "contrabbasso"]);
  assertEquals(filtroSezioni("zampogna"), null);
});
