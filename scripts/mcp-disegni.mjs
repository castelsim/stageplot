/* Sagome VERE dei disegni per il controllo C24 del server MCP (28/12/2026): `supabase/functions/_shared/mcp-disegni.json`.
   Il server non ha il disegno, e l'ingombro w × d non basta: gli angoli di una batteria o di un violinista sono vuoti, un piano elettrico senza figura è molto
   più corto del suo ingombro. Qui l'app vera (Chromium senza finestra) disegna una volta ogni tipo che il connettore sa posare, con le sue opzioni, e si salva:
     r  [x0, y0, x1, y1] = riquadro del disegno in cm, nel sistema dell'elemento (lo stesso che l'app usa per posare il nome, `misuraArte`)
     g  una riga per ogni fascia di 10 cm da y0, in esadecimale: un bit per ogni cella di 10 cm da x0 (il primo a sinistra è il bit più alto); 1 = cella dipinta per almeno il 40%
   Chiave = `chiaveDisegno` di `mcp-controlli.ts`. NON fa parte di `node build.mjs` (serve un browser): si rilancia a mano quando cambia il disegno di un tipo; un tipo che
   manca, o con misure diverse, resta senza controllo del disegno (mai un falso avviso).
   Che sia ancora allineato lo dice il banco test/e2e-esporta/mcp-disegni.mjs, in CI su ogni PR che tocca l'app: ridisegna tutto con `--controlla` e confronta.
   Uso: node --experimental-strip-types scripts/mcp-disegni.mjs [--controlla]  (Playwright da STAGEPLOT/review, come i banchi e2e) */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
process.env.SP_ROOT = ROOT;
const { chromium, pagina } = await import("../test/e2e-esporta/comune.mjs");
const { CATALOGO, costruisciDocumento } = await import("../supabase/functions/_shared/mcp-documento.ts");
const { chiaveDisegno, TABELLE, VERSIONE_CATEGORIE } = await import("../supabase/functions/_shared/mcp-controlli.ts");
const CELLA = 10, PX = 2;   // pixel per centimetro

