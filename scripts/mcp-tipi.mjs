/* Catalogo dei tipi che il server MCP (supabase/functions/mcp) sa mettere sul palco: `supabase/functions/_shared/mcp-tipi.json`.
   GENERATO da `node build.mjs` guardando i motori veri dell'app (lo stesso app.js del deploy, caricato nel sandbox dei test):
   se un tipo cambia nome o misure, il catalogo cambia con lui, e `node build.mjs --check` fallisce finché non lo si rigenera
   (stessa idea del controllo F-17 dell'assistente). Nella v1 entrano solo i tipi SEMPLICI: persone, strumenti, aste, monitor,
   pedane, sedie, leggii. Restano fuori i tipi composti (COMP: batteria, timpani…), le postazioni doppie, le zone microfono,
   i DI (misure calcolate), le forme libere e ogni poligono. L'ultima parola sul formato spetta ai motori veri:
   `test/engines.test.mjs` passa ogni tipo del catalogo da `prepareDoc` e `normalizeState`. */
import { loadApp, root } from "../test/sandbox.mjs";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { join } from "node:path";

export const FILE_TIPI_MCP = "supabase/functions/_shared/mcp-tipi.json";
const CATEGORIE = ["Persone e voci", "Orchestra", "Band e backline", "Batteria e percussioni", "Microfoni e DI", "Monitor da palco"];
/* dal gruppo «Palco e strutture» solo ciò che serve a un quartetto o a una band: pedane, sedie, leggii, podio, tavolo, tappeto */
const PALCO = ["pedana", "pedanacoro", "sedia", "sediaorch", "sediabianca", "sgabello", "poltrona", "leggio", "leggiotablet", "sedialeggio", "podio", "tavolo", "tappeto"];
/* la cassa di sala su stativo (28/12/2026, richiesta vera del 27/12: «due casse per la sala»). Il resto di «PA e diffusione» resta in sola lettura */
const SALA = ["topattivo"];
/* fuori anche se nelle categorie sopra: zona microfono (poligono), DI box (ingombro calcolato dal motore) */
const ESCLUSI = ["miczone", "dimono", "distereo"];

/* ── Lotto L4d1 (21/12/2026): i tipi COMPOSTI e quelli con misure che dipendono dalle opzioni ──────────────────────────────
   Entrano UNO PER VOLTA, ognuno provato dai motori veri (engines.test.mjs). Le misure NON si indovinano: per ogni tipo si
   chiedono ai motori (`sanitizeItems` → `recalcItemDims`, la stessa strada di quando l'app apre un documento) per ogni
   combinazione delle opzioni che le cambiano; il costruttore (Deno, senza app) le legge dalla tabella `misure`.
   Le icone sono CARICATE (icons.js): nell'app vera i tipi illustrati (arpa, pianoforti, chitarristi) prendono l'ingombro
   dell'illustrazione appena arriva icons.js, e un documento scritto con le misure «nude» del tipo verrebbe ridimensionato
   all'apertura (sandbox senza icone: misure 0×0, per questo restavano fuori dalla v1). */
const COMPOSTI = ["batteria", "timpani", "percussioni", "cajonpost"];
const ILLUSTRATI = ["arpa", "grancoda", "mezzacoda", "pianoverticale", "stagepiano", "tastiera", "gtstand", "gtacustica", "bassstand"];
/* `testo` (Testo libero) e `podiosp` NON entrano: nell'app hanno `catalog:false` (il testo libero si crea come Forma «Solo testo»,
   `addItem("forma",{shape:"testo",w:200,d:70})`; il tipo `testo` resta solo per i progetti salvati). Il testo libero dell'agente passa da `forma`
   con `forma:"testo"` (rilettura PR #352, C2). */
