/* Banco di prova nel browser dell'invito «Il progetto non si perde» (M2 mobile, 09/12/2026), FUORI dalla CI come gli altri e2e-esporta.
   Verifica: iPhone/Safari → invito con i due passi dopo il 3° elemento; una volta sola; ✕ per sempre; mai col computer, mai con l'app
   già sulla Home (standalone), mai in sola lettura, mai insieme a «E poi?»; Android → «Installa» da beforeinstallprompt; persist()
   alla prima interazione; chip «Su questo dispositivo» con la frase vera; niente nel disegno né nel progetto; una sola chiave nuova.
   Uso: node test/e2e-esporta/invitocasa.mjs [cartella-foto] */
import { chromium, ROOT } from "./comune.mjs";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { join, extname } from "node:path";
const T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/json" };
const OUT = process.argv[2]; if (OUT) mkdirSync(OUT, { recursive: true });
let n = 0, ko = 0;
const ok = (c, m) => { n++; if (!c) { ko++; console.log("  ✗", m); } else console.log("  ✓", m); };
const b = await chromium.launch();
const UA_IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const UA_IOS_IG = UA_IOS.replace("Safari/604.1", "Instagram 330.0.0");
const UA_AND = "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36";

async function apri([w, h, mob], { ua, init, ctx0 } = {}) {
  const ctx = ctx0 || await b.newContext({ viewport: { width: w, height: h }, isMobile: mob, hasTouch: mob, deviceScaleFactor: mob ? 2 : 1, serviceWorkers: "block", locale: "it-IT", timezoneId: "Europe/Rome", ...(ua ? { userAgent: ua } : {}) });
  if (!ctx0) {
    await ctx.addInitScript(() => { try { if (!sessionStorage.getItem("__init")) { localStorage.setItem("sp_onboarded", "1"); localStorage.setItem("sp_welcome", "1"); localStorage.setItem("sp_pp2", "0"); sessionStorage.setItem("__init", "1"); } } catch (e) {} });
    if (init) await ctx.addInitScript(init);
    await ctx.route("**/*", (r) => { const u = new URL(r.request().url()); if (u.hostname !== "stageplot.it") return r.abort(); let f = join(ROOT, decodeURIComponent(u.pathname)); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html"); if (!existsSync(f)) return r.fulfill({ status: 404, body: "" }); r.fulfill({ status: 200, contentType: T[extname(f)] || "application/octet-stream", body: readFileSync(f) }); });
  }
  const p = await ctx.newPage(); p.__err = [];
  p.on("pageerror", (e) => p.__err.push(e.message)); p.on("console", (m) => { if (m.type() === "error") p.__err.push(m.text()); });
  await p.goto("https://stageplot.it/app/", { waitUntil: "load" }); await p.waitForTimeout(2200);
  return { ctx, p };
}
const stato = (p) => p.evaluate(() => {
  const R = (e) => { if (!e || !e.getClientRects().length) return null; const q = e.getBoundingClientRect(); return { l: Math.round(q.left), t: Math.round(q.top), r: Math.round(q.right), b: Math.round(q.bottom), w: Math.round(q.width), h: Math.round(q.height) }; };
  const el = document.getElementById("invitoCasa"), vis = !!el && !el.hidden && el.getClientRects().length > 0;
  const svg = document.querySelector("main svg");
  /* UI-2 (21/12): i tasti sono piccoli a vedersi ma l'area di tocco resta ≥ 44 px (pseudo-elemento): `a` = altezza di tocco VERA, cercata con elementFromPoint */
  const tocco = (e) => { const q = e.getBoundingClientRect(), cx = q.left + q.width / 2, dentro = (y) => { const z = document.elementFromPoint(cx, y); return !!z && (z === e || e.contains(z)); }; let su = 0, giu = 0; while (su < 30 && dentro(q.top - su - 1)) su++; while (giu < 30 && dentro(q.bottom + giu)) giu++; return Math.round(q.height + su + giu); };
  const bt = vis ? [...el.querySelectorAll("button")].map((x) => ({ c: x.className, h: Math.round(x.getBoundingClientRect().height), w: Math.round(x.getBoundingClientRect().width), a: tocco(x) })) : [];
  /* il pezzo trovato con 60 caratteri attorno, o "" */
  const pezzo = (t, re) => { const m = re.exec(t || ""); return m ? t.slice(Math.max(0, m.index - 60), m.index + m[0].length + 60) : ""; };
  return { vis, rect: vis ? R(el) : null, testo: vis ? el.textContent.replace(/\s+/g, " ").trim() : "", bt, dentro: vis ? el.scrollHeight <= el.clientHeight + 1 && [...el.querySelectorAll("svg")].every((v) => v.getBoundingClientRect().width <= 20 && v.getBoundingClientRect().height <= 20) : null, main: R(document.querySelector("main")), peek: R(document.getElementById("mPeek")),
    casaOn: document.body.classList.contains("casa-on"), pp2on: document.body.classList.contains("pp2-on"), hasSel: document.body.classList.contains("m-has-sel"), el: state.items.length,
    chiave: localStorage.getItem("sp_invitoCasa"), nelDisegno: svg ? pezzo(svg.innerHTML, /invitoCasa|Per non perdere|class="[^"]*\bic-t\b/) : "", nelProgetto: pezzo(localStorage.getItem("stageplot_v1"), /invitoCasa|Per non perdere/),
    chiavi: Object.keys(localStorage).sort(), chip: (document.getElementById("docStateM") || {}).title || "", scrollW: document.documentElement.scrollWidth };
});
const metti = (p, k) => p.evaluate((k) => { const t = ["cantante", "batteria", "gtstand", "bassstand", "tastiera"]; for (let i = 0; i < k; i++) { const it = addItem(t[i % 5], { x: 300 + i * 220, y: 300 }, true); if (it) Object.assign(it, { x: 300 + i * 220, y: 300 }); } fit(); render(); }, k);
const nuovo = async (p) => { const g = await p.$("#ssGo"); if (g && await g.isVisible()) { await g.click(); await p.waitForTimeout(900); } };

for (const [nome, vista] of [["iphone", [390, 664, true]], ["telefono_piccolo", [320, 568, true]], ["iphone_375", [375, 667, true]]]) {
  console.log("== " + nome + ": iPhone/Safari, dal 1° al 3° elemento");
  const { ctx, p } = await apri(vista, { ua: UA_IOS, init: () => { window.__persist = 0; try { navigator.storage.persist = () => { window.__persist++; return Promise.resolve(true); }; } catch (e) {} } });
  ok((await p.evaluate(() => window.__persist)) === 0, "prima di toccare qualcosa persist() non è chiamato");
  await nuovo(p);
  ok((await p.evaluate(() => window.__persist)) === 1, "alla prima interazione parte persist(), una volta sola");
  await metti(p, 2); await p.waitForTimeout(1500);
  let s = await stato(p);
  ok(!s.vis && s.chiave === null, "con 2 elementi e nessun export: niente invito, nessuna chiave");
  const chiaviPrima = s.chiavi;
  await p.touchscreen.tap(vista[0] / 2, 120); await p.waitForTimeout(300);
  ok((await p.evaluate(() => window.__persist)) === 1, "ai tocchi successivi non riparte");
  await metti(p, 3); await p.waitForTimeout(1500);
  s = await stato(p);
  ok(s.vis, "al 3° elemento compare l'invito (" + s.el + " elementi)");
  ok(/Per non perdere il palco/.test(s.testo) && /Condividi/.test(s.testo) && /Aggiungi alla Home/.test(s.testo) && /o accedi/.test(s.testo), "dice: " + s.testo);
  ok(s.bt.every((x) => x.a >= 44), "area di tocco dei tasti almeno 44 px: " + s.bt.map((x) => x.c + ":" + x.h + "/" + x.a).join(" "));
  ok(s.rect.h <= 40, "fascia fina: " + s.rect.h + " px (era 64)");
  ok(s.dentro, "il contenuto sta dentro la riga (icone 15 px, nessun trabocco)");
  ok(s.casaOn && s.rect.l >= 0 && s.rect.r <= vista[0] + 1 && s.scrollW <= vista[0], "dentro lo schermo, nessuno scorrimento orizzontale");
  ok(s.rect.t >= s.main.b - 1 && s.rect.t <= s.main.b + 1, `sta sotto il palco senza coprirlo (riga ${s.rect.t}, palco finisce a ${s.main.b})`);
  ok(/^1@\d+$/.test(s.chiave), "chiave sp_invitoCasa = 1@ora (mostrato, vale un giorno): " + s.chiave);
  ok(!s.nelDisegno && !s.nelProgetto, "non è nel disegno (PDF/PNG) né nel progetto salvato" + (s.nelDisegno ? " · nel disegno: …" + s.nelDisegno + "…" : "") + (s.nelProgetto ? " · nel progetto: …" + s.nelProgetto + "…" : ""));
  ok(JSON.stringify(s.chiavi.filter((k) => !chiaviPrima.includes(k))) === JSON.stringify(["sp_invitoCasa"]), "una sola chiave locale nuova: sp_invitoCasa (" + s.chiavi.filter((k) => !chiaviPrima.includes(k)).join(",") + ")");
  if (OUT) await p.screenshot({ path: join(OUT, `dopo_${nome}_invito.png`) });
  /* con un elemento selezionato sta sopra il foglio dell'elemento */
  await p.evaluate(() => { selectOne(state.items[0].id); render(); }); await p.waitForTimeout(900);
  s = await stato(p);
  ok(!s.vis || !s.hasSel || (s.peek && s.rect.b <= s.peek.t + 1), "con l'elemento selezionato non copre il suo foglio");
  if (OUT) await p.screenshot({ path: join(OUT, `dopo_${nome}_invito_selezione.png`) });
  await p.evaluate(() => { selectNone && selectNone(); }).catch(() => {});
  /* una volta sola: nuova sessione (ricarica) → non torna se non spento? «1» = mostrato in un'altra sessione = non torna */
  await p.reload({ waitUntil: "load" }); await p.waitForTimeout(2200);
  s = await stato(p);
  ok(!s.vis && /^1@\d+$/.test(s.chiave), "dopo la ricarica non torna (una volta sola)");
  ok(p.__err.length === 0, "nessun errore in console: " + p.__err.join(" | "));
  await ctx.close();
}

console.log("== ✕ la spegne per sempre");
{
  const { ctx, p } = await apri([390, 664, true], { ua: UA_IOS });
  await nuovo(p); await metti(p, 3); await p.waitForTimeout(1500);
  let s = await stato(p); ok(s.vis, "compare");
  await p.click("#invitoCasa .ic-x"); await p.waitForTimeout(500);
  s = await stato(p);
  ok(!s.vis && !s.casaOn && s.chiave === "no", "✕: sparisce, chiave «no», la fascia è restituita al palco");
  await metti(p, 5); await p.waitForTimeout(1500); s = await stato(p); ok(!s.vis, "nemmeno aggiungendo altri elementi");
  await p.evaluate(() => { track("export", { format: "pdf" }); }); await p.waitForTimeout(1500); s = await stato(p); ok(!s.vis, "né dopo un export");
  await p.reload({ waitUntil: "load" }); await p.waitForTimeout(2200); s = await stato(p); ok(!s.vis, "né dopo una ricarica");
  await ctx.close();
}

console.log("== dopo il primo export (con 1 elemento)");
{
  const { ctx, p } = await apri([390, 664, true], { ua: UA_IOS });
  await nuovo(p); await metti(p, 1); await p.waitForTimeout(1200);
  let s = await stato(p); ok(!s.vis, "1 elemento: niente");
  await p.evaluate(() => { track("export", { format: "png" }); }); await p.waitForTimeout(1500); s = await stato(p);
  ok(s.vis, "dopo un export compare anche con 1 elemento"); await ctx.close();
}

console.log("== non convive con «E poi?» e con le finestre");
{
  const { ctx, p } = await apri([390, 664, true], { ua: UA_IOS, init: () => { try { if (!sessionStorage.getItem("__i2")) { localStorage.setItem("sp_pp2", "1"); sessionStorage.setItem("__i2", "1"); } } catch (e) {} } });
  await nuovo(p); await metti(p, 1); await p.waitForTimeout(1200);
  await p.evaluate(() => { track("export", { format: "pdf" }); }); await p.waitForTimeout(1500);
  let s = await stato(p);
  const pp2 = await p.evaluate(() => { const e = document.getElementById("primoPasso2"); return !!e && !e.hidden; });
  ok(pp2 && !s.vis && s.chiave === null, "con «E poi?» visibile (1 elemento) l'invito aspetta e non scrive la chiave");
  await metti(p, 3); await p.waitForTimeout(1500); s = await stato(p);
  ok(s.vis && !(await p.evaluate(() => { const e = document.getElementById("primoPasso2"); return !!e && !e.hidden; })), "al 3° elemento «E poi?» è finita e tocca all'invito");
  await p.evaluate(() => { document.body.classList.add("props-expanded"); }); await p.waitForTimeout(900); s = await stato(p);
  ok(!s.vis, "con il pannello grande aperto sparisce"); await ctx.close();
}

console.log("== mai: computer, app già sulla Home, sola lettura, Chrome/Instagram su iOS, Firefox senza persist");
{
  let r = await apri([1280, 720, false]); await nuovo(r.p); await metti(r.p, 4); await r.p.waitForTimeout(1500);
  let s = await stato(r.p); ok(!s.vis && s.chiave === null, "computer: mai"); await r.ctx.close();
  r = await apri([390, 664, true], { ua: UA_IOS, init: () => { Object.defineProperty(navigator, "standalone", { value: true }); } }); await nuovo(r.p); await metti(r.p, 4); await r.p.waitForTimeout(1500);
  s = await stato(r.p); ok(!s.vis && s.chiave === null, "iPhone con l'app già sulla Home (navigator.standalone): mai"); await r.ctx.close();
  r = await apri([390, 664, true], { ua: UA_IOS, init: () => { const mm = window.matchMedia.bind(window); window.matchMedia = (q) => /display-mode:\s*standalone/.test(q) ? { matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} } : mm(q); } }); await nuovo(r.p); await metti(r.p, 4); await r.p.waitForTimeout(1500);
  s = await stato(r.p); ok(!s.vis, "display-mode: standalone: mai"); await r.ctx.close();
  r = await apri([390, 664, true], { ua: UA_IOS }); await nuovo(r.p); await metti(r.p, 4); await r.p.evaluate(() => document.body.classList.add("viewmode")); await r.p.waitForTimeout(1500);
  s = await stato(r.p); ok(!s.vis, "sola lettura (viewmode): mai"); await r.ctx.close();
  r = await apri([390, 664, true], { ua: UA_IOS }); await nuovo(r.p); await metti(r.p, 4); await r.p.evaluate(() => { window.__cloud = Object.assign(window.__cloud || {}, { user: () => ({ id: "x" }) }); }); await r.p.waitForTimeout(1500);
  s = await stato(r.p); ok(!s.vis, "con un account: mai"); await r.ctx.close();
  r = await apri([390, 664, true], { ua: UA_IOS_IG }); await nuovo(r.p); await metti(r.p, 4); await r.p.waitForTimeout(1500);
  s = await stato(r.p); ok(!s.vis, "browser incorporato di Instagram su iOS: niente (non ha «Aggiungi alla Home»)"); await r.ctx.close();
}

