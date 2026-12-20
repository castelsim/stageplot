// I10 (revisione di sicurezza 20/12/2026): i log delle funzioni di Orchestre non portano indirizzi email
// (dato personale; i log di Supabase hanno la loro retention).
import { assert, assertEquals } from "jsr:@std/assert@1";
import { rigaLogMail, rigaLogMailSaltata } from "./log-mail.ts";

Deno.test("la riga di log di una mail dice cosa e a chi (ruolo), mai l'indirizzo", () => {
  const indirizzi = ["maria.rossi@example.invalid", "a@b.it", "Maria <maria@example.invalid>"];
  for (const a of indirizzi) {
    const riga = rigaLogMail("conferma", a, "Richiesta ricevuta");
    assert(!riga.includes(a) && !riga.includes("@") && !riga.includes("example"), riga);
    assert(riga.includes("conferma") && riga.includes("Richiesta ricevuta"));
    const saltata = rigaLogMailSaltata(a);
    assert(!saltata.includes(a) && !saltata.includes("@"), saltata);
  }
  assertEquals(rigaLogMail("richiesta", "x@y.it", "Oggetto").startsWith("orc-notify [log] richiesta"), true);
});
