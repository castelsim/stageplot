/* PARITÀ fra il motore delle modifiche del server MCP (`_shared/mcp-motore.ts`) e il codice VERO dell'app (lotto C, 27/12/2026).
   Stessa scena, stesso gesto: `deleteSel`, `addItem`, `setPart`, `renumberInstr`, `gtrSize`, `cantanteDepth`, `diSyncPos` di qua; `togli`, `aggiungi`, `cambia`, `sposta` di là.
   Lo richiama engines.test.mjs («MCP · motore»). A mano, su progetti salvati in una cartella (mai nel repo): `node test/mcp-motore-parita.mjs <cartella>`. */
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { loadApp, root } from "./sandbox.mjs";

export function motore(richieste) {
  const r = spawnSync("deno", ["run", "--no-lock", "--allow-read", join(root, "test/fixtures/mcp-motore.ts")], { input: JSON.stringify(richieste), encoding: "utf8", maxBuffer: 1 << 29 });
  if (r.error && r.error.code === "ENOENT") { if (process.env.CI) throw new Error("deno non trovato in CI"); return null; }
  if (r.status !== 0) throw new Error("deno: " + (r.stderr || "").slice(0, 400));
  return JSON.parse(r.stdout);
}
/** le icone vere: senza, nel sandbox i tipi illustrati (arpa, pianoforti, chitarre) non hanno la loro misura */
export function conIconeVere(A, f) {
  const c = { window: {} }; vm.createContext(c);
  for (const x of ["icons.js", "icons-piedi.js"]) vm.runInContext(readFileSync(join(root, x), "utf8"), c);
  const prima = A.LIB_ICONS; A.LIB_ICONS = c.window.LIB_ICONS;
  try { return f(); } finally { A.LIB_ICONS = prima; }
}
const copia = (v) => JSON.parse(JSON.stringify(v));
/** ciò che il gesto può cambiare, senza badare all'ordine delle chiavi (l'app ne riscrive alcune) */
const ordina = (v) => Array.isArray(v) ? v.map(ordina) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, ordina(v[k])])) : v;
const vista = (s) => JSON.stringify(ordina({ items: s.items, inputs: s.inputs ?? [], outputs: s.outputs ?? [], elec: s.elec ?? {}, mond: s.mond ?? {}, cab: s.cab ?? {} }));
export function differenza(a, b) {
  const B = new Map(b.items.map((e) => [e.id, e])), A = new Map(a.items.map((e) => [e.id, e])), out = [];
  for (const [id, e] of A) { const f = B.get(id); if (!f) out.push(id + " manca nel motore"); else for (const k of new Set([...Object.keys(e), ...Object.keys(f)])) if (JSON.stringify(ordina(e[k])) !== JSON.stringify(ordina(f[k]))) out.push(`${id} ${e.type}.${k}: app ${JSON.stringify(e[k])} · motore ${JSON.stringify(f[k])}`); }
  for (const id of B.keys()) if (!A.has(id)) out.push(id + " manca nell'app");
  for (const k of ["inputs", "outputs", "elec", "mond", "cab"]) if (JSON.stringify(ordina(a[k])) !== JSON.stringify(ordina(b[k]))) out.push(k + " diverso");
  return out;
}
/** elimina nell'app gli elementi `ids` della scena, e restituisce lo stato dopo */
export function eliminaNellApp(A, scena, ids) {
  A.state = copia(scena); A.selSet = {}; ids.forEach((i) => { A.selSet[i] = true; }); A.sel = ids[ids.length - 1];
  A.deleteSel();
  A.state = A.normalizeState(A.state) || A.state;   /* l'app stacca l'ascolto (`ascoltoId`) da ciò che non c'è più alla riapertura, il motore subito: si confronta dopo la riapertura */
  return copia(A.state);
}
/** la scena come la tiene l'app dopo averla aperta e salvata senza toccare niente: da qui partono tutti e due, così si confronta il gesto e non la normalizzazione */
export function apertaNellApp(A, scena) {
  A.state = copia(scena); A.selSet = {}; A.sel = null;
  A.state = A.normalizeState(A.state) || A.state;
  A.save(); A.render(); A.save();
  return copia(A.state);
}
/** un generatore deterministico: gli stessi casi a ogni giro */
export const caso = (seme) => () => (seme = (seme * 1103515245 + 12345) % 2147483648) / 2147483648;

