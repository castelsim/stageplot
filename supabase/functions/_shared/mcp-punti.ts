// supabase/functions/_shared/mcp-punti.ts
//
// L9a (25/12/2026): il controllo «cosa manca per sabato?» dello strumento `controlla_evento`. PURO: ingresso = i dati della RPC `ce_dati_per` (scheda oscurata + scena attiva + riassunto del palco) e «oggi»;
// uscita = per ogni punto fondamentale un esito (ok · manca · da_chiarire · n_a) con la RIGA della scheda come prova, l'urgenza e la domanda pronta. Nessuna rete, nessun orologio, nessuna scrittura.
// Il modello presenta e giudica; l'esito lo decide questo file, che legge solo PAROLE (mai un'istruzione: ogni testo dell'utente esce soltanto dentro `dati_utente`).
// Progetto: analisi/2026-12-21_MCP/L9_PROGETTO.md § 3-4. Le tabelle dichiarate in testa (forme, punti, soglie) hanno un id per ogni voce e un test per ciascuna.
import definizione from "./scheda-sezioni.json" with { type: "json" };
import domandeApp from "./piano-voci.json" with { type: "json" };
import type { Controllo } from "./mcp-controlli.ts";
import { celleTabella, giornoSettimana, sommaGiorni, traGiorni } from "./mcp-eventi.ts";
import { pulisciTesto } from "./mcp-documento.ts";

export type Esito = "ok" | "manca" | "da_chiarire" | "n_a";
export type Urgenza = "scaduta" | "scade" | "ora" | "presto" | "dopo";
export type Ruolo = "produzione" | "organizzatore" | "teatro" | "service" | "direttore" | "utente";

// ───────────────────────────────────────────── tabelle dichiarate
/** la conferma negata, anche con parole in mezzo: «non ha confermato», «non è stato confermato», «non le ha ancora confermate», «non l'ha confermato» (testo piegato: «è» → «e») */
const NEGAZIONE = "\\b(?:non|mai|nessuno)(?:\\s*,[^,.;|]{1,30},)?\\s+(?:(?:l['’]\\s*)?(?:ha|hai|hanno|avete|aveva|avevano|e['’]?|era|erano|abbiamo|ho|ci|ce|mi|me|te|se|vi|ve|ancora|mai|piu|stat[oaie]|tutt[oaie]|del tutto|ufficialmente|ne|si|puo|possono|essere|stare|sono(?:\\s*,[^,.;|]{1,30},)?|viene|vengono|verra|verranno|risulta|risultano|le|li|lo|la|sara|saranno)\\s+){0,5}(?:l['’])?";
/** parole che aprono una riga (testo «piegato»: minuscolo, senza accenti; sono espressioni regolari con radice). Un id per voce: ognuna ha il suo test */
export const FORME_APERTE: { id: string; re: string }[] = [
  { id: "A01", re: "\\bda chiarire\\b" }, { id: "A02", re: "\\bda verificare\\b" }, { id: "A03", re: "\\bda confermare\\b" }, { id: "A04", re: "\\bda definire\\b" },
  { id: "A05", re: "\\bda sapere\\b" }, { id: "A06", re: "\\bda decidere\\b" }, { id: "A07", re: "\\bda firmare\\b" }, { id: "A08", re: "\\bda scegliere\\b" },
  { id: "A09", re: "\\bnon arrivat\\w*" }, { id: "A10", re: "\\bnon registrat\\w*" }, { id: "A11", re: "\\bnon trovat\\w*" }, { id: "A12", re: "\\bnon ancora\\b" },
  { id: "A13", re: "\\bnessuna fonte\\b" }, { id: "A14", re: "\\bnessuna conferma\\b" }, { id: "A15", re: "\\bin attesa\\b" }, { id: "A16", re: "\\bdiscord\\w*" },
  { id: "A17", re: "\\btbc\\b" }, { id: "A18", re: "\\bto be confirmed\\b" }, { id: "A19", re: "\\btba\\b" },
  { id: "A20", re: "\\?\\s*(?:\\||$)" },                          // «?» in fondo a una cella
  { id: "A21", re: "\\boppure\\b", } ,                              // vale SOLO nella cella Ora (vedi `statoRiga`)
];
/** parole che chiudono una riga */
export const FORME_CHIUSE: { id: string; re: string }[] = [
  { id: "C01", re: "\\bvale\\b" }, { id: "C02", re: "\\bchius[oai]\\b" }, { id: "C03", re: "\\bdecis\\w*" },
  { id: "C04", re: "(?<!\\bda )(?<!" + NEGAZIONE + ")\\bconfermat\\w*" },
  { id: "C05", re: "\\bognuno per se\\b" }, { id: "C06", re: "\\bsi arrangia\\w*" }, { id: "C07", re: "\\bnon serve\\b" }, { id: "C08", re: "\\bnon lo chiediamo\\b" },
  { id: "C09", re: "\\bn/a\\b" }, { id: "C10", re: "\\bnessun\\b\\s+\\w+" },   // «nessun pasto…» (maschile: «nessuna fonte» è aperta)
];
/** testo «aperto» ma da non contare come tale quando la forma sta in una cella che non è l'Ora (A21) */
const FORMA_SOLO_ORA = "A21";

