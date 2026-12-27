/* Mutazioni del motore delle modifiche (lotto C, 27/12/2026): si rompe `_shared/mcp-motore.ts` apposta e i test devono diventare rossi.
   Uso: `node test/mutazioni_motore.mjs` (a base verde). Ogni mutazione è un testo da sostituire UNA volta; il file torna com'era anche se qualcosa va storto.
   «uccisa» = rossa la suite Deno del motore oppure il confronto con l'app (test/mcp-motore-parita.mjs, lanciato solo se Deno resta verde). */
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadApp } from "./sandbox.mjs";
import { conIconeVere, confrontaAggiungi, confrontaBasi, confrontaCambia, confrontaDi, confrontaElimina, confrontaRiapertura, richiesteRiapertura, scenaFinta } from "./mcp-motore-parita.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const TS = "supabase/functions/_shared/mcp-motore.ts", CTL = "supabase/functions/_shared/mcp-controlli.ts";
const MUTAZIONI = [
  ["leggio della batteria nel campo sbagliato", TS, "if (t.legp) { parti(e).leggio = v;", "if (t.legp) { e.leggio = v;"],
  ["leggio senza effetto detto «fatto»", TS, `if (!perche && (quanti(e, k) > 0) !== v) perche = "the drawing`, `if (false) perche = "the drawing`],
  ["opzioni ignorate dal costruttore taciute", TS, "if (r.avvisi.length) return no(", "if (false) return no("],
  ["rinumerazione dopo un'eliminazione tolta", TS, "=> baseNome(e.type)))) rinumeraBase(items, b);", "=> baseNome(e.type)))) void b;"],
  ["violini della sezione non rinumerati", TS, "map((e) => e.vsec))) rinumeraViolini(items, sez);", "map((e) => e.vsec))) void sez;"],
  ["una doppia vale un posto solo", TS, `x.label2 = base + " " + (pos + 1);\n      pos += 2;`, `x.label2 = base + " " + (pos + 1);\n      pos += 1;`],
  ["rinumerati anche i nomi scritti a mano", TS, `if (auto.test(testoDi(x.label))) x.label = base + " " + pos;`, `x.label = base + " " + pos;`],
  ["la DI non va via con lo strumento", TS, "for (const e of items) if (e.diFor && via.has(testoDi(e.diFor))) via.add(e.id);", ""],
  ["la DI senza `diFor` (progetti vecchi) resta orfana", TS, "if (e.diId && via.has(e.id)) {", "if (false) {"],
  ["una copia si porta via la DI dell'originale", TS, "if (!sua || !sua.diFor || sua.diFor === e.id) via.add", "if (true) via.add"],
  ["la DI non segue lo strumento", TS, "riportaDi(e, di);\n          else", "void 0;\n          else"],
  ["la DI spostata a mano non resta lì", TS, "src.diOff = [Math.round", "[].x = [Math.round"],
  ["la DI della copia tolta non torna al suo strumento", TS, "sua.diOff.every(fin)) riportaDi(sua, di);", "sua.diOff.every(fin)) void 0;"],
  ["id riusato (senza guardare i collegamenti)", TS, "Math.max(idMassimo(scena), ", "Math.max(idMassimo((scena as Scena).items), "],
  ["id noti altrove ignorati", TS, "Math.floor(n0(opz.idMassimoNoto))", "0"],
  ["elementi nuovi in cima invece che in fondo", TS, "items.push(it);\n", "items.unshift(it);\n"],
  ["togliere non chiede", TS, "if (tolti.size) {\n    const basi", "if (false) {\n    const basi"],
  ["sei spostati passano senza chiedere", TS, "spostatiSenzaChiedere: 5,", "spostatiSenzaChiedere: 6,"],
  ["cinque spostati chiedono", TS, "spostatiSenzaChiedere: 5,", "spostatiSenzaChiedere: 4,"],
  ["etichette uguali taciute", TS, "if (si.length && altri.length) motivi", "if (false) motivi"],
  ["elemento bloccato taciuto", TS, "if (bloccati.length) motivi", "if (false) motivi"],
  ["pedana spostata senza chi ci sta sopra, taciuto", TS, "if (!sopra.length) continue;", "continue;"],
  ["musicista giù dalla pedana taciuto", TS, "if (cambiaPedana.length) motivi", "if (false) motivi"],
  ["avvisi vecchi ripetuti come nuovi", TS, "return m === undefined || (", "return true || ("],
  ["avviso peggiorato taciuto", TS, "misuraAvviso(t) > m + 5", "misuraAvviso(t) > m + 5000"],
  ["avviso nuovo perso oltre il tetto dell'elenco", CTL, "if (ing.solo) {", "if (false && ing.solo) {"],
  ["cassa di sala addosso a un cantante taciuta", TS, "if (p >= SOGLIE.c02_avviso_cm.v) out.push", "if (false) out.push"],
  ["presentatore obbligato a guardare il podio", TS, `new Set(["relatore", "moderatore", "attore"])`, `new Set(["nessuno"])`],
  ["regola dei corni dimenticata", TS, "...schemaCorni(prima, items, mossi),", ""],
  ["conti solo dei primi 300 elementi", TS, "i === 0 || i < items.length; i += passo", "i === 0; i += passo"],
  ["scena data modificata", TS, "s = structuredClone(scena) as Scena;", "s = scena as Scena;"],
  ["errore a metà: esce lo stesso la scena", TS, "if (errori.length) return { ok: false, errori: errori.slice(0, 12) };\n  const scale", "const scale"],
  ["41 operazioni accettate", TS, "operazioni: 40,", "operazioni: 41,"],
  ["21 rimozioni accettate", TS, "rimozioni: 20,", "rimozioni: 21,"],
  ["posizione impossibile accettata", TS, "fuoriPalcoCm: 2000,", "fuoriPalcoCm: 2e9,"],
  ["campo sconosciuto ignorato", TS, "if (ignoti.length) return no(", "if (false) return no("],
  ["altezza impossibile accettata", TS, "if (o.h < 0 || o.h > 200)", "if (o.h < 0)"],
  ["due elementi con lo stesso id: si prende il primo", TS, "if (t.length > 1) return no(", "if (false) return no("],
  ["etichetta di una persona nei testi per il modello", TS, "return t?.nome_en ?? t?.nome ?? \"element\";", "return l || (t?.nome_en ?? \"element\");"],
  ["righe delle liste di chi non c'è più", TS, "if (resta.length !== L.length) {", "if (false) {"],
  ["cavi di chi non c'è più", TS, "if (m) return via.has(m[1]);", "if (m) return false;"],
  ["ascolto che punta a chi non c'è più", TS, "{ delete e.ascoltoId; delete e.ascolto; }", "{ }"],
  ["in-ear della persona tolta non proposto", TS, `{ codice: "in_ear", e: (e) => G.inEar.has(e.type)`, `{ codice: "in_ear", e: (_e) => false`],
  ["scritte col numero vecchio taciute", TS, "if (daCorreggere.length) proposte", "if (false) proposte"],
  ["misura della postazione doppia sbagliata", TS, "[Math.round(n0(e.sep) + (P.dbl[0] - P.sep)), P.dbl[1]]", "[Math.round(n0(e.sep) + P.dbl[0]), P.dbl[1]]"],
  ["misura della chitarra col leggio sbagliata", TS, "else if (e.leggio) d += 44;", "else if (e.leggio) d += 0;"],
  ["profondità del cantante col leggio sbagliata", TS, `m === "tonda" ? 150 : 122`, `m === "tonda" ? 120 : 122`],
  ["misura della batteria ferma dopo un pezzo in più", TS, "return p.tab[p.chiavi", "return null && p.tab[p.chiavi"],
  ["nome di un tipo di sola lettura", TS, `kickR: "Cassa"`, `kickR: "Kick"`],
  ["il codice di conferma non guarda la versione", TS, "c.scena, c.versione, c.dove", "c.scena, c.dove"],
  ["il codice di conferma non guarda le operazioni", TS, "c.dove ?? null, l.operazioni]", "c.dove ?? null]"],
  ["mezzi centimetri scritti (l'app li arrotonda)", TS, "dx ? Math.round(v.x + dx) : v.x", "dx ? v.x + dx : v.x"],
  ["decimi di grado scritti (l'app li arrotonda)", TS, "((Math.round(o.rot) % 360)", "((o.rot % 360)"],
  ["chitarra aggiunta senza il segno della catena", TS, "if (tab(e.type)?.gtr) e._chain = 1;", ""],
  ["DI aggiunta senza i campi di serie", TS, 'e.diMultiCh ??= 8;', ""],
  ["nome che l'app riscrive all'apertura", TS, "if (m) return a + \" \" + m[1];", ""],
  ["scala con la lunghezza di serie invece dei gradini", TS, "const scale = ops.length ?", "const scale = false ?"],
  ["scala ricalcolata una volta sola", TS, "giro < 4", "giro < 1"],
  ["scala accanto a una pedana alzata non aggiornata", TS, "if (!toccati.has(e.id) && v &&", "if (!toccati.has(e.id) || v &&"],
  ["ricevitore radio tolto, il collegamento resta", TS, "{ delete e.rxId; delete e.rxCh; }", "{ }"],
  ["rack tolto, gli apparecchi restano montati", TS, "{ delete e.rackId; delete e.rackPos; }", "{ }"],
  ["posti nel rack non rinumerati", TS, "if (e.rackPos !== i) e.rackPos = i;", ""],
  ["bus legato a una stage box che non c'è più", TS, "{ delete b.boxId; delete b.port; }", "{ }"],
  ["faro tolto ancora nella riga delle luci", TS, "r.items = r.items.filter(", "void r.items.filter("],
  ["riassunto oltre il tetto della porta SQL", TS, "byte(con()) > 1700", "false"],
];
const A = loadApp(); A.loadDoc({ _v: 5, titolo: "x", stage: { w: 1600, d: 1200 }, items: [] });
const cat = JSON.parse(readFileSync(join(root, "supabase/functions/_shared/mcp-tipi.json"), "utf8")).tipi, creabili = Object.keys(cat).filter((k) => !cat[k].speciale).concat("topattivo");
const scena = conIconeVere(A, () => scenaFinta(A));
const riapri = conIconeVere(A, () => richiesteRiapertura(A, creabili));
const parita = () => { try { return conIconeVere(A, () => [() => confrontaBasi(A), () => confrontaElimina(A, [scena], 150), () => confrontaCambia(A), () => confrontaDi(A, creabili), () => confrontaAggiungi(A, creabili), () => confrontaRiapertura(A, riapri)].every((f) => { const r = f(); return r && r.casi > 0 && r.diversi.length === 0; })); } catch { return false; } };
const deno = () => spawnSync("deno", ["test", "--no-lock", "--no-check", "--allow-read", "supabase/functions/_shared/mcp-motore.test.ts"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 }).status === 0;
const base = [deno(), parita()];
console.log("base: deno", base[0], "· app", base[1]);
if (!base[0] || !base[1]) { console.log("la base NON è verde: mutazioni non significative"); process.exit(2); }
const [da, a] = (process.argv[2] || "").split("-").map(Number), scelte = MUTAZIONI.slice(da || 0, a || undefined);
let vive = 0;
for (const [nome, file, vecchio, nuovo] of scelte) {
  const p = join(root, file), orig = readFileSync(p, "utf8");
  if (orig.split(vecchio).length !== 2) { console.log("✗ " + nome + ": il testo da rompere non c'è una volta sola"); vive++; continue; }
  writeFileSync(p, orig.replace(vecchio, () => nuovo));
  let d, g = null;
  try { d = deno(); if (d) g = parita(); } finally { writeFileSync(p, orig); }
  const uccisa = !d || g === false;
  if (!uccisa) vive++;
  console.log((uccisa ? "✓ uccisa" : "✗ VIVA ") + " · " + nome + (d ? "  (dal confronto con l'app)" : ""));
}
console.log(vive === 0 ? "\n✓ tutte le " + scelte.length + " mutazioni uccise" : "\n✗ " + vive + " mutazioni vive");
process.exit(vive === 0 ? 0 : 1);
