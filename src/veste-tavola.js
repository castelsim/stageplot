/* VESTE «TAVOLA» (lotto 3, 25/12/2026): quello che il CSS non può fare. Senza html.veste-tavola qui non succede niente.
   Tutto vale solo a schermo: SVG, PDF e PNG passano dai loro generatori di stringhe e non vedono né rettangoli né tacche. */
function vesteAccesa(){ try{ return document.documentElement.classList.contains("veste-tavola")===true; }catch(e){ return false; } }   /* ===true: un documento finto non la accende */

/* Colonna destra: i margini scritti a mano nel markup (style="…") vincono su qualunque foglio di stile. Con la veste accesa si tolgono da questi
   elementi, e gli spazi li decide veste-tavola.css. `display` non si tocca: accendere e spegnere i comandi resta di renderProps. */
function vesteStiliPannello(){
  if(!vesteAccesa()) return;
  var q="#selProps>*,#selProps .pgrp>*,#pFlags,.pnest,#pCompCtl,#pLookWrap>div,#pLblModeWrap>div,#pLblPosWrap>*,.stpr-f>label,#selProps div:has(>#pStereoMono),"
    +"#groupProps>*,#groupProps .prop-card .btn,#grpLblWrap>*,#grpLookWrap>*,#grpLblPosWrap>*";
  Array.prototype.forEach.call(document.querySelectorAll(q), function(e){
    if(!e.getAttribute("style")) return;
    ["margin","padding","gap"].forEach(function(k){ e.style.removeProperty(k); });
    if(e.matches("#pLblPosWrap>label,#grpLookWrap>.hint")) ["font-size","color","display"].forEach(function(k){ e.style.removeProperty(k); });
  });
}
vesteStiliPannello();

/* SEZIONI APRIBILI (Simone, 27/12/2026: «meno scroll possibile… sezioni che possono aprirsi, lasciare aperte quelle più importanti per un uso base»).
   Solo con la veste accesa e solo al computer: sul telefono ci sono già le linguette. Di serie sono chiuse Nota e Disegno (nei progetti salvati la nota
   c'è su 2 elementi su 100 e si ruota soprattutto dalla maniglia sul palco); lo stato si ricorda per sezione, non per elemento.
   Il titolo resta com'è (le linguette e il cambio di lingua ne leggono il testo): sopra ci sta un pulsante grande quanto la riga. Chiusa, la riga dice cosa
   c'è dentro; il contenuto diventa visibility:hidden, quindi non prende il fuoco e non si legge. */
