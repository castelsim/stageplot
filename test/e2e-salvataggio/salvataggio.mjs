/* Banco di prova nel browser del SALVATAGGIO (20/12/2026, lotto «salvataggio A1»), FUORI dalla CI come gli altri e2e-*.
   Due schede (o due dispositivi) contro un cloud FINTO condiviso (cloud-finto.mjs): nessuna rete, nessun dato vero.
   Uso:  node test/e2e-salvataggio/salvataggio.mjs [scenario...]      (scenari: linkproduzione linkpannelli a101 a101d a101e a102 a103 a104 conflitto salvaleggero vecchioslot cambiataricarica cambiatavecchioslot toltaricarica … quotaricarica conflittoricarica conflittoaltro conflittoquota linkaltro linkaltroprotegge a105 a105b a106 a107 a108 riprendioffline riprenditolta linklocale dueconflitti stessascheda puntiprotetti a109 a110)
         SP_ROOT=<albero da provare> PW_BROWSER=chromium|webkit  node test/e2e-salvataggio/salvataggio.mjs
   Playwright viene da STAGEPLOT/review (REVIEW_DIR). Esce con codice 1 se un controllo fallisce. */
import { createRequire } from "node:module";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { Db, FINTO_JS, PID } from "./cloud-finto.mjs";
const require = createRequire((process.env.REVIEW_DIR || homedir() + "/COWORK/STAGEPLOT/review") + "/package.json");
const pw = require("playwright");
const ROOT = process.env.SP_ROOT || join(dirname(fileURLToPath(import.meta.url)), "../..");
const T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".txt": "text/plain" };
let n = 0, ko = 0; const ok = (c, m) => { n++; if (!c) ko++; console.log((c ? "  ok  " : "  KO  ") + m); };
const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await pw[process.env.PW_BROWSER || "chromium"].launch();

async function contesto(db) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 800 }, serviceWorkers: "block", locale: "it-IT", timezoneId: "Europe/Rome" });
  await ctx.exposeFunction("__dbRun", (spec, scheda) => db.run(JSON.parse(spec), scheda));
  await ctx.addInitScript(() => { try { if (!localStorage.getItem("__seeded")) { localStorage.setItem("__seeded", "1"); localStorage.setItem("sp_onboarded", "1"); localStorage.setItem("sp_welcome", "1");
    localStorage.setItem("sb-vsodplqkuvnsdiikvmjb-auth-token", JSON.stringify({ access_token: "finto", user: { id: "11111111-1111-4111-8111-111111111111" } })); } } catch (e) {} });
  await ctx.route("**/*", (r) => {
    const u = new URL(r.request().url()); if (u.hostname !== "stageplot.it") return r.abort();
    if (u.pathname === "/vendor/supabase.min.js") return r.fulfill({ status: 200, contentType: "text/javascript", body: FINTO_JS });
    let f = join(ROOT, decodeURIComponent(u.pathname)); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
    if (!existsSync(f)) return r.fulfill({ status: 404, body: "" });
    r.fulfill({ status: 200, contentType: T[extname(f)] || "application/octet-stream", body: readFileSync(f) });
  });
  return ctx;
}
async function scheda(ctx, nome, quanti = 1) {
  const p = await ctx.newPage(); p.__err = [];
  await p.addInitScript((n) => { window.__scheda = n; }, nome);
  p.on("pageerror", (e) => { p.__err.push(e.message); if (process.env.SP_DEBUG) console.log("   [errore " + nome + "]", e.message.slice(0, 200)); });
  if (process.env.SP_DEBUG) p.on("console", (m) => console.log("   [console " + nome + "]", m.text().slice(0, 200)));
  await p.goto("https://stageplot.it/app/?p=" + PID, { waitUntil: "load" });
  await p.waitForFunction(() => window.__cloudAuthResolved === true, null, { timeout: 15000 });
  await p.waitForFunction((q) => typeof state !== "undefined" && state.items && state.items.length >= q, quanti, { timeout: 15000 });
  await dorme(800);
  return p;
}
const aggiungi = (p, k) => p.evaluate((k) => { for (let i = 0; i < k; i++) addItem("wedge", { x: 100 + i * 120, y: 100 }); }, k);
const info = (p) => p.evaluate(() => ({ n: state.items.length, titolo: state.titolo, barra: !!document.getElementById("conflictBar"), chip: (document.getElementById("docState") || {}).textContent || "", invito: window.__invitoAccesso || null,
  tagInvito: (document.getElementById("aiTag") || {}).textContent || "", versioni: (function () { try { return JSON.parse(localStorage.getItem("stageplot_versions") || "[]").map((v) => v.name); } catch (e) { return "err"; } })(), slot: !!localStorage.getItem("stageplot_v1") }));
async function rispondi(p, cosa, attesaMs = 15000) {   /* risponde alla finestra di conferma dell'app: «ok» = Esci comunque, «no» = Resta; ritorna il testo */
  await p.waitForFunction(() => { const m = document.getElementById("confirmModal"); return m && !m.hidden; }, null, { timeout: attesaMs });
  const msg = await p.evaluate(() => document.getElementById("cfmMsg").textContent);
  await p.evaluate((c) => document.getElementById(c === "ok" ? "cfmOk" : "cfmCancel").click(), cosa);
  return msg;
}
const esci = async (p) => {   /* come l'utente: apre il menu dell'account e preme «Esci» */
  await p.evaluate(() => document.getElementById("accountBtn").click());
  await p.waitForSelector("#cloudSignout", { state: "attached", timeout: 8000 });
  await p.evaluate(() => document.getElementById("cloudSignout").click());
};
/* come un utente che preme «Esci comunque» a ogni domanda: ritorna i testi delle domande fatte (vuoto = uscita senza domande) */
async function esciComunque(p, tot = 30000) {
  const msgs = []; await esci(p); const t0 = Date.now();
  while (Date.now() - t0 < tot) {
    if (await p.evaluate(() => window.__invitoAccesso === "uscita")) break;
    const vis = await p.evaluate(() => { const m = document.getElementById("confirmModal"); return m && !m.hidden ? document.getElementById("cfmMsg").textContent : null; });
    if (vis) { msgs.push(vis); await p.evaluate(() => document.getElementById("cfmOk").click()); }
    await dorme(300);
  }
  return msgs;
}
const scenari = {};