const casi = new Map();
for (const tipo of Object.keys(CATALOGO).sort()) {
  const t = CATALOGO[tipo];
  if (!VERSIONE_CATEGORIE.includes(TABELLE[tipo]?.cat) || ["miczone"].includes(tipo)) continue;
  const op = t.opzioni ?? [];
  for (let k = 0; k < 2 ** op.length; k++) for (const in_piedi of t.piedi ? [false, true] : [false]) {
    const e = { tipo, x: 300, y: 300, etichetta: "", ...Object.fromEntries(op.map((o, i) => [o, !!(k >> i & 1)])), ...(t.piedi ? { in_piedi } : {}), ...(t.di ? { di: false } : {}) };
    if (in_piedi && e.sedia) continue;
    const c = costruisciDocumento({ titolo: "x", palco: { w: 600, d: 600 }, elementi: [e] });
    if (!c.ok) continue;
    const it = c.documento.variants[0].state.items[0], ch = chiaveDisegno(it);
    if (ch && !casi.has(ch)) casi.set(ch, { it, doc: c.documento });
  }
}
const b = await chromium.launch(), { p } = await pagina(b, [1300, 1300, false]);
const primo = [...casi.values()][0];
await p.evaluate((d) => { importProject(d); selSet = {}; sel = null; render(); }, JSON.stringify(primo.doc));
await p.addStyleTag({ content: "body *{visibility:hidden!important} #svg [data-vv],#svg [data-vv] *{visibility:visible!important} html,body{background:#fff!important}" });
const disegna = (it) => p.evaluate(async (it) => {
  state.items = [it]; render(); if (typeof proEsportaAttendi === "function") { await proEsportaAttendi(); render(); }
  const n = itemNodeIndex.get(String(it.id)), r = _arteDi && _arteDi[it.id]; if (!n || !r) return null;
  n.setAttribute("data-vv", "1");
  const M = document.getElementById("layLbl").getScreenCTM(); return { r, a: M.a, e: M.e, f: M.f };
}, it);
const out = {}; let senza = 0;
for (const [ch, { it }] of [...casi].sort((x, y) => (x[0] < y[0] ? -1 : 1))) {
  const q = await disegna(it);
  if (!q) { senza++; continue; }
  const { a, e, f } = q, r = Object.fromEntries(Object.entries(q.r).map(([k, v]) => [k, Math.round(v)])), nx = Math.max(1, Math.ceil((r.x1 - r.x0) / CELLA)), ny = Math.max(1, Math.ceil((r.y1 - r.y0) / CELLA));
  const png = await p.screenshot({ clip: { x: (it.x + r.x0) * a + e, y: (it.y + r.y0) * a + f, width: nx * CELLA * a, height: ny * CELLA * a } });
  const g = await p.evaluate(async ([s, nx, ny, px]) => {
    const im = await createImageBitmap(new Blob([Uint8Array.from(atob(s), (c) => c.charCodeAt(0))], { type: "image/png" })), W = nx * px, H = ny * px, cv = new OffscreenCanvas(W, H), x = cv.getContext("2d");
    x.fillStyle = "#fff"; x.fillRect(0, 0, W, H); x.drawImage(im, 0, 0, W, H); const d = x.getImageData(0, 0, W, H).data, righe = [];
    for (let j = 0; j < ny; j++) { let v = 0n; for (let i = 0; i < nx; i++) { let n = 0; for (let v2 = 0; v2 < px; v2++) for (let u = 0; u < px; u++) { const k = ((j * px + v2) * W + i * px + u) * 4; if (Math.min(d[k], d[k + 1], d[k + 2]) < 235) n++; } v = v * 2n + (n >= px * px * 0.4 ? 1n : 0n); } righe.push(v.toString(16)); }
    return righe.join(".");
  }, [png.toString("base64"), nx, ny, CELLA * PX]);
  out[ch] = { w: it.w, d: it.d, r: [r.x0, r.y0, r.x1, r.y1], g };
}
await b.close();
const FILE = join(ROOT, "supabase/functions/_shared/mcp-disegni.json");
if (process.argv.includes("--controlla")) {
  // Un altro sistema sfuma i bordi in modo appena diverso: si tollerano 2 cm sul riquadro e il 3% delle celle (almeno 2). Un disegno cambiato davvero supera di molto.
  const prima = JSON.parse(readFileSync(FILE, "utf8")).disegni, male = [];
  const uni = (n) => { let c = 0; for (; n; n &= n - 1n) c++; return c; };
  for (const k of new Set([...Object.keys(prima), ...Object.keys(out)])) {
    const a = prima[k], z = out[k];
    if (!a || !z) { male.push(k + (a ? ": l'app non lo disegna più" : ": manca nel file")); continue; }
    if (a.w !== z.w || a.d !== z.d) { male.push(`${k}: ingombro ${a.w}x${a.d} → ${z.w}x${z.d}`); continue; }
    const bordo = Math.max(...a.r.map((v, i) => Math.abs(v - z.r[i])));
    if (bordo > 2) { male.push(`${k}: riquadro diverso di ${bordo} cm`); continue; }
    const A = a.g.split("."), Z = z.g.split("."), nx = (q) => Math.max(1, Math.ceil((q.r[2] - q.r[0]) / CELLA)), nA = nx(a), nZ = nx(z), n = Math.max(nA, nZ);
    let diverse = 0; for (let j = 0; j < Math.max(A.length, Z.length); j++) diverse += uni((BigInt("0x" + (A[j] || "0")) << BigInt(n - nA)) ^ (BigInt("0x" + (Z[j] || "0")) << BigInt(n - nZ)));
    if (diverse > Math.max(2, 0.03 * n * Math.max(A.length, Z.length))) male.push(`${k}: ${diverse} celle diverse`);
  }
  for (const m of male.slice(0, 20)) console.log("  KO  " + m);
  console.log(male.length ? `KO: ${male.length} disegni non combaciano con l'app: rilanciare scripts/mcp-disegni.mjs e committare mcp-disegni.json` : `  ok  ${Object.keys(out).length} disegni uguali all'app`);
  process.exit(male.length ? 1 : 0);
}
writeFileSync(FILE, JSON.stringify({ _generato: "node --experimental-strip-types scripts/mcp-disegni.mjs: non modificare a mano", cella: CELLA, disegni: out }) + "\n");
console.log(Object.keys(out).length + " disegni, " + senza + " senza");
