/* Banco nel browser delle VOCI A DUE COLONNE (31/12/2026), FUORI dalla CI come gli altri e2e: Playwright da STAGEPLOT/review,
   scheda finta in pagina, nessuna rete, nessun dato vero.  Uso: node test/e2e-voci/voci.mjs [cartella-foto]   (PW_BROWSER=webkit) */
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { pagina } from "../e2e-esporta/comune.mjs";
const require = createRequire((process.env.REVIEW_DIR || homedir() + "/COWORK/STAGEPLOT/review") + "/package.json");
const pw = require("playwright");
const OUT = process.argv[2]; if (OUT) mkdirSync(OUT, { recursive: true });
const MOTORE = process.env.PW_BROWSER || "chromium";
let n = 0, ko = 0; const ok = (c, m) => { n++; if (!c) { ko++; console.log("  ✗", m); } else console.log("  ✓", m); };

const LOGISTICA = "Parcheggio: dietro al teatro\nCamerini: primo piano\nHotel: albergo prova, tel 049 000 0000\nScarico: porta laterale, dalle 1";
const DIFFICILE = "## Sabato\nParcheggio: dietro al teatro\n  - camion: dal cortile   \nil portone si apre alle 8\nMappa: https://example.org/a:b\nCamerini:\n\n- 12/12/2026 10:30 — il parcheggio è chiuso\n  › usare quello davanti";
const TABELLA = "Hotel: prova\n\n| Cosa | Dove |\n|---|---|\n| Camion | cortile |";

async function apri(b, vista, sezioni) {
  const { ctx, p } = await pagina(b, vista);
  await p.evaluate((sez) => {
    const F = window.__finta = { sezioni: Object.entries(sez).map(([sezione, testo]) => ({ sezione, testo, versione: 1 })), rev: 1, scritture: [] };
    window.__cloud = Object.assign({}, window.__cloud, { currentId: () => "11111111-1111-1111-1111-111111111111", user: () => ({ id: "u1", email: "x@example.invalid" }),
      scheda: { rpc: (f, a, cb) => setTimeout(() => {
        if (f === "scheda_leggi") return cb({ ok: true, progetto: "PROVA", revisione: F.rev, sezioni: F.sezioni.map((z) => ({ ...z })) }, null);
        if (f === "scheda_aggiorna") {
          const z = F.sezioni.find((x) => x.sezione === a.p_sezione);
          if (a.p_versione !== z.versione) return cb({ ok: false, errore: "versione_cambiata", versione_attuale: z.versione }, null);
          F.scritture.push(a.p_testo); z.testo = a.p_testo; z.versione++; F.rev++; return cb({ ok: true, versione: z.versione, revisione: F.rev }, null);
        }
        cb(null, "rete");
      }, 20) } });
    state.titolo = "PROVA"; const t = document.getElementById("titolo"); if (t) t.value = "PROVA";
    window.schedaPastigliaAggiorna(); window.schedaApri();
  }, sezioni);
  await p.waitForTimeout(400);
  return { ctx, p };
}
const modifica = async (p, sez) => { await p.evaluate((s) => window.schedaModifica(s), sez); await p.waitForTimeout(150); };
const valori = (p) => p.evaluate(() => [...document.querySelectorAll("#schedaOv .vc-r")].map((r) => [r.querySelector(".vc-v").value, r.querySelector(".vc-t").value]));
const salva = async (p) => { await p.click('#schedaOv [data-sc="salva"]'); await p.waitForTimeout(400); };
const scritture = (p) => p.evaluate(() => window.__finta.scritture);
const fuoco = (p) => p.evaluate(() => { const a = document.activeElement; return (a.getAttribute("data-k") || a.getAttribute("data-sc") || a.tagName) + "@" + (a.getAttribute("data-i") || ""); });
const incolla = (p, sel, testo) => p.evaluate(([sel, testo]) => {
  const el = document.querySelector(sel); el.focus();
  const e = new Event("paste", { bubbles: true, cancelable: true }); e.clipboardData = { getData: () => testo };
  el.dispatchEvent(e); return e.defaultPrevented;
}, [sel, testo]);
const coperti = (p) => p.evaluate(() => [...document.querySelectorAll("#schedaOv .vc button, #schedaOv .vc input, #schedaOv .vc textarea, #schedaOv .sc-head button")].filter((e) => {
  e.scrollIntoView({ block: "center" }); const q = e.getBoundingClientRect(), x = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
  return !(x === e || e.contains(x));
}).map((e) => e.className + " " + e.textContent.slice(0, 20)));
const foto = async (p, nome) => { if (OUT) { await p.evaluate(() => { const b = document.querySelector("#schedaOv .sc-body"); if (b) b.scrollTop = 0; }); await p.screenshot({ path: join(OUT, nome + ".png") }); } };

