// supabase/functions/_shared/condivisi.ts
//
// Che cosa vede un COLLABORATORE di un concerto (condivisione, lotto 1a, 29/12/2026). Funzione pura: dai dati grezzi di `cnd_dati` alla risposta.
//
// Regola opposta a quella del link pubblico: qui NIENTE passa se non è scritto in un elenco. Ogni oggetto in uscita si costruisce da zero, chiave per
// chiave, con il tipo controllato; una chiave nuova dell'app, finché non la si aggiunge qui, non esce. I numeri hanno un tetto (un telefono scritto come
// numero non passa), le parole a scelta vengono da `condivisi-catalogo.json`, il testo libero passa dal filtro dell'app (`scheda-filtro.js`, generato).
//
// Il filtro sbaglia: un nome dentro «Cosa» o un compenso scritto a parole sue possono passare. Per questo il titolare ha «Prova come», che mostra la
// stessa identica risposta e in più il numero di celle nascoste. Una riga non sparisce mai.
import CATALOGO from "./condivisi-catalogo.json" with { type: "json" };
import { projectVenueForPublicShare, sceltaVersioneCollaboratore } from "./project-sharing.ts";
import { dataIsoValida, fogliGiudica, fogliNorm, fogliRiservato, pianoGiornata, schedaCelle, schPulisci } from "./scheda-filtro.js";

/** Cambia quando cambia il filtro: entra nel segnatempo, così una pagina aperta ricarica ciò che il filtro nuovo decide diversamente. */
export const FILTRO_VERSIONE = 1;

type Rec = Record<string, unknown>;
const eRec = (x: unknown): x is Rec => typeof x === "object" && x !== null && !Array.isArray(x);
const VALORI = CATALOGO.valori as Record<string, string[]>;
const TIPI = CATALOGO.tipi as Record<string, { cat: string; serie: string; nomi: string[] }>;

// ───────── valori semplici
const TETTO = 1e6;   // centimetri: 10 km. Un numero di telefono ha più cifre
const numero = (x: unknown, tetto = TETTO): number | undefined => typeof x === "number" && Number.isFinite(x) && Math.abs(x) <= tetto ? x : undefined;
const colore = (x: unknown): string | undefined => typeof x === "string" && /^#[0-9a-f]{6}$/i.test(x) ? x : undefined;
const una = (x: unknown, ammesse: readonly string[]): string | undefined => typeof x === "string" && ammesse.includes(x) ? x : undefined;
const metti = (o: Rec, k: string, v: unknown) => { if (v !== undefined) o[k] = v; };
const punto = (p: unknown): number[] | undefined => {
  if (!Array.isArray(p) || p.length < 2 || p.length > 3) return undefined;
  const q = p.map((v) => numero(v));
  return q.some((v) => v === undefined) ? undefined : q as number[];
};
const punti = (x: unknown, max = 400): number[][] | undefined => {
  if (!Array.isArray(x) || !x.length || x.length > max) return undefined;
  const q = x.map(punto);
  return q.some((v) => !v) ? undefined : q as number[][];
};

// ───────── testi
/** Oltre al filtro dell'app, che giudica fogli riletti dal titolare prima della stampa: qui nessuno rilegge ogni volta, quindi si chiude di più. */
const SALUTE = /\b(allergen\w*|arachid\w*|crostace\w*|mollusch\w*|frutta secca|noc[ei]|nocciol\w*|pistacch\w*|sesamo|soia|lupin[oi]|solfit\w*|nichel|uov[ao]|favismo|anafil\w*|shock|epipen|nut allergy|peanuts?|shellfish|(esigenz|restrizion|preferenz)\w* aliment\w*|dietary|non (può mangiare|mangia|beve|tollera))(?![a-zà-ÿ])/i;
/** Accanto a queste parole un numero è un codice o un telefono, anche se sembra un anno: «PIN 1984». */
const CODICE = /\b(pin|cod|codic[ei]|pass|password|psw|pwd|cancell[oi]|port[ae]|portone|allarme|citofono|badge|lucchetto|tastierino|serratura|cassaforte|sbarra|cancelletto|combinazion\w*|wi-?fi|rete|chiav[ei]|tel|telefono|cell?|cellulare|int|interno)\b|#/iu;
/** Date intere e file di numeri che crescono («28, 29, 30, 31», «7-10, 15-19», «brani 3, 7, 12») non sono telefoni: si tolgono prima di giudicare, solo se non toccano altre cifre.
 *  Un anno da solo si toglie solo dai titoli: altrove «Ugo 1500» è un compenso. */
