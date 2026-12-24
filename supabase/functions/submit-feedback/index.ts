// supabase/functions/submit-feedback/index.ts
import { createClient } from "jsr:@supabase/supabase-js@2.108.2";
import { corsHeaders } from "../_shared/cors.ts";
import { elementoRichiedeUtente, progettoCollegabile, progettoDelUtente, validateFeedback } from "../_shared/feedback-validation.ts";
import { buildFeedbackEmail, feedbackAttachment } from "../_shared/feedback-prompt.ts";
import { sendEmail } from "../_shared/email.ts";
import { redactSnapshotForFeedback } from "../_shared/project-sharing.ts";
import { serviceRoleKey } from "../_shared/service-role-key.ts";
import { rifiutaTokenOAuth } from "../_shared/rifiuta-token-oauth.ts";
import { insertFeedbackRow } from "../_shared/feedback-insert.ts";
import { clientIpConFonte, fasciaTettoGlobale, limiteInvio, MAX_BODY_BYTES, oltreLimite, oraPiena, soggettoAlTettoGlobale } from "../_shared/feedback-limits.ts";
import { leggiCorpoLimitato } from "../_shared/corpo-limitato.ts";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status, headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function ipHash(ip: string, salt: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip + salt));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);

  // Tetto al corpo (16/09): la funzione è pubblica. Il corpo si consuma SEMPRE fino in fondo: rispondere senza averlo
  // letto lasciava la connessione appesa, e in produzione il client riceveva un 503 dopo due minuti invece del 413
  // (provato il 16/09 con 4,7 MB). Dal 20/12 lo si legge a pezzi contando i byte (B19): oltre il tetto non si tiene
  // più in memoria, si butta mentre passa.
  const corpo = await leggiCorpoLimitato(req, MAX_BODY_BYTES);
  if (corpo.troppoGrande) return json({ error: "richiesta troppo grande" }, 413);
  const raw = corpo.testo;
  let payload: unknown = null;
  try { payload = JSON.parse(raw); } catch { payload = null; }
  const v = validateFeedback(payload);
  if (!v.ok) {
    if (v.error === "spam") return json({ ok: true }); // honeypot: finto successo, nessun insert
    return json({ error: v.error }, 400);
  }
  const f = v.value;

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    serviceRoleKey(Deno.env),
  );

  // Identità dal JWT verificato, non dal client (audit S5): l'endpoint è pubblico
  // (verify_jwt=false, accetta feedback anche da anonimi), ma se arriva un Bearer valido
  // ne ricaviamo l'utente reale. Un payload con user_id/user_email arbitrari viene ignorato.
  const authHeader = req.headers.get("Authorization") ?? "";
  const jwt = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  // O1b: un token OAuth (client_id) è del solo connettore MCP: qui non vale
  const oauth = rifiutaTokenOAuth(jwt, corsHeaders);
  if (oauth) return oauth;
  if (jwt && jwt !== Deno.env.get("SUPABASE_ANON_KEY")) {
    const { data: u } = await supabase.auth.getUser(jwt);
    if (u?.user) { f.user_id = u.user.id; f.user_email = u.user.email ?? null; }
  }
  // Un elemento inviato per revisione (Crea elemento, 13/10/2026) aspetta la risposta nell'app: senza un utente
  // vero non c'è a chi darla. Si rifiuta QUI, prima dei contatori, del caricamento dell'anteprima e della riga.
  if (elementoRichiedeUtente(f.hint, f.user_id)) return json({ error: "login_richiesto" }, 401);
  // Il progetto si lega solo con un utente verificato (B19, 20/12/2026): un anonimo non attacca segnalazioni a progetti altrui.
  f.project_id = progettoCollegabile(f.user_id, f.project_id);
  // ...e solo se è SUO (sic_7, B4): l'id di un progetto altrui non lega la segnalazione.
  f.project_id = await progettoDelUtente(supabase, f.user_id, f.project_id);

  // Tetto GLOBALE (16/09): regge anche se l'IP è falsificato. Pochi invii al giorno sono la norma.
  // L'amministratore è esente (17/11, decisione di Simone) e le sue righe non contano nel tetto degli altri.
  // Dal sic_7 (M7) due fasce separate: gli anonimi contano solo gli anonimi, chi ha un account solo gli account.
  if (soggettoAlTettoGlobale(f.user_id)) {
    const fascia = fasciaTettoGlobale(f.user_id);
    const { count: nellOra, error: cntErr } = await supabase.from("feedback")
      .select("id", { count: "exact", head: true })
      .gte("created_at", new Date(Date.now() - 3_600_000).toISOString())
      .or(fascia.filtroOr);
    if (cntErr) console.error("conteggio orario fallito:", cntErr.message);
    else if (oraPiena(nellOra, f.user_id)) return json({ error: "troppi invii, riprova più tardi" }, 429);
  }

  // Rate-limit per chi invia (17/11): anonimo 5/ora per IP hashato; utente con accesso 30/ora per id utente
  // hashato (prefisso "u:"); amministratore nessun limite. L'id viene dal JWT verificato (f.user_id sopra).
  // L'IP viene dalla fonte che il client non scrive (clientIp). Senza salt il limite per IP non c'è:
  // lo si dice nel log, e resta il tetto globale.
  const salt = Deno.env.get("FEEDBACK_IP_SALT") || "";
  if (!salt) console.error("FEEDBACK_IP_SALT assente: limite per IP spento, resta solo quello globale");
  const { ip, fonte } = clientIpConFonte(req.headers);
  // una riga, senza l'IP: dice da quale intestazione viene (sic_7, B1), per verificare in produzione e togliere il ripiego
  console.info("feedback ip-fonte:", fonte);
  const lim = limiteInvio(f.user_id, ip);
  if (lim && lim.kind !== "admin" && (lim.kind === "user" || salt)) {
    const h = await ipHash(lim.key, salt);
    const { data: count, error: rlErr } = await supabase.rpc("feedback_throttle_hit", { p_ip_hash: h });
    if (rlErr) console.error("throttle fallito:", rlErr.message);
    else if (oltreLimite(count, lim.max)) return json({ error: "troppi invii, riprova più tardi" }, 429);
  }

  // audit M-13: minimizza i contatti di terzi nello snapshot prima di archiviarlo (e prima dell'email)
  f.project_snapshot = redactSnapshotForFeedback(f.project_snapshot);

  // Schermata: prima sul bucket, poi il riferimento nella riga. Se il caricamento fallisce la
  // segnalazione parte lo stesso senza allegato — il messaggio di chi scrive vale più della foto.
  //
  // DUE COPIE, DI PROPOSITO (decisione di Simone, 18/08). Il bucket e l'allegato della mail sono
  // strade indipendenti: l'allegato si costruisce da f.screenshot, cioè dal corpo di QUESTA
  // richiesta, non rileggendo il bucket. Se il caricamento qui sotto fallisce, la mail parte lo
  // stesso con l'immagine attaccata. La copia nel bucket serve perché la mail è best-effort (sta
  // in un try che al massimo scrive nel log): senza bucket, una mail non consegnata porterebbe via
  // la schermata per sempre. E il triage da riga di comando (ops/segnalazioni.sh) legge da lì.
  // Il bucket scade a 30 giorni, la mail dura quanto la tieni.
  let screenshotPath: string | null = null;
  if (f.screenshot) {
    try {
      const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(f.screenshot);
      if (m) {
        const bin = Uint8Array.from(atob(m[2]), (ch) => ch.charCodeAt(0));
        const est = m[1].split("/")[1].replace("jpeg", "jpg");
        // nome che non dice niente di chi lo manda, e non collide
        const nome = `${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}.${est}`;
        const { error: upErr } = await supabase.storage.from("feedback-shots")
          .upload(nome, bin, { contentType: m[1], upsert: false });
        if (upErr) console.error("upload schermata:", upErr.message);
        else screenshotPath = nome;
      }
    } catch (e) { console.error("schermata non caricata:", String(e)); }
  }

  // Il progetto a cui la segnalazione è legata può non esistere più nel database: in quel caso la
  // riga si salva senza (vedi _shared/feedback-insert.ts, 14/09). Prima il vincolo faceva 500 e il
  // messaggio si perdeva.
  const saved = await insertFeedbackRow(supabase, {
    message: f.message, hint: f.hint,
    user_id: f.user_id, user_email: f.user_email, project_id: f.project_id,
    app_version: f.meta.app_version ?? null, page_url: f.meta.page_url ?? null,
    user_agent: f.meta.user_agent ?? null, viewport: f.meta.viewport ?? null, language: f.meta.language ?? null,
    tech_context: f.tech_context, project_snapshot: f.project_snapshot,
    screenshot_path: screenshotPath,
  });
  if (saved.error) { console.error("insert feedback:", saved.error); return json({ error: "errore interno" }, 500); }
  if (saved.projectDropped) console.warn("feedback salvato senza project_id: il progetto non esiste più");
  const row = { id: saved.id };

  // Email best-effort col prompt Claude (se fallisce, la riga è già salvata)
  try {
    const { subject, html } = buildFeedbackEmail(f);
    const shot = feedbackAttachment(f);   // la schermata viaggia con la mail: nel bucket scade a 30 giorni
    await sendEmail({
      apiKey: Deno.env.get("RESEND_API_KEY")!, to: Deno.env.get("NOTIFY_EMAIL")!, subject, html,
      ...(shot ? { attachments: [shot] } : {}),
    });
  } catch (e) { console.error("email feedback fallita:", e); }

  return json({ ok: true, id: row.id });
});
