// N12_sem_3 (25/12/2026): i tre strumenti che non esistono più e lo strumento che ne ha preso il posto. Serve solo ai test che confrontano `tools/list` con le fixture di main
// PRIMA di N12_sem_3: lo schema vecchio di `esporta_stageplot`/`esporta_scheda` si confronta con `esporta`, quello di `cronologia_scheda` con `leggi_scheda`
// (le regole «solo additivo» valgono ancora: l'uscita e l'ingresso di prima devono stare dentro quelli nuovi).
export const SOSTITUTO: Record<string, string> = { esporta_stageplot: "esporta", esporta_scheda: "esporta", cronologia_scheda: "leggi_scheda" };
/** i nomi che le fixture di prima conoscono e che oggi sono rimossi */
export const RIMOSSI = Object.keys(SOSTITUTO);
/** `cronologia_scheda` aveva `revisioni` obbligatorio; in `leggi_scheda` è facoltativo (le altre risposte non lo portano): lo schema di uscita non è confrontabile, chi aveva il vecchio nome riceve un errore che dice il nuovo */
export const USCITA_NON_CONFRONTABILE = ["cronologia_scheda"];
/** il nome che oggi risponde per un nome di prima */
export const oggi = (nome: string): string => SOSTITUTO[nome] ?? nome;
/** l'elenco dei nomi di prima come sarebbe oggi (senza doppioni, ordinato) */
export const nomiOggi = (vecchi: { name: string }[]): string[] => [...new Set(vecchi.map((t) => oggi(t.name)))].sort();

/** gli strumenti nati DOPO le fixture: i confronti byte per byte con main li escludono (il resto dell'elenco deve restare identico); la loro prova sta nel test del lotto */
export const AGGIUNTI = ["conta_evento"];   // 25/12/2026, mcp-conta.test.ts
export const senzaAggiunti = <T extends { name: string }>(t: T[]): T[] => t.filter((x) => !AGGIUNTI.includes(x.name));

const senzaDescr = (k: string, x: unknown) => (k === "description" && typeof x === "string" ? undefined : x);
/**
 * N12_sem_3: l'ingresso di uno strumento di prima può solo ALLARGARSI: ogni proprietà di prima c'è ancora con lo stesso tipo (descrizioni a parte),
 * nessun obbligatorio nuovo, `additionalProperties` uguale. Le proprietà nuove sono libere (es. `cronologia` e `quante` su leggi_scheda).
 */
// deno-lint-ignore no-explicit-any
export function ingressoSoloAggiunte(vecchio: any, nuovo: any, percorso: string): string[] {
  const errori: string[] = [];
  if (nuovo === undefined) return [`${percorso}: sparito`];
  if (JSON.stringify(vecchio, senzaDescr) === JSON.stringify(nuovo, senzaDescr)) return errori;
  if (vecchio?.properties || nuovo?.properties) {
    if (JSON.stringify(nuovo.additionalProperties) !== JSON.stringify(vecchio.additionalProperties)) errori.push(`${percorso}: additionalProperties è cambiato`);
    for (const r of nuovo.required ?? []) if (!(vecchio.required ?? []).includes(r)) errori.push(`${percorso}: nuovo ingresso obbligatorio «${r}»`);
    for (const [k, v] of Object.entries(vecchio.properties ?? {})) errori.push(...ingressoSoloAggiunte(v, nuovo.properties?.[k], `${percorso}.${k}`));
    return errori;
  }
  // deno-lint-ignore no-explicit-any
  const tipiNuovi = nuovo.anyOf ? nuovo.anyOf.map((b: any) => b.type) : [nuovo.type];
  if (!tipiNuovi.includes(vecchio.type)) errori.push(`${percorso}: il tipo dell'ingresso è cambiato (${vecchio.type} → ${tipiNuovi.join("|")})`);
  return errori;
}

/**
 * N12_sem_3: l'uscita di uno strumento di prima può solo CRESCERE (i client tengono in memoria lo schema di quando si sono collegati): stessi tipi, ogni proprietà e ogni `required`
 * di prima restano, anche dentro oggetti e liste; i campi nuovi sono liberi ma mai obbligatori. Restituisce l'elenco delle violazioni (vuoto = va bene).
 */
// deno-lint-ignore no-explicit-any
export function uscitaSoloAggiunte(vecchio: any, nuovo: any, percorso: string): string[] {
  const errori: string[] = [];
  if (nuovo === undefined) return [`${percorso}: sparito`];
  if (vecchio?.properties || nuovo?.properties) {
    if (JSON.stringify(nuovo.additionalProperties) !== JSON.stringify(vecchio.additionalProperties)) errori.push(`${percorso}: additionalProperties è cambiato`);
    for (const r of vecchio.required ?? []) if (!(nuovo.required ?? []).includes(r)) errori.push(`${percorso}: «${r}» non più obbligatorio`);
    for (const r of nuovo.required ?? []) if (!(vecchio.required ?? []).includes(r)) errori.push(`${percorso}: nuovo campo obbligatorio «${r}»`);
    for (const [k, v] of Object.entries(vecchio.properties ?? {})) errori.push(...uscitaSoloAggiunte(v, nuovo.properties?.[k], `${percorso}.${k}`));
  } else if (vecchio?.items) errori.push(...uscitaSoloAggiunte(vecchio.items, nuovo.items, percorso + "[]"));
  else if (JSON.stringify(nuovo, senzaDescr) !== JSON.stringify(vecchio, senzaDescr)) errori.push(`${percorso}: il tipo è cambiato`);
  return errori;
}
