/* Banco di prova nel browser: la finestra Esporta NON esce dallo schermo sui computer e sugli iPad in orizzontale (10/12/2026),
   FUORI dalla CI come gli altri e2e-esporta. Nato dalla regressione di #274: a 1280×720 con 2 avvisi il corpo scorreva di 12 px
   e «Altre opzioni» usciva di 4 px (e con 0 o 1 avviso scorreva di 56 e 35 px).
   Per ogni vista e per 0, 1 e 2 avvisi: il corpo non scorre; finestra, «Scarica PDF», «Scarica immagine (PNG)», «Altri file», «Annulla»,
   anteprima e «Altre opzioni» stanno interi nello schermo e (quelli del corpo) dentro il corpo; mai la disposizione del telefono (m1).
   Uso: node test/e2e-esporta/schermi.mjs [cartella-foto]   (SP_ROOT=<albero> per provare un altro albero) */
import { chromium, pagina, monta } from "./comune.mjs";
import { mkdirSync } from "node:fs";
const OUT = process.argv[2]; if (OUT) mkdirSync(OUT, { recursive: true });
let n = 0, ko = 0; const ok = (c, m) => { n++; if (!c) ko++; console.log((c ? "  ok  " : "  KO  ") + m); };
const VISTE = { "1280x720": [1280, 720, false], "1366x768": [1366, 768, false], "1440x800": [1440, 800, false], "1920x1080": [1920, 1080, false],
  "ipad-1024x768": [1024, 768, true], "ipad-1180x820": [1180, 820, true] };
const SCENE = { base: "0 avvisi", uno: "1 avviso", due: "2 avvisi" };
const b = await chromium.launch();
for (const [nome, vista] of Object.entries(VISTE)) {
  for (const [scena, detto] of Object.entries(SCENE)) {
    const { ctx, p } = await pagina(b, vista); await monta(p, scena);
    const r = await p.evaluate(() => {
      const card = document.querySelector("#pdfModal .pdf-export"), body = card.querySelector(".pdf-exp-body"), cb = body.getBoundingClientRect();
      const dentro = (s, inCorpo) => { const e = document.querySelector(s); if (!e || !e.getClientRects().length) return s + " non visibile";
        const q = e.getBoundingClientRect(); if (q.top < 0 || q.bottom > innerHeight + 0.5 || q.left < 0 || q.right > innerWidth + 0.5) return s + " esce dallo schermo (" + Math.round(q.top) + "-" + Math.round(q.bottom) + ")";
        if (inCorpo && (q.top < cb.top - 0.5 || q.bottom > cb.bottom + 1)) return s + " esce dal corpo (" + Math.round(q.top) + "-" + Math.round(q.bottom) + " su " + Math.round(cb.top) + "-" + Math.round(cb.bottom) + ")"; return ""; };
      const fuori = [dentro("#pdfModal .pdf-export"), dentro("#pdfGo"), dentro("#pdfPngBtn"), dentro("#pdfAltriFile>summary"), dentro("#pdfCancel"),
        dentro("#pdfPreview", true), dentro("#pdfAltre>summary", true)].filter(Boolean);
      const avvisi = ["pdfFuoriPalco", "pdfPrimaDi"].filter((id) => { const e = document.getElementById(id); return e && !e.hidden && e.offsetParent; }).length;
      return { scroll: body.scrollHeight - body.clientHeight, fuori, avvisi, m1: card.classList.contains("m1") };
    });
    if (OUT) await p.screenshot({ path: OUT + "/" + nome + "_" + scena + ".png" });
    const tag = nome + " · " + detto + ": ";
    ok(r.avvisi === { base: 0, uno: 1, due: 2 }[scena], tag + "la scena ha " + r.avvisi + " avvisi");
    ok(!r.m1, tag + "disposizione da computer (niente m1)");
    ok(r.scroll <= 0, tag + "il corpo NON scorre (eccedenza " + r.scroll + " px)");
    ok(r.fuori.length === 0, tag + "finestra, pulsanti (PNG compreso), anteprima e «Altre opzioni» in vista" + (r.fuori.length ? " — " + r.fuori.join("; ") : ""));
    ok(p.__err.length === 0, tag + "console pulita " + p.__err.join(" | "));
    await ctx.close();
  }
}
await b.close();
console.log("\n" + (ko ? "KO " + ko + " su " + n : "TUTTE VERDI " + n + "/" + n));
process.exit(ko ? 1 : 0);
