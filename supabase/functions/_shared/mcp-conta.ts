// supabase/functions/_shared/mcp-conta.ts
//
// SERVER MCP — `conta_evento`: quanti musicisti e quanto materiale in un evento, per sezione. Modulo PURO.
// Qui stanno SOLO i nomi delle sezioni (quale tipo del palco e quale ruolo dell'Organico vanno dove): ogni numero del palco esce da
// `controlla` (mcp-controlli.ts) lanciato sugli elementi di quella sezione, con le stesse regole di leggii, sedie e sgabelli dell'app.
import { controlla, type Controllo, eGradino, GRUPPI, type InputControllo, TABELLE } from "./mcp-controlli.ts";
import { celleTabella } from "./mcp-eventi.ts";
import { piega } from "./mcp-punti.ts";

export const SEZIONI_CONTA = [
  "violino_1", "violino_2", "violino", "viola", "violoncello", "contrabbasso", "flauto", "oboe", "clarinetto", "fagotto", "sax",
  "corno", "tromba", "trombone", "tuba", "arpa", "tastiere", "fisarmonica", "chitarra", "basso", "batteria", "percussioni", "voci", "altro", "direttore", "non_assegnato",
] as const;
export type SezioneConta = (typeof SEZIONI_CONTA)[number];

const TIPI_SEZIONE: Partial<Record<SezioneConta, string[]>> = {
  violino_1: ["musViolino1", "vln1x2"], violino_2: ["musViolino2", "vln2x2"], viola: ["violapost", "musViola", "violax2"],
  violoncello: ["violoncello", "musVioloncello", "cellix2"], contrabbasso: ["contrabbasso", "musContrabbasso", "cbx2"],
  flauto: ["flauto", "musFlauto"], oboe: ["oboe", "musOboe"], clarinetto: ["clarinetto", "musClarinetto"], fagotto: ["fagotto", "musFagotto"],
  sax: ["saxalto", "saxtenore", "saxbaritono", "musSaxAlto", "musSaxTenore", "musSaxBaritono"],
  corno: ["corno", "musCorno"], tromba: ["tromba", "musTromba"], trombone: ["trombone", "musTrombone", "musTromboneBasso"], tuba: ["tuba", "musTuba"], arpa: ["arpa", "musArpa"],
  tastiere: ["tastiera", "stagepiano", "doppiatastiera", "grancoda", "mezzacoda", "pianoverticale", "organohammond", "organoconsole", "clavicembalo", "celesta", "leslie", "keysamp", "controllermidi", "moogsub37", "musTastiera", "musPianoGranCoda", "musPianoMezzaCoda", "panchetta"],
  fisarmonica: ["musFisarmonica"], chitarra: ["gtstand", "gtacustica", "musChitAcustica", "musChitClassica", "musChitElettrica", "comboamp", "stack"],
  basso: ["bassstand", "bassamp", "musBasso"],
  batteria: ["batteria", "batteristaR", "musBatteria", "edrums", "kickR", "kickdrum", "snareR", "rullante", "rideR", "crashR", "floorR", "tomR", "tomdrum", "hihat", "hihatKR", "stoolR", "drumshield", "paraventobatt"],
  voci: ["cantante", "corista"], altro: ["relatore", "attore", "moderatore", "theremin", "omnichord"], direttore: ["direttore", "musDirettore"],
};
const DI_TIPO = new Map<string, SezioneConta>(Object.entries(TIPI_SEZIONE).flatMap(([s, l]) => l!.map((t) => [t, s as SezioneConta] as const)));
export function sezioneDiElemento(tipo: string, vsec: unknown): SezioneConta {
  if (tipo === "vlnpost") return vsec === 2 ? "violino_2" : "violino_1";
  const s = DI_TIPO.get(tipo);
  if (s) return s;
  return Object.prototype.hasOwnProperty.call(TABELLE, tipo) && TABELLE[tipo].cat === "Batteria e percussioni" ? "percussioni" : "non_assegnato";
}

