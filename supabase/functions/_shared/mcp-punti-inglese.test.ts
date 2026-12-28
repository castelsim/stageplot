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
