// supabase/functions/condiviso-invita/index.ts
//
// La mail d'invito della condivisione (lotto 1c) e il «Non scrivermi più». Tutto il giro è in `_shared/condivisi-mail.ts`; chi può mandare e quante volte lo decide il database
// (0166). Finché `mcp_impostazioni.condivisi_mail` è a 0 non parte nessuna mail. verify_jwt = false: il token lo controlla la funzione, «Non scrivermi più» non ne ha.
import { createClient } from "jsr:@supabase/supabase-js@2.108.2";
import { serviceRoleKey } from "../_shared/service-role-key.ts";
import { gestisciInvita, inviaInvito } from "../_shared/condivisi-mail.ts";

Deno.serve((req) => {
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, serviceRoleKey(Deno.env), { auth: { persistSession: false, autoRefreshToken: false } });
  return gestisciInvita(req, {
    utente: async (jwt) => {
      const { data, error } = await supabase.auth.getUser(jwt);
      if (error && (!error.status || error.status >= 500)) throw new Error("auth");
      return error ? null : data.user?.id ?? null;
    },
    rpc: async (fn, args) => { const { data, error } = await supabase.rpc(fn, args); return { data, error: error ? { message: error.message } : null }; },
    invia: (m) => inviaInvito(m),
    env: Deno.env,
  });
});
