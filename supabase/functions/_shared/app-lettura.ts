// supabase/functions/_shared/app-lettura.ts
//
// La risposta unica per le app (iPhone, orologio, widget, Android; 30/12/2026). Funzioni pure: dai dati del database al contratto 1 (`app-contratto.schema.json`).
//
// Due ingressi, una sola forma:
//   · concerto PROPRIO  → `concertoMio`, dai dati di `app_leggi_per`;
//   · concerto ALTRUI   → `concertoCondiviso`, che parte da ciò che `rispostaCollaboratore` ha GIÀ filtrato e non vede mai i dati grezzi. Pasti uniti, ordine e «pasto o no»
//     si calcolano su quelle righe: di una riga nascosta non si può dire niente, nemmeno per sbaglio.
// I calcoli (ordine della giornata, pasti uniti, ora stimata) sono quelli della pagina Produzione: `scheda-app.js`, generato dai sorgenti dell'app.
// Niente si copia per intero: ogni oggetto si costruisce chiave per chiave, quindi una colonna nuova del database non esce da sola.
import { contiScena } from "./mcp-controlli.ts";
import type { ElDoc } from "./mcp-controlli.ts";
import { istanteRoma, sommaGiorni } from "./mcp-eventi.ts";
import * as SCHEDA from "./scheda-app.js";

type Rec = Record<string, unknown>;
// deno-lint-ignore no-explicit-any
const S = SCHEDA as any;
const eRec = (x: unknown): x is Rec => typeof x === "object" && x !== null && !Array.isArray(x);
const lista = (x: unknown): Rec[] => (Array.isArray(x) ? x : []).filter(eRec);
const txt = (x: unknown, max = 500): string => typeof x === "string" ? x.replace(/\s+/g, " ").trim().slice(0, max) : "";
const pieno = (x: unknown): string | undefined => txt(x) && !/^[—–\-\s]+$/.test(txt(x)) ? txt(x) : undefined;
const compatta = <T extends Rec>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== "")) as T;
const oraOk = (x: unknown): string | undefined => typeof x === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(x) ? x : undefined;
export const isoSecondi = (t: number | Date): string => new Date(t).toISOString().replace(/\.\d+Z$/, "Z");
const TELEFONO = /\+?\d(?:[ .\-\/]?\d){7,14}(?!\d)/g;
/** Titoli e dettagli degli orari finiscono su widget e orologio: un numero di telefono lì non ci va, nemmeno per il titolare. */
const senzaTelefono = (x: unknown): string => txt(x).replace(TELEFONO, (m) => /^\d{1,2}[.\-\/]\d{1,2}[.\-\/]\d{2,4}$/.test(m) ? m : "•••").trim();

export const PARTI = ["palco", "orari", "scaletta", "nomi", "note", "pasti", "logistica"];
export const COPERTA = "Visibile al titolare";
const FUSO = "Europe/Rome", APP = "https://stageplot.it/app/";

/** Codice di una riga: dipende solo da ciò che chi legge vede già (elenco, giorno, titolo e quante volte il titolo si ripete). Cambia l'ora, resta il codice. */
function codici(prefisso: string): (chiave: string) => string {
  const visti = new Map<string, number>();
  return (chiave) => {
    const k = String(S.pianoPiega(chiave)).trim(), n = (visti.get(k) ?? 0) + 1; visti.set(k, n);
    let a = 0x811c9dc5, b = 0x1b873593;
    for (const c of `${prefisso}|${k}|${n}`) { a = Math.imul(a ^ c.codePointAt(0)!, 0x01000193) >>> 0; b = Math.imul(b ^ c.codePointAt(0)!, 0x85ebca6b) >>> 0; b = (b ^ (b >>> 13)) >>> 0; }
    return prefisso + a.toString(36) + b.toString(36);
  };
}

