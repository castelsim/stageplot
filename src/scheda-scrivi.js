/* PIANO DI PRODUZIONE, lotto 2 (25/12/2026): si scrive dentro il piano. Riga in fondo al pannello, voce corretta dove sta, «Annulla» dopo l'eliminazione.
   Si usano `scheda_aggiorna` e la versione letta, come l'editor delle sezioni: se la scheda è cambiata NON si sovrascrive, si rilegge e ciò che hai scritto resta.
   Le riscritture di una riga stanno in scheda-piano.js; qui lo stato del pannello (SC.riga, SC.ed, SC.elim) e il piede con la riga per scrivere. */
function schedaBozzaChiave(id){ return "stageplot_v1_pianoriga_"+id; }   /* prefisso stageplot_v1_: si cancella all'uscita dall'account */
function schedaBozzaSalva(s){
  try{
    var u=window.__cloud&&window.__cloud.user&&window.__cloud.user(); if(!u||u.id!==s.uid) return;   /* usciti dall'account: niente torna nel browser */
    if(s.riga.testo) localStorage.setItem(schedaBozzaChiave(s.id), JSON.stringify({uid:s.uid, testo:s.riga.testo, dest:s.riga.dest, tentato:s.riga.tentato, tentatoDi:s.riga.tentatoDi}));
    else localStorage.removeItem(schedaBozzaChiave(s.id));
  }catch(e){}
}
function schedaBozzaCarica(s){
  var b=null; try{ b=JSON.parse(localStorage.getItem(schedaBozzaChiave(s.id))||"null"); }catch(e){}
  var mia=b && b.uid===s.uid && typeof b.testo==="string";
  s.riga={testo:mia?b.testo:"", dest:mia?String(b.dest||""):"", tentato:mia?String(b.tentato||""):"", tentatoDi:mia?String(b.tentatoDi||""):"", msg:""};
  s.ed=null; s.elim=null; s.pendente=null;
}
function schedaAdesso(){ var d=new Date(); return pianoDue(d.getHours())+":"+pianoDue(d.getMinutes()); }
/* la riga per scrivere c'è nel piano, anche fuori rete (il testo non si perde); a progetto bloccato segue la regola del pannello */
function schedaRigaVisibile(){
  var s=SC;
  return !!(s && s.vista==="lista" && !s.tutte && !s.foglio && s.sezioni.length && !schedaSolaLettura(window.__projLocked===true, true));
}
/* «più giorni» come lo intende la Giornata (scheda-giornata.js): anche una riga senza data accanto a una datata */
function schedaPiuGiorni(){ var g=pianoGiornata(schedaTestoSez("convocazioni"), {prudente:true}); return g.some(function(r){ return r.giorno!==g[0].giorno; }); }
/* «19 cena» riempie la voce pronta che aspetta l'ora (prontaRiempi), prima di decidere dove va una riga nuova. Vale se non si è scelta un'altra destinazione */
function schedaRiempi(){
  var s=SC; if(!s || (s.riga.dest && s.riga.dest!=="convocazioni")) return null;
  var info=schedaTestoSez("info"), ev=(typeof state!=="undefined"&&state)?state.evDate:"";
  return prontaRiempi(schedaTestoSez("convocazioni"), s.riga.testo, {info:info, evDate:ev});
}
function schedaRigaDove(){ var s=SC; if(!s) return ""; var m=pianoSmista(s.riga.testo, schedaPiuGiorni()); return m ? (s.riga.dest||(schedaRiempi()?"convocazioni":m.sez)) : ""; }
function schedaDoveNome(sez){
  return sez==="convocazioni"?uiT("scheda.piano.dest.convocazioni"):sez==="pasti"?uiT("scheda.piano.dest.pasti"):sez==="logistica"?uiT("scheda.piano.dest.logistica"):uiT("scheda.piano.dest.note");
}
/* il perché di un «no» di pianoControlla / pianoRigaSostituisci */
function schedaNo(x){
  return x==="piena"?uiT("scheda.piano.no.piena"):x==="righe"?uiT("scheda.piano.no.righe"):x==="libera"?uiT("scheda.piano.no.libera"):
    x==="nascosti"?uiT("scheda.piano.no.nascosti"):x==="vuota"?uiT("scheda.piano.no.vuota"):uiT("scheda.piano.no.sparita");
}
function schedaRigaErrore(){
  var s=SC, sez=schedaRigaDove(); if(!sez || schedaRiempi()) return "";
  var r=pianoRigaNuova(sez, schedaTestoSez(sez), pianoScritta(s.riga.testo, sez));
  return r.errore ? schedaNo(r.errore) : "";
}
function schedaRigaInput(t){
  var s=SC; if(!s) return;
  s.riga.testo=String(t); s.riga.msg=""; s.riga.quale=null;
  if(!s.riga.testo.trim()) s.riga.dest="";
  schedaBozzaSalva(s); schedaPiede();
}
function schedaRigaDest(sez){ var s=SC; if(!s) return; s.riga.dest=sez; s.riga.msg=""; schedaBozzaSalva(s); schedaPiede(); }
/* Una scrittura, una volta: `fatto("")` se è salvata, `fatto(perché)` se non lo è. */
function schedaScrivi(sez, testo, fatto){
  var s=SC, davanti=schedaTestoSez(sez); s.salvando=true; schedaDisegna();
  schedaRpc("scheda_aggiorna", {p_id:s.id, p_sezione:sez, p_testo:testo, p_versione:schedaVersioneSez(sez)}, function(d, err){
    s.salvando=false; if(SC!==s) return;
    if(err){ fatto(err==="rete"?uiT("scheda.serveRete"):schedaErroreTesto(err)); schedaDisegna(); return; }
    var e=schedaEsito(d);
    if(e.tipo==="ok"){
      s.sezioni.forEach(function(z){ if(z.sezione===sez){ z.testo=testo; z.versione=e.versione||z.versione; } });
      s.rev=Math.max(s.rev|0, e.revisione|0);
      schedaCopiaSalva(s);   /* se la rilettura fallisce si ripiega sulla copia: deve avere il testo nuovo */
      fatto("", davanti); schedaLeggi(); return;
    }
    if(e.tipo==="conflitto"){
      /* si rilegge tutto; se la scheda ha già quello che stavo mandando (risposta persa) è salvata */
      schedaLeggi(function(){ if(SC!==s) return; fatto(schedaTestoSez(sez)===testo ? "" : uiT("scheda.piano.cambiata")); schedaDisegna(); });
      return;
    }
    fatto(e.tipo==="forma" ? (e.elenco.join(" · ")||uiT("scheda.nonValida"))
      : e.tipo==="nontrovato" ? uiT("scheda.nonTrovata")
      : e.tipo==="spazio" ? uiT(e.spazio==="scaletta"?"scheda.specchioScaletta":"scheda.specchioOrganico")
      : uiT("scheda.nonSalvata"));
    schedaDisegna();
  });
}
function schedaAvviso(testo){ try{ window.__toast&&window.__toast(testo); }catch(e){} }
function schedaRigaSalva(){
  var s=SC; if(!s||s.salvando||!schedaRigaVisibile()) return;
  var sez=schedaRigaDove(); if(!sez) return;
  if(s.offline){ s.riga.msg=uiT("scheda.serveRete"); schedaPiede(); return; }
  var svuota=function(){ s.riga={testo:"", dest:"", tentato:"", tentatoDi:"", msg:""}; schedaBozzaSalva(s); s.elim=null; s.cambio=null; schedaAvviso(uiT("scheda.piano.aggiunto",{dove:schedaDoveNome(sez)})); };
  /* la risposta di prima si era persa ma la riga era arrivata: non si aggiunge due volte */
  if(s.riga.tentato && s.riga.tentatoDi===s.riga.testo && schedaTestoSez(sez)===s.riga.tentato){ svuota(); schedaDisegna(); return; }
  var f=schedaRiempi();
  if(f){
    if(f.tipo==="presente"){ s.riga.msg=uiT("scheda.pronta.presente",{cosa:f.cosa}); schedaPiede(); return; }
    if(f.tipo==="ambiguo"){ s.riga.quale=f.candidati; s.riga.msg=uiT("scheda.pronta.quale"); schedaPiede(); return; }
    schedaRiempiScrivi(f, svuota); return;
  }
  var r=pianoRigaNuova(sez, schedaTestoSez(sez), pianoScritta(s.riga.testo, sez));
  if(r.errore){ schedaPiede(); return; }
  s.riga.tentato=r.testo; s.riga.tentatoDi=s.riga.testo; s.riga.msg=""; schedaBozzaSalva(s);
  schedaScrivi(sez, r.testo, function(no){ if(no){ s.riga.msg=no; return; } svuota(); });
}
/* la riga riempita: il piede ha «Annulla», come dopo ogni correzione */
function schedaRiempiScrivi(f, svuota){
  var s=SC, cosa=(pianoCampi("convocazioni", f.riga, pianoColonne(f.testo)).campi.cosa)||"";
  schedaScrivi("convocazioni", f.testo, function(no, davanti){
    if(no){ s.riga.msg=no; return; }
    s.riga={testo:"", dest:"", tentato:"", tentatoDi:"", msg:""}; schedaBozzaSalva(s); s.elim=null;
    s.cambio={sez:"convocazioni", n:-1, prima:davanti, dopo:f.testo, frase:uiT("scheda.pronta.riempita",{cosa:cosa}), msg:""};
  });
}
/* la scelta fra due voci («19 cena»: dell'orchestra o dei tecnici) */
function schedaRigaScegli(idx){
  var s=SC; if(!s||s.salvando||s.offline||!schedaRigaVisibile()) return;
  var f=prontaRiempiRiga(schedaTestoSez("convocazioni"), idx, s.riga.testo, {info:schedaTestoSez("info"), evDate:(typeof state!=="undefined"&&state)?state.evDate:""});
  if(!f){ s.riga.quale=null; s.riga.msg=uiT("scheda.piano.cambiata"); schedaPiede(); return; }
  schedaRiempiScrivi(f);
}
function schedaVoceSporca(){
  var e=SC&&SC.ed; if(!e) return false;
  return Object.keys(e.campi).some(function(k){ return e.campi[k]!==e.campi0[k]; });
}
function schedaVoceApri(blocco, sez, n){
  var s=SC; if(!s||schedaSola()||s.salvando) return;
  if(s.sezioni.some(function(z){ return z.sezione===sez && z.spazio; })) return;
  if(schedaVoceSporca()){ s.pendente=[blocco, sez, n]; s.chiedi="scarta-voce"; schedaDisegna(); return; }
  var testo=schedaTestoSez(sez), idx=pianoRigaIdx(testo, n); if(idx<0) return;
  var riga=testo.split("\n")[idx], c=pianoCampi(sez, riga, sez==="convocazioni"?pianoColonne(testo):null);
  s.ed={blocco:blocco, sez:sez, n:n, idx:idx, riga:riga, base:testo, tipo:c.tipo, col:c.col, campi0:c.campi, campi:Object.assign({}, c.campi), msg:""};
  orariApri(s, s.ed);
  s.ed.gemello=orariGemello(s, s.ed); s.ed.senzaNome=sez==="pasti" ? pastoSenzaNome(s.sezioni, n) : "";   /* lo stesso pasto in due posti, o un pasto senza nome */
  if(giornataAttiva(s)){ s.ed.stima=giornataStimaPer(s, s.ed); if(!s.ed.voce || s.ed.tipo!=="pasto") oraRigaApri(s.ed); }
  schedaDisegna();
}
/* Dopo una rilettura la riga del modulo aperto può essersi spostata: il modulo la segue. Se la sezione è cambiata e la riga non è unica
   (prima o adesso), o non c'è più, non si sceglie: la voce è persa, si vede perché e non si scrive. */
