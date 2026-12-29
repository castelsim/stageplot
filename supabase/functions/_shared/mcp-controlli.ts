// supabase/functions/_shared/mcp-controlli.ts
//
// SERVER MCP — I CONTROLLI DI MESTIERE sulla disposizione del palco (L4b, 22/12/2026). Modulo PURO: niente rete, niente database, niente DOM.
// Il documento arriva già costruito (`costruisciDocumento`) o letto dall'account (`leggi_progetto`): qui si misura soltanto.
//   C01 formato · C02 sovrapposizioni · C03 fuori palco · C04 musicista dentro la sua pedana · C05 orientamento · C06 direttore ·
//   C07 archi a file concentriche · C08 conteggi attesi · C09 sedute · C10 leggii orfani · C11 microfoni · C12 coppia stereo (NOTA) ·
//   C13 DI box · C14 spie e in-ear · C15 destinatario degli ascolti · C16 front-line della band · C17 pedane · C18 percorsi ·
//   C19 default dichiarati · C20 etichette · C21 funzioni avanzate chiuse · C22 densità (NOTA).
// Progetto: STAGEPLOT/analisi/2026-12-21_MCP/L4_PROGETTO.md § 2.6.
//
// REGOLE DI QUESTO FILE
// 1. Le soglie stanno TUTTE nella tabella `SOGLIE` qui sotto (una riga per soglia, con l'id KB o «da esemplari»): nessun numero di mestiere nelle funzioni.
// 2. Il «davanti» dei tipi non è scritto qui: viene da `mcp-controlli-tabelle.json`, generato da `node build.mjs` guardando l'app (con `--check`).
// 3. Un controllo la cui regola NON è approvata nasce come «nota» (C12, C22), mai avviso né errore.
// 4. SICUREZZA DEI RISULTATI (L4_PROGETTO § 2.7, regola M4): nelle risposte escono solo id degli elementi (quelli generati dall'editor, `i<n>`, oppure
//    `#<posizione>`), chiavi di tipo del catalogo, numeri e testi scritti qui. MAI un'etichetta o un testo scritto da un utente.
// 5. Coordinate (come `crea_progetto`): cm, origine nell'angolo del FONDO a SINISTRA visto dalla platea; x cresce verso destra, y cresce verso il PUBBLICO;
//    `rot` 0 = il «davanti» guarda come da tabella (i musicisti guardano il pubblico), positivo = senso ORARIO visto dall'alto.
import tabelleJson from "./mcp-controlli-tabelle.json" with { type: "json" };
import disegniJson from "./mcp-disegni.json" with { type: "json" };
import { CATALOGO } from "./mcp-documento.ts";

export const VERSIONE_REGOLE = "2026-12-28.5";

/** UNA RIGA PER SOGLIA: valore, unità, fonte (id della regola KB, oppure «da esemplari» = misurata sui progetti veri, non ancora una regola approvata). */
export const SOGLIE = {
  c02_errore_cm:        { v: 4,   fonte: "da esemplari: oltre la tolleranza dell'app (assessOut, rettangoli ristretti di 1 cm per lato = 2 cm; NON strContaClash, il cui margine −2 chiede 4 cm d'aria) si concede 2 cm di arrotondamento: errore oltre 4 cm fra un musicista e un oggetto" },
  c02_mus_avviso_cm:    { v: 4,   fonte: "da esemplari (rilettura #367): fra due MUSICISTI sotto 4 cm l'ingombro di sedia e leggio ha margine, nessun avviso" },
  c02_mus_errore_cm:    { v: 20,  fonte: "da esemplari (rilettura #367): coristi e violini nelle 50 scene vere si compenetrano di 13 cm (mediana), i coristi dei motori di 6 cm: errore fra due musicisti solo oltre 20 cm" },
  c02_mus_errore_frac:  { v: 0.25, fonte: "da esemplari (rilettura #367): oppure oltre un quarto del lato minore dei due ingombri (vale il valore più alto dei due)" },
  c02_avviso_cm:        { v: 2,   fonte: "da esemplari (sotto i 2 cm è arrotondamento)" },
  c03_tolleranza_cm:    { v: 5,   fonte: "da esemplari" },
  c03_proscenio_cm:     { v: 30,  fonte: "KB monitoraggio.wedge.bordo-proscenio (approvata da Simone il 24/12/2026, R1): una spia con il centro dentro il palco che sporge dal bordo ANTERIORE fino a 30 cm è una scelta di proscenio: nota, non avviso" },
  c04_margine_cm:       { v: 0.5, fonte: "KB pedane.impronta-musicista-dentro-pedana: «margine ≥ 0 sui quattro lati» (mezzo cm = arrotondamento di x, y e rot)" },
  c24_sovrapposti_cm:   { v: 10, fonte: "nomi del disegno (lblTextW, lblBaseY): sui progetti del collaudo sotto i 10 cm i nomi disegnati non si toccavano" },
  c24_coperto_frac:     { v: 0.25, fonte: "nome contro il DISEGNO di un altro: quota del nome coperta. Un angolo sfiorato non conta (da esemplari: misurato sul disegno vero dei progetti del collaudo; soglia da approvare)" },
  c24_pulito_frac:      { v: 0.05, fonte: "28/12/2026: il rimedio di C24 deve lasciare il nome libero (al massimo un filo coperto), non solo sotto la soglia" },
  c24_cerca_cm:         { v: 120, fonte: "criterio operativo: oltre 120 cm lo spostamento non è più un ritocco, si riorganizza la zona" },
  c02_mic_altrui_cm:    { v: 30, fonte: "da approvare (28/12/2026): se uno strumentista è lontano dall'asta fino a 30 cm più della cantante, non si consiglia di toglierla" },
  c24_prove:            { v: 24, fonte: "peso della risposta: quante disposizioni intere si ricontrollano al massimo per proporre i rimedi di C24" },
  c24_lavoro:           { v: 150000, fonte: "tetto di CPU (28/12/2026): confronti fra elementi spesi a cercare i rimedi di C24; una posizione provata = n, un ricontrollo intero = n²/2. Il limite della funzione online è 2 s" },
  c04_sporgenza_cm:     { v: 15,  fonte: "KB pedane.impronta-musicista-dentro-pedana (da esemplari): fra il margine e questa soglia è un avviso, oltre è un errore" },
  c04_luce_moduli_cm:   { v: 5,   fonte: "scelta del connettore: moduli disegnati accostati a mano con pochi cm di luce sono la stessa pedana, non due pedane staccate" },
  c04_contrabbasso_cm:  { v: 30,  fonte: "KB pedane.impronta-musicista-dentro-pedana, eccezione: il contrabbasso sporge dal fondo di 22-30 cm (domanda [DA VERIFICARE], non regola)" },
  palco_min_cm:         { v: 200, fonte: "L1 (misura minima del palco: sotto, il palco non è definito)" },
  c05_fondale_gradi:    { v: 100, fonte: "KB orientamento.mai-verso-il-fondale" },
  c05_fondale_prof_gradi: { v: 135, fonte: "APP OR_PROFILO (pianoforti a coda: di profilo è una posa normale)" },
  c05_laterali_cm:      { v: 150, fonte: "KB laterali.girati-verso-il-direttore" },
  c05_laterali_gradi:   { v: 45,  fonte: "KB laterali.girati-verso-il-direttore" },
  c06_insieme_min:      { v: 8,   fonte: "KB direttore.fronte-centro (ensemble da 8 musicisti)" },
  c06_nota_gradi:       { v: 20,  fonte: "L4-0 (22/12): sopra 20° nota" },
  c06_avviso_gradi:     { v: 30,  fonte: "L4-0 (22/12): sopra 30° avviso" },
  c06_bordo_min_cm:     { v: 90,  fonte: "L4-0 (22/12): limite basso 90 cm dal bordo" },
  c06_bordo_max_cm:     { v: 230, fonte: "BRIEF-PALCO («12 su 14»)" },
  c06_scarto_nota_cm:   { v: 80,  fonte: "L4-0 § 4.1 (22/12): scarto LATERALE dal baricentro degli archi oltre 80 cm = nota (BRIEF-PALCO: ±0,8 m, 12 su 14)" },
  c06_scarto_avviso_cm: { v: 150, fonte: "L4-0 § 4.1 (22/12): scarto laterale oltre 150 cm = avviso" },
  c06_bordo_ideale_cm:  { v: 150, fonte: "BRIEF-PALCO (misura proposta dal rimedio)" },
  c07_raggi_cm:         { v: [235, 375, 535], fonte: "KB archi.fan-concentrico (STR_KB.raggi, approvato 13/12)" },
  c07_passo_cm:         { v: 160, fonte: "APP STR_KB.passoRaggio: oltre la terza fila il raggio cresce di 160 cm (695, 855…)" },
  c07_tolleranza_dentro_cm: { v: 15, fonte: "KB archi.fan-concentrico: verso il direttore" },
  c07_tolleranza_fuori_cm:  { v: 85, fonte: "APP STR_KB.spingiMax: l'app spinge in fuori chi tocca, fino a 80 cm a scatti di 5, più l'arrotondamento di x, y e rot all'import (misurato: 455 cm su una fila di 375)" },
  c09_vicino_cm:        { v: 70,  fonte: "da esemplari (una sedia entro 70 cm è la sua)" },
  c10_leggio_cm:        { v: 60,  fonte: "KB leggii.vicini-allo-strumento" },
  c11_min_cm:           { v: 40,  fonte: "ESEMPLARI lezione 5" },
  c11_max_cm:           { v: 110, fonte: "ESEMPLARI lezione 5" },
  c11_avviso_cm:        { v: 150, fonte: "L4-0 § 4.2: giraffa oltre 150 cm dall'esecutore più vicino = avviso (110-150 nota)" },
  c11_grande_cm:        { v: 50,  fonte: "da esemplari (sorgenti più larghe di 100 cm: la distanza si conta dal loro mezzo ingombro oltre 50 cm)" },
  c12_min_cm:           { v: 150, fonte: "da approvare (L4-0): parere di Simone 21/12" },
  c12_max_cm:           { v: 250, fonte: "da approvare (L4-0): parere di Simone 21/12" },
  c12_ideale_cm:        { v: 200, fonte: "da approvare (L4-0): misura proposta dal rimedio" },
  c12_asse_cm:          { v: 50,  fonte: "da approvare (L4-0)" },
  c12_gradi:            { v: 20,  fonte: "da approvare (L4-0)" },
  c13_cm:               { v: 150, fonte: "ESEMPLARI lezione 3" },
  c14_min_cm:           { v: 80,  fonte: "KB wedge.dritti-verso-chi-ascolta" },
  c14_max_cm:           { v: 160, fonte: "KB wedge.dritti-verso-chi-ascolta" },
  c14_ideale_cm:        { v: 120, fonte: "da esemplari (misura proposta dal rimedio)" },
  c14_gradi:            { v: 10,  fonte: "KB wedge.dritti-verso-chi-ascolta (±10°; la regola chiede rotazioni arrotondate a 5°: la tolleranza è 10° più mezzo passo di arrotondamento, `arrotonda_gradi`/2)" },
  c14_cono_gradi:       { v: 60,  fonte: "KB wedge.dritti-verso-chi-ascolta («puntati verso la testa di chi ascolta»): chi ascolta sta DAVANTI alla spia, entro ±60° dalla direzione in cui suona" },
  c14_condivisa_coppia_cm: { v: 120, fonte: "KB monitoraggio.wedge.condivisa-fra-due (approvata da Simone il 24/12/2026, R2): due musicisti affiancati sono una coppia da una spia sola se stanno a non più di 120 cm l'uno dall'altro" },
  c14_condivisa_min_cm: { v: 50,  fonte: "KB monitoraggio.wedge.condivisa-fra-due (R2, minimo portato da 80 a 50 cm da Simone il 25/12/2026): distanza della spia dal punto medio della coppia, minimo" },
  c14_condivisa_max_cm: { v: 160, fonte: "KB monitoraggio.wedge.condivisa-fra-due (R2): distanza della spia dal punto medio della coppia, massimo" },
  c14_ascoltatore_cm:   { v: 400, fonte: "da esemplari (una spia senza nessuno a 4 m non ha destinatario)" },
  c14_iem_cm:           { v: 60,  fonte: "ESEMPLARI lezione 2" },
  c14_hearback_cm:      { v: 150, fonte: "da esemplari (rilettura #367): il personal mixer sta fra due leggii o sul leggio di chi sta accanto; oltre 150 cm solo nota" },
  c16_voce_cm:          { v: 75,  fonte: "KB musicisti.band.front-line (limite basso: voce a 0,75-2,25 m dal bordo)" },
  c16_voce_iem_cm:      { v: 100, fonte: "decisione E2 (01/10/2026, approvata): con gli in-ear almeno 1,0 m" },
  c16_iem_vicino_cm:    { v: 150, fonte: "da esemplari: un in-ear o personal mixer entro 150 cm dalla voce è il suo ascolto" },
  c16_voce_spia_cm:     { v: 150, fonte: "decisione E2 (01/10/2026, approvata): almeno 1,5 m con la spia davanti" },
  c16_voce_spia_orchestra_cm: { v: 100, fonte: "KB musicisti.voci.soliste-con-orchestra (approvata da Simone il 24/12/2026, R3): con orchestra e direttore, voce solista a ≥ 100 cm dal bordo (dal centro dell'elemento) anche con la spia davanti; E2 (150 cm) resta per le band senza orchestra" },
  c16_orchestra_min:    { v: 4,   fonte: "criterio operativo di R3, non una regola della KB: «con orchestra» = un direttore o un podio più almeno 4 PERSONE di categoria Orchestra (una postazione doppia sono 2) (archi, fiati, ottoni: una voce con un solo sax e un direttore non è un concerto d'orchestra)" },
  c05_voci_prima_linea_cm: { v: 150, fonte: "KB musicisti.voci.colonna-laterale-verso-centro («i solisti davanti guardano il pubblico, rot 0»): una voce è «in prima linea» se nessun musicista (voci escluse) le sta davanti entro ±150 cm in x" },
  persona_sep_max_cm:   { v: 300, fonte: "APP recalcItemDims (la distanza interna di una postazione doppia sta fra il minimo fisico e 300 cm)" },
  persona_sep_serie_cm: { v: 90,  fonte: "APP defSepOf (distanza di serie di una postazione a due: 90 cm, mai sotto il minimo fisico)" },
  leggio_piedi_cm:      { v: 35,  fonte: "APP recalcItemDims (in piedi il leggio sta davanti ai piedi: +35 cm di profondità per i tipi propri)" },
  c17_gradino_cm:       { v: [150, 40], fonte: "proposta #350 (pezzi fino a 150×40 sono gradini, non pedane)" },
  c17_alta_cm:          { v: 40,  fonte: "KB pedane.sicurezza.*" },
  c17_scala_cm:         { v: 200, fonte: "da esemplari (una scala entro 200 cm serve la pedana)" },
  c22_insieme_min:      { v: 9,   fonte: "L4-0 (22/12)" },
  c22_m2:               { v: 2.0, fonte: "L4-0 (22/12): sotto 2,0 m² per musicista, solo nota" },
  arrotonda_gradi:      { v: 5,   fonte: "APP orientaRot (a 5°, «quasi dritto = dritto» entro 8°)" },
  elementi_max:         { v: 300, fonte: "L1 (limite del documento)" },
  trovati_max:          { v: 30,  fonte: "peso della risposta (per ogni elenco)" },
} as const;
const S = <K extends keyof typeof SOGLIE>(k: K): (typeof SOGLIE)[K]["v"] => SOGLIE[k].v;

