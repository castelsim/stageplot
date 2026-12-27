// MODIFICARE UNO STAGE PLOT (lotto D, 27/12/2026): l'anteprima dentro `controlla_disposizione` e lo strumento `modifica_palco`, con l'annulla.
// Il lavoro vero sta altrove: il MOTORE (`mcp-motore.ts`, puro) calcola la scena nuova, la PORTA del database (0146 + 0149) la scrive e la ripristina.
// Qui: destinazione (in sede / versione nuova / alternativa), codice di conferma, sì della persona, domande in più che il motore non può fare, risposte.
// Regole: gli eliminati si leggono da `tolti`, MAI da `chiedi[].elementi`; ogni testo scritto dagli utenti esce solo dentro `dati_utente`.
import { applicaOperazioni, codiceConferma, type EsitoMotore, type Motivo } from "./mcp-motore.ts";
import { type Controllo, controlla, type ElDoc } from "./mcp-controlli.ts";
import { linkProgetto, pulisciTesto } from "./mcp-documento.ts";

export type Esito = { ok?: boolean; errore?: string; [campo: string]: unknown };
export type PortaModifica = {
  /** le RPC `mcp_palco_*` (o `mcp_utente_palco_*`) */
  palco: (fn: "leggi" | "scrivi" | "annulla", args: Record<string, unknown>) => Promise<Esito>;
  /** il testo della sezione «mixerini» della scheda, o "" */
  mixerini: (id: string) => Promise<string>;
  /** le persone dello spazio organico (vuoto se gli spazi sono spenti) */
  organico: (id: string) => Promise<Record<string, unknown>[]>;
  adesso: () => Date;
  log: (riga: string) => void;
};
export type Richiesta = { id: string; scena?: number | string; operazioni: unknown; nuova_versione?: boolean; alternativa?: string };
/** il fallimento, come lo restituisce lo strumento: messaggio nostro in inglese e campi in più */
export type Rifiuto = { messaggio: string; extra: Record<string, unknown> };
export type Risultato = { ok: true; risposta: Record<string, unknown> } | ({ ok: false } & Rifiuto);
type Riuscito = Extract<EsitoMotore, { ok: true }>;

export const MAX_SCENE = 20;   // disegno e link vivo si fermano alla ventesima (la porta ne accetterebbe 30)
const TETTI = { cambia: 40, chiedi: 20, proposte: 15, avvisi: 20, elementi: 40, etichette: 80 };
const UN_MINUTO = 60_000;
const rifiuta = (messaggio: string, codice: string, extra: Record<string, unknown> = {}): { ok: false } & Rifiuto => ({ ok: false, messaggio, extra: { codice, ...extra } });
const lista = (x: unknown): Record<string, unknown>[] => (Array.isArray(x) ? x.filter((v) => v && typeof v === "object") as Record<string, unknown>[] : []);
const oggetto = (x: unknown): Record<string, unknown> => (x && typeof x === "object" && !Array.isArray(x) ? x as Record<string, unknown> : {});
const corti = <T extends { elementi?: string[]; simili?: string[]; per?: string[] }>(v: T[], n: number): T[] =>
  v.slice(0, n).map((x) => ({ ...x, ...(x.elementi ? { elementi: x.elementi.slice(0, TETTI.elementi) } : {}), ...(x.simili ? { simili: x.simili.slice(0, TETTI.elementi) } : {}), ...(x.per ? { per: x.per.slice(0, TETTI.elementi) } : {}) }));
const primi = (o: Record<string, string> | undefined, n: number) => (o && Object.keys(o).length ? Object.fromEntries(Object.entries(o).slice(0, n)) : undefined);
const compatto = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

