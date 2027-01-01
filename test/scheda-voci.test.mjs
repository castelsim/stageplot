/* VOCI A DUE COLONNE (31/12/2026): Logistica, Pasti e Info si modificano «Voce | Testo»; il testo salvato resta «Voce: testo».
   Qui la regola che conta: non si perde mai un testo. Tutti i dati sono inventati. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadApp } from "./sandbox.mjs";

const A = loadApp();
const modello = (t, sez = "logistica") => A.vociModello(sez, t);
const andata = (t, sez) => A.vociTesto(modello(t, sez));
/* gli oggetti del sandbox hanno un altro prototipo: per i confronti si passano dal JSON */
const piano = (x) => JSON.parse(JSON.stringify(x));
const righe = (m) => piano(m.righe.filter((r) => r.k === "riga").map((r) => [r.campi.etichetta, r.campi.testo]));
const indice = (m, voce) => m.righe.findIndex((r) => r.k === "riga" && r.campi.etichetta === voce);
const indiceTesto = (m, t) => m.righe.findIndex((r) => r.k === "riga" && r.campi.testo === t);

const TESTI = {
  semplice: "Parcheggio: dietro al teatro\nCamerini: primo piano",
  vuoto: "",
  soloSpazi: "   \n \n",
  capoInFondo: "Parcheggio: dietro\n",
  capiInTesta: "\n\nParcheggio: dietro\n\n\nHotel: albergo prova",
  crlf: "Parcheggio: dietro\r\nHotel: prova\r\n",
  titoli: "## Sabato\nScarico: porta laterale\n\n## Domenica\nScarico: dal cortile",
  elenco: "- Parcheggio: dietro\n* Camerini: primo piano\n• Hotel: prova",
  rientri: "Pranzo:\n  - tecnici: 13:00\n  - orchestra: 13:30\n\tCena: 20:00",
  spaziInCoda: "Parcheggio: dietro   \nHotel:    prova\t",
  dueSpazi: "Parcheggio:   dietro al teatro",
  senzaVoce: "il camion entra dal cortile\nchiedere in biglietteria",
  senzaSpazio: "Parcheggio:dietro\nZTL:",
  duePuntiNelTesto: "Scarico: porta B: suonare: due volte",
  web: "https://example.org/mappa?a=1:2\nMappa: https://example.org/x:y\nwww.example.org",
  orari: "13:30 arrivo\nore 9:00 - 10:00 scarico",
  vuotaConDuePunti: "Camerini:\nHotel: \nAltro:",
  note: "Parcheggio: dietro\n- 12/12/2026 10:30 — il parcheggio è chiuso\n  › usare quello davanti\n  › chiedere al custode\n- 13/12 09:00 — riaperto",
  noteInMezzo: "Parcheggio: dietro\n\n- 12/12/2026 10:30 — nota\n\nHotel: prova",
  grassetto: "**Parcheggio**: dietro\n**Importante** suonare\n__Hotel__: prova",
  righello: "Parcheggio: dietro\n---\nHotel: prova\n***",
  telefoni: "Referente: Persona Prova, +39 000 000 0000\nHotel: ••• 4567",
  lunga: "Scarico: " + "porta laterale su via di prova, ".repeat(30),
  oltre60: "Questa è una frase molto lunga che precede i due punti e non è certo una voce: testo",
  barre: "Parcheggio: lato A | lato B\nvoce | con barra: testo",
  unicode: "Città: Città di Prova 🎻\nRéception: à côté — «qui»",
  soloDuePunti: ":\n: testo\n-\n- \n*\n•",
};
const TABELLE = {
  tabella: "| Voce | Testo |\n|---|---|\n| Scarico | porta |",
  mista: "Parcheggio: dietro\n\n| a | b |\n|---|---|",
  mozza: "Parcheggio: dietro\n| riga senza chiusura",
  codice: "```\nParcheggio: x\n```",
  ritornoSolo: "Parcheggio: dietro\rHotel: prova",
};

test("andata e ritorno: aprire e salvare senza toccare nulla ridà il testo identico", () => {
  for (const [nome, t] of Object.entries({ ...TESTI, ...TABELLE }))
    for (const sez of ["logistica", "pasti", "info"]) assert.equal(andata(t, sez), t, nome + " in " + sez);
});

