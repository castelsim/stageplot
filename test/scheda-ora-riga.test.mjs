/* L'ORA DENTRO UNA RIGA SCRITTA A PAROLE (31/12/2026): «cena: 19:30 al foyer» si cambia come il concerto, e nel testo cambia solo l'ora.
   La regola di che cosa è «l'ora della riga» è quella del server (0157, sp_orari_riga_pasto): nel dubbio si apre come testo. Dati inventati. */
import test from "node:test";
import assert from "node:assert/strict";
import { loadApp } from "./sandbox.mjs";

const A = loadApp();
const copia = (x) => (x === null || x === undefined ? x : JSON.parse(JSON.stringify(x)));

const LEGGE = [
  ["19:30 al foyer", "19:30", "", "al foyer"],
  ["19:30, al foyer", "19:30", "", "al foyer"],
  ["19:30", "19:30", "", ""],
  ["ore 19.30 in trattoria", "19:30", "", "in trattoria"],
  ["alle 13:00 al bar", "13:00", "", "al bar"],
  ["19:30-20:30 al foyer", "19:30", "20:30", "al foyer"],
  ["19:30 – 20:30", "19:30", "20:30", ""],
  ["dalle 12:00 alle 14:00 in mensa", "12:00", "14:00", "in mensa"],
  ["9:00 colazione in albergo", "09:00", "", "colazione in albergo"],
  ["20:00 — 40 persone", "20:00", "", "40 persone"],
];
const DUBBIO = [
  "19:30 o 20:00", "19:30, chiusura alle 22", "19:30, poi 21:00 il bis", "12.50 a testa", "19:30, 15 euro a testa", "€ 19.30",
  "al foyer", "", "17.04 al foyer", "entro le 19:30", "ristorante aperto fino 23:00", "7:00 pm", "19:30-20:30-21:00",
  "il bar chiude 18:00", "40 persone, 19:30", "12/12 19:30 al foyer", "25:00", "19:75",
];

test("l'ora di un pasto scritto a parole si legge", () => {
  for (const [testo, ora, fine, resto] of LEGGE) {
    const p = A.oraLeggi(testo);
    assert.ok(p, testo);
    assert.equal(p.ora, ora, testo); assert.equal(p.fine, fine, testo); assert.equal(p.resto, resto, testo);
  }
});

test("nel dubbio niente: la riga si apre come testo", () => {
  for (const testo of DUBBIO) assert.equal(A.oraLeggi(testo), null, testo);
});

test("riscritta senza cambiare niente è identica", () => {
  for (const [testo] of LEGGE) { const p = A.oraLeggi(testo); assert.equal(A.oraScrivi(p, p.ora, p.fine, p.resto), testo); }
});

test("cambiando l'ora cambia solo l'ora", () => {
  const cambia = (testo, ora, fine) => { const p = A.oraLeggi(testo); return A.oraScrivi(p, ora, fine === undefined ? p.fine : fine, p.resto); };
  assert.equal(cambia("19:30 al foyer", "20:00"), "20:00 al foyer");
  assert.equal(cambia("ore 19.30 in trattoria", "19:45"), "ore 19.45 in trattoria");
  assert.equal(cambia("19:30-20:30 al foyer", "20:00"), "20:00-20:30 al foyer");
  assert.equal(cambia("19:30 – 20:30", "19:30", "21:00"), "19:30 – 21:00");
  assert.equal(cambia("19:30 al foyer", "19:30", "21:00"), "19:30-21:00 al foyer");
  assert.equal(cambia("19:30-20:30, al foyer", "19:30", ""), "19:30, al foyer");
  assert.equal(cambia("dalle 12:00 alle 14:00 in mensa", "12:15"), "dalle 12:15 alle 14:00 in mensa");
  assert.equal(cambia("9:00 in albergo", "09:15"), "09:15 in albergo");
});

test("cambiando le altre parole l'ora resta com'era scritta", () => {
  const p = A.oraLeggi("9:00 in albergo");
  assert.equal(A.oraScrivi(p, p.ora, p.fine, "in sala"), "9:00 in sala");
  const q = A.oraLeggi("ore 19.30");
  assert.equal(A.oraScrivi(q, q.ora, q.fine, "al foyer"), "ore 19.30 al foyer");
});

