// La mail d'invito (lotto 1c). Nessuna mail vera: l'invio è finto. Solo dati inventati.
import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.19";
import { gestisciInvita, inviaInvito, type InvitoMail, mailInvito, type MailDeps, MITTENTE_INVITO, testoSicuro } from "./condivisi-mail.ts";

const UID = "00000000-0000-4000-8000-0000000000a1", INVITO = "30000000-0000-4000-8000-000000000001", CODICE = "ab".repeat(64);
const DATI = {
  ok: true, riga: 7, email: "anna@esempio.test", chi: { nome: "Marta Prova", email: "marta@esempio.test" }, titolo: "Note d'inverno", luogo: "Teatro di Montelago",
  data: "2027-01-16", parti: ["palco", "orari", "scaletta", "nomi"], scade_il: "2027-01-30T10:00:00+00:00", basta: CODICE,
};
const jwt = (extra: Record<string, unknown> = {}) => "x." + btoa(JSON.stringify({ role: "authenticated", ...extra })).replace(/=+$/, "") + ".y";

function deps(cambia: Partial<{ prenota: unknown; resend: { ok: boolean; status: number } | "lancia"; utente: string | null; env: Record<string, string>; dbGiu: boolean; basta: unknown }> = {}) {
  const chiamate: { fn: string; args: Record<string, unknown> }[] = [], mandate: InvitoMail[] = [], righe: string[] = [];
  const env: Record<string, string> = { SUPABASE_URL: "https://progetto.supabase.co", RESEND_API_KEY: "finta", ...cambia.env };
  const d: MailDeps = {
    utente: () => Promise.resolve(cambia.utente === undefined ? UID : cambia.utente),
    rpc: (fn, args) => {
      chiamate.push({ fn, args });
      if (cambia.dbGiu) return Promise.resolve({ data: null, error: { message: "giù" } });
      const data = fn === "cnd_mail_prenota" ? (cambia.prenota ?? DATI) : fn === "cnd_mail_basta" ? (cambia.basta ?? { ok: true }) : null;
      return Promise.resolve({ data, error: null });
    },
    invia: (m) => { mandate.push(m); if (cambia.resend === "lancia") return Promise.reject(new Error("rete anna@esempio.test")); return Promise.resolve(cambia.resend ?? { ok: true, status: 200 }); },
    env: { get: (k) => env[k] },
    log: (m) => righe.push(m),
  };
  return { d, chiamate, mandate, righe, esiti: () => chiamate.filter((c) => c.fn === "cnd_mail_esito").map((c) => c.args.p_ok) };
}
const chiedi = (corpo: unknown, token: string | null = jwt(), url = "https://x.test/condiviso-invita", metodo = "POST") =>
  new Request(url, { method: metodo, headers: token ? { Authorization: "Bearer " + token } : {}, body: metodo === "POST" ? (typeof corpo === "string" ? corpo : JSON.stringify(corpo)) : undefined });
const esito = async (r: Response) => [r.status, await r.json()] as const;

Deno.test("senza accesso, con un token di un'app esterna o non valido: 401 e niente database", async () => {
  for (const [token, utente] of [[null, UID], [jwt({ client_id: "app" }), UID], [jwt(), null]] as const) {
    const x = deps({ utente });
    assertEquals((await gestisciInvita(chiedi({ invito: INVITO }, token), x.d)).status, 401);
    assertEquals(x.chiamate.length + x.mandate.length, 0);
  }
});

Deno.test("un invito scritto male non arriva al database", async () => {
  const x = deps();
  for (const corpo of [{}, { invito: "1" }, "non json", [INVITO]]) assertEquals(await esito(await gestisciInvita(chiedi(corpo), x.d)), [200, { ok: true, inviata: false, motivo: "non_trovato" }]);
  assertEquals(x.chiamate.length + x.mandate.length, 0);
});

