/* U4 (24/12/2026): «Usa con Claude» (era «Collega un agente») con il connettore aperto a tutti, FUORI dalla CI. Cloud FINTO in memoria (come app-collegate.mjs).
   Prova: chi NON è abilitato vede «App collegate» (e la revoca) ma né la creazione né l'elenco delle chiavi; chi è abilitato vede tutto;
   voce di menu non più nascosta; niente scroll orizzontale, pulsanti non grandi; 390 e 1280 px, Chromium e WebKit. */
import { createRequire } from "node:module"; import { homedir } from "node:os"; import { join } from "node:path"; import { mkdirSync, readFileSync } from "node:fs";
const require = createRequire((process.env.REVIEW_DIR || homedir() + "/COWORK/STAGEPLOT/review") + "/package.json");
const { chromium, webkit } = require("playwright");
import { pagina, ROOT } from "./../e2e-esporta/comune.mjs";
const OUT = process.argv[2]; if (OUT) mkdirSync(OUT, { recursive: true });
let n = 0, ko = 0; const ok = (c, m) => { n++; if (!c) { ko++; console.log("  ✗", m); } else console.log("  ✓", m); };
// la voce di menu non nasce più nascosta e non dipende più da «abilitato» (controllo sul testo generato: la finestra «I tuoi progetti» richiede un account vero)
const app = readFileSync(join(ROOT, "app.js"), "utf8");
ok(/id="cloudAgente" style=/.test(app) && !/id="cloudAgente" hidden/.test(app), "voce di menu «Usa con Claude» visibile a tutti (non nasce `hidden`)");
ok(!/l\.hidden=!ab/.test(app.slice(app.indexOf('var agL=document.getElementById("cloudAgente")'), app.indexOf('var agL=document.getElementById("cloudAgente")') + 400)), "la voce non si nasconde più in base a «abilitato»");
for (const [nome, motore] of [["chromium", chromium], ["webkit", webkit]]) {
  const b = await motore.launch();
  for (const vista of [[390, 844, true], [1280, 720, false]]) {
    const tag = `${nome} ${vista[0]}`; console.log("\n== " + tag + " ==");
    for (const abilitato of [false, true]) {
      const { ctx, p } = await pagina(b, vista);
      await p.evaluate((ab) => {
        window.__cloud = Object.assign(window.__cloud || {}, { user: () => ({ id: "u1" }), agente: Object.assign({}, window.__cloud && window.__cloud.agente, {
          abilitato: (cb) => setTimeout(() => cb(ab), 20),
          elenco: (cb) => cb({ abilitato: ab, chiavi: [{ id: "k1", nome: "Il mio Mac", prefisso: "spk_ab12", creata_il: "2026-12-20T10:00:00Z", usata_il: null, revocata_il: null }] }),
          appCollegate: (cb) => setTimeout(() => cb([{ id: "client-1", nome: "Claude", data: "2026-12-20T10:00:00Z" }]), 20),
          revocaApp: (id, cb) => setTimeout(() => cb(true), 20) }) });
        window.__openAgenteModal();
      }, abilitato);
      await p.waitForTimeout(500);
      if (abilitato) { await p.locator("#agChiaviSez summary").click(); await p.waitForTimeout(100); }   /* la chiave è in fondo, chiusa */
      const t = `${tag} · ${abilitato ? "abilitato" : "NON abilitato"}`;
      const vis = (sel) => p.locator(sel).isVisible();
      ok(await vis("#agAppSez") && /Claude/.test(await p.locator("#agApp").innerText()), t + ": «App collegate» visibile, con l'app");
      ok(/Collega Claude|Connect Claude/.test(await p.locator("#agModal").innerText()), t + ": introduzione per tutti");
      ok((await vis("#agChiaviSez")) === abilitato, t + ": sezione chiavi " + (abilitato ? "visibile" : "NASCOSTA"));
      ok((await vis("#agGenera")) === abilitato && (await vis("#agElenco")) === abilitato, t + ": «Genera una chiave» e l'elenco " + (abilitato ? "visibili" : "nascosti"));
      if (abilitato) ok(/spk_ab12/.test(await p.locator("#agElenco").innerText()), t + ": elenco chiavi con la chiave");
      else ok(!/spk_|Genera una chiave|Le tue chiavi/.test(await p.locator("#agModal").innerText()), t + ": nessuna traccia di chiavi nel testo");
      const m = await p.evaluate(() => { const c = document.querySelector("#agModal .uc"); return { sw: c.scrollWidth, cw: c.clientWidth, bh: Math.max(...[...document.querySelectorAll("#agModal button")].filter((x) => x.offsetParent).map((x) => x.getBoundingClientRect().height)) }; });
      ok(m.sw <= m.cw + 1, t + ": niente scroll orizzontale"); ok(m.bh <= 44, t + ": pulsanti non grandi (" + Math.round(m.bh) + " px)");
      ok(p.__err.length === 0, t + ": nessun errore in console " + JSON.stringify(p.__err.slice(0, 2)));
      if (OUT) await p.screenshot({ path: join(OUT, `apertura_${nome}_${vista[0]}_${abilitato ? "ab" : "noab"}.png`) });
      await ctx.close();
    }
  }
  await b.close();
}
console.log(`\n${n - ko}/${n} ok`); process.exit(ko ? 1 : 0);