test("il secondo orario dubbio, i turni e le ore a una cifra: si apre come testo", () => {
  for (const x of ["19:30 - 20 al foyer", "19:30 / 20", "19:30 e 21 secondo turno", "19:30, secondo turno", "1:15 di pausa", "prove alle 17:00 in sala"]) assert.equal(A.oraLeggi(x), null, x);
  assert.ok(A.oraLeggi("20:00 — 40 persone")); assert.ok(A.oraLeggi("00:30 al foyer"));
});

test("anche l'etichetta conta, come nel server", () => {
  for (const et of ["Prenotare entro", "Cucina chiude", "prezzo a testa"]) assert.equal(A.oraLeggi("12:00", et), null, et);
  assert.ok(A.oraLeggi("12:00", "pranzo"));
});

test("l'ora si può togliere: resta il resto", () => {
  const e = foglio("pasti", "cena: 19:30 al foyer");
  e.campi.ora = ""; assert.equal(A.oraRigaNo(e), ""); A.oraRigaScrivi(e);
  assert.equal(salvata(e), "cena: al foyer");
  e.campi.ora = "20:00"; A.oraRigaScrivi(e); assert.equal(salvata(e), "cena: 20:00 al foyer");
});

test("nel campo dell'ora un giorno non entra", () => {
  const e = foglio("pasti", "cena: ore 19.30 al foyer");
  e.campi.ora = "31/12 20:00"; assert.ok(A.oraRigaNo(e));
});

test("«Annulla» resta anche quando l'altra riga segue", () => {
  const v = { id: "p1", tipo: "pasto", testo: "cena: 19:30 al foyer" }, g = { voce: { id: "o1", tipo: "orario", testo: "| 19:30 | cena |  |  |  |", ora: "19:30" } };
  const r = copia(A.orariRitorno(v, g, [{ op: "cambia", campi: { testo: "cena: 20:00 al foyer" } }, { op: "cambia", campi: { ora: "20:00" }, gemello: "segue" }]));
  assert.deepEqual(r.map((o) => [o.id, o.campi]), [["p1", { testo: "cena: 19:30 al foyer" }], ["o1", { ora: "19:30" }]]);
});

test("«Aggiungi l'ora»: solo per un pasto che non ne ha", () => {
  assert.equal(A.oraAggiungi("cena", "al foyer", "19:30"), "19:30, al foyer");
  assert.equal(A.oraAggiungi("cena", "", "19:30"), "19:30");
  for (const [et, testo] of [["cena", "19:30 o 20:00"], ["cena", "alle 20"], ["se ne occupa", "il teatro"], ["cena", "12.50 a testa"], ["cena", "15 euro a testa"], ["cena", "al foyer, 4 o 5 persone"], ["cena", "al foyer, 12,50 a persona"]]) assert.equal(A.oraAggiungi(et, testo, "19:30"), null, et + " " + testo);
});

/* dentro il foglio: aprire, toccare, salvare */
function foglio(sez, testo) {
  const e = { sez, riga: testo, tipo: sez === "pasti" ? "etic" : "libera", campi: null };
  const c = copia(A.pianoCampi(sez, testo, null));
  e.tipo = c.tipo; e.campi0 = c.campi; e.campi = Object.assign({}, c.campi);
  A.oraRigaApri(e);
  return e;
}
const salvata = (e) => A.pianoRigaModifica(e.riga, { tipo: e.tipo, col: null, campi: e.campi0 }, e.campi);

test("aprire e salvare senza toccare non cambia la riga", () => {
  for (const r of ["cena: 19:30 al foyer", "- cena: ore 19.30, al foyer  ", "cena:  19:30-20:30", "cena: al foyer", "19:00 prove", "cena: 19:30 o 20:00"]) {
    const e = foglio(r.includes(":") && !/^\d/.test(r) ? "pasti" : "convocazioni", r);
    assert.equal(salvata(e), r, r);
  }
});

test("il foglio di «cena: 19:30 al foyer» ha l'ora e il posto; cambiando l'ora cambia solo quella", () => {
  const e = foglio("pasti", "cena: 19:30 al foyer");
  assert.equal(e.campi.ora, "19:30"); assert.equal(e.campi.resto, "al foyer"); assert.ok(e.orario);
  e.campi.ora = "20:00"; A.oraRigaScrivi(e);
  assert.equal(salvata(e), "cena: 20:00 al foyer");
});

test("una riga dubbia non ha il campo dell'ora", () => {
  const e = foglio("pasti", "cena: 19:30 o 20:00");
  assert.ok(!e.orario); assert.ok(!("ora" in e.campi));
});

