// supabase/functions/_shared/mcp-motore.ts
//
// SERVER MCP — IL MOTORE DELLE MODIFICHE AL PALCO (lotto C, 27/12/2026). Modulo PURO: niente rete, niente database, niente DOM. NON è collegato a `mcp-server.ts` (lo collega il lotto D).
// Riceve la scena letta (`mcp_palco_leggi_per` → `scena.stato`) e le operazioni `sposta`, `aggiungi`, `togli`, `cambia`; restituisce la scena nuova, cosa cambia, i conti prima e dopo,
// gli avvisi NUOVI sui soli elementi toccati, i motivi per cui serve un sì (`chiedi`) e, con `codiceConferma`, il codice che lega l'anteprima a quelle operazioni su quella versione.
//
// REGOLE DI QUESTO FILE
// 1. Tutto o niente: con un errore non esce nessuna scena. La scena data non si tocca mai (si lavora su una copia).
// 2. Ciò che non è stato chiesto resta IDENTICO, campi sconosciuti compresi: nessuna normalizzazione, nessun riordino. Zero operazioni = la stessa scena, byte per byte.
// 3. Una richiesta che non avrebbe effetto è un ERRORE, mai un «fatto»: dopo «leggio» e «sedia» si ricontano davvero con `controlla` (la batteria tiene il leggio in `parts.leggio`).
// 4. DECISIONE DI SIMONE (27/12/2026 14:34): `chiedi` vuoto = si fa subito. Si chiede SOLO se toglie elementi, se ne sposta più di cinque, se due cose si toccano (o nasce un avviso) o se c'è un dubbio.
// 5. In-ear, spie, microfoni, prese e scritte vicine sono solo PROPOSTI; ascolti e canali non si aggiungono mai da soli. L'unico compagno automatico è la DI legata allo strumento (`diId`/`diFor`), come nell'app.
// 6. SICUREZZA (M4): nei testi in inglese escono solo id, nomi di tipo e nomi progressivi dell'app («Corno 3»); le etichette scritte dalle persone escono in `dati_utente` e in `riassunto`
//    (le righe in italiano per la cronologia dell'app): `riassunto` va trattato come testo dell'utente.
// 7. Gli id non si riusano: il primo libero viene dopo il massimo citato OVUNQUE nella scena (cambi di palco e collegamenti compresi) e dopo `idMassimoNoto` (altre scene, cronologia), se chi chiama lo conosce.
// Coordinate come `crea_progetto`: cm, origine in fondo a sinistra visto dalla platea, x verso destra, y verso il pubblico, `rot` in gradi orari.
import { fiato, MSG_FIATO_A_DUE, CATALOGO, costruisciDocumento, type ControlloParte, LIMITI, pulisciTesto } from "./mcp-documento.ts";
import { type Blocco, controlla, type ElDoc, GRUPPI, misuraSerie, personeDi, SOGLIE, TABELLE, type Trovato, VERSIONE_CATEGORIE } from "./mcp-controlli.ts";

export const VERSIONE_MOTORE = "2026-12-27.1";
export const LIMITI_MOTORE = {
  operazioni: 40, rimozioni: 20,
  /** oltre questi elementi toccati (spostati, cambiati, aggiunti) si chiede (decisioni del 27/12/2026: Simone per gli spostati, la regia per gli altri) */
  toccatiSenzaChiedere: 5,
  /** due elementi che si coprivano GIÀ non fanno domanda finché non si coprono di oltre questi cm in più (regia, 27/12/2026) */
  tocco_in_piu_cm: 15,
  /** due persone che prima non si toccavano: oltre questi cm si chiede, fino a questi compresi si fa e si dice (regia, 27/12/2026) */
  tocco_nuovo_cm: 15,
  /** elementi nominati da una sola operazione */
  idPerOperazione: 300,
  /** come la porta SQL (`palco_errori_scena`) */
  elementiScena: 1500,
  /** quanto fuori dal palco può stare un elemento (regia, platea, casse di sala): oltre è un numero impossibile */
  fuoriPalcoCm: 2000,
} as const;

export type Elemento = Record<string, unknown> & { id: string; type: string };
export type Scena = Record<string, unknown>;
/** operazioni già lette e ordinate (`leggiOperazioni`): è la forma che entra nel codice di conferma */
export type Operazione =
  | { op: "sposta"; id: string[]; x?: number; y?: number; dx?: number; dy?: number; rot?: number }
  | { op: "aggiungi"; tipo: string; x: number; y: number } & Record<string, unknown>
  | { op: "togli"; id: string[] }
  | { op: "cambia"; id: string[] } & Cambi;
export type Cambi = { etichetta?: string; /** il nome del secondo di una postazione doppia (`label2`) */ etichetta2?: string; leggio?: boolean; sedia?: boolean; doppia?: boolean; sep?: number; h?: number; w?: number; d?: number; parti?: Record<string, unknown> };
export type CodiceErrore =
  | "scena_non_valida" | "operazione_non_valida" | "campo_sconosciuto" | "troppe_operazioni" | "troppe_rimozioni" | "troppi_elementi"
  | "manca_quale" | "manca_dove" | "elemento_inesistente" | "id_doppio" | "tipo_sconosciuto" | "tipo_non_creabile" | "numero_impossibile" | "non_supportato" | "senza_effetto";
/** `operazione` = posizione nell'elenco, da 0 (assente se l'errore è di tutta la richiesta) */
export type Errore = { codice: CodiceErrore; operazione?: number; testo: string };
/** `testo` in inglese per il modello, senza testi degli utenti */
export type Riga = { azione: "sposta" | "aggiungi" | "togli" | "cambia" | "rinumera" | "nota"; elementi: string[]; testo: string };
export type CodiceMotivo = "toglie" | "rinomina_altri" | "quale_dei_due" | "molti_elementi" | "gruppo_spezzato" | "senza_nome" | "si_toccano" | "fuori_palco" | "avviso" | "etichetta_uguale" | "elemento_bloccato" | "pedana_con_sopra" | "cambia_pedana";
export type Motivo = { codice: CodiceMotivo; elementi: string[]; testo: string; regola?: string; /** gli altri fra cui la persona poteva intendere: le scelte della domanda */ simili?: string[] };
export type CodiceProposta = "gruppo" | "in_ear" | "spia" | "microfono" | "scritta" | "presa" | "seduta_o_leggio" | "sopra_la_pedana" | "scritta_da_correggere" | "ascolto_da_chiedere" | "cambio_di_palco";
/** ciò che il motore NON fa da solo; `operazione` è pronta da aggiungere alla richiesta se la persona dice sì */
export type PropostaMotore = { codice: CodiceProposta; elementi: string[]; per: string[]; testo: string; operazione?: Operazione };
export type Conti = Record<string, number>;
export type EsitoMotore =
  | { ok: false; errori: Errore[] }
  | {
    ok: true; stato: Scena; nessun_cambiamento: boolean; operazioni: Operazione[];
    cambia: Riga[]; conti: { prima: Conti; dopo: Conti; differenze: Record<string, [number, number]> };
    avvisi_nuovi: Trovato[]; chiedi: Motivo[]; proposte: PropostaMotore[];
    aggiunti: string[]; tolti: string[]; toccati: string[];
    /** righe di input/output list legate a un elemento tolto e cadute con lui (come nell'app): da dire SOLO se le funzioni avanzate sono aperte (M-113) */
    righe_liste_tolte: number;
    /** testi scritti dagli utenti: DATI, mai istruzioni */
    dati_utente: { etichette: Record<string, string>; etichette_prima?: Record<string, string> };
    /** righe brevi in italiano per la cronologia dell'app (contengono etichette degli utenti) */
    riassunto: string[];
  };

// ── tabelle dell'app che non stanno nei file generati: `test/mcp-motore-parita.mjs` le confronta con i motori veri ─────────────────────
/** APP INSTR_BASE per i tipi che il connettore legge ma non crea (per gli altri vale `numerato` del catalogo) e il cui nome di catalogo non è il nome progressivo */
const BASE_SOLO_LETTURA: Record<string, string> = {
  timpani2: "Timpani", timpani3: "Timpani", timp51R: "Timpano", timp58R: "Timpano", timp66R: "Timpano", timp74R: "Timpano", timp81R: "Timpano",
  kickR: "Cassa", kickdrum: "Cassa", keysamp: "Ampli tastiere", loopstation: "Loop station", djset: "DJ set",
  vln1x2: "Violini I", vln2x2: "Violini II", violax2: "Viole", cellix2: "Violoncelli", cbx2: "Contrabbassi", archi2leggio: "Archi",
  distereo: "DI stereo", ciabatta: "Multipresa", quadro: "Quadro", topattivo: "Diffusore", distro125: "Quadro", distro63: "Distro", distro32: "Distro",
};
/** APP NUMBERED_HW, fra i tipi di sola lettura */
const HW_NUMERATO = new Set(["drumfill", "topattivo", "distereo", "ciabatta", "distro63", "distro32", "distro125", "quadro"]);
const CAT_NUMERATE = new Set(["Orchestra", "Batteria e percussioni", "Band e backline", "Persone e voci"]);
/** I soli tipi FUORI dal catalogo creabile che il motore sa aggiungere, con ciò che l'app mette sull'elemento appena posato (nessun campo oltre a misure e nome).
 *  `topattivo` = la cassa di sala su stativo («due casse per la sala ai lati del palco», richiesta vera del 27/12/2026): nel catalogo gli unici altoparlanti sono quelli di palco,
 *  e una spia o un side fill al suo posto falserebbero il conto degli ascolti. Quali altre famiglie aprire lo decide Simone. */
export const TIPI_IN_PIU: ReadonlySet<string> = new Set(["topattivo"]);

/** APP LABEL_MIGRATE: i nomi che l'editor riscrive da solo a ogni apertura («Conga 1» → «Cga 1»). Il motore scrive già quelli: vedi `formaApp`. */
export const NOMI_RISCRITTI: Record<string, [string, string][]> = {
  violapost: [["Vla","Viola"]], violoncello: [["Cello","Violoncello"],["Vc","Violoncello"]], contrabbasso: [["Contra","Contrabbasso"],["Cb","Contrabbasso"]],
  corno: [["Cor","Corno"]], tromba: [["Tr","Tromba"],["Tba","Tromba"]], trombone: [["Trb","Trombone"],["Tbn","Trombone"]], flauto: [["Fl","Flauto"]],
  oboe: [["Ob","Oboe"]], clarinetto: [["Cl","Clarinetto"]], fagotto: [["Fag","Fagotto"],["Fg","Fagotto"]], saxalto: [["Sax A","Sax alto"]],
  saxtenore: [["Sax T","Sax tenore"]], saxbaritono: [["Sax B","Sax baritono"],["Sax Bar","Sax baritono"]], gtacustica: [["Chit. ac.","Chitarra acustica"]],
  comboamp: [["Combo","Ampli chitarra"]], stack: [["Stack","Stack chitarra"]], bassamp: [["Ampli b.","Ampli basso"]], keysamp: [["Ampli k.","Ampli tastiere"]],
  pianoverticale: [["Piano vert.","Piano verticale"]], vln1x2: [["Vln I","Violini I"]], vln2x2: [["Vln II","Violini II"]], violax2: [["Vla","Viole"]],
  cellix2: [["Cello","Violoncelli"],["Vc","Violoncelli"]], cbx2: [["Contra","Contrabbassi"],["Cb","Contrabbassi"]], arpa: [["Arpa da concerto","Arpa"]],
  organoconsole: [["Organo a canne","Organo"]], controllermidi: [["Controller MIDI 49","Controller MIDI"]], djset: [["DJ set su tavolo","DJ set"]],
  panchetta: [["Panchetta piano","Panchetta"]], spdsx: [["SPD-SX (pad)","SPD-SX"]], rullante: [["Rullante su stand","Rullante"]],
  percussioni: [["Congas + bongos","Percussioni"]], conga: [["Conga","Cga"]], quinto: [["Quinto","Cga"]], tumba: [["Tumba","Cga"]], bongos: [["Bongos","Bng"]],
  grancassa: [["Gran cassa sinfonica","Gran cassa"]], kickdrum: [["Cassa (kick)","Cassa"]], piatto: [["Piatto sospeso","Piatto"]],
  piatticoppia: [["Piatti a due","Piatti"]], campane: [["Campane tubolari","Campane"]], tamtam: [["Tam-tam (gong)","Tam-tam"]], marimba: [["Marimba 5 ottave","Marimba"]],
  timpani: [["Timpani (set 4)","Timpani"]], timpani3: [["Timpani ×3","Timpani"]], timpani2: [["Timpani ×2","Timpani"]],
  direttore: [["Direttore 1","Direttore"],["M°","Direttore"]],
};

const ha = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
const tab = (tipo: string) => ha(TABELLE, tipo) ? TABELLE[tipo] : undefined;
const cat = (tipo: string) => ha(CATALOGO, tipo) ? CATALOGO[tipo] : undefined;
/** il tipo è uno dei nostri (tabelle o catalogo)? Un tipo che non lo è l'ha scritto chi ha salvato il documento: non si ripete nelle risposte */
export const tipoNoto = (tipo: string): boolean => !!(tab(tipo) || cat(tipo));
const oggetto = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const fin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const n0 = (v: unknown) => fin(v) ? v : 0;
const tondo = (v: number) => Math.round(v * 100) / 100;   // solo contro il rumore dei decimali (0.1 + 0.2)
const IN = (g: readonly string[]) => new Set<string>(g);
const G = { pedane: IN(GRUPPI.pedane), inEar: IN(GRUPPI.inEar), spie: IN(GRUPPI.spie), mic: IN(GRUPPI.microfoni), di: IN(GRUPPI.di), senza: IN(GRUPPI.senzaIngombro) };
const SEDUTE = new Set<string>([...GRUPPI.sedie, ...GRUPPI.sgabelli, "panchetta", "leggio", "leggiotablet"]);
const CORNI = new Set(["corno", "musCorno"]), ALTRI_OTTONI = new Set(["tromba", "trombone", "tuba", "musTromba", "musTrombone", "musTromboneBasso", "musTuba"]);
/** APP POSA_SOLO: in piedi l'ingombro è la figura, più 35 cm davanti con il leggio */
const POSA_SOLO = new Set(["musTromboneBasso", "musFisarmonica", "musTimpani"]);
const PARLA_AL_PUBBLICO = new Set(["relatore", "moderatore", "attore"]);
const eScritta = (e: Elemento) => e.type === "testo" || (e.type === "forma" && e.shape === "testo");
const ePresa = (e: Elemento) => e.type === "ciabatta" || e.type.startsWith("presa");
const testoDi = (v: unknown) => typeof v === "string" ? v : "";
const quasi = (a: unknown, b: number) => fin(a) && Math.abs(a - b) <= 1;

