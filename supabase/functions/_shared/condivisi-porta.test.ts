// deno test --allow-read=supabase supabase/functions/_shared/condivisi-porta.test.ts
// Il giro di una richiesta a `condiviso-leggi`: stati, limiti, segnatempo, errori. Database e accesso finti. Fra parentesi i punti del § 14.
import { assert, assertEquals } from "jsr:@std/assert@1";
import { gestisciCondiviso, LETTURE_ORA, type PortaDeps, RINFRESCHI_ORA } from "./condivisi-porta.ts";
import { segnoOpaco } from "./condivisi.ts";

const UID = "00000000-0000-0000-0000-0000000000b1", PROG = "10000000-0000-0000-0000-0000000000a1", COME = "20000000-0000-0000-0000-0000000000c1";
const b64 = (x: unknown) => btoa(JSON.stringify(x)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const jwt = (x: Record<string, unknown>) => `${b64({ alg: "HS256" })}.${b64(x)}.firma`;
const SESSIONE = jwt({ sub: UID, role: "authenticated" });
const DATI = { ok: true, segno: "d1", titolare: { nome: "Marta", email: "marta@esempio.test" }, titolo: "Serata", livello: "guarda", parti: ["orari"], ancora: null, ancora_gruppo: "", documento: { variants: [] }, eventi: {}, planimetria: null,
  sezioni: { convocazioni: "| 14:00 chiamare Ugo | Band | | | |" } };

type Finto = { chiamate: { fn: string; args: Record<string, unknown> }[]; utenti: string[]; log: string[]; deps: PortaDeps };
function finto(o: { utente?: PortaDeps["utente"]; colpi?: (h: string) => unknown; segno?: unknown; dati?: unknown; rotto?: string } = {}): Finto {
  const f: Finto = { chiamate: [], utenti: [], log: [], deps: null as unknown as PortaDeps };
  f.deps = {
    utente: (j) => { f.utenti.push(j); return (o.utente ?? (() => Promise.resolve(UID)))(j); },
    rpc: (fn, args) => {
      f.chiamate.push({ fn, args });
      if (o.rotto === fn) return Promise.resolve({ data: null, error: { message: "giù" } });
      if (fn === "landing_throttle_hit") return Promise.resolve({ data: o.colpi ? o.colpi(String(args.p_ip_hash)) : 1, error: null });
      return Promise.resolve({ data: fn === "cnd_segno" ? ("segno" in o ? o.segno : "d1") : ("dati" in o ? o.dati : DATI), error: null });
    },
    log: (m) => f.log.push(m),
  };
  return f;
}
const chiedi = (corpo: unknown, token: string | null = SESSIONE, metodo = "POST") => new Request("https://x.test/condiviso-leggi", { method: metodo, headers: token === null ? {} : { Authorization: "Bearer " + token }, body: metodo === "POST" ? (typeof corpo === "string" ? corpo : JSON.stringify(corpo)) : undefined });
const nomi = (f: Finto) => f.chiamate.map((c) => c.fn);

Deno.test("senza token, token vuoto, chiave pubblica o token scaduto: 401, e il database non si tocca (1)", async () => {
  for (const [t, utente] of [[null, undefined], ["", undefined], ["sb_publishable_x", () => Promise.resolve(null)], [SESSIONE, () => Promise.resolve(null)], [SESSIONE, () => Promise.resolve("non-un-codice")]] as [string | null, PortaDeps["utente"] | undefined][]) {
    const f = finto({ utente }), r = await gestisciCondiviso(chiedi({ progetto: PROG }, t), f.deps);
    assertEquals([r.status, await r.json(), f.chiamate.length], [401, { error: "non_autenticato" }, 0]);
  }
});
Deno.test("token di un'app esterna (OAuth) o illeggibile: 401 prima ancora di chiedere chi è (3)", async () => {
  for (const t of [jwt({ sub: UID, client_id: "x" }), jwt({ sub: UID, client_id: "" }), "non.leggibile", "a.b.c"]) {
    const f = finto(), r = await gestisciCondiviso(chiedi({ progetto: PROG }, t), f.deps); await r.body?.cancel();
    assertEquals([r.status, f.utenti.length, f.chiamate.length], [401, 0, 0], t);
  }
});
Deno.test("tutto ciò che non si può vedere riceve la stessa risposta, byte per byte, con o senza segnatempo (1)", async () => {
  const testi = new Set<string>(), S = "a".repeat(64);
  for (const [o, q] of [
    [{ dati: { ok: false, errore: "non_trovato" } }, { progetto: PROG }], [{ dati: null }, { progetto: PROG }], [{ dati: { ok: true } }, { progetto: PROG }], [{ dati: {} }, { progetto: PROG }], [{ segno: null }, { progetto: PROG, segno: S }],
    [{}, { progetto: "non-un-codice" }], [{}, {}], [{}, "non json"], [{}, "[]"], [{}, { progetto: PROG, come: "x" }], [{}, { progetto: PROG, come: "" }], [{}, { progetto: [PROG] }], [{}, "{" + " ".repeat(3000) + "}"],
    [{ dati: { ok: false, errore: "non_trovato" } }, { progetto: PROG, come: COME }],
  ] as [Parameters<typeof finto>[0], unknown][]) {
    const r = await gestisciCondiviso(chiedi(q), finto(o).deps);
    assertEquals(r.status, 404); testi.add(await r.text() + JSON.stringify([...r.headers]));
  }
  assertEquals(testi.size, 1);
});
Deno.test("l'utente viene dal token, mai dalla richiesta; niente si conserva", async () => {
  const f = finto(), r = await gestisciCondiviso(chiedi({ progetto: PROG, p_uid: "altro", uid: "altro", utente: "altro" }), f.deps), j = await r.json();
  assertEquals(r.status, 200); assertEquals(r.headers.get("cache-control"), "private, no-store, max-age=0"); assertEquals(r.headers.get("access-control-allow-origin"), "https://stageplot.it");
  assertEquals(nomi(f), ["landing_throttle_hit", "cnd_dati"]); assertEquals(f.chiamate[1].args, { p_uid: UID, p_progetto: PROG, p_come: null }); assertEquals(f.utenti, [SESSIONE]);
  assertEquals(j.orari, [{ da_chiarire: true, cosa: "Band" }]); assert(!("nascoste" in j)); assertEquals(j.segno, await segnoOpaco("d1", null));
});
Deno.test("«Prova come»: il codice dell'invito arriva al database, che decide; il conteggio delle celle nascoste c'è solo lì", async () => {
  const f = finto(), j = await (await gestisciCondiviso(chiedi({ progetto: PROG, come: COME }), f.deps)).json();
  assertEquals(f.chiamate[1].args.p_come, COME); assertEquals(j.nascoste, { orari: 1 });
});
Deno.test("«Prova come» prima dell'invito: le parti arrivano al database con l'utente del token; malscritte o mescolate con un invito = 404 senza chiedere", async () => {
  const f = finto(), j = await (await gestisciCondiviso(chiedi({ progetto: PROG, prova: ["orari", "note"], p_uid: "altro" }), f.deps)).json();
  assertEquals(nomi(f), ["landing_throttle_hit", "cnd_anteprima"]); assertEquals(f.chiamate[1].args, { p_uid: UID, p_progetto: PROG, p_parti: ["orari", "note"], p_come: null });
  for (const solo of [true, false]) { const p = finto(); await gestisciCondiviso(chiedi({ progetto: PROG, prova: ["pasti"], solo }), p.deps); assertEquals(p.chiamate[1].args, { p_uid: UID, p_progetto: PROG, p_parti: ["pasti"], p_come: null, p_solo: solo }); }
  for (const solo of ["true", 1, null]) { const p = finto(); assertEquals([(await gestisciCondiviso(chiedi({ progetto: PROG, prova: ["pasti"], solo }), p.deps)).status, p.chiamate.some((c) => c.fn === "cnd_anteprima")], [404, false]); }
  const inv = finto(); await gestisciCondiviso(chiedi({ progetto: PROG, prova: ["orari"], come: COME }), inv.deps); assertEquals(inv.chiamate[1], { fn: "cnd_anteprima", args: { p_uid: UID, p_progetto: PROG, p_parti: ["orari"], p_come: COME } });
  assertEquals(j.nascoste, { orari: 1 });
  for (const q of [{ prova: [] }, { prova: "palco" }, { prova: ["contatti"] }, { prova: [1] }, { prova: { 0: "palco" } }, { prova: Array(8).fill("palco") }, { prova: ["palco"], come: "altro" }, { prova: ["palco"], segno: "a".repeat(64) }]) {
    const g = finto(), r = await gestisciCondiviso(chiedi({ progetto: PROG, ...q }), g.deps);
    assertEquals([r.status, await r.json(), nomi(g)], [404, { error: "non_trovato" }, ["landing_throttle_hit"]]);
  }
  const no = finto({ dati: { ok: false, errore: "non_trovato" } }), r = await gestisciCondiviso(chiedi({ progetto: PROG, prova: ["palco"] }), no.deps); assertEquals([r.status, await r.json()], [404, { error: "non_trovato" }]);
  const giu = finto({ rotto: "cnd_anteprima" }), s = await gestisciCondiviso(chiedi({ progetto: PROG, prova: ["palco"] }), giu.deps); assertEquals([s.status, await s.json()], [503, { error: "riprova" }]);
});
Deno.test("rinfresco: uguale = nessun dato; cambiato = lettura completa, contata; il segno si controlla nel database (7)", async () => {
  const segno = await segnoOpaco("d1", null);
  let f = finto(); assertEquals(await (await gestisciCondiviso(chiedi({ progetto: PROG, segno }), f.deps)).json(), { segno, uguale: true }); assertEquals(nomi(f), ["landing_throttle_hit", "cnd_segno"]);
  f = finto({ segno: "d2" }); const j = await (await gestisciCondiviso(chiedi({ progetto: PROG, segno }), f.deps)).json();
  assertEquals(nomi(f), ["landing_throttle_hit", "cnd_segno", "landing_throttle_hit", "cnd_dati"]); assert(j.orari);
  assert(f.chiamate[0].args.p_ip_hash !== f.chiamate[2].args.p_ip_hash, "due contatori separati");
  f = finto(); await (await gestisciCondiviso(chiedi({ progetto: PROG, segno: "corto" }), f.deps)).json(); assertEquals(nomi(f), ["landing_throttle_hit", "cnd_dati"], "un segno malscritto è una lettura");
  f = finto(); const p = await (await gestisciCondiviso(chiedi({ progetto: PROG, segno, come: COME }), f.deps)).json(); assert(!p.uguale, "il segno del collaboratore non vale nella prova del titolare");
});
Deno.test("limite per utente: 300 letture e 1.200 rinfreschi; oltre 429; il contatore è dell'utente, non dell'indirizzo", async () => {
  const segno = "a".repeat(64);
  for (const [max, q] of [[LETTURE_ORA, { progetto: PROG }], [RINFRESCHI_ORA, { progetto: PROG, segno }]] as [number, unknown][]) {
    let r = await gestisciCondiviso(chiedi(q), finto({ colpi: () => max, segno: null, dati: null }).deps); await r.body?.cancel(); assertEquals(r.status, 404);
    const f = finto({ colpi: () => max + 1 }); r = await gestisciCondiviso(chiedi(q), f.deps); await r.body?.cancel(); assertEquals([r.status, nomi(f)], [429, ["landing_throttle_hit"]]);
  }
  assertEquals([LETTURE_ORA, RINFRESCHI_ORA], [300, 1200]);
  const visti = new Set<unknown>();
  for (const u of [UID, UID.replace("b1", "b2")]) { const f = finto({ utente: () => Promise.resolve(u) }); await (await gestisciCondiviso(chiedi({ progetto: PROG }), f.deps)).body?.cancel(); visti.add(f.chiamate[0].args.p_ip_hash); assert(/^[0-9a-f]{64}$/.test(String(f.chiamate[0].args.p_ip_hash))); }
  assertEquals(visti.size, 2);
  let n = 0; const f = finto({ segno: "d2", colpi: () => (n++ ? LETTURE_ORA + 1 : 1) }), r = await gestisciCondiviso(chiedi({ progetto: PROG, segno }), f.deps); await r.body?.cancel();
  assertEquals([r.status, nomi(f).includes("cnd_dati")], [429, false], "col segno vecchio non si aggira il limite delle letture");
});
Deno.test("contatore, database o accesso che non rispondono: 503, mai 404 e mai i dati", async () => {
  const segno = "a".repeat(64);
  for (const [o, q] of [[{ rotto: "landing_throttle_hit" }, { progetto: PROG }], [{ colpi: () => null }, { progetto: PROG }], [{ rotto: "cnd_dati" }, { progetto: PROG }], [{ rotto: "cnd_segno" }, { progetto: PROG, segno }],
    [{ utente: () => Promise.reject(new Error("segreto del concerto")) }, { progetto: PROG }]] as [Parameters<typeof finto>[0], unknown][]) {
    const f = finto(o), r = await gestisciCondiviso(chiedi(q), f.deps);
    assertEquals([r.status, await r.json()], [503, { error: "riprova" }]); assertEquals(f.log.length, 1); assert(!f.log[0].includes("segreto"));
  }
});
Deno.test("titoli di inviti e concerti: filtrati, per l'utente del token, contati a parte; errore = 503", async () => {
  const dati = { ok: true, inviti: [{ id: "a", titolo: "Gala budget 3000", luogo: "Teatro di prova", titolare: { email: "marta@esempio.test" } }], concerti: [] };
  const f = finto({ dati }), r = await gestisciCondiviso(chiedi({ miei: true, p_uid: "altro" }), f.deps);
  assertEquals([r.status, await r.json()], [200, { inviti: [{ id: "a", titolo: "Concerto", luogo: "Teatro di prova" }], concerti: [] }]);
  assertEquals(nomi(f), ["landing_throttle_hit", "cnd_miei_per"]); assertEquals(f.chiamate[1].args, { p_uid: UID });
  const giu = finto({ rotto: "cnd_miei_per" }), g = await gestisciCondiviso(chiedi({ miei: true }), giu.deps); assertEquals([g.status, await g.json()], [503, { error: "riprova" }]);
  const tanti = finto({ colpi: () => RINFRESCHI_ORA + 1 }), t = await gestisciCondiviso(chiedi({ miei: true }), tanti.deps); await t.body?.cancel(); assertEquals([t.status, nomi(tanti)], [429, ["landing_throttle_hit"]]);
  for (const x of ["true", 1, {}]) { const n = finto(), q = await gestisciCondiviso(chiedi({ miei: x }), n.deps); await q.body?.cancel(); assertEquals([q.status, nomi(n).includes("cnd_miei_per")], [404, false]); }
});
Deno.test("OPTIONS e altri metodi", async () => {
  const f = finto(); let r = await gestisciCondiviso(chiedi(null, null, "OPTIONS"), f.deps); await r.body?.cancel(); assertEquals(r.status, 200);
  r = await gestisciCondiviso(chiedi(null, SESSIONE, "GET"), f.deps); await r.body?.cancel(); assertEquals([r.status, f.chiamate.length], [405, 0]);
});
