// deno test supabase/functions/_shared/cancella-account.test.ts   (senza rete: database, storage, account e mail sono finti)
// deno-lint-ignore-file require-await
import { type CancellaDeps, eseguiCancellazioni, mailFatta, mailNonEseguita, mailRichiesta } from "./cancella-account.ts";

function uguale(a: unknown, b: unknown, m = "") {
  const x = JSON.stringify(a), y = JSON.stringify(b);
  if (x !== y) throw new Error(`${m} ${x} ≠ ${y}`);
}
const U = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const ID = (n: number) => `10000000-0000-0000-0000-${String(n).padStart(12, "0")}`;

type Mondo = ReturnType<typeof mondo>;
/** Un piccolo database con le regole della 0165 ridotte all'osso: stato delle richieste, file, account. */
function mondo(quante = 1) {
  const richieste = new Map<string, { uid: string; email: string | null; stato: string; tentativi: number }>();
  const account = new Set<string>();
  const file = new Map<string, Set<string>>([["bgl-locandine", new Set()], ["prg-immagini", new Set()], ["orc-files", new Set()], ["consultation-uploads", new Set()], ["feedback-shots", new Set()]]);
  const posta: string[] = [];
  for (let n = 1; n <= quante; n++) {
    richieste.set(ID(n), { uid: U(n), email: `persona${n}@esempio.test`, stato: "attesa", tentativi: 0 });
    account.add(U(n));
    file.get("bgl-locandine")!.add(`${U(n)}/${"a".repeat(32)}.webp`);
    file.get("orc-files")!.add(`profiles/${U(n)}/cv.pdf`);
    file.get("feedback-shots")!.add(`2027-01-0${n}/scatto-${n}.jpg`);
  }
  const guasti: Record<string, number> = {};
  const rompi = (cosa: string) => { if (guasti[cosa] > 0) { guasti[cosa]--; return true; } return false; };
  const deps: CancellaDeps = {
    log: () => {},
    rpc: async (fn, args) => {
      if (rompi(fn)) return { data: null, error: { message: "guasto " + fn } };
      const r = richieste.get(String(args.p_id));
      if (fn === "account_cancella_avvisi") return { data: [], error: null };
      if (fn === "account_cancella_prendi") {
        return { data: [...richieste].filter(([, v]) => v.stato !== "fatta").map(([id, v]) => ({ id, uid: v.uid, email: v.email, stato: v.stato === "attesa" ? "in_corso" : v.stato })), error: null };
      }
      if (fn === "account_cancella_prepara") {
        r!.stato = "in_corso";
        const n = [...richieste.keys()].indexOf(String(args.p_id)) + 1;
        return { data: { ok: true, file: [{ bucket: "feedback-shots", path: `2027-01-0${n}/scatto-${n}.jpg` }] }, error: null };
      }
      if (fn === "account_cancella_cancellata") r!.stato = "cancellata";
      if (fn === "account_cancella_fatta") { r!.stato = "fatta"; r!.email = null; }
      if (fn === "account_cancella_fallita") r!.tentativi++;
      return { data: null, error: null };
    },
    file: {
      elenca: async (bucket, prefisso) => {
        if (rompi("elenca")) return { error: { message: "storage giù" }, voci: [] };
        const voci = [...(file.get(bucket) ?? [])].filter((p) => p.startsWith(prefisso + "/")).map((p) => ({ name: p.slice(prefisso.length + 1), isFolder: false }));
        return { error: null, voci };
      },
      rimuovi: async (bucket, nomi) => {
        if (rompi("rimuovi")) return { error: { message: "storage giù" } };
        for (const n of nomi) file.get(bucket)!.delete(n);
        return { error: null };
      },
    },
    elimina: async (uid) => {
      if (rompi("elimina")) return { error: { message: "admin api giù" } };
      account.delete(uid);
      return { error: null };
    },
    manda: async (m) => {
      if (rompi("manda")) return false;
      posta.push(m.to + " · " + m.subject);
      return true;
    },
  };
  const restano = () => [...file.values()].flatMap((s) => [...s]);
  return { deps, richieste, account, file, posta, guasti, restano };
}