// ── tabelle generate dall'app ────────────────────────────────────────────────────────────────────────────────────────
type Vec = [number, number];
type Tab = {
  cat: string; nome?: string; nome_en?: string; w?: number; d?: number; schm?: Vec; z?: number; mus?: 1; kit?: 1; persona?: 1; dav?: Vec; prof?: 1; sch?: (Vec | null)[];
  /** conti e ingombri come l'app (Q5a): vedi `scripts/mcp-controlli.mjs` */
  post?: { s: Vec; dbl: Vec; sep: number; min: number }; art?: 1; piedi?: { s: Vec; dbl: Vec | null; sep: number | null };
  dt?: { dbl: Vec; sep: number; min: number }; sgab?: number; voce?: 1; gtr?: 1; tast?: 1; lx?: 1; legp?: 1; bench?: 1; benchOpt?: 1; tfig?: 1; salto?: 1;
};
export const TABELLE: Record<string, Tab> = (tabelleJson as unknown as { tipi: Record<string, Tab> }).tipi;
const tab = (tipo: string): Tab | undefined => Object.prototype.hasOwnProperty.call(TABELLE, tipo) ? TABELLE[tipo] : undefined;
/** misura di un elemento scritto senza la sua: quella con cui l'app apre il tipo, che nel disegno schematico può essere un'altra (`schm`) */
export const misuraSerie = (t: Tab | undefined, look: unknown): Vec => (look === "schematico" && t?.schm) || [t?.w ?? 40, t?.d ?? 40];

/** Gruppi di tipi (nomi di chiavi di TYPES): `engines.test.mjs` verifica che esistano tutti, così un tipo rinominato non spegne un controllo in silenzio. */
export const GRUPPI = {
  sedie: ["sedia", "sediaorch", "sedialeggio", "poltrona", "sediabianca"],
  sgabelli: ["sgabello", "stoolR"],
  leggii: ["leggio", "leggiotablet", "sedialeggio", "vln1x2", "vln2x2", "violax2", "cellix2", "cbx2", "archi2leggio"],
  microfoniAsta: ["astamic", "astabassa"],
  microfoniAlti: ["giraffa", "astagigante"],
  microfoni: ["astamic", "giraffa", "astagigante", "astabassa", "micover", "micchoir", "wireless", "mictavolo", "wcchim", "wcpmr"],
  spie: ["wedge", "sidefill", "drumfill"],
  inEar: ["iem", "iemant", "hearback", "cuffie"],
  di: ["dimono", "distereo"],
  pedane: ["pedana", "pedanacoro", "pedanaarco"],
  archi: ["vlnpost", "violapost", "violoncello", "contrabbasso", "vln1x2", "vln2x2", "violax2", "cellix2", "cbx2", "archi2leggio", "musViolino1", "musViolino2", "musViola", "musVioloncello", "musContrabbasso"],
  /** tipi illustrati propri: la sedia è dentro la figura seduta (APP SEDUTO_PROPRIO) */
  sedutoProprio: ["musFisarmonica", "musTromboneBasso", "arpa"],
  /** a terra o sullo sfondo: non contano come «sovrapposizione» */
  senzaIngombro: ["miczone", "coppiast", "scala", "rampa", "tappeto", "platea", "gonna", "fondale"],
  scale: ["scala", "rampa"],
  tavoli: ["tavolo", "sediapubblico", "platea"],
  /** chi suona con la band (per la front-line) */
  bandRitmica: ["batteria", "gtstand", "gtacustica", "bassstand", "bassamp", "comboamp", "stack"],
} as const;
const IN = (g: readonly string[]) => new Set<string>(g);
const CONTRABBASSI = new Set(["contrabbasso", "cbx2", "musContrabbasso"]);
const G = {
  sedie: IN(GRUPPI.sedie), sgabelli: IN(GRUPPI.sgabelli), leggii: IN(GRUPPI.leggii), micAsta: IN(GRUPPI.microfoniAsta), micAlti: IN(GRUPPI.microfoniAlti),
  mic: IN(GRUPPI.microfoni), spie: IN(GRUPPI.spie), inEar: IN(GRUPPI.inEar), di: IN(GRUPPI.di), pedane: IN(GRUPPI.pedane), archi: IN(GRUPPI.archi),
  sedutoProprio: IN(GRUPPI.sedutoProprio), senza: IN(GRUPPI.senzaIngombro), scale: IN(GRUPPI.scale), tavoli: IN(GRUPPI.tavoli), band: IN(GRUPPI.bandRitmica),
};
/** categorie che l'agente posa e che contano per sovrapposizioni e palco (le altre — luci, corrente, regia, PA, rigging, video — sono impianto) */
const CAT_PERF = new Set(["Orchestra", "Batteria e percussioni", "Band e backline", "Persone e voci", "Monitor da palco", "Microfoni e DI"]);
export const VERSIONE_CATEGORIE = [...CAT_PERF];

// ── tipi di ingresso e di uscita ─────────────────────────────────────────────────────────────────────────────────────
export type ElDoc = {
  id?: unknown; type?: unknown; x?: unknown; y?: unknown; rot?: unknown; w?: unknown; d?: unknown; label?: unknown; labelMode?: unknown; lblSize?: unknown; lblOff?: unknown; lblAbove?: unknown; diFor?: unknown;
  sedia?: unknown; leggio?: unknown; look?: unknown; h?: unknown; parts?: unknown;
  /** Q5a: campi che cambiano persone, sedute e ingombro (la RPC li esporta dopo Q5b; finché mancano si resta alla misura salvata) */
  doppia?: unknown; sep?: unknown; posa?: unknown; vsec?: unknown; panca?: unknown; sgab?: unknown; leggio2?: unknown; poltrona?: unknown;
  /** C6: microfono proprio dichiarato (true) di una postazione: conta come un microfono, due se la postazione è doppia */
  ownMic?: unknown;
  /** C10/D1: la modalità del microfono di una voce, come la salva l'app (`micMode`, o i vecchi `mano` / `nomic`): una voce in panoramica non ha un canale suo */
  micMode?: unknown; mano?: unknown; nomic?: unknown;
};
export type Conteggi = Partial<Record<"musicisti" | "persone" | "sedie" | "sgabelli" | "leggii" | "microfoni" | "ascolti" | "pedane", number>>;
export type Blocco = { x: number; y: number; w: number; d: number };
export type InputControllo = {
  palco: { w: number; d: number; blocks?: Blocco[] };
  items: ElDoc[];
  /** C08: i conti dati dalla richiesta (si controllano SOLO quelli presenti) */
  atteso?: Conteggi;
  /** C21: funzioni avanzate del documento, se si conoscono */
  avanzate?: { cab?: boolean; elec?: boolean; mond?: boolean };
  /** C21: «proprietario» = errore, altrimenti nota */
  profilo?: "proprietario" | "utente";
  /** C19: i default non approvati che chi ha composto ha usato (testi scritti dal compositore, mai dall'utente) */
  defaultDichiarati?: string[];
  /** elementi che c'erano ma non sono stati letti (oltre il tetto) */
  omessi?: number;
  /** C24 ricontrolla sé stesso con il rimedio applicato: in quel giro i rimedi di C24 non si cercano (altrimenti non finirebbe mai) */
  prova?: boolean;
  /** solo per i test: qui si scrive quanto lavoro ha speso C24 a cercare i rimedi (numeri, non tempo) */
  spesa?: { confronti?: number; prove?: number; posizioni?: number };
  /** «nuovo» (di serie) = il documento lo ha costruito l'agente adesso: sovrapposizioni, fuori palco, pedane e orientamento sono ERRORI.
   *  «esistente» = un progetto già dell'utente: le stesse regole sono AVVISI (nei 30 progetti veri del collaudo 861 coppie di ingombri si toccano e 29 progetti su 30
   *  hanno almeno una sovrapposizione: un errore su un progetto fatto a mano sarebbe un falso allarme, non un difetto da correggere). */
  modo?: "nuovo" | "esistente";
  /** false = le altezze delle pedane non si conoscono (`leggi_progetto` non le dà): C17 non dice «altezza non dichiarata» */
  conAltezze?: boolean;
  /** solo i trovati che citano uno di questi elementi, scelti PRIMA del tetto dell'elenco (motore delle modifiche: su un palco pieno l'avviso nuovo cadrebbe oltre il tetto). I conti restano di tutto il palco. */
  solo?: readonly string[];
};
/** D9 (rilettura #367): ciò che i controlli NON verificano ancora per intero (la descrizione dello strumento lo dice, così l'agente non lo dà per controllato) */
export const NON_ANCORA_CONTROLLATO: { id: string; cosa: string }[] = [
  { id: "C07", cosa: "concentric string rows: pairs of string players sharing one music stand (2 per stand) are not verified" },
  { id: "C14", cosa: "wedges and in-ears: symmetric twin wedges and two labels per position are not verified" },
];
/** tipi di «Persone e voci» che parlano o recitano: contano come persone, non come musicisti (C08) */
const NON_MUSICISTI = new Set(["relatore", "attore", "moderatore"]);
export type Proposta = { id: string; x?: number; y?: number; rot?: number };
export type Trovato = { id: string; elementi: string[]; cosa: string; misura?: string; atteso?: string; rimedio?: string; proposta?: Proposta[] };
export type Controllo = {
  voto: "ok" | "da_rivedere" | "problemi";
  errori: Trovato[]; avvisi: Trovato[]; note: Trovato[];
  conti: Record<string, number>;
  versione_regole: string;
  /** quanti trovati non sono stati elencati (oltre il tetto per elenco) */
  omessi?: { errori?: number; avvisi?: number; note?: number };
};

// ── elemento normalizzato ────────────────────────────────────────────────────────────────────────────────────────────
type Rett = { x: number; y: number; rot: number; w: number; d: number };
/** il nome come lo disegna l'app: corpo in cm, scostamento scelto, sopra o sotto l'elemento (`lblSopraDi`: personalizzato e postazione con sedia). null = nessun nome da misurare
 *  (pedane e gradini, DI agganciata a uno strumento, postazione a due, che ha due nomi inclinati, nome nascosto o in sigla) */
type NomeDisegnato = { corpo: number; scosto: number; sopra: boolean | null };
function nomeDisegnato(raw: ElDoc, tipo: string, t: Tab, doppia: boolean): NomeDisegnato | null {
  if (typeof raw.label !== "string" || !raw.label.trim() || raw.labelMode === "hidden" || raw.labelMode === "abbr" || doppia || t.dt || raw.diFor || (GRUPPI.pedane as readonly string[]).includes(tipo)) return null;
  // chi ha il leggio e un nome numerato («Viola 3») lo porta in sigla SUL leggio (`leggioSiglaTesto`): sotto non si disegna niente
  if ((t.post && !t.lx ? raw.leggio !== false : !!t.voce && raw.leggio === true) && /\s\d{1,2}(-\d{1,2})?$/.test(raw.label.trim())) return null;
  const corpo = fin(raw.lblSize) ? raw.lblSize : 14;
  if (corpo <= 0) return null;
  // l'asta girata verso il fondo porta il nome alla base (`giraffaIndietro` dell'app)
  const gradi = fin(raw.rot) ? ((raw.rot % 360) + 360) % 360 : 0;
  const astaGirata = tipo === "giraffa" && gradi > 90 && gradi < 270 && (!(fin(raw.lblOff) && Math.round(raw.lblOff)) || raw.lblAbove === true);
  const sopra = astaGirata ? true : raw.lblAbove === false ? false : tipo === "custom" ? true : t.post ? null : false;   // null = sopra se la postazione ha la sedia
  return { corpo, scosto: fin(raw.lblOff) ? raw.lblOff : 0, sopra };
}
/** il riquadro del nome nel palco: larghezza e posizione come `lblTextW` e `lblBaseY` dell'app (0,58 del corpo a carattere; lettere da 0,72 sopra a 0,2 sotto la linea di base) */
function riquadroNome(e: E): Rett | null {
  const n = e.nome;
  if (!n) return null;
  const sopra = n.sopra ?? e.sedia, g = Math.max(3, n.corpo * 0.3), scosto = Math.max(n.scosto, -g);
  // con il disegno misurato il nome sta a filo del disegno, come nell'app; senza, la stima dell'app (`arteStimata`)
  const alto = e.disegno ? e.disegno.r[1] : Math.min(-e.d / 2, -43.5), basso = e.disegno ? e.disegno.r[3] : e.d / 2;
  const base = sopra ? alto - g - n.corpo * 0.25 - scosto : basso + g + n.corpo * 0.72 + scosto;
  const [x, y] = daLocale(e, 0, base - n.corpo * 0.26);
  return { x, y, rot: e.rot, w: e.etichetta.length * n.corpo * 0.58, d: n.corpo * 0.92 };
}

/** la chiave di `mcp-disegni.json`: tipo e opzioni che cambiano il disegno. null = disegno che la tabella non ha (schematico, postazione a due, voce senza la sua asta) */
export function chiaveDisegno(raw: ElDoc): string | null {
  const tipo = typeof raw.type === "string" ? raw.type : "", o = raw as Record<string, unknown>, serie = (CATALOGO[tipo]?.serie ?? {}) as Record<string, unknown>;
  if (raw.look === "schematico" || raw.doppia === true || raw.mano === true || raw.nomic === true || (raw.micMode != null && raw.micMode !== "tonda" && raw.micMode !== serie.micMode)) return null;
  const acceso = (k: string) => (o[k] ?? serie[k]) === true, piedi = raw.posa === "piedi";
  return tipo + ":" + (piedi ? "p" : acceso("sedia") ? "s" : "") + (acceso("leggio") ? "l" : "") + (acceso("panca") ? "b" : "") + (acceso("ampli") ? "a" : "") + (acceso("pedaliera") ? "q" : "");
}
type Disegno = { w: number; d: number; r: number[]; g: string };
const DISEGNI = (disegniJson as unknown as { cella: number; disegni: Record<string, Disegno> });
/** il disegno vero dell'elemento, se la tabella lo ha con le stesse misure */
function disegnoDi(raw: ElDoc, w: number, d: number): { r: number[]; righe: bigint[]; nx: number } | null {
  const k = chiaveDisegno(raw), v = k && Object.prototype.hasOwnProperty.call(DISEGNI.disegni, k) ? DISEGNI.disegni[k] : null;
  if (!v || Math.abs(v.w - w) > 3 || Math.abs(v.d - d) > 3) return null;
  return { r: v.r, righe: v.g.split(".").map((x) => BigInt("0x" + x)), nx: Math.max(1, Math.ceil((v.r[2] - v.r[0]) / DISEGNI.cella)) };
}
/** quota (0-1) del riquadro `r` che cade sul disegno di `e`: griglia di 24×4 punti, basta per un nome */
function quotaCoperta(r: Rett, e: E): number {
  const dis = e.disegno;
  if (!dis || Math.hypot(r.x - e.x, r.y - e.y) > (r.w + r.d) / 2 + Math.hypot(...dis.r)) return 0;
  let n = 0;
  for (let i = 0; i < 24; i++) for (let j = 0; j < 4; j++) {
    const [x, y] = daLocale(r, ((i + 0.5) / 24 - 0.5) * r.w, ((j + 0.5) / 4 - 0.5) * r.d), [lx, ly] = aLocale(e, x, y);
    const c = Math.floor((lx - dis.r[0]) / DISEGNI.cella), v = Math.floor((ly - dis.r[1]) / DISEGNI.cella);
    if (c >= 0 && c < dis.nx && v >= 0 && v < dis.righe.length && (dis.righe[v] >> BigInt(dis.nx - 1 - c)) & 1n) n++;
  }
  return n / 96;
}
/** C24 riguarda chi si legge sul palco: musicisti, strumenti, microfoni e ascolti; non i pezzi di un kit, le sedie, i leggii, le luci e le strutture
 *  (file di oggetti uguali: sui progetti veri era quasi tutto lì), né ciò che sta a terra (tappeto, zona microfono: ci si scrive sopra) */
