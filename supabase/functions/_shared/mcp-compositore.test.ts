import { controlla } from "./mcp-controlli.ts";
import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { type Deps, gestisciMcp } from "./mcp-server.ts";
import { buildOrchestraOut, componiFormazione, PRESET_ID, strContaClash } from "./mcp-compositore.ts";
import { costruisciDocumento } from "./mcp-documento.ts";

// L4d2 (25/12/2026): il compositore di archi e orchestra e lo strumento `componi_formazione`. Database finto, dati inventati.
// I confronti con i builders VERI dell'app (posizioni a ≤ 1 cm, conti) stanno in test/engines.test.mjs («compositore GOLD»): qui le regole in sé e la strada del server.
const CHIAVE = "spk_" + "ab12".repeat(16);
const URL_MCP = "https://funzioni.example.invalid/functions/v1/mcp";
const ID = "5d0c0000-0000-4000-8000-000000000000";
const salvate: unknown[] = [];
const deps = { creaProgetto: (_c: string, _t: string, doc: unknown) => { salvate.push(doc); return Promise.resolve({ ok: true, id: ID, titolo: "Prova", aggiornato_il: "2026-12-25T10:00:00Z" }); } } as unknown as Deps;
const post = (corpo: unknown) => new Request(URL_MCP, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer " + CHIAVE }, body: JSON.stringify(corpo) });
// deno-lint-ignore no-explicit-any -- messaggio JSON-RPC letto a pezzi dal test
async function leggi(r: Response): Promise<any> { const t = await r.text(); const riga = t.split("\n").find((l) => l.startsWith("data:")); return JSON.parse(riga ? riga.slice(5) : t); }
const chiama = (nome: string, args: Record<string, unknown>) => ({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: nome, arguments: args } });
// deno-lint-ignore no-explicit-any -- risposta dello strumento
const esito = async (nome: string, args: Record<string, unknown>): Promise<any> => (await leggi(await gestisciMcp(post(chiama(nome, args)), deps))).result;

const COMPLETA = { risposte: { ascolti: "mixer_per_postazione", microfoni: "dpa_concertino" } };
const archi = (v1: number, v2: number, vle: number, vc: number, cb: number) => ({ archi: { v1, v2, vle, vc, cb } });

Deno.test("L4d2 componi_formazione: sola lettura, risposta strutturata; gli elementi passano UGUALI a crea_progetto senza errori e senza avvisi di formato", async () => {
  const r = await esito("componi_formazione", { tipo: "orchestra", palco: { w: 2400, d: 2200 }, preset: "camera", ...COMPLETA });
  assertEquals(r.isError, undefined, JSON.stringify(r.content));
  const d = r.structuredContent;
  assertEquals(d.provvisoria, false);
  assertEquals(d.controllo.errori, 0);
  assertEquals(d.palco_usato, { w: 2400, d: 2200 });
  salvate.length = 0;
  const c = await esito("crea_progetto", { titolo: "Prova", palco: d.palco_usato, elementi: d.elementi });
  assertEquals(c.isError, undefined, JSON.stringify(c.content));
  assertEquals(c.structuredContent.stato, "ok", JSON.stringify(c.structuredContent.controllo));
  assertEquals(c.structuredContent.avvisi, undefined, "nessun avviso di formato sugli elementi composti");
  assertEquals(salvate.length, 1);
});

Deno.test("L4d2 componi_formazione: richiesta non valida = errore dello strumento, e non crea né chiama il database", async () => {
  salvate.length = 0;
  const r = await esito("componi_formazione", { tipo: "archi", palco: { w: 5, d: 5 } });
  assertEquals(r.isError, true);
  assertStringIncludes(JSON.stringify(r.content), "palco");
  assertEquals(salvate.length, 0);
  // sezione sconosciuta: lo schema dello strumento la scarta; il modulo, chiamato direttamente, la rifiuta con il nome
  const m = componiFormazione({ tipo: "archi", organico: { archi: { xx: 1 } as never } });
  assert(!m.ok && m.dettagli.some((x) => /xx/.test(x)));
});

