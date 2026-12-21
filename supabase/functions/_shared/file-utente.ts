// supabase/functions/_shared/file-utente.ts
//
// I file di un utente nello storage (revisione di sicurezza 20/12/2026, B22). Cancellare un account tocca
// il database (cascade) ma NON lo storage: i file restavano senza più un proprietario. Qui si decide quali
// sono, si toglie solo ciò che sta SOTTO la cartella dell'utente, e un errore si propaga: chi chiama non
// cancella l'account finché i file non sono andati (così si riprova, e non restano orfani).
// Le dipendenze (elenco e cancellazione dello storage) si iniettano: si prova con `deno test` senza rete.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LOTTO = 100;
const PROFONDITA_MAX = 5;

/** Le cartelle per utente: <uid>/ nei bucket che così si organizzano, profiles/<uid>/ in orc-files. */
export function CARTELLE_UTENTE(uid: string): { bucket: string; prefisso: string }[] {
  return [
    { bucket: "bgl-locandine", prefisso: uid },
    { bucket: "prg-immagini", prefisso: uid },
    { bucket: "orc-files", prefisso: "profiles/" + uid },
    { bucket: "consultation-uploads", prefisso: uid },
  ];
}

export type FileDeps = {
  /** tutte le voci a un livello della cartella (già paginate); le sottocartelle sono `isFolder` */
  elenca: (bucket: string, prefisso: string) => Promise<{ error: { message: string } | null; voci: { name: string; isFolder: boolean }[] }>;
  rimuovi: (bucket: string, nomi: string[]) => Promise<{ error: { message: string } | null }>;
};

async function percorsi(deps: FileDeps, bucket: string, prefisso: string, livello = 0): Promise<string[]> {
  if (livello > PROFONDITA_MAX) return [];
  const r = await deps.elenca(bucket, prefisso);
  if (r.error) throw new Error(`elenco ${bucket}/${prefisso}: ${r.error.message}`);
  const out: string[] = [];
  for (const v of r.voci) {
    if (v.isFolder) out.push(...await percorsi(deps, bucket, `${prefisso}/${v.name}`, livello + 1));
    else out.push(`${prefisso}/${v.name}`);
  }
  return out;
}

/** Toglie tutti i file dell'utente; torna quanti. Un id che non è un UUID non tocca niente. */
export async function eliminaFileUtente(deps: FileDeps, uid: string): Promise<{ tolti: number }> {
  if (typeof uid !== "string" || !UUID.test(uid)) throw new Error("uid non valido");
  let tolti = 0;
  for (const { bucket, prefisso } of CARTELLE_UTENTE(uid)) {
    const nomi = await percorsi(deps, bucket, prefisso);
    for (let i = 0; i < nomi.length; i += LOTTO) {
      const lotto = nomi.slice(i, i + LOTTO);
      const r = await deps.rimuovi(bucket, lotto);
      if (r.error) throw new Error(`cancellazione ${bucket}: ${r.error.message}`);
      tolti += lotto.length;
    }
  }
  return { tolti };
}

const PAGINA = 1000;
/** Le dipendenze vere: la Storage API del client service_role (mai un DELETE in SQL: Supabase lo rifiuta). */
// deno-lint-ignore no-explicit-any
export function fileDepsDaStorage(client: { storage: any }): FileDeps {
  return {
    elenca: async (bucket, prefisso) => {
      const voci: { name: string; isFolder: boolean }[] = [];
      for (let offset = 0; ; offset += PAGINA) {
        const { data, error } = await client.storage.from(bucket).list(prefisso, { limit: PAGINA, offset, sortBy: { column: "name", order: "asc" } });
        if (error) return { error: { message: String(error.message ?? error) }, voci: [] };
        const pagina = (data ?? []) as { name: string; id: string | null }[];
        /* la Storage API elenca le cartelle come voci senza id */
        for (const o of pagina) voci.push({ name: o.name, isFolder: o.id === null });
        if (pagina.length < PAGINA) return { error: null, voci };
      }
    },
    rimuovi: async (bucket, nomi) => {
      const { error } = await client.storage.from(bucket).remove(nomi);
      return { error: error ? { message: String(error.message ?? error) } : null };
    },
  };
}
