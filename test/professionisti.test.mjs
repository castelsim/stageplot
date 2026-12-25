/* «Professionisti in zona», lotto 2: la pagina «Mettiti in elenco». Regole pure (src/valida.js, ruoli.js, comuni.js, api.js) e
   forma della pagina e dell'editor. Nessun database, nessuna rete, nomi di fantasia. La prova nel browser (due passi del telefono,
   nessuno scorrimento) e la RLS con Supabase locale stanno altrove (orchestre/test/rls-pro.test.mjs, Playwright nella PR). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const req = createRequire(import.meta.url);
const R = req("../professionisti/src/ruoli.js");
const V = req("../professionisti/src/valida.js");
const C = req("../professionisti/src/comuni.js");
const A = req("../professionisti/src/api.js");
const leggi = (p) => readFileSync(join(root, p), "utf8");
const sql97 = leggi("supabase/migrations/0097_pro_profili.sql");
const sql105 = leggi("supabase/migrations/0105_pro_raccolta.sql");

/* una scheda valida e completa; `x` sovrascrive */
const buona = (x = {}) => ({ ...V.vuota(), nome: "Prova Uno", ruoli: ["fonico_sala"], comune: "990001", raggio: 100, maggiorenne: true, consenso: true, ...x });

test("pro-ui 1: gli elenchi chiusi sono gli stessi dei vincoli del database (ruoli, generi, raggi) e di Orchestre (strumenti)", () => {
  const arr = (nome) => (sql97.match(new RegExp(nome + " *<@ *array\\[([^\\]]+)\\]"))[1].match(/'([a-z_]+)'/g) || []).map((s) => s.slice(1, -1));
  assert.deepEqual(R.RUOLI.map((r) => r[0]), arr("ruoli"), "ruoli = pro_ruoli_chk");
  assert.deepEqual(R.GENERI.map((r) => r[0]), arr("generi"), "generi = pro_generi_chk");
  assert.deepEqual(R.RAGGI.map((r) => r[0]).filter((x) => x != null), (sql97.match(/raggio_km in \(([^)]+)\)/)[1]).split(",").map(Number), "raggi = pro_raggio_chk");
  const s42 = leggi("supabase/migrations/0042_orc_catalogs.sql");
  const orc = (s42.match(/insert into public\.orc_instruments[\s\S]*?on conflict/)[0].match(/^ \('([a-z_]+)','([^']+)'/gm) || []).map((l) => l.match(/\('([a-z_]+)','([^']+)'/).slice(1));
  assert.equal(orc.length, 51, "gli strumenti di Orchestre nella 0042");
  assert.deepEqual(R.STRUMENTI, orc, "strumenti = orc_instruments (codice e nome)");
  assert.ok(R.RUOLI.length === 12 && R.GENERI.length === 10);
  /* niente parole da intermediazione (PROGETTO § 2.7) nei nomi che l'utente legge */
  for (const [, n] of [...R.RUOLI, ...R.GENERI]) assert.ok(!/offert|candidat|curricul|assunz/i.test(n), n);
});

test("pro-ui 2: la descrizione e il nome rifiutano email e numeri di telefono, come i vincoli del database", () => {
  for (const d of ["scrivimi a nico@esempio.invalid", "chiama 333 1234567", "tel. +39 0423 123456", "anni 2019 2024", "2019-2024 teatri"]) {
    assert.ok(V.valida(buona({ descrizione: d })).errori.descrizione, "da rifiutare: " + d);
  }
  assert.equal(V.valida(buona({ descrizione: "Fonico dal 2019 al 2024, 12 anni tra teatri e piazze." })).errori.descrizione, undefined, "«dal 2019 al 2024» passa");
  assert.ok(V.valida(buona({ nome: "Nico nico@esempio.invalid" })).errori.nome, "email nel nome");
  assert.ok(V.valida(buona({ nome: "3331234567" })).errori.nome, "telefono nel nome");
  assert.ok(V.valida(buona({ nome: "A" })).errori.nome, "nome troppo corto");
  assert.ok(V.valida(buona({ nome: "x".repeat(61) })).errori.nome, "nome troppo lungo");
  assert.ok(V.valida(buona({ descrizione: "x".repeat(281) })).errori.descrizione, "281 caratteri");
  assert.equal(V.valida(buona({ descrizione: "x".repeat(280) })).errori.descrizione, undefined, "280 passano");
});

