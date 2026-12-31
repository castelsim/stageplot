// deno test --allow-read=supabase supabase/functions/_shared/app-lettura.test.ts
// Che cosa ricevono le app: la forma del contratto e, soprattutto, che cosa NON riceve chi non è titolare. Persone e luoghi inventati (`app-esempi.ts`).
import { assert, assertEquals, assertNotEquals } from "jsr:@std/assert@1";
import { concertoCondiviso, concertoMio, segnoApp } from "./app-lettura.ts";
import { rispostaCollaboratore } from "./condivisi.ts";
import { CONCERTO, CONDIVISO, PROIBITE, PROPRIO, sbagli, SEZIONI, TAB } from "./app-esempi.ts";

type Rec = Record<string, unknown>;
const concertoOk = (c: unknown) => assertEquals(sbagli(c, { $ref: "#/$defs/concerto" }), []);

const TUTTE = ["palco", "orari", "scaletta", "nomi", "note", "pasti", "logistica"], OGGI = "2027-01-14";
const mio = (c: Rec = {}, oggi = OGGI) => concertoMio({ ...PROPRIO, ...c }, "Marta Conti", oggi);
const suo = (parti: string[], sezioni: Record<string, string> = {}) => concertoCondiviso(rispostaCollaboratore(CONDIVISO(parti, sezioni), ""), CONCERTO, "2027-01-14T21:18:00Z")!;
const righe = (c: Rec, k = "orari") => c[k] as Rec[];
const conv = (...r: string[]) => TAB + r.join("\n");

Deno.test("contratto: il concerto proprio e quello condiviso, con ogni scelta di parti, rispettano lo schema", () => {
  concertoOk(mio());
  for (let k = 0; k < 2 ** TUTTE.length; k++) concertoOk(suo(TUTTE.filter((_, i) => k >> i & 1)));
  concertoOk(concertoMio({ id: CONCERTO, evento: { data: "2027-01-16" } }, "", OGGI));   // il concerto più vuoto che c'è
});

Deno.test("riservatezza: telefoni, targhe, compensi, indirizzi e note private mai a chi non è titolare, con ogni scelta di parti", () => {
  for (let k = 0; k < 2 ** TUTTE.length; k++) {
    const parti = TUTTE.filter((_, i) => k >> i & 1), c = suo(parti), t = JSON.stringify(c);
    for (const p of PROIBITE) assert(!t.includes(p), `«${p}» è uscito con ${parti}`);
    for (const x of ["organico", "contatti", "note", "collaboratori", "aspettano", "proposte", "documenti"]) assertEquals(c[x], [], x);
    assertEquals([c.daAvvisare, c.versione, "modificato" in c], [null, 0, false]);
    assertEquals(Object.keys(c.apri as Rec), ["condiviso"]);
  }
});

Deno.test("riservatezza: le stesse cose scritte negli orari e nei pasti restano coperte", () => {
  const c = suo(TUTTE, {
    convocazioni: conv("| 10:00 | Chiamare Elvio 333 0000001 | | | |", "| 12:00 | Furgone AB123CD | | | |", "| 15:00 | Pagare 350 euro al fonico | | | |", "| 18:00 | Prova | | | |"),
    pasti: "Cena: 19:30, 333 0000001 per confermare\nPranzo: 13:00, paga la produzione 350 euro",
  }), t = JSON.stringify(c);
  for (const p of ["333", "0000001", "AB123CD", "350"]) assert(!t.includes(p), p);
  assert(righe(c).some((r) => r.titolo === "Prova"));
});

Deno.test("riservatezza: senza «Pasti» la cena non c'è in nessun posto, nemmeno la sua ora, e non se ne trova traccia nelle altre righe", () => {
  const con = suo(TUTTE), senza = suo(TUTTE.filter((x) => x !== "pasti")), t = JSON.stringify(senza);
  assert(righe(con).some((r) => r.titolo === "Cena" && r.tipo === "pasto"));
  assert(!/cena|"19:00"|T18:00|19:30|8 persone/i.test(t));
  assertEquals(senza.pasti, []);
  /* le righe che restano sono identiche: né codice, né ordine, né segno dicono che ne manca una */
  assertEquals(righe(senza), righe(con).filter((r) => r.titolo !== "Cena"));
});

