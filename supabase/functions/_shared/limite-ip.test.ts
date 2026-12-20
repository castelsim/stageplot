// B7 (revisione di sicurezza 20/12/2026): limite per impronta di IP, con la stessa tabella di track-landing.
import { assert, assertEquals } from "jsr:@std/assert@1";
import { improntaIp, LINK_MAX_ORA_CARICO, LINK_MAX_ORA_RINFRESCO, LINK_PREFISSO_CARICO, LINK_PREFISSO_RINFRESCO, oltreLimiteIp } from "./limite-ip.ts";

function finto(n: number | { message: string }) {
  const chiamate: { fn: string; args: Record<string, unknown> }[] = [];
  const rpc = (fn: string, args: Record<string, unknown>) => {
    chiamate.push({ fn, args });
    return Promise.resolve(typeof n === "number" ? { data: n, error: null } : { data: null, error: n });
  };
  return { rpc, chiamate };
}

Deno.test("impronta: 64 esadecimali, mai l'IP, dipende da prefisso e sale", async () => {
  const a = await improntaIp("gsp:", "203.0.113.7", "sale");
  assert(/^[0-9a-f]{64}$/.test(a) && !a.includes("203.0.113.7"));
  assert(a !== await improntaIp("gsp:", "203.0.113.7", "altro"));
  assert(a !== await improntaIp("gspp:", "203.0.113.7", "sale"), "i contatori delle due famiglie non si mescolano");
  assert(a !== await improntaIp("gsp:", "203.0.113.8", "sale"));
  assert(a !== "0".repeat(64), "mai la chiave globale di track-landing");
});

Deno.test("oltre il limite: sì solo se il contatore supera il massimo", async () => {
  const f = (n: number) => finto(n);
  const base = { ip: "203.0.113.7", salt: "sale", prefisso: "gsp:", max: 300 };
  assertEquals(await oltreLimiteIp({ ...base, rpc: f(300).rpc }), false, "al massimo si passa");
  assertEquals(await oltreLimiteIp({ ...base, rpc: f(301).rpc }), true);
  const g = finto(5); await oltreLimiteIp({ ...base, rpc: g.rpc });
  assertEquals(g.chiamate[0].fn, "landing_throttle_hit");
  assert(/^[0-9a-f]{64}$/.test(String(g.chiamate[0].args.p_ip_hash)));
});

Deno.test("senza IP o senza sale il limite è spento; un errore del database non blocca nessuno", async () => {
  const f = finto(9999);
  assertEquals(await oltreLimiteIp({ rpc: f.rpc, ip: "", salt: "sale", prefisso: "gsp:", max: 1 }), false);
  assertEquals(await oltreLimiteIp({ rpc: f.rpc, ip: "1.2.3.4", salt: "", prefisso: "gsp:", max: 1 }), false);
  assertEquals(f.chiamate.length, 0);
  const log: string[] = [];
  assertEquals(await oltreLimiteIp({ rpc: finto({ message: "giù" }).rpc, ip: "1.2.3.4", salt: "s", prefisso: "gsp:", max: 1, log: (m) => log.push(m) }), false);
  assertEquals(log.length, 1);
});

Deno.test("link condivisi: due famiglie di contatori (caricamento e rinfresco in diretta), il rinfresco molto più largo", () => {
  assertEquals([LINK_MAX_ORA_CARICO, LINK_MAX_ORA_RINFRESCO], [300, 6000]);
  assertEquals([LINK_PREFISSO_CARICO, LINK_PREFISSO_RINFRESCO], ["gsp:", "gspp:"]);
  assert(LINK_MAX_ORA_RINFRESCO >= 1440 * 3, "reggono almeno tre schede aperte in diretta dallo stesso Wi-Fi");
});
