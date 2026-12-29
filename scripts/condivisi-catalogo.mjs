/* Il catalogo che il server usa per la condivisione: `supabase/functions/_shared/condivisi-catalogo.json`.
   GENERATO da `node build.mjs` dai motori veri dell'app (condivisione, lotto 1a, 29/12/2026).
   Serve a due cose, tutte e due elenchi CHIUSI:
   - `tipi`: per ogni tipo di elemento, i nomi che l'app gli dà (nome, etichetta di serie, sigla, inglese). Con «Nomi dei musicisti» spento un'etichetta esce
     solo se è uno di questi, o un ruolo: tutto il resto può essere una persona, e si scrive il nome dell'elemento;
   - `valori`: per i campi a scelta (modello dell'ampli, ripresa, tinta…) le sole parole che l'app conosce. Una parola diversa non esce. */
import { loadApp } from "../test/sandbox.mjs";

export const FILE_CATALOGO_CONDIVISI = "supabase/functions/_shared/condivisi-catalogo.json";

export function generaCatalogoCondivisi(codiceApp) {
  const c = loadApp({ codice: codiceApp }), en = c.DOC_EN_TIPI || {}, tipi = {};
  const testo = (v) => typeof v === "string" ? v.replace(/<[^>]*>/g, "").trim().slice(0, 80) : "";
  for (const k of Object.keys(c.TYPES).sort()) {
    const t = c.TYPES[k];
    c.state.items.length = 0;
    let nato = null; try { nato = c.addItem(k, null, true); } catch { /* un tipo che da solo non nasce ha comunque il suo nome */ }
    const serie = testo(nato && nato.label), base = c.autoNumbered(k) ? testo(c.instrBase(k)) : "";
    const nomi = [...new Set([testo(t.nome), base, serie, testo(t.docLabel), testo(t.shortLabel), testo(en[k] && en[k].nome), testo(en[k] && en[k].etichetta)].filter(Boolean))];
    if (!nomi.length) throw new Error("condivisi-catalogo: il tipo " + k + " non ha un nome");
    tipi[k] = { cat: testo(t.cat), serie: base || serie.replace(/\s+\d+$/, ""), nomi };
  }
  c.state.items.length = 0;
  const chiavi = (...db) => [...new Set(db.flatMap((n) => { if (!c[n] || typeof c[n] !== "object") throw new Error("condivisi-catalogo: manca " + n); return Object.keys(c[n]); }))].sort();
  const tinte = [...new Set(Object.keys(c.TYPES).flatMap((k) => c.tinteDi(k) || []))].sort();
  const riprese = [...new Set(Object.values(c.MIKING).flatMap((m) => (m.options || []).map((o) => o[0])).concat("__nomic__", "mic"))].filter((x) => typeof x === "string" && x).sort();
  const valori = { hw: chiavi("STAGEBOX_DB", "IFACE_DB", "MIXER_DB"), bm: chiavi("AMP_DB"), lm: chiavi("LIGHT_MODEL_DB"), pm: chiavi("PM_DB"), pro: chiavi("PRO_DB"), mic: chiavi("MIC_DB"),
    rampType: chiavi("RAMP_TYPES"), modKind: chiavi("MOD_KINDS"), shape: c.SHAPES.map((x) => x[0]).sort(), sgabTipo: [...c.SGAB_SCELTE].sort(), tinta: tinte, miking: riprese };
  /* i pezzi dei tipi composti (batteria, timpani, percussioni): nomi dei campi e parole delle scelte */
  const parti = new Set(), scelte = new Set();
  for (const k of Object.keys(c.COMP)) { Object.keys(c.COMP[k].defParts || {}).forEach((x) => parti.add(x));
    (c.COMP[k].controls || []).forEach((x) => { parti.add(x.key); if (x.type === "choice") (x.options || []).forEach((o) => scelte.add(o[0])); }); }
  valori.parti = [...parti].sort(); valori.partiScelte = [...scelte].sort();
  for (const k of Object.keys(valori)) if (!valori[k].length || valori[k].some((x) => !/^[\w.\-+/ ()]{1,48}$/.test(x))) throw new Error("condivisi-catalogo: valori non buoni per " + k);
  return JSON.stringify({ _generato: "node build.mjs (scripts/condivisi-catalogo.mjs): non modificare a mano", valori, tipi }) + "\n";
}