/** N eliminazioni per scena: da uno a cinque elementi a caso (mai due volte lo stesso seme) */
export function confrontaElimina(A, scene, n, seme = 7) {
  const r = caso(seme), casi = [];
  for (const scena of scene) for (let k = 0; k < n && scena.items.length; k++) {
    const quanti = 1 + Math.floor(r() * Math.min(5, scena.items.length)), ids = new Set();
    while (ids.size < quanti) ids.add(scena.items[Math.floor(r() * scena.items.length)].id);
    casi.push({ scena, operazioni: [{ op: "togli", id: [...ids] }] });
  }
  const esiti = motore(casi);
  if (!esiti) return null;
  const diversi = [];
  casi.forEach((c, i) => {
    if (!esiti[i].ok) { diversi.push(JSON.stringify(esiti[i].errori)); return; }
    const app = eliminaNellApp(A, c.scena, c.operazioni[0].id);
    if (vista(app) !== vista(esiti[i].stato)) diversi.push(c.operazioni[0].id.join(",") + " → " + differenza(app, esiti[i].stato).slice(0, 4).join(" | "));
  });
  return { casi: casi.length, diversi };
}

const vuota = (A, items = []) => apertaNellApp(A, { ...copia(A.state), items: copia(items), inputs: [], outputs: [], elec: {}, mond: {}, cab: {}, stage: { w: 1600, d: 1200, blocks: [{ x: 0, y: 0, w: 1600, d: 1200 }] } });

/** la base del nome progressivo, per TUTTI i tipi dell'app */
export function confrontaBasi(A) {
  const tipi = Object.keys(A.TYPES), e = motore([{ basi: tipi }]);
  return e && { casi: tipi.length, diversi: tipi.filter((k) => (A.autoNumbered(k) ? A.instrBase(k) : "") !== e[0][tipi.indexOf(k)]) };
}

/** posare un elemento: stesso nome (dopo quelli che ci sono già), stessa DI, stesse misure */
export function confrontaAggiungi(A, tipi) {
  const semi = [{ id: "i1", type: "violapost", x: 300, y: 600, rot: 0, w: 175, d: 115, sedia: true, leggio: true, doppia: true, sep: 90, label: "Viola 1", label2: "Viola 2" }, { id: "i2", type: "dimono", x: 900, y: 900, rot: 0, w: 19, d: 13, label: "DI 4" }, { id: "i3", type: "corista", x: 1200, y: 300, rot: 0, w: 60, d: 90, label: "Voce 6" }, { id: "i4", type: "wedge", x: 600, y: 1000, rot: 0, w: 60, d: 52, label: "Spia di Anna" }];
  const base = vuota(A, semi), e = motore(tipi.map((tipo) => ({ scena: base, operazioni: [{ op: "aggiungi", tipo, x: 800, y: 500, ...(tipo === "vlnpost" ? { vsec: 1 } : {}) }] })));
  if (!e) return null;
  const v = (L) => L.map((x) => [x.type, x.label, x.label2 || "", x.w, x.d, x.diFor ? "di" : "", x.x, x.y].join("/")).join(" + ");
  const diversi = [];
  tipi.forEach((tipo, i) => {
    A.state = copia(base); A.selSet = {}; A.sel = null;
    A.addItem(tipo, { x: 800, y: 500, ...(tipo === "vlnpost" ? { vsec: 1 } : {}) }, true);
    if (tipo === "vlnpost") A.renumberViolins(1);
    const app = v(copia(A.state).items.slice(base.items.length)), mot = e[i].ok ? v(e[i].stato.items.slice(base.items.length)) : JSON.stringify(e[i].errori);
    if (app !== mot) diversi.push(tipo + ": app " + app + " · motore " + mot);
  });
  return { casi: tipi.length, diversi };
}

