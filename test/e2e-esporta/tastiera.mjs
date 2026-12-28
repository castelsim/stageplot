/* Banco di prova nel browser delle SCORCIATOIE (28/12/2026): Canc/frecce con un menu o la Channel list aperti · ⌘Z in un campo e a progetto
   bloccato · ⌘R non ruota, ⌘D non apre i preferiti · Spazio sui pulsanti (e ancora mano sul palco) · ⌘C del testo scelto in una finestra.
   Uso: node test/e2e-esporta/tastiera.mjs   (SP_ROOT=<altro albero> per provarlo su un'altra versione) */
import { chromium, pagina } from "./comune.mjs";
let n = 0, ko = 0;
const ok = (c, m) => { n++; if (!c) { ko++; console.log("  ✗", m); } else console.log("  ✓", m); };
const b = await chromium.launch(), { ctx, p } = await pagina(b, [1440, 900, false]);
const scena = () => p.evaluate(() => {
  document.getElementById("ssGo")?.click(); document.querySelectorAll(".hdrmenu,#learn,.modal").forEach((x) => (x.hidden = true));
  state.stage = { w: 1200, d: 800, blocks: [{ x: 0, y: 0, w: 1200, d: 800 }] }; recalcStageBBox(); state.items = []; state.titolo = ""; setEventInputs();
  addItem("sedia", { x: 500, y: 350 }); const c = addItem("cantante", { x: 700, y: 500 }); c.label = "Anna"; clearSelection(); render(); save(); fit(); resetHistory(); svg.focus();
});
const scegli = (i) => p.evaluate((i) => { selectOne(state.items[i].id); render(); renderProps(); svg.focus(); }, i);
const palco = () => p.evaluate(() => JSON.stringify(state.items.map((i) => [i.id, i.type, i.label, i.x, i.y, i.rot || 0])));
const premi = async (k) => { await p.keyboard.press(k); await p.waitForTimeout(80); };
/* un evento finto: ⌘R vero ricaricherebbe la pagina. Dice se l'app ha fermato quello del browser */
const finto = (key, o = {}) => p.evaluate(([key, o]) => { const e = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...o }); (document.activeElement || document.body).dispatchEvent(e); return e.defaultPrevented; }, [key, o]);
const quanti = () => p.evaluate(() => state.items.length);

console.log("== menu e finestre sopra il palco");
await scena(); await scegli(0); let a = await palco(); await premi("ArrowDown"); ok(a !== (await palco()), "senza niente sopra la freccia sposta");
for (const [nome, apri] of [["menu File", () => p.click("#fileBtn")], ["menu Aiuto", () => p.click("#helpBtn")], ["Data e ora", () => p.click("#evChip")], ["versioni", () => p.click("#altBtn")], ["Channel list intera", () => p.evaluate(() => clShow(true))]]) {
  await scena(); await scegli(0); await apri(); await p.waitForTimeout(250);
  /* col fuoco su un pulsante, non in un campo: lì i tasti erano già del campo */
  await p.evaluate(() => { const w = [...document.querySelectorAll(".hdrmenu,#clDlg")].find((x) => !x.hidden && x.getClientRects().length), q = w && [...w.querySelectorAll("button,a[href]")].find((x) => x.getClientRects().length && !x.disabled); (q || svg).focus(); });
  a = await palco(); for (const k of ["ArrowDown", "r", "Delete"]) await premi(k);
  ok(a === (await palco()), nome + ": freccia, R e Canc non toccano il palco dietro");
  await p.evaluate(() => { if (clOpen) clShow(false); }); await premi("Escape");
}

console.log("== ⌘Z in un campo");
await scena(); await scegli(0); await premi("ArrowDown"); a = await palco();
await p.click("#titolo"); await p.keyboard.type("Concerto X"); await p.waitForTimeout(700); await premi("Meta+z"); await p.waitForTimeout(700);
let v = await p.evaluate(() => [document.getElementById("titolo").value, state.titolo || ""]);
ok(v[0] === v[1], "titolo: campo e progetto dicono la stessa cosa (" + JSON.stringify(v) + ")"); ok(a === (await palco()), "e il palco resta com'è");
await scena(); await scegli(0); await premi("Delete"); ok((await quanti()) === 1, "premessa: cancellato");
await p.click("#catSearch"); await p.keyboard.type("viol"); await premi("Meta+z"); ok((await quanti()) === 1, "ricerca: ⌘Z non fa riapparire l'elemento cancellato prima");
await scena(); await scegli(0); await premi("Delete"); await p.click("#titolo"); await premi("Meta+z");
ok((await quanti()) === 2, "campo solo col fuoco, senza averci scritto: ⌘Z annulla il palco, come prima"); await premi("Meta+Shift+z"); ok((await quanti()) === 1, "e Ripeti lo rifà");
await scena(); await p.click("#titolo"); await p.keyboard.type("Uno"); await p.waitForTimeout(700); await p.evaluate(() => svg.focus()); await p.click("#titolo"); await premi("Meta+z"); await p.waitForTimeout(100);
v = await p.evaluate(() => [document.getElementById("titolo").value, state.titolo || ""]); ok(v[0] === "" && v[1] === "", "annullato dal palco, il campo si aggiorna (" + JSON.stringify(v) + ")");

