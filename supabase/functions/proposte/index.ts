// supabase/functions/proposte/index.ts
//
// Le proposte dei collaboratori su orari e pasti (31/12/2026). Spenta finché `mcp_impostazioni.condivisi_proposte` è a 0.
// Tutto il giro è in `_shared/proposte-porta.ts`, le regole in `_shared/proposte.ts`. Il proprietario scrive col proprio token.
import { createClient } from "jsr:@supabase/supabase-js@2.108.2";
import { serviceRoleKey } from "../_shared/service-role-key.ts";
import { gestisciProposte } from "../_shared/proposte-porta.ts";
import { comeUtente } from "../_shared/app-scrittura-accesso.ts";

Deno.serve((req) => {
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, serviceRoleKey(Deno.env), { auth: { persistSession: false, autoRefreshToken: false } });
  const esito = ({ data, error }: { data: unknown; error: { code?: string } | null }) => ({ data, error: error ? { code: error.code } : null });
  return gestisciProposte(req, {
    utente: async (jwt) => {
      const { data, error } = await supabase.auth.getUser(jwt);
      if (error && (!error.status || error.status >= 500)) throw new Error("auth");   // servizio che non risponde: non è un token sbagliato
      return error ? null : data.user?.id ?? null;
    },
    servizio: async (fn, args) => esito(await supabase.rpc(fn, args)),
    come: (jwt) => { const c = comeUtente(jwt); return async (fn, args) => esito(await c.rpc(fn, args)); },
  });
});
