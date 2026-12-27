#!/usr/bin/env node
/* Pagina dell'editor senza commenti, SOLO per il deploy (27/12/2026), come scripts/minifica-app.sh fa per app.js: il file del repo non cambia.
 * Toglie i commenti dell'HTML e quelli del CSS nei <style> (con le righe vuote del CSS). Non tocca altro: testo, spazi, attributi, script, nomi.
 * Niente espressioni regolari sull'intero file: due lettori a caratteri, che sanno dove iniziano stringhe, url(), attributi, script e textarea.
 * Ciò che non sanno leggere con certezza è un ERRORE. In deploy un errore pubblica il file INTERO e lo dice (::warning::), senza fermarsi.
 * Restano le note di licenza (/*!, @license, copyright, ©) e i commenti condizionali.
 *
 * Uso:  node scripts/pagina-leggera.mjs <ingresso> <uscita> [--rigoroso]     (--rigoroso: sulle PR un errore esce 1) */
import { readFileSync, writeFileSync, existsSync, realpathSync } from "node:fs";
import { gzipSync } from "node:zlib"; import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url"; import { dirname, join } from "node:path";

const ESBUILD = join(dirname(fileURLToPath(import.meta.url)), "esbuild-deploy/node_modules/.bin/esbuild");
const LICENZA = /^!|@license|@preserve|copyright|©|SPDX-/i;
const SPAZIO = /[ \t\n\r\f]/;

/* ---- CSS: divide in pezzi { tipo: "spazio" | "commento" | "altro", testo } ---- */
function pezziCss(s) {
  const out = []; let i = 0, da = 0;
  const altro = (fino) => { if (fino > da) out.push({ tipo: "altro", testo: s.slice(da, fino) }); };
  while (i < s.length) {
    const c = s[i];
    if (c === "\\") { i += 2; continue; }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < s.length && s[j] !== c) { if (s[j] === "\\") j++; else if (s[j] === "\n") throw new Error("CSS: stringa che va a capo senza \\"); j++; }
      if (j >= s.length) throw new Error("CSS: stringa non chiusa");
      i = j + 1; continue;
    }
    if (c === "/" && s[i + 1] === "*") {
      const f = s.indexOf("*/", i + 2); if (f < 0) throw new Error("CSS: commento non chiuso");
      altro(i); out.push({ tipo: "commento", testo: s.slice(i, f + 2) }); i = da = f + 2; continue;
    }
    if (c === "(" && /url$/i.test(s.slice(Math.max(0, i - 3), i)) && !/[\w-]/.test(s[i - 4] || " ")) {
      let j = i + 1; while (SPAZIO.test(s[j] || "")) j++;
      if (s[j] !== '"' && s[j] !== "'") {   /* url(senza virgolette): fino alla parentesi è un solo pezzo */
        while (j < s.length && s[j] !== ")") j += s[j] === "\\" ? 2 : 1;
        if (j >= s.length) throw new Error("CSS: url( non chiusa");
        i = j + 1; continue;
      }
    }
    if (SPAZIO.test(c)) {
      altro(i); let j = i + 1; while (SPAZIO.test(s[j] || "")) j++;
      out.push({ tipo: "spazio", testo: s.slice(i, j) }); i = da = j; continue;
    }
    i++;
  }
  altro(Math.min(i, s.length)); return out;
}
export function cssLeggero(s) {
  const p = pezziCss(s); let out = "", spazio = "";
  const scarica = () => { const r = spazio.split("\n"); out += r.length > 2 ? r[0] + "\n" + r[r.length - 1] : spazio; spazio = ""; };   /* via le righe vuote */
  for (let k = 0; k < p.length; k++) {
    if (p[k].tipo === "spazio") { spazio += p[k].testo; continue; }
    if (p[k].tipo === "commento" && !LICENZA.test(p[k].testo.slice(2, -2))) {
      /* «a» e «b» divisi solo dal commento sono due parole: senza niente diventano «ab», con uno spazio «.a .b» cambia senso. Si tiene un commento vuoto. */
      const prima = spazio ? " " : out.slice(-1), dopo = p[k + 1] ? p[k + 1].testo[0] : "";
      if (prima && dopo && !/[\s{};,]/.test(prima) && !/[\s{};,]/.test(dopo)) out += "/**/";
      continue;
    }
    scarica(); out += p[k].testo;
  }
  scarica(); return out;
}

