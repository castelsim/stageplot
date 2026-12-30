// deno test --allow-read=supabase supabase/functions/_shared/condivisi.test.ts
// Condivisione, lotto 1a: che cosa esce verso un collaboratore. Solo dati inventati. I numeri fra parentesi sono i punti del § 14 della specifica.
import { assert, assertEquals } from "jsr:@std/assert@1";
import VERSIONI from "../../../test/fixtures/condivisi/versioni.json" with { type: "json" };
import CATALOGO from "./condivisi-catalogo.json" with { type: "json" };
import { type DatiGrezzi, orariPerCollaboratore, palcoPerCollaboratore, planimetriaPerCollaboratore, rispostaCollaboratore, scalettaPerCollaboratore, segnoOpaco, titoliPerCollaboratore, vociPerCollaboratore } from "./condivisi.ts";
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
    planimetria: { _venueDoc: 1, active: "V9", images: { V1: { name: sentinella("planimetria"), _dataUrl: "data:image/png;base64," + pngDi("C"), _imgW: 10, _imgH: 10, altro: sentinella("planimetria") }, V9: { _dataUrl: "data:image/png;base64,WlpaWg==", name: sentinella("altra planimetria") } } },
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
Deno.test("«Nomi» spento: un'etichetta di sole parole da palco resta, una parola fuori elenco la fa cadere intera", () => {
  const cade = (type: string, label: string) => { const v = un({ type, label }).label; assert(v !== label, type + " «" + label + "» è uscita"); assert(!/ivo|anna|basso|corno|voce|leggio|viola/i.test(String(v)) || type === "corno", type + " «" + label + "» → " + v); };
  for (const [type, label] of [["astamic", "Voce lead"], ["astamic", "Lead vocal 2"], ["dimono", "DI piano"], ["dimono", "D.I. basso"], ["comboamp", "GT amp"], ["bassamp", "Basso amp"], ["pedana", "Drum riser"], ["pedana", "Batteria e percussioni"],
    ["wedge", "Mix 3 voce lead"], ["wedge", "MIX 2 - Chitarra L"], ["wedge", "Side fill R"], ["astamic", "Cori L/R"], ["astamic", "Mic viola"], ["astamic", "Voce + chitarra acustica"], ["cantante", "Voce lead"], ["cantante", "Voce e chitarra"], ["corista", "Backing vocals 2"],
    ["contrabbasso", "Basso"], ["cbx2", "Bassi 1-2"], ["corista", "Basso 1"], ["corno", "Corno 3"], ["vlnpost", "I Violini"], ["vlnpost", "Violino II"], ["grancoda", "Piano"], ["bassstand", "Basso"], ["wedge", "Basso"], ["wedge", "Mix 4 in ear"], ["astamic", "Hi-hat"], ["astamic", "Cassa"], ["astamic", "Kick in"], ["astamic", "Tom 1"], ["wedge", "L"], ["wedge", "L/R"], ["violapost", "Viola"], ["violapost", "Viola 2"], ["corista", "Soprano"], ["cantante", "Soprano"], ["leslie", "Leslie"], ["dimono", "DI BASSO"]]) assertEquals(un({ type, label }).label, label, type);
  /* una persona accanto a parole da palco */
  for (const l of ["Voce Anna", "Anna voce lead", "Voce lead (Anna)", "Mix Anna", "Voce lead di Anna", "Anna 1", "Chitarra Ivo"]) for (const t of ["cantante", "astamic", "wedge", "pedana"]) cade(t, l);
  /* cognomi che sono anche parole comuni */
  for (const c of ["Basso", "Corno", "Voce", "Piano", "Leggio"]) for (const l of ["D. " + c, "Ivo " + c, c + " Ivo", c + " D.", "D " + c, "L. " + c, "L " + c, "V. " + c, "V " + c, "I. " + c, "Vi " + c, c + " V.", "Di " + c, "D'" + c, "Viola " + c, "Tom " + c, "S. " + c, c + " R.", c + " Vi"]) {
    for (const t of ["cantante", "contrabbasso", "corno", "astamic", "wedge", "direttore"]) { const v = un({ type: t, label: l }).label; assert(v !== l, t + " «" + l + "» è uscita"); }
    assertEquals((palcoPerCollaboratore({ zones: [{ label: l }] }, false).zones as Rec[])[0].label, "", "zona " + l);
  }
  for (const l of ["Maestro Corno", "Direttore Piano", "Ospite Corno", "Solista Leggio", "Orchestra Corno", "MAESTRO CORNO", "Maestro Ottoni", "Ospite Ottoni", "Direttore Archi", "Solista Flauto"]) for (const t of ["direttore", "cantante", "wedge", "podio"]) cade(t, l);
  for (const [t, l] of [["direttore", "Basso"], ["vlnpost", "Basso"], ["cantante", "Basso"], ["cantante", "Corno"], ["tecnico", "Leggio"], ["vlnpost", "Violino Basso"], ["cantante", "Viola lead"], ["astamic", "Viola lead"], ["wedge", "Mix Viola"], ["wedge", "Viola"], ["wedge", "Tom chitarra"], ["astamic", "Tom"], ["cantante", "Tom 1"], ["cantante", "Cassa"], ["contrabbasso", "Basso L"], ["cantante", "DI BASSO"], ["contrabbasso", "DI BASSO"], ["contrabbasso", "DI basso"], ["cantante", "L"], ["astamic", "Viola Tom"], ["batteristaR", "Tom"], ["musBatteria", "Tom"], ["musTastiera", "Leslie"], ["astamic", "Viola"], ["wireless", "Viola"], ["vlnpost", "Viola"], ["vlnpost", "Scala"], ["vlnpost", "Ottoni"], ["corno", "Soprano"], ["vlnpost", "Flauto"], ["wedge", "1 V Basso"], ["musViolino2", "2 V Ottoni"], ["wedge", "DI BASSO"]]) assert(un({ type: t, label: l }).label !== l, t + " «" + l + "» è uscita");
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

/** Un PNG minimo; con un blocco in più se richiesto. I controlli dei blocchi non contano: non si ricalcolano. */
const pngDi = (dato: string, tipo = "", testo = "") => {
  const b = (t: string, x: string) => String.fromCharCode(0, 0, 0, x.length) + t + x + "\0\0\0\0";
  return btoa("\x89PNG\r\n\x1a\n" + b("IHDR", "\0\0\0\x01\0\0\0\x01\x08\0\0\0\0") + (tipo ? b(tipo, testo) : "") + b("IDAT", dato) + b("IEND", ""));
};
Deno.test("planimetria: solo quella della versione scelta, solo se accesa, solo un'immagine", () => {
  const PA = pngDi("A"), PB = pngDi("B");   // due immagini diverse e leggibili
  const img = (x: string) => ({ _dataUrl: "data:image/png;base64," + x, name: "pianta di Ugo.png", _imgW: 5, _imgH: 6 }), doc = { active: "B", variants: [{ id: "A", state: {} }, { id: "B", state: {} }] };
  const st = { venue: { enabled: true } }, tutte = { _venueDoc: 1, active: "B", images: { A: img(PA), B: img(PB) } };
  assertEquals(planimetriaPerCollaboratore(tutte, doc, { id: "A", stato: st }), { _dataUrl: "data:image/png;base64," + PA, _imgW: 5, _imgH: 6 });
  assertEquals(planimetriaPerCollaboratore(JSON.stringify(tutte), doc, { id: "A", stato: st })?._dataUrl, "data:image/png;base64," + PA);
  assertEquals(planimetriaPerCollaboratore(tutte, doc, { id: "A", stato: { venue: { enabled: false } } }), null);
  assertEquals(planimetriaPerCollaboratore(tutte, doc, { id: "A", stato: {} }), null);
  assertEquals(planimetriaPerCollaboratore({ _venueDoc: 1, images: { B: img(PB) } }, doc, { id: "A", stato: st }), null, "manca la sua: non si ripiega sull'altra");
  assertEquals(planimetriaPerCollaboratore(img(PB), doc, { id: "A", stato: st }), null, "formato vecchio con due versioni: non si sa di chi è");
  assertEquals(planimetriaPerCollaboratore({ _venueDoc: 2, assets: { x: img(PB) }, images: { B: { asset: "x" } } }, doc, { id: "A", stato: st }), null);
  assertEquals(planimetriaPerCollaboratore(img(PA), { variants: [{ id: "A", state: {} }] }, { id: "A", stato: st })?._dataUrl, "data:image/png;base64," + PA);
  assertEquals(planimetriaPerCollaboratore(img("QUFB"), { variants: [{ id: "A", state: {} }] }, { id: "A", stato: st }), null, "non si legge fino in fondo: non esce");
  assertEquals(planimetriaPerCollaboratore({ _dataUrl: "data:image/jpeg;base64," + pngDi("A", "tEXt", "GPS di Ugo") }, { variants: [{ id: "A", state: {} }] }, { id: "A", stato: st })?._dataUrl, "data:image/png;base64," + PA, "via i testi dentro il file, e il tipo è quello vero");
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
Deno.test("scaletta scritta a mano, senza riga dei trattini: i nomi delle colonne valgono lo stesso; senza nomi si legge solo se comincia dal numero", () => {
  const righe = "| Volare | litigato con Pia | Pia | 1 |\n| | altra lite | Ugo | 2 |";
  let c = conto(); assertEquals(scalettaPerCollaboratore("| Titolo | Note | Chi canta | N° |\n" + righe, false, CHIEDI, c), [{ n: "1", titolo: "Volare" }, { n: "2", titolo: CHIEDI, nascosta: true }]); assertEquals(c.n, 2);
  c = conto(); assertEquals(scalettaPerCollaboratore("| Volare | litigato con Pia | Pia | 1 |", false, CHIEDI, c), [{ titolo: CHIEDI, nascosta: true }]); assertEquals(c.n, 4);
  assertEquals(scalettaPerCollaboratore("| N° | Titolo | Chi canta | Note |\n| 1 | Prova | Ugo | lite |", false, CHIEDI, conto()), [{ n: "1", titolo: "Prova" }]);
  assertEquals(scalettaPerCollaboratore("| 1 | Note | | |\n| | PAUSA | | |", false, CHIEDI, conto()), [{ n: "1", titolo: "Note" }, { titolo: "PAUSA" }]);
  assertEquals(scalettaPerCollaboratore("| | Note | | |\n| 2 | Prova | | |", false, CHIEDI, conto()), [{ titolo: "Note" }, { n: "2", titolo: "Prova" }]);   // un brano che si chiama come una colonna
  assertEquals(scalettaPerCollaboratore("| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n| 1 | litigato con Pia |", false, CHIEDI, conto()), [{ titolo: CHIEDI, nascosta: true }]);
});
Deno.test("scaletta: una riga rimasta aperta o una colonna che non si conosce non fa uscire chi canta come titolo", () => {
  const NO = { titolo: CHIEDI, nascosta: true };
  for (const testa of ["", "| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n"]) { const c = conto(), v = scalettaPerCollaboratore(testa + "| 1 | Prova | | |\n| 2 | Alba | Ugo Neri | chiamare Ugo", false, CHIEDI, c); assertEquals(v[1], NO); assert(c.n > 0 && !JSON.stringify(v).includes("Ugo")); }
  for (const t of ["| N | Interprete | Titolo | Note |\n| 1 | Ugo Neri | Alba | |", "| N | Cantante | Canzone | Note |\n| 1 | Ugo Neri | Alba | |", "| 1 | Ugo Neri | Alba | |", "| | Ugo Neri | Alba | |", "| Brani | Interprete | Boh | Mah |\n| 1 | Ugo Neri | | |"]) { const g = JSON.stringify(scalettaPerCollaboratore(t, false, CHIEDI, conto())); assert(!g.includes("Ugo"), t + " → " + g); }
});
Deno.test("una riga di tabella che non si divide con certezza non esce, in nessuna sezione, nemmeno il pezzo finito a capo", () => {
  const T: Record<string, string> = { orari: "| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n| 10:00 | Prova | | Palco | |\n", scaletta: "| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n| 1 | Prova | | |\n", pasti: "| Pasto | Dove |\n|---|---|\n| Pranzo | mensa |\n" };
  const F: Record<string, (t: string, n: boolean) => Rec[]> = { orari: (t, n) => orariPerCollaboratore(t, n, CHIEDI, conto()), scaletta: (t, n) => scalettaPerCollaboratore(t, n, CHIEDI, conto()), pasti: (t, n) => vociPerCollaboratore(t, n, CHIEDI, conto()) };
  const rotte = ["| 2 | Alba | zorro", "| 2 | Alba | zorro\nzorro | resto |", "| 2 | Alba |\nzorro", "2 | Alba | zorro", "2 | Alba | zorro |", "Alba | zorro", "| 2 | Alba | zorro | a | b | c | d |", "| zorro |", "| 2 | Alba | zorro | altro | resto\n\nzorro", "| 2 | Al|ba | zorro | x | y |", "Pranzo: mensa | zorro"];
  for (const [sez, testa] of Object.entries(T)) for (const prima of [testa, ""]) for (const r of rotte) for (const nomi of [false, true]) for (const coda of ["", "\n| 3 | Neve | |"]) {
    if (sez === "pasti" && !prima && nomi && /^\|.*\|$/.test(r.split("\n")[0])) continue;   // senza altre righe è una tabella intera, e con «Nomi» si legge
    const g = JSON.stringify(F[sez](prima + r + coda, nomi)); assert(!g.includes("zorro"), sez + (nomi ? " con Nomi" : "") + ": " + JSON.stringify(prima + r + coda) + " → " + g);
  }
  assertEquals(F.scaletta("Alba\n- Neve", false), [{ titolo: "Alba" }, { titolo: "Neve" }]);   // un elenco senza tabelle resta un elenco
  assertEquals(F.scaletta(T.scaletta + "| 2 | Alba \\| Neve | | |", false)[1], { n: "2", titolo: "Alba | Neve" });
});
Deno.test("seconda rilettura: intestazioni che non sono dell'app, altri divisori, righe sotto un titolo riservato", () => {
  const or = (t: string, n = false, note = false) => JSON.stringify(orariPerCollaboratore(t, n, CHIEDI, conto(), note)), sc = (t: string, n = false, note = false) => JSON.stringify(scalettaPerCollaboratore(t, n, CHIEDI, conto(), note));
  const buona = "| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n| 10:00 | Carico | | Retro | |\n", no = (g: string, che: string) => assert(!/zorro/i.test(g), che + " → " + g);
  // orari: colonne in un altro ordine, senza trattini riconosciuti, in cima o sotto una tabella buona
  for (const prima of ["", buona]) for (const testa of ["| Orario | Attività | Dove | Chi | Note |", "| Time | What | Where | Who | Notes |", "| Orario | Attività | Dove | Chi | Note |\n| — | — | — | — | — |", "| Orario | Attività | Dove | Chi | Note |\n| === | === | === | === | === |"])
    for (const riga of ["| 18:00 | Prove | Palco | Zorro | tenda |", "| 18:00 | Prove | Palco | | zorro |"]) no(or(prima + testa + "\n" + riga), testa);
  no(or("| Orario | Attività | Chi | Note | Luogo |\n| 18:00 | Prove | Ugo | zorro | Palco |", true), "nota sotto «Dove», con Nomi");
  assertEquals(or("| Ora | Cosa | Chi | Dove | Nota |\n| 18:00 | Prove | | Palco | |"), '[{"ora":"18:00","cosa":"Prove","dove":"Palco"}]');   // quella dell'app va bene anche senza trattini
  // scaletta: intestazione sconosciuta a metà, o dopo un testo; senza intestazione niente «chi» e niente nota
  no(sc("| N | Titolo | Chi |\n|---|---|---|\n| 1 | Volare | tutti |\n| N | Interprete | Brano |\n| 2 | Zorro | Azzurro |"), "intestazione a metà");
  no(sc("Primo tempo\n| N | Interprete | Brano | Commento |\n| 1 | Zorro | | |"), "intestazione dopo un testo");
  no(sc("| 1 | Volare | zorro | Ugo |", true), "senza intestazione, con Nomi"); no(sc("| 1 | Volare | Ugo | zorro |", true, false), "nota senza intestazione");
  assertEquals(sc("| N | Titolo |\n|---|---|\n| 1 | Volare |\n| Note |\n| N° | Titolo | Chi canta |\n| 2 | Alba | Zorro |").includes("Alba"), true);   // un'intestazione conosciuta riapre
  // trattini a metà: la riga sopra non sparisce
  assertEquals(JSON.parse(sc("| N | Titolo |\n|---|---|\n| 1 | Alba |\n| 2 | Neve |\n|---|---|\n| 3 | Sera |")).length, 3);
  // altri divisori, tabulazioni, barre tutte con la barra rovescia
  for (const d of ["│", "¦", "｜", "∣", "┃", "║", "\t", "\\|"]) { const r = ["", "18:00", "Prove", "Zorro", "Palco", "zorro forte", ""].join(" " + d + " "), s = ["18:00", "Prove", "Zorro", "Palco"].join(d);
    for (const x of [r, s]) { no(or(x), JSON.stringify(x)); no(sc(x), JSON.stringify(x)); no(JSON.stringify(vociPerCollaboratore("Cena: ore 20 " + d + " Zorro " + d + " mensa\n" + x, false, CHIEDI, conto())), JSON.stringify(x)); } }
  for (const n of ["18:00;Prove;Zorro;Palco;forte"]) { no(or(n), n); no(sc(n), n); }
  no(sc("| N | Titolo | Chi | Nota |\n|---|---|---|---|\n| 1 | Volare | tutti | canta \\|\nZorro"), "barra finale scritta come testo");
  assertEquals(or("18:00\tProve"), '[{"ora":"18:00","cosa":"Prove"}]');   // un'ora, un tabulatore e il resto: riga normale
  // sotto «Compensi» o «Allergie», finché non ricomincia un'ora o un numero
  const g = or(buona + "| | Compensi | | | |\n| | Gigi | | zorro | |\n| | Zorro | | | |\n| 21:00 | Concerto | | Sala | |", true); no(g, "sotto Compensi"); assert(g.includes("Concerto"));
  no(or("| 20:00 | Allergie | | | |\n| | Ugo | | zorro | |"), "sotto Allergie"); no(or("| | Compensi | vedi sotto | | |\n| | Ugo | | zorro | |"), "con un rimando");
  assertEquals(sc("Compensi\nZorro 80\nZorro trecento\n| 1 | Alba | | |"), JSON.stringify([...Array(3).fill({ titolo: CHIEDI, nascosta: true }), { n: "1", titolo: "Alba" }]));
  no(sc("| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n| | Compensi | | |\n| | Ugo | zorro | zorro |", true, true), "sotto Compensi, celle accanto");
  assert(sc("| 1 | La dieta | | |\n| 2 | Alba | | |").includes("Alba"));   // un titolo numerato non copre niente
});
Deno.test("un foglio scritto dall'app resta leggibile anche con parole da intestazione nelle righe", () => {
  const T1 = "| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n", S1 = "| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n", or = (t: string, n: boolean) => JSON.stringify(orariPerCollaboratore(t, n, CHIEDI, conto())), sc = (t: string, n = true) => scalettaPerCollaboratore(t, n, CHIEDI, conto());
  for (const r of ["| 16:00 | Prove | Musicisti | Sala | |", "| 16:00 | Inizio | Musicisti | Sala | |", "| 21:00 | Inizio | Artisti | Palco | |", "| da definire | Fine | tutti | Palco | |", "| pomeriggio | Prove | Musicisti | Sala | |"]) for (const t of [T1 + r, r]) for (const n of [false, true]) assert(!or(t, n).includes(CHIEDI), t + " → " + or(t, n));
  assertEquals(sc(S1 + "| 1 | Alba | | |\n| 2 | Voce | Solisti | |\n| 3 | Time | Voci | |\n| 4 | Neve | | |").map((x) => x.titolo), ["Alba", "Voce", "Time", "Neve"]);
  assertEquals(sc(S1 + "| 1 | Alba | | |\n| — | — | — | — |\n| 2 | Neve | | |").map((x) => x.titolo), ["Alba", "Neve"]);   // uno stacco disegnato con le lineette
  // «Compensi» con una cella sola accanto copre lo stesso
  for (const r of ["| | Compensi | tutti | | |\n| | Gigi | | zorro | |", "| | Compensi | tutti | | vedi sotto |\n| | Gigi | | zorro | |", "| 23:00 | Compensi | | camerino | |\n| | Gigi | | zorro | |", "| | Allergie | coro | | |\n| | Zorro | | noci | |"]) for (const n of [false, true]) assert(!/zorro/i.test(or(T1 + r, n)), r);
  // intestazioni di parole mai viste
  for (const r of ["| Ora inizio | Attività svolta | Luogo evento | Persone coinvolte | Note varie |", "| H | Programma | Spazio | Team | Info |"]) assert(!/zorro/i.test(or(r + "\n| 18:00 | Prove | Palco | Zorro | |", false)), r);
  for (const r of ["| # | Vocalist | Opera |", "| Pos. | Vocalist | Opera |"]) assert(!/zorro/i.test(JSON.stringify(sc("| N° | Titolo | Chi canta |\n|---|---|---|\n| 1 | Alba | |\n" + r + "\n| 2 | Zorro | Neve |", false))), r);
  assert(!/zorro/i.test(JSON.stringify(sc("Paga\nZorro 80", false))));
  assertEquals(un({ type: "archi2leggio", label: "Violini I" }).label, "Violini I");
});
Deno.test("pasti: chi paga non esce mai, la cena sì quando il resto è chiaro; e si conta", () => {
  const v = (t: string, n: boolean, c = conto()) => [JSON.stringify(vociPerCollaboratore(t, n, CHIEDI, c, true)), c.n] as const;
  for (const n of [false, true]) {
    assertEquals(v("Cena orchestra: 18:45, foyer, paga Zorro", n), ['[{"testo":"18:45, foyer","etichetta":"Cena orchestra"}]', 1]);
    assertEquals(v("Cena band: 19:00, mensa, paga l'organizzatore; menu fisso", n)[0], '[{"testo":"19:00, mensa; menu fisso","etichetta":"Cena band"}]');
    for (const r of ["Cena: 19:00, paga Zorro solo per i tecnici", "Cena: 19:00, paga Zorro 20", "Cena: ore 19:00, foyer, paga Zorro", "Cena: paga Zorro", "Cena: 19:00, la paga Zorro", "Paga: Zorro", "Cena: 19:00, foyer, paga forse Zorro", "Cena: 19:00, foyer, pagano Zorro e Ugo", "Cena: 19:00, foyer — paga Zorro"]) {
      const [g, c] = v(r, n); assert(!/zorro/i.test(g) && g.includes(CHIEDI), r + " → " + g); assertEquals(c, 1, r);
    }
    assert(!/zorro/i.test(v("Compensi\n- Cena: 19:00, foyer, paga Zorro", n)[0]));
  }
});
Deno.test("scaletta: senza il via di cnd_dati la colonna Note non esce, e si conta", () => {
  const c = conto(), t = "| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n| 1 | Prova | | Ugo 27/12 14:30 · stona |";
  assertEquals(scalettaPerCollaboratore(t, true, CHIEDI, c), [{ n: "1", titolo: "Prova" }]); assertEquals(c.n, 1);
  assertEquals(rispostaCollaboratore(base(["scaletta"], { sezioni: { scaletta: t } }), "s", true).nascoste, { scaletta: 1 });
  assertEquals((rispostaCollaboratore(base(["scaletta", "note"], { sezioni: { scaletta: "| N° | Titolo | Chi canta | Note |\n| 1 | Prova | | radio blu |" }, scaletta_note: true }), "s").scaletta as Rec[])[0].nota, "radio blu");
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
  /* nel titolo di un concerto i numeri hanno più libertà: queste regole lì sono sole */
  for (const l of ["347:111:2233", "347 111 2233", "347 1951 2033", "TV 123456", "WiFi teatro\nospiti2024", "Marta chiocciola posta.test"]) assertEquals((rispostaCollaboratore(base(["orari"], { titolo: l }), "s").evento as Rec).titolo, "Concerto", l);
  for (const l of ["Ugo Rossi", "Fondale"]) { assertEquals((un({ type: "custom", cust: { shapes: [{ k: "text", s: l }] } }, false).cust as Rec).shapes, [], l); assertEquals(un({ type: "testo", label: l }, false), undefined, l); }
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

/* ── rilettura indipendente della 706: gli stessi testi in ogni punto da cui può uscire una scritta ── */
/** Dove esce un testo, con tutte le parti e i nomi accesi. */
function escono(t: string): string[] {
  const el = (x: Rec) => palcoPerCollaboratore({ items: [{ type: "cantante", id: "i1", x: 1, y: 1, ...x }] }, true), dove: string[] = [], dentro = (n: string, x: unknown) => { if (JSON.stringify(x ?? null).includes(JSON.stringify(t).slice(1, -1))) dove.push(n); };
  const cella = t.replaceAll("|", "/"), r = rispostaCollaboratore(base(TUTTE, { titolo: t, eventi: { V1: { luogo: t } }, sezioni: {
    convocazioni: `| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n| 10:00 | ${cella} | | | |\n| 11:00 | Prova | ${cella} | | |\n| 12:00 | Prova | | ${cella} | |\n| 13:00 | Prova | | | ${cella} |`,
    scaletta: `| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n| 1 | ${cella} | | |\n| 2 | Brano | ${cella} | |`, pasti: "Cena: " + t, logistica: "Scarico: " + t } }), "s") as Rec;
  for (const k of ["orari", "scaletta", "pasti", "logistica", "evento"]) dentro(k, r[k]);
  dentro("etichetta", el({ label: t })); dentro("persona", el({ persona: t })); dentro("testo", el({ type: "testo", label: t })); dentro("forma", el({ cust: { nome: "", shapes: [{ k: "text", s: t, x: 0, y: 0 }] } }));
  dentro("zona", palcoPerCollaboratore({ zones: [{ id: "z1", label: t, x: 0, y: 0, w: 1, h: 1 }] }, true));
  return dove;
}
Deno.test("compensi, recapiti e profili: non escono da nessun punto, nemmeno con «Nomi» acceso", () => {
  for (const t of ["Ugo 1.5k", "Ugo 1.5 k", "2.5 mila a Ugo", "Ugo 1.30k", "1,5K a Ugo", "300 + iva", "Ugo trecento + iva", "IVA esclusa Ugo", "3k", "300 cad", "150 al giorno", "Ugo 1200", "Violino 300", "Mic Ugo 150",
    "tel 12345", "tel. 12.05.34", "phone 12.05.34", "int. 214 chiedere di Ugo", "t.me/ugo", "@ugorossi", "instagram.com/ugo", "scrivi a @ugo.r",
    "Rossi, saldo 1500", "Rossi 1500 netti", "Rossi, offerta 1500", "Ugo 12 k", "Ugo 12 mila", "Ugo 80 al giorno", "Saldo Ugo 1995", "Rossi K 300", "Rossi 1500", "Ugo 2000", "Rossi, importo 1550", "Rossi totale 1950", "Rossi resta 1950", "Rossi concordato 1950", "Rossi (1550)", "Rossi 1550 + cena", "Rossi 80 pro capite", "Rossi 80 per musicista", "Rossi 80 a data", "Rossi, saldo millecinquecento", "Rossi 1500-2000", "Rossi 1550-1650", "Rossi 1555-1560", "Ugo 12k", "Ingresso artisti 1985", "24 mila baci 1950 netti", "Ugo prende 1995", "Ugo 1995 l'ora", "Accesso: 1985", "Ingresso artisti: tasto 1985", "retro, sblocco 1985", "digitare 1985",
    "ugo (a) posta.test", "ugo[at]posta", "ugo(a)posta", "ugo at posta.test", "ugo at gmail com", "signal.me/ugo", "IG ugorossi", "Telegram ugorossi", "cell. 12/05/34", "Ugo trecento + i.v.a."]) assertEquals(escono(t), [], t);
  /* dove un numero può essere solo un brano la regola è un'altra: qui contano il palco, il titolo del concerto e il luogo */
  for (const t of ["Ugo 80", "Violino 12 all'ora", "Voce 80 a testa", "3. Ugo 1550", "Ugo 1980", "Ugo Basso 80", "Batteria 15/h", "Batteria 15 Euri", "300 canali"]) assertEquals(escono(t).filter((d) => d !== "scaletta" && d !== "evento"), [], t);
});
Deno.test("accanto a una parola da codice o fuori da un titolo i numeri innocui non lo sono", () => {
  for (const t of ["citofono Violino 12", "PIN Viola 3", "codice 12 min", "cancello Ugo 14", "allarme 16 canali"]) assertEquals(escono(t), [], t);
  for (const t of ["Mozart K 525", "BWV 1043"]) assertEquals(escono(t).sort(), ["evento", "scaletta"], t);
});
Deno.test("scritte del palco, minuti, canali, posti e anni si leggono", () => {
  for (const t of ["Violino 1", "Mic 3 Ugo", "Tromba 2, Tromba 3", "CH 12", "16 canali", "Cambio palco 15 min", "Mix 3"]) { const d = escono(t); for (const k of ["etichetta", "persona", "testo", "forma", "zona", "orari"]) assert(d.includes(k), t + " in " + k + ": " + d); }
  for (const t of ["Concerto 2026", "Tributo Queen 1985", "Natale 12.12.2026", "Musica del 1700", "Anni 2000", "Concerto offerto alla cittadinanza"]) assert(escono(t).includes("evento"), t);
  assertEquals((palcoPerCollaboratore({ items: [{ type: "testo", id: "i1", x: 1, y: 1, label: "Riga uno\nriga due" }] }, true).items as Rec[])[0].label, "Riga uno\nriga due", "gli a capo restano");
});
Deno.test("chi offre il pasto non esce, comunque sia scritto; l'ora e il posto sì", () => {
  for (const c of ["offre Zorro", "offerta da Zorro", "offerta dal Comune", "offerta dall'Ente", "a carico dell'organizzatore", "a carico di Zorro", "a spese di Zorro", "a nostro carico", "conto a Zorro", "salda Zorro", "pagata da Zorro", "hosted by Zorro"]) {
    assertEquals(escono(c).filter((d) => d !== "scaletta" && d !== "evento" && !(d === "logistica" && /^a (carico|spese) d/.test(c))), [], c); assertEquals(escono("Cena " + c).filter((d) => d !== "scaletta" && d !== "evento"), [], c);
    for (const parti of [TUTTE, SENZA_NOMI]) {
      const v = (t: string) => { const n = { n: 0 }, r = vociPerCollaboratore(t, parti === TUTTE, CHIEDI, n, true); return [r, n.n]; };
      assertEquals(v("Cena: 20:00, foyer, " + c), [[{ testo: "20:00, foyer", etichetta: "Cena" }], 1], c); assertEquals(v("Cena: " + c), [[{ testo: CHIEDI, nascosta: true, etichetta: "Cena" }], 1], c);
      for (const x of ["Cena: 20:00, 12 a testa, " + c, "Cena: 20:00, " + c + ", Ugo", "Cena: 20:00, " + c + " e Ugo", "Cena: " + c + ", 20:00", "Cena: quindici, foyer, " + c, c + ": Cena alle 20:00", "Cena: 20:00, " + c + " solo per Ugo"]) { const s = JSON.stringify(v(x)); assert(!/Zorro|Comune|Ente|carico|12|Ugo/.test(s) && s.includes(CHIEDI), x + " → " + s); }
    }
  }
  assert(escono("Conto alla rovescia").includes("orari")); assert(escono("Canta Iva Rossi").includes("orari"));
});
Deno.test("chi offre, detto in breve: dove si parla di cibo non esce; altrove è chi porta il materiale", () => {
  const voci = (t: string, pasti: boolean, nomi = true) => { const n = { n: 0 }; return [vociPerCollaboratore(t, nomi, CHIEDI, n, pasti), n.n]; };
  for (const c of ["offerta di Zorro", "offerta Zorro", "a carico Zorro", "a carico nostro", "a spese nostre", "saldata da Zorro", "sponsorizza Zorro", "sul conto di Zorro", "ospiti di Zorro", "ospiti dell'ente", "ci pensa Zorro", "fornita dal Comune", "fornita dall'ente", "a cura del Comune", "a cura dell'ente", "provvede il Comune", "se ne occupa Zorro", "spesata dal Comune", "coperta da Zorro", "copre Zorro", "omaggio di Zorro", "conto Comune", "fornito tutto dal Comune", "la fornisce Zorro", "ospiti Zorro"]) for (const nomi of [true, false]) {
    assertEquals(voci("Cena: 20:00, foyer, " + c, true, nomi), [[{ testo: "20:00, foyer", etichetta: "Cena" }], 1], c);
    assertEquals(voci("Cena: 20:00, " + c, false, nomi), [[{ testo: CHIEDI, nascosta: true, etichetta: "Cena" }], 1], c);
    const riga = JSON.stringify(orariPerCollaboratore("| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n| 20:00 | Cena | | | " + c + " |", nomi, CHIEDI, { n: 0 }, true)); assert(riga.includes("Cena") && !/Zorro|carico|spese|ente|Comune/.test(riga), riga);
  }
  assertEquals(voci("Tutti: 20:00, a carico nostro o di Zorro", true), [[{ testo: CHIEDI, nascosta: true }], 1]);
  for (const c of ["offre lui", "offerta", "a carico", "ci pensa", "paga tutto", "paga lui", "a proprie spese e basta"]) assertEquals(voci("Cena: 20:00, Zorro, " + c, true)[0], [{ testo: CHIEDI, nascosta: true, etichetta: "Cena" }], c);
  for (const t of ["Service: a carico di Zorro", "Hotel: a carico di Ugo Zorro", "Furgone: a spese di Zorro", "Viaggio: a carico dei musicisti", "Hotel: a carico del teatro Zorro", "Service: a spese del Comune"]) for (const nomi of [true, false]) assertEquals(voci(t, false, nomi)[1], 1, t);
  for (const t of ["a carico del service", "3 tecnici, a carico del Comune", "63 A, a carico del teatro", "pedane fornite dal Comune"]) assertEquals(voci("Montaggio: " + t, false), [[{ testo: t, etichetta: "Montaggio" }], 0], t);
  assert(!/Zorro/.test(JSON.stringify(voci("Montaggio: 3 tecnici\nCibo\n- a carico di Zorro", false)))); assert(!/a carico/.test(JSON.stringify(voci("Cibo per tutti\nMontaggio: a carico del Comune", false)))); assertEquals(voci("Montaggio: paga il Comune", false)[1], 1);
});
Deno.test("testi di mestiere che non vanno nascosti, e canzoni", () => {
  for (const t of ["Ingresso musicisti 15 min prima", "Entrata coro 5 min dopo", "Tastiera 2, tasti pesati", "Prova coro (A) e coro (B)", "Gruppo (A) in palco", "Mixer digitale 32 canali"]) for (const d of ["orari", "pasti", "logistica", "testo"]) assert(escono(t).includes(d), t + " · " + d);
  for (const t of ["Paganini, Capriccio 24", "Requiem K 626", "Sonata K 331", "24 mila baci", "24.000 baci", "Omaggio a Paganini 2026", "Festival della Costa 2026", "Concerto in quota 2026", "Concerto a ingresso libero 12 dicembre", "Ingresso libero 2026", "Digital Festival 2026", "Verdi 1813-1901", "Musica del 1685", "Bach 1685-1750", "Bach (1685-1750)", "Bruch 1838-1920", "Sinfonia n. 41 K 551", "Concerto n. 20 K 466", "Mozart, Concerto n. 5 K 219"]) for (const d of ["scaletta", "evento"]) assert(escono(t).includes(d), t + " · " + d);
});
Deno.test("scaletta a righe sciolte: un nome con una cifra non è un titolo", () => {
  const titoli = (t: string) => (rispostaCollaboratore(base(TUTTE, { sezioni: { scaletta: t } }), "s").scaletta as Rec[]).map((v) => v.titolo);
  assertEquals(titoli("1. Neve sul lago\n2. Ugo 80\n3. Ugo 1500\n4. Ugo Rossi 250\nTributo 1985"), ["1. Neve sul lago", CHIEDI, CHIEDI, CHIEDI, "Tributo 1985"]);
});
Deno.test("titolo e luogo di un invito passano dallo stesso filtro della pagina", () => {
  for (const t of ["Matrimonio Rossi, saldo 1.200", "Gala budget 3000", "800 netti", "fee 300", "Concerto confidenziale", "Serata 347 111 2233", "Ugo 1.5k"]) {
    const r = titoliPerCollaboratore({ inviti: [{ id: "a", titolo: t, luogo: t, altro: t }], concerti: [{ id: "b", titolo: t, luogo: t }] });
    assertEquals(r, { inviti: [{ id: "a", titolo: "Concerto" }], concerti: [{ id: "b", titolo: "Concerto" }] }, t);
    assertEquals((rispostaCollaboratore(base(TUTTE, { titolo: t, eventi: { V1: { luogo: t } } }), "s").evento as Rec).titolo, "Concerto", t);
  }
  assertEquals(titoliPerCollaboratore({ inviti: [{ id: "a", titolo: "Concerto di gennaio", luogo: "Teatro di prova", titolare: "x" }] }), { inviti: [{ id: "a", titolo: "Concerto di gennaio", luogo: "Teatro di prova" }], concerti: [] });
  for (const x of [null, [], "x", { inviti: "x", concerti: [null, 3, { titolo: "senza codice" }] }]) assertEquals(titoliPerCollaboratore(x), { inviti: [], concerti: [] });
});

// ───────── una parte spenta non esce nemmeno dalle altre (30/12/2026)
const SENZA_PASTI = ["orari", "scaletta", "logistica", "palco", "nomi", "note"];
const risposta = (parti: string[], sezioni: Rec, stato: Rec = {}) => rispostaCollaboratore({ titolare: { nome: "Marta", email: "marta@esempio.test" }, titolo: "Serata", parti, documento: stato, eventi: {}, sezioni, scaletta_note: true }, "s", true);
const O1 = "| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n";

Deno.test("con «Pasti» spento un pasto non esce dagli orari, nemmeno la sua ora", () => {
  const pasti = ["Pranzo", "Pausa pranzo", "Cena orchestra", "Cena · 40", "CENA", "Cène", "Orchestra: cena", "Orario cena", "Buffet", "Catering", "Arrivo catering", "Colazione", "Merenda coro", "Aperitivo", "Rinfresco", "Lunch", "Crew dinner", "Pizza per tutti", "Ristorante", "Dinner (TBC)"];
  for (const p of pasti) {
    const t = O1 + `| 09:00 | Scarico | | Retro | |\n| 19:17-20:23 | ${p} | Tecnici | Foyer | |\n| 21:00 | Concerto | | | |`;
    for (const parti of [["orari"], SENZA_PASTI]) {
      const r = risposta(parti, { convocazioni: t }), s = JSON.stringify(r.orari);
      assertEquals((r.orari as Rec[]).map((x) => x.ora), ["09:00", "21:00"], p); assert(!/19:17|20:23|Foyer|Tecnici/.test(s), p + s);
      assertEquals((r.nascoste as Rec).orari, 1, p);   // il titolare lo sa da «Prova come»
    }
    const acceso = risposta(["orari", "pasti"], { convocazioni: t }).orari as Rec[]; assertEquals(acceso.length, 3, p); assertEquals(acceso[1].ora, "19:17");
  }
});
Deno.test("con «Pasti» spento un pasto non esce nemmeno se l'ora è in dubbio, nel giorno accanto o la tabella non è quella dell'app", () => {
  for (const riga of ["| 19:17 o 20:23? | Cena | | | |", "| | Cena alle 19:17 | | | da chiarire |", "| 17/04 19:17 | Cena | | | chiesto il 29/12 a Ugo Neri, da confermare |", "| ore 19:17 | Cena | | | |"])
    assertEquals(risposta(SENZA_PASTI, { convocazioni: O1 + riga }).orari, [], riga);
  const r = risposta(["orari"], { convocazioni: "| Ora | Cosa | Persone | Dove |\n|---|---|---|---|\n| 09:00 | Scarico | 4 | Retro |\n| 19:17 | Cena | 40 | Foyer |" }); assert(!JSON.stringify(r).includes("19:17"), JSON.stringify(r.orari));
});
Deno.test("con «Pasti» spento una convocazione che nomina un pasto resta, con la sua ora e senza il testo", () => {
  for (const cosa of ["Band a leggio, poi cena alle 19:17", "Prove e cena", "Cena e soundcheck", "Pranzo, poi prove 15:47"]) {
    const r = risposta(SENZA_PASTI, { convocazioni: O1 + `| 16:00 | ${cosa} | Band | Palco | |` }).orari as Rec[];
    assertEquals(r.length, 1, cosa); assertEquals([r[0].ora, r[0].cosa, r[0].nascosta], ["16:00", CHIEDI, true], cosa); assert(!/19:17|15:47|cena|pranzo/i.test(JSON.stringify(r)), cosa);
  }
  const r = risposta(SENZA_PASTI, { convocazioni: O1 + "| 16:00 | Prove | catering 19:17 | Ristorante Prova | cena alle 19:17 |" }).orari as Rec[];
  assertEquals(r, [{ ora: "16:00", cosa: "Prove" }]);
});
Deno.test("con «Pasti» spento ciò che non è un pasto non sparisce mai", () => {
  const orari = (cosa: string) => risposta(SENZA_PASTI, { convocazioni: O1 + `| 16:00 | ${cosa} | | | |` }).orari as Rec[];
  for (const c of ["Prove prima di cena", "Prove dopo la cena", "Soundcheck dopo il pranzo", "Prove fino a cena", "Rehearsal after lunch"]) assertEquals(orari(c), [{ ora: "16:00", cosa: c }], c);
  for (const c of ["Pranzo di lavoro con soundcheck", "Pranzo e riunione", "Cena, poi concerto"]) assertEquals(orari(c).map((x) => [x.ora, x.cosa]), [["16:00", CHIEDI]], c);
  const brani = ["Colazione da Tiffany", "Breakfast in America", "Medley: Il pranzo è servito, La cena", "A cena con te", "Cena", "Aggiungi un posto a tavola", "Food, glorious food", "Lunch"];
  const num = risposta(SENZA_PASTI, { scaletta: "| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n" + brani.map((b, i) => `| ${i + 1} | ${b} | | |`).join("\n") }).scaletta as Rec[];
  assertEquals(num.map((x) => x.titolo), brani);
  const lib = brani.filter((b) => b !== "Cena" && b !== "Lunch"); assertEquals((risposta(SENZA_PASTI, { scaletta: "| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n" + lib.map((b) => `| | ${b} | | |`).join("\n") }).scaletta as Rec[]).map((x) => x.titolo), lib);
  for (const p of ["Cena", "PAUSA CENA", "Pausa pranzo 40 min", "Cena orchestra alle 19:17"]) { const r = risposta(SENZA_PASTI, { scaletta: "| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n| | " + p + " | | |" }); assertEquals([r.scaletta, (r.nascoste as Rec).scaletta], [[], 1], p); }
});
Deno.test("con «Pasti» spento un pasto non esce da logistica, scaletta e palco; il resto non si perde", () => {
  const log = "Arrivo: 14:00\nCena: 19:17 al foyer\nHotel: Albergo Prova\nRistorante: Da Prova, 19:17\nParcheggio: dietro il teatro\nCamerini: 3, cena alle 19:17 nel 2\nScarico: dalle 9\nPasti:\n- Orchestra: 19:17\n- Tecnici: 20:23\n\nZTL: varco nord";
  const r = risposta(["logistica"], { logistica: log }), v = r.logistica as Rec[], s = JSON.stringify(v);
  assert(!/19:17|20:23|Cena|Pasti|Ristorante|foyer/.test(s), s);
  for (const e of ["Arrivo", "Hotel", "Parcheggio", "Scarico", "ZTL"]) assert(v.some((x) => x.etichetta === e && !x.nascosta), e + s);
  assert((r.nascoste as Rec).logistica as number >= 6);
  assert(JSON.stringify(risposta(["logistica", "pasti"], { logistica: log }).logistica).includes("19:17 al foyer"));
  const sc = risposta(SENZA_PASTI, { scaletta: "| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n| 1 | Colazione da Tiffany | | mic 1 |\n| | Cena 19:17 | | |\n| 2 | Prova | | cena alle 19:17 |" });
  assertEquals(sc.scaletta, [{ n: "1", titolo: "Colazione da Tiffany", nota: "mic 1" }, { n: "2", titolo: "Prova" }]);
  const stato = { items: [{ type: "testo", id: "i1", x: 1, y: 1, label: "Cena 19:17" }, { type: "testo", id: "i2", x: 1, y: 1, label: "Palco principale" }, { type: "custom", id: "i3", x: 1, y: 1, cust: { nome: "Buffet 19:17", shapes: [{ k: "text", x: 0, y: 0, s: "Pranzo ore 12:47" }] } }], zones: [{ id: "z1", kind: "audio", x: 1, y: 1, w: 1, d: 1, label: "Cena 19:17" }] };
  const p = JSON.stringify(risposta(SENZA_PASTI, {}, stato).palco); assert(!/19:17|12:47/.test(p) && p.includes("Palco principale"), p);
});
Deno.test("con «Nomi» spento chi se ne occupa non esce da nessuna parte; un ente sì", () => {
  for (const x of ["se ne occupa Ugo Neri", "ci pensa Ugo", "referente Ugo Neri", "responsabile: Ugo Neri", "chiedere a Ugo", "in carico a Ugo Neri", "autista Ugo", "contact Ugo Neri"]) {
    const r = risposta(["orari", "scaletta", "note", "pasti", "logistica"], { convocazioni: O1 + `| 16:00 | Prove, ${x} | | Palco, ${x} | ${x} |`, logistica: `Scarico: dalle 9, ${x}\nHotel: Albergo Prova; ${x}`, pasti: `Cena: 19:30, ${x}, foyer`, scaletta: `| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n| 1 | Prova | | ${x} |` });
    assert(!JSON.stringify(r).includes("Ugo"), x + JSON.stringify(r));
  }
  assertEquals(risposta(["logistica"], { logistica: "Scarico: dalle 9:00, ci pensa il service" }).logistica, [{ testo: "dalle 9:00, ci pensa il service", etichetta: "Scarico" }]);
  assert(JSON.stringify(risposta(["logistica", "nomi"], { logistica: "Hotel: Albergo Prova, se ne occupa Ugo Neri" })).includes("Ugo Neri"));
});
Deno.test("con «Nomi» spento una frase con una persona dentro non esce, in nessuna parte libera; un luogo sì", () => {
  const P = ["orari", "scaletta", "note", "pasti", "logistica"];
  const dove = (x: string, parti = P) => {
    const r = risposta(parti, { convocazioni: O1 + `| 16:00 | ${x} | | | |\n| 17:00 | Prove | | ${x} | ${x} |`, scaletta: `| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n| 1 | Prova | | ${x} |`, logistica: `Scarico: ${x}`, pasti: `Cena: ${x}` });
    const o = r.orari as Rec[]; return [o[0].cosa, o[1].dove, o[1].nota, (r.scaletta as Rec[])[0].nota, (r.logistica as Rec[])[0].testo, (r.pasti as Rec[])[0].testo].map((v) => v === x);
  };
  const NIENTE = Array(6).fill(false), TUTTO = Array(6).fill(true);
  for (const x of ["Ugo porta le pizze", "apre Marco Neri alle 8", "furgone, porta Marco", "apre marco", "MARCO APRE", "lo fa Gianfranco Bianchi", "parlare con il sig. Neri", "Dott.ssa Neri al varco", "don Neri apre", "il furgone di Rosa", "Rosa Neri al banco", "in Via Roma apre Marco"]) { assertEquals(dove(x), NIENTE, x); assertEquals(dove(x, [...P, "nomi"]), TUTTO, x); }
  for (const x of ["ingresso da Via Marco Polo 3", "vicino al Teatro San Marco, lato nord", "Hotel Villa Luisa, piano 2", "sala Giovanni XXIII", "dietro il teatro", "gelatina rosa sul fondo", "piazza Vittorio Veneto, lato nord"]) assertEquals(dove(x), TUTTO, x);
  // la riga resta, con la sua ora; il titolo di una canzone non è una persona
  assertEquals((risposta(P, { convocazioni: O1 + "| 16:00 | Prove con Marco | | | |" }).orari as Rec[])[0], { ora: "16:00", cosa: CHIEDI, nascosta: true });
  assertEquals((risposta(P, { scaletta: "| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n| 1 | Anna e Marco | | |" }).scaletta as Rec[])[0].titolo, "Anna e Marco");
});
Deno.test("pasti e persone: i casi che una regola sola lascerebbe passare", () => {
  const strana = risposta(SENZA_PASTI, { convocazioni: "| Ora | Persone | Momento | Posto |\n|---|---|---|---|\n| 09:00 | 4 | Scarico | Retro |\n| 19:17 | 40 | Cena | Foyer |" }); assertEquals((strana.orari as Rec[]).flatMap((x) => x.ora ?? []), ["09:00"], JSON.stringify(strana.orari));
  const sc = (t: string) => (risposta(SENZA_PASTI, { scaletta: "| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n" + t }).scaletta as Rec[]).map((x) => x.titolo);
  assertEquals(sc("| | Intervallo, cena alle 19:17 | | |"), [CHIEDI]); assertEquals(sc("| 3 | Cena alle 19:17 | | |"), [CHIEDI]);
  const log = (t: string, parti = SENZA_PASTI) => JSON.stringify(risposta(parti, { logistica: t }).logistica);
  const cam = "Camerini: primo piano, cena alle 19:17"; assert(!log(cam).includes("19:17"), log(cam)); assert(log(cam, [...SENZA_PASTI, "pasti"]).includes("19:17"));
  for (const t of ["Pasti: vedi sotto\n- Orchestra al foyer\n- Tecnici sul retro\n\nHotel: Albergo Prova", "Pasti:\n- Orchestra al foyer\n- Tecnici sul retro\n\nHotel: Albergo Prova"]) { const s = log(t); assert(!/foyer|sul retro/.test(s) && s.includes("Albergo Prova"), s); }
  const sotto = log("Pasti: vedi sotto\nCamerini: 19:17\n\nHotel: Albergo Prova"); assert(!sotto.includes("19:17") && sotto.includes("Albergo Prova"), sotto);   // subito sotto «vedi sotto» si parla ancora di pasti
  for (const x of ["se ne occupa Neri", "ci pensa Neri", "referente Neri", "chiedere a Neri"]) { const s = JSON.stringify(risposta(["orari", "note", "logistica"], { convocazioni: O1 + `| 16:00 | Prove | | palco, ${x} | ${x} |`, logistica: "Scarico: dal retro, " + x })); assert(!s.includes("Neri"), x + s); }
});
Deno.test("con «Pasti» spento un pasto detto con altre parole, nel titolo, nel luogo o nel nome della versione non esce", () => {
  for (const p of ["Si mangia", "Tutti a tavola", "Pizzata", "Apericena", "Pranzetto", "Tramezzini", "Coffee break", "Vitto", "I musicisti cenano", "Break mangiare"]) {
    const t = O1 + `| 19:17 | ${p} | Band | Foyer | |\n| 21:00 | Concerto | | | |`;
    assertEquals((risposta(["orari"], { convocazioni: t }).orari as Rec[]).map((x) => x.ora), ["21:00"], p);
    assertEquals((risposta(["orari", "pasti"], { convocazioni: t }).orari as Rec[]).length, 2, p);
  }
  for (const x of ["Scarico: 14:00, alle 19:30 si mangia", "Dopo il concerto: pizzata alle 23:30"]) assert(!/19:30|23:30/.test(JSON.stringify(risposta(["logistica", "nomi"], { logistica: x }))), x);
  const tutto = (parti: string[], t: string) => rispostaCollaboratore({ titolare: { nome: "Marta", email: "marta@esempio.test" }, titolo: t, parti, ancora: "V1", documento: { active: "V1", variants: [{ id: "V1", name: t, state: { titolo: t, variante: t, items: [{ type: "sedia", x: 1, y: 1, w: 50, d: 50, persona: t, perChi: t, rfChi: t }] } }] }, eventi: { V1: { luogo: t } }, sezioni: {} }, "s");
  for (const t of ["Cena spettacolo ore 19:30", "Ristorante di prova, cena 19:30", "Pranzo alle 13", "Buffet a mezzogiorno"]) assert(!/19:30|13|mezzogiorno/.test(JSON.stringify(tutto(["palco", "nomi"], t))), t + JSON.stringify(tutto(["palco", "nomi"], t)));
  const palco = (parti: string[]) => tutto(parti, "Cena spettacolo ore 19:30").palco as Rec;   // la prova vale solo se il disegno c'è, e con «Pasti» acceso si legge
  assertEquals((palco(["palco", "nomi", "pasti"]).stato as Rec).titolo, "Cena spettacolo ore 19:30"); assertEquals((palco(["palco", "nomi"]).stato as Rec).titolo, "");
  for (const parti of [["palco", "nomi", "pasti"], ["palco", "nomi"]]) assertEquals((tutto(parti, parti.length > 2 ? "Cena spettacolo ore 19:30" : "Cena di gala 2027").evento as Rec).titolo, parti.length > 2 ? "Cena spettacolo ore 19:30" : "Cena di gala 2027");
  const v = { id: "a", titolo: "Cena spettacolo ore 19:30", luogo: "Foyer, cena 19:30" };
  assertEquals(titoliPerCollaboratore({ inviti: [v], concerti: [{ ...v, parti: ["pasti"] }] }), { inviti: [{ id: "a", titolo: "Concerto" }], concerti: [v] });
});
Deno.test("una domanda aperta non esce, nemmeno senza «da confermare»; un'indicazione sì", () => {
  const TUTTE = ["orari", "note", "pasti", "logistica", "nomi"];
  for (const x of ["chiesto il 29/12 a Quirino", "richiesto al Comune", "asked Quirino on 29/12", "sentire Quirino", "da sentire Quirino", "attendo risposta", "in attesa di conferma", "Quirino non ha risposto", "manca la risposta di Quirino", "permesso in dubbio", "chi lo chiede"]) {
    const s = JSON.stringify(risposta(TUTTE, { pasti: `Cena: 19:30, foyer; ${x}`, logistica: `ZTL: ${x}`, convocazioni: O1 + `| 15:00 | Prove | | Palco | ${x} |` }));
    assert(!/Quirino|Comune|foyer|risposta|conferma|dubbio|chiede/.test(s), x + " " + s);
  }
  for (const x of ["Domande aperte:\n- chi porta il piano\n- quante sedie", "Da chiedere:\n- chi porta il piano", "Da decidere:\n- chi porta il piano"]) assert(!/piano|sedie/.test(JSON.stringify(risposta(TUTTE, { logistica: x }))), x);
  for (const x of ["chiedere al custode", "dal retro, per sentire meglio"]) assertEquals((risposta(TUTTE, { logistica: "Scarico: " + x }).logistica as Rec[])[0].testo, x);
  for (const x of ["anticipa Zorro", "scontrino a Zorro", "intestare a Zorro"]) assert(!/Zorro/.test(JSON.stringify(risposta(TUTTE, { pasti: "Cena: 19:30, foyer, " + x }))), x);
});
Deno.test("un'ora in dubbio non esce da nessuna parte, nemmeno dal testo libero; un'ora certa e una fascia sì", () => {
  const TUTTE = ["orari", "note", "pasti", "logistica", "nomi"];
  for (const h of ["19:30 o 20:00", "19:30/20:00", "19:30 oppure 20:00", "19:30 or 20:00", "19:30?", "19:30 ?", "verso le 19:30", "verso le 19", "intorno alle 19:30", "circa 19:30", "19:30 circa", "19:30 (circa)", "ore 19?", "alle 19 o alle 20", "around 19:30", "19:30 ma potrebbe essere 20:00", "19:30 anzi 20:00", "19:30 vs 20:00", "19:30 (20:00 per la band)", "7:30 pm or 19:45", "ca. 19:30", "sulle 19:30", "19:30 più o meno", "19:30 +/- 15 min", "19:30, salvo cambi", "19:30 indicativo", "19:30 da riconfermare"]) {
    const s = JSON.stringify(risposta(TUTTE, { pasti: `Cena: ${h}, foyer`, logistica: `Scarico: ${h}, dal retro`, convocazioni: O1 + `| ${h} | Prove | | Palco | |\n| 12:00 | Prove alle ${h} | | Palco, ${h} | ${h} |` }));
    assert(!/19|20/.test(s), h + " " + s);
  }
  for (const h of ["19:30", "ore 19:00", "19:30-20:00", "dalle 19:30 alle 20:00", "19:30, 40 persone", "19:30 o prima", "19:30, a circa 200 metri", "19:30, a circa 20 metri", "19:30 (sul retro)", "19:30 e 21:00"]) {
    const r = risposta(TUTTE, { pasti: `Cena: ${h}, foyer`, logistica: `Scarico: ${h}, dal retro` });
    assertEquals((r.pasti as Rec[])[0].testo, h + ", foyer"); assertEquals((r.logistica as Rec[])[0].testo, h + ", dal retro");
  }
  // un'ora in dubbio in una riga sciolta non è un titolo: quello che viene dopo si legge
  assertEquals((risposta(["pasti"], { pasti: "Cena verso le 19:30\nBuffet: nel foyer" }).pasti as Rec[]).map((x) => x.testo), [CHIEDI, "nel foyer"]);
  assertEquals((risposta(["scaletta"], { scaletta: "| N° | Titolo |\n|---|---|\n| 1 | Verso le 5 |" }).scaletta as Rec[])[0].titolo, "Verso le 5");
});
Deno.test("logistica con «Nomi» spento: le voci di luogo e di servizio si leggono; persone, Wi-Fi e numeri senza unità no", () => {
  const log = (t: string) => (risposta(["logistica"], { logistica: t }).logistica as Rec[])[0];
  for (const [et, x] of [["Montacarichi", "500 kg"], ["Bagni", "accanto ai camerini"], ["Pioggia", "si va in palestra"], ["Autostrada", "uscita Vicenza Est"], ["Riscaldamento", "acceso dalle 8:00"], ["Facchini", "dalle 9:00 sul retro"], ["Transenne", "le porta il comune"], ["Navetta", "ogni 20 minuti dalla stazione"]]) assertEquals(log(et + ": " + x), { testo: x, etichetta: et });
  // un cognome non sta nell'elenco dei nomi: lo copre la voce che parla di persone, o la maiuscola in una riga sciolta
  for (const t of ["Tecnici: neri al mixer", "Parcheggio con Neri"]) assertEquals(log(t).testo, CHIEDI, t);
  for (const t of ["Facchini: Ugo e Pia", "Facchini: Marco Neri", "Navetta: autista Neri", "Transenne: ci pensa Neri", "Facchini: 347 111 2233", "Facchini: 300 euro", "Wi-Fi: rete palco", "Wi-Fi: password sipario"]) assertEquals(log(t).testo, CHIEDI, t);
  const nota = (x: string) => (risposta(["orari", "note"], { convocazioni: O1 + `| 16:00 | Prove | | | ${x} |` }).orari as Rec[])[0].nota;
  for (const x of ["accordare a 442", "accordatura a 440 Hz", "mic 3 in mano", "radiomicrofono 12 su asta"]) assertEquals(nota(x), x);
  for (const x of ["accordati a 300", "accordo a 442 euro", "accordati a 440 netti", "accordati a 440 con il service", "accordato a 442 a testa", "base 2", "mic 3 a Ugo 80", "mic 300 in mano"]) assertEquals(nota(x), undefined, x);
});
