// deno test --allow-read=supabase supabase/functions/_shared/condivisi-pasti.test.ts
// Un pasto per alcune persone (0168): che cosa vede chi è su «Solo dove è segnato». Solo dati inventati.
import { assert, assertEquals } from "jsr:@std/assert@1";
import { CONCERTO, CONDIVISO, TAB } from "./app-esempi.ts";
import { concertoCondiviso } from "./app-lettura.ts";
import { rispostaCollaboratore, titoliPerCollaboratore } from "./condivisi.ts";

type Rec = Record<string, unknown>;
const TUTTE = ["palco", "orari", "scaletta", "nomi", "note", "pasti", "logistica"];
const riga = (ora: string, cosa: string, chi = "", dove = "", nota = "") => `| ${ora} | ${cosa} | ${chi} | ${dove} | ${nota} |`;
const orari = (...r: string[]) => TAB + r.join("\n");

const CONV = orari(
  riga("12:30", "Pranzo", "", "Trattoria Girasole"), riga("15:00", "Band a leggio"), riga("18:30", "Cena", "", "Osteria Lanterna"), riga("21:00", "Concerto"),
);
const PASTI = "Pranzo: 12:30, Trattoria Girasole, 5 persone\nCena: 18:30, Osteria Lanterna, 8 persone";
type Segno = { nome: string; giorno?: string | null };
const dati = (segni: Segno[] | null, sezioni: Record<string, string> = {}, parti = TUTTE, altro: Rec = {}) => ({
  ...CONDIVISO(parti, { convocazioni: CONV, pasti: PASTI, logistica: "Scarico: ingresso sul retro", ...sezioni }),
  ...(segni ? { pasti_solo: true, pasti_segnati: segni } : {}), ...altro,
});
const vede = (segni: Segno[] | null, sezioni: Record<string, string> = {}, parti = TUTTE, altro: Rec = {}) => rispostaCollaboratore(dati(segni, sezioni, parti, altro), "s") as Rec;
const lista = (x: unknown) => (x ?? []) as Rec[];
const cose = (r: Rec) => lista(r.orari).map((o) => o.cosa);
const voci = (r: Rec) => lista(r.pasti).map((v) => (v.etichetta ? v.etichetta + ": " : "") + v.testo);
/** niente di un pasto non suo, in nessun punto della risposta */
const senza = (r: unknown, ...parole: string[]) => { const t = JSON.stringify(r).toLowerCase(); for (const p of parole) assert(!t.includes(p.toLowerCase()), "esce «" + p + "»: " + t.slice(Math.max(0, t.indexOf(p.toLowerCase()) - 80), t.indexOf(p.toLowerCase()) + 40)); };
const CENA = [{ nome: "Cena" }];

Deno.test("senza «solo dove è segnato» non cambia niente: chi aveva i Pasti li vede tutti", () => {
  const prima = vede(null), dopo = vede(null, {}, TUTTE, { pasti_solo: false, pasti_segnati: [] });
  assertEquals(dopo, prima);
  assertEquals(voci(prima).length, 2);
  assert(cose(prima).includes("Pranzo") && cose(prima).includes("Cena"));
});

Deno.test("nessun nome toccato: non esce nessun pasto, né nella parte né negli orari", () => {
  const r = vede([]);
  assertEquals(r.pasti, []);
  assertEquals(cose(r), ["Band a leggio", "Concerto"]);
  senza(r, "pranzo", "cena", "girasole", "lanterna", "12:30", "18:30");
});

Deno.test("segnata la cena: la vede nei Pasti e negli orari, il pranzo no", () => {
  const r = vede(CENA);
  assertEquals(voci(r), ["Cena: 18:30, Osteria Lanterna, 8 persone"]);
  assertEquals(cose(r), ["Band a leggio", "Cena", "Concerto"]);
  assertEquals(lista(r.orari)[1].dove, "Osteria Lanterna");
  senza(r, "pranzo", "girasole", "12:30");
});

Deno.test("la risposta non dice che cosa è segnato né che esiste il modo «solo»", () => {
  const r = vede(CENA);
  senza(r, "pasti_solo", "pasti_segnati", "segnat");
});

