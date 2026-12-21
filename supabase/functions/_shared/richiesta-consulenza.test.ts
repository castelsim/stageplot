// B19 (revisione di sicurezza 20/12/2026): create-consultation — UUID, tetto per utente, nome pulito.
import { assertEquals } from "jsr:@std/assert@1";
import { MAX_RICHIESTE_24H, MAX_CORPO_CONSULENZA, nomeUtentePulito, troppeRichieste, validaRichiestaConsulenza } from "./richiesta-consulenza.ts";

const P = "0b8d0000-0000-4000-8000-0000000000aa";

Deno.test("richiesta: progetto UUID e prodotto noto; il resto 400", () => {
  assertEquals(validaRichiestaConsulenza({ project_id: P, product: "pro-review" }), { ok: true, project_id: P, product: "pro-review" });
  assertEquals(validaRichiestaConsulenza({ project_id: P.toUpperCase(), product: "rider-pronto" }), { ok: true, project_id: P, product: "rider-pronto" });
  for (const brutto of [null, {}, { project_id: P }, { product: "pro-review" }, { project_id: "p-1", product: "pro-review" },
    { project_id: P + "x", product: "pro-review" }, { project_id: 5, product: "pro-review" }, { project_id: P, product: "gratis" },
    { project_id: P, product: "__proto__" }, { project_id: P, product: ["pro-review"] }]) {
    assertEquals(validaRichiestaConsulenza(brutto), { ok: false }, JSON.stringify(brutto));
  }
});

Deno.test("tetto per utente: oltre il massimo nelle ultime 24 ore si rifiuta", () => {
  assertEquals(MAX_RICHIESTE_24H, 10);
  assertEquals(troppeRichieste(MAX_RICHIESTE_24H - 1), false);
  assertEquals(troppeRichieste(MAX_RICHIESTE_24H), true, "la richiesta numero 11 non passa");
  assertEquals(troppeRichieste(null), false, "se il conteggio non c'è non si blocca nessuno");
});

Deno.test("nome: una riga sola, senza caratteri di controllo, con un tetto", () => {
  assertEquals(nomeUtentePulito("Mario Rossi"), "Mario Rossi");
  assertEquals(nomeUtentePulito("Mario\r\nBcc: x@example.invalid\u0000 Rossi"), "Mario Bcc: x@example.invalid Rossi");
  assertEquals(nomeUtentePulito("a‮b​c"), "a b c");
  assertEquals(nomeUtentePulito("x".repeat(500)).length, 100);
  assertEquals(nomeUtentePulito(undefined), "");
  assertEquals(nomeUtentePulito(42), "");
});

Deno.test("il corpo di una richiesta è piccolo: tetto di 2 KB", () => { assertEquals(MAX_CORPO_CONSULENZA, 2048); });
