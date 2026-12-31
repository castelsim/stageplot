// Mutazioni della composizione e della porta: ognuna toglie UNA difesa e le prove Deno devono diventare rosse. Uso: node supabase/tests/app-lettura/mutazioni-lettura.mjs
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const RADICE = new URL("../../../", import.meta.url).pathname, L = "app-lettura.ts", P = "app-lettura-porta.ts";
const MUTA = [
  ["organico al collaboratore", L, "organico: [], contatti: [], note: [], collaboratori: []", "organico: [{ id: \"x\", parte: \"Voce\" }], contatti: [], note: [], collaboratori: []"],
  ["stimata al collaboratore", L, "st = o.mio && senzaOra", "st = senzaOra"],
  ["pasti senza la parte", L, "pasti: vede(\"pasti\") ? G.pasti : []", "pasti: [{ id: \"p\", nome: \"Cena\" }]"],
  ["logistica senza la parte", L, "logistica: vede(\"logistica\") ? voci(lista(r.logistica)) : []", "logistica: [{ id: \"l\", nome: \"Scarico\", valore: \"x\" }]"],
  ["telefono negli orari", L, "=> txt(x).replace(TELEFONO", "=> txt(x).replace(/$^/g"],
  ["dopo mezzanotte", L, "r.dopo ? sommaGiorni(giorno, 1) : giorno", "giorno"],
  ["codice con l'ora", L, "idO((giorno === iso ? \"\" : giorno + \" \") + cosa)", "idO(r.ora + cosa)"],
  ["data da chiarire", L, "if (ev.data_da_chiarire === true || !/^\\d{4}-\\d\\d-\\d\\d$/.test(iso)) return null;", ""],
  ["segno con la scadenza", L, "concerti.map(({ scade: _s, ...c }) => c)", "concerti"],
  ["passati in attesa", L, "aspettano: iso < oggi ? [] : G.aspettano", "aspettano: G.aspettano"],
  ["campo in più", L, "id, mio: true, titolo:", "id, mio: true, email: \"x\", titolo:"],
  ["token OAuth", P, "if (oauth) return oauth;", ""],
  ["senza token", P, "if (!jwt) return json({ error: \"non_autenticato\" }, 401);", ""],
  ["utente dalla richiesta", P, "deps.rpc(\"app_leggi_per\", { p_uid: uid,", "deps.rpc(\"app_leggi_per\", { p_uid: q.p_uid ?? uid,"],
  ["limite", P, "if (colpi.data > APP_LETTURE_ORA)", "if (false)"],
  ["contatore muto", P, "if (colpi.error || typeof colpi.data !== \"number\")", "if (false)"],
  ["guasto come vuoto", P, "if (propri.error || !eRec(propri.data) || propri.data.ok !== true) return riprova(\"propri\", propri.error);", "if (!eRec(propri.data)) return nonTrovato();"],
  ["condiviso rotto taciuto", P, "log(\"app-leggi, condiviso: \" + codice(e.error)); incompleto = true; continue;", "continue;"],
  ["filtro saltato", P, "const r = rispostaCollaboratore(e.data as DatiGrezzi, \"\")", "const r = { ...rispostaCollaboratore(e.data as DatiGrezzi, \"\"), parti: [\"palco\", \"orari\", \"pasti\", \"logistica\"], pasti: [{ etichetta: \"Cena\", testo: \"19:30\" }] } as Rec"],
  ["come di un altro", P, "p_come: null", "p_come: q.come ?? uid"],
  ["messaggio nei registri", P, "e instanceof Error ? e.name", "e instanceof Error ? e.message"],
  ["corpo troppo grande", P, "if (corpo.troppoGrande) return nonTrovato();", ""],
  ["copia per strada", P, "private, no-store, max-age=0", "public, max-age=60"],
  ["dettaglio di una riga coperta", L, "dettaglio: coperta ? undefined : pieno(chiaro)", "dettaglio: pieno(chiaro)"],
  ["nota di una riga coperta", L, "nota: coperta ? undefined : o.mio", "nota: o.mio"],
  ["segno «coperta» spostato di una riga", L, "? i + 2 : -1", "? i + 3 : -1"],
  ["telefono nella nota", L, "senzaTelefono(x.nota)", "String(x.nota)"],
  ["palco senza la parte", L, "vede(\"palco\") && eRec(r.palco)", "eRec(r.palco)"],
  ["corpo interrotto come vuoto", P, "if (corpo.interrotto) return riprova(\"corpo a metà\");", ""],
  ["data discorde come certa", P, "x.data_da_chiarire !== true && x.data >= dal", "x.data >= dal"],
  ["messaggio di Postgres nei registri", P, "e.code || \"senza codice\"", "(e as { message?: string }).message || e.code || \"senza codice\""],
];

const prova = (cartella) => spawnSync("deno", ["test", "--no-check", "--lock=" + join(RADICE, "deno.lock"), "--frozen", "--allow-read", "supabase/functions/_shared/app-lettura.test.ts", "supabase/functions/_shared/app-lettura-porta.test.ts"], { cwd: cartella, encoding: "utf8" });
const T = mkdtempSync(join(tmpdir(), "app-mut-")); let rotte = 0;
try {
  cpSync(join(RADICE, "supabase/functions/_shared"), join(T, "supabase/functions/_shared"), { recursive: true });
  const base = prova(T); if (base.status !== 0) { console.error(base.stdout.slice(-2000) + base.stderr.slice(-2000)); throw new Error("base ROSSA: le mutazioni non dicono niente"); }
  for (const [nome, file, a, b] of MUTA) {
    const p = join(T, "supabase/functions/_shared", file), s = readFileSync(p, "utf8");
    if (s.split(a).length !== 2) { console.log(`${nome}: MUTAZIONE NON APPLICABILE`); rotte++; continue; }
    writeFileSync(p, s.replace(a, () => b)); const r = prova(T); writeFileSync(p, s);
    if (r.status === 0) { console.log(`${nome}: VERDE (la mutazione NON è stata vista)`); rotte++; } else if (!/AssertionError/.test(r.stdout + r.stderr)) { console.log(`${nome}: rosso ma non per una prova`); rotte++; } else console.log(`${nome}: rosso, come deve`);
  }
} finally { rmSync(T, { recursive: true, force: true }); }
console.log(rotte ? `${rotte} da guardare` : `MUTAZIONI_LETTURA_OK ${MUTA.length} su ${MUTA.length}`); process.exit(rotte ? 1 : 0);
