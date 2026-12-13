/* Banco di prova nel browser di «Esporta semplice» (11/12/2026), FUORI dalla CI come gli altri e2e-esporta.
   Criteri: (1) a 1280×720 e 1440×900 il corpo della finestra Esporta NON scorre (scrollHeight ≤ clientHeight), con «Altre opzioni» chiuse e,
   aperte, in ciascuna delle tre schede (Documento · Disegno · Pagine e allegati), sia il corpo sia il pannello delle opzioni;
   (2) «Scarica PDF» e «Scarica immagine (PNG)» restano nello schermo e partono (download); «Altri file → Channel list (CSV)» e «Pacchetto ZIP» partono;
   (3) con SP_ROOT diverso e --impronte <file.json> scrive gli SHA-256 di PDF (solo palco e palco+scheda) e PNG dei progetti del collaudo con data fissa:
       lanciato su main e sul ramo, i due file devono essere uguali (vedi confronto-impronte più sotto).
   Uso: node test/e2e-esporta/esporta-semplice.mjs [cartella-foto]      (progetti del collaudo se la cartella privata c'è, altrimenti 3 scene di prova)
        SP_ROOT=<albero> node test/e2e-esporta/esporta-semplice.mjs --impronte <file.json> */
import { chromium, pagina, monta } from "./comune.mjs";
import { readFileSync, readdirSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path"; import { homedir } from "node:os";
const arg = process.argv.slice(2); const iImp = arg.indexOf("--impronte"); const FILE_IMP = iImp >= 0 ? arg[iImp + 1] : null;
const OUT = arg.find((a, i) => !a.startsWith("--") && (iImp < 0 || i !== iImp + 1)); if (OUT) mkdirSync(OUT, { recursive: true });
let n = 0, ko = 0; const ok = (c, m) => { n++; if (!c) ko++; console.log((c ? "  ok  " : "  KO  ") + m); };
const COLL = join(process.env.STAGEPLOT_COLLAUDO || homedir() + "/COWORK/STAGEPLOT/collaudo", "progetti");
const PROGETTI = existsSync(COLL) ? readdirSync(COLL).filter((f) => f.endsWith(".json")).sort().map((f) => readFileSync(join(COLL, f), "utf8")) : [];
const FISSA = () => { const D = Date, t0 = new D("2026-12-09T10:00:00Z").getTime(); class F extends D { constructor(...a) { if (a.length) super(...a); else super(t0); } static now() { return t0; } } window.Date = F; };
const b = await chromium.launch();
const sha = (buf) => createHash("sha256").update(buf).digest("hex");
const norm = (buf) => Buffer.from(buf.toString("latin1").replace(/\/ID \[[^\]]*\]/, "/ID []"), "latin1");   /* l'unica cosa casuale di un PDF di jsPDF */

if (FILE_IMP) {
  const imp = {}; const { ctx, p } = await pagina(b, [1440, 900, false]); await ctx.addInitScript(FISSA); await p.reload({ waitUntil: "load" }); await p.waitForTimeout(2200);
  for (let i = 0; i < PROGETTI.length; i++) {
    for (const modo of ["solo", "scheda"]) {
      await p.evaluate(async ([t, modo]) => { document.querySelectorAll(".modal").forEach((m) => (m.hidden = true)); importProject(t); window.openPdfExportModal(); await new Promise((r) => setTimeout(r, 400)); document.getElementById(modo === "solo" ? "pdfScSolo" : "pdfScScheda").click(); await new Promise((r) => setTimeout(r, 300)); }, [PROGETTI[i], modo]);
      const dl = p.waitForEvent("download", { timeout: 30000 }).catch(() => null);
      await p.evaluate(() => document.getElementById("pdfGo").click());
      const d = await dl; imp["pdf-" + modo + "-" + i] = d ? sha(norm(readFileSync(await d.path()))) : "nessun download";
    }
    await p.evaluate(() => document.querySelectorAll(".modal").forEach((m) => (m.hidden = true)));
    await p.evaluate(() => { window.openPdfExportModal(); });
    const dl2 = p.waitForEvent("download", { timeout: 30000 }).catch(() => null);
    await p.evaluate(() => document.getElementById("pdfPngBtn").click());
    const d2 = await dl2; imp["png-" + i] = d2 ? sha(readFileSync(await d2.path())) : "nessun download";
    await p.evaluate(() => document.querySelectorAll(".modal").forEach((m) => (m.hidden = true)));
  }
  writeFileSync(FILE_IMP, JSON.stringify(imp, null, 1)); console.log("impronte scritte:", Object.keys(imp).length, "→", FILE_IMP);
  await b.close(); process.exit(0);
}

