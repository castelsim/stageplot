// supabase/functions/_shared/app-esempi.ts
//
// Un concerto INVENTATO com'è nel database, per le prove di `app-leggi` e per gli esempi del contratto. Persone, luoghi e numeri non esistono.
// `PROIBITE` = ciò che non deve mai arrivare a chi non è titolare: ognuna di queste parole è scritta in più punti, anche dove non dovrebbe stare.
import SCHEMA from "./app-contratto.schema.json" with { type: "json" };

export const CONCERTO = "3f0c1d52-7a7e-4b0e-9a51-0d6f5a1c2e10", SENZA_DATA = "3f0c1d52-7a7e-4b0e-9a51-0d6f5a1c2e11";
export const TITOLARE = "00000000-0000-4000-8000-0000000000a1", COLLABORATORE = "00000000-0000-4000-8000-0000000000b1";
export const PROIBITE = ["333 0000001", "3330000001", "AB123CD", "350", "cachet", "montacarichi", "marta@", "ada@", "tommaso@", "Elvio Prova", "Serve un sostituto"];
export const TAB = "| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n";
const riga = (...c: string[]) => `| ${c.join(" | ")} |`;

export const CONVOCAZIONI = TAB + [
  riga("11:00", "Scarico e montaggio", "", "Ingresso sul retro", ""), riga("14:30", "Band a leggio", "", "", ""), riga("17:00", "Prova generale", "", "", ""),
  riga("19:00", "Cena", "", "", ""), riga("20:00", "Apertura porte", "", "", ""), riga("21:00", "Concerto", "", "", ""), riga("da chiarire", "Smontaggio", "", "", ""),
].join("\n");
export const PASTI = "Cena: 19:30, 8 persone, la fornisce il teatro";
export const LOGISTICA = "Scarico: ingresso sul retro\nParcheggio: piazzale del teatro, 4 posti\nReferente: Elvio Prova, 333 0000001\nTarga furgone: AB123CD";
export const NOTE = "- 12/01/2027 09:30 — Chiedere al custode la chiave del montacarichi\n- 13/01/2027 18:00 — Il cachet del fonico è 350 euro";

const BRANI: [string, string, string?][] = [["brano", "Apertura", "Strumentale"], ["brano", "Neve sui tetti"], ["brano", "La strada di casa"], ["brano", "Lettera da Montelago", "Chitarra sola all’inizio"], ["brano", "Fiato corto", "Contrabbasso, non basso"], ["brano", "Il treno delle sei"],
  ["intervento", "Intervento del sindaco", "3 minuti, al microfono della voce"], ["brano", "Mezza luna", "Chitarra e voce"], ["brano", "Acqua ferma", "Contrabbasso"], ["brano", "Tre finestre", "Voce e tastiera"], ["brano", "Passo lento"], ["brano", "Aria da nord", "Tutti"], ["brano", "Ultima corsa"], ["bis", "Canzone del ritorno"], ["bis", "Buonanotte, neve"]];
export const SCALETTA = BRANI.map(([tipo, titolo, note_fonico]) => ({ tipo, titolo, ...(note_fonico ? { note_fonico } : {}) }));
let n = 0;
export const SCALETTA_MD = "| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n" + BRANI.map(([tipo, titolo, nota]) => riga(tipo === "intervento" ? "" : String(++n), tipo === "intervento" ? "▸ Intervento · " + titolo : titolo + (tipo === "bis" ? " (BIS)" : ""), "", nota ?? "")).join("\n");
export const ORGANICO = [["Voce", "Ugo Prova"], ["Chitarra", "Pia Finta"], ["Basso e contrabbasso", "Nino Prova"], ["Tastiera", "Ada Finta"], ["Batteria", "Ezio Finto"]].map(([ruolo, nome]) => ({ ruolo, nome, stato: "confermato" }));
export const ELEMENTI = [
  { id: "a", type: "cantante", x: 400, y: 480, rot: 0, persona: "Ugo Prova", leggio: true }, { id: "b", type: "chitarrista", x: 560, y: 400, rot: 0, persona: "Pia Finta", leggio: true }, { id: "c", type: "contrabbasso", x: 410, y: 160, rot: 0, persona: "Nino Prova", leggio: true },
  { id: "d", type: "batteria", x: 690, y: 200, rot: 0, persona: "Ezio Finto", label: "tel 333 0000001" },
  ...[[400, 560], [560, 470], [410, 240], [690, 290], [110, 320]].map(([x, y], i) => ({ id: "w" + i, type: "wedge", x, y, rot: 0 })),
];
const stato = (versione: number) => ({ titolo: "Note d’inverno", variante: "Quintetto", versione, evDate: "2027-01-16", evTime: "21:00", luogo: "Teatro di Montelago", stage: { w: 800, d: 600 }, items: ELEMENTI, rider: { note: "Serve un sostituto" }, contacts: [{ name: "Elvio Prova", contact: "333 0000001" }] });
export const DOCUMENTO = { active: "V2", variants: [{ id: "V1", name: "Quintetto, versione 1", state: stato(1) }, { id: "V2", name: "Quintetto, versione 2", state: stato(2) }] };

