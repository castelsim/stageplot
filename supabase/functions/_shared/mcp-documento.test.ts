import { assert, assertEquals } from "jsr:@std/assert@1";
import { CATALOGO, type Catalogo, cercaTipi, costruisciDocumento, LIMITI, linkProgetto, pulisciTesto, tipoSoloLettura, versoARot0 } from "./mcp-documento.ts";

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
  assert(e.avvisi[0].includes("has no option"));
  assert(no({ titolo: "x", elementi: [el({ sedia: "si" })] }).includes("true or false"));
});

Deno.test("misure: w e d solo sui tipi ridimensionabili, nei limiti; sugli altri tenute le misure di serie con un avviso", () => {
  const e = ok({ titolo: "x", elementi: [{ tipo: "pedana", x: 500, y: 300, w: 600.4, d: 150 }, el({ w: 999, d: 999 })] });
  const it = e.documento.variants[0].state.items as Record<string, unknown>[];
  assertEquals([it[0].w, it[0].d, it[0].h, it[0].label], [600, 150, 40, ""]);
  assertEquals([it[1].w, it[1].d], [100, 115]);
  assertEquals(e.avvisi.length, 1);
  assert(no({ titolo: "x", elementi: [{ tipo: "pedana", x: 500, y: 300, w: 5, d: 100 }] }).includes("between 10 and 3000"));
  assert(no({ titolo: "x", elementi: [{ tipo: "pedana", x: 500, y: 300, w: "a" as unknown as number }] }).includes("between 10 and 3000"));
});

