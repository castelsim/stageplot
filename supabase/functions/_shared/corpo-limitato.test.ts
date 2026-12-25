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

// sic_12 (#4): il tetto di ogni funzione pubblica e la firma Stripe sul corpo grezzo.
import { MAX_CORPO_STRIPE } from "./corpo-limitato.ts";

const aPezzi = (bytes: Uint8Array, n: number) => new ReadableStream<Uint8Array>({
  start(c) { for (let i = 0; i < bytes.length; i += n) c.enqueue(bytes.slice(i, i + n)); c.close(); },
});
const daFlusso = (f: ReadableStream<Uint8Array>) => new Request("http://x/f", { method: "POST", body: f, duplex: "half" } as RequestInit);

Deno.test("sic_12: corpo spezzato in pezzi da 7 byte, al tetto passa e tetto+1 dà troppoGrande", async () => {
  const al = new TextEncoder().encode("a".repeat(MAX_CORPO_STRIPE));
  assertEquals((await leggiCorpoLimitato(daFlusso(aPezzi(al, 7)), MAX_CORPO_STRIPE)).troppoGrande, false);
  const oltre = new TextEncoder().encode("a".repeat(MAX_CORPO_STRIPE + 1));
  const r = await leggiCorpoLimitato(daFlusso(aPezzi(oltre, 7)), MAX_CORPO_STRIPE);
  assertEquals([r.troppoGrande, r.byte], [true, MAX_CORPO_STRIPE + 1]);
});

// Lo schema di firma di Stripe è «t=<ts>,v1=HMAC-SHA256(segreto, "<ts>.<corpo grezzo>")»: qui lo si ricalcola con WebCrypto
// (nessuna dipendenza esterna nei test condivisi) sul testo letto a pezzi e sui byte originali.
async function hmacHex(segreto: string, msg: Uint8Array<ArrayBuffer>): Promise<string> {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(segreto), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return [...new Uint8Array(await crypto.subtle.sign("HMAC", k, msg))].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const conPrefisso = (ts: string, corpo: Uint8Array): Uint8Array<ArrayBuffer> => new Uint8Array([...new TextEncoder().encode(ts + "."), ...corpo]);

Deno.test("sic_12: Stripe, la firma si calcola identica sul corpo letto a pezzi (UTF-8 spezzato, spazi, a capo finali: byte per byte)", async () => {
  const payload = `{"id":"evt_1","object":"event","data":{"object":{"n":"è€😀  "}}} \n\n`;
  const originali = new TextEncoder().encode(payload);
  const firmaAttesa = await hmacHex("whsec_test", conPrefisso("1700000000", originali));
  const letto = await leggiCorpoLimitato(daFlusso(aPezzi(originali, 3)), MAX_CORPO_STRIPE);
  assertEquals(letto.testo, payload);
  assertEquals(await hmacHex("whsec_test", conPrefisso("1700000000", new TextEncoder().encode(letto.testo))), firmaAttesa);
  // controprova: un byte in meno (a capo finale tolto) e la firma cambia
  assertEquals((await hmacHex("whsec_test", conPrefisso("1700000000", new TextEncoder().encode(letto.testo.trimEnd())))) === firmaAttesa, false);
});

import { gestisciAvvisa, MAX_CORPO_AVVISA } from "./bgl-avvisa.ts";
import { gestisciAccount, MAX_CORPO_ACCOUNT } from "./bgl-account.ts";
import { gestisciPrenota, MAX_CORPO } from "./bgl-prenota.ts";

Deno.test("sic_12: prenota, avvisa e account — corpo a pezzi oltre il tetto = 413 e il flusso è consumato; al tetto non è 413", async () => {
  const env = { get: () => undefined };
  const sbagliato = () => { throw new Error("non doveva essere chiamato"); };
  const deps = { env, utente: sbagliato, rpc: sbagliato, invia: sbagliato, elimina: sbagliato } as never;
  for (const [f, max] of [[gestisciPrenota, MAX_CORPO], [gestisciAvvisa, MAX_CORPO_AVVISA], [gestisciAccount, MAX_CORPO_ACCOUNT]] as const) {
    const grande = daFlusso(aPezzi(new TextEncoder().encode(" ".repeat(max + 1)), 5));
    const r = await (f as (r: Request, d: never) => Promise<Response>)(grande, deps);
    assertEquals([r.status, (await r.json()).errore], [413, "richiesta_troppo_grande"]);
    assertEquals(grande.bodyUsed, true);
    const alTetto = daFlusso(aPezzi(new TextEncoder().encode(" ".repeat(max)), 5));
    assertEquals(((await (f as (r: Request, d: never) => Promise<Response>)(alTetto, deps)).status) !== 413, true);
  }
});

Deno.test("sic_12: flusso caduto a metà = interrotto (non corpo vuoto)", async () => {
  const f = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new Uint8Array([1, 2])); c.error(new Error("rete")); } });
  const r = await leggiCorpoLimitato(daFlusso(f), 100);
  assertEquals([r.interrotto, r.testo], [true, ""]);
  assertEquals((await leggiCorpoLimitato(richiesta("ok"), 100)).interrotto, undefined);
});
