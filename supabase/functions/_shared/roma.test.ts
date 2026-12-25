// N12 · `roma.ts`: l'ora di Roma «GG/MM/AAAA HH:MM» su istanti difficili (mezzanotte, cambi d'ora, 29 febbraio). Lo stesso elenco lo confronta `engines.test.mjs`
// con le due copie che non possono importare il modulo (app: `schOraRoma`; Worker: `testoStriscia`).
import { assertEquals } from "jsr:@std/assert@1";
import { romaGMA, romaParti } from "./roma.ts";

const ISTANTI_ROMA: [string, string][] = [
  ["2026-12-31T22:30:00Z", "31/12/2026 23:30"],
  ["2026-12-31T23:30:00Z", "01/01/2027 00:30"],
  ["2026-03-29T00:59:00Z", "29/03/2026 01:59"],   // ultimo minuto prima del cambio d'ora di marzo
  ["2026-03-29T01:00:00Z", "29/03/2026 03:00"],   // le 02:00 non esistono
  ["2026-10-25T00:59:00Z", "25/10/2026 02:59"],   // ancora ora legale
  ["2026-10-25T01:00:00Z", "25/10/2026 02:00"],   // le 02:00 tornano (ora solare)
  ["2028-02-29T22:59:00Z", "29/02/2028 23:59"],
  ["2028-02-29T23:00:00Z", "01/03/2028 00:00"],
];

Deno.test("N12 romaGMA: istanti difficili", () => {
  for (const [iso, atteso] of ISTANTI_ROMA) assertEquals(romaGMA(iso), atteso, iso);
});
Deno.test("N12 romaGMA: non ISO / non testo = undefined", () => {
  assertEquals(romaGMA("boh"), undefined);
  assertEquals(romaGMA(12345), undefined);
  assertEquals(romaGMA(null), undefined);
});
Deno.test("N12 romaParti: parti a due cifre, mezzanotte = 00 (mai 24)", () => {
  const p = romaParti(new Date("2026-12-31T23:00:00Z"));
  assertEquals([p.day, p.month, p.year, p.hour, p.minute], ["01", "01", "2027", "00", "00"]);
});