const FORME_MISURE = { testo: [200, 70] };   /* misure con cui l'app crea la forma «Solo testo» (index.template.html, nuovoTestoLibero) */
const SEMPLICI_EXTRA = ["schermo", "proiettore", "stagebox", "forma", "scala", "uscemerg", "musContrabbasso"];
const SPECIALI = ["miczone", "dimono"];
export const TIPI_L4D1 = [...COMPOSTI, ...ILLUSTRATI, ...SEMPLICI_EXTRA, ...SPECIALI];
/* avvertenze per tipo: finiscono in `tipi_elemento` (l'agente le legge prima di creare) */
const AVVERTENZE = {
  topattivo: "Cassa di sala su stativo (PA): a rot 0 il fronte guarda il pubblico. Di solito ai due lati, vicino al bordo del pubblico, davanti alle voci. Le spie dei musicisti sono `wedge`.",
  batteria: "Ingombro dato dai pezzi montati (`parti`: toms, floor, floor2, hihat, crash, ride, kick2…): di serie 147×142 cm, con doppia cassa 243×185. Sta di serie senza pedana: se serve, metti sotto una pedana.",
  timpani: "Ingombro dato da `parti.count` (1-5) e `parti.layout` (arco/linea): di serie 2 timpani 172×126 cm. Il timpanista (`parti.mus`) e lo sgabello (`parti.stool`) sono già nell'ingombro.",
  percussioni: "Set componibile (congas, bongos, chimes, campanaccio, piatto, tavolo): l'ingombro dipende dai pezzi (`parti`).",
  cajonpost: "Cajon con percussionista: `parti.mus` aggiunge la figura (65×127 cm invece di 50×85).",
  arpa: "Arpa da concerto con arpista: 162×171 cm (ingombro dell'illustrazione), col suo leggio. Va a SINISTRA del palco, di norma, vicino ai violini primi.",
  grancoda: "Pianoforte a coda con pianista e panchetta: 135×238 cm. Il coperchio si apre verso destra: lascia spazio.",
  mezzacoda: "Pianoforte mezza coda con pianista: 148×201 cm.",
  pianoverticale: "Pianoforte verticale con pianista: 152×64 cm, di norma con la tastiera verso il pubblico.",
  stagepiano: "Stage piano con tastierista e panchetta: 132×117 cm; porta con sé la sua DI box (opzione `di`, di serie sì: occupa un elemento in più).",
  tastiera: "Tastiera su stand, strumento solo: 120×36 cm; porta con sé la sua DI box (opzione `di`).",
  gtstand: "Chitarrista elettrico (figura + chitarra): 88×87 cm; con `ampli` la larghezza arriva almeno a 80 cm, con `pedaliera` la profondità cresce.",
  gtacustica: "Chitarrista acustico: 86×88 cm; di serie in DI (la DI box è un elemento in più, opzione `di`).",
  bassstand: "Bassista (figura + basso): 110×90 cm; di serie in DI (opzione `di`).",
  schermo: "Schermo / LED wall: 400×30 cm di serie, ridimensionabile. Non è una pedana.",
  proiettore: "Proiettore: 48×38 cm.",
  stagebox: "Stagebox (cassetta di ingresso): piccola, 33×17 cm.",
  forma: "Forma libera (di serie rettangolo 200×140 cm), ridimensionabile: aree, passaggi e testo libero. `forma` sceglie la figura (rect, circle, tri, rhombus, arrow, line) o \"testo\" = «Solo testo»: 200×70 cm, l'etichetta è il testo.",
  scala: "Scala di accesso: 80×60 cm; la lunghezza vera dipende dai gradini (si cambia dall'editor).",
  uscemerg: "Uscita di emergenza: 40×40 cm. Va sul bordo del palco.",
  musContrabbasso: "Contrabbassista con strumento (illustrazione): 70×107 cm.",
  miczone: "Zona microfonica (microfono panoramico): non ha misure di serie. Si dà `intorno` (indici degli elementi coperti, contati da 0 nell'elenco `elementi`: la zona è l'involucro convesso con +25 cm) oppure `punti` (almeno 3 punti [x, y] in cm, dentro il palco). Il colore lo sceglie l'app.",
  dimono: "DI box: 13×10 cm (mono), 19×13 (stereo), 48×24 (multi). Le DI degli strumenti si ottengono con l'opzione `di` dello strumento: qui solo se serve una DI a sé.",
};
const FLAG_PROVA = ["sedia", "leggio", "ampli", "pedaliera", "panca"];

/* misure dopo che i motori hanno rielaborato l'elemento: la STRADA DI APERTURA vera dell'app (`prepareDoc` → `normalizeState`, con le icone
   caricate), non `sanitizeItems` da solo: l'editor apre il documento da lì, e le due strade non sempre coincidono (la pedaliera dei
   chitarristi: sanitizeItems 150 cm, apertura 87 cm — rilettura PR #352, C1). */
