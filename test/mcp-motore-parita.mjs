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
const vista = (s) => JSON.stringify(ordina({ items: s.items, inputs: s.inputs ?? [], outputs: s.outputs ?? [], elec: s.elec ?? {}, mond: s.mond ?? {}, cab: s.cab ?? {}, lights: s.lights ?? {}, buses: s.buses ?? [] }));
export function differenza(a, b) {
  const B = new Map(b.items.map((e) => [e.id, e])), A = new Map(a.items.map((e) => [e.id, e])), out = [];
  for (const [id, e] of A) { const f = B.get(id); if (!f) out.push(id + " manca nel motore"); else for (const k of new Set([...Object.keys(e), ...Object.keys(f)])) if (JSON.stringify(ordina(e[k])) !== JSON.stringify(ordina(f[k]))) out.push(`${id} ${e.type}.${k}: app ${JSON.stringify(e[k])} · motore ${JSON.stringify(f[k])}`); }
  for (const id of B.keys()) if (!A.has(id)) out.push(id + " manca nell'app");
  for (const k of ["inputs", "outputs", "elec", "mond", "cab", "lights", "buses"]) if (JSON.stringify(ordina(a[k])) !== JSON.stringify(ordina(b[k]))) out.push(k + " diverso");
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
  /* i violini: `addViolin` com'è, senza rinumerare a mano, su sezioni salvate dall'ultimo al primo (come le formazioni dell'app), con doppie e nomi scritti a mano; si confronta la scena INTERA */
  const V = (n, vsec, x, over = {}) => ({ id: "i" + (10 + x), type: "vlnpost", vsec, x: 100 + x * 110, y: 700, rot: 0, w: 100, d: 115, sedia: true, leggio: true, label: `Violino ${vsec === 1 ? "I" : "II"} ${n}`, ...over });
  const sezioni = [[V(4, 1, 0), V(3, 1, 1), V(2, 1, 2), V(1, 1, 3), V(1, 2, 4)], [V(1, 1, 0, { doppia: true, sep: 90, w: 175, label2: "Violino I 2" }), V(3, 1, 1), V(2, 2, 2), V(1, 2, 3)], [V(1, 1, 0, { label: "Anna" }), V(2, 1, 1)], []].flatMap((L) => [1, 2].map((sec) => ({ scena: vuota(A, L), sec })));
  const eV = motore(sezioni.map(({ scena, sec }) => ({ scena, operazioni: [{ op: "aggiungi", tipo: "vlnpost", vsec: sec, x: 800, y: 300 }] }))), diversiV = [];
  sezioni.forEach(({ scena, sec }, i) => {
    A.state = copia(scena); A.selSet = {}; A.sel = null; A.addViolin(sec);
    const nomi = (L) => JSON.stringify(L.map((x, k) => [k < scena.items.length ? x.id : "nuovo", x.label, x.label2 || "", x.w, x.d])), app = nomi(copia(A.state).items), mot = eV[i].ok ? nomi(eV[i].stato.items) : JSON.stringify(eV[i].errori);
    if (app !== mot) diversiV.push("violino sezione " + sec + ": app " + app + " · motore " + mot);
  });
  const v = (L) => L.map((x) => [x.type, x.label, x.label2 || "", x.w, x.d, x.diFor ? "di" : "", x.x, x.y].join("/")).join(" + ");
  const diversi = diversiV;
  tipi.forEach((tipo, i) => {
    A.state = copia(base); A.selSet = {}; A.sel = null;
    A.addItem(tipo, { x: 800, y: 500, ...(tipo === "vlnpost" ? { vsec: 1 } : {}) }, true);
    if (tipo === "vlnpost") A.state.items.at(-1).label = "Violino I 1";   /* il nome lo dà addViolin, provato qui sopra: addItem da solo non lo mette */
    if (tipo === "tappeto") A.state.items.at(-1).label = "";   /* scostamento voluto (#612): dal connettore il tappeto senza etichetta non scrive il nome, ci si suona sopra */
    A.scaleAdegua(); A.state.items.slice(base.items.length).forEach((x) => A.migrateLabels(x));   /* al primo disegno la scala prende la lunghezza dei gradini; alla prima apertura «Conga 1» diventa «Cga 1» */
    const app = v(copia(A.state).items.slice(base.items.length)), mot = e[i].ok ? v(e[i].stato.items.slice(base.items.length)) : JSON.stringify(e[i].errori);
    if (app !== mot) diversi.push(tipo + ": app " + app + " · motore " + mot);
  });
  return { casi: tipi.length + sezioni.length, diversi };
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
      if (!da && A.fiatoPostaz(tipo)) continue;   /* fiati mai a due: la spunta non c'è */
      prova("doppia " + !da, tipo, { ...(look ? { look } : {}), doppia: da, ...(da ? { sep: 120 } : {}) }, { doppia: !da }, (it) => {
        it.doppia = !da; const P = A.postazOf(it);   /* come il pulsante «Postazione a 2» */
        if (it.doppia) { it.sep = Math.max(A.minSepOf(it), it.sep || A.minSepOf(it)); it.w = A.sepToW(P, it.sep); it.d = P.dbl[1]; A.coppiaNasce(it); } else { it.w = P.s[0]; it.d = P.s[1]; }
        A.renumberInstr(A.instrBase(it.type));
      });
    }
  }
  for (const micMode of ["tonda", "giraffa", "mano", "pano", "archetto", "lavalier"]) for (const v of [true, false])
    prova("leggio " + v, "cantante", { micMode, leggio: !v }, { leggio: v }, (it) => { it.leggio = v; A.recalcItemDims(it); });
  for (const tipo of ["musTromboneBasso", "musFisarmonica"]) for (const posa of ["piedi", undefined]) for (const v of [true, false])   /* come la spunta «Leggio» */
    prova("leggio " + v, tipo, { ...(posa ? { posa } : {}), leggio: !v }, { leggio: v }, (it) => { it.leggio = v; if (A.inPiedi(it) && A.POSA_SOLO[it.type]) A.recalcItemDims(it); });
  for (const [tipo, k, valori] of [["batteria", "kick2", [true]], ["batteria", "toms", [1, 3]], ["batteria", "floor2", [true]], ["batteria", "stool", [false]], ["batteria", "leggio", [true]], ["timpani", "count", [3, 4, 5]], ["timpani", "stool", [false]], ["timpani", "leggio", [true]]]) for (const v of valori)
    prova(k + " " + v, tipo, {}, { parti: { [k]: v } }, (it) => A.setPart(it, k, v));
  /* «Postazione a 2» sui violini: `renumberViolins` rifà i nomi di TUTTA la sezione, quindi si confronta ogni violino; sezioni dritte, al contrario, con doppie e con nomi scritti a mano */
  const V = (n, vsec, k, over = {}) => ({ id: "i" + (k + 1), type: "vlnpost", vsec, x: 100 + k * 190, y: 700, rot: 0, w: 100, d: 115, sedia: true, leggio: true, label: `Violino ${vsec === 1 ? "I" : "II"} ${n}`, ...over }), due = (l2) => ({ doppia: true, sep: 90, w: 175, label2: l2 });
  const violini = [[V(1, 1, 0), V(2, 1, 1), V(3, 1, 2), V(1, 2, 3)], [V(4, 1, 0), V(3, 1, 1), V(2, 1, 2), V(1, 1, 3)], [V(5, 1, 0), V(3, 1, 1, due("Violino I 4")), V(2, 1, 2), V(1, 1, 3)], [V(1, 1, 0, { label: "Anna", ...due("Marco") }), V(3, 1, 1), V(4, 1, 2, due("Violino I 5"))]]
    .flatMap((L) => L.map((x) => { const scena = vuota(A, L); A.state = copia(scena); const it = A.state.items.find((y) => y.id === x.id), P = A.postazOf(it); it.doppia = !it.doppia;
      if (it.doppia) { it.sep = Math.max(A.minSepOf(it), it.sep || A.minSepOf(it)); it.w = A.sepToW(P, it.sep); it.d = P.dbl[1]; } else { it.w = P.s[0]; it.d = P.s[1]; }
      A.renumberViolins(it.vsec); return { scena, operazioni: [{ op: "cambia", id: x.id, doppia: it.doppia }], dopo: copia(A.state.items) }; }));
  const e = motore([...casi, ...violini].map(({ scena, operazioni }) => ({ scena, operazioni })));
  if (!e) return null;
  const v = (x) => JSON.stringify([x.w, x.d, x.leggio ?? null, x.sedia ?? null, x.doppia ?? null, x.sep ?? null, x.label, x.label2 || "", x.parts ? ordina(x.parts) : null]), diversi = [];
  casi.forEach((c, i) => { const m = e[i].ok ? v(e[i].stato.items.find((x) => x.id === c.dopo.id)) : JSON.stringify(e[i].errori); if (m !== v(c.dopo)) diversi.push(c.nome + ": app " + v(c.dopo) + " · motore " + m); });
  violini.forEach((c, i) => { const q = e[casi.length + i], m = q.ok ? q.stato.items.map(v).join() : JSON.stringify(q.errori); if (m !== c.dopo.map(v).join()) diversi.push("violini " + JSON.stringify(c.operazioni[0]) + ": app " + c.dopo.map(v).join() + " · motore " + m); });
  return { casi: casi.length + violini.length, violini: violini.length, diversi };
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