test("ora scritta male: non si salva e si dice", () => {
  const e = foglio("pasti", "cena: 19:30 al foyer");
  e.campi.ora = "19:"; A.oraRigaScrivi(e);
  assert.ok(A.oraRigaNo(e));
  assert.equal(e.campi.testo, "19:30 al foyer", "con un'ora a metà il testo resta com'era");
  e.campi.ora = "1945"; assert.equal(A.oraRigaNo(e), ""); A.oraRigaScrivi(e);
  assert.equal(salvata(e), "cena: 19:45 al foyer");
  e.campi.fine = "19:00"; assert.ok(A.oraRigaNo(e), "la fine prima dell'inizio");
});

test("il pasto che sta anche negli orari con la stessa ora segue", () => {
  const e = foglio("pasti", "cena: 19:30 al foyer");
  e.voce = { id: "p1", tipo: "pasto" }; e.gemello = { mia: "19:30", ora: "19:30", voce: { id: "o1" } };
  e.campi.ora = "20:00"; A.oraRigaScrivi(e);
  const ops = copia(A.orariOpsGemello(e, [{ op: "cambia", id: "p1", campi: { testo: "cena: 20:00 al foyer" } }]));
  assert.deepEqual(ops[1], { op: "cambia", id: "o1", campi: { ora: "20:00" }, gemello: "segue" });
  e.gemello.ora = "19:00";
  assert.equal(A.orariOpsGemello(e, [{ op: "cambia", id: "p1", campi: { testo: "x" } }]).length, 1, "ore diverse: non si sceglie");
});

/* Dalla riga sotto la Giornata: ora + pasto va nei Pasti, qualunque cosa segua, tranne ciò che non è un pasto. */
test("ora e pasto vanno nei Pasti anche con un nome di locale", () => {
  for (const x of ["12:00 pranzo pizzeria capriccio", "12 pranzo pizzeria capriccio", "pranzo alle 12 pizzeria capriccio", "20:00 cena ristorante Alfa", "13:00 pranzo bar Centrale", "20:00 cena Da Gigi", "19:30 cena tecnici Trattoria Esempio", "19:00 cena (12 persone, vegetariani)", "19:00 cena. Se ne occupa Ada", "19:00 cena al sacco", "12:30 lunch Pizza Place"]) {
    const s = A.pianoSmista(x);
    assert.equal(s.sez, "pasti", x);
    const riga = A.pianoScritta(x, "pasti");
    assert.match(riga, /^[^:]+: \d\d:\d\d/, x);
  }
  assert.equal(A.pianoScritta("12:00 pranzo pizzeria capriccio", "pasti"), "pranzo: 12:00, pizzeria capriccio");
});

test("ciò che non è un pasto resta negli orari", () => {
  for (const x of ["19:00 cena, puntamento luci", "12:00 lunch break", "13:00 pranzo, pausa", "19:00 cena, poi prove", "19:00 cena prima del concerto", "19:00 cena, al termine concerto", "19:00 cena, accordatura pianoforte", "18:00 dinner, changeover", "19:00 snack bar chiuso", "19:00 cena-buffet", "19:00 cena?", "19:00 cena, da prenotare", "19:00 cena tecnici, orchestra a leggio", "00:30 cena", "19:00 cena, riunione capi", "19:00 cena, cambio palco"]) {
    assert.equal(A.pianoSmista(x).sez, "convocazioni", x);
  }
});

