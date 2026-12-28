import { assertEquals } from "jsr:@std/assert@1";
import { controllaEvento, type DatiEvento, type RiassuntoPalco, statoRiga } from "./mcp-punti.ts";

// 28/12/2026: una scheda scritta in inglese. «Dressing rooms: two» risultava mancante e valeva come «dress code»; «Dinner», «Risers», «Power» non si riconoscevano. Dati inventati.
const T = (testa: string, ...r: string[]) => [testa, "|" + "---|".repeat(testa.split("|").length - 2), ...r].join("\n");
const ev = (sezioni: Record<string, string>): DatiEvento => ({ id: "5d0c0000-0000-4000-8000-000000000000", titolo: "Example Night", luogo: "Example Hall", data: "2026-12-27", ora: "21:00", fonte_data: "documento", sezioni, dal_luogo: [],
  scena: { elementi: [{ tipo: "pedana" }, { tipo: "stagepiano" }], elementi_totali: 2 } });
const PALCO: RiassuntoPalco = { voto: "ok", errori: 0, avvisi: {}, musicisti: 2, pedane: 1, sedie: 2, leggii: 2 };
const esiti = (s: Record<string, string>) => { const e = controllaEvento(ev(s), "2026-12-24", PALCO); return Object.fromEntries([...e.ok.map((p) => [p, "ok"]), ...e.punti.map((p) => [p.p, p.esito]), ...e.n_a.map((p) => [p.p, "n_a"])]) as Record<string, string>; };
const CHIAVI = ["P1", "P2", "P7", "P8", "P10", "P11", "P16", "P18", "P21"];
const solo = (r: Record<string, string>) => Object.fromEntries(CHIAVI.map((k) => [k, r[k]]));
const CONV = "| Ora | Cosa | Chi | Dove | Nota |";
const IT = {
  pasti: "Cena alle 19:00 per i musicisti, confermata", convocazioni: T(CONV, "| 16:00 | Arrivo | Band | palco | |", "| 23:30 | Smontaggio | Tecnici | retro | |"),
  logistica: "Pedane: una, 2x1 m\nCamerini: due, primo piano\nZTL: nessun varco\nScarico: porta sul retro\nParcheggio: cortile\nTarghe: inviate\nSedie: due\nLeggii: due\nCorrente: 230 V a destra", note: "Abbigliamento: nero",
};
const EN = {
  pasti: "Dinner at 19:00 for the musicians, confirmed", convocazioni: T(CONV, "| 16:00 | Arrival | Band | stage | |", "| 23:30 | Load-out | Crew | back door | |"),
  logistica: "Risers: one, 2x1 m\nDressing rooms: two, first floor\nRestricted traffic zone: none\nLoad-in: back door\nParking: courtyard\nLicense plates: sent\nChairs: two\nMusic stands: two\nPower: stage right", note: "Dress code: black",
};
Deno.test("controlla_evento: la stessa scheda in inglese e in italiano dà gli stessi esiti", () => {
  assertEquals(solo(esiti(IT)), { P1: "ok", P2: "ok", P7: "ok", P8: "ok", P10: "ok", P11: "ok", P16: "ok", P18: "ok", P21: "ok" });
  assertEquals(solo(esiti(EN)), solo(esiti(IT)));
});
Deno.test("controlla_evento: i camerini in inglese non valgono come abbigliamento", () => {
  assertEquals([esiti({ logistica: "Dressing rooms: two" }).P21, esiti({ logistica: "Dressing rooms: two" }).P8], ["manca", "ok"]);
  assertEquals(esiti({ note: "Dress code: black" }).P21, "ok");
});
Deno.test("controlla_evento: aperte e chiuse in inglese", () => {
  for (const t of ["Dinner: TBD", "Dinner: not confirmed", "Dinner: not yet confirmed", "Dinner: hasn't been confirmed", "Dinner: unconfirmed", "Dinner: to be decided", "Dinner: awaiting confirmation", "Dinner: to be confirmed"]) assertEquals(statoRiga(t).stato, "aperta", t);
  for (const t of ["Dinner: confirmed", "Dinner: TBC by the venue, now confirmed", "Dinner: not needed"]) assertEquals(statoRiga(t).stato, "chiusa", t);
  for (const t of ["Unknown Pleasures", "Power Ballad"]) assertEquals(statoRiga(t).stato, "neutra", t);
  assertEquals(esiti({ pasti: "Dinner for the crew only, confirmed" }).P1, "manca");
});
// ── seconda rilettura (28/12/2026): nel dubbio la riga non si chiude
const conv = (...r: string[]) => ({ convocazioni: T(CONV, ...r) });
Deno.test("inglese: una conferma negata, rimandata o a metà resta aperta; una frase chiusa accanto non la chiude", () => {
  for (const t of ["TBC, nothing confirmed", "TBC, never confirmed by the venue", "TBC, will be confirmed on Friday", "TBC, can't be confirmed now", "never confirmed", "not yet fully confirmed", "not officially confirmed", "not all confirmed", "no longer confirmed", "no one confirmed", "half confirmed", "must be confirmed",
    "once confirmed we send it", "when confirmed", "to be re-confirmed", "pending", "decision pending", "pending a decision", "unknown", "still to confirm", "to be determined", "to be arranged", "to be advised", "waiting for the venue", "awaiting venue confirmation", "no confirmation yet", "undecided", "T.B.C."]) {
    assertEquals(statoRiga("Dinner: " + t).stato, "aperta", t);
    assertEquals(esiti({ pasti: "Dinner: " + t }).P1, "da_chiarire", t);
  }
  assertEquals(esiti({ pasti: "Band dinner: TBC. Crew dinner not needed" }).P1, "da_chiarire");
  assertEquals(esiti({ logistica: "Risers: 4, never confirmed" }).P7, "da_chiarire");
  assertEquals(esiti({ logistica: "Power: will be confirmed by the venue" }).P16, "da_chiarire");
  for (const t of ["confirmed", "has been confirmed", "TBC last week, now confirmed", "not at 19:00, confirmed at 20:00", "no changes; confirmed"]) assertEquals(statoRiga("Dinner: " + t).stato, "chiusa", t);
  for (const t of ["decisa la cena", "deciso"]) assertEquals(statoRiga(t).stato, "chiusa", t);
});
Deno.test("cibo dei soli tecnici: «all'» italiano non vale «tutti»; technicians ed engineers sono tecnici", () => {
  for (const t of ["Cena dei tecnici all'hotel, confermata", "Pasto del service all'una", "Cena tecnici all’aperto: confermata", "Dinner for all crew, confirmed", "Dinner for the technicians only, confirmed", "Lunch for sound engineers: confirmed"]) assertEquals(esiti({ pasti: t }).P1, "manca", t);
  for (const t of ["Dinner for crew and singers, confirmed", "Cena per tutti, tecnici compresi: confermata", "Dinner for all, confirmed"]) assertEquals(esiti({ pasti: t }).P1, "ok", t);
});
Deno.test("corrente: «Power Point», finali, rete e blackout non sono prese sul palco", () => {
  for (const t of ["Proiettore: file Power Point sul portatile", "Power Point file on the laptop", "PA power amps: 2, front of house", "Network sockets: 2", "Power cut 14:00-15:00", "No outlets on stage", "No power on stage"]) assertEquals(esiti({ logistica: t }).P16, "da_chiarire", t);
  for (const t of ["Power: stage right", "Mains: 230 V", "4 power sockets stage left", "Outlets: 6", "Power points: 4", "Stage power from the wings"]) assertEquals(esiti({ logistica: t }).P16, "ok", t);
});
Deno.test("orari in inglese: solo la riga «Concert» è il concerto, anche con AM/PM", () => {
  for (const r of ["| 20:30 | Show call | Band | stage | |", "| 16:00 | Show setup | Crew | stage | |", "| 18:00 | Concert hall opens | Crew | stage | |", "| 9:00 PM | Concert | Band | stage | |", "| 21:00 | Concert starts | Band | stage | |"]) assertEquals(esiti(conv(r)).P15, "ok", r);
  for (const r of ["| 9:30 PM | Concert | Band | stage | |", "| 9:00 AM | The show | Band | stage | |", "| 20:30 | Concert | Band | stage | |"]) assertEquals(esiti(conv(r)).P15, "da_chiarire", r);
});
Deno.test("fine, prova generale, gruppi: parole inglesi che vogliono dire altro", () => {
  assertEquals(esiti(conv("| 16:00 | Arrival | Band | stage | side door is fine |")).P18, "manca");
  for (const r of ["| 23:00 | Strike | Crew | stage | |", "| 23:00 | End of concert | All | stage | |", "| 23:00 | Fine concerto | Tutti | palco | |"]) assertEquals(esiti(conv(r)).P18, "ok", r);
  assertEquals(esiti(conv("| 21:00 | Concerto | Band | palco | fine alle 23:00 |")).P18, "ok");
  assertEquals(esiti(conv("| 17:00 | Dress rehearsal | Orchestra | stage | |")).P21, "manca");
  assertEquals(esiti(conv("| 16:00 | Arrival | Band | stage | |", "| 17:00 | Call | Brass | stage | |")).P2, "da_chiarire");
  assertEquals(esiti(conv("| 16:00 | At music stand | Woodwinds | stage | |")).P2, "ok");
});
// ── terza rilettura (28/12/2026)
Deno.test("inglese: dove qualcosa è aperto, «confirmed» detto di un'altra cosa non chiude", () => {
  for (const t of ["Dinner: TBC. Lunch: confirmed", "Dinner time TBC, menu confirmed", "Dinner: TBC, number of people confirmed", "Dinner: provisionally confirmed", "Dinner: hopefully confirmed by Friday", "Dinner isnt confirmed", "Dinner: not, as far as we know, confirmed",
    "Dinner: awaiting final numbers", "Dinner: waiting for the menu", "Dinner: confirmation needed", "Dinner: call the venue to confirm", "Dinner: under discussion"]) assertEquals(esiti({ pasti: t }).P1, "da_chiarire", t);
  for (const t of ["Dinner: TBC, has been confirmed", "Dinner: was TBC, finally confirmed"]) assertEquals(esiti({ pasti: t }).P1, "ok", t);
});
Deno.test("convocazioni: «Prova show» e «Show call» sono convocazioni; nominare un leggio non dice «a leggio»", () => {
  const arrivo = "| 16:00 | Arrivo | Orchestra | palco | |";
  for (const r of ["| 17:30 | Prova show | Band | palco | |", "| 17:30 | Show call | Band | stage | |", "| 17:30 | Call | Band | stage | bring your music stand |"]) assertEquals(esiti(conv(arrivo, r)).P2, "da_chiarire", r);
  for (const r of ["| 21:00 | Concert | Band | stage | |", "| 21:00 | Show starts | Band | stage | |", "| 23:00 | End of show | Band | stage | |", "| 20:15 | Doors open | Band | stage | |", "| 17:30 | Call | Band | stage | on their music stands |"]) assertEquals(esiti(conv(arrivo, r)).P2, "ok", r);
});
Deno.test("corrente: diffusori «mains», outlet, rete e «none on stage» non sono prese sul palco", () => {
  for (const t of ["Mains: L-Acoustics K2, 6 per side", "PA: mains L/R + 4 sub", "Factory outlet vicino all'uscita autostrada", "Socket di rete: 2", "Socket ethernet: 2 in regia", "Power: none on stage", "Power: not available on stage", "Outlets: none on stage", "There are no working sockets", "Corrente: non disponibile sul palco"]) assertEquals(esiti({ logistica: t }).P16, "da_chiarire", t);
  for (const t of ["Mains: 230V stage left", "Power: 2 x 16A, not shared with the lights", "Mains power: stage left", "Mains supply at the back", "Corrente: 230 V a destra"]) assertEquals(esiti({ logistica: t }).P16, "ok", t);
});
Deno.test("scaletta: il titolo di un brano non è una cosa da chiarire; le altre celle sì", () => {
  const sc = (...r: string[]) => esiti({ scaletta: T("| N° | Titolo | Chi canta | Nota |", ...r) }).P23;
  for (const t of ["Into the Unknown", "Undecided", "No Reply", "Waiting for the Sun"]) assertEquals(sc(`| 1 | ${t} | Anna Esempio | |`), "ok", t);
  assertEquals(sc("| 1 | Brano Uno | Anna Esempio | version undecided |"), "da_chiarire");
  const altri = controllaEvento(ev({ scaletta: T("| N° | Titolo | Chi canta | Nota |", "| 1 | Undecided | Anna Esempio | |") }), "2026-12-24", PALCO);
  assertEquals(JSON.stringify(altri).includes("Undecided"), false, "nemmeno fra le altre righe aperte");
});
Deno.test("tecnici, scarico e ore scritti come li scrive un inglese", () => {
  for (const t of ["technical team", "tech team", "sound team", "techs", "stage hands"]) assertEquals(esiti({ pasti: `Dinner for the ${t}, confirmed` }).P1, "manca", t);
  assertEquals(esiti({ pasti: "Dinner after the technical rehearsal, confirmed" }).P1, "ok");
  const p10 = (t: string) => esiti({ logistica: t + "\nParking: courtyard\nRestricted traffic zone: none" }).P10;
  for (const t of ["Loading bay: rear", "Loading: side street"]) assertEquals(p10(t), "ok", t);
  assertEquals(p10("Loading out: 23:30"), "da_chiarire");
  for (const [ora, cosa, atteso] of [["9 pm", "Concert", "ok"], ["8 pm", "Concert", "da_chiarire"], ["20:30", "Showtime", "da_chiarire"], ["20:30", "Concert (doors 20:00)", "da_chiarire"], ["20:30", "Performance", "da_chiarire"]]) assertEquals(esiti(conv(`| ${ora} | ${cosa} | Band | stage | |`)).P15, atteso, ora + " " + cosa);
  for (const t of ["Date: to be confirmed", "Time: TBC"]) assertEquals(esiti({ info: t }).P15, "da_chiarire", t);
  assertEquals(esiti(conv("| 11 pm | Load-out | Crew | back door | |")).P18, "ok");
});
// ── quarta rilettura (28/12/2026)
Deno.test("«confirmed» dopo una cosa aperta: chiude se riprende quella, non se parla d'altro", () => {
  for (const t of ["Lunch TBC. Dinner has been confirmed", "Dinner: TBC, lunch already confirmed", "Dinner TBC, hotel now confirmed"]) assertEquals(esiti({ pasti: t }).P1, "da_chiarire", t);
  for (const t of ["Dinner: TBC -> confirmed", "Dinner: TBC by venue - confirmed 20/12", "Dinner (was TBC) now confirmed", "Dinner: TBC, it has now been confirmed"]) assertEquals(esiti({ pasti: t }).P1, "ok", t);
});
Deno.test("scaletta: un titolo segnaposto resta da chiarire", () => {
  const sc = (t: string) => esiti({ scaletta: T("| N° | Titolo | Chi canta | Nota |", `| 3 | ${t} | Anna Esempio | |`) }).P23;
  for (const t of ["TBD", "Song to be decided", "To be announced", "Duet - pending", "Bis, titolo TBD"]) assertEquals(sc(t), "da_chiarire", t);
});
Deno.test("corrente: la negazione conta solo se è detta della corrente", () => {
  for (const t of ["Power: no power on stage", "Power: no sockets on stage", "Power: unavailable", "Power isn't available on stage", "Corrente non sufficiente", "Power: only one socket, not enough", "Power: no", "Power: we don’t have any", "Nessuna presa sul palco"]) assertEquals(esiti({ logistica: t }).P16, "da_chiarire", t);
  for (const t of ["Corrente ok, 230 V, wifi non presente", "Prese sul palco: 6. Nessuna presa in platea", "Corrente: l'impianto non presenta problemi, 230 V ovunque", "Power: 2x16A without dimmers", "Power: 32A stage left, dimmers none"]) assertEquals(esiti({ logistica: t }).P16, "ok", t);
});
Deno.test("convocazioni: dopo lo show e apertura porte non chiedono «a leggio»", () => {
  for (const r of ["After show", "Show ends", "Concert ends", "Venue doors"]) assertEquals(esiti(conv("| 16:00 | Arrivo | Orchestra | palco | |", `| 20:00 | ${r} | Band | stage | |`)).P2, "ok", r);
});
