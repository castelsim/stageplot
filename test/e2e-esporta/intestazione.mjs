/* Banco di prova nel browser dell'INTESTAZIONE (lotto «piccoli» 09/12/2026), FUORI dalla CI come gli altri e2e-esporta.
   Criterio: da 1024 a 1920 px (con 1180/1194 = iPad in orizzontale, che conta come computer) nessun controllo della riga alta
   (BUTTON/SELECT/A/INPUT) si sovrappone a un altro, in particolare nulla finisce sotto il gruppo «Esporta / Condividi / Accedi»;
   la riga non scorre in orizzontale. Con 1 e 3 versioni, funzioni di base e «tutte le funzioni».
   Uso: node test/e2e-esporta/intestazione.mjs [cartella-foto]   (SP_ROOT=<albero costruito> per provare un'altra copia) */
import { chromium, pagina } from "./comune.mjs";
import { mkdirSync } from "node:fs"; import { join } from "node:path";
const OUT = process.argv[2]; if (OUT) mkdirSync(OUT, { recursive: true });
let n = 0, ko = 0; const ok = (c, m) => { n++; if (!c) { ko++; console.log("  ✗", m); } else console.log("  ✓", m); };
const b = await chromium.launch();
const misura = (p) => p.evaluate(() => {
  const hdr = document.querySelector("header");
  const els = [...hdr.querySelectorAll("button,select,a,input")].filter((e) => { const q = e.getBoundingClientRect(); const cs = getComputedStyle(e);
    return q.width > 8 && q.height > 8 && q.top < 70 && cs.visibility !== "hidden" && cs.display !== "none" && !e.hidden && cs.opacity !== "0" && e.type !== "hidden" && !e.closest(".hdr-variants > *"); });   /* le schede delle versioni scorrono DENTRO la loro pastiglia (variantBar, misurata): non sono controlli liberi */
  /* 20/12/2026 (UI-15, audit): a 1366 px «Solo oggetti» (il contenitore .snapwrap, non la sola <select> dentro) finiva sotto «Esporta» e passava
     inosservato perché si misuravano solo i controlli, non le scatole che li contengono. Ora si misurano anche i figli diretti dell'intestazione
     (scatole intere) e si saltano solo le coppie contenitore/contenuto. */
  const dir = [...hdr.children].filter((e) => { const q = e.getBoundingClientRect(); const cs = getComputedStyle(e); return q.width > 8 && q.height > 8 && q.top < 70 && cs.visibility !== "hidden" && cs.display !== "none" && !e.hidden && !e.classList.contains("hdr-variants") && !e.classList.contains("veste-cella"); });   /* veste-cella = la casella disegnata DIETRO ogni comando della Tavola (la controlla tavola-testata) */
  const tutti = [...new Set([...els, ...dir])];
  const r = tutti.map((e) => { const q = e.getBoundingClientRect(); return { e, t: (e.id || e.className || e.textContent || e.tagName).toString().trim().slice(0, 18), l: Math.round(q.left), r: Math.round(q.right) }; });
  const ov = [];
  for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) { const a = r[i], c = r[j];
    if (a.e.contains(c.e) || c.e.contains(a.e)) continue;
    if (c.l < a.r - 1 && c.r > a.l + 1) ov.push(a.t + " " + a.l + "-" + a.r + " × " + c.t + " " + c.l + "-" + c.r); }
  return { ov: ov.slice(0, 5), scroll: hdr.scrollWidth - hdr.clientWidth };
});
const LARGHEZZE = process.env.LARGHEZZE ? process.env.LARGHEZZE.split(",").map(Number) : [1024, 1100, 1180, 1194, 1280, 1300, 1366, 1400, 1440, 1480, 1512, 1536, 1600, 1680, 1920];   /* LARGHEZZE=1366,1400 per una prova rapida */
for (const w of LARGHEZZE) for (const tutte of [0, 1]) for (const vers of [1, 3]) {
  const { ctx, p } = await pagina(b, [w, 800, false]);
  await p.evaluate(([tutte, vers]) => {
    if (tutte) { const c = document.getElementById("funzTutte"); if (c) { c.checked = true; c.dispatchEvent(new Event("change", { bubbles: true })); } }
    for (let i = 1; i < vers; i++) { try { window.nuovaVersione(); } catch (e) {} }
    /* come l'utente non registrato: progetto con nome e la pastiglia «Solo su questo dispositivo» (è la situazione del 1366 dell'audit) */
    try { state.variante = "Scena 1"; window.renderVariantBar && window.renderVariantBar(); window.setDocState && window.setDocState("offline-warn"); const ds = document.getElementById("docState"); if (ds) ds.style.display = ""; } catch (e) {}   /* alternativa «Scena 1 · v1» come nei progetti veri (il titolo resta vuoto: così era a 1366) */
  }, [tutte, vers]);
  await p.waitForTimeout(700);
  const m = await misura(p);
  ok(m.ov.length === 0 && m.scroll <= 1, w + " px, " + (tutte ? "tutte le funzioni" : "funzioni di base") + ", " + vers + " versioni: nessuna sovrapposizione" + (m.ov.length ? " — " + m.ov.join(" | ") : "") + (m.scroll > 1 ? " — scorre di " + m.scroll : ""));
  if (OUT && vers === 3 && tutte) await p.screenshot({ path: join(OUT, `intestazione_${w}.png`), clip: { x: 0, y: 0, width: w, height: 70 } });
  await ctx.close();
}
/* 26/12: con un'alternativa dal nome lungo la pastiglia si schiacciava fino a 3 px e «v1» usciva sopra lo stato (881-1010 px). */
for (const w of [881, 900, 960, 1010, 1100]) {
  const { ctx, p } = await pagina(b, [w, 800, false]);
  await p.evaluate(() => { state.titolo = "Concerto di primavera in piazza"; state.variante = "Tre pedane con nome molto lungo per il teatro"; setEventInputs();
    /* con l'account compare «Produzione» accanto alle alternative: è lì che la pastiglia si schiacciava (dati finti, nessuna rete) */
    window.__cloud = Object.assign({}, window.__cloud, { currentId: () => "11111111-1111-1111-1111-111111111111", user: () => ({ id: "u1", email: "x@example.invalid" }), scheda: { rpc: (f, a, cb) => setTimeout(() => cb(f === "scheda_leggi" ? { ok: true, progetto: "Prova", revisione: 1, sezioni: [] } : null, f === "scheda_leggi" ? null : "rete"), 20) } });
    window.schedaPastigliaAggiorna(); window.renderVariantBar(); window.setDocState("saved"); });
  await p.waitForTimeout(700);
  const m = await p.evaluate(() => { const v = document.getElementById("variantBar").getBoundingClientRect(), q = document.querySelector("#variantBar .alt-v").getBoundingClientRect(); return { largo: Math.round(v.width), fuori: Math.round(q.right - v.right) }; });
  ok(m.largo >= 64 && m.fuori <= 1, w + " px, nome lungo: pastiglia " + m.largo + " px, «v1» " + (m.fuori > 1 ? "fuori di " + m.fuori : "dentro"));
  await ctx.close();
}
await b.close(); console.log(`\n${n - ko}/${n} ok`); process.exit(ko ? 1 : 0);