Deno.test("la mail parte: al destinatario, con «rispondi a» di chi invita, e l'esito si segna", async () => {
  const x = deps();
  assertEquals(await esito(await gestisciInvita(chiedi({ invito: INVITO, lingua: "it" }), x.d)), [200, { ok: true, inviata: true, email: "anna@esempio.test" }]);
  assertEquals(x.chiamate[0], { fn: "cnd_mail_prenota", args: { p_uid: UID, p_invito: INVITO } });
  assertEquals(x.mandate.length, 1);
  const m = x.mandate[0];
  assertEquals([m.to, m.replyTo, m.idempotencyKey], ["anna@esempio.test", "marta@esempio.test", "condivisi-invito-7"]);
  assertEquals(m.disiscrivi, "https://progetto.supabase.co/functions/v1/condiviso-invita?t=" + CODICE);
  assertEquals(m.subject, "Marta Prova ti ha invitato a un concerto su stageplot.it");
  for (const pezzo of ["marta@esempio.test", "«Note d'inverno»", "sabato 16 gennaio 2027", "stage plot, orari e scaletta", "https://stageplot.it/app/?invito=" + INVITO,
    "anna@esempio.test", "account Google", "30/01/2027", "https://stageplot.it/app/?basta=" + CODICE, "https://stageplot.it/privacy/", "non succede niente"]) assertStringIncludes(m.text, pezzo);
  assert(!m.text.includes("Montelago"), "il luogo non è nel testo approvato");
  assertEquals(x.esiti(), [true]);
});

Deno.test("in inglese", async () => {
  const x = deps();
  await gestisciInvita(chiedi({ invito: INVITO, lingua: "en" }), x.d);
  assertEquals(x.mandate[0].subject, "Marta Prova invited you to a concert on stageplot.it");
  for (const pezzo of ["Saturday, 16 January 2027", "stage plot, schedule and set list", "Google address: anna@esempio.test", "Do not email me again"]) assertStringIncludes(x.mandate[0].text, pezzo);
});

Deno.test("le guardie del database dicono perché: nessuna mail parte", async () => {
  for (const motivo of ["spento", "presto", "troppe", "destinatario", "non_trovato"]) {
    const x = deps({ prenota: { ok: false, errore: motivo } });
    assertEquals(await esito(await gestisciInvita(chiedi({ invito: INVITO }), x.d)), [200, { ok: true, inviata: false, motivo }]);
    assertEquals(x.mandate.length, 0);
  }
  const x = deps({ prenota: { ok: false, errore: "qualcosa di interno" } });
  assertEquals((await (await gestisciInvita(chiedi({ invito: INVITO }), x.d)).json()).motivo, "errore");
});

Deno.test("Resend rifiuta: si segna fallita; non risponde: resta incerta; nel registro mai un indirizzo", async () => {
  const no = deps({ resend: { ok: false, status: 422 } });
  assertEquals((await (await gestisciInvita(chiedi({ invito: INVITO }), no.d)).json()), { ok: true, inviata: false, motivo: "errore" });
  assertEquals(no.esiti(), [false]);
  const giu = deps({ resend: "lancia" }), console_: string[] = [], vera = console.error;
  console.error = (...x: unknown[]) => { console_.push(x.join(" ")); };
  try { assertEquals((await (await gestisciInvita(chiedi({ invito: INVITO }), giu.d)).json()).motivo, "errore"); } finally { console.error = vera; }
  for (const r of console_) assert(!r.includes("@"), r);
  assertEquals(giu.esiti(), []);
  for (const r of [...no.righe, ...giu.righe]) assert(!r.includes("@"), r);
});

Deno.test("in locale o senza chiave non si spedisce niente", async () => {
  const casi: Record<string, string>[] = [{ SUPABASE_URL: "http://127.0.0.1:54321" }, { RESEND_API_KEY: " " }];
  for (const env of casi) {
    const x = deps({ env });
    assertEquals((await (await gestisciInvita(chiedi({ invito: INVITO }), x.d)).json()).motivo, "errore");
    assertEquals([x.mandate.length, x.esiti()], [0, [false]]);
  }
});

Deno.test("database che non risponde: 503", async () => {
  const x = deps({ dbGiu: true });
  assertEquals((await gestisciInvita(chiedi({ invito: INVITO }), x.d)).status, 503);
  assertEquals(x.mandate.length, 0);
});

