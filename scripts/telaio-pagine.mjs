/* Telaio comune delle pagine pubbliche di contenuto (lotto L1, 22/12/2026).
 *
 * Le 38 pagine di /guida/, /stage-plot/ e /alternative/ hanno la stessa intestazione scura, lo stesso piè (tre gruppi
 * come la landing), il link «Salta al contenuto» e <main id="contenuto">. Il testo del corpo, lo schema JSON-LD, title,
 * description e canonical NON si toccano: questo script cambia solo il guscio.
 *
 * Uso:  node scripts/telaio-pagine.mjs            applica (idempotente: rilanciarlo non cambia niente)
 *       node scripts/telaio-pagine.mjs --check    esce 1 se una pagina non ha il guscio canonico
 * Le funzioni generaHeader()/generaFooter() sono la fonte unica: il test le importa e confronta ogni pagina.
 */
import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
export const VERSIONE_CSS = "2";

export const SKIP = '<a class="skip" href="#contenuto">Salta al contenuto</a>';

export function generaHeader() {
  return `<header class="sp-head">
    <div class="sp-wrap">
      <a class="sp-logo" href="/">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="2" y="4" width="20" height="14" rx="2" stroke="#14b8a6" stroke-width="2"/><circle cx="9" cy="10" r="2" fill="#14b8a6"/><path d="M14 14h4" stroke="#14b8a6" stroke-width="2" stroke-linecap="round"/></svg>
        stageplot.it
      </a>
      <nav class="sp-menu" aria-label="Sezioni del sito">
        <a href="/guida/">Guide</a>
        <a href="/stage-plot/">Formazioni</a>
        <a href="/consulenza/">Consulenza</a>
      </nav>
      <a class="sp-btn" href="/app/">Apri l'editor</a>
    </div>
  </header>`;
}

export function generaFooter() {
  return `<footer class="sp-foot">
    <div class="sp-wrap">
      <nav class="gruppo" aria-label="Guide"><span>Guide</span>
        <a href="/guida/cos-e-uno-stage-plot/">Cos'è uno stage plot (stage plan)</a>
        <a href="/guida/come-fare-uno-stage-plot/">Come fare uno stage plot</a>
        <a href="/guida/stage-plot-in-scala/">Stage plot in scala</a>
        <a href="/guida/scheda-tecnica-band/">Scheda tecnica</a>
        <a href="/guida/rider-tecnico/">Rider tecnico</a>
        <a href="/guida/channel-list-input-list/">Channel list</a>
        <a href="/guida/assorbimento-elettrico-palco/">Assorbimento elettrico</a>
        <a href="/guida/esempi-stage-plot/">Esempi di stage plot</a>
        <a href="/guida/microfoni/">Microfoni riconosciuti</a>
        <a href="/guida/">Tutte le guide</a>
      </nav>
      <nav class="gruppo" aria-label="Stage plot per formazione"><span>Stage plot per formazione</span>
        <a href="/stage-plot/band/">Band</a>
        <a href="/stage-plot/jazz/">Jazz combo</a>
        <a href="/stage-plot/coro/">Coro</a>
        <a href="/stage-plot/bigband/">Big band</a>
        <a href="/stage-plot/acustica/">Acustico</a>
        <a href="/stage-plot/tributo/">Tribute band</a>
        <a href="/stage-plot/orchestra/">Orchestra</a>
        <a href="/stage-plot/chiesa/">Chiesa</a>
        <a href="/stage-plot/matrimonio/">Matrimonio</a>
        <a href="/stage-plot/dj/">DJ set</a>
        <a href="/stage-plot/festival/">Festival</a>
        <a href="/stage-plot/">Tutte le formazioni</a>
      </nav>
      <nav class="gruppo" aria-label="Altro"><span>Altro</span>
        <a href="/app/">Editor gratuito</a>
        <a href="/consulenza/">Consulenza</a>
        <a href="/alternative/">Alternative a Ridermaker e TecRider</a>
        <a href="/termini/">Termini</a>
        <a href="/privacy/">Privacy</a>
        <a href="https://www.instagram.com/stageplot.it/" target="_blank" rel="me noopener">Instagram</a>
      </nav>
      <p class="firma">© 2026 stageplot.it — Simone Castellan</p>
    </div>
  </footer>`;
}

export function paginePubbliche() {
  const out = [];
  for (const dir of ["guida", "stage-plot", "alternative"]) {
    const visita = (rel) => {
      const abs = join(root, rel);
      for (const n of readdirSync(abs)) {
        const r = join(rel, n), st = statSync(join(root, r));
        if (st.isDirectory()) { if (n !== "previews" && !n.startsWith(".")) visita(r); }
        else if (n === "index.html") out.push(r);
      }
    };
    visita(dir);
  }
  return out.sort();
}

export function applica(html) {
  let h = html;
  const una = (re, rep, nome) => { if (!re.test(h)) throw new Error("manca " + nome); h = h.replace(re, rep); };
  // foglio di stile con versione (cache)
  una(/<link rel="stylesheet" href="\/guida\/style\.css(?:\?v=\d+)?">/, `<link rel="stylesheet" href="/guida/style.css?v=${VERSIONE_CSS}">`, "stylesheet");
  // body + skip link + header
  h = h.replace(/<a class="skip" href="#contenuto">[^<]*<\/a>\s*/g, "");
  una(/<body[^>]*>\s*<header[\s\S]*?<\/header>/, `<body class="tl">\n  ${SKIP}\n  ${generaHeader()}`, "body+header");
  una(/<main[^>]*>/, '<main id="contenuto">', "main");
  una(/<footer[\s\S]*?<\/footer>/, generaFooter(), "footer");
  // i pulsanti del riquadro finale non portano più il colore scritto a mano (bianco): il telaio li fa teal
  h = h.replaceAll(' style="background:#fff;color:#101820;border-color:#fff"', "");
  // didascalie e note da 13 px a 14 px (minimo del telaio), stesso colore del testo secondario
  h = h.replaceAll('style="font-size:13px;color:var(--muted);margin-top:28px"', 'style="font-size:14px;color:var(--muted);margin-top:28px"');
  h = h.replaceAll('style="font-size:13px;color:#5b6675;margin-top:8px;text-align:center"', 'style="font-size:14px;color:var(--muted);margin-top:8px;text-align:center"');
  return h;
}

if (process.argv[1] && process.argv[1].endsWith("telaio-pagine.mjs")) {
  const check = process.argv.includes("--check");
  let diversi = 0;
  for (const rel of paginePubbliche()) {
    const src = readFileSync(join(root, rel), "utf8");
    const nuovo = applica(src);
    if (nuovo !== src) { diversi++; if (!check) writeFileSync(join(root, rel), nuovo); console.log((check ? "DIVERSA " : "scritta ") + rel); }
  }
  console.log(check ? (diversi ? diversi + " pagine non sul telaio" : "tutte le pagine sono sul telaio") : diversi + " pagine aggiornate");
  if (check && diversi) process.exit(1);
}
