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
// Con il token utente la funzione lavora come l'utente con la chiave pubblica del sito, mai con la service role, e SOLO attraverso 4 RPC (`mcp_utente_*`,
// migrazione 0104, O3): il cancello di PostgREST nega al token OAuth ogni tabella e ogni altra RPC. Perciò qui non c'è nessun `.from(tabella)`: un test lo vieta.
// ORDINE DI RILASCIO: `db push` della 0104 PRIMA del deploy di questa funzione (le RPC devono esistere).
import { createClient } from "jsr:@supabase/supabase-js@2.108.2";
import { type EsitoCestina, type EsitoControllo, type EsitoElenco, type EsitoEventi, type EsitoLeggi, type EsitoLinkVivo, type EsitoRender, type EsitoRpc, type EsitoScheda, gestisciMcp } from "../_shared/mcp-server.ts";
import { argomentiElenco, cestinaProgettoUtente, type ChiaveJwk, type ClienteRpc, creaProgettoUtente, elencoUtente, fornitoreJwks, leggiClientAmmessi, leggiUtente, linkVivoUtente,
  schedaAggiornaUtente, schedaCercaUtente, palcoUtente, spazioLeggiUtente, spazioModificaUtente, schedaCronologiaUtente, schedaLeggiUtente, schedaNotaUtente, schedaRipristinaUtente, prossimiEventiUtente, controllaEventoUtente, sessioneViva, utenteAbilitato, verificaTokenUtente } from "../_shared/mcp-oauth.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const urlProgetto = Deno.env.get("SUPABASE_URL")!;
const chiavePubblica = Deno.env.get("SUPABASE_ANON_KEY")!;
const authServer = urlProgetto + "/auth/v1";
const clientIdAmmessi = leggiClientAmmessi(Deno.env.get("MCP_OAUTH_CLIENT_IDS"));

const jwks = fornitoreJwks(async () => {
  const r = await fetch(authServer + "/.well-known/jwks.json", { signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error("jwks");
  return await r.json() as { keys: ChiaveJwk[] };
});
/** un client Supabase che parla col token DELL'UTENTE, mai con la service role; serve solo per le RPC `mcp_utente_*` (il cancello nega tutto il resto).
 *  Il cast evita TS2589 (tipo troppo profondo del client): le funzioni di `mcp-oauth.ts` vedono solo `rpc()`. */
const comeUtente = (token: string) =>
  createClient(urlProgetto, chiavePubblica, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: "Bearer " + token } },
  }) as unknown as ClienteRpc;

