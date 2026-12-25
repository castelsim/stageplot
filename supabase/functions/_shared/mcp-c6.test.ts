import { assert, assertEquals } from "jsr:@std/assert@1";
import { componiFormazione } from "./mcp-compositore.ts";
import { controlla } from "./mcp-controlli.ts";
import { costruisciDocumento, lunghezzaTesto, pulisciTesto } from "./mcp-documento.ts";

// C6 (25/12/2026): microfoni contati allo stesso modo da compositore e controllo; limiti e avvisi dei motori. Dati inventati.
const palco = { w: 1200, d: 800 };
const mic = (items: Record<string, unknown>[]) => controlla({ palco, items, modo: "esistente" }).conti.microfoni;
const vln = (id: string, extra: Record<string, unknown> = {}) => ({ id, type: "vlnpost", x: 300, y: 300, rot: 0, ...extra });

Deno.test("C6-9: il controllo conta microfoni veri, zone e microfoni propri (2 se la postazione è doppia); ownMic false e senza microfono non contano", () => {
  assertEquals(mic([]), 0);
  assertEquals(mic([{ id: "i1", type: "astamic", x: 100, y: 100, rot: 0 }]), 1, "un'asta microfonica");
  assertEquals(mic([vln("i1", { ownMic: true })]), 1, "microfono proprio");
  assertEquals(mic([vln("i1", { ownMic: true, doppia: true })]), 2, "postazione doppia: due canali");
  assertEquals(mic([vln("i1", { ownMic: false }), vln("i2")]), 0, "né assorbito né dichiarato");
  assertEquals(mic([vln("i1"), { id: "i2", type: "miczone", x: 300, y: 300, rot: 0, w: 100, d: 100 }]), 1, "una zona = un canale");
  assertEquals(mic([{ id: "i1", type: "astamic", x: 100, y: 100, rot: 0, ownMic: true }]), 1, "un microfono vero non si conta due volte");
});

Deno.test("C6-9: `ownMic` conta solo sulle postazioni d'archi (1; 2 se doppia o «×2» dedicata); la coppia stereo vale 2; un cantante o una batteria con `ownMic` non aggiungono canali", () => {
  assertEquals(mic([{ id: "i1", type: "cantante", x: 100, y: 100, rot: 0, ownMic: true }, { id: "i2", type: "astamic", x: 120, y: 100, rot: 0 }]), 1, "cantante con ownMic + asta = 1, non 2");
  assertEquals(mic([{ id: "i1", type: "batteria", x: 300, y: 300, rot: 0, ownMic: true }]), 0, "batteria con ownMic = 0");
  assertEquals(mic([{ id: "i1", type: "coppiast", x: 300, y: 300, rot: 0 }]), 2, "coppia stereo = L + R");
  assertEquals(mic([{ id: "i1", type: "vln1x2", x: 300, y: 300, rot: 0, ownMic: true }]), 2, "postazione «×2» dedicata = 2");
  assertEquals(mic([{ id: "i1", type: "vln1x2", x: 300, y: 300, rot: 0 }]), 0, "senza ownMic niente");
});

