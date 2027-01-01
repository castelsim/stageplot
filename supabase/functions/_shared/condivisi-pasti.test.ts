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

Deno.test("con «Chi» scritto negli orari vale solo il nome intero: la cena di un altro gruppo non si apre", () => {
  const conv = orari(riga("18:30", "Cena", "tecnici"));
  assertEquals(cose(vede([{ nome: "Cena tecnici" }], { convocazioni: conv })), ["Cena"]);
  assertEquals(cose(vede(CENA, { convocazioni: conv })), []);
  const due = orari(riga("18:30", "Cena", "tecnici"), riga("19:30", "Cena", "orchestra"));
  assertEquals(lista(vede(CENA, { convocazioni: due }).orari), []);
  assertEquals(lista(vede([{ nome: "Cena orchestra" }], { convocazioni: due }).orari).map((o) => o.ora), ["19:30"]);
  const altra = vede(CENA, { pasti: "Cena: 18:30, Osteria Lanterna\nCena orchestra: 19:30, Bar Faro", convocazioni: orari(riga("19:30", "Cena", "orchestra", "Bar Faro")) });
  assertEquals(altra.orari, []);
  senza(altra, "faro", "19:30", "orchestra");
  senza(concertoCondiviso(altra, CONCERTO, "2027-02-15"), "faro", "19:30");
  /* «tutti», o un «Chi» che il nome dice già, non aggiungono niente */
  assertEquals(cose(vede(CENA, { convocazioni: orari(riga("18:30", "Cena", "Tutti")) })), ["Cena"]);
  assertEquals(cose(vede([{ nome: "Cena tecnici" }], { convocazioni: orari(riga("18:30", "Cena tecnici", "tecnici")) })), ["Cena tecnici"]);
});

Deno.test("un testo dentro un pasto segnato che parla di un pasto resta coperto, anche se è segnato pure quello", () => {
  const sezioni = { pasti: "Pranzo: 12:30, al sacco\nCena: 18:30, chi ha saltato il pranzo mangia prima", convocazioni: orari(riga("18:30", "Cena", "", "dopo il pranzo al sacco")) };
  const solo = vede(CENA, sezioni);
  senza(solo, "saltato", "al sacco", "pranzo");
  assertEquals(voci(solo), ["Cena: Visibile al titolare"]);
  assertEquals(cose(solo), ["Cena"]);
  senza(vede([{ nome: "Cena" }, { nome: "Pranzo" }], sezioni), "saltato");
});

Deno.test("nessuna parola di pasto passa dal testo di un pasto segnato, nemmeno quella del suo nome", () => {
  for (const coda of ["il buffet delle 13:00 è al Bar Faro", "catering ore 13 al Bar Faro", "si mangia alle 13 al Bar Faro", "cestini alle 13 al Bar Faro", "la cena orchestra è alle 20:00 al Bar Faro", "Ristoro alle 13 al Bar Faro"]) {
    const r = vede([{ nome: "Cena tecnici" }], { pasti: "Cena tecnici: 18:30, Osteria Lanterna; " + coda, convocazioni: orari(riga("18:30", "Cena tecnici", "", "", coda)) });
    senza(r, "faro", "13:00", "20:00", "orchestra");
  }
});

Deno.test("più giorni: un giorno scritto in un modo che non si legge non diventa il giorno del concerto", () => {
  const casi = ["## 17/01\nCena: 20:00, Bar Faro", "Domenica 17/01\nCena: 20:00, Bar Faro", "Cena: domenica 17/01 ore 20:00, Bar Faro", "Cena: 20:00 del 17/01, Bar Faro", "Cena: 20:00 di domenica, Bar Faro",
    "Cena: il 17 gennaio 20:00, Bar Faro", "Cena: 17.01 ore 20:00, Bar Faro", "Cena: domani alle 20:00, Bar Faro", "Domani\nCena: 20:00, Bar Faro"];
  for (const pasti of casi) senza(vede(CENA, { pasti, convocazioni: "" }), "faro", "20:00");
  for (const ora of ["dom 20:00", "17 gennaio 20:00", "17.01 20:00", "domenica"]) senza(vede(CENA, { convocazioni: orari(riga(ora, "Cena", "", "Bar Faro")), pasti: "" }), "faro");
  senza(vede(CENA, { convocazioni: orari(riga("", "Domenica"), riga("20:00", "Cena", "", "Bar Faro")), pasti: "" }), "faro");
});

Deno.test("un omonimo di cui non si sa il giorno conta come doppio", () => {
  assertEquals(vede(CENA, { pasti: "Cena: 18:30, Osteria Lanterna\nCena: domenica 20:00, Bar Faro", convocazioni: "" }).pasti, []);
});

Deno.test("negli orari il segno senza data non apre una riga il cui pasto, nei Pasti, porta la sua data", () => {
  const sezioni = { pasti: "Cena 17/01: 20:00, Bar Faro", convocazioni: orari(riga("17/01 20:00", "Cena", "", "Bar Faro")) };
  const il17 = { eventi: { V1: { data: "2027-01-17", ora: "21:00" }, V2: { data: "2027-01-17", ora: "21:00" } } };
  const r = vede(CENA, sezioni, TUTTE, il17);
  assertEquals([r.pasti, r.orari], [[], []]);
  senza(r, "faro");
  assertEquals(cose(vede([{ nome: "Cena", giorno: "2027-01-17" }], sezioni, TUTTE, il17)), ["Cena"]);
});

Deno.test("il segno senza data vale solo per il pasto senza data: spostando il concerto non passa a un'altra cena", () => {
  const pasti = "Cena 16/01: 18:30, Osteria Lanterna\nCena 17/01: 20:00, Bar Faro";
  for (const data of ["2027-01-16", "2027-01-17"]) {
    const r = vede(CENA, { pasti, convocazioni: "" }, TUTTE, { eventi: { V1: { data, ora: "21:00" }, V2: { data, ora: "21:00" } } });
    assertEquals(r.pasti, []);
  }
});

Deno.test("«Ristoro», «Grigliata», «Brindisi»: su «solo» ciò che è in Pasti è un pasto anche negli orari e nella logistica", () => {
  const sezioni = {
    pasti: "Ristoro: 13:00, Bar Faro\nGrigliata: 14:00, Malga Alta\nCaffè: 16:00, Bar Sole\nBrindisi: 23:00, Sala Specchi",
    convocazioni: orari(riga("13:00", "Ristoro", "", "Bar Faro"), riga("14:00", "Grigliata", "", "Malga Alta"), riga("16:00", "Caffè", "", "Bar Sole"), riga("23:00", "Brindisi", "", "Sala Specchi"), riga("17:00", "Prove")),
    logistica: "Ristoro: ore 13 Bar Faro\nGrigliata ore 14 Malga Alta\nScarico: ingresso sul retro",
  };
  const r = vede([], sezioni);
  assertEquals(cose(r), ["Prove"]);
  senza(r, "faro", "malga", "sole", "specchi");
  assert(JSON.stringify(r.logistica).includes("retro"));
  assertEquals(lista(r.logistica).length, 1);   // le altre due righe non lasciano nemmeno il segnaposto
  assertEquals(cose(vede([{ nome: "Grigliata" }], sezioni)), ["Grigliata", "Prove"]);
});