function misureMotori(c, k, base) {
  const el = { id: "p1", type: k, x: 500, y: 500, rot: 0, w: base.w, d: base.d, label: "p", ...base };
  const apri = (item) => {
    const doc = { _doc: 1, _v: c.SCHEMA_VERSION, active: "V1", variants: [{ id: "V1", name: "S", state: { _v: c.SCHEMA_VERSION, titolo: "", luogo: "", stage: { w: 3000, d: 3000, blocks: [{ x: 0, y: 0, w: 3000, d: 3000 }] }, items: [item], inputs: [], outputs: [] } }] };
    return c.prepareDoc(JSON.parse(JSON.stringify(doc))).variants[0].state.items.find((i) => i.type === k);
  };
  if (!c.COMP[k]) { const o = apri(el); return o ? [o.w, o.d] : null; }
  /* tipi a PARTI: l'apertura TIENE le misure scritte nel documento (non le ricalcola), le ricalcola sanitizeItems (cambio di parti nell'editor);
     la tabella viene da lì e qui si controlla che l'apertura la lasci com'è */
  const o = c.sanitizeItems([el])[0];
  if (!o) return null;
  const a = apri({ ...el, w: o.w, d: o.d });
  if (!a || a.w !== o.w || a.d !== o.d) throw new Error(k + ": l'apertura cambia le misure dei motori");
  return [o.w, o.d];
}
function combinazioni(chiavi) {
  let out = [[]];
  for (const _ of chiavi) out = out.flatMap((c) => [[...c, false], [...c, true]]);
  return out;
}

/* MCP P3 (25/12/2026): la figura IN PIEDI (it.posa="piedi": POSA_PIEDI, o il tastierista dietro lo strumento di TAST_FIG). Le misure sono quelle
   del motore dell'app con la posa accesa, per ogni combinazione delle opzioni che le cambiano; `gira` = la tastiera semplice, che l'editor ruota di 180°. */
function misureInPiedi(c, k, serie, opzioni) {
  if (!(c.POSA_PIEDI[k] || c.TAST_FIG[k]) || serie.look === "schematico") return null;
  const tenuto = c.sanitizeItems([{ id: "p1", type: k, x: 500, y: 500, rot: 0, label: "p", ...serie, posa: "piedi" }])[0];
  if (!tenuto || tenuto.posa !== "piedi") throw new Error(k + ": l'app scarta la posa in piedi");
  /* come il pulsante «In piedi» dell'editor (recalcItemDims), poi l'apertura vera: per le postazioni l'apertura TIENE le misure scritte (vanno scritte
     quelle della figura), per le chitarre le ricalcola (vale il suo risultato) */
  const misura = (v) => {
    const el = { ...serie, posa: "piedi", sedia: false, ...v };
    const i = c.sanitizeItems([{ id: "p1", type: k, x: 500, y: 500, rot: 0, label: "p", ...el }])[0];
    c.recalcItemDims(i);
    const m = misureMotori(c, k, { ...el, w: i.w, d: i.d });
    if (!m || !(m[0] > 0) || !(m[1] > 0)) throw new Error(k + ": in piedi senza misure");
    return m;
  };
  const base = misura({});
  const chiavi = opzioni.filter((f) => f !== "sedia" && f !== "panca" && misura({ [f]: serie[f] !== true }).join() !== base.join());
  const tab = {};
  for (const comb of combinazioni(chiavi)) tab[comb.map((b) => (b ? 1 : 0)).join("")] = misura(Object.fromEntries(chiavi.map((f, i) => [f, comb[i]])));
  const out = { chiavi, tab };
  if (c.TAST_PIEDI[k] && !serie.fig) out.gira = 1;
  return out;
}

