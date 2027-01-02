// deno-lint-ignore-file
// @ts-nocheck
/* GENERATO da `node build.mjs` (scripts/scheda-filtro.mjs) dai sorgenti dell'app: NON modificare questo file.
   Da un campo cambiato alle operazioni sugli orari a righe, come nel foglio dell'editor: lo usa `app-scrivi` (app-scrittura.ts). */
var SC=null;
function usaScheda(s){ SC=s; }
function schedaTestoSez(sez){ var z=(SC&&SC.sezioni||[]).filter(function(x){ return x.sezione===sez; })[0]; return z ? String(z.testo||"") : ""; }
function giornataAttiva(){ return true; }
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
function pianoRigaIdx(testo, n){
  var righe=String(testo==null?"":testo).split("\n"), k=0;
  for(var i=0;i<righe.length;i++){ if(!righe[i].trim()) continue; if(k===n) return i; k++; }
  return -1;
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
function pianoStatoCampi(c, campi){
  if(c.tipo==="tab") return pianoStatoPiano([campi.ora, campi.cosa, campi.chi, campi.dove, campi.nota].join(" | "), campi.ora);
  if(c.tipo==="libera") return pianoStatoPiano(campi.riga);
  if(c.tipo==="pasto") return orariStatoCampi(campi);
  return pianoStatoPiano((campi.etichetta?campi.etichetta+": ":"")+campi.testo);
}
function schedaNo(x){
  return x==="piena"?uiT("scheda.piano.no.piena"):x==="righe"?uiT("scheda.piano.no.righe"):x==="libera"?uiT("scheda.piano.no.libera"):
    x==="nascosti"?uiT("scheda.piano.no.nascosti"):x==="vuota"?uiT("scheda.piano.no.vuota"):uiT("scheda.piano.no.sparita");
}
function giornataQuarto(ora, delta){
  var m=new RegExp("^\\s*("+PIANO_RE_GIORNO_SETT+"\\d{1,2}\\/\\d{1,2}(?:\\/\\d{2,4})?\\s+)?([01]?\\d|2[0-3])[:.]([0-5]\\d)\\s*$","i").exec(String(ora||"")); if(!m) return "";
  var t=+m[2]*60 + +m[3] + delta;
  if(m[1] && (t<0 || t>=1440)) return "";
  t=(t+1440)%1440;
  return (m[1]||"")+pianoDue(Math.floor(t/60))+":"+pianoDue(t%60);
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
function giornataGiorno(cella){ var g=new RegExp("^\\s*"+PIANO_RE_GIORNO_SETT+"\\d{1,2}\\/\\d{1,2}(?:\\/\\d{2,4})?","i").exec(cella||""); return g?g[0].trim():""; }
function giornataOraScritta(t){
  var g=giornataGiorno(t), x=String(t||"").trim().slice(g.length).trim(), m=/^([01]?\d|2[0-3])([0-5]\d)$/.exec(x); if(m) x=pianoDue(+m[1])+":"+m[2];
  return giornataQuarto(x, 0) ? (g?g+" ":"")+x : "";
}
var GIORNATA_NOTA_ORA=/^\s*(da chiarire|to be confirmed|\**\s*nessuna (fonte|conferma)\s*\**\s*\.?)\s*$/i;
function giornataScegliOra(e, ora){
  var prima=e.scelta ? e.scelta.prima : Object.assign({}, e.campi, {ora:e.campi0.ora}), g=giornataGiorno(e.campi0.ora);
  var c=Object.assign({}, e.campi); c.ora=(g && !giornataGiorno(ora) ? g+" " : "")+ora;
  if(!e.scelta && c.nota===e.campi0.nota && GIORNATA_NOTA_ORA.test(c.nota||"")) c.nota="";
  e.scelta={prima:prima, dopo:Object.assign({}, c)}; e.campi=c;
}
function oraRigaValore(t){ t=String(t||"").trim(); return giornataGiorno(t) ? "" : giornataQuarto(giornataOraScritta(t), 0); }
function giornataParole(t){ return pianoPiega(String(t).replace(/\s*·\s*\d+\s*$/,"")).replace(/[^a-z0-9\s]/g," ").split(/\s+/).filter(Boolean).sort().join(" "); }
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
function giornataLetto(v){ return v.letto ? {etichetta:v.letto.etichetta, testo:v.letto.testo, stato:v.stato} : v; }
function giornataGemelli(m, piuGiorni){
  var out=[]; if(piuGiorni) return out;
  var nome=function(v){ return giornataParole(giornataLetto(v).etichetta); };
  m.pasti.forEach(function(v){
    var q=giornataLetto(v), p=giornataPasto(q), parole=nome(v);
    if(!p || p.fine || !PIANO_PASTI.test(pianoPiega(q.etichetta)) || /(^| )(pasto|pasti|meals?|catering|buffet|snack|spuntino|rinfresco)( |$)/.test(parole)) return;
    if(m.pasti.filter(function(y){ return nome(y)===parole; }).length!==1) return;
    var righe=m.giornata.filter(function(r){ return giornataParole(r.cosa)===parole || giornataParole(r.cosa+" "+(r.chi||""))===parole; });
    if(righe.length!==1 || !righe[0].ora || righe[0].fine || (p.giorno && p.giorno!==righe[0].giorno) || !giornataStessoGruppo(m, righe[0].n, q)) return;
    out.push({conv:righe[0].n, pasto:v.n, oraConv:righe[0].ora, oraPasto:p.ora, parole:parole, nome:String(righe[0].cosa).replace(/\s*·\s*\d+\s*$/,"")});
  });
  return out;
}
function orariVoce(s, sez, idx){
  if(!s || !s.orari || (sez!=="convocazioni" && sez!=="pasti")) return null;
  var righe=schedaTestoSez(sez).split("\n"), riga=righe[idx], tipo=sez==="pasti"?"pasto":"orario", uguale=function(r){ return r===riga; };
  var voci=s.orari.voci.filter(function(v){ return v.tipo===tipo && v.testo===riga; });
  return voci.length===righe.filter(uguale).length ? voci[righe.slice(0, idx).filter(uguale).length]||null : null;
}
function orariGemello(s, e){
  if(!s || !s.orari || !e || !e.voce || (e.sez!=="convocazioni" && e.sez!=="pasti")) return null;
  var m=pianoModello(s.sezioni, {}), conv=e.sez==="convocazioni", piu=m.giornata.some(function(r){ return r.giorno!==m.giornata[0].giorno; });
  var d=giornataGemelli(m, piu).filter(function(x){ return (conv?x.conv:x.pasto)===e.n; })[0]; if(!d) return null;
  var sez=conv?"pasti":"convocazioni", testo="", n=conv?d.pasto:d.conv;
  s.sezioni.forEach(function(z){ if(z.sezione===sez) testo=String(z.testo||""); });
  var idx=pianoRigaIdx(testo, n), voce=idx<0 ? null : orariVoce(s, sez, idx);
  return voce ? {sez:sez, n:n, voce:voce, mia:conv?d.oraConv:d.oraPasto, ora:conv?d.oraPasto:d.oraConv} : null;
}
function orariOpsScelta(e, ora){
  var g=e.gemello, out=[];
  if(g.mia!==ora) out.push({op:"cambia", id:e.voce.id, campi:{ora:ora}, scelta:true});
  if(g.ora!==ora) out.push({op:"cambia", id:g.voce.id, campi:{ora:ora}, gemello:true});
  return out;
}
function orariOpsGemello(e, ops){
  var g=e && e.gemello, nuova="", t=function(c, k){ return pianoUnaRiga((c||{})[k]).trim(); };
  if(!g || g.mia!==g.ora || ops.some(function(o){ return o.gemello || o.op!=="cambia"; })) return ops;
  if(["cosa","chi","giorno","etichetta"].some(function(k){ return t(e.campi,k)!==t(e.campi0,k); })) return ops;
  if(ops.some(function(o){ return o.campi && o.campi.giorno; })) return ops;   /* «18/04 20:00» scritto nella casella Ora */
  ops.forEach(function(o){ if(o.campi && /^\d\d:\d\d$/.test(o.campi.ora||"")) nuova=o.campi.ora; });
  if(e.orario && e.campi.ora!==e.campi0.ora) nuova=oraRigaValore(e.campi.ora);   /* riga a parole: si scrive il testo, l'ora nuova è nel foglio */
  return nuova && nuova!==g.ora ? ops.concat({op:"cambia", id:g.voce.id, campi:{ora:nuova}, gemello:"segue"}) : ops;
}
function orariRitorno(v, g, ops){
  if(ops.some(function(o){ var k=Object.keys(o.campi||{}).join(); return o.op!=="cambia" || (k!=="ora" && (k!=="testo" || o.gemello)); })) return null;   /* «testo» = un pasto a parole: torna la sua riga */
  return ops.map(function(o){
    var x=o.gemello ? g.voce : v, c={};
    if(x.quale) c.ora=x.ora;   /* a campi: con «testo» il server li butterebbe; la riga la ricompone lui */
    else if(x.tipo==="orario"){   /* la cella dell'ora, senza il giorno che il server lascia dov'è */
      var cella=String(x.testo).trim().split("|")[1], giorno=new RegExp("^"+PIANO_RE_GIORNO_SETT+"\\d{1,2}\\/\\d{1,2}(\\/\\d{2,4})?\\s+","i");
      cella=String(cella||"").trim().replace(giorno,"").replace(/^\d{1,2}\/\d{1,2}(\/\d{2,4})?\s+/,"");
      if(!cella || /^\d\d:\d\d$/.test(cella) || /\d\/\d/.test(cella)) c.ora=x.ora || cella; else c.quando=cella;
    } else c.testo=String(x.testo).replace(/^\s*[-•*]\s+/,"");   /* il trattino lo rimette il server */
    if(x.stato==="confermato") c.stato="confermato";   /* cambiando l'ora decade: tornando torna */
    if(x.detto_da) c.detto_da=x.detto_da; if(x.detto_il) c.detto_il=x.detto_il;
    return {op:"cambia", id:x.id, campi:c};
  });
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
var ORARI_CAMPI={orario:["giorno","ora","fine","cosa","chi","dove","nota"], pasto:["cosa","giorno","ora","fine","quanti","dove","se_ne_occupa","paga","nota","stato"]};
function orariApri(s, e){
  if(!giornataAttiva(s)) return;
  var v=orariVoce(s, e.sez, e.idx), c=null, T=function(k){ return String(v[k]||""); }; if(!v) return;
  if(v.tipo==="orario"){
    if(e.tipo!=="tab" || !v.cosa) return;
    c={}; ORARI_CAMPI.orario.forEach(function(k){ c[k]=T(k); });
    if(!c.ora) c.ora=T("quando"); else if(/\(\s*tbc\s*\)\s*$/i.test(e.campi0.ora)) c.ora+=" (TBC)";
    c.nota=e.campi0.nota;   /* com'è nella riga, compresa la domanda in attesa: ciò che si vede è ciò che si salva */
  } else if(v.quale){
    c={}; ORARI_CAMPI.pasto.forEach(function(k){ c[k]=T(k); });
    c.cosa=[T("quale"), T("per_chi")].filter(Boolean).join(" "); c.esplicito=c.stato==="da_chiarire" ? "1" : ""; c.stato=c.esplicito || v.chiesto_a ? "da_chiarire" : "";
  } else c=orariDividi(e.riga);
  e.voce=v; if(!c) return;   /* a parole: il foglio di sempre, ma si salva la sola riga */
  if(v.tipo==="pasto") e.tipo="pasto";
  e.campi0=c; e.campi=Object.assign({}, c);
}
function orariStatoCampi(c){ var senza=!String(c.se_ne_occupa||"").trim(); return (c.stato==="da_chiarire" && (c.esplicito || senza)) || (c.attesa && senza) ? "da_chiarire" : pianoStatoPiano([c.cosa, c.ora, c.dove, c.se_ne_occupa, c.paga, c.nota].join(" | ")); }
function orariSenzaDomanda(n){ return String(n).replace(/(^|\s*[,;]\s*)chi se ne occupa\?(?=\s*([,;]|$))/gi,"").replace(/^\s*[,;]\s*/,"").trim(); }
function orariOpera(e){
  var v=e.voce, c=e.campi, z=e.campi0, camb={}, t=function(k){ return pianoUnaRiga(c[k]).trim(); }, o={}, primi=[];
  if(!ORARI_CAMPI[v.tipo] || (v.tipo==="pasto" && e.tipo!=="pasto")){   /* un pasto a parole: la riga intera */
    var nuova=pianoRigaModifica(e.riga, {tipo:e.tipo, col:e.col, campi:z}, c); if(nuova===e.riga) return {ops:[]};
    var corpo=pianoPezzi(nuova).corpo, testa=/^\d{1,2}\/\d{1,2}(\/\d{2,4})?\s+\d{1,2}:\d{2}\s*[—–-]\s*/.exec(pianoPezzi(e.riga).corpo);
    if(testa){ if(corpo.indexOf(testa[0])!==0) return {testo:true}; corpo=corpo.slice(testa[0].length); }   /* data e ora in testa le rimette il server: se sono cambiate, si scrive il testo della sezione */
    return corpo ? {ops:[{op:"cambia", id:v.id, campi:{testo:corpo}}]} : {no:schedaNo("vuota")};
  }
  ORARI_CAMPI[v.tipo].forEach(function(k){ if(t(k)!==pianoUnaRiga(z[k]).trim()) camb[k]=1; });
  if(!Object.keys(camb).length) return {ops:[]};
  if(!t("cosa")) return {no:schedaNo("vuota")};
  var testo=function(k){ o[k]=t(k)||null; };
  /* la domanda in attesa che la persona ha tolto (dalla Nota, o spegnendo «Da chiarire») si chiude: il server da solo la rimetterebbe */
  if(v.tipo==="orario" ? camb.nota && orariDomande(z.nota).length===1 && !orariDomande(c.nota).length : camb.stato && !t("stato") && orariDomande(e.riga).length===1) o.chiesto_a=null;
  if(camb.giorno){ if(t("giorno") && !/^\d{1,2}\/\d{1,2}(\/\d{2,4})?$/.test(t("giorno").replace(new RegExp("^"+PIANO_RE_GIORNO_SETT,"i"),""))) return {no:uiT("scheda.orari.no.giorno")}; testo("giorno"); }
  if(camb.fine){ o.fine=t("fine") ? giornataOraScritta(t("fine")) : null; if(o.fine==="") return {no:uiT("scheda.orari.no.ora")}; }
  if(camb.ora){
    var s=giornataOraScritta(t("ora"))||t("ora"), p=pianoOraPiano(s), era=v.tipo==="orario" && /\(\s*tbc\s*\)/i.test(z.ora), tbc=era && !/tbc/i.test(s);
    /* «16:00 (TBC)»: l'ora è precisa, il dubbio resta scritto e «Fino alle» non si perde */
    var pt=v.tipo==="orario" && /\(\s*tbc\s*\)$/i.test(s) ? pianoOraPiano(s.replace(/\s*\(\s*tbc\s*\)$/i,"")) : null; if(pt && !pt.ora) pt=null;
    if((pt||p).fine && camb.fine && t("fine") && (pt||p).fine!==o.fine) return {no:uiT("scheda.orari.no.ora")};   /* due fini diverse: non si sceglie */
    if(pt){
      if(era){ o.ora=pt.ora; if(pt.fine) o.fine=pt.fine; }
      else { var f=pt.fine || (t("fine") ? giornataOraScritta(t("fine")) : ""); delete o.fine; o.quando=pt.ora+(f?"-"+f:"")+" (TBC)"; }
      if(pt.giorno) o.giorno=pt.giorno;
    } else if(p.ora && !/tbc/i.test(s)){
      o.ora=p.ora; if(p.fine) o.fine=p.fine; if(p.giorno) o.giorno=p.giorno;
      /* «(TBC)» va via svuotando la cella e riscrivendola: «confermato» toccherebbe anche gli altri dubbi della riga */
      if(tbc){ primi.push({op:"cambia", id:v.id, campi:{ora:null}}); if(!("fine" in o) && t("fine")) o.fine=giornataOraScritta(t("fine")); }
      if(v.quando) primi.push({op:"cambia", id:v.id, campi:{quando:null}});   /* le parole le ha tolte la persona, davanti a sé */
    } else if(t("fine") && !/^\d+$/.test(s) && (v.tipo==="orario" || !s)) return {no:uiT("scheda.orari.no.fineSola")};   /* il server toglierebbe anche «Fino alle», che è lì a schermo */
    else if(v.tipo==="pasto"){ if(s) return {no:uiT("scheda.orari.no.ora")}; o.ora=null; }
    else if(!s){ if(v.quando) o.quando=null; else o.ora=null; }
    else { if(/^\d+$/.test(s)) return {no:uiT("scheda.orari.no.ora")}; o.quando=s; delete o.fine; if(p.giorno && p.quando){ o.giorno=p.giorno; o.quando=p.quando; } }
  }
  if(v.tipo==="orario"){
    ["cosa","chi","dove","nota"].forEach(function(k){ if(camb[k]) testo(k); });
    /* «a leggio», «sul palco», «arrivo» messi dall'assistente sono un campo: se la persona li toglie dalla riga, senza dirlo il server li riscrive */
    if(camb.cosa && v.presenza && !/(^|[^a-zà-ù])(a leggio|sul palco|arrivo)(?![a-zà-ù])/i.test(t("cosa"))) o.presenza=null;
    var adesso=pianoStatoCampi(e, c); if(v.stato==="da_chiarire" && adesso==="chiaro") o.stato=null;
    if(v.stato==="confermato" && adesso==="da_chiarire" && pianoStatoCampi(e, z)==="chiaro") o.stato=null;   /* non è più confermato, e che cosa è aperto lo dice già il testo: con «da_chiarire» il server aggiungerebbe parole sue */
    return {ops:primi.concat([{op:"cambia", id:v.id, campi:o}])};
  }
  if(camb.quanti && t("quanti") && !/^[1-9]\d{0,2}$/.test(t("quanti"))) return {no:uiT("scheda.orari.no.quanti")};
  if(camb.paga && /[\d€$£]/.test(t("paga"))) return {no:uiT("scheda.orari.no.paga")};
  if(t("paga") && /[,;:|·?()—–]/.test(t("paga"))) return {no:uiT("scheda.orari.no.pagaVirgole")};   /* i fogli per gli altri tolgono «, paga NOME»: con una virgola ne resterebbe metà */
  var tutti=!v.quale;   /* a parole finora: i campi si scrivono tutti insieme, così il testo si ricompone senza perdere niente */
  ["quanti","dove","se_ne_occupa","paga","nota","stato"].forEach(function(k){ if(camb[k] || tutti) testo(k); });
  /* «da chiarire» si scrive se l'ha detto qualcuno: se manca solo chi ci pensa, o una risposta, lo dice già la riga */
  if(!camb.stato && (tutti || (c.esplicito||"")!==(z.esplicito||""))) o.stato=c.esplicito ? "da_chiarire" : null;
  /* «chi se ne occupa?» era la cosa da chiarire: con un nome è risolta, senza resta scritta */
  if(z.attesa && tutti){ if(!t("se_ne_occupa")) o.nota=[t("nota"), "chi se ne occupa?"].filter(Boolean).join(", "); }
  if(camb.se_ne_occupa && t("se_ne_occupa") && !camb.stato && !z.attesa){
    var senza=orariSenzaDomanda(t("nota"));
    if(senza!==t("nota")) o.nota=senza||null;
  }
  /* la domanda si riconosce solo in fondo alla riga: scritto altro dopo, resta comunque l'ultima */
  if(o.nota && /(^|[,;]\s*)chi se ne occupa\?\s*[,;]/i.test(o.nota)) o.nota=[orariSenzaDomanda(o.nota), "chi se ne occupa?"].filter(Boolean).join(", ");
  if(v.stato==="confermato" && !("stato" in o) && orariStatoCampi(c)==="da_chiarire" && orariStatoCampi(z)==="chiaro") o.stato=null;
  if(camb.cosa || tutti){ var q=orariTitolo(t("cosa")); o.quale=q.quale; o.per_chi=q.per_chi||null; }
  if(!tutti) return {ops:[{op:"cambia", id:v.id, campi:o}]};
  ["giorno","ora","fine"].forEach(function(k){ if(!(k in o)) testo(k); });
  /* solo l'ora di una riga a parole: si cambia quella, il resto della frase resta identico. Se il server non è sicuro, si passa ai campi (`poi`) */
  var pieno=[{op:"cambia", id:v.id, campi:o}];
  return Object.keys(camb).join()==="ora" && o.ora && !o.fine && !o.giorno && z.ora && !z.fine ? {ops:[{op:"cambia", id:v.id, campi:{ora:o.ora}}], poi:pieno} : {ops:pieno};
}
var PIANO_RE_DUBBIO=/[\s,;·-]*\b(?:da (?:confermare|chiarire|definire|decidere|sapere)|to be (?:confirmed|defined)|tbc|tbd)\s*\.?\s*$/i;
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
function schedaConta(testo){ return (String(testo==null?"":testo).match(/da chiarire/gi)||[]).length; }
function schedaVuota(testo){
  var t=String(testo==null?"":testo).trim(); if(!t) return true;
  var r=t.split("\n").map(function(x){ return x.trim(); }).filter(Boolean);
  return r.length<=2 && r.every(function(x){ return !!schedaCelle(x); }) && (r.length<2 || schedaCelle(r[1]).every(function(c){ return /^:?-{2,}:?$/.test(c); }));   /* solo l'intestazione del modello */
}
export { usaScheda, pianoCampi, pianoColonne, pianoRigaIdx, giornataSenzaOra, giornataScegliOra, orariApri, orariGemello, orariOpera, orariOpsGemello, orariOpsScelta, orariRitorno };
