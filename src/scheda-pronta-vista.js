/* LA GIORNATA PRONTA, lotto 2 (02/01/2027): la parte che si vede. Le regole (voci, doppioni, posto delle righe, riga veloce) stanno in scheda-pronta.js:
   qui ci sono il pannello «Prepara la giornata», la voce offerta quando entra un attore nuovo e i comandi. Nessuna ora inventata: l'unica è quella
   d'inizio, se la persona la scrive o l'evento l'ha già.
   «Non serve» e «chi c'è» si ricordano nel documento del progetto, fuori dalle scene (DOC_EXTRA.giornataPronta, come l'aggancio): nessuna migrazione,
   non entra nell'Annulla del palco. I nomi degli ospiti non ci finiscono in chiaro (il documento si legge anche dal link): solo un'impronta. */
var PRONTA_CHI=["band","orchestra","coro","ospiti","service"];
function prontaChiNome(k){ return k==="band" ? uiT("scheda.pronta.chi.band") : k==="orchestra" ? uiT("scheda.pronta.chi.orchestra") : k==="coro" ? uiT("scheda.pronta.chi.coro") : k==="ospiti" ? uiT("scheda.pronta.chi.ospiti") : uiT("scheda.pronta.chi.service"); }

/* l'impronta di una chiave di ospite: le altre chiavi sono codici del catalogo e restano come sono */
function prontaImpronta(k){
  var m=/^arrivo_ospite:(.+)$/.exec(k); if(!m) return k;
  var h=5381, i; for(i=0;i<m[1].length;i++) h=((h*33)^m[1].charCodeAt(i))>>>0;
  return "o:"+h.toString(36);
}
/* ciò che il documento ricorda, ripulito: {chi:{}, offerte:[], no} o null */
function prontaRicordoPulito(x){
  if(!x || typeof x!=="object") return null;
  var chi={}, offerte=(Array.isArray(x.offerte)?x.offerte:[]).filter(function(k, i, a){ return typeof k==="string" && /^(o:[0-9a-z]{1,12}|[a-z_]{1,40})$/.test(k) && a.indexOf(k)===i; }).slice(0,80);
  PRONTA_CHI.forEach(function(k){ if(x.chi && x.chi[k]===true) chi[k]=true; });
  var out={};
  if(Object.keys(chi).length) out.chi=chi;
  if(offerte.length) out.offerte=offerte;
  if(x.no===true) out.no=true;
  return Object.keys(out).length ? out : null;
}
function prontaRicordo(){ return (typeof DOC_EXTRA!=="undefined" && DOC_EXTRA && prontaRicordoPulito(DOC_EXTRA.giornataPronta)) || {}; }
function prontaRicorda(cambio){
  var nuovo=prontaRicordoPulito(Object.assign({}, prontaRicordo(), cambio));
  DOC_EXTRA=DOC_EXTRA||{};
  if(nuovo) DOC_EXTRA.giornataPronta=nuovo; else delete DOC_EXTRA.giornataPronta;
  saveSoon();
}

/* si prepara solo il proprio concerto aperto, in rete, con gli orari scrivibili qui */
function prontaPuo(s){
  if(!s || schedaSola() || s.offline) return false;
  var C=window.__cloud; if(!(C && C.currentId && C.currentId()===s.id)) return false;
  return !(s.sezioni||[]).some(function(z){ return z.sezione==="convocazioni" && z.spazio; });
}
function prontaTesti(){ return {convocazioni:schedaTestoSez("convocazioni"), pasti:schedaTestoSez("pasti"), info:schedaTestoSez("info")}; }
function prontaDalPalco(){ return prontaAttori((state&&state.items)||[], schedaTestoSez("organico")); }
/* chi c'è secondo il disegno e l'organico, e secondo l'ultima scelta: {chi, conta, nomi} */
function prontaChiSono(){
  var a=prontaDalPalco(), r=prontaRicordo(), chi={};
  PRONTA_CHI.forEach(function(k){ chi[k]=k==="ospiti" ? a.ospiti.length>0 : !!a.attori[k]; });
  return {palco:chi, scelti:r.chi ? PRONTA_CHI.reduce(function(o,k){ o[k]=!!r.chi[k]; return o; }, {}) : null, conta:a.conta, nomi:a.ospiti};
}
function prontaUnione(a, b){ var o={}; PRONTA_CHI.forEach(function(k){ o[k]=!!((a&&a[k]) || (b&&b[k])); }); return o; }
function prontaOpz(chi, nomi, ora){
  return {inizio:ora===undefined ? ((state&&state.evTime)||"") : ora, attori:{band:!!chi.band, orchestra:!!chi.orchestra, coro:!!chi.coro, service:!!chi.service},
    ospiti:chi.ospiti ? (nomi.length ? nomi : true) : [], luogo:(state&&state.luogo)||"", lang:I18N.lang==="en"?"en":"it",
    evDate:(state&&state.evDate)||"", oggi:schedaOggi(), conferenza:eventoConferenza()};
}
/* le chiavi (in chiaro) di ciò che manca e che è già stato offerto: si tolgono dalle offerte */
function prontaNuove(mancanti, offerte){ return mancanti.filter(function(v){ return (offerte||[]).indexOf(prontaImpronta(v.chiave))<0; }); }

