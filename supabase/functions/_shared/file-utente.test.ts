// B22 (revisione di sicurezza 20/12/2026): alla cancellazione di un account si tolgono anche i suoi file.
import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import { CARTELLE_UTENTE, eliminaFileUtente, type FileDeps } from "./file-utente.ts";

const UID = "0b8d0000-0000-4000-8000-0000000000aa", ALTRO = "0b8d0000-0000-4000-8000-0000000000bb";

/** storage finto: bucket → elenco di percorsi interi */
function finto(contenuto: Record<string, string[]>, o: { rimuoviKo?: boolean } = {}) {
  const tolti: string[] = [];
  const deps: FileDeps = {
    elenca: (bucket, prefisso) => {
      const tutti = (contenuto[bucket] ?? []).filter((n) => n.startsWith(prefisso + "/"));
      const visti = new Map<string, boolean>();
      for (const n of tutti) {
        const resto = n.slice(prefisso.length + 1).split("/");
        visti.set(resto[0], resto.length > 1);
      }
      return Promise.resolve({ error: null, voci: [...visti].map(([name, isFolder]) => ({ name, isFolder })) });
    },
    rimuovi: (bucket, nomi) => {
      if (o.rimuoviKo) return Promise.resolve({ error: { message: "storage giù" } });
      for (const n of nomi) tolti.push(bucket + ":" + n);
      return Promise.resolve({ error: null });
    },
  };
  return { deps, tolti };
}

Deno.test("le cartelle di un utente: <uid>/ nei bucket con cartella per utente e profiles/<uid>/ in orc-files", () => {
  assertEquals(CARTELLE_UTENTE(UID), [
    { bucket: "bgl-locandine", prefisso: UID }, { bucket: "prg-immagini", prefisso: UID },
    { bucket: "orc-files", prefisso: "profiles/" + UID }, { bucket: "consultation-uploads", prefisso: UID },
  ]);
});

Deno.test("si tolgono i file dell'utente (anche in sottocartelle) e SOLO i suoi", async () => {
  const f = finto({
    "orc-files": [`profiles/${UID}/cv.pdf`, `profiles/${UID}/audio/demo.mp3`, `profiles/${ALTRO}/cv.pdf`, `org/${UID}/x.pdf`],
    "bgl-locandine": [`${UID}/a.webp`, `${ALTRO}/b.webp`],
    "prg-immagini": [`${ALTRO}/c.png`],
  });
  const r = await eliminaFileUtente(f.deps, UID);
  assertEquals(r, { tolti: 3 });
  assertEquals([...f.tolti].sort(), [`bgl-locandine:${UID}/a.webp`, `orc-files:profiles/${UID}/audio/demo.mp3`, `orc-files:profiles/${UID}/cv.pdf`]);
});

Deno.test("niente da togliere = 0 e nessuna chiamata di cancellazione; un id che non è un UUID non tocca niente", async () => {
  const f = finto({});
  assertEquals(await eliminaFileUtente(f.deps, UID), { tolti: 0 });
  assertEquals(f.tolti.length, 0);
  for (const brutto of ["", "..", "../orc-files", "profiles", UID + "/x", "*"]) {
    await assertRejects(() => eliminaFileUtente(f.deps, brutto), Error, "uid");
  }
});

Deno.test("un errore dello storage si propaga (l'account NON si cancella e si riprova)", async () => {
  const f = finto({ "bgl-locandine": [`${UID}/a.webp`] }, { rimuoviKo: true });
  await assertRejects(() => eliminaFileUtente(f.deps, UID), Error, "storage giù");
  const g = finto({});
  g.deps.elenca = () => Promise.resolve({ error: { message: "elenco giù" }, voci: [] });
  await assertRejects(() => eliminaFileUtente(g.deps, UID), Error, "elenco giù");
});