console.log("== Android: «Installa» da beforeinstallprompt");
{
  const { ctx, p } = await apri([412, 839, true], { ua: UA_AND });
  await nuovo(p); await metti(p, 4); await p.waitForTimeout(1500);
  let s = await stato(p); ok(!s.vis, "senza beforeinstallprompt (non installabile): niente");
  await p.evaluate(() => { window.__inst = 0; const e = new Event("beforeinstallprompt", { cancelable: true }); e.prompt = () => { window.__inst++; return Promise.resolve(); }; e.userChoice = Promise.resolve({ outcome: "accepted" }); window.dispatchEvent(e); });
  await p.waitForTimeout(1500); s = await stato(p);
  ok(s.vis && /Installa/.test(s.testo) && !/Condividi/.test(s.testo), "con l'evento compare «Installa»: " + s.testo);
  ok(s.bt.every((x) => x.a >= 44), "area di tocco di Installa, ✕ e «accedi» ≥ 44 px: " + s.bt.map((x) => x.c + ":" + x.h + "/" + x.a).join(" "));
  if (OUT) await p.screenshot({ path: join(OUT, "dopo_android_412_invito.png") });
  await p.click("#invitoCasa .ic-installa"); await p.waitForTimeout(600); s = await stato(p);
  ok((await p.evaluate(() => window.__inst)) === 1 && !s.vis && s.chiave === "no", "un tocco: parte l'installazione, l'invito sparisce per sempre");
  await ctx.close();
}

console.log("== tooltip del chip «Su questo dispositivo»");
{
  const { ctx, p } = await apri([390, 664, true], { ua: UA_IOS }); await nuovo(p); await metti(p, 1); await p.waitForTimeout(2500);
  const s = await stato(p);
  ok(/una settimana/.test(s.chip) && /Home/.test(s.chip) && /accedi/i.test(s.chip), "dice il rischio e le due vie: " + s.chip);
  await ctx.close();
}
await b.close();
console.log(`\n${n - ko}/${n} verifiche${ko ? " — " + ko + " FALLITE" : " ✓"}`);
process.exit(ko ? 1 : 0);
