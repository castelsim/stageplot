// deno test --allow-read=supabase supabase/functions/_shared/condivisi-link.test.ts
// L'invito con link (`condiviso-link`): codice, custodia, stati, limiti, messaggi. Database e accesso finti.
import { assert, assertEquals, assertMatch, assertNotEquals } from "jsr:@std/assert@1";
import { ACCETTA_ORA, codiceInvito, gestisciLink, GUARDA_ORA, improntaCodice, IP_ORA, type LinkDeps, messaggiInvito, TITOLARE_ORA } from "./condivisi-link.ts";

const UID = "00000000-0000-0000-0000-0000000000a1", PROG = "10000000-0000-0000-0000-0000000000a1", INV = "30000000-0000-0000-0000-000000000001";
const CHIAVE = "chiave-di-prova", CHIAVE2 = "altra-chiave";
const b64 = (x: unknown) => btoa(JSON.stringify(x)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const jwt = (x: Record<string, unknown>) => `${b64({ alg: "HS256" })}.${b64(x)}.firma`;
const SESSIONE = jwt({ sub: UID, role: "authenticated" });
const PUBBLICA = jwt({ role: "anon" });
const SCADE = "2027-01-09T12:00:00Z";

type Chiamata = { fn: string; args: Record<string, unknown> };
type Finto = { chiamate: Chiamata[]; log: string[]; deps: LinkDeps };
function finto(o: { uid?: string | null; dati?: Record<string, unknown>; colpi?: number; colpiPer?: (h: string) => number; rotto?: string; chiave?: string; ip?: string; salt?: string } = {}): Finto {
  const f: Finto = { chiamate: [], log: [], deps: null as unknown as LinkDeps };
  f.deps = {
    utente: (j) => Promise.resolve(j === PUBBLICA ? null : o.uid === undefined ? UID : o.uid),
    rpc: (fn, args) => {
      f.chiamate.push({ fn, args });
      if (o.rotto === fn) return Promise.resolve({ data: null, error: { message: "giù" } });
      if (fn === "landing_throttle_hit") return Promise.resolve({ data: o.colpiPer ? o.colpiPer(String(args.p_ip_hash)) : o.colpi ?? 1, error: null });
      return Promise.resolve({ data: o.dati && fn in o.dati ? o.dati[fn] : null, error: null });
    },
    chiave: o.chiave ?? CHIAVE,
    ip: o.ip ?? "203.0.113.9",
    salt: o.salt ?? "sale",
    nuovoId: () => INV,
    log: (m) => f.log.push(m),
  };
  return f;
}
const chiedi = (corpo: unknown, token: string | null = SESSIONE, metodo = "POST") =>
  new Request("https://x.test/condiviso-link", { method: metodo, headers: token === null ? {} : { Authorization: "Bearer " + token }, body: metodo === "POST" ? (typeof corpo === "string" ? corpo : JSON.stringify(corpo)) : undefined });
const rpc = (f: Finto) => f.chiamate.filter((c) => c.fn !== "landing_throttle_hit");
const CREATO = { ok: true, scade_il: SCADE, parti: ["palco", "orari", "scaletta"], nome: "Anna" };
const CREA = { azione: "crea", concerto: PROG, parti: ["palco", "orari", "scaletta"], nome: "Anna" };
const vai = async (f: Finto, corpo: unknown, token: string | null = SESSIONE) => {
  const r = await gestisciLink(chiedi(corpo, token), f.deps);
  return [r.status, await r.json()] as [number, Record<string, unknown>];
};

Deno.test("il codice: 22 caratteri (128 bit), dipende da chiave e invito, mai uguale per due inviti", async () => {
  const a = await codiceInvito(CHIAVE, INV);
  assertMatch(a, /^[A-Za-z0-9_-]{22}$/);
  assertEquals(a, await codiceInvito(CHIAVE, INV));
  assertNotEquals(a, await codiceInvito(CHIAVE2, INV));
  assertNotEquals(a, await codiceInvito(CHIAVE, "30000000-0000-0000-0000-000000000002"));
  assertMatch(await improntaCodice(a), /^[0-9a-f]{64}$/);
});

Deno.test("crea: al database va solo l'impronta del codice, mai il codice; il link lo ha dopo il #", async () => {
  const f = finto({ dati: { cnd_link_crea: CREATO } }), [stato, j] = await vai(f, CREA);
  const codice = await codiceInvito(CHIAVE, INV);
  assertEquals(stato, 200);
  assertEquals(j.link, "https://stageplot.it/invito/#" + codice);
  assertEquals([j.ok, j.id, j.scade, j.parti, j.nome], [true, INV, SCADE, CREATO.parti, "Anna"]);
  assertEquals(rpc(f), [{ fn: "cnd_link_crea", args: { p_uid: UID, p_progetto: PROG, p_id: INV, p_parti: CREA.parti, p_nome: "Anna", p_impronta: await improntaCodice(codice) } }]);
  assert(!JSON.stringify(f.chiamate).includes(codice), "il codice non arriva mai al database");
  assert(!f.log.join(" ").includes(codice), "né ai registri");
});

Deno.test("crea: l'utente viene dal token, mai dalla richiesta; il nome è ripulito e corto; vuoto = null", async () => {
  const f = finto({ dati: { cnd_link_crea: CREATO } });
  await vai(f, { ...CREA, p_uid: "altro", uid: "altro", p_id: "altro", nome: "  An\u0000na\u202E \n Rossi " + "x".repeat(100) });
  const a = rpc(f)[0].args;
  assertEquals([a.p_uid, a.p_id], [UID, INV]);
  assertEquals(a.p_nome, ("Anna Rossi " + "x".repeat(100)).slice(0, 60));
  for (const nome of [undefined, null, "", "   ", 7, {}]) {
    const g = finto({ dati: { cnd_link_crea: CREATO } });
    await vai(g, { ...CREA, nome });
    assertEquals(rpc(g)[0].args.p_nome, null, String(nome));
  }
});

Deno.test("crea: richiesta che non va bene non tocca il database", async () => {
  for (const q of [{ ...CREA, concerto: "x" }, { ...CREA, concerto: undefined }, { ...CREA, parti: [] }, { ...CREA, parti: "orari" }, { ...CREA, parti: ["orari", "telefoni"] },
    { ...CREA, parti: ["nomi", "note"] }, { ...CREA, parti: Array(8).fill("orari") }]) {
    const f = finto(), [stato, j] = await vai(f, q);
    assertEquals([stato, j.ok, j.errore], [200, false, "dati_non_validi"], JSON.stringify(q));
    assertEquals(rpc(f), []);
  }
});

Deno.test("crea: i rifiuti del database escono col loro nome, senza link", async () => {
  for (const [dato, errore] of [["non_trovato", "non_trovato"], ["condivisi_spenti", "spento"], ["troppi", "troppi"], ["dati_non_validi", "dati_non_validi"]]) {
    const f = finto({ dati: { cnd_link_crea: { ok: false, errore: dato } } }), [stato, j] = await vai(f, CREA);
    assertEquals([stato, j], [200, { ok: false, errore }], dato);
  }
});

Deno.test("copia: ridà lo stesso link di prima; se la chiave del servizio è cambiata, da_rifare", async () => {
  const codice = await codiceInvito(CHIAVE, INV), riga = { ok: true, impronta: await improntaCodice(codice), scade_il: SCADE, parti: ["orari"], nome: null };
  const f = finto({ dati: { cnd_link_copia: riga } }), [stato, j] = await vai(f, { azione: "copia", invito: INV });
  assertEquals([stato, j.ok, j.link, j.parti, j.nome], [200, true, "https://stageplot.it/invito/#" + codice, ["orari"], null]);
  assertEquals(rpc(f), [{ fn: "cnd_link_copia", args: { p_uid: UID, p_id: INV } }]);
  assert(!("impronta" in j), "l'impronta non esce");
  const [, k] = await vai(finto({ chiave: CHIAVE2, dati: { cnd_link_copia: riga } }), { azione: "copia", invito: INV });
  assertEquals(k, { ok: false, errore: "da_rifare" });
  for (const errore of ["non_trovato", "scaduto"]) {
    const [, e] = await vai(finto({ dati: { cnd_link_copia: { ok: false, errore } } }), { azione: "copia", invito: INV });
    assertEquals(e, { ok: false, errore });
  }
  const g = finto();
  assertEquals((await vai(g, { azione: "copia", invito: "x" }))[1], { ok: false, errore: "non_trovato" });
  assertEquals(rpc(g), []);
});

Deno.test("guarda senza accesso (anche con la chiave pubblica): passa l'impronta e utente null; esce solo lo stato e le parti", async () => {
  const codice = await codiceInvito(CHIAVE, INV);
  for (const t of [null, PUBBLICA]) {
    const f = finto({ dati: { cnd_link_guarda: { ok: true, stato: "aperto", parti: ["orari"], progetto: PROG, titolo: "Serata", email: "x@y.test" } } });
    const [stato, j] = await vai(f, { azione: "guarda", codice }, t);
    assertEquals([stato, j], [200, { ok: true, stato: "aperto", parti: ["orari"] }], "niente concerto né persone prima dell'accesso");
    assertEquals(rpc(f), [{ fn: "cnd_link_guarda", args: { p_impronta: await improntaCodice(codice), p_uid: null } }]);
  }
});

Deno.test("guarda da dentro: «dentro» e «tuo» portano al concerto; gli altri stati niente", async () => {
  const codice = await codiceInvito(CHIAVE, INV);
  for (const [dato, atteso] of [
    [{ ok: true, stato: "dentro", progetto: PROG }, { ok: true, stato: "dentro", progetto: PROG }],
    [{ ok: true, stato: "tuo", progetto: PROG }, { ok: true, stato: "tuo", progetto: PROG }],
    [{ ok: true, stato: "usato", progetto: PROG }, { ok: true, stato: "usato" }],
    [{ ok: true, stato: "scaduto", parti: ["orari"] }, { ok: true, stato: "scaduto" }],
    [{ ok: false, errore: "non_valido" }, { ok: false, errore: "non_valido" }],
  ]) {
    const [, j] = await vai(finto({ dati: { cnd_link_guarda: dato } }), { azione: "guarda", codice });
    assertEquals(j, atteso);
  }
});

Deno.test("codice scritto male o inventato: la stessa risposta, byte per byte", async () => {
  const testi = new Set<string>();
  for (const codice of [undefined, null, 7, "", "corto", "a".repeat(21), "a".repeat(23), "a".repeat(21) + "=", "a".repeat(22) + "\n", ["a".repeat(22)], "a".repeat(22)]) {
    for (const azione of ["guarda", "accetta"]) {
      const f = finto({ dati: { cnd_link_guarda: { ok: false, errore: "non_valido" }, cnd_link_accetta: { ok: false, errore: "non_valido" } } });
      const r = await gestisciLink(chiedi({ azione, codice }), f.deps);
      testi.add(r.status + await r.text());
      if (codice !== "a".repeat(22)) assertEquals(rpc(f), [], String(codice));
    }
  }
  assertEquals([...testi], ['200{"ok":false,"errore":"non_valido"}']);
});

Deno.test("accetta: vuole l'accesso; passa utente e impronta; esce solo il concerto o l'errore", async () => {
  const codice = await codiceInvito(CHIAVE, INV);
  for (const t of [null, PUBBLICA]) {
    const f = finto(), [stato, j] = await vai(f, { azione: "accetta", codice }, t);
    assertEquals([stato, j.errore], [401, "non_autenticato"]);
    assertEquals(f.chiamate, []);
  }
  const f = finto({ dati: { cnd_link_accetta: { ok: true, progetto: PROG, email: "x@y.test" } } }), [stato, j] = await vai(f, { azione: "accetta", codice });
  assertEquals([stato, j], [200, { ok: true, progetto: PROG }]);
  assertEquals(rpc(f), [{ fn: "cnd_link_accetta", args: { p_uid: UID, p_impronta: await improntaCodice(codice) } }]);
  for (const errore of ["usato", "scaduto", "non_valido", "tuo", "email"]) {
    const [, e] = await vai(finto({ dati: { cnd_link_accetta: { ok: false, errore, progetto: PROG } } }), { azione: "accetta", codice });
    assertEquals(e, { ok: false, errore });
  }
});

Deno.test("crea e copia senza accesso, o con token scaduto: 401 e il database non si tocca", async () => {
  for (const q of [CREA, { azione: "copia", invito: INV }]) {
    for (const [t, uid] of [[null, UID], ["", UID], [PUBBLICA, UID], [SESSIONE, null], [SESSIONE, "non-un-codice"]] as [string | null, string | null][]) {
      const f = finto({ uid }), [stato] = await vai(f, q, t);
      assertEquals([stato, f.chiamate.length], [401, 0]);
    }
  }
});

Deno.test("token di un'app esterna (OAuth): 401 prima di tutto, per ogni azione", async () => {
  const codice = await codiceInvito(CHIAVE, INV);
  for (const q of [CREA, { azione: "copia", invito: INV }, { azione: "guarda", codice }, { azione: "accetta", codice }]) {
    const f = finto(), r = await gestisciLink(chiedi(q, jwt({ sub: UID, client_id: "x" })), f.deps);
    await r.body?.cancel();
    assertEquals([r.status, f.chiamate.length], [401, 0]);
  }
});

Deno.test("limiti: oltre il tetto per utente o per indirizzo, 429 senza toccare gli inviti", async () => {
  const codice = await codiceInvito(CHIAVE, INV);
  for (const [q, tetto] of [[CREA, TITOLARE_ORA], [{ azione: "copia", invito: INV }, TITOLARE_ORA], [{ azione: "accetta", codice }, ACCETTA_ORA], [{ azione: "guarda", codice }, GUARDA_ORA]] as [unknown, number][]) {
    const dati = { cnd_link_crea: CREATO, cnd_link_copia: { ok: false, errore: "scaduto" }, cnd_link_accetta: { ok: false, errore: "usato" }, cnd_link_guarda: { ok: true, stato: "usato" } };
    const sotto = finto({ colpi: tetto, dati });
    assertEquals((await vai(sotto, q))[0], 200);
    const sopra = finto({ colpi: Math.max(tetto, IP_ORA) + 1, dati }), [stato, j] = await vai(sopra, q);
    assertEquals([stato, j.errore], [429, "troppi_tentativi"]);
    assertEquals(rpc(sopra), []);
  }
  // senza accesso conta l'indirizzo
  const f = finto({ colpi: IP_ORA + 1 });
  assertEquals((await vai(f, { azione: "guarda", codice }, null))[0], 429);
});

Deno.test("limiti: nel contatore non finiscono né l'indirizzo né l'account in chiaro, e le famiglie sono separate", async () => {
  const codice = await codiceInvito(CHIAVE, INV), viste: string[] = [];
  const f = finto({ dati: { cnd_link_guarda: { ok: true, stato: "usato" }, cnd_link_accetta: { ok: false, errore: "usato" }, cnd_link_crea: CREATO }, colpiPer: (h) => (viste.push(h), 1) });
  await vai(f, { azione: "guarda", codice }); await vai(f, { azione: "accetta", codice }); await vai(f, CREA);
  assert(viste.length >= 5);
  for (const h of viste) assertMatch(h, /^[0-9a-f]{64}$/);
  assertEquals(new Set(viste).size, 4, "un contatore per guardare, uno per accettare, uno per il titolare, e uno per indirizzo per le due azioni di chi riceve");
  assert(!JSON.stringify(f.chiamate).includes("203.0.113.9"));
});

Deno.test("se il contatore o il database non rispondono: 503, e niente dettagli", async () => {
  const codice = await codiceInvito(CHIAVE, INV);
  for (const [q, fn] of [[CREA, "cnd_link_crea"], [{ azione: "copia", invito: INV }, "cnd_link_copia"], [{ azione: "guarda", codice }, "cnd_link_guarda"], [{ azione: "accetta", codice }, "cnd_link_accetta"]] as [unknown, string][]) {
    for (const rotto of ["landing_throttle_hit", fn]) {
      // le altre chiamate rispondono bene: il 503 deve venire proprio da quella rotta
      const f = finto({ rotto, dati: { cnd_link_crea: CREATO, cnd_link_copia: { ok: false, errore: "scaduto" }, cnd_link_guarda: { ok: true, stato: "usato" }, cnd_link_accetta: { ok: true, progetto: PROG } } });
      const [stato, j] = await vai(f, q);
      assertEquals([stato, j], [503, { ok: false, errore: "riprova" }], rotto + " " + fn);
      if (rotto === "landing_throttle_hit") assertEquals(rpc(f), [], "senza contatore non si va avanti");
    }
    const [stato, j] = await vai(finto({}), q); // risposta vuota dal database
    assertEquals([stato, j.errore], [503, "riprova"], "vuoto " + fn);
  }
});

Deno.test("un guasto che si porta dietro il codice non lo scrive nei registri", async () => {
  const codice = await codiceInvito(CHIAVE, INV), f = finto();
  f.deps.rpc = (fn) => { if (fn === "landing_throttle_hit") return Promise.resolve({ data: 1, error: null }); throw new Error("rotto con " + codice); };
  const [stato] = await vai(f, { azione: "accetta", codice });
  assertEquals(stato, 503);
  assert(f.log.length > 0 && !f.log.join(" ").includes(codice), f.log.join(" "));
});

Deno.test("metodo, corpo e azione: 405, 400, e le intestazioni di sempre (niente cache, solo stageplot.it)", async () => {
  assertEquals((await gestisciLink(chiedi(null, null, "GET"), finto().deps)).status, 405);
  const o = await gestisciLink(chiedi(null, null, "OPTIONS"), finto().deps);
  assertEquals([o.status, o.headers.get("access-control-allow-origin")], [200, "https://stageplot.it"]);
  await o.body?.cancel();
  for (const q of ["non json", "[]", "7", {}, { azione: "cancella" }, "{" + " ".repeat(5000) + "}"]) {
    const f = finto(), r = await gestisciLink(chiedi(q), f.deps);
    assertEquals([r.status, (await r.json()).errore], [400, "richiesta_non_valida"]);
    assertEquals(f.chiamate, []);
  }
  const r = await gestisciLink(chiedi(CREA), finto({ dati: { cnd_link_crea: CREATO } }).deps);
  assertEquals([r.headers.get("cache-control"), r.headers.get("access-control-allow-origin"), r.headers.get("x-content-type-options")], ["private, no-store, max-age=0", "https://stageplot.it", "nosniff"]);
  await r.body?.cancel();
});

Deno.test("il messaggio: il testo approvato, il link, le parti scelte, mai il titolo; italiano e inglese", () => {
  const L = "https://stageplot.it/invito/#abc", m = messaggiInvito(["palco", "nomi", "orari", "scaletta", "note"], L);
  const LEN = "https://stageplot.it/invito/?lang=en#abc";   // chi riceve il messaggio inglese apre la pagina in inglese
  assertEquals(m.it, "Ciao, ti ho dato accesso a un mio concerto su stageplot.it: vedi stage plot, orari e scaletta, sempre aggiornati.\n\nApri questo link ed entra con il tuo account Google:\n" + L + "\n\nÈ gratuito. Il link è personale e vale 7 giorni.");
  assertEquals(m.en, "Hi, I've given you access to one of my concerts on stageplot.it: you can see the stage plot, schedule and set list, always up to date.\n\nOpen this link and sign in with your Google account:\n" + LEN + "\n\nIt's free. The link is personal and valid for 7 days.");
  const parte = (p: string[]) => [messaggiInvito(p, L).it.split("vedi ")[1].split(".\n")[0], messaggiInvito(p, L).en.split("you can see ")[1].split(", always")[0]];
  assertEquals(parte(["orari", "logistica"]), ["orari e logistica, sempre aggiornati", "the schedule and logistics"]);
  assertEquals(parte(["scaletta"]), ["scaletta, sempre aggiornata", "the set list"]);
  assertEquals(parte(["palco"]), ["stage plot, sempre aggiornato", "the stage plot"]);
  assertEquals(parte(["scaletta", "logistica"]), ["scaletta e logistica, sempre aggiornate", "the set list and logistics"]);
  assertEquals(parte(["pasti", "orari"]), ["orari e pasti, sempre aggiornati", "the schedule and meals"]);
});

Deno.test("crea con un livello (0172): «guarda» è la chiamata di prima; gli altri vanno alla funzione col livello; un livello inventato non tocca il database", async () => {
  for (const livello of [undefined, "guarda", "propone", "modifica"]) {
    const f = finto({ dati: { cnd_link_crea: CREATO } }), [, j] = await vai(f, { ...CREA, livello });
    assertEquals(j.ok, true, String(livello));
    assertEquals(rpc(f)[0].args.p_livello, livello === "propone" || livello === "modifica" ? livello : undefined, String(livello));
    assertEquals("p_livello" in rpc(f)[0].args, livello === "propone" || livello === "modifica", String(livello));
  }
  for (const livello of ["padrone", "", 7, {}]) {
    const f = finto({ dati: { cnd_link_crea: CREATO } }), [, j] = await vai(f, { ...CREA, livello });
    assertEquals(j, { ok: false, errore: "dati_non_validi" }, JSON.stringify(livello));
    assertEquals(rpc(f), []);
  }
});

Deno.test("guarda (0172): «propone» si dice a chi apre il link; qualunque altro valore no", async () => {
  for (const [dato, atteso] of [["propone", "propone"], ["modifica", undefined], [undefined, undefined]] as const) {
    const f = finto({ dati: { cnd_link_guarda: { ok: true, stato: "aperto", parti: ["orari"], ...(dato ? { livello: dato } : {}) } } });
    const [, j] = await vai(f, { azione: "guarda", codice: await codiceInvito(CHIAVE, INV) }, null);
    assertEquals(j.livello, atteso, String(dato));
  }
});
