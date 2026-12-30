#!/usr/bin/env node
/* Genera preview.png (1200x630): l'immagine che Google, WhatsApp, Slack e i social mostrano
 * al posto del sito. La usano TUTTE le pagine — landing, /app/, /guida/*, /consulenza/, /stage-plot/*.
 *
 * PERCHE' ESISTE QUESTO FILE. Fino al 10/09/2026 preview.png era un PNG statico senza sorgente:
 * l'ultima volta l'aveva toccato qualcuno l'08/08. Risultato, il 10/09 l'anteprima diceva ancora
 * «Ogni canale. Ogni cavo. Ogni watt.» (slogan sostituito il 22/08), «quartetto.stageplot» (il
 * progetto d'esempio si chiama quartetto-rock) e soprattutto «8,6 kW» — il numero ELETTRICAMENTE
 * FALSO corretto nella PR #59, perche' le voci dei carichi non sommavano a quel totale. Nessuno
 * poteva tenerlo allineato: non c'era niente da modificare, solo pixel.
 *
 * Quindi l'anteprima non RIPETE i dati della landing: LI LEGGE. Titolo, promessa, nome del progetto
 * d'esempio e le sue misure arrivano da index.html. Se domani la landing cambia lo slogan o i kW,
 * qui cambiano da soli — e finche' nessuno rigenera il PNG il presidio in test/engines.test.mjs
 * diventa rosso, perche' confronta la landing di oggi con ops/anteprima-social.json.
 *
 * Uso:  node ops/anteprima-social.mjs          → riscrive preview.png, biglietteria/anteprima.png e ops/anteprima-social.json
 *       node ops/anteprima-social.mjs --html   → stampa solo l'HTML sorgente (per guardarlo nel browser)
 *
 * VINCOLO: il rendering vuole Chrome. Per questo i PNG stanno nel repo e in CI si verificano i DATI, non i pixel.
 */
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

/* ── I dati: uno solo li possiede, la landing ──────────────────────────────── */
export function datiDallaLanding(landing) {
  const scava = (re, cosa) => {
    const m = landing.match(re);
    if (!m) throw new Error(`Nella landing non trovo piu ${cosa} (${re}). L'anteprima social si genera da li: aggiorna il pescaggio invece di scrivere il valore a mano.`);
    return m;
  };

  /* Il titolo e' l'H1, spezzato dove lo spezza la pagina: il testo normale + la parte in evidenza <em>
     («Lo stage plot che il» + «service capisce.»). Dalla landing del 23/10 non c'e' piu' il kicker nell'H1
     ne' il <br>: l'accento e' l'<em>. */
  const h1 = scava(/<h1[^>]*>([\s\S]*?)<\/h1>/, "l'H1")[1].replace(/<\/em>([.!?])/, "$1</em>");
  const righe = h1.split(/<em>|<\/em>/i).map((x) => x.replace(/<[^>]*>/g, "").trim()).filter(Boolean);

  /* La promessa: il grassetto del lead dell'apertura («stageplot.it e' un editor gratuito nel browser») e
     il resto della frase fino ai due punti («per disegnare il palco in scala») */
  const lead = scava(/<p class="lead">([\s\S]*?)<\/p>/, "il lead dell'apertura")[1];
  const forte = (lead.match(/<b>([\s\S]*?)<\/b>/) || [, ""])[1].replace(/<[^>]*>/g, "").trim();
  const piano = lead.replace(/<[^>]*>/g, "").trim().slice(forte.length).split(/[:.]/)[0].trim();

  /* Il documento d'esempio mostrato nell'apertura: il nome dalla didascalia, le misure dal suo secondo pezzo */
  const progetto = scava(/<figcaption><span><b>([^<]+)<\/b>/, "il nome del documento d'esempio")[1].trim();
  const misure = scava(/<span>palco ([\d,]+ × [\d,]+) m · scala ([\d:]+)<\/span>/, "le misure e la scala del documento d'esempio");
  const totali = [{ n: misure[1], unita: "m" }, { n: "scala", unita: misure[2] }];

  /* Anche il marchio arriva da li: e' lo stesso SVG dell'intestazione, ingrandito */
  const logo = scava(/<a class="logo" href="\/">\s*(<svg[\s\S]*?<\/svg>)/, "il logo dell'intestazione")[1]
    .replace(/width="\d+" height="\d+"/, 'width="30" height="30"');

  return { righe, forte, piano, progetto, totali, logo };
}

