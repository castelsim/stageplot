/* FOGLI PER GLI ALTRI (PDP 3b, 26/12/2026): dalla scheda e dal palco i fogli per il teatro, il service, i musicisti e «per me».
   Riservatezza: in un foglio per altri entra SOLO ciò che sta in un elenco chiuso (le sezioni e le etichette qui sotto) ed è «chiaro»; il resto resta fuori e si conta.
   Il telefono è al massimo UNO, scelto ogni volta. Nessun DOM e nessuna rete: scheda, disegno e jsPDF arrivano dagli argomenti.
   Usa schedaCelle / schedaEsc / dataIsoValida (template), schPulisci / schFont / schBlocco / schTab / schIntestazione (scheda-pdf.js), pianoVoci / pianoGiornata / pianoStato / pianoPiega / pianoData (scheda-piano.js). */

var FOGLI_TIPI=["teatro","service","musicisti","me"];
/* le etichette di Logistica ammesse, foglio per foglio (senza accenti, minuscole, dall'inizio). Ciò che non è qui resta fuori. */
var FOGLI_LOGISTICA={
  teatro:"scarico|carico|unloading|load[ -]?(?:in|out)|camerin[oi]|dressing rooms?|sedie?|chairs?|leggii?|music stands?|pedan[ae]|risers?|prese|corrente|alimentazione|power|sedie e leggii|chairs and music stands|impianto e fonico|pa and sound engineer|ztl e targhe|restricted traffic zone",
  service:"scarico|carico|unloading|load[ -]?(?:in|out)|corrente|prese|alimentazione|power|ascolti|spie|monitors?|in-?ears?|wedges?|squadra|tecnici|facchini|crew|sedie?|chairs?|leggii?|music stands?|pedan[ae]|risers?|backline|microfoni|microphones?|strumenti|instruments|luci|lights|audio|impianto|pa|sedie e leggii|chairs and music stands|impianto e fonico|pa and sound engineer|ztl e targhe|restricted traffic zone",
  musicisti:"parcheggio|parking|ztl|ingresso|entrata|entrance|artists?'? entrance|stage door|abito|abbigliamento|dress(?: code)?|ztl e targhe|restricted traffic zone"
};
/* della Logistica del service, ciò che va sotto «Chi porta cosa» */
var FOGLI_MATERIALE=/^(sedie?|chairs?|leggii?|music stands?|pedan[ae]|risers?|ascolti|spie|monitors?|in-?ears?|wedges?|backline|microfoni|microphones?|strumenti|instruments|luci|lights|audio|impianto|pa)\b/;

/* ---------- il filtro (rovesciato il 26/12 dopo la rilettura della PR #531) ----------
   Un elenco di parole vietate non basta mai. Ora esce da sola SOLO la voce riconosciuta sicura per intero (orari, date, misure, corrente,
   quantità col loro oggetto, indirizzi, parole senza cifre); le forme riservate restano fuori e non si rimettono; tutto il resto è
   «da rileggere»: fuori di serie, rimesso a mano voce per voce. */