/** i rifiuti della porta (RAPPORTO_B) detti in inglese, con che cosa fare */
const RIFIUTI: Record<string, string> = {
  scrittura_palco_spenta: "Editing stage plots is switched off at the moment: nothing was changed.",
  scrittura_palco_non_permessa: "This connection is not allowed to edit stage plots: the user must turn on \"Edit the stage plot\" (Modifica il palco) in stageplot.it, connected apps.",
  non_trovato: "Project not found (it does not exist, it is in the Trash or it does not belong to your account).",
  scena_non_trovata: "Scene not found in this project.",
  documento_senza_scene: "This project is in an old format: the user must open and save it once in the editor.",
  cronologia_spenta: "The stage plot history is not active, so a change could not be undone: nothing was changed.",
  cronologia_non_scritta: "The safety copy could not be saved (storage almost full?): nothing was changed.",
  troppe_scritture_palco: "Too many changes to stage plots in a short time: wait a minute and try again.",
  bloccato_progetto: "The project is locked: the user must unlock it in the editor first.",
  conflitto: "The scene changed after it was read: nothing was written. Run the preview again.",
  versione_chiusa: "This version is closed: run the preview again with `nuova_versione: true`.",
  versione_esportata: "This version was already exported to PDF: run the preview again with `nuova_versione: true`.",
  alternativa_esistente: "An alternative with this name already exists: make a new version of it instead.",
  troppe_scene: "The project has too many scenes: the user must remove some in the editor.",
  troppe_versioni: "Too many versions: the user must remove some in the editor.",
  spazio_esaurito: "The account's storage is almost full: the user must delete old projects, then try again.",
  forma_non_valida: "The database did not accept the change: nothing was written.",
  non_annullabile: "There is no change by the assistant to undo at this point (or it is too old): the user can restore an earlier version from the online history in the editor.",
  gia_annullata: "That change has already been undone.",
  punto_non_trovato: "That history point does not exist (any more).",
  punto_non_ripristinabile: "That history point can no longer be restored.",
  versione_condivisa: "The version created by that change has been shared with a link, so it is kept: the previous version is still in the project, the user can just reopen it.",
  versione_toccata: "Someone has worked on the version created by that change, so it is kept: the previous version is still in the project, the user can just reopen it.",
  scena_toccata: "The scene was changed after that edit, so it is not overwritten: the user can restore an earlier version from the online history in the editor.",
  versione_superata: "Another version was created after that one: it is kept. The previous version is still in the project, the user can just reopen it.",
  scena_non_nel_punto: "The previous state of this scene is not available any more: nothing was changed.",
  chiave_non_valida: "Invalid, expired or revoked key.",
  sessione_chiusa: "Connection revoked or expired: reconnect stageplot.it.",
  troppe_richieste: "Too many requests: try again in a minute.",
  bloccato: "This account has been blocked from the stageplot.it connector.",
};
export const rifiutoDellaPorta = (r: Esito | null | undefined): { ok: false } & Rifiuto => {
  const c = typeof r?.errore === "string" && Object.hasOwn(RIFIUTI, r.errore) ? r.errore : "errore_del_servizio";
  return rifiuta(RIFIUTI[c] ?? "The service could not do it right now: nothing was changed. Try again shortly.", c);
};

type Letto = {
  scena: { id: string; indice: number; nome: string; versione: string; stato: Record<string, unknown> };
  scene: Record<string, unknown>[]; r: Esito;
};
/** legge la scena chiesta (id, numero da 0, o quella aperta nell'editor) */
async function leggiScena(p: PortaModifica, id: string, scena: number | string | undefined): Promise<Letto | ({ ok: false } & Rifiuto)> {
  let r = await p.palco("leggi", { p_id: id, p_scena: typeof scena === "string" ? scena : null });
  if (r?.ok === true && typeof scena === "number") {
    const voluta = lista(r.scene)[scena]?.id;
    if (typeof voluta !== "string") return rifiuta(RIFIUTI.scena_non_trovata, "scena_non_trovata");
    if (voluta !== oggetto(r.scena).id) r = await p.palco("leggi", { p_id: id, p_scena: voluta });
  }
  if (r?.ok !== true) return rifiutoDellaPorta(r);
  const s = oggetto(r.scena);
  if (typeof s.id !== "string" || typeof s.versione_scena !== "string" || !s.stato) return rifiutoDellaPorta(null);
  return { scena: { id: s.id, indice: Number(s.indice) || 1, nome: String(s.nome ?? ""), versione: s.versione_scena, stato: oggetto(s.stato) }, scene: lista(r.scene), r };
}

