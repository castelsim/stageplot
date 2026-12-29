/* CHIEDI A CHI LO SA (29/12/2026, automazione 2 dello studio «regia eventi»): ogni punto aperto del concerto è una domanda col messaggio pronto per chi lo sa.
   La persona copia e manda: l'app non invia niente. Lo stato è una RIGA di testo nella sezione di sempre («Camerini: chiesto il 29/12 all'organizzatore,
   da confermare»), scritta con scheda_aggiorna e la sua versione: nessuna migrazione, nessuno spazio nuovo, e «da confermare» la tiene fuori dai fogli per gli altri.
   Catalogo: src/piano-voci.json (ordine dell'array = priorità; `giorni` = entro quanti giorni prima va chiuso: 7, 3, 1; taglie L locale · B band · T teatro · P piazza).
   `parole` sono quelle di PUNTI in mcp-punti.ts (un test confronta); `parole_app` servono solo qui. */
var PIANO_VOCI=/*__PIANO_VOCI__*/null;
var PIANO_A={
  it:{organizzatore:["l'organizzatore","all'organizzatore"], service:["il service","al service"], teatro:["il teatro","al teatro"], produzione:["la produzione","alla produzione"]},
  en:{organizzatore:["the organiser","the organiser"], service:["the sound company","the sound company"], teatro:["the venue","the venue"], produzione:["production","production"]}
};
/* la riga di una domanda in attesa, nelle due lingue → {il, a} */
function pianoChiesto(riga){
  var m=/chiesto il (\d{1,2}\/\d{1,2}) (.+?), da confermare/i.exec(riga); if(m) return {il:m[1], a:m[2]};
  m=/asked (.+?) on (\d{1,2}\/\d{1,2}), to be confirmed/i.exec(riga); return m ? {il:m[2], a:m[1]} : null;
}