test("andata e ritorno su migliaia di testi composti a caso", () => {
  const pezzi = ["Parcheggio", ":", ": ", " ", "  ", "\t", "-", "- ", "* ", "• ", "#", "## ", "›", "|", "\n", "\n", "\n", "\r\n", "dietro", "13:30", "12/12 10:00 — ", "http://x.y", "**", "---", "```", "è", "—", ",", "(", "pranzo tecnici", "parcheggio "];
  let seme = 12345; const caso = (n) => { seme = (seme * 1103515245 + 12345) % 2147483648; return Math.floor(seme / 65536) % n; };
  for (let k = 0; k < 6000; k++) {
    let t = ""; const lungo = caso(25); for (let i = 0; i < lungo; i++) t += pezzi[caso(pezzi.length)];
    const sez = ["logistica", "pasti", "info"][k % 3];
    assert.equal(andata(t, sez), t, JSON.stringify(t));
  }
});

test("le sezioni che non si dividono in sicurezza si dichiarano: tabelle, blocchi di codice, ritorni a capo anomali", () => {
  for (const [nome, t] of Object.entries(TABELLE)) assert.notEqual(modello(t).perche, "", nome);
  for (const [nome, t] of Object.entries(TESTI)) assert.equal(modello(t).perche, "", nome);
});

test("solo Logistica, Pasti e Info si modificano a voci", () => {
  assert.deepEqual(["info", "logistica", "pasti", "note", "post_concerto", "scaletta", "convocazioni"].filter((s) => A.vociSezione(s)), ["info", "logistica", "pasti"]);
});

test("titoli, note e righe vuote non diventano righe da scrivere", () => {
  assert.deepEqual(righe(modello(TESTI.note)), [["Parcheggio", "dietro"]]);
  assert.deepEqual(righe(modello(TESTI.titoli)), [["Scarico", "porta laterale"], ["Scarico", "dal cortile"]]);
});

test("la voce si legge come nella pagina principale: indirizzi web e orari restano testo", () => {
  assert.deepEqual(righe(modello("https://example.org/a\n13:30 arrivo\nScarico: porta B: due volte")), [["", "https://example.org/a"], ["", "13:30 arrivo"], ["Scarico", "porta B: due volte"]]);
});

test("cambiare una casella cambia solo quella riga", () => {
  for (const [nome, t] of Object.entries(TESTI)) {
    const base = t.split("\n");
    modello(t).righe.forEach((r, i) => {
      if (r.k !== "riga") return;
      const m = modello(t); A.vociImposta(m, i, "testo", "nuovo testo");
      const dopo = A.vociTesto(m).split("\n");
      assert.equal(dopo.length, base.length, nome);
      dopo.forEach((x, j) => { if (j !== i) assert.equal(x, base[j], nome + " riga " + j); });
      assert.match(dopo[i], /nuovo testo/, nome);
    });
  }
});

test("cambiare e rimettere com'era non lascia differenze", () => {
  const t = TESTI.spaziInCoda, m = modello(t);
  A.vociImposta(m, 0, "testo", "altro"); A.vociImposta(m, 0, "testo", "dietro");
  assert.equal(A.vociTesto(m), t);
});

test("i due punti li mette l'app; rientro e punto elenco restano", () => {
  const m = modello("  - il camion entra dal cortile");
  A.vociImposta(m, 0, "etichetta", "Scarico");
  assert.equal(A.vociTesto(m), "  - Scarico: il camion entra dal cortile");
});

test("una voce scritta con i due punti o le barre non rompe la riga", () => {
  const m = modello("");
  const i = A.vociAggiungi(m, "");
  A.vociImposta(m, i, "etichetta", "Porta: B | C"); A.vociImposta(m, i, "testo", "dietro");
  assert.equal(A.vociTesto(m), "Porta  B   C: dietro");
});

test("una riga nuova lasciata vuota non finisce nel concerto, con o senza voce", () => {
  for (const t of ["", "  \n", "Parcheggio: dietro", "Parcheggio: dietro\n"]) {
    const m = modello(t);
    A.vociAggiungi(m, "ZTL"); A.vociAggiungi(m, "");
    assert.equal(A.vociTesto(m), t);
  }
});

test("la riga nuova va dopo le altre voci e prima delle note accodate", () => {
  const m = modello(TESTI.note);
  A.vociImposta(m, A.vociAggiungi(m, "Hotel"), "testo", "albergo prova");
  A.vociImposta(m, A.vociAggiungi(m, "ZTL"), "testo", "serve il permesso");
  const r = A.vociTesto(m).split("\n");
  assert.deepEqual(r.slice(0, 4), ["Parcheggio: dietro", "Hotel: albergo prova", "ZTL: serve il permesso", "- 12/12/2026 10:30 — il parcheggio è chiuso"]);
  assert.equal(r.length, TESTI.note.split("\n").length + 2);
});