export const SEZIONI = { info: "Data: 16/01/2027\nOra: 21:00\nLuogo: Teatro di Montelago", convocazioni: CONVOCAZIONI, pasti: PASTI, logistica: LOGISTICA, note: NOTE };
/** come lo dà `app_leggi_per` */
export const PROPRIO = {
  id: CONCERTO, titolo: "Note d’inverno", modificato: "2027-01-14T09:15:00.123+00:00", revisione: 41, evento: { data: "2027-01-16", ora: "21:00", fonte_data: "documento+scheda" }, luogo: "Teatro di Montelago", ev_date: "2027-01-16", ev_time: "21:00",
  sezioni: SEZIONI, scaletta: SCALETTA, organico: ORGANICO, versioni: [{ id: "V1", nome: "Quintetto, versione 1", attiva: false, w: 800, d: 600 }, { id: "V2", nome: "Quintetto, versione 2", attiva: true, w: 800, d: 600 }], elementi: ELEMENTI,
  collaboratori: [{ id: "9b7f2c10-0000-4000-8000-000000000001", email: "tommaso@esempio.test", nome: "Tommaso Riva", livello: "propone", parti: ["palco", "orari", "scaletta", "pasti", "logistica"], stato: "attivo" }, { id: "9b7f2c10-0000-4000-8000-000000000002", email: "ada@esempio.test", nome: null, livello: "guarda", parti: ["palco", "orari", "scaletta"], stato: "invitato" }],
};
export const PROPRI = { ok: true, titolare: { nome: "Marta Conti", email: "marta@esempio.test" }, condivisi: true, in_piu: false, concerti: [PROPRIO], senza_giorno: [{ id: SENZA_DATA, titolo: "Serata al Circolo", due_date: false }] };
/** come lo dà `cnd_dati`, ma con TUTTE le sezioni, anche quelle che il database non manderebbe: il filtro deve bastare da solo */
export const CONDIVISO = (parti: string[], sezioni: Record<string, string> = {}) => ({
  ok: true, segno: "s1", titolare: { nome: "Marta Conti", email: "marta@esempio.test" }, titolo: "Note d’inverno", livello: "guarda", parti, ancora: "V1", ancora_gruppo: "", documento: DOCUMENTO,
  eventi: Object.fromEntries(["V1", "V2"].map((v) => [v, { data: "2027-01-16", ora: "21:00", luogo: "Teatro di Montelago", data_da_chiarire: false, ora_da_chiarire: false }])), planimetria: null,
  sezioni: { ...SEZIONI, scaletta: SCALETTA_MD, organico: "| Ruolo | Nome |\n|---|---|\n| Voce | Ugo Prova |", ...sezioni }, scaletta_note: true,
});

type Rec = Record<string, unknown>;
// ───────── validatore piccolo: solo le parole che lo schema usa; una parola nuova ferma la prova invece di passare in silenzio
const CONOSCIUTE = new Set(["$schema", "$id", "$ref", "$defs", "title", "description", "type", "const", "enum", "pattern", "properties", "required", "additionalProperties", "items"]);
export function sbagli(x: unknown, s: Rec = SCHEMA as Rec, dove = "$"): string[] {
  for (const k of Object.keys(s)) if (!CONOSCIUTE.has(k)) throw new Error("parola dello schema non controllata: " + k);
  const out: string[] = [];
  if (typeof s.$ref === "string") out.push(...sbagli(x, (SCHEMA.$defs as unknown as Record<string, Rec>)[s.$ref.replace("#/$defs/", "")], dove));
  if ("const" in s && x !== s.const) out.push(`${dove}: non è ${s.const}`);
  if (Array.isArray(s.enum) && !s.enum.includes(x)) out.push(`${dove}: «${x}» fuori elenco`);
  if (s.type) {
    const t = x === null ? "null" : Array.isArray(x) ? "array" : Number.isInteger(x) ? "integer" : typeof x, ammessi = [s.type].flat() as string[];
    if (!ammessi.includes(t) && !(t === "integer" && ammessi.includes("number"))) return [...out, `${dove}: ${t} invece di ${ammessi}`];
  }
  if (typeof s.pattern === "string" && typeof x === "string" && !new RegExp(s.pattern).test(x)) out.push(`${dove}: «${x}» non rispetta la forma`);
  if (Array.isArray(x) && s.items) x.forEach((y, i) => out.push(...sbagli(y, s.items as Rec, `${dove}[${i}]`)));
  if (x && typeof x === "object" && !Array.isArray(x)) {
    const p = (s.properties ?? {}) as Record<string, Rec>;
    for (const k of (s.required ?? []) as string[]) if (!(k in x)) out.push(`${dove}: manca ${k}`);
    for (const [k, v] of Object.entries(x)) if (p[k]) out.push(...sbagli(v, p[k], `${dove}.${k}`)); else if (s.additionalProperties === false) out.push(`${dove}: «${k}» non è nel contratto`);
  }
  return out;
}