Deno.test("L4d2 quartetto: 4 postazioni singole e coppia stereo, SENZA podio di serie (6 esecutori o meno non hanno direttore), sul palco 6×4 chiesto; mai doppie", () => {
  const n = componiFormazione({ tipo: "quartetto_archi", palco: { w: 600, d: 400 } });
  assert(n.ok);
  assertEquals(n.palco_usato, { w: 600, d: 400 });
  assert(!n.elementi.some((x) => x.tipo === "podio" || x.tipo === "direttore") && n.assunzioni.some((a) => a.id === "senza_direttore"));
  assertEquals(n.provvisoria, true, "senza ascolti resta la domanda; ma NON ce n'è una sul palco");
  assert(!n.domande.some((d) => d.id === "palco"));
  const e = componiFormazione({ tipo: "quartetto_archi", palco: { w: 1000, d: 700 }, organico: { direttore: true } });
  assert(e.ok);
  assertEquals(e.elementi.filter((x) => ["vlnpost", "violapost", "violoncello"].includes(String(x.tipo))).length, 4);
  assert(!e.elementi.some((x) => x.doppia));
  assertEquals(e.conti.musicisti, 4);
  assert(e.elementi.some((x) => x.tipo === "coppiast") && e.elementi.some((x) => x.tipo === "podio"));
  assertEquals(e.controllo.errori, 0);
  const piccolo = componiFormazione({ tipo: "archi", palco: { w: 600, d: 400 }, organico: archi(2, 2, 1, 1, 0), risposte: COMPLETA.risposte });
  assert(piccolo.ok && !piccolo.elementi.some((x) => x.tipo === "podio"), "anche 6 archi: niente podio di serie");
});

Deno.test("L4d2 archi: coppie su un leggio con la sigla della coppia, il dispari da solo, bassi a DESTRA guardando dalla platea, file a 235 / 375 / 535 cm dal direttore", () => {
  const e = componiFormazione({ tipo: "archi", palco: { w: 3000, d: 3000 }, organico: archi(7, 6, 4, 4, 2) });
  assert(e.ok);
  const els = e.elementi;
  const v1 = els.filter((x) => x.tipo === "vlnpost" && x.vsec === 1).map((x) => x.etichetta);
  assertEquals(v1, ["Violino I 1-2", "Violino I 3-4", "Violino I 5-6", "Violino I 7"]);
  assertEquals(els.filter((x) => x.etichetta === "Violino I 7")[0].doppia, undefined, "il settimo violino sta da solo");
  assertEquals(els.filter((x) => x.doppia === true && x.etichetta === "Violino I 1-2").length, 1);
  assertEquals(els.filter((x) => x.tipo === "violapost" || x.tipo === "violoncello").map((x) => x.etichetta).sort(), ["Viola 2-1", "Viola 4-3", "Violoncello 2-1", "Violoncello 4-3"], "viole e celli: il primo verso il pubblico");
  assertEquals(els.filter((x) => x.tipo === "contrabbasso").map((x) => x.etichetta), ["Contrabbasso 2-1"]);
  const podio = els.find((x) => x.tipo === "direttore")!;
  const bassi = els.filter((x) => x.tipo === "contrabbasso");
  assert(bassi.length > 0 && bassi.every((b) => (b.x as number) > (podio.x as number)), "i contrabbassi sono a destra del direttore");
  const raggi = els.filter((x) => ["vlnpost", "violapost", "violoncello", "contrabbasso"].includes(String(x.tipo))).map((x) => Math.hypot((x.x as number) - (podio.x as number), (x.y as number) - (podio.y as number)));
  assert(raggi.every((r) => r >= 230), "nessuna postazione più vicina di 2,3 m: " + Math.min(...raggi));
  assert(raggi.some((r) => Math.abs(r - 235) <= 8), "la prima fila è a 235 cm");
  assertEquals(e.conti.musicisti, 23);
  assertEquals(e.conti.leggio_direttore, 1);
});

