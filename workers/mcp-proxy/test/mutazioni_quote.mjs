// Mutazioni di L2d (quote, Server-Timing, misura, ping) su src/render.js e src/index.js: ognuna toglie UN controllo e i test devono diventare rossi.
import { readFileSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
const R = new URL("../src/render.js", import.meta.url).pathname, I = new URL("../src/index.js", import.meta.url).pathname;
const orig = { [R]: readFileSync(R, "utf8"), [I]: readFileSync(I, "utf8") };
const mut = {
  "quote: nessun conteggio prima del browser": [R, `if (!conto || conto.ok !== true) {`, `if (false) {`],
  "quote: conteggio dopo il browser (fail open: il browser si apre comunque)": [R, `try { conto = await contaNuovo(deps, cr); } catch { deps.log?.("render: database non raggiungibile (quote)"); return json({ ok: false, errore: "render_fallito" }, 503); }`, `try { conto = await contaNuovo(deps, cr); } catch { conto = { ok: true }; }`],
  "quote: il conteggio parte anche a cache colpita": [R, `  if (build) {\n    const m`, `  { const c0 = await contaNuovo(deps, cr).catch(() => null); }\n  if (build) {\n    const m`],
  "quote: limite_servizio senza 429": [R, `limite_servizio: 429`, `limite_servizio: 200`],
  "quote: RPC della chiave con quella dell'utente": [R, `cr.tipo === "chiave" ? "mcp_render_conta" : "mcp_utente_render_conta"`, `"mcp_utente_render_conta"`],
  "quote: credenziale dell'utente non passata": [R, `authorization: "Bearer " + (cr.tipo === "chiave" ? deps.anon : cr.cred) },\n    body: JSON.stringify(cr.tipo === "chiave" ? { p_chiave: cr.cred } : {}),`, `authorization: "Bearer " + deps.anon },\n    body: JSON.stringify(cr.tipo === "chiave" ? { p_chiave: cr.cred } : {}),`],
  "quote: account scelto dal chiamante nel corpo": [R, `body: JSON.stringify(cr.tipo === "chiave" ? { p_chiave: cr.cred } : {}),`, `body: JSON.stringify(cr.tipo === "chiave" ? { p_chiave: cr.cred } : { p_uid: o.id }),`],
  "quote: errore sconosciuto passa": [R, `const e = typeof conto?.errore === "string" && STATO_ERRORE[conto.errore] ? conto.errore : "render_fallito";`, `const e = typeof conto?.errore === "string" ? conto.errore : "render_fallito";`],
  "valvola a tempo tolta": [R, `if (conto.riserva !== true && await browserOltreValvola(env, deps))`, `if (false)`],
  "valvola ferma anche la riserva": [R, `if (conto.riserva !== true && await browserOltreValvola(env, deps))`, `if (await browserOltreValvola(env, deps))`],
  "valvola: soglia a 60 minuti": [R, `export const VALVOLA_BROWSER_MS = 6 * 60 * 1000;`, `export const VALVOLA_BROWSER_MS = 60 * 60 * 1000;`],
  "riuso del codice: sempre nuovo": [R, `k.e - Math.floor(deps.ora() / 1000) > MARGINE_RIUSO_CODICE_S`, `false`],
  "riuso del codice: scadenza non controllata": [R, `k.e - Math.floor(deps.ora() / 1000) > MARGINE_RIUSO_CODICE_S`, `true`],
  "riuso del codice: forma non controllata": [R, `RE_CODICE.test(k.c) && Number.isInteger(k.e)`, `Number.isInteger(k.e)`],
  "riuso del codice: scadenza del link nuova invece di quella del codice": [R, `scade_il: new Date(scad * 1000).toISOString()`, `scade_il: new Date(scadenza * 1000).toISOString()`],
  "riuso del codice: k: non scritto": [R, `try { await env.RENDER.put("k:" + h,`, `try { await Promise.resolve(h,`],
  "Server-Timing: tolto": [R, `h.set("server-timing", `, `h.set("x-t", `],
  "Server-Timing: con l'id del progetto": [R, `"fn;dur=" + dur + (mis.render`, `"fn;dur=" + dur + ";desc=" + request.headers.get("authorization") + (mis.render`],
  "Server-Timing: cache non segnata": [R, `mis.cache = "miss";`, ``],
  "log: credenziale nella riga di render": [R, `deps.log?.("render: " + r.status + " fn=" + dur + "ms"`, `deps.log?.("render: " + request.headers.get("authorization") + r.status + " fn=" + dur + "ms"`],
  "misura: scritta anche a cache colpita": [R, `  mis.cache = "miss";`, `  mis.cache = "miss"; await registraUso(env, deps, 0, true);`],
  "misura: errore di KV rompe il disegno": [R, `  } catch { /* la misura è un di più */ }`, `  } catch (e) { throw e; }`],
  "misura: chiave senza scadenza": [R, `{ expirationTtl: 14 * 86400 }`, `{}`],
  "cron: ping anche fuori finestra": [I, `if (!inFinestraPing(deps.ora())) return null;`, ``],
  "cron: finestra in ora UTC invece che di Roma": [I, `timeZone: "Europe/Rome"`, `timeZone: "UTC"`],
  "cron: il ping tocca il database": [I, `await deps.fetch(UPSTREAM, { method: "GET", redirect: "manual" })`, `await deps.fetch("https://vsodplqkuvnsdiikvmjb.supabase.co/rest/v1/rpc/mcp_utente_abilitato", { method: "POST", redirect: "manual" })`],
  "cron: il ping porta una credenziale": [I, `await deps.fetch(UPSTREAM, { method: "GET", redirect: "manual" })`, `await deps.fetch(UPSTREAM, { method: "GET", headers: { authorization: "Bearer x" }, redirect: "manual" })`],
  "cron: scheduled non chiama il ping": [I, `const lavoro = ping(`, `const lavoro = Promise.resolve(null); void (`],
  "proxy: Server-Timing tolto": [I, `h.append("server-timing", "fn;dur=" + Math.max(0, Date.now() - t0));`, ``],
};
let ko = 0;
try {
  for (const [n, [file, a, b]] of Object.entries(mut)) {
    if (!orig[file].includes(a)) { console.log("NON APPLICABILE", n); ko++; continue; }
    writeFileSync(file, orig[file].replace(a, b));
    let uccisa;
    try { execSync("npx vitest run", { stdio: "pipe" }); uccisa = false; } catch { uccisa = true; }
    console.log(uccisa ? "UCCISA " : "SOPRAVVISSUTA ", n);
    if (!uccisa) ko++;
    writeFileSync(file, orig[file]);
  }
} finally { writeFileSync(R, orig[R]); writeFileSync(I, orig[I]); }
process.exit(ko ? 1 : 0);
