// deno test --allow-read=supabase supabase/functions/_shared/app-scrittura-porta.test.ts
// Cambiare un orario o un pasto dall'app (`app-scrivi`): chi può, che cosa si rifiuta, che cosa parte verso il database. Database e accesso finti,
// persone e luoghi inventati. Che la SQL vera faccia il resto lo prova `supabase/tests/app-scrittura/`.
import { assert, assertEquals } from "jsr:@std/assert@1";
import { APP_SCRITTURE_ORA, gestisciAppScrivi, type ScriviDeps } from "./app-scrittura-porta.ts";
import { concertoMio } from "./app-lettura.ts";
import { CONCERTO, PROPRI, PROPRIO, TAB, TITOLARE } from "./app-esempi.ts";
import { sch_celle_finto, vociFinte } from "./app-scrittura-finti.ts";

type Rec = Record<string, unknown>;
const b64 = (x: unknown) => btoa(JSON.stringify(x)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const jwt = (x: Rec) => `${b64({ alg: "HS256" })}.${b64(x)}.firma`, SESSIONE = jwt({ sub: TITOLARE, role: "authenticated" });
const riga = (...c: string[]) => `| ${c.join(" | ")} |`;
const CONV = TAB + [riga("11:00", "Scarico", "", "Retro", ""), riga("17:00", "Prova generale", "", "", ""), riga("19:00", "Cena", "", "", ""), riga("21:00", "Concerto", "", "", ""), riga("23:00", "Smontaggio", "", "", ""), riga("da chiarire", "Brindisi", "", "", "")].join("\n");
const PASTI = "Cena: 19:00, 8 persone, se ne occupa il teatro\nPranzo: 13:00 al bar di fronte";

type O = {
  conv?: string; pasti?: string; acceso?: boolean; utente?: ScriviDeps["utente"]; colpi?: unknown; concerti?: unknown[]; senzaGiorno?: unknown[];
  leggi?: unknown; modifica?: (args: Rec, n: number) => unknown; errore?: Record<string, string>; versioneSpazio?: number; voci?: Rec[];
};
function finto(o: O = {}) {
  const sezioni = [{ sezione: "info", testo: "Data: 16/01/2027\nOra: 21:00", versione: 2 }, { sezione: "convocazioni", testo: o.conv ?? CONV, versione: 4 }, { sezione: "pasti", testo: o.pasti ?? PASTI, versione: 3 }];
  const voci = o.voci ?? vociFinte(o.conv ?? CONV, o.pasti ?? PASTI);
  const concerto = { ...PROPRIO, sezioni: Object.fromEntries(sezioni.map((z) => [z.sezione, z.testo])) };
  const f = { chiamate: [] as { chi: "servizio" | "utente"; fn: string; args: Rec; token?: string }[], log: [] as string[], scritture: [] as Rec[], deps: null as unknown as ScriviDeps, voci, concerto };
  const rispondi = (fn: string, args: Rec): unknown => {
    if (fn === "landing_throttle_hit") return "colpi" in o ? o.colpi : 1;
    if (fn === "app_leggi_per") return { ...PROPRI, concerti: o.concerti ?? [concerto], senza_giorno: o.senzaGiorno ?? [] };
    if (fn === "scheda_leggi") return { ok: true, sezioni };
    if (fn === "spazio_leggi") return o.leggi ?? { ok: true, versione: o.versioneSpazio ?? 7, voci };
    if (fn === "spazio_modifica") { f.scritture.push(args); return o.modifica ? o.modifica(args, f.scritture.length) : { ok: true, versione: 8, revisione: 12, revisione_prima: 11 }; }
    throw new Error("funzione inattesa " + fn);
  };
  const chiama = (chi: "servizio" | "utente", token?: string) => (fn: string, args: Rec) => {
    f.chiamate.push({ chi, fn, args, token });
    if (o.errore && fn in o.errore) return Promise.resolve({ data: null, error: { code: o.errore[fn] } });
    return Promise.resolve({ data: rispondi(fn, args), error: null });
  };
  f.deps = {
    utente: o.utente ?? (() => Promise.resolve(TITOLARE)), acceso: () => Promise.resolve(o.acceso ?? true), adesso: () => new Date("2027-01-14T09:18:00Z"), log: (m) => f.log.push(m),
    servizio: chiama("servizio"), come: (t) => chiama("utente", t),
  };
  return f;
}
const chiedi = (corpo: unknown, token: string | null = SESSIONE, method = "POST") => new Request("https://x.test/app-scrivi", { method, headers: token === null ? {} : { Authorization: "Bearer " + token }, body: method === "GET" ? undefined : typeof corpo === "string" ? corpo : JSON.stringify(corpo) });
const va = async (f: ReturnType<typeof finto>, corpo: unknown, token?: string | null, method?: string) => { const x = await gestisciAppScrivi(chiedi(corpo, token === undefined ? SESSIONE : token, method), f.deps); return { stato: x.status, testa: x.headers, corpo: await x.json() as Rec }; };

/* ciò che l'app ha davanti: la STESSA composizione di `app-leggi` */
const visto = (f: ReturnType<typeof finto>) => concertoMio(f.concerto, "Marta Conti", "2027-01-14") as { orari: Rec[]; pasti: Rec[] };
const orario = (f: ReturnType<typeof finto>, titolo: string) => visto(f).orari.find((x) => x.titolo === titolo)!;
const pasto = (f: ReturnType<typeof finto>, nome: string) => visto(f).pasti.find((x) => x.nome === nome)!;
const primaOra = (r: Rec) => Object.fromEntries(["titolo", "ora", "quando", "dettaglio", "nota"].flatMap((k) => r[k] === undefined ? [] : [[k, r[k]]]));
const primaPasto = (r: Rec, k = ["nome", "ora", "persone", "fornitore", "testo"]) => Object.fromEntries(k.flatMap((x) => r[x] === undefined ? [] : [[x, r[x]]]));
const cambiaOra = (f: ReturnType<typeof finto>, titolo: string, ora: string, x: Rec = {}) => { const r = orario(f, titolo); return { concerto: CONCERTO, gesto: "ora", orario: r.id, ora, prima: primaOra(r), ...x }; };
const ops = (f: ReturnType<typeof finto>, n = 0) => f.scritture[n].p_operazioni as Rec[];
const idVoce = (f: ReturnType<typeof finto>, parola: string, tipo = "orario") => f.voci.find((v) => v.tipo === tipo && String(v.testo).includes(parola))!.id;

Deno.test("interruttore spento: 403 «spento» e il database del concerto non si tocca", async () => {
  const f = finto({ acceso: false }), r = await va(f, cambiaOra(finto(), "Scarico", "11:15"));
  assertEquals([r.stato, r.corpo], [403, { error: "spento" }]);
  assertEquals(f.chiamate.map((c) => c.fn), ["landing_throttle_hit"]);
});

Deno.test("accesso: senza token, di un'app esterna o scaduto → 401, senza toccare niente", async () => {
  const corpo = cambiaOra(finto(), "Scarico", "11:15");
  for (const [token, utente] of [[null], [""], [jwt({ sub: TITOLARE, client_id: "app-esterna" })], [SESSIONE, () => Promise.resolve(null)], [SESSIONE, () => Promise.resolve("non-un-uuid")]] as [string | null, ScriviDeps["utente"]?][]) {
    const f = finto({ utente }), r = await va(f, corpo, token); assertEquals([r.stato, f.chiamate.length], [401, 0]);
  }
});

Deno.test("sessione scaduta fra il controllo e la scrittura: il database la rifiuta → 401, non «riprova»", async () => {
  for (const codice of ["PGRST301", "PGRST303", "PT403"]) for (const fn of ["scheda_leggi", "spazio_leggi", "spazio_modifica"]) {
    const f = finto({ errore: { [fn]: codice } }); assertEquals((await va(f, cambiaOra(finto(), "Scarico", "11:15"))).stato, 401, codice + " " + fn);
  }
});

Deno.test("la scrittura parte col token di chi chiede, mai con la chiave di servizio", async () => {
  const f = finto(); assertEquals((await va(f, cambiaOra(f, "Scarico", "11:15"))).stato, 200);
  for (const c of f.chiamate) assertEquals(c.chi, ["scheda_leggi", "spazio_leggi", "spazio_modifica"].includes(c.fn) ? "utente" : "servizio", c.fn);
  assert(f.chiamate.filter((c) => c.chi === "utente").every((c) => c.token === SESSIONE));
  assertEquals(f.chiamate.find((c) => c.fn === "app_leggi_per")!.args.p_uid, TITOLARE);
});

Deno.test("solo il titolare: concerto di un altro, invitato o cestinato → 403 «solo_titolare», sempre uguale, e niente scritture", async () => {
  const f = finto({ concerti: [] }), r = await va(f, cambiaOra(finto(), "Scarico", "11:15", { p_uid: TITOLARE }));
  assertEquals([r.stato, r.corpo], [403, { error: "solo_titolare" }]);
  assertEquals(f.chiamate.map((c) => c.fn), ["landing_throttle_hit", "app_leggi_per"]);
});

Deno.test("concerto senza giorno o con due date: si cambia sul sito", async () => {
  const f = finto({ concerti: [], senzaGiorno: [{ id: CONCERTO, titolo: "x" }] }), r = await va(f, cambiaOra(finto(), "Scarico", "11:15"));
  assertEquals([r.stato, r.corpo.error, f.scritture.length], [422, "sul_sito", 0]);
});

Deno.test("un'ora nuova: una sola riga, con la versione letta", async () => {
  const f = finto(), r = await va(f, cambiaOra(f, "Scarico", "11:15"));
  assertEquals([r.stato, r.corpo.esito], [200, "salvato"]);
  assertEquals(f.scritture.length, 1);
  assertEquals([f.scritture[0].p_id, f.scritture[0].p_spazio, f.scritture[0].p_versione], [CONCERTO, "orari", 7]);
  assertEquals(ops(f), [{ op: "cambia", id: idVoce(f, "Scarico"), campi: { ora: "11:15" } }]);
});

Deno.test("la cena sta in due posti: si scrivono insieme le due righe", async () => {
  const f = finto(), r = await va(f, cambiaOra(f, "Cena", "19:30"));
  assertEquals(r.stato, 200);
  assertEquals(ops(f).map((x) => [x.id, (x.campi as Rec).ora]), [[idVoce(f, "Cena"), "19:30"], [idVoce(f, "Cena", "pasto"), "19:30"]]);
});

Deno.test("ora non valida o richiesta fatta male → 400 senza leggere il concerto", async () => {
  const base = cambiaOra(finto(), "Scarico", "11:15");
  const male: unknown[] = [{ ...base, ora: "24:00" }, { ...base, ora: "9:00" }, { ...base, ora: "11.15" }, { ...base, ora: 1115 }, { ...base, ora: "" }, { ...base, ora: undefined },
    { ...base, prima: undefined }, { ...base, prima: "11:00" }, { ...base, orario: undefined }, { ...base, orario: 5 }, { ...base, concerto: "x" }, { ...base, gesto: "avvisa" }, { ...base, gesto: undefined },
    "[1]", "{rotto", "", "x".repeat(9000)];
  for (const c of male) { const f = finto(), r = await va(f, c); assertEquals([r.stato, r.corpo.error], [400, "richiesta"], JSON.stringify(c)?.slice(0, 80)); assertEquals(f.scritture.length, 0); assert(!f.chiamate.some((x) => x.fn === "app_leggi_per")); }
});

Deno.test("cambiato nel frattempo: l'app vedeva 10:00, adesso è 11:00 → 409 col valore di adesso, niente scritture", async () => {
  const f = finto(), c = cambiaOra(f, "Scarico", "11:15", { prima: { titolo: "Scarico", ora: "10:00", dettaglio: "Retro" } }), r = await va(f, c);
  assertEquals([r.stato, r.corpo.error, r.corpo.adesso, f.scritture.length], [409, "cambiato", { titolo: "Scarico", ora: "11:00", dettaglio: "Retro" }, 0]);
});

Deno.test("cambiati il luogo o chi: è un'altra riga da quella vista → 409", async () => {
  const f = finto(), r = await va(f, cambiaOra(f, "Scarico", "11:15", { prima: { titolo: "Scarico", ora: "11:00", dettaglio: "Ingresso principale" } }));
  assertEquals([r.stato, f.scritture.length], [409, 0]);
});

Deno.test("la riga non c'è più (titolo cambiato) → 409 «riga_sparita», mai 404", async () => {
  const f = finto(), c = cambiaOra(f, "Scarico", "11:15", { orario: "ozzzzzzz" }), r = await va(f, c);
  assertEquals([r.stato, r.corpo.error, f.scritture.length], [409, "riga_sparita", 0]);
});

Deno.test("doppio tocco: l'ora è già quella chiesta → «gia_cosi», senza scrivere", async () => {
  const f = finto(), r = await va(f, cambiaOra(f, "Scarico", "11:00", { prima: { titolo: "Scarico", ora: "10:00", dettaglio: "Retro" } }));
  assertEquals([r.stato, r.corpo.esito, f.scritture.length], [200, "gia_cosi", 0]);
});

Deno.test("qualcuno scrive fra la lettura e la scrittura: la SQL rifiuta la versione → 409, una sola prova", async () => {
  const f = finto({ modifica: () => ({ ok: false, errore: "versione_cambiata", versione_attuale: 9, dati_attuali: { voci: [] } }) }), r = await va(f, cambiaOra(f, "Scarico", "11:15"));
  assertEquals([r.stato, r.corpo.error, f.scritture.length], [409, "cambiato", 1]);
});

Deno.test("lettura a cavallo di una scrittura (versioni che non tornano): si rilegge una volta, poi 409", async () => {
  const f = finto({ versioneSpazio: 9 }), r = await va(f, cambiaOra(f, "Scarico", "11:15"));
  assertEquals([r.stato, r.corpo.error, f.scritture.length, f.chiamate.filter((c) => c.fn === "spazio_leggi").length], [409, "cambiato", 0, 2]);
});

Deno.test("orari a righe spenti per l'account → «spento»; testo non convertibile o riga rifiutata → «sul_sito»", async () => {
  const c = cambiaOra(finto(), "Scarico", "11:15");
  const casi: [O, number, string][] = [
    [{ leggi: { ok: false, errore: "forma_non_valida" } }, 403, "spento"], [{ leggi: { ok: false, errore: "spazi_spenti" } }, 403, "spento"],
    [{ leggi: { ok: false, errore: "testo_non_convertibile" } }, 422, "sul_sito"], [{ leggi: { ok: false, errore: "non_trovato" } }, 403, "solo_titolare"], [{ leggi: { ok: false, errore: "non_autenticato" } }, 401, "non_autenticato"],
    [{ modifica: () => ({ ok: false, errore: "forma_non_valida", elenco: ["ora: la cella dice anche altro"] }) }, 422, "sul_sito"], [{ modifica: () => ({ ok: false, errore: "spazi_spenti" }) }, 403, "spento"],
  ];
  for (const [o, stato, errore] of casi) { const r = await va(finto(o), c); assertEquals([r.stato, r.corpo.error], [stato, errore], JSON.stringify(o)); assert(!JSON.stringify(r.corpo).includes("cella"), "il messaggio del database non esce"); }
});

Deno.test("l'altra riga del pasto non si può cambiare: si salva la propria e si dice", async () => {
  const f = finto({ modifica: (_a, n) => n === 1 ? { ok: false, errore: "forma_non_valida" } : { ok: true, versione: 8, revisione: 12 } }), r = await va(f, cambiaOra(f, "Cena", "19:30"));
  assertEquals([r.stato, r.corpo.esito, r.corpo.rimasta], [200, "salvato", "pasti"]);
  assertEquals(ops(f, 1).map((x) => x.id), [idVoce(f, "Cena")]);
});

Deno.test("scelta fra due ore: si scrive solo la riga che ne ha un'altra", async () => {
  const o = { pasti: "Cena: 19:30, 8 persone" }, f = finto(o), p = pasto(f, "Cena");
  const r = await va(f, { concerto: CONCERTO, gesto: "scegli", pasto: p.id, ora: "19:00", prima: { nome: "Cena", oraOrari: "19:00", oraPasti: "19:30", testo: p.testo } });
  assertEquals([r.stato, r.corpo.esito], [200, "salvato"]);
  assertEquals(ops(f).map((x) => [x.id, (x.campi as Rec).ora]), [[idVoce(f, "Cena", "pasto"), "19:00"]]);
  const g = finto(o), r2 = await va(g, { concerto: CONCERTO, gesto: "scegli", pasto: p.id, ora: "19:00", prima: { nome: "Cena", oraOrari: "19:00", oraPasti: "20:00", testo: p.testo } });
  assertEquals([r2.stato, r2.corpo.error, g.scritture.length], [409, "cambiato", 0]);
});

Deno.test("correggi il pasto: persone e chi se ne occupa, con la riga gemella ferma se l'ora non cambia", async () => {
  const f = finto(), p = pasto(f, "Cena");
  const r = await va(f, { concerto: CONCERTO, gesto: "pasto", pasto: p.id, persone: 12, fornitore: "il ristorante", prima: primaPasto(p) });
  assertEquals([r.stato, r.corpo.esito, ops(f).length], [200, "salvato", 1]);
  const campi = ops(f)[0].campi as Rec; assertEquals([ops(f)[0].id, campi.quanti, campi.se_ne_occupa], [idVoce(f, "Cena", "pasto"), "12", "il ristorante"]);
});

Deno.test("correggi il pasto: valori non ammessi → 400", async () => {
  const f0 = finto(), p = pasto(f0, "Cena"), base = { concerto: CONCERTO, gesto: "pasto", pasto: p.id, prima: { nome: "Cena" } };
  for (const x of [{}, { persone: 0 }, { persone: 1000 }, { persone: 2.5 }, { persone: "12" }, { fornitore: "" }, { fornitore: "a, b" }, { fornitore: "a; b" }, { fornitore: "a|b" }, { fornitore: "x".repeat(101) }, { fornitore: "Ada\nPasti: 1" }, { ora: "25:00" }]) {
    const f = finto(), r = await va(f, { ...base, ...x }); assertEquals([r.stato, f.scritture.length], [400, 0], JSON.stringify(x));
  }
});

Deno.test("annulla: la scrittura contraria, con la versione di dopo", async () => {
  const f = finto(), r = await va(f, cambiaOra(f, "Cena", "19:30")), annulla = r.corpo.annulla as Rec;
  assertEquals(annulla.versione, 8);
  assertEquals(annulla.operazioni, [{ op: "com_era", id: idVoce(f, "Cena") }, { op: "com_era", id: idVoce(f, "Cena", "pasto") }]);
  const g = finto(), a = await va(g, { concerto: CONCERTO, gesto: "annulla", annulla });
  assertEquals([a.stato, a.corpo.esito, g.scritture[0].p_versione, ops(g)], [200, "salvato", 8, annulla.operazioni]);
});

Deno.test("annulla di una riga già cambiata prima: tornano l'ora e la conferma di allora", async () => {
  const voci = vociFinte(CONV, PASTI).map((v) => v.tipo === "orario" && String(v.testo).includes("Scarico") ? { ...v, toccata: true, stato: "confermato", detto_da: "Persona Uno", detto_il: "02/01" } : v);
  const f = finto({ voci }), r = await va(f, cambiaOra(f, "Scarico", "11:15"));
  assertEquals((r.corpo.annulla as Rec).operazioni, [{ op: "cambia", id: idVoce(f, "Scarico"), campi: { ora: "11:00", stato: "confermato", detto_da: "Persona Uno", detto_il: "02/01" } }]);
});

Deno.test("annulla: se intanto orari o pasti sono cambiati → 409; operazioni che l'app non genera → 400", async () => {
  const buono = { versione: 8, operazioni: [{ op: "com_era", id: "o3" }] };
  const f = finto({ modifica: () => ({ ok: false, errore: "versione_cambiata", versione_attuale: 10 }) }), r = await va(f, { concerto: CONCERTO, gesto: "annulla", annulla: buono });
  assertEquals([r.stato, r.corpo.error], [409, "cambiato"]);
  for (const annulla of [undefined, {}, { versione: 8 }, { versione: 0, operazioni: buono.operazioni }, { versione: 8, operazioni: [] }, { versione: 8, operazioni: [{ op: "togli", id: "o3" }] },
    { versione: 8, operazioni: [{ op: "aggiungi", voce: { tipo: "orario", cosa: "x" } }] }, { versione: 8, operazioni: [{ op: "cambia", id: "o3", campi: { cosa: "Altro" } }] }, { versione: 8, operazioni: [{ op: "cambia", id: "o3", campi: { ora: 5 } }] },
    { versione: 8, operazioni: [{ op: "com_era", id: "x3" }] }, { versione: 8, operazioni: Array(5).fill(buono.operazioni[0]) }]) {
    const g = finto(), x = await va(g, { concerto: CONCERTO, gesto: "annulla", annulla }); assertEquals([x.stato, g.scritture.length], [400, 0], JSON.stringify(annulla));
  }
});

Deno.test("annulla con l'interruttore spento o su un concerto non mio: non scrive", async () => {
  const c = { concerto: CONCERTO, gesto: "annulla", annulla: { versione: 8, operazioni: [{ op: "com_era", id: "o3" }] } };
  for (const o of [{ acceso: false }, { concerti: [] }] as O[]) { const f = finto(o); assertEquals([(await va(f, c)).stato, f.scritture.length], [403, 0]); }
});

Deno.test("niente da cambiare secondo il database → «gia_cosi», senza annulla", async () => {
  const f = finto({ modifica: () => ({ ok: true, nessun_cambiamento: true, versione: 7 }) }), r = await va(f, cambiaOra(f, "Scarico", "11:15"));
  assertEquals([r.stato, r.corpo], [200, { ok: true, esito: "gia_cosi" }]);
});

Deno.test("troppe richieste → 429; guasti → 503, mai un «salvato» finto; metodo sbagliato → 405; niente copie né CORS", async () => {
  const c = cambiaOra(finto(), "Scarico", "11:15");
  const troppo = await va(finto({ colpi: APP_SCRITTURE_ORA + 1 }), c); assertEquals(troppo.stato, 429);
  for (const o of [{ colpi: null }, { errore: { landing_throttle_hit: "XX000" } }, { errore: { app_leggi_per: "XX000" } }, { errore: { scheda_leggi: "XX000" } }, { errore: { spazio_leggi: "XX000" } }, { errore: { spazio_modifica: "XX000" } }, { utente: () => Promise.reject(new Error("auth")) }] as O[]) {
    const r = await va(finto(o), c); assertEquals([r.stato, r.corpo.error], [503, "riprova"], JSON.stringify(o));
  }
  assertEquals((await va(finto(), c, SESSIONE, "GET")).stato, 405);
  const r = await va(finto(), c); assertEquals([r.testa.get("Cache-Control"), r.testa.get("Access-Control-Allow-Origin")], ["private, no-store, max-age=0", null]);
});

Deno.test("nei registri solo codici: niente testo del concerto", async () => {
  const f = finto({ errore: { spazio_modifica: "22P02" } }); await va(f, cambiaOra(f, "Scarico", "11:15"));
  assert(f.log.length === 1 && !/Scarico|11:15|Retro/.test(f.log.join(" ")), f.log.join(" "));
});

Deno.test("il database finto delle prove spezza le celle come la SQL", () => assertEquals(sch_celle_finto("| 10:00 | a \\| b | | | |"), ["10:00", "a | b", "", "", ""]));

/* ── Rilettura del 31/12: righe omonime, «Annulla» che deve rimettere tutto, «salvato» e «già così» veri ── */

Deno.test("due righe con lo stesso titolo: tolta quella vista, la nota o il testo del pasto la riconoscono → 409, niente scritture", async () => {
  const due = (...note: string[]) => TAB + note.map((n) => riga("15:00", "Prova", "", "", n)).join("\n");
  const vista = finto({ conv: due("ottoni", "archi"), pasti: "" }), c = cambiaOra(vista, "Prova", "16:00");
  const f = finto({ conv: due("archi"), pasti: "" }), r = await va(f, c);
  assertEquals([r.stato, f.scritture.length], [409, 0]);
  const cene = "Cena: 20:00, orchestra, alla mensa\nCena: 20:00, tecnici, in pizzeria";
  const p = pasto(finto({ conv: TAB.trim(), pasti: cene }), "Cena");
  const g = finto({ conv: TAB.trim(), pasti: "Cena: 20:00, tecnici, in pizzeria" }), q = await va(g, { concerto: CONCERTO, gesto: "pasto", pasto: p.id, persone: 30, prima: primaPasto(p) });
  assertEquals([q.stato, g.scritture.length], [409, 0]);
});

const pastoToccato = (testo: string, campi: Rec) => ({ conv: TAB.trim(), pasti: testo, voci: [{ id: "o1", tipo: "pasto", testo, toccata: true, ...campi }] });
async function cambiaPasto(o: O, x: Rec) {
  const f = finto(o), p = pasto(f, "Cena"), r = await va(f, { concerto: CONCERTO, gesto: "pasto", pasto: p.id, ...x, prima: primaPasto(p) });
  return { f, r, contrarie: (r.corpo.annulla as Rec | undefined)?.operazioni as Rec[] | undefined };
}

Deno.test("annulla di un pasto che non aveva l'ora: l'ora messa si toglie, non resta", async () => {
  const o = pastoToccato("Cena: 40 persone", { quale: "Cena", quanti: "40" });
  assertEquals((await cambiaPasto(o, { ora: "20:00" })).contrarie, [{ op: "cambia", id: "o1", campi: { ora: null } }]);
  assertEquals((await cambiaPasto(o, { ora: "20:00", persone: 45 })).contrarie, [{ op: "cambia", id: "o1", campi: { ora: null, quanti: "40" } }]);
});

Deno.test("annulla non offerto quando non rimetterebbe tutto: «non serve», una domanda in attesa", async () => {
  for (const [testo, campi, x] of [
    ["Cena: 20:00, 40 persone; chiesto il 10/01 al teatro, da confermare", { quale: "Cena", ora: "20:00", quanti: "40", chiesto_a: "teatro", chiesto_il: "10/01" }, { fornitore: "Bar Prova" }],
    ["Cena: 20:00, 40 persone, da confermare", { quale: "Cena", ora: "20:00", quanti: "40" }, { persone: 41 }],
    ["Cena: non serve", { quale: "Cena", quanti: "40", stato: "non_serve" }, { ora: "20:00" }],
  ] as [string, Rec, Rec][]) {
    const { r } = await cambiaPasto(pastoToccato(testo, campi), x);
    assertEquals([r.stato, r.corpo.esito, "annulla" in r.corpo], [200, "salvato", false], testo);
  }
});

Deno.test("«già così» solo se è vero: l'ora nascosta di un pasto che «non serve» non conta → sul sito", async () => {
  const { f, r } = await cambiaPasto(pastoToccato("Cena: non serve", { quale: "Cena", ora: "20:00", stato: "non_serve" }), { ora: "20:00" });
  assertEquals([r.stato, r.corpo.error, f.scritture.length], [422, "sul_sito", 0]);
});

Deno.test("persone o nome letti dalle parole della riga, non da un campo: si cambiano sul sito, niente doppioni", async () => {
  for (const [testo, x] of [["Cena: 20:00, per 8 persone tra cast e tecnici", { persone: 12 }], ["Cena: 20:00, 8 persone, la porta il bar", { fornitore: "Teatro Prova" }]] as [string, Rec][]) {
    const { f, r } = await cambiaPasto({ conv: TAB.trim(), pasti: testo }, x);
    assertEquals([r.stato, r.corpo.error, f.scritture.length], [422, "sul_sito", 0], testo);
  }
});

Deno.test("la scrittura è partita e non si sa com'è finita → 503 «incerto», mai «riprova»", async () => {
  const c = cambiaOra(finto(), "Scarico", "11:15");
  const casi: O[] = [{ errore: { spazio_modifica: "" } }, { modifica: () => null }, { modifica: () => { throw new Error("rete"); } }];
  for (const o of casi) { const r = await va(finto(o), c); assertEquals([r.stato, r.corpo.error], [503, "incerto"], JSON.stringify(o)); }
});


Deno.test("annulla di una fascia «(TBC)» già toccata: torna a parole, senza un'ora o una fine accanto (la SQL le rifiuterebbe insieme)", async () => {
  const conv = TAB + riga("15:00-16:00 (TBC)", "Prova", "", "", "");
  const voci = vociFinte(conv, "").map(({ quando: _, ...v }) => ({ ...v, toccata: true, ora: "15:00", fine: "16:00" }));
  const f = finto({ conv, pasti: "", voci }), r = await va(f, cambiaOra(f, "Prova", "15:15"));
  const contrarie = (r.corpo.annulla as Rec).operazioni as { campi: Rec }[];
  assertEquals([r.stato, contrarie.length, contrarie[0].campi.quando, "ora" in contrarie[0].campi, "fine" in contrarie[0].campi], [200, 1, "15:00-16:00 (TBC)", false, false]);
});