const daLeggere = (e: E) => G.spie.has(e.tipo) || G.inEar.has(e.tipo) || ((e.mus || e.perf) && !e.t.kit && !G.sedie.has(e.tipo) && !G.sgabelli.has(e.tipo) && !G.leggii.has(e.tipo));
const siDisegna = (e: E) => daLeggere(e) && (!G.senza.has(e.tipo) || e.tipo === "coppiast") && !G.pedane.has(e.tipo);
/** `a` = di chi è il nome; `b` = l'altro nome, o il disegno che lo copre. Una voce sola per coppia: vale il nome contro nome, poi la copertura più grande */
type Scontro = { a: E; b: E; nomi: boolean; misura: number };
/** le regole geometriche: su un progetto già dell'utente sono avvisi, non errori */
const GEOMETRICHE = new Set(["C02", "C03", "C04", "C05"]);
function scontriNomi(els: E[], solo?: E, pulito = false): Scontro[] {
  // `pulito` = come si giudica un RIMEDIO: non basta scendere sotto la soglia dell'avviso, il nome deve restare libero
  const maxNomi = pulito ? 0 : S("c24_sovrapposti_cm"), minCop = pulito ? S("c24_pulito_frac") : S("c24_coperto_frac");
  // il nome di chi ha accanto una spia con lo STESSO nome lo porta la spia: l'app non lo ripete (`nomeGiaSullaSpia`)
  const spie = els.filter((e) => e.tipo === "wedge" && e.etichetta && riquadroNome(e));
  const sullaSpia = (e: E) => e.tipo !== "wedge" && spie.some((s) => s.etichetta === e.etichetta && (s.id === e.ascoltoId || Math.hypot(s.x - e.x, s.y - e.y) <= 120));
  const L = els.filter(daLeggere).map((e) => ({ e, r: sullaSpia(e) ? null : riquadroNome(e), dis: siDisegna(e) })), out: Scontro[] = [];
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
    const a = L[i], b = L[j];
    if (solo && a.e !== solo && b.e !== solo) continue;
    const o = a.r && b.r ? compenetra(a.r, b.r) : null;
    if (o && o.pen > maxNomi) { out.push({ a: a.e, b: b.e, nomi: true, misura: o.pen }); continue; }
    const qa = a.r && b.dis ? quotaCoperta(a.r, b.e) : 0, qb = b.r && a.dis ? quotaCoperta(b.r, a.e) : 0;
    if (Math.max(qa, qb) < minCop) continue;
    out.push(qa >= qb ? { a: a.e, b: b.e, nomi: false, misura: qa } : { a: b.e, b: a.e, nomi: false, misura: qb });
  }
  return out;
}

type E = {
  id: string; tipo: string; x: number; y: number; rot: number; w: number; d: number;
  sedia: boolean; inPiedi: boolean; sgabelloDichiarato: boolean | null; leggio: boolean; look: string; h: number | null; etichetta: string; nome: NomeDisegnato | null; disegno: ReturnType<typeof disegnoDi>; ascoltoId?: unknown; t: Tab; mus: boolean; perf: boolean;
  /** Q5a: come nell'app */
  doppia: boolean; leggioNo: boolean; piedi: boolean; persone: number; sediaRaw: boolean | null; leggio2: boolean; poltrona: boolean; panca: boolean | null; sgabSi: boolean; posaPiedi: boolean; parts: Record<string, unknown>;
  /** C6: `ownMic === true` dichiarato nel documento */
  micProprio: boolean;
  /** D1 (25/12): una voce (cantante, corista, relatore, moderatore, attore) in modalità PANORAMICA non ha un microfono suo (APP `micModeOf` = "pano"): 0 canali. Le altre ne hanno 1 */
  voceSenzaMic: boolean;
};
const ID_EDITOR = /^i[0-9]{1,6}$/;
const fin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const rad = (g: number) => g * Math.PI / 180;
const deg = (r: number) => r * 180 / Math.PI;
const norm360 = (g: number) => ((g % 360) + 360) % 360;
const angDiff = (a: number, b: number) => Math.abs(((a - b) % 360 + 540) % 360 - 180);
const r1 = (v: number) => Math.round(v);
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
const nomeEl = (e: E) => `${e.id} (${e.tipo})`;

/** T4 · misure di una postazione come `recalcItemDims` dell'app: doppia = sep + (larghezza doppia − sep di serie) × profondità della doppia; tipo «doppia» del generatore idem;
 *  singola in piedi = la figura in piedi (POSA_PIEDI). Altrimenti null: resta la misura salvata. Le misure vengono dalle tabelle generate, mai scritte qui. */
function ingombroPostazione(t: Tab, raw: ElDoc, doppia: boolean, piedi: boolean): Vec | null {
  const sepScelta = fin(raw.sep) ? raw.sep : null;
  const calcola = (dbl: Vec, sepSerie: number, min: number): Vec => {
    const sep = Math.max(min, Math.min(S("persona_sep_max_cm"), sepScelta ?? Math.max(S("persona_sep_serie_cm"), min)));
    return [Math.round(sep + (dbl[0] - sepSerie)), dbl[1]];
  };
  if (t.dt) return calcola(t.dt.dbl, t.dt.sep, t.dt.min);
  if (t.post && doppia) {
    const cfg = piedi && t.piedi?.dbl && t.piedi.sep != null ? { dbl: t.piedi.dbl, sep: t.piedi.sep } : t.post;
    return calcola(cfg.dbl, cfg.sep, t.post.min);
  }
  if (t.post && piedi && t.piedi) return [t.piedi.s[0], t.piedi.s[1]];
  return null;
}

/** Q5b/T1-T2 · quante persone vale un elemento, come `organicoPosti` dell'app: tipi doppi del generatore e postazioni con `doppia: true` valgono 2; solo i musicisti contano */
export function personeDi(tipo: string, doppia: unknown): number {
  const t = tab(tipo);
  return !t || !t.mus ? 0 : (t.dt || (t.post && doppia === true) ? 2 : 1);
}

/** D1 · APP `micModeOf(it) === "pano"`: `micMode` valido vince; altrimenti il predefinito del tipo (relatore, attore, moderatore: mai panoramico) salvo `mano`/`nomic` vecchi; `nomic` senza `mano` = panoramico */
const MIC_MODI = new Set(["tonda", "giraffa", "mano", "pano", "archetto", "lavalier"]);
function voceSenzaMic(raw: ElDoc): boolean {
  const m = raw.micMode;
  if (typeof m === "string" && MIC_MODI.has(m)) return m === "pano";
  return raw.mano !== true && raw.nomic === true;
}
function normalizza(items: ElDoc[]): { els: E[]; sconosciuti: number; formato: Trovato[] } {
  const els: E[] = [];
  const formato: Trovato[] = [];
  let sconosciuti = 0;
  items.forEach((raw, i) => {
    const idOk = typeof raw?.id === "string" && ID_EDITOR.test(raw.id);
    const id = idOk ? raw.id as string : "#" + i;
    const tipo = typeof raw?.type === "string" ? raw.type : "";
    const t = tab(tipo);
    if (!t) { sconosciuti++; return; }
    const x = raw.x, y = raw.y;
    if (!fin(x) || !fin(y) || (raw.rot != null && !fin(raw.rot)) || (raw.w != null && !fin(raw.w)) || (raw.d != null && !fin(raw.d))) {
      formato.push({ id: "C01", elementi: [id], cosa: `${id} (${tipo}): position, rotation or size are not finite numbers`, atteso: "numbers in centimetres" });
      return;
    }
    const serie = misuraSerie(t, raw.look);
    let w = fin(raw.w) && raw.w > 0 ? raw.w : serie[0], d = fin(raw.d) && raw.d > 0 ? raw.d : serie[1];
    // APP musicistiFamiglie: la postazione cajon con «Musicista» spento (parti.mus=false) è uno strumento senza esecutore
    const mus = !!t.mus && !(tipo === "cajonpost" && (raw.parts as { mus?: unknown } | null | undefined)?.mus === false);
    const look = typeof raw.look === "string" ? raw.look : "";
    const doppia = !!t.post && raw.doppia === true;
    const posaPiedi = raw.posa === "piedi";
    const piedi = posaPiedi && !!t.piedi && look !== "schematico";   // APP inPiedi
    // T4 · l'ingombro come lo ricalcola l'app al caricamento (`recalcItemDims`): la larghezza salvata di una postazione doppia può essere quella di una singola
    const mis = ingombroPostazione(t, raw, doppia, piedi);
    if (mis) { w = mis[0]; d = mis[1]; }
    els.push({
      // `sedia` assente = il default dell'app per quel tipo (un violino nasce seduto): il conto delle sedie e il «davanti» schematico seguono l'app
      id, tipo, x, y, rot: norm360(fin(raw.rot) ? raw.rot : 0), w, d, sedia: raw.sedia === true || (raw.sedia == null && CATALOGO[tipo]?.serie?.sedia === true), inPiedi: raw.sedia === false, sgabelloDichiarato: raw.parts && typeof raw.parts === "object" ? (raw.parts as Record<string, unknown>).stool === true : null, leggio: raw.leggio === true,
      look, h: fin(raw.h) ? raw.h : null,
      etichetta: typeof raw.label === "string" ? raw.label.trim() : "", nome: nomeDisegnato(raw, tipo, t, doppia), disegno: disegnoDi(raw, w, d), ascoltoId: (raw as { ascoltoId?: unknown }).ascoltoId, t, mus, perf: CAT_PERF.has(t.cat) || G.sedie.has(tipo) || G.sgabelli.has(tipo) || G.leggii.has(tipo),
      micProprio: raw.ownMic === true, voceSenzaMic: voceSenzaMic(raw), doppia, leggioNo: raw.leggio === false, piedi, posaPiedi, persone: mus ? (t.dt || doppia ? 2 : 1) : 0,   // APP organicoPosti
      sediaRaw: typeof raw.sedia === "boolean" ? raw.sedia : null, leggio2: raw.leggio2 === true, poltrona: raw.poltrona === true,
      panca: typeof raw.panca === "boolean" ? raw.panca : null, sgabSi: raw.sgab === true,
      parts: raw.parts && typeof raw.parts === "object" && !Array.isArray(raw.parts) ? raw.parts as Record<string, unknown> : {},
    });
  });
  return { els, sconosciuti, formato };
}

// ── geometria ────────────────────────────────────────────────────────────────────────────────────────────────────────
function angoli(e: Rett): Vec[] {
  const hw = e.w / 2, hd = e.d / 2, c = Math.cos(rad(e.rot)), s = Math.sin(rad(e.rot));
  return ([[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]] as Vec[]).map((p): Vec => [e.x + p[0] * c - p[1] * s, e.y + p[0] * s + p[1] * c]);
}
/** compenetrazione di due rettangoli ruotati (SAT): profondità minima e asse (da a verso b), oppure null se non si toccano. Stessa idea di `strContaClash` dell'app. */
function compenetra(a: Rett, b: Rett): { pen: number; ax: Vec } | null {
  const ca = Math.cos(rad(a.rot)), sa = Math.sin(rad(a.rot)), cb = Math.cos(rad(b.rot)), sb = Math.sin(rad(b.rot));
  const dx = b.x - a.x, dy = b.y - a.y;
  const assi: Vec[] = [[ca, sa], [-sa, ca], [cb, sb], [-sb, cb]];
  const proiez = (e: Rett, c: number, s: number, ax: Vec) => Math.abs(c * ax[0] + s * ax[1]) * e.w / 2 + Math.abs(-s * ax[0] + c * ax[1]) * e.d / 2;
  let best: { pen: number; ax: Vec } | null = null;
  for (const ax of assi) {
    const sep = dx * ax[0] + dy * ax[1];
    const ov = proiez(a, ca, sa, ax) + proiez(b, cb, sb, ax) - Math.abs(sep);
    if (ov <= 0) return null;
    if (!best || ov < best.pen) best = { pen: ov, ax: sep >= 0 ? ax : [-ax[0], -ax[1]] };
  }
  return best;
}
/** il punto (x, y) in coordinate locali del rettangolo `p` (asse x = larghezza ruotata) */
function aLocale(p: E, x: number, y: number): Vec {
  const c = Math.cos(rad(p.rot)), s = Math.sin(rad(p.rot)), dx = x - p.x, dy = y - p.y;
  return [dx * c + dy * s, -dx * s + dy * c];
}
const daLocale = (p: Rett, lx: number, ly: number): Vec => {
  const c = Math.cos(rad(p.rot)), s = Math.sin(rad(p.rot));
  return [p.x + lx * c - ly * s, p.y + lx * s + ly * c];
};
const baricentro = (L: { x: number; y: number }[]) => ({ x: L.reduce((s, o) => s + o.x, 0) / L.length, y: L.reduce((s, o) => s + o.y, 0) / L.length });
/** direzione che divide a metà l'arco occupato dai punti visti da (px,py): come `orientaBisettrice` dell'app */
function bisettrice(px: number, py: number, punti: Vec[]): Vec | null {
  const an = punti.map((q) => Math.atan2(q[1] - py, q[0] - px)).sort((a, b) => a - b);
  if (!an.length) return null;
  let gap = -1, gi = 0;
  for (let i = 0; i < an.length; i++) { const nx = i + 1 < an.length ? an[i + 1] : an[0] + 2 * Math.PI; if (nx - an[i] > gap) { gap = nx - an[i]; gi = i; } }
  const inizio = gi + 1 < an.length ? an[gi + 1] : an[0];
  let fine = an[gi]; if (fine < inizio) fine += 2 * Math.PI;
  const m = (inizio + fine) / 2;
  return [Math.cos(m), Math.sin(m)];
}
/** il «davanti» dell'elemento a rot 0 (dalla tabella dell'app), o null se non ne ha (per gli elementi schematici senza figura: null) */
function davanti(e: E): Vec | null {
  if (e.look === "schematico" && e.t.sch) return e.t.sch[e.sedia ? 1 : 0] ?? null;
  // in piedi, la tastiera semplice diventa l'icona col tastierista dietro lo strumento: guarda dal lato opposto allo «strumento solo» della tabella
  if (e.piedi && e.t.dav && CATALOGO[e.tipo]?.piedi?.gira) return [-e.t.dav[0], -e.t.dav[1]];
  return e.t.dav ?? null;
}
/** angolo (gradi, piano x→destra, y→giù) verso cui guarda l'elemento */
function guarda(e: E): number | null {
  const f = davanti(e);
  return f ? deg(Math.atan2(f[1], f[0])) + e.rot : null;
}
/** la `rot` che fa guardare il «davanti» del tipo lungo (dx, dy): come `orientaRot` dell'app (a 5°, «quasi dritto = dritto» entro 8°) */
function rotVerso(e: E, dx: number, dy: number): number {
  const f = davanti(e) ?? [0, 1];
  let g = (Math.atan2(dy, dx) - Math.atan2(f[1], f[0])) * 180 / Math.PI;
  const q = S("arrotonda_gradi");
  g = Math.round(g / q) * q; g = ((g % 360) + 540) % 360 - 180;
  for (const s of [0, 90, -90, 180, -180]) if (Math.abs(g - s) <= 8) g = s;
  return norm360(g === -180 ? 180 : g);
}
const verso = (da: { x: number; y: number }, a: { x: number; y: number }) => deg(Math.atan2(a.y - da.y, a.x - da.x));
/** chi l'etichetta della spia nomina (l'etichetta del musicista compare intera, fra confini di parola); serve solo per confrontare, mai nelle risposte */
function nominatiInEtichetta(s: E, L: E[]): E[] {
  const et = s.etichetta.toLowerCase();
  if (!et) return [];
  return L.filter((a) => {
    const l = a.etichetta.toLowerCase().trim();
    return l.length >= 2 && new RegExp("(^|[^a-z0-9])" + l.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "([^a-z0-9]|$)").test(et);
  });
}
/** T6 · per chi suona una spia (KB monitoraggio.wedge.dritti-verso-chi-ascolta: «puntati verso la testa di chi ascolta»):
 *  1) chi è nominato nell'etichetta della spia (l'etichetta del musicista compare intera, fra confini di parola) — il più vicino se sono più d'uno;
 *  2) altrimenti il più vicino DENTRO il cono di ±60° davanti alla spia (chi sta dietro a una spia non la ascolta);
 *  3) altrimenti null (si resta al più vicino in assoluto). L'etichetta si usa solo per confrontare, mai nelle risposte (regola 4). */