/* il pannello: ciò che la persona ha scelto finora (parte dal palco, o dall'ultima volta) */
function prontaPannello(s){
  if(s.pronta && s.pronta.chi) return s.pronta;
  var c=prontaChiSono(), r=prontaRicordo();
  s.pronta=Object.assign(s.pronta||{}, {chi:Object.assign({}, c.scelti || c.palco), nomi:c.nomi, conta:c.conta, ora:prontaOraNetta(state.evTime), via:{}, si:{}, msg:""});
  var Q=prontaDaAggiungere(prontaTesti(), prontaOpz(s.pronta.chi, c.nomi, s.pronta.ora));
  if(!s.pronta.ora && Q.inizio) s.pronta.ora=Q.inizio;
  /* in un giorno già scritto, ciò che si era tolto non torna spuntato da solo */
  if(!schedaVuota(schedaTestoSez("convocazioni"))) (Q.mancanti||[]).forEach(function(v){ if((r.offerte||[]).indexOf(prontaImpronta(v.chiave))>=0) s.pronta.via[v.chiave]=true; });
  return s.pronta;
}
/* la casella dell'ora: «21» vale le 21:00, il resto come nel foglio di una riga */
function prontaOraCasella(t){ var x=String(t||"").trim(); return giornataOraScritta(/^([01]?\d|2[0-3])$/.test(x) ? x+":00" : x); }
function prontaBtn(a, testo, cls, extra){ return '<button type="button" class="'+cls+'" data-sc="'+a+'"'+(extra||"")+'>'+schedaEsc(testo)+'</button>'; }
/* il pannello del mockup: ora d'inizio, chi c'è, le voci (un tocco le toglie), un tasto solo */
function prontaPannelloHtml(s, vuota){
  var p=prontaPannello(s), ora=prontaOraNetta(prontaOraCasella(p.ora)), fermo=s.salvando ? " disabled" : "";
  var d=prontaDaAggiungere(prontaTesti(), prontaOpz(p.chi, p.nomi, ora)), voci=d.mancanti||[];
  var scelte=voci.filter(function(v){ return !p.via[v.chiave]; });
  var chiHtml=PRONTA_CHI.map(function(k){
    var n=k==="ospiti" ? "" : p.conta[k];
    return '<button type="button" role="checkbox" class="gp-chi" data-sc="gp-chi" data-v="'+k+'" aria-checked="'+(!!p.chi[k])+'"'+fermo+'><i aria-hidden="true"></i><span>'+schedaEsc(prontaChiNome(k))+'</span>'+
      (n ? '<small>'+schedaEsc(uiT("scheda.pronta.sulPalco",{n:n}))+'</small>' : (k==="ospiti" && p.nomi.length ? '<small>'+schedaEsc(p.nomi.join(", "))+'</small>' : ""))+'</button>';
  }).join("");
  var vociHtml=voci.map(function(v){
    var si=!p.via[v.chiave];
    return '<button type="button" class="gp-voce" data-sc="gp-voce" data-v="'+schedaEsc(v.chiave)+'" aria-pressed="'+si+'"'+fermo+'>'+schedaEsc(v.celle.cosa)+'</button>';
  }).join("");
  var no=d.errore ? uiT("scheda.pronta.no") : "";
  var passo=function(delta, testo){ return '<button type="button" data-sc="gp-quarto" data-v="'+delta+'" aria-label="'+schedaEsc(delta<0?uiT("scheda.giornata.meno"):uiT("scheda.giornata.piu"))+'"'+(ora&&!s.salvando?"":" disabled")+'>'+testo+'</button>'; };
  return '<div class="gp-pan"><h4>'+schedaEsc(vuota?uiT("scheda.pronta.titolo"):uiT("scheda.pronta.mancano"))+'</h4><p>'+schedaEsc(uiT("scheda.pronta.intro"))+'</p>'+
    '<label class="gp-l" for="gpOra">'+schedaEsc(uiT("scheda.pronta.inizio"))+'</label>'+
    '<div class="pg-orario">'+passo(-15,"−15")+'<input type="text" id="gpOra" class="gp-ora pg-grande" value="'+schedaEsc(p.ora)+'" placeholder="--:--" inputmode="numeric" autocomplete="off"'+(s.salvando?" readonly":"")+'>'+passo(15,"+15")+'</div>'+
    '<span class="gp-l">'+schedaEsc(uiT("scheda.pronta.chiCe"))+'</span><div class="gp-chi-l">'+chiHtml+'</div>'+
    (voci.length ? '<span class="gp-l">'+schedaEsc(uiT("scheda.pronta.voci"))+'</span><div class="gp-voci">'+vociHtml+'</div>' : "")+
    '<div class="gp-msg" role="alert">'+schedaEsc(p.msg||no||(voci.length?"":uiT("scheda.pronta.nienteDaAggiungere")))+'</div>'+
    prontaBtn("gp-prepara", s.salvando?uiT("scheda.salvando"):vuota?uiT("scheda.pronta.prepara"):uiT("scheda.pronta.aggiungi"), "sc-b sc-pri gp-vai", (s.salvando||!scelte.length)?" disabled":"")+
    /* giornata già scritta: «Non servono» manda via la riga «Mancano N voci»; se non manca niente resta «Chiudi» */
    (vuota ? prontaBtn("gp-no", uiT("scheda.pronta.nonAdesso"), "gp-lnk", fermo) : voci.length ? prontaBtn("gp-nonservono", uiT("scheda.pronta.nonServono"), "gp-lnk", fermo) : prontaBtn("gp-no", uiT("scheda.chiudi"), "gp-lnk", fermo))+'</div>';
}

