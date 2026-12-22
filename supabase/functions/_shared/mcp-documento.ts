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
import tabelleControlli from "./mcp-controlli-tabelle.json" with { type: "json" };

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
  /** (L4d1) ciò che l'agente deve sapere prima di usare il tipo */
  avvertenza?: string;
  /** (L4d1) misure per ogni combinazione delle opzioni che le cambiano (provate dai motori veri): chiave = 0/1 nell'ordine di `chiavi` */
  misure?: { chiavi: string[]; tab: Record<string, [number, number]> };
  /** (L4d1) tipi a parti (batteria, timpani…): controlli dell'app e misure per combinazione delle parti che le cambiano */
  parti?: { controlli: ControlloParte[]; chiavi: string[]; tab: Record<string, [number, number]> };
  /** (L4d1) la DI box che l'app posa accanto allo strumento: posizione relativa (cm, ruotata con lo strumento) e misure */
  di?: { off: [number, number]; w: number; d: number; diType: string; diCh?: string };
  /** (L4d1) "zona" = poligono (miczone): si dà `intorno` o `punti` */
  speciale?: "zona";
  colori?: string[];
  pad?: number;
  /** (C2) solo `forma`: figure ammesse (`shape` dell'app) e, dove l'app ne dà, le misure con cui nasce (il testo libero: 200×70) */
  forme?: Record<string, [number, number] | null>;
};
export type ControlloParte = { chiave: string; tipo: "toggle" | "count" | "choice"; min?: number; max?: number; valori?: string[] };
export type Catalogo = Record<string, TipoCatalogo>;
export const CATALOGO: Catalogo = (catalogoJson as unknown as { tipi: Catalogo }).tipi;