function senzaDate(x: string, titolo = false): string {
  if (CODICE.test(x)) return x;
  const mese = "(?:gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre)", anno = "(?:1[5-9]|20)\\d\\d", prima = "(?<!\\d[^\\p{L}\\d]{0,3})\\b", dopo = "\\b(?![^\\p{L}\\d]{0,3}\\d)";
  let t = x.replace(new RegExp("(?<=" + mese + "\\s)(?:19|20)\\d\\d" + dopo, "giu"), " , ").replace(new RegExp(prima + "(?:0?[1-9]|[12]\\d|3[01])[ ./\\-](?:0?[1-9]|1[0-2])[ ./\\-]" + anno + dopo, "gu"), " , ");
  if (titolo) t = t.replace(new RegExp(prima + anno + "(?:\\s?[‐‑–— \\-]\\s?" + anno + ")?" + dopo, "gu"), " , ");
  return t.replace(/(?<!\d[^\p{L}\d]{0,3})(\b(?:brani|pedane)\s)?\b\d{1,2}(?:\s?[,\-–]\s?\d{1,2})+\b(?![^\p{L}\d]{0,3}\d)/giu, (f, cose) => {
    const n = f.match(/\d+/g) ?? []; return n.length > 2 && f.includes(",") && n.every((v: string, i: number) => v[0] !== "0" && (cose || +v <= 31) && (!i || +v > +n[i - 1])) ? " , " : f;
  });
}
/** «Ugo Noce» è un cognome, «allergico alle noci» no. */
const senzaCognomi = (x: unknown) => String(x ?? "").replace(/(\p{L} )(Noc[ei]|Lupin[oi])\b/gu, "$1");
function riservatoQui(x: unknown, titolo = false): boolean {
  const u = senzaDate(String(x ?? "").normalize("NFKC"), titolo);
  if (/(?![0-9])\p{Nd}/u.test(u)) return true;   // cifre di un altro alfabeto: il filtro non le legge
  const t = fogliNorm(u).replace(/\s+/g, " ");
  if (fogliRiservato(t)) return true;   // un titolo compreso: «compenso trecento euro» non diventa innocuo perché sta in un titolo
  if (/\S\s+(at|chiocciola)\s+\S+\.[a-z]{2,}/i.test(t) || /\b[A-Z]{2}\s?\d{5,6}\b/.test(t)) return true;   // posta scritta a parole, targhe di una volta
  /* sette cifre di fila comunque separate sono un telefono; date, orari e CAP no */
  const cifre = t.replace(/\b(\d{1,2}[\/.\-]\d{1,2}([\/.\-]\d{2,4})?|\d{4}-\d{2}-\d{2}|\d{1,2}[:.]\d{2}|(19|20)\d\d[\/\-](19|20)?\d\d|\d{5}(?=\s+[A-ZÀ-Ý])|\d{1,3}[.,]\d{4,})(?!\d)/g, " x ");
  return /\d([^\p{L}\d×]{0,3}\d){6,}/u.test(cifre) || (!titolo && SALUTE.test(t));
}
/** Il testo se si può leggere, altrimenti null. Toglie le fonti («Fonte: …») e poi chiede al filtro dell'app. */
function pulito(grezzo: unknown, max: number, opz?: Rec): string | null {
  if (typeof grezzo !== "string" && typeof grezzo !== "number") return null;
  const g = String(grezzo), t = fogliNorm(schPulisci(g)).replace(/\s+/g, " ").trim();
  if (!t || t.length > max || g.length > 4 * max || riservatoQui(opz?.persona ? senzaCognomi(t) : t, opz?.titolo === true)) return null;
  return fogliGiudica(senzaDate(g, opz?.titolo === true), senzaDate(t, opz?.titolo === true), opz) === "" ? t : null;
}

const piega = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/([a-z])(\d)/g, "$1 $2").replace(/[^a-z0-9]+/g, " ").trim();
/** «Violini I 1-2» → «violini». Al massimo tre numeri di una o due cifre: di più non è una posizione, è un numero. */
function base(s: string): string | null {
  let n = 0;
  const p = piega(s).split(" ").filter((w) => { if (!/^(\d{1,2}|i{1,3}|iv|v|vi)$/.test(w)) return true; n++; return false; });
  return n > 3 ? null : p.join(" ");
}
/** Ruoli e scritte di mestiere che non sono nomi di un tipo del catalogo. */
const RUOLI = new Set(("coro,cori,corista,coristi,coriste,solista,solisti,vox,voce,voci,backing vocals,lead vocal,choir,soprano,soprani,contralto,contralti,alto,alti,tenore,tenori," +
  "baritono,baritoni,basso,bassi,s,a,t,b,mic,mics,microfono,microfoni,sax,flauto,flauti,oboe,oboi,clarinetto,clarinetti,fagotto,fagotti,corno,corni,corno inglese,ottavino,tromba,trombe," +
  "trombone,tromboni,tuba,violino,violini,viola,viole,violoncello,violoncelli,celli,contrabbasso,contrabbassi,arpa,percussioni,timpani,batteria,tastiera,tastiere,pianoforte,piano,chitarra," +
  "chitarre,direttore,direttrice,maestro,presentatore,presentatrice,relatore,relatori,ospite,ospiti,band,orchestra,archi,fiati,ottoni,legni,ritmica,vln,vla,vc,cb,fl,ob,cl,fg,cor,tr,tbn," +
  "gtr,el gtr,ac gtr,bass,drums,keys,kbd,perc,wedge,mix,monitor,spia,side,side fill,drum fill,in ear,iem,hearback,mixer,foh,regia,stage box,di,phantom,podio,pedana,scala,leggio,sgabello," +
  "sedia,tavolo,schermo,quinta,fondale,congas bongos").split(","));
