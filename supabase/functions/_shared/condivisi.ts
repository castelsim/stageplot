// supabase/functions/_shared/condivisi.ts
//
// Che cosa vede un COLLABORATORE di un concerto (condivisione, lotto 1a, 29/12/2026). Funzione pura: dai dati grezzi di `cnd_dati` alla risposta.
//
// Regola opposta a quella del link pubblico: qui NIENTE passa se non è scritto in un elenco. Ogni oggetto in uscita si costruisce da zero, chiave per
// chiave, con il tipo controllato; una chiave nuova dell'app, finché non la si aggiunge qui, non esce. I numeri hanno un tetto (un telefono scritto come
// numero non passa), le parole a scelta vengono da `condivisi-catalogo.json`, il testo libero passa dal filtro dell'app (`scheda-filtro.js`, generato).
//
// Il filtro sbaglia: un nome dentro «Cosa» o un compenso scritto a parole sue possono passare. Per questo il titolare ha «Prova come», che mostra la
// stessa identica risposta e in più il numero di celle nascoste. Una riga non sparisce mai, con una sola
// eccezione: con «Pasti» spento un pasto non esce da nessuna parte, nemmeno la sua ora (30/12/2026).
import CATALOGO from "./condivisi-catalogo.json" with { type: "json" };
import { immaginePulita } from "./immagine-pulita.ts";
import { projectVenueForPublicShare, sceltaVersioneCollaboratore } from "./project-sharing.ts";
import { dataIsoValida, fogliGiudica, fogliNorm, fogliRiservato, pianoGiornata, schedaCelle, schPulisci, fogliSenzaPaga, fogliNumeroVago, PIANO_PASTI } from "./scheda-filtro.js";

/** Cambia quando cambia il filtro: entra nel segnatempo, così una pagina aperta ricarica ciò che il filtro nuovo decide diversamente. */
export const FILTRO_VERSIONE = 3;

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
const CODICE = /\b(pin|cod|codic[ei]|pass|password|psw|pwd|cancell[oi]|port[ae]|portone|allarme|citofono|badge|lucchetto|tastierino|serratura|cassaforte|sbarra|cancelletto|combinazion\w*|digit|digita|digitare|digitate|sblocc\w*|cassetta|ssid|keypad|wi-?fi|rete|chiav[ei]|tel|phone|telefono|cell?|cellulare|int|interno)\b|#/iu;
/** Nei titoli anche queste: lì un anno da solo si legge, altrove no e «Accesso: 1985» resta nascosto comunque. «Ingresso libero» non è un varco. */
const VARCO = /\b(ingress[oi]|entrat[ae]|access[oi]|tast[oi]|entry)\b(?!\s+(?:liber|gratuit))/i;
/** Date intere e file di numeri che crescono («28, 29, 30, 31», «7-10, 15-19», «brani 3, 7, 12») non sono telefoni: si tolgono prima di giudicare, solo se non toccano altre cifre.
 *  Un anno da solo si toglie solo dai titoli: altrove «Ugo 1500» è un compenso. */