Deno.test("spostato d'ora resta segnato; cambiato nome no", () => {
  const spostata = vede(CENA, { pasti: "Cena: 19:45, Osteria Lanterna", convocazioni: orari(riga("19:45", "Cena")) });
  assertEquals(voci(spostata), ["Cena: 19:45, Osteria Lanterna"]);
  assertEquals(cose(spostata), ["Cena"]);
  const rinominata = vede(CENA, { pasti: "Cena tecnici: 18:30, Osteria Lanterna", convocazioni: orari(riga("18:30", "Cena tecnici")) });
  assertEquals(rinominata.pasti, []);
  assertEquals(rinominata.orari, []);
  senza(rinominata, "lanterna", "18:30");
});

Deno.test("due pasti con lo stesso nome nello stesso giorno: non si sa quale, nessuno dei due", () => {
  const r = vede(CENA, { pasti: "Cena: 18:30, Osteria Lanterna\nCena: 23:00, Bar Faro", convocazioni: orari(riga("18:30", "Cena"), riga("23:00", "Cena")) });
  assertEquals(r.pasti, []);
  assertEquals(r.orari, []);
  senza(r, "lanterna", "faro");
});

Deno.test("stesso nome in due giorni: vale il giorno segnato", () => {
  const pasti = "Cena 16/01: 18:30, Osteria Lanterna\nCena 17/01: 20:00, Bar Faro";
  const r = vede([{ nome: "Cena", giorno: "2027-01-17" }], { pasti, convocazioni: orari(riga("16/01 18:30", "Cena"), riga("17/01 20:00", "Cena")) });
  assertEquals(voci(r).length, 1);
  assert(String(voci(r)[0]).includes("Bar Faro"));
  assertEquals(cose(r), ["Cena"]);
  assertEquals(lista(r.orari)[0].ora, "20:00");
  senza(r, "lanterna", "18:30");
});

Deno.test("un segno di un altro giorno non apre il pasto di oggi", () => {
  const r = vede([{ nome: "Cena", giorno: "2027-01-17" }]);
  assertEquals(r.pasti, []);
  senza(r, "lanterna", "cena");
});

Deno.test("«Pausa pranzo» negli orari è il «Pranzo» segnato; «cena · 8» e «Cena» sono lo stesso", () => {
  assertEquals(cose(vede([{ nome: "Pranzo" }], { convocazioni: orari(riga("12:30", "Pausa pranzo"), riga("18:30", "Cena")) })), ["Pausa pranzo"]);
  assertEquals(voci(vede([{ nome: "Cena · 8" }], { pasti: "Cena · 8: 18:30, Osteria Lanterna" })).length, 1);
});

Deno.test("il pasto di un gruppo scritto in «Chi»: vale il nome intero, e anche il nome solo se quella cena è una", () => {
  const conv = orari(riga("18:30", "Cena", "tecnici"));
  assertEquals(cose(vede([{ nome: "Cena tecnici" }], { convocazioni: conv })), ["Cena"]);
  assertEquals(cose(vede(CENA, { convocazioni: conv })), ["Cena"]);
  const due = orari(riga("18:30", "Cena", "tecnici"), riga("19:30", "Cena", "orchestra"));
  assertEquals(lista(vede(CENA, { convocazioni: due }).orari), []);
  assertEquals(lista(vede([{ nome: "Cena orchestra" }], { convocazioni: due }).orari).map((o) => o.ora), ["19:30"]);
});

Deno.test("dentro un pasto segnato è nominato un altro pasto: quel testo resta coperto finché non è segnato anche quello", () => {
  const sezioni = { pasti: "Pranzo: 12:30, al sacco\nCena: 18:30, chi ha saltato il pranzo mangia prima", convocazioni: orari(riga("18:30", "Cena", "", "dopo il pranzo al sacco")) };
  const solo = vede(CENA, sezioni);
  senza(solo, "saltato", "al sacco", "pranzo");
  assertEquals(voci(solo), ["Cena: Visibile al titolare"]);
  assertEquals(cose(solo), ["Cena"]);
  const tutti = vede([{ nome: "Cena" }, { nome: "Pranzo" }], sezioni);
  assertEquals(voci(tutti).length, 2);
  assert(JSON.stringify(tutti).includes("saltato"));
});

Deno.test("il pranzo segnato per DOMANI non autorizza a nominare quello di oggi", () => {
  const r = vede([{ nome: "Cena" }, { nome: "Pranzo", giorno: "2027-01-17" }], { pasti: "Pranzo: al sacco da casa\nCena: 18:30, dopo il pranzo al sacco\nPranzo 17/01: 13:00, Bar Faro", convocazioni: "" });
  assertEquals(voci(r), ["Cena: Visibile al titolare", "Pranzo 17/01: 13:00, Bar Faro"]);
  senza(r, "al sacco");
});