const PER_CATEGORIA = new Map<string, Set<string>>();
for (const t of Object.values(TIPI)) {
  const s = PER_CATEGORIA.get(t.cat) ?? new Set<string>();
  for (const n of t.nomi) { const b = base(n); if (b) s.add(b); }
  PER_CATEGORIA.set(t.cat, s);
}
const SOLO_LATINE = /^[A-Za-zÀ-ÖØ-öø-ÿ0-9 .,\-–\/·°()'’"&:×+]*$/;
/** Un'etichetta riconosciuta = nome del catalogo (della stessa famiglia di elementi: «Viola» su un corista può essere una persona) o ruolo. */
function riconosciuta(etichetta: string, tipo: string): boolean {
  /* `base` butta via ciò che non è una lettera latina o una cifra: «Voce 80€» e «Coro Мария» sembrerebbero «voce» e «coro» */
  if (TIPI[tipo] && (TIPI[tipo].serie === etichetta || TIPI[tipo].nomi.includes(etichetta))) return true;
  if (!SOLO_LATINE.test(etichetta) || riservatoQui(etichetta)) return false;
  if (/^Fila [A-Z0-9]{1,3} · \d{1,3}$/.test(etichetta)) return true;
  const b = base(etichetta);
  if (b === null) return false;
  if (b === "") return true;   // solo un numero di una o due cifre
  const famiglia = PER_CATEGORIA.get(TIPI[tipo]?.cat ?? "");
  return !!famiglia?.has(b) || (RUOLI.has(b) && !(TIPI[tipo]?.cat === "Persone e voci" && b === "viola"));
}
/** L'etichetta che esce: quella scritta se si può, altrimenti il nome dell'elemento nel catalogo. Vuota resta vuota. */
function etichetta(x: unknown, tipo: string, nomi: boolean): string | undefined {
  if (typeof x !== "string" && typeof x !== "number") return undefined;
  const t = fogliNorm(String(x)).trim();
  if (!t) return String(x).trim() ? TIPI[tipo]?.serie ?? "" : "";   // scritta solo con segni che il filtro non legge
  if (riconosciuta(t, tipo)) return t;
  if (nomi && t.length <= 200 && !riservatoQui(senzaCognomi(x))) return String(x);
  return TIPI[tipo]?.serie ?? "";
}
/** Un testo che è un nome di persona: solo con «Nomi», e solo se non porta altro. */
const persona = (x: unknown, nomi: boolean, max = 60): string | undefined => nomi ? pulito(x, max, { persona: true }) ?? undefined : undefined;

// ───────── elementi
/** Numeri e sì/no che servono al disegno. */
const ELEMENTO = ("x,y,z,w,d,h,rot,sep,vsec,lblSize,lblOff,lblAbove,opacity,spess,leggioDist,ng,gv,ch,outCh,dmxIn,dmxOut,foh,sedia,leggio,leggio2,doppia,donna,podio,panca,sgab,stereo,mir," +
  "lucetta,locked,primoDx,primoSx,nomeFisso,compatto,inPiedi,poltrona,puntale,pedaliera,ampli,ampMic,ampDi,strMic,tapLine,lineStereo,pedXlr,balOut,nomic,mano,mic,ownMic,pass,diMultiCh," +
  "diSchema,misuraDaConf,rackU,rackPos,rackUh,fig,canaliLista,kva,_chain").split(",");
const SCELTE: Record<string, readonly string[]> = {
  look: ["schematico", "illustrato"], shape: VALORI.shape, shapeStyle: ["outline", "dashed", "area", "passaggio"], align: ["left", "center", "right"],
  micMode: ["tonda", "giraffa", "mano", "pano", "archetto", "lavalier"], micType: ["palmare", "collodoca"], headMic: ["archetto", "asta", "mano"], miking: VALORI.miking,
  labelMode: ["auto", "abbr", "full", "always", "hidden"], posa: ["piedi"], taglia: ["8", "10", "12"], rug: ["nero", "bianco"], tinta: VALORI.tinta, dimSide: ["auto", "none", "top", "bottom", "left", "right"],
  diType: ["attiva", "passiva"], diCh: ["mono", "stereo", "multi"], ascolto: ["iem", "pm", "wedge"], sgabTipo: VALORI.sgabTipo, rampType: VALORI.rampType,
  hw: VALORI.hw, bm: VALORI.bm, lm: VALORI.lm, pm: VALORI.pm, pro: VALORI.pro,
};
const COLORI = ["fill", "txtColor", "zcol"];
const RIFERIMENTI = ["diFor", "diId", "rackId", "ascoltoId"];

/** I codici degli elementi li scrive l'app («i13», «gi13»): quelli di altra forma, che possono contenere parole, si rinumerano. */
function rinomina() {
  const m = new Map<string, string>();
  return (x: unknown, prefisso: string): string | undefined => {
    if ((typeof x !== "string" && typeof x !== "number") || x === "") return undefined;
    const s = String(x);
    if (/^g?i\d{1,6}$/.test(s)) return s;
    const k = prefisso + "\u0000" + s;
    if (!m.has(k)) m.set(k, prefisso + (m.size + 1));
    return m.get(k);
  };
}
const eTesto = (it: Rec) => it.type === "testo" || (it.type === "forma" && it.shape === "testo");

function forme(x: unknown, nomi: boolean): Rec[] {
  if (!Array.isArray(x)) return [];
  const out: Rec[] = [];
  for (const f of x.slice(0, 400)) {
    if (!eRec(f)) continue;
    const k = una(f.k, ["rect", "ell", "line", "poly", "text"]); if (!k) continue;
    const g: Rec = { k };
    for (const c of ["fill", "stroke"]) metti(g, c, colore(f[c]));
    for (const c of ["sw", "rot", "x", "y", "w", "h", "r", "cx", "cy", "rx", "ry", "x1", "y1", "x2", "y2", "size"]) metti(g, c, numero(f[c]));
    if (k === "poly") {
      const p = punti(f.pts, 2000); if (!p) continue;
      g.pts = p;
      if (Array.isArray(f.holes)) { const h = f.holes.slice(0, 50).map((q) => punti(q, 2000)).filter((q) => q); if (h.length) g.holes = h; }
    }
    if (k === "text") { const s = nomi && typeof f.s === "string" && f.s.trim() && !riservatoQui(f.s) ? f.s.slice(0, 200) : null; if (s === null) continue; g.s = s; }
    out.push(g);
  }
  return out;
}

function elemento(it: Rec, nomi: boolean, codice: ReturnType<typeof rinomina>): Rec | null {
  const tipo = typeof it.type === "string" && Object.hasOwn(TIPI, it.type) ? it.type : null;
  if (!tipo) return null;   // un tipo che l'app non conosce non si disegna
  if (eTesto(it) && (!nomi || typeof it.label !== "string" || riservatoQui(it.label))) return null;   // casella di testo libero
  const o: Rec = { type: tipo };
  metti(o, "id", codice(it.id, "x")); metti(o, "grp", codice(it.grp, "g"));
  for (const k of ELEMENTO) metti(o, k, typeof it[k] === "boolean" ? it[k] : numero(it[k]));
  for (const k of Object.keys(SCELTE)) metti(o, k, una(it[k], SCELTE[k]));
  for (const k of COLORI) metti(o, k, colore(it[k]));
  for (const k of RIFERIMENTI) metti(o, k, codice(it[k], "x"));
  for (const k of ["label", "label2"]) metti(o, k, etichetta(it[k], tipo, nomi));
  /* il microfono scritto su una zona: dal catalogo, o una sigla di modello («u87», «AT4050»); un'altra parola può essere un nome */
  if (typeof it.mic === "string" && (VALORI.mic.includes(it.mic) || (/^[A-Za-z]{1,2}-?\d{2,4}[A-Za-z]{0,3}$/.test(it.mic) && !riservatoQui(it.mic)))) o.mic = it.mic;
  if (typeof it.abbr === "string") { const a = etichetta(it.abbr, tipo, nomi); if (a === it.abbr) o.abbr = a; }   // una sigla non riconosciuta la rifà l'app
  metti(o, "pts", punti(it.pts)); metti(o, "micPos", punto(it.micPos)); metti(o, "diOff", punto(it.diOff));
  if (typeof it.fila === "string" && /^([A-Z]{1,2}|\d{1,3})$/.test(it.fila)) { o.fila = it.fila; metti(o, "posto", numero(it.posto, 999)); }
  for (const k of ["persona", "perChi", "rfChi"]) metti(o, k, persona(it[k], nomi));
  if (eRec(it.parts)) {
    const p: Rec = {};
    for (const k of VALORI.parti) metti(p, k, typeof it.parts[k] === "boolean" ? it.parts[k] : numero(it.parts[k], 99) ?? una(it.parts[k], VALORI.partiScelte));
    o.parts = p;
  }
  if (eRec(it.mount)) { const m: Rec = {}; metti(m, "mode", una(it.mount.mode, ["stand", "hung"])); metti(m, "h", numero(it.mount.h)); metti(m, "safety", una(it.mount.safety, ["present", "missing"])); if (Object.keys(m).length) o.mount = m; }
  if (eRec(it.mod)) { const m: Rec = {}; for (const k of ["w", "h", "d"]) metti(m, k, numero(it.mod[k])); for (const k of ["vert", "grid"]) if (it.mod[k] === true) m[k] = true; metti(m, "kind", una(it.mod.kind, VALORI.modKind)); if (m.kind) o.mod = m; }
  if (eRec(it.rig)) {
    const m: Rec = {}; for (const k of ["h", "n", "corsa"]) metti(m, k, numero(it.rig[k])); if (it.rig.mot === true) m.mot = true;
    if (Array.isArray(it.rig.calate)) { const c = ["a", "b"].filter((e) => (it.rig as Rec).calate instanceof Array && ((it.rig as Rec).calate as unknown[]).includes(e)); if (c.length) m.calate = c; }
    if (Object.keys(m).length) o.rig = m;
  }
  if (eRec(it.platea)) { const m: Rec = {}; for (const k of ["passo", "passoFile", "corridoio"]) metti(m, k, numero(it.platea[k])); o.platea = m; }
  if (eRec(it.cust)) o.cust = { nome: etichetta(it.cust.nome, tipo, nomi) || "Elemento personalizzato", shapes: forme(it.cust.shapes, nomi) };   // niente descrizione, ingressi, modello di origine
  return o;
}

/** Il nome che il titolare dà a una versione o a un'alternativa è testo libero («Prova con Ugo»): con «Nomi» spento esce solo se è uno di quelli di serie. */
const nomeVersione = (x: unknown, max: number, nomi: boolean): string | null => {
  const t = pulito(x, max, { titolo: true });
  return t !== null && (nomi || /^(versione|variante|alternativa|disposizione|opzione|scena|palco|version|option|layout)( ([a-z]|\d{1,3}))?$/i.test(t)) ? t : null;
};
// ───────── stato del palco
const STATO_VERI = ["quoteDaTerra", "latiTeatro", "coloreFamiglie", "layerAudio", "layerPower", "ordineAuto"];
const STATO_SCELTE: Record<string, readonly string[]> = {
  status: ["bozza", "revisione", "approvato", "superato"], misureStile: ["mx", "xh", "mt"], pedMisure: ["h", "none"], namesMode: ["auto", "on", "off"], docLang: ["it", "en"], docUnits: ["ft", "both"],
  lookDefault: ["illustrato", "schematico"], tipoEvento: ["conferenza", "concerto"],
};
/** Lo stato di una versione, solo con le chiavi dell'elenco. `nomi` = parte «Nomi dei musicisti» accesa. */
export function palcoPerCollaboratore(stato: Rec, nomi: boolean): Rec {
  const o: Rec = {}, codice = rinomina();
  metti(o, "_v", numero(stato._v, 999)); metti(o, "versione", numero(stato.versione, 999)); metti(o, "zonaGap", numero(stato.zonaGap)); metti(o, "dv", numero(stato.dv, 9));
  for (const k of STATO_VERI) if (typeof stato[k] === "boolean") o[k] = stato[k];
  for (const k of Object.keys(STATO_SCELTE)) metti(o, k, una(stato[k], STATO_SCELTE[k]));
  o.titolo = (nomi && pulito(stato.titolo, 120, { titolo: true })) || ""; metti(o, "variante", nomeVersione(stato.variante, 60, nomi) ?? undefined);
  o.etichette = nomi ? una(stato.etichette, ["strumento", "persona", "entrambi"]) ?? "strumento" : "strumento";
  if (eRec(stato.stage)) {
    const s: Rec = {}; metti(s, "w", numero(stato.stage.w)); metti(s, "d", numero(stato.stage.d)); if (stato.stage._provisional === true) s._provisional = true;
    if (Array.isArray(stato.stage.blocks)) {
      s.blocks = stato.stage.blocks.slice(0, 200).filter(eRec).map((b) => {
        const r: Rec = {}; for (const k of ["x", "y", "w", "d", "h"]) metti(r, k, numero(b[k])); if (b.shape === "semi") r.shape = "semi"; metti(r, "flat", una(b.flat, ["top", "bottom", "left", "right"])); metti(r, "pts", punti(b.pts, 60)); return r;
      });
    }
    o.stage = s;
  }
  o.items = (Array.isArray(stato.items) ? stato.items : []).filter(eRec).map((it) => elemento(it, nomi, codice)).filter((x) => x);
  if (Array.isArray(stato.zones)) {
    o.zones = stato.zones.slice(0, 100).filter(eRec).map((z) => {
      const r: Rec = { kind: z.kind === "power" ? "power" : "audio" }; metti(r, "id", codice(z.id, "z")); for (const k of ["x", "y", "w", "d"]) metti(r, k, numero(z[k])); metti(r, "color", colore(z.color));
      const l = typeof z.label === "string" ? z.label.trim() : ""; r.label = l && !riservatoQui(l) && (nomi || (SOLO_LATINE.test(l) && RUOLI.has(base(l) ?? "-"))) ? l.slice(0, 24) : ""; return r;
    });
  }
  if (eRec(stato.venue) && stato.venue.enabled !== false) {
    const v: Rec = { enabled: true, locked: true };   // il nome del file e la calibrazione non servono al disegno
    for (const k of ["x", "y", "w", "h", "rot", "opacity"]) metti(v, k, numero(stato.venue[k], 1e7));
    o.venue = v;
  }
  return o;
}

/** L'immagine della planimetria di QUELLA versione. Accesa spenta nel disegno = non esce. Mai le immagini delle altre versioni. */
export function planimetriaPerCollaboratore(grezza: unknown, documento: unknown, scelta: { id: string | null; stato: Rec }): Rec | null {
  if (!eRec(scelta.stato.venue) || scelta.stato.venue.enabled === false) return null;
  let p: unknown = grezza;
  if (typeof p === "string") { try { p = JSON.parse(p); } catch { p = null; } }
  let img: unknown = null;
  if (eRec(p) && p._venueDoc === 1) { if (scelta.id !== null) img = projectVenueForPublicShare(p, documento, scelta.id); }
  else if (eRec(p) && p._venueDoc === undefined && (scelta.id === null || (eRec(documento) && Array.isArray(documento.variants) && documento.variants.length === 1))) img = p;   // formato vecchio, senza scritto di chi è: solo se la versione è una
  if (typeof img === "string") { try { img = JSON.parse(img); } catch { img = null; } }
  if (!eRec(img) || typeof img._dataUrl !== "string") img = scelta.stato.venue;
  if (!eRec(img) || typeof img._dataUrl !== "string" || !/^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/]/.test(img._dataUrl) || /[^A-Za-z0-9+/=]/.test(img._dataUrl.slice(img._dataUrl.indexOf(",") + 1))) return null;
  const o: Rec = { _dataUrl: img._dataUrl };
  for (const k of ["_imgW", "_imgH"]) metti(o, k, numero(img[k], 1e5));
  return o;
}

