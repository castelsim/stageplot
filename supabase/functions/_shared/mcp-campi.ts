import type { z } from "npm:zod@4.6.7";

// Campi che lo strumento non conosce (28/12/2026). Lo schema d'ingresso li scartava in silenzio: `crea_progetto {elements:[…]}` creava un progetto VUOTO con `stato: "ok"`,
// `esporta {document:"convocazioni_orari"}` disegnava lo stage plot, `prossimi_eventi {days:60}` guardava 7 giorni. Lo schema pubblicato non cambia: qui si guarda ciò che è arrivato
// e si dice. Chi legge riceve la risposta con `campi_ignorati`; chi scrive si ferma prima di scrivere.

/** campi che leggi_progetto dà per ogni elemento e che crea_progetto non usa: chi ricopia un elemento letto non sta sbagliando */
const DA_LETTURA = new Set(["id", "indice", "persone"]);
/** anche questi si ricopiano da leggi_progetto, ma cambiano il disegno (sgabello, secondo leggio, poltrona) e il connettore non li crea: non fermano, si dicono */
const PERSI = new Set(["sgab", "leggio2", "poltrona"]);
/** campi che alcuni programmi (n8n) aggiungono da soli a ogni chiamata: il modello non li ha scritti e non può toglierli */
const DEL_CLIENT = new Set(["toolCallId", "tool_call_id", "sessionId", "session_id", "chatInput"]);
const MASSIMO = 10;

type Def = { type: string; shape?: Record<string, z.ZodType>; innerType?: z.ZodType; element?: z.ZodType; catchall?: unknown };
const def = (s: z.ZodType) => (s as unknown as { _zod: { def: Def } })._zod.def;
/** toglie optional/default/nullable */
function nudo(s: z.ZodType): z.ZodType {
  let v = s;
  while (def(v).innerType) v = def(v).innerType!;
  return v;
}
const nomeSicuro = (k: string) => k.replace(/[^\p{L}\p{N}_ .-]/gu, "").slice(0, 40) || "?";

/** `campi` = fermano chi scrive; `innocui` = si dicono e basta (`atteso.*`: ricopiare lì i `conti` ricevuti è naturale e non toglie niente al progetto) */
export type CampiIgnoti = { campi: string[]; ammessi: string[]; innocui?: string[] };
/** i campi arrivati che lo schema non prevede (percorsi come `elementi.label`, senza ripetizioni) e quelli ammessi dove sta il primo; null se non ce ne sono */
export function campiIgnoti(schema: z.ZodType, argomenti: unknown): CampiIgnoti | null {
  const campi = new Set<string>(), innocui = new Set<string>();
  let ammessi: string[] = [];
  const visita = (s0: z.ZodType, v: unknown, dove: string) => {
    const s = nudo(s0), d = def(s);
    if (d.type === "array" && Array.isArray(v)) { for (const x of v.slice(0, 400)) visita(d.element!, x, dove); return; }
    if (d.type !== "object" || d.catchall || !v || typeof v !== "object" || Array.isArray(v)) return;   // oggetti «larghi» e mappe: li controlla chi li usa
    const forma = d.shape!;
    for (const [k, x] of Object.entries(v)) {
      if (Object.hasOwn(forma, k)) { visita(forma[k], x, dove + k + "."); continue; }
      if (x === null || x === undefined || k.startsWith("_") || (dove === "elementi." && DA_LETTURA.has(k))) continue;
      if (dove === "" && DEL_CLIENT.has(k)) continue;
      // `action` lo aggiunge n8n, ma può anche essere un'intenzione («check_only»): non ferma, si dice
      if (dove === "atteso." || (dove === "" && k === "action") || (dove === "elementi." && PERSI.has(k))) {
        if (dove === "atteso." && !campi.size) ammessi = Object.keys(forma);   // «musicians» invece di «musicisti»: il conteggio non è stato controllato, qui i nomi giusti
        if (x !== false && innocui.size < MASSIMO) innocui.add(dove + nomeSicuro(k));
        continue;
      }
      if (!campi.size) ammessi = Object.keys(forma);
      if (campi.size < MASSIMO) campi.add(dove + nomeSicuro(k));
    }
  };
  visita(schema, argomenti, "");
  return campi.size || innocui.size ? { campi: [...campi], ammessi, ...(innocui.size ? { innocui: [...innocui] } : {}) } : null;
}