Deno.test("testo sicuro: via indirizzi web di qualunque estensione, email, HTML e caratteri nascosti", () => {
  for (const [dato, atteso] of [
    ["Marta Prova", "Marta Prova"], ["Vinci su premio.vip ora", "Vinci su ora"], ["clicca https://male.example/x?a=1", "clicca"], ["www.male.pl gratis", "gratis"],
    ["scrivi a truffa@male.co subito", "scrivi a subito"], ["male。com offerta", "offerta"], ["ma\u200Ble.\u202Ecom ciao", "ciao"], ["<a href=x>Ciao</a>", "a href=x Ciao /a"],
    ["192.168.0.1 qui", "qui"], ["Ciao\r\nBcc: tutti", "Ciao Bcc: tutti"], ["sito . com", "sito . com"],
  ]) assertEquals(testoSicuro(dato, 60), atteso, dato);
  assertEquals(testoSicuro("premio.vip", 60), null);
  assertEquals(testoSicuro("parola ".repeat(30), 40)!.length <= 40, true);
});

Deno.test("nome e titolo cattivi non portano link né HTML nella mail; senza titolo è «un concerto»", () => {
  const m = mailInvito({ ...DATI, chi: { nome: "<img src=x> premio.vip", email: "marta@esempio.test" }, titolo: "Gratis https://male.example www.male.it" }, INVITO, "it");
  for (const t of [m.subject, m.text, m.html]) { assert(!/male\.|premio\.vip|<img/i.test(t), t); }
  for (const h of m.html.match(/href="[^"]*"/g) ?? []) assert(/^href="(https:\/\/stageplot\.it\/|mailto:)/.test(h), h);
  const s = mailInvito({ ...DATI, chi: { nome: null, email: "marta@esempio.test" }, titolo: "Compenso 500 euro", data: null }, INVITO, "it");
  assertEquals(s.subject, "marta@esempio.test ti ha invitato a un concerto su stageplot.it");
  assertStringIncludes(s.text, "a vedere un concerto, su stageplot.it.");
});

Deno.test("«Pasti» solo dove è segnato: il titolo che è un pasto non esce nemmeno nella mail; con «tutti» sì", () => {
  const cena = { ...DATI, titolo: "Cena di gala ore 20:30", parti: ["pasti"] };
  for (const d of [mailInvito({ ...cena, pasti_solo: true }, INVITO, "it"), mailInvito({ ...cena, parti: ["orari"] }, INVITO, "it")]) {
    for (const x of [d.text, d.html, d.subject]) assert(!/Cena|20:30/.test(x), x.slice(0, 300));
    assertStringIncludes(d.text, "un concerto");
  }
  for (const solo of [false, undefined]) assertStringIncludes(mailInvito({ ...cena, pasti_solo: solo }, INVITO, "it").text, "Cena di gala");
});

Deno.test("«Non scrivermi più»: senza accesso, solo col codice intero; aprire il link non blocca niente", async () => {
  const x = deps();
  assertEquals(await esito(await gestisciInvita(chiedi({ basta: CODICE }, null), x.d)), [200, { ok: true }]);
  assertEquals(x.chiamate, [{ fn: "cnd_mail_basta", args: { p_codice: CODICE } }]);
  const unTocco = deps();
  const r = await gestisciInvita(chiedi("List-Unsubscribe=One-Click", null, "https://x.test/condiviso-invita?t=" + CODICE), unTocco.d);
  assertEquals([r.status, unTocco.chiamate.length], [200, 1]);
  const apri = deps();
  const g = await gestisciInvita(chiedi(null, null, "https://x.test/condiviso-invita?t=" + CODICE, "GET"), apri.d);
  assertEquals([g.status, g.headers.get("location"), apri.chiamate.length], [303, "https://stageplot.it/app/?basta=" + CODICE, 0]);
  const male = deps();
  for (const c of ["abc", CODICE + "0", "z".repeat(128)]) assertEquals((await gestisciInvita(chiedi({ basta: c }, null), male.d)).status, 404);
  assertEquals(male.chiamate.length, 0);
  assertEquals((await gestisciInvita(chiedi({ basta: CODICE }, null), deps({ basta: { ok: false } }).d)).status, 404);
});

