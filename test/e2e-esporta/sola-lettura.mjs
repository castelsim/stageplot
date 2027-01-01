/* SOLA LETTURA (31/12/2026). Chi è invitato «Può guardare» selezionava e spostava le pedane, con il pannello di modifica aperto.
   Per ogni pagina in cui non si può modificare si fanno i gesti veri (mouse, dito, tastiera, menu, rilascio di file) e si guarda che cosa è cambiato:
   il palco, la selezione, il pannello, ciò che si è aperto, la copia locale di chi guarda, le scritture in rete. Lo zoom e lo spostamento della vista devono restare.
   Solo dati inventati, rete esterna bloccata, cloud finto.
   Uso: node test/e2e-esporta/sola-lettura.mjs           (SP_ROOT=<altro albero> · PAGINE=condiviso,link · MOTORI=chromium,webkit · TABELLA=1) */
import { createRequire } from "node:module";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, extname } from "node:path";
import { homedir } from "node:os";
import { chromium, ROOT } from "./comune.mjs";
import { FINTO_JS, USER, PID } from "../e2e-salvataggio/cloud-finto.mjs";

const require = createRequire((process.env.REVIEW_DIR || homedir() + "/COWORK/STAGEPLOT/review") + "/package.json");
const { webkit } = require("playwright");
const T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2" };
const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0, ko = 0;
const ok = (c, m) => { n++; if (!c) { ko++; console.log("  ✗", m); } else if (process.env.TUTTE) console.log("  ✓", m); };

const TAGLIE = { pc: { viewport: { width: 1440, height: 900 } }, telefono: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } };
/* che cosa risponde il cloud finto alle tre porte di lettura; `rete` raccoglie ogni richiesta che scrive */
const ADMIN = (readFileSync(join(ROOT, "index.template.html"), "utf8").match(/var ADMIN_ID="([0-9a-f-]{36})"/) || [])[1];
async function contesto(b, taglia, { doc, kind, consulente }, rete) {
  const ctx = await b.newContext({ ...TAGLIE[taglia], serviceWorkers: "block", locale: "it-IT", timezoneId: "Europe/Rome", acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem("sp_onboarded", "1"); localStorage.setItem("sp_welcome", "1"); if (!sessionStorage.getItem("sl_anonimo")) localStorage.setItem("sb-vsodplqkuvnsdiikvmjb-auth-token", "1"); window.__rpcFinte = { cnd_miei: () => ({ ok: true, attivo: true, inviti: [], concerti: [] }) }; } catch (e) {} });
  await ctx.exposeFunction("__dbRun", async (j) => { const st = JSON.parse(j); if (st.op !== "select") rete.push(st.op + " " + st.table); return { data: st.mode ? null : [], error: null }; });
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
  await ctx.route("**/*", async (r) => {
    const u = new URL(r.request().url());
    if (u.hostname.endsWith("supabase.co")) {
      if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
      const rispondi = (o) => r.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify(o) });
      if (u.pathname.includes("condiviso-leggi")) {
        const corpo = JSON.parse(r.request().postData() || "{}");
        if (corpo.miei) return rispondi({ inviti: [], concerti: [] });
        const stato = JSON.parse(doc).variants[0].state;
        return rispondi({ segno: "s1", evento: { titolo: "Concerto di prova", data: "2027-05-08", luogo: "Teatro Inventato" }, titolare: { nome: "Ada Prova", email: "ada@collaudo.invalid" }, parti: ["palco", "orari"], palco: { stato, nome: "Versione 1" }, orari: [{ ora: "18:00", cosa: "Prova suono" }] });
      }
      if (u.pathname.includes("get-shared-project")) return rispondi({ kind, title: "Band di prova", data: JSON.parse(doc), venue_image: null, updated_at: "2026-12-10T10:00:00Z", is_locked: false, piuRecente: false });
      if (r.request().method() !== "GET") rete.push(r.request().method() + " " + u.pathname);
      return r.fulfill({ status: 404, headers: cors, body: "{}" });
    }
    if (u.hostname !== "stageplot.it") return r.abort();
    if (u.pathname === "/vendor/supabase.min.js") return r.fulfill({ status: 200, contentType: "text/javascript", body: consulente ? FINTO_JS.split(USER.id).join(ADMIN) : FINTO_JS });
    let f = join(ROOT, decodeURIComponent(u.pathname)); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
    if (!existsSync(f)) return r.fulfill({ status: 404, body: "" });
    return r.fulfill({ status: 200, contentType: T[extname(f)] || "application/octet-stream", body: readFileSync(f) });
  });
  return ctx;
}
async function apri(ctx, url) {
  const p = await ctx.newPage(); p.__err = [];
  p.on("pageerror", (e) => p.__err.push(e.message));
  await p.goto("https://stageplot.it/app/" + url, { waitUntil: "load" });
  await p.waitForTimeout(2500);
  await p.evaluate(() => document.querySelectorAll(".modal").forEach((m) => (m.hidden = true)));
  return p;
}