const chiuso = (w: Mondo, n: number) => {
  uguale(w.account.has(U(n)), false, "account");
  uguale(w.restano().filter((p) => p.includes(U(n)) || p.includes(`scatto-${n}.`)), [], "file");
  uguale(w.richieste.get(ID(n))!.stato, "fatta", "stato");
  uguale(w.richieste.get(ID(n))!.email, null, "indirizzo tolto");
};

Deno.test("una richiesta scaduta: file, account e conferma; degli altri non si tocca niente", async () => {
  const w = mondo(1);
  w.account.add(U(2));
  w.file.get("bgl-locandine")!.add(`${U(2)}/${"b".repeat(32)}.webp`);
  w.file.get("orc-files")!.add(`profiles/${U(2)}/cv.pdf`);
  w.file.get("feedback-shots")!.add("2027-01-02/scatto-2.jpg");
  const e = await eseguiCancellazioni(w.deps);
  uguale([e.account_cancellati, e.cancellazioni_fallite], [1, 0]);
  chiuso(w, 1);
  uguale(w.account.has(U(2)), true, "l'altro resta");
  uguale(w.restano().length, 3, "i file dell'altro restano");
  uguale(w.posta, ["persona1@esempio.test · Il tuo account stageplot.it è stato cancellato"]);
});

for (const guasto of ["account_cancella_prepara", "rimuovi", "elenca", "elimina", "account_cancella_cancellata", "account_cancella_fatta", "manda"]) {
  Deno.test(`guasto a metà (${guasto}): resta aperta e il giro dopo finisce`, async () => {
    const w = mondo(1);
    w.guasti[guasto] = 1;
    await eseguiCancellazioni(w.deps);
    uguale(w.richieste.get(ID(1))!.stato === "fatta", false, "non è data per fatta");
    uguale(w.richieste.get(ID(1))!.email, "persona1@esempio.test", "l'indirizzo serve ancora");
    await eseguiCancellazioni(w.deps);
    chiuso(w, 1);
    uguale(w.posta.length >= 1, true, "la conferma è partita");
  });
}

Deno.test("il file storage rotto ferma l'account: non resta un account cancellato coi file", async () => {
  const w = mondo(1);
  w.guasti.rimuovi = 99;
  const e = await eseguiCancellazioni(w.deps);
  uguale([e.account_cancellati, e.cancellazioni_fallite], [0, 1]);
  uguale(w.account.has(U(1)), true);
});

Deno.test("un guasto su una non ferma le altre", async () => {
  const w = mondo(3);
  w.guasti.elimina = 1;
  const e = await eseguiCancellazioni(w.deps);
  uguale([e.account_cancellati, e.cancellazioni_fallite], [2, 1]);
  chiuso(w, 2);
  chiuso(w, 3);
});

Deno.test("bloccata (spettacolo con prenotazioni, orchestra con altri): niente file, niente account, nessun errore", async () => {
  const w = mondo(1);
  const prima = w.deps.rpc;
  w.deps.rpc = async (fn, a) => fn === "account_cancella_prepara" ? { data: { ok: false, errore: "bloccata" }, error: null } : prima(fn, a);
  const e = await eseguiCancellazioni(w.deps);
  uguale([e.cancellazioni_bloccate, e.cancellazioni_fallite, e.account_cancellati], [1, 0, 0]);
  uguale(w.account.has(U(1)), true);
  uguale(w.restano().length, 3);
  uguale(w.posta, ["persona1@esempio.test · La cancellazione del tuo account stageplot.it non è stata eseguita"], "lo si dice");
});

Deno.test("una respinta (data scaduta) non prepara e non tocca niente: avvisa e chiude; se la posta è giù riprova", async () => {
  const w = mondo(1);
  w.richieste.get(ID(1))!.stato = "respinta";
  w.guasti.manda = 1;
  await eseguiCancellazioni(w.deps);
  uguale([w.richieste.get(ID(1))!.stato, w.richieste.get(ID(1))!.tentativi, w.posta.length], ["respinta", 1, 0]);
  await eseguiCancellazioni(w.deps);
  uguale([w.richieste.get(ID(1))!.stato, w.posta.length, w.account.has(U(1)), w.restano().length], ["fatta", 1, true, 3]);
});

