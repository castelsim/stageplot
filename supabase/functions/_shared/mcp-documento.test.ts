import { assert, assertEquals } from "jsr:@std/assert@1";
import { CATALOGO, type Catalogo, cercaTipi, costruisciDocumento, LIMITI, linkProgetto, pulisciTesto } from "./mcp-documento.ts";

// Server MCP: il costruttore del documento. Puro, senza rete. Dati inventati.
const T0 = { nome: "Violino", cat: "Orchestra", numerato: "Violino", opzioni: ["sedia", "leggio"], serie: { w: 100, d: 115, sedia: true, leggio: true } };
const PEDANA = { nome: "Pedana", cat: "Palco e strutture", ridimensionabile: true as const, etichetta: "", serie: { w: 200, d: 100, h: 40 } };
const FINTO: Catalogo = { vln: T0, pedana: PEDANA, asta: { nome: "Asta", cat: "Microfoni e DI", etichetta: "Asta", serie: { w: 38, d: 52 } } };
const el = (o: Record<string, unknown> = {}) => ({ tipo: "vln", x: 500, y: 300, ...o });
const ok = (o: Parameters<typeof costruisciDocumento>[0], c: Catalogo = FINTO) => {
  const e = costruisciDocumento(o, c);
  if (!e.ok) throw new Error("atteso ok: " + JSON.stringify(e));
  return e;
};
const no = (o: Parameters<typeof costruisciDocumento>[0], c: Catalogo = FINTO) => {
  const e = costruisciDocumento(o, c);
  if (e.ok) throw new Error("atteso rifiuto");
  return e.dettagli.join(" | ");
};

Deno.test("un progetto vuoto: busta, una scena, palco di serie 1200×800, marcatore del generatore", () => {
  const e = ok({ titolo: "  Prova  " });
  assertEquals(e.titolo, "Prova");
  const d = e.documento;
  assertEquals([d._doc, d.active, d.variants.length], [1, "V1", 1]);
  const st = d.variants[0].state as Record<string, unknown>;
  assertEquals(st.stage, { w: 1200, d: 800, blocks: [{ x: 0, y: 0, w: 1200, d: 800 }] });
  assertEquals([st.items, st.inputs, st.outputs, st._generatore, st.titolo], [[], [], [], "mcp", "Prova"]);
});

Deno.test("ogni elemento porta id, tipo, posizione arrotondata, rotazione normalizzata e le misure di serie del catalogo", () => {
  const e = ok({ titolo: "x", palco: { w: 1000, d: 800 }, elementi: [el({ x: 100.6, y: 200.4, rot: -90 }), el({ rot: 450 }), { tipo: "asta", x: 0, y: 800 }] });
  const it = (e.documento.variants[0].state.items as Record<string, unknown>[]);
  assertEquals(it[0], { id: "i1", type: "vln", x: 101, y: 200, rot: 270, w: 100, d: 115, sedia: true, leggio: true, label: "Violino 1" });
  assertEquals([it[1].rot, it[1].label, it[1].id], [90, "Violino 2", "i2"]);
  assertEquals([it[2].w, it[2].d, it[2].label, it[2].x, it[2].y], [38, 52, "Asta", 0, 800]);
  assertEquals(new Set(it.map((x) => x.id)).size, it.length);
});

Deno.test("etichette: quella data vince, ripulita da caratteri di controllo e tagliata; il nome progressivo continua", () => {
  const brutta = "Anna\u0007\nRossi" + "x".repeat(200);
  const e = ok({ titolo: "x", elementi: [el({ etichetta: brutta }), el()] });
  const it = e.documento.variants[0].state.items as Record<string, unknown>[];
  assertEquals((it[0].label as string).length, LIMITI.etichetta);
  assert(!new RegExp("[\u0000-\u001f\u2028]").test(it[0].label as string));
  assertEquals(it[1].label, "Violino 2");
  assertEquals(pulisciTesto("a\tb\n c", 10), "a b c");
});

Deno.test("opzioni: sedia e leggio solo dove il catalogo le ammette; altrove ignorate con un avviso", () => {
  const e = ok({ titolo: "x", elementi: [el({ sedia: false, leggio: false }), { tipo: "asta", x: 10, y: 10, sedia: true }] });
  const it = e.documento.variants[0].state.items as Record<string, unknown>[];
  assertEquals([it[0].sedia, it[0].leggio], [false, false]);
  assertEquals("sedia" in it[1], false);
  assertEquals(e.avvisi.length, 1);
  assert(e.avvisi[0].includes("asta"));
  assert(no({ titolo: "x", elementi: [el({ sedia: "si" })] }).includes("vero o falso"));
});

Deno.test("misure: w e d solo sui tipi ridimensionabili, nei limiti; sugli altri tenute le misure di serie con un avviso", () => {
  const e = ok({ titolo: "x", elementi: [{ tipo: "pedana", x: 500, y: 300, w: 600.4, d: 150 }, el({ w: 999, d: 999 })] });
  const it = e.documento.variants[0].state.items as Record<string, unknown>[];
  assertEquals([it[0].w, it[0].d, it[0].h, it[0].label], [600, 150, 40, ""]);
  assertEquals([it[1].w, it[1].d], [100, 115]);
  assertEquals(e.avvisi.length, 1);
  assert(no({ titolo: "x", elementi: [{ tipo: "pedana", x: 500, y: 300, w: 5, d: 100 }] }).includes("fra 10 e 3000"));
  assert(no({ titolo: "x", elementi: [{ tipo: "pedana", x: 500, y: 300, w: "a" as unknown as number }] }).includes("fra 10 e 3000"));
});

