// supabase/functions/condiviso-link/index.ts
//
// L'invito con un link personale, senza chiedere la mail (02/01/2027): il titolare crea e ricopia, chi riceve guarda e accetta. Tutto il giro è in
// `_shared/condivisi-link.ts`; chi può che cosa lo decide il database (0169). Segue l'interruttore `condivisi` di chi invita.
import { createClient } from "jsr:@supabase/supabase-js@2.108.2";
import { serviceRoleKey } from "../_shared/service-role-key.ts";
import { clientIp } from "../_shared/feedback-limits.ts";
import { gestisciLink } from "../_shared/condivisi-link.ts";

Deno.serve((req) => {
  const chiave = serviceRoleKey(Deno.env);
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, chiave, { auth: { persistSession: false, autoRefreshToken: false } });
  return gestisciLink(req, {
    utente: async (jwt) => {
      const { data, error } = await supabase.auth.getUser(jwt);
      if (error && (!error.status || error.status >= 500)) throw new Error("auth");   // servizio che non risponde: non è un token sbagliato
      return error ? null : data.user?.id ?? null;
    },
    rpc: async (fn, args) => { const { data, error } = await supabase.rpc(fn, args); return { data, error: error ? { message: error.message } : null }; },
    // la prima crea i codici nuovi; le altre servono solo a ricopiare quelli nati prima di un cambio di chiave
    chiavi: [...new Set([chiave, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"), Deno.env.get("SERVICE_ROLE_LEGACY")].map((k) => (k ?? "").trim()).filter(Boolean))],
    ip: clientIp(req.headers),
    salt: Deno.env.get("LANDING_IP_SALT") || Deno.env.get("FEEDBACK_IP_SALT") || "",
  });
});