type Dove = { tipo: "sede" | "nuova_versione" | "alternativa"; chiave: string; nome?: string };
/** in sede solo su una bozza creata oggi dall'assistente e non ancora consegnata; altrimenti nasce una versione */
function destinazione(l: Letto, q: Richiesta): Dove {
  const nome = pulisciTesto(q.alternativa ?? "", 60).trim();
  if (nome) return { tipo: "alternativa", chiave: "alternativa:" + nome, nome };
  const s = l.scene.find((x) => x.id === l.scena.id);
  if (!q.nuova_versione && s?.stato === "bozza" && s.esportata !== true && s.bozza_agente_recente === true) return { tipo: "sede", chiave: "sede" };
  return { tipo: "nuova_versione", chiave: "versione" };
}

type Preparato = { l: Letto; e: Riuscito; dove: Dove; conferma: string; chiedi: Motivo[] | (Omit<Motivo, "codice"> & { codice: string })[]; note: string[]; persone: Record<string, string> };
/** tutto ciò che anteprima e scrittura calcolano allo stesso modo: la scena, il motore, la destinazione, le domande */
async function prepara(p: PortaModifica, q: Richiesta, l: Letto): Promise<Preparato | ({ ok: false } & Rifiuto)> {
  const esito = applicaOperazioni(l.scena.stato, q.operazioni);
  if (!esito.ok) return rifiuta("Change not possible: nothing was written. " + esito.errori[0].testo, "operazioni_non_valide", { errori: esito.errori.slice(0, 10) });
  if (l.r.bloccato === true) return rifiuta(RIFIUTI.bloccato_progetto, "bloccato_progetto");
  const dove = destinazione(l, q);
  if (dove.tipo !== "sede" && l.scene.length >= MAX_SCENE) return rifiuta(`The project already has ${l.scene.length} scenes (at most ${MAX_SCENE}): the user must remove some in the editor before a new version can be made.`, "troppe_scene");
  const conferma = await codiceConferma({ progetto: q.id, scena: l.scena.id, versione: l.scena.versione, dove: dove.chiave }, q.operazioni);
  if (!conferma) return rifiuta("Invalid operations.", "operazioni_non_valide");

  let chiedi: (Omit<Motivo, "codice"> & { codice: string })[] = [...esito.chiedi];
  const note: string[] = [], persone: Record<string, string> = {};
  const tolti = new Set(esito.tolti);
  // in-ear rimasto senza persona: il motore lo dice due volte (proposta e avviso C14); alla persona si fa UNA domanda sola
  const inEar = esito.proposte.some((x) => x.codice === "in_ear");
  if (inEar && chiedi.some((c) => c.codice === "toglie")) {
    chiedi = chiedi.filter((c) => c.regola !== "C14").map((c) => c.codice === "toglie" ? { ...c, testo: c.testo + "; their in-ear would stay: ask in the SAME question whether to remove it too (see `proposte`)" } : c);
  }
  const prima = lista(l.scena.stato.items);
  const mixer = prima.filter((e) => tolti.has(String(e.id)) && /mix|hearback|aviom/i.test(String(e.type)));
  if (mixer.length) {
    const tabella = await p.mixerini(q.id);
    if (tabella.trim()) {
      const citato = mixer.some((e) => typeof e.label === "string" && e.label.trim() && tabella.toLowerCase().includes(e.label.trim().toLowerCase()));
      chiedi.push({ codice: "mixer_in_tabella", elementi: mixer.map((e) => String(e.id)), testo: `a personal mixer is removed and the event sheet has a mixer table (section mixerini)${citato ? " that names it" : ""}: the table is not updated by this change` });
    }
  }
  if (tolti.size) {
    const citate = (await p.organico(q.id)).filter((x) => tolti.has(String(oggetto(x.posto).item)));
    if (citate.length) {
      for (const x of citate.slice(0, 20)) persone[String(oggetto(x.posto).item)] = pulisciTesto(String(x.nome ?? ""), 60);
      chiedi.push({ codice: "persona_in_organico", elementi: citate.map((x) => String(oggetto(x.posto).item)), testo: "a person of the line-up (organico) is seated at a removed element: they would be left without a place (names in dati_utente.persone_in_organico)" });
    }
  }
  const secondi = typeof l.r.salvato_da_secondi === "number" ? l.r.salvato_da_secondi : 9999;
  const editor = Date.parse(String(l.r.ultimo_salvataggio_editor ?? ""));
  if (Number.isFinite(editor) && Math.abs(p.adesso().getTime() - editor) < UN_MINUTO) {
    chiedi.push({ codice: "salvato_adesso", elementi: [], testo: "the editor saved this project less than a minute ago: someone may be drawing right now" });
  } else if (secondi < 60) note.push("The project was saved less than a minute ago.");
  if (l.r.link_attivi === true) note.push("The project is shared with a link: whoever has a link that follows the latest version sees the change at once.");
  return { l, e: esito, dove, conferma, chiedi, note, persone };
}

