/* LA GIORNATA AL TELEFONO (Giornata, lotto 2 · tavole «Telefono» approvate da Simone il 28/12/2026). Dietro interruttore, acceso.
   Il modello (giornataModello) non sa niente di schermo: è quello che userà anche il computer, quando ci sarà. Niente si inventa: senza una data
   certa non ci sono «Prossima», grigio né «adesso»; senza un'ora netta una riga non è mai la prossima. */
function giornataNuovaAttiva(){ return true; }   /* acceso per tutti il 28/12/2026 (Simone: «sì, accendi la Giornata per tutti»); per spegnere: false */
/* la Giornata sul computer (tavola «Computer» approvata il 28/12 alle 22:31): per spegnerla e tornare alle colonne di prima, false. Il telefono non cambia. */
function giornataComputerAttiva(){ return true; }
/* Produzione con la colonna unica «Luogo e logistica» e «N da chiarire» che filtra (tavola approvata il 29/12/2026). Accesa per tutti il 29/12/2026; ritorno indietro senza deploy: ?produzione=vecchia (i tre blocchi di prima restano solo per questo). */
var PRODUZIONE_UNICA=(function(){ try{ return !/[?&]produzione=vecchia\b/.test(location.search); }catch(e){ return true; } })();
function produzioneUnicaAttiva(){ return PRODUZIONE_UNICA; }

