/* «Cancella il mio account»: la parte pura della pagina /account/cancella/ e i suoi agganci col sito. node --test */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const CA = require("../account/cancella/cancella.js");
const leggi = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");

test("in produzione il server è sempre quello vero; ?api= vale solo da localhost", () => {
  const q = "?api=http://cattivo.example&anon=abc";
  assert.equal(CA.configura("stageplot.it", q).api, CA.API_PROD);
  assert.equal(CA.configura("stageplot.it", q).anon, CA.ANON_PROD);
  assert.equal(CA.configura("localhost", "?api=http://127.0.0.1:54321&anon=abc").api, "http://127.0.0.1:54321");
  assert.equal(CA.configura("localhost", "?api=javascript:alert(1)").api, CA.API_PROD);
  assert.equal(CA.ANON_PROD, /var ANON_PROD = "([^"]+)"/.exec(leggi("biglietteria/bgl.js"))[1], "stessa chiave pubblica della biglietteria");
});

test("il riepilogo dice solo ciò che c'è, al singolare e al plurale", () => {
  assert.deepEqual(CA.righeRiepilogo({ progetti: 1, cestino: 0, inventari: 2 }), ["1 progetto", "2 inventari"]);
  assert.deepEqual(CA.righeRiepilogo({}), []);
  assert.equal(CA.righeAttenzione({ condivisi_dati: 1 })[0], "1 persona vede concerti che hai condiviso: non li vedranno più.");
  assert.equal(CA.righeAttenzione({ prenotazioni: 2, consulenze_pagate: 1 }).length, 2);
  assert.match(CA.righeAttenzione({ inventari_persone: 3 })[0], /3 persone usano i tuoi inventari/);
  assert.deepEqual(CA.righeRiepilogo({ orchestre_sole: 1, orchestre_altrui: 2 }), ["1 orchestra solo tua (si cancella intera)", "2 orchestre di altri (ne esci)"]);
});

test("ogni blocco e ogni errore hanno una frase in italiano", () => {
  const f = CA.frasiBlocco([{ tipo: "spettacolo", nome: "Saggio", quando: "2027-03-02T20:00:00Z" }, { tipo: "orchestra", nome: "Coro" }, { tipo: "richieste", nome: "X" }, { tipo: "nuovo" },
    { tipo: "convocati", nome: "Y" }, { tipo: "preventivo", nome: "Z" }, { tipo: "candidature", nome: "W" }]);
  assert.match(f[0], /«Saggio» del 2 marzo 2027/);
  assert.match(f[1], /unico proprietario/);
  assert.match(f[2], /richieste/);
  assert.match(f[3], /info@stageplot\.it/);
  assert.match(f[4], /convocati/);
  assert.match(f[5], /preventivo/);
  assert.match(f[6], /candidature/);
  const sql = leggi("supabase/migrations/0165_cancella_account.sql");
  for (const t of sql.matchAll(/'tipo', '([a-z]+)'/g)) assert.notEqual(CA.frasiBlocco([{ tipo: t[1], nome: "n" }])[0], CA.frasiBlocco([{ tipo: "boh" }])[0], "manca la frase del blocco " + t[1]);
  for (const cod of sql.matchAll(/'errore', '([a-z_]+)'/g)) {
    if (["non_trovato", "non_trovata", "da_guardare"].includes(cod[1])) continue;   // li legge solo il giro notturno o il download
    assert.notEqual(CA.frasiErrore(cod[1]), CA.frasiErrore("boh"), "manca la frase per " + cod[1]);
  }
});

/* legge lo ZIP senza compressione dall'indice in fondo, come fa un programma vero */
function apri(a) {
  const v = new DataView(a.buffer, a.byteOffset, a.byteLength), dec = new TextDecoder();
  const fine = a.length - 22;
  assert.equal(v.getUint32(fine, true), 0x06054b50);
  let p = v.getUint32(fine + 16, true);
  return Array.from({ length: v.getUint16(fine + 10, true) }, () => {
    assert.equal(v.getUint32(p, true), 0x02014b50);
    const crc = v.getUint32(p + 16, true), lungo = v.getUint32(p + 24, true), n = v.getUint16(p + 28, true), dove = v.getUint32(p + 42, true);
    const nome = dec.decode(a.subarray(p + 46, p + 46 + n));
    assert.equal(v.getUint32(dove, true), 0x04034b50);
    const da = dove + 30 + v.getUint16(dove + 26, true) + v.getUint16(dove + 28, true);
    const corpo = a.subarray(da, da + lungo);
    assert.equal(CA.crc32(corpo), crc);
    p += 46 + n;
    return { nome, testo: dec.decode(corpo) };
  });
}

test("l'archivio si apre, con gli accenti, e contiene un file per progetto", async () => {
  assert.equal(CA.crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
  const indice = { ok: true, progetti: [{ id: "a" }, { id: "b" }], stageplot_contacts: [{ nome: "Zoë" }] };
  const file = await CA.raccogli(indice, async (id) => ({ ok: true, titolo: id === "a" ? "Città / dell'Opera" : "", data: { v: 1 }, venue_image: null }));
  const dentro = apri(CA.zip(file));
  assert.deepEqual(dentro.map((f) => f.nome), ["LEGGIMI.txt", "account.json", "progetti/001_Citta_dell_Opera.json", "schede/001_Citta_dell_Opera.json",
    "progetti/002_senza_titolo.json", "schede/002_senza_titolo.json"]);
  assert.match(dentro[1].testo, /Zoë/);
  assert.deepEqual(JSON.parse(dentro[2].testo), { data: { v: 1 }, venue_image: null });
});

test("un pezzo che manca si dice nel LEGGIMI, e se non manca niente non si dice", async () => {
  const leggimi = async (i) => (await CA.raccogli(i, async () => ({})))[0].testo;
  assert.match(await leggimi({ progetti: [], mancano: ["proposte"] }), /manca una parte \(proposte\).*info@stageplot\.it/);
  assert.doesNotMatch(await leggimi({ progetti: [] }), /manca/);
});

test("un progetto che non arriva ferma il download: mai un archivio a metà spacciato per intero", async () => {
  await assert.rejects(CA.raccogli({ progetti: [{ id: "a" }] }, async () => ({ ok: false, errore: "non_trovato" })));
});

test("il lavoro non ancora salvato online si riconosce", () => {
  const con = (v) => ({ getItem: () => v });
  assert.equal(CA.lavoroNonSalvato(con('{"_local":{"cloudPending":true}}')), true);
  assert.equal(CA.lavoroNonSalvato(con('{"_local":{"cloudPending":false}}')), false);
  assert.equal(CA.lavoroNonSalvato(con("non json")), false);
  assert.equal(CA.lavoroNonSalvato(null), false);
});

test("la pagina è pubblicata, mai dalla copia del service worker, e raggiungibile anche senza app", () => {
  assert.match(leggi(".github/workflows/pages.yml"), /\baccedi account aiuto\b/);
  assert.match(leggi("sw.js"), /indexOf\("\/account\/"\) === 0\) return;/);
  const h = leggi("account/cancella/index.html");
  assert.match(h, /connect-src https:\/\/vsodplqkuvnsdiikvmjb\.supabase\.co/);
  assert.match(h, /Che cosa si cancella/);
  assert.match(h, /Che cosa resta/);
  assert.match(h, /mailto:info@stageplot\.it/);
});
