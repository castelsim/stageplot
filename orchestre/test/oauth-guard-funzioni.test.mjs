/* O1b (22/12/2026): un token OAuth di Supabase (claim `client_id`) vale come una sessione intera, quindi OGNI Edge Function che accetta un
   JWT utente deve respingerlo, tranne `mcp`. Questo controllo statico fallisce se:
   · una funzione che legge un JWT utente non passa dal guard `_shared/rifiuta-token-oauth.ts` PRIMA di usarlo;
   · una funzione nuova non è né protetta né nell'elenco delle «non toccate» con il suo motivo (così la decisione si prende, non si dimentica).
   Pure: nessuna rete, nessun database. */
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const FUNZIONI = fileURLToPath(new URL("../../supabase/functions/", import.meta.url));
const leggi = (p) => readFileSync(join(FUNZIONI, p), "utf8");
/* togli i commenti: un guard citato in un commento non conta, un `getUser` citato in un commento nemmeno */
const senzaCommenti = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

/* Funzioni che NON accettano un JWT utente (o che sono il connettore stesso). Il motivo è parte del test. */
export const NON_TOCCATE = {
  mcp: "è il connettore: l'unica funzione che deve accettare il token OAuth (lo verifica da sé: firma, iss, aud, client_id ammesso, sessione viva)",
  "orc-respond": "porta del musicista convocato: token nel link (hash), nessun JWT utente",
  "setup-request": "porta del musicista (richiesta di setup): token nel link, nessun JWT utente",
  "process-consultation-notifications": "worker: segreto dedicato (x-stageplot-worker-secret), nessun JWT utente",
  "orc-notify": "worker: segreto dedicato, nessun JWT utente",
  "retention-purge": "worker: segreto dedicato, nessun JWT utente",
  "stripe-webhook": "webhook di Stripe: firma Stripe, nessun JWT utente",
  "track-landing": "pagina pubblica senza login: nessun token da mostrare",
};