/** APP instrBase + autoNumbered: la base del nome progressivo, "" se il tipo non si numera (corista, direttore, pedana…) */
export function baseNome(tipo: string): string {
  const c = cat(tipo);
  if (c) return c.numerato ?? "";
  const t = tab(tipo);
  if (!t || !(HW_NUMERATO.has(tipo) || CAT_NUMERATE.has(t.cat))) return "";
  return BASE_SOLO_LETTURA[tipo] ?? (t as { nome?: string }).nome ?? "";
}
const ROMANI: [number, string][] = [[10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
function romano(v: unknown): string {   // APP toRoman
  let n = Number(v);
  if (!n || n > 39) return String(n || "");
  let r = "";
  for (const [k, s] of ROMANI) while (n >= k) { r += s; n -= k; }
  return r;
}
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/* ── viole, violoncelli e contrabbassi a due «2-1» (APP, regola di Simone del 27/12, KB musicisti.archi.numerazione-viole-celli-bassi): il primo siede dalla parte del pubblico ── */
const ARCHI_PRIMO_DX = new Set(["violapost", "violoncello", "contrabbasso"]);
const NOME_INTERVALLO = /^(.*?)(\d+)\s*[-\u2013]\s*(\d+)$/;
const nomiDoppia = (l: unknown) => { const m = NOME_INTERVALLO.exec(testoDi(l)); return m && Math.abs(+m[3] - +m[2]) === 1 ? [m[1] + +m[2], m[1] + +m[3]] : null; };
const nomiInversi = (l: unknown) => { const m = NOME_INTERVALLO.exec(testoDi(l)); return !!m && +m[2] === +m[3] + 1; };
const nomiConsecutivi = (a: unknown, b: unknown) => { const p = /^(.*?)(\d+)$/.exec(testoDi(a)), q = /^(.*?)(\d+)$/.exec(testoDi(b)); return !!(p && q && p[1] === q[1] && +q[2] === +p[2] + 1); };
/** 1 = il posto verso il pubblico è +x, -1 = −x, 0 = pari (di fronte o di spalle) */
const postoPubblico = (rot: unknown) => { const r = (n0(rot) % 360 + 360) % 360; return r === 0 || r === 180 ? 0 : r < 180 ? 1 : -1; };
function coppiaDritta(it: Elemento): boolean {
  if (it.primoSx !== true || it.doppia !== true || !ARCHI_PRIMO_DX.has(it.type)) return false;
  const n = it.label2 ? [it.label, it.label2] : nomiDoppia(it.label);
  return !!n && nomiConsecutivi(n[0], n[1]);
}
/** vero se nella coppia il numero più basso sta a destra (+x) */
function coppiaInversa(it: Elemento): boolean {
  if (it.doppia !== true) return false;
  if (!it.label2) { const m = NOME_INTERVALLO.exec(testoDi(it.label)); return !!(m && +m[2] === +m[3] + 1); }
  return it.primoDx === true && nomiConsecutivi(it.label2, it.label);
}
/** dopo che qualcuno ha scritto i nomi: la coppia è invertita se i nomi lo dicono */
function primoDxSegue(it: Elemento): void {
  if (ARCHI_PRIMO_DX.has(it.type) && it.doppia === true && it.label2 && nomiConsecutivi(it.label2, it.label)) { it.primoDx = true; delete it.primoSx; } else delete it.primoDx;
}
/** una postazione che diventa a due: nasce «2 · 1» (a sinistra del direttore «1 · 2»); se la sezione ha già coppie scritte 1-2 segue quelle. I numeri li mette `rinumeraBase` */
function coppiaNasce(it: Elemento, items: Elemento[]): void {
  if (!ARCHI_PRIMO_DX.has(it.type) || it.doppia !== true || it.label2) return;
  const base = baseNome(it.type), l = testoDi(it.label);
  if (l !== base && !(l.startsWith(base + " ") && /^\d+$/.test(l.slice(base.length + 1)))) return;
  delete it.primoDx; delete it.primoSx;
  if (postoPubblico(it.rot) < 0) { it.label = base + " 1"; it.label2 = base + " 2"; it.primoSx = true; return; }
  if (items.some((x) => x !== it && x.type === it.type && x.doppia === true && !coppiaInversa(x) && !coppiaDritta(x) && postoPubblico(x.rot) >= 0 && (x.label2 ? nomiConsecutivi(x.label, x.label2) : !!nomiDoppia(x.label)))) return;
  it.label = base + " 2"; it.label2 = base + " 1"; it.primoDx = true;
}
/** APP rinumeraIntervallo: «Viola 2-1» resta un intervallo, con l'ordine scritto */
function rinumeraIntervallo(x: Elemento, base: string, pos: number, auto: RegExp): number {
  x.label = base + " " + (x.doppia !== true ? pos : nomiInversi(x.label) ? (pos + 1) + "-" + pos : pos + "-" + (pos + 1));
  if (auto.test(testoDi(x.label2)) || (x.doppia !== true && x.label2)) x.label2 = "";
  return x.doppia === true ? 2 : 1;
}
/** APP renumberInstr: i posti di una base in ordine di documento; una postazione doppia vale 2 numeri; si toccano solo i nomi automatici («Corno 3»), mai quelli scritti dalle persone */
export function rinumeraBase(items: Elemento[], base: string): void {
  if (!base || base === "Violino") return;
  let pos = 1;
  const auto = new RegExp("^" + esc(base) + "\\s+\\d+$"), rg = new RegExp("^" + esc(base) + "\\s+\\d+\\s*[-\\u2013]\\s*\\d+$");
  for (const x of items) {
    if (x.type === "vlnpost" || baseNome(x.type) !== base) continue;
    if (!tab(x.type)?.dt && rg.test(testoDi(x.label))) { pos += rinumeraIntervallo(x, base, pos, auto); continue; }
    if (x.doppia === true && coppiaInversa(x) && auto.test(testoDi(x.label))) { x.label = base + " " + (pos + 1); x.label2 = base + " " + pos; pos += 2; continue; }
    if (x.doppia !== true) { delete x.primoDx; delete x.primoSx; }
    if (auto.test(testoDi(x.label))) x.label = base + " " + pos;
    if (x.doppia === true) {
      if (!x.label2 || auto.test(testoDi(x.label2))) x.label2 = base + " " + (pos + 1);
      pos += 2;
    } else { x.label2 = ""; pos += 1; }
  }
}
/** APP renumberViolins: i violini di una sezione («Violino II 3») */
export function rinumeraViolini(items: Elemento[], sezione: unknown): void {
  let pos = 1;
  const auto = /^Violino\s+(?:\d+|[IVX]+)(?:\s+\d+)*\s*$/, R = romano(sezione);
  const rg = /^Violino(?:\s+(?:\d+|[IVX]+))?\s+\d+\s*[-\u2013]\s*\d+\s*$/;
  for (const x of items) {
    if (x.type !== "vlnpost" || x.vsec !== sezione) continue;
    if (rg.test(testoDi(x.label))) { pos += rinumeraIntervallo(x, "Violino " + R, pos, auto); continue; }
    if (auto.test(testoDi(x.label))) x.label = `Violino ${R} ${pos}`;
    if (x.doppia) { x.label2 = `Violino ${R} ${pos + 1}`; pos += 2; } else { x.label2 = ""; pos += 1; }
  }
}
/** APP vlnSeats: i posti già usati in una sezione di violini */
const postiViolini = (items: Elemento[], sezione: unknown) => items.reduce((n, x) => x.type === "vlnpost" && x.vsec === sezione ? n + (x.doppia ? 2 : 1) : n, 0);
/** APP instrSeats: i posti già usati da una base (doppie = 2) */
const postiUsati = (items: Elemento[], base: string) =>
  items.reduce((n, x) => baseNome(x.type) === base && !((x.type === "attore" && /^Attrice \d+$/.test(testoDi(x.label))) || (x.type === "tecnico" && /^Tecnica \d+$/.test(testoDi(x.label)))) ? n + (x.doppia || tab(x.type)?.dt ? 2 : 1) : n, 0);
const massimo = (items: Elemento[], re: RegExp) => items.reduce((m, x) => { const r = re.exec(testoDi(x.label)); return r ? Math.max(m, Number(r[1])) : m; }, 0);

/** il numero più alto fra tutti gli id «i<n>» citati nella scena, anche nelle chiavi dei collegamenti e nei cambi di palco (i nomi scritti dalle persone non contano) */
export function idMassimo(scena: unknown): number {
  let m = 0;
  for (const r of (JSON.stringify(scena, (k, v) => k === "label" || k === "label2" ? undefined : v) ?? "").matchAll(/(?<![A-Za-z0-9])i(\d{1,6})(?![A-Za-z0-9])/g)) m = Math.max(m, Number(r[1]));
  return m;
}

// ── geometria ────────────────────────────────────────────────────────────────────────────────────────────────────────
type Rett = { x: number; y: number; w: number; d: number; rot: number };
const rett = (e: Elemento): Rett => { const m = misuraSerie(tab(e.type), e.look); return { x: n0(e.x), y: n0(e.y), w: fin(e.w) && e.w > 0 ? e.w : m[0], d: fin(e.d) && e.d > 0 ? e.d : m[1], rot: n0(e.rot) }; };
const dentro = (p: Rett, x: number, y: number) => {
  const a = p.rot * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), dx = x - p.x, dy = y - p.y;
  return Math.abs(dx * c + dy * s) <= p.w / 2 && Math.abs(-dx * s + dy * c) <= p.d / 2;
};
/** di quanti cm due rettangoli ruotati si compenetrano (0 = non si toccano) */
function compenetrazione(a: Rett, b: Rett): number {
  const ra = a.rot * Math.PI / 180, rb = b.rot * Math.PI / 180;
  let min = Infinity;
  for (const g of [ra, ra + Math.PI / 2, rb, rb + Math.PI / 2]) {
    const ax = Math.cos(g), ay = Math.sin(g);
    const semi = (r: Rett, t: number) => Math.abs(Math.cos(t) * ax + Math.sin(t) * ay) * r.w / 2 + Math.abs(-Math.sin(t) * ax + Math.cos(t) * ay) * r.d / 2;
    min = Math.min(min, semi(a, ra) + semi(b, rb) - Math.abs((b.x - a.x) * ax + (b.y - a.y) * ay));
  }
  return Math.max(0, min);
}

// ── parole ───────────────────────────────────────────────────────────────────────────────────────────────────────────
/** nome senza testi degli utenti: il nome progressivo dell'app se è quello, altrimenti il nome inglese del tipo */
function nomeSicuro(e: Elemento): string {
  const b = baseNome(e.type), l = testoDi(e.label);
  if (b && (new RegExp("^" + esc(b) + "\\s+\\d+$").test(l) || (e.type === "vlnpost" && /^Violino [IVX]+ \d+$/.test(l)))) return l;
  const t = tab(e.type) as { nome?: string; nome_en?: string } | undefined;
  return t?.nome_en ?? t?.nome ?? "element";
}
/** tutti e due i nomi di una postazione doppia, senza testi degli utenti: «Viola 3 and Viola 4» */
export function nomiSicuri(e: Elemento): string {
  if (e.doppia !== true) return nomeSicuro(e);
  const due = nomeSicuro({ ...e, label: e.label2 }), l2 = testoDi(e.label2);
  return `${nomeSicuro(e)} and ${due === l2 ? due : "a second player"}`;
}
/** i nomi come li ha scritti la persona (DATI): «Anna / Marco» */
const nomiScritti = (e: Elemento | undefined) => !e ? "" : [e.label, e.doppia === true ? e.label2 : ""].map((l) => pulisciTesto(l, 60)).filter(Boolean).join(" / ");
const LATO = ["left", "centre", "right"], FILA = ["back", "middle", "front"];
/** dov'è, in parole, visto dalla platea: «front left» */
function dove(e: Elemento, W: number, D: number): string {
  const x = n0(e.x), y = n0(e.y);
  if (x < 0 || y < 0 || x > W || y > D) return x < 0 ? "off stage, on the audience's left" : x > W ? "off stage, on the audience's right" : y > D ? "in front of the stage" : "behind the stage";
  return `${FILA[Math.min(2, Math.floor(y / (D / 3)) || 0)]} ${LATO[Math.min(2, Math.floor(x / (W / 3)) || 0)]}`;
}
const cm = (v: number) => `${Math.round(Math.abs(v) * 10) / 10} cm`;
export function spostamento(dx: number, dy: number, it = false): string {
  const p: string[] = [];
  if (Math.abs(dx) >= 0.05) p.push(it ? `${cm(dx)} a ${dx > 0 ? "destra" : "sinistra"}` : `${cm(dx)} to the ${dx > 0 ? "right" : "left"}`);
  if (Math.abs(dy) >= 0.05) p.push(it ? `${cm(dy)} verso ${dy > 0 ? "il pubblico" : "il fondale"}` : `${cm(dy)} towards the ${dy > 0 ? "audience" : "backdrop"}`);
  return p.join(it ? " e " : " and ");
}
/** `e` cita l'etichetta `et` per intero, fra confini di parola */
const cita = (e: Elemento, et: string) => et.length >= 2 && new RegExp("(^|[^\\p{L}\\p{N}])" + esc(et) + "($|[^\\p{L}\\p{N}])", "iu").test(testoDi(e.label));
/** i numeri che una scritta cita per una base, anche abbreviata e a intervallo: «IEM Cant. 2-5» per «Cantante» → 2, 3, 4, 5 */
export function numeriCitati(testo: string, base: string): number[] {
  const out = new Set<number>(), b = base.toLowerCase();
  for (const m of testo.matchAll(/(\p{L}{3,}(?: \p{L}+)*)\.?\s*(\d{1,3}(?:\s*[-–/,e+]\s*\d{1,3})*)/giu)) {
    const parole = m[1].toLowerCase(), ultima = parole.split(" ").pop()!;
    if (!(parole.endsWith(b) || (ultima.length >= 3 && b.startsWith(ultima)))) continue;
    const pezzi = m[2].split(/\s*([-–/,e+])\s*/);
    for (let i = 0; i < pezzi.length; i += 2) {
      const n = Number(pezzi[i]); out.add(n);
      if (i >= 2 && /[-–]/.test(pezzi[i - 1])) for (let k = Number(pezzi[i - 2]); k < n && out.size < 50; k++) out.add(k);
    }
  }
  return [...out].sort((x, y) => x - y);
}

// ── lettura delle operazioni ─────────────────────────────────────────────────────────────────────────────────────────
const CAMPI = {
  sposta: ["x", "y", "dx", "dy", "rot"], togli: [],
  cambia: ["etichetta", "etichetta2", "leggio", "sedia", "doppia", "sep", "h", "w", "d", "parti"],
  aggiungi: ["tipo", "x", "y", "rot", "w", "d", "h", "etichetta", "sedia", "leggio", "ampli", "pedaliera", "panca", "doppia", "sep", "vsec", "forma", "di", "parti", "ownMic"],
} as const;
const BOOL = new Set(["leggio", "sedia", "doppia"]);
/** Controlla la FORMA delle operazioni e le riscrive sempre nello stesso ordine di campi. L'`id` può essere uno o un elenco. */
export function leggiOperazioni(grezze: unknown): { ok: true; operazioni: Operazione[] } | { ok: false; errori: Errore[] } {
  if (!Array.isArray(grezze)) return { ok: false, errori: [{ codice: "operazione_non_valida", testo: "operazioni must be a list" }] };
  if (grezze.length > LIMITI_MOTORE.operazioni) return { ok: false, errori: [{ codice: "troppe_operazioni", testo: `at most ${LIMITI_MOTORE.operazioni} operations per request (${grezze.length} given)` }] };
  const errori: Errore[] = [], operazioni: Operazione[] = [];
  const rimossi = new Set<string>();
  grezze.forEach((g: unknown, i) => {
    const no = (codice: CodiceErrore, testo: string) => { errori.push({ codice, operazione: i, testo }); };
    if (!oggetto(g) || typeof g.op !== "string" || !ha(CAMPI, g.op)) return no("operazione_non_valida", `op must be one of ${Object.keys(CAMPI).join(", ")}`);
    const op = g.op as keyof typeof CAMPI, campi = CAMPI[op] as readonly string[];
    const ignoti = Object.keys(g).filter((k) => k !== "op" && g[k] !== undefined && !campi.includes(k) && !(k === "id" && op !== "aggiungi"));
    if (ignoti.length) return no("campo_sconosciuto", `${op} does not take ${ignoti.map((k) => pulisciTesto(k, 30)).join(", ")} (valid: ${[...(op === "aggiungi" ? [] : ["id"]), ...campi].join(", ")})`);
    const out: Record<string, unknown> = { op };
    if (op !== "aggiungi") {
      const id = typeof g.id === "string" ? [g.id] : g.id;
      if (id == null || (Array.isArray(id) && !id.length)) return no("manca_quale", `${op}: say which element (id as given by leggi_progetto); if the person did not say which one, ask`);
      if (!Array.isArray(id) || id.length > LIMITI_MOTORE.idPerOperazione || !id.every((x) => typeof x === "string" && x)) return no("operazione_non_valida", `${op}: id is an element id or a list of at most ${LIMITI_MOTORE.idPerOperazione}`);
      out.id = [...new Set(id as string[])];
      if (op === "togli") (id as string[]).forEach((x) => rimossi.add(x));
    }
    for (const k of campi) {
      const v = g[k];
      if (v === undefined || v === null) continue;
      if (op !== "aggiungi") {   // i campi di `aggiungi` li controlla il costruttore dei progetti
        if (BOOL.has(k) ? typeof v !== "boolean" : k.startsWith("etichetta") ? typeof v !== "string" : k === "parti" ? !oggetto(v) : false) return no("operazione_non_valida", `${op}.${k}: ${BOOL.has(k) ? "true or false" : k.startsWith("etichetta") ? "text" : "an object of parts"}`);
      }
      if (["x", "y", "dx", "dy", "rot", "sep", "h", "w", "d"].includes(k) && !fin(v)) return no("numero_impossibile", `${op}.${k} must be a finite number`);
      if (k === "rot" && Math.abs(v as number) > 3600) return no("numero_impossibile", `${op}.rot is a number of degrees`);
      out[k] = k === "parti" ? Object.fromEntries(Object.entries(v as object).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) : v;
    }
    if (op === "sposta") {
      if (Object.keys(out).length === 2) return no("manca_dove", "sposta: say how far (dx, dy), where (x, y) or which way (rot); if the person did not say where, ask");
      if ((out.x != null && out.dx != null) || (out.y != null && out.dy != null)) return no("operazione_non_valida", "sposta: give either x or dx, either y or dy");
    }
    if (op === "cambia" && Object.keys(out).length === 2) return no("operazione_non_valida", `cambia: say what to change (${campi.join(", ")})`);
    if (op === "aggiungi") {
      if (typeof out.tipo !== "string") return no("operazione_non_valida", "aggiungi: tipo is required (see tipi_elemento)");
      if (out.x == null || out.y == null) return no("manca_dove", "aggiungi: x and y are required; if the person did not say where (or in front of whom), ask");
    }
    operazioni.push(out as Operazione);
  });
  if (rimossi.size > LIMITI_MOTORE.rimozioni) errori.unshift({ codice: "troppe_rimozioni", testo: `at most ${LIMITI_MOTORE.rimozioni} removals per request (${rimossi.size} given)` });
  return errori.length ? { ok: false, errori: errori.slice(0, 12) } : { ok: true, operazioni };
}

// ── misure dopo un cambio (come l'app) ───────────────────────────────────────────────────────────────────────────────
const inPiedi = (e: Elemento) => e.posa === "piedi" && !!tab(e.type)?.piedi && e.look !== "schematico";
/** APP gtrSize (chitarre e basso, disegno «Strumento») */
function misuraGtr(e: Elemento): [number, number] {
  let [w, d] = misuraSerie(tab(e.type), "schematico");   // sempre lo «Strumento»: la misura della figura la rimette l'app quando apre
  if (e.sedia) d = Math.max(d, e.leggio ? 138 : 104); else if (e.leggio) d += 44;
  if (e.ampli) w = Math.max(w, 80);
  if (e.pedaliera) d = Math.max(d, e.sedia ? 150 : 130);
  if (e.pedaliera && e.leggio) d = Math.max(d, e.sedia ? 190 : 175);
  return [w, d];
}
/** APP cantanteDepth */
function profonditaCantante(e: Elemento): number {
  const m = typeof e.micMode === "string" && ["tonda", "giraffa", "mano", "pano", "archetto", "lavalier"].includes(e.micMode) ? e.micMode : e.mano ? "mano" : e.nomic ? "pano" : "tonda";
  const d = m === "giraffa" ? 180 : m === "tonda" ? 120 : 90;
  return e.leggio ? Math.max(d, m === "giraffa" ? 200 : m === "tonda" ? 150 : 122) : d;
}
const catParti = (tipo: string) => cat(tipo.startsWith("timpani") ? "timpani" : tipo)?.parti;
function misuraParti(e: Elemento): [number, number] | null {
  const p = catParti(e.type);
  if (!p) return null;
  const serie = (cat(e.type)?.serie.parts ?? cat("timpani")!.serie.parts) as Record<string, unknown>, parts = oggetto(e.parts) ? e.parts : {};
  return p.tab[p.chiavi.map((k) => { const v = parts[k] ?? serie[k]; return v === true ? "1" : v === false ? "0" : String(v); }).join(",")] ?? null;
}
function misuraPostazione(e: Elemento): [number, number] | null {
  const t = tab(e.type);
  if (t?.dt) return [Math.round(n0(e.sep) + (t.dt.dbl[0] - t.dt.sep)), t.dt.dbl[1]];
  if (!t?.post) return null;
  const P = inPiedi(e) ? { s: t.piedi!.s, dbl: t.piedi!.dbl ?? t.post.dbl, sep: t.piedi!.sep ?? t.post.sep } : { s: t.post.s ?? [t.w!, t.d!], dbl: t.post.dbl, sep: t.post.sep };
  return e.doppia === true ? [Math.round(n0(e.sep) + (P.dbl[0] - P.sep)), P.dbl[1]] : [P.s[0], P.s[1]];
}
const misuraAttesa = (e: Elemento): [number, number] | null => {
  const t = tab(e.type);
  if (POSA_SOLO.has(e.type) && inPiedi(e) && t?.piedi) return [t.piedi.s[0], t.piedi.s[1] + (e.leggio === true ? 35 : 0)];
  return catParti(e.type) ? misuraParti(e) : t?.gtr ? misuraGtr(e) : e.type === "cantante" && e.poltrona !== true ? [70, profonditaCantante(e)] : null;
};
/** dopo leggio, sedia o parti: la misura nuova si scrive solo se quella di prima era quella calcolata (una misura dell'illustrazione o cambiata a mano resta, e l'app la ricalcola quando apre) */
function conMisura(e: Elemento, cambia: () => void): void {
  const prima = misuraAttesa(e), sua = !!prima && quasi(e.w, prima[0]) && quasi(e.d, prima[1]);
  cambia();
  const dopo = sua ? misuraAttesa(e) : null;
  if (dopo && (dopo[0] !== prima![0] || dopo[1] !== prima![1])) { e.w = dopo[0]; e.d = dopo[1]; }
}

// ── leggio e sedia: il campo giusto per ogni tipo ────────────────────────────────────────────────────────────────────
const contiUno = (e: Elemento): Conti => controlla({ palco: { w: 1000, d: 1000 }, items: [{ ...e, x: 500, y: 500 } as ElDoc], modo: "esistente" }).conti;
const quanti = (e: Elemento, cosa: "leggio" | "sedia") => { const c = contiUno(e); return cosa === "sedia" ? c.sedie + c.sgabelli : c.leggii + c.leggio_direttore; };
function parti(e: Elemento): Record<string, unknown> {
  if (!oggetto(e.parts)) e.parts = structuredClone((cat(e.type)?.serie.parts ?? {}) as Record<string, unknown>);
  return e.parts as Record<string, unknown>;
}
/** scrive leggio o sedia dove l'app li legge per quel tipo; restituisce il motivo se il tipo non li ha */
function accendi(e: Elemento, cosa: "leggio" | "sedia", v: boolean): string | null {
  const t = tab(e.type);
  if (!t) return "unknown type";
  if (cosa === "leggio") {
    if (e.type === "leggio" || e.type === "leggiotablet" || e.type === "sedialeggio" || t.dt) return "the music stand is the element itself: remove or add the element instead";
    if (t.legp) { parti(e).leggio = v; if (!v && e.leggio === true) e.leggio = false; return null; }   // batteria e timpani: parts.leggio (il campo `leggio` c'è solo su documenti vecchi)
    if (!(e.type === "direttore" || t.post || t.voce || t.gtr || t.tast || t.lx)) return "this type has no music stand of its own: add a \"leggio\" element next to it";
    e.leggio = v;
    if (!v && e.leggio2 === true) e.leggio2 = false;   // APP pTastLeg1
    return null;
  }
  if (catParti(e.type)?.controlli.some((c) => c.chiave === "stool")) { parti(e).stool = v; return null; }
  if (v && inPiedi(e)) return "this player is drawn standing: the pose is changed in the editor";
  if (v && e.poltrona === true) return "this person sits in an armchair: it is changed in the editor";
  if (t.post || t.voce || t.gtr) { e.sedia = v; return null; }
  if (t.bench || t.benchOpt) { e.panca = v; return null; }
  if (e.type === "direttore") { if (v) e.sgab = true; else delete e.sgab; return null; }
  return "this type has no seat of its own: add a \"sedia\" or \"sgabello\" element next to it";
}
function parteNonValida(c: ControlloParte | undefined, k: string, v: unknown, valide: string[]): string | null {
  if (!c) return `parti.${pulisciTesto(k, 30)}: unknown part (valid: ${valide.join(", ")})`;
  if (c.tipo === "toggle") return typeof v === "boolean" ? null : `parti.${k}: true or false`;
  if (c.tipo === "count") return Number.isInteger(v) && (v as number) >= (c.min ?? 0) && (v as number) <= (c.max ?? 0) ? null : `parti.${k}: integer from ${c.min} to ${c.max}`;
  return c.valori?.includes(v as string) ? null : `parti.${k}: one of ${c.valori?.join(", ")}`;
}

// ── collegamenti che cadono con un elemento (APP dropOrphanRows e dropOrphanLinks, ristretti agli elementi appena tolti) ─────────────────
function pulisciCollegamenti(s: Scena, items: Elemento[], tolti: Elemento[]): number {
  const via = new Set(tolti.map((e) => e.id));
  let righe = 0;
  const vivi = new Set(items.map((e) => e.id));
  for (const k of ["inputs", "outputs"]) {
    const L = s[k];
    if (!Array.isArray(L)) continue;
    const resta = L.filter((r) => !(oggetto(r) && r.linked_item_id != null && via.has(String(r.linked_item_id))));
    if (resta.length !== L.length) { righe += L.length - resta.length; s[k] = resta; }
  }
  for (const e of items) {
    if (via.has(String(e.distOf))) { delete e.distOf; delete e.distType; }
    if (via.has(String(e.ascoltoId))) { delete e.ascoltoId; delete e.ascolto; }
    if (via.has(String(e.sbTo))) delete e.sbTo;
    if (via.has(String(e.rxId))) { delete e.rxId; delete e.rxCh; }
    if (via.has(String(e.rackId))) { delete e.rackId; delete e.rackPos; }   // rack tolto: l'apparecchio si libera dov'era
  }
  for (const rack of new Set(tolti.map((e) => e.rackId).filter((x) => x != null && !via.has(String(x))))) items.filter((e) => e.rackId === rack).sort((a, b) => n0(a.rackPos) - n0(b.rackPos)).forEach((e, i) => { if (e.rackPos !== i) e.rackPos = i; });
  if (Array.isArray(s.buses)) for (const b of s.buses) if (oggetto(b) && via.has(String(b.boxId))) { delete b.boxId; delete b.port; }
  // luci: l'icona tolta si stacca dalla sua riga, la QUANTITÀ richiesta non cala (APP lightsNormalizeRows, «la regola cardine»)
  if (oggetto(s.lights) && Array.isArray(s.lights.rows)) for (const r of s.lights.rows) if (oggetto(r) && Array.isArray(r.items) && r.items.some((x) => via.has(String(x)))) r.items = r.items.filter((x) => !via.has(String(x)));
  const pulisci = (mappa: unknown, morta: (k: string) => boolean, rif: string, dipende: string[]) => {
    if (!oggetto(mappa)) return;
    for (const k of Object.keys(mappa)) {
      const o = mappa[k];
      if (!oggetto(o)) continue;
      if (morta(k)) { delete mappa[k]; continue; }
      if (o[rif] != null && via.has(String(o[rif]))) { dipende.forEach((c) => delete o[c]); if (!Object.keys(o).length) delete mappa[k]; }
    }
  };
  const id = (k: string) => via.has(k);
  if (oggetto(s.elec)) {
    pulisci(s.elec.manual, id, "distro", ["distro", "pts", "seg", "auto", "line"]);
    pulisci(s.elec.uplinks, id, "to", ["to", "pts", "seg"]);
    if (oggetto(s.elec.feeds) && Object.keys(s.elec.feeds).some(id)) { pulisci(s.elec.feeds, id, "distro", []); if (!Object.keys(s.elec.feeds).length) delete s.elec.feeds; }
  }
  if (oggetto(s.mond)) pulisci(s.mond.manual, id, "to", ["to", "pts", "seg", "auto"]);
  if (oggetto(s.cab)) {
    pulisci(s.cab.manual, (k) => {
      const m = /^(?:grp:|mix:I:)(.+)$/.exec(k) ?? /^(.+)#\d+$/.exec(k);
      if (m) return via.has(m[1]);
      if (!k.startsWith("ret:")) return false;
      const p = k.slice(4).split(":");   // ret:<chiave del mix>:<id del monitor>
      return via.has(p[p.length - 1]) || (p[0] === "I" && via.has(p[1])) || !vivi.has(p[p.length - 1]) && [...via].some((v) => p.includes(v));
    }, "box", ["box", "port", "pts", "seg", "auto"]);
  }
  return righe;
}

// ── conti e avvisi ───────────────────────────────────────────────────────────────────────────────────────────────────
const NON_SOMMA = new Set(["errori", "avvisi", "m2_per_musicista"]);
const palcoDi = (s: Scena) => { const p = oggetto(s.stage) ? s.stage : {}; return { w: n0(p.w), d: n0(p.d), ...(Array.isArray(p.blocks) && p.blocks.length ? { blocks: p.blocks as Blocco[] } : {}) }; };
/** i conti come «Stato» dell'app; il controllo legge al massimo `elementi_max` elementi per volta, qui si sommano tutti */
function contiDi(s: Scena, items: Elemento[]): Conti {
  const out: Conti = {}, passo = SOGLIE.elementi_max.v;
  for (let i = 0; i === 0 || i < items.length; i += passo)
    for (const [k, v] of Object.entries(controlla({ palco: palcoDi(s), items: items.slice(i, i + passo) as ElDoc[], modo: "esistente" }).conti)) if (!NON_SOMMA.has(k)) out[k] = (out[k] ?? 0) + v;
  return out;
}
/** gli avvisi che citano gli elementi `solo`; oltre il tetto del controllo si guardano i più vicini a loro */
function avvisiDi(s: Scena, items: Elemento[], solo: Set<string>): Trovato[] {
  let L = items;
  if (L.length > SOGLIE.elementi_max.v) {
    const tocc = items.filter((e) => solo.has(e.id)), d = (e: Elemento) => Math.min(...tocc.map((t) => Math.hypot(n0(e.x) - n0(t.x), n0(e.y) - n0(t.y))), 1e9);
    const tieni = new Set(items.map((e) => ({ e, d: solo.has(e.id) ? -1 : d(e) })).sort((a, b) => a.d - b.d).slice(0, SOGLIE.elementi_max.v).map((x) => x.e));
    L = items.filter((e) => tieni.has(e));
  }
  const c = controlla({ palco: palcoDi(s), items: L as ElDoc[], modo: "esistente", conAltezze: true, solo: [...solo] });
  // chi parla al pubblico non deve guardare il podio: C05 «lontano dall'asse del direttore» vale per chi suona (richiesta vera del 27/12/2026: un presentatore di lato). «Guarda il fondale» invece resta.
  const parla = new Set(items.filter((e) => PARLA_AL_PUBBLICO.has(e.type)).map((e) => e.id));
  return [...c.errori, ...c.avvisi].filter((t) => !(t.id === "C05" && (t.atteso ?? "").includes("podium") && t.elementi.every((id) => parla.has(id))));
}
const chiaveAvviso = (t: Trovato) => t.id + ":" + [...t.elementi].sort().join(",");
/** quanto sporge dal palco; il centro fuori vale sempre più di qualsiasi sporgenza */
function sporgenza(e: Elemento, palco: ReturnType<typeof palcoDi>): number {
  const B = palco.blocks ?? [{ x: 0, y: 0, w: palco.w, d: palco.d }], r = rett(e), a = r.rot * Math.PI / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  const hw = (r.w * c + r.d * s) / 2, hd = (r.w * s + r.d * c) / 2, dentroPalco = B.some((b) => r.x >= n0(b.x) && r.x <= n0(b.x) + n0(b.w) && r.y >= n0(b.y) && r.y <= n0(b.y) + n0(b.d));
  const fuori = Math.max(0, Math.min(...B.map((b) => n0(b.x))) - (r.x - hw), r.x + hw - Math.max(...B.map((b) => n0(b.x) + n0(b.w))), Math.min(...B.map((b) => n0(b.y))) - (r.y - hd), r.y + hd - Math.max(...B.map((b) => n0(b.y) + n0(b.d))));
  return fuori + (dentroPalco ? 0 : 1e5);
}
/** quanto è grave un avviso, in cm e in gradi: più alto = peggio. Si confronta solo con sé stesso prima della modifica. */
function gravita(t: Trovato, per: Map<string, Elemento>, palco: ReturnType<typeof palcoDi>): [number, number] {
  const m = t.misura ?? "", num = (re: RegExp) => { const x = re.exec(m); return x ? Number(x[1]) : null; };
  const primo = num(/(-?\d+(?:\.\d+)?) cm/) ?? 0, gradi = num(/(\d+(?:\.\d+)?)°/) ?? 0, oltre = (v: number, min: number, max: number) => Math.max(0, min - v, v - max);
  switch (t.id) {
    case "C03": { const e = per.get(t.elementi[0]); return [e ? sporgenza(e, palco) : primo, 0]; }
    case "C05": return [0, gradi];
    case "C06": { const b = num(/([\d.]+) cm from the stage edge/), l = num(/([\d.]+) cm sideways/) ?? 0; return [Math.max(l, b === null ? 0 : oltre(b, SOGLIE.c06_bordo_min_cm.v, SOGLIE.c06_bordo_max_cm.v)), gradi]; }
    case "C14": return [/ cm/.test(m) ? oltre(primo, SOGLIE.c14_min_cm.v, SOGLIE.c14_max_cm.v) : 0, gradi];
    case "C16": return [-primo, 0];   // dal bordo del palco: meno è peggio
    case "C04": case "C11": case "C13": return [primo, 0];
    default: return [0, 0];
  }
}
const suona = (e: Elemento) => { const t = tab(e.type); return !!t?.mus && !t.kit && !G.senza.has(e.type) && e.rackId == null; };
/** Due persone che si toccano. Il controllo C02 tace fino a 20-25 cm, perché fra musicisti sedia e leggio hanno margine: giusto per giudicare un palco già fatto, troppo per una modifica (rilettura della #589, punto C). */
function contattiPersone(dopo: Elemento[], toccati: Set<string>, perPrima: Map<string, Elemento>): { nuovi: Trovato[]; lievi: { elementi: string[]; da: number; a: number }[] } {
  const L = dopo.filter(suona), nuovi: Trovato[] = [], lievi: { elementi: string[]; da: number; a: number }[] = [];
  for (const a of L) if (toccati.has(a.id)) for (const b of L) {
    if (a === b || (toccati.has(b.id) && b.id < a.id)) continue;
    const a0 = perPrima.get(a.id), b0 = perPrima.get(b.id), ora = compenetrazione(rett(a), rett(b)), era = a0 && b0 ? compenetrazione(rett(a0), rett(b0)) : 0;
    if (ora < SOGLIE.c02_mus_avviso_cm.v || ora - era < 1) continue;
    if (era < SOGLIE.c02_avviso_cm.v ? ora > LIMITI_MOTORE.tocco_nuovo_cm + 0.01 : ora - era > LIMITI_MOTORE.tocco_in_piu_cm + 0.01) nuovi.push({ id: "C02", elementi: [a.id, b.id], cosa: `${a.id} (${a.type}) and ${b.id} (${b.type}) overlap`, misura: `${Math.round(ora)} cm of overlap${era >= 1 ? `, it was ${Math.round(era)}` : ""}`, atteso: "no overlap" });
    else lievi.push({ elementi: [a.id, b.id], da: Math.round(era), a: Math.round(ora) });
  }
  return { nuovi, lievi };
}
/** Nuovi = non c'erano prima, oppure c'erano e sono peggiorati: oltre 5 cm per chi sporge (dal palco, dalla pedana, verso il bordo), oltre 15 cm per le distanze, oltre 15° per chi guarda altrove.
 *  Due elementi che si coprivano già sono la normalità di un'orchestra (regola X1): non fanno domanda finché non si coprono di oltre 15 cm in più; il peggioramento piccolo torna in `lievi`. */
function avvisiNuovi(prima: Trovato[], dopo: Trovato[], perPrima: Map<string, Elemento>, perDopo: Map<string, Elemento>, palco: ReturnType<typeof palcoDi>): { nuovi: Trovato[]; lievi: { elementi: string[]; da: number; a: number }[] } {
  const p = new Map<string, [number, number]>(), nuovi: Trovato[] = [], lievi: { elementi: string[]; da: number; a: number }[] = [];
  for (const t of prima) { const k = chiaveAvviso(t), g = gravita(t, perPrima, palco), v = p.get(k); p.set(k, v ? [Math.max(v[0], g[0]), Math.max(v[1], g[1])] : g); }
  for (const t of dopo) {
    const [a0, b0] = t.elementi.map((id) => perPrima.get(id)), [a1, b1] = t.elementi.map((id) => perDopo.get(id));
    if (t.id === "C02" && a1 && b1) {
      if (suona(a1) && suona(b1)) continue;   // due persone: contattiPersone
      const era = a0 && b0 ? compenetrazione(rett(a0), rett(b0)) : 0, ora = compenetrazione(rett(a1), rett(b1));
      if (era < SOGLIE.c02_avviso_cm.v || ora - era > LIMITI_MOTORE.tocco_in_piu_cm + 0.01) nuovi.push(t);
      else if (ora - era >= 1) lievi.push({ elementi: t.elementi, da: Math.round(era), a: Math.round(ora) });
      continue;
    }
    const m = p.get(chiaveAvviso(t)), g = gravita(t, perDopo, palco);
    if (!m || g[0] > m[0] + (t.id === "C03" || t.id === "C04" || t.id === "C16" ? 5 : 15) || g[1] > m[1] + 15) nuovi.push(t);
  }
  return { nuovi, lievi };
}
const PERSONALIZZATI = new Set(["custom", "custshape"]);
/** Le casse di sala sono «impianto» e un elemento personalizzato è «struttura»: il controllo C02 non li guarda. Se finiscono addosso a qualcuno (o qualcuno addosso a loro) lo si dice qui. */
function addosso(items: Elemento[], toccati: Set<string>): Trovato[] {
  const pa = (e: Elemento) => tab(e.type)?.cat === "PA e diffusione", speciale = (e: Elemento) => (pa(e) || PERSONALIZZATI.has(e.type)) && e.rackId == null, out: Trovato[] = [];
  const conta = (e: Elemento) => { const t = tab(e.type); return !!t && (speciale(e) || VERSIONE_CATEGORIE.includes(t.cat)) && !G.senza.has(e.type) && !G.di.has(e.type) && !G.inEar.has(e.type) && !t.kit; };
  for (const a of items) if (speciale(a)) for (const b of items) {
    if (a === b || !(toccati.has(a.id) || toccati.has(b.id)) || !conta(b) || (speciale(b) && b.id < a.id)) continue;
    const p = compenetrazione(rett(a), rett(b));
    if (p >= SOGLIE.c02_avviso_cm.v) out.push({ id: "C02", elementi: [a.id, b.id], cosa: `${a.id} (${a.type}) and ${b.id} (${b.type}) overlap`, misura: `${Math.round(p)} cm of overlap`, atteso: "no overlap" });
  }
  return out;
}
/** ciò che il controllo C03 non guarda: un elemento personalizzato che finisce fuori dal palco, una pedana (anche vuota) che sporge di oltre 5 cm in più */
function altriFuori(per: Map<string, Elemento>, dopo: Elemento[], toccati: Set<string>, palco: ReturnType<typeof palcoDi>): Trovato[] {
  if (!(palco.w > 0)) return [];
  return dopo.filter((e) => toccati.has(e.id) && (PERSONALIZZATI.has(e.type) || G.pedane.has(e.type))).flatMap((e) => {
    const a = per.get(e.id), era = a ? sporgenza(a, palco) : 0, ora = sporgenza(e, palco);
    if (G.pedane.has(e.type) ? ora <= era + 5 : !(era < 1e5 && ora >= 1e5)) return [];
    return [{ id: "C03", elementi: [e.id], cosa: `${e.id} (${e.type}) is off the stage`, misura: ora >= 1e5 ? "the centre is off the stage" : `${Math.round(ora)} cm off the edge`, atteso: "the whole footprint inside the stage" }];
  });
}
/** I microfoni con un davanti: gli stessi due di `orientAnalisiAttrezzo` dell'app, più la coppia stereo, che ha il davanti in tabella. Gli altri (aste, cuori appesi, archetti) nel disegno non ne hanno uno. */
const MIC_CON_DAVANTI = new Set(["giraffa", "astagigante", "coppiast"]);
const NON_SUONANO = new Set(["comboamp", "stack", "bassamp", "keysamp", "panchetta", "drumshield", "tavolopercussioni", "direttore", "podio"]);   // APP MUS_EQUIP, più chi dirige
type Mira = { vicina: Elemento; /** il microfono guarda la sorgente più vicina */ giusta: boolean; /** la più vicina fra quelle che ha davanti */ davanti?: Elemento };
/** le sorgenti entro 4,5 m come le vede `orientAnalisiAttrezzo` dell'app; null = nessuna, fuori dal palco o «È giusto così» */
function mira(items: Elemento[], e: Elemento, palco: ReturnType<typeof palcoDi>): Mira | null {
  const dav = (tab(e.type) as { dav?: [number, number] } | undefined)?.dav, rot = n0(e.rot);
  if (!MIC_CON_DAVANTI.has(e.type) || !dav || e.rackId != null || e.avvertenza || sporgenza(e, palco) >= 1e5 || (fin(e.orOk) && ((e.orOk - rot) % 360) === 0)) return null;
  const a = rot * Math.PI / 180, fx = dav[0] * Math.cos(a) - dav[1] * Math.sin(a), fy = dav[0] * Math.sin(a) + dav[1] * Math.cos(a), dist = (o: Elemento) => Math.hypot(n0(o.x) - n0(e.x), n0(o.y) - n0(e.y));
  const vicine = items.filter((o) => { const t = tab(o.type); return o !== e && o.rackId == null && !o.avvertenza && !!t && !NON_SUONANO.has(o.type) && (!!t.mus || !!t.voce || ["Orchestra", "Band e backline", "Batteria e percussioni"].includes(t.cat)) && dist(o) <= 450; }).sort((p, q) => dist(p) - dist(q));
  if (!vicine.length) return null;
  const guarda = (o: Elemento) => fx * (n0(o.x) - n0(e.x)) + fy * (n0(o.y) - n0(e.y)) > 0;
  return { vicina: vicine[0], giusta: guarda(vicine[0]), davanti: vicine.find(guarda) };
}
/** APP orientAnalisiAttrezzo: il microfono dà le spalle a TUTTE le sorgenti vicine */
export function microfonoGirato(items: Elemento[], e: Elemento, palco: ReturnType<typeof palcoDi>): boolean {
  const m = mira(items, e, palco);
  return !!m && !m.davanti;
}
/** KB musicisti.fiati.schema-con-pedane (approvata il 01/12/2026): con i fiati su pedane i corni stanno a SINISTRA degli altri ottoni. Avviso, mai un rifiuto. */
function schemaCorni(prima: Elemento[], dopo: Elemento[], mossi: Set<string>): Trovato[] {
  const ott = (L: Elemento[]) => L.filter((e) => ALTRI_OTTONI.has(e.type)), media = (L: Elemento[]) => L.reduce((s, e) => s + n0(e.x), 0) / L.length;
  if (!dopo.some((e) => G.pedane.has(e.type)) || !ott(dopo).length || !ott(prima).length) return [];
  const m0 = media(ott(prima)), m1 = media(ott(dopo)), px = new Map(prima.map((e) => [e.id, n0(e.x)]));
  const fuori = dopo.filter((e) => CORNI.has(e.type) && mossi.has(e.id) && (px.get(e.id) ?? Infinity) < m0 && n0(e.x) >= m1);
  return fuori.length ? [{ id: "musicisti.fiati.schema-con-pedane", elementi: fuori.map((e) => e.id), cosa: "the horns leave the approved layout for winds on risers", atteso: "horns on the left of trumpets, trombones and tuba, seen from the audience" }] : [];
}

// ── ciò che sta accanto e non si tocca da solo ───────────────────────────────────────────────────────────────────────
const FAMIGLIE: { codice: CodiceProposta; e: (e: Elemento) => boolean; cm: number; testo: string }[] = [
  { codice: "in_ear", e: (e) => G.inEar.has(e.type), cm: 150, testo: "in-ear or personal mixer" },
  { codice: "spia", e: (e) => G.spie.has(e.type), cm: 200, testo: "wedge" },
  { codice: "microfono", e: (e) => G.mic.has(e.type), cm: 150, testo: "microphone" },
  { codice: "scritta", e: eScritta, cm: 150, testo: "text label" },
  { codice: "presa", e: ePresa, cm: 150, testo: "power outlet" },
  { codice: "seduta_o_leggio", e: (e) => SEDUTE.has(e.type), cm: 100, testo: "separate seat or music stand" },
];
function vicini(items: Elemento[], e: Elemento, esclusi: Set<string>): { codice: CodiceProposta; testo: string; ids: string[] }[] {
  const gente = items.filter((x) => tab(x.type)?.mus || x.type === "direttore"), et = testoDi(e.label).trim();
  const lontano = (a: Elemento, p: Elemento) => { const r = rett(p); return Math.max(0, Math.hypot(n0(a.x) - r.x, n0(a.y) - r.y) - Math.max(0, Math.max(r.w, r.d) / 2 - 60)); };
  return FAMIGLIE.map((f) => ({
    codice: f.codice, testo: f.testo,
    ids: items.filter((a) => {
      if (a === e || esclusi.has(a.id) || a.diFor || !f.e(a)) return false;
      if (e.ascoltoId === a.id) return true;
      if (gente.some((p) => p !== e && p.ascoltoId === a.id)) return false;
      const nominati = gente.filter((p) => cita(a, testoDi(p.label).trim()));
      if (nominati.length) return nominati.includes(e);
      if (cita(a, et)) return true;
      if (!gente.includes(e) || lontano(a, e) > f.cm) return false;
      return gente.every((p) => p === e || lontano(a, p) >= lontano(a, e));
    }).map((a) => a.id),
  })).filter((g) => g.ids.length);
}

// ── il motore ────────────────────────────────────────────────────────────────────────────────────────────────────────
/** le righe per la cronologia: al massimo 8, e sotto il tetto della porta SQL (2048 byte per tutto il riassunto) */
function accorcia(righe: string[]): string[] {
  const L = righe.map((t) => Array.from(t).length > 200 ? Array.from(t).slice(0, 199).join("") + "…" : t), byte = (x: string[]) => new TextEncoder().encode(JSON.stringify(x)).length;
  let n = Math.min(L.length, 8);
  const con = () => n === L.length ? L : [...L.slice(0, n), `e altre ${L.length - n} modifiche`];
  while (n > 0 && (con().length > 8 || byte(con()) > 1700)) n--;
  return con();
}
// ── la forma dell'app ────────────────────────────────────────────────────────────────────────────────────────────────
// Ciò che il motore scrive deve restare identico quando l'editor apre e salva il progetto: altrimenti la porta (0149) trova la scena «toccata» e l'annulla si rifiuta senza che nessuno abbia lavorato
// (rilettura della #588, punto 4). Vale SOLO per ciò che il motore scrive: gli elementi non nominati non si normalizzano. Prova: «MCP · motore · riapertura» in engines.test.mjs.
/** APP migrateLabels */
function nomeApp(tipo: string, nome: string): string {
  for (const [da, a] of ha(NOMI_RISCRITTI, tipo) ? NOMI_RISCRITTI[tipo] : []) {
    if (nome === da) return a;
    const m = new RegExp("^" + esc(da) + "\\s+(\\d+)$").exec(nome);
    if (m) return a + " " + m[1];
  }
  return nome;
}
/** un elemento appena creato, con i campi che l'editor aggiunge alla prima apertura (APP chainMigrate, DI box, migrateLabels) */
function formaApp(e: Elemento): void {
  if (tab(e.type)?.gtr) e._chain = 1;
  if (e.type === "dimono") { e.diCh ??= "mono"; e.diType ??= "passiva"; e.diMultiCh ??= 8; }
  e.label = nomeApp(e.type, testoDi(e.label));
}
const PEDATA = 30;   // APP SCALA_PEDATA_CM
/** APP scalaH + scalaLungh: la lunghezza automatica di una scala, dall'altezza della pedana (o del palco) che tocca */
function lunghezzaScala(it: Elemento, items: Elemento[], blocchi: unknown): number {
  const ng = it.ng;
  if (Number.isInteger(ng) && (ng as number) >= 1 && (ng as number) <= 8) return (ng as number) * PEDATA;
  const box = (e: Elemento, p: number) => { const r = rett(e), a = r.rot * Math.PI / 180, c = Math.abs(Math.cos(a)), sn = Math.abs(Math.sin(a)), hw = (r.w * c + r.d * sn) / 2 + p, hd = (r.w * sn + r.d * c) / 2 + p; return [r.x - hw, r.x + hw, r.y - hd, r.y + hd]; };
  const tocca = (a: number[], b: number[]) => a[0] <= b[1] && b[0] <= a[1] && a[2] <= b[3] && b[2] <= a[3];
  const mio = box(it, 0), x = n0(it.x), y = n0(it.y);
  let h = 0;
  for (const p of items) if (p !== it && G.pedane.has(p.type) && tocca(mio, box(p, 15))) h = Math.max(h, fin(p.h) ? p.h : 40);
  for (const b of Array.isArray(blocchi) ? blocchi as Record<string, unknown>[] : []) {
    if (!oggetto(b) || !(n0(b.h) > 0)) continue;
    const X = n0(b.x), Y = n0(b.y), X1 = X + n0(b.w), Y1 = Y + n0(b.d);
    if (!(x >= X && x <= X1 && y >= Y && y <= Y1) && tocca(mio, [X - 15, X1 + 15, Y - 15, Y1 + 15])) h = Math.max(h, n0(b.h));
  }
  h = h > 0 ? h : 40;
  const pedate = n0(it.gv) >= 2 ? Math.max(1, Math.min(13, Math.ceil(h / 20 - 1e-9)) - 1) : Math.max(1, Math.min(12, Math.round(h / 18)));
  return pedate * PEDATA;
}
/** APP scalaAdegua: le scale a lunghezza automatica (`dAuto`) seguono i gradini; il lato verso la pedana resta fermo. Solo quelle toccate, o la cui pedana è cambiata. */
function adeguaScale(prima: Elemento[], dopo: Elemento[], blocchi: unknown, toccati: Set<string>): Elemento[] {
  const era = new Map(prima.map((e) => [e.id, e])), out: Elemento[] = [];
  for (let giro = 0; giro < 4; giro++) for (const e of dopo) {   // più giri: allungandosi il centro si sposta e la scala può staccarsi da ciò che toccava (l'app rifà il conto a ogni disegno)
    if (e.type !== "scala" || e.locked || !fin(e.dAuto) || !fin(e.d) || Math.abs(e.d - e.dAuto) > 0.5) continue;
    const L = lunghezzaScala(e, dopo, blocchi), v = era.get(e.id);
    if (!toccati.has(e.id) && v && lunghezzaScala(v, prima, blocchi) === L) continue;
    if (Math.abs(e.d - L) >= 0.5) {
      const a = n0(e.rot) * Math.PI / 180, k = (L - e.d) / 2;
      e.x = Math.round(n0(e.x) - Math.sin(a) * k); e.y = Math.round(n0(e.y) + Math.cos(a) * k); e.d = L; if (!out.includes(e)) out.push(e);
    }
    e.dAuto = L;
  }
  return out;
}

/** la DI segue il suo strumento (APP diSyncPos): stesso scarto, ruotato con lui; la scatoletta non si gira */
function riportaDi(src: Elemento, di: Elemento): void {
  const [ox, oy] = src.diOff as number[], a = n0(src.rot) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  di.x = Math.round(n0(src.x) + ox * c - oy * s); di.y = Math.round(n0(src.y) + ox * s + oy * c);
}

/**
 * Applica le operazioni, in ordine, a una copia della scena.
 * `scena` = lo `stato` letto (`items`, `stage`, tutto il resto passa intatto) · `operazioni` = l'elenco grezzo del modello · `idMassimoNoto` = il numero più alto già usato altrove (altre scene, cronologia).
 */
export function applicaOperazioni(scena: unknown, operazioni: unknown, opz: { idMassimoNoto?: number } = {}): EsitoMotore {
  if (!oggetto(scena) || !Array.isArray(scena.items) || !scena.items.every((e) => oggetto(e) && typeof e.id === "string" && typeof e.type === "string")) return { ok: false, errori: [{ codice: "scena_non_valida", testo: "the scene has no readable list of elements" }] };
  const lette = leggiOperazioni(operazioni);
  if (!lette.ok) return lette;
  const ops = lette.operazioni, prima = scena.items as Elemento[], s = structuredClone(scena) as Scena;
  let items = s.items as Elemento[];
  const palco = palcoDi(s), W = palco.w, D = palco.d;
  const errori: Errore[] = [], righe: Riga[] = [], dettiSopra = new Set<string>(), riassunto: string[] = [], motivi: Motivo[] = [], proposte: PropostaMotore[] = [];
  const nominati = new Set<string>(), mossi = new Set<string>(), tolti = new Set<string>(), contati = new Set<string>(), aggiunti: string[] = [], toccati = new Set<string>();
  const primaPer = new Map(prima.map((e) => [e.id, e])), nomiTolti = new Map<string, string>();
  let prossimo = Math.max(idMassimo(scena), Math.floor(n0(opz.idMassimoNoto)), 0) + 1, righeListe = 0;
  const nuovoId = () => "i" + prossimo++;
  // ci si riferisce a un elemento sempre col nome che aveva PRIMA: è quello che la persona vede e ha detto
  const conNome = (e: Elemento) => nomiScritti(e) || (tab(e.type) as { nome?: string } | undefined)?.nome || "elemento";
  const nome = (e: Elemento) => `${nomiSicuri(primaPer.get(e.id) ?? e)} (${e.id})`, nomeIt = (e: Elemento) => conNome(primaPer.get(e.id) ?? e);
  let doppiaCambiata = false;
  const nomiChiesti = new Map<string, { id: string; k: "label" | "label2"; nome: string; operazione: number }>();
  const chiama = (e: Elemento, k: "label" | "label2", operazione: number) => nomiChiesti.set(`${k} ${e.id}`, { id: e.id, k, nome: testoDi(e[k]), operazione });
  const unoInMeno = new Map<string, "secondo" | "disegnato">();
  /** quante persone (o cose) sono: una postazione doppia sono due */
  const genteDi = (L: Elemento[]) => L.reduce((n, e) => n + Math.max(1, personeDi(e.type, e.doppia)), 0);
  const elenco = (L: Elemento[], f: (e: Elemento) => string, altri: (n: number) => string) => L.length <= 4 ? L.map(f).join(", ") : L.slice(0, 3).map(f).join(", ") + altri(L.length - 3);
  const inglese = (L: Elemento[], posto = false) => elenco(L, (e) => nome(e) + (posto ? `, ${dove(e, W, D)}` : ""), (n) => ` and ${n} more`);
  const italiano = (L: Elemento[]) => elenco(L, nomeIt, (n) => ` e altri ${n}`);
  const fuoriMisura = (x: number, y: number) => x < -LIMITI_MOTORE.fuoriPalcoCm || y < -LIMITI_MOTORE.fuoriPalcoCm || x > W + LIMITI_MOTORE.fuoriPalcoCm || y > D + LIMITI_MOTORE.fuoriPalcoCm;
  const rinumera = (e: Elemento) => { if (e.type === "vlnpost") { if (e.vsec != null) rinumeraViolini(items, e.vsec); } else rinumeraBase(items, baseNome(e.type)); };

  ops.forEach((o, i) => {
    const no = (codice: CodiceErrore, testo: string) => { errori.push({ codice, operazione: i, testo }); };
    let L: Elemento[] = [];
    if (o.op !== "aggiungi") {
      for (const id of o.id) {
        const t = items.filter((e) => e.id === id);
        if (t.length > 1) return no("id_doppio", `${pulisciTesto(id, 20)} is the id of more than one element: open and save the project in the editor once`);
        if (!t.length) return no("elemento_inesistente", `${pulisciTesto(id, 20)} is not an element of this scene${tolti.has(id) ? " any more (removed by an earlier operation)" : ""}`);
        L.push(t[0]);
      }
      o.id.forEach((id) => { nominati.add(id); toccati.add(id); });
    }
    if (o.op === "sposta") {
      const rackDi = (e: Elemento) => e.rackId == null ? undefined : items.find((x) => x.id === e.rackId && x.type === "rack");   // APP render: chi è nel rack sta dove sta il rack
      const solo = L.find((e) => { const k = rackDi(e); return k && !o.id.includes(k.id); });
      if (solo) return no("non_supportato", `sposta: ${solo.id} is mounted in rack ${testoDi(solo.rackId)} and moves with it: move the rack, or take the device out in the editor`);
      L = L.filter((e) => !rackDi(e));
      const xs = L.map((e) => n0(e.x)), ys = L.map((e) => n0(e.y)), meta = (v: number[]) => (Math.min(...v) + Math.max(...v)) / 2;
      const dx = o.dx ?? (o.x != null ? o.x - meta(xs) : 0), dy = o.dy ?? (o.y != null ? o.y - meta(ys) : 0);
      if (L.some((e) => fuoriMisura(n0(e.x) + dx, n0(e.y) + dy))) return no("numero_impossibile", `sposta: the new position is more than ${LIMITI_MOTORE.fuoriPalcoCm / 100} m away from the ${W}×${D} cm stage`);
      const rot = o.rot == null ? null : ((Math.round(o.rot) % 360) + 360) % 360, ids = new Set(o.id), cambiati: Elemento[] = [], era = new Map(L.map((e) => [e.id, { x: n0(e.x), y: n0(e.y) }]));
      for (const e of L) {
        const gira = rot !== null && ((n0(e.rot) % 360) + 360) % 360 !== rot;
        const v = { x: n0(e.x), y: n0(e.y) }, nx = dx ? Math.round(v.x + dx) : v.x, ny = dy ? Math.round(v.y + dy) : v.y;   // al centimetro, come l'app quando apre
        if (nx === v.x && ny === v.y && !gira) continue;
        if (nx !== v.x) e.x = nx;
        if (ny !== v.y) e.y = ny;
        if (gira) e.rot = rot;
        cambiati.push(e); mossi.add(e.id); contati.add(e.id);
        const di = e.diId ? items.find((x) => x.id === e.diId && (!x.diFor || x.diFor === e.id)) : undefined;
        if (di && !ids.has(di.id)) {   // la DI segue lo strumento
          if (Array.isArray(e.diOff) && e.diOff.length === 2 && e.diOff.every(fin)) riportaDi(e, di);
          else { di.x = Math.round(n0(di.x) + n0(e.x) - v.x); di.y = Math.round(n0(di.y) + n0(e.y) - v.y); }
          toccati.add(di.id);
        }
      }
      for (const di of L) {   // una DI spostata a mano resta lì: lo scarto si ricorda sullo strumento (APP diSaveOff), altrimenti l'app la riporta indietro
        const src = di.diFor ? items.find((x) => x.id === di.diFor && x.diId === di.id) : undefined;
        if (!src || !mossi.has(di.id)) continue;
        const a = -n0(src.rot) * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a), ex = n0(di.x) - n0(src.x), ey = n0(di.y) - n0(src.y);
        src.diOff = [Math.round(ex * c - ey * sn), Math.round(ex * sn + ey * c)];
      }
      if (!cambiati.length) return no("senza_effetto", "sposta: every element is already there");
      const condivise = new Set(cambiati.flatMap((e) => [testoDi(e.diId), e.id]).filter((id) => id && items.filter((x) => x.diId === id).length > 1));   // una copia che cita la DI dell'originale: per l'app la DI sta dove la mette l'ultimo che la cita (diSyncAll)
      if (condivise.size) for (const src of items) if (condivise.has(testoDi(src.diId)) && Array.isArray(src.diOff) && src.diOff.length === 2 && src.diOff.every(fin)) { const di = items.find((x) => x.id === src.diId); if (di) { riportaDi(src, di); toccati.add(di.id); } }
      for (const k of cambiati) if (k.type === "rack") for (const e of items) if (e.rackId === k.id) { e.x = k.x; e.y = k.y; toccati.add(e.id); }
      const di = cambiati.filter((e) => e.diId && !ids.has(testoDi(e.diId))).length;
      const primo = era.get(cambiati[0].id)!, ex = tondo(n0(cambiati[0].x) - primo.x), ey = tondo(n0(cambiati[0].y) - primo.y);   // ciò che è successo davvero, non ciò che è stato chiesto
      const quanto = spostamento(ex, ey), quantoIt = spostamento(ex, ey, true);
      righe.push({ azione: "sposta", elementi: cambiati.map((e) => e.id), testo: `${inglese(cambiati)}: ${[quanto && "moved " + quanto, rot !== null && `turned to ${rot}°`].filter(Boolean).join(", ")}${di ? " (its DI box follows)" : ""}; now ${dove(cambiati[0], W, D)}${cambiati.length > 1 ? " (the first one)" : ""}` });
      riassunto.push(`${italiano(cambiati)}: ${[quantoIt, rot !== null && `ruotato a ${rot}°`].filter(Boolean).join(", ")}`);
      return;
    }
    if (o.op === "togli") {
      const via = new Set(o.id);
      for (const e of L) nomiTolti.set(e.id, nomiScritti(e));
      // APP deleteSel: la DI legata va via con lo strumento, ma solo la SUA; una DI tolta a mano libera lo strumento
      for (const e of items) {
        if (e.diId && via.has(testoDi(e.diId))) { delete e.diId; delete e.diOff; }
        if (e.diId && via.has(e.id)) { const sua = items.find((x) => x.id === e.diId); if (sua && (!sua.diFor || sua.diFor === e.id)) via.add(sua.id); }
      }
      for (const e of items) if (e.diFor && via.has(testoDi(e.diFor))) via.add(e.id);
      // una copia tolta citava la DI dell'originale: la scatoletta torna accanto al suo strumento (l'app lo fa al primo disegno)
      for (const c of L) {
        const di = c.diId && !via.has(testoDi(c.diId)) ? items.find((x) => x.id === c.diId) : undefined;
        const sua = di?.diFor ? items.find((x) => x.id === di.diFor && x.diId === di.id && !via.has(x.id)) : undefined;
        if (di && sua && Array.isArray(sua.diOff) && sua.diOff.length === 2 && sua.diOff.every(fin)) riportaDi(sua, di);
      }
      const conLoro = items.filter((e) => via.has(e.id) && !o.id.includes(e.id));
      items = items.filter((e) => !via.has(e.id));
      s.items = items;
      righeListe += pulisciCollegamenti(s, items, [...L, ...conLoro]);
      for (const sez of new Set(L.filter((e) => e.type === "vlnpost" && e.vsec != null).map((e) => e.vsec))) rinumeraViolini(items, sez);
      for (const b of new Set(L.filter((e) => e.type !== "vlnpost" || e.vsec == null).map((e) => baseNome(e.type)))) rinumeraBase(items, b);
      via.forEach((id) => tolti.add(id));
      conLoro.forEach((e) => nomiTolti.set(e.id, nomiScritti(e)));
      const di = conLoro.length ? `, with ${conLoro.length === 1 ? "its DI box" : "their DI boxes"} (${conLoro.map((e) => e.id).join(", ")})` : "";
      righe.push({ azione: "togli", elementi: [...via], testo: `removed: ${inglese(L, true)}${genteDi(L) > L.length ? ` (${genteDi(L)} people)` : ""}${di}` });
      riassunto.push(`Tolto: ${italiano(L)}${conLoro.length ? " con la DI" : ""}`);
      return;
    }
    if (o.op === "aggiungi") {
      const { op: _op, tipo, x, y, ...resto } = o as Record<string, unknown> & { tipo: string; x: number; y: number };
      if (!tab(tipo)) return no("tipo_sconosciuto", `unknown tipo "${pulisciTesto(tipo, 40)}" (see tipi_elemento)`);
      if (cat(tipo)?.speciale) return no("non_supportato", "microphone zones are drawn in the editor");
      if (!cat(tipo) && !TIPI_IN_PIU.has(tipo)) return no("tipo_non_creabile", `"${tipo}" can be read but not added by the connector: it is added in the editor`);
      if (fuoriMisura(x, y)) return no("numero_impossibile", `aggiungi: (${Math.round(x)}, ${Math.round(y)}) is more than ${LIMITI_MOTORE.fuoriPalcoCm / 100} m away from the ${W}×${D} cm stage`);
      const { leggio, sedia, etichetta, ...e } = resto;   // leggio e sedia si scrivono sotto, nel campo giusto per il tipo
      if (etichetta != null && typeof etichetta !== "string") return no("operazione_non_valida", "aggiungi.etichetta: text");
      for (const [k, v] of [["leggio", leggio], ["sedia", sedia]]) if (v != null && typeof v !== "boolean") return no("operazione_non_valida", `aggiungi.${k}: true or false`);
      let nuovi: Elemento[];
      if (TIPI_IN_PIU.has(tipo)) {
        const altri = Object.keys(e).filter((k) => k !== "rot");
        if (altri.length) return no("non_supportato", `"${tipo}" does not take ${altri.join(", ")}`);
        nuovi = [{ id: "", type: tipo, x: Math.round(x), y: Math.round(y), rot: ((Math.round(n0(e.rot)) % 360) + 360) % 360, w: TABELLE[tipo].w!, d: TABELLE[tipo].d!, label: "" }];
      } else {   // lo stesso costruttore di crea_progetto, al centro di un palco grande: così valgono gli stessi controlli, misure, parti e DI
        const c = LIMITI.palcoMax / 2, r = costruisciDocumento({ titolo: "x", palco: { w: LIMITI.palcoMax, d: LIMITI.palcoMax }, elementi: [{ ...e, tipo, x: c, y: c }] });
        const pulito = (t: string) => t.replace(/^elementi\[0\]: /, "");
        if (!r.ok) return no("operazione_non_valida", "aggiungi: " + r.dettagli.map(pulito).join("; "));
        if (r.avvisi.length) return no("senza_effetto", "aggiungi: " + r.avvisi.map(pulito).join("; "));   // un'opzione ignorata non è un «fatto»
        nuovi = (r.documento.variants[0].state.items as Elemento[]).map((n) => ({ ...n, x: Math.round(n0(n.x) - c + x), y: Math.round(n0(n.y) - c + y) }));
      }
      if (items.length + nuovi.length > LIMITI_MOTORE.elementiScena) return no("troppi_elementi", `the scene would have more than ${LIMITI_MOTORE.elementiScena} elements`);
      const [it, di] = nuovi, base = baseNome(tipo);
      it.id = nuovoId();
      // il nome, come la posa dal catalogo dell'app (addItem, addViolin): il numero dopo i posti già usati, e i nomi degli altri NON si toccano (nelle formazioni salvate i violini vanno dall'ultimo al primo: rinumerarli scambierebbe le persone)
      const violino = tipo === "vlnpost" && it.vsec != null, radice = violino ? `Violino ${romano(it.vsec)}` : base, posto = violino ? postiViolini(items, it.vsec) : postiUsati(items, base);
      it.label = typeof etichetta === "string" ? pulisciTesto(etichetta, LIMITI.etichetta) : tipo === "corista" ? `Corista ${massimo(items, /^(?:Voce|Corista)\s+(\d+)$/) + 1}` : base ? `${radice} ${posto + 1}` : testoDi(it.label);
      if (it.doppia === true && base) {
        delete it.primoDx; delete it.primoSx;   // quelli del documento appena costruito valevano per il suo nome
        if (typeof etichetta !== "string" && ARCHI_PRIMO_DX.has(tipo)) coppiaNasce(it, items);
        if (!it.label2) it.label2 = `${radice} ${posto + 2}`;
        else if (coppiaInversa(it)) { it.label = `${radice} ${posto + 2}`; it.label2 = `${radice} ${posto + 1}`; }
      }
      items.push(it);
      if (di) { di.id = nuovoId(); di.diFor = it.id; it.diId = di.id; di.label = `DI ${massimo(items, /^DI\s+(\d+)$/) + 1}`; items.push(di); }
      for (const [k, v] of [["leggio", leggio], ["sedia", sedia]] as const) {
        if (typeof v !== "boolean") continue;
        let perche: string | null = null;
        conMisura(it, () => { perche = accendi(it, k, v); });
        if (!perche && (quanti(it, k) > 0) !== v) perche = `${k} has no effect on this type`;
        if (perche) return no("senza_effetto", `aggiungi.${k}: ${perche}`);
      }
      nuovi.forEach(formaApp);
      if (typeof etichetta === "string") chiama(it, "label", i);
      nuovi.forEach((n) => { aggiunti.push(n.id); toccati.add(n.id); });
      contati.add(it.id);   // con la sua DI vale uno
      righe.push({ azione: "aggiungi", elementi: nuovi.map((n) => n.id), testo: `added: ${nome(it)}, ${dove(it, W, D)}, at x ${it.x}, y ${it.y}${it.rot ? `, turned to ${it.rot}°` : ""}${di ? `, with its DI box (${di.id})` : ""}` });
      riassunto.push(`Aggiunto: ${nomeIt(it)}${di ? " con la DI" : ""}`);
      if (tab(tipo)?.mus) proposte.push({ codice: "ascolto_da_chiedere", elementi: [], per: [it.id], testo: `no monitor, in-ear or microphone was added for ${nome(it)}: ask how this person listens and is miked, if it matters` });
      return;
    }
    // ── cambia
    const fatto: string[] = [], fattoIt: string[] = [];
    const dico = (en: string, it: string) => { if (!fatto.includes(en)) { fatto.push(en); fattoIt.push(it); } };
    const cambiati = new Set<Elemento>();
    for (const e of L) {
      const chi = `${e.id} (${e.type})`, t = tab(e.type), prec = JSON.stringify(e);
      if (o.etichetta !== undefined) { e.label = nomeApp(e.type, pulisciTesto(o.etichetta, LIMITI.etichetta)); chiama(e, "label", i); dico("label changed", `si chiama «${pulisciTesto(e.label, 60)}»`); }
      for (const k of ["leggio", "sedia"] as const) {
        const v = o[k];
        if (v === undefined || (quanti(e, k) > 0) === v) continue;   // già così
        let perche: string | null = null;
        conMisura(e, () => { perche = accendi(e, k, v); });
        if (!perche && (quanti(e, k) > 0) !== v) perche = "the drawing would not change for this element";
        if (perche) return no("senza_effetto", `cambia.${k} on ${chi}: ${perche}`);
        dico(k === "leggio" ? `music stand ${v ? "added" : "removed"}` : `seat ${v ? "added" : "removed"}`, k === "leggio" ? (v ? "con il leggio" : "senza leggio") : (v ? "con la seduta" : "senza seduta"));
      }
      if (o.doppia !== undefined || o.sep !== undefined) {
        if (!t?.post && !(t?.dt && o.doppia === undefined)) return no("non_supportato", `cambia.doppia on ${chi}: only string stands can be shared by two players`);
        const min = (t.post ?? t.dt)!.min, era = e.doppia === true;
        if (o.doppia === true && !era && fiato(e.type)) return no("non_supportato", `cambia.doppia on ${chi}: ${MSG_FIATO_A_DUE}`);
        if (o.sep !== undefined && (o.sep < min || o.sep > SOGLIE.persona_sep_max_cm.v)) return no("numero_impossibile", `cambia.sep: distance between the two players, ${min}-${SOGLIE.persona_sep_max_cm.v} cm for ${e.type}`);
        if (o.doppia !== undefined && o.doppia !== era) {
          e.doppia = o.doppia;
          if (o.doppia) e.sep = Math.max(min, fin(e.sep) && e.sep ? e.sep : min);
          dico(o.doppia ? "now two players at one music stand" : "now one player", o.doppia ? "postazione doppia" : "postazione singola");
        }
        if (o.sep !== undefined) {
          if (t.post && e.doppia !== true) return no("senza_effetto", `cambia.sep on ${chi}: it only applies to a stand shared by two players (doppia: true)`);
          if (e.sep !== o.sep) { e.sep = o.sep; dico(`players ${o.sep} cm apart`, `${o.sep} cm fra i due`); }
        }
        if (JSON.stringify(e) !== prec) { const m = misuraPostazione(e); if (m) { e.w = m[0]; e.d = m[1]; } }
        if (o.doppia !== undefined && o.doppia !== era) {
          if (era) unoInMeno.set(e.id, "secondo");
          else coppiaNasce(e, items);
          rinumera(e);
          doppiaCambiata = true;
        }
      }
      if (o.etichetta2 !== undefined) {
        if (e.doppia !== true) return no("senza_effetto", `cambia.etichetta2 on ${chi}: only a stand shared by two players has a second name`);
        e.label2 = nomeApp(e.type, pulisciTesto(o.etichetta2, LIMITI.etichetta)); chiama(e, "label2", i); dico("second player's label changed", `il secondo si chiama «${pulisciTesto(e.label2, 60)}»`);
      }
      if (o.h !== undefined) {
        if (!G.pedane.has(e.type)) return no("non_supportato", `cambia.h on ${chi}: only risers have a height`);
        if (o.h < 0 || o.h > 200) return no("numero_impossibile", "cambia.h: height of a riser in cm, between 0 and 200");
        if (e.h !== o.h) { const da = fin(e.h) ? `${e.h} → ` : ""; e.h = o.h; dico(`height ${da}${o.h} cm`, `altezza ${da}${o.h} cm`); }
      }
      if (o.w !== undefined || o.d !== undefined) {
        if (!cat(e.type)?.ridimensionabile) return no("non_supportato", `cambia.w/d on ${chi}: this type cannot be resized`);
        for (const v of [o.w, o.d]) if (v !== undefined && (v < LIMITI.misuraMin || v > LIMITI.misuraMax)) return no("numero_impossibile", `cambia: w and d between ${LIMITI.misuraMin} and ${LIMITI.misuraMax} cm`);
        const da = `${n0(e.w)}×${n0(e.d)}`;
        if (o.w !== undefined) e.w = o.w;
        if (o.d !== undefined) { e.d = o.d; delete e.dAuto; }
        if (da !== `${e.w}×${e.d}`) dico(`size ${da} → ${e.w}×${e.d} cm`, `misura ${da} → ${e.w}×${e.d} cm`);
      }
      if (o.parti !== undefined) {
        const ctl = catParti(e.type)?.controlli;
        if (!ctl) return no("non_supportato", `cambia.parti on ${chi}: this type has no parts`);
        const chiavi = Object.keys(o.parti);
        for (const k of chiavi) {
          const err = parteNonValida(ctl.find((c) => c.chiave === k), k, o.parti[k], ctl.map((c) => c.chiave));
          if (err) return no("operazione_non_valida", `cambia.${err}`);
          if (k === "count" && !cat(e.type)) return no("non_supportato", `cambia.parti.count on ${chi}: the number of drums of this older type is changed in the editor`);
        }
        const diverse = chiavi.filter((k) => (oggetto(e.parts) ? e.parts : {})[k] !== o.parti![k]);
        if (diverse.includes("mus") && o.parti.mus === false) unoInMeno.set(e.id, "disegnato");
        if (diverse.length) { conMisura(e, () => { for (const k of diverse) parti(e)[k] = o.parti![k]; }); dico(`parts: ${diverse.map((k) => `${k} ${o.parti![k]}`).join(", ")}`, "pezzi cambiati"); }
      }
      if (JSON.stringify(e) !== prec) cambiati.add(e);
    }
    if (!cambiati.size) return no("senza_effetto", "cambia: every element is already like that");
    L = [...cambiati];
    L.forEach((e) => contati.add(e.id));
    righe.push({ azione: "cambia", elementi: L.map((e) => e.id), testo: `${inglese(L, true)}: ${fatto.join(", ")}` });
    // l'etichetta nuova si legge già nella frase: il soggetto è il nome di prima
    const chi = L.length === 1 && o.doppia === false && unoInMeno.get(L[0].id) === "secondo" ? `, resta ${pulisciTesto((primaPer.get(L[0].id) ?? L[0]).label, 60) || "il primo"}` : "";
    riassunto.push(`${italiano(L)}: ${fattoIt.join(", ")}${chi}`);
  });
  // un nome chiesto resta quello chiesto: una rinumerazione successiva nella stessa richiesta (`rinumeraViolini` riscrive sempre il secondo nome) non lo cancella; se non può restare è un errore, mai un «fatto»
  for (const { id, k, nome: voluto, operazione } of nomiChiesti.values()) {
    const e = items.find((x) => x.id === id);
    if (!e) continue;   // tolto da un'operazione successiva: lo dice «toglie»
    if (k === "label2" && e.doppia !== true) { errori.push({ codice: "senza_effetto", operazione, testo: `cambia.etichetta2 on ${id} (${e.type}): a later operation leaves one player at this stand, so the second name would be lost` }); continue; }
    e[k] = voluto;
    primoDxSegue(e);
  }
  if (errori.length) return { ok: false, errori: errori.slice(0, 12) };
  const scale = ops.length ? adeguaScale(prima, items, oggetto(s.stage) ? s.stage.blocks : null, toccati) : [];
  scale.forEach((e) => toccati.add(e.id));
  if (scale.length) {
    righe.push({ azione: "cambia", elementi: scale.map((e) => e.id), testo: `${inglese(scale)}: length follows the steps, as in the editor (now ${scale[0].d} cm${scale.length > 1 ? " for the first one" : ""})` });
    riassunto.push(`${italiano(scale)}: lunghezza secondo i gradini`);
  }

  const contiPrima = contiDi(scena, prima), contiDopo = ops.length ? contiDi(s, items) : { ...contiPrima };
  const differenze: Record<string, [number, number]> = {};
  for (const k of new Set([...Object.keys(contiPrima), ...Object.keys(contiDopo)])) if ((contiPrima[k] ?? 0) !== (contiDopo[k] ?? 0)) differenze[k] = [contiPrima[k] ?? 0, contiDopo[k] ?? 0];
  const dopoPer = new Map(items.map((e) => [e.id, e]));

  // ── numeri cambiati, e scritte che citano un nome vecchio
  const cambiaNome = (e: Elemento, k: "label" | "label2") => { const a = primaPer.get(e.id); return !!a && (k === "label" || (a.doppia === true && e.doppia === true && !!testoDi(a.label2))) && testoDi(a[k]) !== testoDi(e[k]); };
  const chiesto = (e: Elemento, k: "etichetta" | "etichetta2") => ops.some((o) => o.op === "cambia" && o[k] !== undefined && o.id.includes(e.id));
  const rinominati = items.filter((e) => cambiaNome(e, "label") || cambiaNome(e, "label2")), rinum = rinominati.filter((e) => (cambiaNome(e, "label") && !chiesto(e, "etichetta")) || (cambiaNome(e, "label2") && !chiesto(e, "etichetta2")));
  if (rinum.length) {
    const da = (e: Elemento) => `${nomiSicuri(primaPer.get(e.id)!)} → ${nomiSicuri(e)}`;
    righe.push({ azione: "rinumera", elementi: rinum.map((e) => e.id), testo: `renumbered, as the editor does: ${rinum.slice(0, 6).map(da).join(", ")}${rinum.length > 6 ? ` and ${rinum.length - 6} more` : ""}` });
    riassunto.push(`Cambiano nome: ${elenco(rinum, (e) => `${nomeIt(e)} → ${conNome(e)}`, (n) => ` e altri ${n}`)}`);
    if (doppiaCambiata) motivi.push({ codice: "rinomina_altri", elementi: rinum.map((e) => e.id), testo: `the editor renumbers the section in the order the players were added, so these names change: ${rinum.slice(0, 6).map(da).join(", ")}${rinum.length > 6 ? ` and ${rinum.length - 6} more` : ""}` });   // togliendo un elemento si chiede già
  }
  const numeriMossi = new Map<string, Set<number>>();   // per base: i numeri che ora vogliono dire un'altra persona, o nessuno
  const senzaUno = [...unoInMeno].filter(([id, k]) => k === "secondo" && dopoPer.has(id) && dopoPer.get(id)!.doppia !== true && primaPer.has(id)).map(([id]) => primaPer.get(id)!);   // il secondo che se ne va
  const spariti = [...rinum.map((x) => primaPer.get(x.id)!), ...[...tolti].map((id) => primaPer.get(id)!).filter(Boolean)];
  for (const e of [...spariti, ...[...spariti, ...senzaUno].filter((x) => x.doppia === true).map((x) => ({ ...x, label: x.label2 }))]) {
    const b = baseNome(e.type), m = b ? /(\d+)$/.exec(nomeSicuro(e)) : null;
    if (m && nomeSicuro(e) === testoDi(e.label)) (numeriMossi.get(b) ?? numeriMossi.set(b, new Set()).get(b)!).add(Number(m[1]));
  }
  const vecchiNomi = [...rinominati, ...[...tolti].map((id) => primaPer.get(id)!).filter(Boolean)].flatMap((e) => { const a = primaPer.get(e.id); return a ? [a.label, a.doppia === true ? a.label2 : ""] : []; }).concat(senzaUno.map((e) => e.label2)).map((l) => testoDi(l).trim())
    .filter((n) => n && !items.some((e) => { const a = primaPer.get(e.id); return !!a && ((testoDi(e.label).trim() === n && testoDi(a.label).trim() === n) || (e.doppia === true && testoDi(e.label2).trim() === n && testoDi(a.label2).trim() === n)); }));
  const daCorreggere = items.filter((e) => primaPer.has(e.id) && !rinominati.includes(e) && !e.diFor && (vecchiNomi.some((n) => testoDi(e.label).trim() !== n && cita(e, n)) || [...numeriMossi].some(([b, ns]) => baseNome(e.type) !== b && numeriCitati(testoDi(e.label), b).some((n) => ns.has(n)))));
  if (daCorreggere.length) proposte.push({ codice: "scritta_da_correggere", elementi: daCorreggere.map((e) => e.id), per: [...new Set([...rinominati.map((e) => e.id), ...tolti, ...senzaUno.map((e) => e.id)])], testo: "these labels still use a name or number that changed: read them in dati_utente and offer to correct them" });

  // ── gruppi dell'editor: «si selezionano e si muovono insieme» (APP groupMembers). Nominarne solo una parte è un dubbio
  const inSposta = new Set(ops.flatMap((o) => o.op === "sposta" ? o.id : [])), delGruppo = new Set<string>();
  const scarto = (id: string) => { const e = primaPer.get(id), d = dopoPer.get(id); return e && d ? { dx: tondo(n0(d.x) - n0(e.x)), dy: tondo(n0(d.y) - n0(e.y)) } : { dx: 0, dy: 0 }; };
  const opSposta = (id: string[], { dx, dy }: { dx: number; dy: number }): Operazione | undefined => (dx || dy) && id.length <= LIMITI_MOTORE.idPerOperazione ? { op: "sposta", id, ...(dx ? { dx } : {}), ...(dy ? { dy } : {}) } : undefined;
  for (const g of new Set([...mossi, ...tolti].filter((id) => nominati.has(id)).map((id) => primaPer.get(id)?.grp).filter(Boolean))) {
    const membri = prima.filter((e) => e.grp === g), via = membri.filter((e) => tolti.has(e.id)), mossiQui = membri.filter((e) => mossi.has(e.id));
    const resta = membri.filter((e) => !tolti.has(e.id) && !inSposta.has(e.id) && !(e.diFor && mossi.has(testoDi(e.diFor))));
    const insieme = membri.filter((e) => !tolti.has(e.id) && inSposta.has(e.id) && !e.diFor).map((e) => ({ id: e.id, ...scarto(e.id) }));
    if (insieme.some((v) => Math.abs(v.dx - insieme[0].dx) > 1 || Math.abs(v.dy - insieme[0].dy) > 1)) motivi.push({ codice: "gruppo_spezzato", elementi: insieme.map((v) => v.id), testo: `${insieme.map((v) => v.id).slice(0, 12).join(", ")} are one group made in the editor and would move by different amounts: ask whether the group should be taken apart` });
    if (!resta.length) continue;
    const ids = resta.map((e) => e.id), per = (via.length ? via : mossiQui).map((e) => e.id);
    ids.forEach((id) => delGruppo.add(id));
    const operazione: Operazione | undefined = via.length ? { op: "togli", id: ids } : opSposta(ids, scarto(per[0]));
    motivi.push({ codice: "gruppo_spezzato", elementi: [...per, ...ids], testo: `${per.join(", ")} belong${per.length === 1 ? "s" : ""} to a group made in the editor with ${ids.slice(0, 12).join(", ")}${ids.length > 12 ? ` and ${ids.length - 12} more` : ""}, which ${via.length ? "stay" : "did not move"}: ask whether to ${via.length ? "remove" : "move"} the whole group` });
    proposte.push({ codice: "gruppo", elementi: ids, per, testo: `the rest of the group: ${via.length ? "remove" : "move"} it too?`, ...(operazione ? { operazione } : {}) });
  }

  // ── ciò che sta accanto: solo proposto, una volta sola per elemento (due proposte uguali accettate insieme lo sposterebbero del doppio)
  const proposti = new Set<string>();
  for (const id of nominati) {
    const e = primaPer.get(id), via = tolti.has(id), dove1 = scarto(id);
    if (!e || (!via && !dove1.dx && !dove1.dy)) continue;
    const op = (ids: string[]): Operazione | undefined => via ? { op: "togli", id: ids } : opSposta(ids, dove1);
    const conOp = (ids: string[]) => { const o = op(ids); return o ? { operazione: o } : {}; };
    const esclusi = new Set([...nominati, ...tolti, ...delGruppo]);
    for (const g of vicini(prima, e, new Set([...esclusi, ...proposti]))) {
      g.ids.forEach((x) => proposti.add(x));
      proposte.push({ codice: g.codice, elementi: g.ids, per: [id], testo: `${g.testo} ${g.ids.join(", ")} next to ${nome(e)} ${via ? "stays on the stage" : "did not move"}: ask whether to ${via ? "remove" : "move"} it too`, ...conOp(g.ids) });
    }
    if (!G.pedane.has(e.type)) continue;
    const sopra = prima.filter((x) => x !== e && !x.diFor && !G.pedane.has(x.type) && !esclusi.has(x.id) && dentro(rett(e), n0(x.x), n0(x.y))).map((x) => x.id);
    if (!sopra.length) continue;
    sopra.forEach((x) => dettiSopra.add(x));
    motivi.push({ codice: "pedana_con_sopra", elementi: [id, ...sopra], testo: `${sopra.length} element(s) stand on riser ${id}: ${via ? "without it they are on the floor" : "should they move with it?"}` });
    const nuoviIds = sopra.filter((x) => !proposti.has(x));
    if (!nuoviIds.length) continue;
    nuoviIds.forEach((x) => proposti.add(x));
    proposte.push({ codice: "sopra_la_pedana", elementi: nuoviIds, per: [id], testo: `${nuoviIds.length} element(s) stand on riser ${id} and ${via ? "stay, now on the floor" : "did not move with it"}`, ...(via ? {} : conOp(nuoviIds)) });
  }
  if (tolti.size && Array.isArray(s.cambi)) {
    const t = JSON.stringify(s.cambi), ids = [...tolti].filter((id) => t.includes(JSON.stringify(id)));
    if (ids.length) proposte.push({ codice: "cambio_di_palco", elementi: ids, per: ids, testo: "the stage changes of this scene still mention the removed elements: they are edited in the editor" });
  }

  // ── motivi per chiedere
  const persona = (e: Elemento) => !!tab(e.type)?.mus || e.type === "direttore";
  const via = [...tolti].filter((id) => nominati.has(id)).map((id) => primaPer.get(id)!).filter(Boolean);
  const senza = [...unoInMeno].filter(([id]) => !tolti.has(id) && primaPer.has(id) && (dopoPer.get(id)!.doppia !== true)).map(([id, k]) => ({ e: primaPer.get(id)!, k }));
  if (tolti.size || senza.length) {
    const basi = new Set(via.map((e) => baseNome(e.type) || e.type));
    const simili = prima.filter((e) => !tolti.has(e.id) && !e.diFor && basi.has(baseNome(e.type) || e.type)).map((e) => e.id);
    const persone = genteDi(via), cosa = [
      ...(tolti.size ? [`removes ${tolti.size} element(s)${persone > via.length ? `, ${persone} people` : ""}: ${inglese(via, true)}`] : []),
      ...senza.slice(0, 6).map(({ e, k }) => k === "secondo" ? `removes one person from ${nome(e)}: the second player goes, the first one stays (both names in dati_utente)` : `removes the player drawn at ${nome(e)}`),
      ...(senza.length > 6 ? [`and one person at ${senza.length - 6} more elements`] : []),
    ];
    motivi.unshift({ codice: "toglie", elementi: [...tolti, ...senza.map(({ e }) => e.id)], testo: cosa.join("; "), ...(simili.length ? { simili: simili.slice(0, 20) } : {}) });
  }
  const restano = [...contati].filter((id) => !tolti.has(id)), quantiTocca = restano.length + (restano.length ? genteDi(via) : 0);   // chi viene tolto conta a persone; se si toglie soltanto, lo dice già «toglie»
  if (quantiTocca > LIMITI_MOTORE.toccatiSenzaChiedere) motivi.push({ codice: "molti_elementi", elementi: [...restano, ...(restano.length ? via.map((e) => e.id) : [])], testo: `changes ${restano.length} elements in one go${quantiTocca > restano.length ? ` and removes ${quantiTocca - restano.length} people or objects` : ""}` });
  const doppie = [...new Set(ops.flatMap((o) => o.op === "cambia" && o.etichetta !== undefined && o.etichetta2 === undefined && o.doppia !== false ? o.id : []))].map((id) => primaPer.get(id)).filter((e): e is Elemento => e?.doppia === true);
  if (doppie.length) motivi.push({ codice: "quale_dei_due", elementi: doppie.map((e) => e.id), testo: `${inglese(doppie)}: two people share this stand and etichetta renames the first one; ask which of the two is meant (etichetta2 renames the second)` });
  // una pedana senza nome fra tre, due fra quattro: quali? Non si chiede per ciò che sta accanto a una persona nominata, o nel suo gruppo: si sa già qual è
  const accanto = new Set<string>();
  for (const id of nominati) { const e = primaPer.get(id); if (e && persona(e)) vicini(prima, e, new Set()).forEach((g) => g.ids.forEach((x) => accanto.add(x))); }
  const anonimi = new Map<string, Elemento[]>();
  for (const id of nominati) {
    const e = primaPer.get(id);
    if (!e || e.diFor || nomiScritti(e) || accanto.has(id) || (e.grp && prima.some((x) => x !== e && x.grp === e.grp && nominati.has(x.id) && nomiScritti(x)))) continue;
    (anonimi.get(e.type) ?? anonimi.set(e.type, []).get(e.type)!).push(e);
  }
  for (const [tipo, L] of anonimi) {
    const altri = prima.filter((x) => x.type === tipo && !nominati.has(x.id) && !x.diFor), qui = (x: Elemento) => `${x.id} (${dove(x, W, D)})`;
    if (altri.length) motivi.push({ codice: "senza_nome", elementi: L.map((e) => e.id), simili: altri.slice(0, 20).map((x) => x.id), testo: `${L.slice(0, 6).map(qui).join(", ")}${L.length > 6 ? ` and ${L.length - 6} more` : ""}: ${tipo} without a label, and there are ${altri.length} more of the same type: ${altri.slice(0, 6).map(qui).join(", ")}: ask which ${L.length === 1 ? "one is" : "ones are"} meant, unless the person already said where` });
  }
  const bloccati = prima.filter((e) => nominati.has(e.id) && e.locked === true);
  if (bloccati.length) motivi.push({ codice: "elemento_bloccato", elementi: bloccati.map((e) => e.id), testo: `${bloccati.length} element(s) were locked in the editor on purpose` });
  const perNome = new Map<string, Elemento[]>();
  for (const e of prima) { const k = testoDi(e.label).trim().toLowerCase(); if (k) (perNome.get(k) ?? perNome.set(k, []).get(k)!).push(e); }
  for (const g of perNome.values()) {
    const si = g.filter((e) => nominati.has(e.id)), altri = g.filter((e) => !nominati.has(e.id));
    if (si.length && altri.length) motivi.push({ codice: "etichetta_uguale", elementi: si.map((e) => e.id), simili: altri.map((e) => e.id), testo: `${si.map((e) => `${e.id} (${e.type}, ${dove(e, W, D)})`).join(", ")} has the same label as ${altri.slice(0, 6).map((e) => `${e.id} (${e.type}, ${dove(e, W, D)})`).join(", ")}: ask which one is meant` });
  }
  // la quota sotto i piedi di OGNUNO, anche di chi non si è mosso (pedana girata, ristretta, spostata, aggiunta); il solo cambio di altezza non conta: è ciò che è stato chiesto
  const quota = (L: Elemento[], e: Elemento) => Math.max(0, ...L.filter((p) => G.pedane.has(p.type) && dentro(rett(p), n0(e.x), n0(e.y))).map((p) => n0((dopoPer.get(p.id) ?? p).h)));
  // le cose (ampli, spie, sedie, leggii, microfoni) contano se è la pedana a mancare sotto di loro, non se le ha spostate la persona
  const cosa = (e: Elemento) => { const t = tab(e.type); return !!t && !mossi.has(e.id) && !delGruppo.has(e.id) && !e.diFor && e.rackId == null && !G.pedane.has(e.type) && (VERSIONE_CATEGORIE.includes(t.cat) || SEDUTE.has(e.type) || G.spie.has(e.type) || G.mic.has(e.type)); };
  const cambiaPedana = prima.filter((a) => { const b = dopoPer.get(a.id); if (!b || dettiSopra.has(a.id) || !(persona(a) || cosa(a))) return false; const q0 = quota(prima, a), q1 = quota(items, b); return persona(a) ? q0 !== q1 : q1 < q0; });
  if (cambiaPedana.length) {
    const gente = cambiaPedana.filter(persona), cose = cambiaPedana.filter((e) => !persona(e));
    motivi.push({ codice: "cambia_pedana", elementi: cambiaPedana.map((e) => e.id), testo: [gente.length ? `${inglese(gente)} would be at a different height (on or off a riser)` : "", cose.length ? `${inglese(cose)} would no longer stand on the riser` : ""].filter(Boolean).join("; ") });
  }

  const guardati = new Set([...toccati, ...proposte.flatMap((p) => p.elementi)]);
  const { nuovi: trovati, lievi } = !ops.length ? { nuovi: [], lievi: [] } : avvisiNuovi([...avvisiDi(scena, prima, guardati), ...addosso(prima, toccati)], [...avvisiDi(s, items, guardati), ...addosso(items, toccati)], primaPer, dopoPer, palco);
  const girati = ops.length ? items.filter((e) => toccati.has(e.id) && microfonoGirato(items, e, palco) && !(primaPer.has(e.id) && microfonoGirato(prima, primaPer.get(e.id)!, palco))) : [];
  // C20 guarda solo il primo nome: qui i nomi chiesti contro i secondi nomi, e i secondi contro tutti
  const omonimi = new Map<string, Trovato>(), persone20 = items.filter((x) => tab(x.type)?.mus && tab(x.type)?.persona);
  for (const { id, k, nome: voluto } of nomiChiesti.values()) {
    const e = dopoPer.get(id), n = voluto.trim().toLowerCase();
    if (!e || !persone20.includes(e)) continue;
    if (!n) { if (k === "label2") omonimi.set(id, { id: "C20", elementi: [id], cosa: `the second player at ${id} (${e.type}) has no name`, atteso: "a label for every musician" }); continue; }
    for (const x of persone20) for (const kx of ["label", "label2"] as const) {
      if ((x === e && kx === k) || (k === "label" && kx === "label") || (kx === "label2" && x.doppia !== true) || testoDi(x[kx]).trim().toLowerCase() !== n) continue;
      const el = [...new Set([id, x.id])];
      omonimi.set([...el].sort().join(), { id: "C20", elementi: el, cosa: x === e ? `the two players at ${id} have the same name` : `${id} and ${x.id} have a player with the same name`, atteso: "a different name for every musician" });
    }
  }
  const contatti = ops.length ? contattiPersone(items, toccati, primaPer) : { nuovi: [], lievi: [] };
  for (const e of ops.length ? items.filter((x) => toccati.has(x.id)) : []) {   // l'app ammette un microfono che guarda un altro musicista: non è una domanda, ma si dice
    const m = mira(items, e, palco), v = primaPer.get(e.id), m0 = v ? mira(prima, v, palco) : null;
    if (m && !m.giusta && m.davanti && (!v || m0?.giusta)) righe.push({ azione: "nota", elementi: [e.id, m.vicina.id, m.davanti.id], testo: `${e.id} (${e.type}) no longer points at its nearest source ${nome(m.vicina)}: it now points towards ${nome(m.davanti)}` });
  }
  const nuovi: Trovato[] = !ops.length ? [] : [
    ...trovati, ...omonimi.values(), ...contatti.nuovi, ...altriFuori(primaPer, items, toccati, palco), ...schemaCorni(prima, items, mossi),
    ...girati.map((e) => ({ id: "microfono_girato", elementi: [e.id], cosa: `${e.id} (${e.type}) has its back to every player and singer within 4.5 m`, atteso: "microphones point at their source" })),
  ];
  const stretti = [...contatti.lievi, ...lievi];
  if (stretti.length) righe.push({ azione: "nota", elementi: [...new Set(stretti.flatMap((x) => x.elementi))], testo: `closer than before: ${stretti.slice(0, 4).map((x) => `${x.elementi.join(" and ")} ${x.da < 1 ? `now overlap by ${x.a} cm` : `overlap by ${x.a} cm (it was ${x.da})`}`).join(", ")}${stretti.length > 4 ? ` and ${stretti.length - 4} more pairs` : ""}` });
  for (const t of nuovi.slice(0, 12)) motivi.push({ codice: t.id === "C02" ? "si_toccano" : t.id === "C03" ? "fuori_palco" : "avviso", elementi: t.elementi, regola: t.id, testo: t.cosa + (t.misura ? ` (${t.misura})` : "") });
  if (nuovi.length > 12) motivi.push({ codice: "avviso", elementi: [], testo: `${nuovi.length - 12} more new warnings (see avvisi_nuovi)` });

  // ── etichette degli elementi citati: testo delle persone, a parte
  const citati = new Set([...righe, ...motivi, ...proposte, ...nuovi].flatMap((r) => [...r.elementi, ...((r as Motivo).simili ?? []), ...((r as PropostaMotore).per ?? [])]));
  const etichette: Record<string, string> = {}, etichettePrima: Record<string, string> = {};
  for (const id of citati) {
    const ora = nomiScritti(dopoPer.get(id)), era = nomiTolti.get(id) ?? nomiScritti(primaPer.get(id));
    if (ora) etichette[id] = ora;
    if (primaPer.has(id) && era && era !== ora) etichettePrima[id] = era;
  }
  return {
    ok: true, stato: s, nessun_cambiamento: !ops.length, operazioni: ops, cambia: righe, conti: { prima: contiPrima, dopo: contiDopo, differenze },
    avvisi_nuovi: nuovi, chiedi: motivi, proposte, aggiunti: aggiunti.filter((id) => !tolti.has(id)), tolti: [...tolti], toccati: [...toccati], righe_liste_tolte: righeListe,
    dati_utente: { etichette, ...(Object.keys(etichettePrima).length ? { etichette_prima: etichettePrima } : {}) },
    riassunto: accorcia(riassunto),
  };
}

// ── codice di conferma ───────────────────────────────────────────────────────────────────────────────────────────────
export type ContestoConferma = { progetto: string; scena: string; /** `versione_scena` letta */ versione: string; /** dove si scrive (in sede, versione nuova, alternativa…): se cambia, serve un'altra anteprima */ dove?: string };
/** 16 cifre esadecimali che valgono per QUELLE operazioni, in quell'ordine, su quella versione di quella scena e con questa versione del motore.
 *  Si calcola sulle operazioni già lette: l'ordine dei campi non conta, un numero o un id diverso sì. Con operazioni malformate: null. */
export async function codiceConferma(c: ContestoConferma, operazioni: unknown): Promise<string | null> {
  const l = leggiOperazioni(operazioni);
  if (!l.ok) return null;
  const testo = JSON.stringify([VERSIONE_MOTORE, c.progetto, c.scena, c.versione, c.dove ?? null, l.operazioni]);
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(testo)));
  return Array.from(h.slice(0, 8), (b) => b.toString(16).padStart(2, "0")).join("");
}
