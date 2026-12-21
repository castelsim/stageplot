// supabase/functions/_shared/mcp-documento.ts
//
// SERVER MCP — il documento di un progetto, costruito e controllato SENZA caricare l'app (app.js pesa 4,7 MB e una
// Edge Function ha 2 secondi di CPU a richiesta). Modulo PURO: niente rete, niente database, niente Deno.
//
// I tipi validi vengono da `mcp-tipi.json`, generato da `node build.mjs` guardando i motori veri dell'app; il formato del
// documento è quello di `documentEnvelope`/`prepareDoc` (`{_doc:1, _v, active, variants:[{id,name,state}]}`). Il controllo vero
// lo fa `test/engines.test.mjs`: ogni tipo del catalogo, costruito da qui, passa da `prepareDoc` e `normalizeState` dell'app e
// ne esce con tipo, posizione e misure invariati. Se l'app cambia SCHEMA_VERSION quel test diventa rosso finché non si
// aggiorna `SCHEMA_APP` qui sotto.
import catalogoJson from "./mcp-tipi.json" with { type: "json" };

/** Versione del documento che l'app scrive oggi (SCHEMA_VERSION di index.template.html). */
export const SCHEMA_APP = 5;
export const LIMITI = {
  titolo: 120,
  etichetta: 80,
  elementi: 300,
  palcoMin: 200,
  palcoMax: 3000,
  palcoDefault: { w: 1200, d: 800 },
  misuraMin: 10,
  misuraMax: 3000,
} as const;

export type TipoCatalogo = {
  nome: string;
  cat: string;
  sub?: string;
  ridimensionabile?: true;
  /** etichetta fissa dei tipi che non si numerano (pedana: vuota) */
  etichetta?: string;
  /** base del nome progressivo («Violino» → «Violino 1», «Violino 2»…), come fa l'app quando si trascina lo strumento sul palco */
  numerato?: string;
  opzioni?: string[];
  /** ciò che l'app mette sull'elemento appena creato: misure, sedia, leggio, altezza… */
  serie: { w: number; d: number; [k: string]: unknown };
  alias?: string;
};
export type Catalogo = Record<string, TipoCatalogo>;
export const CATALOGO: Catalogo = (catalogoJson as { tipi: Catalogo }).tipi;

export type ElementoIn = {
  tipo?: unknown; x?: unknown; y?: unknown; rot?: unknown; w?: unknown; d?: unknown;
  etichetta?: unknown; sedia?: unknown; leggio?: unknown; ampli?: unknown;
};
export type ProgettoIn = { titolo?: unknown; palco?: { w?: unknown; d?: unknown } | null; elementi?: unknown };

export type Documento = {
  _doc: 1; _v: number; active: string;
  variants: { id: string; name: string; state: Record<string, unknown> }[];
};
export type Esito =
  | { ok: true; titolo: string; documento: Documento; creati: number; avvisi: string[] }
  | { ok: false; errore: string; dettagli: string[] };

// ── testi: mai caratteri di controllo né a-capo dentro titoli ed etichette ──────────────────────────────────────────
// deno-lint-ignore no-control-regex -- proprio i caratteri di controllo vanno tolti dai testi
const CONTROLLO = new RegExp("[\\u0000-\\u001f\\u007f-\\u009f\\u2028\\u2029]", "g");
export function pulisciTesto(v: unknown, max: number): string {
  return String(v ?? "").replace(CONTROLLO, " ").replace(/\s+/g, " ").trim().slice(0, max);
}
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

// ── ricerca nel catalogo (strumento `tipi_elemento`) ────────────────────────────────────────────────────────────────
export type VoceTipo = { tipo: string; nome: string; categoria: string; w: number; d: number; opzioni?: string[]; ridimensionabile?: boolean };
const voce = (k: string, t: TipoCatalogo): VoceTipo => {
  const o: VoceTipo = { tipo: k, nome: t.nome, categoria: t.cat, w: t.serie.w, d: t.serie.d };
  if (t.opzioni?.length) o.opzioni = t.opzioni;
  if (t.ridimensionabile) o.ridimensionabile = true;
  return o;
};
export function cercaTipi(cerca?: unknown, catalogo: Catalogo = CATALOGO, max = 60): VoceTipo[] {
  const q = pulisciTesto(cerca, 60).toLowerCase();
  const tutti = Object.entries(catalogo);
  if (!q) return tutti.map(([k, t]) => voce(k, t));
  const parole = q.split(" ").filter(Boolean);
  return tutti
    .filter(([k, t]) => {
      const pagliaio = `${k} ${t.nome} ${t.cat} ${t.sub ?? ""} ${t.alias ?? ""}`.toLowerCase();
      return parole.every((p) => pagliaio.includes(p));
    })
    .slice(0, max)
    .map(([k, t]) => voce(k, t));
}

