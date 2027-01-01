// supabase/functions/_shared/proposte.ts
//
// Proposte dei collaboratori su orari e pasti (31/12/2026). Funzioni pure.
//
// Due viste dello stesso testo, mai mescolate:
//   · quella del COLLABORATORE (la stessa di `app-leggi`: filtrata). Ciò che gli si risponde dipende solo da questa;
//   · quella del PROPRIETARIO, per sapere quale riga sua è: ci si arriva dal numero di riga, che il collaboratore non manda e non riceve.
// Il gesto è quello dell'app (`app-scrittura.ts`): qui non c'è una seconda regola per scrivere un orario o un pasto.
import { concertoCondiviso, concertoMio, type Dove } from "./app-lettura.ts";
import { rispostaCollaboratore } from "./condivisi.ts";
import { leggiRichiesta, type Piano, preparaGesto, type Richiesta, type Scheda } from "./app-scrittura.ts";

type Rec = Record<string, unknown>;
const eRec = (x: unknown): x is Rec => typeof x === "object" && x !== null && !Array.isArray(x);

export type Voce = Extract<Richiesta, { gesto: "ora" | "pasto" }>;
export const MAX_VOCI = 20, MAX_MESSAGGIO = 300;
const K_ORA = ["titolo", "ora", "quando", "dettaglio", "nota"], K_PASTO = ["nome", "ora", "persone", "fornitore", "testo"];
const chiavi = (pasto: boolean) => pasto ? K_PASTO : K_ORA;
const scegli = (r: Rec, k: string[]): Rec => Object.fromEntries(k.flatMap((x) => r[x] === undefined ? [] : [[x, r[x]]]));
const uguali = (a: Rec, b: Rec, k: string[]) => k.every((x) => (a[x] ?? null) === (b[x] ?? null));
/**
 * Un testo scritto dal collaboratore che arriva al proprietario (e «chi se ne occupa» finisce nella scheda): niente a capo né caratteri invisibili o che girano la
 * riga (l'unione fra due emoji sì), niente segni di ciò che è coperto, niente telefoni. Orari, fasce, date ed elenchi («brani 3, 7, 12») si possono scrivere:
 * si tolgono solo quando non sono attaccati ad altre cifre, così un numero spezzato coi punti non passa per un orario.
 */
const ORARIO = String.raw`(?:[01]?\d|2[0-3])[:.][0-5]\d`, GIORNO = String.raw`(?:(?:0?[1-9]|[12]\d|3[01])[\/.\-](?:0?[1-9]|1[0-2])(?:[\/.\-](?:20)?\d\d)?|20\d\d-(?:0\d|1[0-2])-(?:[0-2]\d|3[01]))`;
/* più orari e date di fila («31/12 17:30», «17:30/18:30», «30-31/12») sono un pezzo solo */
const QUANDO = `(?:${ORARIO}|(?:(?:0?[1-9]|[12]\\d|3[01])\\s?-\\s?)?${GIORNO})`;
const DA_TOGLIERE = new RegExp(String.raw`(?<!\p{N}[\s.:\-\/_]?)${QUANDO}(?:(?:\s?[-–\/]\s?|\s)${QUANDO})*(?![\s.:\-\/_]?\p{N})`, "gu");
function pulito(x: string): boolean {
  const e = x.replace(/(?<=\p{Extended_Pictographic}[\uFE0F\p{Emoji_Modifier}]{0,2})\u200D(?=\p{Extended_Pictographic})/gu, "");
  const n = e.normalize("NFKC").replace(/\s+/g, " ");
  if (/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}•]/u.test(e) || n.includes("•")) return false;
  const senza = n.replace(DA_TOGLIERE, " x ").replaceAll(", ", " x ");
  return !/\p{N}(?:[^\p{L}\p{N}]{0,4}\p{N}){6,}/u.test(senza);
}

/** `{concerto, messaggio?, voci}` → null se è fatta male, "testo" se un testo scritto a mano non è ammesso. Le voci sono i gesti «ora» e «pasto» dell'app, controllati dalla stessa funzione. */
export function leggiInvio(x: unknown): { concerto: string; messaggio: string; voci: Voce[] } | "testo" | null {
  if (!eRec(x) || !Array.isArray(x.voci) || !x.voci.length || x.voci.length > MAX_VOCI) return null;
  const messaggio = x.messaggio === undefined ? "" : typeof x.messaggio === "string" ? x.messaggio.trim() : null;
  if (messaggio === null || messaggio.length > MAX_MESSAGGIO) return null;
  if (!pulito(messaggio)) return "testo";
  const voci: Voce[] = [];
  for (const v of x.voci) {
    if (!eRec(v) || v.gesto !== "ora" && v.gesto !== "pasto") return null;
    const q = leggiRichiesta({ ...v, concerto: x.concerto });
    if (!q || q.gesto !== "ora" && q.gesto !== "pasto") return null;
    if (q.gesto === "pasto" && q.fornitore !== undefined && !pulito(q.fornitore)) return "testo";
    voci.push(q);
  }
  return { concerto: voci[0].concerto, messaggio, voci };
}

