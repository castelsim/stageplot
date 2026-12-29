// supabase/functions/_shared/mcp-documento.ts
//
// SERVER MCP — il documento di un progetto, costruito e controllato SENZA caricare l'app (app.js pesa 4,7 MB e una
// Edge Function ha 2 secondi di CPU a richiesta). Modulo PURO: niente rete, niente database, niente Deno.
//
// I tipi validi vengono da `mcp-tipi.json`, generato da `node build.mjs` guardando i motori veri dell'app; il formato del
// documento è quello di `documentEnvelope`/`prepareDoc` (`{_doc:1, _v, active, variants:[{id,name,state}]}`). Il controllo vero
// lo fa `test/engines.test.mjs`: ogni tipo del catalogo, costruito da qui, passa da `prepareDoc` e `normalizeState` dell'app e
// ne esce con tipo, posizione e misure invariati. Se l'app cambia SCHEMA_VERSION quel test diventa rosso finché non si
// aggiorna `SCHEMA_APP` qui sotto.
import catalogoJson from "./mcp-tipi.json" with { type: "json" };
import tabelleControlli from "./mcp-controlli-tabelle.json" with { type: "json" };
import { nomeScritto } from "./mcp-nomi.ts";

/** Versione del documento che l'app scrive oggi (SCHEMA_VERSION di index.template.html). */
export const SCHEMA_APP = 5;
export const LIMITI = {
  titolo: 120,
  etichetta: 80,
  elementi: 300,
  palcoMin: 200,
  palcoMax: 3000,
  palcoDefault: { w: 1200, d: 800 },
  misuraMin: 10,
  misuraMax: 3000,
} as const;

export type TipoCatalogo = {
  nome: string;
  /** U2: nome inglese preso dal dizionario dell'app (DOC_EN_TIPI), assente se l'app non lo ha */
  nome_en?: string;
  cat: string;
  sub?: string;
  ridimensionabile?: true;
  /** etichetta fissa dei tipi che non si numerano (pedana: vuota) */
  etichetta?: string;
  /** base del nome progressivo («Violino» → «Violino 1», «Violino 2»…), come fa l'app quando si trascina lo strumento sul palco */
  numerato?: string;
  opzioni?: string[];
  /** (MCP P3) figura in piedi: misure per combinazione delle opzioni che le cambiano; `gira` = l'editor ruota l'elemento di 180° */
  piedi?: { chiavi: string[]; tab: Record<string, [number, number]>; gira?: 1 };
  /** ciò che l'app mette sull'elemento appena creato: misure, sedia, leggio, altezza… */
  serie: { w: number; d: number; [k: string]: unknown };
  alias?: string;
  /** (L4d1) ciò che l'agente deve sapere prima di usare il tipo */
  avvertenza?: string;
  /** (L4d1) misure per ogni combinazione delle opzioni che le cambiano (provate dai motori veri): chiave = 0/1 nell'ordine di `chiavi` */
  misure?: { chiavi: string[]; tab: Record<string, [number, number]> };
  /** (L4d1) tipi a parti (batteria, timpani…): controlli dell'app e misure per combinazione delle parti che le cambiano */
  parti?: { controlli: ControlloParte[]; chiavi: string[]; tab: Record<string, [number, number]> };
  /** (L4d1) la DI box che l'app posa accanto allo strumento: posizione relativa (cm, ruotata con lo strumento) e misure */
  di?: { off: [number, number]; w: number; d: number; diType: string; diCh?: string };
  /** (L4d1) "zona" = poligono (miczone): si dà `intorno` o `punti` */
  speciale?: "zona";
  colori?: string[];
  pad?: number;
  /** (C2) solo `forma`: figure ammesse (`shape` dell'app) e, dove l'app ne dà, le misure con cui nasce (il testo libero: 200×70) */
  forme?: Record<string, [number, number] | null>;
};
export type ControlloParte = { chiave: string; tipo: "toggle" | "count" | "choice"; min?: number; max?: number; valori?: string[] };
export type Catalogo = Record<string, TipoCatalogo>;
export const CATALOGO: Catalogo = (catalogoJson as unknown as { tipi: Catalogo }).tipi;

/** C7 (25/12/2026): tipi che il connettore sa LEGGERE ma non creare (luci, corrente, impianto, quinte, regia…): tutti i tipi dell'app, dalle tabelle generate, meno quelli del catalogo.
 *  `leggi_progetto`, `controlla_evento` e i controlli danno la loro chiave vera invece di «altro». Quali famiglie si possano anche CREARE lo decide Simone: `tipi_elemento` e `crea_progetto` restano sul solo CATALOGO. */
const TABELLE_LETTURA = (tabelleControlli as unknown as { tipi: Record<string, { cat: string; nome?: string; nome_en?: string }> }).tipi;
export const tipoDelCatalogo = (t: string): boolean => Object.prototype.hasOwnProperty.call(CATALOGO, t);
export const tipoSoloLettura = (t: string): boolean => Object.prototype.hasOwnProperty.call(TABELLE_LETTURA, t) && !tipoDelCatalogo(t);
/** vero se il tipo si può leggere (creabile o solo lettura) */
export const tipoLeggibile = (t: string): boolean => tipoDelCatalogo(t) || tipoSoloLettura(t);
export const TIPI_SOLO_LETTURA: number = Object.keys(TABELLE_LETTURA).filter(tipoSoloLettura).length;

/** Fiati «compatti» del generatore dell'orchestra (25/12/2026): copia di FIATI_COMPATTO dell'app. [w, d, leggioDist]. Un elemento del connettore con
 *  esattamente queste w e d nasce compatto (riquadro della figura vera, leggio avvicinato); ogni altra misura di un musicista resta ignorata. */
export const FIATI_COMPATTO: Record<string, [number, number, number]> = { flauto: [78, 82, -18], oboe: [61, 90, -18], clarinetto: [59, 85, -18], fagotto: [99, 83, -18], corno: [61, 82, -18], tromba: [61, 90, -18], trombone: [61, 94, -28], tuba: [70, 100, -18] };

export type ElementoIn = {
  tipo?: unknown; x?: unknown; y?: unknown; rot?: unknown; w?: unknown; d?: unknown;
  etichetta?: unknown; sedia?: unknown; leggio?: unknown; ampli?: unknown;
  pedaliera?: unknown; panca?: unknown; doppia?: unknown; sep?: unknown; forma?: unknown; di?: unknown; parti?: unknown; punti?: unknown; intorno?: unknown;
  /** L4d2: microfono proprio (true) o assorbito da una zona panoramica (false); sezione dei violini (1 = I, 2 = II); altezza di una pedana */
  ownMic?: unknown; vsec?: unknown; h?: unknown;
  /** MCP P3: la persona in piedi (posa: "piedi" dell'app); di serie si è seduti */
  in_piedi?: unknown;
};
export type ProgettoIn = { titolo?: unknown; palco?: { w?: unknown; d?: unknown } | null; elementi?: unknown; lingua?: unknown };

export type Documento = {
  _doc: 1; _v: number; active: string;
  variants: { id: string; name: string; state: Record<string, unknown> }[];
};
export type Esito =
  | { ok: true; titolo: string; documento: Documento; creati: number; avvisi: string[] }
  | { ok: false; errore: string; dettagli: string[] };

