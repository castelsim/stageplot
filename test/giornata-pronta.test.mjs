/* LA GIORNATA PRONTA (02/01/2027), lotto 1: il catalogo delle voci e le regole pure (src/scheda-pronta.js).
   Le regole le usano il sito e, nella copia generata supabase/functions/_shared/scheda-pronta.js, il connettore. Tutti i dati sono inventati. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import { loadApp, root } from "./sandbox.mjs";

const A = loadApp();
/* gli oggetti del sandbox hanno un altro prototipo: per i confronti si passano dal JSON */
const p = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));

const TESTA = "| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|";
const tab = (...righe) => [TESTA, ...righe].join("\n");
const TUTTI = { band: true, orchestra: true, service: true };
const opz = (o = {}) => ({ inizio: "21:00", attori: TUTTI, luogo: "Teatro Aurora", evDate: "2027-02-13", oggi: "2027-01-02", ...o });
const prepara = (conv = "", o = {}, altro = {}, scelte) => p(A.prontaPrepara({ convocazioni: conv, ...altro }, opz(o), scelte));
const mancanti = (conv = "", o = {}, altro = {}) => p(A.prontaDaAggiungere({ convocazioni: conv, ...altro }, opz(o)));
const chiavi = (conv, o, altro) => mancanti(conv, o, altro).mancanti.map((v) => v.chiave);
const celle = (testo) => testo.split("\n").filter((r) => r.trim()).slice(2).map((r) => p(A.schedaCelle(r)));
const colonna = (testo, k) => celle(testo).map((c) => c[k]);
/* le righe di `prima` sono in `dopo` byte per byte, nello stesso ordine */
function intatte(prima, dopo) {
  const a = prima.split("\n"), b = dopo.split("\n"); let j = 0;
  for (const riga of a) { while (j < b.length && b[j] !== riga) j++; assert.ok(j < b.length, "riga persa o toccata: " + JSON.stringify(riga) + "\n" + dopo); j++; }
}

/* ── il catalogo ── */
test("catalogo: ordine, argomenti di piano-voci, voce italiana e inglese per ogni voce", () => {
  const voci = p(A.PRONTA_VOCI);
  const cod = voci.map((v) => v.cod);
  assert.deepEqual(cod, ["arrivo_scarico", "palco_pronto", "arrivo_coro", "band_leggio", "orchestra_leggio", "prova", "arrivo_ospite", "cena_orchestra", "cena_tecnici", "concerto", "smontaggio"]);
  for (let i = 1; i < voci.length; i++) assert.ok(voci[i].ordine > voci[i - 1].ordine, voci[i].cod);
  const argomenti = p(A.PIANO_VOCI).map((v) => v.cod);
  for (const v of voci) {
    assert.ok(argomenti.includes(v.argomento), v.cod + " → " + v.argomento);
    for (const l of ["it", "en"]) assert.ok(v[l].cosa, v.cod + " " + l);
  }
});

test("band, orchestra e service alle 21: la giornata del mockup, nessuna ora inventata", () => {
  const r = prepara();
  assert.equal(r.testo, tab(
    "| da chiarire | Arrivo e scarico | Service | Palco | |",
    "| da chiarire | Palco pronto | Service | Palco | |",
    "| da chiarire | Band a leggio | Band | Palco | |",
    "| da chiarire | Orchestra a leggio | Orchestra | Palco | |",
    "| da chiarire | Cena dell'orchestra | Orchestra | dove da chiarire | |",
    "| da chiarire | Cena dei tecnici | Service | dove da chiarire | |",
    "| 21:00 | Concerto | Tutti | Teatro Aurora | |",
    "| da chiarire | Smontaggio | Service | Palco | |"));
  assert.deepEqual(r.aggiunte.map((v) => v.chiave), ["arrivo_scarico", "palco_pronto", "band_leggio", "orchestra_leggio", "cena_orchestra", "cena_tecnici", "concerto", "smontaggio"]);
});

test("in inglese: voci scritte nella lingua di chi prepara", () => {
  const r = prepara("", { lang: "en" });
  assert.equal(r.testo, tab(
    "| to be confirmed | Arrival and load-in | Crew | Stage | |",
    "| to be confirmed | Stage ready | Crew | Stage | |",
    "| to be confirmed | Band on the stand | Band | Stage | |",
    "| to be confirmed | Orchestra on the stand | Orchestra | Stage | |",
    "| to be confirmed | Orchestra dinner | Orchestra | place to be confirmed | |",
    "| to be confirmed | Crew dinner | Crew | place to be confirmed | |",
    "| 21:00 | Concert | Everyone | Teatro Aurora | |",
    "| to be confirmed | Load-out | Crew | Stage | |"));
});

test("ogni voce generata si riconosce da sola, in italiano e in inglese (nessun doppione di sé stessa)", () => {
  const o = { attori: { band: true, orchestra: true, coro: true, service: true }, ospiti: ["Nico Valeri"] };
  for (const lang of ["it", "en"]) {
    const r = prepara("", { ...o, lang });
    const secondo = mancanti(r.testo, { ...o, lang });
    assert.deepEqual(secondo.mancanti.map((v) => v.chiave), [], lang);
    assert.deepEqual(mancanti(r.testo, { ...o, lang: lang === "it" ? "en" : "it" }).mancanti, [], lang + " riconosciuta dall'altra lingua");
  }
});

test("la Prova c'è solo senza band e senza orchestra o vocalist", () => {
  const ha = (attori) => chiavi("", { attori }).includes("prova");
  assert.equal(ha({ coro: true, service: true }), true);
  assert.equal(ha({}), true);
  assert.equal(ha({ band: true }), false);
  assert.equal(ha({ orchestra: true }), false);
  assert.equal(ha({ vocalist: true }), false);
});

test("orchestra e vocalist portano il leggio e la cena; il coro il suo arrivo", () => {
  assert.deepEqual(chiavi("", { attori: { vocalist: true } }), ["arrivo_scarico", "orchestra_leggio", "cena_orchestra", "concerto", "smontaggio"]);
  assert.deepEqual(chiavi("", { attori: { coro: true } }), ["arrivo_scarico", "arrivo_coro", "prova", "concerto", "smontaggio"]);
  assert.deepEqual(chiavi("", { attori: { band: true } }), ["arrivo_scarico", "band_leggio", "concerto", "smontaggio"]);
});

test("senza service: niente palco pronto né cena dei tecnici, e «Chi» resta vuoto", () => {
  const r = prepara("", { attori: { band: true } });
  assert.deepEqual(celle(r.testo)[0], ["da chiarire", "Arrivo e scarico", "", "Palco", ""]);
  assert.deepEqual(celle(r.testo).at(-1), ["da chiarire", "Smontaggio", "", "Palco", ""]);
});

