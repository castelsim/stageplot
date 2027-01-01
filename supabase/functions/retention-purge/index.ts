// supabase/functions/retention-purge/index.ts
//
// La retention promessa nell'informativa, finalmente eseguita. Chiamata una volta al giorno dal workflow
// `retention-purge.yml`, con un segreto suo (RETENTION_WORKER_SECRET; ripiego temporaneo sul vecchio finché non è impostato).
//
// PERCHÉ ESISTE. Dal 0033 (luglio) la purga era una funzione SQL da schedulare con pg_cron, «best-effort»:
// se pg_cron non c'era, la migrazione stampava un avviso e andava avanti. In produzione pg_cron non c'è,
// quindi la purga NON È MAI PARTITA — l'11/09 il record più vecchio di analytics_events aveva 55 giorni
// contro i 30 promessi. E anche chiamata a mano sarebbe fallita: la 0037 ci aveva aggiunto un DELETE su
// `storage.objects`, che Supabase rifiuta con un trigger, e che comunque toglieva la riga senza togliere
// il file. Qui le due metà stanno ciascuna dove può funzionare:
//   1. le tabelle le pulisce il database (`stageplot_purge_expired()`, che restituisce i conteggi);
//   2. le schermate le cancella la Storage API, una cartella-giorno scaduta alla volta;
//   3. solo DOPO aver tolto un file se ne toglie il riferimento in `feedback`: se il secondo passo
//      fallisse resterebbe una riga che punta al nulla, e si vede; l'ordine inverso lascerebbe file
//      orfani nel bucket, che non si vedono più.
//   4. le locandine della biglietteria che nessuno cita più (D4): le sceglie il database
//      (`bgl_locandine_orfane`, più vecchie di 24 ore), le toglie la Storage API.
//   5. gli account del pubblico fermi da 12 mesi (D9): li sceglie e li prepara il database
//      (`bgl_account_da_pulire`, `bgl_account_prepara_eliminazione`), li cancella l'Admin API (D3), uno per uno.
import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2.108.2";
import { autorizzaWorker } from "../_shared/worker-secret.ts";
import { serviceRoleKey, usingLegacyKey } from "../_shared/service-role-key.ts";
import { chunks, esitoPurgaFallita, expiredDayFolders, lastExpiredDay, SHOT_BUCKET } from "../_shared/retention.ts";
import { eliminaFileUtente, fileDepsDaStorage } from "../_shared/file-utente.ts";
import { pulisciAccount, pulisciLocandine } from "../_shared/bgl-pulizia.ts";
import { eseguiCancellazioni } from "../_shared/cancella-account.ts";
import { sendEmail } from "../_shared/email.ts";
import { tentaInvio } from "../_shared/tenta-invio.ts";

const PAGE = 1000;
const REMOVE_BATCH = 100;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

/** Tutti i nomi a un livello del bucket, pagina dopo pagina. */
async function listAll(supabase: SupabaseClient, prefix: string): Promise<{ name: string; isFolder: boolean }[]> {
  const out: { name: string; isFolder: boolean }[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await supabase.storage.from(SHOT_BUCKET).list(prefix, { limit: PAGE, offset, sortBy: { column: "name", order: "asc" } });
    if (error) throw new Error(`elenco ${prefix || "/"}: ${error.message}`);
    const page = data ?? [];
    /* la Storage API elenca le cartelle come voci senza id */
    for (const o of page) out.push({ name: o.name, isFolder: o.id === null });
    if (page.length < PAGE) return out;
  }
}

async function purgeShots(supabase: SupabaseClient, now: Date) {
  const top = await listAll(supabase, "");
  const expired = expiredDayFolders(top.filter((o) => o.isFolder).map((o) => o.name), now);
  let removed = 0;
  for (const day of expired) {
    const files = (await listAll(supabase, day)).filter((o) => !o.isFolder).map((o) => `${day}/${o.name}`);
    for (const batch of chunks(files, REMOVE_BATCH)) {
      const { data, error } = await supabase.storage.from(SHOT_BUCKET).remove(batch);
      if (error) throw new Error(`cancellazione ${day}: ${error.message}`);
      removed += (data ?? []).length;
    }
  }
  /* Tolti TUTTI i file scaduti, i riferimenti — in un solo passaggio, fino all'ultimo giorno scaduto.
     Non cartella per cartella: se un giro precedente ha tolto un file ed è caduto prima di toglierne il
     riferimento, la cartella vuota non esiste più e un passaggio per cartella non la ritroverebbe mai.
     Così il riferimento rimasto si ripulisce al giro dopo. Se una cancellazione sopra è fallita non si
     arriva qui: nessun riferimento sparisce prima del suo file. */
  const until_day = lastExpiredDay(now);
  const { data: n, error } = await supabase.rpc("stageplot_forget_screenshots", { until_day });
  if (error) throw new Error(`riferimenti fino al ${until_day}: ${error.message}`);
  return { folders: expired.length, shots_removed: removed, refs_cleared: typeof n === "number" ? n : 0, until_day };
}

