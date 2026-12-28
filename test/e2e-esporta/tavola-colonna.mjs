/* Banco di prova nel browser della COLONNA DESTRA nella veste «Tavola» (Simone, 27/12/2026: «ottimizzare le sezioni, avvicinare gli elementi e renderli ben distinguibili»):
   ogni sezione col suo filetto e il titolo più scuro delle etichette · comandi alti uguale e colonne uguali · niente scritte tagliate · niente comandi persi rispetto
   alla veste spenta · quanto si scorre non torna a crescere. Italiano e inglese, funzioni avanzate chiuse e aperte. Uso: node test/e2e-esporta/tavola-colonna.mjs */
import { chromium, pagina } from "./comune.mjs";
import { AIUTI } from "./tavola-comune.mjs";
let n = 0, ko = 0; const ok = (c, m) => { n++; if (!c) { ko++; console.log("  ✗", m); } };
/* altezza massima del pannello a 1440 × 900, avanzate chiuse e aperte: misure del 27/12 più 12 px di margine (prima: batteria 1203/1329, cantante 1060/1112, pedana 1162/1097; la pedana ha 18 px in più per il passo uguale sopra «Etichetta») */
const TETTI = { violapost: [926, 1050], cantante: [870, 910], batteria: [1036, 1163], tastiera: [848, 1080], wedge: [848, 870], pedana: [969, 919], testo: [848, 848] };
const MISURA = () => {
  const P = document.getElementById("props"), S = document.getElementById("selProps"), M = window.__m, v = (q) => [...S.querySelectorAll(q)].filter((e) => M.vis(e)), nome = (e) => e.id || e.textContent.trim().slice(0, 22), R = (e) => e.getBoundingClientRect();
  const fuori = v("button, label, .pgh, output, select").filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline").map(nome);
  const blocchi = v(".chips, .seg").concat(["#pLookIll", "#pLblFull", "#pLblPosTop", "#pStereoMono"].map((q) => S.querySelector(q)).filter((e) => e && e.parentElement.getClientRects().length).map((e) => e.parentElement));
  const storti = blocchi.filter((b) => { const k = [...b.children].filter((e) => M.vis(e) && e.tagName === "BUTTON").map(R); const w = k.map((r) => r.width), h = k.map((r) => r.height); return Math.max(...w) - Math.min(...w) > 1.2 || Math.max(...h) - Math.min(...h) > 0.6; }).map((b) => b.id || b.parentElement.id);
  const staccati = blocchi.filter((b) => { const k = [...b.children].filter((e) => M.vis(e) && e.tagName === "BUTTON").map(R); return k.some((r, i) => i && Math.abs(r.top - k[i - 1].top) < 2 && r.left - k[i - 1].right > 0.5); }).map((b) => b.id || b.parentElement.id);
  const sez = v(".pgrp"), lato = R(S), dentro = v("button, select, input:not([type=checkbox]), textarea, label").filter((e) => { const r = R(e); return r.left < lato.left - 0.5 || r.right > lato.right + 0.5; }).map(nome);
  return { alt: P.scrollHeight, fuori, storti, staccati, dentro, nudi: sez.filter((s) => parseFloat(getComputedStyle(s).borderTopWidth) < 1).map((s) => s.dataset.grp),
    titoli: sez.map((s) => s.querySelector(".pgh")).filter((t) => t && M.vis(t)).filter((t) => getComputedStyle(t).color !== getComputedStyle(document.getElementById("selNome")).color).map(nome),
    comandi: v("button, select, input, textarea").filter((e) => !e.matches(".pgh-apri")).map(nome).sort().join("|"),
    azioni: [...new Set(v("#pOrderRow .btn, #pActRow .btn").map((e) => R(e).height))], cursori: (() => { const k = v(".sldrow").map((r) => [R(r.querySelector("input")), R(r)]); const d = (f) => { const x = k.map(f); return x.length ? Math.max(...x) - Math.min(...x) : 0; }; return { n: k.length, sopra: v(".sldrow").filter((r) => M.testo(r.querySelector("label")).right > R(r.querySelector("input")).left + 0.5).map(nome), inizio: d(([i]) => i.left), fine: d(([i]) => i.right), alte: Math.max(0, ...k.map(([, r]) => r.height)), corto: Math.min(999, ...k.map(([i]) => i.width)) }; })(),
    passo: (() => { const y = v("#pCompCtl > :is(.cnt-row, .chk)").map((e) => R(e).top); return [...new Set(y.slice(1).map((t, i) => Math.round(t - y[i])))]; })(),
    /* fra il filetto e il primo comando, e fra l'ultimo e il filetto dopo, sempre 8 px: anche per i comandi sciolti sotto il nome */
    aria: [...S.children].filter((e) => M.vis(e) && (e.matches(".pgrp") || e.matches("div, button") && !e.matches(".btns, .ptabs"))).map((e, i, k) => { const su = i ? R(k[i - 1]).bottom : R(document.getElementById("selNome")).bottom; return [nome(e).slice(0, 14), Math.round(R(e).top - su)]; }).filter(([, d]) => ![8, 7, 0, -1].includes(d)),
    campi: [...new Set(v("select, input[type=text], input[type=number]").map((e) => Math.round(R(e).height)))] };
};
const b = await chromium.launch();
await Promise.all([["it", false, 1440], ["en", false, 1440], ["it", true, 1440], ["en", true, 1440], ["it", false, 1024], ["en", false, 1024]].map(async ([lang, av, largo]) => {
  const { ctx, p } = await pagina(b, [largo, 900, false]);
  await p.goto("https://stageplot.it/app/?veste=tavola&lang=" + lang, { waitUntil: "load" }); await p.waitForTimeout(1500);
  await p.evaluate(() => { document.querySelectorAll(".modal").forEach((m) => (m.hidden = true)); document.getElementById("ssGo")?.click(); }); await p.evaluate(AIUTI);
  if (av) await p.evaluate(() => funzImposta({ conn: true, liste: true, opzioni: true, esporta: true, controllo: true }));
  await p.evaluate(() => { vesteSezStato = { nota: 1, disegno: 1, kit: 1 }; });   /* qui tutto aperto: le sezioni chiuse hanno le loro prove più sotto */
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
/* SEZIONI APRIBILI (27/12): di serie Nota e Disegno chiuse, niente da scorrere a 1440 × 900, niente nascosto senza segno, stato ricordato, tastiera */
const APRI = async (lang, dim) => { const o = await pagina(b, dim); await o.p.goto("https://stageplot.it/app/?veste=tavola&lang=" + lang, { waitUntil: "load" }); await o.p.waitForTimeout(1500); await o.p.evaluate(() => { document.querySelectorAll(".modal").forEach((m) => (m.hidden = true)); document.getElementById("ssGo")?.click(); }); await o.p.evaluate(AIUTI); return o; };
const METTI = (p, t, over) => p.evaluate(([t, over]) => { state.items = []; addItem(t, { x: 600, y: 400 }); Object.assign(state.items[0], over || {}); selectOne(state.items[0].id); render(); }, [t, over]);
const SEZ = (p) => p.evaluate(() => Object.fromEntries([...document.querySelectorAll("#selProps .pgrp")].filter((g) => g.getClientRects().length).map((g) => { const a = g.querySelector(".pgh-apri"); return [g.dataset.grp, { chiusa: g.classList.contains("chiusa"), aria: a?.getAttribute("aria-expanded"), nome: a?.getAttribute("aria-label"), dice: g.querySelector(".pgh-dice")?.textContent, alta: g.getBoundingClientRect().height }]; })));
await Promise.all(["it", "en"].map(async (lang) => {
  const { ctx, p } = await APRI(lang, [1440, 900, false]);
  for (const t of Object.keys(TETTI)) {
    await METTI(p, t); const z = await SEZ(p), alt = await p.evaluate(() => document.getElementById("props").scrollHeight - document.getElementById("props").clientHeight);
    ok(alt <= 0, `${lang} ${t}: con le sezioni di serie si scorre ancora di ${alt}`);
    ok(z.nota.chiusa && z.disegno.chiusa && (!z.kit || z.kit.chiusa) && !z.etichetta.chiusa && !z.accessori?.chiusa, `${lang} ${t}: sezioni di serie ${JSON.stringify(z)}`);
    ok(Object.entries(z).every(([n, x]) => (x.aria === "true") === !x.chiusa && (!x.chiusa || x.alta <= (n === "kit" ? 72 : 32))), `${lang} ${t}: aria e altezze ${JSON.stringify(z)}`);
  }
  await METTI(p, "violapost", { note: "leggio della band", rot: 25, lblSize: 20 }); let z = await SEZ(p);
  ok(z.nota.dice === "leggio della band" && /leggio della band/.test(z.nota.nome), `${lang}: la nota scritta si vede da chiusa: ${JSON.stringify(z.nota)}`);
  ok(/25°/.test(z.disegno.dice) && /20/.test(z.disegno.dice), `${lang}: Disegno chiuso dice i valori cambiati: ${z.disegno.dice}`);
  const inNota = () => p.evaluate(() => { document.getElementById("pNote").focus(); return document.activeElement.id === "pNote"; });
  ok(!(await inNota()), `${lang}: un campo dentro una sezione chiusa non prende il fuoco`);
  await p.focus('.pgrp[data-grp="nota"] .pgh-apri'); await p.keyboard.press("Enter"); await p.waitForTimeout(60);
  ok(!(await SEZ(p)).nota.chiusa && await inNota(), `${lang}: Invio sul titolo apre la sezione`);
  await METTI(p, "cantante"); ok(!(await SEZ(p)).nota.chiusa, `${lang}: resta aperta passando a un altro elemento`);
  await p.locator('.pgrp[data-grp="etichetta"] .pgh-apri').click(); ok((await SEZ(p)).etichetta.chiusa, `${lang}: Etichetta si chiude con un clic`);
  ok(JSON.stringify(await p.evaluate(() => JSON.parse(localStorage.getItem("stageplot.tavola.sezioni")))) === '{"nota":1,"etichetta":0}', `${lang}: lo stato si ricorda`);
  await p.evaluate(() => { vesteApriPer(document.getElementById("pLabel")); document.getElementById("pLabel").focus(); });
  ok(await p.evaluate(() => document.activeElement.id === "pLabel" && JSON.parse(localStorage.getItem("stageplot.tavola.sezioni")).etichetta === 0), `${lang}: chi porta a un campo ne apre la sezione, senza cambiare la scelta salvata`);
  const liv = await p.evaluate(() => ["pFront", "pBack", "pUp", "pDown"].map((i) => { const e = document.getElementById(i), r = e.getBoundingClientRect(); return [e.textContent.trim().length > 4 && e.title.length > 4, Math.round(r.top), Math.round(r.width)]; }));
  ok(liv.every((x) => x[0] && x[1] === liv[0][1] && Math.abs(x[2] - liv[0][2]) <= 1), `${lang}: livelli in una riga, uguali e col nome: ${JSON.stringify(liv)}`);
  /* schermo basso: le azioni restano in vista mentre si scorre */
  await p.setViewportSize({ width: 1280, height: 600 }); await METTI(p, "percussioni"); await p.waitForTimeout(100);
  const az = await p.evaluate(() => { const P = document.getElementById("props"); P.scrollTop = 0; const a = document.getElementById("pDel").getBoundingClientRect(), q = P.getBoundingClientRect(); return { scorre: P.scrollHeight > P.clientHeight, dentro: a.bottom <= q.bottom + 0.5 && a.top > q.top, sopra: document.elementFromPoint(a.left + 5, a.top + 5)?.id }; });
  ok(az.scorre && az.dentro && az.sopra === "pDel", `${lang}: Elimina sempre in vista ${JSON.stringify(az)}`);
  await ctx.close();
}));
{ /* 1280 × 720: la riga delle azioni resta in vista e sotto di lei non spunta niente */
  const { ctx, p } = await APRI("it", [1280, 720, false]); await METTI(p, "relatore"); await p.waitForTimeout(200);
  const r = await p.evaluate(() => { const P = document.getElementById("props").getBoundingClientRect(), a = document.getElementById("pActRow"), R = a.getBoundingClientRect(); return { scorre: document.getElementById("props").scrollHeight > document.getElementById("props").clientHeight, scoperti: P.bottom - R.bottom, sotto: a.contains(document.elementFromPoint(P.left + 40, P.bottom - 3)), pulsanti: [...a.querySelectorAll(".btn")].filter((x) => x.offsetHeight).every((x) => x.getBoundingClientRect().bottom <= P.bottom - 8) }; });
  ok(r.scorre && r.scoperti <= 0 && r.sotto && r.pulsanti, "1280 × 720: azioni in fondo " + JSON.stringify(r)); await ctx.close();
}
{ /* telefono: nessuna sezione chiusa, restano le linguette; veste spenta: niente di tutto questo */
  const { ctx, p } = await APRI("it", [390, 844, true]); await METTI(p, "violapost", { note: "x" }); await p.evaluate(() => { document.body.classList.add("props-expanded"); syncPanelTabs(); vesteSezioni(); });
  ok(await p.evaluate(() => !document.querySelector("#selProps .chiusa") && [...document.querySelectorAll("#selProps .pgh-apri")].every((e) => e.hidden) && [...document.querySelectorAll("#pTabs button")].every((e) => !/x|°/.test(e.textContent))), "telefono: restano le linguette, coi loro nomi"); await ctx.close();
  const s = await pagina(b, [1440, 900, false]); await s.p.goto("https://stageplot.it/app/?veste=oggi", { waitUntil: "load" }); await s.p.waitForTimeout(1500); await METTI(s.p, "violapost");
  ok(await s.p.evaluate(() => document.documentElement.classList.contains("veste-tavola") || (!document.querySelector(".pgh-apri, .chiusa") && document.getElementById("pDivide").parentElement.id === "pActRow")), "veste spenta: pannello di oggi"); console.log("veste spenta provata:", await s.p.evaluate(() => !document.documentElement.classList.contains("veste-tavola"))); await s.ctx.close();
}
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
/* SIMMETRIE nel resto: icone della testata a passo uguale, catalogo con gli stessi margini, avviso e «adatta» sul telefono */
await Promise.all([[1440, 900, false], [1920, 1000, false], [390, 844, true], [360, 780, true]].map(async (dim) => {
  const { ctx, p } = await pagina(b, dim); await p.goto("https://stageplot.it/app/?veste=tavola&lang=it", { waitUntil: "load" }); await p.waitForTimeout(1200);
  await p.evaluate(() => { document.querySelectorAll(".modal").forEach((x) => { x.hidden = true; }); document.getElementById("ssGo")?.click(); state.items = []; addItem("cantante", { x: 600, y: 400 }); selectOne(null); render(); }); await p.waitForTimeout(200);
  if (dim[2]) {
    const r = await p.evaluate(() => { const h = document.getElementById("dragHint"), era = [h.hidden, h.style.display]; h.hidden = false; h.style.display = "flex"; const a = h.getBoundingClientRect(), f = document.getElementById("mFit").getBoundingClientRect(); [h.hidden, h.style.display] = era; return { sx: a.left, dx: innerWidth - f.right, fra: f.left - a.right, basi: a.bottom - f.bottom }; });
    ok(r.sx === 8 && r.dx === 8 && r.fra === 8 && r.basi === 0, `telefono ${dim[0]}: avviso e «adatta» ${JSON.stringify(r)}`);
  } else {
    const r = await p.evaluate(() => { const R = (q) => document.querySelector(q).getBoundingClientRect(), k = ["#helpBtn", "#bTheme", "#bUndo", "#bRedo", "#bFit"].map(R), t = document.querySelector("#catWrap .cat-head"), c = t.querySelector(".count"), n = document.createRange(); n.selectNodeContents(c); const T = t.getBoundingClientRect();
      const ic = ["#helpBtn", "#bTheme", "#bUndo", "#bRedo", "#bFit"].map((q) => { const s = R(q + " svg"); return (s.left + s.right) / 2; });
      return { icone: innerWidth < 1681 ? ic.slice(1).map((x, i) => Math.round(x - ic[i])) : [36], passi: k.slice(1).map((x, i) => Math.round(x.left - k[i].right)), larghe: innerWidth < 1681 ? k.map((x) => x.width) : [32], sx: Math.round(t.querySelector(".caret").getBoundingClientRect().left - T.left), dx: Math.round(T.right - n.getBoundingClientRect().right) }; });
    ok(new Set(r.passi).size === 1 && r.icone.every((x) => x === 36) && r.larghe.every((x) => x === 32) && Math.abs(r.sx - r.dx) <= 1, `${dim[0]}: testata e catalogo ${JSON.stringify(r)}`);
  }
  await ctx.close();
}));
{ /* Disegno chiuso dice lo stato, non i comandi: «Punta verso» propone un nome, ma il monitor non è puntato lì */
  const { ctx, p } = await APRI("it", [1440, 900, false]); await p.evaluate(() => { state.items = []; addItem("direttore", { x: 500, y: 550 }); addItem("wedge", { x: 500, y: 700 }); selectOne(state.items[1].id); render(); });
  const w = await p.evaluate(() => ({ dice: document.querySelector('#selProps .pgrp[data-grp="disegno"] .pgh-dice').textContent, nomi: document.getElementById("pPunta").options.length }));
  ok(w.nomi > 0 && !/Direttore/.test(w.dice), "monitor: il riassunto non dice a chi si potrebbe puntarlo " + JSON.stringify(w)); await ctx.close();
}
/* KIT DELLA BATTERIA (Simone, 27/12): chiuso di serie, l'elenco si aggiorna subito, i comandi fanno quello che facevano, niente in più nel progetto */
const GRANDE = { toms: 3, floor: true, floor2: true, hihat: true, crash: 2, ride: true, kick2: true, kickio: true, mus: true, stool: true, leggio: true, lefty: true };
const KIT = (p) => p.evaluate(() => { const g = document.querySelector('#selProps .pgrp[data-grp="kit"]'); if (!g) return null; const a = g.querySelector(".pgh-apri"), d = g.querySelector(".pgh-dice"), m = g.querySelector(".kit-mis"), n = document.createRange(); n.selectNodeContents(d); const D = n.getBoundingClientRect(), G = g.getBoundingClientRect(), M = m.getBoundingClientRect();
  /* ogni riga dell'elenco comincia e finisce fra due parole */
  const t = d.firstChild, spezzate = []; if (t && d.getClientRects().length) for (let i = 1, y = null; i <= t.length; i++) { n.setStart(t, i - 1); n.setEnd(t, i); const q = n.getClientRects()[0]; if (!q || !q.width) continue; if (y !== null && Math.abs(q.top - y) > 4 && !/\s/.test(t.data[i - 2])) spezzate.push(t.data.slice(i - 6, i + 4)); y = q.top; }
  return { chiusa: g.classList.contains("chiusa"), aria: a.getAttribute("aria-expanded"), nome: a.getAttribute("aria-label"), dice: d.textContent.replace(/\u2060/g, ""), mis: m.textContent, dentro: !d.textContent || (D.right <= G.right + 0.5 && D.bottom <= G.bottom + 0.5 && D.top >= M.bottom - 8), spezzate, visti: [...g.querySelectorAll(".kit-pezzi>*")].filter((e) => e.getClientRects().length).length, fuori: [...document.querySelectorAll("#pCompCtl>*")].map((e) => e.textContent.trim()), scorre: document.getElementById("props").scrollHeight - document.getElementById("props").clientHeight }; });
await Promise.all([["it", 1280], ["en", 1280], ["en", 1024]].map(async ([lang, w]) => {
  const d = `kit ${lang} ${w}`, { ctx, p } = await APRI(lang, [w, 720, false]); await METTI(p, "batteria"); let k = await KIT(p);
  ok(k.chiusa && k.aria === "false" && k.visti === 0 && k.scorre <= 0 && k.dentro, `${d}: chiuso di serie, niente da scorrere ${JSON.stringify(k)}`);
  ok(k.dice === (lang === "it" ? "2 tom, floor, hi-hat, crash, ride" : "2 toms, floor, hi-hat, crash, ride") && k.nome === "Kit: " + k.dice && /^147 × 142 cm$/.test(k.mis), `${d}: elenco, nome e ingombro ${JSON.stringify(k)}`);
  ok(k.fuori.length === 3, `${d}: in Accessori musicista, sgabello, leggio: ${k.fuori}`);
  await METTI(p, "batteria", { parts: GRANDE }); await p.waitForTimeout(80); k = await KIT(p);
  ok(k.dentro && !k.spezzate.length && !/kit\./.test(k.dice) && k.dice.split(", ").length === 8 && k.scorre <= (w > 1100 ? 0 : 8), `${d}: il kit più grande sta tutto e va a capo fra le parole ${JSON.stringify(k)}`);
  await METTI(p, "batteria", { parts: { toms: 0, floor: false, floor2: true, hihat: false, crash: 0, ride: false } }); k = await KIT(p);
  ok(k.dice === (lang === "it" ? "solo cassa e rullante" : "kick and snare only"), `${d}: senza pezzi dice ${k.dice}`);
  /* da tastiera: si apre, ogni comando cambia il suo pezzo, elenco e ingombro seguono, Annulla e Ripeti anche */
  await METTI(p, "batteria"); await p.evaluate(() => { save(); }); await p.focus('.pgrp[data-grp="kit"] .pgh-apri'); await p.keyboard.press("Enter"); await p.waitForTimeout(60); k = await KIT(p);
  ok(!k.chiusa && k.aria === "true" && k.visti === 9 && k.dice === "", `${d}: Invio apre i nove pezzi ${JSON.stringify(k)}`);
  const pz = () => p.evaluate(() => JSON.stringify(state.items[0].parts)), chiavi = ["toms", "floor", "floor2", "hihat", "crash", "ride", "kick2", "kickio", "lefty"];
  for (let i = 0; i < 9; i++) { const prima = JSON.parse(await pz()), c = p.locator(".kit-pezzi>*").nth(i); await (await c.locator("input").count() ? c.locator("input") : c.locator("button").last()).click({ force: true }); await p.waitForTimeout(40); const dopo = JSON.parse(await pz()), cambiati = Object.keys(dopo).filter((x) => dopo[x] !== prima[x]); ok(cambiati.join() === chiavi[i], `${d}: il comando ${i} cambia ${cambiati}, atteso ${chiavi[i]}`); }
  k = await KIT(p); ok(k.visti === 9 && k.fuori.length === 3 && k.mis === await p.evaluate(() => state.items[0].w + " × " + state.items[0].d + " cm") && k.mis !== "147 × 142 cm", `${d}: dopo nove modifiche pezzi al loro posto e ingombro nuovo ${JSON.stringify(k)}`);
  await p.locator('.pgrp[data-grp="kit"] .pgh-apri').click(); const conMod = (await KIT(p)).dice; await p.waitForTimeout(700); await p.evaluate(() => { undo(); selectOne(state.items[0].id); render(); }); await p.waitForTimeout(60); const ann = (await KIT(p)).dice; await p.evaluate(() => { redo(); selectOne(state.items[0].id); render(); }); await p.waitForTimeout(60); const rip = (await KIT(p)).dice;
  ok(conMod !== ann && rip === conMod, `${d}: Annulla e Ripeti aggiornano l'elenco: ${conMod} | ${ann} | ${rip}`);
  ok(await p.evaluate(() => { const f = () => JSON.stringify(buildProjectJson()).replace(/"[^"]*\d\d:\d\d[^"]*"/g, ""), a = f(); vesteSezImposta("kit", true, true); return f() === a && !/"kit"/.test(a) && JSON.parse(localStorage.getItem("stageplot.tavola.sezioni")).kit === 1; }), `${d}: la scelta si ricorda nel browser, niente nel progetto`);
  await METTI(p, "cantante"); ok(await KIT(p) === null, `${d}: su un cantante il Kit non c'è`);
  await METTI(p, "batteria"); k = await KIT(p); ok(k && !k.chiusa && k.visti === 9, `${d}: di nuovo batteria, aperto com'era stato lasciato`);
  await p.evaluate(() => { addItem("batteria", { x: 200, y: 200 }); selectMany(state.items.map((i) => i.id)); render(); }); ok(await p.evaluate(() => !document.getElementById("selProps").offsetHeight && document.getElementById("groupProps").offsetHeight > 0), `${d}: due batterie, pannello della selezione multipla`);
  await p.evaluate(() => { selectOne(state.items[1].id); render(); }); k = await KIT(p); ok(k.visti === 9, `${d}: dalla selezione multipla a una batteria`);
  await ctx.close();
}));
/* KIT DI PERCUSSIONI E TIMPANI (28/12): lo stesso Kit chiuso della batteria, i pezzi su una colonna; musicista, sgabello e leggio restano in Accessori */
const PERC = { it: ["2 congas, bongos, chimes, campanaccio, tavolo", "2 timpani, semicerchio, scuola americana", "nessun pezzo"], en: ["2 congas, bongos, chimes, cowbell, table", "2 timpani, arc, American school", "no pieces"] };
await Promise.all([["it", 1280], ["en", 1280], ["en", 1024]].map(async ([lang, w]) => {
  const d = `kit perc ${lang} ${w}`, { ctx, p } = await APRI(lang, [w, 720, false]);
  const COLONNA = () => p.evaluate(() => { const g = document.querySelector('#selProps .pgrp[data-grp="kit"]'); const r = [...g.querySelectorAll(".kit-pezzi>*")].filter((e) => e.getClientRects().length).map((e) => e.getBoundingClientRect()); return { n: r.length, sinistra: new Set(r.map((q) => Math.round(q.left))).size, sopra: r.filter((q, i) => i && q.top < r[i - 1].bottom - 0.5).length, fuori: [...g.querySelectorAll(".kit-pezzi *")].filter((e) => e.matches("button,label,span") && e.getClientRects().length && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline").length }; });
  for (const [t, dice, pezzi, accessori, nodi] of [["percussioni", PERC[lang][0], 7, 2, 7], ["timpani", PERC[lang][1], 3, 3, 5]]) {
    await METTI(p, t); await p.waitForTimeout(80); let k = await KIT(p);
    ok(k && k.chiusa && k.visti === 0 && k.dentro && k.dice === dice, `${d} ${t}: chiuso con l'elenco ${JSON.stringify(k)}`);
    ok(k && /^\d+ × \d+ cm$/.test(k.mis) && k.fuori.length === accessori, `${d} ${t}: ingombro e ${accessori} accessori ${JSON.stringify(k)}`);
    if (!k) continue;
    await p.locator('.pgrp[data-grp="kit"] .pgh-apri').click(); await p.waitForTimeout(60); const c = await COLONNA();
    ok(c.n === nodi && c.sinistra === 1 && !c.sopra && !c.fuori, `${d} ${t}: ${pezzi} pezzi su una colonna ${JSON.stringify(c)}`);
    const misPrima = (await KIT(p)).mis; await p.evaluate(() => save()); await p.waitForTimeout(600);
    /* un comando del Kit cambia davvero il pezzo, l'elenco e l'ingombro seguono, Annulla torna indietro */
    if (t === "percussioni") await p.locator(".kit-pezzi input").nth(1).click({ force: true }); else await p.locator(".kit-pezzi .cnt-row button").last().click();
    await p.waitForTimeout(80); await p.locator('.pgrp[data-grp="kit"] .pgh-apri').click(); const dopo = (await KIT(p)).dice;
    ok(dopo !== dice, `${d} ${t}: l'elenco segue il comando: ${dopo}`);
    await p.waitForTimeout(600); await p.evaluate(() => { undo(); selectOne(state.items[0].id); render(); }); await p.waitForTimeout(60);
    ok((await KIT(p)).dice === dice, `${d} ${t}: Annulla rimette l'elenco: ${(await KIT(p)).dice}`);
    await p.evaluate(() => vesteSezImposta("kit", false, true));
  }
  await METTI(p, "percussioni", { parts: { congas: 0, bongos: false, chimes: false, campanaccio: false, tavolo: false } }); let k = await KIT(p);
  ok(k && k.dice === PERC[lang][2], `${d}: senza pezzi dice ${k && k.dice}`);
  await METTI(p, "percussioni", { parts: { congas: 3, congaMic: true, bongos: true, chimes: true, campanaccio: true, piatto: true, tavolo: true } }); k = await KIT(p);
  ok(k && k.dentro && !k.spezzate.length && !/kit\./.test(k.dice) && k.dice.split(", ").length === 7, `${d}: il set più grande va a capo fra le parole ${JSON.stringify(k)}`);
  await METTI(p, "cajonpost"); ok(await KIT(p) === null, `${d}: il cajón non ha pezzi, niente Kit`);
  /* UN SOLO «Leggio» sui timpani (28/12): due interruttori accendevano due leggii per un timpanista */
  const LEG = () => p.evaluate(() => { const v = [...document.querySelectorAll("#selProps label")].filter((l) => l.querySelector("input[type=checkbox]") && l.offsetParent && /^(leggio|music stand)$/i.test(l.textContent.trim())); const it = state.items[0]; return { n: v.length, on: v[0] ? v[0].querySelector("input").checked : null, quanti: leggiiDiItem(it), gen: it.leggio === true, kit: parts(it).leggio === true }; });
  const CLIC = async () => { await p.locator("#selProps label", { hasText: /^\s*(Leggio|Music stand)\s*$/i }).locator("input:visible").first().click({ force: true }); await p.waitForTimeout(80); };
  for (const t of ["timpani", "timpani2", "timpani3"]) {
    await METTI(p, t); let l = await LEG(); ok(l.n === 1 && !l.on && l.quanti === 0, `${d} ${t}: un solo Leggio, spento ${JSON.stringify(l)}`);
    await CLIC(); l = await LEG(); ok(l.n === 1 && l.on && l.quanti === 1 && l.kit && !l.gen, `${d} ${t}: acceso, un leggio ${JSON.stringify(l)}`);
    await CLIC(); l = await LEG(); ok(!l.on && l.quanti === 0, `${d} ${t}: spento ${JSON.stringify(l)}`);
    for (const [nome, extra, quanti] of [["vecchio generico", { leggio: true }, 1], ["kit", { parts: { leggio: true } }, 1], ["tutti e due", { leggio: true, parts: { leggio: true } }, 2]]) {
      await METTI(p, t, extra); l = await LEG(); ok(l.n === 1 && l.on && l.quanti === quanti, `${d} ${t} ${nome}: salvato si apre uguale e l'interruttore è acceso ${JSON.stringify(l)}`);
      await CLIC(); l = await LEG(); ok(!l.on && l.quanti === 0 && !l.gen && !l.kit, `${d} ${t} ${nome}: un clic li spegne ${JSON.stringify(l)}`);
    }
  }
  await ctx.close();
}));
{ const { ctx, p } = await APRI("it", [390, 844, true]); await METTI(p, "batteria"); await p.evaluate(() => { document.body.classList.add("props-expanded"); vesteSezioni(); syncPanelTabs(); }); ok(await KIT(p) === null && await p.evaluate(() => document.querySelectorAll("#pCompCtl>*").length) === 13, "telefono: i pezzi restano in Accessori"); await ctx.close(); }
/* RILETTURA DELLA #591 (27/12): cinque difetti provati e corretti */
await Promise.all(["it", "en"].map(async (lang) => {
  const { ctx, p } = await APRI(lang, [1440, 900, false]), d = `rilettura ${lang}`, DI = (g) => p.evaluate((g) => { const e = document.querySelector(`#selProps .pgrp[data-grp="${g}"]`); return { chiusa: e.classList.contains("chiusa"), dice: e.querySelector(".pgh-dice").textContent, avv: e.querySelector(".pgh-avviso")?.textContent || "", nome: e.querySelector(".pgh-apri").getAttribute("aria-label"), h: e.getBoundingClientRect().height, avvH: e.querySelector(".pgh-avviso")?.getBoundingClientRect().height || 0 }; }, g);
  /* 1. i suggerimenti dei livelli non crescono, e seguono la lingua */
  await METTI(p, "violapost"); const TIT = () => p.evaluate(() => ["pFront", "pBack", "pUp", "pDown"].map((i) => document.getElementById(i).title));
  const t1 = await TIT(); await p.evaluate(() => { render(); render(); render(); }); const t2 = await TIT(); ok(JSON.stringify(t1) === JSON.stringify(t2) && t2.every((x) => x.split(" · ").length <= 2), `${d}: suggerimenti dei livelli uguali dopo tre disegni ${JSON.stringify(t2)}`);
  /* 2. versione approvata e progetto bloccato: le sezioni si aprono col mouse, i comandi no */
  for (const cl of ["ver-chiusa", "proj-ro", "cambio-editor"]) { await p.evaluate((c) => { vesteSezStato = {}; render(); document.body.classList.add(c); }, cl); const a = p.locator('.pgrp[data-grp="nota"] .pgh-apri'), z = await a.boundingBox();
    await p.mouse.click(z.x + z.width / 2, z.y + z.height / 2); ok(!(await DI("nota")).chiusa, `${d}: ${cl}, Nota si apre col mouse`); ok(await p.evaluate((c) => document.body.classList.contains(c), cl), `${d}: ${cl} è ancora acceso`);
    if (cl !== "cambio-editor") ok(await p.evaluate(() => { const r = document.getElementById("pLblAbbr").getBoundingClientRect(); return document.elementFromPoint(r.left + 5, r.top + 5)?.id !== "pLblAbbr"; }), `${d}: ${cl}, i comandi restano spenti`);
    await p.evaluate((c) => { document.body.classList.remove(c); vesteSezStato = {}; localStorage.removeItem("stageplot.tavola.sezioni"); render(); }, cl); }
  /* 3. Invio sul palco porta a un campo, mai al titolo; due volte non chiude niente */
  await p.evaluate(() => document.getElementById("svg").focus()); await p.keyboard.press("Enter"); const primo = await p.evaluate(() => [document.activeElement.className, !!document.activeElement.closest("#props")]); await p.keyboard.press("Enter");
  ok(primo[1] && !/pgh-apri/.test(primo[0]) && !(await DI("etichetta")).chiusa && await p.evaluate(() => localStorage.getItem("stageplot.tavola.sezioni") === null), `${d}: Invio due volte sul palco ${primo}`);
  /* 5. aperta solo per raggiungere un campo: non si salva nemmeno aprendo un'altra sezione, e finisce con l'elemento */
  await p.evaluate(() => { vesteSezStato = { nota: 0 }; vesteSezioni(); vesteApriPer(document.getElementById("pNote")); }); ok(!(await DI("nota")).chiusa, `${d}: il campo da raggiungere apre la sezione`);
  await p.locator('.pgrp[data-grp="disegno"] .pgh-apri').click(); ok(await p.evaluate(() => localStorage.getItem("stageplot.tavola.sezioni")) === '{"nota":0,"disegno":1}', `${d}: l'apertura temporanea non si salva`);
  await METTI(p, "cantante"); ok((await DI("nota")).chiusa, `${d}: l'apertura temporanea finisce con l'elemento`);
  /* 4. riassunti: colore e allineamento del testo, colore della forma, RF, Watt, DMX; gli avvisi sempre in vista */
  const chiudi = () => p.evaluate(() => { vesteSezStato = {}; document.querySelectorAll("#selProps .pgrp").forEach((g) => { vesteSezStato[g.dataset.grp] = 0; }); render(); });
  await p.evaluate(() => funzImposta({ conn: true, liste: true, opzioni: true, esporta: true, controllo: true })); await chiudi();
  await METTI(p, "testo", { txtColor: "#dc2626", align: "right" }); let r = await DI("disegno"); ok((lang === "it" ? /Colore testo: Rosso/ : /: Red/).test(r.dice) && (lang === "it" ? /Allineamento: A destra/i : /right/i).test(r.dice), `${d}: colore e allineamento del testo «${r.dice}»`);
  await METTI(p, "testo", { txtColor: "#123456" }); r = await DI("disegno"); ok(/#123456/.test(r.dice), `${d}: colore libero «${r.dice}»`);
  await METTI(p, "forma", { fill: "#123456" }); r = await DI("disegno"); ok(/#123456/.test(r.dice), `${d}: colore della forma «${r.dice}»`);
  const TEC = "dettagli-tecnici"; await METTI(p, "tastiera", { watt: 123 }); r = await DI(TEC); ok(/123 W/.test(r.dice), `${d}: Watt «${r.dice}»`);
  const rf = await p.evaluate(() => { for (const t of ["rxrf", "cantante", "rack"]) { state.items = []; addItem(t, { x: 600, y: 400 }); state.items[0].rf = "606.400"; selectOne(state.items[0].id); render(); if (document.getElementById("pRf").value && document.getElementById("pRfWrap").style.display !== "none") return t; } return ""; }); r = await DI(TEC); ok(rf && /606\.400 MHz/.test(r.dice), `${d}: frequenza RF (${rf}) «${r.dice}»`);
  if (lang === "en") { for (const t of ["tastiera", "wedge", "rack", "batteria"]) { await METTI(p, t); const z = await SEZ(p); ok(!/Generico|Archetto/.test(JSON.stringify(z)), `${d} ${t}: riassunti in inglese ${JSON.stringify(Object.values(z).map((x) => x.dice))}`); } }
  const luce = await p.evaluate(() => { state.items = []; const t = Object.keys(TYPES).find((k) => dmxCapace({ type: k }) && !dmxDimmer({ type: k }) && !dmxModi({ type: k }).length); if (!t) return ""; addItem(t, { x: 400, y: 200 }); addItem(t, { x: 600, y: 200 }); selectOne(state.items[0].id); render(); document.getElementById("pDxAttiva").click(); return t; }).catch((e) => "ERR " + e.message.slice(0, 90));
  r = await DI("dmx"); ok(r.chiusa && r.avv.length > 10 && r.nome.includes(r.avv) && r.avvH >= 14, `${d}: DMX chiuso (${luce}), chi non ha i canali lo dice ${JSON.stringify(r)}`);
  await p.evaluate(() => { state.items.forEach((i) => { i.dmx = Object.assign(i.dmx || {}, { ch: 16, u: 1, a: 10, fix: true }); }); render(); }); r = await DI("dmx");
  ok(/^1\.010/.test(r.dice) && r.avv.length > 10 && r.avvH >= 14 && r.h <= 32 + r.avvH + 8, `${d}: DMX chiuso, indirizzo e conflitto in vista ${JSON.stringify(r)}`); await ctx.close();
}));
/* SECONDA RILETTURA (27/12 sera) */
{ /* A. it → en → it senza ricaricare: i suggerimenti dei livelli sono sempre in una lingua sola, anche col progetto che ha la sua lingua */
  for (const doc of ["", "it"]) { const { ctx, p } = await APRI("it", [1440, 900, false]); await METTI(p, "violapost"); await p.evaluate((l) => { if (l) state.docLang = l; }, doc); const T = () => p.evaluate(() => ["pFront", "pBack", "pUp", "pDown"].map((i) => document.getElementById(i).title)), va = async (l) => { await p.evaluate((l) => i18nImposta(l), l); await p.waitForTimeout(300); return T(); };
    const a = await T(), e = await va("en"), z = await va("it"), e2 = await va("en"); ok(a.every((x) => / · (Porta|Manda|Sale|Scende) .*scorciatoia/.test(x)) && JSON.stringify(a) === JSON.stringify(z), `it → en → it (${doc}): ${JSON.stringify(z)}`);
    ok(e.every((x) => /^(Bring to front · Bring|Send to back · Send|Up one level · Up|Down one level · Down) .*shortcut/.test(x)) && JSON.stringify(e) === JSON.stringify(e2), `it → en (${doc}): ${JSON.stringify(e)}`); await ctx.close(); } }
for (const lang of ["it", "en"]) { const { ctx, p } = await APRI(lang, [1440, 900, false]), d = `seconda rilettura ${lang}`;
  /* B. con più elementi, di spiegazioni resta in vista solo Shift-click: leggii e gruppo in blocco compresi */
  const g = await p.evaluate(() => { state.items = []; ["violapost", "vlnpost", "pedana"].forEach((t, i) => addItem(t, { x: 300 + i * 250, y: 400 })); state.items.forEach((i) => { i.grp = "g1"; }); selectMany(state.items.map((i) => i.id)); render(); const P = document.getElementById("groupProps"), vis = (e) => e.getClientRects().length > 0, L = document.getElementById("grpLegDistWrap"), B = document.getElementById("grpBlocca");
    return { leg: vis(L), blo: vis(B.parentNode), dLeg: L.title, sr: document.getElementById(document.getElementById("grpLegDist").getAttribute("aria-describedby")).textContent, dBlo: B.parentNode.title, note: [...P.querySelectorAll(".hint, .prop-hint, .lbl-note")].filter((e) => vis(e) && !e.matches("#grpLookWrap>.hint") && e.textContent.trim()).map((e) => e.textContent.trim()) }; });
  ok(g.leg && g.blo && g.dLeg.length > 20 && g.sr === g.dLeg && /Maiusc|Shift/.test(g.dBlo), `${d}: suggerimenti di leggii e gruppo ${JSON.stringify(g)}`); ok(g.note.length === 1 && /Shift-click/.test(g.note[0]), `${d}: in vista solo Shift-click ${JSON.stringify(g.note)}`);
  const s = await p.evaluate(() => { const note = () => [...document.querySelectorAll("#groupProps .hint, #groupProps .prop-hint")].filter((e) => e.getClientRects().length && !e.matches("#grpLookWrap>.hint,#grpOpts>.hint") && e.textContent.trim()).map((e) => e.textContent.trim()), o = {};
    state.items = []; [300, 600].forEach((x) => addItem("vlnpost", { x, y: 400 })); addItem("cantante", { x: 900, y: 400 }); state.items[0].doppia = state.items[1].doppia = true; state.items[0].sep = 90; state.items[1].sep = 120; selectMany(state.items.map((i) => i.id)); render(); const W = document.getElementById("grpSepWrap"); o.sep = [W.getClientRects().length > 0, W.title, note()];
    state.items = []; [300, 600].forEach((x) => addItem("stagebox", { x, y: 400 })); selectMany(state.items.map((i) => i.id)); render(); const S = document.getElementById("grpSbWrap"); o.sb = [S.getClientRects().length > 0, S.title, note()]; return o; });
  for (const [n, x] of Object.entries(s)) ok(x[0] && x[1].length > 30 && x[2].length === 1 && /Shift-click/.test(x[2][0]) && (lang === "it" || !/Vale per|Gli altri|modifiche|Distanze/.test(x[1])), `${d}: ${n}, spiegazione solo come suggerimento ${JSON.stringify(x)}`);
  /* D. Spazio preme il titolo di una sezione; sul palco resta lo spostamento */
  await METTI(p, "cantante"); const chiusa = () => p.evaluate(() => document.querySelector('#selProps .pgrp[data-grp="nota"]').classList.contains("chiusa")); await p.focus('.pgrp[data-grp="nota"] .pgh-apri'); const c0 = await chiusa(); await p.keyboard.press("Space"); const c1 = await chiusa(), pan = await p.evaluate(() => document.body.classList.contains("space-pan")); await p.keyboard.press("Space");
  ok(c0 && !c1 && !pan && await chiusa(), `${d}: Spazio apre e richiude la sezione`); await p.evaluate(() => document.getElementById("svg").focus()); await p.keyboard.down("Space"); ok(await p.evaluate(() => document.body.classList.contains("space-pan")), `${d}: Spazio sul palco sposta ancora la vista`); await p.keyboard.up("Space");
  /* C. in inglese gli avvisi DMX e le voci dell'interfaccia sono in inglese, a sezione aperta e chiusa; in italiano non cambia niente */
  const ITA = /\b(canali|canale|universo|linea|linee|scegli|scrivi|scrivo|modalità|che sta|Occupa|assegnato|apparecchi|terminatore|Manca|Senza|gli altri|l'altro)\b/i;
  const r = await p.evaluate(() => { funzImposta({ conn: true, liste: true, opzioni: true, esporta: true, controllo: true }); vesteSezStato = { dmx: 1, "dettagli-tecnici": 1 }; const o = {}, tipi = Object.keys(TYPES).filter((k) => dmxCapace({ type: k }) && !dmxDimmer({ type: k })), con = tipi.find((k) => dmxModi({ type: k }).length > 1), senza = tipi.find((k) => !dmxModi({ type: k }).length); o.tipi = [con, senza];
    const leggi = () => new Promise((f) => setTimeout(() => f([...document.querySelectorAll("#pDxInfo,#pDxStato,#pDxAvviso,#pDxLineeInfo,#pDxTutti,#pDxModo option")].filter((e) => e.tagName === "OPTION" || e.getClientRects().length).map((e) => e.textContent).filter(Boolean)), 80)); const metti = (t, dmx) => { state.items = []; [300, 500, 700].forEach((x) => addItem(t, { x, y: 200 })); state.items.forEach((i, k) => { if (dmx) i.dmx = dmx(k); }); selectOne(state.items[0].id); render(); };
    return (async () => { metti(senza); document.getElementById("pDxAttiva").click(); o.vuoto = await leggi(); metti(senza, () => ({ ch: 16, u: 1, a: 500, fix: true })); o.conflitto = await leggi(); metti(senza, (k) => (k ? {} : { ch: 8 })); document.getElementById("pDxLineeAttiva").click(); o.console = await leggi(); const lc = Object.keys(LIGHT_DESKS)[0]; metti(senza, () => ({ ch: 8 })); addItem(lc, { x: 600, y: 600 }); selectOne(state.items[0].id); render(); o.linea = await leggi(); selectOne(state.items[2].id); render(); o.ultimo = await leggi(); if (con) { metti(con); o.modi = await leggi(); }
      metti(senza, () => ({ ch: 16, u: 1, a: 500, fix: true })); vesteSezStato = { dmx: 0 }; render(); o.chiusa = [document.querySelector('[data-grp="dmx"] .pgh-avviso').textContent]; state.items = []; addItem("audiointerface", { x: 300, y: 300 }); selectOne(state.items[0].id); render(); await leggi(); o.scheda = [document.querySelector("#pIfaceHw option").textContent]; return o; })(); });
  const { tipi, ...frasi } = r, tutte = Object.values(frasi).flat(); ok(tutte.length > 14 && frasi.conflitto.length > 1 && frasi.chiusa[0].length > 40, `${d}: frasi DMX lette ${JSON.stringify(r)}`);
  if (lang === "en") { const it = tutte.filter((x) => ITA.test(x)); ok(!it.length, `${d}: ancora in italiano ${JSON.stringify(it)}`); } else ok(/Si sovrappone a «/.test(frasi.chiusa[0]) && frasi.scheda[0] === "— scegli il modello —", `${d}: in italiano come prima ${JSON.stringify(r)}`);
  await ctx.close(); }
/* ROTAZIONE E LIVELLI (28/12): la tacca dello 0° sotto il pallino, 15° e 25° si scelgono trascinando; i quattro livelli hanno un nome per chi li ascolta */
for (const [lang, dim, nomi] of [["it", [1440, 900, false], ["Primo piano", "In fondo", "Un livello su", "Un livello giù"]], ["en", [1440, 900, false], ["Bring to front", "Send to back", "Up one level", "Down one level"]], ["it", [390, 844, true], null]]) {
  const { ctx, p } = await APRI(lang, dim), d = `rotazione ${lang} ${dim[0]}`; await METTI(p, "violapost"); await p.evaluate(() => { vesteSezStato = { disegno: 1 }; if (innerWidth <= 880) { document.body.classList.add("props-expanded"); panelTab = "disegno"; } renderProps(); vesteSezioni(); syncPanelTabs(); });
  const r = await p.evaluate(() => { const e = document.getElementById("pRot"), q = e.getBoundingClientRect(), R = document.getElementById("pRotRow").getBoundingClientRect(); state.items[0].rot = 180; render(); renderProps(); return { largo: q.width, lista: e.hasAttribute("list"), x: q.left, y: q.top + q.height / 2, meta: q.left + q.width / 2 - R.left, min: +e.min, max: +e.max }; });
  /* sui pixel: sotto il cursore, col pallino in fondo, c'è un segno solo e sta a metà */
  const png = (await p.locator("#pRotRow").screenshot()).toString("base64"), segni = await p.evaluate(async ([png, meta, largo]) => { const i = new Image(); i.src = "data:image/png;base64," + png; await i.decode(); const c = document.createElement("canvas"); c.width = i.width; c.height = i.height; const x = c.getContext("2d"); x.drawImage(i, 0, 0); const k = i.width / document.getElementById("pRotRow").getBoundingClientRect().width, y = Math.round((i.height / k / 2 + 9.5) * k), da = Math.round((meta - largo / 2 + 2) * k), a = Math.round((meta + largo / 2 - 16) * k), o = []; for (let q = da; q < a; q++) { const d = x.getImageData(q, y, 1, 1).data; if (d[0] + d[1] + d[2] < 420) o.push(+(q / k - meta).toFixed(1)); } return o; }, [png, r.meta, r.largo]);
  ok(r.largo > 40 && !r.lista && r.min === -r.max && segni.length >= 1 && segni.length <= 3 && segni.every((v) => Math.abs(v) <= 1.6), `${d}: tacca a metà del cursore ${JSON.stringify([segni, r])}`); await p.evaluate(() => { state.items[0].rot = 0; render(); renderProps(); });
  if (nomi) { for (const n of nomi) ok(await p.getByRole("button", { name: n, exact: true }).count() === 1, `${d}: livello «${n}» col suo nome`);
    await p.mouse.move(r.x + r.largo / 2, r.y); await p.mouse.down(); const visti = new Set(); for (let k = 0; k <= 12; k++) { await p.mouse.move(r.x + r.largo / 2 + k, r.y); visti.add(await p.evaluate(() => +document.getElementById("pRot").value)); } await p.mouse.up(); ok([...visti].filter((v) => Math.abs(v) > 0 && Math.abs(v) < 28).length >= 2, `${d}: vicino allo zero non si aggancia ${[...visti]}`); }
  await ctx.close(); }
/* SELEZIONE MULTIPLA (Simone, 27/12: «lascia visibile solo Shift-click»): le altre due spiegazioni sono suggerimento sul riquadro e descrizione dei pulsanti */
for (const [lang, asc, area] of [["it", "Dai un ascolto a chi non ce l'ha.", "L'area coprirà gli elementi"], ["en", "Give monitoring to those without it.", "The area will cover the selected items"]]) {
  const { ctx, p } = await pagina(b, [1280, 720, false]); await p.goto("https://stageplot.it/app/?veste=tavola&lang=" + lang, { waitUntil: "load" }); await p.waitForTimeout(1500);
  await p.evaluate(() => { document.querySelectorAll(".modal").forEach((m) => (m.hidden = true)); document.getElementById("ssGo")?.click(); });
  const g = await p.evaluate(() => { state.items = []; ["cantante", "violapost", "tastiera"].forEach((t, i) => addItem(t, { x: 300 + i * 250, y: 400 })); selectMany(state.items.map((i) => i.id)); render();
    const vis = (e) => e.getClientRects().length > 0, d = (e) => (document.getElementById(e.getAttribute("aria-describedby")) || {}).textContent || "", A = document.getElementById("grpAscWrap"), Z = document.getElementById("grpZoneWrap");
    return { visti: vis(A) && vis(Z), asc: A.title, area: Z.title, dAsc: [...A.querySelectorAll("button")].map(d), dArea: d(document.getElementById("bGrpZone")), uni: document.getElementById("grpGroup").title, scritte: document.getElementById("groupProps").innerText }; });
  ok(g.visti && g.asc === asc && g.dAsc.length === 3 && g.dAsc.every((x) => x === asc) && g.area.startsWith(area) && g.dArea === g.area, `${lang} multipla: suggerimenti e descrizioni ${JSON.stringify(g)}`);
  ok(!g.scritte.includes(asc.slice(0, -1)) && !g.scritte.includes(area) && /Shift-click/.test(g.scritte) && !/blocco|move and get|segue/.test(g.scritte) && /Unisci in blocco|get selected together/.test(g.uni), `${lang} multipla: resta in vista solo Shift-click: ${g.scritte}`);
  const ag = await p.evaluate(() => { state.items = []; [300, 700].forEach((x) => addItem("pedana", { x, y: 400 })); selectMany(state.items.map((i) => i.id)); render(); const w = document.getElementById("grpAggWrap"); return { visto: w.getClientRects().length > 0, testo: w.innerText.trim(), note: w.querySelectorAll(".lbl-note").length, dice: w.querySelector("label").title.length }; });
  ok(ag.visto && ag.testo && !ag.note && ag.dice > 60, `${lang} più pedane: la spiegazione è solo suggerimento ${JSON.stringify(ag)}`); await ctx.close();
}
/* COERENZA DEI MENU (27/12): frecce di Esporta come nel pannello, fili uguali, niente tagliato, «Aggiungi» non segnato con un elemento scelto */
await Promise.all([["it", 1440], ["en", 1280]].map(async ([lang, w]) => {
  const d = `menu ${lang} ${w}`, { ctx, p } = await pagina(b, [w, 900, false]); await p.goto("https://stageplot.it/app/?veste=tavola&lang=" + lang, { waitUntil: "load" }); await p.waitForTimeout(1500);
  const r = await p.evaluate(async () => { const att = (ms) => new Promise((f) => setTimeout(f, ms)), R = (e) => e.getBoundingClientRect(); document.querySelectorAll(".modal").forEach((m) => (m.hidden = true)); document.getElementById("ssGo")?.click();
    funzImposta({ conn: true, liste: true, opzioni: true, esporta: true, controllo: true }); state.items = []; addItem("tastiera", { x: 600, y: 400 }); selectOne(state.items[0].id); render(); const o = {};
    const bs = document.getElementById("pBmBrand"); bs.closest(".pgrp").classList.remove("chiusa"); o.marca = Math.round(R(bs).width - R(document.getElementById("pBmWrap")).width);
    const V = document.getElementById("variantMenu"); document.getElementById("altMenuList").innerHTML = alternativeMenuHtml(); V.hidden = false; const x = (e) => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect().left; };
    o.vers = [...V.querySelectorAll(":scope>.mi")].map((e) => Math.round(x(e) - x(V.querySelector(".alt-rn")))); V.hidden = true;
    [...document.querySelectorAll("#catalog .cat-head")].forEach((h) => { if (h.getAttribute("aria-expanded") !== "true" && !document.querySelector("#catalog .cat-more")?.getClientRects().length) h.click(); }); await att(300);
    const cm = [...document.querySelectorAll("#catalog .cat-more")].find((e) => e.getClientRects().length), sh = cm && [...cm.parentElement.parentElement.querySelectorAll(".sub-head")].find((e) => e.getClientRects().length); o.cat = cm && sh ? [R(cm).left - R(sh).left, R(cm).right - R(sh).right].map(Math.round) : null;
    openQuickAdd({ x: 300, y: 300 }, 500, 300); const q = document.querySelector("#quickAdd input"); q.value = "mic"; q.dispatchEvent(new Event("input", { bubbles: true })); await att(300); o.rapida = [...document.querySelectorAll("#quickAdd .qa-name")].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent); o.quante = document.querySelectorAll("#quickAdd .qa-name").length; closeQuickAdd();
    openPdfExportModal(); await att(1500); const M = document.getElementById("pdfModal"), S = [...M.querySelectorAll(".px-altre>summary")].filter((e) => e.getClientRects().length); o.frecce = S.map((e) => { const c = getComputedStyle(e, "::after"); return c.width + c.borderRightWidth + (/▸|▾/.test(c.content) ? "carattere" : ""); });
    const A = document.getElementById("pdfAltre"); A.open = true; await att(400); const f = document.getElementById("pdfListaFormato"); o.tagliati = S.filter((e) => e.getClientRects().length && e.scrollWidth > e.clientWidth).map((e) => e.textContent); document.body.classList.add("dark"); await att(400); const lin = getComputedStyle(A.querySelector(".px-tabs button")); o.linguetta = lin.backgroundColor !== getComputedStyle(A.querySelectorAll(".px-tabs button")[2]).backgroundColor; document.body.classList.remove("dark"); o.lista = getComputedStyle(f).backgroundImage.includes("svg"); [...A.querySelectorAll(".px-tabs button")][1].click(); await att(200);
    o.inter = [...A.querySelectorAll(".chk")].filter((e) => e.getClientRects().length && e.querySelector(".lbl-note")).map((e) => { const t = [...e.childNodes].find((n) => n.nodeType === 3 && n.data.trim()), g = document.createRange(); g.selectNodeContents(t); return [g.getClientRects().length, R(e.querySelector(".lbl-note")).top >= g.getBoundingClientRect().bottom - 4]; }); return o; });
  ok(Math.abs(r.marca) <= 1, `${d}: marca del backline larga come la riga (${r.marca})`);
  ok(r.vers.length === 3 && r.vers.every((v) => Math.abs(v) <= 1), `${d}: voci di Versione sul filo del nome ${r.vers}`);
  ok(r.cat && r.cat.every((v) => v === 0), `${d}: «Mostra tutti» sul filo delle sottocategorie ${r.cat}`);
  ok(r.quante > 5 && !r.rapida.length, `${d}: aggiunta rapida, nomi tagliati: ${r.rapida}`);
  ok(r.frecce.length >= 4 && r.frecce.every((x) => /^6px1(\.5)?px$/.test(x)), `${d}: frecce di Esporta ${r.frecce}`);
  ok(!r.tagliati.length, `${d}: sezioni di Esporta tagliate: ${r.tagliati}`); ok(r.linguetta, `${d}: sullo scuro la linguetta scelta si distingue`);
  ok(r.lista, `${d}: la freccia su «Formato della channel list»`);
  ok(r.inter.length >= 2 && r.inter.every((x) => x[0] === 1 && x[1]), `${d}: interruttori, nome su una riga e spiegazione sotto ${JSON.stringify(r.inter)}`); await ctx.close();
}));
{ const { ctx, p } = await pagina(b, [390, 844, true]); await p.goto("https://stageplot.it/app/?veste=tavola", { waitUntil: "load" }); await p.waitForTimeout(1200);
  const s = await p.evaluate(async () => { const e = document.querySelector("#mDock button"), q = () => getComputedStyle(e).boxShadow; const a = q(); state.items = []; addItem("cantante", { x: 600, y: 400 }); selectOne(state.items[0].id); render(); await new Promise((f) => setTimeout(f, 400)); return [a, q()]; });
  ok(s[0] !== "none" && s[1] === "none", "telefono: «Aggiungi» segnato solo senza un elemento scelto " + s); await ctx.close(); }
/* PEDANA (Simone, 27/12): le due spiegazioni non si vedono più; sono il suggerimento di tutta la riga e la descrizione dell'interruttore */
await Promise.all([["it", [1440, 900, false]], ["en", [1440, 900, false]], ["it", [390, 844, true]]].map(async ([lang, dim]) => {
  const { ctx, p } = await pagina(b, dim); await p.goto("https://stageplot.it/app/?veste=tavola&lang=" + lang, { waitUntil: "load" }); await p.waitForTimeout(1200);
  const r = await p.evaluate(() => { document.querySelectorAll(".modal").forEach((x) => { x.hidden = true; }); state.items = []; addItem("pedana", { x: 600, y: 400 }); selectOne(state.items[0].id); render(); if (innerWidth <= 880) document.body.classList.add("props-expanded");
    return ["pAgg", "pPedConf"].map((id) => { const i = document.getElementById(id), l = i.closest("label"), d = document.getElementById(i.getAttribute("aria-describedby")), P = document.getElementById("selProps"); return { visto: l.innerText.trim(), dice: !!l.title && l.title === d.textContent, nascosta: !d.offsetHeight, note: [...l.parentElement.querySelectorAll(".lbl-note")].length, larga: Math.round(P.getBoundingClientRect().width - l.getBoundingClientRect().width) }; }); });
  ok(r.every((x) => x.visto && x.dice && x.nascosta && !x.note && x.larga <= (dim[2] ? 40 : 2)), `pedana ${lang} ${dim[0]}: ${JSON.stringify(r)}`); await ctx.close();
}));
await b.close(); console.log(ko ? `KO ${ko} su ${n}` : `ok ${n} controlli`); process.exit(ko ? 1 : 0);
