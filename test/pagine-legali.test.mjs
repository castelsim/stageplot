/* Pagine legali (privacy, termini) — lotto L3 del 22/12/2026.
   Il guscio (intestazione, piè, stile, titolo) è cambiato; il TESTO LEGALE no, nemmeno la punteggiatura.
   `test/fixtures/legali/*.baseline.html` sono le pagine com'erano prima del lotto: il corpo (da <h1> al piè)
   deve restare identico, tag compresi, a meno degli spazi tra i tag. Le bozze O5 non sono qui. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const leggi = (p) => readFileSync(join(root, p), "utf8");
const norm = (s) => s.replace(/\s+/g, " ").replace(/> </g, "><").trim();
/* corpo = dal primo <h1> al piè (vecchio: <footer> dentro .wrap; nuovo: </div></main>) */
export function corpo(h) {
  const i = h.indexOf("<h1>");
  const fineVecchia = h.indexOf("<footer>");
  const fineNuova = h.indexOf("</div>\n</main>");
  const j = fineNuova > -1 ? fineNuova : fineVecchia;
  return norm(h.slice(i, j));
}
const PAGINE = { privacy: 45, termini: 45 };

for (const [nome, minTitle] of Object.entries(PAGINE)) {
  const h = leggi(`${nome}/index.html`);
  const prima = leggi(`test/fixtures/legali/${nome}.baseline.html`);

  test(`${nome}: il testo legale è identico a prima, carattere per carattere`, () => {
    assert.equal(corpo(h), corpo(prima));
  });

  test(`${nome}: mutazione — una virgola cambiata fa diventare rosso il confronto`, () => {
    const mutata = h.replace(/(<h2[^>]*>1\.[^<]*<\/h2>\s*<p>[^,<]*),/, "$1;");
    assert.notEqual(mutata, h, "la mutazione deve cambiare qualcosa");
    assert.notEqual(corpo(mutata), corpo(prima));
  });

  test(`${nome}: guscio comune (skip link, main, intestazione scura, piè comune, marchio)`, () => {
    assert.match(h, /<a class="skip" href="#contenuto">Salta al contenuto<\/a>/);
    assert.equal((h.match(/<main id="contenuto">/g) || []).length, 1);
    assert.equal((h.match(/<h1>/g) || []).length, 1);
    assert.match(h, /<header class="sh-head">[\s\S]*stageplot\.it[\s\S]*Apri l'editor[\s\S]*<\/header>/);
    assert.match(h, /<footer class="sh-foot">[\s\S]*© 2026 stageplot\.it — Simone Castellan[\s\S]*<\/footer>/);
    for (const g of ["Guide", "Stage plot per formazione", "Altro"]) assert.ok(h.includes(`aria-label="${g}"`), g);
    // «Stage Plot» (marchio vecchio) non compare più né nell'intestazione né nel ©
    const guscio = h.slice(0, h.indexOf('<main id="contenuto">')) + h.slice(h.indexOf("</main>"));
    assert.doesNotMatch(guscio, /Stage Plot/);
    assert.doesNotMatch(h, /<span class="mark">/);
  });

  test(`${nome}: title ≥ ${minTitle} caratteri con la parola cercata, font ≥ 14 px, nessuna bozza O5`, () => {
    const t = h.match(/<title>([^<]+)<\/title>/)[1];
    assert.ok(t.length >= minTitle, `title di ${t.length} caratteri`);
    assert.match(t, /stageplot\.it/);
    const px = [...h.matchAll(/font-size:\s*([\d.]+)px/g)].map((m) => +m[1]).filter((n) => n < 14);
    assert.deepEqual(px, [], "nessun testo sotto 14 px");
    assert.doesNotMatch(h, /MCP|connettore/i, "le bozze O5 sono un lotto a parte");
  });
}

test("il baseline contiene ancora il marchio vecchio (prova che il test misura il cambio)", () => {
  assert.match(leggi("test/fixtures/legali/privacy.baseline.html"), /<strong>Stage Plot<\/strong>\s*<\/header>/);
});
