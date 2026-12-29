/* DISEGNO IDENTICO (condivisione, lotto 1a, 29/12/2026), FUORI dalla CI come gli altri e2e-*: il palco filtrato per un collaboratore si disegna come quello intero.
   Su tutte le scene di tutti i progetti del collaudo (cartella privata accanto al repo: senza, SALTATO, exit 0), più due progetti finti con ogni tipo di elemento:
   - «Nomi» acceso: lo stesso disegno, segno per segno (il testo SVG della scena è uguale);
   - «Nomi» spento: le stesse figure al loro posto; cambiano solo le scritte (si confronta la scena senza i nomi).
   Le differenze si stampano come numeri e tipi di elemento, mai come testo: i progetti sono privati.
   Uso: zsh ~/COWORK/AGENTE/strumenti/a_turno.sh browser node test/e2e-render/condivisi.mjs   (serve deno) */
import { createRequire } from "node:module";
import { execFileSync } from "../aiuti/processi.mjs";
import { readFileSync, existsSync, statSync, readdirSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
const require = createRequire((process.env.REVIEW_DIR || homedir() + "/COWORK/STAGEPLOT/review") + "/package.json");
const { chromium } = require("playwright");
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };
function cartella() {
  if (process.env.STAGEPLOT_COLLAUDO) return process.env.STAGEPLOT_COLLAUDO;
  for (let d = ROOT, i = 0; i < 8; i++, d = dirname(d)) { const c = join(d, "collaudo"); if (existsSync(join(c, "progetti"))) return c; }
  return null;
}
const BASE = cartella();
if (!BASE) { console.log("disegno identico SALTATO: cartella privata dei progetti non trovata."); process.exit(0); }
const file = readdirSync(join(BASE, "progetti")).filter((f) => /^\d+\.json$/.test(f)).sort();
const docs = file.map((f) => ({ n: f.replace(".json", ""), doc: JSON.parse(readFileSync(join(BASE, "progetti", f), "utf8")) }));

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block", locale: "it-IT", timezoneId: "Europe/Rome" });
await ctx.route("**/*", (r) => {
  const u = new URL(r.request().url());
  if (u.hostname !== "stageplot.it") return r.abort();
  let f = join(ROOT, decodeURIComponent(u.pathname)); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
  if (!existsSync(f)) return r.fulfill({ status: 404, body: "" });
  r.fulfill({ status: 200, contentType: T[extname(f)] || "application/octet-stream", body: readFileSync(f) });
});
const p = await ctx.newPage(); const errori = []; p.on("pageerror", (e) => errori.push(e.message));
await p.goto("https://stageplot.it/app/?render=1", { waitUntil: "load" });
await p.waitForFunction(() => window.__stageplotRenderPronto === true, null, { timeout: 60000 });
await p.evaluate(async () => { for (const f of ["iconeEsportaAttendi", "piediEsportaAttendi", "proEsportaAttendi"]) { try { if (typeof window[f] === "function") await window[f]("vista"); } catch (e) { /* un'icona che manca manca in tutti e due i disegni */ } } });

/* due progetti finti: ogni tipo del catalogo come nasce, e ogni tipo con gli interruttori girati */
docs.push(...await p.evaluate(() => {
  const vuoto = (st) => ({ _doc: 1, active: "V1", variants: [{ id: "V1", name: "Versione 1", state: st }] }), out = [];
  loadDoc(vuoto({ _v: SCHEMA_VERSION, titolo: "x", stage: { w: 4400, d: 4400, blocks: [{ x: 0, y: 0, w: 4400, d: 4400 }] }, items: [] }));
  Object.keys(TYPES).filter((t) => t !== "custshape").forEach((t, i) => { try { const it = addItem(t, null, true); if (it) { it.x = (i % 20) * 210 + 110; it.y = Math.floor(i / 20) * 210 + 110; } } catch (e) { /* tipo che non nasce da solo */ } });
  out.push({ n: "tutti i tipi", doc: JSON.parse(docToJSON()) });
  state.ordineAuto = true; state.coloreFamiglie = true; state.quoteDaTerra = true; state.latiTeatro = true; state.misureStile = "mx"; state.pedMisure = "h"; state.zonaGap = 40; state.docUnits = "both"; state.docLang = "en"; state.etichette = "entrambi"; state.sonorizzazione = "misto"; state.luci = { sospeso: true }; state.layerAudio = true; state.layerPower = true;
  state.zones = [{ id: "z1", kind: "audio", label: "Coro", x: 100, y: 100, w: 300, d: 200, notes: "x", channels: 8 }, { id: "z2", kind: "power", label: "Band", x: 600, y: 100, w: 300, d: 200, supply: "x", outlets: 6 }];
  state.items.forEach((it, i) => { Object.assign(it, { sedia: i % 2 === 0, leggio: i % 3 === 0, donna: i % 2 === 1, posa: i % 2 ? "piedi" : undefined, look: i % 5 ? "illustrato" : "schematico", persona: i % 4 ? "Pia" : undefined, headMic: "asta", micMode: ["tonda", "giraffa", "mano", "pano", "archetto", "lavalier"][i % 6], pedaliera: i % 2 === 0, ampli: i % 3 === 0, mir: i % 7 === 0, lucetta: i % 2 === 0, puntale: true, doppia: i % 4 === 0, primoDx: i % 2 === 0, lblSize: 10 + i % 10, lblOff: i % 9, rot: (i * 15) % 360, taglia: "10", tinta: "bianco", locked: i % 6 === 0, vsec: i % 3, leggioDist: i % 20, label2: i % 4 === 0 ? "Violino" : undefined, poltrona: i % 8 === 0, sgabTipo: "voce", podio: i % 5 === 0, micType: "collodoca", mic: true, ascolto: "iem" }); });
  out.push({ n: "tutti gli interruttori", doc: JSON.parse(docToJSON()) });
  return out;
}));

