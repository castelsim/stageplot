/* Banco di prova nel browser del tasto «PDF» del pannello Scaletta (25/12/2026), FUORI dalla CI come gli altri e2e-esporta.
   Criteri: (1) il tasto c'è, accanto a «Fatto», non più alto di «Fatto»; (2) scaletta vuota: disattivato con «Aggiungi almeno un brano»;
   (3) iPhone: nessuno scorrimento orizzontale, i due tasti non si sovrappongono e stanno nello schermo; (4) telefono: il tocco chiama navigator.share
   con un file PDF «Scaletta - … .pdf»; (5) computer: si apre una scheda col PDF (blob:) e il nome del file non ha «vN».
   Uso: node test/e2e-esporta/scaletta-pdf.mjs [cartella-foto]   (dati finti, rete bloccata) */
import { chromium, pagina, VISTE } from "./comune.mjs";
import { mkdirSync } from "node:fs";
const OUT = process.argv[2]; if (OUT) mkdirSync(OUT, { recursive: true });
let ko = 0;
const ok = (c, m) => { if (!c) { ko++; console.log("  ✗", m); } else console.log("  ✓", m); };
const b = await chromium.launch();
const BRANI = [{ tipo: "brano", titolo: "Brano uno", durata: "3:30" }, { tipo: "brano", titolo: "Brano due", durata: "4:00" }, { tipo: "pausa", titolo: "", durata: "" }, { tipo: "brano", titolo: "Brano tre", durata: "2:45" }, { tipo: "bis", titolo: "Bis", durata: "3:00" }];
for (const [nome, vista] of [["iphone", VISTE.iphone], ["pc", VISTE.pc]]) {
  console.log(nome);
  const { ctx, p } = await pagina(b, vista);
  await p.evaluate(() => { state.titolo = "Concerto di prova v2"; delete state.scaletta; toggleScaletta(); });
  await p.waitForTimeout(500);
  let m = await p.evaluate(() => { const bp = document.getElementById("bScalettaPdf"); return { dis: bp.disabled, tit: bp.title }; });
  ok(m.dis && /almeno un brano/.test(m.tit), "scaletta vuota: tasto disattivato con suggerimento");
  await p.evaluate((v) => { state.scaletta = v; renderScaletta(true); }, BRANI);
  await p.waitForTimeout(400);
  m = await p.evaluate(() => {
    const R = (id) => { const q = document.getElementById(id).getBoundingClientRect(); return { l: q.left, r: q.right, t: q.top, b: q.bottom, h: q.height, w: q.width }; };
    document.getElementById("bScalettaPdf").scrollIntoView({ block: "center" });
    return { f: R("bScalettaDone"), pdf: R("bScalettaPdf"), dis: document.getElementById("bScalettaPdf").disabled, sw: document.documentElement.scrollWidth, iw: window.innerWidth, ih: window.innerHeight };
  });
  ok(!m.dis, "con i brani il tasto è attivo");
  ok(m.pdf.h <= m.f.h + 0.5, `«PDF» non più alto di «Fatto» (${m.pdf.h.toFixed(0)} ≤ ${m.f.h.toFixed(0)} px)`);
  ok(m.pdf.l >= m.f.r - 0.5 || m.pdf.t >= m.f.b - 0.5, "i due tasti non si sovrappongono");
  ok(m.pdf.r <= m.iw && m.f.l >= 0, "dentro lo schermo, nessuno scorrimento orizzontale: " + m.sw + "/" + m.iw);
  ok(m.sw <= m.iw + 1, "niente scroll orizzontale");
  if (OUT) await p.screenshot({ path: `${OUT}/${nome}-pannello.png` });
  if (vista[2]) {
    await p.evaluate(() => { window.__cond = null; Object.defineProperty(navigator, "canShare", { value: () => true, configurable: true }); Object.defineProperty(navigator, "share", { value: (d) => { window.__cond = { n: d.files[0].name, t: d.files[0].type, sz: d.files[0].size }; return Promise.resolve(); }, configurable: true }); });
    await p.click("#bScalettaPdf"); await p.waitForFunction(() => window.__cond, null, { timeout: 15000 }).catch(() => {});
    const c = await p.evaluate(() => window.__cond);
    ok(c && c.t === "application/pdf" && c.sz > 1000, "telefono: foglio di condivisione con un PDF");
    ok(c && /^Scaletta - Concerto di prova - \d{4}-\d{2}-\d{2} \d{4}\.pdf$/.test(c.n), "nome «Scaletta - titolo - AAAA-MM-GG HHMM.pdf»: " + (c && c.n));
  } else {
    const pop = ctx.waitForEvent("page", { timeout: 15000 }).catch(() => null);
    await p.click("#bScalettaPdf"); const w = await pop;
    ok(!!w, "computer: si apre una scheda col PDF");
    if (w) {
      await w.waitForSelector("#scarica", { timeout: 8000 }).catch(() => {});
      const info = await w.evaluate(() => { const a = document.getElementById("scarica"); return a ? { d: a.download, h: a.href.slice(0, 5), ti: document.title, fr: !!document.querySelector("iframe") } : null; }).catch(() => null);
      ok(info && /^Scaletta - Concerto di prova - \d{4}-\d{2}-\d{2} \d{4}\.pdf$/.test(info.d) && info.h === "blob:" && info.fr, "la scheda ha il PDF incorporato e «Scarica» col nome vero: " + JSON.stringify(info));
      await w.close().catch(() => {});
    }
  }
  ok(p.__err.length === 0, "nessun errore in console: " + p.__err.join(" | ").slice(0, 200));
  await ctx.close();
}
await b.close();
console.log(ko ? "ROSSO " + ko : "VERDE");
process.exit(ko ? 1 : 0);
