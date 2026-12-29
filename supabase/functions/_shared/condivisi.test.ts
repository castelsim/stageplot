// deno test --allow-read=supabase supabase/functions/_shared/condivisi.test.ts
// Condivisione, lotto 1a: che cosa esce verso un collaboratore. Solo dati inventati. I numeri fra parentesi sono i punti del § 14 della specifica.
import { assert, assertEquals } from "jsr:@std/assert@1";
import VERSIONI from "../../../test/fixtures/condivisi/versioni.json" with { type: "json" };
import CATALOGO from "./condivisi-catalogo.json" with { type: "json" };
import { type DatiGrezzi, orariPerCollaboratore, palcoPerCollaboratore, planimetriaPerCollaboratore, rispostaCollaboratore, scalettaPerCollaboratore, segnoOpaco, vociPerCollaboratore } from "./condivisi.ts";
import { sceltaVersioneCollaboratore } from "./project-sharing.ts";

type Rec = Record<string, unknown>;
const TUTTE = ["palco", "orari", "scaletta", "nomi", "note", "pasti", "logistica"];
const SENZA_NOMI = TUTTE.filter((p) => p !== "nomi");
const conto = () => ({ n: 0 });
const CHIEDI = "Visibile al titolare";

Deno.test("versione: la funzione del server e quella del database rispondono uguale sugli stessi casi (8)", () => {
  assert(VERSIONI.length >= 20);
  for (const c of VERSIONI as { nome: string; doc: unknown; ancora: string | null; gruppo: string | null; atteso: string | null; numero?: number; piatto?: boolean }[]) {
    const s = sceltaVersioneCollaboratore(c.doc, c.ancora, c.gruppo);
    if (c.piatto) { assert(s && s.id === null, c.nome); continue; }
    assertEquals(s?.id ?? null, c.atteso, c.nome);
    if (c.numero !== undefined) assertEquals(s?.numero, c.numero, c.nome);
  }
});

// ───────── sentinelle: una parola segreta in OGNI campo, anche in quelli che l'app non conosce
/** Riempie di sentinelle un oggetto: ogni chiave nota riceve una parola unica, più chiavi inventate a ogni livello. */
let quante = 0; const sentinella = (dove: string) => `ZZSEGRETO${++quante}_${dove}`;
const CHIAVI_ELEMENTO = ("id,grp,x,y,z,w,d,h,rot,sep,vsec,lblSize,lblOff,lblAbove,lblDist,opacity,spess,leggioDist,ng,gv,ch,outCh,label,label2,abbr,note,persona,perChi,rfChi,look,shape,shapeStyle,align,micMode," +
  "micType,micPos,headMic,miking,mic,micMod,labelMode,posa,taglia,rug,tinta,dimSide,diType,diCh,ascolto,sgabTipo,rampType,hw,bm,lm,pm,pro,by,modelId,modelData,modelOverride,fill,txtColor,zcol,diFor,diId,rackId," +
  "ascoltoId,sbResNome,sbRes,sbId,avvertenza,canaliLista,alternativa,safeDesc,safeCap,safeNote,fila,posto,settore,pts,parts,mount,mod,rig,platea,cust,kva,watt,kg,dmxIn,dmxOut,rackFn").split(",");
const CHIAVI_STATO = ("_v,titolo,variante,versione,status,statusAt,stage,zones,zonaGap,misureStile,pedMisure,quoteDaTerra,namesMode,layerAudio,layerPower,latiTeatro,venue,customModels,coloreFamiglie,docLang,docUnits," +
  "etichette,contacts,techContact,pdfHeader,approval,approvedBy,approvedAt,rider,production,storico,cosaCambiato,nataDa,shareOpts,shareLinks,shareLegacy,share_token,orc_id,scaletta,cab,elec,mond,buses,inputs,outputs," +
  "luogo,evDate,evTime,lookDefault,tipoEvento,sonorizzazione,dv,ordineAuto,luci,lights,rfShow,printFrame,campoNuovoDiDomani").split(",");
