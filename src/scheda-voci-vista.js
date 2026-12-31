/* VOCI A DUE COLONNE, il disegno e i comandi (31/12/2026). Le regole stanno in scheda-voci.js. Il modello è `s.voci`; il testo da salvare resta `s.bozza`.
   Mentre si scrive non si ridisegna niente: si tocca solo la riga in cui si è (un ridisegno porterebbe via il fuoco a Tab). */
function vociNomeRiga(r, i){ return pianoUnaRiga(r.campi.etichetta)||uiT("voci.riga",{n:i}); }
function vociPropostaHtml(p, i){
  if(!p) return "";
  return '<div class="vc-prop" role="group" data-v="'+schedaEsc(p.etichetta+"|"+p.testo)+'"><span>'+schedaEsc(uiT("voci.proposta",{voce:p.etichetta}))+'</span>'+
    '<button type="button" class="sc-b" data-sc="vc-no" data-i="'+i+'">'+schedaEsc(uiT("voci.no"))+'</button>'+
    '<button type="button" class="sc-b sc-pri" data-sc="vc-si" data-i="'+i+'">'+schedaEsc(uiT("voci.si"))+'</button></div>';
}
function vociHtml(s){
  var m=s.voci, fermo=s.salvando?" readonly":"", n=0, proposte=0, h="";
  m.righe.forEach(function(r, i){
    if(r.k==="fissa"){
      var t=r.raw.trim(); if(!t) return;
      var tit=/^#{1,6}\s+/.test(t);
      h+='<div class="vc-fissa'+(tit?" vc-tit":"")+'" title="'+schedaEsc(uiT("voci.fissa"))+'">'+schedaEsc(t.replace(/^#{1,6}\s+/,"").replace(/\*\*/g,""))+'</div>'; return;
    }
    n++;
    var p=vociProposta(m, i), nome=vociNomeRiga(r, n); if(p) proposte++;
    h+='<div class="vc-r'+(/^\s{2,}|^\t/.test(r.raw)?" vc-rientro":"")+'" data-i="'+i+'">'+
      '<input type="text" class="vc-in vc-v" data-i="'+i+'" data-k="etichetta" value="'+schedaEsc(r.campi.etichetta)+'" placeholder="'+schedaEsc(uiT("voci.phVoce"))+'" aria-label="'+schedaEsc(uiT("voci.ariaVoce",{n:n}))+'" autocomplete="off" enterkeyhint="next"'+fermo+'>'+
      '<textarea class="vc-in vc-t" data-i="'+i+'" data-k="testo" rows="1" placeholder="'+schedaEsc(vociSuggerimento(m.sez, r.campi.etichetta))+'" aria-label="'+schedaEsc(uiT("voci.ariaTesto",{voce:nome}))+'" autocomplete="off" enterkeyhint="next"'+fermo+'>'+schedaEsc(r.campi.testo)+'</textarea>'+
      '<button type="button" class="vc-x" data-sc="vc-togli" data-i="'+i+'" aria-label="'+schedaEsc(uiT("voci.togli",{voce:nome}))+'" title="'+schedaEsc(uiT("voci.togli",{voce:nome}))+'"'+(s.salvando?" disabled":"")+'>×</button>'+
      vociPropostaHtml(p, i)+'</div>';
  });
  var chip=function(v, t){ return '<button type="button" class="vc-add" data-sc="vc-add" data-v="'+schedaEsc(v)+'"'+(s.salvando?" disabled":"")+'>'+schedaEsc(t)+'</button>'; };
  var tutte=proposte>1 ? '<div class="vc-prop vc-tutte" role="group"><span>'+schedaEsc(uiT("voci.proposte",{n:proposte}))+'</span><button type="button" class="sc-b sc-pri" data-sc="vc-tutte">'+schedaEsc(uiT("voci.siTutte"))+'</button></div>' : "";
  return '<div class="vc">'+tutte+'<div class="vc-testa" aria-hidden="true"><span>'+schedaEsc(uiT("voci.col.voce"))+'</span><span>'+schedaEsc(uiT("voci.col.testo"))+'</span></div>'+h+
    '<div class="vc-chi"><span class="vc-em">'+schedaEsc(uiT("voci.aggiungi"))+'</span>'+vociMancanti(m).map(function(v){ return chip(v.nome, v.nome); }).join("")+chip("", uiT("voci.altra"))+'</div></div>';
}
/* la scheda «Voci» si apre solo se il testo si divide in sicurezza; il modello si rifà solo se il testo è cambiato altrove (le righe ancora vuote restano) */
function vociPrepara(s){
  if(!s.voci || s.voci.sez!==s.sel || vociTesto(s.voci)!==s.bozza) s.voci=vociModello(s.sel, s.bozza);
  if(s.voci.perche){ s.tab="testo"; return false; }
  if(!s.voci.righe.some(function(r){ return r.k==="riga"; })) vociAggiungi(s.voci, "");
  return true;
}
function vociPercheTesto(p){ return p==="tabella" ? uiT("voci.tabella") : uiT("voci.soloTesto"); }
/* le caselle del testo crescono con ciò che contengono */
function vociAlta(t){ if(!t || !t.style) return; t.style.height="auto"; if(t.scrollHeight) t.style.height=t.scrollHeight+"px"; }
function vociDopoDisegno(ov){ if(SC && SC.vista==="modifica" && SC.tab==="voci") Array.prototype.forEach.call(ov.querySelectorAll(".vc-t"), vociAlta); }
function vociConta(ov){ var c=ov.querySelector(".sc-cnt"); if(c) c.textContent=SC.bozza.length+" / "+SCHEDA_MAX; }
/* un annuncio per chi usa il lettore di schermo: la zona sta nel guscio, il ridisegno non la tocca */
function vociDici(testo){ var z=document.getElementById("vcDici"); if(z){ z.textContent=""; z.textContent=testo; } }
function vociFuoco(ov, i, k){ var el=ov.querySelector('.vc-in[data-i="'+i+'"][data-k="'+k+'"]'); if(el) try{ el.focus({preventScroll:false}); var l=el.value.length; el.setSelectionRange(l,l); }catch(e){} }
function vociCambia(ov){ SC.bozza=vociTesto(SC.voci); schedaDisegna(); }
function vociClic(a, b){
  if(a.indexOf("vc-")!==0) return false;
  var ov=document.getElementById("schedaOv"), s=SC; if(!s || !s.voci || s.salvando) return true;
  var i=parseInt(b.getAttribute("data-i"),10), poi=null;
  if(a==="vc-add"){ var v=b.getAttribute("data-v"), j=vociAggiungi(s.voci, v); poi=[j, v?"testo":"etichetta"]; }
  else if(a==="vc-togli"){ vociTogli(s.voci, i); vociDici(uiT("voci.tolta")); }
  else if(a==="vc-si"){ vociAccetta(s.voci, i); poi=[i, "testo"]; }
  else if(a==="vc-no"){ vociRifiuta(s.voci, i); poi=[i, "testo"]; }
  else if(a==="vc-tutte") s.voci.righe.forEach(function(r, k){ vociAccetta(s.voci, k); });
  vociCambia(ov);
  if(a==="vc-add") vociFuoco(ov, poi[0], poi[1]);
  else { var f=poi ? ov.querySelector('.vc-x[data-i="'+poi[0]+'"]') : ov.querySelector(".vc-add"); if(f) try{ f.focus(); }catch(e){} }   /* mai una casella: sul telefono aprirebbe la tastiera */
  return true;
}
function vociScrive(el){
  var ov=document.getElementById("schedaOv"), s=SC, i=parseInt(el.getAttribute("data-i"),10), k=el.getAttribute("data-k");
  if(!s || !s.voci || !s.voci.righe[i]) return;
  if(/[\r\n]/.test(el.value)) el.value=el.value.replace(/[\r\n]+/g," ");   /* una voce è una riga: l'a capo di certe tastiere non entra */
  vociImposta(s.voci, i, k, el.value); s.bozza=vociTesto(s.voci); vociConta(ov);
  if(k==="testo") vociAlta(el);
  else { var t=ov.querySelector('.vc-t[data-i="'+i+'"]'); if(t) t.placeholder=vociSuggerimento(s.voci.sez, el.value); }
}
/* lasciando la casella: la proposta della riga compare o se ne va, senza ridisegnare. Col dito giù si aspetta (premutaAspetta): le righe non
   devono spostarsi sotto il tocco, e una proposta uguale non si rifà, o il «Sì» premuto sparirebbe prima del clic. */
function vociLasciata(el){
  var s=SC, i=parseInt(el.getAttribute("data-i"),10), riga=el.parentNode; if(!s || !s.voci || !riga || !riga.querySelector) return;
  if(premutaAspetta(document.getElementById("schedaOv"), "voci"+i, function(){ vociLasciata(el); })) return;
  /* la casella mostra ciò che si salva: «13:30» nella Voce diventa «13.30» sotto gli occhi */
  if(el.getAttribute("data-k")==="etichetta" && /[:|]/.test(el.value) && pianoUnaRiga((s.voci.righe[i]||{campi:{}}).campi.testo) && vociSpeciale(el.value,"")===null) el.value=vociEtichetta(el.value);
  var vecchia=riga.querySelector(".vc-prop"), p=vociProposta(s.voci, i);
  if(vecchia && p && vecchia.getAttribute("data-v")===p.etichetta+"|"+p.testo) return;
  if(vecchia) vecchia.parentNode.removeChild(vecchia);
  if(p) riga.insertAdjacentHTML("beforeend", vociPropostaHtml(p, i));
}
function vociIncolladati(e){
  var el=e.target, s=SC; if(!el || !el.classList || !el.classList.contains("vc-in") || !s || !s.voci || s.salvando) return;
  var dati=e.clipboardData && e.clipboardData.getData("text/plain"); if(!dati) return;
  var i=parseInt(el.getAttribute("data-i"),10), prima=el.value.slice(0, el.selectionStart), dopo=el.value.slice(el.selectionEnd);
  var quante=s.voci.righe.length, j=vociIncolla(s.voci, i, el.getAttribute("data-k"), prima, dati, dopo);
  if(j===null) return;   /* una riga sola: fa la casella */
  e.preventDefault();
  var ov=document.getElementById("schedaOv"), n=dati.split(/\r\n?|\n/).filter(function(x){ return x.trim(); }).length;
  s.bozza=vociTesto(s.voci);
  var no=vociModello(s.sel, s.bozza).perche;
  if(no){ s.tab="testo"; s.voci=null; }
  schedaDisegna();
  if(!no) vociFuoco(ov, j, "testo");
  vociDici(no ? vociPercheTesto(no) : uiT("voci.incollate",{n:n}));
}
/* Invio passa alla casella dopo (con Maiuscole a quella prima); Indietro in una riga tutta vuota la toglie. Il Tab è quello di sempre. */
function vociTasto(e){
  var el=e.target, s=SC; if(!el || !el.classList || !el.classList.contains("vc-in") || !s || !s.voci || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return false;
  var ov=document.getElementById("schedaOv"), i=parseInt(el.getAttribute("data-i"),10), r=s.voci.righe[i]; if(!r) return false;
  if(e.key==="Backspace" && !r.campi.etichetta && !r.campi.testo && !s.salvando){
    e.preventDefault(); if(e.repeat) return true;   /* tenuto premuto: si ferma sulla riga vuota, non mangia quelle vicine */
    var tutte=Array.prototype.slice.call(ov.querySelectorAll(".vc-t")), k=tutte.map(function(t){ return +t.getAttribute("data-i"); }).indexOf(i);
    vociTogli(s.voci, i); vociCambia(ov); vociDici(uiT("voci.tolta"));
    var prec=ov.querySelectorAll(".vc-t")[Math.max(0,k-1)]; if(prec) vociFuoco(ov, prec.getAttribute("data-i"), "testo");
    return true;
  }
  if(e.key!=="Enter") return false;
  e.preventDefault();
  var caselle=Array.prototype.slice.call(ov.querySelectorAll(".vc-in")), q=caselle.indexOf(el)+(e.shiftKey?-1:1);
  if(caselle[q]) caselle[q].focus();
  else if(q>0){
    if(pianoUnaRiga(r.campi.testo) && !s.salvando){ var j=vociAggiungi(s.voci, ""); vociCambia(ov); vociFuoco(ov, j, "etichetta"); }
    else { var f=ov.querySelector(".vc-add"); if(f) f.focus(); }
  }
  return true;
}