// ── costruttore ─────────────────────────────────────────────────────────────────────────────────────────────────────
/** Costruisce il documento di un progetto nuovo (una scena) o rifiuta, dicendo cosa non va. Mai eccezioni. */
export function costruisciDocumento(input: ProgettoIn, catalogo: Catalogo = CATALOGO): Esito {
  const dettagli: string[] = [];
  const avvisi: string[] = [];
  const titolo = pulisciTesto(input?.titolo, LIMITI.titolo + 1);
  if (!titolo) dettagli.push("titolo: obbligatorio");
  else if (titolo.length > LIMITI.titolo) dettagli.push(`titolo: al massimo ${LIMITI.titolo} caratteri`);

  let pw: number = LIMITI.palcoDefault.w, pd: number = LIMITI.palcoDefault.d;
  if (input?.palco != null) {
    const p = input.palco;
    const w = typeof p === "object" ? num(p.w) : null, d = typeof p === "object" ? num(p.d) : null;
    if (w === null || d === null) dettagli.push("palco: servono w e d, numeri in centimetri");
    else if (w < LIMITI.palcoMin || w > LIMITI.palcoMax || d < LIMITI.palcoMin || d > LIMITI.palcoMax) {
      dettagli.push(`palco: w e d fra ${LIMITI.palcoMin} e ${LIMITI.palcoMax} cm`);
    } else { pw = Math.round(w); pd = Math.round(d); }
  }

  const grezzi = input?.elementi == null ? [] : input.elementi;
  if (!Array.isArray(grezzi)) dettagli.push("elementi: deve essere un elenco");
  else if (grezzi.length > LIMITI.elementi) dettagli.push(`elementi: al massimo ${LIMITI.elementi}`);

  const items: Record<string, unknown>[] = [];
  const numeri = new Map<string, number>();   // nomi progressivi per base («Violino 1», «Violino 2»)
  if (Array.isArray(grezzi) && grezzi.length <= LIMITI.elementi) {
    grezzi.forEach((e: ElementoIn, i: number) => {
      const dove = `elementi[${i}]`;
      if (!e || typeof e !== "object" || Array.isArray(e)) { dettagli.push(`${dove}: deve essere un oggetto`); return; }
      const tipo = typeof e.tipo === "string" ? e.tipo : "";
      const t = Object.prototype.hasOwnProperty.call(catalogo, tipo) ? catalogo[tipo] : undefined;
      if (!t) { dettagli.push(`${dove}: tipo «${pulisciTesto(tipo, 40)}» sconosciuto (vedi tipi_elemento)`); return; }
      const x = num(e.x), y = num(e.y);
      if (x === null || y === null) { dettagli.push(`${dove}: servono x e y, numeri in centimetri`); return; }
      if (x < 0 || x > pw || y < 0 || y > pd) { dettagli.push(`${dove}: (${Math.round(x)}, ${Math.round(y)}) è fuori dal palco ${pw}×${pd}`); return; }
      let rot = 0;
      if (e.rot != null) {
        const r = num(e.rot);
        if (r === null) { dettagli.push(`${dove}: rot deve essere un numero di gradi`); return; }
        rot = ((Math.round(r) % 360) + 360) % 360;
      }
      let w = t.serie.w, d = t.serie.d;
      if (e.w != null || e.d != null) {
        const ew = e.w == null ? w : num(e.w), ed = e.d == null ? d : num(e.d);
        if (!t.ridimensionabile) avvisi.push(`${dove}: «${tipo}» non si ridimensiona, tenute le misure di serie`);
        else if (ew === null || ed === null || ew < LIMITI.misuraMin || ed < LIMITI.misuraMin || ew > LIMITI.misuraMax || ed > LIMITI.misuraMax) {
          dettagli.push(`${dove}: w e d fra ${LIMITI.misuraMin} e ${LIMITI.misuraMax} cm`); return;
        } else { w = Math.round(ew); d = Math.round(ed); }
      }
      const it: Record<string, unknown> = { id: "i" + (items.length + 1), type: tipo, x: Math.round(x), y: Math.round(y), rot, ...t.serie, w, d };
      if (e.etichetta != null) it.label = pulisciTesto(e.etichetta, LIMITI.etichetta);
      else if (t.numerato) { const n = (numeri.get(t.numerato) ?? 0) + 1; numeri.set(t.numerato, n); it.label = `${t.numerato} ${n}`; }
      else it.label = t.etichetta ?? "";
      if (e.etichetta != null && t.numerato) numeri.set(t.numerato, (numeri.get(t.numerato) ?? 0) + 1);
      for (const opz of ["sedia", "leggio", "ampli"] as const) {
        const v = e[opz];
        if (v == null) continue;
        if (typeof v !== "boolean") { dettagli.push(`${dove}: ${opz} deve essere vero o falso`); return; }
        if (!t.opzioni?.includes(opz)) avvisi.push(`${dove}: «${tipo}» non ha l'opzione ${opz}, ignorata`);
        else it[opz] = v;
      }
      items.push(it);
    });
  }
  if (dettagli.length) return { ok: false, errore: "richiesta_non_valida", dettagli: dettagli.slice(0, 12) };

  const documento: Documento = {
    _doc: 1, _v: SCHEMA_APP, active: "V1",
    variants: [{
      id: "V1", name: "Scena 1",
      state: {
        _v: SCHEMA_APP, titolo, luogo: "",
        stage: { w: pw, d: pd, blocks: [{ x: 0, y: 0, w: pw, d: pd }] },
        items, inputs: [], outputs: [],
        _generatore: "mcp",   // non si vede: serve a misurare quanto l'utente corregge l'agente
      },
    }],
  };
  return { ok: true, titolo, documento, creati: items.length, avvisi };
}

export const LINK_APP = "https://stageplot.it/app/?p=";
export const linkProgetto = (id: string) => LINK_APP + id;