/** un microfono che dà le spalle alle sorgenti: lo stesso giudizio di «Da rivedere» dell'app, per ogni tipo di elemento come sorgente e su gruppi misti */
export function confrontaMicrofoni(A) {
  const casi = [], g = caso(9), tipi = Object.keys(A.TYPES).filter((k) => !/^cust/.test(k));   /* un elemento personalizzato vuoto non si apre */
  const prova = (mic, rot, altri, over = {}) => { const scena = vuota(A, [{ id: "i1", type: mic, x: 800, y: 600, rot, w: 60, d: 60, ...over }, ...altri.map((o, k) => ({ id: "i" + (k + 2), rot: 0, w: 60, d: 60, label: "x", ...o }))]); casi.push({ scena, app: !!A.orientAnalisiAttrezzo(A.state.items[0]) }); };
  for (const type of tipi) for (const rot of [0, 180]) prova("giraffa", rot, [{ type, x: 800, y: 800 }]);
  for (let k = 0; k < 120; k++) prova(k % 2 ? "giraffa" : "astagigante", Math.round(g() * 359), Array.from({ length: 1 + k % 4 }, () => ({ type: ["cantante", "corista", "violapost", "bassamp", "direttore", "batteria"][Math.floor(g() * 6)], x: Math.round(200 + g() * 1200), y: Math.round(100 + g() * 1000) })), k % 10 === 0 ? { x: 1700 } : {});
  prova("giraffa", 180, [{ type: "cantante", x: 800, y: 800 }], { orOk: 180 });
  const e = motore(casi.map(({ scena }) => ({ scena, mic: "i1" })));
  return e && { casi: casi.length, diversi: casi.flatMap((c, i) => c.app === e[i] ? [] : [JSON.stringify(c.scena.items.map((x) => [x.type, x.x, x.y, x.rot])) + " app " + c.app + " · motore " + e[i]]), girati: casi.filter((c) => c.app).length };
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
  const rack = posa("rack", 1500, 100), rx = posa("rxrf", 1450, 100);
  ["dimono", "stagebox", "talkback"].forEach((k, i) => posa(k, 1500, 150 + i * 30, { rackId: rack.id, rackPos: i }));
  items[2].rxId = rx.id; items[2].rxCh = 1;
  A.state.buses = [{ id: "b1", name: "L-R", kind: "st", boxId: box.id, port: 1 }];
  const fari = Object.keys(A.TYPES).filter((k) => A.lightsIsGear(k)).slice(0, 2).flatMap((k, i) => [posa(k, 400 + i * 300, 80), posa(k, 500 + i * 300, 80)]);
  A.state.lights = { rows: [{ id: "L1", fn: "", n: 3, gear: fari[0].type, items: [fari[0].id, fari[1].id] }, { id: "L2", fn: "", n: 2, gear: fari[2].type, items: [fari[2].id, fari[3].id] }], blackout: null, mood: "", notes: [] };
  return apertaNellApp(A, A.state);
}