test("pro-ui 3: ruoli da 1 a 3; strumento solo con «Musicista», generi solo con «DJ»; elenchi chiusi", () => {
  assert.ok(V.valida(buona({ ruoli: [] })).errori.ruoli, "nessun ruolo");
  assert.ok(V.valida(buona({ ruoli: ["luci", "video", "rigger", "dj"] })).errori.ruoli, "quattro ruoli");
  assert.ok(V.valida(buona({ ruoli: ["sviluppatore"] })).errori.ruoli, "ruolo fuori elenco");
  assert.ok(V.valida(buona({ ruoli: ["luci", "luci"] })).errori.ruoli, "ruolo ripetuto");
  assert.ok(V.valida(buona({ ruoli: ["musicista"], strumenti: [] })).errori.strumenti, "musicista senza strumento");
  assert.equal(V.valida(buona({ ruoli: ["musicista"], strumenti: ["violino", "viola"] })).ok, true);
  assert.ok(V.valida(buona({ ruoli: ["musicista"], strumenti: ["violino", "viola", "oboe", "flauto"] })).errori.strumenti, "quattro strumenti");
  assert.ok(V.valida(buona({ ruoli: ["luci"], strumenti: ["violino"] })).errori.strumenti, "strumento senza «Musicista»");
  assert.ok(V.valida(buona({ ruoli: ["luci"], generi: ["latino"] })).errori.generi, "genere senza «DJ»");
  assert.equal(V.valida(buona({ ruoli: ["dj"], generi: ["latino", "house_elettronica"] })).ok, true);
  assert.ok(V.valida(buona({ ruoli: ["dj"], generi: ["latino", "revival", "liscio", "lounge"] })).errori.generi, "quattro generi");
  /* togliere «Musicista» fa sparire gli strumenti (ripulisci), così il database non rifiuta una scheda che l'utente non vede */
  assert.deepEqual(V.ripulisci(buona({ ruoli: ["luci"], strumenti: ["violino"], generi: ["latino"] })).strumenti, []);
  assert.deepEqual(V.ripulisci(buona({ ruoli: ["luci"], strumenti: ["violino"], generi: ["latino"] })).generi, []);
});

test("pro-ui 4: comune, raggio e sito: serve un comune scelto, un raggio dell'elenco, un sito https", () => {
  assert.ok(V.valida(buona({ comune: "" })).errori.comune, "comune vuoto");
  assert.ok(V.valida(buona({ comune: "Castelfranco" })).errori.comune, "comune a parole: serve il codice scelto dall'elenco");
  assert.ok(V.valida(buona({ raggio: 77 })).errori.raggio, "raggio fuori elenco");
  assert.equal(V.valida(buona({ raggio: null })).ok, true, "tutta Italia");
  assert.ok(V.valida(buona({ link: "http://esempio.invalid" })).errori.link, "http non basta");
  assert.ok(V.valida(buona({ link: "https://esempio.invalid/a b" })).errori.link, "spazi");
  assert.ok(V.valida(buona({ link: 'https://esempio.invalid/a"onmouseover="x' })).errori.link, "virgolette");
  assert.equal(V.valida(buona({ link: "https://esempio.invalid/pagina?q=1" })).ok, true);
  assert.equal(R.RAGGIO_DI_SERIE, 100);
});

