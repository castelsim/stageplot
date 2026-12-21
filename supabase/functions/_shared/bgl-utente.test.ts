// Biglietteria: chi chiama, dal token. O1b: un token OAuth (client_id) non è mai un utente della biglietteria.
import { assertEquals } from "jsr:@std/assert@1";
import { utenteDa } from "./bgl-utente.ts";

const b = (o: unknown) => btoa(JSON.stringify(o)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const jwt = (p: unknown) => `${b({ alg: "ES256" })}.${b(p)}.firma`;

Deno.test("utenteDa: un token di sessione si risolve in utente; uno OAuth no, e l'account non viene nemmeno interrogato", async () => {
  let chiamate = 0;
  const getUser = () => { chiamate++; return Promise.resolve({ data: { user: { id: "u1", email: "a@example.invalid", email_confirmed_at: "2026-01-01" } }, error: null }); };
  const u = utenteDa(getUser);
  assertEquals(await u(jwt({ role: "authenticated", sub: "u1" })), { id: "u1", email: "a@example.invalid", verificata: true });
  assertEquals(chiamate, 1);
  assertEquals(await u(jwt({ role: "authenticated", sub: "u1", client_id: "client-finto" })), null);
  assertEquals(chiamate, 1, "con client_id getUser non si chiama");
});