/* A1-01 · B (altra scheda) ha modifiche non ancora online; in A si preme «Esci» */
scenari.a101 = async () => {
  console.log("A1-01a: B ha modifiche in sospeso e la rete c'è → l'uscita le mette online prima");
  let db = new Db(); db.seed("Prova", 1); let ctx = await contesto(db);
  let A = await scheda(ctx, "A"), B = await scheda(ctx, "B");
  await aggiungi(B, 2); await dorme(500);
  ok(db.nItems() === 1, "prima dell'uscita il cloud ha ancora 1 elemento (B non ha salvato)");
  const m1 = await esciComunque(A); await dorme(1500);
  const b = await info(B);
  ok(m1.length === 0, "l'uscita non fa domande inutili (domande: " + m1.length + (m1[0] ? " · «" + m1[0].slice(0, 50) + "…»" : "") + ")");
  ok(db.nItems() === 3, "dopo l'uscita il cloud ha i 3 elementi di B (" + db.nItems() + ")");
  ok(b.invito === "uscita", "B mostra l'invito ad accedere"); await ctx.close();

  console.log("A1-01b: B ha modifiche in sospeso e NON riesce a salvare → A chiede conferma; «Esci comunque» → B le conserva in un punto di ripristino e lo dice");
  db = new Db(); db.seed("Prova", 1); ctx = await contesto(db); A = await scheda(ctx, "A"); B = await scheda(ctx, "B");
  await aggiungi(B, 2); db.offline.add("B"); await dorme(500);
  const m2 = await esciComunque(A); await dorme(1500); const msg = m2.join(" | ");
  ok(/un'altra scheda|another tab/i.test(msg), "A avvisa che un'altra scheda ha lavoro non online: «" + msg.slice(0, 70) + "»");
  const b2 = await info(B);
  ok(db.nItems() === 1, "il cloud resta com'era (1)");
  ok(b2.invito === "uscita", "B mostra l'invito");
  ok(Array.isArray(b2.versioni) && b2.versioni.some((v) => /non salvate|not saved/i.test(v)), "B ha un punto di ripristino con le sue modifiche: " + JSON.stringify(b2.versioni));
  const punto = await B.evaluate(() => { try { const v = JSON.parse(localStorage.getItem("stageplot_versions"))[0]; const d = JSON.parse(v.data); const st = d.variants ? d.variants[0].state : d; return st.items.length; } catch (e) { return -1; } });
  ok(punto === 3, "il punto di ripristino contiene i 3 elementi (" + punto + ")");
  ok(/ripristino|restore/i.test(b2.tagInvito) && b2.tagInvito.length > 60, "l'invito lo dice all'utente: «" + b2.tagInvito.slice(0, 90) + "…»"); await ctx.close();

  console.log("A1-01c: B non riesce a salvare, A risponde «Resta» → nessuna uscita, B intatta");
  db = new Db(); db.seed("Prova", 1); ctx = await contesto(db); A = await scheda(ctx, "A"); B = await scheda(ctx, "B");
  await aggiungi(B, 2); db.offline.add("B"); await dorme(500);
  await esci(A); await rispondi(A, "no", 20000); await dorme(1200);
  const a3 = await info(A), b3 = await info(B);
  ok(a3.invito === null && b3.invito === null && b3.n === 3, "né A né B sono uscite, B ha ancora 3 elementi (" + b3.n + ")"); await ctx.close();
};

/* A1-01d · l'altra scheda ha l'editor «Crea elemento» APERTO con lavoro non online: l'uscita NON la azzera (prima: lavoro perso, avviso falso) */
scenari.a101d = async () => {
  console.log("A1-01d: B ha «Crea elemento» aperto e modifiche non online; A esce comunque → B non si azzera e dice di scaricare il file");
  const db = new Db(); db.seed("Prova", 1); const ctx = await contesto(db); const A = await scheda(ctx, "A"), B = await scheda(ctx, "B");
  await aggiungi(B, 2); db.offline.add("B"); await dorme(500);
  const aperto = await B.evaluate(() => !!custEditorApri({ x: 300, y: 300, w: 120, d: 80 }, { includi: true })); ok(aperto, "B: editor «Crea elemento» aperto");
  await B.evaluate(() => { window.__toasts = []; const o = window.__toast; window.__toast = function (m, e) { window.__toasts.push(String(m)); return o && o.apply(this, arguments); }; });
  await esciComunque(A); await dorme(1800);
  const b = await B.evaluate(() => ({ editor: custEditorAttivo(), invito: window.__invitoAccesso || null, toast: window.__toasts.join(" | ") }));
  ok(b.editor === true && b.invito === null, "B non è stata azzerata: editor ancora aperto, nessun invito (editor " + b.editor + ", invito " + b.invito + ")");
  ok(/scarica|download/i.test(b.toast), "B dice di scaricare il file: «" + b.toast.slice(0, 80) + "»");
  await B.evaluate(() => custEditorAnnulla()); await dorme(300);
  ok((await info(B)).n === 3, "chiuso l'editor il progetto con le modifiche è ancora lì (3 elementi)"); await ctx.close();
};

/* A1-01e · il punto di ripristino lasciato da B è dell'account: anonimo e altro account non lo vedono, lo stesso account sì, scade dopo 14 giorni */
scenari.a101e = async () => {
  console.log("A1-01e: privacy del punto di ripristino lasciato dall'uscita");
  const db = new Db(); db.seed("Prova", 1); const ctx = await contesto(db); const A = await scheda(ctx, "A"), B = await scheda(ctx, "B");
  await aggiungi(B, 2); db.offline.add("B"); await dorme(500);
  await esciComunque(A); await dorme(1500);
  const lista = (p) => p.evaluate(() => { const vs = loadVersions(); return { tot: vs.length, visibili: vs.filter(puntoVisibile).length, uid: vs.map((v) => v.uid || null) }; });
  let b = await lista(B);
  ok(b.tot >= 1 && b.uid.every((u) => u === "11111111-1111-4111-8111-111111111111"), "i punti ci sono e tutti legati all'account (anche «Conflitto tra schede»): " + JSON.stringify(b.uid));
  ok(b.visibili === 0, "senza accesso (browser anonimo) nessun punto si vede né si apre (visibili: " + b.visibili + " su " + b.tot + ")");
  const aperto = await B.evaluate(() => { const toccato = state.titolo; const r = restoreVersion(0); return { r, stesso: state.titolo === toccato }; });
  ok(aperto.r === false && aperto.stesso, "«Ripristina» da anonimo è rifiutato e non cambia il documento");
  /* A ha finito: si chiude qui, molto prima del controllo dei 14 giorni. Ancora aperta, o appena chiusa, riscrive l'elenco dei punti dalla propria copia e cancella le date cambiate dal banco */
  await A.close();
  const SESS = JSON.stringify({ access_token: "finto", user: { id: "11111111-1111-4111-8111-111111111111" } });
  const rientra = async (uid) => { await B.evaluate(([k, uid]) => localStorage.setItem(k, JSON.stringify({ access_token: "finto", user: { id: uid } })), ["sb-vsodplqkuvnsdiikvmjb-auth-token", uid || "11111111-1111-4111-8111-111111111111"]); };
  /* ALTRO ACCOUNT: il punto porta un altro uid → al rientro sparisce */
  await B.evaluate(() => { const vs = loadVersions(); vs.forEach((v) => { v.uid = "22222222-2222-4222-8222-222222222222"; }); localStorage.setItem("stageplot_versions", JSON.stringify(vs)); });
  await rientra(); await B.reload({ waitUntil: "load" }); await B.waitForFunction(() => window.__cloudAuthResolved === true, null, { timeout: 15000 }); await dorme(800);
  b = await lista(B); ok(b.tot === 0, "entra un ALTRO account: il punto di ripristino è cancellato dal browser (rimasti: " + b.tot + ")");
  /* STESSO ACCOUNT: un punto nuovo, al rientro c'è e si vede */
  await B.evaluate(() => { saveVersion("Modifiche non salvate", true, "conflitto"); });
  await B.reload({ waitUntil: "load" }); await B.waitForFunction(() => window.__cloudAuthResolved === true, null, { timeout: 15000 }); await dorme(800);
  b = await lista(B); ok(b.tot === 1 && b.visibili === 1, "stesso account: il punto c'è e si vede (" + JSON.stringify(b) + ")");
  ok(await B.evaluate(() => { const r = restoreVersion(0); return r !== false; }), "stesso account: «Ripristina» non è rifiutato");
  /* 14 GIORNI · due punti finti, di 15 e di 13 giorni, con un contenuto loro: quelli veri la B (che ha appena ripristinato) li riscrive con la data di oggi mentre si ricarica.
     La scheda A è già chiusa (sopra). */
  await B.evaluate(() => { const vs = loadVersions(); for (const g of [15, 13]) vs.push({ name: "punto di " + g + " giorni", tipo: "conflitto", uid: "11111111-1111-4111-8111-111111111111", date: Date.now() - g * 86400000, data: JSON.stringify({ finto: g }) }); localStorage.setItem("stageplot_versions", JSON.stringify(vs)); });
  await B.reload({ waitUntil: "load" }); await B.waitForFunction(() => window.__cloudAuthResolved === true, null, { timeout: 15000 });
  await B.waitForFunction(() => !loadVersions().some((v) => v.name === "punto di 15 giorni"), null, { timeout: 15000 }).catch(() => {});
  const resti = await B.evaluate(() => loadVersions().map((v) => v.name).filter((x) => /^punto di 1[35] giorni$/.test(x)));
  ok(resti.join() === "punto di 13 giorni", "dopo 14 giorni i punti «conflitto» dell'account spariscono, quelli di 13 restano (rimasti: " + resti.join("; ") + ")"); await ctx.close();
};

/* A1-02 · risposta del salvataggio persa (una scheda sola) */
scenari.a102 = async () => {
  console.log("A1-02: il salvataggio arriva al cloud ma la risposta si perde → nessun falso conflitto");
  const db = new Db(); db.seed("Prova", 1); const ctx = await contesto(db); const A = await scheda(ctx, "A");
  await aggiungi(A, 1); db.dropNextUpdate = true;
  await A.evaluate(() => new Promise((r) => flushCloudAutosave(() => r())));   /* 1° tentativo: scritto, risposta persa */
  await dorme(500); await A.evaluate(() => cloudAutosaveNow()); await dorme(1500);   /* 2° tentativo (il retry) */
  if (process.env.SP_DUMP) { const d = await A.evaluate(() => [window.__dbgLocal, window.__dbgRemote]); console.log("LOCAL ", d[0]); console.log("REMOTE", d[1]); }
  const a = await info(A);
  ok(db.nItems() === 2, "il cloud ha i 2 elementi (" + db.nItems() + ")");
  ok(!a.barra, "nessuna barra «modificato altrove»");
  ok(!/altrove|altra scheda|ricarica/i.test(a.chip), "la pastiglia non parla di conflitto: «" + a.chip.trim() + "»");
  await A.reload({ waitUntil: "load" }); await A.waitForFunction(() => window.__cloudAuthResolved === true); await dorme(2500);
  const a2 = await info(A);
  ok(!a2.barra && a2.n === 2, "anche dopo la ricarica nessun conflitto e 2 elementi (" + a2.n + ")"); await ctx.close();
};

scenari.a102b = async () => {
  console.log("A1-02b: risposta persa e la scheda viene ricaricata prima del secondo tentativo → al riavvio nessun falso conflitto");
  const db = new Db(); db.seed("Prova", 1); const ctx = await contesto(db); const A = await scheda(ctx, "A");
  await aggiungi(A, 1); db.dropNextUpdate = true;
  await A.evaluate(() => new Promise((r) => flushCloudAutosave(() => r()))); await dorme(300);
  await A.reload({ waitUntil: "load" }); await A.waitForFunction(() => window.__cloudAuthResolved === true); await dorme(3000);
  const a = await info(A);
  ok(db.nItems() === 2, "il cloud ha i 2 elementi"); ok(!a.barra && a.n === 2, "nessuna barra di conflitto, 2 elementi (" + a.n + ")");
  ok(!/altrove|altra scheda|ricarica/i.test(a.chip), "la pastiglia non parla di conflitto: «" + a.chip.trim() + "»"); await ctx.close();
};

/* A1-03 · titolo/lucchetto/Cestino cambiati da un altro dispositivo */
scenari.a103 = async () => {
  console.log("A1-03a: rinomina + Cestino/ripristino dal telefono, il PC ha modifiche non salvate → si salva senza conflitto e la rinomina resta");
  let db = new Db(); db.seed("Prova", 1); let ctx = await contesto(db); let A = await scheda(ctx, "A");
  await aggiungi(A, 1);   /* modifica locale, non ancora online */
  db.esterno({ title: "Titolo dal telefono" }); db.esterno({ deleted_at: "2026-12-20T11:00:00Z" }); db.esterno({ deleted_at: null });
  await A.evaluate(() => new Promise((r) => flushCloudAutosave(() => r()))); await dorme(1200);
  let a = await info(A);
  ok(db.nItems() === 2, "il cloud ha il lavoro del PC (2 elementi: " + db.nItems() + ")");
  ok(!a.barra, "nessuna barra di conflitto");
  ok(db.riga().title === "Titolo dal telefono", "la rinomina del telefono non è stata cancellata: «" + db.riga().title + "»");
  ok(a.titolo === "Titolo dal telefono", "il PC mostra il nuovo titolo: «" + a.titolo + "»"); await ctx.close();

  console.log("A1-03d: come 03a ma la scheda viene ricaricata prima (il contenuto online noto si rilegge dal cloud alla ricarica)");
  db = new Db(); db.seed("Prova", 1); ctx = await contesto(db); A = await scheda(ctx, "A");
  await aggiungi(A, 1); await A.evaluate(() => { save(); }); await dorme(300);
  await A.reload({ waitUntil: "load" }); await A.waitForFunction(() => window.__cloudAuthResolved === true); await dorme(2500);
  db.esterno({ title: "Titolo dal telefono" });
  await A.evaluate(() => { addItem("wedge", { x: 400, y: 100 }); }); await A.evaluate(() => new Promise((r) => flushCloudAutosave(() => r()))); await dorme(1500); a = await info(A);
  ok(!a.barra, "nessuna barra di conflitto"); ok(db.nItems() === 3 && db.riga().title === "Titolo dal telefono", "il cloud ha 3 elementi e il titolo del telefono (" + db.nItems() + ", «" + db.riga().title + "»)"); await ctx.close();

  console.log("A1-03b: lucchetto acceso dal telefono → resta conflitto (non si riscrive un progetto bloccato)");
  db = new Db(); db.seed("Prova", 1); ctx = await contesto(db); A = await scheda(ctx, "A");
  await aggiungi(A, 1); db.esterno({ is_locked: true });
  await A.evaluate(() => new Promise((r) => flushCloudAutosave(() => r()))); await dorme(1200); a = await info(A);
  ok(a.barra, "barra di conflitto presente"); ok(db.nItems() === 1, "il cloud non è stato toccato"); await ctx.close();

  console.log("A1-03c: titolo cambiato sia sul PC sia sul telefono → conflitto vero");
  db = new Db(); db.seed("Prova", 1); ctx = await contesto(db); A = await scheda(ctx, "A");
  await A.evaluate(() => { state.titolo = "Titolo dal PC"; save(); }); db.esterno({ title: "Titolo dal telefono" });
  await A.evaluate(() => new Promise((r) => flushCloudAutosave(() => r()))); await dorme(1200); a = await info(A);
  ok(a.barra, "barra di conflitto presente"); ok(db.riga().title === "Titolo dal telefono", "il titolo del telefono non è stato sovrascritto"); await ctx.close();
};

/* conflitto vero: il contenuto cambia da un altro dispositivo — il controllo di versione deve continuare a funzionare */
scenari.conflitto = async () => {
  console.log("Conflitto vero: un altro dispositivo cambia il CONTENUTO → barra di conflitto, nessuna sovrascrittura");
  const db = new Db(); db.seed("Prova", 1); const ctx = await contesto(db); const A = await scheda(ctx, "A");
  await aggiungi(A, 1); db.contenutoEsterno((st) => st.items.push({ id: "z9", type: "cantante", x: 500, y: 500, rot: 0, label: "Altrove" }));
  await A.evaluate(() => new Promise((r) => flushCloudAutosave(() => r()))); await dorme(1200); const a = await info(A);
  ok(a.barra, "barra di conflitto presente"); ok(db.nItems() === 2 && db.riga().data.variants[0].state.items.some((i) => i.id === "z9"), "il cloud conserva il lavoro dell'altro dispositivo");
  ok(/Modificato altrove|Changed elsewhere/.test(a.chip) && !/ricarica/i.test(a.chip), "A1-11: la pastiglia dice cosa fare davvero: «" + a.chip.trim() + "»");
  await ctx.close();
};

/* A1-04 · dopo «Carica la versione più recente» le modifiche scartate stanno in un punto di ripristino: dirlo, e non cancellarlo in silenzio */
scenari.a104 = async () => {
  console.log("A1-04: «Carica la versione più recente» nomina il punto di ripristino; «Esci» avvisa prima di cancellarlo");
  const db = new Db(); db.seed("Prova", 1); const ctx = await contesto(db); const A = await scheda(ctx, "A");
  await aggiungi(A, 2); db.contenutoEsterno((st) => st.items.push({ id: "z9", type: "cantante", x: 500, y: 500, rot: 0, label: "Altrove" }));
  await A.evaluate(() => new Promise((r) => flushCloudAutosave(() => r()))); await dorme(1000);
  await A.evaluate(() => document.getElementById("cbLoad").click()); await dorme(1500);
  const toast = await A.evaluate(() => (document.getElementById("cloudToast") || {}).textContent || "");
  ok(/ripristino|restore/i.test(toast), "il messaggio dice dove sono finite le modifiche: «" + toast.slice(0, 110) + "»");
  const a = await info(A); ok(a.versioni.length >= 1 && a.n === 2, "punto di ripristino presente, ora online c'è la versione dell'altro dispositivo (" + a.n + " elementi)");
  await esci(A); const msg = await rispondi(A, "no", 8000);
  ok(/ripristin|restore/i.test(msg) && /cancell|delet/i.test(msg), "«Esci» avvisa che i punti con modifiche mai online vengono cancellati: " + msg.slice(0, 80));
  await dorme(500); ok((await info(A)).invito === null, "con «Resta» non si esce e i punti restano");
  await esci(A); await rispondi(A, "ok", 8000); await A.waitForFunction(() => window.__invitoAccesso === "uscita", null, { timeout: 15000 });
  ok(true, "con «Esci comunque» si esce"); await ctx.close();
};

/* SALVA LEGGERO (22/12/2026): un progetto con planimetria grande non deve rimandarla a ogni salvataggio, nemmeno il primo dopo un ricaricamento,
   e la risposta del salvataggio porta solo `id, updated_at` (prima: la riga intera, planimetria compresa → timeout di 8 s sul progetto da 10 MB). */
scenari.salvaleggero = async () => {
  console.log("SALVA-LEGGERO: planimetria grande nel cloud; ricarico l'app; modifico e salvo → il PATCH non porta venue_image e chiede solo id e updated_at");
  const db = new Db(); const r0 = db.seed("Prova", 1);
  const png1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
  const PNG = "data:image/png;base64," + Buffer.concat([png1, Buffer.alloc(450000, 7)]).toString("base64");   /* PNG valido + coda: ~600 KB di testo */
  r0.venue_image = JSON.stringify({ _venueDoc: 1, active: "v1", images: { v1: { name: "pianta", _dataUrl: PNG, _imgW: 1, _imgH: 1 } } });
  const ctx = await contesto(db); const A = await scheda(ctx, "A");
  const conImg = await A.evaluate(() => !!venueImageBundleSig()); ok(conImg, "la planimetria del cloud è caricata nell'editor");
  const salva = async (k) => { db.log.length = 0; await A.evaluate((k) => { addItem("wedge", { x: 100 + k * 130, y: 150 }); }, k); await A.evaluate(() => new Promise((r) => flushCloudAutosave(() => r()))); await dorme(1200); return db.log.filter((l) => l.op === "update"); };
  let up = await salva(1);
  ok(up.length >= 1 && up.every((l) => !l.chiavi.includes("venue_image")), "salvataggio normale: il corpo non contiene venue_image (" + JSON.stringify(up.map((l) => l.chiavi)) + ")");
  ok(up.length >= 1 && up.every((l) => l.cols === "id,updated_at"), "la risposta chiede solo id,updated_at (" + JSON.stringify(up.map((l) => l.cols)) + ")");
  /* ricaricamento da zero con una modifica non ancora salvata: è il caso che prima rimandava i 9 MB */
  await A.evaluate(() => { addItem("wedge", { x: 700, y: 200 }); }); await dorme(100);
  db.log.length = 0; await A.goto("https://stageplot.it/app/", { waitUntil: "load" });
  await A.waitForFunction(() => window.__cloudAuthResolved === true, null, { timeout: 15000 }); await dorme(3500);
  up = db.log.filter((l) => l.op === "update");
  const dopo = await A.evaluate(() => !!venueImageBundleSig());
  ok(dopo, "dopo il ricaricamento la planimetria c'è ancora");
  ok(up.length >= 1, "dopo il ricaricamento la modifica non salvata va online (" + up.length + " update)");
  ok(up.every((l) => !l.chiavi.includes("venue_image")), "il primo salvataggio dopo il ricaricamento NON rimanda la planimetria (" + JSON.stringify(up.map((l) => l.chiavi)) + ")");
  ok(typeof db.riga().venue_image === "string" && db.riga().venue_image.length > 600000, "la planimetria nel cloud è intatta (mai azzerata)");
  /* se la planimetria cambia davvero, invece, va scritta */
  db.log.length = 0;
  await A.evaluate((png) => { state.venue = Object.assign({}, state.venue, { _dataUrl: png, _imgW: 1, _imgH: 1, name: "nuova" }); if (typeof save === "function") save(); }, "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==");
  await A.evaluate(() => new Promise((r) => flushCloudAutosave(() => r()))); await dorme(1500);
  up = db.log.filter((l) => l.op === "update");
  ok(up.some((l) => l.chiavi.includes("venue_image")), "se la planimetria cambia davvero, il salvataggio la scrive (" + JSON.stringify(up.map((l) => l.chiavi)) + ")");
  await ctx.close();
};

/* RILETTURA PR 368 (22/12/2026): R368-a slot scritto dal codice di prima (senza cloudImgSig) + modifica in sospeso; R368-b planimetria cambiata e ricaricamento;
   R368-c planimetria tolta e ricaricamento. R368-b/c proteggono i dati: la firma seminata non deve mai nascondere un cambio vero. */
const PNG1B = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
function grande(db) { const r0 = db.seed("Prova", 1);
  const png1 = Buffer.from(PNG1B.split(",")[1], "base64");
  const PNG = "data:image/png;base64," + Buffer.concat([png1, Buffer.alloc(450000, 7)]).toString("base64");
  r0.venue_image = JSON.stringify({ _venueDoc: 1, active: "v1", images: { v1: { name: "pianta", _dataUrl: PNG, _imgW: 1, _imgH: 1 } } }); return r0; }
async function ricarica(A, db) { db.log.length = 0; await A.goto("https://stageplot.it/app/", { waitUntil: "load" });
  await A.waitForFunction(() => window.__cloudAuthResolved === true, null, { timeout: 15000 }); await dorme(3500); return db.log.filter((l) => l.op === "update"); }
/* «online com'era quando è nato il punto»: un punto superato (dal 25/12) non si propone, giustamente. Agli scenari che provano la meccanica di «Riprendi»
   si allinea la revisione dei punti a quella di adesso del loro progetto. */
/* Si esce prima dalla pagina (è lì che nasce il punto d'uscita) su un documento della stessa origine, poi si ritoccano i punti. */
const onlineInvariato = async (db, p) => { await p.goto("https://stageplot.it/i18n/it.json"); await dorme(300); await allineaPunti(db, p); };
const allineaPunti = (db, p) => p.evaluate((revs) => { const v = JSON.parse(localStorage.getItem("stageplot_versions") || "[]"); v.forEach((x) => { if (x.rev && revs[x.cloudId]) x.rev = revs[x.cloudId]; }); localStorage.setItem("stageplot_versions", JSON.stringify(v)); },
  Object.fromEntries(db.rows.map((r) => [r.id, r.updated_at])));
const salvaOra = (A) => A.evaluate(() => new Promise((r) => flushCloudAutosave(() => r())));
scenari.vecchioslot = async () => {
  console.log("R368-a: slot scritto dal codice di prima (senza cloudImgSig) + modifica in sospeso → ricarico");
  const db = new Db(); grande(db); const ctx = await contesto(db); const A = await scheda(ctx, "A");
  await A.evaluate(() => { addItem("wedge", { x: 300, y: 150 }); }); await salvaOra(A); await dorme(800);
  await A.evaluate(() => { addItem("wedge", { x: 700, y: 200 }); }); await dorme(100);
  const tolta = await A.evaluate(() => { const s = JSON.parse(localStorage.getItem(LS_KEY)); const c = s._local.cloudImgSig; delete s._local.cloudImgSig; localStorage.setItem(LS_KEY, JSON.stringify(s)); return { c: typeof c, pend: s._local.cloudPending }; });
  ok(tolta.c === "string", "R368-a: lo slot aveva la firma e ora gliela tolgo (come uno slot del codice vecchio)");
  const up = await ricarica(A, db);
  ok(up.length >= 1 && up.every((l) => !l.chiavi.includes("venue_image")), "R368-a: slot vecchio + modifica in sospeso: il primo PATCH NON porta la planimetria (" + JSON.stringify(up.map((l) => l.chiavi)) + ")");
  ok(typeof db.riga().venue_image === "string" && db.riga().venue_image.length > 600000, "R368-a: planimetria nel cloud intatta");
  await ctx.close();
};
scenari.cambiataricarica = async () => {
  console.log("R368-b: planimetria CAMBIATA e ricaricamento prima che il salvataggio parta → deve arrivare nel cloud");
  const db = new Db(); grande(db); const ctx = await contesto(db); const A = await scheda(ctx, "A");
  await A.evaluate(() => { addItem("wedge", { x: 300, y: 150 }); }); await salvaOra(A); await dorme(800);
  await A.evaluate((png) => { state.venue = Object.assign({}, state.venue, { _dataUrl: png, _imgW: 1, _imgH: 1, name: "nuova" }); save(); }, PNG1B); await dorme(100);
  const up = await ricarica(A, db);
  ok(up.some((l) => l.chiavi.includes("venue_image")), "R368-b: dopo il ricaricamento la planimetria cambiata viene scritta");
  ok(typeof db.riga().venue_image === "string" && db.riga().venue_image.indexOf("nuova") >= 0 && db.riga().venue_image.length < 10000, "R368-b: nel cloud c'è la planimetria nuova");
  await ctx.close();
};
scenari.cambiatavecchioslot = async () => {
  console.log("R368-d: slot SENZA cloudImgSig (codice di prima) + planimetria cambiata + ricaricamento → la nuova va nel cloud");
  const db = new Db(); grande(db); const ctx = await contesto(db); const A = await scheda(ctx, "A");
  await A.evaluate(() => { addItem("wedge", { x: 300, y: 150 }); }); await salvaOra(A); await dorme(800);
  await A.evaluate((png) => { state.venue = Object.assign({}, state.venue, { _dataUrl: png, _imgW: 1, _imgH: 1, name: "nuova" }); save(); }, PNG1B); await dorme(100);
  await A.evaluate(() => { const s = JSON.parse(localStorage.getItem(LS_KEY)); delete s._local.cloudImgSig; localStorage.setItem(LS_KEY, JSON.stringify(s)); });
  const up = await ricarica(A, db);
  ok(up.some((l) => l.chiavi.includes("venue_image")), "R368-d: planimetria cambiata con slot vecchio: viene scritta");
  ok(typeof db.riga().venue_image === "string" && db.riga().venue_image.indexOf("nuova") >= 0 && db.riga().venue_image.length < 10000, "R368-d: nel cloud c'è la planimetria nuova");
  await ctx.close();
};
scenari.toltaricarica = async () => {
  console.log("R368-c: planimetria TOLTA e ricaricamento prima che il salvataggio parta → il cloud la toglie (scelta vera dell'utente)");
  const db = new Db(); grande(db); const ctx = await contesto(db); const A = await scheda(ctx, "A");
  await A.evaluate(() => { addItem("wedge", { x: 300, y: 150 }); }); await salvaOra(A); await dorme(800);
  await A.evaluate(() => { state.venue = null; clearVenueImg(); save(); }); await dorme(100);
  await ricarica(A, db);
  const loc = await A.evaluate(() => !!venueImageBundleSig());
  ok(!loc && db.riga().venue_image == null, "R368-c: tolta in locale e nel cloud");
  await ctx.close();
};

/* CESTINO NON RINASCE (21/12/2026): un progetto spostato nel Cestino da un'altra scheda (o dal server, es. progetto creato dall'MCP)
   non deve rinascere come progetto NUOVO quando l'app si riapre da zero con la copia locale dell'ultimo documento. */
scenari.cestino = async () => {
  const nRighe = (db) => db.rows.length;
  const apriDaZero = async (A) => { await A.goto("https://stageplot.it/app/", { waitUntil: "load" }); await A.waitForFunction(() => window.__cloudAuthResolved === true, null, { timeout: 15000 }); await dorme(2500); };
  const tocca = async (A) => { await A.evaluate(() => { addItem("wedge", { x: 400, y: 100 }); }); await A.evaluate(() => new Promise((r) => flushCloudAutosave(() => r()))); await dorme(1500); };

  console.log("CESTINO-a: aperto in A, cestinato da fuori mentre A è aperta → A si stacca; riapertura da zero + modifica: nessuna riga nuova");
  let db = new Db(); db.seed("Prova", 2); let ctx = await contesto(db); let A = await scheda(ctx, "A", 2);
  db.esterno({ deleted_at: "2026-12-21T20:51:00Z" });
  await tocca(A);
  ok(nRighe(db) === 1, "dopo il Cestino da fuori, A non crea righe (" + nRighe(db) + ")");
  ok(await A.evaluate(() => !!document.getElementById("cestinoBar")), "A mostra la barra «nel Cestino»");
  await apriDaZero(A);
  ok(await A.evaluate(() => !!document.getElementById("cestinoBar")), "riapertura da zero: la barra «nel Cestino» c'è ancora");
  await tocca(A);
  ok(nRighe(db) === 1, "riapertura da zero + modifica: il cloud resta con 1 sola riga, nessun progetto nato dal Cestino (" + nRighe(db) + ")");
  await A.evaluate(() => { save(); }); await dorme(11000);
  ok(nRighe(db) === 1, "nemmeno l'autosave a 10 s crea righe (" + nRighe(db) + ")");
  await ctx.close();

  console.log("CESTINO-b: A chiusa, il progetto va nel Cestino (come l'MCP/altro dispositivo); riapertura da zero due volte → nessuna riga nuova");
  db = new Db(); db.seed("Prova", 2); ctx = await contesto(db); A = await scheda(ctx, "A", 2);
  await A.evaluate(() => { save(); }); await dorme(500);
  db.esterno({ deleted_at: "2026-12-21T20:51:00Z" });
  await apriDaZero(A); await tocca(A);
  ok(nRighe(db) === 1, "prima riapertura: nessuna riga nuova (" + nRighe(db) + ")");
  await apriDaZero(A); await tocca(A);
  ok(nRighe(db) === 1, "seconda riapertura: nessuna riga nuova (" + nRighe(db) + ")");
  await ctx.close();

  console.log("CESTINO-c: «Inizia un progetto nuovo» apre un palco vuoto: nessuna copia del cestinato, la modifica rimasta qui è in un punto di ripristino");
  db = new Db(); db.seed("Prova", 2); ctx = await contesto(db); A = await scheda(ctx, "A", 2);
  db.esterno({ deleted_at: "2026-12-21T20:51:00Z" }); await tocca(A);
  await apriDaZero(A);
  await A.evaluate(() => document.getElementById("cbcNuovo").click()); await dorme(600);
  ok(await A.evaluate(() => !document.getElementById("confirmModal").hidden), "con una modifica non salvata «Crea nuovo» chiede prima");
  await A.evaluate(() => document.getElementById("cfmOk").click()); await dorme(2500);
  const c = await A.evaluate(() => ({ n: state.items.length, punti: JSON.parse(localStorage.getItem("stageplot_versions") || "[]").map((v) => [v.tipo || "", v.name]) }));
  ok(c.n === 0, "il palco è vuoto (" + c.n + " elementi)");
  ok(nRighe(db) === 1, "nessuna riga nuova: il cestinato resta l'unico (" + nRighe(db) + ")");
  ok(c.punti.some((v) => v[0] === "conflitto" && /^Prima di nuovo progetto/.test(v[1])), "punto di ripristino della modifica rimasta qui: " + JSON.stringify(c.punti).slice(0, 120));
  await apriDaZero(A);
  ok(nRighe(db) === 1 && !(await A.evaluate(() => !!document.getElementById("cestinoBar"))), "dopo la scelta, riaprire non ricrea e la barra non c'è più (" + nRighe(db) + ")");
  await tocca(A);
  ok(nRighe(db) === 2 && db.rows[1].data.variants[0].state.items.length === 1, "disegnando sul palco vuoto nasce il progetto nuovo, con quel solo elemento (" + nRighe(db) + ")");
  await ctx.close();

  /* C1 (rilettura Opus 21/12): il progetto è stato ripristinato altrove (altro dispositivo o elenco «Progetti») mentre il documento locale era staccato */
  console.log("CESTINO-d: ripristinato altrove, riapertura da zero → niente barra falsa, nessuna riga nuova, il progetto si riapre, modifiche locali in un punto di recupero");
  db = new Db(); db.seed("Prova", 2); ctx = await contesto(db); A = await scheda(ctx, "A", 2);
  db.esterno({ deleted_at: "2026-12-21T20:51:00Z" }); await tocca(A);   /* A: 3 elementi locali, cloud: 2 */
  ok(await A.evaluate(() => !!document.getElementById("cestinoBar")), "prima del ripristino la barra «nel Cestino» c'è");
  db.esterno({ deleted_at: null });
  await A.goto("https://stageplot.it/app/", { waitUntil: "load" });
  await A.waitForFunction(() => window.__cloudAuthResolved === true, null, { timeout: 15000 });
  /* l'apertura del progetto vero può chiedere conferma (documento con modifiche): si risponde «Apri» come l'utente */
  try { await rispondi(A, "ok", 6000); } catch (e) {}
  await dorme(2500);
  const d = await A.evaluate(() => ({ barra: !!document.getElementById("cestinoBar"), n: state.items.length, versioni: (function () { try { return JSON.parse(localStorage.getItem("stageplot_versions") || "[]").map((v) => v.name); } catch (e) { return []; } })(), marc: (function () { try { return !!JSON.parse(localStorage.getItem("stageplot_v1") || "{}")._local.cestinoId; } catch (e) { return "err"; } })() }));
  ok(!d.barra, "nessuna barra «nel Cestino» falsa");
  ok(nRighe(db) === 1, "nessuna riga nuova (" + nRighe(db) + ")");
  ok(d.n === 2, "il progetto ripristinato si è riaperto (2 elementi dal cloud, " + d.n + ")");
  ok(d.versioni.some((v) => /Prima del ripristino dal Cestino|Prima di aprire/i.test(v)), "le modifiche locali stanno in un punto di recupero: " + JSON.stringify(d.versioni).slice(0, 100));
  ok(d.marc === false, "il marcatore nel documento locale è caduto");
  await tocca(A);
  ok(nRighe(db) === 1 && db.nItems() === 3, "una modifica successiva aggiorna il progetto vero, non ne crea uno nuovo (righe " + nRighe(db) + ", elementi " + db.nItems() + ")");
  await ctx.close();

  /* C3: «eliminato per sempre» è l'unica uscita automatica dal blocco */
  console.log("CESTINO-e: eliminato per sempre mentre il documento era staccato → riapertura da zero: niente barra, marcatore tolto, la modifica successiva crea 1 riga");
  db = new Db(); db.seed("Prova", 2); ctx = await contesto(db); A = await scheda(ctx, "A", 2);
  db.esterno({ deleted_at: "2026-12-21T20:51:00Z" }); await tocca(A);
  ok(await A.evaluate(() => !!document.getElementById("cestinoBar")), "prima la barra c'è");
  db.rows = [];   /* retention-purge o «Elimina per sempre»: la riga non esiste più */
  await apriDaZero(A);
  const e = await A.evaluate(() => ({ barra: !!document.getElementById("cestinoBar"), marc: (function () { try { return !!JSON.parse(localStorage.getItem("stageplot_v1") || "{}")._local.cestinoId; } catch (e) { return "err"; } })() }));
  ok(!e.barra && e.marc === false, "barra assente e marcatore tolto (" + JSON.stringify(e) + ")");
  ok(nRighe(db) === 0, "la riapertura da sola non crea righe (" + nRighe(db) + ")");
  await tocca(A);
  ok(nRighe(db) === 1, "la modifica successiva crea 1 progetto nuovo (" + nRighe(db) + ")");
  await ctx.close();

  /* SOVRAPPOSIZIONE (simulatore iOS 22/12): la barra stava sopra «I tuoi progetti» aperta e ne copriva i bottoni */
  console.log("CESTINO-f: «I tuoi progetti» aperta quando compare la barra → lista chiusa (o nessun pulsante coperto) e barra dentro i bordi a 402 e 320 px");
  db = new Db(); db.seed("Prova", 2); ctx = await contesto(db); A = await scheda(ctx, "A", 2);
  await A.setViewportSize({ width: 402, height: 714 });   /* come l'iPhone 17 del simulatore */
  await A.evaluate(() => document.getElementById("bCloud").click());
  await A.waitForFunction(() => { const m = document.getElementById("cloudModal"); return m && getComputedStyle(m).display !== "none" && document.querySelector("#cloudBody .cloudRiga"); }, null, { timeout: 8000 });
  ok(await A.evaluate(() => getComputedStyle(document.getElementById("cloudModal")).display !== "none"), "prima la lista è aperta");
  /* come l'utente: dal menu «⋯» della riga del progetto aperto → cestino → «Sposta nel Cestino» */
  await A.evaluate(() => { const r = document.querySelector("#cloudBody .cloudRiga"); r.querySelector(".cloudMore").click(); });
  await dorme(300); await A.evaluate(() => document.querySelector("#cloudBody .cloudRiga .cloudDel").click());
  await A.waitForFunction(() => { const m = document.getElementById("confirmModal"); return m && !m.hidden; }, null, { timeout: 8000 }); await dorme(1200);
  await A.evaluate(() => document.getElementById("cfmOk").click());
  await A.waitForFunction(() => !!document.getElementById("cestinoBar"), null, { timeout: 8000 }); await dorme(800);
  const f = await A.evaluate(() => {
    const bar = document.getElementById("cestinoBar"), m = document.getElementById("cloudModal");
    const aperta = !!m && getComputedStyle(m).display !== "none";
    const coperti = []; if (aperta) document.querySelectorAll("#cloudModal button, #cloudModal input").forEach((e) => { const r = e.getBoundingClientRect(); if (!r.width || !r.height || r.bottom < 0 || r.top > innerHeight) return;
      const t = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2))); if (t && bar && bar.contains(t)) coperti.push(e.id || e.className); });
    const b = bar && bar.getBoundingClientRect();
    if (aperta && b) { const pn = m.firstElementChild.getBoundingClientRect(); if (b.left < pn.right && b.right > pn.left && b.top < pn.bottom && b.bottom > pn.top) coperti.push("pannello della lista"); }   /* la barra non deve stare sopra la finestra aperta */
    return { barra: !!bar, aperta, coperti, dentro: !!b && b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight };
  });
  ok(f.barra, "la barra «nel Cestino» compare");
  ok(!f.aperta || f.coperti.length === 0, "lista chiusa oppure nessun pulsante della lista coperto dalla barra (" + JSON.stringify(f) + ")");
  ok(f.dentro, "la barra sta dentro i bordi a 402×714 (" + JSON.stringify(f) + ")");
  /* «Altro progetto»: la lista si apre senza la barra sopra; chiusa senza scegliere, la barra torna; nessuna riga nuova */
  const righe = db.rows.length, mostra = () => A.evaluate(() => { const b = document.getElementById("cestinoBar"), m = document.getElementById("cloudModal"); return [getComputedStyle(b).display !== "none", getComputedStyle(m).display !== "none"]; });
  await A.evaluate(() => { const m = document.getElementById("cloudModal"); if (getComputedStyle(m).display !== "none") document.getElementById("cloudClose").click(); }); await dorme(300);
  await A.evaluate(() => document.getElementById("cbcAltro").click()); await dorme(900);
  const su = await mostra(); ok(su[0] === false && su[1] === true, "«Altro progetto» apre la lista e nasconde la barra (" + su + ")");
  await A.evaluate(() => document.getElementById("cloudClose").click()); await dorme(500);
  const giu = await mostra(); ok(giu[0] === true && giu[1] === false && db.rows.length === righe, "lista chiusa senza scegliere: torna la barra, nessuna riga nuova (" + giu + ")");
  await A.setViewportSize({ width: 320, height: 560 }); await dorme(600);
  const piccolo = await A.evaluate(() => { const b = document.getElementById("cestinoBar").getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), b: Math.round(b.bottom), w: innerWidth, h: innerHeight }; });
  ok(piccolo.l >= 0 && piccolo.r <= piccolo.w && piccolo.t >= 0 && piccolo.b <= piccolo.h, "la barra sta dentro i bordi anche a 320×560 (" + JSON.stringify(piccolo) + ")");
  await ctx.close();
};