/** l'ordine conta: «corno inglese» prima di «corno», «contrabbasso» e «trombone basso» prima di «basso», «sax tenore» prima di «tenore» */
const RUOLI: [SezioneConta, RegExp][] = [
  ["direttore", /direttor|conductor|maestro/],
  ["violino_2", /\b(violin[oi]?|vl?n)\b.*(\bii\b|\b2|\bsecond)|(\bsecond\w*|\b2°?)\s+violin/],
  ["violino_1", /\b(violin[oi]?|vl?n)\b.*(\bi\b|\b1|\bprim|\bfirst\b)|(\bprim\w*|\bfirst|\b1°?)\s+violin|spalla|concertmaster/],
  ["violino", /violin|\bvl?n\b/], ["viola", /\bviol[ae]\b/], ["violoncello", /cell[oi]|violoncell/], ["contrabbasso", /contrabbass|contrabass|double bass/],
  ["sax", /\bsax|saxophon/], ["trombone", /trombon/], ["tromba", /tromb[ae]\b|trumpet|flicorn|flugel/], ["tuba", /\btuba\b|bombardin|eufoni|euphoni/],
  ["oboe", /\boboe|corno inglese|english horn|cor anglais/], ["corno", /\bcorn[oi]\b|\bhorns?\b/], ["flauto", /flaut|flute|ottavino|piccolo/],
  ["clarinetto", /clarin/], ["fagotto", /fagott|bassoon/], ["arpa", /\barp[ae]\b|\bharp/], ["fisarmonica", /fisarmonic|accordion/],
  ["chitarra", /chitarr|guitar/], ["voci", /\bvoc[ei]\b|voice|vocal|cantant|singer|corist|\bcoro\b|choir|soprano|contralto|tenor|baritono|solist/],
  ["basso", /\bbass[oi]?\b|bass guitar/], ["batteria", /batteri|\bdrum/], ["percussioni", /percussion|timpan|vibrafon|marimba|xilofon/],
  ["tastiere", /tastier|keyboard|\bpian|organ\w*|synth/],
];
export function sezioneDiRuolo(ruolo: string): SezioneConta {
  const t = piega(ruolo).split(/[/+,]/)[0].trim();
  return RUOLI.find(([, re]) => re.test(t))?.[0] ?? "altro";
}
/** un doppio ruolo («Oboe / corno inglese») è UNA persona: conta sotto il primo, il filtro la trova con ognuno */
const sezioniDelRuolo = (ruolo: string): SezioneConta[] => [...new Set(ruolo.split(/[/+,]/).map((p) => p.trim()).filter(Boolean).map(sezioneDiRuolo))];

const VIOLINI: SezioneConta[] = ["violino_1", "violino_2", "violino"];
const ARCHI: SezioneConta[] = [...VIOLINI, "viola", "violoncello", "contrabbasso"];
const LEGNI: SezioneConta[] = ["flauto", "oboe", "clarinetto", "fagotto", "sax"];
const OTTONI: SezioneConta[] = ["corno", "tromba", "trombone", "tuba"];
const FAMIGLIE: [RegExp, SezioneConta[]][] = [
  [/^(violini|violins|violino|violin)$/, VIOLINI], [/^(archi|strings?)$/, ARCHI], [/^(legni|woodwinds?)$/, LEGNI], [/^(ottoni|brass)$/, OTTONI],
  [/^(fiati|winds?)$/, [...LEGNI, ...OTTONI]], [/^(ritmica|rhythm( section)?|band)$/, ["batteria", "basso", "chitarra", "tastiere"]],
  [/^(percussioni|percussion)$/, ["percussioni"]], [/^(voci|vocals|cantanti|singers|coro|choir)$/, ["voci"]],
];
/** `filtro` che nomina un oggetto («leggii», «spie»): non è una sezione, si risponde col materiale di tutti */
export const filtroOggetto = (filtro: string): boolean =>
  /^(leggi[oi]?|(music )?stands?|sedi[ae]|chairs?|sgabell[oi]|stools?|pedan[ae]|risers?|gradin[oi]|microfon[oi]|mics?|microphones?|ast[ae]|(mic|microphone) stands?|di( box(es)?)?|spi[ae]|wedges?|in[- ]?ears?|iem|ascolt[oi]|monitors?|pres[ae]|sockets?|materiale|gear)$/.test(piega(filtro).trim().replace(/\s+/g, " "));

