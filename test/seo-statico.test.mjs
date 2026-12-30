/* Controllo tecnico SEO/GEO delle pagine statiche indicizzabili (09/11/2026).
   Nasce da un controllo sul sito pubblicato: le guide nuove erano raggiungibili da una o due pagine sole,
   il loro Article non diceva chi pubblica, 34 pagine su 35 non avevano og:site_name e le anteprime
   social chiedevano tre versioni diverse della stessa immagine. Qui le regole che lo impediscono.
   L'elenco delle pagine viene dalla sitemap: una pagina nuova entra nei controlli da sola. */
import { test } from "node:test";
import { execFileSync } from "./aiuti/processi.mjs";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const leggi = (p) => readFileSync(join(root, p), "utf8");
const sitemap = leggi("sitemap.xml");
const pagine = [...sitemap.matchAll(/<loc>https:\/\/stageplot\.it\/([^<]*)<\/loc>/g)].map((m) => m[1]);
const file = (rel) => (rel || "") + "index.html";
const html = Object.fromEntries(pagine.map((rel) => [rel, leggi(file(rel))]));

/* Privacy e termini: pagine legali, senza anteprima social di proposito (nessuno le condivide). */
const SENZA_OG = new Set(["privacy/", "termini/"]);

function nodiLd(h) {
  const out = [];
  for (const m of h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    const j = JSON.parse(m[1]);
    const radice = Array.isArray(j) ? j : j["@graph"] || [j];
    for (const n of radice) out.push(n);
  }
  return out;
}

function linkInterni(h) {
  const out = new Set();
  for (const m of h.matchAll(/<a\s[^>]*href="([^"#?]+)/g)) {
    let u = m[1];
    if (u.startsWith("https://stageplot.it")) u = u.slice("https://stageplot.it".length);
    if (u.startsWith("/")) out.add(u.slice(1));
  }
  return out;
}

test("la sitemap elenca le pagine e ognuna ha il suo file", () => {
  assert.ok(pagine.length >= 30, "pagine in sitemap: " + pagine.length);
  for (const rel of pagine) assert.ok(existsSync(join(root, file(rel))), file(rel));
});

test("ogni pagina condivisibile dice il nome del sito, «stageplot.it», una volta sola", () => {
  /* Il marchio è «stageplot.it» col .it (decisione del 07/11/2026): è il nome che i social mostrano
     sopra il titolo dell'anteprima. */
  for (const rel of pagine) {
    if (SENZA_OG.has(rel)) continue;
    const m = [...html[rel].matchAll(/<meta property="og:site_name" content="([^"]*)">/g)];
    assert.equal(m.length, 1, (rel || "/") + ": og:site_name presente una volta");
    assert.equal(m[0][1], "stageplot.it", (rel || "/") + ": og:site_name");
  }
});

test("le anteprime social chiedono tutte la stessa versione dell'immagine", () => {
  /* Il ?v= serve a far riscaricare l'immagine a Facebook e LinkedIn: con versioni diverse una pagina
     resta con l'anteprima vecchia in cache. */
  const home = html[""].match(/<meta property="og:image" content="([^"]+)">/)[1];
  for (const rel of pagine) {
    if (SENZA_OG.has(rel)) continue;
    const h = html[rel];
    for (const m of h.matchAll(/<meta (?:property|name)="(?:og:image|twitter:image)" content="([^"]+)">/g)) {
      if (/\/preview\.png/.test(m[1])) assert.equal(m[1], home, (rel || "/") + ": " + m[1]);
    }
  }
});

