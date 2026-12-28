#!/usr/bin/env node
/* Icone del sito dai disegni del marchio (marchio/*.svg, approvati da Simone il 26/12/2026). Non si ritocca un PNG a mano:
 * si cambia il disegno e si rilancia.
 *
 *   node ops/icone-sito.mjs            riscrive favicon.*, apple-touch-icon.png, icon-*.png, logo-512.png
 *
 * Quale disegno dove:
 *  - favicon.svg e favicon.ico (16, 32, 48): marchio/icona_piccola.svg, fatta per le schede del browser (sotto i 24 px).
 *  - favicon-48, favicon-96, icon-192, icon-512, logo-512: marchio/icona.svg, con gli angoli trasparenti.
 *  - apple-touch-icon e icon-maskable-512: fondo pieno, gli angoli li taglia il telefono. Nella «maskable» il disegno sta nel
 *    cerchio centrale dell'80 %, che Android garantisce sempre visibile.
 * Vuole Chrome (come ops/anteprima-social.mjs): per questo i PNG stanno nel repo.
 */
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = mkdtempSync(join(tmpdir(), "icone-"));
const grande = readFileSync(join(root, "marchio/icona.svg"), "utf8"), piccola = readFileSync(join(root, "marchio/icona_piccola.svg"), "utf8");
/* lo stesso disegno a fondo pieno, rimpicciolito attorno al centro */
const piena = (scala) => grande.replace(/<rect width="100" height="100" rx="[\d.]+" fill="(#\w+)"\/>([\s\S]*)<\/svg>/,
  (_, fondo, dentro) => `<rect width="100" height="100" fill="${fondo}"/><g transform="translate(50 50) scale(${scala}) translate(-50 -50)">${dentro}</g></svg>`);

const esegui = promisify(execFile);
let n = 0;
async function png(svg, lato) {
  const k = ++n, html = join(dir, k + ".html"), out = join(dir, k + ".png");
  /* finestra di 600 px (sotto i 500 Chrome la allarga da solo) col disegno al centro: sips ritaglia dal centro */
  writeFileSync(html, `<!doctype html><style>*{margin:0}body{background:transparent}svg{position:absolute;left:${300 - lato / 2}px;top:${300 - lato / 2}px;width:${lato}px;height:${lato}px}</style>${svg}`);
  await esegui("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--disable-gpu", "--hide-scrollbars", `--user-data-dir=${join(dir, "p" + k)}`,
    "--force-device-scale-factor=1", "--default-background-color=00000000", "--window-size=600,600", `--screenshot=${out}`, "file://" + html]);
  await esegui("sips", ["-c", String(lato), String(lato), out]);
  return readFileSync(out);
}
async function ico(lati) {
  const imm = await Promise.all(lati.map((l) => png(piccola, l))), testa = Buffer.alloc(6 + 16 * lati.length);
  testa.writeUInt16LE(1, 2); testa.writeUInt16LE(lati.length, 4);
  let da = testa.length;
  lati.forEach((l, i) => {
    const o = 6 + 16 * i;
    testa[o] = l; testa[o + 1] = l; testa.writeUInt16LE(1, o + 4); testa.writeUInt16LE(32, o + 6);
    testa.writeUInt32LE(imm[i].length, o + 8); testa.writeUInt32LE(da, o + 12); da += imm[i].length;
  });
  return Buffer.concat([testa, ...imm]);
}
copyFileSync(join(root, "marchio/icona_piccola.svg"), join(root, "favicon.svg"));
writeFileSync(join(root, "favicon.ico"), await ico([16, 32, 48]));
await Promise.all([["favicon-48.png", grande, 48], ["favicon-96.png", grande, 96], ["icon-192.png", grande, 192], ["icon-512.png", grande, 512],
  ["apple-touch-icon.png", piena(0.92), 180], ["icon-maskable-512.png", piena(0.74), 512]].map(async ([f, svg, lato]) => writeFileSync(join(root, f), await png(svg, lato))));
copyFileSync(join(root, "icon-512.png"), join(root, "logo-512.png"));
console.log("✓ icone rifatte da marchio/icona.svg e marchio/icona_piccola.svg");
