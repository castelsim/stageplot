/* ── ICONS.JS DOPO APP.JS (27/12/2026) ─────────────────────────────────────────────────────────────────────────────────
   icons.js (~810 KB compressi) partiva insieme ad app.js e gli rubava la rete: su 4G lento l'editor era pronto dopo 12,1 s,
   7,7 senza di lui in gara. Ora lo chiede app.js appena comincia. Finché non arriva:
   · a SCHERMO ogni figura è una sagoma al suo posto e con la sua misura (ICONE_VB, che il build legge da icons.js): l'ingombro
     è quello vero da subito, quindi niente si sposta e niente di calcolato sulla sagoma finisce nel documento;
   · in USCITA (PDF, PNG, miniatura, anteprima del foglio, link di sola lettura, modo rendering) si ASPETTA il file PRIMA di scegliere
     foglio e scala; se non arriva, errore chiaro: mai un foglio con le sagome.
   Stato: 0 mai chiesto (test senza pagina: tutto come prima) · 1 in arrivo · 2 arrivato · 3 errore (riprova da solo due volte, poi
   quando torna la rete o quando lo chiede un'uscita). */
var ICONE_URL="/icons.js", _iconeStato=0, _iconeProve=0;
var _miniManca=false;   /* vero se, da quando miniSvg l'ha abbassato, un disegno ha cercato una figura di icons-pro.js o icons-piedi.js che non c'è ancora */
var ICONE_ATTESA_MS=20000, ICONE_ATTESA_MINIATURA_MS=6000, ICONE_RIPROVA_MS=[2000,8000];
/* i messaggi, nella lingua dell'interfaccia: chiavi scritte per intero (il build raccoglie solo quelle) */
function iconeMsg(q){ return q==="attesa" ? uiT("icone.attesa") : q==="png" ? uiT("icone.noPng") : q==="vista" ? uiT("icone.noVista") : uiT("icone.noPdf"); }
var ICONE_VB=/*__ICONE_VB__*/{};
/* dove il disegno non riempie la sua vb (o ne esce) di più di mezzo millimetro: il bordo vero, [x0,y0,x1,y1] dal centro, in cm. I nomi si appoggiano al bordo
   del disegno: con la sola vb «Arpa» scendeva di 40 cm all'arrivo della figura. Vengono da src/icone-bordi.json,
   che scrive scripts/icone-bordi.mjs nel browser con l'impronta di ogni figura: figura nuova o cambiata senza rimisurare = test rosso (engines + e2e icone-dopo). */
var ICONE_BORDI=/*__ICONE_BORDI__*/{};
function iconeInAttesa(){ return _iconeStato===1 || _iconeStato===3; }
/* c'è un icons.js di prima, senza qualche figura nuova: succede senza rete, con app.js già aggiornato in copia e icons.js no */
function iconeDiPrima(){ var L=window.LIB_ICONS; return !!L && !iconeComplete() && Object.keys(ICONE_VB).some(function(k){ return L[k] && L[k].vb; }); }
/* le uscite del progetto aperto devono aspettare? Finite le prove con un file di prima, solo se in una delle scene c'è una figura che manca:
   senza rete un progetto che non la usa si stampa come sempre */
function iconeDaAspettare(){
  if(!iconeInAttesa()) return false;
  if(_iconeStato!==3 || !iconeDiPrima()) return true;
  return [state].concat((VARIANTS||[]).map(function(v){ return v.state; })).some(function(s){ return ((s&&s.items)||[]).some(function(it){ try{ return itemMarkup(it).indexOf("ico-sag")>=0; }catch(e){ return true; } }); });
}
function iconeComplete(){ var L=window.LIB_ICONS; return !!L && Object.keys(ICONE_VB).every(function(k){ return L[k] && L[k].vb && typeof L[k].body==="string"; }); }
/* la misura di una figura: quella del file, o quella scritta dal build finché il file è in arrivo. Chi ha un disegno di riserva chiede qui
   se la figura «c'è»: in attesa vale la sagoma, non la riserva, che ha un'altra forma e poi salterebbe */