/* RILETTURA #369 (22/12/2026) · caso reale: planimetria oltre la quota del browser + scritture cloud che falliscono + ricaricamento.
   Prima lo slot non si scriveva mai (documento e planimetria atomici) e conservava il progetto aperto PRIMA: il ricaricamento riapriva quello. */
const PID2 = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
function secondo(db) { const y = JSON.parse(JSON.stringify(db.rows[0])); y.id = PID2; y.title = "Altro"; y.venue_image = null; y.data.variants[0].state.titolo = "Altro";
  y.data.variants[0].state.items = [{ id: "s1", type: "cantante", x: 200, y: 200, rot: 0, label: "A1" }, { id: "s2", type: "cantante", x: 400, y: 200, rot: 0, label: "A2" }]; y.updated_at = db.now(); db.rows.push(y); }
scenari.quotaricarica = async () => {
  console.log("R369-quota: aperto prima un altro progetto, poi quello con planimetria oltre quota; cloud giù; modifiche; ricarico con la rete tornata");
  const db = new Db(); const r0 = db.seed("Prova", 1);
  r0.venue_image = JSON.stringify({ _venueDoc: 1, active: "v1", images: { v1: { name: "pianta", _dataUrl: "data:image/png;base64," + Buffer.concat([Buffer.from(PNG1B.split(",")[1], "base64"), Buffer.alloc(4500000, 7)]).toString("base64"), _imgW: 1, _imgH: 1 } } });
  secondo(db); const ctx = await contesto(db);
  const A = await ctx.newPage(); await A.addInitScript(() => { window.__scheda = "A"; });
  await A.goto("https://stageplot.it/app/?p=" + PID2, { waitUntil: "load" }); await A.waitForFunction(() => window.__cloudAuthResolved === true, null, { timeout: 15000 }); await dorme(1500);
  await A.evaluate((id) => { window.__cloud.open(id); }, PID); await dorme(1500);
  await A.evaluate(() => { const m = document.getElementById("confirmModal"); if (m && !m.hidden) document.getElementById("cfmOk").click(); }); await dorme(3000);
  ok(await A.evaluate(() => state.titolo === "Prova" && !!venueImageBundleSig()), "aperto il progetto con la planimetria grande");
  db.offline.add("A"); await A.evaluate(() => { for (let i = 0; i < 3; i++) addItem("wedge", { x: 100 + i * 120, y: 100 }); }); await dorme(1500);
  ok(await A.evaluate(() => !uscitaDaChiedere()), "niente «Leave site?»: il lavoro è nello slot");
  db.offline.delete("A"); const up = await ricarica(A, db); await dorme(1500);
  const a = await A.evaluate(() => ({ t: state.titolo, n: state.items.length, cid: window.__cloud.currentId(), img: !!venueImageBundleSig() }));
  ok(a.t === "Prova" && a.n === 4 && a.cid === PID, "dopo il ricaricamento c'è il progetto giusto con il lavoro non salvato (" + JSON.stringify(a) + ")");
  ok(a.img, "la planimetria è tornata dal cloud");
  ok(up.length >= 1 && up.every((l) => !l.chiavi.includes("venue_image")), "il lavoro va online senza toccare la planimetria (" + JSON.stringify(up.map((l) => l.chiavi)) + ")");
  ok(db.riga().venue_image.length > 6000000 && db.rows.length === 2 && db.nItems() === 4, "cloud: planimetria intatta, nessun progetto doppio, 4 elementi");
  await ctx.close();
};
/* RILETTURA #369 · conflitto tra schede: il lavoro fatto DOPO il conflitto si ritrova al ricaricamento (proposta), una volta sola; la scheda viva non vede proposte */
scenari.conflittoricarica = async () => {
  console.log("R369-conflitto: A con modifiche in sospeso, B prende lo slot, A lavora ancora e si ricarica");
  const db = new Db(); db.seed("Prova", 1); secondo(db); const ctx = await contesto(db);
  const A = await scheda(ctx, "A"); db.offline.add("A");
  await aggiungi(A, 2); await dorme(1500);
  const B = await ctx.newPage(); await B.addInitScript(() => { window.__scheda = "B"; }); await B.goto("https://stageplot.it/app/?p=" + PID2, { waitUntil: "load" });
  await B.waitForFunction(() => window.__cloudAuthResolved === true, null, { timeout: 15000 }); await dorme(800);
  await B.evaluate(() => { addItem("wedge", { x: 800, y: 500 }); }); await B.evaluate(() => new Promise((r) => flushCloudAutosave(() => r()))); await dorme(1500);
  ok(await A.evaluate(() => !!window.__localConflict), "A è in conflitto");
  await aggiungi(A, 3); await dorme(1000); const nA = await A.evaluate(() => state.items.length);
  await dorme(3000); ok(!(await B.evaluate(() => !!document.getElementById("recuperoOfferta"))), "la scheda viva (B) non vede la proposta");
  db.offline.delete("A"); db.log.length = 0; await ricarica(A, db); await dorme(1500);
  ok(!(await A.evaluate(() => !!document.getElementById("recuperoOfferta"))), "online c'è una versione più nuova: A non propone di riprendere");
  ok(await A.evaluate(() => loadVersions().some((v) => v.uscita === true && v.avvisato === true)), "ma ha detto che il lavoro è nei Punti di ripristino");
  ok(db.log.filter((l) => l.tab === "stageplot_projects" && l.op !== "select").length === 0, "nessuna scrittura sul progetto");
  await A.evaluate(() => { toggleVersionEdit(); rigaRipristina(loadVersions().findIndex((v) => v.uscita === true)); }); await dorme(1500);
  const msg = await A.evaluate(() => document.getElementById("confirmModal").textContent);
  ok(/versione più recente/.test(msg), "dal pannello, la conferma dice che online c'è una versione più recente");
  await rispondi(A, "annulla"); await dorme(800);
  ok(db.log.filter((l) => l.tab === "stageplot_projects" && l.op !== "select").length === 0, "annullato: nessuna scrittura");
  const p = await A.evaluate(() => JSON.parse(localStorage.getItem("stageplot_versions") || "[]").filter((v) => v.uscita).map((v) => JSON.parse(v.data).variants[0].state.items.length));
  ok(p.length === 1 && p[0] === nA, "il punto dell'uscita resta nei Punti di ripristino con tutto il lavoro (" + p + " / " + nA + ")");
  await ctx.close();
};