test("gli ospiti: una voce ciascuno, col nome; senza nome una voce sola; il nome non rompe la tabella", () => {
  const r = prepara("", { attori: { band: true }, ospiti: ["Nico Valeri", "Ada | Esempi"] });
  assert.deepEqual(colonna(r.testo, 1), ["Arrivo e scarico", "Band a leggio", "Arrivo di Nico Valeri", "Arrivo di Ada | Esempi", "Concerto", "Smontaggio"]);
  assert.deepEqual(celle(r.testo)[2], ["da chiarire", "Arrivo di Nico Valeri", "Nico Valeri", "Palco", ""]);
  assert.deepEqual(r.aggiunte.filter((v) => v.cod === "arrivo_ospite").map((v) => v.chiave), ["arrivo_ospite:nico valeri", "arrivo_ospite:ada | esempi"]);
  const g = prepara("", { attori: { band: true }, ospiti: true });
  assert.deepEqual(colonna(g.testo, 1).filter((c) => /ospit/i.test(c)), ["Arrivo degli ospiti"]);
  assert.deepEqual(prepara("", { attori: { band: true }, ospiti: ["  ", ""] }).aggiunte.filter((v) => v.cod === "arrivo_ospite"), []);
});

/* ── le cene secondo l'ora del concerto ── */
const cene = (inizio, o = {}) => {
  const t = prepara("", { inizio, ...o }).testo;
  return celle(t).filter((c) => /cena|concerto/i.test(c[1])).map((c) => c[1] + (c[4] ? " [" + c[4] + "]" : ""));
};
test("concerto dalle 20:30: cena dell'orchestra fra prova e concerto", () => {
  for (const ora of ["20:30", "21:00", "22:30"]) assert.deepEqual(cene(ora), ["Cena dell'orchestra", "Cena dei tecnici", "Concerto"], ora);
});
test("concerto fra 18:30 e 20:29: cena dell'orchestra «prima o dopo, da chiarire»", () => {
  for (const ora of ["18:30", "19:00", "20:15", "20:29"]) assert.deepEqual(cene(ora), ["Cena dell'orchestra [prima o dopo, da chiarire]", "Cena dei tecnici", "Concerto"], ora);
});
test("concerto verso le 18: niente cena dell'orchestra, quella dei tecnici dopo il concerto", () => {
  for (const ora of ["15:00", "17:00", "18:00", "18:29"]) assert.deepEqual(cene(ora), ["Concerto", "Cena dei tecnici"], ora);
  assert.deepEqual(colonna(prepara("", { inizio: "18:00" }).testo, 1).slice(-3), ["Concerto", "Cena dei tecnici", "Smontaggio"]);
});
test("concerto nel primo pomeriggio o al mattino: nessuna cena", () => {
  for (const ora of ["11:00", "14:59"]) assert.deepEqual(cene(ora), ["Concerto"], ora);
});
test("ora del concerto ignota: Concerto «da chiarire», cena dell'orchestra «da chiarire se c'è»", () => {
  const t = prepara("", { inizio: "" }).testo;
  assert.deepEqual(celle(t).filter((c) => c[1] === "Concerto")[0][0], "da chiarire");
  assert.deepEqual(cene(""), ["Cena dell'orchestra [da chiarire se c'è]", "Cena dei tecnici", "Concerto"]);
  assert.deepEqual(cene("", { lang: "en" }).length, 0);
  assert.equal(celle(prepara("", { inizio: "", lang: "en" }).testo).filter((c) => c[1] === "Orchestra dinner")[0][4], "to be confirmed if there is one");
});
test("un'ora d'inizio che non è un'ora non si scrive", () => {
  for (const x of ["sera", "25:00", "21", null]) assert.equal(celle(prepara("", { inizio: x }).testo).filter((c) => c[1] === "Concerto")[0][0], "da chiarire", String(x));
});
test("l'ora del concerto si prende dalla riga già scritta; se discorda con quella dell'evento non si sceglie", () => {
  const conv = tab("| 18:00 | Concerto | | | |");
  assert.equal(mancanti(conv, { inizio: "" }).inizio, "18:00");
  assert.deepEqual(chiavi(conv, { inizio: "" }).filter((k) => /cena/.test(k)), ["cena_tecnici"]);
  assert.equal(mancanti(conv, { inizio: "21:00" }).inizio, "");
});

/* ── il posto giusto, senza toccare le righe scritte ── */
test("le righe scritte restano byte per byte e le nuove vanno al loro posto", () => {
  const conv = tab("|15:00|Band a leggio||Palco|porta le giacche  |", "| 21:00 | Concerto |  |  |  |") + "\n";
  const r = prepara(conv);
  intatte(conv, r.testo);
  assert.ok(r.testo.endsWith("\n"), "il capo in fondo resta");
  assert.deepEqual(colonna(r.testo, 1), ["Arrivo e scarico", "Palco pronto", "Band a leggio", "Orchestra a leggio", "Cena dell'orchestra", "Cena dei tecnici", "Concerto", "Smontaggio"]);
});
test("capo windows (CRLF) e colonne in altro ordine: si rispettano", () => {
  const conv = "| Ora | Cosa | Dove |\r\n|---|---|---|\r\n| 21:00 | Concerto | Sala |\r\n";
  const r = prepara(conv, { attori: { band: true, service: true } });
  intatte(conv, r.testo);
  assert.deepEqual(p(A.schedaCelle(r.testo.split("\n")[2])), ["da chiarire", "Arrivo e scarico", "Palco"]);
});
test("una riga non riconosciuta con un'ora dopo il concerto resta dopo le voci di prima", () => {
  const conv = tab("| 23:30 | Rientro in pullman | | | |");
  const t = prepara(conv).testo;
  assert.deepEqual(colonna(t, 1).at(-1), "Rientro in pullman");
  intatte(conv, t);
});
test("una riga non riconosciuta al mattino resta prima dell'arrivo solo se è prima nella tabella", () => {
  const conv = tab("| 08:00 | Partenza del furgone | | | |", "| 21:00 | Concerto | | | |");
  assert.deepEqual(colonna(prepara(conv).testo, 1)[0], "Partenza del furgone");
});
test("mezzanotte: «00:30 rientro» è dopo il concerto", () => {
  const conv = tab("| 00:30 | Rientro | | | |");
  assert.equal(colonna(prepara(conv).testo, 1).at(-1), "Rientro");
});
test("la voce nuova segue quella che la precede nel catalogo, non va in fondo", () => {
  const conv = tab("| 12:00 | Scarico | | | |", "| 21:00 | Concerto | | | |");
  const t = prepara(conv, { attori: { band: true } }).testo;
  assert.deepEqual(colonna(t, 1), ["Scarico", "Band a leggio", "Concerto", "Smontaggio"]);
});
test("ogni mancante dice dopo quale riga va (indice nel testo)", () => {
  const conv = tab("| 15:00 | Band a leggio | | | |", "| 21:00 | Concerto | | | |");
  const m = mancanti(conv).mancanti;
  assert.equal(m.find((v) => v.chiave === "arrivo_scarico").dopo, 1);   /* prima della riga 2 = dopo il separatore */
  assert.equal(m.find((v) => v.chiave === "orchestra_leggio").dopo, 2);
  assert.equal(m.find((v) => v.chiave === "smontaggio").dopo, 3);
});
test("inserimento di una voce sola: le altre non si toccano", () => {
  const conv = tab("| 15:00 | Band a leggio | | | |", "| 21:00 | Concerto | | | |");
  const v = mancanti(conv).mancanti.find((x) => x.chiave === "orchestra_leggio");
  const r = p(A.prontaInserisci(conv, v, opz()));
  assert.equal(r.testo, tab("| 15:00 | Band a leggio | | | |", "| da chiarire | Orchestra a leggio | Orchestra | Palco | |", "| 21:00 | Concerto | | | |"));
  assert.equal(r.idx, 3);
});
test("si aggiungono solo le voci scelte", () => {
  const r = prepara("", {}, {}, ["concerto", "smontaggio"]);
  assert.deepEqual(colonna(r.testo, 1), ["Concerto", "Smontaggio"]);
});
test("le voci già offerte non si offrono più", () => {
  const k = chiavi("", { offerte: ["cena_orchestra", "arrivo_ospite:nico valeri"], ospiti: ["Nico Valeri"] });
  assert.ok(!k.includes("cena_orchestra") && !k.includes("arrivo_ospite:nico valeri") && k.includes("cena_tecnici"), k.join());
});