var VESTE_SEZ_CHIAVE="stageplot.tavola.sezioni", VESTE_SEZ_CHIUSE={nota:1, disegno:1, kit:1};
var vesteSezStato=(function(){ try{ var o=JSON.parse(localStorage.getItem(VESTE_SEZ_CHIAVE)||"{}"); return o && typeof o==="object" ? o : {}; }catch(e){ return {}; } })();
var vesteSezOra={}, vesteSezDi=null;   /* aperte solo per raggiungere un campo: valgono finché resta scelto quell'elemento e non si salvano mai */
function vesteSezAperta(id){ return vesteSezOra[id]===1 ? true : vesteSezStato.hasOwnProperty(id) ? vesteSezStato[id]===1 : !VESTE_SEZ_CHIUSE[id]; }
function vesteSezImposta(id, aperta, ricorda){
  if(!ricorda && aperta) vesteSezOra[id]=1; else { delete vesteSezOra[id]; vesteSezStato[id]=aperta ? 1 : 0; }
  if(ricorda) try{ localStorage.setItem(VESTE_SEZ_CHIAVE, JSON.stringify(vesteSezStato)); }catch(e){}
  vesteSezioni();
}
/* un campo da raggiungere (Invio sul palco, «vai al campo»): la sua sezione si apre, senza cambiare quello che la persona ha scelto di tenere chiuso */
function vesteApriPer(el){
  var g=el && el.closest && el.closest("#selProps .pgrp.chiusa"); if(g) vesteSezImposta(g.getAttribute("data-grp"), true, false);
}
/* quello che si vede da chiusa: le scelte fatte e ogni valore diverso da quello di serie, con le parole già scritte nel pannello */
function vesteSezRiassunto(g){
  if(g.getAttribute("data-grp")==="kit") return vesteKitDice(getSel());
  var id=g.getAttribute("data-grp"), it=getSel(), pezzi=[], q=function(s){ return Array.prototype.slice.call(g.querySelectorAll(s)); };
  var c=function(e){ for(var x=e; x && x!==g; x=x.parentElement) if(x.hidden || getComputedStyle(x).display==="none") return false; return true; };
  var testo=function(e){ return uiTr(String(e ? e.textContent : "").replace(/\s+/g," ").trim()); };   /* uiTr: le voci scritte dal codice sono ancora in italiano quando si legge qui */
  if(id==="nota"){
    q(".btn,.chk").filter(c).forEach(function(e){ if(!e.matches(".chk") || e.querySelector("input:checked")) pezzi.push(testo(e)); });
    pezzi.push((document.getElementById("pNote").value||"").replace(/\s+/g," ").trim());
  } else {
    if(id==="etichetta" && it) pezzi.push(document.getElementById("pLabel").value.trim());
    if(id==="disegno") q("#pDims input").filter(c).length>1 && pezzi.push(q("#pDims input").filter(c).map(function(e){ return e.value; }).join(" × "));
    if(id==="disegno" && it && Math.round(+it.rot||0)%360) pezzi.push(testo(document.getElementById("pRotVal") || g.querySelector("#pRotRow output")));
    q(".chips>button.on,.seg>button.on,.btn.primary,.pstep output,select").filter(c).forEach(function(e){
      if(e.closest("#pLblPosWrap") && !(it && it.lblAbove!=null)) return;   /* sopra/sotto e lato della quota: solo se scelti a mano */
      if(e.closest("#pDimSideWrap") && !(it && it.dimSide)) return;
      if(e.closest("#pAlignWrap")){ if(it && it.align) pezzi.push(testo(document.querySelector("#pAlignWrap label"))+": "+e.getAttribute("aria-label")); return; }   /* tre icone: conta il nome */
      if(e.id==="pPunta") return;   /* a chi puntarlo è una scelta da confermare col pulsante, non uno stato del monitor */
      pezzi.push(testo(e.tagName==="SELECT" ? e.options[e.selectedIndex] : e)); });
    q(".chk").filter(c).forEach(function(e){ var i=e.querySelector("input"); if(i && i.checked) pezzi.push(testo(e)); });
    q(".sldrow input[type=range]").filter(c).forEach(function(e){
      var serie=typeof sliderSerie==="function" ? sliderSerie(e.id, it) : null; if(e.id==="pRot" || serie===null || +e.value===serie) return;
      var r=e.closest(".sldrow"), v=testo(r.querySelector("output")); pezzi.push(testo(r.querySelector("label"))+" "+v);
    });
    /* colori scelti: col nome se è uno di quelli rapidi, altrimenti col codice */
    [["pTxtColor","pTxtSwatches","txtColor"],["pShapeFillFree","pShapeFill","fill"]].forEach(function(k){
      var e=document.getElementById(k[0]), b=document.querySelector("#"+k[1]+" button.on"); if(!e || !g.contains(e) || !c(e) || !it || !it[k[2]]) return;
      pezzi.push((k[0]==="pTxtColor" ? testo(document.querySelector('label[for="pTxtColor"]')) : document.getElementById(k[1]).getAttribute("aria-label"))+": "+(b && b.title ? uiTr(b.title) : e.value)); });
    /* i campi scritti a mano dei gruppi tecnici: frequenza, Watt, universo e indirizzo, carico… */
    if(id!=="disegno" && id!=="etichetta") q("input[type=text],input[type=number]").filter(c).forEach(function(e){
      var v=e.value.trim(), n; if(!v || e.disabled || e.id==="pDxA" || e.id==="pWatt" && !(it && it.watt!=null)) return;
      if(e.id==="pDxU"){ pezzi.unshift(dmxInd(v, document.getElementById("pDxA").value)); return; }
      if(e.id==="pWatt"){ pezzi.push(v+" W"); return; } if(e.id==="pRf"){ pezzi.push(/^[\d.,\s]+$/.test(v) ? v+" MHz" : v); return; } if(e.type==="text"){ pezzi.push(v); return; }
      n=e.id && g.querySelector('label[for="'+e.id+'"]'); pezzi.push((n && n.firstChild ? uiTr(n.firstChild.textContent.trim()) : e.getAttribute("aria-label")||"")+" "+v); });
  }
  return pezzi.filter(function(x,i,a){ return x && a.indexOf(x)===i; }).join(", ");
}
/* un avviso o un conflitto non resta mai dentro una sezione chiusa: si scrive per intero sotto il titolo, nel suo colore */
function vesteSezAvvisi(g){
  var vis=function(e){ for(var x=e; x && x!==g; x=x.parentElement) if(x.hidden || getComputedStyle(x).display==="none") return false; return true; };
  return Array.prototype.filter.call(g.querySelectorAll(".prop-hint,.hint,[style*='--warning']"), function(e){
    var t=e.textContent; if(!t.trim() || !vis(e)) return false;
    return e.avviso===true || /--warning/.test(e.getAttribute("style")||"") || t.indexOf("⚠")>=0;   /* .avviso: lo scrive chi compone la riga (patch e linee DMX) */
  }).map(function(e){ return uiTr(e.textContent.replace(/\s+/g," ").trim()); }).filter(function(x,i,a){ return a.indexOf(x)===i; }).join(" ");
}
/* KIT DELLA BATTERIA, E DAL 28/12 DI PERCUSSIONI E TIMPANI (Simone, 27/12/2026: «metti il Kit chiuso con i pezzi su una colonna»). In Accessori restano Musicista, Sgabello e Leggio; i pezzi
   stanno in una sezione «Kit», chiusa di serie (due batterie salvate su tre hanno il kit di serie), con l'ingombro accanto al titolo e l'elenco sotto.
   I comandi sono gli stessi nodi di buildCompCtl, spostati: cambia dove stanno, non cosa fanno. Sul telefono restano dov'erano. */
