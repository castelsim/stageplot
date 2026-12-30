// supabase/functions/_shared/mcp-schemi.ts
//
// Q1 (24/12/2026): gli `outputSchema` dei 13 strumenti (più `componi_formazione`, L4d2) del connettore MCP. Descrivono le uscite ATTUALI (nessun campo nuovo):
// ogni oggetto è «largo» (`looseObject`: i campi in più passano) e i campi sono facoltativi dove l'uscita cambia da un caso all'altro,
// perché l'SDK convalida `structuredContent` contro lo schema e un campo che manca farebbe fallire la chiamata (specifica MCP: il client
// può rifiutare la risposta). Il testo JSON resta identico (`content[0].text`), per i client che non leggono `structuredContent`.
// Gli errori (`isError`) non hanno `structuredContent` e non si convalidano.
import { z } from "npm:zod@4.6.7";

const testoOpz = z.string().optional();
const numOpz = z.number().optional();
const oggetto = (forma: z.ZodRawShape) => z.looseObject(forma);
const lista = (forma: z.ZodRawShape) => z.array(z.looseObject(forma));
const datiUtente = z.looseObject({});
/** P1: facoltativo, solo quando c'è qualcosa da dire (data o ora dell'evento non capite) */
const avvisi = z.array(z.string()).optional();

/** una voce del controllo (errore, avviso o nota) */
const trovato = z.looseObject({ id: testoOpz, cosa: testoOpz, elementi: z.array(z.string()).optional() });
const controllo = {
  voto: z.string().optional(), errori: z.array(trovato).optional(), avvisi: z.array(trovato).optional(), note: z.array(trovato).optional(),
  conti: z.record(z.string(), z.number()).optional(), versione_regole: testoOpz, omessi: z.looseObject({}).optional(),
};

/** E1 (0127): i quattro campi della versione di una scena (facoltativi: il database potrebbe non averli) */
const versioneScena = { versione_scena: testoOpz, versione: numOpz, stato: z.enum(["bozza", "chiusa"]).optional(), esportata: z.boolean().optional() };