/* RILETTURA #369 · come sopra, ma prima del ricaricamento B passa a un ALTRO progetto: A ricaricata apre quello; «Riprendi» deve riaprire il progetto
   del lavoro e ripristinarlo lì, mai inserirlo come progetto nuovo (doppione) */
scenari.conflittoaltro = async () => {
  console.log("R369-conflitto-altro: B passa a un altro progetto; A ricaricata apre quello; «Riprendi»");
  const db = new Db(); db.seed("Prova", 1); secondo(db); const ctx = await contesto(db);
  const A = await scheda(ctx, "A"); db.offline.add("A"); await aggiungi(A, 2); await dorme(1500);
  const B = await ctx.newPage(); await B.addInitScript(() => { window.__scheda = "B"; }); await B.goto("https://stageplot.it/app/?p=" + PID2, { waitUntil: "load" });
  await B.waitForFunction(() => window.__cloudAuthResolved === true, null, { timeout: 15000 }); await dorme(800);
  await B.evaluate(() => { addItem("wedge", { x: 800, y: 500 }); }); await B.evaluate(() => new Promise((r) => flushCloudAutosave(() => r()))); await dorme(1500);
  await aggiungi(A, 3); await dorme(1000); const nA = await A.evaluate(() => state.items.length);
  await B.evaluate((id) => window.__cloud.open(id), PID2); await dorme(1200); await rispondi(B, "ok"); await dorme(2500);
  ok(await B.evaluate((id) => window.__cloud.currentId() === id, PID2), "B è sull'altro progetto");
  db.offline.delete("A"); await onlineInvariato(db, A); await ricarica(A, db);
  ok(await A.evaluate((id) => window.__cloud.currentId() === id && !!document.getElementById("recuperoOfferta"), PID2), "A ricaricata è sull'altro progetto e propone di riprendere");
  const righe = db.rows.length; await A.evaluate(() => document.getElementById("recuperoSi").click());
  const m1 = await rispondi(A, "ok"); ok(/Apri|aprire|punto di recupero/i.test(m1), "prima chiede di riaprire il progetto del lavoro: " + m1.slice(0, 70));
  await dorme(1500); await rispondi(A, "ok"); await A.evaluate(() => new Promise((r) => flushCloudAutosave(() => r()))); await dorme(2000);
  const a = await A.evaluate(() => ({ cid: window.__cloud.currentId(), n: state.items.length }));
  ok(a.cid === PID && a.n === nA, "il lavoro è tornato nel SUO progetto (" + JSON.stringify(a) + ")");
  ok(db.rows.length === righe && db.nItems() === nA, "nel cloud nessun progetto doppio; il progetto ha il lavoro (" + db.rows.length + " righe, " + db.nItems() + " elementi)");
  await ctx.close();
};


/* ===== LOTTO 5 (23/12/2026) · salvataggio cloud più robusto: A1-05 miniatura/catena, A1-06 id dal client, A1-07 errori del server ===== */
const nuovaScheda = async (ctx, nome) => {   /* documento NUOVO (nessun progetto online), utente collegato */
  const p = await ctx.newPage(); p.__err = []; await p.addInitScript((n) => { window.__scheda = n; }, nome);
  p.on("pageerror", (e) => { p.__err.push(e.message); if (process.env.SP_DEBUG) console.log("   [errore " + nome + "]", e.message.slice(0, 200)); });
  await p.goto("https://stageplot.it/app/", { waitUntil: "load" });
  await p.waitForFunction(() => window.__cloudAuthResolved === true, null, { timeout: 15000 }); await dorme(1500); return p;
};
const righeProg = (db, op) => db.log.filter((l) => l.tab === "stageplot_projects" && l.op === op);
const chip = (p) => p.evaluate(() => ({ stato: window.__docStateUltimo, testo: (document.getElementById("docState") || {}).textContent || "", titolo: (document.getElementById("docState") || {}).title || "",
  saving: typeof _cloudSaving !== "undefined" && _cloudSaving, retry: typeof _cloudRetryT !== "undefined" && _cloudRetryT !== null, rif: window.__cloudRifiuto ? window.__cloudRifiuto.chiave : null,
  occupato: !!(window.__cloud && window.__cloud.isWriting && window.__cloud.isWriting()) }));
const senzaImmagini = (p) => p.evaluate(() => { window.__noThumb = true; const d = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src");
  Object.defineProperty(HTMLImageElement.prototype, "src", { configurable: true, get: d.get, set(v) { if (window.__noThumb && /^blob:/.test(String(v))) return; d.set.call(this, v); } }); });

scenari.a105 = async () => {
  console.log("A1-05a: la miniatura non si chiude mai (il caricamento dell'immagine non scatta) → il salvataggio parte lo stesso, senza miniatura");
  const db = new Db(); db.seed("Prova", 1); const ctx = await contesto(db); const A = await scheda(ctx, "A");
  await A.evaluate(() => { window.SALVA_MINIATURA_MS = 1500; }); await senzaImmagini(A);
  await aggiungi(A, 1); db.log.length = 0; await A.evaluate(() => { flushCloudAutosave(() => {}); }); await dorme(4500);
  let up = righeProg(db, "update"); let c = await chip(A);
  ok(up.length === 1 && db.nItems() === 2, "il cloud ha i 2 elementi con un solo salvataggio (" + up.length + " scritture, " + db.nItems() + " elementi)");
  ok(up.length === 1 && !up[0].chiavi.includes("thumbnail"), "senza miniatura (chiavi: " + (up[0] ? up[0].chiavi.join(",") : "-") + ")");
  ok(!c.saving && !c.occupato && c.stato === "online", "la scheda non resta su «Salvataggio…»: stato «" + c.stato + "», in corso " + c.saving + ", scritture in coda " + c.occupato);
  await A.evaluate(() => { window.__noThumb = false; window.SALVA_MINIATURA_MS = 8000; }); await aggiungi(A, 1); db.log.length = 0; await salvaOra(A); await dorme(800);
  up = righeProg(db, "update"); if (process.env.SP_DEBUG) console.log("   [a105 dopo]", up.length, up[0] && up[0].chiavi.join(","), db.nItems());
  const thumbOk = await A.evaluate(() => genThumbnail().then(() => true, () => false));   /* il WebKit del banco non sa produrre la miniatura nemmeno su main: lì si chiede solo il salvataggio completo */
  ok(up.length === 1 && (!thumbOk || up[0].chiavi.includes("thumbnail")) && db.nItems() === 3, "tornato il caricamento, il salvataggio dopo ha " + (thumbOk ? "la miniatura e " : "(motore senza miniatura) ") + "i 3 elementi");
  await ctx.close();
};
scenari.a105b = async () => {
  let c;
  console.log("A1-05b: il server non risponde MAI → dopo il tempo massimo la catena si chiude, la scheda non resta bloccata e il tentativo dopo salva");
  const db2 = new Db(); db2.seed("Prova", 1); const ctx2 = await contesto(db2); const B = await scheda(ctx2, "B");
  await B.evaluate(() => { window.SALVA_CATENA_MS = 2500; });
  await aggiungi(B, 1); db2.hangNext = "update"; db2.log.length = 0; await B.evaluate(() => { flushCloudAutosave(() => {}); }); await dorme(4200);
  c = await chip(B);
  ok(!c.saving && !c.occupato, "dopo il tempo massimo non c'è più un salvataggio «in corso» né una coda bloccata (in corso " + c.saving + ", coda " + c.occupato + ")");
  ok(c.stato === "error" && c.retry, "lo dice e ritenta da solo: stato «" + c.stato + "», ritento programmato " + c.retry);
  ok(db2.nItems() === 1, "il cloud è com'era (la richiesta non è mai arrivata)");
  await B.evaluate(() => cloudAutosaveNow()); await dorme(1500);
  ok(db2.nItems() === 2 && (await chip(B)).stato === "online", "il tentativo dopo salva: 2 elementi, online (" + db2.nItems() + ")");
  await ctx2.close();
};

scenari.a106 = async () => {
  console.log("A1-06a: primo salvataggio di un progetto nuovo, la risposta dell'INSERT si perde → il tentativo dopo NON crea un doppione");
  let db = new Db(); let ctx = await contesto(db); let A = await nuovaScheda(ctx, "A");
  await aggiungi(A, 2); db.dropNextInsert = true; await salvaOra(A); await dorme(600);
  ok(db.rows.length === 1, "dopo la risposta persa nel cloud c'è 1 progetto (" + db.rows.length + ")");
  await A.evaluate(() => cloudAutosaveNow()); await dorme(2500);
  let a = await A.evaluate(() => ({ cid: window.__cloud.currentId(), barra: !!document.getElementById("conflictBar") })), ci = await chip(A), ins = righeProg(db, "insert");
  ok(db.rows.length === 1, "dopo il secondo tentativo ancora 1 progetto, non 2 (" + db.rows.length + ")");
  ok(ins.length >= 2 && ins.every((l) => l.id && l.id === ins[0].id), "i due tentativi portano lo stesso id scelto dal client (" + ins.map((l) => (l.id || "-").slice(0, 8)).join(", ") + ")");
  ok(a.cid === db.rows[0].id && !a.barra && ci.stato === "online", "la scheda è agganciata a quel progetto, senza conflitto, online (stato «" + ci.stato + "»)");
  ok(db.rows[0].data.variants[0].state.items.length === 2, "il progetto ha i 2 elementi"); await ctx.close();

  console.log("A1-06b: come 06a ma, prima del secondo tentativo, si aggiunge un elemento → un solo progetto, con tutti e 3 gli elementi");
  db = new Db(); ctx = await contesto(db); A = await nuovaScheda(ctx, "A");
  await aggiungi(A, 2); db.dropNextInsert = true; await salvaOra(A); await dorme(600); await aggiungi(A, 1);
  await A.evaluate(() => cloudAutosaveNow()); await dorme(3000); ci = await chip(A);
  ok(db.rows.length === 1, "un solo progetto nel cloud (" + db.rows.length + ")");
  ok(db.rows.length === 1 && db.rows[0].data.variants[0].state.items.length === 3, "con i 3 elementi (adottato e aggiornato, senza sovrascrivere nulla)");
  ok(ci.stato === "online" && !(await A.evaluate(() => !!document.getElementById("conflictBar"))), "online, nessuna barra di conflitto"); await ctx.close();

  console.log("A1-06d: la risposta dell'INSERT si perde e la scheda viene RICARICATA prima del secondo tentativo (iPhone che scarta la scheda) → ancora un solo progetto");
  db = new Db(); ctx = await contesto(db); A = await nuovaScheda(ctx, "A");
  await aggiungi(A, 2); db.dropNextInsert = true; await salvaOra(A); await dorme(600);
  ok(db.rows.length === 1, "prima della ricarica nel cloud c'è 1 progetto");
  const idSlot = await A.evaluate(() => { try { return JSON.parse(localStorage.getItem("stageplot_v1"))._local.insertId || null; } catch (e) { return "err"; } });
  ok(idSlot === righeProg(db, "insert")[0].id, "lo slot locale ricorda l'id dell'INSERT (" + String(idSlot).slice(0, 8) + ")");
  await A.reload({ waitUntil: "load" }); await A.waitForFunction(() => window.__cloudAuthResolved === true, null, { timeout: 15000 }); await dorme(1500);
  await A.evaluate(() => { flushCloudAutosave(() => {}); }); await dorme(2500); ci = await chip(A); ins = righeProg(db, "insert");
  ok(db.rows.length === 1, "dopo la ricarica e il nuovo tentativo ancora 1 progetto, non 2 (" + db.rows.length + ")");
  ok(ins.length >= 2 && ins.every((l) => l.id === ins[0].id), "i tentativi dopo la ricarica portano lo stesso id");
  ok(ci.stato === "online" && (await A.evaluate(() => window.__cloud.currentId())) === db.rows[0].id, "online e agganciata a quel progetto (stato «" + ci.stato + "»)");
  ok(await A.evaluate(() => { try { return !JSON.parse(localStorage.getItem("stageplot_v1"))._local.insertId; } catch (e) { return false; } }), "a progetto agganciato l'id pendente non è più nello slot");
  await ctx.close();

  console.log("A1-06c: INSERT normale (nessuna risposta persa) → l'id del client è quello del progetto, un solo INSERT");
  db = new Db(); ctx = await contesto(db); A = await nuovaScheda(ctx, "A"); await aggiungi(A, 1); await salvaOra(A); await dorme(800); ins = righeProg(db, "insert");
  ok(ins.length === 1 && ins[0].id === db.rows[0].id && (await A.evaluate(() => window.__cloud.currentId())) === db.rows[0].id, "un solo INSERT, con l'id del progetto (" + ins.length + ")");
  await aggiungi(A, 1); db.log.length = 0; await salvaOra(A); await dorme(800);
  ok(righeProg(db, "insert").length === 0 && righeProg(db, "update").length === 1 && db.rows.length === 1, "il salvataggio dopo è un UPDATE, mai un altro INSERT"); await ctx.close();
};

scenari.a107 = async () => {
  const E = (code, message, status, op = "update") => ({ op, status, error: { code, message, details: "", hint: "" } });
  console.log("A1-07a: errore DETERMINISTICO del server (documento oltre il tetto) → messaggio vero, nessun «riprovo da solo»");
  let db = new Db(); db.seed("Prova", 1); let ctx = await contesto(db); let A = await scheda(ctx, "A");
  await aggiungi(A, 1); db.errNext.push(E("23514", 'new row for relation "stageplot_projects" violates check constraint "stageplot_projects_data_max"', 400)); db.log.length = 0;
  await salvaOra(A); await dorme(500); let c = await chip(A);
  ok(c.stato === "rejected" && c.rif === "troppoGrande", "stato «rifiutato» per «troppo grande» (stato «" + c.stato + "», motivo «" + c.rif + "»)");
  ok(!/riprovo/i.test(c.testo) && /^\s*non online\s*$/i.test(c.testo), "la pastiglia non promette «riprovo da solo»: «" + c.testo.trim() + "»");
  ok(/5 MB/.test(c.titolo) && /Alleggerisci|alleggerisci|versioni/.test(c.titolo), "il suggerimento dice che fare: «" + c.titolo.slice(0, 90) + "…»");
  ok(!c.retry, "nessun nuovo tentativo programmato"); await dorme(6500); ok(righeProg(db, "update").length === 1, "dopo 6,5 s il server ha ricevuto UN solo tentativo (" + righeProg(db, "update").length + ")");
  console.log("A1-07b: l'utente modifica ancora e il server ora accetta → si salva, lo stato rifiutato sparisce");
  await aggiungi(A, 1); await salvaOra(A); await dorme(800); c = await chip(A);
  ok(db.nItems() === 3 && c.stato === "online" && c.rif === null, "salvato: 3 elementi, online, motivo azzerato (stato «" + c.stato + "»)"); await ctx.close();

  console.log("A1-07c: 501° progetto (54000) su un progetto NUOVO → rifiutato «limite progetti», niente tentativi all'infinito");
  db = new Db(); ctx = await contesto(db); A = await nuovaScheda(ctx, "A"); await aggiungi(A, 1);
  db.errNext.push(E("54000", "stageplot: troppi progetti su questo account (500): elimina quelli che non servono", 400, "insert")); await salvaOra(A); await dorme(500); c = await chip(A);
  ok(c.stato === "rejected" && c.rif === "quota" && !c.retry && /500/.test(c.titolo), "rifiutato per il limite di 500 progetti, senza ritenti: stato «" + c.stato + "», motivo «" + c.rif + "»");
  ok(db.rows.length === 0, "nel cloud niente"); await ctx.close();

  console.log("A1-07d: permesso negato (42501) → rifiutato; errore di rete e timeout del server (57014) → si ritenta, come prima");
  db = new Db(); db.seed("Prova", 1); ctx = await contesto(db); A = await scheda(ctx, "A");
  await aggiungi(A, 1); db.errNext.push(E("42501", "new row violates row-level security policy", 403)); await salvaOra(A); await dorme(400); c = await chip(A);
  ok(c.stato === "rejected" && c.rif === "permesso" && !c.retry, "permesso negato: rifiutato, nessun ritento (motivo «" + c.rif + "»)");
  await aggiungi(A, 1); db.errNext.push(E("", "TypeError: Failed to fetch", 0)); await salvaOra(A); await dorme(400); c = await chip(A);
  ok(c.stato === "error" && c.retry && /riprovo/i.test(c.testo), "errore di rete: «riprovo da solo» e un tentativo programmato");
  await A.evaluate(() => cloudAutosaveNow()); await dorme(1200); ok((await chip(A)).stato === "online" && db.nItems() === 3, "il tentativo dopo salva (3 elementi)");
  await aggiungi(A, 1); db.errNext.push(E("57014", "canceling statement due to statement timeout", 500)); await salvaOra(A); await dorme(400); c = await chip(A);
  ok(c.stato === "error" && c.retry, "statement timeout (500/57014): si ritenta, non è un rifiuto definitivo"); await ctx.close();

  console.log("A1-07e: controllo sul client — documento oltre il tetto: nessuna richiesta al server, messaggio subito");
  db = new Db(); db.seed("Prova", 1); ctx = await contesto(db); A = await scheda(ctx, "A");
  await A.evaluate(() => { window.SALVA_DATA_MAX = 300; }); await aggiungi(A, 1); db.log.length = 0; await salvaOra(A); await dorme(500); c = await chip(A);
  ok(righeProg(db, "update").length === 0, "nessuna scrittura è partita verso il server (" + righeProg(db, "update").length + ")");
  ok(c.stato === "rejected" && c.rif === "troppoGrande", "stato «rifiutato» per «troppo grande» già dal client");
  await A.evaluate(() => { window.SALVA_DATA_MAX = 5 * 1024 * 1024; }); await aggiungi(A, 1); await salvaOra(A); await dorme(800); c = await chip(A);
  ok(db.nItems() === 3 && c.stato === "online", "rientrato sotto il tetto, il progetto va online con tutto il lavoro (3 elementi)"); await ctx.close();
};


