// supabase/functions/mcp/index.ts
//
// SERVER MCP di stageplot.it (lotti 1-2, 21/12/2026): un agente (Claude Code, claude.ai) crea, elenca e legge i progetti nell'account di chi gli ha
// dato la chiave personale `spk_…`. Pubblica (verify_jwt = false): l'identità la verifica il database, riconoscendo la chiave dalla
// sua impronta (`mcp_crea_progetto`). NESSUNA service role e nessun altro segreto: solo la chiave pubblica del sito, con cui si
// chiamano RPC `security definer` che toccano soltanto i progetti del proprietario della chiave. Tutta la logica sta in
// `_shared/mcp-server.ts`, provata con `deno test`; qui solo il collegamento col database.
import { createClient } from "jsr:@supabase/supabase-js@2.108.2";
import { type EsitoElenco, type EsitoLeggi, type EsitoRpc, gestisciMcp } from "../_shared/mcp-server.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve((req) =>
  gestisciMcp(req, {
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
