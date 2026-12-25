/* Biglietteria — «Ingresso» dal telefono, fase 1. node --test test/bgl-ingresso.test.mjs  (dati inventati) */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const IN = createRequire(import.meta.url)(join(root, "biglietteria/gestione/gst-ingresso.js"));
const lista = [
  { id: "p1", stato: "attiva", cognome: "Verdi", nome: "Anna", codice: "AB12", posti: ["Platea|A|1", "Platea|A|2"] },
  { id: "p2", stato: "attiva", cognome: "Álvaro", nome: "Zeta", codice: "CD34", posti: ["Platea|B|3"] },
  { id: "p3", stato: "annullata", cognome: "Bianchi", nome: "Ugo", codice: "EF56", posti: ["Platea|C|1"] },
  { id: "p4", stato: "attiva", cognome: "Rossi", nome: "Mia", codice: "GH78", posti: ["Platea|C|4", "Platea|C|5", "Platea|C|6"] }];
const memoria = () => { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; }, _m: m }; };

test("l'elenco è per cognome, solo prenotazioni attive; la ricerca guarda cognome, codice e posto senza accenti", () => {
  assert.deepEqual(IN.elencoIngresso(lista, "").map((p) => p.id), ["p2", "p4", "p1"]);
  assert.deepEqual(IN.elencoIngresso(lista, "alvaro").map((p) => p.id), ["p2"]);
  assert.deepEqual(IN.elencoIngresso(lista, "gh78").map((p) => p.id), ["p4"]);
  assert.deepEqual(IN.elencoIngresso(lista, "B 3").map((p) => p.id), ["p2"], "posto scritto come sulla lista");
  assert.deepEqual(IN.elencoIngresso(lista, "bianchi"), [], "una disdetta non si aspetta all'ingresso");
});

test("presenti e attesi sono PERSONE (posti); la spunta di una prenotazione disdetta non conta", () => {
  assert.deepEqual(IN.contatori(lista, []), { attesi: 6, presenti: 0, prenotazioni: 3, arrivate: 0 });
  assert.deepEqual(IN.contatori(lista, ["p1", "p4"]), { attesi: 6, presenti: 5, prenotazioni: 3, arrivate: 2 });
  assert.equal(IN.contatori(lista, ["p3", "xx"]).presenti, 0);
});

test("spunta e togli la spunta, senza toccare l'elenco di partenza", () => {
  const a = ["p1"], b = IN.conSpunta(a, "p2", true);
  assert.deepEqual(b, ["p1", "p2"]); assert.deepEqual(a, ["p1"]);
  assert.deepEqual(IN.conSpunta(b, "p2", true), ["p1", "p2"], "mai doppioni");
  assert.deepEqual(IN.conSpunta(b, "p1", false), ["p2"]);
});

test("nel telefono finiscono SOLO gli id (mai nomi, email, codici), una voce per spettacolo", () => {
  const m = memoria();
  assert.equal(IN.scrivi("E1", ["p1", "p4"], m), true);
  assert.equal(m._m["bgl-ingresso:E1"], '["p1","p4"]');
  assert.ok(!/Verdi|Rossi|Anna|AB12|@/.test(JSON.stringify(m._m)));
  assert.deepEqual(IN.leggi("E1", m), ["p1", "p4"]); assert.deepEqual(IN.leggi("E2", m), []);
  IN.scrivi("E1", [], m); assert.deepEqual(Object.keys(m._m), [], "azzerare toglie la voce");
});

test("memoria rovinata o non disponibile: la pagina funziona lo stesso", () => {
  const m = memoria(); m.setItem("bgl-ingresso:E1", "{non json");
  assert.deepEqual(IN.leggi("E1", m), []);
  m.setItem("bgl-ingresso:E1", JSON.stringify(["p1", 5, null, "p1", { a: 1 }, "x".repeat(70)]));
  assert.deepEqual(IN.leggi("E1", m), ["p1"], "solo stringhe, senza doppioni né valori enormi");
  const rotta = { getItem() { throw new Error("no"); }, setItem() { throw new Error("no"); }, removeItem() { throw new Error("no"); } };
  assert.deepEqual(IN.leggi("E1", rotta), []); assert.equal(IN.scrivi("E1", ["p1"], rotta), false);
});

test("collegamenti: pulsante «Ingresso» nella scheda, vista registrata, file caricato dopo la scheda", () => {
  const sch = readFileSync(join(root, "biglietteria/gestione/gst-scheda.js"), "utf8");
  const ing = readFileSync(join(root, "biglietteria/gestione/gst-ingresso.js"), "utf8");
  const h = readFileSync(join(root, "biglietteria/gestione/index.html"), "utf8");
  assert.match(sch, /data-az="ingresso" data-id="' \+ esc\(ev\.id\)/);
  assert.match(ing, /A\.registra\("ingresso"/);
  assert.ok(h.indexOf('src="gst-ingresso.js') > h.indexOf('src="gst-scheda.js') && h.indexOf('src="gst-scheda.js') > 0);
  assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon/.test(ing), "fase 1: le spunte non partono per la rete");
});