/** le sezioni chieste con `filtro` (italiano o inglese); null = non riconosciuto */
export function filtroSezioni(filtro: string): SezioneConta[] | null {
  const t = piega(filtro).trim().replace(/\s+/g, " ");
  const f = FAMIGLIE.find(([re]) => re.test(t));
  if (f) return f[1];
  const s = sezioneDiRuolo(t);
  return s === "altro" ? null : [s];
}

// ── Organico ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export type Persona = { ruolo: string; nome: string; nota: string; quanti: number; aperto: boolean; assente: boolean; da_chiarire: boolean; sezioni: SezioneConta[] };
export type FonteNomi = "organico" | "vuoto" | "testo_libero" | "non_letto";
const APERTO = /^(|—|–|-|\?+|da chiarire|da definire|tbd|n\.?d\.?)$/;
/** la sezione Organico (tabella `Ruolo | Nome | Note`, anche quando è lo specchio dello spazio) */
export function leggiOrganico(testo: string | null): { fonte: FonteNomi; persone: Persona[] } {
  if (testo === null) return { fonte: "non_letto", persone: [] };
  const persone: Persona[] = [];
  let righe = 0;
  for (const r of testo.split("\n")) {
    const c = celleTabella(r);
    if (!c || /^[\s:-]*$/.test(c.join(""))) continue;
    if (piega(c[0] ?? "") === "ruolo") continue;
    const [ruolo = "", nome = "", nota = ""] = c;
    if (!ruolo && !nome) continue;
    righe++;
    const n = piega(nota), q = /(\d{1,2})\s*persone/.exec(n);
    persone.push({
      ruolo, nome, nota, quanti: q ? Math.max(1, Number(q[1])) : 1, aperto: APERTO.test(piega(nome).trim()),
      assente: /(^|·)\s*assente\b/.test(n), da_chiarire: n.includes("da chiarire") || piega(nome).includes("da chiarire"), sezioni: sezioniDelRuolo(ruolo),
    });
    if (!persone[persone.length - 1].sezioni.length) persone[persone.length - 1].sezioni = ["altro"];
  }
  return righe ? { fonte: "organico", persone } : { fonte: testo.trim() ? "testo_libero" : "vuoto", persone };
}

/** le righe della Logistica che dicono chi porta il materiale: si riportano, non si interpretano */
export function righeChiPorta(testo: string): string[] {
  return testo.split("\n").map((r) => r.trim())
    .filter((r) => /\b(porta|portano|portiamo|portate|a carico|fornisc\w*|fornit\w*|fornitur\w*|noleggi\w*|service|caric[ao]\w*)\b/.test(piega(r)) && !/^\|[\s:|-]+\|$/.test(r))
    .slice(0, 6).map((r) => r.replace(/•+(\s*\d{4})?/g, "•••").slice(0, 200));
}

// ── conti ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const ASTE = new Set<string>([...GRUPPI.microfoniAsta, ...GRUPPI.microfoniAlti]);
const DI = new Set<string>(GRUPPI.di), PEDANE = new Set<string>(GRUPPI.pedane), ASCOLTI = new Set<string>([...GRUPPI.spie, ...GRUPPI.inEar]);
const PRESA = /^(presa|corrente$|ciabatta$|distro|quadro$)/;

