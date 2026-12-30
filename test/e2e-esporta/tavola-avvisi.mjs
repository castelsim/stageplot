/* Banco di prova nel browser: MENU, AVVISI E TELEFONO NELLA VESTE «TAVOLA» (26/12), chiaro e scuro, 1440 e 390.
   I messaggi in basso non si coprono e hanno lo stesso fondo e lo stesso carattere; sul telefono l'avviso non taglia a metà il pulsante dello zoom;
   conteggi, ✕ e scritte dei pulsanti si leggono intere. Uso: node test/e2e-esporta/tavola-avvisi.mjs */
import { chromium, pagina, monta } from "./comune.mjs";
import { AIUTI } from "./tavola-comune.mjs";
let ko = 0, n = 0; const ok = (c, m) => { n++; if (!c) { ko++; console.log("  ✗", m); } };
const b = await chromium.launch();
/* com'è messo un messaggio: rettangolo, fondo, carattere, contrasto del testo, e gli altri due che si vedono insieme */
const MESSAGGIO = (id) => {
  const M = window.__m, v = (i) => { const e = document.getElementById(i); return e && !e.hidden && M.vis(e) ? e : null; }, e = v(id), R = (x) => { const r = x.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
  if (!e) return null; const E = R(e), tocca = (a, c) => a[0] < c[2] - 0.5 && c[0] < a[2] - 0.5 && a[1] < c[3] - 0.5 && c[1] < a[3] - 0.5;
  return { r: E, fondo: getComputedStyle(e).backgroundColor, font: getComputedStyle(e).fontFamily, corpo: getComputedStyle(document.body).fontFamily, contrasto: M.contrasto(e), largo: innerWidth,
    sotto: ["dragHint", "cloudToast", "lockBar"].filter((i) => i !== id && v(i) && tocca(R(v(i)), E)), zoom: window.__zoom && M.vis(window.__zoom) ? R(window.__zoom) : null };
};
await Promise.all([[1440, 900, false], [390, 844, true]].flatMap((v) => [false, true].map(async (dark) => {
  const dove = `${v[0]} ${dark ? "scuro" : "chiaro"}`, tel = v[2], { ctx, p } = await pagina(b, v, { dark });
  await p.goto("https://stageplot.it/app/?veste=tavola&lang=it", { waitUntil: "load" }); await p.waitForTimeout(1500);
  await p.evaluate(() => document.querySelectorAll(".modal").forEach((m) => (m.hidden = true))); await monta(p, "base", ""); await p.evaluate(() => (document.getElementById("pdfModal").hidden = true)); await p.evaluate(AIUTI);
  ok(await p.evaluate(() => document.documentElement.classList.contains("veste-tavola")) && (await p.evaluate(() => document.body.classList.contains("dark"))) === dark, dove + ": veste accesa e tema detto");
  /* il suggerimento di primo uso c'è o si rimette: serve per provare che non ci si copra */
  await p.evaluate(() => { if (!document.getElementById("dragHint")) { const d = document.createElement("div"); d.id = "dragHint"; d.innerHTML = "<span>Trascinalo per spostarlo. Toccalo per il nome e il resto.</span><button>✕</button>"; document.querySelector("main").appendChild(d); }
    window.__zoom = [...document.querySelectorAll("button")].find((e) => /adatta|tutto il palco|intero/i.test((e.title || "") + (e.getAttribute("aria-label") || "")) && getComputedStyle(e).position !== "static" && e.getBoundingClientRect().width > 30 && e.getBoundingClientRect().top > innerHeight / 2) || null; });
  if (tel) { const h = await p.evaluate(MESSAGGIO, "dragHint"); ok(h && h.zoom, dove + ": suggerimento e pulsante dello zoom in vista"); if (h && h.zoom) ok(h.zoom[0] - h.r[2] >= 7.5, `${dove}: suggerimento a ${(h.zoom[0] - h.r[2]).toFixed(1)} px dal pulsante dello zoom`); }
  const fondi = [];
  for (const [nome, id, apri] of [["avviso", "cloudToast", () => window.__toast("Copiati: «Incolla» ne mette una copia sul palco")], ["avviso con azione", "cloudToast", () => window.__toast("Eliminati 3 elementi", false, { label: "Annulla", run() {} })],
    ["errore", "cloudToast", () => window.__toast("Il file non è un progetto di stageplot.it: aprine un altro.", true)], ["progetto bloccato", "lockBar", () => { document.getElementById("cloudToast").hidden = true; applyProjLock(true); }]]) {
    await p.evaluate(apri); await p.waitForTimeout(200); const r = await p.evaluate(MESSAGGIO, id), d = `${dove} · ${nome}`;
    ok(!!r, d + ": si vede"); if (!r) continue;
    ok(!r.sotto.length, d + ": copre " + r.sotto.join(", ")); ok(r.font === r.corpo, d + ": carattere " + r.font.slice(0, 30)); ok(r.contrasto >= 4.5, `${d}: contrasto ${r.contrasto.toFixed(2)}`);
    if (nome !== "errore") fondi.push(r.fondo);
    if (tel) ok(r.r[0] <= 8.5 && r.r[2] >= r.largo - 8.5, `${d}: da ${r.r[0]} a ${r.r[2]} su ${r.largo}, taglia a metà il pulsante dello zoom`);
  }
  if (!tel) { await p.waitForTimeout(500); const q = await p.evaluate(() => { const e = document.querySelector("header #docState"), t = e.querySelector(".dc-t"); return [t.textContent, t.clientWidth > 0 && t.scrollWidth <= t.clientWidth + 1, e.title]; });
    ok(q[1], `${dove}: progetto bloccato, la pastiglia taglia la frase «${q[0]}»`); }
  ok(new Set(fondi).size === 1, dove + ": fondi diversi fra i messaggi: " + [...new Set(fondi)].join(" / "));
  await p.evaluate(() => applyProjLock(false)); await p.waitForTimeout(150);
  ok(!/·\s*$/.test(await p.evaluate(() => { const t = state.titolo; state.titolo = ""; apriFinestraAlternative(); const x = document.getElementById("altWinTit").textContent; state.titolo = t; document.querySelector('#altWin [data-aw="chiudi"]').click(); return x; })), dove + ": il titolo delle alternative finisce col puntino");
  if (tel) {
    await p.evaluate(() => { addItem("pedana", { x: 300, y: 300 }); selectOne(state.items[state.items.length - 1].id); render(); }); await p.waitForTimeout(300);
    const q = await p.evaluate(() => { const e = document.getElementById("mPeekSolo"), r = e.getBoundingClientRect(), t = window.__m.testo(e); return [r.width, Math.min(t.left - r.left, r.right - t.right)]; });
    ok(q[0] > 0 && q[1] >= 3, `${dove}: «Solo pedane» a ${q[1].toFixed(1)} px dal bordo`);
    await p.evaluate(() => { selectOne(null); render(); document.getElementById("catalog").classList.add("open"); document.querySelector("#catalog .cat-head").click(); }); await p.waitForTimeout(400);
    const c = await p.evaluate(() => { const e = document.querySelector("#catalog .cat-head.open .count"), x = document.querySelector("#catalog .cat-sheet-close"); return [e ? window.__m.contrasto(e) : 0, getComputedStyle(x).borderRadius]; });
    ok(c[0] >= 4.5, `${dove}: conteggio della categoria aperta a contrasto ${c[0].toFixed(2)}`); ok(c[1] === "3px", `${dove}: ✕ del catalogo con raggio ${c[1]}`);
  } else {
    await p.evaluate(() => document.getElementById("svg").focus()); await p.keyboard.press("Shift");
    const f = await p.evaluate(() => { const e = document.getElementById("svg"), c = getComputedStyle(e); return [c.outlineStyle, c.outlineColor, window.__m.cr(window.__m.rgb(c.outlineColor), window.__m.fondo(e))]; });
    ok(f[0] === "solid" && f[2] >= 3, `${dove}: fuoco del palco ${f[0]} ${f[1]}, contrasto ${f[2].toFixed(2)} (di serie era il filo azzurro del browser)`);
    const q = await p.locator("#svg").boundingBox(); await p.mouse.dblclick(q.x + q.width * 0.3, q.y + q.height * 0.7); await p.waitForTimeout(300);
    const r = await p.evaluate(() => { const e = document.querySelector(".quick-add"), i = e && e.querySelector("input"); return e ? [getComputedStyle(i).outlineColor, window.__m.cr(window.__m.rgb(getComputedStyle(e).borderTopColor), window.__m.fondo(e))] : null; });
    ok(r && /, 0\)$/.test(r[0]), `${dove}: aggiunta rapida, riquadro dentro il riquadro (${r && r[0]})`); ok(r && r[1] >= 3, `${dove}: aggiunta rapida, bordo a ${r && r[1].toFixed(2)}`);
  }
  /* contrasti che erano sotto 4,5: channel list, sicurezza, conteggi, stato del progetto */
  const testi = await p.evaluate(() => {
    document.querySelectorAll(".modal").forEach((m) => (m.hidden = true)); document.getElementById("csvPicker").hidden = false;
    const scelta = document.querySelector('#csvPicker [data-fmt="x32snp"]'); scelta.focus(); scelta.style.background = "var(--accent-tint)";
    const sic = document.getElementById("pSafetyWrap"); let e = sic; const nascosti = []; while (e && e !== document.body) { if (getComputedStyle(e).display === "none") { nascosti.push([e, e.style.display]); e.style.display = "block"; } e = e.parentElement; }
    const v = (s) => { const x = document.querySelector(s); return [s, x && x.textContent.trim() ? window.__m.contrasto(x) : 0]; };
    const o = [v('#csvPicker [data-fmt="x32snp"] b[style]'), v("#pSafetyWrap>label"), v("#inHead .cl-caret"), v("#inHead .cl-count")];
    const st = document.getElementById("projStatus"), rgb = (c) => { const x = document.createElement("canvas").getContext("2d", { willReadFrequently: true }); x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3); };
    const fondo = (x) => { while (x && /, 0\)$|^transparent/.test(getComputedStyle(x).backgroundColor)) x = x.parentElement; return getComputedStyle(x || document.body).backgroundColor; };   /* la testata è trasparente */
    const lum = (c) => { const [r, g, b] = c.map((n) => { n /= 255; return n <= 0.03928 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    if (st.offsetWidth > 40) { const a = lum(rgb(getComputedStyle(st).webkitTextFillColor)), b = lum(rgb(fondo(st))); o.push(["#projStatus", (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)]); }
    nascosti.forEach(([x, d]) => (x.style.display = d)); scelta.style.background = ""; document.getElementById("csvPicker").hidden = true; return o; });
  for (const [s, n] of testi) ok(n >= 4.5, `${dove}: ${s} a contrasto ${n.toFixed(2)}`);
  /* area di tocco: si va dal centro in su e in giù finché il punto risponde al comando, il disegno può essere più piccolo */
  if (tel) {
    await p.evaluate(() => { document.getElementById("catalog").classList.remove("open"); document.querySelectorAll(".modal").forEach((m) => (m.hidden = true)); });
    const tocco = (sel) => p.evaluate((sel) => [...document.querySelectorAll(sel)].filter((e) => e.offsetWidth).map((e) => { const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, suo = (y) => { const h = document.elementFromPoint(x, y); return !!h && (h === e || e.contains(h) || (e.labels && [...e.labels].some((l) => l.contains(h)))); };
      let n = suo(y) ? 1 : 0; for (const v of [-1, 1]) for (let i = 1; n && i < 60 && suo(y + v * i); i++) n++; return [(e.textContent || e.id).trim().slice(0, 20), n]; }), sel);
    const prova = async (nome, apri, sel, quanti) => { await p.evaluate(apri); await p.waitForTimeout(350); const t = await tocco(sel); ok(t.length >= quanti, `${dove} · ${nome}: ${t.length} comandi, attesi ${quanti}`); for (const [x, n] of t) ok(n >= 38, `${dove} · ${nome}: «${x}» risponde per ${n} px`); };
    await prova("avviso", () => window.__toast("Eliminati 3 elementi", false, { label: "Annulla", run() {} }), "#cloudToast .toast-act", 2);
    await prova("progetto bloccato", () => { document.getElementById("cloudToast").hidden = true; applyProjLock(true); }, "#lockBar button", 2);
    await prova("organico archi", () => { applyProjLock(false); document.getElementById("stringModal").hidden = false; }, "#stringModal :is(select, input[type=checkbox])", 5);
    const largo = await p.evaluate(() => { const e = document.getElementById("strPreset"), c = getComputedStyle(e), x = document.createElement("canvas").getContext("2d"); x.font = `${c.fontWeight} ${c.fontSize} ${c.fontFamily}`; return [e.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight), x.measureText(e.options[e.selectedIndex].text).width]; });
    ok(largo[1] > 60 && largo[1] <= largo[0], `${dove}: preset degli archi largo ${largo[1].toFixed(0)} px in ${largo[0].toFixed(0)}`);
    await prova("reparti", () => { document.getElementById("stringModal").hidden = true; document.getElementById("prodModal").hidden = false; }, "#prodModal :is(.prod-inp, #prodIndice)", 1);
  }
  ok(!p.__err.filter((e) => !/Failed to load|ERR_|net::/.test(e)).length, dove + ": errori nella pagina: " + p.__err.join(" | ").slice(0, 200));
  await ctx.close();
})));
await b.close(); console.log(ko ? `KO ${ko} su ${n}` : `ok ${n} controlli`); process.exit(ko ? 1 : 0);