Deno.test("riservatezza: una parte spenta è vuota e non è in «vede»", () => {
  for (const p of ["orari", "scaletta", "pasti", "logistica"]) { const c = suo(TUTTE.filter((x) => x !== p)); assertEquals(c[p], []); assert(!(c.vede as string[]).includes(p)); assert(righe(suo(TUTTE), p).length); }
  assertEquals(suo(TUTTE.filter((x) => x !== "palco")).versioni, []);
  assertEquals(righe(suo(TUTTE.filter((x) => x !== "note")), "scaletta").filter((r) => r.nota), []);
});

Deno.test("riservatezza: al collaboratore niente ora stimata e niente «Aspettano te»", () => {
  assert(righe(mio()).some((r) => r.stimata)); assert(!JSON.stringify(suo(TUTTE)).includes("stimata"));
  const pranzo = { convocazioni: conv("| da chiarire | Pranzo | | | |", "| 21:00 | Concerto | | | |") };   // si stimerebbe anche senza sapere niente altro
  assert(righe(mio({ sezioni: { ...SEZIONI, ...pranzo } })).some((r) => r.stimata)); assert(!JSON.stringify(suo(TUTTE, pranzo)).includes("stimata"));
  assertEquals(righe(mio(), "aspettano").map((x) => x.cosa), ["dueOre", "senzaOra"]);
});

Deno.test("riservatezza: gli elementi, il documento e i campi sconosciuti non escono nemmeno al titolare", () => {
  const t = JSON.stringify(mio({ segreto: "XXSEGRETO", evento: { ...PROPRIO.evento, altro: "XXSEGRETO" }, scaletta: [{ tipo: "brano", titolo: "Uno", id: "XXSEGRETO", altro: "XXSEGRETO" }], organico: [{ ruolo: "Voce", nome: "Ugo Prova", contatto: "XXSEGRETO", convocato: "XXSEGRETO" }] }));
  assert(!t.includes("XXSEGRETO")); assert(!t.includes("wedge")); assert(!t.includes("collaboratore_id"));
});

Deno.test("orari: un telefono non sta mai in titolo o dettaglio (widget e orologio); al titolare resta nella nota", () => {
  const r = righe(mio({ sezioni: { ...SEZIONI, convocazioni: conv("| 10:00 | Autista | 333 0000001 | | |", "| 11:00 | Chiamare +39 333 0000001 | | | |") } }));
  for (const x of r) assert(!/0000001/.test(`${x.titolo} ${x.breve} ${x.dettaglio} ${x.quando}`), JSON.stringify(x));
  assert(String(r[0].nota).includes("333 0000001"));
});

Deno.test("orari: i pasti uniti sono una riga sola, con le due ore diverse dette al titolare", () => {
  const c = mio(), cena = righe(c).filter((r) => r.titolo === "Cena");
  assertEquals(cena.length, 1); assertEquals([cena[0].ora, cena[0].pasto, cena[0].daChiarire], ["19:00", righe(c, "pasti")[0].id, true]);
  assertEquals(righe(c, "aspettano")[0].ore, [{ ora: "19:00", dove: "orari" }, { ora: "19:30", dove: "pasti" }]);
  assertEquals(righe(mio({ sezioni: { ...SEZIONI, pasti: "Cena: 19:00, 8 persone" } }), "aspettano").map((x) => x.cosa), ["senzaOra"]);
});

