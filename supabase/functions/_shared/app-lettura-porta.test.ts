// deno test --allow-read=supabase supabase/functions/_shared/app-lettura-porta.test.ts
// Il giro di una richiesta ad `app-leggi`: chi entra, che cosa si chiede al database, che cosa esce quando qualcosa non va. Database e accesso finti.
import { assert, assertEquals } from "jsr:@std/assert@1";
import { APP_CONDIVISI, APP_LETTURE_ORA, type AppDeps, gestisciAppLeggi } from "./app-lettura-porta.ts";
import { COLLABORATORE, CONCERTO, CONDIVISO, PROIBITE, PROPRI, sbagli, SENZA_DATA, TITOLARE } from "./app-esempi.ts";

type Rec = Record<string, unknown>;
const b64 = (x: unknown) => btoa(JSON.stringify(x)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const jwt = (x: Rec) => `${b64({ alg: "HS256" })}.${b64(x)}.firma`, SESSIONE = jwt({ sub: TITOLARE, role: "authenticated" });
const VUOTO = { ok: true, titolare: { nome: "Tommaso Riva" }, in_piu: false, concerti: [], senza_giorno: [] };
const invito = (id: string, x: Rec = {}) => ({ id, titolo: "Note d’inverno", parti: ["orari"], livello: "guarda", data: "2027-01-16", ora: "21:00", data_da_chiarire: false, ...x });
const ELENCO = (...concerti: Rec[]) => ({ ok: true, concerti });
type O = { utente?: AppDeps["utente"]; colpi?: unknown; propri?: unknown; elenco?: unknown; dati?: (id: string) => unknown; rotto?: string; adesso?: string };
function finto(o: O = {}) {
  const f = { chiamate: [] as { fn: string; args: Rec }[], log: [] as string[], deps: null as unknown as AppDeps };
  f.deps = {
    utente: o.utente ?? (() => Promise.resolve(TITOLARE)), adesso: () => new Date(o.adesso ?? "2027-01-14T09:18:00Z"), log: (m) => f.log.push(m),
    rpc: (fn, args) => {
      f.chiamate.push({ fn, args });
      if (o.rotto === fn) return Promise.resolve({ data: null, error: { code: "XX000" } });
      const d: Record<string, () => unknown> = { landing_throttle_hit: () => "colpi" in o ? o.colpi : 1, app_leggi_per: () => "propri" in o ? o.propri : PROPRI, cnd_miei_per: () => o.elenco ?? ELENCO(), cnd_dati: () => o.dati ? o.dati(String(args.p_progetto)) : { ok: false, errore: "non_trovato" } };
      return Promise.resolve({ data: d[fn](), error: null });
    },
  };
  return f;
}
const chiedi = (corpo: unknown = {}, token: string | null = SESSIONE, method = "POST") => new Request("https://x.test/app-leggi", { method, headers: token === null ? {} : { Authorization: "Bearer " + token }, body: method === "GET" ? undefined : typeof corpo === "string" ? corpo : JSON.stringify(corpo) });
const va = async (f: ReturnType<typeof finto>, r: Request) => { const x = await gestisciAppLeggi(r, f.deps); return { stato: x.status, testa: x.headers, corpo: await x.json() }; };
const db = (f: ReturnType<typeof finto>) => f.chiamate.map((c) => c.fn).filter((x) => x !== "landing_throttle_hit");

Deno.test("la risposta intera rispetta lo schema, per il titolare e per il collaboratore", async () => {
  const t = await va(finto(), chiedi()); assertEquals([t.stato, sbagli(t.corpo)], [200, []]);
  assertEquals([t.corpo.concerti.length, t.corpo.senzaGiorno, t.corpo.finestra, t.corpo.aggiornato], [1, [{ id: SENZA_DATA, titolo: "Serata al Circolo", mio: true, motivo: "manca" }], { dal: "2027-01-13", al: "2027-03-15" }, "2027-01-14T09:18:00Z"]);
  const c = await va(finto({ propri: VUOTO, elenco: ELENCO(invito(CONCERTO)), dati: () => CONDIVISO(["palco", "orari", "scaletta"]) }), chiedi()); assertEquals([c.stato, sbagli(c.corpo)], [200, []]);
  assertEquals([c.corpo.concerti[0].mio, c.corpo.concerti[0].scade], [false, "2027-01-14T21:18:00Z"]);
  const testo = JSON.stringify(c.corpo); for (const p of [...PROIBITE, "Cena", '"19:00"', "T18:00", "19:30"]) assert(!testo.includes(p), p);
});

Deno.test("condivisione spenta per l'account: niente indirizzo dei collaboratori, gli altri sì", async () => {
  const apri = async (condivisi: unknown) => Object.keys((await va(finto({ propri: { ...PROPRI, condivisi } }), chiedi())).corpo.concerti[0].apri);
  assertEquals(await apri(true), ["palco", "orari", "scaletta", "produzione", "collaboratori", "esporta"]);
  for (const x of [false, undefined, "si"]) assertEquals(await apri(x), ["palco", "orari", "scaletta", "produzione", "esporta"]);
});

Deno.test("accesso: senza token, scaduto o di un'app esterna → 401, e il database non viene toccato", async () => {
  for (const [token, utente] of [[null], [""], [jwt({ sub: TITOLARE, client_id: "app-esterna" })], [SESSIONE, () => Promise.resolve(null)], [SESSIONE, () => Promise.resolve("non-un-uuid")]] as [string | null, AppDeps["utente"]?][]) {
    const f = finto({ utente }), r = await va(f, chiedi({}, token)); assertEquals([r.stato, f.chiamate.length], [401, 0]);
  }
});

Deno.test("chi è l'utente lo dice il token, mai la richiesta", async () => {
  const f = finto({ utente: () => Promise.resolve(COLLABORATORE), propri: VUOTO });
  await va(f, chiedi({ p_uid: TITOLARE, uid: TITOLARE, utente: TITOLARE }));
  for (const c of f.chiamate.filter((x) => "p_uid" in x.args)) assertEquals(c.args.p_uid, COLLABORATORE);
});

Deno.test("si chiamano solo funzioni che leggono (più il contatore)", async () => {
  const f = finto({ elenco: ELENCO(invito(SENZA_DATA)), dati: () => CONDIVISO(["orari"]) }); await va(f, chiedi()); await va(f, chiedi({ concerto: CONCERTO }));
  assertEquals([...new Set(f.chiamate.map((c) => c.fn))].sort(), ["app_leggi_per", "cnd_dati", "cnd_miei_per", "landing_throttle_hit"]);
});

Deno.test("un concerto che non si può vedere, che non esiste o scritto male → lo stesso 404", async () => {
  const altrui = await va(finto({ propri: VUOTO }), chiedi({ concerto: CONCERTO })); assertEquals([altrui.stato, altrui.corpo], [404, { error: "non_trovato" }]);
  for (const c of [{ concerto: "x" }, { concerto: 5 }, { concerto: { id: CONCERTO } }, "[1]", "{rotto", "x".repeat(3000)]) { const f = finto(), r = await va(f, chiedi(c)); assertEquals([r.stato, r.corpo, db(f)], [404, { error: "non_trovato" }, []]); }
});

Deno.test("un concerto solo: prima i propri, poi la condivisione", async () => {
  const a = finto(), x = await va(a, chiedi({ concerto: CONCERTO.toUpperCase() })); assertEquals([x.stato, db(a), a.chiamate.at(-1)!.args.p_solo], [200, ["app_leggi_per"], CONCERTO]);
  const b = finto({ propri: VUOTO, dati: () => CONDIVISO(["orari"]) }), y = await va(b, chiedi({ concerto: CONCERTO }));
  assertEquals([y.stato, db(b), y.corpo.concerti[0].mio, b.chiamate.at(-1)!.args.p_come], [200, ["app_leggi_per", "cnd_dati"], false, null]);
});

Deno.test("segno uguale → risposta corta, con la scadenza rinnovata", async () => {
  const o: O = { propri: VUOTO, elenco: ELENCO(invito(CONCERTO)), dati: () => CONDIVISO(["orari"]) }, a = await va(finto(o), chiedi());
  const b = await va(finto({ ...o, adesso: "2027-01-14T10:18:00Z" }), chiedi({ segno: a.corpo.segno }));
  assertEquals(b.corpo, { contratto: 1, appMinima: { ios: "0", android: "0" }, aggiornato: "2027-01-14T10:18:00Z", segno: a.corpo.segno, scade: "2027-01-14T22:18:00Z", uguale: true });
  /* tolta la condivisione, il segno vecchio non vale più e il concerto sparisce */
  const c = await va(finto({ ...o, elenco: ELENCO() }), chiedi({ segno: a.corpo.segno })); assertEquals([c.corpo.uguale, c.corpo.concerti], [undefined, []]);
});

Deno.test("tolto fra l'elenco e la lettura: il concerto non c'è, gli altri sì", async () => {
  const r = await va(finto({ elenco: ELENCO(invito(SENZA_DATA)) }), chiedi()); assertEquals([r.stato, r.corpo.concerti.length, r.corpo.incompleto], [200, 1, false]);
});

Deno.test("guasti: 503 e mai 404 o un elenco vuoto, che svuoterebbero la copia sul telefono", async () => {
  for (const rotto of ["landing_throttle_hit", "app_leggi_per", "cnd_miei_per"]) assertEquals((await va(finto({ rotto }), chiedi())).stato, 503, rotto);
  for (const o of [{ propri: null }, { propri: { ok: false } }, { elenco: { ok: false } }, { colpi: null }, { utente: () => Promise.reject(new Error("auth")) }] as O[]) assertEquals((await va(finto(o), chiedi())).stato, 503);
  assertEquals((await va(finto({ propri: VUOTO, rotto: "cnd_dati" }), chiedi({ concerto: CONCERTO }))).stato, 503);
  const uno = await va(finto({ elenco: ELENCO(invito(SENZA_DATA)), rotto: "cnd_dati" }), chiedi()); assertEquals([uno.stato, uno.corpo.incompleto, uno.corpo.concerti.length], [200, true, 1]);
});

Deno.test("limite: oltre il tetto 429, col contatore a parte per le app e senza l'utente in chiaro", async () => {
  const f = finto({ colpi: APP_LETTURE_ORA + 1 }); assertEquals([(await va(f, chiedi())).stato, db(f)], [429, []]);
  assert(/^[0-9a-f]{64}$/.test(String(f.chiamate[0].args.p_ip_hash)));
});

Deno.test("condivisi: solo quelli nella finestra, al massimo quanti ne regge una lettura; gli altri si dicono", async () => {
  const id = (i: number) => `10000000-0000-4000-8000-${String(i).padStart(12, "0")}`, tanti = Array.from({ length: APP_CONDIVISI + 3 }, (_, i) => invito(id(i)));
  const f = finto({ propri: VUOTO, elenco: ELENCO(...tanti, invito(id(90), { data: "2026-12-01" }), invito(id(91), { data: "2027-06-01" }), invito(id(92), { data: null }), invito(id(93), { data_da_chiarire: true })), dati: () => CONDIVISO(["orari"]) }), r = await va(f, chiedi());
  assertEquals([db(f).filter((x) => x === "cnd_dati").length, r.corpo.incompleto, sbagli(r.corpo)], [APP_CONDIVISI, true, []]);
  assertEquals(r.corpo.senzaGiorno.map((x: Rec) => [x.id, x.motivo]), [[id(92), "manca"], [id(93), "dueDate"]]);
});

Deno.test("niente copie per strada, niente siti altrui, metodo giusto; nei registri mai un pezzo del concerto", async () => {
  const r = await va(finto(), chiedi()); assertEquals([r.testa.get("Cache-Control"), r.testa.get("Access-Control-Allow-Origin")], ["private, no-store, max-age=0", null]);
  for (const m of ["GET", "OPTIONS"]) assertEquals((await va(finto(), chiedi("", SESSIONE, m))).stato, 405);
  const f = finto({ propri: { ...PROPRI, concerti: [new Proxy({}, { get: () => { throw new Error("333 0000001"); } })] } }); assertEquals((await va(f, chiedi())).stato, 503); assert(!f.log.join().includes("0000001"));
});

Deno.test("una richiesta interrotta a metà non è una richiesta vuota: 503 e il database non si legge", async () => {
  const body = new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('{"concerto":')); }, pull(c) { c.error(new Error("giù")); } });
  const f = finto(), r = await va(f, new Request("https://x.test/app-leggi", { method: "POST", headers: { Authorization: "Bearer " + SESSIONE }, body }));
  assertEquals([r.stato, db(f)], [503, []]);
});

