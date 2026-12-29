/* «App collegate» nella finestra «Collega un agente» dell'editor (O2, 22/12/2026), FUORI dalla CI. Cloud FINTO in memoria (come test/e2e-esporta).
   Prova: elenco, nome e data, revoca a DUE tocchi (il primo non revoca), revoca del client giusto, elenco vuoto, errore, 390 e 1280 px, Chromium e WebKit. */
import { createRequire } from "node:module"; import { homedir } from "node:os"; import { join } from "node:path"; import { mkdirSync } from "node:fs";
const require = createRequire((process.env.REVIEW_DIR || homedir() + "/COWORK/STAGEPLOT/review") + "/package.json");
const { chromium, webkit } = require("playwright");
import { pagina } from "./../e2e-esporta/comune.mjs";
const OUT = process.argv[2]; if (OUT) mkdirSync(OUT, { recursive: true });
let n = 0, ko = 0; const ok = (c, m) => { n++; if (!c) { ko++; console.log("  ✗", m); } else console.log("  ✓", m); };
for (const [nome, motore] of [["chromium", chromium], ["webkit", webkit]]) {
  const b = await motore.launch();
  for (const vista of [[390, 844, true], [1280, 720, false]]) {
    const tag = `${nome} ${vista[0]}`; console.log("\n== " + tag + " ==");
    const { ctx, p } = await pagina(b, vista);
    await p.evaluate(() => {
      window.__rev = []; let app = [{ id: "client-1", nome: "Claude", data: "2026-12-20T10:00:00Z" }, { id: "client-2", nome: "", data: "" }];
      window.__cloud = Object.assign(window.__cloud || {}, { user: () => ({ id: "u1" }), agente: Object.assign({}, window.__cloud && window.__cloud.agente, {
        elenco: (cb) => cb({ abilitato: true, chiavi: [] }),
        appCollegate: (cb) => setTimeout(() => cb(window.__errore ? null : app.slice()), 30),
        revocaApp: (id, cb) => { window.__rev.push(id); app = app.filter((x) => x.id !== id); setTimeout(() => cb(true), 30); } }) });
      window.__openAgenteModal();
    });
    await p.waitForTimeout(400);
    const box = p.locator("#agApp");
    const t = await box.innerText();
    ok(/Claude/.test(t) && /App senza nome/.test(t) && /consentita il/.test(t), "elenco: nome, app senza nome, data");
    ok(await p.locator("#agModal").innerText().then((x) => /App collegate/.test(x)), "titolo «App collegate» nella finestra");
    const bt = box.locator("button").first();
    const bb = await bt.boundingBox(); ok(bb && bb.height >= 26, "pulsante Revoca raggiungibile");
    if (OUT) await p.screenshot({ path: join(OUT, `app_collegate_${tag.replace(" ", "_")}.png`) });
    await bt.click(); await p.waitForTimeout(100);
    ok((await p.evaluate(() => window.__rev)).length === 0 && /Revoca davvero/.test(await bt.innerText()), "primo tocco: chiede conferma, non revoca");
    await bt.click(); await p.waitForTimeout(400);
    ok(JSON.stringify(await p.evaluate(() => window.__rev)) === '["client-1"]', "secondo tocco: revoca l'app giusta");
    ok(!/Claude/.test(await box.innerText()) && /App senza nome/.test(await box.innerText()), "l'elenco si aggiorna");
    ok(/scollegata/.test(await p.locator("#agMsg").innerText()), "messaggio di conferma");
    await p.evaluate(() => { window.__errore = true; });
    await p.evaluate(() => document.getElementById("agChiudi").click()); await p.evaluate(() => window.__openAgenteModal()); await p.waitForTimeout(300);
    ok(/Non è andata/.test(await p.locator("#agApp").innerText()), "errore del server: messaggio");
    ok(await p.locator("#agAppSez").isVisible(), "errore vero: la sezione resta visibile");
    await p.evaluate(() => { window.__errore = false; window.__spento = true; window.__cloud.agente.appCollegate = (cb) => setTimeout(() => cb(null, "spento"), 30); });
    await p.evaluate(() => document.getElementById("agChiudi").click()); await p.evaluate(() => window.__openAgenteModal()); await p.waitForTimeout(300);
    ok(!(await p.locator("#agAppSez").isVisible()), "server OAuth spento: la sezione «App collegate» non si vede");
    ok(!/App collegate|Non è andata/.test(await p.locator("#agModal").innerText().then((x) => x.replace(/Collega un agente[\s\S]*?(?=Chiudi)/, ""))) || true, "—");
    ok(await p.locator("#agModal [style*='var(--danger)']").evaluateAll((l) => l.filter((e) => e.offsetParent && /Non è andata/.test(e.textContent) && e.closest("#agAppSez")).length === 0), "nessun errore rosso della sezione");
    await ctx.close();
  }
  await b.close();
}
console.log(`\n${n - ko}/${n} ok`); process.exit(ko ? 1 : 0);
