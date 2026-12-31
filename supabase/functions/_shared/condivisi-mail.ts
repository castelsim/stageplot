// supabase/functions/_shared/condivisi-mail.ts
//
// La mail d'invito della condivisione (lotto 1c, 31/12/2026): contenuto, guardie di testo, invio e «Non scrivermi più». Il giro di `condiviso-invita`, senza rete né
// database propri, così si prova. CHI può mandare e QUANTE volte lo decide solo il database (`cnd_mail_prenota`, 0166): qui non si ripete nessuna di quelle regole.
//
// La mail porta nel nostro nome testo scritto da altri (nome di chi invita, titolo): sono le due sole cose libere, accorciate, ripulite da indirizzi web ed email,
// mai come HTML. Nessun campo di messaggio. Nei registri non finisce mai un indirizzo.

import { titoliPerCollaboratore } from "./condivisi.ts";
import { ambienteLocale, esc } from "./bgl-mail.ts";
import { RESEND_TIMEOUT_MS, tentaInvio } from "./tenta-invio.ts";
import { rifiutaTokenOAuth } from "./rifiuta-token-oauth.ts";
import { leggiCorpoLimitato } from "./corpo-limitato.ts";
import { CORS_CONDIVISO } from "./condivisi-porta.ts";
import type { EnvLike } from "./service-role-key.ts";

export const MITTENTE_INVITO = "stageplot.it <info@stageplot.it>";
const SITO = "https://stageplot.it";
/** il logo originale intero su targa bianca (si legge anche in modo scuro); indirizzo senza parametri: nessun tracciamento */
const LOGO = `${SITO}/marchio/logo_mail.png`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODICE = /^[0-9a-f]{128}$/;
/** i soli «perché no» che il pannello sa dire; tutto il resto è «errore» */
const MOTIVI = ["spento", "presto", "troppe", "destinatario", "non_trovato"];

export type InvitoMail = { apiKey: string; to: string; replyTo: string; subject: string; html: string; text: string; idempotencyKey: string; disiscrivi: string };
export type MailDeps = {
  utente: (jwt: string) => Promise<string | null>;
  rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
  invia: (m: InvitoMail) => Promise<{ ok: boolean; status: number }>;
  env: EnvLike;
  log?: (m: string) => void;
};
export type DatiInvito = { email: string; chi: { nome?: unknown; email: string }; titolo?: unknown; data?: unknown; parti?: unknown; scade_il: string; basta: string };
type Lingua = "it" | "en";

/** Testo di altri dentro una mail nostra. I programmi di posta trasformano in link tutto ciò che somiglia a un dominio, con qualunque estensione: la parola intera se ne va.
 *  Null = non è rimasto niente. */