/** leggio, sedia, due musicisti, pezzi: le misure e i nomi dopo il cambio */
export function confrontaCambia(A) {
  const casi = [], T = A.TYPES;
  const nuovo = (tipo, over = {}) => { A.state = vuota(A); const it = A.addItem(tipo, { x: 800, y: 500 }, true); Object.assign(it, over); A.recalcItemDims(it); return it; };
  const prova = (nome, tipo, over, op, gesto) => {
    const it = nuovo(tipo, over), scena = copia(A.state), id = it.id;
    if (scena.items.length === 0) return;
    gesto(it);
    const dopo = copia(A.state.items.find((x) => x.id === id));
    casi.push({ nome: tipo + " " + JSON.stringify(over) + " " + nome, scena, operazioni: [{ op: "cambia", id, ...op }], dopo });
  };
  for (const tipo of Object.keys(T)) {
    if (T[tipo].gtr) for (const ampli of [false, true]) for (const pedaliera of [false, true]) for (const sedia of [false, true]) for (const v of [true, false])
      prova("leggio " + v, tipo, { look: "schematico", ampli, pedaliera, sedia, leggio: !v }, { leggio: v }, (it) => { it.leggio = v; A.gtrApply(it); });
    if (A.POSTAZ[tipo]) for (const look of [undefined, "schematico"]) for (const da of [false, true]) {
      if (tipo === "vlnpost") continue;
      prova("doppia " + !da, tipo, { ...(look ? { look } : {}), doppia: da, ...(da ? { sep: 120 } : {}) }, { doppia: !da }, (it) => {
        it.doppia = !da; const P = A.postazOf(it);   /* come il pulsante «Postazione a 2» */
        if (it.doppia) { it.sep = Math.max(A.minSepOf(it), it.sep || A.minSepOf(it)); it.w = A.sepToW(P, it.sep); it.d = P.dbl[1]; } else { it.w = P.s[0]; it.d = P.s[1]; }
        A.renumberInstr(A.instrBase(it.type));
      });
    }
  }
  for (const micMode of ["tonda", "giraffa", "mano", "pano", "archetto", "lavalier"]) for (const v of [true, false])
    prova("leggio " + v, "cantante", { micMode, leggio: !v }, { leggio: v }, (it) => { it.leggio = v; A.recalcItemDims(it); });
  for (const [tipo, k, valori] of [["batteria", "kick2", [true]], ["batteria", "toms", [1, 3]], ["batteria", "floor2", [true]], ["batteria", "stool", [false]], ["batteria", "leggio", [true]], ["timpani", "count", [3, 4, 5]], ["timpani", "stool", [false]], ["timpani", "leggio", [true]]]) for (const v of valori)
    prova(k + " " + v, tipo, {}, { parti: { [k]: v } }, (it) => A.setPart(it, k, v));
  const e = motore(casi.map(({ scena, operazioni }) => ({ scena, operazioni })));
  if (!e) return null;
  const v = (x) => JSON.stringify([x.w, x.d, x.leggio ?? null, x.sedia ?? null, x.doppia ?? null, x.sep ?? null, x.label, x.label2 || "", x.parts ? ordina(x.parts) : null]), diversi = [];
  casi.forEach((c, i) => { const m = e[i].ok ? v(e[i].stato.items.find((x) => x.id === c.dopo.id)) : JSON.stringify(e[i].errori); if (m !== v(c.dopo)) diversi.push(c.nome + ": app " + v(c.dopo) + " · motore " + m); });
  return { casi: casi.length, diversi };
}

/** spostare e girare uno strumento con la DI: la scatoletta finisce dove la mette l'app */
export function confrontaDi(A, tipi) {
  const casi = [];
  for (const tipo of tipi) for (const [dx, dy, rot] of [[120, -40, null], [0, 0, 90], [-35, 60, 215]]) {
    A.state = vuota(A); const it = A.addItem(tipo, { x: 800, y: 500 }, true);
    if (!it.diId) continue;
    const scena = copia(A.state);
    it.x += dx; it.y += dy; if (rot != null) it.rot = rot;
    A.diSyncPos(it);
    casi.push({ tipo, scena, id: it.id, dopo: copia(A.state.items.find((x) => x.id === it.diId)), operazioni: [{ op: "sposta", id: it.id, ...(dx ? { dx } : {}), ...(dy ? { dy } : {}), ...(rot != null ? { rot } : {}) }] });
  }
  const e = motore(casi.map(({ scena, operazioni }) => ({ scena, operazioni })));
  if (!e) return null;
  const diversi = [];
  casi.forEach((c, i) => { const d = e[i].ok && e[i].stato.items.find((x) => x.id === c.dopo.id); if (!d || d.x !== c.dopo.x || d.y !== c.dopo.y || (d.rot || 0) !== (c.dopo.rot || 0)) diversi.push(`${c.tipo}: app ${c.dopo.x},${c.dopo.y} · motore ${d ? d.x + "," + d.y : JSON.stringify(e[i].errori)}`); });
  return { casi: casi.length, diversi };
}