function voceL4d1(c, k) {
  const T = c.TYPES[k];
  if (!T) return null;
  c.state.items.length = 0;
  const nato = c.addItem(k, null, true);
  if (!nato) return null;
  const compagni = c.state.items.filter((i) => i.id !== nato.id);
  const { id: _i, type: _t, x: _x, y: _y, rot: _r, label, diId: _di, diOff, ...serie } = JSON.parse(JSON.stringify(nato));
  const e = { nome: T.nome, cat: T.cat };
  if (T.sub) e.sub = T.sub;
  if (T.resizable) e.ridimensionabile = true;
  if (c.autoNumbered(k)) e.numerato = c.instrBase(k); else e.etichetta = String(label || "").slice(0, 80);
  if (T.alias) e.alias = String(T.alias).slice(0, 240);
  if (AVVERTENZE[k]) e.avvertenza = AVVERTENZE[k];
  if (k === "forma") e.forme = Object.fromEntries(c.SHAPES.map((x) => [x[0], FORME_MISURE[x[0]] || null]));
  if (k === "miczone") {
    e.speciale = "zona";
    e.colori = c.MICZONE_COLORS.slice();
    e.pad = 25;
    e.serie = { w: serie.w, d: serie.d };
    return e;
  }
  /* misure: se sono nulle (pianoforti, arpa…) i motori non le danno senza icone: qui ci sono, quindi devono essere > 0 */
  if (!(serie.w > 0) || !(serie.d > 0)) throw new Error("misure nulle per " + k + ": icons.js non caricato?");
  /* opzioni booleane: valgono se i motori le tengono (sanitizeItems le scarta altrimenti) */
  const supportate = FLAG_PROVA.filter((f) => {
    if (f === "sedia") return c.supportsSedia({ type: k });
    if (f === "leggio") return c.supportsLeggio({ type: k });
    if (f === "ampli" || f === "pedaliera") return !!T.gtr;
    if (f === "panca") return !!c.KEYS_BENCH[k];
    return false;
  });
  const opzioni = [];
  const dipende = [];
  if (!c.COMP[k]) {
    const dBase = misureMotori(c, k, serie);
    if (!dBase) return null;
    for (const f of supportate) {
      const valBase = serie[f] === true;
      const alt = misureMotori(c, k, { ...serie, [f]: !valBase });
      if (!alt) continue;
      const tenuto = c.sanitizeItems([{ id: "p1", type: k, x: 500, y: 500, rot: 0, label: "p", ...serie, [f]: !valBase }])[0];
      if (!tenuto || tenuto[f] !== !valBase) continue;
      opzioni.push(f);
      if (alt[0] !== dBase[0] || alt[1] !== dBase[1]) dipende.push(f);
    }
    if (opzioni.length) e.opzioni = opzioni;
    /* un'opzione può contare solo INSIEME a un'altra (la sedia, con la pedaliera: 150 seduto, 130 in piedi): si riprova da ogni combinazione trovata, finché non se ne aggiungono */
    for (let nuova = dipende.length > 0; nuova;) {
      const altra = opzioni.find((f) => !dipende.includes(f) && combinazioni(dipende).some((comb) => {
        const v = { ...serie, ...Object.fromEntries(dipende.map((g, i) => [g, comb[i]])) };
        const a = misureMotori(c, k, { ...v, [f]: true }), b = misureMotori(c, k, { ...v, [f]: false });
        return a && b && (a[0] !== b[0] || a[1] !== b[1]);
      }));
      if (altra) dipende.push(altra); nuova = !!altra;
    }
    /* serie = misure DEI MOTORI con le opzioni di serie (non il nudo T.w/T.d) */
    serie.w = dBase[0]; serie.d = dBase[1];
    if (dipende.length) {
      const tab = {};
      for (const comb of combinazioni(dipende)) {
        const v = Object.fromEntries(dipende.map((f, i) => [f, comb[i]]));
        const m = misureMotori(c, k, { ...serie, ...v });
        tab[comb.map((b) => (b ? 1 : 0)).join("")] = m;
      }
      e.misure = { chiavi: dipende, tab };
    }
  } else {
    /* tipi a PARTI: controlli dell'app; le misure dipendono solo da alcuni (provato uno per volta da più punti di partenza) */
    const C = c.COMP[k];
    const baseParts = C.newParts || C.defParts;
    const dimsParts = (parts) => misureMotori(c, k, { ...serie, parts });
    const valoriDi = (ct) => ct.type === "toggle" ? [false, true] : ct.type === "count" ? Array.from({ length: ct.max - ct.min + 1 }, (_, i) => ct.min + i) : ct.options.map((o) => o[0]);
    const partenze = [baseParts];
    partenze.push(Object.fromEntries(C.controls.map((ct) => [ct.key, ct.type === "toggle" ? true : ct.type === "count" ? ct.max : valoriDi(ct)[0]])));
    partenze.push(Object.fromEntries(C.controls.map((ct) => [ct.key, ct.type === "toggle" ? false : ct.type === "count" ? ct.min : valoriDi(ct).at(-1)])));
    const dip = C.controls.filter((ct) => partenze.some((p) => new Set(valoriDi(ct).map((v) => JSON.stringify(dimsParts({ ...p, [ct.key]: v })))).size > 1));
    let n = 1; for (const ct of dip) n *= valoriDi(ct).length;
    if (n > 2000) throw new Error(k + ": troppe combinazioni di parti (" + n + ")");
    const tab = {};
    let prodotti = [[]];
    for (const ct of dip) prodotti = prodotti.flatMap((pre) => valoriDi(ct).map((v) => [...pre, v]));
    for (const vals of prodotti) {
      const p = { ...baseParts, ...Object.fromEntries(dip.map((ct, i) => [ct.key, vals[i]])) };
      tab[vals.map((v) => (v === true ? 1 : v === false ? 0 : v)).join(",")] = dimsParts(p);
    }
    e.parti = {
      controlli: C.controls.map((ct) => ({ chiave: ct.key, tipo: ct.type, ...(ct.type === "count" ? { min: ct.min, max: ct.max } : {}), ...(ct.type === "choice" ? { valori: ct.options.map((o) => o[0]) } : {}) })),
      chiavi: dip.map((ct) => ct.key),
      tab,
    };
    const d0 = dimsParts(baseParts);
    serie.w = d0[0]; serie.d = d0[1];
  }
  /* compagni: la DI box che l'app posa accanto allo strumento (opzione `di`) */
  const di = compagni.find((x) => x.type === "dimono" && x.diFor === nato.id);
  if (di && diOff) e.di = { off: diOff, w: di.w, d: di.d, diType: di.diType, ...(di.diCh ? { diCh: di.diCh } : {}) };
  if (compagni.length !== (di ? 1 : 0)) throw new Error(k + ": compagni imprevisti: " + compagni.map((x) => x.type));
  /* di serie la DI non entra nella serie: la mette il costruttore */
  delete serie.diId; delete serie.diOff;
  e.serie = serie;
  const piedi = misureInPiedi(c, k, serie, opzioni);
  if (piedi) e.piedi = piedi;
  return e;
}

