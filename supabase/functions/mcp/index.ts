// supabase/functions/mcp/index.ts
//
// SERVER MCP di stageplot.it (lotti 1-2, 21/12/2026): un agente (Claude Code, claude.ai) crea, elenca e legge i progetti nell'account di chi gli ha
// dato la chiave personale `spk_…`. Pubblica (verify_jwt = false): l'identità la verifica il database, riconoscendo la chiave dalla
// sua impronta (`mcp_crea_progetto`). NESSUNA service role e nessun altro segreto: solo la chiave pubblica del sito, con cui si
// chiamano RPC `security definer` che toccano soltanto i progetti del proprietario della chiave. Tutta la logica sta in
// `_shared/mcp-server.ts`, provata con `deno test`; qui solo il collegamento col database.
//
// O1 (22/12/2026): accanto alla chiave `spk_…` c'è il TOKEN UTENTE di Supabase Auth (OAuth 2.1). Configurazione NON segreta:
//   MCP_OAUTH_CLIENT_IDS = elenco, separato da virgole, dei `client_id` OAuth ammessi (i nostri client preregistrati: Claude, ChatGPT).
//   Vuota o assente = nessun token utente vale (resta la sola chiave `spk_…`). Un token senza `client_id` (sessione del browser) non vale mai.
// Con il token utente la funzione lavora come l'utente, sotto RLS, con la chiave pubblica del sito: mai la service role.
import { createClient } from "jsr:@supabase/supabase-js@2.108.2";
import { type EsitoElenco, type EsitoLeggi, type EsitoRpc, gestisciMcp } from "../_shared/mcp-server.ts";
import { type ChiaveJwk, creaProgettoUtente, fornitoreJwks, verificaTokenUtente } from "../_shared/mcp-oauth.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const urlProgetto = Deno.env.get("SUPABASE_URL")!;
const chiavePubblica = Deno.env.get("SUPABASE_ANON_KEY")!;
const authServer = urlProgetto + "/auth/v1";
const clientIdAmmessi = (Deno.env.get("MCP_OAUTH_CLIENT_IDS") ?? "").split(",").map((x) => x.trim()).filter(Boolean);

const jwks = fornitoreJwks(async () => {
  const r = await fetch(authServer + "/.well-known/jwks.json", { signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error("jwks");
  return await r.json() as { keys: ChiaveJwk[] };
});
/** un client Supabase che parla col token DELL'UTENTE (RLS), mai con la service role */
const comeUtente = (token: string) =>
  createClient(urlProgetto, chiavePubblica, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: "Bearer " + token } },
  });

Deno.serve((req) =>
  gestisciMcp(req, {
    utente: {
      authServer,
      verifica: (token) => verificaTokenUtente(token, { issuer: authServer, clientIdAmmessi, chiave: jwks }),
      // il server Auth controlla che la sessione del token esista ancora: una revoca da «App collegate» vale subito, non alla scadenza del JWT
      sessioneViva: async (token) => {
        const r = await fetch(authServer + "/user", { headers: { Authorization: "Bearer " + token, apikey: chiavePubblica }, signal: AbortSignal.timeout(5000) });
        await r.body?.cancel();
        if (r.status === 200) return true;
        if (r.status === 401 || r.status === 403) return false;
        throw new Error("auth");
      },
      abilitato: async (token, uid) => {
        const { data, error } = await comeUtente(token).from("mcp_abilitati").select("user_id").eq("user_id", uid).maybeSingle();
        if (error) throw new Error("db");
        return data?.user_id === uid;
      },
      creaProgetto: (token, uid, titolo, documento) => creaProgettoUtente(comeUtente(token), uid, titolo, documento),
    },
    creaProgetto: async (chiave, titolo, documento) => {
      const { data, error } = await db.rpc("mcp_crea_progetto", { p_chiave: chiave, p_titolo: titolo, p_data: documento });
      // il messaggio dell'errore non si riporta né si registra: potrebbe citare gli argomenti, e fra gli argomenti c'è la chiave
      if (error) throw new Error("rpc");
      return data as EsitoRpc;
    },
    elenco: async (chiave, cerca) => {
      const { data, error } = await db.rpc("mcp_elenco", { p_chiave: chiave, p_cerca: cerca });
      if (error) throw new Error("rpc");
      return data as EsitoElenco;
    },
    leggi: async (chiave, id) => {
      const { data, error } = await db.rpc("mcp_leggi", { p_chiave: chiave, p_id: id });
      if (error) throw new Error("rpc");
      return data as EsitoLeggi;
    },
    log: (riga) => console.error(riga),
  })
);
