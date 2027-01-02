/* Banco nel browser della GIORNATA PRONTA (02/01/2027), FUORI dalla CI come gli altri e2e: Playwright da STAGEPLOT/review, scheda finta in pagina,
   nessuna rete, dati inventati.  Uso: node test/e2e-giornata/giornata.mjs [cartella-foto]   (PW_BROWSER=webkit) */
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
const ORG = "| Ruolo | Nome |\n|---|---|\n| Batteria | Ugo Tamburi |\n| Basso | Ada Corde |\n" + Array.from({ length: 8 }, (_, i) => "| Violino | Archi " + (i + 1) + " |").join("\n");

const b = await pw[MOTORE].launch();
for (const [nome, vista] of [["telefono", [375, 812, true]], ["computer", [1440, 900, false]]]) {
  console.log("— " + MOTORE + " · " + nome);
  const { ctx, p } = await pagina(b, vista);
  const errori = []; p.on("pageerror", (e) => errori.push(String(e)));
  await p.evaluate((org) => {
    const F = window.__finta = { sezioni: [{ sezione: "convocazioni", testo: "", versione: 1 }, { sezione: "organico", testo: org, versione: 1 }], rev: 1, scritture: [] };
    window.__cloud = Object.assign({}, window.__cloud, { currentId: () => "11111111-1111-1111-1111-111111111111", user: () => ({ id: "u1", email: "x@example.invalid" }),
      scheda: { rpc: (f, a, cb) => setTimeout(() => {
        if (f === "scheda_leggi") return cb({ ok: true, progetto: "Serata d’inverno", revisione: F.rev, sezioni: F.sezioni.map((z) => ({ ...z })) }, null);
        if (f === "scheda_aggiorna") {
          let z = F.sezioni.find((x) => x.sezione === a.p_sezione);
          if (!z) F.sezioni.push(z = { sezione: a.p_sezione, testo: "", versione: 0 });
          F.scritture.push([a.p_sezione, a.p_testo]); z.testo = a.p_testo; z.versione++; F.rev++; return cb({ ok: true, versione: z.versione, revisione: F.rev }, null);
        }
        cb(null, "rete");
      }, 20) } });
    state.titolo = "Serata d’inverno"; state.evDate = "2027-02-13"; state.evTime = "21:00"; state.luogo = "Teatro Aurora";
    window.schedaPastigliaAggiorna(); window.schedaApri();
  }, ORG);
  await p.waitForTimeout(500);
  const conv = () => p.evaluate(() => window.__finta.sezioni.find((z) => z.sezione === "convocazioni").testo);
  const clic = async (sel) => { await p.click("#schedaOv " + sel); await p.waitForTimeout(250); };
  const foto = async (x) => { if (OUT) await p.screenshot({ path: join(OUT, nome + "-" + x + ".png") }); };
  const largo = () => p.evaluate(() => { const c = document.querySelector("#schedaOv .sc-body"); return Math.max(c.scrollWidth - c.clientWidth, document.documentElement.scrollWidth - innerWidth); });
  const testo = () => p.evaluate(() => document.querySelector("#schedaOv .sc-body").innerText);

  ok(/Prepara la giornata/.test(await testo()), "il pannello si propone");
  ok(await p.evaluate(() => document.querySelector('#schedaOv [data-v="band"]').getAttribute("aria-checked") === "true" && document.querySelector('#schedaOv [data-v="orchestra"]').getAttribute("aria-checked") === "true"), "band e orchestra già segnate");
  ok(await p.evaluate(() => document.querySelector('#schedaOv [data-v="service"]').getAttribute("aria-checked") === "false"), "service non spuntato di serie");
  ok(await largo() <= 0, "niente scorrimento orizzontale");
  ok(!/Chiedi a chi lo sa/.test(await testo()), "col pannello aperto le domande aspettano");
  await foto("1-pannello");
  await clic('.gp-chi[data-v="service"]');
  await clic('.gp-voce[data-v="smontaggio"]');
  await p.fill("#schedaOv .gp-ora", "2130"); await p.locator("#schedaOv .gp-ora").blur(); await p.waitForTimeout(200);
  ok(await p.evaluate(() => document.querySelector("#schedaOv .gp-ora").value === "21:30"), "l'ora scritta «2130» diventa 21:30");
  await clic('[data-sc="gp-quarto"][data-v="-15"]'); await clic('[data-sc="gp-quarto"][data-v="-15"]');
  await clic(".gp-vai"); await p.waitForTimeout(300);
  let c = await conv();
  ok(/Band a leggio/.test(c) && /Arrivo e scarico/.test(c) && /\| 21:00 \| Concerto /.test(c) && !/Smontaggio/.test(c), "scritte le voci, senza quella tolta");
  ok(await p.evaluate(() => window.__finta.scritture.length === 1), "un solo salvataggio");
  ok(await p.evaluate(() => !!document.querySelector('#schedaOv [data-sc="pg-torna"]')), "c'è «Annulla»");
  ok((await testo()).includes("ora?") && await p.evaluate(() => [...document.querySelectorAll("#schedaOv .pg-r")].filter((r) => /Band a leggio/.test(r.textContent) && !r.querySelector(".pp-k")).length === 1), "«ora?» senza cartellino");
  ok(await largo() <= 0, "niente scorrimento orizzontale");
  await foto("2-giornata");
  await clic('[data-sc="pg-torna"]'); ok((await conv()) === "", "«Annulla» rimette il vuoto");
  await clic('[data-sc="gp-apri"]'); await clic(".gp-vai"); await p.waitForTimeout(300);
  ok(/Band a leggio/.test(await conv()), "si prepara di nuovo");

  await p.evaluate(() => { const z = window.__finta.sezioni.find((x) => x.sezione === "organico"); z.testo += "\n| Ospite | Nico Valeri |"; z.versione++; window.__finta.rev++; window.schedaLeggi(); });
  await p.waitForTimeout(400);
  ok(/Arrivo di Nico Valeri/.test(await testo()), "la voce dell'ospite è offerta");
  await p.locator("#schedaOv .gp-offerta").scrollIntoViewIfNeeded(); ok(await largo() <= 0, "niente scorrimento orizzontale"); await foto("3-offerta");
  await clic('[data-sc="gp-rifiuta"]');
  ok(!/Arrivo di Nico/.test(await testo()), "«Non serve»: sparisce");
  await p.evaluate(() => window.schedaLeggi()); await p.waitForTimeout(400);
  ok(!/Arrivo di Nico/.test(await testo()), "e non torna dopo una rilettura");

  await p.fill("#schedaOv .pp-riga", "19 cena"); await p.keyboard.press("Enter"); await p.waitForTimeout(300);
  ok(await p.evaluate(() => document.querySelectorAll("#schedaOv .gp-quale button").length === 2), "«19 cena»: chiede quale delle due");
  ok(await largo() <= 0, "niente scorrimento orizzontale"); await foto("4-quale");
  const righe = (await conv()).split("\n").length;
  await clic(".gp-quale button >> nth=0"); await p.waitForTimeout(300);
  ok((await conv()).split("\n").length === righe && /\| 19:00 \| Cena dell'orchestra /.test(await conv()), "riempita la voce scelta, nessuna riga in più");
  await p.fill("#schedaOv .pp-riga", "18 scarico"); await p.keyboard.press("Enter"); await p.waitForTimeout(400);
  ok(/\| 18:00 \| Arrivo e scarico /.test(await conv()), "riempie anche l'arrivo");
  await foto("5-riempita");
  /* una giornata già scritta e mai preparata: «Non servono» manda via la riga, e non torna riaprendo */
  await p.evaluate(() => { delete DOC_EXTRA.giornataPronta; const z = window.__finta.sezioni.find((x) => x.sezione === "convocazioni"); z.testo = "| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n| 21:00 | Concerto | Tutti | | |"; z.versione++; window.__finta.rev++; window.schedaLeggi(); });
  await p.waitForTimeout(400);
  ok(/Mancano \d+ voci/.test(await testo()), "giornata già scritta: dice quante mancano");
  const scritta = await conv();
  await clic('.gp-manca [data-sc="gp-apri"]'); await p.locator('#schedaOv [data-sc="gp-nonservono"]').scrollIntoViewIfNeeded();
  ok(await largo() <= 0, "niente scorrimento orizzontale"); await foto("6-non-servono");
  await clic('[data-sc="gp-nonservono"]');
  ok(!/Mancano \d+ voci/.test(await testo()) && (await conv()) === scritta, "la riga sparisce e gli orari non cambiano");
  await p.evaluate(() => { window.schedaChiudi(true); window.schedaApri(); }); await p.waitForTimeout(500);
  ok(!/Mancano \d+ voci/.test(await testo()) && /Cambia/.test(await testo()), "riaperta: non torna, resta «Cambia»");
  await foto("7-riaperta");
  ok(!errori.length, "nessun errore in pagina" + (errori.length ? ": " + errori[0] : ""));
  await ctx.close();
}
await b.close();
console.log(ko ? "✗ " + ko + " FALLITI su " + n : "✓ " + n + " controlli passati");
process.exit(ko ? 1 : 0);