export type Vista = { vista: { orari: Rec[]; pasti: Rec[] }; dove: Dove; giorno: string };

/** Ciò che il collaboratore ha davanti, con `dove` sulle righe del testo vero. null = il concerto non ha un giorno che lui veda. */
export function vistaCollaboratore(id: string, dati: Rec): Vista | null {
  const righe = { orari: [] as number[], pasti: [] as number[] }, dove: Dove = new Map();
  const v = concertoCondiviso(rispostaCollaboratore(dati as Parameters<typeof rispostaCollaboratore>[0], "", false, righe), id, "", dove, righe);
  return v ? { vista: v as Vista["vista"], dove, giorno: String(v.giorno) } : null;
}
/**
 * Le righe che il collaboratore può proporre di cambiare, per la pagina del sito: codice, valori di adesso (`prima`) e posto nell'elenco che ha già davanti
 * (`orari[i]`, `pasti[i]` di `condiviso-leggi`). Si parte dalla sua vista filtrata e da nient'altro: niente numeri di riga del proprietario, niente righe coperte.
 */
export function righeProponibili(id: string, dati: Rec): Rec[] {
  const r = rispostaCollaboratore(dati as Parameters<typeof rispostaCollaboratore>[0], "", false) as Rec, dove: Dove = new Map();
  const v = concertoCondiviso(r, id, "", dove) as Vista["vista"] | null;
  if (!v) return [];
  const voci = (Array.isArray(r.pasti) ? r.pasti : []) as Rec[], piene = voci.flatMap((x, i) => `${x.etichetta ?? ""}${x.testo ?? ""}`.trim() ? [i] : []);
  const di = (righe: Rec[], pasto: boolean) => righe.flatMap((x) => {
    const p = dove.get(String(x.id));
    if (!p || x.coperta || (p.sez === "pasti") !== pasto) return [];
    const i = pasto ? piene[p.n] : p.n - 2;
    return i === undefined ? [] : [{ riga: x.id, sez: pasto ? "pasti" : "orari", i, prima: scegli(x, chiavi(pasto)) }];
  });
  return [...di(v.orari, false), ...di(v.pasti, true)];
}
/** Orari e pasti come li vede il proprietario, dal testo delle due sezioni. */
export function vistaTitolare(id: string, giorno: string, sezioni: Rec): Vista {
  const dove: Dove = new Map();
  const v = concertoMio({ id, evento: { data: giorno }, sezioni }, "", giorno, false, dove);
  return { vista: v as Vista["vista"], dove, giorno };
}

/** La riga del proprietario che sta in quel punto del testo: per un pasto la voce dei pasti, altrimenti quella degli orari. */
function rigaTitolare(t: Vista, posto: { sez: string; n: number }, pasto: boolean): Rec | null {
  const qui = [...t.dove].filter(([, p]) => p.sez === posto.sez && p.n === posto.n).map(([k]) => k);
  return (pasto ? t.vista.pasti : t.vista.orari).find((r) => qui.includes(String(r.id))) ?? null;
}

export type Tradotta =
  | { esito: "gia_cosi" | "riga_sparita" }
  | { esito: "cambiato"; adesso: Rec }
  | { esito: "manda"; voce: Rec };

/** Il testo di un pasto senza il pezzo sulle persone e su chi se ne occupa. Gli stessi modi di dirlo che legge `app-lettura.ts`. */
const restoDelTesto = (x: unknown) => String(x ?? "").replace(/(?<=^|[\s,])\d{1,3}\s+(?:persone|pax|coperti|people)\b/gi, "").replace(/\b(?:se ne occupa(?:no)?|(?:la|lo|li) (?:fornisce|porta|prepara)) [^,;·]+/gi, "").replace(/[\s,;·]+/g, " ").trim();
/** Una voce del collaboratore → che cosa rispondergli, o che cosa registrare. Le prime tre risposte guardano solo la sua vista. */
export function traduci(q: Voce, sua: Vista, suo: Vista): Tradotta {
  const pasto = q.gesto === "pasto" || q.pasto;
  const mia = (pasto ? sua.vista.pasti : sua.vista.orari).find((r) => r.id === q.riga), posto = sua.dove.get(q.riga);
  if (!mia || !posto || mia.coperta) return { esito: "riga_sparita" };
  const k = chiavi(pasto), adesso = scegli(mia, k);
  const voluto: Rec = q.gesto === "pasto" ? { ora: q.ora, persone: q.persone, fornitore: q.fornitore } : { ora: q.ora };
  const campi = Object.keys(voluto).filter((c) => voluto[c] !== undefined && adesso[c] !== voluto[c]);
  /* le persone e chi se ne occupa stanno scritti nel testo: una sua modifica già entrata cambia quel pezzo, ma il resto (il posto) dev'essere lo stesso */
  const stessoResto = (voluto.persone ?? voluto.fornitore) !== undefined && restoDelTesto(q.prima.testo) === restoDelTesto(adesso.testo);
  /* «era già così» solo se è ancora la riga che aveva davanti: un'omonima messa sopra prende il suo codice, e può avere proprio l'ora chiesta */
  if (!campi.length) return uguali(q.prima, adesso, k.filter((c) => voluto[c] === undefined && !(c === "testo" && stessoResto))) && omonime(sua, pasto, mia).length < 2 ? { esito: "gia_cosi" } : { esito: "cambiato", adesso };
  if (!uguali(q.prima, adesso, k)) return { esito: "cambiato", adesso };
  const sola = Object.fromEntries(campi.map((c) => [c, voluto[c]]));
  const sua_ = rigaTitolare(suo, posto, pasto), base = sua_ ? scegli(sua_, [...k, "giorno"]) : null;
  return {
    esito: "manda",
    voce: {
      gesto: { gesto: q.gesto, pasto, ...sola }, campi, parti: pasto ? ["pasti"] : mia.tipo === "pasto" ? ["orari", "pasti"] : ["orari"],
      nome: String(mia.titolo ?? mia.nome ?? ""), prima: adesso, voluto: sola,
      riga_titolare: sua_ ? String(sua_.id) : null, base: base ? { ...base, omonime: omonime(suo, pasto, base).length } : null, giorno: sua.giorno,
    },
  };
}

