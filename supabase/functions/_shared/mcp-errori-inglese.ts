// MCP P2 (D8): l'SQL della scheda e degli spazi dà le righe d'errore in italiano; il connettore parla inglese. Si traducono le righe note
// (le migrazioni non si toccano), il resto passa com'è. Le intestazioni delle tabelle restano quelle FISSE, in italiano.
const OPERAZIONI: Record<string, string> = { aggiungi: "add", cambia: "change", togli: "remove", sposta: "move" };
const op = (o: string) => `${OPERAZIONI[o]} (${o})`;
const REGOLE: [RegExp, (...m: string[]) => string][] = [
  [/^riga (\d+): deve cominciare e finire con \|$/, (n) => `row ${n}: must start and end with |`],
  [/^riga (\d+): intestazione attesa (.*)$/, (n, x) => `row ${n}: expected header ${x}`],
  [/^riga (\d+): serve la riga dei trattini \((.*)\) con lo stesso numero di colonne$/, (n, x) => `row ${n}: the dashes row (${x}) with the same number of columns is required`],
  [/^riga (\d+): attese (\d+) colonne, trovate (\d+)$/, (n, a, t) => `row ${n}: expected ${a} columns, found ${t}`],
  [/^tabella: oltre (\d+) righe$/, (n) => `table: more than ${n} rows`],
  [/^(testo|nota): oltre (\d+) caratteri$/, (c, n) => `${c === "nota" ? "note" : "text"}: more than ${n} characters`],
  [/^(testo|nota): contiene numeri oscurati \(•••\)(.*)$/, (c) => `${c === "nota" ? "note" : "text"}: contains hidden numbers (•••): read the section again with the full numbers (con_telefoni) and write the real ones`],
  [/^nota: vuota$/, () => "note: empty"],
  [/^sezione sconosciuta$/, () => "unknown section"],
  [/^versione: serve la versione letta$/, () => "versione: the version you read is required"],
  [/^parole: da 2 a 100 caratteri$/, () => "parole: 2 to 100 characters"],
  [/^(aggiungi|cambia|togli|sposta): id (\S+) non trovato$/, (o, id) => `${op(o)}: id ${id} not found`],
  [/^(aggiungi|cambia|togli|sposta): «dopo» (\S+): id non trovato$/, (o, id) => `${op(o)}: «dopo» ${id}: id not found`],
];
export function inglese(riga: string): string {
  for (const [re, f] of REGOLE) {
    const m = re.exec(riga);
    if (m) return f(...m.slice(1));
  }
  return riga;
}
