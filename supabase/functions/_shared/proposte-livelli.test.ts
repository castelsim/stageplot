// deno test --allow-read=supabase supabase/functions/_shared/proposte-livelli.test.ts
// Le due voci che la porta `proposte` passa per i tre livelli (0172): `da_confermare` al proprietario, `subito` a chi collabora. Database e accesso finti.
import { assertEquals } from "jsr:@std/assert@1";
import { gestisciProposte, type ProposteDeps } from "./proposte-porta.ts";

const UID = "00000000-0000-0000-0000-0000000000a1", PROG = "10000000-0000-0000-0000-0000000000a1";
const b64 = (x: unknown) => btoa(JSON.stringify(x)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const SESSIONE = `${b64({ alg: "HS256" })}.${b64({ sub: UID, role: "authenticated" })}.firma`;

async function chiedi(corpo: unknown, dati: Record<string, unknown>): Promise<Record<string, unknown>> {
  const rpc = (fn: string) => Promise.resolve({ data: fn === "landing_throttle_hit" ? 1 : dati[fn] ?? null, error: null });
  const deps: ProposteDeps = { utente: () => Promise.resolve(UID), servizio: rpc, come: () => rpc, log: () => {} };
  const r = await gestisciProposte(new Request("https://x.test/proposte", { method: "POST", headers: { Authorization: "Bearer " + SESSIONE }, body: JSON.stringify(corpo) }), deps);
  return await r.json();
}

Deno.test("elenco: «da_confermare» passa quando c'è qualcuno, e senza non compare (risposta di prima)", async () => {
  const uno = [{ condiviso: PROG, email: "anna@esempio.test", nome: "Anna" }];
  assertEquals(await chiedi({ azione: "elenco", concerto: PROG }, { prp_elenco: { ok: true, proposte: [], auto: [], da_confermare: uno } }), { ok: true, proposte: [], auto: [], da_confermare: uno });
  for (const vuoto of [{}, { da_confermare: [] }]) {
    assertEquals(await chiedi({ azione: "elenco", concerto: PROG }, { prp_elenco: { ok: true, proposte: [], auto: [], ...vuoto } }), { ok: true, proposte: [], auto: [] });
  }
});

Deno.test("mie con le righe: «subito» solo se il database lo dice vero", async () => {
  for (const [subito, atteso] of [[true, true], [false, undefined], [undefined, undefined]] as const) {
    const r = await chiedi({ azione: "mie", concerto: PROG, righe: true }, { prp_mie: { ok: true, proposte: [], ...(subito === undefined ? {} : { subito }) }, prp_contesto: { ok: true, dati: { ok: false } } });
    assertEquals(r.subito, atteso, String(subito) + " " + JSON.stringify(r));
  }
});