function datiUtente(pr: Preparato, extra: Record<string, unknown> = {}) {
  return compatto({
    scena_nome: pulisciTesto(pr.l.scena.nome, 80) || undefined,
    etichette: primi(pr.e.dati_utente.etichette, TETTI.etichette),
    etichette_prima: primi(pr.e.dati_utente.etichette_prima, TETTI.etichette),
    persone_in_organico: primi(pr.persone, 20),
    riassunto: pr.e.riassunto.length ? pr.e.riassunto.slice(0, 12).map((x) => pulisciTesto(x, 100)) : undefined,
    ...extra,
  });
}

/** `controlla_disposizione` con `operazioni`: legge e calcola, non scrive niente */
export async function anteprima(p: PortaModifica, q: Richiesta): Promise<Risultato> {
  const l = await leggiScena(p, q.id, q.scena);
  if ("ok" in l) return l;
  const pr = await prepara(p, q, l);
  if ("ok" in pr) return pr;
  const stato = pr.e.stato as { stage?: { w?: number; d?: number; blocks?: { x: number; y: number; w: number; d: number }[] }; items: ElDoc[] };
  let c: Controllo;
  try {
    c = controlla({ palco: { w: stato.stage?.w ?? 0, d: stato.stage?.d ?? 0, blocks: stato.stage?.blocks }, items: stato.items, modo: "esistente", conAltezze: false, solo: pr.e.toccati });
  } catch (e) {
    p.log("mcp: controllo: errore interno nell'anteprima (" + (e instanceof Error ? e.name : "?") + ")");
    return rifiuta("The check failed (internal error): nothing was written.", "errore_del_servizio");
  }
  return {
    ok: true,
    risposta: {
      ...c, id: q.id, link: linkProgetto(q.id), scena: pr.l.scena.indice - 1, scene_totali: pr.l.scene.length,
      anteprima: compatto({
        scena_id: pr.l.scena.id, dove: pr.dove.tipo, conferma: pr.conferma, nessun_cambiamento: pr.e.nessun_cambiamento || undefined,
        cambia: corti(pr.e.cambia, TETTI.cambia), conti: pr.e.conti, avvisi_nuovi: corti(pr.e.avvisi_nuovi, TETTI.avvisi),
        chiedi: corti(pr.chiedi as Motivo[], TETTI.chiedi), proposte: corti(pr.e.proposte, TETTI.proposte),
        note: ["`errori`, `avvisi`, `note` and `voto` above cover only the elements this change touches.", ...pr.note],
        prossimo_passo: pr.chiedi.length
          ? "Nothing has been written. Tell the person what changes, ask ONE question covering `chiedi` (and `proposte`), and only after their yes call modifica_palco with the same id, scena = scena_id, operazioni, conferma and confermato_dalla_persona: true."
          : "Nothing has been written. The change is small and clear: call modifica_palco with the same id, scena = scena_id, operazioni and conferma, then say what changed and offer to undo.",
      }),
      dati_utente: datiUtente(pr),
    },
  };
}