const pieno = (chiavi: string[], dove: string): Rec => Object.fromEntries([...chiavi, "chiaveInventata"].map((k) => [k, sentinella(dove + "." + k)]));
const annidato = (dove: string): Rec => ({ chiaveInventata: sentinella(dove), nota: sentinella(dove), note: sentinella(dove), kind: sentinella(dove), mode: sentinella(dove), h: sentinella(dove), name: sentinella(dove), label: sentinella(dove) });
function statoSentinella(): Rec {
  const s = pieno(CHIAVI_STATO, "stato");
  s.stage = { ...annidato("stage"), w: 800, d: 600, blocks: [{ ...annidato("blocco"), x: 0, y: 0, w: 800, d: 600, shape: sentinella("blocco.shape"), flat: sentinella("blocco.flat") }] };
  s.venue = { ...annidato("venue"), enabled: true, x: 0, y: 0, w: 10, h: 10, _dataUrl: sentinella("venue._dataUrl"), calibration: annidato("calibration") };
  s.zones = [{ ...pieno(["id", "kind", "label", "color", "notes", "channels", "box", "supply", "outlets", "watts"], "zona"), x: 1, y: 1, w: 1, d: 1 }];
  s.customModels = [{ id: "m1", nome: sentinella("modello"), membri: [pieno(CHIAVI_ELEMENTO, "membro")] }];
  s.contacts = [{ name: sentinella("contatto"), phone: "347 111 2233" }];
  s.items = [
    ...Object.keys(CATALOGO.tipi).map((type) => ({ ...pieno(CHIAVI_ELEMENTO, "elemento." + type), type, x: 1, y: 1 })),
    { type: sentinella("tipo"), label: sentinella("tipo sconosciuto") },
    { type: "custom", id: "i1", cust: { ...annidato("cust"), nome: sentinella("cust.nome"), desc: sentinella("cust.desc"), modelId: sentinella("cust.modelId"), ins: [annidato("ins")],
      shapes: [{ k: "rect", x: 0, y: 0, w: 1, h: 1, fill: sentinella("fill"), altro: sentinella("forma") }, { k: "text", x: 0, y: 0, s: sentinella("scritta") }, { k: sentinella("k") }] } },
    { type: "batteria", id: "i2", parts: { ...annidato("parts"), toms: 2, layout: sentinella("layout") }, mount: { ...annidato("mount") }, mod: annidato("mod"), rig: { ...annidato("rig"), calate: [sentinella("calate")] }, platea: annidato("platea"), pts: [[sentinella("pts"), 1]], sbRes: [sentinella("sbRes")] },
    { type: "testo", id: "i3", label: sentinella("casella") }, { type: "forma", id: "i4", shape: "testo", label: sentinella("casella forma") },
  ];
  return s;
}
function datiSentinella(parti: string[]): DatiGrezzi {
  const stato = statoSentinella();
  return {
    titolare: { nome: "Marta Prova", email: "marta@esempio.test", ...{ telefono: sentinella("titolare") } }, titolo: "Serata di prova", livello: "guarda", parti, ancora: "V1", ancora_gruppo: "",
    documento: { ...annidato("documento"), active: "V1", shareLinks: { x: sentinella("shareLinks") }, contacts: [sentinella("contacts")], variants: [
      { id: "V1", name: "Versione 1", state: stato, extra: sentinella("versione") }, { id: "V9", name: sentinella("altra alternativa"), state: { variante: sentinella("altra"), versione: 9, items: [] } }] },
    eventi: { V1: { data: "2027-05-10", ora: "21:00", luogo: "Teatro Prova", fonte_data: sentinella("fonte_data"), fonte_ora: sentinella("fonte_ora") } },
    planimetria: { _venueDoc: 1, active: "V9", images: { V1: { name: sentinella("planimetria"), _dataUrl: "data:image/png;base64,QUJD", _imgW: 10, _imgH: 10, altro: sentinella("planimetria") }, V9: { _dataUrl: "data:image/png;base64,WlpaWg==", name: sentinella("altra planimetria") } } },
    sezioni: { convocazioni: "", scaletta: "", pasti: "", logistica: "", mixerini: sentinella("mixerini"), post: sentinella("post"), note: sentinella("note"), contatti: sentinella("contatti"), info: sentinella("info"), compensi: sentinella("compensi") },
    ...{ com_era: sentinella("com_era"), storia: sentinella("storia") },
  };
}

Deno.test("sentinelle: con «Nomi» spento nessuna esce, da nessun campo di nessun tipo di elemento, chiavi sconosciute comprese (4)", () => {
  quante = 0;
  const t = JSON.stringify(rispostaCollaboratore(datiSentinella(SENZA_NOMI), "s", true));
  assert(quante > 20000, "sentinelle seminate: " + quante);
  assertEquals([...new Set(t.match(/ZZSEGRETO\d+_[\w.]*/g) ?? [])], []);
  assert(!t.includes("WlpaWg"), "la planimetria di un'altra alternativa");
  assert(!/347 111|chiaveInventata/.test(t));
});

Deno.test("sentinelle: con «Nomi» acceso esce solo ciò che è un nome o una scritta del disegno (4)", () => {
  const t = JSON.stringify(rispostaCollaboratore(datiSentinella(TUTTE), "s"));
  const usciti = new Set([...t.matchAll(/ZZSEGRETO\d+_([\w. ]*)/g)].map((m) => m[1].replace(/^elemento\.\w+\./, "")));
  assertEquals([...usciti].sort(), ["casella", "casella forma", "cust.nome", "label", "label2", "abbr", "perChi", "persona", "rfChi", "scritta", "zona.labe"].filter((x) => usciti.has(x)).sort());
  assert(!/chiaveInventata|WlpaWg/.test(t));
});

Deno.test("dal palco escono solo le chiavi dell'elenco, e «etichette» torna a «strumento» con «Nomi» spento", () => {
  const s = palcoPerCollaboratore({ ...statoSentinella(), _v: 5, etichette: "persona" }, false);
  assertEquals(Object.keys(s).sort(), ["_v", "etichette", "items", "stage", "titolo", "venue", "zones"]);
  assertEquals(s.etichette, "strumento");
  assertEquals(palcoPerCollaboratore({ etichette: "persona" }, true).etichette, "persona");
  assertEquals(Object.keys(s.venue as Rec).sort(), ["enabled", "h", "locked", "w", "x", "y"]);
});

