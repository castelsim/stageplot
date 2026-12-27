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

test("il giallo segna solo l'elemento scelto", () => {
  const ammessi = /aria-pressed|aria-checked|:checked|\.scelto|\.opt\.on|--m-scelto|\.sorgente|figure:not|\.ritaglio::after/;
  for (const [f, css] of Object.entries(B)) for (const riga of css.split("\n"))
    if (/#ffe94d/i.test(riga)) assert.match(riga, ammessi, f + ": " + riga.slice(0, 140));
});

test("ogni file che il service worker mette in memoria esiste: uno solo mancante e la versione nuova non si installa più", () => {
  const sw = readFileSync(join(root, "sw.js"), "utf8"), elenco = sw.slice(sw.indexOf("var PRECACHE"), sw.indexOf("];", sw.indexOf("var PRECACHE")));
  const voci = [...elenco.matchAll(/^\s*"(\/[^"]*)"/gm)].map((m) => m[1]);
  assert.ok(voci.length > 8, "elenco letto: " + voci.length);
  assert.equal(new Set(voci).size, voci.length, "nessun doppione");
  for (const v of voci) { const f = v.split("?")[0]; assert.ok(existsSync(join(root, f.endsWith("/") ? f + "index.html" : f)), "manca " + v); }
});