/** `modifica_palco` con le operazioni: scrive solo col codice dell'anteprima e, se c'è da chiedere, col sì della persona */
export async function scrivi(p: PortaModifica, q: Richiesta & { conferma: string; si?: boolean }): Promise<Risultato> {
  const l = await leggiScena(p, q.id, q.scena);
  if ("ok" in l) return l;
  // la stessa richiesta già scritta (rete caduta dopo la scrittura): la versione nuova ha per id il codice, non ne nasce una seconda
  if (/^[0-9a-f]{16}$/.test(q.conferma) && l.scene.some((x) => x.id === "V" + q.conferma)) {
    return { ok: true, risposta: { ok: true, id: q.id, link: linkProgetto(q.id), scena_id: "V" + q.conferma, gia_applicata: true, note: ["This exact change had already been written: nothing was done a second time."] } };
  }
  const pr = await prepara(p, q, l);
  if ("ok" in pr) return pr;
  if (q.conferma !== pr.conferma) {
    return rifiuta("The confirmation code does not match: nothing was written. The scene or the request changed after the preview (or your change is already there: check with leggi_progetto). Run controlla_disposizione again with the same operazioni.", "conferma_non_valida");
  }
  if (pr.chiedi.length && q.si !== true) {
    return rifiuta("Ask the person first: nothing was written. After their yes, call again with confermato_dalla_persona: true.", "serve_il_si", { chiedi: corti(pr.chiedi as Motivo[], TETTI.chiedi) });
  }
  if (pr.e.nessun_cambiamento) return { ok: true, risposta: { ok: true, id: q.id, link: linkProgetto(q.id), scena_id: pr.l.scena.id, nessun_cambiamento: true } };
  const nuova = pr.dove.tipo === "sede" ? null : compatto({
    tipo: pr.dove.tipo === "alternativa" ? "alternativa" : "versione", id_nuovo: "V" + pr.conferma, variante: pr.dove.nome,
    cosa_cambiato: pulisciTesto(pr.e.riassunto.join(" · "), 200) || undefined,
  });
  // la porta tiene il riassunto fino a 2048 byte: si accorcia finché ci sta
  const voci = pr.e.riassunto.slice(0, 12).map((x) => pulisciTesto(x, 100));
  const riassunto = () => ({ scena: pulisciTesto(pr.l.scena.nome, 40), operazioni: voci });
  while (voci.length && new TextEncoder().encode(JSON.stringify(riassunto())).length > 2000) voci.pop();
  const r = await p.palco("scrivi", { p_id: q.id, p_scena: pr.l.scena.id, p_versione_scena: pr.l.scena.versione, p_stato: pr.e.stato, p_nuova: nuova, p_riassunto: riassunto() });
  if (r?.ok !== true) return rifiutoDellaPorta(r);
  const scritta = oggetto(r.scena);
  if (r.nessun_cambiamento === true) return { ok: true, risposta: { ok: true, id: q.id, link: linkProgetto(q.id), scena_id: pr.l.scena.id, nessun_cambiamento: true } };
  const note = [...pr.note];
  if (nuova && r.planimetria === "troppo_grande") note.push("The new version has NO floor plan (background image): it was too large to copy. Tell the person.");
  if (nuova && r.planimetria === "assente") note.push("The new version has no floor plan (background image): the scene it comes from had none.");
  const avanzate = r.funzioni_avanzate_aperte === true;
  if (avanzate) note.push("Advanced functions are open in this project: the channel list and the other lists are not updated by this change.");
  return {
    ok: true,
    risposta: compatto({
      ok: true, id: q.id, link: linkProgetto(q.id), scena_id: typeof scritta.id === "string" ? scritta.id : pr.l.scena.id,
      dove: pr.dove.tipo, scena_attiva: r.attivata === true || undefined,
      punto: typeof r.punto === "number" ? r.punto : undefined,
      annulla: typeof r.punto === "number" ? `To undo: modifica_palco with id and annulla: ${r.punto}.` : undefined,
      cambia: corti(pr.e.cambia, TETTI.cambia), conti: pr.e.conti, proposte: pr.e.proposte.length ? corti(pr.e.proposte, TETTI.proposte) : undefined,
      righe_liste_tolte: avanzate && pr.e.righe_liste_tolte ? pr.e.righe_liste_tolte : undefined,
      note: note.length ? note : undefined,
      dati_utente: datiUtente(pr),
    }),
  };
}

/** `modifica_palco` con `annulla`: toglie la versione appena nata o riporta la scena, se nessuno l'ha toccata */
export async function annulla(p: PortaModifica, id: string, punto: number): Promise<Risultato> {
  const r = await p.palco("annulla", { p_id: id, p_punto: punto });
  if (r?.ok !== true) return rifiutoDellaPorta(r);
  return {
    ok: true,
    risposta: compatto({
      ok: true, id, link: linkProgetto(id), annullato_punto: punto, nessun_cambiamento: r.nessun_cambiamento === true || undefined,
      versione_tolta: typeof r.versione_tolta === "string" && /^V[a-z0-9]{1,20}$/.test(r.versione_tolta) ? r.versione_tolta : undefined,
      note: r.link_attivi === true ? ["The project is shared with a link: a link that follows the latest version shows the restored drawing at once."] : undefined,
    }),
  };
}
