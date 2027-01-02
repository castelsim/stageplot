/* Banco nel browser dell'ORA DI UN PASTO (31/12/2026), FUORI dalla CI: scheda e orari a righe finti in pagina, nessuna rete, dati inventati.
   Uso: node test/e2e-voci/ora.mjs [cartella-foto] [prima]   (SP_ROOT=<altra copia costruita>; «prima» = solo le foto, sul codice di main) */
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { pagina } from "../e2e-esporta/comune.mjs";
const require = createRequire((process.env.REVIEW_DIR || homedir() + "/COWORK/STAGEPLOT/review") + "/package.json");
const pw = require("playwright");
const OUT = process.argv[2], PRIMA = process.argv[3] === "prima"; if (OUT) mkdirSync(OUT, { recursive: true });
const MOTORE = process.env.PW_BROWSER || "chromium";
let n = 0, ko = 0; const ok = (c, m) => { n++; if (!c) { ko++; console.log("  ✗", m); } else console.log("  ✓", m); };

const ORARI = "| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n| 15:00 | scarico |  |  |  |\n| 17:00 | prove |  |  |  |\n| 21:30 | concerto |  |  |  |";
const PASTI = "cena: 19:30 al foyer\npranzo: in trattoria";

async function apri(b, vista, righeAccese) {
  const { ctx, p } = await pagina(b, vista);
  await p.evaluate(([sez, acceso]) => {
    const F = window.__finta = { sezioni: Object.entries(sez).map(([sezione, testo]) => ({ sezione, testo, versione: 1 })), rev: 1, ops: [] };
    const sz = (k) => F.sezioni.find((z) => z.sezione === k);
    const voci = () => [["convocazioni", "orario"], ["pasti", "pasto"]].flatMap(([k, tipo]) => sz(k).testo.split("\n").map((t, i) => ({ t, i })).filter((x) => x.t.trim() && (tipo === "pasto" || /^\|\s*\d/.test(x.t))).map((x) => {
      const c = x.t.split("|").map((y) => y.trim());
      return Object.assign({ id: tipo[0] + x.i, tipo, testo: x.t }, tipo === "orario" ? { ora: c[1], cosa: c[2] } : {});
    }));
    const vers = () => sz("convocazioni").versione + sz("pasti").versione;
    window.__cloud = Object.assign({}, window.__cloud, { currentId: () => "11111111-1111-1111-1111-111111111111", user: () => ({ id: "u1", email: "x@example.invalid" }),
      scheda: { rpc: (f, a, cb) => setTimeout(() => {
        if (f === "scheda_leggi") return cb({ ok: true, progetto: "PROVA", revisione: F.rev, sezioni: F.sezioni.map((z) => ({ ...z })) }, null);
        if (f === "scheda_aggiorna") { const z = sz(a.p_sezione); F.ops.push(a.p_testo); z.testo = a.p_testo; z.versione++; F.rev++; return cb({ ok: true, versione: z.versione, revisione: F.rev }, null); }
        if (f === "spazio_leggi") return cb(acceso ? { ok: true, versione: vers(), voci: voci() } : { ok: false, errore: "spazio_spento" }, null);
        if (f === "spazio_modifica") {
          const prima = F.rev, toccate = [];
          for (const o of a.p_operazioni) {
            const v = voci().find((x) => x.id === o.id), k = v.tipo === "pasto" ? "pasti" : "convocazioni", z = sz(k), righe = z.testo.split("\n"), i = +o.id.slice(1);
            F.ops.push(o);
            if (o.campi.testo !== undefined) righe[i] = o.campi.testo;
            else if (o.campi.ora) righe[i] = righe[i].replace(/\d{1,2}[:.]\d\d/, o.campi.ora);
            z.testo = righe.join("\n"); z.versione++; F.rev++; toccate.push({ sezione: k, versione: z.versione });
          }
          return cb({ ok: true, revisione: F.rev, revisione_prima: prima, versione: vers(), sezioni: toccate, voci: voci().filter((x) => a.p_operazioni.some((o) => o.id === x.id)) }, null);
        }
        cb(null, "rete");
      }, 20) } });
    state.titolo = "PROVA"; const t = document.getElementById("titolo"); if (t) t.value = "PROVA";
    window.schedaPastigliaAggiorna(); window.schedaApri();
  }, [{ info: "", convocazioni: ORARI, pasti: PASTI, logistica: "Parcheggio: dietro al teatro" }, righeAccese]);
  await p.waitForTimeout(700);
  return { ctx, p };
}
const sezione = (p, k) => p.evaluate((k) => window.__finta.sezioni.find((z) => z.sezione === k).testo, k);
const tocca = async (p, testo, dove = "") => { await p.locator(`#schedaOv ${dove} [data-sc="pp"]`).filter({ hasText: testo }).first().click(); await p.waitForTimeout(300); };
const foto = async (p, nome) => { if (OUT) await p.screenshot({ path: join(OUT, nome + ".png") }); };
const foglio = (p) => p.evaluate(() => { const f = document.querySelector("#schedaOv .pg-foglio"); return f && { ora: f.querySelector('[data-k="ora"]')?.value, campi: [...f.querySelectorAll(".pg-campo > span")].map((x) => x.textContent) }; });
const bottone = async (p, sel) => { await p.locator("#schedaOv .pg-foglio " + sel).first().click(); await p.waitForTimeout(150); };
const chiudi = async (p) => { await bottone(p, ".pg-x"); if (await p.locator('#schedaOv [data-sc="scarta-si"]').count()) await p.click('#schedaOv [data-sc="scarta-si"]'); };
const coperti = (p) => p.evaluate(() => [...document.querySelectorAll("#schedaOv .pg-foglio button, #schedaOv .pg-foglio input, #schedaOv .pg-foglio textarea")].filter((e) => {
  e.scrollIntoView({ block: "nearest" }); const q = e.getBoundingClientRect(), x = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
  return q.width && !(x === e || e.contains(x));
}).map((e) => e.className + " " + e.textContent.slice(0, 20)));

