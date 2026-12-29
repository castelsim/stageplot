// supabase/functions/condiviso-leggi/index.ts
//
// Un collaboratore legge il concerto che gli è stato condiviso (condivisione, lotto 1a, 29/12/2026). Tutto il giro è in `_shared/condivisi-porta.ts`,
// che cosa esce lo decide `_shared/condivisi.ts`. Finché l'interruttore `condivisi` è a 0 risponde 404 a chiunque.
import { createClient } from "jsr:@supabase/supabase-js@2.108.2";
import { serviceRoleKey } from "../_shared/service-role-key.ts";
import { gestisciCondiviso } from "../_shared/condivisi-porta.ts";

Deno.serve((req) => {
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, serviceRoleKey(Deno.env), { auth: { persistSession: false, autoRefreshToken: false } });
  return gestisciCondiviso(req, {
    utente: async (jwt) => {
      const { data, error } = await supabase.auth.getUser(jwt);
      if (error && (!error.status || error.status >= 500)) throw new Error("auth");   // servizio che non risponde: non è un token sbagliato
      return error ? null : data.user?.id ?? null;
    },
    rpc: async (fn, args) => { const { data, error } = await supabase.rpc(fn, args); return { data, error: error ? { message: error.message } : null }; },
  });
});
