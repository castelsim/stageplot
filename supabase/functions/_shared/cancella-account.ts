// supabase/functions/_shared/cancella-account.ts
//
// CANCELLA ACCOUNT, la parte che il database da solo non sa fare (file, account di accesso, mail). La chiama retention-purge,
// una volta al giorno. Il database sceglie le richieste scadute e prepara i dati (migrazione 0165); qui si tolgono i file,
// poi l'account, poi si manda la conferma. Ogni passo è ripetibile: un guasto a metà lascia la richiesta aperta e il giro
// dopo riparte da capo senza fare danni. Con l'interruttore spento il database non dà nessuna richiesta.
// Le dipendenze si iniettano: si prova con `deno test` senza rete.

import { eliminaFileUtente, type FileDeps } from "./file-utente.ts";
import { SHOT_BUCKET } from "./retention.ts";

export type Rpc = (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
export type Mail = { to: string; subject: string; html: string; idempotencyKey: string };
export type CancellaDeps = {
  rpc: Rpc;
  file: FileDeps;
  /** Admin API. Un account che non c'è più NON è un errore: il chiamante torna `error: null`. */
  elimina: (uid: string) => Promise<{ error: { message: string } | null }>;
  /** true = spedita */
  manda: (m: Mail) => Promise<boolean>;
  log?: (m: string) => void;
  /** orologio, per le prove */
  adesso?: () => number;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/* gli unici file fuori dalle cartelle dell'utente che il database può nominare: la forma è chiusa, mai «..» */
const PERCORSI: Record<string, RegExp> = {
  [SHOT_BUCKET]: /^\d{4}-\d{2}-\d{2}\/[0-9A-Za-z-]+\.(jpg|jpeg|png|webp)$/,
  /* il nome del file è quello scelto da chi l'ha caricato (apostrofi, «&», accenti): si rifiutano solo le risalite e i caratteri di controllo */
  // deno-lint-ignore no-control-regex -- i caratteri di controllo sono proprio ciò che si rifiuta
  "consultation-uploads": /^[0-9A-Za-z_-]+\/(?!(?:.*\/)?\.\.(?:\/|$))[^\u0000-\u001f]{1,400}$/,
};
const LOTTO = 100;

type Riga = { id: string; uid: string; email: string | null; stato: string; motivo?: string | null };

function righe(data: unknown): Riga[] {
  if (!Array.isArray(data)) return [];
  return data.filter((x): x is Riga => !!x && typeof x === "object" && UUID.test(String((x as Riga).id)) && UUID.test(String((x as Riga).uid)));
}

async function chiama(rpc: Rpc, fn: string, args: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data;
}

async function togliElencati(file: FileDeps, elenco: unknown, log: (m: string) => void): Promise<void> {
  const per = new Map<string, string[]>();
  for (const v of Array.isArray(elenco) ? elenco : []) {
    const bucket = String((v as { bucket?: unknown })?.bucket ?? ""), path = String((v as { path?: unknown })?.path ?? "");
    if (!Object.hasOwn(PERCORSI, bucket) || !PERCORSI[bucket].test(path)) {
      log("cancella-account: un file elencato ha un percorso non ammesso e resta nello storage (da guardare a mano)");
      continue;
    }
    per.set(bucket, [...(per.get(bucket) ?? []), path]);
  }
  for (const [bucket, nomi] of per) {
    for (let i = 0; i < nomi.length; i += LOTTO) {
      const r = await file.rimuovi(bucket, nomi.slice(i, i + LOTTO));
      if (r.error) throw new Error(`file ${bucket}: ${r.error.message}`);
    }
  }
}

const data = (iso: string): string =>
  new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Rome" }).format(new Date(iso));

export function mailRichiesta(to: string, id: string, eseguiDal: string, adesso = Date.now()): Mail {
  const quando = Date.parse(eseguiDal);
  const frase = quando - adesso < 36 * 3_600_000 ? "avviene fra circa un giorno" : `avviene dal <strong>${data(eseguiDal)}</strong>`;
  return {
    to,
    subject: "Hai chiesto di cancellare il tuo account stageplot.it",
    html: `<p>Ciao,</p><p>abbiamo ricevuto la richiesta di cancellare il tuo account di stageplot.it e tutto ciò che contiene. ` +
      `La cancellazione ${frase}.</p>` +
      `<p>Se hai cambiato idea, o non sei stato tu, apri <a href="https://stageplot.it/account/cancella/">stageplot.it/account/cancella/</a>, ` +
      `entra con Google e premi «Annulla la cancellazione».</p><p>stageplot.it</p>`,
    /* chi annulla e richiede di nuovo ha la stessa riga: la data distingue le due mail */
    idempotencyKey: `cancella-richiesta-${id}-${quando}`,
  };
}

export function mailNonEseguita(to: string, id: string, motivo: string, adesso = Date.now()): Mail {
  const perche = motivo === "bloccata"
    ? "nel frattempo è comparso qualcosa da sistemare prima (per esempio uno spettacolo con persone prenotate)"
    : "la data prevista è passata da troppo tempo senza che potessimo eseguirla, e non vogliamo cancellare lavoro che forse hai fatto dopo";
  return {
    to,
    subject: "La cancellazione del tuo account stageplot.it non è stata eseguita",
    html: `<p>Ciao,</p><p>non abbiamo cancellato il tuo account di stageplot.it: ${perche}. Il tuo account è com'era.</p>` +
      `<p>Se vuoi ancora cancellarlo, apri <a href="https://stageplot.it/account/cancella/">stageplot.it/account/cancella/</a>: ` +
      `la pagina ti dice che cosa fare, e lo chiedi di nuovo.</p><p>stageplot.it</p>`,
    idempotencyKey: `cancella-respinta-${id}-${Math.floor(adesso / 86_400_000)}`,
  };
}

export function mailFatta(to: string, id: string): Mail {
  return {
    to,
    subject: "Il tuo account stageplot.it è stato cancellato",
    html: `<p>Ciao,</p><p>il tuo account di stageplot.it e i dati che conteneva sono stati cancellati. ` +
      `Le copie di sicurezza si cancellano da sole entro 8 settimane.</p>` +
      `<p>Se sul tuo computer o sul telefono sono rimaste copie dei progetti, stanno solo lì.</p><p>stageplot.it</p>`,
    idempotencyKey: `cancella-fatta-${id}`,
  };
}

/** oltre questo tempo non se ne cominciano altre: nello stesso giro c'è la pulizia di ogni notte, che non deve restare senza tempo */
export const TEMPO_MASSIMO_MS = 60_000;

export async function eseguiCancellazioni(deps: CancellaDeps, limite = 20) {
  const log = deps.log ?? ((m: string) => console.error(m));
  const adesso = deps.adesso ?? (() => Date.now());
  const fine = adesso() + TEMPO_MASSIMO_MS;
  const esito = { account_cancellati: 0, cancellazioni_fallite: 0, cancellazioni_bloccate: 0, avvisi_mandati: 0 };

  /* 1. «hai chiesto di cancellare»: una volta, al primo giro dopo la richiesta */
  for (const a of righeAvviso(await chiama(deps.rpc, "account_cancella_avvisi", { p_limite: limite }))) {
    if (adesso() >= fine) break;
    try {
      if (await deps.manda(mailRichiesta(a.email, a.id, a.esegui_dal))) {
        await chiama(deps.rpc, "account_cancella_avvisata", { p_id: a.id, p_dal: a.esegui_dal });
        esito.avvisi_mandati++;
      }
    } catch (e) {
      log("cancella-account: avviso: " + (e instanceof Error ? e.message : "errore"));
    }
  }

  /* 2. le richieste scadute. Un guasto su una non ferma le altre; un errore nel prenderle sì (il giro diventa rosso) */
  for (const r of righe(await chiama(deps.rpc, "account_cancella_prendi", { p_limite: limite }))) {
    if (adesso() >= fine) {
      log("cancella-account: tempo finito, il resto al prossimo giro");
      break;
    }
    let passo = "preparazione";
    try {
      /* una richiesta che non si esegue più: lo si dice, e si chiude */
      const nonEseguita = async (motivo: string) => {
        passo = "avviso di non esecuzione";
        const spedita = !r.email || await deps.manda(mailNonEseguita(r.email, r.id, motivo));
        await chiama(deps.rpc, spedita ? "account_cancella_fatta" : "account_cancella_fallita", { p_id: r.id });
      };
      if (r.stato === "respinta") {
        await nonEseguita(r.motivo ?? "bloccata");
        continue;
      }
      if (r.stato !== "cancellata") {
        const p = await chiama(deps.rpc, "account_cancella_prepara", { p_id: r.id }) as { ok?: boolean; errore?: string; file?: unknown } | null;
        if (p?.ok !== true) {
          if (p?.errore === "bloccata") { esito.cancellazioni_bloccate++; await nonEseguita("bloccata"); continue; }
          if (p?.errore === "non_trovata") continue;                                    // annullata nel frattempo
          throw new Error(p?.errore ?? "risposta vuota");
        }
        passo = "file";
        await togliElencati(deps.file, p.file, log);
        await eliminaFileUtente(deps.file, r.uid);
        passo = "account";
        const x = await deps.elimina(r.uid);
        if (x.error) throw new Error(x.error.message);
        /* di nuovo: un file caricato da un altro dispositivo mentre si cancellava non deve restare senza padrone */
        passo = "file, secondo giro";
        await eliminaFileUtente(deps.file, r.uid);
        await chiama(deps.rpc, "account_cancella_cancellata", { p_id: r.id });
        esito.account_cancellati++;
      }
      passo = "conferma";
      if (r.email && !(await deps.manda(mailFatta(r.email, r.id)))) {
        await chiama(deps.rpc, "account_cancella_fallita", { p_id: r.id });   // l'account non c'è più: si riprova solo la mail
        continue;
      }
      await chiama(deps.rpc, "account_cancella_fatta", { p_id: r.id });
    } catch (e) {
      esito.cancellazioni_fallite++;
      /* nel log il passo e il messaggio tecnico, mai l'indirizzo né l'id dell'account */
      log(`cancella-account: ${passo}: ${e instanceof Error ? e.message : "errore"}`);
      await deps.rpc("account_cancella_fallita", { p_id: r.id });
    }
  }
  await chiama(deps.rpc, "account_cancella_pota", {});
  return esito;
}

function righeAvviso(d: unknown): { id: string; email: string; esegui_dal: string }[] {
  if (!Array.isArray(d)) return [];
  return d.filter((x): x is { id: string; email: string; esegui_dal: string } =>
    !!x && typeof x === "object" && UUID.test(String((x as { id?: unknown }).id)) && typeof (x as { email?: unknown }).email === "string" &&
    !Number.isNaN(Date.parse(String((x as { esegui_dal?: unknown }).esegui_dal))));
}