function iconaVb(k){ var e=window.LIB_ICONS && window.LIB_ICONS[k]; return (e && e.vb) || (iconeInAttesa() && ICONE_VB[k]) || null; }
/* il segnaposto, centrato come le figure (libIconCon le centra sulla vb). Vuoto se il file c'è già o la figura non è sua */
function iconaSagoma(k){
  var v=iconeInAttesa() ? ICONE_VB[k] : null; if(!v) return "";
  var b=ICONE_BORDI[k] || [-v[2]/2, -v[3]/2, v[2]/2, v[3]/2], w=b[2]-b[0], h=b[3]-b[1];
  return '<rect class="ico-sag" x="'+b[0]+'" y="'+b[1]+'" width="'+w+'" height="'+h+'" rx="'+Math.min(8,w/6,h/6).toFixed(1)+'" fill="#9aa3af" fill-opacity="0.28" stroke="#9aa3af" stroke-width="1"/>';
}
function iconeCarica(){
  if(_iconeStato===1 || _iconeStato===2) return;
  if(iconeComplete()){ _iconeStato=2; return; }
  _iconeStato=1;
  /* chi torna: la pagina l'ha già chiesta (window.__iconeSubito). Se è ancora in viaggio si aspetta quella, mai due richieste */
  var sc=window.__iconeSubito, inViaggio=!!sc && !sc.__finito; window.__iconeSubito=null;
  if(!inViaggio){ sc=document.createElement("script"); sc.async=true; sc.src=ICONE_URL; }
  function male(){
    _iconeStato=3; try{ if(sc.parentNode) sc.parentNode.removeChild(sc); }catch(e){}
    var ms=ICONE_RIPROVA_MS[_iconeProve++];
    if(ms) setTimeout(iconeCarica, ms);
    else if(_iconeProve===ICONE_RIPROVA_MS.length+1 && iconeDaAspettare()){ try{ showToast(iconeMsg("vista"),"err"); }catch(e){} }
  }
  sc.onload=function(){ if(_iconeStato===1) male(); };   /* eseguito ma senza tutte le figure (file troncato): __onIconsReady non l'ha segnato arrivato */
  sc.onerror=male;
  if(!inViaggio) (document.head||document.documentElement).appendChild(sc);
}
/* la chiama __onIconsReady, comune ai tre file di figure: vero una volta sola, quando ci sono tutte quelle di icons.js */
function iconeArrivate(){ if(!iconeInAttesa() || !iconeComplete()) return false; _iconeStato=2; return true; }
/* aspetta il file al massimo `ms`: vero se c'è. Dopo un errore lo richiede. */
function iconeAttendi(ms){
  return new Promise(function(ok){
    var t0=Date.now(), chiesto=false;
    (function giro(){
      if(!iconeInAttesa()) return ok(true);
      if(_iconeStato===3){ if(chiesto) return ok(false); chiesto=true; iconeCarica(); }
      if(Date.now()-t0>=(ms==null ? ICONE_ATTESA_MS : ms)) return ok(false);
      setTimeout(giro,40);
    })();
  });
}
/* per le uscite: come sopra, ma senza file RIFIUTA con un messaggio (e.icone=true). q = "pdf" (di serie) · "png" · "vista" */
function iconeEsportaAttendi(q, ms){
  function serve(){ return q==="vista" ? iconeInAttesa() : iconeDaAspettare(); }   /* «vista» = il progetto si apre dopo: servono tutte */
  if(!serve()) return Promise.resolve(true);
  try{ if(ms==null) showToast(iconeMsg("attesa")); }catch(e){}
  return iconeAttendi(ms).then(function(ok){ if(!ok && serve()){ var e=new Error(iconeMsg(q)); e.icone=true; throw e; } return true; });
}
/* per i pulsanti: fa subito se non c'è da aspettare, altrimenti aspetta; senza figure un avviso e basta */
function iconePoi(fa){ return iconeDaAspettare() ? iconeEsportaAttendi().then(fa, function(e){ showToast(e.message,"err"); }) : fa(); }
/* una pagina vera (nei test il document è finto) */
if(document.nodeType===9){ iconeCarica(); window.addEventListener("online", function(){ if(_iconeStato===3) iconeCarica(); }); }