console.log("== progetto bloccato");
await scena(); await p.evaluate(() => { addItem("sedia", { x: 100, y: 100 }); save(); applyProjLock(true); document.getElementById("snapSel").focus(); });
await premi("Meta+z"); ok((await quanti()) === 3, "⌘Z col fuoco in una tendina non lo cambia"); ok(/bloccato: sbloccalo per modificarlo/.test(await p.evaluate(() => document.body.innerText)), "e si dice perché");
await p.evaluate(() => undo()); ok((await quanti()) === 3, "nemmeno Annulla da un'altra strada");
await p.evaluate(() => { applyProjLock(false); undo(); }); ok((await quanti()) === 2, "sbloccato, Annulla funziona"); await p.evaluate(() => applyProjLock(true)); await p.evaluate(() => redo()); ok((await quanti()) === 2, "bloccato: nemmeno Ripeti"); await p.evaluate(() => applyProjLock(false));

console.log("== ⌘R, ⌘D");
await scena(); await scegli(0); a = await palco();
for (const o of [{ metaKey: true }, { ctrlKey: true }]) for (const k of ["r", "R"]) ok(!(await finto(k, { ...o, shiftKey: k === "R" })) && a === (await palco()), (o.metaKey ? "⌘" : "Ctrl+") + (k === "R" ? "Maiusc+" : "") + "R non ruota e resta del browser");
await premi("r"); ok(a !== (await palco()), "R da sola ruota"); ok((await finto("d", { metaKey: true })) && (await quanti()) === 3, "⌘D duplica e ferma il browser");

console.log("== Spazio");
await scena();
const clic = async (id, k) => { await p.evaluate((id) => { const q = document.getElementById(id); window.__c = 0; if (!window.__spia) { window.__spia = 1; window.addEventListener("click", (e) => { if (window.__blocca && e.target.closest(window.__blocca)) { window.__c++; e.stopImmediatePropagation(); e.preventDefault(); } }, true); } window.__blocca = "#" + id; q.focus(); }, id); await premi(k); return p.evaluate(() => { window.__blocca = null; return window.__c; }); };
for (const id of ["bExportHdr", "bShareHdr", "bTheme"]) ok((await clic(id, "Space")) === 1, id + ": Spazio preme il pulsante col fuoco");
for (const k of ["Space", "Enter"]) {
  await p.mouse.click(700, 5); await p.evaluate(() => { window.__r = null; confirmDialog({ title: "Prova", message: "m", confirmText: "Sì", cancelText: "No" }).then((v) => (window.__r = v)); }); await p.waitForTimeout(300); await premi(k); await p.waitForTimeout(150);
  ok((await p.evaluate(() => window.__r)) !== null, "finestra di conferma: " + k + " risponde"); await p.evaluate(() => { const m = document.getElementById("confirmModal"); if (!m.hidden) [...m.querySelectorAll("button")].find((x) => x.textContent.trim() === "No").click(); });
}
const mano = async () => { await p.keyboard.down("Space"); const r = await p.evaluate(() => document.body.classList.contains("space-pan")); await p.keyboard.up("Space"); return r; };
await p.evaluate(() => svg.focus()); ok(await mano(), "sul palco Spazio è ancora la mano");
const tema = () => p.evaluate(() => document.body.classList.contains("dark")); const t0 = await tema(); await p.click("#bTheme"); const t1 = await tema();
ok(t0 !== t1 && (await p.evaluate(() => document.activeElement.id)) === "bTheme", "premessa: premuto col mouse, tiene il fuoco"); ok((await mano()) && (await tema()) === t1, "pulsante premuto col mouse: Spazio è la mano e non lo ripreme");

console.log("== ⌘C");
await scena(); await scegli(0); await p.evaluate(() => { clipboard = []; confirmDialog({ title: "Prova", message: "Testo da copiare", confirmText: "Sì", cancelText: "No" }); }); await p.waitForTimeout(200);
ok(await finto("c", { metaKey: true }), "senza testo scelto ⌘C è dell'app");
await p.evaluate(() => { clipboard = []; const w = document.createTreeWalker(document.getElementById("confirmModal"), NodeFilter.SHOW_TEXT); let q; while ((q = w.nextNode())) if (/Testo da copiare/.test(q.data)) break; getSelection().selectAllChildren(q.parentElement); });
ok(!(await finto("c", { metaKey: true })) && (await p.evaluate(() => clipboard.length)) === 0, "col testo scelto in una finestra ⌘C è del browser");
ok(!p.__err.length, "nessun errore in pagina " + p.__err.slice(0, 3).join(" | "));
await ctx.close(); await b.close();
console.log("\n" + (ko ? "✗ " + ko + " KO" : "✓ TUTTO VERDE") + " su " + n); process.exit(ko ? 1 : 0);