/* ── quando non si propone niente ── */
test("orari a testo libero: non si propone niente", () => {
  for (const conv of ["alle 15 si scarica, poi prove", "| 21:00 | Concerto |\nnota a parte"]) {
    assert.deepEqual(mancanti(conv), { errore: "libera" });
    assert.deepEqual(prepara(conv), { errore: "libera" });
  }
});
test("solo intestazione: la tabella si riempie", () => {
  assert.equal(celle(prepara(TESTA).testo).length, 8);
});
test("conferenze e date passate: niente; oggi e data ignota sì", () => {
  assert.deepEqual(mancanti("", { conferenza: true }), { errore: "conferenza" });
  assert.deepEqual(mancanti("", { evDate: "2027-01-01" }), { errore: "passata" });
  assert.ok(mancanti("", { evDate: "2027-01-02" }).mancanti.length);
  assert.ok(mancanti("", { evDate: "" }).mancanti.length);
});
test("la data di Info conta come quella dell'evento", () => {
  assert.deepEqual(mancanti("", { evDate: "" }, { info: "Data: 01/01/2027" }), { errore: "passata" });
});
test("tabella piena: si dice, non si taglia", () => {
  const conv = tab(...Array.from({ length: 55 }, (_, i) => "| 10:00 | Cosa " + i + " | | | |"));
  assert.deepEqual(prepara(conv), { errore: "righe" });
});

/* ── più giorni ── */
const DUE = tab("| 12/02 15:00 | Allestimento luci | | | |", "| 19:00 | Cena | | | |", "| 13/02 10:00 | Scarico | | | |", "| 21:00 | Concerto | | | |");
test("più giorni: le voci vanno solo nel giorno del concerto, con la data, e le righe tengono il loro giorno", () => {
  const r = prepara(DUE);
  intatte(DUE, r.testo);
  const nuove = celle(r.testo).filter((c) => /da chiarire/.test(c[0]));
  assert.ok(nuove.length >= 5);
  for (const c of nuove) assert.match(c[0], /^13\/02 da chiarire$/);
  const giorni = (t) => p(A.pianoGiornata(t)).map((x) => x.cosa + "@" + x.giorno);
  for (const g of giorni(DUE)) assert.ok(giorni(r.testo).includes(g), g + " → " + giorni(r.testo));
  assert.deepEqual(colonna(r.testo, 1).slice(0, 2), ["Allestimento luci", "Cena"]);
});
test("più giorni: la cena del giorno prima non vale per il concerto", () => {
  assert.ok(chiavi(DUE).includes("cena_orchestra"));
});
test("più giorni: il giorno dopo resta dopo", () => {
  const conv = tab("| 13/02 21:00 | Concerto | | | |", "| 14/02 09:00 | Smontaggio impianto | | | |");
  const r = prepara(conv);
  intatte(conv, r.testo);
  assert.equal(colonna(r.testo, 1).at(-1), "Smontaggio impianto");
  assert.ok(chiavi(conv).includes("smontaggio"), "lo smontaggio del giorno dopo non è quello del concerto");
});
test("più giorni: giorno del concerto non ancora scritto → in fondo, con la data", () => {
  const conv = tab("| 12/02 15:00 | Allestimento | | | |");
  const r = prepara(conv);
  intatte(conv, r.testo);
  assert.equal(r.testo.split("\n")[2], conv.split("\n")[2]);
  assert.match(celle(r.testo)[1][0], /^13\/02 da chiarire$/);
});
test("più giorni senza sapere quale è del concerto: non si propone", () => {
  assert.deepEqual(mancanti(DUE, { evDate: "" }), { errore: "giorno" });
});

