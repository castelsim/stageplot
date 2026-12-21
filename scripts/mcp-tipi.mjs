/* Catalogo dei tipi che il server MCP (supabase/functions/mcp) sa mettere sul palco: `supabase/functions/_shared/mcp-tipi.json`.
   GENERATO da `node build.mjs` guardando i motori veri dell'app (lo stesso app.js del deploy, caricato nel sandbox dei test):
   se un tipo cambia nome o misure, il catalogo cambia con lui, e `node build.mjs --check` fallisce finché non lo si rigenera
   (stessa idea del controllo F-17 dell'assistente). Nella v1 entrano solo i tipi SEMPLICI: persone, strumenti, aste, monitor,
   pedane, sedie, leggii. Restano fuori i tipi composti (COMP: batteria, timpani…), le postazioni doppie, le zone microfono,
   i DI (misure calcolate), le forme libere e ogni poligono. L'ultima parola sul formato spetta ai motori veri:
   `test/engines.test.mjs` passa ogni tipo del catalogo da `prepareDoc` e `normalizeState`. */
import { loadApp } from "../test/sandbox.mjs";

export const FILE_TIPI_MCP = "supabase/functions/_shared/mcp-tipi.json";
const CATEGORIE = ["Persone e voci", "Orchestra", "Band e backline", "Batteria e percussioni", "Microfoni e DI", "Monitor da palco"];
/* dal gruppo «Palco e strutture» solo ciò che serve a un quartetto o a una band: pedane, sedie, leggii, podio, tavolo, tappeto */
const PALCO = ["pedana", "pedanacoro", "sedia", "sediaorch", "sediabianca", "sgabello", "poltrona", "leggio", "leggiotablet", "sedialeggio", "podio", "tavolo", "tappeto"];
/* fuori anche se nelle categorie sopra: zona microfono (poligono), DI box (ingombro calcolato dal motore) */
const ESCLUSI = ["miczone", "dimono", "distereo"];

export function generaTipiMcp(codiceApp) {
  const c = loadApp({ codice: codiceApp });
  const T = c.TYPES, COMP = c.COMP || {}, DOPPIE = c.DOUBLE_TYPES || {};
  const tipi = {};
  for (const k of Object.keys(T)) {
    const t = T[k];
    const dentro = PALCO.includes(k) || (CATEGORIE.includes(t.cat) && t.catalog !== false);
    if (!dentro || ESCLUSI.includes(k) || Object.prototype.hasOwnProperty.call(COMP, k) || Object.prototype.hasOwnProperty.call(DOPPIE, k)) continue;
    /* le misure di serie sono quelle che i motori danno all'elemento appena creato (`sanitizeItems`), non il grezzo di TYPES:
       il cantante, per dire, nasce 70×120 per il suo microfono, mentre TYPES dice 70×90 */
    const s = c.sanitizeItems([{ type: k, x: 0, y: 0, rot: 0 }])[0];
    if (!s || !(s.w > 0) || !(s.d > 0)) continue;
    const opzioni = [];
    if (c.supportsSedia({ type: k })) opzioni.push("sedia");
    if (c.supportsLeggio({ type: k })) opzioni.push("leggio");
    if (t.gtr) opzioni.push("ampli");
    const e = { nome: t.nome, cat: t.cat, w: s.w, d: s.d };
    if (t.sub) e.sub = t.sub;
    if (t.riser) e.h = s.h || t.h || 40;
    if (t.resizable) e.ridimensionabile = true;
    e.etichetta = String(c.defaultLabel(k) || "").slice(0, 80);
    if (opzioni.length) e.opzioni = opzioni;
    if (t.alias) e.alias = String(t.alias).slice(0, 240);
    tipi[k] = e;
  }
  return JSON.stringify({ _generato: "node build.mjs (scripts/mcp-tipi.mjs): non modificare a mano", tipi }, null, 1) + "\n";
}