function senzaDate(x: string, titolo = false): string {
  x = x.replace(/\b24(?:[ .]?000| ?mila) baci\b/gi, " , ");   // è una canzone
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
  if (/\b(iva|IVA)\b|\b[iI]\.\s?[vV]\.\s?[aA]\b|\+\s?Iva\b/.test(t)) return true;   // sta solo accanto a un prezzo («Iva Rossi» no)
  if (/\b(tel|cell|cellulare|telefono|phone|chiama)\b[.:\s]*\+?\d/i.test(t)) return true;   // «cell. 12/05/34» non è una data
  if (/\b(gmail|hotmail|outlook|icloud|yahoo|protonmail|virgilio\s?\.?\s?it|libero\s?\.\s?it)\b|[\w.][(\[]\s?a\s?[)\]][\w.]|[(\[]\s?(?:at|chiocciola)\s?[)\]]|[(\[]\s?a\s?[)\]]\s?\S+\.[a-z]{2,}/i.test(t)) return true;   // indirizzi scritti a parole; «Prova coro (A)» no
  if (/\b(ig|insta|telegram|skype)\b\s*:?\s*[\w.]{3,}/i.test(t)) return true;
  if (/(^|[\s(,;:])@[\w.]{3,}/.test(t) || /\b(t\.me|wa\.me|signal\.me|telegram\.me|instagram\.com|facebook\.com|fb\.com|tiktok\.com|linkedin\.com|x\.com|twitter\.com)\//i.test(t)) return true;   // profili di persone
  if (/\S\s+(at|chiocciola)\s+\S+\.[a-z]{2,}/i.test(t) || /\b[A-Z]{2}\s?\d{5,6}\b/.test(t)) return true;   // posta scritta a parole, targhe di una volta
  /* sette cifre di fila comunque separate sono un telefono; date, orari e CAP no */
  const cifre = t.replace(/\b(\d{1,2}[\/.\-]\d{1,2}([\/.\-]\d{2,4})?|\d{4}-\d{2}-\d{2}|\d{1,2}[:.]\d{2}|(19|20)\d\d[\/\-](19|20)?\d\d|\d{5}(?=\s+[A-ZÀ-Ý])|\d{1,3}[.,]\d{4,})(?!\d)/g, " x ");
  return /\d([^\p{L}\d×]{0,3}\d){6,}/u.test(cifre) || (!titolo && SALUTE.test(t));
}
/** In un titolo le date e i numeri piccoli non fermano il giudizio: qui si guarda il testo INTERO, con la cifra ancora accanto a «saldo», «netti», «mila», «al giorno». */
const SOLDI_TITOLO = /\b(offert[ae]|budget|prend(?:e|ono)|(?<!\b(?:della|alla|sulla|dalla) )costa|cost[oi]|costano|prezz[oi]|paga(?:no|ta|to|ti|te|re|mento|menti)?|vuole|chiede|anticip[oi]|nett[oi]|lord[oi]|cad|incass[oi]|(?<!\bin )quota|forfait|total[ei]|resta(?:no)?|concordat[oaie]|contratt[oi]|pattuit[oaie]|pro capite)\b|\d\s?(k(?!\.?\s?\d)|kappa|mila|mille|eur\w*)(?![A-Za-zÀ-ÿ])|\d\s*(al|a|per|l['’]|all['’]|\/)\s*(giorno|ora|testa|person[ae]|serata|sera|data|musicist[ai]|h)\b/i;
/** Queste in un titolo non ci stanno mai, nemmeno con la cifra scritta a parole. */
const CONTO_TITOLO = /\b(sald[oi]|import[oi]|compens[oi]|accont[oi]|caparr[ae])\b/i;
/** Un anno da solo si legge dal 1901 al 2099: «Rossi 1500» e «Rossi 1550» sono più spesso una cifra. Prima di allora, o tondo, solo dopo «del, nel, dal, anno». */
const TONDO = /(?<!\b(?:del|nel|dal|al|anno|anni)\s)(?<!\d)(?:1[5-8]\d\d|(?:19|20)00)(?!\d)/i;
/** «Bach 1685-1750»: una vita, non un compenso da… a. Il primo anno non è tondo e il secondo viene da 20 a 100 anni dopo. */
const senzaVite = (t: string) => t.replace(/(?<!\d)(1[5-9]\d\d)\s?[-–]\s?((?:1[5-9]|20)\d\d)(?!\d)/g, (f, a: string, b: string) => +a % 10 && +b - +a >= 20 && +b - +a <= 100 ? " , " : f);
/** Chi offre o paga un pasto: non esce mai, comunque sia scritto. */
const CHI_OFFRE = /\b(offr(?:e|ono|iamo|iranno|irà|irebbe)|offert[oaie] (?:di|del|dello|della|da|dal|dallo|dalla|dai|dagli|dalle|by)|a (?:carico|spese) (?:di|del|dello|della|dei|degli|delle)|a (?:nostr|vostr|su|mi|tu|lor)[oaei]e? (?:carico|spese)|conto (?:a|al|allo|alla|ai)(?= (?!rovescia))|sald(?:a|ano|iamo|erà)|paga(?:no|ta|to|te|ti|re|rà|ranno)?|sald(?:ata|ato|ate|ati) (?:da|dal|dallo|dalla|dai|dagli|dalle)|sponsorizz\w+|courtesy of|hosted by|on the (?:house|venue|promoter))(?![A-Za-zÀ-ÿ])|\b(?:offert[oaie] d(?:all)?|a (?:carico|spese) d(?:ell)?|conto all)['’]/i;
/** Le stesse cose dette più in breve: valgono solo dove si parla di cibo, perché «pedane fornite dal Comune» e «a carico del service» servono a chi lavora. */
const CHI_OFFRE_PASTO = /\b(offert[oaie](?! liber)|a (?:carico|spese)|(?:sul|nel) conto (?:di|del|dello|della)|ospiti? (?:di|del|dello|della|dei)|ci pensa(?:no)?|fornit[oaie] (?:tutt[oaie] )?(?:da|dal|dallo|dalla|dai|dagli|dalle)|(?:la |lo |li |le )?fornisc(?:e|ono)|a cura (?:di|del|dello|della|dei)|provved(?:e|ono)|se ne occupa(?:no)?|spesat[oaie]|copert[oaie] (?:da|dal|dallo|dalla|dai)|copr(?:e|ono)|omaggio (?:di|del|dello|della|dei)|conto (?:comune|teatro|service|ente|produzione)|ospiti|a proprie spese|per conto (?:suo|proprio|loro)|alla romana|anticipa(?:no)?|scontrin[oi] a|intestat[oaie]|intestare|(?:ricevuta|fattura) a)(?![A-Za-zÀ-ÿ])|\b(?:conto|ospiti?|fornit[oaie]|a cura|copert[oaie]|omaggio) (?:dell|dall)['’]/i;
const A_CARICO = /\ba carico (?:di|del|dello|della|dell['’])\s?(?:service|teatro|comune|ente|organizzazione|produzione|pro loco|parrocchia|location|struttura|festival|noleggio)(?=\s*(?:[,;.)]|$))/gi;
const CIBO = /\b(cen[aei]|pranz\w*|past[oi]|cib[oi]|buffet|catering|pizz\w*|panin\w*|mangia\w*|colazion\w*|ristorant\w*|trattoria|menu|menù|rinfresc\w*|merend\w*|aperitiv\w*|vitto|bevand\w*|acqua|caffè|dinner|lunch|meals?|food|breakfast|snacks?)(?![A-Za-zÀ-ÿ])/i;
/** «Zorro, offerta»: se la coda non dice chi, il nome può stare prima. */
const CODA_SENZA_CHI = /^(?:offert[oaie]|a carico|a spese|ci pensa(?:no)?|spesat[oaie]|ospiti|provved(?:e|ono)|copr(?:e|ono)|se ne occupa(?:no)?)$/i;
/** `dove`: «pasti» = si parla di cibo; «materiali» = logistica dove di cibo non si parla mai, quindi «a carico del service» dice chi porta che cosa. */
const chiOffre = (t: string, dove?: unknown) => CHI_OFFRE.test(dove === "materiali" ? t.replace(A_CARICO, " ") : t) || (dove === "pasti" || CIBO.test(t)) && CHI_OFFRE_PASTO.test(t);
/** Una riga dei pasti senza il pezzo finale che dice chi offre. Se il resto non è chiaro (altri nomi, eccezioni, cifre) la riga resta com'è, e quindi nascosta. */
function senzaChiOffre(riga: string): string {
  const m = /^((?:[-*•]\s+)?[^:]{2,60}:\s*.*[^,;\s])\s*[,;]\s+([^,;:·|()]{3,60})$/.exec(riga);
  return m && !chiOffre(m[1], "pasti") && (CHI_OFFRE.exec(m[2])?.index === 0 || CHI_OFFRE_PASTO.exec(m[2])?.index === 0) && !CODA_SENZA_CHI.test(m[2].trim()) && !/\d|\b(lui|lei|loro|io|noi|voi|paga|solo|sol[ie]|per|e|ed|o|tranne|meno|forse|credo|penso)\b/i.test(m[2]) ? m[1] : riga;
}
/** Numeri che sul palco e negli orari non sono mai soldi né codici: si tolgono solo per il secondo giudizio, quello che si ferma su ogni cifra che non sa spiegare. Il primo
 *  (`riservatoQui`) ha già letto il testo intero. «Violino 1», «Mic 3 Ugo», «15 min», «16 canali», sì; «Violino 12 all'ora», «Ugo Basso 80» no. Un anno fuori da un titolo resta nascosto: «Accesso: 1985» ha la stessa forma. */
function senzaInnocui(x: string, titolo: boolean): string {
  if (CODICE.test(x)) return x;
  let t = senzaDate(x, titolo).replace(/(?<![\d.,])\b(?:\d{1,3}\s?(?:min|minuti)|(?:\d{1,2}|1[0-2]\d)\s?(?:canali|ch|linee|channels?|inputs?))(?![A-Za-zÀ-ÿ])/gi, " , ")
    .replace(/\b(accord\p{L}+ a) 44\d(?=\s*(?:hz)?\s*(?:[.,;]|$))/giu, "$1 , ").replace(/\b(mic|microfono|radiomicrofono) \d{1,2}(?= (?:in mano|su asta)\b)/gi, "$1 , ")   // «accordare a 442», «mic 3 in mano»
    .replace(/(\p{L}+)\.?\s?(\d{1,2})(?:\s?[-–\/]\s?\d{1,2})?(?![\d%€$£+\/]|[.,:]\d|\s*[a-zà-ÿ+€$£\d]|\s*[Ee][Uu][Rr])/gu, (f, w: string, n: string) => {
      const p = piega(w), tetto = p === "ch" || p === "canale" ? 96 : P_MACCHINE.has(p) || P_ASCOLTI.has(p) ? 32 : Object.hasOwn(COGNOMI, p) || NOMI_PROPRI.has(p) || P_STRUMENTI.has(p) || P_VOCI.has(p) ? 20 : 0;
      return +n > 0 && +n <= tetto ? w + " , " : f;
    });
  if (titolo) t = t.replace(/\b(?:KV|BWV|HWV|RV)\s?\d{1,4}\b|\b[Oo]p\.?\s?\d{1,3}\b/g, " , ").replace(/\bKV?\.?\s?(?!\d*[05]0\b)[1-6]\d\d\b/g, " , ").replace(/(?<=\b(?:mozart|scarlatti)\b.*)\bK\.?\s?\d{1,3}\b/gi, " , ");
  return t;
}
/** Il testo se si può leggere, altrimenti null. Toglie le fonti («Fonte: …») e poi chiede al filtro dell'app. */
/** Un'ora in dubbio: «19:30 o 20:00», «19:30?», «verso le 19:30», «ore 19 circa». Negli Orari resta solo «da chiarire»: qui, nel testo libero, si copre. I titoli dei brani no. */
const ORA_H = "(?:(?:alle |ore |h\\.? ?)?(?:[01]?\\d|2[0-3])[:.][0-5]\\d|(?:alle|ore|h\\.?) ?(?:[01]?\\d|2[0-3]))(?![\\d:.]*\\d)(?: ?[ap]\\.?m\\b\\.?)?";
const ORA_IN_DUBBIO = new RegExp(`${ORA_H}\\s*(?:\\?|(?:/|\\bo\\b|\\bod\\b|\\boppure\\b|\\bor\\b)\\s*(?:alle |ore )?(?:[01]?\\d|2[0-3])(?![\\d/])|\\(?(?:circa|ca\\.|about)(?![a-z])|[,(]?\\s*(?:anzi|ma|vs)\\b|\\(\\s*(?:[01]?\\d|2[0-3])[:.][0-5]\\d)|\\b(?:ca\\.|sulle)\\s*(?:[01]?\\d|2[0-3])[:.][0-5]\\d|\\b(?:verso|circa|intorno|attorno|around|about)\\s+(?:(?:a|al|alle|le|ore)\\s+)*(?:[01]?\\d|2[0-3])(?:[:.][0-5]\\d)?(?!\\d|[ ]?(?:m|metri|km|min|minuti|persone|posti|kg)\\b)`, "gi");
/** Un'ora detta provvisoria nella stessa frase: «19:30, salvo cambi». */
const PROVVISORIA = /più o meno|\+\/?[-–]|±|\b(indicativ\w*|provvisori\w*|presumibil\w*|ipotesi|potrebbe|probabil\w*|salvo (?:cambi|variazion|imprevist)\w*|da (?:riconfermare|rivedere)|in via di definizione)(?![A-Za-zÀ-ÿ])/i;
const oraInDubbio = (t: string) => t.search(ORA_IN_DUBBIO) >= 0 || /\d[:.][0-5]\d|\b(?:ore|alle) \d/i.test(t) && PROVVISORIA.test(t);
/** Una domanda ancora aperta, o a chi è stata fatta: la vede il titolare. «Chiedere al custode» invece è un'indicazione, e resta. */
const DOMANDA = /\b(?:(?:ri)?chiest[oaie] (?:il \d|al?\b|all[aeo]?\b|agli\b|ai\b)|asked\b|domandat[oaie] a|(?:attend|aspett)(?:o|iamo) (?:la |una |che )?(?:risposta|conferma|notizie)|in attesa di (?:risposta|conferma|notizie)|non (?:ha|hanno) (?:ancora )?risposto|risposta d(?:a|i|al|el|alla|ella)\b|in dubbio\b|chi (?:lo|la) chiede\b)|(?:^|[,;.:(·]\s*)(?:da )?sentire (?!il |la |lo |i |le |gli )/i;
function pulito(grezzo: unknown, max: number, opz?: Rec): string | null {
  if (typeof grezzo !== "string" && typeof grezzo !== "number") return null;
  const g = String(grezzo), t = fogliNorm(schPulisci(g)).replace(/\s+/g, " ").trim();
  if (!t || t.length > max || g.length > 4 * max || riservatoQui(opz?.persona ? senzaCognomi(t) : t, opz?.titolo === true)) return null;
  if (opz?.titolo === true) { if (/\d/.test(t) && (CODICE.test(t) || VARCO.test(t) || SOLDI_TITOLO.test(t) || TONDO.test(senzaVite(t))) && !/^[^\d]*\b24 ?(?:\.?000|mila) baci\b[^\d]*$/i.test(t) || CONTO_TITOLO.test(t)) return null; }   // un titolo ha più libertà coi numeri, ma non accanto a «PIN», «saldo» o «al giorno»
  else if (chiOffre(t, opz?.dove)) return null;
  else if (oraInDubbio(t) || DOMANDA.test(t)) return null;
  return fogliGiudica(senzaInnocui(g, opz?.titolo === true), senzaInnocui(t, opz?.titolo === true), opz) === "" ? t : null;
}
/** Con «Nomi» acceso, ciò che è scritto sul palco: stesso giudizio degli orari, non uno più largo. Gli a capo restano se il testo esce com'era. */
function scrittaLibera(x: unknown, max = 200): string | null {
  const t = pulito(x, max, { persona: true });
  return t === null ? null : fogliNorm(String(x)).replace(/\s+/g, " ").trim() === t ? String(x) : t;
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
/* VOCABOLARIO DA PALCO, chiuso: un'etichetta resta com'è solo se TUTTE stanno qui («Voce lead», «DI piano», «GT amp»); una parola fuori elenco la fa cadere intera.
   Una parola nuova si aggiunge solo dopo essersi chiesti se è anche un nome o un cognome: «Primo», «Bianca», «Celeste», «Kit», «Rhodes» restano fuori apposta. */
const insieme = (s: string) => new Set(s.split(" "));
const P_VOCI = insieme("voce voci voice voices vocal vocals vox cori coro choir backing bv bvs bvox lead main principale solo");
const P_STRUMENTI = insieme("chitarra chitarre guitar guitars gtr gt chit pianoforte pf pno keyboard keyboards kbd tastiera tastiere synth batteria drum drums kick rullante snare toms timpani overhead overheads oh hi hat hihat " +
  "percussioni percussion perc congas bongos cajon violino violini violin violins vln viole vla violoncello violoncelli cello celli vc contrabbasso contrabbassi cb archi strings fiati ottoni brass legni sax saxofono " +
  "trombe trumpet trumpets tpt trombone tromboni tbn tuba flauto flauti flute oboe clarinetto clarinetti fagotto fisarmonica accordion mandolino ukulele banjo loop sequenze tracks playback click dj");
const P_MACCHINE = insieme("mic mics microfono microfoni radio wireless asta amp amps ampli testata cabinet cab stack combo di box pedaliera pedalboard fx effetti rack riser pedana podio spot stereo mono line linea " +
  "left right center centre centro sinistra destra sx dx l r front back retro top bottom acustica acustico elettrica elettrico classica classico acoustic electric classical ac el ritmica rhythm sezione section spare scorta");
const P_ASCOLTI = insieme("mix monitor monitors mon wedge wedges spia spie side fill sub subs in ear iem hearback aviom personal mixer foh stage stagebox talkback");
/** Chi, non che cosa. Accanto a uno strumento fanno un nome: «Maestro Corno», «Ospite Ottoni». */
const P_RUOLI = insieme("corista coristi solista solisti direttore direttrice maestro ospite ospiti relatore relatori presentatore presentatrice cantante cantanti band orchestra");
/** Strumenti e oggetti che sono anche cognomi, con ciò che deve comparire nei nomi dell'elemento perché su un MUSICISTA siano lo strumento: «Basso» su un contrabbasso sì, su un violinista no. */
const COGNOMI: Record<string, RegExp> = {
  basso: /bass/, bassi: /bass/, bass: /bass/, corno: /corn|horn/, corni: /corn|horn/, horn: /corn|horn/, horns: /corn|horn/, tromba: /tromb|trump/, arpa: /arp/, harp: /arp/, organo: /organ|tast|key/,
  piano: /pian|tast|key/, keys: /pian|tast|key/, conga: /cong|perc/, cassa: /cass|kick|batt|drum/, leggio: /legg/, viola: /viol[ae]/, tom: /tom|batt|drum/, leslie: /lesl/,
  violino: /viol|vln|arch/, violini: /viol|vln|arch/, trombone: /trombon/, tromboni: /trombon/, clarinetto: /clarin/, clarinetti: /clarin/, mandolino: /mandol/,
  ottoni: /otton|brass/, legni: /legn|wood/, fiati: /fiat|wind/, archi: /arch|string|viol|cell|bass/, flauto: /flaut|flute/, flauti: /flaut|flute/, scala: /scal/, soprano: /sopran/, tenore: /tenor/, contralto: /contralt/, baritono: /bariton/, alto: /contralt/,
};
/** Strumenti che sono anche nomi di battesimo: si combinano solo con una macchina («Mic viola»), mai con una voce, un ascolto, un ruolo o un altro strumento («Viola lead», «Mix Viola», «Tom chitarra»). */
const NOMI_PROPRI = insieme("viola tom leslie");
const diPersona = (tipo: string) => { const c = TIPI[tipo]; return !!c && (c.cat === "Persone e voci" || c.cat === "Orchestra" || /^mus[A-Z]|post$/.test(tipo) || c.nomi.some((n) => /ista\b|musicista|player/i.test(n))); };
/** Un cognome-strumento su un musicista vale solo se è il suo strumento. Sul corista «Basso» è la voce. */
function coerente(parola: string, tipo: string): boolean {
  const r = COGNOMI[parola]; if (!r || !diPersona(tipo)) return true;
  if (tipo === "corista" && /^(bass[oi]|soprano|tenore|contralto|alto|baritono)$/.test(parola)) return true;
  if (tipo === "cantante" && /^(soprano|tenore|contralto|baritono)$/.test(parola)) return true;   // un solista d'opera; «Basso» su chi canta no
  return [TIPI[tipo].serie, ...TIPI[tipo].nomi].some((n) => r.test(piega(n)));
}
/** Le iniziali che `base` prenderebbe per numeri romani: «V. Basso», «Vi Basso», «Basso I.». Un numero romano sta in fondo, prima di una cifra o davanti ai violini («I Violini»). */
function iniziale(s: string): boolean {
  const g = s.split(/[^A-Za-zÀ-ÖØ-öø-ÿ0-9.]+/).filter(Boolean);
  return g.some((w, i) => {
    if (/^(i{1,3}|iv|v|vi)\.+$/i.test(w)) return true;
    if (!/^(i{1,3}|iv|v|vi)$/i.test(w)) return false;
    return (w !== w.toUpperCase() && w !== w.toLowerCase()) || (i < g.length - 1 && !/^(violin[oi]|vln|vl|\d+)\.?$/i.test(g[i + 1]));
  });
}
/** Una o più parole, tutte del vocabolario, e nessuna combinazione che possa essere una persona. */
function daPalco(s: string, tipo: string): boolean {
  if (/['’]/.test(s) || /\./.test(s.replace(/\bD\.I\.(?=\s|$)/g, "DI"))) return false;   // un punto è un'iniziale: «L. Basso»
  const g = s.replace(/\bD\.I\./g, "DI").replace(/([A-Za-z])(\d)/g, "$1 $2").split(/[^A-Za-zÀ-ÖØ-öø-ÿ0-9]+/).filter((w) => w && !/^(\d{1,2}|i{1,3}|iv|v|vi)$/i.test(w)), p = g.map(piega);
  const strumento = (w: string) => P_STRUMENTI.has(w) || Object.hasOwn(COGNOMI, w), persone = diPersona(tipo);
  for (let i = 0; i < p.length; i++) {
    const w = p[i];
    if (/^(e|ed|and)$/.test(g[i]) && i > 0 && i < p.length - 1) continue;
    if (!(P_VOCI.has(w) || strumento(w) || P_MACCHINE.has(w) || P_ASCOLTI.has(w) || P_RUOLI.has(w))) return false;
    if (w === "di" && (g[i] !== "DI" || persone || (s === s.toUpperCase() && !/^di/.test(tipo)))) return false;   // «Di Basso» è un cognome, «DI basso» una scatola; tutto maiuscolo lo è solo sulla scatola
    if (/^[lr]$/.test(w) && (g[i] !== w.toUpperCase() || (i === 0 && persone) || (i < p.length - 1 && !/^[LR]$/.test(g[i + 1])) || (persone && p.some((x) => Object.hasOwn(COGNOMI, x))))) return false;   // «L Basso», «Basso L» su chi suona: un'iniziale
  }
  if (p.some((w) => P_RUOLI.has(w)) && p.some(strumento)) return false;
  return !p.some((w) => NOMI_PROPRI.has(w)) || (!persone && p.every((w) => NOMI_PROPRI.has(w) || P_MACCHINE.has(w)) && new Set(p.filter((w) => NOMI_PROPRI.has(w))).size === 1);
}
/** Un'etichetta riconosciuta = nome del catalogo (della stessa famiglia di elementi: «Viola» su un corista può essere una persona), ruolo, o solo parole da palco. `tipo` vuoto = una zona. */
function riconosciuta(etichetta: string, tipo: string): boolean {
  if (TIPI[tipo] && (TIPI[tipo].serie === etichetta || TIPI[tipo].nomi.includes(etichetta))) return true;
  /* `base` butta via ciò che non è una lettera latina o una cifra: «Voce 80€» e «Coro Мария» sembrerebbero «voce» e «coro» */
  if (!SOLO_LATINE.test(etichetta) || riservatoQui(etichetta)) return false;
  if (/^Fila [A-Z0-9]{1,3} · \d{1,3}$/.test(etichetta)) return true;
  if (iniziale(etichetta)) return false;
  const b = base(etichetta);
  if (b === null) return false;
  if (b === "") return tipo !== "";   // solo un numero di una o due cifre
  /* un nome di battesimo da solo: su chi suona solo se è il suo strumento e non è «Tom» (il batterista può chiamarsi così), altrove solo col numero («Tom 1», «Viola 2») */
  if (NOMI_PROPRI.has(b)) return (/\d/.test(etichetta) || diPersona(tipo) && b !== "tom") && coerente(b, tipo);
  if (b.split(" ").some((w) => !coerente(w, tipo))) return false;
  if (PER_CATEGORIA.get(TIPI[tipo]?.cat ?? "")?.has(b) || RUOLI.has(b)) return true;
  return daPalco(etichetta, tipo);
}
/** L'etichetta che esce: quella scritta se si può, altrimenti il nome dell'elemento nel catalogo. Vuota resta vuota. */
function etichetta(x: unknown, tipo: string, nomi: boolean): string | undefined {
  if (typeof x !== "string" && typeof x !== "number") return undefined;
  const t = fogliNorm(String(x)).trim();
  if (!t) return String(x).trim() ? TIPI[tipo]?.serie ?? "" : "";   // scritta solo con segni che il filtro non legge
  if (riconosciuta(t, tipo)) return t;
  return (nomi ? scrittaLibera(x) : null) ?? TIPI[tipo]?.serie ?? "";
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
    if (k === "text") { const s = nomi && typeof f.s === "string" ? scrittaLibera(f.s) : null; if (s === null) continue; g.s = s; }
    out.push(g);
  }
  return out;
}

function elemento(it: Rec, nomi: boolean, codice: ReturnType<typeof rinomina>): Rec | null {
  const tipo = typeof it.type === "string" && Object.hasOwn(TIPI, it.type) ? it.type : null;
  if (!tipo) return null;   // un tipo che l'app non conosce non si disegna
  if (eTesto(it) && (!nomi || typeof it.label !== "string" || scrittaLibera(it.label) === null)) return null;   // casella di testo libero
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
      const l = typeof z.label === "string" ? z.label.trim() : ""; r.label = l && riconosciuta(l, "") ? l.slice(0, 24) : ((nomi ? scrittaLibera(l) : null) ?? "").slice(0, 24); return r;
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
  const pulita = immaginePulita(img._dataUrl); if (!pulita) return null;   // posizione GPS, data e telefono di chi ha fatto la foto non escono; se non si legge non esce l'immagine
  const o: Rec = { _dataUrl: pulita };
  for (const k of ["_imgW", "_imgH"]) metti(o, k, numero(img[k], 1e5));
  return o;
}

// ───────── una parte spenta non esce nemmeno dalle altre
/** Che cos'è un pasto lo dice l'app (PIANO_PASTI, dal filtro generato): qui solo i plurali e le parole che là non servono. */
const PASTO = "(?:" + PIANO_PASTI.source.replace(/^\\b\(|\)\\b$/g, "") + "|pranzi|cene|colazioni|merende|spuntini|rinfreschi|ristoranti|aperitivi|trattoria|pizzeria|osteria|pizz[ae]|panin[oi]|cestin[oi]|mensa|supper|snacks|food|(?:si )?mangi(?:a|are|amo|ano)|a tavola|cen(?:are|ano|iamo)|pranz(?:are|ano|iamo|etto)|pizzat[ae]|apericen[ae]|tramezzin[oi]|coffee break|vitto)";
const GRUPPO = "(?:orchestra|coro|band|tecnici|musicisti|artisti|staff|crew|service|cantanti|tutti)";
const TESTA_PASTO = "(?:(?:pausa|break|orari[oi]|or[ae]|servizio|inizio|fine|arrivo|consegna|ritiro|allestimento|per|la|il|i|gli|lo|le|l|a|al|alla|e|the|\\d+|" + GRUPPO + ") )*" + PASTO;
const NOMINA_PASTO = new RegExp("\\b" + PASTO + "\\b");
/** Il pasto è l'argomento: «Cena orchestra», «Pausa pranzo», «Orchestra: cena», «Arrivo catering». */
const E_PASTO = new RegExp("^" + TESTA_PASTO + "\\b");
/** Non c'è altro: serve in scaletta, dove «Colazione da Tiffany» è una canzone. */
const SOLO_PASTO = new RegExp("^" + TESTA_PASTO + "(?: (?:" + PASTO + "|" + GRUPPO + "|per|e|alle|ore|min|minuti|\\d+))*$");
/** Insieme al pasto c'è un'altra cosa da fare: la riga non può sparire, chi la perde arriva tardi. */
const ALTRO_IMPEGNO = /\b(prov[ae]|sound ?check|line ?check|concerto|spettacolo|show|concert|leggio|ritrovo|partenza|montaggio|smontaggio|scarico|carico|convocazion[ei]|apertura|porte|trucco|briefing|riunione|intervist[ae]|rehearsals?|call|load|doors|departure)\b/;
/** «Prove prima di cena» dice quando sono le prove, non quando è la cena. */
const RISPETTO_AL_PASTO = new RegExp("\\b(?:prima|dopo|fino|entro|before|after|until|till)(?: (?:di|del|dello|della|a|al|alla|il|lo|la|the))* " + PASTO + "\\b", "g");
const eUnPasto = (x: unknown) => { const t = piega(String(x ?? "")); return E_PASTO.test(t) && !ALTRO_IMPEGNO.test(t); };
const nominaPasto = (x: unknown) => NOMINA_PASTO.test(piega(String(x ?? "")));
/** Un pasto con un'ora o un numero accanto. Senza, può essere un titolo o un luogo: «Colazione da Tiffany», «dietro il ristorante». */
const pastoConOra = (x: unknown) => nominaPasto(x) && /\d|\b(alle|ore|mezzogiorno|mezzanotte|noon|midnight)\b/i.test(String(x));
/** In un titolo, in un luogo o nel nome di una versione: conta solo l'ora vera, «Cena di gala 2027» resta. */
const pastoConOrario = (x: unknown) => nominaPasto(x) && /\d{1,2}[:.]\d\d|\b(?:alle|ore|h)\.? ?\d|\bmezz(?:ogiorno|anotte)\b/i.test(String(x));

// ───────── un pasto per alcune persone (0168): «Solo dove è segnato»
// Una regola sola: nel dubbio la riga non passa. Il proprietario la ritrova scrivendo il pasto col suo nome e, se serve, con la sua data.
/** «17/01»: giorno 1-31, mese 1-12 e nessun minuto accanto. «15:00/16:00», «13/14» sono ore. */
const DATA = /(?<![\d:.])(0?[1-9]|[12]\d|3[01])\/(0?[1-9]|1[0-2])(\/\d{2,4})?(?!\d|[:.]\d)/;
const giornoMese = (x: unknown): string => {
  const s = String(x ?? ""), iso = /^\d{4}-(\d\d)-(\d\d)$/.exec(s), m = iso ? [s, iso[2], iso[1]] : DATA.exec(s);
  return m ? m[1].padStart(2, "0") + "/" + m[2].padStart(2, "0") : "";
};
/** Il nome di un pasto senza numero di persone, data e «pausa»: «Cena · 8», «Cena 17/01» e «la cena» sono «cena». Gemella: `cnd_pasto_nome` (0168). */
export const nomePasto = (x: unknown) => piega(String(x ?? "").replace(/\*/g, "").replace(/·\s*\d+\s*$/, "").replace(/\d{1,2}\/\d{1,2}(\/\d{2,4})?/g, " ")).replace(/^(?:(?:pausa|la|il) )+/, "");
/* Il giorno e l'ora dentro una riga scritta a mano. Prima si toglie ciò che somiglia a una data e non lo è. */
const MESI = "gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre";
/** «entro venerdì», «chiuso il lunedì»: il giorno di una nota, non della riga. */
const COL_GIORNO_DI_UNA_NOTA = /\b(?:entro|chius[oaie]|apert[oaie]|ripos[oa]|conferm\w*|prenot\w*|avvis\w*|chiam\w*|sentire)(?:\s+(?:entro|il|la|di|per|ogni|le|i|solo|sempre))*\s+(?:luned[iì]|marted[iì]|mercoled[iì]|gioved[iì]|venerd[iì]|sabat[oi]|domenic(?:a|he))(?![a-zà-ÿ])/gi;
const pulita = (x: string) => x
  .replace(/\s+/g, " ")   // prima di tutto: con mille spazi di fila le righe qui sotto ci mettono secondi
  .replace(new RegExp("(?<!\\p{L})(via|viale|v\\.le|piazza|piazzale|p\\.zz?a|corso|c\\.so|largo|l\\.go|borgo|strada|contrada)\\s+(?:\\p{L}+\\s+){0,2}(?:[IVXL]+|\\d{1,2})\\s+(?:" + MESI + ")\\b(?:\\s+\\d{1,4}(?!\\d|[:.]\\d))?", "giu"), " ")
  .replace(COL_GIORNO_DI_UNA_NOTA, " ")
  .replace(/(?<!\d)(\d{1,2})\s\/\s?(0[1-9])(?!\d|[:.]\d)/g, "$1/$2")
  .replace(/\b(via|viale|piazza|piazzale|corso|largo|vicolo)\s+[^,;|\d]{2,40}?,?\s*\d{1,4}\/[a-z1-9](?![a-z\d])/gi, " ")
  .replace(/\b(chiest[oa]|richiest[oa]|confermat[oaie]|prenotat[oaie]|sentit[oaie]|aggiornat[oaie]|chiamat[oaie]|entro)\s+(il\s+)?(?:\d{4}-\d\d-\d\d|\d{1,2}\/\d{1,2}(\/\d{2,4})?)/gi, " ")
  .replace(/\b(chiest[oa]|richiest[oa]|confermat[oaie]|prenotat[oaie]|sentit[oaie]|aggiornat[oaie]|chiamat[oaie]|entro)\s+il\s+\d{1,2}(?![\d:./])/gi, " ")
  .replace(/(^\s*|[:|]\s*|\b(?:ore|alle|h)\s+)([01]?\d|2[0-3])\.([0-5][05])(?![\d./])/gi, "$1$2:$3");
/* «17 gennaio», «17 gen.», «Jan 17» diventano «17/01». «2 set» è una parte del concerto, «17 set» è settembre. */
const MESE_N: Record<string, string> = { gen: "01", jan: "01", feb: "02", mar: "03", apr: "04", mag: "05", may: "05", giu: "06", jun: "06", lug: "07", jul: "07", ago: "08", aug: "08", set: "09", sep: "09", ott: "10", oct: "10", nov: "11", dic: "12", dec: "12" };
const MESI_EN = "january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sept|sep|october|oct|november|nov|december|dec";
const GIORNO_MESE = new RegExp("(?<![\\d:./])(0?[1-9]|[12]\\d|3[01])(?:°|º|st|nd|rd|th)?[\\s-]{0,3}(?:of\\s+)?(" + MESI + "|" + MESI_EN + "|genn?|febb?|magg?|giu|lug|ago|sett?|ott|dic)\\b(?!\\.?\\s*\\d{1,2}/)\\.?(?:\\s+20\\d\\d\\b)?", "gi");
/* «mar 12» è martedì: «March 12» sì, «Mar 12» no */
const MESE_GIORNO = new RegExp("\\b(" + MESI_EN.replace("|mar|", "|") + ")\\.?\\s+(0?[1-9]|[12]\\d|3[01])(?:st|nd|rd|th)?(?!\\d|[:.]\\d)", "gi");
const dataInCifre = (giorno: string, mese: string) => ` ${giorno.padStart(2, "0")}/${MESE_N[mese.slice(0, 3).toLowerCase()]} `;
const inCifre = (x: string) => x.replace(GIORNO_MESE, (t, g, m) => /^set$/i.test(m) && Number(g) < 4 ? t : dataInCifre(g, m)).replace(MESE_GIORNO, (_, m, g) => dataInCifre(g, m));
/** Un giorno scritto in un modo che non si sa assegnare: a parole, o «17.1». */
const GIORNO_A_PAROLE = new RegExp("\\b(lunedi|martedi|mercoledi|giovedi|venerdi|sabato|domenica|lun|mar|mer|gio|ven|sab|dom|" + MESI + "|monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tues?|wed|thu|thurs?|fri|sat|sun|january|february|march|april|june|july|august|september|october|november|december|domani|dopodomani|indomani|ieri|tomorrow|yesterday|successiv[oa]|seguente|precedente|(giorno|day) (\\d+|dopo|prima|after|before|one|two|three|four|uno|due|tre|quattro)|(prim|second|terz|quart|ultim)[oa] (giorno|giornata|data)|(first|second|third|last|next) day|\\d+[oa]? (giorno|giornata|data)|(data|giornata) \\d+|mattin[ao] dopo|vigilia|epifania|day off)\\b");
/** «il 17», senza mese. */
const IL_GIORNO = /\bil\s+(0?[1-9]|[12]\d|3[01])(?=\s*(?:$|[,;.)|]|(?:ore|alle|h|sera|mattina|pomeriggio)\b))/gi;
const COL_GIORNO = new RegExp("^(?:(?:pasti|programma|orari|giorno) )?(?:(?:di|del|il) )?(?:" + GIORNO_A_PAROLE.source + ")");
const cominciaColGiorno = (riga: string) => /^[\s#*_•>|-]*(?:(?:pasti|programma|orari|giorno)\s+(?:di\s+|del\s+)?)?\d{1,2}[/.]\d{1,2}/i.test(riga) || COL_GIORNO.test(piega(riga));   // la riga passa già da `inCifre`
const GIORNO_PUNTATO = /(?<![\d:.])(?:(?:0?[1-9]|[12]\d|3[01])\.(?:0?[1-9]|1[0-2])(?:\.(?:20)?\d\d)?|(?:1[3-9]|2\d|3[01])-(?:0?[1-9]|1[0-2]))(?![\d:.])/;
const SETTIMANA = ["domenica|dom|sunday|sun", "lunedi|lun|monday|mon", "martedi|mar|tuesday|tues?", "mercoledi|mer|wednesday|wed", "giovedi|gio|thursday|thu|thurs?", "venerdi|ven|friday|fri", "sabato|sab|saturday|sat"];
/** «sab 23»: il giorno della settimana con il numero di un altro giorno. */
const GIORNO_E_NUMERO = new RegExp("(?<!\\p{L})(?:" + SETTIMANA.join("|").replace(/di\b/g, "d[iì]") + ")\\.?,?\\s+(\\d{1,2})(?![\\d:./]|\\s*(?:persone|pax|coperti|posti)\\b)", "giu");
/** Le date «gg/mm» di un testo; `null` se c'è un giorno che non si sa leggere. Il giorno della settimana del concerto non dice niente di nuovo. */
function giorniIn(testo: string, oggi: RegExp | null, casa = ""): Set<string> | null {
  const t = inCifre(pulita(testo)).replace(/(?<!\d)\d{4}-(\d\d)-(\d\d)(?!\d)/g, " $2/$1 "), data = new RegExp(DATA, "g");
  /* «10/12» può essere una fascia: senza uno zero davanti e lontano dal concerto non è un giorno */
  const giorno = (x: string) => Number(x.slice(0, 2)) + 30.5 * Number(x.slice(3, 5)), lontano = (x: string) => { const g = Math.abs(giorno(giornoMese(x)) - giorno(casa)); return casa !== "" && /^[1-9]\d?\/[1-9]\d?$/.test(x) && Number(x.split("/")[0]) < 25 && Math.min(g, 366 - g) > 25; };
  const date = new Set((t.match(data) ?? []).filter((x) => !lontano(x)).map(giornoMese)), resto = t.replace(data, " ");
  const parole = oggi ? piega(resto).replace(oggi, " ") : piega(resto);
  if ([...resto.matchAll(IL_GIORNO)].some((m) => m[1].padStart(2, "0") !== casa.slice(0, 2))) return null;
  if (casa && [...resto.matchAll(GIORNO_E_NUMERO)].some((m) => m[1].padStart(2, "0") !== casa.slice(0, 2))) return null;
  return GIORNO_A_PAROLE.test(parole) || GIORNO_PUNTATO.test(resto) ? null : date;
}
/* Un solo lettore delle ore, per i due lati del confronto. */
const IN_LETTERE = "una due tre quattro cinque sei sette otto nove dieci undici dodici tredici quattordici quindici sedici diciassette diciotto diciannove venti ventuno ventidue ventitre ventiquattro".split(" ");
const oreInCifre = (x: string) => x.replace(/\b(?:mezzogiorno|noon|midday)\b/gi, "ore 12").replace(/\b(?:mezzanotte|midnight)\b/gi, "ore 24")
  .replace(new RegExp("(?<=\\b(?:l|all|dall)\\s?['’]\\s?|\\b(?:le|alle|dalle|delle|ore)\\s+)(" + IN_LETTERE.join("|") + ")(?![a-zà-ÿ])", "gi"), (w) => String(IN_LETTERE.indexOf(w.toLowerCase()) + 1))
  .replace(/(\d)\s+e\s+(?:mezz[ao]|trenta)\b/gi, "$1h30").replace(/(\d)\s+e\s+(?:un quarto|quindici)\b/gi, "$1h15").replace(/(\d)\s+e\s+(?:tre quarti|quarantacinque)\b/gi, "$1h45")
  .replace(/(\d{1,2})\s+meno un quarto\b/gi, (_, o) => `${Number(o) - 1}h45`).replace(/(?<![\d:.])(\d{1,2})(?:[:.](\d\d))?\s*([ap])\.?m\b\.?/gi, (_, o, m, x) => `0${Number(o) % 12 + (/p/i.test(x) ? 12 : 0)}:${m ?? "00"}`.replace(/^0(?=\d\d:)/, ""));
/** Un numero che conta altro, anche in fondo a «12-14 persone». */
const CONTA_ALTRO = /^(?:\s*(?:[-–—/]|e|o)\s*\d+)?\s*(?:persone|person[ae]|pax|coperti|posti|pasti|anni|euro|€|a testa|minuti|min|metri|m|km|kg|%)(?![a-zà-ÿ])/i;
const PRIMA_DI_UN_ORA = /(?:\b(?:or[ae]|alle|dalle|delle|le|h|at|from|by|until|till|circa|verso|about|around)[\s.:]*|\b[ld]?all?['’]\s?|\bl['’]\s?|~\s?|\d\s?[/–—-]\s?|\d\s+[oe]\s+|(?:^|[,;(:|])\s*)$/i;
const DOPO_UN_ORA = /^(?:\s?h(?![a-z])|\s*(?:in punto|precise|circa|ca\b|o'clock)|°|\+|\s*[/–—-]\s*\d|\s+[oe]\s+\d)/i, FINE_PEZZO = /^\s*(?:$|[,;)|.])/;
/** Le ore di un testo, ognuna con le sue letture: «alle 8» è le 8 o le 20. `larga`, per le righe nascoste dei Pasti: ogni numero che può essere un'ora. Altrove serve qualcosa che lo dica («alle», i minuti, una
 *  fascia, un numero da solo), e di una fascia conta l'inizio: «prove 10:00-13:00» non racconta il pranzo delle 13. */
function oreIn(testo: string, larga = false): string[][] {
  let t = oreInCifre(larga ? testo.replace(/\s+/g, " ") : pulita(testo));
  const senzaDate = inCifre(t).replace(new RegExp(DATA, "g"), " "), chiara = /\d\s?[:.h]\s?[0-5]\d/;
  t = larga && !chiara.test(senzaDate) ? inCifre(t).replace(/(?<!\d)\d{1,2}\/0[1-9](?!\d)/g, " ") : senzaDate;
  if (!larga) t = t.replace(/\bdalle\s+(\d{1,2}(?:[:.h]\d\d)?)\s+alle\s+\d{1,2}(?:[:.h]\d\d)?/gi, "ore $1").replace(/(\d{1,2}[:.]\d\d)\s*[-–—]\s*\d{1,2}[:.]\d\d/g, "$1");
  const ore = new Map<string, string[]>(), mattina = /\b(?:colazion|breakfast)/i.test(t); let minuti = -1;
  const metti = (o: number, m: string, due: boolean) => { const l = [o, ...(due && o > 0 && o < 12 ? [o + 12] : [])].map((x) => String(x % 24).padStart(2, "0") + ":" + m); ore.set(l.join(), l); };
  for (const r of t.matchAll(/\d+/g)) {
    const c = r[0], prima = t.slice(Math.max(0, r.index - 20), r.index), dopo = t.slice(r.index + c.length, r.index + c.length + 30), detta = PRIMA_DI_UN_ORA.test(prima);
    if (c.length === 4 && /^(?:[01]\d|2[0-3])[0-5]\d$/.test(c) && (larga || /\b(?:or[ae]|alle|dalle|le|h)\s*$|(?:^|[,;(:|])\s*$/i.test(prima))) metti(Number(c.slice(0, 2)), c.slice(2), false);
    if (c.length > 2 || Number(c) > 24) continue;
    const m = /^(\s?::?\s?|[.,;'’]|\s?h\s?|\s+e\s+|\s(?=[0-5][05](?!\d)))([0-5]\d)(?!\d|[:.]\d)/.exec(dopo);
    if (minuti === r.index && !m && !(larga && /^\s?h(?![a-z])/.test(dopo))) continue;   // i minuti dell'ora prima
    if (m && (m[1].trim() || larga)) { metti(Number(c), m[2], /[:.]/.test(m[1]) ? c.length === 1 && !mattina && (larga || Number(c) < 8) : c[0] !== "0" && !(larga && mattina)); if (!/:\s$/.test(m[1]) && !(larga && c.length === 1)) minuti = r.index + c.length + m[1].length; if (!/:\s$/.test(m[1])) continue; }
    if (!CONTA_ALTRO.test(dopo) && (larga || (DOPO_UN_ORA.test(dopo) || detta && !(/(?:^|[,;(:|])\s*$/.test(prima) && !FINE_PEZZO.test(dopo))))) metti(Number(c), "00", c[0] !== "0" && !(larga && mattina));
  }
  return [...ore.values()];
}
/** Chi mangia: un gruppo che il nome del pasto segnato non dice è il pasto di qualcun altro. */
const UN_GRUPPO = /\b(orchestra|coro|band|tecnici|musicisti|artisti|staff|crew|service|cantanti|solisti|vocalist|archi|fiati|ospiti|ballerini|maestranze|fonici|comparse|altri|altre|others|il resto|orchestrali|coristi|corist[ao]|cori|banda|trio|quartetto|quintetto|sestetto|direttore|solist[ae]|cantante|tecnico|musicist[ae]|artista|attori|danzatori|ragazz[ie]|corista|ballerin[ae]|produzione|presentat(?:ore|rice)|maestr[oi]|relator[ei]|vip|macchinist[ai]|elettricist[ai]|runner|organizzazione|organizzatori|management|bambin[ie]|alliev[ie]|musicians?|choir|technicians?|singers?|soloists?|actors|dancers|conductor)\b/g;
/** Gente che intorno a un concerto mangia per conto suo. A parte: «Famiglia» può essere anche il nome di una trattoria, e là deve continuare a distinguerla. */
const ALTRA_GENTE = /\b(autist[ai]|facchin[oi]|volontar[io]|famigli[ae]|parenti|sponsor|autorita|accompagnator[ie]|sicurezza|security|hostess|giornalist[ai]|fotograf[oi]|figurant[ei]|vigili|drivers?|volunteers?|famil(?:y|ies))\b/g;
/** Chi suona, per sezioni; e i nomi che li comprendono tutti. */
const SEZIONI = /\b(violin[oi]|viol[ae]|violoncell[oi]|cell[oi]|contrabbass[oi]|archi|fiati|ottoni|legni|corni|tromb[ae]|tromboni|percussioni|pianist[ae]|sezione)\b/g, TUTTA_LA_GENTE = new Set("musicist artist staff crew altri altr gli others tutti produzion organizzazion".split(" "));
/** Le occasioni: «catering», «buffet», «panini» dicono come si mangia, queste quando. */
const OCCASIONE = /\b(colazion[ei]|pranz(o|i|are|ano|iamo|etto)|cen(a|e|are|ano|iamo|one)|merend[ae]|spuntin[oi]|rinfresc\w+|brunch|aperitiv[oi]|apericen[ae]|brindisi|coffee break|lunch|dinner|supper|breakfast)\b/g;
/** … e là dove quelle parole non dicono chi mangia: «Trattoria La Famiglia» (ma «pizzeria ai volontari» sì), «servono i volontari» (ma «servito ai volontari» sì), «passare dalla sicurezza», «chiedere agli autisti la strada». */
const NON_MANGIANO = new RegExp("\\b(?:(?:trattoria|osteria|ristorante|pizzeria|locanda|bar|hotel|albergo|agriturismo|casa|via|piazza) (?:(?:la|il|lo|le|del|della|dei|degli|delle) )+|(?:trattoria|osteria|ristorante|pizzeria|locanda) (?=famiglia (?!(?:di|del|della|dello|dei|e|con|a|al|alla|in|da|dal|ore|alle)\\b)[a-z])|servit[oaie] (?:da|dal|dalla|dai|dagli|dalle) |serv(?:e|ono) (?:(?:la|il|lo|i|gli|le) )*|(?:passa(?:re|te|no)|chied(?:ere|ete|i)|avvisa(?:re|te)|sentire|entra(?:re|te)|ingresso|controllo) (?:(?:da|dal|dalla|dai|dagli|a|al|alla|ai|agli|i|gli|la|il|lo|le|della|dei|di|del) )*)(?=" + ALTRA_GENTE.source.slice(2) + ")[a-z]+", "g");
const fuoriNome = (testo: string, re: RegExp, nome: string) => (piega(testo).match(re) ?? []).some((w) => !` ${nome} `.includes(` ${w} `));
/** Dentro il pasto segnato, un altro giro: «secondo turno al Faro», «la mattina brioche». */
const ALTRO_TURNO = /\b(secondo turno|altro turno|mattina|mattino|pomeriggio|ottoni|legni|percussioni|fonico|direttrice|prima panini|poi panini)\b/;
/** Etichette che stanno nella parte Pasti senza essere un pasto. */
const NON_PASTI = new Set(["", "nota", "note", "dove", "ora", "orario", "info", "allergie", "diete"]);
type Segnati = {
  /** la riga degli orari è quella di un pasto segnato */
  riga: (r: Rec) => boolean;
  /** la riga «Nome: testo» della parte Pasti è quella di un pasto segnato */
  voce: (riga: string, n: number) => boolean;
  /** di una voce che parla anche di altro, il pezzo che è di certo suo; «» se non si può separare */
  parte: (testo: string, nome: string) => string;
  /** dentro il testo di un pasto segnato si parla di un altro */
  altro: (testo: string, nome: string, r?: Rec) => boolean;
  /** una riga degli orari che non è un pasto segnato. «si»: è di certo un altro impegno; «copri»: non si sa che cos'è, resta l'ora; «via»: ha qualcosa in comune con un pasto */
  altra: (r: Rec, sicura: boolean) => "si" | "copri" | "via";
  /** una voce della logistica che è quella di un pasto */
  pasto: (x: unknown) => boolean;
  /** nel testo c'è una parola del nome di un pasto della parte Pasti («Grigliata»): «Prove e grigliata», «Navetta per la grigliata» */
  nomina: (x: unknown) => boolean;
  /** lo stesso per «Chi» accanto a un impegno certo: un nome di battesimo è una persona («Arrivo | Ugo» con «Ugo: 13:00, panini» nei Pasti) */
  nominaChi: (x: unknown) => boolean;
  /** dice il posto o l'ora di un pasto non segnato, anche senza nominarlo: «alle 13 tutti da Zeta». `nome`: dove si scrive un posto, anche «da Luisa» lo è. `brano`: un titolo numerato, dove il posto vale solo con «da», «al»: «Guarda che luna» resta */
  racconta: (x: unknown, nome?: boolean, brano?: boolean) => boolean;
  /** alla stessa ora di un pasto non segnato, in un posto che gli somiglia */
  doveUguale: (r: Rec) => boolean;
};
/** Il nome di un pasto con un'ora o un numero accanto, e con un'ora vera: gemelle di `pastoConOra` e `pastoConOrario` per i nomi scritti nei Pasti. */
const suoConOra = (segni: Segnati | null | undefined, x: unknown) => !!segni && segni.nomina(x) && /\d|\b(alle|ore|mezzogiorno|mezzanotte|noon|midnight)\b/i.test(String(x));
const suoConOrario = (segni: Segnati | null | undefined, x: unknown) => !!segni && segni.nomina(x) && oreIn(String(x)).length > 0;
const voceDi = (riga: string) => /^([^:|]{1,60}?):(?:\s+(.*))?$/.exec(riga.replace(/\*\*/g, "").replace(/^[-*•]\s+/, ""));
/** «Cosa», con «Chi» quando dice un gruppo che il nome non dice: «Cena» + «orchestra» non è la «Cena» di tutti. */
function nomeRiga(r: Rec): string {
  const nome = nomePasto(r.cosa), chi = nomePasto(r.chi);
  return chi && !/^(tutti|tutte|all|everyone|\d+( (persone|pax|coperti))?)$/.test(chi) && !chi.split(" ").every((w) => ` ${nome} `.includes(` ${w} `)) ? nomePasto(`${r.cosa ?? ""} ${chi}`) : nome;
}
/** Un'etichetta dei Pasti che dice chi, dove o un altro impegno, non un pasto: «Tecnici audio», «Ugo: senza glutine», «Concerto: 21:00». */
const nonUnPasto = (nome: string) => NON_PASTI.has(nome) || !NOMINA_PASTO.test(nome) && (nome.split(" ").every((w) => GRUPPI.has(w) || PAROLE_VOCE.has(w)) || nome.replace(new RegExp(ALTRO_IMPEGNO, "g"), " ").split(" ").every((w) => ACCANTO.has(w)));
/** Parole che accanto a un gruppo o a un impegno non ne fanno un pasto: «Tecnici audio», «Apertura porte al pubblico». */
const ACCANTO = new Set(["", "audio", "luci", "video", "palco", "di", "del", "dei", "della", "e", "al", "pubblico"]);
/* ROVESCIATA il 01/01/2027: tre volte una regola che riconosceva i pasti ne aveva lasciato uscire uno. Adesso si riconosce ciò che pasto NON è, e il resto si copre:
   meglio una riga coperta in più che un pasto visto da chi non deve. Non allarga `ALTRO_IMPEGNO`, che decide anche per chi ha Pasti spento. */
const IMPEGNO_CERTO = new RegExp(ALTRO_IMPEGNO.source + "|" + String.raw`\b(arriv[oi]|accordatura|allestimento|disallestimento|registrazion[ei]|generale|foto|shooting|trasferiment[oi]|transfer|navetta|viaggio|rientro|ritorno|vestizione|parrucco|costumi|check in|check out|hotel|albergo|pernottamento|intervallo|salut[oi]|microfon[oi]|leggii|accordat[oaie]|ripasso|cambio abito|sveglia|benedizione|(?:primo|secondo) tempo|distribuzione parti|premiazion[ei]|discors[oi]|presentazion[ei]|conferenza|bis|replica|prevendita|botteghino|get in|stage time|check audio|posizionamento|chiamata|postazione|tuning|lettura|concertazione|assestamento|focus|ingresso pubblico|maschere|sistemazione palco|audio check|test audio|filata|accrediti|cerimonia|chi e di scena|buio in sala|bus|treno|pullman|intervent[oi]|ripartenza|cambio palco|changeover|set ?up|cablaggi[oi]|puntament[oi]|programmazione|sopralluogo|sorteggio|esibizion[ei]|performance|dj set|masterclass|lezion[ei]|workshop|firmacopie|meet and greet|diretta|streaming|vocalizzi|riscaldamento|pulizi[ae]|sgombero|accoglienza|appello|soundchecks?|stand ?by|arrival|travel|encore|speech)\b`);
/** Cibo detto accanto a una parola d'impegno, anche se nei Pasti non c'è: «Show cooking», «Foto e focaccia». Senza /g: con `.test` si ricorderebbe la riga di prima. */
const CIBO_INSOLITO = /\b(cooking|cucina|ristor[oi]|grigliat[ae]|focacc\w*|polent\w*|degustazion[ei]|assagg\w*|tavolat[ae]|bicchierat[ae]|convivi\w*|banchett\w*|dolci|torta|gnocc\w*|birr[ae]|vin[oi]|drinks?|bbq|barbecue|aperi\w*|open bar|food|finger|sushi|paella|porchetta|castagnat[ae]|spaghettat[ae]|brindisi|caffe|cenone|cenetta|spritz|cocktails?|stuzzichini|piadin[ae]|pub|birreria|agriturismo|cornett[oi]|brioche|grigliatin[ae]|tea|tramezzin[oi]|salatini|taglier[ei]|risott\w*|tigell[ae]|kebab|gelat[oi]|gelateria|refezione|agape|mezza pensione|desinare|refreshments?|cib[oi]|cibarie|mang\w+|pranzer\w+|cener(?:a|ai|emo|ete|anno)|dopocena|hospitality|rosticceria|paninoteca|bistrot?|enoteca|self service|insalat[ae]|toast|tavola calda|ristorantino|vettovagli\w*|lunchbox|tacos|ristorazione|te|torte|hamburger|menu|sandwich\w*)\b/;
/** Da sole o fra parole conosciute dicono un impegno; accanto a una parola sconosciuta no: «Inizio grigliata». */
const IMPEGNO_DEBOLE = insieme("strumenti accordatore pianoforte ottoni legni percussioni archi fonico luci audio video sedie pedane parte prima seconda serata spegnimento posizionamento inizio fine preparazione controllo consegna ritiro chiusura sistemazione disposizione tutti ingresso entrata uscita start end camerini camerino palco platea sala teatro pubblico");
/** Parole che nel nome di un pasto non lo distinguono: si trovano ovunque. */
const SENZA_PESO = insieme("con per del dei della delle degli dello nel nella dal dalla alla alle allo agli sul sulla presso poi dopo prima fino tutti tutte solo the for and with persone pax coperti");
/** Una riga dei Pasti che dice la dieta di una persona, non un pasto: «Ugo: senza glutine». */
const DIETA = /\b(senza (?:glutine|lattosio|latticini|carne|uova|sale)|celiac\w*|vegan\w*|vegetarian\w*|allergi\w*|intolleran\w*|lattosio|glutine)\b/i;
/** Singolare e plurale insieme: «Ristoro» e «Ristori». */
const radice = (w: string) => w.length > 4 ? w.replace(/[aeiou]$/, "") : w;
/** Parole di un posto che da sole non dicono quale: «via Roma» e «via Verdi», «sala grande» e «sala prove». */
const VAGHE = insieme("via viale piazza sala tavolo tavoli atrio foyer giardino piano primo secondo terzo grande piccolo piccola interno esterno dietro davanti vicino accanto portate portano porta porti offre offerta offerto fornisce fornito prenotato prenotata prenotare " +
  "numero finale confermare confermato confermata confermati confermate appena finito montaggio smontaggio pedane impianto porta carraia service furgone camion circa totale panini panino pizza pizze vassoi cestini acqua libero libera turno turni ore alle dalle noon mezzogiorno mezzanotte " +
  "retro cortile ingresso ufficio terrazza quinte lato angolo fondo destra sinistra sopra sotto fuori dentro oggi stasera mattina pomeriggio sera notte minuti euro quando dove come cosa che non sono sia hanno essere fare fatto serve servono loro noi gli anche ancora sempre ogni molto poco tutto senza oppure " +
  "allergie intolleranze celiaco celiaca celiaci vegano vegana vegani vegetariano vegetariana vegetariani glutine lattosio carne pesce frutta verdura dolce vino birra menu primi secondi contorno insalata sacco buono buoni ticket portare ritirare consegnare pagare chiamare avvisare ricordare prenotazione conferma grazie nota note info dieta diete " + IN_LETTERE.join(" "));
/** Una voce della logistica con un'ora: se non dice una di queste cose può essere un pasto («Prazno: alle 13 da Zeta»). */
/** Le ore in cui di solito si mangia, dopo il concerto compreso. */
const DA_PASTO = (o: string) => o >= "11:30" && o <= "15:00" || o >= "18:00";
/** Una voce della logistica che può essere un pasto: un tavolo o dei posti prenotati, o un'ora da pasto con un nome che non si capisce o con «da Zeta». */
const forseUnPasto = (et: string, corpo: string, riga: string) => {
  const t = piega(riga), nome = piega(et || riga), nota = DI_LOGISTICA.test(nome), ore = oreIn(riga).map((o) => /\bsera\b/.test(t) || o[0] < "04:00" ? o.at(-1)! : o[0]);   // «alle 10» è la mattina
  if (/\btavol[oi] (?:gia )?prenotat/.test(t)) return true;
  return !IMPEGNO_CERTO.test(nome) && ore.length > 0 && (!nota && (ore.some(DA_PASTO) || /\b(posti|tavol[oi]|prenotat[oaie]|coperti)\b/.test(t)) || ore.some(DA_PASTO) && /(?<!\p{L})[Dd]a(?:l|lla)?\s+(?!(?:Via|Viale|Piazza|Piazzale|Corso|Largo)\s)\p{Lu}/u.test(corpo));
};
const DI_LOGISTICA = /\b(service|backline|impiant[oi]|palco|pedan[ae]|generator[ei]|gruppo elettrogeno|runner|fonic[oi]|referent[ei]|antincendio|ambulanza|pianoforte|muletto|bagagli|biglietteri[ae]|bagn[oi]|video|audio|luci|sala|teatro|rumore|silenzio|pioggia|maltempo|parchegg\w*|ztl|custod\w*|access[oi]|ingress[oi]|cancell[oi]|permess[oi]|chiav[ei]|portineria|corrente|furgon[ei]|camion|montacarichi|transenn\w*|camerin[oi]|guardaroba|uscit[ae]|chiusura|apert[oaie]|chius[oaie]|auto|mezzi|strada|autostrada|casello|stazione|aeroporto|volo|taxi|noleggio|materiale|strumenti|tir|parking|vigili)\b/;
/** Un momento vuoto: alla stessa ora e nello stesso posto di un pasto, è il pasto. */
const PAUSA = /\b(intervallo|pausa|break|sosta|riposo|ritrovo|appuntamento|incontro)\b/, INTERVALLO = /\b(intervallo|pausa|break|sosta|riposo)\b/;
const mangiaUnGruppo = (x: unknown) => nominaPasto(x) && fuoriNome(String(x), UN_GRUPPO, "");
/** Posti del teatro: detti da soli non dicono dove si mangia. */
const IN_TEATRO = insieme("teatro palco palcoscenico camerini camerino sala atrio foyer platea retro retropalco backstage hall quinte");
const ciboStrano = (x: unknown) => CIBO_INSOLITO.test(piega(String(x ?? "")));
/** … e uno che parla di cibo («Montaggio catering», «Ritrovo per mangiare») a quell'ora e in quel posto è il pasto. */
const parlaDiCibo = (x: unknown) => CIBO.test(String(x ?? "").replace(/\b(?:acqua|bevand[ae])\b/gi, " ")) || ciboStrano(x) || NOMINA_PASTO.test(piega(String(x ?? "")));
/** Le ore di una riga dei Pasti: quelle scritte in modo chiaro o, se non ce ne sono, ogni numero che può esserlo. «Entro le 17», «fino alle 20», «scarica alle 15» non dicono quando si mangia. */
const NON_QUANDO = /\b(?:entro|fino|dopo|prima|scaric\w*|consegn\w*|arriva|tel)\.?\s+(?:(?:le|alle|delle|dalle|ore|h)\s+)?\d{1,2}(?:[:.,]\d\d)?(?!\d)/gi;
const certe = (riga: string) => { const t = riga.replace(/^[\s*•#-]*\d[.)]\s+/, "").replace(NON_QUANDO, " "), o = oreIn(t).flat(); return new Set(o.length ? o : oreIn(t, true).flat()); };
/** Da qui in poi una riga non parla più del suo pasto. */
const DI_ALTRI = /\b(prima|poi|dopo|tutti|tutte|invece|mentre|altri|altre|resto|quindi|oppure|piano b)\b/;
/** Ciò che una riga nascosta racconta: i suoi pezzi di testo, le ore sicure (una riga degli orari a quell'ora sparisce) e quelle possibili (coprono e basta). */
type Nascosta = { chi: string; posti: string[]; ore: Set<string>; forse: Set<string> };
/** «Bar Faro: pranzo orchestra»: il posto può stare al posto del nome. */
const UN_LOCALE = /\b(bar|osteria|trattoria|pizzeria|ristorante|locanda|mensa|hotel|albergo|agriturismo|malga|pub|birreria|sala|villa|teatro|casa|circolo|caffe|da|dal|dalla|al|alla)\b/;
/** Dove una frase può passare a un altro posto: la punteggiatura, «o Faro», «/ Faro». */
const SPEZZA = /(?<=[,;(/+→|])|(?<=\s[-–—])\s|(?<=\.)\s|(?<=\s(?:o|oppure)\s)(?=\p{Lu})/u;
const O_UN_ALTRO = /(?:\/|\b(?:o|oppure))\s*$/;
const INDIRIZZO = /\b(via|viale|v le|vicolo|piazza|piazzale|piazzetta|p zza|corso|c so|largo|strada|localita|loc|frazione)\b/;
const PRECISA = new RegExp(INDIRIZZO.source + "|\\b(vicino|m|davanti|accanto|dietro|fronte|fianco|sopra|sotto|angolo|piedi|minuti|min|km|metri|nome|chiedere|chiedi|tel|sig|signor[ae]?)\\b|\\b(a|di)\\s*$");
/** Dopo una via: «36000 Borgo del Finto (VI)». Un locale («Bar Faro») no. */
const PAESE = /^\s*(?!.*(?<!\p{L})(?:[Bb]ar|[Oo]steria|[Tt]rattoria|[Pp]izzeria|[Rr]istorante|[Ll]ocanda|[Hh]otel|[Aa]lbergo|[Pp]ub|[Bb]irreria|[Ee]noteca|[Bb]istrot?|[Tt]averna|[Mm]ensa|[Ss]ala|[Cc]affè|[Dd]a|[Aa]l)(?!\p{L}))(?:\d{5}\s+)?\p{Lu}[\p{L}'’]+(?:\s+(?:(?:di|del|della|dei|sul|in|al)\s+)?\p{Lu}[\p{L}'’]+)*\s*[,;(]?\s*$/u;
const PIATTO = { test: (w: string, prima: string) => /^(carta|pala|griglia|brace|piastra|spina)$/.test(w) || /^norma$|(ese|ana|ina)$/.test(w) && /\b(pizz\w+|bistecc\w+|risott\w+|past\w+|cotolett\w+|parmigian\w+|insalat\w+|carne|pesce|pollo|cucina|spaghetti|gnocchi)\b/.test(prima) }, MESE = new RegExp("^(?:" + MESI + ")$");
/** Dice dove, anche senza un nome proprio: «in camerino», «da Bruno», «pizzeria del teatro». */
const UN_POSTO = /\b(?:in|nel|nella|nei|al|allo|alla|da|dal|dalla|presso)\s+(?!\w+(?:are|ere|ire)\b|sacco\b|volo\b|piedi\b|carta\b)[a-z]{2,}|\b(teatro|camerin[oi]|hotel|mensa|foyer|pizzeria|ristorante|trattoria|osteria|bar)\b/;
/** Un altro posto è di qualcun altro, o di un altro caso: «per Ugo», «regista: …», «se pieno», «in alternativa». */
const DI_QUALCUNO = /(?<!\p{L})(?:per|se|chi|regi\p{L}+|signor\p{L}*|sig|poi|noi|loro|alternativa|altrimenti)(?!\p{L})|\p{L}\s*:/iu;
/** «Ugo al giardino», «i truccatori da…», «sarte all'…»: qualcuno, e dove va. */
const QUALCUNO_AL = { test: (x: string) => { const m = /^\s*(?:e\s+)?((?:i|gli|le)\s+\p{L}+|\p{L}+).*?(?<!\p{L})(?:all['’]|(?:al|allo|alla|ai|dal|dalla|presso|da(?!\s+\p{L}+(?:are|ere|ire)\b))\s)/iu.exec(x); return !!m && (/\s/.test(m[1]) || BATTESIMO.has(piega(m[1])) || /^(sart[ae]|regist[ai]|regia|\p{L}+(?:tori|isti|iste|trici))$/iu.test(m[1])); } };
const pezzi = (x: unknown) => String(x ?? "").split(/[,;()·|:]|\s[-–—]\s|\.\s/);
function segnati(d: DatiGrezzi, data: unknown, orari: string, pasti: string, logistica = "", pubblico = "", oraConcerto = ""): Segnati {
  const casa = giornoMese(data), settimana = /^\d{4}-\d\d-\d\d$/.test(String(data)) ? SETTIMANA[new Date(data + "T00:00:00Z").getUTCDay()] : "";
  const oggi = settimana ? new RegExp("\\b(" + settimana + ")\\b", "g") : null;
  /* «domenica», «ven»: il giorno più vicino al concerto */
  const vicini = casa && settimana ? [-3, -2, -1, 1, 2, 3].map((k): [RegExp, string] => { const g = new Date(data + "T00:00:00Z"); g.setUTCDate(g.getUTCDate() + k); return [new RegExp("(?<!\\p{L})(?:" + SETTIMANA[g.getUTCDay()].replace(/di\b/g, "d[iì]") + ")(?!\\p{L})\\.?,?(?:\\s+" + g.getUTCDate() + "(?![\\d:./]))?", "giu"), ` ${giornoMese(g.toISOString().slice(0, 10))} `]; }) : [];
  const primaDelConcerto = (g: string) => { const [a, b] = [g, casa].map((x) => Number(x.slice(3)) * 31 + Number(x.slice(0, 2))); return g === "?" || (a - b + 372) % 372 > 186; };
  const giorni = (t: string) => giorniIn(vicini.reduce((x, [re, g]) => x.replace(re, g), inCifre(pulita(t))), oggi, casa);
  const chiavi = new Set<string>(), segnatiNomi = new Set<string>();
  for (const x of Array.isArray(d.pasti_segnati) ? d.pasti_segnati : []) {
    const nome = eRec(x) ? nomePasto(x.nome) : "";
    if (nome) { segnatiNomi.add(nome); chiavi.add((giornoMese((x as Rec).giorno) || giornoMese((x as Rec).nome)) + "|" + nome); }
  }
  const righePasti = pasti.split("\n").map((r) => r.trim()).filter(Boolean), righeOrari = orari.split("\n").map((r) => r.trim()).filter(Boolean);
  /* il giorno di una riga: «» quello del concerto o nessuno, «?» non si sa */
  const giornoDi = (g: Set<string> | null) => !g || g.size > 1 ? "?" : [...g][0] === casa ? "" : [...g][0] ?? "";
  const conGiorno = (riga: unknown) => cominciaColGiorno(inCifre(String(riga ?? "")).trim());
  /* Il giorno di una riga che non porta il suo è quello dell'intestazione sopra: «Domenica 17/01», «Cene di domenica:», «Replica del 17/01: ore 17:00» */
  const sezione: string[] = []; let sopra = "";
  for (const r of righePasti) {
    const m = voceDi(r), g = giornoDi(giorni(r)), nome = nomePasto(m?.[1] ?? r.replace(/^[-*•#\s]+/, "")), pasto = eUnPasto(nome.replace(GIORNO_A_PAROLE, " ").trim()) && !/^pasti\b/.test(nome) || segnatiNomi.has(nome);
    if (pasto ? !m?.[2] && g !== "" && (!oreIn(r).length || /[\d:.)h][\s|]*$/.test(r)) : conGiorno(r) || (g !== "" || !!giorni(r)?.size || !!oggi && piega(r).search(oggi) >= 0) && !NON_PASTI.has(nome) && (!m || !!giorni(m[1])?.size || !/\p{L}{3}/u.test((m[2] ?? "").replace(/\b(ore|alle|dalle)\b/gi, " ").replace(new RegExp("(?<!\\p{L})(?:" + (SETTIMANA.join("|") + "|" + MESI).replace(/di\b/g, "d[iì]") + ")(?!\\p{L})", "giu"), " ")))) sopra = g;
    sezione.push(sopra);
  }
  /* nome di una riga dei Pasti, letta larga (senza due punti, in grassetto, in tabella) */
  const inPasti = righePasti.map((r, n) => {
    const t = r.replace(/[*#]/g, "").replace(/^\s*[-•|]\s*/, "").replace(new RegExp(DATA, "g"), "").replace(/·\s*\d+(?!\d|[:.]\d)/g, ""), m = voceDi(r);
    const testa = /^[^:|\d]*/.exec(t)![0].replace(/\b(ore|alle|h|at)\s*$/i, ""), g = giorni(r);
    return { n, sciolta: !m, nome: nomePasto(m ? m[1] : testa), resto: m ? m[2] ?? "" : t.slice(testa.length).trim(), testo: t, dieta: DIETA.test(t), giorno: giornoDi(g) || sezione[n], datata: !!g?.size, ore: certe(r.replace(/·\s*\d+(?!\d|[:.]\d)/g, "")) };
  });
  /* il giorno di una riga degli orari: il suo, o quello delle righe sopra; «?» se non vanno d'accordo */
  const piano = pianoGiornata(orari, { prudente: true }) as Rec[], diRiga = new Map(piano.map((r) => [Number(r.n), r])), sopraOrari: string[] = [], certi: string[] = [], letta = tabellaNota(orari); let certo = "", ultimo = "", tardi = ""; sopra = "";   // con le colonne in un altro ordine le celle sono scambiate: si guarda la riga intera
  const unConcerto = piano.filter((r) => pieno(r.ora) && r.ora === oraConcerto && /\b(concerto|spettacolo|concert|show)\b/.test(piega(String(r.cosa ?? ""))) && !/\bprov[ae]\b/.test(piega(String(r.cosa ?? ""))));
  for (const [n, t] of righeOrari.entries()) {
    const r = diRiga.get(n), celle = t.startsWith("|") ? t.split("|").filter((c) => c.trim()).length : 1, pasto = !!r && (eUnPasto(r.cosa) || segnatiNomi.has(nomeRiga(r)));
    sopraOrari.push(sopra);
    /* dove può stare un giorno che vale anche sotto: l'ora, «Cosa» di un impegno, una riga sola, una nota che comincia così */
    const chi = celle === 1 && (!r || !r.ora) || !letta && !nominaPasto(t) ? t.replace(/\|/g, " ") : r ? [r.quando, pasto && !conGiorno(r.cosa) ? "" : r.cosa, conGiorno(r.appunto) ? r.appunto : ""].filter(pieno).join(" | ") : "", g = giornoDi(giorni(chi));
    if (/^D\d$/.test(chi.trim())) sopra = "?"; else if (g !== "" || conGiorno(chi)) { sopra = g; if (celle === 1 || pieno(r?.quando)) sopraOrari[n] = sopra; }
    /* Per la riga che ha già ora e posto della voce segnata il giorno di sopra conta solo se è scritto come data o intestazione, non in una nota, e finché le ore non tornano indietro */
    const scritto = giornoMese(r?.giorno), ora = String(r?.ora || oreIn(String(r?.quando ?? "")).flat()[0] || "");
    if (scritto !== ultimo) { certo = scritto === casa ? "" : scritto; tardi = ""; } else if (g !== "" && (celle === 1 || pieno(r?.quando) || conGiorno(r?.cosa))) { certo = g; tardi = ""; } else if (ora && ora < tardi && primaDelConcerto(certo)) certo = "";
    /* il blocco dove c'è il concerto è il giorno del concerto: «15/01 10:00 Montaggio, 18:30 Cena, 21:00 Concerto» */
    if (r && unConcerto.length === 1 && unConcerto[0] === r && primaDelConcerto(certo)) { const di = certo; for (let k = n - 1; di && k >= 0 && certi[k] === di; k--) if (!giorni(righeOrari[k])?.size) certi[k] = ""; certo = ""; }
    ultimo = scritto; if (ora) tardi = ora;
    certi.push(certo);
  }
  const giornoRiga = (r: Rec): string => {
    const g = giornoDi(giorni(righeOrari[r.n as number] ?? "")), su = giornoMese(r.giorno) || sopraOrari[r.n as number] || "";
    return g === "" ? giorni(righeOrari[r.n as number] ?? "")?.size ? casa : su : pieno(r.giorno) && su && su !== g ? "?" : g;
  };
  const inOrari = piano.map((r) => { const g = giornoRiga(r); return { nome: nomeRiga(r), giorno: g === casa ? "" : g }; });
  /* due pasti con lo stesso nome nello stesso giorno, di qua o di là: non si sa quale sia segnato. «Cena: confermata» non è un altro pasto */
  const doppio = (nome: string, giorno: string) => [inPasti.filter((x) => !x.sciolta && (x.ore.size || piega(x.resto).split(" ").some((w) => w && !VAGHE.has(w)))), inOrari].some((l) => l.filter((x) => x.nome === nome && ((x.giorno === casa ? "" : x.giorno) === (giorno === casa ? "" : giorno) || x.giorno === "?")).length > 1);
  const datate = new Set(inPasti.filter((x) => x.datata).map((x) => (x.giorno || casa) + "|" + x.nome));
  const segnato = (giorno: string, nome: string, senzaData: boolean) => !doppio(nome, giorno) && (giorno !== "" && chiavi.has(giorno + "|" + nome) || senzaData && chiavi.has("|" + nome));
  const altroChi = (t: string, nome: string) => fuoriNome(t, UN_GRUPPO, nome) || fuoriNome(piega(t).replace(NON_MANGIANO, " "), ALTRA_GENTE, nome);
  const gruppo = (w: string) => new RegExp("^(?:" + UN_GRUPPO.source + ")$").test(w), comune = (w: string) => w.length < 3 || /^\d+$/.test(w) || SENZA_PESO.has(w) || ACCANTO.has(w) || gruppo(w);
  /* ciò che distingue un pasto: le parole insolite del suo nome, e le parole del posto */
  const pastiVeri = inPasti.filter((x) => x.resto && !nonUnPasto(x.nome) && !(x.dieta && !x.ore.size)), nomi = new Set(pastiVeri.map((x) => x.nome));
  const daNome = new Set(pastiVeri.flatMap((x) => {
    const tutte = x.nome.split(" ").filter((w) => !comune(w) && !NOMINA_PASTO.test(w)), insolite = tutte.filter((w) => !PAROLE_VOCE.has(w) && !LUOGO.has(w) && !IMPEGNO_CERTO.test(w));
    return insolite.length || NOMINA_PASTO.test(x.nome) ? insolite : tutte;   // «Cena dopo concerto»: la distingue «cena», e «Concerto» resta un impegno
  }).map(radice));
  const ha = (x: unknown, di: Set<string>, tranne?: Set<string>) => di.size > 0 && piega(String(x ?? "")).split(" ").some((w) => di.has(radice(w)) && !tranne?.has(w));
  /* Le righe negli orari e nei Pasti che sono di un pasto segnato. Tutto il resto dei Pasti, capito o no, è segreto. */
  const voce = (riga: string, n: number) => {
    const m = voceDi(riga), nome = m ? nomePasto(m[1]) : "";
    if (!nome) return false;
    const g = giorni(m![1] + ": " + (m![2] ?? ""));
    if (!g || g.size > 1) return false;
    const suo = [...g][0] ?? "", giorno = suo || (sezione[n] === casa ? "" : sezione[n]);
    if (giorno) return segnato(giorno, nome, false);
    return !doppio(nome, "") && (chiavi.has("|" + nome) || casa !== "" && chiavi.has(casa + "|" + nome));
  };
  const mie = righePasti.flatMap((r, n) => voce(r, n) ? [{ n, nome: nomePasto(voceDi(r)![1]), corpo: voceDi(r)![2] ?? "", ore: inPasti[n].ore }] : []);
  /* l'hotel dove si dorme sta scritto nella logistica: non è il segreto di una colazione */
  const alloggio = logistica.split("\n").filter((r) => /^(hotel|albergo|pernottament[oi]|alloggi?o?|b&b)$/i.test(voceDi(r.trim())?.[1] ?? "") && !oreIn(r).length && !nominaPasto(r) && !ciboStrano(r));
  const pubbliche = new Set(piega([pubblico, ...alloggio].join(" ")).split(" ").map(radice)), condivide = (a: unknown, b: unknown) => { const z = new Set(piega(String(b ?? "")).split(" ").filter((w) => !comune(w)).map(radice)); return piega(String(a ?? "")).split(" ").some((w) => z.has(radice(w))); };
  const distingue = (w: string) => !comune(w) && !PAROLE_VOCE.has(w) && !NOMINA_PASTO.test(w) && !LUOGO.has(w) && !VAGHE.has(w) && !IMPEGNO_CERTO.test(w) && !IMPEGNO_DEBOLE.has(w) && !pubbliche.has(radice(w));
  /* Un secondo posto dopo il suo («, la produzione al Faro», «o Faro», «regista: Faro»): ogni nome con la maiuscola che non si riconosce, e qualcuno mandato «al…». Le parole `sue` no.
     Dopo «vicino al», «via», «10 minuti dal», «a nome», «alla» di un piatto la maiuscola precisa il suo */
  const altroPosto = (testo: string, sue: Set<string>, inizio = true) => testo.split(SPEZZA).some((pezzo, k, tutti) => {
    if (k > 0 && /[,;(]\s*$/.test(tutti[k - 1]) && INDIRIZZO.test(piega(tutti[k - 1])) && PAESE.test(pezzo)) return false;
    return QUALCUNO_AL.test(pezzo) && !piega(pezzo).split(" ").some((w) => sue.has(radice(w)))
      || [...pezzo.matchAll(/(?<![\p{L}\d])\p{Lu}[\p{L}\d]+/gu)].some((m) => {
        const w = piega(m[0]), prima = pezzo.slice(0, m.index), p = piega(prima);
        return distingue(w) && !sue.has(radice(w)) && !BATTESIMO.has(w) && !MESE.test(w) && !(inizio && k === 0 && !prima.trim() || /[.!]\s*$/.test(prima)) && !PRECISA.test(p) && !(/\balla$/.test(p.trim()) && PIATTO.test(w, p));
      });
  });
  /* un posto con il suo nome: «Lanterna», «Il Giardino» */
  const nomina = (x: string) => !INDIRIZZO.test(piega(x)) && !/\b(vicino|minuti|prenotat[oa])\b/i.test(x) && [...x.matchAll(/(?:(?:^|\s)(?:il|lo|la|i|gli|le|al|alla|da|dal|dalla|bar|osteria|trattoria|pizzeria|ristorante)\s+)?(?<!\p{L})\p{Lu}[\p{L}\d]+/giu)].some((m) => { const u = m[0].trim().split(/\s+/), w = piega(u.at(-1)!); return /^\p{Lu}/u.test(u.at(-1)!) && !BATTESIMO.has(w) && !MESE.test(w) && (distingue(w) || u.length > 1); });
  /* la frase del pasto segnato: fino al suo posto e a ciò che lo precisa. Il seguito («; prima tutti da Zeta», «, l'orchestra al Faro») può essere di un altro */
  const suoi = (corpo: string, nome: string): [string, string] => {
    const p = corpo.split(SPEZZA); let k = 0, posto = false, nominato = false, generico = false; const sue = new Set<string>();
    for (; k < p.length; k++) {
      const t = piega(p[k]), qui = t.split(" ").filter(distingue);
      if (posto && p[k - 1].endsWith(";") || (posto || qui.length) && (DI_ALTRI.test(t) || altroChi(p[k], nome)) || posto && QUALCUNO_AL.test(p[k]) || (nominato || generico && (O_UN_ALTRO.test(p[k - 1]) || DI_QUALCUNO.test(p[k]) || QUALCUNO_AL.test(p[k]) || t.split(" ").some((w) => BATTESIMO.has(w)))) && altroPosto((INDIRIZZO.test(piega(p[k - 1])) ? p[k - 1] : "") + p[k], sue, false)) break;
      posto ||= qui.length > 0; nominato ||= nomina(p[k]); generico ||= !INDIRIZZO.test(t) && UN_POSTO.test(t);
      for (const w of qui) sue.add(radice(w));
    }
    return [p.slice(0, k).join(" "), p.slice(k).join(" ")];
  };
  /* La riga degli orari con il nome, l'ora e il posto della voce segnata è la sua, qualunque cosa dicano la nota o i giorni scritti intorno */
  const suaVoce = (r: Rec) => mie.find((x) => {
    const intero = nomeRiga(r), base = nomePasto(r.cosa), chi = String(r.chi ?? ""), in_piu = intero.slice(x.nome.length).trim();
    if (!x.ore.has(String(r.ora || "")) || inPasti[x.n].giorno !== "" && inPasti[x.n].giorno !== casa || (certi[r.n as number] || giornoDi(giorni([r.quando, r.cosa].filter(pieno).join(" ")))) !== "" || pieno(r.dove) && !condivide(r.dove, suoi(x.corpo, x.nome)[0])) return false;
    /* «Cena leggera», «Cena | Ugo, Marta», «Cena | Tutti i musicisti»: se ora e posto sono i suoi è la «Cena» */
    return intero === x.nome || base === x.nome && (soloNomi(chi).si && !altroChi(chi, "") || /^tutt[ie]\b/i.test(chi.trim())) || intero.startsWith(x.nome + " ") && !nomi.has(intero) && !altroChi(in_piu, "") && !fuoriNome(in_piu, OCCASIONE, "") && !/\d/.test(in_piu);
  });
  /* «Cena» all'ora che nei Pasti è di «Cena orchestra», non segnata: è quella */
  const oraDiUnAltro = (nome: string, ora: string) => inPasti.some((x) => (x.nome.startsWith(nome + " ") && !segnatiNomi.has(x.nome) || x.nome === nome && x.sciolta && altroChi(x.testo, nome)) && x.ore.has(ora)) && !inPasti.some((x) => x.nome === nome && !x.sciolta && x.ore.has(ora));
  const altroveEdOra = (r: Rec, nome: string, ora: string) => { const m = mie.filter((x) => x.nome === nome); return pieno(r.dove) && ora !== "" && m.length > 0 && m.every((x) => x.ore.size > 0 && !x.ore.has(ora) && suoi(x.corpo, nome)[0].split(" ").some((w) => distingue(piega(w))) && !condivide(r.dove, x.corpo)); };
  const riga = (r: Rec) => {
    const sua = suaVoce(r), nome = nomeRiga(r), ora = String(r.ora || r.ord || "");
    const dentro = [r.cosa, r.dove, ...(sua ? [] : [r.appunto, ...(Array.isArray(r.extra) ? r.extra : [])])].map((x) => String(x ?? "")).join(" | ").replace(/(\d{1,2}[:.]\d\d)\s?\/\s?\d{1,2}[:.]\d\d/g, (t, da) => da === ora ? da : t);   // «18:30/19:30» è la sua fascia
    if (altroChi(dentro, nome) || oreIn(dentro).some((o) => !o.includes(ora) && !o.includes(String(r.fine))) || oraDiUnAltro(nome, ora) || altroveEdOra(r, nome, ora)) return false;
    if (sua) return true;
    /* «sab 18:30»: l'ora è incerta, ma se il giorno è quello del concerto non c'è dubbio su quale pasto sia */
    const quando = pieno(r.quando) ? piega(inCifre(String(r.quando))) : "", giorno = giornoRiga(r);
    if (quando && !/^[\d ]+$/.test((oggi ? quando.replace(oggi, " ") : quando).trim())) return false;
    /* il segno senza data vale per la riga del giorno del concerto, se nei Pasti quel pasto non porta la sua data */
    return segnato(giorno, nome, (giorno === "" || giorno === casa) && !datate.has(casa + "|" + nome)) || giorno === "" && !doppio(nome, "") && chiavi.has(casa + "|" + nome);
  };
  const impegno = (x: typeof inPasti[number]) => !NON_PASTI.has(x.nome) && !x.nome.split(" ").every(comune) && nonUnPasto(x.nome) && !x.nome.split(" ").some(gruppo) && !nominaPasto(x.testo);   // «Camerini: acqua 15:00-20:00», «Concerto: 21:00»
  const altrui: Nascosta[] = [
    ...inPasti.filter((_, n) => !mie.some((m) => m.n === n)).map((x) => {
      const possibili = oreIn(x.testo, true).flat().filter((o) => !(impegno(x) && o === oraConcerto));
      return { chi: x.testo, posti: pezzi(x.resto && !UN_LOCALE.test(x.nome) && !parlaDiCibo(x.resto) ? x.resto : x.testo), ore: impegno(x) ? new Set<string>() : x.ore, forse: new Set(possibili) };
    }),
    ...piano.filter((r, k) => (eUnPasto(r.cosa) || eUnPasto(r.chi) && !IMPEGNO_CERTO.test(piega(String(r.cosa ?? ""))) || nomi.has(inOrari[k].nome) && ha(inOrari[k].nome, daNome)) && !riga(r)).map((r) => ({ chi: `${r.cosa ?? ""} ${r.chi ?? ""}`, posti: [r.cosa, r.dove, r.appunto].flatMap(pezzi), ore: new Set([String(r.ora || "")].filter(Boolean)), forse: new Set(oreIn([r.quando, r.cosa, r.appunto].join(" | ")).flat()) })),
    ...logistica.split("\n").filter((r) => eUnPasto(voceDi(r.trim())?.[1])).map((r) => ({ chi: r, posti: pezzi(voceDi(r.trim())![2]), ore: certe(r), forse: new Set<string>() })),
  ];
  let parole = new Set<string>(), nomiPosto = new Set<string>(), frasi: string[] = [], comuni: string[] = [], interi: string[] = [], ore = new Set<string>(), forse = new Set<string>();
  const raccogli = () => {
    const posti = altrui.flatMap((x) => x.posti).map(piega), tutte = posti.flatMap((p) => p.split(" ")).filter(distingue);
    parole = new Set(tutte.filter((w) => !BATTESIMO.has(w)).map(radice)); nomiPosto = new Set(tutte.filter((w) => BATTESIMO.has(w)));
    /* «bar del teatro», «bar 51»: nessuna parola lo distingue, tutte insieme sì */
    frasi = posti.map((p) => p.replace(/^(?:(?:ore|alle|h|da|dal|dalla|al|alla|in|nel|nella|presso|\d+) )+/, "")).filter((p) => { const ws = p.split(" "), n = ws.filter((w) => !comune(w)); return n.some((w) => !pubbliche.has(radice(w))) && (n.length > 1 || /\d/.test(p) && LUOGO.has(ws[0])); });
    /* «Il Giardino», «Al Ponte», «da Lu»: parole di tutti che con la maiuscola sono un locale. Valgono dopo «al», «da» o da sole dove si scrive un posto */
    comuni = altrui.flatMap((x) => x.posti).map((p) => p.replace(/["«»“”]/g, " ").replace(/^.*(?<!\p{L})(?:il|lo|la|i|gli|le|al|alla|da|dal|dalla)\s+(?=\p{Lu}[\p{L}\s]*$)/iu, "").trim().replace(/^(?:(?:il|lo|la|i|gli|le|al|allo|alla|ai|agli|da|dal|dalla|bar|osteria|trattoria|pizzeria|ristorante|locanda|hotel|albergo|agriturismo|birreria|caffè)\s+)+/i, "")).filter((p) => /^\p{Lu}/u.test(p)).filter((x) => { const p = piega(x); const ws = p.split(" "); return p.length > 1 && ws.length < 4 && !ws.some(distingue) && !ws.every((w) => IN_TEATRO.has(w) || w === "tutti" || pubbliche.has(radice(w))) && !nominaPasto(p) && !altroChi(p, ""); });
    interi = comuni; comuni = comuni.map(piega);
    ore = new Set(altrui.flatMap((x) => [...x.ore])); forse = new Set(altrui.flatMap((x) => [...x.forse, ...x.ore]));
  };
  raccogli();
  /* «Rientro dopo cena direttore»: il nome intero di un altro pasto */
  const nomiAltrui = inPasti.filter((x, n) => x.nome.includes(" ") && NOMINA_PASTO.test(x.nome) && !mie.some((m) => m.n === n)).map((x) => x.nome);
  const dopoUn = (ws: string[]) => { const w = ws.filter((x) => !LUOGO.has(x) && !/^(il|lo|la|i|gli|le)$/.test(x)).at(-1) ?? ""; return /^(da|dal|dallo|dalla|al|allo|alla|ai|all)$/.test(w); };   // «al Bar Faro»
  /** `nome`: dove si scrive un posto, anche «Luisa» lo è. `libere`: le parole del posto del pasto segnato, che valgono solo dentro la sua riga */
  const nelPosto = (x: unknown, nome = false, libere = "", brano = false) => {
    const mia = new Set(piega(libere).split(" ").map(radice)), t = ` ${piega(String(x ?? ""))} `;
    return t.trim().split(" ").some((w, k, ws) => !mia.has(radice(w)) && (parole.has(radice(w)) && (!brano || dopoUn(ws.slice(0, k))) || nomiPosto.has(w) && (nome || /^(da|dal|dalla)$/.test(ws[k - 1] ?? ""))))
      || [...nomiAltrui, ...frasi].some((n) => t.includes(` ${n} `) && !n.split(" ").every((w) => comune(w) || mia.has(radice(w))))
      || !brano && interi.some((p) => !piega(p).split(" ").every((w) => mia.has(radice(w))) && new RegExp("(?<!\\p{L})(?:il|lo|la|i|gli|le)\\s+" + p.replace(/[^\p{L}\d\s]/gu, ".") + "(?!\\p{L})", "u").test(String(x ?? "").replace(/(?<!\p{L})(?:Il|Lo|La|I|Gli|Le)(?=\s)/gu, (a) => a.toLowerCase())))   // «tutti Il Giardino»: l'articolo e la maiuscola
      || comuni.some((p) => !p.split(" ").every((w) => mia.has(radice(w))) && (new RegExp(" (?:da|dal|dallo|dalla|dai|al|allo|alla|ai|agli|all)(?: (?:il|lo|la|i|gli|le))? " + p + " ").test(t) || nome && t.trim().replace(/^(?:il|lo|la|i|gli|le) /, "") === p));
  };
  const racconta = (x: unknown, nome = false, brano = false) => pieno(x) && (nelPosto(x, nome, "", brano) || oreIn(String(x)).flat().some((o) => forse.has(o)));
  /* nella riga segnata degli orari «Dove» è il suo posto, se l'ora è quella dei Pasti o se nei Pasti non c'è */
  const suoDove = (r?: Rec) => { const nome = r ? nomeRiga(r) : ""; return r && (mie.some((x) => x.nome === nome && x.ore.has(String(r.ora || ""))) || !inPasti.some((x) => x.nome === nome)) ? String(r.dove ?? "") : ""; };
  const altro = (t: string, nome: string, r?: Rec) => {
    const libere = [nome, ...mie.filter((x) => x.nome === nome).map((x) => suoi(x.corpo, nome)[0]), suoDove(r)].join(" "), sue = new Set(piega(libere).split(" ").map(radice));
    return altroChi(t, nome) || oreIn(t).length > 1 || !!r && oreIn(t.replace(NON_QUANDO, " ")).some((o) => !o.includes(String(r.ora || r.ord || "")) && !o.includes(String(r.fine))) || fuoriNome(t, OCCASIONE, nome) || nelPosto(t, false, libere) || altroPosto(t, sue) || ALTRO_TURNO.test(piega(t))
      || piega(t).split(" ").some((w) => daNome.has(radice(w)) && !sue.has(radice(w))) || [...nomi].some((n) => ` ${piega(t)} `.includes(` ${n} `) && !n.split(" ").every((w) => comune(w) || sue.has(radice(w))));
  };
  /* Quando di troppo c'è solo un altro nome («Lanterna, Conto separato», «…, in alternativa Faro») si legge fin lì. Se il seguito parla di altra gente, di un'altra ora o di «prima e poi» si copre tutto */
  const parte = (corpo: string, nome: string) => {
    const resto = suoi(corpo, nome)[1], p = corpo.split(SPEZZA); let k = p.findIndex((x) => nomina(x)) + 1;
    if (!resto.trim() || !k || altroChi(resto, nome) || DI_ALTRI.test(piega(resto)) || oreIn(resto).length || ALTRO_TURNO.test(piega(resto)) || fuoriNome(resto, OCCASIONE, nome) || O_UN_ALTRO.test(p[k - 1])) return "";
    while (k < p.length && (INDIRIZZO.test(piega(p[k])) && p[k].split(/\s+/).length < 7 || INDIRIZZO.test(piega(p[k - 1])) && PAESE.test(p[k]))) k++;
    const t = p.slice(0, k).join(" ").replace(/[\s,;:(/+→–—-]+$/, "");
    return DI_QUALCUNO.test(t) || QUALCUNO_AL.test(t.replace(/^.*\d\s*,?\s*/, "")) || piega(t).split(" ").some((w) => BATTESIMO.has(w)) || altro(t, nome) ? "" : t;
  };
  /* ciò che la riga segnata racconta di altri è segreto anche lui */
  for (const x of mie) if (altro(x.corpo, x.nome)) { const resto = suoi(x.corpo, x.nome)[1]; altrui.push({ chi: resto, posti: pezzi(resto), ore: new Set(), forse: new Set(oreIn(resto).flat()) }); }
  raccogli();
  /* la stessa ora e almeno una parola del posto, anche generica: «13:00 | Intervallo | | Camerini» col pranzo delle 13 nei camerini. Ora e posto su due righe diverse si cercano insieme */
  const sciolti = altrui.filter((x) => !x.ore.size && !x.forse.size).flatMap((x) => x.posti);
  const doveUguale = (r: Rec) => { const ora = String(r.ora || r.ord || ""); return pieno(r.dove) && altrui.some((x) => (x.ore.has(ora) || x.forse.has(ora)) && [...x.posti, ...sciolti].some((p) => condivide(p, r.dove))); };
  const paroleNomi = new Set(pastiVeri.flatMap((x) => x.nome.split(" ")));
  /* di certo un altro impegno: una parola che lo dice, o solo parole conosciute. «Orchestra | Palco» è una convocazione, se l'ora e il posto non sono quelli di un pasto */
  const certa = (r: Rec, oraSua: boolean) => {
    const t = piega(String(r.cosa ?? "").replace(/\d{1,2}\/\d{1,2}(\/\d{2,4})?/g, " ")), ws = t.split(" ").filter((w) => w && !/^\d+$/.test(w));
    if (IMPEGNO_CERTO.test(t)) return !CIBO_INSOLITO.test(t);
    return ws.length > 0 && !oraSua && ws.every((w) => IMPEGNO_DEBOLE.has(w) || comune(w)) && ws.some((w) => IMPEGNO_DEBOLE.has(w) || gruppo(w));
  };
  return {
    riga, voce, parte, altro: (t, nome, r) => altro(t, r ? nomeRiga(r) : nome, r),
    altra: (r, sicura) => {
      const celle = [r.cosa, r.chi, r.dove, r.appunto, ...(Array.isArray(r.extra) ? r.extra : [])], ora = String(r.ora || r.ord || ""), oraSua = ore.has(ora), suoPosto = celle.some((x) => nelPosto(x)), cosa = piega(String(r.cosa ?? ""));
      const certo = sicura && !ha(r.cosa, daNome) && certa(r, forse.has(ora));
      /* mentre i solisti mangiano il coro prova: alla stessa ora, ma è altra gente */
      const gente = (x: string) => { const t = piega(x), tutti = (re: RegExp) => [...t.matchAll(re)].map((m) => radice(m[0])); return { g: [...tutti(UN_GRUPPO), ...tutti(ALTRA_GENTE)], s: tutti(SEZIONI) }; }, io = gente(String(r.cosa ?? "")), ORCHESTRA = radice("orchestra");
      const altraGente = io.g.length + io.s.length > 0 && !suoPosto && altrui.every((x) => {
        if (!x.ore.has(ora)) return true;
        const { g, s } = gente(x.chi);   // «Violini» sta con «Orchestra», non con «Ottoni»
        return g.length + s.length > 0 && !g.some((w) => io.g.includes(w) || TUTTA_LA_GENTE.has(w)) && !(s.length && io.g.includes(ORCHESTRA)) && !(io.s.length && g.includes(ORCHESTRA));
      });
      if (oraSua && (suoPosto || INTERVALLO.test(cosa)) || doveUguale(r) && !(certo && !PAUSA.test(cosa) && !parlaDiCibo(r.cosa)) || (nominaPasto(r.chi) || ha(r.chi, daNome, oraSua || suoPosto ? undefined : BATTESIMO)) && (oraSua || suoPosto)) return "via";
      if (sicura && (racconta(r.cosa) || oraSua && PAUSA.test(cosa))) return "copri";   // «13:00 | Ritrovo»: può essere quello per il pranzo, ma chi lo perde arriva tardi
      if (certo) return "si";
      /* «Partenza per la grigliata»: tolte le parole dei pasti resta un impegno. Ha la sua ora, il testo no */
      if (sicura && !oraSua && IMPEGNO_CERTO.test(cosa.split(" ").filter((w) => !paroleNomi.has(w)).join(" "))) return "copri";
      return oraSua && !(sicura && altraGente) || suoPosto || celle.some((x) => ha(x, daNome) || NOMINA_PASTO.test(piega(String(x ?? "")).replace(RISPETTO_AL_PASTO, " "))) ? "via" : "copri";
    },
    pasto: (x) => ha(x, daNome) && !IMPEGNO_CERTO.test(piega(String(x ?? ""))),
    nomina: (x) => ha(x, daNome),
    racconta,
    doveUguale,
    nominaChi: (x) => ha(x, daNome, BATTESIMO),
  };
}
/** Nomi di battesimo, per le frasi libere: «apre Marco», «porta Luisa le chiavi». Un elenco non li ha tutti, e un cognome da solo non si riconosce: è un aiuto, non una promessa. */
const BATTESIMO = insieme("adriano alberto alessandra alessandro alessia alessio alfredo alice amedeo andrea angela angelo anna annalisa antonella antonio arianna armando arturo asia aurora barbara beatrice benedetta benedetto bruno camilla " +
  "carla carlo carlotta carolina caterina cecilia cesare chiara christian cinzia claudia claudio corrado cristian cristiano cristina damiano daniela daniele dario davide debora denis diego domenico donatella edoardo elena eleonora elia elisa " +
  "elisabetta emanuela emanuele emilio emma enrico enzo erica erika ernesto ettore eugenio eva fabiana fabio fabrizio federica federico filippo flavia flavio francesca francesco gabriele gabriella gaia gennaro gerardo giacomo giada gianfranco gianluca " +
  "gianluigi gianmarco gianni gianpaolo ginevra gino giordano giorgia giorgio giovanna giovanni giulia giuliano giulio giuseppe giuseppina graziano greta guido ilaria irene ivan ivano jacopo laura leonardo letizia lia lina lisa livio lorenza lorenzo " +
  "loris luca lucia luciano lucio ludovica luigi luisa maddalena manuel manuela mara marcello marco margherita maria mariano marika mario marta martina massimiliano massimo matteo mattia maurizio mauro melissa michela michele miriam mirko mirella " +
  "monica nadia natalia nicola nicole nicoletta nicolo noemi oscar ottavia pamela paola paolo pasquale patrizia piero pierluigi pietro raffaele raffaella renato renzo riccardo rita roberta roberto rocco romina rosanna rossella ruggero sabrina salvatore " +
  "samuele sandra sandro sara sebastiano serena sergio silvia silvio simona simone sofia sonia stefania stefano susanna tatiana teresa tiziana tiziano tommaso ugo umberto valentina valeria valerio vanessa veronica vincenzo virginia vittorio viviana walter " +
  "alex anthony charles david emily george james jennifer john joseph kevin linda mary michael patrick paul peter richard robert sarah steven susan thomas william");
/** Questi sono anche parole («Rosa», «Marina»): contano se non aprono la frase o se dopo c'è un cognome. */
const BATTESIMO_E_PAROLA = insieme("bianca franco felice gloria grazia leo marina rosa santo vera vittoria");
/** Scritti in minuscolo questi sono parole, non nomi. */
const PAROLA_MINUSCOLA = insieme("asia aurora carolina letizia serena angelo mara lina gino fabrizio paola");
/** Il nome di un luogo: «Teatro San Marco», «Via Marco Polo», «Hotel Villa Luisa». */
const LUOGO = insieme("teatro teatri via viale vicolo piazza piazzale piazzetta corso largo borgo ponte san santa santo sant villa hotel albergo sala auditorium chiesa duomo basilica palazzo palazzetto parco istituto scuola ristorante trattoria pizzeria bar arena stadio centro casa cinema " +
  "castello abbazia porto stazione aeroporto ospedale theatre theater street square hall church school st");
const LEGA = insieme("di de del della dei degli delle d l la le e");
const TITOLO_PERSONA = /\b(?:[Ss]ig(?:\.|nor[ea]?|\.?\s?r?a)|[Dd]ott(?:\.|or[ea]?|\.?\s?ssa)|[Ii]ng\.|[Gg]eom\.|[Aa]vv\.|[Aa]rch\.|[Pp]rof(?:\.|essor[ea]?)|[Mm]aestr[oa]|[Mm]°|[Dd]on|[Mm]rs?\.?|[Mm]s\.?)\s+[A-ZÀ-Ý]/;
function nomeNelTesto(x: unknown): boolean {
  const s = String(x ?? ""); if (TITOLO_PERSONA.test(s)) return true;
  const pezzi = s.match(/[\p{L}]+|[^\p{L}\s]+/gu) ?? [], maiuscola = (w: string | undefined) => !!w && /^\p{Lu}/u.test(w), tutto = /\p{Lu}/u.test(s) && s === s.toUpperCase();
  let luogo = false;
  return pezzi.some((w, i) => {
    const p = piega(w);
    if (LUOGO.has(p)) { luogo = true; return false; }
    if (BATTESIMO.has(p) && (maiuscola(w) || !PAROLA_MINUSCOLA.has(p))) return !luogo;
    if (!maiuscola(w) && !LEGA.has(p) && !/^['’.]$/.test(w)) luogo = false;
    return !luogo && maiuscola(w) && BATTESIMO_E_PAROLA.has(p) && !tutto && (i > 0 && /\p{L}/u.test(pezzi[i - 1]) || maiuscola(pezzi[i + 1]));
  });
}
/** Con «Nomi» spento un testo con una persona dentro non si ritaglia: non esce intero. */
const nominaPersona = (x: unknown) => INCARICO.test(String(x ?? "")) || nomeNelTesto(x);
/** Dopo queste parole c'è una persona. Se è un ente («ci pensa il service») non è un nome. */
const INCARICO = /\b(?:se ne occupa(?:no)?|ci pensa(?:no)?|referent[ei]|responsabil[ei]|chiedere (?:a|ad|di)|rivolgersi (?:a|ad)|in carico (?:a|ad)|autist[ai]|contatt[oi]|contact|ask(?: for)?|handled by)\b(?!\s*:?\s*(?:(?:il|la|lo|i|gli|le|al|allo|alla|ai|agli|the)\s+|l['’]\s*)?(?:service|teatro|comune|ente|organizzazione|produzione|pro loco|location|struttura|festival|noleggio|tecnici|orchestra|band|coro|theatre|venue)\s*(?:[.,;)]|$))/i;

// ───────── scheda
class Conto { n = 0; }
const pieno = (x: unknown) => typeof x === "string" && x.trim() !== "" && !/^[—–\-\s]+$/.test(x);
/** Una cella accessoria: esce solo se pulita, da sola e letta insieme a ciò di cui parla («Compenso» + «trecento»). Nascosta = contata. */
function cella(x: unknown, conto: Conto, insieme = "", max = 300, vietata = false): string | undefined {
  if (!pieno(x)) return undefined;
  if (vietata) { conto.n++; return undefined; }
  const t = pulito(x, max);
  if (t !== null && (!insieme || !riservatoQui(insieme + ": " + t) && !(CIBO.test(insieme) && CHI_OFFRE_PASTO.test(t)))) return t;
  conto.n++;
  return undefined;
}

/** Di che cosa parla una riga riservata: da qui in giù niente è innocuo, comunque sia scritto. */
const ARGOMENTO = /\b(domand[ae] apert|da chiedere\b|da decidere\b|allerg|intoller|celiac|diet[ae]|esigenz|restrizion|preferenz|vegan|vegetar|compens|cachet|ingagg|pagament|rimbors|fattur|iban|targ(a|he)\b|chiav[ei]|codic[ei](?! abbigliamento)|password|psw|pwd|pin\b|combinazion|riservat|privat[ao])/i;
const SEPARATORE = (c: string[]) => c.every((x) => /^:?[-–—=_]+:?$/.test(x) || x === "");
/** Parole che stanno in cima a una colonna. Una riga così che non è l'intestazione dell'app cambia il senso delle celle sotto. */
const TESTATE = new Set(("n,no,nr,num,numero,number,ora,orario,orari,ore,quando,inizio,fine,durata,time,hour,when,start,end,cosa,attivita,descrizione,evento,momento,fase,what,activity,item,chi,persona,persone,nome,nomi,musicista,musicisti,artista,artisti,artist," +
  "interprete,interpreti,esecutore,esecutori,performer,responsabile,referente,who,name,dove,luogo,posto,sala,where,place,location,nota,note,notes,commento,commenti,comment,comments,titolo,brano,brani,pezzo,canzone,title,song,track,piece," +
  "chi canta,cantante,cantanti,voce,voci,solista,solisti,singer,autore,compositore,author,composer,tonalita,key,pos,posizione,ordine").split(","));
/** Comincia con il nome di una colonna, o ne ha almeno tre. Mai una riga con l'ora o il numero davanti: «16:00 | Prove | Musicisti | Sala» è un orario. */
const testata = (c: string[]) => !/\d/.test(c[0]) && (TESTATE.has(piega(c[0])) || c.filter((x) => TESTATE.has(piega(x))).length > 2);
/** Quello che si scrive al posto dell'ora quando non la si sa. */
const SENZA_ORA = /^(da |d['’]|mattin|pomerig|sera|notte|dopo|prima|in |a |alle|verso|entro|tbd|\?)/i;
/** Una riga con una barra che non si divide in celle, e il testo sciolto che la segue (di solito una cella andata a capo): non si sa di quale colonna sia, quindi non esce. */
const conBarra = (riga: string) => /(;\S[^;]*){3}/.test(riga) || /[|¦│┃┆┇┊┋║‖∥∣❘❙❚ǀǁ⏐⎪⎸⎹▏▕\t]/.test((riga.startsWith("|") ? riga.replace(/\\\|/g, "") : riga).normalize("NFKC").replace(/^([\d:.\s–-]*\d)\s*\t\s*/, "$1 "));   // «18:00», un tabulatore e il resto è una riga normale
/** Le celle di una riga. Se finisce con `\|` la barra è testo, quindi la riga è rimasta aperta. */
const celleDi = (riga: string): string[] | null => /\\\|\s*$/.test(riga) ? null : schedaCelle(riga);
/** Le celle degli orari si leggono per posizione: se un'intestazione non è quella dell'app, o una riga è aperta, non si sa che cosa c'è in ogni colonna. */
function tabellaNota(testo: string): boolean {
  const righe = testo.split("\n").map((r) => r.trim()).filter(Boolean);
  let prima = true;
  return righe.every((riga, i) => {
    if (!riga.startsWith("|")) return !conBarra(riga);
    const c = celleDi(riga), dopo = righe[i + 1] ? celleDi(righe[i + 1]) : null;
    if (!c || c.length !== 5 && !SEPARATORE(c)) return false;   // riga aperta, o celle in meno: la nota finirebbe sotto «Dove»
    // la prima riga, se non comincia da un'ora, è un'intestazione anche quando le sue parole non si conoscono
    const cima = prima && pieno(c[0]) && !/\d/.test(c[0]) && !SENZA_ORA.test(c[0]); prima = false;
    return !(dopo && SEPARATORE(dopo) && dopo.some((x) => x) && !/\d/.test(c[0]) || testata(c) || cima) || c.map((x) => x.toLowerCase()).join("|") === "ora|cosa|chi|dove|nota";
  });
}
/** Orari, riga per riga (§ 7). Ogni riga scritta esce: al peggio resta «Visibile al titolare». La colonna Nota è testo libero: esce solo se il titolare l'ha accesa. */
export function orariPerCollaboratore(testo: string, nomi: boolean, chiedi: string, conto: Conto, conNote = false, conPasti = true, righe?: number[], segni?: Segnati | null): Rec[] {
  const sicura = tabellaNota(testo), piano = pianoGiornata(testo, { prudente: true }) as Rec[], coperte = new Set<Rec>();
  /* «Compensi» e sotto, senza ora, «Gigi | trecento»: una riga riservata copre le seguenti, nell'ordine in cui sono scritte, fino alla prossima ora */
  const detto = (x: unknown) => pieno(x) && !RIMANDO.test(String(x));
  let sotto = false;
  for (const r of [...piano].sort((a, b) => Number(a.n) - Number(b.n))) { if (r.ora) sotto = false; if (sotto) coperte.add(r); if (ARGOMENTO.test(String(r.cosa ?? "")) && !(detto(r.appunto) || detto(r.chi) && detto(r.dove))) sotto = true; }   // con la nota, o con chi e dove, è una riga già completa
  /* «Pasti» spento: la riga di un pasto non esce, nemmeno la sua ora. È la sola riga che sparisce, e si conta. Se le colonne non si conoscono, basta che una lo dica */
  /* «Solo dove è segnato» (`conPasti` spento e `segni`): passa la riga di un pasto segnato, e delle altre solo quelle che di certo non sono un pasto */
  const segnata = (r: Rec) => !!segni && sicura && !coperte.has(r) && segni.riga(r);
  const giudizio = new Map(segni ? piano.map((r) => [r, segnata(r) ? "mia" : segni.altra(r, sicura)]) : []);
  const spenta = (r: Rec) => !conPasti && giudizio.get(r) !== "mia" && (giudizio.get(r) === "via" || (sicura ? [r.cosa, ...(segni && pieno(r.chi) ? [...(ALTRO_IMPEGNO.test(piega(String(r.cosa ?? ""))) ? [] : [r.chi]), `${r.cosa ?? ""} ${r.chi}`] : [])] : [r.cosa, r.chi, r.dove, r.appunto]).some(eUnPasto));
  const vietaNome = (x: unknown) => !nomi && nominaPersona(x);
  return piano.filter((r) => { if (!spenta(r)) return true; conto.n++; return false; }).map((r) => {
    righe?.push(Number(r.n));
    const mia = giudizio.get(r) === "mia";
    const vieta = (x: unknown) => vietaNome(x) || !conPasti && (mia ? segni!.altro(String(x ?? ""), "", r) : nominaPasto(x) || !!segni && (ciboStrano(x) || segni.nomina(x) || segni.racconta(x)));
    /* «Prove e cena» si copre e resta l'ora; «Prove prima di cena» si legge */
    const vietaCosa = (x: unknown) => vietaNome(x) || !conPasti && !mia && (pastoConOra(x) || NOMINA_PASTO.test(piega(String(x ?? "")).replace(RISPETTO_AL_PASTO, " ")));
    const o: Rec = {};
    if (r.giorno && !(segni && !giornoMese(r.giorno))) o.giorno = r.giorno;   // «13/14» è una fascia
    if (r.ora && !r.quando) { o.ora = r.ora; if (r.fine) o.fine = r.fine; } else { o.da_chiarire = true; if (pieno(r.quando)) conto.n++; }
    if (r.stato === "da_chiarire") o.da_chiarire = true;
    const cosa = sicura && !coperte.has(r) && giudizio.get(r) !== "copri" && !vietaCosa(r.cosa) ? pulito(r.cosa, 300) : null;
    if (cosa !== null) o.cosa = cosa; else { o.cosa = chiedi; o.nascosta = true; if (pieno(r.cosa)) conto.n++; }
    if (!sicura || coperte.has(r) || giudizio.get(r) === "copri") { conto.n += [nomi ? r.chi : "", r.dove, r.appunto].filter(pieno).length; return o; }
    /* «Partenza per la grigliata», coperta: il posto accanto è quello della grigliata */
    if (segni && !mia && cosa === null && nominaPasto(r.cosa)) { conto.n += [nomi ? r.chi : "", r.dove, r.appunto].filter(pieno).length; return o; }
    /* ogni cella si legge insieme a «Cosa» com'è scritta, anche se non esce: accanto a «Compensi», «trecento a Ugo» è un compenso */
    const intera = String(r.cosa ?? "");
    if (cosa === null && ARGOMENTO.test(intera)) { conto.n += [nomi ? r.chi : "", r.dove, r.appunto].filter(pieno).length; return o; }   // «Chiavi» e poi, nella nota, «sotto il vaso»
    if (nomi) metti(o, "chi", cella(r.chi, conto, intera, 300, mia || !segni ? vieta(r.chi) : nominaPasto(r.chi) || ciboStrano(r.chi) || segni.nominaChi(r.chi) || segni.racconta(r.chi)));
    metti(o, "dove", cella(r.dove, conto, intera, 300, vieta(r.dove) || !!segni && !mia && (segni.racconta(r.dove, true) || segni.doveUguale(r) || (nominaPasto(piega(String(r.appunto ?? "")).replace(RISPETTO_AL_PASTO, " ")) || ciboStrano(r.appunto)) && !piega(String(r.dove)).split(" ").every((w) => IN_TEATRO.has(w))))); if (conNote) metti(o, "nota", cella(r.appunto, conto, intera, 300, vieta(r.appunto))); else if (pieno(r.appunto)) conto.n++;
    return o;
  });
}

const COLONNE: [string, RegExp][] = [["n", /^(n|n°|nº|n\.|num|numero|#)$/], ["titolo", /^(titolo|brano|title|song)$/], ["chi", /^(chi|chi canta|canta|cantante|cantanti|voce|voci|solista|solisti|who|singer)$/], ["nota", /^(note|nota|notes)$/]];
/** Come ARGOMENTO, ma senza le parole che stanno anche nei titoli dei brani («Chiave», «Privato»). */
const TOLTI = /\b(allerg|intoller|celiac|diet[ae]\b|compens|cachet|ingagg|pagament|rimbors|iban|targ(a|he)\b|password|paga\b|paghe\b)/i;
const NUMERO = /^\d{1,3}[a-z]?\.?$/i;
/** Una riga sciolta fatta di un nome e una cifra («Ugo 80», «3. Ugo 1500») è più spesso un compenso che un brano. */
const NOME_E_CIFRA = (x: string) => { const m = /^(?:\d{1,3}[.)]\s*)?(?:\p{Lu}[\p{L}'’]*\s+){1,3}(\d{2,4})$/u.exec(x); return !!m && !/^(19\d|20[0-3])[1-9]$/.test(m[1]); };
/** Scaletta: numero, titolo e note tecniche; chi canta solo con «Nomi». Una colonna che non si conosce non esce, e si conta. */
export function scalettaPerCollaboratore(testo: string, nomi: boolean, chiedi: string, conto: Conto, conNote = false, conPasti = true, segni?: Segnati | null): Rec[] {
  const vieta = (x: unknown) => !conPasti && (pastoConOra(x) || !!segni && (nominaPasto(x) || ciboStrano(x) || segni.nomina(x) || segni.racconta(x))) || !nomi && nominaPersona(x);
  const righe = testo.split("\n").map((r) => r.trim()).filter(Boolean), out: Rec[] = [];
  let col: (string | null)[] = ["n", "titolo", "chi", "nota"], vista = false, ignota = false, aperta = false, iniziata = false, sotto = false;
  righe.forEach((riga, i) => {
    const c = celleDi(riga);
    if (c && SEPARATORE(c)) return;
    const dopo = c && righe[i + 1] ? celleDi(righe[i + 1]) : null;
    const colonne = c ? c.map((x) => COLONNE.find(([, re]) => re.test(x.toLowerCase()))?.[0] ?? null) : [];
    // intestazione: la riga prima dei trattini, oppure una riga fatta solo di nomi di colonna (testo scritto a mano, senza trattini)
    if (c && (dopo && SEPARATORE(dopo) && dopo.some((x) => x) && !NUMERO.test(c[0]) || c.filter(pieno).length > 1 && c.every((x, j) => !pieno(x) || colonne[j]))) {
      if (iniziata && !colonne.some((x) => x)) { conto.n += c.filter(pieno).length; out.push({ titolo: chiedi, nascosta: true }); }   // trattini a metà tabella: la riga sopra non è un'intestazione, e non sparisce
      col = colonne; vista = iniziata = true; ignota = aperta = false; return;
    }
    if (!c && conBarra(riga)) aperta = true;
    if (!c && aperta) { conto.n++; out.push({ titolo: chiedi, nascosta: true }); return; }
    if (c && (testata(c) || COLONNE[0][1].test(c[0].toLowerCase()) || !iniziata && pieno(c[0]) && !NUMERO.test(c[0]))) { ignota = true; vista = false; }   // nomi di colonna che non si conoscono: in cima o a metà, da qui in giù non si sa che cosa c'è nelle celle
    if (c) iniziata = true;
    // celle in più o in meno, o una tabella senza intestazione che non comincia dal numero (o, con «Nomi» spento, con più di un testo: quale è il titolo?): non si sa che cosa c'è in ogni cella
    if (c && (c.length !== col.length || !vista && (ignota || pieno(c[0]) && !NUMERO.test(c[0]) || !nomi && c.filter((x) => pieno(x) && !NUMERO.test(x)).length > 1))) { aperta = c.length !== col.length; conto.n += c.filter(pieno).length; out.push({ titolo: chiedi, nascosta: true }); return; }
    if (c) aperta = false;
    const v: Record<string, string> = {};
    if (c) c.forEach((x, j) => { const k = col[j] ?? null; if (k && !v[k]) v[k] = x; else if (pieno(x)) conto.n++; });
    else v.titolo = riga.replace(/^[-*•]\s+/, "").replace(/^#{1,6}\s+/, "");
    /* una pausa per il pasto, senza numero: con «Pasti» spento non esce. Un brano col suo numero, o un titolo che dice altro, resta sempre */
    if (!conPasti && !pieno(v.n) && SOLO_PASTO.test(piega(v.titolo ?? ""))) { conto.n++; return; }
    const o: Rec = {};
    if (v.n && NUMERO.test(v.n)) o.n = v.n.replace(/\.$/, ""); else if (pieno(v.n)) conto.n++;
    if (o.n) sotto = false;
    const t = sotto || !c && NOME_E_CIFRA(v.titolo.trim()) || !conPasti && (pastoConOra(v.titolo) || suoConOra(segni, v.titolo) || !!segni && (segni.racconta(v.titolo.replace(/^\s*\d{1,3}[.)]\s/, ""), false, pieno(v.n) || /^\s*\d/.test(v.titolo)) || !pieno(v.n) && !/^\s*\d/.test(v.titolo) && (nominaPasto(v.titolo) || segni.nomina(v.titolo)))) ? null : pulito(v.titolo, 200, { titolo: true });
    if (!o.n && TOLTI.test(v.titolo ?? "")) sotto = true;   // «Compensi», e sotto «Ugo 80»: coperte fino al prossimo numero
    if (sotto) { conto.n += [nomi ? v.chi : "", conNote ? v.nota : ""].filter(pieno).length; v.chi = v.nota = ""; }
    if (t !== null) o.titolo = t; else { o.titolo = chiedi; o.nascosta = true; if (pieno(v.titolo)) conto.n++; }
    if (c && !vista) { conto.n += [nomi ? v.chi : "", conNote ? v.nota : ""].filter(pieno).length; v.chi = ""; if (conNote) v.nota = ""; }   // senza intestazione non si sa se è chi canta o una nota
    if (nomi) metti(o, "chi", cella(v.chi, conto, "", 300, vieta(v.chi)));
    /* le note escono solo se il titolare le ha accese e `cnd_dati` le ha riscritte senza la fonte e senza il commento del titolare */
    if (conNote) metti(o, "nota", cella(v.nota, conto, v.titolo ?? "", 300, vieta(v.nota))); else if (pieno(v.nota)) conto.n++;
    out.push(o);
  });
  return out;
}

/** Le etichette che si conoscono. Le altre possono essere una persona: «Ugo: Visibile al titolare» fra i pasti direbbe già qualcosa di Ugo. */
const PAROLE_VOCE = new Set(("colazione,pranzo,cena,pasti,pasto,catering,buffet,rinfresco,merenda,acqua,bar,ristorante,orario,orari,ora,ore,dove,luogo,indirizzo,ingresso,accesso,accessi,arrivo,arrivi,partenza,scarico,carico,materiale," +
  "materiali,merci,zona,auto,parcheggio,parcheggi,ztl,permessi,permesso,camerini,camerino,corrente,palco,teatro,service,hotel,albergo,check,in,out,pernottamento,viaggio,trasporto,trasporti,mezzi,furgone,furgoni," +
  "montacarichi,bagno,bagni,pioggia,autostrada,riscaldamento,facchini,transenne,navetta,leggii,strumenti,allergie,diete,esigenze,alimentari,montaggio,smontaggio,prove,e,del,della,dei,degli,delle,di,al,alla,per,il,la,lo,i,gli,le").split(","));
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
export function vociPerCollaboratore(testo: string, nomi: boolean, chiedi: string, conto: Conto, pasti = false, conPasti = true, righe?: number[], segni?: Segnati | null, fuori?: Segnati | null): Rec[] {
  const dove = { dove: pasti ? "pasti" : CIBO.test(testo) ? "" : "materiali" };
  const out: Rec[] = []; let vuota = false, blocco: { livello: number; rango: number; titolo: boolean; righe: number; dentro: boolean } | null = null, larga = 0, aperta = false;
  let n = -1;   // la riga non vuota, contata come `pianoVoci`
  for (const grezza of testo.split("\n")) {
    let riga = grezza.trim(), tolto = false; if (!riga) { vuota = true; continue; }
    n++;
    /* chi paga il pasto non esce mai, la cena sì: come nei fogli dell'app, ma se nel resto c'è un numero senza spiegazione la riga resta intera, e quindi nascosta */
    if (pasti) { const senza = senzaChiOffre(riga); if (senza !== riga && !fogliNumeroVago(senza)) { riga = senza; tolto = true; } }
    if (pasti && !/\bpaga(?:no)?\s+(?:tutto|lui|lei|loro|noi|io)\s*$/i.test(riga)) { const senza = fogliSenzaPaga(riga) as string; if (senza !== riga && !fogliNumeroVago(senza)) { riga = senza; tolto = true; } }
    const celle = celleDi(riga);
    if (celle && SEPARATORE(celle)) continue;
    if (celle) { larga ||= celle.length; aperta = celle.length !== larga; } else if (conBarra(riga)) aperta = true;
    if (celle ? aperta : conBarra(riga) || aperta) { conto.n++; if (segni) continue; righe?.push(n); out.push({ testo: chiedi, nascosta: true }); vuota = false; continue; }
    const punto = /^[-*•]\s+/.test(riga), rango = /^#{1,6}(?=\s)/.exec(riga)?.[0].length ?? 0, livello = /^\s*/.exec(grezza)![0].replace(/\t/g, "    ").length * 2 + (punto ? 1 : 0);
    const t = (celle ? celle.filter(Boolean).join(" · ") : riga).replace(/^[-*•]\s+/, "").replace(/^#{1,6}\s+/, "");
    const m = celle ? null : /^\**([^:|]{1,60}?)\**:\**(?:\s+(.*))?$/.exec(t), titolo = !celle && !m && (rango > 0 || /^\*\*[^*]+\*\*$/.test(t));
    const et = m ? m[1].trim() : titolo ? t.replace(/\*/g, "").trim() : "", corpo = m ? (m[2] ?? "").trim() : titolo ? "" : t;
    const nota = !!et && voceNota(et), argomento = ARGOMENTO.test(et || (t.length <= 40 ? t : ""));
    /* «Pasti» spento: la voce di un pasto non compare; altrove un pasto con la sua ora copre il testo */
    /* «solo dove è segnato»: nei Pasti esce solo il pasto segnato, e il suo testo non racconta altri pasti; altrove un nome della parte Pasti è un pasto */
    const altrui = !!segni && !segni.voce(riga, n) || !!fuori && fuori.pasto(riga);
    const cibo = !conPasti && eUnPasto(et || t), vieta = !conPasti && pastoConOra(t) || !nomi && nominaPersona(t) || !!segni && segni.altro(corpo, nomePasto(et)) || !!fuori && (ciboStrano(riga) || forseUnPasto(et, corpo, riga) || fuori.nomina(riga) || fuori.racconta(riga, true) || nominaPasto(t));
    const ok = !argomento && !cibo && pulito(t.replace(/(\d): /, "$1 - "), 500, dove) !== null && (!et || pulito(et, 60, dove) !== null) && (!corpo || pulito(corpo, 500, dove) !== null);
    if (blocco) {
      const fuori: boolean = !ok || !nota || soloGruppo(et) ? false : rango > 0 ? !blocco.rango || rango <= blocco.rango : blocco.rango > 0 ? false
        : livello <= blocco.livello && (!blocco.titolo || blocco.righe > 0 && (blocco.dentro || vuota && !punto));
      if (fuori) blocco = null; else { blocco.righe++; if (livello > blocco.livello) blocco.dentro = true; }
    }
    /* Una riga riservata apre un blocco. Dentro uno già aperto lo rinnova solo un altro titolo riservato, allo stesso livello o più in fuori, e senza abbassare il rango:
       «Allergie … Compensi … Furgone: trecento» ricomincia da «Compensi». «Orario da confermare» invece non annuncia niente: basta la voce conosciuta dopo. */
    const attesa = !ok && !argomento && !cibo && !ARGOMENTO.test(t) && pulito(t.replace(DA_CHIARIRE, " ").replace(ORA_IN_DUBBIO, " ").replace(PROVVISORIA, " "), 500, dove) !== null, apre = !attesa && (!(m && corpo) || (argomento || cibo) && RIMANDO.test(corpo));
    if (!ok && (!cibo || titolo || !!m && (!corpo || RIMANDO.test(corpo))) && (!blocco || apre && (argomento || !!et || !blocco.titolo || blocco.dentro) && livello <= blocco.livello && (!blocco.rango || rango > 0 && rango <= blocco.rango))) blocco = { livello, rango, titolo: apre, righe: 0, dentro: false };
    vuota = false;
    if (cibo || altrui) { conto.n++; continue; }
    const elenco = soloNomi(corpo);
    const persona = !nomi && (et ? !nota || !!corpo && (soloGruppo(et) || elenco.si && !eLuogo(et, elenco.n) && !LOCALE.test(corpo)) : !!celle || !PAROLE_VOCE.has(parole(t)[0] ?? "") || (parole(t)[0] ?? "").length < 4 || /\s["'«(]?[A-ZÀ-Ý]/.test(t));
    if (ok && !blocco && !persona && !vieta) { if (tolto) conto.n++; const o: Rec = { testo: corpo ? pulito(corpo, 500, dove)! : "" }; if (et) o.etichetta = pulito(et, 60, dove)!; righe?.push(n); out.push(o); continue; }
    conto.n++;
    const parte = segni && ok && !blocco && !persona && et && !(!conPasti && pastoConOra(t)) && !(!nomi && nominaPersona(t)) ? segni.parte(corpo, nomePasto(et)) : "";
    if (parte) { righe?.push(n); out.push({ testo: pulito(parte, 500, dove)! + " · " + chiedi, etichetta: pulito(et, 60, dove)! }); continue; }
    const o: Rec = { testo: chiedi, nascosta: true }; if (nota) o.etichetta = et;
    righe?.push(n); out.push(o);
  }
  return out;
}

/** Le scritte del palco che dicono l'ora di un pasto si tolgono prima di disegnare, quando «Pasti» è spento. */
function statoSenzaPasti(stato: Rec, segni: Segnati | null): Rec {
  const via = (o: Rec, chiavi: string[]) => { const r = { ...o }; for (const k of chiavi) if (pastoConOra(r[k]) || suoConOra(segni, r[k]) || !!segni && mangiaUnGruppo(r[k]) || !!segni && /[a-z]{2}|:/i.test(String(r[k])) && segni.racconta(r[k])) delete r[k]; return r; };
  const items = (Array.isArray(stato.items) ? stato.items : []).filter(eRec).map((it) => {
    const r = via(it, ["label", "label2", "abbr", "persona", "perChi", "rfChi"]);
    if (eRec(r.cust)) { const c = via(r.cust, ["nome"]); if (Array.isArray(c.shapes)) c.shapes = c.shapes.filter(eRec).map((f) => via(f, ["s"])); r.cust = c; }
    return r;
  });
  const testa = { ...stato }; for (const k of ["titolo", "variante"]) if (pastoConOrario(testa[k]) || suoConOrario(segni, testa[k])) delete testa[k];
  return { ...testa, items, zones: Array.isArray(stato.zones) ? stato.zones.filter(eRec).map((z) => via(z, ["label"])) : stato.zones };
}

// ───────── la risposta
export type DatiGrezzi = { pasti_accesi?: unknown; pasti_solo?: unknown; pasti_segnati?: unknown; titolare?: { nome?: unknown; email?: unknown }; titolo?: unknown; livello?: unknown; parti?: unknown; ancora?: unknown; ancora_gruppo?: unknown; documento?: unknown; eventi?: unknown; planimetria?: unknown; sezioni?: unknown; scaletta_note?: unknown; visto?: unknown };

/** Titolo, data, ora e luogo. Una regola sola: la stessa per la pagina, per la prova, per l'invito ancora da accettare e per «Condivisi con me». */
function eventoPerCollaboratore(titolo: unknown, ev: Rec, conPasti: boolean, segni: Segnati | null = null, solo = !!segni): Rec {
  /* «solo dove è segnato»: nel titolo sta solo l'ora del concerto. «Grigliata ore 14:00» può essere un pasto, e nell'elenco dei concerti la scheda non c'è */
  const altraOra = solo && (mangiaUnGruppo(titolo) || oreIn(String(titolo ?? "")).some((l) => !l.includes(String(ev.ora))));
  const vieta = (x: unknown) => !conPasti && (pastoConOrario(x) || suoConOrario(segni, x));
  const evento: Rec = { titolo: (altraOra || vieta(titolo) ? null : pulito(titolo, 120, { titolo: true })) ?? "Concerto" };
  if (ev.data_da_chiarire === true) evento.data_da_chiarire = true; else if (typeof ev.data === "string" && dataIsoValida(ev.data)) evento.data = ev.data;
  if (ev.ora_da_chiarire === true) evento.ora_da_chiarire = true; else if (typeof ev.ora === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(ev.ora)) evento.ora = ev.ora;
  if (!vieta(ev.luogo)) metti(evento, "luogo", pulito(ev.luogo, 120) ?? undefined);
  return evento;
}
/** I titoli e i luoghi di inviti e concerti, da `cnd_miei_per`: al browser il database non li dà. */
export function titoliPerCollaboratore(d: unknown): Rec {
  const voci = (x: unknown) => (Array.isArray(x) ? x : []).filter(eRec).filter((v) => typeof v.id === "string").map((v) => { const e = eventoPerCollaboratore(v.titolo, v, Array.isArray(v.parti) && v.parti.includes("pasti") && v.pasti_solo !== true, null, v.pasti_solo === true), o: Rec = { id: v.id, titolo: e.titolo }; metti(o, "luogo", e.luogo); return o; });
  return eRec(d) ? { inviti: voci(d.inviti), concerti: voci(d.concerti) } : { inviti: [], concerti: [] };
}

/** Da `cnd_dati` alla risposta di `condiviso-leggi`. Una parte spenta non compare, nemmeno vuota. `conNascoste` solo quando il titolare prova un invito. */
/** `righe`: per chi deve risalire al testo (le proposte), da quale riga non vuota viene ogni uscita di orari e pasti. Non esce mai nella risposta. */
export type RigheOrigine = { orari: number[]; pasti: number[] };
export function rispostaCollaboratore(d: DatiGrezzi, segno: string, conNascoste = false, righe?: RigheOrigine): Rec {
  const parti = new Set((Array.isArray(d.parti) ? d.parti : []).filter((x): x is string => typeof x === "string")), nomi = parti.has("nomi"), pasti = parti.has("pasti");
  const email = typeof d.titolare?.email === "string" ? d.titolare.email : "", nome = typeof d.titolare?.nome === "string" && d.titolare.nome.trim() ? d.titolare.nome.trim().slice(0, 80) : email;
  const chiedi = "Visibile al titolare", nascoste: Record<string, number> = {};
  const scelta = sceltaVersioneCollaboratore(d.documento, typeof d.ancora === "string" ? d.ancora : null, typeof d.ancora_gruppo === "string" ? d.ancora_gruppo : null);
  const ev = scelta && eRec(d.eventi) && eRec(d.eventi[scelta.id ?? ""]) ? d.eventi[scelta.id ?? ""] as Rec : {};
  /* «Solo dove è segnato»: fuori dalla parte Pasti e dalle righe segnate degli orari, tutto è come con Pasti spento */
  const sez = eRec(d.sezioni) ? d.sezioni : {}, testo = (k: string) => typeof sez[k] === "string" ? sez[k] as string : "";
  const segni = pasti && d.pasti_solo === true ? segnati(d, ev.data, testo("convocazioni"), testo("pasti"), testo("logistica"), [ev.luogo, nominaPasto(d.titolo) ? "" : d.titolo].filter((x) => typeof x === "string").join(" "), String(ev.ora ?? "")) : null, aperti = pasti && !segni;
  const evento = eventoPerCollaboratore(d.titolo, ev, aperti, segni);
  const r: Rec = { segno, titolare: { nome, email }, livello: d.livello === "propone" ? "propone" : "guarda", parti: ["palco", "orari", "scaletta", "nomi", "note", "pasti", "logistica"].filter((p) => parti.has(p)), evento };
  if (parti.has("palco")) {
    if (!scelta) r.palco = { assente: true };   // l'alternativa condivisa non c'è più: «sta sistemando il palco»
    else {
      r.palco = { nome: (!aperti && (pastoConOrario(scelta.nome) || suoConOrario(segni, scelta.nome)) ? null : nomeVersione(scelta.nome, 80, nomi)) ?? (scelta.numero ? "Versione " + scelta.numero : ""), numero: scelta.numero, stato: palcoPerCollaboratore(aperti ? scelta.stato : statoSenzaPasti(scelta.stato, segni), nomi) };
      const img = planimetriaPerCollaboratore(d.planimetria, d.documento, scelta); if (img) r.planimetria = img;
    }
  }
  const parte = (p: string, f: (c: Conto) => Rec[]) => { if (!parti.has(p)) return; const c = new Conto(); r[p] = f(c); if (c.n) nascoste[p] = c.n; };
  parte("orari", (c) => orariPerCollaboratore(testo("convocazioni"), nomi, chiedi, c, parti.has("note"), aperti, righe?.orari, segni));
  parte("scaletta", (c) => scalettaPerCollaboratore(testo("scaletta"), nomi, chiedi, c, parti.has("note") && d.scaletta_note === true, aperti, segni));
  parte("pasti", (c) => vociPerCollaboratore(testo("pasti"), nomi, chiedi, c, true, true, righe?.pasti, segni));
  /* la stessa frase per chi non ne vede perché non ce ne sono e per chi ha «dove è segnato»: dirlo solo al secondo li rivelerebbe */
  if (pasti && d.pasti_accesi === true && !(r.pasti as Rec[]).length) r.pasti_vuoto = true;
  parte("logistica", (c) => vociPerCollaboratore(testo("logistica"), nomi, chiedi, c, false, aperti, undefined, null, segni));
  if (conNascoste) { r.nascoste = nascoste; r.visto = typeof d.visto === "string" && /^[0-9a-f]{64}$/.test(d.visto) ? d.visto : ""; }   // al titolare: l'impronta di ciò che ha guardato. L'invito parte solo se è ancora quella
  return r;
}

/** Segnatempo opaco: quello del database (che cambia con progetto, scheda e invito) mescolato con la versione del filtro. */
export async function segnoOpaco(delDatabase: string, come: string | null): Promise<string> {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`cnd|${FILTRO_VERSIONE}|${come ?? ""}|${delDatabase}`));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