/* ── doppioni, italiano e inglese ── */
const copre = (cosa, chi = "", ospiti) => p(A.prontaCopre(cosa, chi, ospiti));
test("riconoscimento delle voci scritte a mano", () => {
  const TRE = ["prova", "band_leggio", "orchestra_leggio"];
  const casi = [
    ["Scarico", "", ["arrivo_scarico"]], ["Carico e scarico", "", ["arrivo_scarico"]], ["Load-in", "", ["arrivo_scarico"]], ["Get in", "", ["arrivo_scarico"]],
    ["Arrivo", "", ["arrivo_scarico"]], ["Arrivo tecnici", "", ["arrivo_scarico"]], ["Convocazione service", "", ["arrivo_scarico"]], ["Arrivo del fonico", "", ["arrivo_scarico"]], ["Crew call", "", ["arrivo_scarico"]],
    ["Scarico e montaggio", "Service", ["arrivo_scarico"]],
    ["Palco pronto", "", ["palco_pronto"]], ["Stage ready", "", ["palco_pronto"]], ["Fine montaggio", "", ["palco_pronto"]], ["Montaggio", "Service", []],
    ["Band a leggio", "", ["band_leggio"]], ["Convocazione band", "", ["band_leggio"]], ["Arrivo", "Band", ["band_leggio"]], ["Band call", "", ["band_leggio"]], ["Band on stage", "", []],
    ["Soundcheck", "Band", ["band_leggio", "prova"]], ["Prove orchestra", "", ["orchestra_leggio", "prova"]], ["Orchestra a leggio", "", ["orchestra_leggio"]], ["Arrivo archi", "", ["orchestra_leggio"]],
    ["Convocazione vocalist", "", ["orchestra_leggio"]], ["A leggio", "", ["band_leggio", "orchestra_leggio"]], ["Convocazione musicisti", "", ["band_leggio", "orchestra_leggio"]],
    ["Tutti a leggio", "", ["arrivo_coro", "band_leggio", "orchestra_leggio"]], ["Arrivo del coro", "", ["arrivo_coro"]], ["Choir arrival", "", ["arrivo_coro"]], ["Prova coro", "", ["prova"]],
    ["Prove", "", TRE], ["Prova generale", "Tutti", TRE], ["Soundcheck", "", TRE], ["Sound check", "", TRE], ["Rehearsal", "", TRE], ["Prova concerto", "", TRE],
    ["Cena", "", ["cena_orchestra", "cena_tecnici"]], ["Dinner", "", ["cena_orchestra", "cena_tecnici"]], ["Cena", "Tutti", ["cena_orchestra", "cena_tecnici"]],
    ["Cena orchestra", "", ["cena_orchestra"]], ["Cena dell’orchestra", "", ["cena_orchestra"]], ["Cena musicisti", "", ["cena_orchestra"]], ["Cena", "Orchestra", ["cena_orchestra"]],
    ["Cena tecnici", "", ["cena_tecnici"]], ["Crew dinner", "", ["cena_tecnici"]], ["Cena orchestra e tecnici", "", ["cena_orchestra", "cena_tecnici"]], ["Cena dopo il concerto", "", ["cena_orchestra", "cena_tecnici"]],
    ["Cena band", "", []], ["Cena coro", "", []], ["Pranzo tecnici", "", []], ["Lunch", "", []],
    ["Concerto", "", ["concerto"]], ["Inizio concerto", "", ["concerto"]], ["Spettacolo", "", ["concerto"]], ["Show", "", ["concerto"]], ["Concert", "Everyone", ["concerto"]], ["Concerto di Natale", "", ["concerto"]],
    ["Porte", "", []], ["Apertura porte concerto", "", []], ["Brindisi dopo il concerto", "", []], ["Rientro dopo il concerto", "", []], ["Fine concerto", "", []], ["Foto con il coro", "", []],
    ["Smontaggio", "", ["smontaggio"]], ["Load-out", "", ["smontaggio"]], ["Fine concerto e smontaggio", "", ["smontaggio"]],
  ];
  for (const [cosa, chi, atteso] of casi) assert.deepEqual(copre(cosa, chi).sort(), [...atteso].sort(), cosa + " / " + chi);
});
test("ospiti riconosciuti per nome, o tutti da «Arrivo ospiti»", () => {
  const nomi = ["Nico Valeri", "Ada Esempi"];
  assert.deepEqual(copre("Arrivo di Nico Valeri", "", nomi), ["arrivo_ospite:nico valeri"]);
  assert.deepEqual(copre("Arrivo", "Nico Valeri", nomi), ["arrivo_ospite:nico valeri"]);
  assert.deepEqual(copre("Nico Valeri", "", nomi), ["arrivo_ospite:nico valeri"]);
  assert.deepEqual(copre("Prova con Nico Valeri", "", nomi), ["prova"]);
  assert.deepEqual(copre("Arrivo ospiti", "", nomi).sort(), ["arrivo_ospite:ada esempi", "arrivo_ospite:nico valeri"]);
  assert.deepEqual(copre("Arrival of Ada Esempi", "", nomi), ["arrivo_ospite:ada esempi"]);
  assert.deepEqual(copre("Arrivo ospiti", ""), ["arrivo_ospite"]);
});
test("una riga scritta vale in qualunque lingua di chi prepara", () => {
  const conv = tab("| 16:00 | Orchestra on the stand | | | |", "| 19:00 | Dinner | | | |", "| 21:00 | Concert | | | |");
  assert.deepEqual(chiavi(conv, { attori: { orchestra: true, service: true } }), ["arrivo_scarico", "palco_pronto", "smontaggio"]);
});
test("«Soundcheck» vale «Prova»", () => {
  assert.ok(!chiavi(tab("| 15:00 | Soundcheck | | | |"), { attori: { service: true } }).includes("prova"));
});
test("la cena nei Pasti conta: non se ne aggiunge una negli orari", () => {
  const t = (pasti) => chiavi("", {}, { pasti });
  assert.ok(!t("Cena orchestra: se ne occupa da chiarire").includes("cena_orchestra"));
  assert.ok(t("Cena orchestra: se ne occupa da chiarire").includes("cena_tecnici"));
  assert.deepEqual(t("Cena: 19:00, Pizzeria Alfa").filter((k) => /cena/.test(k)), []);
  assert.deepEqual(t("Cena · 12: 19:00, solo tecnici").filter((k) => /cena/.test(k)), ["cena_orchestra"]);
  assert.deepEqual(t("19 cena orchestra").filter((k) => /cena/.test(k)), ["cena_tecnici"]);
  assert.equal(t("Pranzo tecnici: 13:00").filter((k) => /cena/.test(k)).length, 2);
});
test("un pasto di un altro giorno non conta", () => {
  assert.ok(chiavi("", {}, { pasti: "Cena del 12/02: 19:00" }).includes("cena_orchestra"));
  assert.ok(!chiavi("", {}, { pasti: "Cena del 13/02: 19:00" }).includes("cena_orchestra"));
});
test("una giornata già scritta: si offrono solo le voci che mancano", () => {
  const conv = tab("| 14:00 | Scarico e montaggio | Service | Palco | |", "| 15:30 | Band a leggio | | Palco | |", "| 16:00 | Orchestra a leggio | | Palco | |",
    "| 18:45 | Cena orchestra | | | Chi se ne occupa? da chiarire |", "| 20:00 | Porte | | | |", "| 21:00 | Concerto | | | |");
  assert.deepEqual(chiavi(conv), ["palco_pronto", "cena_tecnici", "smontaggio"]);
  const r = prepara(conv);
  intatte(conv, r.testo);
  assert.deepEqual(colonna(r.testo, 1), ["Scarico e montaggio", "Palco pronto", "Band a leggio", "Orchestra a leggio", "Cena orchestra", "Cena dei tecnici", "Porte", "Concerto", "Smontaggio"]);
});

