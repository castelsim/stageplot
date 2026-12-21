import { createClient } from "jsr:@supabase/supabase-js@2.108.2";
import { corsHeaders } from "../_shared/cors.ts";
import { serviceRoleKey } from "../_shared/service-role-key.ts";
import { rifiutaTokenOAuth } from "../_shared/rifiuta-token-oauth.ts";
import { leggiCorpoLimitato } from "../_shared/corpo-limitato.ts";
import { MAX_CORPO_CONSULENZA, nomeUtentePulito, troppeRichieste, validaRichiestaConsulenza } from "../_shared/richiesta-consulenza.ts";

function json(b: unknown, s = 200) {
  return new Response(JSON.stringify(b), {
    status: s, headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);

  // Corpo piccolo e contato mentre si legge (B19, 20/12/2026); progetto UUID: un valore non valido è 400, non un 500 dal database
  const corpo = await leggiCorpoLimitato(req, MAX_CORPO_CONSULENZA);
  if (corpo.troppoGrande) return json({ error: "richiesta troppo grande" }, 413);
  let payload: unknown = null;
  try { payload = JSON.parse(corpo.testo); } catch { payload = null; }
  const v = validaRichiestaConsulenza(payload);
  if (!v.ok) return json({ error: "parametri non validi" }, 400);

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!, serviceRoleKey(Deno.env),
  );

  // 1) Utente reale dal JWT
  const authHeader = req.headers.get("Authorization") ?? "";
  const jwt = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : authHeader;
  // O1b: un token OAuth (client_id) è del solo connettore MCP: qui non vale
  const oauth = rifiutaTokenOAuth(jwt, corsHeaders);
  if (oauth) return oauth;
  const { data: userData, error: userErr } = await supabase.auth.getUser(jwt);
  if (userErr || !userData?.user) return json({ error: "non autenticato" }, 401);
  const user = userData.user;

  // 2) Ownership del progetto (service role + confronto esplicito su user_id)
  const { data: proj, error: projErr } = await supabase.from("stageplot_projects")
    .select("id,user_id").eq("id", v.project_id).is("deleted_at", null).maybeSingle();
  if (projErr) { console.error("lookup progetto:", projErr.message); return json({ error: "errore" }, 500); }
  if (!proj || proj.user_id !== user.id) return json({ error: "progetto non valido" }, 403);

  // 3) Tetto per utente (B19): poche richieste nelle ultime 24 ore, anche non pagate. Se il conteggio fallisce non si blocca nessuno.
  const { count: aperte, error: cntErr } = await supabase.from("consultation_requests")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id).gte("created_at", new Date(Date.now() - 86_400_000).toISOString());
  if (cntErr) console.error("conteggio richieste:", cntErr.message);
  else if (troppeRichieste(aperte)) return json({ error: "troppe richieste, riprova più tardi" }, 429);

  // 4) Crea la richiesta con share_token server-side; il nome viene dal profilo (modificabile): una riga sola, pulita
  const name = nomeUtentePulito(user.user_metadata?.full_name) || nomeUtentePulito(user.user_metadata?.name);
  const shareToken = crypto.randomUUID();
  const { data: row, error } = await supabase.from("consultation_requests").insert({
    user_id: user.id, name, email: user.email, product: v.product,
    project_id: v.project_id, share_token: shareToken, status: "new", paid: false,
  }).select("id").single();
  if (error) { console.error("insert richiesta:", error.message); return json({ error: "errore" }, 500); }

  return json({ request_id: row.id });
});
