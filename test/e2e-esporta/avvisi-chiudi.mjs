/* «Chiudi» in parole negli undici avvisi che avevano la sola ✕ (Simone, 29/12/2026). Ogni avviso si accende con le sue funzioni vere
   (si forza solo la decisione «quando») e si guarda: si legge, sta nello schermo, 44 px sul telefono, contrasto, e chiude.
   Uso: node test/e2e-esporta/avvisi-chiudi.mjs · FOTO=<cartella> salva i ritagli · SP_ROOT=<altro albero> SOLOFOTO=1 per il «prima». */
import { pagina, ROOT } from "./comune.mjs"; import { createRequire } from "node:module"; import { homedir } from "node:os";
const motore = createRequire((process.env.REVIEW_DIR || homedir() + "/COWORK/STAGEPLOT/review") + "/package.json")("playwright")[process.env.MOTORE || "chromium"];   /* MOTORE=webkit = Safari, sul Mac */
import { writeFileSync } from "node:fs";
let ko = 0; const ok = (c, m) => { if (!c) ko++; if (!c || process.env.TUTTO) console.log((c ? "  ✓ " : "  ✗ ") + m); };
const FOTO = process.env.FOTO, SOLOFOTO = !!process.env.SOLOFOTO, misure = {};
const PC = [1440, 800, false], HD = [1024, 700, false], TEL = [320, 640, true], IPH = [390, 844, true];
/* nome: [selettore, pulsante, viste, come si accende, parola it, chiave che resta spenta] */
const A = {
  dragHint: ["#dragHint", "#dragHint button", [PC, IPH, TEL], () => { localStorage.removeItem("sp_dragHint"); showDragHintOnce(); }, "Chiudi"],
  expNudge: ["#expNudge", ".en-x", [PC, HD], () => { exportNudgeDecidi = () => true; exportNudgeAggiorna(); }, "Non mostrare più", "sp_exportNudge"],
  pdfPronto: ["#pdfPronto", ".pp-x", [PC, HD], () => { exportNudgeNascondi(); exportNudgeDecidi = () => false; pdfProntoDecidi = () => localStorage.getItem("sp_exportNudge") !== "no"; pdfProntoAggiorna(); }, "Non mostrare più", "sp_exportNudge"],
  primoPasso2: ["#primoPasso2", ".pp2-x", [IPH, TEL], () => { primoPasso2Interrotto = () => false; primoPasso2Decidi = () => localStorage.getItem("sp_pp2") === "0" ? null : ["cantante", "batteria", "gtstand", "bassstand", "tastiera"]; primoPasso2Aggiorna(); }, "Chiudi", "sp_pp2"],
  invitoCasa_ios: ["#invitoCasa", ".ic-x", [IPH, TEL], () => { invitoCasaDecidi = () => localStorage.getItem("sp_invitoCasa") === "no" ? null : "ios"; invitoCasaAggiorna(); }, "Chiudi", "sp_invitoCasa"],
  invitoCasa_android: ["#invitoCasa", ".ic-x", [IPH, TEL], () => { invitoCasaDecidi = () => localStorage.getItem("sp_invitoCasa") === "no" ? null : "android"; invitoCasaAggiorna(); }, "Chiudi", "sp_invitoCasa"],
  ucRiga: ["#ucRiga", ".uc-riga-x", [PC, IPH, TEL], () => { usaClaudeOccupato = () => false; usaClaudeInvitoCasa = () => false; usaClaudeFase = "attesa"; usaClaudeAggiorna(); }, "Chiudi"],
  cavi: ["#funzBanner", "#funzNonOra", [PC, HD], () => { cavoInvitoDecidi = () => true; funzUsateDalProgetto = () => []; cavoSuggerimento = () => ({ box: true, distro: true }); cavoInvitoMostra(); }, "Chiudi"],
  funzioni_spente: ["#funzBanner", "#funzNonOra", [PC, HD], () => { cavoInvitoDecidi = () => true; funzUsateDalProgetto = () => FUNZIONI.slice(0, 2).map((f) => f.id); funzOn = () => false; cavoInvitoMostra(); }, "Chiudi"],
  proInvito: ["#proInvito", ".pi-x", [PC, HD], () => { const d = document.createElement("div"); d.id = "proInvito"; d.innerHTML = '<span class="pi-txt">' + uiT("pro.invito.testo") + '</span><a class="pi-si" href="#">' + uiT("pro.invito.vai") + "</a>"; d.appendChild(typeof avvisoChiudiNodo === "function" ? avvisoChiudiNodo("pi-x", { mai: true }) : Object.assign(document.createElement("button"), { className: "pi-x", textContent: "✕" })); d.lastChild.addEventListener("click", () => (d.hidden = true)); document.querySelector("main").appendChild(d); }, "Non mostrare più"],
  updToast: ["#updToast", "#updX", [PC, IPH, TEL], () => { navigator.serviceWorker.dispatchEvent(new MessageEvent("message", { data: { type: "sp-updated" } })); }, "Chiudi"],
  pdfRigaProgetto: ["#pdfRigaProgetto", "#pdfRigaProgettoX", [PC, IPH, TEL], () => { window.openPdfExportModal(); document.getElementById("pdfRigaProgetto").hidden = false; }, "Chiudi"],
  fbParere: ["#fbParere", "#fbParereX", [PC, IPH, TEL], () => { openFeedbackBox(); parereScrivi("attivo"); parereAggiorna(); }, "Non chiedermelo più", "sp_parere"],
};
const EN = { "Chiudi": "Close", "Non mostrare più": "Don't show again", "Non chiedermelo più": "Don't ask me again" };
const b = await motore.launch();
for (const [nome, [sel, btn, viste, accendi, parola, chiave]] of Object.entries(A)) { if (process.env.SOLO && !new RegExp(process.env.SOLO).test(nome)) continue;
  for (const v of viste) for (const lingua of ["it", "en"]) for (const scuro of [false, true]) {
    if (scuro && v !== viste[0]) continue; if (process.env.E2E_SOLO_CHROMIUM && (scuro ? lingua === "en" : lingua === "en" ? v !== viste.at(-1) : v !== viste[0] && v !== viste.at(-1))) continue;   /* in CI: metà dei casi */
    const k = [nome, v[0], lingua, scuro ? "scuro" : "chiaro"].join("_"), { ctx, p } = await pagina(b, v, { dark: scuro });
    try {
      if (lingua === "en") { await p.evaluate(() => { localStorage.setItem("sp_lang", "en"); }); await p.goto("https://stageplot.it/app/?lang=en" + (process.env.VESTE ? "&veste=tavola" : "")); await p.waitForTimeout(2200); await p.evaluate(() => document.querySelectorAll(".modal").forEach((m) => (m.hidden = true))); }
      await p.evaluate(accendi); await p.waitForTimeout(450);
      const Q = btn.startsWith("#") ? btn : sel + " " + btn;
      const m = await p.evaluate(([sel, Q]) => { const e = document.querySelector(sel), x = document.querySelector(Q); if (!e || !x || !e.getClientRects().length) return null; e.scrollIntoView({ block: "nearest" });
        const r = e.getBoundingClientRect(), q = x.getBoundingClientRect(), c = getComputedStyle(x); let f = x, bg; do { bg = getComputedStyle(f).backgroundColor; f = f.parentElement; } while (f && /rgba\(.*, 0\)|transparent/.test(bg));
        const L = (s) => { const v = s.match(/[\d.]+/g).slice(0, 3).map((n) => { n /= 255; return n <= 0.03928 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; }, a = L(c.color), z = L(bg);
        const cima = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
        const tronchi = [...e.querySelectorAll("*")].filter((n) => n.scrollWidth > n.clientWidth + 1 && /hidden|clip/.test(getComputedStyle(n).overflowX) && n.clientWidth > 0).map((n) => (n.className || n.tagName) + " " + n.clientWidth + "/" + n.scrollWidth);
        const m = document.querySelector("main").getBoundingClientRect(), cop = Math.max(0, Math.min(r.bottom, m.bottom) - Math.max(r.top, m.top)) * Math.max(0, Math.min(r.right, m.right) - Math.max(r.left, m.left));
        /* 2 px: il bordo del dock sta da sempre sul fondo vuoto delle fasce */ const sopraA = ["#mDock", "#fbBox"].filter((q) => { const o = document.querySelector(q); if (!o || !o.getClientRects().length || getComputedStyle(o).visibility === "hidden" || e.closest(".modal,#fbBox")) return false; const k = o.getBoundingClientRect(); return Math.min(r.right, k.right) - Math.max(r.left, k.left) > 1 && Math.min(r.bottom, k.bottom) - Math.max(r.top, k.top) > 2; });
        return { sopraA, fondo: [r.bottom, document.querySelector("#mDock").getBoundingClientRect().top], grezze: (e.innerText.match(/\b(?!stageplot\.it)[a-z][a-zA-Z0-9]*(?:\.[a-zA-Z][a-zA-Z0-9]*)+/g) || []).join(" "), t: x.innerText.trim(), aria: x.getAttribute("aria-label"), bw: Math.round(q.width), bh: Math.round(q.height), w: Math.round(r.width), h: Math.round(r.height), dentro: r.left >= -1 && r.right <= innerWidth + 1 && q.left >= r.left - 1 && q.right <= r.right + 1, contrasto: +((Math.max(a, z) + 0.05) / (Math.min(a, z) + 0.05)).toFixed(2), sopra: !!cima && x.contains(cima), tronchi, palco: +(100 * cop / (m.width * m.height)).toFixed(1), box: [r.left, r.top, r.width, r.height] }; }, [sel, Q]);
      misure[k] = m; if (!m) { ok(false, k + ": non compare"); continue; }
      if (FOTO) { const [x, y, w, h] = m.box, s = 14, X = Math.max(0, x - s), Y = Math.max(0, y - s); await p.screenshot({ path: `${FOTO}/${k}.png`, clip: { x: X, y: Y, width: Math.min(v[0] - X, w + 2 * s), height: Math.min(v[1] - Y, h + 2 * s) } }); }
      if (SOLOFOTO) continue;
      const attesa = lingua === "it" ? parola : EN[parola];
      ok(m.t === attesa, `${k}: si legge «${attesa}» (${m.t})`); ok(!m.aria || m.aria.startsWith(m.t), `${k}: il nome per il lettore comincia con la parola scritta (${m.aria})`);
      ok(!m.sopraA.length, `${k}: si sovrappone a ${m.sopraA}`); ok(m.dentro, `${k}: sta nello schermo e nel riquadro ${JSON.stringify(m.box)}`); ok(m.sopra, k + ": il pulsante si tocca"); ok(!m.grezze, `${k}: chiavi dei testi sullo schermo (${m.grezze})`); ok(m.contrasto >= 4.5, `${k}: contrasto ${m.contrasto}`); ok(!v[2] || (m.bw >= 44 && m.bh >= (nome.startsWith("invitoCasa") ? 35 : 44)), `${k}: bersaglio ${m.bw}×${m.bh}`); ok(!m.tronchi.length || nome === "primoPasso2", `${k}: testo tagliato ${m.tronchi}`);
      await (v[2] ? p.tap(Q) : p.click(Q)); await p.waitForTimeout(250);
      const d = await p.evaluate(([sel, k]) => { const e = document.querySelector(sel); return { via: !e || !e.getClientRects().length, v: k ? localStorage.getItem(k) : null }; }, [sel, chiave]); ok(d.via, k + ": chiude"); if (chiave) ok(/^(no|0)$/.test(d.v), `${k}: resta spento (${d.v})`);
      ok(!p.__err.filter((e) => !/ERR_FAILED|Failed to load|net::/.test(e)).length, `${k}: errori ${p.__err.filter((e) => !/ERR_FAILED|Failed to load|net::/.test(e)).join(" | ").slice(0, 200)}`);
    } catch (e) { ok(false, k + ": " + e.message.slice(0, 200)); } finally { await ctx.close(); }
  } }
await b.close(); if (FOTO) writeFileSync(FOTO + "/misure.json", JSON.stringify(misure, null, 1));
console.log(`${Object.keys(misure).length} casi · ${ROOT}`); console.log(ko ? `✗ ${ko} FALLITI` : "✓ TUTTO VERDE"); process.exit(ko && !SOLOFOTO ? 1 : 0);
