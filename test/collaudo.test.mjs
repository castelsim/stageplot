/* StagePlot — COLLAUDO SUI PROGETTI VERI.
 *
 * Perché (27/09/2026): i test dei motori provano una funzione alla volta su casi scritti a mano. Un
 * cambio può passare tutti quei test e rompere lo stesso un progetto salvato da qualcuno mesi fa:
 * un canale che sparisce, un microfono che cambia, un avviso nuovo su un palco che andava bene.
 * Qui si aprono 30 progetti VERI e, scena per scena, si confronta quello che l'app ne ricava con
 * quello che ne ricavava quando il caso è stato registrato.
 *
 * I PROGETTI NON SONO NEL REPO (decisione di Simone, 27/09): anche anonimizzati sono il lavoro degli
 * utenti, e questo repo è pubblico. Stanno nella cartella privata `collaudo/` accanto al repo
 * (COWORK/STAGEPLOT/collaudo/: progetti/, atteso/, LEGGIMI.md), che il test cerca risalendo dalla
 * radice; oppure dove dice STAGEPLOT_COLLAUDO. Senza cartella il test lo DICE ed esce 0: in CI non
 * c'è, e il collaudo si lancia in locale prima di ogni merge (AGENTS.md §4).
 *
 * Idea presa dal playbook di Anthropic sul ciclo di sviluppo con agenti (21/08/2026): 20-50 compiti
 * reali con il risultato atteso, e ogni incidente diventa un caso permanente.
 *
 * Uso:  node build.mjs && node test/collaudo.test.mjs              confronta (exit 1 se cambia qualcosa)
 *       node test/collaudo.test.mjs --aggiorna                     riscrive gli attesi (solo dopo aver
 *                                                                  letto la differenza e deciso che è voluta)
 *       node test/collaudo.test.mjs --conteggi                     stampa i conteggi di ogni scena, senza scrivere niente
 *
 * Una sezione nuova dell'impronta che negli attesi non c'è ancora NON fa fallire: si dice «non ancora registrato»
 * finché non si lancia --aggiorna (28/12/2026, conteggi).
 */
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { createRequire } from "node:module";
import { loadApp, root } from "./sandbox.mjs";

const PP = createRequire(import.meta.url)(join(root, "biglietteria/pianta-posti.js"));

/* la cartella privata: dalla variabile, oppure risalendo (il repo sta anche in .claude/worktrees/<nome>) */
function cartella() {
  if (process.env.STAGEPLOT_COLLAUDO) return process.env.STAGEPLOT_COLLAUDO;
  for (let d = root, i = 0; i < 8; i++, d = dirname(d)) {
    const c = join(d, "collaudo");
    if (existsSync(join(c, "progetti"))) return c;
  }
  return null;
}
const BASE = cartella();
if (!BASE) {
  console.log("collaudo SALTATO: cartella privata dei progetti non trovata (collaudo/progetti accanto al repo, o STAGEPLOT_COLLAUDO).");
  process.exit(0);
}
const DIR = join(BASE, "progetti");
const ATTESI = join(BASE, "atteso");
if (!existsSync(DIR)) { console.log("✗ collaudo: " + DIR + " non esiste (STAGEPLOT_COLLAUDO sbagliata?)"); process.exit(1); }
const AGGIORNA = process.argv.includes("--aggiorna"), MOSTRA = process.argv.includes("--conteggi");

const A = loadApp();
/* il disegno chiama leggioGlyph una volta per leggio: lo si conta per confrontarlo con Stato e cartiglio */
const _leggioGlyph = A.leggioGlyph; let _glifi = 0;
A.leggioGlyph = function (y) { _glifi++; return _leggioGlyph(y); };

/* CONTEGGI DEL CARTIGLIO (28/12/2026): Simone li vuole esatti. Una sedia in più per ogni arpa passava senza che il collaudo lo dicesse.
   I numeri, non le frasi: una voce riscritta meglio non è una regressione. Le fonti sono quelle del cartiglio e del riepilogo di Esporta. */