test("ogni Article dice chi scrive e chi pubblica, collegati alle entità della home e del sito personale", () => {
  /* Senza publisher e senza @id dell'autore, per chi legge i dati strutturati (Google, motori AI)
     la guida è di uno sconosciuto: l'entità «Simone Castellan, sound engineer» non si collega. */
  let articoli = 0;
  for (const rel of pagine) {
    for (const n of nodiLd(html[rel])) {
      if (n["@type"] !== "Article") continue;
      articoli++;
      const dove = (rel || "/") + ": ";
      assert.ok(n.headline && n.headline.length <= 110, dove + "headline");
      assert.ok(n.image, dove + "image");
      assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(n.datePublished || ""), dove + "datePublished");
      assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(n.dateModified || ""), dove + "dateModified");
      assert.equal(n.mainEntityOfPage, "https://stageplot.it/" + rel, dove + "mainEntityOfPage");
      assert.equal(n.author && n.author["@id"], "https://simonecastellan.com/#person", dove + "author @id");
      assert.ok(n.author && n.author.jobTitle, dove + "author jobTitle");
      assert.equal(n.publisher && n.publisher["@id"], "https://stageplot.it/#org", dove + "publisher @id");
      assert.ok(n.publisher && n.publisher.logo && n.publisher.logo.url, dove + "publisher logo");
    }
  }
  assert.ok(articoli >= 25, "Article trovati: " + articoli);
});

test("nessuna pagina indicizzabile è quasi orfana: almeno 3 altre pagine della sitemap la linkano", () => {
  /* Il 09/11 le guide «scheda tecnica di un convegno» e «disposizione del coro» erano linkate solo
     dall'indice delle guide (e una dalla landing del coro): Google le trova tardi e le pesa poco. */
  const entrata = Object.fromEntries(pagine.map((rel) => [rel, new Set()]));
  for (const da of pagine) {
    for (const a of linkInterni(html[da])) if (a !== da && entrata[a]) entrata[a].add(da);
  }
  const poche = pagine.filter((rel) => rel && entrata[rel].size < 3).map((rel) => rel + " (" + entrata[rel].size + ")");
  assert.deepEqual(poche, [], "pagine con meno di 3 link in entrata");
});

test("llms.txt elenca ogni pagina della sitemap", () => {
  /* llms.txt è l'indice che leggono i motori AI: una guida nuova che manca lì per loro non esiste. */
  const l = leggi("llms.txt");
  const manca = pagine.filter((rel) => l.indexOf("(https://stageplot.it/" + rel + ")") === -1);
  assert.deepEqual(manca, [], "pagine della sitemap assenti da llms.txt");
});

test("le miniature del PDF d'esempio in home hanno la versione WebP leggera, col JPG come ripiego", () => {
  /* Erano quattro JPG da 120-300 KB (circa 880 KB) per figure larghe al massimo ~280 px. */
  const h = html[""];
  const figure = [...h.replace(/<div class="tre"[\s\S]*?<\/div>/, "").matchAll(/<img src="\/img\/(esemplare-tributo-(?:tastiere|riga-channel-list|riga-monitor|riga-carichi))\.jpg"/g)].map((m) => m[1]);
  assert.equal(figure.length, 4, "quattro ritagli");
  for (const n of figure) {
    const largo = /tastiere$/.test(n) ? 960 : 1080, webp = "img/" + n + "-" + largo + ".webp";
    assert.ok(existsSync(join(root, webp)), webp + " esiste");
    /* 25/12/2026: più varianti (360/480/640) e «sizes» uguale alla larghezza vera della miniatura (oggi 440-560 px):
       prima il computer a densità 1 scaricava la 640 per una figura da 260 px. */
    const re = new RegExp('<picture><source type="image/webp" srcset="(/img/' + n + '-480\\.webp 480w, /img/' + n + '-720\\.webp 720w, /' + webp.replace(/\./g, "\\.") + ' ' + largo + 'w)" sizes="([^"]+)"><img src="/img/' + n + '\\.jpg"');
    const m = h.match(re);
    assert.ok(m, n + ": <picture> con tre WebP prima del JPG");
    for (const f of m[1].split(", ").map((x) => x.split(" ")[0].slice(1))) assert.ok(existsSync(join(root, f)), f + " (citata nello srcset) esiste");
    const ultima = +(m[2].match(/(\d+)px$/) || [])[1];
    assert.ok(ultima > 0 && ultima <= 560, n + ": sizes sul computer = larghezza del ritaglio, non più grande (" + m[2] + ")");
    assert.ok(statSync(join(root, webp)).size * 2 < statSync(join(root, "img/" + n + ".jpg")).size, n + ": la WebP pesa meno della metà");
  }
  assert.match(h, /\.pagine picture\{display:block\}/, "il <picture> non cambia l'impaginazione delle miniature");
});