Deno.serve((req) =>
  gestisciMcp(req, {
    utente: {
      authServer,
      verifica: (token) => verificaTokenUtente(token, { issuer: authServer, clientIdAmmessi, chiave: jwks }),
      // il server Auth controlla che la sessione del token esista ancora: una revoca da «App collegate» vale subito, non alla scadenza del JWT
      sessioneViva: (token) => sessioneViva(fetch, authServer, chiavePubblica, token),
      abilitato: (token) => utenteAbilitato(comeUtente(token)),
      creaProgetto: (token, titolo, documento) => creaProgettoUtente(comeUtente(token), titolo, documento),
      elenco: async (token, cerca, opz) => await elencoUtente(comeUtente(token), cerca, opz) as EsitoElenco,
      leggi: async (token, id) => await leggiUtente(comeUtente(token), id) as EsitoLeggi,
      linkVivo: async (token, id, azione, scena) => await linkVivoUtente(comeUtente(token), id, azione, scena) as EsitoLinkVivo,
      // Q7 (0143): cestina un progetto creato dal connettore, come l'utente (mai la service role)
      cestina: async (token, id) => await cestinaProgettoUtente(comeUtente(token), id) as EsitoCestina,
      // scheda evento (0116): sei RPC `mcp_utente_scheda_*`, la prima volta come l'utente (mai la service role)
      scheda: async (token, fn, a) => {
        const c = comeUtente(token);
        const f = { leggi: schedaLeggiUtente, aggiorna: schedaAggiornaUtente, nota: schedaNotaUtente, cronologia: schedaCronologiaUtente, ripristina: schedaRipristinaUtente, cerca: schedaCercaUtente, spazio_leggi: spazioLeggiUtente, spazio_modifica: spazioModificaUtente }[fn];
        return await f(c, a) as EsitoScheda;
      },
      // E1 (0127) e lotto D: le porte del palco, come l'utente (mai la service role)
      palco: async (token, fn, a) => await palcoUtente(comeUtente(token), fn, a) as EsitoScheda,
      // Q3 (0121): prossimi eventi, come l'utente (mai la service role); la finestra di date la calcola il server
      eventi: async (token, a) => await prossimiEventiUtente(comeUtente(token), a) as EsitoEventi,
      // L9a (0129): controlla_evento, come l'utente (mai la service role)
      controllo: async (token, a) => await controllaEventoUtente(comeUtente(token), a) as EsitoControllo,
    },
    creaProgetto: async (chiave, titolo, documento) => {
      const { data, error } = await db.rpc("mcp_crea_progetto", { p_chiave: chiave, p_titolo: titolo, p_data: documento });
      // il messaggio dell'errore non si riporta né si registra: potrebbe citare gli argomenti, e fra gli argomenti c'è la chiave
      if (error) throw new Error("rpc");
      return data as EsitoRpc;
    },
    elenco: async (chiave, cerca, opz) => {
      const { data, error } = await db.rpc("mcp_elenco", { p_chiave: chiave, ...argomentiElenco(cerca, opz) });
      if (error) throw new Error("rpc");
      return data as EsitoElenco;
    },
    leggi: async (chiave, id) => {
      const { data, error } = await db.rpc("mcp_leggi", { p_chiave: chiave, p_id: id });
      if (error) throw new Error("rpc");
      return data as EsitoLeggi;
    },
    // L2e: il link vivo con la chiave personale
    linkVivo: async (chiave, id, azione, scena) => {
      const { data, error } = await db.rpc("mcp_link_vivo", { p_chiave: chiave, p_id: id, p_azione: azione, p_scena: scena });
      if (error) throw new Error("rpc");
      return data as EsitoLinkVivo;
    },
    // Q7 (0143): cestina con la chiave personale
    cestina: async (chiave, id) => {
      const { data, error } = await db.rpc("mcp_cestina_progetto", { p_chiave: chiave, p_id: id });
      if (error) throw new Error("rpc");
      return data as EsitoCestina;
    },
    // scheda evento (0116): le sei RPC con la chiave `spk_…` (`mcp_scheda_*`), dal client con la sola chiave pubblica
    scheda: async (chiave, fn, a) => {
      // N8-2 (0125): gli spazi dedicati hanno le loro porte `mcp_spazio_*`; la scheda `mcp_scheda_*`
      const { data, error } = await db.rpc(fn === "spazio_leggi" || fn === "spazio_modifica" ? "mcp_" + fn : "mcp_scheda_" + fn, { p_chiave: chiave, ...a });
      if (error) throw new Error("rpc");
      return data as EsitoScheda;
    },
    // E1 (0127) e lotto D: le porte del palco con la chiave `spk_…` (`mcp_palco_*`)
    palco: async (chiave, fn, a) => {
      const { data, error } = await db.rpc("mcp_palco_" + fn, { p_chiave: chiave, ...a });
      if (error) throw new Error("rpc");
      return data as EsitoScheda;
    },
    // Q3 (0121): prossimi eventi con la chiave `spk_…`
    eventi: async (chiave, a) => {
      const { data, error } = await db.rpc("mcp_prossimi_eventi", { p_chiave: chiave, ...a });
      if (error) throw new Error("rpc");
      return data as EsitoEventi;
    },
    // L9a (0129): controlla_evento con la chiave `spk_…`
    controllo: async (chiave, a) => {
      const { data, error } = await db.rpc("mcp_controlla_evento", { p_chiave: chiave, ...a });
      if (error) throw new Error("rpc");
      return data as EsitoControllo;
    },
    // L2b: il disegno lo fa il Worker `mcp.stageplot.it` (Chromium headless). Si passa la STESSA credenziale del client (mai scritta in un log né in un errore);
    // il Worker la usa per leggere la scena con la RPC giusta. Nessun segreto nuovo qui. Tetto di attesa 40 s (il Worker ne dà 25 al browser).
    render: async (credenziale, opzioni) => {
      const r = await fetch("https://mcp.stageplot.it/_render", {
        method: "POST",
        headers: { Authorization: "Bearer " + credenziale, "Content-Type": "application/json" },
        body: JSON.stringify(opzioni),
        signal: AbortSignal.timeout(40000),
        redirect: "manual",
      });
      if (r.status >= 500) throw new Error("render");
      return await r.json() as EsitoRender;   // anche 4xx: il Worker risponde {ok:false, errore} e la funzione lo traduce
    },
    log: (riga) => console.error(riga),
    misura: (riga) => console.info(riga),   // una riga per chiamata, senza dati: si legge con `mcp-misura` nei log della funzione
  })
);