/* Dal 28/12 la stessa sezione vale per percussioni e timpani: i pezzi sono tutti i comandi del configuratore tranne musicista, sgabello e leggio. */
var VESTE_KIT_ACCESSORI={mus:1, stool:1, leggio:1};
function vesteKitPezzi(it){ var c=it && COMP[it.type]; return c ? c.controls.filter(function(x){ return !VESTE_KIT_ACCESSORI[x.key]; }) : []; }
function vesteKitDice(it){
  if(!vesteKitPezzi(it).length) return "";
  var p=parts(it), v=[];   /* chiavi scritte per esteso: la build tiene in italiano solo quelle che trova così */
  if(it.type==="percussioni"){
    if(p.congas>0) v.push(p.congas===1 ? uiT("kit.conga1") : uiT("kit.congaN",{n:p.congas}));
    if(p.congaMic===true && p.congas>0) v.push(uiT("kit.congamic"));
    if(p.bongos!==false) v.push(uiT("kit.bongos"));
    if(p.chimes===true) v.push(uiT("kit.chimes"));
    if(p.campanaccio===true) v.push(uiT("kit.campanaccio"));
    if(p.piatto===true) v.push(uiT("kit.piatto"));
    if(p.tavolo===true) v.push(uiT("kit.tavolo"));
    return v.length ? v.join(", ") : uiT("kit.vuotoPerc");
  }
  if(it.type.indexOf("timpani")===0){
    v.push(p.count===1 ? uiT("kit.timpano1") : uiT("kit.timpaniN",{n:p.count}));
    if(p.count>1) v.push(p.layout==="linea" ? uiT("kit.linea") : uiT("kit.arco"));
    v.push(p.orient==="tedesco" ? uiT("kit.scuolaTed") : uiT("kit.scuolaAm"));
    return v.join(", ");
  }
  if(p.toms>0) v.push(p.toms===1 ? uiT("kit.tom1") : uiT("kit.tomN",{n:p.toms}));
  if(p.floor) v.push(p.floor2===true ? uiT("kit.floor2") : uiT("kit.floor"));
  if(p.hihat) v.push(uiT("kit.hihat"));
  if(p.crash>0) v.push(p.crash===1 ? uiT("kit.crash1") : uiT("kit.crashN",{n:p.crash}));
  if(p.ride) v.push(uiT("kit.ride")); if(!v.length) v.push(uiT("kit.vuoto"));
  if(p.kick2===true) v.push(uiT("kit.kick2")); if(p.kickio===true) v.push(uiT("kit.kickio")); if(p.lefty===true) v.push(uiT("kit.lefty"));
  return v.join(", ");
}
function vesteKit(sp, mob){
  var box=document.getElementById("pCompCtl"), acc=sp.querySelector('.pgrp[data-grp="accessori"]'), g=sp.querySelector('.pgrp[data-grp="kit"]'), it=getSel();
  var si=!mob && !!box && !!acc && vesteKitPezzi(it).length>0;
  if(!si){ if(g) g.remove(); return; }
  if(!g){
    g=document.createElement("div"); g.className="pgrp"; g.setAttribute("data-grp","kit");
    var h=document.createElement("div"), m=document.createElement("span"), c=document.createElement("div");
    h.className="pgh"; h.appendChild(document.createTextNode("")); m.className="kit-mis"; h.appendChild(m); c.className="kit-pezzi"; g.appendChild(h); g.appendChild(c); acc.insertAdjacentElement("afterend", g);
  }
  g.querySelector(".pgh").firstChild.textContent=uiT("kit.titolo");
  g.querySelector(".kit-mis").textContent=uTxt(it.w+"×"+it.d+" cm").replace("×"," × ");
  var dim=box.querySelector(".comp-dim"), righe=Array.prototype.filter.call(box.children, function(e){ return e!==dim; }), com=COMP[it.type].controls;
  var nodi=function(c){ return c.type==="choice" ? 2 : 1; };   /* le scelte hanno etichetta e pastiglie */
  if(righe.length!==com.reduce(function(t,c){ return t+nodi(c); },0)) return;   /* pannello non ricostruito: i pezzi sono già al loro posto */
  if(dim) dim.remove();
  var dove=g.querySelector(".kit-pezzi"), i=0; dove.textContent="";
  com.forEach(function(c){ var mie=righe.slice(i, i+=nodi(c)); if(!VESTE_KIT_ACCESSORI[c.key]) mie.forEach(function(e){ dove.appendChild(e); }); });
}
function vesteSezioni(){
  var sp=document.getElementById("selProps"), mob=isMobile(), si=vesteAccesa(); if(!sp || !sp.querySelectorAll) return;
  if(!si){ var k=sp.querySelector('.pgrp[data-grp="kit"]'); if(k) k.remove(); return; }
  if(vesteSezDi!==sel){ vesteSezDi=sel; vesteSezOra={}; }
  vesteKit(sp, mob);
  Array.prototype.forEach.call(sp.querySelectorAll(".pgrp"), function(g){
    var h=g.querySelector(".pgh"), id=g.getAttribute("data-grp"), b=h.querySelector(".pgh-apri"), r=h.querySelector(".pgh-dice"), w=h.querySelector(".pgh-avviso");
    if(!b){
      r=document.createElement("span"); r.className="pgh-dice"; h.appendChild(r);
      w=document.createElement("span"); w.className="pgh-avviso"; h.appendChild(w);
      b=document.createElement("button"); b.type="button"; b.className="pgh-apri"; h.appendChild(b);
      b.addEventListener("click", function(){ vesteSezImposta(id, !vesteSezAperta(id), true); });
    }
    var aperta=mob || vesteSezAperta(id); g.classList.toggle("chiusa", !aperta); b.hidden=mob;
    var dice=aperta ? "" : vesteSezRiassunto(g); r.textContent=id==="kit" ? dice.replace(/-/g,"-\u2060") : dice; r.title=dice;   /* nel Kit l'elenco va a capo: mai dentro «hi-hat» o «left-handed» */
    var avv=aperta ? "" : vesteSezAvvisi(g); w.textContent=avv;
    b.setAttribute("aria-expanded", aperta ? "true" : "false");
    b.setAttribute("aria-label", h.firstChild.textContent+(dice ? ": "+dice : "")+(avv ? ". "+avv : "")); b.title=dice;
  });
  /* livelli: una riga di quattro pulsanti; il nome intero resta nel testo per chi lo ascolta e nel suggerimento */
  [["pFront",uiT("pan.primoPiano"),uiT("pan.tipPrimoPiano")],["pBack",uiT("pan.inFondo"),uiT("pan.tipInFondo")],["pUp",uiT("pan.unLivelloSu"),uiT("pan.tipSale")],["pDown",uiT("pan.unLivelloGiu"),uiT("pan.tipScende")]].forEach(function(x){
    var e=document.getElementById(x[0]), nome=x[1].replace(/^[^\wÀ-ÿ]+/,"").trim(); if(!e) return;
    e.setAttribute("aria-label", nome); e.title=nome+" · "+x[2];   /* sempre dal dizionario: rileggere e.title mescolava le lingue */
  });
}
/* «Dividi in pezzi singoli» riguarda il disegno: sta in fondo a quella sezione; in vista restano Specchia, Duplica, Elimina */
(function(){ var d=document.getElementById("pDivide"), g=document.querySelector && document.querySelector('#selProps .pgrp[data-grp="disegno"]'); if(vesteAccesa() && d && g && !isMobile()) g.appendChild(d); })();
if(vesteAccesa()) vesteSezioni();