export type ElementoIn = {
  tipo?: unknown; x?: unknown; y?: unknown; rot?: unknown; w?: unknown; d?: unknown;
  etichetta?: unknown; sedia?: unknown; leggio?: unknown; ampli?: unknown;
  pedaliera?: unknown; panca?: unknown; forma?: unknown; di?: unknown; parti?: unknown; punti?: unknown; intorno?: unknown;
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
export type VoceTipo = {
  tipo: string; nome: string; categoria: string; w: number; d: number; opzioni?: string[]; ridimensionabile?: boolean;
  avvertenza?: string; parti?: ControlloParte[]; di?: string; zona?: string; forme?: string[];
  /** C7 (rilettura #367): verso dove guarda l'elemento a rot 0 — «pubblico», «fondale» (direttore, podio, coppia stereo, wedge) o «nessuno» (non ha un davanti). Generato dalle tabelle dell'app. Nell'elenco compatto compare solo «fondale» (assente = guarda il pubblico, o non ha un davanti). */
  a_rot_0?: "pubblico" | "fondale" | "nessuno";
};
/** dalle tabelle generate dall'app (`mcp-controlli-tabelle.json`): `dav` = [dx, dy] del «davanti» a rot 0, y cresce verso il pubblico */
export function versoARot0(tipo: string): "pubblico" | "fondale" | "nessuno" {
  const t = (tabelleControlli as unknown as { tipi: Record<string, { dav?: [number, number] }> }).tipi;
  const dav = Object.prototype.hasOwnProperty.call(t, tipo) ? t[tipo].dav : undefined;
  return !dav ? "nessuno" : dav[1] > 0 ? "pubblico" : dav[1] < 0 ? "fondale" : "nessuno";
}
const voce = (k: string, t: TipoCatalogo): VoceTipo => {
  const o: VoceTipo = { tipo: k, nome: t.nome, categoria: t.cat, w: t.serie.w, d: t.serie.d, a_rot_0: versoARot0(k) };
  if (t.opzioni?.length) o.opzioni = t.opzioni;
  if (t.ridimensionabile) o.ridimensionabile = true;
  if (t.avvertenza) o.avvertenza = t.avvertenza;
  if (t.parti) o.parti = t.parti.controlli;
  if (t.di) o.di = "di serie accanto allo strumento (opzione di: false per toglierla)";
  if (t.forme) o.forme = Object.keys(t.forme);
  if (t.speciale === "zona") o.zona = "dare `intorno` (indici degli elementi coperti) oppure `punti` (almeno 3 punti [x, y])";
  return o;
};
/* sinonimi di ricerca (solo per `tipi_elemento`): parole che chi cerca usa e che nel catalogo dell'app non sono negli alias.
   «testo libero» è la `forma` con figura «testo». «etichetta» NON c'è: ogni elemento ha la sua etichetta, sarebbe ambigua. */
const SINONIMI_TIPO: Record<string, string> = { forma: "testo libero scritta label text" };
export function cercaTipi(cerca?: unknown, catalogo: Catalogo = CATALOGO, max = 60): VoceTipo[] {
  const q = pulisciTesto(cerca, 60).toLowerCase();
  const tutti = Object.entries(catalogo);
  /* senza ricerca: elenco COMPATTO (tipo, nome, categoria, misure, opzioni): avvertenze, parti e DI di 119 tipi pesano 15 KB a chiamata; per quelle si cerca il tipo */
  if (!q) return tutti.map(([k, t]) => { const { tipo, nome, categoria, w, d, opzioni, ridimensionabile, a_rot_0 } = voce(k, t); return { tipo, nome, categoria, w, d, ...(a_rot_0 === "fondale" ? { a_rot_0 } : {}), ...(opzioni ? { opzioni } : {}), ...(ridimensionabile ? { ridimensionabile } : {}) }; });
  const parole = q.split(" ").filter(Boolean);
  return tutti
    .filter(([k, t]) => {
      const pagliaio = `${k} ${t.nome} ${t.cat} ${t.sub ?? ""} ${t.alias ?? ""} ${SINONIMI_TIPO[k] ?? ""}`.toLowerCase();
      return parole.every((p) => pagliaio.includes(p));
    })
    .slice(0, max)
    .map(([k, t]) => voce(k, t));
}

// ── geometria della zona microfonica: identica a `miczoneShapeFromItems`/`itemCorners`/`convexHull` dell'app ───────────
type Pt = [number, number];
function angoli(it: { x: number; y: number; w: number; d: number; rot: number }): Pt[] {
  const hw = (it.w || 40) / 2, hd = (it.d || 40) / 2, a = (it.rot || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return ([[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]] as Pt[]).map((p): Pt => [it.x + p[0] * c - p[1] * s, it.y + p[0] * s + p[1] * c]);
}
function involucro(punti: Pt[]): Pt[] {   // Andrew monotone chain; i collineari cadono
  const pts = punti.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length < 3) return pts;
  const cr = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: Pt[] = [], up: Pt[] = [];
  for (let i = 0; i < pts.length; i++) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], pts[i]) <= 0) lo.pop(); lo.push(pts[i]); }
  for (let i = pts.length - 1; i >= 0; i--) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], pts[i]) <= 0) up.pop(); up.push(pts[i]); }
  lo.pop(); up.pop();
  return lo.concat(up);
}
/** zona attorno agli elementi: baricentro dell'involucro e punti relativi, con margine radiale `pad` (come l'app) */
export function zonaIntorno(elementi: { x: number; y: number; w: number; d: number; rot: number }[], pad = 25): { x: number; y: number; pts: Pt[] } | null {
  const tutti: Pt[] = []; elementi.forEach((e) => angoli(e).forEach((p) => tutti.push(p)));
  if (!tutti.length) return null;
  const hull = involucro(tutti);
  if (hull.length < 3) return null;
  let cx = 0, cy = 0; hull.forEach((p) => { cx += p[0]; cy += p[1]; }); cx /= hull.length; cy /= hull.length;
  const pts = hull.map((p): Pt => { const dx = p[0] - cx, dy = p[1] - cy, L = Math.sqrt(dx * dx + dy * dy) || 1; return [Math.round(dx + dx / L * pad), Math.round(dy + dy / L * pad)]; });
  return { x: Math.round(cx), y: Math.round(cy), pts };
}
const ptNum = (p: unknown): p is Pt => Array.isArray(p) && p.length === 2 && typeof p[0] === "number" && typeof p[1] === "number" && Number.isFinite(p[0]) && Number.isFinite(p[1]);