test("in una sezione vuota le righe nuove non lasciano righe bianche", () => {
  const m = modello("  \n");
  A.vociImposta(m, A.vociAggiungi(m, "Hotel"), "testo", "prova");
  assert.equal(A.vociTesto(m), "Hotel: prova");
});

test("svuotare il testo toglie la riga; una riga che era già senza testo resta", () => {
  const m = modello("Camerini:\nHotel: prova\nZTL: si");
  A.vociImposta(m, 1, "testo", "  ");
  assert.equal(A.vociTesto(m), "Camerini:\nZTL: si");
});

test("la × toglie solo la sua riga", () => {
  const m = modello(TESTI.note);
  A.vociTogli(m, 0);
  assert.equal(A.vociTesto(m), TESTI.note.split("\n").slice(1).join("\n"));
  const n = modello("Parcheggio: a\nHotel: b\n"); A.vociTogli(n, 1); A.vociTogli(n, 0);
  assert.equal(A.vociTesto(n), "");
});

test("si propongono solo le voci che mancano", () => {
  const nomi = (t, sez) => piano(A.vociMancanti(modello(t, sez))).map((v) => v.nome);
  assert.deepEqual(nomi("", "logistica"), ["Scarico", "Parcheggio", "ZTL", "Camerini", "Hotel", "Referente", "Rete elettrica", "Wi-Fi"]);
  assert.deepEqual(nomi("Camerini artisti: su\nalbergo: prova\nparcheggio dietro\nCorrente: 16 A", "logistica"), ["Scarico", "ZTL", "Referente", "Wi-Fi"]);
  assert.ok(nomi("", "pasti").includes("Cena"));
  assert.ok(nomi("", "info").includes("Luogo"));
  const m = modello(""); A.vociAggiungi(m, "Hotel");
  assert.ok(!piano(A.vociMancanti(m)).some((v) => v.nome === "Hotel"), "una riga aggiunta e ancora vuota conta");
});

test("il suggerimento in grigio è voce per voce e non si salva", () => {
  assert.match(A.vociSuggerimento("logistica", "ZTL"), /permesso.*targa/i);
  assert.match(A.vociSuggerimento("logistica", "camerini artisti"), /quanti/i);
  assert.notEqual(A.vociSuggerimento("logistica", "Referente"), A.vociSuggerimento("logistica", "Hotel"));
  assert.ok(A.vociSuggerimento("logistica", "Voce inventata").length > 0);
});

test("una voce nota senza due punti viene proposta, con le parole di chi scrive", () => {
  const casi = [
    ["logistica", "parcheggio dietro al teatro", "Parcheggio", "dietro al teatro"],
    ["logistica", "Albergo Prova, via di Prova 1", "Albergo", "Prova, via di Prova 1"],
    ["logistica", "ZTL - serve il permesso", "ZTL", "serve il permesso"],
    ["logistica", "parcheggio:dietro", "Parcheggio", "dietro"],
    ["logistica", "rete elettrica 16 A sul fondo", "Rete elettrica", "16 A sul fondo"],
    ["logistica", "Wifi teatroprova", "Wifi", "teatroprova"],
    ["logistica", "camerini artisti primo piano", "Camerini artisti", "primo piano"],
    ["pasti", "pranzo tecnici alle 13", "Pranzo tecnici", "alle 13"],
    ["info", "luogo Teatro di Prova", "Luogo", "Teatro di Prova"],
  ];
  for (const [sez, riga, voce, testo] of casi)
    assert.deepEqual(piano(A.vociProposta(modello(riga, sez), 0)), { etichetta: voce, testo }, riga);
});

test("nel dubbio nessuna proposta", () => {
  for (const riga of ["parcheggio", "Camerini e bagni al primo piano", "Scarico-merci sul retro", "il parcheggio è dietro", "Hotel di Prova", "parcheggiare dietro", "Scarico: porta", "cena alle 20"])
    assert.equal(A.vociProposta(modello(riga), 0), null, riga);
});

test("la proposta non tocca il testo finché non si dice sì", () => {
  const t = "parcheggio dietro al teatro\nHotel: prova", m = modello(t);
  assert.ok(A.vociProposta(m, 0));
  assert.equal(A.vociTesto(m), t);
  A.vociAccetta(m, 0);
  assert.equal(A.vociTesto(m), "Parcheggio: dietro al teatro\nHotel: prova");
  const n = modello(t); A.vociRifiuta(n, 0);
  assert.equal(A.vociProposta(n, 0), null);
  assert.equal(A.vociTesto(n), t);
});

const INCOLLATO = "parcheggio dietro al teatro\ncamerini: primo piano\n\nchiedere in biglietteria\n- Hotel Prova\n[12/12/26, 10:00] Persona: ci vediamo\n## Domenica";

