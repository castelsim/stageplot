// deno test --allow-read=supabase supabase/functions/_shared/condivisi.test.ts
// Condivisione, lotto 1a: che cosa esce verso un collaboratore. Solo dati inventati. I numeri fra parentesi sono i punti del § 14 della specifica.
import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import VERSIONI from "../../../test/fixtures/condivisi/versioni.json" with { type: "json" };
import CATALOGO from "./condivisi-catalogo.json" with { type: "json" };
import { type DatiGrezzi, orariPerCollaboratore, palcoPerCollaboratore, planimetriaPerCollaboratore, rispostaCollaboratore, scalettaPerCollaboratore, segnoOpaco, vociPerCollaboratore } from "./condivisi.ts";
import { sceltaVersioneCollaboratore } from "./project-sharing.ts";

type Rec = Record<string, unknown>;
const TUTTE = ["palco", "orari", "scaletta", "nomi", "pasti", "logistica"];
const SENZA_NOMI = TUTTE.filter((p) => p !== "nomi");
const conto = () => ({ n: 0 });
const CHIEDI = "Chiedi a Marta";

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
    ["violapost", "Vla 2-1", "Vla 2-1"], ["corista", "Coro 12", "Coro 12"], ["cantante", "Solista", "Solista"], ["cantante", "Cantante 347 111 2233", "Cantante"], ["cantante", "Solista (Ugo)", "Cantante"], ["cantante", "Voce 34 71 11 22", "Cantante"], ["cantante", "Voce 1 2 3 4", "Cantante"], ["cantante", "", ""],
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
  const c = conto(), r = orariPerCollaboratore(ORARI, false, CHIEDI, c);
  assertEquals(r, [
    { ora: "14:00", cosa: "Band a leggio", dove: "Palco", nota: "portare le sordine" }, { ora: "15:30", fine: "17:00", cosa: CHIEDI, nascosta: true, dove: "Sala" }, { da_chiarire: true, cosa: "Soundcheck" },
    { da_chiarire: true, cosa: "Cena" }, { ora: "21:00", cosa: CHIEDI, nascosta: true }, { da_chiarire: true, cosa: "Smontaggio" }, { ora: "23:30", cosa: "Carico del furgone" },
  ]);
  assertEquals(c.n, 5);   // «confermata da», l'ora col telefono, «da chiarire», «Compenso», «trecento»
  const conNomi = orariPerCollaboratore(ORARI, true, CHIEDI, conto());
  assertEquals(conNomi.map((x) => x.chi), ["Ugo, Pia", "Orchestra", undefined, undefined, "Ugo", undefined, undefined]);
  assertEquals(conNomi.length, 7);
});
Deno.test("una cella accessoria si giudica da sola: fonte tolta, troppo lunga o riservata = non esce", () => {
  const riga = (nota: string, dove = "") => orariPerCollaboratore(`| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n| 14:00 | Prova | | ${dove} | ${nota} |`, true, CHIEDI, conto())[0];
  assertEquals(riga("portare i leggii").nota, "portare i leggii");
  for (const n of ["x".repeat(301), "347 111 2233", "lo ha detto Ugo il 3/12", "confermato da Ugo"]) assertEquals(riga(n).nota, undefined, n.slice(0, 30));
  assert(!/mail di Ugo/i.test(JSON.stringify(riga("arrivo dal retro (fonte: mail di Ugo)"))));
  assertEquals(riga("", "347 111 2233").dove, undefined);
  for (const chi of ["Ugo 347 111 2233", "ugo@esempio.test", "x".repeat(301)]) assertEquals(scalettaPerCollaboratore(`| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n| 1 | Prova | ${chi} | |`, true, CHIEDI, conto()), [{ n: "1", titolo: "Prova" }], chi.slice(0, 20));
});
Deno.test("scaletta: chi canta solo con «Nomi», una colonna sconosciuta non esce mai", () => {
  const t = "| N° | Titolo | Chi canta | Note | Compenso |\n|---|---|---|---|---|\n| 1 | Canzone di prova | Ugo | radiomicrofono blu | 300 |\n| | PAUSA | | | |\n| 2 | Brano (chiamare 347 111 2233) | Pia | | |\n▸ Saluti";
  const c = conto();
  assertEquals(scalettaPerCollaboratore(t, false, CHIEDI, c), [{ n: "1", titolo: "Canzone di prova", nota: "radiomicrofono blu" }, { titolo: "PAUSA" }, { n: "2", titolo: CHIEDI, nascosta: true }, { titolo: "▸ Saluti" }]);
  assertEquals(c.n, 2);
  assertEquals(scalettaPerCollaboratore(t, true, CHIEDI, conto()).map((x) => x.chi), ["Ugo", undefined, "Pia", undefined]);
  assertEquals(scalettaPerCollaboratore("| Titolo | Tonalità di Ugo |\n|---|---|\n| Prova | Do |", true, CHIEDI, conto()), [{ titolo: "Prova" }]);
});
Deno.test("pasti e logistica: allergie, targhe e codici restano nascosti con tutto ciò che sta sotto, la riga resta", () => {
  const c = conto(), r = vociPerCollaboratore("Pranzo: 13:00 al bar del teatro\nAllergie:\n\n- Ugo noci\n- Pia: crostacei\nCena: buffet dopo lo spettacolo\nUgo: senza glutine", CHIEDI, c);
  assertEquals(r.length, 6);
  assertEquals(r[0], { testo: "13:00 al bar del teatro", etichetta: "Pranzo" });
  assertEquals(r[4], { testo: "buffet dopo lo spettacolo", etichetta: "Cena" });
  assert(!/Ugo|Pia|noci|crostacei|glutine/.test(JSON.stringify(r)), JSON.stringify(r));
  const l = JSON.stringify(vociPerCollaboratore("Scarico: dal retro, porta larga 2 m\nTarga: AB123CD\nCodice cancello: 4821\nWi-Fi: rete teatro password prova1234\nParcheggio: 4 posti", CHIEDI, conto()));
  assertStringIncludes(l, "dal retro"); assert(!/AB123CD|4821|prova1234/.test(l), l);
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
  assertEquals(rispostaCollaboratore(base(SENZA_NOMI), "s", true).nascoste, { orari: 5 });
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