scenari.a108 = async () => {
  console.log("A1-08a: rete LENTA (le risposte tardano 2,5 s) mentre si continua a lavorare → un solo progetto, tutto il lavoro, nessun conflitto");
  let db = new Db(); let ctx = await contesto(db); let A = await nuovaScheda(ctx, "A");
  await aggiungi(A, 2); db.ritardo = 2500; db.log.length = 0; await A.evaluate(() => { flushCloudAutosave(() => {}); }); await dorme(900);
  await aggiungi(A, 1); await dorme(900); await aggiungi(A, 1);   /* il salvataggio è in volo: due modifiche mentre aspetta la risposta */
  await dorme(9000); let ci = await chip(A);
  ok(db.rows.length === 1, "un solo progetto nel cloud (" + db.rows.length + ")");
  ok(db.rows.length === 1 && db.rows[0].data.variants[0].state.items.length === 4, "con tutti i 4 elementi");
  ok(righeProg(db, "insert").length === 1, "un solo INSERT (" + righeProg(db, "insert").length + "): le modifiche in volo aspettano e vanno come UPDATE");
  ok(ci.stato === "online" && !(await A.evaluate(() => !!document.getElementById("conflictBar"))), "online, senza conflitto (stato «" + ci.stato + "»)"); await ctx.close();

  console.log("A1-08b: rete INTERROTTA durante il primo salvataggio (la richiesta non parte), poi torna → un solo progetto con lo stesso id, nessun lavoro perso");
  db = new Db(); ctx = await contesto(db); A = await nuovaScheda(ctx, "A"); await aggiungi(A, 2); db.offline.add("A"); db.log.length = 0;
  await salvaOra(A); await dorme(400); ci = await chip(A);
  ok(db.rows.length === 0 && ci.stato === "error" && ci.retry, "rete giù: nel cloud niente, «riprovo da solo» e un tentativo programmato (stato «" + ci.stato + "»)");
  await aggiungi(A, 1); db.offline.delete("A"); await A.evaluate(() => cloudAutosaveNow()); await dorme(2500); ci = await chip(A);
  ok(db.rows.length === 1 && db.rows[0].data.variants[0].state.items.length === 3, "tornata la rete: un progetto con i 3 elementi (" + db.rows.length + ")");
  ok(ci.stato === "online" && (await A.evaluate(() => window.__cloud.currentId())) === db.rows[0].id, "online e agganciata (stato «" + ci.stato + "»)"); await ctx.close();

  console.log("A1-08c: rete lenta su un progetto GIÀ online: tre modifiche a raffica → nessun falso conflitto, il cloud ha l'ultimo stato");
  db = new Db(); db.seed("Prova", 1); ctx = await contesto(db); A = await scheda(ctx, "A"); db.ritardo = 2000;
  await aggiungi(A, 1); await A.evaluate(() => { flushCloudAutosave(() => {}); }); await dorme(700); await aggiungi(A, 1); await dorme(700); await aggiungi(A, 1); await dorme(9000); ci = await chip(A);
  ok(db.nItems() === 4, "il cloud ha i 4 elementi (" + db.nItems() + ")"); ok(ci.stato === "online" && !(await A.evaluate(() => !!document.getElementById("conflictBar"))), "online, nessun conflitto (stato «" + ci.stato + "»)"); await ctx.close();
};
/* LOTTO «SCHEDE E LINK» (23/12/2026) · (a) conflitto tra schede + planimetria oltre la quota: il lavoro fatto DOPO il conflitto si ritrova
   al ricaricamento (il punto d'uscita riferisce la planimetria del cloud, non ne copia 9 MB); «Riprendi» riapre il progetto, ripristina, e solo
   dopo il «Ripristina» il lavoro va online, senza toccare la planimetria né fare progetti doppi. */
const venueGrande = () => JSON.stringify({ _venueDoc: 1, active: "v1", images: { v1: { name: "pianta", _dataUrl: "data:image/png;base64," + Buffer.concat([Buffer.from(PNG1B.split(",")[1], "base64"), Buffer.alloc(4500000, 7)]).toString("base64"), _imgW: 1, _imgH: 1 } } });
scenari.conflittoquota = async () => {
  console.log("R369-fuorilotto-a: planimetria oltre quota + conflitto tra schede + lavoro dopo il conflitto + ricarico");
  const db = new Db(); const r0 = db.seed("Prova", 1); r0.venue_image = venueGrande(); secondo(db); const ctx = await contesto(db);
  const A = await ctx.newPage(); await A.addInitScript(() => { window.__scheda = "A"; });
  await A.goto("https://stageplot.it/app/?p=" + PID2, { waitUntil: "load" }); await A.waitForFunction(() => window.__cloudAuthResolved === true, null, { timeout: 15000 }); await dorme(1500);
  await A.evaluate((id) => { window.__cloud.open(id); }, PID); await dorme(1500);
  await A.evaluate(() => { const m = document.getElementById("confirmModal"); if (m && !m.hidden) document.getElementById("cfmOk").click(); }); await dorme(3000);
  ok(await A.evaluate(() => state.titolo === "Prova" && !!venueImageBundleSig()), "A ha aperto il progetto con la planimetria grande");
  db.offline.add("A"); await aggiungi(A, 2); await dorme(1500);
  const B = await ctx.newPage(); await B.addInitScript(() => { window.__scheda = "B"; }); await B.goto("https://stageplot.it/app/?p=" + PID2, { waitUntil: "load" });
  await B.waitForFunction(() => window.__cloudAuthResolved === true, null, { timeout: 15000 }); await dorme(800);
  await B.evaluate(() => { addItem("wedge", { x: 800, y: 500 }); }); await B.evaluate(() => new Promise((r) => flushCloudAutosave(() => r()))); await dorme(1500);
  ok(await A.evaluate(() => !!window.__localConflict), "A è in conflitto");
  await aggiungi(A, 3); await dorme(1000); const nA = await A.evaluate(() => state.items.length);
  db.offline.delete("A"); db.log.length = 0; await onlineInvariato(db, A); await ricarica(A, db); await dorme(1500);
  ok(await A.evaluate(() => !!document.getElementById("recuperoOfferta")), "al ricaricamento A propone di riprendere il lavoro (anche con la planimetria oltre quota)");
  const punti = await A.evaluate(() => JSON.parse(localStorage.getItem("stageplot_versions") || "[]").filter((v) => v.uscita).map((v) => ({ n: JSON.parse(v.data).variants[0].state.items.length, dim: v.data.length })));
  ok(punti.length === 1 && punti[0].n === nA && punti[0].dim < 200000, "il punto d'uscita ha tutto il lavoro (" + nA + " elementi) e non copia la planimetria (" + JSON.stringify(punti) + ")");
  ok(db.log.filter((l) => l.tab === "stageplot_projects" && l.op !== "select").length === 0, "prima del «Riprendi» nessuna scrittura sul progetto");
  const righe = db.rows.length; await A.evaluate(() => document.getElementById("recuperoSi").click());
  await rispondi(A, "ok"); await dorme(1500);
  const m2 = await rispondi(A, "ok").catch(() => null); await dorme(1500);
  await A.evaluate(() => new Promise((r) => flushCloudAutosave(() => r()))); await dorme(2000);
  const a = await A.evaluate(() => ({ cid: window.__cloud.currentId(), n: state.items.length, img: !!venueImageBundleSig() }));
  ok(a.cid === PID && a.n === nA && a.img, "il lavoro è tornato nel SUO progetto, con la planimetria (" + JSON.stringify(a) + ")");
  ok(db.rows.length === righe && db.nItems() === nA && db.riga().venue_image.length > 6000000, "cloud: lavoro salvato, planimetria intatta, nessun progetto doppio (" + db.rows.length + " righe, " + db.nItems() + " elementi)");
  await ctx.close();
};
/* (b) un link /app/?p=<progetto> aperto in una scheda NUOVA mostra il progetto del link, non quello dello slot (di un'altra scheda o di prima), senza domande:
   lo slot è al sicuro nel cloud, non c'è niente da proteggere. Con lavoro NON ancora online nello slot la protezione resta (domanda + punto di recupero). */
async function schedaConLink(ctx, nome, db) {
  const B = await ctx.newPage(); await B.addInitScript((n) => { window.__scheda = n; }, nome);
  await B.goto("https://stageplot.it/app/?p=" + PID2, { waitUntil: "load" });
  await B.waitForFunction(() => window.__cloudAuthResolved === true, null, { timeout: 15000 }); await dorme(4500); return B;
}
const statoLink = (B) => B.evaluate(() => { const m = document.getElementById("confirmModal"); return { modale: m && !m.hidden ? document.getElementById("cfmMsg").textContent.slice(0, 60) : null, cid: window.__cloud.currentId(), t: state.titolo, n: state.items.length, url: location.search }; });
scenari.linkaltro = async () => {
  console.log("R369-fuorilotto-b: lo slot ha il progetto A (al sicuro nel cloud); scheda nuova con ?p=<progetto B>");
  const db = new Db(); db.seed("Prova", 1); secondo(db); const ctx = await contesto(db);
  const A = await scheda(ctx, "A"); await dorme(500);
  const B = await schedaConLink(ctx, "B", db); const b = await statoLink(B);
  ok(b.modale === null, "nessuna domanda: il link si apre da solo (" + JSON.stringify(b.modale) + ")");
  ok(b.cid === PID2 && b.t === "Altro" && b.n === 2, "la scheda col link mostra il progetto del link (" + JSON.stringify(b) + ")");
  ok(b.url === "", "il parametro ?p= è sparito dall'indirizzo");
  const a = await A.evaluate(() => ({ cid: window.__cloud.currentId(), t: state.titolo }));
  ok(a.cid === PID && a.t === "Prova", "la scheda A resta sul suo progetto (" + JSON.stringify(a) + ")");
  ok(db.rows.length === 2 && db.log.filter((l) => l.tab === "stageplot_projects" && l.op !== "select").length === 0, "nessuna scrittura sul cloud, nessun progetto doppio");
  await ctx.close();
};
scenari.linkproduzione = async () => {   /* 28/12/2026: ?p=…&apri=produzione apre il progetto e subito Produzione, anche passando dall'accesso */
  console.log("linkproduzione: il link del widget apre il progetto E il pannello Produzione");
  const vista = (B) => B.evaluate(() => { const o = document.getElementById("schedaOv"); return { aperta: !!o && !o.hidden, cid: window.__cloud.currentId(), url: location.search, resto: sessionStorage.getItem("orcOpenSpazio") }; });
  const apri = async (ctx, q) => { const B = await ctx.newPage(); await B.addInitScript(() => { window.__scheda = "B"; }); await B.goto("https://stageplot.it/app/?p=" + PID2 + q, { waitUntil: "load" }); await B.waitForFunction(() => window.__cloudAuthResolved === true, null, { timeout: 15000 }); await dorme(4500); return B; };
  const db = new Db(); db.seed("Prova", 1); secondo(db); const ctx = await contesto(db);
  let B = await apri(ctx, "&apri=produzione"), v = await vista(B);
  ok(v.aperta && v.cid === PID2 && v.url === "" && v.resto === null, "progetto del link e Produzione aperta (" + JSON.stringify(v) + ")");
  if (process.env.SP_FOTO) { await B.setViewportSize({ width: 390, height: 844 }); await dorme(600); await B.screenshot({ path: process.env.SP_FOTO }); }
  B = await apri(ctx, ""); v = await vista(B); ok(!v.aperta && v.cid === PID2, "senza &apri= Produzione resta chiusa (" + JSON.stringify(v) + ")");
  B = await apri(ctx, "&apri=altro"); v = await vista(B); ok(!v.aperta && v.cid === PID2, "un valore sconosciuto non apre niente");
  await ctx.close();
  const ctx2 = await contesto(db); const C = await ctx2.newPage(); await C.addInitScript(() => { window.__scheda = "C"; });
  await C.goto("https://stageplot.it/robots.txt"); await C.evaluate(() => { localStorage.setItem("__seeded", "1"); localStorage.setItem("sp_onboarded", "1"); localStorage.setItem("sp_welcome", "1"); localStorage.removeItem("sb-vsodplqkuvnsdiikvmjb-auth-token"); });
  await C.goto("https://stageplot.it/app/?p=" + PID2 + "&apri=produzione", { waitUntil: "load" }); await dorme(3000);
  const s = await C.evaluate(() => [sessionStorage.getItem("orcOpenProject"), sessionStorage.getItem("orcOpenSpazio")]);
  ok(s[0] === PID2 && s[1] === "produzione", "senza sessione progetto e pannello aspettano l'accesso (" + JSON.stringify(s) + ")");
  await C.evaluate(() => localStorage.setItem("sb-vsodplqkuvnsdiikvmjb-auth-token", JSON.stringify({ access_token: "finto", user: { id: "11111111-1111-4111-8111-111111111111" } })));
  await C.goto("https://stageplot.it/app/", { waitUntil: "load" }); await dorme(5500); v = await vista(C);
  ok(v.aperta && v.cid === PID2 && v.resto === null, "dopo l'accesso si aprono tutti e due, una volta sola (" + JSON.stringify(v) + ")");
  await ctx2.close();
};
scenari.linkpannelli = async () => {   /* 30/12/2026: gli altri pannelli dalle app: orari, scaletta, collaboratori, esporta */
  console.log("linkpannelli: ?p=…&apri= apre il pannello giusto e solo quello, senza scrivere niente online");
  for (const larga of [true, false]) for (const [apri, acceso] of [["orari"], ["scaletta"], ["esporta"], ["collaboratori", true], ["collaboratori", false], ["produzione"]]) {
    const db = new Db(); db.seed("Prova", 1); secondo(db); const ctx = await contesto(db), B = await ctx.newPage(); B.__err = []; B.on("pageerror", (e) => B.__err.push(e.message));
    if (!larga) await B.setViewportSize({ width: 390, height: 844 });
    await B.addInitScript((acceso) => { window.__scheda = "B"; window.__fatte = []; const orari = "| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n" + Array.from({ length: 14 }, (_, i) => "| " + (8 + i) + ":00 | Voce " + i + " | | | |").join("\n");
      const f = (nome, d) => () => { window.__fatte.push(nome); return d; };
      window.__rpcFinte = { cnd_miei: f("cnd_miei", { ok: true, attivo: !!acceso, inviti: [], concerti: [] }), cnd_chi: f("cnd_chi", { ok: true, attivo: true, condivisi: [] }), cnd_invita: f("cnd_invita", null),
        scheda_leggi: f("scheda_leggi", { ok: true, revisione: 1, sezioni: [{ sezione: "convocazioni", nome: "Convocazioni e orari", testo: orari, versione: 1 }] }) }; }, acceso);
    await B.goto("https://stageplot.it/app/?p=" + PID2 + "&apri=" + apri, { waitUntil: "load" }); await B.waitForFunction(() => window.__cloudAuthResolved === true, null, { timeout: 15000 }); await dorme(4500);
    const v = await B.evaluate(() => { const su = (id) => { const e = document.getElementById(id); return !!e && !e.hidden && e.getClientRects().length > 0; }, g = document.querySelector("#schedaOv .pu-g"), c = document.querySelector("#schedaOv .sc-body");
      return { cid: window.__cloud.currentId(), url: location.search, produzione: su("schedaOv"), esporta: su("espOv"), collaboratori: su("cndPan"), scaletta: scalettaEdit, link: su("shareModal"), pdf: su("pdfModal"), orariInCima: !!g && !!c && Math.abs(g.getBoundingClientRect().top - c.getBoundingClientRect().top) < 60, fatte: window.__fatte }; });
    const atteso = { orari: ["produzione"], scaletta: ["scaletta"], esporta: ["produzione", "esporta"], collaboratori: acceso ? ["collaboratori"] : [], produzione: ["produzione"] }[apri], aperti = ["produzione", "esporta", "collaboratori", "scaletta", "link", "pdf"].filter((k) => v[k]);
    const dove = apri + (acceso === undefined ? "" : acceso ? " (accesa)" : " (spenta)") + (larga ? ", computer" : ", telefono");
    ok(v.cid === PID2 && v.url === "" && JSON.stringify(aperti) === JSON.stringify(atteso), dove + ": si apre " + (atteso.join(" e ") || "solo il progetto") + " (" + JSON.stringify(aperti) + ")");
    if (apri === "orari") ok(v.orariInCima, dove + ": la giornata è in cima");
    ok(!v.fatte.includes("cnd_invita") && db.log.filter((l) => l.tab === "stageplot_projects" && l.op !== "select").length === 0 && !B.__err.length, dove + ": niente scritto, nessun errore " + JSON.stringify(B.__err));
    if (process.env.SP_FOTO_DIR) await B.screenshot({ path: join(process.env.SP_FOTO_DIR, apri + (acceso === false ? "-spenta" : "") + (larga ? "-computer" : "-telefono") + ".png") });
    await ctx.close();
  }
};
scenari.linkaltroprotegge = async () => {
  console.log("R369-fuorilotto-b2: lo slot ha lavoro NON ancora online; scheda nuova con ?p=<altro progetto>: la protezione resta");
  const db = new Db(); db.seed("Prova", 1); secondo(db); const ctx = await contesto(db);
  const A = await scheda(ctx, "A"); db.offline.add("A"); await aggiungi(A, 2); await dorme(1500); db.offline.delete("A");
  const B = await schedaConLink(ctx, "B", db); const b = await statoLink(B);
  ok(b.modale !== null && b.cid === PID, "il lavoro dello slot non si sostituisce in silenzio: domanda e progetto di prima (" + JSON.stringify(b) + ")");
  await rispondi(B, "ok"); await dorme(2500); const c = await statoLink(B);
  ok(c.cid === PID2 && c.t === "Altro", "dopo il sì si apre il progetto del link (" + JSON.stringify(c) + ")");
  const p = await B.evaluate(() => JSON.parse(localStorage.getItem("stageplot_versions") || "[]").map((v) => v.name));
  ok(p.some((n) => /Prima di aprire/.test(n)), "resta il punto di recupero del lavoro di prima (" + JSON.stringify(p) + ")");
  ok(db.rows.length === 2 && db.nItems() >= 3, "nessun progetto doppio; il lavoro di prima è nel suo progetto (" + db.rows.length + " righe, " + db.nItems() + " elementi)");
  await ctx.close();
};