Deno.test("L4d2 direttore: guarda l'insieme (rot dalla bisettrice), i mixer e i microfoni non lo spostano, e senza direttore non c'è podio", () => {
  const e = componiFormazione({ tipo: "orchestra", palco: { w: 2400, d: 2200 }, preset: "ridotta", ...COMPLETA });
  assert(e.ok);
  const dir = e.elementi.find((x) => x.tipo === "direttore")!, pod = e.elementi.find((x) => x.tipo === "podio")!;
  assertEquals(dir.x, pod.x); assertEquals(dir.y, pod.y);
  assertEquals(dir.rot, pod.rot);
  assert([0, 5, 355, -5].includes(((dir.rot as number) % 360 + 360) % 360 === 355 ? 355 : (dir.rot as number)), "ventaglio simmetrico: il direttore guarda dritto al fondo (rot ~0): " + dir.rot);
  const senza = componiFormazione({ tipo: "orchestra", palco: { w: 2400, d: 2200 }, preset: "camera", organico: { direttore: false }, ...COMPLETA });
  assert(senza.ok && !senza.elementi.some((x) => x.tipo === "podio" || x.tipo === "direttore"));
  assert(!senza.assunzioni.some((a) => a.id === "direttore"));
});

Deno.test("L4d2 concertino DPA: ownMic true sulla prima postazione, false sulle altre; la zona viene dopo e le copre; sezione con un solo leggio = nessuna zona e avviso", () => {
  const e = componiFormazione({ tipo: "archi", palco: { w: 3000, d: 3000 }, organico: archi(6, 4, 2, 2, 1), risposte: { microfoni: "dpa_concertino", ascolti: "nessuno" } });
  assert(e.ok);
  const els = e.elementi;
  const v1 = els.map((x, i) => ({ x, i })).filter((q) => q.x.tipo === "vlnpost" && q.x.vsec === 1);
  assertEquals(v1.map((q) => q.x.ownMic), [true, false, false]);
  const z = els.find((x) => x.tipo === "miczone" && /Violini I /.test(String(x.etichetta)))!;
  assertEquals(z.intorno, v1.map((q) => q.i));
  assert((z.intorno as number[]).every((i) => i < els.indexOf(z)));
  assert(!els.some((x) => x.tipo === "miczone" && /Viole|Violoncelli|Contrabbassi/.test(String(x.etichetta))), "viole e celli: un solo leggio ciascuno, nessuna zona");
  assert(!e.avvisi.some((a) => /single stand/.test(a)), "nessun avviso falso: la prima postazione ha già il suo DPA");
  assertEquals(e.conti.dpa, 9, "canali DPA: violini I 2 (prima doppia) + violini II 2 + viole 1 + celli 1 + bassi 1... una doppia ne ha due");
  assertEquals(e.conti.zone_mic, 2);
  assertEquals(e.conti.microfoni, e.conti.dpa + e.conti.zone_mic, "i microfoni contano DPA e zone");
  assert(els.filter((x) => x.tipo === "miczone").every((z) => /zona microfono/.test(String(z.etichetta))), "etichette delle zone in italiano");
  const doc = costruisciDocumento({ titolo: "x", palco: e.palco_usato, elementi: els });
  assert(doc.ok, JSON.stringify(!doc.ok && doc.dettagli));
  const st = doc.ok ? (doc.documento.variants[0].state.items as Record<string, unknown>[]) : [];
  assertEquals(st.filter((i) => i.type === "vlnpost" && i.ownMic === true).length, 2, "primo violino I e primo violino II");
  assert(st.filter((i) => i.type === "miczone").every((i) => Array.isArray(i.pts) && (i.pts as unknown[]).length >= 3));
});