/* ── La pagina: 1200x630, nella grafica «Tavola» come il resto del sito: logo, carattere e colori del marchio. A destra il
   disegno vero dell'esemplare (la stessa immagine dell'apertura), con l'elemento scelto in giallo. ── */
const incluso = (f, tipo) => `data:${tipo};base64,${readFileSync(join(root, f)).toString("base64")}`;
const CARATTERE = () => ["Regular:400", "Medium:500", "SemiBold:600"].map((x) => {
  const [n, w] = x.split(":");
  return `@font-face{font-family:Barlow;font-weight:${w};src:url(${incluso(`vendor/barlow/Barlow-${n}.woff2`, "font/woff2")})}`;
}).join("");
export function paginaAnteprima(d) {
  const somma = d.totali.map((t) => `${t.n} ${t.unita}`).join(" · ");
  return `<!doctype html><html lang="it"><head><meta charset="utf-8"><style>${CARATTERE()}
  *{margin:0;padding:0;box-sizing:border-box}
  html,body{width:1200px;height:630px;overflow:hidden}
  body{background:#dde3ea;color:#17233d;padding:28px;font-family:Barlow}
  .foglio{height:574px;display:grid;grid-template-columns:1fr 480px;background:#fff;border:2px solid #17233d}
  .sx{display:flex;flex-direction:column;padding:40px 24px 36px 44px}
  .marchio{height:52px;align-self:flex-start}
  h1{margin:auto 0 24px;font-size:80px;line-height:1;letter-spacing:-.022em;font-weight:600}
  .sub{margin-bottom:auto;font-size:29px;line-height:1.32;color:#52607a;max-width:560px}
  .sub b{color:#17233d;font-weight:600}
  .dx{display:flex;flex-direction:column;border-left:2px solid #17233d}
  .disegno{position:relative;width:456px;margin:12px auto 10px}
  .disegno img{display:block;width:100%}
  .disegno i{position:absolute;left:58.6%;top:36.6%;width:13%;height:9.8%;border:2px solid #2f6bea;border-radius:5px}
  .disegno i+i{left:64.1%;top:44.5%;width:4.3%;height:.95%;border:0;border-radius:0;background:#1d56cf;mix-blend-mode:screen}   /* il nome delle tastiere in blu, come nella home */
  .barra{margin-top:auto;display:flex;border-top:2px solid #17233d;font-size:19px;line-height:52px;white-space:nowrap}
  .barra b{font-weight:600;padding:0 16px;flex:1}
  .barra span{padding:0 14px;border-left:1.5px solid #b9c3d0;font-variant-numeric:tabular-nums}
</style></head><body><div class="foglio">
  <div class="sx"><img class="marchio" src="${incluso("marchio/logo.svg", "image/svg+xml")}" alt="">
    <h1>${d.righe.join(" ")}</h1>
    <p class="sub"><b>${d.forte}</b>${d.piano ? " " + d.piano : ""}.</p></div>
  <div class="dx"><div class="disegno"><img src="${incluso("img/esemplare-tributo-apertura.jpg", "image/jpeg")}" alt=""><i></i><i></i></div>
    <div class="barra"><b>${d.progetto.split(" · ").pop()}</b><span>${somma}</span></div></div>
</div></body></html>`;
}

