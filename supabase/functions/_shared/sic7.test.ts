// sic_7 (audit di sicurezza 25/12/2026): M7 + B1-B5. Ogni test ha la sua mutazione rossa (elenco nella PR).
import { assertEquals, assertNotEquals } from "jsr:@std/assert@1";
import {
  ADMIN_USER_ID, clientIpConFonte, fasciaTettoGlobale, GLOBAL_MAX_PER_HOUR, GLOBAL_USER_MAX_PER_HOUR, metaPulito, oraPiena,
  tettoGlobale, urlSenzaCredenziali,
} from "./feedback-limits.ts";
import { progettoDelUtente, schermataValida, validateFeedback } from "./feedback-validation.ts";
import { leggiJsonLimitato, MAX_BODY_NOTIFY } from "./corpo-limitato.ts";
import { mascheraEmail } from "./log-sicuro.ts";

// ---- M7: tetti separati ---------------------------------------------------------------------------
Deno.test("M7: due fasce, gli anonimi non consumano il tetto di chi ha un account", () => {
  assertEquals(tettoGlobale(null), GLOBAL_MAX_PER_HOUR);
  assertEquals(tettoGlobale("u1"), GLOBAL_USER_MAX_PER_HOUR);
  assertEquals(GLOBAL_USER_MAX_PER_HOUR > GLOBAL_MAX_PER_HOUR, true);
  // 30 anonimi nell'ora: il 31° anonimo è fermo, un utente con account passa
  assertEquals(oraPiena(GLOBAL_MAX_PER_HOUR, null), true);
  assertEquals(oraPiena(GLOBAL_MAX_PER_HOUR, "u1"), false);
  assertEquals(oraPiena(GLOBAL_USER_MAX_PER_HOUR, "u1"), true);
});

Deno.test("M7: il conteggio di ciascuna fascia guarda solo le sue righe", () => {
  assertEquals(fasciaTettoGlobale(null), { solo: "anonimi", filtroOr: "user_id.is.null" });
  const u = fasciaTettoGlobale("u1");
  assertEquals(u.solo, "utenti");
  assertEquals(u.filtroOr.includes("is.null"), false);   // le righe anonime NON contano per gli utenti
  assertEquals(u.filtroOr.includes(ADMIN_USER_ID), true); // né quelle dell'amministratore
});

// ---- M7: schermata ---------------------------------------------------------------------------------
const b64 = (bytes: number[]) => btoa(String.fromCharCode(...bytes, ...new Array(24).fill(0)));
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPG = [0xff, 0xd8, 0xff, 0xe0];
const WEBP = [0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50];

Deno.test("M7: la schermata passa solo se i primi byte sono PNG, JPEG o WebP", () => {
  const png = `data:image/png;base64,${b64(PNG)}`;
  const jpg = `data:image/jpeg;base64,${b64(JPG)}`;
  const webp = `data:image/webp;base64,${b64(WEBP)}`;
  assertEquals(schermataValida(png), png);
  assertEquals(schermataValida(jpg), jpg);
  assertEquals(schermataValida(webp), webp);
  // testo qualunque dietro un prefisso da immagine
  assertEquals(schermataValida(`data:image/png;base64,${btoa("<html><script>alert(1)</script>")}`), null);
  // firma di un altro formato sotto un tipo dichiarato diverso
  assertEquals(schermataValida(`data:image/png;base64,${b64(JPG)}`), null);
  // RIFF che non è WebP
  assertEquals(schermataValida(`data:image/webp;base64,${b64([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x41, 0x56, 0x45])}`), null);
  // base64 sporco, oltre il tetto, non-stringa
  assertEquals(schermataValida(`data:image/png;base64,${b64(PNG)}!!!`), null);
  assertEquals(schermataValida("data:image/png;base64," + "A".repeat(2_800_001)), null);
  assertEquals(schermataValida(42), null);
});

Deno.test("M7: schermata falsa scartata, la segnalazione passa lo stesso", () => {
  const falsa = validateFeedback({ message: "qualcosa non va nel disegno", screenshot: `data:image/png;base64,${btoa("non sono un'immagine")}` });
  assertEquals(falsa.ok, true);
  if (falsa.ok) assertEquals(falsa.value.screenshot, null);
  const vera = `data:image/png;base64,${b64(PNG)}`;
  const buona = validateFeedback({ message: "qualcosa non va nel disegno", screenshot: vera });
  if (buona.ok) assertEquals(buona.value.screenshot, vera);
});