/* Dove un JWT utente viene letto/usato: nel file della funzione o nel gestore condiviso che essa importa */
const USA_JWT = /auth\.getUser\s*\(|utenteDa\s*\(|tokenDa\s*\(|headers\.get\(\s*["']authorization["']\s*\)/i;
const GUARD = /rifiutaTokenOAuth\s*\(|motivoRifiuto\s*\(/;

function sorgenti(nome) {
  const principale = leggi(`${nome}/index.ts`);
  const importati = [...principale.matchAll(/from\s+["']\.\.\/_shared\/([\w.-]+)\.ts["']/g)].map((m) => `_shared/${m[1]}.ts`)
    .filter((p) => p !== "_shared/rifiuta-token-oauth.ts" && existsSync(join(FUNZIONI, p))); // il modulo del guard definisce la funzione: non è una chiamata
  return [`${nome}/index.ts`, ...importati].map((p) => ({ p, s: senzaCommenti(leggi(p)) }));
}

const nomi = readdirSync(FUNZIONI, { withFileTypes: true }).filter((d) => d.isDirectory() && d.name !== "_shared" && existsSync(join(FUNZIONI, d.name, "index.ts"))).map((d) => d.name);

test("ogni funzione è protetta dal guard OAuth oppure elencata fra le «non toccate» con il motivo", () => {
  for (const n of nomi) {
    const file = sorgenti(n);
    /* D2: qualunque modulo `_shared` importato che legga un JWT utente conta, non solo i quattro `bgl-*` */
    const leggeJwt = file.some((f) => USA_JWT.test(f.s));
    if (n in NON_TOCCATE) continue;
    assert.ok(leggeJwt, `${n}: non legge nessun JWT utente ma non è in NON_TOCCATE (scrivi il motivo) — oppure il riconoscimento va aggiornato`);
    assert.ok(file.some((f) => GUARD.test(f.s)), `${n}: legge un JWT utente ma non chiama rifiutaTokenOAuth/motivoRifiuto (O1b)`);
  }
});

test("le funzioni «non toccate» esistono e non leggono davvero un JWT utente (tranne mcp, che è il connettore)", () => {
  for (const [n, motivo] of Object.entries(NON_TOCCATE)) {
    assert.ok(nomi.includes(n), `${n} è nell'elenco ma la funzione non esiste più`);
    assert.ok(motivo.length > 20, `${n}: serve il motivo`);
    if (n === "mcp") continue;
    const dentro = sorgenti(n).some((f) => /auth\.getUser\s*\(|headers\.get\(\s*["']authorization["']\s*\)/i.test(f.s));
    assert.equal(dentro, false, `${n}: ora legge un JWT utente: va protetta con il guard e tolta da NON_TOCCATE`);
  }
});

test("il guard viene chiamato PRIMA di usare il token (prima di getUser / utente())", () => {
  for (const n of nomi.filter((x) => !(x in NON_TOCCATE))) {
    for (const f of sorgenti(n)) {
      if (!GUARD.test(f.s)) continue;
      const g = f.s.search(GUARD);
      const uso = f.s.search(/auth\.getUser\s*\(|deps\.utente\s*\(/);
      if (uso !== -1) assert.ok(g < uso, `${f.p}: il guard sta dopo l'uso del token`);
    }
  }
});

test("la funzione mcp NON usa il guard (altrimenti il connettore non funziona)", () => {
  for (const f of sorgenti("mcp")) assert.equal(GUARD.test(f.s) || /rifiuta-token-oauth/.test(f.s), false, `${f.p} importa il guard`);
});

test("il censimento coincide con le funzioni protette dell'O1b (11) e della condivisione (3), delle app (2), delle proposte (1) e le non toccate (8)", () => {
  const protette = nomi.filter((n) => !(n in NON_TOCCATE));
  assert.deepEqual(protette.sort(), ["app-leggi", "app-scrivi", "bgl-account", "bgl-avvisa", "bgl-prenota", "condiviso-invita", "condiviso-leggi", "condiviso-link", "create-consultation", "get-shared-project", "my-feedback-replies",
    "orc-invite-notify", "orc-quote-notify", "orc-request-notify", "proposte", "save-shared-project", "submit-feedback"]);
  assert.equal(Object.keys(NON_TOCCATE).length, 8);
});

/* C1 (rilettura PR #355): chiamare il guard non basta. Nelle funzioni che hanno solo questo controllo la forma deve essere COMPLETA:
   `const x = rifiutaTokenOAuth(jwt, corsHeaders); if (x) return x;`, con `jwt` ricavato dall'intestazione Authorization e lo STESSO `jwt`
   passato poi alla prima `auth.getUser(`. Un risultato ignorato, una condizione rovesciata, un argomento vuoto o un'altra variabile sono rossi. */
const CON_GUARD_NEL_FILE = ["create-consultation", "get-shared-project", "my-feedback-replies", "orc-invite-notify", "orc-quote-notify",
  "orc-request-notify", "save-shared-project", "submit-feedback"];
const FORMA_GUARD = /const\s+(\w+)\s*=\s*rifiutaTokenOAuth\(\s*(\w+)\s*,\s*corsHeaders\s*\)\s*;\s*if\s*\(\s*\1\s*\)\s*return\s+\1\s*;/;

test("il guard ha la forma completa (risultato restituito) e lo stesso token arriva a getUser", () => {
  const protette = nomi.filter((n) => !(n in NON_TOCCATE) && !n.startsWith("bgl-") && n !== "condiviso-leggi" && n !== "condiviso-invita" && n !== "condiviso-link" && n !== "app-leggi" && n !== "app-scrivi" && n !== "proposte");   // la condivisione e le app hanno la porta in _shared: prove sotto
  assert.deepEqual([...protette].sort(), CON_GUARD_NEL_FILE, "l'elenco delle funzioni con guard nel file è cambiato: aggiornalo qui");
  for (const n of CON_GUARD_NEL_FILE) {
    const s = senzaCommenti(leggi(`${n}/index.ts`));
    const chiamate = s.match(/rifiutaTokenOAuth\(/g) ?? [];
    assert.equal(chiamate.length, 1, `${n}: il guard va chiamato una sola volta`);
    const m = FORMA_GUARD.exec(s);
    assert.ok(m, `${n}: forma incompleta: serve «const x = rifiutaTokenOAuth(jwt, corsHeaders); if (x) return x;»`);
    const jwt = m[2];
    assert.match(s.slice(0, m.index), new RegExp(`const\\s+${jwt}\\s*=\\s*authHeader\\b`), `${n}: «${jwt}» non viene dall'intestazione Authorization`);
    const dopo = s.slice(m.index + m[0].length);
    const g = /auth\.getUser\(\s*(\w+)\s*\)/.exec(dopo);
    if (g) assert.equal(g[1], jwt, `${n}: getUser riceve «${g[1]}», non lo stesso token passato al guard («${jwt}»)`);
    else assert.equal(n, "my-feedback-replies", `${n}: dopo il guard non c'è nessun auth.getUser(token)`);
  }
});

test("condiviso-leggi: senza token 401, poi il guard, poi lo stesso token arriva a getUser", () => {
  const porta = senzaCommenti(leggi("_shared/condivisi-porta.ts")), indice = senzaCommenti(leggi("condiviso-leggi/index.ts"));
  assert.match(porta, /const jwt = \(req\.headers\.get\("Authorization"\)[\s\S]{0,80}?;\s*if \(!jwt\) return json\(\{ error: "non_autenticato" \}, 401\);\s*const oauth = rifiutaTokenOAuth\(jwt, CORS_CONDIVISO\);\s*if \(oauth\) return oauth;/);
  assert.equal((porta.match(/deps\.utente\(/g) ?? []).length, 1);
  assert.match(porta, /deps\.utente\(jwt\)/);
  assert.match(indice, /utente: async \(jwt\) => \{\s*const \{ data, error \} = await supabase\.auth\.getUser\(jwt\);/);
});

test("condiviso-link: il guard, poi lo stesso token arriva a getUser; senza utente passa solo «guarda»", () => {
  const porta = senzaCommenti(leggi("_shared/condivisi-link.ts")), indice = senzaCommenti(leggi("condiviso-link/index.ts"));
  assert.match(porta, /const jwt = \(req\.headers\.get\("Authorization"\)[\s\S]{0,80}?;\s*if \(jwt\) \{\s*const oauth = rifiutaTokenOAuth\(jwt, CORS_CONDIVISO\);\s*if \(oauth\) return oauth;\s*\}/);
  assert.equal((porta.match(/deps\.utente\(/g) ?? []).length, 1);
  assert.match(porta, /deps\.utente\(jwt\)/);
  assert.match(porta, /if \(!uid && azione !== "guarda"\) return no\("non_autenticato", 401\);/);
  assert.match(indice, /utente: async \(jwt\) => \{\s*const \{ data, error \} = await supabase\.auth\.getUser\(jwt\);/);
  /* la funzione non scrive niente da sé: solo le porte del database, e il contatore */
  const porte = [...porta.matchAll(/"(cnd_[a-z_]+|landing_throttle_hit)"/g)].map((m) => m[1]).sort();
  assert.deepEqual([...new Set(porte)], ["cnd_link_accetta", "cnd_link_copia", "cnd_link_crea", "cnd_link_guarda", "landing_throttle_hit"]);
  assert.doesNotMatch(indice, /\.from\(/);
});

test("app-leggi: senza token 401, poi il guard, poi lo stesso token arriva a getUser", () => {
  const porta = senzaCommenti(leggi("_shared/app-lettura-porta.ts")), indice = senzaCommenti(leggi("app-leggi/index.ts"));
  assert.match(porta, /const jwt = \(req\.headers\.get\("Authorization"\)[\s\S]{0,80}?;\s*if \(!jwt\) return json\(\{ error: "non_autenticato" \}, 401\);\s*const oauth = rifiutaTokenOAuth\(jwt\);\s*if \(oauth\) return oauth;/);
  assert.equal((porta.match(/deps\.utente\(/g) ?? []).length, 1);
  assert.match(porta, /deps\.utente\(jwt\)/);
  assert.match(indice, /utente: async \(jwt\) => \{\s*const \{ data, error \} = await supabase\.auth\.getUser\(jwt\);/);
});

test("app-scrivi: senza token 401, poi il guard, poi lo stesso token arriva a getUser e alle scritture", () => {
  const porta = senzaCommenti(leggi("_shared/app-scrittura-porta.ts")), indice = senzaCommenti(leggi("app-scrivi/index.ts"));
  assert.match(porta, /const jwt = \(req\.headers\.get\("Authorization"\)[\s\S]{0,80}?;\s*if \(!jwt\) return errore\("non_autenticato", 401\);\s*const oauth = rifiutaTokenOAuth\(jwt\);\s*if \(oauth\) return oauth;/);
  assert.equal((porta.match(/deps\.utente\(/g) ?? []).length, 1);
  assert.match(porta, /deps\.utente\(jwt\)/);
  assert.match(porta, /deps\.come\(jwt\)/);
  assert.match(indice, /utente: async \(jwt\) => \{\s*const \{ data, error \} = await supabase\.auth\.getUser\(jwt\);/);
  /* la chiave di servizio non scrive mai nella scheda: le scritture passano solo da `come(jwt)` */
  assert.equal((porta.match(/deps\.servizio\(/g) ?? []).length, 2);
  for (const fn of porta.matchAll(/deps\.servizio\("([a-z_]+)"/g)) assert.ok(["landing_throttle_hit", "app_leggi_per"].includes(fn[1]), fn[1]);
});

test("proposte: senza token 401, poi il guard; la chiave di servizio non tocca le porte del proprietario né scrive la scheda", () => {
  const porta = senzaCommenti(leggi("_shared/proposte-porta.ts")), indice = senzaCommenti(leggi("proposte/index.ts"));
  assert.match(porta, /const jwt = \(req\.headers\.get\("Authorization"\)[\s\S]{0,80}?;\s*if \(!jwt\) return errore\("non_autenticato", 401\);\s*const oauth = rifiutaTokenOAuth\(jwt, CORS_CONDIVISO\);\s*if \(oauth\) return oauth;/);
  assert.equal((porta.match(/deps\.utente\(/g) ?? []).length, 1);
  assert.match(porta, /deps\.utente\(jwt\)/);
  assert.match(porta, /const servizio = deps\.servizio, mio = deps\.come\(jwt\);/);
  assert.match(indice, /utente: async \(jwt\) => \{\s*const \{ data, error \} = await supabase\.auth\.getUser\(jwt\);/);
  const conLaChiave = [...porta.matchAll(/(?:servizio\(|dati\(servizio, )"([a-z_]+)"/g)].map((m) => m[1]).sort();
  assert.deepEqual([...new Set(conLaChiave)], ["landing_throttle_hit", "prp_applica", "prp_contesto", "prp_mie", "prp_registra", "prp_ritira", "prp_scheda"]);
});