/* ---- HTML: divide in pezzi { tipo: "commento" | "css" | "altro", testo } ---- */
const GREZZI = new Set(["script", "style", "textarea", "title", "noscript", "iframe", "xmp", "noembed", "noframes"]);
function fineTag(s, i) {   /* i = subito dopo il nome; ritorna la posizione dopo «>», saltando i valori fra virgolette */
  for (;;) {
    while (i < s.length && (SPAZIO.test(s[i]) || s[i] === "/")) i++;
    if (i >= s.length) throw new Error("HTML: tag non chiuso");
    if (s[i] === ">") return i + 1;
    i++; while (i < s.length && !/[\s/>=]/.test(s[i])) i++;
    let j = i; while (j < s.length && SPAZIO.test(s[j])) j++;
    if (s[j] !== "=") continue;
    j++; while (j < s.length && SPAZIO.test(s[j])) j++;
    if (s[j] === '"' || s[j] === "'") { const f = s.indexOf(s[j], j + 1); if (f < 0) throw new Error("HTML: attributo non chiuso"); i = f + 1; }
    else { while (j < s.length && !/[\s>]/.test(s[j])) j++; i = j; }
  }
}
export function pezziHtml(s) {
  const out = []; let i = 0, da = 0, svg = 0;
  const altro = (fino) => { if (fino > da) out.push({ tipo: "altro", testo: s.slice(da, fino) }); };
  while ((i = s.indexOf("<", i)) >= 0) {
    if (s.startsWith("<!--", i)) {
      if (/^<!---?>/.test(s.slice(i, i + 6))) throw new Error("HTML: commento anomalo");
      const f = s.indexOf("-->", i + 4); if (f < 0 || s.slice(i, f).includes("--!>")) throw new Error("HTML: commento non chiuso");
      altro(i); out.push({ tipo: "commento", testo: s.slice(i, f + 3) }); i = da = f + 3; continue;
    }
    if (s.startsWith("<![CDATA[", i)) throw new Error("HTML: CDATA");
    const m = /^<(\/?)([a-zA-Z][^\s/>]*)/.exec(s.slice(i, i + 80));
    if (!m) { if (/^<[!?/]/.test(s.slice(i, i + 2))) { i = s.indexOf(">", i); if (i < 0) throw new Error("HTML: dichiarazione non chiusa"); } i++; continue; }
    const nome = m[2].toLowerCase(), fine = fineTag(s, i + m[0].length), chiuso = s[fine - 2] === "/"; i = fine;
    if (nome === "svg" || nome === "math") { if (m[1]) svg--; else if (!chiuso) svg++; }
    if (m[1] || !GREZZI.has(nome)) continue;
    const c = new RegExp("</" + nome + "[\\s/>]", "gi"); c.lastIndex = i; const f = c.exec(s); if (!f) throw new Error("HTML: </" + nome + "> mancante");
    const dentro = s.slice(i, f.index);
    if (svg && (nome !== "title" || dentro.includes("<"))) throw new Error("HTML: <" + nome + "> dentro un SVG");
    if (nome === "script" && dentro.includes("<!--")) throw new Error("HTML: <!-- dentro uno script");
    if (nome === "style") { altro(i); out.push({ tipo: "css", testo: dentro }); da = f.index; }
    i = f.index;
  }
  altro(s.length); return out;
}
const siTiene = (c) => /^<!--\s*\[if|\[endif\]\s*-->$/i.test(c) || LICENZA.test(c.slice(4, -3));
export const paginaLeggera = (s) => pezziHtml(s).map((p) => p.tipo === "css" ? cssLeggero(p.testo) : p.tipo === "commento" && !siTiene(p.testo) ? "" : p.testo).join("");

/* ---- Prova: niente è cambiato oltre ai commenti ---- */
export function cssEsbuild(css) {   /* un lettore di CSS scritto da altri: stesso CSS in ingresso = stessi byte in uscita */
  if (!existsSync(ESBUILD)) throw new Error("manca esbuild (npm ci --prefix scripts/esbuild-deploy --ignore-scripts)");
  const r = spawnSync(ESBUILD, ["--loader=css", "--minify-whitespace", "--charset=utf8", "--legal-comments=none", "--log-level=error"], { input: css, encoding: "utf8", maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error("esbuild non legge il CSS: " + String(r.stderr).slice(0, 300));
  return r.stdout;
}
export function controlla(prima, dopo) {
  const a = pezziHtml(prima), b = pezziHtml(dopo), senza = (l) => l.filter((p) => p.tipo === "altro").map((p) => p.testo).join(""), css = (l) => l.filter((p) => p.tipo === "css").map((p) => p.testo);
  if (senza(a) !== senza(b)) throw new Error("il testo della pagina, commenti esclusi, è cambiato");
  const ca = css(a), cb = css(b); if (ca.length !== cb.length) throw new Error("numero di <style> cambiato");
  ca.forEach((c, i) => { if (cssEsbuild(c) !== cssEsbuild(cb[i])) throw new Error("il CSS del <style> n. " + (i + 1) + " è cambiato"); });
  if (!/<\/html>\s*$/.test(dopo) || !dopo.includes('<script defer src="/app.js"></script>')) throw new Error("la pagina non è intera");
}

if (process.argv[1] && existsSync(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const [ingresso, uscita] = process.argv.slice(2).filter((x) => !x.startsWith("--")), rigoroso = process.argv.includes("--rigoroso");
  if (!uscita) { console.error("uso: node scripts/pagina-leggera.mjs <ingresso> <uscita> [--rigoroso]"); process.exit(64); }
  const prima = readFileSync(ingresso, "utf8"); let dopo = prima;
  try {
    const l = paginaLeggera(prima); controlla(prima, l); dopo = l;
    console.log(`pagina dell'editor senza commenti: ${prima.length} → ${l.length} caratteri, gzip ${gzipSync(prima, { level: 6 }).length} → ${gzipSync(l, { level: 6 }).length} byte`);
  } catch (e) {
    console.log("::warning::pagina-leggera: " + e.message.replace(/\s+/g, " ") + " — si pubblica il file INTERO, coi commenti");
    if (rigoroso) process.exit(1);
  }
  writeFileSync(uscita, dopo);
}
