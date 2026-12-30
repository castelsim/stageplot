// supabase/functions/_shared/mcp-compositore.ts
//
// SERVER MCP — il COMPOSITORE di archi e orchestra (L4d2, 25/12/2026). Dato un organico restituisce gli elementi GIÀ POSATI (coordinate del
// documento, in cm), i conti, le assunzioni e le domande aperte. Modulo PURO: niente rete, niente database, niente DOM.
//
// È la copia in TypeScript dei motori dell'app (scelta «A» di L4a, `L4_MISURE/L4A_ESITO.md` § 4): `layoutStringsKB` (archi su file concentriche sul
// direttore a 235/375/535 cm), `buildOrchestraOut` (fiati in file dietro gli archi, percussioni in fondo, arpa e piani a sinistra), `buildQuartettoOut`,
// `orientaInsieme` (il direttore guarda l'insieme) e `placeOut` (dal riferimento del direttore alle coordinate del palco). Le tabelle (raggi, misure delle
// postazioni, sezioni dell'orchestra, preset) NON sono scritte a mano: stanno in `mcp-compositore-tabelle.json`, generato da `node build.mjs` dall'app vera.
// Il test «gold» di `test/engines.test.mjs` fa girare questo modulo e i builders veri dell'app (via `loadApp`) sugli stessi organici e confronta le posizioni
// (tolleranza 1 cm) e i conti: se l'app cambia un raggio, il test diventa rosso finché non si riallinea il modulo.
//
// SCOSTAMENTI VOLUTI dai builders dell'app (ognuno ha il suo motivo, e il test gold li elenca):
//  1. le misure dei tipi vengono dall'app (TYPES) per il calcolo del palco, ma i tipi con parti (timpani) hanno la misura del catalogo MCP;
//  2. in più, SOLO su richiesta: direttore (con podio), personal mixer per postazione (`hearback`), concertino DPA (ownMic + zona panoramica per sezione);
//  3. il palco non si restringe mai: se l'organico non entra nel palco chiesto, `palco_usato` è il più piccolo che lo contiene (come «adatta palco»), mai più piccolo.
import tab from "./mcp-compositore-tabelle.json" with { type: "json" };
import tabCtrl from "./mcp-controlli-tabelle.json" with { type: "json" };
import { costruisciDocumento, FIATI_COMPATTO, LIMITI, type ElementoIn } from "./mcp-documento.ts";
import { controlla, type Controllo } from "./mcp-controlli.ts";

// ── tabelle generate dall'app ───────────────────────────────────────────────────────────────────────────────────────
type Postaz = { s: [number, number]; dbl: [number, number]; sep: number };
type Sezione = {
  id: string; nome: string; type: string; def: number; arc?: [number, number]; sp?: number; rowStart?: number; row?: number; slot?: number;
  spot?: { a: number; f: number; aria?: number }; back?: number; parts?: Record<string, unknown>;
};
type TipoApp = { w: number; d: number; z: number; auto?: boolean; base?: string; def?: string; nome?: string };
const STR_KB = tab.strKb as { raggi: number[]; passoRaggio: number; aria: number; arcoMax: number; cbUltimo: number; codaSx: number; evitaUrti: boolean; spingiMax: number; margine: number };
const STR_R0 = tab.strR0 as number;
const POSTAZ = tab.postaz as unknown as Record<string, Postaz>;
const ORCH_DEF = tab.orchDef as unknown as Sezione[];
const TIPI = tab.tipi as unknown as Record<string, TipoApp>;
const PRESET = tab.preset as unknown as Record<string, Record<string, number>>;
const CTRL = (tabCtrl as unknown as { tipi: Record<string, { mus?: number; dav?: [number, number] }> }).tipi;
const ORIENTA_FRONTE: Record<string, [number, number]> = { direttore: [0, -1], podio: [0, -1], coppiast: [0, -1] };

export const PRESET_ID = Object.keys(PRESET);
export const SEZIONI_ID = ORCH_DEF.map((s) => s.id);

/** un elemento nel riferimento del direttore: (0,0) = il podio, y negativo = verso il fondo (come i builders dell'app) */
export type Out = {
  type: string; x: number; y: number; rot?: number; label?: string; w?: number; d?: number; h?: number;
  leggio?: boolean; doppia?: boolean; sep?: number; vsec?: number; parts?: Record<string, unknown>;
  /** tag interni del compositore (non escono): sezione e «primo» della sezione */
  _sez?: string; _primo?: boolean;
};

const tipoApp = (t: string): TipoApp => TIPI[t] ?? { w: 100, d: 100, z: 2 };
export const odim = (o: Out) => ({ w: o.w != null ? o.w : tipoApp(o.type).w, d: o.d != null ? o.d : tipoApp(o.type).d });

// ── sovrapposizioni: rettangoli ruotati, come `strContaClash` dell'app ─────────────────────────────────────────────────
export function strContaClash(seats: Out[], shrink: number, stopAt1?: boolean): number {
  const R = seats.map((o) => {
    const z = odim(o), c = Math.cos((o.rot || 0) * Math.PI / 180), s = Math.sin((o.rot || 0) * Math.PI / 180);
    return { x: o.x, y: o.y, hw: z.w / 2 - shrink, hd: z.d / 2 - shrink, ux: c, uy: s, vx: -s, vy: c };
  });
  const proj = (r: typeof R[number], ax: number, ay: number) => Math.abs(r.ux * ax + r.uy * ay) * r.hw + Math.abs(r.vx * ax + r.vy * ay) * r.hd;
  let n = 0;
  for (let i = 0; i < R.length; i++) {
    for (let j = i + 1; j < R.length; j++) {
      const a = R[i], b = R[j], dx = b.x - a.x, dy = b.y - a.y;
      let sep = false;
      for (const ax of [[a.ux, a.uy], [a.vx, a.vy], [b.ux, b.uy], [b.vx, b.vy]]) {
        if (!sep && Math.abs(dx * ax[0] + dy * ax[1]) >= proj(a, ax[0], ax[1]) + proj(b, ax[0], ax[1])) sep = true;
      }
      if (!sep) { n++; if (stopAt1) return n; }
    }
  }
  return n;
}

// ── archi: file concentriche sul direttore (KB 13/12/2026), copia di `layoutStringsKB` ─────────────────────────────────
const sepToW = (cfg: Postaz, sep: number) => Math.round(sep + (cfg.dbl[0] - cfg.sep));
const strKbRaggio = (r: number) => r < STR_KB.raggi.length ? STR_KB.raggi[r] : STR_KB.raggi[STR_KB.raggi.length - 1] + STR_KB.passoRaggio * (r - STR_KB.raggi.length + 1);
type Desk = { sec: number; rango: number; type: string; dbl: boolean; vsec: number; lbl: string; sep?: number; w: number; d: number };
type Riga = { sec: number; rango: number; type: string; dbl: boolean; vsec: number; lbl: string; sep?: number; w: number; d: number };