Deno.test("L4d2 mixer per postazione: archi uno per leggio, legni uno per sezione, corni a gruppi di due, percussioni 1, arpa 1, direttore 1; uno solo di ognuno quando la sezione è presente", () => {
  const e = componiFormazione({ tipo: "orchestra", palco: { w: 3000, d: 3000 }, preset: "ridotta", risposte: { ascolti: "mixer_per_postazione" } });
  assert(e.ok);
  const mix = e.elementi.filter((x) => x.tipo === "hearback").map((x) => String(x.etichetta));
  assertEquals(e.conti.mixerini, mix.length);
  assertEquals(mix.filter((m) => /Corn/.test(m)).sort(), ["PM Corni 1-2", "PM Corno 3"], "3 corni: il secondo mixer è «Corno 3», non «Corni 3-4»");
  assertEquals(mix.filter((m) => /Percussioni/.test(m)).length, 1);
  assertEquals(mix.filter((m) => /Arpa/.test(m)).length, 1);
  assertEquals(mix.filter((m) => /Direttore/.test(m)).length, 1);
  assertEquals(e.controllo.errori, 0);
  {   // l'unica nota ammessa è C17 (pedane alte: scale e parapetto da vedere con chi monta il palco); «mixer lontano dalla postazione» e ogni altra nota no
    const doc = costruisciDocumento({ titolo: "x", palco: e.palco_usato, elementi: e.elementi });
    assert(doc.ok);
    const st = doc.ok ? (doc.documento.variants[0].state as { stage: { w: number; d: number }; items: Record<string, unknown>[] }) : null;
    const note = controlla({ palco: { w: st!.stage.w, d: st!.stage.d }, items: st!.items, modo: "nuovo" }).note.map((n) => n.id);
    assertEquals(note.filter((id) => id !== "C17"), [], "ogni mixer è vicino alla sua postazione, nessun'altra nota");
  }
  const nessuno = componiFormazione({ tipo: "orchestra", palco: { w: 3000, d: 3000 }, preset: "ridotta", risposte: { ascolti: "nessuno" } });
  assert(nessuno.ok && !nessuno.elementi.some((x) => x.tipo === "hearback") && !nessuno.domande.some((d) => d.id === "ascolti"));
});

Deno.test("L4d2 domande: senza ascolti la bozza è provvisoria con la domanda bloccante; senza organico anche quella dell'organico", () => {
  const e = componiFormazione({ tipo: "orchestra", palco: { w: 3000, d: 3000 } });
  assert(e.ok);
  assertEquals(e.provvisoria, true);
  assertEquals(e.domande.filter((d) => d.bloccante).map((d) => d.id).sort(), ["ascolti", "organico"]);
  assert(e.domande.every((d) => d.consiglio.length > 10 && d.domanda.endsWith("?")), "ogni domanda ha il suo consiglio: " + JSON.stringify(e.domande.map((d) => d.domanda.slice(-30))));
  assertStringIncludes(e.prossimo_passo, "DRAFT");
  assertEquals(e.controllo.errori, 0, "anche la bozza è senza errori");
});

Deno.test("L4d2 palco ingrandito = bozza: domanda bloccante «palco», il prossimo passo non dice di creare; con risposte.palco «adatta» si procede; oltre il massimo = errore chiaro", () => {
  const e = componiFormazione({ tipo: "orchestra", palco: { w: 600, d: 400 }, preset: "camera", risposte: { ascolti: "nessuno" } });
  assert(e.ok && e.provvisoria);
  const q = e.domande.find((d) => d.id === "palco")!;
  assert(q && q.bloccante && q.domanda.includes(`${e.palco_usato.w}×${e.palco_usato.d}`), "la domanda propone le misure");
  assertStringIncludes(e.prossimo_passo, "Do NOT create");
  const ok2 = componiFormazione({ tipo: "orchestra", palco: { w: 600, d: 400 }, preset: "camera", risposte: { ascolti: "nessuno", palco: "adatta" } });
  assert(ok2.ok && !ok2.provvisoria && !ok2.domande.some((d) => d.id === "palco"));
  assertEquals(ok2.palco_usato, e.palco_usato);
  const male = componiFormazione({ tipo: "orchestra", risposte: { palco: "si" as never } });
  assert(!male.ok);
  const enorme = componiFormazione({ tipo: "archi", palco: { w: 1200, d: 800 }, organico: archi(40, 40, 40, 40, 40) });
  assert(!enorme.ok && enorme.dettagli.some((x) => /needs a stage of at least/.test(x)), JSON.stringify(!enorme.ok && enorme.dettagli));
});

