/* La giornata pronta nella copia del connettore (scheda-pronta.js, generata da `node build.mjs`): che si carichi in Deno e dia le stesse voci
   del sito. Il confronto con i sorgenti dell'app è in test/giornata-pronta.test.mjs; qui non si leggono file fuori da supabase/. Dati inventati. */
import { assert, assertEquals } from "jsr:@std/assert@1";
import * as modulo from "./scheda-pronta.js";

// deno-lint-ignore no-explicit-any
const { PRONTA_VOCI, prontaAttori, prontaDaAggiungere, prontaPrepara, prontaRiempi, prontaRiempiRiga } = modulo as any;

const OPZ = { inizio: "21:00", attori: { band: true, orchestra: true, service: true }, luogo: "Teatro Aurora", evDate: "2027-02-13", oggi: "2027-01-02" };

Deno.test("giornata pronta: si prepara, si riconosce e si riempie", () => {
  assert(PRONTA_VOCI.length === 11);
  const r = prontaPrepara({ convocazioni: "" }, OPZ);
  assertEquals(r.aggiunte.map((v: { chiave: string }) => v.chiave), ["arrivo_scarico", "palco_pronto", "band_leggio", "orchestra_leggio", "cena_orchestra", "cena_tecnici", "concerto", "smontaggio"]);
  assert(r.testo.includes("| 21:00 | Concerto | Tutti | Teatro Aurora | |"));
  assertEquals(prontaDaAggiungere({ convocazioni: r.testo }, OPZ).mancanti, []);
  const due = prontaRiempi(r.testo, "19 cena", OPZ);
  assertEquals(due.tipo, "ambiguo");
  assertEquals(prontaRiempiRiga(r.testo, due.candidati[0].idx, "19 cena", OPZ).riga, "| 19:00 | Cena dell'orchestra | Orchestra | dove da chiarire | |");
});

Deno.test("giornata pronta: testo libero e chi c'è dal disegno", () => {
  assertEquals(prontaDaAggiungere({ convocazioni: "alle 15 si scarica" }, OPZ), { errore: "libera" });
  assertEquals(prontaAttori([{ type: "batteria" }, { type: "bassstand" }], "").attori, { band: true });
});