// ── testi: mai caratteri di controllo né a-capo dentro titoli ed etichette ──────────────────────────────────────────
// deno-lint-ignore no-control-regex -- proprio i caratteri di controllo vanno tolti dai testi
const CONTROLLO = new RegExp("[\\u0000-\\u001f\\u007f-\\u009f\\u2028\\u2029]", "g");
/** sic_1 (M4): caratteri invisibili che il modello legge e l'utente no: categoria Cf (zero-width, controlli di direzione, U+FEFF, U+00AD), «tag» U+E0000-E007F e selettori di variazione (U+FE00-FE0F, U+E0100-E01EF). Si tolgono in USCITA, così vale anche per i testi già salvati.
 *  Restano SOLO i casi dei testi veri: ZWJ (U+200D) e ZWNJ (U+200C) SINGOLI tra due caratteri visibili (emoji composte, persiano), il selettore emoji U+FE0F/U+FE0E singolo dopo un carattere visibile, e la coppia U+FE0F+U+200D tra due visibili (❤️‍🔥). Qualsiasi altra sequenza di 2+ invisibili sparisce intera. */
const INVISIBILI = /[\p{Cf}\u{E0000}-\u{E007F}\u{E0100}-\u{E01EF}\uFE00-\uFE0F]+/gu;
const VISIBILE = /^[^\s\p{Cc}]$/u;
const ultimo = (s: string) => Array.from(s.slice(-2)).pop() ?? "";
const primo = (s: string) => Array.from(s.slice(0, 2))[0] ?? "";
export function senzaInvisibili(s: string): string {
  return s.replace(INVISIBILI, (run, offset: number) => {
    const prima = ultimo(s.slice(Math.max(0, offset - 2), offset));   // solo la finestra vicina: copiare mezzo testo a ogni corrispondenza sarebbe quadratico
    const dopo = primo(s.slice(offset + run.length, offset + run.length + 2));
    if (!VISIBILE.test(prima)) return "";
    const tra = VISIBILE.test(dopo);
    if ((run === "\u200D" || run === "\u200C" || run === "\uFE0F\u200D") && tra) return run;
    if (run === "\uFE0F" || run === "\uFE0E") return run;
    return "";
  });
}
/** C6 (22): le lunghezze si contano in CARATTERI (punti di codice), non in unità UTF-16: un'emoji vale 1 e non resta mai a metà al taglio */
const SEGMENTI = new Intl.Segmenter(undefined, { granularity: "grapheme" });   // bandiere, emoji composte (ZWJ), lettere con accento combinato: un carattere visibile = un segmento
const grafemi = (s: string): string[] => Array.from(SEGMENTI.segment(s), (x) => x.segment);
export const lunghezzaTesto = (s: string): number => grafemi(s).length;
export const tagliaTesto = (s: string, max: number): string => (s.length <= max ? s : grafemi(s).slice(0, Math.max(0, max)).join(""));
/** il testo pulito intero, senza taglio: serve a sapere se un taglio c'è stato */
const pulitoIntero = (v: unknown): string => senzaInvisibili(String(v ?? "")).replace(CONTROLLO, " ").replace(/\s+/g, " ").trim();
export function pulisciTesto(v: unknown, max: number): string {
  return tagliaTesto(pulitoIntero(v), max);
}
/** etichetta di un elemento: tagliata a LIMITI.etichetta caratteri e, se il taglio c'è stato, lo dice (prima spariva in silenzio) */
function etichettaPulita(v: unknown, dove: string, avvisi: string[]): string {
  const intero = pulitoIntero(v);
  if (lunghezzaTesto(intero) > LIMITI.etichetta) avvisi.push(`${dove}: etichetta cut to ${LIMITI.etichetta} characters`);
  return tagliaTesto(intero, LIMITI.etichetta);
}
/** C6 (23): il messaggio della zona senza area (prima diceva «at least two elements», falso: ne basta uno) */
export const MSG_ZONA_SENZA_AREA = "the given elements do not form an area";
/** U2: riferimento a un elemento per id, come lo scrivono il controllo e leggi_progetto («i1» = primo elemento) */
const ID_RIF = /^i[0-9]{1,6}$/;
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

// ── ricerca nel catalogo (strumento `tipi_elemento`) ────────────────────────────────────────────────────────────────
export type VoceTipo = {
  tipo: string; nome: string; nome_en?: string; categoria: string; w: number; d: number; opzioni?: string[]; ridimensionabile?: boolean;
  avvertenza?: string; parti?: ControlloParte[]; di?: string; zona?: string; forme?: string[];
  /** C7 (rilettura #367): verso dove guarda l'elemento a rot 0 — «pubblico», «fondale» (direttore, podio, coppia stereo, wedge) o «nessuno» (non ha un davanti). Generato dalle tabelle dell'app. Nell'elenco compatto compare solo «fondale» (assente = guarda il pubblico, o non ha un davanti). */
  a_rot_0?: "pubblico" | "fondale" | "nessuno";
};
/** dalle tabelle generate dall'app (`mcp-controlli-tabelle.json`): `dav` = [dx, dy] del «davanti» a rot 0, y cresce verso il pubblico */
export function versoARot0(tipo: string): "pubblico" | "fondale" | "nessuno" {
  const t = (tabelleControlli as unknown as { tipi: Record<string, { dav?: [number, number] }> }).tipi;
  const dav = Object.prototype.hasOwnProperty.call(t, tipo) ? t[tipo].dav : undefined;
  return !dav ? "nessuno" : dav[1] > 0 ? "pubblico" : dav[1] < 0 ? "fondale" : "nessuno";
}
/** Q5b/T9: le postazioni (strumento + seduta + leggio) possono essere «doppie», due persone a un leggio: lo dicono le tabelle generate dall'app (`post`) */
export function postazioneDoppiabile(tipo: string): boolean {
  return postazione(tipo) && !fiato(tipo);
}
const postazione = (tipo: string): boolean => {
  const t = (tabelleControlli as unknown as { tipi: Record<string, { post?: unknown }> }).tipi;
  return Object.prototype.hasOwnProperty.call(t, tipo) && !!t[tipo].post;
};
/** APP fiatoPostaz (KB musicisti.fiati.mai-a-due, 27/12): legni e ottoni hanno un leggio e un microfono a testa, mai in due. Le coppie già salvate restano (si possono dividere) */
export function fiato(tipo: string): boolean {
  const c = tipoDelCatalogo(tipo) ? CATALOGO[tipo] : undefined;
  return postazione(tipo) && c?.cat === "Orchestra" && (c.sub === "Legni" || c.sub === "Ottoni");
}
export const MSG_FIATO_A_DUE = "winds and brass have one music stand and one microphone each";
const voce = (k: string, t: TipoCatalogo): VoceTipo => {
  const o: VoceTipo = { tipo: k, nome: t.nome, ...(t.nome_en ? { nome_en: t.nome_en } : {}), categoria: t.cat, w: t.serie.w, d: t.serie.d, a_rot_0: versoARot0(k) };
  const op = [...(t.opzioni ?? []), ...(postazioneDoppiabile(k) ? ["doppia"] : []), ...(t.piedi ? ["in_piedi"] : [])];
  if (op.length) o.opzioni = op;
  if (t.ridimensionabile) o.ridimensionabile = true;
  if (t.avvertenza) o.avvertenza = t.avvertenza;
  if (t.parti) o.parti = t.parti.controlli;
  if (t.di) o.di = "a DI box is added next to the instrument by default (option di: false removes it)";
  if (t.forme) o.forme = Object.keys(t.forme);
  if (t.speciale === "zona") o.zona = "give `intorno` (indices or ids of the elements to cover) or `punti` (at least 3 points [x, y])";
  return o;
};
/* sinonimi di ricerca (solo per `tipi_elemento`): parole che chi cerca usa e che nel catalogo dell'app non sono negli alias.
   «testo libero» è la `forma` con figura «testo». «etichetta» NON c'è: ogni elemento ha la sua etichetta, sarebbe ambigua. */