/* LOTTO «RIPRENDI» (23/12/2026), seguiti della rilettura #380. «Riprendi» con la planimetria aperta diversa da quella del punto di recupero:
   messaggio giusto, proposta NON consumata finché il ripristino non è riuscito, niente scritto online prima del sì, nessun doppione. */
async function preparaConflittoQuota(db) {
  const r0 = db.seed("Prova", 1); r0.venue_image = venueGrande(); secondo(db); const ctx = await contesto(db);
  const A = await ctx.newPage(); A.__err = []; A.on("pageerror", (e) => A.__err.push(e.message)); await A.addInitScript(() => { window.__scheda = "A"; });
  await A.goto("https://stageplot.it/app/?p=" + PID2, { waitUntil: "load" }); await A.waitForFunction(() => window.__cloudAuthResolved === true, null, { timeout: 15000 }); await dorme(1500);
  await A.evaluate((id) => { window.__cloud.open(id); }, PID); await dorme(1500);
  await A.evaluate(() => { const m = document.getElementById("confirmModal"); if (m && !m.hidden) document.getElementById("cfmOk").click(); }); await dorme(3000);
  db.offline.add("A"); await aggiungi(A, 2); await dorme(1500);
  const B = await ctx.newPage(); await B.addInitScript(() => { window.__scheda = "B"; }); await B.goto("https://stageplot.it/app/?p=" + PID2, { waitUntil: "load" });
  await B.waitForFunction(() => window.__cloudAuthResolved === true, null, { timeout: 15000 }); await dorme(800);
  await B.evaluate(() => { addItem("wedge", { x: 800, y: 500 }); }); await B.evaluate(() => new Promise((r) => flushCloudAutosave(() => r()))); await dorme(1500);
  await aggiungi(A, 3); await dorme(1000); const nA = await A.evaluate(() => state.items.length);
  await B.close();
  return { ctx, A, nA };
}
const puntoUscita = (A) => A.evaluate(() => JSON.parse(localStorage.getItem("stageplot_versions") || "[]").filter((v) => v.uscita).map((v) => ({ n: JSON.parse(v.data).variants[0].state.items.length, offerto: v.offerto === true })));
const spiaToast = (A) => A.evaluate(() => { window.__toasts = []; const o = window.__toast; window.__toast = function (m) { window.__toasts.push(String(m)); return o && o.apply(this, arguments); }; });
const toasts = (A) => A.evaluate(() => (window.__toasts || []).join(" | "));
const offertaVisibile = (A) => A.evaluate(() => !!document.getElementById("recuperoOfferta"));
const nuoveScritture = (db) => db.log.filter((l) => l.tab === "stageplot_projects" && l.op !== "select");
/* (1a) rete giù al ricarico: la planimetria non è arrivata. Niente proposta (poi arriva); il punto resta intatto; il ripristino dal pannello dice la verità;
   arrivata la planimetria la proposta compare e «Riprendi» porta online il lavoro nel SUO progetto. */
scenari.riprendioffline = async () => {
  console.log("RIPRENDI-1: ricarico con la rete GIÙ (planimetria non arrivata), poi la planimetria arriva");
  const db = new Db(); const { ctx, A, nA } = await preparaConflittoQuota(db);
  db.log.length = 0; await A.goto("https://stageplot.it/app/", { waitUntil: "load" }); await dorme(6000);
  ok(await A.evaluate(() => window.__bootVenueUnavailable === true), "la planimetria non è arrivata (rete giù)");
  ok(!(await offertaVisibile(A)), "con la planimetria non arrivata la proposta NON compare");
  await spiaToast(A);
  await A.evaluate(() => { const i = JSON.parse(localStorage.getItem("stageplot_versions") || "[]").findIndex((v) => v.uscita); restoreVersion(i); }); await dorme(800);
  const t = await toasts(A);
  ok(!/apri prima quel progetto/i.test(t) && /planimetria/i.test(t) && /ancora|non è arrivata|riprova/i.test(t), "il messaggio dice che la planimetria non è ancora arrivata, non «apri prima quel progetto» («" + t.slice(0, 120) + "»)");
  const p0 = await puntoUscita(A); ok(p0.length === 1 && p0[0].n === nA && p0[0].offerto === false, "il punto è intatto e non consumato (" + JSON.stringify(p0) + ")");
  ok(db.log.filter((l) => l.op !== "select").length === 0 && typeof db.riga().venue_image === "string" && db.riga().venue_image.length > 6000000, "niente scritto online, planimetria del cloud intatta");
  /* la planimetria arriva (simulata a scheda aperta): la proposta compare da sola, senza ricaricare */
  db.offline.delete("A"); await allineaPunti(db, A); await A.evaluate(() => { window.__bootVenueUnavailable = false; }); await dorme(9000);
  ok(await offertaVisibile(A), "arrivata la planimetria la proposta compare da sola (si riprova finché non arriva)");
  /* rete tornata, ricarico: la proposta compare e «Riprendi» porta online il lavoro */
  db.offline.delete("A"); await onlineInvariato(db, A); await ricarica(A, db); await dorme(1500);
  ok(await offertaVisibile(A), "con la planimetria arrivata, dopo il ricarico, la proposta compare");
  const righe = db.rows.length; await A.evaluate(() => document.getElementById("recuperoSi").click());
  await rispondi(A, "ok", 8000).catch(() => null); await dorme(1500);
  await A.evaluate(() => new Promise((r) => flushCloudAutosave(() => r()))); await dorme(2000);
  ok(db.rows.length === righe && db.nItems() === nA && db.riga().venue_image.length > 6000000, "il lavoro è online nel suo progetto, planimetria intatta, nessun doppione (" + db.rows.length + " righe, " + db.nItems() + "/" + nA + ")");
  ok(A.__err.length === 0, "nessun errore JS (" + A.__err.join(" | ").slice(0, 120) + ")");
  await ctx.close();
};
/* (1b) la planimetria è stata TOLTA nel cloud da un altro dispositivo: il lavoro si può ripristinare con la planimetria di adesso (con conferma);
   se si annulla la conferma la proposta non si consuma */
scenari.riprenditolta = async () => {
  console.log("RIPRENDI-2: planimetria tolta altrove; «Riprendi» annullato e poi confermato");
  const db = new Db(); const { ctx, A, nA } = await preparaConflittoQuota(db);
  db.esterno({ venue_image: null }); db.offline.delete("A"); await onlineInvariato(db, A); await ricarica(A, db); await dorme(1500);
  ok(await offertaVisibile(A), "la proposta compare (la planimetria di adesso è nessuna)");
  const righe = db.rows.length; db.log.length = 0; await spiaToast(A);
  await A.evaluate(() => document.getElementById("recuperoSi").click());
  const m1 = await rispondi(A, "no", 5000).catch(() => null); await dorme(800);
  ok(m1 !== null && /planimetria/i.test(m1), "«Riprendi» chiede conferma e dice che la planimetria è cambiata: «" + String(m1).slice(0, 110) + "»");
  const t1 = await toasts(A); ok(!/apri prima quel progetto/i.test(t1), "nessun messaggio sbagliato «apri prima quel progetto» («" + t1.slice(0, 80) + "»)");
  const p1 = await puntoUscita(A); ok(p1.length === 1 && p1[0].offerto === false, "annullata la conferma la proposta NON si consuma (" + JSON.stringify(p1) + ")");
  ok(nuoveScritture(db).length === 0, "annullato: nessuna scrittura online");
  await onlineInvariato(db, A); await ricarica(A, db); await dorme(1500);
  ok(await offertaVisibile(A), "al ricarico la proposta si ripresenta");
  await A.evaluate(() => document.getElementById("recuperoSi").click());
  await rispondi(A, "ok", 5000).catch(() => null); await dorme(1500);
  await A.evaluate(() => new Promise((r) => flushCloudAutosave(() => r()))); await dorme(2000);
  const a = await A.evaluate(() => ({ cid: window.__cloud.currentId(), n: state.items.length, img: !!venueImageBundleSig() }));
  ok(a.cid === PID && a.n === nA && a.img === false, "dopo il sì il lavoro è tornato nel suo progetto con la planimetria di adesso (nessuna) (" + JSON.stringify(a) + ")");
  ok(db.rows.length === righe && db.nItems() === nA && db.riga().venue_image === null, "cloud: lavoro salvato, la planimetria tolta non torna, nessun doppione (" + db.rows.length + " righe, " + db.nItems() + "/" + nA + ")");
  const p2 = await puntoUscita(A); ok(p2.length === 1 && p2[0].offerto === true, "riuscito il ripristino la proposta è consumata, il punto resta (" + JSON.stringify(p2) + ")");
  ok(A.__err.length === 0, "nessun errore JS (" + A.__err.join(" | ").slice(0, 120) + ")");
  await ctx.close();
};
/* (2) slot SOLO LOCALE (progetto mai online) + link ?p=<altro progetto>: la guardia `cloudCurrentId` di documentoAlSicuro deve far chiedere */
scenari.linklocale = async () => {
  console.log("LINK-LOCALE: lo slot ha un progetto mai online; scheda nuova con ?p=<altro progetto>");
  const db = new Db(); db.seed("Prova", 1); secondo(db); const ctx = await contesto(db);
  const A = await scheda(ctx, "A"); await dorme(500);
  await A.evaluate(() => { const s = JSON.parse(localStorage.getItem(LS_KEY)); delete s._local; const st = s.variants ? s.variants[0].state : s; st.titolo = "Solo mio"; st.items.push({ id: "z1", type: "wedge", x: 500, y: 500, rot: 0 }, { id: "z2", type: "wedge", x: 600, y: 500, rot: 0 }); localStorage.setItem(LS_KEY, JSON.stringify(s)); localStorage.removeItem(LS_KEY + "_cloudid"); });
  await A.close(); db.log.length = 0;
  const B = await schedaConLink(ctx, "B", db); const b = await statoLink(B);
  ok(b.modale !== null && b.cid !== PID2 && b.t === "Solo mio", "il progetto solo locale non si sostituisce in silenzio: domanda e progetto di prima (" + JSON.stringify(b) + ")");
  ok(nuoveScritture(db).length === 0, "prima del sì nessuna scrittura sul cloud (" + JSON.stringify(nuoveScritture(db).map((l) => l.op + ":" + (l.chiavi || []).join("/"))) + ")");
  await rispondi(B, "ok"); await dorme(2500); const c = await statoLink(B);
  ok(c.cid === PID2 && c.t === "Altro", "dopo il sì si apre il progetto del link (" + JSON.stringify(c) + ")");
  const p = await B.evaluate(() => JSON.parse(localStorage.getItem("stageplot_versions") || "[]").map((v) => v.name));
  ok(p.some((n) => /Prima di aprire/.test(n)), "resta il punto di recupero del lavoro locale (" + JSON.stringify(p) + ")");
  await ctx.close();
};

/* (3) DUE schede in conflitto con lavoro diverso, chiuse una dopo l'altra: il punto della seconda NON cancella quello della prima (prima c'era un solo punto
   «conflitto» per browser). Nessuno dei due si perde; si propongono uno alla volta. */
scenari.dueconflitti = async () => {
  console.log("DUE-CONFLITTI: schede A e C in conflitto con lavoro diverso, chiuse una dopo l'altra");
  const db = new Db(); db.seed("Prova", 1); secondo(db); const ctx = await contesto(db);
  const A = await scheda(ctx, "A"), C = await scheda(ctx, "C"); db.offline.add("A"); db.offline.add("C");
  await aggiungi(A, 2); await aggiungi(C, 4); await dorme(1500);
  const B = await ctx.newPage(); await B.addInitScript(() => { window.__scheda = "B"; }); await B.goto("https://stageplot.it/app/?p=" + PID2, { waitUntil: "load" });
  await B.waitForFunction(() => window.__cloudAuthResolved === true, null, { timeout: 15000 }); await dorme(800);
  await B.evaluate(() => { addItem("wedge", { x: 800, y: 500 }); }); await B.evaluate(() => new Promise((r) => flushCloudAutosave(() => r()))); await dorme(1500);
  ok(await A.evaluate(() => !!window.__localConflict) && await C.evaluate(() => !!window.__localConflict), "A e C sono in conflitto");
  await aggiungi(A, 3); await aggiungi(C, 5); await dorme(1000);
  const nA = await A.evaluate(() => state.items.length), nC = await C.evaluate(() => state.items.length); ok(nA !== nC, "lavoro diverso nelle due schede (" + nA + " / " + nC + ")");
  await B.close(); await A.goto("about:blank"); await dorme(800); await C.goto("about:blank"); await dorme(800);
  const D = await ctx.newPage(); D.__err = []; D.on("pageerror", (e) => D.__err.push(e.message)); await D.addInitScript(() => { window.__scheda = "D"; });
  db.offline.delete("A"); db.offline.delete("C"); await onlineInvariato(db, D); await ricarica(D, db); await dorme(1500);
  const punti = await puntoUscita(D); const ns = punti.map((x) => x.n).sort((a, b) => a - b);
  ok(punti.length === 2 && ns[0] === Math.min(nA, nC) && ns[1] === Math.max(nA, nC), "i due punti col lavoro delle due schede ci sono entrambi (" + JSON.stringify(punti) + ")");
  ok(await offertaVisibile(D), "la proposta compare");
  await D.evaluate(() => document.getElementById("recuperoNo").click()); await dorme(500);
  await onlineInvariato(db, D); await ricarica(D, db); await dorme(1500);
  ok(await offertaVisibile(D), "dopo «Non ora» sul primo, al ricarico si propone anche l'altro lavoro");
  ok(D.__err.length === 0, "nessun errore JS (" + D.__err.join(" | ").slice(0, 120) + ")");
  await ctx.close();
};
/* (3c) la STESSA scheda in conflitto esce due volte («Lasciare il sito?» → Resta → altro lavoro → esce): un punto solo, il più recente. Prima della
   correzione (rilettura #386) restava anche il vecchio: dopo «Riprendi» del nuovo veniva riproposto e, ripreso, riportava online lo stato vecchio. */