const un = (it: Rec, nomi = false) => (palcoPerCollaboratore({ items: [it] }, nomi).items as Rec[])[0];
Deno.test("«Nomi» spento: un nome nell'etichetta diventa il nome dell'elemento, un ruolo o una posizione restano (5)", () => {
  for (const [type, label, atteso] of [
    ["cantante", "Ugo Prova", "Cantante"], ["cantante", "Ugo", "Cantante"], ["corista", "Viola", "Corista"], ["vlnpost", "Violino 1", "Violino 1"], ["vlnpost", "Violini I 1-2", "Violini I 1-2"], ["vlnpost", "Ugo 1", "Violino"],
    ["violapost", "Vla 2-1", "Vla 2-1"], ["corista", "Coro 12", "Coro 12"], ["cantante", "Solista", "Solista"], ["cantante", "Cantante 347 111 2233", "Cantante"], ["cantante", "Solista (Ugo)", "Cantante"], ["cantante", "Voce 34 71 11 22", "Cantante"], ["cantante", "Voce 1 2 3 4", "Cantante"], ["cantante", "Voce 4821", "Cantante"], ["cantante", "", ""],
    ["wedge", "Mix 3", "Mix 3"], ["wedge", "Mix Ugo", "Wedge"], ["forma", "Area di Ugo", ""],
  ] as [string, string, string][]) assertEquals(un({ type, label }).label, atteso, type + " «" + label + "»");
  assertEquals(un({ type: "cantante", label: "Voce", persona: "Ugo", note: "Ugo", perChi: "Ugo", rfChi: "Ugo", abbr: "Ugo" }), { type: "cantante", label: "Voce" });
  for (const it of [{ type: "testo", label: "Ugo entra da qui" }, { type: "forma", shape: "testo", label: "Coro" }]) assertEquals(un(it), undefined, "casella di testo libero");
  assertEquals((palcoPerCollaboratore({ zones: [{ label: "Ugo" }, { label: "Coro" }] }, false).zones as Rec[]).map((z) => z.label), ["", "Coro"]);
});
Deno.test("«Nomi» acceso: i nomi escono, telefono, email, targa e soldi no", () => {
  assertEquals(un({ type: "cantante", label: "Ugo", persona: "Ugo Prova", note: "nota" }, true), { type: "cantante", label: "Ugo", persona: "Ugo Prova" });
  for (const brutto of ["Ugo 347 111 2233", "ugo@esempio.test", "furgone AB123CD", "Ugo 200 euro"]) {
    assertEquals(un({ type: "cantante", label: brutto, persona: brutto }, true), { type: "cantante", label: "Cantante" }, brutto);
    assertEquals(un({ type: "testo", label: brutto }, true), undefined, brutto);
  }
});
Deno.test("un telefono scritto come numero non passa, e i codici che contengono parole si rinumerano restando collegati", () => {
  assertEquals(un({ type: "wedge", x: 3471112233, h: 12 }), { type: "wedge", h: 12 });
  assertEquals(["u87", "AT4050", "Ugo Prova", "Ugo", "ugo2027", true].map((mic) => un({ type: "miczone", mic }).mic), ["u87", "AT4050", undefined, undefined, undefined, true]);
  assertEquals(un({ type: "dimono", diOff: [4, -5] }).diOff, [4, -5]); assertEquals(un({ type: "dimono", diOff: ["Ugo", 1] }).diOff, undefined);
  const [a, b, c] = palcoPerCollaboratore({ items: [{ type: "wedge", id: "ugo-prova", grp: "gruppo di Ugo" }, { type: "dimono", id: "i7", diFor: "ugo-prova" }, { type: "wedge", id: "i8", grp: "gi13" }] }, false).items as Rec[];
  assertEquals(a.id, b.diFor); assertEquals(b.id, "i7"); assertEquals(c.grp, "gi13"); assert(!/ugo/i.test(JSON.stringify([a, b, c])));
});

Deno.test("planimetria: solo quella della versione scelta, solo se accesa, solo un'immagine", () => {
  const img = (x: string) => ({ _dataUrl: "data:image/png;base64," + x, name: "pianta di Ugo.png", _imgW: 5, _imgH: 6 }), doc = { active: "B", variants: [{ id: "A", state: {} }, { id: "B", state: {} }] };
  const st = { venue: { enabled: true } }, tutte = { _venueDoc: 1, active: "B", images: { A: img("QUFB"), B: img("QkJC") } };
  assertEquals(planimetriaPerCollaboratore(tutte, doc, { id: "A", stato: st }), { _dataUrl: "data:image/png;base64,QUFB", _imgW: 5, _imgH: 6 });
  assertEquals(planimetriaPerCollaboratore(JSON.stringify(tutte), doc, { id: "A", stato: st })?._dataUrl, "data:image/png;base64,QUFB");
  assertEquals(planimetriaPerCollaboratore(tutte, doc, { id: "A", stato: { venue: { enabled: false } } }), null);
  assertEquals(planimetriaPerCollaboratore(tutte, doc, { id: "A", stato: {} }), null);
  assertEquals(planimetriaPerCollaboratore({ _venueDoc: 1, images: { B: img("QkJC") } }, doc, { id: "A", stato: st }), null, "manca la sua: non si ripiega sull'altra");
  assertEquals(planimetriaPerCollaboratore(img("QkJC"), doc, { id: "A", stato: st }), null, "formato vecchio con due versioni: non si sa di chi è");
  assertEquals(planimetriaPerCollaboratore({ _venueDoc: 2, assets: { x: img("QkJC") }, images: { B: { asset: "x" } } }, doc, { id: "A", stato: st }), null);
  assertEquals(planimetriaPerCollaboratore(img("QUFB"), { variants: [{ id: "A", state: {} }] }, { id: "A", stato: st })?._dataUrl, "data:image/png;base64,QUFB");
  for (const u of ["https://esempio.test/a.png", "data:image/svg+xml;base64,QUFB", "data:image/png;base64,QU<script>"]) assertEquals(planimetriaPerCollaboratore({ _dataUrl: u }, { variants: [{ id: "A" }] }, { id: "A", stato: st }), null, u);
});

const ORARI = ["| Ora | Cosa | Chi | Dove | Nota |", "|---|---|---|---|---|", "| 14:00 | Band a leggio | Ugo, Pia | Palco | portare le sordine |", "| 15:30-17:00 | Prova confermata da Ugo | Orchestra | Sala | |",
  "| 18:00 chiamare Ugo 347 111 2233 | Soundcheck | | | |", "| da chiarire | Cena | | | |", "| 21:00 | Compenso | Ugo | | trecento |", "| | Smontaggio | | | |", "- 23:30 Carico del furgone"].join("\n");
