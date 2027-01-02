/* ============================================================
   PRODUZIONE · LA FINESTRA «ESPORTA» (29/12/2026, dalla tavola approvata). Con ?produzione=vecchia tornano i fogli di prima.
   Un pulsante, sei fogli, e ciò che ognuno contiene scelto riga per riga.
   REGOLA: esce solo ciò che ha la spunta. Le righe delicate (targhe, telefoni, compensi, note private, salute, codici, «da chiarire»)
   sono spente e dicono perché; una riga che non si divide con certezza non si può spuntare. Solo «Per me» le accende.
   I fogli sono quelli di oggi (foglioModello, schCostruisci): qui si sceglie, non si ridisegna. Ciò che si vede è ciò che si scarica:
   la finestra lavora sulla copia della scheda letta quando si apre.
   ============================================================ */
var EX=null;
function esportaPresetValidi(){ return ["teatro","service","musicisti","fonico","a3","me"]; }
/* le parti che ogni foglio può contenere, nell'ordine della finestra */
function esportaParti(preset){
  if(preset==="fonico") return ["scaletta","info"];
  if(preset==="a3") return ["palco","orari","pasti","contatti","scaletta","info"];
  if(preset==="me") return ["palco","orari","logistica","scaletta","pasti","nomi","mixerini","note","info"];
  return ["palco","orari","logistica","contatti","scaletta","pasti","nomi","mixerini","note","info"];
}
/* quelle accese di serie */
function esportaSerie(preset){
  var acc={teatro:["palco","orari","logistica","contatti","info"], service:["palco","orari","logistica","contatti","info"],
    musicisti:["orari","logistica","pasti","info"], fonico:["scaletta","info"], a3:["palco","orari","pasti","contatti","scaletta","info"]}[preset] || esportaParti(preset);
  var o={}; acc.forEach(function(p){ o[p]=true; }); return o;
}
/* ciò che il filtro condiviso non riconosce e che da qui non deve partire senza spunta (rilettura del 29/12): solo di questa finestra */
function esportaExtra(testo){
  var o=String(testo==null?"":testo), t=String(fogliNorm(o)).toLowerCase().replace(/[’‘ʼ]/g,"'");   /* l'apostrofo dell'iPhone è curvo */
  /* «IVA» (o «iva» tutto minuscolo) è sempre un discorso di soldi, con o senza cifra; «Iva» con la maiuscola resta un nome */
  if(/(\d|cento[a-z]*|mille|mila|anta|enti)\s*Iva\b/.test(String(fogliNorm(o))) || /\bIVA\b|\biva\b|\b[iI]\s*\.\s*[vV]\s*\.\s*[aA]\b|\bI V A\b|\bi v a\b/.test(String(fogliNorm(o))) || /\bi\.\s?v\.\s?a\b|(\+|\bpiù|\bpiu|\boltre)\s*iva\b|\biva\s+(esclusa|inclusa|compresa)\b/i.test(t)) return "compenso";
  if(/\b[A-Z]{2}\s?\d{5}[A-Z]{2}\b/.test(o)) return "codice";   /* documento d'identità */
  if(/\b[A-Z]{1,3}-[A-Z]{1,2}[ -]?\d{1,4}\b|\b\d-[A-Z]{3}-\d{3}\b|\b(?!SP|SS|SR|KM)[A-Z]{2}\s?\d{5,6}\b/.test(o)) return "targa";   /* targhe estere e vecchie */
  if(/\b\d{2,}([.,]\d+)?\s*(a|per|al|alla)\s+(persona|testa|musicista)\b|\d\s*,-|\b\d[\d.]*\s*(a|per)\s+(la\s+)?serata\b|compens|cachet|\bin nero\b|\b(mille|duemila|(due|tre|quattro|cinque|sei|sette|otto|nove)?cento)\b[^.;]*\b(per|a)\s+(tutt|testa|persona|musicist|(la\s+)?serata)/.test(t)) return "compenso";
  if(/\b(febbre|rotelle|ipovedent|non vedent|non udent|sord[oa]\b|operat[oa]\b|ginocchi|favism|mal di |incinta|gravidanz|diabet|allergi|celiac|intolleran|disabil|invalid|non sta (molto )?bene|non si sente|sta male|zoppic|infortun|ingessat|stampelle|influenza\b|ricover|in ospedale|convalescen|pronto soccorso|malat[oaie]\b|malattia|bronchit|polmonit|frattur|distorsion|terapia\b|antibiotic|col gesso|con il gesso)/.test(t)) return "salute";
  /* diete e cibi che non si possono mangiare (30/12): accanto a un nome dicono la salute o la fede di qualcuno. Nel dubbio la riga nasce spenta */
  if(/\bdiet(a|e|ary|s)?\b|vegetarian|\bvegan|glutine|gluten|lattosio|lactose|coeliac|allerg|intoleran|crostacei|arachidi|shellfish|peanut|frutta secca|\bhalal\b|\bkosher\b|pesc[ae]tari|\b(niente|no|senza)\s+(carne|meat|maiale|pork|pesce|fish|latticini|dairy|uova|eggs)\b|non (pu(o'|[oò]) )?mangi|(can't|cannot|can not) eat/.test(t)) return "salute";
  if(/\d([.,]\d+)?\s*(k|mila)\b|\+\s*iva\b|\biva (compres|inclus|esclus)|(\d|cento|mille)\s*(euro\s+)?(piu\s+|più\s+)?iva\b|\d{2,}\s*(cad\b|cadaun|al giorno|netti\b|lordi\b)|\b(saldo|budget|fee)\b[^.;]{0,20}\d/.test(t)) return "compenso";
  if(/\b(tel|telefono|cell|int|interno)\.?\s*:?\s*\d{3,}/.test(t)) return "telefono";
  if(/non si parlan|\blitig|confidenzial/.test(t)) return "privata";
  if(/(^|[^\d+]\s|[^\d+\s])\d{3} \d{3}(?!\s?\d)|\bwi-?fi\b|cancelletto|carta d.?identit|passaporto|patente|\b(zero|uno|due|tre|quattro|cinque|sei|sette|otto|nove)(\s+(zero|uno|due|tre|quattro|cinque|sei|sette|otto|nove)){3}\b/.test(t)) return "codice";
  if(/p\.?\s?iva\b|partita iva|codice fiscale|\bc\.\s?f\.|\biban\b|\bt\.me\/|wa\.me\/|[\[(]at[\])]|chiocciola|(^|[\s(])@[a-z0-9_.]{3,}/.test(t)) return "riservato";
  if(/provvisori|ipotesi|verificare con|da verificare|to be agreed|\btbd\b/.test(t)) return "chiarire";
  return "";
}
/* che cosa c'è di delicato in un testo; "" = niente. Le funzioni del filtro dei fogli, una per una, poi quelle in più */
function esportaSegno(testo){
  var t=fogliNorm(testo);
  if(fogliTarga(t)) return "targa";
  if(fogliHaTelefono(t)) return "telefono";
  if(fogliSoldi(t)) return "compenso";
  if(fogliPrivata(t)) return "privata";
  if(fogliSalute(t)) return "salute";
  if(fogliCodice(t)) return "codice";
  if(fogliRiservato(t)) return "riservato";
  var x=esportaExtra(testo); if(x) return x;
  if(fogliIncerto(t)) return "chiarire";
  return "";
}
/* come nasce una riga: accesa o spenta, con quale etichetta, e se si può spuntare.
   motivo = il giudizio del foglio ("" entra · riservato · chiarire · rileggere · altro = non previsto qui · nota · indivisibile) */
/* REGOLA dei fogli che vanno ad altri (29/12): ciò che il rilevatore non sa giudicare non nasce spuntato. Meglio una cosa in più da spuntare che un numero fuori.
   Righe della scheda: cifre che non sono orari, date o anni, e parole di pagamento. */
/* le cifre scritte in lettere, dal cento in su: «trecento», «millecinquecento», «duemila» */
var ESPORTA_LETTERE=/\b((due|tre|quattro|cinque|sei|sette|otto|nove)[\s-]?)?(cento[a-zà-ÿ]*|cent['’\s-]*(uno|un\b|otto|ottanta)[a-zà-ÿ]*)|\bmille[a-zà-ÿ]*|\b([a-zà-ÿ]+mila[a-zà-ÿ]*|[a-zà-ÿ]+[\s-]+mila\b)|\b(migliai|centinai)[oa]\b/i;
function esportaIncerto(testo){
  testo=fogliNorm(testo).replace(/_/g," ");   /* le cifre a larghezza piena sono cifre; «_trecento_» è trecento */
  if(ESPORTA_LETTERE.test(testo)) return true;
  if(/chiesto il \d|acconto|rimborso|fattur|pagat|pagament|saldo|stipend|onorari|in nero/i.test(testo)) return true;
  if(/\d\s*%/.test(testo)) return true;
  /* «N x M» è una misura solo con cm/m, o in una riga che parla soltanto di misure (esportaSenzaMisure) */
  var t=esportaSenzaMisure(String(testo||"").replace(/\b\d{1,4}\s*[x×]\s*\d{1,4}\s*(cm|mm|m)\b/gi," "));
  if(/\b(prese|presa|corrente|alimentazione|power)\b/i.test(t)) t=t.replace(/\b\d{1,2}\s*[x×]\s*(10|16|32|63|125)\s*A\b/g," ");   /* «2x32A» */
  t=t
    /* orari: coi due punti sempre; col punto solo dove si scrive un'ora («Ugo: 12.50» e «Bruno 12.50» sono importi) */
    .replace(/\b([01]?\d|2[0-3]):[0-5]\d\b/g," ")
    .replace(/(^|[·|]\s*|\b(?:ore|alle|dalle|fino alle|h|scarico|carico|prove|inizio|apertura|porte|soundcheck|convocazione|arrivo|partenza|ritrovo|montaggio|smontaggio|concerto|spettacolo|orario)\s*[:–-]?\s*)([01]?\d|2[0-3])\.[0-5]\d\b/gi,"$1 ")
    .replace(/\b(0?[1-9]|[12]\d|3[01])[\/.-](0?[1-9]|1[0-2])[\/.-](19|20)?\d\d\b|\b(0?[1-9]|[12]\d|3[01])\/(0?[1-9]|1[0-2])\b/g," ")
    .replace(/\b(19|20)\d\d\b/g," ")
    /* CAP davanti al paese, civici, misure e conteggi: non sono numeri da nascondere */
    .replace(/\b\d{5}(?=\s+[A-ZÀ-Ý][a-zà-ÿ])/g," ")
    .replace(/\b(via|viale|piazza|piazzale|corso|strada|vicolo|largo)\b[^,;|\d]{0,40}\d{1,4}\b/gi," ")
    .replace(/\b\d{1,4}\s*(kg|v|volt|w|watt|kw|cm|mm|m|persone|coristi|posti|sedie|leggii|orchestrali|musicisti)\b/gi," ");
  return /\d{3,}|\d\.\d{3}|\d[.,]\d\d(?!\d)|\d\s*[x×]\s*\d|(\d[\s.\-\/]{0,2}){6,}/.test(t);   /* «12.50» che non è un'ora è un importo */
}
/* la parola da palco subito prima dei numeri, e nel resto della riga nessuna parola fuori da questo elenco: un nome o un ruolo spegne la riga */
var ESPORTA_PAROLE_MISURA="pedana pedane riser risers palco stage modulo moduli telo schermo fondale misura misure dimensioni ledwall quadro tappeto moquette praticabile praticabili pannello pannelli altezza alto alta larghezza largo profondità profondo circa con senza ed di da del della in sul sulla per il la lo gli le coro batteria orchestra band backline montaggio smontaggio gradini scala metri nera nero ore alle dalle cm mm";
function esportaSenzaMisure(t){
  var resto=t.replace(/\b(montat[oaie]\s+da(i|l|lla)?\s+(tecnici|service|teatro)|per il fonico)\b/gi," ")
    .replace(/([|·])\s*(tecnici|service|teatro|tutti)\s*(?=[|·]|$)/gi,"$1 ");   /* la colonna «Chi» di un orario */
  var v={}; ESPORTA_PAROLE_MISURA.split(" ").forEach(function(w){ v[w]=1; });
  if(!resto.toLowerCase().split(/[^a-zà-ÿ]+/).every(function(w){ return w.length<2 || v[w]===1; })) return t;
  return t.replace(/\b((?:pedan[ae]|risers?|palco|stage|modul[oi]|telo|schermo|fondale|misur[ae]|dimensioni|ledwall|quadro|tappeto|moquette|praticabil[ei]|pannell[oi])(?:\s*:)?(?:\s+(?:da|di))?)\s*\d{1,4}\s*[x×]\s*\d{1,4}(?!\d|[.,]\d)/gi,"$1 ");
}
/* accanto alle parole di un testo sul disegno passano solo cifre di posto o di misura: «2», «2-1», «3-4», «2x1» */
function esportaCifreDiPosto(t){
  var resto=String(t).replace(/\b\d{1,2}\s*[x×]\s*\d{1,2}(\s*h\s*\d{1,3})?\b/gi," ");
  var n=resto.match(/\d+/g)||[];
  if(n.length<2) return !n.length || n[0].length<=2;
  return n.length===2 && /\b\d{1,2}\s*[-–]\s*\d{1,2}\b/.test(resto) && Math.abs(n[0]-n[1])<=3;
}
/* Testi scritti a mano sul disegno: certi solo se fatti di parole che l'app conosce (strumenti, sigle, parole da palco). Un nome o una frase restano fuori finché non li spunti. */
var ESPORTA_PAROLE_PALCO="pedana pedane regia palco scala rampa quinta quinte fondale proscenio platea sipario ingresso uscita sinistra destra centro dx sx fila davanti dietro lato zona area mixer monitor spia spie cassa casse asta aste giraffa microfono mic leggio leggii sedia sedie sgabello sgabelli tavolo presa prese corrente luci luce cavo cavi ciabatta multicore stagebox di da del della per con in su e il la coro orchestra band solista solisti direttore violino violini viola viole violoncello violoncelli contrabbasso contrabbassi archi fiati legni ottoni percussioni batteria basso chitarra tastiera pianoforte piano voce voci solo duo trio quartetto sezione posto bambini primi secondi terzi fari faro corde ospite ospiti ballerini ballerino ballerine attore attori narratore presentatore artista artisti tecnico tecnici pubblico backstage camerino camerini carico scarico accesso porta scale uscite sicurezza emergenza";
var ESPORTA_VOCAB=null;
function esportaParoleNote(){
  if(ESPORTA_VOCAB) return ESPORTA_VOCAB;
  var v={}, metti=function(s){ String(s||"").toLowerCase().split(/[^a-zà-ÿ]+/).forEach(function(w){ if(w) v[w]=1; }); };
  metti(ESPORTA_PAROLE_PALCO);
  if(typeof TYPES!=="undefined") Object.keys(TYPES).forEach(function(k){ var t=TYPES[k]||{}; [t.nome, t.nomeF, t.cat, t.alias, t.defLabel].forEach(metti); });
  if(typeof INSTR_BASE!=="undefined") Object.keys(INSTR_BASE).forEach(function(k){ metti(INSTR_BASE[k]); });
  if(typeof ABBR_PRO!=="undefined") ABBR_PRO.forEach(function(r){ [].concat(r).forEach(function(x){ if(typeof x==="string") metti(x); }); });
  return (ESPORTA_VOCAB=v);
}
function esportaNoto(t){
  t=fogliNorm(t);
  if(esportaIncerto(t) || !esportaCifreDiPosto(t)) return false;
  if((String(t).replace(/\b\d{1,2}\s*[x×]\s*\d{1,2}(\s*h\s*\d{1,3})?\b/gi," ").match(/\d+/g)||[]).some(function(n){ return +n>20; })) return false;   /* «Voce 80», «Direttore 80» non sono posti */
  var v=esportaParoleNote();
  return String(t).toLowerCase().split(/[^a-zà-ÿ]+/).every(function(w){ return w.length<2 || /^[ivx]+$/.test(w) || v[w]===1; });
}
function esportaPredef(preset, parte, parteDiSerie, testo, motivo){
  var p=esportaPredefMotivo(preset, parte, parteDiSerie, testo, motivo);
  if(preset==="me" || p.blocco) return p;
  /* la cartellina resta quella approvata: lì si spegne solo l'appunto «chiesto il…» rimasto intero.
     Nei titoli dei brani i numeri sono parte del titolo («24.000 baci»): la scaletta si giudica su «chi canta» */
  var incerto=preset==="a3" ? /chiesto il \d/i.test(testo) : parte!=="palco" && parte!=="scaletta" && esportaIncerto(testo);
  return incerto ? {def:false, segno:p.segno||"rileggere", blocco:false} : p;
}
/* le voci che a teatro e service servono quasi sempre, anche se il foglio di partenza non le prevede (scelta del 29/12: solo in questa finestra) */
var ESPORTA_VOCI_DI_TUTTI=/^(parcheggio|parking|ztl|ztl e targhe|restricted traffic zone|ingresso artisti|ingresso|artists?'? entrance|stage door|indirizzo|address|palco|stage|misure( del)? palco)$/;
function esportaEtichettaRiga(testo){
  var i=String(testo).indexOf(":"); if(i<1) return "";
  return pianoPiega(String(testo).slice(0,i)).replace(/\([^)]*\)/g," ").replace(/\s+/g," ").trim().replace(/\s+\d{1,2}$/,"");
}
/* un conteggio col suo oggetto («Sedie: 40», «6 mandate») non è un numero da rileggere. Delle persone si conta solo «2 solisti», mai «Solisti 80» */
function esportaSenzaConteggi(t){
  var cose="leggii|sedie|prese|camerini|microfoni|canali|mandate|monitor|gradini|spie|casse|sgabelli|pedane|aste", gente="solisti|persone|posti|coristi";
  return String(t)
    .replace(/\b(ore|alle|dalle|h)\s*([01]?\d|2[0-3])([:.][0-5]\d)?\b/gi,"$1")
    .replace(new RegExp("\\b("+cose+")\\b\\s*:?\\s*\\d{1,2}(?!\\d|[.,]\\d)(?!\\s*(a|per|€|euro)\\b)","gi"),"$1")
    .replace(new RegExp("\\b\\d{1,2}\\s+("+cose+"|"+gente+")\\b","gi"),"$1");
}
/* e ciò che resta deve essere fatto solo di queste parole: un nome, «al custode», «li prende» tengono la riga spenta */
var ESPORTA_PAROLE_CONTO="il lo la i gli le li un una uno con senza sul sulla nel nella per da di in e porta portano teatro service braccioli bagno canali mandate cena pranzo prove prevista previste ore persone posti solisti coristi alle dalle cortile leggii sedie prese camerini microfoni monitor gradini spie casse sgabelli pedane aste palco parcheggio corrente alimentazione ascolti";
function esportaParolePiane(t){
  var v={}; ESPORTA_PAROLE_CONTO.split(" ").forEach(function(w){ v[w]=1; });
  return String(t).toLowerCase().split(/[^a-zà-ÿ]+/).every(function(w){ return w.length<2 || v[w]===1; });
}
function esportaPredefMotivo(preset, parte, parteDiSerie, testo, motivo){
  var segno=esportaSegno(testo);
  /* non previsto dal foglio, o nota: si rilegge il testo dell'utente. Nei mixerini, nell'organico e in scaletta le cifre sono numeri di posto, non un motivo */
  var rileggi=function(t){ var j=fogliGiudica(t, schPulisci(t)); return j==="rileggere" && /^(mixerini|nomi|scaletta)$/.test(parte) && !fogliSpia(fogliNorm(t)) && !fogliPortaDubbia(fogliNorm(t)) ? "" : j; };
  if(preset==="me") return {def:true, segno:segno, blocco:false};
  if(motivo==="indivisibile") return {def:false, segno:"indivisibile", blocco:true};
  if(preset==="a3" || preset==="fonico"){   /* le righe che oggi stampa: restano spente solo quelle delicate. La cartellina approvata tiene i «da chiarire» e i numeri dei contatti */
    if(motivo==="rileggere") segno=segno||"rileggere";   /* si legge accanto; titolo e luogo «da rileggere» partono spenti */
    else if(motivo==="riservato" && (!segno || segno==="telefono")) segno="riservato";   /* sulla riga c'è dell'altro oltre al numero */
    else if(motivo==="chiarire" && !segno) segno="chiarire";
    var tiene=preset==="a3" && ((segno==="chiarire" && parte!=="palco" && parte!=="info") || (segno==="telefono" && parte==="contatti"));
    return {def:!segno || (segno==="rileggere" && parte!=="info") || tiene, segno:segno, blocco:false};
  }
  if(motivo===""){ var extra=esportaExtra(testo); return {def:!extra, segno:extra, blocco:false}; }
  if(motivo==="testata") return {def:!segno, segno:segno, blocco:false};   /* titolo e luogo: tutto il filtro, non solo il rilevatore in più */
  var j=(motivo==="altro"||motivo==="nota") ? rileggi(testo) : motivo;
  var etichetta=parte==="logistica" ? esportaEtichettaRiga(testo) : "", comune=(preset==="teatro"||preset==="service") && ESPORTA_VOCI_DI_TUTTI.test(etichetta);
  if(j==="rileggere" && !segno){
    var senza=esportaSenzaConteggi(testo);
    if(senza!==testo && !/\d/.test(senza) && esportaParolePiane(senza) && !fogliGiudica(senza, schPulisci(senza))){
      j=""; if(motivo==="rileggere") motivo="altro";
      if(!etichetta || comune || fogliEtichetta(preset, etichetta)) return {def:true, segno:"", blocco:false};
    }
  }
  if(!segno && j) segno=(j==="riservato"||j==="chiarire") ? j : "rileggere";
  var def=!segno && (!parteDiSerie || comune) && (motivo==="altro"||motivo==="nota");
  return {def:def, segno:segno || (def ? "" : "altrove"), blocco:false};   /* una riga spenta dice sempre perché */
}
/* la parte della finestra a cui appartiene una riga del foglio */
function esportaParteDi(sez){
  return {info:"info", convocazioni:"orari", logistica:"logistica", pasti:"pasti", palco:"palco", organico:"nomi", scaletta:"scaletta", mixerini:"mixerini", note:"note", post_concerto:"note"}[sez] || "note";
}
/* le righe scritte di una sezione, come le legge il PDF: ogni riga «|» dopo la prima intestazione è un dato */
function esportaTabella(testo){
  var testa=null, testaRiga="", prima=null, primaRiga="", righe=[], testate=[];
  String(testo==null?"":testo).split("\n").forEach(function(r, i){
    var c=schCelle(r); if(!c) return;
    if(c.every(function(x){ return /^:?-{2,}:?$/.test(x); })){
      /* una riga di trattini dopo una riga di dati = comincia un'altra tabella, con le sue colonne */
      var u=righe[righe.length-1];
      if(u && u.i===i-1){ righe.pop(); testa=u.celle; testaRiga=u.riga; testate.push(u.i, i); }
      return;
    }
    if(!testa){ testa=c; testaRiga=r; prima=c; primaRiga=r; return; }
    righe.push({i:i, riga:r, celle:c, testa:testa, testaRiga:testaRiga});
  });
  return {testa:prima||[], testaRiga:primaRiga, righe:righe, testate:testate};
}
var ESPORTA_COL_SPINTE=/compens|cachet|pag|€|cost|prezz|tariff|import|\bfee|price|euro|netto|lordo|diritt|allergi|rimbors|budget|saldo|accont/i;
function esportaColonnaDelicata(h){ return ESPORTA_COL_SPINTE.test(String(h||"")) || fogliColonnaNota(String(h||"")); }
function esportaSenzaNote(testa, celle){
  return celle.filter(function(x, i){ return !fogliColonnaNota(testa[i]); }).join(" | ");
}
/* una riga di scaletta: ciò che stampa il PDF, le altre colonne e la nota, ognuna a parte */
/* «Malato d'amore», «Terapia di gruppo», «Chi non mangia in compagnia»: in un titolo queste parole non parlano della salute di nessuno. Solo per i brani
   col numero e solo se il titolo, tolte loro, non ha altro (un telefono, un compenso o «ha la febbre» continuano a spegnere la riga).
   Per il giudizio il titolo diventa «brano»; la riga stampata non cambia. */
function esportaTitoloNeutro(num, titolo){
  if(!/^\s*\d{1,3}\s*[a-z]?[.)]?\s*$/i.test(num) || esportaSegno(titolo)!=="salute" || esportaSegno(titolo.replace(/malat[oaie]\b|malattia|terapia\b|non (pu[oò] )?mangi\w*/gi," "))) return null;
  return function(t){ return String(t).split(titolo).join("brano"); };
}
function esportaScalettaRighe(testo){
  var t=esportaTabella(testo), out=[];
  var cn=schColonna(t.testa,["n°","n","num","numero"],0), ct=schColonna(t.testa,["titolo","brano"],1), cc=schColonna(t.testa,["chicanta","voce","cantante","chi"],-1);
  t.righe.forEach(function(d){
    var r=schScaletta({scaletta:t.testaRiga+"\n"+d.riga}).righe[0]; if(!r) return;
    var altre=[], note=[];
    d.celle.forEach(function(v, i){
      if(i===cn||i===ct||i===cc||!v) return;
      var testa=String(t.testa[i]||"").trim();
      if(/^(fonte|fonti|sources?)$/i.test(testa)) return;
      /* accanto a titolo e voce escono solo le colonne musicali conosciute: tutto il resto è una nota di chi organizza */
      if(/^(ton|tonalit[àa]|key|durata|duration|microfoni|mics?|musicisti|organico|strumenti|solist[ai]|versione|arrangiamento|bpm)\.?$/i.test(testa)){ var p=schPulisci(v); if(p) altre.push(testa+": "+p); }
      else note.push(v);
    });
    var nota=note.join(" · ");
    var stampa=r.tipo==="riga" ? r.testo : [r.n, r.titolo, r.chi].filter(Boolean).join(" · ");
    /* un'altra tabella con altre colonne non si divide con certezza; una prima colonna di soldi non è il numero del brano */
    var altraTabella=d.testaRiga!==t.testaRiga && d.testa.join("|")!==t.testa.join("|");
    out.push({riga:d.riga, num:String(d.celle[cn]||""), r:r, altre:altre, nota:nota, stampa:stampa, grezzo:esportaSenzaNote(t.testa, d.celle), neutro:esportaTitoloNeutro(String(d.celle[cn]||""), String(d.celle[ct]||"").trim()), storta:altraTabella || fogliStorta(d.testa, d.celle),
      delicata:esportaColonnaDelicata(t.testa[cn]) && !fogliColonnaNota(t.testa[cn])});
  });
  return out;
}
/* orari, durate e «parte 2»: le sole cifre che una pausa o un'annotazione porta di suo */
function esportaSenzaDurate(t){
  return String(t).replace(/\b([01]?\d|2[0-3]):[0-5]\d\b|\b(ore|alle|dalle)\s+([01]?\d|2[0-3])(\.[0-5]\d)?\b/gi," ")
    .replace(/\b\d{1,2}\s*(minuti\b|min\b|['’′])/gi," ")
    .replace(/\bbis\s*[1-9]\b/gi," ")
    .replace(/\b(parte|tempo|atto|blocco|set)\s+[1-9]\b|\b[1-9]\s*[ªº°^]\s*(parte|tempo|atto)\b/gi," ");
}
/* nei fogli per altri: una cifra accanto a chi canta, o una parola di pagamento, e la riga non nasce spuntata */
function esportaMotivoBrano(preset, x){
  var m=esportaMotivoScaletta(x), grezzo=fogliNorm(x.grezzo), chi=fogliNorm(x.r.chi||""), num=fogliNorm(x.num);
  /* pause, bis, annotazioni: non sono titoli, i loro numeri si giudicano come quelli di una riga qualsiasi */
  if(!m && preset!=="a3" && preset!=="me" && !/^\s*\d{1,3}\s*[a-z]?[.)]?\s*$/i.test(num) && (/\d/.test(esportaSenzaDurate(grezzo)) || ESPORTA_LETTERE.test(grezzo))) return "riservato";
  if(!m && preset!=="a3" && preset!=="me" && (/\d/.test(chi) || ESPORTA_LETTERE.test(chi) || /chiesto il \d|acconto|rimborso|fattur|pagat|pagament|saldo|stipend|onorari|in nero/i.test(grezzo))) return "riservato";
  return m;
}
function esportaMotivoScaletta(x){
  if(x.storta) return "indivisibile";
  if(x.delicata) return "riservato";
  var extra=esportaExtra(x.grezzo);   /* sulle celle com'erano scritte: la pulizia toglie anche il segno che le tradisce («900,-») */
  if(x.neutro) extra=esportaExtra(x.neutro(x.grezzo));
  var stampa=[x.stampa].concat(x.altre).join(" · ");
  return (fogliRiservato(x.neutro ? x.neutro(stampa) : stampa, {titolo:true}) || (extra && extra!=="chiarire")) ? "riservato" : (extra || fogliIncerto(x.grezzo)) ? "chiarire" : "";
}
/* una riga di contatti: nome senza numeri e indirizzi; i numeri a parte (li accende la riga «Telefoni») */
function esportaEContatto(etichetta){ return schContatti({logistica:etichetta+": x"}).length>0; }
function esportaContatto(riga, v){
  var numeri=[], testo=String(v.testo||"").replace(/\S+@\S+/g," ");
  testo=testo.replace(/(?:\b(?:tel|telefono|cell|cellulare|phone|mobile)\b\.?\s*:?\s*)?\+?\d(?:[ .\-\/]?\d){5,14}(?!\d)/gi, function(m){
    var n=m.replace(/^[^+\d]+/,""); if(!/^[+03]/.test(n) || /^\d{1,2}[.\-\/]\d{1,2}[.\-\/]\d{2,4}$/.test(n)) return m;   /* non è un telefono: resta, e la riga non si divide */
    numeri.push(n); return " "; });
  var nome=schPulisci(testo).replace(/\(\s*\)/g," ").replace(/\s+([,;:])/g,"$1").replace(/[ \t]{2,}/g," ").replace(/^[\s,;:·\-–\/]+|[\s,;:·\-–\/]+$/g,"").trim();
  var et=schPulisci(v.etichetta);
  var senzaAnni=nome.replace(/\b(19|20)\d\d(?=\s+(s\.?r\.?l\.?s?|s\.?n\.?c|s\.?a\.?s|s\.?p\.?a|coop)\b)/gi,"").trim();   /* «Audio 2000 Srl» è un nome; «Ugo 2000» no */
  var daNome=!nome || (nome.length<=60 && /^[A-ZÀ-Ý][^\d:;]*$/.test(senzaAnni) && nome.split(/\s+/).length<=7 && !fogliSpia(nome));
  var t=fogliNorm(v.testo), altro=fogliCodice(t) || fogliSoldi(t) || fogliPrivata(t) || fogliSalute(t) || fogliTarga(t) || !!esportaExtra(testo) || /p\.?\s?iva\b|partita iva|codice fiscale|\biban\b/i.test(v.testo);   /* delicato anche se sta accanto al nome */
  var motivo=/\d{3,}/.test(senzaAnni) ? "indivisibile" : (altro || fogliRiservato(et+": "+nome)) ? "riservato" : fogliIncerto(v.testo) ? "chiarire" : daNome ? "" : "rileggere";
  return {riga:riga, etichetta:et, nome:tendePunteggiatura(nome), numeri:numeri, motivo:motivo};   /* dopo il giudizio: pulire non accende niente */
}
/* il nome di serie di un elemento («Corista 2», «Violino I 3-4»): lo scrive l'app, non chi disegna */
function esportaAutomatica(type, t){
  var r=/(\d{1,2})\s*[-–]\s*(\d{1,2})$/.exec(t); if(r && !(+r[2]>+r[1] && +r[2]-+r[1]<=3)) return false;   /* «3-4» è un intervallo di posti, «48-21» no */
  var T=(typeof TYPES!=="undefined" && TYPES[type]) || {}, basi=type==="corista" ? ["Corista","Voce"] : [];   /* i coristi nascono «Corista N» (addItem) */
  [function(){ return defaultLabel(type); }, function(){ return nomeDiNascita(type); }, function(){ return instrBase(type); }, function(){ return T.nome; }, function(){ return T.nomeF; }].forEach(function(f){ try{ var b=f(); if(b) basi.push(String(b)); }catch(e){} });
  return basi.some(function(b){ return new RegExp("^"+b.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+"(\\s+([IVX]+|[1-5]))?(\\s+\\d{1,2}(\\s*[-–]\\s*\\d{1,2})?)?$").test(t); });
}
/* le scritte dell'utente sul disegno: ognuna è una riga. motivo "" = entra, salvo ciò che vede il rilevatore in più */
function esportaScritte(items, conNomi){
  var out=[], visti={};
  var metti=function(t, libero){
    if(!t || visti[t]) return;
    var j=libero ? fogliGiudica(t, t) : (fogliRiservato(t) ? "riservato" : fogliIncerto(t) ? "chiarire" : /\d{4,}/.test(t) ? "riservato" : "");
    visti[t]=1; out.push({key:"scritta|"+t, testo:t, motivo:j});
  };
  var testo=function(v){ return typeof v==="string" || typeof v==="number" ? String(v).trim() : ""; };
  (items||[]).forEach(function(it){
    if(!it) return;
    var libero=it.type==="testo" || it.type==="forma";
    ["label","label2"].forEach(function(c){ var t=testo(it[c]); if(t && !esportaAutomatica(it.type, t)) metti(t, libero); });
    if(it.abbr){   /* la sigla scritta a mano sta sul disegno; quella che l'app scriverebbe da sé no */
      var senza=Object.assign({}, it), diSerie=""; delete senza.abbr; try{ diSerie=abbrOf(senza); }catch(_e){}
      var a=testo(it.abbr); if(a && a!==diSerie) metti(a, true);
    }
    if(it.type==="custshape" && it.k==="text") metti(testo(it.s), true);
    if(it.type==="miczone") metti(testo(it.mic), true);   /* il microfono si scrive a mano e sta sul disegno */
    esportaForme(it).forEach(function(g){ if(g && g.k==="text") metti(testo(g.s), true); });
    /* i nomi puliti stanno nella riga «Nomi sul disegno»; quelli delicati hanno anche la loro */
    if(conNomi){ var p=testo(it.persona); if(p && (fogliRiservato(p) || fogliIncerto(p) || /\d{4,}/.test(p) || esportaExtra(p) || !/^[A-Za-zÀ-ÿ'’. -]{2,40}$/.test(p) || p.split(/\s+/).length>3)) metti(p, false); }
  });
  return out;
}
/* «chiesto il 12/12 a Tizio» è un appunto di chi organizza: nei fogli per altri resta «da confermare» */
function esportaSenzaChiesto(o){
  Object.keys(o||{}).forEach(function(k){
    if(k==="disegno") return;
    if(typeof o[k]==="string") o[k]=pianoSenzaChiesto(o[k]); else if(o[k] && typeof o[k]==="object") esportaSenzaChiesto(o[k]);
  });
}
function esportaForme(it){ return it && it.cust && Array.isArray(it.cust.shapes) ? it.cust.shapes : []; }
/* il palco come va nel foglio: senza note degli oggetti, senza nomi (se non spuntati) e senza le scritte non spuntate */
function esportaStatoPulito(s, via, conNomi, conPianta){
  var tolto=function(v){ return (typeof v==="string" || typeof v==="number") && via[String(v).trim()]; };
  var items=(s.items||[]).map(function(it){
    if(!it) return it;
    var o=Object.assign({}, it); delete o.note; if(!conNomi) delete o.persona;
    ["label","label2","persona"].forEach(function(c){ if(tolto(o[c])) o[c]=""; });
    if(o.type==="custshape" && o.k==="text" && tolto(o.s)) o.s="";
    if(o.type==="miczone" && tolto(o.mic)) o.mic="";
    if(tolto(o.abbr)) delete o.abbr;
    if(esportaForme(o).some(function(g){ return g && g.k==="text" && tolto(g.s); }))
      o.cust=Object.assign({}, o.cust, {shapes:o.cust.shapes.map(function(g){ return g && g.k==="text" && tolto(g.s) ? Object.assign({}, g, {s:""}) : g; })});
    return o;
  });
  var out=Object.assign({}, s, {items:items, etichette:conNomi ? "entrambi" : "strumento"});
  if(!conPianta) out.venue=null;
  return out;
}

/* ---------- il calcolo: parti, righe, e che cosa va nel foglio ----------
   ctx = {ev:{titolo,luogo,evDate,evTime}, disegno (fogliDisegnoDati), items (oggetti del palco), pianta: bool}
   scelte = {righe:{chiave:bool}, parti:{id:bool}, scaletta:"completa"|"fonico"} */
function esportaCalcola(preset, sc, ctx, scelte){
  scelte=scelte||{}; var sr=scelte.righe||{}, sp=scelte.parti||{}, serie=esportaSerie(preset), acceso={};
  esportaParti(preset).forEach(function(p){ acceso[p]=sp[p]!==undefined ? !!sp[p] : !!serie[p]; });
  if(preset==="a3") acceso.palco=true;   /* il fronte della cartellina è il disegno: non si toglie */
  var righe={}, ordine=[], contatti=[];
  var metti=function(parte, key, testo, motivo, piu){
    var r=righe[key];
    if(!r){ var p=esportaPredef(preset, parte, !!serie[parte], (piu && piu.giudica) || testo, motivo); r=righe[key]=Object.assign({key:key, parte:parte, testo:testo, def:p.def, segno:p.segno, blocco:p.blocco}, piu); ordine.push(r); }
    r.on=!!acceso[r.parte] && !r.blocco && (sr[key]!==undefined ? !!sr[key] : r.def);
    return r.on;
  };
  var out={preset:preset, acceso:acceso, serie:serie, righe:ordine};
  /* la riga «Telefoni»: spenta nei fogli per altri, accesa nella cartellina (approvata coi numeri dei contatti) */
  var telefoni=function(diSerie, numeri){
    var k="contatto|telefoni", r=righe[k];
    if(!r){ r=righe[k]={key:k, parte:"contatti", testo:uiT("esp.telefoni")+(numeri && numeri.length ? ": "+numeri.join(", ") : ""), def:diSerie, segno:"telefono", blocco:false}; ordine.push(r); }
    r.on=!!acceso.contatti && (sr[k]!==undefined ? !!sr[k] : r.def);
    return r.on;
  };
  var nNomi=(ctx.items||[]).filter(function(it){ return it && typeof it.persona==="string" && it.persona.trim(); }).length;
  if(preset==="fonico" || preset==="a3") esportaCalcolaScheda(out, preset, sc, ctx, metti, telefoni);
  else {
    var E={
      scegli:function(sez, testo, motivo, piu){ var nota=sez==="note" && piu && piu.nota; if(piu && piu.utente && !motivo && !esportaNoto(piu.utente)) motivo="rileggere"; return metti(esportaParteDi(sez), sez+"|"+testo, testo, sez==="info" && !motivo ? "testata" : motivo, nota?{giudica:piu.nota}:null); },
      contatto:preset==="me" ? null : function(riga, v){ if(!esportaEContatto(v.etichetta)) return false; contatti.push(esportaContatto(riga, v)); return true; }
    };
    metti("palco", "dis|disegno", uiT("esp.disegno"), "");
    if(ctx.pianta) metti("palco", "dis|pianta", uiT("esp.pianta"), "rileggere");
    var M=foglioModello(preset, sc, {ev:ctx.ev, disegno:ctx.disegno, esporta:E});
    /* titolo e luogo stanno in testa al foglio e nel nome del file: le note di provenienza non girano */
    if(preset!=="me"){ ["titolo","luogo"].forEach(function(k){ if(M[k]) M[k]=schPulisci(M[k])||""; }); esportaSenzaChiesto(M); }
    if(!acceso.palco) M.materiali=[];
    /* i contatti: nome ed etichetta; i numeri solo con la riga «Telefoni» */
    if(contatti.length){
      var numeri=contatti.some(function(c){ return c.numeri.length; });
      var tel=numeri && telefoni(false, [].concat.apply([], contatti.map(function(c){ return c.numeri; })));
      M.contatti=[];
      contatti.forEach(function(c){
        var si=metti("contatti", "contatto|"+c.riga, (c.nome||"—")+" ("+c.etichetta+")", c.motivo);
        if(!si) return;
        var val=[c.nome, tel ? c.numeri.join(", ") : ""].filter(Boolean).join(" · ");
        if(val) M.contatti.push({k:c.etichetta, v:c.motivo==="chiarire" ? fogliDubbio(c.riga, val) : val});
      });
    }
    /* la scaletta: nei fogli per altri non c'è di serie */
    if(preset!=="me"){
      M.scaletta=[];
      esportaScalettaRighe(sc.scaletta).forEach(function(x){
        var tutta=[x.stampa].concat(x.altre).join(" · ");
        var si=metti("scaletta", "scaletta|"+x.riga, tutta, esportaMotivoBrano(preset, x), x.neutro && {giudica:x.neutro(tutta)});
        var nota=x.nota ? metti("note", "notaS|"+x.riga, uiT("esp.notaDi",{n:x.stampa, t:x.nota}), "nota", {giudica:x.nota}) : false;
        if(!si) return;
        var r=Object.assign({}, x.r), coda=[];
        if(scelte.scaletta!=="fonico") coda=coda.concat(x.altre);
        if(nota){ var p=schPulisci(x.nota); if(p) coda.push(fogliDubbio(x.nota, p)); }
        var dubbio=esportaSegno(x.grezzo)==="chiarire" ? " (?)" : "";
        if(r.tipo==="riga") r.testo=[r.testo].concat(coda).join(" · ")+dubbio; else r.titolo=r.titolo+(coda.length?" ("+coda.join(" · ")+")":"")+dubbio;
        M.scaletta.push(r);
      });
    }
    /* i nomi scritti sui musicisti del disegno */
    var conNomi=nNomi ? metti("nomi", "nomi|disegno", uiT("esp.nomiDisegno",{n:nNomi}), "") : false;
    var scritte=esportaScritte(ctx.items, conNomi), via={};
    scritte.forEach(function(x){ var motivo=x.motivo==="rileggere" && esportaNoto(x.testo) && !esportaSegno(x.testo) ? "" : x.motivo || (esportaNoto(x.testo) ? "" : "rileggere"); if(!metti("palco", x.key, uiT("esp.scritta",{t:x.testo}), motivo, {giudica:x.testo})) via[x.testo]=1; });
    var disegno=!!(righe["dis|disegno"] && righe["dis|disegno"].on);
    out.M=M;
    out.disegno=disegno ? {via:via, nomi:!!conNomi, pianta:!!(righe["dis|pianta"] && righe["dis|pianta"].on)} : null;
  }
  out.nNomi=nNomi;
  out.parti=esportaParti(preset).map(function(p){ return {id:p, on:!!acceso[p], righe:ordine.filter(function(r){ return r.parte===p; })}; })
    .filter(function(p){ return p.righe.length>0; });
  var delicate=function(r){ return !!r.segno && r.segno!=="rileggere" && r.segno!=="indivisibile" && r.segno!=="altrove"; };
  out.dentro=ordine.filter(function(r){ return r.on && delicate(r); });
  out.lasciate=ordine.filter(function(r){ return !r.on && acceso[r.parte] && (delicate(r) || r.segno==="indivisibile" || r.segno==="rileggere" || r.segno==="altrove"); }).length;
  return out;
}
/* fonico e cartellina A3: il PDF di oggi sulla scheda, meno le righe senza spunta */
function esportaCalcolaScheda(out, preset, sc, ctx, metti, telefoni){
  var sc2=Object.assign({}, sc), acceso=out.acceso, opz={con_telefoni:true}, ev=Object.assign({}, ctx.ev);
  var senza=function(sez, via){ if(Object.keys(via).length) sc2[sez]=String(sc[sez]||"").split("\n").map(function(r, i){ return via[i]===undefined ? r : via[i]; }).filter(function(r){ return r!==null; }).join("\n"); };
  if(preset==="a3"){
    metti("palco", "dis|fronte", uiT("esp.fronte"), "", {fisso:true});
    var tc=esportaTabella(sc.convocazioni), viaC={}, leggioTolto=false, rifatte=[];
    /* «Chi» e «Dove» si stampano solo se la colonna si chiama davvero così; se le tabelle sono più d'una o una colonna resta muta, la sezione si riscrive */
    var vale=function(testa, i, nomi){ var h=String(testa[i]||"").toLowerCase().replace(/[^a-zà-ÿ]+/g,""); return nomi.test(h); };
    var rifare=false;
    tc.righe.forEach(function(d){
      var testa=d.testa, co=schColonna(testa,["ora","orario"],0), cc=schColonna(testa,["cosa"],1), ch=schColonna(testa,["chi"],2), cd=schColonna(testa,["dove"],3);
      var celle=d.celle.slice(), muta=function(i){ if(i>=0 && i<celle.length && celle[i]){ celle[i]=""; rifare=true; } };
      if(ch>=0 && !vale(testa, ch, /^(chi|who|persone|reparto|gruppo|convocati)?$/)) muta(ch);
      if(cd>=0 && !vale(testa, cd, /^(dove|luogo|posto|where|place)?$/)) muta(cd);
      var altraTabella=d.testaRiga!==tc.testaRiga; if(altraTabella) rifare=true;
      var cella=function(i){ return i>=0 && i<celle.length ? celle[i] : ""; };
      var nuova="| "+[cella(co), cella(cc), cella(ch), cella(cd)].join(" | ")+" |";
      var c=schConvocazioni({convocazioni:"| Ora | Cosa | Chi | Dove |\n"+nuova}, true)[0]; if(!c) return;
      var stampa=[c.ora, c.cosa, c.chi, c.dove].filter(Boolean).join(" · ");
      var scritto=esportaSenzaNote(testa, celle), extra=esportaExtra(scritto);
      var motivo=fogliStorta(testa, d.celle) ? "indivisibile"
        : (fogliRiservato(stampa) || (extra && extra!=="chiarire") || (cc>=0 && esportaColonnaDelicata(testa[cc]))) ? "riservato"
        : (extra || fogliIncerto(scritto)) ? "chiarire" : "";
      if(!metti("orari", "conv|"+d.riga, stampa, motivo)){ viaC[d.i]=null; if(c.leggio) leggioTolto=true; }
      else rifatte.push({i:d.i, riga:nuova});
    });
    if(rifare) sc2.convocazioni=["| Ora | Cosa | Chi | Dove |","|---|---|---|---|"].concat(rifatte.map(function(x){ return x.riga; })).join("\n");
    else { tc.testate.forEach(function(i){ viaC[i]=null; }); senza("convocazioni", viaC); }
    var tutte=schConvocazioni(sc), auto=tutte.length>schConvocazioni(sc, true).length;
    if(auto && !metti("orari", "conv|leggio", uiT("esp.leggio"), "chiarire")) opz.senzaLeggio=true;
    if(leggioTolto) opz.senzaLeggio=true;
    var viaP={};
    String(sc.pasti||"").split("\n").forEach(function(r, i){
      var x=fogliSenzaPaga(schRigheTesto(fogliSenzaPaga(r, true)).righe[0]||"", true); if(!x) return;   /* come la stampa la cartellina: senza «chi paga» */
      var segno=esportaSegno(x) || esportaExtra(fogliSenzaPaga(r, true));
      var motivo=segno ? (segno==="chiarire" ? "chiarire" : "riservato") : fogliIncerto(r) ? "chiarire" : "";
      if(!metti("pasti", "pasti|"+r, x, motivo)) viaP[i]=null;
    });
    senza("pasti", viaP);
    if(!acceso.pasti) opz.senzaCibo=true;
    /* «da chiarire» sul cibo: se la scheda non dice niente è una riga con la sua spunta; se lo diventa perché hai tolto le righe, non si scrive */
    if(schCibo(sc).orchestra[0]==="da chiarire"){ if(!metti("pasti", "pasti|da-chiarire", uiT("esp.ciboDaChiarire"), "chiarire", {giudica:"da chiarire"})) opz.senzaCiboDaChiarire=true; }
    else if(schCibo(sc2).orchestra[0]==="da chiarire") opz.senzaCiboDaChiarire=true;
    var viaL={}, numeri=false, cont=[];
    String(sc.logistica||"").split("\n").forEach(function(r, i){
      var v=schContatti({logistica:r})[0]; if(!v) return;
      var c=esportaContatto(r, {etichetta:v.label, testo:v.testo}); if(c.numeri.length) numeri=true;
      cont.push({i:i, c:c, v:v});
    });
    var tel=!numeri || telefoni(true, [].concat.apply([], cont.map(function(x){ return x.c.numeri; })));
    cont.forEach(function(x){
      var stampa=x.v.label+": "+x.v.testo;
      var motivo=(x.c.motivo==="riservato" || x.c.motivo==="indivisibile" || /@/.test(x.v.testo)) ? "riservato" : fogliIncerto(x.c.riga) ? "chiarire" : "";
      if(!metti("contatti", "contatto|"+x.c.riga, stampa, motivo)) viaL[x.i]=null;
      else if(!tel && x.c.numeri.length) viaL[x.i]=x.c.nome ? x.c.etichetta+": "+x.c.nome : null;
    });
    senza("logistica", viaL);
  }
  var ts=esportaTabella(sc.scaletta), viaS={};
  ts.testate.forEach(function(i){ viaS[i]=null; });
  esportaScalettaRighe(sc.scaletta).forEach(function(x){
    var d=ts.righe.filter(function(y){ return y.riga===x.riga; });
    if(!metti("scaletta", "scaletta|"+x.riga, x.stampa, esportaMotivoBrano(preset, x), x.neutro && {giudica:x.neutro(x.stampa)})) d.forEach(function(y){ viaS[y.i]=null; });
  });
  senza("scaletta", viaS);
  if(preset==="a3"){
    var ha=function(x){ var s=schScaletta(x); return !!(s.brani||s.bis); };
    if(!ha(sc)){ if(!metti("scaletta", "scaletta|da-chiarire", uiT("esp.scalettaDaChiarire"), "chiarire", {giudica:"da chiarire"})) opz.senzaScalettaDaChiarire=true; }
    else if(!ha(sc2)) opz.senzaScalettaDaChiarire=true;
  }
  /* titolo e luogo: la riga è il valore che si stampa davvero (dalla scheda o, se lì manca, dal progetto) */
  var righeInfo=String(sc.info||"").split("\n"), finale=schInfo(sc, ctx.ev), tolte={};
  var campi={titolo:/^\s*(evento|titolo)\s*:/i, luogo:/^\s*luogo\s*:/i, evDate:/^\s*data\s*:/i, evTime:/^\s*ora\s*:/i};
  ["titolo","luogo"].forEach(function(k){
    var v=finale[k]; if(!v) return;
    var sorgente=righeInfo.filter(function(r){ return campi[k].test(r) && schPulisci(r.replace(campi[k],"").trim()); })[0];
    var grezzo=sorgente || String(ctx.ev[k]||"");
    var testo=k==="titolo" ? uiT("esp.rigaTitolo",{t:v}) : uiT("esp.rigaLuogo",{t:v});
    if(!metti("info", "doc|"+k, testo, fogliGiudica(grezzo, v, {titolo:k==="titolo"}) || "testata", {giudica:grezzo})){ tolte[k]=true; ev[k]=""; }
  });
  ["evDate","evTime"].forEach(function(k){
    righeInfo.filter(function(r){ return campi[k].test(r) && r.replace(campi[k],"").trim(); }).forEach(function(r){
      if(!metti("info", "info|"+r, r.trim(), fogliGiudica(r, schPulisci(r.replace(campi[k],"").trim())), {giudica:r})){ tolte[k]=true; ev[k]=""; }
    });
  });
  if(Object.keys(tolte).length) sc2.info=righeInfo.filter(function(r){ return !Object.keys(tolte).some(function(k){ return campi[k].test(r); }); }).join("\n");
  opz.ev=ev;
  /* il fronte è il PDF del palco com'è: ciò che porta scritto ha la sua riga, e senza la spunta non si scarica */
  if(preset==="a3"){
    var davanti=function(parte, key, testo, motivo, giudica){ metti(parte, key, testo, motivo, {sulFronte:true, giudica:giudica}); };
    ["titolo","luogo"].forEach(function(k){
      var v=String(ctx.ev[k]||"").trim(); if(!v) return;
      var r=out.righe.filter(function(x){ return x.key==="doc|"+k; })[0];
      if(r && finale[k]===v){ r.sulFronte=true; return; }
      davanti("info", "fronte|"+k, uiT("esp.sulFronte",{t:v}), fogliGiudica(v, v, {titolo:k==="titolo"}), v);
    });
    var conNomi=ctx.etichette==="persona" || ctx.etichette==="entrambi";
    esportaScritte(ctx.items, conNomi).forEach(function(x){ davanti("palco", x.key, uiT("esp.sulFronte",{t:x.testo}), x.motivo, x.testo); });
    var nNomi=(ctx.items||[]).filter(function(it){ return it && typeof it.persona==="string" && it.persona.trim(); }).length;
    if(conNomi && nNomi) davanti("palco", "nomi|disegno", uiT("esp.nomiDisegno",{n:nNomi}), "");
    if(ctx.pianta) davanti("palco", "dis|pianta", uiT("esp.pianta"), "");
    if(ctx.variante) davanti("palco", "fronte|variante", uiT("esp.sulFronte",{t:ctx.variante}), fogliRiservato(ctx.variante) ? "riservato" : "", ctx.variante);
  }
  out.righe.forEach(function(r){ if(r.fisso) r.on=true; });
  out.ferma=out.righe.some(function(r){ return r.sulFronte && !r.on; });
  out.sc=sc2; out.opz=opz; out.documento=preset==="a3" ? "cartellina_a3" : "scaletta_fonico";
}

/* ---------- la finestra ---------- */
/* le chiavi vanno scritte per intero nella chiamata a uiT: il build mette in app.js solo quelle */
function esportaNomeParte(id){
  return {palco:function(){ return uiT("cnd.pPalco"); }, orari:function(){ return uiT("cnd.pOrari"); }, scaletta:function(){ return uiT("cnd.pScaletta"); }, nomi:function(){ return uiT("cnd.pNomi"); }, note:function(){ return uiT("cnd.pNote"); }, pasti:function(){ return uiT("cnd.pPasti"); }, logistica:function(){ return uiT("cnd.pLogistica"); }, contatti:function(){ return uiT("esp.contatti"); }, mixerini:function(){ return uiT("esp.mixerini"); }, info:function(){ return uiT("esp.info"); }}[id]();
}
function esportaNomePreset(p){ return {teatro:function(){ return uiT("foglio.teatro"); }, service:function(){ return uiT("foglio.service"); }, musicisti:function(){ return uiT("foglio.musicisti"); }, fonico:function(){ return uiT("esp.fonico"); }, a3:function(){ return uiT("esp.a3"); }, me:function(){ return uiT("foglio.me"); }}[p](); }
function esportaNomeSegno(s){ return {altrove:function(){ return uiT("esp.segno.altrove"); }, targa:function(){ return uiT("esp.segno.targa"); }, telefono:function(){ return uiT("esp.segno.telefono"); }, compenso:function(){ return uiT("esp.segno.compenso"); }, privata:function(){ return uiT("esp.segno.privata"); }, salute:function(){ return uiT("esp.segno.salute"); }, codice:function(){ return uiT("esp.segno.codice"); }, riservato:function(){ return uiT("esp.segno.riservato"); }, chiarire:function(){ return uiT("esp.segno.chiarire"); }, rileggere:function(){ return uiT("esp.segno.rileggere"); }, indivisibile:function(){ return uiT("esp.segno.indivisibile"); }}[s](); }
function esportaQuante(n){ return n===1 ? uiT("esp.riga1",{n:n}) : uiT("esp.righe",{n:n}); }
function esportaCtx(){
  return {ev:{titolo:state.titolo, luogo:state.luogo, evDate:state.evDate, evTime:state.evTime}, disegno:fogliDisegnoDati(new Date()), items:state.items||[],
    etichette:state.etichette, variante:typeof varianteCorrente==="function" ? varianteCorrente() : "",
    pianta:!!(state.venue && state.venue._dataUrl && !state.venue.hidden)};
}
function esportaCalcoloOra(){ return esportaCalcola(EX.preset, EX.sc, EX.ctx, {righe:EX.righe, parti:EX.parti, scaletta:EX.scaletta}); }
/* «Per chi» di serie: il luogo e il referente, solo se puliti */
function esportaPerSerie(preset, c){
  if(preset!=="teatro" && preset!=="service") return "";
  var M=c.M||{}, k=preset==="teatro" ? /^(referente|teatro)/i : /^service/i;
  var chi=(M.contatti||[]).filter(function(x){ return k.test(x.k); })[0];
  var nome=chi ? chi.v.split(" · ")[0] : "";
  if(nome && fogliGiudica(nome, nome)) nome="";
  var luogo=preset==="teatro" ? String(M.luogo||"").split(",")[0].trim() : "";
  if(luogo && fogliGiudica(luogo, luogo)) luogo="";
  return [luogo, nome].filter(Boolean).join(" · ");
}
function esportaConta(p){
  var r=p.righe.filter(function(x){ return !x.fisso; }), on=r.filter(function(x){ return x.on; }).length;
  if(p.id==="palco"){ var v=versioneNumero(); return v ? "v"+v : ""; }
  if(p.id==="scaletta" && EX.preset!=="fonico" && EX.preset!=="a3") return EX.scaletta==="fonico" ? uiT("esp.perFonicoBreve") : uiT("esp.completaBreve");
  if(p.id==="nomi" && EX.calc.nNomi) return EX.calc.nNomi===1 ? uiT("esp.persona1",{n:1}) : uiT("esp.persone",{n:EX.calc.nNomi});
  if(p.id==="contatti"){ var tel=r.filter(function(x){ return x.key==="contatto|telefoni"; })[0], n=r.length-(tel?1:0); return tel && !tel.on ? uiT("esp.senzaTel",{n:n}) : String(n); }
  if(!p.on) return esportaQuante(r.length);
  return on<r.length ? uiT("esp.righeDi",{n:on, t:r.length}) : esportaQuante(r.length);
}
/* LA CASELLA DI UNA SEZIONE (Simone, 2/1/2027): premuta prende tutte le righe, poi si toglie ciò che non si vuole mandare. «Da chiarire» e «da rileggere» comprese.
   Da sole non entrano mai le righe private: quelle si spuntano una per una. */
var ESPORTA_PRIVATE=/^(targa|telefono|compenso|privata|salute|codice|riservato|indivisibile)$/;
function esportaPrendibili(p){ return p.righe.filter(function(r){ return !r.fisso && !r.blocco && !ESPORTA_PRIVATE.test(r.segno||""); }); }
/* vuota = nessuna riga nel foglio; mista = qualcuna; piena = tutte quelle che la casella prende */
function esportaStatoParte(p){
  if(!p.on) return "vuota";
  var r=p.righe.filter(function(x){ return !x.fisso; });
  if(!r.length) return "piena";
  if(!r.some(function(x){ return x.on; })) return "vuota";
  return esportaPrendibili(p).every(function(x){ return x.on; }) ? "piena" : "mista";
}
/* le scelte dopo aver premuto la casella */
function esportaPremiParte(p, scelte){
  var parti=Object.assign({}, scelte.parti), righe=Object.assign({}, scelte.righe);
  if(esportaStatoParte(p)==="piena") parti[p.id]=false;
  else { parti[p.id]=true; esportaPrendibili(p).forEach(function(r){ righe[r.key]=true; }); }
  return {parti:parti, righe:righe};
}
function esportaAperta(p){ return EX.aperte[p.id]!==undefined ? EX.aperte[p.id] : (p.on && p.righe.some(function(r){ return !!r.segno; })); }
/* a schermo, con l'app in inglese, titoli e parole messe dall'app si leggono in inglese, come nelle finestre di prima.
   La chiave della riga e il PDF non cambiano: lì decide la lingua del documento. Il testo scritto dall'utente resta com'è. */
function esportaInglese(){ return typeof I18N!=="undefined" && I18N.lang==="en"; }
function esportaVoceAVista(t){
  if(!esportaInglese()) return String(t);
  if(t==="Persone sul palco") return uiT("foglio.personeSulPalco");
  if(t==="Persone") return uiT("foglio.persone");
  if(t==="Ascolti") return uiT("foglio.ascolti");
  return uTxt(_docEnTrad(String(t))||String(t));
}
function esportaRigaAVista(r){
  if(!esportaInglese()) return r.testo;
  var palco=/^palco\|/.test(r.key) ? /^([^:]+): ([\s\S]*)$/.exec(r.testo) : null;
  if(palco) return esportaVoceAVista(palco[1])+": "+esportaVoceAVista(palco[2]);
  return /^note\|/.test(r.key) ? r.testo.replace(/^Nota: /, function(){ return uiT("foglio.notaVoce")+": "; }) : r.testo;
}
function esportaPartiHtml(c){
  return c.parti.map(function(p){
    var ap=esportaAperta(p), bloccata=EX.preset==="a3" && p.id==="palco", stato=bloccata ? "piena" : esportaStatoParte(p);
    var h='<div class="esp-p'+(p.on?" on":"")+'"><label class="esp-pl"><input type="checkbox" data-esp="parte" data-k="'+p.id+'"'+(stato==="piena"?" checked":stato==="mista"?' data-mista="1"':"")+(bloccata?" disabled":"")+'><span>'+schedaEsc(esportaNomeParte(p.id))+'</span></label>'+
      '<button type="button" class="esp-apri" data-esp="apri" data-k="'+p.id+'" aria-expanded="'+(ap?"true":"false")+'"><span>'+schedaEsc(esportaConta(p))+'</span><i aria-hidden="true">'+(ap?"▾":"›")+'</i></button></div>';
    if(!ap) return h;
    h+='<div class="esp-sub">';
    if(p.id==="scaletta" && EX.preset!=="fonico" && EX.preset!=="a3" && EX.preset!=="me") h+=[["completa",uiT("esp.completa")],["fonico",uiT("esp.perFonico")]].map(function(m){
      return '<label class="esp-r"><input type="radio" name="espScal" data-esp="scal" data-k="'+m[0]+'"'+(EX.scaletta===m[0]?" checked":"")+'><span>'+schedaEsc(m[1])+'</span></label>'; }).join("");
    h+=p.righe.map(function(r){
      var segno=r.segno ? ' <em class="esp-segno">'+schedaEsc(esportaNomeSegno(r.segno))+'</em>' : '';
      if(r.fisso) return '<div class="esp-r esp-fissa"><span>'+schedaEsc(r.testo)+segno+'</span></div>';
      return '<label class="esp-r'+(r.blocco?" esp-blocco":"")+'"><input type="checkbox" data-esp="riga" data-k="'+schedaEsc(r.key)+'"'+(r.on?" checked":"")+(r.blocco?" disabled":"")+'><span>'+schedaEsc(esportaRigaAVista(r))+segno+
        (r.blocco ? '<small>'+schedaEsc(uiT("esp.correggi"))+'</small>' : '')+'</span></label>';
    }).join("");
    return h+'</div>';
  }).join("");
}
/* l'avviso giallo: che cosa di delicato c'è nel PDF */
function esportaGialla(c){
  if(!c.dentro.length) return "";
  var n={}, ordine=[]; c.dentro.forEach(function(r){ if(!n[r.segno]){ n[r.segno]=0; ordine.push(r.segno); } n[r.segno]++; });
  var cose=ordine.map(function(s){ return esportaNomeSegno(s)+(n[s]>1?" ×"+n[s]:""); }).join(", ");
  var daTe=c.dentro.every(function(r){ return EX.righe[r.key]===true; });
  return daTe ? uiT("esp.giallaDaTe",{cose:cose}) : uiT("esp.gialla",{cose:cose});
}
/* cartellina e fonico: l'anteprima si compone con le funzioni del PDF, sulla stessa scheda e le stesse opzioni */
function esportaAnteprimaScheda(preset, c){
  var sc=schSezioni(c.sc), info=schInfo(sc, c.opz.ev), h='';
  var blocco=function(t, righe){ return righe.length ? '<h5>'+schedaEsc(t)+'</h5>'+righe.map(function(x){ return '<p>'+schedaEsc(x)+'</p>'; }).join("") : ''; };
  var scaletta=schScaletta(sc), brani=scaletta.brani||scaletta.bis ? scaletta.righe.map(function(r){ return r.tipo==="riga" ? r.testo : [r.n, r.titolo, r.chi].filter(Boolean).join(" · "); }) : [];
  h+='<h4>'+schedaEsc(info.titolo||"Evento")+'</h4><p class="esp-sot">'+schedaEsc([info.data, info.giorno, info.luogoBreve||info.luogo].filter(Boolean).join(" · "))+'</p>';
  if(preset!=="a3") return h+blocco("Scaletta per il fonico", brani);
  h+='<div class="esp-dis">'+schedaEsc(uiT("cnd.pPalco"))+'</div>';
  h+=blocco("CONVOCAZIONI E ORARI", schOrariRetro(schConvocazioni(sc, c.opz.senzaLeggio)).map(function(r){ return r.c.join(" "); }));
  if(!c.opz.senzaCibo){
    var cibo=schCibo(sc);
    h+=blocco("CIBO DELL'ORCHESTRA", cibo.orchestra.filter(function(x){ return !(c.opz.senzaCiboDaChiarire && x==="da chiarire"); }));
    h+=blocco("PASTI DEI TECNICI", cibo.tecnici);
    h+=blocco("ALTRO SUI PASTI", schAltroRighe(cibo, cibo.altro.length));
  }
  h+=blocco("CONTATTI", schContatti(sc).map(function(v){ return (v.label ? v.label+": " : "")+v.testo; }));
  return h+blocco("Scaletta per il fonico", brani.length || c.opz.senzaScalettaDaChiarire ? brani : ["da chiarire"]);
}
function esportaAnteprimaHtml(c){
  var M=c.M, ev=EX.ctx.ev, h='';
  var blocco=function(t, righe){ return righe.length ? '<h5>'+schedaEsc(t)+'</h5>'+righe.map(function(x){ return '<p>'+x+'</p>'; }).join("") : ''; };
  var kv=function(x){ return (x.k ? '<b>'+schedaEsc(x.k)+':</b> ' : '')+schedaEsc(x.v); };
  if(M){
    var L=esportaInglese() ? fogliTitoliUi() : fogliTitoliDoc();
    if(EX.preset==="me") h+='<p class="esp-no">'+schedaEsc(L.nonDaMandare)+'</p>';
    h+='<h4>'+schedaEsc(M.titolo)+'</h4><p class="esp-sot">'+schedaEsc([M.data, M.ora, M.luogo, EX.per ? L.per+" "+EX.per : ""].filter(Boolean).join(" · "))+'</p>';
    if(c.disegno) h+='<div class="esp-dis">'+(EX.img ? '<img alt="" src="'+EX.img.data+'">' : schedaEsc(uiT("cnd.pPalco")))+'</div>';
    h+=blocco(L.orari, M.orari.map(function(r){ return '<b>'+schedaEsc(r.ora)+'</b> '+schedaEsc([r.cosa,r.chi,r.dove].filter(Boolean).join(" · ")); }));
    h+=blocco(L.logistica, M.logistica.map(kv));
    h+=blocco(L.chiporta, M.chiporta.map(kv));
    h+=blocco(L.contatti, (M.contatti||[]).map(kv));
    h+=blocco(L.pasti, M.pasti.map(function(x){ return schedaEsc(x); }));
    h+=blocco(L.sez.scaletta, (M.scaletta||[]).map(function(r){ return schedaEsc(r.tipo==="riga" ? r.testo : [r.n,r.titolo,r.chi].filter(Boolean).join(" · ")); }));
    M.materiali.forEach(function(z){ h+=blocco(esportaVoceAVista(z.t), z.righe.map(function(r){ return kv({k:esportaVoceAVista(r[0]), v:esportaVoceAVista(r[1])}); })
      .concat((z.mie||[]).map(function(r){ return kv({k:r[0], v:r[1]}); }))); });
    M.sezioni.forEach(function(z){ h+=blocco(L.sez[z.sez], z.righe.map(function(x){ return schedaEsc(x); })); });
  } else h+=esportaAnteprimaScheda(EX.preset, c);
  return h;
}
function esportaDisegna(){
  var ov=document.getElementById("espOv"); if(!ov||!EX) return;
  var att=document.activeElement, fk=att&&ov.contains(att)&&att.getAttribute ? [att.getAttribute("data-esp"), att.getAttribute("data-k")] : null;
  var sin=ov.querySelector(".esp-sin"), corpo=ov.querySelector(".esp-corpo"), su=[sin?sin.scrollTop:0, corpo?corpo.scrollTop:0];
  var c=EX.calc=esportaCalcoloOra();
  if(!EX.perUser) EX.per=esportaPerSerie(EX.preset, c);
  var gialla=esportaGialla(c), conPer=EX.preset==="teatro"||EX.preset==="service"||EX.preset==="musicisti";
  var chiede=(EX.preset==="teatro"||EX.preset==="service"||EX.preset==="musicisti") ? INVST.fogli===true : EX.preset==="fonico" && INVST.scaletta===true;
  var manda=esportaCondivide();
  ov.innerHTML='<div class="esp-pan" role="dialog" aria-modal="true" aria-labelledby="espTit">'+
    '<div class="esp-testa"><b id="espTit" tabindex="-1">'+schedaEsc(manda ? uiT("esp.titoloManda") : uiT("esp.titolo"))+'</b><button type="button" class="esp-chiudi" data-esp="chiudi">'+schedaEsc(uiT("esp.chiudi"))+'</button></div>'+
    '<div class="esp-corpo"><div class="esp-sin">'+
      '<div class="esp-pre" role="group" aria-label="'+schedaEsc(uiT("esp.quale"))+'">'+esportaPresetValidi().map(function(p){
        return '<button type="button" data-esp="preset" data-k="'+p+'" aria-pressed="'+(EX.preset===p?"true":"false")+'">'+schedaEsc(esportaNomePreset(p))+'</button>'; }).join("")+'</div>'+
      (conPer ? '<label class="esp-l" for="espPer">'+schedaEsc(uiT("esp.perChi"))+'</label><input id="espPer" class="esp-in" type="text" maxlength="80" data-esp="per" data-k="" value="'+schedaEsc(EX.per)+'">' : '')+
      (EX.nonLetta ? '<p class="esp-gialla" role="status">'+schedaEsc(uiT("foglio.soloPalco"))+'</p>' : '')+   /* senza rete il foglio esce col solo disegno: si dice prima di scaricarlo */
      (EX.preset==="me" ? '<p class="esp-nota">'+schedaEsc(uiT("foglio.avvisoMe"))+'</p>' : '')+
      '<div class="esp-l">'+schedaEsc(uiT("esp.dentro"))+'</div>'+esportaPartiHtml(c)+
      (c.lasciate ? '<p class="esp-nota">'+schedaEsc(c.lasciate===1 ? uiT("esp.lasciata1",{n:c.lasciate}) : uiT("esp.lasciate",{n:c.lasciate}))+'</p>' : '')+
      (gialla ? '<p class="esp-gialla" role="status">'+schedaEsc(gialla)+'</p>' : '')+
    '</div><div class="esp-ante" aria-label="'+schedaEsc(uiT("foglio.anteprima"))+'"><div class="esp-foglio"'+(EX.preset==="a3"||EX.preset==="fonico" ? ' lang="it"' : '')+'>'+esportaAnteprimaHtml(c)+'</div></div></div>'+
    '<div class="esp-piede"><span class="esp-poi'+(c.ferma||(EX.msg&&EX.msg.ko)?" ko":"")+'" role="status">'+schedaEsc(c.ferma ? uiT("esp.sulDisegno") : EX.msg ? EX.msg.testo : chiede ? (manda ? uiT("esp.poiManda") : uiT("esp.poi")) : "")+'</span>'+
      (manda ? '<button type="button" class="esp-solo" data-esp="solo"'+(EX.inCorso||c.ferma?" disabled":"")+'>'+schedaEsc(uiT("esp.solo"))+'</button>' : '')+
      '<button type="button" class="esp-scarica" data-esp="scarica"'+(EX.inCorso||c.ferma?" disabled":"")+'>'+schedaEsc(EX.inCorso ? uiT("esp.genero") : manda ? uiT("esp.manda") : uiT("esp.scarica"))+'</button></div></div>';
  Array.prototype.forEach.call(ov.querySelectorAll("input[data-mista]"), function(x){ x.indeterminate=true; });
  var s2=ov.querySelector(".esp-sin"), c2=ov.querySelector(".esp-corpo"); if(s2) s2.scrollTop=su[0]; if(c2) c2.scrollTop=su[1];
  if(fk && fk[0]){ var n=ov.querySelectorAll('[data-esp="'+fk[0]+'"]'); for(var i=0;i<n.length;i++){ if(n[i].getAttribute("data-k")===fk[1]){ try{ n[i].focus({preventScroll:true}); }catch(e){} break; } } }
  esportaImmagine(c);
}
/* le righe accese e ciò che sta scritto sul disegno: se cambia, il PDF non è più quello che hai guardato */
function esportaFirma(c, ctx){
  var scritte=esportaScritte(ctx.items, true).map(function(x){ return x.testo; });
  var nomi=(ctx.items||[]).map(function(it){ return it && it.persona ? String(it.persona) : ""; }).filter(Boolean);
  return JSON.stringify([c.righe.filter(function(r){ return r.on; }).map(function(r){ return [r.key, r.testo]; }), scritte, nomi, ctx.variante||""]);
}
function esportaCambiato(){ EX.inCorso=false; EX.imgChiave=""; EX.msg={ko:true, testo:uiT("esp.cambiato")}; esportaDisegna(); }
/* il disegno del palco ripulito, in immagine: si rifà solo quando cambiano le spunte che lo riguardano */
function esportaChiaveDisegno(d){ return d ? JSON.stringify([Object.keys(d.via).sort(), d.nomi, d.pianta]) : ""; }
function esportaDisegnoImmagine(d, latoPx, pulito){
  var fermo=pulito || esportaStatoPulito(state, d.via, d.nomi, d.pianta);   /* copia presa adesso: ciò che cambia durante l'attesa non entra */
  var pronto=function(){
    return new Promise(function(ok, ko){
      pngCostruisci({latoMaxPx:latoPx, nudo:true, stato:fermo}, function(r){
        try{ ok({data:r.c.toDataURL("image/png"), w:r.pxW, h:r.pxH}); }catch(e){ ko(e); }
      }, ko);
    });
  };
  if(piediMancanti(state.items).length) return piediEsportaAttendi(null, PIEDI_MSG_PNG).then(pronto);
  return pronto();
}
function esportaImmagine(c){
  var k=esportaChiaveDisegno(c.disegno), mio=EX;
  if(!k || mio.imgChiave===k) return;
  mio.imgChiave=k; mio.img=null;
  esportaDisegnoImmagine(c.disegno, 900).then(function(img){
    if(EX!==mio || mio.imgChiave!==k) return;
    mio.img=img; var box=document.querySelector("#espOv .esp-dis"); if(box) box.innerHTML='<img alt="" src="'+img.data+'">';
  }).catch(function(){ if(EX===mio) mio.imgChiave=""; });
}
/* il registro degli invii, per dire «il foglio è cambiato», ricalcola il foglio di serie: la copia si fa sullo stesso, con le righe spuntate segnate come rimesse.
   Ciò che si toglie o si aggiunge nella finestra non deve sembrare un cambiamento. */
function esportaFoglioPerRegistro(preset, sc, calc, ctx){
  var rimessi={}; calc.righe.forEach(function(r){ if(r.on) rimessi[r.key]=true; });
  return foglioModello(preset, sc, {ev:ctx.ev, disegno:ctx.disegno, rimessi:rimessi});
}
/* DAL TELEFONO IL FOGLIO SI CONDIVIDE (Simone, 2/1/2027): si apre subito il pannello del telefono (WhatsApp, Mail, Stampa, File). Sul computer si scarica. */
function esportaCondivide(){
  if(!pdfCondivisibile()) return false;
  try{ return navigator.canShare({files:[new File(["%PDF"], "a.pdf", {type:"application/pdf"})]}); }catch(_e){ return false; }
}
/* il PDF è fatto: si condivide o si scarica. fatto() registra l'uscita e si chiama solo se il foglio è uscito davvero;
   se la persona chiude il pannello la finestra resta com'era. «scaduto»: il telefono vuole un tocco nuovo, il file aspetta nel pulsante. */
function esportaEsci(mio, doc, nome, solo, fatto){
  var f=solo ? null : pdfFileDaMandare(doc, nome);
  var scarica=function(){ doc.save(nome); toastDownloaded(nome); fatto(); };
  if(!f){ scarica(); return Promise.resolve("scaricato"); }
  var manda=function(){
    return pdfManda(f).then(function(esito){
      if(esito==="condiviso"){ fatto(); return esito; }
      if(esito==="fallito"){ scarica(); return esito; }
      if(EX!==mio) return esito;
      mio.inCorso=false; mio.pronto=manda;
      mio.msg=esito==="scaduto" ? {testo:uiT("esp.pronto")} : null;
      esportaDisegna(); return esito;
    });
  };
  return manda();
}
function esportaScarica(solo){
  var mio=EX; if(!mio||mio.inCorso) return;
  /* il palco si rilegge adesso: se non è più quello che la finestra mostrava, non si scarica */
  var prima=esportaFirma(mio.calc, mio.ctx);
  mio.ctx=esportaCtx();
  var c=mio.calc=esportaCalcoloOra(), preset=mio.preset, d=new Date(), per=mio.per, firma=esportaFirma(c, mio.ctx);
  if(firma!==prima){ esportaCambiato(); return; }
  if(c.ferma){ esportaDisegna(); return; }
  /* il file già fatto e non ancora mandato: stesso contenuto, parte nel tocco senza rifarlo */
  if(mio.pronto && !solo){ var manda=mio.pronto; mio.pronto=null; mio.inCorso=true; manda().catch(function(){ if(EX===mio){ mio.inCorso=false; esportaDisegna(); } }); return; }
  mio.pronto=null;
  var disegnoFermo=c.disegno ? esportaStatoPulito(state, c.disegno.via, c.disegno.nomi, c.disegno.pianta) : null;
  mio.inCorso=true; mio.msg=null; esportaDisegna();
  var finito=function(avvisi){
    try{ if(typeof segnaPdfEsportato==="function") segnaPdfEsportato(); }catch(_e){}
    if(EX!==mio) return;
    mio.inCorso=false;
    if(avvisi && avvisi.length){ mio.msg={testo:"⚠ "+avvisi.join(" · ")}; esportaDisegna(); } else esportaChiudi();
  };
  var errore=function(e){
    if(EX!==mio) return;
    var m=String(e&&e.message||e||""); mio.inCorso=false; mio.msg={ko:true, testo:/^scheda_vuota/.test(m) ? uiT("esp.vuoto") : uiT("esporta.errore",{msg:m})}; esportaDisegna();
  };
  if(c.documento){
    schedaPdfCostruisci(c.documento, c.sc, c.opz).then(function(r){
      /* il fronte della cartellina si disegna in più passi: se intanto il palco è cambiato, il PDF si butta */
      if(EX!==mio) return;
      var ctxDopo=esportaCtx(), dopo=esportaCalcola(mio.preset, mio.sc, ctxDopo, {righe:mio.righe, parti:mio.parti, scaletta:mio.scaletta});
      if(esportaFirma(dopo, ctxDopo)!==firma){ mio.ctx=ctxDopo; esportaCambiato(); return; }
      return esportaEsci(mio, r.doc, r.nome, solo, function(){
      if(c.documento==="scaletta_fonico" && mio.id===(window.__cloud&&window.__cloud.currentId&&window.__cloud.currentId())) try{ inviiDopoScaletta({f:"foglio", righe:inviiScalettaDaMd(c.sc.scaletta)}); }catch(_e){}
      try{ track("export",{format:"pdf-scheda-"+c.documento}); }catch(_e){}
      finito(r.avvisi);
      });
    }).catch(errore);
    return;
  }
  var senzaVariante=preset!=="me";   /* il nome della variante è un testo libero senza casella: nel nome del file solo «per me» */
  var M=Object.assign({}, c.M, {per:preset==="me" ? "" : String(per||"").trim()});
  loadJsPDF().then(function(){ return c.disegno ? esportaDisegnoImmagine(c.disegno, 2400, disegnoFermo) : null; }).then(function(img){
    if(img) M.disegno=img;
    var doc=new window.jspdf.jsPDF({orientation:"portrait", unit:"mm", format:"a4", compress:true});
    docUtenteRaccogli();
    foglioDisegna(doc, M, {L:fogliTitoliDoc(), lingua:docLingua(), stato:statoDocEtichetta(), utente:function(x){ if(__docUtente) _docUtenteAdd(__docUtente, x); }});
    pdfCredit(doc,{ora:pdfPieOra(), destra:192});
    var nome=fogliNomeFile(preset, M.titolo, d, true, senzaVariante);
    try{ doc.setProperties({title:nome.replace(/\.pdf$/,"")}); }catch(e){}
    return esportaEsci(mio, doc, nomeConStato(nome), solo, function(){
    try{ inviiDopoFoglio(preset, esportaFoglioPerRegistro(preset, mio.sc, c, mio.ctx)); }catch(_e){}
    try{ track("export",{format:"pdf-foglio-"+preset}); }catch(_e){}
    finito(null);
    });
  }).catch(errore);
}
function esportaEventi(ov){
  ov.addEventListener("click", function(e){
    if(!EX) return;
    if(e.target===ov){ esportaChiudi(); return; }
    var b=e.target.closest ? e.target.closest("button[data-esp]") : null; if(!b) return;
    var a=b.getAttribute("data-esp"), k=b.getAttribute("data-k");
    if(a==="chiudi") esportaChiudi();
    else if(a==="preset"){ if(EX.preset!==k){ EX.preset=k; EX.righe={}; EX.parti={}; EX.aperte={}; EX.perUser=false; EX.msg=null; EX.pronto=null; EX.scaletta=k==="fonico"?"fonico":"completa"; } esportaDisegna(); }
    else if(a==="apri"){ var p=EX.calc.parti.filter(function(x){ return x.id===k; })[0]; if(p){ EX.aperte[k]=!esportaAperta(p); esportaDisegna(); } }
    else if(a==="scarica") esportaScarica();
    else if(a==="solo") esportaScarica(true);
  });
  ov.addEventListener("change", function(e){
    if(!EX||!e.target||!e.target.getAttribute) return;
    if(EX.inCorso){ esportaDisegna(); return; }   /* mentre genera non si cambia: la casella torna com'era */
    var a=e.target.getAttribute("data-esp"), k=e.target.getAttribute("data-k");
    if(a==="parte"){
      var p=EX.calc.parti.filter(function(x){ return x.id===k; })[0]; if(!p) return;
      var dopo=esportaPremiParte(p, EX); EX.parti=dopo.parti; EX.righe=dopo.righe;
      if(!esportaPrendibili(p).length) EX.aperte[k]=true;   /* solo righe private: si apre, e si legge perché */
    }
    else if(a==="riga") EX.righe[k]=!!e.target.checked;
    else if(a==="scal") EX.scaletta=k;
    else return;
    EX.msg=null; EX.pronto=null; esportaDisegna();   /* cambiata una spunta, il file fatto prima non vale più */
  });
  ov.addEventListener("input", function(e){
    if(!EX||!e.target||e.target.getAttribute("data-esp")!=="per") return;
    EX.per=String(e.target.value||""); EX.perUser=true; EX.pronto=null;
    var f=ov.querySelector(".esp-foglio"); if(f) f.innerHTML=esportaAnteprimaHtml(EX.calc);
  });
  /* Esc chiude solo questa finestra, non la Produzione sotto; il Tab resta dentro */
  document.addEventListener("keydown", function(e){
    if(!EX||ov.hidden) return;
    if(e.key==="Escape"){ e.preventDefault(); e.stopPropagation(); esportaChiudi(); return; }
    if(e.key!=="Tab") return;
    var f=Array.prototype.filter.call(ov.querySelectorAll("button,input"), function(x){ return !x.disabled && x.getClientRects().length; });
    if(!f.length) return;
    var i=f.indexOf(document.activeElement);
    if(e.shiftKey && i<=0){ e.preventDefault(); f[f.length-1].focus(); }
    else if(!e.shiftKey && (i<0 || i===f.length-1)){ e.preventDefault(); f[0].focus(); }
  }, true);
}
function esportaApri(preset){
  if(!produzioneUnicaAttiva() || !SC || SC.carico) return false;
  var p=esportaPresetValidi().indexOf(preset)>=0 ? preset : "teatro";
  EX={id:SC.id, preset:p, sc:fogliSchedaMappa(SC), nonLetta:!SC.letta && !!(SC.msg && SC.msg.tipo==="err"), ctx:esportaCtx(), righe:{}, parti:{}, aperte:{}, per:"", perUser:false, scaletta:p==="fonico"?"fonico":"completa", inCorso:false, msg:null, ritorno:document.activeElement, img:null, imgChiave:""};
  var ov=document.getElementById("espOv");
  if(!ov){ ov=document.createElement("div"); ov.id="espOv"; document.body.appendChild(ov); esportaEventi(ov); }
  ov.hidden=false;
  esportaDisegna();
  try{ document.getElementById("espTit").focus(); }catch(e){}
  return true;
}
function esportaChiudi(){
  var ov=document.getElementById("espOv"); if(ov){ ov.hidden=true; ov.innerHTML=""; }
  var r=EX&&EX.ritorno; EX=null;
  try{ if(r&&r.focus&&r.isConnected!==false) r.focus(); }catch(e){}
}
/* il tasto «Esporta» in alto: dentro la Produzione apre questa finestra, fuori resta com'è */
function esportaDaBarra(){
  if(!produzioneUnicaAttiva() || !SC || !SC.aperto || SC.nascosta || SC.carico || SC.vista!=="lista" || SC.ed) return false;
  return esportaApri("teatro");
}