/* ── la riga veloce riempie la voce pronta ── */
const PRONTA = prepara("", {}).testo;
const riempi = (conv, scritta, o) => p(A.prontaRiempi(conv, scritta, opz(o)));
const riga = (t, cosa) => t.split("\n").find((r) => r.includes("| " + cosa + " |"));
test("due cene in attesa: si chiede quale, con le due candidate", () => {
  const r = riempi(PRONTA, "19 cena");
  assert.equal(r.tipo, "ambiguo");
  assert.deepEqual(r.candidati.map((c) => c.cosa), ["Cena dell'orchestra", "Cena dei tecnici"]);
  const scelta = p(A.prontaRiempiRiga(PRONTA, r.candidati[1].idx, "19 cena"));
  assert.equal(riga(scelta.testo, "Cena dei tecnici"), "| 19:00 | Cena dei tecnici | Service | dove da chiarire | |");
});
test("una sola candidata: si riempie e le altre righe restano byte per byte", () => {
  const r = riempi(PRONTA, "19 cena tecnici");
  assert.equal(r.tipo, "riempi");
  assert.equal(riga(r.testo, "Cena dei tecnici"), "| 19:00 | Cena dei tecnici | Service | dove da chiarire | |");
  assert.equal(r.testo.split("\n").length, PRONTA.split("\n").length);
  intatte(PRONTA.split("\n").filter((x) => x !== r.prima).join("\n"), r.testo);
});
test("le forme di riga veloce riempiono la voce giusta", () => {
  const casi = [["21:15 concerto", "Concerto"], ["15:00 band a leggio", "Band a leggio"], ["16 prova orchestra", "Orchestra a leggio"],
    ["9:00 scarico", "Arrivo e scarico"], ["23 smontaggio", "Smontaggio"], ["smontaggio alle 23", "Smontaggio"]];
  const conv = prepara("", { inizio: "" }).testo;
  for (const [scritta, cosa] of casi) {
    const r = riempi(conv, scritta);
    assert.equal(r && r.tipo, "riempi", scritta + " → " + JSON.stringify(r && r.tipo));
    assert.match(r.riga, new RegExp("^\\| \\d\\d:\\d\\d \\| " + cosa + " \\|"), scritta + " → " + r.riga);
  }
});
test("«a leggio» con band e orchestra in attesa: si chiede quale", () => {
  assert.equal(riempi(PRONTA, "15:00 a leggio").candidati.length, 2);
});
test("ciò che si è scritto in più non si perde: il posto va in Dove, il resto in Nota", () => {
  const a = riempi(PRONTA, "19:00 cena orchestra, foyer");
  assert.equal(a.riga, "| 19:00 | Cena dell'orchestra | Orchestra | foyer | |");
  const b = riempi(PRONTA, "19:00 cena tecnici pizzeria Alfa");
  assert.equal(b.riga, "| 19:00 | Cena dei tecnici | Service | pizzeria Alfa | |");
  const c = riempi(PRONTA, "19:00 cena orchestra, 30 persone");
  assert.equal(c.riga, "| 19:00 | Cena dell'orchestra | Orchestra | dove da chiarire | 30 persone |");
  const d = riempi(PRONTA.replace("| Band | Palco | |", "| Band | Palco | giacche |"), "15:00 band a leggio, dal retro");
  assert.equal(d.riga, "| 15:00 | Band a leggio | Band | Palco | giacche; dal retro |");
});
test("la nota «prima o dopo» cade quando arriva l'ora", () => {
  const conv = prepara("", { inizio: "19:00" }).testo;
  assert.equal(riempi(conv, "17:30 cena orchestra").riga, "| 17:30 | Cena dell'orchestra | Orchestra | dove da chiarire | |");
});
test("la data della riga resta", () => {
  const conv = prepara(DUE).testo;
  assert.match(riempi(conv, "15:00 band a leggio").riga, /^\| 13\/02 15:00 \| Band a leggio \|/);
});
test("ospite: nome intero o parte", () => {
  const conv = prepara("", { ospiti: ["Nico Valeri"] }).testo;
  for (const x of ["17:30 Nico Valeri", "17:30 arrivo Nico", "17:30 arrivo di Nico Valeri"]) assert.match(riempi(conv, x).riga, /\| 17:30 \| Arrivo di Nico Valeri \|/, x);
});
test("niente da riempire: nessun esito", () => {
  assert.equal(riempi(PRONTA, "cena"), null);                 /* senza ora */
  assert.equal(riempi(PRONTA, "porte 20"), null);             /* nessuna voce pronta di quel genere */
  assert.equal(riempi(PRONTA, "Parcheggio: retro"), null);
  assert.equal(riempi("", "19 cena"), null);
  assert.equal(riempi(tab("| 19:00 | Cena | | | |"), "19:30 cena"), null);   /* ha già un'ora: è un'altra riga */
  assert.equal(riempi("alle 15 prove", "16 prove"), null);
  assert.equal(riempi(PRONTA, "16 prove"), null);             /* con band e orchestra non c'è la voce «Prova» */
});

/* ── attore tolto (proposta della specifica) ── */
test("attore tolto: si propone di togliere solo le righe rimaste come nate", () => {
  let conv = prepara("", {}).testo;
  conv = conv.replace("| Service | Palco | |\n| da chiarire | Band", "| Service | Palco | due camion |\n| da chiarire | Band");
  const via = (attori) => p(A.prontaDaTogliere(conv, opz({ attori }))).map((x) => x.cod);
  assert.deepEqual(via({ orchestra: true, service: true }), ["band_leggio"]);
  assert.deepEqual(via({ band: true }), ["orchestra_leggio", "cena_orchestra", "cena_tecnici"]);   /* «Palco pronto» è stata toccata: resta */
  assert.deepEqual(via(TUTTI), []);
});

/* ── chi c'è, dal disegno e dall'organico: solo se sicuro ── */
const cose = (...tipi) => tipi.map((t, i) => ({ id: i + 1, type: t }));
const attori = (items, organico) => p(A.prontaAttori(items, organico));
test("dal disegno: orchestra con almeno otto archi, band con batteria più basso, chitarra o tastiere", () => {
  assert.deepEqual(attori(cose("vln1x2", "vln2x2", "violax2", "cellix2")).attori, { orchestra: true });
  assert.deepEqual(attori(cose("vlnpost", "vlnpost", "violapost", "violoncello")).attori, {});            /* quartetto: non si sa */
  assert.deepEqual(attori(cose("corno", "corno", "tromba", "tromba", "trombone", "trombone", "tuba", "flauto", "direttore")).attori, {});   /* banda di fiati: non si sa */
  assert.deepEqual(attori(cose("batteria", "bassstand")).attori, { band: true });
  assert.deepEqual(attori(cose("edrums", "stagepiano")).attori, { band: true });
  assert.deepEqual(attori(cose("batteria", "cantante")).attori, {});
  assert.deepEqual(attori(cose("gtstand", "bassstand", "cantante")).attori, {});
});
test("dal disegno: il coro solo se grande; un cantante o tre coristi non bastano", () => {
  assert.deepEqual(attori(cose(...Array(12).fill("corista"))).attori, { coro: true });
  assert.deepEqual(attori(cose("corista", "corista", "corista")).attori, {});
  assert.deepEqual(attori(cose("cantante", "direttore", "tecnico")).attori, {});
  assert.deepEqual(attori([]).attori, {});
  assert.deepEqual(attori(undefined, undefined), { attori: {}, ospiti: [], conta: {} });
});
test("quanti sono sul palco, per le voci dedotte", () => {
  const r = attori(cose("batteria", "bassstand", "gtstand", "vln1x2", "vln2x2", "violax2", "cellix2", "vlnpost"));
  assert.deepEqual(r.conta, { band: 3, orchestra: 9 });
});
test("dall'organico: ruoli scritti; il nome dell'ospite solo se c'è davvero", () => {
  const org = "| Ruolo | Nome | Note |\n|---|---|---|\n| Ospite | Nico Valeri | |\n| Ospite | da chiarire | |\n| Solista | Ada Esempi | |\n| Service | Service Alfa | |\n| Coro | Coro di prova | |\n| Batteria | Bruno | |\n| Basso | Carla | |";
  assert.deepEqual(attori([], org), { attori: { band: true, coro: true, service: true }, ospiti: ["Nico Valeri", "Ada Esempi"], conta: { band: 2 } });
});
test("dall'organico: gli archi scritti riga per riga fanno l'orchestra", () => {
  const org = "| Ruolo | Nome | Note |\n|---|---|---|\n" + ["Violino I", "Violino I", "Violino I", "Violino II", "Violino II", "Viola", "Violoncello", "Contrabbasso"].map((r, i) => "| " + r + " | Persona " + i + " | |").join("\n");
  assert.deepEqual(attori([], org).attori, { orchestra: true });
});
test("disegno e organico insieme: si sommano, non si contano doppi", () => {
  const r = attori(cose("batteria", "bassstand"), "| Ruolo | Nome | Note |\n|---|---|---|\n| Batteria | Bruno | |\n| Basso | Carla | |");
  assert.deepEqual(r.conta, { band: 2 });
});

