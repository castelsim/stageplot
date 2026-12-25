/* Comportamento nel browser del popup «Spazio esaurito» (D2): convivenza con le altre conferme, scheda di alleggerimento, cambio di documento, «Esci».
   FUORI dalla CI come gli altri e2e-*. Cloud non serve: si chiamano le funzioni della pagina. Uso: node test/e2e-salvataggio/spazio-popup.mjs
   Playwright viene da STAGEPLOT/review (REVIEW_DIR). Gira anche le mutazioni: ognuna DEVE far fallire almeno un controllo. Esce con 1 se qualcosa non va. */
import { createRequire } from "node:module";
import { readFileSync, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { join, extname, dirname } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
const require = createRequire((process.env.REVIEW_DIR || homedir() + "/COWORK/STAGEPLOT/review") + "/package.json");
const pw = require("playwright");
const ROOT = process.env.SP_ROOT || join(dirname(fileURLToPath(import.meta.url)), "../..");
const T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png" };

const MUTAZIONI = {
  "confirmDialog non chiude la precedente": ['if(typeof confirmDialog.__chiudi==="function") confirmDialog.__chiudi(false);', ""],
  "il popup non aspetta le altre finestre": ["aperte:card||venueProponiAperti()>0", "aperte:card"],
  "nessuna attesa dopo la scheda": ["assestato:!spz.vista ||", "assestato:true ||"],
  "Invio conferma comunque": ["opts.invioSulFuoco ? invioSulFuoco(document.activeElement) : true", "true"],
  "cambio di documento ignorato": ["epoch:window.__docEpoch||0, uidAllora", "epoch:spz.epoch, uidAllora"],
};

async function gira(mutazione) {
  const errori = [];
  const srv = createServer((q, r) => {
    let p = join(ROOT, decodeURIComponent(q.url.split("?")[0]));
    if (existsSync(p) && statSync(p).isDirectory()) p = join(p, "index.html");
    if (!existsSync(p)) { r.writeHead(404); r.end(); return; }
    let b = readFileSync(p);
    if (mutazione && p.endsWith("app.js")) {
      const [da, a] = MUTAZIONI[mutazione], s = b.toString("utf8");
      if (s.split(da).length !== 2) errori.push("la riga da rompere c'è una volta sola: " + da);
      b = s.replace(da, a);
    }
    r.writeHead(200, { "content-type": T[extname(p)] || "application/octet-stream" }); r.end(b);
  }).listen(0);
  const browser = await pw[process.env.PW_BROWSER || "chromium"].launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: "block", locale: "it-IT" });
  await ctx.addInitScript(() => { localStorage.setItem("sp_onboarded", "1"); localStorage.setItem("sp_welcome", "1"); });
  const pagina = async () => {
    const pg = await ctx.newPage();
    pg.on("pageerror", (e) => errori.push("errore in pagina: " + e.message));
    await pg.goto(`http://localhost:${srv.address().port}/app/`);
    await pg.waitForFunction(() => typeof window.avvisoSpazioPieno === "function");
    await pg.waitForTimeout(1500);
    await pg.evaluate(() => {   /* qualunque finestra di benvenuto si chiude: le prove partono dal palco pulito */
      document.querySelectorAll('.modal, [role="dialog"], #primoPasso, #primoPasso2').forEach((e) => { e.hidden = true; e.style.display = "none"; });
      ["confirmModal", "cloudModal"].forEach((id) => { const e = document.getElementById(id); if (e) e.style.display = ""; });
      window.SPAZIO_ATTESA_MS = 50; window.SPAZIO_ASSESTA_MS = 600;
      window.__cloudRifiuto = { chiave: "spazio" };
    });
    return pg;
  };
  const titolo = (pg) => pg.evaluate(() => { const m = document.getElementById("confirmModal"); return m.hidden ? "" : document.getElementById("cfmTitle").textContent; });
  const dorme = (pg, ms) => pg.waitForTimeout(ms);
  const chiede = (ok, msg) => { if (!ok) errori.push(msg); };

  const clicca = (p, sel) => p.click(sel, { timeout: 1500 }).catch(() => errori.push("clic impossibile su " + sel));

  let pg = await pagina();
  await pg.evaluate(() => { window.__r = []; window.confirmDialog({ title: "Eliminare per sempre?" }).then((v) => window.__r.push(v)); window.avvisoSpazioPieno({ mb: 30 }); });
  await dorme(pg, 300);
  chiede(await titolo(pg) === "Eliminare per sempre?", "A: il popup ha coperto un'altra conferma");
  await clicca(pg, "#cfmOk"); await dorme(pg, 400);
  chiede(JSON.stringify(await pg.evaluate(() => window.__r)) === "[true]", "A: la conferma aperta non ha avuto la sua risposta");
  chiede(await titolo(pg) === "Spazio esaurito", "A: chiusa l'altra, il popup doveva comparire");
  chiede((await pg.textContent("#cfmMsg")).includes("(30 MB)"), "A: il testo non ha i MB");
  await clicca(pg, "#cfmOk"); await dorme(pg, 200);
  chiede(JSON.stringify(await pg.evaluate(() => window.__r)) === "[true]", "A: il clic sul popup ha risposto anche all'altra");
  await pg.close();

  pg = await pagina();   /* «Esci»: una conferma arriva mentre il popup è aperto */
  await pg.evaluate(() => { window.__r = []; window.avvisoSpazioPieno({ mb: 30 }); });
  await dorme(pg, 200);
  await pg.evaluate(() => { window.confirmDialog({ title: "Uscire dall'account?" }).then((v) => window.__r.push(v)); });
  await clicca(pg, "#cfmOk"); await dorme(pg, 300);
  chiede(JSON.stringify(await pg.evaluate(() => window.__r)) === "[true]", "B: «Esci» non ha avuto la sua risposta");
  chiede(await pg.evaluate(() => { const c = document.getElementById("cloudModal"); return !c || c.hidden || c.style.display === "none" || !c.offsetParent && !c.getClientRects().length; }), "B: il clic su «Esci» ha anche aperto i progetti");
  await pg.close();

  for (const [esito, deveComparire, lettera] of [[null, false, "C (salvataggio riuscito dopo l'alleggerimento)"], [{ chiave: "spazio" }, true, "D (ancora senza spazio)"]]) {
    pg = await pagina();
    await pg.evaluate(() => {
      const c = document.createElement("div"); c.id = "venuePropCard"; c.textContent = "Alleggerire?"; c.style.cssText = "position:fixed;bottom:10px;left:10px;width:200px;height:60px"; document.body.appendChild(c);
      window.avvisoSpazioPieno({ mb: 30 });
    });
    await dorme(pg, 250);
    chiede(await titolo(pg) === "", lettera + ": popup insieme alla proposta di alleggerimento");
    await pg.evaluate(() => document.getElementById("venuePropCard").remove());
    await dorme(pg, 200);
    chiede(await titolo(pg) === "", lettera + ": popup subito dopo la chiusura, senza aspettare il salvataggio");
    await pg.evaluate((v) => { window.__cloudRifiuto = v; }, esito);
    await dorme(pg, 900);
    chiede((await titolo(pg) === "Spazio esaurito") === deveComparire, lettera + ": esito sbagliato");
    await pg.close();
  }

  pg = await pagina();   /* cambio di documento mentre aspetta */
  await pg.evaluate(() => { window.confirmDialog({ title: "Altro" }); window.avvisoSpazioPieno({ mb: 30 }); window.__docEpoch = (window.__docEpoch || 0) + 1; });
  await dorme(pg, 150);
  await clicca(pg, "#cfmCancel"); await dorme(pg, 400);
  chiede(await titolo(pg) === "", "E: popup su un altro documento");
  await pg.close();

  /* Invio: fa il tasto col fuoco; il fuoco iniziale è su «Chiudi»; le altre conferme restano «Invio = sì» */
  for (const [dove, atteso, lettera] of [[null, "niente", "F (Invio appena compare)"], ["#cfmExtra", "scrivici", "G (Invio su Scrivici)"], ["#cfmOk", "progetti", "H (Invio su I miei progetti)"]]) {
    pg = await pagina();
    await pg.evaluate(() => { window.__r = []; window.openFeedbackBox = () => window.__r.push("scrivici"); window.avvisoSpazioPieno({ mb: 30 }); });
    await dorme(pg, 250);
    if (dove) await pg.focus(dove);
    await pg.keyboard.press("Enter"); await dorme(pg, 300);
    const progetti = await pg.evaluate(() => { const c = document.getElementById("cloudModal"); return !!c && !c.hidden && c.style.display !== "none" && c.getClientRects().length > 0; });
    const fatto = (await pg.evaluate(() => window.__r))[0] || (progetti ? "progetti" : "niente");
    chiede(fatto === atteso && await titolo(pg) === "", lettera + ": ha fatto «" + fatto + "»");
    await pg.close();
  }
  pg = await pagina();
  await pg.evaluate(() => { window.__r = []; window.confirmDialog({ title: "Conferma solita" }).then((v) => window.__r.push(v)); });
  await pg.keyboard.press("Enter"); await dorme(pg, 200);
  chiede(JSON.stringify(await pg.evaluate(() => window.__r)) === "[true]", "I: nelle altre conferme Invio deve restare «sì»");
  await pg.close();

  await browser.close(); srv.close();
  return errori;
}

let ko = 0;
const base = await gira(null);
if (base.length) { console.log("BASE ROSSA:\n  " + base.join("\n  ")); process.exit(1); }
console.log("base: verde");
for (const m of Object.keys(MUTAZIONI)) {
  const e = await gira(m);
  if (e.some((x) => x.startsWith("la riga da rompere"))) { console.log("  KO  " + m + ": " + e[0]); ko++; continue; }
  console.log((e.length ? "  ok  rossa: " : "  KO  VERDE: ") + m + (e.length ? "  → " + e[0] : ""));
  if (!e.length) ko++;
}
process.exit(ko ? 1 : 0);
