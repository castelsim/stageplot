/* Le frasi di «Cosa manca?» prese dal SORGENTE (26/12): ogni espressione che scrive un rilievo (msg, perche, fix, testo, label)
   viene valutata con pezzi finti (numeri 7, nomi «7») in due forme, plurale e singolare. Serve a sapere se ogni frase ha l'inglese,
   comprese quelle difficili da far scattare su un palco di prova. */

/* legge da `i` fino alla chiusura o alla virgola di primo livello; salta stringhe, commenti e regex */
function scorri(s, i, fineVirgola) {
  let d = 0;
  for (; i < s.length; i++) {
    const c = s[i], c2 = s[i + 1];
    if (c === '"' || c === "'") { for (i++; i < s.length && s[i] !== c; i++) if (s[i] === "\\") i++; continue; }
    if (c === "/" && c2 === "*") { i = s.indexOf("*/", i + 2) + 1; continue; }
    if (c === "/" && c2 === "/") { i = s.indexOf("\n", i) - 1; continue; }
    if (c === "/" && /[(,=:&|?!]\s*$/.test(s.slice(Math.max(0, i - 4), i))) { for (i++; i < s.length && s[i] !== "/"; i++) if (s[i] === "\\") i++; continue; }
    if (c === "(" || c === "[" || c === "{") d++;
    else if (c === ")" || c === "]" || c === "}") { if (d === 0) return i; d--; }
    else if (c === "," && d === 0 && fineVirgola) return i;
  }
  return i;
}
const argomenti = (s, i) => { const out = []; for (;;) { const j = scorri(s, i, true); out.push(s.slice(i, j).trim()); if (s[j] !== ",") return out; i = j + 1; } };
export function corpo(src, nome) {
  const m = new RegExp("\\nfunction " + nome + "\\(").exec(src); if (!m) throw new Error("manca la funzione " + nome);
  const a = src.indexOf("{", scorri(src, m.index + m[0].length, false));
  return src.slice(a, scorri(src, a + 1, false) + 1);
}
const PROPR = /(?:^|[{,\s])(msg|perche|fix|testo|label)\s*:\s*/g;
function proprieta(s) { const out = []; let m; PROPR.lastIndex = 0; while ((m = PROPR.exec(s))) out.push(s.slice(PROPR.lastIndex, scorri(s, PROPR.lastIndex, true)).trim()); return out; }

/* un valore che va bene per tutto: si chiama, si indicizza, diventa 7 */
function finto(n = "7") {
  const f = function () {}; let p;
  p = new Proxy(f, { get: (_t, k) => k === Symbol.toPrimitive ? () => n : k === "length" ? +n : k === Symbol.iterator ? undefined : p, apply: () => p, construct: () => p, has: () => true });
  return p;
}
function valuta(expr, veri, n) {
  const x = finto(n);
  const scope = new Proxy({}, { has: (_t, k) => k !== "__s", get: (_t, k) => k === Symbol.unscopables ? undefined : (k in veri ? veri[k] : x) });
  try { const v = new Function("__s", "with(__s){ return (" + expr + "); }")(scope); return typeof v === "string" ? v : null; } catch (e) { return null; }
}

/* dove stanno le frasi: [funzione, {chiamata: [posti degli argomenti che sono frasi]}] */
const DOVE = [
  ["auditEngine", { add: [1, 3] }], ["controlliPrimaDelExport", { add: [1] }], ["cosaMancaPa", { voce: [3, 4] }],
  ["cosaMancaDmxLinee", { voce: [3, 4] }], ["cosaMancaDmx", {}], ["netEngine", {}], ["cabRouteInfo", {}], ["rfIssues", {}],
  ["busList", {}], ["dotazioniAvvisi", {}], ["cosaManca", {}], ["cosaMancaCaduta", {}], ["luciMotSenzaCorsaMsg", {}], ["luciCalataPassaggioMsg", {}]
];
/* dove il pezzo finto deve essere una parola nostra (non un numero né un nome dell'utente) */
const VERI = {
  cosaMancaDmxLinee: { chi: () => "linea A" }, cosaMancaDmx: { chi: () => "«PAR» (P1)" },
  dotazioniAvvisi: { m: { sing: "sedia", plur: "sedie", f: true }, f: "Teatro" },
  cosaMancaCaduta: { dove: "sulla linea di «PAR»" },
  auditEngine: { sy: { label: "Luci" }, cfg: { label: "Utilizzo" }, NAME: { luci: "le luci" }, PEDANA_DECRETO_REGOLA: "Ne sono esclusi (x)." },
  issues: { MIX_CONN: new Proxy({}, { get: () => ({ name: "Analogico" }) }), _mixHint: " — aggiungi una stage box vicino alla regia e marcala come «lato mixer», poi collegali lì a mano." }
};
export function frasiAvvisi(template) {
  const pezzi = [];
  for (const [nome, chiamate] of DOVE) {
    const c = corpo(template, nome);
    proprieta(c).forEach((e) => pezzi.push([nome, e]));
    for (const [fn, posti] of Object.entries(chiamate)) {
      const re = new RegExp("(?<![\\w.])(?<!function )" + fn + "\\(", "g"); let m;
      while ((m = re.exec(c))) { const a = argomenti(c, m.index + m[0].length); posti.forEach((i) => a[i] && pezzi.push([nome, a[i]])); }
    }
  }
  /* i rilievi dei motori (elettrico, segnale, mixerini, radio): stanno in funzioni interne, si prendono da ogni `issues.push` */
  const re = /issues\.push\(/g; let m;
  while ((m = re.exec(template))) proprieta(argomenti(template, m.index + m[0].length)[0] || "").forEach((e) => pezzi.push(["issues", e]));
  const out = new Map();
  for (const [dove, expr] of pezzi) {
    if (/\b(uiT|docT)\(/.test(expr) && !/["'][^"']*[a-zà-ù]{3,} [a-zà-ù]{2,}/i.test(expr.replace(/(uiT|docT)\([^)]*\)/g, ""))) continue;   /* già dal catalogo delle lingue */
    /* due forme: il plurale (i confronti con 1 sono falsi) e il singolare (veri, e il numero è 1) */
    for (const [forma, n] of [[expr, "7"], [expr.replace(/===\s*1\b/g, "!==1"), "1"]]) {
      const v = valuta(forma, VERI[dove] || {}, n);
      if (v && /[a-zà-ù]{2,}/i.test(v)) out.set(v, { dove, expr });
    }
  }
  return [...out.entries()].map(([frase, o]) => ({ frase, ...o }));
}
/* parole italiane che in inglese non esistono: se restano, la frase non è tradotta (o è tradotta a metà) */
export const ITALIANO = /(?<![\p{L}’'])(il|lo|la|le|gli|un|una|uno|del|della|dei|delle|nel|nella|sul|sulla|sui|non|che|sono|senza|con|per|è|più|oltre|serve|servono|cavo|cavi|palco|quadro|ciabatte|uscita|uscite|ingressi|carichi|apparecchi|linea|linee|luci|faro|fari|aggiungi|togli|mostra|metti|scrivi|dal|dalla|alla|allo|agli|nessun|nessuno|ogni|già|manca|mancano)(?![\p{L}’'])/iu;