Deno.test("condiviso con due date diverse: non si legge e non è un concerto con un giorno certo", async () => {
  const f = finto({ propri: VUOTO, elenco: ELENCO(invito(CONCERTO, { data_da_chiarire: true })), dati: () => CONDIVISO(["orari"]) }), r = await va(f, chiedi());
  assertEquals([db(f).includes("cnd_dati"), r.corpo.concerti, r.corpo.senzaGiorno.map((x: Rec) => [x.id, x.motivo])], [false, [], [[CONCERTO, "dueDate"]]]);
});

Deno.test("errore del database: nei registri solo il codice, mai il messaggio, che può citare un pezzo del concerto", async () => {
  const sporco = { code: "22P02", message: 'invalid input syntax for type numeric: "333 0000001"' };
  for (const [fn, o] of [["landing_throttle_hit", {}], ["app_leggi_per", {}], ["cnd_miei_per", {}], ["cnd_dati", { elenco: ELENCO(invito(SENZA_DATA)) }]] as [string, O][]) {
    const f = finto(o), rpc = f.deps.rpc;
    f.deps.rpc = (nome, args) => nome === fn ? Promise.resolve({ data: null, error: sporco }) : rpc(nome, args);
    await va(f, chiedi());
    assertEquals(f.log.length, 1, fn); assert(f.log[0].endsWith(": 22P02"), fn + " → " + f.log[0]);
  }
});