function conteggi() {
  const C = A.conteggiEsatti(), acc = A.countAccessori();
  return [
    "musicisti " + C.musicisti, "sedie " + C.sedie, "poltrone " + acc.poltrone, "sgabelli " + acc.sgabelli,
    ...A.sgabelliPerTipo(A.state.items).map(([tipo, n]) => "sgabelli, " + tipo + ": " + n).sort(),
    "leggii " + C.leggii, "leggii direttore " + acc.leggiiDirettore, "leggii tablet " + acc.leggiiTablet, "poggiapuntali " + acc.puntali,
    "pedane " + C.pedane, ...C.gr.map((g) => "pedane, " + g.L + "×" + g.P + " h" + g.h + (g.arco ? " ad arco" : g.coro ? " coro" : "") + (g.base > 0 ? " su " + g.base : "") + ": " + g.n).sort(),
  ];
}

/* Quello che conta per chi riceve il PDF, una riga per cosa: le differenze si leggono al volo. */
function impronta() {
  const R = A.cabResult(true), E = A.elecResult(true), au = A.auditEngine();
  const si = (b) => (b ? "48V" : "");
  return {
    canali: A.patchList().rows.map((r) => [r.n, r.name, r.mic, si(r.p48), r.stand, r.patch].join(" | ")),
    monitor: A.monitorList().rows.map((r) => [r.n, r.name, r.tipo, r.stereo ? "stereo" : ""].join(" | ")),
    rf: A.rfList().rows.map((r) => [r.name, r.kind, r.band, r.rx].join(" | ")),
    /* la regola, non il testo: una frase riscritta meglio non è una regressione, un avviso in più sì */
    avvisi: au.findings.map((f) => f.lvl + " | " + (f.rule || f.msg)).sort(),
    totali: [
      "ingressi " + (R.totIn || 0), "mandate " + (R.mixes || []).length, "stage box " + (R.boxes || []).length,
      "carichi " + (E.loads || []).length, "watt " + A.powerTotalW(), "backline " + A.backlineList().count,
      "uscite console " + A.busList().count, "tratte digitali " + A.netEngine().runs.length,
      "cavo audio m " + Math.round(au.totCableM || 0),   /* dipende dalle posizioni: uno spostamento si vede qui */
    ].join(" · "),
    conteggi: conteggi(),
  };
}

function improntaDocumento() {
  const scene = {};
  for (const v of A.VARIANTS.slice()) { A.switchVariant(v.id); scene[v.name || v.id] = impronta(); }
  return scene;
}

/* differenza leggibile: per sezione, le righe tolte (−) e aggiunte (+), al massimo 8 */
function differenza(att, ora) {
  const out = [];
  for (const scena of new Set([...Object.keys(att), ...Object.keys(ora)])) {
    const a = att[scena], o = ora[scena];
    if (!a || !o) { out.push(`  scena «${scena}» ${a ? "sparita" : "nuova"}`); continue; }
    for (const k of Object.keys(a)) {
      const la = [].concat(a[k]), lo = [].concat(o[k] || []);
      if (JSON.stringify(la) === JSON.stringify(lo)) continue;
      const tolte = la.filter((x) => !lo.includes(x)), messe = lo.filter((x) => !la.includes(x));
      out.push(`  ${scena} · ${k}` + (tolte.length + messe.length ? "" : " (stesso contenuto, ordine diverso)"));
      tolte.slice(0, 8).forEach((x) => out.push("    − " + x));
      messe.slice(0, 8).forEach((x) => out.push("    + " + x));
    }
  }
  return out;
}

/* le sezioni che l'app calcola ma che negli attesi non ci sono ancora: si dicono, non fanno fallire */
const daRegistrare = (att, ora) => [...new Set(Object.keys(ora).filter((s) => att[s]).flatMap((s) => Object.keys(ora[s]).filter((k) => !(k in att[s]))))];

