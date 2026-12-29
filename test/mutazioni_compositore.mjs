/* Mutazioni del compositore di archi e orchestra (L4d2, 25/12/2026): si rompe il codice (o la tabella) apposta e i test devono diventare rossi.
   Uso: `node test/mutazioni_compositore.mjs` (a base verde). Ogni mutazione è un testo da sostituire UNA volta; il file torna com'era anche se qualcosa va storto.
   «uccisa» = almeno una delle due suite è rossa (deno: test del modulo e dello strumento; engines «MCP · compositore»: gold contro i builders veri dell'app). */
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "./aiuti/processi.mjs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const TS = "supabase/functions/_shared/mcp-compositore.ts", JSN = "supabase/functions/_shared/mcp-compositore-tabelle.json";
const MUTAZIONI = [
  ["raggio della prima fila sbagliato (235 → 245)", JSN, '"raggi":[235,375,535]', '"raggi":[245,375,535]'],
  ["contrabbassi a SINISTRA (ultimo a −72° invece di +72°)", TS, "offC = STR_KB.cbUltimo - tc;", "offC = -STR_KB.cbUltimo - tc;"],
  ["direttore con rotazione fissa a 0 (ventaglio asimmetrico)", TS, "if (v) o.rot = orientaRot(o.type, v[0], v[1]);", "if (v) o.rot = 0;"],
  ["mixer DIETRO la postazione (segno invertito)", TS, "x: cm(p.x - Math.sin(r) * off), y: cm(p.y + Math.cos(r) * off)", "x: cm(p.x + Math.sin(r) * off), y: cm(p.y - Math.cos(r) * off)"],
  ["palco ingrandito senza domanda bloccante", TS, "if (!palcoOk) {", "if (false) {"],
  ["podio di serie anche per 6 esecutori o meno", TS, "nEsecutori > 6", "nEsecutori > 0"],
  ["conti.microfoni senza i DPA", TS, "conti.microfoni = canaliDpa + zoneMic;", "conti.microfoni = zoneMic;"],
  ["«Corno 3» scritto come «Corni 3-4»", TS, "`Corno ${numeri[0]}`", "`Corni ${numeri[0]}-${numeri[0] + 1}`"],
  ["davanti libero di 150 cm anche senza podio", TS, "conPodio ? 150 : 60", "150"],
  ["niente domanda su microfoni del direttore e di servizio", TS, 'if (tipo === "orchestra" && direttore) domande.push({ id: "microfoni_direttore"', 'if (false) domande.push({ id: "microfoni_direttore"'],
  ["organico oltre il massimo del palco senza errore", TS, "if (palcoUsato.w > LIMITI.palcoMax ||", "if (false && palcoUsato.w > LIMITI.palcoMax ||"],
  ["avviso «una etichetta per coppia» tolto", TS, 'mic === "uno_per_esecutore") avvisi.push("Double stands', 'mic === "uno_per_esecutore" && false) avvisi.push("Double stands'],
  ["direttore rivolto alla platea invece che all'insieme (fronte [0,+1])", TS, "direttore: [0, -1], podio", "direttore: [0, 1], podio"],
  ["ownMic omesso (nessun microfono dichiarato)", TS, "(elementi[i] as Record<string, unknown>).ownMic = k === 0;", ";"],
  ["niente mixer per i leggii degli archi", TS, "aggiungi(p, lungo(p.o), p.o.label ?? NOMI_SEZIONE[s] ?? s); continue;", "continue;"],
  ["palco troppo piccolo NON ingrandito", TS, "palcoUsato = { w: Math.max(W, min.w), d: Math.max(D, min.d) };", "palcoUsato = { w: W, d: D };"],
  ["postazioni doppie scritte come singole", TS, "if (o.doppia) { e.doppia = true; if (o.sep != null) e.sep = o.sep; }", "if (false) { e.doppia = true; }"],
  ["la zona copre una postazione di meno", TS, 'zone.push({ tipo: "miczone", intorno: idx,', 'zone.push({ tipo: "miczone", intorno: idx.slice(1),'],
  ["violini II senza vsec", TS, "if (o.vsec) e.vsec = o.vsec;", ";"],
  ["quartetto: viola spostata di 60 cm", TS, '{ type: "violapost", x: 70, y: -245, rot: 10', '{ type: "violapost", x: 130, y: -245, rot: 10'],
  ["ingombro dei fiati ignorato nella misura del palco (maxX)", TS, "maxX = Math.max(maxX, Math.abs(o.x) + z.w / 2 + 20);", "maxX = Math.max(maxX, Math.abs(o.x));"],
  ["il mixer sta lontano dalla sua postazione", TS, "const r = p.rot * Math.PI / 180, off = d / 2 - 12;", "const r = p.rot * Math.PI / 180, off = d / 2 + 400;"],
  ["corni raggruppati a tre invece che a due", TS, "Math.floor((num - 1) / 2)", "Math.floor((num - 1) / 3)"],
  ["percussioni senza il riser", TS, "out.push({ type: \"pedana\", x: 0, y: backY,", "out.push({ type: \"pedanaX\", x: 0, y: backY,"],
];
const esegui = () => {
  const d = spawnSync("deno", ["test", "--no-lock", "--allow-read", "supabase/functions/_shared/mcp-compositore.test.ts"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 });
  const g = spawnSync("node", ["test/engines.test.mjs"], { timeout: 900000, cwd: root, encoding: "utf8", maxBuffer: 1 << 28, env: { ...process.env, SOLO: "MCP · compositore" } });
  /* il verdetto è delle sole prove del compositore: altri test di engines (es. «Luci P1», rosso anche su main) non c'entrano */
  const rossi = (g.stdout || "").split("\n").filter((r) => /^\s*✗ MCP · compositore/.test(r));
  const eseguiti = (g.stdout || "").split("\n").filter((r) => /^\s*[✓✗] MCP · compositore/.test(r)).length;
  return { deno: d.status === 0, gold: eseguiti >= 20 && rossi.length === 0 };
};
const base = esegui();
console.log("base:", base);
if (!base.deno || !base.gold) { console.log("la base NON è verde: mutazioni non significative"); process.exit(2); }
let vive = 0;
for (const [nome, file, da, a] of MUTAZIONI) {
  const p = join(root, file), orig = readFileSync(p, "utf8");
  if (orig.split(da).length !== 2) { console.log("✗ " + nome + ": il testo da rompere non c'è una volta sola"); vive++; continue; }
  writeFileSync(p, orig.replace(da, a));
  let r;
  try { r = esegui(); } finally { writeFileSync(p, orig); }
  const uccisa = !r.deno || !r.gold;
  if (!uccisa) vive++;
  console.log((uccisa ? "✓ uccisa" : "✗ VIVA ") + " · " + nome + "  (deno " + (r.deno ? "verde" : "rosso") + ", gold " + (r.gold ? "verde" : "rosso") + ")");
}
console.log(vive === 0 ? "\n✓ tutte le " + MUTAZIONI.length + " mutazioni uccise" : "\n✗ " + vive + " mutazioni vive");
process.exit(vive === 0 ? 0 : 1);
