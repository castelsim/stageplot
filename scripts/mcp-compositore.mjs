/* Tabelle del compositore del server MCP (L4d2, 25/12/2026): `supabase/functions/_shared/mcp-compositore-tabelle.json`.
   GENERATO da `node build.mjs` guardando i motori veri dell'app (lo stesso app.js del deploy, nel sandbox dei test), come `mcp-controlli-tabelle.json`:
   se l'app cambia un raggio degli archi, una misura di postazione o un organico di modello, il file cambia con lei e `node build.mjs --check`
   fallisce finché non lo si rigenera. Il compositore (`_shared/mcp-compositore.ts`) è la copia in TypeScript di `layoutStringsKB`, `buildOrchestraOut`,
   `placeOut` e `orientaInsieme`; il test «gold» di `test/engines.test.mjs` li fa girare tutti e due sugli stessi organici e confronta le posizioni.
     strKb · strR0     le costanti degli archi della KB (raggi 235/375/535, passo, aria, arco massimo, margine…)
     postaz            POSTAZ: misure singola e doppia e distanza di serie delle postazioni (archi, legni, ottoni, sax)
     orchDef           ORCH_DEF: sezioni dell'orchestra (id, tipo, numero di serie, fila/slot dei fiati, «back» delle percussioni, posto di arpa e piani)
     tipi              per ogni tipo usato dal compositore: w, d (odim: la misura con cui l'app lo posa), z, e come l'app lo chiama (`auto`/`base`/`def` = autoNumbered, instrBase, DEFAULT_LABELS)
     timpaniSet4       misura che l'app dà al set di 4 timpani ad arco (COMP.timpani.size sulle `parts` di ORCH_DEF)
     preset            ORCH_PRESETS: id → conti per sezione (presetCounts) */
import { loadApp } from "../test/sandbox.mjs";

export const FILE_COMPOSITORE_MCP = "supabase/functions/_shared/mcp-compositore-tabelle.json";

export function generaTabelleCompositore(codiceApp) {
  const c = loadApp({ codice: codiceApp });
  const orchDef = c.ORCH_DEF.map((s) => {
    const o = { id: s.id, nome: s.nome, type: s.type, def: s.def };
    if (s.arc) o.arc = [...s.arc];
    if (s.sp != null) o.sp = s.sp;
    if (s.rowStart != null) o.rowStart = s.rowStart;
    if (s.row != null) { o.row = s.row; o.slot = s.slot; }
    if (s.spot) o.spot = { a: s.spot.a, f: s.spot.f, ...(s.spot.aria != null ? { aria: s.spot.aria } : {}) };
    if (s.back != null) o.back = s.back;
    if (s.parts) o.parts = JSON.parse(JSON.stringify(s.parts));
    return o;
  });
  const usati = new Set(["podio", "tappeto", "coppiast", "pedana", "direttore", "hearback", "miczone", ...orchDef.map((s) => s.type)]);
  const tipi = {};
  for (const k of [...usati].sort()) {
    const t = c.TYPES[k];
    const m = c.odim({ type: k });   /* la misura con cui l'app lo posa: col musicista per arpa e piani (29/12/2026) */
    const e = { w: m.w, d: m.d, z: t.z ?? 2 };
    try { e.auto = !!c.autoNumbered(k); e.base = c.instrBase(k); } catch { /* tipo senza regola */ }
    if (c.DEFAULT_LABELS[k] != null) e.def = c.DEFAULT_LABELS[k];
    if (t.nome != null) e.nome = t.nome;
    tipi[k] = e;
  }
  const tim = orchDef.find((s) => s.parts);
  const sz = c.COMP[tim.type].size({ type: tim.type, parts: c.compClone(tim.parts) });
  const preset = {};
  for (const p of c.ORCH_PRESETS) preset[p.id] = c.presetCounts(p.id);
  const postaz = {};
  for (const k of Object.keys(c.POSTAZ).sort()) postaz[k] = { s: [...c.POSTAZ[k].s], dbl: [...c.POSTAZ[k].dbl], sep: c.POSTAZ[k].sep };
  const strKb = JSON.parse(JSON.stringify(c.STR_KB));
  return JSON.stringify({
    _generato: "node build.mjs (scripts/mcp-compositore.mjs): non modificare a mano",
    strKb, strR0: c.STR_R0, postaz, orchDef, tipi, timpaniSet4: { w: sz[0], d: sz[1] }, preset,
  }) + "\n";
}