const b = await pw[MOTORE].launch();
for (const [nome, vista] of [["computer", [1440, 800, false]], ["telefono", [390, 844, true]], ["stretto", [320, 640, true]]]) {
  console.log("— " + MOTORE + " · " + nome);
  const { ctx, p } = await apri(b, vista, { logistica: LOGISTICA, pasti: "", info: "Data: 12/12/2027\nLuogo: Teatro di Prova", note: "nota" });

  await modifica(p, "logistica");
  ok((await valori(p)).length === 4 && (await valori(p))[0].join("|") === "Parcheggio|dietro al teatro", "quattro righe a due colonne");
  await salva(p);
  ok((await scritture(p)).length === 0, "salvare senza toccare nulla non scrive niente");

  await modifica(p, "logistica");
  await p.click('#schedaOv .vc-add[data-v="ZTL"]');
  ok((await fuoco(p)).startsWith("testo@"), "la voce aggiunta porta nella casella del testo");
  ok(/permesso/.test(await p.evaluate(() => document.activeElement.placeholder)), "suggerimento in grigio della ZTL");
  await p.click('#schedaOv .vc-add[data-v="Referente"]');
  await salva(p);
  ok((await scritture(p)).length === 0, "righe aggiunte e lasciate vuote: non si scrive niente");

  await modifica(p, "logistica");
  await p.click('#schedaOv .vc-add[data-v="ZTL"]');
  await p.keyboard.type("serve il permesso");
  await p.keyboard.press("Tab");
  await p.click('#schedaOv .vc-add[data-v=""]');
  await p.keyboard.type("Navetta");
  await p.keyboard.press("Enter");
  ok((await fuoco(p)).startsWith("testo@"), "Invio dalla voce al testo");
  await p.keyboard.type("davanti: alla biglietteria");
  await p.keyboard.press("Enter");
  ok((await fuoco(p)).startsWith("etichetta@"), "Invio sull’ultima riga scritta ne apre una nuova");
  await p.keyboard.press("Backspace");
  ok((await fuoco(p)).startsWith("testo@") && (await valori(p)).length === 6, "Indietro in una riga vuota la toglie");
  await p.keyboard.press("Shift+Enter");
  ok((await fuoco(p)).startsWith("etichetta@"), "Maiuscole+Invio torna indietro");
  /* Safari porta il Tab sui pulsanti solo con ⌥ (o «Accesso completo da tastiera») */
  const tab = MOTORE === "webkit" ? "Alt+Tab" : "Tab";
  await p.locator("#schedaOv .vc-t").first().focus(); await p.keyboard.press(tab);
  ok((await fuoco(p)).startsWith("vc-togli@"), "Tab dal testo alla × della riga");
  await p.keyboard.press(tab);
  ok((await fuoco(p)).startsWith("etichetta@"), "e poi alla voce dopo");
  await salva(p);
  ok((await scritture(p)).at(-1) === LOGISTICA + "\nZTL: serve il permesso\nNavetta: davanti: alla biglietteria", "si salva «Voce: testo», una riga per voce");

  await modifica(p, "logistica");
  await p.locator('#schedaOv .vc-x').nth(1).click();
  await salva(p);
  ok(!(await scritture(p)).at(-1).includes("Camerini") && (await scritture(p)).at(-1).includes("Hotel:"), "la × toglie la sua riga e basta");

  await modifica(p, "pasti");
  ok((await valori(p)).length === 1, "sezione vuota: una riga pronta");
  ok(await incolla(p, "#schedaOv .vc-t", "pranzo tecnici alle 13\ncena: in trattoria\nportare l’acqua"), "incollando più righe l’app le divide in righe");
  let v = await valori(p);
  ok(v.length === 3 && v[0].join("|") === "|pranzo tecnici alle 13" && v[1].join("|") === "cena|in trattoria" && v[2].join("|") === "|portare l’acqua", "niente diviso di nascosto: " + JSON.stringify(v));
  ok((await p.locator("#schedaOv .vc-prop").count()) === 1, "una proposta");
  await foto(p, nome + "_proposta");
  await p.locator("#schedaOv .vc-t").first().focus();   /* il caso cattivo: il cursore è proprio nella riga di cui si tocca il «Sì» */
  await p.click('#schedaOv [data-sc="vc-si"]');
  ok((await valori(p))[0].join("|") === "Pranzo tecnici|alle 13", "Sì: divisa");
  await salva(p);
  ok((await scritture(p)).at(-1) === "Pranzo tecnici: alle 13\ncena: in trattoria\nportare l’acqua", "testo salvato dopo la proposta");

  /* scritta a mano: la proposta compare lasciando la casella, e un tocco più in basso non va a vuoto */
  await modifica(p, "pasti");
  await p.click('#schedaOv .vc-add[data-v=""]');
  const nuova = p.locator("#schedaOv .vc-t").last(); await nuova.fill("colazione in hotel alle 8");
  await p.click('#schedaOv .vc-add[data-v="Acqua"]');
  ok((await p.locator("#schedaOv .vc-prop").count()) >= 1 && (await valori(p)).at(-1).join("|") === "Acqua|", "lasciata la casella compare la proposta e il tocco sul tasto sotto è arrivato");
  await p.click('#schedaOv [data-sc="indietro"]'); await p.click('#schedaOv [data-sc="scarta-si"]');

  await p.evaluate((t) => { window.__finta.sezioni.find((z) => z.sezione === "logistica").testo = t; window.__finta.rev++; window.schedaLeggi(); }, DIFFICILE);
  await p.waitForTimeout(200);
  await modifica(p, "logistica");
  const prima = (await scritture(p)).length;
  await foto(p, nome + "_titoli_note");
  await salva(p);
  ok((await scritture(p)).length === prima, "titoli, rientri, note e indirizzi: aperto e salvato, non cambia un carattere");
  await modifica(p, "logistica");
  await p.click('#schedaOv [data-sc="tab"][data-v="testo"]');
  ok((await p.inputValue("#scTa")) === DIFFICILE, "«Testo» mostra il testo identico");
  await p.click('#schedaOv [data-sc="tab"][data-v="voci"]');
  await p.locator("#schedaOv .vc-t").first().fill("sul retro");
  await salva(p);
  ok((await scritture(p)).at(-1) === DIFFICILE.replace("dietro al teatro", "sul retro"), "cambiata una casella, cambia solo quella riga");

  /* conflitto fra due dispositivi: come oggi */
  await modifica(p, "logistica");
  await p.locator("#schedaOv .vc-t").first().fill("dal mio telefono");
  await p.evaluate(() => { const z = window.__finta.sezioni.find((x) => x.sezione === "logistica"); z.testo = "Hotel: altro dispositivo"; z.versione++; });
  await salva(p);
  ok((await p.locator("#schedaOv .sc-conf").count()) === 1 && (await valori(p))[0][1] === "dal mio telefono", "conflitto: si chiede, e ciò che ho scritto resta");
  await p.click('#schedaOv [data-sc="tieni"]'); await p.waitForTimeout(400);
  ok((await scritture(p)).at(-1).includes("dal mio telefono"), "«tieni il mio» salva il mio");

  await p.evaluate((t) => { window.__finta.sezioni.find((z) => z.sezione === "logistica").testo = t; window.__finta.rev++; window.schedaLeggi(); }, TABELLA);
  await p.waitForTimeout(200);
  await modifica(p, "logistica");
  ok((await p.locator("#scTa").count()) === 1 && (await p.locator('#schedaOv [data-v="voci"]').count()) === 0 && /tabella/i.test(await p.textContent("#schedaOv .sc-av")), "con una tabella si apre come testo e lo dice");
  await foto(p, nome + "_tabella");
  await p.click('#schedaOv [data-sc="indietro"]');

  /* stesse inquadrature del mockup A */
  await p.evaluate((t) => { window.__finta.sezioni.find((z) => z.sezione === "logistica").testo = t; window.__finta.rev++; window.schedaLeggi(); }, LOGISTICA);
  await p.waitForTimeout(200);
  await modifica(p, "logistica");
  await p.locator("#schedaOv .vc-t").nth(3).click();
  ok((await coperti(p)).length === 0, "niente sovrapposizioni: " + JSON.stringify(await coperti(p)));
  ok(await p.evaluate(() => { const x = document.querySelector("#schedaOv .sc-body"); return x.scrollWidth <= x.clientWidth + 1; }), "niente scorrimento di lato");
  await p.locator("#schedaOv .vc-t").nth(3).focus();
  await foto(p, nome + "_A");
  await p.click('#schedaOv .vc-add[data-v="ZTL"]'); await p.click('#schedaOv .vc-add[data-v="Rete elettrica"]');
  await foto(p, nome + "_A_suggerimenti");
  ok((await p.locator("#schedaOv input.vc-in:not([aria-label]), #schedaOv textarea:not([aria-label])").count()) === 0, "ogni casella ha un nome per il lettore di schermo");
  await p.click('#schedaOv [data-sc="indietro"]');
  await modifica(p, "info");
  ok((await valori(p)).length === 2, "Info a due colonne");
  await p.click('#schedaOv [data-sc="indietro"]');
  await modifica(p, "note");
  ok((await p.locator("#scTa").count()) === 1 && (await p.locator('#schedaOv [data-v="voci"]').count()) === 0, "Note resta com’era");
  ok(p.__err.filter((e) => !/Failed to load resource|ERR_FAILED|net::/.test(e)).length === 0, "nessun errore in pagina: " + p.__err.slice(0, 3).join(" | "));
  await ctx.close();
}
await b.close();
console.log("\n" + MOTORE + ": " + (n - ko) + " ok, " + ko + " KO");
process.exit(ko ? 1 : 0);