// ───────── scheda
class Conto { n = 0; }
const pieno = (x: unknown) => typeof x === "string" && x.trim() !== "" && !/^[—–\-\s]+$/.test(x);
/** Una cella accessoria: esce solo se pulita, da sola e letta insieme a ciò di cui parla («Compenso» + «trecento»). Nascosta = contata. */
function cella(x: unknown, conto: Conto, insieme = "", max = 300): string | undefined {
  if (!pieno(x)) return undefined;
  const t = pulito(x, max);
  if (t !== null && (!insieme || !riservatoQui(insieme + ": " + t))) return t;
  conto.n++;
  return undefined;
}

/** Di che cosa parla una riga riservata: da qui in giù niente è innocuo, comunque sia scritto. */
const ARGOMENTO = /\b(allerg|intoller|celiac|diet[ae]|esigenz|restrizion|preferenz|vegan|vegetar|compens|cachet|ingagg|pagament|rimbors|fattur|iban|targ(a|he)\b|chiav[ei]|codic[ei](?! abbigliamento)|password|psw|pwd|pin\b|combinazion|riservat|privat[ao])/i;
const SEPARATORE = (c: string[]) => c.every((x) => /^:?-+:?$/.test(x) || x === "");
/** Le celle degli orari si leggono per posizione: se un'intestazione non è quella dell'app, o una riga è aperta, non si sa che cosa c'è in ogni colonna. */
function tabellaNota(testo: string): boolean {
  const righe = testo.split("\n").map((r) => r.trim()).filter(Boolean);
  return righe.every((riga, i) => {
    if (!riga.startsWith("|")) return true;
    const c = schedaCelle(riga) as string[] | null, dopo = righe[i + 1] ? schedaCelle(righe[i + 1]) as string[] | null : null;
    if (!c || c.length !== 5 && !SEPARATORE(c)) return false;   // riga aperta, o celle in meno: la nota finirebbe sotto «Dove»
    return !(dopo && SEPARATORE(dopo) && dopo.some((x) => x)) || c.map((x) => x.toLowerCase()).join("|") === "ora|cosa|chi|dove|nota";
  });
}
/** Orari, riga per riga (§ 7). Ogni riga scritta esce: al peggio resta «Visibile al titolare». La colonna Nota è testo libero: esce solo se il titolare l'ha accesa. */
export function orariPerCollaboratore(testo: string, nomi: boolean, chiedi: string, conto: Conto, conNote = false): Rec[] {
  const sicura = tabellaNota(testo);
  return (pianoGiornata(testo, { prudente: true }) as Rec[]).map((r) => {
    const o: Rec = {};
    if (r.giorno) o.giorno = r.giorno;
    if (r.ora && !r.quando) { o.ora = r.ora; if (r.fine) o.fine = r.fine; } else { o.da_chiarire = true; if (pieno(r.quando)) conto.n++; }
    if (r.stato === "da_chiarire") o.da_chiarire = true;
    const cosa = sicura ? pulito(r.cosa, 300) : null;
    if (cosa !== null) o.cosa = cosa; else { o.cosa = chiedi; o.nascosta = true; if (pieno(r.cosa)) conto.n++; }
    if (!sicura) { conto.n += [nomi ? r.chi : "", r.dove, r.appunto].filter(pieno).length; return o; }
    /* ogni cella si legge insieme a «Cosa» com'è scritta, anche se non esce: accanto a «Compensi», «trecento a Ugo» è un compenso */
    const intera = String(r.cosa ?? "");
    if (cosa === null && ARGOMENTO.test(intera)) { conto.n += [nomi ? r.chi : "", r.dove, r.appunto].filter(pieno).length; return o; }   // «Chiavi» e poi, nella nota, «sotto il vaso»
    if (nomi) metti(o, "chi", cella(r.chi, conto, intera));
    metti(o, "dove", cella(r.dove, conto, intera)); if (conNote) metti(o, "nota", cella(r.appunto, conto, intera)); else if (pieno(r.appunto)) conto.n++;
    return o;
  });
}

