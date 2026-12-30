// supabase/functions/_shared/mcp-lettura.ts
//
// SERVER MCP — un progetto letto dall'account (RPC `mcp_leggi_per`, ultima migrazione) nella forma che `controlla` legge. Modulo PURO.
// Ogni campo che i conteggi usano (leggiiDiItem, sedieDi, sgabelliDi, canaliMicrofono) deve passare di qui E stare nella RPC:
// il test d'oro del giro salva → rileggi (test/engines.test.mjs) lo controlla tipo per tipo.
import type { ElDoc, InputControllo } from "./mcp-controlli.ts";
import { CATALOGO, LIMITI } from "./mcp-documento.ts";
import type { EsitoLeggi } from "./mcp-server.ts";

/** solo i campi che l'RPC dà; le altezze delle pedane non si passano al controllo (`conAltezze: false`, nessun nuovo avviso C17) */
export function ingressoDaLettura(sc: NonNullable<EsitoLeggi["scene"]>[number]): InputControllo {
  const lista = (Array.isArray(sc?.elementi) ? sc.elementi : []).slice(0, LIMITI.elementi);
  const totali = typeof sc?.elementi_totali === "number" ? sc.elementi_totali : lista.length;
  const items: ElDoc[] = lista.map((e) => ({ id: e?.id, type: e?.tipo, x: e?.x, y: e?.y, rot: e?.rot, w: e?.w, d: e?.d, label: e?.etichetta, sedia: e?.sedia, leggio: e?.leggio, doppia: e?.doppia, sep: e?.sep, posa: e?.posa, look: e?.look, vsec: e?.vsec, ownMic: e?.ownMic, micMode: e?.micMode, mano: e?.mano, nomic: e?.nomic, parts: e?.parti, leggio2: e?.leggio2, sgab: e?.sgab, panca: e?.panca, poltrona: e?.poltrona }));
  return {
    palco: { w: typeof sc?.palco?.w === "number" ? sc.palco.w : 0, d: typeof sc?.palco?.d === "number" ? sc.palco.d : 0 },
    items, modo: "esistente", conAltezze: false, omessi: Math.max(0, totali - lista.length),
  };
}

/** le `parti` di un elemento letto, per la risposta: le chiavi e i valori di tipi_elemento / crea_progetto (i controlli del catalogo), il resto si scarta: mai testo libero.
 *  `timpani2` e `timpani3` (si leggono ma non si creano) hanno i controlli di `timpani`. */
export function partiInUscita(tipo: string, grezze: unknown): Record<string, boolean | number | string> | undefined {
  const controlli = CATALOGO[tipo.startsWith("timpani") ? "timpani" : tipo]?.parti?.controlli;
  if (!controlli || !grezze || typeof grezze !== "object" || Array.isArray(grezze)) return undefined;
  const out: Record<string, boolean | number | string> = {};
  for (const c of controlli) {
    const v = (grezze as Record<string, unknown>)[c.chiave];
    if (c.tipo === "toggle" ? typeof v === "boolean" : c.tipo === "count" ? Number.isInteger(v) && (v as number) >= (c.min ?? 0) && (v as number) <= (c.max ?? 0) : typeof v === "string" && !!c.valori?.includes(v)) out[c.chiave] = v as boolean | number | string;
  }
  return Object.keys(out).length ? out : undefined;
}
