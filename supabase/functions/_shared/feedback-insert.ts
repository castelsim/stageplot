/**
 * Salvare una segnalazione senza perderla per colpa del progetto a cui è legata.
 *
 * Perché esiste (14/09/2026). Simone scrive dal box «Cosa manca?» e riceve «Non è stato possibile
 * inviare, riprova»; nel database non arrivava niente dal 10/09. Riprodotto: la riga porta
 * `project_id`, la colonna ha un vincolo verso `stageplot_projects`, e se il progetto aperto nel
 * browser non esiste più nel database (cancellato, o l'identificativo è rimasto nel dispositivo da
 * un progetto vecchio) l'insert viola il vincolo — codice 23503 — e la function risponde 500. Il
 * messaggio di chi scrive si perdeva per un dettaglio che non gli serve.
 *
 * Il rimedio: se il vincolo che salta è quello del progetto, si salva di nuovo SENZA il progetto.
 * La segnalazione vale più del collegamento, e chi la legge lo sa dal campo `projectDropped`.
 */
export type InsertResult = { id: string | null; error: string | null; projectDropped: boolean };

// deno-lint-ignore no-explicit-any
type ClientLike = { from(table: string): any };

const FK_VIOLATION = "23503";
// 54000 = tetto di dimensione della riga (migrazione sic_11): l'istantanea pesa troppo, il messaggio di chi scrive no
const ROW_TOO_BIG = "54000";

export async function insertFeedbackRow(
  client: ClientLike,
  row: Record<string, unknown>,
): Promise<InsertResult> {
  const prova = async (r: Record<string, unknown>) =>
    await client.from("feedback").insert(r).select("id").single();
  let { data, error } = await prova(row);
  if (error && error.code === FK_VIOLATION && row.project_id != null) {
    ({ data, error } = await prova({ ...row, project_id: null }));
    if (!error) return { id: data?.id ?? null, error: null, projectDropped: true };
  }
  if (error && error.code === ROW_TOO_BIG && (row.project_snapshot != null || row.tech_context != null)) {
    // la segnalazione vale più dell'istantanea: si salva senza (il messaggio non si perde mai)
    const { project_snapshot: _s, ...senza } = row;
    ({ data, error } = await prova({ ...senza, project_snapshot: null, tech_context: {} }));
    if (!error) return { id: data?.id ?? null, error: null, projectDropped: false };
  }
  if (error) return { id: null, error: String(error.message ?? error), projectDropped: false };
  return { id: data?.id ?? null, error: null, projectDropped: false };
}