Deno.test("orari: nessuna riga sparisce, l'ora netta resta, il testo accanto all'ora no (5)", () => {
  const c = conto(), r = orariPerCollaboratore(ORARI, false, CHIEDI, c, true);
  assertEquals(r, [
    { ora: "14:00", cosa: "Band a leggio", dove: "Palco", nota: "portare le sordine" }, { ora: "15:30", fine: "17:00", cosa: CHIEDI, nascosta: true }, { da_chiarire: true, cosa: "Soundcheck" },
    { da_chiarire: true, cosa: "Cena" }, { ora: "21:00", cosa: CHIEDI, nascosta: true }, { da_chiarire: true, cosa: "Smontaggio" }, { ora: "23:30", cosa: "Carico del furgone" },
  ]);
  assertEquals(c.n, 6);   // «confermata da» col suo «Dove», l'ora col telefono, «da chiarire», «Compenso», «trecento»
  const conNomi = orariPerCollaboratore(ORARI, true, CHIEDI, conto(), true);
  assertEquals(conNomi.map((x) => x.chi), ["Ugo, Pia", undefined, undefined, undefined, undefined, undefined, undefined]);
  assertEquals(conNomi.length, 7);
});
Deno.test("una cella accessoria si giudica da sola: fonte tolta, troppo lunga o riservata = non esce", () => {
  const riga = (nota: string, dove = "") => orariPerCollaboratore(`| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n| 14:00 | Prova | | ${dove} | ${nota} |`, true, CHIEDI, conto(), true)[0];
  assertEquals(riga("portare i leggii").nota, "portare i leggii");
  for (const n of ["x".repeat(301), "347 111 2233", "lo ha detto Ugo il 3/12", "confermato da Ugo"]) assertEquals(riga(n).nota, undefined, n.slice(0, 30));
  assert(!/mail di Ugo/i.test(JSON.stringify(riga("arrivo dal retro (fonte: mail di Ugo)"))));
  assertEquals(riga("", "347 111 2233").dove, undefined);
  for (const chi of ["Ugo 347 111 2233", "ugo@esempio.test", "x".repeat(301)]) assertEquals(scalettaPerCollaboratore(`| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n| 1 | Prova | ${chi} | |`, true, CHIEDI, conto()), [{ n: "1", titolo: "Prova" }], chi.slice(0, 20));
});
Deno.test("scaletta: chi canta solo con «Nomi», una colonna sconosciuta non esce mai", () => {
  const t = "| N° | Titolo | Chi canta | Note | Compenso |\n|---|---|---|---|---|\n| 1 | Canzone di prova | Ugo | radiomicrofono blu | 300 |\n| | PAUSA | | | |\n| 2 | Brano (chiamare 347 111 2233) | Pia | | |\n▸ Saluti";
  const c = conto();
  assertEquals(scalettaPerCollaboratore(t, false, CHIEDI, c, true), [{ n: "1", titolo: "Canzone di prova", nota: "radiomicrofono blu" }, { titolo: "PAUSA" }, { n: "2", titolo: CHIEDI, nascosta: true }, { titolo: "▸ Saluti" }]);
  assertEquals(c.n, 2);
  assertEquals(scalettaPerCollaboratore(t, true, CHIEDI, conto(), true).map((x) => x.chi), ["Ugo", undefined, "Pia", undefined]);
  assertEquals(scalettaPerCollaboratore("| Titolo | Tonalità di Ugo |\n|---|---|\n| Prova | Do |", true, CHIEDI, conto(), true), [{ titolo: "Prova" }]);
});
Deno.test("scaletta: senza il via di cnd_dati la colonna Note non esce, e si conta", () => {
  const c = conto(), t = "| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n| 1 | Prova | | Ugo 27/12 14:30 · stona |";
  assertEquals(scalettaPerCollaboratore(t, true, CHIEDI, c), [{ n: "1", titolo: "Prova" }]); assertEquals(c.n, 1);
  assertEquals(rispostaCollaboratore(base(["scaletta"], { sezioni: { scaletta: t } }), "s", true).nascoste, { scaletta: 1 });
  assertEquals((rispostaCollaboratore(base(["scaletta", "note"], { sezioni: { scaletta: "| 1 | Prova | | radio blu |" }, scaletta_note: true }), "s").scaletta as Rec[])[0].nota, "radio blu");
});
const voci = (t: string, nomi = false) => vociPerCollaboratore(t, nomi, CHIEDI, conto());
Deno.test("pasti e logistica: ciò che è riservato resta nascosto con tutto ciò che sta sotto, in qualunque forma sia scritto; la riga resta", () => {
  const segreti = /1984|1800|2012|14, 26|1500|34, 56|26, 31|28, 11|47, 51|14, 16|trecento|duecento|arlecchino|Leo|kiwi|fragole|tremila|cinquecento|verde rosso|vaso|Ugo|Pia|Mario|Luca|Marta c|arachidi|noci|crostacei|trecento|centocinquanta|arlecchino|glutine|AB123CD|4821|prova1234|favismo|anafil/;
  for (const nomi of [false, true]) for (const t of [
    "Allergie:\n\n- Ugo noci\n- Pia: crostacei", "Allergie\n- Ugo Prova: arachidi\n- Pia: crostacei", "Allergie: vedi elenco\n- Mario: pomodoro\n- Ugo", "| Nome | Allergia |\n|---|---|\n| Mario | pomodoro |",
    "Allergie:\n- Cena: Luca pomodoro, Marta crostacei\n- Mario: pomodoro", "Allergie:\n- Ugo: arachidi\n- Cena: Mario pomodoro", "- Allergie:\n  - Cena: Luca pomodoro", "Compensi\nUgo trecento\nPia centocinquanta", "Password\narlecchino", "**Allergie**\nMario pomodoro",
    "## Esigenze alimentari\n- Mario: pomodoro", "Esigenze alimentari:\n- Mario: pomodoro", "Mario non mangia crostacei", "Luca favismo", "Luca shock anafilattico", "Cena: Luca noci, Marta crostacei", "Ugo: senza glutine",
    "Targa: AB123CD\nCodice cancello: 4821\nWi-Fi: rete teatro password prova1234", "WiFi teatro\nprova1234",
    "Compensi\nOrchestra: tremila\nCoro: cinquecento\nTecnici: centocinquanta", "Compensi:\nBand: trecento", "## Allergie\nOrchestra: Ugo kiwi, Pia fragole\nCoro: Leo pomodoro", "**Allergie**\nTecnici: Ugo kiwi", "- Allergie\n- Cena: Ugo kiwi", "Password:\nCamerini: arlecchino",
    "Codici\nIngresso: verde rosso blu", "# Diete\n## Orchestra\n- Ugo kiwi\n## Coro\nPia fragole", "Diete:\n- Ugo kiwi", "Allergie:\n\nCena: Ugo kiwi", "Compensi\n- Ugo trecento\nOrchestra: tremila", "Compensi\nUgo\n\nOrchestra: tremila", "## Allergie\n- Ugo kiwi\nCena: Pia fragole", "Allergie: vedi sotto\nOrchestra: Ugo kiwi", "Chiavi: sotto il vaso",
    "Targa: AB123CD\nAllergie\nCena: Ugo kiwi", "Targa: AB123CD\n## Allergie\nCena: Ugo kiwi", "Targa: AB123CD\nCompensi\nCena: trecento", "Pranzo: 13:00 da confermare\nAllergie\nCena: Ugo kiwi", "Allergie\n- Ugo kiwi\nCompensi\nFurgone: trecento\nHotel: duecento",
    "Allergie: nessuna\n\nPassword\nCamerini: arlecchino", "Password: vedi sotto\nCamerini: arlecchino", "Compensi: vedi sotto\nFurgone: trecento", "Allergie: vedi elenco\nCena: Ugo kiwi", "## Allergie\n### Compensi\n### Cena\nUgo kiwi", "Targa: AB123CD\nPreferenze alimentari\nCena: Ugo kiwi",
    "Targa: AB123CD\nPaga\nFurgone: trecento", "Targa: AB123CD\nSoldi\nFurgone: trecento", "Allergie: nessuna\nCosti\nFurgone: trecento", "Allergie\n- Ugo arachidi\nPaga\nFurgone: trecento", "Targa: AB123CD\nSenza glutine\nCena: Ugo e Pia",
    "Targa: AB123CD\nElenco delle allergie e delle intolleranze dei musicisti\nCena: Ugo kiwi", "Le preferenze di tutti i musicisti da confermare entro venerdì\nCena: Ugo kiwi", "Compensi: vedi oltre\nFurgone: trecento", "Allergie: ecco\nCena: Ugo kiwi", "Password: ↓\nCamerini: arlecchino",
    "Palco: netti dicembre 1800", "Palco: 34 71 2012", "Palco: 28 71 2012", "Palco: 34-71-2012", "Palco: serratura 12, 14, 26", "Palco: PIN 1984", "Palco: cancello 1984", "Palco: Ugo 1500, Pia 1800", "Palco: anticipo 1500", "Palco: 02, 12, 34, 56, 78", "Palco: 02, 12, 14, 26, 31", "Palco: 31, 12, 28, 11, 9", "Palco: 3, 47, 51, 62, 78", "Palco: lucchetto 12, 14, 16", "Allergie\nUgo\nCena: Pia kiwi", "- Allergie\n- Ugo\n\n- Cena: Pia kiwi", "Allergie:\n- Ugo kiwi\nBarbara: fragole", "## Allergie\n### Cena\nUgo kiwi",
  ]) {
    const v = voci(t, nomi); assertEquals(v.length, t.split("\n").filter((x) => x.trim() && !/^\|-/.test(x)).length, t);
    assert(!segreti.test(JSON.stringify(v).replaceAll(CHIEDI, "")), JSON.stringify([nomi, t, v]));
  }
  assertEquals(voci("Pranzo: 13:00 al bar del teatro\nAllergie:\n- Ugo noci\nCena: buffet dopo lo spettacolo\n- Bar: aperto dalle 18:00"), [
    { testo: "13:00 al bar del teatro", etichetta: "Pranzo" }, { testo: CHIEDI, nascosta: true, etichetta: "Allergie" }, { testo: CHIEDI, nascosta: true },
    { testo: "buffet dopo lo spettacolo", etichetta: "Cena" }, { testo: "aperto dalle 18:00", etichetta: "Bar" }]);
  assertEquals(voci("- Scarico: dal retro\n- Targa: AB123CD\n- Parcheggio: 4 posti").map((x) => x.testo), ["dal retro", CHIEDI, "4 posti"], "in un elenco piatto la voce dopo si legge");
  assertEquals(voci("## Allergie\n- Mario: pomodoro\n## Hotel e viaggio\nHotel: a 200 m").map((x) => x.testo), [CHIEDI, CHIEDI, "", "a 200 m"]);
});
Deno.test("pasti e logistica con «Nomi» spento: escono solo le voci conosciute, e non se sono un elenco di nomi", () => {
  for (const t of ["Autista: Ugo Prova", "Referente teatro: Leo Prova", "Pranzo: Mario Rossi, Luca Verdi", "| Chi | Pasto |\n|---|---|\n| Mario Rossi | primo |", "Chi: Ugo", "Note: Ugo arriva tardi", "Ugo ritira le chiavi", "Cena: Ugo", "**Ugo Prova**", "Tecnici: Mario Rossi (audio), Luca Verdi (luci)", "Hotel: Mario Rossi, Luca Verdi", "Camerini: Mario Rossi / Luca Verdi", "Band: Mario Rossi; Luca Verdi", "Cena: M. Rossi, L. Verdi", "Hotel: Albergo Mario Rossi e Luca Verdi", "Cena: Bar Mario Rossi e Luca Verdi", "Orchestra: arriva con Ugo", "Pranzo con Ugo"]) {
    assert(!/Ugo|Leo|Mario|Luca|Rossi/.test(JSON.stringify(voci(t))), t);
  }
  assertEquals(voci("Autista: Ugo Prova", true), [{ testo: "Ugo Prova", etichetta: "Autista" }]);
  assertEquals(voci("Dove: Teatro Prova"), [{ testo: "Teatro Prova", etichetta: "Dove" }]);
  /* scritte comuni che devono restare */
  for (const t of ["Scarico materiale: dal retro", "Zona scarico: Piazza Verdi", "Parcheggio auto: in cortile", "Pranzo ore 13: ristorante di fronte", "Ristorante: Da Gigi", "Check-in hotel: dalle 15:00", "Hotel: Astoria", "Leggii: 40 leggii dal teatro", "Scarico dal retro, porta larga 2 m",
    "ZTL: attiva 7-10, 15-19", "Montaggio: 28, 29, 30, 31 dicembre", "Palco: pedane 20, 40, 60, 80 cm", "Scarico: Via Roma 12, 31033 Castelfranco Veneto", "Pranzo tecnici: 12:30 al bar", "Corrente: 1 x 63A CEE, 2 x 32A", "Allergie:\n- x\n\nCena: buffet", "Compensi\nx\n\nCena: buffet", "Cena: Pizzeria Da Gigi", "Pranzo: Bar Centrale", "Si scarica dal retro, orario da confermare\nCena: 20:00 al bar", "Targa: AB123CD\nParcheggio: 4 posti", "Compensi: x\nCena: buffet", "Montaggio: 28 dicembre 2026"]) assertEquals(voci(t).at(-1)?.nascosta, undefined, t);
});
Deno.test("orari: accanto a una «Cosa» riservata non esce il compenso scritto in «Dove» o «Chi»; una tabella che non è quella dell'app dà solo le ore", () => {
  const r = orariPerCollaboratore("| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n| 23:00 | Compensi | Ugo, trecento | trecento a Ugo | trecento |", true, CHIEDI, conto(), true);
  assertEquals(r, [{ ora: "23:00", cosa: CHIEDI, nascosta: true }]);
  for (const cosa of ["Chiavi", "Consegna codice", "Compensi"]) assertEquals(orariPerCollaboratore(`| 20:00 | ${cosa} | Ugo | dietro | sotto il vaso |`, true, CHIEDI, conto(), true), [{ ora: "20:00", cosa: CHIEDI, nascosta: true }], cosa);
  assertEquals(orariPerCollaboratore("| 20:00 | Prove, brani 3, 7, 12, 15, 18 | | | |", false, CHIEDI, conto(), true)[0].cosa, "Prove, brani 3, 7, 12, 15, 18");
  for (const t of ["| Ora | Attività | Dove | Chi |\n|---|---|---|---|\n| 14:00 | Prova | Palco | Ugo |", "| **Ora** | Chi | Cosa |\n|---|---|---|\n| 14:00 | Ugo | Prova |", "| 14:00 | Prova | Ugo | Palco"]) {
    const v = orariPerCollaboratore(t, false, CHIEDI, conto(), true), g = JSON.stringify(v); assert(!g.includes("Ugo"), g); assert(v.length > 0 && v.every((x) => x.cosa === CHIEDI), g);
  }
});
Deno.test("etichette miste: un ruolo seguito da soldi, da un altro alfabeto o da una targa non è un ruolo", () => {
  for (const l of ["Voce 80€", "Voce €80", "Violino Мария Иванова", "Violino 李明", "Voce ᴍᴀʀɪᴏ", "Мария"]) {
    const v = un({ type: "cantante", label: l, label2: l, abbr: l }); assertEquals([v.label, v.label2, v.abbr], ["Cantante", "Cantante", undefined], l);
    assertEquals((palcoPerCollaboratore({ zones: [{ label: l.replace("Violino", "Coro") }] }, false).zones as Rec[])[0].label, "", l);
  }
  assertEquals(un({ type: "cantante", label: "Voce €80" }, true).label, "Cantante"); assertEquals(un({ type: "custom", cust: { nome: "Voce 80€", shapes: [] } }).cust, { nome: "Elemento", shapes: [] });
  for (const nomi of [true, false]) assertEquals(un({ type: "miczone", mic: "AB123CD" }, nomi).mic, undefined);
});
Deno.test("una zona con un telefono o un compenso resta senza nome anche con «Nomi» acceso", () => {
  assertEquals((palcoPerCollaboratore({ zones: ["Coro 347 111 2233", "Voce €80", "Ugo"].map((label) => ({ label })) }, true).zones as Rec[]).map((z) => z.label), ["", "", "Ugo"]);
});
Deno.test("telefoni, posta e targhe scritti per non farsi leggere non escono nemmeno con «Nomi» acceso", () => {
  for (const l of ["347:111:2233", "347_111_2233", "347|111|2233", "347⁄111⁄2233", "Mario Via Roma 3471 112233", "3️⃣4️⃣7️⃣1️⃣1️⃣1️⃣2️⃣2️⃣3️⃣3️⃣", "𝟑𝟒𝟕𝟏𝟏𝟏𝟐𝟐𝟑𝟑", "٣٤٧١١١٢٢٣٣", "mario.rossi at gmail.com", "mario.rossi﹫gmail.com", "TV 123456", "WiFi teatro\nospiti2024"]) {
    assertEquals(un({ type: "cantante", label: l, persona: l }, true), { type: "cantante", label: "Cantante" }, l); assertEquals(un({ type: "testo", label: l }, true), undefined, l);
    assertEquals((un({ type: "custom", cust: { shapes: [{ k: "text", s: l }] } }, true).cust as Rec).shapes, [], l);
  }
  for (const l of ["Palco 10×8, 24 sedie, h 120", "Prova 31/12/2026 14:30-18:00 e 21:00", "Via Roma 12, 31033 Castelfranco", "Ugo Noce"]) assertEquals(un({ type: "forma", shape: "rect", label: l }, true)?.label, l);
  assertEquals(un({ type: "cantante", persona: "Leo Lupini" }, true).persona, "Leo Lupini");
  for (const l of ["34, 71, 11, 22, 33", "347 1951 2033", "1951 2033 347", "347|1951|2033", "1951|2033|347", "347|11,12,13|1951", "347|11,12,13,14", "Ugo allergico alle noci", "Ugo 1500-1800"]) assertEquals(un({ type: "cantante", label: l }, true).label, "Cantante", l);
  for (const t of ["Verdi 1813-1901", "Beatles 1962–1970", "Tour 28, 29, 30, 31 dicembre"]) assertEquals((rispostaCollaboratore(base(["orari"], { titolo: t }), "s").evento as Rec).titolo, t);
});
Deno.test("titolo e nome di una versione: senza compensi mai, senza nomi propri con «Nomi» spento", () => {
  const doc = (name: string, titolo: string) => ({ documento: { variants: [{ id: "V1", name, state: { versione: 3, titolo, variante: name, items: [] } }] } });
  const palco = (parti: string[], n: string, t: string) => { const p = rispostaCollaboratore(base(parti, doc(n, t)), "s").palco as Rec; return [p.nome, (p.stato as Rec).titolo, (p.stato as Rec).variante]; };
  assertEquals(palco(SENZA_NOMI, "Prova con Ugo", "Serata di Ugo"), ["Versione 3", "", undefined]);
  assertEquals(palco(TUTTE, "Prova con Ugo", "Serata di Ugo"), ["Prova con Ugo", "Serata di Ugo", "Prova con Ugo"]);
  assertEquals(palco(SENZA_NOMI, "Alternativa B", ""), ["Alternativa B", "", "Alternativa B"]);
  assertEquals(palco(TUTTE, "Compenso trecento euro", "Serata, compenso trecento euro"), ["Versione 3", "", undefined]);
  assertEquals((rispostaCollaboratore(base(["orari"], { titolo: "Serata, compenso trecento euro" }), "s").evento as Rec).titolo, "Concerto");
});
Deno.test("sentinelle nella scheda: in ogni cella e in ogni forma, con «Nomi» spento escono solo quelle dei punti dichiarati (4)", () => {
  const z = (k: string) => "Zzsegreto" + k, sezioni = {
    convocazioni: `| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n| 14:00 ${z("Ora")} | Prova | ${z("Chi")} | Palco | ok |`, scaletta: `| N° | Titolo | Chi canta | Note | Altro |\n|---|---|---|---|---|\n| 1 | Brano | ${z("Canta")} | ${z("Note")} | ${z("Altro")} |`,
    pasti: `${z("Riga")}\n${z("Et")}: primo\n| ${z("Cella")} | x |\nAllergie: ${z("Allergia")}\n- ${z("Sotto")}`, logistica: `Autista: ${z("Autista")}\n**${z("Titolo")}**`, mixerini: z("Mix"), post: z("Post"), note: z("Priv") };
  assertEquals(JSON.stringify(rispostaCollaboratore(base(SENZA_NOMI, { sezioni }), "s", true)).match(/Zzsegreto\w+/g), null);
  const con = JSON.stringify(rispostaCollaboratore(base(TUTTE, { sezioni }), "s")).match(/Zzsegreto\w+/g) ?? [];
  assertEquals([...new Set(con)].sort(), ["Autista", "Canta", "Cella", "Chi", "Et", "Riga", "Titolo"].map(z));
});