/* Differenze VOLUTE, valutate una per una: ciò che il disegno mostra e il collaboratore non deve ricevere. Tolte queste dal palco intero, il resto dev'essere identico.
   cab, elec, mond, inputs, outputs, buses = patch, corrente e ascolti: colorano le porte dello stage box e numerano i personal mixer (parte «Canali e ascolti», non in questo giro).
   elemento.note = il puntino che dice «qui c'è una nota»: la nota è del titolare, e anche il fatto che ci sia. */
const VOLUTE = ["cab", "elec", "mond", "inputs", "outputs", "buses", "elemento.note"];
const scene = docs.flatMap(({ n, doc }) => (Array.isArray(doc.variants) ? doc.variants : [{ id: "V1", name: "Versione 1", state: doc }]).map((v) => ({ n, v })));
const filtrate = JSON.parse(execFileSync("deno", ["run", "--allow-read=" + join(ROOT, "supabase"), join(ROOT, "test/e2e-render/condivisi-filtra.ts")], { cwd: ROOT, input: JSON.stringify(scene.map((s) => s.v.state)), maxBuffer: 1 << 30 }).toString());

const guai = [], mancanti = new Set(); const volute = {}; let conNomi = 0, senzaNomi = 0, elementi = 0;
for (let i = 0; i < scene.length; i++) {
  const { n, v } = scene[i];
  const r = await p.evaluate(({ intero, con, senza, nome, VOLUTE }) => {
    const copia = (x) => JSON.parse(JSON.stringify(x)); let quadro = null;
    /* il numero nei codici interni («L526_…», «pcl17») è un contatore che sale a ogni disegno: si pareggia */
    const disegna = (st) => { loadDoc({ _doc: 1, active: "V1", variants: [{ id: "V1", name: nome, state: copia(st) }] }); state.printFrame = null;
      return stageSceneSvg(quadro || (quadro = pngVbCentrato()), { senzaCavi: true }).replace(/\bL\d+_/g, "L_").replace(/\bpcl\d+\b/g, "pcl"); };
    /* le figure senza le scritte: via i nomi, i testi e le lineette che li legano */
    const figure = (s) => { const d = new DOMParser().parseFromString(s, "image/svg+xml"); d.querySelectorAll("text,.item-lbls,style").forEach((x) => x.remove()); return new XMLSerializer().serializeToString(d); };
    const togli = (st, k) => { const c = copia(st); if (k.startsWith("elemento.")) (c.items || []).forEach((x) => delete x[k.slice(9)]); else delete c[k]; return c; };
    const cerca = (st, uguale) => { let c = st; const usate = []; for (const k of VOLUTE) { const t = togli(c, k); if (disegna(t) !== disegna(c)) usate.push(k); c = t; } return { uguale: uguale(disegna(c)), usate }; };
    disegna(intero); disegna(con);   /* il primo giro misura le figure: da qui in poi le stesse misure per tutti */
    const c = disegna(con), nCon = state.items.length, a = disegna(intero), tipi = state.items.length;
    /* una casella di testo libero con «Nomi» spento non esce: si toglie anche dall'intero */
    const st = copia(intero); st.items = (st.items || []).filter((x) => !(x.type === "testo" || (x.type === "forma" && x.shape === "testo"))); st.etichette = "strumento";
    const c2 = figure(disegna(senza)), a2 = figure(disegna(st));
    return { con: a === c ? { uguale: true, usate: [] } : cerca(intero, (x) => x === c), senza: a2 === c2 ? { uguale: true, usate: [] } : cerca(st, (x) => figure(x) === c2), tipi, nCon };
  }, { intero: v.state, con: filtrate[i].con, senza: filtrate[i].senza, nome: v.name || "Versione 1", VOLUTE });
  elementi += r.tipi;
  if (r.con.uguale && !r.con.usate.length) conNomi++; if (r.senza.uguale && !r.senza.usate.length) senzaNomi++;
  for (const k of new Set([...r.con.usate, ...r.senza.usate])) volute[k] = (volute[k] || 0) + 1;
  if (!r.con.uguale || !r.senza.uguale) guai.push(`progetto ${n}, scena ${i}: «Nomi» acceso ${r.con.uguale ? "uguale" : "DIVERSO"}, spento ${r.senza.uguale ? "stesse figure" : "FIGURE DIVERSE"} (${r.tipi} elementi, ${r.nCon} filtrati)`);
  /* le chiavi che il filtro lascia fuori: si elencano, si valutano a mano (specifica § 7) */
  for (const k of Object.keys(v.state)) if (!(k in filtrate[i].con)) mancanti.add(k);
  const f = new Map(filtrate[i].con.items.map((x) => [x.id, x]));
  for (const it of v.state.items || []) { const g = f.get(it.id); if (g) for (const k of Object.keys(it)) if (!(k in g) && it[k] !== undefined && it[k] !== null) mancanti.add("elemento." + k); }
}
await b.close();
console.log(`scene ${scene.length}, elementi ${elementi}: «Nomi» acceso identiche ${conNomi}, «Nomi» spento stesse figure ${senzaNomi}`);
console.log("differenze volute, in quante scene si vedono: " + JSON.stringify(volute));
console.log("chiavi che non escono: " + [...mancanti].sort().join(" "));
for (const g of guai.slice(0, 40)) console.log("  ✗ " + g);
if (errori.length) console.log("errori della pagina: " + errori.length);
process.exit(guai.length || errori.length ? 1 : 0);