Deno.test("il database non può far togliere file fuori posto", async () => {
  const w = mondo(1);
  w.file.get("bgl-locandine")!.add("di-un-altro/logo.webp");
  const prima = w.deps.rpc;
  w.deps.rpc = async (fn, a) => fn === "account_cancella_prepara"
    ? { data: { ok: true, file: [{ bucket: "bgl-locandine", path: "di-un-altro/logo.webp" }, { bucket: "feedback-shots", path: "../x.jpg" }, { bucket: "consultation-uploads", path: "a/../../b" }, { bucket: "consultation-uploads", path: "a/.." }, { bucket: "__proto__", path: "x" }] }, error: null }
    : prima(fn, a);
  await eseguiCancellazioni(w.deps);
  uguale(w.file.get("bgl-locandine")!.has("di-un-altro/logo.webp"), true);
});

Deno.test("un allegato col nome scelto da chi l'ha caricato si toglie davvero", async () => {
  const w = mondo(1);
  const nome = "vecchia-richiesta/brief d'orchestra & co, rev+2 @casa..pdf";
  w.file.get("consultation-uploads")!.add(nome);
  const prima = w.deps.rpc;
  w.deps.rpc = async (fn, a) => fn === "account_cancella_prepara" ? { data: { ok: true, file: [{ bucket: "consultation-uploads", path: nome }] }, error: null } : prima(fn, a);
  await eseguiCancellazioni(w.deps);
  uguale(w.file.get("consultation-uploads")!.has(nome), false);
});

Deno.test("le righe senza un UUID vero non toccano niente", async () => {
  const w = mondo(1);
  const prima = w.deps.rpc;
  w.deps.rpc = async (fn, a) => fn === "account_cancella_prendi" ? { data: [{ id: ID(1), uid: "", email: null, stato: "in_corso" }, { id: "x", uid: U(1), stato: "in_corso" }], error: null } : prima(fn, a);
  const e = await eseguiCancellazioni(w.deps);
  uguale(e.account_cancellati, 0);
  uguale(w.restano().length, 3);
});

Deno.test("tempo finito: non se ne cominciano altre, restano per il giro dopo", async () => {
  const w = mondo(3);
  let ora = 0;
  const elimina = w.deps.elimina;
  w.deps.adesso = () => ora;
  w.deps.elimina = (uid) => { ora += 40_000; return elimina(uid); };
  const e = await eseguiCancellazioni(w.deps);
  uguale([e.account_cancellati, e.cancellazioni_fallite, w.account.has(U(3))], [2, 0, true]);
  const g = await eseguiCancellazioni(w.deps);
  uguale(g.account_cancellati, 1);
});

Deno.test("dati già toccati e un blocco nuovo (da_guardare): il giro è rosso e non si cancella niente", async () => {
  const w = mondo(1);
  const prima = w.deps.rpc;
  w.deps.rpc = async (fn, a) => fn === "account_cancella_prepara" ? { data: { ok: false, errore: "da_guardare" }, error: null } : prima(fn, a);
  const e = await eseguiCancellazioni(w.deps);
  uguale([e.cancellazioni_fallite, e.cancellazioni_bloccate, e.account_cancellati, w.account.has(U(1)), w.restano().length, w.posta.length], [1, 0, 0, true, 3, 0]);
});

Deno.test("le mail: la data in italiano e l'indirizzo per annullare", () => {
  const m = mailRichiesta("a@esempio.test", ID(1), "2027-01-07T12:00:00Z");
  uguale([m.html.includes("7 gennaio 2027"), m.html.includes("https://stageplot.it/account/cancella/")], [true, true]);
  uguale(mailFatta("a@esempio.test", ID(1)).html.includes("8 settimane"), true);
  const adesso = Date.parse("2027-01-07T10:00:00Z");
  uguale(mailRichiesta("a@esempio.test", ID(1), "2027-01-07T10:00:00Z", adesso).html.includes("fra circa un giorno"), true, "«subito»");
  uguale(mailRichiesta("a@esempio.test", ID(1), "2027-01-07T10:00:00Z").idempotencyKey !== mailRichiesta("a@esempio.test", ID(1), "2027-01-09T10:00:00Z").idempotencyKey, true,
    "due richieste, due mail");
  uguale(mailNonEseguita("a@esempio.test", ID(1), "scaduta").html.includes("troppo tempo"), true);
});
