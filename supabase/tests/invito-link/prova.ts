// La porta di `condiviso-link` sopra il Postgres di banco.sh, con le funzioni SQL vere, e poi la porta del collaboratore (`condiviso-leggi`) per chi è entrato. Persone inventate.
import { assert, assertEquals, assertMatch } from "jsr:@std/assert@1";
import { gestisciLink } from "../../functions/_shared/condivisi-link.ts";
import { gestisciCondiviso } from "../../functions/_shared/condivisi-porta.ts";

type Rec = Record<string, unknown>;
const N = Deno.env.get("N")!;
const U = (x: string) => `00000000-0000-0000-0000-000000000c${x}`;
const A = U("11"), B = U("22"), C = U("33"), X = U("77");
const P = "40000000-0000-0000-0000-000000000c08";
const b64 = (x: unknown) => btoa(JSON.stringify(x)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const jwt = (x: Rec) => `${b64({ alg: "HS256" })}.${b64(x)}.firma`;

async function psql(sql: string): Promise<{ out: string; err: string; ok: boolean }> {
  const p = new Deno.Command("docker", { args: ["exec", "-i", N, "psql", "-U", "postgres", "-tA", "-q", "-v", "ON_ERROR_STOP=1"], stdin: "piped", stdout: "piped", stderr: "piped" }).spawn();
  const w = p.stdin.getWriter(); await w.write(new TextEncoder().encode(sql)); await w.close();
  const r = await p.output(), t = (x: Uint8Array) => new TextDecoder().decode(x).trim();
  return { out: t(r.stdout), err: t(r.stderr), ok: r.success };
}
async function sql(q: string): Promise<string> { const r = await psql(q); assert(r.ok, r.err); return r.out; }
const lit = (v: unknown): string => v === null || v === undefined ? "null" : typeof v === "number" || typeof v === "boolean" ? String(v)
  : Array.isArray(v) ? `array[${v.map(lit).join(",")}]::text[]` : `$q$${typeof v === "object" ? JSON.stringify(v) : v}$q$`;
/** come PostgREST con la chiave di servizio: il ruolo, poi la funzione coi nomi dei parametri; i contatori non si provano qui */
const rpc = async (fn: string, args: Rec) => {
  if (fn === "landing_throttle_hit") return { data: 1, error: null };
  const r = await psql(`begin; set local role service_role; select public.${fn}(${Object.entries(args).map(([k, v]) => `${k} => ${lit(v)}`).join(", ")}); commit;`);
  if (!r.ok) return { data: null, error: { message: r.err } };
  return { data: r.out ? JSON.parse(r.out) : null, error: null };
};
const chiedi = (uid: string | null, corpo: Rec) => new Request("https://x.test/f", { method: "POST", headers: uid ? { Authorization: "Bearer " + jwt({ sub: uid }) } : {}, body: JSON.stringify(corpo) });
const link = async (uid: string | null, corpo: Rec, chiave = "chiave-del-banco") => {
  const r = await gestisciLink(chiedi(uid, corpo), { utente: () => Promise.resolve(uid), rpc, chiave, ip: "203.0.113.9", salt: "sale", log: (m) => console.log(m) });
  return [r.status, await r.json()] as [number, Rec];
};
const leggi = async (uid: string, corpo: Rec) => {
  const r = await gestisciCondiviso(chiedi(uid, corpo), { utente: () => Promise.resolve(uid), rpc });
  return [r.status, await r.json()] as [number, Rec];
};

Deno.test("il giro intero sopra il database vero: crea, copia, guarda, accetta, legge; e solo ciò che è stato scelto", async () => {
  await sql(`insert into auth.users (id, email, email_confirmed_at) values ('${X}', 'nuovo@esempio.test', now()) on conflict do nothing;
    insert into public.stageplot_projects (id, user_id, title, data) values ('${P}', '${A}', 'Serata del giro', '{"_doc":1,"active":"V1","variants":[{"id":"V1","name":"Versione 1","state":{"evDate":"2027-05-10","evTime":"21:00","luogo":"Teatro Prova","items":[]}}]}');
    insert into public.stageplot_schede (project_id, user_id, revisione) values ('${P}', '${A}', 1);
    insert into public.stageplot_scheda_sezioni (project_id, sezione, user_id, testo) values ('${P}', 'convocazioni', '${A}', '| 15:00 | Prova | Band | | |'), ('${P}', 'logistica', '${A}', 'Parcheggio: SOLOTITOLARE')`);
  const [s1, creato] = await link(A, { azione: "crea", concerto: P, parti: ["orari"], nome: "Nina" });
  assertEquals([s1, creato.ok], [200, true], JSON.stringify(creato));
  const codice = String(creato.link).split("#")[1];
  assertMatch(codice, /^[A-Za-z0-9_-]{22}$/);
  assertEquals(await sql(`select count(*) from public.stageplot_condivisi where to_jsonb(stageplot_condivisi)::text like '%${codice}%'`), "0", "il codice non è da nessuna parte nel database");
  assertEquals((await link(A, { azione: "copia", invito: creato.id }, "chiave-nuova"))[1], { ok: false, errore: "da_rifare" }, "chiave cambiata: si rifà l'invito");
  const [, copiato] = await link(A, { azione: "copia", invito: creato.id });
  assertEquals([copiato.link, copiato.nome, copiato.parti], [creato.link, "Nina", ["orari"]]);
  assertEquals((await link(null, { azione: "guarda", codice }))[1], { ok: true, stato: "aperto", parti: ["orari"] });
  assertEquals((await leggi(X, { progetto: P }))[0], 404, "prima di accettare non si legge");
  assertEquals((await link(X, { azione: "accetta", codice }))[1], { ok: true, progetto: P });
  const [s2, dati] = await leggi(X, { progetto: P });
  assertEquals([s2, dati.parti], [200, ["orari"]], JSON.stringify(dati));
  assert(JSON.stringify(dati).includes("Prova") && !JSON.stringify(dati).includes("SOLOTITOLARE") && !JSON.stringify(dati).includes("Nina"), "solo gli orari, e mai il nome dato dal titolare");
  const [, miei] = await leggi(X, { miei: true });
  assertEquals((miei.concerti as Rec[]).map((c) => c.id), [P]);
  assertEquals((await link(C, { azione: "accetta", codice }))[1], { ok: false, errore: "usato" });
  assertEquals((await link(B, { azione: "guarda", codice }))[1], { ok: true, stato: "usato" });
});
