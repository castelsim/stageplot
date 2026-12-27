/* Banco di prova nel browser della COLONNA DESTRA nella veste «Tavola» (Simone, 27/12/2026: «ottimizzare le sezioni, avvicinare gli elementi e renderli ben distinguibili»):
   ogni sezione col suo filetto e il titolo più scuro delle etichette · comandi alti uguale e colonne uguali · niente scritte tagliate · niente comandi persi rispetto
   alla veste spenta · quanto si scorre non torna a crescere. Italiano e inglese, funzioni avanzate chiuse e aperte. Uso: node test/e2e-esporta/tavola-colonna.mjs */
import { chromium, pagina } from "./comune.mjs";
import { AIUTI } from "./tavola-comune.mjs";
let n = 0, ko = 0; const ok = (c, m) => { n++; if (!c) { ko++; console.log("  ✗", m); } };
/* altezza massima del pannello a 1440 × 900, avanzate chiuse e aperte: misure del 27/12 più 12 px di margine (prima: batteria 1203/1329, cantante 1060/1112, pedana 1162/1097; la pedana ha 18 px in più per il passo uguale sopra «Etichetta») */
const TETTI = { violapost: [916, 1040], cantante: [860, 900], batteria: [1006, 1132], tastiera: [848, 1066], wedge: [848, 860], pedana: [959, 909], testo: [848, 848] };
const MISURA = () => {
  const P = document.getElementById("props"), S = document.getElementById("selProps"), M = window.__m, v = (q) => [...S.querySelectorAll(q)].filter((e) => M.vis(e)), nome = (e) => e.id || e.textContent.trim().slice(0, 22), R = (e) => e.getBoundingClientRect();
  const fuori = v("button, label, .pgh, output, select").filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline").map(nome);
  const blocchi = v(".chips, .seg").concat(["#pLookIll", "#pLblFull", "#pLblPosTop", "#pStereoMono"].map((q) => S.querySelector(q)).filter((e) => e && e.parentElement.getClientRects().length).map((e) => e.parentElement));
  const storti = blocchi.filter((b) => { const k = [...b.children].filter((e) => M.vis(e) && e.tagName === "BUTTON").map(R); const w = k.map((r) => r.width), h = k.map((r) => r.height); return Math.max(...w) - Math.min(...w) > 1.2 || Math.max(...h) - Math.min(...h) > 0.6; }).map((b) => b.id || b.parentElement.id);
  const staccati = blocchi.filter((b) => { const k = [...b.children].filter((e) => M.vis(e) && e.tagName === "BUTTON").map(R); return k.some((r, i) => i && Math.abs(r.top - k[i - 1].top) < 2 && r.left - k[i - 1].right > 0.5); }).map((b) => b.id || b.parentElement.id);
  const sez = v(".pgrp"), lato = R(S), dentro = v("button, select, input:not([type=checkbox]), textarea, label").filter((e) => { const r = R(e); return r.left < lato.left - 0.5 || r.right > lato.right + 0.5; }).map(nome);
  return { alt: P.scrollHeight, fuori, storti, staccati, dentro, nudi: sez.filter((s) => parseFloat(getComputedStyle(s).borderTopWidth) < 1).map((s) => s.dataset.grp),
    titoli: sez.map((s) => s.querySelector(".pgh")).filter((t) => t && M.vis(t)).filter((t) => getComputedStyle(t).color !== getComputedStyle(document.getElementById("selNome")).color).map(nome),
    comandi: v("button, select, input, textarea").map(nome).sort().join("|"),
    azioni: [...new Set(v("#pOrderRow .btn, #pActRow .btn").map((e) => R(e).height))], cursori: (() => { const k = v(".sldrow").map((r) => [R(r.querySelector("input")), R(r)]); const d = (f) => { const x = k.map(f); return x.length ? Math.max(...x) - Math.min(...x) : 0; }; return { n: k.length, sopra: v(".sldrow").filter((r) => M.testo(r.querySelector("label")).right > R(r.querySelector("input")).left + 0.5).map(nome), inizio: d(([i]) => i.left), fine: d(([i]) => i.right), alte: Math.max(0, ...k.map(([, r]) => r.height)), corto: Math.min(999, ...k.map(([i]) => i.width)) }; })(),
    passo: (() => { const y = v("#pCompCtl > :is(.cnt-row, .chk)").map((e) => R(e).top); return [...new Set(y.slice(1).map((t, i) => Math.round(t - y[i])))]; })(),
    /* fra il filetto e il primo comando, e fra l'ultimo e il filetto dopo, sempre 8 px: anche per i comandi sciolti sotto il nome */
    aria: [...S.children].filter((e) => M.vis(e) && (e.matches(".pgrp") || e.matches("div, button") && !e.matches(".btns, .ptabs"))).map((e, i, k) => { const su = i ? R(k[i - 1]).bottom : R(document.getElementById("selNome")).bottom; return [nome(e).slice(0, 14), Math.round(R(e).top - su)]; }).filter(([, d]) => d !== 8 && d !== 7 && d !== -1),
    campi: [...new Set(v("select, input[type=text], input[type=number]").map((e) => Math.round(R(e).height)))] };
};
const b = await chromium.launch();
await Promise.all([["it", false, 1440], ["en", false, 1440], ["it", true, 1440], ["en", true, 1440], ["it", false, 1024], ["en", false, 1024]].map(async ([lang, av, largo]) => {
  const { ctx, p } = await pagina(b, [largo, 900, false]);
  await p.goto("https://stageplot.it/app/?veste=tavola&lang=" + lang, { waitUntil: "load" }); await p.waitForTimeout(1500);
  await p.evaluate(() => { document.querySelectorAll(".modal").forEach((m) => (m.hidden = true)); document.getElementById("ssGo")?.click(); }); await p.evaluate(AIUTI);
  if (av) await p.evaluate(() => funzImposta({ conn: true, liste: true, opzioni: true, esporta: true, controllo: true }));
  for (const [t, tetti] of Object.entries(TETTI)) {
    const d = `${largo} ${lang} ${av ? "avanzate" : "base"} · ${t}`;
    ok(await p.evaluate((t) => { state.items = []; addItem(t, { x: 600, y: 400 }); state.items.length || console.log("tipo", t); selectOne(state.items[0].id); render(); return !!sel; }, t), d + ": aggiunto"); await p.waitForTimeout(150);
    const r = await p.evaluate(MISURA);
    ok(!r.nudi.length, d + ": sezioni senza filetto: " + r.nudi); ok(!r.titoli.length, d + ": titoli non scuri: " + r.titoli);
    ok(!r.storti.length, d + ": scelte larghe o alte diverse: " + r.storti); ok(!r.staccati.length, d + ": scelte alternative staccate fra loro: " + r.staccati);
    ok(!r.fuori.length, d + ": scritte tagliate: " + r.fuori); ok(!r.dentro.length, d + ": comandi fuori dalla colonna: " + r.dentro);
    ok(r.azioni.length === 1 && r.azioni[0] === 28, d + ": azioni alte " + r.azioni); ok(r.campi.every((h) => h === 28), d + ": campi alti " + r.campi);
    ok(!r.aria.length, d + ": spazi fuori passo: " + JSON.stringify(r.aria)); ok(r.passo.length <= 1, d + ": righe della batteria a passi diversi: " + r.passo);
    ok(r.cursori.inizio <= 1 && r.cursori.fine <= 1 && r.cursori.alte <= 26.5 && r.cursori.corto >= (largo > 1100 ? 96 : 60) && !r.cursori.sopra.length, d + ": cursori " + JSON.stringify(r.cursori));
    if (largo > 1100) ok(r.alt <= tetti[+av] + (lang === "en" ? 16 : 0), d + `: pannello alto ${r.alt} (massimo ${tetti[+av]})`);
    await p.evaluate(() => { document.documentElement.classList.remove("veste-tavola"); render(); }); const s = await p.evaluate(MISURA);
    ok(s.comandi === r.comandi, d + ": comandi diversi da quelli della veste spenta"); await p.evaluate(() => { document.documentElement.classList.add("veste-tavola"); render(); });
  }
  /* tolti il 27/12: «Riporta vicino» e la spiegazione sotto Nota, uno e più elementi */
  ok(await p.evaluate(() => !/Riporta vicino|Reset closer|lista Note del rider|rider's Notes list/.test(document.getElementById("props").textContent)), lang + ": «Riporta vicino» e la spiegazione della nota non ci sono più");
  /* il nome torna a filo col cursore: calamita da −2 a 2 trascinando, un passo alla volta con le frecce, doppio clic; uno e più elementi */
  for (const [id, n] of [["pLblOff", 1], ["grpLblOff", 2]]) {
    await p.evaluate((n) => { state.items = []; for (let i = 0; i < n; i++) addItem("cantante", { x: 500 + i * 200, y: 400 }); state.items.forEach((it) => (it.lblOff = 60)); selectOne(state.items[0].id); state.items.forEach((it) => (selSet[it.id] = true)); if (n > 1) sel = null; render(); }, n); await p.waitForTimeout(150);
    const el = p.locator("#" + id); await el.evaluate((e) => e.removeAttribute("list"));   /* la tacca del browser attira già da sola: qui si prova la nostra calamita, che vale ovunque */ await el.scrollIntoViewIfNeeded(); const r = await el.boundingBox(), px = (v) => r.x + 8 + ((v + 20) / 120) * (r.width - 16), y = r.y + r.height / 2;
    const off = () => p.evaluate(() => state.items.map((x) => x.lblOff || 0).join());
    await p.mouse.move(px(60), y); await p.mouse.down(); await p.mouse.move(px(30), y, { steps: 4 }); await p.mouse.move(px(1.4), y, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(80);
    ok(await off() === Array(n).fill(0).join(), `${lang} ${id}: trascinato vicino allo zero vale ${await off()}`);
    await el.focus(); await p.keyboard.press("ArrowRight"); await p.waitForTimeout(80); ok(await off() === Array(n).fill(1).join(), `${lang} ${id}: con la freccia vale ${await off()}, atteso 1`);
    await p.keyboard.press("PageUp"); await el.dblclick({ position: { x: 4, y: r.height / 2 } }); await p.waitForTimeout(80); ok(await off() === Array(n).fill(0).join(), `${lang} ${id}: doppio clic → ${await off()}`);
  }
  await ctx.close();
}));
/* telefono: le linguette stanno nella larghezza coi margini uguali (360 e 390); quando non ci stanno, l'ombra dice che scorrono */
await Promise.all([["it", 360], ["en", 360], ["it", 390], ["en", 390]].map(async ([lang, w]) => {
  const { ctx, p } = await pagina(b, [w, 780, true]);
  await p.goto("https://stageplot.it/app/?veste=tavola&lang=" + lang, { waitUntil: "load" }); await p.waitForTimeout(1500);
  await p.evaluate(() => { document.querySelectorAll(".modal").forEach((m) => (m.hidden = true)); document.getElementById("ssGo")?.click(); });
  for (const t of ["violapost", "batteria", "cantante", "pedana", "stagebox"]) {
    await p.evaluate((t) => { state.items = []; addItem(t, { x: 600, y: 400 }); selectOne(state.items[0].id); render(); document.body.classList.add("props-expanded"); syncPanelTabs(); }, t); await p.waitForTimeout(200);
    const r = await p.evaluate(() => { const T = document.getElementById("pTabs"), k = [...T.children].map((e) => e.getBoundingClientRect()); return { n: k.length, sx: k[0].left, dx: innerWidth - k[k.length - 1].right, scorre: T.scrollWidth > T.clientWidth + 1, ombra: /linear-gradient/.test(getComputedStyle(T).backgroundImage), alte: Math.min(...k.map((r) => r.height)) }; });
    ok(r.alte >= 44 && r.ombra && (r.scorre ? r.n > 5 : Math.abs(r.sx - r.dx) < 1.5), `telefono ${w} ${lang} · ${t}: linguette ${JSON.stringify(r)}`);
  }
  await ctx.close();
}));
await b.close(); console.log(ko ? `KO ${ko} su ${n}` : `ok ${n} controlli`); process.exit(ko ? 1 : 0);
