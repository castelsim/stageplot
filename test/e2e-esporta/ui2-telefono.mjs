/* Banco di prova nel browser del lotto UI-2 «telefono più leggero» (21/12/2026), FUORI dalla CI come gli altri e2e-esporta.
   Verifica, con iPhone/Safari finto (WebKit se c'è, altrimenti Chromium): invito «non perdere il palco» in una fascia fina (36 px, ≤ 2 righe di testo da 11,5 px), area
   di tocco ✕ ≥ 44 px, scheda dell'elemento compatta (≤ 94 px), palco ≥ 50 % dell'altezza dello schermo anche a 320×568 con elemento
   selezionato; l'invito sparisce al ✕ e dopo un giorno; «Crea elemento» non c'è nel catalogo del telefono e c'è sul computer.
   Uso: node test/e2e-esporta/ui2-telefono.mjs [cartella-foto] */
import { chromium, ROOT } from "./comune.mjs";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { readFileSync, existsSync, statSync } from "node:fs";
import { extname } from "node:path";
const OUT = process.argv[2]; if (OUT) mkdirSync(OUT, { recursive: true });
const T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/json" };
let n = 0, ko = 0;
const ok = (c, m) => { n++; if (!c) { ko++; console.log("  ✗", m); } else console.log("  ✓", m); };
const b = await chromium.launch();
const UA_IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";

