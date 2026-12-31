// supabase/functions/app-scrivi/index.ts
//
// Le app cambiano un orario o un pasto di un concerto proprio (31/12/2026). Spenta finché `mcp_impostazioni.app_scrittura` non è 1.
// Tutto il giro è in `_shared/app-scrittura-porta.ts`, le regole in `_shared/app-scrittura.ts`. Si scrive col token dell'utente, dalle porte del sito.
import { createClient } from "jsr:@supabase/supabase-js@2.108.2";
import { serviceRoleKey } from "../_shared/service-role-key.ts";
import { gestisciAppScrivi } from "../_shared/app-scrittura-porta.ts";
import { comeUtente, scritturaAccesa } from "../_shared/app-scrittura-accesso.ts";

Deno.serve((req) => {
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, serviceRoleKey(Deno.env), { auth: { persistSession: false, autoRefreshToken: false } });
  const esito = ({ data, error }: { data: unknown; error: { code?: string } | null }) => ({ data, error: error ? { code: error.code } : null });
  return gestisciAppScrivi(req, {
    utente: async (jwt) => {
      const { data, error } = await supabase.auth.getUser(jwt);
      if (error && (!error.status || error.status >= 500)) throw new Error("auth");   // servizio che non risponde: non è un token sbagliato
      return error ? null : data.user?.id ?? null;
    },
    acceso: () => scritturaAccesa(supabase),
    servizio: async (fn, args) => esito(await supabase.rpc(fn, args)),
    come: (jwt) => { const c = comeUtente(jwt); return async (fn, args) => esito(await c.rpc(fn, args)); },
  });
});
