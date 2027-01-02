// deno-lint-ignore-file
// @ts-nocheck
/* GENERATO da `node build.mjs` (scripts/scheda-filtro.mjs) dai sorgenti dell'app: NON modificare questo file.
   Le regole della giornata pronta (src/scheda-pronta.js, catalogo src/giornata-voci.json), identiche a quelle del sito. */
function uiT(k){ return k; }
function uiNome(k){ return k; }
function bar(cx,cy,w,d,cls,rx){ return '<rect class="'+(cls||'ic')+'" x="'+(cx-w/2)+'" y="'+(cy-d/2)+'" width="'+w+'" height="'+d+'" rx="'+(rx==null?3:rx)+'"/>'; }
var POSTAZ = {
  vlnpost:{s:[100,115], dbl:[175,115], sep:90}, violapost:{s:[100,115], dbl:[175,115], sep:90},
  violoncello:{s:[110,160], dbl:[205,160], sep:110}, contrabbasso:{s:[150,195], dbl:[300,195], sep:160},
  corno:{s:[95,105], dbl:[170,105], sep:90}, tromba:{s:[95,105], dbl:[170,105], sep:90},
  trombone:{s:[95,112], dbl:[175,112], sep:90}, tuba:{s:[95,105], dbl:[170,105], sep:90},
  flauto:{s:[95,105], dbl:[170,105], sep:90}, oboe:{s:[95,105], dbl:[170,105], sep:90},
  clarinetto:{s:[95,105], dbl:[170,105], sep:90}, fagotto:{s:[95,110], dbl:[175,110], sep:90},
  saxalto:{s:[95,105], dbl:[175,105], sep:90}, saxtenore:{s:[100,108], dbl:[185,108], sep:90}, saxbaritono:{s:[105,112], dbl:[195,112], sep:90}
};
var DOUBLE_TYPES = {
  vln1x2:{kind:"vln1", dbl:[175,115], sep:90}, vln2x2:{kind:"vln2", dbl:[175,115], sep:90},
  violax2:{kind:"vla", dbl:[175,115], sep:90}, cellix2:{kind:"vc", dbl:[205,130], sep:110},
  cbx2:{kind:"cb", dbl:[260,140], sep:140}, archi2leggio:{kind:"vln1", dbl:[175,115], sep:90}
};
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
var SCH_GIORNI=["domenica","lunedì","martedì","mercoledì","giovedì","venerdì","sabato"];
function schInfo(sc, ev){
  ev=ev||{};
  var o={titolo:"", data:"", dataIso:"", giorno:"", ora:"", luogo:"", luogoBreve:"", citta:""}, extra="";
  String(sc.info||"").split("\n").forEach(function(r){
    var m=/^\s*([A-Za-zÀ-ÿ ]{2,20}):\s*(.+)$/.exec(r); if(!m) return;
    var k=m[1].toLowerCase().trim(), v=m[2].trim();
    if((k==="evento"||k==="titolo") && !o.titolo) o.titolo=schPulisci(v);
    else if(k==="data" && !o.data){
      var d=/(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(v);
      if(d){ o.dataIso=d[3]+"-"+("0"+d[2]).slice(-2)+"-"+("0"+d[1]).slice(-2); o.data=("0"+d[1]).slice(-2)+"/"+("0"+d[2]).slice(-2)+"/"+d[3]; }
      var g=/\(([a-zà-ÿ]+)\)/i.exec(v); if(g) extra=g[1].toLowerCase();
    }
    else if(k==="ora" && !o.ora){ var h=/(\d{1,2})[:.](\d{2})/.exec(v); if(h) o.ora=("0"+h[1]).slice(-2)+":"+h[2]; }
    else if(k==="luogo" && !o.luogo) o.luogo=schPulisci(v);
  });
  if(!o.titolo) o.titolo=schPulisci(ev.titolo||"");
  if(!o.luogo) o.luogo=schPulisci(ev.luogo||"");
  if(!o.dataIso && /^\d{4}-\d{2}-\d{2}$/.test(ev.evDate||"")){ var e=ev.evDate.split("-"); o.dataIso=ev.evDate; o.data=e[2]+"/"+e[1]+"/"+e[0]; }
  if(!o.ora && /^\d{1,2}[:.]\d{2}$/.test(ev.evTime||"")) o.ora=ev.evTime.replace(".",":");
  if(o.dataIso){
    var dt=new Date(o.dataIso+"T12:00:00Z");
    o.giorno=extra||(isNaN(dt.getTime())?"":SCH_GIORNI[dt.getUTCDay()]);
  }
  var cap=/\b\d{5}\s+([A-Za-zÀ-ÿ' ]+?)\s*(?:\(|,|$)/.exec(o.luogo);
  o.citta=cap?cap[1].trim():"";
  o.luogoBreve=o.luogo.split(",")[0].trim();
  return o;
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
function pianoVoci(testo){
  var out=[];
  String(testo==null?"":testo).split("\n").forEach(function(riga){
    var r=riga.trim(); if(!r) return;
    var p=r.replace(/^[-*•]\s+/,""), m=/^([^:|]{1,60}):(?:\s+(.*))?$/.exec(p);
    out.push({etichetta:m?m[1].trim():"", testo:m?String(m[2]||"").trim():p, stato:pianoStatoPiano(p), n:out.length});
  });
  return out;
}
function pianoTel(testo){
  var re=/\+?\d(?:[ .\-]?\d){7,14}(?!\d)/g, t=String(testo||""), m;   /* il numero oscurato ha 4 cifre: non arriva alle 8 richieste */
  while((m=re.exec(t))){
    var x=m[0];
    if(/^\d{1,2}[.\-]\d{1,2}[.\-]\d{2,4}$/.test(x) || !/^[+03]/.test(x)) continue;
    return x.replace(/[^\d+]/g,"");
  }
  return "";
}
function pianoOreIn(testo){
  var re=/(?:^|[^\d\/.,])([01]?\d|2[0-3])[:.]([0-5]\d)(?![\d\/]|[.,]\d)/g, out=[], m;
  while((m=re.exec(testo))){ out.push(pianoDue(+m[1])+":"+m[2]); re.lastIndex=m.index+m[0].length-1; }
  return out;
}
function pianoData(infoTesto, evDate){
  var sc=schInfo({info:String(infoTesto||"")}, {}).dataIso, doc=dataIsoValida(evDate);
  if(sc && doc && sc!==doc) return "";
  return dataIsoValida(sc)||doc;
}
function pianoGiorni(iso, oggi){
  if(!dataIsoValida(iso) || !dataIsoValida(oggi)) return null;
  var n=Math.round((Date.parse(iso+"T00:00:00Z")-Date.parse(oggi+"T00:00:00Z"))/86400000);
  return n<0?null:n;
}
function pianoPastiLetti(voci){
  var fermo=false;
  voci.forEach(function(v){
    if(v.etichetta){ if(!v.testo) fermo=true; return; }
    var s=v.testo.replace(/^[-*•]\s+/,""), n=pianoNaturale(s), m;
    if(!fermo && n && n.pasto){ m=pianoVoci(n.pasto)[0]; v.letto={etichetta:m.etichetta, testo:m.testo, stato:v.stato}; return; }
    m=/^((?:[01]?\d|2[0-3]):[0-5]\d)\s+(\d{1,3}\s+(?:persone|pax|coperti|people)(?![a-z]).*)$/i.exec(s);
    if(!fermo && m){ v.letto={etichetta:"Pasto", testo:("0"+m[1]).slice(-5)+", "+m[2], stato:v.stato}; return; }
    fermo=true;
  });
  return voci;
}
var PIANO_PASTI=/\b(pranzo|cena|colazione|merenda|pasti|pasto|catering|buffet|spuntino|rinfresco|ristorante|brunch|aperitivo|lunch|dinner|breakfast|snack|meals?)\b/;
var PIANO_MAX=20000, PIANO_MAX_ORARI=60;   /* i limiti di scheda_aggiorna (sch_errori, 0117) */
function pianoOraTesto(p){ return p.ora+(p.fine?"-"+p.fine:""); }
var PIANO_V_PASTO="(?:pranzo|cena|colazione|merenda|catering|buffet|spuntino|rinfresco|brunch|aperitivo|lunch|dinner|breakfast|snack|meals?|pasto|pasti)";
var PIANO_V_ALTRO="(?:prove|prova generale|prova|sound ?check|line check|ritrovo|partenza|arrivo|carico|scarico|concerto|spettacolo|apertura porte|apertura|porte|inizio|fine|montaggio|smontaggio|convocazione|briefing|rehearsals?|call|departure|arrival|load[ -]?in|load[ -]?out|get[ -]?in|get[ -]?out|doors|show|concert|set[ -]?up)";
var PIANO_V_DI="(?:orchestra|band|coro|cantanti|artisti|musicisti|tecnici|staff|crew|service|produzione|troupe|ballerini|solisti|direttore|volontari|ospiti|gala|technicians|choir|singers|musicians|cast|team|tutti)";
var PIANO_V_GRUPPO="(?:\\s+(?:(?:e|and|&|\\+)\\s+)?(?:(?:di|dei|degli|del|della|delle|for|the)\\s+)?"+PIANO_V_DI+"(?![a-zà-ÿ]))*";
var PIANO_V_FINE="(?![a-zà-ÿ0-9])";
var PIANO_V_QUANDO={pranzo:[11,15], lunch:[11,15], cena:[17,23], dinner:[17,23], colazione:[6,11], breakfast:[6,11], merenda:[15,18], brunch:[9,14], aperitivo:[11,21], catering:[9,23], buffet:[9,23], spuntino:[9,23], rinfresco:[9,23], snack:[9,23]};
function pianoVOra(t){
  var m=/^(2[0-3]|[01]?\d)(?!\d)(?:([:.])([0-5]\d)| (00|15|30|45)(?!\d))?(?:\s*([ap])\.?m(?![a-zà-ÿ])\.?)?/i.exec(t), h, min;
  var c=/^([01]\d|2[0-3])(00|15|30|45)(?!\d)/.exec(t);
  if(c) return {ora:c[1]+":"+c[2], netta:true, punto:true, quattro:true, ap:false, h:+c[1], lungo:c[0].length};
  if(!m) return null;
  h=+m[1]; min=m[3]||m[4]||"00"; if(m[2]==="." && +min%15) return null;
  if(m[5]){ if(h<1||h>12) return null; h=h%12+(m[5].toLowerCase()==="p"?12:0); }
  return {ora:pianoDue(h)+":"+min, netta:!!(m[2]||m[4]||m[5]), punto:!!(m[2]==="."||m[4]), ap:!!m[5], h:h, lungo:m[0].length};
}
function pianoVPlausibile(parola, h){ var f=PIANO_V_QUANDO[parola]; return f ? h>=f[0] && h<=f[1] : !new RegExp("^"+PIANO_V_PASTO+"$").test(parola) && h>=7; }
function pianoVOraBuona(parola, o, ore){
  if(o.ap) return true;
  if(o.quattro && /^(catering|buffet|rinfresco)$/.test(parola)) return false;   /* «catering 1500» può essere un importo */
  if(PIANO_V_QUANDO[parola]) return pianoVPlausibile(parola, o.h);
  /* «soundcheck 4:30» è quasi sempre il pomeriggio: di notte solo chi parte, smonta o si ritrova presto */
  if(o.h<7 && !/^(partenza|departure|smontaggio|load[ -]?out|get[ -]?out)$/.test(parola) && !(o.h>=5 && o.netta && /^(ritrovo|arrivo|arrival|carico)$/.test(parola))) return false;
  if(/^(concerto|spettacolo|show|concert|doors|porte|apertura|apertura porte|inizio|fine)$/.test(parola) && o.h<13) return /^(show|concert|doors)$/.test(parola) ? false : !!(ore || (o.netta && o.h>=10));
  return o.netta || ore || o.h>=7;
}
var PIANO_V_DOPO=new RegExp("(?:^|[^a-z])(?:"+PIANO_V_PASTO+"|"+PIANO_V_ALTRO+")(?![a-z0-9])");
var PIANO_V_PAROLE_DUBBIE=/(?:^|[^a-z])(?:non|forse|circa|verso|annullat\w*|saltat\w*|chiamare|chiama|telefonare|totale|rimast\w*|oggi|domani|dopodomani|ieri|lunedi|martedi|mercoledi|giovedi|venerdi|sabato|domenica|today|tomorrow|yesterday|monday|tuesday|wednesday|thursday|friday|saturday|sunday)(?![a-z])/;
function pianoVDubbio(resto, o){
  var r=pianoPiega(resto);
  return /^\s*(?:\?|[-\/]\s*\d|(?:e|o|oppure|and|or|to|fino|alle|meno)(?![a-z])|€|\$|£|(?:euro|persone|posti|sedie|pax|coperti)(?![a-z]))/.test(r)
    || /^,\d/.test(r) || /\d\s*[ap]\.?m(?![a-z])/.test(r) || new RegExp("(?:^|[^a-z])"+PIANO_V_DI+"\\s+\\d").test(r) || /\d{1,2}[:.]\d\d|(?:^|[^a-z])(?:alle|ore)\s+\d/.test(r) || PIANO_V_DOPO.test(r)
    || (!o.netta && o.h<=12 && /(?:^|[^a-z])(?:sera|pomeriggio|notte|stasera|evening|afternoon|night|tonight)(?![a-z])/.test(r));
}
function pianoVNaturale(t){
  var o, m, q, parola, resto, testa;
  if(PIANO_V_PAROLE_DUBBIE.test(pianoPiega(t))) return null;
  /* 1) prima l'ora: «19 cena», «16 00 prove», «1600 prove» */
  o=pianoVOra(t);
  if(o){
    m=new RegExp("^\\s+("+PIANO_V_PASTO+"|"+PIANO_V_ALTRO+")"+PIANO_V_FINE+PIANO_V_GRUPPO,"i").exec(t.slice(o.lungo)); if(!m) return null;
    parola=pianoPiega(m[1]); resto=t.slice(o.lungo+m[0].length);
    if(!o.netta && /^(pasto|pasti|meals?)$/.test(parola)) return null;   /* «12 pasti» è un conto */
    var plurale=/^(prove|porte|doors|rehearsals)$/.test(parola);
    if(PIANO_V_QUANDO[parola] ? !pianoVPlausibile(parola, o.h) : plurale ? !o.netta && (o.h<13 || !/^\s*(?:$|[,;(])/.test(resto)) : !pianoVOraBuona(parola, o)) return null;
    /* col numero nudo, dopo la parola c'è solo la fine, un segno o un posto */
    if(!o.netta && !(/^\s*(?:$|[,;:(])/.test(resto) || /^\s*da (?:confermare|chiarire|definire|prenotare|verificare)(?![a-z])/i.test(resto) || ORARI_RE_DOVE.test(resto.trim()))) return null;
    return pianoVDubbio(resto, o) ? null : {ora:o.ora, cosa:t.slice(o.lungo).trim()};
  }
  /* 2) prima la parola: «cena 19», «pranzo alle 13», «concerto ore 21», «lunch at 1» */
  m=new RegExp("^("+PIANO_V_PASTO+"|"+PIANO_V_ALTRO+")"+PIANO_V_FINE+PIANO_V_GRUPPO,"i").exec(t); if(!m) return null;
  parola=pianoPiega(m[1]); testa=m[0]; resto=t.slice(testa.length);
  q=/(^|\s)(alle ore|alle|ore|at|h\.?)\s*(?=\d)/i.exec(resto);
  if(q){
    /* fra la parola e «alle» ci sta solo un posto o «per 21 persone»: «in sala, cena alle 20» è un'altra cosa */
    var pre=resto.slice(0,q.index).trim();
    if(pre && !(/^(?:per|for)\s+\d{1,3}\s+(?:persone|persona|pax|coperti|people|guests)$/i.test(pre) || (ORARI_RE_DOVE.test(pre) && !/[,;\d:]/.test(pre) && !PIANO_V_DOPO.test(pianoPiega(pre))))) return null;
    o=pianoVOra(resto.slice(q.index+q[0].length)); if(!o) return null;
    var segno=q[2].toLowerCase(), ore=segno==="ore" || segno.charAt(0)==="h";
    var coda=resto.slice(q.index+q[0].length+o.lungo);
    /* «lunch at 1», «dinner at 8»: in inglese è il pomeriggio; in italiano «cena alle 8» resta un dubbio */
    if(/^(lunch|dinner)$/.test(parola) && segno==="at" && !o.netta && !pianoVPlausibile(parola, o.h) && o.h<=11 && pianoVPlausibile(parola, o.h+12)) o={ora:pianoDue(o.h+12)+":00", netta:false, ap:false, h:o.h+12, lungo:o.lungo};
    else if(!pianoVOraBuona(parola, o, ore)) return null;
    /* «dinner at 21 Club», «lunch at 1 Demo Road»: un numero, non un'ora */
    if(segno==="at" && !o.ap && !/^\s*(?:$|[,;(]|(?:in|for|with|on|at)\s)/i.test(coda)) return null;
    if(/^[a-zà-ÿ\d]/i.test(coda) || pianoVDubbio(coda, o)) return null;
    return {ora:o.ora, cosa:(testa+" "+pre+" "+coda.trim()).replace(/ {2,}/g," ").replace(/ ([,;])/g,"$1").trim()};
  }
  /* senza «alle/ore»: il numero sta subito dopo e chiude la riga (o la segue una virgola) */
  m=/^\s+(?=\d)/.exec(resto); if(!m) return null;
  o=pianoVOra(resto.slice(m[0].length)); if(!o || !pianoVOraBuona(parola, o)) return null;
  /* «montaggio tecnici 12»: con un gruppo in mezzo il numero nudo di ciò che non è un pasto è un dubbio */
  if(!o.netta && !PIANO_V_QUANDO[parola] && testa.length>m.input.length-resto.length && testa.toLowerCase()!==parola) return null;
  var dopo=resto.slice(m[0].length+o.lungo);
  if(!(/^\s*(?:$|[,;(]|[-–—]\s+\D)/.test(dopo) || (o.netta && !o.punto && /^\s/.test(dopo))) || pianoVDubbio(dopo, o)) return null;
  return {ora:o.ora, cosa:(testa+dopo).trim()};
}
var PIANO_V_NON_PASTO=/(?:^|[^a-z])(?:break|pausa|puntament\w*|^(?:luci|lights?)|accordatur\w*|tuning|change ?over|cambio (?:palco|scena|set|tavoli)|allest\w*|arriva\w*|arrives?|poi|prima|dopo|al termine|then|after|before|chius\w*|closed|riunion\w*|meeting|intervist\w*|foto|photos?|riprese)(?![a-z])|(?:^|\s)(?:arrivo|apert[oaie]|open)(?![a-z])|a leggio|sul palco|\d{1,2}[:.]\d\d|\?/;
function pianoVPasto(ora, cosa){
  var m=new RegExp("^(?:"+PIANO_V_DI+"\\s+)?("+PIANO_V_PASTO+")"+PIANO_V_FINE+PIANO_V_GRUPPO,"i").exec(cosa); if(!m || m[0].length>60) return null;
  var fascia=PIANO_V_QUANDO[pianoPiega(m[1])]; if(fascia && (+ora.slice(0,2)<fascia[0] || +ora.slice(0,2)>fascia[1])) return null;
  var coda=cosa.slice(m[0].length); if(/^-\S/.test(coda)) return null;   /* «cena-buffet» è una parola sola */
  var resto=coda.replace(/^[\s:,;.·–—-]+/,""), p=pianoPiega(resto); if(PIANO_V_DOPO.test(p) || PIANO_V_NON_PASTO.test(p)) return null;
  var etic=m[0], testo=ora+(resto ? (resto.charAt(0)==="(" ? " " : ", ")+resto : ""), riga=etic+": "+testo;
  if(!giornataPasto({etichetta:etic, testo:testo, stato:pianoStatoPiano(riga)})) return null;
  return riga;
}
function pianoNaturale(t){
  var p=pianoInizio(t), n=p ? {ora:pianoOraTesto(p), cosa:p.cosa} : t.length<=200 ? pianoVNaturale(t) : null;
  if(n) n.pasto=t.length<=200 ? pianoVPasto(n.ora, n.cosa) : null;
  return n;
}
function pianoColonne(testo){
  var col={ora:0, cosa:1, chi:2, dove:3, nota:4};
  var righe=String(testo==null?"":testo).split("\n");
  for(var i=0;i<righe.length;i++){
    var c=schedaCelle(righe[i]); if(!c) continue;
    var n=c.map(function(x){ return x.toLowerCase(); });
    if((n[0]==="ora"||n[0]==="orario") && n.indexOf("cosa")>0) col={ora:0, cosa:n.indexOf("cosa"), chi:n.indexOf("chi"), dove:n.indexOf("dove"), nota:n.indexOf("nota")};
    break;
  }
  return col;
}
function pianoPezzi(riga){ var m=/^(\s*(?:[-*•]\s+)?)([\s\S]*?)(\s*)$/.exec(String(riga)); return {pre:m[1], corpo:m[2], post:m[3]}; }
var PIANO_RE_ETIC=/^([^:|]{1,60}):(?:(\s+)([\s\S]*))?$/;
function pianoCampi(sez, riga, col){
  if(sez==="convocazioni"){
    var c=schedaCelle(riga);
    if(c){
      var k=col||pianoColonne(""), v=function(n){ return k[n]>=0 ? (c[k[n]]||"") : ""; };
      return {tipo:"tab", col:k, campi:{ora:v("ora"), cosa:v("cosa"), chi:v("chi"), dove:v("dove"), nota:v("nota")}};
    }
    return {tipo:"libera", col:null, campi:{riga:pianoPezzi(riga).corpo}};
  }
  var corpo=pianoPezzi(riga).corpo, m=PIANO_RE_ETIC.exec(corpo);
  return {tipo:"etic", col:null, campi:{etichetta:m?m[1].trim():"", testo:m?String(m[3]||"").trim():corpo}};
}
function pianoUnaRiga(v){ return String(v==null?"":v).replace(/[\r\n]+/g," ").trim(); }
function pianoRigaModifica(riga, c, campi){
  var cambiati=Object.keys(campi).filter(function(k){ return pianoUnaRiga(campi[k])!==pianoUnaRiga(c.campi[k]); });
  if(!cambiati.length) return riga;
  if(c.tipo==="tab"){
    var tagli=[], i;
    for(i=0;i<riga.length;i++){
      if(riga.charAt(i)==="\\" && riga.charAt(i+1)==="|"){ i++; continue; }
      if(riga.charAt(i)==="|") tagli.push(i);
    }
    var pre=riga.slice(0,tagli[0]), post=riga.slice(tagli[tagli.length-1]+1), celle=[];
    for(i=0;i+1<tagli.length;i++) celle.push(riga.slice(tagli[i]+1, tagli[i+1]));
    cambiati.forEach(function(k){
      var j=c.col[k]; if(!(j>=0)) return;
      while(celle.length<=j) celle.push(" ");
      var t=schedaCella(campi[k]); celle[j]=t?" "+t+" ":" ";
    });
    return pre+"|"+celle.join("|")+"|"+post;
  }
  var p=pianoPezzi(riga);
  if(c.tipo==="libera") return p.pre+pianoUnaRiga(campi.riga)+p.post;
  var m=PIANO_RE_ETIC.exec(p.corpo), cambia=function(k){ return cambiati.indexOf(k)>=0; };
  var etic=cambia("etichetta") ? pianoUnaRiga(campi.etichetta).replace(/[:|]/g," ").trim().slice(0,60) : (m?m[1]:"");
  var testo=cambia("testo") ? pianoUnaRiga(campi.testo) : (m?String(m[3]||""):p.corpo);
  if(!etic) return p.pre+testo+p.post;
  return p.pre+etic+":"+(testo?((m&&m[2])||" ")+testo:"")+p.post;
}
function pianoControlla(sez, testo){
  if(testo.length>PIANO_MAX) return "piena";
  if(testo.indexOf("••")>=0) return "nascosti";
  if(sez==="convocazioni" && testo.trim()){
    var righe=testo.trim().split("\n");
    if(righe.some(function(r){ return !schedaCelle(r); })) return "libera";
    if(righe.length-2>PIANO_MAX_ORARI) return "righe";
  }
  return "";
}
var PIANO_RE_TAG=/(\*\*)?(da (chiarire|verificare|confermare|definire|sapere|decidere|firmare|scegliere)|to be confirmed|tbc|tba)(\*\*)?/gi;
function pianoTogli(testo){
  var s=String(testo==null?"":testo), re=new RegExp(PIANO_RE_TAG.source,"gi"), m;
  while((m=re.exec(s))){
    var prima=s.slice(0,m.index), dopo=s.slice(m.index+m[0].length);
    if(/[A-Za-zÀ-ÿ0-9_]$/.test(prima)) continue;
    var aSe=(/(^|[—–\-,;:(.])\s*$/.test(prima) && /^\s*($|[—–\-,;:).])/.test(dopo)) ||
      (/^\s*($|[;.)])/.test(dopo) && !/(^|\s)(resta|rimane|è|e'|sono|ancora|non)\s*$/i.test(prima));
    if(!aSe) continue;
    if(/\(\s*$/.test(prima) && /^\s*\)/.test(dopo)){ prima=prima.replace(/\(\s*$/,""); dopo=dopo.replace(/^\s*\)/,""); }
    else if(/[—–\-,;:]\s*$/.test(prima)) prima=prima.replace(/\s*[—–\-,;:]\s*$/,"");
    else if(!prima.trim()) dopo=dopo.replace(/^\s*[—–\-,;:]\s*/,"");
    prima=prima.replace(/\s+$/,""); dopo=dopo.replace(/^\s+/,"");
    s=prima+(prima&&dopo&&!/^[,;:.)]/.test(dopo)?" ":"")+dopo;
    re.lastIndex=0;
  }
  return s;
}
var GIORNATA_RE_NON_PASTO=/€|\$|£|\b(euro|eur|a testa|a persona|chiud\w*|entro|fino|conferm\w*|prenot\w*|scadenz\w*|termin\w*|ordin\w*|domani|ieri|lunedi|martedi|mercoledi|giovedi|venerdi|sabato|domenica)\b|\b\d{1,2}\s+(gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre)\b/;
var GIORNATA_MESI=["gennaio","febbraio","marzo","aprile","maggio","giugno","luglio","agosto","settembre","ottobre","novembre","dicembre"];
var GIORNATA_RE_DATA=new RegExp("(^|[\\s(,;:·–—])("+PIANO_RE_GIORNO_SETT+"(\\d{1,2})(?:\\/(\\d{1,2})(?:\\/\\d{2,4})?(?![\\d/]|\\s*(?:person|pax|past[io]|copert|porzion|pizz|people|guest|meal))|\\s+("+GIORNATA_MESI.join("|")+")\\b(?:\\s+\\d{4}\\b)?))","gi");
function giornataDateIn(t){
  var out=[]; String(t).replace(GIORNATA_RE_DATA, function(_, prima, scritta, g, m, nome){
    var mese=nome ? GIORNATA_MESI.indexOf(nome.toLowerCase())+1 : +m; if(mese>=1 && mese<=12 && +g>=1 && +g<=31) out.push({scritta:scritta, giorno:pianoDue(+g)+"/"+pianoDue(mese)}); return ""; });
  return out;
}
function giornataPasto(v){
  if(v.stato==="da_chiarire" || !PIANO_PASTI.test(pianoPiega(v.etichetta)) || pianoTel(v.testo)) return null;
  var testo=String(v.testo), et=String(v.etichetta), date=giornataDateIn(et), data="";
  /* nella riga vale solo la data che la comincia («17/04 ore 19:00»): più avanti può essere quella di una mail o di un menu */
  var t0=/^(?:il\s+)?/i.exec(testo)[0], qui=giornataDateIn(testo)[0];
  if(qui && testo.slice(t0.length).indexOf(qui.scritta)===0){ data=qui.scritta; date=date.concat(qui); testo=testo.slice(t0.length+data.length).replace(/^[\s,;–—-]+/,""); }
  var giorno=date.length?date[0].giorno:"";
  if(date.some(function(d){ return d.giorno!==giorno; }) || /\b\d{1,2}(\/\d{1,2})?\s*(?:[-–—]|al?|e|to)\s*\d{1,2}\/\d/i.test(et+" "+v.testo) || /(^|\D)\d{1,2}\.(0[1-9]|1[0-2])(?!\d)/.test(et)) return null;   /* due giorni, o «16.04»: non si sceglie */
  var ore=pianoOreIn(testo); if(ore.length<1 || ore.length>2 || GIORNATA_RE_NON_PASTO.test(pianoPiega(testo))) return null;
  var m=/(^|[,;·–—-]\s*|\b(?:alle ore|alle|dalle ore|dalle|ore|at|h\.?)\s+)([01]?\d|2[0-3])([:.])([0-5]\d)(?:\s*(?:[-–—]|alle(?: ore)?)\s*([01]?\d|2[0-3])\3([0-5]\d))?(?![a-z\d])/i.exec(testo);
  if(m && /^\s*[ap]\.?m\b/i.test(testo.slice(m.index+m[0].length))) return null;   /* «7:00 pm»: non si indovina */
  if(!m || (m[3]==="." && !/[a-z]/i.test(m[1]))) return null;   /* «12.50» senza «ore» può essere un prezzo */
  var fine=m[5] ? pianoDue(+m[5])+":"+m[6] : "";
  if((ore.length===2)!==!!fine) return null;   /* due ore che non sono una fascia */
  /* la fascia è del pasto solo se comincia la riga: «aperto dalle 12:00 alle 14:30» è il ristorante. E la fine viene dopo l'inizio */
  if(fine && (m.index>0 || (fine<=ore[0] && !(ore[0]>="17:00" && fine<="08:00")) || /\bturn/.test(pianoPiega(et+" "+testo)))) return null;
  var resto=testo.slice(0,m.index)+(/^[a-z]/i.test(m[1])?"":m[1])+testo.slice(m.index+m[0].length);
  if(/\b\d{1,2}[\/.]\d{1,2}\b/.test(resto)) return null;   /* c'è anche un'altra data */
  var sotto=resto.split(/[,;]/).map(function(x){ return x.trim(); }).filter(Boolean); if(fine) sotto.push("→ "+fine);
  return {ora:ore[0], fine:fine, giorno:giorno, data:data, sotto:sotto.join(" · ")};
}
function giornataSenzaOra(cella){
  var t=pianoTogli(String(cella||"")).replace(/\b(tbd|n\.d\.)/gi,"").replace(new RegExp("^\\s*"+PIANO_RE_GIORNO_SETT+"\\d{1,2}\\/\\d{1,2}(?:\\/\\d{2,4})?","i"), "");
  return /^[\s\-–—?]*(ora)?[\s?]*$/i.test(t);
}
var GIORNATA_GRUPPI="(?:"+PIANO_V_DI+"|archi|fiati|ottoni|legni|percussioni|strings|brass)";
function giornataGruppi(t){
  var re=new RegExp("(?:^|[^a-z])("+GIORNATA_GRUPPI+")(?![a-z])","g"), s=pianoPiega(t), out=[], m;
  while((m=re.exec(s))){ if(!/^(tutti|tutto|team|everyone|all)$/.test(m[1]) && out.indexOf(m[1])<0) out.push(m[1]); re.lastIndex--; }
  return out.sort().join(" ");
}
function giornataGruppiPasto(q){
  var suoi=String(q.testo||"").split(/[,;·(]/).map(function(x){ return pianoPiega(x).trim(); }).map(function(x){
    var m=/(?:^|\s)(?:per|for)\s+(.*)$/.exec(x); if(m) return m[1];
    return new RegExp("^(?:(?:il|i|gli|la|le|the)\\s+)?"+GIORNATA_GRUPPI+"(?:\\s+(?:e\\s+)?"+GIORNATA_GRUPPI+")*$").test(x) ? x : "";
  });
  return giornataGruppi(q.etichetta+" "+suoi.join(" "));
}
var ORARI_RE_DOVE=/^(?:(?:al|allo|alla|all['’]|ai|in|nel|nella|nei|presso|da|dal|dalla|at|in the|at the)\s+)?(?:ristorante|trattoria|pizzeria|osteria|locanda|bar|foyer|camerin\w*|sala|salone|mensa|hotel|albergo|agriturismo|teatro|palco|retropalco|backstage|cortile|chiostro|canteen|restaurant|dressing room\w*|green room)\b/i;
var PRONTA_VOCI=[
 {"cod":"arrivo_scarico","ordine":10,"quando":"sempre","argomento":"arrivo_scarico","chi_da_service":true,"it":{"cosa":"Arrivo e scarico","chi":"Service","dove":"Palco"},"en":{"cosa":"Arrival and load-in","chi":"Crew","dove":"Stage"}},
 {"cod":"palco_pronto","ordine":20,"quando":"service","argomento":"montaggio","it":{"cosa":"Palco pronto","chi":"Service","dove":"Palco"},"en":{"cosa":"Stage ready","chi":"Crew","dove":"Stage"}},
 {"cod":"arrivo_coro","ordine":30,"quando":"coro","argomento":"convocazioni","it":{"cosa":"Arrivo del coro","chi":"Coro","dove":"Palco"},"en":{"cosa":"Choir arrival","chi":"Choir","dove":"Stage"}},
 {"cod":"band_leggio","ordine":40,"quando":"band","argomento":"convocazioni","it":{"cosa":"Band a leggio","chi":"Band","dove":"Palco"},"en":{"cosa":"Band on the stand","chi":"Band","dove":"Stage"}},
 {"cod":"orchestra_leggio","ordine":50,"quando":"orchestra","argomento":"convocazioni","it":{"cosa":"Orchestra a leggio","chi":"Orchestra","dove":"Palco"},"en":{"cosa":"Orchestra on the stand","chi":"Orchestra","dove":"Stage"}},
 {"cod":"prova","ordine":55,"quando":"prova","argomento":"prova","it":{"cosa":"Prova","chi":"Tutti","dove":"Palco"},"en":{"cosa":"Rehearsal","chi":"Everyone","dove":"Stage"}},
 {"cod":"arrivo_ospite","ordine":60,"quando":"ospite","argomento":"convocazioni","it":{"cosa":"Arrivo di {nome}","chi":"{nome}","dove":"Palco","cosa_senza":"Arrivo degli ospiti","chi_senza":"Ospiti"},"en":{"cosa":"Arrival of {nome}","chi":"{nome}","dove":"Stage","cosa_senza":"Guests' arrival","chi_senza":"Guests"}},
 {"cod":"cena_orchestra","ordine":70,"quando":"cena_orchestra","argomento":"pasto_musicisti","it":{"cosa":"Cena dell'orchestra","chi":"Orchestra","dove":"dove da chiarire","prima_o_dopo":"prima o dopo, da chiarire","se_ce":"da chiarire se c'è"},"en":{"cosa":"Orchestra dinner","chi":"Orchestra","dove":"place to be confirmed","prima_o_dopo":"before or after, to be confirmed","se_ce":"to be confirmed if there is one"}},
 {"cod":"cena_tecnici","ordine":80,"quando":"cena_tecnici","argomento":"pasto_tecnici","it":{"cosa":"Cena dei tecnici","chi":"Service","dove":"dove da chiarire"},"en":{"cosa":"Crew dinner","chi":"Crew","dove":"place to be confirmed"}},
 {"cod":"concerto","ordine":90,"quando":"sempre","argomento":"inizio","it":{"cosa":"Concerto","chi":"Tutti","dove":""},"en":{"cosa":"Concert","chi":"Everyone","dove":""}},
 {"cod":"smontaggio","ordine":100,"quando":"sempre","argomento":"smontaggio","chi_da_service":true,"it":{"cosa":"Smontaggio","chi":"Service","dove":"Palco"},"en":{"cosa":"Load-out","chi":"Crew","dove":"Stage"}}
]
var PRONTA_TESTA="| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|";
var PRONTA_CENA_FRA=20*60+30, PRONTA_CENA_DUBBIO=18*60+30, PRONTA_CENA_MAI=15*60;
var PRONTA_NOTTE=5*60;
var PRONTA_ARCHI_MINIMI=8, PRONTA_CORO_MINIMO=12;
function prontaPiana(s){ return pianoPiega(s).replace(/[’'`]/g," ").replace(/\s+/g," ").trim(); }
function prontaLingua(l){ return l==="en" ? "en" : "it"; }
function prontaDaChiarire(lang){ return prontaLingua(lang)==="en" ? "to be confirmed" : "da chiarire"; }
function prontaOraNetta(x){ var m=/^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(x||"").trim()); return m ? pianoDue(+m[1])+":"+m[2] : ""; }
function prontaMin(ora){ return +ora.slice(0,2)*60 + +ora.slice(3); }
function prontaMinInizio(ora){ var m=prontaMin(ora); return m<PRONTA_NOTTE ? m+24*60 : m; }
function prontaMinRiga(ora, inizio){ var m=prontaMin(ora); return m<PRONTA_NOTTE && prontaMinInizio(inizio)>=18*60 ? m+24*60 : m; }
function prontaFascia(ora){ var m=prontaMinInizio(ora); return m<PRONTA_CENA_MAI ? "mai" : m<PRONTA_CENA_DUBBIO ? "dopo" : m<PRONTA_CENA_FRA ? "dubbio" : "fra"; }
function prontaVoceCatalogo(cod){ return PRONTA_VOCI.filter(function(v){ return v.cod===cod; })[0]; }
function prontaOspiti(x){
  if(x===true) return [""];
  var visti={};
  return (Array.isArray(x)?x:[]).map(function(n){ return String(n==null?"":n).replace(/\s+/g," ").trim(); })
    .filter(function(n){ var k=prontaPiana(n); if(!n || visti[k]) return false; visti[k]=true; return true; });
}
function prontaChiaveOspite(nome){ return nome ? "arrivo_ospite:"+prontaPiana(nome) : "arrivo_ospite"; }
function prontaVoci(opz){
  var o=opz||{}, a=o.attori||{}, L=prontaLingua(o.lang), C=prontaOraNetta(o.inizio), min=C ? prontaMinInizio(C) : null;
  var orchestra=!!(a.orchestra||a.vocalist), service=!!a.service, out=[];
  var metti=function(v, ordine, chiave, celle){ out.push({chiave:chiave, cod:v.cod, ordine:ordine, argomento:v.argomento, celle:celle}); };
  PRONTA_VOCI.forEach(function(v){
    var t=v[L], q=v.quando, nota="", ordine=v.ordine;
    var celle={ora:prontaDaChiarire(L), cosa:t.cosa, chi:v.chi_da_service && !service ? "" : t.chi, dove:t.dove, nota:""};
    if(q==="ospite"){
      prontaOspiti(o.ospiti).forEach(function(n){
        metti(v, ordine, prontaChiaveOspite(n), {ora:celle.ora, cosa:n ? t.cosa.replace("{nome}", function(){ return n; }) : t.cosa_senza, chi:n || t.chi_senza, dove:t.dove, nota:""});
      });
      return;
    }
    if(q==="service" && !service) return;
    if(q==="coro" && !a.coro) return;
    if(q==="band" && !a.band) return;
    if(q==="orchestra" && !orchestra) return;
    if(q==="prova" && (a.band || orchestra)) return;
    if(q==="cena_orchestra"){
      if(!orchestra || (min!==null && min<PRONTA_CENA_DUBBIO)) return;
      celle.nota=min===null ? t.se_ce : min<PRONTA_CENA_FRA ? t.prima_o_dopo : "";
    }
    if(q==="cena_tecnici"){
      if(!service || (min!==null && min<PRONTA_CENA_MAI)) return;
      if(min!==null && min<PRONTA_CENA_DUBBIO) ordine=prontaVoceCatalogo("concerto").ordine+5;   /* dopo il concerto */
    }
    if(v.cod==="concerto"){ if(C) celle.ora=C; celle.dove=String(o.luogo||"").replace(/\s+/g," ").trim(); }
    metti(v, ordine, v.cod, celle);
  });
  return out.sort(function(x,y){ return x.ordine-y.ordine; });   /* l'ordine di partenza resta fra voci pari (gli ospiti) */
}
var PRONTA_GRUPPI={
  band:/\bband\b/, orchestra:/\b(orchestra|orchestrali|archi|fiati|ottoni|legni|percussioni|strings|brass|vocalist\w*|cantant[ei]|singers?|vocals)\b/,
  musicisti:/\b(musicisti|musicians|artisti|artists|cast)\b/, tutti:/\b(tutti|everyone)\b/, coro:/\b(coro|corale|coristi|choir)\b/,
  tecnici:/\b(tecnic[aio]|tecnici|service|fonic\w*|crew|staff|technicians)\b/, ospiti:/\b(ospit[ei]|guests?|solist[aie]|soloists?)\b/
};
function prontaGruppi(t){ var g={}; Object.keys(PRONTA_GRUPPI).forEach(function(k){ g[k]=PRONTA_GRUPPI[k].test(t); }); return g; }
var PRONTA_RE_ATTORNO=/^(arriv[oi]|arrival|convocazion[ei]|call|ritrovo|sul|palco|leggio|stand|on|stage|ore|alle|a|al|alla|di|del|della|dell|dei|degli|il|la|lo|the|of|\d+)$/;
var PRONTA_RE_GENERICHE=/^(band|orchestra|coro|corale|choir|service|tecnic\w*|crew|staff|ospit\w*|guests?|music\w*|artist\w*|cast|tutti|vocalist\w*|cantant\w*|solist\w*)$/;
var PRONTA_RE_MATERIALE=/\b(furgon\w*|camion|materiale|attrezzatur\w*|truck|van|gear|equipment)\b/;
var PRONTA_RE_DESTINATARIO=/\b(con|with|per|for)\s+(il |la |lo |l |i |gli |le |the )?(?!tutti\b|everyone\b)[a-z]|\b(sponsor\w*|sindac\w*|assessor\w*|mayor|autorita|stampa|press|vip|volontari|volunteers|produzione|organizzat\w*|organi[sz]ers?|direttore|conduct\w*)\b/;
var PRONTA_RE_PROVA=/sound.?check|line.?check|\bprov[ae]\b|\brehearsals?\b/;
var PRONTA_RE_CONTORNO=/^(sul|palco|on|stage|in|a|al|alla|ore|alle|h|di|del|della|dello|il|la|lo|the|of|e|and|generale|general|concerto|concert|spettacolo|show|audio|suono|finale|final|completa|completo|full|dress|acustica|prima|seconda|ultima|first|last|teatro|sala|piazza|arena|theatre|theater|venue|hall|\d+h?)$/;
function prontaParole(t){ return prontaPiana(t).split(/[^a-z0-9]+/).filter(Boolean); }
function prontaResto(t){ return prontaParole(t).filter(function(w){ return !PRONTA_RE_ATTORNO.test(w); }); }
function prontaParte(t, nomi){
  var resto=prontaResto(t);
  if(!resto.length || resto.every(function(w){ return PRONTA_RE_GENERICHE.test(w) || w.length<3; })) return [];
  return nomi.filter(function(n){ var sue=prontaParole(n); return resto.every(function(w){ return sue.indexOf(w)>=0; }); });
}
function prontaCopre(cosa, chi, ospiti){
  var c=prontaPiana(cosa), h=prontaPiana(chi), g=prontaGruppi(c+" · "+h), out=[];
  var su=function(k){ if(out.indexOf(k)<0) out.push(k); };
  var musicisti=function(){
    if(g.band || g.musicisti || g.tutti) su("band_leggio");
    if(g.orchestra || g.musicisti || g.tutti) su("orchestra_leggio");
  };
  var nessuno=!h || pianoStatoPiano(h)!=="chiaro" || /^[—–-]+$/.test(h);   /* «Chi» vuoto o ancora da sapere */
  var gruppo=g.band || g.orchestra || g.musicisti || g.coro || g.tecnici || g.ospiti;
  if(/smontagg|\bload.?out\b|\bget.?out\b|\bstrike\b|tear.?down/.test(c)) su("smontaggio");
  if(/scaric|\bload.?in\b|\bget.?in\b/.test(c)) su("arrivo_scarico");
  if(/palco pronto|palco finito|fine (del )?montaggio|stage ready|stage set\b/.test(c)) su("palco_pronto");
  if(/\bcen[ae]\b|\bdinner\b|\bsupper\b/.test(c)){
    /* «Cena» vale le due cene solo se è per tutti: lo dice, oppure non c'è «Chi» né un altro destinatario («cena sponsor», «con il sindaco») */
    var tutti=g.tutti || (!gruppo && nessuno && !PRONTA_RE_DESTINATARIO.test(c));
    if(tutti || g.orchestra || g.musicisti) su("cena_orchestra");
    if(tutti || g.tecnici) su("cena_tecnici");
    return out;
  }
  var prova=PRONTA_RE_PROVA.test(c);
  var arrivo=/\barriv[oi]\b|\barrival\b/.test(c), chiamata=/\ba leggio\b|on the stand|\bconvocazion|\bcall\b|\britrovo\b|\bsul palco\b/.test(c);
  var nomi=prontaOspiti(ospiti).filter(function(n){ return !!n; });
  /* l'arrivo di un ospite; se la riga è di prove vale anche come «Prova» */
  var suoi=nomi.filter(function(n){
    var k=prontaPiana(n).replace(/[.*+?^${}()|[\]\\]/g,"\\$&"), re=new RegExp("(^|[^a-z0-9])"+k+"($|[^a-z0-9])");
    return c===prontaPiana(n) || ((arrivo || chiamata) && (re.test(c) || re.test(h)));
  });
  /* una parte del nome vale solo se è di uno solo: la riga è il nome, oppure il nome sta in «Chi» di una riga di arrivo */
  if(!suoi.length){ var p=prontaParte(c, nomi); if(!p.length && (arrivo || chiamata) && !prontaResto(c).length) p=prontaParte(h, nomi); if(p.length===1) suoi=p; }
  if(!suoi.length && g.ospiti && (arrivo || chiamata)) suoi=nomi.length ? nomi : [""];
  suoi.forEach(function(n){ su(prontaChiaveOspite(n)); });
  if(suoi.length && !prova) return out;
  if(prova){
    su("prova");
    /* i due «a leggio» li copre solo la prova di tutti: lo dice, oppure non nomina nessuno («soundcheck Stef», «prova microfoni» no);
       le prove di luci e video mai */
    var diNessuno=nessuno && prontaParole(c.replace(new RegExp(PRONTA_RE_PROVA.source,"g")," ")).every(function(w){ return PRONTA_RE_CONTORNO.test(w); });
    var perTutti=diNessuno || (g.tutti && !/\b(luci|lights?|video|proiezion\w*)\b/.test(c));
    if(perTutti || g.band || g.musicisti) su("band_leggio");
    /* i vocalist stanno con l'orchestra nella convocazione, ma il loro soundcheck da soli non è il suo */
    var orchestra=PRONTA_GRUPPI.orchestra.test((c+" · "+h).replace(/vocalist\w*|cantant[ei]|singers?|vocals/g," "));
    if(perTutti || orchestra || g.musicisti) su("orchestra_leggio");
    return out;
  }
  if(!/brindisi|rinfresc|\btoast\b|\breception\b|\bporte\b|\bdoors\b/.test(c) && /^(inizio (del |dello )?)?(concerto|spettacolo)\b|^inizio( (ore |alle )?[\d:.]+)?$|^(start of (the )?)?(concert|show)\b|^show ?time\b|^start$/.test(c)) su("concerto");
  if(arrivo || chiamata){
    musicisti();
    if(g.coro || g.tutti) su("arrivo_coro");
    if(g.tecnici) su("arrivo_scarico");
    if(!(g.band || g.orchestra || g.musicisti || g.tutti || g.coro || g.tecnici)){
      if(chiamata){ su("band_leggio"); su("orchestra_leggio"); }
      /* «Arrivo» è lo scarico solo da solo, o se arriva il materiale; «Arrivo Mario», «arrivo in hotel» sono altro */
      else if((nessuno || h==="service") && (!prontaResto(c).length || PRONTA_RE_MATERIALE.test(c))) su("arrivo_scarico");
    }
  }
  return out;
}
var PRONTA_TITOLI={ora:/^(ora|orario|time|hour)$/, cosa:/^(cosa|attivita|what|activity|event)$/, chi:/^(chi|who)$/, dove:/^(dove|luogo|where|place|venue)$/, nota:/^(nota|note|notes)$/};
function prontaRigaVuota(c){ return c.every(function(x){ return /^:?-*:?$/.test(x); }); }
function prontaColonne(testo){
  var righe=testo.split("\n").map(function(r, i){ return {i:i, c:schedaCelle(r)}; }).filter(function(r){ return r.c; });
  var col={ora:0, cosa:1, chi:2, dove:3, nota:4}, prima=righe[0];
  if(!prima) return {col:col, testa:-1, celle:5};
  var nomi=prima.c.map(prontaPiana), separa=righe[1] && prontaRigaVuota(righe[1].c);
  if(!separa && !PRONTA_TITOLI.ora.test(nomi[0]||"")) return {col:col, testa:-1, celle:Math.max(prima.c.length, 2)};
  Object.keys(col).forEach(function(k){ col[k]=-1; nomi.forEach(function(n, j){ if(col[k]<0 && PRONTA_TITOLI[k].test(n)) col[k]=j; }); });
  if(col.ora<0 || col.cosa<0) return {errore:"intestazione"};
  return {col:col, testa:prima.i, celle:prima.c.length};
}
function prontaLeggi(conv){
  var t=String(conv==null?"":conv);
  if(t.trim()){ var no=pianoControlla("convocazioni", t); if(no) return {errore:no}; }
  var K=prontaColonne(t); if(K.errore) return {errore:K.errore};
  var col=K.col, righe=[], ultimo="";
  t.split("\n").forEach(function(riga, i){
    var c=schedaCelle(riga); if(!c) return;
    if(i===K.testa || prontaRigaVuota(c)) return;
    var v=function(k){ return col[k]>=0 ? (c[col[k]]||"") : ""; };
    ultimo=pianoOraPiano(v("ora")).giorno || ultimo;
    righe.push({i:i, riga:riga, ora:v("ora"), giorno:ultimo, cosa:v("cosa"), chi:v("chi"), dove:v("dove"), nota:v("nota")});
  });
  return {col:col, righe:righe, celle:K.celle};
}
function prontaGiornoMese(iso){ return iso.slice(8,10)+"/"+iso.slice(5,7); }
function prontaCasa(righe, iso){
  var casa=iso ? prontaGiornoMese(iso) : "", domani="";
  if(iso){ var d=new Date(iso.slice(0,10)+"T12:00:00Z"); d.setUTCDate(d.getUTCDate()+1); domani=prontaGiornoMese(d.toISOString()); }
  var giorni=righe.map(function(r){ return r.giorno; }).filter(function(g, i, a){ return g && a.indexOf(g)===i; });
  if(!casa && giorni.length>1) return {errore:"giorno"};
  var piu=!!casa && giorni.some(function(g){ return g!==casa; });
  /* una riga senza giorno è del giorno del concerto, e lo è anche la notte dopo fino alle 5 */
  return {casa:casa, piu:piu, dentro:function(r){
    if(!piu || (r.giorno||casa)===casa) return true;
    var ora=r.giorno===domani && pianoOraPiano(r.ora).ora;
    return !!ora && prontaMin(ora)<PRONTA_NOTTE;
  }};
}
function prontaNomiRiga(r){ var m=/^(?:arrivo di|arrival of)\s+(.+)$/i.exec(String(r.cosa||"").trim()); return m ? [m[1].trim()] : []; }
function prontaRango(r, inizio, ospiti){
  var c=prontaPiana(r.cosa), chiavi=prontaCopre(r.cosa, r.chi, ospiti.concat(prontaNomiRiga(r)));
  var ordini=chiavi.map(function(k){ return prontaVoceCatalogo(k.split(":")[0]).ordine; }), ora=pianoOraPiano(r.ora).ora;
  var cena=chiavi.some(function(k){ return /^cena_/.test(k); });
  if(cena && ora && inizio && prontaMinRiga(ora, inizio)>prontaMinInizio(inizio)) return prontaVoceCatalogo("concerto").ordine+5;
  if(ordini.length) return Math.min.apply(null, ordini);
  if(/\bcen[ae]\b|\bdinner\b|\bsupper\b/.test(c)) return prontaVoceCatalogo("cena_orchestra").ordine;   /* la cena di altri: non copre, ma è una cena */
  if(/\bpranzo\b|\blunch\b/.test(c)) return prontaVoceCatalogo("palco_pronto").ordine+5;
  if(/\bporte\b|\bdoors\b/.test(c)) return prontaVoceCatalogo("concerto").ordine-5;
  return null;
}
function prontaPosto(testo, righe, D, x, inizio, ospiti){
  var concerto=prontaVoceCatalogo("concerto").ordine, lo=null, hi=null;
  var blocco=righe.filter(D.dentro);
  blocco.forEach(function(r){
    var rango=prontaRango(r, inizio, ospiti), ora=inizio ? pianoOraPiano(r.ora).ora : "", prima, dopo;
    var m=ora ? prontaMinRiga(ora, inizio) : 0, via=ora ? prontaMinInizio(inizio) : 0;
    /* il concerto va al suo orario; le altre voci seguono l'ordine, e una riga sconosciuta dall'inizio in poi resta sotto ciò che viene prima */
    if(ora && x===concerto){ prima=m<=via; dopo=!prima; }
    else { prima=rango!==null && rango<=x; dopo=rango!==null ? rango>x : !!ora && m>=via && x<=concerto; }
    if(prima) lo=r;
    if(dopo && !hi) hi=r;
  });
  if(lo && (!hi || lo.i<hi.i)) return lo.i+1;
  if(hi) return hi.i;
  if(lo) return lo.i+1;
  if(blocco.length) return blocco[blocco.length-1].i+1;
  var seguente=righe.filter(function(r){ return D.casa && r.giorno && prontaDopo(r.giorno, D.casa); })[0];
  if(seguente) return seguente.i;
  var l=testo.split("\n"), n=l.length; while(n && !l[n-1].trim()) n--;
  return n;
}
function prontaDopo(a, b){
  var k=function(g){ return +g.slice(3)*100 + +g.slice(0,2); }, d=k(a)-k(b);
  return d>600 ? false : d<-600 ? true : d>0;
}
function prontaMetti(conv, voce, D, inizio, ospiti){
  var testo=String(conv==null?"":conv); if(!testo.trim()) testo=PRONTA_TESTA;
  var L=prontaLeggi(testo); if(L.errore) return {errore:L.errore};
  var righe=testo.split("\n"), celle=[];
  for(var j=0;j<L.celle;j++) celle.push("");
  Object.keys(voce.celle).forEach(function(k){ var j=L.col[k]; if(j>=0 && j<celle.length) celle[j]=voce.celle[k]; });
  if(D.piu && L.col.ora>=0) celle[L.col.ora]=D.casa+" "+celle[L.col.ora];
  var idx=prontaPosto(testo, L.righe, D, voce.ordine, inizio, ospiti);
  righe.splice(idx, 0, schedaRigaMd(celle)+(/\r\n/.test(testo) && idx<righe.length ? "\r" : ""));
  var out=righe.join("\n"), no=pianoControlla("convocazioni", out);
  return no ? {errore:no} : {testo:out, idx:idx};
}
function prontaCenePasti(pasti, casa){
  var out=[];
  pianoPastiLetti(pianoVoci(pasti)).forEach(function(v){
    var q=v.letto || v; if(!q.etichetta) return;
    var date=giornataDateIn(q.etichetta); if(casa && date.length && date[0].giorno!==casa) return;
    var gruppi=giornataGruppiPasto({etichetta:q.etichetta, testo:String(q.testo||"").replace(/(^|[,;·(]\s*)(?:solo|only)\s+/gi,"$1")});
    prontaCopre(q.etichetta, gruppi).forEach(function(k){ if(/^cena_/.test(k)) out.push(k); });
  });
  return out;
}
function prontaQuadro(testi, opz){
  var t=testi||{}, o=opz||{};
  if(o.conferenza) return {errore:"conferenza"};
  var iso=pianoData(t.info, o.evDate);
  if(o.oggi && iso && pianoGiorni(iso, o.oggi)===null) return {errore:"passata"};
  var L=prontaLeggi(t.convocazioni); if(L.errore) return {errore:L.errore};
  var D=prontaCasa(L.righe, iso); if(D.errore) return {errore:D.errore};
  var ospiti=prontaOspiti(o.ospiti), coperte={}, scritte=[];
  L.righe.filter(D.dentro).forEach(function(r){
    prontaCopre(r.cosa, r.chi, ospiti).forEach(function(k){
      coperte[k]=true;
      var ora=k==="concerto" && pianoOraPiano(r.ora).ora; if(ora && scritte.indexOf(ora)<0) scritte.push(ora);
    });
  });
  prontaCenePasti(t.pasti, D.casa).forEach(function(k){ coperte[k]=true; });
  /* l'ora d'inizio: la riga Concerto, poi quella dell'evento. Ore diverse ma della stessa fascia di cena: vale quella scritta;
     di fasce diverse non si sceglie */
  var data=prontaOraNetta(o.inizio);
  if(data && scritte.indexOf(data)<0) scritte.push(data);
  var inizio=scritte.length && scritte.every(function(x){ return prontaFascia(x)===prontaFascia(scritte[0]); }) ? scritte[0] : "";
  var voci=prontaVoci({inizio:inizio, attori:o.attori, ospiti:o.ospiti, luogo:o.luogo, lang:o.lang});
  return {L:L, D:D, inizio:inizio, ospiti:ospiti.filter(function(n){ return !!n; }), voci:voci,
    presenti:voci.filter(function(v){ return coperte[v.chiave]; }).map(function(v){ return v.chiave; })};
}
function prontaDaAggiungere(testi, opz){
  var Q=prontaQuadro(testi, opz); if(Q.errore) return {errore:Q.errore};
  var offerte=(opz&&opz.offerte)||[], conv=String((testi&&testi.convocazioni)||"");
  var mancanti=Q.voci.filter(function(v){ return Q.presenti.indexOf(v.chiave)<0 && offerte.indexOf(v.chiave)<0; });
  mancanti.forEach(function(v){ v.dopo=prontaPosto(conv, Q.L.righe, Q.D, v.ordine, Q.inizio, Q.ospiti)-1; });
  return {mancanti:mancanti, presenti:Q.presenti, inizio:Q.inizio, giorno:Q.D.casa};
}
function prontaInserisci(conv, voce, opz){
  var o=opz||{}, L=prontaLeggi(conv); if(L.errore) return {errore:L.errore};
  var D=prontaCasa(L.righe, pianoData(o.info, o.evDate)); if(D.errore) return {errore:D.errore};
  return prontaMetti(conv, voce, D, prontaOraNetta(o.inizio), prontaOspiti(o.ospiti));
}
function prontaPrepara(testi, opz, scelte){
  var Q=prontaQuadro(testi, opz); if(Q.errore) return {errore:Q.errore};
  var d=prontaDaAggiungere(testi, opz), testo=String((testi&&testi.convocazioni)||""), aggiunte=[];
  for(var i=0;i<d.mancanti.length;i++){
    var v=d.mancanti[i]; if(scelte && scelte.indexOf(v.chiave)<0) continue;
    var r=prontaMetti(testo, v, Q.D, Q.inizio, Q.ospiti); if(r.errore) return {errore:r.errore};
    testo=r.testo; aggiunte.push(v);
  }
  return {testo:testo, aggiunte:aggiunte, presenti:Q.presenti, inizio:Q.inizio};
}
var PRONTA_RE_PAROLE_VUOTE=/^(a|al|alla|di|del|della|dell|dei|degli|il|la|the|of|on|leggio|stand|arrivo|arrival)$/;
function prontaNostra(cella, campo){
  var x=String(cella||"").trim(), v=prontaVoceCatalogo("cena_orchestra");
  return ["it","en"].some(function(l){ return campo==="dove" ? x===v[l].dove : x===v[l].prima_o_dopo || x===v[l].se_ce; });
}
function prontaCandidate(conv, n, opz){
  var o=opz||{}, L=prontaLeggi(conv); if(L.errore) return null;
  var D=prontaCasa(L.righe, pianoData(o.info, o.evDate)); if(D.errore) return null;
  var suoGiorno=L.righe.filter(D.dentro);
  var nomi=suoGiorno.map(function(r){ return prontaNomiRiga(r)[0]; }).filter(Boolean);
  var chiesto=prontaCopre(n.cosa, "", nomi), solo=prontaPiana(n.cosa), g=prontaGruppi(solo);
  /* «16 prove» è una prova: non mette la sua ora negli «a leggio», salvo che dica di chi */
  if(chiesto.indexOf("prova")>=0 && !(g.band || g.orchestra || g.musicisti)) chiesto=["prova"];
  /* solo il gruppo («15:00 band»): il suo leggio */
  if(/^(band|orchestra|coro|choir|vocalist)$/.test(solo)) chiesto=[solo==="band" ? "band_leggio" : /^(coro|choir)$/.test(solo) ? "arrivo_coro" : "orchestra_leggio"];
  var riferita=function(r){ return prontaCopre(r.cosa, r.chi, prontaNomiRiga(r)).some(function(k){ return chiesto.indexOf(k)>=0; }); };
  var attese=suoGiorno.filter(function(r){ return giornataSenzaOra(r.ora); });
  /* un ospite si chiama per nome, anche in parte: «17:30 arrivo Nico» (se i Nico sono due si chiede) */
  var ospiti=attese.filter(function(r){ var nome=prontaNomiRiga(r)[0]; return !!nome && prontaParte(n.cosa, [nome]).length>0; });
  return {L:L, righe:ospiti.length ? ospiti : attese.filter(riferita),
    scritte:suoGiorno.filter(function(r){ return pianoOraPiano(r.ora).ora===n.ora && riferita(r); })};
}
function prontaInPiu(r, cosa){
  var resto=cosa, m=new RegExp("^(?:"+PIANO_V_DI+"\\s+)?(?:"+PIANO_V_PASTO+"|"+PIANO_V_ALTRO+")"+PIANO_V_FINE+PIANO_V_GRUPPO,"i").exec(resto);
  if(m) resto=resto.slice(m[0].length);
  var note=" "+prontaPiana(r.cosa+" "+r.chi).replace(/[^a-z0-9]+/g," ")+" ", w;
  for(;;){
    resto=resto.replace(/^[\s,;:.·–—-]+/,"");
    w=/^[A-Za-zÀ-ÿ’']+/.exec(resto); if(!w) break;
    var k=prontaPiana(w[0]);
    if(!PRONTA_RE_PAROLE_VUOTE.test(k) && note.indexOf(" "+k+" ")<0) break;
    resto=resto.slice(w[0].length);
  }
  return resto.trim();
}
function prontaCompila(conv, L, r, n){
  var c=pianoCampi("convocazioni", r.riga, L.col), campi=Object.assign({}, c.campi);
  var giorno=/^\d{1,2}\/\d{1,2}(?:\/\d{2,4})?(?=\s|$)/.exec(campi.ora.trim());
  campi.ora=(giorno ? giorno[0]+" " : "")+n.ora;
  if(prontaNostra(campi.nota, "nota")) campi.nota="";
  var resto=prontaInPiu(r, n.cosa);
  if(resto){
    if(L.col.dove>=0 && ORARI_RE_DOVE.test(resto) && (!campi.dove.trim() || prontaNostra(campi.dove, "dove"))) campi.dove=resto;
    else if(L.col.nota>=0) campi.nota=campi.nota.trim() ? campi.nota.trim()+"; "+resto : resto;
    else campi.cosa=campi.cosa+", "+resto;
  }
  var nuova=pianoRigaModifica(r.riga, c, campi), righe=String(conv).split("\n");
  righe[r.i]=nuova;
  return {tipo:"riempi", idx:r.i, prima:r.riga, riga:nuova, testo:righe.join("\n")};
}
function prontaRiempi(conv, scritta, opz){
  var n=pianoNaturale(String(scritta==null?"":scritta).trim()); if(!n) return null;
  var C=prontaCandidate(conv, n, opz); if(!C) return null;
  if(!C.righe.length){
    var gia=C.scritte.filter(function(r){ return !prontaInPiu(r, n.cosa); })[0];
    return gia ? {tipo:"presente", idx:gia.i, riga:gia.riga, cosa:gia.cosa} : null;
  }
  if(C.righe.length>1) return {tipo:"ambiguo", candidati:C.righe.map(function(r){ return {idx:r.i, riga:r.riga, cosa:r.cosa}; })};
  return prontaCompila(conv, C.L, C.righe[0], n);
}
function prontaRiempiRiga(conv, idx, scritta, opz){
  var n=pianoNaturale(String(scritta==null?"":scritta).trim()); if(!n) return null;
  var C=prontaCandidate(conv, n, opz); if(!C) return null;
  var r=C.righe.filter(function(x){ return x.i===idx; })[0];
  return r ? prontaCompila(conv, C.L, r, n) : null;
}
function prontaComeNata(r){
  var x=function(s){ return String(s||"").trim(); };
  if(!/^(\d{1,2}\/\d{1,2} )?(da chiarire|to be confirmed)$/i.test(x(r.ora))) return null;
  var trovata=null;
  PRONTA_VOCI.forEach(function(v){
    ["it","en"].forEach(function(l){
      if(trovata) return;
      var t=v[l], nome="";
      if(v.quando==="ospite"){
        nome=prontaNomiRiga(r)[0]||"";
        if(x(r.cosa)!==(nome ? t.cosa.replace("{nome}", function(){ return nome; }) : t.cosa_senza) || x(r.chi)!==(nome||t.chi_senza)) return;
      } else if(x(r.cosa)!==t.cosa || (x(r.chi)!==t.chi && !(v.chi_da_service && !x(r.chi)))) return;
      if(x(r.dove)!==t.dove || (x(r.nota) && !prontaNostra(r.nota, "nota"))) return;
      trovata={cod:v.cod, chiave:v.quando==="ospite" ? prontaChiaveOspite(nome) : v.cod};
    });
  });
  return trovata;
}
function prontaDaTogliere(conv, opz){
  var o=opz||{}, L=prontaLeggi(conv); if(L.errore) return [];
  /* le voci di chi c'è adesso, con un'ora d'inizio che le lascia tutte: l'ora non è un attore */
  var restano=prontaVoci({inizio:"21:00", attori:o.attori, ospiti:o.ospiti, lang:o.lang}).map(function(v){ return v.chiave; });
  return L.righe.map(function(r){ var n=prontaComeNata(r); return n && restano.indexOf(n.chiave)<0 ? {idx:r.i, riga:r.riga, cod:n.cod, chiave:n.chiave} : null; })
    .filter(Boolean);
}
function prontaAttori(items, organico){
  var d={archi:0, orchestra:0, batteria:0, armonia:0, coro:0}, s={archi:0, batteria:0, armonia:0, coro:0}, coro=false, service=false, ospiti=[];
  (items||[]).forEach(function(it){
    var g=organicoGruppoDi(it); if(!g) return;
    var n=organicoPosti(it);
    if(/^(v1|v2|vg|vle|vc|cb)$/.test(g)) d.archi+=n;
    if(/^(v1|v2|vg|vle|vc|cb|cor|tr|tbn|tba|fl|ob|cl|fg|sxa|sxt|sxb|arp)$/.test(g)) d.orchestra+=n;
    if(g==="bat") d.batteria+=n;
    if(/^(chi|bas|pf|tas)$/.test(g)) d.armonia+=n;
    if(g==="cori") d.coro+=n;
  });
  String(organico==null?"":organico).split("\n").forEach(function(riga){
    var c=schedaCelle(riga); if(!c || /^(ruolo|role)$/i.test(c[0]||"") || c.every(function(x){ return /^:?-*:?$/.test(x); })) return;
    var ruolo=prontaPiana(c[0]), nome=String(c[1]||"").trim();
    if(/^(ospit[ei]|guests?|solista|soloist)\b/.test(ruolo)){ if(nome && !/^[—–?.\-\s]*$/.test(nome) && pianoStatoPiano(nome)==="chiaro") ospiti.push(nome); return; }
    if(/\bservice\b/.test(ruolo)) service=true;
    if(/^(coro|corale|choir)\b/.test(ruolo)) coro=true;
    else if(/^corist/.test(ruolo)) s.coro++;
    else if(/^(violin|viol[ae]\b|violoncell|contrabbass|cell[oi]\b|double bass)/.test(ruolo)) s.archi++;
    else if(/^(batteria|batterista|drums|drummer)\b/.test(ruolo)) s.batteria++;
    else if(/^(basso( elettrico)?|bassista|bass( guitar)?)$|^(chitarr|guitar|tastier|keyboard|pianoforte|pianista|piano\b)/.test(ruolo)) s.armonia++;
  });
  /* disegno e organico raccontano le stesse persone: vale il numero più alto, mai la somma */
  var archi=Math.max(d.archi, s.archi), batteria=Math.max(d.batteria, s.batteria), armonia=Math.max(d.armonia, s.armonia), coristi=Math.max(d.coro, s.coro);
  var out={attori:{}, ospiti:prontaOspiti(ospiti), conta:{}};
  if(batteria && armonia){ out.attori.band=true; out.conta.band=batteria+armonia; }
  if(archi>=PRONTA_ARCHI_MINIMI){ out.attori.orchestra=true; out.conta.orchestra=Math.max(d.orchestra, s.archi); }
  if(coro || coristi>=PRONTA_CORO_MINIMO){ out.attori.coro=true; if(coristi>=PRONTA_CORO_MINIMO) out.conta.coro=coristi; }
  if(service) out.attori.service=true;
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
function schedaCella(c){ return String(c==null?"":c).replace(/\r?\n/g," ").replace(/\|/g,"\\|").trim(); }
function schedaRigaMd(celle){ return "|"+celle.map(function(c){ var t=schedaCella(c); return t?" "+t+" ":" "; }).join("|")+"|"; }
function organicoGruppi(){
  var G=[], add=function(id,sez,s,p,t){ G.push({id:id,sez:sez,s:s,p:p,t:t}); };
  add("cor","FIATI","Corno","Corni",["corno"]); add("tr","FIATI","Tromba","Trombe",["tromba"]);
  add("tbn","FIATI","Trombone","Tromboni",["trombone","musTromboneBasso"]); add("tba","FIATI","Tuba","Tube",["tuba"]);
  add("fl","LEGNI","Flauto","Flauti",["flauto"]); add("ob","LEGNI","Oboe","Oboi",["oboe"]);
  add("cl","LEGNI","Clarinetto","Clarinetti",["clarinetto"]); add("fg","LEGNI","Fagotto","Fagotti",["fagotto"]);
  add("sxa","LEGNI","Sax alto","Sax alto",["saxalto"]); add("sxt","LEGNI","Sax tenore","Sax tenore",["saxtenore"]); add("sxb","LEGNI","Sax baritono","Sax baritono",["saxbaritono"]);
  add("bat","RITMICA","Batteria","Batterie",["batteria","edrums"]);
  add("tim","RITMICA","Timpani","Timpani",["timpani","timpani3","timpani2"]);
  add("perc","RITMICA","Percussionista","Percussioni",["percussioni","percussionistaR"]);   /* le PERSONE: gran cassa, piatti, rullante… sono strumenti, non esecutori (Simone, 12/11) */
  add("pf","RITMICA","Pianoforte","Pianoforti",["grancoda","mezzacoda","pianoverticale","stagepiano"]);
  add("tas","RITMICA","Tastiera","Tastiere",["tastiera","doppiatastiera","moogsub37","organohammond","clavicembalo","organoconsole"]);
  add("cel","RITMICA","Celesta","Celeste",["celesta"]);
  add("chi","RITMICA","Chitarra","Chitarre",["gtstand","gtacustica"]); add("bas","RITMICA","Basso","Bassi",["bassstand"]);
  add("arp","ARPA","Arpa","Arpe",["arpa"]);
  add("v1","ARCHI","Violino I","Violini I",["vln1x2","archi2leggio"]); add("v2","ARCHI","Violino II","Violini II",["vln2x2"]); add("vg","ARCHI","Violino","Violini",[]);   /* vg: violini senza sezione */
  add("vle","ARCHI","Viola","Viole",["violapost","violax2"]); add("vc","ARCHI","Violoncello","Violoncelli",["violoncello","cellix2"]);
  add("cb","ARCHI","Contrabbasso","Contrabbassi",["contrabbasso","cbx2"]);
  add("cant","VOCI","Cantante","Cantanti",["cantante"]); add("cori","VOCI","Corista","Coristi",["corista"]);
  return G;
}
function organicoGruppoDi(it){
  if(!it) return null;
  if(it.type==="vlnpost") return it.vsec===2 ? "v2" : (it.vsec===1 ? "v1" : "vg");   /* un violino senza sezione ha la sua riga: non si indovina I o II (Simone, 12/11) */
  var G=organicoGruppi(); for(var i=0;i<G.length;i++){ if(G[i].t.indexOf(it.type)>=0) return G[i].id; }
  return null;
}
function organicoPosti(it){ return (DOUBLE_TYPES[it.type] || (POSTAZ[it.type] && it.doppia===true)) ? 2 : 1; }
export { PRONTA_VOCI, prontaVoci, prontaCopre, prontaDaAggiungere, prontaInserisci, prontaPrepara, prontaRiempi, prontaRiempiRiga, prontaDaTogliere, prontaAttori };