export function layoutStringsKB(counts: Record<string, number>, out: Out[]): number {
  const secs: [string, string, string, string, number][] = [["v1", "Violini I", "vlnpost", "Violino I", 1], ["v2", "Violini II", "vlnpost", "Violino II", 2],
    ["vle", "Viole", "violapost", "Viola", 0], ["vc", "Violoncelli", "violoncello", "Violoncello", 0], ["cb", "Contrabbassi", "contrabbasso", "Contrabbasso", 0]];
  const queue: Desk[] = [];
  secs.forEach((sc, si) => {
    let n = counts[sc[0]] || 0, num = 0, rango = 0;
    const P = POSTAZ[sc[2]];
    while (n > 0) {
      const dbl = n >= 2;
      const d: Desk = { sec: si, rango: rango++, type: sc[2], dbl, vsec: sc[4], lbl: "", w: 0, d: 0 };
      if (dbl) { d.lbl = sc[3] + " " + (sc[2] === "violapost" || sc[2] === "violoncello" || sc[2] === "contrabbasso" ? (num + 2) + "-" + (num + 1) : (num + 1) + "-" + (num + 2)); // viole, celli e bassi «2-1»: il primo verso il pubblico (KB numerazione-viole-celli-bassi)
        num += 2; d.sep = P.sep; d.w = sepToW(P, P.sep); d.d = P.dbl[1]; n -= 2; }
      else { d.lbl = sc[3] + " " + (++num); d.w = P.s[0]; d.d = P.s[1]; n -= 1; }
      queue.push(d);
    }
  });
  if (!queue.length) return STR_R0;
  // contrabbassi dopo tutti gli altri: finiscono nella fila più esterna, a destra
  queue.sort((a, b) => (a.sec === 4 ? 1 : 0) - (b.sec === 4 ? 1 : 0) || a.rango - b.rango || a.sec - b.sec);
  const ordina = (row: Desk[]) => row.slice().sort((a, b) => a.sec - b.sec || a.rango - b.rango);
  const elem = (d: Desk, R: number, g: number): Out => { const ar = g * Math.PI / 180; return { type: d.type, x: R * Math.sin(ar), y: -R * Math.cos(ar), rot: g, label: d.lbl, w: d.w, d: d.d }; };
  // il passo è in cm (ingombro + aria): sale a scatti di 2 cm solo se i due rettangoli ruotati si toccano davvero
  const passoMin = (x: Desk, y: Desk, R: number, gx: number): number => {
    let aria = STR_KB.aria, st: number, urto: boolean;
    do {
      st = 2 * Math.asin(Math.min(1, ((x.w + y.w) / 2 + aria) / (2 * R))) * 180 / Math.PI;
      urto = STR_KB.evitaUrti && strContaClash([elem(x, R, gx), elem(y, R, gx + st)], STR_KB.margine, true) > 0;
      if (urto) aria += 2;
    } while (urto && aria <= STR_KB.aria + 60);
    return st;
  };
  const angoli = (g: Desk[], R: number, g0: number): number[] => {
    const ang = [0];
    for (let i = 1; i < g.length; i++) ang.push(ang[i - 1] + passoMin(g[i - 1], g[i], R, g0 + ang[i - 1]));
    return ang;
  };
  const posiziona = (row: Desk[], R: number): { pos: { d: Desk; g: number }[]; ok: boolean } => {
    const o = ordina(row), alt = o.filter((d) => d.sec !== 4), cbs = o.filter((d) => d.sec === 4), pos: { d: Desk; g: number }[] = [];
    let ok = true;
    const coda = alt.length > 0 && alt.every((d) => d.sec < 2) && alt.length < 6;
    let offA = 0, offC = 0, aa: number[] = [], ac: number[] = [];
    for (let giro = 0; giro < 3; giro++) {
      aa = alt.length ? angoli(alt, R, offA) : []; ac = cbs.length ? angoli(cbs, R, offC) : [];
      const ta = aa.length ? aa[aa.length - 1] : 0, tc = ac.length ? ac[ac.length - 1] : 0;
      offA = -ta / 2;
      if (coda && ta / 2 < STR_KB.codaSx) offA = -STR_KB.codaSx; // coda dei violini: a sinistra
      offC = (cbs.length > 1 ? STR_KB.arcoMax : STR_KB.cbUltimo) - tc; // più di un paio: chiudono l'arco fino al limite (25/12/2026)
      if (alt.length && cbs.length) {
        const gap = passoMin(alt[alt.length - 1], cbs[0], R, offA + ta);
        if (offA + ta + gap > offC) offA = offC - gap - ta; // gli altri arretrano a sinistra per far posto ai bassi
      }
    }
    alt.forEach((d, i) => pos.push({ d, g: offA + aa[i] }));
    cbs.forEach((d, i) => pos.push({ d, g: offC + ac[i] }));
    pos.forEach((p) => { if (Math.abs(p.g) > STR_KB.arcoMax) ok = false; });
    return { pos, ok };
  };
  const rows: Desk[][] = [];
  let q = queue.slice(), r = 0;
  while (q.length) {
    const R = strKbRaggio(r), row: Desk[] = [], resto: Desk[] = [];
    for (const d of q) {
      if (resto.length) { resto.push(d); continue; }
      // i contrabbassi stanno tutti nella stessa fila: entrano insieme o iniziano la fila dopo
      const cbTutti = (d.sec === 4 && !row.some((x) => x.sec === 4)) ? q.filter((x) => x.sec === 4) : [d];
      if (!row.length || posiziona(row.concat(cbTutti), R).ok) row.push(d); else resto.push(d);
    }
    rows.push(row); q = resto; r++;
  }
  type Res = Out & { _R: number; _g: number; _r: number; _d?: Desk };
  const res: Res[] = [];
  rows.forEach((row, ri) => {
    const R = strKbRaggio(ri);
    posiziona(row, R).pos.forEach((p) => {
      const e = elem(p.d, R, p.g);
      const it: Res = { type: p.d.type, x: Math.round(e.x), y: Math.round(e.y), rot: Math.round(p.g), label: p.d.lbl, w: p.d.w, d: p.d.d, leggio: true, _R: R, _g: p.g, _r: ri, _d: p.d };
      if (p.d.dbl) { it.doppia = true; it.sep = p.d.sep; }
      if (p.d.vsec) it.vsec = p.d.vsec;
      res.push(it);
    });
  });
  // file vicine: violoncelli e bassi sono più profondi dei 140-160 cm fra due file: se toccano una delle file DAVANTI scivolano in fuori a scatti di 5 cm
  if (STR_KB.evitaUrti) {
    res.sort((a, b) => a._r - b._r).forEach((o, i) => {
      if (o.type === "contrabbasso" || o.type === "cbx2") return; // i contrabbassi si posano dopo, tutti insieme
      let k = 0;
      const tocca = () => { for (let j = 0; j < i; j++) { if (res[j]._r < o._r && strContaClash([o, res[j]], STR_KB.margine, true) > 0) return true; } return false; };
      while (tocca() && k < STR_KB.spingiMax) { k += 5; const ar = o._g * Math.PI / 180; o._R += 5; o.x = Math.round(o._R * Math.sin(ar)); o.y = Math.round(-o._R * Math.cos(ar)); }
    });
  }
  // i contrabbassi sono UNA fila (a destra, la più esterna, dietro i violoncelli): si posano tutti insieme al raggio finale (da quello della fila, spingendo a scatti di 5 cm finché
  // non toccano le file davanti), con il passo calcolato su QUEL raggio, l'ultimo a fine arco (come l'app, 25/12/2026)
  if (STR_KB.evitaUrti) {
    const cbPerFila: Record<number, Res[]> = {};
    for (const o of res) if (o.type === "contrabbasso" || o.type === "cbx2") (cbPerFila[o._r] ??= []).push(o);
    for (const ri of Object.keys(cbPerFila)) {
      const G = cbPerFila[+ri].sort((a, b) => a._g - b._g), base = strKbRaggio(+ri), fin = G.length > 1 ? STR_KB.arcoMax : STR_KB.cbUltimo;
      for (let k = 0; k <= STR_KB.spingiMax; k += 5) {
        const Rk = base + k, ang = angoli(G.map((o) => o._d!), Rk, 0), tot = ang[ang.length - 1];
        G.forEach((o, i) => { o._R = Rk; o._g = fin - (tot - ang[i]); const ar = o._g * Math.PI / 180; o.x = Math.round(Rk * Math.sin(ar)); o.y = Math.round(-Rk * Math.cos(ar)); o.rot = Math.round(o._g); });
        const tocca = G.some((o) => res.some((q) => q._r < o._r && q !== o && strContaClash([o, q], STR_KB.margine, true) > 0));
        if (!tocca) break;
      }
    }
  }
  let esterno = 0;
  for (const o of res) {
    esterno = Math.max(esterno, o._R);
    const { _R: _a, _g: _b, _r: _c, _d: _e, ...pulito } = o;
    // a sinistra del direttore il posto verso il pubblico è l'altro: viole, celli e bassi a due si scrivono 1-2 (angolo a 5° come `placeOut` dell'app)
    if (o.doppia && (o.type === "violapost" || o.type === "violoncello" || o.type === "contrabbasso") && (Math.round((o.rot ?? 0) / 5) * 5 % 360 + 360) % 360 > 180) pulito.label = String(o.label).replace(/(\d+)-(\d+)$/, "$2-$1");
    out.push(pulito);
  }
  return esterno + 150;
}