/* ── la copia per il connettore ── */
test("la copia per il server (supabase/functions/_shared/scheda-pronta.js) dà gli stessi risultati", () => {
  const codice = readFileSync(join(root, "supabase/functions/_shared/scheda-pronta.js"), "utf8");
  const S = vm.createContext({});
  vm.runInContext(codice.replace(/^export .*$/gm, ""), S);
  const o = opz({ ospiti: ["Nico Valeri"], attori: { band: true, orchestra: true, coro: true, service: true } });
  for (const conv of ["", DUE, tab("| 19:00 | Cena | | | |", "| 21:00 | Concerto | | | |"), "testo libero"]) {
    for (const lang of ["it", "en"]) {
      const a = p(A.prontaPrepara({ convocazioni: conv }, { ...o, lang }));
      assert.deepEqual(p(S.prontaPrepara({ convocazioni: conv }, { ...o, lang })), a, conv + " " + lang);
    }
  }
  assert.deepEqual(p(S.prontaRiempi(PRONTA, "19 cena", o)), p(A.prontaRiempi(PRONTA, "19 cena", o)));
  assert.deepEqual(p(S.prontaAttori(cose("batteria", "bassstand"), "| Ruolo | Nome |\n|---|---|\n| Ospite | Nico |")), attori(cose("batteria", "bassstand"), "| Ruolo | Nome |\n|---|---|\n| Ospite | Nico |"));
});

/* ── casi emersi dalle mutazioni ── */
test("lo stesso ospite scritto due volte è uno solo", () => {
  const r = prepara("", { attori: {}, ospiti: ["Nico Valeri", " nico valeri "] });
  assert.equal(r.aggiunte.filter((v) => v.cod === "arrivo_ospite").length, 1);
});
test("più giorni: solo il giorno dopo è scritto → le voci del concerto vanno sopra, con la data", () => {
  const conv = tab("| 14/02 09:00 | Smontaggio impianto | | | |");
  const r = prepara(conv);
  intatte(conv, r.testo);
  assert.equal(colonna(r.testo, 1).at(-1), "Smontaggio impianto");
  assert.equal(colonna(r.testo, 0)[0], "13/02 da chiarire");
});
test("capo windows: anche le righe nuove lo portano", () => {
  const conv = TESTA.replace("\n", "\r\n") + "\r\n| 21:00 | Concerto | | | |\r\n";
  const r = prepara(conv);
  for (const riga of r.testo.split("\n").slice(0, -1)) assert.ok(riga.endsWith("\r"), JSON.stringify(riga));
});
test("«Arrivo di Nico» è l'arrivo di una persona, non lo scarico", () => {
  assert.deepEqual(copre("Arrivo di Nico"), []);
  assert.deepEqual(copre("Arrivo del pullman"), []);
});
test("un ospite convocato per le prove è già convocato", () => {
  assert.deepEqual(copre("Convocazione prove", "Nico Valeri", ["Nico Valeri"]).sort(), ["arrivo_ospite:nico valeri", "prova"]);
});
test("una riga pronta a cui si è cambiato il posto non è più «come nata»", () => {
  const conv = prepara("", {}).testo.replace("| Band | Palco |", "| Band | retro |");
  assert.deepEqual(p(A.prontaDaTogliere(conv, opz({ attori: { orchestra: true, service: true } }))), []);
});

test("le righe nuove sono «aperte»: nessuna domanda del piano si spegne, in italiano e in inglese", () => {
  const o = { oggi: "2027-01-02", evDate: "2027-02-13", evTime: "21:00", taglia: "T", palco: {} };
  const domande = (testo) => p(A.pianoDomande(testo ? [{ sezione: "convocazioni", testo }] : [], o)).chiedi.map((v) => v.cod);
  const vuote = domande("");
  assert.ok(vuote.includes("smontaggio") && vuote.includes("pasto_tecnici"));
  for (const lang of ["it", "en"]) {
    assert.deepEqual(domande(prepara("", { lang, attori: { band: true, orchestra: true, coro: true, service: true }, ospiti: ["Nico Valeri"] }).testo), vuote, lang);
  }
});

/* ── la rilettura indipendente della #768 (02/01/2027): otto punti ── */
const ordineDi = (conv, o) => { const r = prepara(conv, o); intatte(conv, r.testo); return colonna(r.testo, 1); };

test("rilettura 1 · «Arrivo» vale lo scarico solo da solo o con tecnici, service, furgone, materiale", () => {
  for (const x of ["Arrivo Mario", "Arrivo pubblico", "Arrivo in hotel", "Arrivo sindaco", "Arrivo a teatro"]) assert.deepEqual(copre(x), [], x);
  for (const x of ["Arrivo", "Arrivo tecnici", "Arrivo service", "Arrivo furgone", "Arrivo del camion", "Arrivo materiale", "Arrivo del furgone", "Arrival of the truck", "Gear arrival"]) assert.deepEqual(copre(x), ["arrivo_scarico"], x);
  for (const x of ["18:30 arrivo Mario", "19:30 arrivo pubblico", "18:00 arrivo in hotel", "17:00 arrivo sindaco"]) assert.equal(riempi(PRONTA, x), null, x);
});
test("rilettura 1 · l'ospite si riconosce anche da una parte del nome, se è di uno solo", () => {
  const nomi = ["Stef Burns", "Nico Valeri"];
  for (const [cosa, chi] of [["Arrivo Stef", ""], ["Arrivo Burns", ""], ["Stef", ""], ["Arrivo", "Stef"], ["Stef sul palco", ""]]) assert.deepEqual(copre(cosa, chi, nomi), ["arrivo_ospite:stef burns"], cosa + " / " + chi);
  assert.deepEqual(copre("Arrivo Nico", "", ["Nico Valeri", "Nico Esempi"]), []);
  assert.deepEqual(copre("Arrivo Nicola", "", ["Nico"]), []);
  assert.deepEqual(copre("Arrivo Nico Bianchi", "", nomi), []);
  assert.deepEqual(copre("Arrivo band", "", ["The Band"]), ["band_leggio"]);
  assert.deepEqual(ordineDi(tab("| 17:30 | Arrivo Stef | | | |"), { attori: {}, ospiti: nomi }).filter((c) => /Stef|Nico|scarico/.test(c)), ["Arrivo e scarico", "Arrivo Stef", "Arrivo di Nico Valeri"]);
  const conv = prepara("", { ospiti: ["The Band"] }).testo;
  assert.match(riempi(conv, "17:00 arrivo band", { ospiti: ["The Band"] }).riga, /Band a leggio/);
  assert.match(riempi(conv, "17:00 The Band", { ospiti: ["The Band"] }).riga, /Arrivo di The Band/);
});

