/* Il giorno è quello di Roma, qualunque sia il fuso del dispositivo (regola in testa a domain/fuso.js).
   Orologio finto a ridosso della mezzanotte, dove il giorno UTC e quello del dispositivo sbagliano. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dataIt as fmtDate, toLocalInput } from "../src/domain/fuso.js";
import { dataIt, pieDiPagina } from "../src/domain/stampe.js";
import { scadenza } from "../src/domain/invites.js";

const FUSI = ["Europe/Rome", "America/New_York", "Asia/Tokyo"];
/* 00:30 a Roma del giorno nuovo, con l'ora solare e con l'ora legale: per UTC è ancora il giorno prima */
const NOTTI = [["2026-12-27T23:30:00Z", "2026-12-28"], ["2027-07-01T22:30:00Z", "2027-07-02"]];

function inOgniFuso(fn) {
  const prima = process.env.TZ;
  try { for (const tz of FUSI) { process.env.TZ = tz; fn(tz); } }
  finally { if (prima === undefined) delete process.env.TZ; else process.env.TZ = prima; }
}
function alle(t, istante, fn) {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(istante).getTime() });
  try { fn(); } finally { t.mock.timers.reset(); }
}
/* le due espressioni stanno dentro i gestori della pagina (niente DOM qui): si prendono dal sorgente e si eseguono */
function espressione(pagina, re) {
  const m = re.exec(readFileSync(new URL("../src/pages/" + pagina, import.meta.url), "utf8"));
  assert.ok(m, "espressione non trovata in " + pagina);
  return new Function("toLocalInput", "fmtDate", "m", "return " + m[1]);
}

test("date · una valutazione nuova parte dal giorno di oggi a Roma", (t) => {
  const data = espressione("candidatura-scheda.js", /kind: "interview", date: (.*?) \}\)\)/);
  inOgniFuso((tz) => {
    for (const [istante, giorno] of NOTTI) alle(t, istante, () => assert.equal(data(toLocalInput, fmtDate), giorno, tz));
  });
});

test("date · il CSV dei musicisti ha nel nome il giorno di oggi a Roma", (t) => {
  const nome = espressione("musicisti.js", /a\.download = (.*?);\n/);
  inOgniFuso((tz) => {
    for (const [istante, giorno] of NOTTI) alle(t, istante, () => assert.equal(nome(toLocalInput, fmtDate), "musicisti-" + giorno + ".csv", tz));
  });
});

test("date · «archiviato il» è il giorno di Roma", () => {
  const riga = espressione("musicisti.js", /("archiviato il " \+ .*?)\]\.filter\(Boolean\)/);
  inOgniFuso((tz) => assert.equal(riga(toLocalInput, fmtDate, { deleted_at: "2027-07-01T22:30:00Z" }), "archiviato il 02/07/2027", tz));
});

test("date · stampe dell'organico: piè di pagina e versione precedente col giorno di Roma", () => {
  inOgniFuso((tz) => {
    assert.equal(dataIt("2027-07-01T22:30:00Z"), "02/07/2027", tz);
    assert.equal(dataIt("2027-01-15T12:00:00Z"), "15/01/2027", tz);
    assert.equal(pieDiPagina(3, "2026-12-27T23:30:00Z"), "v3 · 28/12/2026", tz);
  });
});

test("date · scadenza dell'invito: «oggi» e «domani» si contano sul calendario di Roma", (t) => {
  inOgniFuso((tz) => {
    alle(t, "2026-12-27T15:00:00Z", () => {
      assert.equal(scadenza("2026-12-27T22:00:00Z"), "scade oggi", tz);      /* a Roma le 23:00 del 27 */
      assert.equal(scadenza("2026-12-28T00:00:00Z"), "scade domani", tz);    /* a Roma l'1:00 del 28 */
      assert.equal(scadenza("2026-12-29T00:00:00Z"), "scade fra 2 giorni", tz);
    });
    /* il giorno da 23 ore (28/03/2027) conta uno */
    alle(t, "2027-03-27T12:00:00Z", () => assert.equal(scadenza("2027-03-29T12:00:00Z"), "scade fra 2 giorni", tz));
  });
});
