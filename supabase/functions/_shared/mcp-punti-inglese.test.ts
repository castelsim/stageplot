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
  for (const t of ["Waiting for the Sun", "Unknown Pleasures", "Power Ballad"]) assertEquals(statoRiga(t).stato, "neutra", t);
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