/* ── che cosa si mostra nella Giornata ──
   {invito: html al posto della giornata vuota | "", sopra, sotto, offerta:{html, dopo} | null} */
function prontaGiornata(s){
  var niente={invito:"", sopra:"", sotto:"", offerta:null};
  if(!prontaPuo(s)) return niente;
  var conv=schedaTestoSez("convocazioni"), vuota=schedaVuota(conv), r=prontaRicordo(), c=prontaChiSono();
  var chi=prontaUnione(c.scelti, c.palco), d=prontaDaAggiungere(prontaTesti(), prontaOpz(chi, c.nomi));
  if(d.errore) return niente;
  var aperta=!!(s.pronta && s.pronta.aperta);
  /* «Cambia» resta anche quando non si è spuntato nessuno: è il modo per riaprire il pannello */
  var nomiChi=PRONTA_CHI.filter(function(k){ return r.chi && r.chi[k]; }).map(function(k){ return k==="ospiti" && c.nomi.length ? c.nomi.join(", ") : prontaChiNome(k); }).join(", ");
  var sopra=r.chi || (r.offerte && !vuota) ? '<div class="gp-chice"><span>'+schedaEsc(nomiChi ? uiT("scheda.pronta.chiCeRiga",{chi:nomiChi}) : uiT("scheda.pronta.chiCeNessuno"))+'</span>'+prontaBtn("gp-apri", uiT("scheda.pronta.cambia"), "gp-lnk")+'</div>' : "";
  if(vuota){
    if(!d.mancanti.length) return niente;
    var presto=!r.offerte && !r.no && !!pianoData(schedaTestoSez("info"), state.evDate);
    if(aperta || (presto && !(s.pronta && s.pronta.chiusa))) return {invito:prontaPannelloHtml(s, true), sopra:"", sotto:"", offerta:null};
    return {invito:'<p class="sc-vuota pp-inv">'+schedaEsc(uiT("scheda.piano.vuoto"))+' '+prontaBtn("gp-apri", uiT("scheda.pronta.prepara"), "sc-b sc-pri")+'</p>', sopra:"", sotto:"", offerta:null};
  }
  if(aperta) return {invito:"", sopra:sopra, sotto:prontaPannelloHtml(s, false), offerta:null};
  if(!d.mancanti.length) return {invito:"", sopra:sopra, sotto:"", offerta:null};
  if(!r.offerte){
    return {invito:"", sopra:sopra, sotto:'<p class="gp-manca"><span>'+schedaEsc(d.mancanti.length===1?uiT("scheda.pronta.mancaUna"):uiT("scheda.pronta.mancaN",{n:d.mancanti.length}))+'</span>'+prontaBtn("gp-apri", uiT("scheda.pronta.prepara"), "gp-lnk")+'</p>', offerta:null};
  }
  var v=prontaNuove(d.mancanti, r.offerte)[0];
  if(!v) return {invito:"", sopra:sopra, sotto:"", offerta:null};
  var ospite=v.cod==="arrivo_ospite";
  var html='<div class="gp-offerta" role="group"><b>'+schedaEsc(ospite?uiT("scheda.pronta.offriOspite"):uiT("scheda.pronta.offri"))+'</b><div class="gp-o-r"><span class="pg-ora'+(/^\d/.test(v.celle.ora)?"":" dub")+'">'+schedaEsc(/^\d/.test(v.celle.ora)?v.celle.ora:uiT("scheda.giornata.oraQ"))+'</span><span class="pp-c"><span class="pg-t">'+schedaEsc(v.celle.cosa)+'</span><span class="pg-s">'+schedaEsc([v.celle.chi, v.celle.dove].filter(Boolean).join(" · "))+'</span>'+
    '<span class="gp-o-az">'+prontaBtn("gp-offri", uiT("scheda.pronta.aggiungiUna"), "sc-b sc-pri", ' data-v="'+schedaEsc(v.chiave)+'"'+(s.salvando?" disabled":""))+
    prontaBtn("gp-rifiuta", uiT("scheda.pronta.nonServe"), "sc-b sc-ghost", ' data-v="'+schedaEsc(v.chiave)+'"'+(s.salvando?" disabled":""))+'</span></span></div></div>';
  return {invito:"", sopra:sopra, sotto:"", offerta:{html:html, dopo:v.dopo}};
}
/* la voce offerta va al suo posto fra le righe disegnate: `dopo` è l'indice di riga del testo, `per` le righe disegnate per numero (righe non vuote) */
function prontaInnesta(html, per, testo, offerta){
  if(!offerta) return html;
  var l=String(testo).split("\n"), n=-1, i, riga=[];
  for(i=0;i<l.length;i++){ if(l[i].trim()) n++; riga.push(l[i].trim() ? n : -1); }
  for(i=offerta.dopo;i>=0;i--){
    var x=riga[i]>=0 && per && per[riga[i]];
    if(x && html.indexOf(x.html)>=0) return html.replace(x.html, function(){ return x.html+offerta.html; });
  }
  return offerta.html+html;
}

