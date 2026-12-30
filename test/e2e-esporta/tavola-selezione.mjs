/* Banco di prova nel browser dell'ELEMENTO SCELTO nella veste «Tavola» (Simone, 27/12/2026: «sì, contorno sottile e nome in blu»):
   nome blu e leggibile · contorno interrotto dietro il nome, intero se il nome è nascosto · maniglie mai sopra le lettere · linea della stessa
   larghezza a ogni zoom · niente giallo · pannello e telefono senza fondo · PDF e PNG senza traccia · veste spenta: niente di tutto questo.
   Uso: node test/e2e-esporta/tavola-selezione.mjs */
import { chromium, pagina } from "./comune.mjs";
import { AIUTI } from "./tavola-comune.mjs";
let n = 0, ko = 0;
const ok = (c, m) => { n++; if (!c) { ko++; console.log("  ✗", m); } else console.log("  ✓", m); };
const b = await chromium.launch();
const scena = (p) => p.evaluate(() => {
  document.getElementById("ssGo")?.click();
  state.stage = { w: 1200, d: 800, blocks: [{ x: 0, y: 0, w: 1200, d: 800 }] }; recalcStageBBox(); state.items = [];
  const pon = (t, x, y, o) => { const it = addItem(t, { x, y }, true); Object.assign(it, { x, y }, o || {}); return it.id; };
  window.__i = { can: pon("cantante", 300, 300), tas: pon("tastiera", 700, 300), ped: pon("pedana", 300, 600), tap: pon("tappeto", 800, 600), di: pon("dimono", 1000, 200) };
  fit(); render();
});
const scegli = async (p, k) => { await p.evaluate((k) => { selectOne(window.__i[k]); render(); }, k); await p.waitForTimeout(250); };
/* conta, lungo ogni riga orizzontale del riquadro, quanti pixel blu ci sono: serve per la larghezza della linea e per i buchi */
const segno = (p, k) => p.evaluate((k) => {
  const g = svg.querySelector('#layItems .item[data-id="' + window.__i[k] + '"]'), s = g.querySelector(".sag-cont") || g.querySelector(".selbox");
  const cp = (s.getAttribute("clip-path") || "").match(/#([\w-]+)/), c = cp && document.getElementById(cp[1]);
  const l = itemLblNode(window.__i[k]), t = l && l.querySelector(".lbl");
  /* il centro delle lettere, nelle coordinate del contorno: fuori dal ritaglio (buco); un punto lontano: dentro */
  let forato = false, resto = false;
  if (c && t) { const r = t.getBoundingClientRect(), z = svg.createSVGPoint(); z.x = r.left + r.width / 2; z.y = r.top + r.height / 2; const q = z.matrixTransform(s.getScreenCTM().inverse()), f = c.firstElementChild.cloneNode(); f.setAttribute("fill-rule", f.getAttribute("clip-rule") || "nonzero"); svg.appendChild(f); /* dentro un clipPath il browser non misura: una copia fuori */ forato = !f.isPointInFill(q); z.x -= 300; resto = f.isPointInFill(z.matrixTransform(s.getScreenCTM().inverse())); f.remove(); }
  return { taglio: !!c, forato, resto, fill: t && getComputedStyle(t).fill, alone: t && parseFloat(getComputedStyle(t).strokeWidth) };
}, k);

for (const [w, h, m, scuro] of [[1440, 900, false, false], [1440, 900, false, true], [390, 844, true, false], [390, 844, true, true]]) {
  console.log("== " + w + (scuro ? " scuro" : " chiaro"));
  const { ctx, p } = await pagina(b, [w, h, m]);
  await p.evaluate(AIUTI); await p.evaluate((s) => { document.body.classList.toggle("dark", s); document.documentElement.classList.add("veste-tavola"); }, scuro);
  await scena(p);
  for (const k of ["can", "tas", "ped", "tap", "di"]) {
    await scegli(p, k); const s = await segno(p, k);
    ok(s.fill === "rgb(29, 86, 207)", k + ": nome blu (" + s.fill + ")"); ok(s.alone > 0, k + ": il nome ha il suo alone");
    if (k === "can" || k === "tas" || k === "tap") ok(s.taglio && s.forato && s.resto, k + ": il contorno si interrompe dietro il nome, e solo lì");
    /* le maniglie: quella che tocca il nome sta sotto le lettere, e nessuna sparisce */
    const mm = await p.evaluate((k) => {
      const t = itemLblNode(window.__i[k]).querySelector(".lbl").getBoundingClientRect(), H = [...svg.querySelectorAll("#layHandles .rs-handle")], tocca = H.some((e) => { const r = e.getBoundingClientRect(); return r.left < t.right && r.right > t.left && r.top < t.bottom && r.bottom > t.top; });
      const c = svg.querySelector(".veste-nome-sopra"), q = c && c.querySelector(".lbl").getBoundingClientRect();
      return { n: H.length, viste: H.filter((e) => getComputedStyle(e).visibility === "visible").length, tocca, copia: !!c, ultima: !!c && c.parentNode.lastElementChild === c, scarto: q ? Math.max(Math.abs(q.left - t.left), Math.abs(q.top - t.top), Math.abs(q.width - t.width)) : 0, clic: !c || getComputedStyle(c).pointerEvents === "none" };
    }, k);
    ok(mm.n === mm.viste, k + ": tutte le maniglie visibili (" + mm.viste + "/" + mm.n + ")");
    ok(mm.tocca === mm.copia && (!mm.copia || (mm.ultima && mm.scarto < 0.6 && mm.clic)), k + ": nome sopra le maniglie che lo toccano (tocca " + mm.tocca + ", copia " + mm.copia + ", scarto " + mm.scarto.toFixed(2) + ")");
  }
  const col = await p.evaluate(() => { const c = (s) => __m.rgb(s), f = c(getComputedStyle(document.querySelector("#sagC feFlood")).floodColor), bg = c(getComputedStyle(document.querySelector("main")).backgroundColor);
    return { nome: __m.cr(c("rgb(29,86,207)"), [255, 255, 255, 1]), foglio: __m.cr(f, [255, 255, 255, 1]), fuori: __m.cr(f, bg) }; });
  ok(col.nome >= 4.5 && col.foglio >= 3 && col.fuori >= 3, "contrasti: nome " + col.nome.toFixed(1) + ", contorno sul foglio " + col.foglio.toFixed(1) + ", fuori dal foglio " + col.fuori.toFixed(1));
  /* nome nascosto: contorno intero. Rimesso: si riapre */
  await p.evaluate(() => { state.items.find((x) => x.id === window.__i.can).labelMode = "hidden"; }); await scegli(p, "can");
  ok(!(await p.evaluate(() => svg.querySelector(".item.selected .sag-cont").hasAttribute("clip-path"))), "nome nascosto: contorno intero");
  await p.evaluate(() => { delete state.items.find((x) => x.id === window.__i.can).labelMode; });
  /* mentre si ruota o si allarga l'elemento il suo nodo si rifà da solo, senza ridisegnare la scena: il buco deve esserci anche lì */
  await scegli(p, "can");
  ok(await p.evaluate(() => { redrawItemNode(state.items.find((x) => x.id === window.__i.can)); return svg.querySelector(".item.selected .sag-cont").hasAttribute("clip-path"); }), "durante la rotazione il contorno resta interrotto");
  /* scelta multipla: ognuno il suo buco; niente scelto: nessun resto */
  await p.evaluate(() => { selectMany([window.__i.can, window.__i.tas]); render(); }); await p.waitForTimeout(150);
  ok((await p.evaluate(() => svg.querySelectorAll(".item.selected .sag-cont[clip-path]").length)) === 2, "scelta multipla: un buco per ognuno");
  await p.evaluate(() => { svg.querySelectorAll("#layItems .item.selected").forEach((e) => e.classList.remove("selected")); vesteScelto(); });
  ok(await p.evaluate(() => !svg.querySelector("#vesteTagli,[clip-path^='url(#vt-']")), "niente scelto senza ridisegnare: i ritagli se ne vanno");
  await p.evaluate(() => { clearSelection(); render(); }); await p.waitForTimeout(150);
  ok(await p.evaluate(() => !svg.querySelector("#vesteTagli,.veste-nome-sopra,[clip-path^='url(#vt-']")), "niente scelto: nessun resto nel disegno");
  /* la linea: stessa larghezza a zoom diversi, fra 0,75 e 1,6 px con le sfumature del bordo (la linea di prima ne misura più di 2), contata sul fianco sinistro della tastiera */
  for (const lato of [1500, 600, 260]) {
    await p.evaluate((l) => { selectOne(window.__i.tas); fitTo(700 - l / 2, 300 - l / 4, 700 + l / 2, 300 + l / 4); }, lato); await p.waitForTimeout(350);
    const r = await p.evaluate(() => { const g = svg.querySelector(".item.selected .sag-art").getBoundingClientRect(); return [g.left, g.top + g.height / 2]; });
    const foto = await p.screenshot({ clip: { x: Math.max(0, r[0] - 14), y: r[1] - 1, width: 14, height: 2 } });
    const largo = await p.evaluate(async (d) => { const i = new Image(); i.src = "data:image/png;base64," + d; await i.decode(); const c = document.createElement("canvas"); c.width = i.width; c.height = i.height; const x = c.getContext("2d"); x.drawImage(i, 0, 0); const q = x.getImageData(0, 0, i.width, 1).data; let s = 0; for (let k = 0; k < i.width; k++) s += Math.max(0, Math.min(1, (255 - q[k * 4]) / (255 - 47)) * (q[k * 4 + 2] - q[k * 4] > 25 ? 1 : 0)); return s / (i.width / 14); }, foto.toString("base64"));
    ok(largo > 0.75 && largo < 1.6, "linea a finestra di " + lato + " cm: " + largo.toFixed(2) + " px");
  }
  /* niente giallo, nel pannello e nella scheda del telefono nessun fondo */
  await scegli(p, "tas");
const nomi = await p.evaluate(() => [document.getElementById("selNome"), document.querySelector("#mPeek .mpk-name")].filter((e) => e && __m.vis(e)).map((e) => { const c = getComputedStyle(e); return [e.id || e.className, c.backgroundImage, c.backgroundColor, c.paddingLeft].join(" "); }));
  ok(nomi.length >= 1 && nomi.every((x) => / none rgba\(0, 0, 0, 0\) 0px$/.test(x)), "pannello o telefono: nome senza fondo (" + nomi.join(" · ") + ")");
  ok(!/ffe94d/i.test(await p.evaluate(() => document.documentElement.outerHTML)), "nessun #ffe94d nella pagina");
  /* export: i segni della selezione non ci arrivano */
  const exp = await p.evaluate(() => { const s = sceneMarkup({ espandi: true }); return { segni: /vesteTagli|veste-nome-sopra|vt-0/.test(s), l: s.length }; });
  ok(!exp.segni && exp.l > 1000, "il disegno esportato non porta segni della selezione");
  /* veste spenta: la funzione non tocca niente */
  await p.evaluate(() => { document.documentElement.classList.remove("veste-tavola"); render(); }); await p.waitForTimeout(150);
  ok(await p.evaluate(() => !svg.querySelector("#vesteTagli,.veste-nome-sopra,[clip-path^='url(#vt-']")), "veste spenta: niente ritagli né copie");
  await ctx.close();
}
await b.close(); console.log(ko ? "KO " + ko + " su " + n : "ok " + n); process.exit(ko ? 1 : 0);
