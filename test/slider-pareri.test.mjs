/* Slider dei pareri della home (12/12/2026): le frecce esistono, il contatore «1 di N» dice il vero
   e i pareri nella pagina sono tanti quanti le frasi (un parere tolto o aggiunto senza aggiornare il contatore si vede qui). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const h = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "index.html"), "utf8");
const sec = (h.match(/<section id="dicono">([\s\S]*?)<\/section>/) || [])[1] || "";
const figure = [...sec.matchAll(/<figure class="dicono">/g)].length;
const frasi = [...sec.matchAll(/<blockquote>\s*<p>«[^<]+»<\/p>\s*<\/blockquote>/g)].length;

test("ci sono pareri e ognuno è una figure con una frase tra virgolette", () => {
  assert.ok(figure >= 2, "pareri: " + figure);
  assert.equal(figure, frasi);
});
test("le frecce sinistra e destra esistono, con il nome per chi usa il lettore di schermo", () => {
  assert.match(sec, /<button[^>]*class="sl-frec sl-prev"[^>]*aria-label="Parere precedente"/);
  assert.match(sec, /<button[^>]*class="sl-frec sl-next"[^>]*aria-label="Parere successivo"/);
});
test("il contatore iniziale «1 di N» ha N uguale ai pareri", () => {
  const m = sec.match(/class="sl-stato"[^>]*>1 di (\d+)</);
  assert.ok(m, "manca il contatore");
  assert.equal(Number(m[1]), figure);
});
test("niente scorrimento automatico e rispetto di prefers-reduced-motion", () => {
  assert.doesNotMatch(h, /setInterval/);
  assert.match(h, /prefers-reduced-motion:reduce\)'\)/);
});
test("la pista è raggiungibile da tastiera (focus) e il blocco ha un nome", () => {
  assert.match(sec, /class="sl-pista" tabindex="0"/);
  assert.match(sec, /role="region" aria-roledescription="carosello" aria-label="[^"]+"/);
});