export const SCHEMI_USCITA: Record<string, z.ZodType> = {
  tipi_elemento: oggetto({
    totale: z.number(),
    tipi: lista({ tipo: z.string(), nome: testoOpz, nome_en: testoOpz, categoria: testoOpz, w: numOpz, d: numOpz, a_rot_0: testoOpz }),
    // C3-17: facoltativi (solo aggiunte)
    senza_esito: z.array(z.string()).optional(), troncato: z.boolean().optional(),
    // C7: quanti tipi esistono in più, leggibili ma non creabili (facoltativo)
    tipi_solo_lettura: z.number().optional(),
    solo_lettura: lista({ tipo: z.string(), nome: testoOpz, nome_en: testoOpz, categoria: testoOpz }).optional(),
  }),
  crea_progetto: oggetto({
    id: z.string(), titolo: testoOpz, link: z.string(), elementi_creati: numOpz, stato: z.string(), avvisi: z.array(z.string()).optional(),
    controllo: z.looseObject({}), nota: testoOpz,
  }),
  controlla_disposizione: oggetto({
    ...controllo, id: testoOpz, link: testoOpz, scena: numOpz, scene_totali: numOpz, avvisi_di_formato: z.array(z.string()).optional(),
    dati_utente: datiUtente.optional(),
  }),
  componi_formazione: oggetto({
    provvisoria: z.boolean(), tipo: z.string(), elementi: z.array(z.looseObject({})), palco_usato: z.looseObject({ w: z.number(), d: z.number() }),
    conti: z.record(z.string(), z.number()), assunzioni: z.array(z.looseObject({ id: z.string(), testo: z.string() })),
    domande: z.array(z.looseObject({ id: z.string(), bloccante: z.boolean() })), avvisi: z.array(z.string()), controllo: z.looseObject({}), prossimo_passo: z.string(),
  }),
  elenco_progetti: oggetto({
    avviso: z.string(), totale: z.number(), mostrati: z.number(), prossimo_cursore: testoOpz,
    progetti: lista({
      id: z.string(), link: testoOpz, aggiornato_il_roma: testoOpz, bloccato: z.boolean().optional(), ha_scheda: z.boolean().optional(),
      data_evento: testoOpz, fonte_data: testoOpz, date_discordi: z.looseObject({}).optional(), senza_data: z.boolean().optional(),
      ora_evento: testoOpz, ore_discordi: z.looseObject({}).optional(), dati_utente: datiUtente,
    }),
  }),
  leggi_progetto: oggetto({
    avviso: z.string(), id: z.string(), link: testoOpz, aggiornato_il_roma: testoOpz, bloccato: z.boolean().optional(), versione_palco: testoOpz,
    scena_attiva: z.looseObject({}).optional(), scene_totali: numOpz,
    altre_scene: lista({ id: testoOpz, indice: numOpz, elementi_totali: numOpz, ...versioneScena, dati_utente: datiUtente }).optional(),
    scene: lista({ id: testoOpz, indice: numOpz, palco: z.looseObject({}).optional(), elementi_totali: numOpz, ...versioneScena, conti: z.record(z.string(), z.number()).optional(), elementi: z.array(z.looseObject({})), dati_utente: datiUtente }),
    dati_utente: datiUtente,
    // N12_sem_3: i link vivi del progetto (prima `link_vivo` con `leggi`), facoltativo
    link_vivi: lista({}).optional(),
  }),
  leggi_scheda: oggetto({
    avviso: z.string(), id: testoOpz, link: testoOpz, revisione: numOpz, telefoni_oscurati: z.boolean(), dati_utente_progetto: datiUtente,
    sezioni: lista({ sezione: z.string(), nome: testoOpz, versione: numOpz, aggiornato_il_roma: testoOpz, formato: testoOpz, dati_utente: datiUtente }),
    // N12_sem_3: con `cronologia: true` (prima lo strumento cronologia_scheda); solo campi facoltativi
    revisione_attuale: numOpz,
    revisioni: lista({}).optional(),
  }),
  aggiorna_sezione: oggetto({ ok: z.boolean(), sezione: testoOpz, versione: numOpz, revisione: numOpz, nessun_cambiamento: z.boolean().optional(), avvisi }),
  aggiungi_nota: oggetto({ ok: z.boolean(), sezione: testoOpz, versione: numOpz, revisione: numOpz, aggiunta_il: testoOpz, avvisi }),
  ripristina_scheda: oggetto({
    avvisi,
    ok: z.boolean(), revisione: numOpz, ripristinate_a: numOpz, nessun_cambiamento: z.boolean().optional(), sezioni: lista({ sezione: testoOpz, versione: numOpz }).optional(),
  }),
  cerca_schede: oggetto({
    avviso: z.string(), trovati: z.number(), parziale: z.boolean().optional(),
    risultati: lista({ id: z.string(), link: testoOpz, data: testoOpz, sezione: testoOpz, dati_utente: datiUtente }),
  }),
  prossimi_eventi: oggetto({
    avviso: z.string(), ora_roma: z.string(), oggi: z.string(), fino_al: z.string(), sezione: testoOpz, giorno_operativo: z.boolean().optional().describe("true between 00:00 and 06:00 Rome time: `oggi` is then the day before; `tra_giorni_calendario` counts from the real calendar date"),   // C3-15: facoltativo
    eventi: lista({
      id: z.string(), link: testoOpz, data: testoOpz, giorno: testoOpz, tra_giorni: numOpz, tra_giorni_calendario: numOpz, ora: testoOpz, fonte_data: testoOpz,
      date_discordi: z.looseObject({}).optional(), ore_discordi: z.looseObject({}).optional(), dati_utente: datiUtente,
      sezione: z.looseObject({ versione: numOpz, righe: numOpz, filtro_senza_esito: z.boolean().optional(), filtro_ignorato: z.boolean().optional(), troncato: z.boolean().optional(), parziale: z.boolean().optional(), dati_utente: datiUtente }).optional(),
      prossima_voce: z.looseObject({}).nullable().optional(), ultima_voce: testoOpz,
    }),
    suggerimento: testoOpz,
    altri: z.number(),
    senza_data: z.looseObject({ totale: z.number(), recenti: lista({ id: z.string(), aggiornato_il_roma: testoOpz, dati_utente: datiUtente }) }),
  }),
  // L9a: controlla_evento (nuovo: nessun campo `required` da conservare; i campi in più passano)
  controlla_evento: oggetto({
    avviso: z.string(), ora_roma: z.string(), oggi: z.string(), fino_al: testoOpz, troncato: z.boolean().optional(), altri: z.number(),
    eventi: lista({
      id: z.string(), link: testoOpz, data: testoOpz, giorno: testoOpz, tra_giorni: numOpz, controllo_di_oggi: z.string().nullable().optional(), dati_utente: datiUtente,
      riepilogo: z.looseObject({ ok: z.number(), manca: z.number(), da_chiarire: z.number(), n_a: z.number(), scade: z.number() }),
      punti: lista({ p: z.string(), nome: testoOpz, esito: z.string(), urgenza: z.string(), parti: z.array(z.looseObject({})).optional(), domanda: z.looseObject({ a: z.string(), testo: z.string() }).optional() }),
      palco: z.looseObject({}), ok: z.array(z.string()).optional(), n_a: z.array(z.looseObject({})).optional(), altri_aperti: z.array(z.looseObject({})).optional(), scheda_da_chiarire: z.looseObject({ totale: z.number(), per_sezione: z.record(z.string(), z.number()) }).optional().describe("sheet lines still «da chiarire», the number at the top of the Production page; not the `riepilogo` points"),
      non_controllabili: z.array(z.string()).optional(), dal_luogo: z.array(z.looseObject({})).optional(), regole_mie: z.array(z.unknown()).optional(),
    }),
  }),
  // N12_sem_3: un solo strumento per i due di prima (stessa uscita: `documento` c'è sempre, `larghezza_px`/`altezza_px` solo per il PNG, `pagina_mm` solo per il PDF)
  esporta: oggetto({
    link: z.string(), scade_il_roma: testoOpz, nome_file: testoOpz, formato: z.string(), documento: testoOpz, larghezza_px: numOpz, altezza_px: numOpz, pagina_mm: z.looseObject({ larghezza: numOpz, altezza: numOpz }).optional(), generato_il_roma: testoOpz, avvisi: z.array(z.string()).optional(),
  }),
  cestina_progetto: oggetto({ id: z.string(), titolo: testoOpz, cestinato_il_roma: testoOpz, gia_nel_cestino: z.boolean(), nota: testoOpz }),
  // link_vivo: l'uscita cambia con l'azione (crea/rigenera = un link; revoca = quanti). La variante «elenco» di `link` resta nello schema: solo additivo (i client tengono lo schema in memoria)
  link_vivo: oggetto({
    link: z.union([z.string(), lista({ link: z.string(), scena: z.string().nullable().optional(), creato_il_roma: testoOpz })]).optional(),
    scena: z.string().nullable().optional(), creato_il_roma: testoOpz, nuovo: z.boolean().optional(), avviso: testoOpz, revocati: numOpz, rimasti: numOpz, nota: testoOpz,
  }),
};