Deno.test("«Prove e cena» resta con l'ora e il testo coperto; una nota sciolta nei Pasti non esce", () => {
  const r = vede([], { convocazioni: orari(riga("17:00", "Prove e cena")), pasti: "La cena la offre la pro loco\nCena: 18:30, Osteria Lanterna\n- portare il buono" });
  assertEquals(lista(r.orari).map((o) => [o.ora, o.cosa, o.nascosta]), [["17:00", "Visibile al titolare", true]]);
  assertEquals(r.pasti, []);
  senza(r, "pro loco", "buono", "lanterna");
});

Deno.test("il pasto non suo non traspare da logistica, scaletta, titolo, luogo, palco e note", () => {
  const d = dati(CENA, {
    logistica: "Scarico: prima del pranzo alle 12:30\nParcheggio: piazzale",
    scaletta: "| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n|  | Pausa pranzo 12:30 |  |  |\n| 1 | Neve sui tetti |  | pranzo alle 12:30 |",
    convocazioni: orari(riga("15:00", "Band a leggio", "", "", "pranzo alle 12:30")),
  }, TUTTE, { titolo: "Pranzo sociale ore 12:30" });
  const r = rispostaCollaboratore(d, "s") as Rec;
  senza(r, "12:30", "pranzo");
});

Deno.test("una riga con le barre nei Pasti non lascia nemmeno il segnaposto", () => {
  const r = vede(CENA, { pasti: "Cena: 18:30, Osteria Lanterna\nPranzo | 12:30 | Trattoria Girasole", convocazioni: "" });
  assertEquals(voci(r), ["Cena: 18:30, Osteria Lanterna"]);
});

Deno.test("una cena segnata sotto «Compensi», senza ora, non riappare come riga coperta", () => {
  const r = vede(CENA, { convocazioni: orari(riga("", "Compensi"), riga("", "Cena")), pasti: "" });
  assertEquals(lista(r.orari).length, 1);
  senza(r.orari, "cena", "compensi");
});

Deno.test("Pasti spento: i segni non contano", () => {
  const r = vede(CENA, {}, TUTTE.filter((p) => p !== "pasti"));
  assertEquals(r.pasti, undefined);
  senza(r, "cena", "pranzo", "lanterna", "girasole");
});

Deno.test("solo i Pasti, senza Orari: la sola riga segnata", () => {
  const r = vede(CENA, {}, ["pasti"]);
  assertEquals(voci(r), ["Cena: 18:30, Osteria Lanterna, 8 persone"]);
  assertEquals(r.orari, undefined);
  senza(r, "pranzo", "girasole");
});

Deno.test("nell'app: stesso concerto, stessi soli pasti", () => {
  const c = concertoCondiviso(vede(CENA), CONCERTO, "2027-02-15")!;
  senza(c, "pranzo", "girasole", "12:30");
  assertEquals(lista(c.pasti).map((p) => p.nome), ["Cena"]);
  const vuoto = concertoCondiviso(vede([]), CONCERTO, "2027-02-15")!;
  senza(vuoto, "pranzo", "cena", "girasole", "lanterna");
});

Deno.test("nell'elenco dei concerti condivisi il titolo con l'ora di un pasto non passa a chi è su «solo»", () => {
  const voce = (solo: boolean) => ({ id: "x", titolo: "Cena di gala ore 20:30", parti: ["pasti"], data: "2027-01-16", pasti_solo: solo });
  const r = titoliPerCollaboratore({ concerti: [voce(false), voce(true)], inviti: [] }).concerti as Rec[];
  assertEquals(r.map((x) => x.titolo), ["Cena di gala ore 20:30", "Concerto"]);
});

Deno.test("segni scritti male non aprono niente", () => {
  for (const segni of [[{ nome: "" }], [{ nome: "   " }], [null], ["Cena"], [{ giorno: "2027-01-16" }], "Cena", { nome: "Cena" }]) {
    const r = rispostaCollaboratore({ ...dati([]), pasti_segnati: segni as unknown as Segno[] }, "s") as Rec;
    assertEquals(r.pasti, []);
    senza(r, "lanterna", "girasole");
  }
});