Deno.test("L4d2 regole approvate non applicate: dette come domande, assunzioni o avvisi (microfoni di direttore e servizio, leggii doppi, etichette per musicista, fiati su pedane)", () => {
  const e = componiFormazione({ tipo: "orchestra", palco: { w: 3000, d: 3000 }, preset: "ridotta", ...COMPLETA });
  assert(e.ok);
  const ids = e.domande.map((d) => d.id);
  for (const id of ["leggii_doppi", "microfoni_direttore", "pedane_fiati"]) assert(ids.includes(id) && e.domande.find((d) => d.id === id)!.bloccante === false, id);
  assert(e.assunzioni.some((a) => a.id === "fiati_su_pedane" && /riser-gradoni/.test(a.testo)));
  assert(e.elementi.some((el) => el.tipo === "pedana" && Number(el.h ?? 0) >= 40), "le pedane dei fiati ci sono davvero");
  const terra = componiFormazione({ tipo: "orchestra", palco: { w: 3000, d: 3000 }, preset: "ridotta", ...COMPLETA, risposte: { ...COMPLETA.risposte, pedane: "nessuna" } });
  assert(terra.ok && !terra.elementi.some((el) => el.tipo === "pedana") && terra.assunzioni.some((a) => a.id === "fiati_a_terra") && !terra.domande.some((d) => d.id === "pedane_fiati"), "pedane = nessuna: fiati a terra, senza domanda");
  assert(e.assunzioni.some((a) => a.id === "leggii_doppi"));
  assert(!e.avvisi.some((a) => /one label per player/.test(a)), "con DPA per leggio una sola etichetta è giusta");
  const u = componiFormazione({ tipo: "archi", palco: { w: 3000, d: 3000 }, organico: archi(4, 4, 2, 2, 0), risposte: { microfoni: "uno_per_esecutore", ascolti: "nessuno" } });
  assert(u.ok && u.avvisi.some((a) => /one label per player/.test(a)), "una etichetta per coppia: la seconda non è supportata, e lo dice");
  const solo = componiFormazione({ tipo: "archi", palco: { w: 3000, d: 3000 }, organico: archi(4, 4, 2, 2, 0), ...COMPLETA });
  assert(solo.ok && !solo.domande.some((d) => d.id === "pedane_fiati"), "senza fiati niente domanda sulle pedane");
});

Deno.test("L4d2 palco troppo piccolo: si ingrandisce al minimo che contiene l'organico e lo dice; mai più piccolo di quello chiesto", () => {
  const e = componiFormazione({ tipo: "orchestra", palco: { w: 3000, d: 400 }, preset: "camera", risposte: { ascolti: "nessuno" } });
  assert(e.ok);
  assert(e.palco_usato.w >= 3000 && e.palco_usato.d > 400, JSON.stringify(e.palco_usato));
  assert(e.avvisi.some((a) => /too small/.test(a)));
  e.elementi.filter((x) => x.x != null).forEach((x) => assert((x.x as number) <= e.palco_usato.w && (x.y as number) <= e.palco_usato.d));
});

Deno.test("L4d2 ogni preset e ogni tipo si compone senza errori né avvisi di formato, anche con tutte le risposte", () => {
  for (const p of PRESET_ID) {
    for (const tipo of ["archi", "orchestra"] as const) {
      const e = componiFormazione({ tipo, palco: { w: 200, d: 200 }, preset: p, ...COMPLETA, organico: tipo === "archi" ? undefined : undefined });
      assert(e.ok, p + " " + tipo + ": " + JSON.stringify(!e.ok && e.dettagli));
      assertEquals(e.controllo.errori, 0, p + " " + tipo + ": " + JSON.stringify(e.controllo.dettaglio_errori));
    }
  }
});

Deno.test("L4d2 le postazioni composte non si sovrappongono (rettangoli ruotati, come strContaClash)", () => {
  const e = componiFormazione({ tipo: "archi", palco: { w: 3000, d: 3000 }, organico: archi(16, 14, 12, 10, 8) });
  assert(e.ok);
  assertEquals(e.avvisi.filter((a) => /overlap/.test(a)), []);
  assertEquals(strContaClash([{ type: "vlnpost", x: 0, y: 0, rot: 0 }, { type: "vlnpost", x: 500, y: 0, rot: 0 }], 1), 0);
});