function schedaVoceRitrova(){
  var e=SC&&SC.ed; if(!e||e.persa) return;
  var testo=schedaTestoSez(e.sez); if(testo===e.base) return;
  var righe=testo.split("\n"), i=righe.indexOf(e.riga);
  var gemelle=e.base.split("\n").filter(function(r){ return r===e.riga; }).length>1;
  /* senza «Etichetta:» la riga vale per la voce che ha sopra: deve essere ancora quella */
  var prima=e.base.split("\n"), sopra=function(l,k){ for(k--;k>=0;k--) if(l[k].trim()) return l[k]; return null; };
  var spostata=e.tipo==="etic" && !e.campi0.etichetta && i>=0 && sopra(righe,i)!==sopra(prima, prima.indexOf(e.riga));
  /* finita sotto un altro giorno (o titolo): non è più la voce che si era aperta */
  var altrove=false;
  if(i>=0 && (e.sez==="convocazioni"||e.sez==="pasti")){ var qui=pianoDiCheGiorno(e.sez, testo)[i], era=pianoDiCheGiorno(e.sez, e.base)[prima.indexOf(e.riga)]; altrove=qui.tutto!==era.tutto || !!(qui.forse && era.forse && qui.forse!==era.forse); }
  if(gemelle || i<0 || spostata || altrove || righe.indexOf(e.riga,i+1)>=0){ e.persa=true; e.n=-1; e.msg=schedaNo("sparita"); return; }
  e.base=testo; e.idx=i; e.n=righe.slice(0,i).filter(function(r){ return r.trim(); }).length;
  if(e.stima) e.stima=giornataStimaPer(SC, e);
}
function schedaVoceChiudi(){ var s=SC; if(!s) return; s.ed=null; s.chiedi=null; schedaDisegna(); }
function schedaVoceCampo(k, v){ var e=SC&&SC.ed; if(!e) return; e.campi[k]=String(v).replace(/[\r\n]+/g," "); e.msg="";
  if(e.orario && (k==="ora"||k==="fine"||k==="resto")) oraRigaScrivi(e);
  if(k==="cosa" && typeof document!=="undefined" && document.querySelector) giornataTitoloAlto(document.querySelector("#schedaOv textarea.pg-tit"));
  if(k==="ora") giornataQuartoStato(); else if(k==="giorno") giornataQuartoStato(); }