function destinatarioSpia(s: E, ascoltatori: E[]): E | null {
  const nominati = nominatiInEtichetta(s, ascoltatori);
  if (nominati.length) return piuVicino(s, nominati);
  const f = guarda(s);
  if (f == null) return null;
  return piuVicino(s, ascoltatori.filter((a) => a !== s && angDiff(f, verso(s, a)) <= S("c14_cono_gradi")));
}
/** R2 · KB monitoraggio.wedge.condivisa-fra-due: la spia serve DUE musicisti affiancati (a non più di 120 cm fra loro) se è puntata al loro punto medio
 *  (±10° più il mezzo passo di arrotondamento a 5°) e ne sta a 50-160 cm. Vero se esiste almeno una coppia così. */
function spiaCondivisa(s: E, mus: E[]): boolean {
  const f = guarda(s);
  if (f == null) return false;
  const nominati = nominatiInEtichetta(s, mus);   // se l'etichetta nomina qualcuno (T6), R2 vale solo se è uno della coppia
  const tol = S("c14_gradi") + S("arrotonda_gradi") / 2;
  const L = mus.filter((m) => m !== s && m.tipo !== "direttore" && m.tipo !== "podio");
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
    if (dist(L[i], L[j]) > S("c14_condivisa_coppia_cm")) continue;
    if (nominati.length && !nominati.includes(L[i]) && !nominati.includes(L[j])) continue;
    const mid = { x: (L[i].x + L[j].x) / 2, y: (L[i].y + L[j].y) / 2 };
    const d = dist(s, mid);
    if (d >= S("c14_condivisa_min_cm") && d <= S("c14_condivisa_max_cm") && angDiff(f, verso(s, mid)) <= tol) return true;
  }
  return false;
}
/** distanza dalla sorgente: i musicisti molto ingombranti (batteria, pianoforti) si contano dal loro mezzo ingombro oltre `c11_grande_cm` */
function distanzaSorgente(m: { x: number; y: number }, s: E): number {
  const grande = Math.max(0, Math.max(s.w, s.d) / 2 - S("c11_grande_cm"));
  return Math.max(0, dist(m, s) - grande);
}
const sum = (L: E[], f: (e: E) => number) => L.reduce((a, e) => a + f(e), 0);
/** C6 + D1: i canali microfonici di un elemento, come li conta l'app: un microfono vero (asta, giraffa, radio…) 1, una zona panoramica 1, la coppia stereo 2 (L e R),
 *  una VOCE (cantante, corista, relatore, moderatore, attore) 1 se ha il suo microfono (in mano, base tonda, giraffa, archetto, lavalier) e 0 se è in panoramica (app `isAudioSource`/input list: «il canale lo decide la modalità mic»),
 *  il microfono PROPRIO (`ownMic: true`) di una postazione d'archi 1, o 2 se la postazione è doppia o una «×2» dedicata (IN_MULTI). `ownMic` su altro (voce, batteria…) non conta:
 *  vale solo per gli archi, come dice la descrizione dello strumento. */
const canaliMicrofono = (e: E): number =>
  G.mic.has(e.tipo) || e.tipo === "miczone" ? 1 : e.tipo === "coppiast" ? 2 : e.t.voce ? (e.voceSenzaMic ? 0 : 1) : e.micProprio && G.archi.has(e.tipo) ? (e.doppia || e.t.dt ? 2 : 1) : 0;
const piuVicino = (da: { x: number; y: number }, L: E[]): E | null => L.reduce<E | null>((b, s) => (!b || dist(da, s) < dist(da, b) ? s : b), null);
const cm = (v: number) => `${r1(v)} cm`;

// ── i controlli ──────────────────────────────────────────────────────────────────────────────────────────────────────
type Esito = { errori: Trovato[]; avvisi: Trovato[]; note: Trovato[] };
const vuoto = (): Esito => ({ errori: [], avvisi: [], note: [] });

/** gli elementi che contano per le sovrapposizioni (C02 e il controllo dei rimedi di C07): niente impianto a terra, spie, DI, pedane, microfoni alti, pezzi di kit */
const fg02 = (perf: E[]) => perf.filter((e) => !G.senza.has(e.tipo) && !G.spie.has(e.tipo) && !G.inEar.has(e.tipo) && !G.di.has(e.tipo) && !G.pedane.has(e.tipo) && !G.micAlti.has(e.tipo) && !e.t.kit && (e.t.z == null || e.t.z > 1));

// ── conti come l'app (Q5a, T2-T3): UNA regola per Stato, riepilogo e cartiglio dell'app, qui ripetuta sulle tabelle generate ───────────────────────────────────
/** APP optSedia: gtr e voci siedono solo con `sedia: true`; gli altri siedono salvo `sedia: false`; in piedi mai */
const optSedia = (e: E) => e.piedi ? false : (e.t.gtr || e.t.voce) ? e.sediaRaw === true : e.sediaRaw !== false;
/** APP chitClSeduta: la chitarra classica siede su «sedia» o su «sgabello», in piedi no */
function chitClSeduta(e: E): "" | "sedia" | "sgabello" {
  if (e.tipo !== "musChitClassica" || e.piedi) return "";
  if (e.look !== "schematico") return e.sgabSi ? "sgabello" : "sedia";
  return e.sediaRaw === true ? (e.sgabSi ? "sgabello" : "sedia") : "";
}
/** APP sedieDi: una postazione doppia vale 2; il contrabbasso sta su uno sgabello; in piedi 0; la poltrona è a parte */
export function sedieDi(e: E): number {
  const ty = e.tipo;
  if (ty === "sedia" || ty === "sediabianca" || ty === "sedialeggio") return 1;
  if (ty === "musChitClassica") return chitClSeduta(e) === "sedia" ? 1 : 0;
  if (G.sedutoProprio.has(ty)) return (e.piedi || e.look === "schematico") ? 0 : 1;
  const isPost = !!e.t.post || !!e.t.dt;
  if (!isPost && !e.t.voce && !e.t.gtr) return 0;
  if (!optSedia(e) || e.poltrona) return 0;
  if (e.t.sgab != null) return 0;
  return (isPost && (e.doppia || e.t.dt)) ? 2 : 1;
}
/** APP sgabelliDi (in totale): sgabello, panchetta, sgabello del batterista, panca delle tastiere, contrabbasso (doppio = 2), batteria, timpani, percussioni, direttore, sgabello alto, chitarra classica */
export function sgabelliDi(e: E): number {
  const ty = e.tipo;
  if (ty === "sgabello" || ty === "panchetta" || ty === "stoolR") return 1;
  if (!e.piedi && !(e.t.tfig && e.posaPiedi) && ((e.t.bench && e.panca !== false) || (e.t.benchOpt && e.panca === true))) return 1;
  if (e.t.sgab != null && optSedia(e)) return e.doppia && e.t.sgab < 2 ? 2 : e.t.sgab;
  if (ty === "batteria" && e.parts.stool !== false) return 1;
  if (ty.startsWith("timpani") && e.parts.stool !== false) return 1;
  if (ty === "percussioni" && e.parts.stool === true) return 1;
  if (ty === "direttore" && e.sgabSi) return 1;
  if (e.sgabSi && e.t.salto && e.piedi) return 1;
  if (chitClSeduta(e) === "sgabello") return 1;
  return 0;
}
/** APP leggiiDiItem: «si conta ciò che si disegna»; il leggio del direttore e il leggio tablet stanno a parte */
export function leggiiDiItem(e: E): number {
  if (e.tipo === "direttore") return 0;
  let n = 0;
  if (e.tipo === "leggio" || e.tipo === "sedialeggio" || e.t.dt) n++;   // le doppie del generatore hanno UN leggio
  else if (e.t.post) n += ((e.doppia && !postArte(e)) || !e.leggioNo) ? 1 : 0;   // doppia = 1 leggio condiviso; spento solo con `leggio: false`
  else if (e.t.voce) n += (e.tipo === "corista" ? !e.leggioNo : e.leggio) ? 1 : 0;   // il corista ha il leggio di serie, gli altri solo se acceso
  else if (e.t.gtr) n += e.leggio ? 1 : 0;
  else if (e.t.legp && e.parts.leggio === true) n++;
  if (e.t.tast) n += (e.leggio ? 1 : 0) + (e.leggio2 ? 1 : 0);
  if (e.leggio && e.t.lx) n++;   // leggio generico: arpa, piani, percussioni…
  return n;
}
/** APP postArtChiave: l'illustrazione della posa (per il leggio di una doppia) */
const postArte = (e: E) => e.look === "schematico" ? false : e.piedi ? true : !!e.t.art;

/** i numeri di una scena (musicisti, sedie, sgabelli, leggii, pedane…): una definizione sola per il controllo e per leggi_progetto */
function contiDi(els: E[], letti: number): Record<string, number> {
  const mus = els.filter((e) => e.mus);
  // articoli che l'app conta su righe loro, non fra sedie e leggii: si dicono solo se ci sono, altrimenti «0 sedie» davanti a sei sedie da orchestra disegnate inganna
  const aParte = { poltrone: els.filter((e) => e.tipo === "poltrona" || (e.t.voce && e.poltrona)).length, sedie_sciolte_orchestra: els.filter((e) => e.tipo === "sediaorch").length,
    sedie_pubblico: els.filter((e) => e.tipo === "sediapubblico").length, leggii_tablet: els.filter((e) => e.tipo === "leggiotablet").length };
  return {
    ...Object.fromEntries(Object.entries(aParte).filter(([, n]) => n > 0)),
    // T2-T3: persone, sedie, sgabelli e leggii come l'app (`organicoPosti`, `sedieDi`, `sgabelliDi`, `leggiiConteggio`); il leggio del direttore a parte
    musicisti: sum(mus.filter((e) => !NON_MUSICISTI.has(e.tipo)), (e) => e.persone), persone: sum(mus, (e) => e.persone), direttore: els.filter((e) => e.tipo === "direttore").length,
    sedie: sum(els, sedieDi),
    sgabelli: sum(els, sgabelliDi),
    leggii: sum(els, leggiiDiItem), leggio_direttore: els.filter((e) => e.tipo === "direttore" && e.leggio).length,
    // C6: UNA definizione di «microfoni» (`canaliMicrofono`) per controllo e compositore, uguale alla creazione e alla rilettura del progetto
    microfoni: sum(els, canaliMicrofono),
    ascolti: els.filter((e) => G.spie.has(e.tipo) || G.inEar.has(e.tipo)).length,
    pedane: els.filter((e) => G.pedane.has(e.tipo)).filter((p) => !(Math.max(p.w, p.d) <= S("c17_gradino_cm")[0] && Math.min(p.w, p.d) <= S("c17_gradino_cm")[1])).length,
    // C6 (27): anche gli elementi di un tipo che il controllo non conosce (saltati, già detti in una nota) sono elementi del progetto
    elementi: letti,
  };
}
/** i conti di una scena senza controllarla; null se la scena non è arrivata intera (un conto parziale ingannerebbe) */
export function contiScena(ing: InputControllo): Record<string, number> | null {
  const items = (Array.isArray(ing.items) ? ing.items : []).filter((x) => x !== null && typeof x === "object" && !Array.isArray(x));
  if ((ing.omessi ?? 0) > 0 || items.length > S("elementi_max")) return null;
  return contiDi(normalizza(items).els, items.length);
}