Deno.test("L4d2 mcp-documento: ownMic, vsec e h si leggono, si controllano e finiscono nel documento", () => {
  const ok = costruisciDocumento({ titolo: "x", palco: { w: 1000, d: 800 }, elementi: [
    { tipo: "vlnpost", x: 300, y: 300, ownMic: true, vsec: 2 }, { tipo: "pedana", x: 500, y: 500, w: 300, d: 100, h: 20 },
  ] });
  assert(ok.ok);
  const it = (ok.ok ? ok.documento.variants[0].state.items : []) as Record<string, unknown>[];
  assertEquals([it[0].ownMic, it[0].vsec, it[1].h], [true, 2, 20]);
  for (const male of [{ ownMic: "si" }, { vsec: 3 }, { h: -1 }]) {
    const r = costruisciDocumento({ titolo: "x", palco: { w: 1000, d: 800 }, elementi: [{ tipo: "pedana", x: 500, y: 500, ...male }] });
    assert(!r.ok, JSON.stringify(male));
  }
  const av = costruisciDocumento({ titolo: "x", palco: { w: 1000, d: 800 }, elementi: [{ tipo: "cantante", x: 500, y: 500, h: 10, vsec: 1 }] });
  assert(av.ok && av.avvisi.length === 2, "h e vsec su tipi che non li hanno: ignorati con avviso");
});

Deno.test("Fiati a ali dritte (25/12/2026): orchestra grande = tre livelli nel centro h20·h40·h60 paralleli, ali a ±25°, nessun musicista a cavallo di un bordo (C04), niente pedana dietro gli ottoni", () => {
  const e = componiFormazione({ tipo: "orchestra", palco: { w: 3000, d: 3000 }, organico: { archi: { v1: 12, v2: 12, vle: 6, vc: 6, cb: 4 }, legni: { fl: 4, ob: 4, cl: 4, fg: 4 }, ottoni: { cor: 8, tr: 5, tbn: 4, tba: 1 }, percussioni: { timpani: 1 } }, ...COMPLETA });
  assert(e.ok, JSON.stringify(!e.ok && e.dettagli));
  const ped = e.elementi.filter((el) => el.tipo === "pedana");
  const centro = ped.filter((p) => !Number(p.rot)).sort((a, b) => Number(b.y) - Number(a.y));
  assertEquals(centro.map((p) => Number(p.h)), [20, 40, 60], "gradini 20·40·60, mai salti di 5 cm");
  centro.forEach((p, i) => { if (i) assert(Math.abs(Number(centro[i - 1].y) - Number(p.y) - Number(p.d)) <= 1, "livelli adiacenti e paralleli"); });
  assert(ped.filter((p) => Number(p.rot) === -25).length >= 1 && ped.filter((p) => Number(p.rot) === 25).length === 1, "ala sinistra (corni) e una sola ala destra a ±25°");
  assert(ped.every((p) => Number(p.h) % 20 === 0), "altezze multiple di 20");
  const doc = costruisciDocumento({ titolo: "x", palco: e.palco_usato, elementi: e.elementi });
  assert(doc.ok);
  const st = doc.ok ? (doc.documento.variants[0].state as { stage: { w: number; d: number }; items: Record<string, unknown>[] }) : null;
  const r = controlla({ palco: { w: st!.stage.w, d: st!.stage.d }, items: st!.items, modo: "nuovo" });

  assertEquals([...r.errori, ...r.avvisi].filter((t) => t.id === "C04").length, 0, "C04: nessun musicista a cavallo di un bordo");
  assertEquals(r.errori.length, 0);
});