/* Rilettura del 31/12: i cinque punti corretti. */
const TAB = "| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n";
function conScheda(pasti, convocazioni, righe = true) {
  const B = loadApp(); for (const k of ["schedaDisegna", "schedaPiede", "schedaCopiaSalva", "schedaAvviso", "giornataQuartoStato"]) B[k] = () => {};
  B.schedaSola = () => false; B.schedaPieno = () => false;
  const S = { pasti, convocazioni }, V = { pasti: 1, convocazioni: 1 }; let rev = 1;
  const voci = () => S.convocazioni.split("\n").map((t, i) => ({ t, i })).filter((x) => x.i > 1 && x.t.startsWith("|")).map((x) => { const c = x.t.split("|").map((y) => y.trim()); return { id: "o" + x.i, tipo: "orario", testo: x.t, ora: c[1], cosa: c[2], chi: c[3], dove: c[4], nota: c[5] }; })
    .concat(S.pasti.split("\n").map((t, i) => ({ id: "p" + i, tipo: "pasto", testo: t })).filter((v) => v.testo.trim()));
  const elenco = () => Object.keys(S).map((k) => ({ sezione: k, testo: S[k], versione: V[k] }));
  B.schedaRpc = (f, p, cb) => {
    if (f === "spazio_leggi") return cb({ ok: true, versione: V.pasti + V.convocazioni, voci: voci() });
    if (f === "spazio_modifica") {
      for (const o of p.p_operazioni) { const k = o.id[0] === "p" ? "pasti" : "convocazioni", r = S[k].split("\n"), i = +o.id.slice(1); r[i] = o.campi.testo || r[i].replace(/\d\d:\d\d/, o.campi.ora); S[k] = r.join("\n"); V[k]++; }
      rev++; return cb({ ok: true, versione: V.pasti + V.convocazioni, revisione: rev, voci: voci(), sezioni: Object.keys(S).map((k) => ({ sezione: k, versione: V[k] })) });
    }
    if (f === "scheda_aggiorna") { S[p.p_sezione] = p.p_testo; V[p.p_sezione]++; return cb({ ok: true, versione: V[p.p_sezione] }); }
  };
  B.schedaLeggi = (cb) => { B.SC.sezioni = elenco(); if (cb) cb(); };
  B.SC = { id: "x", uid: "u", vista: "lista", sezioni: elenco(), orari: righe ? { versione: 2, voci: voci() } : null };
  return { B, S };
}

test("la frase dopo il salvataggio di un pasto con la riga gemella dice l'ora nuova", () => {
  const { B, S } = conScheda("cena: 19:30 al foyer", TAB + "| 19:30 | cena |  |  |  |");
  B.schedaVoceApri("pasti", "pasti", 0); B.schedaVoceCampo("ora", "20:00"); B.schedaVoceSalva();
  assert.equal(S.pasti, "cena: 20:00 al foyer");
  assert.ok(B.SC.cambio, "resta «Annulla»");
  assert.match(B.SC.cambio.frase, /20:00/); assert.doesNotMatch(B.SC.cambio.frase, /\{ora\}/);
});

test("una fascia già scritta male non impedisce di cambiare il posto", () => {
  for (const testo of ["12:00-1:30 in mensa", "19:30-19:00 in mensa"]) {
    const { B, S } = conScheda("pranzo: " + testo, "", false);
    B.schedaVoceApri("pasti", "pasti", 0); B.schedaVoceCampo("resto", "al bar"); B.schedaVoceSalva();
    assert.equal(S.pasti, "pranzo: " + testo.replace("in mensa", "al bar"));
  }
});

test("orari senza tabella: la riga si apre come prima, senza il foglio dell'ora che il server rifiuterebbe", () => {
  const { B } = conScheda("", "20:00 concerto\n18:00 prove", false);
  B.schedaVoceApri("convocazioni", "convocazioni", 0);
  assert.ok(B.SC.ed); assert.ok(!B.SC.ed.orario);
});

test("«Aggiungi l'ora» non si offre se un'ora c'è già, scritta in un altro modo", () => {
  for (const t of ["al foyer h 21", "al foyer, h21", "dalle 20", "verso le 20", "7 pm", "alle otto", "20 al foyer", "venerdì 12–14", "al foyer 20h"])
    assert.equal(A.oraAggiungi("cena", t, "19:30"), null, t);
  for (const t of ["in trattoria", "40 persone, al foyer", "al 22 di via Roma", "per le 40 persone", ""])
    assert.ok(A.oraAggiungi("cena", t, "19:30"), t);
});

test("catering e bar che lavorano restano negli orari; le insegne con «luci» e «cambio» vanno nei Pasti", () => {
  for (const x of ["18:00 catering allestisce sala", "09:00 catering arriva", "17:00 snack bar aperto", "19:00 cena, luci", "19:00 cena, cambio palco", "19:00 cena, puntamento luci"])
    assert.equal(A.pianoSmista(x).sez, "convocazioni", x);
  for (const x of ["20:00 cena Ristorante Le Luci", "20:00 cena Trattoria al Cambio", "20:00 cena all'aperto", "20:00 cena, DJ set", "20:00 cena, trasferimento in hotel"])
    assert.equal(A.pianoSmista(x).sez, "pasti", x);
});