/* i numeri del blocco «Materiali» (piano di produzione) letti contro il testo del Foglio per il teatro e della riga Ascolti della stessa scena */
function materialiDiversi() {
  const D = A.foglioTeatroDati(new Date(2026, 11, 20)), M = A.pianoMateriali({ foglio: D, ascolti: A.ascoltiConti() }, []);
  const R = D.sezioni.flatMap((x) => x.righe), asc = A.ascoltiTesto(), guai = [];
  const v = (e) => String((R.find((r) => r[0] === e) || [])[1] || ""), primo = (t) => (/^(\d+(?:[.,]\d+)*)/.exec(t) || [])[1];
  const una = (k) => M.find((x) => x.k === k), vuole = (ok, cosa) => { if (!ok) guai.push(cosa); };
  for (const [k, riga] of [["sedie", "Sedie senza braccioli"], ["poltrone", "Sedie con braccioli"], ["leggii", "Leggii"]])
    if (una(k)) vuole(primo(v(riga)) === String(una(k).n), k + " " + una(k).n + "/" + v(riga));
  vuole((una("sgabelli") ? una("sgabelli").n : 0) === v("Sgabelli").replace(/\([^)]*\)/g, "").split(", ").reduce((a, x) => a + (+primo(x) || 0), 0), "sgabelli " + v("Sgabelli"));
  vuole(!!una("sedie") === !!v("Sedie senza braccioli") && !!una("leggii") === !!primo(v("Leggii") || "") && !!una("scalette") === !!v("Scalette di salita") && !!una("prese") === !!v("Prese"), "righe presenti");
  const ped = R.filter((r) => /^\d+ (pedana|pedane)\b/.test(r[0])), mie = M.filter((x) => x.k === "pedana");
  vuole(ped.length === mie.length && ped.every((r, i) => primo(r[0]) === String(mie[i].n) && r[1].startsWith(mie[i].misura)), "pedane");
  for (const [k, parola] of [["wedge", "wedge"], ["sidefill", "side fill"], ["drumfill", "drum fill"], ["iem", "in-ear"], ["hub", "hub"], ["hearback", "mixer personal"]])
    vuole(una(k) ? asc.includes(una(k).n + " " + parola) : !asc.includes(" " + parola), k + " / " + asc);
  /* FOGLI (PDP 3b): il filtro di riservatezza del foglio per il teatro non toglie nessuna riga nata dal disegno (niente falsi positivi sui progetti veri) */
  const F = A.foglioModello("teatro", {}, { ev: { titolo: "x" }, disegno: { sezioni: D.sezioni, persone: 1, ascolti: "" } });
  for (const x of F.fuori) guai.push("riga tolta dal foglio teatro (" + x.motivo + "): " + x.testo);
  return guai;
}
let pass = 0, fail = 0;
const nonRegistrati = [];
const avvisiExport = [];   /* «Prima di esportare» (12/11/2026): quanti avvisi escono su ogni progetto vero: la media deve restare sotto 1 */
const casi = readdirSync(DIR).filter((f) => /^\d+\.json$/.test(f)).sort();
if (casi.length < 20) { console.log(`✗ collaudo: ${casi.length} progetti, ne servono almeno 20`); process.exit(1); }
if (AGGIORNA) mkdirSync(ATTESI, { recursive: true });