const base = (parti: string[], altro: Rec = {}): DatiGrezzi => ({ titolare: { nome: "Marta", email: "marta@esempio.test" }, titolo: "Serata", livello: "guarda", parti, ancora: "V1", ancora_gruppo: "",
  documento: { variants: [{ id: "V1", name: "Versione 1", state: { titolo: "Serata", items: [], scaletta: [{ titolo: "Segreta" }] } }] }, eventi: { V1: { data: "2027-05-10", ora: "21:00", luogo: "Teatro Prova" } }, planimetria: null,
  sezioni: { convocazioni: ORARI, scaletta: "| 1 | Segreta | | |", pasti: "Pranzo: 13:00", logistica: "Scarico: dal retro" }, ...altro });
Deno.test("una parte spenta non compare, nemmeno vuota; la scaletta spenta nemmeno dentro il palco (6)", () => {
  for (const p of ["palco", "orari", "scaletta", "pasti", "logistica"]) {
    const r = rispostaCollaboratore(base([p]), "s");
    assertEquals(Object.keys(r).sort(), ["evento", "livello", "parti", p, "segno", "titolare"].sort(), p);
    if (p !== "scaletta") assert(!JSON.stringify(r).includes("Segreta"), p);
  }
  assert(!("nascoste" in rispostaCollaboratore(base(TUTTE), "s")), "il conteggio lo legge solo il titolare");
  assertEquals(rispostaCollaboratore(base(SENZA_NOMI), "s", true).nascoste, { orari: 6 });
});
Deno.test("note di orari e scaletta: spente di serie, si accendono a parte; escono solo le colonne con un significato fisso", () => {
  const sezioni = { convocazioni: "| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n| 14:00 | Prove | Ugo | Palco | a Pia diamo trecento |", scaletta: "| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n| 1 | Brano | Ugo | a Pia diamo trecento |" };
  const di = (parti: string[], scaletta_note = true) => rispostaCollaboratore(base(parti, { sezioni, scaletta_note }), "s", true);
  const spente = di(["orari", "scaletta", "nomi"]);
  assertEquals(spente.orari, [{ ora: "14:00", cosa: "Prove", chi: "Ugo", dove: "Palco" }]);
  assertEquals(spente.scaletta, [{ n: "1", titolo: "Brano", chi: "Ugo" }]);
  assertEquals(spente.nascoste, { orari: 1, scaletta: 1 });   // il titolare sa che c'è qualcosa che non esce
  const accese = di(["orari", "scaletta", "nomi", "note"]);
  assertEquals((accese.orari as Rec[])[0].nota, "a Pia diamo trecento"); assertEquals((accese.scaletta as Rec[])[0].nota, "a Pia diamo trecento");
  for (const convocazioni of ["| 14:00 | Prove | Palco | SEGRETO |", "| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n| 14:00 | Prove | Palco | SEGRETO |"]) assert(!JSON.stringify(rispostaCollaboratore(base(["orari"], { sezioni: { convocazioni } }), "s")).includes("SEGRETO"), convocazioni);
  assert(!JSON.stringify(rispostaCollaboratore(base(["scaletta"], { sezioni: { scaletta: "| Titolo | Note |\n| Brano | SEGRETO |" } }), "s")).includes("SEGRETO"));
  assertEquals((di(["scaletta", "note"], false).scaletta as Rec[])[0].nota, undefined);   // la fonte non è stata tolta: non basta averle accese
});