/** una scena INVENTATA con ciò che `deleteSel` deve districare: doppie, violini per sezione, nomi scritti a mano, DI (anche citata da una copia), righe delle liste, corrente, cavi, monitor */
export function scenaFinta(A) {
  A.state = vuota(A);
  const posa = (tipo, x, y, over = {}) => Object.assign(A.addItem(tipo, { x, y }, true), over);
  for (let k = 0; k < 4; k++) posa("cantante", 200 + k * 120, 1000);
  posa("cantante", 700, 1000, { label: "Anna" });
  for (let k = 0; k < 3; k++) posa("violapost", 200 + k * 200, 600, k === 1 ? { doppia: true, sep: 90, w: 175 } : {});
  for (let k = 0; k < 6; k++) posa("vlnpost", 200 + k * 200, 750, { vsec: k < 4 ? 1 : 2, doppia: k % 2 === 1, ...(k % 2 === 1 ? { sep: 90, w: 175 } : {}) });
  A.renumberInstr("Viola"); A.renumberViolins(1); A.renumberViolins(2);
  for (let k = 0; k < 3; k++) posa("wedge", 200 + k * 120, 1100);
  for (let k = 0; k < 3; k++) posa("iem", 700 + k * 60, 1050);
  const t1 = posa("tastiera", 1200, 300), t2 = posa("tastiera", 1400, 300);
  posa("tastiera", 1500, 500, { diId: t1.diId, diOff: [60, 20] });   /* copia che cita ancora la DI dell'originale */
  posa("corno", 300, 300); posa("corno", 420, 300); posa("tromba", 540, 300); posa("batteria", 900, 200); posa("timpani", 1100, 100); posa("pedana", 900, 200);
  const d1 = posa("distro32", 50, 50), d2 = posa("distro63", 120, 50), box = posa("stagebox", 60, 120), items = A.state.items, v = items[0].id, w = items[1].id, sp = items.find((x) => x.type === "wedge").id;
  items[1].ascoltoId = sp; items[1].ascolto = "wedge"; t2.distOf = d1.id; t2.distType = "auto";
  A.state.inputs = [{ id: "r1", ch: 1, name: "V1", linked_item_id: v }, { id: "r2", ch: 2, name: "a mano" }, { id: "r3", ch: 3, name: "V2", linked_item_id: w }];
  A.state.outputs = [{ id: "o1", ch: 1, name: "Mix", linked_item_id: sp }];
  A.state.elec = { ...A.state.elec, manual: { [t1.id]: { distro: d1.id, line: 1 }, [t2.id]: { distro: d2.id, line: 2 } }, uplinks: { [d1.id]: { to: d2.id } } };
  A.state.cab = { ...A.state.cab, manual: { [v + "#0"]: { box: box.id, port: 1 }, [w + "#0"]: { box: box.id, port: 2 }, ["ret:I:" + w + ":" + sp]: { box: box.id, port: 3 } } };
  A.state.mond = { ...A.state.mond, manual: { [sp]: { to: box.id } } };
  return apertaNellApp(A, A.state);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const A = loadApp(), cartella = process.argv[2], N = Number(process.argv[3] || 6), scene = [];
  for (const f of readdirSync(cartella).filter((x) => x.endsWith(".json")).sort()) {
    const doc = JSON.parse(readFileSync(join(cartella, f), "utf8"));
    for (const v of doc.variants ?? [{ state: doc }]) if (Array.isArray(v?.state?.items)) scene.push(v.state);
  }
  console.log("scene", scene.length, "elementi", scene.reduce((n, s) => n + s.items.length, 0));
  const r = conIconeVere(A, () => confrontaElimina(A, scene.map((x) => apertaNellApp(A, x)), N));
  console.log("elimina: casi", r.casi, "diversi", r.diversi.length); r.diversi.slice(0, 15).forEach((d) => console.log("  ", d.slice(0, 400)));
  process.exit(r.diversi.length ? 1 : 0);
}
