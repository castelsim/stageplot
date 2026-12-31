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
/* Lotto D (27/12/2026): strumenti che il server registra solo con un interruttore ancora spento. La guida pubblica NON li deve citare (sarebbe falsa);
   chi accende l'interruttore li toglie da qui e scrive le righe in IT e EN (e rivede la frase «non modifica mai»). */
const NON_ACCESI = ["modifica_palco"];
const tutti = [...server.matchAll(/server\.registerTool\("([a-z_]+)"/g)].map((m) => m[1]);
const strumenti = tutti.filter((s) => !NON_ACCESI.includes(s));
// Q6: i prompt del connettore (mcp-prompt.ts) stanno in una sezione a parte della guida, nello stesso elenco del server
const prompt = [...leggi("supabase/functions/_shared/mcp-prompt.ts").matchAll(/server\.registerPrompt\("([a-z_]+)"/g)].map((m) => m[1]);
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
    // N12_sem_3: `esporta` non ha il trattino basso. Gli strumenti si cercano per nome intero (anche senza «_»);
    // i nomi con «_» che non sono strumenti né prompt restano un errore (un nome vecchio rimasto nella guida).
    const codici = new Set([...leggi(p).matchAll(/<code>([a-z]+(?:_[a-z_]+)?)<\/code>/g)].map((m) => m[1]));
    const citati = new Set([...codici].filter((c) => c.includes("_") || strumenti.includes(c) || prompt.includes(c)));
    for (const s of strumenti) assert.ok(citati.has(s), p + ": manca lo strumento " + s);
    for (const c of citati) assert.ok(strumenti.includes(c) || prompt.includes(c), p + ": «" + c + "» non è uno strumento né un prompt del server");
    assert.ok(prompt.length === 5, "prompt letti dal server: " + prompt.join(","));
    for (const q of prompt) assert.ok(citati.has(q), p + ": manca il prompt " + q);
  }
});

test("la guida non cita gli strumenti non ancora accesi, e quelli in elenco esistono e sono dietro l'interruttore", () => {
  for (const n of NON_ACCESI) {
    assert.ok(tutti.includes(n), n + " non è uno strumento del server: toglilo da NON_ACCESI");
    assert.match(server, new RegExp('if \\(modifica\\.visibile\\) server\\.registerTool\\("' + n + '"'), n + " deve restare registrato solo a porta aperta");
    for (const p of [IT, EN]) assert.ok(!leggi(p).includes(n), p + ": cita " + n + ", che non è acceso");
  }
});

test("la guida dice la verità sulle annotazioni: «No» solo per gli strumenti readOnly del server, tutti gli altri dichiarano una modifica", () => {
  /* dinamico: vale anche per gli strumenti aggiunti dopo (es. prossimi_eventi) */
  const ro = {};
  for (const nome of strumenti) {
    const m = server.match(new RegExp('registerTool\\("' + nome + '"[\\s\\S]*?readOnlyHint: (true|false)'));
    assert.ok(m, nome + ": annotazione readOnlyHint non trovata");
    ro[nome] = m[1] === "true";
  }
  assert.ok(ro.tipi_elemento === true && ro.crea_progetto === false && ro.aggiorna_sezione === false, "lettura del server sana");
  for (const [p, no] of [[IT, /^No\b/], [EN, /^No\b/]]) {
    let visti = 0;
    for (const riga of leggi(p).split("<tr>")) {
      const celle = [...riga.matchAll(/<td>([\s\S]*?)<\/td>/g)].map((m) => m[1]);
      if (celle.length !== 3) continue;
      const nomi = [...celle[0].matchAll(/<code>([a-z_]+)<\/code>/g)].map((m) => m[1]);
      const dice = no.test(celle[2].replace(/<[^>]+>/g, "").trim());
      for (const n of nomi) { visti++; assert.equal(dice, ro[n], p + ": " + n + " è " + (ro[n] ? "di sola lettura" : "scrittura") + " nel server ma la guida dice «" + celle[2] + "»"); }
    }
    assert.equal(visti, strumenti.length, p + ": la tabella deve avere una riga per ogni strumento");
  }
});