test("sito: niente numeri né chat (wa.me, t.me, tel:, 7 cifre o più); i siti e le pagine social normali passano", () => {
  const MSG = "Metti un sito o una pagina social, non un numero di telefono o una chat.";
  for (const l of ["https://wa.me/390000000000", "https://WA.ME/prova", "https://www.wa.me/x", "https://t.me/prova", "http://t.me/prova", "t.me/prova", "wa.me/1",
    "tel:+390000000000", "TEL:0000000", "https://esempio.invalid/0000000", "https://esempio.invalid/?tel=000-0000-000", "https://x.invalid/ciao+00.00.00.00"]) {
    assert.equal(V.valida(buona({ link: l })).errori.link, MSG, "rifiutato: " + l);
  }
  for (const l of ["https://esempio.invalid", "https://www.instagram.com/prova_musica", "https://facebook.com/prova.live", "https://esempio.invalid/anno2019",
    "https://esempio.invalid/p?q=123456", "https://swa.me/x", "https://esempio.invalid/wa.me", "https://esempio.invalid/t.me/x", "https://tme.invalid/x"]) {
    assert.equal(V.valida(buona({ link: l })).ok, true, "accettato: " + l);
  }
  assert.equal(V.valida(buona({ link: "http://esempio.invalid" })).errori.link, "Scrivi un indirizzo che inizia con https://", "il messaggio sul https resta");
  /* il database applica la stessa regola (0109): wa.me, t.me e 7 cifre nel vincolo del link */
  const sql = readFileSync(new URL("../supabase/migrations/0109_pro_link_no_contatti.sql", import.meta.url), "utf8");
  assert.ok(/pro_link_chk/.test(sql) && /wa\\\.me\|t\\\.me/.test(sql) && /\{6,\}/.test(sql) && /https:\/\//.test(sql), "la migrazione 0109 porta le stesse tre regole");
});

test("pro-ui 5: «Pubblica» è spento senza le due caselle (separate, vuote di serie) e senza dati validi", () => {
  assert.equal(V.vuota().maggiorenne, false); assert.equal(V.vuota().consenso, false);
  assert.equal(V.puoPubblicare(buona()), true, "tutto in regola");
  assert.equal(V.puoPubblicare(buona({ maggiorenne: false })), false, "manca «ho almeno 18 anni»");
  assert.equal(V.puoPubblicare(buona({ consenso: false })), false, "manca il consenso");
  assert.equal(V.puoPubblicare(buona({ maggiorenne: "true" })), false, "solo true vero");
  assert.equal(V.puoPubblicare(buona({ nome: "" })), false, "dati non validi");
});

test("pro-ui 6: la riga salvata ha solo le colonne scrivibili e porta maggiorenne e versione del consenso; roundtrip con daRiga", () => {
  const f = buona({ ruoli: ["musicista", "dj"], strumenti: ["violino"], generi: ["latino"], descrizione: " Due righe. ", link: " https://esempio.invalid " });
  const riga = V.aRiga(f);
  assert.deepEqual(Object.keys(riga).sort(), ["comune_istat", "consenso_versione", "descrizione", "generi", "in_pausa", "link", "maggiorenne", "nome_mostrato", "raggio_km", "ruoli", "strumenti"].sort());
  assert.equal(riga.maggiorenne, true); assert.equal(riga.consenso_versione, R.CONSENSO_VERSIONE);
  assert.equal(riga.descrizione, "Due righe."); assert.equal(riga.link, "https://esempio.invalid");
  assert.equal(V.aRiga(buona({ link: "  " })).link, null, "sito vuoto = null");
  /* le colonne che il database NON lascia scrivere non partono mai */
  for (const k of ["user_id", "scheda_id", "consenso_il", "creato_il", "aggiornato_il"]) assert.ok(!(k in riga), k);
  const g = V.daRiga({ ...riga, consenso_versione: R.CONSENSO_VERSIONE });
  assert.deepEqual([g.nome, g.ruoli, g.strumenti, g.generi, g.comune, g.raggio], [f.nome, f.ruoli, f.strumenti, f.generi, f.comune, f.raggio]);
  assert.equal(g.maggiorenne && g.consenso, true, "stessa versione: le caselle restano");
  const h = V.daRiga({ ...riga, consenso_versione: "2026-11-vecchia" });
  assert.equal(h.maggiorenne || h.consenso, false, "versione cambiata: si riaccettano");
  assert.equal(V.vuota().raggio, 100);
});

test("pro-ui 7: l'anteprima mostra ESATTAMENTE i dati della scheda, niente di più (e niente email, consenso, pausa)", () => {
  const c = { nome: "Castelfranco Veneto", prov: "TV" };
  const f = buona({ nome: "Marta Prova", ruoli: ["fonico_sala", "musicista", "dj"], strumenti: ["violino"], generi: ["latino"], descrizione: "Dodici anni tra teatri e piazze.", link: "https://esempio.invalid", raggio: 50, inPausa: true });
  const p = V.anteprima(f, c);
  assert.deepEqual(Object.keys(p).sort(), ["descrizione", "generi", "iniziali", "link", "luogo", "nome", "raggio", "raggioNome", "ruoli", "strumenti"].sort(), "campi esatti");
  assert.equal(p.nome, "Marta Prova"); assert.equal(p.iniziali, "MP"); assert.equal(p.luogo, "Castelfranco Veneto (TV)");
  assert.equal(p.raggio, "si sposta fino a 50 km");
  assert.deepEqual(p.ruoli, ["Fonico di sala (FOH)", "Musicista", "DJ"]); assert.deepEqual(p.strumenti, ["Violino"]); assert.deepEqual(p.generi, ["Latino"]);
  assert.equal(p.descrizione, "Dodici anni tra teatri e piazze."); assert.equal(p.link, "https://esempio.invalid");
  assert.equal(V.anteprima(buona({ raggio: null }), c).raggio, "si sposta in tutta Italia");
  /* l'anteprima di chi toglie «Musicista» non mostra più lo strumento: è ciò che esce davvero (aRiga lo ripulisce allo stesso modo) */
  const g = buona({ ruoli: ["luci"], strumenti: ["violino"] });
  assert.deepEqual(V.anteprima(g, c).strumenti, []); assert.deepEqual(V.aRiga(g).strumenti, []);
  assert.equal(V.iniziali("nico"), "N"); assert.equal(V.iniziali("  "), "?");
});

test("pro-ui 8: la riga di stato dice in una frase cosa succede", () => {
  const c = { nome: "Cassola", prov: "VI" };
  assert.equal(V.rigaStato(buona(), c, false), "Non sei ancora in elenco");
  assert.equal(V.rigaStato(buona({ ruoli: ["luci", "video"], raggio: 100 }), c, true), "Scheda attiva · visibile agli utenti registrati · Cassola, 100 km · 2 ruoli");
  assert.equal(V.rigaStato(buona({ raggio: null }), c, true), "Scheda attiva · visibile agli utenti registrati · Cassola, tutta Italia · 1 ruolo");
  assert.match(V.rigaStato(buona({ inPausa: true }), c, true), /^Scheda in pausa · non compari/);
});

test("pro-ui 9: i comuni si cercano senza maiuscole, accenti e apostrofi; sotto 2 caratteri niente elenco", () => {
  const ind = C.indice([["024116", "Castelfranco Veneto", "TV", "Veneto", 45.67, 11.93], ["024113", "Cassola", "VI", "Veneto", 45.74, 11.78], ["040012", "Forlì", "FC", "Emilia-Romagna", 44.2, 12.0],
    ["023091", "Sant'Anna d'Alfaedo", "VR", "Veneto", 45.6, 10.9], ["099999", "Villa Castelfranco", "ZZ", "Regione di Prova", 40, 12]]);
  assert.equal(C.norma("Forlì"), "forli"); assert.equal(C.norma("Sant'Anna d'Alfaedo"), "sant anna d alfaedo");
  assert.equal(C.cerca(ind, "forli")[0].nome, "Forlì");
  assert.equal(C.cerca(ind, "FORLÌ")[0].nome, "Forlì");
  assert.deepEqual(C.cerca(ind, "cas").map((c) => c.nome), ["Cassola", "Castelfranco Veneto", "Villa Castelfranco"], "prima chi inizia con il testo (per lunghezza), poi chi lo contiene a inizio parola");
  assert.equal(C.cerca(ind, "castelfranco")[0].nome, "Castelfranco Veneto");
  assert.ok(C.cerca(ind, "castelfranco").some((c) => c.nome === "Villa Castelfranco"), "dopo, chi lo contiene a inizio parola");
  assert.equal(C.cerca(ind, "anna")[0].nome, "Sant'Anna d'Alfaedo", "a inizio parola anche con l'apostrofo");
  assert.deepEqual(C.cerca(ind, "c"), [], "un carattere: niente"); assert.deepEqual(C.cerca(ind, "zzzz"), []);
  assert.equal(C.cerca(ind, "ca", 1).length, 1, "al massimo `max`");
  assert.equal(C.etichetta(ind.perIstat["024113"]), "Cassola (VI)");
  /* il file vero: 7.894 righe e i comuni di casa */
  const vero = C.indice(JSON.parse(leggi("professionisti/comuni.json")));
  assert.equal(vero.lista.length, 7894);
  assert.equal(C.cerca(vero, "castelfranco veneto")[0].prov, "TV");
});

/* ── api: «Togli la scheda» CANCELLA la riga; la configurazione si legge da pro_stato() */
function clienteFinto(righe = [{ user_id: "11111111-1111-4111-8111-111111111111" }]) {
  const log = [];
  const catena = (tab) => {
    const q = { tab, ops: [] };
    const m = new Proxy(q, { get: (t, k) => {
      if (k === "then") return (ok) => ok({ data: righe, error: null });
      return (...a) => { log.push([tab, String(k), ...a]); return m; };
    } });
    return m;
  };
  return { log, cl: { from: catena, rpc: (fn, args) => { log.push(["rpc", fn, args]); return Promise.resolve({ data: { ok: true, raccolta: true, aperta: false, schede: null }, error: null }); } } };
}
test("pro-ui 10: «Togli la scheda» cancella la riga (delete), non la nasconde (niente in_pausa, niente update)", async () => {
  const { log, cl } = clienteFinto();
  globalThis.BGLAccesso = { cliente: () => Promise.resolve(cl) };
  const api = A.crea({ api: "http://x.invalid", anon: "x" });
  await api.togli("11111111-1111-4111-8111-111111111111");
  const ops = log.map((l) => l.slice(0, 2).join("."));
  assert.ok(ops.includes("pro_profili.delete"), "delete: " + ops);
  assert.ok(!ops.some((o) => /update|insert|upsert/.test(o)), "nessun update/insert: " + ops);
  assert.deepEqual(log.find((l) => l[1] === "eq").slice(2), ["user_id", "11111111-1111-4111-8111-111111111111"], "solo la propria riga");
  const st = await api.stato();
  assert.deepEqual(st, { ok: true, raccolta: true, ricerca: false, schede: null });
  delete globalThis.BGLAccesso;
});

test("pro-ui 10b: «Togli» con 0 righe cancellate è un ERRORE (la scheda non è sparita), mai «tolta»", async () => {
  for (const righe of [[], null]) {
    const { cl } = clienteFinto(righe);
    globalThis.BGLAccesso = { cliente: () => Promise.resolve(cl) };
    const api = A.crea({ api: "http://x.invalid", anon: "x" });
    await assert.rejects(() => api.togli("11111111-1111-4111-8111-111111111111"), (e) => /togli_0/.test(JSON.stringify(e)), "righe=" + JSON.stringify(righe));
  }
  assert.match(A.messaggioErrore({ message: "togli_0" }), /non risulta tolta/);
  delete globalThis.BGLAccesso;
});

test("pro-ui 11: l'esito di pro_stato() è letto con prudenza: qualunque cosa strana = raccolta chiusa", () => {
  assert.deepEqual(A.leggiStato(null), { ok: false, raccolta: false, ricerca: false });
  assert.equal(A.leggiStato({ ok: true }).raccolta, false, "chiave assente = chiusa");
  assert.equal(A.leggiStato({ ok: true, raccolta: "true" }).raccolta, false, "solo true vero");
  assert.equal(A.leggiStato({ ok: false, errore: "non_autenticato", raccolta: true }).raccolta, false);
  assert.equal(A.leggiStato({ ok: true, raccolta: true, aperta: true, schede: 12 }).schede, 12);
  assert.match(A.messaggioErrore({ message: "raccolta_chiusa" }), /non è ancora aperta/);
  assert.match(A.messaggioErrore({ code: "23514", message: "pro_descrizione_chk" }), /descrizione/);
});

test("pro-ui 12: la raccolta è SPENTA di serie (colonna falsa, trigger in creazione, pro_stato la dice) e si accende solo con una migrazione", () => {
  assert.match(sql105, /add column if not exists raccolta_aperta boolean not null default false/);
  assert.match(sql105, /before insert on public\.pro_profili/);
  assert.match(sql105, /raise exception 'raccolta_chiusa'/);
  assert.match(sql105, /'raccolta', coalesce\(c\.raccolta_aperta, false\) or uid = any\(coalesce\(c\.anteprima/);
  assert.ok(!/update public\.pro_config|insert into public\.pro_config/.test(sql105.replace(/--[^\n]*/g, "")), "la migrazione non accende nulla");
  assert.ok(!/(before|after) (update|delete)/.test(sql105), "modificare e cancellare la propria scheda resta sempre possibile");
  assert.match(sql105, /revoke all on function public\.pro_raccolta_per\(uuid\) from public, anon, authenticated/);
});

test("pro-ui 13: la pagina è noindex, fuori dalla sitemap, con attribuzione dei dati e titolare; nessun innerHTML", () => {
  const html = leggi("professionisti/index.html");
  assert.match(html, /<meta name="robots" content="noindex,nofollow">/);
  assert.ok(!/professionisti/.test(leggi("sitemap.xml")), "fuori dalla sitemap");
  assert.ok(!/professionisti/.test(leggi("robots.txt")) || /Disallow: \/professionisti/.test(leggi("robots.txt")));
  assert.match(html, /geonames\.org/); assert.match(html, /istat\.it/); assert.match(html, /CC BY 4\.0/);
  assert.match(html, /Titolare: Simone Castellan/);
  assert.match(html, /in preparazione/i, "le regole dell'elenco sono «in preparazione», non ancora in privacy/termini");
  assert.match(html, /Content-Security-Policy/); assert.match(html, /connect-src 'self' https:\/\/vsodplqkuvnsdiikvmjb\.supabase\.co/);
  assert.ok(!/<form[\s>]/i.test(html), "nessun form che invii altrove");
  for (const f of ["pagina", "api", "comuni", "valida", "ruoli"]) {
    const js = leggi("professionisti/src/" + f + ".js").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");   /* senza commenti */
    assert.ok(!/innerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/.test(js), f + ": niente HTML dinamico");
    assert.ok(!/localStorage|sessionStorage/.test(js), f + ": niente storage (nessuna chiave nuova da classificare)");
  }
  for (const f of ["privacy/index.html", "termini/index.html"]) assert.ok(!/Elenco dei professionisti/.test(leggi(f)), f + ": i testi legali stanno in bozza fuori dal repo, non in pagina (PR delle pagine legali)");
});

test("pro-ui 14: la pagina mostra il modulo solo con la raccolta aperta; con la raccolta chiusa solo la spiegazione e «apriamo presto»", () => {
  const js = leggi("professionisti/src/pagina.js").replace(/\/\*[\s\S]*?\*\//g, "");   /* senza commenti: conta il codice */
  assert.match(js, /if \(!S\.stato\.raccolta\) return S\.mia \? statoSoloTogli\(\) : statoSpento\(false\)/, "raccolta chiusa: niente modulo");
  assert.match(js, /Siamo all'inizio, apriamo presto/);
  assert.match(js, /if \(st !== "dentro"\) return statoSpento\(true\)/, "senza accesso: niente modulo");
  assert.ok(js.indexOf("disegnaForm") > 0 && !/disegnaForm\(\);\s*\n\s*avvia\(\)/.test(js));
});

test("pro-ui 15: nell'editor la riga «Mettiti in elenco» nasce nascosta e si mostra SOLO se pro_stato() dice raccolta aperta per me", () => {
  const t = leggi("index.template.html");
  assert.match(t, /<a href="\/professionisti\/"[^>]*id="cloudProfessionisti" hidden /, "nasce nascosta");
  assert.match(t, /agenteRpc\("pro_stato", \{\}, function\(d\)\{ var ap=!!\(d&&d\.ok===true&&d\.raccolta===true\)/, "visibile solo con raccolta === true");
  assert.match(t, /l\.hidden=!ap/);
  assert.ok(!/localStorage[^\n]*proRaccolta|proRaccolta[^\n]*localStorage/.test(t), "la risposta sta in memoria, non nel browser");
  assert.equal(JSON.parse(leggi("i18n/it.json"))["pro.voce"], "Mettiti in elenco…");
  assert.equal(JSON.parse(leggi("i18n/en.json"))["pro.voce"], "Get listed…");
  assert.match(leggi("app.js"), /id="cloudProfessionisti" hidden/, "è nel bundle");
});

test("pro-ui 16: errore di «Togli» visibile anche a raccolta chiusa; lettura fallita = niente modulo vuoto; «Chiedi contatto» finto è spento e dice «presto»", () => {
  const js = leggi("professionisti/src/pagina.js").replace(/\/\*[\s\S]*?\*\//g, "");
  const i0 = js.indexOf("function statoSoloTogli"), solo = js.slice(i0, js.indexOf("function ", i0 + 10));
  assert.match(solo, /S\.errore \? h\("p", \{ class: "errore", role: "alert"/, "D2: statoSoloTogli disegna S.errore");
  assert.match(js, /function riDisegnaTutto\(\) \{ if \(S\.stato && S\.stato\.raccolta\) disegnaForm\(\); else statoSoloTogli\(\); \}/, "a raccolta chiusa la conferma di Togli non apre il modulo");
  assert.match(js, /api\.stato\(\), api\.mia\(\)\]\)\.then\(function \(x\) \{[\s\S]*?return pronto\.then\(disegnaForm\);\s*\}, statoSenzaRete\)/, "D3: lettura fallita -> statoSenzaRete");
  assert.ok(!/api\.mia\(\)\.then\(null/.test(js), "D3: nessun «lettura fallita = null»");
  assert.match(js, /class: "finto"[^)]*text: "Chiedi contatto · presto"/, "D4: dice «presto»");
  const css = leggi("professionisti/pro.css");
  assert.match(css, /\.finto\{[^}]*background:none;border:1px dashed/, "D4: tratteggiato e senza riempimento");
});

test("pro-ui 17: telefono: «1 di 2» sui due passi; conferma di «Togli» al posto di «Salva» (nessuno scorrimento a 1440×800)", () => {
  const js = leggi("professionisti/src/pagina.js").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.match(js, /" · 1 di 2"/); assert.match(js, /" · 2 di 2"/);
  assert.match(js, /S\.conferma \? null : h\("button", \{ class: "btn primary", id: "pro-pubblica"/, "D5: con la conferma aperta «Salva» non c'è");
  assert.match(js, /S\.conferma = true; var t = document\.getElementById\("pro-toast"\); if \(t\) t\.hidden = true/, "D5: il toast non copre la conferma");
  assert.match(leggi("professionisti/pro.css"), /\.pro-n\{display:inline\}/);
});

test("pro-ui 18: due anni di fila nella descrizione sono rifiutati con il consiglio «dal… al…»; un vero numero o un'email no (messaggio generico)", () => {
  const msg = (d) => V.valida(buona({ descrizione: d })).errori.descrizione;
  for (const d of ["Fonico 2019-2024, teatri", "anni 2019 2024", "2019/2024 piazze"]) assert.match(msg(d), /dal 2019 al 2024/, "consiglio sugli anni: " + d);
  for (const d of ["chiama 333 1234567", "2019-2024 e 333 1234567", "nico@esempio.invalid 2019-2024"]) { assert.ok(msg(d), d); assert.doesNotMatch(msg(d), /dal 2019 al 2024/, "messaggio generico: " + d); }
  assert.equal(msg("Fonico dal 2019 al 2024, 12 anni tra teatri e piazze."), undefined);
});

test("pro-ui 19: la funzione delle fusioni di comuni è solo del lato server (revoke a tutti, grant a service_role) e fa tutto o niente", () => {
  const sql = leggi("supabase/migrations/0130_pro_fusioni_comuni.sql").replace(/--.*$/gm, "");
  assert.match(sql, /security definer set search_path = public, pg_temp/);
  assert.match(sql, /revoke all on function public\.pro_comuni_fusione\(text\[\], text\) from public, anon, authenticated;/);
  assert.match(sql, /grant execute on function public\.pro_comuni_fusione\(text\[\], text\) to service_role;/);
  assert.doesNotMatch(sql, /to (anon|authenticated|public)/, "nessun grant a chi chiama da fuori");
  for (const e of ["fusione_senza_vecchi", "fusione_codice_non_valido", "fusione_nuovo_tra_i_vecchi", "fusione_nuovo_sconosciuto"]) assert.match(sql, new RegExp(e));
  assert.match(sql, /update public\.pro_profili set comune_istat = p_nuovo where comune_istat = any\(p_vecchi\);[\s\S]*delete from public\.geo_comuni where istat = any\(p_vecchi\);/, "prima si spostano le schede, poi si tolgono i comuni (la chiave esterna lo impone)");
});

/* ── Lotto 3 (ricerca), parte senza dati personali: riconoscere il comune nel testo del luogo, leggere ?luogo= e ?data=, regole pure di gruppi e distanze */
const K = req("../professionisti/src/cerca.js");
const vero = C.indice(JSON.parse(leggi("professionisti/comuni.json")));
const prova = C.indice([["990001", "Prova Alta", "ZZ", "Regione di Prova", 45.0, 12.0], ["990002", "Prova Alta Nord", "ZZ", "Regione di Prova", 45.1, 12.0], ["990003", "Valle", "ZZ", "Regione di Prova", 45.2, 12.1],
  ["990004", "Omonimo", "ZA", "Regione di Prova", 44.0, 11.0], ["990005", "Omonimo", "ZB", "Regione di Prova", 46.0, 13.0], ["990006", "Sant'Anna d'Alfaedo", "ZZ", "Regione di Prova", 45.6, 10.9]]);

test("pro-ui 21: il comune si riconosce dentro il luogo del progetto: uno solo → quello; due diversi o omonimi → si chiede; nessuno → si chiede", () => {
  const s = (t, ind = vero) => C.riconosci(ind, t);
  assert.equal(s("Villa Rossi, Bassano del Grappa").stato, "uno");
  assert.equal(s("Villa Rossi, Bassano del Grappa").comune.prov, "VI");
  assert.equal(s("Teatro Accademico, Bassano del Grappa (VI)").comune.nome, "Bassano del Grappa");
  assert.equal(s("Auditorium, JESOLO").comune.nome, "Jesolo", "maiuscole");
  assert.equal(s("Sala Verdi, Reggio nell’Emilia").comune.nome, "Reggio nell'Emilia", "apostrofo tipografico");
  assert.equal(s("Piazza del Duomo, Forlì").comune.prov, "FC", "accenti");
  assert.equal(s("Padovana 3").stato, "nessuno", "una parola più lunga che contiene un comune non conta");
  assert.equal(s("Auditorium Giovanni Paolo II").stato, "nessuno"); assert.equal(s("").stato, "nessuno"); assert.equal(s(null).stato, "nessuno"); assert.equal(s("xx").stato, "nessuno");
  /* nessuno ma con un prefisso: i suggerimenti per «Quale comune?» */
  const n = s("Bassano"); assert.equal(n.stato, "nessuno"); assert.ok(n.comuni.length >= 3 && n.comuni.some((c) => c.nome === "Bassano del Grappa"), "suggerimenti per prefisso");
  /* due comuni diversi nel testo: non si sceglie */
  const due = s("Treviso, Villorba"); assert.equal(due.stato, "piu"); assert.deepEqual(due.comuni.map((c) => c.nome), ["Treviso", "Villorba"]); assert.equal(due.comune, null);
  /* un nome dentro un nome più lungo trovato nello stesso testo non conta */
  assert.equal(s("Teatro Prova Alta Nord", prova).comune.nome, "Prova Alta Nord"); assert.equal(s("Teatro Prova Alta", prova).comune.nome, "Prova Alta");
  assert.equal(s("Prova Alta Nord, Valle", prova).stato, "piu", "il nome corto dentro il lungo non conta, ma «Valle» sì: due");
  /* omonimi: la sigla di uno solo risolve, altrimenti si chiede */
  const o = s("Livo"); assert.equal(o.stato, "piu"); assert.deepEqual(o.comuni.map((c) => c.prov), ["CO", "TN"]);
  assert.equal(s("Livo (CO)").comune.prov, "CO"); assert.equal(s("Livo, Sala del Comune").stato, "piu", "«Co» dentro «Comune» non è una sigla"); assert.equal(s("Livo, Sala del Comune (TN)").comune.prov, "TN"); assert.equal(s("Livo, Co-working").stato, "piu"); assert.equal(s("Livo TN").comune.prov, "TN"); assert.equal(s("Peglio, via Po PU").comune.prov, "PU");
  assert.equal(s("Omonimo ZB", prova).comune.prov, "ZB"); assert.equal(s("Omonimo ZA ZB", prova).stato, "piu", "due sigle: si chiede");
  assert.equal(s("San Teodoro").stato, "piu", "San Teodoro è sia in Sicilia sia in Sardegna");
  assert.equal(s("Auditorium Sant'Anna d'Alfaedo", prova).comune.nome, "Sant'Anna d'Alfaedo");
  assert.ok(s("Livo").comuni.length <= 8, "al massimo 8 scelte");
  /* non tocca niente: l'indice resta com'era */
  assert.equal(vero.lista.length, 7894);
});

test("pro-ui 22: ?luogo= e ?data=: testo corto e pulito, data ISO vera; tutto il resto scartato", () => {
  const r = (q) => K.leggiRichiesta(q);
  assert.deepEqual(r("?luogo=Villa%20Rossi%2C%20Bassano%20del%20Grappa&data=2027-03-14"), { luogo: "Villa Rossi, Bassano del Grappa", data: "2027-03-14" });
  assert.deepEqual(r(""), { luogo: "", data: null }); assert.deepEqual(r(null), { luogo: "", data: null }); assert.deepEqual(r("?x=1"), { luogo: "", data: null });
  assert.equal(r("?luogo=" + encodeURIComponent("a".repeat(200))).luogo.length, 80, "al massimo 80 caratteri");
  assert.equal(r("?luogo=" + encodeURIComponent("Teatro\n\t  Verdi\u0000, Padova")).luogo, "Teatro Verdi , Padova", "a capo e controlli diventano spazi");
  assert.equal(r("?luogo=%20%20%20").luogo, "");
  for (const d of ["2027-02-30", "2027-13-01", "27-01-01", "2027-1-1", "1999-12-31", "2101-01-01", "domani", "2027-03-14T10:00"]) assert.equal(r("?data=" + d).data, null, "data scartata: " + d);
  assert.equal(r("?data=2028-02-29").data, "2028-02-29", "bisestile vera"); assert.equal(r("?data=2027-02-29").data, null, "non bisestile");
});

test("pro-ui 23: distanze e gruppi: arrotondate a 5 km; «entro» e «più lontani» come al § 1.4; allargamento al raggio successivo", () => {
  const c = (n, p) => vero.lista.find((x) => x.nome === n && (!p || x.prov === p)), g = JSON.parse(leggi("professionisti/comuni.json")).reduce((m, r) => (m[r[0]] = r, m), {});
  const d = (a, b) => { const A = g[c(a).istat], B = g[c(b).istat]; return K.distanzaKm(A[4], A[5], B[4], B[5]); };
  assert.ok(Math.abs(d("Roma", "Milano") - 477) < 8, "Roma-Milano ~477 km: " + d("Roma", "Milano"));
  assert.ok(Math.abs(d("Bassano del Grappa", "Vicenza") - 28) < 3, "Bassano-Vicenza ~28 km");
  assert.ok(Math.abs(d("Jesolo", "Reggio di Calabria") - 862) < 15, "Jesolo-Reggio di Calabria ~862 km in linea d'aria (non i ~1050 della strada)");
  assert.equal(d("Treviso", "Treviso"), 0); assert.ok(Math.abs(d("Treviso", "Padova") - d("Padova", "Treviso")) < 1e-9, "simmetrica");
  assert.equal(K.distanzaKm(45, 12, 45, 12), 0); assert.ok(Math.abs(K.distanzaKm(0, 0, 0, 180) - Math.PI * 6371) < 1e-6, "mezza circonferenza, senza NaN");
  assert.deepEqual([0, 2.4, 2.5, 7.4, 7.5, 12.4, 100.2].map(K.arrotonda5), [0, 0, 5, 5, 10, 10, 100]);
  assert.equal(K.etichettaDistanza(1), "nello stesso comune o qui accanto"); assert.equal(K.etichettaDistanza(24), "a circa 25 km");
  /* gruppi: ricerca entro 50 km */
  assert.equal(K.gruppo(30, 50, 100), "entro", "vicino e disposto ad arrivare"); assert.equal(K.gruppo(50, 50, 50), "entro", "bordi inclusi");
  assert.equal(K.gruppo(80, 50, 100), "lontani", "più lontano ma arriva"); assert.equal(K.gruppo(80, 50, 80), "lontani", "bordo incluso");
  assert.equal(K.gruppo(30, 50, 25), null, "base vicina ma non si sposta fin lì: non compare"); assert.equal(K.gruppo(80, 50, 50), null);
  assert.equal(K.gruppo(300, 50, null), "lontani", "tutta Italia: arriva ovunque"); assert.equal(K.gruppo(10, 50, null), "entro");
  assert.deepEqual([25, 50, 100, 200].map(K.allarga), [50, 100, 200, null]); assert.equal(K.allarga(0), 25); assert.equal(K.allarga(60), 100); assert.equal(K.allarga(500), null);
  assert.equal(K.RAGGIO_DI_SERIE, 50); assert.deepEqual(K.RAGGI_CERCA, [25, 50, 100, 200]);
  assert.equal(K.fraseAllargato("Nessun rigger", "Belluno", 25, 100, 1), "Nessun rigger entro 25 km da Belluno. Ho allargato a 100 km: 1.");
  assert.match(K.fraseSoloPochi(), /ancora pochi/);
  for (const t of [K.fraseSoloPochi(), K.fraseAllargato("Nessun fonico", "Padova", 25, 50, 3)]) assert.ok(!/urgent|ultim|solo oggi|non perdere|curricul|offert[ae] di lavoro|candidat/i.test(t), "niente urgenza né parole da intermediazione");
});

test("pro-ui 24: la distanza in SQL è matematica pura, solo lato server, e la stessa formula del JavaScript", () => {
  const sql = leggi("supabase/migrations/0131_pro_distanza.sql").replace(/--.*$/gm, "");
  assert.match(sql, /immutable strict parallel safe/);
  assert.match(sql, /2 \* 6371 \* asin\(sqrt\(least\(1,/);
  assert.doesNotMatch(sql, /\bfrom public\.|\bfrom pro_|\bpro_profili\b|\bgeo_comuni\b/, "non legge nessuna tabella");
  assert.match(sql, /revoke all on function public\.pro_distanza_km\(double precision, double precision, double precision, double precision\) from public, anon, authenticated;/);
  assert.match(sql, /grant execute on function public\.pro_distanza_km\([^)]*\) to service_role;/);
  assert.doesNotMatch(sql, /to anon|to authenticated|to public/);
  assert.match(leggi("professionisti/src/cerca.js"), /2 \* R_TERRA_KM \* Math\.asin\(Math\.sqrt\(Math\.min\(1, a\)\)\)/); assert.equal(leggi("professionisti/src/cerca.js").match(/R_TERRA_KM = (\d+)/)[1], "6371");
});

test("pro-ui 20: il banner è SPENTO di serie e lo decide il server: banner_fino nulla di serie, pro_stato dice banner solo con raccolta aperta per me + data non scaduta + nessuna scheda mia", () => {
  const sql = leggi("supabase/migrations/0132_pro_banner.sql").replace(/--.*$/gm, "");
  assert.match(sql, /add column if not exists banner_fino date;/, "data, senza default: nulla = spento");
  assert.doesNotMatch(sql, /banner_fino date[^;]*default/i, "nessun default acceso");
  assert.match(sql, /'banner', racc and c\.banner_fino is not null and current_date <= c\.banner_fino and not ho/, "le tre condizioni");
  assert.match(sql, /racc := coalesce\(c\.raccolta_aperta, false\) or uid = any\(coalesce\(c\.anteprima, '\{\}'\)\);/, "senza raccolta aperta per me non c'è banner");
  assert.match(sql, /ho := exists \(select 1 from public\.pro_profili where user_id = uid\);/, "chi ha già una scheda non lo vede");
  assert.match(sql, /grant execute on function public\.pro_stato\(\) to authenticated;/);
  assert.match(sql, /revoke all on function public\.pro_stato\(\) from public, anon, authenticated;/);
  assert.doesNotMatch(sql, /to anon|to public/, "l'anonimo non ha niente di nuovo");
  for (const k of ["'ok'", "'aperta'", "'raccolta'", "'schede'"]) assert.ok(sql.includes(k), "pro_stato dice ancora " + k);
  assert.doesNotMatch(sql, /insert into|update public\.pro_config/i, "la migrazione NON accende niente");
  const t = leggi("index.template.html");
  assert.match(t, /agenteRpc\("pro_stato", \{\}, function\(d\)\{ var ap=!!\(d&&d\.ok===true&&d\.raccolta===true\); var ban=ap&&d\.banner===true;/, "il client legge banner === true e solo con la raccolta aperta");
  for (const l of ["it", "en"]) { const j = JSON.parse(leggi(`i18n/${l}.json`)); for (const k of ["pro.invito.testo", "pro.invito.vai", "pro.invito.chiudi"]) assert.ok(j[k] && j[k].length > 3, l + " " + k); }
  const it = JSON.parse(leggi("i18n/it.json"));
  for (const k of ["pro.invito.testo", "pro.invito.vai"]) assert.ok(!/curricul|offert|candidat|assunz|lavoro garantito|urgent|ultim[ao] possibilit|solo oggi|non perdere/i.test(it[k]), "parole da evitare (intermediazione, urgenza): " + k);
});
