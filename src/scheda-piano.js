/* PIANO DI PRODUZIONE (PDP, lotto 1, 25/12/2026): la scheda evento letta come un piano, in SOLA LETTURA.
   Nessuna fonte nuova: tutto si ricava dai testi delle sezioni che ci sono già (Info, Convocazioni, Logistica, Pasti, …). Nessun DOM, nessuna rete,
   «oggi» arriva da fuori. Si scrive ancora solo dalle sezioni («Tutte le sezioni» o un tocco su una voce).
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
function pianoDue(n){ return (n<10?"0":"")+n; }
/* La cella Ora: «HH:MM», «HH:MM-HH:MM», «GG/MM HH:MM», «GG/MM sera», «da chiarire», «—». */
function pianoOra(cella){
  var r={giorno:"", ora:"", fine:"", quando:""}, t=String(cella||"").trim();
  var g=/^(\d{1,2})\/(\d{1,2})(?:\/\d{2,4})?\s*/.exec(t);
  if(g){ r.giorno=pianoDue(+g[1])+"/"+pianoDue(+g[2]); t=t.slice(g[0].length); }
  var o=/(\d{1,2})[:.](\d{2})(?:\s*[-–]\s*(\d{1,2})[:.](\d{2}))?/.exec(t);
  if(o && pianoStato("", t)==="chiaro"){ r.ora=pianoDue(+o[1])+":"+o[2]; if(o[3]) r.fine=pianoDue(+o[3])+":"+o[4]; }
  else if(o){ r.ora=pianoDue(+o[1])+":"+o[2]; }
  else if(!/^[—–-]?$/.test(t) && pianoStato(t)==="chiaro") r.quando=t;
  return r;
}
/* Giornata scritta senza tabella: se la riga COMINCIA con un'ora («15:30 …», «ore 21 …», «- 18.00 …») restituisce ora, fine e il resto; altrimenti null.
   Col punto e senza «ore» valgono solo i minuti 00, 15, 30, 45: «12.04» è una data. «18:00 oppure 19:00» resta com'è. */
