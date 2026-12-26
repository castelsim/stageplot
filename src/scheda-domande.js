/* LE VOCI ATTESE E LA PROSSIMA DOMANDA (PDP lotto 4a, 26/12/2026). Il piano chiede ciò che manca, una cosa alla volta; la risposta è una RIGA di testo nelle
   sezioni di sempre, scritta con le funzioni del lotto 2 (scheda_aggiorna e versione). Nessuna migrazione, nessuno spazio nuovo.
   Il catalogo è src/piano-voci.json (26 voci, taglie L locale · B band · T teatro · P piazza). `parole` sono quelle di PUNTI in mcp-punti.ts (un test confronta);
   `parole_app` servono solo qui. Usa pianoPiega / pianoInizio / pianoData / pianoGiorni / pianoRigaNuova (scheda-piano.js), schedaCelle / schedaEsc (template). */
var PIANO_VOCI=/*__PIANO_VOCI__*/null;
var PIANO_TAGLIE=["L","B","T","P"];

/* fino a 6 senza leggii un locale, da 12 teatro o orchestra, il resto una band; la piazza solo se la sceglie l'utente */
function pianoTaglia(musicisti, leggii){ return musicisti>=12 ? "T" : (musicisti<=6 && !leggii) ? "L" : "B"; }
function pianoVoce(cod){ return PIANO_VOCI.filter(function(v){ return v.cod===cod; })[0]||null; }
var _pianoEtichette=null;
/* «Cena musicisti: …», «| 16:00 | Arrivo e scarico | …»: la riga che porta l'etichetta di una voce, nelle due lingue */
function pianoEtichette(){
  return _pianoEtichette || (_pianoEtichette=PIANO_VOCI.map(function(v){
    var nomi=[v.it.etichetta, v.en.etichetta].map(function(x){ return pianoPiega(x).replace(/[.*+?^${}()|[\]\\]/g,"\\$&"); });
    return {cod:v.cod, re:new RegExp("(^|\\|)\\s*(?:[-*•]\\s+)?(?:\\d{1,2}[:.]\\d\\d(?:-\\d{1,2}[:.]\\d\\d)?\\s+)?(?:"+nomi.join("|")+")\\s*(?=[:|,]|$)")};
  }));
}
/* le righe di tutte le sezioni, piegate; senza intestazione e separatore delle tabelle. L'etichetta di una voce vale solo per lei: agli altri conta il resto */
function pianoRighe(sezioni){
  var out=[];
  (sezioni||[]).forEach(function(z){
    if(!z || typeof z.sezione!=="string") return;
    String(z.testo||"").split("\n").forEach(function(riga){
      if(!riga.trim()) return;
      var c=schedaCelle(riga);
      if(c && (c.every(function(x){ return /^:?-*:?$/.test(x); }) || /^(ora|orario)$/i.test(c[0]||""))) return;
      var t=pianoPiega(riga).trim(), di="", resto=t;
      pianoEtichette().forEach(function(e){ if(!di && e.re.test(t)){ di=e.cod; resto=t.replace(e.re,"$1"); } });
      out.push({sez:z.sezione, t:t, di:di, resto:resto});
    });
  });
  return out;
}
function pianoHaVoce(v, righe){
  var si=(v.parole||[]).concat(v.parole_app||[]).map(function(p){ return new RegExp(p); });
  return righe.some(function(r){
    if(r.di===v.cod) return true;
    if(v.cerca.indexOf(r.sez)<0) return false;
    var t=r.resto;
    if(!si.some(function(re){ return re.test(t); })) return false;
    if(v.anche && !new RegExp(v.anche).test(t)) return false;
    return !(v.tranne && new RegExp(v.tranne).test(t) && !new RegExp(v.salvo).test(t));
  });
}
/* le domande aperte, in ordine: prima ciò che scade prima; a parità, l'ordine del catalogo. Conferenze, senza data o passate: nessuna. */
function pianoDomande(sezioni, opz){
  opz=opz||{};
  if(opz.conferenza) return [];
  var info=(sezioni||[]).filter(function(z){ return z && z.sezione==="info"; })[0];
  if(pianoGiorni(pianoData(info?info.testo:"", opz.evDate), opz.oggi)===null) return [];
  var righe=pianoRighe(sezioni), palco=opz.palco||{}, dopo=opz.dopo||{};
  var conOra=!!opz.evTime || righe.some(function(r){ return r.sez==="info" && /^ora\s*:\s*\d/.test(r.t); });
  return PIANO_VOCI.filter(function(v){
    return v.taglie.indexOf(opz.taglia)>=0 && !(v.palco && !palco[v.palco]) && !dopo[v.cod] && !(v.cod==="inizio" && conOra) && !pianoHaVoce(v, righe);
  }).map(function(v, i){ return {v:v, i:i}; }).sort(function(a,b){ return b.v.giorni-a.v.giorni || a.i-b.i; }).map(function(x){ return x.v; });
}
/* dalla risposta alla riga. `libera`: gli orari di quel progetto non sono in tabella, la riga va in Luogo. null = non c'è niente da scrivere. */
function pianoRisposta(cod, x, lang, libera){
  var v=pianoVoce(cod); if(!v) return null;
  x=x||{};
  var en=lang==="en", t=en?v.en:v.it, sez=v.scrivi;
  if(x.non) return {sez: sez==="convocazioni" ? "logistica" : sez, riga:t.etichetta+": "+(en?"not needed":"non serve"), chi:""};
  var scelta=pianoUnaRiga(x.scelta), det=pianoUnaRiga(x.det), ora="";
  if(!scelta && !det) return null;
  if(sez==="convocazioni"){
    if(libera) sez="logistica";
    else { var p=pianoInizio(det); if(p){ ora=pianoOraTesto(p); det=p.cosa; } }
  }
  var parti=[scelta, det].filter(Boolean);
  if(!x.conf) parti.push(en?"to be confirmed":"da confermare");
  return {sez:sez, riga:(ora?ora+" ":"")+t.etichetta+(parti.length?": "+parti.join(", "):""), chi:sez==="convocazioni" ? (t.chi||"") : ""};
}
/* la sezione con la riga in più: {sez, testo} oppure {errore} (come pianoRigaNuova) */
function pianoScrivi(sezioni, cod, x, lang){
  var di=function(k){ var z=(sezioni||[]).filter(function(y){ return y.sezione===k; })[0]; return z?String(z.testo||""):""; };
  var r=pianoRisposta(cod, x, lang); if(!r) return null;
  var n=pianoRigaNuova(r.sez, di(r.sez), r.riga, r.chi);
  if(n.errore==="libera"){ r=pianoRisposta(cod, x, lang, true); n=pianoRigaNuova(r.sez, di(r.sez), r.riga); }
  return n.errore ? {errore:n.errore} : {sez:r.sez, testo:n.testo};
}
/* ── il blocco: una domanda, le risposte pronte; la casella e «Salva» compaiono dopo la scelta (per un orario o un nome ci sono subito) ── */
/* chiavi scritte per intero: il build porta in app.js solo quelle che legge nel sorgente */
function pianoTagliaNome(k){ return k==="L"?uiT("scheda.dom.tagliaL"):k==="B"?uiT("scheda.dom.tagliaB"):k==="T"?uiT("scheda.dom.tagliaT"):uiT("scheda.dom.tagliaP"); }
function pianoDomandaHtml(lista, dom, o){
  var v=lista[0]; if(!v) return "";
  dom=dom||{};
  var t=o.lang==="en"?v.en:v.it, mia=dom.cod===v.cod, scelta=mia?(dom.scelta||""):"", det=mia?(dom.det||""):"", conf=mia&&!!dom.conf, scrive=!!v.tipo;
  var b=function(az, testo, cls, extra){ return '<button type="button" class="'+cls+'" data-sc="'+az+'"'+(extra||"")+'>'+schedaEsc(testo)+'</button>'; };
  var h='<div class="pp-bl pp-dom" data-v="'+v.cod+'"><div class="pp-h">'+schedaEsc(uiT("scheda.dom.titolo"))+'<i>'+
    b("dom-taglia", pianoTagliaNome(o.taglia), "pp-dtg", ' aria-expanded="'+(!!dom.taglie)+'" title="'+schedaEsc(uiT("scheda.dom.cambiaTaglia"))+'"')+'</i></div>';
  if(dom.taglie) h+='<div class="pp-dch pp-dtaglie" role="radiogroup" aria-label="'+schedaEsc(uiT("scheda.dom.cambiaTaglia"))+'">'+PIANO_TAGLIE.map(function(k){
    return b("dom-taglia-v", pianoTagliaNome(k), "pp-dc"+(k===o.taglia?" on":""), ' role="radio" data-v="'+k+'" aria-checked="'+(k===o.taglia)+'"'); }).join("")+'</div>';
  h+='<p class="pp-dq">'+schedaEsc(t.domanda)+'</p>';
  if(t.scelte.length) h+='<div class="pp-dch" role="group">'+t.scelte.map(function(s){
    return b("dom-scelta", s, "pp-dc"+(s===scelta?" on":""), ' data-v="'+schedaEsc(s)+'" aria-pressed="'+(s===scelta)+'"'); }).join("")+'</div>';
  if(scrive || scelta){
    var esempio=(v.tipo==="ora" ? uiT("scheda.dom.es",{x:t.dettaglio}) : uiT("scheda.dom.agg",{x:t.dettaglio}));
    h+='<input type="text" class="pp-dom-in" value="'+schedaEsc(det)+'" placeholder="'+schedaEsc(v.tipo==="testo"?t.dettaglio:esempio)+'" aria-label="'+schedaEsc(t.domanda)+'" maxlength="200" autocomplete="off" enterkeyhint="done">';
    h+='<div class="pp-dsalva"><label class="pp-chk"><input type="checkbox" class="pp-dconf"'+(conf?" checked":"")+'><span>'+schedaEsc(uiT("scheda.dom.confermato"))+'</span></label>'+
      b("dom-salva", uiT("scheda.salva"), "sc-b sc-pri pp-dok", (scelta||det.trim())?"":" disabled")+'</div>';
    if(v.privato) h+='<p class="pp-s pp-dpriv">'+schedaEsc(uiT("scheda.dom.privato"))+'</p>';
  }
  h+='<div class="pp-msg" role="alert">'+schedaEsc(mia?(dom.msg||""):"")+'</div>';
  return h+'<div class="pp-dpie">'+b("dom-dopo", uiT("scheda.dom.dopo"), "pp-dl")+b("dom-non", uiT("scheda.dom.nonServe"), "pp-dl")+
    (lista.length>1?'<span>'+schedaEsc(uiT("scheda.dom.altre", {n:lista.length-1}))+'</span>':'')+'</div></div>';
}
/* ── nel pannello ── */
function schedaTagliaChiave(id){ return "stageplot_v1_pianotaglia_"+id; }   /* prefisso stageplot_v1_: si cancella all'uscita dall'account */
function schedaDomStato(){ return SC.dom || (SC.dom={cod:"", scelta:"", det:"", conf:false, msg:"", dopo:{}, taglie:false, tentato:""}); }
function schedaDomLingua(){ return (typeof I18N!=="undefined" && I18N.lang==="en") ? "en" : "it"; }
function schedaDomTaglia(scena){
  var x=""; try{ x=localStorage.getItem(schedaTagliaChiave(SC.id))||""; }catch(e){}
  if(PIANO_TAGLIE.indexOf(x)>=0) return x;
  var c=scena.foglio.conti; return pianoTaglia(scena.persone, c.leggii);
}
/* le domande di ADESSO per questo pannello. Sola lettura, fuori rete, scheda non letta o disegno di un altro progetto: nessuna. */
function schedaDomandeOra(){
  var s=SC; if(!s || !s.sezioni.length || s.vista!=="lista" || s.tutte || s.foglio || schedaSola()) return [];
  var scena=s.scena; if(!scena) return [];
  var c=scena.foglio.conti, a=scena.ascolti||{}, d=schedaDomStato(), st=(typeof state!=="undefined"&&state)?state:{};
  var l=pianoDomande(s.sezioni, {taglia:schedaDomTaglia(scena), oggi:schedaOggi(), evDate:st.evDate||"", evTime:st.evTime||"", dopo:d.dopo,
    conferenza:(typeof eventoConferenza==="function") && eventoConferenza(),
    palco:{sedie:!!(c.sedie||c.leggii||c.leggiiDirettore), pedane:!!((c.pedane||[]).length||c.moduli), ascolti:!!(a.wedge||a.sidefill||a.drumfill||a.iem||a.hearback)}});
  /* quella a cui stai rispondendo resta davanti anche se ne compare una che scadeva prima */
  if(d.scelta||d.det) l.sort(function(x,y){ return (y.cod===d.cod)-(x.cod===d.cod); });
  return l;
}
function schedaDomandeHtml(){
  var l=schedaDomandeOra(); if(!l.length) return "";
  return pianoDomandaHtml(l, SC.dom, {taglia:schedaDomTaglia(SC.scena), lang:schedaDomLingua()});
}
/* la domanda su cui agisce il tocco: se è cambiata, ciò che era scelto per l'altra non passa a questa */
function schedaDomQui(){
  var v=schedaDomandeOra()[0]; if(!v) return null;
  var d=schedaDomStato();
  if(d.cod!==v.cod){ d.cod=v.cod; d.scelta=""; d.det=""; d.conf=false; d.msg=""; d.tentato=""; }
  return d;
}
function schedaDomVuota(){ var d=schedaDomStato(); d.cod=""; d.scelta=""; d.det=""; d.conf=false; d.msg=""; d.tentato=""; d.taglie=false; }
function schedaDomandaScelta(v){ var d=schedaDomQui(); if(!d) return; d.scelta=(d.scelta===v?"":v); d.msg=""; }
function schedaDomandaTesto(t){
  var d=schedaDomQui(); if(!d) return;
  d.det=String(t); d.msg="";
  var ov=document.getElementById("schedaOv"), b=ov&&ov.querySelector&&ov.querySelector(".pp-dok");
  if(b) b.disabled=!(d.scelta||d.det.trim());
}
function schedaDomandaConf(si){ var d=schedaDomQui(); if(d) d.conf=!!si; }
function schedaDomandaTaglia(k){
  if(PIANO_TAGLIE.indexOf(k)<0 || !SC) return;
  try{ localStorage.setItem(schedaTagliaChiave(SC.id), k); }catch(e){}
  schedaDomVuota();
}
function schedaDomandaSalva(non){
  var s=SC; if(!s||s.salvando) return;
  var d=schedaDomQui(); if(!d) return;
  var x=non ? {non:true} : {scelta:d.scelta, det:d.det, conf:d.conf};
  var w=pianoScrivi(s.sezioni, d.cod, x, schedaDomLingua());
  if(!w) return;
  var fatto=function(dove){ schedaDomVuota(); s.elim=null; schedaAvviso(uiT("scheda.piano.aggiunto",{dove:schedaDoveNome(dove)})); };
  if(w.errore){ d.msg=schedaNo(w.errore); schedaDisegna(); return; }
  d.msg=""; d.tentato=w.testo;
  schedaScrivi(w.sez, w.testo, function(no){ if(no){ d.msg=no; return; } fatto(w.sez); });
}
/* i tocchi del blocco; true = gestito. Dopo il ridisegno il fuoco torna sul bottone toccato (mai su una casella: la tastiera non si apre da sola) */
function schedaDomandaClic(a, b){
  if(!SC || String(a).indexOf("dom-")!==0) return false;
  var v=b&&b.getAttribute ? b.getAttribute("data-v") : "";
  if(a==="dom-scelta") schedaDomandaScelta(v);
  else if(a==="dom-salva"){ schedaDomandaSalva(false); return true; }
  else if(a==="dom-non"){ schedaDomandaSalva(true); return true; }
  else if(a==="dom-dopo"){ var d=schedaDomQui(); if(d){ d.dopo[d.cod]=true; schedaDomVuota(); } }
  else if(a==="dom-taglia"){ var d2=schedaDomStato(); d2.taglie=!d2.taglie; }
  else if(a==="dom-taglia-v") schedaDomandaTaglia(v);
  schedaDisegna();
  var ov=document.getElementById("schedaOv"), l=ov&&ov.querySelectorAll ? ov.querySelectorAll('.pp-dom [data-sc="'+(a==="dom-taglia-v"?"dom-taglia":a)+'"]') : [];
  for(var i=0;i<l.length;i++) if(a==="dom-dopo" || a==="dom-taglia" || a==="dom-taglia-v" || l[i].getAttribute("data-v")===v){ try{ l[i].focus({preventScroll:true}); }catch(e){} break; }
  return true;
}
