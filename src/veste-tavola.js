/* VESTE «TAVOLA» (lotto 3, 25/12/2026): quello che il CSS non può fare. Senza html.veste-tavola qui non succede niente.
   Tutto vale solo a schermo: SVG, PDF e PNG passano dai loro generatori di stringhe e non vedono né rettangoli né tacche. */
function vesteAccesa(){ try{ return document.documentElement.classList.contains("veste-tavola")===true; }catch(e){ return false; } }   /* ===true: un documento finto non la accende */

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

/* Elemento scelto: il suo nome sul palco evidenziato (giallo solo lì). Chiamata alla fine di render(), dopo che i nomi sono al loro posto. */
function vesteEvidenzia(){
  if(!vesteAccesa()) return;
  var svg=document.getElementById("svg"); if(!svg || !svg.querySelectorAll) return;
  var vecchi=svg.querySelectorAll(".veste-evid"), i;
  for(i=0;i<vecchi.length;i++) vecchi[i].parentNode.removeChild(vecchi[i]);
  var nomi=svg.querySelectorAll(".item.selected .lbl, .item-lbls.selected .lbl");
  for(i=0;i<nomi.length;i++){
    var n=nomi[i], b=null;
    try{ b=n.getBBox(); }catch(e){}
    if(!b || !b.width) continue;
    var r=document.createElementNS("http://www.w3.org/2000/svg","rect");
    r.setAttribute("class","veste-evid");
    r.setAttribute("x",b.x-5); r.setAttribute("y",b.y); r.setAttribute("width",b.width+10); r.setAttribute("height",b.height);
    var tr=n.getAttribute("transform"); if(tr) r.setAttribute("transform",tr);
    n.parentNode.insertBefore(r,n);
  }
}

/* Intestazione a celle (computer e tablet): un filetto e una piccola etichetta sopra ogni gruppo. Le etichette sono appoggiate sopra
   l'intestazione (non avvolgono i comandi), quindi il markup di oggi e le sue regole restano com'erano. */
function vesteCelleElenco(){
  var h=document.querySelector("header"); if(!h) return [];
  return [
    [h.querySelector("#titolo"), uiT("veste.cellaTitolo")],
    [h.querySelector("#evChip"), uiT("veste.cellaData")],
    [h.querySelector("#variantBar"), uiT("veste.cellaVersione")],
    [h.querySelector("#projStatus"), uiT("veste.cellaStato")],
    [h.querySelector("#helpBtn"), ""],   /* filetto fra lo stato e gli attrezzi */
    [h.querySelector(".snapwrap.unitwrap:not(#docLangWrap)"), uiT("veste.cellaMisure")],
    [h.querySelector("#docLangWrap"), uiT("veste.cellaLingua")],
    [h.querySelector(".snapwrap:not(.unitwrap)"), uiT("veste.cellaAggancio")],
    [h.querySelector(".hdr-actions"), ""]
  ];
}
/* dove comincia il contenuto di un comando (icona, o testo dentro il suo margine interno): l'etichetta parte dalla stessa linea.
   `largo` = larghezza della piccola etichetta: il pallino dello stato (testata compatta) non ha testo, l'etichetta resta al bordo. */
function vesteInizio(el){
  var tutti=[el].concat(Array.prototype.slice.call(el.querySelectorAll("*")));
  for(var i=0;i<tutti.length;i++){
    var t=tutti[i], nome=String(t.nodeName).toUpperCase(), r=t.getBoundingClientRect();
    if(!r.width) continue;
    if(nome==="SVG") return r.left;
    if(nome==="INPUT" || nome==="SELECT" || nome==="BUTTON"){
      var s=getComputedStyle(t);
      return r.left+(parseFloat(s.paddingLeft)||0)+(parseFloat(s.borderLeftWidth)||0);
    }
  }
  return el.getBoundingClientRect().left;
}
function vesteCelle(){
  if(!vesteAccesa()) return;
  var h=document.querySelector("header"); if(!h) return;
  var celle=vesteCelleElenco(), fatte=h.querySelectorAll(".veste-cella"), i, n=0;
  for(i=0;i<celle.length;i++){
    var el=celle[i][0]; if(!el || !el.offsetWidth) continue;
    var c=fatte[n];
    if(!c){ c=document.createElement("span"); c.className="veste-cella"; c.setAttribute("aria-hidden","true"); c.appendChild(document.createElement("b")); h.appendChild(c); }
    var sx=el.offsetLeft-4, x=sx+"px", w=(el.offsetWidth+8)+"px";
    if(c.style.left!==x) c.style.left=x;
    if(c.style.width!==w) c.style.width=w;
    c.style.display="";
    var b=c.firstChild, testo=celle[i][1];
    if(b.textContent!==testo) b.textContent=testo;
    /* il bordo di 1 px della cella è già dentro la sua posizione: left dell'etichetta si conta dal filetto */
    var dentro=Math.round(vesteInizio(el)-el.getBoundingClientRect().left)+3;
    /* cella stretta (data, pallino): l'etichetta non deve passare nella vicina */
    b.style.left=Math.max(3, Math.min(dentro, el.offsetWidth+8-b.offsetWidth-3))+"px";
    n++;
  }
  var tutte=h.querySelectorAll(".veste-cella");
  for(i=n;i<tutte.length;i++) tutte[i].style.display="none";
}
function vesteAvvia(){
  if(!vesteAccesa()) return;
  var h=document.querySelector("header"); if(!h) return;
  var attesa=0, rifai=function(){ if(attesa) return; attesa=requestAnimationFrame(function(){ attesa=0; vesteCelle(); }); };
  if(typeof ResizeObserver==="function"){
    var ro=new ResizeObserver(rifai); ro.observe(h);
    for(var i=0;i<h.children.length;i++) ro.observe(h.children[i]);
  }
  if(typeof MutationObserver==="function") new MutationObserver(rifai).observe(document.documentElement,{attributes:true,attributeFilter:["lang"]});
  window.addEventListener("resize",rifai);
  if(document.fonts && document.fonts.ready) document.fonts.ready.then(rifai);
  rifai();
}
if(typeof requestAnimationFrame==="function" && vesteAccesa()) setTimeout(vesteAvvia,0);