test("rilettura 2 · il pranzo e le porte hanno il loro posto", () => {
  assert.deepEqual(ordineDi(tab("| 10:00 | Scarico | | | |", "| 13:00 | Pranzo | | | |", "| 20:00 | Porte | | | |", "| 21:00 | Concerto | | | |")),
    ["Scarico", "Palco pronto", "Pranzo", "Band a leggio", "Orchestra a leggio", "Cena dell'orchestra", "Cena dei tecnici", "Porte", "Concerto", "Smontaggio"]);
  assert.deepEqual(ordineDi(tab("| 13:00 | Pranzo | | | |", "| 20:30 | Porte | | | |")),
    ["Arrivo e scarico", "Palco pronto", "Pranzo", "Band a leggio", "Orchestra a leggio", "Cena dell'orchestra", "Cena dei tecnici", "Porte", "Concerto", "Smontaggio"]);
});
test("rilettura 2 · una cena con l'ora dopo l'inizio è dopo il concerto, e il concerto va al suo orario", () => {
  assert.deepEqual(ordineDi(tab("| 16:00 | Orchestra a leggio | | | |", "| 23:30 | Cena tecnici | | | |")),
    ["Arrivo e scarico", "Palco pronto", "Band a leggio", "Orchestra a leggio", "Cena dell'orchestra", "Concerto", "Cena tecnici", "Smontaggio"]);
  assert.deepEqual(ordineDi(tab("| 18:00 | Intervista radio | | | |", "| 22:30 | Rientro | | | |"), { attori: {} }),
    ["Intervista radio", "Arrivo e scarico", "Prova", "Concerto", "Smontaggio", "Rientro"]);
});

test("rilettura 3 · intestazione inglese: le righe vanno dopo il separatore, nella lingua di chi prepara", () => {
  const testa = "| Time | What | Who | Where | Notes |\n|---|---|---|---|---|";
  const r = prepara(testa, { lang: "en" });
  assert.ok(r.testo.startsWith(testa + "\n| to be confirmed | Arrival and load-in | Crew | Stage | |"), r.testo);
});
test("rilettura 3 · si rispetta l'ordine delle colonne dell'intestazione", () => {
  const righe = (conv, o) => prepara(conv, o).testo.split("\n").slice(2).map((x) => p(A.schedaCelle(x)));
  assert.deepEqual(righe("| Time | Who | What |\n|---|---|---|", { lang: "en" })[0], ["to be confirmed", "Crew", "Arrival and load-in"]);
  assert.deepEqual(righe("| Cosa | Ora |\n|---|---|")[0], ["Arrivo e scarico", "da chiarire"]);
  assert.deepEqual(righe("| Orario | Attività | Chi |\n|---|---|---|")[0], ["da chiarire", "Arrivo e scarico", "Service"]);
  const conv = "| Cosa | Ora |\n|---|---|\n| Band a leggio | da chiarire |\n| Concerto | 21:00 |";
  assert.ok(!mancanti(conv).mancanti.some((v) => v.cod === "band_leggio" || v.cod === "concerto"));
  assert.equal(riempi(conv, "15:00 band a leggio").riga, "| Band a leggio | 15:00 |");
});
test("rilettura 3 · intestazione che non si riconosce: errore, senza scrivere", () => {
  for (const conv of ["| Ora | Chi |\n|---|---|", "| Quando | Programma |\n|---|---|\n| 21:00 | Concerto |"]) {
    assert.deepEqual(mancanti(conv), { errore: "intestazione" }, conv);
    assert.deepEqual(prepara(conv), { errore: "intestazione" }, conv);
    assert.equal(riempi(conv, "19 cena"), null);
  }
});
test("rilettura 3 · una tabella senza intestazione resta com'era", () => {
  assert.ok(!chiavi("| 21:00 | Concerto | | | |").includes("concerto"));
});

test("rilettura 4 · «Inizio» e «Showtime» sono il concerto, «Get-out» lo smontaggio", () => {
  for (const x of ["Inizio", "Inizio ore 21", "Showtime", "Show time"]) assert.deepEqual(copre(x), ["concerto"], x);
  for (const x of ["Get-out", "Get out"]) assert.deepEqual(copre(x), ["smontaggio"], x);
  assert.ok(!copre("Inizio montaggio").includes("concerto"));
});
test("rilettura 4 · ciò che è già scritto a quell'ora: esito «presente», non una riga in più", () => {
  const conv = tab("| 21:00 | Concerto | | | |");
  assert.deepEqual(riempi(conv, "21:00 concerto"), { tipo: "presente", idx: 2, riga: "| 21:00 | Concerto | | | |", cosa: "Concerto" });
  assert.equal(riempi(conv, "21:00 inizio").tipo, "presente");
  assert.equal(riempi(PRONTA, "21:00 concerto").tipo, "presente");
  assert.equal(riempi(conv, "22:00 concerto"), null);
  assert.equal(riempi(conv, "21:00 concerto in piazza"), null);       /* c'è di più: non si perde */
  assert.match(riempi(prepara("", { inizio: "" }).testo, "21 inizio").riga, /^\| 21:00 \| Concerto \|/);
});

test("rilettura 5 · «Cena» vale le due cene solo se è per tutti: Chi vuoto o «Tutti» e nessun altro destinatario", () => {
  const due = ["cena_orchestra", "cena_tecnici"];
  for (const [cosa, chi] of [["Cena", "Diego"], ["Cena sponsor", ""], ["Cena con il sindaco", ""], ["Cena per la stampa", ""], ["Dinner with the mayor", ""]]) assert.deepEqual(copre(cosa, chi), [], cosa + " / " + chi);
  for (const [cosa, chi] of [["Cena", ""], ["Cena", "Tutti"], ["Cena", "da chiarire"], ["Cena per tutti", ""], ["Cena in pizzeria Alfa", ""], ["Cena per 30 persone", ""]]) assert.deepEqual(copre(cosa, chi), due, cosa + " / " + chi);
  assert.deepEqual(copre("Cena sponsor e tecnici"), ["cena_tecnici"]);
});

test("rilettura 6 · le righe del giorno dopo prima delle 05:00 sono del giorno del concerto", () => {
  const manca = (riga, o) => chiavi(tab("| 13/02 21:00 | Concerto | | | |", riga), o).includes("smontaggio");
  assert.equal(manca("| 14/02 00:30 | Smontaggio | | | |"), false);
  assert.equal(manca("| 14/02 04:59 | Smontaggio | | | |"), false);
  assert.equal(manca("| 14/02 05:00 | Smontaggio | | | |"), true);
  assert.equal(manca("| 12/02 00:30 | Smontaggio | | | |"), true);
  for (const [evDate, oggi, dopo] of [["2027-12-31", "2027-12-01", "01/01"], ["2027-02-28", "2027-02-01", "01/03"]]) {
    const g = evDate.slice(8) + "/" + evDate.slice(5, 7);
    assert.ok(!chiavi(tab("| " + g + " 21:00 | Concerto | | | |", "| " + dopo + " 00:30 | Smontaggio | | | |"), { evDate, oggi }).includes("smontaggio"), evDate);
  }
});