/* cifre e lettere a larghezza piena diventano normali; i caratteri invisibili e le faccine (nel PDF diventerebbero «?») spariscono */
function fogliNorm(t){
  return String(t==null?"":t).replace(/[\uff01-\uff5e]/g,function(c){ return String.fromCharCode(c.charCodeAt(0)-65248); }).replace(/[\u00a0\u2007\u202f\u3000]/g," ")
    .replace(/[\u00ad\u200b-\u200f\u2060-\u2064\ufeff]/g,"").replace(/[\ud800-\udbff][\udc00-\udfff]|[\u2600-\u27bf\ufe0f]/g,"");
}
/* trattini lunghi e punto medio fra due cifre contano come trattino */
function fogliTratti(t){ return String(t).replace(/[\u2010-\u2015\u2212]/g,"-").replace(/(\d)\s?\u00b7\s?(?=\d)/g,"$1-"); }
/* via, piazza, corso… col nome e il civico staccato: un indirizzo, non un codice. «Porta Venezia 100» no: somiglia a «Porta Artisti 482», si rilegge. */
var FOGLI_VIE=[
  /\b(?:[Vv]ia|[Vv]iale|[Pp]iazza|[Pp]iazzale|[Cc]orso|[Ll]argo|[Vv]icolo|[Ss]trada|[Cc]ontr(?:à|ada)|[Bb]orgo|[Cc]alle|[Rr]iva)\s+(?:(?:del|della|dei|degli|delle|dello|di|de|d['’]|San|Santa|S\.)\s*)*(?:[A-ZÀ-Ý][A-Za-zÀ-ÿ'’.]*|\d{1,2}°?(?=\s+[A-ZÀ-Ý]))(?:\s+(?:(?:del|della|dei|degli|delle|di|e|d['’])\s*)?[A-ZÀ-Ý][A-Za-zÀ-ÿ'’.]*){0,4}(?:\s*,\s*|\s+)(?:n\.?\s*)?\d{1,4}(?:\/[A-Za-z0-9]{1,3}|[A-Za-z])?(?![A-Za-z0-9])/g,
  /\b\d{1,4}\s+(?:[A-Z][a-z]+\s+){1,4}(?:Street|Road|Avenue|Square|Lane|St\.|Rd\.)/g
];
function fogliSenzaVie(t){ return FOGLI_VIE.reduce(function(s,re){ return s.replace(re," § "); }, String(t)); }
/* via orari, date e stagioni scritti come parole intere (e le file di misure o canali): quello che resta si conta come cifre di un telefono */
function fogliSenzaOrari(t){
  var tempo="(?:h)?(?:[01]?\\d|2[0-4])[:.h][0-5]\\d", data="(?:(?:0?[1-9]|[12]\\d|3[01])[\\/.\\-](?:0?[1-9]|1[0-2])(?:[\\/.\\-](?:20)?\\d\\d)?|\\d{4}-\\d{2}-\\d{2}|(?:19|20)\\d\\d[\\/\\-](?:19|20)?\\d\\d)";
  var uno="(?:"+tempo+"|"+data+")", intero=new RegExp("^\\(?"+uno+"(?:[-\\/]"+uno+")*[)\\],.;:]?$","i");
  return String(t).replace(/\b(altezz[ae]|alzat[ae]|heights?)\b(\s*[:=]?\s*(1\d\d|\d{1,2})(?!\d)\s*[,;\/\-]?){2,}/gi," | ").replace(/\b(canali|channels?)\b(\s*[:=]?\s*\d{1,2}(?!\d)\s*[,;\/\-]?){2,}/gi," | ")
    .replace(/\b\d{4}\s?-\s?\d{4}\s?K\b/g," | ").replace(/\b\d{1,2}[.,]\d{4,}\s*,\s*\d{1,3}[.,]\d{4,}\b/g," | ")   /* kelvin e coordinate */
    .split(/\s+/).map(function(p){ return intero.test(p) ? "|" : p; }).join(" ");
}
/* numeri scritti a parole, dal due in su («uno» è anche un articolo) */
var FOGLI_UNITA="(?:uno|due|tre|quattro|cinque|sei|sette|otto|nove)";
var FOGLI_DECINE="(?:(?:venti|trenta|quaranta|cinquanta|sessanta|settanta|ottanta|novanta)(?:due|tre|quattro|cinque|sei|sette|nove)?|(?:vent|trent|quarant|cinquant|sessant|settant|ottant|novant)(?:uno|otto))";
var FOGLI_GRANDI="(?:dieci|undici|dodici|tredici|quattordici|quindici|sedici|diciassette|diciotto|diciannove|"+FOGLI_DECINE+"|(?:due|tre|quattro|cinque|sei|sette|otto|nove)?cento[a-z]*|mille|(?:due|tre|quattro|cinque|sei|sette|otto|nove)mila[a-z]*)";
function fogliHaNumero(t){ return /\d/.test(t) || new RegExp("\\b(?:due|tre|quattro|cinque|sei|sette|otto|nove|"+FOGLI_GRANDI+")\\b","i").test(t); }
/* «Via Roma 12, 31033 Castelfinto»: civico e CAP non sono le cifre di un telefono */
function fogliSenzaCap(t){ return fogliSenzaVie(t).replace(/§\s*[,\-]?\s*\d{5}(?=\s+[A-ZÀ-Ý])/g," § "); }
function fogliHaTelefono(t){
  if(/(^|\D)\d{3}\s?[x×]\s?\d{3}\s?[x×]\s?\d{3,4}(?!\d)/i.test(t)) return true;   /* «347x111x2233» non è una misura */
  return (fogliSenzaOrari(fogliSenzaCap(fogliTratti(t))).match(/\+?\(?\d(?:[\d .,\-\/()]*\d)?/g)||[]).some(function(x){ return x.replace(/\D/g,"").length>=7; });
}
/* codici di accesso (porta, cancello, allarme, Wi-Fi, password) e codice fiscale: chi ha il foglio non deve poter entrare né identificare qualcuno */
function fogliCodice(t){
  t=fogliNorm(t);
  return /\b(parola d['’]ordine|credenziali|login|passwort|passwords|kennwort)\b/i.test(t) || /\bchiave\s+(sotto|dietro|nel|nella|dentro|in)\b/i.test(t)
    || /\b(codic[ei](?! abbigliamento)|password|passwd|pwd|psw|pw|passcode|passphrase|tastierino|keypad|combinazione|chiave (di )?rete|network key|key ?box|cassetta (delle )?chiavi)\b/i.test(t)
    || /\bwi[\s\-]?fi\b(?=.*(\d|[:=]|pass|chiave|rete|network))/i.test(t)
    || /\bcodes?\b/i.test(t.replace(/\b(dress|zip|post) codes?\b/gi," "))   /* niente lookbehind: app.js resta ES2017 */
    || /\bcod\b\.?\s*\d|\bpass\s*:\s*\S*\d|\b(citofono|badge)\b\s*[:=]?\s*\d{2,}/i.test(t)
    || /\bpin\b\s*[:=]\s*\d|\bpin\s+\d{3,}(?!\d|\s?(m|cm|mm)\b)/i.test(t)
    || /\b(porta|portone|cancell[oi]|cancelletto|allarme|antifurto|serratura|lucchetto|sbarra|gate|alarm|door|lock)\b\s*[:=\-]?\s*\d{4,8}(?!\d|[.,:]\d|\s?[x×]\s?\d|\s?(cm|mm|m|metri|kg|x|×)\b)/i.test(t)
    || /\d{2,}\s?#|#\s?\d{3,}/.test(t)
    || /\b[A-Z]{3} ?[A-Z]{3} ?[\dLMNPQRSTUV]{2}[A-EHLMPRST][\dLMNPQRSTUV]{2} ?[A-Z][\dLMNPQRSTUV]{3}[A-Z]\b/i.test(t) || /\bc\.f\.|\bcf\s*:|\b(tax|fiscal) code\b/i.test(t);
}
function fogliTarga(t){
  var re=/\b([A-Za-z]{2})[\s.\-\/]?\d{3}[\s.\-\/]?([A-Za-z]{2})\b/g, m, parola=/^(da|di|al|in|le|il|la|lo|un|ed|se|si|no|ha|ho|su|tra|cm|mm|kg|mq|kw|km|pm|am|th|st|nd|rd|da|ai|ad|of|to|at|on)$/;
  while((m=re.exec(t))){ if(!parola.test(m[1]) && !parola.test(m[2])) return true; }
  return /\b(targa|targhe|targat[aoie]|number plate|licen[cs]e plate)\b/i.test(t);
}
/* opz.titolo: «Il prezzo del successo» è un titolo; in un titolo contano solo i soldi con una cifra */
function fogliSoldi(t, opz){
  /* «1.5k», «2.5 mila», «1.30k» sembrano una data o un orario: si guardano prima di togliere date e orari */
  if(/\d[.,]\d{1,3}\s?(k|mila|mille|milion[ei])(?![A-Za-zÀ-ÿ])/i.test(t)) return true;
  var s=fogliSenzaOrari(fogliSenzaCap(t).replace(/\ba pagamento\b/gi," ")), numero=fogliHaNumero(s);
  if(opz && opz.titolo && !/\d/.test(s)) return /[€$£]/.test(s);
  return /[€$£]|\d\s*euro?\b|\beur\s?\d/i.test(s)
    || /\b(euro|eur|chf|usd|gbp|pounds?|compens\w*|cachet|fattur\w*|rimbors\w*|bonific\w*|iban|preventiv\w*|fees?|invoice|acconto|caparra|deposit|contanti|cash|paypal|satispay|gettone|ingaggio|onorario|parcella|tariff[ae]|mancia|soldi|denaro|pagare|pagat[oaie]|pagher\w*|pagament\w*|paid|payment)\b/i.test(s)
    || (numero && /\b(paga|paghiamo|pagano|saldo|prezzo|prezzi|price|budget|salary|salari\w*|noleggio)\b/i.test(s))
    || (numero && /\b(a testa|l['’]un[oa]|cadaun[oa]|ciascun[oa])(?![a-zà-ÿ])|\bcad\./i.test(s))
    || /\b(il costo|costi|costano)\b|\b(costo|costa)\b\s*:?\s*\d/i.test(s)
    || /\b(in|a)\s+nero\b\s*,?\s*\d|\d\s*,?\s*\b(in|a)\s+nero\b|\d\s*(netti|lordi)\b|\banticipo\s*:?\s*\d/i.test(s)
    || new RegExp("\\b"+FOGLI_GRANDI+"\\s*(netti|lordi)\\b","i").test(s)
    || /\d{1,3}(\.\d{3})+,\d{2}\b|\b\d{2,},00\b/.test(s);
}
function fogliPrivata(t){ return /\b(nota privata|private note|solo per (me|te|noi)|solo interno|non dir(e|lo|gli|le)|non lo dit\w*|resti (fra|tra) noi|tra di noi|non divulgare|confidenziale|confidential|uso interno|non mandare|do not share|off the record)\b/i.test(t); }
/* diete e salute: anche il PDF «Convocazioni e orari» (scheda-pdf.js) non le scrive in «Altro sui pasti» */
function fogliSalute(t){
  return /\b(allergi\w*|allergy|celiac\w*|intolleran\w*|diabet\w*|coeliac|vegan\w*|vegetari\w*|glutin\w*|gluten|lattosio|lactose|halal|kosher|kasher|dieta|incinta|gravidanza|pregnan\w*|gluten ?frei|lakto\w*frei|dairy[\s\-]free|nut[\s\-]free|no nuts|pescatari\w*|epiless\w*|epilep\w*)\b/i.test(t)
    || /\b(senza|niente|no|non mangia|non beve)\s+(carne|pesce|latticini|latte|uova|maiale|formaggi[oa]?|alcol\w*|alcool)\b/i.test(t);
}
function fogliRiservato(t, opz){
  t=fogliNorm(t);
  var secondo=/\b[Ss]econdo\s+([A-ZÀ-Ý][a-zà-ÿ]+)/.exec(t);
  return fogliHaTelefono(t)
    || fogliCodice(t)
    || /\S@\S+\.\w{2,}|\S\s?(@|\(at\)|\[at\])\s?\S+\.[a-z]{2,}|\S@[a-z]{3,}|chiocciola|\S\s+at\s+\S+\s+dot\s+[a-z]{2,}/i.test(t)   /* indirizzi di posta */
    || /•|\*{2,}\d|\d\*{2,}|\bxxx+\d*/i.test(t)                                           /* numeri oscurati */
    || fogliTarga(t)
    || fogliSoldi(t, opz)
    || fogliPrivata(t)
    || fogliSalute(t)
    || /\b(whats\s?app|telefonata|al telefono|per telefono|nota vocale|messaggio vocale|sms|dice|dicono|ha (detto|scritto|confermato)|hanno (detto|confermato)|detto da|riferisce|mi ha|confermat[oaie] da|confirmed by|said|told (me|us)|says|according to|via mail|per mail|via e-?mail|mail di)\b|\bfont[ei]\s*:/i.test(t)
    || /\bWA\b/.test(t) || /\b[A-ZÀ-Ý][a-zà-ÿ]+\s+(conferma|scrive)\b/.test(t)
    || !!(secondo && !/^(piano|ingresso|palco|tempo|camerino|turno|atto|livello|spettacolo|blocco|gruppo|teatro)$/i.test(secondo[1]));
}
/* nei pasti «senza noci per Luca» dice di una persona anche senza una parola di salute (quelle sono riservate) */
/* Chi paga un pasto non riguarda chi mangia: si toglie SOLO il pezzo che scrive il campo «Paga» («…, paga l'organizzatore» prima di «;», di « — » o a fine riga). Con cifre, virgole o
   «solo per i tecnici» non è quel pezzo: la riga resta com'è scritta. Se non si sa chi paga resta il dubbio, senza nomi. `pdf`: lì la riga si stampa comunque, quindi il nome
   si toglie anche se c'è «in contanti»; nei fogli per gli altri quella parola tiene fuori la riga, come sempre. */
function fogliSenzaPaga(riga, pdf){
  var r=String(riga); if(!/^\s*(?:[-*•]\s+)?[^:]{2,60}:/.test(r)) return r;
  var n=r.replace(/([:,])\s+paga\s+([^\d,;:|·?()\n]*?[^\d,;:|·?()\n—–\s])(?=\s*(?:;|$|\s[—–]\s*(?:da [a-z]+(?:are|ere|ire)\b|tbc\b|tba\b|font[ei]\b|WA\b|whatsapp\b|e-?mail\b|mail\b|telefonata\b|chiamata\b|vocale\b)))/gi, function(tutto, segno, chi){
    if(/\b(solo|soli|sole|only)\b|\b(per|for)\s+(the\s+|il\s+|la\s+|i\s+|gli\s+|le\s+|tutt[ie]\s+)*(tecnic|orchestr|cor[oi]\b|musici(st|an)|band|crew|cast|artist|cantant|all\b|tutt)|\b(spostat|annullat|rinviat|sospes|cancellat|cancelled|moved)/i.test(chi) || (!pdf && fogliSoldi(chi))) return tutto;
    return (segno===":" ? ":" : "")+((fogliIncerto(chi) || /\b(credo|penso|forse|probabil\w*|maybe|probably|perhaps|da sentire|non (e |è )?confermat\w*)/i.test(chi)) ? (segno===":" ? "" : ",")+" da chiarire" : "");
  });
  if(n===r) return r;
  return n.replace(/^([^:]{2,60}:)\s*;\s*/, "$1 ").replace(/^([^:]{2,60}:)\s*$/, "$1 da chiarire");
}
/* nel resto c'è un numero che non è l'ora in testa né «42 persone»: accanto a «paga» poteva essere un importo */
function fogliNumeroVago(riga){
  var x=String(riga).replace(/^[^:]{2,60}:\s*/,"").replace(/^\d{1,2}:\d{2}(\s*[-–]\s*\d{1,2}:\d{2})?(?=\s*([,;]|$))/,"").replace(/\b\d{1,3} (persone|persona|pasti|coperti)\b/g,"");
  return /\d/.test(x) || /\b(una?|uno|due|tre|quattro|cinque|sei|sette|otto|nove|dieci|undici|dodici|tredici|quattordici|quindici|sedici|diciassette|diciotto|diciannove|(vent|trent|quarant|cinquant|sessant|settant|ottant|novant)[a-z]+|[a-z]*cent(o|i)[a-z]*|mille|[a-z]*mila|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|[a-z]+teen|(twen|thir|for|fif|six|seven|eigh|nine)ty|hundred|thousand)\b/i.test(x);
}
function fogliPastoDubbio(t){ return /\b(senza|niente|no|non|in bianco|speciale|special|without)(?![a-zà-ÿ])/i.test(t); }
/* parole che da sole non bastano a dire «riservato», ma fanno rileggere */
function fogliSpia(t){
  var cifra="(zero|uno|due|tre|quattro|cinque|sei|sette|otto|nove)";   /* un codice scritto a parole */
  return new RegExp("\\b"+cifra+"(\\W+"+cifra+"){2,}\\b","i").test(t)
    || /\b(riservat\w*|conferm\w*|chiav[ei]|annullat\w*|spostat\w*|rinviat\w*|sospes\w*|cancellat\w*|wi[\s\-]?fi|rete|chiam\w*|telefon\w*|e?-?mail|litig\w*)\b/i.test(t)
    || /\b(paga|paghiamo|pagano|saldo|prezzo|prezzi|price|budget|salary|salari\w*|gratis|gratuit\w*|unpaid|latticini|a testa|l['’]un[oa]|cadaun[oa])(?![a-zà-ÿ])/i.test(t.replace(/\ba pagamento\b/gi," "))
    || /\bsecondo\s+(?!piano\b|ingresso\b|palco\b|tempo\b|camerino\b|turno\b|atto\b|livello\b|spettacolo\b|blocco\b|gruppo\b|teatro\b|il\b|la\b|le\b|lo\b)[a-zà-ÿ]{3,}/i.test(t)
    /* un dubbio non si stampa come un fatto */
    || /\b(credo|penso|probabil[a-zà-ÿ]*|probably|perhaps|not sure|i think|da sentire|chied(ere|i) a|se possibile|dovrebbe(ro)?)(?![a-zà-ÿ])/i.test(t)
    || (/\b(cena|pranzo|pasto|pasti|colazione|buffet|catering|men[uù]|dinner|lunch|meals?)(?![a-zà-ÿ])/i.test(t) && fogliPastoDubbio(t))
    || new RegExp("\\b"+FOGLI_GRANDI+"\\s+(al|allo|per il|per lo)\\s+service\\b|\\bservice\\s*:?\\s*"+FOGLI_GRANDI+"\\b|\\b"+FOGLI_GRANDI+"\\s+(per|a|al)\\s+musicista\\b","i").test(t);
}
/* Porta, cancello, lucchetto, allarme: qui un numero è sospetto. Passano solo le misure con l'unità, un orario introdotto da «alle/dalle»,
   un intervallo di orari, l'indirizzo e «Porta 3». «li porta il teatro» non è una porta. */
function fogliPortaDubbia(t){
  var s=fogliTratti(t).replace(/\b(li|le|lo|la|ci|si|che|chi|non|mi|ti|vi|ne)\s+porta(no)?\b/gi," ").replace(/\bporta(no)?\s+(il|lo|la|i|gli|le|un|una|tutto|via|cosa)\b/gi," ");
  if(!/\b(porta|portone|cancell[oi]|cancelletto|lucchetto|allarme|antifurto|serratura|sbarra|gate|alarm|door|lock)\b/i.test(s)) return false;
  if(/\b(porta|portone|cancello|allarme|sbarra|gate|door)\s+ore\s+\d{4}\b/i.test(s)) return true;
  var h="(?:[01]?\\d|2[0-4])", ora=h+"[:.h][0-5]\\d";
  s=fogliSenzaCap(s)
    .replace(new RegExp("\\b\\d{1,3}\\s?(?:x\\s)?\\s*(?:"+FOGLI_OGGETTI+")(?![A-Za-zÀ-ÿ])","gi")," § ")
    .replace(new RegExp("\\b(?:alle|dalle|fino alle|entro le|from|until|at|ore)\\s+(?:"+ora+"|(?:[01]\\d|2[0-3])[0-5]\\d|"+h+")(?![\\d])","gi")," § ")
    .replace(new RegExp("\\b"+ora+"\\s?-\\s?"+ora+"(?!\\d)","g")," § ")
    .replace(/\b\d{1,4}(?:[.,]\d{1,2})?\s?[×x]\s?\d{1,4}(?:[.,]\d{1,2})?(?:\s?(?:cm|mm|m)\b)?/gi," § ")
    .replace(/\b\d{1,4}(?:[.,]\d{1,2})?\s?(?:cm|mm|m|metri|meters?|kg|V|A|kW)(?![A-Za-zÀ-ÿ0-9])/g," § ")
    .replace(/\b(porta|ingresso|gate|door|varco)\s+(?:n\.?\s*)?[1-9](?![\d.,:#\s]*\d|#)/gi," § ");
  return /\d/.test(s) || new RegExp("\\b"+FOGLI_GRANDI+"\\b","i").test(s);
}
var FOGLI_OGGETTI="tecnic[io]|facchin[io]|person[ae]|camerin[oi]|sedi[ae]|poltron[ae]|sgabell[oi]|leggi[oi]|pedan[ae]|gradin[oi]|scalett[ae]|alzat[ae]|ramp[ae]|minut[oi]|ore|giorn[oi]|posti auto|posti|past[oi]|musicist[ie]|corist[ie]|cantant[ie]|artist[ie]|vocalist|microfon[oi]|mic|spie|spia|monitor|wedge|cuffie|tavol[oi]|tavolin[oi]|auto|furgon[ei]|camion|parcheggi|pres[ae]|ciabatt[ae]|cav[oi]|ast[ae]|luci|luce|far[oi]|proiettor[ei]|bagn[oi]|specchi[o]?|appendiabiti|bottigli[ae]|modul[oi]|livell[oi]|element[oi]|technicians?|stagehands?|crew|people|persons?|dressing rooms?|chairs?|stools?|music stands?|stands?|risers?|steps?|minutes?|hours?|days?|seats?|meals?|musicians?|singers?|players?|microphones?|mics?|monitors?|wedges?|tables?|rooms?|vans?|trucks?|cars?|outlets?|sockets?|lights?";
var _fogliRe=null;
function fogliSicureRe(){
  var h="(?:[01]?\\d|2[0-4])", mesi="gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre|january|february|march|april|may|june|july|august|september|october|november|december";
  var nb="(?![A-Za-zÀ-ÿ0-9²])";   /* l'unità finisce lì */
  return _fogliRe || (_fogliRe=[
    /* orari */
    new RegExp("(?:\\b(?:h|ore|alle|dalle|entro le|fino alle|from|until|at)\\s*|\\b)"+h+"[:.h][0-5]\\d(?!\\d|[.:]\\d)","gi"),
    new RegExp("\\b(?:h|ore|alle|dalle|fino alle|entro le)\\s*"+h+"(?:\\s?-\\s?"+h+")?(?![\\d.,:])","gi"),
    /\b(?:ore|alle|dalle)\s+(?:[01]\d|2[0-3])[0-5]\d(?!\d)/gi, /\b\d{1,2}(?:[.:]\d\d)?\s?(?:am|pm)\b/gi,
    /* date e stagioni */
    /\b(?:0?[1-9]|[12]\d|3[01])[\/.\-](?:0?[1-9]|1[0-2])(?:[\/.\-](?:20)?\d\d)?(?![\d\/])/g, /\b\d{4}-\d{2}-\d{2}\b/g, /\b(?:19|20)\d\d\s?[\/\-]\s?(?:19|20)?\d\d\b/g,
    new RegExp("\\b\\d{1,2}°?\\s+(?:"+mesi+")(?:\\s+20\\d\\d)?","gi"), new RegExp("\\b(?:"+mesi+")\\s+\\d{1,2}(?:,?\\s+20\\d\\d)?(?![\\d])","gi"),
    /* file di altezze o canali, coordinate */
    /\b(?:altezz[ae]|alzat[ae]|heights?)\b\s*[:=]?\s*(?:1\d\d|\d{1,2})(?!\d)(?:\s*[,;\/\-]?\s*(?:1\d\d|\d{1,2})(?!\d))*(?:\s?(?:cm|mm|m)\b)?/gi,
    /\b(?:canali|channels?)\b\s*[:=]?\s*\d{1,2}(?!\d)(?:\s*[,;\/\-]?\s*\d{1,2}(?!\d))*/gi,
    /\b\d{1,2}[.,]\d{4,}\s*,\s*\d{1,3}[.,]\d{4,}\b/g,
    /* misure */
    /\b\d{1,4}(?:[.,]\d{1,2})?\s?[×x]\s?\d{1,4}(?:[.,]\d{1,2})?(?:\s?[×x]\s?\d{1,4}(?:[.,]\d{1,2})?)?(?:\s?(?:cm|mm|m)\b)?/gi,
    new RegExp("\\b\\d{1,3}(?:[.,]\\d{1,2})?\\s?(?:m|metri|meters?|km|mq|m²)"+nb,"g"), /\b\d{1,4}(?:[.,]\d)?\s?cm\b/gi, /\b\d{1,5}\s?mm\b/gi, /\b\d{1,4}\s?(?:kg|t)\b/gi, /\b\d{1,3}\s?(?:°c|%)/gi, /\bh\s?\d{1,3}(?!\d)/gi,
    /\b(?:largh?[a-zà]*|lungh?[a-zà]*|altezza|alt[oaie]|profond[a-zà]*|width|height|wide|high|long)\s*:?\s*\d{1,4}(?![\d.,#])/gi,
    /* corrente */
    new RegExp("\\b(?:\\d{1,2}\\s?[×x]\\s?)?(?:12|24|48|110|115|120|220|230|240|380|400)\\s?V"+nb,"g"), new RegExp("\\b(?:6|10|16|20|25|32|40|50|63|80|100|125|160|200|250|400)\\s?A"+nb,"g"),
    /\b\d{1,3}(?:[.,]\d)?\s?(?:kW|kVA|KW|kw)\b/g, /\b\d{1,5}\s?W\b/g, /\b(?:50|60)\s?Hz\b/gi, /\b\d{4}(?:\s?-\s?\d{4})?\s?K\b/g,
    /* quantità col loro oggetto, piani, ingressi */
    /* marca e modello: il modello ha delle lettere («C7», «SM58»), un numero da solo no */
    /\b(?:Yamaha|Shure|Sennheiser|Roland|Korg|Nord|Fender|Marshall|Ampeg|Pearl|Tama|Ludwig|Steinway|Kawai|AKG|Neumann|DPA|Behringer|Midas|Soundcraft|Gibson|Vox|Hammond|Leslie|Zildjian|Sonor|Gretsch|Mapex|Markbass|Aguilar|Orange|Mesa|Boss|Kemper|Casio|Kurzweil)\s+[A-Z]{1,4}-?\d{1,4}[A-Z]{0,3}\b/g,
    /\b(?:quadro|linea|zona|fase)\s+\d{1,2}(?!\d|[.,:]\d)/gi,
    /\b\d{1,2}\s?pin\b/gi, /\b\d{1,2}\s?×(?=\s)/g,
    new RegExp("\\b\\d{1,3}\\s?(?:x\\s)?\\s*(?:"+FOGLI_OGGETTI+")(?![A-Za-zÀ-ÿ])","gi"),
    /\b\d{1,2}(?=\s+al\s+(?:primo|secondo|terzo|quarto|piano)\b)/gi, /\b(?:piano|floor|livello)\s+\d{1,2}(?![\d.,:])/gi, /\b\d{1,2}(?:st|nd|rd|th|°|º)\s?(?:floor|piano)\b/gi,
    /\b(?:porta|ingresso|sala|varco|gate|door|entrance|camerino|room|binario|uscita)\s+(?:n\.?\s*)?[1-9](?![\d.,:#\s]*\d|#)/gi,
    /,\s*\d{5}(?=\s+[A-ZÀ-Ý])/g
  ]);
}
/* opz.titolo: l'anno è normale nel nome di un evento · opz.conta: «Leggii: 24, …», il numero è quello dell'oggetto nell'etichetta */
function fogliSenzaSicure(t, opz){
  opz=opz||{};
  var s=fogliSenzaCap(fogliTratti(t));
  /* il numero dell'etichetta si toglie solo se è da solo («24», «24, li porta il teatro»); «24 tecnici» lo riconoscono le quantità */
  if(opz.conta) s=s.replace(/^([^:]{1,60}:)\s*\d{1,3}(?=\s*$|\s*,\s*(?:li|le|lo|la)\s+(?:porta|portano|mette|mettono|fornisce|forniscono)\b)/, "$1 § ");
  if(opz.titolo) s=s.replace(/\b(\d{1,2}|(?:19|20)\d\d)\b|\b\d{3}(?=\s+(?:anni|years)\b)/gi," § ");   /* «80 anni di canzoni», «Concerto n. 5», «Tributo 1985»; un 4821 si rilegge */
  return fogliSicureRe().reduce(function(x,re){ return x.replace(re," § "); }, s);
}
function fogliIncerto(t){
  t=fogliNorm(t);
  return pianoStato(t)==="da_chiarire" || /\b(dedotto|forse|boh|non so|non si sa|in forse|da vedere|da capire|maybe|unconfirmed|not confirmed|tbd|tbc)\b/i.test(t) || /\?(?=\s|$|[)\]»"'|])/.test(t);
}
/* "" = esce da sola · "riservato" · "chiarire" · "rileggere". L'incertezza si guarda sul testo com'è (una nota «(da chiarire)» vale), il resto su quello pulito dalle fonti. */
function fogliGiudica(grezzo, pulito, opz){
  var t=fogliNorm(pulito===undefined ? schPulisci(grezzo) : pulito);
  if(fogliRiservato(t, opz)) return "riservato";
  if(fogliIncerto(grezzo)) return "chiarire";
  if(opz && opz.titolo) return (/\b(riservat\w*|annullat\w*|spostat\w*|rinviat\w*|sospes\w*|cancellat\w*)\b/i.test(t) || /\d/.test(fogliSenzaSicure(t, opz))) ? "rileggere" : "";
  return (fogliSpia(t) || fogliPortaDubbia(t) || /\d/.test(fogliSenzaSicure(t, opz))) ? "rileggere" : "";
}
/* il testo pulito ha perso parole o cifre rispetto a quello scritto: si conta */
function fogliAccorciata(prima, dopo){ var f=function(x){ return String(x||"").replace(/[^0-9A-Za-zÀ-ÿ]/g,""); }; return f(prima)!==f(dopo); }

/* una riga spuntata a mano esce senza le note interne; il dubbio però resta scritto: non si stampa come un fatto */
function fogliDubbio(grezzo, pulito){ return fogliIncerto(grezzo) && !fogliIncerto(pulito) ? pulito+" (da chiarire)" : pulito; }

/* una riga di tabella con più celle dell'intestazione, o con meno quando c'è una colonna Nota, non si divide con certezza (la nota può finire sotto «Dove») */
function fogliColonnaNota(x){ return /^(not[ae]|notes?|annotazioni|appunti|osservazioni|commenti?|comments?|fonte|fonti|sources?)$/i.test(String(x||"").trim()); }
function fogliStorta(testa, celle){ return celle.length>testa.length || (celle.length<testa.length && testa.some(fogliColonnaNota)); }

/* ---------- la scheda a righe ---------- */
function fogliSeparatore(c){ return !!c && c.length>0 && c.every(function(x){ return x===""||/^:?-{2,}:?$/.test(x); }) && c.some(Boolean); }
/* tutte le righe scritte; di una tabella si salta solo l'intestazione vera (quella seguita dal separatore) */
function fogliRighe(testo){
  var out=[], l=fogliNorm(testo).split("\n").map(function(r){ return r.trim(); }).filter(Boolean);
  l.forEach(function(t,i){
    var c=schedaCelle(t);
    if(!c){ out.push(t.replace(/^[-*•]\s+/,"")); return; }
    if(fogliSeparatore(c) || (l[i+1] && fogliSeparatore(schedaCelle(l[i+1])))) return;
    var r=c.filter(Boolean).join(" · "); if(r) out.push(r);
  });
  return out;
}
/* i numeri di telefono scritti in Logistica e Info, ognuno col nome che lo precede sulla sua riga (se si può dire) */
function fogliNumeri(sc){
  var out=[];
  ["logistica","info"].forEach(function(k){
    fogliRighe(sc[k]).forEach(function(riga){
      var v=pianoVoci(riga)[0]; if(!v) return;
      var re=/\+?\d(?:[ .\-\/]?\d){7,14}(?!\d)/g, m, prima=0;
      while((m=re.exec(v.testo))){
        var n=m[0];
        if(/^\d{1,2}[.\-\/]\d{1,2}[.\-\/]\d{2,4}$/.test(n) || !/^[+03]/.test(n)) continue;
        if(fogliCodice(v.etichetta+": "+v.testo.slice(prima, m.index+n.length))) continue;   /* un codice lungo non è un telefono da offrire */
        var nome=schPulisci(v.testo.slice(prima, m.index)).replace(/\([^)]*\)?/g," ").replace(/[ \t]{2,}/g," ").replace(/^[\s,;:()\/+\-–]+|[\s,;:()\/+\-–]+$/g,"").replace(/^(oppure|o|e|or|and)\s+/i,"").replace(/\s+(cell?|tel|telefono|phone|al|n)\.?$/i,"").trim();
        prima=m.index+n.length;
        var et=fogliGiudica(v.etichetta) ? "" : v.etichetta;
        out.push({id:k+"|"+riga+"|"+n, sez:k, riga:riga, etichetta:et, nome:(nome.length<=60 && !fogliGiudica(nome)) ? nome : "", numero:n});
      }
    });
  });
  return out;
}
/* l'etichetta intera (con poche code ammesse) e non solo il suo inizio: «Camerini Anna Bianchi» non è «Camerini» */
function fogliEtichetta(tipo, etichetta){
  var e=pianoPiega(etichetta).replace(/\((artisti|coro|orchestra|band|teatro|service|tecnici|musicisti|palco|sala)\)/g," ").replace(/\s+/g," ").trim();
  if(!e) return false;
  var code="(\\s+(artisti|artists|coro|choir|orchestra|band|teatro|venue|service|tecnici|musicisti|musicians|palco|stage|sala|\\d{1,2}))*$";
  return new RegExp("^(?:"+FOGLI_LOGISTICA[tipo]+")"+code).test(e);
}
/* il numero scelto toglie la riga dal conto solo se sulla riga non c'era altro */
function fogliSoloNumero(x){
  var v=pianoVoci(x.riga)[0]; if(!v) return false;
  var resto=v.testo.replace(x.numero," "); if(x.nome) resto=resto.replace(x.nome," ");
  return !/[0-9A-Za-zÀ-ÿ]{2,}/.test(resto);
}

/* L'UNICA porta per le righe del palco. r = [etichetta, testo] scritta dall'app, oppure [etichetta, testo, parti] quando dentro c'è
   testo dell'utente: parti = [{t: come si stampa, u: la parte scritta dall'utente, da giudicare}]. Le voci si giudicano una per una:
   una dubbia non porta via le altre. decidi(sezione, testo, giudizio, entra) è quella del modello. */
function fogliRigaPalco(r, perMe, decidi, conEsporta){
  var valore=fogliNorm(r[1]);
  if(perMe) return [r[0], valore];
  if(/^(nessun[aoe]?|—|-|0)$/i.test(valore.trim())) return null;   /* «Sedie con braccioli: nessuna» non serve a chi lo riceve */
  if(!r[2]){ if(!fogliRiservato(valore)) return [r[0], valore]; var scelta=false; decidi("palco", r[0]+": "+valore, "riservato", function(){ scelta=true; }); return scelta ? [r[0], valore] : null; }   /* di serie resta fuori: entra solo se spuntata nella finestra «Esporta» */
  var tenute="";
  r[2].forEach(function(p){
    var t=fogliNorm(p.t), entra=function(){ tenute+=(tenute && p.sep ? p.sep : "")+t; };
    if(!p.u){ if(!p.coda || tenute.trim()) entra(); return; }
    var u=fogliNorm(p.u), j=fogliRiservato(u) ? "riservato" : fogliGiudica(u, u);
    decidi("palco", r[0]+": "+t.trim(), j, entra, conEsporta ? {utente:u} : undefined);   /* la finestra «Esporta» giudica il testo scritto a mano anche qui */
  });
  return tenute.trim() ? [r[0], tenute.trim()] : null;
}

/* ---------- foglio «Musicisti»: le righe che riguardano SOLO tecnici o squadra (28/12/2026) ----------
   Restano fuori («Non previste in questo foglio», contate e visibili). Se c'entra anche un solo artista la riga entra; se non si capisce
   (un nome accanto ai tecnici, un'azione dei tecnici che riguarda il coro) si rilegge: mai tolta in silenzio. */
var FOGLI_TEC="service|fonic|tecnic|technician|facchin|crew\\b|stage ?hand|engineer|luci\\b|lights?\\b|lighting|backline|autist|driver|trasport|squadr|macchinist|elettricist|rigger|allestitor|montator";
var FOGLI_E_TEC=new RegExp("\\b("+FOGLI_TEC+")|^sala\\b");
var FOGLI_AIUTI=/\b(assistent|aiut|audio|video|suono|sound|palco|stage|regia|sala|teatro|venue|furgon|camion|mezzi|runner)|^[^a-z]*$/;
var FOGLI_ARTISTI=/\b(band|orchestr|music|cor[oi]\b|corist|cantant|vocalist|tutt[ie]\b|all\b|everyone|choir|singer|archi\b|fiati\b|ottoni\b|legni\b|solist|quartett|quintett|sestett|trio\b|duo\b|ensemble|maestr|conductor|artist|attor|attric|actor|ballerin|dancer|cast\b|ospit|guest|direttor[ei]\b(?! (tecnic|di (palco|scena|produzione|sala))))/;
var FOGLI_RITROVI="pranz[oi]|cen[ae]|past[oi]|colazion[ei]|buffet|catering|ristoro|pausa|arrivo|ritrovo|convocazione|chiamata|lunch|dinner|meals?|breakfast|call|arrival|break";
var FOGLI_RITROVO_TEC=new RegExp("^(?:(?:"+FOGLI_RITROVI+")\\b[\\s:,\u2013-]*(?:(?:per|dei|degli|del|della|di|for|of|gli|i|il|la|lo|the)\\s+)*(?:"+FOGLI_TEC+")[a-z]*(?: di palco| tecnic[aio])?|(?:"+FOGLI_TEC+")[a-z]*(?: di palco| tecnic[aio])?[\\s:,\u2013-]+(?:"+FOGLI_RITROVI+")\\b)");
/* «Pranzo tecnici»: "altro" = solo loro, "rileggere" = accanto c'è qualcun altro, "" = non è un ritrovo dei tecnici */
function fogliRitrovoTecnici(testo){
  var t=pianoPiega(testo).replace(/^[\s•*-]+/,""), m=FOGLI_RITROVO_TEC.exec(t); if(!m || FOGLI_ARTISTI.test(t)) return "";
  if(/^catering service\b/.test(t)) return "";   /* è una ditta, non il pasto del service */
  var resto=t.slice(m[0].length);
  if(/^\s*(\([^)]*\))?\s*:/.test(resto)) return /[;.,]\s*[a-z ]{3,}:/.test(resto) ? "rileggere" : "altro";   /* «Pranzo tecnici: 13:00, trattoria»: l'etichetta dice già per chi è */
  return /([,;+&\/]|\be\b|\bed\b|\band\b)\s*[a-z]/.test(resto) ? "rileggere" : "altro";
}
function fogliSoloTecnici(chi, cosa){
  var c=pianoPiega(chi).trim().replace(/^catering service\b/,"catering"), t=pianoPiega(cosa).trim();
  if(FOGLI_ARTISTI.test(c)) return "";
  if(!c) return fogliRitrovoTecnici(t);
  if(!FOGLI_E_TEC.test(c)) return fogliRitrovoTecnici(t) ? "rileggere" : "";
  if(FOGLI_ARTISTI.test(t)) return "rileggere";
  var gruppi=c.replace(/\([^)]*\)/g, function(p){ return p.replace(/[,;+&\/]|\be\b/g," "); }).split(/[,;+&\/]|\be\b|\bed\b|\band\b/);
  return gruppi.some(function(g){ g=g.trim(); return g && !FOGLI_E_TEC.test(g) && !FOGLI_AIUTI.test(g); }) ? "rileggere" : "altro";
}

/* ---------- il modello: cosa entra, cosa resta fuori (puro) ----------
   ctx = {ev:{titolo, luogo, evDate, evTime}, disegno:{sezioni, persone, ascolti, conti}, tel: id di fogliNumeri o null, rimessi: {chiave: true}}
   ctx.esporta (finestra «Esporta», src/esporta-produzione.js) = {scegli(sez, testo, motivo, piu) → bool}: ogni riga passa di lì e conta solo la sua risposta.
   Senza ctx.esporta il modello è quello di sempre. */
/* Teatro e service non hanno la sezione Pasti: di un pasto con l'ora entra negli orari SOLO l'ora e il nome del pasto («19:00 Cena»).
   Mai quanti, dove, chi ci pensa, chi paga, note o nomi: il nome viene dall'elenco chiuso PIANO_V_PASTO, altrimenti è «Pasto». */
function fogliPastoInOrario(riga, M, decidi){
  var v=pianoVoci(riga)[0]; if(!v) return;
  var stato=pianoStatoPiano(riga), p=giornataPasto({etichetta:v.etichetta, testo:v.testo, stato:stato});
  if(!p){   /* «Tecnici: 12:30» o «19:00 40 persone», senza il nome del pasto: nella sezione Pasti è un pasto a quell'ora */
    var s=new RegExp("^\\s*(?:(?:"+PIANO_V_DI+")\\s*:\\s*)?((?:[01]?\\d|2[0-3]):[0-5]\\d)(?=\\s*(?:$|[,;(]|\\d{1,3}\\s+(?:persone|pax|coperti|people)(?![a-z])))","i").exec(riga);
    if(!s || stato==="da_chiarire") return; p={ora:("0"+s[1]).slice(-5)}; v={etichetta:""};
  }
  if(fogliPastoDubbio(schPulisci(riga))) return;
  var m=new RegExp("^\\s*("+PIANO_V_PASTO+")(?![a-zà-ÿ])","i").exec(v.etichetta), parola=m ? pianoPiega(m[1]) : "";
  var generico=!parola || /^(pasto|pasti|meals?)$/.test(parola);
  var nome=generico ? "Pasto" : m[1].charAt(0).toUpperCase()+m[1].slice(1).toLowerCase();
  if(M.orari.some(function(r){ return r.ora.indexOf(p.ora)===0 && pianoPiega(r.cosa).indexOf(parola||"pasto")>=0; })) return;   /* già negli orari */
  decidi("convocazioni", p.ora+" "+nome, "", function(){
    var k=0; while(k<M.orari.length && !(M.orari[k].ora && M.orari[k].ora>p.ora)) k++;
    var voce={giorno:"", ora:p.ora, cosa:nome, chi:"", dove:""}; if(generico) voce.generico=true;
    M.orari.splice(k, 0, voce); M.scheda++;
  });
}
function foglioModello(tipo, scheda, ctx){
  if(FOGLI_TIPI.indexOf(tipo)<0) throw new Error("foglio non previsto: "+tipo);
  ctx=ctx||{}; var sc=scheda||{}, ev=ctx.ev||{}, dis=ctx.disegno||{}, perMe=(tipo==="me"), rimessi=ctx.rimessi||{};
  var E=ctx.esporta||null;
  var M={tipo:tipo, titolo:"", data:"", dataIso:"", ora:"", luogo:"", orari:[], logistica:[], chiporta:[], pasti:[], materiali:[], contatto:"", contattoRiga:null,
         sezioni:[], fuori:[], rileggere:[], diversi:[], numeri:fogliNumeri(sc), scheda:0};
  var scelto=M.numeri.filter(function(x){ return x.id===ctx.tel; })[0]||null;
  var fuori=function(sez, testo, motivo, piu){
    if(perMe) return;
    if(scelto && motivo==="riservato" && scelto.sez===sez && scelto.riga===testo && fogliSoloNumero(scelto)) return;
    M.fuori.push(Object.assign({sez:sez, testo:testo, motivo:motivo}, piu));
  };
  /* una voce secondo il giudizio: entra, aspetta la casella, o resta fuori */
  var decidi=function(sez, testo, j, entra, piu, forza){   /* piu: i pezzi di una riga con nota, per scriverla a video nella lingua dell'app */
    if(E){ if(E.scegli(sez, testo, j, piu)) (j && j!=="rileggere" && forza ? forza : entra)(); return; }   /* forza: come si stampa una riga che da sola non uscirebbe */
    if(!j){ entra(); return; }
    if(j!=="rileggere"){ fuori(sez, testo, j); return; }
    var key=sez+"|"+testo, dentro=!!rimessi[key];
    M.rileggere.push(Object.assign({key:key, sez:sez, testo:testo, dentro:dentro}, piu));
    if(dentro) entra();
  };

  /* testata: Evento, Data, Ora, Luogo dalla sezione Info; altrimenti dal documento. Qui niente sparisce senza casella: un luogo o un
     titolo scambiato per riservato si vede in «Da rileggere». */
  var testata=function(j){ return j ? "rileggere" : ""; };
  var campi={}, altreInfo=[];
  fogliRighe(sc.info).forEach(function(riga){
    var m=/^([^:]{2,20}):\s*(.+)$/.exec(riga), k=m ? pianoPiega(m[1]).trim() : "";
    k=({evento:"titolo",titolo:"titolo",data:"data",ora:"ora",luogo:"luogo"})[k];
    if(!k || campi[k]!==undefined){ altreInfo.push(riga); return; }
    var valore=perMe ? m[2].trim() : schPulisci(m[2]);
    campi[k]="";
    decidi("info", riga, perMe ? "" : testata(fogliGiudica(riga, valore, {titolo:k==="titolo"})), function(){
      campi[k]=valore; M.scheda++; if(!perMe && fogliAccorciata(m[2], valore)) fuori("info", riga, "accorciata");
    });
  });
  var daDoc=function(campo, valore, opz){
    valore=fogliNorm(valore).trim(); if(!valore) return;
    decidi("info", valore, perMe ? "" : testata(fogliGiudica(valore, valore, opz)), function(){ M[campo]=valore; });
  };
  if(campi.titolo!==undefined) M.titolo=campi.titolo; else daDoc("titolo", titoloSenzaVersione(ev.titolo||""), {titolo:true});
  if(campi.luogo!==undefined) M.luogo=campi.luogo; else daDoc("luogo", ev.luogo||"");
  if(campi.ora!==undefined) M.ora=campi.ora; else daDoc("ora", ev.evTime||"");
  if(campi.data!==""){
    M.dataIso=pianoData(sc.info, ev.evDate)||"";
    if(!M.dataIso && (campi.data || ev.evDate)) fuori("info", [campi.data, ev.evDate].filter(Boolean).join(" / "), "chiarire");   /* due date diverse, o una che non si legge */
  }
  M.data=M.dataIso ? M.dataIso.split("-").reverse().join("/") : "";

  /* convocazioni e orari: Ora, Cosa, Chi, Dove. La colonna Nota non esce mai; una tabella con colonne diverse non si indovina. */
  if(!perMe) (function(){
    var linee=fogliNorm(sc.convocazioni).split("\n").filter(function(r){ return r.trim(); }), buone=[], altre=[], notaDi=[], colonne=[];
    for(var i=0;i<linee.length;i++){
      var c=schedaCelle(linee[i]);
      if(!c){ buone.push(linee[i]); notaDi.push(""); continue; }
      var j=i; while(j<linee.length && schedaCelle(linee[j])) j++;
      var blocco=linee.slice(i,j), testa=(blocco[1] && fogliSeparatore(schedaCelle(blocco[1]))) ? c.map(function(x){ return pianoPiega(x).trim(); }) : null;
      var standard=!!testa && testa.every(function(x){ return /^(ora|orario|cosa|chi|dove|nota|note)$/.test(x); }) && /^(ora|orario)$/.test(testa[0]) && testa.indexOf("cosa")>0;
      var iNota=standard ? Math.max(testa.indexOf("nota"), testa.indexOf("note")) : -1;
      blocco.forEach(function(r,n){
        var celle=schedaCelle(r);
        if(fogliSeparatore(celle) || (testa && n===0)){ if(standard){ buone.push(r); notaDi.push(""); } return; }
        if(standard){ colonne[buone.length]=testa; buone.push(r); notaDi.push(iNota>=0 ? (celle[iNota]||"") : ""); }
        else { var t=celle.filter(Boolean).join(" · "); if(t) altre.push(t); }
      });
      i=j-1;
    }
    pianoGiornata(buone.join("\n")).forEach(function(r){
      var nota=String(notaDi[r.n]||"").trim();
      if(!r.cosa && !r.ora && !r.quando && !r.chi && !r.dove && !nota) return;
      /* la cella dell'ora com'è scritta: se dice più dell'orario («18:00 / 19:00», «circa 18:00») si mostra intera e si rilegge */
      var celle=schedaCelle(buone[r.n]||""), cellaOra=celle ? fogliNorm(celle[0]).trim().replace(/^\d{1,2}\/\d{1,2}(\/\d{2,4})?\s*/,"") : "";
      var sporca=!!(celle && r.ora && !/^((ore|alle|h)\.?\s*)?(\d{1,2}[:.]\d{2}(\s*[-–]\s*\d{1,2}[:.]\d{2})?|\d{1,2}([:.]\d{2})?(\s*[ap]\.?m\.?)?(\s*[-–]\s*\d{1,2}([:.]\d{2})?)?\s*[ap]\.?m\.?)$/i.test(cellaOra));
      var c={giorno:r.giorno, ora:r.ora ? r.ora+(r.fine?"–"+r.fine:"") : schPulisci(r.quando), cosa:schPulisci(r.cosa), chi:schPulisci(r.chi), dove:schPulisci(r.dove)};
      if(sporca) c.ora=cellaOra;
      var riga=[c.giorno, c.ora, r.cosa, r.chi, r.dove].filter(Boolean).join(" · ");
      var innocua=!nota || /^(-|—|–|ok|confermat[oaie]|confirmed|nessuna)\.?$/i.test(nota);   /* non si rincorrono le parole: ogni altra nota si rilegge */
      var tutto=[c.cosa,c.chi,c.dove,schPulisci(r.quando)].join(" | ");
      var j=fogliRiservato(sporca ? tutto+" | "+cellaOra : tutto) ? "riservato" : "";
      var tec=!j && tipo==="musicisti" ? fogliSoloTecnici(c.chi, c.cosa) : "";   /* lo scarico non è una convocazione dei musicisti */
      if(tec==="altro") j="altro";
      /* una riga con celle in più o in meno della sua intestazione: non si sa che cosa c'è in ogni colonna (la Nota finirebbe sotto «Dove») */
      if(E && celle && colonne[r.n] && fogliStorta(colonne[r.n], celle)) j="indivisibile";
      var mostrata=riga+(nota ? " · Nota: "+nota : "");
      if(!j){
        if(r.stato!=="chiaro" || !c.ora || !c.cosa || fogliIncerto([r.quando,r.cosa,r.chi,r.dove].join(" | "))) j="chiarire";
        else if(tec || !innocua || sporca || fogliSpia(tutto) || fogliPortaDubbia(tutto) || /\d/.test(fogliSenzaSicure(tutto))) j="rileggere";
      }
      var dentro=false;
      var metti=function(){
        dentro=true; M.orari.push(c); M.scheda++;
        if(fogliAccorciata([r.cosa,r.chi,r.dove].join(" "), [c.cosa,c.chi,c.dove].join(" "))) fuori("convocazioni", riga, "accorciata");
      };
      decidi("convocazioni", j==="rileggere" && !E ? mostrata : riga, j, metti, j==="rileggere" && nota ? {riga:riga, nota:nota} : {riga:riga},
        function(){ c=Object.assign({}, c, {cosa:fogliDubbio(r.cosa, c.cosa || r.cosa)}); metti(); });
      if(E){ if(nota && !innocua && E.scegli("note", "Nota: "+nota+" ("+riga+")", "nota", {padre:"convocazioni|"+riga, nota:nota}) && dentro){ var ult=M.orari[M.orari.length-1]; M.orari[M.orari.length-1]=Object.assign({}, ult, {cosa:ult.cosa+" · "+fogliDubbio(nota, schPulisci(nota))}); } }   /* la nota esce solo con la sua riga E la sua spunta */
      else if(nota && j!=="rileggere") fuori("convocazioni", "Nota: "+nota, fogliRiservato(nota) ? "riservato" : "altro", {nota:nota});   /* in «Da rileggere» la nota si vede già */
    });
    altre.forEach(function(t){
      var j=fogliGiudica(t);
      decidi("convocazioni", t, j==="" ? "rileggere" : j, function(){ M.orari.push({giorno:"", ora:"", cosa:schPulisci(t), chi:"", dove:""}); M.scheda++; });
    });
  })();

  /* logistica: solo le etichette ammesse per quel foglio */
  if(!perMe) fogliRighe(sc.logistica).forEach(function(riga){
    var v=pianoVoci(riga)[0]; if(!v) return;
    var pulito=schPulisci(v.testo), et=schPulisci(v.etichetta);
    /* «ZTL e targhe: …»: la parola «targhe» è la domanda, non una targa (i numeri di targa restano riconosciuti) */
    var suTarghe=/^(ztl e targhe|restricted traffic zone)$/.test(pianoPiega(et)), senza=function(x){ return suTarghe ? x.replace(/\b(targ(a|he)|(number|licen[cs]e) plates?)\b/gi,"mezzi") : x; };
    if(E && E.contatto && E.contatto(riga, v)) return;   /* i contatti hanno il loro blocco (finestra «Esporta») */
    var j=fogliGiudica(senza(riga), senza(et+": "+pulito), {conta:/^(leggi|sedi|sgabell|monitor|spie|wedge|pedan|camerin|squadra|tecnic|facchin|chairs?|stools?|music stands?|risers?|dressing|crew)/.test(pianoPiega(et))});
    if(j!=="riservato" && j!=="chiarire" && (!fogliEtichetta(tipo, v.etichetta) || !pulito)) j="altro";
    var metti=function(testo){
      var e=pianoPiega(v.etichetta);
      (tipo==="service" && FOGLI_MATERIALE.test(e) ? M.chiporta : M.logistica).push({k:v.etichetta, v:testo}); M.scheda++;
    };
    decidi("logistica", riga, j, function(){
      metti(pulito);
      if(fogliAccorciata(v.testo, pulito)) fuori("logistica", riga, "accorciata");
    }, null, function(){ metti(fogliDubbio(v.testo, pulito || v.testo)); });
  });
  var sottoTecnici=false;   /* «Pranzo tecnici» su una riga e «ore 13:00» sotto: da sola, l'ora sembrerebbe dei musicisti */
  if(!perMe) fogliRighe(sc.pasti).forEach(function(riga){
    /* si giudica la riga intera; senza «paga …» torna in chiaro solo se il resto lo è da solo e non ha numeri senza spiegazione */
    var intera=riga, pulito=schPulisci(riga), j=fogliGiudica(riga, pulito), senza=fogliSenzaPaga(riga);
    if(senza!==riga){
      var vago=fogliNumeroVago(senza), poi=fogliGiudica(senza, schPulisci(senza));
      if(j!=="riservato" || (!vago && !poi)){ riga=senza; pulito=schPulisci(riga); j=vago ? poi||j : poi; }
    }
    if(!j && fogliPastoDubbio(pulito)) j="rileggere";
    if(tipo==="musicisti"){
      var tec=fogliRitrovoTecnici(pulito), nuda=!!tec && !/\d/.test(pulito);
      if(!tec && sottoTecnici && !pianoVoci(riga)[0].etichetta && !FOGLI_ARTISTI.test(pianoPiega(pulito))) tec="rileggere"; else sottoTecnici=nuda;
      if(tec && (!j || j==="rileggere")) j=tec;
    }
    if(j!=="riservato" && j!=="chiarire" && (tipo!=="musicisti" || !pulito)) j="altro";
    var scelta=M.pasti.length;
    decidi("pasti", riga, j, function(){ M.pasti.push(pulito); M.scheda++; if(fogliAccorciata(intera, pulito)) fuori("pasti", intera, "accorciata"); },
      null, function(){ M.pasti.push(fogliDubbio(riga, pulito || riga)); M.scheda++; });
    if(tipo!=="musicisti" && M.pasti.length===scelta) fogliPastoInOrario(intera, M, decidi);
  });
  /* le altre sezioni non entrano in nessun foglio per altri */
  if(!perMe && E){   /* finestra «Esporta»: le altre sezioni si spuntano riga per riga, di serie spente. La scaletta la compone la finestra */
    [["info", altreInfo], ["organico"], ["mixerini"], ["note"], ["post_concerto"]].forEach(function(k){
      var righe=(k[1] || fogliRighe(sc[k[0]])).filter(function(riga){ return E.scegli(k[0], riga, fogliRiservato(riga) ? "riservato" : "altro", null); });
      righe=righe.map(function(riga){ var p=schPulisci(riga); return p ? fogliDubbio(riga, p) : ""; }).filter(Boolean);   /* verso altri: mai le note interne */
      if(righe.length){ M.sezioni.push({sez:k[0], righe:righe}); M.scheda+=righe.length; }
    });
  } else if(!perMe){
    altreInfo.forEach(function(riga){ fuori("info", riga, fogliRiservato(riga) ? "riservato" : "altro"); });
    ["organico","scaletta","mixerini","note","post_concerto"].forEach(function(k){ fogliRighe(sc[k]).forEach(function(riga){ fuori(k, riga, fogliRiservato(riga) ? "riservato" : "altro"); }); });
  } else {
    ["info","convocazioni","organico","logistica","pasti","scaletta","mixerini","note","post_concerto"].forEach(function(k){
      var righe=fogliRighe(sc[k]);
      if(E) righe=righe.filter(function(riga){ return E.scegli(k, riga, "", null); });
      if(righe.length){ M.sezioni.push({sez:k, righe:righe}); M.scheda+=righe.length; }
    });
  }

  /* dal palco: le stesse righe del «Foglio per il teatro» (nessun conto nuovo) */
  if(tipo!=="musicisti"){
    var persone=dis.persone|0;
    if(persone && (!E || E.scegli("palco", "Persone sul palco: "+persone, "", null))) M.materiali.push({t:"Persone", righe:[["Persone sul palco", String(persone)]]});
    (dis.sezioni||[]).forEach(function(z){
      if(tipo==="service" && z.t==="Dal teatro") return;
      var blocco={t:z.t, righe:[]};
      z.righe.forEach(function(r){
        var riga=fogliRigaPalco(r, perMe, decidi, !!E);
        if(riga && E && (perMe || (!r[2] && !fogliRiservato(riga[1]))) && !E.scegli("palco", riga[0]+": "+riga[1], "", null)) riga=null;   /* le righe senza testo dell'utente: si tolgono con la loro spunta */
        if(riga) blocco.righe.push(riga);
      });
      if(blocco.righe.length) M.materiali.push(blocco);
    });
    if((tipo==="service" || perMe) && dis.ascolti && (!E || E.scegli("palco", String(dis.ascolti), "", null))){   /* al service gli ascolti servono per primi */
      var asc={t:"Ascolti", righe:[["Ascolti", String(dis.ascolti).replace(/^Ascolti:\s*/,"")]]};
      if(tipo==="service") M.materiali.splice(persone?1:0, 0, asc); else M.materiali.push(asc);
    }
    /* la corrente scritta nella logistica sta nello stesso blocco delle prese del palco */
    var corr=perMe ? null : M.materiali.filter(function(z){ return z.t==="Corrente"; })[0];
    if(corr){
      var sua=function(c){ return /^(corrente|prese|alimentazione|power)/.test(pianoPiega(c.k)); };
      var mie=M.logistica.filter(sua).map(function(c){ return [c.k, c.v]; });
      if(mie.length){ corr.mie=mie; M.logistica=M.logistica.filter(function(c){ return !sua(c); }); }
    }
  }
  /* un numero scritto diverso da quello del disegno: si dice a chi prepara il foglio, il foglio non cambia */
  var conti=dis.conti;
  if(conti && tipo!=="musicisti"){
    var sedie=(conti.sedie && conti.sedie.n)|0, attesi=[[/^(leggi|music stands?)/, [conti.leggii|0, (conti.leggii|0)+(conti.leggiiDirettore|0)]],
      [/^(sedi|chairs?)/, [sedie, sedie+(conti.poltrone|0)]], [/^(sgabell|stools?)/, [conti.sgabelli|0]]];
    var scritte=perMe ? fogliRighe(sc.logistica).map(function(r){ var v=pianoVoci(r)[0]||{}; return {k:v.etichetta||"", v:v.testo||""}; }) : M.logistica.concat(M.chiporta);
    scritte.forEach(function(c){
      var n=/^\s*(\d{1,3})(?![\d.,:\/\-]\d|\d)/.exec(c.v); if(!n) return;
      attesi.forEach(function(a){ if(a[0].test(pianoPiega(c.k)) && a[1].indexOf(+n[1])<0) M.diversi.push({voce:c.k, scritto:+n[1], disegno:a[1][0]}); });
    });
  }
  if(scelto && !perMe && !E){   /* nella finestra «Esporta» i telefoni sono una riga fra i Contatti */
    M.contatto=(scelto.etichetta ? scelto.etichetta+": " : "")+(scelto.nome ? scelto.nome+" " : "")+scelto.numero;
    M.contattoRiga={k:scelto.etichetta, v:(scelto.nome ? scelto.nome+" " : "")+scelto.numero};
  }
  return M;
}

function fogliTitoliDoc(){
  return {teatro:docT("foglio.teatro"), service:docT("foglio.service"), musicisti:docT("foglio.musicisti"), me:docT("foglio.me"), evento:docT("foglio.evento"),
    orari:docT("foglio.orari"), convocazioni:docT("foglio.convocazioni"), ora:docT("foglio.ora"), cosa:docT("foglio.cosa"), chi:docT("foglio.chi"), dove:docT("foglio.dove"),
    logistica:docT("foglio.logistica"), luogo:docT("foglio.luogo"), chiporta:docT("foglio.chiporta"), pasti:docT("foglio.pasti"), pasto:docT("foglio.pasto"), persone:docT("foglio.persone"), personeSulPalco:docT("foglio.personeSulPalco"),
    ascolti:docT("foglio.ascolti"), contatto:docT("foglio.contatto"), inizio:docT("foglio.inizio"), nota:docT("foglio.nota"), per:docT("foglio.per"), contatti:docT("foglio.contatti"), titolo:docT("foglio.titoloBrano"), chiCanta:docT("foglio.chiCanta"), nonDaMandare:docT("foglio.nonDaMandare"), vuoto:docT("foglio.vuoto"),
    sez:{info:docT("foglio.sez.info"), convocazioni:docT("foglio.sez.convocazioni"), organico:docT("foglio.sez.organico"), logistica:docT("foglio.sez.logistica"), pasti:docT("foglio.sez.pasti"),
      scaletta:docT("foglio.sez.scaletta"), mixerini:docT("foglio.sez.mixerini"), note:docT("foglio.sez.note"), post_concerto:docT("foglio.sez.post_concerto")}};
}
function fogliTitoliUi(){
  return {teatro:uiT("foglio.teatro"), service:uiT("foglio.service"), musicisti:uiT("foglio.musicisti"), me:uiT("foglio.me"), evento:uiT("foglio.evento"),
    orari:uiT("foglio.orari"), convocazioni:uiT("foglio.convocazioni"), ora:uiT("foglio.ora"), cosa:uiT("foglio.cosa"), chi:uiT("foglio.chi"), dove:uiT("foglio.dove"),
    logistica:uiT("foglio.logistica"), luogo:uiT("foglio.luogo"), chiporta:uiT("foglio.chiporta"), pasti:uiT("foglio.pasti"), pasto:uiT("foglio.pasto"), persone:uiT("foglio.persone"), personeSulPalco:uiT("foglio.personeSulPalco"),
    ascolti:uiT("foglio.ascolti"), contatto:uiT("foglio.contatto"), inizio:uiT("foglio.inizio"),
    sez:{info:uiT("foglio.sez.info"), convocazioni:uiT("foglio.sez.convocazioni"), organico:uiT("foglio.sez.organico"), logistica:uiT("foglio.sez.logistica"), pasti:uiT("foglio.sez.pasti"),
      scaletta:uiT("foglio.sez.scaletta"), mixerini:uiT("foglio.sez.mixerini"), note:uiT("foglio.sez.note"), post_concerto:uiT("foglio.sez.post_concerto")}};
}
function fogliTitoloLogistica(M, L){ return M.tipo==="musicisti" ? L.luogo : L.logistica; }
function fogliVuoto(M){ return !M.orari.length && !M.logistica.length && !M.chiporta.length && !M.pasti.length && !M.materiali.length && !M.sezioni.length && !M.contatto && !M.disegno && !(M.contatti&&M.contatti.length) && !(M.scaletta&&M.scaletta.length); }
function fogliGiorno(iso, lingua){
  if(!dataIsoValida(iso)) return "";
  try{ return new Date(iso+"T12:00:00Z").toLocaleDateString(lingua==="en"?"en-GB":"it-IT",{weekday:"long", timeZone:"UTC"}); }catch(e){ return ""; }
}

/* «Etichetta: testo» → due colonne; un orario o una frase restano a riga intera */
function fogliCoppia(riga){
  var m=/^([^:·|]{2,34}):\s+(\S.*)$/.exec(String(riga||""));
  return m && /[A-Za-zÀ-ÿ]/.test(m[1]) ? {k:m[1].trim(), v:m[2].trim()} : {k:"", v:String(riga||"")};
}
/* dove andare a capo pagina: davanti a quali blocchi (h = altezze in mm; cap = altezza utile; minimo = quanto deve restare sull'ultima
   pagina perché non sembri un avanzo). Il primo blocco è l'intestazione e non resta mai solo. Un blocco più alto di una pagina si spezza da sé. */
function foglioSalti(h, cap, minimo){
  var tot=h.reduce(function(a,x){ return a+x; }, 0), n=h.length, i, k;
  if(tot<=cap) return [];
  if(tot<=2*cap){
    var buono=0, primo=0, testa=0;
    for(k=1;k<n;k++){
      testa+=h[k-1];
      if(k<2 || testa>cap || tot-testa>cap) continue;
      primo=k; if(tot-testa>=minimo) buono=k;
    }
    if(buono||primo) return [buono||primo];
  }
  var salti=[], acc=h[0]||0;
  for(i=1;i<n;i++){
    if(i>1 && acc+h[i]>cap && h[i]<=cap){ salti.push(i); acc=h[i]; }
    else { acc+=h[i]; if(acc>cap) acc=acc%cap; }
  }
  return salti;
}

/* ---------- il PDF (A4 verticale, solo testo vettoriale). opz = {L: fogliTitoliDoc(), lingua, stato, utente(testo): lo protegge dalla traduzione} ----------
   Il piè di pagina («GG/MM/AAAA HH:MM · 1 di N», credito, a 16 mm dal fondo) lo mette chi chiama. */
function foglioDisegna(doc, M, opz){
  var L=opz.L, utente=opz.utente||function(){}, X=18, W=174, YMAX=270, Y0=M.tipo==="me" ? 25 : 18, y=Y0, misura=false, d=doc;
  var nuova=function(h){ if(!misura && y+h>YMAX){ d.addPage("a4","portrait"); y=Y0; } };
  /* testo a capo in w mm: mio = scritto dall'utente (non si traduce). Torna le righe già spezzate. */
  var spezza=function(t, w, pt, bold, mio){
    schFont(d, pt, bold); t=String(t);
    if(mio) utente(t);
    var r=d.splitTextToSize(t, w); if(mio) r.forEach(utente);
    return r;
  };
  var alt=function(n, pt){ return n*pt*SCH_MM_PT*1.22; };
  var scrivi=function(righe, x, yy, pt, bold, grigio){
    schFont(d, pt, bold); if(grigio) d.setTextColor(85,85,85);
    righe.forEach(function(r,i){ d.text(r, x, yy+pt*SCH_MM_PT*0.82+i*pt*SCH_MM_PT*1.22); });
    return alt(righe.length, pt);
  };
  /* più colonne affiancate; se non stanno in una pagina si va avanti riga per riga, senza perdere niente */
  var colonne=function(col, pt){
    var n=Math.max.apply(null, col.map(function(c){ return c.righe.length; }));
    if(alt(n,pt)<=YMAX-Y0){ nuova(alt(n,pt)); col.forEach(function(c){ scrivi(c.righe, c.x, y, pt, c.bold, c.grigio); }); y+=alt(n,pt); return; }
    for(var i=0;i<n;i++){ nuova(alt(1,pt)); col.forEach(function(c){ if(c.righe[i]!==undefined) scrivi([c.righe[i]], c.x, y, pt, c.bold, c.grigio); }); y+=alt(1,pt); }
  };
  var pezzo=function(t, pt, bold, mio, grigio){ colonne([{x:X, righe:spezza(t, W, pt, bold, mio), bold:bold, grigio:grigio}], pt); };
  var sezione=function(t, mio){
    y+=2.6; nuova(14);   /* il titolo non resta solo in fondo alla pagina */
    var r=spezza(t, W, 11, true, mio); y+=scrivi(r, X, y, 11, true)+0.6;
    d.setDrawColor(209,213,219); d.setLineWidth(0.25); d.line(X, y, X+W, y); y+=1.8;
  };
  /* coppie etichetta · valore; una voce senza etichetta occupa la riga intera */
  var coppie=function(lista, mioK, mioV){
    lista.forEach(function(c){
      if(!c.k){ pezzo(c.v, 10, false, mioV); y+=1.1; return; }
      var k=spezza(c.k, 46, 10, true, mioK), v=spezza(c.v, W-50, 10, false, mioV);
      colonne([{x:X, righe:k, bold:true}, {x:X+50, righe:v}], 10); y+=1.1;
    });
  };
  var me=M.tipo==="me", bandiera=me ? (String(L[M.tipo])+" · "+String(L.nonDaMandare)).toUpperCase()+(opz.stato ? " · "+String(opz.stato).toUpperCase() : "") : "";

  var blocchi=[];
  blocchi.push(function(){
    if(!me){ pezzo(String(M.nomeFoglio||L[M.tipo]).toUpperCase()+(opz.stato ? " · "+String(opz.stato).toUpperCase() : ""), 9, true, false, true); y+=1.2; }
    pezzo(M.titolo||L.evento, 17, true, !!M.titolo); y+=0.8;
    var quando=[M.data, fogliGiorno(M.dataIso, opz.lingua), M.ora ? L.inizio+" "+M.ora : ""].filter(Boolean).join(" · ");
    if(quando) pezzo(quando, 10.5, false);
    if(M.luogo) pezzo(M.luogo, 10.5, false, true);
    if(M.per) pezzo(L.per+" "+M.per, 10.5, false, true);
    y+=1.6; d.setDrawColor(31,41,55); d.setLineWidth(0.5); d.line(X, y, X+W, y); y+=0.6;
  });
  if(M.disegno) blocchi.push(function(){   /* il disegno del palco (finestra «Esporta»): intero, centrato, mai più alto di 110 mm */
    var w=W, h=W*M.disegno.h/M.disegno.w; if(h>110){ h=110; w=h*M.disegno.w/M.disegno.h; }
    y+=3; nuova(h); d.addImage(M.disegno.data, "PNG", X+(W-w)/2, y, w, h); y+=h+0.6;
  });
  if(M.orari.length) blocchi.push(function(){
    sezione(M.tipo==="musicisti" ? L.convocazioni : L.orari);
    var col=[24,74,44,32], piuGiorni=M.orari.some(function(r){ return r.giorno && r.giorno!==(M.data||"").slice(0,5); });
    var righe=M.orari.map(function(r){ return {c:[(piuGiorni && r.giorno ? r.giorno+" " : "")+r.ora, r.generico ? L.pasto : r.cosa, r.chi, r.dove]}; });
    righe.forEach(function(r){ r.c.forEach(function(t,k){ spezza(t, col[k]-3.2, 10, false, true); }); });   /* le celle le spezza schTab: qui si proteggono i pezzi */
    var t=schTab(d, {x:X, y:y, col:col, testa:[L.ora, L.cosa, L.chi, L.dove], righe:righe, pt:10, yMax:misura ? 1e6 : YMAX, nuovaPagina:function(){ d.addPage("a4","portrait"); return Y0; }});
    y=t.y+0.6;
  });
  if(M.logistica.length) blocchi.push(function(){ sezione(fogliTitoloLogistica(M, L)); coppie(M.logistica, true, true); });
  if(M.chiporta.length) blocchi.push(function(){ sezione(L.chiporta); coppie(M.chiporta, true, true); });
  if(M.contatti && M.contatti.length) blocchi.push(function(){ sezione(L.contatti); coppie(M.contatti, true, true); });
  if(M.pasti.length) blocchi.push(function(){ sezione(L.pasti); coppie(M.pasti.map(fogliCoppia), true, true); });
  if(M.scaletta && M.scaletta.length) blocchi.push(function(){   /* scaletta per il fonico dentro un foglio: N° · Titolo · Chi canta */
    sezione(L.sez.scaletta);
    var col=[14,108,52], righe=M.scaletta.map(function(r){ return r.tipo==="riga" ? {c:[r.testo], span:true, i:true} : {c:[r.n, r.titolo, r.chi]}; });
    righe.forEach(function(r){ r.c.forEach(function(t,k){ spezza(t, (r.span?W:col[k])-3.2, 10, false, true); }); });
    var t=schTab(d, {x:X, y:y, col:col, testa:["N°", L.titolo, L.chiCanta], righe:righe, pt:10, yMax:misura ? 1e6 : YMAX, nuovaPagina:function(){ d.addPage("a4","portrait"); return Y0; }});
    y=t.y+0.6;
  });
  /* «Per me»: prima le sezioni della scheda, poi i conti del palco */
  M.sezioni.forEach(function(z){ blocchi.push(function(){ sezione(L.sez[z.sez]||z.sez); coppie(z.righe.map(fogliCoppia), true, true); }); });
  M.materiali.forEach(function(z){ blocchi.push(function(){
    sezione(z.t==="Persone" ? L.persone : z.t==="Ascolti" ? L.ascolti : z.t);
    coppie(z.righe.map(function(r){ return {k:r[0]==="Persone sul palco" ? L.personeSulPalco : r[0]==="Ascolti" ? L.ascolti : r[0], v:r[1]}; }), false, false);
    if(z.mie) coppie(z.mie.map(function(r){ return {k:r[0], v:r[1]}; }), true, true);   /* scritte dall'utente: non si traducono */
  }); });
  if(M.contattoRiga) blocchi.push(function(){ sezione(L.contatto); coppie([{k:M.contattoRiga.k||L.contatto, v:M.contattoRiga.v}], !!M.contattoRiga.k, true); });
  var coda=function(){
    if(fogliVuoto(M)){ y+=5; pezzo(L.vuoto, 10, false); }
    if(M.materiali.length){ y+=2; pezzo(L.nota, 8.5, false, false, true); }
  };
  var ultimo=blocchi[blocchi.length-1]; blocchi[blocchi.length-1]=function(){ ultimo(); coda(); };

  /* prima si misura ogni blocco senza disegnare, poi si decide dove andare a capo pagina */
  var muto=function(){};
  misura=true;
  d=new Proxy(doc, {get:function(o,p){ if(p==="text"||p==="line"||p==="rect"||p==="roundedRect"||p==="addPage"||p==="addImage") return muto; var v=o[p]; return typeof v==="function" ? v.bind(o) : v; }});
  var h=blocchi.map(function(b){ y=0; b(); return y; });
  misura=false; d=doc; y=Y0;
  var salti=foglioSalti(h, YMAX-Y0, 74);   /* 74 mm = un quarto di A4 */
  blocchi.forEach(function(b,i){ if(salti.indexOf(i)>=0){ d.addPage("a4","portrait"); y=Y0; } b(); });
  if(me){   /* su OGNI pagina: questo foglio non si manda */
    var n=doc.getNumberOfPages();
    for(var p=1;p<=n;p++){ doc.setPage(p); schFont(doc, 13, true); utente(bandiera); doc.text(bandiera, X, 19.5); }   /* il bordo alto del testo resta oltre 15 mm */
    doc.setPage(n);
  }
}

/* ---------- l'anteprima nel pannello: cosa entrerà, cosa resta fuori, il numero ---------- */
function fogliBloccoHtml(){
  if(produzioneUnicaAttiva()) return "";   /* li sostituisce la finestra «Esporta» */
  var L=fogliTitoliUi();
  var tasto=function(t, scritta){ return '<button type="button" class="sc-b sc-ghost" data-sc="fg-apri" data-s="'+t+'">'+schedaEsc(scritta)+'</button>'; };
  return '<div class="pp-bl pp-fg"><div class="pp-h">'+schedaEsc(uiT("foglio.daMandare"))+'<i>PDF</i></div><div class="pp-fgb">'+
    FOGLI_TIPI.filter(function(t){ return t!=="me"; }).map(function(t){ return tasto(t, L[t]); }).join("")+'</div></div>'+
    '<div class="pp-bl pp-fg"><div class="pp-h">'+schedaEsc(uiT("foglio.solotuo"))+'</div><div class="pp-fgb pp-uno">'+tasto("me", uiT("foglio.perMeTasto"))+'</div></div>';
}
function fogliAnteprimaHtml(M, stato){
  var L=fogliTitoliUi(), en=(typeof I18N!=="undefined" && I18N.lang==="en"), h="";
  var app=function(t){ return uTxt(en ? (_docEnTrad(String(t))||String(t)) : String(t)); };   /* le righe fatte dall'app, nella lingua dell'app */
  var bl=function(t, righe){ if(righe.length) h+='<div class="pp-bl"><div class="pp-h">'+schedaEsc(t)+'</div>'+righe.join("")+'</div>'; };
  var rg=function(k, v){ return '<div class="pp-fr">'+(k?'<b>'+schedaEsc(k)+'</b> ':'')+schedaEsc(v)+'</div>'; };
  var coppia=function(t){ var c=fogliCoppia(t); return rg(c.k, c.v); };
  /* le voci da rileggere o fuori: il testo dell'utente com'è, le parole aggiunte dall'app (etichetta della nota, voce del palco) nella lingua dell'app */
  var voce=function(f){
    if(f.nota!==undefined) return (f.riga ? f.riga+" · " : "")+uiT("foglio.notaVoce")+": "+f.nota;
    var m=f.sez==="palco" ? /^([^:]+)(: [\s\S]*)$/.exec(f.testo) : null;
    return m ? app(m[1])+m[2] : f.testo;
  };
  h+='<div class="pp-fn">'+schedaEsc(M.tipo==="me" ? uiT("foglio.avvisoMe") : uiT("foglio.avvisoAltri"))+'</div>';
  if(M.titolo||M.data||M.luogo||M.ora) h+='<div class="pp-ft"><b>'+schedaEsc(M.titolo||L.evento)+'</b><span>'+schedaEsc([M.data, M.ora ? L.inizio+" "+M.ora : "", M.luogo].filter(Boolean).join(" · "))+'</span></div>';
  bl(M.tipo==="musicisti" ? L.convocazioni : L.orari, M.orari.map(function(r){ return rg([r.giorno, r.ora].filter(Boolean).join(" "), [r.generico ? L.pasto : r.cosa, r.chi, r.dove].filter(Boolean).join(" · ")); }));
  bl(fogliTitoloLogistica(M, L), M.logistica.map(function(c){ return rg(c.k, c.v); }));
  bl(L.chiporta, M.chiporta.map(function(c){ return rg(c.k, c.v); }));
  bl(L.pasti, M.pasti.map(coppia));
  M.sezioni.forEach(function(z){ bl(L.sez[z.sez]||z.sez, z.righe.map(coppia)); });
  M.materiali.forEach(function(z){
    bl(z.t==="Persone" ? L.persone : z.t==="Ascolti" ? L.ascolti : app(z.t), z.righe.map(function(r){
      return rg(r[0]==="Persone sul palco" ? L.personeSulPalco : r[0]==="Ascolti" ? L.ascolti : app(r[0]), app(r[1])); })
      .concat((z.mie||[]).map(function(r){ return rg(r[0], r[1]); })));
  });
  if(M.contattoRiga) bl(L.contatto, [rg(M.contattoRiga.k, M.contattoRiga.v)]);
  if(M.rileggere.length){
    h+='<div class="pp-bl pp-ril"><div class="pp-h">'+schedaEsc(uiT("foglio.rileggere"))+'<i>'+M.rileggere.length+'</i></div><div class="pp-fn">'+schedaEsc(uiT("foglio.rileggereAiuto"))+'</div>'+
      M.rileggere.map(function(f){ return '<label class="pp-chk"><input type="checkbox" data-fg="rimetti" data-k="'+schedaEsc(f.key)+'"'+(f.dentro?" checked":"")+'><span>'+schedaEsc(voce(f))+'</span></label>'; }).join("")+'</div>';
  }
  if(M.fuori.length){
    var motivi=[["chiarire", uiT("foglio.fuoriChiarire")], ["riservato", uiT("foglio.fuoriRiservato")], ["accorciata", uiT("foglio.fuoriAccorciata")], ["altro", uiT("foglio.fuoriAltro")]];
    h+='<details class="pp-fuori"'+(stato.apertoFuori?" open":"")+'><summary>'+schedaEsc(uiT("foglio.fuori",{n:M.fuori.length}))+'</summary>'+motivi.map(function(m){
      var l=M.fuori.filter(function(f){ return f.motivo===m[0]; });
      return l.length ? '<div class="pp-fm">'+schedaEsc(m[1])+' ('+l.length+')</div>'+l.map(function(f){ return rg("", voce(f)); }).join("") : "";
    }).join("")+'</details>';
  } else if(M.tipo!=="me" && !M.rileggere.some(function(f){ return !f.dentro; })) h+='<div class="pp-fn">'+schedaEsc(uiT("foglio.fuoriNiente"))+'</div>';
  if(M.tipo!=="me" && M.numeri.length){
    h+='<label class="pp-num"><span>'+schedaEsc(uiT("foglio.telefono"))+'</span><select data-fg="tel"><option value="">'+schedaEsc(uiT("foglio.nessunNumero"))+'</option>'+
      M.numeri.map(function(x){ return '<option value="'+schedaEsc(x.id)+'"'+(stato.tel===x.id?" selected":"")+'>'+schedaEsc([x.etichetta, x.nome, x.numero].filter(Boolean).join(" · "))+'</option>'; }).join("")+'</select></label>';
  }
  M.diversi.forEach(function(x){ h+='<div class="sc-av" role="status">'+schedaEsc(uiT("foglio.diverso",{voce:x.voce, scritto:x.scritto, disegno:x.disegno}))+'</div>'; });
  h+='<div class="pp-fa"><button type="button" class="sc-b sc-pri" data-sc="fg-scarica"'+(stato.inCorso||fogliVuoto(M)?" disabled":"")+'>'+schedaEsc(uiT("foglio.scarica"))+'</button></div>'+
    (stato.msg?'<div class="sc-av'+(stato.msg.ko?" sc-err":"")+'" role="status">'+schedaEsc(stato.msg.testo)+'</div>':'');
  return h;
}