/* Icona della data: a tratto come le altre icone della barra, al posto dell'emoji del calendario. */
function vesteIconaData(){
  return '<svg class="veste-data" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="1"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>';
}

/* Quote con le tacche: la linea di misura di una quota del palco, con i tratti a 45° ai due estremi (come nel disegno tecnico).
   x,y = centro della scritta, a = estremo iniziale, b = estremo finale, filo = bordo del blocco, asse "x" (larghezza) o "y" (profondità).
   La scritta interrompe la linea; se non c'è posto per la linea (blocco corto) resta solo la scritta, come oggi. */
function vesteQuotaTacche(asse, a, b, linea, filo, testo){
  var meta=String(testo).length*4.5+6, c=(a+b)/2, t=6;
  if(b-a < 2*meta+2*t+4) return "";
  var verso=linea<filo ? -1 : 1;
  var P=asse==="x" ? function(u,v){ return u+" "+v; } : function(u,v){ return v+" "+u; };
  var d="M"+P(a,linea)+"L"+P(c-meta,linea)+"M"+P(c+meta,linea)+"L"+P(b,linea)
    +"M"+P(a,filo+verso*4)+"L"+P(a,linea+verso*4)+"M"+P(b,filo+verso*4)+"L"+P(b,linea+verso*4)
    +"M"+P(a-t,linea+t)+"L"+P(a+t,linea-t)+"M"+P(b-t,linea+t)+"L"+P(b+t,linea-t);
  return '<path class="dim-tacche" d="'+d+'"/>';
}

