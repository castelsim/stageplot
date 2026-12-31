// La porta di `app-scrivi` sopra il Postgres di banco.sh, con le funzioni SQL vere. Persone e luoghi inventati.
import { assert, assertEquals } from "jsr:@std/assert@1";
import { gestisciAppScrivi, type ScriviDeps } from "../../functions/_shared/app-scrittura-porta.ts";
import { concertoMio } from "../../functions/_shared/app-lettura.ts";

type Rec = Record<string, unknown>;
const N = Deno.env.get("N")!;
const A = "00000000-0000-0000-0000-00000000000a", B = "00000000-0000-0000-0000-00000000000b";
const b64 = (x: unknown) => btoa(JSON.stringify(x)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const jwt = (x: Rec) => `${b64({ alg: "HS256" })}.${b64(x)}.firma`;

async function psql(sql: string): Promise<{ out: string; err: string; ok: boolean }> {
  const p = new Deno.Command("docker", { args: ["exec", "-i", N, "psql", "-U", "postgres", "-tA", "-q", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose"], stdin: "piped", stdout: "piped", stderr: "piped" }).spawn();
  const w = p.stdin.getWriter(); await w.write(new TextEncoder().encode(sql)); await w.close();
  const r = await p.output(), t = (x: Uint8Array) => new TextDecoder().decode(x).trim();
  return { out: t(r.stdout), err: t(r.stderr), ok: r.success };
}
async function sql(q: string): Promise<string> { const r = await psql(q); assert(r.ok, r.err); return r.out; }
const lit = (v: unknown) => v === null || v === undefined ? "null" : typeof v === "number" ? String(v) : `$q$${typeof v === "object" ? JSON.stringify(v) : v}$q$`;
/** come PostgREST: il ruolo e chi è, poi la funzione coi nomi dei parametri */
const chiama = (ruolo: "authenticated" | "service_role", uid: string | null, claim: Rec = {}) => async (fn: string, args: Rec) => {
  if (fn === "landing_throttle_hit") return { data: 1, error: null };
  const r = await psql(`begin; set local role ${ruolo}; set local request.jwt.claim.sub = '${uid ?? ""}'; set local request.jwt.claims = '${JSON.stringify(uid ? { sub: uid, ...claim } : claim)}';
    select public.${fn}(${Object.entries(args).map(([k, v]) => `${k} => ${lit(v)}`).join(", ")}); commit;`);
  if (!r.ok) return { data: null, error: { code: /ERROR:\s+([0-9A-Z]{5}):/.exec(r.err)?.[1] ?? r.err } };
  return { data: JSON.parse(r.out), error: null };
};
const registro: string[] = [];
const deps = (uid = A): ScriviDeps => ({
  utente: () => Promise.resolve(uid), adesso: () => new Date("2027-01-14T09:18:00Z"), log: (m) => registro.push(m),
  acceso: async () => (await sql("begin; set local role service_role; select coalesce((select valore from public.mcp_impostazioni where chiave = 'app_scrittura'), 0); commit;")) === "1",
  servizio: chiama("service_role", null), come: () => chiama("authenticated", uid),
});
const va = async (corpo: Rec, uid = A) => {
  const r = await gestisciAppScrivi(new Request("https://x.test/app-scrivi", { method: "POST", headers: { Authorization: "Bearer " + jwt({ sub: uid }) }, body: JSON.stringify(corpo) }), deps(uid));
  return { stato: r.status, corpo: await r.json() as Rec };
};

const P = "20000000-0000-0000-0000-000000000001";
const CONV = ["| Ora | Cosa | Chi | Dove | Nota |", "|---|---|---|---|---|", "| 11:00 | Scarico | Service 345 123 4567 | Retro | a \\| b |", "|16:30 (TBC)|Prova generale|tutti|Palco| |",
  "| 19:00 | Cena | | | |", "| 21:00 | Concerto | | | |", "| da chiarire | Smontaggio | | | da chiarire |", "| 00:30 | Ritorno | | | |"].join("\n");
const PASTI = "Cena: 19:00, 8 persone, se ne occupa il teatro\nPranzo: 12:30 al bar di fronte, 14 persone";

const testo = async (s: string) => await sql(`select testo from public.stageplot_scheda_sezioni where project_id = '${P}' and sezione = '${s}'`);
const testi = async () => [await testo("convocazioni"), await testo("pasti")];
async function vista() {
  const d = (await chiama("service_role", null)("app_leggi_per", { p_uid: A, p_dal: "2027-01-14", p_al: "2027-01-14", p_solo: P })).data as { concerti: Rec[] };
  return concertoMio(d.concerti[0], "", "2027-01-14") as { orari: Rec[]; pasti: Rec[]; aspettano: Rec[] };
}
const scegli = (r: Rec, k: string[]) => Object.fromEntries(k.flatMap((x) => r[x] === undefined ? [] : [[x, r[x]]]));
const K_ORA = ["titolo", "ora", "quando", "dettaglio", "nota"], K_PASTO = ["nome", "ora", "persone", "fornitore", "testo"];
async function ora(titolo: string, nuova: string, uid = A) {
  const r = (await vista()).orari.find((x) => x.titolo === titolo)!;
  assert(r, "riga non trovata: " + titolo);
  return va({ concerto: P, gesto: "ora", orario: r.id, ora: nuova, prima: scegli(r, K_ORA) }, uid);
}
const annulla = (r: { corpo: Rec }) => va({ concerto: P, gesto: "annulla", annulla: r.corpo.annulla });
const orariAccesi = (v: number) => sql(`update public.mcp_impostazioni set valore = ${v} where chiave = 'spazi_orari'`);

async function prepara(conv = CONV, pasti = PASTI) {
  await sql(`insert into auth.users (id) values ('${A}'), ('${B}') on conflict do nothing;
    insert into public.mcp_impostazioni (chiave, valore) values ('spazi', 1), ('spazi_orari', 1), ('app_scrittura', 1) on conflict (chiave) do update set valore = excluded.valore;
    delete from public.stageplot_projects where id = '${P}';
    insert into public.stageplot_projects (id, user_id, title, data) values ('${P}', '${A}', 'Prova', '{"evDate":"2027-01-16","evTime":"21:00","items":[]}');`);
  const u = chiama("authenticated", A);
  await u("scheda_leggi", { p_id: P });   // apre la scheda, come il sito
  for (const [s, t] of [["convocazioni", conv], ["pasti", pasti]]) {
    const v = Number(await sql(`select versione from public.stageplot_scheda_sezioni where project_id = '${P}' and sezione = '${s}'`));
    const r = await u("scheda_aggiorna", { p_id: P, p_sezione: s, p_testo: t, p_versione: v });
    assert((r.data as Rec)?.ok, JSON.stringify(r));
  }
  assertEquals(await testi(), [conv, pasti]);
}
const cambiate = (a: string, b: string) => b.split("\n").filter((r, i) => r !== a.split("\n")[i]);

Deno.test("un'ora: cambia solo quella cella, resta nello storico con fonte «app», «Annulla» rimette il testo identico", async () => {
  await prepara();
  const r = await ora("Scarico", "11:15"); assertEquals([r.stato, r.corpo.esito], [200, "salvato"], JSON.stringify(r));
  const [c, p] = await testi();
  assertEquals([cambiate(CONV, c), p], [["| 11:15 | Scarico | Service 345 123 4567 | Retro | a \\| b |"], PASTI]);
  assertEquals(await sql(`select fonte || '/' || tipo from public.stageplot_scheda_storico where project_id = '${P}' order by revisione desc limit 1`), "app/scrittura");
  assertEquals((await annulla(r)).stato, 200); assertEquals(await testi(), [CONV, PASTI]);
});

Deno.test("la cena in due posti: si scrivono insieme e tornano insieme", async () => {
  await prepara();
  const r = await ora("Cena", "19:30"); assertEquals([r.stato, r.corpo.esito, r.corpo.rimasta], [200, "salvato", undefined], JSON.stringify(r));
  const [c, p] = await testi();
  assert(c.includes("19:30") && p.includes("Cena: 19:30"), c + p); assertEquals(cambiate(PASTI, p).length, 1);
  assertEquals((await annulla(r)).stato, 200); assertEquals(await testi(), [CONV, PASTI]);
});

Deno.test("senza ora, «(TBC)», dopo mezzanotte: si scrive l'ora giusta e si torna identici", async () => {
  for (const [titolo, nuova, attesa] of [["Smontaggio", "23:30", "| 23:30 | Smontaggio | | | |"], ["Prova generale", "16:45", "|16:45|Prova generale|tutti|Palco| |"], ["Ritorno", "01:00", "| 01:00 | Ritorno | | | |"]]) {
    await prepara();
    const prima = (await vista()).orari.find((x) => x.titolo === titolo)!;
    const r = await ora(titolo, nuova); assertEquals([r.stato, r.corpo.esito], [200, "salvato"], titolo + JSON.stringify(r));
    const dopo = (await vista()).orari.find((x) => x.titolo === titolo)!;
    assertEquals(dopo.ora, nuova, titolo);
    /* il giorno si legge a Roma: in UTC le 00:30 sono ancora la sera prima */
    const giorno = (x: unknown) => new Date(String(x)).toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" });
    if (prima.istante) assertEquals(giorno(dopo.istante), giorno(prima.istante), "cambiato di giorno: " + titolo);
    if (titolo === "Ritorno") assertEquals(giorno(dopo.istante), "2027-01-17", "resta dopo mezzanotte");
    assertEquals(cambiate(CONV, await testo("convocazioni")).map((x) => x.replace(/\s+/g, "")), [attesa.replace(/\s+/g, "")], titolo);
    assertEquals((await annulla(r)).stato, 200); assertEquals(await testi(), [CONV, PASTI], titolo);
  }
});

Deno.test("riga già cambiata una volta: «Annulla» torna al valore di prima, non a quello di origine", async () => {
  await prepara();
  await ora("Scarico", "11:15"); const dopoUno = await testi();
  const r = await ora("Scarico", "11:45"); assertEquals(r.stato, 200);
  assertEquals((await annulla(r)).stato, 200); assertEquals(await testi(), dopoUno);
});

Deno.test("cambiato dal sito nel frattempo: 409 col valore di adesso, e l'«Annulla» vecchio non scrive", async () => {
  await prepara();
  const vecchia = (await vista()).orari.find((x) => x.titolo === "Scarico")!;
  const mio = await ora("Scarico", "11:15");
  await ora("Scarico", "12:00");   // il sito
  const adesso = await testi();
  const r = await va({ concerto: P, gesto: "ora", orario: vecchia.id, ora: "11:30", prima: scegli(vecchia, K_ORA) });
  assertEquals([r.stato, (r.corpo.adesso as Rec).ora], [409, "12:00"]);
  assertEquals((await annulla(mio)).stato, 409);
  assertEquals(await testi(), adesso);
});

Deno.test("doppio tocco: il secondo non scrive", async () => {
  await prepara();
  const vecchia = (await vista()).orari.find((x) => x.titolo === "Scarico")!, corpo = { concerto: P, gesto: "ora", orario: vecchia.id, ora: "11:15", prima: scegli(vecchia, K_ORA) };
  const [a, b] = await Promise.all([va(corpo), va(corpo)]);
  assert([a.corpo.esito, b.corpo.esito].includes("salvato"), JSON.stringify([a, b]));
  const c = await va(corpo); assertEquals(c.corpo, { ok: true, esito: "gia_cosi" });
  assertEquals(cambiate(CONV, await testo("convocazioni")).length, 1);
});

Deno.test("correggi il pasto e scelta fra due ore", async () => {
  await prepara();
  const cena = (await vista()).pasti.find((x) => x.nome === "Cena")!;
  const r = await va({ concerto: P, gesto: "pasto", pasto: cena.id, persone: 12, fornitore: "il ristorante", prima: scegli(cena, K_PASTO) });
  assertEquals([r.stato, r.corpo.esito], [200, "salvato"], JSON.stringify(r));
  const dopo = (await vista()).pasti.find((x) => x.nome === "Cena")!;
  assertEquals([dopo.persone, dopo.fornitore, dopo.ora], [12, "il ristorante", "19:00"]);
  assertEquals((await annulla(r)).stato, 200); assertEquals(await testi(), [CONV, PASTI]);

  const u = chiama("authenticated", A), v = Number(await sql(`select versione from public.stageplot_scheda_sezioni where project_id = '${P}' and sezione = 'pasti'`));
  await u("scheda_aggiorna", { p_id: P, p_sezione: "pasti", p_testo: PASTI.replace("19:00", "19:30"), p_versione: v });
  const due = await testi(), x = (await vista()).pasti.find((y) => y.nome === "Cena")!;
  const s = await va({ concerto: P, gesto: "scegli", pasto: x.id, ora: "19:00", prima: { nome: "Cena", oraOrari: "19:00", oraPasti: "19:30", testo: x.testo } });
  assertEquals([s.stato, s.corpo.esito], [200, "salvato"], JSON.stringify(s));
  assertEquals((await vista()).aspettano.filter((y) => y.cosa === "dueOre"), []);
  assertEquals((await annulla(s)).stato, 200); assertEquals(await testi(), due);
});

Deno.test("un pasto a parole che non si divide in campi: si cambia sul sito, niente scritture", async () => {
  await prepara();
  const pranzo = (await vista()).pasti.find((x) => x.nome === "Pranzo")!;
  const r = await va({ concerto: P, gesto: "ora", pasto: pranzo.id, ora: "13:00", prima: scegli(pranzo, K_PASTO) });
  assertEquals([r.stato, r.corpo.error], [422, "sul_sito"], JSON.stringify(r));
  assertEquals(await testi(), [CONV, PASTI]);
});

Deno.test("chi non è il titolare, gli interruttori, il token di un'app esterna", async () => {
  await prepara();
  const id = (await vista()).orari.find((x) => x.titolo === "Scarico")!, corpo = { concerto: P, gesto: "ora", orario: id.id, ora: "11:15", prima: scegli(id, K_ORA) };
  const altro = await va(corpo, B); assertEquals([altro.stato, altro.corpo.error], [403, "solo_titolare"]);
  /* anche chiamando direttamente la porta del sito, un altro non passa */
  assertEquals(((await chiama("authenticated", B)("spazio_modifica", { p_id: P, p_spazio: "orari", p_operazioni: [{ op: "com_era", id: "o3" }], p_versione: 1 })).data as Rec).ok, false);
  assertEquals((await chiama("authenticated", A, { client_id: "app-finta" })("spazio_modifica", { p_id: P, p_spazio: "orari", p_operazioni: [{ op: "com_era", id: "o3" }], p_versione: 1 })).error?.code, "PT403");
  await orariAccesi(0); assertEquals((await va(corpo)).corpo.error, "spento");
  await orariAccesi(2); assertEquals((await va(corpo)).corpo.error, "spento", "solo prova, e l'account non è fra quelli");
  await sql(`update public.mcp_impostazioni set valore = 0 where chiave = 'app_scrittura'`); await orariAccesi(1);
  assertEquals((await va(corpo)).corpo.error, "spento");
  assertEquals(await testi(), [CONV, PASTI]);
  await sql(`update public.mcp_impostazioni set valore = 1 where chiave = 'app_scrittura'`); await orariAccesi(2);
  await sql(`insert into public.sp_orari_prova values ('${A}') on conflict do nothing`);
  assertEquals((await va(corpo)).corpo.esito, "salvato", "l'account di prova scrive");
  await sql(`delete from public.sp_orari_prova`); await orariAccesi(1);
  assertEquals(registro, []);
});

/* ── «Annulla» su righe già toccate: dove è offerto, rimette TUTTO com'era (testo e campi). Dove non può, non si offre ── */
const CAMPI = ["ora", "quando", "fine", "nota", "stato", "detto_da", "detto_il", "chiesto_a", "chiesto_il", "quale", "quanti", "se_ne_occupa", "testo"];
const voci = async () => ((await chiama("authenticated", A)("spazio_leggi", { p_id: P, p_spazio: "orari" })).data as { versione: number; voci: Rec[] });
const foto = async () => ({ testi: await testi(), voci: (await voci()).voci.map((v) => scegli(v, CAMPI)) });
const SOLO = "| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n| 11:00 | Scarico | | | |";

type Caso = { nome: string; pasti?: string; prima: [string, Rec][]; gesto: ["orario" | "pasto", string, Rec]; offerto?: boolean };
const cena = (testo: string) => ({ pasti: testo });
const CASI: Caso[] = [
  { nome: "ora già cambiata", prima: [["Scarico", { ora: "11:10" }]], gesto: ["orario", "Scarico", { ora: "11:30" }], offerto: true },
  { nome: "confermata, con chi l'ha detto", prima: [["Scarico", { stato: "confermato", detto_da: "Ada Prova" }]], gesto: ["orario", "Scarico", { ora: "11:30" }], offerto: true },
  { nome: "fascia", prima: [["Scarico", { ora: "11:00", fine: "12:00" }]], gesto: ["orario", "Scarico", { ora: "11:30" }] },
  { nome: "fascia (TBC)", prima: [["Scarico", { quando: "15:00-16:00 (TBC)" }]], gesto: ["orario", "Scarico", { ora: "15:15" }] },
  { nome: "parole al posto dell'ora", prima: [["Scarico", { quando: "dopo la prova" }]], gesto: ["orario", "Scarico", { ora: "11:30" }] },
  { nome: "da chiarire in nota", prima: [["Smontaggio", { nota: "da chiarire col teatro" }]], gesto: ["orario", "Smontaggio", { ora: "23:30" }] },
  { nome: "domanda su un orario", prima: [["Scarico", { chiesto_a: "service" }]], gesto: ["orario", "Scarico", { ora: "11:30" }], offerto: false },
  { nome: "pasto senza ora, metto l'ora", ...cena("Cena: 40 persone"), prima: [["Cena", { quale: "Cena", quanti: "41", nota: null }]], gesto: ["pasto", "Cena", { ora: "20:00" }], offerto: true },
  { nome: "pasto senza ora, ora e persone", ...cena("Cena: 40 persone"), prima: [["Cena", { quale: "Cena", quanti: "41", nota: null }]], gesto: ["pasto", "Cena", { ora: "20:00", persone: 45 }] },
  { nome: "pasto senza ora, solo persone", ...cena("Cena: 40 persone"), prima: [["Cena", { quale: "Cena", quanti: "41", nota: null }]], gesto: ["pasto", "Cena", { persone: 45 }] },
  { nome: "pasto con domanda", ...cena("Cena: 20:00, 40 persone"), prima: [["Cena", { quale: "Cena", ora: "20:00", quanti: "40", nota: null, chiesto_a: "teatro" }]], gesto: ["pasto", "Cena", { fornitore: "Bar Prova" }], offerto: false },
  { nome: "pasto che non serve", ...cena("Cena: 20:00, 40 persone"), prima: [["Cena", { quale: "Cena", ora: "20:00", quanti: "40", nota: null, stato: "non_serve" }]], gesto: ["pasto", "Cena", { ora: "20:30" }], offerto: false },
  { nome: "pasto confermato", ...cena("Cena: 20:00, 40 persone"), prima: [["Cena", { quale: "Cena", ora: "20:00", quanti: "40", nota: null, stato: "confermato", detto_da: "Ada Prova" }]], gesto: ["pasto", "Cena", { ora: "20:30", persone: 41 }], offerto: true },
  { nome: "pasto a parole confermato", ...cena("Cena: 20:00, alla mensa"), prima: [["Cena", { stato: "confermato" }]], gesto: ["pasto", "Cena", { fornitore: "Bar Prova" }] },
  { nome: "cena in due posti già cambiata", pasti: PASTI, prima: [["Cena", { ora: "19:15" }]], gesto: ["orario", "Cena", { ora: "19:30" }] },
];

Deno.test("«Annulla» su righe già toccate: dove è offerto rimette testo e campi identici", async () => {
  const guai: string[] = [], esiti: string[] = [];
  for (const k of CASI) {
    await prepara(k.pasti === undefined || k.pasti === PASTI ? CONV : SOLO, k.pasti ?? PASTI);
    for (const [parola, campi] of k.prima) {
      const v = await voci(), mie = v.voci.filter((x) => String(x.testo).includes(parola) && (k.gesto[0] === "pasto" ? x.tipo === "pasto" : x.tipo === "orario"));
      const r = await chiama("authenticated", A)("spazio_modifica", { p_id: P, p_spazio: "orari", p_operazioni: [{ op: "cambia", id: mie[0]?.id, campi }], p_versione: v.versione });
      if ((r.data as Rec)?.ok !== true) guai.push(`${k.nome}: preparazione rifiutata ${JSON.stringify(r)}`);
    }
    const [dove, nome, voluto] = k.gesto, w = await vista(), riga = (dove === "pasto" ? w.pasti : w.orari).find((x) => (x.nome ?? x.titolo) === nome)!;
    const era = await foto();
    const r = await va({ concerto: P, gesto: dove === "pasto" ? "pasto" : "ora", ...(dove === "pasto" ? { pasto: riga.id } : { orario: riga.id }), ...voluto, prima: scegli(riga, dove === "pasto" ? K_PASTO : K_ORA) });
    const offerto = !!r.corpo.annulla;
    esiti.push(`${k.nome}: ${r.stato} ${r.corpo.esito ?? r.corpo.error}${r.stato === 200 ? offerto ? " con annulla" : " senza annulla" : ""}`);
    if (k.offerto !== undefined && k.offerto !== offerto) guai.push(`${k.nome}: annulla atteso ${k.offerto}, ${JSON.stringify(r.corpo)}`);
    if (r.stato !== 200) { if (JSON.stringify(await foto()) !== JSON.stringify(era)) guai.push(k.nome + ": rifiutata ma ha scritto"); continue; }
    if (!offerto) continue;
    const a = await annulla(r), dopo = await foto();
    if (a.stato !== 200) guai.push(`${k.nome}: offerto e poi rifiutato ${JSON.stringify(a.corpo)} ← ${JSON.stringify(r.corpo.annulla)}`);
    else if (JSON.stringify(dopo) !== JSON.stringify(era)) guai.push(`${k.nome}: non torna com'era\nera  ${JSON.stringify(era)}\ndopo ${JSON.stringify(dopo)}\nblocco ${JSON.stringify(r.corpo.annulla)}`);
  }
  console.log(esiti.join("\n"));
  assertEquals(guai, []);
});

