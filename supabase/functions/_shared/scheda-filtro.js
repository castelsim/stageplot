// deno-lint-ignore-file
// @ts-nocheck
/* GENERATO da `node build.mjs` (scripts/scheda-filtro.mjs) dai sorgenti dell'app: NON modificare questo file.
   È lo stesso filtro che gira nel browser (src/scheda-fogli.js e ciò che usa): una sola fonte per decidere che cosa esce verso altri. */
function schParentesiFonte(c){
  return /\b(font[ei]|WA|WhatsApp|e-?mail|mail|locandina|checklist|verbale|telefonata|chiamata|vocale)\b/i.test(c)
    || /[A-ZÀ-Ý][a-zà-ÿ]+,?\s+(?:il\s+)?\d{1,2}\/\d{1,2}/.test(c);
}
function schNotaInterna(c, quadra){
  return schParentesiFonte(c) || /\b(da\s+verificare|da\s+chiarire|dedotto|simone\s+il)\b/i.test(c) || (quadra && /\b(certo|scheda)\b/i.test(c));
}
function schToglieBlocchi(s){
  var out="", i=0, n=s.length;
  while(i<n){
    var ch=s.charAt(i), chiusa=ch==="("?")":ch==="["?"]":"";
    if(!chiusa){ out+=ch; i++; continue; }
    var liv=0, j=i, k;
    for(k=i;k<n;k++){ var c=s.charAt(k); if(c==="("||c==="[") liv++; else if(c===")"||c==="]"){ liv--; if(liv===0){ j=k; break; } } }
    if(liv!==0 || j===i){ out+=ch; i++; continue; }                       /* non bilanciata: lasciata */
    var dentro=s.slice(i+1,j), quadra=ch==="[";
    if(s.charAt(j)!==chiusa){ out+=ch; i++; continue; }
    if(schNotaInterna(dentro, quadra)) out=out.replace(/[ \t]+$/,"");
    else out+=ch+schToglieBlocchi(dentro)+s.charAt(j);
    i=j+1;
  }
  return out;
}
function schPulisci(s){
  s=schToglieBlocchi(String(s==null?"":s));
  s=s.replace(/\s*\bFont[ei]:[^\n]*?(?:\.(?=\s|$)|$)/gi, "");                                         /* frasi «Fonte: …» fino al punto (i punti dentro un dominio non chiudono) */
  s=s.replace(/\s*\b[A-ZÀ-Ý][a-zà-ÿ]+\s+il\s+\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\s*:?[^\n]*?(?:\.(?=\s|$)|$)/g, "");   /* «Nome il 17/12: …» fino al punto */
  s=s.replace(/\s+[—–-]\s*(?:font[ei]|WA|WhatsApp|e-?mail|mail|locandina|checklist|verbale|telefonata|chiamata|vocale)\b[^\n]*$/i, "");   /* «… — WA 21/12», «… — fonte …» in coda */
  s=s.replace(/\s*\b(?:DA VERIFICARE|DEDOTTO|CERTO)\b/g, "");                                            /* etichette di lavoro scritte in maiuscolo senza parentesi */
  return s.replace(/[ \t]{2,}/g," ").replace(/\s+([,.;:])/g,"$1").replace(/[,;:\s]+$/,"").trim();
}
var PIANO_FORME_APERTE=[
  {id:"A01",re:"\\bda chiarire\\b"},{id:"A02",re:"\\bda verificare\\b"},{id:"A03",re:"\\bda confermare\\b"},{id:"A04",re:"\\bda definire\\b"},
  {id:"A05",re:"\\bda sapere\\b"},{id:"A06",re:"\\bda decidere\\b"},{id:"A07",re:"\\bda firmare\\b"},{id:"A08",re:"\\bda scegliere\\b"},
  {id:"A09",re:"\\bnon arrivat\\w*"},{id:"A10",re:"\\bnon registrat\\w*"},{id:"A11",re:"\\bnon trovat\\w*"},{id:"A12",re:"\\bnon ancora\\b"},
  {id:"A13",re:"\\bnessuna fonte\\b"},{id:"A14",re:"\\bnessuna conferma\\b"},{id:"A15",re:"\\bin attesa\\b"},{id:"A16",re:"\\bdiscord\\w*"},
  {id:"A17",re:"\\btbc\\b"},{id:"A18",re:"\\bto be confirmed\\b"},{id:"A19",re:"\\btba\\b"},
  {id:"A20",re:"\\?\\s*(?:\\||$)"},
  {id:"A21",re:"\\boppure\\b"}
];
function pianoPiega(s){ return String(s==null?"":s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,""); }
function pianoStato(testo, cellaOra){
  /* «Discord» (l'app) e «Discordia» per intero non sono fonti discordi. L'MCP li segna ancora: allineare mcp-punti.ts dopo il 29/12. */
  var t=pianoPiega(testo).replace(/\bdiscord(ia)?\b/g,""), o=pianoPiega(cellaOra);
  return PIANO_FORME_APERTE.some(function(f){ return new RegExp(f.re).test(f.id==="A21"?o:t); }) ? "da_chiarire" : "chiaro";
}
var PIANO_FORME_IN_PIU=new RegExp([
  "\\bda (prenotare|fissare|chiedere)\\b", "\\bnon (e )?(confermat|detto)\\w*", "\\bnon ha (ancora )?confermato", "\\bnessuna (informazione|notizia)",
  "\\bnon (scritt|not|decis|dett|leggibil|definit)[aeio]\\b", "\\blo (dara|dira|fara sapere)\\b", "\\[(dedotto|da verificare)", 
  "\\bproposta\\b", "\\bdeve ancora\\b", "\\bstimat[oa]\\b",
  "~\\s*\\d{1,2}[:.]\\d\\d", "\\bcirca\\s+(le\\s+|alle\\s+)?\\d{1,2}[:.]\\d\\d", "\\d[:.]\\d\\d\\s+circa\\b",   /* «circa» conta se è attaccato a un orario */
  "\\b(info|informazion|dettagl|orari|ora|conferm)\\w* a seguire\\b"].join("|"));