Deno.test("telefoni, targhe, compensi e note private: solo il titolare, uguale per Guarda e Propone, e al loro posto nemmeno un pezzo del numero (decisione del 29/12)", () => {
  const tutte = ["palco", "orari", "scaletta", "nomi", "note", "pasti", "logistica"];
  const sezioni = {
    convocazioni: "| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n| 10:00 | Prove | Ugo 345 678 9012 | palco | tel. 345.678.9012 |\n| 11:00 | Chiamare 3456789012 | | | |\n| 23:00 | Cachet 850 euro | Ugo | | |",
    pasti: "Cena: 20:00, chiamare 345 6789012\nPranzo: 13:00", logistica: "Parcheggio: targa AB123CD\nScarico: citofonare al 345-678-9012\nHotel: Astoria\nNota privata: non dirlo a Ugo",
  };
  const di = (livello: string) => rispostaCollaboratore(base(tutte, { livello, sezioni }), "s");
  const guarda = di("guarda"), propone = di("propone");
  assertEquals({ ...propone, livello: "guarda" }, guarda);
  assertEquals(propone.livello, "propone");
  const testo = JSON.stringify(guarda);
  assert(!/345|678|9012|AB ?123|123CD|850|achet|non dirlo|•/.test(testo), testo);
  assert(testo.includes(CHIEDI) && testo.includes("Astoria") && testo.includes('"10:00"') && testo.includes('"23:00"') && testo.includes('"Prove"') && testo.includes('"palco"'), testo);
});