const SINONIMI_TIPO: Record<string, string> = {
  forma: "testo libero scritta label text free text",
  /* C3-17: «PA» e «cassa» in gergo = altoparlante: la cassa di sala (`topattivo`) e quelli di palco (spie, side fill, sub) si trovano per queste parole */
  topattivo: "pa speaker loudspeaker altoparlante cassa casse sala impianto",
  /* P2 (D4): i nomi che si dicono e il catalogo non ha negli alias. Solo per la ricerca del connettore: `TYPES` dell'app non si tocca. */
  grancoda: "pianoforte a coda piano a coda",
  pedana: "pedana batteria drum riser praticabile",
  astamic: "microfono voce vocal mic",
  wireless: "microfono voce vocal mic",
  vlnpost: "violinista violinisti violinist",
  moderatore: "host",
  wedge: "pa speaker loudspeaker altoparlante cassa casse", sidefill: "pa speaker loudspeaker altoparlante cassa casse", sub18: "pa speaker loudspeaker altoparlante subwoofer cassa casse",
};
/* U2: parole inglesi di uso comune che nel catalogo non compaiono (nome_en e alias non le hanno): la parola cercata si legge come quella del catalogo */
const SINONIMI_QUERY: Record<string, string> = { saxophone: "sax", saxophones: "sax", microphone: "mic", microphones: "mic", mics: "mic", guitarist: "guitar", bassist: "bass", vocalist: "singer", vocalists: "singer", loudspeaker: "speaker", mc: "presentatore" };
/** chi suona → lo strumento con il musicista, in testa ai risultati (28/12/2026): «bass player» dava il trombone basso, «bassist» la grancassa, «cellist» niente. Frasi al singolare. Solo per la ricerca del connettore */
export const MESTIERI: Record<string, string[]> = {
  bassista: ["bassstand", "contrabbasso"], bassist: ["bassstand", "contrabbasso"], "bass player": ["bassstand", "contrabbasso"], "bass guitar": ["bassstand"], "bass guitarist": ["bassstand"],
  chitarrista: ["gtstand", "gtacustica", "musChitClassica"], guitarist: ["gtstand", "gtacustica", "musChitClassica"], "guitar player": ["gtstand", "gtacustica", "musChitClassica"],
  batterista: ["batteria"], drummer: ["batteria"], drum: ["batteria"], tastierista: ["tastiera", "doppiatastiera", "stagepiano"], keyboardist: ["tastiera", "doppiatastiera", "stagepiano"], "keyboard player": ["tastiera", "doppiatastiera", "stagepiano"],
  violinista: ["vlnpost"], violinist: ["vlnpost"], "violin player": ["vlnpost"], violista: ["violapost"], violist: ["violapost"], "viola player": ["violapost"], violoncellista: ["violoncello"], cellist: ["violoncello"], "cello player": ["violoncello"],
  contrabbassista: ["contrabbasso"], "double bassist": ["contrabbasso"], "double bass player": ["contrabbasso"], arpista: ["arpa"], harpist: ["arpa"],
  flautista: ["flauto"], flutist: ["flauto"], flautist: ["flauto"], oboista: ["oboe"], oboist: ["oboe"], clarinettista: ["clarinetto"], clarinetist: ["clarinetto"], clarinettist: ["clarinetto"], fagottista: ["fagotto"], bassoonist: ["fagotto"],
  sassofonista: ["saxalto", "saxtenore", "saxbaritono"], saxophonist: ["saxalto", "saxtenore", "saxbaritono"], "sax player": ["saxalto", "saxtenore", "saxbaritono"], "saxophone player": ["saxalto", "saxtenore", "saxbaritono"],
  trombettista: ["tromba"], trumpeter: ["tromba"], tubista: ["tuba"], tubist: ["tuba"], "trumpet player": ["tromba"], trombonista: ["trombone"], trombonist: ["trombone"], "trombone player": ["trombone"], cornista: ["corno"], hornist: ["corno"], "horn player": ["corno"],
  "sassofonista contralto": ["saxalto"], "alto saxophonist": ["saxalto"], "sassofonista tenore": ["saxtenore"], "tenor saxophonist": ["saxtenore"], "sassofonista baritono": ["saxbaritono"], "baritone saxophonist": ["saxbaritono"],
  "chitarrista classico": ["musChitClassica"], "classical guitarist": ["musChitClassica"], "chitarrista acustico": ["gtacustica"], "acoustic guitarist": ["gtacustica"], "cassa batteria": ["batteria"],
  percussionista: ["percussioni"], percussionist: ["percussioni"], fisarmonicista: ["musFisarmonica"], accordionist: ["musFisarmonica"], presenter: ["relatore", "moderatore"], voci: ["cantante", "corista"],
};
const mestiere = (q: string) => {
  const k = q.split(" ").map((w) => singolare(w.replace(/ist[ie]$/, "ista"))).join(" ");
  return Object.hasOwn(MESTIERI, k) ? MESTIERI[k] : [];   // «constructor» non è un mestiere
};
/** articoli, preposizioni, quantità e «player»: «una spia», «casse per la sala», «2 violinisti», «first violinist», «flute player». Si saltano solo se la frase intera non trova niente */
const VUOTE = new Set("un uno una il lo la i gli le l di del della dei delle da per con al alla in su the a an of for with to on player players due tre quattro cinque sei two three four five six primo prima primi prime secondo seconda secondi seconde first second".split(" "));
const senzaVuote = (q: string) => q.replace(/(^| )(?:un|l|d|dell|all|dall|nell)['’]/g, " ").split(" ").filter((p) => p && !VUOTE.has(p) && !/^[0-9]+$/.test(p)).join(" ");
/** i termini di una ricerca: separati da virgola, al massimo 24; gli altri tornano in `oltre` */
const CERCA_MAX = 300, TERMINI_MAX = 24;
function terminiDi(cerca: unknown): { termini: string[]; oltre: string[] } {
  const t = pulisciTesto(cerca, CERCA_MAX);
  if (!t.includes(",")) return { termini: [pulisciTesto(cerca, 60).toLowerCase()], oltre: [] };
  const tutti = [...new Set(t.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean))];
  return { termini: tutti.slice(0, TERMINI_MAX), oltre: tutti.slice(TERMINI_MAX) };
}
const singolare = (w: string) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);
const radice = (w: string) => w.slice(0, Math.max(4, w.length - 2));
/** C3-17: esito di una ricerca con più termini: i tipi, i termini senza esito e se qualche termine è stato tagliato */
/** `troncati` (C10/D4): i termini che avevano più risultati di quelli mostrati (con un solo termine: lui; oltre il tetto complessivo: tutti i termini) */
export type EsitoTipi = { tipi: VoceTipo[]; senza_esito: string[]; troncato: boolean; troncati?: string[] };
const PAROLE_TIPO = (t: string) => t.split(/[^a-z0-9àèéìòù]+/).filter(Boolean);
/** «flauti» → «flauto», «trombe» → «tromba», «sedie» → «sedia»: ogni parola diventa il primo singolare che è una parola intera del catalogo; se nessuno lo è resta com'è */
const paroleDi = new WeakMap<Catalogo, Set<string>>();
function singolareItaliano(q: string, catalogo: Catalogo): string {
  let note = paroleDi.get(catalogo);
  if (!note) paroleDi.set(catalogo, note = new Set(Object.entries(catalogo).flatMap(([k, t]) => PAROLE_TIPO(`${k} ${t.nome} ${t.alias ?? ""}`.toLowerCase()))));
  return q.split(" ").map((w) => {
    const base = w.slice(0, -1), fini = w.length < 4 ? [] : w.endsWith("i") ? ["o", "e", "a", "io"] : w.endsWith("e") ? ["a"] : [];
    return fini.map((f) => base + f).find((x) => note!.has(x)) ?? w;
  }).join(" ");
}
/** una ricerca (UN termine): tutte le corrispondenze in ordine, senza tetto; prima chi suona, poi il resto */
function trovaTipi(q: string, catalogo: Catalogo): VoceTipo[] {
  const prima = q ? mestiere(q).filter((k) => k in catalogo) : [];
  const poi = trovaParole(q, catalogo);
  if (q && !prima.length && !poi.length) {   // ripieghi, uno alla volta: senza articoli e quantità, poi al singolare italiano
    const pieno = senzaVuote(q), uno = singolareItaliano(pieno, catalogo);
    for (const f of [pieno, uno]) if (f && f !== q) { const t = trovaTipi(f, catalogo); if (t.length) return t; }
  }
  return [...prima.map((k) => voce(k, catalogo[k])), ...poi.filter((v) => !prima.includes(v.tipo))];
}
function trovaParole(q: string, catalogo: Catalogo): VoceTipo[] {
  const tutti = Object.entries(catalogo);
  /* senza ricerca: elenco COMPATTO (tipo, nome, nome_en, categoria, misure, opzioni): avvertenze, parti e DI di 119 tipi pesano 15 KB a chiamata; per quelle si cerca il tipo */
  if (!q) return tutti.map(([k, t]) => { const { tipo, nome, nome_en, categoria, w, d, opzioni, ridimensionabile, a_rot_0 } = voce(k, t); return { tipo, nome, ...(nome_en ? { nome_en } : {}), categoria, w, d, ...(a_rot_0 === "fondale" ? { a_rot_0 } : {}), ...(opzioni ? { opzioni } : {}), ...(ridimensionabile ? { ridimensionabile } : {}) }; });
  const parole = q.split(" ").filter(Boolean).map((p) => SINONIMI_QUERY[p] ?? p);
  const tondo = parole.join(" ");
  const trovati: { k: string; t: TipoCatalogo; grado: number; intero: number }[] = [];
  for (const [k, t] of tutti) {
    const pagliaio = `${k} ${t.nome} ${t.nome_en ?? ""} ${t.cat} ${t.sub ?? ""} ${t.alias ?? ""} ${SINONIMI_TIPO[k] ?? ""}`.toLowerCase();
    /* C3-17: una parola cercata è una PAROLA INTERA del catalogo (anche al singolare); una sottostringa vale solo da 3 lettere («pa» non è «paraventobatt», «dj» non è «djembe») */
    const interePag = new Set(PAROLE_TIPO(pagliaio));
    const intera = (p: string) => interePag.has(p) || interePag.has(singolare(p));
    // ogni parola deve comparire (anche al singolare: «drums» trova «drum kit»)
    if (!parole.every((p) => intera(p) || (p.length >= 3 && (pagliaio.includes(p) || pagliaio.includes(singolare(p)))))) continue;
    /* grado di corrispondenza: 0 = la ricerca è esattamente la chiave o il nome (italiano o inglese); 1 = ogni parola comincia una parola della chiave o dei nomi
       (la radice: «batteria» porta in testa anche «Batterista»); 2 = il resto (categoria, alias). Prima di tutto le parole intere, poi le sottostringhe */
    const nomi = [k.toLowerCase(), t.nome.toLowerCase(), (t.nome_en ?? "").toLowerCase()];
    const sing = parole.map(singolare).join(" ");
    const esatto = nomi.some((n) => n === tondo || n === sing);
    const parolePerNome = nomi.flatMap((n) => PAROLE_TIPO(n));
    const inizio = parole.every((p) => parolePerNome.some((w) => w.startsWith(radice(singolare(p)))));
    trovati.push({ k, t, grado: esatto ? 0 : inizio ? 1 : 2, intero: parole.every(intera) ? 0 : 1 });
  }
  return trovati.sort((a, b) => a.intero - b.intero || a.grado - b.grado).map(({ k, t }) => voce(k, t));
}
/** C7 (D3): i tipi SOLO LETTURA che corrispondono alla ricerca (stesse regole: parole intere, sottostringa da 3 lettere), al massimo 12 per termine, senza doppioni. Servono a dire «esiste, ma il connettore non lo crea». */
export type VoceSoloLettura = { tipo: string; nome: string; nome_en?: string; categoria: string };
export function cercaSoloLettura(cerca?: unknown): { voci: VoceSoloLettura[]; trovati: string[] } {
  const termini = terminiDi(cerca).termini.filter(Boolean);
  const visti = new Set<string>(), voci: VoceSoloLettura[] = [], trovati: string[] = [];
  /* ripiego (senza articoli, plurale italiano «transenne»): vale dall'inizio di una parola («spia» non è «muSPIAnoGranCoda» né «di box» i «substg») */
  const cerca1 = (q: string, frase: string, ripiego: boolean) => {
    const parole = frase.split(" ").filter(Boolean).map((p) => SINONIMI_QUERY[p] ?? p);
    if (!parole.length) return;
    let n = 0;
    for (const [k, t] of Object.entries(TABELLE_LETTURA)) {
      if (!tipoSoloLettura(k)) continue;
      const pagliaio = `${k} ${t.nome ?? ""} ${t.nome_en ?? ""} ${t.cat}`.toLowerCase();
      const intere = new Set(PAROLE_TIPO(pagliaio));
      const pezzo = (p: string) => p.length >= 3 && (ripiego ? [...intere].some((w) => w.startsWith(p.length > 5 && /[ie]$/.test(p) ? p.slice(0, -1) : p)) : pagliaio.includes(p));
      if (!parole.every((p) => intere.has(p) || intere.has(singolare(p)) || pezzo(p) || pezzo(singolare(p)))) continue;
      if (!trovati.includes(q)) trovati.push(q);
      if (++n > 12 || visti.has(k)) continue;
      visti.add(k);
      voci.push({ tipo: k, nome: t.nome ?? k, ...(t.nome_en ? { nome_en: t.nome_en } : {}), categoria: t.cat });
    }
  };
  for (const q of termini) {
    cerca1(q, q, false);
    if (!trovati.includes(q)) cerca1(q, senzaVuote(q), true);
  }
  return { voci: voci.slice(0, 40), trovati };
}
export function cercaTipiEsito(cerca?: unknown, catalogo: Catalogo = CATALOGO, max = 60): EsitoTipi {
  /* U2: più termini separati da virgola («grand piano, double bass, drums») = una ricerca per termine, risultati uniti senza doppioni (un solo giro invece di uno per strumento) */
  const { termini, oltre } = terminiDi(cerca);
  if (termini.length > 1) {
    const visti = new Set<string>(), tutti: VoceTipo[] = [], senza: string[] = [];
    let troncato = oltre.length > 0;
    const troncati: string[] = [...oltre];
    for (const t of termini) {
      const r = trovaTipi(t, catalogo);
      if (r.length === 0) senza.push(t);
      if (r.length > 12) { troncato = true; troncati.push(t); }
      for (const v of r.slice(0, 12)) if (!visti.has(v.tipo)) { visti.add(v.tipo); tutti.push(v); }
    }
    if (tutti.length > max) { troncato = true; if (troncati.length === 0) troncati.push(...termini); }   // oltre il tetto complessivo nessun termine è «il» colpevole: si cercano uno alla volta
    return { tipi: tutti.slice(0, max), senza_esito: senza, troncato, ...(troncati.length ? { troncati } : {}) };
  }
  const q = termini[0] ?? "";
  const r = trovaTipi(q, catalogo);
  if (!q) return { tipi: r, senza_esito: [], troncato: false };   // senza ricerca: l'elenco compatto intero, com'è sempre stato
  return { tipi: r.slice(0, max), senza_esito: q && r.length === 0 ? [q] : [], troncato: r.length > max, ...(r.length > max ? { troncati: [q] } : {}) };
}
export function cercaTipi(cerca?: unknown, catalogo: Catalogo = CATALOGO, max = 60): VoceTipo[] {
  return cercaTipiEsito(cerca, catalogo, max).tipi;
}