test("il pannello dei permessi descritto nella guida usa le etichette vere dell'interfaccia (it.json, en.json)", () => {
  const it = JSON.parse(leggi("i18n/it.json")), en = JSON.parse(leggi("i18n/en.json"));
  const dec = (h) => h.replace(/&nbsp;/g, " ");
  for (const [p, d] of [[IT, it], [EN, en]]) {
    const h = dec(leggi(p));
    for (const k of ["agente.titolo", "agente.app.titolo", "agente.perm.note", "agente.perm.scrivi"])
      assert.ok(h.includes(d[k]), p + ": l'etichetta «" + d[k] + "» (" + k + ") non compare nella guida");
  }
});

test("la guida porta al primo risultato (scheda nella directory di Claude) e non promette elenchi dove il connettore non c'è", () => {
  for (const [p, h2] of [[IT, /<h2 id="inizio">/], [EN, /<h2 id="start">/]]) {
    const h = leggi(p);
    assert.match(h, h2, p);
    assert.ok(h.indexOf("https://claude.ai/directory/connectors/stageplot-it") > 0, p + ": manca il link diretto alla directory");
    assert.doesNotMatch(testoVisibile(h), /verificat\w* da Anthropic|verified by Anthropic/i, p);
  }
  /* La registrazione automatica dei client OAuth è spenta per scelta: solo i client preregistrati entrano. Finché ChatGPT e Codex non sono in elenco, la guida non deve mandarci nessuno,
     né dire che basta l'indirizzo in un connettore personalizzato. Quando ci entreranno si cambiano insieme guida e test. */
  for (const [p, no, mai] of [[IT, /Non è ancora possibile: stageplot\.it non è nel loro elenco/, /aggiungi un connettore personalizzato|collegamento manuale/i], [EN, /Not possible yet: stageplot\.it is not in their directory/, /add a custom connector|manual setup/i]]) {
    assert.match(testoVisibile(leggi(p)), no, p);
    assert.doesNotMatch(testoVisibile(leggi(p)), mai, p);
  }
  assert.doesNotMatch(leggi("llms.txt"), /da Claude, ChatGPT o Codex\? Sì/);
});

test("prossimi_eventi: la guida dice la finestra del server (un anno), non quella vecchia di 31 giorni", () => {
  assert.match(server, /giorni: z\.number\(\)\.int\(\)\.min\(1\)\.max\(366\)/);
  assert.match(leggi(IT), /da oggi, fino a un anno avanti/);
  assert.match(leggi(EN), /from today, up to one year ahead/);
});

