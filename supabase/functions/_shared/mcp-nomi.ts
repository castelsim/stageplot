// supabase/functions/_shared/mcp-nomi.ts
//
// I NOMI CHE L'EDITOR RISCRIVE ALL'APERTURA (29/12/2026). Modulo PURO, copia di LABEL_MIGRATE, nomeRiscritto e nomeScritto dell'app (parità in test/engines.test.mjs).
// Il nome salvato è quello intero («Corno 1»); la sigla («Cor 1») la calcola il disegno. Le vecchie etichette automatiche erano sigle e l'editor le riscrive a ogni apertura:
// un nome chiesto da una persona, uguale a una di quelle, porta `nomeFisso: true` e resta com'è.

/** APP LABEL_MIGRATE */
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
  percussioni: [["Congas + bongos","Percussioni"]],
  grancassa: [["Gran cassa sinfonica","Gran cassa"]], kickdrum: [["Cassa (kick)","Cassa"]], piatto: [["Piatto sospeso","Piatto"]],
  piatticoppia: [["Piatti a due","Piatti"]], campane: [["Campane tubolari","Campane"]], tamtam: [["Tam-tam (gong)","Tam-tam"]], marimba: [["Marimba 5 ottave","Marimba"]],
  timpani: [["Timpani (set 4)","Timpani"]], timpani3: [["Timpani ×3","Timpani"]], timpani2: [["Timpani ×2","Timpani"]],
  direttore: [["Direttore 1","Direttore"],["M°","Direttore"]],
};

/** APP nomeRiscritto: il nome che l'editor metterebbe al posto di `nome`, o `nome` stesso */
export function nomeRiscritto(tipo: string, nome: string): string {
  for (const [da, a] of Object.prototype.hasOwnProperty.call(NOMI_RISCRITTI, tipo) ? NOMI_RISCRITTI[tipo] : []) {
    if (nome === da) return a;
    const m = new RegExp("^" + da.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s+(\\d+)$").exec(nome);
    if (m) return a + " " + m[1];
  }
  return nome;
}
/** APP nomeScritto: il segno c'è solo sui nomi che l'editor riscriverebbe */
export function nomeScritto(e: Record<string, unknown>): void {
  const tocca = [e.label, e.label2].some((n) => typeof n === "string" && nomeRiscritto(String(e.type), n) !== n);
  if (tocca) e.nomeFisso = true; else delete e.nomeFisso;
}