/* sul palco c'è qualcosa che vuole corrente: la stessa lista di TIPI_ELETTRICI in mcp-punti.ts (un test confronta) */
var PIANO_ELETTRICI=["tastiera","stagepiano","doppiatastiera","comboamp","stack","bassamp","edrums","spdsx","controllermidi","organoconsole","schermo","proiettore","mixhub","hearback"];
/* fino a 6 senza leggii un locale, da 12 teatro o orchestra, il resto una band; «piazza», «parco», «all'aperto» nel luogo o nel titolo: piazza */
function pianoTaglia(musicisti, leggii, dove){
  if(/\bpiazz|\bparco\b|all.aperto|open.?air|\bsquare\b/.test(pianoPiega(dove))) return "P";
  return musicisti>=12 ? "T" : (musicisti<=6 && !leggii) ? "L" : "B";
}
function pianoVoce(cod){ return PIANO_VOCI.filter(function(v){ return v.cod===cod; })[0]||null; }
var _pianoEtichette=null;
/* «Pasti musicisti: …», «| 16:00 | Arrivo e scarico | …»: la riga che porta l'etichetta di una voce, nelle due lingue */
function pianoEtichette(){
  return _pianoEtichette || (_pianoEtichette=PIANO_VOCI.map(function(v){
    var nomi=[v.it.etichetta, v.en.etichetta].map(function(x){ return pianoPiega(x).replace(/[.*+?^${}()|[\]\\]/g,"\\$&"); });
    return {cod:v.cod, re:new RegExp("(^|\\|)\\s*(?:[-*•]\\s+)?(?:\\d{1,2}[:.]\\d\\d(?:-\\d{1,2}[:.]\\d\\d)?\\s+)?(?:"+nomi.join("|")+")\\s*(?=[:|,]|$)")};
  }));
}
/* le righe di tutte le sezioni, piegate; senza intestazione e separatore delle tabelle. L'etichetta di una voce vale solo per lei: agli altri conta il resto.
   `riga` è la riga com'è scritta: serve a ritrovarla e a leggere quando e a chi è stato chiesto. */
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
      out.push({sez:z.sezione, riga:riga, t:t, di:di, resto:resto});
    });
  });
  return out;
}
function pianoNomina(v, r){
  if(v.cerca.indexOf(r.sez)<0) return false;
  var t=r.resto;
  if(!(v.parole||[]).concat(v.parole_app||[]).some(function(p){ return new RegExp(p).test(t); })) return false;
  if(v.anche && !new RegExp(v.anche).test(t)) return false;
  return !(v.tranne && new RegExp(v.tranne).test(t) && !new RegExp(v.salvo).test(t));
}
/* {stato:"chiedi"|"attesa"|"fatta"}. La riga con l'etichetta della voce (scritta dal piano) decide; senza, basta una riga aperta che la nomina per chiedere. */
function pianoVoceStato(v, righe){
  var mie=righe.filter(function(r){ return r.di===v.cod; });
  for(var i=0;i<mie.length;i++){ var m=pianoChiesto(mie[i].riga); if(m) return {stato:"attesa", r:mie[i], il:m.il, a:m.a}; }
  if(mie.some(function(r){ return pianoStato(r.riga)==="chiaro"; })) return {stato:"fatta"};
  var altre=righe.filter(function(r){ return r.di!==v.cod && pianoNomina(v, r); });
  if(mie.length || altre.some(function(r){ return pianoStato(r.riga)!=="chiaro"; })) return {stato:"chiedi"};
  return {stato:altre.length ? "fatta" : "chiedi"};
}
/* {chiedi:[voci in ordine di priorità], attesa:[{v, sez, riga, il, a}]}. Conferenze, senza data, data passata o discorde: niente. */
function pianoDomande(sezioni, opz){
  opz=opz||{};
  var out={chiedi:[], attesa:[]};
  if(opz.conferenza) return out;
  var info=(sezioni||[]).filter(function(z){ return z && z.sezione==="info"; })[0];
  if(pianoGiorni(pianoData(info?info.testo:"", opz.evDate), opz.oggi)===null) return out;
  var righe=pianoRighe(sezioni), palco=opz.palco||{};
  var conOra=!!opz.evTime || righe.some(function(r){ return r.sez==="info" && /^ora\s*:\s*\d/.test(r.t); });
  PIANO_VOCI.forEach(function(v){
    var s=pianoVoceStato(v, righe);
    if(s.stato==="attesa"){ out.attesa.push({v:v, sez:s.r.sez, riga:s.r.riga, il:s.il, a:s.a}); return; }   /* ciò che è stato chiesto resta, qualunque taglia sia ora */
    if(s.stato==="chiedi" && v.taglie.indexOf(opz.taglia)>=0 && !(v.palco && !palco[v.palco]) && !(v.cod==="inizio" && conOra)) out.chiedi.push(v);
  });
  out.chiedi=out.chiedi.map(function(v, i){ return {v:v, i:i}; }).sort(function(a,b){ return b.v.giorni-a.v.giorni || a.i-b.i; }).map(function(x){ return x.v; });
  return out;
}
/* ── ciò che entra nel messaggio: solo se c'è ed è certo ── */
/* orari da righe chiare e senza note che le smentiscono; due orari diversi per la stessa cosa = nessuno. Numeri solo dal disegno (`conti`). */
function pianoFatti(sezioni, opz){
  opz=opz||{};
  var t={}; (sezioni||[]).forEach(function(z){ if(z && typeof z.sezione==="string") t[z.sezione]=String(z.testo||""); });
  var info=pianoVoci(t.info), giornata=schedaVuota(t.convocazioni)?[]:pianoGiornata(t.convocazioni, {prudente:true});
  pianoNoteApplica(sezioni, giornata, info);
  var una=function(ore){ var u=ore.filter(function(x,i){ return x && ore.indexOf(x)===i; }); return u.length===1 ? u[0] : ""; };
  var diRiga=function(re){ var r=giornata.filter(function(x){ return re.test(pianoPiega(x.cosa)); }); return r.some(function(x){ return x.stato==="da_chiarire"||x.nota||!x.ora; }) ? "" : una(r.map(function(x){ return x.ora; })); };
  var inizio=[], dubbio=false;
  if(opz.evTime) inizio.push(String(opz.evTime));
  info.forEach(function(v){ if(!/^ora$|^orario$|^time$/.test(pianoPiega(v.etichetta))) return; var p=pianoInizio(v.testo); if(v.stato==="da_chiarire"||v.nota||!p) dubbio=true; else inizio.push(p.ora); });
  giornata.forEach(function(x){ if(!/^(il )?concerto$|^(the )?(concert|show)$/.test(pianoPiega(x.cosa).trim())) return; if(x.stato==="da_chiarire"||x.nota||!x.ora) dubbio=true; else inizio.push(x.ora); });
  var d={inizio:dubbio?"":una(inizio), prova:diRiga(/\bprov[ae]\b|sound ?check|rehearsal/), fine:diRiga(/^fine( (del )?concerto)?$|^end( of (the )?(concert|show))?$/)};
  var c=opz.conti||{};
  ["musicisti","sedie","leggii","pedane","spie"].forEach(function(k){ if(c[k]>0) d[k]=c[k]; });
  return d;
}
/* i pezzi fra [ ] restano solo se tutti i loro dati ci sono: senza, la frase sta in piedi da sola */
function pianoRiempi(modello, d){
  return String(modello).replace(/\[([^\]]*)\]/g, function(_, pezzo){
    var tutti=(pezzo.match(/\{(\w+)\}/g)||[]).every(function(k){ return !!d[k.slice(1,-1)]; });
    return tutti ? pezzo : "";
  }).replace(/\{(\w+)\}/g, function(_, k){ return String(d[k]); });
}
/* «Ciao, per il concerto di sabato 10/04 alle 21:00: chi pensa ai pasti dei musicisti? Siamo in 40.» */
function pianoQuando(iso, lang){
  var g=new Date(iso+"T12:00:00Z");
  var sett=(lang==="en"?["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"]:["domenica","lunedì","martedì","mercoledì","giovedì","venerdì","sabato"])[g.getUTCDay()];
  return sett+" "+iso.slice(8,10)+"/"+iso.slice(5,7);
}
function pianoMessaggio(v, dati, iso, lang){
  var en=lang==="en", t=en?v.en:v.it, ora=dati.inizio && v.cod!=="inizio";
  var testa=en ? "Hi, about the concert on "+pianoQuando(iso,"en")+(ora?" at "+dati.inizio:"")+": " : "Ciao, per il concerto di "+pianoQuando(iso,"it")+(ora?" alle "+dati.inizio:"")+": ";
  return testa+pianoRiempi(t.msg, dati);
}
/* ── le righe che si scrivono ── */
function pianoGGMM(oggi){ return String(oggi).slice(8,10)+"/"+String(oggi).slice(5,7); }
/* azione: "chiedi" · "ho" (me l'hanno confermato, `det` = cosa hanno detto) · "non". Con un dettaglio la parola «confermato» non si scrive: la terrebbe fuori dai fogli. */
function pianoRigaVoce(v, azione, det, oggi, lang){
  var en=lang==="en", t=en?v.en:v.it, cosa;
  if(azione==="chiedi") cosa=en ? "asked "+PIANO_A.en[v.a][1]+" on "+pianoGGMM(oggi)+", to be confirmed" : "chiesto il "+pianoGGMM(oggi)+" "+PIANO_A.it[v.a][1]+", da confermare";
  else if(azione==="non") cosa=en?"not needed":"non serve";
  else cosa=pianoUnaRiga(det) || (en?"confirmed":"confermato");
  return {etichetta:t.etichetta, cosa:cosa, chi:t.chi||""};
}
/* la sezione da salvare: {sez, testo} oppure {errore}. Se la domanda era in attesa, la sua riga viene sostituita; le altre non si toccano. */
function pianoScrivi(sezioni, cod, azione, det, oggi, lang){
  var v=pianoVoce(cod); if(!v) return null;
  var di=function(k){ var z=(sezioni||[]).filter(function(y){ return y.sezione===k; })[0]; return z?String(z.testo||""):""; };
  var prima=pianoVoceStato(v, pianoRighe(sezioni));
  var sez=prima.stato==="attesa" ? prima.r.sez : (azione==="non" && v.scrivi==="convocazioni") ? "logistica" : v.scrivi;
  var x=pianoRigaVoce(v, azione, det, oggi, lang);
  var testo=di(sez);
  if(prima.stato==="attesa"){
    var via=pianoRigaSostituisci(testo, testo.split("\n").indexOf(prima.r.riga), prima.r.riga, null);
    if(!via) return {errore:"sparita"};
    testo=via.testo;
  }
  var componi=function(tabella){
    var d=x.cosa, ora="";
    if(tabella && azione==="ho"){ var p=pianoInizio(d); if(p){ ora=pianoOraTesto(p); d=p.cosa; } }
    return (ora?ora+" ":"")+x.etichetta+(d?": "+d:"");
  };
  var tab=sez==="convocazioni", n=pianoRigaNuova(sez, testo, componi(tab), x.chi);
  if(n.errore==="libera"){ sez="logistica"; n=pianoRigaNuova(sez, di(sez), componi(false)); }
  return n.errore ? {errore:n.errore} : {sez:sez, testo:n.testo};
}
/* ── il blocco: una domanda da fare, sotto quelle in attesa di risposta. o={lang, messaggio(v)} ── */
function pianoDomandaHtml(q, dom, o){
  var v=q.chiedi[0]; if(!v && !q.attesa.length) return "";
  dom=dom||{};
  var lang=o.lang==="en"?"en":"it";
  var b=function(az, testo, cls, extra){ return '<button type="button" class="'+cls+'" data-sc="'+az+'"'+(extra||"")+'>'+schedaEsc(testo)+'</button>'; };
  var casella=function(cod){ return '<input type="text" class="pp-dom-in" value="'+schedaEsc(dom.apri===cod?(dom.det||""):"")+'" placeholder="'+schedaEsc(uiT("scheda.dom.cosa"))+'" aria-label="'+schedaEsc(uiT("scheda.dom.cosa"))+'" maxlength="200" autocomplete="off" enterkeyhint="done">'; };
  var errore=function(cod){ return dom.cod===cod && dom.msg ? '<div class="pp-msg" role="alert">'+schedaEsc(dom.msg)+'</div>' : ""; };
  var h='<div class="pp-bl pp-dom"><div class="pp-h">'+schedaEsc(uiT("scheda.dom.titolo"))+(q.chiedi.length>1?'<i>'+schedaEsc(uiT("scheda.dom.altre", {n:q.chiedi.length-1}))+'</i>':'')+'</div>';
  if(v){
    var t=v[lang], per=PIANO_A[lang][v.a][0], scrive=dom.apri===v.cod, d=' data-v="'+v.cod+'"';
    h+='<p class="pp-dq">'+schedaEsc(t.domanda)+'</p><p class="pp-dmsg">'+schedaEsc(o.messaggio(v))+'</p>';
    if(scrive) h+=casella(v.cod)+'<div class="pp-daz">'+b("dom-ho", uiT("scheda.salva"), "sc-b sc-pri", d)+b("dom-apri", uiT("scheda.annulla"), "sc-b sc-ghost", d)+'</div>';
    else h+='<div class="pp-daz">'+b("dom-copia", uiT("scheda.dom.copia", {a:per}), "sc-b sc-pri", d)+b("dom-non", uiT("scheda.dom.nonServe"), "sc-b sc-ghost", d)+'</div>'+
      b("dom-apri", uiT("scheda.dom.confermato"), "pp-dl", d);
    h+=errore(v.cod);
  }
  if(q.attesa.length) h+='<div class="pp-dat">'+q.attesa.map(function(x){
    var c=x.v.cod, aperta=dom.apri===c, d=' data-v="'+c+'"';
    var riga='<button type="button" class="pp-da" data-sc="dom-apri"'+d+' aria-expanded="'+aperta+'"><b>'+schedaEsc(x.v[lang].etichetta)+'</b><span>'+schedaEsc(uiT("scheda.dom.chiesto", {quando:x.il, a:x.a}))+'</span></button>';
    if(aperta) riga+=casella(c)+'<div class="pp-daz">'+b("dom-ho", uiT("scheda.dom.confermato"), "sc-b sc-pri", d)+b("dom-copia", uiT("scheda.dom.ricopia"), "sc-b sc-ghost", d)+b("dom-non", uiT("scheda.dom.nonServe"), "sc-b sc-ghost", d)+'</div>';
    return riga+errore(c);
  }).join("")+'</div>';
  return h+'</div>';
}
/* ── nel pannello ── */
function schedaDomStato(){ return SC.dom || (SC.dom={apri:"", det:"", cod:"", msg:""}); }
function schedaDomLingua(){ return (typeof I18N!=="undefined" && I18N.lang==="en") ? "en" : "it"; }
/* numeri del disegno: solo con UNA scena (con più scene non sono «il» numero) e musicisti solo se l'organico scritto non ne conta di diversi */
function schedaDomConti(s){
  var scena=s.scena; if(!scena || scena.nome) return {};
  var c=scena.foglio.conti, n=scena.persone, a=scena.ascolti||{};
  var org=String(schedaTestoSez("organico")||"").split("\n").map(schedaCelle).filter(function(r){ return r && !r.every(function(x){ return /^:?-*:?$/.test(x); }) && !/^ruolo$/i.test(r[0]||""); });
  var pedane=(c.pedane||[]).reduce(function(t,g){ return t+g.n; }, 0)+(c.moduli||0);
  return {musicisti:(!org.length || org.length===n) ? n : 0, sedie:c.sedie?c.sedie.n:0, leggii:c.leggii||0, pedane:pedane, spie:a.wedge||0};
}
function schedaDomOpz(){
  var s=SC, st=(typeof state!=="undefined"&&state)?state:{};
  var info=(s.sezioni||[]).filter(function(z){ return z.sezione==="info"; })[0];
  var scena=s.scena, c=scena?scena.foglio.conti:{}, a=(scena&&scena.ascolti)||{};
  return {oggi:schedaOggi(), evDate:st.evDate||"", evTime:st.evTime||"", iso:pianoData(info?info.testo:"", st.evDate||""),
    taglia:pianoTaglia(scena?scena.persone:0, c.leggii, (st.luogo||"")+" "+(st.titolo||"")+" "+(s.titolo||"")),
    conferenza:(typeof eventoConferenza==="function") && eventoConferenza(),
    palco:{corrente:((st.items||[]).some(function(x){ return PIANO_ELETTRICI.indexOf(x.type)>=0; })), sedie:!!(c.sedie||c.leggii||c.leggiiDirettore), pedane:!!((c.pedane||[]).length||c.moduli), ascolti:!!(a.wedge||a.sidefill||a.drumfill||a.iem||a.hearback)}};
}
/* le domande di ADESSO per questo pannello. Sola lettura, fuori rete, scheda non letta o disegno di un altro progetto: nessuna. */
function schedaDomandeOra(){
  var s=SC, vuoto={chiedi:[], attesa:[]};
  if(!s || !s.sezioni.length || s.vista!=="lista" || s.tutte || s.foglio || schedaSola() || !s.scena) return vuoto;
  return pianoDomande(s.sezioni, schedaDomOpz());
}
function schedaDomMessaggio(v){
  var s=SC, o=schedaDomOpz();
  return pianoMessaggio(v, pianoFatti(s.sezioni, {evTime:o.evTime, conti:schedaDomConti(s)}), o.iso, schedaDomLingua());
}
function schedaDomandeHtml(){
  var q=schedaDomandeOra(); if(!q.chiedi.length && !q.attesa.length) return "";
  return pianoDomandaHtml(q, SC.dom, {lang:schedaDomLingua(), messaggio:schedaDomMessaggio});
}
/* apre o richiude la casella di una domanda: ciò che era scritto per un'altra non passa a questa */
function schedaDomandaApri(cod){ var d=schedaDomStato(); d.apri=d.apri===cod?"":cod; d.det=""; d.msg=""; }
function schedaDomandaTesto(t){ var d=schedaDomStato(); d.det=String(t); d.msg=""; }
function schedaDomandaSalva(cod, azione){
  var s=SC; if(!s||s.salvando) return;
  var d=schedaDomStato();
  var w=pianoScrivi(s.sezioni, cod, azione, d.apri===cod?d.det:"", schedaOggi(), schedaDomLingua());
  if(!w) return;
  d.cod=cod; d.msg="";
  if(w.errore){ d.msg=schedaNo(w.errore); schedaDisegna(); return; }
  schedaScrivi(w.sez, w.testo, function(no){
    if(no){ d.msg=no; return; }
    d.apri=""; d.det=""; d.cod=""; s.elim=null;
    if(azione==="chiedi"){ var v=pianoVoce(cod); schedaAvviso(uiT("scheda.dom.copiato", {a:PIANO_A[schedaDomLingua()][v.a][1]})); }
    else schedaAvviso(uiT("scheda.piano.aggiunto",{dove:schedaDoveNome(w.sez)}));
  });
}
/* «Copia»: prima negli appunti, poi la riga «chiesto il…». Se la copia non riesce non si segna niente: il testo resta lì da selezionare. */
function schedaDomandaCopia(cod){
  var s=SC, v=pianoVoce(cod); if(!s||s.salvando||!v) return;
  var d=schedaDomStato(), testo=schedaDomMessaggio(v);
  var attesa=pianoVoceStato(v, pianoRighe(s.sezioni)).stato==="attesa";   /* «Copia di nuovo»: la data della prima richiesta resta */
  var ok=function(){ if(SC!==s) return; if(attesa) schedaAvviso(uiT("scheda.dom.copiato", {a:PIANO_A[schedaDomLingua()][v.a][1]})); else schedaDomandaSalva(cod, "chiedi"); };
  var no=function(){ if(SC!==s) return; d.cod=cod; d.msg=uiT("scheda.dom.copiaNo"); schedaDisegna(); };
  try{ if(navigator.clipboard&&navigator.clipboard.writeText) navigator.clipboard.writeText(testo).then(ok, no); else no(); }catch(e){ no(); }
}
/* i tocchi del blocco; true = gestito */
function schedaDomandaClic(a, b){
  if(!SC || String(a).indexOf("dom-")!==0) return false;
  var v=b&&b.getAttribute ? b.getAttribute("data-v") : "";
  if(a==="dom-copia") schedaDomandaCopia(v);
  else if(a==="dom-ho") schedaDomandaSalva(v, "ho");
  else if(a==="dom-non") schedaDomandaSalva(v, "non");
  else if(a==="dom-apri"){
    schedaDomandaApri(v); schedaDisegna();
    var ov=document.getElementById("schedaOv"), x=ov&&ov.querySelector&&ov.querySelector('.pp-dom [data-sc="dom-apri"][data-v="'+v+'"]');
    if(x) try{ x.focus({preventScroll:true}); }catch(e){}
  }
  return true;
}
