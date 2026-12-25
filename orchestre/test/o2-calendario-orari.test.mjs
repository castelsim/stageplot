/* O-2 (25/12/2026): calendario .ics, fuso Europe/Rome, nome nel messaggio, parte dal nome. Puro, senza rete. */
import test from "node:test";
import assert from "node:assert/strict";
import { buildIcs } from "../src/domain/ics.js";
import { dataOraIt, oraIt, dataIt, toLocalInput, fromLocalInput } from "../src/domain/fuso.js";
import { messaggioConvocazione, messaggioPromemoria, parteDaNome } from "../src/domain/convocare.js";
import { snapDateLine } from "../src/domain/conditions.js";

const G = (starts) => ({ id: "abc123", title: "Concerto", dates: [{ id: "d-1111", kind: "concert", starts_at: starts }] });

test("#4 .ics: UID stabile con l'id della data, SEQUENCE che cresce", () => {
  const a = buildIcs(G("2027-03-10T18:00:00Z"), new Date("2026-12-25T10:00:00Z")).text;
  const b = buildIcs(G("2027-03-12T18:00:00Z"), new Date("2026-12-26T10:00:00Z")).text;
  const uid = (t) => /UID:(.*)\r?\n/.exec(t)[1];
  assert.equal(uid(a), uid(b), "data spostata = stesso evento");
  assert.match(uid(a), /d-1111/);
  const seq = (t) => +/SEQUENCE:(\d+)/.exec(t)[1];
  assert.ok(seq(b) > seq(a));
  /* date diverse = UID diversi; senza id si ricade sul numero d'ordine */
  const due = buildIcs({ id: "x", title: "T", dates: [{ id: "p", starts_at: "2027-03-10T18:00:00Z" }, { id: "q", starts_at: "2027-03-11T18:00:00Z" }] }).text.match(/UID:.*/g);
  assert.notEqual(due[0], due[1]);
  const senza = buildIcs({ id: "x", title: "T", dates: [{ starts_at: "2027-03-10T18:00:00Z" }] }).text;
  assert.match(senza, /UID:orc-x-n1@stageplot\.it/);
});

test("#5 fuso: ora di Roma qualunque sia il fuso del dispositivo", () => {
  for (const tz of ["UTC", "America/New_York", "Asia/Tokyo"]) {
    process.env.TZ = tz;
    assert.equal(dataOraIt("2027-07-01T16:30:00Z"), "01/07/2027, 18:30", tz);   /* estate: UTC+2 */
    assert.equal(dataOraIt("2027-01-15T16:30:00Z"), "15/01/2027, 17:30", tz);   /* inverno: UTC+1 */
    assert.equal(oraIt("2027-07-01T22:30:00Z"), "00:30", tz);
    assert.equal(dataIt("2027-07-01T22:30:00Z"), "02/07/2027", tz);              /* a Roma è già il giorno dopo */
    assert.equal(toLocalInput("2027-07-01T16:30:00Z"), "2027-07-01T18:30", tz);
    assert.equal(fromLocalInput("2027-07-01T18:30"), "2027-07-01T16:30:00.000Z", tz);
    assert.equal(fromLocalInput("2027-01-15T17:30"), "2027-01-15T16:30:00.000Z", tz);
    assert.match(snapDateLine({ kind: "concert", starts_at: "2027-07-01T16:30:00Z" }), /18:30/, tz);
  }
  assert.equal(fromLocalInput(""), null); assert.equal(fromLocalInput("boh"), null);
  /* ritorno: il valore dell'input torna identico (anche attorno al cambio dell'ora legale, 28/03/2027) */
  for (const s of ["2027-03-28T01:30", "2027-03-28T03:30", "2027-10-31T01:30", "2027-10-31T04:00"]) assert.equal(toLocalInput(fromLocalInput(s)), s, s);
});

test("#6 il saluto usa il nome di battesimo del roster, non l'ultima parola", () => {
  const base = { titolo: "Gala", url: "https://x.it/r", nomeCompleto: "Rossi Anna Maria" };
  assert.match(messaggioConvocazione({ ...base, nome: "Anna Maria" }), /^Ciao Anna Maria,/);
  assert.match(messaggioPromemoria({ ...base, nome: "Anna Maria" }), /^Ciao Anna Maria,/);
  assert.match(messaggioConvocazione({ nomeCompleto: "Rossi Anna", titolo: "G", url: "u" }), /^Ciao Anna,/, "senza nome separato: come prima");
});

test("#7 parteDaNome: «prima parte» solo quando lo è davvero", () => {
  for (const n of ["Violini primi", "Violini I", "Primo corno", "Prima parte", "Corno 1", "Violini 1 (principale)"]) assert.equal(parteDaNome(n), "principal", n);
  for (const n of ["Coro i Madrigalisti", "Prima donna", "Primo attore", "Violini II", "Violini secondi", "Violoncelli", "Primavera"]) assert.equal(parteDaNome(n), "tutti", n);
  assert.equal(parteDaNome("Voce solista"), "solo");
});