/** N8-2: gli schemi di uscita che esistono SOLO con gli spazi dedicati accesi (a interruttore spento `tools/list` è identico a prima) */
export const SCHEMI_SPAZI: Record<string, z.ZodType> = {
  // C1: con `spazio` la lettura è uno spazio dedicato, ma lo schema è UN'AGGIUNTA PURA a quello di main a spazi spenti: `sezioni` e `dati_utente_progetto` restano obbligatori
  // (la risposta con `spazio` li porta: `sezioni: []`), tutto ciò che è nuovo è facoltativo (i client tengono in memoria lo schema di quando l'interruttore era spento)
  // (i campi di `spazio`: voci, persone, conti, campi… passano perché lo schema è aperto; dichiararli costerebbe ~600 byte in tools/list per ogni client)
  leggi_scheda: SCHEMI_USCITA.leggi_scheda,
  modifica_spazio: oggetto({ ok: z.boolean(), spazio: testoOpz, versione: numOpz, revisione: numOpz, copiati: z.looseObject({ brani: numOpz, momenti: numOpz }).optional() }),
};

/** N14 (E1b): con l'interruttore `palco_storico` acceso `leggi_progetto` può portare la chiave FACOLTATIVA `cronologia` (solo additivo: ogni altro campo resta com'è). Spento: lo schema di SCHEMI_USCITA, identico a main. */
export const SCHEMA_LEGGI_PROGETTO_STORICO: z.ZodType = (SCHEMI_USCITA.leggi_progetto as z.ZodObject<z.ZodRawShape>).extend({
  cronologia: z.looseObject({
    totale: numOpz,
    punti: lista({ punto: numOpz, quando_roma: testoOpz, fonte: testoOpz, tipo: testoOpz, scene: numOpz, elementi_per_scena: z.array(z.number()), dati_utente: datiUtente.optional() }),
  }).optional(),
});

/** lotto D: con `modifica_palco` visibile `controlla_disposizione` può rispondere anche `anteprima` (solo additivo; altrimenti lo schema di SCHEMI_USCITA) */
export const SCHEMA_CONTROLLA_MODIFICA: z.ZodType = (SCHEMI_USCITA.controlla_disposizione as z.ZodObject<z.ZodRawShape>).extend({
  anteprima: z.looseObject({ scena_id: testoOpz, dove: testoOpz, conferma: testoOpz }).optional(),
});
export const SCHEMA_MODIFICA_PALCO: z.ZodType = oggetto({ ok: z.boolean(), id: z.string(), link: z.string(), scena_id: testoOpz, punto: numOpz });