const b = await pw[MOTORE].launch();
for (const [nome, vista] of [["computer", [1440, 800, false]], ["telefono", [390, 844, true]]]) {
  for (const acceso of [true, false]) {
    console.log("— " + MOTORE + " · " + nome + " · orari a righe " + (acceso ? "accesi" : "spenti"));
    const { ctx, p } = await apri(b, vista, acceso);
    const nomeF = nome + (acceso ? "" : "_spenti");
    await tocca(p, "cena");
    await foto(p, nomeF + "_1_cena");
    if (PRIMA) { await ctx.close(); continue; }
    let f = await foglio(p);
    ok(f && f.ora === "19:30" && f.campi.includes("Fino alle") && f.campi.includes("Dove"), "la cena apre il foglio con l'ora: " + JSON.stringify(f));
    ok((await coperti(p)).length === 0, "niente sovrapposizioni: " + JSON.stringify(await coperti(p)));
    await bottone(p, '[data-v="15"][data-sc="pg-quarto"]'); await bottone(p, '[data-v="15"][data-sc="pg-quarto"]');
    ok((await foglio(p)).ora === "20:00", "+15 due volte");
    await foto(p, nomeF + "_2_cena_piu");
    await bottone(p, '[data-sc="pp-salva"]'); await p.waitForTimeout(500);
    ok((await sezione(p, "pasti")) === "cena: 20:00 al foyer\npranzo: in trattoria", "nel testo cambia solo l'ora: " + JSON.stringify(await sezione(p, "pasti")));
    ok((await sezione(p, "convocazioni")) === ORARI, "gli orari non si toccano");
    ok((await p.locator('#schedaOv [data-sc="pp"]').filter({ hasText: "20:00" }).count()) >= 1, "la Giornata mostra 20:00");
    await foto(p, nomeF + "_3_salvata");

    if (!(await p.locator("#schedaOv .pg-v.pasto").count())) { await p.locator("#schedaOv").getByText("Pasti", { exact: true }).first().click(); await p.waitForTimeout(300); }
    {
      await p.locator("#schedaOv .pg-v.pasto").first().click(); await p.waitForTimeout(300);
      ok((await foglio(p))?.ora === "20:00", "dal riquadro Pasti lo stesso foglio");
      ok(/20:00/.test(await p.locator("#schedaOv .pg-v.pasto").first().textContent()), "nel riquadro Pasti si legge l'ora");
      await chiudi(p);
    }

    await p.locator("#schedaOv .pg-v.pasto").filter({ hasText: "pranzo" }).first().click(); await p.waitForTimeout(300);
    ok((await p.locator('#schedaOv [data-sc="pg-piuora"]').count()) === 1, "pasto senza ora: «Aggiungi l'ora»");
    await foto(p, nomeF + "_4_senza_ora");
    await bottone(p, '[data-sc="pg-piuora"]');
    ok((await foglio(p))?.ora === "13:00", "parte dalle 13:00");
    await foto(p, nomeF + "_5_aggiunta");
    await bottone(p, '[data-sc="pp-salva"]'); await p.waitForTimeout(500);
    ok((await sezione(p, "pasti")) === "cena: 20:00 al foyer\npranzo: 13:00, in trattoria", "ora aggiunta: " + JSON.stringify(await sezione(p, "pasti")));

    await tocca(p, "concerto");
    ok((await foglio(p))?.ora === "21:30", "il concerto come prima");
    await foto(p, nomeF + "_6_concerto");
    await chiudi(p);

    const orariPrima = await sezione(p, "convocazioni");
    await p.fill("#schedaOv .pp-riga", "12:00 pranzo pizzeria capriccio"); await p.waitForTimeout(150);
    ok((await p.getAttribute('#schedaOv [data-sc="pp-dest"][data-v="pasti"]', "aria-checked")) === "true", "la riga sotto la Giornata dice che va nei Pasti");
    ok((await p.locator('#schedaOv [data-sc="pp-dest"][data-v="convocazioni"]').count()) === 1, "e con un tocco si lascia negli orari");
    await foto(p, nomeF + "_7_va_nei_pasti");
    await p.click('#schedaOv [data-sc="pp-invia"]'); await p.waitForTimeout(600);
    ok((await sezione(p, "pasti")).includes("pranzo: 12:00, pizzeria capriccio") && (await sezione(p, "convocazioni")) === orariPrima, "salvata nei Pasti, orari intatti");

    ok(p.__err.filter((e) => !/Failed to load resource|ERR_FAILED|net::/.test(e)).length === 0, "nessun errore in pagina: " + p.__err.slice(0, 3).join(" | "));
    await ctx.close();
  }
}
/* Ora dalla Giornata e Pasti a due colonne, nei due versi (#756 con #758) */
const colonne = async (p) => { await p.evaluate(() => window.schedaModifica("pasti")); await p.waitForTimeout(300); return p.evaluate(() => [...document.querySelectorAll("#schedaOv .vc-r")].map((r) => r.querySelector(".vc-v").value + "|" + r.querySelector(".vc-t").value)); };
const salvaColonne = async (p) => { await p.click('#schedaOv [data-sc="salva"]'); await p.waitForTimeout(600); };
for (const [nome, vista] of [["computer", [1440, 800, false]], ["telefono", [390, 844, true]]]) {
  for (const acceso of [true, false]) {
    console.log("— " + MOTORE + " · " + nome + " · due colonne, righe " + (acceso ? "accese" : "spente"));
    let { ctx, p } = await apri(b, vista, acceso);
    await tocca(p, "cena"); await bottone(p, '[data-v="15"][data-sc="pg-quarto"]'); await bottone(p, '[data-sc="pp-salva"]'); await p.waitForTimeout(600);
    let r = await colonne(p);
    ok(r.join(" / ") === "cena|19:45 al foyer / pranzo|in trattoria", "ora cambiata dalla Giornata, le due colonne la mostrano: " + r.join(" / "));
    const prima = await p.evaluate(() => window.__finta.ops.length);
    await salvaColonne(p);
    ok((await p.evaluate(() => window.__finta.ops.length)) === prima && (await sezione(p, "pasti")) === "cena: 19:45 al foyer\npranzo: in trattoria", "salvare le colonne senza toccare non riscrive l'ora vecchia");
    await ctx.close();

    ({ ctx, p } = await apri(b, vista, acceso));
    await colonne(p); await p.locator("#schedaOv .vc-v").first().fill("cena tecnici"); await salvaColonne(p);
    ok((await sezione(p, "pasti")) === "cena tecnici: 19:30 al foyer\npranzo: in trattoria", "Voce corretta: " + JSON.stringify(await sezione(p, "pasti")));
    await tocca(p, "tecnici");
    const f = await foglio(p);
    ok(f && f.ora === "19:30", "dalla Giornata il foglio si riapre con la sua ora: " + JSON.stringify(f));
    await bottone(p, '[data-v="15"][data-sc="pg-quarto"]'); await bottone(p, '[data-sc="pp-salva"]'); await p.waitForTimeout(600);
    ok((await sezione(p, "pasti")) === "cena tecnici: 19:45 al foyer\npranzo: in trattoria", "l'ora cambia e la Voce corretta resta: " + JSON.stringify(await sezione(p, "pasti")));
    ok(p.__err.filter((e) => !/Failed to load resource|ERR_FAILED|net::/.test(e)).length === 0, "nessun errore in pagina: " + p.__err.slice(0, 3).join(" | "));
    await ctx.close();
  }
}
await b.close();
console.log("\n" + MOTORE + ": " + (n - ko) + " ok, " + ko + " KO");
process.exit(ko ? 1 : 0);
