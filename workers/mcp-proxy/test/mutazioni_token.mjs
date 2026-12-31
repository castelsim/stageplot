// P7: ogni regola del proxy dei token ha la sua mutazione, che deve far diventare rossi i test.
import { readFileSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const radice = fileURLToPath(new URL("../src/", import.meta.url));   // .pathname lascia «%20» nei percorsi con spazi
const mut = {
  "token.js": {
    "guasto 5xx tradotto come gli altri": [`if (stato >= 500 || stato < 400) return errore(503, "temporarily_unavailable");`, ``],
    "rete caduta = invalid_grant": [`} catch { return errore(503, "temporarily_unavailable"); } finally`, `} catch { return errore(400, "invalid_grant"); } finally`],
    "secondo tentativo": [`    stato = up.status;`, `    if (up.status >= 500) await deps.fetch(TOKEN_UPSTREAM, { method: "POST", headers, body: corpo });\n    stato = up.status;`],
    "tempo massimo tolto": [`setTimeout(() => freno.abort(), deps.tempoMs ?? TEMPO_TOKEN_MS)`, `setTimeout(() => {}, 0)`],
    "risposta in cache": [`"cache-control": "no-store", pragma`, `pragma`],
    "messaggio dell'upstream copiato": [`if (NON_VALIDO.has(codice)) return errore(400, "invalid_grant");`, `if (NON_VALIDO.has(codice)) return new Response(JSON.stringify({ error: "invalid_grant", error_description: d.msg }), { status: 400, headers: { "cache-control": "no-store" } });`],
    "codice non riconosciuto": [`"refresh_token_already_used", `, ``],
    "client sbagliato = invalid_grant": [`return errore(401, "invalid_client"`, `return errore(400, "invalid_grant"`],
    "tutte le intestazioni inoltrate": [`const headers = { "content-type": "application/x-www-form-urlencoded", accept: "application/json" };`, `const headers = Object.fromEntries(request.headers);`],
    "409 definitivo": [`|| stato === 409 ||`, `||`],
    "408 definitivo": [`stato === 408 || `, ``],
    "4xx non JSON definitivo": [`|| nonJson) {`, `) {`],
    "4xx non JSON senza riga di log": [`if (nonJson) deps.log?.(`, `if (false) deps.log?.(`],
    "invalid_client con Basic resta 400": [`status: basic ? 401 : stato`, `status: stato`],
    "invalid_client senza sfida": [`...(basic ? sfida : {})`, ``],
    "401 anche senza Authorization": [`d.error === "invalid_client" && Boolean(credenziali)`, `d.error === "invalid_client"`],
    "token di un altro server = richiesta sbagliata": [`codice === "validation_failed" && new`, `false && new`],
    "validation_failed = invalid_grant anche al cambio del codice": [`.get("grant_type") === "refresh_token"`, `.get("grant_type") !== ""`],
    "access_denied passa com'è": [`if (d.error === "access_denied")`, `if (false)`],
    "log con testo libero": [`(/^[a-z_]{1,60}$/.test(codice) ? codice : "senza codice")`, `codice`],
    "tetto del corpo tolto": [`if (byte > MAX_CORPO_TOKEN)`, `if (false)`],
    "content-type non guardato": [`if (tipo !== "application/x-www-form-urlencoded") return errore(415, "invalid_request");`, ``],
    "interruttore largo": [`env.AS_PROPRIO === "acceso"`, `Boolean(env.AS_PROPRIO)`],
    "emittente con la barra": [`EMITTENTE = "https://mcp.stageplot.it"`, `EMITTENTE = "https://mcp.stageplot.it/"`],
    "plain dichiarato": [`["S256"]`, `["S256", "plain"]`],
  },
  "index.js": {
    "metadata sempre accesi": [`url.pathname === "/.well-known/oauth-authorization-server" && asProprio(env)`, `url.pathname === "/.well-known/oauth-authorization-server"`],
    "risorsa sempre riscritta": [`if (up.status === 200 && asProprio(env))`, `if (up.status === 200)`],
    "documento inatteso perso": [`prmConAs(testo) ?? testo`, `prmConAs(testo)`],
  },
};
let ko = 0;
for (const [file, tabella] of Object.entries(mut)) {
  const f = radice + file, orig = readFileSync(f, "utf8");
  for (const [n, [a, b]] of Object.entries(tabella)) {
    if (orig.split(a).length !== 2) { console.log("NON APPLICABILE", n); ko++; continue; }
    writeFileSync(f, orig.replace(a, () => b));
    let uccisa; try { execSync("npx vitest run test/token.test.js", { stdio: "pipe" }); uccisa = false; } catch { uccisa = true; }
    console.log(uccisa ? "UCCISA " : "SOPRAVVISSUTA ", n); if (!uccisa) ko++;
  }
  writeFileSync(f, orig);
}
process.exit(ko ? 1 : 0);