Deno.test("orari: dopo mezzanotte l'istante è del giorno dopo; ora legale e solare contate", () => {
  const c = mio({ sezioni: { ...SEZIONI, convocazioni: conv("| 21:00 | Concerto | | | |", "| 00:30 | Partenza | | | |") } });
  assertEquals(righe(c).filter((r) => r.ora).map((r) => r.istante).slice(-2), ["2027-01-16T20:00:00Z", "2027-01-16T23:30:00Z"]);
  assertEquals(righe(mio({ evento: { data: "2027-07-16", ora: "21:00" } })).find((r) => r.titolo === "Concerto")!.istante, "2027-07-16T19:00:00Z");
});

Deno.test("orari: tipo e nome corto si leggono dall'inizio della riga, non da una parola in mezzo", () => {
  const r = righe(mio({ sezioni: { ...SEZIONI, pasti: "", convocazioni: conv("| 18:00 | Partenza dopo la cena | | | |", "| 19:00 | Fine prova | | | |", "| 19:30 | Cena in albergo | | | |", "| 17:00 | Prova band | | | |", "| 21:00 | Concerto | | | |") } }));
  const di = (t: string) => { const x = r.find((y) => y.titolo === t)!; return [x.tipo, x.breve]; };
  assertEquals([di("Partenza dopo la cena"), di("Fine prova"), di("Cena in albergo"), di("Prova band"), di("Concerto")], [["altro", undefined], ["altro", undefined], ["pasto", "Cena"], ["altro", "Prova"], ["concerto", undefined]]);
});

Deno.test("codici delle righe: cambia l'ora e il codice resta; due righe uguali hanno codici diversi", () => {
  const a = mio(), b = mio({ sezioni: { ...SEZIONI, convocazioni: SEZIONI.convocazioni.replace("17:00", "17:15") } }), id = (c: Rec) => righe(c).find((r) => r.titolo === "Prova generale")!.id;
  assertEquals(id(a), id(b));
  const doppie = righe(mio({ sezioni: { ...SEZIONI, convocazioni: conv("| 10:00 | Prova | | | |", "| 15:00 | Prova | | | |") } })).filter((r) => r.titolo === "Prova");
  assertEquals(doppie.length, 2); assertNotEquals(doppie[0].id, doppie[1].id);
  for (const k of ["orari", "pasti", "scaletta", "organico", "contatti", "note", "logistica"]) { const v = righe(a, k).map((x) => x.id); assertEquals(new Set(v).size, v.length, k); }
});

Deno.test("titolare: contatti fuori dalla logistica, note con la data, conti del palco uguali per tutti", () => {
  const c = mio();
  assertEquals(righe(c, "contatti").map((x) => [x.nome, x.ruolo, x.telefono]), [["Elvio Prova", "Referente", "3330000001"]]);
  assert(!JSON.stringify(c.logistica).includes("0000001"));
  assertEquals(righe(c, "note")[0], { id: righe(c, "note")[0].id, testo: "Chiedere al custode la chiave del montacarichi", dove: "Note", scritta: "2027-01-12T08:30:00Z" });
  assertEquals(righe(c, "versioni").find((v) => v.attiva)!.conti, righe(suo(TUTTE), "versioni")[0].conti);
});

Deno.test("titolare: una nota che parla di una riga porta il codice di quella riga; se le righe sono due non si sceglie", () => {
  const c = mio({ sezioni: { ...SEZIONI, convocazioni: conv("| 17:00 | Prova generale | | | portare i leggii |", "| 20:00 | Apertura porte | | | |", "| 21:00 | Concerto | | | |"), note: "- 12/01/2027 09:30 — Apertura porte: avvisare la biglietteria\n- 12/01/2027 09:40 — Prenotare il furgone" } }), id = (t: string) => righe(c).find((r) => r.titolo === t)!.id;
  assertEquals(righe(c, "note").map((n) => [n.testo, n.dove, n.orario]), [["Apertura porte: avvisare la biglietteria", "Note", id("Apertura porte")], ["Prenotare il furgone", "Note", undefined], ["portare i leggii", "Orari", id("Prova generale")]]);
  concertoOk(c); const prova = righe(c).find((r) => r.titolo === "Prova generale")!; assertEquals([prova.nota, prova.dettaglio], ["portare i leggii", undefined]);
  const due = mio({ sezioni: { ...SEZIONI, convocazioni: conv("| 10:00 | Prova | | | |", "| 15:00 | Prova | | | |"), note: "- 12/01/2027 09:30 — Prova: portare i leggii" } }); assertEquals(righe(due, "note")[0].orario, undefined);
});