Deno.test("la chiamata a Resend: mittente, rispondi-a, disiscrizione a un clic", async () => {
  let corpo: Record<string, unknown> = {}, intestazioni: Headers = new Headers();
  const finto = ((_u: string, o: RequestInit) => { corpo = JSON.parse(String(o.body)); intestazioni = new Headers(o.headers); return Promise.resolve(new Response("{}", { status: 200 })); }) as typeof fetch;
  await inviaInvito({ apiKey: "finta", to: "anna@esempio.test", replyTo: "marta@esempio.test", subject: "s", html: "h", text: "t", idempotencyKey: "k", disiscrivi: "https://d.test/x" }, finto);
  assertEquals([corpo.from, corpo.to, corpo.reply_to], ["stageplot.it <info@stageplot.it>", ["anna@esempio.test"], "marta@esempio.test"]);
  assertEquals(corpo.headers, { "List-Unsubscribe": "<https://d.test/x>", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
  assertEquals(intestazioni.get("Idempotency-Key"), "k");
});

Deno.test("indirizzo senza punto, e un'email strana non diventa HTML", () => {
  assertEquals(testoSicuro("vai su http://server ora", 60), "vai su ora");
  assertEquals(testoSicuro("apri www.sito e basta", 60), "apri e basta");
  const m = mailInvito({ email: "a<i>@esempio.test", chi: { nome: "Anna", email: "b<u>@esempio.test" }, parti: ["palco"], scade_il: "2027-01-30T10:00:00Z", basta: "ab".repeat(64) }, "10000000-0000-4000-8000-0000000000a1", "it");
  assert(!/<i>|<u>/.test(m.html), m.html);
});

const APPROVATA = { email: "anna@esempio.test", chi: { nome: "Marta Prova", email: "marta@esempio.test" }, titolo: "Serata di prova", data: "2027-05-10", parti: ["palco", "orari"], scade_il: "2027-06-01T10:00:00Z", basta: "ab".repeat(64) };
const ID = "10000000-0000-4000-8000-0000000000a1";

Deno.test("veste approvata il 31/12: mittente info@, il solo nome come firma in fondo, niente immagini, testo semplice invariato", () => {
  assertEquals(MITTENTE_INVITO, "stageplot.it <info@stageplot.it>");
  for (const l of ["it", "en"] as const) {
    const m = mailInvito(APPROVATA, ID, l);
    assert(!/<img|<svg|url\(|<link|@import|<script/.test(m.html), "nessuna immagine né risorsa da fuori");
    const firma = m.html.search(/stageplot<span style="color:#4d82f5">\.<\/span>it<\/p>/);
    assert(firma > m.html.indexOf(l === "it" ? "Se non conosci" : "If you don") && firma < m.html.indexOf('class="s"'), "il nome chiude la mail, prima del piede");
    assert(/<div class="c"[^>]*>\s*<p class="t"[^>]*>(Ciao,|Hi,)</.test(m.html), "la mail comincia dal saluto");
    assert(/<p class="t" style="font-size:22px;[^"]*font-weight:bold;[^"]*color:#17233d">stageplot</.test(m.html), "22 px, grassetto, inchiostro (chiaro in scuro con .t)");
  }
  const it = mailInvito(APPROVATA, ID, "it");
  assertEquals(it.text, ["Ciao,", "", "Marta Prova (marta@esempio.test) ti ha invitato a vedere «Serata di prova», lunedì 10 maggio 2027, su stageplot.it.", "Vedrai stage plot e orari, sempre aggiornati.", "",
    "Apri l'invito: https://stageplot.it/app/?invito=" + ID, "", "Entra con questo indirizzo Google: anna@esempio.test. Serve un account Google, è gratuito.", "L'invito vale fino al 01/06/2027.", "",
    "Se non conosci chi ti scrive, ignora questo messaggio: non succede niente.", "", "—", "Ricevi questa mail perché marta@esempio.test ha scritto il tuo indirizzo su stageplot.it.",
    "Non scrivermi più: https://stageplot.it/app/?basta=" + "ab".repeat(64), "Come trattiamo i dati: https://stageplot.it/privacy/"].join("\n"));
});