export function generaTipiMcp(codiceApp) {
  const c = loadApp({ codice: codiceApp });
  const T = c.TYPES, COMP = c.COMP || {}, DOPPIE = c.DOUBLE_TYPES || {};
  const stato = (items) => ({ _doc: 1, variants: [{ id: "V1", name: "Scena 1", state: { stage: { w: 3000, d: 3000, blocks: [{ x: 0, y: 0, w: 3000, d: 3000 }] }, items, inputs: [], outputs: [] } }] });
  const tipi = {};
  for (const k of Object.keys(T)) {
    const t = T[k];
    const dentro = PALCO.includes(k) || SALA.includes(k) || (CATEGORIE.includes(t.cat) && t.catalog !== false);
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
    const piedi = misureInPiedi(c, k, serie, opzioni);
    if (piedi) e.piedi = piedi;
    if (t.alias) e.alias = String(t.alias).slice(0, 240);
    if (AVVERTENZE[k]) e.avvertenza = AVVERTENZE[k];
    tipi[k] = e;
  }
  c.state.items.length = 0;
  /* L4d1: i tipi composti e illustrati, dai motori con le icone caricate (un secondo sandbox: il primo resta com'era per i 96 tipi della v1) */
  const ci = loadApp({ codice: codiceApp });
  ci.LIB_ICONS = {};
  vm.runInContext(readFileSync(join(root, "icons.js"), "utf8"), ci, { timeout: 60000 });
  for (const k of TIPI_L4D1) {
    if (tipi[k]) continue;
    const v = voceL4d1(ci, k);
    if (!v) throw new Error("tipo L4d1 non generabile: " + k);
    tipi[k] = v;
  }
  ci.state.items.length = 0;
  /* U2 (23/12/2026): nome inglese preso dal dizionario dell'app per i documenti (DOC_EN_TIPI, src/documento-estero-en.js): nessuna traduzione inventata, se manca niente campo */
  const en = ci.DOC_EN_TIPI || {};
  for (const k of Object.keys(tipi)) {
    const n = en[k] && typeof en[k].nome === "string" ? en[k].nome.trim() : "";
    if (n) tipi[k] = { ...tipi[k], nome_en: n };
  }
  return JSON.stringify({ _generato: "node build.mjs (scripts/mcp-tipi.mjs): non modificare a mano", tipi }, null, 1) + "\n";
}
