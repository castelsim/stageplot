/* Aiuti di misura comuni ai banchi della veste «Tavola» (tavola-finestre, tavola-pannello): si caricano nella pagina con p.evaluate(AIUTI). */
/* conti sul colore: composizione dei fondi trasparenti fino al primo pieno, poi contrasto WCAG */
export const AIUTI = () => {
  const rgb = (s) => { const m = (s.match(/[\d.]+/g) || [0, 0, 0, 0]).map(Number); return [m[0], m[1], m[2], m.length > 3 ? m[3] : 1]; };
  const lum = (c) => { const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)); return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const sopra = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
  const fondo = (e) => { const pila = []; for (let x = e; x; x = x.parentElement) { const c = rgb(getComputedStyle(x).backgroundColor); if (c[3] > 0) pila.push(c); if (c[3] === 1) break; } return pila.reverse().reduce((b, a) => sopra(a, b), [255, 255, 255, 1]); };
  const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const vis = (e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 2 && r.height > 2 && c.visibility !== "hidden" && c.display !== "none"; };
  const testo = (e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); };
  window.__m = { rgb, fondo, cr, vis, testo, contrasto: (e) => cr(sopra(rgb(getComputedStyle(e).color), fondo(e)), fondo(e)) };
};
