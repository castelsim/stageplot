// Mutazioni di L2b su src/render.js: ognuna toglie UN controllo e i test devono diventare rossi.
import { readFileSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
const f = new URL("../src/render.js", import.meta.url).pathname;
const orig = readFileSync(f, "utf8");
const mut = {
  "rete aperta (continue sempre)": [`rq.continue(); else rq.abort();`, `rq.continue(); else rq.continue();`],
  "rete: prefisso senza barra": [`u.startsWith("https://stageplot.it/")`, `u.startsWith("https://stageplot.it")`],
  "rete: tutto https": [`u.startsWith("https://stageplot.it/")`, `u.startsWith("https://")`],
  "cache ignorata": [`if (build) {\n    const m`, `if (false) {\n    const m`],
  "cache senza build nella chiave": [`JSON.stringify([await proprietarioCache(cr), doc, venue, opz, build])`, `JSON.stringify([await proprietarioCache(cr), doc, venue, opz])`],
  "cache senza opzioni": [`JSON.stringify([await proprietarioCache(cr), doc, venue, opz, build])`, `JSON.stringify([await proprietarioCache(cr), doc, venue, build])`],
  "browser non chiuso": [`try { await browser.close(); } catch { /* già chiuso */ }`, ``],
  "ttl KV tolto": [`await env.RENDER.put("f:" + h, byte, { expirationTtl: TTL_KV_S });`, `await env.RENDER.put("f:" + h, byte, {});`],
  "limite dimensione tolto": [`if (byte.length > MAX_FILE_BYTE)`, `if (false)`],
  "segreto di render non controllato in /_render": [`!segretoValido(env.RENDER_FIRMA) || !env.RENDER || !deps.anon`, `!env.RENDER || !deps.anon`],
  "chiave spk_ con RPC dell'utente": [`cr.tipo === "chiave" ? "mcp_dati_render" : "mcp_utente_dati_render"`, `"mcp_utente_dati_render"`],
  "credenziale dell'utente non passata": [`"Bearer " + (cr.tipo === "chiave" ? deps.anon : cr.cred)`, `"Bearer " + deps.anon`],
  "troppe_richieste senza 429": [`troppe_richieste: 429`, `troppe_richieste: 200`],
  "credenziale nel log": [`deps.log?.("render: database non raggiungibile");`, `deps.log?.("render: database non raggiungibile " + request.headers.get("authorization"));`],
  "intestazioni di sicurezza tolte": [`"x-content-type-options": "nosniff",`, ``],
  "cache-control pubblica": [`{ "cache-control": "private, no-store", "x-content-type-options"`, `{ "cache-control": "public, max-age=3600", "x-content-type-options"`],
  "codice breve: scadenza non controllata": [`c.e * 1000 < ora) return nonTrovato();`, `false) return nonTrovato();`],
  "codice breve: lunghezza non controllata": [`if (!corto || !RE_CODICE.test(corto[1])) return nonTrovato();`, `if (!corto) return nonTrovato();`],
  "codice breve: hash non validato": [`!RE_HASH.test(c.h) || `, ``],
  "codice con bias (niente scarto)": [`if (b[i] < 248)`, `if (true)`],
  "codice troppo corto": [`LUNGHEZZA_CODICE = 12;`, `LUNGHEZZA_CODICE = 6;`],
  "codice non scritto in KV con TTL": [`{ expirationTtl: VALIDITA_LINK_S + 60 }`, `{}`],
  "link ancora lungo": [`link: LINK_BASE + codice,`, `link: LINK_BASE + h + "?e=" + scadenza,`],
  "nome: virgolette non tolte": [`\\u2069/\\\\:;*?"<>|]`, `\\u2069/\\\\:;*?<>|]`],
  "nome: CR/LF non tolti": [`[\\u0000-\\u001f\\u007f-\\u009f`, `[\\u0000-\\u0008\\u007f-\\u009f`],
  "nome: ';' non tolto": [`:;*?"<>|]`, `:*?"<>|]`],
  "nome: '..' non tolto": [`.replace(/\\.{2,}/g, ".")`, ``],
  "ASCII di riserva senza filename*": [`; filename*=UTF-8''\${utf8}\``, `\``],
  "anteprima: titolo non escapato": [`({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])`, `c`],
  // S4: fogli dalla scheda evento
  "S4: documento non validato": [`if (documento !== "stageplot" && !DOCUMENTI_SCHEDA.includes(documento)) return null;`, ``],
  "S4: png ammesso per i fogli": [`if (documento !== "stageplot" && formato !== "pdf") return null;`, ``],
  "S4: sezioni sconosciute ammesse": [`if (!SEZIONI_SCHEDA.includes(k)) continue;`, ``],
  "S4: sezione troppo lunga ammessa": [`if (typeof v !== "string" || v.length > 20000) return null;`, `if (typeof v !== "string") return null;`],
  "S4: telefoni non booleani ammessi": [`if (c.con_telefoni !== undefined && typeof c.con_telefoni !== "boolean") return null;`, ``],
  "S4: tetto grande per tutti": [`o.documento === undefined) return null;`, `false) return null;`],
  "S4: tetto del corpo tolto": [`leggiTestoConTetto(request, MAX_CORPO_SCHEDA)`, `leggiTestoConTetto(request, 1e12)`],
  "S4: scena per tutti i fogli": [`scena: documento === "cartellina_a3" ? scena : null`, `scena`],
  "S4: scheda fuori dalla chiave della cache": [`: { documento: o.documento, scena: 0, formato: "pdf", scheda: o.scheda,`, `: { documento: o.documento, scena: 0, formato: "pdf",`],
  "S4: telefoni non passati": [`...(o.con_telefoni ? { con_telefoni: true } : {})`, ``],
  "S4: scheda_vuota diventa guasto": [`if (esito && esito.ok === false && /^scheda_vuota/.test(String(esito.errore)))`, `if (false)`],
  "S4: miniatura anche per i fogli": [`if (opz.documento && opz.documento !== "stageplot") return`, `if (false) return`],
  "C2: nessuna riprova dell'avvio": [`if (!erroreDiLimite(e)) throw e;`, `throw e;`],
  "C2: riprova senza scarto né attesa": [`const attesa = Math.round(base * (0.75 + casuale() * 0.5));`, `const attesa = 1;`],
  "C2: tentativi senza tetto di tempo": [`export const BUDGET_AVVIO_MS = 26000;`, `export const BUDGET_AVVIO_MS = 260000000;`],
  "C2: guasto vero ritentato a vuoto": [`if (!erroreDiLimite(e)) throw e;`, ``],
  "C2: minuti del giorno scambiati per «occupato»": [`if (erroreDiMinuti(e)) throw new BrowserLimiteGiornaliero();`, ``],
  "C2: nessuna fila (due browser insieme)": [`const rilascia = await prendiTurno(ora, scadenza);`, `const rilascia = () => {};`],
  "C2: turno senza scadenza": [`const scade = setTimeout(rilascia, TURNO_MAX_MS);`, `const scade = 0;`],
  "C2: conto restituito anche dopo timeout o 502": [`if (restituibile(e)) await rendiConto`, `await rendiConto`],
  "C2: conto non restituito se il browser non parte": [`if (restituibile(e)) await rendiConto(deps, cr, conto.ricevuta);`, ``],
  "C2: restituzione OAuth con la RPC della chiave": [`(cr.tipo === "chiave" ? "mcp_render_rendi" : "mcp_utente_render_rendi")`, `"mcp_render_rendi"`],
  "scena non validata": [`else if (typeof c.scena === "string" && RE_SCENA_ID.test(c.scena)) scena = c.scena;`, `else if (typeof c.scena === "string") scena = c.scena;`],
};
let ko = 0;
for (const [n, [a, b]] of Object.entries(mut)) {
  if (!orig.includes(a)) { console.log("NON APPLICABILE", n); ko++; continue; }
  writeFileSync(f, orig.replace(a, b));
  let uccisa;
  try { execSync("npx vitest run", { stdio: "pipe", timeout: 60000, killSignal: "SIGKILL" }); uccisa = false; } catch { uccisa = true; }
  console.log(uccisa ? "UCCISA " : "SOPRAVVISSUTA ", n);
  if (!uccisa) ko++;
}
writeFileSync(f, orig);
process.exit(ko ? 1 : 0);