/** «Cancella il mio account» (0165): le richieste scadute. A interruttore spento il database non ne dà nessuna. */
async function cancellaAccount(supabase: SupabaseClient) {
  const c = await supabase.rpc("account_cancella_pota");
  if (c.error?.code === "PGRST202") return {};   // funzione pubblicata prima della migrazione: niente da fare
  const apiKey = Deno.env.get("RESEND_API_KEY") ?? "";
  return await eseguiCancellazioni({
    rpc: async (fn, args) => {
      const r = await supabase.rpc(fn, args);
      return { data: r.data as unknown, error: r.error ? { message: r.error.message } : null };
    },
    file: fileDepsDaStorage(supabase),
    elimina: async (uid) => {
      const { error } = await supabase.auth.admin.deleteUser(uid);
      /* già cancellato da un giro interrotto: è quello che si voleva */
      if (!error || error.status === 404) return { error: null };
      return { error: { message: error.message } };
    },
    manda: (mail) => apiKey ? tentaInvio(() => sendEmail({ apiKey, ...mail })) : Promise.resolve(false),
    log: (riga) => console.error(riga),
  });
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  // un segreto per worker (20/12/2026, B16): RETENTION_WORKER_SECRET, con ripiego temporaneo sul vecchio finché non è impostato
  const auth = await autorizzaWorker(req, Deno.env, "retention");
  if (!auth.ok) return json({ error: auth.error }, auth.status);
  const roleKey = serviceRoleKey(Deno.env);
  if (!roleKey) return json({ error: "service role key missing" }, 503);
  if (usingLegacyKey(Deno.env)) console.info("retention-purge: chiave service_role legacy in uso");
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, roleKey, { auth: { persistSession: false } });
  /* Per prime e per conto loro: un guasto qui non ferma la pulizia, e un guasto della pulizia non le rimanda */
  let cancellazioni: Record<string, number> = {};
  let cancellazioniRotte = false;
  try {
    cancellazioni = await cancellaAccount(supabase);
    cancellazioniRotte = (cancellazioni.cancellazioni_fallite ?? 0) > 0;
  } catch (e) {
    cancellazioniRotte = true;
    console.error("cancellazione account:", e instanceof Error ? e.message : "unknown");
  }
  try {
    const { data: tables, error } = await supabase.rpc("stageplot_purge_expired");
    if (error) throw new Error(`tabelle: ${error.message}`);
    const shots = await purgeShots(supabase, new Date());
    const rpc = async (fn: string, args: Record<string, unknown>) => {
      const r = await supabase.rpc(fn, args);
      return { data: r.data as unknown, error: r.error ? { message: r.error.message } : null };
    };
    const locandine = await pulisciLocandine({
      rpc,
      rimuovi: async (bucket, nomi) => {
        const { data, error } = await supabase.storage.from(bucket).remove(nomi);
        return { error: error ? { message: error.message } : null, tolti: (data ?? []).length };
      },
    }, new Date());
    const fileDeps = fileDepsDaStorage(supabase);
    const account = await pulisciAccount({
      rpc,
      /* B22: prima i file dell'utente nello storage, poi l'account (un errore sui file = l'account resta, al giro dopo si riprova) */
      fileUtente: async (uid) => {
        try { await eliminaFileUtente(fileDeps, uid); return { error: null }; }
        catch (e) { return { error: { message: e instanceof Error ? e.message : "unknown" } }; }
      },
      elimina: async (uid) => {
        const { error } = await supabase.auth.admin.deleteUser(uid);
        return { error: error ? { message: error.message } : null };
      },
    });
    const esito = { tables, ...shots, ...locandine, ...account, ...cancellazioni };
    if (cancellazioniRotte) return json({ ok: false, error: "cancellazione account non riuscita", ...esito }, 500);
    return json({ ok: true, ...esito });
  } catch (e) {
    /* rosso vero: il workflow fallisce e se ne accorge qualcuno, invece di un avviso che nessuno legge.
       La risposta è generica (B15, 20/12/2026): il dettaglio degli errori sta solo nel log della funzione. */
    const esito = esitoPurgaFallita(e);
    console.error(esito.log);
    return json(esito.body, esito.status);
  }
});
