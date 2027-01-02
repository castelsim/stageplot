/* LA GIORNATA PRONTA, lotto 2 (02/01/2027): la parte che si vede (src/scheda-pronta-vista.js) e la riga veloce. Dati inventati. */
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { loadApp } from "./sandbox.mjs";

const A = loadApp();
const p = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
const run = (codice) => vm.runInContext(codice, A);

const TESTA = "| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|";
const tab = (...righe) => [TESTA, ...righe].join("\n");

A.__salvati = 0; A.__scritte = [];
run('saveSoon=function(){ __salvati++; }; schedaDisegna=function(){}; schedaPiede=function(){}; schedaAvviso=function(){}; schedaBozzaSalva=function(){}; schedaOggi=function(){ return "2027-01-02"; };');
run('schedaScrivi=function(sez, testo, fatto){ var davanti=schedaTestoSez(sez); __scritte.push([sez, testo]); SC.sezioni.forEach(function(z){ if(z.sezione===sez) z.testo=testo; }); fatto("", davanti); };');

/* un concerto inventato con band (batteria + basso) nell'organico */
const BAND = "| Ruolo | Nome |\n|---|---|\n| Batteria | Ugo Tamburi |\n| Basso | Ada Corde |";
function scena({ conv = "", organico = BAND, evTime = "21:00", evDate = "2027-02-13", doc = {}, sola = false } = {}) {
  A.__scritte.length = 0;
  A.window.__cloud = { currentId: () => "p1" };
  A.window.__projLocked = false;
  run("DOC_EXTRA=" + JSON.stringify(doc) + "; state.items=[]; state.evTime=" + JSON.stringify(evTime) + "; state.evDate=" + JSON.stringify(evDate) + "; state.luogo='Teatro Aurora'; state.tipoEvento='';");
  A.SC = { id: "p1", offline: sola, vista: "lista", sezioni: [
    { sezione: "convocazioni", testo: conv, versione: 1 }, { sezione: "organico", testo: organico }, { sezione: "pasti", testo: "" }, { sezione: "info", testo: "" }],
    riga: { testo: "", dest: "", tentato: "", tentatoDi: "", msg: "" } };
  return A.SC;
}
const vista = (s) => p(A.prontaGiornata(s));
const conv = () => A.SC.sezioni[0].testo;
const btn = (azione, v) => A.prontaClic(azione, { getAttribute: () => v });

test("il ricordo: solo chiavi note; i nomi degli ospiti non restano in chiaro", () => {
  assert.equal(A.prontaRicordoPulito(null), null);
  assert.equal(A.prontaRicordoPulito({ chi: { pirati: true }, offerte: ["<b>", 3], no: "si" }), null);
  assert.deepEqual(p(A.prontaRicordoPulito({ chi: { band: true, coro: false }, offerte: ["concerto", "concerto"], no: true, altro: 1 })), { chi: { band: true }, offerte: ["concerto"], no: true });
  const k = A.prontaImpronta("arrivo_ospite:nico valeri");
  assert.match(k, /^o:[0-9a-z]+$/); assert.equal(A.prontaImpronta("band_leggio"), "band_leggio");
  assert.notEqual(k, A.prontaImpronta("arrivo_ospite:lia marchi"));
});

test("concerto con data e giornata vuota: si propone il pannello; senza data solo il tasto; «Non adesso» si ricorda", () => {
  let s = scena();
  let v = vista(s);
  assert.match(v.invito, /gp-pan/); assert.match(v.invito, /value="21:00"/);
  s = scena({ evDate: "" });
  v = vista(s);
  assert.doesNotMatch(v.invito, /gp-pan/); assert.match(v.invito, /data-sc="gp-apri"/);
  s = scena(); vista(s); btn("gp-no");
  assert.equal(run("DOC_EXTRA.giornataPronta.no"), true);
  assert.doesNotMatch(vista(s).invito, /gp-pan/);
  s = scena({ doc: { giornataPronta: { no: true } } });
  assert.doesNotMatch(vista(s).invito, /gp-pan/);
});

test("niente proposta: sola lettura, conferenza, data passata, altro progetto", () => {
  const vuoto = { invito: "", sopra: "", sotto: "", offerta: null };
  assert.deepEqual(vista(scena({ sola: true })), vuoto);
  assert.deepEqual(vista(scena({ evDate: "2026-02-13" })), vuoto);
  let s = scena(); run("state.tipoEvento='conferenza'"); assert.deepEqual(vista(s), vuoto);
  s = scena(); A.window.__cloud = { currentId: () => "altro" }; assert.deepEqual(vista(s), vuoto);
});