// ── orchestra: copia di `buildOrchestraOut` ───────────────────────────────────────────────────────────────────────────
const nomeBase = (tipo: string, fallback: string) => { const t = tipoApp(tipo); return t.auto ? (t.base ?? "") : (t.def || fallback); };
const nomeSpot = (tipo: string, fallback: string) => { const t = tipoApp(tipo); return t.auto ? (t.base ?? "") : fallback; };
// ── fiati su tre livelli a «ali dritte» (disposizione B dello studio Berlioz, scelta di Simone 25/12/2026): copia di `fiatiGradoni` dell'app (index.template.html), stessa matematica nello stesso ordine: il test «gold» confronta le posizioni ──
const FIATI_SP = 85, FIATI_SP_MAX = 140, FIATI_PROF = 100, FIATI_PERC_PROF = 200, FIATI_ARIA = 45, FIATI_ALA_MAX = 700, FIATI_ALFA = 25, FIATI_MARG = 10, FIATI_CENTRO_TUBA = 600, FIATI_TIMP = [265, 146];
type PostoFiato = { g: Sezione; num: number; n: number };
type Ped = { x: number; y: number; w: number; d: number; h: number; rot: number };
type Seduta = { p?: PostoFiato; b?: Sezione; x: number; y: number; rot: number; type: string; w: number; d: number; l?: number; pe?: Ped };
type It = { p?: PostoFiato; b?: Sezione; w: number; d: number; l?: number; u?: number; v?: number };
function fiatiGradoni(counts: Record<string, number>, windBase: number, aTerra: boolean, out: Out[]): { righe: number; bordoFondo: number; perc: boolean } {
  const MIR: Record<string, number> = { fl: 1, cl: 1, tr: 1, cor: 1 };
  const sec = (id: string) => ORCH_DEF.find((x) => x.id === id)!;
  const sez = (id: string): PostoFiato[] => { const n = counts[id] || 0, g = sec(id), r: PostoFiato[] = []; for (let k = 1; k <= n; k++) r.push({ g, num: k, n }); if (MIR[id]) r.reverse(); return r; };
  const S: Record<string, PostoFiato[]> = { fl: sez("fl"), ob: sez("ob"), cl: sez("cl"), fg: sez("fg"), cor: sez("cor"), tr: sez("tr"), tbn: sez("tbn"), tba: sez("tba") };
  const backs = ORCH_DEF.filter((s) => s.back != null && (counts[s.id] || 0) > 0).sort((a, b) => (a.back ?? 0) - (b.back ?? 0));
  if (!["fl", "ob", "cl", "fg", "cor", "tr", "tbn", "tba"].some((i) => S[i].length)) return { righe: 0, bordoFondo: -windBase, perc: false };
  const al = FIATI_ALFA * Math.PI / 180, ca = Math.cos(al), sa = Math.sin(al), tg = Math.tan(al / 2), P = FIATI_PROF;
  type Liv = { id: string; secs: PostoFiato[][]; bnd: number };
  const liv = (id: string, ids: string[]): Liv | null => { const secs = ids.map((i) => S[i]).filter((x) => x.length); return secs.length ? { id, secs, bnd: secs.length === 2 ? 0 : -1 } : null; };
  const L: Liv[] = [liv("L0", ["fl", "ob"]), liv("L1", ["cl", "fg"]), liv("L2", ["tr", "tbn"])].filter((x): x is Liv => !!x);
  const nC = S.cor.length, h = Math.ceil(nC / 2);
  let iF = -1; L.forEach((l, i) => { if (l.id === "L1") iF = i; });
  if (iF < 0) iF = Math.min(L.length > 0 && L[0].id === "L0" ? 1 : 0, L.length);
  while (L.length <= iF) L.push({ id: "Lx", secs: [], bnd: -1 });
  if (nC > h) { while (L.length <= iF + 1) L.push({ id: "Lx", secs: [], bnd: -1 }); }
  let iBr = -1; L.forEach((l, i) => { if (l.id === "L2") iBr = i; });
  const top = L.length - 1;
  const rotTo = (x: number, y: number) => Math.atan2(x, -y) * 180 / Math.PI;
  const misure = (p: PostoFiato) => { const c = FIATI_COMPATTO[p.g.type]; return { w: c[0], d: c[1], l: c[2] }; };
  const rotMax = (w: number, d: number, prof: number) => { let g = 0; while (g < 45) { const a = (g + 5) * Math.PI / 180; if (w * Math.sin(a) + d * Math.cos(a) > prof) break; g += 5; } return g; };
  const rotPosto = (x: number, y: number, w: number, d: number, base: number, prof: number) => { const mx = rotMax(w, d, prof), r = Math.round((rotTo(x, y) - base) / 5) * 5; return base + Math.max(-mx, Math.min(mx, r)); };
  const largo = (it: { w: number; d: number }, rot: number) => { const a = rot * Math.PI / 180; return (it.w * Math.abs(Math.cos(a)) + it.d * Math.abs(Math.sin(a))) / 2; };
  const tocca = (a: Out, b: Out) => strContaClash([a, b], 0, true) > 0;
  const riga = (items: It[], sp: number, y: number | null, x0: number) => {
    const c: number[] = [], rt: number[] = []; let cum = 0;
    items.forEach((it, i) => {
      if (!i) { cum = it.w / 2; const r = y == null ? 0 : rotPosto(x0 + cum, y, it.w, it.d, 0, P); cum = largo(it, r); }
      let x = cum;
      if (i) {
        for (x = cum + sp; x < cum + sp + 80; x++) {
          const rc = y == null ? 0 : rotPosto(x0 + x, y, it.w, it.d, 0, P), pr = items[i - 1];
          if (!tocca({ type: pr.p!.g.type, x: x0 + c[i - 1], y: y || 0, rot: rt[i - 1], w: pr.w, d: pr.d }, { type: it.p!.g.type, x: x0 + x, y: y || 0, rot: rc, w: it.w, d: it.d })) break;
        }
      }
      cum = x; c.push(cum); rt.push(y == null ? 0 : rotPosto(x0 + cum, y, it.w, it.d, 0, P));
    });
    const n = items.length;
    return { c, len: n ? c[n - 1] + largo(items[n - 1], rt[n - 1]) : 0 };
  };
  const archi = out.slice(); // a questo punto in `out` ci sono solo gli archi
  const fondoArchi = (mn: number, mx: number) => {
    let m = 0;
    for (const o of archi) {
      const z = odim(o), a = (o.rot || 0) * Math.PI / 180, ex = (z.w * Math.abs(Math.cos(a)) + z.d * Math.abs(Math.sin(a))) / 2, ey = (z.w * Math.abs(Math.sin(a)) + z.d * Math.abs(Math.cos(a))) / 2;
      if (o.x + ex >= mn - 40 && o.x - ex <= mx + 40) m = Math.min(m, o.y - ey);
    }
    return m;
  };
  const calcola = (sp: number, extra: number, indietro = 0) => {
    const righe = L.map((l) => { const list: It[] = [], nSec: number[] = []; l.secs.forEach((s, si) => s.forEach((p) => { list.push({ p, ...misure(p) }); nSec.push(si); })); return { list, nSec }; });
    let tbaC = false; // la tuba resta in fila con gli ottoni se la fila non supera FIATI_CENTRO_TUBA (o se non c'è un'ala destra da fare)
    if (S.tba.length && iBr >= 0) {
      const con = righe[iBr].list.concat(S.tba.map((p) => ({ p, ...misure(p) })));
      tbaC = (!backs.length && S.tba.length < 2) || riga(con, sp, null, 0).len + 2 * FIATI_MARG <= FIATI_CENTRO_TUBA;
      if (tbaC) righe[iBr].list = con;
    }
    let maxLen = 0; righe.forEach((r) => { maxLen = Math.max(maxLen, riga(r.list, sp, null, 0).len); });
    const lc = Math.max(200, Math.ceil((maxLen + 2 * FIATI_MARG + extra) / 200) * 200), half = lc / 2;
    const r1 = (archi.length ? -fondoArchi(-half, half) + FIATI_ARIA : windBase) + indietro;
    const seats: Seduta[] = [], ped: Ped[] = [];
    L.forEach((l, k) => {
      const list = righe[k].list; if (!list.length) return;
      const r0 = r1 + k * P, ys = r0 + P / 2, hh = 20 * (k + 1);
      let R = riga(list, sp, null, 0), x0 = -R.len / 2, n = 0;
      if (l.bnd >= 0) righe[k].nSec.forEach((q) => { if (q <= l.bnd) n++; });
      for (let giro = 0; giro < 2; giro++) { // la fila si assesta: le rotazioni dipendono da dove sta
        R = riga(list, sp, -ys, x0); x0 = -R.len / 2;
        if (l.bnd >= 0 && n > 0 && n < list.length) { const lo = -half + FIATI_MARG, hi = half - FIATI_MARG - R.len; if (lo <= hi) x0 = Math.min(Math.max(-(R.c[n - 1] + R.c[n]) / 2, lo), hi); }
      }
      R = riga(list, sp, -ys, x0);
      const pdo: Ped = { x: 0, y: Math.round(-ys), w: lc, d: P, h: hh, rot: 0 }; ped.push(pdo);
      list.forEach((it, i) => { const x = Math.round(x0 + R.c[i]), y = Math.round(-ys); seats.push({ p: it.p, x, y, rot: rotPosto(x, y, it.w, it.d, 0, P), type: it.p!.g.type, w: it.w, d: it.d, l: it.l, pe: pdo }); });
    });
    const ala = (sg: number, k: number, items: It[], prof: number, hh?: number) => {
      const r0 = r1 + k * P, px = sg * (half + k * P * tg), py = r0, dxv = sg * ca, dyv = -sa, nx = sg * sa, ny = ca;
      let u = 0, umax = 0, nRighe = 1, rigaN = 0; const ucs: number[] = [], na = seats.length;
      type Prec = { it: It; mz: number; x: number; y: number; rt: number; tipo: string };
      let prec: Prec | null = null;
      for (const it of items) {
        const v = it.v != null ? it.v : P / 2, alt = 2 * Math.min(v, prof - v), tipo = it.p ? it.p.g.type : it.b!.type;
        let uc = 0, x = 0, y = 0, rt = 0, mz = 0;
        const posa = (u_: number) => {
          const off = v + rigaN * prof; x = Math.round(px + u_ * dxv + off * nx); y = Math.round(-(py + u_ * dyv + off * ny));
          rt = it.b ? sg * FIATI_ALFA : rotPosto(x, y, it.w, it.d, sg * FIATI_ALFA, alt);
          const rel = (rt - sg * FIATI_ALFA) * Math.PI / 180; mz = (it.w * Math.abs(Math.cos(rel)) + it.d * Math.abs(Math.sin(rel))) / 2;
        };
        if (it.u != null) { uc = it.u; posa(uc); } else {
          if (prec == null) { uc = FIATI_MARG + it.w / 2; posa(uc); uc = FIATI_MARG + mz; } else uc = u + (it.b || prec.it.b ? (prec.it.w + it.w) / 2 + 10 : Math.max(sp, prec.mz + largo(it, 0)));
          posa(uc);
          if (it.b && prec != null && uc + mz > FIATI_ALA_MAX) { rigaN++; prec = null; uc = FIATI_MARG + it.w / 2; posa(uc); uc = FIATI_MARG + mz; nRighe = rigaN + 1; posa(uc); }
          if (prec != null) while (tocca({ type: prec.tipo, x: prec.x, y: prec.y, rot: prec.rt, w: prec.it.w, d: prec.it.d }, { type: tipo, x, y, rot: rt, w: it.w, d: it.d }) && uc < u + 400) { uc++; posa(uc); }
        }
        u = uc; prec = { it, mz, x, y, rt, tipo }; umax = Math.max(umax, uc + mz); ucs.push(uc);
        seats.push({ p: it.p, b: it.b, x, y, rot: rt, type: tipo, w: it.w, d: it.d, l: it.l });
      }
      const passoL = prof >= 200 ? 100 : 200; // 2×1 di lungo: metri pari; di traverso (2 m di profondità): metri interi
      const Lw = Math.max(200, Math.ceil((umax + FIATI_MARG + extra) / passoL) * passoL), pd = prof * nRighe, cn = pd / 2;
      const cxs = px + Lw / 2 * dxv + cn * nx, cys = py + Lw / 2 * dyv + cn * ny;
      const pda: Ped = { x: Math.round(cxs), y: Math.round(-cys), w: Lw, d: pd, h: hh || 20 * (k + 1), rot: sg * FIATI_ALFA }; ped.push(pda);
      for (let qa = na; qa < seats.length; qa++) seats[qa].pe = pda;
      return { u: ucs, w: Lw, pda };
    };
    if (nC) {
      const byNum: Record<number, PostoFiato> = {}; S.cor.forEach((p) => { byNum[p.num] = p; });
      const mk = (q: number, u?: number): It => ({ p: byNum[q], ...misure(byNum[q]), u });
      const fr: It[] = [], bk: It[] = []; for (let q = 1; q <= h; q++) fr.push(mk(q));
      const f = ala(-1, iF, fr, P);
      for (let q2 = h + 1; q2 <= nC; q2++) bk.push(mk(q2, f.u[q2 - h - 1] + tg * P));
      if (bk.length) {
        const b = ala(-1, iF + 1, bk, P);
        const Lm = Math.max(f.w, b.w); // le due file dei corni sono lo stesso blocco: stessa lunghezza
        [f, b].forEach((a) => { const q = a.pda, k2 = (Lm - q.w) / 2; q.x = Math.round(q.x - k2 * ca); q.y = Math.round(q.y + k2 * sa); q.w = Lm; });
      }
    }
    const dx: It[] = []; if (!tbaC) S.tba.forEach((p) => { dx.push({ p, ...misure(p) }); }); // la tuba sta sull'ala destra, con i timpani
    for (const bb of backs) { const t = tipoApp(bb.type), w = bb.type === "timpani" ? FIATI_TIMP[0] : t.w, d = bb.type === "timpani" ? FIATI_TIMP[1] : t.d; dx.push({ b: bb, w, d, v: Math.max(P / 2, Math.ceil(d / 2 / 10) * 10 + 20) }); }
    const kDx = backs.length && top > 0 ? top - 1 : top; // l'ala profonda 2 m parte un modulo più avanti: il fondo resta allineato agli ottoni
    if (kDx < top) dx.forEach((it) => { if (it.p) it.v = FIATI_PERC_PROF - P / 2; });
    if (dx.length) ala(1, kDx, dx, backs.length ? FIATI_PERC_PROF : P, 20 * (top + 1));
    return { seats, ped };
  };
  const dentroPed = (s: Seduta) => { // regola C04: tutto l'ingombro ruotato del posto dentro la sua pedana
    const q = s.pe!, a = (s.rot || 0) * Math.PI / 180, c = Math.cos(a), si = Math.sin(a), bb = q.rot * Math.PI / 180, cb = Math.cos(bb), sb = Math.sin(bb);
    for (let i = 0; i < 4; i++) {
      const lx = (i & 1 ? 1 : -1) * s.w / 2, ly = (i & 2 ? 1 : -1) * s.d / 2, px = s.x + lx * c - ly * si, py = s.y + lx * si + ly * c, dx = px - q.x, dy = py - q.y;
      if (Math.abs(dx * cb + dy * sb) > q.w / 2 + 1 || Math.abs(-dx * sb + dy * cb) > q.d / 2 + 1) return false;
    }
    return true;
  };
  let D = calcola(FIATI_SP, 0), ok = false, spOk = FIATI_SP, exOk = 0; // si parte da 85 cm e dalle lunghezze minime; se si toccano si allarga il passo, se sporgono di lato si allunga la pedana (mai la profondità)
  for (let sp = FIATI_SP; sp <= FIATI_SP_MAX && !ok; sp += 5) {
    for (let ex = 0; ex <= 200; ex += 50) {
      D = calcola(sp, ex); spOk = sp; exOk = ex;
      if (strContaClash(D.seats.map((s) => ({ type: s.type, x: s.x, y: s.y, rot: s.rot, w: s.w, d: s.d })), 0) === 0 && D.seats.every(dentroPed)) { ok = true; break; }
    }
  }
  // le ali e le percussioni si allargano ai lati, dove gli archi arrivano più in fondo che davanti al centro: se un arco finisce su una pedana, tutto il blocco arretra a passi di 10 cm
  const liberaDagliArchi = (Q: typeof D) => Q.ped.every((q) => archi.every((a) => strContaClash([a, { type: "pedana", x: q.x, y: q.y, rot: q.rot, w: q.w, d: q.d }], -3, true) === 0));
  if (ok && !liberaDagliArchi(D)) {
    for (let ind = 10; ind <= 900; ind += 10) {
      const D2 = calcola(spOk, exOk, ind);
      if (liberaDagliArchi(D2) && D2.seats.every(dentroPed) && strContaClash(D2.seats.map((s) => ({ type: s.type, x: s.x, y: s.y, rot: s.rot, w: s.w, d: s.d })), 0) === 0) { D = D2; break; }
    }
  }
  // in uscita (e quindi nella channel list) per sezione e numero, non da sinistra a destra: prima parte prima della seconda
  const ordSez = (s: Seduta) => s.p ? ORCH_DEF.indexOf(s.p.g) : ORCH_DEF.length + ORCH_DEF.indexOf(s.b!);
  D.seats.sort((a, b) => (ordSez(a) - ordSez(b)) || ((a.p?.num ?? 0) - (b.p?.num ?? 0)));
  let fondo = 0;
  for (const q of D.ped) {
    const a = q.rot * Math.PI / 180; fondo = Math.min(fondo, q.y - (q.w * Math.abs(Math.sin(a)) + q.d * Math.abs(Math.cos(a))) / 2);
    if (!aTerra) out.push({ type: "pedana", x: q.x, y: q.y, w: q.w, d: q.d, h: q.h, rot: q.rot, label: "" });
  }
  for (const s of D.seats) {
    if (s.p) out.push({ type: s.type, x: s.x, y: s.y, rot: s.rot, w: s.w, d: s.d, label: nomeBase(s.type, s.p.g.nome) + (s.p.n > 1 ? " " + s.p.num : ""), _sez: s.p.g.id, _primo: s.p.num === 1 });
    else out.push({ type: s.type, x: s.x, y: s.y, rot: s.rot, label: nomeSpot(s.type, s.b!.nome), ...(s.b!.parts ? { parts: s.b!.parts } : {}), _sez: s.b!.id });
  }
  return { righe: L.length, bordoFondo: fondo, perc: true };
}
/** la celesta con due arpe va nel posto libero più vicino, mai più in fuori: copia di `postoLiberoVicino` dell'app (oggi il connettore non posa la celesta) */
function postoLiberoVicino(o: Out, out: Out[], rotTo: (x: number, y: number) => number): void {
  const libero = (q: Out, aria: number) => out.every((a) => strContaClash([q, a], -aria / 2, true) === 0);
  if (libero(o, 0)) return;
  let best: Out | null = null, bd = Infinity;
  for (let dx = 0; dx <= 400; dx += 10) {
    for (let dy = -400; dy <= 400; dy += 10) {
      const d = dx * dx + dy * dy;
      if (d >= bd || d > 160000) continue;
      const q: Out = { type: o.type, x: o.x + dx, y: o.y + dy, rot: rotTo(o.x + dx, o.y + dy) };
      if (libero(q, 10)) { best = q; bd = d; }
    }
  }
  if (best) { o.x = best.x; o.y = best.y; o.rot = best.rot; }
}
export function buildOrchestraOut(counts: Record<string, number>, opts: { fiatiATerra?: boolean } = {}): Out[] {
  const out: Out[] = [];
  const rad = (g: number) => g * Math.PI / 180;
  const rotTo = (x: number, y: number) => Math.atan2(x, -y) * 180 / Math.PI; // postazione rivolta al podio
  const stringOuter = layoutStringsKB(counts, out);
  for (const o of out) { o._sez = o.type === "vlnpost" ? (o.vsec === 2 ? "v2" : "v1") : o.type === "violapost" ? "vle" : o.type === "violoncello" ? "vc" : "cb"; }
  // legni e ottoni su pedane a GRADONI (decisione di Simone 25/12/2026): copia di `fiatiGradoni` dell'app
  const windBase = stringOuter + 40;
  const FG = fiatiGradoni(counts, windBase, opts.fiatiATerra === true, out);
  const backEdge = FG.bordoFondo;
  // percussioni: linea in fondo, centrata
  const backs = ORCH_DEF.filter((s) => s.back != null && (counts[s.id] || 0) > 0).sort((a, b) => (a.back ?? 0) - (b.back ?? 0));
  if (backs.length && !FG.perc) {
    let maxD = 0, totW = 0;
    for (const b of backs) { maxD = Math.max(maxD, tipoApp(b.type).d); totW += tipoApp(b.type).w; }
    totW += 70 * (backs.length - 1);
    const backY = (FG.righe ? backEdge : -windBase) - 32 - (maxD + 90) / 2;
    let cx = -totW / 2;
    out.push({ type: "pedana", x: 0, y: backY, w: Math.max(500, totW + 150), d: maxD + 90, h: 20, label: "" }); // riser percussioni
    for (const b of backs) {
      const w = tipoApp(b.type).w;
      out.push({ type: b.type, x: cx + w / 2, y: backY, rot: 0, label: nomeSpot(b.type, b.nome), ...(b.parts ? { parts: b.parts } : {}), _sez: b.id });
      cx += w + 70;
    }
  }
  // arpa / pianoforte / celesta a sinistra; fra due arpe l'ingombro vero più `spot.aria`, il passaggio per l'arpista (come l'app)
  for (const sec of ORCH_DEF) {
    const n = counts[sec.id] || 0;
    if (!n || !sec.spot) continue;
    const passo = sec.spot.aria != null ? tipoApp(sec.type).d + sec.spot.aria : 130;
    for (let i = 0; i < n; i++) {
      const r = windBase * sec.spot.f + i * passo, a = rad(sec.spot.a), x = r * Math.sin(a), y = -r * Math.cos(a);
      const o: Out = { type: sec.type, x, y, rot: rotTo(x, y), label: nomeSpot(sec.type, sec.nome) + (n > 1 ? " " + (i + 1) : ""), _sez: sec.id };
      if (sec.id === "cel" && (counts.arp || 0) > 1) postoLiberoVicino(o, out, rotTo);
      out.push(o);
    }
  }
  out.push({ type: "podio", x: 0, y: 0, rot: 0, label: "" });
  return out;
}