/* Elemento scelto. Il contorno della sagoma è largo ~1,1 px invece di 1,75: si sposta la soglia interna e la linea resta sul suo bordo esterno.
   La formula è quella di sagomaFiltri, che la riscrive a ogni zoom: qui cambia solo la misura, mai i valori già scritti nel filtro. */
if(typeof SAG_M!=="undefined" && vesteAccesa()) SAG_M.dentro=0.52;

/* Il contorno (o il riquadro) si interrompe dietro il nome: un ritaglio col buco, nelle coordinate dell'elemento. Dietro il nome resta così
   quello che c'è davvero (foglio, pedana, planimetria, foto), senza un fondo da indovinare.
   Chiamata alla fine di render() e a ogni zoom, quando i nomi sono al loro posto; con `solo`=true da redrawSelHandles, che disegna le
   maniglie di un elemento solo durante trascinamenti e rotazioni. */
function vesteCoperto(a, b){   /* quanta parte del riquadro a sta sotto il riquadro b (0-1) */
  var w=Math.min(a.right,b.right)-Math.max(a.left,b.left), h=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top);
  return w>0 && h>0 && a.width>0 && a.height>0 ? w*h/(a.width*a.height) : 0;
}
var VESTE_TAGLI_MAX=40;   /* oltre (come sag-tanti) il buco costa e non si vede: basta l'alone del nome */
function vesteScelto(solo){
  if(!vesteAccesa()) return;
  var svg=document.getElementById("svg"); if(!svg || !svg.querySelectorAll) return;
  var scelti=svg.querySelectorAll("#layItems .item.selected"), i, j;
  if(solo===true && scelti.length!==1) return;
  var defs=svg.querySelector("#vesteTagli");
  if(!scelti.length || scelti.length>VESTE_TAGLI_MAX){
    if(defs){ defs.parentNode.removeChild(defs); var con=svg.querySelectorAll("[clip-path^='url(#vt-']"); for(i=0;i<con.length;i++) con[i].removeAttribute("clip-path"); }
    return;
  }
  /* prima tutte le misure, poi le scritture: alternandole il browser rifà i conti del disegno a ogni elemento */
  var lavori=[], riquadri=[];
  for(i=0;i<scelti.length;i++){
    var it=scelti[i], id=it.getAttribute("data-id"), segno=it.querySelector(".sag-cont") || it.querySelector(".selbox"); if(!segno) continue;
    var gruppo=typeof itemLblNode==="function" ? itemLblNode(id) : null, nomi=gruppo ? gruppo.querySelectorAll(".lbl") : [], d="", m=null;
    for(j=0;j<nomi.length;j++){
      var b=null, a=null; try{ b=nomi[j].getBBox(); a=nomi[j].getScreenCTM(); }catch(e){}
      if(!b || !b.width || !a) continue;   /* nome nascosto: riquadro vuoto, nessun buco */
      var k=Math.sqrt(Math.abs(a.a*a.d-a.b*a.c)); if(!(k>0)) continue;
      if(!m){ m=segno.getScreenCTM(); if(!m) break; m=m.inverse(); }
      /* il riquadro del testo ha un vuoto sopra e sotto le lettere: il buco segue le lettere, con 4 px di schermo ai lati e 1 sopra e sotto */
      b={x:b.x, y:b.y+b.height*0.14, width:b.width, height:b.height*0.72};
      /* elemento più piccolo del suo nome (una DI sul telefono): il buco si mangerebbe il contorno, resta intero e il nome si legge col suo alone */
      var rs=segno.getBoundingClientRect(), rn=nomi[j].getBoundingClientRect(); riquadri.push(rn);
      if(vesteCoperto(rs, rn)>0.3) continue;
      var t=m.multiply(a), px=4/k, py=1/k;
      var q=[[b.x-px,b.y-py],[b.x+b.width+px,b.y-py],[b.x+b.width+px,b.y+b.height+py],[b.x-px,b.y+b.height+py]];
      d+="M"+q.map(function(p){ return (t.a*p[0]+t.c*p[1]+t.e).toFixed(2)+" "+(t.b*p[0]+t.d*p[1]+t.f).toFixed(2); }).join("L")+"Z";
    }
    lavori.push([segno, d]);
  }
  /* una maniglia che tocca il nome ne coprirebbe le lettere (pedana e tappeto, sul telefono): il nome si ridisegna sopra le maniglie, che restano
     dove sono e si prendono come prima (le aree di presa sono sotto, la copia non riceve i clic) */
  var maniglie=scelti.length===1 ? svg.querySelectorAll("#layHandles .rs-handle") : [], tocca=false, copia=null;
  for(i=0;i<maniglie.length && !tocca;i++){ var rm=maniglie[i].getBoundingClientRect(); for(j=0;j<riquadri.length;j++) if(vesteCoperto(rm, riquadri[j])>0){ tocca=true; break; } }
  if(tocca){ copia=itemLblNode(scelti[0].getAttribute("data-id")).cloneNode(true); copia.removeAttribute("data-for"); copia.setAttribute("class","item-lbls selected veste-nome-sopra"); copia.setAttribute("aria-hidden","true"); }
  var NS="http://www.w3.org/2000/svg", dentro="";
  if(!defs){ defs=document.createElementNS(NS,"defs"); defs.setAttribute("id","vesteTagli"); svg.insertBefore(defs, svg.firstChild); }
  for(i=0;i<lavori.length;i++) if(lavori[i][1]) dentro+='<clipPath id="vt-'+i+'" clipPathUnits="userSpaceOnUse"><path clip-rule="evenodd" d="M-99999-99999H99999V99999H-99999Z'+lavori[i][1]+'"/></clipPath>';
  if(typeof setSvgInner==="function") setSvgInner(defs, dentro); else defs.innerHTML=dentro;
  for(i=0;i<lavori.length;i++){ if(lavori[i][1]) lavori[i][0].setAttribute("clip-path","url(#vt-"+i+")"); else lavori[i][0].removeAttribute("clip-path"); }
  var vecchia=svg.querySelector(".veste-nome-sopra"), lay=document.getElementById("layHandles");
  if(vecchia) vecchia.parentNode.removeChild(vecchia);
  if(copia && lay) lay.appendChild(copia);
}