/* Il progetto inventato: due pedane (una col lucchetto), persone, un oggetto minuscolo, americana, tappeto, testo, cavi. */
async function progettoFinto(b) {
  const ctx = await contesto(b, "pc", { doc: "{}", kind: "project" }, []);
  const p = await apri(ctx, "");
  const doc = await p.evaluate(() => {
    state.titolo = "Concerto di prova"; state.stage = { w: 1200, d: 800, blocks: [{ x: 0, y: 0, w: 1200, d: 800 }] }; recalcStageBBox(); state.items = [];
    const pon = (t, x, y, altro) => { const it = addItem(t, { x, y }, true); if (!it) throw new Error("tipo " + t); Object.assign(it, { x, y }, altro || {}); return it; };
    pon("pedana", 300, 250); pon("pedana", 900, 250, { locked: true }); pon("violapost", 250, 600); pon("cantante", 550, 600, { label: "Voce", watt: 800 });   /* un carico: così c è anche la linea di corrente */
    pon("dimono", 450, 430); pon("americana", 600, 80); pon("tappeto", 900, 500); pon("testo", 950, 720, { label: "Nota di prova" }); pon("stagebox", 80, 720); pon("wedge", 700, 720); pon("truss", 300, 80); pon("distro32", 1120, 720); pon("distro32", 1120, 80);
    state.elec = Object.assign(state.elec || {}, { on: true, visible: true, supply: { kind: "rete", x: 0, y: 0 } });
    funzImposta({ conn: true, liste: true }); state.funzioniAutore = { conn: true, liste: true }; state.cab.on = true; state.cab.mode = "auto"; state.elec.mode = "auto"; __elecRes = null;
    render(); if (!document.querySelector("#svg .cab-hit") || !document.querySelector("#svg .elec-hit")) throw new Error("nel palco di prova mancano i cavi audio o la corrente"); return docToJSON();
  });
  await ctx.close();
  return doc;
}

/* che cosa c'è adesso */
const foto = (p) => p.evaluate(() => {
  const s = stateToJSON(), vis = (e) => !!(e && !e.hidden && e.getClientRects().length && getComputedStyle(e).visibility !== "hidden");
  const aperti = [["menu del cavo", "#cabCtxMenu"], ["ricerca rapida", "#quickAdd"], ["campo sul palco", "body > textarea"], ["conferma", "#confirmModal"]].filter(([, q]) => [...document.querySelectorAll(q)].some(vis)).map(([nome]) => nome);
  const props = document.getElementById("props");
  const comandi = props && vis(props) ? [...props.querySelectorAll("button")].filter((x) => vis(x) && /^(Elimina|Duplica|⇋ ?Specchia|Specchia)$/.test(x.textContent.trim()) && x.getBoundingClientRect().left < innerWidth).map((x) => x.textContent.trim()) : [];
  return {
    palco: s,
    n: state.items.length, scelti: selIds().length + (selCab ? 1 : 0) + (selElec ? 1 : 0) + (selMond ? 1 : 0), pannello: comandi.join(","), aperti: aperti.join(","),
    locale: localStorage.getItem("stageplot_v1"), vista: [vb.x, vb.y, vb.w].map((x) => Math.round(x)).join(",")
  };
});
/* torna com'era prima del gesto */
async function rimetti(p, stato) {
  await p.keyboard.press("Escape");
  await p.evaluate((stato) => {
    ["quickAdd", "confirmModal"].forEach((i) => { const e = document.getElementById(i); if (e) e.hidden = true; });
    document.querySelectorAll("#cabCtxMenu, body > textarea").forEach((e) => e.remove());
    document.querySelectorAll("#mList.open, #mActions.open, .mdrawer-bd.show").forEach((e) => e.classList.remove("open", "show"));
    selElec = null; selMond = null; lastDown = null;   /* senza, due clic a meno di 400 ms sarebbero un doppio clic */
    if (!document.body.classList.contains("viewmode")) funzImposta({ conn: true, liste: true });   /* PRIMA di importare: a funzione spenta l app spegne i cavi */
    importProject(stato, { keepCloud: true, persist: false, autosave: false, vista: true });
    clearSelection(); selCab = null; selCabSet = {}; document.body.classList.remove("props-expanded");
    render(); renderProps(); fit();
    if (window.__slDopo) window.__slDopo();
  }, stato);
  await p.waitForTimeout(60);
}