for (const f of casi) {
  const nome = "collaudo " + f.replace(".json", "");
  try {
    const grezzo = JSON.parse(readFileSync(join(DIR, f), "utf8"));
    A.loadDoc(grezzo);
    /* NESSUNA SCENA CON CANALI ORFANI (29/09, dalla lettura del lunedì). Un progetto copiato dal cloud si
       porta nel file le righe di canale di elementi che non ci sono più (01: 57/94 nella scena 1, 94/94 nelle
       altre tre): l'editor deve toglierle all'apertura in TUTTE le scene, non solo in quella attiva, e il file
       salvato deve uscire pulito. Se una scena le tiene, finiscono nella lista manuale e nel PDF consulenza. */
    const orfaniIn = (st) => { const ids = new Set((st.items || []).map((i) => String(i.id)));
      return ["inputs", "outputs"].reduce((n, k) => n + (st[k] || []).filter((r) => r && r.linked_item_id != null && r.linked_item_id !== "" && !ids.has(String(r.linked_item_id))).length, 0); };
    const orfaniDoc = (doc) => (doc.variants || [{ name: "(unica)", state: doc }]).filter((v) => orfaniIn(v.state || {}) > 0).map((v) => v.name + ": " + orfaniIn(v.state));
    const aperti = A.VARIANTS.filter((v) => orfaniIn(v.id === A.activeVar ? A.state : v.state || {}) > 0).map((v) => v.name);
    if (aperti.length) throw new Error("canali orfani rimasti dopo l'apertura nelle scene: " + aperti.join(", "));
    const salvatoOrfani = orfaniDoc(JSON.parse(A.docToJSON()));
    if (salvatoOrfani.length) throw new Error("il file salvato ha ancora canali orfani: " + salvatoOrfani.join(", "));
    /* NESSUN COLLEGAMENTO ORFANO (05/10). Le mappe dei cavi (corrente, audio, personal monitor) sono indicizzate per id di
       elemento: una voce rimasta senza elemento, o col distro/box sparito, la eredita il primo elemento nato con quell'id
       (un wedge «senza distro», una multipresa carico di un fantasma). Si guarda in tutte le scene, aperte e salvate.
       Conta con regole sue, indipendenti da dropOrphanLinks, per non dare ragione a un errore di quella. */
    const legamiOrfani = (st) => { const ids = new Set((st.items || []).map((i) => String(i.id))); const e = (v) => v != null && v !== "" && ids.has(String(v));
      const el = st.elec || {}, md = st.mond || {}, cb = st.cab || {}; let n = 0;
      Object.entries(el.manual || {}).forEach(([k, v]) => { if (!e(k) || (v && v.distro != null && !e(v.distro))) n++; });
      Object.entries(el.uplinks || {}).forEach(([k, v]) => { if (!e(k) || (v && v.to != null && !e(v.to))) n++; });
      Object.entries(md.manual || {}).forEach(([k, v]) => { if (!e(k) || (v && v.to != null && !e(v.to))) n++; });
      Object.entries(cb.manual || {}).forEach(([k, v]) => { const m = /^(?:grp:)?(.+?)(?:#\d+)?$/.exec(k);
        const legata = !/^(?:mix|ret):/.test(k); if ((legata && !e(m[1])) || (v && v.box != null && !e(v.box))) n++; });
      return n; };
    const legamiDoc = (doc) => (doc.variants || [{ name: "(unica)", state: doc }]).filter((v) => legamiOrfani(v.state || {}) > 0).map((v) => v.name + ": " + legamiOrfani(v.state));
    const legamiAperti = A.VARIANTS.filter((v) => legamiOrfani(v.id === A.activeVar ? A.state : v.state || {}) > 0).map((v) => v.name);
    if (legamiAperti.length) throw new Error("collegamenti orfani rimasti dopo l'apertura nelle scene: " + legamiAperti.join(", "));
    const legamiSalvati = legamiDoc(JSON.parse(A.docToJSON()));
    if (legamiSalvati.length) throw new Error("il file salvato ha ancora collegamenti orfani: " + legamiSalvati.join(", "));
    /* LA FOTO DELLA BIGLIETTERIA DAL FILE (area, §4.2). L'area dell'organizzatore non apre il progetto nell'editor: legge
       il JSON salvato e chiama piantaDaDocumento. Una foto diversa da quella dell'editor farebbe dire a ogni apertura
       «la sala del progetto è cambiata». Si prova sul file salvato adesso e su quello grezzo del collaudo (RF1). */
    const salvatoFoto = JSON.parse(A.docToJSON());
    const grezzoFoto = JSON.parse(readFileSync(join(DIR, f), "utf8"));   /* riletto: loadDoc può aver ritoccato `grezzo` */
    const grezzoPiatto = !Array.isArray(grezzoFoto.variants);
    const avvisiScena = [];
    for (const v of A.VARIANTS.slice()) {
      A.switchVariant(v.id);
      const ed = JSON.stringify(A.bglPianta(A.state));
      if (JSON.stringify(PP.piantaDaDocumento(salvatoFoto, v.id)) !== ed) throw new Error("foto della scena «" + v.name + "»: area diversa dall'editor (file salvato)");
      const daGrezzo = PP.piantaDaDocumento(grezzoFoto, grezzoPiatto ? null : v.id);
      if (JSON.stringify(daGrezzo) !== ed) throw new Error("foto della scena «" + v.name + "»: area diversa dall'editor (file grezzo)");
      /* LEGGII: STATO = CARTIGLIO = DISEGNO (27/10/2026, decisione di Simone: «si conta ciò che si disegna»). Prima lo
         Stato e il cartiglio del PDF contavano con due regole e su un progetto d'orchestra dicevano 33 e 31. */
      const acc = A.countAccessori(), tot = A.pdfTotals({ tecnici: false });
      avvisiScena.push(A.controlliPrimaDelExport());
      const nel = (re) => { const r = tot.find((x) => re.test(x)); return r ? +r.split(" ")[0] : 0; };
      let dis = 0, disDir = 0;
      for (const it of A.state.items) { _glifi = 0; A.itemMarkup(it); if (it.type === "direttore") disDir += _glifi; else dis += _glifi; }
      const leg = [acc.leggii, nel(/^\d+ legg(io|ii)$/), dis], dir = [acc.leggiiDirettore, nel(/ direttore$/), disDir];
      if (new Set(leg).size > 1 || new Set(dir).size > 1)
        throw new Error("scena «" + v.name + "»: leggii Stato/cartiglio/disegno " + leg.join("/") + ", direttore " + dir.join("/"));
      /* e le sedute scritte nel cartiglio sono le sedie contate (28/12) */
      if (nel(/^\d+ sedut[ae]$/) !== acc.sedie) throw new Error("scena «" + v.name + "»: sedute nel cartiglio " + nel(/^\d+ sedut[ae]$/) + ", contate " + acc.sedie);
      /* MATERIALI DEL PIANO = FOGLIO PER IL TEATRO (PDP 3a, 26/12): ogni numero del blocco «Materiali» sta scritto nel foglio o nella riga «Ascolti» */
      const guai = materialiDiversi();
      if (guai.length) throw new Error("scena «" + v.name + "»: piano e foglio per il teatro non coincidono: " + guai.join(" · "));
    }
    avvisiExport.push({ nome, avvisi: avvisiScena.reduce((m, l) => (l.length > m.length ? l : m), []) });   /* la scena con più avvisi */
    const ora = improntaDocumento();
    /* salvare e riaprire non deve cambiare niente */
    A.loadDoc(JSON.parse(A.docToJSON()));
    const riaperto = improntaDocumento();
    const giro = differenza(ora, riaperto);
    if (giro.length) throw new Error("salvare e riaprire cambia il progetto:\n" + giro.join("\n"));

    if (MOSTRA) { for (const [scena, x] of Object.entries(ora)) console.log(f.replace(".json", "") + " | " + scena + " | " + x.conteggi.join(" · ")); pass++; continue; }
    const fileAtteso = join(ATTESI, f);
    if (AGGIORNA) { writeFileSync(fileAtteso, JSON.stringify(ora, null, 1) + "\n"); pass++; console.log("  ↻ " + nome + " (atteso riscritto)"); continue; }
    if (!existsSync(fileAtteso)) throw new Error("manca l'atteso: node test/collaudo.test.mjs --aggiorna");
    const atteso = JSON.parse(readFileSync(fileAtteso, "utf8")), diff = differenza(atteso, ora), nuove = daRegistrare(atteso, ora);
    if (nuove.length) nonRegistrati.push(nome.replace("collaudo ", ""));
    if (diff.length) throw new Error("è cambiato qualcosa:\n" + diff.join("\n"));
    pass++; console.log("  ✓ " + nome + (nuove.length ? "   (" + nuove.join(", ") + ": non ancora registrato)" : ""));
  } catch (e) { fail++; console.log("  ✗ " + nome + "\n" + String(e.message).split("\n").map((l) => "      " + l).join("\n")); }
}

const nAvvisi = avvisiExport.reduce((n, x) => n + x.avvisi.length, 0), mediaAvvisi = avvisiExport.length ? nAvvisi / avvisiExport.length : 0;
console.log(`\nprima di esportare: ${nAvvisi} avvisi su ${avvisiExport.length} progetti (media ${mediaAvvisi.toFixed(2)})` + (nAvvisi ? ": " + avvisiExport.filter((x) => x.avvisi.length).map((x) => x.nome.replace("collaudo ", "") + " " + x.avvisi.map((a) => a.id).join("+")).join(", ") : ""));
if (mediaAvvisi > 1) { console.log("✗ troppi avvisi: la media supera 1 a progetto, si rivedono le regole (specifica S1)"); fail++; }
if (nonRegistrati.length) console.log(`\nnon ancora registrato in ${nonRegistrati.length} progetti: quei valori NON sono controllati. Si vedono con --conteggi, si registrano con --aggiorna`);
console.log(`\ncollaudo: ${pass} ok, ${fail} falliti su ${casi.length} progetti`);
if (fail) {
  console.log("Se il cambiamento è VOLUTO: node test/collaudo.test.mjs --aggiorna, e scrivere il perché nel commit.");
  process.exit(1);
}