export function controlla(ing: InputControllo): Controllo {
  const out = vuoto();
  // C6 (27): tetto proprio del controllo (prima lo davano solo i chiamanti): oltre `elementi_max` si leggono i primi e si dice quanti non sono stati letti
  const grezziItems = Array.isArray(ing.items) ? ing.items : [];
  const tuttiGliItems = grezziItems.filter((x) => x !== null && typeof x === "object" && !Array.isArray(x));   // C6: un `null` o un numero non è un elemento: si scarta e si dice, non entra nei conti
  const scartati = grezziItems.length - tuttiGliItems.length;
  const elementiLetti = tuttiGliItems.length > S("elementi_max") ? tuttiGliItems.slice(0, S("elementi_max")) : tuttiGliItems;
  const nonLetti = (ing.omessi && ing.omessi > 0 ? ing.omessi : 0) + (tuttiGliItems.length - elementiLetti.length);
  const { els, sconosciuti, formato } = normalizza(elementiLetti);
  const W = fin(ing.palco?.w) ? ing.palco.w : 0, D = fin(ing.palco?.d) ? ing.palco.d : 0;

  // C01 · formato
  out.errori.push(...formato);
  if (!(W > 0) || !(D > 0)) out.errori.push({ id: "C01", elementi: [], cosa: "the stage has no valid dimensions", atteso: "w and d in centimetres, greater than zero" });
  if (tuttiGliItems.length > S("elementi_max")) out.errori.push({ id: "C01", elementi: [], cosa: `there are more than ${S("elementi_max")} elements`, atteso: `at most ${S("elementi_max")}` });
  if (sconosciuti) out.note.push({ id: "C01", elementi: [], cosa: `${sconosciuti} elements of a type the check does not know were skipped` });
  if (scartati > 0) out.note.push({ id: "C01", elementi: [], cosa: `${scartati} entries that are not elements (null or not an object) were discarded` });
  if (nonLetti > 0) out.note.push({ id: "C01", elementi: [], cosa: `checked the first ${elementiLetti.length} elements: another ${nonLetti} were not read` });

  const palcoDefinito = W >= S("palco_min_cm") && D >= S("palco_min_cm");
  if (W > 0 && D > 0 && !palcoDefinito) out.note.push({ id: "C01", elementi: [], cosa: `the stage is not defined (${cm(W)}×${cm(D)}): the "off stage" check was skipped`, atteso: `at least ${S("palco_min_cm")} cm per side` });
  const blocchi: Blocco[] = ing.palco?.blocks?.length ? ing.palco.blocks : [{ x: 0, y: 0, w: W, d: D }];
  const mus = els.filter((e) => e.mus);
  const dir = els.find((e) => e.tipo === "direttore" || e.tipo === "podio") ?? null;
  const archi = mus.filter((e) => G.archi.has(e.tipo));
  const perf = els.filter((e) => e.perf);
  const pedane = els.filter((e) => G.pedane.has(e.tipo));

  // conti
  const conti = contiDi(els, elementiLetti.length);

  // C02 · sovrapposizioni
  const fg = fg02(perf);
  const seduta = (e: E) => G.sedie.has(e.tipo) || G.sgabelli.has(e.tipo) || e.tipo === "panchetta";
  // la seduta del proprio strumento (sgabello e panchetta del pianista, sedia dell'archista): per una seduta, chi ha il centro più vicino è il suo musicista
  const musFg = fg.filter((e) => e.mus);
  const sedutaPropria = (a: E, b: E) => {
    const [s, m] = seduta(a) && b.mus ? [a, b] : seduta(b) && a.mus ? [b, a] : [null, null];
    return !!s && piuVicino(s, musFg) === m;
  };
  /** la sovrapposizione di due ingombri, letta come C02: fra due MUSICISTI l'ingombro di sedia e leggio ha margine (errore solo oltre la soglia misurata, «stretti» fra 4 cm e la soglia) */
  const sovrapposizione = (a: E, b: E) => {
    const c = compenetra(a, b);
    if (!c || c.pen < S("c02_avviso_cm") || sedutaPropria(a, b)) return null;
    const duePersone = a.mus && b.mus;
    if (duePersone && c.pen < S("c02_mus_avviso_cm")) return null;
    const sogliaMus = Math.max(S("c02_mus_errore_cm"), S("c02_mus_errore_frac") * Math.min(a.w, a.d, b.w, b.d));
    return { c, duePersone, sogliaMus, grave: duePersone ? c.pen > sogliaMus : c.pen >= S("c02_errore_cm") };
  };
  {
    // X1 (rilettura #367): le coppie di musicisti «strette» (non gravi) sono la pratica normale di un'orchestra: UNA nota aggregata, mai un avviso per coppia
    // (riempivano il tetto e nascondevano C05/C07/C14).
    const stretti: { a: E; b: E; pen: number }[] = [];
    for (let i = 0; i < fg.length; i++) for (let j = i + 1; j < fg.length; j++) {
      const a = fg[i], b = fg[j], so = sovrapposizione(a, b);
      if (!so) continue;
      const { c, duePersone, grave } = so;
      if (duePersone && !grave) { stretti.push({ a, b, pen: c.pen }); continue; }
      // si sposta chi non è un musicista; fra pari, il secondo. Un centimetro in più perché non si tocchino più.
      const sposta = a.mus && !b.mus ? b : (b.mus && !a.mus ? a : b);
      const altro = sposta === a ? b : a;
      const sgn = sposta === b ? 1 : -1, passo = Math.ceil(c.pen) + 1;
      // cantante e corista hanno già la loro asta nel disegno: un'asta posata sopra è un doppione, spostarla lascerebbe due microfoni per una voce
      const [voce, asta] = G.mic.has(a.tipo) ? [b, a] : [a, b];
      if ((voce.tipo === "cantante" || voce.tipo === "corista") && voce.disegno && G.mic.has(asta.tipo)
        // solo se chi canta è nettamente il più vicino all'asta: con un altro strumentista a una distanza simile potrebbe essere il SUO microfono (rilettura #612, D2)
        && !els.some((e) => e.mus && e.tipo !== "cantante" && e.tipo !== "corista" && distanzaSorgente(asta, e) < dist(asta, voce) + S("c02_mic_altrui_cm"))) {
        (grave ? out.errori : out.avvisi).push({
          id: "C02", elementi: [a.id, b.id], cosa: `${nomeEl(a)} and ${nomeEl(b)} overlap`, misura: `${cm(c.pen)} of overlap`, atteso: "one microphone for each voice",
          rimedio: `remove ${asta.id}: ${voce.id} (${voce.tipo}) is already drawn with its own microphone on a stand, unless ${asta.id} is for an instrument`,
        });
        continue;
      }
      const nx = r1(sposta.x + sgn * c.ax[0] * passo), ny = r1(sposta.y + sgn * c.ax[1] * passo);
      (grave ? out.errori : out.avvisi).push({
        id: "C02", elementi: [a.id, b.id], cosa: `${nomeEl(a)} and ${nomeEl(b)} overlap`, misura: `${cm(c.pen)} of overlap`,
        atteso: grave ? "no overlap" : `less than ${S("c02_avviso_cm")} cm`,
        rimedio: `move ${sposta.id} to x=${nx}, y=${ny}: it now overlaps ${altro.id} by ${cm(c.pen)}, after the move it does not`, proposta: [{ id: sposta.id, x: nx, y: ny }],
      });
    }
    if (stretti.length) {
      const max = Math.max(...stretti.map((t) => t.pen));
      out.note.push({
        id: "C02", elementi: [...new Set(stretti.slice(0, 3).flatMap((t) => [t.a.id, t.b.id]))],
        cosa: `${stretti.length} tight ${stretti.length === 1 ? "pair of musicians" : "pairs of musicians"} (chair and music-stand footprints touch, short of an error)`,
        misura: `up to ${cm(max)} of overlap`, atteso: "no action needed if the musicians have room",
      });
    }
  }

  // C03 · fuori dal palco (si controllano gli elementi del palco; luci, regia e impianto no)
  if (palcoDefinito) {
    const minX = Math.min(...blocchi.map((b) => b.x)), maxX = Math.max(...blocchi.map((b) => b.x + b.w));
    const minY = Math.min(...blocchi.map((b) => b.y)), maxY = Math.max(...blocchi.map((b) => b.y + b.d));
    const tol = S("c03_tolleranza_cm");
    for (const e of perf) {
      if (e.tipo === "miczone") continue;
      const ang = angoli(e), xs = ang.map((p) => p[0]), ys = ang.map((p) => p[1]);
      const lx = Math.min(...xs), hx = Math.max(...xs), ly = Math.min(...ys), hy = Math.max(...ys);
      const centroDentro = blocchi.some((b) => e.x >= b.x - tol && e.x <= b.x + b.w + tol && e.y >= b.y - tol && e.y <= b.y + b.d + tol);
      const sporge = Math.max(minX - lx, hx - maxX, minY - ly, hy - maxY);
      if (centroDentro && sporge <= tol) continue;
      // R1 · una spia (wedge) con il centro dentro che sporge SOLO dal bordo anteriore, fino a 30 cm: scelta di proscenio, nota e non avviso
      const sporgeAnt = hy - maxY, sporgeAltri = Math.max(minX - lx, hx - maxX, minY - ly);
      if (e.tipo === "wedge" && centroDentro && sporgeAltri <= tol && sporgeAnt <= S("c03_proscenio_cm")) {
        out.note.push({ id: "C03", elementi: [e.id], cosa: `${nomeEl(e)} extends ${cm(sporgeAnt)} past the front edge of the stage`, misura: `${cm(sporgeAnt)} past the front edge`, atteso: `at most ${S("c03_proscenio_cm")} cm past the front edge; check that it rests on the stage or the apron` });
        continue;
      }
      let proposta: Proposta[] | undefined, rimedio: string | undefined;
      if (blocchi.length === 1 && hx - lx <= maxX - minX && hy - ly <= maxY - minY) {
        const dx = Math.max(0, minX - lx) - Math.max(0, hx - maxX), dy = Math.max(0, minY - ly) - Math.max(0, hy - maxY);
        const nx = r1(e.x + dx + Math.sign(dx) * 0.5), ny = r1(e.y + dy + Math.sign(dy) * 0.5);
        proposta = [{ id: e.id, x: nx, y: ny }];
        rimedio = `move ${e.id} to x=${nx}, y=${ny}: it now extends ${cm(sporge)} past the stage edge`;
      }
      out.errori.push({ id: "C03", elementi: [e.id], cosa: `${nomeEl(e)} is off the stage`, misura: centroDentro ? `extends ${cm(sporge)} past the edge` : "the centre is off the stage", atteso: "the whole footprint inside the stage", rimedio, proposta });
    }
  }

  // C04 · il musicista sta dentro la SUA pedana (ingombro ruotato). Una pedana può essere fatta di più moduli affiancati: conta l'insieme.
  {
    const dentroPedana = (p: E, x: number, y: number) => { const [lx, ly] = aLocale(p, x, y); return Math.min(p.w / 2 - Math.abs(lx), p.d / 2 - Math.abs(ly)); };   // > 0 dentro, < 0 fuori (distanza dal bordo)
    const fuoriDa = (p: E, x: number, y: number) => { const [lx, ly] = aLocale(p, x, y); return Math.hypot(Math.max(0, Math.abs(lx) - p.w / 2), Math.max(0, Math.abs(ly) - p.d / 2)); };
    // il punto (fuori dalla pedana p) è oltre il bordo di FONDO: il vettore che lo porta fuori, riportato nel palco, va verso y=0 più che di lato
    const versoFondo = (p: E, x: number, y: number) => {
      const [lx, ly] = aLocale(p, x, y), ox = Math.sign(lx) * Math.max(0, Math.abs(lx) - p.w / 2), oy = Math.sign(ly) * Math.max(0, Math.abs(ly) - p.d / 2);
      const c = Math.cos(rad(p.rot)), s = Math.sin(rad(p.rot)), wx = ox * c - oy * s, wy = ox * s + oy * c;
      return wy < 0 && Math.abs(wx) <= -wy;
    };
    // distanza fra due pedane (rettangoli ruotati): 0 se si sovrappongono o si toccano
    const fra = (p: E, q: E) => compenetra(p, q) ? 0 : Math.min(...angoli(p).map(([x, y]) => fuoriDa(q, x, y)), ...angoli(q).map(([x, y]) => fuoriDa(p, x, y)));
    /** appoggio su due pedane: staccate (c'è un vuoto sotto l'ingombro) o di altezze diverse. Nell'app non c'è un avviso (la pedana di un elemento è quella sotto il suo CENTRO): è un controllo del connettore.
     *  Chi sta tutto dentro UNA pedana ha un appoggio solo, anche se sotto ce n'è un'altra. */
    const suDuePedane = (m: E): Trovato | null => {
      // «appoggiato» = entra di più della soglia di C04: il leggio che sfiora il gradone accanto è la posa normale
      const toccate = pedane.filter((p) => (compenetra(m, p)?.pen ?? 0) > S("c04_sporgenza_cm"));
      if (toccate.length < 2 || toccate.some((p) => angoli(m).every(([x, y]) => dentroPedana(p, x, y) >= -S("c04_margine_cm")))) return null;
      // gruppi di pedane accostate: se sono più di uno, fra un gruppo e l'altro c'è il vuoto
      const gruppi: E[][] = [];
      for (const p of toccate) {
        const vicini = gruppi.filter((g) => g.some((q) => fra(p, q) <= S("c04_luce_moduli_cm")));
        for (const g of vicini) gruppi.splice(gruppi.indexOf(g), 1);
        gruppi.push([p, ...vicini.flat()]);
      }
      const alte = ing.conAltezze === false ? [] : toccate.flatMap((p) => p.h == null ? [] : [p.h]);
      const diverse = alte.length > 1 && Math.max(...alte) - Math.min(...alte) > 1;
      if (gruppi.length < 2 && !diverse) return null;
      const vuoto = gruppi.length < 2 ? 0 : Math.min(...gruppi[0].flatMap((p) => gruppi.slice(1).flat().map((q) => fra(p, q))));
      return {
        id: "C04", elementi: [m.id, ...toccate.map((p) => p.id)],
        cosa: `${nomeEl(m)} rests on ${vuoto ? "two separate risers" : "risers of different heights"}`,
        misura: [vuoto ? `gap ${cm(vuoto)}` : "", diverse ? `heights ${[...new Set(alte)].sort((a, b) => a - b).join(" and ")} cm` : ""].filter(Boolean).join(", "),
        atteso: "the whole footprint on one riser, or on adjoining risers of the same height",
        rimedio: `move ${m.id} fully onto one riser, or make the risers adjoin at the same height`,
      };
    };
    const notaContrabbasso = (m: E, p: E | undefined, oltre: number): Trovato => ({ id: "C04", elementi: [m.id, ...(p ? [p.id] : [])], cosa: `double bass ${m.id} extends past the back of the riser: a known exception in the knowledge base, ask the user`, misura: `extends ${cm(oltre)}`, atteso: "whole footprint inside the riser, except the double bass (22-30 cm past the back)" });
    for (const m of mus) {
      if (!pedane.length) break;
      const due = m.t.prof ? null : suDuePedane(m);
      const a = angoli(m), campioni: Vec[] = [[m.x, m.y], ...a, ...a.map((q, i): Vec => [(q[0] + a[(i + 1) % 4][0]) / 2, (q[1] + a[(i + 1) % 4][1]) / 2])];
      // «sta sulla pedana» lo decide il CENTRO (un angolo dentro non basta: il coro davanti al gradone, la coda del pianoforte sopra il gradone); i pianoforti a coda non sono mai «della pedana»
      if (m.t.prof || !pedane.some((p) => dentroPedana(p, m.x, m.y) > 0)) { if (due) out.avvisi.push(due); continue; }
      const propria = pedane.filter((p) => dentroPedana(p, m.x, m.y) > 0).sort((p, q) => dentroPedana(q, m.x, m.y) - dentroPedana(p, m.x, m.y))[0];
      // soloFondo: ogni punto che sporge esce dal bordo di FONDO della sua pedana (verso y=0, nel sistema del palco). Serve all'eccezione
      // del contrabbasso, che la KB ammette solo «dal fondo»: davanti o di lato lo strumento uscirebbe dal bordo (seconda rilettura #371)
      let sporge = 0, soloFondo = true;
      for (const q of campioni) {
        const f = Math.min(...pedane.map((p) => fuoriDa(p, q[0], q[1])));
        sporge = Math.max(sporge, f);
        if (f > S("c04_margine_cm") && !(propria && versoFondo(propria, q[0], q[1]))) soloFondo = false;
      }
      // il contrabbasso che esce dal FONDO della sua pedana (fino a 30 cm) è l'eccezione della KB anche quando dietro c'è un gradone più basso
      const fuoriPropria = campioni.filter((q) => propria && fuoriDa(propria, q[0], q[1]) > S("c04_margine_cm"));
      const fondoDiContrabbasso = CONTRABBASSI.has(m.tipo) && fuoriPropria.every((q) => versoFondo(propria, q[0], q[1]) && fuoriDa(propria, q[0], q[1]) <= S("c04_contrabbasso_cm"));
      if (due && fondoDiContrabbasso) {
        const oltre = Math.max(...fuoriPropria.map((q) => fuoriDa(propria, q[0], q[1])));
        out.note.push(notaContrabbasso(m, propria, oltre));
        continue;
      }
      // l'avviso delle due pedane non sostituisce mai l'errore «a cavallo del bordo»: sotto la soglia dell'errore dice di più e vale da solo, sopra si aggiunge
      if (due) { out.avvisi.push(due); if (sporge <= S("c04_sporgenza_cm")) continue; }
      if (sporge <= S("c04_margine_cm")) continue;                          // tutto dentro (margine ≥ 0)
      let proposta: Proposta[] | undefined, rimedio: string | undefined;
      if (propria) {
        const loc = a.map((q) => aLocale(propria, q[0], q[1])), lxs = loc.map((q) => q[0]), lys = loc.map((q) => q[1]);
        const [cx, cy] = aLocale(propria, m.x, m.y);
        const larg = Math.max(...lxs) - Math.min(...lxs), prof = Math.max(...lys) - Math.min(...lys);
        if (larg <= propria.w && prof <= propria.d) {
          const dlx = Math.max(0, -propria.w / 2 - Math.min(...lxs)) - Math.max(0, Math.max(...lxs) - propria.w / 2);
          const dly = Math.max(0, -propria.d / 2 - Math.min(...lys)) - Math.max(0, Math.max(...lys) - propria.d / 2);
          const [nx, ny] = daLocale(propria, cx + dlx + Math.sign(dlx) * 0.5, cy + dly + Math.sign(dly) * 0.5);
          proposta = [{ id: m.id, x: r1(nx), y: r1(ny) }];
          rimedio = `move ${m.id} to x=${r1(nx)}, y=${r1(ny)}: it now extends ${cm(sporge)} past riser ${propria.id}`;
        } else rimedio = `${m.id} (${cm(larg)}×${cm(prof)}) does not fit on riser ${propria.id} (${cm(propria.w)}×${cm(propria.d)}): a bigger riser is needed, not a moved musician`;
      }
      // eccezione scritta nella KB: il contrabbasso sporge dal fondo di 22-30 cm; è una domanda da fare, non un difetto
      if (CONTRABBASSI.has(m.tipo) && soloFondo && sporge <= S("c04_contrabbasso_cm")) {
        out.note.push(notaContrabbasso(m, propria, sporge));
        continue;
      }
      const t: Trovato = { id: "C04", elementi: [m.id, ...(propria ? [propria.id] : [])], cosa: `${nomeEl(m)} straddles the edge of a riser`, misura: `extends ${cm(sporge)}`, atteso: "the musician's whole footprint inside the riser (margin ≥ 0)", rimedio, proposta };
      (sporge > S("c04_sporgenza_cm") ? out.errori : out.avvisi).push(t);
    }
  }

  // C05 · orientamento
  {
    const conDavanti = mus.filter((e) => guarda(e) != null);
    for (const e of conDavanti) {
      const dev = angDiff(guarda(e)!, 90);   // 90° = verso il pubblico (+y)
      const limite = e.t.prof ? S("c05_fondale_prof_gradi") : S("c05_fondale_gradi");
      if (dev > limite) {
        const rot = rotVerso(e, 0, 1);
        out.errori.push({ id: "C05", elementi: [e.id], cosa: `${nomeEl(e)} faces the backdrop`, misura: `${r1(dev)}° away from the audience`, atteso: `within ${limite}° of the audience`, rimedio: `rotate ${e.id} to rot=${rot}`, proposta: [{ id: e.id, rot }] });
      }
    }
    const insieme = mus.filter((e) => e.tipo !== "direttore");
    if (dir && insieme.length >= S("c06_insieme_min")) {
      // T5 · i solisti in prima linea guardano il pubblico (KB musicisti.voci.colonna-laterale-verso-centro): nessun musicista (voci escluse) sta loro davanti entro ±150 cm
      const soloDavanti = (v: E) => v.tipo === "cantante" && !mus.some((m) => !m.t.voce && m.id !== v.id && m.y > v.y && Math.abs(m.x - v.x) <= S("c05_voci_prima_linea_cm"));
      for (const e of conDavanti) {
        // chi parla al pubblico non deve guardare il podio: la regola KB dei laterali è per chi suona e canta. «Guarda il fondale» sopra resta.
        if (Math.abs(e.x - dir.x) <= S("c05_laterali_cm") || e.t.prof || NON_MUSICISTI.has(e.tipo) || soloDavanti(e)) continue;
        const dev = angDiff(guarda(e)!, verso(e, dir));
        if (dev <= S("c05_laterali_gradi")) continue;
        if (angDiff(guarda(e)!, 90) > S("c05_fondale_gradi")) continue;   // già segnalato come «guarda il fondale»
        const rot = rotVerso(e, dir.x - e.x, dir.y - e.y);
        out.avvisi.push({ id: "C05", elementi: [e.id], cosa: `${nomeEl(e)} is far from the conductor's axis and does not face the podium`, misura: `${r1(dev)}° away from the podium`, atteso: `within ${S("c05_laterali_gradi")}° of the podium`, rimedio: `rotate ${e.id} to rot=${rot}`, proposta: [{ id: e.id, rot }] });
      }
    }
  }

  // C06 · direttore (soglie L4-0 § 4.1, mai un errore). Lo scarto dal baricentro è LATERALE (la componente perpendicolare alla bisettrice: con l'ensemble dritto è |x|)
  const dirC06 = els.find((e) => e.tipo === "direttore") ?? dir;   // con direttore e podio disegnati conta il direttore: la sua rotazione è quella che serve
  if (dirC06 && mus.filter((e) => e.tipo !== "direttore").length >= S("c06_insieme_min")) {
    const dir = dirC06;
    const ens = mus.filter((e) => e.tipo !== "direttore");
    const g = bisettrice(dir.x, dir.y, ens.map((o): Vec => [o.x, o.y]));
    const f = guarda(dir), bis = g ? deg(Math.atan2(g[1], g[0])) : null;
    const dAng = f != null && bis != null ? angDiff(f, bis) : null;
    const bordo = D - dir.y;
    const base = archi.length ? archi : ens;   // senza archi, il baricentro è quello di tutti gli esecutori
    const ba = baricentro(base), perp: Vec = g ? [-g[1], g[0]] : [-1, 0];
    const lat = (ba.x - dir.x) * perp[0] + (ba.y - dir.y) * perp[1];   // con signo
    const prop: Proposta = { id: dir.id };
    const motivi: string[] = [], rimedi: string[] = [];
    let grave = false;
    if (dAng != null && dAng > S("c06_nota_gradi")) {
      const rot = rotVerso(dir, g![0], g![1]);
      prop.rot = rot; motivi.push(`facing ${r1(dAng)}° away from the centre of the ensemble`); rimedi.push(`rot=${rot}`);
      if (dAng > S("c06_avviso_gradi")) grave = true;
    }
    if (bordo < S("c06_bordo_min_cm") || bordo > S("c06_bordo_max_cm")) {
      const ny = r1(D - S("c06_bordo_ideale_cm")); prop.y = ny; motivi.push(`${cm(bordo)} from the stage edge`); rimedi.push(`y=${ny}`);
    }
    if (Math.abs(lat) > S("c06_scarto_nota_cm")) {
      const nx = r1(dir.x + lat * perp[0]), ny = r1(dir.y + lat * perp[1]);
      prop.x = nx; let r = `x=${nx}`;
      if (Math.abs(perp[1]) > 0.01 && prop.y == null) { prop.y = ny; r += `, y=${ny}`; }   // ensemble girato: lo spostamento laterale ha anche una parte in y
      motivi.push(`${cm(Math.abs(lat))} sideways from the strings' centre of mass`); rimedi.push(r);
      if (Math.abs(lat) > S("c06_scarto_avviso_cm")) grave = true;
    }
    if (motivi.length) {
      (grave ? out.avvisi : out.note).push({
        id: "C06", elementi: [dir.id], cosa: `conductor ${dir.id} is not in the right place`, misura: motivi.join("; "),
        atteso: `facing the centre of the ensemble (within ${S("c06_nota_gradi")}°), ${S("c06_bordo_min_cm")} to ${S("c06_bordo_max_cm")} cm from the edge, within ${S("c06_scarto_nota_cm")} cm sideways of the strings' centre of mass`,
        rimedio: rimedi.length ? `move ${dir.id} to ${rimedi.join(", ")}` : undefined, proposta: rimedi.length ? [prop] : undefined,
      });
    }
  }

  // C07 · archi a file concentriche attorno al direttore: come il motore dell'app (STR_KB). Solo con un ensemble vero (≥ 8, come C06): il quartetto non è un ventaglio sul direttore.
  if (dirC06 && archi.length && mus.filter((e) => e.tipo !== "direttore").length >= S("c06_insieme_min")) {
    const dir = dirC06;
    const raggi = S("c07_raggi_cm") as readonly number[];
    const riga = (k: number) => k < raggi.length ? raggi[k] : raggi[raggi.length - 1] + S("c07_passo_cm") * (k - raggi.length + 1);
    // una riga per ogni raggio fino al più lontano degli archi (la quarta fila sta a 695, non a 535)
    const maxR = Math.max(...archi.map((e) => dist(e, dir)));
    const righe: number[] = []; for (let k = 0; riga(k) - S("c07_tolleranza_dentro_cm") <= maxR + S("c07_tolleranza_fuori_cm"); k++) righe.push(riga(k));
    const ingombranti = fg02(perf);
    for (const e of archi) {
      if (CONTRABBASSI.has(e.tipo)) continue;   // i contrabbassi stanno nella fila più esterna (cbUltimo), non su un raggio
      const r = dist(e, dir);
      // l'app spinge in fuori chi tocca: tolleranza ASIMMETRICA (−15 verso il direttore, +80 in fuori)
      if (righe.some((v) => r >= v - S("c07_tolleranza_dentro_cm") && r <= v + S("c07_tolleranza_fuori_cm"))) continue;
      const best = righe.reduce((b, v) => (Math.abs(r - v) < Math.abs(r - b) ? v : b));
      const k = r > 0 ? best / r : 1, nx = r1(dir.x + (e.x - dir.x) * k), ny = r1(dir.y + (e.y - dir.y) * k);
      // il rimedio radiale si propone solo se non crea una sovrapposizione né un'uscita dal palco: altrimenti si sposta la fila intera
      const dopo: E = { ...e, x: nx, y: ny };
      const tocca = ingombranti.some((o) => o !== e && (compenetra(dopo, o)?.pen ?? 0) >= S("c02_errore_cm"));
      const fuori = palcoDefinito && !blocchi.some((b) => nx >= b.x && nx <= b.x + b.w && ny >= b.y && ny <= b.y + b.d);
      const base = {
        id: "C07", elementi: [e.id], cosa: `${nomeEl(e)} is not on a concentric row around the conductor`, misura: `${cm(r)} from the conductor`,
        atteso: `${righe.join("/")} cm (−${S("c07_tolleranza_dentro_cm")}/+${S("c07_tolleranza_fuori_cm")})`,
      };
      out.avvisi.push(tocca || fuori
        ? { ...base, rimedio: `move the whole row, not the single seat: ${e.id} is ${cm(r)} from the conductor and the nearest row is at ${best} cm, but moving it there hits a neighbour or leaves the stage` }
        : { ...base, rimedio: `move ${e.id} to x=${nx}, y=${ny}: it is now ${cm(r)} from the conductor, on the nearest row it must be ${best} cm away`, proposta: [{ id: e.id, x: nx, y: ny }] });
    }
  }

  // C08 · conteggi uguali alla richiesta
  if (ing.atteso) {
    for (const [k, v] of Object.entries(ing.atteso)) {
      if (!fin(v) || !(k in conti)) continue;
      if (conti[k] !== v) out.errori.push({ id: "C08", elementi: [], cosa: `the count of ${k} is not the one requested`, misura: `${conti[k]}`, atteso: `${v}` });
    }
  }

  // C09 · le sedute (NOTA: «in piedi» è una scelta legittima, il corista nasce in piedi). Si dice solo quando un tipo che nasce seduto è dichiarato in piedi senza una seduta vicina, e per il percussionista senza sgabello (KB musicisti.sedute.ogni-musicista)
  {
    const sedute = els.filter((e) => G.sedie.has(e.tipo) || G.sgabelli.has(e.tipo) || e.tipo === "panchetta");
    const senzaSeduta = (e: E) => !sedute.some((s) => dist(s, e) <= S("c09_vicino_cm"));
    for (const e of mus) {
      if (e.inPiedi && CATALOGO[e.tipo]?.serie?.sedia === true && senzaSeduta(e)) out.note.push({ id: "C09", elementi: [e.id], cosa: `${nomeEl(e)} is declared standing, with no seat nearby`, atteso: "chair switched on for the element, or a chair nearby; if the player stands, that is a choice to state" });
      else if (e.tipo === "percussioni" && e.sgabelloDichiarato === false && e.parts.mus !== false && senzaSeduta(e)) out.note.push({ id: "C09", elementi: [e.id], cosa: `${nomeEl(e)} has no stool`, atteso: "the percussionist always has a stool (parti: stool)" });
    }
  }

  // C10 · leggii orfani (il leggio del direttore sta per conto suo)
  {
    for (const l of els.filter((e) => e.tipo === "leggio" || e.tipo === "leggiotablet")) {
      const vicino = mus.some((m) => dist(m, l) <= S("c10_leggio_cm")) || (dir && dist(dir, l) <= S("c10_leggio_cm"));
      if (!vicino) out.avvisi.push({ id: "C10", elementi: [l.id], cosa: `music stand ${l.id} is not near any musician`, atteso: `within ${S("c10_leggio_cm")} cm of the player` });
    }
  }

  // C11 · microfoni alti (giraffa, asta gigante): distanza dall'esecutore più vicino (L4-0 § 4.2). 40-110 cm a posto, 110-150 nota, oltre 150 avviso. NIENTE puntamento
  // (la rotazione non dice dove punta la capsula) e le aste normali (`astamic`) restano fuori: possono riprendere un amplificatore, un coro o un insieme.
  {
    const gradoni = els.filter((e) => e.tipo === "pedanacoro");   // un coro può essere disegnato solo dai gradoni
    const distGradone = (m: E, p: E) => { const [lx, ly] = aLocale(p, m.x, m.y); return Math.hypot(Math.max(0, Math.abs(lx) - p.w / 2), Math.max(0, Math.abs(ly) - p.d / 2)); };
    for (const m of els.filter((e) => G.micAlti.has(e.tipo))) {
      const dMus = mus.length ? Math.min(...mus.map((s) => distanzaSorgente(m, s))) : Infinity;
      const dGr = gradoni.length ? Math.min(...gradoni.map((p) => distGradone(m, p))) : Infinity;
      const d = Math.min(dMus, dGr);
      if (!Number.isFinite(d)) continue;
      const n = dMus <= dGr ? piuVicino(m, mus) : null;
      if (d > S("c11_avviso_cm")) out.avvisi.push({ id: "C11", elementi: n ? [m.id, n.id] : [m.id], cosa: `${nomeEl(m)} has no source nearby`, misura: `${cm(d)} from the nearest`, atteso: `within ${S("c11_max_cm")} cm (beyond ${S("c11_avviso_cm")} cm the microphone has no source)` });
      else if (d > S("c11_max_cm")) out.note.push({ id: "C11", elementi: n ? [m.id, n.id] : [m.id], cosa: `${nomeEl(m)} is a little far from its source`, misura: `${cm(d)} from the nearest`, atteso: `${S("c11_min_cm")}-${S("c11_max_cm")} cm` });
    }
  }

  // C12 · coppia stereo / ambientale: NOTA (la regola non è ancora approvata). Con un direttore tace (la coppia resta a 125 cm dal podio, L4-0 § 1).
  if (mus.length && !els.some((e) => e.tipo === "direttore")) {
    const b = baricentro(mus);
    for (const c of els.filter((e) => e.tipo === "coppiast")) {
      const d = dist(c, b), lx = Math.abs(c.x - b.x), f = guarda(c), dev = f != null ? angDiff(f, verso(c, b)) : 0;
      if (d >= S("c12_min_cm") && d <= S("c12_max_cm") && lx <= S("c12_asse_cm") && dev <= S("c12_gradi")) continue;
      // SEMPRE davanti ai musicisti (verso il pubblico), mai dietro, e dentro il palco: y limitata a D − metà profondità; se davanti non resta la fascia minima, si chiede
      const mezza = (c.t.d ?? 38) / 2, ymax = palcoDefinito ? D - mezza : Infinity;
      const nx = r1(b.x), ny = r1(Math.min(b.y + S("c12_ideale_cm"), ymax));
      const entra = ny - b.y >= S("c12_min_cm");
      // il posto giusto davanti all'insieme è occupato da chi canta: spostarla lì la metterebbe addosso alla voce
      const inBraccio = els.find((e) => e.t.voce && !!compenetra({ ...c, x: nx, y: ny, rot: 0 }, e));
      const motivi = [d < S("c12_min_cm") || d > S("c12_max_cm") ? `${cm(d)} from the centre of the musicians` : "", lx > S("c12_asse_cm") ? `${cm(lx)} off the axis` : "", dev > S("c12_gradi") ? `facing ${r1(dev)}° away from the centre` : ""].filter(Boolean);
      const rot = entra ? rotVerso(c, b.x - nx, b.y - ny) : 0;
      out.note.push({
        id: "C12", elementi: [c.id], cosa: `stereo pair ${c.id} is outside the indicated range (rule not yet approved)`, misura: motivi.join("; "),
        atteso: `${S("c12_min_cm")}-${S("c12_max_cm")} cm from the centre of the musicians, within ${S("c12_asse_cm")} cm of the axis, facing the centre`,
        ...(inBraccio
          ? { rimedio: `${inBraccio.id} (${inBraccio.tipo}) stands where the pair would go: leave ${c.id} out, unless the user is recording` }
          : entra
          ? { rimedio: `move ${c.id} to x=${nx}, y=${ny}, rot=${rot} (in front of the musicians): it is now ${cm(d)} from the centre of the musicians, the range is ${S("c12_min_cm")}-${S("c12_max_cm")} cm`, proposta: [{ id: c.id, x: nx, y: ny, rot }] }
          : { rimedio: `narrow stage: only ${cm(Math.max(0, ymax - b.y))} remain in front of the musicians and the range needs at least ${S("c12_min_cm")} cm. The pair is not placed behind them: ask whether to move the musicians upstage or accept the pair closer` }),
      });
    }
  }

  // C13 · DI box vicine alla sorgente
  for (const di of els.filter((e) => G.di.has(e.tipo))) {
    const n = piuVicino(di, mus);
    if (n && dist(di, n) > S("c13_cm")) out.avvisi.push({ id: "C13", elementi: [di.id, n.id], cosa: `DI box ${di.id} is far from its source`, misura: `${cm(dist(di, n))} from ${n.id}`, atteso: `within ${S("c13_cm")} cm` });
  }

  // C14 · spie e in-ear
  {
    // ascolta anche il direttore (o il podio); `iemant` è il rack TX dell'in-ear (sta in regia monitor) e `hearback` il personal mixer (sta fra due leggii): non hanno la distanza di una spia
    const ascoltatori = [...mus, ...els.filter((e) => e.tipo === "direttore" || e.tipo === "podio")];
    for (const s of els.filter((e) => e.tipo === "wedge" || (G.inEar.has(e.tipo) && e.tipo !== "iemant"))) {   // side fill e drum fill suonano da lontano di proposito: nessun controllo
      let n = piuVicino(s, ascoltatori);
      if (s.tipo === "hearback") {
        if (n && dist(s, n) > S("c14_hearback_cm")) out.note.push({ id: "C14", elementi: [s.id, n.id], cosa: `${nomeEl(s)} is far from the musician`, misura: `${cm(dist(s, n))} from ${n.id}`, atteso: `within ${S("c14_hearback_cm")} cm` });
        continue;
      }
      if (!n || dist(s, n) > S("c14_ascoltatore_cm")) { out.avvisi.push({ id: "C14", elementi: [s.id], cosa: `${nomeEl(s)} has nobody nearby to listen to it`, atteso: `a musician within ${S("c14_ascoltatore_cm")} cm` }); continue; }
      if (s.tipo === "wedge" && spiaCondivisa(s, mus)) continue;   // R2 · una spia sola per due musicisti affiancati, puntata al loro punto medio: giusta
      if (s.tipo === "wedge") n = destinatarioSpia(s, ascoltatori) ?? n;   // T6 · chi ascolta: il nominato, poi chi sta davanti alla spia, poi il più vicino
      const d = dist(s, n);
      if (G.inEar.has(s.tipo)) {
        if (d > S("c14_iem_cm")) out.avvisi.push({ id: "C14", elementi: [s.id, n.id], cosa: `${nomeEl(s)} is far from the musician`, misura: `${cm(d)} from ${n.id}`, atteso: `within ${S("c14_iem_cm")} cm` });
        continue;
      }
      const f = guarda(s), dev = f != null ? angDiff(f, verso(s, n)) : 0;
      const motivi: string[] = [], rimedi: string[] = [];
      const prop: Proposta = { id: s.id };
      let nx = s.x, ny = s.y;
      if (d < S("c14_min_cm") || d > S("c14_max_cm")) {
        const k = S("c14_ideale_cm") / (d || 1);
        nx = r1(n.x + (s.x - n.x) * k); ny = r1(n.y + (s.y - n.y) * k);
        prop.x = nx; prop.y = ny; motivi.push(`${cm(d)} from ${n.id}`); rimedi.push(`x=${nx}, y=${ny}`);
      }
      const rotNuova = rotVerso(s, n.x - nx, n.y - ny);
      if (dev > S("c14_gradi") + S("arrotonda_gradi") / 2) { prop.rot = rotNuova; motivi.push(`aimed ${r1(dev)}° away from the listener`); rimedi.push(`rot=${rotNuova}`); }
      else if (prop.x != null) { prop.rot = rotNuova; rimedi.push(`rot=${rotNuova}`); }
      if (motivi.length) out.avvisi.push({
        id: "C14", elementi: [s.id, n.id], cosa: `wedge ${s.id} is not well placed for ${n.id}`, misura: motivi.join("; "),
        atteso: `${S("c14_min_cm")}-${S("c14_max_cm")} cm from the listener, aimed within ${S("c14_gradi")}°`,
        rimedio: `move ${s.id} to ${rimedi.join(", ")}`, proposta: [prop],
      });
    }
  }

  // C15 · ogni ascolto ha il destinatario nell'etichetta (nota)
  {
    for (const s of els.filter((e) => G.spie.has(e.tipo) || (G.inEar.has(e.tipo) && e.tipo !== "iemant"))) {
      const c = CATALOGO[s.tipo];
      const base = (c?.numerato ?? c?.etichetta ?? "").toLowerCase();
      const et = s.etichetta.toLowerCase();
      if (!et || (base && new RegExp("^" + base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "( [0-9]+)?$").test(et))) {
        out.note.push({ id: "C15", elementi: [s.id], cosa: `${nomeEl(s)} does not say who it is for`, atteso: "the listener in the label (for example \"Wedge singer\")" });
      }
    }
  }

  // C16 · band: la voce sta a ≥ 0,75 m dal bordo (1,0 m con gli in-ear, 1,5 m con la spia davanti, 1,0 m con spia e orchestra), come la KB
  if (els.some((e) => G.band.has(e.tipo))) {
    const conOrchestra = els.some((e) => e.tipo === "direttore" || e.tipo === "podio") && sum(mus.filter((e) => e.t.cat === "Orchestra" && e.tipo !== "direttore" && e.tipo !== "podio"), (e) => e.persone) >= S("c16_orchestra_min");
    for (const v of els.filter((e) => e.tipo === "cantante")) {
      const bordo = D - v.y, conSpia = els.some((s) => s.tipo === "wedge" && s.y > v.y && Math.abs(s.x - v.x) <= 80 && s.y - v.y <= 160);
      // T8 · soglie della decisione E2: spia davanti 150 cm; con un in-ear o personal mixer vicino 100 cm; altrimenti il limite basso della KB (75 cm)
      const conIem = els.some((s) => (s.tipo === "iem" || s.tipo === "hearback" || s.tipo === "cuffie") && dist(s, v) <= S("c16_iem_vicino_cm"));
      // R3 · con orchestra e direttore la spia davanti chiede 100 cm, non 150 (la decisione E2 resta per le band senza orchestra)
      const min = conSpia ? (conOrchestra ? S("c16_voce_spia_orchestra_cm") : S("c16_voce_spia_cm")) : conIem ? S("c16_voce_iem_cm") : S("c16_voce_cm");
      if (bordo >= min) continue;
      const ny = r1(D - min);
      out.avvisi.push({ id: "C16", elementi: [v.id], cosa: `${nomeEl(v)} is too close to the stage edge`, misura: `${cm(bordo)} from the edge`, atteso: `at least ${min} cm${conSpia ? " (with a wedge in front)" : ""}`, rimedio: `move ${v.id} to y=${ny}`, proposta: [{ id: v.id, y: ny }] });
    }
  }

  // C17 · pedane (nota): UNA sola per progetto (D4 della rilettura #367), con gli id delle pedane interessate
  {
    const veri = pedane.filter((p) => !(Math.max(p.w, p.d) <= S("c17_gradino_cm")[0] && Math.min(p.w, p.d) <= S("c17_gradino_cm")[1]));
    const scale = els.filter((e) => G.scale.has(e.tipo));
    const senzaH: string[] = [], senzaScale: string[] = [];
    for (const p of veri) {
      if (p.h == null) { if (ing.conAltezze !== false) senzaH.push(p.id); }
      else if (p.h >= S("c17_alta_cm") && !scale.some((s) => dist(s, p) <= Math.max(p.w, p.d) / 2 + S("c17_scala_cm"))) senzaScale.push(p.id);
    }
    const parti: string[] = [];
    if (senzaH.length) parti.push(`${senzaH.length} ${senzaH.length === 1 ? "riser" : "risers"} with no declared height (${senzaH.slice(0, 5).join(", ")}${senzaH.length > 5 ? "…" : ""})`);
    if (senzaScale.length) parti.push(`${senzaScale.length} tall ${senzaScale.length === 1 ? "riser" : "risers"} with no stairs nearby (${senzaScale.slice(0, 5).join(", ")}${senzaScale.length > 5 ? "…" : ""}): guard rail and stairs to be checked`);
    if (parti.length) out.note.push({ id: "C17", elementi: [...senzaH, ...senzaScale].slice(0, 10), cosa: parti.join("; "), atteso: "heights in centimetres, stairs and guard rail checked with the crew who builds the stage" });
  }

  // C18 · percorsi (nota)
  if (els.some((e) => G.tavoli.has(e.tipo)) && !els.some((e) => e.tipo === "forma")) {
    out.note.push({ id: "C18", elementi: [], cosa: "there are tables or audience near the stage and no walkway drawn: routes TO BE CHECKED" });
  }

  // C19 · default non approvati usati (nota, mai errore)
  for (const t of ing.defaultDichiarati ?? []) out.note.push({ id: "C19", elementi: [], cosa: `declared default: ${String(t).slice(0, 160)}` });

  // C20 · etichette: nessuna PERSONA senza nome, nessun doppione (i pezzi di un kit, gli accessori e la batteria, che nasce con l'etichetta vuota, non sono persone)
  {
    const visti = new Map<string, E>();
    for (const m of mus.filter((e) => e.t.persona)) {
      if (!m.etichetta) { out.avvisi.push({ id: "C20", elementi: [m.id], cosa: `${nomeEl(m)} has no name`, atteso: "a label for every musician" }); continue; }
      const k = m.etichetta.toLowerCase(), g = visti.get(k);
      if (g) out.avvisi.push({ id: "C20", elementi: [g.id, m.id], cosa: `${g.id} and ${m.id} have the same label`, atteso: "a different name for every musician" });
      else visti.set(k, m);
    }
  }

  // C21 · funzioni avanzate chiuse (errore solo per il profilo «proprietario»)
  if (ing.avanzate) {
    const aperte = (["cab", "elec", "mond"] as const).filter((k) => ing.avanzate![k] === true);
    if (aperte.length) (ing.profilo === "proprietario" ? out.errori : out.note).push({ id: "C21", elementi: [], cosa: "advanced features are switched on", misura: aperte.join(", "), atteso: "all switched off" });
  }

  // C23 · viole, violoncelli e contrabbassi a due: il numero 1 dalla parte del pubblico (KB musicisti.archi.numerazione-viole-celli-bassi, Simone 27/12/2026): «2-1» a destra del
  // direttore (rot 1-179), «1-2» a sinistra (rot 181-359); di fronte i due posti sono pari. Nota, mai errore: i progetti di prima restano validi. Una sola per progetto
  {
    const conDir = els.some((e) => e.tipo === "direttore" || e.tipo === "podio");
    const storte = conDir ? els.filter((e) => {
      const m = (e.tipo === "violapost" || e.tipo === "violoncello" || e.tipo === "contrabbasso") && e.doppia ? /(\d+)\s*[-\u2013]\s*(\d+)$/.exec(e.etichetta) : null;
      const r = ((e.rot % 360) + 360) % 360, passo = m ? Number(m[2]) - Number(m[1]) : 0;
      return r !== 0 && r !== 180 && passo === (r < 180 ? 1 : -1);
    }) : [];
    if (storte.length) out.note.push({
      id: "C23", elementi: storte.slice(0, 10).map((e) => e.id), cosa: `${storte.length} shared ${storte.length === 1 ? "stand" : "stands"} of violas, cellos or double basses with player 1 away from the audience`,
      atteso: "the lower number sits on the audience side: 2-1 (4-3…) on the conductor's right, 1-2 (3-4…) on the left", rimedio: "swap the two numbers in the label, e.g. \"Viola 2-1\" on the right, \"Viola 1-2\" on the left",
    });
  }

  // C22 · densità (nota)
  {
    const gente = sum(mus.filter((e) => e.tipo !== "direttore"), (e) => e.persone);   // persone, non elementi: una postazione doppia sono due
    if (gente >= S("c22_insieme_min") && W > 0 && D > 0) {
      const m2 = (W * D) / 1e4 / gente;
      conti.m2_per_musicista = Math.round(m2 * 100) / 100;
      if (m2 < S("c22_m2")) out.note.push({ id: "C22", elementi: [], cosa: "stage is tight for this line-up (rule not yet approved)", misura: `${m2.toFixed(1)} m² per musician`, atteso: `at least ${S("c22_m2")} m²` });
    }
  }

  // I RIMEDI SONO LOCALI (rilettura #367, C8 e D2): una proposta si tiene solo se, applicata, non crea una sovrapposizione grave né un'uscita dal palco che prima non c'erano.
  // Altrimenti si toglie la proposta e si dice che serve riorganizzare la zona, non spostare un elemento.
  {
    const perId = new Map(els.map((e) => [e.id, e]));
    const inFg = new Set(fg.map((e) => e.id));
    const perfId = new Set(perf.map((q) => q.id));
    const fuori = (e: E) => palcoDefinito && perfId.has(e.id) && e.tipo !== "miczone" && (() => {
      const ang = angoli(e), tol = S("c03_tolleranza_cm");
      const lx = Math.min(...ang.map((p) => p[0])), hx = Math.max(...ang.map((p) => p[0])), ly = Math.min(...ang.map((p) => p[1])), hy = Math.max(...ang.map((p) => p[1]));
      const sporge = Math.max(Math.min(...blocchi.map((b) => b.x)) - lx, hx - Math.max(...blocchi.map((b) => b.x + b.w)), Math.min(...blocchi.map((b) => b.y)) - ly, hy - Math.max(...blocchi.map((b) => b.y + b.d)));
      return !(blocchi.some((b) => e.x >= b.x - tol && e.x <= b.x + b.w + tol && e.y >= b.y - tol && e.y <= b.y + b.d + tol) && sporge <= tol);
    })();
    const creaProblemi = (prop: Proposta[]): boolean => {
      const nuovi = new Map<string, E>();
      for (const p of prop) { const e = perId.get(p.id); if (e) nuovi.set(p.id, { ...e, x: p.x ?? e.x, y: p.y ?? e.y, rot: p.rot != null ? norm360(p.rot) : e.rot }); }
      for (const [id, nuovo] of nuovi) {
        const vecchio = perId.get(id)!;
        if (fuori(nuovo) && !fuori(vecchio)) return true;
        if (!inFg.has(id)) continue;
        for (const o of fg) {
          if (o.id === id) continue;
          const oN = nuovi.get(o.id) ?? o;
          const dopo = sovrapposizione(nuovo, oN);
          if (dopo?.grave && !sovrapposizione(vecchio, o)?.grave) return true;
        }
      }
      return false;
    };
    for (const t of [...out.errori, ...out.avvisi, ...out.note]) {
      if (!t.proposta || !creaProblemi(t.proposta)) continue;
      t.rimedio = `moving ${t.proposta.map((p) => p.id).join(", ")} alone is not enough: ${t.rimedio ? `"${t.rimedio.split(":")[0]}" ` : "the move "}would hit a neighbour or leave the stage. The area needs reorganising (for example move the whole row)`;
      delete t.proposta;
    }
  }

  // C24 · un nome illeggibile sul foglio: stampato sopra un altro nome, o coperto dal disegno di un altro (avviso: è la leggibilità, non la disposizione).
  // Il rimedio si PROVA: ai rimedi delle altre regole si aggiunge lo spostamento più corto che libera il nome, e si rifà tutto il controllo; si propone solo se gli avvisi calano e gli errori non crescono.
  {
    const scontri = scontriNomi(els);
    const frase = (t: Scontro): Trovato => t.nomi
      ? { id: "C24", elementi: [t.a.id, t.b.id], cosa: `the names of ${t.a.id} and ${t.b.id} are printed over each other`, misura: `overlap ${cm(t.misura)}`, atteso: "every name readable on the sheet" }
      : { id: "C24", elementi: [t.a.id, t.b.id], cosa: `the name of ${t.a.id} is printed over the drawing of ${t.b.id}`, misura: `${Math.round(t.misura * 100)}% of the name covered`, atteso: "every name readable on the sheet" };
    const trovati = scontri.map(frase);
    // i rimedi si cercano solo per gli avvisi che escono (quelli oltre `trovati_max` si contano e basta), e finché c'è lavoro da spendere: un coro di 200 nomi non deve
    // superare il tempo di CPU della funzione (rilettura #612, D1)
    const primaDi = out.avvisi.length + (ing.modo === "esistente" ? out.errori.filter((e) => GEOMETRICHE.has(e.id)).length : 0);
    const quanti = Math.min(scontri.length, Math.max(0, S("trovati_max") - primaDi));
    if (quanti && !ing.prova) {
      const items = elementiLetti.map((e) => ({ ...e })), altri = new Set<string>();
      const metti = (L: ElDoc[], p: Proposta) => L.map((e) => e.id === p.id ? { ...e, ...(p.x != null ? { x: p.x } : {}), ...(p.y != null ? { y: p.y } : {}), ...(p.rot != null ? { rot: p.rot } : {}) } : e);
      let base = items;
      for (const t of [...out.errori, ...out.avvisi]) for (const p of t.proposta ?? []) if (!altri.has(p.id)) { altri.add(p.id); base = metti(base, p); }
      const n = els.length, max = S("c24_lavoro");
      let lavoro = 0, prove = 0, posizioni = 0;
      const esito = (L: ElDoc[]) => { lavoro += n * n / 2; return controlla({ ...ing, items: L, prova: true, spesa: undefined }).conti; };
      let conto = esito(base);
      const nMus = (e: E) => (e.mus ? 1 : 0);
      for (let k = 0; k < quanti; k++) {
        if (lavoro + n > max || prove >= S("c24_prove")) {
          trovati[k].rimedio = `leave more room between ${scontri[k].a.id} and ${scontri[k].b.id}, or shorten the name (no exact move computed: too many names overlap)`;
          continue;
        }
        const ora = normalizza(base).els, A = ora.find((e) => e.id === scontri[k].a.id), B = ora.find((e) => e.id === scontri[k].b.id), t = trovati[k];
        if (!A || !B) continue;
        if (!scontriNomi([A, B]).length) { t.rimedio = "the other fixes in this answer, applied together, also free this name"; continue; }
        let scelta: Proposta | null = null, quanto = 0;
        // si muove prima chi non suona (spia, microfono), poi i musicisti
        for (const m of [B, A].sort((p, q) => nMus(p) - nMus(q))) {
          const ascolta = m.tipo === "wedge" ? destinatarioSpia(m, ora.filter((e) => e.mus || e.tipo === "direttore" || e.tipo === "podio")) : null;
          const disegni = ora.filter((e) => e !== m && siDisegna(e)), vicino = piuVicino(m, ora.filter((e) => e.mus && e !== m));
          const fuori = (e: E) => { const n = palcoDefinito ? riquadroNome(e) : null; return !!n && [[-1, -1], [1, -1], [1, 1], [-1, 1]].some(([i, j]) => { const [px, py] = daLocale(n, i * n.w / 2, j * n.d / 2); return px < 0 || py < 0 || px > W || py > D; }); };
          // prima un posto dove il nome resta del tutto libero e dentro il palco; se non c'è, uno sotto la soglia dell'avviso
          for (const pulito of [true, false]) {
          let provati = 0;
          cerca: for (let passo = 5; passo <= S("c24_cerca_cm"); passo += 5) for (const g of [90, 0, 180, 270, 45, 135, 225, 315]) {
            if (lavoro + n > max) break cerca;
            lavoro += n;
            const x = r1(m.x + Math.cos(rad(g)) * passo), y = r1(m.y + Math.sin(rad(g)) * passo);
            posizioni++;
            const nuovo: E = { ...m, x, y };
            if (ascolta) nuovo.rot = rotVerso(nuovo, ascolta.x - x, ascolta.y - y);
            if (scontriNomi([...ora.filter((e) => e !== m), nuovo], nuovo, pulito).length || (pulito && fuori(nuovo) && !fuori(m))) continue;
            // né disegno sopra disegno (C02 non guarda spie e microfoni alti), né microfono portato via dalla sua sorgente
            if (disegni.some((e) => (compenetra(nuovo, e)?.pen ?? 0) > Math.max(S("c02_avviso_cm"), compenetra(m, e)?.pen ?? 0))) continue;
            if (G.mic.has(m.tipo) && vicino && distanzaSorgente(nuovo, vicino) > Math.max(S("c11_max_cm"), distanzaSorgente(m, vicino))) continue;
            if (prove >= S("c24_prove") || provati >= 4 || lavoro + n * n / 2 > max) break cerca;
            prove++; provati++;
            const p: Proposta = { id: m.id, x, y, ...(nuovo.rot !== m.rot || altri.has(m.id) ? { rot: nuovo.rot } : {}) }, c = esito(metti(base, p));
            if (c.errori > conto.errori || c.avvisi >= conto.avvisi) continue;
            scelta = p; quanto = passo; conto = c; base = metti(base, p); break cerca;
          }
          if (scelta) break;
          }
          if (scelta) break;
        }
        const corto = t.cosa.startsWith("the names") ? ", or give one of them a shorter label" : "";
        t.rimedio = scelta
          ? `move ${scelta.id} to x=${scelta.x}, y=${scelta.y}${scelta.rot != null ? `, rot=${scelta.rot}` : ""} (${cm(quanto)})${altri.has(scelta.id) ? ", instead of its other fix in this answer" : ""}${corto}`
          : `no short move of one element frees it: leave more room between ${A.id} and ${B.id}${corto}`;
        if (scelta) t.proposta = [scelta];
      }
      if (ing.spesa) { ing.spesa.confronti = lavoro; ing.spesa.prove = prove; ing.spesa.posizioni = posizioni; }
    }
    out.avvisi.push(...trovati);
  }

  // progetto già dell'utente: le regole geometriche diventano avvisi (vedi `modo`)
  if (ing.modo === "esistente") {
    const dec = out.errori.filter((e) => GEOMETRICHE.has(e.id));
    if (dec.length) { out.errori = out.errori.filter((e) => !GEOMETRICHE.has(e.id)); out.avvisi.unshift(...dec); }
  }

  if (ing.solo) { const ids = new Set(ing.solo); for (const k of ["errori", "avvisi", "note"] as const) out[k] = out[k].filter((t) => t.elementi.some((id) => ids.has(id))); }

  // B7 · note con la stessa regola e la stessa frase (a meno dell'id e dei numeri): UNA voce con tutti gli elementi e la misura riassunta (errori e avvisi restano uno per caso)
  out.note = raggruppaNote(out.note);

  // risposta, con il tetto per elenco
  const tetto = S("trovati_max");
  const omessi: Controllo["omessi"] = {};
  const taglia = (k: "errori" | "avvisi" | "note") => { if (out[k].length > tetto) { omessi[k] = out[k].length - tetto; out[k] = out[k].slice(0, tetto); } };
  const nErr = out.errori.length, nAvv = out.avvisi.length;
  taglia("errori"); taglia("avvisi"); taglia("note");
  conti.errori = nErr; conti.avvisi = nAvv;
  return {
    voto: nErr ? "problemi" : nAvv ? "da_rivedere" : "ok",
    errori: out.errori, avvisi: out.avvisi, note: out.note, conti, versione_regole: VERSIONE_REGOLE,
    ...(Object.keys(omessi).length ? { omessi } : {}),
  };
}