/* «Fuso: Europe/London» in Info: l'ora è quella del luogo. Senza, o con un nome che il browser non conosce, vale l'ora del telefono. */
function pianoFuso(infoTesto){
  var m=/^\s*(?:[-*•]\s*)?(?:fuso(?: orario)?|time ?zone)\s*:\s*([A-Za-z_]+\/[A-Za-z_\/+-]+)\s*$/im.exec(String(infoTesto||""));
  if(!m) return "";
  try{ new Intl.DateTimeFormat("en-GB",{timeZone:m[1]}); return m[1]; }catch(e){ return ""; }
}
function pianoOraLuogo(d, fuso){
  if(fuso){ try{
    var p={}; new Intl.DateTimeFormat("en-CA",{timeZone:fuso,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(d).forEach(function(x){ p[x.type]=x.value; });
    return {giorno:p.year+"-"+p.month+"-"+p.day, ora:p.hour+":"+p.minute};
  }catch(e){} }
  return {giorno:d.getFullYear()+"-"+pianoDue(d.getMonth()+1)+"-"+pianoDue(d.getDate()), ora:pianoDue(d.getHours())+":"+pianoDue(d.getMinutes())};
}
function giornataMinuti(h){ return +h.slice(0,2)*60 + +h.slice(3,5); }
/* «gg/mm» di una riga sull'anno dell'evento (con il giro di capodanno) */
function giornataIso(giorno, iso){
  if(!giorno || !iso) return iso||"";
  var anno=+iso.slice(0,4), mm=+giorno.slice(3,5), em=+iso.slice(5,7);
  if(em<=2 && mm>=11) anno--; else if(em>=11 && mm<=2) anno++;
  return dataIsoValida(anno+"-"+giorno.slice(3,5)+"-"+giorno.slice(0,2));   /* «45/13»: nessuna data */
}
/* ±15: solo su un'ora scritta da sola («16:00», anche col giorno davanti), mai su una fascia o su un «circa»; col giorno davanti non si passa la mezzanotte */
function giornataQuarto(ora, delta){
  var m=new RegExp("^\\s*("+PIANO_RE_GIORNO_SETT+"\\d{1,2}\\/\\d{1,2}(?:\\/\\d{2,4})?\\s+)?([01]?\\d|2[0-3])[:.]([0-5]\\d)\\s*$","i").exec(String(ora||"")); if(!m) return "";
  var t=+m[2]*60 + +m[3] + delta;
  if(m[1] && (t<0 || t>=1440)) return "";
  t=(t+1440)%1440;
  return (m[1]||"")+pianoDue(Math.floor(t/60))+":"+pianoDue(t%60);
}
/* ±15 nel foglio: col giorno in un campo a parte non si passa la mezzanotte, come quando sta nella cella */
function giornataQuartoDi(campi, delta){ var ora=campi.ora; return campi.giorno && !giornataGiorno(ora) && !giornataQuarto("01/01 "+String(ora||"").trim(), delta) ? "" : giornataQuarto(ora, delta); }
/* un pasto entra nella giornata solo se è chiaro e ha UNA sola ora (o UNA fascia) che è sicuramente la sua: all'inizio della riga, dopo una virgola o dopo «alle/ore».
   Con una data (nell'etichetta o nella riga) porta anche il giorno, e chi disegna lo mette solo in quello.
   Prezzi, chiusure, scadenze e altri giorni non lo sono: nel dubbio niente ora, la riga resta nel blocco Pasti com'è scritta. */
var GIORNATA_RE_NON_PASTO=/€|\$|£|\b(euro|eur|a testa|a persona|chiud\w*|entro|fino|conferm\w*|prenot\w*|scadenz\w*|termin\w*|ordin\w*|domani|ieri|lunedi|martedi|mercoledi|giovedi|venerdi|sabato|domenica)\b|\b\d{1,2}\s+(gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre)\b/;
var GIORNATA_MESI=["gennaio","febbraio","marzo","aprile","maggio","giugno","luglio","agosto","settembre","ottobre","novembre","dicembre"];
var GIORNATA_RE_DATA=new RegExp("(^|[\\s(,;:·–—])("+PIANO_RE_GIORNO_SETT+"(\\d{1,2})(?:\\/(\\d{1,2})(?:\\/\\d{2,4})?(?![\\d/]|\\s*(?:person|pax|past[io]|copert|porzion|pizz|people|guest|meal))|\\s+("+GIORNATA_MESI.join("|")+")\\b(?:\\s+\\d{4}\\b)?))","gi");
/* le date scritte: «17/04», «sabato 17/04/2027», «17 aprile». «20/25» e «8/10 persone» non sono date */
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
/* la riga senza ora e senza altri dubbi: «ora?» dice già tutto, il cartellino non si ripete (02/01/2027) */
function giornataSoloOra(r){
  if(r.ora || pianoTogli(r.quando||"").trim()) return false;
  return pianoStatoPiano("| "+[r.cosa, r.chi, r.dove].concat(r.extra||[]).join(" | ")+" |")!=="da_chiarire";
}
function giornataRigaConv(r){
  var quando=pianoTogli(r.quando).trim() ? r.quando : "";   /* «da chiarire» nella cella dell'ora è già il cartellino */
  var lungo=!r.ora && quando.length>8;
  var sotto=[lungo?quando:"", r.chi, r.dove, r.fine?"→ "+r.fine:""].filter(Boolean);
  if(!r.chi && !r.dove && r.appunto) sotto.push(r.appunto);
  return {k:"conv", sez:"convocazioni", blocco:"giornata", n:r.n, ora:r.ora, quando:lungo?"":quando, ordine:r.ora||r.ord||"", dopo:!!r.dopo, giorno:r.giorno,
    cosa:r.cosa||"—", sotto:sotto.join(" · "), tag:r.stato==="da_chiarire" && !giornataSoloOra(r), soloOra:r.stato==="da_chiarire" && giornataSoloOra(r), nota:r.nota||null,
    /* nella pagina unica non c'è più la tabella intera: la Nota si legge sotto la riga anche quando ci sono chi e dove */
    appunto:produzioneUnicaAttiva() ? (r.extra||[]).filter(function(x){ return (r.chi||r.dove||x!==r.appunto) && pianoTogli(String(x)).trim(); }).join(" · ") : ""};
}
/* adesso = {giorno:"AAAA-MM-GG", ora:"HH:MM"} (del luogo) */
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
function giornataTra(p){
  if(p.giorni===1) return uiT("scheda.piano.domani");
  if(p.giorni) return uiT("scheda.piano.traGiorni",{n:p.giorni});
  if(!p.min) return uiT("scheda.piano.adesso");
  var h=Math.floor(p.min/60), min=p.min%60;
  return uiT("scheda.giornata.tra",{t:h ? h+" h"+(min?" "+pianoDue(min):"") : min+" min"});
}
function giornataGiornoNome(iso){
  try{ var g=new Date(iso+"T12:00:00").toLocaleDateString(document.documentElement.lang||"it",{weekday:"long",day:"2-digit",month:"2-digit"}); return g.replace(",",""); }catch(e){ return iso.slice(8,10)+"/"+iso.slice(5,7); }
}
/* «Oggi, sabato 17/04 · Teatro Comunale»: solo ciò che c'è */
function giornataSotto(G, luogoProgetto){
  var parti=[];
  if(G.iso){ var g=giornataGiornoNome(G.iso);
    g = G.giorni===0 ? uiT("scheda.piano.oggi")+", "+g : G.giorni===1 ? uiT("scheda.piano.domani")+", "+g : g;
    parti.push(g.charAt(0).toUpperCase()+g.slice(1)); }
  var v=G.m.luogo.concat(G.infoVoci||[]).filter(function(x){ return /^(luogo|venue)$/i.test(x.etichetta); })[0];
  var l=(v&&v.testo)||luogoProgetto||""; if(l) parti.push(String(l));
  return parti.join(" · ");
}
function giornataCambio(prima, dopo){
  return prima.ora && dopo.ora && prima.ora!==dopo.ora ? (dopo.cosa||prima.cosa||"")+" "+prima.ora+" → "+dopo.ora : "";
}
function giornataRiga(r, extra){
  var dubOra=r.tag||r.soloOra, sin=r.ora || r.quando || (dubOra?uiT("scheda.giornata.oraQ"):"—");
  return '<button type="button" class="pg-r'+(r.passata?" passata":"")+(extra||"")+'" data-sc="pp" data-s="'+r.sez+'" data-b="'+r.blocco+'" data-n="'+r.n+'">'+
    '<span class="pg-ora'+(r.ora?"":r.quando?" parola":dubOra?" dub":"")+'">'+schedaEsc(sin)+'</span><span class="pp-c"><span class="pg-t">'+schedaEsc(pianoMostraChiesto(r.cosa))+'</span>'+
    (r.sotto?'<span class="pg-s">'+schedaEsc(pianoMostraChiesto(r.sotto))+'</span>':'')+(r.appunto?'<span class="pg-s pg-appunto">'+schedaEsc(pianoMostraChiesto(r.appunto))+'</span>':'')+(r.nota?'<span class="pp-sm">'+schedaEsc(pianoNotaTesto(r.nota))+'</span>':'')+'</span>'+
    (r.tag?'<span class="pp-k">'+schedaEsc(uiT("scheda.piano.daChiarireTag"))+'</span>':'')+'</button>';
}
/* l'ora scritta a mano non ridisegna il foglio: i ±15 si accendono o spengono qui */
function giornataQuartoStato(){
  var ov=typeof document!=="undefined" && document.getElementById && document.getElementById("schedaOv"), e=SC&&SC.ed; if(!ov||!e||!ov.querySelectorAll) return;
  var b=ov.querySelectorAll('[data-sc="pg-quarto"]'), i;
  for(i=0;i<(b.length||0);i++) b[i].disabled=!(e.stima && giornataSenzaOra(e.campi.ora)) && !giornataQuartoDi(e.campi, +b[i].getAttribute("data-v"));
  /* ora scritta a mano in una riga che non l'aveva: l'interruttore si spegne subito; i campi si puliscono al salvataggio */
  var sw=e.stima && ov.querySelector && ov.querySelector(".pg-int");
  if(sw && giornataOraScritta(e.campi.ora)){ var c=Object.assign({}, e, {campi:Object.assign({}, e.campi)}); giornataScegliOra(c, giornataOraScritta(e.campi.ora)); var dc=pianoStatoCampi(c, c.campi)==="da_chiarire"; sw.setAttribute("aria-checked", dc?"true":"false"); sw.setAttribute("data-v", dc?"chiaro":"da_chiarire"); }
}
/* ── L'ORA STIMATA (29/12): nel foglio di una riga senza ora. La stima sta SOLO a schermo: entra nella riga quando la persona
   la tocca (o tocca ±15). Regole prudenti, multipli di 15 minuti. Senza appiglio nessuna ora. L'ordine dei controlli conta: «Brindisi dopo il concerto»
   è un brindisi, «Fine concerto, smontaggio» è la fine. ── */
var GIORNATA_TIPI_ORA=[
  ["brindisi", /brindisi|rinfresc|\btoast\b|\breception\b|after.?show|^dopo (il )?concerto|^after the (concert|show)/],
  ["fine", /\bfine (del )?(concerto|spettacolo|serata)|termine (del )?concerto|\bend of (the )?(concert|show)/],
  ["smontaggio", /smontagg|load.?out|\bstrike\b|tear.?down/],
  ["porte", /\bporte\b|\bdoors\b|apertura al pubblico|ingresso (del )?pubblico/],
  ["soundcheck", /sound.?check|prova (suoni|audio)/],
  ["prova", /\bprov[ae]\b|rehearsal/],
  ["cena", /\bcena\b|\bdinner\b|\bsupper\b/],
  ["pranzo", /\bpranzo\b|\blunch\b/],
  ["montaggio", /\bmontagg|allestiment|\bset.?up\b/],
  ["scarico", /scaric|load.?in|^arrivo( (del )?(service|fonic\w*|tecnic\w*))?$|^arrival$/]
];
/* minuti rispetto all'inizio del concerto */
var GIORNATA_PRIMA={porte:-45, soundcheck:-120, prova:-180, cena:-90, montaggio:-300, scarico:-360};
/* il perché, scritto sotto l'ora (ogni chiave per intero: la build prende solo quelle) */
var GIORNATA_PERCHE={
  porte:function(){ return uiT("scheda.stima.porte"); }, soundcheck:function(){ return uiT("scheda.stima.soundcheck"); }, prova:function(){ return uiT("scheda.stima.prova"); },
  cena:function(){ return uiT("scheda.stima.cena"); }, montaggio:function(){ return uiT("scheda.stima.montaggio"); }, scarico:function(){ return uiT("scheda.stima.scarico"); },
  pranzo:function(){ return uiT("scheda.stima.pranzo"); }, fine:function(){ return uiT("scheda.stima.fine"); }, fineScaletta:function(){ return uiT("scheda.stima.fineScaletta"); },
  brindisi:function(){ return uiT("scheda.stima.brindisi"); }, smontaggio:function(){ return uiT("scheda.stima.smontaggio"); },
  dopo:function(v){ return uiT("scheda.stima.dopo", v); }, prima:function(v){ return uiT("scheda.stima.prima", v); }
};
function giornataTipoOra(cosa){
  var p=pianoPiega(cosa).trim().replace(/\b(a|per|da|to|from) brindisi\b|\b(in|alla|al|at|at the) reception\b/g," "), x=GIORNATA_TIPI_ORA.filter(function(t){ return t[1].test(p); })[0];
  return x?x[0]:"";
}
function giornataSenzaOra(cella){
  var t=pianoTogli(String(cella||"")).replace(/\b(tbd|n\.d\.)/gi,"").replace(new RegExp("^\\s*"+PIANO_RE_GIORNO_SETT+"\\d{1,2}\\/\\d{1,2}(?:\\/\\d{2,4})?","i"), "");
  return /^[\s\-–—?]*(ora)?[\s?]*$/i.test(t);
}
function giornataMinutiOra(ora){ var m=/^(\d{1,2})[:.](\d\d)$/.exec(String(ora||"")); return m ? +m[1]*60 + +m[2] : null; }
function giornataDaMinuti(t){ t=((Math.round(t/15)*15)%1440+1440)%1440; return pianoDue(Math.floor(t/60))+":"+pianoDue(t%60); }
/* righe = pianoGiornata degli Orari; n = la riga aperta; o = {inizio:"HH:MM" certo o "", durata: minuti della scaletta COMPLETA o 0} */
function giornataStima(righe, n, o){
  var r=(righe||[]).filter(function(x){ return x.n===n; })[0]; if(!r) return null;
  var cosa=pianoPiega(r.cosa).trim(), tipo=giornataTipoOra(r.cosa), C=giornataMinutiOra(o&&o.inizio);
  var certa=function(x){ return x.n!==n && x.stato!=="da_chiarire" && !x.nota && x.ora && x.giorno===r.giorno; };
  var fatta=function(t, k, v){ return {ora:giornataDaMinuti(t), k:k, vars:v||null}; };
  /* cose da fare, non orari («Prenotare la cena») */
  if(/^(prenot|book|ritir|portare|chiama|mand|ordin|conferm|pagare|sentire|comprare)/.test(cosa)) return null;
  /* il testo lega la riga a un'altra: «dopo la prova», «prima del soundcheck»; se quella riga non ha un'ora certa, nessuna stima */
  var m=/\b(dopo|after|prima d(?:i|el|ella|ell')|before)\s*(?:il |la |le |lo |l'|the )?([a-z' -]+)/.exec(cosa);
  if(m && tipo!=="brindisi" && !/concert|show|spettacolo/.test(m[2])){
    var rif=giornataTipoOra(m[2]), a=rif && righe.filter(function(x){ return certa(x) && giornataTipoOra(x.cosa)===rif; })[0];
    if(a){ var dopo=/^(dopo|after)/.test(m[1]); return fatta(giornataMinutiOra(a.ora)+(dopo?30:-30), dopo?"dopo":"prima", {cosa:a.cosa}); }
    if(rif) return null;
  }
  if(!tipo) return null;
  var poi=tipo==="brindisi" || tipo==="fine" || tipo==="smontaggio";
  /* «fine prova», «dopo cena», «chiusura porte»: parlano della fine di una cosa, non del suo inizio */
  if(tipo!=="fine" && tipo!=="brindisi" && /^(fine|termine|end of|dopo|after)\b|\b(chiusura|closes?|closing)\b/.test(cosa) && !/(dopo|after)\b.*(concert|show|spettacolo)/.test(cosa)) return null;
  var dopoConc=/\b(dopo|after)\b.*(concert|show|spettacolo)/.test(cosa), primaConc=/\b(prima d[a-z']*|before)\b.*(concert|show|spettacolo)/.test(cosa);
  if((poi && primaConc) || (!poi && dopoConc && tipo!=="cena")) return null;
  if(tipo==="pranzo") return C===null || C>=14*60 ? fatta(13*60, "pranzo") : null;
  if(C===null) return null;
  var scritta=righe.filter(function(x){ return certa(x) && giornataTipoOra(x.cosa)==="fine"; })[0];
  var F=scritta ? giornataMinutiOra(scritta.ora) : C+((o.durata>0) ? o.durata : 120);
  if(tipo==="fine") return fatta(F, o.durata>0 ? "fineScaletta" : "fine");
  if(tipo==="brindisi") return fatta(F+15, "brindisi");
  if(tipo==="smontaggio") return fatta(F, "smontaggio");
  if(tipo==="cena" && dopoConc) return fatta(F+15, "brindisi");
  /* fasce: prima delle 7 non si propone niente, e una cena prima delle 16 non è una cena (concerto al mattino) */
  var t=C+GIORNATA_PRIMA[tipo]; return t<(tipo==="cena"?16*60:7*60) ? null : fatta(t, tipo);
}
/* sul tastierino numerico i due punti non ci sono: «1745» e «930» sono un'ora */
function giornataGiorno(cella){ var g=new RegExp("^\\s*"+PIANO_RE_GIORNO_SETT+"\\d{1,2}\\/\\d{1,2}(?:\\/\\d{2,4})?","i").exec(cella||""); return g?g[0].trim():""; }
function giornataOraScritta(t){
  var g=giornataGiorno(t), x=String(t||"").trim().slice(g.length).trim(), m=/^([01]?\d|2[0-3])([0-5]\d)$/.exec(x); if(m) x=pianoDue(+m[1])+":"+m[2];
  return giornataQuarto(x, 0) ? (g?g+" ":"")+x : "";
}
/* ciò che serve al foglio di QUESTA riga: la stima e da dove parte ±15 quando non c'è */
function giornataStimaPer(s, e){
  if(e.sez!=="convocazioni" || e.tipo!=="tab" || !giornataSenzaOra(e.campi0.ora)) return null;
  var info=(s.sezioni||[]).filter(function(z){ return z.sezione==="info"; })[0], st=(typeof state!=="undefined"&&state)?state:{};
  var iso=pianoData(info?info.testo:"", st.evDate||""), mio=false; try{ mio=window.__cloud.currentId()===s.id; }catch(x){}
  var inizio=pianoFatti(s.sezioni, {evTime:mio?st.evTime||"":"", iso:iso}).inizio||"", durata=0;
  try{ if(mio && state.scaletta){ var T=spzTotale(scalettaNorm(state.scaletta)); if(T.sec>0 && !T.senzaDurata && T.brani>1) durata=Math.round(T.sec/60); } }catch(x){}
  var righe=pianoGiornata(e.base, {prudente:true});
  pianoNoteApplica(s.sezioni, righe, []);   /* un'ora smentita da una nota non è un appiglio */
  var r=righe.filter(function(x){ return x.n===e.n; })[0];
  /* la riga di un altro giorno (la prova della vigilia) non si misura sul concerto */
  var altro=r && r.giorno && (!iso || r.giorno.replace(/^\D*/,"").slice(0,5)!==iso.slice(8,10)+"/"+iso.slice(5,7));
  var x=altro ? null : giornataStima(righe, e.n, {inizio:inizio, durata:durata});
  return {ora:x?x.ora:"", k:x?x.k:"", vars:x?x.vars:null, parte:inizio||"12:00"};
}
/* la Nota che parla solo dell'ora: ciò che ci scrive l'interruttore (scheda.piano.marca, nelle due lingue), senza altre parole, o «nessuna fonte» */
var GIORNATA_NOTA_ORA=/^\s*(da chiarire|to be confirmed|\**\s*nessuna (fonte|conferma)\s*\**\s*\.?)\s*$/i;
/* l'ora scelta entra nella riga (col giorno che aveva) e toglie il dubbio sull'ora: dalla sua cella e dalla Nota che dice solo quello (il tocco è la scelta e
   «Da chiarire» si spegne: Simone, 29/12/2026). In Chi e Dove «da chiarire» parla d'altro e resta: lo toglie chi lo risolve (30/12) */
function giornataScegliOra(e, ora){
  var prima=e.scelta ? e.scelta.prima : Object.assign({}, e.campi, {ora:e.campi0.ora}), g=giornataGiorno(e.campi0.ora);
  var c=Object.assign({}, e.campi); c.ora=(g && !giornataGiorno(ora) ? g+" " : "")+ora;
  if(!e.scelta && c.nota===e.campi0.nota && GIORNATA_NOTA_ORA.test(c.nota||"")) c.nota="";
  e.scelta={prima:prima, dopo:Object.assign({}, c)}; e.campi=c;
}
/* «Da chiarire» riacceso dopo una stima scelta: l'ora e i segni tornano com'erano (ciò che la persona ha scritto dopo resta) */
function giornataTornaStima(e){
  var x=e.scelta; if(!x) return false;
  Object.keys(e.campi).forEach(function(k){ if(k==="ora" || e.campi[k]===x.dopo[k]) e.campi[k]=x.prima[k]; });
  e.scelta=null; return true;
}
function giornataStimaTocco(){
  var e=SC&&SC.ed; if(!e||SC.salvando||!e.stima||!e.stima.ora) return;
  e.msg=""; giornataScegliOra(e, e.stima.ora);
  if(pianoStatoCampi(e, e.campi)!=="chiaro") e.msg=uiT("scheda.piano.resta");
  schedaDisegna();
}
function giornataTitoloAlto(el){ if(!el||!el.style) return; el.style.height="auto"; if(el.scrollHeight) el.style.height=el.scrollHeight+"px"; }
/* Dopo ogni ridisegno foglio e velo passano dal corpo (che scorre) al pannello: su Safari iOS dentro una zona che
   scorre venivano ritagliati, e la barra in basso copriva «Salva» (Simulatore, 28/12). */
function giornataFoglioFuori(ov){
  var pan=ov.querySelector(".sc-pan"), corpo=ov.querySelector(".sc-body"); if(!pan||!corpo) return;
  var nuovi=Array.prototype.slice.call(corpo.querySelectorAll(".pg-velo,.pg-foglio")), via=pan.querySelectorAll(".pg-velo,.pg-foglio"), i;
  for(i=0;i<via.length;i++) if(nuovi.indexOf(via[i])<0) via[i].remove();   /* il pannello cerca anche dentro il corpo: i nuovi restano */
  for(i=0;i<nuovi.length;i++){ pan.appendChild(nuovi[i]); giornataTitoloAlto(nuovi[i].querySelector && nuovi[i].querySelector("textarea.pg-tit")); }
  /* dal computer, col foglio aperto il resto del piano non si raggiunge con Tab */
  var fermo=!!nuovi.length && schedaPieno(), dietro=pan.querySelectorAll(".sc-head,.sc-body,.sc-foot");
  for(i=0;i<dietro.length;i++) dietro[i].inert=fermo;
}
/* ── L'ORA DENTRO UNA RIGA SCRITTA A PAROLE (31/12/2026): «cena: 19:30 al foyer» ha lo stesso foglio del concerto e nel testo cambia solo l'ora.
   Che cos'è «l'ora della riga» lo decide la stessa regola del server (0157, sp_orari_riga_pasto): un'ora sola o una fascia, all'inizio del testo; prezzi,
   scadenze, chiusure, turni, «alle 22» in più, «17.04» senza «ore», pm: nel dubbio niente, la riga si apre come testo. Le parole vietate si cercano anche
   nell'etichetta, come fa il server. */
function oraLeggi(testo, etichetta){
  testo=String(testo||"");
  var tutta=(etichetta ? etichetta+": " : "")+testo;
  var m=/^((?:alle ore|dalle ore|alle|dalle|ore)\s+)?(\d{1,2})([:.])(\d\d)(?:(\s*[-–—]\s*|\s+alle(?: ore)?\s+)(\d{1,2})([:.])(\d\d))?/i.exec(testo); if(!m) return null;
  var norma=function(h,min){ return +h<=23 && +min<=59 ? pianoDue(+h)+":"+min : ""; };
  var ora=norma(m[2],m[4]), fine=m[6] ? norma(m[6],m[8]) : ""; if(!ora || (m[6] && !fine)) return null;
  if((!m[1] && m[3]===".") || (m[2].length===1 && +m[2]<5)) return null;
  var dopo=testo.slice(m[0].length); if(/^(\d|[\/:]|[.,]\d)/.test(dopo) || /^\s*[ap]\.?m\b/i.test(dopo)) return null;
  var c=/^(\s*[,;·]\s*|\s*[-–—]\s+|\s+|)([\s\S]*)$/.exec(dopo), sep=c[1], resto=c[2];
  if(resto && !sep) return null;
  if((/[-–—]/.test(sep) || /^([\/&+-]|e\s|and\s)/i.test(resto)) && /^([\/&+-]|e|and)?\s*([01]?\d|2[0-4])(?![\d:.])(?!\s*(person|pax|copert|past|people|guest))/i.test(resto)) return null;
  var quante=(testo.match(/(^|[^0-9\/.,:])([01]?\d|2[0-3])[:.][0-5]\d(?![0-9\/:]|[.,]\d)/g)||[]).length;
  if(quante!==(fine?2:1)) return null;
  if(/€|\$|£|(^|[^a-z])(euro|eur|a testa|a persona)([^a-z]|$)/i.test(tutta) || /(^|[^a-z])(alle|ore)\s+\d{1,2}(?![0-9:.])/i.test(tutta)) return null;
  if(/(^|[^a-z])(chiud|apr|entro|fino|prima|dopo|ordin|prenot)[a-z]*[^0-9a-z][^0-9]*\d{1,2}[:.]/i.test(tutta) || /(^|[^a-z])(o|oppure|or)\s+\d/i.test(resto) || /(^|[^a-z])turn/i.test(tutta)) return null;
  return {pre:m[1]||"", ora:ora, scritta:m[2]+m[3]+m[4], fine:fine, fineScritta:m[6] ? m[6]+m[7]+m[8] : "", trat:m[5]||"", punto:m[3], sep:sep, resto:resto};
}
/* la riga con ora, fine e parole nuove: ciò che non è cambiato resta scritto com'era. Tolta l'ora resta il resto */
function oraScrivi(p, ora, fine, resto){
  if(!ora) return resto;
  var nuova=function(v){ return v.replace(":", p.punto); };
  var o=ora===p.ora ? p.scritta : nuova(ora), f=!fine ? "" : (p.trat||"-")+(fine===p.fine ? p.fineScritta : nuova(fine));
  return p.pre+o+f+(resto ? (p.sep||" ")+resto : resto===p.resto ? p.sep : "");
}
/* un'ora già scritta in un'altra forma («h 21», «verso le 20», «7 pm», «alle otto», «12–14», «20 al foyer»): aggiungerne una ne metterebbe due */
var ORA_GIA=/\d[:.]\d\d|€|\d\s*(?:h|[ap]\.?m)(?![a-z])|^\s*(?:[01]?\d|2[0-4])(?![\d\/.,])(?!\s*(?:person|pax|copert|past|people|guest))|(?:^|[^a-z])(?:h\.?|alle|ore|dalle|verso le|entro le|at)\s*(?:\d{1,2}(?!\d)|(?:una|due|tre|quattro|cinque|sei|sette|otto|nove|dieci|undici|dodici)(?![a-z]))|(?:^|[^\d\/.,])(?:[01]?\d|2[0-4])\s*[-–—]\s*(?:[01]?\d|2[0-4])(?![\d\/])/i;
/* «Aggiungi l'ora»: solo per un pasto che nel testo non ne ha nessuna */
function oraAggiungi(etichetta, testo, ora){
  testo=String(testo||"").trim();
  if(!PIANO_PASTI.test(pianoPiega(etichetta)) || ORA_GIA.test(testo)) return null;
  var out=testo ? ora+", "+testo : ora;
  return oraLeggi(out, etichetta) ? out : null;   /* il tasto c'è solo se poi l'ora si riconosce */
}
/* il foglio della riga a parole: l'ora, la fine e il resto diventano campi; il testo della riga si ricompone da quelli */
function oraRigaApri(e){
  e.orario=null; e.senzaOra=false;
  if(!(e.sez==="pasti" && e.tipo==="etic")) return;   /* le righe degli orari fuori tabella il server non le accetta: restano com'erano */
  var p=oraLeggi(e.campi.testo, e.campi.etichetta);
  if(!p){ e.senzaOra=oraAggiungi(e.campi.etichetta, e.campi.testo, "00:00")!==null; return; }
  e.orario={p:p, posto:ORARI_RE_DOVE.test(p.resto)};
  [e.campi, e.campi0].forEach(function(c){ c.ora=p.ora; c.fine=p.fine; c.resto=p.resto; });
}
/* dopo che il testo è cambiato da sé («Da chiarire») i campi si rileggono */
function oraRigaRileggi(e){
  if(!e.orario) return;
  var p=oraLeggi(e.campi.testo, e.campi.etichetta);
  if(!p){ e.orario=null; delete e.campi.ora; delete e.campi.fine; delete e.campi.resto; return; }
  e.orario.p=p; e.campi.ora=p.ora; e.campi.fine=p.fine; e.campi.resto=p.resto;
}
function oraRigaValore(t){ t=String(t||"").trim(); return giornataGiorno(t) ? "" : giornataQuarto(giornataOraScritta(t), 0); }
/* perché non si può salvare, o "" */
function oraRigaNo(e){
  if(!e.orario) return "";
  var ora=oraRigaValore(e.campi.ora), fine=oraRigaValore(e.campi.fine), t=function(k){ return String(e.campi[k]||"").trim(); };
  if(!t("ora") && !t("fine")) return "";   /* l'ora si toglie */
  if(e.campi.ora===e.campi0.ora && e.campi.fine===e.campi0.fine) return "";   /* la fascia già scritta così non impedisce di toccare altro */
  if(!ora || (t("fine") && !fine)) return uiT("scheda.orari.no.ora");
  return fine && fine<=ora && !(ora>="17:00" && fine<="08:00") ? uiT("scheda.orari.no.fine") : "";
}
function oraRigaScrivi(e){
  if(!e.orario || oraRigaNo(e)) return;
  e.campi.testo=oraScrivi(e.orario.p, oraRigaValore(e.campi.ora), oraRigaValore(e.campi.fine), e.campi.resto);
}
function giornataAggiungiOra(){
  var s=SC, e=s&&s.ed; if(!e||s.salvando) return;
  var nome=pianoPiega(e.tipo==="pasto" ? e.campi.cosa : e.campi.etichetta);
  var ora=/colazione|breakfast/.test(nome) ? "08:00" : /pranzo|lunch/.test(nome) ? "13:00" : /cena|dinner/.test(nome) ? "19:30" : "12:00";
  if(e.tipo==="pasto"){ schedaVoceCampo("ora", ora); schedaDisegna(); return; }
  var testo=oraAggiungi(e.campi.etichetta, e.campi.testo, ora); if(testo===null) return;
  var p=oraLeggi(testo, e.campi.etichetta); if(!p) return;
  e.campi.testo=testo; e.orario={p:p, posto:ORARI_RE_DOVE.test(p.resto)}; e.senzaOra=false;
  e.campi.ora=p.ora; e.campi.fine=p.fine; e.campi.resto=p.resto; e.msg=""; schedaDisegna();
}
/* il foglio di una riga (tavola 2): l'ora grande con ±15, i campi che la riga ha davvero, «Da chiarire», com'era scritto */
function giornataFoglio(ed, salva, scarta, piuGiorni){
  var ro=salva?" readonly":"";
  var inp=function(k, cls, nome, extra){ return '<input type="text" class="pp-in'+(cls?" "+cls:"")+'" data-k="'+k+'" value="'+schedaEsc(ed.campi[k])+'" aria-label="'+schedaEsc(nome)+'" autocomplete="off" spellcheck="false"'+(extra||"")+ro+'>'; };
  var nomi={chi:uiT("scheda.piano.campo.chi"), dove:uiT("scheda.piano.campo.dove"), nota:uiT("scheda.piano.campo.nota"), riga:uiT("scheda.piano.campo.riga"), testo:uiT("scheda.piano.campo.testo")};
  var voce=function(k){ var nome=nomi[k]; return '<label class="pg-campo"><span>'+schedaEsc(nome)+'</span>'+inp(k,"",nome)+'</label>'; };
  var testa, corpo="";
  var tasti=function(giu, su){ return '<div class="pg-orario"><button type="button" data-sc="pg-quarto" data-v="-15"'+giu+' aria-label="'+schedaEsc(uiT("scheda.giornata.meno"))+'">−15</button>'+inp("ora","pg-grande",uiT("scheda.piano.campo.ora"),' placeholder="--:--" inputmode="numeric"')+
    '<button type="button" data-sc="pg-quarto" data-v="15"'+su+' aria-label="'+schedaEsc(uiT("scheda.giornata.piu"))+'">+15</button></div>'; };
  var aggiungi=function(){ return '<button type="button" class="sc-b sc-ghost pg-piuora" data-sc="pg-piuora"'+(salva?" disabled":"")+'>'+schedaEsc(uiT("scheda.orari.aggiungiOra"))+'</button>'; };
  var campoCon=function(k, nome, extra){ return '<label class="pg-campo"><span>'+schedaEsc(nome)+'</span>'+inp(k,"",nome,extra)+'</label>'; };
  if(ed.orario){
    var spentoR=function(d){ return giornataQuartoDi(ed.campi, d) ? "" : " disabled"; };
    testa=inp("etichetta","pg-tit",uiT("scheda.piano.campo.voce"),' maxlength="60"');
    corpo=tasti(spentoR(-15), spentoR(15))+campoCon("fine", uiT("scheda.orari.fine"), ' inputmode="numeric" placeholder="--:--"')+
      campoCon("resto", ed.orario.posto ? uiT("scheda.piano.campo.dove") : uiT("scheda.piano.campo.testo"));
  } else if(ed.tipo==="tab"||ed.tipo==="pasto"){
    /* il titolo va a capo: un'etichetta lunga non si taglia mai (Invio salva, come negli altri campi) */
    testa='<textarea class="pp-in pg-tit" data-k="cosa" rows="1" aria-label="'+schedaEsc(uiT("scheda.piano.campo.cosa"))+'" autocomplete="off" spellcheck="false"'+ro+'>'+schedaEsc(ed.campi.cosa)+'</textarea>';
    var spento=function(d){ return giornataQuartoDi(ed.campi, d) ? "" : " disabled"; };
    var vuota=!!ed.stima && giornataSenzaOra(ed.campi.ora), stimata=vuota && ed.stima.ora;
    if(vuota) spento=function(){ return salva?" disabled":""; };
    var ora=inp("ora","pg-grande",uiT("scheda.piano.campo.ora"),' placeholder="--:--" inputmode="numeric"');
    /* mai il «da chiarire» scritto grande: campo vuoto, e il testo della riga resta quello di prima finché non si sceglie */
    if(vuota) ora=stimata ? '<button type="button" class="pg-stima" data-sc="pg-stima" aria-label="'+schedaEsc(uiT("scheda.stima.usa",{ora:ed.stima.ora}))+'">'+schedaEsc(ed.stima.ora)+'</button>'
      : ora.replace(/ value="[^"]*"/, ' value=""');
    corpo='<div class="pg-orario"><button type="button" data-sc="pg-quarto" data-v="-15"'+spento(-15)+' aria-label="'+schedaEsc(uiT("scheda.giornata.meno"))+'">−15</button>'+ora+
      '<button type="button" data-sc="pg-quarto" data-v="15"'+spento(15)+' aria-label="'+schedaEsc(uiT("scheda.giornata.piu"))+'">+15</button></div>'+
      /* due righe che ci sono sempre: toccando l'ora i pulsanti non si spostano */
      (ed.stima?'<p class="pg-perche">'+(ed.stima.ora ? '<span'+(stimata?'':' class="pg-via" aria-hidden="true"')+'>'+schedaEsc(GIORNATA_PERCHE[ed.stima.k](ed.stima.vars))+'</span><b>'+schedaEsc(stimata ? uiT("scheda.stima.tocca") : uiT("scheda.stima.scelta"))+'</b>'
        : '<span>'+schedaEsc(vuota ? uiT("scheda.stima.nessuna") : uiT("scheda.stima.scelta"))+'</span>')+'</p>':'')+
      (ed.voce ? orariCampiHtml(ed, function(k, nome, extra){ return '<label class="pg-campo"><span>'+schedaEsc(nome)+'</span>'+inp(k,"",nome,extra)+'</label>'; }, piuGiorni)
        : voce("chi")+voce("dove")+((ed.campi0.nota||ed.campi.nota)?voce("nota"):""));
    if(ed.tipo==="pasto" && !String(ed.campi.ora||"").trim()) corpo=aggiungi()+corpo;
  } else if(ed.tipo==="libera"){
    testa='<b class="pg-tit">'+schedaEsc(uiT("scheda.piano.campo.riga"))+'</b>'; corpo=voce("riga");
  } else {
    testa=inp("etichetta","pg-tit",uiT("scheda.piano.campo.voce"),' maxlength="60"'); corpo=(ed.senzaOra?aggiungi():"")+voce("testo");
  }
  var dc=pianoStatoCampi(ed, ed.campi)==="da_chiarire";
  return '<div class="pg-velo" data-sc="pg-velo"></div><div class="pp-ed pg-foglio'+(ed.voce?" pg-righe":"")+'" role="group" tabindex="-1"><div class="pg-testa">'+testa+
    '<button type="button" class="pg-x" data-sc="pp-annulla" aria-label="'+schedaEsc(uiT("scheda.chiudi"))+'">×</button></div>'+corpo+
    '<button type="button" class="pg-int" role="switch" aria-checked="'+dc+'" data-sc="pp-stato" data-v="'+(dc?"chiaro":"da_chiarire")+'"><span>'+schedaEsc(uiT("scheda.giornata.daChiarire"))+'</span><i aria-hidden="true"></i></button>'+
    orariPastoHtml(ed, salva)+
    '<div class="pg-era"><span>'+schedaEsc(uiT("scheda.giornata.comeScritto"))+'</span><q>'+schedaEsc(String(ed.riga).split("|").map(function(x){ return x.trim(); }).filter(Boolean).join(" · "))+'</q>'+orariEraHtml(ed, salva)+'</div>'+
    '<div class="pp-msg" role="alert">'+schedaEsc(ed.msg||"")+'</div>'+
    (scarta ? '<div class="sc-av sc-chiedi" role="alert"><span>'+schedaEsc(uiT("scheda.scartare"))+'</span> <button type="button" class="sc-b sc-pri" data-sc="scarta-si">'+schedaEsc(uiT("scheda.scarta"))+'</button><button type="button" class="sc-b sc-ghost" data-sc="scarta-no">'+schedaEsc(uiT("scheda.continua"))+'</button></div>' : "")+
    '<div class="pp-az"><button type="button" class="pp-el" data-sc="pp-elimina">'+schedaEsc(uiT("scheda.piano.elimina"))+'</button>'+
    '<button type="button" class="sc-b sc-ghost" data-sc="pp-annulla">'+schedaEsc(uiT("scheda.annulla"))+'</button>'+
    '<button type="button" class="sc-b sc-pri" data-sc="pp-salva">'+schedaEsc(uiT("scheda.salva"))+'</button></div></div>';
}
function giornataBlocco(titolo, righe, quante){ return righe ? '<div class="pg-bl"><div class="pg-h">'+schedaEsc(titolo)+(quante?'<i>'+quante+'</i>':'')+'</div>'+righe+'</div>' : ""; }
function giornataVoce(v, sez, blocco, interno, extra){
  return '<button type="button" class="pg-v'+(extra||"")+'" data-sc="pp" data-s="'+sez+'" data-b="'+blocco+'" data-n="'+v.n+'">'+interno+
    (v.stato==="da_chiarire"?'<span class="pp-k">'+schedaEsc(uiT("scheda.piano.daChiarireTag"))+'</span>':'')+'</button>';
}
/* una domanda scritta col suo «da chiarire» accanto: resta la domanda (il cartellino dice già il resto); senza «?» il testo resta com'è */
function giornataDomanda(t){ var q=pianoTogli(String(t||"")).trim(); return /\?/.test(q) ? q : String(t||""); }
/* Lo stesso pasto aperto negli Orari e in Pasti è una voce sola in «Da chiudere» (solo computer: al telefono quel blocco mostra solo le Info).
   «Stesso» = stesse parole e stessi numeri (salvo il «· 42» delle persone in fondo), una riga sola da una parte e dall'altra, un giorno solo,
   nessun orario diverso e nessuna nota che smentisce l'ora. Nel dubbio restano due.
   Resta la domanda scritta col «?»; se l'altra riga dice anche altro, si accoda: niente si perde. */
function giornataParole(t){ return pianoPiega(String(t).replace(/\s*·\s*\d+\s*$/,"")).replace(/[^a-z0-9\s]/g," ").split(/\s+/).filter(Boolean).sort().join(" "); }
function giornataPersone(t){ var m=/·\s*(\d+)\s*$/.exec(String(t||"")); return m?m[1]:""; }
/* stesso pasto, due numeri di persone diversi (40 negli Orari, 42 in Pasti): fonti discordi, si dice e decide la persona. Una voce sola. */
/* il gruppo («tecnici», «orchestra», «fiati»…) dev'essere lo stesso da tutte e due le parti: negli Orari sta in Cosa o in Chi; in Pasti nel nome
   del pasto, o nel testo come pezzo a sé o dopo «per» («per l'orchestra»). «Tutti» non è un gruppo. */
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
/* la riga libera letta, con lo stato di adesso (una nota può averla smentita dopo la lettura) */
function giornataLetto(v){ return v.letto ? {etichetta:v.letto.etichetta, testo:v.letto.testo, stato:v.stato} : v; }
/* il «· 40» del nome del pasto non si perde quando la voce è quella degli orari */
function giornataUnisciPersone(r, q){
  var n=giornataPersone(q.etichetta); if(n && !new RegExp("(^|\\D)"+n+"(\\D|$)").test(r.cosa+" "+r.sotto)) giornataUnisci(r, uiT("tende.persone",{n:n}));
}
/* le coppie «stesso pasto»: stesso nome e gruppo, una riga sola negli Orari e una in Pasti, un giorno solo, due ore nette */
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
/* stesso pasto con due ore diverse: la domanda. Nomi generici («catering», «pasti») a ore diverse sono quasi sempre due cose. */
function giornataPastiOre(m, piuGiorni){
  return giornataGemelli(m, piuGiorni).filter(function(d){ return d.oraConv!==d.oraPasto; }).map(function(d){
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
/* Pasti, Luogo, Contatti: gli stessi al telefono e al computer */
/* con la colonna unica la voce aperta si chiede dove sta: la stessa domanda della lista, una volta sola */
function giornataChiedi(opz, sez, n, html){
  var k=opz && opz.chiedi; if(!produzioneUnicaAttiva() || !k) return html;
  if(!k.usate) k.usate={};
  var w=k.q.righe.filter(function(r){ return !k.usate[r.v.cod] && r.sez===sez && r.n===n; })[0];
  if(!w) return html;
  k.usate[w.v.cod]=1;
  return pianoChiediHtml(w.v, html, "", w, k.dom, k.o);
}
function giornataElenchi(m, cambiata, computer, opz){
  var pulito=produzioneUnicaAttiva();
  var per={pasti:{}, luogo:{}, contatti:{}};   /* le stesse righe una per una, per il filtro */
  var tabella=function(v){ return pulito && !v.etichetta && String(v.testo).charAt(0)==="|"; };   /* le tabelle si leggono impaginate, non a stanghette */
  var riga=function(v){
    if(tabella(v)) return "";
    if(pulito){
      var tt=tendeTitoloPasti(v);
      if(tt && tt.nascondi) return "";
      if(tt && tt.sotto && v.stato!=="da_chiarire") return '<div class="pu-sub">'+schedaEsc(tt.sotto)+'</div>';
      if(tt) v=Object.assign({}, v, tt.sotto ? {testo:tt.sotto} : {etichetta:tt.etichetta});
    }
    var p=giornataPasto(v), sotto;
    /* sul computer «se ne occupa da chiarire» si legge come nella tavola: «Se ne occupa:» con il cartellino accanto */
    var chi=computer && !p && v.etichetta && !v.nota && /^(se ne occupa)\s*[:—-]?\s*da chiarire\.?$/i.exec(String(v.testo).trim());
    if(chi) return giornataVoce({n:v.n}, "pasti", "pasti", '<span class="pp-c"><span class="pg-t">'+schedaEsc(v.etichetta)+'</span><span class="pg-s">'+schedaEsc(chi[1].charAt(0).toUpperCase()+chi[1].slice(1))+': <span class="pp-k">'+schedaEsc(uiT("scheda.piano.daChiarireTag"))+'</span></span></span>', " pasto"+cambiata("pasti", v.n));
    return giornataVoce(v, "pasti", "pasti", '<span class="pp-c"><span class="pg-t">'+schedaEsc(v.etichetta||v.testo||"—")+'</span>'+
      ((sotto=p?[p.data, p.sotto].filter(Boolean).join(" · "):v.etichetta&&v.testo?pianoMostraChiesto(v.testo):"")?'<span class="pg-s">'+schedaEsc(sotto)+'</span>':'')+(v.nota?'<span class="pp-sm">'+schedaEsc(pianoNotaTesto(v.nota))+'</span>':'')+'</span>'+
      (p?'<span class="pg-oraD">'+schedaEsc(p.ora)+'</span>':''), " pasto"+cambiata("pasti", v.n));
  };
  var rPasti=m.pasti.map(function(v){ var r=riga(v); if(/^<button/.test(r)) r=per.pasti[v.n]=giornataChiedi(opz, "pasti", v.n, r); return r; }).join("");
  var pasti=giornataBlocco(uiT("scheda.piano.pasti"), rPasti);
  var coppia=function(v, sez, blocco, testo, dopo){
    var piu=function(h){ return dopo ? '<div class="pg-cont pu-piu">'+h+dopo+'</div>' : h; };
    return giornataChiedi(opz, sez, v.n, piu(giornataVoce(v, sez, blocco, '<span class="pg-et">'+schedaEsc(v.etichetta)+'</span><span class="pp-c"><span class="pg-val">'+schedaEsc(pianoMostraChiesto(testo)||"—")+'</span>'+(v.nota?'<span class="pp-sm">'+schedaEsc(pianoNotaTesto(v.nota))+'</span>':'')+'</span>', cambiata(sez, v.n))));
  };
  var rLuogo=m.luogo.map(function(v){
    if(tabella(v)) return "";
    /* già chiesta: al computer la riga «chiesto il…» in fondo al blocco prende il suo posto */
    if(computer && pulito && opz && opz.chiedi && opz.chiedi.q.attesa.some(function(r){ return r.sez==="logistica" && r.n===v.n; })) return "";
    var testo=(v.stato==="da_chiarire" && (pulito ? tendeSenzaAppese(v.testo) : pianoTogli(v.testo)).trim()) || v.testo;
    if(!pulito || String(testo).length<=120) return (per.luogo[v.n]=coppia(v, "logistica", "luogo", testo));
    var aperta=!!(typeof SC!=="undefined" && SC && SC.lunghe && SC.lunghe[v.n]);
    var h=coppia(v, "logistica", "luogo", testo, '<button type="button" class="pu-tutto" data-sc="pu-tutto" data-n="'+v.n+'" aria-expanded="'+aperta+'">'+schedaEsc(aperta?uiT("tende.mostraMeno"):uiT("tende.mostraTutto"))+'</button>');
    return (per.luogo[v.n]=aperta ? h : h.replace('class="pg-v', 'class="pg-v pu-lunga'));
  }).join("");
  var luogo=giornataBlocco(produzioneUnicaAttiva()?uiT("scheda.piano.luogoLogistica"):uiT("scheda.piano.luogo"), rLuogo);
  var rContatti=m.contatti.map(function(v){
    var nome=v.tel ? String(v.testo).replace(/\+?\d[\d ().\/-]{5,}\d/, "").replace(/[\s,;:·-]+$/,"").trim() : v.testo, h;
    if(!pulito) h=coppia(v, "logistica", "contatti", nome);
    else {
      var P=tendeContatto(v.tel ? tendeNumeroVia(v.testo) : v.testo);
      h=giornataChiedi(opz, "logistica", v.n, giornataVoce(v, "logistica", "contatti", '<span class="pg-et">'+schedaEsc(v.etichetta)+'</span><span class="pp-c"><span class="pg-val">'+schedaEsc(P.nome||"—")+'</span>'+(P.resto?'<span class="pg-s">'+schedaEsc(pianoMostraChiesto(P.resto))+'</span>':'')+(v.nota?'<span class="pp-sm">'+schedaEsc(pianoNotaTesto(v.nota))+'</span>':'')+'</span>', cambiata("logistica", v.n)));
    }
    return (per.contatti[v.n]='<div class="pg-cont">'+h+(v.tel?'<a class="pg-tel" href="tel:'+schedaEsc(v.tel)+'">'+schedaEsc(uiT("scheda.piano.chiama"))+'</a>':'')+'</div>');
  }).join("");
  var contatti=giornataBlocco(uiT("scheda.piano.contatti"), rContatti);
  return {pasti:pasti, luogo:luogo, contatti:contatti, righe:{pasti:rPasti, luogo:rLuogo, contatti:rContatti}, per:per};
}
/* le voci aperte di tutte le sezioni (la colonna «Da chiudere» di oggi, o la vista filtrata da «N da chiarire») */
/* quali righe di Orari, Logistica, Pasti e Info sono aperte, doppioni compresi: senza disegno, la usano la pagina e il conto del connettore */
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
function giornataVociAperte(G, m, senza, proposte, cambiata, sezioni){
    var C=giornataChiaviAperte(G, m, senza, proposte), aperte=C.aperte, D=C.D, numeri=C.numeri;
    var righePiano=pianoRighe(sezioni||[]);
    return aperte.map(function(x){
      var et=x.titolo, testo=x.sotto, composta=!!(D.testi[x.sez+":"+x.n] || numeri[x.sez+":"+x.n]);   /* dice più della sua riga: nel filtro si mostra lei, non la riga */
      if(x.sez==="convocazioni"){
        /* con una nota che smentisce: l'ora a sinistra e le due ore a confronto; altrimenti l'argomento a sinistra e la domanda accanto */
        var r=G.righe.filter(function(y){ return y.k==="conv" && y.n===x.n; })[0], p=proposte[x.n];
        if(p){ et=p.ora; testo=p.nuova ? uiT("scheda.giornata.oppure",{cosa:x.titolo, a:p.ora, b:p.nuova}) : x.titolo; }
        else testo=(r&&r.sotto) ? giornataDomanda(r.sotto) : ((r&&r.ora) || uiT("scheda.piano.daChiarireTag"));
      } else if(x.sez==="info"){
        et=x.sotto?x.titolo:"Info"; testo=giornataDomanda(x.sotto||x.titolo);
      } else {
        var v=(x.sez==="pasti"?m.pasti:m.luogo.concat(m.contatti)).filter(function(y){ return y.n===x.n; })[0];
        /* un contatto: il numero resta nel tasto «Chiama», anche qui */
        var t=v ? (v.tel ? String(v.testo).replace(/\+?\d[\d ().\/-]{5,}\d/, "").replace(/[\s,;:·-]+$/,"").trim() : v.testo) : x.titolo;
        et=(v&&v.etichetta) || (x.sez==="pasti" ? uiT("scheda.piano.pasti") : uiT("scheda.piano.luogo")); testo=giornataDomanda(t);
      }
      if(G.piuGiorni && x.sez==="convocazioni"){ var g=G.righe.filter(function(y){ return y.k==="conv" && y.n===x.n; })[0]; if(g&&g.giorno) et=g.giorno+" · "+et; }
      if(D.testi[x.sez+":"+x.n]) testo=D.testi[x.sez+":"+x.n];
      /* Orari ancora aperti, Pasti dice già chi se ne occupa: si legge qui accanto, per chiudere la riga */
      if(x.sez==="convocazioni"){
        var detto=righePiano.filter(function(y){ return y.sez==="convocazioni" && y.n===x.n; })[0];
        var suPasti=detto && pianoPastoDetto(detto, righePiano) && righePiano.filter(function(y){ return pianoStessoPasto(detto, y); })[0];
        if(suPasti) composta=true;
        if(suPasti) testo+=" · "+uiT("scheda.giornata.inPasti",{cosa:suPasti.riga.slice(suPasti.riga.indexOf(":")+1).trim()});
      }
      var d=numeri[x.sez+":"+x.n];
      if(d){
        et=d.nome; var vuoto=uiT("scheda.piano.daChiarireTag"), resto=testo.split(" · ").filter(function(x){ return x!==d.domanda; }).join(" · "), altro=(testo===vuoto || testo===x.titolo || /^\d\d:\d\d$/.test(testo)) ? "" : resto;
        testo=[d.domanda, altro].filter(Boolean).join(" · ");
      }
      return {sez:x.sez, n:x.n, gemello:D.gemelli[x.sez+":"+x.n], tieni:C.tieni(x), composta:composta, html:giornataVoce({n:x.n}, x.sez, "chiudere", '<span class="pg-et">'+schedaEsc(et)+'</span><span class="pp-c"><span class="pg-val">'+schedaEsc(testo||"—")+'</span></span>', cambiata(x.sez, x.n))};
    });
}
function giornataChips(m){
  return m.resto.length ? '<div class="pp-chips">'+m.resto.map(function(x){
    return '<button type="button" class="pp-chip'+(x.daChiarire?" dc":"")+'" data-sc="pp-tutte" data-s="'+x.sez+'"><b>'+schedaEsc(typeof uiNome==="function" ? uiNome(SCHEDA_NOMI[x.sez]||x.sez) : (SCHEDA_NOMI[x.sez]||x.sez))+'</b> '+x.quante+'</button>';
  }).join("")+'</div>' : "";
}

/* ── SUL COMPUTER (tavola «Computer», 28/12): lo stesso modello in tre colonne. Niente «Prossima»: quanto manca sta nel sottotitolo, «adesso» resta nella lista. ── */
/* la nota dice che l'orario della riga non vale più. `nuova` si propone SOLO se la nota la lega a quella vecchia («alle X, non più Y», «non più Y ma alle X»):
   un'altra ora qualunque nella nota (la cena, la fine di una fascia) non si propone. La chiave distingue la riga: due righe alla stessa ora restano due avvisi. */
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
/* l'ora nuova nella cella com'era scritta: il giorno davanti resta; su una fascia o un «circa» non si scrive */
function giornataOraNuova(cella, ora){
  if(!ora || !giornataQuarto(cella, 0)) return "";
  return String(cella).replace(/([01]?\d|2[0-3])[:.]([0-5]\d)\s*$/, ora).trim();
}
/* «Lascia»: l'avviso si chiude su questo computer (la scheda non ha un campo per ricordarlo: non si scrive niente nel testo) */
function giornataLasciateChiave(id){ return "stageplot_v1_nota_lasciata_"+id; }   /* comincia con «stageplot_v1_»: all'uscita dall'account si cancella */
function giornataLasciate(id){
  try{ var v=JSON.parse(localStorage.getItem(giornataLasciateChiave(id))||"[]"); return Array.isArray(v)?v:[]; }catch(e){ return []; }
}
function giornataLascia(chiave){
  var s=SC; if(!s) return;
  var v=giornataLasciate(s.id); if(v.indexOf(chiave)<0) v.push(chiave);
  try{ localStorage.setItem(giornataLasciateChiave(s.id), JSON.stringify(v.slice(-30))); }catch(e){}
  s.lasciate=v; schedaDisegna();
}
/* «Usa 14:00»: la stessa strada del foglio di riga (apre, cambia l'ora, salva), quindi con «Annulla» */
function giornataUsa(n, ora){
  var s=SC; if(!s||s.salvando||schedaSola()||s.offline||s.ed) return;
  var i=schedaRigaVista("convocazioni", n); if(i<0){ schedaDisegna(); return; }
  schedaVoceApri("giornata", "convocazioni", i);
  var e=s.ed; if(!e) return;
  var nuova=e.tipo==="tab" ? giornataOraNuova(e.campi.ora, ora) : ""; if(!nuova) return;   /* non si può scrivere da sé: resta il foglio aperto */
  schedaVoceCampo("ora", nuova); schedaVoceSalva();
}
function giornataNotaQuando(n, oggi){
  var ieri=""; try{ ieri=new Date(Date.parse(oggi+"T12:00:00Z")-86400000).toISOString().slice(0,10); }catch(e){}
  var g=function(iso){ return iso.slice(8,10)+"/"+iso.slice(5,7); };
  return n.data===g(oggi) ? uiT("scheda.giornata.notaOggi") : (ieri && n.data===g(ieri)) ? uiT("scheda.giornata.notaIeri") : uiT("scheda.giornata.notaDel",{data:n.data});
}
function giornataTestaComputer(s, d){
  var C=window.__cloud, luogo=""; try{ if(C.currentId()===s.id && state.luogo) luogo=String(state.luogo); }catch(e){}
  var G=d.G, parti=[];
  if(G.iso){ try{ var g=new Date(G.iso+"T12:00:00").toLocaleDateString(document.documentElement.lang||"it",{weekday:"long",day:"2-digit",month:"2-digit",year:"numeric"}).replace(",",""); parti.push(g.charAt(0).toUpperCase()+g.slice(1)); }catch(e){} }
  var v=G.m.luogo.concat(G.infoVoci||[]).filter(function(x){ return /^(luogo|venue)$/i.test(x.etichetta); })[0];
  var l=(v&&v.testo)||luogo; if(l) parti.push(String(l));
  if(G.giorni!==null && G.giorni>=0) parti.push(G.giorni===0?uiT("scheda.piano.oggi"):G.giorni===1?uiT("scheda.piano.domani"):uiT("scheda.piano.traGiorni",{n:G.giorni}));
  return '<div class="sc-t"><b id="scTit" tabindex="-1">'+schedaEsc(s.titolo||uiT("scheda.titolo"))+'</b><span class="sc-sub">'+schedaEsc(parti.join(" · ")||uiT("scheda.titolo"))+'</span></div>';
}
/* le righe della Giornata al computer: con le note che smentiscono un'ora («Usa 14:00» / «Lascia»). `senza` e `proposte` servono al conto delle voci aperte */
function giornataRigheComputer(s, G, sola, opz, cambiata){
  var ferma=sola||s.offline;
    var lasciate=giornataLasciate(s.id).concat(s.lasciate||[]), senza={}, proposte={}, proprie=null;
    /* lo stato che la riga ha di suo, senza la nota: serve solo per le note lasciate */
    var statoSuo=function(n){
      if(!proprie){ proprie={}; var z=(s.sezioni||[]).filter(function(x){ return x.sezione==="convocazioni"; })[0]; pianoGiornata(z?String(z.testo||""):"", {prudente:true}).forEach(function(r){ proprie[r.n]=r.stato; }); }
      return proprie[n];
    };
    /* «Usa» solo dove l'ora si può davvero scrivere: una cella di tabella con un'ora netta */
    var conv=(s.sezioni||[]).filter(function(x){ return x.sezione==="convocazioni"; })[0], tConv=conv?String(conv.testo||""):"";
    var scrivibile=function(n, ora){ var i=pianoRigaIdx(tConv, n); if(i<0) return false; var c=pianoCampi("convocazioni", tConv.split("\n")[i], pianoColonne(tConv)); return c.tipo==="tab" && !!giornataOraNuova(c.campi.ora, ora); };
    var giorno=null;
    var adesso=function(i){ return i===G.adesso ? '<div class="pp-adesso"><span>'+schedaEsc(opz.ora)+' · '+schedaEsc(uiT("scheda.piano.adesso"))+'</span></div>' : ""; };
    var per={}, html=G.righe.map(function(r, i){
      var testa="", x=giornataSmentita(r), sotto="", classe=cambiata(r.sez, r.n);
      if(G.piuGiorni && r.giorno!==giorno){ giorno=r.giorno; if(r.giorno) testa='<div class="pg-d">'+schedaEsc(r.iso?giornataGiornoNome(r.iso):r.giorno)+'</div>'; }
      if(x && lasciate.indexOf(x.chiave)>=0){
        var suo=statoSuo(r.n)==="da_chiarire"; if(!suo) senza[r.n]=1;
        r=Object.assign({}, r, {nota:null, tag:suo});
      } else if(x){
        proposte[r.n]={ora:r.ora, nuova:x.nuova};
        sotto='<div class="pg-nota"><span>'+schedaEsc(giornataNotaQuando(r.nota, opz.oggi))+': «'+schedaEsc(r.nota.testo)+'»</span>'+
          (ferma?"":'<span class="pg-tasti">'+(x.nuova&&scrivibile(r.n, x.nuova)?'<button type="button" class="sc-b sc-pri" data-sc="pg-usa" data-n="'+r.n+'" data-v="'+x.nuova+'">'+schedaEsc(uiT("scheda.giornata.usa",{ora:x.nuova}))+'</button>':'')+
          '<button type="button" class="sc-b sc-ghost" data-sc="pg-lascia" data-v="'+schedaEsc(x.chiave)+'">'+schedaEsc(uiT("scheda.giornata.lascia"))+'</button></span>')+'</div>';
        r=Object.assign({}, r, {nota:null, tag:false}); classe+=" smentita";
      }
      if(r.tag) r=Object.assign({}, r, {sotto:giornataDomanda(r.sotto)});
      var riga=giornataChiedi(opz, r.sez, r.n, giornataRiga(r, classe))+sotto;
      if(r.k==="conv") per[r.n]={html:riga, giorno:r.giorno, iso:r.iso};
      return testa+adesso(i)+riga;
    }).join("")+adesso(G.righe.length);
  return {html:html, per:per, senza:senza, proposte:proposte};
}
function giornataRigheTelefono(G, opz, cambiata){
  var giorno=null, adesso=function(i){ return i===G.adesso ? '<div class="pp-adesso"><span>'+schedaEsc(opz.ora)+' · '+schedaEsc(uiT("scheda.piano.adesso"))+'</span></div>' : ""; };
  var per={}, html=G.righe.map(function(r, i){
    var testa="";
    if(G.piuGiorni && r.giorno!==giorno){ giorno=r.giorno; if(r.giorno) testa='<div class="pg-d">'+schedaEsc(r.iso?giornataGiornoNome(r.iso):r.giorno)+'</div>'; }
    var riga=giornataChiedi(opz, r.sez, r.n, giornataRiga(r, cambiata(r.sez, r.n)));
    if(r.k==="conv") per[r.n]={html:riga, giorno:r.giorno, iso:r.iso};
    return testa+adesso(i)+riga;
  }).join("")+adesso(G.righe.length);
  return {senza:{}, proposte:{}, per:per, html:html};
}
function giornataComputerHtml(s, sola, opz){
  if(produzioneUnicaAttiva()) return tendePaginaHtml(s, sola, opz, true);
  var G=opz.G || giornataModello(s.sezioni, {adesso:{giorno:opz.oggi, ora:opz.ora}, evDate:opz.evDate}), m=G.m;
  var ed=s.ed, apri=!!ed && (!sola || s.offline), c=s.cambio, ferma=sola||s.offline;
  var cambiata=function(sez, n){ return (c && c.sez===sez && c.n===n ? " cambiata" : "")+(apri && ed.voce && ed.sez===sez && ed.n===n ? " scelta" : ""); };
  var tutte='<button type="button" class="pp-lnk-b" data-sc="pp-tutte">'+schedaEsc(uiT("scheda.piano.tutte"))+'</button>';
  /* il riquadro dei mixerini ha 8-16 tasti per riga: sta a tutta larghezza sotto le colonne; il solo pulsante «Mixerini» resta in colonna */
  var mx=opz.mixerini||"", mxLargo=mx.indexOf("mx-card")>=0;
  var uno="", due="", tre=(opz.materiali||"")+(opz.fogli||"")+(mxLargo?"":mx);
  if(m.vuoto){
    uno='<div class="pg-bl"><p class="sc-vuota pp-inv">'+schedaEsc(uiT("scheda.piano.vuoto"))+(sola?"":' <button type="button" class="sc-b sc-pri" data-sc="mod" data-s="convocazioni">'+schedaEsc(uiT("scheda.piano.apriOrari"))+'</button>')+'</p></div>';
    due=(opz.chiedi?pianoListaHtml([], opz.chiedi.q, opz.chiedi.dom, opz.chiedi.o):"")+(opz.invii||"");
  } else {
    var R=giornataRigheComputer(s, G, sola, opz, cambiata), senza=R.senza, proposte=R.proposte, righe=R.html;
    uno=giornataBlocco(uiT("scheda.piano.giornata"), righe);
    var voci=giornataVociAperte(G, m, senza, proposte, cambiata, s.sezioni);
    var k=opz.chiedi;
    var lista=k ? pianoListaHtml(voci, k.q, k.dom, k.o) : giornataBlocco(uiT("scheda.piano.daChiudere"), voci.map(function(v){ return v.html; }).join(""), voci.length);
    var E=giornataElenchi(m, cambiata, true, opz);
    due=lista+(opz.invii||"")+E.pasti;
    tre=E.luogo+E.contatti+tre;
  }
  var colonne=[uno, due, tre].map(function(x){ return '<div class="pg-col">'+x+'</div>'; }).join("");
  return '<div class="pg pg-pc"><div class="pg-cols">'+colonne+'</div>'+(mxLargo?mx:"")+'<div class="pp-piede">'+giornataChips(m)+tutte+(opz.piede||"")+'</div></div>'+
    (apri?giornataFoglio(ed, s.salvando, s.chiedi==="scarta-voce", G.piuGiorni):"");
}

/* il corpo (opz.invii: il blocco «chi ha quale versione», quando ci sarà): Prossima, la giornata con i pasti dentro, poi Pasti, Luogo, Contatti; sotto, ciò che il piano aveva già (materiali, fogli, sezioni) */
function giornataHtml(s, sola, opz){
  if(produzioneUnicaAttiva()) return tendePaginaHtml(s, sola, opz, false);
  var G=opz.G || giornataModello(s.sezioni, {adesso:{giorno:opz.oggi, ora:opz.ora}, evDate:opz.evDate}), m=G.m, h="";
  var ed=s.ed, apri=!!ed && (!sola || s.offline), c=s.cambio;   /* s.cambio: l'ultima correzione, finché si può annullare */
  var cambiata=function(sez, n){ return c && c.sez===sez && c.n===n ? " cambiata" : ""; };
  var tutte='<button type="button" class="pp-lnk-b" data-sc="pp-tutte">'+schedaEsc(uiT("scheda.piano.tutte"))+'</button>';
  if(m.vuoto){
    h='<p class="sc-vuota pp-inv">'+schedaEsc(uiT("scheda.piano.vuoto"))+(sola?"":' <button type="button" class="sc-b sc-pri" data-sc="mod" data-s="convocazioni">'+schedaEsc(uiT("scheda.piano.apriOrari"))+'</button>')+'</p>';
    return '<div class="pg">'+(opz.domande||"")+h+(opz.invii||"")+(opz.mixerini||"")+(opz.materiali||"")+(opz.fogli||"")+tutte+(opz.piede||"")+'</div>'+(apri?giornataFoglio(ed, s.salvando, s.chiedi==="scarta-voce", G.piuGiorni):"");
  }
  if(G.prossima){
    var p=G.righe[G.prossima.i];
    h+='<div class="pg-pros"><span class="pg-pl">'+schedaEsc(uiT("scheda.giornata.prossima"))+(p.tag?' · '+schedaEsc(uiT("scheda.piano.daChiarireTag")):'')+'</span><b>'+schedaEsc(p.ora+" "+p.cosa)+'</b><span class="pg-tra">'+schedaEsc(giornataTra(G.prossima))+'</span></div>';
  }
  h+=opz.domande||"";
  h+='<div class="pg-giornata">'+giornataRigheTelefono(G, opz, cambiata).html+'</div>'+(opz.invii||"")+(opz.mixerini||"");
  var E=giornataElenchi(m, cambiata, false, opz);
  h+=E.pasti+E.luogo+E.contatti;
  /* le voci aperte di Info non compaiono altrove */
  h+=giornataBlocco(uiT("scheda.piano.daChiudere"), m.chiudere.filter(function(x){ return x.sez==="info"; }).map(function(x){
    return giornataVoce({n:x.n, stato:"da_chiarire"}, "info", "chiudere", '<span class="pp-c"><span class="pg-t">'+schedaEsc(x.titolo)+'</span>'+(x.sotto?'<span class="pg-s">'+schedaEsc(x.sotto)+'</span>':'')+'</span>');
  }).join(""));
  var chips=giornataChips(m);
  return '<div class="pg">'+h+(opz.materiali||"")+(opz.fogli||"")+chips+tutte+(opz.piede||"")+'</div>'+(apri?giornataFoglio(ed, s.salvando, s.chiedi==="scarta-voce", G.piuGiorni):"");
}

/* ── dentro il pannello (usano SC): la testata, il corpo, «Annulla» dopo una correzione. */
function giornataAttiva(s){ return giornataNuovaAttiva() && (!schedaPieno() || giornataComputerAttiva()) && s.vista==="lista" && !s.tutte && !s.foglio && !(s.carico && !s.sezioni.length); }
function giornataDati(s){
  var info=(s.sezioni||[]).filter(function(z){ return z.sezione==="info"; })[0], testo=info?String(info.testo||""):"";
  var adesso=pianoOraLuogo(new Date(), pianoFuso(testo)), evDate=(typeof state!=="undefined"&&state)?state.evDate:"";
  var G=giornataModello(s.sezioni, {adesso:adesso, evDate:evDate});
  G.infoVoci=pianoVoci(testo);
  return {G:G, oggi:adesso.giorno, ora:adesso.ora, evDate:evDate};
}
function giornataTesta(s, d){
  var C=window.__cloud, luogo=""; try{ if(C.currentId()===s.id && state.luogo) luogo=String(state.luogo); }catch(e){}
  return '<span class="sc-logo" aria-hidden="true"></span><div class="sc-t"><b id="scTit" tabindex="-1">'+schedaEsc(s.titolo||uiT("scheda.titolo"))+'</b><span class="sc-sub">'+schedaEsc(giornataSotto(d.G, luogo)||uiT("scheda.titolo"))+'</span></div>'+
    '<button type="button" class="sc-x" id="scX" data-sc="chiudi" aria-label="'+schedaEsc(uiT("scheda.chiudi"))+'"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>';
}
/* «Orchestra 16:00 → 16:15  Annulla»: la sezione com'era prima, finché nessun altro l'ha cambiata */
function giornataDopoSalva(s, e, testo, davanti){
  var frase=(e.tipo==="tab"||e.tipo==="pasto") ? giornataCambio(e.campi0, e.campi) : "";
  if(e.orario) frase=giornataCambio({ora:e.campi0.ora}, {ora:oraRigaValore(e.campi.ora), cosa:e.campi.etichetta||e.campi.resto});
  s.cambio={sez:e.sez, n:e.n, prima:davanti===undefined?e.base:davanti, dopo:testo, frase:frase||uiT("scheda.salvata"), msg:""};
}
function giornataAnnulla(){
  var s=SC, c=s&&s.cambio; if(!c||s.salvando||schedaSola()) return;
  if(c.doppio){ orariAnnullaDoppio(c); return; }
  if(c.campi){ orariTornaRevisione(c, function(){ s.cambio=null; }, function(){ c.msg=uiT("scheda.piano.cambiata"); schedaLeggi(function(){ if(SC===s) schedaPiede(); }); }); return; }
  if(schedaTestoSez(c.sez)!==c.dopo){ c.msg=uiT("scheda.piano.cambiata"); schedaPiede(); return; }
  schedaScrivi(c.sez, c.prima, function(no){ if(no){ c.msg=no; return; } s.cambio=null; });
}
function giornataQuartoAperto(delta){
  var e=SC&&SC.ed; if(!e||SC.salvando) return;
  if(e.stima && giornataSenzaOra(e.campi.ora)){   /* riga senza ora: il primo tocco parte dalla stima (±15), o dall'inizio del concerto, o dalle 12:00 */
    giornataScegliOra(e, e.stima.ora ? giornataQuarto(e.stima.ora, delta) : e.stima.parte);
    e.msg=pianoStatoCampi(e, e.campi)!=="chiaro" ? uiT("scheda.piano.resta") : ""; schedaDisegna(); return;
  }
  var nuova=giornataQuartoDi(e.campi, delta); if(!nuova) return;
  schedaVoceCampo("ora", nuova); schedaDisegna();
}
