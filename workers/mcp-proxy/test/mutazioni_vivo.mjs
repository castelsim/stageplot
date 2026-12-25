// Mutazioni di L2e su src/vivo.js: ognuna toglie UN controllo e test/vivo.test.js deve diventare rosso.
import { readFileSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
const f = new URL("../src/vivo.js", import.meta.url).pathname;
const orig = readFileSync(f, "utf8");
const mut = {
  "stato non applicato (revoca ignorata)": [`if (!st || st.ok !== true || typeof st.aggiornato_il !== "string" || typeof st.scena_id !== "string") {`, `if (false) {`],
  "marca non confrontata": [`blob.meta.marca === st.aggiornato_il &&`, `true &&`],
  "scena non confrontata": [`blob.meta.marca === st.aggiornato_il && blob.meta.scena === st.scena_id) ||`, `blob.meta.marca === st.aggiornato_il) ||`],
  "hash con la data": [`JSON.stringify([doc, venue, opz, nomeScena, EPOCA_DISEGNO])`, `JSON.stringify([doc, venue, opz, nomeScena, EPOCA_DISEGNO, marca])`],
  "hash senza il nome scena": [`JSON.stringify([doc, venue, opz, nomeScena, EPOCA_DISEGNO])`, `JSON.stringify([doc, venue, opz, EPOCA_DISEGNO])`],
  "hash senza contenuto": [`JSON.stringify([doc, venue, opz, nomeScena, EPOCA_DISEGNO])`, `JSON.stringify([venue, opz, nomeScena, EPOCA_DISEGNO])`],
  "quota non applicata": [`if (!q || q.ok !== true) {`, `if (false) {`],
  "stessa immagine con marca nuova: si ridisegna": [`if (vecchio && vecchio.meta.h === h) {`, `if (false) {`],
  "TTL del disegno tolto": [`await env.RENDER.put(chiave, pacco, { expirationTtl: TTL_VIVO_S });`, `await env.RENDER.put(chiave, pacco, {});`],
  "TTL della marca tolto": [`await env.RENDER.put(chiave, impacchetta(meta, vecchio.png, vecchio.anteprima), { expirationTtl: TTL_VIVO_S });`, `await env.RENDER.put(chiave, impacchetta(meta, vecchio.png, vecchio.anteprima), {});`],
  "noindex tolto": [`"x-robots-tag": "noindex, nofollow, noarchive",`, ``],
  "nessun ETag/304": [`if (request.headers.get("if-none-match") === etag)`, `if (false)`],
  "doppio disegno nello stesso isolate": [`if (inFlight.has(k)) return await inFlight.get(k);`, ``],
  "titolo dell'anteprima non escapato": [`({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])`, `c`],
  "blob: lunghezze non controllate": [`if (4 + n + m.png + m.prev !== u.length) return null;`, ``],
  "blob: hash non validato": [`!RE_HASH.test(m.h) || `, ``],
  "attesa della presa altrui tolta": [`if (q?.errore === "in_corso" && !vecchio) {`, `if (false) {`],
  "codice non validato": [`if (!m || !RE_CODICE.test(m[1])) return nonDisponibile();`, `if (!m) return nonDisponibile();`],
  "striscia in UTC": [`timeZone: "Europe/Rome", day:`, `timeZone: "UTC", day:`],
  "rete aperta (https qualunque)": [`u.startsWith("https://stageplot.it/") || u.startsWith("data:")`, `u.startsWith("https://") || u.startsWith("data:")`],
  "rete: prefisso senza barra": [`u.startsWith("https://stageplot.it/") || u.startsWith("data:")`, `u.startsWith("https://stageplot.it") || u.startsWith("data:")`],
  "browser non chiuso": [`try { await browser.close(); } catch { /* già chiuso */ }`, ``],
  "striscia incollata come codice": [`${"$"}{JSON.stringify(striscia)}, ${"$"}{LATO_ANTEPRIMA_PX}`, `${"$"}{striscia}, ${"$"}{LATO_ANTEPRIMA_PX}`],
  "base64 non valida: lancia": [`} catch { deps.log?.("vivo: immagine non valida dal browser"); return {}; }`, `} finally { }`],
  "immagine vuota accettata": [`png.length < 1 || `, ``],
  "segreto non inviato": [`{ p_codice: codice, p_segreto: segreto }); } catch { deps.log?.("vivo: database non raggiungibile")`, `{ p_codice: codice }); } catch { deps.log?.("vivo: database non raggiungibile")`],
  "senza segreto configurato si serve lo stesso": [`if (!segretoValido(env.VIVO_SEGRETO) || !env.RENDER || !deps.anon)`, `if (!env.RENDER || !deps.anon)`],
  "valvola ignorata": [`if (st.riserva !== true && await browserOltreValvola(env, deps)) return {};`, `if (false) return {};`],
  "valvola anche per la riserva": [`if (st.riserva !== true && await browserOltreValvola(env, deps)) return {};`, `if (await browserOltreValvola(env, deps)) return {};`],
  "consumi non registrati": [`await registraUso(env, deps, deps.ora() - tB, !!(esito && esito.ok === true));`, ``],
  "consumi non registrati se il browser lancia": [`await registraUso(env, deps, deps.ora() - tB, false);`, ``],
  "marca riscritta a ogni salvataggio": [`if (deps.ora() - scr >= INTERVALLO_MARCA_MS) {`, `if (true) {`],
  "C2: link vivo senza fila (due browser insieme)": [`const rilascia = await prendiTurno(ora, scadenza);`, `const rilascia = () => {};`],
  "C2: presa e conto rilasciati dopo qualunque errore": [`if (restituibile(e)) {`, `if (true) {`],
  "C2: presa mai rilasciata se il browser non parte": [`await rpc(deps, "mcp_link_vivo_rilascia"`, `await (async () => {})(deps, "mcp_link_vivo_rilascia"`],
  "marca non ricordata in memoria": [`ricorda(codice, { marca, scena, h });\n    const scr`, `const scr`],
  "revoca: anteprima /p senza stato": [`if (soloAnteprima) {\n    if (!blob.anteprima)`, `if (soloAnteprima) {\n    if (!blob.anteprima)`],
};
let ko = 0;
try {
  for (const [n, [a, b]] of Object.entries(mut)) {
    if (a === b) continue;
    if (!orig.includes(a)) { console.log("NON APPLICABILE", n); ko++; continue; }
    writeFileSync(f, orig.replace(a, b));
    let uccisa;
    try { execSync("npx vitest run test/vivo.test.js", { stdio: "pipe", timeout: 60000, killSignal: "SIGKILL" }); uccisa = false; } catch { uccisa = true; }
    console.log(uccisa ? "UCCISA " : "SOPRAVVISSUTA ", n);
    if (!uccisa) ko++;
  }
} finally { writeFileSync(f, orig); }
process.exit(ko ? 1 : 0);