function schedaVoceStato(v){
  var e=SC&&SC.ed; if(!e||SC.salvando) return;
  e.msg=""; var noOra=oraRigaNo(e); if(noOra){ e.msg=noOra; schedaDisegna(); return; }   /* con un'ora a metà il testo non è ancora quello del foglio */
  if(e.stima){
    var scritta=giornataOraScritta(e.campi.ora);
    if(scritta && !e.scelta) giornataScegliOra(e, scritta);
    /* senza un'ora l'interruttore non si spegne: si salverebbe di nuovo «da chiarire», e intanto si perderebbero i segni */
    else if(v==="chiaro" && giornataSenzaOra(e.campi.ora) && new RegExp(PIANO_RE_TAG.source,"i").test(e.campi0.ora)){ e.msg=uiT("scheda.stima.primaOra"); schedaDisegna(); return; }
  }
  if(v==="da_chiarire" && giornataTornaStima(e) && pianoStatoCampi(e, e.campi)==="da_chiarire"){ schedaDisegna(); return; }
  if(e.tipo==="pasto"){ orariStato(e, v); return; }
  if(v==="chiaro"){
    var era=e.campi; e.campi=pianoChiarisci(e.campi);
    /* ciò che toglie l'interruttore torna con la stima, come il resto */
    if(e.scelta) Object.keys(era).forEach(function(k){ if(era[k]===e.scelta.dopo[k]) e.scelta.dopo[k]=e.campi[k]; });
    if(pianoStatoCampi(e, e.campi)!=="chiaro") e.msg=uiT("scheda.piano.resta");
  } else if(pianoStatoCampi(e, e.campi)==="chiaro") e.campi=pianoSegna(e, e.campi, uiT("scheda.piano.marca"));
  oraRigaRileggi(e);
  schedaDisegna();
}
/* la sezione senza (o con) quella riga, pronta da salvare; altrimenti il perché sulla voce aperta */
function schedaVoceTesto(nuova){
  var s=SC, e=s.ed; schedaVoceRitrova();
  var r=e.persa ? null : nuova===null ? pianoRigaElimina(e.sez, schedaTestoSez(e.sez), e.idx, e.riga) : pianoRigaSostituisci(schedaTestoSez(e.sez), e.idx, e.riga, nuova);
  var no=!r ? "sparita" : pianoControlla(e.sez, r.testo);
  if(s.offline) e.msg=uiT("scheda.serveRete");
  else if(no) e.msg=schedaNo(no);
  else return r;
  schedaDisegna(); return null;
}
function schedaVoceSalva(){
  var s=SC, e=s&&s.ed; if(!e||s.salvando||(schedaSola()&&!s.offline)) return;
  var noOra=oraRigaNo(e); if(noOra){ e.msg=noOra; schedaDisegna(); return; }
  if(e.stima){
    var scritta=giornataOraScritta(e.campi.ora);
    if(!e.campi.ora.trim()) e.campi.ora=e.campi0.ora;   /* cancellata l'ora appena scritta: la cella torna com'era */
    else if(scritta) giornataScegliOra(e, scritta);   /* scritta a mano: stessa pulizia del tocco, stesso giorno */
    else if(giornataGiorno(e.campi0.ora) && !giornataGiorno(e.campi.ora)) e.campi.ora=giornataGiorno(e.campi0.ora)+" "+e.campi.ora;   /* «17:00-18:00», «circa le 17»: il giorno non si perde */
  }
  /* «Salva» senza aver toccato la stima: l'ora non si scrive, e lo si dice */
  var avvisa=function(){ if(e.stima && e.stima.ora && giornataSenzaOra(e.campi.ora)) schedaAvviso(uiT("scheda.stima.nonConfermata")); };
  if(e.voce && !e.persa){ orariSalva(e, avvisa); return; }
  if(e.persa && schedaVoceSporca()){ e.msg=schedaNo("sparita"); schedaDisegna(); return; }   /* il foglio non si chiude su ciò che non è salvato */
  var nuova=pianoRigaModifica(e.riga, {tipo:e.tipo, col:e.col, campi:e.campi0}, e.campi);
  if(nuova===e.riga){ schedaVoceChiudi(); avvisa(); return; }
  if(/^[\s|*•:-]*$/.test(nuova)){ e.msg=schedaNo("vuota"); schedaDisegna(); return; }
  var r=schedaVoceTesto(nuova); if(!r) return;
  e.msg="";
  schedaScrivi(e.sez, r.testo, function(no, davanti){ if(no){ e.msg=e.persa?schedaNo("sparita"):no; return; } s.ed=null; s.elim=null; avvisa(); if(giornataAttiva(s)) giornataDopoSalva(s, e, r.testo, davanti); else schedaAvviso(uiT("scheda.salvata")); });
}
function schedaVoceElimina(){
  var s=SC, e=s&&s.ed; if(!e||s.salvando||(schedaSola()&&!s.offline)) return;
  if(e.voce && !e.persa){ orariElimina(e); return; }
  var prima=schedaTestoSez(e.sez).split("\n"), r=schedaVoceTesto(null); if(!r) return;
  /* le vicine sono le righe non vuote più vicine */
  var vicina=function(da, passo){ for(var i=da;i>=0 && i<prima.length;i+=passo) if(prima[i].trim()) return prima[i]; return null; };
  var x={sez:e.sez, era:prima.join("\n"), idx:e.idx, riga:e.riga, passata:r.passata||null, msg:"",
    anc:{prima:vicina(e.idx-1,-1), dopo:r.passata?r.passata.dopo:vicina(e.idx+1,1), senza:r.testo}};
  e.msg="";
  schedaScrivi(e.sez, r.testo, function(no){ if(no){ e.msg=e.persa?schedaNo("sparita"):no; return; } s.ed=null; s.elim=x; s.cambio=null; });
}
/* «Annulla» dopo «Elimina»: la riga torna dov'era, dentro il testo di ADESSO */
function schedaVoceRipristina(){
  var s=SC, x=s&&s.elim; if(!x||s.salvando||schedaSola()) return;
  /* un pasto a campi torna coi suoi campi; se intanto i Pasti sono cambiati si rimette la riga come sempre */
  if(x.campi){ orariTornaRevisione(x, function(){ s.elim=null; }, function(){ x.campi=null; schedaLeggi(function(){ if(SC===s) schedaVoceRipristina(); }); }); return; }
  /* c'è già: la risposta di prima si era persa, o l'ha rimessa un altro. Non si raddoppia. Si contano le righe uguali dello STESSO giorno: la cena di sabato non è quella di venerdì.
     Se il giorno non è certo non si dà per tornata: si passa ai controlli qui sotto, che la lasciano da copiare */
  var aGiorni=x.sez==="convocazioni"||x.sez==="pasti", dove=aGiorni && x.era!==undefined ? pianoDiCheGiorno(x.sez, x.era)[x.idx] : null;
  var quante=function(t){ var g=dove ? pianoDiCheGiorno(x.sez, t) : null; return t.split("\n").filter(function(r, k){ return r===x.riga && (!g || (g[k].tutto===dove.tutto && (t===x.era || !(g[k].dubbio||dove.dubbio)))); }).length; };
  if(x.era!==undefined && quante(schedaTestoSez(x.sez))>=quante(x.era)){ s.elim=null; schedaAvviso(uiT("scheda.piano.giaCe")); schedaDisegna(); return; }
  var testo=pianoRigaInserisci(schedaTestoSez(x.sez), x.idx, x.riga, x.anc, x.passata), no=pianoControlla(x.sez, testo);
  var adesso=schedaTestoSez(x.sez), netto=function(t){ return String(t).replace(/^\s*\n/,"").replace(/\s+$/,""); };
  if(x.anc.senza!==null && netto(adesso)===netto(x.anc.senza)) testo=x.era;   /* nessuno ha toccato niente: torna il testo di prima, uguale */
  /* le vicine sono cambiate e il giorno non è certo: non si scrive, la riga resta qui da copiare */
  else if(!pianoPostoCerto(x.sez, x.era, x.idx, adesso, testo, x.anc)){ x.copia=true; x.msg=uiT("scheda.piano.nonCerto"); schedaLeggi(); return; }
  if(no){ x.msg=schedaNo(no); schedaPiede(); return; }
  schedaScrivi(x.sez, testo, function(err){ if(err){ x.msg=err; return; } s.elim=null; });
}
function schedaVoceCopiaTesto(x){ var c=x.sez==="convocazioni" ? schedaCelle(x.riga) : null; return c ? c.map(function(t){ return String(t).trim(); }).filter(Boolean).join(" · ") : pianoPezzi(x.riga).corpo; }
function schedaVoceCopia(){
  var s=SC, x=s&&s.elim; if(!x||!x.copia) return;
  var si=function(){ if(SC!==s||s.elim!==x) return; s.elim=null; schedaPiede(); schedaAvviso(uiT("scheda.piano.copiata")); }, no=function(){ if(SC!==s||s.elim!==x) return; x.msg=uiT("scheda.dom.copiaNo"); schedaPiede(); };
  try{ if(navigator.clipboard&&navigator.clipboard.writeText) navigator.clipboard.writeText(schedaVoceCopiaTesto(x)).then(si, no); else no(); }catch(e){ no(); }
}
/* il piede si crea una volta e si aggiorna a pezzi: la casella non perde il cursore mentre scrivi */
function schedaPiede(){
  var ov=document.getElementById("schedaOv"), f=ov&&ov.querySelector(".sc-foot"), s=SC; if(!f||!s) return;
  var vede=schedaRigaVisibile(); f.hidden=!vede; if(!vede) return;
  var inp=f.querySelector(".pp-riga"), dove=schedaRigaDove(), errore=schedaRigaErrore(), x=s.elim, c=giornataAttiva(s)?s.cambio:null;
  if(inp.value!==s.riga.testo) inp.value=s.riga.testo;
  inp.readOnly=!!s.salvando;
  inp.placeholder=uiT("scheda.piano.scrivi"); inp.setAttribute("aria-label", uiT("scheda.piano.scriviNome"));
  var el=f.querySelector(".pp-elim"); el.hidden=!(x||c); el.classList.toggle("pg-cambio", !x&&!!c);
  el.innerHTML=x?'<span>'+schedaEsc(x.msg||uiT("scheda.piano.eliminata"))+(x.copia?'<q>'+schedaEsc(schedaVoceCopiaTesto(x))+'</q>':'')+'</span><button type="button" data-sc="'+(x.copia?'pp-copia':'pp-ripristina')+'">'+schedaEsc(x.copia?uiT("scheda.piano.copia"):uiT("scheda.annulla"))+'</button>':c?'<span>'+schedaEsc(c.msg||c.frase)+'</span><button type="button" data-sc="pg-torna">'+schedaEsc(uiT("scheda.annulla"))+'</button>':"";
  var d=f.querySelector(".pp-dest"); d.hidden=!dove; d.setAttribute("aria-label", uiT("scheda.piano.dove"));
  var ora=dove ? pianoOraRiga(s.riga.testo, dove) : "";
  d.innerHTML=dove?["convocazioni","pasti","logistica","note"].map(function(k){
    return '<button type="button" role="radio" data-sc="pp-dest" data-v="'+k+'" aria-checked="'+(k===dove)+'"'+(k===dove?' class="on"':'')+'>'+schedaEsc(schedaDoveNome(k))+(k===dove&&ora?'<small>'+schedaEsc(ora)+'</small>':'')+'</button>';
  }).join(""):"";
  var msg=f.querySelector(".pp-msg"), testo=errore||s.riga.msg||(s.offline&&dove?uiT("scheda.serveRete"):""), quale=s.riga.quale;
  var html=schedaEsc(testo)+(quale ? '<span class="gp-quale">'+quale.map(function(c){ return '<button type="button" data-sc="gp-scegli" data-v="'+c.idx+'">'+schedaEsc(c.cosa)+'</button>'; }).join("")+'</span>' : "");
  if(msg.getAttribute("data-h")!==html){ msg.setAttribute("data-h", html); msg.innerHTML=html; }
  var b=f.querySelector(".pp-invia"); b.textContent=uiT(s.salvando?"scheda.salvando":"scheda.salva"); b.disabled=!!(s.salvando||s.offline||errore||!dove);
}
var SCHEDA_PIEDE_HTML='<div class="sc-foot" hidden><div class="pp-elim" role="status" hidden></div><div class="pp-dest" role="radiogroup" hidden></div><div class="pp-msg" role="alert"></div><div class="pp-scrivi"><input type="text" class="pp-riga" autocomplete="off" enterkeyhint="done"><button type="button" class="sc-b sc-pri pp-invia" data-sc="pp-invia" disabled></button></div></div>';
/* La tastiera del telefono copre il fondo della finestra: il foglio sale di quanto serve e si accorcia. */
function schedaTastiera(){
  var ov=document.getElementById("schedaOv"), v=window.visualViewport; if(!ov||!v) return;
  var sotto=SC ? Math.max(0, Math.round(window.innerHeight-v.height-v.offsetTop)) : 0, pan=ov.querySelector(".sc-pan");
  ov.style.bottom=sotto?sotto+"px":""; if(pan) pan.style.maxHeight=sotto?Math.round(v.height)+"px":"";
}
/* i comandi del piano dentro il pannello; true = gestito */
function schedaPianoClic(a, b){
  if(a==="pp-invia") schedaRigaSalva();
  else if(a==="pp-dest") schedaRigaDest(b.getAttribute("data-v"));
  else if(a==="pp-salva") schedaVoceSalva();
  else if(a==="pp-annulla") schedaVoceChiudi();
  else if(a==="pp-elimina") schedaVoceElimina();
  else if(a==="pp-copia") schedaVoceCopia();
  else if(a==="pp-stato") schedaVoceStato(b.getAttribute("data-v"));
  else if(a==="pp-ripristina") schedaVoceRipristina();
  else if(a==="pg-torna") giornataAnnulla();
  else if(a==="po-comera") orariComEra();
  else if(a==="po-ora") orariScegliOra(b.getAttribute("data-v"));
  else if(a==="po-nome") orariScegliNome(b.getAttribute("data-v"));
  else if(a==="pg-stima") giornataStimaTocco();
  else if(a==="pg-piuora") giornataAggiungiOra();
  else if(a==="pg-quarto") giornataQuartoAperto(+b.getAttribute("data-v"));
  else if(a==="pg-usa") giornataUsa(+b.getAttribute("data-n"), b.getAttribute("data-v"));
  else if(a==="pg-lascia") giornataLascia(b.getAttribute("data-v"));
  else if(a==="pg-aperte"){ if(!SC.salvando){ SC.soloAperte=!SC.soloAperte; if(SC.dom){ SC.dom.vedi=""; SC.dom.apri=""; }   /* ciò che è stato scritto nella casella resta */
    schedaDisegna(); var cp=document.querySelector("#schedaOv .sc-body"); if(cp) cp.scrollTop=0; var bt=document.querySelector("#schedaOv .pg-contob"); if(bt) bt.focus(); } }
  else if(a==="pg-velo"){ if(!schedaVoceSporca()) schedaVoceChiudi(); }
  else return false;
  return true;
}
function schedaPianoTasto(e){
  var c=e.target&&e.target.classList; if(!c||!SC) return false;
  if(e.key==="Enter" && !e.isComposing && c.contains("pp-dom-in")){ e.preventDefault(); if(SC.dom) schedaDomandaSalva(SC.dom.apri, "ho"); return true; }
  if(e.key==="Enter" && !e.isComposing && c.contains("pp-riga")){ e.preventDefault(); schedaRigaSalva(); return true; }
  if(e.key==="Enter" && !e.isComposing && c.contains("pp-in")){ e.preventDefault(); schedaVoceSalva(); return true; }
  if(e.key==="Escape" && SC.ed){ e.preventDefault(); e.stopPropagation(); if(schedaVoceSporca()){ SC.pendente=null; SC.chiedi="scarta-voce"; schedaDisegna(); } else schedaVoceChiudi(); return true; }
  return false;
}
