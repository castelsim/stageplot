// deno-lint-ignore-file
// @ts-nocheck
/* GENERATO da `node build.mjs` (scripts/scheda-filtro.mjs) dai sorgenti dell'app: NON modificare questo file.
   Conta le righe «da chiarire» come la pagina Produzione (src/scheda-tende.js, schedaDaChiarire): stessa regola, stesso numero. */
function uiT(k){ return k; }
function uiNome(k){ return k; }
function bar(cx,cy,w,d,cls,rx){ return '<rect class="'+(cls||'ic')+'" x="'+(cx-w/2)+'" y="'+(cy-d/2)+'" width="'+w+'" height="'+d+'" rx="'+(rx==null?3:rx)+'"/>'; }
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
var PIANO_RE_CHIESTO=[/chiesto il \d{1,2}\/\d{1,2} [^,;|·]+?, da confermare/i, /asked [^,;|·]+? on \d{1,2}\/\d{1,2}, to be confirmed/i];
function pianoChiesto(riga){
  var m=/chiesto il (\d{1,2}\/\d{1,2}) ([^,;|·]+?), da confermare/i.exec(riga); if(m) return {il:m[1], a:m[2]};
  m=/asked ([^,;|·]+?) on (\d{1,2}\/\d{1,2}), to be confirmed/i.exec(riga); return m ? {il:m[2], a:m[1]} : null;
}
function pianoSenzaChiesto(riga){ return String(riga).replace(PIANO_RE_CHIESTO[0], "da confermare").replace(PIANO_RE_CHIESTO[1], "to be confirmed"); }
var PIANO_FORME_APERTE=[
  {id:"A01",re:"\\bda chiarire\\b"},{id:"A02",re:"\\bda verificare\\b"},{id:"A03",re:"\\bda confermare\\b"},{id:"A04",re:"\\bda definire\\b"},
  {id:"A05",re:"\\bda sapere\\b"},{id:"A06",re:"\\bda decidere\\b"},{id:"A07",re:"\\bda firmare\\b"},{id:"A08",re:"\\bda scegliere\\b"},
  {id:"A09",re:"\\bnon arrivat\\w*"},{id:"A10",re:"\\bnon registrat\\w*"},{id:"A11",re:"\\bnon trovat\\w*"},{id:"A12",re:"\\bnon ancora\\b"},
  {id:"A13",re:"\\bnessuna fonte\\b"},{id:"A14",re:"\\bnessuna conferma\\b"},{id:"A15",re:"\\bin attesa\\b"},{id:"A16",re:"\\bdiscord\\w*"},
  {id:"A17",re:"\\btbc\\b"},{id:"A18",re:"\\bto be confirmed\\b"},{id:"A19",re:"\\btba\\b"},
  {id:"A20",re:"\\?\\s*(?:\\||$)"},
  {id:"A21",re:"\\boppure\\b"}
];
var PIANO_FONDO_CONTATTI=/^(referente|contatt|teatro|service|produzione|organizzatore|comune)/i;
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
function pianoTel(testo){
  var re=/\+?\d(?:[ .\-]?\d){7,14}(?!\d)/g, t=String(testo||""), m;   /* il numero oscurato ha 4 cifre: non arriva alle 8 richieste */
  while((m=re.exec(t))){
    var x=m[0];
    if(/^\d{1,2}[.\-]\d{1,2}[.\-]\d{2,4}$/.test(x) || !/^[+03]/.test(x)) continue;
    return x.replace(/[^\d+]/g,"");
  }
  return "";
}
function pianoContatti(voci){
  return (voci||[]).filter(function(v){ return PIANO_FONDO_CONTATTI.test(v.etichetta); })
    .map(function(v){ return {etichetta:v.etichetta, testo:v.testo, stato:v.stato, n:v.n, tel:pianoTel(v.testo), nota:v.nota}; });
}
var PIANO_RE_NOTA=/^[-*•]\s*(\d{1,2}\/\d{1,2})(?:\/(\d{2,4}))?\s+(\d{1,2}:\d{2})\s*[—–-]\s*(.*)$/;
var PIANO_RE_RIGA_NOTA=/^(\d{1,2}\/\d{1,2}(\/\d{2,4})?\s+\d{1,2}:\d{2}\s*[—–-]|›)/;
function pianoNote(sezioni){
  var out=[];
  (sezioni||[]).forEach(function(z){
    var ultima=null;
    String((z&&z.testo)||"").split("\n").forEach(function(riga){
      var c=/^\s+›\s?(.*)$/.exec(riga); if(c){ if(ultima) ultima.testo+=" "+c[1].trim(); return; }
      var m=PIANO_RE_NOTA.exec(riga.trim()); ultima=null; if(!m) return;
      var d=m[1].split("/");
      ultima={data:pianoDue(+d[0])+"/"+pianoDue(+d[1]), chiave:(m[2]||"")+pianoDue(+d[1])+pianoDue(+d[0])+pianoDue(+m[3].split(":")[0])+m[3].split(":")[1], ora:pianoDue(+m[3].split(":")[0])+":"+m[3].split(":")[1], testo:m[4].trim()};
      out.push(ultima);
    });
  });
  return out.sort(function(a,b){ return a.chiave<b.chiave?-1:a.chiave>b.chiave?1:0; });   /* l'ultima vince */
}
function pianoOreIn(testo){
  var re=/(?:^|[^\d\/.,])([01]?\d|2[0-3])[:.]([0-5]\d)(?![\d\/]|[.,]\d)/g, out=[], m;
  while((m=re.exec(testo))){ out.push(pianoDue(+m[1])+":"+m[2]); re.lastIndex=m.index+m[0].length-1; }
  return out;
}
function pianoOreSmentite(testo){
  var p=pianoPiega(testo), via=[], re=/\b(non (?:e )?piu(?! (?:tardi|di)\b)|sostituisc\w*|anziche|invece del\w*|prima era\w*|al posto del\w*)\b/g, m;
  while((m=re.exec(p))) via=via.concat(pianoOreIn(p.slice(m.index, m.index+60).split(/[;(]|\.(?!\d)/)[0]).slice(0,1));   /* solo la prima: dopo di lei viene l'ora nuova */
  return via;
}
function pianoNoteApplica(sezioni, giornata, voci){
  pianoNote(sezioni).forEach(function(n){
    var via=pianoOreSmentite(n.testo), e=/^([^:—–.]{2,40}):\s/.exec(pianoPiega(n.testo)), et=e?e[1].trim():"";
    var segna=function(r){ r.nota={data:n.data, ora:n.ora, testo:n.testo}; r.stato="da_chiarire"; };
    (giornata||[]).forEach(function(r){ if(r.ora && via.indexOf(r.ora)>=0) segna(r); });
    (voci||[]).forEach(function(v){
      var testo=(v.etichetta?v.etichetta+": ":"")+v.testo;
      if(PIANO_RE_RIGA_NOTA.test(testo)) return;   /* le righe di una nota, scritte dentro Logistica o Pasti, non si segnano da sole */
      if(pianoOreIn(testo).some(function(o){ return via.indexOf(o)>=0; }) || (et && pianoPiega(v.etichetta)===et && v.stato==="da_chiarire")) segna(v);
    });
  });
}
function pianoDaChiudere(giornata, luogo, pasti, info){
  var out=[];
  (giornata||[]).forEach(function(r){ if(r.stato==="da_chiarire") out.push({sez:"convocazioni", n:r.n, titolo:r.cosa||r.quando||"—", sotto:[r.giorno, r.ora, r.chi, r.dove].filter(Boolean).join(" · ")}); });
  [["logistica",luogo],["pasti",pasti],["info",info]].forEach(function(z){
    (z[1]||[]).forEach(function(v){ if(v.stato==="da_chiarire") out.push({sez:z[0], n:v.n, titolo:v.etichetta||v.testo, sotto:v.etichetta?v.testo:""}); });
  });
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
function pianoModello(sezioni, opz){
  opz=opz||{};
  var t={}; (sezioni||[]).forEach(function(z){ if(z && typeof z.sezione==="string") t[z.sezione]=String(z.testo||""); });
  var piena=function(k){ return !schedaVuota(t[k]); };
  var giornata=piena("convocazioni")?pianoGiornata(t.convocazioni, {prudente:true}):[];
  var logistica=pianoVoci(t.logistica), pasti=pianoPastiLetti(pianoVoci(t.pasti)), info=pianoVoci(t.info);
  pianoNoteApplica(sezioni, giornata, logistica.concat(pasti, info));
  var contatti=pianoContatti(logistica);
  var chiudere=pianoDaChiudere(giornata, logistica, pasti, info);
  var resto=[];
  ["organico","scaletta","mixerini","note","post_concerto","info"].forEach(function(k){
    if(!piena(k)) return;
    var righe=String(t[k]).split("\n").map(function(r){ return r.trim(); }).filter(Boolean);
    var tab=righe.filter(function(r){ return !!schedaCelle(r); });
    var n=tab.length ? tab.filter(function(r,i){ return !(i<2) && !schedaCelle(r).every(function(c){ return c===""; }); }).length : righe.length;
    resto.push({sez:k, quante:n, daChiarire:schedaConta(t[k])});
  });
  var iso=pianoData(t.info, opz.evDate);
  var vuoto=!giornata.length && !logistica.length && !pasti.length && !chiudere.length && !resto.length;
  return {
    giornata:giornata, pasti:pasti, luogo:logistica.filter(function(v){ return !PIANO_FONDO_CONTATTI.test(v.etichetta); }), contatti:contatti,
    chiudere:chiudere, resto:resto, giorni:pianoGiorni(iso, opz.oggi), vuoto:vuoto,
    tuttoChiaro:false   /* la macchina non dice mai «chiaro» (28/12): segnala i dubbi che riconosce, che una cosa è decisa lo dice una persona */
  };
}
var PIANO_PASTI=/\b(pranzo|cena|colazione|merenda|pasti|pasto|catering|buffet|spuntino|rinfresco|ristorante|brunch|aperitivo|lunch|dinner|breakfast|snack|meals?)\b/;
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
function pianoVPasto(ora, cosa){
  var m=new RegExp("^(?:"+PIANO_V_DI+"\\s+)?("+PIANO_V_PASTO+")"+PIANO_V_FINE+PIANO_V_GRUPPO,"i").exec(cosa); if(!m || m[0].length>60) return null;
  var fascia=PIANO_V_QUANDO[pianoPiega(m[1])]; if(fascia && (+ora.slice(0,2)<fascia[0] || +ora.slice(0,2)>fascia[1])) return null;
  var coda=cosa.slice(m[0].length); if(/^-\S/.test(coda)) return null;   /* «cena-buffet» è una parola sola */
  var resto=coda.replace(/^[\s:,;.·–—-]+/,"");
  /* dopo il nome del pasto: niente, un posto, quanti, chi o il menu. «lunch break», «cena, puntamento luci» restano come sono */
  if(resto && !/^(?:(?:al|allo|alla|ai|in|nel|nella|nei|presso|da|dal|dalla|at)(?![a-zà-ÿ])|all['’]|\(|per\s+\d|\d{1,3}\s+(?:persone|persona|pax|coperti|people|guests)(?![a-z])|offert\w|paga\s|se ne occupa\s|men[uù](?![a-z]))/i.test(resto)) return null;
  var p=pianoPiega(resto); if(PIANO_V_DOPO.test(p) || /a leggio|sul palco|\d{1,2}[:.]\d\d|\?/.test(p)) return null;
  var etic=m[0], testo=ora+(resto ? (resto.charAt(0)==="(" ? " " : ", ")+resto : ""), riga=etic+": "+testo;
  var d=orariDividi(riga); if(!d || d.ora!==ora.split("-")[0] || !giornataPasto({etichetta:etic, testo:testo, stato:pianoStatoPiano(riga)})) return null;
  return riga;
}
function pianoNaturale(t){
  var p=pianoInizio(t), n=p ? {ora:pianoOraTesto(p), cosa:p.cosa} : t.length<=200 ? pianoVNaturale(t) : null;
  if(n) n.pasto=t.length<=200 ? pianoVPasto(n.ora, n.cosa) : null;
  return n;
}
function pianoPezzi(riga){ var m=/^(\s*(?:[-*•]\s+)?)([\s\S]*?)(\s*)$/.exec(String(riga)); return {pre:m[1], corpo:m[2], post:m[3]}; }
var PIANO_RE_ETIC=/^([^:|]{1,60}):(?:(\s+)([\s\S]*))?$/;
function pianoUnaRiga(v){ return String(v==null?"":v).replace(/[\r\n]+/g," ").trim(); }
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
var PRODUZIONE_UNICA=(function(){ try{ return !/[?&]produzione=vecchia\b/.test(location.search); }catch(e){ return true; } })();
function produzioneUnicaAttiva(){ return PRODUZIONE_UNICA; }
function giornataMinuti(h){ return +h.slice(0,2)*60 + +h.slice(3,5); }
function giornataIso(giorno, iso){
  if(!giorno || !iso) return iso||"";
  var anno=+iso.slice(0,4), mm=+giorno.slice(3,5), em=+iso.slice(5,7);
  if(em<=2 && mm>=11) anno--; else if(em>=11 && mm<=2) anno++;
  return dataIsoValida(anno+"-"+giorno.slice(3,5)+"-"+giorno.slice(0,2));   /* «45/13»: nessuna data */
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
function giornataRigaConv(r){
  var quando=pianoTogli(r.quando).trim() ? r.quando : "";   /* «da chiarire» nella cella dell'ora è già il cartellino */
  var lungo=!r.ora && quando.length>8;
  var sotto=[lungo?quando:"", r.chi, r.dove, r.fine?"→ "+r.fine:""].filter(Boolean);
  if(!r.chi && !r.dove && r.appunto) sotto.push(r.appunto);
  return {k:"conv", sez:"convocazioni", blocco:"giornata", n:r.n, ora:r.ora, quando:lungo?"":quando, ordine:r.ora||r.ord||"", dopo:!!r.dopo, giorno:r.giorno,
    cosa:r.cosa||"—", sotto:sotto.join(" · "), tag:r.stato==="da_chiarire", nota:r.nota||null,
    /* nella pagina unica non c'è più la tabella intera: la Nota si legge sotto la riga anche quando ci sono chi e dove */
    appunto:produzioneUnicaAttiva() ? (r.extra||[]).filter(function(x){ return (r.chi||r.dove||x!==r.appunto) && pianoTogli(String(x)).trim(); }).join(" · ") : ""};
}
function giornataModello(sezioni, opz){
  var ad=opz.adesso, m=pianoModello(sezioni, {oggi:ad.giorno, evDate:opz.evDate});
  var t={}; (sezioni||[]).forEach(function(z){ if(z) t[z.sezione]=String(z.testo||""); });
  var iso=pianoData(t.info, opz.evDate);
  var righe=m.giornata.map(giornataRigaConv);
  var piuGiorni=m.giornata.some(function(r){ return r.giorno!==m.giornata[0].giorno; });
  /* un pasto con la data va nel suo giorno; con più giorni, senza data non si sa di quale sia: resta solo nel blocco Pasti */
  var casa=iso ? iso.slice(8,10)+"/"+iso.slice(5,7) : "", giornoDi=function(r){ return r.giorno||casa; }, unico=(m.giornata.length && m.giornata[0].giorno) || casa;   /* una riga senza giorno è del giorno dell'evento */
  var primo=righe.length ? giornataIso(righe[0].giorno, iso) : "", ultimo=righe.length ? giornataIso(righe[righe.length-1].giorno, iso) : "";
  m.pasti.forEach(function(v){
    var q=giornataLetto(v), p=giornataPasto(q); if(!p) return;
    var giorno=righe.length?righe[0].giorno:"", da=0, a=righe.length;   /* da-a: le righe del suo giorno */
    if(!piuGiorni){ if(p.giorno && p.giorno!==unico) return; }
    else {
      if(!p.giorno) return;
      giorno=p.giorno;
      while(da<righe.length && righe[da].giorno!==giorno) da++;
      if(da===righe.length) for(da=0; da<righe.length && giornoDi(righe[da])!==giorno; ) da++;
      if(da<righe.length){ a=da; while(a<righe.length && giornoDi(righe[a])===giorno) a++; giorno=righe[da].giorno; }
      else {   /* un giorno di mezzo senza altri orari: al suo posto; fuori dai giorni dell'evento no */
        var suo=iso ? giornataIso(giorno, iso) : ""; if(!suo || !primo || !ultimo || suo<primo || suo>ultimo) return;
        da=0; while(da<righe.length && giornataIso(righe[da].giorno, iso)<suo) da++;
        a=da;
      }
    }
    var sue=righe.slice(da, a);
    /* si toglie solo se è già scritto fra gli orari: stesso giorno, stessa ora e tutte le sue parole in quella riga */
    var parole=pianoPiega(q.etichetta.replace(GIORNATA_RE_DATA," ")).split(/\s+/).filter(function(w){ return w && !/^(del|di|il|on|of|the)$/.test(w); });
    var uguale=sue.filter(function(r){ if(r.k!=="conv" || r.ora!==p.ora || !PIANO_PASTI.test(pianoPiega(r.cosa))) return false;
      var la=pianoPiega(r.cosa+" "+r.sotto); return parole.every(function(w){ return la.indexOf(w)>=0; }) && giornataStessoGruppo(m, r.n, q); })[0];
    if(uguale){ giornataUnisci(uguale, p.sotto); giornataUnisciPersone(uguale, q); return; }   /* una voce sola, coi dati di tutte e due le righe */
    /* stesso pasto con un'altra ora: non si sceglie e non si raddoppia, la domanda la porta la riga degli orari */
    var domanda=giornataPastiOre(m, piuGiorni).filter(function(d){ return d.pasto===v.n; })[0];
    if(domanda){ var rc=righe.filter(function(r){ return r.k==="conv" && r.n===domanda.conv; })[0]; giornataUnisci(rc, p.sotto); giornataUnisciPersone(rc, q); giornataUnisci(rc, domanda.domanda); rc.tag=true; return; }
    var sera=sue.some(function(r){ return r.ordine>="18:00"; }), dopo=p.ora<"05:00" && sera;
    var chiave=function(o, d){ return d ? pianoDue(+o.slice(0,2)+24)+o.slice(2) : o; };
    var x={k:"pasto", sez:"pasti", blocco:"pasti", n:v.n, ora:p.ora, quando:"", ordine:p.ora, dopo:dopo, giorno:giorno, cosa:q.etichetta==="Pasto" && v.letto ? uiT("foglio.pasto") : q.etichetta, sotto:p.sotto, tag:false, nota:null};
    var i=da; while(i<a && (!righe[i].ordine || chiave(righe[i].ordine, righe[i].dopo)<=chiave(p.ora, dopo))) i++;
    /* le righe senza ora in coda restano in coda */
    while(i>da && !righe[i-1].ordine && i===a) i--;
    righe.splice(i,0,x);
  });
  var adessoMin=giornataMinuti(ad.ora);
  righe.forEach(function(r){
    r.iso=giornataIso(r.giorno, iso);
    var diff=r.iso ? Math.round((Date.parse(r.iso+"T00:00:00Z")-Date.parse(ad.giorno+"T00:00:00Z"))/86400000) : null;
    r.diff=diff;
    r.manca=(diff===null || !r.ordine) ? null : diff*1440 + giornataMinuti(r.ordine) + (r.dopo?1440:0) - adessoMin;
  });
  var prossima=null;
  righe.some(function(r, i){
    if(!r.ora || r.manca===null || r.manca<0) return false;
    prossima=r.diff>=1 ? {i:i, giorni:r.diff} : {i:i, min:r.manca}; return true;
  });
  /* «dal vivo»: oggi è un giorno della scheda, o la serata di ieri non è ancora finita. Altrimenti niente grigio e niente «adesso». */
  var vivo=righe.some(function(r){ return r.diff===0; }) || (!!prossima && righe[prossima.i].diff<=0);
  var qui=-1;
  if(vivo){
    righe.forEach(function(r){ r.passata=r.manca!==null && r.manca<0; });
    righe.some(function(r, i){ if(r.manca!==null && r.manca>0){ qui=i; return true; } return false; });
    if(qui<0) righe.forEach(function(r, i){ if(r.manca!==null) qui=i+1; });
  }
  var giorni=iso ? Math.round((Date.parse(iso+"T00:00:00Z")-Date.parse(ad.giorno+"T00:00:00Z"))/86400000) : null;
  var quando=vivo ? "oggi" : giorni===1 ? "domani" : "";
  return {m:m, iso:iso, giorni:giorni, quando:quando, righe:righe, prossima:prossima, adesso:qui, piuGiorni:piuGiorni, vivo:vivo};
}
function giornataDomanda(t){ var q=pianoTogli(String(t||"")).trim(); return /\?/.test(q) ? q : String(t||""); }
function giornataParole(t){ return pianoPiega(String(t).replace(/\s*·\s*\d+\s*$/,"")).replace(/[^a-z0-9\s]/g," ").split(/\s+/).filter(Boolean).sort().join(" "); }
function giornataPersone(t){ var m=/·\s*(\d+)\s*$/.exec(String(t||"")); return m?m[1]:""; }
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
function giornataStessoGruppo(m, n, q){
  var r=m.giornata.filter(function(x){ return x.n===n; })[0];
  return !!r && giornataGruppi(r.cosa+" "+(r.chi||""))===giornataGruppiPasto(q);
}
function giornataUnisci(r, testo){
  String(testo||"").split(" · ").forEach(function(x){ if(x && (" · "+r.sotto+" · ").indexOf(" · "+x+" · ")<0) r.sotto=r.sotto ? r.sotto+" · "+x : x; });
}
function giornataLetto(v){ return v.letto ? {etichetta:v.letto.etichetta, testo:v.letto.testo, stato:v.stato} : v; }
function giornataUnisciPersone(r, q){
  var n=giornataPersone(q.etichetta); if(n && !new RegExp("(^|\\D)"+n+"(\\D|$)").test(r.cosa+" "+r.sotto)) giornataUnisci(r, uiT("tende.persone",{n:n}));
}
function giornataGemelli(m, piuGiorni){
  var out=[]; if(piuGiorni) return out;
  var nome=function(v){ return giornataParole(giornataLetto(v).etichetta); };
  m.pasti.forEach(function(v){
    var q=giornataLetto(v), p=giornataPasto(q), parole=nome(v);
    if(!p || p.fine || !PIANO_PASTI.test(pianoPiega(q.etichetta)) || pianoPiega(q.etichetta)==="pasto") return;
    if(m.pasti.filter(function(y){ return nome(y)===parole; }).length!==1) return;
    var righe=m.giornata.filter(function(r){ return giornataParole(r.cosa)===parole || giornataParole(r.cosa+" "+(r.chi||""))===parole; });
    if(righe.length!==1 || !righe[0].ora || righe[0].fine || (p.giorno && p.giorno!==righe[0].giorno) || !giornataStessoGruppo(m, righe[0].n, q)) return;
    out.push({conv:righe[0].n, pasto:v.n, oraConv:righe[0].ora, oraPasto:p.ora, parole:parole, nome:String(righe[0].cosa).replace(/\s*·\s*\d+\s*$/,"")});
  });
  return out;
}
function giornataPastiOre(m, piuGiorni){
  return giornataGemelli(m, piuGiorni).filter(function(d){ return d.oraConv!==d.oraPasto && !/(^| )(pasto|pasti|meals?|catering|buffet|snack|spuntino|rinfresco)( |$)/.test(d.parole); }).map(function(d){
    var due=[d.oraConv, d.oraPasto].sort();
    return {ore:true, conv:d.conv, pasto:d.pasto, domanda:uiT("scheda.giornata.oQuale",{a:due[0], b:due[1]}), nome:d.nome};
  });
}
function giornataPastiNumeri(G){
  var out=[], m=G.m; if(G.piuGiorni) return out;
  m.pasti.forEach(function(v){
    var parole=giornataParole(v.etichetta), b=giornataPersone(v.etichetta);
    if(!b || !PIANO_PASTI.test(pianoPiega(v.etichetta))) return;
    if(m.pasti.filter(function(y){ return giornataParole(y.etichetta)===parole; }).length!==1) return;
    var righe=m.giornata.filter(function(r){ return giornataParole(r.cosa)===parole || giornataParole(r.cosa+" "+(r.chi||""))===parole; });
    if(righe.length!==1) return;
    var r=righe[0], a=giornataPersone(r.cosa)||giornataPersone(r.cosa+" "+(r.chi||"")), ore=pianoOreIn(v.etichetta+" "+v.testo);
    if(a && a!==b && !(ore.length && ore.indexOf(r.ora)<0)) out.push({conv:r.n, pasto:v.n, domanda:uiT("scheda.giornata.oQuale",{a:a, b:b}), nome:String(r.cosa).replace(/\s*·\s*\d+\s*$/,"")});
  });
  return out;
}
function giornataPastiDoppi(G, aperte, proposte){
  var via={}, testi={}, gemelli={}, piu={}, m=G.m;
  if(G.piuGiorni) return {via:via, testi:testi, gemelli:gemelli, piu:piu};
  var aperta=function(sez, n){ return aperte.filter(function(x){ return x.sez===sez && x.n===n; })[0]; };
  m.pasti.forEach(function(v){
    var parole=giornataParole(v.etichetta);
    if(!PIANO_PASTI.test(pianoPiega(v.etichetta)) || !aperta("pasti", v.n)) return;
    if(m.pasti.filter(function(y){ return giornataParole(y.etichetta)===parole; }).length!==1) return;
    var righe=m.giornata.filter(function(r){ return giornataParole(r.cosa)===parole || giornataParole(r.cosa+" "+(r.chi||""))===parole; });
    if(righe.length!==1 || !aperta("convocazioni", righe[0].n)) return;
    var r=righe[0]; if(proposte[r.n]) return;
    var ore=pianoOreIn(v.etichetta+" "+v.testo); if(ore.length && ore.indexOf(r.ora)<0) return;
    var riga=G.righe.filter(function(y){ return y.k==="conv" && y.n===r.n; })[0];
    var a=giornataDomanda((riga&&riga.sotto)||""), chiesto=!!pianoChiesto(v.testo), detto=chiesto ? pianoSenzaChiesto(v.testo) : v.testo;
    if(chiesto && /^\s*(se ne occupa)?[\s,;·-]*(da confermare|to be confirmed)?\.?\s*$/i.test(detto)) detto="";
    var b=giornataDomanda(detto);   /* «chiesto il…» non è una seconda domanda: lo dice la riga in attesa */
    var daPasto=!/\?/.test(a) && /\?/.test(b), primo=daPasto?b:a, secondo=daPasto?a:b;
    /* «chi se ne occupa» è già detto solo se la frase che resta parla davvero di chi se ne occupa */
    var gia=" "+giornataParole(primo)+" "+parole+" da chiarire "+(chiesto?"confermare to be confirmed ":"")+(/occupa/i.test(primo)?"chi se ne occupa ":"");
    var altro=giornataParole(secondo).split(" ").some(function(w){ return w && gia.indexOf(" "+w+" ")<0; });
    via[daPasto ? "convocazioni:"+r.n : "pasti:"+v.n]=1;
    gemelli[daPasto ? "pasti:"+v.n : "convocazioni:"+r.n]=daPasto ? {sez:"convocazioni", n:r.n} : {sez:"pasti", n:v.n};   /* la riga nascosta: «Chiedi» e «chiesto il…» valgono anche per lei */
    if(altro || (chiesto && /\?/.test(a) && !/occupa|\bpensa/i.test(a))) piu[daPasto ? "pasti:"+v.n : "convocazioni:"+r.n]=1;
    testi[daPasto ? "pasti:"+v.n : "convocazioni:"+r.n]=[primo, altro||/\d/.test(secondo)?secondo:""].filter(Boolean).join(" · ");
  });
  return {via:via, testi:testi, gemelli:gemelli, piu:piu};
}
function giornataChiaviAperte(G, m, senza, proposte){
    var aperte=m.chiudere.filter(function(x){ return !(x.sez==="convocazioni" && senza[x.n]); });
    var D=giornataPastiDoppi(G, aperte, proposte); aperte=aperte.filter(function(x){ return !D.via[x.sez+":"+x.n]; });
    /* la voce dei numeri c'è anche se nessuna delle due righe è «da chiarire»; con una nota che smentisce l'ora resta la sua, e questa si aggiunge */
    var N=giornataPastiNumeri(G).concat(giornataPastiOre(m, G.piuGiorni)), numeri={};
    N.forEach(function(d){
      var c=aperte.filter(function(x){ return x.sez==="convocazioni" && x.n===d.conv; })[0], p=aperte.filter(function(x){ return x.sez==="pasti" && x.n===d.pasto; })[0];
      if(proposte[d.conv] && d.ore) return;   /* la nota apre già la riga */
      if(proposte[d.conv]){ if(!p) aperte.push({sez:"pasti", n:d.pasto, titolo:d.nome}); numeri["pasti:"+d.pasto]=d; return; }
      if(!c && !p) aperte.push({sez:"convocazioni", n:d.conv, titolo:d.nome});
      else if(c && p) aperte=aperte.filter(function(x){ return x!==p; });
      numeri[(c||!p) ? "convocazioni:"+d.conv : "pasti:"+d.pasto]=d;
      D.gemelli[(c||!p) ? "convocazioni:"+d.conv : "pasti:"+d.pasto]=(c||!p) ? {sez:"pasti", n:d.pasto} : {sez:"convocazioni", n:d.conv};
    });
    var tieni=function(x){ var k=x.sez+":"+x.n; return !!(numeri[k] || D.piu[k]); };
    return {aperte:aperte, D:D, numeri:numeri, tieni:tieni};
}
function giornataOraProposta(testo, vecchia){
  var p=pianoPiega(testo), o="0?"+(+vecchia.slice(0,2))+"[:.]"+vecchia.slice(3), ora="((?:[01]?\\d|2[0-3])[:.][0-5]\\d)";
  var via="(?:non (?:e )?piu|anziche|invece del\\w*|al posto del\\w*|sostituisc\\w*)\\s+(?:alle |le |delle |dalle )?"+o+"(?![\\d:.]|\\s*[-–]\\s*\\d)";
  var m=new RegExp("(?:^|[^\\d:.\\-–])"+ora+"\\s*[,;(]?\\s*(?:e )?"+via).exec(p) || new RegExp(via+"\\s*[,;]?\\s*(?:ma|bensi)\\s+(?:alle |le )?"+ora+"(?![\\d])").exec(p);
  if(!m) return "";
  var x=m[1].split(/[:.]/); return pianoDue(+x[0])+":"+x[1];
}
function giornataImpronta(t){ var h=5381, i; t=String(t); for(i=0;i<t.length;i++) h=((h<<5)+h+t.charCodeAt(i))>>>0; return h.toString(36); }
function giornataSmentita(r){
  if(!r.nota || r.k!=="conv" || !r.ora || pianoOreSmentite(r.nota.testo).indexOf(r.ora)<0) return null;
  /* e solo se, tolte le ore smentite, nella nota ne resta UNA: con due scelte o una fascia non si sceglie */
  var via=pianoOreSmentite(r.nota.testo), altre=pianoOreIn(r.nota.testo).filter(function(o, i, t){ return via.indexOf(o)<0 && t.indexOf(o)===i; });
  var nuova=giornataOraProposta(r.nota.testo, r.ora); if(altre.length!==1 || altre[0]!==nuova) nuova="";
  return {chiave:r.nota.data+" "+r.nota.ora+"|"+r.ora+"|"+giornataImpronta([r.giorno, r.cosa, r.sotto].join("\n")), nuova:nuova};
}
var ORARI_RE_DOVE=/^(?:(?:al|allo|alla|all['’]|ai|in|nel|nella|nei|presso|da|dal|dalla|at|in the|at the)\s+)?(?:ristorante|trattoria|pizzeria|osteria|locanda|bar|foyer|camerin\w*|sala|salone|mensa|hotel|albergo|agriturismo|teatro|palco|retropalco|backstage|cortile|chiostro|canteen|restaurant|dressing room\w*|green room)\b/i;
function orariParole(t){ return String(t||"").replace(/[\s!"#'()*,\-.\/:;<=>?@\[\\\]^_`{|}~«»“”‘’·–—…]+/g," ").trim().split(" ").filter(Boolean).map(function(w){ return w.replace(/^0+(?=\d)/,""); }); }
var ORARI_DOMANDA="(?:chiesto il \\d{1,2}/\\d{1,2} [^,;|·]+, da confermare|asked [^,;|·]+ on \\d{1,2}/\\d{1,2}, to be confirmed)";
function orariDomande(t){ return String(t||"").match(new RegExp(ORARI_DOMANDA,"gi"))||[]; }
function orariDividi(riga){
  var corpo=pianoPezzi(riga).corpo, intero=corpo, chiesto=orariDomande(corpo); if(chiesto.length>1) return null;
  if(chiesto.length) corpo=corpo.replace(new RegExp("\\s*\\(\\s*"+ORARI_DOMANDA+"\\s*\\)|\\s*[;,—·]?\\s*"+ORARI_DOMANDA,"i"), function(x, i, tutto){ return /:\s*$/.test(tutto.slice(0,i)) ? " " : ""; });
  var m=PIANO_RE_ETIC.exec(corpo.replace(/\s+$/,"")); if(!m || !PIANO_PASTI.test(pianoPiega(m[1]))) return null;
  var et=m[1].trim(), testo=String(m[3]||"").trim(), c={cosa:"", giorno:"", ora:"", fine:"", quanti:"", dove:"", se_ne_occupa:"", paga:"", nota:"", stato:"", attesa:""};
  if(/\([^)]*[,;]/.test(testo) || pianoOreIn(et).length) return null;
  /* la data è del pasto solo nell'etichetta o in testa: più avanti può essere quella di una mail o di un menu, e resta dov'è scritta */
  var date=giornataDateIn(et), qui=giornataDateIn(testo)[0], inTesta=!!qui && testo.indexOf(qui.scritta)===0; if(date.length+(inTesta?1:0)>1) return null;
  if(inTesta) date=[qui];
  if(date.length){ c.giorno=date[0].giorno; if(!/^\D*\d{1,2}\/\d{1,2}$/.test(date[0].scritta)) return null; et=et.replace(date[0].scritta," "); if(inTesta) testo=testo.slice(qui.scritta.length); }
  var n=/^(.*?)\s*·\s*(\d{1,3})\s*$/.exec(et); if(n){ et=n[1]; c.quanti=n[2]; }
  c.cosa=et.replace(/\s+/g," ").trim(); if(!c.cosa) return null;
  var ore=pianoOreIn(testo), fascia=/(?:\b(?:alle ore|alle|dalle ore|dalle|ore|at)\s+)?([01]?\d|2[0-3])[:.]([0-5]\d)(?:\s*(?:[-–—]|alle(?: ore)?)\s*([01]?\d|2[0-3])[:.]([0-5]\d))?/i.exec(testo);
  if(ore.length){
    if(!fascia || ore.length!==(fascia[3]?2:1) || GIORNATA_RE_NON_PASTO.test(pianoPiega(testo))) return null;   /* un prezzo, una scadenza, due turni: non si sceglie */
    if(!/(^|[,;–—-])\s*$/.test(testo.slice(0, fascia.index)) || !/^\s*(\(\s*tbc\s*\)\s*)?($|[,;–—-])/i.test(testo.slice(fascia.index+fascia[0].length))) return null;
    c.ora=pianoDue(+fascia[1])+":"+fascia[2]; if(fascia[3]) c.fine=pianoDue(+fascia[3])+":"+fascia[4];
    testo=testo.slice(0, fascia.index)+","+testo.slice(fascia.index+fascia[0].length);
  }
  var nota=[], dubbio=false;
  /* la virgola fra due cifre è di un numero («12,50», «1,5 litri»): non divide */
  testo.replace(/(\d),(?=\d)/g,"$1\u0001").split(/[,;]|\s[–—]\s|\s·\s/).forEach(function(p){
    p=p.replace(/\u0001/g,",").trim(); if(!p) return;
    var x;
    if(/^\(?\s*(da (chiarire|confermare|definire|verificare)|tbc|to be confirmed)\s*\)?\.?$/i.test(p)){ dubbio=true; return; }
    if(/^(chi )?(se ne occupa|ci pensa)\s*\??\s*:?\s*(da (chiarire|confermare|definire))?\.?$/i.test(p)){ c.attesa="chi se ne occupa ci pensa"; return; }
    if(!c.quanti && (x=/^(\d{1,3}) (persone|persona|pasti|coperti|pax)$/i.exec(p)) && +x[1]>0){ c.quanti=x[1]; return; }
    if(!c.se_ne_occupa && (x=/^(?:se ne occupa|ci pensa)\s*:?\s+(.+)$/i.exec(p)) && !/\?/.test(p) && !PIANO_RE_DUBBIO.test(p)){ c.se_ne_occupa=x[1]; return; }
    if(!c.paga && (x=/^paga\s+(.+)$/i.exec(p)) && !/[\d?€$£()|]/.test(p) && !PIANO_RE_DUBBIO.test(p)){ c.paga=x[1]; return; }
    if(!c.dove && ORARI_RE_DOVE.test(p) && !/[\d?]/.test(p)){ c.dove=p; return; }
    nota.push(p);
  });
  c.nota=nota.join(", "); if(dubbio||c.attesa) c.stato="da_chiarire";
  if(chiesto.length && c.se_ne_occupa) return null;   /* «ci pensa» e una domanda insieme: per il server la prima è la risposta */
  if(chiesto.length) c.stato="da_chiarire";
  if(orariTitolo(c.cosa).quale.length>40 || (c.cosa+" "+c.giorno).length>60) return null;
  /* un nome E «chi se ne occupa?» (delle bibite): i campi ne tengono uno solo. Segni nell'etichetta («**Cena**», «Cena-buffet») e spazi doppi: ricomposti si romperebbero */
  var et2=orariTitolo(c.cosa); if((c.attesa && c.se_ne_occupa) || [et2.quale, et2.per_chi].filter(Boolean).join(" ")!==c.cosa || /\(\s*\)/.test(c.cosa) || /\S\s{2,}\S/.test(intero)) return null;
  /* il controllo che blocca: composta dai campi, la riga deve avere ancora TUTTE le parole di prima, com'erano. «30 pasti», «dalle 19:30», «da confermare» diventerebbero
     altre parole: la riga resta intera. Cambiano solo l'ordine, i segni fra un pezzo e l'altro e la forma dell'ora («9.00» → «09:00») */
  var ha={}; orariParole(orariComposta(c, dubbio && !chiesto.length)+" "+(chiesto[0]||"")).forEach(function(w){ ha[w]=(ha[w]||0)+1; });
  if(orariParole(intero).some(function(w){ return !(ha[w]-->0); })) return null;
  c.esplicito=dubbio ? "1" : "";   /* «da chiarire» scritto da qualcuno: non lo risolve sapere chi se ne occupa */
  return c;
}
function orariComposta(c, dubbio){
  var x=[c.ora+(c.fine?"-"+c.fine:""), c.quanti && c.quanti+(c.quanti==="1"?" persona":" persone"), c.dove, c.se_ne_occupa && "se ne occupa "+c.se_ne_occupa, c.paga && "paga "+c.paga].filter(Boolean).join(", ");
  x=[x, [c.nota, c.attesa && "chi se ne occupa?"].filter(Boolean).join(", ")].filter(Boolean).join("; ");
  return [c.cosa, c.giorno].filter(Boolean).join(" ")+": "+x+(dubbio && pianoStatoPiano(x)==="chiaro" ? "; da chiarire" : "");
}
function orariTitolo(t){
  t=pianoUnaRiga(t).replace(/[:|]/g," ").replace(/\s+/g," ").trim(); var m=PIANO_PASTI.exec(pianoPiega(t)), i=m && pianoPiega(t).length===t.length ? m.index+m[0].length : t.length;
  return {quale:t.slice(0,i).trim(), per_chi:t.slice(i).trim()};
}
var TENDE_ORDINE=["logistica","contatti","pasti","organico","scaletta","mixerini","materiali","note","info","post_concerto"];
function tendeAperte(testo, sezione){
  var out=[], testa=null, n=0, inTab=0, titoli={}, scaletta=sezione==="scaletta";
  /* parole intere: «Football» non contiene «tba»; il corsivo («_tba_») sì (senza lookbehind: i Safari vecchi non lo leggono) */
  var segno=function(x){ return new RegExp("(?:^|[^a-zà-ÿ0-9])(?:"+PIANO_RE_TAG.source+")(?![a-zà-ÿ0-9])","i").test(x); };
  /* in una cella del titolo serve un segno di chi scrive, o un titolo che è esso stesso un dubbio («?», «A oppure B?») */
  var titoloAperto=function(x){ var t=x.trim(); return segno(t) || /^\?+$/.test(t) || /\boppure\b.*\?$/i.test(t) || /^(titolo|brano|title|song)\b.*(non ancora|\?)/i.test(t); };
  var celle=function(r){ return r.replace(/^\||\|$/g,"").split("|"); };
  var apertaRiga=function(r){
    if(!scaletta) return pianoStatoPiano(r)==="da_chiarire";
    return pianoStato("| "+celle(r).map(function(c,i){ return !titoli[i] ? c.trim() : titoloAperto(c) ? "da chiarire" : "x"; }).join(" | ")+" |")==="da_chiarire";
  };
  String(testo||"").split("\n").forEach(function(x){
    var r=x.trim();
    if(r.charAt(0)==="|"){
      inTab++;
      if(inTab===1){ testa=[x]; titoli={}; celle(r).forEach(function(c,i){ if(/titol|title|bran[oi]|canzon|song/.test(pianoPiega(c))) titoli[i]=true; }); return; }
      if(/^\|[\s:|-]+\|?$/.test(r)){ if(testa) testa.push(x); return; }
      if(apertaRiga(r)){ if(testa){ out=out.concat(testa); testa=null; } out.push(x); n++; }
      return;
    }
    inTab=0; testa=null;
    if(r && !/^#/.test(r) && (scaletta ? segno(r) : pianoStatoPiano(r)==="da_chiarire")){ out.push("", x); n++; }
  });
  return {n:n, testo:out.join("\n")};
}
function tendeVociVisibili(voci, q){
  if(!q) return voci;
  return voci.filter(function(x){
    if(x.tieni) return true;
    var su=function(r){ return pianoStessaRiga(r, x); };
    if(q.attesa.some(su)) return false;
    return q.righe.some(su) || !q.coperte.some(su);
  });
}
function tendeSomma(sezioni, m, voci){
  var sez={}; (sezioni||[]).forEach(function(z){ if(z) sez[z.sezione]=z; });
  var testo=function(x){ return sez[x] ? String(sez[x].testo||"") : ""; };
  var contattiN={}; m.contatti.forEach(function(v){ contattiN[v.n]=1; });
  var per={}; voci.forEach(function(x){ var q=x.sez==="logistica"&&contattiN[x.n] ? "contatti" : x.sez; (per[q]||(per[q]=[])).push(x); });
  var elenco=TENDE_ORDINE.concat((sezioni||[]).map(function(z){ return z.sezione; }).filter(function(x){ return x!=="convocazioni" && TENDE_ORDINE.indexOf(x)<0; }));
  var aperteDi={}, conti={}, totale=(per.convocazioni||[]).length;
  elenco.forEach(function(x){
    if(x==="logistica"||x==="contatti"||x==="pasti"||x==="info") conti[x]=(per[x]||[]).length;
    else if(x==="materiali") conti[x]=0;
    else { aperteDi[x]=tendeAperte(testo(x), x); conti[x]=aperteDi[x].n; }
    totale+=conti[x];
  });
  return {per:per, elenco:elenco, aperteDi:aperteDi, conti:conti, totale:totale};
}
function schedaDaChiarire(sezioni, opz){
  opz=opz||{};
  var G=giornataModello(sezioni, {adesso:{giorno:opz.oggi, ora:opz.ora||""}, evDate:opz.evDate||""}), m=G.m, voci=[];
  if(!m.vuoto){
    var proposte={}; G.righe.forEach(function(r){ var x=giornataSmentita(r); if(x) proposte[r.n]={ora:r.ora, nuova:x.nuova}; });
    var C=giornataChiaviAperte(G, m, {}, proposte);
    voci=tendeVociVisibili(C.aperte.map(function(x){ return {sez:x.sez, n:x.n, tieni:C.tieni(x)}; }), pianoDomande(sezioni, {oggi:opz.oggi, evDate:opz.evDate||""}));
  }
  var T=tendeSomma(sezioni, m, voci), per={};
  ["convocazioni"].concat(Object.keys(T.conti)).forEach(function(k){
    var n=k==="convocazioni" ? (T.per.convocazioni||[]).length : T.conti[k], z=k==="contatti" ? "logistica" : k;   /* i contatti stanno scritti dentro Logistica */
    if(n) per[z]=(per[z]||0)+n;
  });
  return {totale:T.totale, per_sezione:per};
}
var PIANO_VOCI=[
 {"cod": "inizio", "taglie": "LBTP", "giorni": 7, "a": "organizzatore", "scrivi": "convocazioni", "cerca": ["convocazioni", "info", "scaletta"], "p": "", "parole": [], "parole_app": ["(^|\\|)\\s*(il )?concerto\\b", "\\binizio\\b", "\\bdurata\\b", "show start"], "it": {"etichetta": "Inizio e durata", "domanda": "A che ora si comincia, e quanto dura?", "msg": "a che ora si comincia e quanto dura?"}, "en": {"etichetta": "Start and length", "domanda": "What time do you start, and how long is it?", "msg": "what time do we start, and how long is it?"}},
 {"cod": "pasto_musicisti", "taglie": "LBTP", "giorni": 7, "a": "organizzatore", "scrivi": "pasti", "cerca": ["pasti", "convocazioni"], "p": "P1", "parole": ["\\bpranz", "\\bcena\\b", "catering", "\\bpast[oi]\\b", "panin", "buffet", "\\blunch", "\\bdinner", "\\bmeals?\\b", "\\bsupper\\b", "\\bsandwich"], "parole_app": ["dinner", "lunch"], "tranne": "tecnic|service|fonic|\\bcrew\\b|\\bstaff\\b", "salvo": "music|orchestr|\\bband\\b|tutti|ognuno|artist|\\bcoro\\b|cantant|archi|fiati|nessun|musician", "it": {"etichetta": "Pasti musicisti", "domanda": "Chi pensa ai pasti dei musicisti?", "msg": "chi pensa ai pasti dei musicisti?[ Siamo in {musicisti}.][ La prova è alle {prova}.]"}, "en": {"etichetta": "Musicians' meals", "domanda": "Who looks after the musicians' meals?", "msg": "who is looking after the musicians' meals?[ There are {musicisti} of us.][ Rehearsal is at {prova}.]"}},
 {"cod": "convocazioni", "taglie": "BTP", "giorni": 7, "a": "produzione", "scrivi": "convocazioni", "cerca": ["convocazioni", "logistica"], "p": "", "parole": [], "parole_app": ["\\ba leggio\\b", "ora di arrivo", "convocazion", "on the stand", "arrival time"], "it": {"etichetta": "Convocazione musicisti", "domanda": "Per i musicisti l'ora è di arrivo o a leggio?", "msg": "per i musicisti l'ora è di arrivo o a leggio?", "chi": "Musicisti"}, "en": {"etichetta": "Musicians' call", "domanda": "Is the musicians' call time arrival or on the stand?", "msg": "is the musicians' call time the arrival time or on the stand?", "chi": "Musicians"}},
 {"cod": "camerini", "taglie": "BTP", "giorni": 7, "a": "organizzatore", "scrivi": "logistica", "cerca": ["logistica"], "p": "P8", "parole": ["camerin", "\\bdressing.?rooms?\\b", "\\bgreen.?rooms?\\b"], "parole_app": ["dressing rooms?"], "it": {"etichetta": "Camerini", "domanda": "Ci sono i camerini?", "msg": "ci sono i camerini? Quanti e dove?[ Siamo in {musicisti}.]"}, "en": {"etichetta": "Dressing rooms", "domanda": "Are there dressing rooms?", "msg": "are there dressing rooms? How many, and where?[ There are {musicisti} of us.]"}},
 {"cod": "pedane", "taglie": "BTP", "giorni": 7, "a": "teatro", "scrivi": "logistica", "cerca": ["logistica"], "p": "P7", "parole": ["pedan", "\\brisers?\\b"], "parole_app": [], "palco": "pedane", "it": {"etichetta": "Pedane", "domanda": "Chi mette le pedane?", "msg": "chi mette le pedane?[ Ne servono {pedane}.]"}, "en": {"etichetta": "Risers", "domanda": "Who provides the risers?", "msg": "who provides the risers?[ We need {pedane}.]"}},
 {"cod": "ascolti", "taglie": "BTP", "giorni": 7, "a": "service", "scrivi": "logistica", "cerca": ["logistica", "mixerini"], "p": "", "parole": [], "parole_app": ["\\bascolti\\b", "\\bspie\\b", "in-?ear", "\\bmonitor", "\\bwedges?\\b"], "palco": "ascolti", "it": {"etichetta": "Ascolti", "domanda": "Chi porta spie e cuffie?", "msg": "chi porta spie e cuffie?[ Di spie ne servono {spie}.]"}, "en": {"etichetta": "Monitoring", "domanda": "Who brings wedges and in-ears?", "msg": "who brings wedges and headphones?[ Wedges needed: {spie}.]"}},
 {"cod": "arrivo_scarico", "taglie": "LBTP", "giorni": 7, "a": "organizzatore", "scrivi": "convocazioni", "cerca": ["convocazioni"], "p": "", "parole": [], "parole_app": ["\\barrivo\\b", "\\bscaric", "load.?in", "\\barrival\\b"], "it": {"etichetta": "Arrivo e scarico", "domanda": "A che ora si arriva e si scarica?", "msg": "a che ora possiamo arrivare e scaricare?"}, "en": {"etichetta": "Arrival and load-in", "domanda": "What time is arrival and load-in?", "msg": "what time can we arrive and load in?"}},
 {"cod": "impianto", "taglie": "LBTP", "giorni": 7, "a": "organizzatore", "scrivi": "logistica", "cerca": ["logistica", "note", "info"], "p": "", "parole": [], "parole_app": ["impianto", "\\bfonic", "sound engineer", "\\bpa\\b"], "it": {"etichetta": "Impianto e fonico", "domanda": "Chi porta l'impianto e chi fa il fonico?", "msg": "chi porta l'impianto e chi fa il fonico?"}, "en": {"etichetta": "PA and sound engineer", "domanda": "Who brings the PA and who mixes?", "msg": "who brings the PA and who is mixing?"}},
 {"cod": "sedie", "taglie": "T", "giorni": 7, "a": "organizzatore", "scrivi": "logistica", "cerca": ["logistica"], "p": "P11", "parole": ["sedi", "leggi", "\\bchairs?\\b", "\\bmusic stands?\\b"], "parole_app": ["chairs?\\b", "music stands?"], "palco": "sedie", "it": {"etichetta": "Sedie e leggii", "domanda": "Chi mette sedie e leggii?", "msg": "chi mette sedie e leggii?[ Servono {sedie} sedie e {leggii} leggii.]"}, "en": {"etichetta": "Chairs and music stands", "domanda": "Who provides chairs and music stands?", "msg": "who provides chairs and music stands?[ We need {sedie} chairs and {leggii} stands.]"}},
 {"cod": "corrente", "taglie": "LBTP", "giorni": 7, "a": "service", "scrivi": "logistica", "cerca": ["logistica"], "p": "P16", "parole": ["corrent", "\\bprese?\\b", "\\b230 ?v?\\b", "multipres", "alimentaz", "^power\\b(?!\\s*(?:point\\b|amp|cut|outage))", "\\bmains (?:power|supply|sockets?|voltage)\\b"], "parole_app": ["\\bpower\\b", "\\boutlets?\\b", "\\bmains\\b", "\\bsockets?\\b"], "it": {"etichetta": "Corrente", "domanda": "La corrente sul palco c'è già?", "msg": "la corrente sul palco c'è già o la portiamo noi?"}, "en": {"etichetta": "Power", "domanda": "Is there power on stage already?", "msg": "is there already power on stage, or do we bring it?"}, "palco": "corrente"},
 {"cod": "scarico", "taglie": "BTP", "giorni": 7, "a": "organizzatore", "scrivi": "logistica", "cerca": ["logistica"], "p": "P10", "parole": ["scaric", "carico", "load.?in\\b", "unloading", "\\bloading\\b(?! ?out)"], "parole_app": ["load.?in", "loading"], "it": {"etichetta": "Scarico", "domanda": "Dove si scarica: da quale porta, ci sono scale?", "msg": "da quale porta si scarica? Ci sono scale?"}, "en": {"etichetta": "Loading door", "domanda": "Where do you load in: which door, any stairs?", "msg": "which door do we load in through? Any stairs?"}, "tranne": "^\\W*(arrivo e scarico|arrival and load-in)\\s*:\\s*(non serve|not needed|chiesto |asked |confermato|confirmed)", "salvo": "(?!)"},
 {"cod": "parcheggio", "taglie": "LBTP", "giorni": 7, "a": "organizzatore", "scrivi": "logistica", "cerca": ["logistica"], "p": "P10", "parole": ["parcheggi", "\\bpark"], "parole_app": ["parking"], "it": {"etichetta": "Parcheggio", "domanda": "Dove si parcheggia?", "msg": "dove possiamo parcheggiare?"}, "en": {"etichetta": "Parking", "domanda": "Where is the parking?", "msg": "where can we park?"}},
 {"cod": "ztl", "taglie": "TP", "giorni": 7, "a": "organizzatore", "scrivi": "logistica", "cerca": ["logistica"], "p": "P10", "parole": ["\\bztl\\b", "traffic zone", "targh", "\\b(?:number|licen[cs]e|car|van).?plates?\\b", "^plates?\\b"], "parole_app": ["\\bplates\\b", "restricted zone"], "it": {"etichetta": "ZTL e targhe", "domanda": "C'è la zona a traffico limitato? Servono le targhe?", "msg": "c'è la zona a traffico limitato? Vi servono le targhe?"}, "en": {"etichetta": "Restricted traffic zone", "domanda": "Is there a restricted traffic zone? Are number plates needed?", "msg": "is there a restricted traffic zone? Do you need our number plates?"}},
 {"cod": "pasto_tecnici", "taglie": "BTP", "giorni": 7, "a": "organizzatore", "scrivi": "pasti", "cerca": ["pasti", "convocazioni"], "p": "P1", "parole": ["\\bpranz", "\\bcena\\b", "catering", "\\bpast[oi]\\b", "panin", "buffet", "\\blunch", "\\bdinner", "\\bmeals?\\b", "\\bsupper\\b", "\\bsandwich"], "parole_app": ["dinner", "lunch"], "anche": "tecnic|service|fonic|\\bcrew\\b|\\bstaff\\b", "it": {"etichetta": "Pasti tecnici", "domanda": "Chi pensa ai pasti dei tecnici?", "msg": "chi pensa ai pasti dei tecnici?"}, "en": {"etichetta": "Crew meals", "domanda": "Who looks after the crew's meals?", "msg": "who is looking after the crew's meals?"}},
 {"cod": "referente", "taglie": "LBTP", "giorni": 7, "a": "organizzatore", "scrivi": "logistica", "cerca": ["logistica", "info"], "p": "", "parole": [], "parole_app": ["referent", "contact on site"], "it": {"etichetta": "Referente", "domanda": "Chi è il referente sul posto?", "msg": "chi è il referente sul posto? Mi lasci un numero?"}, "en": {"etichetta": "Contact on site", "domanda": "Who is your contact on site?", "msg": "who is our contact on site? Could you give me a number?"}},
 {"cod": "squadra", "taglie": "TP", "giorni": 7, "a": "service", "scrivi": "logistica", "cerca": ["logistica", "note"], "p": "", "parole": [], "parole_app": ["squadra", "facchin", "maschere", "\\bcrew\\b", "stagehand"], "it": {"etichetta": "Squadra", "domanda": "Chi c'è di tecnici, facchini e sala?", "msg": "chi c'è di tecnici, facchini e personale di sala?"}, "en": {"etichetta": "Crew", "domanda": "Who is on for crew, stagehands and front of house?", "msg": "who is on crew, stagehands and front of house?"}},
 {"cod": "siae", "taglie": "BTP", "giorni": 7, "a": "organizzatore", "scrivi": "note", "cerca": ["info", "convocazioni", "logistica", "pasti", "note"], "p": "P22", "parole": ["\\bsiae\\b", "agibilit", "da firmare"], "parole_app": ["permess", "permits?\\b", "licen[cs]es?\\b"], "it": {"etichetta": "SIAE e permessi", "domanda": "Chi si occupa di SIAE, agibilità e permessi?", "msg": "chi si occupa di SIAE, agibilità e permessi?"}, "en": {"etichetta": "Licences and permits", "domanda": "Who takes care of music licences and permits?", "msg": "who is handling rights, licences and permits?"}},
 {"cod": "smontaggio", "taglie": "BTP", "giorni": 3, "a": "service", "scrivi": "convocazioni", "cerca": ["convocazioni", "logistica"], "p": "P18", "parole": ["smontagg", "load.?out", "\\bstrike\\b", "\\bend of (?:the )?(?:concert|show)\\b", "riport", "rientro"], "parole_app": ["\\bfine\\b"], "it": {"etichetta": "Smontaggio", "domanda": "Chi smonta e chi riporta il materiale?", "msg": "chi smonta e chi riporta il materiale?[ Si finisce alle {fine}.]"}, "en": {"etichetta": "Load-out", "domanda": "Who strikes the stage and takes the gear back?", "msg": "who takes down and who brings the gear back?[ We finish at {fine}.]"}},
 {"cod": "montaggio", "taglie": "BTP", "giorni": 3, "a": "service", "scrivi": "convocazioni", "cerca": ["convocazioni"], "p": "", "parole": [], "parole_app": ["\\bmontagg", "palco pronto", "allestiment", "stage ready"], "it": {"etichetta": "Montaggio finito", "domanda": "Entro che ora il palco deve essere pronto?", "msg": "entro che ora il palco deve essere pronto?"}, "en": {"etichetta": "Stage ready", "domanda": "By what time must the stage be ready?", "msg": "by what time does the stage need to be ready?"}},
 {"cod": "prova", "taglie": "LBTP", "giorni": 3, "a": "organizzatore", "scrivi": "convocazioni", "cerca": ["convocazioni", "info", "logistica"], "p": "", "parole": [], "parole_app": ["\\bprov[ae]\\b", "sound ?check", "rehearsal"], "it": {"etichetta": "Prova", "domanda": "Quando si fa la prova?", "msg": "quando possiamo fare la prova?"}, "en": {"etichetta": "Rehearsal", "domanda": "When is the rehearsal?", "msg": "when can we rehearse?"}},
 {"cod": "porte", "taglie": "BTP", "giorni": 3, "a": "organizzatore", "scrivi": "convocazioni", "cerca": ["convocazioni", "scaletta", "info"], "p": "", "parole": [], "parole_app": ["\\bporte\\b", "\\bdoors\\b"], "it": {"etichetta": "Apertura porte", "domanda": "A che ora aprono le porte?", "msg": "a che ora aprono le porte?"}, "en": {"etichetta": "Doors open", "domanda": "What time do the doors open?", "msg": "what time do the doors open?"}},
 {"cod": "ora_limite", "taglie": "LBTP", "giorni": 3, "a": "organizzatore", "scrivi": "convocazioni", "cerca": ["convocazioni", "info", "logistica", "note"], "p": "", "parole": [], "parole_app": ["ora limite", "coprifuoco", "limite (della )?musica", "curfew"], "it": {"etichetta": "Ora limite", "domanda": "C'è un'ora oltre la quale non si può suonare?", "msg": "c'è un'ora oltre la quale non si può suonare?"}, "en": {"etichetta": "Curfew", "domanda": "Is there a curfew?", "msg": "is there a curfew for the music?"}},
 {"cod": "abito", "taglie": "T", "giorni": 3, "a": "produzione", "scrivi": "logistica", "cerca": ["info", "convocazioni", "logistica", "pasti", "note"], "p": "P21", "parole": ["abbigliament", "\\bdress(?!ing|\\s+(?:rehears|circle))", "\\battire\\b", "vestit", "divisa"], "parole_app": ["\\babito\\b"], "it": {"etichetta": "Abbigliamento", "domanda": "Come ci si veste?", "msg": "c'è un abbigliamento richiesto?"}, "en": {"etichetta": "Dress code", "domanda": "What is the dress code?", "msg": "is there a dress code?"}},
 {"cod": "pioggia", "taglie": "P", "giorni": 1, "a": "organizzatore", "scrivi": "logistica", "cerca": ["info", "convocazioni", "logistica", "note"], "p": "", "parole": [], "parole_app": ["pioggia", "maltempo", "\\brain\\b"], "it": {"etichetta": "Pioggia", "domanda": "Se piove, chi decide e a che ora?", "msg": "se piove, chi decide e a che ora?"}, "en": {"etichetta": "Rain", "domanda": "If it rains, who decides and by when?", "msg": "if it rains, who decides, and by what time?"}}
]
var _pianoEtichette=null;
function pianoEtichette(){
  return _pianoEtichette || (_pianoEtichette=PIANO_VOCI.map(function(v){
    var nomi=[v.it.etichetta, v.en.etichetta].map(function(x){ return pianoPiega(x).replace(/[.*+?^${}()|[\]\\]/g,"\\$&"); });
    return {cod:v.cod, sez:(v.cerca||[]).concat(v.scrivi||[], "logistica"), re:new RegExp("(^|\\|)\\s*(?:[-*•]\\s+)?(?:\\d{1,2}[:.]\\d\\d(?:-\\d{1,2}[:.]\\d\\d)?\\s+)?(?:"+nomi.join("|")+")\\s*(?=[:|,]|$)")};
  }));
}
function pianoRighe(sezioni){
  var out=[];
  (sezioni||[]).forEach(function(z){
    if(!z || typeof z.sezione!=="string") return;
    var k=0, tecnici=false;
    String(z.testo||"").split("\n").forEach(function(riga){
      if(!riga.trim()) return;
      var c=schedaCelle(riga), n=k++;
      if(c && (c.every(function(x){ return /^:?-*:?$/.test(x); }) || /^(ora|orario)$/i.test(c[0]||""))) return;
      var t=pianoPiega(riga).trim(), di="", resto=t;
      pianoEtichette().forEach(function(e){ if(!di && e.sez.indexOf(z.sezione)>=0 && e.re.test(t)){ di=e.cod; resto=t.replace(e.re,"$1"); } });
      if(!di) resto=pianoPiega(pianoSenzaChiesto(riga)).trim();
      out.push({sez:z.sezione, riga:riga, t:t, di:di, resto:resto, n:n, tecnici:tecnici});
      if(!di && /^[^:|]{1,40}:$/.test(t)) tecnici=/tecnic|service|fonic|\bcrew\b|\bstaff\b/.test(t);
    });
  });
  return out;
}
function pianoNomina(v, r){
  if(v.cerca.indexOf(r.sez)<0) return false;
  var t=r.resto;
  if(!(v.parole||[]).concat(v.parole_app||[]).some(function(p){ return new RegExp(p).test(t); })) return false;
  if(v.anche && !new RegExp(v.anche).test(t)) return false;
  return !(v.tranne && new RegExp(v.tranne).test(t) && !new RegExp(v.salvo).test(t));
}
function pianoAperta(r){
  var c=schedaCelle(r.riga), ora=c ? c[0]||"" : "";
  if(pianoStatoPiano(r.riga, ora)==="da_chiarire" || /\boppure\b|\d\s+(o|or)\s+\d|\?/i.test(ora)) return true;
  return !!r.di && !r.resto.replace(/[|:,\s*•—–-]/g,"");
}
function pianoSoloDi(v, r){
  if(r.di) return r.di===v.cod;
  if(r.tecnici && v.cod==="pasto_musicisti") return false;
  return pianoNomina(v, r) && !PIANO_VOCI.some(function(w){ return w!==v && pianoNomina(w, r); });
}
function pianoEtichettaRiga(r){
  var c=schedaCelle(r.riga), t=c ? (c[1]||"") : r.riga.replace(/^\s*(?:[-*•]\s+)?/,"").split(":")[0];
  t=pianoSenzaChiesto(t).replace(/[\s,·]*(da confermare|to be confirmed)\s*$/i,"").trim();
  return t.length && t.length<=40 ? t : "";
}
var PIANO_RE_DUBBIO=/[\s,;·-]*\b(?:da (?:confermare|chiarire|definire|decidere|sapere)|to be (?:confirmed|defined)|tbc|tbd)\s*\.?\s*$/i;
function pianoStessoPasto(conv, testo){
  var c=schedaCelle(conv.riga); if(!c || conv.sez!=="convocazioni" || testo.sez!=="pasti" || testo.tecnici || schedaCelle(testo.riga)) return false;
  var parole=giornataParole(testo.riga.replace(/^\s*(?:[-*•]\s+)?/,"").split(":")[0]);
  return !!parole && giornataParole((c[1]||"")+((c[2]||"").trim()?" "+c[2]:""))===parole;
}
function pianoGemella(conv, testo, righe){
  return pianoStessoPasto(conv, testo) && righe.filter(function(r){ return pianoStessoPasto(r, testo); }).length===1 &&
    righe.filter(function(r){ return pianoStessoPasto(conv, r); }).length===1;
}
function pianoPastoDetto(r, righe){
  return righe.some(function(x){
    var m=/:\s*se ne occupa,\s*(.+)$/i.exec(x.riga.trim());
    return !!m && !/\?|\bchi\b|\bnessun|\bnon\b(?! serve)|\bda (chiarire|confermare|definire|sapere)\b/i.test(m[1]) && !pianoChiesto(x.riga) && pianoGemella(r, x, righe);
  });
}
function pianoVoceStato(v, righe){
  var mie=righe.filter(function(r){ return r.di===v.cod && (v.cerca.indexOf(r.sez)>=0 || r.sez===v.scrivi || r.sez==="logistica"); });
  for(var i=0;i<mie.length;i++){ var m=pianoChiesto(mie[i].riga); if(m) return {stato:"attesa", r:mie[i], il:m.il, a:m.a}; }
  var sue=righe.filter(function(r){ return !r.di && pianoChiesto(r.riga) && pianoSoloDi(v, r); })[0];
  if(sue){ var k=pianoChiesto(sue.riga); return {stato:"attesa", r:sue, il:k.il, a:k.a}; }
  if(mie.some(function(r){ return !pianoAperta(r); })) return {stato:"fatta"};
  var altre=righe.filter(function(r){ return r.di!==v.cod && pianoNomina(v, r); });
  var aperte=mie.concat(altre).filter(function(r){ return pianoAperta(r) && !(v.scrivi==="pasti" && pianoPastoDetto(r, righe)); });
  if(mie.length || aperte.length) return {stato:"chiedi", aperte:aperte};
  return {stato:altre.length ? "fatta" : "chiedi", aperte:[]};
}
function pianoDomande(sezioni, opz){
  opz=opz||{};
  var out={chiedi:[], attesa:[], righe:[], coperte:[]};   /* righe: ogni riga aperta con la sua voce · coperte: righe aperte di un punto già chiesto */
  if(opz.conferenza) return out;
  var info=(sezioni||[]).filter(function(z){ return z && z.sezione==="info"; })[0];
  if(pianoGiorni(pianoData(info?info.testo:"", opz.evDate), opz.oggi)===null) return out;
  var righe=pianoRighe(sezioni), palco=opz.palco||{};
  var conOra=!!opz.evTime || righe.some(function(r){ return r.sez==="info" && /^ora\s*:\s*\d/.test(r.t); });
  PIANO_VOCI.forEach(function(v){
    var s=pianoVoceStato(v, righe);
    if(s.stato==="attesa"){
      out.attesa.push({v:v, sez:s.r.sez, riga:s.r.riga, n:s.r.n, il:s.il, a:s.a, et:s.r.di?"":pianoEtichettaRiga(s.r)});   /* ciò che è stato chiesto resta, qualunque taglia sia ora */
      /* solo le righe con l'etichetta della voce: una riga scritta a mano con altre parole resta aperta (meglio una in più che una persa) */
      righe.forEach(function(r){ if(r!==s.r && r.di===v.cod && pianoAperta(r)) out.coperte.push({sez:r.sez, riga:r.riga, n:r.n}); });
      return;
    }
    if(s.stato==="chiedi") s.aperte.forEach(function(r){ if(!(r.tecnici && v.cod==="pasto_musicisti")) out.righe.push({v:v, sez:r.sez, riga:r.riga, n:r.n}); });
    if(s.stato==="chiedi" && v.taglie.indexOf(opz.taglia)>=0 && !(v.palco && !palco[v.palco]) && !(v.cod==="inizio" && conOra)) out.chiedi.push(v);
  });
  out.chiedi=out.chiedi.map(function(v, i){ return {v:v, i:i}; }).sort(function(a,b){ return b.v.giorni-a.v.giorni || a.i-b.i; }).map(function(x){ return x.v; });
  return out;
}
function pianoStessaRiga(w, x){ return (w.sez===x.sez && w.n===x.n) || (!!x.gemello && w.sez===x.gemello.sez && w.n===x.gemello.n); }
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
function schedaConta(testo){ return (String(testo==null?"":testo).match(/da chiarire/gi)||[]).length; }
function schedaVuota(testo){
  var t=String(testo==null?"":testo).trim(); if(!t) return true;
  var r=t.split("\n").map(function(x){ return x.trim(); }).filter(Boolean);
  return r.length<=2 && r.every(function(x){ return !!schedaCelle(x); }) && (r.length<2 || schedaCelle(r[1]).every(function(c){ return /^:?-{2,}:?$/.test(c); }));   /* solo l'intestazione del modello */
}
export { schedaDaChiarire };