// ───────── la giornata
/** codice di una riga → da quale riga del testo viene: serve a `app-scrivi`, non esce mai nella risposta */
export type Dove = Map<string, { sez: "convocazioni" | "pasti"; n: number }>;
type Giornata = { orari: Rec[]; pasti: Rec[]; aspettano: Rec[]; contatti: Rec[]; luogo: Rec[]; note: { testo: string; orario: string; colonna: boolean }[] };
type Riga = { k: string; n: number; ora: string; dopo: boolean; giorno: string; cosa: string; sotto: string; tag: boolean; nota: Rec | null; appunto: string; iso: string };
/* Nome corto e «è un pasto» solo se la riga COMINCIA così: «Partenza dopo la cena» e «Fine prova» non sono una cena né una prova. */
const virgole = (x: unknown): string => txt(x, 1000).split(" · ").map((y) => y.trim()).filter((y) => y && !y.startsWith("→ ")).join(", ");
const BREVE: [RegExp, string][] = [[/^(?:apertura |apertura delle )?porte\b/, "Porte"], [/^sound ?check\b/, "Soundcheck"], [/^prov[ae]\b/, "Prova"], [/^cena\b/, "Cena"], [/^pranzo\b/, "Pranzo"], [/^montaggio\b/, "Montaggio"], [/^scarico\b/, "Scarico"], [/^smontaggio\b/, "Smontaggio"], [/^brindisi\b/, "Brindisi"]];
const COMINCIA_PASTO = new RegExp("^(?:pausa |la )?" + (S.PIANO_PASTI as RegExp).source.replace(/^\\b/, ""));
const E_CONCERTO = /^(?:il |the )?(?:concerto|spettacolo|show|concert)$|^inizio(?: (?:del(?:lo)? )?(?:concerto|spettacolo))?$/;