test("rilettura 7 · concerto dopo mezzanotte: l'ordine segue la serata e le cene ci sono", () => {
  assert.deepEqual(cene("00:30"), ["Cena dell'orchestra", "Cena dei tecnici", "Concerto"]);
  assert.deepEqual(ordineDi(tab("| 22:00 | Soundcheck | DJ | | |", "| 23:00 | Porte | | | |"), { inizio: "00:30" }),
    ["Arrivo e scarico", "Palco pronto", "Band a leggio", "Orchestra a leggio", "Soundcheck", "Cena dell'orchestra", "Cena dei tecnici", "Porte", "Concerto", "Smontaggio"]);
  assert.deepEqual(ordineDi(tab("| 23:00 | Porte | | | |", "| 00:30 | Concerto | | | |", "| 02:00 | Smontaggio | | | |"), { inizio: "00:30", attori: {} }),
    ["Arrivo e scarico", "Prova", "Porte", "Concerto", "Smontaggio"]);
});

test("rilettura 8 · evento e riga con ore vicine: l'ora non diventa ignota se la fascia della cena è la stessa", () => {
  const con = (ora, inizio) => mancanti(tab("| " + ora + " | Concerto | | | |"), { inizio });
  assert.equal(con("20:45", "21:00").inizio, "20:45");
  assert.equal(con("20:45", "21:00").mancanti.find((v) => v.cod === "cena_orchestra").celle.nota, "");
  assert.equal(con("20:00", "18:30").mancanti.find((v) => v.cod === "cena_orchestra").celle.nota, "prima o dopo, da chiarire");
  assert.equal(con("18:00", "21:00").mancanti.find((v) => v.cod === "cena_orchestra").celle.nota, "da chiarire se c'è");
  assert.equal(mancanti(tab("| 17:00 | Concerto | | | |", "| 21:00 | Concerto | | | |"), { inizio: "" }).inizio, "");
});

test("decisione · «Prova» o «Soundcheck» per tutti coprono i due «a leggio»; di altri no", () => {
  assert.deepEqual(chiavi(tab("| 15:00 | Soundcheck | | | |")).filter((k) => /leggio/.test(k)), []);
  assert.deepEqual(chiavi(tab("| 15:00 | Prova | Orchestra | | |")).filter((k) => /leggio/.test(k)), ["band_leggio"]);
  assert.deepEqual(copre("Prova luci"), ["prova"]);
  assert.deepEqual(copre("Prova microfoni", "Service"), ["prova"]);
  assert.equal(riempi(PRONTA, "16 prove"), null);       /* la riga veloce non scrive l'ora di una prova in «a leggio» */
  assert.equal(riempi(PRONTA, "16 soundcheck"), null);
});
test("rilettura 5 · una cena di altri non copre le nostre, ma tiene il posto di una cena nell'ordine", () => {
  for (const chi of ["Diego", ""]) {
    const cosa = chi ? "Cena" : "Cena sponsor";
    assert.deepEqual(ordineDi(tab("| 19:00 | " + cosa + " | " + chi + " | | |")),
      ["Arrivo e scarico", "Palco pronto", "Band a leggio", "Orchestra a leggio", cosa, "Cena dell'orchestra", "Cena dei tecnici", "Concerto", "Smontaggio"], cosa);
  }
});
test("rilettura 2 · la cena che manca va prima del concerto anche se l'altra è scritta dopo", () => {
  assert.deepEqual(ordineDi(tab("| 16:00 | Orchestra a leggio | | | |", "| 23:30 | Cena orchestra | | | |")),
    ["Arrivo e scarico", "Palco pronto", "Band a leggio", "Orchestra a leggio", "Cena dei tecnici", "Concerto", "Cena orchestra", "Smontaggio"]);
});
test("rilettura 2 · il concerto va dopo tutto ciò che ha un'ora precedente, anche non riconosciuto", () => {
  const c = ordineDi(tab("| 15:00 | Soundcheck | | | |", "| 18:00 | Intervista radio | | | |"), { attori: {} });
  assert.ok(c.indexOf("Concerto") > c.indexOf("Intervista radio"), c.join(" > "));
});
test("la voce nuova sta subito dopo la precedente, non subito prima della successiva", () => {
  const c = ordineDi(tab("| 15:00 | Band a leggio | | | |", "| da chiarire | Intervista radio | | | |", "| 21:00 | Concerto | | | |"));
  assert.equal(c.indexOf("Orchestra a leggio"), c.indexOf("Band a leggio") + 1, c.join(" > "));
});
test("riga veloce: con due ospiti dallo stesso nome si chiede quale", () => {
  const ospiti = ["Nico Valeri", "Nico Esempi"];
  const r = riempi(prepara("", { ospiti }).testo, "17:30 arrivo Nico", { ospiti });
  assert.equal(r.tipo, "ambiguo");
  assert.deepEqual(r.candidati.map((c) => c.cosa), ["Arrivo di Nico Valeri", "Arrivo di Nico Esempi"]);
});

/* ── il caso rimasto dopo la #768: una prova di qualcuno non è la convocazione di tutti ── */
test("una prova con un nome vale solo «Prova»; i due «a leggio» li copre la prova senza nomi o con «Tutti»", () => {
  const nomi = ["Stef Burns", "Nico Valeri"], TRE = ["band_leggio", "orchestra_leggio", "prova"];
  const casi = [
    ["Soundcheck Stef Burns", "", ["prova"]], ["Prova con Stef", "", ["prova"]], ["Prova", "Stef Burns", ["prova"]], ["Soundcheck", "Stef", ["prova"]],
    ["Prova con Mario", "", ["prova"]], ["Soundcheck DJ", "", ["prova"]],
    ["Soundcheck Nico e band", "", ["band_leggio", "prova"]], ["Soundcheck voci", "", ["prova"]], ["Soundcheck vocalist", "", ["prova"]], ["Prova cantanti", "", ["prova"]],
    ["Soundcheck orchestra e vocalist", "", ["orchestra_leggio", "prova"]], ["Soundcheck", "Vocalist", ["prova"]], ["Prova archi", "", ["orchestra_leggio", "prova"]], ["Prova coro", "", ["prova"]],
    ["Prova", "", TRE], ["Soundcheck", "Tutti", TRE], ["Prova generale", "", TRE], ["Prova con tutti", "", TRE], ["Dress rehearsal", "", TRE],
    ["Prove sul palco", "", TRE], ["Sound check ore 15", "", TRE],
    ["Soundcheck in teatro", "", TRE], ["Rehearsal on stage", "", TRE], ["Line check", "", TRE], ["Soundcheck Stef Burns", "Tutti", TRE],
    ["Prova microfoni", "", ["prova"]], ["Prova luci", "Tutti", ["prova"]],
  ];
  for (const [cosa, chi, atteso] of casi) assert.deepEqual(copre(cosa, chi, nomi).filter((k) => !/ospite/.test(k)).sort(), [...atteso].sort(), cosa + " / " + chi);
  assert.deepEqual(chiavi(tab("| 15:00 | Soundcheck Stef Burns | | | |"), { ospiti: ["Stef Burns"] }).filter((k) => /leggio/.test(k)), ["band_leggio", "orchestra_leggio"]);
});