Deno.test("rifiuti: titolo, palco, elenco, tipo sconosciuto, numeri non finiti, fuori dal palco; nessun progetto a metà", () => {
  assert(no({ titolo: "" }).includes("titolo"));
  assert(no({ titolo: "x".repeat(LIMITI.titolo + 1) }).includes("120"));
  assert(no({ titolo: "x", palco: { w: 100, d: 800 } }).includes("palco"));
  assert(no({ titolo: "x", palco: { w: NaN, d: 800 } }).includes("palco"));
  assert(no({ titolo: "x", palco: "grande" as unknown as { w: number } }).includes("palco"));
  assert(no({ titolo: "x", palco: { w: 99999, d: 800 } }).includes("palco"));
  assert(no({ titolo: "x", elementi: "no" }).includes("list"));
  assert(no({ titolo: "x", elementi: [null] }).includes("object"));
  assert(no({ titolo: "x", elementi: [{ tipo: "inesistente", x: 1, y: 1 }] }).includes("unknown"));
  assert(no({ titolo: "x", elementi: [{ x: 1, y: 1 }] }).includes("unknown"));
  for (const x of [NaN, Infinity, "5", null]) assert(no({ titolo: "x", elementi: [el({ x })] }).includes("x and y"));
  assert(no({ titolo: "x", elementi: [el({ rot: "dritto" })] }).includes("rot"));
  assert(no({ titolo: "x", palco: { w: 1000, d: 800 }, elementi: [el({ x: 1001 })] }).includes("outside the"));
  assert(no({ titolo: "x", palco: { w: 1000, d: 800 }, elementi: [el({ y: -1 })] }).includes("outside the"));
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
    assert(no({ titolo: "x", elementi: [{ tipo, x: 1, y: 1 }] }).includes("unknown"), tipo);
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
  assertEquals(Object.keys(v).sort().filter((k) => !["opzioni", "ridimensionabile", "avvertenza", "parti", "di", "zona", "a_rot_0"].includes(k)), ["categoria", "d", "nome", "nome_en", "tipo", "w"]);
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

// ── L4d1 (21/12/2026): tipi composti. Le misure vere sono provate dai motori in engines.test.mjs; qui la logica del costruttore ──
const P = { w: 2000, d: 1500 };
const dist = (o: Record<string, unknown>[]) => ok({ titolo: "x", palco: P, elementi: o }, CATALOGO).documento.variants[0].state.items as Record<string, unknown>[];
const rifiuta = (o: Record<string, unknown>[]): string => {
  const e = costruisciDocumento({ titolo: "x", palco: P, elementi: o }, CATALOGO);
  assert(!e.ok, "doveva essere rifiutato: " + JSON.stringify(o));
  return e.ok ? "" : e.dettagli.join(" | ");
};

Deno.test("L4d1: batteria — parti omesse = pezzi di serie; parti date = misure dalla tabella; parti sbagliate rifiutate", () => {
  const [a] = dist([{ tipo: "batteria", x: 500, y: 500 }]);
  assertEquals([a.w, a.d], [CATALOGO.batteria.serie.w, CATALOGO.batteria.serie.d]);
  assertEquals((a.parts as Record<string, unknown>).toms, 2);
  const [b] = dist([{ tipo: "batteria", x: 500, y: 500, parti: { kick2: true } }]);
  assert((b.w as number) > (a.w as number) && (b.d as number) > (a.d as number), "doppia cassa: ingombro maggiore");
  assertEquals((b.parts as Record<string, unknown>).kick2, true);
  assertEquals((b.parts as Record<string, unknown>).toms, 2);   // le altre parti restano di serie
  assert(rifiuta([{ tipo: "batteria", x: 500, y: 500, parti: { toms: 9 } }]).includes("parti.toms"));
  assert(rifiuta([{ tipo: "batteria", x: 500, y: 500, parti: { tomtom: 1 } }]).includes("unknown part"));
  assert(rifiuta([{ tipo: "timpani", x: 500, y: 500, parti: { layout: "cerchio" } }]).includes("parti.layout"));
  assert(rifiuta([{ tipo: "batteria", x: 500, y: 500, parti: [1] }]).includes("object"));
});

Deno.test("L4d1: le parti non si condividono tra elementi (nessun riferimento comune alla serie del catalogo)", () => {
  const [a, b] = dist([{ tipo: "timpani", x: 500, y: 500 }, { tipo: "timpani", x: 900, y: 500, parti: { count: 4 } }]);
  assertEquals((a.parts as Record<string, unknown>).count, 2);
  assertEquals((b.parts as Record<string, unknown>).count, 4);
  assertEquals((CATALOGO.timpani.serie.parts as Record<string, unknown>).count, 2);
  assert(a.parts !== CATALOGO.timpani.serie.parts);
});

Deno.test("L4d1: chitarrista con pedaliera — nasce con l'ingombro con cui la apre l'editor (88×150, dal 27/12/2026); opzione non ammessa ignorata con avviso", () => {
  const [a, b] = dist([{ tipo: "gtstand", x: 500, y: 500 }, { tipo: "gtstand", x: 900, y: 500, pedaliera: true }]);
  assertEquals([a.w, a.d, b.w, b.d], [88, 87, 88, 150], "stesse misure che normalizeState dà all'apertura (C1 rilettura PR #352): prima l'editor le correggeva solo dopo");
  const mis = (o: Record<string, unknown>) => { const [e] = dist([{ tipo: "bassstand", x: 500, y: 500, ...o }]); return [e.w, e.d]; };
  assertEquals([mis({ pedaliera: true }), mis({ pedaliera: true, sedia: true }), mis({ pedaliera: true, sedia: false }), mis({ sedia: false })], [[110, 150], [110, 150], [111, 122], [111, 51]], "sedia non dichiarata = seduto, come nell'app; sedia: false = figura in piedi (P3), col suo ingombro");
  assertEquals(b.pedaliera, true);
  const e = ok({ titolo: "x", palco: P, elementi: [{ tipo: "arpa", x: 500, y: 500, pedaliera: true }] }, CATALOGO);
  assert(e.avvisi.some((v) => v.includes("pedaliera")));
});

Deno.test("L4d1: DI box dello strumento — elemento legato, ruotato con lo strumento, togliibile; il tetto conta anche le DI", () => {
  const it = dist([{ tipo: "tastiera", x: 500, y: 500, rot: 90 }, { tipo: "stagepiano", x: 900, y: 500 }]);
  assertEquals(it.map((x) => x.type), ["tastiera", "dimono", "stagepiano", "dimono"]);
  assertEquals([it[0].diId, it[1].diFor, it[1].label, it[3].label], [it[1].id, it[0].id, "DI 1", "DI 2"]);
  const off = CATALOGO.tastiera.di!.off;
  assertEquals([it[1].x, it[1].y], [Math.round(500 - off[1]), Math.round(500 + off[0])]);   // rot 90: (x,y) → (-y, x)
  const [s] = dist([{ tipo: "tastiera", x: 500, y: 500, di: false }]);
  assertEquals(s.diId, undefined);
  const e = ok({ titolo: "x", palco: P, elementi: [{ tipo: "vlnpost", x: 500, y: 500, di: true }] }, CATALOGO);
  assert(e.avvisi.some((v) => v.includes("DI box")));
  const troppi = Array.from({ length: 160 }, (_, i) => ({ tipo: "tastiera", x: 100 + (i % 40) * 40, y: 100 + Math.floor(i / 40) * 40 }));
  const r = costruisciDocumento({ titolo: "x", palco: P, elementi: troppi }, CATALOGO);
  assert(!r.ok && r.dettagli.join().includes("DI box"));
});

Deno.test("L4d1: miczone — intorno e punti; punti fuori dal palco, intorno a elementi che non ci sono, zona senza dati: rifiutati", () => {
  const els = [{ tipo: "vlnpost", x: 800, y: 600, rot: 180 }, { tipo: "vlnpost", x: 950, y: 600, rot: 180 }, { tipo: "violapost", x: 1100, y: 620, rot: 160 }];
  const it = dist([...els, { tipo: "miczone", intorno: [0, 1, 2], etichetta: "Archi" }, { tipo: "miczone", punti: [[300, 300], [500, 300], [500, 500]] }]);
  const z = it.filter((x) => x.type === "miczone");
  assertEquals(z.length, 2);
  assertEquals(z[0].label, "Archi");
  assert((z[0].pts as number[][]).length >= 4);
  assert(z[0].zcol !== z[1].zcol, "colori diversi");
  const pts = z[1].pts as number[][];
  assertEquals(z[1].w, Math.max(...pts.map((p) => p[0])) - Math.min(...pts.map((p) => p[0])));
  assert(rifiuta([{ tipo: "miczone", punti: [[100, 100], [2500, 100], [500, 500]] }]).includes("outside the"));
  assert(rifiuta([{ tipo: "miczone", punti: [[100, 100], [200, 200], [300, 300]] }]).includes("collinear"));
  assert(rifiuta([{ tipo: "miczone", punti: [[1, 1], [2, 2]] }]).includes("punti"));
  assert(rifiuta([{ tipo: "miczone", intorno: [0] }]).includes("described before"));
  assert(rifiuta([{ tipo: "miczone", intorno: [5, 6] }, { tipo: "vlnpost", x: 1, y: 1 }]).includes("described before"));
  assert(rifiuta([{ tipo: "miczone" }]).includes("intorno"));
});

Deno.test("L4d1: miczone intorno a elementi sul bordo — i punti restano nel palco", () => {
  const it = dist([{ tipo: "vlnpost", x: 30, y: 30 }, { tipo: "vlnpost", x: 180, y: 40 }, { tipo: "violapost", x: 100, y: 200 }, { tipo: "miczone", intorno: [0, 1, 2] }]);
  const z = it[3];
  for (const p of z.pts as number[][]) {
    const ax = (z.x as number) + p[0], ay = (z.y as number) + p[1];
    assert(ax >= -1 && ay >= -1 && ax <= P.w + 1 && ay <= P.d + 1, `punto fuori: ${ax},${ay}`);
  }
});

Deno.test("L4d1: tipi_elemento porta le avvertenze, le parti e la DI; il catalogo nuovo ha le avvertenze di ogni tipo L4d1", () => {
  const b = cercaTipi("batteria").find((v) => v.tipo === "batteria")!;
  assert(b.avvertenza && b.parti && b.parti.some((p) => p.chiave === "toms"));
  assert(cercaTipi("stage piano").find((v) => v.tipo === "stagepiano")!.di);
  assert(cercaTipi("zona").some((v) => v.tipo === "miczone" && v.zona));
  for (const k of ["batteria", "timpani", "arpa", "grancoda", "stagepiano", "tastiera", "gtstand", "gtacustica", "bassstand", "schermo", "miczone"]) assert(CATALOGO[k]?.avvertenza, "manca l'avvertenza: " + k);
});

Deno.test("C2: il testo libero è una forma con forma:\"testo\" (200×70, testo in etichetta); testo e podiosp non sono tipi; figura sconosciuta rifiutata", () => {
  const [t, c] = dist([{ tipo: "forma", forma: "testo", x: 500, y: 500, etichetta: "Ingresso" }, { tipo: "forma", forma: "circle", x: 900, y: 500, w: 100, d: 100 }]);
  assertEquals([t.type, t.shape, t.w, t.d, t.label], ["forma", "testo", 200, 70, "Ingresso"]);
  assertEquals([c.shape, c.w, c.d], ["circle", 100, 100]);
  assert(!CATALOGO.testo && !CATALOGO.podiosp);
  assert(rifiuta([{ tipo: "forma", forma: "triangolo", x: 1, y: 1 }]).includes("forma must be one of"));
  assert(rifiuta([{ tipo: "testo", x: 1, y: 1 }]).includes("read-only type")); // C7: `testo` esiste nell'app (progetti salvati) ma non si crea: messaggio «solo lettura»
  assert(rifiuta([{ tipo: "inventato_zz", x: 1, y: 1 }]).includes("unknown"));
  assert(cercaTipi("forma").find((v) => v.tipo === "forma")!.forme!.includes("testo"));
});

Deno.test("D3: senza ricerca l'elenco è compatto (niente avvertenze né parti); con ricerca c'è tutto", () => {
  const tutti = cercaTipi("");
  assert(tutti.every((v) => !v.avvertenza && !v.parti && !v.di && !v.zona));
  assert(JSON.stringify(tutti).length < 20000, "elenco compatto troppo grande: " + JSON.stringify(tutti).length);
  assert(cercaTipi("batteria").find((v) => v.tipo === "batteria")!.parti);
});

Deno.test("tipi_elemento: «testo», «scritta», «label», «text» portano a `forma` (testo libero); «etichetta» resta fuori (ambigua), le altre ricerche invariate", () => {
  for (const q of ["testo", "scritta", "label", "text", "Testo", "testo libero"]) {
    assertEquals(cercaTipi(q).map((v) => v.tipo), ["forma"], `«${q}» deve dare solo forma`);
  }
  assert(cercaTipi("testo")[0].forme?.includes("testo"), "la forma porta la figura «testo»");
  assertEquals(cercaTipi("etichetta"), [], "«etichetta» è ambigua (ogni elemento ha la sua): non è un sinonimo");
  assertEquals(cercaTipi("tavolo testo"), [], "tutte le parole devono corrispondere");
  assert(cercaTipi("forma").some((v) => v.tipo === "forma"));
  assert(cercaTipi("violino").every((v) => v.tipo !== "forma"), "i sinonimi non sporcano le altre ricerche");
});

// ── U2 (23/12/2026): nomi inglesi, ricerca in inglese, ordine delle corrispondenze ──
Deno.test("U2: ogni tipo del catalogo ha `nome_en` (dal dizionario dell'app) e la ricerca lo trova", () => {
  for (const [k, t] of Object.entries(CATALOGO)) assert(typeof t.nome_en === "string" && t.nome_en.length > 0, k + " senza nome_en");
  assertEquals(cercaTipi("violoncello")[0].nome_en, "Cello");
  const compatto = cercaTipi("");
  assert(compatto.every((v) => v.nome_en));
});

Deno.test("U2: 15 parole inglesi trovano il tipo giusto (cerca)", () => {
  const casi: [string, string][] = [
    ["double bass", "contrabbasso"], ["drums", "batteria"], ["drum kit", "batteria"], ["grand piano", "grancoda"], ["music stand", "leggio"],
    ["monitor wedge", "wedge"], ["drummer", "batteristaR"], ["cello", "violoncello"], ["violin", "vlnpost"], ["tenor sax", "saxtenore"],
    ["saxophone", "saxtenore"], ["singer", "cantante"], ["conductor", "direttore"], ["upright piano", "pianoverticale"], ["microphone", "astamic"],
  ];
  for (const [q, tipo] of casi) {
    const r = cercaTipi(q).map((v) => v.tipo);
    assert(r.includes(tipo), `«${q}» non trova ${tipo}: ${r.slice(0, 8).join(", ")}`);
  }
  // le parole più specifiche portano in testa il tipo giusto
  assertEquals(cercaTipi("double bass")[0].tipo, "contrabbasso");
  assertEquals(cercaTipi("grand piano")[0].tipo, "grancoda");
  assertEquals(cercaTipi("music stand")[0].tipo, "leggio");
  assertEquals(cercaTipi("monitor wedge")[0].tipo, "wedge");
});

Deno.test("U2: cerca «batteria» mette in testa le corrispondenze esatte (batteria, poi batteristaR), il resto dopo", () => {
  const r = cercaTipi("batteria").map((v) => v.tipo);
  assertEquals(r[0], "batteria");
  assert(r.indexOf("batteristaR") > 0 && r.indexOf("batteristaR") <= 3, "batteristaR in testa: " + r.slice(0, 6).join(", "));
  assert(r.indexOf("batteristaR") < r.indexOf("conga"), "le percussioni di sola categoria vengono dopo");
  // un nome esatto in inglese vale come in italiano
  assertEquals(cercaTipi("Drum kit")[0].tipo, "batteria");
});

Deno.test("U2: `cerca` con più termini separati da virgola = una ricerca per termine, risultati uniti senza doppioni", () => {
  const r = cercaTipi("grand piano, double bass, drums, tenor sax, wedge").map((v) => v.tipo);
  for (const t of ["grancoda", "contrabbasso", "batteria", "saxtenore", "wedge"]) assert(r.includes(t), t + " manca: " + r.join(","));
  assertEquals(new Set(r).size, r.length, "doppioni");
  assert(r.length <= 60);
  assertEquals(cercaTipi("grand piano,").map((v) => v.tipo), cercaTipi("grand piano").map((v) => v.tipo), "una virgola finale non cambia nulla");
});

Deno.test("tappeto senza etichetta: nessun nome sul disegno (sopra ci sta chi suona); con l'etichetta resta quella", () => {
  const c = costruisciDocumento({ titolo: "x", palco: { w: 800, d: 600 }, elementi: [{ tipo: "tappeto", x: 400, y: 300 }, { tipo: "tappeto", x: 400, y: 300, etichetta: "Rug" }] });
  assert(c.ok);
  const L = (c.documento.variants[0].state.items as { label: string }[]).map((i) => i.label);
  assertEquals(L, ["", "Rug"]);
});

Deno.test("viole, violoncelli e contrabbassi a due senza etichetta: «Viola 2-1», poi il numero dopo; gli altri come prima", () => {
  const r = costruisciDocumento({ titolo: "x", palco: { w: 1200, d: 800 }, elementi: [{ tipo: "violapost", x: 300, y: 300, doppia: true }, { tipo: "violapost", x: 600, y: 300 }, { tipo: "violoncello", x: 900, y: 300, doppia: true }, { tipo: "contrabbasso", x: 300, y: 600, doppia: true }] });
  assert(r.ok);
  assertEquals((r.documento.variants[0].state.items as Record<string, unknown>[]).map((i) => i.label), ["Viola 2-1", "Viola 3", "Violoncello 2-1", "Contrabbasso 2-1"]);
  const sx = costruisciDocumento({ titolo: "x", palco: { w: 1200, d: 800 }, elementi: [{ tipo: "violapost", x: 300, y: 300, rot: 300, doppia: true }, { tipo: "violapost", x: 500, y: 300, rot: -40, doppia: true, etichetta: "Viola 3-4" }, { tipo: "violapost", x: 900, y: 300, rot: 40, doppia: true, etichetta: "Viola 5-6" }, { tipo: "vlnpost", x: 700, y: 500, rot: 300, doppia: true, etichetta: "Violino I 1-2" }] });
  assert(sx.ok);
  assertEquals((sx.documento.variants[0].state.items as Record<string, unknown>[]).map((i) => [i.label, i.primoSx ?? false]), [["Viola 1-2", true], ["Viola 3-4", true], ["Viola 5-6", false], ["Violino I 1-2", false]], "a sinistra 1-2, col segno");
});

Deno.test("cassa di sala: `topattivo` si crea con le chiavi dell'app (misure, nome «Diffusore N»), a rot 0 guarda il pubblico e si trova cercando PA, cassa o speaker", () => {
  const [a, b] = dist([{ tipo: "topattivo", x: 60, y: 750 }, { tipo: "topattivo", x: 1140, y: 750, rot: 20 }]);
  assertEquals([a.type, a.w, a.d, a.rot, a.label, b.label, b.rot], ["topattivo", 90, 90, 0, "Diffusore 1", "Diffusore 2", 20]);
  assert(!tipoSoloLettura("topattivo"));
  assertEquals(versoARot0("topattivo"), "pubblico", "il fronte della cassa è +y (app anelloRot)");
  for (const q of ["PA", "cassa", "speaker", "diffusore"]) assert(cercaTipi(q).some((v) => v.tipo === "topattivo"), `cercando «${q}»: ${cercaTipi(q).slice(0, 6).map((v) => v.tipo)}`);
});

Deno.test("nomi: «Cor 1» chiesto porta nomeFisso (l'editor non lo riscrive); un nome qualsiasi o quello di serie no", () => {
  const r = costruisciDocumento({ titolo: "x", palco: { w: 1200, d: 800 }, elementi: [
    { tipo: "corno", x: 200, y: 300, etichetta: "Cor 1" }, { tipo: "corno", x: 400, y: 300, etichetta: "Corno di prova" }, { tipo: "corno", x: 600, y: 300 }, { tipo: "conga", x: 800, y: 300, etichetta: "Conga 1" },
  ] });
  if (!r.ok) throw new Error(r.dettagli.join("; "));
  const items = r.documento.variants[0].state.items as Record<string, unknown>[];
  assertEquals(items.map((i) => [i.label, i.nomeFisso]), [["Cor 1", true], ["Corno di prova", undefined], ["Corno 3", undefined], ["Conga 1", undefined]]);
});