/* ── i comandi ── */
/* salva il testo preparato: l'«Annulla» del piede rimette com'era, in un colpo solo */
function prontaSalva(r, frase, poi){
  var s=SC;
  schedaScrivi("convocazioni", r.testo, function(no, davanti){
    if(no){ if(s.pronta) s.pronta.msg=no; schedaAvviso(no); return; }
    s.cambio={sez:"convocazioni", n:-1, prima:davanti, dopo:r.testo, frase:frase, msg:""}; s.elim=null;
    poi();
  });
}
/* tutto ciò che si è visto (anche ciò che si è tolto, e le voci di chi è sul palco ma non è stato spuntato) non si offre più da solo */
function prontaViste(p, ora){
  return prontaVoci(prontaOpz(p.chi, p.nomi, ora)).concat(prontaVoci(prontaOpz(prontaUnione(p.chi, prontaChiSono().palco), p.nomi, ora))).map(function(v){ return prontaImpronta(v.chiave); });
}
/* «Non servono»: nessuna riga cambia; si ricorda chi c'è e che queste voci sono già state offerte. Un attore che entra dopo si offre ancora */
function prontaNonServono(){
  var s=SC; if(!s||s.salvando||!prontaPuo(s)||!s.pronta||!s.pronta.chi) return;
  var p=s.pronta;
  prontaRicorda({chi:Object.assign({}, p.chi), offerte:(prontaRicordo().offerte||[]).concat(prontaViste(p, prontaOraNetta(prontaOraCasella(p.ora)))), no:false});
  s.pronta=null; schedaDisegna();
}
function prontaPreparaTocco(){
  var s=SC; if(!s||s.salvando||!prontaPuo(s)||!s.pronta) return;
  var p=s.pronta, scritta=String(p.ora||"").trim(), ora=scritta ? prontaOraCasella(scritta) : "";
  if(scritta && !ora){ p.msg=uiT("scheda.orari.no.ora"); schedaDisegna(); return; }
  var opz=prontaOpz(p.chi, p.nomi, ora), d=prontaDaAggiungere(prontaTesti(), opz);
  if(d.errore){ p.msg=uiT("scheda.pronta.no"); schedaDisegna(); return; }
  var scelte=d.mancanti.filter(function(v){ return !p.via[v.chiave]; }).map(function(v){ return v.chiave; });
  if(!scelte.length) return;
  var r=prontaPrepara(prontaTesti(), opz, scelte);
  if(r.errore){ p.msg=schedaNo(r.errore); schedaDisegna(); return; }
  var viste=prontaViste(p, ora);
  var chi=Object.assign({}, p.chi);
  prontaSalva(r, r.aggiunte.length===1?uiT("scheda.pronta.fattoUna"):uiT("scheda.pronta.fattoN",{n:r.aggiunte.length}), function(){
    if(ora && ora!==state.evTime){ state.evTime=ora; setEventInputs(); }
    prontaRicorda({chi:chi, offerte:(prontaRicordo().offerte||[]).concat(viste), no:false});
    s.pronta=null;
  });
  schedaDisegna();
}
function prontaOffri(chiave){
  var s=SC; if(!s||s.salvando||!prontaPuo(s)) return;
  var c=prontaChiSono(), r=prontaPrepara(prontaTesti(), prontaOpz(prontaUnione(c.scelti, c.palco), c.nomi), [chiave]);
  if(r.errore || !r.aggiunte.length){ schedaAvviso(r.errore ? schedaNo(r.errore) : uiT("scheda.piano.giaCe")); schedaDisegna(); return; }
  prontaSalva(r, uiT("scheda.pronta.fattoUna"), function(){ prontaRicorda({offerte:(prontaRicordo().offerte||[]).concat(prontaImpronta(chiave))}); });
}
function prontaClic(a, b){
  if(!/^gp-/.test(a)) return false;
  var s=SC; if(!s) return true;
  var v=b.getAttribute("data-v"), p=s.pronta;
  if(a==="gp-apri"){ if(prontaPuo(s)){ s.pronta={aperta:true}; prontaPannello(s); schedaDisegna(); } return true; }
  if(a==="gp-scegli"){ schedaRigaScegli(+v); return true; }
  if(a==="gp-offri"){ prontaOffri(v); return true; }
  if(a==="gp-rifiuta"){ if(prontaPuo(s)){ prontaRicorda({offerte:(prontaRicordo().offerte||[]).concat(prontaImpronta(v))}); schedaDisegna(); } return true; }
  if(a==="gp-nonservono"){ prontaNonServono(); return true; }
  if(a==="gp-no"){
    if(schedaVuota(schedaTestoSez("convocazioni")) && prontaPuo(s)) prontaRicorda({no:true});
    s.pronta={chiusa:true}; schedaDisegna(); return true;
  }
  if(!p || !p.chi) return true;
  p.msg="";
  if(a==="gp-chi") p.chi[v]=!p.chi[v];
  else if(a==="gp-voce") p.via[v]=!p.via[v];
  else if(a==="gp-quarto"){ var o=prontaOraCasella(p.ora); if(o) p.ora=giornataQuarto(o, +v); }
  else if(a==="gp-prepara"){ prontaPreparaTocco(); return true; }
  p.aperta=true; schedaDisegna(); return true;
}
/* la casella dell'ora: mentre si scrive non si ridisegna (il cursore resta), a casella lasciata si rifanno le voci */
function prontaOraScritta(el, finita){
  var s=SC; if(!s||!s.pronta||!el) return;
  s.pronta.ora=String(el.value); s.pronta.aperta=true; s.pronta.msg="";
  if(finita){ var o=prontaOraCasella(s.pronta.ora); if(o) s.pronta.ora=o; setTimeout(function(){ if(SC===s && s.pronta) schedaDisegna(); }, 0); }
}
