/* Il filtro dei dati riservati per il server: `supabase/functions/_shared/scheda-filtro.js`.
   GENERATO da `node build.mjs` dagli STESSI sorgenti dell'app (condivisione, lotto 1a, 29/12/2026): nessuna seconda copia scritta a mano.
   Si parte da poche funzioni (RADICI) e si prendono, col loro testo identico, tutte le dichiarazioni di primo livello che esse nominano, e quelle nominate
   da queste. Alla fine il testo si esegue in un contesto vuoto: se una dipendenza manca, o se il filtro tocca il DOM o la rete, il build si ferma. */
import vm from "node:vm";

export const FILE_FILTRO_SCHEDA = "supabase/functions/_shared/scheda-filtro.js";
export const RADICI = ["fogliGiudica", "fogliRiservato", "fogliNorm", "fogliRighe", "fogliSenzaPaga", "fogliNumeroVago", "schPulisci", "schedaCelle", "pianoGiornata", "pianoOraPiano", "pianoVoci", "pianoStato", "dataIsoValida"];
/* non funzioni: le parole con cui l'app riconosce un pasto. Una fonte sola: con «Pasti» spento la condivisione usa queste */
export const VALORI = ["PIANO_PASTI"];
/* nomi del browser o del runtime che il filtro non deve mai nominare */
/* il conto «da chiarire» della pagina Produzione, per `controlla_evento` (30/12/2026): stesso metodo, file a parte. Le traduzioni non servono a contare. */
export const FILE_CONTO_SCHEDA = "supabase/functions/_shared/scheda-conto.js";
const FINTE_CONTO = "function uiT(k){ return k; }\nfunction uiNome(k){ return k; }";
const VIETATI = /\b(window|document|localStorage|sessionStorage|navigator|fetch|XMLHttpRequest|Deno|process|require|import|eval)\b/;