test("Prepara: un solo salvataggio, voce tolta con un tocco, «Annulla» con il testo di prima, e tutto ricordato come già offerto", () => {
  const s = scena(); vista(s);
  btn("gp-apri"); btn("gp-voce", "smontaggio"); btn("gp-prepara");
  assert.equal(A.__scritte.length, 1);
  assert.match(conv(), /Band a leggio/); assert.match(conv(), /\| 21:00 \| Concerto /); assert.doesNotMatch(conv(), /Smontaggio/);
  assert.equal(s.cambio.prima, ""); assert.equal(s.cambio.dopo, conv());
  const r = p(run("DOC_EXTRA.giornataPronta"));
  assert.equal(r.chi.band, true); assert.ok(r.offerte.includes("smontaggio"), "ciò che si è tolto è comunque offerto");
  assert.equal(vista(s).offerta, null, "non si ripropone ciò che si è tolto");
  assert.equal(vista(s).sotto, "");
});

test("un attore nuovo: la voce offerta al suo posto; «Non serve» non torna", () => {
  const s = scena(); vista(s); btn("gp-apri"); btn("gp-prepara");
  s.sezioni[1].testo = BAND + "\n| Ospite | Nico Valeri |";
  let v = vista(s);
  assert.ok(v.offerta, "c'è la proposta"); assert.match(v.offerta.html, /Arrivo di Nico Valeri/);
  const chiave = "arrivo_ospite:nico valeri";
  btn("gp-rifiuta", chiave);
  assert.equal(vista(s).offerta, null);
  assert.doesNotMatch(JSON.stringify(run("DOC_EXTRA.giornataPronta")), /nico/i);
});

test("«Aggiungi» della voce offerta: entra solo quella", () => {
  const s = scena(); vista(s); btn("gp-apri"); btn("gp-prepara");
  const prima = conv();
  s.sezioni[1].testo = BAND + "\n| Ospite | Nico Valeri |";
  vista(s); A.__scritte.length = 0;
  btn("gp-offri", "arrivo_ospite:nico valeri");
  assert.equal(A.__scritte.length, 1);
  assert.equal(conv().split("\n").length, prima.split("\n").length + 1);
  assert.match(conv(), /Arrivo di Nico Valeri/);
  assert.equal(vista(s).offerta, null);
});

test("giornata già scritta e mai preparata: si dice quante mancano, le righe scritte non si toccano", () => {
  const scritta = tab("| 15:00 | Band a leggio | Band | Palco | |");
  const s = scena({ conv: scritta });
  const v = vista(s);
  assert.equal(v.offerta, null); assert.match(v.sotto, /gp-manca/);
  btn("gp-apri"); btn("gp-prepara");
  assert.ok(conv().includes("| 15:00 | Band a leggio | Band | Palco | |"));
  assert.equal(conv().match(/Band a leggio/g).length, 1);
});

test("la voce offerta va dopo la riga che la precede", () => {
  const testo = tab("| 15:00 | A | | | |", "| 21:00 | Concerto | | | |");
  const per = { 2: { html: "<a>" }, 3: { html: "<c>" } };
  const o = { html: "<o>", dopo: 2 };
  assert.equal(A.prontaInnesta("<a><c>", per, testo, o), "<a><o><c>");
  assert.equal(A.prontaInnesta("<a><c>", per, testo, { html: "<o>", dopo: 1 }), "<o><a><c>");
  assert.equal(A.prontaInnesta("<a><c>", per, testo, null), "<a><c>");
});

/* ── la riga veloce ── */
const dueCene = () => tab("| da chiarire | Cena dell'orchestra | Orchestra | dove da chiarire | |", "| da chiarire | Cena dei tecnici | Service | dove da chiarire | |");
const scrivi = (testo) => { A.SC.riga = { testo, dest: "", tentato: "", tentatoDi: "", msg: "" }; A.schedaRigaSalva(); };