test("incollando più righe nessuna si perde e niente si divide da solo", () => {
  const m = modello("Scarico: porta laterale"), i = A.vociAggiungi(m, "");
  assert.ok(A.vociIncolla(m, i, "testo", "", INCOLLATO, ""));
  const tutto = A.vociTesto(m);
  assert.equal(tutto.split("\n")[0], "Scarico: porta laterale");
  for (const riga of INCOLLATO.split("\n").filter(Boolean)) assert.ok(tutto.includes(riga), riga);
  assert.ok(A.vociProposta(m, indiceTesto(m, "parcheggio dietro al teatro")), "la proposta c'è");
});

test("la prima riga incollata riempie la casella dove si incolla, le altre diventano righe", () => {
  const m = modello("Camerini: su"), i = A.vociAggiungi(m, "Scarico");
  A.vociIncolla(m, i, "testo", "", "porta laterale\r\ndalle 14\n", "");
  assert.equal(A.vociTesto(m), "Camerini: su\nScarico: porta laterale\ndalle 14");
});

test("incollare in mezzo a un testo non perde ciò che c'era prima e dopo il cursore", () => {
  const m = modello("Scarico: porta laterale\nHotel: prova");
  A.vociIncolla(m, 0, "testo", "porta ", "B\nsuonare", "laterale");
  const t = A.vociTesto(m);
  assert.equal(t, "Scarico: porta B\nsuonarelaterale\nHotel: prova");
});

test("incollare nella casella Voce non cancella la riga che c'era", () => {
  const m = modello("Scarico: porta");
  A.vociIncolla(m, 0, "etichetta", "Sca", "uno\ndue", "rico");
  const t = A.vociTesto(m);
  for (const x of ["Scarico: porta", "uno", "due"]) assert.ok(t.includes(x), x);
});

test("un incollato di una riga sola lo gestisce la casella", () => {
  const m = modello("Scarico: porta");
  assert.equal(A.vociIncolla(m, 0, "testo", "", "una riga sola", ""), null);
  assert.equal(A.vociIncolla(m, 0, "testo", "", "una riga sola\n\n", ""), null);
});

test("una tabella incollata resta intera e la sezione passa al testo", () => {
  const m = modello("Hotel: prova"), i = A.vociAggiungi(m, "");
  A.vociIncolla(m, i, "testo", "", "| a | b |\n|---|---|\n| c | d |", "");
  assert.equal(A.vociTesto(m), "Hotel: prova\n| a | b |\n|---|---|\n| c | d |");
  assert.notEqual(modello(A.vociTesto(m)).perche, "");
});

test("ciò che l'app scrive si rilegge uguale: ogni riga compilata è una voce della pagina", () => {
  const m = modello("");
  for (const v of piano(A.vociMancanti(m))) A.vociImposta(m, A.vociAggiungi(m, v.nome), "testo", "prova " + v.nome);
  const lette = piano(A.pianoVoci(A.vociTesto(m)));
  assert.equal(lette.length, 8);
  for (const x of lette) assert.equal(x.testo, "prova " + x.etichetta);
});

/* Rilettura del 31/12 (perdita di testo nella casella «Voce») */
const nuova = (m, et, t = "") => { const i = A.vociAggiungi(m, ""); A.vociImposta(m, i, "etichetta", et); if (t) A.vociImposta(m, i, "testo", t); return i; };

test("ciò che si scrive solo nella Voce si salva com'è", () => {
  const m = modello("Hotel: prova"); nuova(m, "Suonare al citofono Rossi");
  assert.equal(A.vociTesto(m), "Hotel: prova\nSuonare al citofono Rossi");
  const q = modello("chiedere in biglietteria\nHotel: x");
  A.vociImposta(q, 0, "testo", ""); A.vociImposta(q, 0, "etichetta", "chiedere in biglietteria");
  assert.equal(A.vociTesto(q), "chiedere in biglietteria\nHotel: x");
});

test("la voce messa dal pulsante e lasciata vuota non si salva; la riga svuotata non resta", () => {
  const m = modello("Hotel: prova\nScarico: porta"); A.vociAggiungi(m, "ZTL"); A.vociImposta(m, 1, "testo", "");
  assert.equal(A.vociTesto(m), "Hotel: prova");
});