scenari.stessascheda = async () => {
  console.log("STESSA-SCHEDA: prima uscita annullata («Resta»), poi lavoro in più e uscita vera");
  const db = new Db(); db.seed("Prova", 1); secondo(db); const ctx = await contesto(db);
  const A = await scheda(ctx, "A"); db.offline.add("A");
  await aggiungi(A, 2); await dorme(1500);
  const B = await ctx.newPage(); await B.addInitScript(() => { window.__scheda = "B"; }); await B.goto("https://stageplot.it/app/?p=" + PID2, { waitUntil: "load" });
  await B.waitForFunction(() => window.__cloudAuthResolved === true, null, { timeout: 15000 }); await dorme(800);
  await B.evaluate(() => { addItem("wedge", { x: 800, y: 500 }); }); await B.evaluate(() => new Promise((r) => flushCloudAutosave(() => r()))); await dorme(1500);
  ok(await A.evaluate(() => !!window.__localConflict), "A è in conflitto");
  await aggiungi(A, 1); await dorme(500);
  let dialoghi = 0; A.on("dialog", (d) => { dialoghi++; d.dismiss().catch(() => {}); });
  await A.close({ runBeforeUnload: true }); await dorme(1500);
  ok(!A.isClosed() && dialoghi >= 1, "il browser ha chiesto «Lasciare il sito?» e l'utente è rimasto (" + dialoghi + ")");
  await aggiungi(A, 3); await dorme(500); const n2 = await A.evaluate(() => state.items.length);
  await B.close(); A.removeAllListeners("dialog"); A.on("dialog", (d) => d.accept().catch(() => {}));
  await A.goto("about:blank"); await dorme(800);
  const D = await ctx.newPage(); D.__err = []; D.on("pageerror", (e) => D.__err.push(e.message)); await D.addInitScript(() => { window.__scheda = "D"; });
  db.offline.delete("A"); await onlineInvariato(db, D); await ricarica(D, db); await dorme(1500);
  const punti = await puntoUscita(D);
  ok(punti.length === 1 && punti[0].n === n2, "un punto solo, con l'ultimo lavoro della scheda (" + JSON.stringify(punti) + ", atteso " + n2 + ")");
  ok(await offertaVisibile(D), "la proposta compare");
  await D.evaluate(() => document.getElementById("recuperoSi").click()); await rispondi(D, "ok", 8000).catch(() => null); await dorme(1500);
  await D.evaluate(() => new Promise((r) => flushCloudAutosave(() => r()))); await dorme(1500);
  ok(db.nItems() === n2, "il lavoro più recente è online (" + db.nItems() + "/" + n2 + ")");
  await onlineInvariato(db, D); await ricarica(D, db); await dorme(1500);
  ok(!(await offertaVisibile(D)), "al ricarico non si ripropone niente (" + JSON.stringify(await puntoUscita(D)) + ")");
  ok(D.__err.length === 0, "nessun errore JS (" + D.__err.join(" | ").slice(0, 120) + ")");
  await ctx.close();
};
/* (25/12) SOLO IN RAM: due schede, due progetti, rete giù. Eventi veri del browser: secondo piano, ricarica, rete che torna */
scenari.soloram = async () => {
  console.log("SOLO-IN-RAM: A tiene lo spazio locale, B (altro progetto) lavora a rete giù: punto, avviso all'uscita, proposta nel progetto giusto");
  const db = new Db(); db.seed("Prova", 1); secondo(db); const ctx = await contesto(db);
  const A = await scheda(ctx, "A"); const B = await ctx.newPage(); B.__dialoghi = 0; B.on("dialog", (d) => { B.__dialoghi++; d.accept().catch(() => {}); });
  await B.addInitScript(() => { window.__scheda = "B"; }); await B.goto("https://stageplot.it/app/?p=" + PID2, { waitUntil: "load" });
  await B.waitForFunction(() => window.__cloudAuthResolved === true, null, { timeout: 15000 }); await dorme(1500);
  db.offline.add("A"); db.offline.add("B"); await aggiungi(A, 1); await dorme(800); await aggiungi(B, 4); const n = await B.evaluate(() => state.items.length);
  const nei = () => A.evaluate(() => Math.max(0, ...loadVersions().filter((v) => v.ram === true).map((v) => JSON.parse(v.data).variants[0].state.items.length)));
  await B.evaluate(() => { Object.defineProperty(document, "hidden", { configurable: true, get: () => true }); document.dispatchEvent(new Event("visibilitychange")); });
  ok((await nei()) === n, "in secondo piano il punto c'è subito (" + (await nei()) + "/" + n + ")");
  await B.reload({ waitUntil: "load" }); await dorme(1500); ok(B.__dialoghi === 1, "alla ricarica il browser chiede (" + B.__dialoghi + ")");
  ok((await nei()) === n, "il punto resta, col lavoro intero");
  db.offline.clear(); const C = await ctx.newPage(); await C.addInitScript(() => { window.__scheda = "C"; }); await ricarica(C, db); await dorme(1500);
  ok(await C.evaluate(() => !!document.getElementById("recuperoOfferta")), "tornata la rete, la proposta compare");
  await C.evaluate(() => document.getElementById("recuperoSi").click()); for (let i = 0; i < 2; i++) { await dorme(1500); await rispondi(C, "ok", 4000).catch(() => null); }
  await dorme(1500); await C.evaluate(() => new Promise((r) => flushCloudAutosave(() => r()))); await dorme(1500);
  const r2 = db.rows.find((r) => r.id === PID2);
  ok(r2.data.variants[0].state.items.length === n && db.rows.length === 2, "il lavoro è online nel SUO progetto, nessun doppione (" + r2.data.variants[0].state.items.length + "/" + n + ", righe " + db.rows.length + ")");
  await ctx.close();
};
/* (3c, 25/12) conflitto sullo STESSO progetto, pagina che muore SENZA beforeunload (iPhone, crash): il punto si scriveva solo lì */
const lavoroNeiPunti = (p) => p.evaluate(() => Math.max(0, ...loadVersions().map((v) => JSON.parse(v.data).variants[0].state.items.length)));
async function conflittoStessoProgetto() {
  const db = new Db(); db.seed("Prova", 1); secondo(db); const ctx = await contesto(db);
  const A = await scheda(ctx, "A"); db.offline.add("A"); await aggiungi(A, 2); await dorme(1500);
  const B = await ctx.newPage(); await B.addInitScript(() => { window.__scheda = "B"; }); await B.goto("https://stageplot.it/app/?p=" + PID2, { waitUntil: "load" });
  await B.waitForFunction(() => window.__cloudAuthResolved === true, null, { timeout: 15000 }); await dorme(800);
  await B.evaluate(() => { addItem("wedge", { x: 800, y: 500 }); }); await B.evaluate(() => new Promise((r) => flushCloudAutosave(() => r()))); await dorme(1500);
  ok(await A.evaluate(() => !!window.__localConflict), "A è in conflitto");
  await aggiungi(A, 3); const n = await A.evaluate(() => state.items.length);
  return { db, ctx, A, B, n };
}
const muore = async (ctx, p) => {   /* nessun evento d'uscita: in Chromium il processo cade; altrove si chiude senza beforeunload */
  if (ctx.browser().browserType().name() === "chromium") { const c = await ctx.newCDPSession(p); c.send("Page.crash").catch(() => {}); await dorme(1200); }
  else await p.close();
};
scenari.conflittomuore = async () => {
  console.log("CONFLITTO-MUORE: conflitto sullo stesso progetto, altro lavoro, la pagina muore dopo 4 s senza eventi d'uscita");
  const { db, ctx, A, B, n } = await conflittoStessoProgetto(); await dorme(4500);
  ok((await lavoroNeiPunti(B)) === n, "il lavoro fatto dopo il conflitto è già in un punto (" + (await lavoroNeiPunti(B)) + "/" + n + ")");
  ok(await B.evaluate(() => loadVersions().filter((v) => v.vivo === true).length === 1), "un punto solo per la scheda");
  await muore(ctx, A); db.log.length = 0; const D = await ctx.newPage(); await D.addInitScript(() => { window.__scheda = "D"; });
  await ricarica(D, db); ok((await lavoroNeiPunti(D)) === n, "dopo la morte della pagina il lavoro è nei Punti di ripristino (" + (await lavoroNeiPunti(D)) + "/" + n + ")");
  await ctx.close();
};
scenari.conflittonascosta = async () => {
  console.log("CONFLITTO-NASCOSTA: la pagina va in secondo piano subito dopo la modifica (iPhone): si scrive senza aspettare");
  const { ctx, A, B, n } = await conflittoStessoProgetto();
  await A.evaluate(() => { Object.defineProperty(document, "hidden", { configurable: true, get: () => true }); document.dispatchEvent(new Event("visibilitychange")); });
  ok((await lavoroNeiPunti(B)) === n, "in secondo piano il punto c'è subito (" + (await lavoroNeiPunti(B)) + "/" + n + ")");
  await ctx.close();
};
/* (25/12) lo spazio locale è di A con modifiche in sospeso e B apre un TERZO progetto: non è un conflitto (nessuno ha toccato quello di B) */
scenari.terzo = async () => {
  console.log("TERZO PROGETTO: A senza rete con modifiche nello spazio locale, B (su un altro) ne apre un terzo");
  const db = new Db(); db.seed("Prova", 1); secondo(db); const PID3 = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  const z = JSON.parse(JSON.stringify(db.rows[1])); z.id = PID3; z.title = "Terzo"; z.data.variants[0].state.titolo = "Terzo"; db.rows.push(z);
  const ctx = await contesto(db); const A = await scheda(ctx, "A"); const B = await schedaConLink(ctx, "B", db);
  db.offline.add("A"); await aggiungi(A, 1); await dorme(1200);
  await B.evaluate((id) => window.__cloud.open(id), PID3); await rispondi(B, "ok", 6000).catch(() => null); await dorme(2500);
  const b = await info(B); ok(b.titolo === "Terzo" && !b.barra, "B apre il terzo senza il falso «un'altra scheda ha modificato» (" + b.titolo + ", barra " + b.barra + ")");
  const slot = () => A.evaluate(() => (JSON.parse(localStorage.getItem("stageplot_v1"))._local || {}));
  ok((await slot()).cloudId !== PID3 && (await slot()).cloudPending === true, "lo spazio locale resta ad A, con le sue modifiche in sospeso");
  await aggiungi(B, 3); await B.evaluate(() => new Promise((r) => flushCloudAutosave(() => r()))); await dorme(1500);
  const n = await B.evaluate(() => state.items.length); const r3 = db.rows.find((r) => r.id === PID3);
  ok(r3.data.variants[0].state.items.length === n && !(await info(B)).barra, "e quello che B fa sul terzo va online (" + r3.data.variants[0].state.items.length + "/" + n + ")");
  ok((await info(B)).versioni.every((v) => !/non salvat/i.test(v)), "senza lasciare punti di recupero inutili (" + (await info(B)).versioni.join(" | ") + ")");
  await ctx.close();
};
/* (25/12) i bassi della terza lettura di #494: tastiera, progetto nel Cestino, progetto bloccato, sessione caduta, fili di uscita */
async function conPunto(prima) {
  const db = new Db(); db.seed("Prova", 1); const ctx = await contesto(db); const A = await scheda(ctx, "A");
  await aggiungi(A, 3); const n = await A.evaluate(() => state.items.length); await A.evaluate(() => saveVersion("PUNTO"));
  await A.evaluate(() => { state.items.pop(); save(); }); await A.evaluate(() => new Promise((r) => flushCloudAutosave(() => r()))); await dorme(800);
  if (prima) { await prima(db); await ricaricaSemplice(A); }
  return { db, ctx, A, n };
}
const ripristina = (A) => A.evaluate(() => restoreVersion(loadVersions().findIndex((v) => v.name === "PUNTO")));
const aperta = (A) => A.evaluate(() => { const m = document.getElementById("confirmModal"); return !!m && !m.hidden; });
scenari.bassiinvio = async () => {
  console.log("BASSI-2: online più recente, «Annulla» a fuoco: Invio non ripristina");
  const { db, ctx, A, n } = await conPunto(); db.rows[0].updated_at = db.now();
  await ripristina(A); await dorme(1200); ok(await aperta(A), "la conferma c'è"); await A.keyboard.press("Enter"); await dorme(800);
  ok((await A.evaluate(() => state.items.length)) === n - 1 && !(await aperta(A)), "Invio = il tasto col fuoco: niente ripristino");
  await ctx.close();
};
scenari.bassicestino = async () => {
  console.log("BASSI-3: il progetto aperto è finito nel Cestino altrove: il ripristino torna come progetto nuovo");
  const { db, ctx, A, n } = await conPunto(); db.rows[0].deleted_at = db.now(); db.rows[0].updated_at = db.now();
  const prima = db.rows[0].data.variants[0].state.items.length;
  await ripristina(A); await rispondi(A, "ok", 6000); await dorme(2500); await A.evaluate(() => new Promise((r) => flushCloudAutosave(() => r()))); await dorme(1500);
  const nuovo = db.rows.filter((r) => !r.deleted_at);
  ok(nuovo.length === 1 && nuovo[0].data.variants[0].state.items.length === n, "è un progetto nuovo, fuori dal Cestino (" + nuovo.length + ")");
  ok(db.rows[0].data.variants[0].state.items.length === prima, "quello nel Cestino resta com'era");
  await ctx.close();
};
scenari.bassibloccato = async () => {
  console.log("BASSI-5: punto di un progetto bloccato: il ripristino non finge di riuscire");
  const { db, ctx, A, n } = await conPunto(); secondo(db);
  await A.evaluate((id) => window.__cloud.open(id), PID2); await rispondi(A, "ok", 6000).catch(() => null); await dorme(2000);
  db.rows[0].is_locked = true; db.rows[0].updated_at = db.now();
  await A.evaluate(() => { if (!versEdit) toggleVersionEdit(); rigaRipristina(loadVersions().findIndex((v) => v.name === "PUNTO")); });
  await rispondi(A, "ok", 6000).catch(() => null); await dorme(2500);   /* «Aprire il progetto?» */
  const t = await A.evaluate(() => (document.getElementById("cloudToast") || {}).textContent || "");
  ok(!(await aperta(A)) && /sbloccalo/i.test(t), "aperto il progetto bloccato, lo dice invece di chiedere conferma (" + t.slice(0, 60) + ")");
  ok((await A.evaluate(() => state.items.length)) === n - 1, "e non cambia niente");
  await ctx.close();
};
scenari.bassisessione = async () => {
  console.log("BASSI-8: nessuna riga e nessun errore, ma la sessione non c'è più: non è «progetto sparito»");
  const { db, ctx, A } = await conPunto(); const rev = () => A.evaluate((id) => new Promise((r) => window.__cloud.revOnline(id, r)), PID);
  const via = db.rows.splice(0, 1);
  ok((await rev()) === "sparito", "con la sessione, niente riga = non c'è più");
  await A.evaluate(() => { window.supabase.createClient().auth.getSession = () => Promise.resolve({ data: { session: null }, error: null }); });
  ok((await rev()) === null, "senza sessione non si sa");
  db.rows.push(...via); await ctx.close();
};
scenari.bassifili = async () => {
  console.log("BASSI-9: i fili di uscita e di ripresa, provati dal comportamento");
  const db = new Db(); db.seed("Prova", 1); secondo(db); const ctx = await contesto(db);
  const A = await scheda(ctx, "A"); const B = await schedaConLink(ctx, "B", db);
  db.offline.add("A"); db.offline.add("B"); await aggiungi(A, 1); await dorme(800); await aggiungi(B, 4);
  const ram = () => B.evaluate(() => loadVersions().filter((v) => v.ram === true).length);
  const togli = () => B.evaluate(() => localStorage.setItem("stageplot_versions", "[]"));
  await dorme(500); await togli(); await B.evaluate(() => window.dispatchEvent(new Event("beforeunload", { cancelable: true }))); ok((await ram()) === 1, "beforeunload scrive il punto");
  await togli(); await B.evaluate(() => window.dispatchEvent(new Event("pagehide"))); ok((await ram()) === 1, "pagehide scrive il punto");
  db.offline.delete("A"); await A.evaluate(() => new Promise((r) => flushCloudAutosave(() => r()))); await dorme(2000);
  const n = await B.evaluate(() => state.items.length);
  const slot = await B.evaluate(() => JSON.parse(localStorage.getItem("stageplot_v1")));
  ok(slot._local.cloudId === PID2 && slot.variants[0].state.items.length === n, "A al sicuro: il lavoro di B va nello spazio locale senza toccare niente (" + (slot.variants[0].state.items.length) + "/" + n + ")");
  await ctx.close();
};
/* (25/12, quarta rilettura) un documento NUOVO con lo spazio locale di un'altra scheda in sospeso non è in conflitto con nessuno */
async function conSospeso() {
  const db = new Db(); db.seed("Prova", 1); secondo(db); const ctx = await contesto(db);
  const A = await scheda(ctx, "A"); const B = await schedaConLink(ctx, "B", db);
  db.offline.add("A"); await aggiungi(A, 1); await dorme(1200);
  return { db, ctx, A, B };
}
const nasceOnline = async (B, db, come) => {
  await rispondi(B, "ok", 3000).catch(() => null); await dorme(1500); await aggiungi(B, 2); await dorme(800);
  await B.evaluate(() => new Promise((r) => flushCloudAutosave(() => r()))); await dorme(2500);
  const n = await B.evaluate(() => state.items.length), conf = await B.evaluate(() => !!window.__localConflict);
  const riga = db.rows[2] && db.rows[2].data.variants ? db.rows[2].data.variants[0].state.items.length : db.rows[2] && db.rows[2].data.items.length;
  ok(!conf && db.rows.length === 3 && riga === n, come + ": nessun falso conflitto, il progetto nuovo nasce online (conflitto " + conf + ", righe " + db.rows.length + ", " + riga + "/" + n + ")");
  const a = await B.evaluate(() => (JSON.parse(localStorage.getItem("stageplot_v1"))._local || {}));
  ok(a.cloudPending === true && a.cloudId === db.rows[0].id, come + ": lo spazio locale resta ad A con le sue modifiche");
};
scenari.quartanuovo = async () => {
  console.log("QUARTA-NUOVO: «Nuovo» con lo spazio locale di un'altra scheda in sospeso");
  const { db, ctx, B } = await conSospeso(); await B.evaluate(() => { beginNewDocument(null, {}); }); await nasceOnline(B, db, "Nuovo"); await ctx.close();
};
scenari.quartaimporta = async () => {
  console.log("QUARTA-IMPORTA: «Importa» con lo spazio locale di un'altra scheda in sospeso, poi un conflitto VERO");
  const { db, ctx, B } = await conSospeso();
  await B.evaluate(() => { const d = JSON.parse(docToJSON()); if (d.variants) d.variants[0].state.titolo = "Importato"; else d.titolo = "Importato"; importProject(JSON.stringify(d)); });
  await nasceOnline(B, db, "Importa");
  /* controprova: il progetto nato qui, modificato altrove, continua a dare il conflitto */
  const id = db.rows[2].id; const C = await ctx.newPage(); await C.addInitScript(() => { window.__scheda = "C"; }); await C.goto("https://stageplot.it/app/?p=" + id, { waitUntil: "load" });
  await C.waitForFunction(() => window.__cloudAuthResolved === true, null, { timeout: 15000 }); await dorme(1500); await rispondi(C, "ok", 8000).catch(() => null); await dorme(2500);   /* C parte dallo spazio di A: «Aprire il progetto?» */
  ok((await C.evaluate(() => window.__cloud.currentId())) === id, "la seconda scheda è sul progetto nato qui");
  const marca = (p, nome) => p.evaluate((n) => { addItem("wedge", { x: 700, y: 400 }); state.items[state.items.length - 1].label = n; save(); }, nome);
  const salva = (p) => p.evaluate(() => new Promise((r) => { flushCloudAutosave(() => r()); setTimeout(r, 6000); }));
  const conflittiDiB = () => B.evaluate(() => loadVersions().filter((v) => /^Conflitto/.test(v.name) && v.data.includes("Importato")).length);   /* i punti sono di tutte le schede: qui contano quelli del progetto di B */
  await marca(C, "DI_C"); await salva(C); await dorme(1500);
  ok(JSON.stringify(db.rows[2].data).includes('"DI_C"'), "l'altra scheda ha salvato");
  await marca(B, "DI_B"); await salva(B); await dorme(2000);   /* B può accorgersene già al salvataggio dell'altra: conta che non sovrascriva */
  ok(JSON.stringify(db.rows[2].data).includes('"DI_C"') && (await conflittiDiB()) === 1, "controprova: B non sovrascrive, va in conflitto (" + (await conflittiDiB()) + ")");
  await ctx.close();
};
scenari.quartacestino = async () => {
  console.log("QUARTA-CESTINO: ripristino di un progetto nel Cestino con lo spazio di un'altra scheda in sospeso");
  const { db, ctx, B } = await conSospeso();
  await aggiungi(B, 3); const n = await B.evaluate(() => state.items.length); await B.evaluate(() => { saveVersion("PUNTO"); state.items.pop(); save(); });
  await B.evaluate(() => new Promise((r) => flushCloudAutosave(() => r()))); await dorme(1500);
  db.rows[1].deleted_at = db.now(); db.rows[1].updated_at = db.now();
  await B.evaluate(() => restoreVersion(loadVersions().findIndex((v) => v.name === "PUNTO"))); await rispondi(B, "ok", 6000).catch(() => null); await dorme(2500);
  await B.evaluate(() => new Promise((r) => flushCloudAutosave(() => r()))); await dorme(2500);
  const conf = await B.evaluate(() => !!window.__localConflict), r = db.rows[2];
  ok(!conf && !!r && r.data.variants[0].state.items.length === n, "nessun falso conflitto, torna online come progetto nuovo (conflitto " + conf + ", righe " + db.rows.length + ")");
  await ctx.close();
};
/* (25/12, quinta rilettura) documento nuovo già scritto nello spazio, senza id, rete giù: un'altra scheda aperta da lì lo modifica → conflitto VERO */
scenari.verosenzaid = async () => {
  console.log("VERO-SENZA-ID: documento nuovo senza rete in due schede");
  const db = new Db(); db.seed("Prova", 1); const ctx = await contesto(db); const B = await scheda(ctx, "B");
  db.offline.add("B"); db.offline.add("C");
  await B.evaluate(() => { beginNewDocument({ titolo: "NB", luogo: "", stage: { w: 1200, d: 800, blocks: [{ x: 0, y: 0, w: 1200, d: 800 }] }, items: [], inputs: [], outputs: [] }, {}); });
  await rispondi(B, "ok", 3000).catch(() => null); await dorme(400); await aggiungi(B, 1); await dorme(400);
  const C = await ctx.newPage(); await C.addInitScript(() => { window.__scheda = "C"; }); await ricarica(C, db);
  ok((await info(C)).titolo === "NB", "la seconda scheda parte dal documento nuovo");
  await aggiungi(C, 1); await dorme(800); await aggiungi(B, 1); await dorme(1500);
  ok(await B.evaluate(() => window.__localConflict === true), "B va in conflitto, non lo tace");
  await ctx.close();
};
/* (3b) i punti di recupero di un lavoro non ancora ripreso non vengono potati dal tetto di 30 punti (la potatura toglie i più vecchi: erano proprio loro) */
scenari.puntiprotetti = async () => {
  console.log("PUNTI-PROTETTI: 40 punti nuovi dopo un punto d'uscita non ancora ripreso");
  const db = new Db(); db.seed("Prova", 1); const ctx = await contesto(db); const A = await scheda(ctx, "A");
  const r = await A.evaluate(() => {
    const vs = JSON.parse(localStorage.getItem("stageplot_versions") || "[]");
    vs.push({ name: RECUPERO_NOME, date: 1000, tipo: "conflitto", uscita: true, cloudId: window.__cloud.currentId(), uid: uidAccountCorrente(), data: docToJSON() });
    localStorage.setItem("stageplot_versions", JSON.stringify(vs));
    /* contenuti diversi: dal 23/12 (#387) un punto identico al precedente lo sostituisce e 40 copie uguali non arriverebbero mai al tetto */
    for (let i = 0; i < 40; i++) { state.titolo = "Prova " + i; saveVersion("Punto " + i, true); }
    const tutti = loadVersions(); const oltre = tutti.length;   /* nessuno è online: il tetto si supera (30/12) */
    tutti.forEach((v) => { if (!v.tipo) v.online = 1; }); localStorage.setItem("stageplot_versions", JSON.stringify(tutti)); state.titolo = "Ultimo"; saveVersion("Ultimo", true);
    const dopo = JSON.parse(localStorage.getItem("stageplot_versions") || "[]");
    return { oltre, tot: dopo.length, uscita: dopo.filter((v) => v.uscita === true && v.date === 1000).length };
  });
  ok(r.uscita === 1 && r.oltre >= 41 && r.tot <= 31 && r.tot >= 30, "il punto d'uscita non ripreso resta, mai online = il tetto si supera, arrivati online si torna a 30 (" + JSON.stringify(r) + ")");
  await ctx.close();
};