test("la guida non manda nessuno alla chiave personale: la vedono solo gli account abilitati (0112)", () => {
  const app = leggi("index.template.html");
  assert.match(app, /A\.abilitato\(function\(ab\)\{ var c=document\.getElementById\("agChiaviSez"\); if\(c\) c\.style\.display=ab\?""\:"none"/, "se la chiave si apre a tutti, si può rivedere questa regola");
  for (const p of [IT, EN, "llms.txt"]) assert.doesNotMatch(testoVisibile(leggi(p)), /chiave personale|genera una chiave|personal key|generate a .{0,12}key|spk_/i, p);
  /* la finestra «Usa con Claude»: ChatGPT si nomina solo nella riga che dice che non c'è ancora */
  for (const l of ["it", "en"]) for (const [k, v] of Object.entries(JSON.parse(leggi(`i18n/${l}.json`)))) if (/^(claude|agente)\./.test(k) && k !== "claude.aiutoChatgpt") assert.ok(!v.includes("ChatGPT"), l + " " + k + ": il pannello promette un collegamento che non c'è");
});

test("nessun titolo e nessun link promette ChatGPT o Codex finché non sono in elenco (a gennaio si aggiorna insieme alla guida)", () => {
  for (const [p, t] of [[IT, "Collega stageplot.it a Claude"], [EN, "Connect stageplot.it to Claude"]]) {
    const h = leggi(p);
    assert.ok(h.includes(`<title>${t}</title>`) && h.includes(`<h1>${t}</h1>`) && h.includes(`"headline": "${t}"`), p);
    for (const m of ["og:title", "twitter:title"]) assert.ok(h.includes(`="${m}" content="${t}"`), p + " " + m);
  }
  for (const p of ["index.html", "guida/index.html", "guida/tutorial/index.html", "guida/come-fare-uno-stage-plot/index.html"])
    for (const [a] of leggi(p).matchAll(/<a [^>]*href="\/(?:en\/guide\/connector|guida\/connettore)\/"[\s\S]*?<\/a>/g)) assert.doesNotMatch(a, /ChatGPT|Codex/, p);
  for (const r of leggi("llms.txt").split("\n").filter((x) => /^- \[.*\]\(.*\/(connettore|connector)\//.test(x))) assert.doesNotMatch(r, /ChatGPT|Codex/);
});

test("i limiti scritti nella guida sono quelli del codice", () => {
  const sql = leggi("supabase/migrations/0104_oauth_tabelle_rpc.sql");
  assert.match(sql, /v_n > 60 or v_giorno > 2000/);
  const it = leggi(IT);
  assert.match(it, /60 richieste al minuto e 2\.000 al giorno/);
  assert.match(leggi(EN), /60 requests a minute and 2,000 a day/);
  /* P0 (25/12): i disegni nuovi si contano al giorno (0114 account e tetto del servizio, 0137 `limite_disegni`): guida e strumento dicono quel numero, non i 100 di 0113 */
  assert.match(leggi("supabase/migrations/0137_mcp_c2_esportazioni.sql"), /render_tetto_account'\), 10\)/);
  assert.match(server, /up to 10 new drawings a day per account/);
  assert.match(it, /fino a 10 disegni nuovi al giorno per account; anche il servizio intero ha un limite giornaliero/);
  assert.match(leggi(EN), /up to 10 new drawings a day per account; the whole service also has a daily limit/);
  assert.doesNotMatch(server + it + leggi(EN), /100 a day|100 al giorno|20 exports an hour|20 esportazioni all'ora/);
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
      const pagina = m[1].split("?")[0];   /* senza la versione: /favicon.svg?v=4 */
      if (pagina === "/" || pagina === "/favicon.svg") continue;
      const prima = pagina.split("/")[1];
      assert.match(allowlist, new RegExp("(^|\\s)" + prima + "(\\s|$)"), p + ": " + pagina + " non pubblicata");
      const f = pagina.replace(/^\//, "") + (pagina.endsWith("/") ? "index.html" : "");
      assert.ok(existsSync(join(root, f)) || /^app\/$/.test(pagina.slice(1)), p + ": " + pagina + " non esiste");
    }
    assert.ok(h.includes("/privacy/#agenti") && h.includes("/termini/#agenti"), p + ": rimandi a privacy e termini");
  }
});

test("pagine sane: lingua, canonical, hreflang reciproco, CSP con la sola casella «Scrivici», viewport, contatto di supporto", () => {
  const it = leggi(IT), en = leggi(EN);
  assert.match(it, /<html lang="it">/); assert.match(en, /<html lang="en">/);
  for (const [h, url] of [[it, "https://stageplot.it/guida/connettore/"], [en, "https://stageplot.it/en/guide/connector/"]]) {
    assert.ok(h.includes('<link rel="canonical" href="' + url + '">'));
    assert.ok(h.includes('hreflang="it" href="https://stageplot.it/guida/connettore/"') && h.includes('hreflang="en" href="https://stageplot.it/en/guide/connector/"'));
    /* dal 29/12/2026 un solo script, la casella «Scrivici: bug, idee»: il resto solo blocchi JSON-LD */
    assert.match(h, /script-src 'self';/); assert.doesNotMatch(h.replace('<script src="/biglietteria/scrivici.js?v=1" defer></script>', ""), /<script(?![^>]*type="application\/ld\+json")/i, "solo la casella e blocchi JSON-LD");
    assert.match(h, /<meta name="viewport"/); assert.match(h, /mailto:info@stageplot\.it/);
    assert.match(h, /https:\/\/mcp\.stageplot\.it\//);
  }
});

test("niente prezzi, abbonamenti, crediti o «gratis per sempre»; niente dati reali; niente email personale", () => {
  for (const p of [IT, EN, "privacy/index.html", "termini/index.html"]) {
    const sezione = p.startsWith("privacy") ? leggi(p).split('id="agenti"')[1].split("<h2>11.")[0] : p.startsWith("termini") ? leggi(p).split('id="agenti"')[1].split("<h2>12.")[0] : leggi(p);
    const t = testoVisibile(sezione);
    assert.doesNotMatch(t, /€|\bEUR\b|\$\s?\d|abbonament|subscription|credit[io]|(gratis|gratuit\w+|free)\s+(per sempre|forever)|\bprezz|\bprice|upgrade|a pagamento|pay\b|premium|carnet/i, p);
    assert.doesNotMatch(sezione, /castellansimone|gmail\.com/i, p + ": il contatto del connettore è info@stageplot.it");
  }
});

test("privacy: la sezione agenti dichiara ogni dato restituito dal server e non promette ciò che non c'è", () => {
  const priv = leggi("privacy/index.html").split('id="agenti"')[1].split("<h2>11.")[0];
  for (const parola of ["identificativo del progetto", "data di ultimo aggiornamento", "bloccato", "scene", "elementi", "etichette", "scheda evento", "numeri di telefono oscurati", "Cloudflare", "24 ore", "2 giorni", "30 giorni", "Revoca", "info@stageplot.it", "art. 6.1.b"])
    assert.ok(priv.includes(parola), "privacy § 10 non cita: " + parola);
  assert.ok(priv.includes("data di ultimo aggiornamento, data e ora dell'evento (le ricaviamo dallo stage plot e dalla scheda evento), se il progetto ha la scheda, stato «bloccato»"), "privacy § 10: manca la frase approvata su data e ora dell'evento e su «se il progetto ha la scheda»");
  assert.match(leggi("privacy/index.html"), /<tr><td>Cloudflare<\/td>/);
});

test("privacy e guida inglese: telefoni, Cestino e link vivi come fa davvero il connettore (testo approvato il 27/12/2026)", () => {
  const priv = leggi("privacy/index.html").split('id="agenti"')[1].split("<h2>11.")[0];
  for (const frase of [
    "oscurati: l'assistente li legge interi solo se attivi il permesso «Condivisione» e li chiedi",
    "Può anche spostare nel Cestino una bozza creata da lui nelle ultime 24 ore e mai salvata da te. Creare link permanenti richiede il permesso «Condivisione», spento finché non lo attivi tu.",
    "Vede gli indirizzi dei link vivi che hai già creato, non i link di condivisione dell'editor.",
  ]) assert.ok(priv.includes(frase), "privacy § 10: manca «" + frase + "»");
  assert.ok(!priv.includes("salvo richiesta esplicita"), "privacy § 10: frase superata sui telefoni");
  const en = leggi(EN);
  assert.ok(en.includes('only if you turn on the "Sharing" permission and ask for them') && en.includes("addresses of the live links you have already created"));
  assert.doesNotMatch(en, /masked unless you ask for them/);
});

test("dati strutturati (25/12/2026): Article + BreadcrumbList + FAQPage validi, FAQ = «Problemi comuni» visibili, hreflang x-default e sitemap con alternate", () => {
  const sm = leggi("sitemap.xml");
  for (const [p, rel] of [[IT, "guida/connettore/"], [EN, "en/guide/connector/"]]) {
    const h = leggi(p);
    const blocchi = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
    assert.equal(blocchi.length, 1, p);
    const g = blocchi[0]["@graph"];
    const tipo = (t) => g.find((n) => n["@type"] === t);
    assert.equal(tipo("Article").mainEntityOfPage, "https://stageplot.it/" + rel);
    assert.equal(tipo("BreadcrumbList").itemListElement.length, 3);
    const faq = tipo("FAQPage").mainEntity;
    assert.equal(faq.length, 6, p + ": 6 problemi comuni");
    const visibile = testoVisibile(h).replace(/\s+/g, " ");
    for (const q of faq) {
      assert.ok(visibile.toLowerCase().includes(q.acceptedAnswer.text.slice(0, 40).toLowerCase()), p + ": risposta non visibile in pagina: " + q.name);
      assert.match(q.acceptedAnswer.text, /^\p{Lu}/u, p + ": «text» deve iniziare con la maiuscola: " + q.acceptedAnswer.text.slice(0, 30));
      for (const s of [q.name, q.acceptedAnswer.text]) {
        assert.equal((s.match(/«/g) || []).length, (s.match(/»/g) || []).length, p + ": caporali spaiate: " + s.slice(0, 40));
        assert.equal((s.match(/"/g) || []).length % 2, 0, p + ": virgolette spaiate: " + s.slice(0, 40));
      }
    }
    assert.match(h, /hreflang="x-default" href="https:\/\/stageplot\.it\/guida\/connettore\/"/);
    const blocco = sm.slice(sm.indexOf("<loc>https://stageplot.it/" + rel + "</loc>"));
    assert.match(blocco.slice(0, blocco.indexOf("</url>")), /hreflang="it"[\s\S]*hreflang="en"[\s\S]*hreflang="x-default"/);
  }
});

test("termini §11 (25/12/2026): la frase sul Cestino è quella approvata da Simone, identica, e la data dei termini è 25 dicembre 2026", () => {
  const FRASE = "Se colleghi un assistente, può spostare nel Cestino solo i progetti creati da lui nelle ultime 24 ore e che non hai modificato nell'editor; dal Cestino li recuperi quando vuoi. L'assistente non può eliminare nulla per sempre.";
  const t = leggi("termini/index.html");
  assert.equal(t.split(FRASE).length - 1, 1, "la frase approvata compare una sola volta, parola per parola");
  assert.ok(t.split('id="agenti"')[1].split("<h2>12.")[0].includes(FRASE), "sta nella sezione 11 (uso tramite assistenti)");
  assert.match(t, /<p class="updated">Ultimo aggiornamento: 31 dicembre 2026 \(indirizzo di contatto info@stageplot\.it; il 25 dicembre: uso tramite assistenti, sezione 11\)<\/p>/);
});

test("gli errori di permesso del server dicono il percorso con le etichette vere del pannello (inglese e italiano)", () => {
  const it = JSON.parse(leggi("i18n/it.json")), en = JSON.parse(leggi("i18n/en.json"));
  const riga = /const PERMESSI = (.*) as const;/.exec(server)[1], frase = /export const accendi[\s\S]*?;\n/.exec(server)[0];
  for (const [p, k] of [["note", "note"], ["scrittura", "scrivi"], ["condivisione", "condividi"]])
    assert.ok(riga.includes(`${p}: ["${en["agente.perm." + k]}", "${it["agente.perm." + k]}"]`), p + ": etichetta diversa dal pannello");
  for (const k of ["agente.titolo", "agente.app.titolo"]) for (const d of [en, it]) assert.ok(frase.includes(`'${d[k]}'`), k + ": «" + d[k] + "» non è nella frase");
  for (const p of ["note", "scrittura", "condivisione"]) assert.ok(server.includes(`accendi("${p}")`), p + ": nessun errore lo dice");
});