export type Voci = { persone?: number; direttore?: number; leggii: number; leggii_direttore: number; sedie: number; sgabelli: number; pedane: number; gradini: number; microfoni_disegnati: number; aste_disegnate: number; di_disegnate: number; ascolti_disegnati: number; prese_disegnate: number };
type Elemento = Record<string, unknown>;
export type GruppoPedane = { w: number; d: number; h?: number; n: number };
function pedaneRaggruppate(elementi: Elemento[], gradini: boolean): GruppoPedane[] {
  const m = new Map<string, GruppoPedane>();
  for (const e of elementi) {
    const tipo = String(e.tipo);
    if (!PEDANE.has(tipo)) continue;
    const num = (v: unknown, pred?: number) => typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.round(v) : pred;
    const w = num(e.w, TABELLE[tipo]?.w)!, d = num(e.d, TABELLE[tipo]?.d)!, h = num(e.h);
    if (eGradino(w, d) !== gradini) continue;
    const k = `${w}x${d}x${h ?? ""}`, g = m.get(k);
    if (g) g.n++; else m.set(k, { w, d, ...(h ? { h } : {}), n: 1 });
  }
  return [...m.values()].sort((a, b) => b.n - a.n || b.w - a.w || (a.h ?? 0) - (b.h ?? 0));
}

export type ContiPalco = {
  sezioni: Map<SezioneConta, { persone: number; direttore: number; voci: Voci }>;
  pedane: GruppoPedane[]; gradini: GruppoPedane[]; ascolti: Record<string, number>;
};
/** il palco diviso per sezione: per ogni sezione i numeri sono quelli di `controlla` sui soli suoi elementi */
export function contaPalco(elementi: Elemento[], ingresso: InputControllo, scelte: readonly SezioneConta[] | null, fc: (i: InputControllo) => Controllo = controlla): ContiPalco {
  const gruppi = new Map<SezioneConta, number[]>();
  elementi.forEach((e, i) => {
    const s = sezioneDiElemento(String(e.tipo ?? ""), e.vsec);
    if (scelte && !scelte.includes(s)) return;
    (gruppi.get(s) ?? gruppi.set(s, []).get(s)!).push(i);
  });
  const sezioni: ContiPalco["sezioni"] = new Map();
  const tenuti: Elemento[] = [];
  for (const s of SEZIONI_CONTA) {
    const indici = gruppi.get(s);
    if (!indici) continue;
    const loro = indici.map((i) => elementi[i]);
    tenuti.push(...loro);
    const k = fc({ ...ingresso, items: indici.map((i) => ingresso.items![i]), omessi: 0 }).conti;
    const quanti = (ok: (t: string) => boolean) => loro.filter((e) => ok(String(e.tipo))).length;
    sezioni.set(s, {
      // le persone come il livello «Musicisti» dell'app: uno strumento senza esecutore (`muto`: tam-tam, tom, gran cassa…) non è un percussionista
      persone: (k.persone ?? 0) - quanti((t) => TABELLE[t]?.muto === 1), direttore: k.direttore ?? 0,
      voci: {
        leggii: (k.leggii ?? 0) + (k.leggio_direttore ?? 0), leggii_direttore: k.leggio_direttore ?? 0, sedie: k.sedie ?? 0, sgabelli: k.sgabelli ?? 0,
        pedane: k.pedane ?? 0, gradini: quanti((t) => PEDANE.has(t)) - (k.pedane ?? 0), microfoni_disegnati: k.microfoni ?? 0,
        aste_disegnate: quanti((t) => ASTE.has(t)), di_disegnate: quanti((t) => DI.has(t)), ascolti_disegnati: k.ascolti ?? 0, prese_disegnate: quanti((t) => PRESA.test(t)),
      },
    });
  }
  const ascolti: Record<string, number> = {};
  for (const e of tenuti) if (ASCOLTI.has(String(e.tipo))) ascolti[String(e.tipo)] = (ascolti[String(e.tipo)] ?? 0) + 1;
  return { sezioni, pedane: pedaneRaggruppate(tenuti, false), gradini: pedaneRaggruppate(tenuti, true), ascolti };
}