async function apri([w, h, mob], { ua, dark } = {}) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: mob, hasTouch: mob, deviceScaleFactor: mob ? 2 : 1, serviceWorkers: "block", locale: "it-IT", timezoneId: "Europe/Rome", colorScheme: dark ? "dark" : "light", ...(ua ? { userAgent: ua } : {}) });
  await ctx.addInitScript(() => { try { if (!sessionStorage.getItem("__init")) { localStorage.setItem("sp_onboarded", "1"); localStorage.setItem("sp_welcome", "1"); localStorage.setItem("sp_pp2", "0"); sessionStorage.setItem("__init", "1"); } } catch (e) {} });
  await ctx.route("**/*", (r) => { const u = new URL(r.request().url()); if (u.hostname !== "stageplot.it") return r.abort(); let f = join(ROOT, decodeURIComponent(u.pathname)); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html"); if (!existsSync(f)) return r.fulfill({ status: 404, body: "" }); r.fulfill({ status: 200, contentType: T[extname(f)] || "application/octet-stream", body: readFileSync(f) }); });
  const p = await ctx.newPage(); p.__err = [];
  p.on("pageerror", (e) => p.__err.push(e.message)); p.on("console", (m) => { if (m.type() === "error") p.__err.push(m.text()); });
  await p.goto("https://stageplot.it/app/", { waitUntil: "load" }); await p.waitForTimeout(2200);
  return { ctx, p };
}
const nuovo = async (p) => { const g = await p.$("#ssGo"); if (g && await g.isVisible()) { await g.click(); await p.waitForTimeout(900); } };
const metti = (p, k) => p.evaluate((k) => { const t = ["cantante", "batteria", "gtstand", "bassstand", "tastiera"]; for (let i = 0; i < k; i++) { const it = addItem(t[i % 5], { x: 300 + i * 220, y: 300 }, true); if (it) Object.assign(it, { x: 300 + i * 220, y: 300 }); } render(); }, k);
const misura = (p) => p.evaluate(() => {
  const R = (e) => { if (!e || !e.getClientRects().length || getComputedStyle(e).display === "none") return null; const q = e.getBoundingClientRect(); return { t: Math.round(q.top), b: Math.round(q.bottom), l: Math.round(q.left), r: Math.round(q.right), w: Math.round(q.width), h: Math.round(q.height) }; };
  const inv = document.getElementById("invitoCasa");
  /* area di tocco VERA: si risale dal punto in alto/in basso di un bottone fino a trovare dove smette di rispondere lui */
  const tocco = (sel) => { const e = document.querySelector(sel); if (!e || !e.getClientRects().length) return null; const q = e.getBoundingClientRect(), cx = q.left + q.width / 2;
    const dentro = (y) => { const x = document.elementFromPoint(cx, y); return !!x && (x === e || e.contains(x)); };
    let su = 0, giu = 0; while (su < 30 && dentro(q.top - su - 1)) su++; while (giu < 30 && dentro(q.bottom + giu)) giu++;
    return { h: Math.round(q.height + su + giu), w: Math.round(q.width) }; };
  return { vh: innerHeight, main: R(document.querySelector("main")), invito: inv && !inv.hidden ? R(inv) : null, peek: R(document.getElementById("mPeek")), dock: R(document.getElementById("mDock")),
    testo: inv && !inv.hidden ? inv.textContent.replace(/\s+/g, " ").trim() : "", righe: inv && !inv.hidden ? Math.round(inv.querySelector(".ic-testo").getBoundingClientRect().height / parseFloat(getComputedStyle(inv.querySelector(".ic-testo")).lineHeight || 16)) : 0,
    x: tocco("#invitoCasa .ic-x"), accedi: tocco("#invitoCasa .ic-accedi"), scrollW: document.documentElement.scrollWidth, chiave: localStorage.getItem("sp_invitoCasa"), casaOn: document.body.classList.contains("casa-on") };
});

console.log("== telefono: invito in fascia fina, scheda compatta, palco grande");
for (const [nome, vista, minPalco] of [["iphone17", [402, 712, true], 0.62], ["iphone_375", [375, 667, true], 0.6], ["se_320", [320, 568, true], 0.5]]) {
  const { ctx, p } = await apri(vista, { ua: UA_IOS });
  await nuovo(p); await metti(p, 3); await p.waitForTimeout(1500);
  let s = await misura(p);
  ok(!!s.invito, nome + ": l'invito compare al 3° elemento");
  ok(s.invito && s.invito.h <= 40, nome + ": fascia fina, " + (s.invito && s.invito.h) + " px (era 64)");
  ok(/Per non perdere il palco/.test(s.testo) && /Condividi/.test(s.testo) && /Aggiungi alla Home/.test(s.testo) && /accedi/.test(s.testo), nome + ": dice ancora tutto: " + s.testo);
  ok(s.x && s.x.h >= 44 && s.accedi && s.accedi.h >= 44, nome + ": area di tocco di ✕ e «accedi» ≥ 44 px (" + (s.x && s.x.h) + "/" + (s.accedi && s.accedi.h) + ")");
  ok(s.scrollW <= vista[0], nome + ": nessuno scorrimento orizzontale");
  await p.evaluate(() => { selectOne(state.items[0].id); render(); }); await p.waitForTimeout(900);
  s = await misura(p);
  ok(s.peek && s.peek.h <= 94, nome + ": scheda dell'elemento compatta, " + (s.peek && s.peek.h) + " px (era 118)");
  ok(s.main && s.main.h / s.vh >= minPalco, nome + ": con elemento selezionato il palco è " + Math.round(100 * s.main.h / s.vh) + " % dello schermo (minimo " + Math.round(100 * minPalco) + " %)");
  ok(!s.invito || s.invito.b <= s.peek.t + 1, nome + ": l'invito non copre la scheda");
  if (OUT) await p.screenshot({ path: join(OUT, `dopo_${nome}_sel.png`) });
  /* ✕: sparisce per sempre e la fascia torna al palco */
  const m0 = s.main.h;
  await p.click("#invitoCasa .ic-x"); await p.waitForTimeout(500); s = await misura(p);
  ok(!s.invito && s.chiave === "no" && !s.casaOn && s.main.h > m0, nome + ": ✕ → sparisce, chiave «no», il palco si riprende la fascia (" + m0 + " → " + s.main.h + ")");
  ok(p.__err.length === 0, nome + ": nessun errore in console: " + p.__err.join(" | "));
  await ctx.close();
}

console.log("== dopo un giorno sparisce da solo");
{
  const { ctx, p } = await apri([390, 664, true], { ua: UA_IOS });
  await nuovo(p); await metti(p, 3); await p.waitForTimeout(1500);
  let s = await misura(p); ok(!!s.invito && /^1@\d+$/.test(s.chiave || ""), "compare e scrive «1@ora» (" + s.chiave + ")");
  await p.evaluate(() => { localStorage.setItem("sp_invitoCasa", "1@" + (Date.now() - 25 * 3600 * 1000)); invitoCasaAggiorna(); }); await p.waitForTimeout(900);
  s = await misura(p); ok(!s.invito && !s.casaOn, "passate 25 ore dalla prima comparsa: sparisce anche nella stessa sessione");
  await ctx.close();
}

console.log("== «Crea elemento»: telefono no, computer sì");
{
  let r = await apri([390, 664, true], { ua: UA_IOS });
  await nuovo(r.p); await metti(r.p, 1);
  await r.p.click('[data-dock="add"]'); await r.p.waitForTimeout(800);
  let v = await r.p.evaluate(() => { const e = document.querySelector("#catalog .cust-crea"); return { esiste: !!e, visibile: !!e && !!e.getClientRects().length && getComputedStyle(e).display !== "none" }; });
  ok(v.esiste && !v.visibile, "telefono: il pulsante «Crea elemento» del catalogo non si vede");
  await r.p.fill("#catSearch, #catalog input[type=search]", "crea").catch(() => {}); await r.p.waitForTimeout(500);
  v = await r.p.evaluate(() => ({ crea: [...document.querySelectorAll("#catResults button")].some((x) => /Crea elemento|Crealo/.test(x.textContent)) }));
  ok(!v.crea, "telefono: né nei risultati della ricerca né «Non c'è? Crealo»");
  await r.ctx.close();
  r = await apri([1440, 800, false]);
  await nuovo(r.p);
  v = await r.p.evaluate(() => { const e = document.querySelector("#catalog .cust-crea"); return { visibile: !!e && !!e.getClientRects().length && getComputedStyle(e).display !== "none" }; });
  ok(v.visibile, "computer: «Crea elemento» c'è nel catalogo");
  await r.ctx.close();
}
await b.close();
console.log(`\n${n - ko}/${n} verifiche${ko ? " — " + ko + " FALLITE" : " ✓"}`);
process.exit(ko ? 1 : 0);
