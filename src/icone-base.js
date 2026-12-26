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
var ICONE_ATTESA_MS=20000, ICONE_ATTESA_MINIATURA_MS=6000, ICONE_RIPROVA_MS=[2000,8000];
var ICONE_MSG_ATTESA="Carico le figure…";
var ICONE_MSG_PDF="Il PDF non è stato creato: le figure non sono arrivate. Controlla la connessione e riprova.";
var ICONE_MSG_PNG="Il PNG non è stato creato: le figure non sono arrivate. Controlla la connessione e riprova.";
var ICONE_MSG_VISTA="Le figure del disegno non sono arrivate: controlla la connessione e riprova.";
var ICONE_VB=/*__ICONE_VB__*/{};
/* dove il disegno non riempie la sua vb (o ne esce) di più di mezzo millimetro: il bordo vero, [x0,y0,x1,y1] dal centro, in cm. I nomi si appoggiano al bordo
   del disegno: con la sola vb «Arpa» scendeva di 40 cm all'arrivo della figura. Misurati nel browser; li controlla test/e2e-esporta/icone-dopo.mjs. */
var ICONE_BORDI={ambulanza:[-107,-272,107,293],amprack:[-29.4,-39.4,29.6,39.6],arraylarge:[-66.6,-25.4,66.6,25.2],arraymid:[-36.6,-21.9,36.6,21.7],asta_giraffa:[-25.6,-39.7,25.6,39.8],astabassa:[-12.5,-22.5,12.5,21.8],astacuffie:[-10.6,-8.5,10.6,13.9],astadritta:[-15,-21,15,18.6],avantis:[-45.5,-31,45.5,31],ballast1000:[-49,-49,49,49],ballast500:[-39,-39,39,39],baseplate:[-39,-39,39,39],cableramp:[-44.4,-24.4,44.6,24.6],cabregia:[-149.4,-124.4,149.6,124.6],campanetubolari:[-68.6,-24,68.6,26.5],camriser:[-98,-98,98,98],cassa22:[-32.8,-30.5,32.8,31],catdrum:[-15.4,-15.5,15.4,15.4],catwalk:[-99,-48.5,99,48.5],celesta:[-53.5,-28.5,53.5,29],ciabattamulti:[-21.5,-5.4,21.9,5.4],clavicembalo:[-41.5,-114.5,44.5,118],congascoppia:[-35.5,-16.5,35.5,16.5],container10:[-149.4,-119.4,149.6,119.6],controllermidi:[-40.4,-12.4,40.4,12.4],cornerL29:[-13.3,-13.3,13.9,13.9],cornerL40:[-18.8,-18.8,19.4,19.4],cornerT29:[-13.9,-13.3,13.9,13.9],cornerX29:[-13.9,-13.9,13.9,13.9],crash16:[-20.5,-20.5,21.8,21],csr10:[-77,-42,77,42],csr3:[-56.5,-32,56.5,32],csr5:[-71.5,-31.5,71.5,31.5],cuffie:[-10.7,-7.3,10.7,9.3],delaytower:[-109,-109,109,109],distro125:[-29.4,-21.9,29.4,21.9],distro32:[-19.4,-14.4,21.6,14.4],distro63:[-29.4,-19.4,29.4,19.4],dlives5:[-60.5,-40,60.5,40],dlives7:[-73,-40,73,40],dm3:[-15.5,-22.5,16,22.5],dm7:[-39,-27.5,39,27.5],dm7c:[-23,-27.5,23,27.5],doppiatastiera:[-51,-23.5,51,23.5],edrums:[-69.5,-53.5,58,54.5],estcarr:[-19,-33,19,24],floortom16:[-20.5,-20.5,22.3,20.5],foodtruck:[-149,-233,145,248],frontfill:[-19.4,-16.9,19.4,16.9],fspotR:[-24.5,-28,24.5,26.4],gazebo33:[-149.6,-149.6,149.6,149.6],gen20:[-147.9,-74.6,149,74.6],gen60:[-207.9,-89.6,209,89.6],glockenspiel:[-36,-25.5,36,25.5],grancassa_sinf:[-51.4,-26.1,51.4,26.1],gtrSolo_ac:[-22.6,-55,22.6,55.1],gtrSolo_ac_nudo:[-19.5,-55,19.5,49],gtrSolo_ba:[-22.6,-60,22.6,60.1],gtrSolo_ba_nudo:[-16.5,-60,16.5,55],gtrSolo_cl:[-22.6,-53,22.6,53.1],gtrSolo_cl_nudo:[-18,-53,18,47],gtrSolo_el:[-21.6,-52,21.6,52.1],gtrSolo_el_nudo:[-16,-52,16,46],hd96:[-51,-35.5,51,35.5],headsetclip:[-5.3,-3.1,5.3,5.7],hihat_kit:[-18,-25.4,18,26],laptopstand:[-18.5,-17.5,18.5,17.9],ledwallmod:[-149.4,-8.4,149.6,5],leggiotablet:[-15,-21,15,19.2],leslie:[-37.2,-26.2,37.2,26.2],marimba:[-119,-41,119,41],mcorereel:[-21.9,-22,21.9,21.9],metaldet:[-40.5,-28,40.5,28],micchoir:[-20,-49,20,48],mixermonitor:[-46.5,-31.5,46.5,31.5],mojobar:[-49.4,-42.1,49.6,61.5],motor1000:[-21.3,-13,21.5,20],motor2000:[-23.8,-15,24,22],motor250:[-17.8,-9.5,18,16.5],motor500:[-18.8,-11,19,18],motorctl:[-29.4,-24.4,29.4,24.4],musArpa:[-46.1,-48,66.9,60.1],musChitClassicaSgab:[-43.5,-40.3,43.5,43.3],musSaxTenore:[-28.5,-42.4,28.4,42.4],njersey:[-49.4,-24.4,49.6,24.6],organoconsole:[-69,-43.5,69,46],organohammond:[-59.5,-31,59.5,31.1],parled:[-12,-13.4,12,13.5],pedalierafx:[-30,-14.5,30,14.5],percussionistaInPiedi:[-43.7,-29.5,28.9,28.5],pianofortecoda:[-70,-127.5,71,129],pianoverticale:[-73,-29.5,73,29.8],piatti_a_due:[-24.3,-24.3,24.3,24.3],pma:[-252,-202,252,202],postazionefoh:[-100,-56.9,100,60],ptbridle:[-56.6,-41.6,56.6,43.4],ptdead:[-11.2,-11.2,11.2,11.2],ptground:[-13.6,-13.6,13.6,13.6],q338:[-79,-39.5,79,39.5],rackcase:[-31,-28.7,31,28.7],radiomic:[-1.9,-6.8,1.9,6],ride20:[-25.5,-25.5,26.5,25.5],roof108:[-532,-432,532,432],roof1210:[-632,-532,632,532],roof86:[-432,-332,432,332],rullante14:[-19.3,-18,19.3,22.2],sgabellobatt:[-19,-19,19,20],sleeve:[-29.2,-37,29.2,37],spdsx:[-17.4,-15.6,17.4,15.6],splitrack:[-29.4,-34.4,29.6,34.6],sq5:[-21.5,-25.5,21.5,25.5],sq6:[-31.5,-25.5,31.5,25.5],sq7:[-39.5,-25.5,39.5,25.5],stagebox:[-23.5,-18.9,23.5,18.5],stagepiano:[-67.2,-18,67.2,18],sub218:[-66.4,-44.4,66.6,44.6],substg:[-23.4,-16.9,23.6,17.1],talkback:[-12,-18,12,17],tam_tam:[-50.4,-18.6,50.4,20.6],tavolopercussioni:[-58.5,-28.5,58.5,28.5],tenda63:[-299.6,-149.6,299.6,149.6],testamobile:[-19.2,-22.5,19.2,23],timp51:[-26.2,-28.1,26.2,28.4],timp58:[-29.9,-32.1,29.9,32.3],timp66:[-33.6,-36,33.6,36.3],timp74:[-37.3,-40,37.3,40.2],timp81:[-40.5,-43.4,40.5,43.7],tom12:[-15,-16.4,15,17],tornello:[-20.5,-23.5,20.5,17],torrefaro:[-128,-63.5,106.5,63.5],towergs:[-49,-49,49,49],transenna:[-99.4,-19.4,99.6,19.4],trombonebassoSolo:[-17.9,-55.8,19.6,54.5],vibrafono:[-71,-36.2,71,38.6],voceSeduta:[-29.5,-37.9,29.5,39.8],voceSedutaDonna:[-29.5,-37.9,29.5,39.8],wcchim:[-54.4,-54.4,54.4,54.4],wcpmr:[-79.4,-79.4,79.4,79.4],wedge_monitor:[-29.6,-21.8,29.6,22.3],wlrack:[-26.9,-21.5,27.1,22],xilofono:[-68.5,-34,68.5,34]};
function iconeInAttesa(){ return _iconeStato===1 || _iconeStato===3; }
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
  var sc=document.createElement("script"); sc.async=true; sc.src=ICONE_URL;
  function male(){
    _iconeStato=3; try{ if(sc.parentNode) sc.parentNode.removeChild(sc); }catch(e){}
    var ms=ICONE_RIPROVA_MS[_iconeProve++];
    if(ms) setTimeout(iconeCarica, ms);
    else if(_iconeProve===ICONE_RIPROVA_MS.length+1){ try{ showToast(ICONE_MSG_VISTA,"err"); }catch(e){} }
  }
  sc.onload=function(){ if(_iconeStato===1) male(); };   /* eseguito ma senza tutte le figure (file troncato): __onIconsReady non l'ha segnato arrivato */
  sc.onerror=male;
  (document.head||document.documentElement).appendChild(sc);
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
/* per le uscite: come sopra, ma senza file RIFIUTA con un messaggio (e.icone=true) */
function iconeEsportaAttendi(msg, ms){
  if(!iconeInAttesa()) return Promise.resolve(true);
  try{ if(ms==null) showToast(ICONE_MSG_ATTESA); }catch(e){}
  return iconeAttendi(ms).then(function(ok){ if(!ok){ var e=new Error(msg||ICONE_MSG_PDF); e.icone=true; throw e; } return true; });
}
/* una pagina vera (nei test il document è finto) */
if(document.nodeType===9){ iconeCarica(); window.addEventListener("online", function(){ if(_iconeStato===3) iconeCarica(); }); }