// ── geometria della zona microfonica: identica a `miczoneShapeFromItems`/`itemCorners`/`convexHull` dell'app ───────────
type Pt = [number, number];
function angoli(it: { x: number; y: number; w: number; d: number; rot: number }): Pt[] {
  const hw = (it.w || 40) / 2, hd = (it.d || 40) / 2, a = (it.rot || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return ([[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]] as Pt[]).map((p): Pt => [it.x + p[0] * c - p[1] * s, it.y + p[0] * s + p[1] * c]);
}
function involucro(punti: Pt[]): Pt[] {   // Andrew monotone chain; i collineari cadono
  const pts = punti.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length < 3) return pts;
  const cr = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: Pt[] = [], up: Pt[] = [];
  for (let i = 0; i < pts.length; i++) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], pts[i]) <= 0) lo.pop(); lo.push(pts[i]); }
  for (let i = pts.length - 1; i >= 0; i--) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], pts[i]) <= 0) up.pop(); up.push(pts[i]); }
  lo.pop(); up.pop();
  return lo.concat(up);
}
/** zona attorno agli elementi: baricentro dell'involucro e punti relativi, con margine radiale `pad` (come l'app) */
export function zonaIntorno(elementi: { x: number; y: number; w: number; d: number; rot: number }[], pad = 25): { x: number; y: number; pts: Pt[] } | null {
  const tutti: Pt[] = []; elementi.forEach((e) => angoli(e).forEach((p) => tutti.push(p)));
  if (!tutti.length) return null;
  const hull = involucro(tutti);
  if (hull.length < 3) return null;
  let cx = 0, cy = 0; hull.forEach((p) => { cx += p[0]; cy += p[1]; }); cx /= hull.length; cy /= hull.length;
  const pts = hull.map((p): Pt => { const dx = p[0] - cx, dy = p[1] - cy, L = Math.sqrt(dx * dx + dy * dy) || 1; return [Math.round(dx + dx / L * pad), Math.round(dy + dy / L * pad)]; });
  return { x: Math.round(cx), y: Math.round(cy), pts };
}
const ptNum = (p: unknown): p is Pt => Array.isArray(p) && p.length === 2 && typeof p[0] === "number" && typeof p[1] === "number" && Number.isFinite(p[0]) && Number.isFinite(p[1]);