/* Intestazione a celle (computer e tablet): un filetto e una piccola etichetta sopra ogni gruppo. Le etichette sono appoggiate sopra
   l'intestazione (non avvolgono i comandi), quindi il markup di oggi e le sue regole restano com'erano. */
function vesteCelleElenco(){
  var h=document.querySelector("header"); if(!h) return [];
  return [
    [h.querySelector("#titolo"), uiT("veste.cellaTitolo")],
    [h.querySelector("#evChip"), uiT("veste.cellaData")],
    [h.querySelector("#pdpTabs"), ""],   /* le linguette Palco/Produzione (#538) hanno la loro cella, senza etichetta */
    [h.querySelector("#variantBar"), uiT("veste.cellaVersione")],
    [h.querySelector("#projStatus"), uiT("veste.cellaStato")],
    [h.querySelector("#helpBtn"), ""],   /* filetto fra lo stato e gli attrezzi */
    [h.querySelector(".snapwrap.unitwrap:not(#docLangWrap)"), uiT("veste.cellaMisure")],
    [h.querySelector("#docLangWrap"), uiT("veste.cellaLingua")],
    [h.querySelector(".snapwrap:not(.unitwrap)"), uiT("veste.cellaAggancio")]
  ];
}
/* Dove comincia il contenuto di un comando (icona, o testo dentro il suo margine interno), contato dal suo bordo sinistro.
   Il menu dello stato ridotto a pallino non ha margine: il pallino è il comando stesso. */