/* ===== SEGUITI della #381 (23/12/2026, rilettura PR381): id pendente che non si spegne, cambio di account, risposta tardiva dopo il guardiano ===== */
const ALTRO_UID = "22222222-2222-4222-8222-222222222222";
const idSlot = (p) => p.evaluate(() => { try { return JSON.parse(localStorage.getItem("stageplot_v1"))._local.insertId || null; } catch (e) { return "err"; } });
async function nuovaConRispostaPersa(db, ctx) {   /* documento NUOVO, INSERT arrivato al server ma risposta persa: lo slot ricorda l'id; poi si ricarica la scheda */
  let A = await nuovaScheda(ctx, "A"); await aggiungi(A, 2); db.dropNextInsert = true; await salvaOra(A); await dorme(600);
  const X = righeProg(db, "insert")[0].id; return { A, X };
}
const ricaricaSemplice = async (A) => { await A.reload({ waitUntil: "load" }); await A.waitForFunction(() => window.__cloudAuthResolved === true, null, { timeout: 15000 }); await dorme(1500); };
const attendiStato = (A, stato, ms = 8000) => A.waitForFunction((s) => window.__docStateUltimo === s, stato, { timeout: ms }).then(() => true, () => false);
scenari.a109 = async () => {
  console.log("A1-06e: l'id dello slot collide con una riga che il nostro account NON vede (altro account, RLS) → il tentativo dopo usa un id NUOVO e va online, senza ripetere all'infinito lo stesso id");
  let db = new Db(); let ctx = await contesto(db); let { A, X } = await nuovaConRispostaPersa(db, ctx);
  db.occulti.push(...db.rows.splice(0));   /* ora X «appartiene a un altro»: esiste ma non si legge */
  await ricaricaSemplice(A);
  for (let i = 0; i < 8 && !db.rows.length; i++) { await A.evaluate(() => cloudAutosaveNow()); await dorme(900); }   /* l'autosave del boot e questi giri: ogni tentativo che manda l'id dello slot viene rifiutato (23505) */
  await attendiStato(A, "online", 6000);
  const ins = righeProg(db, "insert"), ci = await chip(A);
  ok(ins.filter((l) => l.id === X).length >= 2, "dopo la ricarica l'id dello slot è stato davvero provato e rifiutato (23505): " + ins.map((l) => (l.id || "-").slice(0, 8)).join(", "));
  ok(ins[ins.length - 1].id !== X, "poi il tentativo dopo manda un id NUOVO (" + ins[ins.length - 1].id.slice(0, 8) + " ≠ " + X.slice(0, 8) + ")");
  ok(db.rows.length === 1 && db.rows[0].data.variants[0].state.items.length === 2 && ci.stato === "online", "il progetto è online con i 2 elementi (" + db.rows.length + " righe, stato «" + ci.stato + "»)");
  ok(await A.evaluate(() => window.__bootInsert === null), "l'id pendente dello slot è spento"); await ctx.close();

  console.log("A1-06f: difesa in profondità — la riga con quell'id è LEGGIBILE ma di un altro account (senza RLS): non si adotta e non si scrive sopra");
  db = new Db(); ctx = await contesto(db); ({ A, X } = await nuovaConRispostaPersa(db, ctx));
  db.rows[0].user_id = ALTRO_UID; const altra = JSON.stringify(db.rows[0]);   /* la riga di un altro, che il banco (senza RLS) lascia leggere */
  await ricaricaSemplice(A); await salvaOra(A); await dorme(500);
  await A.evaluate(() => cloudAutosaveNow()); await attendiStato(A, "online", 6000);
  ok(JSON.stringify(db.rows.find((r) => r.id === X)) === altra, "la riga dell'altro account è intatta (nessun UPDATE sopra di lei)");
  ok(db.rows.length === 2 && db.rows.some((r) => r.id !== X && r.user_id !== ALTRO_UID), "il nostro lavoro è in una riga sua, con un id nuovo (" + db.rows.length + " righe)"); await ctx.close();

  console.log("A1-06g: dopo l'adozione dell'id dello slot l'id pendente si spegne: se poi la riga sparisce dal cloud, il progetto rinasce con un id nuovo");
  db = new Db(); ctx = await contesto(db); ({ A, X } = await nuovaConRispostaPersa(db, ctx));
  await ricaricaSemplice(A); await salvaOra(A); await attendiStato(A, "online", 6000);
  ok(db.rows.length === 1 && db.rows[0].id === X && (await A.evaluate(() => window.__bootInsert === null)), "adottata la riga X; l'id pendente è spento");
  db.rows.length = 0; await aggiungi(A, 1); db.log.length = 0; await salvaOra(A); await attendiStato(A, "online", 6000); await dorme(300);
  const ins2 = righeProg(db, "insert");
  ok(ins2.length === 1 && ins2[0].id !== X && db.rows.length === 1, "il progetto rinato ha un id nuovo, non quello vecchio dello slot (" + ins2.map((l) => (l.id || "-").slice(0, 8)).join(",") + ")"); await ctx.close();

  console.log("A1-06h: cambio di ACCOUNT con un INSERT pendente nello slot → il nuovo account usa un id nuovo, mai quello dell'altro");
  db = new Db(); ctx = await contesto(db); ({ A, X } = await nuovaConRispostaPersa(db, ctx));
  await ctx.addInitScript((u) => { try { if (localStorage.getItem("__cambiaUid") !== "1") return; localStorage.removeItem("__cambiaUid"); const v = JSON.parse(localStorage.getItem("stageplot_v1")); v._local.insertUid = u; localStorage.setItem("stageplot_v1", JSON.stringify(v)); } catch (e) {} }, ALTRO_UID);
  await A.evaluate(() => localStorage.setItem("__cambiaUid", "1"));   /* al prossimo caricamento lo slot risulta di un ALTRO account (la pagina lo riscrive allo scarico: si cambia dopo) */
  await ricaricaSemplice(A); await salvaOra(A); await attendiStato(A, "online", 6000); await dorme(500);
  const ins3 = righeProg(db, "insert");
  ok(ins3.length >= 2 && ins3.filter((l) => l.id === X).length === 1, "dopo il cambio di account nessun INSERT riusa l'id dello slot dell'altro (" + ins3.map((l) => (l.id || "-").slice(0, 8)).join(",") + ", slot " + X.slice(0, 8) + ")");
  ok(db.rows.length === 2, "il progetto di prima (X) non è toccato e il lavoro del nuovo account è in una riga sua (" + db.rows.length + " righe)"); await ctx.close();
};
scenari.a110 = async () => {
  const E = (code, message, status, op = "update") => ({ op, status, error: { code, message, details: "", hint: "" } });
  console.log("A1-05c: la risposta di un tentativo chiuso dal guardiano arriva TARDI (dice «zero righe») mentre il tentativo dopo ha già scritto ma la sua risposta è ancora in volo → nessun falso conflitto");
  const db = new Db(); db.seed("Prova", 1); const ctx = await contesto(db); const A = await scheda(ctx, "A");
  await A.evaluate(() => { window.SALVA_CATENA_MS = 1500; });
  await aggiungi(A, 1); db.errNext.push(E("PGRST116", "JSON object requested, multiple (or no) rows returned", 406)); db.ritardo = 3500;
  await salvaOra(A);   /* torna alla chiusura del guardiano (1,5 s): la risposta del primo tentativo arriva tra 2 s */
  ok(!(await chip(A)).saving, "il guardiano ha chiuso il tentativo");
  db.ritardo = 3300; await aggiungi(A, 1); await A.evaluate(() => cloudAutosaveNow());   /* il tentativo dopo scrive subito, ma la sua risposta arriva dopo quella tardiva */
  await dorme(2400);
  ok(db.nItems() === 3, "il server ha già i 3 elementi del tentativo dopo (" + db.nItems() + ")");
  await attendiStato(A, "online", 9000); await dorme(500);
  const a = await A.evaluate(() => ({ barra: !!document.getElementById("conflictBar"), conf: !!window.__localConflict })), ci = await chip(A);
  ok(!a.barra && !a.conf, "nessuna barra di conflitto: la risposta tardiva non decide più niente (barra " + a.barra + ")");
  ok(ci.stato === "online" && db.nItems() === 3, "online con i 3 elementi (stato «" + ci.stato + "»)"); await ctx.close();
};

/* (25/12, SR-07) UN PROGETTO SENZA TITOLO RESTA SENZA TITOLO: la colonna `title` contiene il ripiego («Senza titolo» o il luogo) che
   il salvataggio scrive da solo; entra nel documento solo se il progetto è stato davvero rinominato dalla lista. */
scenari.titolovuoto = async () => {
  console.log("SR-07: titolo vuoto → resta vuoto all'apertura e da «Carica la versione più recente»; la rinomina dalla lista vince");
  const prepara = (colonna, titolo, luogo) => { const db = new Db(); const r = db.seed("x", 1); r.title = colonna; Object.assign(r.data.variants[0].state, { titolo, luogo }); return db; };
  const titoli = (p) => p.evaluate(() => ({ t: state.titolo, campo: (document.getElementById("titolo") || {}).value, avviso: cosaManca().voci.some((v) => /non ha un titolo/i.test(v.msg)) }));
  for (const [nome, colonna, titolo, luogo, atteso] of [["vuoto", "Senza titolo", "", "", ""], ["vuoto col luogo", "Teatro Prova", "", "Teatro Prova", ""], ["rinominato dalla lista", "Nome scelto", "", "", "Nome scelto"], ["rinominato con titolo", "Nome nuovo", "Vecchio", "", "Nome nuovo"], ["titolo normale", "Concerto", "Concerto", "", "Concerto"]]) {
    const db = prepara(colonna, titolo, luogo); const ctx = await contesto(db); const A = await scheda(ctx, "A"); const v = await titoli(A);
    ok(v.t === atteso && v.campo === atteso, nome + ": titolo «" + v.t + "», campo «" + v.campo + "» (atteso «" + atteso + "»)");
    ok(v.avviso === !atteso, nome + ": avviso «non ha un titolo» " + (atteso ? "assente" : "presente"));
    await aggiungi(A, 1); await salvaOra(A); await dorme(800);
    const d = db.rows[0].data.variants[0].state.titolo, c = db.rows[0].title;
    ok(d === atteso && c === (atteso || luogo || "Senza titolo"), nome + ": dopo il salvataggio documento «" + d + "», colonna «" + c + "»"); await ctx.close();
  }
  const db = prepara("Senza titolo", "", ""); const ctx = await contesto(db); const A = await scheda(ctx, "A");
  db.contenutoEsterno((st) => st.items.push({ id: "x9", type: "cantante", x: 900, y: 300, rot: 0, label: "Altro" }));
  await aggiungi(A, 1); await salvaOra(A); await A.waitForSelector("#cbLoad", { timeout: 8000 });
  await A.evaluate(() => document.getElementById("cbLoad").click()); await dorme(1500);
  const v = await titoli(A);
  ok(v.t === "" && v.campo === "" && v.avviso, "«Carica la versione più recente»: titolo «" + v.t + "», campo «" + v.campo + "»"); await ctx.close();
};

const scelti = process.argv.slice(2).filter((a) => scenari[a]); const lista = scelti.length ? scelti : Object.keys(scenari);
for (const s of lista) { try { await scenari[s](); } catch (e) { ok(false, s + " ECCEZIONE: " + String(e.message).split("\n")[0]); } }
await browser.close();
console.log("\n" + (ko ? "KO: " + ko + " su " + n : "tutto ok: " + n + " controlli"));
process.exit(ko ? 1 : 0);