/** I soli errori di FORMATO (C01): quelli per cui `crea_progetto` rifiuta anche con il rigore di serie. */
export const soloFormato = (c: Controllo) => c.errori.filter((e) => e.id === "C01");

/** B7: raggruppa le note per cui `id` e frase sono uguali a meno dell'id dell'elemento e dei numeri (solo C03 e C15, una per elemento).
 *  La voce unita ha `elementi` con tutti gli id; con ≥ 2 elementi la frase comincia con «N elements:» e la misura è l'intervallo («21-25 cm past the front edge»). */
export function raggruppaNote(note: Trovato[]): Trovato[] {
  const RAGGRUPPABILI = new Set(["C03", "C15"]);
  const forma = (t: Trovato) => t.cosa.replace(/^\S+ \([^)]*\) /, "").replace(/[0-9]+(\.[0-9]+)?/g, "#");
  const gruppi = new Map<string, Trovato[]>();
  const ordine: (Trovato | string)[] = [];
  for (const t of note) {
    if (!RAGGRUPPABILI.has(t.id) || t.elementi.length !== 1) { ordine.push(t); continue; }
    const k = t.id + "|" + forma(t);
    const g = gruppi.get(k);
    if (g) g.push(t); else { gruppi.set(k, [t]); ordine.push(k); }
  }
  return ordine.map((o) => {
    if (typeof o !== "string") return o;
    const g = gruppi.get(o)!;
    if (g.length === 1) return g[0];
    const numeri = g.map((t) => Number((t.misura ?? "").match(/[0-9]+(\.[0-9]+)?/)?.[0])).filter((n) => Number.isFinite(n));
    const lo = Math.min(...numeri), hi = Math.max(...numeri);
    const intervallo = numeri.length === g.length ? (lo === hi ? `${lo}` : `${lo}-${hi}`) : undefined;
    const resto = (g[0].misura ?? "").replace(/^[0-9.]+ cm ?/, "");
    const frase = forma(g[0]).replace("# cm", intervallo ? `${intervallo} cm` : "# cm");
    return { ...g[0], elementi: g.map((t) => t.elementi[0]), cosa: `${g.length} elements: ${frase}`, ...(intervallo && g[0].misura ? { misura: `${intervallo} cm${resto ? " " + resto : ""}` } : {}) };
  });
}

/** La sintesi che `crea_progetto` scrive nel documento (`state._controllo`): non si vede, serve a misurare quanto l'utente corregge. Solo codici e numeri. */
export function sintesiPerDocumento(c: Controllo): { versione_regole: string; errori: Record<string, number>; avvisi: Record<string, number> } {
  const conta = (L: Trovato[]) => L.reduce<Record<string, number>>((a, t) => { a[t.id] = (a[t.id] ?? 0) + 1; return a; }, {});
  return { versione_regole: c.versione_regole, errori: conta(c.errori), avvisi: conta(c.avvisi) };
}