Deno.test("C6-9: i conti del compositore passano il controllo come `atteso` (nessun C08) per quartetto, archi e orchestra, con ogni scelta di microfoni", () => {
  const casi = [
    { tipo: "quartetto_archi", organico: undefined },
    { tipo: "archi", organico: { archi: { v1: 6, v2: 4, vle: 3, vc: 2, cb: 1 } } },
    { tipo: "orchestra", organico: undefined, preset: "camera" },
  ] as const;
  for (const c of casi) for (const microfoni of [undefined, "nessuno", "dpa_concertino", "uno_per_esecutore"]) {
    const e = componiFormazione({ tipo: c.tipo, palco: { w: 2600, d: 2400 }, organico: c.organico as never, preset: (c as { preset?: string }).preset, risposte: { ascolti: "nessuno", microfoni } } as never);
    assert(e.ok, JSON.stringify(e));
    const doc = costruisciDocumento({ titolo: "x", palco: e.palco_usato, elementi: e.elementi });
    assert(doc.ok);
    const ctl = controlla({ palco: e.palco_usato, items: doc.documento.variants[0].state.items as never[], atteso: { microfoni: e.conti.microfoni }, modo: "nuovo" });
    assert(!ctl.errori.some((x) => x.id === "C08"), `${c.tipo}/${microfoni}: ${JSON.stringify(ctl.errori.filter((x) => x.id === "C08"))}`);
    if (microfoni === "nessuno") assertEquals(e.conti.microfoni, c.tipo === "quartetto_archi" ? 2 : 0, "nessuno = nessun microfono proprio né zona (il quartetto ha ancora la coppia stereo: 2 canali)");
  }
});

Deno.test("C6-9: il quartetto con un microfono per esecutore li ha davvero (4), come dice l'assunzione", () => {
  const e = componiFormazione({ tipo: "quartetto_archi", palco: { w: 1200, d: 800 }, risposte: { ascolti: "nessuno" } } as never);
  assert(e.ok);
  assertEquals(e.elementi.filter((x) => (x as Record<string, unknown>).ownMic === true).length, 4);
  assertEquals(e.conti.dpa, 4);
  assertEquals(e.conti.microfoni, 6, "4 microfoni propri + la coppia stereo (2 canali): NON dpa + zone (4)");
  assert(e.conti.microfoni !== e.conti.dpa + (e.conti.zone_mic ?? 0), "i due valori differiscono: il conto è quello del controllo");
  assert(e.assunzioni.some((a) => a.id === "microfoni" && /one clip-on DPA 4099 for each player/.test(a.testo)));
});

Deno.test("C6-27: gli elementi di un tipo sconosciuto restano nel conto; oltre 300 il controllo ne legge 300 e dice quanti no (niente 5.000 elementi nel motore)", () => {
  const r = controlla({ palco, items: [vln("i1"), { id: "i2", type: "tipo_che_non_esiste", x: 10, y: 10, rot: 0 }], modo: "esistente" });
  assertEquals(r.conti.elementi, 2, "il saltato conta");
  const nulli = controlla({ palco, items: [vln("i1"), null, 7, [] , "x"] as never[], modo: "esistente" });
  assertEquals(nulli.conti.elementi, 1, "null e non-oggetti non sono elementi");
  assert(nulli.note.some((n) => /4 entries that are not elements/.test(n.cosa)), JSON.stringify(nulli.note));
  assert(r.note.some((n) => /1 elements of a type the check does not know/.test(n.cosa)));
  const molti = Array.from({ length: 5000 }, (_, i) => ({ id: "i" + (i + 1), type: "astamic", x: 10 + (i % 100) * 11, y: 10 + Math.floor(i / 100) * 14, rot: 0 }));
  const t0 = performance.now();
  const g = controlla({ palco: { w: 3000, d: 3000 }, items: molti, modo: "esistente" });
  assert(performance.now() - t0 < 3000, "tempo");
  assertEquals(g.conti.elementi, 300);
  assert(g.errori.some((x) => x.id === "C01" && /more than 300/.test(x.cosa)));
  assert(g.note.some((x) => /checked the first 300 elements: another 4700 were not read/.test(x.cosa)), JSON.stringify(g.note));
  assert(!g.errori.some((x) => /call stack/i.test(x.cosa)));
});