function pianoInizio(riga){
  var t=String(riga).trim().replace(/^[-*•–—]\s+/,"");
  var ORA="(\\d{1,2})(?:([:.])(\\d{2}))?";
  var m=new RegExp("^((?:alle\\s+)?ore\\s+)?"+ORA+"(?:\\s*[-–—]\\s*"+ORA+")?(?![\\d/]|[.:]\\d)","i").exec(t);
  if(!m) return null;
  var buona=function(h,sep,min){
    if(+h>23 || +(min||0)>59) return "";
    if(!m[1] && (!sep || (sep==="." && +min%15))) return "";
    return pianoDue(+h)+":"+(min||"00");
  };
  var ora=buona(m[2],m[3],m[4]), fine=m[5]?buona(m[5],m[6],m[7]):"";
  if(!ora || (m[5] && !fine)) return null;
  var resto=t.slice(m[0].length);
  if(resto && !/^[\s,;:–—·.)-]/.test(resto)) return null;
  resto=resto.replace(/^[\s,;:–—·.)-]+/,"");
  if(/^(o|oppure)\s|^\//i.test(resto)) return null;
  return {ora:ora, fine:fine, cosa:resto};
}
/* Le righe della giornata, in ordine di giorno e ora. Una riga senza ora resta subito dopo quella che la precede nella tabella; il testo fuori tabella si tiene. */
function pianoGiornata(testo){
  var out=[], col={ora:0, cosa:1, chi:2, dove:3}, n=0;
  String(testo==null?"":testo).split("\n").forEach(function(riga){
    if(!riga.trim()) return;
    var celle=schedaCelle(riga), i=n++;
    if(!celle){ var p=pianoInizio(riga); out.push({giorno:"", ora:p?p.ora:"", fine:p?p.fine:"", quando:"", cosa:p?p.cosa:riga.trim().replace(/^[-*•]\s+/,""), chi:"", dove:"", stato:pianoStato(riga), n:i}); return; }
    if(celle.every(function(c){ return /^:?-+:?$/.test(c)||c===""; })) return;
    var nomi=celle.map(function(c){ return c.toLowerCase(); });
    if((nomi[0]==="ora"||nomi[0]==="orario") && nomi.indexOf("cosa")>0){
      col={ora:0, cosa:nomi.indexOf("cosa"), chi:nomi.indexOf("chi"), dove:nomi.indexOf("dove")}; return;
    }
    var v=function(k){ return col[k]>=0 ? (celle[col[k]]||"") : ""; };
    var o=pianoOra(v("ora"));
    out.push({giorno:o.giorno, ora:o.ora, fine:o.fine, quando:o.quando, cosa:v("cosa"), chi:v("chi"), dove:v("dove"), stato:pianoStato(riga, v("ora")), n:i});
  });
  /* capodanno: se ci sono mesi di fine anno e di inizio anno, gennaio e febbraio vengono dopo dicembre */
  var mesi=out.map(function(r){ return r.giorno?+r.giorno.slice(3):0; });
  var giro=mesi.some(function(m){ return m>=11; }) && mesi.some(function(m){ return m===1||m===2; });
  var giorno="", ore={};   /* ore[giorno] = l'ultima ora letta in quel giorno: la riga senza ora si mette lì */
  out.forEach(function(r){
    if(r.giorno){ var m=+r.giorno.slice(3); if(giro && m<=2) m+=12; giorno=pianoDue(m)+r.giorno.slice(0,2); }
    if(r.ora) ore[giorno]=r.ora;
    r.chiave=giorno+" "+(r.ora||ore[giorno]||"");
  });
  /* il giorno scritto in una riga vale per quelle senza giorno che seguono (per l'intestazione) */
  var ultimo=""; out.forEach(function(r){ if(r.giorno) ultimo=r.giorno; else r.giorno=ultimo; });
  out.sort(function(a,b){ return a.chiave<b.chiave?-1:a.chiave>b.chiave?1:a.n-b.n; });
  out.forEach(function(r){ delete r.chiave; });
  return out;
}
/* Righe «Etichetta: testo» (Logistica, Pasti, Info). Nessuna riga può sparire: righe non vuote in ingresso = voci in uscita. */
function pianoVoci(testo){
  var out=[];
  String(testo==null?"":testo).split("\n").forEach(function(riga){
    var r=riga.trim(); if(!r) return;
    var p=r.replace(/^[-*•]\s+/,""), m=/^([^:|]{1,60}):(?:\s+(.*))?$/.exec(p);
    out.push({etichetta:m?m[1].trim():"", testo:m?String(m[2]||"").trim():p, stato:pianoStato(p), n:out.length});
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
    .map(function(v){ return {etichetta:v.etichetta, testo:v.testo, stato:v.stato, n:v.n, tel:pianoTel(v.testo)}; });
}
/* «Da chiudere» è un filtro sulle voci, non un elenco da tenere a mano. */
function pianoDaChiudere(giornata, luogo, pasti, info){
  var out=[];
  (giornata||[]).forEach(function(r){ if(r.stato==="da_chiarire") out.push({sez:"convocazioni", titolo:r.cosa||r.quando||"—", sotto:[r.giorno, r.ora, r.chi, r.dove].filter(Boolean).join(" · ")}); });
  [["logistica",luogo],["pasti",pasti],["info",info]].forEach(function(z){
    (z[1]||[]).forEach(function(v){ if(v.stato==="da_chiarire") out.push({sez:z[0], titolo:v.etichetta||v.testo, sotto:v.etichetta?v.testo:""}); });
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
function pianoModello(sezioni, opz){
  opz=opz||{};
  var t={}; (sezioni||[]).forEach(function(z){ if(z && typeof z.sezione==="string") t[z.sezione]=String(z.testo||""); });
  var piena=function(k){ return !schedaVuota(t[k]); };
  var giornata=piena("convocazioni")?pianoGiornata(t.convocazioni):[];
  var logistica=pianoVoci(t.logistica), pasti=pianoVoci(t.pasti), info=pianoVoci(t.info);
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
    tuttoChiaro:!vuoto && !chiudere.length && !resto.some(function(x){ return x.daChiarire>0; })
  };
}

/* ── la vista (solo testo HTML: ogni parola della scheda passa da schedaEsc) ── */
function pianoRiga(sez, sinistra, classeSx, principale, sotto, tag){
  return '<button type="button" class="pp-r" data-sc="pp" data-s="'+sez+'">'+(sinistra===null?"":'<span class="'+classeSx+'">'+schedaEsc(sinistra)+'</span>')+
    '<span class="pp-c"><span class="pp-t">'+schedaEsc(principale)+'</span>'+(sotto?'<span class="pp-s">'+schedaEsc(sotto)+'</span>':'')+'</span>'+
    (tag?'<span class="pp-k">'+schedaEsc(uiT("scheda.piano.daChiarireTag"))+'</span>':'')+'</button>';
}
function pianoBlocco(titolo, righe, destra){
  return righe ? '<div class="pp-bl"><div class="pp-h">'+schedaEsc(titolo)+(destra?'<i>'+schedaEsc(destra)+'</i>':'')+'</div>'+righe+'</div>' : "";
}
function pianoHtml(s, sola, opz){
  var m=pianoModello(s.sezioni, opz), h="";
  var tutte='<button type="button" class="pp-lnk-b" data-sc="pp-tutte">'+schedaEsc(uiT("scheda.piano.tutte"))+'</button>';
  if(m.vuoto){
    return '<p class="sc-vuota pp-inv">'+schedaEsc(uiT("scheda.piano.vuoto"))+(sola?"":' <button type="button" class="sc-b sc-pri" data-sc="mod" data-s="convocazioni">'+schedaEsc(uiT("scheda.piano.apriOrari"))+'</button>')+'</p>'+tutte;
  }
  var quando=m.giorni===null?"":m.giorni===0?uiT("scheda.piano.oggi"):m.giorni===1?uiT("scheda.piano.domani"):uiT("scheda.piano.traGiorni",{n:m.giorni});
  var stato=m.chiudere.length?'<span class="pp-f dc">'+schedaEsc(uiT("scheda.piano.daChiarireN",{n:m.chiudere.length}))+'</span>':(m.tuttoChiaro?'<span class="pp-f ok">'+schedaEsc(uiT("scheda.piano.tuttoChiaro"))+'</span>':"");
  if(stato||quando) h+='<div class="pp-stato">'+stato+(quando?'<span class="pp-q">'+schedaEsc(quando)+'</span>':'')+'</div>';
  h+=pianoBlocco(uiT("scheda.piano.daChiudere"), m.chiudere.map(function(x){ return pianoRiga(x.sez, null, "", x.titolo, x.sotto, true); }).join(""), m.chiudere.length?String(m.chiudere.length):"");
  var piuGiorni=m.giornata.some(function(r){ return r.giorno!==m.giornata[0].giorno; }), giorno=null;
  h+=pianoBlocco(uiT("scheda.piano.giornata"), m.giornata.map(function(r){
    var testa="";
    if(piuGiorni && r.giorno!==giorno){ giorno=r.giorno; if(r.giorno) testa='<div class="pp-d">'+schedaEsc(r.giorno)+'</div>'; }
    return testa+pianoRiga("convocazioni", r.ora||r.quando||"—", "pp-ora", r.cosa||"—", [r.chi, r.dove, r.fine?"→ "+r.fine:""].filter(Boolean).join(" · "), r.stato==="da_chiarire");
  }).join(""));
  var voci=function(sez, elenco){ return elenco.map(function(v){ return pianoRiga(sez, v.etichetta||null, "pp-et", v.testo||"—", "", v.stato==="da_chiarire"); }).join(""); };
  h+=pianoBlocco(uiT("scheda.piano.pasti"), voci("pasti", m.pasti));
  h+=pianoBlocco(uiT("scheda.piano.luogo"), voci("logistica", m.luogo));
  h+=pianoBlocco(uiT("scheda.piano.contatti"), m.contatti.map(function(v){
    return '<div class="pp-cont">'+pianoRiga("logistica", v.etichetta, "pp-et", v.testo||"—", "", v.stato==="da_chiarire")+(v.tel?'<a class="pp-tel" href="tel:'+schedaEsc(v.tel)+'">'+schedaEsc(uiT("scheda.piano.chiama"))+'</a>':'')+'</div>';
  }).join(""));
  if(m.resto.length) h+='<div class="pp-chips">'+m.resto.map(function(x){
    return '<button type="button" class="pp-chip'+(x.daChiarire?" dc":"")+'" data-sc="pp-tutte" data-s="'+x.sez+'"><b>'+schedaEsc(SCHEDA_NOMI[x.sez]||x.sez)+'</b> '+x.quante+'</button>';
  }).join("")+'</div>';
  return h+tutte;
}
