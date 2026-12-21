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
  const stato = (items) => ({ _doc: 1, variants: [{ id: "V1", name: "Scena 1", state: { stage: { w: 3000, d: 3000, blocks: [{ x: 0, y: 0, w: 3000, d: 3000 }] }, items, inputs: [], outputs: [] } }] });
  const tipi = {};
  for (const k of Object.keys(T)) {
    const t = T[k];
    const dentro = PALCO.includes(k) || (CATEGORIE.includes(t.cat) && t.catalog !== false);
    if (!dentro || ESCLUSI.includes(k) || Object.prototype.hasOwnProperty.call(COMP, k) || Object.prototype.hasOwnProperty.call(DOPPIE, k)) continue;
    /* l'elemento come lo crea l'app quando lo si trascina sul palco (`addItem`, con le sue misure e opzioni di serie).
       Un tipo che nasce con compagni (la tastiera porta la sua DI box) o con parti proprie resta fuori dalla v1. */
    c.state.items.length = 0;
    const nato = c.addItem(k, null, true);
    if (!nato || c.state.items.length !== 1 || nato.parts || nato.pts) continue;
    const { id: _i, type: _t, x: _x, y: _y, rot: _r, label, ...serie } = JSON.parse(JSON.stringify(nato));
    /* misure nulle (i pianoforti: l'app le ricava al disegno) → fuori: un elemento 0×0 in un documento scritto da fuori è fragile */
    if (!(serie.w > 0) || !(serie.d > 0) || !Number.isFinite(serie.w) || !Number.isFinite(serie.d)) continue;
    /* andata e ritorno nei motori: il documento col solo questo elemento si apre e ne esce con tipo e misure di serie invariati */
    let aperto;
    try { aperto = c.prepareDoc(stato([{ id: "i1", type: k, x: 1500, y: 1500, rot: 90, label, ...serie }])).variants[0].state.items; } catch { continue; }
    if (aperto.length !== 1 || aperto[0].type !== k || aperto[0].w !== serie.w || aperto[0].d !== serie.d) continue;
    const e = { nome: t.nome, cat: t.cat };
    if (t.sub) e.sub = t.sub;
    if (t.resizable) e.ridimensionabile = true;
    /* opzioni che l'agente può accendere o spegnere senza cambiare l'ingombro (chitarre e cantante cambiano misura con sedia e leggio: fuori) */
    const opzioni = [];
    if (!t.gtr && k !== "cantante") {
      if (c.supportsSedia({ type: k })) opzioni.push("sedia");
      if (c.supportsLeggio({ type: k })) opzioni.push("leggio");
    }
    if (opzioni.length) e.opzioni = opzioni;
    if (c.autoNumbered(k)) e.numerato = c.instrBase(k); else e.etichetta = String(label || "").slice(0, 80);
    e.serie = serie;
    if (t.alias) e.alias = String(t.alias).slice(0, 240);
    tipi[k] = e;
  }
  c.state.items.length = 0;
  return JSON.stringify({ _generato: "node build.mjs (scripts/mcp-tipi.mjs): non modificare a mano", tipi }, null, 1) + "\n";
}