/** le righe con quel nome in quel giorno (il giorno è scritto solo se non è quello del concerto) */
function omonime(t: Vista, pasto: boolean, base: Rec): Rec[] {
  const nome = pasto ? "nome" : "titolo";
  return (pasto ? t.vista.pasti : t.vista.orari).filter((r) => r[nome] === base[nome] && (r.giorno ?? null) === (base.giorno ?? null));
}

/**
 * La riga di allora, fra quelle di adesso. Si va per contenuto, mai per posizione (i codici dipendono da titolo e posizione) e mai a caso:
 *   · identica → è lei;  · era l'unica con quel nome in quel giorno e lo è ancora → è lei, ritoccata;
 *   · altrimenti, se fra le omonime una sola è a quell'ora → forse è lei (`dubbia`: si chiede conferma);  · altrimenti niente.
 */
function ritrova(t: Vista, pasto: boolean, base: Rec, codice: string): { riga: Rec; dubbia: boolean } | null {
  const tutte = omonime(t, pasto, base), identiche = tutte.filter((r) => uguali(r, base, [...chiavi(pasto), "giorno"]));
  if (identiche.length) {
    const riga = identiche.length === 1 ? identiche[0] : identiche.find((r) => r.id === codice);
    return riga ? { riga, dubbia: false } : null;
  }
  if (tutte.length === 1 && base.omonime === 1) return { riga: tutte[0], dubbia: false };
  const aQuellOra = tutte.filter((r) => uguali(r, base, ["ora", "quando"]));
  return aQuellOra.length === 1 ? { riga: aQuellOra[0], dubbia: true } : null;
}

export type Proposta = { concerto: string; gesto: Rec; campi: string[]; voluto: Rec; base: Rec | null; riga_titolare: string | null; giorno: string };
export type Decisione =
  | { tipo: "risposta"; stato: number; corpo: Rec }
  | { tipo: "gia" }
  | { tipo: "scrivi"; piano: Extract<Piano, { tipo: "scrivi" }> };

/**
 * «Accetta»: dalla proposta e dalla scheda di adesso a che cosa scrivere. Se è cambiato ciò che la proposta tocca, oppure l'ora o il giorno della riga (che dicono
 * QUALE prova o quale cena è), si ferma e dice com'è adesso; scrive solo se il proprietario rimanda quella stessa riga in `confermo`. Luogo, chi e note non contano.
 */
export function decidiAccetta(p: Proposta, scheda: Scheda, confermo?: Rec): Decisione {
  const no = (stato: number, corpo: Rec): Decisione => ({ tipo: "risposta", stato, corpo });
  if (!p.base || !p.riga_titolare) return no(422, { error: "sul_sito" });
  const pasto = p.gesto.pasto === true, k = [...chiavi(pasto), "giorno"];
  const t = vistaTitolare(p.concerto, p.giorno, Object.fromEntries(scheda.sezioni.map((z) => [z.sezione, z.testo])));
  const trovata = ritrova(t, pasto, p.base, p.riga_titolare);
  if (!trovata) return no(409, { error: "riga_sparita" });
  const { riga, dubbia } = trovata, adesso = scegli(riga, k);
  if (p.campi.every((c) => adesso[c] === p.voluto[c])) return { tipo: "gia" };
  const guardati = [...new Set([...p.campi, "ora", "quando", "giorno"])];
  if ((dubbia || !uguali(adesso, p.base, guardati)) && !(confermo && uguali(confermo, adesso, k))) return no(409, { error: "cambiata", adesso });
  const q = { concerto: p.concerto, gesto: p.gesto.gesto, riga: String(riga.id), pasto, ora: p.voluto.ora, persone: p.voluto.persone, fornitore: p.voluto.fornitore, prima: adesso } as Voce;
  const piano = preparaGesto(q, t.vista, t.dove, scheda);
  if (piano.tipo === "scrivi") return { tipo: "scrivi", piano };
  return piano.corpo.esito === "gia_cosi" ? { tipo: "gia" } : no(piano.stato, piano.corpo);
}