Deno.test("errore senza codice (rete): nei registri niente messaggio nemmeno lì", async () => {
  const f = finto(), rpc = f.deps.rpc;
  f.deps.rpc = (nome, args) => nome === "app_leggi_per" ? Promise.resolve({ data: null, error: { code: "", message: "TypeError: 333 0000001" } }) : rpc(nome, args);
  await va(f, chiedi()); assertEquals(f.log, ["app-leggi, propri: senza codice"]);
});

Deno.test("«scrivi»: solo sui concerti propri e solo se la scrittura è accesa; spenta, la risposta è identica a prima", async () => {
  const con = (scrive?: AppDeps["scrive"]) => { const f = finto({ elenco: ELENCO(invito(SENZA_DATA)), dati: () => CONDIVISO(["orari"]) }); f.deps.scrive = scrive; return va(f, chiedi()); };
  const prima = await con(), spenta = await con(() => Promise.resolve(false)), rotta = await con(() => Promise.reject(new Error("x")));
  assertEquals([spenta.corpo, rotta.corpo], [prima.corpo, prima.corpo]);
  assert(!JSON.stringify(prima.corpo).includes('"scrivi"'));
  let visto = ""; const si = await con((jwt) => { visto = jwt; return Promise.resolve(true); });
  assertEquals([visto, sbagli(si.corpo)], [SESSIONE, []]);
  assertEquals((si.corpo.concerti as Rec[]).map((c) => [c.mio, c.scrivi]).sort(), [[false, undefined], [true, true]]);
  assert(si.corpo.segno !== prima.corpo.segno, "accendere cambia il segno: l'app riscarica");
});