/** apre la scena come fa l'editor, la disegna, la salva e la rilegge dal documento: `loadDoc` → `render` → `save` → `docToJSON` */
export function andataRitorno(A, scena) {
  A.loadDoc({ _v: 5, format: "stageplot", active: "V1", variants: [{ id: "V1", name: "Prova", state: copia(scena) }] });
  A.render(); A.save();
  return JSON.parse(A.docToJSON()).variants[0].state;
}
/** una scena già stabile per l'app: due giri, perché l'app stessa può scrivere i centesimi di centimetro di una scala ruotata e arrotondarli solo alla volta dopo */
const stabile = (A, scena) => andataRitorno(A, andataRitorno(A, scena));
/** le chiavi di primo livello diverse e, per gli elementi, ogni campo diverso (l'ordine delle chiavi non conta: nel database è jsonb) */
export function diversita(prima, dopo) {
  const u = (x) => JSON.stringify(ordina(x)), out = [];
  for (const k of new Set([...Object.keys(prima), ...Object.keys(dopo)])) if (k !== "items" && u(prima[k]) !== u(dopo[k])) out.push(`${k}: scritto ${u(prima[k])?.slice(0, 80)} · riaperto ${u(dopo[k])?.slice(0, 80)}`);
  const B = new Map(dopo.items.map((e) => [e.id, e]));
  for (const e of prima.items) { const f = B.get(e.id); if (!f) { out.push(e.id + " sparito"); continue; } for (const k of new Set([...Object.keys(e), ...Object.keys(f)])) if (u(e[k]) !== u(f[k])) out.push(`${e.type}.${k}: scritto ${u(e[k])} · riaperto ${u(f[k])}`); }
  if (u(prima.items.map((e) => e.id)) !== u(dopo.items.map((e) => e.id))) out.push("ordine o numero degli elementi");
  return out;
}
/** la scena scritta dal motore resta identica quando l'editor la apre e la salva: se no la porta la direbbe «toccata» e l'annulla si rifiuterebbe. Le scene di partenza sono già passate dall'app. */
export function confrontaRiapertura(A, richieste) {
  const e = motore(richieste);
  if (!e) return null;
  const diversi = []; let casi = 0;
  richieste.forEach((r, i) => {
    if (!e[i].ok && r.puo && ["senza_effetto", "non_supportato"].includes(e[i].errori[0].codice)) return;   /* quel tipo non ha il leggio, è già così…: un rifiuto non scrive niente */
    casi++;
    if (!e[i].ok) { diversi.push(JSON.stringify(r.operazioni) + " " + JSON.stringify(e[i].errori)); return; }
    const d = diversita(e[i].stato, andataRitorno(A, e[i].stato));
    if (d.length) diversi.push(JSON.stringify(r.operazioni).slice(0, 90) + " → " + d.slice(0, 6).join(" | "));
  });
  return { casi, diversi };
}

