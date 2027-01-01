// deno test --allow-read=supabase supabase/functions/_shared/proposte.test.ts
// «Era già così»: solo se, tolto ciò che si chiede di cambiare, il pasto è ancora quello che l'invitato aveva davanti. Solo dati inventati.
import { assertEquals } from "jsr:@std/assert@1";
import { CONCERTO, CONDIVISO, TAB } from "./app-esempi.ts";
import { leggiInvio, traduci, vistaCollaboratore, vistaTitolare } from "./proposte.ts";

type Rec = Record<string, unknown>;
const vista = (pasti: string) => {
  const d = { ...CONDIVISO(["orari", "nomi", "note", "pasti"], { pasti, convocazioni: TAB + "| 21:00 | Concerto |  |  |  |" }), livello: "propone", pasti_solo: true, pasti_segnati: [{ nome: "Cena" }] } as Rec;
  return { sua: vistaCollaboratore(CONCERTO, d)!, suo: vistaTitolare(CONCERTO, "2027-01-16", d.sezioni as Rec) };
};
const chiede = (prima: string, dopo: string, voglio: Rec) => {
  const r = vista(prima).sua.vista.pasti[0], adesso = vista(dopo), visto = Object.fromEntries(["nome", "ora", "persone", "fornitore", "testo"].flatMap((k) => r[k] === undefined ? [] : [[k, r[k]]]));
  const q = leggiInvio({ concerto: CONCERTO, voci: [{ gesto: "pasto", pasto: r.id, prima: visto, ...voglio }] }) as { voci: Parameters<typeof traduci>[0][] };
  return traduci(q.voci[0], adesso.sua, adesso.suo).esito;
};

Deno.test("le persone chieste ci sono già, ma il posto è cambiato: «cambiato», non «era già così»", () => {
  const prima = "Cena: 18:30, 5 persone, Osteria Lanterna";
  assertEquals(chiede(prima, "Cena: 18:30, 8 persone, Bar Faro", { persone: 8 }), "cambiato");
  assertEquals(chiede(prima, "Cena: 18:30, 8 persone, Osteria Lanterna", { persone: 8 }), "gia_cosi");
  assertEquals(chiede("Cena: 18:30, Osteria Lanterna", "Cena: 18:30, Osteria Lanterna, 8 persone", { persone: 8 }), "gia_cosi");
});