Deno.test("il testo di un pasto sta da solo, senza l'ora davanti, e i dettagli hanno la virgola", () => {
  const c = mio(); assertEquals([righe(c, "pasti")[0].testo, righe(c).find((r) => r.titolo === "Cena")!.dettaglio], ["8 persone, la fornisce il teatro", "8 persone, la fornisce il teatro"]);
});

Deno.test("«Aspettano te» è vuoto per un concerto passato", () => {
  assertEquals(mio({}, "2027-01-17").aspettano, []); assert(righe(mio({}, "2027-01-16"), "aspettano").length);
});

Deno.test("condiviso senza un giorno certo: non è un concerto con una data inventata", () => {
  const d = CONDIVISO(TUTTE); for (const v of Object.values(d.eventi)) v.data_da_chiarire = true;
  assertEquals(concertoCondiviso(rispostaCollaboratore(d, ""), CONCERTO, "2027-01-14T21:18:00Z"), null);
});

Deno.test("segno: non cambia con la scadenza, cambia con qualunque altra cosa", async () => {
  const c = suo(TUTTE), s = await segnoApp([c], [], false);
  assertEquals(await segnoApp([{ ...c, scade: "2030-01-01T00:00:00Z" }], [], false), s);
  for (const x of [segnoApp([{ ...c, titolo: "Altro" }], [], false), segnoApp([], [], false), segnoApp([c], [], true)]) assertNotEquals(await x, s);
});

/* Seconda barriera: qui il filtro della condivisione si salta apposta, e una risposta che ha ancora chi, dove e nota deve uscire pulita lo stesso. */
const filtrata = (x: Rec = {}) => ({
  parti: ["orari"], livello: "guarda", titolare: { nome: "Tommaso Riva" }, evento: { data: "2027-01-16", titolo: "Note d’inverno" },
  orari: [
    { ora: "10:00", cosa: "Prova" },
    { ora: "11:00", cosa: "Visibile al titolare", nascosta: true, chi: "Riservato Uno", dove: "Stanza chiusa", nota: "Appunto coperto" },
    { ora: "12:00", cosa: "Concerto", nota: "Chiamare 333 0000001" },
  ], ...x,
});
const condivisa = (x: Rec = {}) => concertoCondiviso(filtrata(x), CONCERTO, "2027-01-14T21:18:00Z")!;

Deno.test("riservatezza: una riga coperta non porta dettaglio né nota, e il segno «coperta» sta sulla sua riga", () => {
  const r = righe(condivisa()), t = JSON.stringify(r);
  assertEquals(r.map((x) => [x.ora, x.coperta]), [["10:00", undefined], ["11:00", true], ["12:00", undefined]]);
  assertEquals([r[1].dettaglio, r[1].nota], [undefined, undefined]);
  for (const p of ["Riservato Uno", "Stanza chiusa", "Appunto coperto"]) assert(!t.includes(p), p);
});

Deno.test("riservatezza: un telefono rimasto in una nota condivisa esce coperto", () => {
  assertEquals(righe(condivisa())[2].nota, "Chiamare •••");
});

Deno.test("riservatezza: senza la parte Palco le misure non escono, anche se arrivano", () => {
  const palco = { numero: 1, nome: "Versione 1", stato: { stage: { w: 800, d: 600 }, items: [] } };
  assertEquals(condivisa({ palco }).versioni, []);
  assertEquals(righe(condivisa({ palco, parti: ["orari", "palco"] }), "versioni").map((v) => [v.larghezza, v.profondita]), [[8, 6]]);
});