/* L'anteprima della biglietteria (biglietteria/anteprima.png): stesse parole di prima, stessa pianta, grafica nuova. */
export function paginaBiglietteria() {
  const occupati = new Set([2, 3, 8, 18, 19, 21, 27, 31, 37]), scelto = 24;
  const posti = Array.from({ length: 42 }, (_, i) => `<i class="${i === scelto ? "si" : occupati.has(i) ? "no" : ""}"></i>`).join("");
  return `<!doctype html><html lang="it"><head><meta charset="utf-8"><style>${CARATTERE()}
  *{margin:0;padding:0;box-sizing:border-box}
  html,body{width:1200px;height:630px;overflow:hidden}
  body{background:#dde3ea;color:#17233d;padding:28px;font-family:Barlow}
  .foglio{height:574px;display:grid;grid-template-columns:1fr 500px;background:#fff;border:2px solid #17233d}
  .sx{display:flex;flex-direction:column;padding:40px 24px 36px 44px}
  .marchio{height:52px;align-self:flex-start}
  h1{margin:auto 0 24px;font-size:96px;line-height:1;letter-spacing:-.022em;font-weight:600}
  p{margin-bottom:auto;font-size:34px;line-height:1.3;color:#52607a}
  .dx{border-left:2px solid #17233d;padding:40px 41px}
  .palco{height:64px;border:2px solid #93a0b5;background:#e6ebf1;color:#52607a;font-size:24px;font-weight:600;letter-spacing:.3em;text-indent:.3em;text-align:center;line-height:60px;margin-bottom:34px}
  .posti{display:grid;grid-template-columns:repeat(7,52px);gap:14px 8.6px}
  .posti i{height:52px;border:2.5px solid #17233d;border-radius:4px;background:#fff}
  .posti .no{border-color:#d3dae5;background:#d3dae5}
  .posti .si{border-color:#1d56cf;background:#2f6bea}
</style></head><body><div class="foglio">
  <div class="sx"><img class="marchio" src="${incluso("marchio/logo.svg", "image/svg+xml")}" alt="">
    <h1>Prenota<br>il tuo posto</h1><p>Prenotazione gratuita.<br>Scegli i posti sulla pianta.</p></div>
  <div class="dx"><div class="palco">PALCO</div><div class="posti">${posti}</div></div>
</div></body></html>`;
}

/* ── Il rendering ──────────────────────────────────────────────────────────── */
if (process.argv[1] && process.argv[1].endsWith("anteprima-social.mjs")) {
  const dati = datiDallaLanding(readFileSync(join(root, "index.html"), "utf8"));
  const html = paginaAnteprima(dati);

  if (process.argv.includes("--html")) { process.stdout.write(html); process.exit(0); }

  const dir = mkdtempSync(join(tmpdir(), "anteprima-"));
  for (const [pagina, uscita] of [[html, "preview.png"], [paginaBiglietteria(), "biglietteria/anteprima.png"]]) {
  const sorgente = join(dir, "anteprima.html");
  writeFileSync(sorgente, pagina);
  execFileSync("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", [
    "--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1",
    "--window-size=1200,630", `--screenshot=${join(root, uscita)}`, `file://${sorgente}`,
  ], { stdio: "pipe" });
  }

  /* il disegno dell'orchestra pesa 300 KB a colori pieni e WhatsApp scarta le anteprime pesanti: 220 colori bastano, 100 KB.
     Niente -dither: ImageMagick arrotondava tutta la tavolozza e il fondo #dde3ea usciva verdino (#ddeeee) */
  execFileSync("magick", [join(root, "preview.png"), "-alpha", "off", "+dither", "-colors", "220", "-define", "png:compression-level=9", join(root, "preview.png")], { stdio: "pipe" });

  /* Il patto con il presidio: ecco con quali dati e' stato disegnato il PNG che sta nel repo. */
  writeFileSync(join(root, "ops/anteprima-social.json"), JSON.stringify(dati, null, 2) + "\n");
  console.log("✓ preview.png rigenerata dalla landing:",
    dati.righe.join(" "), "·", dati.progetto, "·", dati.totali.map((t) => t.n + " " + t.unita).join(" · "));
}
