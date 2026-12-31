/* PIANO DI PRODUZIONE (PDP, lotto 1, 25/12/2026): la scheda evento letta come un piano, in SOLA LETTURA.
   Nessuna fonte nuova: tutto si ricava dai testi delle sezioni che ci sono già (Info, Convocazioni, Logistica, Pasti, …). Nessun DOM, nessuna rete,
   «oggi» e «ora» arrivano da fuori. Lotto 2: qui c'è anche la riscrittura di UNA riga; a salvarla pensa scheda-scrivi.js.
   Usa schedaCelle / schedaEsc / schedaVuota / schedaConta / dataIsoValida (template), schInfo (scheda-pdf.js), SCHEDA_NOMI (scheda-sezioni.js). */

/* COPIA di FORME_APERTE di supabase/functions/_shared/mcp-punti.ts (un test confronta le due liste): l'unione in una fonte sola è il lotto 4. */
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
var PIANO_COLONNE_FISSE=["ora","cosa","chi","dove","nota"];

function pianoPiega(s){ return String(s==null?"":s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,""); }
/* «da_chiarire» se la riga ha una forma aperta, anche se ne ha pure una di chiusura. A21 («oppure») vale solo nella cella Ora, passata a parte. */
function pianoStato(testo, cellaOra){
  /* «Discord» (l'app) e «Discordia» per intero non sono fonti discordi. L'MCP li segna ancora: allineare mcp-punti.ts dopo il 29/12. */
  var t=pianoPiega(testo).replace(/\bdiscord(ia)?\b/g,""), o=pianoPiega(cellaOra);
  return PIANO_FORME_APERTE.some(function(f){ return new RegExp(f.re).test(f.id==="A21"?o:t); }) ? "da_chiarire" : "chiaro";
}
/* LETTORE PRUDENTE del piano (Giornata lotto 1, 28/12): parole aperte in più che valgono solo qui. PIANO_FORME_APERTE resta la copia di mcp-punti.ts e
   i fogli per altri (scheda-fogli.js) usano pianoStato com'è; l'MCP le avrà con il suo lotto. Nel dubbio si segnala, mai «chiaro». */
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
/* La cella Ora letta con prudenza: l'ora c'è solo se la cella è TUTTA un'ora (o una fascia). Altrimenti la cella si mostra com'è (`quando`) e il campo ora
   resta vuoto; `ord` è la prima ora scritta e serve solo a tenere la riga al suo posto nella giornata. */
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
/* La cella Ora: «HH:MM», «HH:MM-HH:MM», «GG/MM HH:MM», «GG/MM sera», «da chiarire», «—». */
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
/* Giornata scritta senza tabella: se la riga COMINCIA con un'ora («15:30 …», «ore 21 …», «- 18.00 …») restituisce ora, fine e il resto; altrimenti null.
   Col punto e senza «ore» valgono solo i minuti 00, 15, 30, 45: «12.04» è una data. «18:00 oppure 19:00» resta com'è. */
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
/* Le righe della giornata, in ordine di giorno e ora. Una riga senza ora resta subito dopo quella che la precede nella tabella; il testo fuori tabella si tiene. */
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
/* Righe «Etichetta: testo» (Logistica, Pasti, Info). Nessuna riga può sparire: righe non vuote in ingresso = voci in uscita. */
function pianoVoci(testo){
  var out=[];
  String(testo==null?"":testo).split("\n").forEach(function(riga){
    var r=riga.trim(); if(!r) return;
    var p=r.replace(/^[-*•]\s+/,""), m=/^([^:|]{1,60}):(?:\s+(.*))?$/.exec(p);
    out.push({etichetta:m?m[1].trim():"", testo:m?String(m[2]||"").trim():p, stato:pianoStatoPiano(p), n:out.length});
  });
  return out;
}
/* Il numero intero da chiamare: comincia con +, 0 o 3, da 8 a 15 cifre. Numero oscurato («••• 4567») o data: niente. */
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
/* NOTA CHE SMENTISCE (28/12): una nota accodata («- GG/MM/AAAA HH:MM — …», come la scrive aggiungi_nota) non corregge la riga. Se dice che un orario non vale
   più, o parla della voce aperta con lo stesso nome, la riga lo mostra: decide la persona, l'app non riscrive niente. */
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
/* gli orari che la nota dice superati: il primo dopo «non più», «anziché», «invece delle», «sostituisce», «al posto delle», «prima era» */
function pianoOreSmentite(testo){
  var p=pianoPiega(testo), via=[], re=/\b(non (?:e )?piu(?! (?:tardi|di)\b)|sostituisc\w*|anziche|invece del\w*|prima era\w*|al posto del\w*)\b/g, m;
  while((m=re.exec(p))) via=via.concat(pianoOreIn(p.slice(m.index, m.index+60).split(/[;(]|\.(?!\d)/)[0]).slice(0,1));   /* solo la prima: dopo di lei viene l'ora nuova */
  return via;
}
/* mette `nota` sulle righe (giornata e voci) che la nota smentisce; una riga segnata diventa «da chiarire» */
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
/* «Da chiudere» è un filtro sulle voci, non un elenco da tenere a mano. */
function pianoDaChiudere(giornata, luogo, pasti, info){
  var out=[];
  (giornata||[]).forEach(function(r){ if(r.stato==="da_chiarire") out.push({sez:"convocazioni", n:r.n, titolo:r.cosa||r.quando||"—", sotto:[r.giorno, r.ora, r.chi, r.dove].filter(Boolean).join(" · ")}); });
  [["logistica",luogo],["pasti",pasti],["info",info]].forEach(function(z){
    (z[1]||[]).forEach(function(v){ if(v.stato==="da_chiarire") out.push({sez:z[0], n:v.n, titolo:v.etichetta||v.testo, sotto:v.etichetta?v.testo:""}); });
  });
  return out;
}
/* La data dell'evento: quella di Info («Data: GG/MM/AAAA») o quella del documento. Se ci sono tutte e due e sono diverse non si sceglie. */
function pianoData(infoTesto, evDate){
  var sc=schInfo({info:String(infoTesto||"")}, {}).dataIso, doc=dataIsoValida(evDate);
  if(sc && doc && sc!==doc) return "";
  return dataIsoValida(sc)||doc;
}
/* giorni da oggi (AAAA-MM-GG) all'evento; null se la data manca o è passata */
function pianoGiorni(iso, oggi){
  if(!dataIsoValida(iso) || !dataIsoValida(oggi)) return null;
  var n=Math.round((Date.parse(iso+"T00:00:00Z")-Date.parse(oggi+"T00:00:00Z"))/86400000);
  return n<0?null:n;
}
/* Le righe scritte libere dentro Pasti («12 pranzo», «19:00 cena 40 persone», «19:00 40 persone»), lette senza toccare il testo: `v.letto`.
   Il nome non si inventa. Dopo un titolo o una riga che non è un pasto («Tecnici:», «Sabato 17») non si legge più: non si sa di chi o di quando siano. */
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

/* ── MATERIALI (lotto 3a, 26/12): quanto SERVE, contato dal palco. Sola lettura: nessun conto nuovo, i numeri sono quelli del «Foglio per il teatro»
   (il campo «conti» di foglioTeatroDati) e della riga «Ascolti» (ascoltiConti). Una riga scritta nella scheda («Leggii: 24, li porta il teatro») si mostra com'è, sotto. */
var PIANO_MAT_SCRITTE=[
  ["sedie",/^(sedie|sedia|chairs?)\b/], ["sgabelli",/^(sgabell|stools?\b)/], ["leggii",/^(leggii|leggio|music stands?\b)/], ["pedana",/^(pedan|praticabil|risers?\b)/],
  ["scalette",/^(scalett|scale\b|stairs?\b)/], ["parapetti",/^(parapett|guard ?rails?\b)/], ["prese",/^(prese|corrente|alimentazion|power|outlets?\b)/],
  ["ascolti",/^(ascolti|spie|monitor|in-?ear|wedges?\b)/]
];
function pianoMateriali(scena, voci){
  var c=scena && scena.foglio && scena.foglio.conti; if(!c) return [];
  var en=(typeof I18N!=="undefined" && I18N.lang==="en"), out=[];
  var tr=function(t){ t=String(t); return uTxt(en ? (_docEnTrad(t)||t) : t); };
  var num=function(t){ return uTxt(en ? String(t).replace(/(\d),(\d)/g,"$1.$2") : String(t)); };   /* misure del disegno: in inglese col punto, poi l'unità del progetto */
  var riga=function(k, nome, n, det){ out.push({k:k, nome:nome, n:n, det:(det||[]).filter(Boolean), scritto:[]}); };
  var se=function(k, nome, n, det){ if(n) riga(k, nome, n, det); };
  if(c.sedie) riga("sedie", uiT("scheda.mat.sedie"), c.sedie.n, [c.sedie.dettaglio, c.sedie.disegnate ? uiT("scheda.mat.disegnate",{n:c.sedie.disegnate}) : ""]);
  se("poltrone", uiT("scheda.mat.poltrone"), c.poltrone);
  se("sgabelli", uiT("scheda.mat.sgabelli"), c.sgabelli, [(c.sgabelliTesto||[]).map(function(x){ return tr(x.replace(/^(\d+ sgabell[io]): (.*)$/, "$1 ($2)")); }).join(", ")]);
  se("puntali", uiT("scheda.mat.puntali"), c.puntali);
  se("leggii", uiT("scheda.mat.leggii"), c.leggii, [c.luci ? uiT("scheda.mat.conLuce") : "", c.leggiiDirettore ? uiT("scheda.mat.piuDirettore",{n:c.leggiiDirettore}) : ""]);
  if(!c.leggii) se("leggiodir", uiT("scheda.mat.leggioDirettore"), c.leggiiDirettore);
  se("podio", uiT("scheda.mat.podio"), c.podio);
  (c.pedane||[]).forEach(function(g){
    var p={n:g.n, m:num(g.misura)}, nome=g.arco ? uiT("scheda.mat.pedanaArco",p) : g.coro ? uiT("scheda.mat.pedanaCoro",p) : uiT("scheda.mat.pedana",p);
    var det=[uTxt(uiT("scheda.mat.altezza",{h:g.h})), g.arco ? uiT("scheda.mat.cordaFreccia") : "", g.spessore ? num(uiT("scheda.mat.spessore",{m:g.spessore})) : "", g.terra ? uTxt(uiT("scheda.mat.daTerra",{h:g.terra})) : ""];
    riga("pedana", nome, g.n, det); out[out.length-1].misura=g.misura;
  });
  if(c.moduli) riga("moduli", uTxt(uiT("scheda.mat.moduli")), c.moduli, [Object.keys(c.moduliPerH).map(Number).sort(function(a,b){ return a-b; }).map(function(h){ return uTxt(uiT("scheda.mat.moduliH",{n:c.moduliPerH[h], h:h})); }).join(" · ")]);
  se("daConfermare", uiT("scheda.mat.daConfermare"), c.daConfermare);
  if(c.scalette && c.scalette.length) riga("scalette", uiT("scheda.mat.scalette"), "", c.scalette.map(tr));
  if(c.parapettiM) riga("parapetti", uiT("scheda.mat.parapetti"), num(c.parapettiM+" m"));
  se("rampe", uiT("scheda.mat.rampe"), c.rampe);
  if(c.prese) riga("prese", uiT("scheda.mat.prese"), "", [tr(c.prese)]);
  if(c.alimentazione && c.alimentazione.length) riga("alimentazione", uiT("scheda.mat.alimentazione"), "", [c.alimentazione.join("; ")+" "+uiT("scheda.mat.dalTeatro")]);   /* testo scritto dall'utente: non si traduce */
  var a=scena.ascolti||{};
  if(a.wedge||a.sidefill||a.drumfill||a.iem||a.hearback){   /* stessa condizione della riga «Ascolti» del cartiglio */
    se("wedge", uiT("scheda.mat.wedge"), a.wedge); se("sidefill", uiT("scheda.mat.sidefill"), a.sidefill); se("drumfill", uiT("scheda.mat.drumfill"), a.drumfill);
    se("iem", uiT("scheda.mat.iem"), a.iem); se("hub", uiT("scheda.mat.hub"), a.hub); se("hearback", uiT("scheda.mat.hearback"), a.hearback);
  }
  /* ciò che è scritto nel piano su quel materiale, com'è scritto: ogni riga una volta sola, sulla prima voce del suo genere */
  var ascolti={wedge:1, sidefill:1, drumfill:1, iem:1, hub:1, hearback:1};
  (voci||[]).forEach(function(v){
    var e=pianoPiega(v.etichetta); if(!e) return;
    var f=PIANO_MAT_SCRITTE.filter(function(x){ return x[1].test(e); })[0]; if(!f) return;
    var su=out.filter(function(r){ return f[0]==="ascolti" ? ascolti[r.k] : f[0]==="leggii" ? (r.k==="leggii"||r.k==="leggiodir") : f[0]==="prese" ? (r.k==="prese"||r.k==="alimentazione") : r.k===f[0]; })[0];
    if(su) su.scritto.push(v.etichetta+": "+v.testo);
  });
  return out;
}
function pianoMaterialiHtml(M, scenaNome){
  if(!M.length) return "";
  var righe=M.map(function(r){
    return '<div class="pp-m"><span class="pp-c"><span class="pp-mn">'+schedaEsc(r.nome)+'</span>'+(r.det.length?'<span class="pp-s">'+schedaEsc(r.det.join(" · "))+'</span>':'')+
      r.scritto.map(function(t){ return '<span class="pp-sc">«'+schedaEsc(t)+'»</span>'; }).join("")+'</span><span class="pp-mq">'+schedaEsc(r.n==null?"":r.n)+'</span></div>';
  }).join("");
  return '<div class="pp-bl pp-mat"><div class="pp-h">'+schedaEsc(uiT("scheda.mat.titolo"))+'<i>'+schedaEsc(uiT("scheda.mat.dalPalco")+(scenaNome?" · "+scenaNome:""))+'</i></div>'+righe+'</div>';
}

/* ── SCRIVERE (lotto 2, 25/12): sempre e solo UNA riga del testo di una sezione. Tutto il resto resta byte per byte. ── */
var PIANO_PASTI=/\b(pranzo|cena|colazione|merenda|pasti|pasto|catering|buffet|spuntino|rinfresco|ristorante|brunch|aperitivo|lunch|dinner|breakfast|snack|meals?)\b/;
var PIANO_MAX=20000, PIANO_MAX_ORARI=60;   /* i limiti di scheda_aggiorna (sch_errori, 0117) */
function pianoOraTesto(p){ return p.ora+(p.fine?"-"+p.fine:""); }
/* ── LA RIGA VELOCE (30/12): le forme naturali («19 cena», «pranzo alle 13», «16 00 prove», «lunch at 1»). Un numero nudo è un'ora solo accanto a una parola
   di orario; nel dubbio niente, e la riga resta come è scritta. Vale solo per ciò che si sta scrivendo: i testi salvati si leggono come prima. */
var PIANO_V_PASTO="(?:pranzo|cena|colazione|merenda|catering|buffet|spuntino|rinfresco|brunch|aperitivo|lunch|dinner|breakfast|snack|meals?|pasto|pasti)";
var PIANO_V_ALTRO="(?:prove|prova generale|prova|sound ?check|line check|ritrovo|partenza|arrivo|carico|scarico|concerto|spettacolo|apertura porte|apertura|porte|inizio|fine|montaggio|smontaggio|convocazione|briefing|rehearsals?|call|departure|arrival|load[ -]?in|load[ -]?out|get[ -]?in|get[ -]?out|doors|show|concert|set[ -]?up)";
var PIANO_V_DI="(?:orchestra|band|coro|cantanti|artisti|musicisti|tecnici|staff|crew|service|produzione|troupe|ballerini|solisti|direttore|volontari|ospiti|gala|technicians|choir|singers|musicians|cast|team|tutti)";
var PIANO_V_GRUPPO="(?:\\s+(?:(?:e|and|&|\\+)\\s+)?(?:(?:di|dei|degli|del|della|delle|for|the)\\s+)?"+PIANO_V_DI+"(?![a-zà-ÿ]))*";
var PIANO_V_FINE="(?![a-zà-ÿ0-9])";
/* a che ore può stare un pasto scritto col numero nudo: «cena 12» sono dodici persone, non mezzogiorno. «pasto/pasti/meals» col numero nudo sono quasi sempre un conto */
var PIANO_V_QUANDO={pranzo:[11,15], lunch:[11,15], cena:[17,23], dinner:[17,23], colazione:[6,11], breakfast:[6,11], merenda:[15,18], brunch:[9,14], aperitivo:[11,21], catering:[9,23], buffet:[9,23], spuntino:[9,23], rinfresco:[9,23], snack:[9,23]};
/* un'ora in testa a `t`: {ora, netta (ha i minuti o am/pm), h, lungo} */
function pianoVOra(t){
  var m=/^(2[0-3]|[01]?\d)(?!\d)(?:([:.])([0-5]\d)| (00|15|30|45)(?!\d))?(?:\s*([ap])\.?m(?![a-zà-ÿ])\.?)?/i.exec(t), h, min;
  var c=/^([01]\d|2[0-3])(00|15|30|45)(?!\d)/.exec(t);
  if(c) return {ora:c[1]+":"+c[2], netta:true, punto:true, quattro:true, ap:false, h:+c[1], lungo:c[0].length};
  if(!m) return null;
  h=+m[1]; min=m[3]||m[4]||"00"; if(m[2]==="." && +min%15) return null;
  if(m[5]){ if(h<1||h>12) return null; h=h%12+(m[5].toLowerCase()==="p"?12:0); }
  return {ora:pianoDue(h)+":"+min, netta:!!(m[2]||m[4]||m[5]), punto:!!(m[2]==="."||m[4]), ap:!!m[5], h:h, lungo:m[0].length};
}
/* un numero nudo: per un pasto solo alle sue ore, per il resto dalle 7 */
function pianoVPlausibile(parola, h){ var f=PIANO_V_QUANDO[parola]; return f ? h>=f[0] && h<=f[1] : !new RegExp("^"+PIANO_V_PASTO+"$").test(parola) && h>=7; }
/* l'ora detta può stare a quella parola? Un pasto solo alle sue ore («cena ore 8» no); ciò che di solito è di sera, sotto le 13 senza am/pm, è un dubbio
   («doors at 7», «concerto alle 9»). `ore`: scritta con «ore/h», cioè su 24 ore */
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
/* parole che rimettono in discussione tutta la riga: una negazione, un forse, un promemoria, un giorno, un conto */
var PIANO_V_PAROLE_DUBBIE=/(?:^|[^a-z])(?:non|forse|circa|verso|annullat\w*|saltat\w*|chiamare|chiama|telefonare|totale|rimast\w*|oggi|domani|dopodomani|ieri|lunedi|martedi|mercoledi|giovedi|venerdi|sabato|domenica|today|tomorrow|yesterday|monday|tuesday|wednesday|thursday|friday|saturday|sunday)(?![a-z])/;
/* dopo l'ora c'è qualcosa che la rimette in discussione: un'altra ora, «e 30», «,30», «di sera», un prezzo, un conto, una domanda, un secondo appuntamento */
function pianoVDubbio(resto, o){
  var r=pianoPiega(resto);
  return /^\s*(?:\?|[-\/]\s*\d|(?:e|o|oppure|and|or|to|fino|alle|meno)(?![a-z])|€|\$|£|(?:euro|persone|posti|sedie|pax|coperti)(?![a-z]))/.test(r)
    || /^,\d/.test(r) || /\d\s*[ap]\.?m(?![a-z])/.test(r) || new RegExp("(?:^|[^a-z])"+PIANO_V_DI+"\\s+\\d").test(r) || /\d{1,2}[:.]\d\d|(?:^|[^a-z])(?:alle|ore)\s+\d/.test(r) || PIANO_V_DOPO.test(r)
    || (!o.netta && o.h<=12 && /(?:^|[^a-z])(?:sera|pomeriggio|notte|stasera|evening|afternoon|night|tonight)(?![a-z])/.test(r));
}
/* {ora, cosa} dalle forme che pianoInizio non legge, o null */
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
/* dopo il nome del pasto, ciò che dice che non è un pasto ma un momento di lavoro («cena, puntamento luci», «lunch break») */
var PIANO_V_NON_PASTO=/(?:^|[^a-z])(?:break|pausa|puntament\w*|^(?:luci|lights?)|accordatur\w*|tuning|change ?over|cambio (?:palco|scena|set|tavoli)|allest\w*|arriva\w*|arrives?|poi|prima|dopo|al termine|then|after|before|chius\w*|closed|riunion\w*|meeting|intervist\w*|foto|photos?|riprese)(?![a-z])|(?:^|\s)(?:arrivo|apert[oaie]|open)(?![a-z])|a leggio|sul palco|\d{1,2}[:.]\d\d|\?/;
/* Il pasto con l'ora, scritto per i Pasti: «cena orchestra: 19:00, pizzeria Alfa». Ora e pasto bastano, qualunque cosa segua (31/12/2026: un nome di locale
   lo lasciava negli orari, visibile anche a chi non ha i Pasti). null = non è un pasto, o la Giornata non lo mostrerebbe alla sua ora: resta negli orari */
function pianoVPasto(ora, cosa){
  var m=new RegExp("^(?:"+PIANO_V_DI+"\\s+)?("+PIANO_V_PASTO+")"+PIANO_V_FINE+PIANO_V_GRUPPO,"i").exec(cosa); if(!m || m[0].length>60) return null;
  var fascia=PIANO_V_QUANDO[pianoPiega(m[1])]; if(fascia && (+ora.slice(0,2)<fascia[0] || +ora.slice(0,2)>fascia[1])) return null;
  var coda=cosa.slice(m[0].length); if(/^-\S/.test(coda)) return null;   /* «cena-buffet» è una parola sola */
  var resto=coda.replace(/^[\s:,;.·–—-]+/,""), p=pianoPiega(resto); if(PIANO_V_DOPO.test(p) || PIANO_V_NON_PASTO.test(p)) return null;
  var etic=m[0], testo=ora+(resto ? (resto.charAt(0)==="(" ? " " : ", ")+resto : ""), riga=etic+": "+testo;
  if(!giornataPasto({etichetta:etic, testo:testo, stato:pianoStatoPiano(riga)})) return null;
  return riga;
}
/* la riga veloce letta per intero: {ora, cosa, pasto} o null. Le righe lunghe non si interpretano */
function pianoNaturale(t){
  var p=pianoInizio(t), n=p ? {ora:pianoOraTesto(p), cosa:p.cosa} : t.length<=200 ? pianoVNaturale(t) : null;
  if(n) n.pasto=t.length<=200 ? pianoVPasto(n.ora, n.cosa) : null;
  return n;
}
/* Dove finisce una riga scritta a mano: un pasto con l'ora → Pasti; un'ora → Convocazioni; «Etichetta: testo» → Pasti o Logistica; il resto → Note. */
function pianoSmista(testo, piuGiorni){
  var t=String(testo==null?"":testo).trim(); if(!t) return null;
  /* con orari di più giorni un pasto senza data non comparirebbe nella Giornata: resta negli orari */
  var n=pianoNaturale(t); if(n) return {sez:n.pasto && !piuGiorni ? "pasti" : "convocazioni", ora:n.ora, cosa:n.cosa};
  var m=/^(?:[-*•]\s+)?([^:|]{1,60}):\s+\S/.exec(t);
  return {sez: !m ? "note" : (PIANO_PASTI.test(pianoPiega(m[1])) ? "pasti" : "logistica")};
}
/* ciò che si scrive in quella sezione: l'ora in forma piena dove serve, le parole di chi scrive */
function pianoScritta(testo, sez){
  var t=String(testo==null?"":testo).trim(), n=pianoNaturale(t);
  if(n && sez==="pasti" && n.pasto) return n.pasto;
  if(n && sez==="convocazioni" && !pianoInizio(t)) return n.ora+(n.cosa?" "+n.cosa:"");
  return String(testo);
}
/* l'ora da mostrare sotto il tasto scelto: solo dove verrà scritta davvero */
function pianoOraRiga(testo, sez){
  var n=pianoNaturale(String(testo==null?"":testo).trim());
  if(sez==="convocazioni") return n ? n.ora : "";
  if(sez!=="pasti") return "";
  if(n && n.pasto) return n.ora;
  var m=/^[^:|]{1,60}:\s+(\d{1,2}[:.]\d\d)/.exec(String(testo).trim()), p=m && pianoInizio(m[1]);
  return p ? p.ora : "";
}
/* le colonne di una tabella di orari dall'intestazione (di serie: Ora, Cosa, Chi, Dove, Nota) */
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
/* «" x "» di una riga di testo: punto elenco davanti, corpo, spazi in fondo */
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
/* La riga con i campi nuovi: si tocca solo ciò che è cambiato rispetto a `c.campi` (in tabella: solo quelle celle). */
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
/* l'indice vero (righe vuote comprese) della n-esima riga non vuota: `n` è quello di pianoGiornata / pianoVoci */
function pianoRigaIdx(testo, n){
  var righe=String(testo==null?"":testo).split("\n"), k=0;
  for(var i=0;i<righe.length;i++){ if(!righe[i].trim()) continue; if(k===n) return i; k++; }
  return -1;
}
/* Sostituisce (o toglie, con `nuova` null) la riga toccata. Se nel frattempo si è spostata la cerca; se non c'è più, o ce n'è più d'una, non sceglie: null. */
function pianoRigaSostituisci(testo, idx, vecchia, nuova){
  var righe=String(testo).split("\n"), i=idx;
  if(righe[i]!==vecchia){ i=righe.indexOf(vecchia); if(i<0 || righe.indexOf(vecchia,i+1)>=0) return null; }
  if(nuova===null) righe.splice(i,1); else righe[i]=nuova;
  return {testo:righe.join("\n")};
}
/* Toglie una riga. Se portava il giorno, lo passa alla riga di tabella che segue e non ne ha uno: senza, le righe sotto cambierebbero giorno. */
var PIANO_RE_GIORNO=/^\s*\d{1,2}\/\d{1,2}(?:\/\d{2,4})?/;
function pianoRigaElimina(sez, testo, idx, riga){
  var r=pianoRigaSostituisci(testo, idx, riga, null); if(!r || sez!=="convocazioni") return r;
  var col=pianoColonne(testo), via=schedaCelle(riga), giorno=via && PIANO_RE_GIORNO.exec(via[col.ora]||""); if(!giorno) return r;
  var righe=r.testo.split("\n"), i=String(testo).split("\n")[idx]===riga ? idx : String(testo).split("\n").indexOf(riga);
  while(i<righe.length && !righe[i].trim()) i++;
  var sotto=i<righe.length && schedaCelle(righe[i]);
  if(!sotto || /\d{1,2}\/\d{1,2}/.test(sotto[col.ora]||"")) return r;   /* ha già una data, ovunque sia */
  var c=pianoCampi(sez, righe[i], col), nuovi=Object.assign({}, c.campi); nuovi.ora=(giorno[0].trim()+" "+nuovi.ora).trim();
  var con=pianoRigaModifica(righe[i], c, nuovi);
  r.passata={prima:righe[i], dopo:con}; righe[i]=con; r.testo=righe.join("\n");
  return r;
}
/* Di che giorno è ogni riga → per riga {giorno, tutto, dubbio, sola}; null per le vuote. Negli orari vale l'ultimo giorno scritto da lì in su, nei pasti l'ultimo titolo («Venerdì 17/04:»).
   `tutto` conta anche il gruppo («Tecnici:») e, senza etichetta, la riga sopra. `dubbio`: c'è scritto qualcosa che può essere un giorno e non si legge con certezza (17.04, domani, 17 apr);
   `tutto` porta anche quelle parole, `forse` quelle scritte dentro una voce («Venerdì pranzo: 13:00»): se cambiano, la riga può essere finita in un altro giorno */
var PIANO_RE_GG=/^(?:lun(?:ed[iì])?|mar(?:ted[iì])?|mer(?:coled[iì])?|gio(?:ved[iì])?|ven(?:erd[iì])?|sab(?:ato)?|dom(?:enica)?|(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?)(?![a-zà-ù])/i;
var PIANO_RE_GG_VAGO=/(?:^|[^a-zà-ù])(?:oggi|(?:dopo)?domani|ieri|vigilia|today|tomorrow|yesterday|lunedì?|martedì?|mercoledì?|giovedì?|venerdì?|sabato|domenica|(?:mon|tues|wednes|thurs|fri|satur|sun)day)(?![a-zà-ù])|\d{1,2}[.\-]\d{1,2}(?!\d)|\d{1,2}\s*(?:gen|feb|mar|apr|mag|giu|lug|ago|set|sett|ott|nov|dic|jan|may|jun|jul|aug|sep|sept|oct|dec)(?![a-zà-ù])/i;
function pianoLeggiGiorno(t){
  t=String(t||"").replace(/[*_]+/g,"").trim(); var d=giornataDateIn(t), resto=t, g=PIANO_RE_GG.exec(t);
  d.forEach(function(x){ resto=resto.replace(x.scritta," "); }); if(g) resto=resto.replace(g[0]," ");
  resto=resto.replace(/\d{1,2}:\d{2}/g," ").replace(/\/?\b20\d\d\b/g," ");
  return {giorno:d.length ? d.map(function(x){ return x.giorno; }).join("+") : g ? pianoPiega(g[0]).slice(0,3) : "", vago:PIANO_RE_GG_VAGO.test(resto), segni:(resto.match(new RegExp(PIANO_RE_GG_VAGO.source,"gi"))||[]).map(function(x){ return pianoPiega(x).replace(/^[^a-z0-9]+|\s+/g,""); }).filter(function(x){ var o=/^(\d+)[.-](\d+)$/.exec(x); return !o || +o[1]>23 || +o[2]>59 || (x.indexOf(".")>0 && +o[1]>0 && +o[2]>0 && +o[2]<13); }).join(" "),   /* «10.30» è un'ora; «17.04» può essere un'ora o un giorno: nel dubbio conta come giorno («9-12» è una fascia) */
    resto:resto.replace(/[\s,.;:()\-–—]+/g," ").trim()};
}
function pianoDiCheGiorno(sez, testo){
  var col=sez==="convocazioni" ? pianoColonne(testo) : null, giorno="", gruppo="", pasto="", dubbio=false, segno="", forse="", prec="";
  return String(testo).split("\n").map(function(r){
    if(!r.trim()) return null;
    if(col){
      var c=schedaCelle(r); if(!c){ if(!/^[\s|:\-]*$/.test(r)){ giorno=pianoPiega(r).trim(); dubbio=false; segno=forse=""; } return {giorno:giorno, tutto:giorno+segno, dubbio:dubbio, forse:forse}; }
      var o=pianoLeggiGiorno(col.ora>=0?c[col.ora]:""), k=pianoLeggiGiorno(col.cosa>=0?c[col.cosa]:"");
      if(o.giorno){ giorno=o.giorno; dubbio=false; segno=forse=""; }
      if(o.vago){ dubbio=true; if(o.segni) segno=" ? "+o.segni; } else if(!o.giorno && (k.giorno||k.vago)){ dubbio=true; forse=(k.giorno+" "+k.segni).trim(); }
      return {giorno:giorno, tutto:giorno+segno, dubbio:dubbio, forse:forse};
    }
    var intero=pianoPezzi(r).corpo, corpo=intero.replace(/^#{1,6}\s+/,"").replace(/[*_]+/g,""), e=PIANO_RE_ETIC.exec(corpo), vuota=!!e && !String(e[3]||"").trim(), t=pianoLeggiGiorno(e?e[1]:corpo), sola=false;
    var titolo=/^#{1,6}\s/.test(intero) && (!e || vuota), pasti=!titolo && !!e && PIANO_PASTI.test(pianoPiega(e[1]));
    /* «Pranzo:» ancora vuoto vale per le righe che ha sotto («- tecnici: 13:00»), non per la «Cena: 20:00» che segue */
    if(pasti || titolo || vuota) pasto=pasti && vuota ? " · "+pianoPiega(corpo).trim() : "";
    if((t.giorno||t.vago) && (titolo || !t.resto)){ giorno=pianoPiega(e?e[1]:corpo).trim(); gruppo=""; dubbio=t.vago; forse=""; }   /* solo un giorno, o un titolo «## Venerdì 17/04» */
    else if(titolo || (vuota && !pasti)) gruppo=pianoPiega(corpo).trim();
    else if(PIANO_RE_GG.test(corpo) || (!e && (t.giorno||t.vago)) || t.vago){ dubbio=true; forse=(t.giorno+" "+t.segni).trim(); }   /* «Venerdì pranzo: 13:00»: quelle sotto sono dello stesso giorno? Non si sa */
    else sola=!e;
    var x={giorno:giorno, tutto:giorno+" · "+gruppo+pasto+(sola?" sotto «"+prec+"»":""), dubbio:dubbio, forse:forse, sola:sola}; prec=r; return x;
  });
}
/* la riga eliminata torna di sicuro dov'era? Una vicina c'è ancora, una sola volta; il giorno è quello di prima; le altre righe tengono il giorno che hanno, o riprendono quello di prima */
function pianoPostoCerto(sez, era, idx, adesso, nuovo, anc){
  if(sez!=="convocazioni" && sez!=="pasti") return true;
  var a=adesso.split("\n"), n=nuovo.split("\n"), v=era.split("\n"), i=0, sola=function(l, x){ return l.indexOf(x)>=0 && l.indexOf(x)===l.lastIndexOf(x); }, una=function(x){ return !!x && sola(a, x); };
  if(n.length!==a.length+1 || !(una(anc.prima)||una(anc.dopo))) return false;
  var ga=pianoDiCheGiorno(sez, adesso), gn=pianoDiCheGiorno(sez, nuovo), ge=pianoDiCheGiorno(sez, era), vago=function(g){ return g.some(function(x){ return x && x.dubbio; }); };
  while(i<a.length && n[i]===a[i]) i++;
  if(vago(ge) || vago(gn) || n[i]!==v[idx] || gn[i].tutto!==ge[idx].tutto) return false;
  for(var k=i+1;k<n.length;k++) if(gn[k]){ if(gn[k].sola && n[k]!==anc.dopo) return false; break; }   /* senza etichetta: era della riga sopra, non di questa */
  return n.every(function(r, k){
    if(k===i || !gn[k]) return true; var h=ga[k>i?k-1:k]; if(h && h.giorno===gn[k].giorno) return true;
    return sola(v, r) && sola(n, r) && ge[v.indexOf(r)].giorno===gn[k].giorno;
  });
}
/* Rimette una riga tolta. Se il testo è ancora quello di dopo l'eliminazione torna al suo numero; se è cambiato si àncora alla vicina (prima o dopo), se no va in fondo. */
function pianoRigaInserisci(testo, idx, riga, anc, passata){
  if(!testo) return riga;
  var righe=String(testo).split("\n"), i=Math.min(idx, righe.length);
  /* il server toglie le righe vuote ai bordi: il confronto non le conta */
  var netto=function(t){ return String(t).replace(/^\s*\n/,"").replace(/\s+$/,""); };
  if(anc && netto(testo)!==netto(anc.senza)){
    var una=function(x){ if(x===null) return -1; var k=righe.indexOf(x); return k>=0 && righe.indexOf(x,k+1)<0 ? k : -1; };
    var p=una(anc.prima), d=una(anc.dopo);
    /* se il giorno era passato alla riga sotto, è lei la vicina che conta: la riga torna subito sopra */
    i=passata && d>=0 ? d : p>=0 ? p+1 : d>=0 ? d : righe.length;
  }
  /* il giorno si riprende solo dalla riga che sta proprio sotto: altrimenti resta scritto */
  if(passata){ var k=i; while(k<righe.length && !righe[k].trim()) k++; if(righe[k]===passata.dopo) righe[k]=passata.prima; }
  righe.splice(i,0,riga);
  return righe.join("\n");
}
/* ciò che il server rifiuterebbe, detto prima: "" se va bene */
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
/* aggiunge in coda: {testo} oppure {errore} */
function pianoRigaNuova(sez, testo, riga, chi){
  var t=String(testo==null?"":testo), r=pianoUnaRiga(riga), out;
  if(sez==="convocazioni"){
    if(!t.trim()) t="| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|";
    var col=pianoColonne(t), testa=t.trim().split("\n"), prima=schedaCelle(testa[0]);
    if(!prima) return {errore:"libera"};
    var p=pianoInizio(r), celle=prima.map(function(){ return ""; });
    celle[col.ora]=p?pianoOraTesto(p):""; celle[col.cosa]=p?p.cosa:r;
    if(chi && col.chi>=0) celle[col.chi]=chi;
    out=t+(/\n$/.test(t)?"":"\n")+schedaRigaMd(celle);
  } else out=t ? t+(/\n$/.test(t)?"":"\n")+r : r;
  var no=pianoControlla(sez, out);
  return no ? {errore:no} : {testo:out};
}
/* «da chiarire»: si toglie solo l'etichetta che sta a sé (tra punteggiatura, parentesi o in fondo). Dentro una frase non si tocca niente. */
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
function pianoChiarisci(campi){ var o={}; Object.keys(campi).forEach(function(k){ o[k]=pianoTogli(campi[k]); }); return o; }
/* in tabella il segno va nella colonna Nota: Ora, Cosa, Chi e Dove restano come sono */
function pianoSegna(c, campi, parola){
  parola=parola||"da chiarire";
  var o=Object.assign({}, campi), k=c.tipo==="tab"?"nota":c.tipo==="libera"?"riga":"testo";
  o[k]=o[k] ? o[k]+(c.tipo==="tab"?"; ":" — ")+parola : parola;
  return o;
}

/* ── la vista (solo testo HTML: ogni parola della scheda passa da schedaEsc) ── */
function pianoNotaTesto(n){ return n ? uiT("scheda.piano.nota", {quando:n.data+" "+n.ora, testo:n.testo}) : ""; }
function pianoRiga(sez, sinistra, classeSx, principale, sotto, tag, dove, nota){
  return '<button type="button" class="pp-r" data-sc="pp" data-s="'+sez+'" data-b="'+dove.b+'" data-n="'+dove.n+'">'+(sinistra===null?"":'<span class="'+classeSx+'">'+schedaEsc(sinistra)+'</span>')+
    '<span class="pp-c"><span class="pp-t">'+schedaEsc(principale)+'</span>'+(sotto?'<span class="pp-s">'+schedaEsc(sotto)+'</span>':'')+(nota?'<span class="pp-sm">'+schedaEsc(nota)+'</span>':'')+'</span>'+
    (tag?'<span class="pp-k">'+schedaEsc(uiT("scheda.piano.daChiarireTag"))+'</span>':'')+'</button>';
}
function pianoBlocco(titolo, righe, destra){
  return righe ? '<div class="pp-bl"><div class="pp-h">'+schedaEsc(titolo)+(destra?'<i>'+schedaEsc(destra)+'</i>':'')+'</div>'+righe+'</div>' : "";
}
/* la voce aperta: si corregge lì dove sta */
function pianoModulo(ed, salva){
  var campo=function(k, nome){ return '<label class="pp-f-'+k+'"><span>'+schedaEsc(nome)+'</span><input type="text" class="pp-in" data-k="'+k+'" value="'+schedaEsc(ed.campi[k])+'"'+(k==="etichetta"?' maxlength="60"':"")+' autocomplete="off" spellcheck="false"'+(salva?" readonly":"")+'></label>'; };
  var f = ed.tipo==="tab" ? campo("ora",uiT("scheda.piano.campo.ora"))+campo("cosa",uiT("scheda.piano.campo.cosa"))+campo("chi",uiT("scheda.piano.campo.chi"))+campo("dove",uiT("scheda.piano.campo.dove"))+((ed.campi0.nota||ed.campi.nota)?campo("nota",uiT("scheda.piano.campo.nota")):"")
    : ed.tipo==="libera" ? campo("riga",uiT("scheda.piano.campo.riga")) : campo("etichetta",uiT("scheda.piano.campo.voce"))+campo("testo",uiT("scheda.piano.campo.testo"));
  var st=pianoStatoCampi(ed, ed.campi);
  var tasto=function(v, nome){ return '<button type="button" data-sc="pp-stato" data-v="'+v+'" aria-pressed="'+(st===v)+'"'+(st===v?' class="on"':'')+'>'+schedaEsc(nome)+'</button>'; };
  return '<div class="pp-ed pp-ed-'+ed.tipo+'" tabindex="-1"><div class="pp-campi">'+f+'</div>'+
    '<div class="pp-stati" role="group" aria-label="'+schedaEsc(uiT("scheda.piano.statoVoce"))+'">'+tasto("da_chiarire",uiT("scheda.piano.daChiarireTag"))+tasto("chiaro",uiT("scheda.piano.chiaro"))+'</div>'+
    '<div class="pp-msg" role="alert">'+schedaEsc(ed.msg||"")+'</div>'+
    '<div class="pp-az"><button type="button" class="pp-el" data-sc="pp-elimina">'+schedaEsc(uiT("scheda.piano.elimina"))+'</button>'+
    '<button type="button" class="sc-b sc-ghost" data-sc="pp-annulla">'+schedaEsc(uiT("scheda.annulla"))+'</button>'+
    '<button type="button" class="sc-b sc-pri" data-sc="pp-salva">'+schedaEsc(uiT("scheda.salva"))+'</button></div></div>';
}
/* dove cade «adesso» tra le righe di oggi: l'indice davanti a cui metterlo, -1 se oggi non ci sono ore */
function pianoAdesso(giornata, oggi, ora){
  var gm=String(oggi||"").slice(8,10)+"/"+String(oggi||"").slice(5,7), dopo=-1;
  for(var i=0;i<giornata.length;i++){
    var r=giornata[i], h=r.ora||r.ord||""; if(!h || (r.giorno && r.giorno!==gm)) continue;
    if(r.dopo) h=pianoDue(+h.slice(0,2)+24)+h.slice(2);
    if(h>ora) return i;
    dopo=i+1;
  }
  return dopo;
}
/* TUTTA LARGHEZZA (26/12/2026): le stesse voci del pannello, divise in colonne. Ogni blocco una volta sola, nessuna colonna vuota.
   Il giorno del concerto la giornata sta da sola a sinistra e accanto chi chiamare. Sul telefono questa funzione non si usa. */
function pianoColonneVista(b, oggi){
  var gruppi = b.invito ? [["domande","invii","invito"],["materiali","fogli"]]
    : oggi ? [["giornata"],["contatti","domande","invii","chiudere"],["pasti","materiali","luogo","fogli"]]
    : b.chiudere ? [["domande","invii","chiudere"],["giornata","pasti","contatti"],["materiali","luogo","fogli"]]
    : [["domande","invii","giornata","pasti"],["luogo","contatti"],["materiali","fogli"]];
  return gruppi.map(function(g){ return g.map(function(k){ return b[k]||""; }).join(""); }).filter(Boolean);
}
function pianoColonneHtml(cols){
  return '<div class="pp-cols" data-n="'+cols.length+'">'+cols.map(function(c){ return '<div class="pp-col">'+c+'</div>'; }).join("")+'</div>';
}
function pianoHtml(s, sola, opz){
  opz=opz||{};
  var m=pianoModello(s.sezioni, opz), h="";
  var tutte='<button type="button" class="pp-lnk-b" data-sc="pp-tutte">'+schedaEsc(uiT("scheda.piano.tutte"))+'</button>';
  var ed=s.ed, apri=!!ed && (!sola || s.offline), messo=false;
  var domande=opz.domande||"";
  if(domande) m.chiudere=m.chiudere.filter(function(x){ return !(opz.attese||[]).some(function(w){ return w.sez===x.sez && w.n===x.n; }); });
  var materiali=opz.scena ? pianoMaterialiHtml(pianoMateriali(opz.scena, pianoVoci((s.sezioni||[]).filter(function(z){ return z.sezione==="logistica"; }).map(function(z){ return String(z.testo||""); }).join("\n"))), opz.scena.nome) : "";
  if(m.vuoto){
    var invito=(apri?pianoModulo(ed, s.salvando):"")+'<p class="sc-vuota pp-inv">'+schedaEsc(uiT("scheda.piano.vuoto"))+(sola?"":' <button type="button" class="sc-b sc-pri" data-sc="mod" data-s="convocazioni">'+schedaEsc(uiT("scheda.piano.apriOrari"))+'</button>')+'</p>';
    if(!opz.colonne) return domande+(opz.invii||"")+invito+materiali+tutte;
    return pianoColonneHtml(pianoColonneVista({domande:domande, invii:opz.invii||"", invito:'<div class="pp-bl">'+invito+'</div>', materiali:materiali, fogli:opz.fogli}))+'<div class="pp-piede">'+tutte+'</div>';
  }
  var quando=m.giorni===null?"":m.giorni===0?uiT("scheda.piano.oggi"):m.giorni===1?uiT("scheda.piano.domani"):uiT("scheda.piano.traGiorni",{n:m.giorni});
  var stato=m.chiudere.length?'<span class="pp-f dc">'+schedaEsc(uiT("scheda.piano.daChiarireN",{n:m.chiudere.length}))+'</span>':(m.tuttoChiaro && (opz.invii||"").indexOf('class="inv-avv"')<0?'<span class="pp-f ok">'+schedaEsc(uiT("scheda.piano.tuttoChiaro"))+'</span>':"");
  if((stato||quando) && !opz.colonne) h+='<div class="pp-stato">'+stato+(quando?'<span class="pp-q">'+schedaEsc(quando)+'</span>':'')+'</div>';
  var riga=function(b, sez, n, sinistra, classeSx, principale, sotto, tag, nota){
    if(apri && ed.blocco===b && ed.sez===sez && ed.n===n){ messo=true; return pianoModulo(ed, s.salvando); }
    return pianoRiga(sez, sinistra, classeSx, principale, sotto, tag, {b:b, n:n}, nota);
  };
  var chiudere=pianoBlocco(uiT("scheda.piano.daChiudere"), m.chiudere.map(function(x){ return riga("chiudere", x.sez, x.n, null, "", x.titolo, x.sotto, true); }).join(""), m.chiudere.length?String(m.chiudere.length):"");
  var piuGiorni=m.giornata.some(function(r){ return r.giorno!==m.giornata[0].giorno; }), giorno=null;
  var qui=(m.giorni===0 && opz.ora) ? pianoAdesso(m.giornata, opz.oggi, opz.ora) : -1;
  var adesso=function(i){ return i===qui ? '<div class="pp-adesso"><span>'+schedaEsc(opz.ora)+' · '+schedaEsc(uiT("scheda.piano.adesso"))+'</span></div>' : ""; };
  var giornata=pianoBlocco(uiT("scheda.piano.giornata"), m.giornata.map(function(r, i){
    var testa="";
    if(piuGiorni && r.giorno!==giorno){ giorno=r.giorno; if(r.giorno) testa='<div class="pp-d">'+schedaEsc(r.giorno)+'</div>'; }
    var lungo=!r.ora && r.quando.length>8;   /* un'ora scritta per intero non sta nella colonnina: va sotto */
    return testa+adesso(i)+riga("giornata", "convocazioni", r.n, r.ora||(lungo?"":r.quando)||"—", "pp-ora", r.cosa||"—", [lungo?r.quando:"", r.chi, r.dove, r.fine?"→ "+r.fine:""].filter(Boolean).join(" · "), r.stato==="da_chiarire", pianoNotaTesto(r.nota));
  }).join("")+adesso(m.giornata.length));
  var voci=function(sez, elenco){ return elenco.map(function(v){ return riga(sez==="pasti"?"pasti":"luogo", sez, v.n, v.etichetta||null, "pp-et", v.testo||"—", "", v.stato==="da_chiarire", pianoNotaTesto(v.nota)); }).join(""); };
  var pasti=pianoBlocco(uiT("scheda.piano.pasti"), voci("pasti", m.pasti));
  var luogo=pianoBlocco(uiT("scheda.piano.luogo"), voci("logistica", m.luogo));
  var contatti=pianoBlocco(uiT("scheda.piano.contatti"), m.contatti.map(function(v){
    return '<div class="pp-cont">'+riga("contatti", "logistica", v.n, v.etichetta, "pp-et", v.testo||"—", "", v.stato==="da_chiarire", pianoNotaTesto(v.nota))+(v.tel?'<a class="pp-tel" href="tel:'+schedaEsc(v.tel)+'">'+schedaEsc(uiT("scheda.piano.chiama"))+'</a>':'')+'</div>';
  }).join(""));
  var chips=m.resto.length ? '<div class="pp-chips">'+m.resto.map(function(x){
    return '<button type="button" class="pp-chip'+(x.daChiarire?" dc":"")+'" data-sc="pp-tutte" data-s="'+x.sez+'"><b>'+schedaEsc(typeof uiNome==="function" ? uiNome(SCHEDA_NOMI[x.sez]||x.sez) : (SCHEDA_NOMI[x.sez]||x.sez))+'</b> '+x.quante+'</button>';
  }).join("")+'</div>' : "";
  if(opz.colonne){
    var cols=pianoColonneVista({domande:domande, invii:opz.invii||"", chiudere:chiudere, giornata:giornata, pasti:pasti, materiali:materiali, luogo:luogo, contatti:contatti, fogli:opz.fogli}, m.giorni===0);
    if(apri && !messo) cols[0]=pianoModulo(ed, s.salvando)+(cols[0]||"");
    return pianoColonneHtml(cols)+'<div class="pp-piede">'+chips+tutte+'</div>';
  }
  /* il giorno del concerto: prima la giornata, subito sotto chi chiamare */
  var invii=opz.invii||"";   /* chi ha quale versione (lotto 7b): prima di «Da chiudere» */
  h+= m.giorni===0 ? giornata+contatti+domande+invii+chiudere+pasti+materiali+luogo : domande+invii+chiudere+giornata+pasti+materiali+luogo+contatti;
  if(apri && !messo) h=pianoModulo(ed, s.salvando)+h;   /* la voce non è più in quel blocco: il modulo resta, con ciò che hai scritto */
  return h+chips+tutte;
}
