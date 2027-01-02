/* CONDIVISIONE CON LE PERSONE (lotto 1b, 29/12/2026). Un concerto, le persone invitate per indirizzo Google, che cosa vedono.
   Tutto dietro l'interruttore `condivisi`: cnd_miei() risponde «attivo:false» e qui non compare niente, l'app è quella di sempre.
   Tre pagine, disegni approvati il 29/12:
   - il titolare: pannello «Condividi con…» (a destra dal computer, a tutto schermo dal telefono) e «Prova come», obbligatorio prima di ogni invito;
   - chi è invitato: /app/?invito=<id>;
   - chi collabora: /app/?condiviso=<progetto>, sola lettura. La stessa pagina, con &prova=<parti>, è quella che il titolare vede in «Prova come».
   Che cosa esce lo decide SOLO il server (condiviso-leggi): qui non si nasconde niente, si mostra quello che arriva.
   Il concerto degli altri vive in memoria: mai nello spazio locale, mai nell'archivio del browser. */
var CND={attivo:false, uid:null, miei:null, viste:{}, P:null, V:null, I:null, R:null, B:null, nonOra:false};
var CND_PARTI=["palco","orari","scaletta","nomi","note","pasti","logistica"], CND_SCHEDE=["palco","orari","scaletta","pasti","logistica"];
var CND_GIRO_MS=30000, CND_ETA_MAX_MS=12*3600*1000;
function cndUuid(x){ return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(x||"")) ? String(x).toLowerCase() : null; }
/* I due indirizzi della condivisione. ?view= resta autorevole: insieme a quello, questi non valgono. */
function cndIndirizzo(search){
  search=String(search||""); if(/[?&]view=/.test(search)) return null;
  var q=new URLSearchParams(search), c=cndUuid(q.get("condiviso")), i=cndUuid(q.get("invito")), no=q.get("basta")||"";
  if(/^[0-9a-f]{128}$/.test(no)) return {basta:no};
  if(c){ var p=String(q.get("prova")||"").split(",").filter(function(x){ return CND_PARTI.indexOf(x)>=0; }); var r={condiviso:c, prova:q.has("prova")?p:null, come:q.has("prova")?cndUuid(q.get("come")):null}; if(p && q.has("prova") && /^[01]$/.test(q.get("solo")||"")) r.solo=q.get("solo")==="1"; return r; }
  return i ? {invito:i} : null;
}
function cndPartiOrdina(a){ return CND_PARTI.filter(function(p){ return (a||[]).indexOf(p)>=0; }); }
function cndPartiValide(a){ return CND_SCHEDE.some(function(p){ return (a||[]).indexOf(p)>=0; }); }   /* «Nomi» e «Note» da soli non mostrano niente */
function cndParteNome(p){
  return p==="palco"?uiT("cnd.pPalco"):p==="orari"?uiT("cnd.pOrari"):p==="scaletta"?uiT("cnd.pScaletta"):p==="nomi"?uiT("cnd.pNomi"):p==="note"?uiT("cnd.pNote"):p==="pasti"?uiT("cnd.pPasti"):uiT("cnd.pLogistica");
}
function cndPartiFrase(a, solo){   /* «stage plot, orari e scaletta»; «Nomi» e «Note» sono modi di vedere le altre, non si contano qui */
  var n=cndPartiOrdina(a).filter(function(p){ return CND_SCHEDE.indexOf(p)>=0; }).map(function(p){ return solo && p==="pasti" ? uiT("cnd.pastiSegnati") : cndParteNome(p).toLowerCase(); });
  return n.length<2 ? n.join("") : n.slice(0,-1).join(", ")+" "+uiT("cnd.e")+" "+n[n.length-1];
}
function cndEmail(x){ x=String(x||"").trim().toLowerCase(); return x.length<=254 && /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>".]{2,}$/.test(x) ? x : null; }
/* «giulia.ferri@…» → «Giulia». Un indirizzo che non dice un nome («info@», «gf77@») non se ne inventa uno. */
function cndNomeDaEmail(e){ var m=/^([a-zà-ÿ]{3,})[._-][a-zà-ÿ]{2,}@/i.exec(String(e||"")); return m ? m[1].charAt(0).toUpperCase()+m[1].slice(1).toLowerCase() : ""; }
function cndPrimoNome(n){ n=String(n||"").trim(); return n.indexOf("@")>0 ? (cndNomeDaEmail(n)||n) : n.split(/\s+/)[0]||n; }
function cndLingua(){ return document.documentElement.lang==="en" ? "en" : "it"; }
function cndData(iso, modo){
  var a=/^(\d{4})-(\d\d)-(\d\d)$/.exec(String(iso||"")); if(!a) return "";
  var d=new Date(+a[1],+a[2]-1,+a[3]), lg=cndLingua(), loc=lg==="en"?"en-GB":"it-IT";
  if(modo==="g") return String(+a[3]);
  if(modo==="m") return d.toLocaleDateString(loc,{month:"short"}).replace(".","");
  return d.toLocaleDateString(loc,{weekday:"long"})+" "+a[3]+"/"+a[2]+(Math.abs(d-Date.now())>300*864e5?"/"+a[1]:"");
}
function cndMaiusc(s){ return s ? s.charAt(0).toUpperCase()+s.slice(1) : ""; }
function cndQuando(e){ e=e||{}; return e.data ? cndData(e.data)+(e.ora?", "+e.ora:"") : e.data_da_chiarire ? uiT("cnd.dataDaChiarire") : ""; }
function cndOra(ms){ var d=new Date(ms); return ("0"+d.getHours()).slice(-2)+":"+("0"+d.getMinutes()).slice(-2); }
/* Il piè della pagina: mai «aggiornato» quando non lo si sa. */
function cndFresco(ricevuti, adesso, fallita){
  if(fallita) return uiT("cnd.datiDelle",{ora:cndOra(ricevuti)});
  return adesso-ricevuti<90000 ? uiT("cnd.aggiornatoAdesso") : uiT("cnd.aggiornatoAlle",{ora:cndOra(ricevuti)});
}
/* Che cosa fare con la risposta della porta. «via» = non si vede più niente: si svuota. «rete» = resta quello che c'è, finché non è troppo vecchio. */
function cndEsito(stato, d){
  if(stato===200 && d && d.uguale===true) return "uguale";
  if(stato===200 && d && typeof d.segno==="string" && d.evento) return "dati";
  if(stato===404) return "via";
  if(stato===401 || stato===403) return "accesso";
  return "rete";
}
function cndErrore(e){
  return e==="altro_indirizzo"?uiT("cnd.eAltro"):e==="gia_dentro"?uiT("cnd.eGiaDentro"):e==="gia_invitato"?uiT("cnd.eGiaInvitato"):e==="sei_tu"?uiT("cnd.eSeiTu"):
    e==="troppi"?uiT("cnd.eTroppi"):e==="dati_non_validi"?uiT("cnd.eDati"):e==="condivisi_spenti"?uiT("cnd.eSpenti"):e==="fuori_prova"?uiT("cnd.eFuoriProva"):e==="non_trovato"?uiT("cnd.eNonTrovato"):uiT("cnd.eRete");
}
function cndLink(id){ return location.origin+"/app/?invito="+id; }
/* Il messaggio lo manda il titolare. Dice l'indirizzo da usare e che serve un account Google; MAI il titolo del concerto: un messaggio si inoltra. */
function cndMessaggio(email, parti, id){ return uiT("cnd.messaggio",{cosa:cndPartiFrase(parti), email:email, link:cndLink(id)}); }

/* ── pezzi di pagina: ogni testo che arriva da fuori passa da esc() ── */
function cndRiga(o, b, p, x, cl){
  return '<div class="cnd-r'+(cl?" "+cl:"")+'">'+(o===null?"":'<span class="cnd-o">'+o+'</span>')+'<div class="cnd-d"><b>'+b+'</b>'+(p?'<p>'+p+'</p>':"")+'</div>'+(x||"")+'</div>';
}
function cndNascosta(){ return '<span class="cnd-tit">'+esc(uiT("cnd.soloTitolare"))+'</span>'; }
function cndCosa(r, k){ return r.nascosta ? cndNascosta() : esc(r[k]||""); }
function cndOrariHtml(righe){
  var g=null;
  return (righe||[]).map(function(r, i){
    var x=prpDi("orari", i, r), t=""; if(r.giorno && r.giorno!==g){ g=r.giorno; t='<h3 class="cnd-h">'+esc(cndMaiusc(cndData(r.giorno)||r.giorno))+'</h3>'; }
    var sotto=[r.chi,r.dove].filter(Boolean).map(esc).join(" · ")+(r.nota?((r.chi||r.dove)?"<br>":"")+esc(r.nota):"");
    var ora=r.ora ? esc(r.ora)+(r.fine?'<small>'+esc(r.fine)+'</small>':"") : '<i>'+esc(uiT("cnd.oraManca"))+'</i>';
    var tag=r.da_chiarire?'<span class="cnd-tag am">'+esc(uiT("cnd.daChiarire"))+'</span>':"";
    return t+(x ? cndRiga(x.ora||ora, cndCosa(r,"cosa"), sotto+x.sotto, tag+x.lato, x.cl) : cndRiga(ora, cndCosa(r,"cosa"), sotto, tag));
  }).join("");
}
function cndScalettaHtml(righe){
  return (righe||[]).map(function(r){ return cndRiga('<em>'+esc(r.n||"")+'</em>', cndCosa(r,"titolo"), [r.chi,r.nota].filter(Boolean).map(esc).join(" · "), "", "sc"); }).join("");
}
function cndVociHtml(righe, p){
  return (righe||[]).map(function(r, i){
    var testo=r.nascosta?cndNascosta():esc(r.testo||""), x=prpDi(p, i, r); if(x) testo+=x.ora?'<span class="prp-st">'+x.ora+'</span>':"";
    return r.etichetta ? cndRiga(null, esc(r.etichetta), testo+(x?x.sotto:""), x?x.lato:"", x?x.cl:"") : cndRiga(null, '<span class="cnd-n">'+testo+'</span>', x?x.sotto:"", x?x.lato:"", x?x.cl:"");
  }).join("");
}
function cndChiNome(d){ var t=(d&&d.titolare)||{}; return cndPrimoNome(t.nome||t.email||""); }
function cndSchedeDi(d){ return CND_SCHEDE.filter(function(p){ return ((d&&d.parti)||[]).indexOf(p)>=0; }); }
function cndSchedaTitolo(p){ return p==="palco" ? uiT("cnd.sPalco") : cndParteNome(p); }
function cndVuoto(p, chi){ return '<p class="cnd-vuoto">'+esc(p==="palco"?uiT("cnd.vPalco",{chi:chi}):p==="orari"?uiT("cnd.vOrari",{chi:chi}):p==="scaletta"?uiT("cnd.vScaletta",{chi:chi}):p==="pasti"?uiT("cnd.vPasti",{chi:chi}):uiT("cnd.vLogistica",{chi:chi}))+'</p>'; }
function cndCorpoHtml(d, p){
  var chi=cndChiNome(d);
  if(p==="palco") return d.palco && d.palco.stato ? "" : cndVuoto(p,chi);
  /* il filtro toglie pranzi e cene dagli orari quando i pasti non sono condivisi: lo si dice, senza dire quali né a che ora */
  var pasti=p==="orari" && (d.parti||[]).indexOf("pasti")<0 ? '<p class="cnd-no">'+esc(uiT("cnd.pastiNonCondivisi"))+'</p>' : "";
  var r=d[p]||[]; if(!r.length) return prpOrfane(p)+(p==="pasti" ? cndPastiVuoto(d, chi) : cndVuoto(p,chi))+pasti;
  return (p==="orari"?cndOrariHtml(r):p==="scaletta"?cndScalettaHtml(r):cndVociHtml(r,p))+prpOrfane(p)+pasti+(prpFondo(p)||'<p class="cnd-no">'+esc(uiT("cnd.vediQuello",{chi:chi}))+'</p>');
}
function cndTabHtml(voci, su){ return '<div class="cnd-tb" role="tablist">'+voci.map(function(v){ return '<button type="button" role="tab" data-cnd="scheda" data-v="'+esc(v[0])+'" aria-selected="'+(v[0]===su)+'">'+esc(v[1])+'</button>'; }).join("")+'</div>'; }
var CND_INDIETRO='<svg width="11" height="19" viewBox="0 0 11 19" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M9.5 1.5l-8 8 8 8"/></svg>',
    CND_CHIUDI='<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M1.5 1.5l11 11M12.5 1.5l-11 11"/></svg>',
    CND_GIU='<svg width="9" height="6" viewBox="0 0 9 6" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M1 1l3.5 3.5L8 1"/></svg>';
function cndLogo(){ return '<a class="cnd-logo" href="/" aria-label="stageplot.it"></a>'; }
function cndEl(id, cl){
  var e=document.getElementById(id); if(e) return e;
  e=document.createElement("div"); e.id=id; e.className="cnd "+cl; document.body.appendChild(e);
  e.addEventListener("click", cndTocco); e.addEventListener("change", cndCambio); e.addEventListener("input", prpScrive); e.addEventListener("submit", function(ev){ ev.preventDefault(); if(ev.target.id==="cndForm") cndInvita(); });
  return e;
}
function cndVia(id){ var e=document.getElementById(id); if(e && e.remove) e.remove(); }
function cndCopri(){ document.documentElement.classList.remove("view-attesa"); }

/* ══ CHI COLLABORA: la vista ══ */
function cndVistaAvvia(q){
  window.__consultMode=true;   /* dal primo istante, come per ?view=: niente di quello che si vede qui va nello spazio locale né online */
  document.body.classList.add("viewmode","consult-pending","cnd-vista");
  CND.V={p:q.condiviso, prova:q.prova, come:q.come, solo:q.solo, stato:"attesa", dati:null, scheda:null, ricevuti:0, fallita:false, palco:"", giro:null, inVolo:false};
  cndVistaDisegna(); cndCopri();
  cndAccessoPronto(function(){ cndVistaLeggi(); });
  document.addEventListener("visibilitychange", function(){ if(!document.hidden) cndVistaRitorno(); });
  window.addEventListener("online", cndVistaRitorno); window.addEventListener("pageshow", function(e){ if(e.persisted) cndVistaRitorno(); });
  window.addEventListener("resize", function(){ cndMisura(); cndPanPosto(); });
}
/* la sessione si conosce poco dopo il caricamento; oltre venti secondi si dice che manca la rete */
function cndAccessoPronto(cb){
  var n=0; (function giro(){
    if(window.__cloudAuthResolved && window.__cloud && window.__cloud.condivisi) return cb();
    if(++n>200) return cb(); setTimeout(giro,100);
  })();
}
function cndUtente(){ var C=window.__cloud; return C && C.user ? C.user() : null; }
function cndVistaRitorno(){ cndVistaEta(); if(CND.V && CND.V.prp) CND.V.prp.giri=9; cndVistaLeggi(); }
/* Oltre dodici ore dall'ultima risposta il concerto non si mostra più, anche se la pagina era rimasta aperta nel telefono spento. */
function cndVistaEta(){ var V=CND.V; if(V && V.dati && Date.now()-V.ricevuti>CND_ETA_MAX_MS) cndVistaSvuota("vecchio"); }
function cndVistaLeggi(){
  var V=CND.V, C=window.__cloud; if(!V || V.inVolo || V.stato==="via") return;
  clearTimeout(V.giro);
  if(!C || !C.condivisi){ cndVistaFallita(); return; }
  if(!cndUtente()){ cndVistaSvuota("accesso"); return; }
  var corpo={progetto:V.p}; if(V.prova){ corpo.prova=V.prova; if(V.come) corpo.come=V.come; if(typeof V.solo==="boolean") corpo.solo=V.solo; } else if(V.dati && V.dati.segno) corpo.segno=V.dati.segno;
  V.inVolo=true; var n=V.n=(V.n||0)+1;
  C.condivisi.leggi(corpo, function(stato, d){
    if(CND.V!==V || V.n!==n) return;   /* anche una risposta partita prima di uno svuotamento */
    V.inVolo=false;
    var e=cndEsito(stato, d);
    if(e==="via" || e==="accesso"){ cndVistaSvuota(e); return; }
    if(e==="rete"){ cndVistaFallita(); return; }
    var ferma=e==="uguale" && !V.fallita && V.prp && V.prp.modo;   /* chi sta proponendo scrive in un campo: se non è cambiato niente non si ridisegna */
    V.ricevuti=Date.now(); V.fallita=false; V.stato="ok";
    if(e==="dati"){
      V.dati=d; var s=cndSchedeDi(d); if(s.indexOf(V.scheda)<0) V.scheda=s[0]||null;
      cndPalcoMetti(d, function(){ if(V.prova && V.dati===d) cndProvaDiCasa(function(w){ w.cndProvaArrivata(V.palcoRotto ? null : {schede:s, scheda:V.scheda, nascoste:d.nascoste||{}, visto:d.visto}); }); });   /* un palco che non si disegna non è stato guardato */
    }
    if(!ferma) cndVistaDisegna();
    if(e==="dati") prpMie(V); else if(V.prp) prpGiro(V); cndVistaProssimo();
  });
}
function cndVistaProssimo(){ var V=CND.V; if(!V || V.prova) return; clearTimeout(V.giro); V.giro=setTimeout(function(){ if(!document.hidden) cndVistaLeggi(); }, CND_GIRO_MS); }
function cndVistaFallita(){
  var V=CND.V; cndVistaEta(); if(V.stato==="vecchio"){ cndVistaProssimo(); return; }
  V.fallita=true; if(!V.dati) V.stato="rete"; cndVistaDisegna(); cndVistaProssimo();
  if(V.prova) cndProvaDiCasa(function(w){ w.cndProvaArrivata(null); });
}
/* una domanda aperta parla del concerto e di chi c'era prima: se si svuota, si chiude da sola, come «no» */
function cndConferma(o, cb){ var u=CND.uid; CND.domanda=true; window.confirmDialog(o).then(function(si){ CND.domanda=false; if(si && CND.uid===u) cb(); }); }
function cndConfermaVia(){ if(CND.domanda && typeof window.confirmDialog.__chiudi==="function") window.confirmDialog.__chiudi(false); }
/* Accesso tolto, uscita, sessione finita o dati troppo vecchi: si toglie tutto, anche il palco sotto. */
function cndVistaSvuota(stato){
  var V=CND.V; clearTimeout(V.giro); V.stato=stato; V.dati=null; V.prp=null; V.scheda=null; V.inVolo=false; V.n=(V.n||0)+1;
  if(V.palco){ V.palco=""; cndPalcoApri({titolo:"", stage:{w:1200,d:800,blocks:[{x:0,y:0,w:1200,d:800}]}, items:[]}, "", null); }
  V.disegnato=V.adattato="";   /* tengono il palco intero, planimetria compresa */
  cndConfermaVia(); ["cfmTitle","cfmMsg"].forEach(function(i){ var x=document.getElementById(i); if(x) x.textContent=""; }); try{ document.title="stageplot.it"; }catch(e){}
  cndVistaDisegna(); if(V.prova) cndProvaDiCasa(function(w){ w.cndProvaArrivata(null); });
}
function cndPalcoMetti(d, poi){   /* `poi` quando il palco è disegnato davvero, anche se aspetta le icone */
  var V=CND.V, st=d.palco && d.palco.stato; if(!st){ if(V.palco){ V.palco=""; cndPalcoApri({titolo:"", stage:{w:1200,d:800,blocks:[{x:0,y:0,w:1200,d:800}]}, items:[]}, "", null); } poi(); return; }
  var firma=JSON.stringify([st, d.palco.nome, d.planimetria||null]); if(firma===V.palco){ if(V.disegnato===firma) poi(); return; }   /* il palco si ricarica solo se è cambiato: chi sta guardando un punto non perde la vista */
  var prima=V.palco, vista={x:vb.x,y:vb.y,w:vb.w,h:vb.h}, misura=JSON.stringify(state.stage); V.palco=firma;
  var metti=function(){
    if(CND.V!==V || V.palco!==firma) return;
    cndPalcoApri(st, d.palco.nome, d.planimetria||null);
    if(prima && JSON.stringify(state.stage)===misura){ vb.x=vista.x; vb.y=vista.y; vb.w=vista.w; vb.h=vista.h; render(); }
    V.disegnato=firma; if(V.palcoRotto) cndVistaDisegna();
    poi();
  };
  if(typeof iconeInAttesa==="function" && iconeInAttesa()) iconeAttendi().then(metti); else metti();
}
function cndPalcoApri(stato, nome, planimetria){
  if(CND.V) CND.V.palcoRotto=false;
  try{
    importProject(JSON.stringify({_doc:1, active:"V1", variants:[{id:"V1", name:nome||"Versione 1", state:stato}]}), {keepCloud:true, persist:false, autosave:false, vista:true});
    if(window.__applyVenueImage) window.__applyVenueImage(planimetria);
    cndMisura();
  }catch(e){ if(CND.V) CND.V.palcoRotto=true; }
}
function cndVistaDisegna(){
  var V=CND.V, e=cndEl("cndVista","cnd-pag"), d=V.dati, b=document.body; if(!V) return;
  b.classList.remove("consult-pending");
  var palcoSu=!!(d && V.scheda==="palco" && d.palco && d.palco.stato && !V.palcoRotto);
  b.classList.toggle("cnd-palco", palcoSu); e.classList.toggle("solo-testa", palcoSu);
  if(!d){
    var m=V.stato==="attesa"?[uiT("cnd.apro"),""]:V.stato==="via"?[uiT("cnd.nonPiu"),uiT("cnd.nonPiuSotto")]:V.stato==="uscito"?[uiT("cnd.uscito"),uiT("cnd.uscitoSotto")]:
      V.stato==="accesso"?[uiT("cnd.entraPerVedere"),uiT("cnd.serveGoogle")]:V.stato==="vecchio"?[uiT("cnd.vecchio"),uiT("cnd.vecchioSotto")]:[uiT("cnd.nonArriva"),uiT("cnd.nonArrivaSotto")];
    e.innerHTML='<div class="cnd-hd">'+cndLogo()+'</div><div class="cnd-c stretta" role="status"><h1>'+esc(m[0])+'</h1>'+(m[1]?'<p class="cnd-lead">'+esc(m[1])+'</p>':"")+
      (V.stato==="attesa"?"":V.stato==="accesso"?'<button type="button" class="cnd-bt p" data-cnd="entra">'+esc(uiT("cnd.entra"))+'</button>':
       V.stato==="via"||V.stato==="uscito"?'<a class="cnd-bt n" href="/app/">'+esc(uiT("cnd.vaiEditor"))+'</a>':'<button type="button" class="cnd-bt p" data-cnd="riprova">'+esc(uiT("cnd.riprova"))+'</button>')+'</div>';
    return;
  }
  var ev=d.evento||{}, t=d.titolare||{}, sotto=[uiT("cnd.diChi",{chi:t.nome||t.email||""}), cndQuando(ev), ev.luogo||""].filter(Boolean).join(" · ");
  try{ if(!V.prova) document.title=uiT("cnd.titoloPagina")+" · stageplot.it"; }catch(x){}
  var c=e.querySelector(".cnd-c"), su=c&&V.ultima===V.scheda?c.scrollTop:0, S=prpSua(), modo=!!(S && S.modo), fuoco=prpFuoco(); if(modo) sotto=S.subito ? uiT("prp.entraSubitoDa",{chi:cndChiNome(d)}) : uiT("prp.proponiA",{chi:cndChiNome(d)});
  e.innerHTML='<div class="cnd-hd">'+(V.prova?"":'<button type="button" class="cnd-bk" data-cnd="'+(modo?"prpAnnulla":"elenco")+'" aria-label="'+esc(uiT("cnd.indietro"))+'">'+CND_INDIETRO+'</button>')+'<div class="cnd-ht"><h1>'+esc(ev.titolo||"")+'</h1><p>'+esc(sotto)+'</p></div></div>'+
    cndTabHtml(cndSchedeDi(d).map(function(p){ return [p, cndSchedaTitolo(p)]; }), V.scheda)+
    (palcoSu?'<p class="cnd-zoom">'+esc(uiT("cnd.ingrandisci"))+'</p>':'<div class="cnd-c media" role="tabpanel">'+(V.scheda?cndCorpoHtml(d,V.scheda):"")+'</div>')+
    (V.prova?"":'<div class="cnd-ft'+(modo?" prp-f":prpPuo(V.scheda)?" prp-f prp-due":"")+'">'+(modo?prpPieHtml():'<small id="cndFresco">'+esc(cndFresco(V.ricevuti,Date.now(),V.fallita))+'</small><button type="button" class="cnd-lnk" data-cnd="esci">'+esc(uiT("cnd.esci"))+'</button>'+(prpPuo(V.scheda)?'<button type="button" class="cnd-bt" data-cnd="prpModo">'+esc(S.subito?uiT("prp.lvModifica"):uiT("prp.proponi"))+'</button>':""))+'</div>');
  c=e.querySelector(".cnd-c"); if(c && su) c.scrollTop=su; V.ultima=V.scheda; fuoco();
  cndMisura();
}
/* il palco è la tela dell'editor, fra la testa e il piè: le si dice quanto spazio ha */
function cndMisura(){
  var e=document.getElementById("cndVista"); if(!e || !document.body.classList.contains("cnd-palco")) return;
  var h=e.querySelector(".cnd-hd"), t=e.querySelector(".cnd-tb"), f=e.querySelector(".cnd-ft"); if(!h||!t) return;
  document.body.style.setProperty("--cnd-su",(h.offsetHeight+t.offsetHeight)+"px"); document.body.style.setProperty("--cnd-giu",(f?f.offsetHeight:0)+"px");
  var V=CND.V; if(V && V.adattato!==V.palco){ V.adattato=V.palco; requestAnimationFrame(function(){ try{ fit(); }catch(x){} }); }
}
function cndScheda(p){
  var V=CND.V; if(!V || !V.dati || cndSchedeDi(V.dati).indexOf(p)<0) return; V.scheda=p; cndVistaDisegna();
  if(V.prova) cndProvaDiCasa(function(w){ w.cndProvaScheda(p); });
}
function cndEsci(){
  var V=CND.V, C=window.__cloud; if(!V || !V.dati) return;
  cndConferma({icon:"warn", title:uiT("cnd.esciTitolo",{titolo:V.dati.evento.titolo}), message:uiT("cnd.esciMsg",{chi:cndChiNome(V.dati)}), confirmText:uiT("cnd.esciSi"), cancelText:uiT("cnd.resta")}, function(){
    if(CND.V!==V || !V.dati) return;
    C.condivisi.rpc("cnd_esci",{p_progetto:V.p},function(d){ if(d && (d.ok===true || d.errore==="non_trovato")) cndVistaSvuota("uscito"); else if(window.__toast) window.__toast(cndErrore(d&&d.errore), true); });
  });
}

/* ══ CHI È INVITATO ══ L'app sotto si carica normale: «Cambia account» passa dall'uscita di sempre, che salva il lavoro di chi era dentro. */
function cndInvitoAvvia(id){
  document.body.classList.add("cnd-su","cnd-invito"); CND.I={id:id, stato:"attesa", voce:null}; cndInvitoDisegna(); cndCopri();
  cndAccessoPronto(cndInvitoLeggi);
}
/* inviti e concerti: le righe dal database, titoli e luoghi dalla porta (stesso filtro della pagina). Se la porta non risponde resta «Concerto»: mai un titolo non filtrato */
function cndMieiLeggi(cb){
  var C=window.__cloud;
  C.condivisi.rpc("cnd_miei",{},function(d,err){
    var tutte=d && d.ok===true ? (d.inviti||[]).concat(d.concerti||[]) : []; if(err || !tutte.length){ cb(d,err); return; }
    C.condivisi.leggi({miei:true}, function(stato, t){
      var per={}; if(stato===200 && t) (t.inviti||[]).concat(t.concerti||[]).forEach(function(v){ per[v.id]=v; });
      tutte.forEach(function(v){ var x=per[v.id]||{}; v.titolo=x.titolo||uiT("cnd.concerto"); if(x.luogo) v.luogo=x.luogo; else delete v.luogo; });
      cb(d,err);
    });
  });
}
function cndInvitoLeggi(){
  var I=CND.I, C=window.__cloud; if(!I) return;
  if(!C || !C.condivisi){ I.stato="rete"; cndInvitoDisegna(); return; }
  if(!cndUtente()){ I.stato="accesso"; cndInvitoDisegna(); return; }
  cndMieiLeggi(function(d,err){
    if(CND.I!==I) return;
    if(err || !d || d.ok!==true){ I.stato="rete"; cndInvitoDisegna(); return; }
    var gia=(d.concerti||[]).filter(function(x){ return x.invito===I.id; })[0]; if(gia){ cndVai("/app/?condiviso="+gia.id); return; }   /* il link dell'invito resta buono per tornare al concerto */
    I.voce=(d.inviti||[]).filter(function(x){ return x.id===I.id; })[0]||null; I.concerti=(d.concerti||[]).length; I.stato=I.voce?"ok":"altro"; cndInvitoDisegna();
  });
}
function cndInvitoCorpo(I, utente){
  var em=esc((utente&&utente.email)||""), cambia='<button type="button" class="cnd-bt n" data-cnd="cambia">'+esc(uiT("cnd.cambiaAccount"))+'</button>';
  if(I.stato==="attesa") return '<h1>'+esc(uiT("cnd.leggoInvito"))+'</h1>';
  if(I.stato==="rete") return '<h1>'+esc(uiT("cnd.nonArriva"))+'</h1><p class="cnd-lead">'+esc(uiT("cnd.eRete"))+'</p><button type="button" class="cnd-bt p" data-cnd="riprovaInvito">'+esc(uiT("cnd.riprova"))+'</button>';
  if(I.stato==="accesso") return '<h1>'+esc(uiT("cnd.invitoTitolo"))+'</h1><p class="cnd-lead">'+esc(uiT("cnd.invitoAccesso"))+'</p><button type="button" class="cnd-bt p" data-cnd="entra">'+esc(uiT("cnd.entra"))+'</button><button type="button" class="cnd-bt n" data-cnd="nonOra">'+esc(uiT("cnd.nonOra"))+'</button>';
  if(I.stato==="rifiutato") return '<h1>'+esc(uiT("cnd.rifiutato"))+'</h1><p class="cnd-lead">'+esc(uiT("cnd.rifiutatoSotto"))+'</p><a class="cnd-bt n" href="/app/">'+esc(uiT("cnd.vaiEditor"))+'</a>';
  if(I.stato==="altro") return '<h1>'+esc(uiT("cnd.nonQui"))+'</h1><p class="cnd-lead">'+esc(uiT("cnd.eAltro"))+'</p><p class="cnd-no">'+esc(uiT("cnd.oScaduto"))+'</p><p class="cnd-no come">'+esc(uiT("cnd.seiEntrato"))+' '+em+'</p><div class="cnd-due">'+cambia+(I.concerti?'<button type="button" class="cnd-bt n" data-cnd="elenco">'+esc(uiT("cnd.conMe"))+'</button>':'<a class="cnd-bt n" href="/app/">'+esc(uiT("cnd.vaiEditor"))+'</a>')+'</div>';
  var v=I.voce, t=v.titolare||{}, chi=cndPrimoNome(t.nome||t.email);
  return '<p class="cnd-lead">'+esc(uiT("cnd.tiHaInvitato",{chi:t.nome||t.email||""}))+'</p><h1>'+esc(v.titolo||"")+'</h1><p class="cnd-lead g">'+esc([cndMaiusc(cndQuando(v)),v.luogo||""].filter(Boolean).join(" · "))+'</p><p class="cnd-no">'+esc(uiT("cnd.mandatoDa",{email:t.email||""}))+'</p>'+
    '<h2 class="cnd-h">'+esc(uiT("cnd.cosaPuoi"))+'</h2>'+cndRiga(null, esc(uiT("cnd.guardare")), esc(uiT("cnd.sempreAggiornati",{cosa:cndMaiusc(cndPartiFrase(v.parti))})))+(v.livello==="propone"?cndRiga(null, esc(uiT("prp.proporre")), esc(uiT("prp.proporreSotto",{chi:chi}))):"")+
    '<h2 class="cnd-h">'+esc(uiT("cnd.cosaVedeDiTe",{chi:chi}))+'</h2>'+cndRiga(null, esc(uiT("cnd.nomeEmail")), esc(uiT("cnd.puoiUscire")))+
    '<p class="cnd-no come">'+esc(uiT("cnd.seiEntrato"))+' '+em+'</p>'+(I.errore?'<p class="cnd-err" role="alert">'+esc(I.errore)+'</p>':"")+
    '<button type="button" class="cnd-bt p" data-cnd="accetta"'+(I.busy?" disabled":"")+'>'+esc(uiT("cnd.accetta"))+'</button><div class="cnd-due"><button type="button" class="cnd-bt n" data-cnd="rifiuta"'+(I.busy?" disabled":"")+'>'+esc(uiT("cnd.noGrazie"))+'</button>'+cambia+'</div>'+
    '<button type="button" class="cnd-lnk centro" data-cnd="nonOra">'+esc(uiT("cnd.nonOra"))+'</button>';
}
function cndInvitoDisegna(){ var I=CND.I; if(!I) return; cndEl("cndInvito","cnd-pag cnd-inv").innerHTML='<div class="cnd-hd">'+cndLogo()+'</div><div class="cnd-c"><div class="cnd-fin">'+cndInvitoCorpo(I,cndUtente())+'</div></div>'; }
function cndRispondi(si){
  var I=CND.I; if(!I || !I.voce || I.busy) return; I.busy=true; I.errore=""; cndInvitoDisegna();
  window.__cloud.condivisi.rpc("cnd_rispondi",{p_id:I.id, p_si:si},function(d){
    if(CND.I!==I) return; I.busy=false;
    if(d && d.ok===true){ if(si){ cndVai("/app/?condiviso="+d.progetto); return; } I.stato="rifiutato"; }
    else if(d && d.errore==="altro_indirizzo") I.stato="altro"; else I.errore=cndErrore(d&&d.errore);
    cndInvitoDisegna();
  });
}
function cndVai(u){ try{ location.replace(u); }catch(e){} }
/* Il login di riserva perde la query: la si ritrova al ritorno (chiave di sessione, tolta all'uscita dall'account). */
function cndEntra(){
  try{ sessionStorage.setItem("cndVai", location.pathname+location.search); }catch(e){}
  var C=window.__cloud; if(C && C.signIn) C.signIn(); try{ sessionStorage.removeItem("cloudReopen"); }catch(e){}
}
function cndCambiaAccount(){ var C=window.__cloud; if(C && C.condivisi) C.condivisi.esciPoi(cndEntra); }

/* ══ L'ELENCO «Condivisi con me», dentro la finestra dei progetti, e l'avviso di un invito ══ */
function cndAccount(uid){
  cndConfermaVia();
  CND.uid=uid||null; CND.daAprire=null; CND.attivo=false; CND.pasti=false; PASTI_CHI=null; CND.proposte=false; prpProgetto(); CND.miei=null; CND.viste={}; cndVia("cndPan"); cndPanChiudi(); cndVia("cndAvviso"); cndVia("cndFinestra"); CND.finBusy=false; CND.finErr="";
  cndElencoMonta(); if(CND.V){ if(CND.V.dati || CND.V.inVolo || CND.V.stato!=="attesa") cndVistaSvuota("attesa"); cndVistaRitorno(); } else if(CND.I && CND.I.stato!=="attesa") cndInvitoLeggi();
  if(!CND.V && !CND.I && uid) cndMieiCarica();
}
function cndMieiCarica(){
  var C=window.__cloud, uid=CND.uid; if(!C || !C.condivisi || !uid) return;
  cndMieiLeggi(function(d){
    if(CND.uid!==uid || !d || d.ok!==true) return;
    CND.attivo=d.attivo===true; CND.pasti=d.pasti===true; CND.proposte=d.proposte===true; CND.miei=d; cndElencoMonta(); cndAvviso(); prpProgetto();
    var chiesto=CND.daAprire; CND.daAprire=null; if(chiesto && C.currentId && C.currentId()===chiesto) cndApri();
    var su=false; try{ su=sessionStorage.getItem("cndElenco")==="1"; sessionStorage.removeItem("cndElenco"); }catch(e){}
    if(su && ((d.concerti||[]).length||(d.inviti||[]).length)){ CND.conMe=true; if(C.condivisi.apriElenco) C.condivisi.apriElenco(); }
  });
}
/* L'invito di chi ha le proposte accese (`finestra`): si apre da sé con che cosa si vede e che cosa si può fare. «Non ora» non rifiuta: resta in «Condivisi con me» */
function cndFinestra(v){ cndEl("cndFinestra","cnd-velo").innerHTML=cndFinestraHtml(v); }
function cndFinestraHtml(v){
  var t=v.titolare||{}, chi=cndPrimoNome(t.nome||t.email||""), fare=v.puo==="modifica" ? uiT("cnd.fareModifica") : v.livello==="propone" ? uiT("cnd.fareProponi",{chi:chi}) : uiT("cnd.fareGuarda");
  return '<div class="cnd-win cnd-fin2" role="dialog" aria-modal="true" aria-labelledby="cndFinT"><div class="cnd-c"><p class="cnd-no">'+esc(uiT("cnd.tiHaInvitato",{chi:t.nome||t.email||""}))+'</p><h1 id="cndFinT">'+esc(v.titolo||"")+'</h1><p class="cnd-lead g">'+esc([cndMaiusc(cndQuando(v)),v.luogo||""].filter(Boolean).join(" · "))+'</p>'+
    '<h2 class="cnd-h">'+esc(uiT("cnd.vedi"))+'</h2><p>'+esc(cndMaiusc(cndPartiFrase(v.parti)))+'</p><h2 class="cnd-h">'+esc(uiT("cnd.cosaPuoi"))+'</h2><p>'+esc(fare)+'</p>'+
    '<p class="cnd-no">'+esc(uiT("cnd.cosaVedeDiTe",{chi:chi}))+": "+esc(uiT("cnd.nomeEmail").toLowerCase())+'.</p>'+(CND.finErr?'<p class="cnd-err" role="alert">'+esc(CND.finErr)+'</p>':"")+
    '<div class="cnd-due"><button type="button" class="cnd-bt n" data-cnd="nonOraAvviso">'+esc(uiT("cnd.nonOra"))+'</button><button type="button" class="cnd-bt p" data-cnd="accettaFinestra" data-id="'+esc(v.id)+'"'+(CND.finBusy?" disabled":"")+'>'+esc(uiT("cnd.accetta"))+'</button></div></div></div>';
}
function cndAccettaFinestra(id){
  var C=window.__cloud, uid=CND.uid; if(!C || !C.condivisi || CND.finBusy) return; CND.finBusy=true; CND.finErr=""; cndAvviso();
  C.condivisi.rpc("cnd_rispondi",{p_id:id, p_si:true},function(d){
    CND.finBusy=false; if(CND.uid!==uid) return;
    if(d && d.ok===true){ cndVai("/app/?condiviso="+d.progetto); return; }
    CND.finErr=cndErrore(d&&d.errore); cndAvviso();
  });
}
function cndAvviso(){
  var v=CND.miei && (CND.miei.inviti||[])[0]; if(!v || CND.nonOra || (typeof foreignDoc==="function" && foreignDoc())){ cndVia("cndAvviso"); cndVia("cndFinestra"); return; }
  if(v.finestra){ cndVia("cndAvviso"); cndFinestra(v); return; }
  cndVia("cndFinestra");
  var t=v.titolare||{};
  cndEl("cndAvviso","cnd-avv").innerHTML='<p role="status">'+esc(uiT("cnd.tiHaInvitato",{chi:t.nome||t.email||""}))+' <b>'+esc(v.titolo||"")+'</b></p><div class="cnd-due"><a class="cnd-bt s" href="/app/?invito='+esc(v.id)+'">'+esc(uiT("cnd.vediInvito"))+'</a><button type="button" class="cnd-bt s n" data-cnd="nonOraAvviso">'+esc(uiT("cnd.nonOra"))+'</button></div>';
}
function cndElencoHtml(m){
  /* le stesse righe di «I miei»: stesse classi, stesse misure; a sinistra la data al posto dell'anteprima */
  var riga=function(v, inv){
    var t=v.titolare||{}, url=inv?"/app/?invito="+esc(v.id):"/app/?condiviso="+esc(v.id);
    var data=v.data ? '<span class="cloudData"><b>'+esc(cndData(v.data,"g"))+'</b><small>'+esc(cndData(v.data,"m"))+'</small></span>' : '<span class="cloudData vuota"><small>'+esc(uiT("cnd.dataManca"))+'</small></span>';
    return '<a class="cloudRiga cnd-a" href="'+url+'" style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:9px 0;border-top:1px solid var(--border)">'+data+
      '<div class="cloudTesto" style="flex:1;min-width:0"><div class="cloudTitolo"><span class="ct-t">'+esc(v.titolo||"")+'</span></div>'+
      '<div style="font-size:12px;color:var(--text-3)">'+esc([v.luogo||"",uiT("cnd.diChiMin",{chi:t.nome||t.email||""}),inv?uiT("cnd.daAccettare"):v.livello==="propone"?uiT("prp.collaboratore"):uiT("cnd.solaLettura")].filter(Boolean).join(" · "))+'</div></div>'+
      '<div class="cloudAzioni" style="display:flex;align-items:center;gap:2px;margin-left:auto"><span class="cloudApri">'+esc(uiT("cnd.apri"))+'</span></div></a>';
  };
  return (m.inviti||[]).map(function(v){ return riga(v,true); }).join("")+(m.concerti||[]).map(function(v){ return riga(v,false); }).join("");
}
function cndElencoMonta(){
  var corpo=document.getElementById("cloudBody"), m=CND.miei; if(!corpo || !corpo.insertBefore) return;
  ["cndTab","cndEle"].forEach(cndVia);
  var n=m ? (m.concerti||[]).length+(m.inviti||[]).length : 0; corpo.classList.toggle("cnd-con", !!(n && CND.conMe)); if(!n || !cndUtente()) return;
  var t=document.createElement("div"); t.id="cndTab"; t.className="cnd"; t.innerHTML=cndTabHtml([["miei",uiT("cnd.iMiei")],["con",uiT("cnd.conMeN",{n:n})]], CND.conMe?"con":"miei");
  corpo.insertBefore(t, corpo.children[1]||null); t.addEventListener("click", function(e){ var b=e.target.closest("[data-v]"); if(!b) return; CND.conMe=b.getAttribute("data-v")==="con"; cndElencoMonta(); });
  if(CND.conMe){ var l=document.createElement("div"); l.id="cndEle"; l.innerHTML=cndElencoHtml(m); corpo.appendChild(l); }
}

/* ══ COLLABORATORI SALVATI ══ La rubrica di chi invita: nome e indirizzo, e le parti viste l'ultima volta. La legge solo il proprietario (il database non la dà ad altri); vive nel
   pannello aperto, mai nello spazio locale. Spenta, o database senza la 0166: `rubrica` resta null e non compare niente. */
function cndRubrica(poi){
  var P=CND.P; if(!P) return;
  window.__cloud.condivisi.rpc("cnd_rubrica",{},function(d){
    if(CND.P!==P) return;
    if(d && d.ok===true && d.attivo===true){ P.rubrica=d.collaboratori||[]; P.mail=d.mail===true; cndPanDisegna(); }
    if(poi) poi();
  });
}
function cndSalvato(P, email){ var e=String(email||"").trim().toLowerCase(); return (P.rubrica||[]).filter(function(c){ return c.email===e; })[0]||null; }
function cndTrova(rubrica, q){
  q=String(q||"").trim().toLowerCase();
  return (rubrica||[]).filter(function(c){ return !q || String(c.nome).toLowerCase().indexOf(q)>=0 || String(c.email).indexOf(q)>=0; }).slice(0,5);
}
/* le parti da ricordare. A interruttore riportato a spento «dove è segnato» non si può dire: meglio niente pasti che tutti */
function cndPartiDi(c){ return cndPartiOrdina(c.parti).filter(function(p){ return p!=="pasti" || CND.pasti || c.pasti_solo!==true; }); }
function cndUsa(P, c){ P.email=c.email; P.nome=""; if(c.parti && cndPartiValide(c.parti)) { P.parti=cndPartiDi(c); P.solo=c.pasti_solo===true; } }
function cndSuggHtml(P){
  if(!P.rubrica) return "";
  var q=String(P.email||"").trim(), em=cndEmail(q);
  if(em && cndSalvato(P,em)) return '<p class="cnd-no">'+esc(uiT("cnd.salvataCome",{nome:cndSalvato(P,em).nome}))+'</p>';
  if(em) return '<div class="cnd-nuovo"><input class="cnd-f" id="cndNome" type="text" maxlength="60" autocomplete="off" placeholder="'+esc(uiT("cnd.nome"))+'" aria-label="'+esc(uiT("cnd.nome"))+'" value="'+esc(P.nome)+'"><button type="button" class="cnd-bt s" data-cnd="salvaNuovo">'+esc(uiT("cnd.salvaColl"))+'</button></div>';
  var dentro={}; (P.lista||[]).forEach(function(c){ if(c.stato==="attivo"||c.stato==="invitato") dentro[c.email]=1; });
  var t=cndTrova((P.rubrica||[]).filter(function(c){ return !dentro[c.email]; }), q);
  if(t.length) return '<div class="cnd-sg">'+t.map(function(c){ return '<button type="button" data-cnd="scegli" data-id="'+esc(c.id)+'"><b>'+esc(c.nome)+'</b><span>'+esc(c.email)+'</span></button>'; }).join("")+'</div>';
  return q && q.indexOf("@")<0 && !cndTrova(P.rubrica,q).length ? '<button type="button" class="cnd-lnk" data-cnd="nuovoNome">'+esc(uiT("cnd.nuovoColl",{nome:q}))+'</button>' : "";
}
function cndRubricaHtml(P){
  var R=P.rubrica; if(!R || !R.length) return "";
  var h='<h2 class="cnd-h"><span>'+esc(uiT("cnd.salvati",{n:R.length}))+'</span><button type="button" class="cnd-lnk" data-cnd="gest" aria-expanded="'+!!P.gest+'">'+esc(P.gest?uiT("cnd.nascondi"):uiT("cnd.mostra"))+'</button></h2>';
  if(!P.gest) return h;
  return h+R.map(function(c){
    if(P.corr===c.id) return '<div class="cnd-corr"><input class="cnd-f" id="cndCorrNome" type="text" maxlength="60" aria-label="'+esc(uiT("cnd.nome"))+'" value="'+esc(c.nome)+'"><input class="cnd-f" id="cndCorrMail" type="email" maxlength="254" autocapitalize="off" spellcheck="false" aria-label="'+esc(uiT("cnd.indirizzo"))+'" value="'+esc(c.email)+'"><div class="cnd-az"><button type="button" class="cnd-bt s p" data-cnd="corrSalva" data-id="'+esc(c.id)+'">'+esc(uiT("cnd.salva"))+'</button><button type="button" class="cnd-bt s n" data-cnd="corrNo">'+esc(uiT("cnd.annulla"))+'</button></div></div>';
    return cndRiga(null, esc(c.nome), esc(c.email), '<span class="cnd-due2"><button type="button" class="cnd-lnk" data-cnd="correggi" data-id="'+esc(c.id)+'">'+esc(uiT("cnd.correggi"))+'</button><button type="button" class="cnd-lnk" data-cnd="cancella" data-id="'+esc(c.id)+'">'+esc(uiT("cnd.cancella"))+'</button></span>');
  }).join("");
}
function cndErroreRubrica(e){ return e==="gia_salvato"?uiT("cnd.eGiaSalvato"):e==="troppi"?uiT("cnd.eTroppiSalvati"):cndErrore(e); }
/* salva (nuovo o corretto) e rilegge; `poi(ok)` */
function cndRubricaSalva(id, nome, email, parti, poi, solo){
  var P=CND.P; if(!P) return; var q={p_id:id, p_nome:nome, p_email:email, p_parti:parti}; if(CND.pasti && typeof solo==="boolean") q.p_solo=solo;
  window.__cloud.condivisi.rpc("cnd_rubrica_salva",q,function(d){
    if(CND.P!==P) return;
    if(!d || d.ok!==true){ P.msg=cndErroreRubrica(d&&d.errore); cndPanDisegna(); if(poi) poi(false); return; }
    cndRubrica(function(){ if(poi) poi(true); });
  });
}
function cndSalvaNuovo(){
  var P=CND.P; if(!P) return; var em=cndEmail(P.email), nome=String(P.nome||"").trim();
  if(!em) return cndDi(uiT("cnd.eMail"));
  if(!nome){ cndDi(uiT("cnd.eNome")); var i=document.getElementById("cndNome"); if(i) i.focus(); return; }
  cndRubricaSalva(null, nome, em, cndPartiOrdina(P.parti), function(ok){ if(ok && CND.P===P){ P.nome=""; cndDi(uiT("cnd.salvato")); } }, !!P.solo);
}
function cndCancella(id){
  var P=CND.P, c=((P&&P.rubrica)||[]).filter(function(x){ return x.id===id; })[0]; if(!c) return;
  cndConferma({icon:"warn", title:uiT("cnd.cancellaTitolo",{nome:c.nome}), message:uiT("cnd.cancellaMsg"), confirmText:uiT("cnd.cancella"), cancelText:uiT("cnd.annulla")}, function(){
    if(CND.P!==P) return;
    window.__cloud.condivisi.rpc("cnd_rubrica_togli",{p_id:id},function(d){ if(CND.P!==P) return; if(!d || d.ok!==true){ cndDi(cndErrore(d&&d.errore)); return; } cndRubrica(); });
  });
}

/* ══ LA MAIL D'INVITO ══ La manda la funzione, con le sue guardie: qui si dice solo com'è andata. Se non parte, l'invito resta valido. */
function cndMotivo(m){ return m==="destinatario"?uiT("cnd.mDestinatario"):m==="troppe"?uiT("cnd.mTroppe"):m==="presto"?uiT("cnd.mPresto"):m==="spento"?uiT("cnd.mSpento"):uiT("cnd.mErrore"); }
function cndMailManda(invito, poi){
  var C=window.__cloud;
  if(!C || !C.condivisi.invita){ poi({inviata:false}); return; }
  C.condivisi.invita({invito:invito, lingua:cndLingua()}, function(stato, d){ poi(stato===200 && d && d.ok===true ? d : {inviata:false}); });
}
function cndRimanda(){
  var P=CND.P, c=cndRigaDi(P&&P.aperta); if(!c || P.busy || !cndPanVale(P)) return;
  P.busy=true; P.msg=uiT("cnd.mandando"); cndPanDisegna();
  cndMailManda(c.id, function(x){ if(CND.P!==P) return; cndDi(x.inviata ? uiT("cnd.inviata",{email:c.email}) : uiT("cnd.nonPartita",{perche:cndMotivo(x.motivo)})); });
}
function cndProntoHtml(P){
  var x=P.pronto; if(!x) return "";
  var m=P.mail ? x.mail : undefined, tit, sotto;
  if(m==="invio"){ tit=uiT("cnd.mandando"); sotto=""; }
  else if(m && m.inviata){ tit=uiT("cnd.inviata",{email:x.email}); sotto=uiT("cnd.ancheTu"); }
  else if(m){ tit=uiT("cnd.creatoNonPartita",{email:x.email}); sotto=uiT("cnd.nonPartita",{perche:cndMotivo(m.motivo)})+" "+uiT("cnd.valeLoStesso"); }
  else { tit=uiT("cnd.pronto",{email:x.email}); sotto=uiT("cnd.prontoSotto"); }
  return '<div class="cnd-pronto" role="status"><b>'+esc(tit)+'</b>'+(sotto?'<p class="cnd-no">'+esc(sotto)+'</p>':"")+(x.solo?'<p class="cnd-no am">'+esc(uiT("cnd.pastiOraSegna"))+'</p>':"")+'<textarea id="cndTesto" readonly rows="9" aria-label="'+esc(uiT("cnd.testoInvito"))+'">'+esc(x.testo)+'</textarea><div class="cnd-az"><button type="button" class="cnd-bt s p" data-cnd="copiaTesto">'+esc(uiT("cnd.copiaTesto"))+'</button>'+(typeof navigator!=="undefined"&&navigator.share?'<button type="button" class="cnd-bt s" data-cnd="mandaTesto">'+esc(uiT("cnd.manda"))+'</button>':"")+'</div></div>';
}

/* ══ «NON SCRIVERMI PIÙ» ══ Ci si arriva dalla mail, senza account. Aprire la pagina non blocca niente: serve il tocco. */
function cndBastaAvvia(codice){
  document.body.classList.add("cnd-su","cnd-invito"); CND.B={codice:codice, stato:"chiedi"};
  try{ history.replaceState(null,"",location.pathname); var m=document.createElement("meta"); m.name="robots"; m.content="noindex,nofollow"; document.head.appendChild(m); }catch(e){}
  cndBastaDisegna(); cndCopri();
}
function cndBastaDisegna(){
  var B=CND.B; if(!B) return; var fatto=B.stato==="fatto";
  cndEl("cndBasta","cnd-pag cnd-inv").innerHTML='<div class="cnd-hd">'+cndLogo()+'</div><div class="cnd-c"><div class="cnd-fin" role="status"><h1>'+esc(fatto?uiT("cnd.bastaFatto"):uiT("cnd.bastaTitolo"))+'</h1><p class="cnd-lead">'+esc(fatto?uiT("cnd.bastaFattoSotto"):B.stato==="rotto"?uiT("cnd.linkRotto"):B.stato==="rete"?uiT("cnd.eRete"):uiT("cnd.bastaSotto"))+'</p>'+
    (fatto||B.stato==="rotto"?'<a class="cnd-bt n" href="/">'+esc(uiT("cnd.vaiEditor"))+'</a>':'<button type="button" class="cnd-bt p" data-cnd="basta"'+(B.stato==="invio"?" disabled":"")+'>'+esc(uiT("cnd.bastaSi"))+'</button>')+'</div></div>';
}
function cndBasta(){
  var B=CND.B; if(!B || B.stato==="invio") return; B.stato="invio"; cndBastaDisegna();
  var n=0; (function aspetta(){
    var C=window.__cloud; if(C && C.condivisi && C.condivisi.basta) return C.condivisi.basta(B.codice, function(stato){ B.stato=stato===200?"fatto":stato===404?"rotto":"rete"; cndBastaDisegna(); });
    if(++n>100){ B.stato="rete"; cndBastaDisegna(); return; } setTimeout(aspetta,100);
  })();
}

/* ══ IL TITOLARE ══ */
/* «Condividi» apre questo pannello solo se la condivisione è accesa per l'account e il progetto è online; altrimenti la finestra del link, come sempre. */
function cndApri(){
  var C=window.__cloud; if(!CND.attivo || !C || !C.condivisi || !cndUtente() || window.__consultMode) return false;
  var P=CND.P={id:C.currentId&&C.currentId(), email:"", parti:["palco","orari","scaletta"], lista:null, aperta:null, modifica:null, pronto:null, msg:"", busy:false, epoch:window.__docEpoch||0, rubrica:null, mail:false, nome:"", gest:false, corr:null, solo:false, modSolo:null, livello:"guarda", prp:false, link:undefined, foglio:null, nomeInvito:"", persona:null, lavorato:null};
  document.body.classList.add("cnd-su"); cndVia("prpAvviso"); cndPanDisegna(); cndRubrica(); if(PRP) prpLeggi();
  cndOnline(function(id){ if(CND.P!==P) return; if(!id){ P.msg=uiT("cnd.nonSalvato"); P.rotto=true; cndPanDisegna(); return; } P.id=id; cndChi(); cndLavorato(); });
  return true;
}
/* /app/?p=…&apri=collaboratori: se la condivisione è accesa lo dice il server, un attimo dopo l'apertura. Spenta = non si apre niente: la finestra del link ne creerebbe uno. */
function cndApriQuandoSiSa(){ var C=window.__cloud; if(cndApri() || CND.miei) return; CND.daAprire=C && C.currentId ? C.currentId() : null; }
/* il server legge il progetto salvato: prima dell'anteprima e dell'invito, quello che si è appena scritto deve essere online */
function cndOnline(cb){
  var C=window.__cloud, ep=window.__docEpoch||0, fine=function(ok){ cb(ok && ep===(window.__docEpoch||0) ? C.currentId() : null); };
  if(window.__projLocked) return fine(true);
  try{ save(); }catch(e){}
  if(C.currentId()) return window.flushCloudAutosave ? window.flushCloudAutosave(fine) : fine(true);
  C.save(function(id){ fine(!!id); }, true);
}
function cndChi(poi){
  var P=CND.P; if(!P || !P.id) return;
  window.__cloud.condivisi.rpc("cnd_chi",{p_progetto:P.id},function(d){
    if(CND.P!==P) return;
    if(!d || d.ok!==true){ P.msg=cndErrore(d&&d.errore); } else if(d.attivo!==true){ CND.attivo=false; cndPanChiudi(); return; } else { P.link=d.link===true; P.lista=d.condivisi||[]; }   /* `link`: il database sa fare gli inviti con un link (0169) */
    if(poi) poi(!!(d && d.ok===true));
    cndPanDisegna();
  });
}
/* «Hai già lavorato con»: chi ha accettato almeno un invito. L'elenco lo fa il database; qui si sceglie una riga, mai un indirizzo scritto a mano */
function cndLavorato(){
  var P=CND.P; if(!P || !P.id || !CND.proposte) return;
  window.__cloud.condivisi.rpc("cnd_lavorato",{p_progetto:P.id},function(d){ if(CND.P!==P) return; P.lavorato=d&&d.ok===true ? d.persone||[] : []; cndPanDisegna(); });
}
function cndDiretto(){
  var P=CND.P; if(!P || P.busy || !P.id || !P.persona || !cndPartiValide(P.parti)) return;
  var x=P.persona, parti=cndPartiOrdina(P.parti), lv=P.livello, chi=x.nome||x.email; P.busy=true; P.msg=uiT("cnd.invito1"); cndPanDisegna();
  cndOnline(function(id){   /* prima si salva: chi entra deve vedere il concerto com'è adesso */
    if(CND.P!==P) return;
    if(!cndPanVale(P) || id!==P.id){ cndDi(uiT("cnd.nonSalvato")); return; }
    window.__cloud.condivisi.rpc("cnd_diretto",{p_progetto:P.id, p_persona:x.id, p_parti:parti, p_livello:lv},function(d){
      if(CND.P!==P) return; P.busy=false;
      if(!d || d.ok!==true){ P.msg=d&&d.errore==="non_trovato" ? uiT("cnd.eNonDiretto") : cndErrore(d&&d.errore); cndPanDisegna(); cndLavorato(); cndChi(); return; }
      P.foglio=null; P.persona=null; cndDi(uiT("cnd.invitatoDiretto",{chi:chi})); cndChi(); cndLavorato();
    });
  });
}
/* il pannello vale solo per il progetto da cui è stato aperto: con un altro documento sotto si chiude, e niente parte */
function cndPanVale(P){
  var C=window.__cloud; if(CND.P!==P) return false;
  if(P.epoch===(window.__docEpoch||0) && (!P.id || !C || C.currentId()===P.id)) return true;
  cndPanChiudi(); return false;
}
function cndDocCambiato(){ if(CND.P) cndPanChiudi(); }
function cndPanChiudi(){ CND.P=null; if(PRP){ PRP.msg=""; PRP.ora=null; } cndVia("cndPan"); cndProvaChiudi(); document.body.classList.remove("cnd-su"); cndPanPosto(); }
/* dal computer il pannello sta di fianco: la tela si stringe a ciò che resta e il palco si riadatta; chiudendo torna la vista di prima */
function cndPanPosto(){
  var m=document.querySelector("main"), e=document.getElementById("cndPan"); if(!m || !m.style) return;
  var dove=CND.posto, r=e&&e.getBoundingClientRect(), k=0;
  if(r && r.left>0){ m.style.marginRight=""; k=Math.max(0, Math.round(m.getBoundingClientRect().right-r.left)); }
  m.style.marginRight=k?k+"px":"";
  if((dove?dove.k:0)===k) return;
  if(k){ CND.posto={k:k, vista:dove?dove.vista:{x:vb.x,y:vb.y,w:vb.w,h:vb.h,sua:vistaUtente,doc:window.__docEpoch||0}}; try{ fit(); }catch(x){} }
  else { CND.posto=null; try{ if(dove.vista.sua && dove.vista.doc===(window.__docEpoch||0)){ vb.x=dove.vista.x; vb.y=dove.vista.y; vb.w=dove.vista.w; vb.h=dove.vista.h; vistaUtente=true; render(); } else fit(); }catch(x){} }
}
function cndCaselle(parti, dove, solo, segnati, semplici){
  var chi=CND.pasti && !semplici;
  return '<div class="cnd-ck">'+["palco","nomi","orari","pasti","scaletta","logistica","note"].filter(function(p){ return p!=="pasti" || !chi; }).map(function(p){ return '<label'+(p==="note"?' class="larga"':"")+'><input type="checkbox" data-cnd="parte" data-dove="'+dove+'" value="'+p+'"'+(parti.indexOf(p)>=0?" checked":"")+'><span>'+esc(cndParteNome(p))+'</span></label>'; }).join("")+'</div>'+(chi ? cndPastiHtml(cndPastiModo(parti, solo), dove, segnati) : parti.indexOf("orari")>=0 && parti.indexOf("pasti")<0 ? '<p class="cnd-no">'+esc(uiT("cnd.pastiSpenti"))+'</p>' : "");
}
function cndStatoFrase(c){
  return c.stato==="attivo" ? (c.vede?uiT("cnd.stAttivo",{cosa:cndPartiFrase(c.parti, CND.pasti && c.pasti_solo)}):uiT("cnd.stSenzaPalco")) : c.stato==="invitato" ? uiT("cnd.stInvitato") : c.stato==="scaduto" ? uiT("cnd.stScaduto") :
    c.stato==="rifiutato" ? uiT("cnd.stRifiutato") : c.stato==="uscito" ? uiT("cnd.stUscito") : uiT("cnd.stTolto");
}
function cndChiHtml(P){
  if(!P.lista) return '<p class="cnd-no">'+esc(P.rotto?"":uiT("cnd.leggo"))+'</p>';
  var dentro=P.lista.filter(function(c){ return c.stato==="attivo"||c.stato==="invitato"; }), vivi={}; dentro.forEach(function(c){ vivi[c.email]=1; });
  var visti={}, fuori=P.lista.filter(function(c){ if(dentro.indexOf(c)>=0||vivi[c.email]||visti[c.email]) return false; visti[c.email]=1; return true; });
  return (dentro.length?"":'<p class="cnd-no">'+esc(uiT("cnd.nessuno"))+'</p>')+dentro.map(function(c){
    var su=P.aperta===c.id, m=P.modifica||c.parti||[], sol=P.modSolo===null ? c.pasti_solo===true : P.modSolo, cambiato=su && (cndPartiOrdina(m).join()!==cndPartiOrdina(c.parti).join() || !!CND.pasti && cndPastiModo(m, sol)!==cndPastiModo(c.parti, c.pasti_solo));
    var nome=c.nome||(cndSalvato(P,c.email)||{}).nome;
    return '<div class="cnd-v'+(su?" su":"")+'">'+cndRiga(null, esc(nome||c.email), (nome?esc(c.email)+"<br>":"")+esc(cndStatoFrase(c)), '<button type="button" class="cnd-bt s n" data-cnd="apriRiga" data-id="'+esc(c.id)+'" aria-expanded="'+su+'">'+esc(!CND.proposte?uiT("cnd.guarda"):c.livello==="propone"?uiT("prp.collaboratore"):uiT("cnd.solaLettura"))+" "+CND_GIU+'</button>')+
      (su?'<div class="cnd-sotto">'+prpRuoloHtml(c.livello,"riga",c.parti||[])+prpAutoHtml(c,cndPrimoNome(nome||c.email))+cndCaselle(m,"riga",sol,c.pasti_segnati||[])+'<div class="cnd-az">'+(cambiato?'<button type="button" class="cnd-bt s p" data-cnd="salvaRiga">'+esc(uiT("cnd.salva"))+'</button>':CND.pasti?'<button type="button" class="cnd-bt s" data-cnd="comeVede">'+esc(uiT("cnd.comeVede",{chi:cndPrimoNome(nome||c.email)}))+'</button>':"")+
        (c.stato==="invitato"&&P.mail?'<button type="button" class="cnd-bt s" data-cnd="rimanda"'+(P.busy?" disabled":"")+'>'+esc(uiT("cnd.rimanda"))+'</button>':"")+(c.stato==="invitato"?'<button type="button" class="cnd-bt s" data-cnd="copiaRiga">'+esc(uiT("cnd.copiaInvito"))+'</button>':"")+'<button type="button" class="cnd-bt s r" data-cnd="togli">'+esc(uiT("cnd.togli"))+'</button></div></div>':"")+'</div>';
  }).join("")+(fuori.length?'<div class="cnd-ex">'+fuori.map(function(c){ return '<p><span>'+esc(c.email)+' · '+esc(cndStatoFrase(c))+'</span><button type="button" class="cnd-lnk" data-cnd="rifai" data-id="'+esc(c.id)+'">'+esc(uiT("cnd.rifai"))+'</button></p>'; }).join("")+'</div>':"");
}
function cndProvaTesto(em){ var n=cndNomeDaEmail(em); return n ? uiT("cnd.provaCome",{chi:n}) : uiT("cnd.provaComeChi"); }
function cndAltriHtml(){
  return '<h2 class="cnd-h"><span>'+esc(uiT("cnd.perGliAltri"))+'</span></h2>'+cndRiga(null, esc(uiT("cnd.linkGuardare")), esc(uiT("cnd.linkSotto")), '<button type="button" class="cnd-bt s" data-cnd="link">'+esc(uiT("cnd.linkApri"))+'</button>', "ult");
}
function cndFraseSotto(P){ return CND.proposte ? prpFraseRuolo(P.livello) : uiT("cnd.puoGuardare"); }
/* Con la 0169 il pannello è «Collaboratori» (invito con un link, disegno approvato il 02/01/2027); senza, resta quello dell'invito per indirizzo. */
function cndPanHtml(P){
  if(P.prp) return prpPaginaHtml(P);
  var tit=String(state.titolo||"").trim()||uiT("cnd.senzaTitolo"), q=cndData(state.evDate), ok=cndPartiValide(P.parti);
  var testa='<div class="cnd-hd"><button type="button" class="cnd-bk" data-cnd="chiudiPan" aria-label="'+esc(uiT("cnd.chiudi"))+'">'+CND_INDIETRO+CND_CHIUDI+'</button><div class="cnd-ht"><h1 id="cndPanT">'+esc(P.link===false?uiT("cnd.condividiCon"):uiT("cnd.collaboratori"))+'</h1><p>'+esc(tit+(q?", "+q:""))+'</p></div></div><div class="cnd-c">';
  if(P.link===undefined) return testa+'<p class="cnd-no" role="status">'+esc(P.msg||uiT("cnd.leggo"))+'</p></div>';
  if(P.link) return testa+prpIngresso()+cndCollabHtml(P)+'</div>'+cndFoglioHtml(P);
  return testa+prpIngresso()+
    '<form id="cndForm" class="cnd-form" novalidate><input class="cnd-f" id="cndMail" type="'+(P.rubrica?"text":"email")+'" inputmode="email" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="254" placeholder="'+esc(P.rubrica?uiT("cnd.scriviNomeMail"):uiT("cnd.scriviMail"))+'" aria-label="'+esc(P.rubrica?uiT("cnd.scriviNomeMail"):uiT("cnd.scriviMail"))+'" value="'+esc(P.email)+'"><button type="submit" class="cnd-bt p" id="cndInvitaB"'+(P.busy||!ok||!P.id?" disabled":"")+'>'+esc(uiT("cnd.invita"))+'</button></form>'+
    '<div id="cndSugg">'+cndSuggHtml(P)+'</div>'+prpRuoloHtml(P.livello,"nuovo",P.parti)+
    '<p class="cnd-no" id="cndMsg" role="status">'+esc(P.msg||cndFraseSotto(P))+'</p>'+
    cndProntoHtml(P)+
    '<h2 class="cnd-h"><span>'+esc(uiT("cnd.cosaVede"))+'</span><button type="button" class="cnd-lnk" id="cndProvaB" data-cnd="prova"'+(ok&&P.id?"":" disabled")+'>'+esc(cndProvaTesto(P.email))+'</button></h2>'+cndCaselle(P.parti,"nuovo",P.solo)+
    '<p class="cnd-no">'+esc(ok?uiT("cnd.nonSiMostrano"):uiT("cnd.scegliUna"))+'</p>'+
    '<h2 class="cnd-h"><span>'+esc(uiT("cnd.chiHa"))+'</span></h2>'+cndChiHtml(P)+cndRubricaHtml(P)+cndAltriHtml()+'</div>';
}

/* ══ «COLLABORATORI» ══ Chi è entrato (con quale indirizzo), gli inviti in attesa, e «Invita». */
function cndNomeRiga(c){ return c.etichetta || c.nome || c.email || uiT("cnd.invitoLink"); }
function cndElencoParti(a){ return cndMaiusc(cndPartiOrdina(a).filter(function(p){ return CND_SCHEDE.indexOf(p)>=0; }).map(function(p){ return cndParteNome(p).toLowerCase(); }).join(", ")); }
function cndGiorno(t){ var d=new Date(t); return isNaN(d.getTime()) ? "" : ("0"+d.getDate()).slice(-2)+"/"+("0"+(d.getMonth()+1)).slice(-2); }
function cndAccesso(t){ var d=new Date(t||""); if(isNaN(d.getTime())) return ""; return d.toDateString()===new Date().toDateString() ? uiT("cnd.accessoOggi",{ora:cndOra(d.getTime())}) : uiT("cnd.accessoIl",{data:cndGiorno(d.getTime())}); }
function cndAzione(a, id, testo){ return '<button type="button" class="cnd-lnk" data-cnd="'+a+'" data-id="'+id+'">'+esc(testo)+'</button>'; }
function cndPersona(P, c){
  var su=P.aperta===c.id, m=(su&&P.modifica)||c.parti||[], sol=su&&P.modSolo!==null ? P.modSolo : c.pasti_solo===true, cambiato=su && (cndPartiOrdina(m).join()!==cndPartiOrdina(c.parti).join() || !!CND.pasti && cndPastiModo(m, sol)!==cndPastiModo(c.parti, c.pasti_solo)), nome=cndNomeRiga(c), id=esc(c.id), righe=[], az;
  if(c.stato==="attivo"){
    if(c.email && c.email!==nome) righe.push(esc(c.email));
    var quando=cndAccesso(c.risposto_il); if(quando) righe.push(esc(quando));
    if(!c.vede) righe.push('<em>'+esc(uiT("cnd.stSenzaPalco"))+'</em>');
    az=cndAzione("togliRiga", id, uiT("cnd.togliBreve"));
  } else if(c.link){
    righe.push('<em>'+esc(uiT("cnd.nonUsato"))+'</em>'+(c.scade_il?esc(uiT("cnd.scadeIl",{data:cndGiorno(c.scade_il)})):""));
    az=cndAzione("copiaLink", id, uiT("cnd.copiaNuovo"))+cndAzione("togliRiga", id, uiT("cnd.annulla"));
  } else {
    righe.push(esc(uiT("cnd.stInvitato")));
    az=cndAzione("copiaRiga", id, uiT("cnd.copiaInvito"))+cndAzione("togliRiga", id, uiT("cnd.annulla"));
  }
  if(CND.proposte) righe.push(esc(c.chiede_modifica && c.stato==="invitato" ? uiT("prp.lvDaConfermare") : prpLivelloNome(prpLivelloDi(c))));
  righe.push(esc(cndElencoParti(c.parti)));
  /* toccando la riga si cambia che cosa vede */
  return '<div class="cnd-p"><div class="cnd-pr"><button type="button" class="cnd-pd" data-cnd="apriRiga" data-id="'+id+'" aria-expanded="'+su+'"><b>'+esc(nome)+'</b>'+righe.map(function(r){ return '<span>'+r+'</span>'; }).join("")+'</button><span class="cnd-pa">'+az+'</span></div>'+
    (su?'<div class="cnd-sotto">'+prpLivelliHtml(prpLivelloDi(c), c.id, c.parti)+cndCaselle(m,"riga",sol,c.pasti_segnati||[])+(cambiato?'<div class="cnd-az"><button type="button" class="cnd-bt s p" data-cnd="salvaRiga">'+esc(uiT("cnd.salva"))+'</button></div>':"")+'</div>':"")+'</div>';
}
function cndCollabHtml(P){
  var msg='<p class="cnd-no cnd-msg" id="cndMsg" role="status">'+esc(P.msg||"")+'</p>';
  if(!P.lista) return msg+'<p class="cnd-no">'+esc(P.rotto?"":uiT("cnd.leggo"))+'</p>';
  var dentro=P.lista.filter(function(c){ return c.stato==="attivo"; }), attesa=P.lista.filter(function(c){ return c.stato==="invitato"; }), vivi={};
  dentro.concat(attesa).forEach(function(c){ if(c.email) vivi[c.email]=1; });
  /* Fra le righe chiuse: senza indirizzo né nome non dicono niente; un link annullato prima dell'uso non è la storia di nessuno; gli scaduti restano 7 giorni, come nell'app */
  var visti={}, settimana=Date.now()-7*864e5, fuori=P.lista.filter(function(c){
    if(c.stato==="attivo"||c.stato==="invitato"||(!c.email && (!c.etichetta || (c.link && c.stato!=="scaduto")))) return false;
    if(c.stato==="scaduto" && new Date(c.scade_il).getTime()<settimana) return false;
    var k=c.email||c.id; if(vivi[k]||visti[k]) return false; visti[k]=1; return true; });
  var titolo=function(t){ return '<h2 class="cnd-h"><span>'+esc(t)+'</span></h2>'; }, persone=function(a){ return a.map(function(c){ return cndPersona(P,c); }).join(""); };
  var conf=CND.proposte ? dentro.filter(function(c){ return c.chiede_modifica; }).map(function(c){ return {condiviso:c.id, email:c.email, nome:c.etichetta||c.nome}; }) : [];
  return msg+prpConfermeHtml(conf)+titolo(uiT("cnd.chiPuo",{n:dentro.length}))+(dentro.length?persone(dentro):'<p class="cnd-no">'+esc(uiT("cnd.nessuno"))+'</p>')+
    (attesa.length?titolo(uiT("cnd.attesaN",{n:attesa.length}))+persone(attesa):"")+
    (fuori.length?'<div class="cnd-ex">'+fuori.map(function(c){ return '<p><span>'+esc(cndNomeRiga(c))+' · '+esc(cndStatoFrase(c))+'</span>'+cndAzione("rifai", esc(c.id), uiT("cnd.rifai"))+'</p>'; }).join("")+'</div>':"")+
    '<p class="cnd-no">'+esc(uiT("cnd.soloTu"))+'</p><button type="button" class="cnd-bt p cnd-largo" data-cnd="nuovo">'+esc(uiT("cnd.invita"))+'</button>'+cndAltriHtml();
}

/* ══ I DUE FOGLI DELL'INVITO ══ «Che cosa vede» e «Manda l'invito». Il messaggio e il link li scrive il servizio e restano in memoria: si perdono chiudendo il foglio. */
function cndFoglioHtml(P){
  var F=P.foglio; if(!F) return "";
  var foglio=function(t, sotto, dentro){ return '<div class="cnd-ombra" data-cnd="chiudiFoglio"></div><div class="cnd-fg" role="dialog" aria-modal="true" aria-labelledby="cndFgT"><div class="cnd-fgt"><div class="cnd-ht"><h2 id="cndFgT">'+esc(t)+'</h2><p>'+esc(sotto)+'</p></div><button type="button" class="cnd-bk x" data-cnd="chiudiFoglio" aria-label="'+esc(uiT("cnd.chiudi"))+'">'+CND_CHIUDI+'</button></div><div class="cnd-fgc">'+dentro+'</div></div>'; };
  var bt=function(cl, a, testo, extra){ return '<button type="button" class="cnd-bt '+cl+'" data-cnd="'+a+'"'+(extra||"")+'>'+esc(testo)+'</button>'; };
  if(F.passo==="chi") return foglio(uiT("cnd.invita"), uiT("cnd.lavoratoCon"),
    '<div class="cnd-lav">'+(P.lavorato||[]).map(function(x){ return '<button type="button" class="cnd-pers" data-cnd="persona" data-id="'+esc(x.id)+'"><b>'+esc(x.nome||x.email)+'</b>'+(x.nome?'<span>'+esc(x.email)+'</span>':"")+'</button>'; }).join("")+'</div>'+bt("n cnd-largo","altra",uiT("cnd.altraPersona")));
  if(F.passo==="manda"){
    var m=F.messaggio[F.lingua]||F.messaggio.it, cosa=cndPartiFrase(F.parti);
    return foglio(uiT("cnd.mandaInvito"), F.nome ? F.nome+": "+cosa : cndMaiusc(cosa),
      '<textarea id="cndTesto" readonly rows="9" aria-label="'+esc(uiT("cnd.testoInvito"))+'">'+esc(m)+'</textarea>'+bt("p cnd-largo","copiaMsg",uiT("cnd.copiaMsg"))+
      '<div class="cnd-due"><a class="cnd-bt n" href="https://wa.me/?text='+encodeURIComponent(m)+'" target="_blank" rel="noopener noreferrer">WhatsApp</a>'+(typeof navigator!=="undefined"&&navigator.share&&(!CND.proposte||window.innerWidth<=880)?bt("n","mandaMsg",uiT("cnd.condividiSistema")):"")+'</div>'+
      (CND.proposte ? '<p class="cnd-lg"><button type="button" class="cnd-lnk" data-cnd="lingua" data-v="'+(F.lingua==="it"?"en":"it")+'">'+esc(F.lingua==="it"?uiT("cnd.lingEn"):uiT("cnd.lingIt"))+'</button></p>' :
      '<div class="cnd-due" role="group" aria-label="'+esc(uiT("cnd.linguaMsg"))+'">'+["it","en"].map(function(l){ return bt("n","lingua",l==="it"?uiT("cnd.lingIt"):uiT("cnd.lingEn"),' data-v="'+l+'" aria-pressed="'+(F.lingua===l)+'"'); }).join("")+'</div>')+
      '<p class="cnd-no">'+esc(uiT("cnd.unaSola"))+'</p>'+bt("n cnd-largo","chiudiFoglio",uiT("cnd.fine")));
  }
  var ok=cndPartiValide(P.parti), x=CND.proposte ? P.persona : null, fermo=P.busy||!ok||!P.id?" disabled":"";
  return foglio(uiT("cnd.cosaVede"), x ? x.nome||x.email : CND.proposte ? uiT("prp.sceltaDue") : uiT("cnd.puoGuardare"),
    cndCaselle(P.parti,"invito",false,null,true)+'<p class="cnd-no">'+esc(ok?uiT("cnd.nonSiMostranoBreve"):uiT("cnd.scegliUna"))+'</p>'+
    (CND.proposte ? '<h3 class="cnd-h"><span>'+esc(uiT("prp.puoFare"))+'</span></h3>'+prpLivelliHtml(P.livello,"nuovo",P.parti)+(P.livello==="modifica"&&!x?'<p class="cnd-no">'+esc(uiT("prp.confermiDopo"))+'</p>':"") : "")+
    '<button type="button" class="cnd-lnk" data-cnd="prova"'+(ok&&P.id?"":" disabled")+'>'+esc(uiT("cnd.provaComeChi"))+'</button>'+
    (x ? "" : '<label class="cnd-et" for="cndChiE">'+esc(uiT("cnd.perChi"))+'</label><input class="cnd-f" id="cndChiE" type="text" maxlength="60" autocomplete="off" value="'+esc(P.nomeInvito)+'"><p class="cnd-no">'+esc(uiT("cnd.loVediSolo"))+'</p>')+
    (P.msg?'<p class="cnd-err" role="status">'+esc(P.msg)+'</p>':"")+
    (CND.proposte ? '<div class="cnd-fisso">'+(x ? bt("p cnd-largo","diretto",uiT("cnd.invita"),fermo) : bt("p cnd-largo","crea",uiT("cnd.creaInvito"),fermo))+'</div>' : bt("p cnd-largo","crea",uiT("cnd.creaInvito"),fermo)));
}
function cndErroreLink(st, d){
  var e=d&&d.errore;
  if(st===401) return uiT("cnd.eAccesso");
  if(st===429) return uiT("cnd.eTroppi");
  if(st!==200 || !e) return uiT("cnd.eRete");
  return e==="spento"?uiT("cnd.eSpenti"):e==="scaduto"?uiT("cnd.eScaduto"):e==="da_rifare"?uiT("cnd.eDaRifare"):cndErrore(e);
}
/* un no chiaro del servizio (o «entra di nuovo», o «troppi») dice che l'invito non c'è; tutto il resto lascia il dubbio */
function cndEsitoIncerto(st, d){ return st!==401 && st!==429 && st!==400 && !(st===200 && !!d && typeof d.ok==="boolean"); }
/* risposta persa o a metà: l'invito può esserci. Si chiude il foglio, si rilegge l'elenco e lo si dice, prima che se ne faccia un altro. */
function cndForse(P){
  var avviso=uiT("cnd.eForse"); P.foglio=null; P.busy=false; P.msg=avviso; cndPanDisegna();
  var c=document.querySelector("#cndPan .cnd-c"); if(c) c.scrollTop=0;
  cndChi(function(letto){ P.msg=letto?avviso:avviso+" "+uiT("cnd.eRete"); });
}
function cndLinkChiama(corpo, poi){ var C=window.__cloud; if(!C || !C.condivisi || !C.condivisi.link){ poi(0,null); return; } C.condivisi.link(corpo, poi); }
/* la risposta di «crea» e di «copia» è la stessa: il foglio «Manda l'invito» */
function cndArrivato(P, st, d){
  P.busy=false;
  if(st!==200 || !d || d.ok!==true || !d.messaggio){ P.msg=cndErroreLink(st,d); cndPanDisegna(); return false; }
  P.msg=""; P.foglio={passo:"manda", nome:d.nome, parti:d.parti, messaggio:d.messaggio, lingua:cndLingua()}; cndPanDisegna(); return true;
}
function cndCrea(){
  var P=CND.P; if(!P || P.busy || !P.id || !cndPartiValide(P.parti)) return;
  P.busy=true; P.msg=uiT("cnd.invito1"); cndPanDisegna(); var parti=cndPartiOrdina(P.parti), nome=String(P.nomeInvito||"").trim();
  cndOnline(function(id){   /* prima si salva: chi entra deve vedere il concerto com'è adesso */
    if(CND.P!==P) return;
    if(!cndPanVale(P) || id!==P.id){ cndDi(uiT("cnd.nonSalvato")); return; }
    var corpo={azione:"crea", concerto:P.id, parti:parti, nome:nome}; if(CND.proposte && P.livello!=="guarda") corpo.livello=P.livello;
    cndLinkChiama(corpo, function(st, d){
      if(CND.P!==P) return;
      if(cndEsitoIncerto(st,d)){ cndForse(P); return; }
      if(!P.foglio){ P.busy=false; P.msg=""; cndPanDisegna(); cndChi(); return; }   /* foglio chiuso nel frattempo: l'invito, se c'è, sta in elenco */
      if(cndArrivato(P, st, d)){ P.nomeInvito=""; cndChi(); }
    });
  });
}
function cndCopiaLink(id){
  var P=CND.P; if(!P || P.busy || !cndPanVale(P)) return;
  P.busy=true; P.msg=uiT("cnd.invito1"); cndPanDisegna();
  cndLinkChiama({azione:"copia", invito:id}, function(st, d){ if(CND.P!==P) return; if(!cndArrivato(P, st, d)) cndChi(); });
}
function cndAscoltaNome(P){ var n=document.getElementById("cndNome"); if(n){ n.addEventListener("input", function(){ P.nome=n.value; }); n.addEventListener("keydown", function(e){ if(e.key==="Enter"){ e.preventDefault(); cndSalvaNuovo(); } }); } }
function cndPanDisegna(){
  var P=CND.P; if(!P) return; var e=cndEl("cndPan","cnd-lato"), c=e.querySelector(".cnd-c"), su=c?c.scrollTop:0, f=document.activeElement&&document.activeElement.id, fg=e.querySelector(".cnd-fgc"), giu=fg?fg.scrollTop:0, fuoco=prpFuoco();
  e.setAttribute("role","dialog"); e.setAttribute("aria-labelledby","cndPanT"); e.innerHTML=cndPanHtml(P);
  c=e.querySelector(".cnd-c"); if(c) c.scrollTop=su; fg=e.querySelector(".cnd-fgc"); if(fg) fg.scrollTop=giu;
  var ch=document.getElementById("cndChiE"); if(ch){ ch.addEventListener("input", function(){ P.nomeInvito=ch.value; }); ch.addEventListener("keydown", function(ev){ if(ev.key==="Enter"){ ev.preventDefault(); cndCrea(); } }); if(f==="cndChiE") ch.focus(); }
  fuoco();
  if(f==="cndMail"){ var m=document.getElementById("cndMail"); if(m) m.focus(); }
  var i=document.getElementById("cndMail"); if(i) i.addEventListener("input", function(){ P.email=i.value;
    if(P.msg===uiT("cnd.oraMail") && cndEmail(P.email)){ P.msg=""; var mm=document.getElementById("cndMsg"); if(mm) mm.textContent=cndFraseSotto(P); }   /* l'indirizzo c'è: la richiesta non resta */
    var b=document.getElementById("cndProvaB"); if(b) b.textContent=cndProvaTesto(P.email);
    var g=document.getElementById("cndSugg"); if(g){ g.innerHTML=cndSuggHtml(P); cndAscoltaNome(P); } });   /* solo i suggerimenti: ridisegnando tutto il campo perderebbe il cursore */
  cndAscoltaNome(P);
  var t=document.getElementById("cndTesto"); if(t && t.scrollHeight){ t.style.height=(t.scrollHeight+2)+"px"; t.scrollTop=0; }   /* il messaggio si legge tutto, dalla prima riga */
  cndPanPosto();
}
/* si è guardato: quel progetto (o quell'invito già fatto), quelle parti. Il valore è l'impronta che il server ha dato a ciò che ha mostrato: se intanto è cambiato il palco, la scheda o la versione aperta, il server rifiuta e si guarda di nuovo */
function cndChiave(id, parti, come, solo){ return id+"|"+(come||"")+"|"+cndPartiOrdina(parti).join()+(cndPastiModo(parti, CND.pasti && solo)==="solo" ? "|solo" : ""); }
function cndVista(id, parti, come, solo){ return !!CND.viste[cndChiave(id,parti,come,solo)]; }   /* anteprima guardata tutta, in questa sessione, con queste parti; se è ancora buona lo decide il server */
function cndDi(m){ var P=CND.P; if(P){ P.msg=m; P.busy=false; cndPanDisegna(); } }
function cndInvita(){
  var P=CND.P; if(!P || P.busy || !P.id || !cndPartiValide(P.parti)) return;
  var em=cndEmail(P.email);
  if(!em && P.rubrica){ var t=cndTrova(P.rubrica,P.email); if(String(P.email).trim() && t.length===1){ cndUsa(P,t[0]); cndPanDisegna(); return; } }   /* un nome scritto e un solo salvato: si mette il suo indirizzo, si guarda e si ripreme */
  if(!em){ cndDi(uiT("cnd.eMail")); return; }
  if(!cndVista(P.id,P.parti,null,P.solo)){ cndProvaApri({parti:P.parti.slice(), solo:P.solo, email:em, poi:"invita"}); return; }
  P.busy=true; P.msg=uiT("cnd.invito1"); cndPanDisegna(); var parti=cndPartiOrdina(P.parti), solo=cndPastiModo(parti, CND.pasti && P.solo)==="solo", k=cndChiave(P.id,parti,null,solo);
  /* l'invito vale per ciò che si è guardato: prima si salva, poi il server ricontrolla */
  cndOnline(function(id){ if(CND.P!==P) return;
  if(!cndPanVale(P) || id!==P.id){ cndDi(uiT("cnd.nonSalvato")); return; }
  if(!CND.viste[k]){ P.busy=false; P.msg=""; cndProvaApri({parti:parti, solo:solo, email:em, poi:"invita"}); return; }
  var q={p_id:P.id, p_email:em, p_livello:CND.proposte?P.livello:"guarda", p_parti:parti, p_visto:CND.viste[k]}; if(CND.pasti) q.p_solo=solo;
  window.__cloud.condivisi.rpc("cnd_invita",q,function(d){
    if(CND.P!==P) return; P.busy=false;
    if(d && d.errore==="versione_cambiata"){ delete CND.viste[k]; P.msg=""; cndProvaApri({parti:parti, solo:solo, email:em, poi:"invita"}); return; }
    if(!d || d.ok!==true){ cndDi(cndErrore(d&&d.errore)); return; }
    P.pronto={email:em, testo:cndMessaggio(em,parti,d.id), mail:P.mail?"invio":undefined, solo:solo}; P.msg=""; P.email=""; P.livello="guarda";
    if(P.rubrica && String(P.nome).trim() && !cndSalvato(P,em)) cndRubricaSalva(null, P.nome.trim(), em, parti, null, solo);   /* il nome scritto vale come «salva» */
    P.nome=""; cndPanDisegna(); cndChi();
    if(P.mail){ var pr=P.pronto; cndMailManda(d.id, function(x){ if(CND.P!==P || P.pronto!==pr) return; pr.mail=x; cndPanDisegna(); }); }
  }); });
}
function cndRigaDi(id){ var P=CND.P; return P && P.lista ? P.lista.filter(function(c){ return c.id===id; })[0]||null : null; }
function cndSalvaRiga(){
  var P=CND.P, c=cndRigaDi(P&&P.aperta); if(!c || P.busy || !P.modifica || !cndPanVale(P)) return; var sol=P.modSolo===null ? c.pasti_solo===true : P.modSolo;
  if(!cndPartiValide(P.modifica)){ cndDi(uiT("cnd.scegliUna")); return; }
  if(!cndVista(P.id,P.modifica,c.id,sol)){ cndProvaApri({parti:P.modifica.slice(), solo:sol, email:c.email, nome:c.nome, poi:"salva", come:c.id}); return; }
  P.busy=true; var parti=cndPartiOrdina(P.modifica), k=cndChiave(P.id,parti,c.id,sol), q={p_id:c.id, p_livello:c.livello, p_parti:parti, p_visto:CND.viste[k]}; if(CND.pasti) q.p_solo=cndPastiModo(parti, sol)==="solo";
  window.__cloud.condivisi.rpc("cnd_cambia",q,function(d){
    if(CND.P!==P) return;
    if(d && d.errore==="versione_cambiata"){ delete CND.viste[k]; P.busy=false; P.msg=""; cndProvaApri({parti:parti, solo:sol, email:c.email, nome:c.nome, poi:"salva", come:c.id}); return; }
    if(!d || d.ok!==true){ cndDi(cndErrore(d&&d.errore)); return; }
    P.modifica=null; P.modSolo=null; P.aperta=null; cndDi(uiT("cnd.salvato")); cndChi();
  });
}
function cndTogli(id){
  var P=CND.P, c=cndRigaDi(P&&(id||P.aperta)); if(!c || P.busy) return; var chi=P.link?cndNomeRiga(c):c.nome||c.email, attesa=!!P.link && c.stato==="invitato";   /* un invito che nessuno ha ancora accettato si annulla */
  cndConferma(attesa ? {icon:"warn", title:uiT("cnd.annullaTitolo"), message:c.link?uiT("cnd.annullaMsgLink"):uiT("cnd.annullaMsgMail"), confirmText:uiT("cnd.annullaSi"), cancelText:uiT("cnd.indietroBreve")}
    : {icon:"warn", title:uiT("cnd.togliTitolo",{chi:chi}), message:uiT("cnd.togliMsg"), confirmText:uiT("cnd.togli"), cancelText:uiT("cnd.annulla")}, function(){
    if(CND.P!==P || !cndPanVale(P)) return; P.busy=true;
    window.__cloud.condivisi.rpc("cnd_togli",{p_id:c.id},function(d){
      if(CND.P!==P) return; if(!d || d.ok!==true){ cndDi(cndErrore(d&&d.errore)); return; }
      P.aperta=null; P.modifica=null; P.modSolo=null; if(P.pronto && P.pronto.email===c.email) P.pronto=null;
      cndDi(attesa?uiT("cnd.annullato"):uiT("cnd.tolto",{chi:chi})+(d.link_attivi>0?" "+uiT("cnd.linkAcceso"):"")); cndChi();   /* togliere una persona non spegne il link pubblico: si dice */
    });
  });
}
function cndCopia(testo, id){
  var ok=function(){ if(window.__toast) window.__toast(uiT("cnd.copiato")); }, no=function(){ var t=document.getElementById(id); if(t){ t.focus(); t.select(); } if(window.__toast) window.__toast(uiT("cnd.copiaTu"), true); };
  try{ navigator.clipboard.writeText(testo).then(ok,no); }catch(e){ no(); }
}

/* ══ «PROVA COME» ══ La pagina vera di chi collabora, in un riquadro: si guardano TUTTE le schede, poi si invita. */
function cndProvaDiCasa(f){ try{ if(window.parent!==window && window.parent.location.origin===location.origin && typeof window.parent.cndProvaArrivata==="function") f(window.parent); }catch(e){} }
function cndProvaApri(o){
  var P=CND.P; if(!P || !P.id || P.busy || !cndPanVale(P)) return;
  P.busy=true; P.msg=uiT("cnd.preparo"); cndPanDisegna();
  cndOnline(function(id){
    if(CND.P!==P) return; P.busy=false;
    if(!id || id!==P.id){ cndDi(uiT("cnd.nonSalvato")); return; }
    P.msg=""; cndPanDisegna();
    var parti=cndPartiOrdina(o.parti), tit=o.poi==="guarda" ? uiT("cnd.comeVede",{chi:cndPrimoNome(o.nome||o.email)}) : cndProvaTesto(o.email); CND.R={parti:parti, chiave:cndChiave(id,parti,o.come,o.solo), email:o.email||"", poi:o.poi||"", schede:null, scheda:null, viste:{}, nascoste:{}, rotto:false};
    var e=cndEl("cndProva","cnd-velo"); e.innerHTML='<div class="cnd-win" role="dialog" aria-modal="true" aria-labelledby="cndProvaT"><div class="cnd-hd"><div class="cnd-ht"><h1 id="cndProvaT">'+esc(tit)+'</h1><p>'+esc(uiT("cnd.provaSotto"))+'</p></div><button type="button" class="cnd-bk x" data-cnd="chiudiProva" aria-label="'+esc(uiT("cnd.chiudi"))+'">'+CND_CHIUDI+'</button></div>'+
      '<iframe id="cndFrame" title="'+esc(tit)+'" src="/app/?condiviso='+id+'&prova='+parti.join(",")+(o.come?'&come='+encodeURIComponent(o.come):"")+(CND.pasti && parti.indexOf("pasti")>=0 ? '&solo='+(o.solo?1:0) : "")+'"></iframe><div class="cnd-pf" id="cndProvaPie"></div></div>';
    cndProvaPie();
  });
}
function cndProvaChiudi(){ CND.R=null; cndVia("cndProva"); }
/* le due chiamate che arrivano dalla pagina nel riquadro */
function cndProvaArrivata(x){ var R=CND.R; if(!R) return; if(!x){ R.rotto=true; } else { R.rotto=false; R.schede=x.schede; R.nascoste=x.nascoste||{}; var visto=String(x.visto||""); if(visto!==R.visto){ R.viste={}; delete CND.viste[R.chiave]; } R.visto=visto;   /* è cambiato qualcosa mentre si guardava: si riguarda tutto */
   cndProvaScheda(x.scheda); return; } cndProvaPie(); }
function cndProvaScheda(p){ var R=CND.R; if(!R || !R.schede) return; R.scheda=p; R.viste[p]=true; if(R.schede.every(function(s){ return R.viste[s]; }) && CND.P) CND.viste[R.chiave]=R.visto; cndProvaPie(); }
function cndProvaPie(){
  var R=CND.R, e=document.getElementById("cndProvaPie"); if(!R || !e) return;
  var manca=(R.schede||[]).filter(function(s){ return !R.viste[s]; })[0], n=R.scheda ? R.nascoste[R.scheda]|0 : 0;
  var testo=R.rotto?uiT("cnd.eRete"):!R.schede?uiT("cnd.preparo"):R.scheda==="palco"?uiT("cnd.provaPalco"):(n?uiT("cnd.nascoste",{n:n}):uiT("cnd.nascosteZero"))+" "+(R.parti.indexOf("nomi")<0 ? uiT("cnd.compensiENomi") : uiT("cnd.compensiParole"));   /* con «Nomi» spento lo si dice qui: un cognome scritto in una frase non si riconosce */
  var b=R.rotto?"":manca?'<button type="button" class="cnd-bt p" data-cnd="avanti" data-v="'+manca+'">'+esc(uiT("cnd.avanti",{cosa:cndSchedaTitolo(manca)}))+'</button>':
    !R.schede?'<button type="button" class="cnd-bt p" disabled>'+esc(uiT("cnd.avantiSolo"))+'</button>':
    '<button type="button" class="cnd-bt p" data-cnd="finito">'+esc(R.poi==="invita"?uiT("cnd.invitaChi",{chi:cndNomeDaEmail(R.email)||R.email}):R.poi==="salva"?uiT("cnd.salva"):uiT("cnd.vaBene"))+'</button>';
  e.innerHTML='<p class="cnd-no" role="status">'+esc(testo)+'</p><div class="cnd-due"><button type="button" class="cnd-bt n" data-cnd="chiudiProva">'+esc(R.poi==="guarda"?uiT("cnd.chiudi"):uiT("cnd.cambiaScelte"))+'</button>'+(R.poi==="guarda"&&!manca?"":b)+'</div>';
}
function cndProvaAvanti(p){ var f=document.getElementById("cndFrame"); try{ f.contentWindow.cndScheda(p); }catch(e){} }

/* ══ tocchi ══ */
function cndCambio(e){
  var i=e.target, P=CND.P; if(i && /^prp/.test(i.id||"")){ prpFinita(i); return; } if(!i || i.getAttribute("data-cnd")!=="parte" || !P) return;
  var c=i.getAttribute("data-dove")==="riga" ? cndRigaDi(P.aperta) : null, a=(c ? (P.modifica||c.parti||[]) : P.parti).filter(function(p){ return p!==i.value; });
  if(i.checked) a.push(i.value); if(c) P.modifica=cndPartiOrdina(a); else P.parti=cndPartiOrdina(a);
  cndPanDisegna(); var k=document.querySelector('#cndPan input[data-dove="'+i.getAttribute("data-dove")+'"][value="'+i.value+'"]'); if(k) k.focus();
}
function cndTocco(e){
  var b=e.target.closest ? e.target.closest("[data-cnd]") : null; if(!b || b.disabled) return;
  var a=b.getAttribute("data-cnd"), P=CND.P, c;
  if(prpTocco(a, b)) return;
  if(a==="scheda") cndScheda(b.getAttribute("data-v"));
  else if(a==="entra") cndEntra(); else if(a==="cambia") cndCambiaAccount();
  else if(a==="riprova"){ if(CND.V){ CND.V.stato="attesa"; cndVistaDisegna(); cndVistaLeggi(); } }
  else if(a==="riprovaInvito"){ CND.I.stato="attesa"; cndInvitoDisegna(); cndInvitoLeggi(); }
  else if(a==="esci") cndEsci();
  else if(a==="elenco"){ try{ sessionStorage.setItem("cndElenco","1"); }catch(x){} location.href="/app/"; }
  else if(a==="accetta") cndRispondi(true); else if(a==="rifiuta") cndRispondi(false);
  else if(a==="nonOra"){ cndVia("cndInvito"); CND.I=null; CND.nonOra=true; document.body.classList.remove("cnd-su","cnd-invito"); try{ history.replaceState(null,"",location.pathname); }catch(x){} if(CND.uid) cndMieiCarica(); }
  else if(a==="nonOraAvviso"){ CND.nonOra=true; CND.finErr=""; cndVia("cndAvviso"); cndVia("cndFinestra"); }
  else if(a==="accettaFinestra") cndAccettaFinestra(b.getAttribute("data-id"));
  else if(a==="chiudiPan") cndPanChiudi();
  else if(a==="prova"){ if(P) cndProvaApri({parti:P.parti.slice(), solo:P.solo, email:cndEmail(P.email)||P.email, poi:cndEmail(P.email)?"invita":""}); }
  else if(a==="chiudiProva") cndProvaChiudi(); else if(a==="avanti") cndProvaAvanti(b.getAttribute("data-v"));
  else if(a==="finito"){ var R=CND.R, poi=R&&R.poi; cndProvaChiudi(); if(poi==="invita") cndInvita(); else if(poi==="salva") cndSalvaRiga(); }
  else if(a==="apriRiga"){ c=b.getAttribute("data-id"); P.aperta=P.aperta===c?null:c; P.modifica=null; P.modSolo=null; cndPanDisegna(); }
  else if(a==="pasti") cndPastiScegli(b.getAttribute("data-dove"), b.getAttribute("data-v"));
  else if(a==="comeVede"){ c=cndRigaDi(P.aperta); if(c) cndProvaApri({parti:(c.parti||[]).slice(), solo:c.pasti_solo===true, email:c.email, nome:c.nome||(cndSalvato(P,c.email)||{}).nome, poi:"guarda", come:c.id}); }
  else if(a==="salvaRiga") cndSalvaRiga(); else if(a==="togli") cndTogli(); else if(a==="togliRiga") cndTogli(b.getAttribute("data-id"));
  else if(a==="copiaRiga"){ c=cndRigaDi(b.getAttribute("data-id")||P.aperta); if(c) cndCopia(cndMessaggio(c.email,c.parti,c.id),""); }
  else if(a==="nuovo"){ P.persona=null; P.livello="guarda"; P.foglio={passo:CND.proposte && (P.lavorato||[]).length ? "chi" : "cosa"}; P.msg=""; cndPanDisegna(); var x0=document.querySelector("#cndPan .cnd-fg .cnd-bk"); if(x0) x0.focus(); }
  else if(a==="persona"){ P.persona=(P.lavorato||[]).filter(function(z){ return z.id===b.getAttribute("data-id"); })[0]||null; if(P.persona){ P.foglio={passo:"cosa"}; P.msg=""; cndPanDisegna(); } }
  else if(a==="altra"){ P.persona=null; P.foglio={passo:"cosa"}; cndPanDisegna(); }
  else if(a==="diretto") cndDiretto();
  else if(a==="chiudiFoglio"){ P.foglio=null; P.msg=""; cndPanDisegna(); }
  else if(a==="crea") cndCrea(); else if(a==="copiaLink") cndCopiaLink(b.getAttribute("data-id"));
  else if(a==="lingua"){ if(P.foglio){ P.foglio.lingua=b.getAttribute("data-v"); cndPanDisegna(); } }
  else if(a==="copiaMsg"){ if(P.foglio) cndCopia(P.foglio.messaggio[P.foglio.lingua],"cndTesto"); }
  else if(a==="mandaMsg"){ try{ navigator.share({text:P.foglio.messaggio[P.foglio.lingua]}).catch(function(){}); }catch(x){} }
  else if(a==="rifai" && P.link){ c=cndRigaDi(b.getAttribute("data-id")); if(c){ P.parti=cndPartiOrdina(c.parti); P.nomeInvito=c.etichetta||""; P.persona=null; P.livello=c.livello==="propone"?"propone":"guarda"; P.msg=""; P.foglio={passo:"cosa"}; cndPanDisegna(); } }
  else if(a==="rifai"){ c=cndRigaDi(b.getAttribute("data-id")); if(c){ P.email=c.email; P.parti=cndPartiDi(c); P.solo=c.pasti_solo===true; if(CND.proposte) P.livello=c.livello==="propone"?"propone":"guarda"; P.msg=uiT("cnd.rifaiMsg"); cndPanDisegna(); var pc=document.querySelector("#cndPan .cnd-c"); if(pc) pc.scrollTop=0; } }
  else if(a==="scegli"){ c=(P.rubrica||[]).filter(function(x){ return x.id===b.getAttribute("data-id"); })[0]; if(c){ cndUsa(P,c); P.msg=""; cndPanDisegna(); } }
  else if(a==="nuovoNome"){ P.nome=String(P.email).trim(); P.email=""; P.msg=uiT("cnd.oraMail"); cndPanDisegna(); var cm=document.getElementById("cndMail"); if(cm) cm.focus(); }
  else if(a==="salvaNuovo") cndSalvaNuovo(); else if(a==="rimanda") cndRimanda(); else if(a==="basta") cndBasta();
  else if(a==="gest"){ P.gest=!P.gest; P.corr=null; cndPanDisegna(); }
  else if(a==="correggi"){ P.corr=b.getAttribute("data-id"); cndPanDisegna(); }
  else if(a==="corrNo"){ P.corr=null; cndPanDisegna(); }
  else if(a==="corrSalva"){ var cn=document.getElementById("cndCorrNome"), ce=document.getElementById("cndCorrMail"); if(cn&&ce) cndRubricaSalva(b.getAttribute("data-id"), cn.value, ce.value, null, function(ok){ if(ok && CND.P===P){ P.corr=null; cndDi(uiT("cnd.salvato")); } }); }
  else if(a==="cancella") cndCancella(b.getAttribute("data-id"));
  else if(a==="copiaTesto") cndCopia(P.pronto.testo,"cndTesto"); else if(a==="mandaTesto"){ try{ navigator.share({text:P.pronto.testo}).catch(function(){}); }catch(x){} }
  else if(a==="link"){ cndPanChiudi(); if(window.__shareUi && window.__shareUi.apriLink) window.__shareUi.apriLink(); }
}
/* cambio di lingua: si riscrive quello che è aperto */
function cndRilingua(){ if(CND.V) cndVistaDisegna(); if(CND.I) cndInvitoDisegna(); if(CND.P) cndPanDisegna(); if(CND.R) cndProvaPie(); if(CND.B) cndBastaDisegna(); cndElencoMonta(); cndAvviso(); if(PRP) prpSegno(); }
/* avvio: chiamata una volta, prima di decidere che documento aprire */
function cndAvvia(){
  document.addEventListener("keydown", function(e){ if(e.key!=="Escape") return; var c=document.getElementById("confirmModal"); if(c && !c.hidden) return; if(document.getElementById("cndFinestra")){ CND.nonOra=true; cndVia("cndFinestra"); e.stopPropagation(); return; } if(CND.R){ cndProvaChiudi(); e.stopPropagation(); } else if(CND.P){ if(CND.P.foglio){ CND.P.foglio=null; CND.P.msg=""; cndPanDisegna(); } else cndPanChiudi(); e.stopPropagation(); } }, true);
  var q=cndIndirizzo(location.search), vai=null;
  try{ vai=sessionStorage.getItem("cndVai"); }catch(e){}
  if(vai && (q || /^\/app\/\?(condiviso|invito)=/.test(vai))){
    if(q) try{ sessionStorage.removeItem("cndVai"); }catch(e){}
    else cndAccessoPronto(function(){ try{ sessionStorage.removeItem("cndVai"); }catch(e){} if(cndUtente()) cndVai(vai); });
  }
  if(!q){   /* un link copiato a metà: si dice, e sotto resta l'editor col lavoro di prima */
    if(/[?&](condiviso|invito)=/.test(location.search) && !/[?&]view=/.test(location.search)){ cndCopri(); try{ history.replaceState(null,"",location.pathname); }catch(e){} setTimeout(function(){ if(window.__toast) window.__toast(uiT("cnd.linkRotto"), true); },600); }
    return;
  }
  if(q.basta) cndBastaAvvia(q.basta); else if(q.condiviso) cndVistaAvvia(q); else cndInvitoAvvia(q.invito);
}
