// B19 (revisione di sicurezza 20/12/2026): il tetto del corpo si applica MENTRE lo si legge.
import { assertEquals } from "jsr:@std/assert@1";
import { leggiCorpoLimitato } from "./corpo-limitato.ts";

const richiesta = (corpo: BodyInit | null, headers: Record<string, string> = {}) =>
  new Request("http://x/f", { method: "POST", body: corpo, headers });

Deno.test("corpo entro il tetto: testo intero, byte contati", async () => {
  const r = await leggiCorpoLimitato(richiesta('{"a":"è"}'), 100);
  assertEquals(r, { testo: '{"a":"è"}', byte: 10, troppoGrande: false });
});

Deno.test("corpo vuoto o assente: testo vuoto, non troppo grande", async () => {
  assertEquals(await leggiCorpoLimitato(richiesta(null), 100), { testo: "", byte: 0, troppoGrande: false });
  assertEquals((await leggiCorpoLimitato(richiesta(""), 100)).troppoGrande, false);
});

Deno.test("al limite si passa, un byte oltre no", async () => {
  assertEquals((await leggiCorpoLimitato(richiesta("x".repeat(100)), 100)).troppoGrande, false);
  const r = await leggiCorpoLimitato(richiesta("x".repeat(101)), 100);
  assertEquals([r.troppoGrande, r.testo, r.byte], [true, "", 101]);
});

Deno.test("corpo enorme: non si tiene in memoria (testo vuoto), ma si consuma tutto per contarlo", async () => {
  const pezzo = new Uint8Array(64 * 1024).fill(97);
  let inviati = 0;
  const flusso = new ReadableStream<Uint8Array>({
    pull(c) { if (inviati >= 100) { c.close(); return; } inviati++; c.enqueue(pezzo); },
  });
  const req = new Request("http://x/f", { method: "POST", body: flusso, duplex: "half" } as RequestInit);
  const r = await leggiCorpoLimitato(req, 1000);
  assertEquals(r.troppoGrande, true);
  assertEquals(r.testo, "");
  assertEquals(r.byte, 100 * 64 * 1024);
  assertEquals(inviati, 100, "il corpo è stato consumato fino in fondo (niente connessione appesa)");
});

Deno.test("UTF-8 spezzato fra due pezzi si ricompone", async () => {
  const bytes = new TextEncoder().encode("è€😀");
  const flusso = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(bytes.slice(0, 2)); c.enqueue(bytes.slice(2)); c.close(); } });
  const r = await leggiCorpoLimitato(new Request("http://x/f", { method: "POST", body: flusso, duplex: "half" } as RequestInit), 100);
  assertEquals(r.testo, "è€😀");
});