/** il quartetto d'archi di serie dell'app (`buildQuartettoOut`): tappeto, quattro postazioni a ventaglio, coppia stereo, podio */
export function buildQuartettoOut(): Out[] {
  return [
    { type: "tappeto", x: 0, y: -170, w: 420, d: 300, label: "" },
    { type: "vlnpost", x: -150, y: -180, rot: -25, label: "Violino I", _sez: "v1" },
    { type: "vlnpost", x: -50, y: -245, rot: -10, label: "Violino II", _sez: "v2" },
    { type: "violapost", x: 70, y: -245, rot: 10, label: "Viola", _sez: "vle" },
    { type: "violoncello", x: 170, y: -170, rot: 25, label: "Violoncello", _sez: "vc" },
    { type: "coppiast", x: 0, y: -60, rot: 0, label: "Coppia L/R" },
    { type: "podio", x: 0, y: 20, label: "Direttore" },
  ];
}

// ── orientamento: copia di `orientaRot`, `orientaBisettrice`, `orientaInsieme` (parte senza coro) ─────────────────────
function orientaRot(tipo: string, dx: number, dy: number): number {
  const f = ORIENTA_FRONTE[tipo];
  if (!f || (!dx && !dy)) return 0;
  let g = (Math.atan2(dy, dx) - Math.atan2(f[1], f[0])) * 180 / Math.PI;
  g = Math.round(g / 5) * 5; g = ((g % 360) + 540) % 360 - 180;
  for (const s of [0, 90, -90, 180, -180]) if (Math.abs(g - s) <= 8) g = s; // quasi dritto = dritto
  return g === -180 ? 180 : g;
}
function orientaBisettrice(px: number, py: number, punti: [number, number][]): [number, number] | null {
  const an = punti.map((q) => Math.atan2(q[1] - py, q[0] - px)).sort((a, b) => a - b);
  if (!an.length) return null;
  let gap = -1, gi = 0;
  for (let i = 0; i < an.length; i++) { const nx = (i + 1 < an.length) ? an[i + 1] : an[0] + 2 * Math.PI; if (nx - an[i] > gap) { gap = nx - an[i]; gi = i; } }
  const inizio = (gi + 1 < an.length) ? an[gi + 1] : an[0]; let fine = an[gi]; if (fine < inizio) fine += 2 * Math.PI;
  const m = (inizio + fine) / 2; return [Math.cos(m), Math.sin(m)];
}
/** direttore, podio e coppia stereo guardano l'insieme dei musicisti (regola di Simone: «il direttore guarda SEMPRE l'ensemble») */
export function orientaInsieme(out: Out[]): Out[] {
  const mus = out.filter((o) => CTRL[o.type]?.mus === 1 && o.type !== "direttore").map((o): [number, number] => [o.x, o.y]);
  for (const o of out) {
    if (o.type !== "direttore" && o.type !== "podio" && o.type !== "coppiast") continue;
    if (!mus.length) continue;
    const v = orientaBisettrice(o.x, o.y, mus);
    if (v) o.rot = orientaRot(o.type, v[0], v[1]);
  }
  return out;
}

