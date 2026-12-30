// Una riga di misura per ogni `tools/call`: strumento, esito, codice, durata, dimensione. Serve a sapere quale strumento sbaglia e perché:
// gli errori degli strumenti escono con HTTP 200 (`isError`) e nei log della funzione non lasciavano traccia.
// MAI dati: né account, né progetto, né argomenti, né testi della risposta. Il nome dello strumento si scrive solo se è uno dei nostri; il codice solo se è in un elenco chiuso.

export const STRUMENTI_MISURATI = ["tipi_elemento", "crea_progetto", "controlla_disposizione", "componi_formazione", "elenco_progetti", "leggi_progetto", "leggi_scheda", "aggiorna_sezione", "modifica_spazio",
  "aggiungi_nota", "ripristina_scheda", "cerca_schede", "prossimi_eventi", "controlla_evento", "conta_evento", "esporta", "link_vivo", "cestina_progetto", "modifica_palco"] as const;

/** `servizio` è l'unico codice che è un guasto nostro; gli altri dicono che la richiesta non si poteva eseguire e perché */
export type CodiceMisura = "servizio" | "limite" | "permesso" | "accesso" | "non_trovato" | "conflitto" | "ingresso" | "altro";
// l'ordine conta: vince la prima forma che combacia. Si guarda solo l'INIZIO del messaggio (è nostro), mai ciò che può ripetere parole dell'utente.
const FORME: [CodiceMisura, RegExp][] = [
  ["servizio", /^(?:The service is not responding|The (?:drawing|live link|Trash) service is not available|The event (?:sheet|list|check) is not available|The event sheet request was not completed|The stage plot history (?:is|was) not available|The list is not available|Reading is not available|The drawing failed|The composition failed|The professional check failed|The project was not created|The database did not accept)/],
  ["limite", /^(?:busy:|limite_disegni:|Too many requests|Daily (?:export )?limit|Link limit reached|The account has reached the limit)/],
  ["permesso", /^(?:(?:Writing|Sharing|Adding notes) is not enabled|This account has been blocked)/],
  ["accesso", /^(?:Invalid, expired or revoked key|Access is invalid|Connection revoked)/],
  ["non_trovato", /^(?:Project not found|Scene not found|Revision not found)/],
  ["conflitto", /^The (?:section|space) changed after/],
  ["ingresso", /^(?:Input validation error|Invalid |Unknown section|Give either|Operation \d|The (?:text|data|request) (?:was|were) not accepted|The check found errors|`|Nothing was written|A note cannot|The section `|This section is full|The sheets of|The event sheet (?:does not have|is too large))/],
];
export function codiceMisura(messaggio: string): CodiceMisura {
  return FORME.find(([, f]) => f.test(messaggio))?.[0] ?? "altro";
}

export type Misura = { strumento: string; esito: "ok" | "errore"; codice?: CodiceMisura; ms: number; car: number };

/** il nome dello strumento chiamato, se il corpo è un `tools/call`; un nome che non è nostro diventa «sconosciuto» (può essere testo di chiunque) */
export function strumentoChiamato(corpo: string): string | null {
  try {
    const m = JSON.parse(corpo) as { method?: unknown; params?: { name?: unknown } };
    if (m?.method !== "tools/call") return null;
    return (STRUMENTI_MISURATI as readonly unknown[]).includes(m.params?.name) ? m.params!.name as string : "sconosciuto";
  } catch { return null; }
}

/** esito di una risposta MCP (JSON o SSE). Non lancia mai: una misura che non riesce non deve toccare la risposta. */
export function misuraRisposta(strumento: string, corpo: string, ms: number): Misura {
  const base = { strumento, ms: Math.max(0, Math.round(ms)), car: corpo.length };
  try {
    const riga = corpo.split("\n").find((l) => l.startsWith("data:"));
    const j = JSON.parse(riga ? riga.slice(5) : corpo) as { error?: unknown; result?: { isError?: unknown; content?: { text?: unknown }[] } };
    if (j.error) return { ...base, esito: "errore", codice: "ingresso" };   // errore di protocollo: strumento o parametri che non esistono
    if (j.result?.isError !== true) return { ...base, esito: "ok" };
    const t = j.result.content?.[0]?.text;
    let messaggio = typeof t === "string" ? t : "";
    try { const d = JSON.parse(messaggio) as { errore?: unknown }; if (typeof d?.errore === "string") messaggio = d.errore; } catch { /* la validazione dell'SDK risponde con testo semplice */ }
    return { ...base, esito: "errore", codice: codiceMisura(messaggio) };
  } catch {
    return { ...base, esito: "errore", codice: "altro" };
  }
}
/** la riga del log: prefisso fisso (si cerca con quello) e JSON */
export const rigaMisura = (m: Misura): string => "mcp-misura " + JSON.stringify(m);