/** le richieste per la riapertura: ogni tipo posato, cambiato, spostato; nomi che l'app riscrive; scale accanto a pedane e a un palco alto; eliminazioni */
export function richiesteRiapertura(A, tipi) {
  const base = stabile(A, scenaFinta(A)), out = [];
  for (const tipo of tipi) {
    out.push({ scena: base, operazioni: [{ op: "aggiungi", tipo, x: 800.4, y: 500, rot: 30, ...(tipo === "vlnpost" ? { vsec: 1 } : {}) }] });
    A.state = copia(base); const it = A.addItem(tipo, { x: 800, y: 500, ...(tipo === "vlnpost" ? { vsec: 1 } : {}) }, true), scena = stabile(A, A.state);
    for (const c of [{ leggio: true }, { leggio: false }, { sedia: true }, { sedia: false }, { doppia: true }, { doppia: false }, { etichetta2: (A.LABEL_MIGRATE[tipo] || [["Prova"]])[0][0] + " 8" }, { h: 60.5 }, { w: 155.5, d: 88 }, { etichetta: (A.LABEL_MIGRATE[tipo] || [["Prova"]])[0][0] + " 7" }]) out.push({ scena, operazioni: [{ op: "cambia", id: it.id, ...c }], puo: true });
    out.push({ scena, operazioni: [{ op: "sposta", id: it.id, dx: 33.5, dy: -21.2, rot: 45.4 }] });
  }
  for (const rot of [0, 90, 180, 35]) for (const h of [20, 60, 100]) {   /* la scala segue l'altezza della pedana che tocca, o del palco se gli sta fuori */
    A.state = vuota(A);
    const ped = A.addItem("pedana", { x: 800, y: 500 }, true), a = rot * Math.PI / 180, dist = ped.d / 2 + 30, sc = A.addItem("scala", { x: Math.round(800 - Math.sin(a) * dist), y: Math.round(500 + Math.cos(a) * dist) }, true);
    sc.rot = rot;
    const scena = stabile(A, A.state);
    out.push({ scena, operazioni: [{ op: "cambia", id: ped.id, h }], puo: true }, { scena, operazioni: [{ op: "togli", id: ped.id }] }, { scena, operazioni: [{ op: "sposta", id: sc.id, dy: 300 }] }, { scena, operazioni: [{ op: "cambia", id: ped.id, h }, { op: "sposta", id: [ped.id, sc.id], dx: 40 }], puo: true });
    const alto = copia(scena); alto.stage.blocks[0].h = h + 40;
    out.push({ scena: stabile(A, alto), operazioni: [{ op: "aggiungi", tipo: "scala", x: 800, y: 1225, rot }] });
  }
  for (const e of base.items) out.push({ scena: base, operazioni: [{ op: "togli", id: e.id }] }, { scena: base, operazioni: [{ op: "sposta", id: e.id, dx: 40, dy: -30 }], puo: true });
  return out;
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
  /* riapertura: le stesse scene, già risalvate con l'app di oggi, dopo una modifica del motore */
  const g = caso(3), salvate = conIconeVere(A, () => scene.map((x) => stabile(A, x))), modifiche = [];
  for (const scena of salvate) for (let k = 0; k < N && scena.items.length; k++) {
    const id = scena.items[Math.floor(g() * scena.items.length)].id, tipi = ["cantante", "wedge", "tastiera", "scala", "bassstand", "violapost"];
    modifiche.push({ scena, operazioni: [{ op: "sposta", id, dx: 12.5, dy: -7 }] }, { scena, operazioni: [{ op: "togli", id }] }, { scena, operazioni: [{ op: "cambia", id, leggio: g() < 0.5 }], puo: true }, { scena, operazioni: [{ op: "aggiungi", tipo: tipi[k % tipi.length], x: 300, y: 300 }] });
  }
  const q = conIconeVere(A, () => confrontaRiapertura(A, modifiche));
  console.log("riapertura: casi", q.casi, "diversi", q.diversi.length); q.diversi.slice(0, 15).forEach((d) => console.log("  ", d.slice(0, 400)));
  process.exit(r.diversi.length + q.diversi.length ? 1 : 0);
}

