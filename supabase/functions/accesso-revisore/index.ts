// supabase/functions/accesso-revisore/index.ts — l'accesso con email e password dell'account d'ESEMPIO, per chi rivede il connettore
// (P8, 25/12/2026). verify_jwt = false: chi la chiama non è ancora entrato. Spenta finché mancano i due segreti REVISORE_*.
// Tutta la logica e il perché in _shared/accesso-revisore.ts; qui l'Admin API vera.
import { createClient } from "jsr:@supabase/supabase-js@2.108.2";
import { gestisciRevisore } from "../_shared/accesso-revisore.ts";
import { serviceRoleKey } from "../_shared/service-role-key.ts";

const supabase = createClient(Deno.env.get("SUPABASE_URL")!, serviceRoleKey(Deno.env), {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve((req) =>
  gestisciRevisore(req, {
    env: Deno.env,
    utente: async (id) => {
      const { data, error } = await supabase.auth.admin.getUserById(id);
      if (error || !data.user) return null;
      return { id: data.user.id, email: data.user.email ?? "", identita: (data.user.identities ?? []).map((i) => i.provider) };
    },
    codice: async (email) => {
      const { data, error } = await supabase.auth.admin.generateLink({ type: "magiclink", email });
      if (error || !data.user || !data.properties) return null;
      return { id: data.user.id, tokenHash: data.properties.hashed_token };
    },
    rpc: async (fn, args) => {
      const { data, error } = await supabase.rpc(fn, args);
      return { data, error: error ? { message: error.message } : null };
    },
  })
);