/** `mio`: solo al titolare vanno l'ora stimata e «Aspettano te». `coperte`: le righe (n) che il filtro ha nascosto; `dubbie`: quelle da chiarire secondo il filtro. */
function giornata(sezioni: { sezione: string; testo: string }[], iso: string, o: { mio: boolean; evTime: string; durata: number; coperte?: Set<number>; dubbie?: Set<number>; note?: Map<number, string>; dove?: Dove }): Giornata {
  const G = S.giornataModello(sezioni, { adesso: { giorno: iso, ora: "00:00" }, evDate: iso }) as { m: Rec; righe: Riga[]; piuGiorni: boolean };
  const m = G.m as { giornata: Rec[]; pasti: Rec[]; luogo: Rec[]; contatti: Rec[] };
  const idP = codici("p"), idO = codici("o"), nomePasto = (v: Rec) => { const q = S.giornataLetto(v) as Rec; return txt(q.etichetta, 80).replace(/\s*·\s*\d+\s*$/, ""); };

  const perVoce = new Map<number, string>();
  const pasti = m.pasti.map((v) => {
    const q = S.giornataLetto(v) as Rec, p = S.giornataPasto(q) as Rec | null, testo = txt(q.testo), nome = nomePasto(v) || "Pasto", coperta = testo === COPERTA;
    const id = idP(nome); perVoce.set(Number(v.n), id);
    o.dove?.set(id, { sez: "pasti", n: Number(v.n) });
    const persone = /·\s*(\d{1,3})\s*$/.exec(txt(q.etichetta))?.[1] ?? /(?:^|[\s,])(\d{1,3})\s+(?:persone|pax|coperti|people)\b/i.exec(testo)?.[1];
    const fornitore = coperta ? undefined : /\bse ne occupa(?:no)? ([^,;·]+)/i.exec(testo)?.[1] ?? /\b(?:la|lo|li) (?:fornisce|porta|prepara) ([^,;·]+)/i.exec(testo)?.[1];
    return compatta({ id, nome, ora: p ? oraOk(p.ora) : undefined, persone: persone ? Number(persone) : undefined, fornitore: pieno(fornitore), testo: pieno(p ? virgole(p.sotto) : testo), daChiarire: v.stato === "da_chiarire" ? true : undefined, coperta: coperta ? true : undefined });
  });
  /* il pasto già scritto fra gli orari: stesso nome, una riga sola di qua e di là (la regola dell'app) */
  const gemelli = S.giornataGemelli(m, G.piuGiorni) as { conv: number; pasto: number; oraConv: string; oraPasto: string }[];

  const righe = S.pianoGiornata(sezioni.find((z) => z.sezione === "convocazioni")?.testo ?? "", { prudente: true }) as Rec[];
  S.pianoNoteApplica(sezioni, righe, []);
  const inizio = o.mio ? String((S.pianoFatti(sezioni, { evTime: o.evTime, iso }) as Rec).inizio ?? "") : "";

  const note: Giornata["note"] = [];
  const orari = G.righe.map((r) => {
    const grezza = r.k === "conv" ? m.giornata.find((x) => x.n === r.n) : undefined, voce = r.k === "pasto" ? m.pasti.find((x) => x.n === r.n) : undefined;
    const g = r.k === "conv" ? gemelli.find((x) => x.conv === r.n) : undefined, coperta = r.k === "conv" && !!o.coperte?.has(r.n);
    const quando = grezza && !grezza.ora && txt(S.pianoTogli(txt(grezza.quando))) ? txt(grezza.quando, 80) : undefined;
    const fine = oraOk(grezza ? grezza.fine : (S.giornataPasto(S.giornataLetto(voce)) as Rec | null)?.fine);
    const cosa = txt(S.pianoMostraChiesto(r.k === "pasto" ? String(r.cosa).replace(/\s*·\s*\d+\s*$/, "") : r.cosa), 300);
    /* la colonna Nota ha un campo suo: l'app la mostra sotto la riga quando mancano chi e dove, qui non si ripete */
    const colonna = o.mio ? txt(grezza?.appunto, 2000) : "", sotto = colonna && !grezza?.chi && !grezza?.dove ? String(r.sotto).replace(String(grezza?.appunto), () => "") : r.sotto;
    const dettaglio = String(S.pianoMostraChiesto(sotto)).split(" · ").map((x) => x.trim()).filter((x) => x && !x.startsWith("→ ") && x !== quando && !(g && /^\d\d:\d\d o \d\d:\d\d\?$/.test(x))).join(", ");
    const ora = oraOk(r.ora), giorno = r.iso || iso, piega = String(S.pianoPiega(cosa)).trim(), chiaro = senzaTelefono(dettaglio);
    const senzaOra = !ora && !quando && !coperta, st = o.mio && senzaOra && !(grezza?.giorno && giorno !== iso) ? S.giornataStima(righe, r.n, { inizio, durata: o.durata }) as { ora: string; k: string; vars: unknown } | null : null;
    const id = idO((giorno === iso ? "" : giorno + " ") + cosa);
    o.dove?.set(id, { sez: r.k === "conv" ? "convocazioni" : "pasti", n: r.n });
    if (o.mio) { if (r.nota) note.push({ testo: txt(r.nota.testo, 2000), orario: id, colonna: false }); if (colonna) note.push({ testo: colonna, orario: id, colonna: true }); }
    return compatta({
      id, titolo: senzaTelefono(cosa) || "—", breve: coperta ? undefined : BREVE.find(([re]) => re.test(piega))?.[1],
      tipo: r.k === "pasto" || g || COMINCIA_PASTO.test(piega) ? "pasto" : E_CONCERTO.test(piega) ? "concerto" : "altro",
      giorno: giorno === iso ? undefined : giorno, ora, fine, quando: quando ? senzaTelefono(quando) : undefined,
      istante: ora ? isoSecondi(istanteRoma(r.dopo ? sommaGiorni(giorno, 1) : giorno, Number(ora.slice(0, 2)), Number(ora.slice(3)))) : undefined,
      dettaglio: coperta ? undefined : pieno(chiaro),
      nota: coperta ? undefined : o.mio ? pieno([r.nota ? S.pianoNotaTesto(r.nota) : "", r.appunto || colonna].map((x) => txt(x)).filter((x) => x && !dettaglio.includes(x)).concat(chiaro !== dettaglio ? [dettaglio] : []).join(" · ")) : o.note?.get(r.n),
      pasto: g ? perVoce.get(g.pasto) : voce ? perVoce.get(Number(voce.n)) : undefined,
      daChiarire: (o.dubbie ? o.dubbie.has(r.n) && r.k === "conv" : r.tag || !!r.nota) || senzaOra || !!g && g.oraConv !== g.oraPasto ? true : undefined, coperta: coperta ? true : undefined,
      stimata: st?.ora, stimaPerche: st ? txt(S.GIORNATA_PERCHE[st.k](st.vars)).replace(/^stimato: /, "") : undefined,
    });
  });
  /* il nome corto serve se accorcia e se è di una riga sola: due «Prova» non direbbero quale */
  const corti = (orari as Rec[]).filter((r) => r.breve && (r.breve === r.titolo || (orari as Rec[]).filter((x) => x.breve === r.breve).length > 1));
  for (const r of corti) delete r.breve;

  const aspettano: Rec[] = [];
  if (o.mio) {
    for (const g of gemelli) {
      const r = orari.find((x) => x.pasto === perVoce.get(g.pasto)); if (!r || g.oraConv === g.oraPasto) continue;
      const [a, b] = [g.oraConv, g.oraPasto].sort();
      aspettano.push({ id: "dueOre/" + r.id, cosa: "dueOre", nome: r.breve ?? r.titolo, titolo: `${r.titolo}: ${a} o ${b}?`, dettaglio: "Ci sono scritte due ore diverse", orario: r.id, pasto: r.pasto, ore: [{ ora: g.oraConv, dove: "orari" }, { ora: g.oraPasto, dove: "pasti" }] });
    }
    const vuote = orari.filter((r) => !r.ora && !r.quando);
    for (const r of vuote) aspettano.push({ id: "senzaOra/" + r.id, cosa: "senzaOra", nome: r.breve ?? r.titolo, titolo: r.titolo + ": a che ora?", dettaglio: vuote.length === 1 ? "Manca solo questo orario" : `Mancano ${vuote.length} orari`, orario: r.id });
  }
  return { orari, pasti, aspettano, contatti: m.contatti, luogo: m.luogo, note };
}