/** viole, violoncelli e contrabbassi a due «2-1» (27/12, #593): nascita, rinumerazione, intervalli «2-1» e nomi scritti a mano, a destra, a sinistra e di fronte */
export function confrontaCoppie(A) {
  const casi = [], segni = (x) => [x.id, x.label, x.label2 || "", x.doppia === true, x.primoDx === true, x.primoSx === true];
  const E = (id, tipo, k, rot, over = {}) => ({ id, type: tipo, x: 200 + k * 220, y: 600, rot, w: 100, d: 115, sedia: true, leggio: true, ...over });
  const due = (l1, l2, over = {}) => ({ doppia: true, sep: 90, w: 175, label: l1, label2: l2, ...over });
  const spunta = (it, v) => { it.doppia = v; const P = A.postazOf(it); if (v) { it.sep = Math.max(A.minSepOf(it), it.sep || A.minSepOf(it)); it.w = A.sepToW(P, it.sep); it.d = P.dbl[1]; A.coppiaNasce(it); } else { it.w = P.s[0]; it.d = P.s[1]; } A.renumberInstr(A.instrBase(it.type)); };
  const prova = (nome, items, op, gesto) => {
    const scena = vuota(A, items); A.state = copia(scena); A.selSet = {}; A.sel = null;
    gesto(); casi.push({ nome, scena, operazioni: [op].flat(), dopo: copia(A.state.items).map(segni) });
  };
  const trova = (id) => A.state.items.find((x) => x.id === id);
  for (const [tipo, B] of [["violapost", "Viola"], ["violoncello", "Violoncello"], ["contrabbasso", "Contrabbasso"], ["corno", "Corno"]]) for (const rot of [0, 60, 180, 300]) {
    const sole = [1, 2, 3].map((n, k) => E("i" + n, tipo, k, rot, { label: `${B} ${n}` }));
    const sezioni = { sole,
      nuove: [E("i1", tipo, 0, rot, due(`${B} 2`, `${B} 1`, { primoDx: true })), sole[2], E("i4", tipo, 3, rot, { label: `${B} 4` })].map((x, k) => ({ ...x, label: k === 1 ? `${B} 3` : x.label })),
      vecchie: [E("i1", tipo, 0, rot, due(`${B} 1`, `${B} 2`)), { ...sole[2] }],
      intervallo: [E("i1", tipo, 0, rot, due(`${B} 2-1`, "")), E("i2", tipo, 1, rot, { label: `${B} 3` })],
      amano: [E("i1", tipo, 0, rot, { label: "Anna" }), sole[1]] };
    for (const [s, items] of Object.entries(sezioni)) {
      for (const it of items) {
        if (tipo !== "corno") prova(`${tipo} ${rot} ${s} a due ${it.id}`, items, { op: "cambia", id: it.id, doppia: it.doppia !== true }, () => spunta(trova(it.id), it.doppia !== true));
        prova(`${tipo} ${rot} ${s} togli ${it.id}`, items, { op: "togli", id: it.id }, () => { A.selSet = { [it.id]: true }; A.sel = it.id; A.deleteSel(); });
      }
    }
    if (tipo !== "corno") for (const [a, b] of [[`${B} 2`, `${B} 1`], [`${B} 1`, `${B} 2`], ["Anna", "Marco"]]) {
      prova(`${tipo} ${rot} nomi scritti ${a}/${b}`, [E("i1", tipo, 0, rot, due(`${B} 1`, `${B} 2`, { primoSx: true }))], { op: "cambia", id: "i1", etichetta: a, etichetta2: b },
        () => { const it = trova("i1"); it.label = a; delete it.nomeAuto; A.primoDxSegue(it); it.label2 = b; A.primoDxSegue(it); });
    }
  }
  for (const [tipo, B] of [["violapost", "Viola"], ["violoncello", "Violoncello"], ["contrabbasso", "Contrabbasso"]]) {
    /* una coppia NUOVA dal catalogo (la posa e poi la spunta «a due»), in una sezione di singoli, di coppie 2-1 e di coppie 1-2 di prima */
    for (const [s, items] of Object.entries({ sole: [E("i1", tipo, 0, 0, { label: `${B} 1` })], nuove: [E("i1", tipo, 0, 0, due(`${B} 2`, `${B} 1`, { primoDx: true }))], vecchie: [E("i1", tipo, 0, 0, due(`${B} 1`, `${B} 2`))] }))
      prova(`${tipo} posa a due ${s}`, items, { op: "aggiungi", tipo, doppia: true, x: 900, y: 300 }, () => { spunta(A.addItem(tipo, { x: 900, y: 300 }, true), true); });
  }
  /* violini col nome a intervallo: la rinumerazione lo conserva */
  const V = (id, k, label, over = {}) => ({ id, type: "vlnpost", vsec: 1, x: 200 + k * 220, y: 700, rot: 0, w: 100, d: 115, sedia: true, leggio: true, label, ...over });
  for (const nomi of ["3-4", "4-3"]) prova("violini intervallo " + nomi, [V("i1", 0, "Violino I 1"), V("i2", 1, "Violino I " + nomi, { doppia: true, sep: 90, w: 175, label2: "" }), V("i3", 2, "Violino I 5")], { op: "togli", id: "i1" }, () => { A.selSet = { i1: true }; A.sel = "i1"; A.deleteSel(); });
  const e = motore(casi.map(({ scena, operazioni }) => ({ scena, operazioni })));
  if (!e) return null;
  const diversi = [];
  casi.forEach((c, i) => {
    if (!e[i].ok) { if (e[i].errori[0].codice !== "senza_effetto") diversi.push(c.nome + ": " + JSON.stringify(e[i].errori)); return; }
    /* l'id di un elemento nuovo lo dà ciascuno a modo suo */
    const senzaId = (L) => JSON.stringify(c.operazioni[0].op === "aggiungi" ? L.map((x) => x.slice(1)) : L);
    const m = senzaId(e[i].stato.items.map(segni)), a = senzaId(c.dopo);
    if (m !== a) diversi.push(c.nome + ": app " + a + " · motore " + m);
  });
  return { casi: casi.length, diversi };
}