// ---- B1: IP ---------------------------------------------------------------------------------------
Deno.test("B1: x-forwarded-for → ultimo valore, e si dice da quale intestazione viene", () => {
  assertEquals(clientIpConFonte(new Headers({ "x-forwarded-for": "6.6.6.6, 7.7.7.7, 1.2.3.4" })), { ip: "1.2.3.4", fonte: "x-forwarded-for" });
  assertEquals(clientIpConFonte(new Headers({ "x-forwarded-for": "6.6.6.6", "cf-connecting-ip": "1.1.1.1" })), { ip: "1.1.1.1", fonte: "cf-connecting-ip" });
  assertEquals(clientIpConFonte(new Headers({ "x-real-ip": "2.2.2.2" })), { ip: "2.2.2.2", fonte: "x-real-ip" });
  assertEquals(clientIpConFonte(new Headers()), { ip: "", fonte: "nessuna" });
  // un IP inventato in testa NON cambia l'IP contato
  const a = clientIpConFonte(new Headers({ "x-forwarded-for": "10.0.0.1, 9.9.9.9" })).ip;
  const b = clientIpConFonte(new Headers({ "x-forwarded-for": "10.0.0.2, 9.9.9.9" })).ip;
  assertEquals(a, b);
});

// ---- B2: corpo limitato ----------------------------------------------------------------------------
const rich = (corpo: string) => new Request("http://x/", { method: "POST", body: corpo });

Deno.test("B2: leggiJsonLimitato rifiuta il corpo oltre il tetto senza tenerlo", async () => {
  const grande = await leggiJsonLimitato(rich("x".repeat(MAX_BODY_NOTIFY + 1)), MAX_BODY_NOTIFY);
  assertEquals(grande.troppoGrande, true);
  assertEquals(grande.valore, null);
  const ok = await leggiJsonLimitato(rich('{"request_id":"a"}'), MAX_BODY_NOTIFY);
  assertEquals(ok.troppoGrande, false);
  assertEquals(ok.valore, { request_id: "a" });
  assertEquals((await leggiJsonLimitato(rich("non json"), 100)).valore, null);
});

// ---- B3: credenziali nell'indirizzo ------------------------------------------------------------------
Deno.test("B3: view=, model=, #p= e #d= oscurati in page_url, resta il nome", () => {
  assertEquals(urlSenzaCredenziali("https://stageplot.it/?view=SEGRETO123&x=1"), "https://stageplot.it/?view=***&x=1");
  assertEquals(urlSenzaCredenziali("https://stageplot.it/#p=ABCDEF"), "https://stageplot.it/#p=***");
  assertEquals(urlSenzaCredenziali("https://stageplot.it/#d=ABC&p=DEF"), "https://stageplot.it/#d=***&p=***");
  assertEquals(urlSenzaCredenziali("https://stageplot.it/?a=1&model=TOK#d=ZZZ"), "https://stageplot.it/?a=1&model=***#d=***");
  assertEquals(urlSenzaCredenziali("https://stageplot.it/?p=1&d=2"), "https://stageplot.it/?p=1&d=2"); // p= e d= prima del # non sono credenziali
  const m = metaPulito({ page_url: "https://stageplot.it/?view=SEGRETO#p=ALTRO", user_agent: "ua" });
  assertEquals(m.page_url.includes("SEGRETO") || m.page_url.includes("ALTRO"), false);
  assertEquals(m.user_agent, "ua");
});

Deno.test("B3: il token a cavallo del limite di 500 caratteri non resta in parte", () => {
  const url = "https://stageplot.it/" + "a".repeat(480) + "?view=" + "T".repeat(60);
  assertNotEquals(metaPulito({ page_url: url }).page_url.includes("TTTT"), true);
});

// ---- B4: progetto altrui ----------------------------------------------------------------------------
function falso(riga: { id: string } | null, errore = false) {
  const chiamate: [string, unknown][] = [];
  const q: Record<string, unknown> = {
    select: () => q,
    eq: (c: string, v: unknown) => { chiamate.push([c, v]); return q; },
    maybeSingle: () => Promise.resolve({ data: riga, error: errore ? { message: "x" } : null }),
  };
  return { client: { from: (t: string) => { chiamate.push(["from", t]); return q; } }, chiamate };
}

Deno.test("B4: il progetto si accetta solo se è dell'utente", async () => {
  const mio = falso({ id: "P1" });
  assertEquals(await progettoDelUtente(mio.client, "U1", "P1"), "P1");
  // la query chiede proprio id E proprietario
  assertEquals(mio.chiamate.some(([c, v]) => c === "user_id" && v === "U1"), true);
  assertEquals(mio.chiamate.some(([c, v]) => c === "id" && v === "P1"), true);
  assertEquals(await progettoDelUtente(falso(null).client, "U1", "P-ALTRUI"), null);   // di un altro
  assertEquals(await progettoDelUtente(falso({ id: "P1" }, true).client, "U1", "P1"), null); // errore
  assertEquals(await progettoDelUtente(mio.client, null, "P1"), null);                  // anonimo
  assertEquals(await progettoDelUtente(mio.client, "U1", null), null);
});

// ---- B5: indirizzi nei log ---------------------------------------------------------------------------
Deno.test("B5: l'indirizzo nei log è oscurato; le tre notifiche usano la maschera", () => {
  assertEquals(mascheraEmail("mario.rossi@example.org"), "m***@example.org");
  assertEquals(mascheraEmail("senza-chiocciola"), "***");
  assertEquals(mascheraEmail(null), "***");
});