const COLONNE: [string, RegExp][] = [["n", /^(n|n°|nº|n\.|num|numero|#)$/], ["titolo", /^(titolo|brano|title|song)$/], ["chi", /^(chi|chi canta|canta|cantante|cantanti|voce|voci|solista|solisti|who|singer)$/], ["nota", /^(note|nota|notes)$/]];
/** Scaletta: numero, titolo e note tecniche; chi canta solo con «Nomi». Una colonna che non si conosce non esce, e si conta. */
export function scalettaPerCollaboratore(testo: string, nomi: boolean, chiedi: string, conto: Conto, conNote = false): Rec[] {
  const righe = testo.split("\n").map((r) => r.trim()).filter(Boolean), out: Rec[] = [];
  let col: (string | null)[] = ["n", "titolo", "chi", "nota"];
  righe.forEach((riga, i) => {
    const c = schedaCelle(riga) as string[] | null;
    if (c && SEPARATORE(c)) return;
    const dopo = c && righe[i + 1] ? schedaCelle(righe[i + 1]) as string[] | null : null;
    if (c && dopo && SEPARATORE(dopo) && dopo.some((x) => x)) {   // intestazione
      col = c.map((x) => COLONNE.find(([, re]) => re.test(x.toLowerCase()))?.[0] ?? null); return;
    }
    if (c && c.length !== col.length) { conto.n += c.filter(pieno).length; out.push({ titolo: chiedi, nascosta: true }); return; }   // celle in più o in meno: non si sa che cosa c'è in ognuna
    const v: Record<string, string> = {};
    if (c) c.forEach((x, j) => { const k = col[j] ?? null; if (k && !v[k]) v[k] = x; else if (pieno(x)) conto.n++; });
    else v.titolo = riga.replace(/^[-*•]\s+/, "").replace(/^#{1,6}\s+/, "");
    const o: Rec = {};
    if (v.n && /^\d{1,3}[a-z]?\.?$/i.test(v.n)) o.n = v.n.replace(/\.$/, ""); else if (pieno(v.n)) conto.n++;
    const t = pulito(v.titolo, 200, { titolo: true });
    if (t !== null) o.titolo = t; else { o.titolo = chiedi; o.nascosta = true; if (pieno(v.titolo)) conto.n++; }
    if (nomi) metti(o, "chi", cella(v.chi, conto));
    /* le note escono solo se il titolare le ha accese e `cnd_dati` le ha riscritte senza la fonte e senza il commento del titolare */
    if (conNote) metti(o, "nota", cella(v.nota, conto, v.titolo ?? "")); else if (pieno(v.nota)) conto.n++;
    out.push(o);
  });
  return out;
}

/** Le etichette che si conoscono. Le altre possono essere una persona: «Ugo: Visibile al titolare» fra i pasti direbbe già qualcosa di Ugo. */
const PAROLE_VOCE = new Set(("colazione,pranzo,cena,pasti,pasto,catering,buffet,rinfresco,merenda,acqua,bar,ristorante,orario,orari,ora,ore,dove,luogo,indirizzo,ingresso,accesso,accessi,arrivo,arrivi,partenza,scarico,carico,materiale," +
  "materiali,merci,zona,auto,parcheggio,parcheggi,ztl,permessi,permesso,camerini,camerino,corrente,palco,teatro,service,hotel,albergo,check,in,out,pernottamento,viaggio,trasporto,trasporti,mezzi,furgone,furgoni," +
  "leggii,strumenti,allergie,diete,esigenze,alimentari,montaggio,smontaggio,prove,e,del,della,dei,degli,delle,di,al,alla,per,il,la,lo,i,gli,le").split(","));
/** Chi, non che cosa: da sole possono stare sotto «Compensi» o «Allergie», quindi non riaprono un blocco e con «Nomi» spento non dicono il testo. */
const GRUPPI = new Set("orchestra,coro,band,tecnici,musicisti,artisti".split(","));
const parole = (et: string) => piega(et).split(" ").filter((w) => w && !/^\d{1,2}$/.test(w));
const voceNota = (et: string) => { const p = parole(et); return p.length > 0 && p.length <= 6 && p.every((w) => PAROLE_VOCE.has(w) || GRUPPI.has(w)) && p.some((w) => w.length > 3 || ["bar", "ora", "ore", "ztl"].includes(w)); };
const soloGruppo = (et: string) => { const p = parole(et); return p.some((w) => GRUPPI.has(w)) && p.every((w) => GRUPPI.has(w) || w.length < 4); };
/** «Mario Rossi (audio), L. Verdi»: solo parole con la maiuscola. */
const soloNomi = (x: string) => { const p = x.replace(/\([^)]*\)/g, " ").split(/[,;\/+&]| e /).map((w) => w.trim()).filter(Boolean); return { n: p.length, si: p.length > 0 && p.every((w) => /^[A-ZÀ-Ý][\p{L}'’]*\.?( ?[A-ZÀ-Ý][\p{L}'’]*\.?){0,3}$/u.test(w)) }; };
const eLuogo = (et: string, n: number) => /^(dove|luogo|indirizzo|ingresso|accesso|teatro|bar|ristorante|zona|parcheggio|parcheggi|scarico|carico)\b/i.test(et) || (n === 1 && /^(hotel|albergo)\b/i.test(et));
/** «Cena: Pizzeria Da Gigi» è un posto, non una persona. */
const LOCALE = /^(pizzeria|trattoria|osteria|ristorante|bar|hotel|albergo|agriturismo|mensa)\b(?!.* e )[^,;\/+&]*$/i;
/** «Compensi: vedi sotto» porta un testo, ma l'elenco viene dopo. */
const RIMANDO = /\b(sotto|segu\w*|elenco|lista|qui|oltre|ecco|vedi|dopo)\b|[↓:]$/i;
const DA_CHIARIRE = /\bda (confermare|verificare|definire|chiarire)\b/gi;
/** Pasti e logistica: testo a righe. Dopo una riga riservata resta nascosto ciò che segue. Se è un TITOLO («Allergie», «## Compensi», una tabella con «Allergia») si riapre solo quando
 *  il suo elenco è finito: un titolo «#» di pari rango, oppure una voce che si conosce scritta più in fuori delle righe viste, o dopo una riga vuota. Se invece porta già il suo testo
 *  («Targa: …») basta la voce conosciuta dopo. Un gruppo di persone («Orchestra: …») non riapre mai.
 *  Con «Nomi» spento escono solo le voci conosciute: di un'altra etichetta, di una tabella o di una riga sciolta non si sa se è una persona. */
export function vociPerCollaboratore(testo: string, nomi: boolean, chiedi: string, conto: Conto): Rec[] {
  const out: Rec[] = []; let vuota = false, blocco: { livello: number; rango: number; titolo: boolean; righe: number; dentro: boolean } | null = null;
  for (const grezza of testo.split("\n")) {
    const riga = grezza.trim(); if (!riga) { vuota = true; continue; }
    const celle = schedaCelle(riga) as string[] | null;
    if (celle && SEPARATORE(celle)) continue;
    const punto = /^[-*•]\s+/.test(riga), rango = /^#{1,6}(?=\s)/.exec(riga)?.[0].length ?? 0, livello = /^\s*/.exec(grezza)![0].replace(/\t/g, "    ").length * 2 + (punto ? 1 : 0);
    const t = (celle ? celle.filter(Boolean).join(" · ") : riga).replace(/^[-*•]\s+/, "").replace(/^#{1,6}\s+/, "");
    const m = celle ? null : /^\**([^:|]{1,60}?)\**:\**(?:\s+(.*))?$/.exec(t), titolo = !celle && !m && (rango > 0 || /^\*\*[^*]+\*\*$/.test(t));
    const et = m ? m[1].trim() : titolo ? t.replace(/\*/g, "").trim() : "", corpo = m ? (m[2] ?? "").trim() : titolo ? "" : t;
    const nota = !!et && voceNota(et), argomento = ARGOMENTO.test(et || (t.length <= 40 ? t : ""));
    const ok = !argomento && pulito(t.replace(/(\d): /, "$1 - "), 500) !== null && (!et || pulito(et, 60) !== null) && (!corpo || pulito(corpo, 500) !== null);
    if (blocco) {
      const fuori: boolean = !ok || !nota || soloGruppo(et) ? false : rango > 0 ? !blocco.rango || rango <= blocco.rango : blocco.rango > 0 ? false
        : livello <= blocco.livello && (!blocco.titolo || blocco.righe > 0 && (blocco.dentro || vuota && !punto));
      if (fuori) blocco = null; else { blocco.righe++; if (livello > blocco.livello) blocco.dentro = true; }
    }
    /* Una riga riservata apre un blocco. Dentro uno già aperto lo rinnova solo un altro titolo riservato, allo stesso livello o più in fuori, e senza abbassare il rango:
       «Allergie … Compensi … Furgone: trecento» ricomincia da «Compensi». «Orario da confermare» invece non annuncia niente: basta la voce conosciuta dopo. */
    const attesa = !ok && !argomento && !ARGOMENTO.test(t) && pulito(t.replace(DA_CHIARIRE, " "), 500) !== null, apre = !attesa && (!(m && corpo) || argomento && RIMANDO.test(corpo));
    if (!ok && (!blocco || apre && (argomento || !!et || !blocco.titolo || blocco.dentro) && livello <= blocco.livello && (!blocco.rango || rango > 0 && rango <= blocco.rango))) blocco = { livello, rango, titolo: apre, righe: 0, dentro: false };
    vuota = false;
    const elenco = soloNomi(corpo);
    const persona = !nomi && (et ? !nota || !!corpo && (soloGruppo(et) || elenco.si && !eLuogo(et, elenco.n) && !LOCALE.test(corpo)) : !!celle || !PAROLE_VOCE.has(parole(t)[0] ?? "") || (parole(t)[0] ?? "").length < 4 || /\s["'«(]?[A-ZÀ-Ý]/.test(t));
    if (ok && !blocco && !persona) { const o: Rec = { testo: corpo ? pulito(corpo, 500)! : "" }; if (et) o.etichetta = pulito(et, 60)!; out.push(o); continue; }
    conto.n++;
    const o: Rec = { testo: chiedi, nascosta: true }; if (nota) o.etichetta = et;
    out.push(o);
  }
  return out;
}

// ───────── la risposta
export type DatiGrezzi = { titolare?: { nome?: unknown; email?: unknown }; titolo?: unknown; livello?: unknown; parti?: unknown; ancora?: unknown; ancora_gruppo?: unknown; documento?: unknown; eventi?: unknown; planimetria?: unknown; sezioni?: unknown; scaletta_note?: unknown };

/** Da `cnd_dati` alla risposta di `condiviso-leggi`. Una parte spenta non compare, nemmeno vuota. `conNascoste` solo quando il titolare prova un invito. */
export function rispostaCollaboratore(d: DatiGrezzi, segno: string, conNascoste = false): Rec {
  const parti = new Set((Array.isArray(d.parti) ? d.parti : []).filter((x): x is string => typeof x === "string")), nomi = parti.has("nomi");
  const email = typeof d.titolare?.email === "string" ? d.titolare.email : "", nome = typeof d.titolare?.nome === "string" && d.titolare.nome.trim() ? d.titolare.nome.trim().slice(0, 80) : email;
  const chiedi = "Visibile al titolare", nascoste: Record<string, number> = {};
  const scelta = sceltaVersioneCollaboratore(d.documento, typeof d.ancora === "string" ? d.ancora : null, typeof d.ancora_gruppo === "string" ? d.ancora_gruppo : null);
  const ev = scelta && eRec(d.eventi) && eRec(d.eventi[scelta.id ?? ""]) ? d.eventi[scelta.id ?? ""] as Rec : {};
  const evento: Rec = { titolo: pulito(d.titolo, 120, { titolo: true }) ?? "Concerto" };
  if (ev.data_da_chiarire === true) evento.data_da_chiarire = true; else if (typeof ev.data === "string" && dataIsoValida(ev.data)) evento.data = ev.data;
  if (ev.ora_da_chiarire === true) evento.ora_da_chiarire = true; else if (typeof ev.ora === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(ev.ora)) evento.ora = ev.ora;
  metti(evento, "luogo", pulito(ev.luogo, 120) ?? undefined);
  const r: Rec = { segno, titolare: { nome, email }, livello: d.livello === "propone" ? "propone" : "guarda", parti: ["palco", "orari", "scaletta", "nomi", "note", "pasti", "logistica"].filter((p) => parti.has(p)), evento };
  if (parti.has("palco")) {
    if (!scelta) r.palco = { assente: true };   // l'alternativa condivisa non c'è più: «sta sistemando il palco»
    else {
      r.palco = { nome: nomeVersione(scelta.nome, 80, nomi) ?? (scelta.numero ? "Versione " + scelta.numero : ""), numero: scelta.numero, stato: palcoPerCollaboratore(scelta.stato, nomi) };
      const img = planimetriaPerCollaboratore(d.planimetria, d.documento, scelta); if (img) r.planimetria = img;
    }
  }
  const sez = eRec(d.sezioni) ? d.sezioni : {}, testo = (k: string) => typeof sez[k] === "string" ? sez[k] as string : "";
  const parte = (p: string, f: (c: Conto) => Rec[]) => { if (!parti.has(p)) return; const c = new Conto(); r[p] = f(c); if (c.n) nascoste[p] = c.n; };
  parte("orari", (c) => orariPerCollaboratore(testo("convocazioni"), nomi, chiedi, c, parti.has("note")));
  parte("scaletta", (c) => scalettaPerCollaboratore(testo("scaletta"), nomi, chiedi, c, parti.has("note") && d.scaletta_note === true));
  parte("pasti", (c) => vociPerCollaboratore(testo("pasti"), nomi, chiedi, c));
  parte("logistica", (c) => vociPerCollaboratore(testo("logistica"), nomi, chiedi, c));
  if (conNascoste) r.nascoste = nascoste;
  return r;
}

/** Segnatempo opaco: quello del database (che cambia con progetto, scheda e invito) mescolato con la versione del filtro. */
export async function segnoOpaco(delDatabase: string, come: string | null): Promise<string> {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`cnd|${FILTRO_VERSIONE}|${come ?? ""}|${delDatabase}`));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