test("riga veloce: «19 cena tecnici» riempie la voce pronta, con «Annulla»", () => {
  const s = scena({ conv: dueCene() });
  run("schedaRigaVisibile=function(){ return true; };");
  A.SC.riga.testo = "19 cena tecnici";
  assert.equal(A.schedaRigaDove(), "convocazioni");
  scrivi("19 cena tecnici");
  assert.equal(conv().split("\n").length, dueCene().split("\n").length, "nessuna riga in più");
  assert.match(conv(), /\| 19:00 \| Cena dei tecnici /);
  assert.equal(s.cambio.prima, dueCene());
});

test("riga veloce: con due cene chiede quale, e si riempie quella scelta", () => {
  const s = scena({ conv: dueCene() });
  run("schedaRigaVisibile=function(){ return true; };");
  scrivi("19 cena");
  assert.equal(A.__scritte.length, 0);
  assert.equal(s.riga.quale.length, 2);
  btn("gp-scegli", String(s.riga.quale[0].idx));
  assert.match(conv(), /\| 19:00 \| Cena dell'orchestra /); assert.match(conv(), /\| da chiarire \| Cena dei tecnici /);
});

test("riga veloce: se la destinazione è scelta a mano (Pasti) la voce pronta non si tocca", () => {
  scena({ conv: dueCene() });
  run("schedaRigaVisibile=function(){ return true; };");
  A.SC.riga = { testo: "19 cena tecnici", dest: "pasti", tentato: "", tentatoDi: "", msg: "" };
  assert.equal(A.schedaRigaDove(), "pasti");
  A.schedaRigaSalva();
  assert.equal(conv(), dueCene(), "gli orari restano com'erano");
  assert.deepEqual(A.__scritte.map((x) => x[0]), ["pasti"]);
});

/* ── il cartellino ── */
test("riga senza ora: «ora?» senza cartellino; con un altro dubbio il cartellino resta", () => {
  const riga = (cells) => p(A.giornataRigaConv(A.pianoGiornata(tab(cells), { prudente: true })[0]));
  const sola = riga("| da chiarire | Smontaggio | Service | Palco | |");
  assert.equal(sola.tag, false); assert.equal(sola.soloOra, true);
  assert.match(A.giornataRiga(sola), /pg-ora dub">/); assert.doesNotMatch(A.giornataRiga(sola), /pp-k/);
  const dove = riga("| da chiarire | Cena dei tecnici | Service | dove da chiarire | |");
  assert.equal(dove.tag, true); assert.match(A.giornataRiga(dove), /pp-k/);
  assert.equal(riga("| 19:00 | Cena da chiarire | | | |").tag, true, "con l'ora scritta il dubbio è altrove");
});

test("«Non servono» su una giornata già scritta: la riga sparisce e non torna, gli orari restano, l'attore nuovo si offre ancora", () => {
  const scritta = tab("| 21:00 | Concerto | Tutti | | |");
  const s = scena({ conv: scritta });
  assert.match(vista(s).sotto, /gp-manca/);
  btn("gp-apri");
  assert.match(vista(s).sotto, /data-sc="gp-nonservono"/);
  btn("gp-nonservono");
  assert.equal(conv(), scritta); assert.equal(A.__scritte.length, 0);
  assert.equal(vista(s).sotto, ""); assert.equal(vista(s).offerta, null);
  assert.match(vista(s).sopra, /data-sc="gp-apri"/, "«Cambia» resta");
  /* riaperto il progetto: il ricordo passa dal documento salvato */
  const salvato = p(run("prepareDoc(JSON.parse(JSON.stringify(documentEnvelope('v1', [{id:'v1', name:'1', state:JSON.parse(stateToJSON())}])))).extra"));
  const dopo = scena({ conv: scritta, doc: salvato });
  assert.equal(vista(dopo).sotto, ""); assert.equal(vista(dopo).offerta, null);
  dopo.sezioni[1].testo = BAND + "\n| Ospite | Nico Valeri |";
  assert.match(vista(dopo).offerta.html, /Arrivo di Nico Valeri/);
  assert.equal(conv(), scritta);
});

test("«Non servono» con nessuno spuntato: resta il modo per riaprire il pannello", () => {
  const s = scena({ conv: tab("| 21:00 | Concerto | Tutti | | |"), organico: "" });
  vista(s); btn("gp-apri"); btn("gp-nonservono");
  assert.equal(vista(s).sotto, "");
  assert.match(vista(s).sopra, /data-sc="gp-apri"/);
  btn("gp-apri");
  assert.match(vista(s).sotto, /gp-pan/);
});