var PIANO_FORME_ORA=/~|\bcirca\b|\ba seguire\b/;   /* solo nella cella Ora: «circa 22 min» di un tragitto non è un dubbio */
function pianoStatoPiano(testo, cellaOra){
  if(pianoStato(testo, cellaOra)==="da_chiarire") return "da_chiarire";
  var o=pianoPiega(cellaOra);
  return PIANO_FORME_IN_PIU.test(pianoPiega(testo)) || PIANO_FORME_IN_PIU.test(o) || PIANO_FORME_ORA.test(o) ? "da_chiarire" : "chiaro";
}
var PIANO_RE_GIORNO_SETT="(?:(?:lun(?:ed[iì])?|mar(?:ted[iì])?|mer(?:coled[iì])?|gio(?:ved[iì])?|ven(?:erd[iì])?|sab(?:ato)?|dom(?:enica)?|mon|tue|wed|thu|fri|sat|sun)(?:day)?\\.?,?\\s+)?";
function pianoOraPiano(cella){
  var r={giorno:"", ora:"", fine:"", quando:"", ord:""}, t=String(cella||"").trim();
  var g=new RegExp("^"+PIANO_RE_GIORNO_SETT+"(\\d{1,2})\\/(\\d{1,2})(?:\\/\\d{2,4})?(?:\\s*[,–—-])?\\s*","i").exec(t);
  if(g){ r.giorno=pianoDue(+g[1])+"/"+pianoDue(+g[2]); t=t.slice(g[0].length).trim(); }
  if(!t || /^[—–-]+$/.test(t)) return r;
  var scritta=t, netta="";
  t=t.replace(/^(\*\*|__)(.+)\1$/,"$2").replace(/(\d[:.]\d\d)\s*h(?=\.?$)/i,"$1").replace(/(\d)\.$/,"$1");   /* «**18:30**», «18:30h», «18:30.» sono ore nette */
  if(/\d\s*[ap]\.?m(?![a-zà-ÿ])/i.test(t)){ var p=pianoInizio(t); if(p && !p.cosa){ r.ora=p.ora; r.fine=p.fine; netta=p.ora; } }
  else {
    var H="([01]?\\d|2[0-3])", M="(?:[:.]([0-5]\\d))?";
    var o=new RegExp("^(dalle ore |alle ore |dalle |alle |ore |at |h\\.? ?)?"+H+M+"(\\s*(?:[-–—]|alle(?: ore)?)\\s*"+H+M+")?$","i").exec(t);
    var dalleTratto=o && /^dalle/i.test(o[1]||"") && /[-–—]/.test(o[4]||"");   /* «dalle 7:30-8:00» = un arrivo fra le due: non è una durata */
    if(o && !dalleTratto){ netta=pianoDue(+o[2])+":"+(o[3]||"00"); r.ora=netta; if(o[5]) r.fine=pianoDue(+o[5])+":"+(o[6]||"00"); }
  }
  if(!netta){
    r.quando=scritta;
    /* solo per il posto in giornata: «6:30 pm (TBC)» è la sera; «6:30-7:30 pm» prende il «pm» della seconda */
    var ap=/(?:^|[^\d\/.,:])(1[0-2]|0?[1-9])(?:[:.]([0-5]\d))?(?:\s*[-–—]\s*\d{1,2}(?:[:.]\d\d)?)?\s*([ap])\.?m(?![a-zà-ÿ])/i.exec(t);
    var x=/(?:^|[^\d\/.,])([01]?\d|2[0-4](?=[:.]00))[:.]([0-5]\d)(?![\d\/]|[.,]\d)/.exec(t);
    if(ap) r.ord=pianoDue(+ap[1]%12+(ap[3].toLowerCase()==="p"?12:0))+":"+(ap[2]||"00");
    else if(x) r.ord=pianoDue(+x[1])+":"+x[2];
  }
  return r;
}
function pianoDue(n){ return (n<10?"0":"")+n; }
function pianoOra(cella){
  var r={giorno:"", ora:"", fine:"", quando:""}, t=String(cella||"").trim();
  var g=/^(\d{1,2})\/(\d{1,2})(?:\/\d{2,4})?\s*/.exec(t);
  if(g){ r.giorno=pianoDue(+g[1])+"/"+pianoDue(+g[2]); t=t.slice(g[0].length); }
  var ap=/\d\s*[ap]\.?m(?![a-zà-ÿ])/i.test(t) && pianoInizio(t);   /* «4:30 pm», «4-6 pm» */
  var o=/(\d{1,2})[:.](\d{2})(?:\s*[-–]\s*(\d{1,2})[:.](\d{2}))?/.exec(t);
  if(ap){ r.ora=ap.ora; r.fine=ap.fine; }
  else if(o && pianoStato("", t)==="chiaro"){ r.ora=pianoDue(+o[1])+":"+o[2]; if(o[3]) r.fine=pianoDue(+o[3])+":"+o[4]; }
  else if(o){ r.ora=pianoDue(+o[1])+":"+o[2]; }
  else if(!/^[—–-]?$/.test(t) && pianoStato(t)==="chiaro") r.quando=t;
  return r;
}
function pianoInizio(riga){
  var t=String(riga).trim().replace(/^[-*•–—]\s+/,"");
  var ORA="(\\d{1,2})(?:([:.])(\\d{2}))?";
  var AP="(?:\\s*([ap])\\.?m(?![a-zà-ÿ])\\.?)?";   /* «4:30 pm», «9 a.m.» */
  var m=new RegExp("^((?:alle\\s+)?ore\\s+)?"+ORA+AP+"(?:\\s*[-–—]\\s*"+ORA+AP+")?(?![\\d/]|[.:]\\d)","i").exec(t);
  if(!m) return null;
  var buona=function(h,sep,min,ap){
    if(+h>23 || +(min||0)>59) return "";
    if(ap){ if(+h<1 || +h>12) return ""; return pianoDue(+h%12+(ap.toLowerCase()==="p"?12:0))+":"+(min||"00"); }
    if(!m[1] && (!sep || (sep==="." && +min%15))) return "";
    return pianoDue(+h)+":"+(min||"00");
  };
  var ora=buona(m[2],m[3],m[4],m[5]||m[9]), fine=m[6]?buona(m[6],m[7],m[8],m[9]):"";   /* «4-6 pm»: vale per tutte e due */
  if(!ora || (m[6] && !fine) || (m[9] && !m[5] && ora>fine)) return null;
  var resto=t.slice(m[0].length);
  if(resto && !/^[\s,;:–—·.)-]/.test(resto)) return null;
  resto=resto.replace(/^[\s,;:–—·.)-]+/,"");
  if(/^(o|oppure)\s|^\//i.test(resto)) return null;
  return {ora:ora, fine:fine, cosa:resto};
}
function pianoGiornata(testo, opz){
  var prudente=!!(opz && opz.prudente), stato=prudente?pianoStatoPiano:pianoStato;
  var out=[], col={ora:0, cosa:1, chi:2, dove:3, nota:4}, n=0;
  String(testo==null?"":testo).split("\n").forEach(function(riga){
    if(!riga.trim()) return;
    var celle=schedaCelle(riga), i=n++;
    if(!celle){ var p=pianoInizio(riga); out.push({giorno:"", ora:p?p.ora:"", fine:p?p.fine:"", quando:"", cosa:p?p.cosa:riga.trim().replace(/^[-*•]\s+/,""), chi:"", dove:"", stato:stato(riga), n:i}); return; }
    if(celle.every(function(c){ return /^:?-+:?$/.test(c)||c===""; })) return;
    var nomi=celle.map(function(c){ return c.toLowerCase(); });
    if((nomi[0]==="ora"||nomi[0]==="orario") && nomi.indexOf("cosa")>0){
      col={ora:0, cosa:nomi.indexOf("cosa"), chi:nomi.indexOf("chi"), dove:nomi.indexOf("dove"), nota:nomi.indexOf("nota")}; return;
    }
    var v=function(k){ return col[k]>=0 ? (celle[col[k]]||"") : ""; };
    var o=prudente?pianoOraPiano(v("ora")):pianoOra(v("ora"));
    out.push({giorno:o.giorno, ora:o.ora, fine:o.fine, quando:o.quando, cosa:v("cosa"), chi:v("chi"), dove:v("dove"), stato:stato(riga, v("ora")), ord:o.ord||"", n:i});
    if(prudente && v("nota")) out[out.length-1].appunto=v("nota");   /* la colonna Nota: la Giornata la mostra quando non ci sono chi e dove */
    /* tutte le colonne che non sono ora, cosa, chi e dove («Note», «Cosa portare»…): la pagina unica le scrive sotto la riga */
    if(prudente) out[out.length-1].extra=celle.filter(function(c,i){ return c && i!==col.ora && i!==col.cosa && i!==col.chi && i!==col.dove; });
  });
  /* capodanno: se ci sono mesi di fine anno e di inizio anno, gennaio e febbraio vengono dopo dicembre */
  var mesi=out.map(function(r){ return r.giorno?+r.giorno.slice(3):0; });
  var giro=mesi.some(function(m){ return m>=11; }) && mesi.some(function(m){ return m===1||m===2; });
  /* prima si guarda quali giorni hanno una sera: così il posto di un'ora piccola non dipende da quando la riga è stata scritta */
  var giorno="", ore={}, sera={};   /* ore[giorno] = l'ultima ora letta in quel giorno: la riga senza ora si mette lì */
  out.forEach(function(r){
    if(r.giorno){ var m=+r.giorno.slice(3); if(giro && m<=2) m+=12; giorno=pianoDue(m)+r.giorno.slice(0,2); }
    r.g=giorno; if((r.ora||r.ord||"")>="18:00") sera[giorno]=true;
  });
  out.forEach(function(r){
    var giorno=r.g, h=r.ora||r.ord||"";
    delete r.g;
    /* dopo mezzanotte: prima delle 5, in un giorno che ha una sera, è la coda della stessa serata («00:30 smontaggio»); «05:30 partenza» è la mattina */
    r.dopo=prudente && !!h && h<"05:00" && !!sera[giorno];
    if(h && !r.dopo) ore[giorno]=h;
    r.chiave=giorno+" "+(h?(r.dopo?pianoDue(+h.slice(0,2)+24)+h.slice(2):h):(ore[giorno]||""));
  });
  /* il giorno scritto in una riga vale per quelle senza giorno che seguono (per l'intestazione) */
  var ultimo=""; out.forEach(function(r){ if(r.giorno) ultimo=r.giorno; else r.giorno=ultimo; });
  out.sort(function(a,b){ return a.chiave<b.chiave?-1:a.chiave>b.chiave?1:a.n-b.n; });
  out.forEach(function(r){ delete r.chiave; if(!prudente){ delete r.ord; delete r.dopo; } });
  return out;
}
function pianoVoci(testo){
  var out=[];
  String(testo==null?"":testo).split("\n").forEach(function(riga){
    var r=riga.trim(); if(!r) return;
    var p=r.replace(/^[-*•]\s+/,""), m=/^([^:|]{1,60}):(?:\s+(.*))?$/.exec(p);
    out.push({etichetta:m?m[1].trim():"", testo:m?String(m[2]||"").trim():p, stato:pianoStatoPiano(p), n:out.length});
  });
  return out;
}
var PIANO_PASTI=/\b(pranzo|cena|colazione|merenda|pasti|pasto|catering|buffet|spuntino|rinfresco|ristorante|brunch|aperitivo|lunch|dinner|breakfast|snack|meals?)\b/;
function fogliNorm(t){
  return String(t==null?"":t).replace(/[\uff01-\uff5e]/g,function(c){ return String.fromCharCode(c.charCodeAt(0)-65248); }).replace(/[\u00a0\u2007\u202f\u3000]/g," ")
    .replace(/[\u00ad\u200b-\u200f\u2060-\u2064\ufeff]/g,"").replace(/[\ud800-\udbff][\udc00-\udfff]|[\u2600-\u27bf\ufe0f]/g,"");
}
function fogliTratti(t){ return String(t).replace(/[\u2010-\u2015\u2212]/g,"-").replace(/(\d)\s?\u00b7\s?(?=\d)/g,"$1-"); }
var FOGLI_VIE=[
  /\b(?:[Vv]ia|[Vv]iale|[Pp]iazza|[Pp]iazzale|[Cc]orso|[Ll]argo|[Vv]icolo|[Ss]trada|[Cc]ontr(?:à|ada)|[Bb]orgo|[Cc]alle|[Rr]iva)\s+(?:(?:del|della|dei|degli|delle|dello|di|de|d['’]|San|Santa|S\.)\s*)*(?:[A-ZÀ-Ý][A-Za-zÀ-ÿ'’.]*|\d{1,2}°?(?=\s+[A-ZÀ-Ý]))(?:\s+(?:(?:del|della|dei|degli|delle|di|e|d['’])\s*)?[A-ZÀ-Ý][A-Za-zÀ-ÿ'’.]*){0,4}(?:\s*,\s*|\s+)(?:n\.?\s*)?\d{1,4}(?:\/[A-Za-z0-9]{1,3}|[A-Za-z])?(?![A-Za-z0-9])/g,
  /\b\d{1,4}\s+(?:[A-Z][a-z]+\s+){1,4}(?:Street|Road|Avenue|Square|Lane|St\.|Rd\.)/g
];
function fogliSenzaVie(t){ return FOGLI_VIE.reduce(function(s,re){ return s.replace(re," § "); }, String(t)); }
function fogliSenzaOrari(t){
  var tempo="(?:h)?(?:[01]?\\d|2[0-4])[:.h][0-5]\\d", data="(?:(?:0?[1-9]|[12]\\d|3[01])[\\/.\\-](?:0?[1-9]|1[0-2])(?:[\\/.\\-](?:20)?\\d\\d)?|\\d{4}-\\d{2}-\\d{2}|(?:19|20)\\d\\d[\\/\\-](?:19|20)?\\d\\d)";
  var uno="(?:"+tempo+"|"+data+")", intero=new RegExp("^\\(?"+uno+"(?:[-\\/]"+uno+")*[)\\],.;:]?$","i");
  return String(t).replace(/\b(altezz[ae]|alzat[ae]|heights?)\b(\s*[:=]?\s*(1\d\d|\d{1,2})(?!\d)\s*[,;\/\-]?){2,}/gi," | ").replace(/\b(canali|channels?)\b(\s*[:=]?\s*\d{1,2}(?!\d)\s*[,;\/\-]?){2,}/gi," | ")
    .replace(/\b\d{4}\s?-\s?\d{4}\s?K\b/g," | ").replace(/\b\d{1,2}[.,]\d{4,}\s*,\s*\d{1,3}[.,]\d{4,}\b/g," | ")   /* kelvin e coordinate */
    .split(/\s+/).map(function(p){ return intero.test(p) ? "|" : p; }).join(" ");
}
var FOGLI_DECINE="(?:(?:venti|trenta|quaranta|cinquanta|sessanta|settanta|ottanta|novanta)(?:due|tre|quattro|cinque|sei|sette|nove)?|(?:vent|trent|quarant|cinquant|sessant|settant|ottant|novant)(?:uno|otto))";
var FOGLI_GRANDI="(?:dieci|undici|dodici|tredici|quattordici|quindici|sedici|diciassette|diciotto|diciannove|"+FOGLI_DECINE+"|(?:due|tre|quattro|cinque|sei|sette|otto|nove)?cento[a-z]*|mille|(?:due|tre|quattro|cinque|sei|sette|otto|nove)mila[a-z]*)";
function fogliHaNumero(t){ return /\d/.test(t) || new RegExp("\\b(?:due|tre|quattro|cinque|sei|sette|otto|nove|"+FOGLI_GRANDI+")\\b","i").test(t); }
function fogliSenzaCap(t){ return fogliSenzaVie(t).replace(/§\s*[,\-]?\s*\d{5}(?=\s+[A-ZÀ-Ý])/g," § "); }
function fogliHaTelefono(t){
  if(/(^|\D)\d{3}\s?[x×]\s?\d{3}\s?[x×]\s?\d{3,4}(?!\d)/i.test(t)) return true;   /* «347x111x2233» non è una misura */
  return (fogliSenzaOrari(fogliSenzaCap(fogliTratti(t))).match(/\+?\(?\d(?:[\d .,\-\/()]*\d)?/g)||[]).some(function(x){ return x.replace(/\D/g,"").length>=7; });
}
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
function fogliSenzaPaga(riga, pdf){
  var r=String(riga); if(!/^\s*(?:[-*•]\s+)?[^:]{2,60}:/.test(r)) return r;
  var n=r.replace(/([:,])\s+paga\s+([^\d,;:|·?()\n]*?[^\d,;:|·?()\n—–\s])(?=\s*(?:;|$|\s[—–]\s*(?:da [a-z]+(?:are|ere|ire)\b|tbc\b|tba\b|font[ei]\b|WA\b|whatsapp\b|e-?mail\b|mail\b|telefonata\b|chiamata\b|vocale\b)))/gi, function(tutto, segno, chi){
    if(/\b(solo|soli|sole|only)\b|\b(per|for)\s+(the\s+|il\s+|la\s+|i\s+|gli\s+|le\s+|tutt[ie]\s+)*(tecnic|orchestr|cor[oi]\b|musici(st|an)|band|crew|cast|artist|cantant|all\b|tutt)|\b(spostat|annullat|rinviat|sospes|cancellat|cancelled|moved)/i.test(chi) || (!pdf && fogliSoldi(chi))) return tutto;
    return (segno===":" ? ":" : "")+((fogliIncerto(chi) || /\b(credo|penso|forse|probabil\w*|maybe|probably|perhaps|da sentire|non (e |è )?confermat\w*)/i.test(chi)) ? (segno===":" ? "" : ",")+" da chiarire" : "");
  });
  if(n===r) return r;
  return n.replace(/^([^:]{2,60}:)\s*;\s*/, "$1 ").replace(/^([^:]{2,60}:)\s*$/, "$1 da chiarire");
}
function fogliNumeroVago(riga){
  var x=String(riga).replace(/^[^:]{2,60}:\s*/,"").replace(/^\d{1,2}:\d{2}(\s*[-–]\s*\d{1,2}:\d{2})?(?=\s*([,;]|$))/,"").replace(/\b\d{1,3} (persone|persona|pasti|coperti)\b/g,"");
  return /\d/.test(x) || /\b(una?|uno|due|tre|quattro|cinque|sei|sette|otto|nove|dieci|undici|dodici|tredici|quattordici|quindici|sedici|diciassette|diciotto|diciannove|(vent|trent|quarant|cinquant|sessant|settant|ottant|novant)[a-z]+|[a-z]*cent(o|i)[a-z]*|mille|[a-z]*mila|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|[a-z]+teen|(twen|thir|for|fif|six|seven|eigh|nine)ty|hundred|thousand)\b/i.test(x);
}
function fogliPastoDubbio(t){ return /\b(senza|niente|no|non|in bianco|speciale|special|without)(?![a-zà-ÿ])/i.test(t); }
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
function fogliGiudica(grezzo, pulito, opz){
  var t=fogliNorm(pulito===undefined ? schPulisci(grezzo) : pulito);
  if(fogliRiservato(t, opz)) return "riservato";
  if(fogliIncerto(grezzo)) return "chiarire";
  if(opz && opz.titolo) return (/\b(riservat\w*|annullat\w*|spostat\w*|rinviat\w*|sospes\w*|cancellat\w*)\b/i.test(t) || /\d/.test(fogliSenzaSicure(t, opz))) ? "rileggere" : "";
  return (fogliSpia(t) || fogliPortaDubbia(t) || /\d/.test(fogliSenzaSicure(t, opz))) ? "rileggere" : "";
}
function fogliSeparatore(c){ return !!c && c.length>0 && c.every(function(x){ return x===""||/^:?-{2,}:?$/.test(x); }) && c.some(Boolean); }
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
function dataIsoValida(v){
  if(typeof v!=="string") return "";
  var m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(v); if(!m) return "";
  var y=+m[1], mo=+m[2], g=+m[3], d=new Date(y,mo-1,g);
  return (d.getFullYear()===y && d.getMonth()===mo-1 && d.getDate()===g) ? v : "";
}
function schedaCelle(riga){
  var r=String(riga==null?"":riga).trim();
  if(r.length<2||r.charAt(0)!=="|"||r.charAt(r.length-1)!=="|") return null;
  return r.slice(1,-1).replace(/\\\|/g,"\u0001").split("|").map(function(c){ return c.replace(/\u0001/g,"|").trim(); });
}
export { fogliGiudica, fogliRiservato, fogliNorm, fogliRighe, fogliSenzaPaga, fogliNumeroVago, schPulisci, schedaCelle, pianoGiornata, pianoOraPiano, pianoVoci, pianoStato, dataIsoValida, PIANO_PASTI };
