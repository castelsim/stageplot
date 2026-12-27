/* Telefono girato: la tacca (env(safe-area-inset-left/right), simulata via CDP) non copre comandi né scritte. Playwright da STAGEPLOT/review, rete bloccata, progetto sintetico.
   Uso: node test/e2e-esporta/tacca.mjs [cartella-schermate]   (SP_ROOT=<albero> per provare un altro albero; TACCA_ELENCO=1 stampa ogni elemento coperto) */
import { chromium, pagina, monta } from "./comune.mjs";
import { mkdirSync } from "node:fs";
const OUT = process.argv[2]; if (OUT) mkdirSync(OUT, { recursive: true });
let n = 0, ko = 0; const ok = (c, m) => { n++; if (!c) ko++; console.log((c ? "  ok  " : "  KO  ") + m); };
const b = await chromium.launch();

/* comandi e scritte visibili (anche parzialmente coperti) entro la fascia della tacca: il disegno del palco no, è una tela che scorre */
const coperti = (I) => {
  const vis = (e) => { for (let x = e; x; x = x.parentElement) { const s = getComputedStyle(x); if (s.display === "none" || s.visibility === "hidden" || +s.opacity === 0) return false; } return true; };
  const tela = (e) => !!e.closest("#svg, #pdfPreview, .sr-only, [aria-hidden=true]:not(svg)");
  const fuori = [], visto = new Set();
  const prova = (e, r, nome) => {
    if (!r.width || !r.height || r.right <= 1 || r.left >= innerWidth - 1 || r.bottom <= 1 || r.top >= innerHeight - 1) return;
    if (!(r.left < I.left - 1 || r.right > innerWidth - I.right + 1)) return;
    const cx = Math.max(1, Math.min(innerWidth - 2, r.left < I.left ? r.left + Math.min(r.width, I.left - r.left) / 2 : r.right - Math.min(r.width, r.right - (innerWidth - I.right)) / 2)), cy = Math.max(1, Math.min(innerHeight - 2, r.top + r.height / 2));
    const hit = document.elementFromPoint(cx, cy); if (!hit || !(hit === e || e.contains(hit) || hit.contains(e))) return;
    if (!visto.has(e)) { visto.add(e); fuori.push(nome + " [" + Math.round(r.left) + "-" + Math.round(r.right) + " @" + Math.round(r.top) + "]"); }
  };
  document.querySelectorAll("button, a[href], input, select, textarea, summary, [role=button], .mtop-logo svg").forEach((e) => { if (vis(e) && !tela(e)) prova(e, e.getBoundingClientRect(), e.id ? "#" + e.id : (e.tagName + "." + (e.getAttribute("class") || "").split(" ")[0])); });
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let t = w.nextNode(); t; t = w.nextNode()) { const e = t.parentElement; if (!t.textContent.trim() || !e || ["SCRIPT", "STYLE", "OPTION", "TEXTAREA"].includes(e.tagName) || tela(e) || !vis(e)) continue; const rg = document.createRange(); rg.selectNodeContents(t); for (const r of rg.getClientRects()) prova(e, r, "«" + t.textContent.trim().slice(0, 24) + "»"); }
  return fuori;
};
const STATI = [
  ["palco", async () => {}],
  ["menu", async (p) => p.evaluate(() => document.querySelector('#mDock [data-dock="menu"]').click())],
  ["aggiungi", async (p) => p.evaluate(() => document.querySelector('#mDock button:first-child').click())],
  ["elementi", async (p) => p.evaluate(() => document.querySelector('#mDock button:nth-child(2)').click())],
  ["scelto", async (p) => p.evaluate(() => { const it = state.items.find((i) => i.type === "cantante"); selectOne(it.id); render(); })],
  ["esporta", async (p) => p.evaluate(() => window.openPdfExportModal())],
  ["misure", async (p) => p.evaluate(() => { const m = document.getElementById("stageModal") || document.querySelector("#mStageSum"); document.querySelector("#mStageSum").click(); })],
];
for (const [w, h, I] of [[844, 390, { left: 47, right: 47, bottom: 21 }], [932, 430, { left: 59, right: 59, bottom: 21 }]]) {
  for (const [nome, apri] of STATI) {
    const { ctx, p } = await pagina(b, [w, h, true]);
    const cdp = await ctx.newCDPSession(p); await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 0, ...I } });
    await monta(p, "base"); await p.evaluate(() => document.querySelectorAll(".modal").forEach((m) => (m.hidden = true))); await p.waitForTimeout(200);
    await apri(p); await p.waitForTimeout(600);
    const c = await p.evaluate(coperti, I);
    ok(c.length === 0, w + "×" + h + " " + nome + ": niente sotto la tacca" + (c.length ? " — " + c.length + ": " + c.slice(0, process.env.TACCA_ELENCO ? 99 : 4).join(", ") : ""));
    if (OUT) await p.screenshot({ path: OUT + "/" + nome + "_" + w + ".png" });
    if (p.__err.length) ok(false, nome + " console: " + p.__err[0]);
    await ctx.close();
  }
}
await b.close();
console.log((ko ? "KO " + ko + " su " + n : "TUTTE VERDI " + n + "/" + n)); process.exit(ko ? 1 : 0);
