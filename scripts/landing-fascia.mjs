/* Fascia «Aggiornato il…» della landing (lotto P2, 02/12/2026). Usata da build.mjs e da test/engines.test.mjs.
 *
 * La landing (index.html) è scritta a mano e il build non la ricompone, TRANne questo blocco: tra i marcatori
 * FRESCA-INIZIO e FRESCA-FINE il testo lo scrive `node build.mjs`, mai una persona. Quattro cose dicono «quando è stata
 * aggiornata la pagina» e devono sempre dire lo stesso giorno: la fascia visibile, `dateModified` del JSON-LD, il
 * `<lastmod>` della home nella sitemap (i test esistenti già li legano) e questo modulo li scrive insieme.
 *
 * - «N modelli verificati» = i modelli di PRO_DB (src/catalogo-pro.js) che hanno la FONTE del costruttore (`src` non
 *   vuota): è il conteggio che il catalogo stesso dichiara «niente dato senza fonte». Se non si riesce a contare,
 *   la voce non compare (mai un numero inventato).
 * - «Ultimo cambio: …» NON c'è: non esiste una fonte automatica e affidabile dell'ultima novità, e una frase scritta a
 *   mano sarebbe la prima a invecchiare.
 * - La data si sposta a «oggi» solo quando il build vede un cambiamento vero (app.js diverso, numero di modelli
 *   diverso): rilanciare il build senza novità non cambia niente.
 */
import vm from "node:vm";

export const INIZIO = "<!--FRESCA-INIZIO (generata da build.mjs con scripts/landing-fascia.mjs: non modificare a mano)-->";
export const FINE = "<!--FRESCA-FINE-->";
const RE_BLOCCO = /<!--FRESCA-INIZIO[^>]*-->[\s\S]*?<!--FRESCA-FINE-->/;
const RE_DM = /("dateModified"\s*:\s*")(\d{4}-\d{2}-\d{2})(")/g;

/* Quanti modelli di PRO_DB hanno la fonte. null = non si riesce a contare (la voce sparisce). */
export function contaModelli(sorgenteCatalogo) {
  try {
    const a = sorgenteCatalogo.indexOf("/* <dati> */"), b = sorgenteCatalogo.indexOf("/* </dati> */");
    if (a < 0 || b < a) return null;
    const db = vm.runInNewContext(sorgenteCatalogo.slice(a, b) + "\n;PRO_DB", {}, { timeout: 2000 });
    const n = Object.values(db).filter((m) => m && typeof m.src === "string" && m.src.trim() !== "").length;
    return n > 0 ? n : null;
  } catch { return null; }
}

export const dataIt = (iso) => { const [a, m, g] = iso.split("-"); return `${g}/${m}/${a}`; };
export const giornoLocale = (d = new Date()) =>
  d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");

export function costruisciFascia({ iso, modelli }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) throw new Error("fascia: data non valida «" + iso + "»");
  const voci = [`<span>Aggiornato il <time datetime="${iso}">${dataIt(iso)}</time></span>`];
  if (Number.isInteger(modelli) && modelli > 0)
    voci.push(`<span>Catalogo: <b>${modelli}</b> modelli verificati sulle schede dei costruttori</span>`);
  voci.push("<span>Di Simone Castellan, sound engineer</span>");
  return `${INIZIO}\n      <p class="fresca">${voci.join("")}</p>\n      ${FINE}`;
}

/* La data che il JSON-LD dichiara oggi (una sola occorrenza). */
export function leggiDataModifica(html) {
  const tutte = [...html.matchAll(RE_DM)];
  if (tutte.length !== 1) throw new Error("index.html: dateModified deve comparire una volta sola, trovato " + tutte.length);
  return tutte[0][2];
}

/* Cosa dice la fascia adesso (per decidere se è cambiato qualcosa). */
export function leggiFascia(html) {
  const b = (html.match(RE_BLOCCO) || [])[0];
  if (!b) return null;
  return {
    iso: (b.match(/<time datetime="(\d{4}-\d{2}-\d{2})"/) || [])[1] || null,
    modelli: b.includes("Catalogo:") ? Number((b.match(/Catalogo: <b>(\d+)<\/b>/) || [])[1]) || null : null,
  };
}

/* Riscrive fascia e dateModified con la stessa data. */
export function applicaFascia(html, { iso, modelli }) {
  if (!RE_BLOCCO.test(html)) throw new Error("index.html: mancano i marcatori FRESCA-INIZIO / FRESCA-FINE");
  leggiDataModifica(html);
  return html
    .replace(RE_BLOCCO, () => costruisciFascia({ iso, modelli }))
    .replace(RE_DM, (m, a, _d, c) => a + iso + c);
}

const RE_LASTMOD_HOME = /(<loc>https:\/\/stageplot\.it\/<\/loc>\s*<lastmod>)([^<]+)(<\/lastmod>)/;
export const leggiLastmodHome = (sitemap) => (sitemap.match(RE_LASTMOD_HOME) || [])[2] || null;
export function applicaLastmodHome(sitemap, iso) {
  if (!RE_LASTMOD_HOME.test(sitemap)) throw new Error("sitemap.xml: manca la voce della home");
  return sitemap.replace(RE_LASTMOD_HOME, (m, a, _d, c) => a + iso + c);
}