/* Un campo col riquadro disegnato (bordo o fondo): la sua cella si misura dal bordo, non dal testo, sennò la riga gli finisce sopra (26/12). */
function vesteRiquadro(el){
  var s=getComputedStyle(el), trasparente=function(c){ return c==="transparent" || /, 0\)$/.test(c); };
  return (parseFloat(s.borderLeftWidth)>0 && !trasparente(s.borderLeftColor)) || !trasparente(s.backgroundColor);
}
function vesteInizio(el){
  if(vesteRiquadro(el)) return 0;
  var tutti=[el].concat(Array.prototype.slice.call(el.querySelectorAll("*"))), da=el.getBoundingClientRect().left;
  var ico=String(el.nodeName).toUpperCase()==="BUTTON" ? el.querySelector("svg") : null;   /* un pulsante con l'icona: conta l'icona */
  if(ico && ico.getBoundingClientRect().width) return ico.getBoundingClientRect().left-da;
  for(var i=0;i<tutti.length;i++){
    var t=tutti[i], nome=String(t.nodeName).toUpperCase(), r=t.getBoundingClientRect();
    if(!r.width) continue;
    if(nome==="BUTTON" && vesteRiquadro(t)) return r.left-da;
    if(nome==="SVG") return r.left-da;
    if(nome==="SELECT" && r.width<=20) return r.left-da;
    if(nome==="INPUT" || nome==="SELECT" || nome==="BUTTON"){
      var s=getComputedStyle(t);
      return r.left-da+(parseFloat(s.paddingLeft)||0)+(parseFloat(s.borderLeftWidth)||0);
    }
  }
  return 0;
}
/* Passo unico delle celle: etichetta e valore partono a VESTE_PASSO px dal filetto; il comando di prima finisce 8 px prima
   (il margine che manca al comando lo aggiunge questa funzione: 8 px di spazio dell'intestazione + margine - rientro = filetto). */
var VESTE_PASSO=12;
/* Lo stato del salvataggio si legge intero o resta la sola icona (frase nel title): mai «Solo su questo dispo…». Gli avvisi (rosso) tengono sempre la frase.
   Si misura, perché lo spazio dipende dal nome e dalle versioni: era tagliata a 1210, 1280, 1366, 1521 e 1700 px (26/12). */
/* avviso rosso che non ci sta intero: la frase corta del telefono («Bloccato — non salvo online») dice di più di mezza frase lunga; se è stretta
   anche per quella resta il fatto, «Bloccato». La frase intera è nel title della pastiglia. */