const voci = (v: Rec[]): Rec[] => {
  const id = codici("l");
  return v.map((x) => { const nome = txt(x.etichetta, 80), valore = txt(S.pianoMostraChiesto(txt(x.testo))); return compatta({ id: id(nome || valore), nome, valore, daChiarire: x.stato === "da_chiarire" ? true : undefined, coperta: x.testo === COPERTA ? true : undefined }); })
    .map((x) => ({ ...x, nome: x.nome ?? "", valore: x.valore ?? "" }));
};

// ───────── il palco: gli stessi conti del connettore (`contiScena`), uguali a quelli dell'app
const NOMI_CONTI: [string, string][] = [["musicisti", "Musicisti"], ["ascolti", "Ascolti"], ["leggii", "Leggii"], ["leggio_direttore", "Leggio del direttore"], ["sedie", "Sedie"], ["sgabelli", "Sgabelli"], ["poltrone", "Poltrone"], ["microfoni", "Microfoni"], ["pedane", "Pedane"]];
function conti(elementi: unknown): { conti: Rec[]; materiali: Rec[] } {
  const c = contiScena({ palco: { w: 0, d: 0 }, items: lista(elementi) as unknown as ElDoc[], modo: "esistente", conAltezze: false });
  if (!c) return { conti: [], materiali: [] };   // oltre il tetto: un conto parziale ingannerebbe
  const tutti = NOMI_CONTI.filter(([k]) => c[k] > 0).map(([chiave, nome]) => ({ chiave, nome, quanti: c[chiave] }));
  return { conti: tutti.filter((x) => ["musicisti", "ascolti", "leggii", "pedane"].includes(x.chiave)), materiali: tutti.filter((x) => x.chiave !== "musicisti") };
}
const metri = (x: unknown): number | undefined => typeof x === "number" && Number.isFinite(x) && x > 0 && x <= 1e6 ? Math.round(x) / 100 : undefined;

