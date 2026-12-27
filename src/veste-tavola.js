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