// ── misure dei tipi con opzioni o parti (tabelle prodotte dai motori veri) ───────────────────────────────────────────
const chiaveParte = (v: unknown) => (v === true ? "1" : v === false ? "0" : String(v));
/** controlla `parti` contro i controlli dell'app e restituisce le parti complete (di serie + richieste) oppure l'errore */
function partiValide(t: TipoCatalogo, grezze: unknown): { parts: Record<string, unknown> } | { errore: string } {
  const base = { ...((t.serie.parts as Record<string, unknown>) ?? {}) };
  if (grezze == null) return { parts: base };
  if (typeof grezze !== "object" || Array.isArray(grezze)) return { errore: "parti deve essere un oggetto (per esempio {\"toms\":3})" };
  const ctl = new Map((t.parti?.controlli ?? []).map((c) => [c.chiave, c]));
  for (const [k, v] of Object.entries(grezze as Record<string, unknown>)) {
    const c = ctl.get(k);
    if (!c) return { errore: `parti.${k}: parte sconosciuta (valide: ${[...ctl.keys()].join(", ")})` };
    if (c.tipo === "toggle") { if (typeof v !== "boolean") return { errore: `parti.${k}: vero o falso` }; }
    else if (c.tipo === "count") { if (typeof v !== "number" || !Number.isInteger(v) || v < (c.min ?? 0) || v > (c.max ?? 0)) return { errore: `parti.${k}: intero da ${c.min} a ${c.max}` }; }
    else if (!c.valori?.includes(v as string)) return { errore: `parti.${k}: uno fra ${c.valori?.join(", ")}` };
    base[k] = v;
  }
  return { parts: base };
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
  const perIndice = new Map<number, { x: number; y: number; w: number; d: number; rot: number }>();   // per `intorno` delle zone
  const OPZ = ["sedia", "leggio", "ampli", "pedaliera", "panca"] as const;
  if (Array.isArray(grezzi) && grezzi.length <= LIMITI.elementi) {
    grezzi.forEach((e: ElementoIn, i: number) => {
      const dove = `elementi[${i}]`;
      if (!e || typeof e !== "object" || Array.isArray(e)) { dettagli.push(`${dove}: deve essere un oggetto`); return; }
      const tipo = typeof e.tipo === "string" ? e.tipo : "";
      const t = Object.prototype.hasOwnProperty.call(catalogo, tipo) ? catalogo[tipo] : undefined;
      if (!t) { dettagli.push(`${dove}: tipo «${pulisciTesto(tipo, 40)}» sconosciuto (vedi tipi_elemento)`); return; }
      const nuovoId = () => "i" + (items.length + 1);
      /* ── zona microfonica: poligono, senza x e y ── */
      if (t.speciale === "zona") {
        let x = 0, y = 0, pts: Pt[] = [];
        if (e.intorno != null) {
          if (!Array.isArray(e.intorno) || !e.intorno.length || e.intorno.length > 80 || e.intorno.some((n) => !Number.isInteger(n))) { dettagli.push(`${dove}: intorno è un elenco di indici di elementi (interi, da 0)`); return; }
          const coperti: { x: number; y: number; w: number; d: number; rot: number }[] = [];
          for (const n of e.intorno as number[]) {
            const el = perIndice.get(n);
            if (!el) { dettagli.push(`${dove}: intorno[${n}] non è un elemento già descritto prima della zona (o è una zona)`); return; }
            coperti.push(el);
          }
          const z = zonaIntorno(coperti, t.pad ?? 25);
          if (!z) { dettagli.push(`${dove}: gli elementi dati non formano un'area (servono almeno due elementi non allineati)`); return; }
          /* la zona resta dentro il palco: i punti oltre il bordo si riportano sul bordo, poi si ricalcola il baricentro */
          const ass = z.pts.map((p): Pt => [z.x + p[0], z.y + p[1]]);
          const dentro = ass.map((p): Pt => [Math.min(pw, Math.max(0, p[0])), Math.min(pd, Math.max(0, p[1]))]);
          if (dentro.every((p, j) => p[0] === ass[j][0] && p[1] === ass[j][1])) { x = z.x; y = z.y; pts = z.pts; }   // tutta dentro: identica alla forma dell'app
          else {
            x = Math.round(dentro.reduce((a, p) => a + p[0], 0) / dentro.length); y = Math.round(dentro.reduce((a, p) => a + p[1], 0) / dentro.length);
            pts = dentro.map((p): Pt => [Math.round(p[0] - x), Math.round(p[1] - y)]);
          }
        } else if (e.punti != null) {
          if (!Array.isArray(e.punti) || e.punti.length < 3 || e.punti.length > 40 || !e.punti.every(ptNum)) { dettagli.push(`${dove}: punti = da 3 a 40 punti [x, y] in cm`); return; }
          const ass = e.punti as Pt[];
          const fuori = ass.findIndex((p) => p[0] < 0 || p[0] > pw || p[1] < 0 || p[1] > pd);
          if (fuori >= 0) { dettagli.push(`${dove}: punti[${fuori}] (${Math.round(ass[fuori][0])}, ${Math.round(ass[fuori][1])}) è fuori dal palco ${pw}×${pd}`); return; }
          const hull = involucro(ass);
          if (hull.length < 3) { dettagli.push(`${dove}: i punti sono allineati: non formano un'area`); return; }
          x = Math.round(hull.reduce((a, p) => a + p[0], 0) / hull.length); y = Math.round(hull.reduce((a, p) => a + p[1], 0) / hull.length);
          pts = hull.map((p): Pt => [Math.round(p[0] - x), Math.round(p[1] - y)]);
        } else { dettagli.push(`${dove}: la zona vuole \`intorno\` (indici degli elementi) oppure \`punti\``); return; }
        const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
        const w = Math.max(1, Math.round(Math.max(...xs) - Math.min(...xs))), d = Math.max(1, Math.round(Math.max(...ys) - Math.min(...ys)));
        const usati = new Set(items.filter((q) => q.type === tipo).map((q) => q.zcol));
        const colori = t.colori ?? [];
        const zcol = colori.find((c) => !usati.has(c)) ?? colori[usati.size % Math.max(1, colori.length)] ?? "#7c3aed";
        items.push({ id: nuovoId(), type: tipo, x, y, rot: 0, w, d, label: e.etichetta != null ? pulisciTesto(e.etichetta, LIMITI.etichetta) : (t.etichetta ?? ""), zcol, pts });
        return;
      }
      const x = num(e.x), y = num(e.y);
      if (x === null || y === null) { dettagli.push(`${dove}: servono x e y, numeri in centimetri`); return; }
      if (x < 0 || x > pw || y < 0 || y > pd) { dettagli.push(`${dove}: (${Math.round(x)}, ${Math.round(y)}) è fuori dal palco ${pw}×${pd}`); return; }
      let rot = 0;
      if (e.rot != null) {
        const r = num(e.rot);
        if (r === null) { dettagli.push(`${dove}: rot deve essere un numero di gradi`); return; }
        rot = ((Math.round(r) % 360) + 360) % 360;
      }
      /* opzioni vere o false: lette e controllate PRIMA delle misure, che ne dipendono */
      const opz: Record<string, boolean> = {};
      for (const o of OPZ) {
        const v = e[o];
        if (v == null) continue;
        if (typeof v !== "boolean") { dettagli.push(`${dove}: ${o} deve essere vero o falso`); return; }
        if (!t.opzioni?.includes(o)) avvisi.push(`${dove}: «${tipo}» non ha l'opzione ${o}, ignorata`);
        else opz[o] = v;
      }
      let conDi = !!t.di;
      if (e.di != null) {
        if (typeof e.di !== "boolean") { dettagli.push(`${dove}: di deve essere vero o falso`); return; }
        if (!t.di) avvisi.push(`${dove}: «${tipo}» non ha una DI box propria, opzione di ignorata`);
        else conDi = e.di;
      }
      let shape: string | null = null;
      if (e.forma != null) {
        if (!t.forme) avvisi.push(`${dove}: «${tipo}» non ha figure (\`forma\`), ignorata`);
        else if (typeof e.forma !== "string" || !Object.prototype.hasOwnProperty.call(t.forme, e.forma)) { dettagli.push(`${dove}: forma deve essere una fra ${Object.keys(t.forme).join(", ")}`); return; }
        else shape = e.forma;
      }
      if (e.parti != null && !t.parti) avvisi.push(`${dove}: «${tipo}» non ha parti, ignorate`);
      let w = t.serie.w, d = t.serie.d;
      let parts: Record<string, unknown> | null = null;
      if (t.parti) {
        const pv = partiValide(t, e.parti);
        if ("errore" in pv) { dettagli.push(`${dove}: ${pv.errore}`); return; }
        parts = pv.parts;
        const chiave = t.parti.chiavi.map((k) => chiaveParte(parts![k])).join(",");
        const m = t.parti.tab[chiave];
        if (!m) { dettagli.push(`${dove}: combinazione di parti senza misure (${chiave})`); return; }
        [w, d] = m;
      } else if (t.misure) {
        const chiave = t.misure.chiavi.map((k) => ((k in opz ? opz[k] : t.serie[k] === true) ? "1" : "0")).join("");
        const m = t.misure.tab[chiave];
        if (!m) { dettagli.push(`${dove}: combinazione di opzioni senza misure (${chiave})`); return; }
        [w, d] = m;
      }
      if (shape && t.forme?.[shape]) [w, d] = t.forme[shape]!;   // il testo libero nasce 200×70, come nell'app
      if (e.w != null || e.d != null) {
        const ew = e.w == null ? w : num(e.w), ed = e.d == null ? d : num(e.d);
        if (!t.ridimensionabile) avvisi.push(`${dove}: «${tipo}» non si ridimensiona, tenute le misure di serie`);
        else if (ew === null || ed === null || ew < LIMITI.misuraMin || ed < LIMITI.misuraMin || ew > LIMITI.misuraMax || ed > LIMITI.misuraMax) {
          dettagli.push(`${dove}: w e d fra ${LIMITI.misuraMin} e ${LIMITI.misuraMax} cm`); return;
        } else { w = Math.round(ew); d = Math.round(ed); }
      }
      const it: Record<string, unknown> = { id: nuovoId(), type: tipo, x: Math.round(x), y: Math.round(y), rot, ...structuredClone(t.serie), w, d };
      if (parts) it.parts = parts;
      if (shape) it.shape = shape;
      if (e.d != null && t.ridimensionabile && "dAuto" in it) delete it.dAuto;   // scala: la lunghezza data a mano non segue più i gradini
      if (e.etichetta != null) it.label = pulisciTesto(e.etichetta, LIMITI.etichetta);
      else if (t.numerato) { const n = (numeri.get(t.numerato) ?? 0) + 1; numeri.set(t.numerato, n); it.label = `${t.numerato} ${n}`; }
      else it.label = t.etichetta ?? "";
      if (e.etichetta != null && t.numerato) numeri.set(t.numerato, (numeri.get(t.numerato) ?? 0) + 1);
      Object.assign(it, opz);
      items.push(it);
      perIndice.set(i, { x: it.x as number, y: it.y as number, w, d, rot });
      /* la DI box dello strumento: un elemento a parte, legato allo strumento (come fa l'app) */
      if (conDi && t.di) {
        const a = rot * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a), [ox, oy] = t.di.off;
        const n = (numeri.get("DI") ?? 0) + 1; numeri.set("DI", n);
        const idDi = "i" + (items.length + 1);
        items.push({
          id: idDi, type: "dimono", x: Math.min(pw, Math.max(0, Math.round((it.x as number) + ox * c - oy * sn))), y: Math.min(pd, Math.max(0, Math.round((it.y as number) + ox * sn + oy * c))),
          rot: 0, w: t.di.w, d: t.di.d, label: `DI ${n}`, diFor: it.id, diType: t.di.diType, ...(t.di.diCh ? { diCh: t.di.diCh } : {}),
        });
        it.diId = idDi; it.diOff = [ox, oy];
      }
    });
  }
  if (items.length > LIMITI.elementi) dettagli.push(`elementi: con le DI box e i compagni sono ${items.length}, al massimo ${LIMITI.elementi}`);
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
