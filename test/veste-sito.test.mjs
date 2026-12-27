/* Veste «Tavola» del sito: i blocchi generati corrispondono ai sorgenti, il testo delle pagine non cambia di una lettera,
   niente arriva da altri siti, le testate hanno tutte le stesse icone. Si lancia con `node --test test/veste-sito.test.mjs`. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { atteso, bersagli, spoglia, vesti } from "../scripts/veste-sito.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const leggi = (f) => readFileSync(join(root, f), "utf8");
const B = bersagli();

test("ogni file vestito è quello che esce dai sorgenti (altrimenti: node scripts/veste-sito.mjs)", () => {
  assert.ok(Object.keys(B).length >= 9, "ci sono i bersagli");
  for (const [f, css] of Object.entries(B)) assert.equal(leggi(f), atteso(f, leggi(f), css), f);
});

test("la veste sta tutta dentro il blocco: tolto il blocco resta la pagina di prima, e rimetterla dà lo stesso file", () => {
  for (const [f, css] of Object.entries(B)) {
    const vestita = vesti(f, leggi(f), css), nuda = spoglia(vestita);
    assert.ok(!/TAVOLA: blocco|--tv-/.test(nuda), f + ": fuori dal blocco non resta niente della veste");
    assert.equal(vesti(f, nuda, css), vestita, f + ": spegnere e riaccendere non sposta niente");
    if (!f.endsWith(".html")) continue;
    /* il testo e la struttura: identici carattere per carattere fuori dagli <style> */
    const senzaStili = (h) => h.replace(/<style[^>]*>[\s\S]*?<\/style>/g, "<style></style>");
    assert.equal(senzaStili(vestita), senzaStili(nuda), f);
    assert.equal((vestita.match(/<style/g) || []).length, (vestita.match(/<\/style>/g) || []).length, f + ": gli <style> restano chiusi");
  }
});

test("i fogli non scrivono parole nella pagina e non cambiano maiuscole: il testo che si copia resta quello", () => {
  for (const [f, css] of Object.entries(B)) {
    for (const [, v] of css.matchAll(/content:([^;}]+)/g)) assert.match(v, /^(""|none)$/, f + ": content " + v);
    assert.ok(!/text-transform/.test(css), f + ": niente text-transform");
  }
});

test("carattere e logo li serve il sito: nessun indirizzo esterno, e ogni file citato esiste ed è pubblicato", () => {
  const pubblica = leggi(".github/workflows/pages.yml");
  for (const [f, css] of Object.entries(B)) for (const [, u] of css.matchAll(/url\(([^)]+)\)/g)) {
    assert.match(u, /^\/(vendor|marchio)\//, f + ": " + u);
    assert.ok(existsSync(join(root, u.slice(1))), f + ": manca " + u);
  }
  for (const c of ["vendor", "marchio"]) assert.match(pubblica, new RegExp("\\b" + c + "\\b"), "la cartella " + c + " va online");
});

test("ciò che è scelto è blu, mai evidenziato in giallo (Simone, 27/12/2026): nei fogli del sito, nella veste dell'editor e nelle anteprime social", () => {
  const giallo = /#ffe94d|#ff0\b|#ffff00|\byellow\b/i;
  for (const [f, css] of Object.entries(B)) assert.doesNotMatch(css, giallo, f);
  for (const f of ["src/veste-tavola.css", "src/veste-tavola.js", "ops/anteprima-social.mjs"]) assert.doesNotMatch(leggi(f), giallo, f);
  /* la tastiera della home si riconosce dal contorno blu: sul palco grande, sul ritaglio e sulle tre righe delle liste */
  const home = B["index.html"];
  for (const s of [".foglio .ritaglio::after", ".pagine .sorgente a::after", ".pagine figure:not(.sorgente) a::after"]) {
    const riga = home.split("\n").filter((r) => r.startsWith(s + "{")).pop();
    assert.ok(riga, "manca " + s); assert.match(riga, /border:1\.5px solid var\(--tv-scelto\)/, s); assert.doesNotMatch(riga, /background|mix-blend/, s + ": solo un contorno");
  }
  /* nome del colore definito dove serve, e leggibile: 4,5:1 per le scritte e 3:1 per i contorni, nei due temi */
  const lum = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const cr = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  for (const [f, css] of Object.entries(B)) {
    if (!/var\(--tv-scelto/.test(css) || f === "biglietteria/segnala.css") continue;   /* segnala.css si carica sopra bgl.css, che i colori li ha */
    const bordi = [...css.matchAll(/--tv-scelto:(#\w{6})/g)].map((m) => m[1]), testi = [...css.matchAll(/--tv-scelto-testo:(#\w{6})/g)].map((m) => m[1]);
    assert.ok(bordi.length && bordi.length === testi.length, f + ": colori definiti");
    const fondi = ["#ffffff", "#1a2029"];
    bordi.forEach((c, i) => assert.ok(cr(c, fondi[i]) >= 3, f + ": contorno " + c + " " + cr(c, fondi[i]).toFixed(2)));
    testi.forEach((c, i) => assert.ok(cr(c, fondi[i]) >= 4.5, f + ": scritta " + c + " " + cr(c, fondi[i]).toFixed(2)));
  }
});

test("ogni file che il service worker mette in memoria esiste: uno solo mancante e la versione nuova non si installa più", () => {
  const sw = readFileSync(join(root, "sw.js"), "utf8"), elenco = sw.slice(sw.indexOf("var PRECACHE"), sw.indexOf("];", sw.indexOf("var PRECACHE")));
  const voci = [...elenco.matchAll(/^\s*"(\/[^"]*)"/gm)].map((m) => m[1]);
  assert.ok(voci.length > 8, "elenco letto: " + voci.length);
  assert.equal(new Set(voci).size, voci.length, "nessun doppione");
  for (const v of voci) { const f = v.split("?")[0]; assert.ok(existsSync(join(root, f.endsWith("/") ? f + "index.html" : f)), "manca " + v); }
});
