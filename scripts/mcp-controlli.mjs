/* Tabelle dei controlli del server MCP (L4b, 22/12/2026): `supabase/functions/_shared/mcp-controlli-tabelle.json`.
   GENERATO da `node build.mjs` guardando i motori veri dell'app (lo stesso app.js del deploy, nel sandbox dei test), come `mcp-tipi.json`:
   se l'app cambia il «davanti» di un tipo, il file cambia con lui e `node build.mjs --check` fallisce finché non lo si rigenera.
   Per OGNI tipo di TYPES (anche quelli che il catalogo MCP non sa ancora posare: un progetto letto dall'account può contenerli):
     cat  categoria · w, d  misure di serie (cm) · z  ordine di sovrapposizione (< 1,5 = a terra) · mus  1 = musicista (layer «Musicisti» dell'app)
     dav  [dx, dy] = dove guarda a rot 0 (y cresce verso il pubblico): ORIENTA_FRONTE (direttore, podio, coppia stereo, giraffa, asta gigante),
          monFronte (spie), altrimenti `orientBase` dell'app (0 = verso il pubblico, 180 = verso il fondale)
     prof 1 = pianoforte a coda, di profilo al pubblico è una posa normale (OR_PROFILO)
     sch  [senza sedia, con sedia] = il «davanti» quando l'elemento è disegnato schematico (senza figura: null) — solo se diverso da `dav`. */
import { loadApp } from "../test/sandbox.mjs";

export const FILE_CONTROLLI_MCP = "supabase/functions/_shared/mcp-controlli-tabelle.json";

export function generaTabelleControlli(codiceApp) {
  const c = loadApp({ codice: codiceApp });
  const vec = (b) => (b === 0 ? [0, 1] : b === 180 ? [0, -1] : null);
  const tipi = {};
  for (const k of Object.keys(c.TYPES).sort()) {
    const t = c.TYPES[k];
    const e = { cat: t.cat };
    if (Number.isFinite(t.w) && Number.isFinite(t.d)) { e.w = t.w; e.d = t.d; }
    if (t.z != null) e.z = t.z;
    const mus = k !== "direttore" && k !== "podio" && (c.musLayerItem(k) || (c.VOCE[k] && !["relatore", "moderatore", "attore"].includes(k)));
    if (mus) e.mus = 1;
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
    if (c.OR_PROFILO[k]) e.prof = 1;
    tipi[k] = e;
  }
  return JSON.stringify({ _generato: "node build.mjs (scripts/mcp-controlli.mjs): non modificare a mano", tipi }) + "\n";
}
