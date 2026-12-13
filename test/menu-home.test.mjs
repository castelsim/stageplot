/* Menu della home (12/12/2026): ogni voce dell'intestazione deve portare a un paragrafo che esiste.
   Nasce dalla richiesta «porzioni di landing sull'header per trovare con facilità i paragrafi»:
   un id rinominato o tolto da una sezione lascerebbe un link morto, senza errori visibili. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const h = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "index.html"), "utf8");
const nav = h.match(/<nav class="menu"[^>]*>([\s\S]*?)<\/nav>/);
const voci = nav ? [...nav[1].matchAll(/<a href="#([^"]+)">(.+?)<\/a>/g)].map((m) => ({ id: m[1], nome: m[2] })) : [];

test("il menu c'è, ha un nome per l'accessibilità e al massimo 5 voci", () => {
  assert.ok(nav, "manca <nav class=\"menu\">");
  assert.match(h, /<nav class="menu" aria-label="[^"]+"/);
  assert.ok(voci.length >= 3 && voci.length <= 5, "voci: " + voci.length);
});
test("ogni voce del menu punta a un id che esiste una volta sola, su una sezione", () => {
  for (const { id, nome } of voci) {
    const n = [...h.matchAll(new RegExp(`\\sid="${id}"`, "g"))].length;
    assert.equal(n, 1, `«${nome}» → #${id}: trovato ${n} volte`);
    assert.match(h, new RegExp(`<section[^>]*\\sid="${id}"`), `#${id} non è su una <section>`);
  }
});
test("le voci sono nell'ordine in cui compaiono nella pagina", () => {
  const pos = voci.map((v) => h.indexOf(`<section id="${v.id}"`));
  assert.deepEqual([...pos].sort((a, b) => a - b), pos);
});
test("l'intestazione fissa non copre il paragrafo: scroll-margin-top usa l'altezza dell'intestazione", () => {
  assert.match(h, /section\{[^}]*scroll-margin-top:var\(--hh,/);
  assert.match(h, /@media \(max-width:760px\)\{\s*:root\{--hh:/);
});