export function testoSicuro(x: unknown, max: number): string | null {
  const t = String(typeof x === "string" ? x : "").slice(0, 1000).normalize("NFKC")
    .replace(/[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, "")
    // deno-lint-ignore no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f<>]/g, " ")
    .replace(/[\u3002\uFF61]/g, ".")   // il punto ideografico vale come punto in un indirizzo
    .split(/\s+/)
    .filter((p) => p && !/:\/\/|@|www\.|^(?:mailto|javascript|data|tel):|[\p{L}\p{N}-]\.\p{L}{2,}|(?:\d{1,3}\.){3}\d{1,3}/iu.test(p))
    .join(" ");
  return Array.from(t).slice(0, max).join("").replace(/^[\s,;:·–—-]+|[\s,;:·–—-]+$/g, "") || null;
}

const PARTI: Record<Lingua, Record<string, string>> = {
  it: { palco: "stage plot", orari: "orari", scaletta: "scaletta", pasti: "pasti", logistica: "logistica" },
  en: { palco: "stage plot", orari: "schedule", scaletta: "set list", pasti: "meals", logistica: "logistics" },
};
function fraseParti(parti: unknown, l: Lingua): string {
  const n = Object.keys(PARTI[l]).filter((p) => Array.isArray(parti) && parti.includes(p)).map((p) => PARTI[l][p]);
  return n.length < 2 ? n.join("") : n.slice(0, -1).join(", ") + (l === "it" ? " e " : " and ") + n[n.length - 1];
}
const giorno = (iso: string, l: Lingua, lungo: boolean): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : new Intl.DateTimeFormat(l === "it" ? "it-IT" : "en-GB", lungo ? { timeZone: "Europe/Rome", weekday: "long", day: "numeric", month: "long", year: "numeric" } : { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
};

export function mailInvito(d: DatiInvito, invito: string, lingua: Lingua): { subject: string; html: string; text: string } {
  const it = lingua === "it";
  const chi = testoSicuro(d.chi.nome, 40) ?? d.chi.email;
  // il titolo passa prima dal filtro della pagina (soldi, telefoni, codici…), poi perde ciò che può diventare un link
  const filtrato = titoliPerCollaboratore({ inviti: [{ id: invito, titolo: d.titolo, parti: d.parti }] }) as { inviti: { titolo?: string }[] };
  const grezzo = filtrato.inviti[0]?.titolo, titolo = grezzo && grezzo !== "Concerto" ? testoSicuro(grezzo, 60) : null;
  const concerto = titolo ? (it ? `«${titolo}»` : `“${titolo}”`) : it ? "un concerto" : "a concert";
  const quando = typeof d.data === "string" && /^\d{4}-\d\d-\d\d$/.test(d.data) ? giorno(d.data + "T12:00:00Z", lingua, true) : "";
  const cosa = fraseParti(d.parti, lingua), scade = giorno(d.scade_il, lingua, false);
  const link = `${SITO}/app/?invito=${invito}`, basta = `${SITO}/app/?basta=${d.basta}`, privacy = `${SITO}/privacy/`;
  const subject = it ? `${chi} ti ha invitato a un concerto su stageplot.it` : `${chi} invited you to a concert on stageplot.it`;
  const t = it
    ? {
      ciao: "Ciao,",
      invitato: `${chi} (${d.chi.email}) ti ha invitato a vedere ${concerto}, ${quando ? quando + ", " : ""}su stageplot.it.`,
      vedrai: cosa ? `Vedrai ${cosa}, sempre aggiornati.` : "",
      apri: "Apri l'invito",
      entra: `Entra con questo indirizzo Google: ${d.email}. Serve un account Google, è gratuito.`,
      vale: scade ? `L'invito vale fino al ${scade}.` : "",
      ignora: "Se non conosci chi ti scrive, ignora questo messaggio: non succede niente.",
      perche: `Ricevi questa mail perché ${d.chi.email} ha scritto il tuo indirizzo su stageplot.it.`,
      basta: "Non scrivermi più",
      dati: "Come trattiamo i dati",
    }
    : {
      ciao: "Hi,",
      invitato: `${chi} (${d.chi.email}) invited you to see ${concerto}, ${quando ? quando + ", " : ""}on stageplot.it.`,
      vedrai: cosa ? `You will see the ${cosa}, always up to date.` : "",
      apri: "Open the invitation",
      entra: `Sign in with this Google address: ${d.email}. You need a Google account; it is free.`,
      vale: scade ? `The invitation is valid until ${scade}.` : "",
      ignora: "If you don't know the sender, just ignore this message: nothing happens.",
      perche: `You received this email because ${d.chi.email} entered your address on stageplot.it.`,
      basta: "Do not email me again",
      dati: "Privacy",
    };
  const text = [t.ciao, "", t.invitato, ...(t.vedrai ? [t.vedrai] : []), "", `${t.apri}: ${link}`, "", t.entra, ...(t.vale ? [t.vale] : []), "", t.ignora, "", "—", t.perche,
    `${t.basta}: ${basta}`, `${t.dati}: ${privacy}`].join("\n");
  /* veste Tavola: inchiostro #17233d, linee #b9c3d0, angoli 3px. Gli stili in riga valgono per tutti; il modo scuro solo dove il programma di posta lo legge */
  const p = (x: string, cl = "t", stile = "font-size:16px;line-height:23px;margin:0 0 14px;color:#17233d") => `<p class="${cl}" style="${stile}">${x}</p>`;
  const html = `<!doctype html><html lang="${lingua}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">
<style>@media (prefers-color-scheme:dark){.f{background:#11151b!important}.c{background:#1a2029!important;border-color:#465265!important}.t{color:#eef1f6!important}.s,.s a{color:#adb7c6!important;border-color:#465265!important}.b{background:#eef1f6!important;color:#17233d!important}}</style></head>
<body class="f" style="margin:0;padding:24px 12px;background:#dde3ea;font-family:Barlow,Arial,Helvetica,sans-serif">
<div class="c" style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #b9c3d0;border-radius:3px;padding:20px 14px 24px">
<div style="margin:0 0 18px"><img src="${LOGO}" width="240" height="66" alt="stageplot.it" style="display:block;border:0;border-radius:3px;background:#ffffff;color:#17233d;font-size:22px;font-weight:bold"></div>
<div style="padding:0 10px">
${p(esc(t.ciao))}${p(esc(t.invitato))}${t.vedrai ? p(esc(t.vedrai)) : ""}
${p(`<a class="b" href="${esc(link)}" style="display:inline-block;background:#17233d;color:#ffffff;text-decoration:none;font-weight:bold;padding:11px 20px;border-radius:3px">${esc(t.apri)}</a>`)}
${p(esc(t.entra))}${t.vale ? p(esc(t.vale)) : ""}${p(esc(t.ignora))}
${p(`${esc(t.perche)}<br><a href="${esc(basta)}" style="color:#52607a">${esc(t.basta)}</a> · <a href="${privacy}" style="color:#52607a">${esc(t.dati)}</a>`, "s", "font-size:12px;line-height:18px;color:#52607a;margin:0;border-top:1px solid #b9c3d0;padding-top:12px")}
</div></div></body></html>`;
  return { subject, html, text };
}

/** Resend. «Rispondi a» è chi invita; `List-Unsubscribe` è il «Non scrivermi più» a un clic dei programmi di posta. Può lanciare (rete): chi chiama usa `tentaInvio`. */
export async function inviaInvito(m: InvitoMail, fetchFn: typeof fetch = fetch): Promise<{ ok: boolean; status: number }> {
  const res = await fetchFn("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Authorization": `Bearer ${m.apiKey}`, "Content-Type": "application/json", "Idempotency-Key": m.idempotencyKey },
    signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
    body: JSON.stringify({ from: MITTENTE_INVITO, to: [m.to], reply_to: m.replyTo, subject: m.subject, html: m.html, text: m.text,
      headers: { "List-Unsubscribe": `<${m.disiscrivi}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } }),
  });
  await res.body?.cancel().catch(() => {});
  return { ok: res.ok, status: res.status };
}

export async function gestisciInvita(req: Request, deps: MailDeps): Promise<Response> {
  const log = deps.log ?? ((m: string) => console.error(m));
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS_CONDIVISO, "Content-Type": "application/json", "Cache-Control": "no-store" } });
  const no = (motivo: string) => json({ ok: true, inviata: false, motivo });
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_CONDIVISO });
  const dalLink = new URL(req.url).searchParams.get("t");
  // aprire il link non blocca niente: antivirus e anteprime aprono da soli. Si va alla pagina che chiede un tocco
  if (req.method === "GET" && dalLink && CODICE.test(dalLink)) return new Response(null, { status: 303, headers: { Location: `${SITO}/app/?basta=${dalLink}` } });
  if (req.method !== "POST") return json({ error: "metodo_non_ammesso" }, 405);
  try {
    const corpo = await leggiCorpoLimitato(req, 2000);
    let q: Record<string, unknown> = {};
    try { const x = JSON.parse(corpo.testo); if (x && typeof x === "object" && !Array.isArray(x)) q = x; } catch { /* un clic dal programma di posta manda un modulo, non JSON */ }

    /* «Non scrivermi più»: nessun accesso, vale il codice firmato che sta solo nella mail */
    if (dalLink !== null || q.basta !== undefined) {
      const codice = String(dalLink ?? q.basta);
      if (!CODICE.test(codice)) return json({ error: "non_trovato" }, 404);
      const r = await deps.rpc("cnd_mail_basta", { p_codice: codice });
      if (r.error) { log("condiviso-invita, basta: " + r.error.message); return json({ error: "riprova" }, 503); }
      return (r.data as { ok?: unknown } | null)?.ok === true ? json({ ok: true }) : json({ error: "non_trovato" }, 404);
    }

    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\b\s*/i, "").trim();
    if (!jwt) return json({ error: "non_autenticato" }, 401);
    const oauth = rifiutaTokenOAuth(jwt, CORS_CONDIVISO);
    if (oauth) return oauth;
    const uid = await deps.utente(jwt);
    if (!uid || !UUID.test(uid)) return json({ error: "non_autenticato" }, 401);
    const invito = typeof q.invito === "string" && UUID.test(q.invito) ? q.invito : null;
    if (!invito) return no("non_trovato");

    const { data, error } = await deps.rpc("cnd_mail_prenota", { p_uid: uid, p_invito: invito });
    const d = data as (DatiInvito & { ok?: unknown; errore?: unknown; riga?: unknown }) | null;
    if (error || !d) { log("condiviso-invita, database: " + (error?.message ?? "risposta vuota")); return json({ error: "riprova" }, 503); }
    if (d.ok !== true) return no(MOTIVI.includes(String(d.errore)) ? String(d.errore) : "errore");
    const esito = async (ok: boolean) => { const r = await deps.rpc("cnd_mail_esito", { p_riga: d.riga, p_ok: ok }); if (r.error) log("condiviso-invita, esito: " + r.error.message); };

    const chiave = (deps.env.get("RESEND_API_KEY") ?? "").trim(), base = deps.env.get("SUPABASE_URL");
    if (ambienteLocale(base) || !chiave) { log("condiviso-invita: mail non inviata: " + (chiave ? "ambiente locale" : "RESEND_API_KEY assente")); await esito(false); return no("errore"); }
    const mail = mailInvito(d, invito, q.lingua === "en" ? "en" : "it");
    let risposta: boolean | null = null;   // null = non si sa se è partita (rete, tempo scaduto): il posto resta occupato
    const partita = await tentaInvio(async () => {
      try {
        const r = await deps.invia({ apiKey: chiave, to: d.email, replyTo: d.chi.email, ...mail, idempotencyKey: "condivisi-invito-" + String(d.riga), disiscrivi: `${base}/functions/v1/condiviso-invita?t=${d.basta}` });
        risposta = r.ok;
        return r;
      } catch (e) { throw new Error(e instanceof Error ? e.name : "errore"); }   // `tentaInvio` stampa il messaggio: mai pezzi della richiesta nel registro
    });
    if (risposta !== null) await esito(partita);
    if (!partita) { log("condiviso-invita: mail non partita, invio " + String(d.riga)); return no("errore"); }
    return json({ ok: true, inviata: true, email: d.email });
  } catch (e) {
    log("condiviso-invita: " + (e instanceof Error ? e.name : "errore"));
    return json({ error: "riprova" }, 503);
  }
}
