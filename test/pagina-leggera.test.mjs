/* StagePlot — prova della pagina dell'editor SENZA COMMENTI (27/12/2026).
 * In deploy app/index.html esce senza i commenti di HTML e CSS (scripts/pagina-leggera.mjs), come app.js dal 23/12: il file del repo resta
 * commentato. Qui: i casi che una espressione regolare sbaglierebbe, le note di licenza, il ripiego sul file intero, e la pagina vera.
 * Il confronto nel browser (albero e stili calcolati) sta in test/e2e-esporta/pagina-leggera.mjs.
 * Uso: node --test test/pagina-leggera.test.mjs */
import { test } from "node:test"; import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs"; import { spawnSync } from "./aiuti/processi.mjs";
import { tmpdir } from "node:os"; import { join, dirname } from "node:path"; import { fileURLToPath } from "node:url";
import { cssLeggero, paginaLeggera, controlla, cssEsbuild } from "../scripts/pagina-leggera.mjs";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPT = join(root, "scripts/pagina-leggera.mjs");

test("CSS: via i commenti e le righe vuote, il resto identico", () => {
  assert.equal(cssLeggero("a{color:red} /* via */\n\n\n  b{top:0}"), "a{color:red} \n  b{top:0}");
  assert.equal(cssLeggero("a{color:red;/* su\npiù righe */top:0}"), "a{color:red;top:0}");
});
test("CSS: «/*» dentro stringhe e url() non è un commento; virgolette e barre protette", () => {
  for (const s of ['a::before{content:"/* resta */"}', "a::before{content:'/* resta */'}", 'a::before{content:"\\"/* resta */"}',
    "a{background:url(data:image/svg+xml;utf8,/*x*/)}", "a{background:url(https://x.it/a//b)}", 'a{background:url( "x/*y*/z" )}', "a::before{content:\"x\\\n\n\ny\"}".replace("\n\n\n", "\n")]) assert.equal(cssLeggero(s), s);
  assert.equal(cssLeggero('a::before{content:"\n"}'.replace("\n", "\\a")), 'a::before{content:"\\a"}');
});
test("CSS: due pezzi separati solo da un commento non si incollano e non prendono uno spazio", () => {
  assert.equal(cssLeggero("a/*x*/b{}"), "a/**/b{}"); assert.equal(cssLeggero(".a/*x*/.b{}"), ".a/**/.b{}"); assert.equal(cssLeggero("a{margin:10/*x*/px}"), "a{margin:10/**/px}");
});
test("CSS: un file rotto (commento o stringa non chiusi) si rifiuta, non si indovina", () => {
  assert.throws(() => cssLeggero("a{} /* aperto")); assert.throws(() => cssLeggero('a{content:"aperta}')); assert.throws(() => cssLeggero('a{content:"a\nb"}'));
});
test("HTML: commenti via; attributi, script, textarea, titolo, noscript e spazi intatti", () => {
  assert.equal(paginaLeggera("<b>a</b><!-- x > y --> <i>b</i>"), "<b>a</b> <i>b</i>");
  assert.equal(paginaLeggera("<b>a</b><!--x--><i>b</i>"), "<b>a</b><i>b</i>", "nessuno spazio aggiunto fra elementi in linea");
  assert.equal(paginaLeggera("<b>a</b> <!--x-->\n\n<i>b</i>"), "<b>a</b> \n\n<i>b</i>", "nessuno spazio tolto");
  for (const s of ['<a title="<!-- resta -->" b=\'<!-- resta -->\'>x</a>', "<textarea><!-- resta --></textarea>", "<title><!-- resta --></title>", "<noscript><!-- resta --><b>x</b></noscript>",
    '<script>var a="/* resta */ // resta";</script>', "<pre>a\n\n\nb</pre>", "<p>1 < 2 e 3 > 2</p>", '<script type="application/ld+json">{"a":"//x"}</script>']) assert.equal(paginaLeggera(s), s);
  assert.equal(paginaLeggera("<style>/*a*/b{}</style><!--c--><style id='x'>c{}/*d*/</style>"), "<style>b{}</style><style id='x'>c{}</style>");
});
test("restano le note di licenza e i commenti condizionali", () => {
  for (const s of ["<!-- © 2026 Tizio. Tutti i diritti riservati -->", "<!-- Copyright Tizio -->", "<!--[if IE]>x<![endif]-->", "<style>/*! nota */a{}</style>", "<style>/* @license MIT */a{}</style>"]) assert.equal(paginaLeggera(s), s);
});
test("HTML che non si sa leggere con certezza: errore, mai un risultato a metà", () => {
  for (const s of ["<!-- aperto", "<!--><b>x</b>", "<style>a{}", "<svg><style>a{}</style></svg>", "<svg><![CDATA[x]]></svg>", "<script>a='<!--'</script>", '<a title="aperto>x</a>']) assert.throws(() => paginaLeggera(s), s);
});
test("la pagina vera: più leggera, stesso CSS per esbuild, stessi elementi, licenza e segnaposto al loro posto, ripulirla due volte non cambia niente", () => {
  const prima = readFileSync(join(root, "app/index.html"), "utf8"), dopo = paginaLeggera(prima);
  controlla(prima, dopo);
  assert.ok(dopo.length < prima.length * 0.85, "almeno il 15% in meno: " + dopo.length + " su " + prima.length);
  assert.equal(paginaLeggera(dopo), dopo);
  assert.ok(dopo.includes("Tutti i diritti riservati / All rights reserved") && dopo.includes("uso libero, paternità riservata"));
  assert.ok(dopo.includes('__BUILD_SHA_PLACEHOLDER__') && dopo.includes('<script defer src="/app.js"></script>'));
});
test("controlla() se ne accorge se una regola CSS o un pezzo di pagina cambia", () => {
  const p = '<!DOCTYPE html><html><head><style>a{color:red}/*x*/b{top:0}</style></head><body><b id="k">x</b><!--y--><script defer src="/app.js"></script></body></html>', d = paginaLeggera(p);
  controlla(p, d);
  for (const [a, b] of [["top:0", "top:1px"], ["color:red", ""], ['id="k"', 'id="z"'], ["<b ", "<i "], [">x<", ">z<"]]) assert.throws(() => controlla(p, d.replace(a, b)), a + " → " + b);
});
test("esbuild (giudice indipendente) vede la differenza fra .a.b e .a .b", () => assert.notEqual(cssEsbuild(".a.b{top:0}"), cssEsbuild(".a .b{top:0}")));
test("riga di comando: scrive la pagina leggera; se non riesce pubblica il file INTERO, lo dice ed esce 0; con --rigoroso esce 1", () => {
  const d = mkdtempSync(join(tmpdir(), "leggera-"));
  try {
    const run = (html, ...a) => { writeFileSync(join(d, "in.html"), html); rmSync(join(d, "out.html"), { force: true }); return spawnSync("node", [SCRIPT, join(d, "in.html"), join(d, "out.html"), ...a], { encoding: "utf8" }); };
    const buona = '<!DOCTYPE html><html><head><style>a{color:red}/*x*/</style></head><body><!--y--><script defer src="/app.js"></script></body></html>', rotta = buona.replace("<!--y-->", "<!--><i>");
    let r = run(buona); assert.equal(r.status, 0, r.stderr); assert.equal(readFileSync(join(d, "out.html"), "utf8"), buona.replace("/*x*/", "").replace("<!--y-->", ""));
    r = run(rotta); assert.equal(r.status, 0); assert.match(r.stdout, /::warning::.*INTERO/); assert.equal(readFileSync(join(d, "out.html"), "utf8"), rotta);
    r = run(rotta, "--rigoroso"); assert.equal(r.status, 1);
    /* anche sul posto, come nel deploy: ingresso e uscita sono lo stesso file */
    writeFileSync(join(d, "in.html"), rotta); r = spawnSync("node", [SCRIPT, join(d, "in.html"), join(d, "in.html")], { encoding: "utf8" }); assert.equal(r.status, 0); assert.equal(readFileSync(join(d, "in.html"), "utf8"), rotta);
  } finally { rmSync(d, { recursive: true, force: true }); }
});
test("deploy: la pagina si alleggerisce dentro _site, prima del timbro del build ID; sulle PR gira in modo rigoroso", () => {
  const y = readFileSync(join(root, ".github/workflows/pages.yml"), "utf8"), pr = readFileSync(join(root, ".github/workflows/e2e-browser.yml"), "utf8");
  const i = y.indexOf("node scripts/pagina-leggera.mjs _site/app/index.html _site/app/index.html");
  assert.ok(i > y.indexOf("./_site/") && i < y.indexOf("__BUILD_SHA_PLACEHOLDER__/"), "dopo la copia, prima del timbro");
  assert.ok(y.indexOf("scripts/minifica-app.sh") < i, "esbuild è già installato dal passo di app.js");
  assert.ok(!/pagina-leggera\.mjs _site[^\n]*--rigoroso/.test(y), "in deploy un errore non ferma la pubblicazione");
  assert.match(pr, /node scripts\/pagina-leggera\.mjs app\/index\.html "\$RUNNER_TEMP\/index-leggera\.html" --rigoroso/);
  assert.match(pr, /node --test test\/pagina-leggera\.test\.mjs/);
});