test("un'ora scritta nella Voce la Giornata la legge ancora", () => {
  const letta = (t) => { const v = A.pianoPastiLetti(A.pianoVoci(t))[0]; return (A.giornataPasto(v.letto || v) || {}).ora; };
  for (const [voce, testo, atteso] of [["13:30", "pranzo tecnici", "13:30 pranzo tecnici"], ["13.30", "pranzo tecnici", "13:30 pranzo tecnici"],
    ["Pranzo 13:30", "tecnici", "Pranzo: 13:30, tecnici"], ["Pranzo 13.30", "tecnici", "Pranzo: 13:30, tecnici"]]) {
    const m = modello("", "pasti"); nuova(m, voce, testo);
    assert.equal(A.vociTesto(m), atteso, voce); assert.equal(letta(A.vociTesto(m)), "13:30", voce);
  }
  const q = modello("pranzo tecnici", "pasti"); A.vociImposta(q, 0, "etichetta", "Ore 13:30");
  assert.equal(A.vociTesto(q), "Ore 13:30 pranzo tecnici");
});

test("un indirizzo web nella Voce non si altera", () => {
  const u = "https://example.org/mappa?a=1:2";
  const m = modello("", "logistica"); nuova(m, u, "ingresso"); assert.equal(A.vociTesto(m), u + " ingresso");
  const q = modello("porta"); A.vociImposta(q, 0, "etichetta", "Mappa " + u); assert.equal(A.vociTesto(q), "Mappa " + u + " porta");
});

test("riga senza testo: la frase scritta nella Voce si salva intera; correggendo il nome i due punti restano", () => {
  const frase = "Camerini: 3 al primo piano, chiave dal custode dalle 14:30, tel. 0423 000000";
  const m = modello("Camerini:"); A.vociImposta(m, 0, "etichetta", frase); assert.equal(A.vociTesto(m), frase);
  const q = modello("Camerini:"); A.vociImposta(q, 0, "etichetta", "Camerini artisti"); assert.equal(A.vociTesto(q), "Camerini artisti:");
  const r = modello("- Camerini:"); A.vociImposta(r, 0, "etichetta", "z".repeat(90)); assert.equal(A.vociTesto(r), "- " + "z".repeat(90));
});

test("a caso: ciò che si scrive nella Voce di una riga senza testo, o nel Testo, non si perde", () => {
  const pezzi = ["Camerini", " ", "  ", ":", ": ", "|", ",", ".", "13:30", "14.30", "https://x.y/a:b", "tel. 0423 000000", "è", "-", "—", "chiave dal custode", "ore "];
  let seme = 777; const caso = (n) => { seme = (seme * 1103515245 + 12345) % 2147483648; return Math.floor(seme / 65536) % n; };
  const frase = () => { let t = ""; for (let k = 1 + caso(12); k-- > 0;) t += pezzi[caso(pezzi.length)]; return t; };
  for (let q = 0; q < 4000; q++) {
    const base = ["Camerini:", "- Camerini:", "Camerini: ", ""][q % 4], v = frase(); if (!v.trim()) continue;
    const m = modello(base); const i = base ? 0 : A.vociAggiungi(m, ""); A.vociImposta(m, i, "etichetta", v);
    assert.ok(A.vociTesto(m).includes(v.trim()), JSON.stringify([base, v, A.vociTesto(m)]));
    const testo = frase().trim(); if (!testo) continue;
    A.vociImposta(m, i, "testo", testo);
    assert.ok(A.vociTesto(m).includes(testo), JSON.stringify([base, v, testo, A.vociTesto(m)]));
  }
});

test("la × di ogni riga si raggiunge con Tab", () => {
  const html = A.vociHtml({ voci: modello("Hotel: x"), salvando: false });
  assert.match(html, /class="vc-x"/); assert.doesNotMatch(html, /tabindex="-1"/);
});

test("una voce lunga non viene tagliata", () => {
  const lunga = "v".repeat(100);
  const m = modello("Hotel: x"); nuova(m, lunga, "t"); assert.equal(A.vociTesto(m), "Hotel: x\n" + lunga + ": t");
  const q = modello("- porta"); A.vociImposta(q, 0, "etichetta", lunga); assert.equal(A.vociTesto(q), "- " + lunga + ": porta");
  assert.doesNotMatch(A.vociHtml({ voci: m, salvando: false }).split('class="vc-in vc-v"')[1].split(">")[0], /maxlength/);
});

test("Indietro tenuto premuto non toglie righe", () => {
  const m = modello("Hotel: x\ny"); A.vociImposta(m, 1, "testo", "");
  A.SC = { voci: m, salvando: false };
  let fermato = false;
  const el = { classList: { contains: () => true }, getAttribute: () => "1" };
  assert.equal(A.vociTasto({ target: el, key: "Backspace", repeat: true, preventDefault: () => { fermato = true; } }), true);
  assert.ok(fermato); assert.equal(m.righe.length, 2);
});