Deno.test("C6-22: i testi si contano e si tagliano per carattere intero; il taglio di un'etichetta si dice", () => {
  const lab = (s: string) => { const c = costruisciDocumento({ titolo: "t", elementi: [{ tipo: "vlnpost", x: 300, y: 300, etichetta: s }] }); assert(c.ok); return { l: ((c.documento.variants[0].state.items as { label: string }[])[0]).label, avvisi: c.avvisi }; };
  const a = lab("a".repeat(79) + "😀" + "b");
  assertEquals(lunghezzaTesto(a.l), 80);
  assert(a.l.isWellFormed(), "nessun mezzo carattere");
  assert(a.l.endsWith("😀"));
  assert(a.avvisi.some((x) => /etichetta cut to 80 characters/.test(x)), JSON.stringify(a.avvisi));
  assertEquals(lab("b".repeat(80)).avvisi.length, 0, "80 giusti: nessun avviso");
  const bandiere = pulisciTesto("🇮🇹".repeat(10), 5), famiglia = pulisciTesto("👨‍👩‍👧".repeat(10), 3);
  assertEquals(bandiere, "🇮🇹".repeat(5), "una bandiera = 1 carattere, mai spezzata");
  assertEquals(famiglia, "👨‍👩‍👧".repeat(3), "un'emoji composta (ZWJ) = 1 carattere");
  assertEquals(lunghezzaTesto("e\u0301".repeat(4)), 4, "lettera con accento combinato = 1");
  assert(pulisciTesto("😀".repeat(10), 5).isWellFormed());
  assertEquals(lunghezzaTesto(pulisciTesto("😀".repeat(10), 5)), 5);
  assert(costruisciDocumento({ titolo: "😀".repeat(70), elementi: [] }).ok, "70 emoji sono 70 caratteri, non 140");
  assert(costruisciDocumento({ titolo: "a".repeat(119) + "😀", elementi: [] }).ok, "120 caratteri");
  assert(!costruisciDocumento({ titolo: "a".repeat(121), elementi: [] }).ok, "121 rifiutato");
});

Deno.test("C6-23: zone — un poligono concavo diventa convesso e lo dice; x/y/rot/w/d di una zona sono ignorati e lo dice; messaggi veri", () => {
  const conc = costruisciDocumento({ titolo: "t", elementi: [{ tipo: "miczone", punti: [[100, 100], [500, 100], [500, 500], [300, 200], [100, 500]] }] });
  assert(conc.ok);
  assert(conc.avvisi.some((a) => /convex outline of its points: 1 point/.test(a)), JSON.stringify(conc.avvisi));
  const sulLato = costruisciDocumento({ titolo: "t", elementi: [{ tipo: "miczone", punti: [[100, 100], [500, 100], [500, 500], [100, 500], [300, 100]] }] });
  assert(sulLato.ok && sulLato.avvisi.length === 0, "un punto SUL lato non cambia la forma: nessun avviso");
  const conv = costruisciDocumento({ titolo: "t", elementi: [{ tipo: "miczone", punti: [[100, 100], [500, 100], [500, 500], [100, 500]] }] });
  assert(conv.ok && conv.avvisi.length === 0, "un poligono convesso non ha avvisi");
  const pos = costruisciDocumento({ titolo: "t", elementi: [{ tipo: "vlnpost", x: 300, y: 300 }, { tipo: "miczone", intorno: [0], x: 1, y: 1, rot: 45, w: 9999, d: 5 }] });
  assert(pos.ok && pos.avvisi.some((a) => /position and size from its points: x, y, rot, w, d ignored/.test(a)));
  const una = costruisciDocumento({ titolo: "t", elementi: [{ tipo: "vlnpost", x: 300, y: 300 }, { tipo: "miczone", intorno: [0] }] });
  assert(una.ok, "un solo elemento basta");
  const troppi = costruisciDocumento({ titolo: "t", elementi: Array.from({ length: 301 }, () => ({ tipo: "vlnpost", x: 300, y: 300 })) });
  assert(!troppi.ok && /DI boxes/.test(troppi.dettagli.join(" ")));
  const sorgente = Deno.readTextFileSync(new URL("./mcp-documento.ts", import.meta.url));
  assert(!/at least two elements/.test(sorgente), "il messaggio falso «at least two elements» non c'è più");
  assert(/the given elements do not form an area/.test(sorgente));
});