Deno.test("evento: data e ora solo se valide e concordi; alternativa sparita = «sta sistemando il palco», senza ripiego (8)", () => {
  assertEquals(rispostaCollaboratore(base(["orari"]), "s").evento, { titolo: "Serata", data: "2027-05-10", ora: "21:00", luogo: "Teatro Prova" });
  assertEquals(rispostaCollaboratore(base(["orari"], { eventi: { V1: { data: "2027-05-10", ora: "21:00", data_da_chiarire: true, ora_da_chiarire: true, luogo: "Casa di Ugo 347 111 2233" } } }), "s").evento, { titolo: "Serata", data_da_chiarire: true, ora_da_chiarire: true });
  assertEquals(rispostaCollaboratore(base(["orari"], { eventi: { V1: { data: "domani", ora: "sera" } } }), "s").evento, { titolo: "Serata" });
  const via = rispostaCollaboratore(base(TUTTE, { ancora: "V7", ancora_gruppo: "n:sparita" }), "s");
  assertEquals(via.palco, { assente: true }); assertEquals(via.evento, { titolo: "Serata" }); assertEquals((via.orari as Rec[]).length, 7);
});
Deno.test("titolo e nome con HTML o un telefono: il testo resta testo, il telefono no (14, a schermo nel lotto 1b)", () => {
  const r = rispostaCollaboratore(base(["orari"], { titolo: "Serata 347 111 2233", titolare: { nome: "", email: "marta@esempio.test" } }), "s");
  assertEquals((r.evento as Rec).titolo, "Concerto"); assertEquals(r.titolare, { nome: "marta@esempio.test", email: "marta@esempio.test" });
});
Deno.test("segnatempo: opaco, diverso per ogni stato del database e per la prova del titolare", async () => {
  const a = await segnoOpaco("a", null), b = await segnoOpaco("b", null), c = await segnoOpaco("a", "x");
  assert(/^[0-9a-f]{64}$/.test(a) && a !== b && a !== c && a !== "a"); assertEquals(a, await segnoOpaco("a", null));
});
