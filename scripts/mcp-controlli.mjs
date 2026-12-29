/* Tabelle dei controlli del server MCP (L4b, 22/12/2026): `supabase/functions/_shared/mcp-controlli-tabelle.json`.
   GENERATO da `node build.mjs` guardando i motori veri dell'app (lo stesso app.js del deploy, nel sandbox dei test), come `mcp-tipi.json`:
   se l'app cambia il «davanti» di un tipo, il file cambia con lui e `node build.mjs --check` fallisce finché non lo si rigenera.
   Per OGNI tipo di TYPES (anche quelli che il catalogo MCP non sa ancora posare: un progetto letto dall'account può contenerli):
     cat  categoria · w, d  misure con cui l'app lo posa (cm) · schm [w, d] = misure nel disegno schematico, solo se diverse · z  ordine di sovrapposizione (< 1,5 = a terra) · mus  1 = musicista (layer «Musicisti» dell'app)
     dav  [dx, dy] = dove guarda a rot 0 (y cresce verso il pubblico): ORIENTA_FRONTE (direttore, podio, coppia stereo, giraffa, asta gigante),
          monFronte (spie), altrimenti `orientBase` dell'app (0 = verso il pubblico, 180 = verso il fondale)
     prof 1 = pianoforte a coda, di profilo al pubblico è una posa normale (OR_PROFILO)
     kit  1 = pezzo di un kit di batteria o percussioni (piatti, tom, cassa, sgabello del batterista…): non conta per le sovrapposizioni e non è una persona (C02, C20)
     persona 1 = una persona (voce, strumentista, percussionista), non un pezzo di kit né un accessorio: solo a lei serve un nome (C20)
     sch  [senza sedia, con sedia] = il «davanti» quando l'elemento è disegnato schematico (senza figura: null) — solo se diverso da `dav`.
   Conti e ingombri delle postazioni (Q5a, 24/12/2026): le stesse tabelle dell'app, mai copiate a mano:
     post {s, dbl, sep, min}  postazione configurabile (POSTAZ): misure singola e doppia, distanza di serie, minimo fisico (`minSepType`) · art 1 = ha l'illustrazione (POSTAZ_ART)
     piedi {s, dbl, sep}      stessa postazione in piedi (POSA_PIEDI): misure della figura
     dt {dbl, sep, min}       tipo «doppia» del generatore (DOUBLE_TYPES: vln1x2, cellix2…): sempre due persone, un leggio
     sgab n                   sgabelli per postazione (STOOL_POSTAZ: il contrabbasso sta su uno sgabello, non su una sedia)
     voce 1 · gtr 1 · tast 1  voce (VOCE), chitarra/basso (TYPES.gtr), tastiera con leggio esterno (TASTIERE)
     lx 1                     leggio «generico» acceso sull'elemento (leggioExtra: arpa, piani, percussioni…)
     legp 1                   batteria o timpani: il leggio sta nelle `parts` (leggioDiParts)
     bench 1 · benchOpt 1     tastiera con lo sgabello di serie (KEYS_BENCH) o a scelta (KEYS_BENCH_OPT) · tfig 1 = tastiera con la figura in piedi (TAST_FIG) · salto 1 = può stare su sgabello alto (SGAB_ALTO) */
import { loadApp } from "../test/sandbox.mjs";

export const FILE_CONTROLLI_MCP = "supabase/functions/_shared/mcp-controlli-tabelle.json";