// ── misure dei tipi con opzioni o parti (tabelle prodotte dai motori veri) ───────────────────────────────────────────
const chiaveParte = (v: unknown) => (v === true ? "1" : v === false ? "0" : String(v));
/** controlla `parti` contro i controlli dell'app e restituisce le parti complete (di serie + richieste) oppure l'errore */
function partiValide(t: TipoCatalogo, grezze: unknown): { parts: Record<string, unknown> } | { errore: string } {
  const base = { ...((t.serie.parts as Record<string, unknown>) ?? {}) };
  if (grezze == null) return { parts: base };
  if (typeof grezze !== "object" || Array.isArray(grezze)) return { errore: "parti must be an object (for example {\"toms\":3})" };
  const ctl = new Map((t.parti?.controlli ?? []).map((c) => [c.chiave, c]));
  for (const [k, v] of Object.entries(grezze as Record<string, unknown>)) {
    const c = ctl.get(k);
    if (!c) return { errore: `parti.${k}: unknown part (valid: ${[...ctl.keys()].join(", ")})` };
    if (c.tipo === "toggle") { if (typeof v !== "boolean") return { errore: `parti.${k}: true or false` }; }
    else if (c.tipo === "count") { if (typeof v !== "number" || !Number.isInteger(v) || v < (c.min ?? 0) || v > (c.max ?? 0)) return { errore: `parti.${k}: integer from ${c.min} to ${c.max}` }; }
    else if (!c.valori?.includes(v as string)) return { errore: `parti.${k}: one of ${c.valori?.join(", ")}` };
    base[k] = v;
  }
  return { parts: base };
}

// ── costruttore ─────────────────────────────────────────────────────────────────────────────────────────────────────
/** strumenti a tasti con la figura in piedi: `sedia: false` non li alza (di serie non hanno una sedia da togliere) */
const TASTIERISTI = new Set(["tastiera", "stagepiano"]);
/** chi suona seduto, non ha l'opzione sedia e non ha la figura in piedi nel connettore: `in_piedi` va detto, non ignorato in silenzio */
const SEDUTI_SENZA_FIGURA = new Set(["arpa", "batteria", "batteristaR", "grancoda", "mezzacoda", "pianoverticale", "celesta", "clavicembalo", "organoconsole", "edrums", "cajonpost"]);