// ───────── un concerto proprio
const NOMI_MOMENTO: Record<string, string> = { intro: "Intro", pausa: "Pausa", cambio: "Cambio palco", porte: "Apertura porte", parlato: "Parlato", intervento: "Intervento", fine: "Fine" };
/** Le note della scheda più quelle scritte nella colonna «Nota» degli orari. `orario` = la riga di cui parlano: quella che la nota smentisce, o quella col cui titolo comincia, se è una sola. */
function noteDi(testo: unknown, G: Giornata): Rec[] {
  const id = codici("n"), out: Rec[] = [];
  for (const grezza of String(testo ?? "").split("\n")) {
    if (/^\s+› /.test(grezza) && out.length) { out[out.length - 1].testo += " " + txt(grezza).replace(/^› /, ""); continue; }   // la nota su più righe scritta dal connettore
    const riga = txt(grezza.replace(/^\s*[-*•]\s+/, "").replace(/^#{1,6}\s+/, ""), 2000); if (!riga || /^[|:\-\s]+$/.test(riga)) continue;
    const m = /^(\d\d)\/(\d\d)\/(\d{4}) (\d\d):(\d\d) — (.+)$/.exec(riga), t = m ? istanteRoma(`${m[3]}-${m[2]}-${m[1]}`, Number(m[4]), Number(m[5])) : NaN;
    out.push(compatta({ id: "", testo: m ? m[6] : riga, dove: "Note", scritta: Number.isFinite(t) ? isoSecondi(t) : undefined }));
  }
  for (const n of out) {
    const t = String(n.testo), piega = String(S.pianoPiega(t)), sue = G.note.filter((x) => !x.colonna && x.testo === t), perTitolo = G.orari.filter((x) => piega.startsWith(String(S.pianoPiega(x.titolo)) + ":"));
    if (sue.length === 1) n.orario = sue[0].orario; else if (!sue.length && perTitolo.length === 1) n.orario = perTitolo[0].id;
  }
  for (const x of G.note) if (x.colonna) out.push({ id: "", testo: x.testo, dove: "Orari", orario: x.orario });
  for (const n of out) n.id = id(String(n.testo));
  return out;
}

/** `condivisi` = la condivisione è accesa per l'account: spenta, il pannello dei collaboratori non esiste e il suo indirizzo manca. */
export function concertoMio(c: Rec, titolare: string, oggi: string, condivisi = false, dove?: Dove): Rec {
  const ev = eRec(c.evento) ? c.evento : {}, iso = String(ev.data), sez = eRec(c.sezioni) ? c.sezioni : {}, id = String(c.id);
  const sezioni = ["info", "convocazioni", "pasti", "logistica", "note"].map((k) => ({ sezione: k, testo: typeof sez[k] === "string" ? sez[k] as string : "" }));
  const sc = lista(c.scaletta), T = S.spzTotale(sc) as { sec: number; senzaDurata: number; brani: number };
  const G = giornata(sezioni, iso, { dove, mio: true, evTime: typeof c.ev_time === "string" ? c.ev_time : "", durata: T.sec > 0 && !T.senzaDurata && T.brani > 1 ? Math.round(T.sec / 60) : 0 });
  let n = 0; const k = conti(c.elementi), idC = codici("k"), idM = codici("m"), idS = codici("s");
  return Object.assign({ luogo: txt(c.luogo, 200), titolare: txt(titolare, 80) }, compatta({
    id, mio: true, titolo: txt(c.titolo, 200) || "Concerto", giorno: iso, inizio: oraOk(ev.ora), fuso: FUSO,
    versione: Number.isInteger(c.revisione) ? c.revisione : 0, modificato: typeof c.modificato === "string" ? isoSecondi(new Date(c.modificato)) : undefined, vede: [...PARTI],
    orari: G.orari, pasti: G.pasti,
    scaletta: sc.map((v) => {
      const tipo = v.tipo === "brano" || v.tipo === "bis" ? v.tipo : "momento", titolo = txt(v.titolo, 100) || (tipo === "momento" ? NOMI_MOMENTO[String(v.tipo)] ?? "Momento" : "Senza titolo");
      return compatta({ id: idS(titolo), n: tipo === "momento" ? undefined : String(++n), titolo, tipo, nota: [v.canta, v.parla, v.in_scena_nota, v.note_fonico, v.note, v.eseguito === false ? "non eseguito" : ""].map((x) => txt(x, 160)).filter(Boolean).join(" · "), ora: oraOk(v.ora), durata: pieno(v.durata), daChiarire: v.stato === "da_chiarire" ? true : undefined });
    }),
    organico: lista(c.organico).map((p) => compatta({ id: idM(txt(p.ruolo) + " " + txt(p.nome)), parte: txt(p.ruolo, 40) || "Senza ruolo", nome: pieno(p.nome), quanti: Number(p.quanti) > 1 ? Number(p.quanti) : undefined, daChiarire: p.stato === "da_chiarire" ? true : undefined, assente: p.stato === "assente" ? true : undefined })),
    logistica: voci(G.luogo),
    versioni: lista(c.versioni).map((v) => compatta({ id: String(v.id ?? ""), nome: txt(v.nome, 120), attiva: v.attiva === true, larghezza: metri(v.w), profondita: metri(v.d), aggiornata: v.attiva === true && typeof c.modificato === "string" ? isoSecondi(new Date(c.modificato)) : undefined, ...(v.attiva === true ? k : { conti: [], materiali: [] }), etichette: [] }))
      .map((v, i) => ({ ...v, id: v.id ?? "", nome: v.nome ?? "Versione " + (i + 1) })),
    documenti: [], contatti: G.contatti.map((v) => {
      const tel = pieno(v.tel), nome = txt(v.testo, 300).replace(tel ? TELEFONO : /$^/, "").replace(/\b(?:tel|cell)\.?:?(?=\s*(?:$|[,;—–-]))/gi, "").replace(/\s*[,;—–-]\s*(?=[,;—–-]|$)/g, "").trim();
      return compatta({ id: idC(txt(v.etichetta) + " " + nome), nome: nome || txt(v.etichetta, 80), ruolo: txt(v.etichetta, 80), telefono: tel });
    }),
    note: noteDi(sez.note, G),
    collaboratori: lista(c.collaboratori).map((x) => ({ id: String(x.id), nome: txt(x.nome, 80) || txt(x.email, 254), livello: x.livello === "propone" ? "propone" : "guarda", vede: PARTI.filter((p) => Array.isArray(x.parti) && x.parti.includes(p)), stato: x.stato === "attivo" ? "attivo" : "invitato" })),
    proposte: [], aspettano: iso < oggi ? [] : G.aspettano, daAvvisare: null,
    apri: Object.fromEntries([["palco", ""], ["orari", "&apri=orari"], ["scaletta", "&apri=scaletta"], ["produzione", "&apri=produzione"], ...(condivisi ? [["collaboratori", "&apri=collaboratori"]] : []), ["esporta", "&apri=esporta"]].map(([a, q]) => [a, `${APP}?p=${id}${q}`])),
  }));
}

// ───────── un concerto condiviso da altri
/** `r` è l'uscita di `rispostaCollaboratore`: già filtrata, la stessa della pagina condivisa. Qui si cambia solo la forma. */
export function concertoCondiviso(r: Rec, id: string, scade: string, dove?: Dove, origine?: { orari: number[]; pasti: number[] }): Rec | null {
  const ev = eRec(r.evento) ? r.evento : {}, iso = String(ev.data ?? ""), parti = (Array.isArray(r.parti) ? r.parti : []).filter((x) => PARTI.includes(x as string)) as string[], vede = (p: string) => parti.includes(p);
  if (ev.data_da_chiarire === true || !/^\d{4}-\d\d-\d\d$/.test(iso)) return null;
  const cella = (x: unknown) => String(x ?? "").replace(/\s+/g, " ").replace(/\|/g, "\\|").trim(), righe = vede("orari") ? lista(r.orari) : [];
  /* intestazione e trattini sono le righe 0 e 1: la riga i del filtro è la i+2 */
  const convocazioni = !righe.length ? "" : "| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n" + righe.map((x) => `| ${[[x.giorno, x.ora ? String(x.ora) + (x.fine ? "-" + x.fine : "") : ""].filter(Boolean).join(" "), x.cosa, x.chi, x.dove, ""].map(cella).join(" | ")} |`).join("\n");
  const righePasti = vede("pasti") ? lista(r.pasti).map((x) => (x.etichetta ? cella(x.etichetta) + ": " : "") + String(x.testo ?? "").replace(/\s+/g, " ").trim()) : [], pasti = righePasti.join("\n");
  const quali = (f: (x: Rec) => boolean) => new Set(righe.map((x, i) => f(x) ? i + 2 : -1).filter((i) => i > 0));
  const G = giornata([{ sezione: "info", testo: "" }, { sezione: "convocazioni", testo: convocazioni }, { sezione: "pasti", testo: pasti }], iso, {
    mio: false, evTime: "", durata: 0, coperte: quali((x) => x.nascosta === true), dubbie: quali((x) => x.da_chiarire === true), note: new Map(righe.flatMap((x, i) => pieno(x.nota) ? [[i + 2, senzaTelefono(x.nota)]] : [])), dove,
  });
  /* `dove` parla del testo ricostruito qui sopra: chi passa `origine` lo riceve sulle righe del testo vero */
  if (dove && origine) {
    const piene = righePasti.flatMap((t, i) => t.trim() ? [i] : []);
    for (const [k, p] of dove) { const n = p.sez === "convocazioni" ? origine.orari[p.n - 2] : origine.pasti[piene[p.n]]; if (n === undefined) dove.delete(k); else dove.set(k, { sez: p.sez, n }); }
  }
  const palco = vede("palco") && eRec(r.palco) && eRec(r.palco.stato) ? r.palco : null, stato = palco ? palco.stato as Rec : {}, stage = eRec(stato.stage) ? stato.stage : {}, idS = codici("s");
  return {
    ...compatta({ id, mio: false, titolo: txt(ev.titolo, 200) || "Concerto", giorno: iso, inizio: ev.ora_da_chiarire === true ? undefined : oraOk(ev.ora), fuso: FUSO, scade, livello: r.livello === "propone" ? "propone" : "guarda" }),
    luogo: txt(ev.luogo, 200), titolare: eRec(r.titolare) ? txt(r.titolare.nome, 254) : "", versione: 0, vede: PARTI.filter(vede),
    orari: vede("orari") ? G.orari : [], pasti: vede("pasti") ? G.pasti : [],
    scaletta: !vede("scaletta") ? [] : lista(r.scaletta).map((x) => {
      const grezzo = txt(x.titolo, 200), bis = / \(BIS\)$/.test(grezzo), titolo = grezzo.replace(/ \(BIS\)$/, "").replace(/^▸\s*/, "").replace(/^(?:Intervento|Parlato|Intro) · /, "") || "Senza titolo", coperta = x.nascosta === true;
      return compatta({ id: idS(titolo), n: x.n ? String(x.n) : undefined, titolo, tipo: bis ? "bis" : x.n ? "brano" : "momento", nota: [x.chi, x.nota].map((y) => txt(y)).filter(Boolean).join(" · "), coperta: coperta ? true : undefined });
    }),
    logistica: vede("logistica") ? voci(lista(r.logistica)) : [],
    versioni: !palco ? [] : [{ ...compatta({ larghezza: metri(stage.w), profondita: metri(stage.d) }), id: String(palco.numero ?? ""), nome: txt(palco.nome, 120), attiva: true, ...conti(stato.items), etichette: [] }],
    // solo del titolare, scritti qui uno per uno: vuoti per costruzione, non perché oggi non arrivano
    organico: [], contatti: [], note: [], collaboratori: [], aspettano: [], proposte: [], documenti: [], daAvvisare: null,
    apri: { condiviso: `${APP}?condiviso=${id}` },
  };
}

// ───────── la busta
export const CONTRATTO = 1;
/** Versione minima accettata delle app: si alza qui per ritirare una versione vecchia. «0» = nessun limite. */
export const APP_MINIMA = { ios: "0", android: "0" };
/** Un concerto condiviso si svuota da solo dopo tante ore dall'ultima verifica. */
export const ORE_COPIA = 12;

/** L'impronta di ciò che si vede: `scade` e l'ora di lettura cambiano sempre e non contano. */
export async function segnoApp(concerti: Rec[], senzaGiorno: Rec[], incompleto: boolean): Promise<string> {
  const x = JSON.stringify([CONTRATTO, APP_MINIMA, concerti.map(({ scade: _s, ...c }) => c), senzaGiorno, incompleto]);
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(x)))].map((b) => b.toString(16).padStart(2, "0")).join("");
}