/* punti sullo schermo */
const centro = (p, tipo, i = 0) => p.evaluate(([tipo, i]) => { const it = state.items.filter((x) => x.type === tipo)[i]; if (!it) return null; const m = document.querySelector("#svg .item[data-id='" + it.id + "']"); if (!m) return null; const q = scenaSvg().getScreenCTM(); return { x: q.a * it.x + q.c * it.y + q.e, y: q.b * it.x + q.d * it.y + q.f, id: it.id }; }, [tipo, i]);
const diElemento = (p, sel) => p.evaluate((sel) => { const e = [...document.querySelectorAll(sel)].find((x) => x.getBoundingClientRect().width > 0 || x.getBoundingClientRect().height > 0); if (!e) return null; if (e.getTotalLength) { const pt = e.getPointAtLength(e.getTotalLength() / 2), m = e.getScreenCTM(); return { x: m.a * pt.x + m.c * pt.y + m.e, y: m.b * pt.x + m.d * pt.y + m.f }; } const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, sel);
const vuoto = (p) => p.evaluate(() => { const q = scenaSvg().getScreenCTM(); return { x: q.a * 750 + q.e, y: q.d * 400 + q.f }; });
async function trascina(p, a, dx = 60, dy = 45) { if (!a) throw new Error("bersaglio mancante: " + (await p.evaluate(() => JSON.stringify({ n: state.items.length, tipi: state.items.map((i) => i.type), nodi: document.querySelectorAll("#svg .item").length })))); await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move(a.x + dx / 2, a.y + dy / 2, { steps: 4 }); await p.mouse.move(a.x + dx, a.y + dy, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(150); }
const scegli = (p, tipo) => p.evaluate((tipo) => { const it = state.items.find((x) => x.type === tipo); selectOne(it.id); render(); renderProps(); svg.focus(); }, tipo);
async function tasti(p, tipo, ...k) { await scegli(p, tipo); for (const x of k) { await p.keyboard.press(x); await p.waitForTimeout(60); } }
const MOD = process.platform === "darwin" ? "Meta" : "Control";

/* ── i gesti: [mezzo, nome, fare] · fare ritorna "salta" quando sul palco di quella pagina non c'è il bersaglio ── */
const conPunto = (trova, poi) => async (p, c) => { const a = await trova(p); if (!a) return "salta"; return poi(p, a, c); };
const MOUSE = [
  ...["pedana", "violapost", "cantante", "dimono", "americana", "truss", "tappeto", "testo"].map((t) => ["mouse", "trascina " + t, conPunto((p) => centro(p, t), (p, a) => trascina(p, a))]),
  ["mouse", "clic sulla pedana", conPunto((p) => centro(p, "pedana"), async (p, a) => { await p.mouse.click(a.x, a.y); })],
  ["mouse", "doppio clic sulla pedana", conPunto((p) => centro(p, "pedana"), async (p, a) => { await p.mouse.dblclick(a.x, a.y); })],
  ["mouse", "doppio clic sul testo", conPunto((p) => centro(p, "testo"), async (p, a) => { await p.mouse.dblclick(a.x, a.y); })],
  ["mouse", "doppio clic sul vuoto, scrive, Invio", conPunto(vuoto, async (p, a) => { await p.mouse.dblclick(a.x, a.y); await p.waitForTimeout(150); const aperta = await p.evaluate(() => { const q = document.getElementById("quickAdd"); return !!(q && !q.hidden && q.getClientRects().length); }); if (aperta) { await p.keyboard.type("microfono"); await p.waitForTimeout(150); await p.keyboard.press("Enter"); } })],
  ["mouse", "lucchetto della pedana", async (p) => { await scegli(p, "pedana"); const a = await diElemento(p, "#svg .lock-handle .lk-hit"); if (!a) return "salta"; await p.mouse.click(a.x, a.y); }],
  ["mouse", "maniglia che ruota", async (p) => { await scegli(p, "pedana"); const a = await diElemento(p, "#svg .rot-handle .rh-hit"); if (!a) return "salta"; await trascina(p, a, 70, 40); }],
  ["mouse", "maniglia che allunga", async (p) => { await scegli(p, "pedana"); const a = await diElemento(p, "#svg .rs-grab, #svg .rs-handle"); if (!a) return "salta"; await trascina(p, a, -60, -40); }],
  ["mouse", "clic sul cavo", conPunto((p) => diElemento(p, "#svg .cab-hit"), async (p, a) => { await p.mouse.click(a.x, a.y); })],
  ["mouse", "tasto destro sul cavo", conPunto((p) => diElemento(p, "#svg .cab-hit"), async (p, a) => { await p.mouse.click(a.x, a.y, { button: "right" }); await p.waitForTimeout(150); })],
  ["mouse", "doppio clic sul cavo", conPunto((p) => diElemento(p, "#svg .cab-hit"), async (p, a) => { await p.mouse.dblclick(a.x, a.y); })],
  ["mouse", "trascina il cavo scelto", conPunto((p) => diElemento(p, "#svg .cab-hit"), async (p, a) => { await p.mouse.click(a.x, a.y); await p.waitForTimeout(500); const s = await diElemento(p, "#svg .cab-seg-hit, #svg .cab-endpt-hit"); await trascina(p, s || a, 50, 50); })],
  ["mouse", "trascina il capo di un cavo", conPunto((p) => diElemento(p, "#svg .cab-hit"), async (p, a) => { await p.mouse.click(a.x, a.y); await p.waitForTimeout(500); const s = await diElemento(p, "#svg .cab-endpt"); if (!s) return "salta"; await trascina(p, s, -150, -120); })],
  ["mouse", "clic sul punto d'arrivo dei cavi", conPunto((p) => diElemento(p, "#svg .cab-homehit"), async (p, a) => { await p.mouse.click(a.x, a.y); await p.waitForTimeout(150); })],
  ["mouse", "trascina il punto d'arrivo dei cavi", conPunto((p) => diElemento(p, "#svg .cab-homehit"), (p, a) => trascina(p, a))],
  ["mouse", "trascina la linea elettrica", conPunto((p) => diElemento(p, "#svg .elec-hit"), async (p, a) => { await p.mouse.click(a.x, a.y); await p.waitForTimeout(500); const s = await diElemento(p, "#svg .elec-endpt, #svg .elec-seg-hit"); await trascina(p, s || a, -200, -200); })],
  ["mouse", "Maiusc + riquadro sugli elementi, Canc", async (p) => { const r = await p.evaluate(() => { const q = scenaSvg().getScreenCTM(); return { x: q.a * 30 + q.e, y: q.d * 120 + q.f, x2: q.a * 1150 + q.e, y2: q.d * 770 + q.f }; }); await p.keyboard.down("Shift"); await trascina(p, r, r.x2 - r.x, r.y2 - r.y); await p.keyboard.up("Shift"); await p.keyboard.press("Delete"); await p.waitForTimeout(150); }],
  ["mouse", "Alt + trascina (copia)", conPunto((p) => centro(p, "pedana"), async (p, a) => { await p.keyboard.down("Alt"); await trascina(p, a); await p.keyboard.up("Alt"); })],
  ["mouse", "pulsante Elimina del pannello", async (p) => { await scegli(p, "pedana"); const a = await p.evaluate(() => { const b = [...document.querySelectorAll("#props button")].find((x) => x.textContent.trim() === "Elimina" && x.getClientRects().length); if (!b) return null; const r = b.getBoundingClientRect(); return r.left < innerWidth ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; }); if (!a) return "salta"; await p.mouse.click(a.x, a.y); await p.waitForTimeout(150); }],
  ["mouse", "trascina un elemento dal catalogo", async (p) => { const a = await vuoto(p); await p.evaluate((a) => { const dt = new DataTransfer(), pacco = JSON.stringify({ sp: 1, k: "wedge", over: null }); dt.setData("text/sp-item", pacco); dt.setData("text/plain", pacco); for (const t of ["dragover", "drop"]) svg.dispatchEvent(new DragEvent(t, { dataTransfer: dt, clientX: a.x, clientY: a.y, bubbles: true, cancelable: true })); }, a); await p.waitForTimeout(150); }]
];
/* ogni comando del pannello, e il titolo, premuto con la tastiera: alcuni (il lucchetto, il titolo) non passano da nessuna delle funzioni che si
   difendono da sole, e li ferma solo il blocco del pannello */
const PANNELLO = "tutti i comandi del pannello e il titolo, uno a uno";
async function premiTutto(p) {
  const inizio = Date.now(); let premuti = 0;
  for (const tipo of ["pedana", "cantante"]) {
    const n = await p.evaluate((tipo) => { const it = state.items.find((x) => x.type === tipo); if (!it) return 0; selectOne(it.id); render(); renderProps();
      document.querySelectorAll("#props details").forEach((d) => { d.open = true; });
      document.querySelectorAll('#props .pgh-apri[aria-expanded="false"]').forEach((b) => b.click());
      window.__C = [...document.querySelectorAll("#props button, #props input, #props select, #props textarea" + (window.__verChiusa ? "" : ", #titolo"))]   /* a versione chiusa il titolo si riscrive */.filter((e) => e.getClientRects().length && !e.disabled && !e.matches(".pgh-apri, [type=file]"));
      return window.__C.length; }, tipo);
    for (let i = 0; i < n; i++) {
      const c = await p.evaluate(([i, tipo]) => { const it = state.items.find((x) => x.type === tipo); if (it) { selectOne(it.id); render(); renderProps(); }
        const e = window.__C[i]; if (!e || !e.isConnected) return null; e.focus(); return document.activeElement === e ? e.tagName + ":" + (e.type || "") : null; }, [i, tipo]);
      if (!c) continue;
      premuti++;
      if (/^BUTTON/.test(c)) await p.keyboard.press("Enter");
      else if (/checkbox|radio/.test(c)) await p.keyboard.press("Space");
      else if (/^SELECT|range/.test(c)) { await p.keyboard.press("ArrowDown"); await p.keyboard.press("Tab"); }
      else { await p.keyboard.type("7"); await p.keyboard.press("Tab"); }
    }
  }
  await p.waitForTimeout(150);
  console.log("  · comandi del pannello premuti: " + premuti + " in " + Math.round((Date.now() - inizio) / 1000) + " s");
}
const TASTIERA = [
  ["tastiera", PANNELLO, premiTutto],
  ...[["Canc", "Delete"], ["Backspace", "Backspace"], ["freccia destra", "ArrowRight"], ["Maiusc + freccia", "Shift+ArrowDown"], ["r", "r"], ["d (duplica)", "d"], ["Cmd+D", MOD + "+d"], ["Alt+D", "Alt+d"], ["Alt+R", "Alt+r"], ["] (ordine)", "]"], ["Cmd+X", MOD + "+x"]].map(([nome, k]) => ["tastiera", nome, (p) => tasti(p, "pedana", k)]),
  ["tastiera", "Cmd+C e Cmd+V", (p) => tasti(p, "pedana", MOD + "+c", MOD + "+v")],
  ["tastiera", "Cmd+A e Canc", (p) => tasti(p, "pedana", MOD + "+a", "Delete")],
  ["tastiera", "Cmd+Z, Cmd+Maiusc+Z, Cmd+Y", async (p) => { await p.evaluate(() => { const it = state.items.find((x) => x.type === "pedana"); window.__slX = it.x; }); await tasti(p, "pedana", MOD + "+z", MOD + "+Shift+z", MOD + "+y"); }],
  ["tastiera", "Cmd+S, Cmd+N, Cmd+P", async (p) => { await scegli(p, "pedana"); for (const k of ["s", "Alt+n"]) { await p.keyboard.press(MOD + "+" + k); await p.waitForTimeout(100); } }],
  ["tastiera", "Cmd+A senza aver scelto niente", async (p) => { await p.evaluate(() => { clearSelection(); render(); svg.focus(); }); await p.keyboard.press(MOD + "+a"); await p.waitForTimeout(100); }],
  ["tastiera", "Tab sul palco e Invio", async (p) => { await p.evaluate(() => { clearSelection(); render(); svg.focus(); }); for (const k of ["Tab", "Enter"]) { await p.keyboard.press(k); await p.waitForTimeout(80); } }],
  ["tastiera", "Tab sul palco, freccia e Canc", async (p) => { await p.evaluate(() => { clearSelection(); render(); svg.focus(); }); for (const k of ["Tab", "ArrowRight", "Delete"]) { await p.keyboard.press(k); await p.waitForTimeout(60); } }],
  ["tastiera", "Invio, Tab fino a Elimina, Invio", async (p) => { await scegli(p, "pedana"); await p.keyboard.press("Enter"); const c = await p.evaluate(() => { const b = [...document.querySelectorAll("#props button")].find((x) => x.textContent.trim() === "Elimina" && x.getClientRects().length); if (!b) return false; b.focus(); return document.activeElement === b; }); if (c) { await p.keyboard.press("Enter"); await p.waitForTimeout(150); } }],
  ["tastiera", "scrive nel campo Etichetta", async (p) => { await scegli(p, "pedana"); const c = await p.evaluate(() => { const i = document.getElementById("pLabel"); if (!i || !i.getClientRects().length) return false; i.focus(); return document.activeElement === i; }); if (!c) return "salta"; await p.keyboard.type("Nuovo nome"); await p.keyboard.press("Tab"); await p.waitForTimeout(150); }]
];
/* per ultimo, sempre: apre la modifica della planimetria e lascia la pagina in un altro stato */
const FILE_DAL_COMPUTER = ["mouse", "trascina un'immagine dal computer", async (p) => { await p.evaluate(async () => { const c = document.createElement("canvas"); c.width = 40; c.height = 30; const blob = await new Promise((r) => c.toBlob(r, "image/png")); const dt = new DataTransfer(); dt.items.add(new File([blob], "pianta.png", { type: "image/png" })); const main = document.querySelector("main"); for (const t of ["dragenter", "dragover", "drop"]) main.dispatchEvent(new DragEvent(t, { dataTransfer: dt, bubbles: true, cancelable: true })); }); await p.waitForTimeout(900); }];
/* il dito vero (solo Chromium: i tocchi passano dal protocollo del browser) */
async function tocchi(p, c, passi) { const cdp = c.cdp || (c.cdp = await p.context().newCDPSession(p)); for (const [tipo, punti, attesa] of passi) { await cdp.send("Input.dispatchTouchEvent", { type: tipo, touchPoints: punti.map((q, i) => ({ x: q.x, y: q.y, id: i + 1 })) }); if (attesa) await p.waitForTimeout(attesa); } await p.waitForTimeout(150); }
const tocca = (a) => [["touchStart", [a], 40], ["touchEnd", [], 40]];
const scorre = (a, dx, dy) => [["touchStart", [a], 60], ["touchMove", [{ x: a.x + dx / 2, y: a.y + dy / 2 }], 30], ["touchMove", [{ x: a.x + dx, y: a.y + dy }], 30], ["touchEnd", [], 40]];
const DITO = [
  ...["pedana", "violapost", "dimono", "americana", "truss", "tappeto", "testo"].map((t) => ["dito", "trascina " + t, conPunto((p) => centro(p, t), (p, a, c) => tocchi(p, c, scorre(a, 40, 50)))]),
  ["dito", "tocco e poi trascina la pedana", conPunto((p) => centro(p, "pedana"), async (p, a, c) => { await tocchi(p, c, tocca(a)); await p.waitForTimeout(500); const b = await centro(p, "pedana"); await tocchi(p, c, scorre(b, 40, 50)); })],
  ["dito", "doppio tocco sul testo", conPunto((p) => centro(p, "testo"), (p, a, c) => tocchi(p, c, [...tocca(a), ...tocca(a)]))],
  ["dito", "tocco lungo sulla pedana", conPunto((p) => centro(p, "pedana"), (p, a, c) => tocchi(p, c, [["touchStart", [a], 900], ["touchEnd", [], 40]]))]
];

/* il telefono ha comandi suoi: la barra dell'elemento e l'elenco, che premono quelli veri dal codice */
const premiSe = async (p, sel) => { await p.evaluate(() => { const t = document.getElementById("cloudToast"); if (t) t.remove(); });   /* l avviso coprirebbe il pulsante */
  const b = p.locator(sel); if (!(await b.count()) || !(await b.first().isVisible())) return "salta"; await b.first().click({ timeout: 3000 }); await p.waitForTimeout(250); };
const elenco = async (p, ...comandi) => { await p.evaluate(() => { clearSelection(); render(); }); if ((await premiSe(p, '#mDock [data-dock="elementi"]')) === "salta") return "salta"; for (const c of comandi) { if ((await premiSe(p, c)) === "salta") return "salta"; } };
const TELEFONO = [
  ...[["Elimina", "#mPeekDel"], ["Duplica", "#mPeekDup"], ["Ruota", "#mPeekRot"]].map(([nome, sel]) => ["barra", nome, async (p) => { await scegli(p, "pedana"); return premiSe(p, sel); }]),
  ["elenco", "Tutti, Elimina", (p) => elenco(p, "#mListAll", "#mListDel")],
  ["elenco", "Tutti, In fila", (p) => elenco(p, "#mListAll", "#mListAlign")],
  ["elenco", "Tutti, Copia e Incolla", (p) => elenco(p, "#mListAll", "#mListCopy", "#mListPaste")],
  ["barra", "scrive il titolo in alto", async (p) => { const c = await p.evaluate(() => { const i = document.getElementById("mTitle"); if (!i || !i.getClientRects().length) return false; i.focus(); return document.activeElement === i; }); if (!c) return "salta"; await p.keyboard.type("Altro nome"); await p.keyboard.press("Tab"); await p.waitForTimeout(150); }]
];

/* ── le pagine ── `lettura`: chi guarda non sceglie nemmeno (niente selezione né pannello); altrimenti la regola è «niente cambia» */
const chiudi = (stato) => (p) => p.evaluate((stato) => {
  window.__slDopo = () => { funzImposta({ conn: true, liste: true }); if (stato === "bloccato") applyProjLock(true); else { state.status = "approvato"; applicaVersioneChiusa(); render(); } };
  window.__slDopo();
}, stato);
const PAGINE = [
  { id: "condiviso", nome: "concerto condiviso", url: "?condiviso=" + PID, lettura: true },
  { id: "prova", nome: "«Prova come chi inviti»", url: "?condiviso=" + PID + "&prova=palco,orari", lettura: true },
  { id: "link", nome: "link pubblico da guardare", url: "?view=gettonefinto", kind: "project", lettura: true, anonimo: true },
  { id: "consulenza", nome: "consulenza, lato cliente", url: "?view=gettonefinto", kind: "consultation", lettura: true, anonimo: true },
  { id: "bloccato", nome: "progetto bloccato", url: "", suo: "bloccato" },
  { id: "chiusa", nome: "versione chiusa", url: "", suo: "chiusa" }
];

const MOTORI = (process.env.MOTORI || (process.env.E2E_SOLO_CHROMIUM ? "chromium" : "chromium,webkit")).split(",");
/* In CI (E2E_SOLO_CHROMIUM) una pagina per meccanismo: «prova» e «consulenza» si guardano come il link, il consulente che modifica come il
   proprietario. In locale, senza variabile, le otto pagine e i due motori. */
const volute = (process.env.PAGINE || (process.env.E2E_SOLO_CHROMIUM ? "link,condiviso,bloccato,chiusa,mio" : "")).split(",").filter(Boolean);
const TAB = [];
/* in questi gesti la scelta la impone il banco (scegli/tasti): che resti scelto non dice niente della pagina */
const SCELTA_DAL_BANCO = new Set([PANNELLO, "lucchetto della pedana", "maniglia che ruota", "maniglia che allunga", "pulsante Elimina del pannello", "Canc", "Backspace", "freccia destra", "Maiusc + freccia", "r", "d (duplica)", "Cmd+D", "Alt+D", "Alt+R", "] (ordine)", "Cmd+X", "Cmd+C e Cmd+V", "Cmd+A e Canc", "Cmd+Z, Cmd+Maiusc+Z, Cmd+Y", "Cmd+S, Cmd+N, Cmd+P", "Invio, Tab fino a Elimina, Invio", "scrive nel campo Etichetta"]);
for (const motore of MOTORI) {
  const b = await ({ chromium, webkit })[motore].launch();
  const doc = await progettoFinto(b);
  for (const pg of PAGINE.filter((x) => !volute.length || volute.includes(x.id))) {
    for (const taglia of ["pc", "telefono"]) {
      const t0 = Date.now();   /* il tempo di ogni pagina si legge nel registro della CI: questo banco è il più lungo */
      const rete = [], c = {}, ctx = await contesto(b, taglia, { doc, kind: pg.kind || "project" }, rete);
      if (pg.anonimo) await ctx.addInitScript(() => { try { sessionStorage.setItem("sl_anonimo", "1"); localStorage.removeItem("sb-vsodplqkuvnsdiikvmjb-auth-token"); } catch (e) {} });
      /* prima: chi guarda ha un progetto SUO nello spazio del browser */
      let p = await apri(ctx, "");
      await p.evaluate(() => { state.titolo = "Il mio progetto"; state.items = []; addItem("cantante", { x: 300, y: 300 }); addItem("wedge", { x: 500, y: 300 }); save(); });
      /* la si legge DOPO che la sua scheda si è chiusa (chiudendosi salva ancora una volta), da un indirizzo senza l'app */
      await p.close(); p = await ctx.newPage(); p.__err = []; await p.goto("https://stageplot.it/nessuna-pagina"); const suo = await p.evaluate(() => localStorage.getItem("stageplot_v1"));
      ok(!!suo && suo.includes("Il mio progetto"), `[${motore} ${taglia} ${pg.id}] il progetto di chi guarda è nello spazio locale prima di aprire`);
      await p.close(); rete.length = 0; p = await apri(ctx, pg.url || "");
      if (pg.suo) await p.evaluate((d) => { funzImposta({ conn: true, liste: true }); importProject(d, { persist: false, autosave: false }); fit(); }, doc);
      const stato = await p.evaluate(() => docToJSON());
      if (pg.suo) await chiudi(pg.suo)(p);
      await rimetti(p, stato);
      const prima0 = await foto(p);
      ok(prima0.n === 13, `[${motore} ${taglia} ${pg.id}] la pagina mostra il palco di prova (${prima0.n} elementi)`);
      if (!pg.suo) ok(prima0.locale === suo, `[${motore} ${taglia} ${pg.id}] aprire non tocca il progetto di chi guarda`);
      rete.length = 0;
      const dita = motore === "chromium" ? DITO : MOUSE.filter((g) => /trascina (pedana|violapost|dimono|americana|truss|tappeto|testo)$/.test(g[1]));
      /* il titolo è del documento, non della versione: a versione chiusa si riscrive (lo dice il banner) */
      const gesti = taglia === "pc" ? [...MOUSE, ...TASTIERA, FILE_DAL_COMPUTER] : [...dita, ...TELEFONO.filter((g) => !(pg.suo === "chiusa" && /titolo/.test(g[1])))];
      for (const [mezzo, nome, fare] of gesti) {
        await rimetti(p, stato);
        const a = await foto(p); const r = await fare(p, c); const d = await foto(p);
        const cambi = [];
        if (d.palco !== a.palco) cambi.push(d.n !== a.n ? `elementi ${a.n}→${d.n}` : "palco cambiato");
        if (pg.lettura && mezzo !== "barra" && mezzo !== "elenco" && !SCELTA_DAL_BANCO.has(nome)) { if (d.scelti) cambi.push("selezionato"); if (d.pannello) cambi.push("pannello di modifica (" + d.pannello + ")"); }
        const salva = pg.suo && nome === "Cmd+S, Cmd+N, Cmd+P";   /* sul proprio progetto salvare e aprirne uno nuovo sono leciti */
        if (d.aperti && !salva) cambi.push("si apre: " + d.aperti);
        if (!pg.suo && d.locale !== suo) cambi.push("COPIA LOCALE SCRITTA");
        /* versione chiusa: è un documento proprio e il salvataggio automatico resta (il palco, confrontato per intero, non deve cambiare) */
        if (rete.length) { if (!salva && pg.suo !== "chiusa") cambi.push("RETE: " + rete.join(", ")); rete.length = 0; }
        TAB.push({ motore, taglia, pagina: pg.id, mezzo, nome, esito: r === "salta" ? "—" : cambi.length ? cambi.join(" · ") : "niente" });
        if (r !== "salta") ok(!cambi.length, `[${motore} ${taglia} ${pg.id}] ${mezzo}: ${nome} → ${cambi.join(" · ")}`);
        if (pg.suo && d.locale !== a.locale) TAB.push({ motore, taglia, pagina: pg.id, mezzo, nome: nome + " (copia locale)", esito: "riscritta" });
      }
      /* ciò che DEVE restare a chi guarda: ingrandire, spostare la vista, adattare (su una pagina riaperta da capo) */
      await p.close(); p = await apri(ctx, pg.url); c.cdp = null;
      if (pg.suo) { await p.evaluate((d) => { funzImposta({ conn: true, liste: true }); importProject(d, { persist: false, autosave: false }); fit(); }, doc); await chiudi(pg.suo)(p); }
      rete.length = 0;
      await rimetti(p, stato);
      let v0 = (await foto(p)).vista;
      const q = await vuoto(p);
      if (taglia === "pc") {
        await p.mouse.move(q.x, q.y); await p.mouse.wheel(0, -400); await p.waitForTimeout(200);
        const v1 = (await foto(p)).vista; ok(v1 !== v0, `[${motore} pc ${pg.id}] la rotella ingrandisce`);
        await trascina(p, q, 120, 60); const v2 = (await foto(p)).vista; ok(v2 !== v1, `[${motore} pc ${pg.id}] trascinando il vuoto si sposta la vista`);
        await rimetti(p, stato); v0 = (await foto(p)).vista;
        const su = await centro(p, "pedana"); await trascina(p, su, 120, 60);
        ok((await foto(p)).vista !== v0 || !pg.lettura, `[${motore} pc ${pg.id}] trascinando da sopra un elemento si sposta la vista`);
        await p.evaluate(() => svg.focus()); await p.keyboard.press("a"); await p.waitForTimeout(200); ok((await foto(p)).vista === v0, `[${motore} pc ${pg.id}] «a» riporta la vista a tutto il palco`);
      } else if (motore === "chromium") {
        await tocchi(p, c, scorre(q, 60, 70)); const v1 = (await foto(p)).vista; ok(v1 !== v0, `[${motore} telefono ${pg.id}] un dito sposta la vista`);
        await tocchi(p, c, [["touchStart", [{ x: q.x - 30, y: q.y }, { x: q.x + 30, y: q.y }], 60], ["touchMove", [{ x: q.x - 90, y: q.y }, { x: q.x + 90, y: q.y }], 60], ["touchEnd", [], 40]]);
        ok((await foto(p)).vista !== v1, `[${motore} telefono ${pg.id}] due dita ingrandiscono`);
      }
      if (pg.suo && taglia === "pc") {
        await rimetti(p, stato); let a = await centro(p, "pedana"); await p.mouse.click(a.x, a.y); await p.waitForTimeout(150);
        ok((await foto(p)).scelti === 1, `[${motore} pc ${pg.id}] un clic sceglie ancora l'elemento`);
        await rimetti(p, stato); const r = await p.evaluate(() => { const q = scenaSvg().getScreenCTM(); return { x: q.a * 30 + q.e, y: q.d * 120 + q.f, x2: q.a * 1150 + q.e, y2: q.d * 770 + q.f }; });
        await p.keyboard.down("Shift"); await trascina(p, r, r.x2 - r.x, r.y2 - r.y); await p.keyboard.up("Shift");
        ok((await foto(p)).scelti > 1, `[${motore} pc ${pg.id}] Maiusc + riquadro sceglie ancora`);
      }
      if (pg.id === "condiviso") { await p.click('[data-cnd="scheda"][data-v="orari"]'); await p.waitForTimeout(200); ok(await p.evaluate(() => /Prova suono/.test(document.getElementById("cndVista").textContent)), `[${motore} ${taglia} condiviso] le schede si aprono`); }
      ok(!p.__err.length, `[${motore} ${taglia} ${pg.id}] nessun errore JavaScript: ${p.__err.slice(0, 2).join(" | ")}`);
      console.log("  · " + motore + " " + taglia + " " + pg.id + ": " + Math.round((Date.now() - t0) / 1000) + " s");
      await ctx.close();
    }
  }
  /* la prova contraria: sul proprio progetto e per il consulente gli stessi gesti cambiano il palco */
  for (const [id, nome, url, consulente] of [["mio", "il proprio progetto", "", false], ["consulente", "consulenza, lato consulente", "?view=gettonefinto", true]].filter((x) => !volute.length || volute.includes(x[0]))) {
    for (const taglia of ["pc", "telefono"]) {
      if (taglia === "telefono" && motore !== "chromium") continue;
      const c = {}, ctx = await contesto(b, taglia, { doc, kind: "consultation", consulente }, []);
      const p = await apri(ctx, url);
      if (!consulente) await p.evaluate((d) => { funzImposta({ conn: true, liste: true }); importProject(d, { persist: false, autosave: false }); fit(); }, doc);
      ok(await p.evaluate(() => !document.body.classList.contains("viewmode") && !window.__projLocked), `[${motore} ${taglia} ${id}] ${nome}: la pagina è modificabile`);
      const stato = await p.evaluate(() => docToJSON());
      const prova = async (cosa, fare) => { await rimetti(p, stato); const a = await foto(p); await fare(); const d = await foto(p); ok(d.palco !== a.palco, `[${motore} ${taglia} ${id}] ${cosa} cambia ancora il palco`); };
      if (taglia === "telefono") {
        await prova("il dito che trascina la pedana", async () => tocchi(p, c, scorre(await centro(p, "pedana"), 40, 50)));
        /* sul telefono del consulente la barra dei visitatori copre il pulsante «Elementi» (già così prima, 31/12): l elenco lì non si apre */
        for (const g of TELEFONO.filter((x) => !consulente || x[0] !== "elenco")) await prova("telefono «" + g[1] + "»", async () => ok((await g[2](p)) !== "salta", `[${motore} ${taglia} ${id}] «${g[1]}» ha il suo comando`));
      }
      else {
        await prova("trascinare la pedana", async () => trascina(p, await centro(p, "pedana")));
        await prova("Canc", () => tasti(p, "pedana", "Delete"));
        await prova("il pulsante Elimina col Tab e Invio", async () => TASTIERA.find((g) => g[1] === "Invio, Tab fino a Elimina, Invio")[2](p));
        await prova("i comandi del pannello premuti uno a uno", () => premiTutto(p));
        await prova("scrivere l'etichetta", async () => TASTIERA.find((g) => g[1] === "scrive nel campo Etichetta")[2](p));
        for (const g of MOUSE.filter((x) => /capo di un cavo|punto d'arrivo dei cavi$/.test(x[1]) && x[1].startsWith("trascina"))) await prova(g[1], () => g[2](p));
        await prova("trascinare un elemento dal catalogo", async () => MOUSE.find((g) => g[1] === "trascina un elemento dal catalogo")[2](p));
        await prova("trascinare un'immagine dal computer", async () => FILE_DAL_COMPUTER[2](p));
      }
      ok(!p.__err.length, `[${motore} ${taglia} ${id}] nessun errore JavaScript: ${p.__err.slice(0, 2).join(" | ")}`);
      await ctx.close();
    }
  }
  await b.close();
}
if (process.env.TABELLA) for (const r of TAB) console.log([r.motore, r.taglia, r.pagina, r.mezzo, r.nome, r.esito].join("\t"));
const salti = [...new Set(TAB.filter((r) => r.esito === "—").map((r) => r.taglia + " " + r.pagina + ": " + r.nome))];
if (salti.length) console.log("\nsenza bersaglio su questa pagina (" + salti.length + "):\n  " + salti.join("\n  "));
console.log(`\nsola lettura: ${n - ko}/${n}`);
process.exit(ko ? 1 : 0);