export type DefPunto = { id: string; nome: string; sezioni: string[]; parole: string[]; serve_a: number; a: Ruolo; domanda: string };
/** i punti fondamentali generici (mestiere, senza nomi). `serve_a`: a quanti giorni dall'evento il punto DEVE essere chiuso; `domanda`: modello in italiano ({data} = GG/MM/AAAA; i nomi dei gruppi stanno nella prova, mai qui) */
export const PUNTI: DefPunto[] = [
  { id: "P1", nome: "Food for the musicians", sezioni: ["pasti", "convocazioni"], parole: ["\\bpranz", "\\bcena\\b", "catering", "\\bpast[oi]\\b", "panin", "buffet", "\\blunch", "\\bdinner", "\\bmeals?\\b", "\\bsupper\\b", "\\bsandwich"], serve_a: 7, a: "produzione",
    domanda: "Per il {data}: chi si occupa del cibo per i musicisti (pranzo e cena), cosa e a che ora?" },
  { id: "P2", nome: "Call times: music stand or arrival", sezioni: ["convocazioni"], parole: [], serve_a: 7, a: "produzione",
    domanda: "Per il {data}: le ore di convocazione dei gruppi indicati sono a leggio o ora di arrivo?" },
  { id: "P7", nome: "Risers", sezioni: ["logistica"], parole: ["pedan", "\\brisers?\\b"], serve_a: 7, a: "teatro",
    domanda: "Per il {data}: le pedane sono confermate (quante, misure larghezza×profondità e altezza)?" },
  { id: "P8", nome: "Dressing rooms", sezioni: ["logistica"], parole: ["camerin", "\\bdressing.?rooms?\\b", "\\bgreen.?rooms?\\b"], serve_a: 7, a: "organizzatore",
    domanda: "Per il {data}: quanti camerini, dove, con bagno e riscaldamento; per uomini, donne e direttore?" },
  { id: "P10", nome: "Access, parking, load-in, plates", sezioni: ["logistica"], parole: ["\\bztl\\b", "traffic zone", "scaric", "carico", "load.?in\\b", "unloading", "\\bloading\\b(?! ?out)", "parcheggi", "\\bpark", "targh", "\\b(?:number|licen[cs]e|car|van).?plates?\\b", "^plates?\\b"], serve_a: 7, a: "organizzatore",
    domanda: "Per il {data}: dove si scarica vicino al palco, dove parcheggiano i musicisti, ZTL e targhe da comunicare?" },
  { id: "P11", nome: "Chairs and music stands", sezioni: ["logistica"], parole: ["sedi", "leggi", "\\bchairs?\\b", "\\bmusic stands?\\b"], serve_a: 7, a: "organizzatore",
    domanda: "Per il {data}: sedie e leggii sono confermati, con i numeri?" },
  { id: "P13", nome: "Numbers: line-up, stage, who sings", sezioni: ["organico", "info", "scaletta"], parole: [], serve_a: 7, a: "produzione",
    domanda: "Per il {data}: i nomi dei musicisti e di chi canta ogni brano sono completi e il numero coincide con il palco?" },
  { id: "P15", nome: "Date and times agree", sezioni: ["info", "convocazioni"], parole: [], serve_a: 7, a: "produzione",
    domanda: "Per il {data}: quali data e ora valgono? Le fonti sono discordi." },
  { id: "P16", nome: "Power on stage", sezioni: ["logistica"], parole: ["corrent", "\\bprese?\\b", "\\b230 ?v?\\b", "multipres", "alimentaz", "^power\\b(?!\\s*(?:point\\b|amp|cut|outage))", "(?<!\\bno )\\b(?:stage power|power (?:supply|drops?|on stage|strips?|sockets?|outlets?|points))\\b", "\\bmains (?:power|supply|sockets?|voltage)\\b", "(?<!\\b(?:no|network|ethernet|data|lan|power|factory) )\\b(?:outlets?|sockets?)\\b(?! (?:di rete|ethernet|lan|village|store|mall)\\b)"], serve_a: 7, a: "service",
    domanda: "Per il {data}: ci sono prese 230 V e multiprese vicino a tastiere, amplificatori e mixerini?" },
  { id: "P18", nome: "End, load-out, who brings back", sezioni: ["convocazioni", "logistica"], parole: ["(?<!\\b(?:is|are|be|all|looks|[a-z]+['’]s) )\\bfine\\b(?! (?:by|with|for)\\b)", "smontagg", "load.?out", "\\bstrike\\b", "\\bend of (?:the )?(?:concert|show)\\b", "riport", "rientro"], serve_a: 3, a: "produzione",
    domanda: "Per il {data}: a che ora finisce il concerto, quando si smonta e chi riporta il materiale?" },
  { id: "P21", nome: "Dress code", sezioni: ["info", "convocazioni", "logistica", "pasti", "note", "post_concerto"], parole: ["abbigliament", "\\bdress(?!ing|\\s+(?:rehears|circle))", "\\battire\\b", "vestit", "divisa"], serve_a: 3, a: "produzione",
    domanda: "Per il {data}: c'è un abbigliamento richiesto per uomini e donne?" },
  { id: "P22", nome: "Organiser's conditions", sezioni: ["info", "convocazioni", "logistica", "pasti", "note", "post_concerto"], parole: ["\\bsaldo\\b", "pagament", "\\bsiae\\b", "agibilit", "preventiv", "da firmare", "\\bpayment", "\\binvoice"], serve_a: 7, a: "organizzatore",
    domanda: "Per il {data}: sono a posto saldo, SIAE, agibilità e preventivo da firmare?" },
  { id: "P23", nome: "Songs: version and cuts", sezioni: ["scaletta"], parole: [], serve_a: 3, a: "direttore",
    domanda: "Per il {data}: titolo, versione e taglio dei brani indicati sono definitivi?" },
  { id: "P24", nome: "After the concert", sezioni: ["info", "convocazioni", "logistica", "note"], parole: ["brindisi", "rinfresc", "dopo il concerto", "dopo concerto", "sponsor", "\\bsaluti\\b", "after the (?:concert|show)", "after.?party"], serve_a: 3, a: "organizzatore",
    domanda: "Per il {data}: cosa succede dopo il concerto (brindisi, cena, saluti) e chi se ne occupa?" },
  { id: "Palco", nome: "Stage plot", sezioni: [], parole: [], serve_a: 7, a: "utente",
    domanda: "Il palco di questo evento non è ancora disegnato (o ha problemi da rivedere): lo si disegna o lo si controlla con controlla_disposizione?" },
  { id: "Post", nome: "After the concert: notes", sezioni: ["post_concerto"], parole: [], serve_a: 0, a: "utente",
    domanda: "Com'è andato il concerto: cosa annotare in Post-concerto (problemi, cose da rifare, contatti)?" },
];
export const SOGLIE = {
  /** `presto` = fino a `serve_a` + questi giorni */ presto_extra: 7,
  /** Post-concerto: il promemoria vale da 1 a questi giorni DOPO la data, mai prima */ post_giorni: 3,
  tetto_punti_senza_id: 6, tetto_altri_aperti: 8, tetto_risposta_byte: 12 * 1024, tetto_riga: 300,
  /** `scade`: la scadenza «entro il…» è oggi o domani */ scade_entro_giorni: 1,
  tetto_eventi: 5,
};
/** i punti che vivono nelle comunicazioni (posta, messaggi, produzione): il server non li vede */
export const NON_CONTROLLABILI = ["P9", "P14", "P19"];
/** la riga «Concerto» delle convocazioni: la cosa si chiama proprio così («Concerto», «Il concerto»); «Fine concerto», «Prova del concerto» o «Brindisi dopo il concerto» sono altre righe */
const LA_RIGA_CONCERTO = /^(il )?concerto\b|^(the )?(concert|show|showtime|performance)( starts?| begins?)?\s*($|\()/;
/** una cella Ora che comincia con un'ora: «21:00», «9.30 pm», «9 pm» */
const RE_ORA = /^\d{1,2}(?:[:.]\d{2}|\s*[ap]\.?m\b)/;
/** tipi del palco che vogliono corrente (P16) */
export const TIPI_ELETTRICI = new Set(["tastiera", "stagepiano", "doppiatastiera", "comboamp", "stack", "bassamp", "edrums", "spdsx", "controllermidi", "organoconsole", "schermo", "proiettore", "mixhub", "hearback"]);
/** parole che nella colonna Chi indicano un GRUPPO di musicisti (P2) */
const GRUPPO = /orchestr|\bband\b|\barchi\b|fiati|percussion|\bcoro\b|\bchoir\b|\bstrings\b|\bsingers?\b|music|cantant|ensemble|ottoni|legni|strumentist|solist|vocalist|corist|\bbrass\b|\bwoodwinds?\b|\bwinds\b|\bsoloists?\b|\bplayers\b/;
/** righe di convocazione che NON sono una convocazione di gruppo */
const NON_CONVOCAZIONE = /\bconcerto\b|\bfine\b|smontagg|pranz|\bcena\b|\bpasto\b|aperitivo|apertura porte|\bporte\b|sipario|brindisi|\bend of (the )?(concert|show)\b|\bstrike\b|\b(?:concert|show) ends?\b|\b(?:after|post).?(?:the )?(?:concert|show)\b|load.?out|\blunch|\bdinner|\bdoors\b/;
/** nella stessa frase: una parola della corrente e una che dice che manca («wifi non presente» accanto a «Corrente ok» non conta) */
const CORRENTE = /corrent|\bpres[ae]\b|\b230 ?v?\b|\bpower\b|\bmains\b|\boutlets?\b|\bsockets?\b/;
const SENZA = /\bnone\b|\bnot (?:available|provided|working|enough|sufficient|present|on stage)\b|\bno (?:working|power|sockets?|outlets?)\b|\bunavailable\b|n['’]t (?:have )?(?:available|any|enough|working)\b|:\s*no\s*$|\binsufficient\b|\bnon (?:e |sono )?(?:disponibil[ei]|present[ei]|sufficient[ei])\b|\bnessuna presa\b(?! in (?:platea|sala))/;
const senzaCorrente = (riga: string) => /\bnot enough\b/.test(riga) || riga.split(/[.;,]/).some((f) => CORRENTE.test(f) && SENZA.test(f));
const TECNICI = /tecnic|service|fonic|\bcrew\b|\bstaff\b|\btechnician|\btechs\b|\btech(?:nical)? (?:team|people|guys)\b|\bengineer|\bstage ?hands?\b|\b(?:sound|light|lights|lighting) (?:team|guys)\b/;
const NON_SOLO_TECNICI = /music|orchestr|\bband\b|tutti|ognuno|artist|\bcoro\b|cantant|archi|fiati|nessun|everyone|singer|choir|performer|\bplayers\b/;

// ───────────────────────────────────────────── lettura della scheda
const FOLD: Record<string, string> = { à: "a", á: "a", â: "a", ä: "a", è: "e", é: "e", ê: "e", ë: "e", ì: "i", í: "i", î: "i", ï: "i", ò: "o", ó: "o", ô: "o", ö: "o", ù: "u", ú: "u", û: "u", ü: "u", ç: "c" };
/** minuscolo e senza accenti, STESSA lunghezza (le posizioni restano valide) */
export const piega = (s: string) => Array.from(s.toLowerCase()).map((c) => FOLD[c] ?? c).join("");
const COLONNE: Record<string, string[]> = Object.fromEntries((definizione.sezioni as { chiave: string; colonne?: string[] }[]).filter((s) => s.colonne).map((s) => [s.chiave, s.colonne!]));

export type Stato = "aperta" | "chiusa" | "neutra";
export type Riga = { sez: string; testo: string; celle?: string[]; campo?: string; stato: Stato; sciolta: boolean; piega: string };

// «prima non confermate» e «non ha confermato altro / variazioni» non negano la conferma che la riga già porta.
// la conferma negata apre la riga solo qui: non sta in FORME_APERTE perché quella lista è copiata nell'app, dove decide anche cosa esce sul foglio per il teatro
// A23, A24 e C11: le stesse cose dette in inglese; anche queste solo nel server. Nel dubbio la riga NON si chiude: dire «a posto» quando non lo è è il danno peggiore.
/** «confirmed» negato, rimandato o a metà, nella stessa frase: «never confirmed by the venue», «will be confirmed on Friday», «once confirmed», «half confirmed» («been» non è «be») */
const NEG_EN = "(?:\\b(?:not|cannot|never|no|nobody|nothing|none|be|if|once|when|until|unless|half|partly|partially|provisionally|tentatively|hopefully|isnt|wasnt|hasnt|arent)\\b|\\bnot,[^.;|,]{1,40},|n['’]t\\b)[^.;|,]{0,40}";
const APERTE_EN = "\\bt\\.?b\\.?[cda]\\b|\\bpending\\b|\\bunconfirmed\\b|\\bto confirm\\b|\\bconfirmation needed\\b|\\bunder discussion\\b|\\bstill to (?:be |decide|agree|arrange|check)|" +
  "\\bto be (?:decided|determined|defined|agreed|arranged|announced|advised|checked|clarified|discussed|verified)\\b|\\bno confirmation\\b";
/** aperte che sono anche parole da titolo («Undecided», «Into the Unknown», «No Reply», «Waiting for the Sun»): nel titolo di un brano non contano */
const APERTE_EN_NON_TITOLO = "\\bundecided\\b|\\bunknown\\s*(?:$|[|.,;)])|\\bawaiting\\b|\\bwaiting (?:for|on)\\b|\\bno (?:reply|answer|news)\\b";
const reAperte = [...FORME_APERTE, { id: "A22", re: "(?<!\\bprima )" + NEGAZIONE + "confermat\\w*\\b(?!\\s+(?:altro\\b|(?:altre?\\s+)?(?:variazion|modific|cambi)))" }, { id: "A23", re: APERTE_EN + "|" + NEG_EN + "\\bconfirmed\\b" }, { id: "A24", re: APERTE_EN_NON_TITOLO }].map((f) => ({ id: f.id, re: new RegExp(f.re, "g") }));
// C11 e C12: dove qualcosa è aperto, «confirmed» chiude solo se riprende la stessa cosa dopo un segno («TBC, now confirmed», «TBC -> confirmed»), non se parla d'altro («Dinner TBC, hotel now confirmed»), e «not needed» mai: «Dinner: TBC. Lunch: confirmed», «Band dinner: TBC. Crew dinner not needed»
const reChiuse = [...FORME_CHIUSE.map((f) => f.id === "C03" ? { id: f.id, re: "\\bdecis(?!ions?\\b)\\w*" } : f), { id: "C11", re: "\\bconfirmed\\b(?<!" + NEG_EN + "confirmed)" }, { id: "C12", re: "\\bnot needed\\b" }].map((f) => ({ id: f.id, re: new RegExp(f.re, "g") }));
function ultimo(testo: string, forme: { id: string; re: RegExp }[], ammessa?: (id: string, pos: number) => boolean): { pos: number; primo: number } {
  let ult = -1, primo = -1;
  for (const f of forme) {
    f.re.lastIndex = 0;
    for (let m = f.re.exec(testo); m; m = f.re.exec(testo)) {
      if (m[0] === "") { f.re.lastIndex++; continue; }
      if (ammessa && !ammessa(f.id, m.index)) continue;
      if (m.index > ult) ult = m.index;
      if (primo < 0 || m.index < primo) primo = m.index;
    }
  }
  return { pos: ult, primo };
}
/** La regola della riga (L9 § 3.2): conta l'ULTIMA parola. Aperte e nessuna chiusa = aperta; aperte seguite da una chiusa = chiusa con discordanza sciolta; chiusa e poi riaperta = aperta.
 *  «oppure» conta solo nella prima cella (l'Ora); «—» da solo in una cella, con una nota nelle altre, è una chiusura. */
export function statoRiga(testo: string, celle?: string[], titolo = false): { stato: Stato; sciolta: boolean } {
  const t = piega(testo);
  const finoCella0 = celle ? piega(celle[0] ?? "").length + 1 : 0;
  // il titolo di un brano è un nome: «Into the Unknown», «No Reply», «Waiting for the Sun» non sono cose da chiarire
  const daTitolo = titolo && celle ? t.indexOf("|", 1) : -1, aTitolo = !titolo ? -1 : celle ? t.indexOf("|", daTitolo + 1) : t.length;   // senza celle il testo è il titolo stesso
  const aperta = ultimo(t, reAperte, (id, pos) => (id !== FORMA_SOLO_ORA || (celle !== undefined && pos <= finoCella0 + 1)) && !(id === "A24" && pos > daTitolo && pos < aTitolo));
  const chiusa = ultimo(t, reChiuse, (id, pos) => aperta.pos < 0 || (id !== "C12" && (id !== "C11" || /[,;.()>→–—-]\s*(?:(?:it|is|has|was|been|now|since|finally|already)\s+){0,4}$/.test(t.slice(Math.max(0, pos - 40), pos)))));
  let posChiusa = chiusa.pos;
  if (celle) {
    const altre = celle.map((c, i) => ({ c: c.trim(), i }));
    const trattino = altre.find((x) => /^[—–-]$/.test(x.c));
    if (trattino && altre.some((x) => x.i !== 0 && x.i !== trattino.i && x.c !== "")) posChiusa = Math.max(posChiusa, t.indexOf(trattino.c));
  }
  if (aperta.pos < 0) return { stato: posChiusa >= 0 ? "chiusa" : "neutra", sciolta: false };
  if (posChiusa > aperta.pos) return { stato: "chiusa", sciolta: true };
  return { stato: "aperta", sciolta: false };
}

const INTESTAZIONE_PRIMA = new Set(["ora", "ruolo", "n°", "n", "musicista"]);
/** le righe di una sezione, una per riga della tabella (senza intestazione) o per riga di testo (con `campo` se comincia con «Parola:») */
export function leggiSezione(chiave: string, testo: string | undefined): Riga[] {
  const out: Riga[] = [];
  const tabella = COLONNE[chiave] !== undefined;
  for (const grezza of (testo ?? "").split("\n")) {
    const r = grezza.trim();
    if (r === "") continue;
    const celle = tabella ? celleTabella(r) : null;
    if (celle) {
      if (celle.every((c) => /^:?-{2,}:?$/.test(c) || c === "")) continue;                       // separatore |---|---|
      if (INTESTAZIONE_PRIMA.has(piega(celle[0] ?? "")) && COLONNE[chiave].map(piega).includes(piega(celle[1] ?? ""))) continue;   // intestazione
      const s = statoRiga(r, celle, chiave === "scaletta");
      out.push({ sez: chiave, testo: r, celle, stato: s.stato, sciolta: s.sciolta, piega: piega(r) });
      continue;
    }
    const pulita = r.replace(/^[-*•]\s+/, "");
    const m = /^([^:|]{2,30}):\s*(.*)$/.exec(pulita);
    const s = statoRiga(pulita);
    out.push({ sez: chiave, testo: pulita, campo: m ? piega(m[1]).trim() : undefined, stato: s.stato, sciolta: s.sciolta, piega: piega(pulita) });
  }
  return out;
}

// ───────────────────────────────────────────── tipi di ingresso e di uscita
export type RiassuntoPalco = { voto: Controllo["voto"]; errori: number; avvisi: Record<string, number>; musicisti: number; pedane: number; sedie: number; leggii: number };
/** dal controllo della scena attiva ai soli numeri che servono (nessun testo dell'utente) */
export function riassuntoPalco(c: Controllo): RiassuntoPalco {
  const avvisi: Record<string, number> = {};
  for (const a of c.avvisi ?? []) if (typeof a?.id === "string") avvisi[a.id] = (avvisi[a.id] ?? 0) + 1;
  const n = (k: string) => (typeof c.conti?.[k] === "number" ? c.conti[k] : 0);
  return { voto: c.voto, errori: (c.errori ?? []).length, avvisi, musicisti: n("musicisti"), pedane: n("pedane"), sedie: n("sedie"), leggii: n("leggii") };
}
export type DatiEvento = {
  id: string; titolo?: string; luogo?: string;
  data?: string | null; ora?: string | null; fonte_data?: string | null;
  date_discordi?: { documento?: string; scheda?: string } | null; ore_discordi?: { documento?: string; scheda?: string } | null;
  sezioni: Record<string, string | undefined>;
  /** la scena attiva (solo i tipi degli elementi servono qui) */
  scena?: { elementi?: { tipo?: unknown }[]; elementi_totali?: number } | null;
  dal_luogo?: { data?: string; sezione?: string; estratto?: string }[];
};
export type Prova = { sezione: string; dati_utente: { riga: string } };
export type Parte = { campo?: string; dati_utente?: { nome: string }; esito: Esito; priorita?: "bassa"; motivo?: string; prova?: Prova; scadenza?: string; conteggi?: Record<string, number>; righe?: number };
export type Punto = {
  p: string; nome: string; esito: Esito; urgenza: Urgenza; parti: Parte[]; motivo?: string; rischio?: boolean; nota?: string; perche?: string;
  domanda?: { a: Ruolo; testo: string; nell_app?: { a: Ruolo; testo: string } };
};

/** la domanda com'è nell'app (29/12/2026, «Chiedi a chi lo sa»): stesso destinatario e stesso messaggio, senza i numeri del disegno (i pezzi fra [ ] cadono).
 *  Prima voce del punto che nessuna riga chiude; chiuse tutte le voci, nessun messaggio. */
export function domandaNellApp(p: string, righe: Record<string, Riga[]>, dataEv: string | null): { a: Ruolo; testo: string } | undefined {
  type Voce = { p: string; a: string; parole: string[]; anche?: string; tranne?: string; salvo?: string; cerca: string[]; msg: string };
  const v = (domandeApp as Voce[]).find((x) => {
    if (x.p !== p) return false;
    const sue = x.cerca.flatMap((s) => righe[s] ?? []).filter((r) => x.parole.some((q) => new RegExp(q).test(r.piega)) &&
      !(x.anche && !new RegExp(x.anche).test(r.piega)) && !(x.tranne && new RegExp(x.tranne).test(r.piega) && !new RegExp(x.salvo!).test(r.piega)));
    return !sue.length || sue.some((r) => r.stato === "aperta");
  });
  if (!v || !dataEv) return undefined;
  const quando = `${giornoSettimana(dataEv)} ${dataEv.slice(8, 10)}/${dataEv.slice(5, 7)}`;
  return { a: v.a as Ruolo, testo: `Ciao, per il concerto di ${quando}: ${v.msg.replace(/\[[^\]]*\]/g, "")}` };
}
type Valutazione = { esito: Esito; parti: Parte[]; motivo?: string; rischio?: boolean; nota?: string; perche?: string };

/** un punto mai scrive niente: queste funzioni leggono soltanto */
type Ctx = {
  righe: Record<string, Riga[]>; ev: DatiEvento; palco: RiassuntoPalco | null; tipi: string[]; consumate: Set<Riga>;
  oggi: string; dataEv: string | null; tra: number | null; orari: boolean;
};
/** con lo spazio `orari` (0157) le righe dei pasti dicono anche chi se ne occupa e chi paga: non è chi mangia (ma «… per i tecnici» sì, e resta). Spento: la riga com'è */
const chiMangia = (c: Ctx, r: Riga) => (c.orari && r.sez === "pasti" ? r.piega.replace(/\b(se ne occupa|paga)\b(?:(?!\b(?:per|solo|soli)\b)[^,;])*/g, "") : r.piega);
const prova = (r: Riga): Prova => ({ sezione: r.sez, dati_utente: { riga: pulisciTesto(r.testo, SOGLIE.tetto_riga) } });
const tuttaSez = (c: Ctx, sez: string[]) => sez.flatMap((s) => c.righe[s] ?? []);
const conParole = (righe: Riga[], parole: string[]) => righe.filter((r) => parole.some((p) => new RegExp(p).test(r.piega)));
function parteDa(c: Ctx, r: Riga, campo?: string): Parte {
  c.consumate.add(r);
  const esito: Esito = r.stato === "aperta" ? "da_chiarire" : "ok";
  const p: Parte = { esito, prova: prova(r) };
  if (campo) p.campo = campo;
  const sc = esito === "da_chiarire" ? scadenzaDi(r.piega, c.dataEv ?? c.oggi) : undefined;
  if (sc) p.scadenza = sc;
  return p;
}
/** «entro il 25/12[/2026]» → AAAA-MM-GG. Senza anno: l'anno che rende la data la più vicina all'evento senza superarlo */
export function scadenzaDi(testoPiegato: string, riferimento: string): string | undefined {
  const m = /\bentro\s+(?:il\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/.exec(testoPiegato);
  if (!m) return undefined;
  const g = Number(m[1]), me = Number(m[2]);
  if (me < 1 || me > 12 || g < 1 || g > 31) return undefined;
  const iso = (a: number) => `${String(a).padStart(4, "0")}-${String(me).padStart(2, "0")}-${String(g).padStart(2, "0")}`;
  const valida = (a: number) => { const d = new Date(Date.UTC(a, me - 1, g)); return d.getUTCMonth() === me - 1 && d.getUTCDate() === g; };
  if (m[3]) { const a = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]); return valida(a) ? iso(a) : undefined; }
  const a0 = Number(riferimento.slice(0, 4));
  const cand = [a0 - 1, a0, a0 + 1].filter(valida).map(iso);
  const prima = cand.filter((d) => d <= riferimento);
  return prima.length ? prima[prima.length - 1] : cand[0];
}
/** aggrega le parti: tutte ok = ok; tutte manca = manca; altrimenti da_chiarire */
function aggrega(parti: Parte[]): Esito {
  if (parti.every((p) => p.esito === "ok")) return "ok";
  const non = parti.filter((p) => p.esito !== "ok");
  return non.every((p) => p.esito === "manca") && non.length === parti.length ? "manca" : "da_chiarire";
}
const da = (parti: Parte[], extra: Partial<Valutazione> = {}): Valutazione => ({ esito: aggrega(parti), parti, ...extra });
/** un campo della Logistica (o delle sezioni indicate): nessuna riga = manca; una aperta = da_chiarire (la prima); altrimenti ok */
function campo(c: Ctx, nome: string, righe: Riga[], mancaCome: Esito = "manca"): Parte {
  if (!righe.length) return { campo: nome, esito: mancaCome };
  for (const r of righe) c.consumate.add(r);
  const aperta = righe.find((r) => r.stato === "aperta");
  const r = aperta ?? righe[0];
  const p: Parte = { campo: nome, esito: aperta ? "da_chiarire" : "ok", prova: prova(r) };
  const sc = aperta ? scadenzaDi(aperta.piega, c.dataEv ?? c.oggi) : undefined;
  if (sc) p.scadenza = sc;
  return p;
}
const nomeCella = (r: Riga, i: number) => pulisciTesto(r.celle?.[i] ?? "", 60);

const VALUTA: Record<string, (c: Ctx) => Valutazione> = {
  // P1 · cibo dei musicisti: una riga su musicisti/orchestra/tutti chiusa; solo i tecnici = manca
  P1(c) {
    const pasti = (c.righe.pasti ?? []).map((r) => ({ r, da: "pasti" }));
    const conv = conParole(c.righe.convocazioni ?? [], PUNTI.find((p) => p.id === "P1")!.parole).map((r) => ({ r, da: "convocazioni" }));
    const cand = [...pasti, ...conv];
    if (!cand.length) return { esito: "manca", parti: [] };
    const mus = cand.filter((x) => !(TECNICI.test(chiMangia(c, x.r)) && !NON_SOLO_TECNICI.test(chiMangia(c, x.r))));
    if (!mus.length) { cand.forEach((x) => c.consumate.add(x.r)); return { esito: "manca", parti: [{ esito: "manca", motivo: "solo_tecnici", prova: prova(cand[0].r) }], motivo: "solo_tecnici" }; }
    const parti = mus.map((x) => {
      c.consumate.add(x.r);
      // una riga di Convocazioni sul pranzo non basta: va scritta chiusa; nella sezione Pasti una riga che non è aperta è già una risposta
      const esito: Esito = x.r.stato === "aperta" || (c.orari && x.da === "pasti" && /^[^:]*:\s*$/.test(x.r.piega)) ? "da_chiarire" : x.r.stato === "chiusa" || x.da === "pasti" ? "ok" : "da_chiarire";
      const p: Parte = { esito, prova: prova(x.r) };
      const sc = esito === "da_chiarire" ? scadenzaDi(x.r.piega, c.dataEv ?? c.oggi) : undefined;
      if (sc) p.scadenza = sc;
      return p;
    });
    return da(parti);
  },
  // P2 · ogni convocazione di gruppo dice «a leggio» o «arrivo»
  P2(c) {
    const righe = (c.righe.convocazioni ?? []).filter((r) => r.celle && GRUPPO.test(piega(r.celle[2] ?? "")) && !NON_CONVOCAZIONE.test(piega(r.celle[1] ?? "")) && !LA_RIGA_CONCERTO.test(piega(r.celle[1] ?? "")));
    if (!righe.length) return { esito: "manca", parti: [] };
    const parti = righe.map((r): Parte => {
      c.consumate.add(r);
      const dice = /leggio|arriv|\b(?:at|on) (?:the |their )?music stands?\b/.test(r.piega) || (c.orari && /,\s*sul palco\s*$/.test(piega(r.celle?.[1] ?? "")));
      const p: Parte = { campo: "Gruppo", dati_utente: { nome: nomeCella(r, 2) }, esito: !dice ? "manca" : r.stato === "aperta" ? "da_chiarire" : "ok", prova: prova(r) };
      const sc = p.esito === "da_chiarire" ? scadenzaDi(r.piega, c.dataEv ?? c.oggi) : undefined;
      if (sc) p.scadenza = sc;
      return p;
    });
    return da(parti);
  },
  // P7 · pedane scritte e confermate, coerenti con il palco
  P7(c) {
    const righe = conParole(c.righe.logistica ?? [], PUNTI.find((p) => p.id === "P7")!.parole);
    const nPalco = c.tipi.filter((t) => t.startsWith("pedana")).length;
    if (!righe.length) {
      if (nPalco > 0) return { esito: "manca", parti: [{ campo: "Pedane", esito: "manca", conteggi: { palco_pedane: nPalco } }] };
      return { esito: "n_a", parti: [], perche: "no risers on the stage plot and no line about them in Logistica" };
    }
    const p = campo(c, "Pedane", righe);
    if (nPalco > 0) p.conteggi = { palco_pedane: nPalco };
    return da([p]);
  },
  P8(c) { return da([campo(c, "Camerini", conParole(c.righe.logistica ?? [], PUNTI.find((p) => p.id === "P8")!.parole))]); },
  // P10 · ZTL, scarico, parcheggio, targhe: un sotto-esito per campo
  P10(c) {
    const l = c.righe.logistica ?? [];
    const parti = [
      campo(c, "ZTL", conParole(l, ["\\bztl\\b", "zona a traffico", "traffic zone"])),
      /* «Arrivo e scarico: non serve / chiesto… / confermato» dice l'ora di arrivo, non da dove si scarica */
      campo(c, "Scarico", conParole(l, ["scaric", "carico", "load.?in\\b", "unloading", "\\bloading\\b(?! ?out)"])
        .filter((r) => !/^\W*(arrivo e scarico|arrival and load-in)\s*:\s*(non serve|not needed|chiesto |asked |confermato|confirmed)/.test(r.piega))),
      campo(c, "Parcheggio", conParole(l, ["parcheggi", "\\bpark"])),
    ];
    const targhe = conParole(l, ["targh", "\\b(?:number|licen[cs]e|car|van).?plates?\\b", "^plates?\\b"]);
    if (targhe.length) parti.push(campo(c, "Targhe", targhe));
    const accesso = conParole(l, ["ingresso", "accesso", "varco"]).filter((r) => !parti.some((p) => p.prova && p.prova.dati_utente.riga === pulisciTesto(r.testo, SOGLIE.tetto_riga)));
    if (accesso.length) parti.push(campo(c, "Accesso", accesso));
    return da(parti);
  },
  // P11 · sedie e leggii confermati: si applica se il palco o l'organico parlano di leggio e sedie
  P11(c) {
    const org = (c.righe.organico ?? []).some((r) => /orchestr|archi|violin|viola|violoncell|fiati|ottoni|legni|coro/.test(r.piega));
    const palco = c.palco ? c.palco.sedie > 0 || c.palco.leggii > 0 : false;
    if (!palco && !org) return { esito: "n_a", parti: [], perche: "no chairs or music stands on the stage plot and no orchestra in the line-up" };
    const l = c.righe.logistica ?? [];
    return da([campo(c, "Sedie", conParole(l, ["\\bsedi", "\\bchairs?\\b"])), campo(c, "Leggii", conParole(l, ["\\bleggi", "\\bmusic stands?\\b"]))]);
  },
  // P13 · i numeri: organico ↔ palco ↔ Info ↔ «chi canta»
  P13(c) {
    const org = (c.righe.organico ?? []).filter((r) => r.celle);
    const musicisti = org.filter((r) => !/diretto|maestro/.test(piega(r.celle![0] ?? "")) && !/^[—–-]$/.test((r.celle![1] ?? "").trim()));
    const parti: Parte[] = [];
    if (!org.length) return { esito: "manca", parti: [{ campo: "Organico", esito: "manca" }] };
    for (const r of org) if (r.stato === "aperta") { const p = parteDa(c, r, "Organico"); p.dati_utente = { nome: nomeCella(r, 0) }; parti.push(p); }
    if (c.palco && c.palco.musicisti > 0 && musicisti.length !== c.palco.musicisti) {
      parti.push({ campo: "Organico e palco", esito: "da_chiarire", conteggi: { organico: musicisti.length, palco: c.palco.musicisti } });
    }
    for (const r of c.righe.info ?? []) {
      if (/capienza|\bposti\b|pubblico|spettator|platea|\bsala\b/.test(r.piega)) continue;   // «Capienza: 400 persone» non è l'organico
      const m = /(\d+(?:\s*\+\s*\d+)*)\s*(?:musicist|element|person|total)/.exec(r.piega);
      if (!m) continue;
      const somma = m[1].split("+").reduce((s, x) => s + Number(x), 0);
      const voci = musicisti.filter((r) => /\b(voce|cantant|vocalist|corist)/.test(piega(r.celle![0] ?? ""))).length;
      // «30 con il direttore + 5 cantanti» e «50 + direttore, un solo cantante» sono modi veri di contare lo stesso organico: con o senza direttore, con o senza i cantanti
      const basi = [musicisti.length, c.palco?.musicisti].filter((x): x is number => typeof x === "number" && x > 0);
      const attesi = basi.flatMap((b) => [b, b + 1, b - voci, b - voci + 1]);
      if (!attesi.includes(somma)) { c.consumate.add(r); parti.push({ campo: "Info", esito: "da_chiarire", prova: prova(r), conteggi: { info: somma, organico: musicisti.length } }); }
    }
    // «Chi canta» aperte: UN solo sotto-esito, priorità bassa se sono tutte «strumentale»
    const aperte = (c.righe.scaletta ?? []).filter((r) => r.celle && statoRiga(r.celle[2] ?? "").stato === "aperta");
    if (aperte.length) {
      aperte.forEach((r) => c.consumate.add(r));
      const p: Parte = { campo: "Chi canta", esito: "da_chiarire", righe: aperte.length, prova: prova(aperte[0]) };
      if (aperte.every((r) => /strumental/.test(piega(r.celle![2] ?? "")))) p.priorita = "bassa";
      parti.push(p);
    }
    return parti.length ? da(parti) : { esito: "ok", parti: [] };
  },
  // P15 · date e orari concordi: documento ↔ scheda ↔ riga «Concerto»
  P15(c) {
    const parti: Parte[] = [];
    const ev = c.ev;
    if (ev.date_discordi) parti.push({ campo: "Data", esito: "da_chiarire", motivo: "date_discordi" });
    if (ev.ore_discordi) parti.push({ campo: "Ora", esito: "da_chiarire", motivo: "ore_discordi" });
    if (!ev.data && !ev.date_discordi) parti.push({ campo: "Data", esito: "manca" });
    for (const r of c.righe.convocazioni ?? []) {
      if (!r.celle) continue;
      const oraCella = piega(r.celle[0] ?? "");
      if (LA_RIGA_CONCERTO.test(piega(r.celle[1] ?? "")) && ev.ora && RE_ORA.test(oraCella) && !r.sciolta && r.stato !== "aperta") {
        const h = /^(\d{1,2})(?:[:.](\d{2}))?/.exec(oraCella)!;
        const pm = /^\d{1,2}(?:[:.]\d{2})?\s*([ap])\.?m\b/.exec(oraCella)?.[1];   // «9:00 PM» e «9 pm» = 21:00
        const hh = `${String(pm ? Number(h[1]) % 12 + (pm === "p" ? 12 : 0) : h[1]).padStart(2, "0")}:${h[2] ?? "00"}`;
        if (hh !== ev.ora) {   // anche una riga CHIUSA con un'ora diversa è una fonte discordante (salvo la discordanza sciolta, già esclusa sopra)
           c.consumate.add(r); parti.push({ campo: "Ora concerto", esito: "da_chiarire", prova: prova(r), motivo: "ora_diversa" }); }
        continue;
      }
      if (r.stato === "aperta" && (/discord|oppure/.test(r.piega) || LA_RIGA_CONCERTO.test(piega(r.celle[1] ?? "")))) {
        c.consumate.add(r);
        parti.push({ campo: LA_RIGA_CONCERTO.test(piega(r.celle[1] ?? "")) ? "Ora concerto" : "Orario", esito: "da_chiarire", prova: prova(r) });
      }
    }
    for (const r of c.righe.info ?? []) {
      if (r.stato === "aperta" && (["data", "ora", "date", "time"].includes(r.campo ?? "") || /^ora\b|^data\b/.test(r.piega))) { c.consumate.add(r); parti.push({ campo: r.campo === "data" || r.campo === "date" ? "Data" : "Ora", esito: "da_chiarire", prova: prova(r) }); }
    }
    const v: Valutazione = parti.length ? da(parti) : { esito: "ok", parti: [] };
    if (ev.fonte_data === "scheda") v.nota = "The stage plot document has no date: set it there too (the date comes from the sheet only).";
    return v;
  },
  // P16 · corrente sul palco, se ci sono strumenti elettrici
  P16(c) {
    const elettrico = c.tipi.some((t) => TIPI_ELETTRICI.has(t));
    const mix = (c.righe.mixerini ?? []).some((r) => !/nessun/.test(r.piega));
    if (!elettrico && !mix) return { esito: "n_a", parti: [], perche: "no electric instruments, video or personal mixers on the stage plot or in Mixerini" };
    const righe = conParole(c.righe.logistica ?? [], PUNTI.find((p) => p.id === "P16")!.parole);
    const p = campo(c, "Corrente", righe, "da_chiarire");
    const senza = p.esito === "ok" ? righe.find((r) => senzaCorrente(r.piega)) : undefined;   // la riga c'è, ma dice che la corrente manca
    if (senza) { p.esito = "da_chiarire"; p.prova = prova(senza); }
    const v = da([p]);
    // concerto acustico con la sola tastiera disegnata: può essere un pianoforte vero → punto da confermare, non una mancanza
    const acustico = !mix && tuttaSez(c, ["info", "mixerini"]).some((r) => /acustic|nessuna amplificazione/.test(r.piega));
    if (acustico && v.esito !== "ok") v.nota = "Acoustic concert: confirm whether the keyboard on the plan is electric (needs power) or an acoustic piano (then nothing is missing).";
    return v;
  },
  // P18 · fine, smontaggio, chi riporta
  P18(c) {
    const righe = conParole(tuttaSez(c, ["convocazioni", "logistica"]), PUNTI.find((p) => p.id === "P18")!.parole).filter((r) => !/\bfine\b/.test(r.piega) || /concerto|smontagg|riport|load|serata|evento|spettacolo/.test(r.piega) || r.sez === "convocazioni");
    if (!righe.length) return { esito: "manca", parti: [] };
    return da(righe.map((r) => {
      const p = parteDa(c, r);
      if (r.celle && p.esito === "ok" && (!RE_ORA.test(piega(r.celle[0] ?? "")) || (r.celle[2] ?? "") === "")) p.esito = "da_chiarire";
      return p;
    }));
  },
  P21(c) { return da(parteDaRighe(c, "P21", "manca")); },
  // P22 · condizioni dell'organizzatore: una riga chiusa è un RISCHIO NOTO (ok + rischio), non una domanda; assenza = ok in silenzio
  P22(c) {
    const righe = conParole(tuttaSez(c, PUNTI.find((p) => p.id === "P22")!.sezioni), PUNTI.find((p) => p.id === "P22")!.parole);
    if (!righe.length) return { esito: "ok", parti: [] };
    const v = da(righe.map((r) => parteDa(c, r)));
    if (righe.some((r) => r.stato === "chiusa")) v.rischio = true;
    return v;
  },
  // P23 · versione e taglio dei brani: ogni riga aperta di Titolo o Note è un sotto-esito
  P23(c) {
    const sc = (c.righe.scaletta ?? []).filter((r) => r.celle);
    if (!sc.length) return { esito: "n_a", parti: [], perche: "the setlist is empty: nothing to check yet" };
    const parti: Parte[] = [];
    for (const r of sc) {
      // la nota che parla di CHI canta (vocalist «da sapere») è un caso di P13, non di versione e taglio
      const nota = r.celle![3] ?? "";
      const dellaVoce = /vocalist|\bchi sono\b|\bchi canta|cantant|\bnon più in organico/.test(piega(nota));
      const aperta = statoRiga(r.celle![1] ?? "", undefined, true).stato === "aperta" || (!dellaVoce && statoRiga(nota).stato === "aperta");
      if (aperta) { c.consumate.add(r); const p = parteDa(c, { ...r, stato: "aperta" }, "N°"); p.dati_utente = { nome: nomeCella(r, 0) }; parti.push(p); }
    }
    return parti.length ? da(parti) : { esito: "ok", parti: [] };
  },
  // P24 · eventi dopo il concerto: assenza = ok in silenzio
  P24(c) {
    const righe = conParole(tuttaSez(c, PUNTI.find((p) => p.id === "P24")!.sezioni), PUNTI.find((p) => p.id === "P24")!.parole);
    if (!righe.length) return { esito: "ok", parti: [] };
    return da(righe.map((r) => parteDa(c, r)));
  },
};
/** P21: una parte per riga che nomina l'abbigliamento; nessuna = manca */
function parteDaRighe(c: Ctx, id: string, senza: Esito): Parte[] {
  const def = PUNTI.find((p) => p.id === id)!;
  const righe = conParole(tuttaSez(c, def.sezioni), def.parole);
  return righe.length ? righe.map((r) => parteDa(c, r)) : [{ esito: senza }];
}

// ───────────────────────────────────────────── l'evento
export type EventoControllato = {
  id: string; data?: string; giorno?: string; tra_giorni: number | null; controllo_di_oggi: string | null;
  dati_utente: { titolo?: string; luogo?: string };
  riepilogo: { ok: number; manca: number; da_chiarire: number; n_a: number; scade: number };
  punti: Punto[];
  palco: Record<string, unknown>;
  ok: string[]; n_a: { p: string; perche: string }[];
  altri_aperti: { sezione: string; righe?: number; dati_utente: { riga: string } }[];
  non_controllabili: string[];
  dal_luogo: { data?: string; sezione?: string; dati_utente: { estratto: string } }[];
  regole_mie: unknown[];
};
const RANGO_URGENZA: Record<Urgenza, number> = { scaduta: 0, scade: 1, ora: 2, presto: 3, dopo: 4 };
const RANGO_ESITO: Record<Esito, number> = { manca: 0, da_chiarire: 1, ok: 2, n_a: 3 };
const numeroP = (p: string) => (/^P(\d+)$/.exec(p) ? Number(/^P(\d+)$/.exec(p)![1]) : 99);

/** l'urgenza (L9 § 3.5): la scadenza scritta passa davanti a tutto; poi `serve_a` */
export function urgenzaDi(tra: number | null, serveA: number, scadenza: string | undefined, oggi: string): Urgenza {
  if (scadenza) {
    const g = traGiorni(oggi, scadenza);
    if (g < 0) return "scaduta";
    if (g <= SOGLIE.scade_entro_giorni) return "scade";
  }
  if (tra === null) return "presto";
  if (tra <= serveA) return "ora";
  return tra <= serveA + SOGLIE.presto_extra ? "presto" : "dopo";
}
/** «7 giorni», «3 giorni», «vigilia» (1), «oggi» (0): le fasce del controllo; altrimenti null. Il modello lo dice, NON invia niente */
export function controlloDiOggi(tra: number | null): string | null {
  return tra === 7 ? "7 giorni" : tra === 3 ? "3 giorni" : tra === 1 ? "vigilia" : tra === 0 ? "oggi" : null;
}
const dataIt = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;

export function controllaEvento(ev: DatiEvento, oggi: string, palco: RiassuntoPalco | null, orari = false): EventoControllato {
  const dataEv = ev.data ?? ev.date_discordi?.documento ?? ev.date_discordi?.scheda ?? null;
  const tra = dataEv ? traGiorni(oggi, dataEv) : null;
  const righe: Record<string, Riga[]> = {};
  for (const k of Object.keys(ev.sezioni ?? {})) righe[k] = leggiSezione(k, ev.sezioni[k]);
  const tipi = (Array.isArray(ev.scena?.elementi) ? ev.scena!.elementi! : []).map((e) => (typeof e?.tipo === "string" ? e.tipo : ""));
  const ctx: Ctx = { righe, ev, palco, tipi, consumate: new Set(), oggi, dataEv, tra, orari };
  const testoData = dataEv ? dataIt(dataEv) : "la data dell'evento";
  // D7: senza data non si scrive «Per il la data dell'evento»
  const domanda = (d: DefPunto, testo = d.domanda) => ({ a: d.a, testo: (dataEv ? testo : testo.replace("Per il {data}:", "Per l'evento:")).replaceAll("{data}", testoData) });
  const punti: Punto[] = [];
  const scadenzaMin = (parti: Parte[]) => parti.filter((p) => p.esito !== "ok" && p.scadenza).map((p) => p.scadenza!).sort()[0];

  for (const d of PUNTI) {
    if (d.id === "Palco" || d.id === "Post") continue;
    const v = VALUTA[d.id](ctx);
    const aperto = v.esito === "manca" || v.esito === "da_chiarire";
    const p: Punto = { p: d.id, nome: d.nome, esito: v.esito, urgenza: urgenzaDi(tra, d.serve_a, aperto ? scadenzaMin(v.parti) : undefined, oggi), parti: v.parti };
    if (v.motivo) p.motivo = v.motivo;
    if (v.rischio) p.rischio = true;
    if (v.nota) p.nota = v.nota;
    if (v.perche) p.perche = v.perche;
    // D7: P15 chiede la data quando MANCA soltanto, parla di fonti discordi solo quando lo sono
    if (aperto) p.domanda = d.id === "P15" && v.esito === "manca" ? domanda(d, "Per il {data}: in che data e a che ora è? La data non è scritta né nel palco né nella scheda.") : domanda(d);
    const app = p.domanda && domandaNellApp(d.id, righe, dataEv);
    if (app) p.domanda!.nell_app = app;
    punti.push(p);
  }
  // Palco: il voto di `controlla_disposizione` sulla scena attiva (il dettaglio resta lì)
  const dp = PUNTI.find((x) => x.id === "Palco")!;
  const haPalco = (ev.scena?.elementi_totali ?? tipi.length) > 0 && palco !== null;
  const esitoPalco: Esito = !haPalco ? "manca" : palco!.voto === "ok" ? "ok" : "da_chiarire";
  punti.push({ p: "Palco", nome: dp.nome, esito: esitoPalco, urgenza: urgenzaDi(tra, dp.serve_a, undefined, oggi), parti: [], ...(esitoPalco !== "ok" ? { domanda: domanda(dp) } : {}) });
  // Post-concerto: solo da 1 a 3 giorni DOPO la data, mai prima
  const dpo = PUNTI.find((x) => x.id === "Post")!;
  if (tra !== null && tra <= -1 && tra >= -SOGLIE.post_giorni) {
    const vuota = !(ev.sezioni.post_concerto ?? "").trim();
    punti.push({ p: "Post", nome: dpo.nome, esito: vuota ? "da_chiarire" : "ok", urgenza: "ora", parti: vuota ? [{ campo: "Post-concerto", esito: "da_chiarire" }] : [], ...(vuota ? { domanda: domanda(dpo) } : {}) });
  }

  // il resto: righe aperte non usate da nessun punto (le note per ultime; Mixerini in una voce sola: sono regole di chi le ha)
  const resto: EventoControllato["altri_aperti"] = [];
  const ordine = Object.keys(righe).sort((a, b) => Number(a === "note") - Number(b === "note"));
  for (const k of ordine) {
    const aperte = righe[k].filter((r) => r.stato === "aperta" && !ctx.consumate.has(r));
    if (!aperte.length) continue;
    if (k === "mixerini") resto.push({ sezione: k, righe: aperte.length, dati_utente: { riga: pulisciTesto(aperte[0].testo, SOGLIE.tetto_riga) } });
    else for (const r of aperte) resto.push({ sezione: k, dati_utente: { riga: pulisciTesto(r.testo, SOGLIE.tetto_riga) } });
  }
  const dal_luogo = (ev.dal_luogo ?? []).slice(0, 3).map((x) => ({ data: x.data, sezione: x.sezione, dati_utente: { estratto: pulisciTesto(x.estratto ?? "", SOGLIE.tetto_riga) } }));
  const palcoOut: Record<string, unknown> = palco && haPalco
    ? { voto: palco.voto, errori: palco.errori, avvisi: palco.avvisi, musicisti: palco.musicisti, pedane: palco.pedane, rimando: "controlla_disposizione" }
    : { presente: false };
  const riepilogo = {
    ok: punti.filter((x) => x.esito === "ok").length, manca: punti.filter((x) => x.esito === "manca").length,
    da_chiarire: punti.filter((x) => x.esito === "da_chiarire").length, n_a: punti.filter((x) => x.esito === "n_a").length,
    scade: punti.filter((x) => (x.esito === "manca" || x.esito === "da_chiarire") && (x.urgenza === "scade" || x.urgenza === "scaduta")).length,
  };
  return {
    id: ev.id, ...(dataEv ? { data: dataEv, giorno: giornoSettimana(dataEv) } : {}), tra_giorni: tra, controllo_di_oggi: controlloDiOggi(tra),
    dati_utente: { ...(ev.titolo ? { titolo: pulisciTesto(ev.titolo, 120) } : {}), ...(ev.luogo ? { luogo: pulisciTesto(ev.luogo, 120) } : {}) },
    riepilogo, punti, palco: palcoOut,
    ok: punti.filter((x) => x.esito === "ok").map((x) => x.p), n_a: punti.filter((x) => x.esito === "n_a").map((x) => ({ p: x.p, perche: x.perche ?? "" })),
    altri_aperti: resto.slice(0, SOGLIE.tetto_altri_aperti), non_controllabili: NON_CONTROLLABILI, dal_luogo, regole_mie: [],
  };
}

/** i punti da mostrare: con `id` tutti quelli che non sono ok (con `tutti` anche gli ok, una riga ciascuno, senza prova); senza `id` solo scade/scaduta/ora, al massimo 6 */
export function puntiDaMostrare(e: EventoControllato, conId: boolean, tutti: boolean): Punto[] {
  const ordinati = [...e.punti].sort((a, b) => RANGO_URGENZA[a.urgenza] - RANGO_URGENZA[b.urgenza] || RANGO_ESITO[a.esito] - RANGO_ESITO[b.esito] || numeroP(a.p) - numeroP(b.p));
  const aperti = ordinati.filter((x) => x.esito === "manca" || x.esito === "da_chiarire");
  if (!conId) return aperti.filter((x) => x.urgenza === "scaduta" || x.urgenza === "scade" || x.urgenza === "ora").slice(0, SOGLIE.tetto_punti_senza_id);
  const oks = tutti ? ordinati.filter((x) => x.esito === "ok").map((x) => ({ ...x, parti: x.parti.map(({ prova: _p, ...r }) => r) })) : [];
  return [...aperti, ...oks];
}

/** la forma della risposta per un evento: con `id` completa, senza `id` compatta (niente ok, n_a, altri aperti, dal luogo) */
export function eventoInUscita(e: EventoControllato, conId: boolean, tutti: boolean): Record<string, unknown> {
  const base: Record<string, unknown> = {
    id: e.id, ...(e.data ? { data: dataIt(e.data), giorno: e.giorno } : {}), tra_giorni: e.tra_giorni ?? undefined, controllo_di_oggi: e.controllo_di_oggi,
    dati_utente: e.dati_utente, riepilogo: e.riepilogo, punti: puntiDaMostrare(e, conId, tutti), palco: e.palco,
  };
  if (conId) Object.assign(base, { ok: e.ok, n_a: e.n_a, altri_aperti: e.altri_aperti, non_controllabili: e.non_controllabili, dal_luogo: e.dal_luogo, regole_mie: e.regole_mie });
  return base;
}

/** tetto della risposta con `id` (12 KB): si tagliano prima `altri_aperti` e `dal_luogo`, poi le prove (`troncato: true`) */
export function taglia(risposta: Record<string, unknown>, tetto = SOGLIE.tetto_risposta_byte): Record<string, unknown> {
  const misura = (o: unknown) => new TextEncoder().encode(JSON.stringify(o)).length;
  if (misura(risposta) <= tetto) return risposta;
  const r = JSON.parse(JSON.stringify(risposta)) as { eventi?: Record<string, unknown>[]; troncato?: boolean } & Record<string, unknown>;
  r.troncato = true;
  const passi: ((e: Record<string, unknown>) => void)[] = [
    (e) => { e.altri_aperti = []; },
    (e) => { e.dal_luogo = []; },
    (e) => { for (const p of (e.punti as Punto[]) ?? []) for (const x of p.parti) delete x.prova; },
    (e) => { const p = (e.punti as Punto[]) ?? []; while (p.length > 3 && misura(r) > tetto) p.pop(); },
  ];
  for (const passo of passi) {
    for (const e of r.eventi ?? []) passo(e);
    if (misura(r) <= tetto) break;
  }
  return r;
}
export { sommaGiorni };
