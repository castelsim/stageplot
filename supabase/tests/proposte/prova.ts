// La porta di `proposte` sopra il Postgres di banco.sh, con le funzioni SQL vere. Persone e luoghi inventati.
// Le prove di riservatezza (R1–R14) sono quelle del progetto «ruoli e proposte», § 7.
import { assert, assertEquals } from "jsr:@std/assert@1";
import { gestisciProposte, type ProposteDeps } from "../../functions/_shared/proposte-porta.ts";
import { rispostaCollaboratore } from "../../functions/_shared/condivisi.ts";
import { concertoCondiviso } from "../../functions/_shared/app-lettura.ts";

type Rec = Record<string, unknown>;
const N = Deno.env.get("N")!;
const U = (x: string) => `00000000-0000-0000-0000-0000000000${x}`;
const A = U("0a"), B = U("0b"), C = U("0c"), D = U("0d"), E = U("0e");   // proprietario, collaboratore, sola lettura, estraneo, secondo collaboratore
const P = "20000000-0000-0000-0000-000000000001", P2 = "20000000-0000-0000-0000-000000000002";
const b64 = (x: unknown) => btoa(JSON.stringify(x)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const jwt = (x: Rec) => `${b64({ alg: "HS256" })}.${b64(x)}.firma`;

async function psql(sql: string): Promise<{ out: string; err: string; ok: boolean }> {
  const p = new Deno.Command("docker", { args: ["exec", "-i", N, "psql", "-U", "postgres", "-tA", "-q", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose"], stdin: "piped", stdout: "piped", stderr: "piped" }).spawn();
  const w = p.stdin.getWriter(); await w.write(new TextEncoder().encode(sql)); await w.close();
  const r = await p.output(), t = (x: Uint8Array) => new TextDecoder().decode(x).trim();
  return { out: t(r.stdout), err: t(r.stderr), ok: r.success };
}
async function sql(q: string): Promise<string> { const r = await psql(q); assert(r.ok, r.err); return r.out; }
const lit = (v: unknown) => v === null || v === undefined ? "null" : typeof v === "number" || typeof v === "boolean" ? String(v) : `$q$${typeof v === "object" ? JSON.stringify(v) : v}$q$`;
/** come PostgREST: il ruolo e chi è, poi la funzione coi nomi dei parametri */
const chiama = (ruolo: "authenticated" | "service_role", uid: string | null, claim: Rec = {}) => async (fn: string, args: Rec) => {
  if (fn === "landing_throttle_hit") return { data: 1, error: null };
  const r = await psql(`begin; set local role ${ruolo}; set local request.jwt.claim.sub = '${uid ?? ""}'; set local request.jwt.claims = '${JSON.stringify(uid ? { sub: uid, ...claim } : claim)}';
    select public.${fn}(${Object.entries(args).map(([k, v]) => `${k} => ${lit(v)}`).join(", ")}); commit;`);
  if (!r.ok) return { data: null, error: { code: /ERROR:\s+([0-9A-Z]{5}):/.exec(r.err)?.[1] ?? r.err } };
  return { data: r.out ? JSON.parse(r.out) : null, error: null };
};
const registro: string[] = [];
const deps = (uid: string): ProposteDeps => ({
  utente: () => Promise.resolve(uid), log: (m) => registro.push(m),
  servizio: chiama("service_role", null), come: () => chiama("authenticated", uid),
});
/** tutto ciò che è uscito verso chi non è il proprietario: alla fine si cerca che non contenga niente di nascosto (R8) */
const usciti: string[] = [];
async function va(uid: string, corpo: Rec, claim: Rec = {}) {
  const r = await gestisciProposte(new Request("https://x.test/proposte", { method: "POST", headers: { Authorization: "Bearer " + jwt({ sub: uid, ...claim }) }, body: JSON.stringify(corpo) }), deps(uid));
  const t = await r.text();
  if (uid !== A) usciti.push(t);
  return { stato: r.status, corpo: JSON.parse(t) as Rec };
}

const SEGRETI = ["NOTASEGRETA", "345 123 4567", "3451234567", "Ritiro contanti", "SOLOMIO"];
const CONV = ["| Ora | Cosa | Chi | Dove | Nota |", "|---|---|---|---|---|", "| 15:00 | Scarico | | Retro | NOTASEGRETA sul cancello |", "| 17:00 | Prova | tutti | Palco | |",
  "| 19:00 | Cena | | | |", "| 21:00 | Concerto | | | |", "| da chiarire | Smontaggio | | | |"].join("\n");
const PASTI = "Cena: 19:00, 8 persone, se ne occupa il teatro\nPranzo: 12:30 al bar di fronte, 14 persone";
const LOGISTICA = "Parcheggio: retro\nCassa: Ritiro contanti SOLOMIO 345 123 4567";

const testo = (s: string, p = P) => sql(`select testo from public.stageplot_scheda_sezioni where project_id = '${p}' and sezione = '${s}'`);
const testi = async (p = P) => [await testo("convocazioni", p), await testo("pasti", p)];
const cambiate = (a: string, b: string) => b.split("\n").filter((r, i) => r !== a.split("\n")[i]);
const interruttore = (chiave: string, v: number) => sql(`insert into public.mcp_impostazioni (chiave, valore) values ('${chiave}', ${v}) on conflict (chiave) do update set valore = excluded.valore`);

async function progetto(id: string, conv: string, pasti: string, logistica: string) {
  await sql(`delete from public.stageplot_projects where id = '${id}';
    insert into public.stageplot_projects (id, user_id, title, data) values ('${id}', '${A}', 'Note d''inverno', '{"evDate":"2027-01-16","evTime":"21:00","items":[]}');`);
  const u = chiama("authenticated", A);
  await u("scheda_leggi", { p_id: id });
  for (const [s, t] of [["convocazioni", conv], ["pasti", pasti], ["logistica", logistica]]) await scrivi(s, t, id);
  assertEquals(await testi(id), [conv, pasti]);
}
/** il proprietario che scrive dal sito */
async function scrivi(sezione: string, t: string, id = P) {
  const v = Number(await sql(`select versione from public.stageplot_scheda_sezioni where project_id = '${id}' and sezione = '${sezione}'`));
  const r = await chiama("authenticated", A)("scheda_aggiorna", { p_id: id, p_sezione: sezione, p_testo: t, p_versione: v });
  assert((r.data as Rec)?.ok, JSON.stringify(r));
}
async function invita(uid: string, livello: "guarda" | "propone", parti = ["orari", "pasti"], id = P, stato = "attivo") {
  return await sql(`insert into public.stageplot_condivisi (project_id, email, user_id, livello, parti, stato) values ('${id}', '${uid.slice(-2)}@esempio.test', '${uid}', '${livello}', '{${parti}}', '${stato}') returning id`);
}
async function prepara(o: { conv?: string; pasti?: string; parti?: string[] } = {}) {
  await sql(`insert into auth.users (id, email, email_confirmed_at) values ${[A, B, C, D, E].map((u) => `('${u}', '${u.slice(-2)}@esempio.test', now())`).join(",")} on conflict do nothing`);
  for (const [k, v] of [["spazi", 1], ["spazi_orari", 1], ["condivisi", 1], ["condivisi_proposte", 1]] as const) await interruttore(k, v);
  await sql("delete from public.sp_orari_prova; delete from public.stageplot_condivisi_prova");
  await progetto(P, o.conv ?? CONV, o.pasti ?? PASTI, LOGISTICA);
  const b = await invita(B, "propone", o.parti), c = await invita(C, "guarda", o.parti), e = await invita(E, "propone", o.parti);
  return { b, c, e };
}
/** ciò che il collaboratore ha davanti, con la stessa strada di `app-leggi` */
async function vista(uid = B, p = P) {
  const r = await chiama("service_role", null)("cnd_dati", { p_uid: uid, p_progetto: p });
  assert(r.data, "cnd_dati: " + JSON.stringify(r.error));
  const d = r.data as Rec;
  return concertoCondiviso(rispostaCollaboratore(d as never, "") as Rec, p, "") as { orari: Rec[]; pasti: Rec[] };
}
const K_ORA = ["titolo", "ora", "quando", "dettaglio", "nota"], K_PASTO = ["nome", "ora", "persone", "fornitore", "testo"];
const scegli = (r: Rec, k: string[]) => Object.fromEntries(k.flatMap((x) => r[x] === undefined ? [] : [[x, r[x]]]));
async function voceOra(titolo: string, ora: string, uid = B, p = P) {
  const r = (await vista(uid, p)).orari.find((x) => x.titolo === titolo)!;
  assert(r, "riga non trovata: " + titolo);
  return { gesto: "ora", orario: r.id, ora, prima: scegli(r, K_ORA) };
}
async function vocePasto(nome: string, campi: Rec, uid = B) {
  const r = (await vista(uid)).pasti.find((x) => x.nome === nome)!;
  assert(r, "pasto non trovato: " + nome);
  return { gesto: "pasto", pasto: r.id, ...campi, prima: scegli(r, K_PASTO) };
}
const manda = (voci: Rec[], uid = B, extra: Rec = {}, p = P) => va(uid, { azione: "manda", concerto: p, voci, ...extra });
const esiti = (r: { corpo: Rec }) => (r.corpo.voci as Rec[] | undefined)?.map((v) => v.esito);
const elenco = async (p = P) => (await va(A, { azione: "elenco", concerto: p })).corpo.proposte as Rec[];
const mie = async (uid = B, p = P) => (await va(uid, { azione: "mie", concerto: p })).corpo.proposte as Rec[];
const stati = async () => await sql(`select coalesce(string_agg(stato || coalesce(':' || motivo, ''), ',' order by creata_il, id), '') from public.stageplot_proposte where project_id = '${P}'`);
/** manda una proposta sola e rende il suo codice */
async function una(voce: Rec, uid = B): Promise<string> {
  const r = await manda([voce], uid);
  assertEquals([r.stato, esiti(r)], [200, ["mandata"]], JSON.stringify(r.corpo));
  return (r.corpo.voci as Rec[])[0].id as string;
}
const accetta = (proposta: string, extra: Rec = {}) => va(A, { azione: "accetta", proposta, ...extra });

Deno.test("propone un'ora: il testo non cambia finché il proprietario non accetta, poi cambia solo quella cella", async () => {
  await prepara();
  const id = await una(await voceOra("Prova", "17:15"));
  assertEquals(await testi(), [CONV, PASTI]);
  /* R10: il valore proposto non sta da nessuna parte dove qualcun altro legge */
  for (const uid of [B, C]) assert(!JSON.stringify(await vista(uid)).includes("17:15"), "R10");
  assertEquals(await sql(`select count(*) from public.stageplot_scheda_storico where project_id = '${P}' and testo like '%17:15%'`), "0");
  const [x] = await elenco();
  assertEquals([x.id, x.stato, x.nome, (x.prima as Rec).ora, (x.voluto as Rec).ora, x.chi], [id, "in_attesa", "Prova", "17:00", "17:15", "0b@esempio.test"], JSON.stringify(x));
  const r = await accetta(id); assertEquals([r.stato, r.corpo.esito], [200, "salvato"], JSON.stringify(r.corpo));
  const [conv, pasti] = await testi();
  assertEquals([cambiate(CONV, conv), pasti], [["| 17:15 | Prova | tutti | Palco | |"], PASTI]);
  assertEquals(await sql(`select fonte from public.stageplot_scheda_storico where project_id = '${P}' order by revisione desc limit 1`), "app");
  assertEquals((await mie()).map((v) => v.stato), ["accettata"]);
  assertEquals((await accetta(id)).corpo.esito, "gia_cosi", "secondo tocco");
});

Deno.test("la cena in due posti e le persone di un pasto: si scrive dove scriverebbe l'app", async () => {
  await prepara();
  const cena = await una(await voceOra("Cena", "19:30"));
  const persone = await una(await vocePasto("Pranzo", { persone: 20 }));
  assertEquals((await accetta(cena)).corpo.esito, "salvato");
  let [c, p] = await testi();
  assert(c.includes("19:30 | Cena") && p.includes("Cena: 19:30"), c + p);
  const r = await accetta(persone);
  [c, p] = await testi();
  /* un pasto scritto a parole non si divide in campi: si cambia a mano, e non si scrive niente */
  assertEquals([r.stato, r.corpo.error], [422, "sul_sito"], JSON.stringify(r.corpo));
  assert(p.includes("14 persone"), p);
  assertEquals((await elenco()).find((x) => x.id === persone)!.stato, "in_attesa");
});

Deno.test("R1 chi guarda soltanto non propone; R2 estraneo, tolto, uscito, scaduto e concerto che non c'è rispondono uguale", async () => {
  const inviti = await prepara();
  const voce = await voceOra("Prova", "17:15");
  const c = await manda([voce], C); assertEquals([c.stato, c.corpo], [403, { error: "solo_lettura" }]);
  const risposte: unknown[] = [];
  for (const caso of [() => manda([voce], D), () => manda([voce], B, {}, "20000000-0000-0000-0000-0000000000ff"),
    async () => { await sql(`update public.stageplot_condivisi set stato = 'tolto' where id = '${inviti.b}'`); return manda([voce]); },
    async () => { await sql(`update public.stageplot_condivisi set stato = 'uscito' where id = '${inviti.e}'`); return manda([voce], E); },
    async () => { await invita(D, "propone", ["orari"], P, "invitato"); return manda([voce], D); }]) {
    const r = await caso(); risposte.push([r.stato, r.corpo]);
  }
  for (const r of risposte) assertEquals(r, [403, { error: "non_trovato" }]);
  assertEquals((await va(B, { azione: "mie", concerto: P })).corpo, { error: "non_trovato" });
  assertEquals(await stati(), "");
  assertEquals(await testi(), [CONV, PASTI]);
});

Deno.test("R3 il collaboratore non accetta, non rifiuta, non annulla, non accende l'interruttore, non vede l'elenco", async () => {
  const inviti = await prepara();
  const id = await una(await voceOra("Prova", "17:15"));
  for (const corpo of [{ azione: "elenco", concerto: P }, { azione: "accetta", proposta: id }, { azione: "rifiuta", proposta: id }, { azione: "altra_ora", proposta: id, ora: "18:00" },
    { azione: "annulla", proposta: id }, { azione: "interruttore", condiviso: inviti.b, acceso: true }]) {
    for (const uid of [B, E, D]) {
      const r = await va(uid, corpo);
      assertEquals([r.stato, r.corpo], [403, { error: "non_trovato" }], uid + " " + JSON.stringify(corpo));
    }
  }
  assertEquals(await stati(), "in_attesa");
  assertEquals(await sql(`select auto_accetta from public.stageplot_condivisi where id = '${inviti.b}'`), "f");
  assertEquals(await testi(), [CONV, PASTI]);
});

Deno.test("R4 il token di un'app esterna non entra, né per proporre né per accettare", async () => {
  await prepara();
  const voce = await voceOra("Prova", "17:15");
  const r = await va(B, { azione: "manda", concerto: P, voci: [voce] }, { client_id: "app-finta" });
  assert([401, 403].includes(r.stato), String(r.stato));
  assertEquals(await stati(), "");
});

Deno.test("R6 parte spenta: il codice di un pasto risponde come un codice a caso", async () => {
  const inviti = await prepara();
  const pranzo = await vocePasto("Pranzo", { persone: 20 }), cena = await voceOra("Cena", "19:30");
  await sql(`update public.stageplot_condivisi set parti = '{orari}' where id = '${inviti.b}'`);
  const caso = await manda([{ ...pranzo, pasto: "pzzzzzz" }]);
  for (const voce of [pranzo, cena]) { const r = await manda([voce]); assertEquals([r.stato, r.corpo], [caso.stato, caso.corpo], JSON.stringify(voce)); }
  assertEquals(esiti(caso), ["riga_sparita"]);
});

Deno.test("R7 due concerti uguali in ciò che si vede e diversi in ciò che è nascosto rispondono uguale", async () => {
  await prepara({ parti: ["orari"] });
  await progetto(P2, CONV.replace("NOTASEGRETA sul cancello", ""), "", "Parcheggio: davanti");
  await invita(B, "propone", ["orari"], P2);
  const giro = async (p: string) => {
    const voci = [await voceOra("Prova", "17:15", B, p), await voceOra("Scarico", "15:00", B, p), { ...(await voceOra("Smontaggio", "23:00", B, p)), prima: { titolo: "altro" } }, { gesto: "ora", orario: "ozzzzz", ora: "10:00", prima: {} }];
    const r = await manda(voci, B, {}, p);
    const m = await mie(B, p);
    return JSON.stringify([r.stato, (r.corpo.voci as Rec[]).map(({ id: _i, ...v }) => v), m.map(({ id: _i, creata_il: _c, ...v }) => v)]);
  };
  assertEquals(await giro(P), await giro(P2));
});

Deno.test("R9 un collaboratore non vede niente dell'altro", async () => {
  await prepara();
  await una(await voceOra("Prova", "17:15"));
  assertEquals(await mie(E), []);
  assertEquals((await mie(B)).length, 1);
});

Deno.test("R11 riga aggiunta sopra dopo la lettura: non si cambia mai un'altra riga", async () => {
  const due = CONV.replace("| 19:00 | Cena | | | |", "| 18:00 | Prova | coro | Sala | |\n| 19:00 | Cena | | | |");
  await prepara({ conv: due });
  const v = (await vista()).orari.filter((x) => x.titolo === "Prova")[1];
  assertEquals(v.ora, "18:00");
  const voce = { gesto: "ora", orario: v.id, ora: "18:15", prima: scegli(v, K_ORA) };
  const id = await una(voce);
  /* il proprietario aggiunge un'altra «Prova» sopra: il codice di prima ora indica una riga diversa */
  const tre = due.replace("| 17:00 | Prova", "| 16:00 | Prova | archi | Sala | |\n| 17:00 | Prova");
  await scrivi("convocazioni", tre);
  const tardi = await manda([voce]);
  assertEquals(esiti(tardi), ["cambiato"], JSON.stringify(tardi.corpo));
  assertEquals((await accetta(id)).corpo.esito, "salvato");
  assertEquals(cambiate(tre, await testo("convocazioni")), ["| 18:15 | Prova | coro | Sala | |"]);
});

Deno.test("il proprietario ha cambiato la stessa cosa nel frattempo: si richiede conferma; un altro campo non conta", async () => {
  await prepara();
  const id = await una(await voceOra("Prova", "17:15"));
  await scrivi("convocazioni", CONV.replace("| 17:00 | Prova", "| 17:30 | Prova"));
  const r = await accetta(id);
  assertEquals([r.stato, r.corpo.error, (r.corpo.adesso as Rec).ora], [409, "cambiata", "17:30"], JSON.stringify(r.corpo));
  assert((await testo("convocazioni")).includes("17:30"), "non ha scritto");
  assertEquals((await accetta(id, { confermo: r.corpo.adesso })).corpo.esito, "salvato");
  assert((await testo("convocazioni")).includes("| 17:15 | Prova"));

  await prepara();
  const altro = await una(await voceOra("Prova", "17:15"));
  await scrivi("convocazioni", CONV.replace("| tutti | Palco |", "| tutti | Sala grande |"));
  assertEquals((await accetta(altro)).corpo.esito, "salvato");
  assert((await testo("convocazioni")).includes("| 17:15 | Prova | tutti | Sala grande |"));
});

Deno.test("è già così: si segna accettata senza scrivere. La riga sparita si può solo rifiutare", async () => {
  await prepara();
  const id = await una(await voceOra("Prova", "17:15"));
  await scrivi("convocazioni", CONV.replace("| 17:00 | Prova", "| 17:15 | Prova"));
  const prima = await sql(`select revisione from public.stageplot_schede where project_id = '${P}'`);
  assertEquals((await accetta(id)).corpo.esito, "gia_cosi");
  assertEquals(await sql(`select revisione from public.stageplot_schede where project_id = '${P}'`), prima);
  assertEquals(await stati(), "accettata");

  await prepara();
  const sparita = await una(await voceOra("Prova", "17:15"));
  await scrivi("convocazioni", CONV.replace("| 17:00 | Prova | tutti | Palco | |\n", ""));
  assertEquals((await accetta(sparita)).corpo.error, "riga_sparita");
  assertEquals((await va(A, { azione: "rifiuta", proposta: sparita })).corpo.ok, true);
  assertEquals(await stati(), "rifiutata");
});

Deno.test("due persone sulla stessa riga: accettata una, l'altra si chiude; stessa richiesta = accettata anche lei", async () => {
  await prepara();
  const b = await una(await voceOra("Prova", "17:15")); const e = await una(await voceOra("Prova", "17:45", E), E);
  assertEquals((await accetta(b)).corpo.esito, "salvato");
  assertEquals(await stati(), "accettata,chiusa:altra_accettata");
  assertEquals((await accetta(e)).stato, 409);
  assertEquals((await mie(E)).map((x) => x.stato), ["chiusa"]);
  assert((await testo("convocazioni")).includes("17:15"));

  await prepara();
  const uno = await una(await voceOra("Prova", "17:15")); await una(await voceOra("Prova", "17:15", E), E);
  await accetta(uno);
  assertEquals(await stati(), "accettata,accettata");
});

Deno.test("la stessa persona sulla stessa riga: vale l'ultima. Ritirare, rifiutare, proporre un'altra ora", async () => {
  await prepara();
  const vecchia = await una(await voceOra("Prova", "17:15"));
  const nuova = await una(await voceOra("Prova", "17:45"));
  assertEquals(await stati(), "ritirata:sostituita,in_attesa");
  assertEquals((await accetta(vecchia)).stato, 409);
  assertEquals((await va(E, { azione: "ritira", proposta: nuova })).stato, 403, "non è sua");
  assertEquals((await va(B, { azione: "ritira", proposta: nuova })).corpo.ok, true);
  assertEquals((await accetta(nuova)).stato, 409);

  const no = await una(await voceOra("Prova", "18:00"));
  assertEquals((await va(A, { azione: "altra_ora", proposta: no, ora: "18:30" })).corpo.ok, true);
  const m = (await mie()).find((x) => x.id === no)!;
  assertEquals([m.stato, m.altra_ora], ["altra_ora", "18:30"]);
  assertEquals(await testi(), [CONV.replace("17:00", "18:30"), PASTI], "l'ora del proprietario è scritta, e solo quella");
});

Deno.test("il messaggio arriva al proprietario; troppo lungo, con un telefono o su più righe non parte", async () => {
  await prepara();
  const voce = await voceOra("Prova", "17:15");
  assertEquals((await manda([voce], B, { messaggio: "Alle 17 puntiamo le luci." })).stato, 200);
  assertEquals((await elenco())[0].messaggio, "Alle 17 puntiamo le luci.");
  assertEquals((await manda([voce], B, { messaggio: "x".repeat(301) })).corpo, { error: "richiesta" });
  for (const messaggio of ["chiamami al 345 123 4567", "333  123  4567", "(0423) 721 456", "333_123_4567", "riga\nsotto", "•••", "Ugo\u202E paga", "spa\u200Bzio", "a\u2028b"]) {
    const r = await manda([voce], B, { messaggio }); assertEquals([r.stato, r.corpo], [400, { error: "testo_non_ammesso" }], JSON.stringify(messaggio));
  }
  for (const messaggio of ["345  12.34  567", "345.12.34.567", "0423.12.34.56", "333.12.45.678", "333 12.45 678"]) assertEquals((await manda([voce], B, { messaggio })).corpo, { error: "testo_non_ammesso" }, messaggio);
  for (const messaggio of ["arriviamo il 31/12/2026", "prova 17.30-18.30, poi alle 21:00", "siamo in 12, servono 2 sedie", "brani 3, 7, 12, 15, 18", "Via Roma 12, 36022 Cassola", "il 2027-01-15", "31/12 17:30 in teatro", "arriviamo il 31/12/2026 17:30", "17:30/18:30", "il 30-31/12/2026", "porta il piano 👨\u200D🎤"]) assertEquals((await manda([voce], B, { messaggio })).stato, 200, messaggio);
});

/* ── «Accetta da sole le sue modifiche» ── */
const accendi = (invito: string, v = true) => va(A, { azione: "interruttore", condiviso: invito, acceso: v });

Deno.test("interruttore acceso: entra subito, il proprietario lo vede e «Annulla» rimette il testo identico", async () => {
  const inviti = await prepara();
  assertEquals((await accendi(inviti.b)).corpo.ok, true);
  const r = await manda([await voceOra("Cena", "19:30")]);
  assertEquals(esiti(r), ["entrata"], JSON.stringify(r.corpo));
  const [c, p] = await testi();
  assert(c.includes("19:30 | Cena") && p.includes("Cena: 19:30"), c + p);
  const [x] = await elenco(); assertEquals([x.stato, x.annullabile], ["entrata", true]);
  assertEquals((await va(A, { azione: "annulla", proposta: x.id })).corpo.ok, true);
  assertEquals(await testi(), [CONV, PASTI]);
  assertEquals(await stati(), "annullata");
  assertEquals((await mie())[0].stato, "annullata");
  /* E ha l'interruttore spento */
  assertEquals(esiti(await manda([await voceOra("Prova", "17:45", E)], E)), ["mandata"]);
});

Deno.test("«Annulla» dopo che il proprietario ha ritoccato quella riga: non scrive", async () => {
  const inviti = await prepara(); await accendi(inviti.b);
  await manda([await voceOra("Prova", "17:15")]);
  await scrivi("convocazioni", (await testo("convocazioni")).replace("| 17:15 | Prova", "| 17:45 | Prova"));
  const adesso = await testi(), [x] = await elenco();
  const r = await va(A, { azione: "annulla", proposta: x.id });
  assertEquals([r.stato, r.corpo.error], [409, "cambiata"], JSON.stringify(r.corpo));
  assertEquals(await testi(), adesso);
});

Deno.test("acceso ma non si può rimettere com'era, o la riga si cambia a mano: resta in attesa", async () => {
  const inviti = await prepara(); await accendi(inviti.b);
  /* una domanda in attesa di risposta su quella riga: la SQL non saprebbe ridarla indietro */
  const u = chiama("authenticated", A), v = (await u("spazio_leggi", { p_id: P, p_spazio: "orari" })).data as { versione: number; voci: Rec[] };
  const prova = v.voci.find((x) => String(x.testo).includes("Prova"))!;
  assert(((await u("spazio_modifica", { p_id: P, p_spazio: "orari", p_operazioni: [{ op: "cambia", id: prova.id, campi: { chiesto_a: "service" } }], p_versione: v.versione })).data as Rec).ok);
  const prima = await testi();
  assertEquals(esiti(await manda([await voceOra("Prova", "17:15")])), ["mandata"]);
  assertEquals(esiti(await manda([await vocePasto("Pranzo", { ora: "13:00" })])), ["mandata"]);
  assertEquals(await testi(), prima);
});

Deno.test("interruttore spento prima dell'invio = in attesa; acceso dopo non tocca ciò che aspettava; ruolo cambiato lo spegne", async () => {
  const inviti = await prepara();
  const id = await una(await voceOra("Prova", "17:15"));
  await accendi(inviti.b);
  assertEquals([await stati(), await testo("convocazioni")], ["in_attesa", CONV]);
  await accendi(inviti.b, false);
  assertEquals(esiti(await manda([await voceOra("Scarico", "15:30")])), ["mandata"]);
  assertEquals((await accendi(inviti.c)).stato, 409, "su chi guarda soltanto non si accende");
  assert(id);
});

Deno.test("acceso con gli orari in prova: si scrive per conto del proprietario solo se il SUO account è in prova", async () => {
  const inviti = await prepara(); await accendi(inviti.b);
  await interruttore("spazi_orari", 2);
  assertEquals(esiti(await manda([await voceOra("Prova", "17:15")])), ["mandata"]);
  await sql(`insert into public.sp_orari_prova values ('${B}')`);
  assertEquals(esiti(await manda([await voceOra("Prova", "17:30")])), ["mandata"], "in prova è il collaboratore, non il proprietario");
  assertEquals(await testo("convocazioni"), CONV);
  await sql(`insert into public.sp_orari_prova values ('${A}')`);
  assertEquals(esiti(await manda([await voceOra("Prova", "17:45")])), ["entrata"]);
});

Deno.test("R13 spento per tutti, in prova solo per i proprietari elencati; R12 tolto e invitato di nuovo riparte da zero", async () => {
  const inviti = await prepara(); await accendi(inviti.b);
  const voce = await voceOra("Prova", "17:15");
  for (const [valore, atteso] of [[0, 403], [2, 403]] as const) {
    await interruttore("condivisi_proposte", valore);
    const r = await manda([voce]); assertEquals([r.stato, r.corpo], [atteso, { error: "spento" }]);
    assertEquals((await manda([voce], D)).corpo, { error: "non_trovato" });
    assertEquals((await va(A, { azione: "elenco", concerto: P })).corpo, { error: "spento" });
  }
  await sql(`insert into public.stageplot_condivisi_prova values ('${A}')`);
  assertEquals((await manda([voce])).stato, 200);
  await interruttore("condivisi_proposte", 1);

  await sql(`update public.stageplot_condivisi set stato = 'tolto' where id = '${inviti.b}'`);
  const nuovo = await invita(B, "propone");
  assertEquals(await sql(`select auto_accetta from public.stageplot_condivisi where id = '${nuovo}'`), "f");
  assertEquals(await mie(), []);
});

Deno.test("un tetto: non più di 30 in attesa a testa, 20 per invio", async () => {
  await prepara();
  const righe = Array.from({ length: 34 }, (_, i) => `| ${String(8 + (i % 14)).padStart(2, "0")}:00 | Prove archi ${"ABCDEFGHIJKLMNOPQRSTUVWXYZ"[i % 26]}${i > 25 ? " bis" : ""} | | | |`);
  await scrivi("convocazioni", "| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n" + righe.join("\n"));
  const orari = (await vista()).orari.filter((r) => r.tipo !== "pasto");   // i due pasti stanno anche fra gli orari
  assertEquals([orari.length, orari.filter((r) => (r as Rec).coperta).length], [34, 0]);
  const voci = orari.map((r) => ({ gesto: "ora", orario: r.id, ora: "23:00", prima: scegli(r, K_ORA) }));
  assertEquals((await manda(voci.slice(0, 21))).stato, 400);
  assertEquals((await manda(voci.slice(0, 20))).stato, 200);
  const r = await manda(voci.slice(20, 34));
  assertEquals(esiti(r), [...Array(10).fill("mandata"), ...Array(4).fill("troppe")], JSON.stringify(r.corpo));
});

Deno.test("R8 niente di nascosto in nessuna risposta al collaboratore, e nei registri niente dati", () => {
  assert(usciti.length > 30);
  for (const t of usciti) for (const s of SEGRETI) assert(!t.includes(s), s + " in " + t);
  for (const m of registro) for (const s of [...SEGRETI, "Prova", "Cena"]) assert(!m.includes(s), m);
});

Deno.test("parte spenta dopo: delle mie proposte su quella parte restano solo stato e data", async () => {
  const inviti = await prepara();
  const pasto = await una(await vocePasto("Pranzo", { persone: 20 }));
  await accetta(pasto);   // non si divide in campi: resta in attesa
  const ora = await una(await voceOra("Prova", "17:15"));
  await sql(`update public.stageplot_condivisi set parti = '{orari}' where id = '${inviti.b}'`);
  const m = await mie();
  assertEquals(Object.keys(m.find((x) => x.id === pasto)!).sort(), ["creata_il", "decisa_il", "id", "stato"]);
  assertEquals([m.find((x) => x.id === pasto)!.stato, m.find((x) => x.id === ora)!.nome], ["chiusa", "Prova"]);
  assert(!JSON.stringify(m).includes("Pranzo"));
});

Deno.test("una riga che il collaboratore vede coperta non si propone", async () => {
  await prepara({ conv: CONV.replace("| 19:00 | Cena", "| 18:00 | Compensi | Ugo | Cassa | |\n| 19:00 | Cena") });
  const coperta = (await vista()).orari.find((x) => x.titolo === "Visibile al titolare") as Rec;
  assert(coperta, "la riga deve essere coperta");
  const pagina = (await va(B, { azione: "mie", concerto: P, righe: true })).corpo.righe as Rec[];
  assert(pagina.length && !pagina.some((x) => x.riga === coperta.id || JSON.stringify(x).includes("Visibile al titolare")), "la pagina del sito non la offre: " + JSON.stringify(pagina));
  const r = await manda([{ gesto: "ora", orario: coperta.id, ora: "18:30", prima: scegli(coperta, K_ORA) }]);
  assertEquals(esiti(r), ["riga_sparita"], JSON.stringify(r.corpo));
});

Deno.test("anche con la chiave di servizio `prp_applica` scrive solo a interruttore acceso, per quel collaboratore, e solo cambi", async () => {
  const inviti = await prepara();
  const id = await una(await voceOra("Prova", "17:15"));
  const prova = async (uid: string, ops: Rec[]) => (await chiama("service_role", null)("prp_applica", { p_uid: uid, p_id: id, p_operazioni: JSON.stringify(ops), p_versione: 1, p_annulla: "[]" })).data as Rec;
  const cambia = [{ op: "cambia", id: "o3", campi: { ora: "17:15" } }];
  assertEquals((await prova(B, cambia)).errore, "non_trovato", "interruttore spento");
  await accendi(inviti.b);
  assertEquals((await prova(E, cambia)).errore, "non_trovato", "un altro collaboratore");
  for (const ops of [[{ op: "togli", id: "o3" }], [{ op: "aggiungi", voce: { tipo: "orario", cosa: "x" } }], [{ op: "cambia", id: "o3", campi: { cosa: "altro nome" } }], [], Array(5).fill(cambia[0])]) {
    assertEquals((await prova(B, ops)).errore, "dati_non_validi", JSON.stringify(ops));
  }
  assertEquals((await chiama("service_role", null)("prp_applica", { p_uid: B, p_id: id, p_operazioni: JSON.stringify(cambia), p_versione: 1, p_annulla: null })).data, { ok: false, errore: "dati_non_validi" }, "senza il modo di rimettere com'era non entra");
  assertEquals(await testi(), [CONV, PASTI]);
});

/* ── i casi trovati dalla rilettura ── */
const TESTATA = "| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n";

Deno.test("la stessa riga su due giorni: tolta quella proposta, l'altra non si tocca", async () => {
  const due = TESTATA + "| 15/01 15:00 | Prove | Band | Palco | |\n| 16/01 15:00 | Prove | Band | Palco | |";
  await prepara({ conv: due });
  const v = (await vista()).orari.filter((x) => x.titolo === "Prove");
  assertEquals(v.length, 2, JSON.stringify(v));
  const altroGiorno = v.find((x) => x.giorno !== undefined)!;
  const id = await una({ gesto: "ora", orario: altroGiorno.id, ora: "16:00", prima: scegli(altroGiorno, K_ORA) });
  const resta = TESTATA + "| 16/01 15:00 | Prove | Band | Palco | |";
  await scrivi("convocazioni", resta);
  assertEquals((await accetta(id)).corpo.error, "riga_sparita");
  assertEquals(await testo("convocazioni"), resta);
});

Deno.test("un'omonima inserita sopra: la richiesta di prima resta sulla sua riga, anche dopo averne accettata un'altra", async () => {
  await prepara();
  const b = await una(await voceOra("Prova", "17:15"));
  const due = CONV.replace("| 17:00 | Prova", "| 10:00 | Prova | archi | Sala | |\n| 17:00 | Prova");
  await scrivi("convocazioni", due);
  const prima10 = (await vista(E)).orari.find((x) => x.titolo === "Prova" && x.ora === "10:00")!;
  const e = await una({ gesto: "ora", orario: prima10.id, ora: "17:15", prima: scegli(prima10, K_ORA) }, E);
  assertEquals((await accetta(e)).corpo.esito, "salvato");
  assertEquals(await stati(), "in_attesa,accettata");
  const r = await accetta(b);
  assertEquals(r.corpo.esito, "salvato", JSON.stringify(r.corpo));
  assert((await testo("convocazioni")).includes("| 17:15 | Prova | tutti | Palco | |"));
});

Deno.test("due campi contro uno: accettato quello comune, l'altro resta in attesa", async () => {
  await prepara();
  const b = await una(await vocePasto("Cena", { ora: "20:00", persone: 10 }));
  const e = await una(await vocePasto("Cena", { ora: "20:00" }, E), E);
  assertEquals((await accetta(e)).corpo.esito, "salvato");
  const x = (await elenco()).find((y) => y.id === b)!;
  assertEquals([x.stato, x.campi], ["in_attesa", ["persone"]], JSON.stringify(x));
  const r = await accetta(b);
  assertEquals(r.corpo.esito, "salvato", JSON.stringify(r.corpo));
  assert((await testo("pasti")).includes("10"), await testo("pasti"));
});

Deno.test("mentre il proprietario accetta: la nuova richiesta non ritira quella presa, e toglierlo non fa dire «non scritta»", async () => {
  const inviti = await prepara();
  const u = chiama("authenticated", A);
  const vecchia = await una(await voceOra("Prova", "17:15"));
  assert(((await u("prp_prendi", { p_id: vecchia })).data as Rec).ok);
  const nuova = await una(await voceOra("Prova", "18:00"));
  assertEquals(await stati(), "in_attesa,in_attesa");
  assertEquals((await va(A, { azione: "rifiuta", proposta: vecchia })).corpo, { error: "in_corso" });
  await scrivi("convocazioni", CONV.replace("| 17:00 | Prova", "| 17:15 | Prova"));
  assert(((await u("prp_segna", { p_id: vecchia, p_stato: "accettata" })).data as Rec).ok);
  assertEquals(await stati(), "accettata,in_attesa");
  assertEquals((await accetta(nuova)).corpo.esito, "salvato");

  assert(((await u("prp_prendi", { p_id: await una(await voceOra("Scarico", "15:30")) })).data as Rec).ok);
  const presa = await sql(`select id from public.stageplot_proposte where presa_il is not null and stato = 'in_attesa'`);
  await sql(`update public.stageplot_condivisi set stato = 'tolto' where id = '${inviti.b}'`);
  assert(((await u("prp_segna", { p_id: presa, p_stato: "accettata" })).data as Rec).ok);
  assertEquals(await sql(`select stato from public.stageplot_proposte where id = '${presa}'`), "accettata");
});

Deno.test("accettata da sola: la richiesta di un altro resta, anche dopo «Annulla»; il proprietario vede chi ha l'interruttore", async () => {
  const inviti = await prepara(); await accendi(inviti.e);
  const b = await una(await voceOra("Prova", "18:00"));
  assertEquals(esiti(await manda([await voceOra("Prova", "17:15", E)], E)), ["entrata"]);
  assertEquals((await va(A, { azione: "elenco", concerto: P })).corpo.auto, [inviti.e]);
  const x = (await elenco()).find((y) => y.stato === "entrata")!;
  assertEquals((await va(A, { azione: "annulla", proposta: x.id })).corpo.ok, true);
  assertEquals((await elenco()).find((y) => y.id === b)!.stato, "in_attesa");
  assertEquals((await accetta(b)).corpo.esito, "salvato");
});

Deno.test("accettata da sola: le persone di un pasto scritto a parole, e «Annulla» rimette le parole", async () => {
  const inviti = await prepara(); await accendi(inviti.b);
  const r = await manda([await vocePasto("Cena", { persone: 12 })]);
  assertEquals(esiti(r), ["entrata"], JSON.stringify(r.corpo));
  assert((await testo("pasti")).includes("12"), await testo("pasti"));
  const [x] = await elenco();
  assertEquals((await va(A, { azione: "annulla", proposta: x.id })).corpo.ok, true);
  assertEquals(await testi(), [CONV, PASTI]);
});

Deno.test("per la pagina: ogni riga che può proporre, con il posto che ha davanti e nient'altro", async () => {
  await prepara();
  const r = (await va(B, { azione: "mie", concerto: P, righe: true })).corpo, righe = r.righe as Rec[];
  const d = rispostaCollaboratore((await chiama("service_role", null)("cnd_dati", { p_uid: B, p_progetto: P })).data as never, "") as Rec;
  assertEquals(righe.map((x) => [x.sez, x.i, (x.prima as Rec).titolo ?? (x.prima as Rec).nome]).sort(),
    [["orari", 0, "Scarico"], ["orari", 1, "Prova"], ["orari", 2, "Cena"], ["orari", 3, "Concerto"], ["orari", 4, "Smontaggio"], ["pasti", 0, "Cena"], ["pasti", 1, "Pranzo"]].sort());
  for (const x of righe) { const sua = (d[x.sez as string] as Rec[])[x.i as number]; assertEquals(x.sez === "orari" ? sua.cosa : sua.etichetta, (x.prima as Rec).titolo ?? (x.prima as Rec).nome); }
  /* il codice è quello buono per proporre */
  const prova = righe.find((x) => (x.prima as Rec).titolo === "Prova")!;
  assertEquals(esiti(await manda([{ gesto: "ora", orario: prova.riga, ora: "17:15", prima: prova.prima }])), ["mandata"]);
  const pranzo = righe.find((x) => (x.prima as Rec).nome === "Pranzo")!;
  assertEquals(esiti(await manda([{ gesto: "pasto", pasto: pranzo.riga, persone: 20, prima: pranzo.prima }])), ["mandata"]);
  assertEquals((await va(B, { azione: "mie", concerto: P })).corpo.righe, undefined, "senza chiederle non escono");
  assertEquals((await va(C, { azione: "mie", concerto: P, righe: true })).corpo, { error: "solo_lettura" });
  await interruttore("condivisi_proposte", 0);
  assertEquals((await va(B, { azione: "mie", concerto: P, righe: true })).corpo, { error: "spento" });
  /* pasti spenti: nessuna riga dei pasti, e negli orari la cena non c'è */
  await prepara({ parti: ["orari"] });
  const senza = (await va(B, { azione: "mie", concerto: P, righe: true })).corpo.righe as Rec[];
  assert(senza.length > 0 && !senza.some((x) => x.sez === "pasti") && !/cena|pranzo/i.test(JSON.stringify(senza)), JSON.stringify(senza));
});

Deno.test("la pagina del sito può chiamarla: preflight e intestazioni, anche sugli errori", async () => {
  const chiede = (init: RequestInit) => gestisciProposte(new Request("https://x.test/proposte", init), deps(B));
  const o = await chiede({ method: "OPTIONS" });
  assertEquals([o.status, o.headers.get("Access-Control-Allow-Origin")], [200, "https://stageplot.it"]); await o.text();
  for (const h of [{}, { Authorization: "Bearer " + jwt({ sub: B, client_id: "x" }) }] as Record<string, string>[]) {
    const r = await chiede({ method: "POST", headers: h, body: "{}" });
    assertEquals([r.status, r.headers.get("Access-Control-Allow-Origin")], [401, "https://stageplot.it"]); await r.text();
  }
});

Deno.test("«Metti un'altra ora»: si scrive quella del proprietario, e se la riga è cambiata si ferma come «Accetta»", async () => {
  await prepara();
  const id = await una(await voceOra("Cena", "19:30"));
  const altra = (extra: Rec = {}) => va(A, { azione: "altra_ora", proposta: id, ora: "20:00", ...extra });
  assertEquals((await altra({ ora: "25:00" })).stato, 400);
  await scrivi("convocazioni", CONV.replace("| 19:00 | Cena", "| 18:45 | Cena"));
  const no = await altra();
  assertEquals([no.stato, no.corpo.error, (no.corpo.adesso as Rec).ora], [409, "cambiata", "18:45"]);
  assertEquals((await elenco()).map((x) => x.stato), ["in_attesa"], "resta da decidere");
  const si = await altra({ confermo: no.corpo.adesso });
  assertEquals([si.stato, si.corpo.esito], [200, "salvato"], JSON.stringify(si.corpo));
  assert((await testo("convocazioni")).includes("| 20:00 | Cena"));
  const [m] = await mie();
  assertEquals([m.stato, m.altra_ora, (m.voluto as Rec).ora], ["altra_ora", "20:00", "19:30"]);
  assertEquals((await altra()).corpo, { error: "gia_decisa" });
  /* solo il proprietario */
  await prepara(); const sua = await una(await voceOra("Prova", "17:15"));
  for (const u of [B, C, D]) assertEquals((await va(u, { azione: "altra_ora", proposta: sua, ora: "18:00" })).corpo, { error: "non_trovato" });
  assertEquals(await testi(), [CONV, PASTI]);
});

/* con la 0170 (supabase/tests/proposte_schermate/banco.sh) */
const CON_0170 = (await sql("select to_regprocedure('public.prp_vista(uuid)') is not null")) === "t";
Deno.test({ name: "l'elenco dice prima del tocco che cosa risponderebbe «Accetta», e niente di interno esce", ignore: !CON_0170, fn: async () => {
  await prepara();
  const prova = await una(await voceOra("Prova", "17:15")), scarico = await una(await voceOra("Scarico", "14:30")), fine = await una(await voceOra("Smontaggio", "23:30"));
  assertEquals((await elenco()).map((x) => x.ostacolo), [undefined, undefined, undefined]);
  await scrivi("convocazioni", CONV.replace("| 15:00 | Scarico", "| 16:00 | Scarico").replace("\n| da chiarire | Smontaggio | | | |", ""));
  const e: Record<string, Rec> = Object.fromEntries((await elenco()).map((x) => [x.id, x]));
  assertEquals([e[prova].ostacolo, e[scarico].ostacolo, (e[scarico].adesso as Rec).ora, e[fine].ostacolo], [undefined, "cambiata", "16:00", "riga_sparita"]);
  assert(Object.values(e).every((x) => x.interno === undefined && typeof x.riga === "string"), JSON.stringify(e));
  assertEquals((await accetta(scarico, { confermo: e[scarico].adesso })).corpo.esito, "salvato", "il valore mostrato basta per confermare");
} });
Deno.test({ name: "«Metti un'altra ora»: chi ritira mentre si scrive non cancella ciò che è scritto, e legge l'ora messa", ignore: !CON_0170, fn: async () => {
  await prepara(); const id = await una(await voceOra("Prova", "17:15")), mio = chiama("authenticated", A); let ritiro: unknown = null;
  const come = () => async (fn: string, args: Rec) => { const r = await mio(fn, args); if (fn === "spazio_modifica" || fn === "prp_segna" && args.p_stato === "in_attesa") ritiro = (await va(B, { azione: "ritira", proposta: id })).corpo; return r; };
  const r = await gestisciProposte(new Request("https://x.test/proposte", { method: "POST", headers: { Authorization: "Bearer " + jwt({ sub: A }) }, body: JSON.stringify({ azione: "altra_ora", proposta: id, ora: "18:00" }) }), { ...deps(A), come });
  assertEquals([((await r.json()) as Rec).esito, ritiro === null], ["salvato", false]); assert((await testo("convocazioni")).includes("| 18:00 | Prova"));
  const [m] = await mie(); assertEquals([m.stato, m.altra_ora], ["altra_ora", "18:00"]);
} });

Deno.test({ name: "una proposta su una riga che non c'è più dice in quale scheda sta", ignore: !CON_0170, fn: async () => {
  await prepara(); await una(await voceOra("Scarico", "15:30")); await una(await vocePasto("Pranzo", { persone: 20 })); await scrivi("convocazioni", CONV.replace("Scarico", "Carico"));
  assertEquals((await mie()).map((x) => [x.nome, x.sez, (x.prima as Rec).titolo]).sort(), [["Pranzo", "pasti", undefined], ["Scarico", "orari", undefined]]);
} });

Deno.test("le persone già cambiate da una sua modifica: la stessa rimandata risponde «era già così»", async () => {
  await prepara(); const v = await vocePasto("Cena", { persone: 12 }), x = await accetta(await una(v));
  assertEquals(x.stato, 200, JSON.stringify(x.corpo)); assert((await testi())[1].includes("12 persone")); assertEquals(esiti(await manda([v])), ["gia_cosi"]);
});

Deno.test("«era già così» vale per la riga che aveva davanti, non per un'omonima messa sopra con proprio quell'ora", async () => {
  await prepara(); const v = await voceOra("Prova", "16:00"); await scrivi("convocazioni", CONV.replace("| 17:00 | Prova", "| 16:00 | Prova | | Retro | |\n| 17:00 | Prova"));
  const r = await manda([v]); assertEquals(esiti(r), ["cambiato"], JSON.stringify(r.corpo));
});

Deno.test({ name: "il ruolo che legge chi è invitato vale solo se le proposte sono accese per il proprietario", ignore: !CON_0170, fn: async () => {
  await prepara(); const inv = await invita(D, "propone", ["orari"], P, "invitato"); await sql(`update auth.users set email_confirmed_at = now() where id = '${D}'`);
  const ruoli = async () => { const di = async (u: string, k: string) => (((await chiama("authenticated", u)("cnd_miei", {})).data as Rec)[k] as Rec[]).filter((x) => k === "inviti" || x.id === P).map((x) => x.livello).join();
    return [((await chiama("service_role", null)("cnd_dati", { p_uid: B, p_progetto: P })).data as Rec).livello, await di(B, "concerti"), await di(D, "inviti"), await di(C, "concerti")]; };
  assertEquals(await ruoli(), ["propone", "propone", "propone", "guarda"]);
  await interruttore("condivisi_proposte", 0); assertEquals(await ruoli(), ["guarda", "guarda", "guarda", "guarda"], "spento: com'era senza le proposte");
  await interruttore("condivisi_proposte", 2); assertEquals((await ruoli())[1], "guarda", "a 2 il proprietario non è di prova");
  await sql(`insert into public.stageplot_condivisi_prova (user_id) values ('${A}')`); assertEquals(await ruoli(), ["propone", "propone", "propone", "guarda"], "a 2 conta il proprietario, non l'invitato");
  assertEquals(await sql(`select livello from public.stageplot_condivisi where id = '${inv}'`), "propone");
} });

Deno.test({ name: "«Va bene» su una entrata da sola: non si mostra più, e vale solo per il proprietario e solo per quelle", ignore: !CON_0170, fn: async () => {
  const inviti = await prepara(); await accendi(inviti.b);
  assertEquals(esiti(await manda([await voceOra("Prova", "17:15")])), ["entrata"]);
  const attesa = await una(await voceOra("Scarico", "15:30", E), E), [id] = (await elenco()).filter((x) => x.stato === "entrata").map((x) => x.id);
  for (const u of [B, C, D]) assertEquals((await va(u, { azione: "vista", proposta: id })).corpo, { error: "non_trovato" });
  assertEquals((await va(A, { azione: "vista", proposta: attesa })).corpo, { error: "non_trovato" });
  assertEquals((await va(A, { azione: "vista", proposta: id })).corpo, { ok: true });
  assertEquals((await elenco()).map((x) => x.id), [attesa]);
  assertEquals((await mie()).map((x) => x.stato), ["entrata"], "chi l'ha mandata non perde niente");
  await interruttore("condivisi_proposte", 0);
  assertEquals((await va(A, { azione: "vista", proposta: id })).corpo, { error: "spento" });
} });

Deno.test("due giorni uguali nello stesso invio: sono due richieste, restano tutte e due", async () => {
  await prepara({ conv: TESTATA + "| 15/01 15:00 | Prove | Band | Palco | |\n| 16/01 15:00 | Prove | Band | Palco | |" });
  const voci = (await vista()).orari.filter((x) => x.titolo === "Prove").map((x) => ({ gesto: "ora", orario: x.id, ora: "16:00", prima: scegli(x, K_ORA) }));
  assertEquals(esiti(await manda(voci)), ["mandata", "mandata"]);
  assertEquals(await stati(), "in_attesa,in_attesa");
});

Deno.test("due righe che il collaboratore vede uguali, in due invii: nessuna cancella l'altra", async () => {
  await prepara({ conv: TESTATA + "| 15:00 | Arrivo | Coro | Teatro | |\n| 15:00 | Arrivo | Band | Teatro | |" });
  const [uno, due] = (await vista()).orari.filter((x) => x.titolo === "Arrivo").map((x) => ({ gesto: "ora", orario: x.id, ora: "15:30", prima: scegli(x, K_ORA) }));
  await una(uno); await una(due);
  assertEquals(await stati(), "in_attesa,in_attesa");
});

Deno.test("il proprietario cambia il luogo fra due invii della stessa persona: vale l'ultima", async () => {
  await prepara();
  await una(await voceOra("Prova", "16:00"));
  await scrivi("convocazioni", CONV.replace("| tutti | Palco |", "| tutti | Sala grande |"));
  await una(await voceOra("Prova", "18:00"));
  assertEquals(await stati(), "ritirata:sostituita,in_attesa");
});

Deno.test("una riga di pasto senza riga collegata (negli orari ha parole coperte) non blocca l'elenco né le altre, e si cambia sul sito", async () => {
  await prepara({ conv: CONV.replace("| 19:00 | Cena | | | |", "| 19:00 | Cena compensi | Ugo | Cassa | |") });
  const riga = (await vista()).orari.find((x) => x.tipo === "pasto" && x.titolo === "Cena") as Rec;
  assert(riga, "serve la riga del pasto negli orari: " + JSON.stringify((await vista()).orari));
  const m = await manda([{ gesto: "ora", orario: riga.id, ora: "19:45", prima: scegli(riga, K_ORA) }, await voceOra("Prova", "17:15")]);
  assertEquals([m.stato, esiti(m)], [200, ["mandata", "mandata"]], JSON.stringify(m.corpo));
  const [cena, prova] = (m.corpo.voci as Rec[]).map((v) => v.id as string);
  assertEquals(await sql(`select string_agg(id::text, ',') from public.stageplot_proposte where base is null`), cena);
  assertEquals((await elenco()).length, 2);
  assertEquals((await accetta(prova)).corpo.esito, "salvato");
  const r = await accetta(cena);
  assertEquals([r.stato, r.corpo], [422, { error: "sul_sito" }]);
});

Deno.test("la parte già decisa di una richiesta a due campi resta visibile a chi l'ha chiesta", async () => {
  await prepara();
  await una(await vocePasto("Cena", { ora: "20:00", persone: 10 }));
  await accetta(await una(await vocePasto("Cena", { ora: "20:30" }, E), E));
  assertEquals((await mie()).map((x) => [x.stato, x.campi]).sort(), [["chiusa", ["ora"]], ["in_attesa", ["persone"]]]);
});

Deno.test("omonima aggiunta e nota scritta sulla riga proposta: si chiede conferma, non «sparita»", async () => {
  await prepara();
  const id = await una(await voceOra("Prova", "17:15"));
  await scrivi("convocazioni", CONV.replace("| 17:00 | Prova | tutti | Palco | |", "| 10:00 | Prova | archi | Sala | |\n| 17:00 | Prova | tutti | Palco | puntuali |"));
  const r = await accetta(id);
  assertEquals([r.stato, r.corpo.error], [409, "cambiata"], JSON.stringify(r.corpo));
  assertEquals((await accetta(id, { confermo: r.corpo.adesso })).corpo.esito, "salvato");
  assert((await testo("convocazioni")).includes("| 17:15 | Prova | tutti | Palco | puntuali |"));
});
