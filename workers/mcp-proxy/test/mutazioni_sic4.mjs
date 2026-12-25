// sic_4 (25/12/2026): ogni correzione ha la sua mutazione che deve far diventare rossi i test. File diversi, quindi una tabella per file.
import { readFileSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
const radice = new URL("../src/", import.meta.url).pathname;
const mut = {
  "render.js": {
    "413: Content-Length non guardato prima di leggere": [`if (dichiarato !== null && /^[0-9]+$/.test(dichiarato) && Number(dichiarato) > tetto)`, `if (false)`],
    "413: lettura senza tetto sui pezzi": [`if (byte > tetto) {`, `if (false) {`],
    "413: tetto ignorato (si legge tutto con text())": [`const t = await leggiTestoConTetto(request, MAX_CORPO_SCHEDA);`, `const t = await request.text();`],
    "413: troppo grande diventa 400": [`return json({ ok: false, errore: "troppo_grande" }, 413);\n  const o`, `return json({ ok: false, errore: "richiesta_non_valida" }, 400);\n  const o`],
    "cache: utente fuori dalla chiave": [`JSON.stringify([await proprietarioCache(cr), doc, venue, opz, build])`, `JSON.stringify([doc, venue, opz, build])`],
    "cache: sub del token ignorato (impronta del token)": [`if (typeof p.sub === "string" && RE_UUID.test(p.sub)) return "u:" + p.sub.toLowerCase();`, ``],
    "cache: credenziale in chiaro nella chiave": [`return (cr.tipo === "chiave" ? "k:" : "t:") + await sha256Hex(cr.cred);`, `return (cr.tipo === "chiave" ? "k:" : "t:") + cr.cred;`],
    "link lungo firmato ancora vivo": [`if (!corto || !RE_CODICE.test(corto[1])) return nonTrovato();`, `if (!corto || !RE_CODICE.test(corto[1])) { const e = url.searchParams.get("e") || "", s = url.searchParams.get("s") || ""; if (RE_HASH.test(resto) && /^[0-9]{1,12}$/.test(e) && RE_HASH.test(s)) { const m2 = await env.RENDER.get("m:" + resto, "json"); const f2 = m2 && await env.RENDER.get("f:" + resto, "arrayBuffer"); if (f2) return new Response(f2, { status: 200 }); } return nonTrovato(); }`],
    "RENDER_FIRMA: lunghezza minima tolta": [`export const MIN_SEGRETO_BYTE = 32;`, `export const MIN_SEGRETO_BYTE = 1;`],
    "RENDER_FIRMA: lunghezza in caratteri, non in byte": [`new TextEncoder().encode(s).length >= MIN_SEGRETO_BYTE`, `s.length >= MIN_SEGRETO_BYTE`],
    "RENDER_FIRMA: corto accettato in /_render": [`!segretoValido(env.RENDER_FIRMA) || !env.RENDER || !deps.anon`, `!env.RENDER_FIRMA || !env.RENDER || !deps.anon`],
    "RENDER_FIRMA: valore nel log": [`deps.log?.("render: configurazione incompleta o segreto troppo corto");`, `deps.log?.("render: configurazione incompleta " + env.RENDER_FIRMA);`],
  },
  "vivo.js": {
    "neg: cache non letta in memoria": [`if (negativiMemoria.get(chiaveNeg) > deps.ora()) return nonDisponibile();`, ``],
    "neg: non si ricorda mai": [`if (st && st.ok === false) ricordaNegativo(deps, chiaveNeg);`, ``],
    "neg: si ricorda anche l'errore di rete / risposta strana": [`if (st && st.ok === false) ricordaNegativo`, `if (true) ricordaNegativo`],
    "neg: scrive anche in KV": [`if (st && st.ok === false) ricordaNegativo(deps, chiaveNeg);`, `if (st && st.ok === false) { ricordaNegativo(deps, chiaveNeg); await env.RENDER.put(chiaveNeg, "1", { expirationTtl: 60 }); }`],
    "neg: scadenza in memoria infinita": [`negativiMemoria.set(chiave, deps.ora() + TTL_NEGATIVO_S * 1000);`, `negativiMemoria.set(chiave, Infinity);`],
    "VIVO_SEGRETO: lunghezza minima tolta": [`!segretoValido(env.VIVO_SEGRETO) || !env.RENDER || !deps.anon`, `!env.VIVO_SEGRETO || !env.RENDER || !deps.anon`],
    "VIVO_SEGRETO: valore nel log": [`deps.log?.("vivo: configurazione incompleta o segreto troppo corto");`, `deps.log?.("vivo: configurazione incompleta " + env.VIVO_SEGRETO);`],
  },
  "index.js": {
    "proxy: set-cookie inoltrato": [`h.delete("set-cookie");`, ``],
  },
};
let ko = 0;
for (const [file, tab] of Object.entries(mut)) {
  const f = radice + file, orig = readFileSync(f, "utf8");
  try {
    for (const [n, [a, b]] of Object.entries(tab)) {
      if (!orig.includes(a)) { console.log("NON APPLICABILE", file, n); ko++; continue; }
      writeFileSync(f, orig.replace(a, b));
      let uccisa;
      try { execSync("npx vitest run", { stdio: "pipe" }); uccisa = false; } catch { uccisa = true; }
      console.log(uccisa ? "UCCISA " : "SOPRAVVISSUTA ", file, "·", n);
      if (!uccisa) ko++;
    }
  } finally { writeFileSync(f, orig); }
}
process.exit(ko ? 1 : 0);