// ── posa sul palco: copia di `measureOrchestraOut`, `frontPad`, `assessOut`, `placeOut` ─────────────────────────────────
export function misura(out: Out[]) {
  let minY = 0, maxY = 0, maxX = 0;
  for (const o of out) {
    const z = odim(o); let ex = z.w / 2, ey = z.d / 2;
    if (o.type === "pedana" && o.rot) { const a = o.rot * Math.PI / 180; ex = (z.w * Math.abs(Math.cos(a)) + z.d * Math.abs(Math.sin(a))) / 2; ey = (z.w * Math.abs(Math.sin(a)) + z.d * Math.abs(Math.cos(a))) / 2; } // le ali dei fiati sono pedane ruotate di 25°
    minY = Math.min(minY, o.y - ey - 20); maxY = Math.max(maxY, o.y + ey + 20); maxX = Math.max(maxX, Math.abs(o.x) + ex + 20);
  }
  return { minY, maxY, maxX };
}
/** spazio davanti al centro: 150 cm minimi per il podio e il direttore; SENZA podio (ensemble fino a 6 esecutori) bastano 60 cm, così un quartetto sta su un palco 6×4 (scostamento voluto dall'app) */
export const frontPad = (m: { maxY: number }, conPodio = true) => Math.max(conPodio ? 150 : 60, (m.maxY || 0) + 60);
const hoPodio = (out: Out[]) => out.some((o) => o.type === "podio") || out.length > 6; // senza podio i 60 cm valgono solo per gli ensemble fino a 6 esecutori; un'orchestra senza direttore tiene i 150 cm come l'app (25/12/2026: il palco usciva più piccolo di «adatta palco»)
/** il palco più piccolo che contiene l'organico (come «adatta palco» dell'app) */
export function palcoMinimo(out: Out[]): { w: number; d: number } {
  const m = misura(out), fp = frontPad(m, hoPodio(out));
  return { w: Math.max(800, Math.ceil((2 * m.maxX + 160) / 50) * 50), d: Math.max(600, Math.ceil((-m.minY + fp + 60) / 50) * 50) };
}
function troppoPiccolo(out: Out[], W: number, D: number): boolean {
  const m = misura(out), fp = frontPad(m, hoPodio(out)), C = { x: W / 2, y: D - fp };
  return C.y + m.minY < 0 || C.y + m.maxY > D || C.x - m.maxX < 0 || C.x + m.maxX > W;
}
/** sovrapposizioni vere fra gli elementi in primo piano (rettangoli ruotati, −1 cm di tolleranza per lato), come `assessOut` */
export function sovrapposizioni(out: Out[]): number { return strContaClash(out.filter((o) => (tipoApp(o.type).z ?? 2) > 1 && o.type !== "direttore"), 1); } // il direttore sta SUL podio: non è una sovrapposizione

