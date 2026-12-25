// supabase/functions/orc-respond/index.ts
//
// La porta del musicista convocato. Il link (/orchestre/rispondi/?t=TOKEN) parla solo con questa
// funzione, che gira con service role e delega al database le due RPC riservate:
//   GET  ?t=TOKEN                  → orc_invitation_open: il pacchetto per la pagina, marca «visualizzato»
//   POST ?t=TOKEN {answer,dates,note} → orc_respond: registra sì / no / solo alcune date
// Il client anonimo non ha nessuna policy: se questa funzione dicesse di sì per sbaglio non ci sarebbe
// una seconda rete. Fail-closed: token non plausibile = 404 identico a un token inesistente.
import { createClient } from "jsr:@supabase/supabase-js@2.108.2";
import { serviceRoleKey } from "../_shared/service-role-key.ts";
import { DENY_TEXT, EVENTI_RISPOSTA_MUSICISTA, hashToken, isPlausibleToken, parseAnswer } from "../_shared/orc-invitations.ts";
import { leggiCorpoLimitato } from "../_shared/corpo-limitato.ts";

/* in locale (supabase start) il browser di prova sta su 127.0.0.1:8077: si apre l'origine; in produzione
   resta stageplot.it e basta */
const LOCAL = /127\.0\.0\.1|localhost/.test(Deno.env.get("SUPABASE_URL") ?? "");
const corsHeaders = {
  "Access-Control-Allow-Origin": LOCAL ? "*" : "https://stageplot.it",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  });
}

const MAX_BODY = 16 * 1024;
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_WRITES = 20;

function denied(error: string) {
  const status = error === "not_found" ? 404 : error === "expired" || error === "revoked" ? 410 : error === "locked" ? 409 : 400;
  return json({ error, message: DENY_TEXT[error] ?? DENY_TEXT.not_found }, status);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const url = new URL(req.url);
  const token = url.searchParams.get("t");
  if (!isPlausibleToken(token)) return denied("not_found");

  const supabase = createClient(Deno.env.get("SUPABASE_URL") ?? "", serviceRoleKey(Deno.env), { auth: { persistSession: false } });
  const tokenHash = await hashToken(token);

  if (req.method === "GET") {
    const { data, error } = await supabase.rpc("orc_invitation_open", { token_hash_in: tokenHash });
    if (error) return json({ error: "server" }, 500);
    if (data?.error) return denied(String(data.error));
    return json(data);
  }
  if (req.method !== "POST") return json({ error: "method" }, 405);

  const corpo = await leggiCorpoLimitato(req, MAX_BODY);   /* sic_7 (B2): si legge contando i byte, non per intero */
  if (corpo.troppoGrande) return json({ error: "too_large" }, 413);
  const raw = corpo.testo;
  let body: unknown;
  try { body = JSON.parse(raw || "{}"); } catch { return json({ error: "bad_json" }, 400); }
  const parsed = parseAnswer(body);
  if (!parsed.ok) return json({ error: parsed.error, message: "Risposta non capita: riprova dalla pagina." }, 422);

  /* Limite del link: vale PER INVITO (non per persona) e conta gli eventi scritti, non le richieste. Il «sì, ma solo se manca qualcuno»
     ne scrive 2 (responded + reserve_offered), quindi con le riserve il tetto pratico è ~10 richieste al minuto. Resta fuori il limite
     di orc_respond_mine (risposta dall'area personale, senza token): è per un lotto futuro. */
  /* anti-abuso senza tabelle nuove: quante scritture di risposta (sì/no, riconferme, rinunce, riserva) ha fatto questo link nell'ultimo minuto */
  const { data: inv } = await supabase.from("orc_invitations").select("id").eq("token_hash", tokenHash).maybeSingle();
  if (!inv) return denied("not_found");
  const since = new Date(Date.now() - RATE_WINDOW_MS).toISOString();
  const { count } = await supabase.from("orc_invitation_events").select("id", { count: "exact", head: true })
    .eq("invitation_id", inv.id).in("event", [...EVENTI_RISPOSTA_MUSICISTA]).gte("at", since);
  if ((count ?? 0) >= RATE_MAX_WRITES) return json({ error: "rate_limited" }, 429);

  /* «sì, ma solo se manca qualcuno» = il sì di sempre + il segno sull'invito (0087); se il segno non si scrive resta un sì normale */
  const riserva = parsed.answer === "reserve";
  const { data, error } = await supabase.rpc("orc_respond", { token_hash_in: tokenHash, answer: riserva ? "yes" : parsed.answer, dates: parsed.dates, note: parsed.note });
  if (error) return json({ error: "server" }, 500);
  if (data?.error) return denied(String(data.error));
  if (riserva && data?.status === "available") await supabase.rpc("orc_mark_reserve", { token_hash_in: tokenHash });
  return json({ ok: true, status: data.status, reconfirmed: !!data.reconfirmed, withdrew: !!data.withdrew });
});