test("home (25/12/2026): il parere in prima schermata è parola per parola quello di «Dicono di noi», e le tre pagine sotto il foglio puntano a file veri", () => {
  const h = readFileSync(join(root, "index.html"), "utf8");
  const hero = h.match(/<blockquote class="parere-hero"><p>(«[^<]+»)<\/p>/);
  assert.ok(hero, "parere in testata");
  const dicono = h.slice(h.indexOf('id="dicono"'));
  assert.ok(dicono.includes(hero[1].slice(1, -1)), "stesse parole del parere già pubblicato con permesso");
  const tre = h.match(/<div class="tre"[\s\S]*?<\/div>/)[0];
  const srcs = [...tre.matchAll(/(?:srcset|src)="(\/img\/[^" ]+)/g)].map((x) => x[1]);
  assert.ok(srcs.length >= 6);
  for (const s of srcs) assert.ok(existsSync(join(root, s.slice(1))), s + " esiste");
  assert.equal([...tre.matchAll(/<a href="\/img\/esemplare-tributo-pop-band-orchestra\.pdf#page=\d"/g)].length, 3);
});

test("home (25/12/2026): la riga del connettore rimanda alla guida vera e non promette ChatGPT finché non è provato", () => {
  const h = readFileSync(join(root, "index.html"), "utf8");
  const m = h.match(/<p class="conn-hero">[\s\S]*?<\/p>/);
  assert.ok(m, "riga del connettore in testata");
  assert.match(m[0], /href="\/guida\/connettore\/"/);
  assert.ok(existsSync(join(root, "guida/connettore/index.html")), "guida esiste");
  assert.doesNotMatch(m[0], /ChatGPT/, "solo ciò che è provato dal vivo (Claude)");
});

test("il tema scuro vale solo a schermo: chi stampa col telefono in scuro non deve avere grigio chiaro su bianco", () => {
  const file = execFileSync("git", ["ls-files", "*.css", "*.html"], { cwd: root, encoding: "utf8" }).split("\n").filter((f) => f && !/^(app\/|src\/|vendor\/|test\/|index\.template)/.test(f));
  let visti = 0;
  for (const f of file) for (const [q] of readFileSync(join(root, f), "utf8").matchAll(/@media[^{;]*prefers-color-scheme\s*:\s*dark[^{;]*/g)) { visti++; assert.match(q, /^@media screen and /, f + ": «" + q.trim() + "» arriva fino alla carta"); }
  assert.ok(visti >= 9, "il controllo trova i temi scuri: " + visti);
});

test("ogni ImageObject con contentUrl ha i metadati di licenza e autore che Search Console chiede", () => {
  /* 30/12/2026, avviso «Metadati immagine»: in stage-plot/orchestra due immagini avevano solo didascalia e autore.
     Si guardano tutte le pagine del repository, anche quelle fuori sitemap, a qualsiasi profondità del JSON-LD. */
  const tutte = execFileSync("git", ["ls-files", "*.html"], { cwd: root, encoding: "utf8" }).split("\n").filter((f) => f && !/^(app\/|src\/|vendor\/|test\/|index\.template)/.test(f));
  const immagini = [];
  const visita = (n, dove) => {
    if (!n || typeof n !== "object") return;
    if (n["@type"] === "ImageObject" && n.contentUrl) immagini.push([dove, n]);
    for (const v of Object.values(n)) visita(v, dove);
  };
  for (const f of tutte) visita(nodiLd(leggi(f)), f);
  assert.ok(immagini.length >= 3, "ImageObject con contentUrl trovati: " + immagini.length);
  for (const [dove, n] of immagini) {
    for (const campo of ["creditText", "copyrightNotice", "license", "acquireLicensePage"]) assert.ok(n[campo], dove + " " + n.contentUrl + ": manca " + campo);
    assert.ok(n.creator && n.creator.name, dove + " " + n.contentUrl + ": manca creator.name");
  }
});