export type Posato = { x: number; y: number; rot: number; o: Out };
/** dal riferimento del direttore alle coordinate del palco: centro in (W/2, D − fp), arrotondamenti di `placeOut` (rot a multipli di 5) */
export function posa(out: Out[], W: number, D: number): Posato[] {
  const fp = frontPad(misura(out), hoPodio(out)), C = { x: W / 2, y: D - fp };
  return out.map((o) => ({ x: Math.round(C.x + o.x), y: Math.round(C.y + o.y), rot: Math.round((o.rot || 0) / 5) * 5, o }));
}

// ── la richiesta e la risposta ──────────────────────────────────────────────────────────────────────────────────────────
export type Ascolti = "nessuno" | "mixer_per_postazione";
export type Microfoni = "nessuno" | "dpa_concertino" | "uno_per_esecutore";
export type RichiestaCompositore = {
  tipo?: unknown; palco?: { w?: unknown; d?: unknown } | null; preset?: unknown;
  organico?: {
    archi?: Partial<Record<"v1" | "v2" | "vle" | "vc" | "cb", unknown>> | null; legni?: Partial<Record<"fl" | "ob" | "cl" | "fg", unknown>> | null;
    ottoni?: Partial<Record<"cor" | "tr" | "tbn" | "tba", unknown>> | null;
    percussioni?: Partial<Record<"timpani" | "gran_cassa" | "piatti" | "rullante" | "campane" | "tam_tam", unknown>> | null;
    arpa?: unknown; pianoforte?: unknown; direttore?: unknown;
  } | null;
  risposte?: { ascolti?: unknown; microfoni?: unknown; pedane?: unknown; palco?: unknown } | null;
  titolo?: unknown;
};
export type Domanda = { id: string; bloccante: boolean; domanda: string; consiglio: string; opzioni: string[] };
export type EsitoCompositore =
  | {
    ok: true; provvisoria: boolean; tipo: string; elementi: ElementoIn[]; palco_usato: { w: number; d: number }; conti: Record<string, number>;
    assunzioni: { id: string; testo: string }[]; domande: Domanda[]; avvisi: string[];
    controllo: { voto: string; errori: number; avvisi: number; note: number; dettaglio_errori: { id: string; cosa: string }[] }; prossimo_passo: string;
  }
  | { ok: false; errore: string; dettagli: string[] };

const TIPI_COMPOSIZIONE = ["quartetto_archi", "archi", "orchestra"] as const;
const SEZIONI_ARCHI = ["v1", "v2", "vle", "vc", "cb"] as const;
const MAP_ORG = {
  archi: { v1: "v1", v2: "v2", vle: "vle", vc: "vc", cb: "cb" }, legni: { fl: "fl", ob: "ob", cl: "cl", fg: "fg" },
  ottoni: { cor: "cor", tr: "tr", tbn: "tbn", tba: "tba" },
  percussioni: { timpani: "tim", gran_cassa: "gc", piatti: "pia", rullante: "rul", campane: "cmp", tam_tam: "tam" },
} as const;
const MAX_SEZIONE = 40;
const NOMI_SEZIONE: Record<string, string> = { v1: "Violini I", v2: "Violini II", vle: "Viole", vc: "Violoncelli", cb: "Contrabbassi", fl: "Flauti", ob: "Oboi", cl: "Clarinetti", fg: "Fagotti", cor: "Corni", tr: "Trombe", tbn: "Tromboni", tba: "Tuba" };

const intero = (v: unknown, max = MAX_SEZIONE): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max ? v : null);
const cm = (v: number) => Math.round(v);

/** mixer personale accanto alla postazione: sul bordo davanti del suo ingombro, dalla parte in cui il musicista guarda */
function mixerAccanto(p: { x: number; y: number; rot: number }, d: number, etichetta: string): ElementoIn {
  const r = p.rot * Math.PI / 180, off = d / 2 - 12;
  return { tipo: "hearback", x: cm(p.x - Math.sin(r) * off), y: cm(p.y + Math.cos(r) * off), rot: 0, etichetta };
}