Deno.test("Fiati a ali dritte, corni (25/12/2026): ala sinistra, 1..h davanti (h40), il resto dietro (h60), Corno k davanti al k+h; tuba sull'ala destra; ogni sezione del centro su una fila sola", () => {
  const e = componiFormazione({ tipo: "orchestra", palco: { w: 3000, d: 3000 }, organico: { archi: { v1: 12, v2: 10, vle: 8, vc: 6, cb: 4 }, legni: { fl: 3, ob: 3, cl: 3, fg: 3 }, ottoni: { cor: 6, tr: 4, tbn: 3, tba: 1 }, percussioni: { timpani: 1 } } });
  assert(e.ok, JSON.stringify(!e.ok && e.dettagli));
  const el = e.elementi, base = (l: unknown) => String(l).replace(/ \d+$/, "");
  const cor = el.filter((x) => /^Horn|^Corno/i.test(String(x.etichetta ?? "")));
  assert(cor.length === 6, "6 corni: " + cor.length);
  const nm = (n: number) => cor.find((c) => String(c.etichetta).endsWith(" " + n))!, h = 3;
  const hDi = (x: { x?: unknown; y?: unknown }) => Math.max(...el.filter((p) => p.tipo === "pedana").filter((p) => { const a = Number(p.rot) * Math.PI / 180, dx = Number(x.x) - Number(p.x), dy = Number(x.y) - Number(p.y); return Math.abs(dx * Math.cos(a) + dy * Math.sin(a)) <= Number(p.w) / 2 + 1 && Math.abs(-dx * Math.sin(a) + dy * Math.cos(a)) <= Number(p.d) / 2 + 1; }).map((p) => Number(p.h)), -1);
  for (let m = 1; m <= 6; m++) {
    assert(Number(nm(m).x) < e.palco_usato!.w / 2, "Corno " + m + " a sinistra");
    assertEquals(hDi(nm(m)), m <= h ? 40 : 60, "Corno " + m + (m <= h ? " davanti (h40)" : " dietro (h60)"));
  }
  for (let m = 1; m <= 3; m++) {
    assert(Number(nm(m).y) > Number(nm(m + h).y) + 80, "Corno " + m + " davanti al " + (m + h));
    assert(Math.abs(Number(nm(m).x) - Number(nm(m + h).x)) <= 90, "Corno " + m + " quasi nella colonna del " + (m + h));
  }
  const tuba = el.find((x) => /^(Tuba)/i.test(String(x.etichetta ?? "")))!;
  assert(Number(tuba.x) > e.palco_usato!.w / 2 && hDi(tuba) === 60, "tuba sull'ala destra, in capo al gradino");
  const per: Record<string, Set<unknown>> = {};
  for (const x of el.filter((x) => String(x.tipo) !== "pedana" && /^(Flute|Flauto|Oboe|Clarinet|Bassoon|Fagotto|Trumpet|Tromba|Trombone)/i.test(String(x.etichetta ?? "")))) (per[base(x.etichetta)] ??= new Set()).add(x.y);
  for (const [s, ys] of Object.entries(per)) assertEquals(ys.size, 1, "«" + s + "» su una fila sola");
});

Deno.test("Fiati compatti (25/12/2026): livelli da 100 cm, fiati con le misure della figura; il documento li marca compatti e il controllo non segnala né sovrapposizioni né bordi", () => {
  const e = componiFormazione({ tipo: "orchestra", palco: { w: 3000, d: 3000 }, organico: { archi: { v1: 8, v2: 6, vle: 4, vc: 4, cb: 2 }, legni: { fl: 2, ob: 2, cl: 2, fg: 2 }, ottoni: { cor: 4, tr: 2, tbn: 3, tba: 1 }, percussioni: { timpani: 1 } }, ...COMPLETA });
  assert(e.ok, JSON.stringify(!e.ok && e.dettagli));
  const ped = e.elementi.filter((el) => el.tipo === "pedana");
  assert(ped.filter((p) => !Number(p.rot) || Number(p.rot) === -25).every((p) => Number(p.d) === 100), "centro e corni profondi 100 cm: " + JSON.stringify(ped.map((p) => [p.w, p.d, p.rot])));
  const doc = costruisciDocumento({ titolo: "x", palco: e.palco_usato, elementi: e.elementi });
  assert(doc.ok, JSON.stringify(!doc.ok && doc.dettagli));
  const st = (doc.documento.variants[0].state as { stage: { w: number; d: number }; items: Record<string, unknown>[] });
  const fiati = st.items.filter((i) => ["flauto", "oboe", "clarinetto", "fagotto", "corno", "tromba", "trombone", "tuba"].includes(String(i.type)));
  assertEquals(fiati.length, 18);
  assert(fiati.every((i) => i.compatto === true && Number(i.d) <= 100 && Number(i.leggioDist) < 0), "compatti");
  const r = controlla({ palco: { w: st.stage.w, d: st.stage.d }, items: st.items, modo: "nuovo" });
  assertEquals([...r.errori, ...r.avvisi].filter((t) => t.id === "C02" || t.id === "C04"), []);
});

