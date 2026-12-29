/* Tabelle del PDF (30/11/2026, dal tappeto del Mac Studio): (1) Lista carichi: il nome lungo dell'apparecchio va a capo nella sua colonna e non finisce
   sopra i W; (2) le bande delle righe di sezione di Organico/Lineup stanno dentro i 15 mm dal bordo (prima 14,5). FUORI dalla CI, come le altre prove
   e2e-esporta. Le ricette sono i progetti ridotti dal tappeto (test/fixtures/tappeto-30-11/). Serve `pdftotext`. Uso: node test/e2e-esporta/tabelle.mjs */
import { chromium, pagina, VISTE } from "./comune.mjs";
import { execFileSync } from "../aiuti/processi.mjs";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const FIX = join(dirname(fileURLToPath(import.meta.url)), "../fixtures/tappeto-30-11");
const dir = mkdtempSync(join(tmpdir(), "tabelle-"));
let n = 0, ko = 0; const ok = (c, m) => { n++; console.log((c ? "✓ " : "✗ ") + m); if (!c) ko++; };
const MM = 25.4 / 72;
const b = await chromium.launch(); const { p } = await pagina(b, VISTE.hd);
for (const [file, chiave] of [["lista-carichi.json", "loadlist"], ["organico.json", "organico"], ["lineup-en.json", "organico"], ["issues-en.json", "issues"]]) {
  const spec = JSON.parse(readFileSync(join(FIX, file), "utf8")), e = spec.esportazioni[0];
  const r = await p.evaluate(async ([spec, e]) => {
    const tutte = {}; FUNZIONI.forEach((f) => { tutte[f.id] = !!spec.funz; }); funzApplicaClassi(tutte);
    try { dmxAccendi(false); } catch (_e) {}
    state.titolo = spec.titolo; delete state.printFrame; delete state.docLang; delete state.docUnits;
    state.stage = { w: 0, d: 0, blocks: spec.stage.map((x) => ({ x: x.x, y: x.y, w: x.w, d: x.d })) }; recalcStageBBox(); state.items = [];
    for (const s of spec.items) { const it = addItem(s.t, { x: s.x, y: s.y }, true); if (!it) continue; Object.assign(it, { x: s.x, y: s.y }, s.extra || {}); if (s.label) it.label = s.label; }
    if (spec.dmx) dmxAccendi(true);
    docLinguaImposta(spec.lang); docUnitaImposta(spec.unita); fit(); render();
    await loadJsPDF();
    /* spia: ogni rettangolo disegnato, con la larghezza della sua pagina */
    const Orig = window.jspdf.jsPDF, rects = [];
    const Spia = function (...a) { const d = new Orig(...a), r = d.rect; d.rect = function (x, y, w, h, st) { rects.push([d.internal.pageSize.getWidth(), x, w, st || ""]); return r.apply(d, arguments); }; return d; };
    Spia.prototype = Orig.prototype; Object.assign(Spia, Orig); window.jspdf.jsPDF = Spia;
    let b64 = "";
    try {
      const sel = e.scala === "auto" ? "auto" : String(e.scala), header = spec.header || "";
      const orient = pdfOrientValue(e.carta, sel, header), N = resolveScale(e.carta, sel, orient, cartHFor(header, e.carta, orient));
      window.__pdfPages = Object.fromEntries((window.__pdfChiaviTecniche ? window.__pdfChiaviTecniche() : []).map((k) => [k, true])); window.__pdfScaletta = false;
      const doc = await buildPdfDoc(e.carta, N, orient, header); const buf = new Uint8Array(doc.output("arraybuffer")); let s = ""; for (let i = 0; i < buf.length; i += 8192) s += String.fromCharCode.apply(null, buf.subarray(i, i + 8192)); b64 = btoa(s);
    } finally { window.jspdf.jsPDF = Orig; }
    return { b64, rects };
  }, [spec, e]);
  const f = join(dir, file + ".pdf"); writeFileSync(f, Buffer.from(r.b64, "base64"));
  const xml = execFileSync("pdftotext", ["-bbox", f, "-"], { encoding: "utf8", maxBuffer: 1 << 26 });
  if (chiave === "loadlist") {
    let sovrapposte = 0, trovato = false;
    for (const pg of xml.split(/<page /).slice(1)) {
      const w = [...pg.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g)].map((m) => ({ x0: +m[1], y0: +m[2], x1: +m[3], y1: +m[4], t: m[5] }));
      if (!w.some((q) => q.t === "CARICO")) continue; trovato = true;
      for (let i = 0; i < w.length; i++) for (let j = i + 1; j < w.length; j++) { const a = w[i], c = w[j]; if (Math.min(a.x1, c.x1) - Math.max(a.x0, c.x0) > 0.5 && Math.min(a.y1, c.y1) - Math.max(a.y0, c.y0) > 1) sovrapposte++; }
    }
    ok(trovato, file + ": la pagina «Lista carichi» c'è");
    ok(sovrapposte === 0, file + ": nessuna parola sopra un'altra nella Lista carichi (" + sovrapposte + ")");
    const testo = execFileSync("pdftotext", ["-layout", f, "-"], { encoding: "utf8" });
    ok(/Chauvet SlimPAR Pro/.test(testo) && /H USB/.test(testo) && /96 W/.test(testo), file + ": nome completo (su due righe) e W presenti");
  } else if (chiave === "issues") {
    let minimo = 1e9, dove = "";
    for (const pg of xml.split(/<page /).slice(1)) {
      const [, pw, ph] = pg.match(/width="([\d.]+)" height="([\d.]+)"/).map(Number);
      for (const m of pg.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g)) { const v = Math.min(+m[1], +m[2], pw - +m[3], ph - +m[4]) * MM; if (v < minimo) { minimo = v; dove = m[5]; } }
    }
    ok(minimo >= 15 - 0.05, file + ": nessuna parola a meno di 15 mm dal bordo, anche in inglese (la più vicina «" + dove + "» a " + minimo.toFixed(1) + " mm)");
  } else {
    const band = r.rects.filter((q) => Math.abs(q[0] - 210) < 1 && q[3] === "F" && q[1] < 20);
    ok(band.length > 0, file + ": ci sono bande di sezione sulla pagina A4 verticale (" + band.length + ")");
    ok(band.every((q) => q[1] >= 15 - 0.01 && q[0] - (q[1] + q[2]) >= 15 - 0.01), file + ": le bande stanno a ≥ 15 mm dai due lati (" + band.map((q) => (q[1]).toFixed(1) + "/" + (q[0] - q[1] - q[2]).toFixed(1)).join(", ") + ")");
  }
}
ok(p.__err.length === 0, "console pulita " + p.__err.join(" | "));
await b.close(); console.log(`\n${n - ko}/${n}`); process.exit(ko ? 1 : 0);