/** Compone una formazione di archi o d'orchestra. Mai eccezioni: risposta `ok:false` con i dettagli, oppure gli elementi pronti per `controlla_disposizione` e `crea_progetto`. */
export function componiFormazione(rich: RichiestaCompositore): EsitoCompositore {
  const dettagli: string[] = [];
  const tipo = typeof rich?.tipo === "string" && (TIPI_COMPOSIZIONE as readonly string[]).includes(rich.tipo) ? rich.tipo as typeof TIPI_COMPOSIZIONE[number] : null;
  if (!tipo) dettagli.push(`tipo: one of ${TIPI_COMPOSIZIONE.join(", ")}`);
  let W: number = LIMITI.palcoDefault.w, D: number = LIMITI.palcoDefault.d;
  if (rich?.palco != null) {
    const p = rich.palco, w = typeof p === "object" && typeof p.w === "number" ? p.w : null, d = typeof p === "object" && typeof p.d === "number" ? p.d : null;
    if (w === null || d === null || w < LIMITI.palcoMin || w > LIMITI.palcoMax || d < LIMITI.palcoMin || d > LIMITI.palcoMax) dettagli.push(`palco: w and d, numbers in cm between ${LIMITI.palcoMin} and ${LIMITI.palcoMax}`);
    else { W = Math.round(w); D = Math.round(d); }
  }
  const presetId = rich?.preset == null ? null : String(rich.preset);
  if (presetId !== null && !PRESET[presetId]) dettagli.push(`preset: one of ${PRESET_ID.join(", ")}`);
  const ris = rich?.risposte ?? {};
  const ascolti = ris.ascolti == null ? null : (["nessuno", "mixer_per_postazione"] as string[]).includes(String(ris.ascolti)) ? String(ris.ascolti) as Ascolti : (dettagli.push("risposte.ascolti: nessuno or mixer_per_postazione"), null);
  const microfoni = ris.microfoni == null ? null : (["nessuno", "dpa_concertino", "uno_per_esecutore"] as string[]).includes(String(ris.microfoni)) ? String(ris.microfoni) as Microfoni : (dettagli.push("risposte.microfoni: nessuno, dpa_concertino or uno_per_esecutore"), null);
  const palcoOk = ris.palco == null ? null : ris.palco === "adatta" ? true : (dettagli.push("risposte.palco: adatta (accept the enlarged stage)"), null);
  const pedane = ris.pedane == null ? null : (["nessuna", "auto"] as string[]).includes(String(ris.pedane)) ? String(ris.pedane) : (dettagli.push("risposte.pedane: nessuna or auto"), null);

  // conti per sezione: il preset (se c'è) e sopra i numeri dati
  const org = rich?.organico ?? {};
  const dati: Record<string, number> = {};
  for (const gruppo of ["archi", "legni", "ottoni", "percussioni"] as const) {
    const g = (org as Record<string, unknown>)[gruppo];
    if (g == null) continue;
    if (typeof g !== "object" || Array.isArray(g)) { dettagli.push(`organico.${gruppo}: an object`); continue; }
    for (const [k, v] of Object.entries(g as Record<string, unknown>)) {
      const id = (MAP_ORG[gruppo] as Record<string, string>)[k];
      if (!id) { dettagli.push(`organico.${gruppo}.${k}: unknown (valid: ${Object.keys(MAP_ORG[gruppo]).join(", ")})`); continue; }
      const n = intero(v, gruppo === "percussioni" ? 3 : MAX_SEZIONE);
      if (n === null) dettagli.push(`organico.${gruppo}.${k}: an integer from 0 to ${gruppo === "percussioni" ? 3 : MAX_SEZIONE}`); else dati[id] = n;
    }
  }
  if (org.arpa != null) { const n = intero(org.arpa, 2); if (n === null) dettagli.push("organico.arpa: 0, 1 or 2"); else dati.arp = n; }
  if (org.pianoforte != null) { if (org.pianoforte === "coda") dati.pf = 1; else if (org.pianoforte === "nessuno") dati.pf = 0; else dettagli.push("organico.pianoforte: coda or nessuno (only the grand piano is placed in orchestra layouts)"); }
  if (org.direttore != null && typeof org.direttore !== "boolean") dettagli.push("organico.direttore: true or false");
  if (dettagli.length || !tipo) return { ok: false, errore: "richiesta_non_valida", dettagli: dettagli.slice(0, 12) };

  const assunzioni: { id: string; testo: string }[] = [];
  const domande: Domanda[] = [];
  const avvisi: string[] = [];
  const haOrganico = Object.keys(dati).length > 0 || presetId !== null;
  let counts: Record<string, number>;
  if (tipo === "quartetto_archi") {
    counts = { v1: 1, v2: 1, vle: 1, vc: 1 };
    if (haOrganico && (dati.v1 !== 1 || dati.v2 !== 1 || dati.vle !== 1 || dati.vc !== 1) && Object.keys(dati).some((k) => (SEZIONI_ARCHI as readonly string[]).includes(k))) {
      avvisi.push("quartetto_archi is always 1 + 1 + 1 + 1 (two violins, viola, cello): the counts given were ignored. Use tipo \"archi\" for other string groups.");
    }
  } else {
    const base = presetId ? { ...PRESET[presetId] } : (haOrganico ? Object.fromEntries(SEZIONI_ID.map((i) => [i, 0])) : { ...PRESET[tipo === "archi" ? "archi_7_6_4_4_2" : "ridotta"] });
    counts = { ...base, ...dati };
    if (tipo === "archi") {
      const fuori = SEZIONI_ID.filter((i) => !(SEZIONI_ARCHI as readonly string[]).includes(i) && (counts[i] || 0) > 0);
      if (fuori.length) { avvisi.push(`tipo "archi" places only strings: ${fuori.join(", ")} ignored (use tipo "orchestra" for winds, percussion, harp and piano).`); for (const i of fuori) counts[i] = 0; }
    }
    if (!SEZIONI_ARCHI.some((s) => (counts[s] || 0) > 0) && !SEZIONI_ID.some((s) => (counts[s] || 0) > 0)) return { ok: false, errore: "richiesta_non_valida", dettagli: ["organico: at least one player is needed"] };
    if (!haOrganico) {
      domande.push({
        id: "organico", bloccante: true, domanda: tipo === "archi" ? "How many players in each string section (violins I, violins II, violas, cellos, double basses)?" : "Which players are in the orchestra (strings by section, winds, brass, percussion, harp, piano)?",
        consiglio: tipo === "archi" ? "Ask for the size of the group or a preset (for example 7-6-4-4-2); do not guess." : "Ask for the line-up sheet of the concert; a preset is only a starting point.", opzioni: PRESET_ID,
      });
      assunzioni.push({ id: "organico_provvisorio", testo: `No line-up given: placed the preset "${tipo === "archi" ? "archi_7_6_4_4_2" : "ridotta"}" as a draft.` });
    }
  }

  const nEsecutori = Object.values(counts).reduce((a, b) => a + (b || 0), 0);
  const direttore = typeof org.direttore === "boolean" ? org.direttore : (tipo !== "quartetto_archi" && nEsecutori > 6);
  if (org.direttore == null && direttore) assunzioni.push({ id: "direttore", testo: "A conductor on a podium at the centre, facing the ensemble (the conductor's music stand is counted apart from the players' stands)." });
  if (org.direttore == null && !direttore) assunzioni.push({ id: "senza_direttore", testo: "No conductor and no podium: an ensemble of 6 players or fewer plays without one. Pass organico.direttore true to add a conductor on a podium." });

  // ascolti: la KB chiede SEMPRE come ascoltano (monitoraggio.chiedere-sempre)
  if (ascolti === null) {
    domande.push({
      id: "ascolti", bloccante: true, domanda: "How do the players listen on stage: nothing, or one personal mixer for each stand?",
      consiglio: "Ask the audio service. For a full orchestra with headphones the rule is one personal mixer per stand (strings), one per winds/brass section, one for percussion, one for the harp and one for the conductor.", opzioni: ["nessuno", "mixer_per_postazione"],
    });
    assunzioni.push({ id: "ascolti_provvisorio", testo: "Monitors: none placed (draft) until the question about listening is answered." });
  }
  const mic: Microfoni = microfoni ?? (tipo === "quartetto_archi" ? "uno_per_esecutore" : "dpa_concertino");
  if (microfoni === null) {
    assunzioni.push({
      id: "microfoni", testo: tipo === "quartetto_archi"
        ? "Microphones: one clip-on DPA 4099 for each player (a quartet has no sections to cover with area microphones)."
        : "Microphones: a clip-on DPA 4099 on the first stand of each string section (the concertino; a double stand takes two DPA channels, as in the app) and ONE area microphone zone per section for the other stands.",
    });
  }
  const conPedane = pedane !== "nessuna";
  const haFiati = ["fl", "ob", "cl", "fg", "cor", "tr", "tbn", "tba"].some((k) => counts[k]);
  if (pedane === null && tipo === "orchestra" && !haFiati && (counts.tim || counts.gc || counts.pia || counts.rul || counts.cmp || counts.tam)) assunzioni.push({ id: "pedane", testo: "One low riser (20 cm) under the percussion line, as in the app's orchestra layout." });

  // ── composizione nel riferimento del direttore ──
  let out: Out[];
  if (tipo === "quartetto_archi") {
    out = buildQuartettoOut();
    if (!direttore) out = out.filter((o) => o.type !== "podio");

  } else {
    out = buildOrchestraOut(counts, { fiatiATerra: !conPedane });
    if (direttore) {
      const podio = out.find((o) => o.type === "podio");
      if (podio) podio.label = "Direttore";
      out.push({ type: "direttore", x: 0, y: 0, rot: 0, label: "" }); // rivolto all'insieme: lo gira `orientaInsieme`
    } else out = out.filter((o) => o.type !== "podio");
    orientaInsieme(out);
    if (!conPedane) out = out.filter((o) => o.type !== "pedana");
  }

  // ── palco: mai più piccolo dell'organico ──
  let palcoUsato = { w: W, d: D };
  if (troppoPiccolo(out, W, D)) {
    const min = palcoMinimo(out);
    palcoUsato = { w: Math.max(W, min.w), d: Math.max(D, min.d) };
    if (palcoUsato.w > LIMITI.palcoMax || palcoUsato.d > LIMITI.palcoMax) return { ok: false, errore: "organico_troppo_grande", dettagli: [`this line-up needs a stage of at least ${palcoUsato.w}×${palcoUsato.d} cm, more than the ${LIMITI.palcoMax} cm limit: reduce the number of players (the stage was ${W}×${D} cm)`] };
    avvisi.push(`The stage ${W}×${D} cm is too small for this line-up: enlarged to ${palcoUsato.w}×${palcoUsato.d} cm (smallest that contains it).`);
    if (!palcoOk) {
      domande.push({
        id: "palco", bloccante: true, domanda: `The stage ${W}×${D} cm is too small for this line-up. Use the smallest stage that contains it (${palcoUsato.w}×${palcoUsato.d} cm), or fewer players?`,
        consiglio: `Ask the user for the real stage size: if it is really ${W}×${D} cm the line-up does not fit and must be reduced; if it is bigger, give the right size. Never create the project on a different stage without the user's agreement.`, opzioni: ["adatta", "ridurre l'organico", "palco più grande"],
      });
    }
  }
  const sov = sovrapposizioni(out);
  if (sov > 0) avvisi.push(`${sov} overlap(s) between players at this size: check the result with controlla_disposizione.`);
  const posati = posa(out, palcoUsato.w, palcoUsato.d);

  // ── elementi nel formato di crea_progetto / controlla_disposizione ──
  const elementi: ElementoIn[] = [];
  const indiceDi = new Map<Out, number>();
  const sezioneDi = new Map<string, number[]>(); // sezione → indici delle postazioni nell'elenco
  const primiSezione = new Set<string>();
  for (const p of posati) {
    const o = p.o, e: ElementoIn & Record<string, unknown> = { tipo: o.type, x: p.x, y: p.y, rot: p.rot, etichetta: o.label ?? "" };
    if (o.leggio) e.leggio = true;
    if (o.doppia) { e.doppia = true; if (o.sep != null) e.sep = o.sep; }
    if (o.vsec) e.vsec = o.vsec;
    if (o.type === "pedana" || o.type === "tappeto") { e.w = o.w; e.d = o.d; if (o.h != null) e.h = o.h; }
    if (FIATI_COMPATTO[o.type] && o.w === FIATI_COMPATTO[o.type][0] && o.d === FIATI_COMPATTO[o.type][1]) { e.w = o.w; e.d = o.d; } // fiato compatto: il documento lo riconosce da queste misure
    if (o.parts) e.parti = o.parts;
    indiceDi.set(o, elementi.length);
    if (o._sez && (SEZIONI_ARCHI as readonly string[]).includes(o._sez)) {
      const lista = sezioneDi.get(o._sez) ?? []; lista.push(elementi.length); sezioneDi.set(o._sez, lista);
      if (!primiSezione.has(o._sez)) { primiSezione.add(o._sez); }
    }
    elementi.push(e);
  }
  // concertino DPA: la prima postazione di ogni sezione tiene il suo microfono, le altre entrano nella zona panoramica della sezione
  if (mic === "dpa_concertino") {
    const zone: ElementoIn[] = [];
    for (const s of SEZIONI_ARCHI) {
      const idx = sezioneDi.get(s);
      if (!idx?.length) continue;
      idx.forEach((i, k) => { (elementi[i] as Record<string, unknown>).ownMic = k === 0; });
      if (idx.length >= 2) zone.push({ tipo: "miczone", intorno: idx, etichetta: `${NOMI_SEZIONE[s]} - zona microfono` });
    }
    elementi.push(...zone);
  } else if (mic === "uno_per_esecutore") {   // C6: vale anche per il quartetto (prima l'assunzione lo prometteva ma nessuna postazione aveva il microfono)
    for (const s of SEZIONI_ARCHI) for (const i of sezioneDi.get(s) ?? []) (elementi[i] as Record<string, unknown>).ownMic = true;
  }
  // un personal mixer per postazione (monitoraggio.orchestra.mixer-per-postazione)
  let mixerini = 0;
  if (ascolti === "mixer_per_postazione") {
    const mix: ElementoIn[] = [];
    const aggiungi = (p: { x: number; y: number; rot: number }, d: number, nome: string) => { mix.push(mixerAccanto(p, d, "PM " + nome)); mixerini++; };
    const lungo = (o: Out) => odim(o).d;
    const gruppi = new Map<string, Posato[]>();
    for (const p of posati) {
      const s = p.o._sez; if (!s || p.o.type === "podio") continue;
      if (tipo === "quartetto_archi" || (SEZIONI_ARCHI as readonly string[]).includes(s)) { aggiungi(p, lungo(p.o), p.o.label ?? NOMI_SEZIONE[s] ?? s); continue; } // archi: uno per leggio
      let chiave = s;
      if (s === "cor") { const num = parseInt((p.o.label ?? "").replace(/\D+/g, ""), 10) || 1; chiave = "cor" + Math.floor((num - 1) / 2); } // corni 1-2, 3-4…
      if (["tim", "gc", "pia", "rul", "cmp", "tam"].includes(s)) chiave = "perc";
      const g = gruppi.get(chiave) ?? []; g.push(p); gruppi.set(chiave, g);
    }
    for (const [chiave, g] of gruppi) {
      const p0 = g[0];
      const numeri = g.map((q) => parseInt((q.o.label ?? "").replace(/\D+/g, ""), 10) || 1).sort((a, b) => a - b);
      const nome = chiave === "perc" ? "Percussioni" : chiave.startsWith("cor") ? (numeri.length > 1 ? `Corni ${numeri[0]}-${numeri[numeri.length - 1]}` : `Corno ${numeri[0]}`) : (NOMI_SEZIONE[chiave] ?? p0.o.label ?? chiave);
      aggiungi(p0, lungo(p0.o), nome);
    }
    const dir = posati.find((p) => p.o.type === "direttore");
    if (dir) { mix.push({ tipo: "hearback", x: dir.x + 62, y: dir.y, rot: 0, etichetta: "PM Direttore" }); mixerini++; }
    elementi.push(...mix);
    if ((counts.tba || 0) > 0) assunzioni.push({ id: "mixer_tuba", testo: "The tuba has its own personal mixer (the rule lists trumpets, trombones, bass trombone and horns; a tuba is treated like a section)." });
  }

  // ── controllo e conti: la stessa strada di crea_progetto ──
  const c = costruisciDocumento({ titolo: "Composizione", palco: palcoUsato, elementi });
  if (!c.ok) return { ok: false, errore: "composizione_non_valida", dettagli: c.dettagli };
  const st = c.documento.variants[0].state as { stage: { w: number; d: number }; items: Record<string, unknown>[] };
  let ctrl: Controllo;
  try { ctrl = controlla({ palco: { w: st.stage.w, d: st.stage.d }, items: st.items, modo: "nuovo" }); } catch { return { ok: false, errore: "controllo_non_riuscito", dettagli: ["the composed layout could not be checked"] }; }
  const conti: Record<string, number> = { ...(ctrl.conti ?? {}) };
  if (mixerini) conti.mixerini = mixerini;
  const canaliDpa = elementi.reduce((n, e) => n + ((e as Record<string, unknown>).ownMic === true ? (e.doppia ? 2 : 1) : 0), 0), zoneMic = elementi.filter((e) => e.tipo === "miczone").length;
  // C6: `conti.microfoni` è quello del CONTROLLO (una sola definizione: microfoni veri + zone + microfoni propri); `dpa` e `zone_mic` ne sono il dettaglio
  if (canaliDpa || zoneMic) { conti.dpa = canaliDpa; conti.zone_mic = zoneMic; }
  // regole approvate della KB che il compositore non applica da solo: dette, mai taciute
  const haArchi = SEZIONI_ARCHI.some((x) => (counts[x] || 0) > 0);
  if (tipo !== "quartetto_archi" && haArchi) {
    domande.push({ id: "leggii_doppi", bloccante: false, domanda: "Single or double music stands for the strings, and a microphone per player or per stand?", consiglio: "Ask the user (rule musicisti.archi.leggii-doppi-chiedere). Without an answer: double stands, the last one single in odd sections, written as an assumption.", opzioni: ["doppi", "singoli"] });
    assunzioni.push({ id: "leggii_doppi", testo: "Double stands (two players each), the last stand single in sections with an odd count; not yet confirmed by the user." });
  }
  if (haArchi && elementi.some((e) => e.doppia) && mic === "uno_per_esecutore") avvisi.push("Double stands carry ONE label per stand (for example \"Violino I 1-2\"); the approved rule wants one label per player when each player has a microphone, but the second label is not supported yet: rename the channels by hand.");
  if (tipo === "orchestra" && direttore) domande.push({ id: "microfoni_direttore", bloccante: false, domanda: "Is the concert amplified (then the conductor needs a speech microphone and there must be a talkback microphone for the service)?", consiglio: "Rule audio.direttore-servizi.microfono-sempre: both are always planned in amplified concerts, drawn on the stage plot; not placed here. Not needed for an acoustic concert.", opzioni: ["amplificato", "acustico"] });
  if (tipo === "orchestra" && SEZIONI_ID.some((x) => !(SEZIONI_ARCHI as readonly string[]).includes(x) && ["fl", "ob", "cl", "fg", "cor", "tr", "tbn", "tba"].includes(x) && (counts[x] || 0) > 0)) {
    assunzioni.push(conPedane
      ? { id: "fiati_su_pedane", testo: "Classic layout seen from the audience, on straight tiered risers built from 2×1 m modules (musicisti.fiati.riser-gradoni, schema-con-pedane): the central levels are 1 m deep at h20, h40 and h60 behind the strings, with about 85 cm between players. Row 1 flutes on the left and oboes on the right, first parts at the centre; row 2 clarinets behind the flutes and bassoons behind the oboes; row 3 trumpets and trombones. The horns sit on a left wing turned 25°, the first half in front and each horn k in front of horn k+half; the tuba stays in the brass row when it fits, otherwise it goes on the right wing with the percussion, which is 2 m deep. A section is never split between two rows (the horns are the only exception). Wind players are drawn with a compact footprint (music stand moved closer) and turn towards the podium only as far as a 1 m level allows; trombone slides stick out about 10 cm beyond that footprint. The risers are pedana elements; the strings stay on the floor." }
      : { id: "fiati_a_terra", testo: "Winds and brass are placed on the floor in the same rows (no risers), because risposte.pedane is nessuna: the venue has no risers." });
    if (conPedane) domande.push({ id: "pedane_fiati", bloccante: false, domanda: "Does the venue have risers for the winds and brass (tiers of 40-60 cm)?", consiglio: "Ask the user or the venue. If the stage has no risers, call again with risposte.pedane = nessuna: the winds and brass then stand on the floor in the same rows.", opzioni: ["si", "no"] });
  }
  const provvisoria = domande.some((d) => d.bloccante);
  for (const a of c.avvisi) avvisi.push(a);
  return {
    ok: true, provvisoria, tipo, elementi, palco_usato: palcoUsato, conti, assunzioni, domande, avvisi,
    controllo: { voto: ctrl.voto, errori: ctrl.errori.length, avvisi: ctrl.avvisi.length, note: ctrl.note.length, dettaglio_errori: ctrl.errori.slice(0, 8).map((e) => ({ id: e.id, cosa: e.cosa })) },
    prossimo_passo: domande.some((d) => d.bloccante && d.id === "palco")
      ? `The requested stage is too small: ask the user whether to use the enlarged ${palcoUsato.w}×${palcoUsato.d} cm stage or a smaller line-up, then call componi_formazione again with risposte.palco "adatta" (or fewer players). Do NOT create the project on this stage without the user's agreement. Also answer any other blocking question in \`domande\`.`
      : provvisoria
      ? "This is a DRAFT: ask the user the blocking questions in `domande` ONE AT A TIME, each with its advice, then call componi_formazione again with `risposte` (and the line-up). Do not create the project from a draft unless the user asks."
      : "Pass `elementi` and `palco_usato` to controlla_disposizione (it should be clean) and then to crea_progetto with the same title the user gave. Do not move elements by hand without checking again.",
  };
}
