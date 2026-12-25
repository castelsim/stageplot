// sic_7 (audit di sicurezza 25/12/2026, B2 e B5): le Edge Function pubbliche non leggono il corpo per intero e non
// scrivono indirizzi email nei log. Controllo sul sorgente: le funzioni non si importano (partono con Deno.serve).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const f = (n) => readFileSync(new URL(`../supabase/functions/${n}/index.ts`, import.meta.url), "utf8");
const senzaCommenti = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/ .*$/gm, "");

test("B2: nessuna funzione pubblica legge il corpo con req.json()/req.text()", () => {
  for (const n of ["orc-respond", "setup-request", "track-landing", "orc-request-notify", "orc-quote-notify", "orc-invite-notify", "stripe-webhook", "save-shared-project", "my-feedback-replies"]) {
    const src = senzaCommenti(f(n));
    assert.equal(/req\.(json|text)\(\)/.test(src), false, `${n}: legge il corpo senza tetto`);
    assert.equal(/leggiCorpoLimitato|leggiJsonLimitato/.test(src), true, `${n}: non usa la lettura limitata`);
  }
});

test("B5: in modalità log gli indirizzi sono oscurati", () => {
  for (const n of ["orc-request-notify", "orc-quote-notify"]) {
    const righe = f(n).split("\n").filter((r) => r.includes("[log]"));
    assert.ok(righe.length > 0, `${n}: nessuna riga di log trovata`);
    for (const r of righe) assert.ok(r.includes("mascheraEmail("), `${n}: ${r.trim()}`);
  }
});

test("B4 e M7: submit-feedback usa davvero il controllo del progetto e il filtro della fascia", () => {
  const src = senzaCommenti(f("submit-feedback"));
  assert.ok(/f\.project_id\s*=\s*await progettoDelUtente\(\s*supabase\s*,\s*f\.user_id\s*,\s*f\.project_id\s*\)/.test(src), "manca il controllo del progetto dell'utente");
  assert.ok(/\.or\(\s*fascia\.filtroOr\s*\)/.test(src), "il conteggio non usa il filtro della fascia");
  assert.ok(/oraPiena\(\s*nellOra\s*,\s*f\.user_id\s*\)/.test(src), "il tetto non distingue la fascia");
});

const sh = (n) => readFileSync(new URL(`../supabase/functions/_shared/${n}.ts`, import.meta.url), "utf8");

test("sic_12 #4: bgl-prenota, bgl-avvisa, bgl-account non leggono il corpo con arrayBuffer()", () => {
  for (const n of ["bgl-prenota", "bgl-avvisa", "bgl-account"]) {
    const src = senzaCommenti(sh(n));
    assert.equal(/arrayBuffer\(\)/.test(src), false, `${n}: legge il corpo per intero`);
    assert.equal(/leggiCorpoLimitato\(/.test(src), true, `${n}: non usa la lettura limitata`);
  }
});

test("sic_12 #17: ogni send( di orc-notify sta dentro tentaInvio(() =>", () => {
  const src = senzaCommenti(f("orc-notify"));
  const chiamate = src.split("\n").filter((r) => /\bsend\(\s*resendKey/.test(r) && !/function\s+send|const\s+send/.test(r));
  assert.ok(chiamate.length >= 3, "attese almeno 3 chiamate a send");
  for (const r of chiamate) assert.ok(/tentaInvio\(\(\)\s*=>\s*send\(/.test(r), `send senza tentaInvio: ${r.trim()}`);
});
