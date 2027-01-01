/* La pagina di aiuto (31/12/2026), IT ed EN: è anche l'indirizzo di assistenza per lo store, quindi dev'esserci e non mentire.
   node --test test/aiuto.test.mjs */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const leggi = (p) => readFileSync(join(root, p), "utf8");
const PAGINE = { it: { file: "aiuto/index.html", url: "https://stageplot.it/aiuto/" }, en: { file: "en/help/index.html", url: "https://stageplot.it/en/help/" } };
const corpo = (h) => h.slice(h.indexOf("<body>"), h.indexOf("</body>"));

test("le due pagine si pubblicano: allowlist del deploy, sitemap, llms.txt, hreflang fra loro", () => {
  const wf = leggi(".github/workflows/pages.yml"), allowlist = wf.slice(wf.indexOf("rsync -a"), wf.indexOf("./_site/"));
  for (const c of ["aiuto", "en"]) assert.match(allowlist, new RegExp("(^|\\s)" + c + "(\\s|$)"), c + "/ non pubblicata: resterebbe 404");
  for (const p of Object.values(PAGINE)) {
    assert.ok(leggi("sitemap.xml").includes("<loc>" + p.url + "</loc>"), p.url + ": sitemap");
    assert.ok(leggi("llms.txt").includes(p.url), p.url + ": llms.txt");
    const h = leggi(p.file);
    for (const [l, altra] of Object.entries(PAGINE)) assert.ok(h.includes(`hreflang="${l}" href="${altra.url}"`), p.file + ": hreflang " + l);
  }
});

test("IT ed EN hanno le stesse domande, sezione per sezione", () => {
  const conti = (f) => corpo(leggi(f)).split("<h2 ").slice(1).map((s) => (s.match(/<h3>/g) || []).length);
  assert.deepEqual(conti(PAGINE.en.file), conti(PAGINE.it.file));
  assert.ok(conti(PAGINE.it.file).every((n) => n > 0));
});

test("ogni collegamento interno porta a una pagina e a un'ancora che ci sono", () => {
  for (const { file } of Object.values(PAGINE)) {
    const h = leggi(file), qui = corpo(h);
    for (const [, a] of qui.matchAll(/href="#([a-z-]+)"/g)) assert.ok(qui.includes(`id="${a}"`), file + ": #" + a);
    for (const [, perc, ancora] of qui.matchAll(/href="\/([^"#?]*)(?:\?[^"#]*)?(?:#([a-z-]+))?"/g)) {
      const f = perc.endsWith("/") || !perc ? perc + "index.html" : perc;
      /* app/index.html è generata da build.mjs */
      assert.ok(existsSync(join(root, f)), file + ": /" + perc);
      if (ancora) assert.ok(leggi(f).includes(`id="${ancora}"`), file + ": /" + perc + "#" + ancora);
    }
  }
});

test("le etichette citate fra virgolette sono quelle dell'interfaccia", () => {
  /* se un bottone cambia nome, la pagina di aiuto va riscritta: questo test lo dice */
  for (const [lingua, apre, chiude] of [["it", "«", "»"], ["en", "“", "”"]]) {
    const testi = new Set(Object.values(JSON.parse(leggi(`i18n/${lingua}.json`))).map((v) => String(v).replace(/…$/, "").trim()));
    /* le voci di «Funzioni avanzate» stanno nel vecchio dizionario src/ui-en.js: italiano -> inglese */
    for (const [, it, en] of leggi("src/ui-en.js").matchAll(/"([^"\\\n]+)"\s*:\s*"([^"\\\n]+)"/g)) testi.add(lingua === "it" ? it : en);
    const citate = [...corpo(leggi(PAGINE[lingua].file)).matchAll(new RegExp(apre + "([^" + chiude + "]+)" + chiude, "g"))].map((m) => m[1].replace(/…$/, ""));
    assert.ok(citate.length > 30, lingua + ": etichette lette " + citate.length);
    const diLegge = lingua === "it" ? ["scheda evento", "adatta alla pagina", "?"] : ["fit to page", "?"];   /* non sono bottoni di stageplot.it */
    assert.deepEqual([...new Set(citate.filter((c) => !testi.has(c) && !diLegge.includes(c)))], [], lingua);
  }
});

test("niente app per iPhone (non è pubblicata), prezzi o abbonamenti; il contatto è info@stageplot.it", () => {
  for (const { file } of Object.values(PAGINE)) {
    const testo = corpo(leggi(file)).replace(/<[^>]+>/g, " ");
    assert.ok(!/iphone|ipad|apple watch|app store|abbonament|subscri|prezzo|price|pagament|payment/i.test(testo), file);
    assert.deepEqual([...new Set(testo.match(/[\w.]+@[\w.]+\.\w+/g))], ["info@stageplot.it"], file);
  }
});

test("l'editor porta alla pagina dall'elenco delle guide, nella sua lingua", () => {
  const t = leggi("index.template.html"), f = t.slice(t.indexOf("function aiutoDomandeHtml"), t.indexOf("function aiutoRinfresca"));
  assert.match(f, /en\?"\/en\/help\/":"\/aiuto\/"/);
  assert.match(t, /\.join\(""\)\+aiutoDomandeHtml\(\);/);
});