/** Costruisce il documento di un progetto nuovo (una scena) o rifiuta, dicendo cosa non va. Mai eccezioni. */
export function costruisciDocumento(input: ProgettoIn, catalogo: Catalogo = CATALOGO): Esito {
  const dettagli: string[] = [];
  const avvisi: string[] = [];
  const titolo = pulisciTesto(input?.titolo, LIMITI.titolo + 1);
  if (!titolo) dettagli.push("titolo: required");
  else if (lunghezzaTesto(titolo) > LIMITI.titolo) dettagli.push(`titolo: at most ${LIMITI.titolo} characters`);

  let pw: number = LIMITI.palcoDefault.w, pd: number = LIMITI.palcoDefault.d;
  if (input?.palco != null) {
    const p = input.palco;
    const w = typeof p === "object" ? num(p.w) : null, d = typeof p === "object" ? num(p.d) : null;
    if (w === null || d === null) dettagli.push("palco: w and d are required, numbers in centimetres");
    else if (w < LIMITI.palcoMin || w > LIMITI.palcoMax || d < LIMITI.palcoMin || d > LIMITI.palcoMax) {
      // D12: un lato sotto 50 è quasi sempre scritto in metri
      dettagli.push(`palco: w and d between ${LIMITI.palcoMin} and ${LIMITI.palcoMax} cm` + (Math.min(w, d) < 50 ? "; the size is in centimetres: 8 m = 800" : ""));
    } else { pw = Math.round(w); pd = Math.round(d); }
  }

  const grezzi = input?.elementi == null ? [] : input.elementi;
  if (!Array.isArray(grezzi)) dettagli.push("elementi: must be a list");
  else if (grezzi.length > LIMITI.elementi) dettagli.push(`elementi: at most ${LIMITI.elementi} (the DI boxes that come with some instruments count too)`);

  const items: Record<string, unknown>[] = [];
  const numeri = new Map<string, number>();   // nomi progressivi per base («Violino 1», «Violino 2»)
  const perIndice = new Map<number, { x: number; y: number; w: number; d: number; rot: number }>();   // per `intorno` delle zone (indice nell'elenco `elementi`)
  const perId = new Map<string, { x: number; y: number; w: number; d: number; rot: number }>();   // U2: `intorno` accetta anche l'id "iN" che il controllo e leggi_progetto usano
  const OPZ = ["sedia", "leggio", "ampli", "pedaliera", "panca"] as const;
  if (Array.isArray(grezzi) && grezzi.length <= LIMITI.elementi) {
    grezzi.forEach((e: ElementoIn, i: number) => {
      const dove = `elementi[${i}]`;
      if (!e || typeof e !== "object" || Array.isArray(e)) { dettagli.push(`${dove}: must be an object`); return; }
      const tipo = typeof e.tipo === "string" ? e.tipo : "";
      const t = Object.prototype.hasOwnProperty.call(catalogo, tipo) ? catalogo[tipo] : undefined;
      if (!t && catalogo === CATALOGO && tipoSoloLettura(tipo)) { dettagli.push(`${dove}: read-only type "${tipo}": the connector can read it but cannot create or check it; leave it out`); return; }
      if (!t) { dettagli.push(`${dove}: unknown tipo "${pulisciTesto(tipo, 40)}" (see tipi_elemento)`); return; }
      const nuovoId = () => "i" + (items.length + 1);
      /* ── zona microfonica: poligono, senza x e y ── */
      if (t.speciale === "zona") {
        let x = 0, y = 0, pts: Pt[] = [];
        if (e.intorno != null) {
          if (!Array.isArray(e.intorno) || !e.intorno.length || e.intorno.length > 80 || e.intorno.some((n) => !(Number.isInteger(n) || (typeof n === "string" && ID_RIF.test(n))))) { dettagli.push(`${dove}: intorno is a list of element references (integer indices from 0, or ids such as "i1")`); return; }
          const coperti: { x: number; y: number; w: number; d: number; rot: number }[] = [];
          for (const n of e.intorno as (number | string)[]) {
            const el = typeof n === "string" ? perId.get(n) : perIndice.get(n);
            if (!el) { dettagli.push(`${dove}: intorno entry ${JSON.stringify(n)} is not an element described before the zone (or it is a zone)`); return; }
            coperti.push(el);
          }
          const z = zonaIntorno(coperti, t.pad ?? 25);
          if (!z) { dettagli.push(`${dove}: ${MSG_ZONA_SENZA_AREA}`); return; }
          /* la zona resta dentro il palco: i punti oltre il bordo si riportano sul bordo, poi si ricalcola il baricentro */
          const ass = z.pts.map((p): Pt => [z.x + p[0], z.y + p[1]]);
          const dentro = ass.map((p): Pt => [Math.min(pw, Math.max(0, p[0])), Math.min(pd, Math.max(0, p[1]))]);
          if (dentro.every((p, j) => p[0] === ass[j][0] && p[1] === ass[j][1])) { x = z.x; y = z.y; pts = z.pts; }   // tutta dentro: identica alla forma dell'app
          else {
            x = Math.round(dentro.reduce((a, p) => a + p[0], 0) / dentro.length); y = Math.round(dentro.reduce((a, p) => a + p[1], 0) / dentro.length);
            pts = dentro.map((p): Pt => [Math.round(p[0] - x), Math.round(p[1] - y)]);
          }
        } else if (e.punti != null) {
          if (!Array.isArray(e.punti) || e.punti.length < 3 || e.punti.length > 40 || !e.punti.every(ptNum)) { dettagli.push(`${dove}: punti = 3 to 40 points [x, y] in cm`); return; }
          const ass = e.punti as Pt[];
          const fuori = ass.findIndex((p) => p[0] < 0 || p[0] > pw || p[1] < 0 || p[1] > pd);
          if (fuori >= 0) { dettagli.push(`${dove}: punti[${fuori}] (${Math.round(ass[fuori][0])}, ${Math.round(ass[fuori][1])}) is outside the ${pw}×${pd} stage`); return; }
          const hull = involucro(ass);
          if (hull.length < 3) { dettagli.push(`${dove}: the points are collinear: they do not form an area`); return; }
          // C6 (23): la zona è sempre il contorno CONVESSO dei punti (come nell'app): i punti rientranti non fanno una forma concava, e lo si dice
          // solo i punti STRETTAMENTE dentro il contorno (un punto sul lato non cambia la forma e non si segnala)
          const crossP = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
          const dentroStretto = (p: Pt) => hull.every((a, k) => crossP(a, hull[(k + 1) % hull.length], p) > 0);
          const assorbiti = new Set(ass.filter(dentroStretto).map((p) => p[0] + "," + p[1])).size;
          if (assorbiti > 0) avvisi.push(`${dove}: a zone is always the convex outline of its points: ${assorbiti} point(s) inside that outline do not change the shape`);
          x = Math.round(hull.reduce((a, p) => a + p[0], 0) / hull.length); y = Math.round(hull.reduce((a, p) => a + p[1], 0) / hull.length);
          pts = hull.map((p): Pt => [Math.round(p[0] - x), Math.round(p[1] - y)]);
        } else { dettagli.push(`${dove}: a zone needs \`intorno\` (element references) or \`punti\``); return; }
        // C6 (23): la posizione e la misura di una zona vengono dai suoi punti: x, y, rot, w e d non si usano e prima sparivano in silenzio
        const ignorati = (["x", "y", "rot", "w", "d"] as const).filter((k) => e[k] != null);
        if (ignorati.length) avvisi.push(`${dove}: a zone takes its position and size from its points: ${ignorati.join(", ")} ignored`);
        const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
        const w = Math.max(1, Math.round(Math.max(...xs) - Math.min(...xs))), d = Math.max(1, Math.round(Math.max(...ys) - Math.min(...ys)));
        const usati = new Set(items.filter((q) => q.type === tipo).map((q) => q.zcol));
        const colori = t.colori ?? [];
        const zcol = colori.find((c) => !usati.has(c)) ?? colori[usati.size % Math.max(1, colori.length)] ?? "#7c3aed";
        items.push({ id: nuovoId(), type: tipo, x, y, rot: 0, w, d, label: e.etichetta != null ? etichettaPulita(e.etichetta, dove, avvisi) : (t.etichetta ?? ""), zcol, pts });
        return;
      }
      const x = num(e.x), y = num(e.y);
      if (x === null || y === null) { dettagli.push(`${dove}: x and y are required, numbers in centimetres`); return; }
      if (x < 0 || x > pw || y < 0 || y > pd) { dettagli.push(`${dove}: (${Math.round(x)}, ${Math.round(y)}) is outside the ${pw}×${pd} stage`); return; }
      let rot = 0;
      if (e.rot != null) {
        const r = num(e.rot);
        if (r === null) { dettagli.push(`${dove}: rot must be a number of degrees`); return; }
        rot = ((Math.round(r) % 360) + 360) % 360;
      }
      /* opzioni vere o false: lette e controllate PRIMA delle misure, che ne dipendono */
      const opz: Record<string, boolean> = {};
      for (const o of OPZ) {
        const v = e[o];
        if (v == null) continue;
        if (typeof v !== "boolean") { dettagli.push(`${dove}: ${o} must be true or false`); return; }
        const tastierista = TASTIERISTI.has(tipo);
        if (o === "sedia" && v === false && t.piedi && !t.opzioni?.includes(o) && (tastierista ? e.in_piedi === true : e.in_piedi !== false)) continue;   // P3: vale «in piedi», più sotto
        if (!t.opzioni?.includes(o)) avvisi.push(`${dove}: "${tipo}" has no option ${o}, ignored${o === "sedia" && v === false && tastierista ? " (for a standing player use in_piedi: true)" : ""}`);
        else opz[o] = v;
      }
      /* Q5b/T9: postazione doppia (due persone, un leggio) e distanza fra le due; la misura la ricalcola l'app all'apertura (recalcItemDims) */
      let doppia = false, sep: number | null = null;
      if (e.doppia != null) {
        if (typeof e.doppia !== "boolean") { dettagli.push(`${dove}: doppia must be true or false`); return; }
        if (!postazioneDoppiabile(tipo)) avvisi.push(`${dove}: "${tipo}" cannot be a double stand (two players at one music stand${fiato(tipo) ? `; ${MSG_FIATO_A_DUE}` : ""}), option doppia ignored`);
        else doppia = e.doppia;
      }
      if (e.sep != null) {
        const sp = num(e.sep);
        if (sp === null || sp < 80 || sp > 300) { dettagli.push(`${dove}: sep is the distance in cm between the two players of a double stand, between 80 and 300`); return; }
        if (!doppia) avvisi.push(`${dove}: sep only applies with doppia: true, ignored`);
        else sep = Math.round(sp);
      }
      /* L4d2: `ownMic` (il microfono è suo o lo assorbe la zona panoramica), `vsec` (violini I = 1, II = 2) e `h` (altezza di una pedana) */
      let ownMic: boolean | null = null, vsec: number | null = null, altezza: number | null = null;
      if (e.ownMic != null) {
        if (typeof e.ownMic !== "boolean") { dettagli.push(`${dove}: ownMic must be true or false`); return; }
        ownMic = e.ownMic;
      }
      if (e.vsec != null) {
        if (e.vsec !== 1 && e.vsec !== 2) { dettagli.push(`${dove}: vsec is 1 (violins I) or 2 (violins II)`); return; }
        if (!postazioneDoppiabile(tipo) && !fiato(tipo)) avvisi.push(`${dove}: "${tipo}" is not a string or wind stand, vsec ignored`);
        else vsec = e.vsec;
      }
      if (e.h != null) {
        const hh = num(e.h);
        if (hh === null || hh < 0 || hh > 200) { dettagli.push(`${dove}: h is the height of a riser in cm, between 0 and 200`); return; }
        if (typeof t.serie.h !== "number") avvisi.push(`${dove}: "${tipo}" is not a riser, h ignored`);
        else altezza = Math.round(hh);
      }
      let conDi = !!t.di;
      if (e.di != null) {
        if (typeof e.di !== "boolean") { dettagli.push(`${dove}: di must be true or false`); return; }
        if (!t.di) avvisi.push(`${dove}: "${tipo}" has no DI box of its own, option di ignored`);
        else conDi = e.di;
      }
      let shape: string | null = null;
      if (e.forma != null) {
        if (!t.forme) avvisi.push(`${dove}: "${tipo}" has no shapes (\`forma\`), ignored`);
        else if (typeof e.forma !== "string" || !Object.prototype.hasOwnProperty.call(t.forme, e.forma)) { dettagli.push(`${dove}: forma must be one of ${Object.keys(t.forme).join(", ")}`); return; }
        else shape = e.forma;
      }
      if (e.parti != null && !t.parti) avvisi.push(`${dove}: "${tipo}" has no parts, ignored`);
      let w = t.serie.w, d = t.serie.d;
      let parts: Record<string, unknown> | null = null;
      if (t.parti) {
        const pv = partiValide(t, e.parti);
        if ("errore" in pv) { dettagli.push(`${dove}: ${pv.errore}`); return; }
        parts = pv.parts;
        const chiave = t.parti.chiavi.map((k) => chiaveParte(parts![k])).join(",");
        const m = t.parti.tab[chiave];
        if (!m) { dettagli.push(`${dove}: combination of parts with no known size (${chiave})`); return; }
        [w, d] = m;
      } else if (t.misure) {
        // la sedia non dichiarata (chitarre e bassi: `serie` non la dice) per l'app è «seduto» (`it.sedia !== false`): stessa misura che l'editor dà all'apertura
        const chiave = t.misure.chiavi.map((k) => ((k in opz ? opz[k] : k === "sedia" ? t.serie.sedia !== false : t.serie[k] === true) ? "1" : "0")).join("");
        const m = t.misure.tab[chiave];
        if (!m) { dettagli.push(`${dove}: combination of options with no known size (${chiave})`); return; }
        [w, d] = m;
      }
      /* MCP P3: in piedi = `in_piedi: true`, oppure `sedia: false` chiesto a chi ha la figura in piedi (la sola `sedia: false` lasciava disegnata la figura seduta) */
      if (e.in_piedi != null && typeof e.in_piedi !== "boolean") { dettagli.push(`${dove}: in_piedi must be true or false`); return; }
      const inPiedi = !!t.piedi && (e.in_piedi === true || (e.in_piedi == null && e.sedia === false && !TASTIERISTI.has(tipo)));
      if (inPiedi) {
        if (e.sedia === true) avvisi.push(`${dove}: a standing player has no chair: in_piedi wins over sedia`);
        const chiave = t.piedi!.chiavi.map((k) => ((k in opz ? opz[k] : t.serie[k] === true) ? "1" : "0")).join("");
        const m = t.piedi!.tab[chiave];
        if (!m) { dettagli.push(`${dove}: combination of options with no known size (${chiave})`); return; }
        [w, d] = m;
        // `rot` è quello della figura, come per gli altri musicisti: non si gira niente (l'icona in piedi ha il tastierista dietro lo strumento)
      } else if (e.in_piedi === true && (t.opzioni?.includes("sedia") || t.serie.sedia === true || SEDUTI_SENZA_FIGURA.has(tipo))) {
        avvisi.push(`${dove}: "${tipo}" has no standing figure: drawn seated, as usual`);
      }
      if (shape && t.forme?.[shape]) [w, d] = t.forme[shape]!;   // il testo libero nasce 200×70, come nell'app
      const fc = Object.prototype.hasOwnProperty.call(FIATI_COMPATTO, tipo) ? FIATI_COMPATTO[tipo] : undefined;
      const compatto = !!fc && !doppia && num(e.w) === fc[0] && num(e.d) === fc[1];
      if (compatto) { w = fc![0]; d = fc![1]; }
      else if (e.w != null || e.d != null) {
        const ew = e.w == null ? w : num(e.w), ed = e.d == null ? d : num(e.d);
        if (!t.ridimensionabile) avvisi.push(`${dove}: "${tipo}" cannot be resized, default size kept`);
        else if (ew === null || ed === null || ew < LIMITI.misuraMin || ed < LIMITI.misuraMin || ew > LIMITI.misuraMax || ed > LIMITI.misuraMax) {
          dettagli.push(`${dove}: w and d between ${LIMITI.misuraMin} and ${LIMITI.misuraMax} cm`); return;
        } else { w = Math.round(ew); d = Math.round(ed); }
      }
      const it: Record<string, unknown> = { id: nuovoId(), type: tipo, x: Math.round(x), y: Math.round(y), rot, ...structuredClone(t.serie), w, d };
      if (compatto) { it.compatto = true; it.leggioDist = fc![2]; }
      if (parts) it.parts = parts;
      if (shape) it.shape = shape;
      if (e.d != null && t.ridimensionabile && "dAuto" in it) delete it.dAuto;   // scala: la lunghezza data a mano non segue più i gradini
      if (e.etichetta != null) { it.label = etichettaPulita(e.etichetta, dove, avvisi); nomeScritto(it); }   // «Cor 1» chiesto resta «Cor 1» quando l'editor apre
      else if (doppia && t.numerato && (tipo === "violapost" || tipo === "violoncello" || tipo === "contrabbasso")) {   // a due: «Viola 2-1», il primo verso il pubblico (KB musicisti.archi.numerazione-viole-celli-bassi)
        const n = numeri.get(t.numerato) ?? 0; numeri.set(t.numerato, n + 2); it.label = rot > 180 ? `${t.numerato} ${n + 1}-${n + 2}` : `${t.numerato} ${n + 2}-${n + 1}`;   // rot > 180: a sinistra del direttore
      }
      else if (t.numerato) { const n = (numeri.get(t.numerato) ?? 0) + 1; numeri.set(t.numerato, n); it.label = `${t.numerato} ${n}`; }
      else it.label = tipo === "tappeto" ? "" : t.etichetta ?? "";   // sul tappeto si suona: il suo nome finirebbe addosso a chi ci sta sopra (come nei modelli dell'app, `label: ""`)
      if (e.etichetta != null && t.numerato) numeri.set(t.numerato, (numeri.get(t.numerato) ?? 0) + 1);
      Object.assign(it, opz);
      if (inPiedi) { it.posa = "piedi"; if ("sedia" in it) it.sedia = false; }
      if (ownMic !== null) it.ownMic = ownMic;
      if (vsec !== null) it.vsec = vsec;
      if (altezza !== null) it.h = altezza;
      if (doppia) {
        it.doppia = true; if (sep !== null) it.sep = sep;
        // coppia 1-2 a sinistra del direttore: il segno dell'app per cui canali e pallini seguono i nomi
        const m = rot > 180 && (tipo === "violapost" || tipo === "violoncello" || tipo === "contrabbasso") ? /(\d+)\s*[-\u2013]\s*(\d+)$/.exec(String(it.label)) : null;
        if (m && Number(m[2]) === Number(m[1]) + 1) it.primoSx = true;
      }
      items.push(it);
      perIndice.set(i, { x: it.x as number, y: it.y as number, w, d, rot });
      perId.set(it.id as string, { x: it.x as number, y: it.y as number, w, d, rot });
      /* la DI box dello strumento: un elemento a parte, legato allo strumento (come fa l'app) */
      if (conDi && t.di) {
        const a = rot * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a);
        // P3: nella tastiera in piedi (`gira`) lo strumento è girato di 180° rispetto a quello solo: la DI lo segue (diOff è nel sistema dell'elemento)
        const [ox, oy]: [number, number] = inPiedi && t.piedi!.gira ? [-t.di.off[0], -t.di.off[1]] : t.di.off;
        const n = (numeri.get("DI") ?? 0) + 1; numeri.set("DI", n);
        const idDi = "i" + (items.length + 1);
        items.push({
          id: idDi, type: "dimono", x: Math.min(pw, Math.max(0, Math.round((it.x as number) + ox * c - oy * sn))), y: Math.min(pd, Math.max(0, Math.round((it.y as number) + ox * sn + oy * c))),
          rot: 0, w: t.di.w, d: t.di.d, label: `DI ${n}`, diFor: it.id, diType: t.di.diType, ...(t.di.diCh ? { diCh: t.di.diCh } : {}),
        });
        it.diId = idDi; it.diOff = [ox, oy];
      }
    });
  }
  if (items.length > LIMITI.elementi) dettagli.push(`elementi: with the DI boxes and companions there are ${items.length}, at most ${LIMITI.elementi}`);
  if (dettagli.length) return { ok: false, errore: "richiesta_non_valida", dettagli: dettagli.slice(0, 12) };

  const documento: Documento = {
    _doc: 1, _v: SCHEMA_APP, active: "V1",
    variants: [{
      id: "V1", name: "Scena 1",
      state: {
        _v: SCHEMA_APP, titolo, luogo: "",
        stage: { w: pw, d: pd, blocks: [{ x: 0, y: 0, w: pw, d: pd }] },
        items, inputs: [], outputs: [],
        ...(input.lingua === "it" || input.lingua === "en" ? { docLang: input.lingua } : {}),   // lingua del disegno, lo stesso campo dell'app; assente = come l'app
        _generatore: "mcp",   // non si vede: serve a misurare quanto l'utente corregge l'agente
      },
    }],
  };
  return { ok: true, titolo, documento, creati: items.length, avvisi };
}

export const LINK_APP = "https://stageplot.it/app/?p=";
export const linkProgetto = (id: string) => LINK_APP + id;
