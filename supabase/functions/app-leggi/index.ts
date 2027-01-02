// supabase/functions/app-leggi/index.ts
//
// Le app leggono i concerti dell'utente, propri e condivisi, in una risposta sola (contratto 1, 30/12/2026). Non scrive mai.
// Tutto il giro è in `_shared/app-lettura-porta.ts`, la forma in `_shared/app-lettura.ts`.
import { createClient } from "jsr:@supabase/supabase-js@2.108.2";
import { serviceRoleKey } from "../_shared/service-role-key.ts";
import { gestisciAppLeggi } from "../_shared/app-lettura-porta.ts";
import { puoScrivere } from "../_shared/app-scrittura-accesso.ts";

Deno.serve((req) => {
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, serviceRoleKey(Deno.env), { auth: { persistSession: false, autoRefreshToken: false } });
  return gestisciAppLeggi(req, {
    scrive: (jwt) => puoScrivere(supabase, jwt),
    utente: async (jwt) => {
      const { data, error } = await supabase.auth.getUser(jwt);
      if (error && (!error.status || error.status >= 500)) throw new Error("auth");   // servizio che non risponde: non è un token sbagliato
      return error ? null : data.user?.id ?? null;
    },
    rpc: async (fn, args) => { const { data, error } = await supabase.rpc(fn, args); return { data, error: error ? { code: error.code } : null }; },
  });
});