Deno.test("due pasti con lo stesso nome si contano fra Pasti e orari insieme, comunque siano scritti", () => {
  for (const pasti of ["Cena: 18:30, Lanterna\nCena: 20:00, Faro", "Cena: 18:30 Lanterna\n**Cena:** 20:00 Faro", "Cena: 18:30 Lanterna\nCena 20:00 Faro", "| Cena | 18:30 | Lanterna |\nCena: 20:00, Faro"]) {
    const r = vede(CENA, { pasti, convocazioni: orari(riga("20:00", "Cena", "", "Faro")) });
    assertEquals([r.pasti, r.orari], [[], []], pasti);
  }
  const rovescio = vede(CENA, { pasti: "Cena: 18:30, Lanterna", convocazioni: orari(riga("18:30", "Cena"), riga("23:00", "Cena")) });
  assertEquals([rovescio.pasti, rovescio.orari], [[], []]);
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

/* ───── seconda rilettura: ciò che passava ancora ───── */
Deno.test("una data scritta in un'altra colonna o in una riga di sola data vale come data", () => {
  for (const conv of [orari(riga("20:00", "Cena 17/01", "", "Bar Faro")), orari(riga("20:00", "Cena", "", "Bar Faro", "il 17/01")), orari(riga("", "17/01"), riga("20:00", "Cena", "", "Bar Faro"))]) {
    senza(vede(CENA, { pasti: "", convocazioni: conv }), "faro", "20:00");
  }
});

Deno.test("altri modi di scrivere il giorno nei Pasti: «Dom», «17.1», la data rovesciata, «il giorno successivo»", () => {
  for (const pasti of ["Dom\nCena: 20:00, Bar Faro", "DOM:\nCena: 20:00, Bar Faro", "Cena: dom ore 20:00, Bar Faro", "Cena: 20:00 (dom), Bar Faro", "Cena: 20:00, Bar Faro, il giorno successivo",
    "Cena: 17.1 ore 20:00, Bar Faro", "Cena: 17-1 20:00, Bar Faro", "Cena: 2027-01-17 20:00, Bar Faro", "Cena: 17.01, Bar Faro"]) {
    senza(vede(CENA, { pasti, convocazioni: "" }), "faro");
  }
});

Deno.test("il testo di un pasto segnato con un altro gruppo o una seconda ora resta coperto", () => {
  for (const coda of ["pizza per l'orchestra alle 20:00 al Bar Faro", "apericena al Bar Faro alle 20", "l'orchestra alle 20:00 al Bar Faro", "gli altri al Bar Faro", "i tramezzini delle 20.00 al Bar Faro", "poi al Bar Faro alle ore 23"]) {
    const r = vede([{ nome: "Cena tecnici" }], { pasti: "Cena tecnici: 18:30, Osteria Lanterna; " + coda, convocazioni: orari(riga("18:30", "Cena tecnici", "", "", coda)) });
    senza(r, "faro");
  }
});

Deno.test("il nome di un pasto si trova anche dentro una riga più lunga, e l'ora di un altro pasto non apre la riga", () => {
  const sezioni = { pasti: "Ristoro: 13:00, Bar Faro\nGrigliata: 14:00, Bar Faro", convocazioni: orari(riga("13:00", "Ristoro tecnici", "", "Bar Faro"), riga("13:10", "Pausa ristoro", "", "Bar Faro"), riga("14:00", "Grigliata in malga", "", "Bar Faro"), riga("17:00", "Prove")) + "\n13:00 Ristoro Bar Faro", logistica: "Ristoro tecnici: ore 13 Bar Faro" };
  const r = vede(CENA, sezioni);
  assertEquals(cose(r), ["Prove"]);
  senza(r, "faro");
  const due = { pasti: "Cena: 18:30, Lanterna\nCena orchestra: 19:30, Bar Faro", convocazioni: orari(riga("19:30", "Cena", "", "Bar Faro", "orchestra")) };
  senza(vede(CENA, due), "faro", "19:30");
  senza(vede(CENA, { ...due, convocazioni: orari(riga("19:30", "Cena", "", "Bar Faro")) }), "19:30");
});

/* ───── e ciò che era nascosto a torto: schede scritte in modo normale ───── */
const sua = (pasti: string, conv: string, altro: string[] = []) => vede(CENA, { pasti, convocazioni: orari(...altro, ...(conv ? [conv] : [])) });
const vedeLaCena = (pasti: string, conv = riga("18:30", "Cena"), altro: string[] = []) => {
  const r = sua(pasti, conv, altro);
  assert(voci(r).some((v) => v.startsWith("Cena") && v.includes("18") && !v.includes("Visibile")), "nei Pasti: " + pasti + " → " + JSON.stringify(voci(r)));
  assert(cose(r).includes("Cena"), "negli orari: " + conv + " → " + JSON.stringify(r.orari));
};

Deno.test("indirizzi, note di conferma e giorni scritti in altre righe non fanno sparire la cena", () => {
  for (const altra of [riga("15:00", "Scarico", "", "Via 24 Maggio 5"), riga("15:00", "Prove", "", "Piazza IV Novembre"), riga("15:00", "Prevendita", "", "", "fino a venerdì"), riga("20.10", "Apertura")]) vedeLaCena("Cena: 18:30, Osteria", riga("18:30", "Cena"), [altra]);
  for (const pasti of ["Cena: 18.10, Osteria", "Cena: 18:30, Osteria, Via XXV Aprile 3", "Cena: 18:30, Osteria, Piazza 4 Novembre", "Cena: 18:30, Osteria, Via Roma 12/3", "Cena: 18.30, Osteria",
    "Sabato 16/01\nCena: 18:30, Osteria", "Pasti del 16/01\nCena: 18:30, Osteria"]) vedeLaCena(pasti);
});

Deno.test("catering, buffet, panini e il giorno della settimana del concerto non coprono la cena", () => {
  for (const pasti of ["Cena: 18:30, catering del teatro", "Cena: 18:30, buffet in camerino", "Cena: 18:30, panini in camerino", "Cena: 18:30, 8 pasti", "Cena: 18:30, cena al sacco", "Cena: dalle 18:30 alle 19:30, Osteria"]) vedeLaCena(pasti);
  assert(cose(sua("Cena: 18:30, Osteria", riga("sab 18:30", "Cena"))).includes("Cena"));
  senza(vede(CENA, { pasti: "", convocazioni: orari(riga("dom 20:00", "Cena", "", "Bar Faro")) }), "faro");
  /* ciò che è coperto anche a «Tutti» resta coperto */
  const daConfermare = "Cena: 18:30, chiesto il 12/01 a Osteria Lanterna, da confermare";
  assertEquals(voci(sua(daConfermare, "")), voci(vede(null, { pasti: daConfermare, convocazioni: orari() })));
  for (const nota of ["Cena: 18:30, chiesto il 12/01 a Osteria Lanterna", "Cena: 18:30, confermata il 12/01"]) {
    assertEquals(voci(sua(nota, "")), voci(vede(null, { pasti: nota, convocazioni: orari() })));
  }
  vedeLaCena("Cena: 18:30, Osteria", riga("sabato 16/01 18:30", "Cena", "8 persone"));
});

Deno.test("«Orchestra», «Tecnici», «Camerini» fra le voci dei Pasti non diventano pasti negli orari e nella logistica", () => {
  const r = vede(CENA, { pasti: "Orchestra: 13:00, al sacco\nTecnici: 13:30, Osteria\nCamerini: acqua e frutta", convocazioni: orari(riga("14:30", "Orchestra", "", "Palco"), riga("15:00", "Tecnici", "", "Palco")), logistica: "Camerini: primo piano\nOrchestra: ingresso artisti" });
  assertEquals(cose(r), ["Orchestra", "Tecnici"]);
  assert(JSON.stringify(r.logistica).includes("primo piano") && JSON.stringify(r.logistica).includes("ingresso artisti"), JSON.stringify(r.logistica));
});

Deno.test("una riga con due date, un altro gruppo nella nota, «la sera prima» o un'altra occasione non si aprono", () => {
  for (const conv of [riga("16/01 20:00", "Cena", "", "Bar Faro", "spostata dal 17/01"), riga("la sera prima", "Cena", "", "Bar Faro"), riga("20:00", "Cena", "", "Bar Faro", "orchestra")]) {
    senza(vede(CENA, { pasti: "", convocazioni: orari(conv) }), "faro");
  }
  senza(vede([{ nome: "Cena", giorno: "2027-01-16" }], { pasti: "Cena 16/01: 18:30, Bar Faro, vale anche il 17/01", convocazioni: "" }), "faro");
  const altra = vede(CENA, { pasti: "Cena: 18:30, dopo il brunch al Bar Faro", convocazioni: orari(riga("18:30", "Cena", "", "Lanterna", "prima il brunch al Bar Faro")) });
  senza(altra, "faro", "brunch");
  assertEquals([voci(altra), cose(altra)], [["Cena: Visibile al titolare"], ["Cena"]]);
});

Deno.test("negli orari il giorno scritto in una riga sopra vale anche per quelle senza data", () => {
  const due = orari(riga("17/01 17:00", "Prove"), riga("20:00", "Cena", "", "Bar Faro"));
  for (const segni of [CENA, [{ nome: "Cena", giorno: "2027-01-16" }]]) senza(vede(segni, { pasti: "", convocazioni: due }), "faro", "20:00");
  assertEquals(cose(vede([{ nome: "Cena", giorno: "2027-01-17" }], { pasti: "", convocazioni: due })), ["Prove", "Cena"]);
  /* il giorno ereditato e quello scritto nella riga non vanno d'accordo: non si sa di quale cena si tratti */
  senza(vede([{ nome: "Cena", giorno: "2027-01-17" }], { pasti: "", convocazioni: orari(riga("16/01 17:00", "Prove"), riga("20:00", "Cena", "", "Bar Faro", "il 17/01")) }), "faro");
  const dueCene = orari(riga("16/01 18:30", "Cena", "", "Lanterna"), riga("17/01 17:00", "Prove"), riga("20:00", "Cena", "", "Bar Faro"));
  assertEquals(lista(vede(CENA, { pasti: "", convocazioni: dueCene }).orari).filter((o) => o.cosa === "Cena").map((o) => o.dove), ["Lanterna"]);
  assertEquals(lista(vede([{ nome: "Cena", giorno: "2027-01-17" }], { pasti: "", convocazioni: dueCene }).orari).filter((o) => o.cosa === "Cena").map((o) => o.dove), ["Bar Faro"]);
});

Deno.test("un giorno a parole nella colonna Ora vale anche per le righe sotto, e quello del concerto no", () => {
  for (const ora of ["domenica 17:00", "dom 17:00", "17 gennaio 17:00", "domenica", "domani 17:00"]) {
    senza(vede(CENA, { pasti: "", convocazioni: orari(riga(ora, "Prove"), riga("20:00", "Cena", "", "Bar Faro")) }), "faro", "20:00");
  }
  assert(cose(vede(CENA, { pasti: "", convocazioni: orari(riga("sab 17:00", "Prove"), riga("20:00", "Cena", "", "Bar Faro")) })).includes("Cena"));
});

Deno.test("una riga che comincia con un altro giorno è un'intestazione anche se continua", () => {
  for (const testa of ["Domenica 17/01, concerto ore 21:00", "Domenica 17/01: teatro di Montelago", "17/01 ore 21 concerto", "## Pasti di domenica: si replica alle 17:00"]) {
    senza(vede(CENA, { pasti: testa + "\nCena: 20:00, Bar Faro", convocazioni: "" }), "faro");
  }
  senza(vede(CENA, { pasti: "", convocazioni: orari(riga("", "17/01", "", "Teatro"), riga("20:00", "Cena", "", "Bar Faro")) }), "faro");
  senza(vede(CENA, { pasti: "", convocazioni: "Domenica 17/01, concerto ore 21:00\n" + orari(riga("20:00", "Cena", "", "Bar Faro")) }), "faro");
  /* il giorno del concerto in testa non copre niente */
  assertEquals(voci(vede(CENA, { pasti: "Sabato 16/01, concerto ore 21:00\nCena: 18:30, Osteria", convocazioni: "" })), ["Cena: 18:30, Osteria"]);
});

Deno.test("una riga piena di spazi non rallenta il filtro", () => {
  const lunga = "via" + " ".repeat(5000) + "x";
  const da = performance.now();
  vede(CENA, { pasti: "Cena: 18:30, " + lunga, convocazioni: orari(riga("18:30", "Cena", "", lunga, lunga)) });
  assert(performance.now() - da < 3000, "lento: " + Math.round(performance.now() - da) + " ms");
});

/* ───── terza rilettura (01/01): giorni scritti fuori posto e pasti dal nome insolito ───── */
const sottoUn = (ora: string, cosa = "Prove", segni: Segno[] = CENA) => vede(segni, { pasti: "Cena: 18:30, Osteria Lanterna", convocazioni: orari(riga(ora, cosa), riga("20:00", "Cena", "", "Bar Faro")) });

Deno.test("la data del giorno dopo nella cella dell'ora vale per le righe sotto, dovunque sia scritta", () => {
  for (const ora of ["17:00 (17/01)", "17:00 del 17/01", "**17/01** 17:00", "(17/01) 17:00", "il 17/01 ore 17:00", "2027-01-17 17:00", "17 gen 17:00", "17 genn. 17:00", "Jan 17 17:00", "17th January 17:00", "Sun 17:00", "il 17 ore 17:00", "secondo giorno 17:00", "2° giorno 17:00", "day two 17:00", "secondo giorno", "2° giorno"]) {
    senza(sottoUn(ora), "faro", "20:00");
    senza(sottoUn(ora, "Prove", [{ nome: "Cena", giorno: "2027-01-16" }]), "faro", "20:00");
  }
});

Deno.test("il giorno del concerto, comunque sia scritto, non copre niente", () => {
  for (const ora of ["17:00 (16/01)", "sabato 16 gennaio 17:00", "16 gen 17:00", "Sat 17:00", "Saturday Jan 16 17:00", "il 16 ore 17:00", "2027-01-16 17:00"]) {
    assertEquals(lista(sottoUn(ora).orari).filter((o) => o.cosa === "Cena").map((o) => o.ora), ["20:00"], ora);
  }
  assertEquals(cose(vede(CENA, { pasti: "", convocazioni: orari(riga("sabato 16 gennaio 18:30", "Cena")) })), ["Cena"]);
});

Deno.test("il segno con la data trova il pasto anche se il giorno è scritto per esteso", () => {
  const r = vede([{ nome: "Cena", giorno: "2027-01-17" }], { pasti: "Cena: 17 gennaio ore 20:00, Bar Faro", convocazioni: "" });
  assertEquals(voci(r), ["Cena: 17 gennaio ore 20:00, Bar Faro"]);
  senza(vede([{ nome: "Cena", giorno: "2027-02-17" }], { pasti: "Cena: 17 gennaio ore 20:00, Bar Faro", convocazioni: "" }), "faro");
});

Deno.test("«2 set» è una parte del concerto, «17 set» è settembre; una conferma «il 12» non è un giorno", () => {
  const conv = (cosa: string) => sottoUn("17:00", cosa);
  for (const cosa of ["Prove dei 2 set", "Prove, confermate il 12"]) assert(cose(conv(cosa)).includes("Cena"), cosa);
  senza(conv("Prove 17 set"), "faro");
});

Deno.test("un altro giorno scritto in «Cosa» vale per le righe sotto, non per quelle sopra né per quelle con la loro data", () => {
  for (const cosa of ["Prove 17/01", "17/01 Prove", "Domenica: prove", "Prove di domenica", "Giorno 2", "Replica del 17 gennaio"]) senza(sottoUn("17:00", cosa), "faro", "20:00");
  for (const nota of ["domenica", "17/01", "17 gennaio, mattina"]) senza(vede(CENA, { pasti: "", convocazioni: orari(riga("17:00", "Prove", "", "", nota), riga("20:00", "Cena", "", "Bar Faro")) }), "faro");
  const sopra = vede(CENA, { pasti: "", convocazioni: orari(riga("18:30", "Cena", "", "Lanterna"), riga("23:30", "Partenza per la replica di domenica")) });
  assertEquals(lista(sopra.orari)[0].dove, "Lanterna");
  const datata = vede([{ nome: "Cena", giorno: "2027-01-17" }], { pasti: "", convocazioni: orari(riga("17:00", "Prove di domenica"), riga("17/01 20:00", "Cena", "", "Bar Faro")) });
  assertEquals(lista(datata.orari)[1].dove, "Bar Faro");
  /* la data della riga è già quella ereditata: non c'è niente da coprire */
  assertEquals(cose(vede([{ nome: "Cena", giorno: "2027-01-17" }], { pasti: "", convocazioni: orari(riga("17/01 17:00", "Prove del 17/01"), riga("20:00", "Cena")) })), ["Prove del 17/01", "Cena"]);
});

Deno.test("nei Pasti una riga che non è un pasto e parla di un altro giorno copre ciò che viene sotto", () => {
  for (const testa of ["Replica di domenica: ore 17:00", "Secondo giorno:", "17 gen:", "Si replica alle 17:00 del 17/01"]) senza(vede(CENA, { pasti: testa + "\nCena: 20:00, Bar Faro", convocazioni: "" }), "faro");
  assertEquals(voci(vede(CENA, { pasti: "Cena: 18:30, Osteria\nReplica di domenica: ore 17:00", convocazioni: "" })), ["Cena: 18:30, Osteria"]);
  /* un altro pasto col suo giorno, una nota: non sono intestazioni */
  for (const sopra of ["Pranzo di domenica: 13:00, casa", "Nota: confermata da lunedì"]) assertEquals(voci(vede(CENA, { pasti: sopra + "\nCena: 18:30, Osteria", convocazioni: "" })), ["Cena: 18:30, Osteria"], sopra);
});

Deno.test("un pasto dal nome insolito non esce da una riga che parla d'altro", () => {
  const pasti = "Cena: 18:30, Lanterna\nGrigliata: 14:00, Malga Alta";
  for (const conv of [riga("13:30", "Prove e grigliata", "", "Malga Alta"), riga("13:45", "Partenza per la grigliata", "", "Malga Alta"), riga("12:00", "Prove", "", "", "poi grigliata alle 14 in Malga Alta"), riga("12:00", "Fine prove", "", "Malga Alta per la grigliata"), riga("14:00", "Pausa", "Grigliata tecnici", "Malga Alta")]) {
    senza(vede(CENA, { pasti, convocazioni: orari(conv) }), "grigliata", "malga");
  }
  const r = vede(CENA, { pasti, convocazioni: orari(riga("13:45", "Partenza per la grigliata")) });
  assertEquals(lista(r.orari).map((o) => [o.ora, o.nascosta]), [["13:45", true]]);   // la riga resta, con la sua ora
  for (const logistica of ["Scarico: dopo la grigliata delle 14:00 in Malga Alta", "Navetta: 13:45 per la grigliata in Malga Alta"]) senza(vede(CENA, { pasti, convocazioni: "", logistica }), "grigliata", "malga");
  const scaletta = "| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n|  | Grigliata 14:00 |  |  |\n| 1 | Neve sui tetti |  | poi grigliata alle 14 |";
  const s = vede(CENA, { pasti, convocazioni: "", scaletta }, TUTTE, { titolo: "Grigliata ore 14:00", scaletta_note: true });
  senza(s, "grigliata");
  assert(JSON.stringify(s.scaletta).includes("Neve sui tetti"));
  /* su «Tutti» non cambia niente */
  assert(JSON.stringify(vede(null, { pasti, convocazioni: orari(riga("13:45", "Partenza per la grigliata", "", "Malga Alta")) }).orari).includes("Malga Alta"));
});

Deno.test("il nome insolito di un pasto non esce nemmeno dalle scritte del palco e dal nome della versione", () => {
  const d = dati(CENA, { pasti: "Grigliata: 14:00, Malga Alta", convocazioni: "" }), doc = structuredClone(d.documento) as { variants: { id: string; name: string; state: Rec }[] };
  for (const v of doc.variants) { v.name = "Grigliata ore 14:00"; v.state.titolo = "Grigliata ore 14:00"; v.state.zones = [{ label: "Grigliata 14:00" }, { label: "Regia" }]; }
  const r = rispostaCollaboratore({ ...d, documento: doc }, "s") as Rec;
  senza(r, "grigliata");
  assert(JSON.stringify(r.palco).includes("Regia"));
});

Deno.test("altri modi di dire un gruppo o una seconda ora dentro un pasto segnato", () => {
  for (const coda of ["i musicisti da Faro", "la banda da Faro", "il quartetto da Faro", "il solista da Faro", "gli orchestrali da Faro", "musicians at Faro", "il resto da Faro", "dalle 21 da Faro", "h21 da Faro", "9 pm Faro", "18:30/20:00 Faro"]) {
    senza(vede(CENA, { pasti: "Cena: 18:30, Lanterna; " + coda, convocazioni: orari(riga("18:30", "Cena", "", "", coda)) }), "faro");
  }
  /* due ore divise da una barra sono due ore; un pasto scritto solo in «Chi» è un pasto */
  senza(vede(CENA, { pasti: "Cena: 18:30/20:00, Faro", convocazioni: "" }), "faro");
  assertEquals(vede(CENA, { pasti: "", convocazioni: orari(riga("19:30", "Intervallo", "Cena orchestra", "Bar Faro")) }).orari, []);
  for (const cena of ["Cena: 18:30, Osteria, per le 8 persone", "Cena: 6:30 pm, Osteria"]) assertEquals(voci(vede(CENA, { pasti: cena, convocazioni: "" })), [cena]);
});

/* ───── quarta rilettura (01/01): ciò che spariva a torto ───── */
Deno.test("nei Pasti il nome di una persona, di un gruppo o di un altro impegno non è un pasto: le convocazioni restano", () => {
  for (const [voce, cosa, chi] of [["Ugo: senza glutine", "Soundcheck", "Ugo"], ["Staff: 13:00 panini", "Montaggio", "Staff"], ["Solisti: 13:00, al sacco", "Prove", "Solisti"], ["Tecnici audio: 13:00", "Montaggio", "Tecnici audio"], ["Zizzi: senza lattosio", "Soundcheck", "Zizzi"], ["Concerto: 21:00", "Concerto", ""]]) {
    const r = vede(CENA, { pasti: "Cena: 18:30, Lanterna\n" + voce, convocazioni: orari(riga("16:00", cosa, chi), riga("18:30", "Cena")), scaletta: "| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n| 1 | Concerto per archi | " + (chi || "Ada") + " |  |" }, TUTTE, { titolo: "Concerto di Natale ore 21:00" });
    assertEquals([cose(r), lista(r.orari)[0].chi], [[cosa, "Cena"], chi || undefined], voce);
    assertEquals(lista(r.scaletta).map((b) => [b.titolo, b.chi]), [["Concerto per archi", chi || "Ada"]], voce);
    assertEquals((r.evento as Rec).titolo, "Concerto di Natale ore 21:00");
    assertEquals(voci(r), ["Cena: 18:30, Lanterna"]);   // e la sua riga nei Pasti resta fuori
  }
  /* anche quando la riga è tutta loro, senza un altro impegno accanto */
  for (const [voce, cosa] of [["Staff: 13:00 panini", "Staff"], ["Tecnici audio: 13:00", "Tecnici audio"]]) assertEquals(cose(vede(CENA, { pasti: voce, convocazioni: orari(riga("16:00", cosa, "", "Palco")) })), [cosa]);
  /* il catering accanto a uno scarico: la riga resta, la cella si copre */
  const s = vede(CENA, { pasti: "Cena: 18:30, Lanterna", convocazioni: orari(riga("15:00", "Scarico", "Catering")) });
  assertEquals(lista(s.orari).map((o) => [o.ora, o.cosa, o.chi]), [["15:00", "Scarico", undefined]]);
});

Deno.test("«mar 12/01» è martedì 12, non il 12 marzo", () => {
  const il = (data: string) => ({ eventi: { V1: { data, ora: "21:00" }, V2: { data, ora: "21:00" } } });
  for (const pasti of ["Cena: 18:30, Osteria", "Mar 12/01\nCena: 18:30, Osteria", "Martedì 12/01\nCena: 18:30, Osteria"]) {
    for (const ora of ["mar 12/01 17:00", "mar 12 ore 17:00", "mar 17:00", "ore 17 mar 12/01", "12 gen 17:00"]) assertEquals([voci(vede(CENA, { pasti, convocazioni: "" }, TUTTE, il("2027-01-12"))), cose(vede(CENA, { pasti: "", convocazioni: orari(riga(ora, "Prove"), riga("18:30", "Cena")) }, TUTTE, il("2027-01-12")))], [["Cena: 18:30, Osteria"], ["Prove", "Cena"]], pasti + ora);
  }
  const segno = [{ nome: "Cena", giorno: "2027-03-16" }], marzo = il("2027-03-16");
  senza(vede(segno, { pasti: "Cena: mar 16/02 19:30, Bar Faro", convocazioni: orari(riga("19:30", "Cena", "", "Bar Faro", "mar 16/02")) }, TUTTE, marzo), "faro");
  for (const quando of ["16 mar", "March 16", "16 marzo"]) assertEquals(voci(vede(segno, { pasti: `Cena: ${quando}, 19:30, Osteria`, convocazioni: "" }, TUTTE, marzo)).length, 1, quando);
});

Deno.test("sotto un pasto che comincia con un altro giorno, la cena senza data non si apre", () => {
  for (const ora of ["", "13:00"]) senza(vede(CENA, { pasti: "", convocazioni: orari(riga("21:00", "Concerto"), riga(ora, "17/01 pranzo"), riga("20:00", "Cena", "", "Bar Faro")) }), "faro");
});

/* ───── quinta rilettura (01/01) ───── */
Deno.test("un pasto dal nome insolito resta un pasto anche accanto a un altro impegno, con un gruppo o con un nome di battesimo", () => {
  const LOG = "Ristoro: 14:00 in Malga\nNavetta: 13:45 per il ristoro in Malga";
  for (const [pasti, ...righe] of [
    ["Ristoro: 14:00, Malga", riga("10:00", "Scarico", "Ristoro", "Retro"), riga("14:00", "Ristoro", "", "Malga")],
    ["Ristoro: in Malga", riga("10:00", "Scarico", "Ristoro", "Retro"), riga("14:00", "Ristoro", "", "Malga")],
    ["Ristoro: 14:00, Malga", riga("10:00", "Scarico", "Ristoro", "Retro")],
    ["Orchestra grigliata: 14:00, Malga", riga("14:00", "Orchestra grigliata", "", "Malga")],
    ["Staff ristoro: 14:30, Malga", riga("14:30", "Staff ristoro", "", "Malga")],
    ["Show cooking: 14:00, Malga", riga("14:10", "Show cooking", "", "Malga")],
    ["Margherita: 14:00, Malga", riga("14:10", "Margherita", "", "Malga")],
    ["Margherita: in Malga", riga("14:10", "Margherita", "", "Malga")],
    ["Staff: 13:00, Malga", riga("13:00", "Pausa", "Staff", "Malga")],
    ["Staff: 13:00, Malga", riga("13:00", "Staff", "", "Malga")],
    ["Ristoro: in Malga", riga("10:00", "Scarico", "Ristoro", "Retro"), riga("14:00", "Ristoro", "Band", "Malga")],
    ["Ristoro: in Malga", riga("10:00", "Scarico", "Ristoro", "Retro"), riga("14:00", "Ristoro in Malga", "", "Malga")],
    ["Margherita: in Malga", riga("14:10", "Margherita", "Band", "Malga")],
    ["Staff: 13:00, Malga", riga("13:00", "Pausa", "Staff, Solisti", "Malga")],
    ["Staff: 13:00, Malga", riga("13:00", "Riposo staff", "", "Malga")],
  ]) senza(vede(CENA, { pasti: "Cena: 18:30, Lanterna\n" + pasti, convocazioni: orari(...righe), logistica: pasti.startsWith("Ristoro") ? LOG : "" }), "malga");
  /* ma alla stessa ora il montaggio dello staff è un montaggio */
  assertEquals(cose(vede(CENA, { pasti: "Staff: 13:00, Malga", convocazioni: orari(riga("13:00", "Montaggio", "Staff", "Palco")) })), ["Montaggio"]);
});

Deno.test("chi ha una dieta scritta nei Pasti resta convocato: arrivo, accordatura, due nomi insieme", () => {
  const r = vede(CENA, { pasti: "Rossini: celiaco\nZizzi: vegetariano", convocazioni: orari(riga("15:00", "Arrivo", "Rossini", "Palco"), riga("15:30", "Accordatura pianoforte", "Zizzi"), riga("16:30", "Soundcheck", "Zizzi, Rossini")) });
  assertEquals(lista(r.orari).map((o) => [o.cosa, o.chi]), [["Arrivo", "Rossini"], ["Accordatura pianoforte", "Zizzi"], ["Soundcheck", "Zizzi, Rossini"]]);
  for (const cosa of ["Arrivo", "Accordatura", "Registrazione"]) assertEquals(cose(vede(CENA, { pasti: "Rossini: celiaco", convocazioni: orari(riga("15:00", cosa, "Rossini")) })), [cosa]);
  /* il nome di battesimo basta, anche se in «Chi» non c'è */
  assertEquals(cose(vede(CENA, { pasti: "Ugo: senza glutine", convocazioni: orari(riga("16:00", "Soundcheck di Ugo")) })), ["Soundcheck di Ugo"]);
  const due = vede(CENA, { pasti: "Rossini: celiaco\nZizzi: vegetariano", convocazioni: orari(riga("16:30", "Soundcheck", "Zizzi, Rossini")) });
  assertEquals(lista(due.orari).map((o) => o.chi), ["Zizzi, Rossini"]);
});

Deno.test("«sab 23» con il concerto di sabato 16 è un altro giorno", () => {
  const il = (data: string) => ({ eventi: { V1: { data, ora: "21:00" }, V2: { data, ora: "21:00" } } });
  for (const [data, altro, suo] of [["2027-01-16", "sab 23", "sab 16"], ["2027-01-16", "sabato 23", "sabato 16"], ["2027-01-12", "mar 19", "mar 12"], ["2027-01-12", "martedì 19", "martedì 12"]]) {
    const segno = [{ nome: "Cena", giorno: data }], con = (nota: string) => vede(segno, { pasti: "", convocazioni: orari(riga("19:30", "Cena", "", "Nuvola", nota)) }, TUTTE, il(data));
    senza(con(altro), "nuvola"); assertEquals(cose(con(suo)), ["Cena"], suo);
  }
});

/* ───── 01/01/2027: la regola è rovesciata. Passa ciò che di certo non è un pasto; il resto si copre ───── */
const fuori = (pasti: string, righe: string[], segni: Segno[] = CENA, altro: Record<string, string> = {}) => vede(segni, { pasti: pasti + "\nCena: 18:30, Lanterna", convocazioni: orari(...righe), ...altro });

Deno.test("il pasto diviso fra «Cosa» e «Chi», col nome che sembra un impegno o con una data in mezzo, non esce", () => {
  for (const segni of [CENA, []]) {
    senza(fuori("Margherita: in Malga", [riga("14:10", "Pausa", "Margherita", "Malga")], segni), "margherita", "malga", "14:10");
    senza(fuori("Ristoro: in Malga", [riga("10:00", "Scarico", "Ristoro", "Retro"), riga("14:00", "Pausa", "Ristoro", "Malga")], segni, { logistica: "Navetta: 13:45 per il ristoro in Malga" }), "ristoro", "malga", "14:00");
    senza(fuori("Ristoro band: in Malga", [riga("10:00", "Scarico", "Ristoro band", "Retro"), riga("14:00", "Ristoro", "Band", "Malga")], segni), "ristoro", "malga", "14:00");
    senza(fuori("Margherita band: in Malga", [riga("14:10", "Margherita", "Band", "Malga")], segni), "margherita", "malga", "14:10");
    senza(fuori("Show cooking: in Malga", [riga("10:00", "Scarico", "Show cooking", "Retro"), riga("14:00", "Show cooking", "", "Malga")], segni), "cooking", "malga", "14:00");
    senza(fuori("Staff band: 13:00, Malga", [riga("13:00", "Staff 16/01", "Band", "Malga")], segni), "malga", "13:00");
    senza(fuori("Ristoro: in Malga", [riga("14:00", "Intervallo", "Ristoro", "Malga")], segni), "ristoro");
  }
  senza(vede(CENA, { pasti: "Ristoro: in Malga\nCena: 18:30, Lanterna, dopo il ristoro in Malga", convocazioni: orari(riga("10:00", "Scarico", "Ristoro", "Retro")) }), "ristoro", "malga");
});

Deno.test("una riga che non si sa che cos'è resta con la sua ora e basta; un impegno certo si legge", () => {
  const r = fuori("Ristoro: in Malga", [riga("11:00", "Aperipizza", "Band", "Bar Faro", "in fondo"), riga("12:00", "Soundcheck", "Band", "Palco")]);
  assertEquals(lista(r.orari).map((o) => [o.ora, o.cosa, o.chi, o.dove, o.nota, o.nascosta]), [["11:00", "Visibile al titolare", undefined, undefined, undefined, true], ["12:00", "Soundcheck", "Band", "Palco", undefined, undefined]]);
  for (const cosa of ["Arrivo", "Scarico e montaggio", "Line check", "Band a leggio", "Prova generale", "Apertura porte", "Concerto", "Smontaggio", "Transfer", "Foto di gruppo", "Consegna camerini", "Accordatura archi", "Tutti sul palco", "Orchestra"]) {
    assertEquals(cose(fuori("Ristoro: 13:00, in Malga", [riga("16:30", cosa, "Ugo", "Palco")])), [cosa]);
  }
});

Deno.test("una riga sconosciuta all'ora o nel posto di un pasto non suo sparisce; una persona col pasto suo resta convocata", () => {
  assertEquals(cose(fuori("Ristoro: 14:00, in Malga", [riga("14:00", "Relax"), riga("15:00", "Relax", "", "Malga"), riga("16:00", "Relax", "", "Palco")])), ["Visibile al titolare"]);
  assertEquals(lista(fuori("Ugo: 13:00, panini", [riga("16:00", "Arrivo", "Ugo", "Palco")]).orari).map((o) => [o.cosa, o.chi]), [["Arrivo", "Ugo"]]);
  const r = fuori("Ristoro: in Malga", [riga("17:00", "Prove e cena", "", "Bar Faro")]);
  assertEquals(lista(r.orari).map((o) => [o.ora, o.nascosta, o.dove]), [["17:00", true, undefined]]);
});

Deno.test("lista dei pasti vuota: lo stesso segno a chi è su «dove è segnato» e a chi li vede tutti; a interruttore spento niente", () => {
  const r = (pasti: string, x: Record<string, unknown>) => rispostaCollaboratore({ parti: ["pasti"], sezioni: { pasti }, ...x }, "s", false) as Record<string, unknown>;
  const suo = r("Cena: 19:45", { pasti_accesi: true, pasti_solo: true, pasti_segnati: [] }), vuota = r("", { pasti_accesi: true });
  assertEquals(suo, vuota); assertEquals(suo.pasti_vuoto, true);
  assertEquals("pasti_vuoto" in r("Cena: 19:45", { pasti_accesi: true }), false); assertEquals("pasti_vuoto" in r("", {}), false);
});

/* rilettura del 01/01/2027: ciò che racconta il pasto di un altro senza nominarlo. «Lanterna» è il posto della cena segnata, «Zeta» quello del pranzo che non lo è */
Deno.test("ora e posto di un pasto non suo non escono da nessuna parte: orari, note, scaletta, logistica, testo della cena segnata", () => {
  const PRANZO = "Pranzo: 13:00, Zeta\nCena: 18:30, Lanterna", via = (pasti: string, sezioni: Record<string, string>, parole: RegExp, segni: Segno[] = CENA) => { const r = vede(segni, { pasti, ...sezioni }); assert(!parole.test(JSON.stringify({ ...r, segno: "" })), JSON.stringify([pasti, sezioni, r.orari, r.scaletta, r.logistica, r.pasti])); return r; };
  for (const x of [riga("13:00", "Intervallo", "Band", "Zeta"), riga("12:45", "Ritrovo", "Band", "Zeta"), riga("12:45", "Partenza per Zeta"), riga("12:45", "Navetta", "Band", "dal teatro a Zeta"), riga("14:00", "Rientro da Zeta"), riga("10:00", "Prove", "Band", "Palco", "alle 13 tutti da Zeta"), riga("10:00", "Scarico", "Band, poi Zeta"), riga("10:00", "Prove, alle 13 da Zeta")]) via(PRANZO, { convocazioni: orari(x, riga("18:30", "Cena", "", "Lanterna")) }, /zeta|13:00|alle 13/i);
  via("Ristoro: 13:00, Zeta\nCena: 18:30", { convocazioni: orari(riga("13:00", "Intervallo", "Ristoro", "Zeta")) }, /zeta|13:00|ristoro/i);
  via("Call di mezzogiorno: 12:00\nCena: 18:30", { convocazioni: orari(riga("10:00", "Prove", "", "", "a mezzogiorno pausa")) }, /mezzogiorno/i);
  via("Ristoro: 13:00\nCena: 18:30", { convocazioni: orari(riga("13:00", "Intervallo", "Ristoro", "Cortile")) }, /13:00|cortile|ristoro/i);
  via(PRANZO, { convocazioni: orari(riga("10:00", "Prove", "Band", "Palco", "pausa alle 13:00")) }, /alle 13/i);
  via("Pranzo: 12:00\nCena: 18:30", { convocazioni: orari(riga("10:00", "Prove", "", "", "a mezzogiorno pausa")) }, /mezzogiorno/i);
  via("", { logistica: "Dopo le prove si va a pranzo" }, /pranzo/i);
  via("Zuppetta: 13:00\nCena: 18:30", { convocazioni: orari(riga("15:00", "Prove e zuppetta")) }, /zuppetta/i);
  assertEquals(cose(vede(CENA, { pasti: PRANZO, convocazioni: orari(riga("13:00", "Orchestra", "", "Palco"), riga("21:00", "Concerto")) })), ["Concerto"]);   // l'orchestra all'ora del pranzo: può essere il pranzo
  assertEquals(cose(vede(CENA, { pasti: "Arrivo goloso: 13:00\nCena: 18:30", convocazioni: orari(riga("14:00", "Arrivo goloso", "Band"), riga("21:00", "Concerto")) })), ["Concerto"]);
  via("Convivio: 13:00\nCena: 18:30", { logistica: "Navetta: per il convivio", scaletta: "| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n| 1 | Convivio alle 15 |  |  |\n| 2 | Neve |  | poi convivio |" }, /convivio/i);
  via("Convivio: 13:00\nCena: 18:30", { convocazioni: orari(riga("10:00", "Prove", "Band", "Palco", "poi convivio")) }, /convivio/i);
  assertEquals(voci(vede([{ nome: "Cena", giorno: "2027-01-16" }], { pasti: "Cena: Lanterna, 16/01 e 17/01" })), []);   // un pasto solo per due giorni: il segno ne vale uno
  via("Pranzo: 13:00, bar del teatro\nCena: 18:30", { convocazioni: orari(riga("12:45", "Ritrovo", "Band", "Bar del teatro"), riga("13:00", "Intervallo", "", "Teatro")) }, /bar|13:00/i);
  via("Pranzo: 13:00, da Luisa\nCena: 18:30", { convocazioni: orari(riga("12:45", "Ritrovo", "Band", "da Luisa")), logistica: "Navetta: da Luisa al teatro" }, /luisa/i);
  via("", { convocazioni: orari(riga("13:00", "Pranzo", "Band", "Zeta"), riga("12:45", "Navetta", "Band", "a Zeta")), logistica: "Navetta: per il pranzo da Zeta" }, /zeta|13:00|pranzo/i);
  via("Cena direttore: 20:00, Zeta\nCena: 18:30", { convocazioni: orari(riga("21:30", "Rientro dopo cena direttore")) }, /direttore|zeta/i);
  via(PRANZO, { scaletta: "| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n|  | Pausa pranzo da Zeta |  |  |\n| 1 | Neve |  | poi tutti da Zeta |" }, /zeta|pranzo/i);
  for (const l of ["Navetta: per il pranzo da Zeta", "Navetta: alle 12:45 dal teatro a Zeta", "Parcheggio: dietro il ristorante Zeta", "Dopo le prove si va a pranzo da Zeta"]) via(PRANZO, { logistica: l }, /zeta|pranzo/i);
  for (const c of ["(a mezzogiorno panini da Zeta)", "; prima tutti da Zeta", "; secondo turno al Faro", "(la mattina brioche al Faro)", "; gli ottoni al Faro"]) assertEquals(voci(via("Pranzo: 13:00, Zeta\nCena: 18:30, Lanterna" + c, { convocazioni: orari(riga("18:30", "Cena", "", "Lanterna", "a mezzogiorno panini da Zeta")) }, /zeta|faro|mezzogiorno/i)).some((v) => /Lanterna/.test(v)), false, c);
  via("Cena 16/01: 18:30, Lanterna\nCena 17/01: 20:00, Faro", { convocazioni: orari(riga("18:30", "Cena", "", "Lanterna"), riga("17/01 19:45", "Navetta", "", "al Faro")) }, /faro/i, [{ nome: "Cena", giorno: "2027-01-16" }]);
});

Deno.test("e le righe innocenti restano: il concerto accanto a «Cena dopo concerto», le vie e le sale, l'ora della cena segnata, i brani che parlano di cibo", () => {
  const S = [riga("15:00", "Orchestra", "", "Via Verdi 5"), riga("16:00", "Prove", "", "Sala grande"), riga("18:30", "Prevendita", "", "Atrio"), riga("18:30", "Cena", "", "Lanterna"), riga("21:00", "Concerto", "", "Teatro")], tutte = ["Orchestra", "Prove", "Prevendita", "Cena", "Concerto"];
  for (const altro of ["Cena dopo concerto: 23:30, Zeta", "Pranzo prima delle prove: 13:00", "Si mangia dopo le prove", "Ugo: senza glutine", "Merenda: 16:30, sala piccola"]) assertEquals(cose(vede(CENA, { pasti: "Cena: 18:30, Lanterna, via Roma 3\n" + altro, convocazioni: orari(...S) })), tutte, altro);
  assertEquals(voci(vede(CENA, { pasti: "Pranzo: 13:00, Zeta, via Roma 3\nCena: 18:30, Lanterna, via Roma 3" })), ["Cena: 18:30, Lanterna, via Roma 3"]);
  assertEquals(lista(vede(CENA, { pasti: "Merenda: 16:30, tavolo piccolo\nCena: 18:30", convocazioni: orari(riga("15:00", "Prove", "", "Palco piccolo")) }).orari).map((o) => o.dove), ["Palco piccolo"]);
  const r = vede(CENA, { pasti: "Pranzo: 13:00, Zeta\nCena: 18:30, Lanterna, via Roma 3", scaletta: "| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n| 1 | Colazione da Tiffany |  | luce blu |", logistica: "Hotel: Albergo Gamma, via Roma 2\nScarico: dal retro" });
  assertEquals(lista(r.scaletta).map((b) => [b.titolo, b.nota]), [["Colazione da Tiffany", "luce blu"]]); assertEquals(lista(r.logistica).map((v) => v.testo), ["Albergo Gamma, via Roma 2", "dal retro"]);
});

Deno.test("cibo accanto a un impegno, non scritto nei Pasti: resta solo l'ora, qualunque sia la riga prima", () => {
  const r = fuori("Ristoro: in Malga", [riga("11:00", "Show cooking", "", "Bar Faro"), riga("12:00", "Foto e focaccia", "", "Bar Faro"), riga("13:00", "Foto e focaccia", "", "Bar Faro"), riga("15:00", "Foto", "", "Palco")]);
  assertEquals(cose(r), ["Visibile al titolare", "Visibile al titolare", "Visibile al titolare", "Foto"]);
  senza(r, "cooking", "focaccia", "faro");
});

Deno.test("un impegno certo alla stessa ora e in un posto dal nome comune resta: si copre solo dov'è; un intervallo no", () => {
  for (const [pasto, ora, cosa, dove] of [["Pranzo tecnici: 13:00, sala prove", "13:00", "Prove archi", "Sala grande"], ["Aperitivo sponsor: 20:00, bar del teatro", "20:00", "Apertura porte", "Teatro"],
    ["Pranzo coro: 13:00, nei camerini", "13:00", "Trucco e parrucco", "Camerini"], ["Pranzo: 13:00, Girasole, via Mazzini 4", "13:00", "Scarico", "Via Verdi 2"], ["Pranzo solisti: 13:00, hotel Aurora", "13:00", "Transfer", "Hotel Miramonti"],
    ["Buffet sponsor: 21:00, foyer del teatro", "21:00", "Concerto", "Teatro"]]) {
    const o = lista(fuori(pasto, [riga(ora, cosa, "", dove)]).orari).find((x) => x.ora === ora)!;
    assertEquals([o?.cosa, o?.dove === dove], [cosa, false], pasto);
  }
  for (const cosa of ["Intervallo", "Pausa", "Break band"]) assertEquals(lista(fuori("Pranzo: 13:00, nei camerini", [riga("13:00", cosa, "", "Camerini")]).orari).filter((x) => x.ora === "13:00"), [], cosa);
  senza(fuori("Pranzo: 13:00, mensa Girasole", [riga("13:00", "Ritrovo", "", "Mensa Girasole")]), "girasole", "mensa");
});

Deno.test("l'ora di un pasto scritta «13-14» o «13,30» vale come un'ora; autisti, facchini e famiglie mangiano per conto loro; le scritte del palco non dicono ora e posto", () => {
  for (const [pasto, nota] of [["Pranzo: 13-14, Girasole", "stop alle 13"], ["Pranzo ore 13,30: Girasole", "stop alle 13.30"], ["Pranzo: 13,30", "stop alle 13:30"]]) {
    const r = fuori(pasto, [riga("10:00", "Prove", "", "Palco", nota)]); assertEquals(lista(r.orari).find((x) => x.ora === "10:00")?.cosa, "Prove"); senza(r, "stop alle 13");
  }
  assertEquals(lista(fuori("Pranzo: 12-14 persone", [riga("10:00", "Prove", "", "Palco", "stop alle 12")]).orari).find((x) => x.ora === "10:00")?.nota, "stop alle 12", "un numero di persone non è un'ora");
  assertEquals(lista(fuori("Pranzo ore 13,30: Girasole", [riga("10:00", "Prove", "", "Palco", "stop alle 13")]).orari).find((x) => x.ora === "10:00")?.nota, "stop alle 13", "«13,30» non è anche le 13");
  for (const chi of ["autisti in hotel", "facchini al bar", "volontari a casa", "le famiglie da Gina"]) senza(vede(CENA, { pasti: "Cena: 19:00, Lanterna, " + chi }), chi);
  const palco = (label: string) => {
    const d = dati(CENA, { pasti: "Pranzo: 13:00, Girasole\nCena: 18:30, Lanterna" }), doc = structuredClone(d.documento) as { variants: { state: Rec }[] };
    for (const v of doc.variants) v.state.zones = [{ label }, { label: "Regia" }];
    const t = JSON.stringify((rispostaCollaboratore({ ...d, documento: doc }, "s") as Rec).palco); assert(t.includes("Regia")); return t;
  };
  assert(!palco("Ore 13 Girasole").includes("Girasole")); assert(!palco("alle 13 tutti qui").includes("alle 13")); assert(palco("DI 13 Girasole").includes("DI 13"), "senza un'ora resta");
  const insolito = (label: string) => { const d = dati(CENA, { pasti: "Ristoro: 13:00, Girasole\nCena: 18:30, Lanterna" }), doc = structuredClone(d.documento) as { variants: { state: Rec }[] }; for (const v of doc.variants) v.state.zones = [{ label }]; return JSON.stringify((rispostaCollaboratore({ ...d, documento: doc }, "s") as Rec).palco); };
  assert(!insolito("Ristoro ore 15").includes("Ristoro"), "un nome insolito con un'ora, anche se non è la sua"); assert(insolito("Zona ristoro").includes("Zona ristoro"));
});

Deno.test("seconda rilettura: chi è nel nome del posto non mangia al posto suo; chi mangia per conto suo sì", () => {
  for (const t of ["20:00, Trattoria La Famiglia", "20:00, Lanterna, servono i volontari", "20:00, Lanterna, passare dalla sicurezza", "20:00, Lanterna, chiedere agli autisti la strada", "20:00, Osteria dei Volontari"]) assertEquals(voci(vede(CENA, { pasti: "Cena: " + t, convocazioni: orari(riga("21:00", "Concerto")) })), ["Cena: " + t], t);
  for (const t of ["20:00, Lanterna, per la famiglia", "20:00, Lanterna, con autisti", "20:00, solo volontari", "20:00, anche la sicurezza", "20:00, buffet servito ai volontari", "20:00, panini in hotel agli autisti", "20:00, in pizzeria i volontari", "20:00, bar per autisti"]) assertEquals(voci(vede(CENA, { pasti: "Cena: " + t, convocazioni: orari(riga("21:00", "Concerto")) })), ["Cena: Visibile al titolare"], t);
});

Deno.test("seconda rilettura: un impegno che parla di cibo, o un ritrovo, all'ora e nel posto di un pasto non suo sparisce; il montaggio no", () => {
  const con = (cosa: string, chi = "tecnici") => lista(vede(CENA, { pasti: "Pranzo: 13:00, foyer\nCena: 18:30, Lanterna", convocazioni: orari(riga("13:00", cosa, chi, "Foyer"), riga("21:00", "Concerto")) }).orari);
  for (const cosa of ["Montaggio catering", "Allestimento buffet", "Ritrovo", "Appuntamento"]) assertEquals(con(cosa).map((o) => o.cosa), ["Concerto"], cosa);
  const resta = con("Montaggio luci"); assertEquals([resta[0].cosa, resta[0].dove], ["Montaggio luci", undefined]);
});

Deno.test("seconda rilettura: «Pranzo: 13, camerini», «13h30», «13 e 30» sono un'ora", () => {
  for (const [p, o, nome = "Pranzo"] of [["13, camerini", "13:00"], ["13h30, camerini", "13:30"], ["13 e 30, camerini", "13:30"], ["13h, camerini", "13:00"], ["13, camerini", "13:00", "Pranzo 2"], ["13, camerini", "13:00", "Pranzo turno 1"], ["13-14h, camerini", "13:00"], ["13,30h, camerini", "13:30"], ["13,30, camerini", "13:30"]]) {
    const r = vede(CENA, { pasti: `${nome}: ${p}\nCena: 18:30, Lanterna`, convocazioni: orari(riga(o, "Intervallo", "Band", "Camerini"), riga("21:00", "Concerto")), logistica: `Navetta: alle ${o}` });
    assertEquals(cose(r), ["Concerto"], p); senza(r, o);
  }
  assertEquals(cose(vede(CENA, { pasti: "Pranzo: 8 persone, camerini\nCena: 18:30, Lanterna", convocazioni: orari(riga("08:00", "Montaggio", "Band", "Palco"), riga("21:00", "Concerto")) })), ["Montaggio", "Concerto"]);
});

Deno.test("terza rilettura: i minuti di «12:15» non sono un'ora, e gli altri impegni restano interi", () => {
  for (const m of ["12:15", "12:10", "12:20"]) {
    const o = m.slice(3) + ":00", r = vede(CENA, { pasti: `Pranzo: ${m}, camerini\nCena: 18:30, Lanterna`, convocazioni: orari(riga(o, "Band", "", "Palco"), riga(o, "Soundcheck", "Band", "Camerini")), logistica: "Navetta: alle " + o });
    assertEquals(lista(r.orari).map((x) => [x.cosa, x.dove]), [["Band", "Palco"], ["Soundcheck", "Camerini"]], m); assert(JSON.stringify(r.logistica).includes(o), m);
  }
});

Deno.test("quarta rilettura: «confermato il 2027-01-12» non è il giorno: con due cene il segno non sa quale, e non esce nessuna", () => {
  const due = vede(CENA, { pasti: "Cena: 20:00, Lanterna, confermato il 2027-01-12\nCena: 13:30, Girasole" }); senza(due, "13:30", "girasole", "lanterna");
});

Deno.test("quarta rilettura: «Pranzo:13:00», «13 circa», «13 (camerini)» sono un'ora", () => {
  for (const p of ["Pranzo:13:00, camerini", "Pranzo 2:13:00, camerini", "Pranzo del 16:13:00, camerini", "Pranzo:13, camerini", "Pranzo:13.00, camerini", "Pranzo: 13 circa, camerini", "Pranzo: 13 (camerini)", "Pranzo: 13 - camerini", "Pranzo: 13. Camerini", "Pranzo: 13,00. Camerini", "Pranzo: alle 13. Camerini", "Pranzo 2:13h, camerini", "Pranzo 2:13-14, camerini"]) {
    const r = vede(CENA, { pasti: p + "\nCena: 18:30, Lanterna", convocazioni: orari(riga("13:00", "Intervallo", "Band", "Camerini"), riga("21:00", "Concerto")), logistica: "Navetta: alle 13:00" });
    assertEquals(cose(r), ["Concerto"], p); senza(r, "13:00");
  }
});

Deno.test("quinta rilettura: i minuti di «19:20 circa» e «12:15-13» non sono un'ora", () => {
  const r = vede(CENA, { pasti: "Cena: 19:20 circa, Lanterna\nCena orchestra: 20:00", convocazioni: orari(riga("20:00", "Cena", "", "Faro"), riga("21:00", "Concerto")) }); senza(r, "faro"); assertEquals(cose(r), ["Concerto"]);
  for (const p of ["12:15 circa, camerini", "12:15-13, camerini", "12:15 - 13:00, camerini"]) assertEquals(cose(vede(CENA, { pasti: `Pranzo: ${p}\nCena: 18:30, Lanterna`, convocazioni: orari(riga("15:00", "Prove", "Orchestra", "Camerini"), riga("21:00", "Concerto")) })), ["Prove", "Concerto"], p);
});

Deno.test("quinta rilettura: un'intestazione di un altro giorno copre le righe sotto anche se finisce con un'ora", () => {
  for (const t of ["Pasti per il 18/01, dalle 13:", "Cene di domenica 18/01, dalle 13:", "Cena del 18/01 dalle 20:", "Cene di domenica 18/01, dalle 13"]) senza(vede(CENA, { pasti: t + "\nCena: 20:00, Faro" }), "faro", "20:00");
  senza(vede(CENA, { pasti: "Cena: 20:00", convocazioni: "Cena di domenica 18/01, dalle 20.\n" + orari(riga("20:00", "Cena", "", "Faro")) }), "faro");
});

Deno.test("quinta rilettura: «in hotel famiglia di Tullio» è dove mangia altra gente", () => {
  for (const t of ["in hotel famiglia di Tullio", "in hotel famiglia e amici", "al ristorante famiglia con bambini", "al bar famiglia Conti"]) senza(vede(CENA, { pasti: "Cena: 20:00, Lanterna; " + t }), t);
});

Deno.test("quarta rilettura: «Ristorante Famiglia Rossi» e «serviti dai volontari» restano la cena segnata", () => {
  for (const t of ["20:00, Ristorante Famiglia Rossi", "20:00, Lanterna, serviti dai volontari"]) assert(JSON.stringify(vede(CENA, { pasti: "Cena: " + t }).pasti).includes(t), t);
});

Deno.test("terza rilettura: «serviti gli autisti», «Ristorante volontari» sono il pasto di qualcun altro; l'acqua di un impegno no", () => {
  const con = (pasti: string, ...r: string[]) => vede(CENA, { pasti: "Cena: 20:00, Lanterna\n" + pasti, convocazioni: orari(...r, riga("21:00", "Concerto")) });
  senza(con("Autisti: 19:00, Bar Sport", riga("19:00", "Cena", "", "Bar Sport", "serviti gli autisti")), "19:00", "sport"); senza(con("Volontari: 19:00, Casa Rossi", riga("19:00", "Cena", "", "Ristorante volontari")), "19:00");
  assertEquals(cose(con("Pranzo: 13:00, sala prove", riga("13:00", "Scarico acqua", "tecnici", "Sala grande"), riga("13:00", "Prove Musica sull'acqua", "Orchestra", "Sala grande"))).length, 3);
});

Deno.test("prova casuale: nomi insoliti, date in mezzo, colonne in un altro ordine; del pasto non suo non esce niente", () => {
  let seme = 20270101;
  const caso = () => { seme = (seme + 0x6D2B79F5) | 0; let t = Math.imul(seme ^ (seme >>> 15), 1 | seme); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const uno = <T>(a: T[]) => a[Math.floor(caso() * a.length)];
  const NOMI = ["Ristoro", "Show cooking", "Grigliata", "Convivio", "Àpero", "Spuntino", "Tavolata", "Call di mezzogiorno", "Foto e focaccia", "Fine pasto", "Bicchierata", "Polentata", "Gnocco fritto", "Open bar", "Angolo dolci", "Ritrovo goloso", "Pranzo", "Brindisi"];
  const GR = ["band", "staff", "orchestra", "tecnici", "coro", "solisti"], POSTI = ["Malga Zeta", "Locanda Zeta", "Zeta"], IMP = ["Soundcheck", "Scarico", "Prove", "Arrivo", "Concerto", "Montaggio"];
  const COL = ["Ora", "Cosa", "Chi", "Dove", "Nota"];
  const mai: string[] = []; let coperti = 0;
  for (let i = 0; i < 1500; i++) {
    const gr = caso() < .35 ? " " + uno(GR) : "", nome = uno(NOMI), pieno = nome + gr, ora = uno(["12:45", "13:20", "14:05"]), posto = uno(POSTI), data = uno(["", "", " 16/01", " (16/01)", " sab 16"]);
    const pasti = ["Cena: 18:30, Lanterna", uno([`${pieno}: ${ora}, ${posto}`, `${pieno}: in ${posto}`, `${pieno}${data}: ${ora}, ${posto}`, `**${pieno}**: ${posto}`, `- ${pieno.toUpperCase()}: ${posto}`])];
    const mia = uno([[pieno + data, "", posto, ""], [nome + data, gr.trim(), posto, ""], ["Pausa", pieno, posto, ""], ["La pausa", pieno + data, posto, ""], [pieno + " · 8", "", posto, ""], ["Pausa " + nome.toLowerCase(), gr.trim(), posto, ""], ["Riposo", gr.trim(), posto, pieno], [nome + " in " + posto, gr.trim(), "", ""]]);
    const innocente = [uno(IMP), uno(["", "Band", "Ugo"]), uno(["", "Palco", "Retro"]), ""];
    const ordine = caso() < .5 ? [0, 1, 2, 3, 4] : [0, 1, 2, 3, 4].sort(() => caso() - .5), tab = (c: string[]) => "| " + ordine.map((k) => c[k]).join(" | ") + " |";
    const conv = [tab(COL), "|---|---|---|---|---|", ...[tab([ora, ...mia]), tab(["16:40", ...innocente])].sort(() => caso() - .5)].join("\n");
    const sezioni = { pasti: pasti.sort(() => caso() - .5).join("\n"), convocazioni: conv, logistica: caso() < .3 ? `Navetta: 12:30 per ${pieno.toLowerCase()} in ${posto}` : "" };
    const r = vede(uno([CENA, []]), sezioni), t = JSON.stringify(r).toLowerCase();
    if (ordine.every((k, j) => k === j) && !lista(r.orari).some((o) => o.cosa === innocente[0])) coperti++;   // con le colonne in un altro ordine il filtro copre tutto, da sempre
    if (t.includes("zeta") || t.includes(nome.toLowerCase()) || lista(r.orari).some((o) => o.ora === ora && o.cosa !== "Visibile al titolare")) mai.push(sezioni.pasti + "\n" + conv + "\n" + sezioni.logistica + "\n→ " + JSON.stringify([r.orari, r.logistica, r.pasti]));
  }
  assertEquals([mai.length, coperti], [0, 0], mai.slice(0, 4).join("\n\n"));
});
