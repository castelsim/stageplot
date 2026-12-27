/* Mutazioni del motore delle modifiche (lotto C, 27/12/2026): si rompe `_shared/mcp-motore.ts` apposta e i test devono diventare rossi.
   Uso: `node test/mutazioni_motore.mjs` (a base verde). Ogni mutazione è un testo da sostituire UNA volta; il file torna com'era anche se qualcosa va storto.
   «uccisa» = rossa la suite Deno del motore oppure il confronto con l'app (test/mcp-motore-parita.mjs, lanciato solo se Deno resta verde). */
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadApp } from "./sandbox.mjs";
import { conIconeVere, confrontaAggiungi, confrontaBasi, confrontaCambia, confrontaDi, confrontaElimina, confrontaMicrofoni, confrontaRiapertura, richiesteRiapertura, scenaFinta } from "./mcp-motore-parita.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const TS = "supabase/functions/_shared/mcp-motore.ts", CTL = "supabase/functions/_shared/mcp-controlli.ts";
const MUTAZIONI = [
  ["leggio della batteria nel campo sbagliato", TS, "if (t.legp) { parti(e).leggio = v;", "if (t.legp) { e.leggio = v;"],
  ["leggio senza effetto detto «fatto»", TS, `if (!perche && (quanti(e, k) > 0) !== v) perche = "the drawing`, `if (false) perche = "the drawing`],
  ["opzioni ignorate dal costruttore taciute", TS, "if (r.avvisi.length) return no(", "if (false) return no("],
  ["rinumerazione dopo un'eliminazione tolta", TS, "=> baseNome(e.type)))) rinumeraBase(items, b);", "=> baseNome(e.type)))) void b;"],
  ["violini della sezione non rinumerati", TS, "map((e) => e.vsec))) rinumeraViolini(items, sez);", "map((e) => e.vsec))) void sez;"],
  ["una doppia vale un posto solo", TS, `x.label2 = base + " " + (pos + 1);\n      pos += 2;`, `x.label2 = base + " " + (pos + 1);\n      pos += 1;`],
  ["rinumerati anche i nomi scritti a mano", TS, `if (auto.test(testoDi(x.label))) x.label = base + " " + pos;`, `x.label = base + " " + pos;`],
  ["la DI non va via con lo strumento", TS, "for (const e of items) if (e.diFor && via.has(testoDi(e.diFor))) via.add(e.id);", ""],
  ["la DI senza `diFor` (progetti vecchi) resta orfana", TS, "if (e.diId && via.has(e.id)) {", "if (false) {"],
  ["una copia si porta via la DI dell'originale", TS, "if (!sua || !sua.diFor || sua.diFor === e.id) via.add", "if (true) via.add"],
  ["la DI non segue lo strumento", TS, "riportaDi(e, di);\n          else", "void 0;\n          else"],
  ["la DI spostata a mano non resta lì", TS, "src.diOff = [Math.round", "[].x = [Math.round"],
  ["la DI della copia tolta non torna al suo strumento", TS, "sua.diOff.every(fin)) riportaDi(sua, di);", "sua.diOff.every(fin)) void 0;"],
  ["id riusato (senza guardare i collegamenti)", TS, "Math.max(idMassimo(scena), ", "Math.max(idMassimo((scena as Scena).items), "],
  ["id noti altrove ignorati", TS, "Math.floor(n0(opz.idMassimoNoto))", "0"],
  ["elementi nuovi in cima invece che in fondo", TS, "items.push(it);\n", "items.unshift(it);\n"],
  ["togliere non chiede", TS, "if (tolti.size || senza.length) {\n    const basi", "if (false) {\n    const basi"],
  ["sei spostati passano senza chiedere", TS, "toccatiSenzaChiedere: 5,", "toccatiSenzaChiedere: 6,"],
  ["cinque spostati chiedono", TS, "toccatiSenzaChiedere: 5,", "toccatiSenzaChiedere: 4,"],
  ["etichette uguali taciute", TS, "if (si.length && altri.length) motivi", "if (false) motivi"],
  ["elemento bloccato taciuto", TS, "if (bloccati.length) motivi", "if (false) motivi"],
  ["pedana spostata senza chi ci sta sopra, taciuto", TS, "if (!sopra.length) continue;", "if (sopra.length) continue;"],
  ["musicista giù dalla pedana taciuto", TS, "if (cambiaPedana.length) {", "if (false) {"],
  ["avvisi vecchi ripetuti come nuovi", TS, "if (!m || g[0] >", "if (true || g[0] >"],
  ["fuori palco peggiorato taciuto", TS, 'case "C03": { const e', 'case "C03x": { const e'],
  ["il centro in platea vale come una sporgenza qualsiasi", TS, "fuori + (dentroPalco ? 0 : 1e5)", "fuori + (dentroPalco ? 0 : -1e5)"],
  ["chi guarda altrove di 140° in più taciuto", TS, "|| g[1] > m[1] + 15", ""],
  ["dieci gradi in più bastano per chiedere", TS, "g[1] > m[1] + 15", "g[1] > m[1] + 5"],
  ["direttore girato: gradi non letti", TS, "SOGLIE.c06_bordo_max_cm.v)), gradi]", "SOGLIE.c06_bordo_max_cm.v)), 0]"],
  ["spia già lontana, più lontana: taciuta", TS, "SOGLIE.c14_max_cm.v) : 0, gradi]", "1e9) : 0, gradi]"],
  ["voce sempre più vicina al bordo taciuta", TS, "return [-primo, 0];", "return [primo, 0];"],
  ["contatto già esistente: chiede sempre", TS, "if (era < SOGLIE.c02_avviso_cm.v || ", "if (true || "],
  ["contatto che peggiora molto taciuto", TS, "tocco_in_piu_cm: 15,", "tocco_in_piu_cm: 1500,"],
  ["contatto che peggiora poco non detto", TS, "[...contatti.lievi, ...lievi]", "[...contatti.lievi]"],
  ["elemento personalizzato addosso a qualcuno taciuto", TS, "(pa(e) || PERSONALIZZATI.has(e.type))", "(pa(e))"],
  ["chi va addosso a un elemento fermo non guardato", TS, "!(toccati.has(a.id) || toccati.has(b.id))", "!toccati.has(a.id)"],
  ["elemento personalizzato fuori dal palco taciuto", TS, "(PERSONALIZZATI.has(e.type) || G.pedane.has(e.type))).flatMap", "(G.pedane.has(e.type))).flatMap"],
  ["microfono girato di spalle taciuto", TS, "...girati.map(", "...[].map("],
  ["microfono già girato prima: accusata questa modifica", TS, "&& !(primaPer.has(e.id) && microfonoGirato(prima, primaPer.get(e.id)!, palco))", ""],
  ["microfono: davanti e dietro scambiati", TS, "fy * (n0(o.y) - n0(e.y)) > 0;", "fy * (n0(o.y) - n0(e.y)) < 0;"],
  ["microfono: ampli e direttore presi per sorgenti", TS, "&& !NON_SUONANO.has(o.type)", ""],
  ["violino aggiunto col numero di tutti i violini", TS, "violino ? postiViolini(items, it.vsec) : ", ""],
  ["violino aggiunto: gli altri rinumerati", TS, "      nuovi.forEach(formaApp);", "      rinumera(it);\n      nuovi.forEach(formaApp);"],
  ["secondo nome della doppia aggiunta", TS, "it.label2 = `${radice} ${posto + 2}`", "it.label2 = `${radice} ${posto + 1}`"],
  ["gruppo spezzato taciuto", TS, 'motivi.push({ codice: "gruppo_spezzato", elementi: [...per', '[].push({ codice: "gruppo_spezzato", elementi: [...per'],
  ["resto del gruppo: operazione al contrario", TS, "opSposta(ids, scarto(per[0]))", "opSposta(ids, { dx: -scarto(per[0]).dx, dy: scarto(per[0]).dy })"],
  ["gruppo: la DI che segue contata come rimasta indietro", TS, "!inSposta.has(e.id) && !(e.diFor && mossi.has(testoDi(e.diFor)))", "!inSposta.has(e.id)"],
  ["chi è nel gruppo proposto anche come vicino", TS, "...tolti, ...delGruppo]", "...tolti]"],
  ["«cambia» in blocco non contato", TS, "L.forEach((e) => contati.add(e.id));", ""],
  ["«aggiungi» in blocco non contato", TS, "contati.add(it.id);", ""],
  ["elemento senza nome fra altri uguali taciuto", TS, 'motivi.push({ codice: "senza_nome"', '[].push({ codice: "senza_nome"'],
  ["proposta ripetuta per lo stesso elemento", TS, "g.ids.forEach((x) => proposti.add(x));", ""],
  ["rack spostato, gli apparecchi restano indietro", TS, "{ e.x = k.x; e.y = k.y; toccati.add(e.id); }", "{ }"],
  ["apparecchio nel rack «spostato» da solo", TS, "if (solo) return no(", "if (false) return no("],
  ["DI condivisa da una copia messa dove l'app non la mette", TS, "if (condivise.size) for", "if (false) for"],
  ["leggio in piedi senza i suoi 35 cm", TS, "(e.leggio === true ? 35 : 0)]", "0]"],
  ["pedana girata o ristretta sotto chi sta fermo: taciuto", TS, "const cambiaPedana = prima.filter((a) => {", "const cambiaPedana = prima.filter((a) => { if (!mossi.has(a.id)) return false;"],
  ["alzare una pedana chiede per chi ci sta sopra", TS, "n0((dopoPer.get(p.id) ?? p).h)", "n0(p.h)"],
  ["la stessa persona in due domande sulla pedana", TS, "!b || dettiSopra.has(a.id) || ", "!b || "],
  // le mutazioni della rilettura (RILETTURA_589, n. 8)
  ["destra e sinistra scambiate nelle frasi inglesi", TS, '`${cm(dx)} to the ${dx > 0 ? "right" : "left"}`', '`${cm(dx)} to the ${dx > 0 ? "left" : "right"}`'],
  ["destra e sinistra scambiate nel riassunto italiano", TS, 'dx > 0 ? "destra" : "sinistra"', 'dx > 0 ? "sinistra" : "destra"'],
  ["pubblico e fondale scambiati", TS, 'dy > 0 ? "audience" : "backdrop"', 'dy > 0 ? "backdrop" : "audience"'],
  ["pubblico e fondale scambiati nel riassunto", TS, 'dy > 0 ? "il pubblico" : "il fondale"', 'dy > 0 ? "il fondale" : "il pubblico"'],
  ["lato del palco scambiato in «dove»", TS, 'LATO = ["left", "centre", "right"]', 'LATO = ["right", "centre", "left"]'],
  ["fila del palco scambiata in «dove»", TS, 'FILA = ["back", "middle", "front"]', 'FILA = ["front", "middle", "back"]'],
  ["pedana girata vista come dritta", TS, "const dentro = (p: Rett, x: number, y: number) => {\n  const a = p.rot * Math.PI / 180", "const dentro = (p: Rett, x: number, y: number) => {\n  const a = 0 * Math.PI / 180"],
  ["avvisi sugli accessori lasciati indietro taciuti", TS, "new Set([...toccati, ...proposte.flatMap((p) => p.elementi)])", "new Set([...toccati])"],
  ["cassa di sala girata vista come dritta", TS, "const p = compenetrazione(rett(a), rett(b));", "const p = compenetrazione({ ...rett(a), rot: 0 }, { ...rett(b), rot: 0 });"],
  ["quota diversa letta solo fra terra e pedana", TS, "persona(a) ? q0 !== q1", "persona(a) ? (q0 > 0) !== (q1 > 0)"],
  ["w/d fuori limite accettati", TS, "(v < LIMITI.misuraMin || v > LIMITI.misuraMax)", "false"],
  ["sep fuori limite accettata", TS, "(o.sep < min || o.sep > SOGLIE.persona_sep_max_cm.v)", "false"],
  ["operazione proposta con lo spostamento sbagliato", TS, '{ op: "sposta", id, ...(dx ? { dx } : {})', '{ op: "sposta", id, ...(dx ? { dx: -dx } : {})'],
  ["x,y di un gruppo: media invece del centro", TS, "(Math.min(...v) + Math.max(...v)) / 2", "v.reduce((a, b) => a + b, 0) / v.length"],
  ["cambi di palco che citano chi è tolto: taciuto", TS, 'if (ids.length) proposte.push({ codice: "cambio_di_palco"', 'if (false) proposte.push({ codice: "cambio_di_palco"'],
  ["parti fuori dai valori ammessi", TS, "(v as number) <= (c.max ?? 0)", "true"],
  ["avviso nuovo perso oltre il tetto dell'elenco", CTL, "if (ing.solo) {", "if (false && ing.solo) {"],
  ["cassa di sala addosso a un cantante taciuta", TS, "if (p >= SOGLIE.c02_avviso_cm.v) out.push", "if (false) out.push"],
  ["presentatore obbligato a guardare il podio", TS, `new Set(["relatore", "moderatore", "attore"])`, `new Set(["nessuno"])`],
  ["regola dei corni dimenticata", TS, "...schemaCorni(prima, items, mossi),", ""],
  ["conti solo dei primi 300 elementi", TS, "i === 0 || i < items.length; i += passo", "i === 0; i += passo"],
  ["scena data modificata", TS, "s = structuredClone(scena) as Scena;", "s = scena as Scena;"],
  ["errore a metà: esce lo stesso la scena", TS, "if (errori.length) return { ok: false, errori: errori.slice(0, 12) };\n  const scale", "const scale"],
  ["41 operazioni accettate", TS, "operazioni: 40,", "operazioni: 41,"],
  ["21 rimozioni accettate", TS, "rimozioni: 20,", "rimozioni: 21,"],
  ["posizione impossibile accettata", TS, "fuoriPalcoCm: 2000,", "fuoriPalcoCm: 2e9,"],
  ["campo sconosciuto ignorato", TS, "if (ignoti.length) return no(", "if (false) return no("],
  ["altezza impossibile accettata", TS, "if (o.h < 0 || o.h > 200)", "if (o.h < 0)"],
  ["due elementi con lo stesso id: si prende il primo", TS, "if (t.length > 1) return no(", "if (false) return no("],
  ["etichetta di una persona nei testi per il modello", TS, "return t?.nome_en ?? t?.nome ?? \"element\";", "return l || (t?.nome_en ?? \"element\");"],
  ["righe delle liste di chi non c'è più", TS, "if (resta.length !== L.length) {", "if (false) {"],
  ["cavi di chi non c'è più", TS, "if (m) return via.has(m[1]);", "if (m) return false;"],
  ["ascolto che punta a chi non c'è più", TS, "{ delete e.ascoltoId; delete e.ascolto; }", "{ }"],
  ["in-ear della persona tolta non proposto", TS, `{ codice: "in_ear", e: (e) => G.inEar.has(e.type)`, `{ codice: "in_ear", e: (_e) => false`],
  ["scritte col numero vecchio taciute", TS, "if (daCorreggere.length) proposte", "if (false) proposte"],
  ["misura della postazione doppia sbagliata", TS, "[Math.round(n0(e.sep) + (P.dbl[0] - P.sep)), P.dbl[1]]", "[Math.round(n0(e.sep) + P.dbl[0]), P.dbl[1]]"],
  ["misura della chitarra col leggio sbagliata", TS, "else if (e.leggio) d += 44;", "else if (e.leggio) d += 0;"],
  ["profondità del cantante col leggio sbagliata", TS, `m === "tonda" ? 150 : 122`, `m === "tonda" ? 120 : 122`],
  ["misura della batteria ferma dopo un pezzo in più", TS, "return p.tab[p.chiavi", "return null && p.tab[p.chiavi"],
  ["nome di un tipo di sola lettura", TS, `kickR: "Cassa"`, `kickR: "Kick"`],
  ["il codice di conferma non guarda la versione", TS, "c.scena, c.versione, c.dove", "c.scena, c.dove"],
  ["il codice di conferma non guarda le operazioni", TS, "c.dove ?? null, l.operazioni]", "c.dove ?? null]"],
  ["mezzi centimetri scritti (l'app li arrotonda)", TS, "dx ? Math.round(v.x + dx) : v.x", "dx ? v.x + dx : v.x"],
  ["decimi di grado scritti (l'app li arrotonda)", TS, "((Math.round(o.rot) % 360)", "((o.rot % 360)"],
  ["chitarra aggiunta senza il segno della catena", TS, "if (tab(e.type)?.gtr) e._chain = 1;", ""],
  ["DI aggiunta senza i campi di serie", TS, 'e.diMultiCh ??= 8;', ""],
  ["nome che l'app riscrive all'apertura", TS, "if (m) return a + \" \" + m[1];", ""],
  ["scala con la lunghezza di serie invece dei gradini", TS, "const scale = ops.length ?", "const scale = false ?"],
  ["scala ricalcolata una volta sola", TS, "giro < 4", "giro < 1"],
  ["scala accanto a una pedana alzata non aggiornata", TS, "if (!toccati.has(e.id) && v &&", "if (!toccati.has(e.id) || v &&"],
  ["ricevitore radio tolto, il collegamento resta", TS, "{ delete e.rxId; delete e.rxCh; }", "{ }"],
  ["rack tolto, gli apparecchi restano montati", TS, "{ delete e.rackId; delete e.rackPos; }", "{ }"],
  ["posti nel rack non rinumerati", TS, "if (e.rackPos !== i) e.rackPos = i;", ""],
  ["bus legato a una stage box che non c'è più", TS, "{ delete b.boxId; delete b.port; }", "{ }"],
  ["faro tolto ancora nella riga delle luci", TS, "r.items = r.items.filter(", "void r.items.filter("],
  ["riassunto oltre il tetto della porta SQL", TS, "byte(con()) > 1700", "false"],
  // seconda rilettura (27/12/2026)
  ["doppia → singola: la persona che se ne va taciuta", TS, 'if (era) unoInMeno.set(e.id, "secondo");', ""],
  ["cajon senza musicista taciuto", TS, 'if (diverse.includes("mus") && o.parti.mus === false)', "if (false)"],
  ["rimettere il musicista scambiato per toglierlo", TS, '&& o.parti.mus === false) unoInMeno', ") unoInMeno"],
  ["riassunto: resta il secondo invece del primo", TS, "(primaPer.get(L[0].id) ?? L[0]).label, 60)", "(primaPer.get(L[0].id) ?? L[0]).label2, 60)"],
  ["le persone tolte non contano nella soglia", TS, "restano.length + (restano.length ? genteDi(via) : 0)", "restano.length"],
  ["una doppia tolta conta uno", TS, "Math.max(1, personeDi(e.type, e.doppia))", "1"],
  ["chi rinumera la sezione con una doppia non chiede", TS, 'if (doppiaCambiata) motivi.push({ codice: "rinomina_altri"', 'if (false) motivi.push({ codice: "rinomina_altri"'],
  ["togliendo una persona, la rinumerazione chiede una seconda volta", TS, 'if (doppiaCambiata) motivi.push({ codice: "rinomina_altri"', 'if (true) motivi.push({ codice: "rinomina_altri"'],
  ["il secondo nome riscritto dalla rinumerazione taciuto", TS, 'cambiaNome(e, "label") || cambiaNome(e, "label2"))', 'cambiaNome(e, "label"))'],
  ["si nomina col nome nuovo", TS, "nomiSicuri(primaPer.get(e.id) ?? e)", "nomiSicuri(e)"],
  ["riassunto col nome nuovo", TS, "conNome(primaPer.get(e.id) ?? e);", "conNome(e);"],
  ["rinumerazione fuori dal riassunto", TS, "riassunto.push(`Cambiano nome:", "[].push(`Cambiano nome:"],
  ["il secondo nome non si legge", TS, 'e.doppia === true ? e.label2 : ""].map((l) => pulisciTesto(l, 60))', '""].map((l) => pulisciTesto(l, 60))'],
  ["frasi inglesi: il secondo nome taciuto", TS, "if (e.doppia !== true) return nomeSicuro(e);", "return nomeSicuro(e);"],
  ["il secondo nome scritto a mano esce nei testi", TS, 'due === l2 ? due : "a second player"', "l2"],
  ["la scritta che cita chi se ne va non segnalata", TS, ".concat(senzaUno.map((e) => e.label2))", ""],
  ["rinominare una doppia: quale dei due non chiesto", TS, "if (doppie.length) motivi", "if (false) motivi"],
  ["dati i due nomi, chiede lo stesso", TS, "&& o.etichetta2 === undefined && o.doppia !== false", "&& o.doppia !== false"],
  ["etichetta2 rinomina il primo", TS, "e.label2 = nomeApp(e.type, pulisciTesto(o.etichetta2", "e.label = nomeApp(e.type, pulisciTesto(o.etichetta2"],
  ["etichetta2 su chi è da solo accettata", TS, "if (e.doppia !== true) return no(\"senza_effetto\", `cambia.etichetta2", "if (false) return no(\"senza_effetto\", `cambia.etichetta2"],
  ["contatto nuovo: chiede da 14 cm", TS, "tocco_nuovo_cm: 15,", "tocco_nuovo_cm: 14,"],
  ["contatto nuovo: chiede da 16 cm", TS, "tocco_nuovo_cm: 15,", "tocco_nuovo_cm: 16,"],
  ["contatto nuovo sotto la soglia non detto", TS, "[...contatti.lievi, ...lievi]", "[...lievi]"],
  ["il margine di sedia e leggio diventa un contatto", TS, "ora < SOGLIE.c02_mus_avviso_cm.v || ", ""],
  ["due persone già a contatto trattate come nuove", TS, "if (era < SOGLIE.c02_avviso_cm.v ? ora", "if (true ? ora"],
  ["la stessa coppia di persone detta due volte", TS, "if (suona(a1) && suona(b1)) continue;", ""],
  ["pedana ristretta: le cose a terra taciute", TS, "!(persona(a) || cosa(a))", "!persona(a)"],
  ["pedana ristretta: il direttore a terra taciuto", TS, 'const persona = (e: Elemento) => !!tab(e.type)?.mus || e.type === "direttore";', "const persona = (e: Elemento) => !!tab(e.type)?.mus;"],
  ["una sedia spostata apposta giù dalla pedana chiede", TS, "return !!t && !mossi.has(e.id) && ", "return !!t && "],
  ["pedana fuori dal palco taciuta", TS, "G.pedane.has(e.type) ? ora <= era + 5 :", "G.pedane.has(e.type) ? true :"],
  ["pedana che sporge di 4 cm: chiede", TS, "ora <= era + 5 :", "ora <= era + 3 :"],
  ["pedana che sporge poco di più: taciuta", TS, "ora <= era + 5 :", "ora <= era + 7 :"],
  ["microfono che guarda un'altra sorgente non detto", TS, "if (m && !m.giusta && m.davanti && (!v || m0?.giusta))", "if (false)"],
  ["microfono che guardava già altrove ridetto", TS, "&& (!v || m0?.giusta))", ")"],
  ["la sorgente più vicina scambiata con la più lontana", TS, ".sort((p, q) => dist(p) - dist(q))", ".sort((p, q) => dist(q) - dist(p))"],
  ["gruppo mosso in modo diverso taciuto", TS, "if (insieme.some(", "if ([].some("],
  ["gruppo: conta solo destra e sinistra", TS, "|| Math.abs(v.dy - insieme[0].dy) > 1", ""],
  ["due senza nome fra quattro: taciuto", TS, "for (const [tipo, L] of anonimi) {", "for (const [tipo, L] of anonimi) { if (L.length > 1) continue;"],
  ["la sedia della persona nominata: chiede quale", TS, "|| accanto.has(id) ||", "||"],
  ["C05: chiede dopo 14°", TS, "g[1] > m[1] + 15", "g[1] > m[1] + 14"],
  ["C05: chiede dopo 17°", TS, "g[1] > m[1] + 15", "g[1] > m[1] + 17"],
];
const A = loadApp(); A.loadDoc({ _v: 5, titolo: "x", stage: { w: 1600, d: 1200 }, items: [] });
const cat = JSON.parse(readFileSync(join(root, "supabase/functions/_shared/mcp-tipi.json"), "utf8")).tipi, creabili = Object.keys(cat).filter((k) => !cat[k].speciale).concat("topattivo");
const scena = conIconeVere(A, () => scenaFinta(A));
const riapri = conIconeVere(A, () => richiesteRiapertura(A, creabili));
const parita = () => { try { return conIconeVere(A, () => [() => confrontaBasi(A), () => confrontaElimina(A, [scena], 150), () => confrontaCambia(A), () => confrontaDi(A, creabili), () => confrontaAggiungi(A, creabili), () => confrontaMicrofoni(A), () => confrontaRiapertura(A, riapri)].every((f) => { const r = f(); return r && r.casi > 0 && r.diversi.length === 0; })); } catch { return false; } };
const deno = () => spawnSync("deno", ["test", "--no-lock", "--no-check", "--allow-read", "supabase/functions/_shared/mcp-motore.test.ts"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 }).status === 0;
const base = [deno(), parita()];
console.log("base: deno", base[0], "· app", base[1]);
if (!base[0] || !base[1]) { console.log("la base NON è verde: mutazioni non significative"); process.exit(2); }
const [da, a] = (process.argv[2] || "").split("-").map(Number), scelte = MUTAZIONI.slice(da || 0, a || undefined);
let vive = 0;
for (const [nome, file, vecchio, nuovo] of scelte) {
  const p = join(root, file), orig = readFileSync(p, "utf8");
  if (orig.split(vecchio).length !== 2) { console.log("✗ " + nome + ": il testo da rompere non c'è una volta sola"); vive++; continue; }
  writeFileSync(p, orig.replace(vecchio, () => nuovo));
  let d, g = null;
  try { d = deno(); if (d) g = parita(); } finally { writeFileSync(p, orig); }
  const uccisa = !d || g === false;
  if (!uccisa) vive++;
  console.log((uccisa ? "✓ uccisa" : "✗ VIVA ") + " · " + nome + (d ? "  (dal confronto con l'app)" : ""));
}
console.log(vive === 0 ? "\n✓ tutte le " + scelte.length + " mutazioni uccise" : "\n✗ " + vive + " mutazioni vive");
process.exit(vive === 0 ? 0 : 1);