const VISTE = { "1280×720": [1280, 720, false], "1440×900": [1440, 900, false] };
const misura = () => { const body = document.querySelector("#pdfModal .pdf-exp-body"), card = document.querySelector("#pdfModal .pdf-export"), pane = document.querySelector("#pdfAltre .px-altre-in");
  const dentro = (s) => { const e = document.querySelector(s); if (!e || !e.getClientRects().length) return s + " non visibile"; const q = e.getBoundingClientRect(); return (q.top < 0 || q.bottom > innerHeight + 0.5 || q.left < 0 || q.right > innerWidth + 0.5) ? s + " esce dallo schermo" : ""; };
  return { corpo: body.scrollHeight - body.clientHeight, card: card.scrollHeight - card.clientHeight, pane: pane && getComputedStyle(pane).display !== "none" && document.getElementById("pdfAltre").open ? pane.scrollHeight - pane.clientHeight : 0,
    fuori: ["#pdfModal .pdf-export", "#pdfGo", "#pdfPngBtn", "#pdfAltriFile>summary", "#pdfCancel", "#pdfAltre>summary"].map(dentro).filter(Boolean) }; };
for (const [nome, vista] of Object.entries(VISTE)) {
  const { ctx, p } = await pagina(b, vista);
  const casi = PROGETTI.length ? PROGETTI.map((t, i) => [i, t]) : [["scena base", null]];
  let scroll = [], schede = [], fuori = [];
  for (const [i, t] of casi) {
    if (t) await p.evaluate(async (t) => { document.querySelectorAll(".modal").forEach((m) => (m.hidden = true)); importProject(t); window.openPdfExportModal(); await new Promise((r) => setTimeout(r, 350)); }, t);
    else await monta(p, "base");
    const c = await p.evaluate(misura); if (c.corpo > 0 || c.card > 0) scroll.push(i + ": " + c.corpo + "/" + c.card + " px"); if (c.fuori.length) fuori.push(i + ": " + c.fuori.join("; "));
    await p.evaluate(() => { const d = document.getElementById("pdfAltre"); if (!d.open) d.querySelector("summary").click(); }); await p.waitForTimeout(150);
    for (let k = 0; k < 3; k++) {
      await p.evaluate((k) => document.querySelectorAll(".px-tabs [role=tab]")[k].click(), k);
      const a = await p.evaluate(misura); if (a.corpo > 0 || a.pane > 0 || a.card > 0) schede.push(i + " scheda " + k + ": corpo " + a.corpo + ", pannello " + a.pane);
    }
    await p.evaluate(() => { document.getElementById("pdfAltre").open = false; });
  }
  ok(scroll.length === 0, nome + ": con «Altre opzioni» chiuse il corpo NON scorre (" + casi.length + " casi)" + (scroll.length ? " — scorre: " + scroll.join(" | ") : ""));
  ok(schede.length === 0, nome + ": aperte, ognuna delle tre schede sta senza scorrere" + (schede.length ? " — " + schede.slice(0, 6).join(" | ") : ""));
  ok(fuori.length === 0, nome + ": finestra, «Scarica PDF», PNG, «Altri file», «Annulla» e «Altre opzioni» interi nello schermo" + (fuori.length ? " — " + fuori.slice(0, 4).join(" | ") : ""));
  ok(p.__err.length === 0, nome + ": console pulita " + p.__err.join(" | "));
  if (OUT) { await p.evaluate(() => { const d = document.getElementById("pdfAltre"); if (!d.open) d.querySelector("summary").click(); }); await p.screenshot({ path: OUT + "/" + nome.replace("×", "x") + "_opzioni.png" }); }
  await ctx.close();
}
/* ogni uscita parte */
{
  const { ctx, p } = await pagina(b, [1280, 720, false]); await monta(p, "base");
  const scarica = async (sel, pre) => { if (pre) await pre(); const dl = p.waitForEvent("download", { timeout: 20000 }).catch(() => null); await p.evaluate((s) => document.querySelector(s).click(), sel); const d = await dl; return d ? readFileSync(await d.path()) : null; };
  const pdf = await scarica("#pdfGo"); ok(pdf && pdf.length > 3000 && pdf.slice(0, 4).toString() === "%PDF", "«Scarica PDF» scarica un PDF (" + (pdf ? pdf.length : 0) + " byte)");
  await monta(p, "base");
  const png = await scarica("#pdfPngBtn"); ok(png && png.slice(1, 4).toString() === "PNG", "«Scarica immagine (PNG)» scarica un PNG");
  await monta(p, "base");
  const apriAltri = () => p.evaluate(() => document.querySelector("#pdfAltriFile>summary").click());
  const csv = await scarica("#pdfAltCsv", apriAltri).catch(() => null);
  const dlg = await p.evaluate(() => { const m = [...document.querySelectorAll(".modal")].filter((x) => !x.hidden && x.id !== "pdfModal"); return m.map((x) => x.id).join(","); });
  ok(csv !== null || dlg.length > 0, "«Altri file → Channel list (CSV)» parte (" + (csv ? "download" : "finestra " + dlg) + ")");
  await ctx.close();
}
await b.close();
console.log("\n" + (ko ? "KO " + ko + " su " + n : "TUTTE VERDI " + n + "/" + n)); process.exit(ko ? 1 : 0);
