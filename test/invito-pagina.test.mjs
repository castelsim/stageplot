/* La pagina dell'invito con link (/invito/, 02/01/2027): le parti pure e le garanzie che si leggono dai file. Il giro a schermo è in e2e-render/invito-pagina.mjs. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const leggi = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const P = () => createRequire(import.meta.url)("../invito/invito.js");
const C = "Ab3-_6789012345678901x";

test("il codice si legge dal cancelletto; se c'è ed è scritto male non si ripiega su quello di prima", () => {
  const { codiceDa } = P();
  assert.equal(C.length, 22);
  assert.equal(codiceDa("#" + C, null), C);
  assert.equal(codiceDa("#" + C, "Zzzzzzzzzzzzzzzzzzzzzz"), C, "il link appena aperto vince");
  assert.equal(codiceDa("", C), C, "dopo il giro da Google o una ricarica");
  assert.equal(codiceDa("#", C), C);
  for (const brutto of ["#" + C.slice(1), "#" + C + "x", "#" + C.slice(0, 21) + "!", "#access_token=abc"]) assert.equal(codiceDa(brutto, C), "", brutto);
  assert.equal(codiceDa("#error=access_denied&error_code=x", C), C, "il ritorno andato male dal login di riserva non è un link nuovo");
  assert.equal(codiceDa("#error_description=x&error=y", C), C);
  assert.equal(codiceDa("", "corto"), "");
  assert.equal(codiceDa("", null), "");
});

test("la lingua: l'indirizzo, poi la scelta salvata nel sito, poi l'italiano", () => {
  const { lingua } = P();
  assert.equal(lingua("", null), "it");
  assert.equal(lingua("?lang=en", null), "en");
  assert.equal(lingua("", "en"), "en");
  assert.equal(lingua("?lang=it", "en"), "it");
  assert.equal(lingua("?x=1&lang=en", "it"), "en");
  assert.equal(lingua("?lang=xx", null), "it");
  assert.equal(lingua("", "de"), "it");
});

test("che cosa si vede, detto in una frase con l'accordo giusto", () => {
  const { cosa } = P();
  assert.equal(cosa(["palco", "nomi", "orari", "scaletta", "note"], "it"), "stage plot, orari e scaletta, sempre aggiornati");
  assert.equal(cosa(["scaletta"], "it"), "scaletta, sempre aggiornata");
  assert.equal(cosa(["palco"], "it"), "stage plot, sempre aggiornato");
  assert.equal(cosa(["scaletta", "logistica"], "it"), "scaletta e logistica, sempre aggiornate");
  assert.equal(cosa(["orari", "pasti", "logistica"], "it"), "orari, pasti e logistica, sempre aggiornati");
  assert.equal(cosa(["palco", "orari", "scaletta"], "en"), "the stage plot, schedule and set list, always up to date");
  assert.equal(cosa(["pasti"], "en"), "the meals, always up to date");
  assert.equal(cosa([], "it"), "", "una risposta senza parti non inventa niente");
  assert.equal(cosa(["<img>", "palco"], "it"), "stage plot, sempre aggiornato");
});

test("i browser dentro un'app, dove Google non fa entrare, si riconoscono; Safari e Chrome no", () => {
  const { dentroUnApp } = P();
  for (const ua of [
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/500.0]",
    "Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0 Mobile Safari/537.36",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Line/14.0",
  ]) assert.equal(dentroUnApp(ua), true, ua);
  for (const ua of [
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36",
    "",
  ]) assert.equal(dentroUnApp(ua), false, ua);
});

test("la pagina: niente indirizzo di provenienza, fuori dai motori di ricerca, niente terze parti, niente script nella pagina", () => {
  const h = leggi("invito/index.html");
  assert.match(h, /<meta name="referrer" content="no-referrer">/);
  assert.match(h, /<meta name="robots" content="noindex,nofollow">/);
  const csp = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(h)[1];
  assert.equal(csp, "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src https://vsodplqkuvnsdiikvmjb.supabase.co; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'");
  assert.ok(h.indexOf("Content-Security-Policy") < h.indexOf("<script"), "la regola viene prima degli script");
  const script = [...h.matchAll(/<script\b([^>]*)>/g)].map((m) => /src="([^"]+)"/.exec(m[1])?.[1]);
  assert.deepEqual(script, ["/orchestre/src/frame.js", "/accedi/google/avvio.js", "/biglietteria/accesso.js?v=1", "/invito/invito.js?v=1", "/biglietteria/scrivici.js?v=1"]);   // la casella «Scrivici» di tutte le pagine pubbliche: non porta via il codice (e2e)
  assert.doesNotMatch(h, /\son\w+=|<style|style="/, "niente gestori o stili nella pagina: la regola li bloccherebbe");
  assert.doesNotMatch(h, /https?:\/\/(?!vsodplqkuvnsdiikvmjb\.supabase\.co|stageplot\.it\/)/, "niente dall'esterno");
  assert.doesNotMatch(h, /<meta property="og:[^>]*#/, "l'anteprima nella chat non porta codici");
});

test("il codice non finisce nei registri né nell'archivio che resta: niente console, niente localStorage del codice, tolto dalla barra prima di tutto", () => {
  const js = leggi("invito/invito.js");
  assert.doesNotMatch(js, /console\./);
  assert.doesNotMatch(js, /localStorage\.setItem/);
  assert.doesNotMatch(js, /sendBeacon|gtag|dataLayer|sentry/i);
  assert.ok(js.indexOf("history.replaceState") > 0);
  assert.ok(js.indexOf("history.replaceState") < js.indexOf("A.sessione("), "la barra si pulisce prima di caricare la libreria dell'accesso");
});

test("la pagina è pubblicata e il service worker non ne tiene copie", () => {
  assert.match(leggi(".github/workflows/pages.yml"), /\n {12}accedi [^\n]* invito [^\n]*\\\n/);
  assert.match(leggi("sw.js"), /url\.pathname === "\/invito" \|\| url\.pathname\.indexOf\("\/invito\/"\) === 0/);
  assert.match(leggi(".github/workflows/pages.yml"), /test\/invito-pagina\.test\.mjs/);
});