const INIZIO = /^(?:async )?function ([A-Za-z_$][\w$]*)\s*\(|^(?:var|let|const) ([A-Za-z_$][\w$]*)\s*(?:=|,|;)/;
const compila = (t) => { try { new vm.Script(t); return true; } catch { return false; } };

/* I nomi scritti in una dichiarazione, stringhe comprese (un nome in più porta al massimo una dichiarazione in più), tranne quelli che lì dentro
   sono variabili sue: un parametro, o un `var x=…`. Senza questo `ch`, variabile di lavoro, si porterebbe dietro il catalogo dei microfoni. */
function nomi(t) {
  const s = t.replace(/\/\*[\s\S]*?\*\//g, " "), param = new Set();
  for (const m of s.matchAll(/function\s*[\w$]*\s*\(([^)]*)\)/g)) m[1].split(",").forEach((p) => param.add(p.trim()));
  const sue = (x) => param.has(x) || new RegExp("[ (](?:var|let|const)\\s(?:[^;]*?[\\s,])?" + x.replace(/\$/g, "\\$") + "\\s*=(?!=)").test(s.replace(/^(var|let|const) /, ""));
  return [...new Set(s.match(/[A-Za-z_$][\w$]*/g) || [])].filter((x) => !sue(x));
}

/* Tutte le dichiarazioni che cominciano a inizio riga: nome → riga di partenza. Un nome dichiarato due volte non si indovina. */
function indice(righe) {
  const dove = new Map(), doppi = new Set();
  righe.forEach((r, i) => {
    const m = INIZIO.exec(r); if (!m) return;
    const n = m[1] || m[2];
    if (dove.has(n)) doppi.add(n); else dove.set(n, i);
  });
  return { dove, doppi };
}
/* il testo di una dichiarazione: si allunga riga per riga finché è JavaScript completo */
function testoDi(righe, i, nome) {
  let t = "";
  for (let k = i; k < righe.length && k < i + 400; k++) { t += (t ? "\n" : "") + righe[k]; if (compila(t)) return t; }
  throw new Error("scheda-filtro: dichiarazione che non si chiude: " + nome);
}

/* le dichiarazioni che servono alle radici, col loro testo identico, nell'ordine dell'app */
function raccogli(appjs, radici, finte, tetto) {
  const righe = appjs.split("\n"), { dove, doppi } = indice(righe);
  const presi = new Map(), coda = [...radici];
  while (coda.length) {
    const n = coda.shift(); if (presi.has(n) || finte.includes(n)) continue;
    if (!dove.has(n)) throw new Error("scheda-filtro: manca la dichiarazione di " + n);
    if (doppi.has(n)) throw new Error("scheda-filtro: " + n + " è dichiarata due volte nell'app");
    const t = testoDi(righe, dove.get(n), n);
    presi.set(n, t);
    if (presi.size > tetto) throw new Error("scheda-filtro: troppe dipendenze (" + presi.size + "), ultima " + n + ": il filtro non deve tirarsi dietro l'interfaccia");
    for (const x of nomi(t)) if (dove.has(x) && !presi.has(x)) coda.push(x);
  }
  return [...presi.keys()].sort((a, b) => dove.get(a) - dove.get(b)).map((n) => presi.get(n)).join("\n");
}
function senzaBrowser(corpo) {
  const vietato = VIETATI.exec(corpo.replace(/\/\*[\s\S]*?\*\//g, " "));
  if (vietato) throw new Error("scheda-filtro: il filtro nomina «" + vietato[1] + "», che sul server non c'è");
}

export function generaFiltroScheda(appjs) {
  const corpo = raccogli(appjs, [...RADICI, ...VALORI], [], 80);
  senzaBrowser(corpo);
  /* prova a vuoto: ogni radice deve girare in un contesto senza niente dentro */
  const ctx = {}; vm.createContext(ctx);
  vm.runInContext(corpo + `\n;[${RADICI.join(",")}].forEach(function(f){ if(typeof f!=="function") throw new Error("radice non valida"); f("| Ora | Cosa |\\n|---|---|\\n| 14:00 | Band a leggio (da chiarire) |"); f(""); }); if(!PIANO_PASTI.test("cena orchestra") || PIANO_PASTI.test("prove")) throw new Error("PIANO_PASTI non riconosce i pasti");`, ctx, { timeout: 5000 });
  return "// deno-lint-ignore-file\n// @ts-nocheck\n/* GENERATO da `node build.mjs` (scripts/scheda-filtro.mjs) dai sorgenti dell'app: NON modificare questo file.\n" +
    "   È lo stesso filtro che gira nel browser (src/scheda-fogli.js e ciò che usa): una sola fonte per decidere che cosa esce verso altri. */\n" +
    corpo + "\nexport { " + [...RADICI, ...VALORI].join(", ") + " };\n";
}

export function generaContoScheda(appjs) {
  const corpo = FINTE_CONTO + "\n" + raccogli(appjs, ["schedaDaChiarire"], ["uiT", "uiNome", "load"], 140);   /* «load» è una parola dei testi delle domande (load-out), non la funzione */
  senzaBrowser(corpo);
  const ctx = {}; vm.createContext(ctx);
  const prova = vm.runInContext(corpo + `\n;schedaDaChiarire([{sezione:"info",testo:"Data: 17/04/2027"},{sezione:"convocazioni",testo:"| Ora | Cosa |\\n|---|---|\\n| 14:00 | Band a leggio (da chiarire) |"},{sezione:"note",testo:"Chiave: da chiarire"}],{oggi:"2027-04-11"})`, ctx, { timeout: 1000 });
  if (!prova || prova.totale !== 2) throw new Error("scheda-conto: la prova a vuoto dà " + JSON.stringify(prova));
  return "// deno-lint-ignore-file\n// @ts-nocheck\n/* GENERATO da `node build.mjs` (scripts/scheda-filtro.mjs) dai sorgenti dell'app: NON modificare questo file.\n" +
    "   Conta le righe «da chiarire» come la pagina Produzione (src/scheda-tende.js, schedaDaChiarire): stessa regola, stesso numero. */\n" +
    corpo + "\nexport { schedaDaChiarire };\n";
}

/* la giornata per le app (30/12/2026): pasti uniti agli orari, ora stimata, durata della scaletta. Stesso metodo, terzo file: il conto del connettore non cambia di un byte.
   I testi («2 ore dopo l'inizio del concerto») sono quelli italiani dell'app: si prendono da i18n/it.json, solo le chiavi nominate. */
export const FILE_APP_SCHEDA = "supabase/functions/_shared/scheda-app.js";
const RADICI_APP = ["giornataModello", "giornataGemelli", "giornataPasto", "giornataLetto", "giornataPersone", "giornataStima", "GIORNATA_PERCHE", "pianoFatti", "pianoGiornata", "pianoNoteApplica", "pianoTogli", "pianoPiega", "pianoMostraChiesto", "pianoNotaTesto", "spzTotale", "PIANO_PASTI"];
export function generaAppScheda(appjs, it) {
  const preso = raccogli(appjs, RADICI_APP, ["uiT", "uiNome", "load"], 160);
  const chiavi = [...new Set([...preso.matchAll(/uiT\("([^"]+)"/g)].map((m) => m[1]))].sort(), testi = {};
  for (const k of chiavi) for (const c of typeof it[k] === "string" ? [k] : [k + "_one", k + "_other"]) { if (typeof it[c] !== "string") throw new Error("scheda-app: manca il testo italiano di " + c); testi[c] = it[c]; }
  const uiT = "function uiT(k, v){ return (TESTI[k]||TESTI[k+(v && +v.n===1 ? '_one' : '_other')]||k).replace(/\\{(\\w+)\\}/g, function(t, x){ return v && v[x]!=null ? String(v[x]) : t; }); }";
  const corpo = "var TESTI=" + JSON.stringify(testi, null, 1) + ";\n" + uiT + "\nfunction uiNome(k){ return k; }\n" + preso;
  senzaBrowser(corpo.replace(/^var TESTI=[\s\S]*?\n\};/, ""));
  const ctx = {}; vm.createContext(ctx);
  const G = vm.runInContext(corpo + `\n;giornataModello([{sezione:"info",testo:"Data: 17/04/2027"},{sezione:"convocazioni",testo:"| Ora | Cosa |\\n|---|---|\\n| 14:00 | Band a leggio |\\n| 21:00 | Concerto |"},{sezione:"pasti",testo:"Cena: 19:00, 8 persone"}],{adesso:{giorno:"2027-04-11",ora:"10:00"},evDate:"2027-04-17"}).righe.map(function(r){ return r.ora; }).join()`, ctx, { timeout: 1000 });
  if (G !== "14:00,19:00,21:00") throw new Error("scheda-app: la prova a vuoto dà " + G);
  return "// deno-lint-ignore-file\n// @ts-nocheck\n/* GENERATO da `node build.mjs` (scripts/scheda-filtro.mjs) dai sorgenti dell'app: NON modificare questo file.\n" +
    "   La giornata, i pasti uniti e l'ora stimata come nella pagina Produzione: le app li ricevono già calcolati (app-lettura.ts). */\n" +
    corpo + "\nexport { " + RADICI_APP.join(", ") + " };\n";
}

/* i gesti dell'app (31/12/2026): cambiare un orario o un pasto. Le funzioni sono quelle dell'editor (foglio di una riga, src/scheda-orari.js): dal campo cambiato alle
   operazioni di `spazio_modifica`. Quarto file, così quello di lettura non cambia di un byte. Della pagina restano finte solo la scheda aperta e i testi dei rifiuti
   (il server risponde con un codice, non con la frase). */
export const FILE_GESTI_SCHEDA = "supabase/functions/_shared/scheda-gesti.js";
const RADICI_GESTI = ["pianoCampi", "pianoColonne", "pianoRigaIdx", "giornataSenzaOra", "giornataScegliOra", "orariApri", "orariGemello", "orariOpera", "orariOpsGemello", "orariOpsScelta", "orariRitorno"];
const FINTE_GESTI = "var SC=null;\nfunction usaScheda(s){ SC=s; }\nfunction schedaTestoSez(sez){ var z=(SC&&SC.sezioni||[]).filter(function(x){ return x.sezione===sez; })[0]; return z ? String(z.testo||\"\") : \"\"; }\n" +
  "function giornataAttiva(){ return true; }\nfunction uiT(k){ return k; }\nfunction uiNome(k){ return k; }";
export function generaGestiScheda(appjs) {
  const corpo = FINTE_GESTI + "\n" + raccogli(appjs, RADICI_GESTI, ["uiT", "uiNome", "load", "giornataAttiva", "schedaTestoSez", "SC"], 120);
  senzaBrowser(corpo);
  const ctx = {}; vm.createContext(ctx);
  const G = vm.runInContext(corpo + `\n;var t="| Ora | Cosa |\\n|---|---|\\n| 14:00 | Band a leggio |"; var s={sezioni:[{sezione:"convocazioni",testo:t}],orari:{versione:1,voci:[{id:"o3",tipo:"orario",testo:"| 14:00 | Band a leggio |",ora:"14:00",cosa:"Band a leggio"}]}}; usaScheda(s);
    var c=pianoCampi("convocazioni","| 14:00 | Band a leggio |",pianoColonne(t)), e={sez:"convocazioni",n:2,idx:2,riga:"| 14:00 | Band a leggio |",tipo:c.tipo,col:c.col,campi0:c.campi,campi:Object.assign({},c.campi)}; orariApri(s,e); e.gemello=orariGemello(s,e); e.campi.ora="14:15"; JSON.stringify(orariOpsGemello(e,orariOpera(e).ops))`, ctx, { timeout: 1000 });
  if (G !== '[{"op":"cambia","id":"o3","campi":{"ora":"14:15"}}]') throw new Error("scheda-gesti: la prova a vuoto dà " + G);
  return "// deno-lint-ignore-file\n// @ts-nocheck\n/* GENERATO da `node build.mjs` (scripts/scheda-filtro.mjs) dai sorgenti dell'app: NON modificare questo file.\n" +
    "   Da un campo cambiato alle operazioni sugli orari a righe, come nel foglio dell'editor: lo usa `app-scrivi` (app-scrittura.ts). */\n" +
    corpo + "\nexport { usaScheda, " + RADICI_GESTI.join(", ") + " };\n";
}

/* la giornata pronta (02/01/2027): le stesse regole del sito per il connettore (preparare la giornata, riempire le voci, mancanti). Stesso metodo, quinto file. */
export const FILE_PRONTA_SCHEDA = "supabase/functions/_shared/scheda-pronta.js";
const RADICI_PRONTA = ["PRONTA_VOCI", "prontaVoci", "prontaCopre", "prontaDaAggiungere", "prontaInserisci", "prontaPrepara", "prontaRiempi", "prontaRiempiRiga", "prontaDaTogliere", "prontaAttori"];
export function generaProntaScheda(appjs) {
  const corpo = "function uiT(k){ return k; }\nfunction uiNome(k){ return k; }\n" + raccogli(appjs, RADICI_PRONTA, ["uiT", "uiNome", "load"], 160);
  senzaBrowser(corpo);
  const ctx = {}; vm.createContext(ctx);
  const G = vm.runInContext(corpo + `\n;var r=prontaPrepara({convocazioni:"",info:"Data: 17/04/2027"},{inizio:"21:00",attori:{band:true,service:true},oggi:"2027-04-11"});
    prontaRiempi(r.testo,"19 cena",{}).riga+prontaAttori([{type:"batteria"},{type:"bassstand"}],"").conta.band`, ctx, { timeout: 1000 });
  if (G !== "| 19:00 | Cena dei tecnici | Service | dove da chiarire | |2") throw new Error("scheda-pronta: la prova a vuoto dà " + G);
  return "// deno-lint-ignore-file\n// @ts-nocheck\n/* GENERATO da `node build.mjs` (scripts/scheda-filtro.mjs) dai sorgenti dell'app: NON modificare questo file.\n" +
    "   Le regole della giornata pronta (src/scheda-pronta.js, catalogo src/giornata-voci.json), identiche a quelle del sito. */\n" +
    corpo + "\nexport { " + RADICI_PRONTA.join(", ") + " };\n";
}