function vesteAvvisoCorto(){
  var w=document.querySelector("header #docState.warn .dc-t"), c=document.querySelector("#docStateM .dc-t");
  var taglia=function(){ return w.clientWidth>0 && w.scrollWidth>w.clientWidth+1; };
  if(!w) return;
  if(c && taglia() && c.textContent.length<w.textContent.length) w.textContent=c.textContent;
  if(taglia() && w.textContent.indexOf(" — ")>0) w.textContent=w.textContent.split(" — ")[0];
}
function vestePastigliaTagliata(){
  var t=document.querySelector("header #docState:not(.warn) .dc-t");
  return !!t && t.clientWidth>0 && t.scrollWidth>t.clientWidth+1;
}
function vesteCelle(soloIcona){
  if(!vesteAccesa()) return;
  var h=document.querySelector("header"); if(!h) return;
  var stato=h.querySelector("#docState"); if(stato) stato.classList.toggle("dc-icona", soloIcona===true);
  /* sugli schermi stretti lo spazio fra i comandi si dimezza (foglio di stile): il passo lo segue, e le larghezze usano lo spazio vero */
  var spazio=parseFloat(getComputedStyle(h).columnGap)||0, passo=spazio<VESTE_PASSO-4 ? VESTE_PASSO-4 : VESTE_PASSO;
  var celle=vesteCelleElenco(), fatte=h.querySelectorAll(".veste-cella"), i, n=0, vive=[];
  for(i=0;i<celle.length;i++){
    var el=celle[i][0]; if(!el || !el.offsetWidth) continue;
    var dentro=Math.round(vesteInizio(el)), m=Math.max(0, passo-dentro)+"px";
    if(el.style.marginLeft!==m) el.style.marginLeft=m;
    vive.push([el, getComputedStyle(el).visibility==="hidden" || (el.offsetWidth<=16 && String(el.nodeName).toUpperCase()==="SELECT") ? "" : celle[i][1], dentro]);   /* niente dicitura sul pallino dello stato (non ci starebbe) né su un comando nascosto */
  }
  /* prima tutti i margini, poi le misure: ogni margine sposta i comandi che seguono */
  for(i=0;i<vive.length;i++){
    var c=fatte[n];
    if(!c){ c=document.createElement("span"); c.className="veste-cella"; c.setAttribute("aria-hidden","true"); c.appendChild(document.createElement("b")); h.appendChild(c); }
    var el2=vive[i][0], b=c.firstChild;
    c.style.display="";
    if(b.textContent!==vive[i][1]) b.textContent=vive[i][1];
    b.style.left=(passo-1)+"px";   /* 1 px è il filetto */
    /* comando più stretto della sua etichetta (versione sugli schermi piccoli): si allarga la cella, a destra */
    var larga=el2.offsetWidth+spazio+passo-vive[i][2], serve=b.offsetWidth ? b.offsetWidth+passo+(spazio<8?2:6) : 0;
    var md=Math.max(0, serve-larga, vesteRiquadro(el2) ? 8-spazio : 0), mdx=md ? md+"px" : "";   /* dal bordo del riquadro alla riga seguente almeno 8 px */
    if(el2.style.marginRight!==mdx) el2.style.marginRight=mdx;
    var sx=el2.offsetLeft+vive[i][2]-passo, x=sx+"px", w=(el2.offsetLeft+el2.offsetWidth+spazio+md-sx)+"px";
    if(c.style.left!==x) c.style.left=x;
    if(c.style.width!==w) c.style.width=w;
    n++;
  }
  var tutte=h.querySelectorAll(".veste-cella");
  for(i=n;i<tutte.length;i++) tutte[i].style.display="none";
  if(typeof adattaCondividi==="function") adattaCondividi();   /* «Condividi» scritto per esteso si decide con i margini delle celle già in conto */
  vesteAvvisoCorto();
  if(soloIcona!==true && vestePastigliaTagliata()) vesteCelle(true);
}
/* Icona della scheda del browser: quella piccola del logo nuovo, solo a veste accesa (spegnendo si ricarica la pagina e tornano le due di sempre). */
function vesteFavicon(){
  if(!vesteAccesa()) return;
  var vecchie=document.querySelectorAll('link[rel="icon"]'), i;
  for(i=0;i<vecchie.length;i++) vecchie[i].parentNode.removeChild(vecchie[i]);
  var l=document.createElement("link"); l.rel="icon"; l.type="image/svg+xml"; l.href="/marchio/icona_piccola.svg"; document.head.appendChild(l);
}
function vesteAvvia(){
  if(!vesteAccesa()) return;
  var h=document.querySelector("header"); if(!h) return;
  var attesa=0, rifai=function(){ if(attesa) return; attesa=requestAnimationFrame(function(){ attesa=0; if(typeof barraCompattaAggiorna==="function") barraCompattaAggiorna(); else vesteCelle(); }); };   /* le celle occupano posto: la barra ridecide la forma, e rimette le celle */
  if(typeof ResizeObserver==="function"){
    var ro=new ResizeObserver(rifai); ro.observe(h);
    for(var i=0;i<h.children.length;i++) ro.observe(h.children[i]);
  }
  if(typeof MutationObserver==="function") new MutationObserver(rifai).observe(document.documentElement,{attributes:true,attributeFilter:["lang"]});
  if(typeof MutationObserver==="function") new MutationObserver(rifai).observe(document.body,{attributes:true,attributeFilter:["class"]});   /* Palco/Produzione: cambiano le celle senza cambiare le misure */
  window.addEventListener("resize",rifai);
  if(document.fonts && document.fonts.ready) document.fonts.ready.then(rifai);
  rifai();
}
if(typeof requestAnimationFrame==="function" && vesteAccesa()) setTimeout(vesteAvvia,0);
if(typeof requestAnimationFrame==="function" && vesteAccesa()) vesteFavicon();