Deno.test("Fiati compatti: una misura qualsiasi su un musicista resta ignorata con avviso (non si ridimensiona a mano)", () => {
  const r = costruisciDocumento({ titolo: "x", palco: { w: 1000, d: 800 }, elementi: [{ tipo: "corno", x: 500, y: 400, w: 40, d: 40 }] });
  assert(r.ok && r.avvisi.some((a) => /cannot be resized/.test(a)));
  const it = (r.ok ? (r.documento.variants[0].state as { items: Record<string, unknown>[] }).items : [])[0];
  assertEquals([it.w, it.d, it.compatto], [95, 105, undefined]);
});

Deno.test("Fiati a gradoni: l'assunzione del «riser basso per le percussioni» c'è solo senza fiati (con i fiati le percussioni stanno sull'ala destra)", () => {
  const con = componiFormazione({ tipo: "orchestra", organico: { archi: { v1: 6 }, legni: { fl: 2 }, percussioni: { timpani: 1 } } });
  const senza = componiFormazione({ tipo: "orchestra", organico: { archi: { v1: 6 }, percussioni: { timpani: 1 } } });
  assert(con.ok && senza.ok);
  assert(!con.assunzioni.some((a) => a.id === "pedane") && senza.assunzioni.some((a) => a.id === "pedane"), JSON.stringify([con.assunzioni, senza.assunzioni].map((l) => l.map((a) => a.id))));
});

Deno.test("Viole, violoncelli e contrabbassi a due (27/12/2026): il numero 1 verso il pubblico, 2-1 a destra del direttore e 1-2 a sinistra", () => {
  let destra = 0, sinistra = 0;
  for (const v1 of [2, 6, 10]) for (const v2 of [0, 4, 8]) for (const vle of [2, 4, 8]) for (const vc of [0, 2, 6]) {
    const r = componiFormazione({ tipo: "archi", palco: { w: 2400, d: 2000 }, organico: archi(v1, v2, vle, vc, 2), ...COMPLETA } as never);
    // deno-lint-ignore no-explicit-any -- elementi composti letti a campi sciolti
    for (const e of ((r as any).elementi ?? []) as any[]) {
      if (!["violapost", "violoncello", "contrabbasso"].includes(e.tipo) || !e.doppia) continue;
      const m = /(\d+)-(\d+)$/.exec(e.etichetta); assert(m, e.etichetta);
      const rot = (Math.round((e.rot ?? 0) / 5) * 5 % 360 + 360) % 360, passo = Number(m[2]) - Number(m[1]);
      if (rot > 180) sinistra++; else destra++;
      assertEquals(passo, rot > 180 ? 1 : -1, `${e.etichetta} rot ${e.rot} (${v1}-${v2}-${vle}-${vc})`);
    }
  }
  assert(destra > 50 && sinistra > 5, `${destra} a destra, ${sinistra} a sinistra`);
});

Deno.test("due arpe e celesta (29/12): la celesta sta dove la mette l'app (stessi numeri del test in engines.test.mjs)", () => {
  const preset = JSON.parse(Deno.readTextFileSync("supabase/functions/_shared/mcp-compositore-tabelle.json")).preset;
  const xy = (id: string, extra: Record<string, number>) => { const c = buildOrchestraOut({ ...preset[id], cel: 1, ...extra }).find((o) => o.type === "celesta")!; return [Math.round(c.x), Math.round(c.y)]; };
  const POSTI: Record<string, number[][]> = { camera: [[-674, -300], [-674, -240], [-674, -540]], ridotta: [[-852, -379], [-852, -349], [-852, -519]], standard: [[-1040, -463], [-1040, -463], [-1040, -463]] };
  for (const id of Object.keys(POSTI)) assertEquals([xy(id, { arp: 1 }), xy(id, { arp: 2 }), xy(id, { arp: 2, pf: 1 })], POSTI[id], id);
});
