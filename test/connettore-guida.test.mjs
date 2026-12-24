/* Le pagine pubbliche del connettore (24/12/2026, lotto U3): guida IT/EN, sezione agenti di privacy e termini.
   Controlli senza browser: la guida elenca ESATTAMENTE gli strumenti del server, i link interni portano a pagine pubblicate,
   le pagine sono nell'allowlist del deploy e in sitemap, nessun prezzo né promessa di pagamento (OpenAI vieta l'upsell). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const leggi = (p) => readFileSync(join(root, p), "utf8");
const IT = "guida/connettore/index.html", EN = "en/guide/connector/index.html";
const wf = leggi(".github/workflows/pages.yml");
const allowlist = wf.slice(wf.indexOf("rsync -a"), wf.indexOf("./_site/"));
const server = leggi("supabase/functions/_shared/mcp-server.ts");
const strumenti = [...server.matchAll(/server\.registerTool\("([a-z_]+)"/g)].map((m) => m[1]);
const testoVisibile = (h) => h.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ");

test("le pagine esistono, sono nell'allowlist del deploy, in sitemap e in llms.txt", () => {
  for (const p of [IT, EN]) assert.ok(existsSync(join(root, p)), p);
  assert.match(allowlist, /(^|\s)en(\s|$)/, "cartella en/ non pubblicata");
  assert.match(allowlist, /(^|\s)guida(\s|$)/);
  const sm = leggi("sitemap.xml");
  assert.match(sm, /<loc>https:\/\/stageplot\.it\/guida\/connettore\/<\/loc>/);
  assert.match(sm, /<loc>https:\/\/stageplot\.it\/en\/guide\/connector\/<\/loc>/);
  assert.match(leggi("llms.txt"), /stageplot\.it\/guida\/connettore\//);
  assert.match(wf, /node --test test\/connettore-guida\.test\.mjs/, "la CI lancia questo test");
});

test("la guida (IT e EN) cita tutti e soli gli strumenti del server", () => {
  assert.ok(strumenti.length >= 13, "strumenti letti dal server: " + strumenti.join(","));
  for (const p of [IT, EN]) {
    const citati = new Set([...leggi(p).matchAll(/<code>([a-z]+_[a-z_]+)<\/code>/g)].map((m) => m[1]));
    for (const s of strumenti) assert.ok(citati.has(s), p + ": manca lo strumento " + s);
    for (const c of citati) assert.ok(strumenti.includes(c), p + ": «" + c + "» non è uno strumento del server");
  }
});

test("la guida dice la verità sulle annotazioni: sola lettura dove il server è readOnly, scrittura solo dove non lo è", () => {
  for (const nome of ["tipi_elemento", "controlla_disposizione", "elenco_progetti", "leggi_progetto", "esporta_stageplot", "leggi_scheda", "cerca_schede", "cronologia_scheda"]) {
    const re = new RegExp('registerTool\\("' + nome + '"[\\s\\S]*?readOnlyHint: (true|false)');
    assert.equal(server.match(re)[1], "true", nome + " deve essere readOnly");
  }
  for (const nome of ["crea_progetto", "link_vivo", "aggiungi_nota", "aggiorna_sezione", "ripristina_scheda"]) {
    const re = new RegExp('registerTool\\("' + nome + '"[\\s\\S]*?readOnlyHint: (true|false)');
    assert.equal(server.match(re)[1], "false", nome + " non è readOnly");
  }
});

test("i limiti scritti nella guida sono quelli del codice", () => {
  const sql = leggi("supabase/migrations/0104_oauth_tabelle_rpc.sql");
  assert.match(sql, /v_n > 60 or v_giorno > 2000/);
  const it = leggi(IT);
  assert.match(it, /60 richieste al minuto e 2\.000 al giorno/);
  assert.match(leggi(EN), /60 requests a minute and 2,000 a day/);
  assert.match(server, /20 exports an hour, 100 a day/);
  assert.match(server, /3 live links per project, 20 per account/);
  assert.match(server, /already created 50 projects in the last 24 hours/);
  assert.match(server, /limit of 500 projects/);
});

test("i link interni delle pagine portano a pagine e ancore che esistono", () => {
  const privacy = leggi("privacy/index.html"), termini = leggi("termini/index.html");
  assert.match(privacy, /<h2 id="agenti">10\. /);
  assert.match(termini, /<h2 id="agenti">11\. /);
  for (const p of [IT, EN]) {
    const h = leggi(p);
    for (const m of h.matchAll(/href="(\/[^"#]*)(#[^"]*)?"/g)) {
      const pagina = m[1];
      if (pagina === "/" || pagina === "/favicon.svg") continue;
      const prima = pagina.split("/")[1];
      assert.match(allowlist, new RegExp("(^|\\s)" + prima + "(\\s|$)"), p + ": " + pagina + " non pubblicata");
      const f = pagina.replace(/^\//, "") + (pagina.endsWith("/") ? "index.html" : "");
      assert.ok(existsSync(join(root, f)) || /^app\/$/.test(pagina.slice(1)), p + ": " + pagina + " non esiste");
    }
    assert.ok(h.includes("/privacy/#agenti") && h.includes("/termini/#agenti"), p + ": rimandi a privacy e termini");
  }
});

test("pagine sane: lingua, canonical, hreflang reciproco, CSP senza script, viewport, contatto di supporto", () => {
  const it = leggi(IT), en = leggi(EN);
  assert.match(it, /<html lang="it">/); assert.match(en, /<html lang="en">/);
  for (const [h, url] of [[it, "https://stageplot.it/guida/connettore/"], [en, "https://stageplot.it/en/guide/connector/"]]) {
    assert.ok(h.includes('<link rel="canonical" href="' + url + '">'));
    assert.ok(h.includes('hreflang="it" href="https://stageplot.it/guida/connettore/"') && h.includes('hreflang="en" href="https://stageplot.it/en/guide/connector/"'));
    assert.match(h, /script-src 'none'/); assert.doesNotMatch(h, /<script/i);
    assert.match(h, /<meta name="viewport"/); assert.match(h, /mailto:info@stageplot\.it/);
    assert.match(h, /https:\/\/mcp\.stageplot\.it\//);
  }
});

test("niente prezzi, abbonamenti, crediti o «gratis per sempre»; niente dati reali; niente email personale", () => {
  for (const p of [IT, EN, "privacy/index.html", "termini/index.html"]) {
    const sezione = p.startsWith("privacy") ? leggi(p).split('id="agenti"')[1].split("<h2>11.")[0] : p.startsWith("termini") ? leggi(p).split('id="agenti"')[1].split("<h2>12.")[0] : leggi(p);
    const t = testoVisibile(sezione);
    assert.doesNotMatch(t, /€|\bEUR\b|\$\s?\d|abbonament|subscription|credit[io]|per sempre|forever|\bprezz|\bprice|upgrade|a pagamento|pay\b|premium|carnet/i, p);
    assert.doesNotMatch(sezione, /castellansimone|gmail\.com/i, p + ": il contatto del connettore è info@stageplot.it");
  }
});

test("privacy: la sezione agenti dichiara ogni dato restituito dal server e non promette ciò che non c'è", () => {
  const priv = leggi("privacy/index.html").split('id="agenti"')[1].split("<h2>11.")[0];
  for (const parola of ["identificativo del progetto", "data di ultimo aggiornamento", "bloccato", "scene", "elementi", "etichette", "scheda evento", "numeri di telefono oscurati", "Cloudflare", "24 ore", "2 giorni", "30 giorni", "Revoca", "info@stageplot.it", "art. 6.1.b"])
    assert.ok(priv.includes(parola), "privacy § 10 non cita: " + parola);
  assert.match(leggi("privacy/index.html"), /<tr><td>Cloudflare<\/td>/);
});