Deno.test("rifiuti: titolo, palco, elenco, tipo sconosciuto, numeri non finiti, fuori dal palco; nessun progetto a metà", () => {
  assert(no({ titolo: "" }).includes("titolo"));
  assert(no({ titolo: "x".repeat(LIMITI.titolo + 1) }).includes("120"));
  assert(no({ titolo: "x", palco: { w: 100, d: 800 } }).includes("palco"));
  assert(no({ titolo: "x", palco: { w: NaN, d: 800 } }).includes("palco"));
  assert(no({ titolo: "x", palco: "grande" as unknown as { w: number } }).includes("palco"));
  assert(no({ titolo: "x", palco: { w: 99999, d: 800 } }).includes("palco"));
  assert(no({ titolo: "x", elementi: "no" }).includes("elenco"));
  assert(no({ titolo: "x", elementi: [null] }).includes("oggetto"));
  assert(no({ titolo: "x", elementi: [{ tipo: "inesistente", x: 1, y: 1 }] }).includes("sconosciuto"));
  assert(no({ titolo: "x", elementi: [{ x: 1, y: 1 }] }).includes("sconosciuto"));
  for (const x of [NaN, Infinity, "5", null]) assert(no({ titolo: "x", elementi: [el({ x })] }).includes("x e y"));
  assert(no({ titolo: "x", elementi: [el({ rot: "dritto" })] }).includes("rot"));
  assert(no({ titolo: "x", palco: { w: 1000, d: 800 }, elementi: [el({ x: 1001 })] }).includes("fuori dal palco"));
  assert(no({ titolo: "x", palco: { w: 1000, d: 800 }, elementi: [el({ y: -1 })] }).includes("fuori dal palco"));
  // un solo elemento sbagliato fa rifiutare tutto, e li dice (al massimo 12)
  const molti = Array.from({ length: 30 }, () => ({ tipo: "no", x: 1, y: 1 }));
  const e = costruisciDocumento({ titolo: "x", elementi: molti }, FINTO);
  assert(!e.ok && e.dettagli.length === 12);
});

Deno.test("tetto di 300 elementi; 300 vanno bene", () => {
  assert(no({ titolo: "x", elementi: Array.from({ length: 301 }, () => el()) }).includes("300"));
  assertEquals(ok({ titolo: "x", elementi: Array.from({ length: 300 }, () => el()) }).creati, 300);
});

Deno.test("nomi di tipo pericolosi (prototype, constructor, __proto__) non sono tipi", () => {
  for (const tipo of ["__proto__", "constructor", "toString", "hasOwnProperty", "prototype"]) {
    assert(no({ titolo: "x", elementi: [{ tipo, x: 1, y: 1 }] }).includes("sconosciuto"), tipo);
  }
  assertEquals(({} as Record<string, unknown>).polluted, undefined);
});

Deno.test("il catalogo vero: ricerca per nome, categoria e sinonimo; senza ricerca tutto; le voci non portano il resto", () => {
  assert(Object.keys(CATALOGO).length >= 90);
  const vn = cercaTipi("violino");
  assert(vn.some((v) => v.tipo === "vlnpost"), JSON.stringify(vn));
  assert(cercaTipi("monitor").some((v) => v.tipo === "wedge"));
  assertEquals(cercaTipi("").length, Object.keys(CATALOGO).length);
  assertEquals(cercaTipi("zzzz-niente"), []);
  assert(cercaTipi("a", CATALOGO, 5).length <= 5);
  const v = cercaTipi("violoncello")[0];
  assertEquals(Object.keys(v).sort().filter((k) => !["opzioni", "ridimensionabile"].includes(k)), ["categoria", "d", "nome", "tipo", "w"]);
});

Deno.test("il catalogo vero: un quartetto d'archi costruito con le chiavi del catalogo", () => {
  const e = ok({ titolo: "Quartetto", palco: { w: 1000, d: 800 }, elementi: [
    { tipo: "vlnpost", x: 400, y: 300, rot: 180 }, { tipo: "vlnpost", x: 500, y: 300, rot: 180 },
    { tipo: "violapost", x: 600, y: 300, rot: 180 }, { tipo: "violoncello", x: 700, y: 300, rot: 180, leggio: true }] }, CATALOGO);
  const it = e.documento.variants[0].state.items as Record<string, unknown>[];
  assertEquals(it.map((x) => x.label), ["Violino 1", "Violino 2", "Viola 1", "Violoncello 1"]);
  assertEquals(it[0].sedia, true);
});

Deno.test("il link apre il progetto nell'editor", () => {
  assertEquals(linkProgetto("5d0c0000-0000-4000-8000-000000000000"), "https://stageplot.it/app/?p=5d0c0000-0000-4000-8000-000000000000");
});