/** pezzi di un kit di batteria o percussioni (da `DRUM_PARTS` dell'app e dai pezzi sciolti del catalogo) */
const KIT = ["piatto", "piatticoppia", "tomR", "kickR", "snareR", "floorR", "hihatKR", "crashR", "rideR", "stoolR", "kickdrum", "tomdrum", "hihat", "rullante", "paraventobatt", "drumshield", "campanaccio", "chimes", "templeblocks", "woodblock", "flexaton", "crotali", "triangoloperc", "conga", "quinto", "tumba", "bongos", "timbales", "tavolopercussioni"];
/** accessori di uno strumentista (suonano con lui, non sono una persona a parte) */
const ACCESSORI = ["pedaliera", "leslie"];
export function generaTabelleControlli(codiceApp) {
  const c = loadApp({ codice: codiceApp });
  const vec = (b) => (b === 0 ? [0, 1] : b === 180 ? [0, -1] : null);
  const tipi = {};
  for (const k of Object.keys(c.TYPES).sort()) {
    const t = c.TYPES[k];
    const e = { cat: t.cat };
    /* C7 (25/12/2026): nome vero, per la LETTURA dei progetti: `leggi_progetto` dà la chiave vera anche dei tipi che il connettore non può creare (luci, corrente, impianto, quinte…) */
    if (typeof t.nome === "string" && t.nome) e.nome = t.nome.slice(0, 80);
    const en = c.DOC_EN_TIPI && c.DOC_EN_TIPI[k] && typeof c.DOC_EN_TIPI[k].nome === "string" ? c.DOC_EN_TIPI[k].nome.trim() : "";
    if (en) e.nome_en = en.slice(0, 80);
    /* la misura con cui l'app POSA il tipo (`odim`, 29/12/2026): il gran coda col pianista è 135×238, non 156×274; nel disegno schematico resta quella del tipo */
    if (Number.isFinite(t.w) && Number.isFinite(t.d)) {
      const m = c.odim({ type: k });
      e.w = m.w; e.d = m.d;
      if (m.w !== t.w || m.d !== t.d) e.schm = [t.w, t.d];
    }
    if (t.z != null) e.z = t.z;
    const mus = k !== "direttore" && k !== "podio" && (c.musLayerItem(k) || (c.VOCE[k] && !["relatore", "moderatore", "attore"].includes(k)));
    if (mus) e.mus = 1;
    if (KIT.includes(k)) e.kit = 1;
    if (mus && !KIT.includes(k) && !ACCESSORI.includes(k) && (t.cat !== "Batteria e percussioni" || ["batteristaR", "percussionistaR", "percussioni"].includes(k)) && !k.startsWith("mus")) e.persona = 1;
    const base = (extra) => { try { return c.orientBase({ type: k, ...extra }); } catch { return null; } };
    let dav = c.ORIENTA_FRONTE[k] ? [...c.ORIENTA_FRONTE[k]] : null;
    if (!dav && c.monFronte(k)) dav = [0, c.monFronte(k)];
    const b0 = base({});
    if (!dav) dav = vec(b0);
    if (dav) e.dav = dav;
    if (dav && !c.ORIENTA_FRONTE[k] && !c.monFronte(k)) {
      const s1 = vec(base({ look: "schematico" })), s2 = vec(base({ look: "schematico", sedia: true }));
      const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
      if (!eq(s1, dav) || !eq(s2, dav)) e.sch = [s1, s2];
    }
    /* cassa di sala: l'app non la mette fra i fronti dichiarati, ma la orienta col fronte +y (`anelloRot(0,1)` = 0 gradi) */
    if (!e.dav && k === "topattivo" && c.anelloRot(0, 1) === 0) e.dav = [0, 1];
    if (c.OR_PROFILO[k]) e.prof = 1;
    if (c.POSTAZ[k]) {
      const p = c.POSTAZ[k];
      e.post = { s: [...p.s], dbl: [...p.dbl], sep: p.sep, min: c.minSepType(k) };
      if (c.POSTAZ_ART[k]) e.art = 1;
    }
    // POSA_PIEDI vale anche per tipi che NON sono postazioni (chitarre, basso, classica, stage piano): `inPiedi` dell'app non guarda POSTAZ. N12: senza questo flag il connettore contava
    // ancora sedia, sgabello o panca a chi sta in piedi (regola approvata 19/11: «in piedi… nessuna sedia nel conto»; lo sgabello alto in piedi si conta UNA volta, SGAB_ALTO).
    {
      const pi = c.POSA_PIEDI[k];
      if (pi) e.piedi = { s: [...pi.s], dbl: pi.dbl ? [...pi.dbl] : null, sep: pi.sep ?? null };
    }
    if (c.DOUBLE_TYPES[k]) { const d = c.DOUBLE_TYPES[k]; e.dt = { dbl: [...d.dbl], sep: d.sep, min: c.minSepType(k) }; }
    if (c.STOOL_POSTAZ[k] != null) e.sgab = c.STOOL_POSTAZ[k];
    if (c.VOCE[k]) e.voce = 1;
    if (t.gtr) e.gtr = 1;
    if (c.TASTIERE[k]) e.tast = 1;
    try { if (c.musLayerItem(k) && !c.supportsLeggio({ type: k }) && k !== "direttore" && k !== "batteria") e.lx = 1; } catch { /* tipo senza regola */ }
    if (k === "batteria" || k.indexOf("timpani") === 0) e.legp = 1;
    if (c.KEYS_BENCH[k]) e.bench = 1;
    if (c.KEYS_BENCH_OPT[k]) e.benchOpt = 1;
    if (c.TAST_FIG[k]) e.tfig = 1;
    if (c.SGAB_ALTO[k]) e.salto = 1;
    tipi[k] = e;
  }
  return JSON.stringify({ _generato: "node build.mjs (scripts/mcp-controlli.mjs): non modificare a mano", tipi }) + "\n";
}
