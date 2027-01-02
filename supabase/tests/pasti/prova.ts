// Un pasto per alcune persone (0168): la porta di `proposte` sopra la SQL vera, e le due pulizie del nome (SQL e filtro). Persone e luoghi inventati.
import { assert, assertEquals } from "jsr:@std/assert@1";
import { gestisciProposte, type ProposteDeps } from "../../functions/_shared/proposte-porta.ts";
import { nomePasto, rispostaCollaboratore } from "../../functions/_shared/condivisi.ts";
import { concertoCondiviso } from "../../functions/_shared/app-lettura.ts";

type Rec = Record<string, unknown>;
const N = Deno.env.get("N")!;
const U = (x: string) => `00000000-0000-0000-0000-0000000000${x}`;
const A = U("1a"), B = U("1b");   // proprietario, collaboratore
const P = "30000000-0000-0000-0000-000000000001";
const b64 = (x: unknown) => btoa(JSON.stringify(x)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");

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
const deps = (uid: string): ProposteDeps => ({ utente: () => Promise.resolve(uid), log: () => {}, servizio: chiama("service_role", null), come: () => chiama("authenticated", uid) });
async function va(uid: string, corpo: Rec) {
  const r = await gestisciProposte(new Request("https://x.test/proposte", { method: "POST", headers: { Authorization: `Bearer ${b64({ alg: "HS256" })}.${b64({ sub: uid })}.firma` }, body: JSON.stringify(corpo) }), deps(uid));
  return { stato: r.status, corpo: await r.json() as Rec };
}
const CONV = ["| Ora | Cosa | Chi | Dove | Nota |", "|---|---|---|---|---|", "| 12:30 | Pranzo | | Trattoria Girasole | |", "| 17:00 | Prova | | | |", "| 19:00 | Cena | | | |"].join("\n");
const PASTI = "Pranzo: 12:30, Trattoria Girasole, 5 persone\nCena: 19:00, 8 persone, se ne occupa il teatro";
const testo = (s: string) => sql(`select testo from public.stageplot_scheda_sezioni where project_id = '${P}' and sezione = '${s}'`);
const interruttore = (chiave: string, v: number) => sql(`insert into public.mcp_impostazioni (chiave, valore) values ('${chiave}', ${v}) on conflict (chiave) do update set valore = excluded.valore`);
const proprietario = (fn: string, args: Rec) => chiama("authenticated", A)(fn, args);
async function prepara() {
  await sql(`insert into auth.users (id, email, email_confirmed_at) values ('${A}', '1a@esempio.test', now()), ('${B}', '1b@esempio.test', now()) on conflict do nothing`);
  for (const k of ["spazi", "spazi_orari", "condivisi", "condivisi_proposte", "condivisi_pasti"]) await interruttore(k, 1);
  await sql(`delete from public.stageplot_projects where id = '${P}'; insert into public.stageplot_projects (id, user_id, title, data) values ('${P}', '${A}', 'Note d''inverno', '{"evDate":"2027-01-16","evTime":"21:00","items":[]}')`);
  await proprietario("scheda_leggi", { p_id: P });
  for (const [s, t] of [["convocazioni", CONV], ["pasti", PASTI]]) {
    const v = Number(await sql(`select versione from public.stageplot_scheda_sezioni where project_id = '${P}' and sezione = '${s}'`));
    const r = await proprietario("scheda_aggiorna", { p_id: P, p_sezione: s, p_testo: t, p_versione: v });
    assert((r.data as Rec)?.ok, JSON.stringify(r));
  }
  return await sql(`insert into public.stageplot_condivisi (project_id, email, user_id, livello, parti, stato) values ('${P}', '1b@esempio.test', '${B}', 'propone', '{orari,pasti}', 'attivo') returning id`);
}
/** ciò che il collaboratore ha davanti, con la stessa strada di `app-leggi` */
async function vista() {
  const r = await chiama("service_role", null)("cnd_dati", { p_uid: B, p_progetto: P });
  assert(r.data, JSON.stringify(r.error));
  return concertoCondiviso(rispostaCollaboratore(r.data as never, "") as Rec, P, "") as { orari: Rec[]; pasti: Rec[] };
}
const segna = async (condiviso: string, nome: string, vede: boolean) => assert(((await proprietario("cnd_pasto_vede", { p_invito: condiviso, p_nome: nome, p_vede: vede })).data as Rec).ok);
const scegli = (r: Rec, k: string[]) => Object.fromEntries(k.flatMap((x) => r[x] === undefined ? [] : [[x, r[x]]]));
const mie = async () => (await va(B, { azione: "mie", concerto: P })).corpo.proposte as Rec[];

Deno.test("il nome di un pasto si pulisce allo stesso modo in SQL e nel filtro", async () => {
  const casi = ["Cena", "CENA · 8", "La cena", "Pausa pranzo", "Cena 17/01", "Cena 17/01/2027 · 12", "**Merenda**", "Cena di gala", "Caffè & Brioche", "È l'ora del rinfresco!", "Cena2", "il  pranzo   al  sacco",
    "Città — Spuntino", "cena·3", "La la cena", "Pausa", "· 4", "Colazione (hotel)", "PRANZO/CENA", "Cena 3", "Cena\u00a0\u00b7\u00a08", "Cena\u202f\u00b7 8", "La\u00a0cena"];
  for (const c of casi) assertEquals(await sql(`select public.cnd_pasto_nome($q$${c}$q$)`), nomePasto(c), c);
  for (const [dato, atteso] of [["2027-01-17", "17/01"], ["17/1", "17/01"], ["Cena 3/02", "03/02"], ["domani", ""], ["Cena 8", ""]]) assertEquals(await sql(`select coalesce(public.cnd_pasto_giorno('${dato}'), '')`), atteso, dato);
});

Deno.test("su «solo dove è segnato» si propone solo sul pasto segnato; tolto il segno, delle proprie proposte resta lo stato", async () => {
  const b = await prepara();
  const cenaPrima = (await vista()).pasti.find((x) => x.nome === "Cena")!, rigaCena = (await vista()).orari.find((x) => x.titolo === "Cena")!;
  assert((await proprietario("cnd_pasti_solo", { p_invito: b, p_solo: true })).data);
  assertEquals((await vista()).pasti, []);
  assertEquals((await vista()).orari.map((x) => x.titolo), ["Prova"]);

  /* con i codici presi quando vedeva tutto non si arriva a un pasto che non vede più */
  const voci = [{ gesto: "ora", orario: rigaCena.id, ora: "19:30", prima: scegli(rigaCena, ["titolo", "ora", "quando", "dettaglio", "nota"]) },
    { gesto: "pasto", pasto: cenaPrima.id, persone: 9, prima: scegli(cenaPrima, ["nome", "ora", "persone", "fornitore", "testo"]) }];
  const no = await va(B, { azione: "manda", concerto: P, voci });
  assert(!(no.corpo.voci as Rec[] | undefined)?.some((v) => v.esito === "mandata"), JSON.stringify(no.corpo));
  assert(!JSON.stringify(no.corpo).match(/Trattoria|se ne occupa/i), JSON.stringify(no.corpo));
  assertEquals(await sql(`select count(*) from public.stageplot_proposte where project_id = '${P}'`), "0");

  await segna(b, "Cena", true);
  const riga = (await vista()).orari.find((x) => x.titolo === "Cena")!;
  assertEquals((await vista()).pasti.map((x) => x.nome), ["Cena"]);
  const si = await va(B, { azione: "manda", concerto: P, voci: [{ gesto: "ora", orario: riga.id, ora: "19:30", prima: scegli(riga, ["titolo", "ora", "quando", "dettaglio", "nota"]) }] });
  assertEquals((si.corpo.voci as Rec[]).map((v) => v.esito), ["mandata"], JSON.stringify(si.corpo));
  assertEquals((await mie()).map((v) => [v.stato, v.nome]), [["in_attesa", "Cena"]]);

  await segna(b, "Cena", false);
  const dopo = await mie();
  assertEquals(Object.keys(dopo[0]).sort(), ["creata_il", "id", "stato"]);
  assert(!JSON.stringify(dopo).includes('"19:30"'), JSON.stringify(dopo));   // fra virgolette: «19:» da solo c'è anche nell'ora in cui gira la prova
  /* al proprietario resta intera, e accettarla scrive nella scheda come prima */
  const [x] = (await va(A, { azione: "elenco", concerto: P })).corpo.proposte as Rec[];
  assertEquals([x.stato, x.nome], ["in_attesa", "Cena"]);
  const r = await va(A, { azione: "accetta", proposta: x.id });
  assertEquals([r.stato, r.corpo.esito], [200, "salvato"], JSON.stringify(r.corpo));
  assert((await testo("pasti")).includes("Cena: 19:30"), await testo("pasti"));
  assertEquals((await vista()).pasti, []);
});
