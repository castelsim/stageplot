/* ===== SCALETTA V2 — lo spazio dedicato «scaletta» (N8-3, 25/12/2026) =====
   La scaletta è la DESCRIZIONE DEL CONCERTO: porte, parlati, brani, pause, interventi, bis, fine. Con l'interruttore `spazi` ACCESO
   (migrazione 0125) il server tiene i momenti in una tabella a parte, con `versione`; il pannello Scaletta li legge e li scrive con
   `spazio_leggi` / `spazio_modifica`, e nel documento tiene soltanto una COPIA DERIVATA (offline, link condiviso, Esporta).
   Con l'interruttore SPENTO (produzione oggi) niente di questo parte: il pannello resta quello di sempre (`state.scaletta`).
   Questo file: PRIMA le funzioni pure (nessun DOM, provate in test/engines.test.mjs); POI il pannello e il suo dialogo col server.
   Funzioni e non `var` in cima: normalizeState gira all'avvio (AGENTS §8, «Boot»). Il testo di una voce è un DATO: si mostra solo con textContent/value. */

/* i nove tipi di momento, nell'ordine dell'elenco «Altro»; solo brano e bis hanno il numero (il bis continua la numerazione) */
function spzTipi(){ return [
  {k:"brano", e:"Brano", num:true}, {k:"parlato", e:"Parlato"}, {k:"pausa", e:"Pausa"}, {k:"bis", e:"Bis", num:true},
  {k:"porte", e:"Apertura porte"}, {k:"intro", e:"Intro"}, {k:"intervento", e:"Intervento"}, {k:"cambio", e:"Cambio palco"}, {k:"fine", e:"Fine"} ]; }
function spzEtich(t){ var a=spzTipi(); for(var i=0;i<a.length;i++) if(a[i].k===t) return a[i].e; return "Brano"; }
function spzNumerato(t){ return t==="brano" || t==="bis"; }
function spzInScena(){ return [["", "—"], ["tutti","Tutti"], ["orchestra","Orchestra"], ["band","Band"], ["voci","Voci"], ["nessuno","Nessuno"], ["altro","Altro"]]; }
/* i campi che il server accetta in una voce (sp_scaletta_norm): ogni altra chiave (`n`, `microfoni`: calcolati) NON si manda */
function spzChiavi(){ return ["id","tipo","titolo","canta","canta_p","parla","parla_p","in_scena","in_scena_nota","scena","microfoni_manuale","ora","durata","dove","note_fonico","note","fonte","stato","eseguito"]; }
function spzIdReale(x){ return typeof x==="string" && /^s[0-9]{1,6}$/.test(x); }
function spzNuovoId(){ spzNuovoId.n=(spzNuovoId.n||0)+1; return "n"+spzNuovoId.n; }
function spzVoceNuova(tipo){ var T=spzTipi(), ok=T.some(function(x){ return x.k===tipo; }); return {id:spzNuovoId(), tipo:ok?tipo:"brano", titolo:""}; }
function spzClona(x){ return JSON.parse(JSON.stringify(x)); }
function spzTesto(x, max){ return (typeof x==="string" || typeof x==="number") ? String(x).replace(/[\r\n\t]+/g," ").slice(0,max) : ""; }
/* «21.10», «9», «21:10 (TBC)» → «21:10» / «09:00» / «21:10 (TBC)» (come sch_ora del server); null = non è un'ora.
   «2110» e «930» valgono 21:10 e 09:30: la tastiera numerica dell'iPhone non ha i due punti (28/12/2026). */
function spzOra(x){
  var m=/^\s*([0-9]{1,2})(?:\s*[:.,]?\s*([0-9]{2}))?\s*(\(\s*tbc\s*\)|tbc)?\s*$/i.exec(String(x==null?"":x));
  if(!m) return null;
  var h=+m[1], mi=m[2]?+m[2]:0; if(h>23 || mi>59) return null;
  return (h<10?"0":"")+h+":"+(mi<10?"0":"")+mi+(m[3]?" (TBC)":"");
}
/* durata in testo (come il pannello di oggi): solo cifre e separatori; la virgola è l'unico separatore della tastiera decimale italiana e vale «:» */
function spzDurata(x){ return spzTesto(x,12).replace(/,/g,":").replace(/[^0-9:.']/g,"").slice(0,8); }
/* microfoni di un momento: la correzione a mano vince; altrimenti il numero calcolato dal server (chi canta e chi parla con un microfono) */
function spzMic(v){
  if(v && v.microfoni_manuale && typeof v.microfoni_manuale==="object"){ var n=+v.microfoni_manuale.n; return {n:isFinite(n)?n|0:0, manuale:true}; }
  return {n:(v && +v.microfoni)>0 ? (+v.microfoni|0) : 0, manuale:false};
}
/* la forma che parte verso il server: solo i campi ammessi, niente vuoti, niente id provvisori; `nonValide` = id delle voci con un'ora scritta male (l'ora resta fuori dall'invio e il pannello la segna) */
function spzPerInvio(voci){
  var K=spzChiavi(), nonValide=[];
  var out=(voci||[]).map(function(v){
    var o={};
    K.forEach(function(k){
      var x=v[k]; if(x===undefined || x===null) return;
      if(k==="id"){ if(spzIdReale(x)) o.id=x; return; }
      if(k==="stato"){ if(x==="da_chiarire") o.stato=x; return; }
      if(k==="eseguito"){ if(x===false) o.eseguito=false; return; }
      if(k==="ora"){ if(!String(x).trim()) return; var h=spzOra(x); if(h===null){ nonValide.push(v.id); return; } o.ora=h; return; }
      if(k==="durata"){ var d=spzDurata(x); if(d) o.durata=d; return; }
      if(typeof x==="string"){ var t=x.replace(/[\r\n\t]+/g," ").trim(); if(t) o[k]=t; return; }
      if(Array.isArray(x)){ if(x.length) o[k]=x.slice(); return; }
      o[k]=x;
    });
    if(!o.tipo) o.tipo="brano";
    if(o.titolo===undefined) o.titolo="";
    return o;
  });
  return {voci:out, nonValide:nonValide};
}
function spzCanon(voci){ return JSON.stringify(spzPerInvio(voci).voci); }
/* numerazione: i brani e i bis, in sequenza (il foglio del fonico numera anche il bis) */
function spzNumeri(voci){ var n=0; return (voci||[]).map(function(v){ return spzNumerato(v.tipo) ? ++n : 0; }); }
/* totali per il piede del pannello */
function spzTotale(voci){
  var brani=0, bis=0, sec=0, senza=0, maxMic=0, dc=0;
  (voci||[]).forEach(function(v){
    if(v.tipo==="brano") brani++; else if(v.tipo==="bis") bis++;
    var s=scalettaSecondi(v.durata); if(s) sec+=s; else if(spzNumerato(v.tipo)) senza++;
    var m=spzMic(v).n; if(m>maxMic) maxMic=m;
    if(v.stato==="da_chiarire") dc++;
  });
  return {brani:brani, bis:bis, momenti:(voci||[]).length, sec:sec, totTxt:sec?scalettaFmt(sec):"", senzaDurata:senza, maxMic:maxMic, daChiarire:dc};
}
/* l'ora prevista di ogni momento: quella scritta, oppure (in grigio, mai stampata come certa) l'ultima ora scritta + le durate dei momenti in mezzo */
function spzOreStimate(voci){
  var base=null, acc=0, out=[];
  (voci||[]).forEach(function(v){
    var h=spzOra(v.ora);
    if(h!==null){ var m=/^(\d\d):(\d\d)/.exec(h); base=(+m[1])*60+(+m[2]); acc=0; out.push({ora:h, stimata:false}); }
    else if(base!==null){ var t=(base+Math.round(acc/60))%1440; out.push({ora:(Math.floor(t/60)<10?"0":"")+Math.floor(t/60)+":"+(t%60<10?"0":"")+(t%60), stimata:true}); }
    else out.push({ora:"", stimata:false});
    var s=scalettaSecondi(v.durata); if(s) acc+=s;
  });
  return out;
}
/* ---- unione a tre vie (conflitto di versione) ----
   `base` = i momenti all'ultima lettura/scrittura riuscita, `mie` = quelli che ho adesso sullo schermo, `loro` = quelli del server adesso.
   Regola: parte dai loro; per ogni momento comune vince, CAMPO PER CAMPO, chi lo ha cambiato rispetto alla base (se l'ho cambiato io vince il mio);
   i miei nuovi restano, dopo il loro predecessore; un momento tolto da loro ma modificato da me resta (con avviso); tolto da me e modificato da loro resta (con avviso).
   Se ho spostato dei momenti comuni, quelli seguono il MIO ordine. Torna {voci, avvisi, mappa}. `mappa` = id cambiati: un momento tolto altrove e tenuto da me riparte con un id
   provvisorio, perché il server non riaccetta i numeri già usati (0125/0138: rifiuterebbe ogni salvataggio da lì in poi). Nessuna parola scritta dall'utente si perde. */
function spzUnisci(base, mie, loro){
  var avvisi=[], mappa={}, K=spzChiavi().filter(function(k){ return k!=="id"; });
  function idx(a){ var m={}; (a||[]).forEach(function(v){ if(v && v.id) m[v.id]=v; }); return m; }
  var b=idx(base), m=idx(mie), t=idx(loro);
  function eq(x,y){ return JSON.stringify(x===undefined?null:x)===JSON.stringify(y===undefined?null:y); }
  function nome(v){ var s=(v.titolo||"").trim(); return "«"+(s?s.slice(0,40):spzEtich(v.tipo))+"»"; }
  function uguali(x,y){ return K.every(function(k){ return eq(x[k],y[k]); }); }
  var out=[];
  (loro||[]).forEach(function(tv){
    var bv=b[tv.id], mv=m[tv.id];
    if(!bv){ out.push(spzClona(tv)); return; }
    if(!mv){
      if(uguali(bv,tv)) return;   /* l'ho tolto io e loro non l'hanno toccato: resta tolto */
      out.push(spzClona(tv)); avvisi.push("Avevi tolto "+nome(tv)+" ma è stato modificato altrove: l'ho tenuto."); return;
    }
    var r=spzClona(tv);
    K.forEach(function(k){ if(!eq(mv[k],bv[k])){ if(mv[k]===undefined) delete r[k]; else r[k]=spzClona(mv[k]); } });
    if(r.microfoni===undefined && mv.microfoni!==undefined) r.microfoni=mv.microfoni;
    out.push(r);
  });
  (mie||[]).forEach(function(mv, i){
    var nuova=!mv.id || !b[mv.id], persa=!nuova && !t[mv.id], tenuta;
    if(persa){ if(uguali(mv,b[mv.id])) return; avvisi.push(nome(mv)+" è stato tolto altrove ma lo avevi modificato: l'ho tenuto."); }
    else if(!nuova) return;
    var pos=-1;   /* dopo il suo predecessore sullo schermo, se c'è ancora; altrimenti in testa (se era il primo) o in fondo */
    for(var j=i-1;j>=0 && pos<0;j--){ for(var q=0;q<out.length;q++) if(out[q].id===(mappa[mie[j].id]||mie[j].id)){ pos=q+1; break; } }
    if(pos<0) pos=(i===0) ? 0 : out.length;
    tenuta=spzClona(mv);
    if(persa) tenuta.id=mappa[mv.id]=spzNuovoId();
    out.splice(pos,0,tenuta);
  });
  /* ordine: se ho spostato dei momenti comuni, seguono il mio ordine (nelle stesse caselle) */
  var comuni=(mie||[]).filter(function(v){ return v.id && b[v.id] && out.some(function(o){ return o.id===v.id; }); }).map(function(v){ return v.id; });
  var ordBase=(base||[]).map(function(v){ return v.id; }).filter(function(x){ return comuni.indexOf(x)>=0; });
  if(comuni.length>1 && comuni.join("|")!==ordBase.join("|")){
    var slot=[]; out.forEach(function(o,q){ if(comuni.indexOf(o.id)>=0) slot.push(q); });
    var pool={}; out.forEach(function(o){ pool[o.id]=o; });
    slot.forEach(function(q,n){ out[q]=pool[comuni[n]]; });
  }
  return {voci:out, avvisi:avvisi, mappa:mappa};
}
/* la stessa scaletta, a parte gli id e ciò che il server normalizza da sé (spazi doppi, nomi composti dall'organico) */
function spzImpronta(voci){
  return JSON.stringify(JSON.parse(spzImprontaIntera(voci)).map(function(v){ if(v.canta_p) delete v.canta; if(v.parla_p) delete v.parla; return v; }));
}
function spzImprontaIntera(voci){
  return JSON.stringify(spzPerInvio(voci).voci.map(function(v){
    delete v.id;
    Object.keys(v).forEach(function(k){ if(typeof v[k]==="string") v[k]=v[k].replace(/\s+/g," ").trim(); });
    return v;
  }));
}
/* risposta persa: fra gli invii di cui non si è saputo l'esito, quello che il server ha davvero scritto (la sua lista è identica); null = nessuno.
   Senza, l'unione prenderebbe i momenti appena aggiunti per momenti di un altro e li raddoppierebbe. */
function spzInvioArrivato(incerti, loro){
  var x=spzImpronta(loro);
  return (incerti||[]).filter(function(i){ return spzImpronta(i.lav)===x; })[0] || null;
}
/* ---- una BOZZA ritrovata contro il server di adesso ----
   La bozza può essere vecchia e i suoi invii senza risposta possono essere arrivati lo stesso; dopo, un altro può aver corretto. Ogni scrittura alza
   la versione di 1, quindi: stessa versione = nessuno ha scritto; `versione+1` con una lista diversa = ha scritto un altro e l'invio non è arrivato;
   più avanti = non si sa, e valgono tutte e due le ipotesi (base della bozza, oppure base = ciò che era stato inviato).
   Si unisce da soli SOLO se ogni ipotesi porta allo stesso risultato e nessuna tocca un campo cambiato anche da altri. Altrimenti null: resta il
   server e la bozza si mette da parte. Torna {voci, base, incerti, avvisi}. */
function spzCampiNorm(v){ return JSON.parse(spzImprontaIntera([v]))[0]; }
function spzInConflitto(base, mie, loro){
  function idx(a){ var m={}; a.forEach(function(v){ m[v.id]=v; }); return m; }
  var m=idx(mie), t=idx(loro);
  function eq(x,y){ return JSON.stringify(x===undefined?null:x)===JSON.stringify(y===undefined?null:y); }
  if(base.some(function(bv){
    var mv=m[bv.id], tv=t[bv.id]; if(!mv) return false;   /* tolto da me: l'unione tiene comunque ciò che gli altri hanno cambiato */
    var x=spzCampiNorm(bv), y=spzCampiNorm(mv); if(!tv) return !eq(x,y);
    var z=spzCampiNorm(tv);
    return spzChiavi().some(function(k){ return k!=="id" && !eq(y[k],x[k]) && !eq(z[k],x[k]) && !eq(y[k],z[k]); });
  })) return true;
  function ordine(a){ return a.map(function(v){ return v.id; }).filter(function(id){ return m[id] && t[id] && base.some(function(b){ return b.id===id; }); }).join("|"); }
  var ob=ordine(base), om=ordine(mie), ot=ordine(loro);
  return om!==ob && ot!==ob && om!==ot;
}
function spzUnisciBozza(b, loro, versione){
  if(versione===b.versione) return {voci:b.voci, base:b.base, incerti:b.incerti, avvisi:[]};
  var voci=spzClona(b.voci), base=spzClona(b.base), arrivato=spzInvioArrivato(b.incerti, loro);
  if(arrivato){ spzRimappaId(voci, arrivato.lav, loro); return {voci:voci, base:spzClona(loro), incerti:[], avvisi:[]}; }
  var forse=spzClona(b.incerti.filter(function(i){ return versione!==i.versione+1; }));
  var altri=loro.filter(function(l){ return !b.base.some(function(x){ return x.id===l.id; }); }), mappa={};
  /* i momenti nuovi già inviati e identici a uno del server sono quelli: prendono il suo id. Uno senza testo non prova niente */
  forse.forEach(function(i){ i.lav.forEach(function(v){
    if(spzIdReale(v.id) || mappa[v.id] || !String(v.titolo||"").trim()) return;
    var x=spzImpronta([v]);
    for(var q=0;q<altri.length;q++) if(spzImpronta([altri[q]])===x){ mappa[v.id]=altri[q].id; base.push(spzClona(altri[q])); altri.splice(q,1); return; }
  }); });
  [voci].concat(forse.map(function(i){ return i.lav; })).forEach(function(l){ l.forEach(function(v){ if(mappa[v.id]) v.id=mappa[v.id]; }); });
  /* un momento nuovo già inviato e non riconosciuto: può essere quello che un altro ha corretto o tolto */
  var ignoto=voci.some(function(v){
    if(spzIdReale(v.id)) return false;
    function c(i){ return i.lav.some(function(w){ return w.id===v.id; }); }
    return forse.some(c) || (altri.length>0 && b.incerti.some(c));
  });
  var ipotesi=[base].concat(forse.map(function(i){ return i.lav; }));
  if(ignoto || ipotesi.some(function(h){ return spzInConflitto(h, voci, loro); })) return null;
  var u=ipotesi.map(function(h){ return spzUnisci(h, voci, loro); }), x0=spzImpronta(u[0].voci);
  if(u.some(function(k){ return spzImpronta(k.voci)!==x0; })) return null;
  return {voci:u[0].voci, base:spzClona(loro), incerti:[], avvisi:u[0].avvisi};
}
/* sostituisce gli id provvisori con quelli veri dati dal server: `inviate` = la lista mandata (stesso ordine della risposta), `risposta` = quella del server */
function spzRimappaId(lavoro, inviate, risposta){
  var mappa={};
  (inviate||[]).forEach(function(v,i){ var r=risposta && risposta[i]; if(v && r && v.id && r.id && v.id!==r.id) mappa[v.id]=r.id; });
  (lavoro||[]).forEach(function(v){ if(mappa[v.id]) v.id=mappa[v.id]; });
  return mappa;
}
/* ---- la copia nel documento (state.scaletta): forma del pannello di sempre + i campi nuovi SOLO se non vuoti + `v2:true` ---- */
function spzCopiaDoc(voci){
  return (voci||[]).slice(0,200).map(function(v){
    var o={ tipo:v.tipo, titolo:spzTesto(v.titolo,100), durata:spzDurata(v.durata), note:spzTesto(v.note,120), v2:true };
    if(v.canta) o.canta=spzTesto(v.canta,160);
    if(v.parla) o.parla=spzTesto(v.parla,160);
    var h=spzOra(v.ora); if(h) o.ora=h;
    if(v.dove) o.dove=spzTesto(v.dove,40);
    if(v.note_fonico) o.note_fonico=spzTesto(v.note_fonico,160);
    var mc=spzMic(v); if(mc.n>0) o.mic=Math.min(99,mc.n);
    if(v.stato==="da_chiarire") o.dc=true;
    if(v.eseguito===false) o.noes=true;
    return o;
  });
}
/* dalla copia del documento alle voci di lavoro (per mostrare qualcosa senza rete e quando il server non c'è ancora): senza id veri */
function spzDaDoc(arr){
  return (Array.isArray(arr)?arr:[]).map(function(v){
    var o={id:spzNuovoId(), tipo:v.tipo, titolo:v.titolo||"", durata:v.durata||"", note:v.note||""};
    if(v.canta) o.canta=v.canta; if(v.parla) o.parla=v.parla; if(v.ora) o.ora=v.ora; if(v.dove) o.dove=v.dove; if(v.note_fonico) o.note_fonico=v.note_fonico;
    if(v.mic>0) o.microfoni_manuale={n:v.mic}; if(v.dc) o.stato="da_chiarire"; if(v.noes) o.eseguito=false;
    return o;
  });
}
/* ---- lo SPECCHIO in Markdown: lo stesso testo che il server scrive nella sezione `scaletta` (sp_scaletta_md) e che legge il disegnatore del foglio per il fonico ---- */
function spzMd(voci){
  var n=0, tx="";
  (voci||[]).forEach(function(v){
    var num="", tit=v.titolo||"", lab=({intro:"Intro", cambio:"Cambio palco", porte:"Apertura porte", parlato:"Parlato", intervento:"Intervento"})[v.tipo];
    if(spzNumerato(v.tipo)){
      n++; num=String(n);
      tit=tit || (v.stato==="da_chiarire" ? "da chiarire" : "(senza titolo)");
      if(v.tipo==="bis") tit+=" (BIS)";
    } else if(v.tipo==="pausa") tit="PAUSA"+(tit ? " · "+tit : "");
    else if(v.tipo==="fine") tit="FINE"+(tit ? " · "+tit : "");
    else tit="▸ "+lab+(tit ? " · "+tit : "");
    var chi=[v.canta||"", v.parla ? "parla: "+v.parla : ""].filter(Boolean).join(" · ");
    if(!chi && v.stato==="da_chiarire") chi="da chiarire";
    var mic=spzMic(v).n;
    var nt=[v.note_fonico||"", mic>0 ? mic+(mic===1?" microfono":" microfoni") : "", v.ora||"", v.stato==="da_chiarire"?"da chiarire":"", v.eseguito===false?"non eseguito":"", v.fonte||"", v.note||""].filter(Boolean).join(" · ");
    tx+="\n"+schedaRigaMd([num, tit, chi, nt]);
  });
  if(!tx) return "";
  return "| N° | Titolo | Chi canta | Note |\n|---|---|---|---|"+tx;
}

/* ===================================================================================================================
   IL PANNELLO SULLO SPAZIO DEDICATO. Entra in gioco SOLO se: c'è un account, il progetto è salvato online e `spazio_leggi` risponde ok
   (interruttore `spazi` acceso). In ogni altro caso (nessun account, progetto locale, interruttore spento, funzione assente) `SPZ` resta null
   e il pannello è quello di sempre, riga per riga, senza una chiamata che fallisca a vista.
   Scrittura: UNA sostituzione di tutti i momenti con la `versione` letta (tutto o niente), a raffica unica dopo ~0,8 s dall'ultimo tasto,
   subito prima di chiudere il pannello e prima di un PDF. Conflitto di versione = unione a tre vie (spzUnisci) e nuovo tentativo: mai una parola persa.
   Senza rete: sola lettura dall'ultima copia (chiave `stageplot_v1_spazio_<id>`, cancellata all'uscita dall'account); una scrittura che non parte
   resta sullo schermo con «Riprova» e, finché il server non l'ha presa, in una BOZZA su questo dispositivo (`stageplot_v1_bozzascaletta_<id>`):
   ricaricando la pagina o riaprendo il pannello si riprende da lì (28/12/2026). =================================================================================================================== */
var SPZ=null, SPZ_GEN=0;
var SPZ_SOSPESE={};   /* scalette di altri progetti con un salvataggio in corso o fallito (solo in memoria): finiscono da sole, o si ritrovano riaprendo il progetto */
var SPZ_PANN=null, SPZ_CAMBIO=null;   /* progetto e documento per cui il pannello è stato aperto; il controllo rinviato del cambio di progetto */
function spzCloud(){ var C=window.__cloud; return (C && C.spazio && typeof C.spazio.rpc==="function") ? C : null; }
function spzProgetto(){
  var C=window.__cloud, u=null, id=null;
  try{ u=C && C.user && C.user(); id=C && C.currentId && C.currentId(); }catch(_e){}
  return (u && id) ? {id:id, uid:u.id} : null;
}
function spzAttivo(){
  if(!SPZ || !SPZ.attivo) return false;
  var p=spzProgetto(); return !!(p && p.id===SPZ.id && p.uid===SPZ.uid);   /* cambio di progetto o uscita dall'account: torna il pannello di sempre */
}
function spzRpc(fn, args, cb){ var C=spzCloud(); if(!C){ cb(null,"rete"); return; } C.spazio.rpc(fn, args, cb); }
function spzVuota(v){
  return v.tipo==="brano" && ["titolo","durata","note","canta","parla","ora","dove","note_fonico","fonte","in_scena","in_scena_nota","stato"].every(function(k){ return !String(v[k]||"").trim(); })
    && !v.microfoni_manuale && v.eseguito!==false && !(v.canta_p && v.canta_p.length) && !(v.parla_p && v.parla_p.length);
}
function spzVociUsabili(){ return SPZ ? SPZ.voci.filter(function(v){ return !spzVuota(v); }) : []; }
function spzSolaLettura(){ return !!(SPZ && SPZ.ro) || document.body.classList.contains("consult-viewer") || !!window.__projLocked; }
/* copia per la sola lettura senza rete (come la scheda): le ultime 10, la più vecchia esce */
function spzCopiaChiave(id){ return "stageplot_v1_spazio_"+id; }
function spzCopiaSalva(S){
  if(!S) return;
  try{
    localStorage.setItem(spzCopiaChiave(S.id), JSON.stringify({uid:S.uid, t:Date.now(), versione:S.versione, voci:S.base}));
    var pre=spzCopiaChiave(""), chiavi=[], n=localStorage.length|0, i;
    for(i=0;i<n;i++){ var k=localStorage.key(i); if(k && k.indexOf(pre)===0) chiavi.push(k); }
    if(chiavi.length<=10) return;
    var cp=chiavi.map(function(k){ var t=0; try{ t=(JSON.parse(localStorage.getItem(k)||"null")||{}).t||0; }catch(_e){} return {k:k, t:t}; }).sort(function(a,b){ return a.t-b.t; });
    cp.slice(0, cp.length-10).forEach(function(x){ if(x.k!==spzCopiaChiave(S.id)) try{ localStorage.removeItem(x.k); }catch(_e){} });
  }catch(_e){}
}
function spzCopiaLeggi(id, uid){
  try{ var c=JSON.parse(localStorage.getItem(spzCopiaChiave(id))||"null"); if(c && c.uid===uid && Array.isArray(c.voci)) return c; }catch(_e){}
  return null;
}
/* la BOZZA: momenti sullo schermo, base e versione da cui sono partiti (servono all'unione) e invii di cui non si sa l'esito. Non si pota: è lavoro
   che online non c'è. `chi` = lo stato che l'ha scritta: un'altra scheda del browser non cancella la bozza di questa. */
function spzBozzaChiave(id){ return "stageplot_v1_bozzascaletta_"+id; }
function spzBozzaSalva(S){
  try{
    localStorage.setItem(spzBozzaChiave(S.id), JSON.stringify({uid:S.uid, t:Date.now(), chi:S.chi, versione:S.versione, base:S.base, voci:S.voci, incerti:S.incerti.concat(S.inVolo?[S.inVolo]:[])}));
    S.bozza=true;
  }catch(_e){ S.bozza=false; }
}
function spzBozzaTogli(S){
  S.bozza=false;
  try{ var k=spzBozzaChiave(S.id), b=JSON.parse(localStorage.getItem(k)||"null"); if(b && b.chi===S.chi) localStorage.removeItem(k); }catch(_e){}
}
function spzBozzaLeggi(p){
  try{ var b=JSON.parse(localStorage.getItem(spzBozzaChiave(p.id))||"null"); if(b && b.uid===p.uid && Array.isArray(b.voci) && Array.isArray(b.base) && Array.isArray(b.incerti)) return b; }catch(_e){}
  return null;
}
/* dalla bozza allo stato: in sola lettura finché il server non risponde, poi parte il salvataggio (spzCarica) */
function spzDaBozza(p, b){
  var S=spzNuovoStato(p, b.base, b.versione);
  S.voci=b.voci; S.incerti=b.incerti; S.dirty=true; S.ritrovata=true; S.carico=true; S.ro=true; S.daCopia=b.t;
  var n=spzNuovoId.n||0;   /* gli id provvisori ripartono da 1 a ogni pagina: mai uno già usato nella bozza */
  [b.voci].concat(b.incerti.map(function(i){ return i.lav; })).forEach(function(l){ (l||[]).forEach(function(v){ var m=/^n([0-9]+)$/.exec(v.id||""); if(m) n=Math.max(n, +m[1]); }); });
  spzNuovoId.n=n;
  spzBozzaSalva(S);
  return S;
}
/* le bozze MESSE DA PARTE: il server è andato avanti e unirle da soli potrebbe cancellare il lavoro di un altro. Il pannello mostra il server e lo
   dice; decide la persona («Rimetti le mie» / «Scartale»). La chiave comincia come quella della bozza: stessa pulizia e stesso avviso all'uscita. */
function spzFermaChiave(id){ return spzBozzaChiave("ferma_"+id); }
function spzFermeLeggi(id, uid){
  try{ var l=JSON.parse(localStorage.getItem(spzFermaChiave(id))||"null"); if(l && l.uid===uid && Array.isArray(l.bozze)) return l.bozze; }catch(_e){}
  return [];
}
function spzFermeScrivi(S){
  try{
    if(S.ferme.length) localStorage.setItem(spzFermaChiave(S.id), JSON.stringify({uid:S.uid, t:Date.now(), bozze:S.ferme}));
    else localStorage.removeItem(spzFermaChiave(S.id));
    S.fermeRam=false;
  }catch(_e){ S.fermeRam=S.ferme.length>0; }
  return !S.fermeRam;
}
function spzMettiFerma(S, loro, versione){
  S.ferme=spzFermeLeggi(S.id, S.uid).concat([{t:S.daCopia||Date.now(), base:S.base, voci:S.voci}]);
  if(spzFermeScrivi(S)) spzBozzaTogli(S);
  else { spzBozzaTogli(S); if(!spzFermeScrivi(S)) spzBozzaSalva(S); }   /* archivio pieno: si prova al posto della bozza, o la bozza resta dov'è */
  S.voci=spzClona(loro); S.base=spzClona(loro); S.versione=versione|0; S.incerti=[]; S.dirty=false; S.ancora=false; S.daBozza=false; S.aperta=null; S.conferma=null; S.msg=null; S.msgUnione=null;
  if(SPZ_SOSPESE[S.id]===S) delete SPZ_SOSPESE[S.id];
  spzCopiaSalva(S);
  if(spzQui(S)){ spzSincronizzaDoc(); spzRender(true); }
  spzAvvisa(S);
}
/* la bozza ritrovata incontra il server (alla lettura, o se una scrittura trova un'altra versione) */
function spzRiprendiBozza(S, loro, versione){
  var u=spzUnisciBozza(S, loro, versione);
  if(!u){ spzMettiFerma(S, loro, versione); return; }
  var avanti=(versione!==S.versione);
  S.voci=spzClona(u.voci); S.base=spzClona(u.base); S.versione=versione|0; S.incerti=u.incerti; S.daBozza=true;
  var uguale=!S.incerti.length && JSON.stringify(spzPerInvio(S.base).voci)===JSON.stringify(spzDaInviare(S).voci);
  if(avanti && !uguale){
    S.msgUnione={tipo:"info", testo:"La scaletta era stata cambiata da un'altra parte: ho unito le novità con le tue modifiche."+(u.avvisi.length ? " "+u.avvisi.join(" ") : "")};
    S.msg=S.msgUnione;
  }
  if(uguale){   /* era già tutto online */
    S.dirty=false; S.daBozza=false; S.ancora=false; S.msg=null; spzBozzaTogli(S); spzCopiaSalva(S);
    if(SPZ_SOSPESE[S.id]===S) delete SPZ_SOSPESE[S.id];
    if(spzQui(S)) spzSincronizzaDoc();
  } else spzProgramma(0, S);
  if(spzQui(S)) spzRender(true);
}
/* di quali momenti parla una bozza messa da parte: i primi tre */
function spzFermaNomi(h){
  var b={}, m={}, out=[];
  h.base.forEach(function(v){ b[v.id]=v; }); h.voci.forEach(function(v){ m[v.id]=v; });
  function nome(v){ var s=String(v.titolo||"").trim(); return "«"+(s?s.slice(0,40):spzEtich(v.tipo))+"»"; }
  h.voci.forEach(function(v){ if(!spzVuota(v) && (!b[v.id] || spzImprontaIntera([v])!==spzImprontaIntera([b[v.id]]))) out.push(nome(v)); });
  h.base.forEach(function(v){ if(!m[v.id]) out.push(nome(v)); });
  return out.slice(0,3).join(", ")+(out.length>3 ? " (+"+(out.length-3)+")" : "");
}
function spzRimetti(){
  var S=SPZ; if(!spzAttivo() || spzSolaLettura() || !S.ferme.length) return;
  var h=S.ferme[S.ferme.length-1], mie=spzClona(h.voci);
  mie.forEach(function(v){ if(!spzIdReale(v.id)) v.id=spzNuovoId(); });   /* gli id provvisori della bozza possono essere già usati in questa pagina */
  var u=spzUnisci(h.base, mie, S.voci);
  S.voci=u.voci; S.aperta=null; S.conferma=null; S.scarta=false;
  S.msgUnione=u.avvisi.length ? {tipo:"info", testo:u.avvisi.join(" ")} : null; S.msg=S.msgUnione;
  S.ferme=S.ferme.slice(0,-1);
  spzProgramma(0, S);
  if(S.bozza) spzFermeScrivi(S);   /* si toglie da parte solo quando sta nella bozza che parte */
  spzRender(true);
}
function spzScarta(){
  var S=SPZ; if(!spzAttivo() || spzSolaLettura() || !S.ferme.length) return;
  if(!S.scarta){ S.scarta=true; spzMsgRender(); return; }   /* primo tocco: chiede conferma, come «Togli» */
  S.scarta=false; S.ferme=S.ferme.slice(0,-1); spzFermeScrivi(S); spzMsgRender();
}
function spzStati(){ return (SPZ?[SPZ]:[]).concat(Object.keys(SPZ_SOSPESE).map(function(k){ return SPZ_SOSPESE[k]; })); }
/* la pagina si chiude (uscitaDaChiedere): si chiede se il salvataggio è fallito o se la bozza non sta nel browser */
function spzDaChiedere(){ return spzStati().some(function(S){ return S.fermeRam || (S.dirty && (!S.bozza || !!(S.msg && S.msg.tipo==="err"))); }); }
/* la pagina va in secondo piano o si chiude: ciò che aspettava gli 0,8 s parte adesso */
function spzSubito(){ spzStati().forEach(function(S){ if(S.timer) spzFlush(S); }); }
/* prima di uscire dall'account (che cancella le bozze): si salva ciò che si può; cb(true) = resta qualcosa che online non c'è */
function spzPrimaDiUscire(cb){
  var t0=Date.now();
  function resta(){
    var p=spzBozzaChiave("");
    return spzStati().some(function(S){ return S.dirty; }) || uscitaChiavi(localStorage).some(function(k){ return String(k).indexOf(p)===0; });
  }
  function guarda(){
    if(Date.now()-t0<6000 && spzStati().some(function(S){ return S.salvando || S.timer; })){ setTimeout(guarda, 150); return; }
    cb(resta());
  }
  if(!resta()){ cb(false); return; }
  spzStati().forEach(function(S){ if(S.dirty) spzFlush(S); });
  guarda();
}
function spzNuovoStato(p, voci, versione){
  return {chi:Date.now()+"-"+Math.random(), bozza:false, inVolo:null, ritrovata:false, daBozza:false, ferme:spzFermeLeggi(p.id, p.uid), fermeRam:false, scarta:false, id:p.id, uid:p.uid, attivo:true, versione:versione|0, base:spzClona(voci), voci:spzClona(voci), carico:false, ro:false, offline:false, daCopia:0,
    msg:null, aperta:null, conferma:null, salvando:false, ancora:false, dirty:false, timer:null, unioni:0, incerti:[], avvisato:false, firma:null, organico:false, ok:0};
}
/* il pannello di sempre ⇄ quello dello spazio: pochi interruttori visivi, tutti sotto la classe `spz-on` del body */
function spzModo(on){
  document.body.classList.toggle("spz-on", !!on);
  var intro=document.getElementById("scIntro");
  if(intro){
    if(intro.getAttribute("data-doc")===null) intro.setAttribute("data-doc", intro.textContent);
    intro.textContent = on ? "La descrizione del concerto, momento per momento: porte, parlati, brani, pause, bis. Tocca una riga per completarla." : intro.getAttribute("data-doc");
  }
  var add=document.getElementById("spzAdd"); if(add) add.hidden=!on;
  if(!on){ var m=document.getElementById("spzMsg"); if(m) m.hidden=true; var vz=document.getElementById("spzVuota"); if(vz) vz.hidden=true; }
}
/* finché la prima lettura è in volo il pannello di sempre non si scrive (inerte, senza cambiare aspetto): ciò che si scrivesse verrebbe poi sostituito dai dati del server */
function spzAttesa(on){
  var r=document.getElementById("scRows"), a=document.querySelector("#scalettaSec .sc-add:not(.spz-add)");
  if(r) r.inert=!!on; if(a) a.inert=!!on;
}
/* si lascia il progetto di questa scaletta: ciò che non è ancora salvato parte subito, col SUO id, e non tocca il progetto che si apre */
function spzMettiDaParte(){
  var S=SPZ; SPZ=null; if(!S) return;
  if(S.dirty || S.salvando){ SPZ_SOSPESE[S.id]=S; spzFlush(S); }
}
function spzDimentica(){   /* uscita dall'account: niente resta in memoria */
  [SPZ].concat(Object.keys(SPZ_SOSPESE).map(function(k){ return SPZ_SOSPESE[k]; })).forEach(function(S){ if(S) clearTimeout(S.timer); });
  var r=document.getElementById("scRows"); if(SPZ && r) r.innerHTML="";   /* i testi di chi esce non restano nella pagina */
  SPZ=null; SPZ_SOSPESE={}; SPZ_PANN=scalettaEdit ? {id:null, ep:-1} : null; SPZ_GEN++;   /* pannello aperto: il prossimo progetto lo rilegge */
  spzAttesa(false); spzModo(false);
}
/* a ogni cambio di stato del documento (schedaPastigliaAggiorna): il progetto aperto è ancora quello del pannello? Rinviato, perché durante
   l'apertura documento e id cambiano in due momenti diversi */
function spzControllaProgetto(){
  if(SPZ_CAMBIO) return;
  SPZ_CAMBIO=setTimeout(function(){ SPZ_CAMBIO=null; spzProgettoCambiato(); }, 0);
}
function spzProgettoCambiato(){
  var C=window.__cloud, u=null, p=spzProgetto(), ep=window.__docEpoch||0;
  try{ u=C && C.user && C.user(); }catch(_e){}
  if(!u) return;   /* sessione scaduta: il lavoro resta in memoria, come sempre */
  if(spzStati().some(function(S){ return S.uid!==u.id; })) spzDimentica();   /* è entrato un altro account: la bozza del primo resta nel browser, legata a lui */
  if(SPZ && !(p && p.id===SPZ.id)){ spzMettiDaParte(); spzModo(false); if(scalettaEdit) renderScaletta(true); }
  if(!scalettaEdit || !SPZ_PANN || SPZ_PANN.ep===ep) return;   /* stesso documento (anche quando il primo salvataggio gli dà un id): il pannello resta com'è */
  if(p && SPZ_PANN.id!==p.id) spzApri();
  else SPZ_PANN={id:p?p.id:null, ep:ep};
}
function spzApri(){
  var p=spzProgetto(); SPZ_PANN={id:p?p.id:null, ep:window.__docEpoch||0};
  if(!p || !spzCloud()) return;
  var gen=++SPZ_GEN;
  if(SPZ && (SPZ.id!==p.id || SPZ.uid!==p.uid)) spzMettiDaParte();
  if(!SPZ && SPZ_SOSPESE[p.id]){ if(SPZ_SOSPESE[p.id].uid===p.uid) SPZ=SPZ_SOSPESE[p.id]; delete SPZ_SOSPESE[p.id]; }   /* il lavoro lasciato qui prima */
  if(!SPZ){ var bz=spzBozzaLeggi(p); if(bz) SPZ=spzDaBozza(p, bz); }   /* modifiche mai arrivate online, lasciate da una pagina chiusa */
  if(!SPZ){   /* se questo progetto ha una copia dello spazio, l'interruttore era acceso: si parte da quella invece di far lampeggiare il pannello di sempre */
    var c=spzCopiaLeggi(p.id, p.uid);
    if(c){ SPZ=spzNuovoStato(p, c.voci, c.versione); SPZ.carico=true; SPZ.daCopia=c.t; SPZ.ro=true; }
  }
  if(SPZ){ spzModo(true); spzRender(true); } else spzAttesa(true);
  spzRpc("spazio_leggi", {p_id:p.id, p_spazio:"scaletta"}, function(d, err){
    if(gen!==SPZ_GEN || !scalettaEdit){ if(gen===SPZ_GEN) spzAttesa(false); return; }
    spzAttesa(false);
    var ora=spzProgetto(); if(!ora || ora.id!==p.id) return;   /* nel frattempo si è aperto un altro progetto */
    if(!err && d && d.ok===true && Array.isArray(d.voci)){ spzCarica(p, d); return; }
    /* interruttore spento, funzione assente (404), progetto non ancora online: pannello di sempre */
    var spenta=(d && (d.errore==="spazi_spenti")) || err==="http_404";
    if(!spenta && !(d && d.errore==="non_trovato") && (!SPZ || SPZ.daDoc) && scalettaV2(state.scaletta)){
      /* lettura fallita e nessuna copia su questo dispositivo, ma il documento dice che la scaletta sta nello spazio dedicato: la sua copia, in sola
         lettura. Nel pannello di sempre ciò che si scrive verrebbe cancellato dai dati del server alla lettura dopo. */
      SPZ=spzNuovoStato(p, spzDaDoc(scalettaNorm(state.scaletta)), 0); SPZ.daDoc=true; SPZ.ro=true; SPZ.offline=true;
      SPZ.msg={tipo:"err", testo:uiT("scaletta.nonLetta"), riprova:"leggi"};
      spzModo(true); spzRender(true); return;
    }
    if(err==="rete"){
      if(SPZ && SPZ.id===p.id){
        SPZ.carico=false; SPZ.ro=true; SPZ.offline=true;
        SPZ.msg={tipo:"info", testo:"Senza rete: la scaletta è in sola lettura (copia del "+spzQuando(SPZ.daCopia||Date.now())+")."};
        spzRender(true);
      }
      return;
    }
    if(SPZ && SPZ.id===p.id && !spenta && d && d.errore!=="non_trovato"){
      SPZ.carico=false; SPZ.msg={tipo:"err", testo:"Non riesco a leggere la scaletta salvata ("+String(err||(d&&d.errore)||"errore")+").", riprova:"leggi"}; spzRender(true); return;
    }
    if(SPZ && SPZ.id===p.id && SPZ.dirty && !SPZ.ritrovata) return;   /* c'è del lavoro non salvato: non si butta */
    SPZ=null; spzModo(false); renderScaletta(true);
  });
}
function spzQuando(ms){ try{ return new Date(ms).toLocaleString("it",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"}); }catch(_e){ return ""; } }
function spzCarica(p, d){
  var S=SPZ;
  if(S && S.id===p.id && S.ritrovata){
    S.carico=false; S.ro=false; S.offline=false; S.ritrovata=false; S.organico=!!d.organico_presente; spzModo(true);
    spzRiprendiBozza(S, d.voci, d.versione); return;
  }
  if(S && S.id===p.id && (S.dirty || S.salvando)){ S.carico=false; S.ro=false; S.offline=false; spzRender(true); if(S.dirty && !S.salvando) spzProgramma(0); return; }   /* lavoro in corso: riprova da solo, e lo risolve il salvataggio (unione) */
  var aperta=(S && S.id===p.id) ? S.aperta : null;
  SPZ=spzNuovoStato(p, d.voci, d.versione); SPZ.aperta=aperta; SPZ.organico=!!d.organico_presente;
  SPZ.ro=false;
  spzCopiaSalva(SPZ); spzSincronizzaDoc(); spzModo(true); spzRender(true);
}
/* la copia derivata nel documento (offline, link condiviso, Esporta): si riscrive solo se è diversa */
function spzSincronizzaDoc(){
  var S=SPZ; if(!spzAttivo() || S.ro || S.offline) return;   /* mai nel documento di un altro progetto */
  var nuovo=scalettaNorm(spzCopiaDoc(S.voci.filter(function(v){ return !spzVuota(v); }))), cur=scalettaNorm(state.scaletta);
  if(JSON.stringify(nuovo)===JSON.stringify(cur)) return;
  if(!nuovo.length) delete state.scaletta; else state.scaletta=nuovo;
  saveSoon();
}
/* ---------- il salvataggio ---------- */
function spzProgramma(ms, S0){
  var S=S0||SPZ; if(!S) return;
  S.dirty=true; clearTimeout(S.timer); spzBozzaSalva(S);
  S.timer=setTimeout(function(){ S.timer=null; spzFlush(S); }, ms==null?800:ms);
  if(spzQui(S)) spzMsgRender();
}
function spzQui(S){ return S===SPZ && spzAttivo(); }   /* è la scaletta del progetto aperto: solo allora si toccano il pannello e il documento */
/* un salvataggio fallito che nel pannello non si vede (chiuso, o si è passati a un altro progetto): si dice, una volta */
function spzAvvisa(S){
  var qui=spzQui(S); if((qui && scalettaEdit) || S.avvisato) return;
  S.avvisato=true;
  try{ if(window.__toast) window.__toast(qui ? uiT("scaletta.nonSalvata") : uiT("scaletta.nonSalvataAltro"), true); }catch(_e){}
}
function spzDaInviare(S){
  var lav=S.voci.filter(function(v){ return !spzVuota(v); }).map(spzClona), inv=spzPerInvio(lav);   /* copie: ciò che si scrive mentre la richiesta è in volo NON entra nella base */
  return {lav:lav, voci:inv.voci, nonValide:inv.nonValide};
}
function spzFlush(S0){
  var S=S0||SPZ; if(!S || !S.attivo || (spzQui(S) ? spzSolaLettura() : S.ro)) return;
  clearTimeout(S.timer); S.timer=null;
  var C=window.__cloud, u=null; try{ u=C && C.user && C.user(); }catch(_e){}
  if(u && u.id!==S.uid) return;   /* mai il lavoro di un account con la sessione di un altro */
  if(S.salvando){ S.ancora=true; return; }
  var inv=spzDaInviare(S);
  if(!S.incerti.length && JSON.stringify(spzPerInvio(S.base).voci)===JSON.stringify(inv.voci)){   /* con un invio incerto il server può avere altro: si manda comunque */
    S.dirty=false; spzBozzaTogli(S); if(!inv.nonValide.length) S.msg=null; if(SPZ_SOSPESE[S.id]===S) delete SPZ_SOSPESE[S.id]; if(spzQui(S)) spzMsgRender(); return;
  }
  S.inVolo={lav:inv.lav, voci:inv.voci, nonValide:inv.nonValide, versione:S.versione}; spzBozzaSalva(S);   /* se la pagina si chiude adesso non si sa se arriva */
  S.salvando=true; S.ancora=false; if(spzQui(S)) spzMsgRender();
  spzRpc("spazio_modifica", {p_id:S.id, p_spazio:"scaletta", p_operazioni:[{op:"sostituisci_tutto", voci:inv.voci}], p_versione:S.versione}, function(d, err){ spzEsito(S, inv, d, err); });
}
function spzEsito(S, inv, d, err){
  S.salvando=false; S.inVolo=null;
  if(S!==SPZ && SPZ_SOSPESE[S.id]!==S) return;
  var qui=spzQui(S);
  if(err){
    S.dirty=true;
    var questo=spzImpronta(inv.lav);   /* lo stesso testo riprovato più volte vale una volta sola (con la versione più bassa: la più prudente) */
    if(!S.incerti.some(function(i){ return spzImpronta(i.lav)===questo; })) S.incerti=S.incerti.concat([{lav:inv.lav, voci:inv.voci, nonValide:inv.nonValide, versione:S.versione}]).slice(-20);
    spzBozzaSalva(S);   /* può essere arrivato lo stesso */
    S.msg={tipo:"err", testo: err==="rete" ? "Non riesco a salvare: manca la rete. Le tue modifiche restano qui." : "Non riesco a salvare ("+String(err)+"). Le tue modifiche restano qui.", riprova:"salva"};
    if(qui) spzMsgRender(); spzAvvisa(S); return;
  }
  if(d && d.ok===true){
    var base;
    if(Array.isArray(d.voci)){
      var inviate=spzClona(d.voci);
      var mappa=spzRimappaId(S.voci, inv.lav, inviate);
      if(qui) spzIdRighe(mappa);
      if(mappa && S.aperta && mappa[S.aperta]) S.aperta=mappa[S.aperta];
      if(mappa && S.conferma && mappa[S.conferma]) S.conferma=mappa[S.conferma];
      inviate.forEach(function(r,i){ if(inv.lav[i] && inv.lav[i].microfoni!==undefined) r.microfoni=inv.lav[i].microfoni; });
      base=inviate;
    } else base=spzClona(inv.lav);   /* nessun_cambiamento: il server ha già questi momenti */
    S.base=base; S.versione=d.versione|0; S.unioni=0; S.incerti=[]; S.daBozza=false; S.avvisato=false; S.ok=Date.now();
    S.dirty=(JSON.stringify(spzPerInvio(S.base).voci)!==JSON.stringify(spzDaInviare(S).voci));
    S.msg=inv.nonValide.length ? {tipo:"err", testo:"Un'ora non è scritta bene (per esempio 21:10): quella voce è salvata senza ora."} : (S.msgUnione || {tipo:"ok", testo:"Salvato"});   /* l'avviso dell'unione resta finché non si scrive ancora */
    spzCopiaSalva(S);
    if(qui){ spzSincronizzaDoc(); spzDopoSalva(); }
    if(!S.dirty) spzBozzaTogli(S);
    if(S.ancora || S.dirty) spzProgramma(150, S);
    else if(S!==SPZ) delete SPZ_SOSPESE[S.id];
    else setTimeout(function(){ if(SPZ===S && S.msg && S.msg.tipo==="ok" && Date.now()-S.ok>=1500){ S.msg=null; spzMsgRender(); } }, 1800);
    return;
  }
  if(d && d.errore==="versione_cambiata"){
    var loro=(d.dati_attuali && Array.isArray(d.dati_attuali.voci)) ? d.dati_attuali.voci : [];
    if(S.daBozza){ if(++S.unioni>3) spzMettiFerma(S, loro, d.versione_attuale|0); else spzRiprendiBozza(S, loro, d.versione_attuale|0); return; }   /* mai una bozza vecchia sopra il lavoro di un altro */
    var arrivato=spzInvioArrivato(S.incerti, loro); S.incerti=[];
    if(arrivato){ spzEsito(S, arrivato, {ok:true, voci:loro, versione:d.versione_attuale}, null); return; }   /* l'aveva scritto lui: è la risposta che si era persa */
    S.unioni++;
    if(S.unioni>3){ S.dirty=true; S.msg={tipo:"err", testo:"La scaletta cambia continuamente da un'altra parte: non riesco a unire. Le tue modifiche restano qui.", riprova:"salva"}; if(qui) spzMsgRender(); spzAvvisa(S); return; }
    var u=spzUnisci(S.base, S.voci, loro);
    if(qui) spzIdRighe(u.mappa);   /* prima di ridisegnare: il campo in cui si scrive tiene il cursore */
    if(u.mappa[S.aperta]) S.aperta=u.mappa[S.aperta];
    if(u.mappa[S.conferma]) S.conferma=u.mappa[S.conferma];
    S.voci=u.voci; S.base=spzClona(loro); S.versione=d.versione_attuale|0; S.dirty=true;
    S.msgUnione={tipo:"info", testo:"La scaletta era stata cambiata da un'altra parte: ho unito le novità con le tue modifiche."+(u.avvisi.length ? " "+u.avvisi.join(" ") : "")};
    S.msg=S.msgUnione;
    if(qui) spzRender(true);
    spzProgramma(0, S);
    return;
  }
  S.dirty=true; spzBozzaSalva(S);
  var testo;
  switch(d && d.errore){
    case "forma_non_valida": testo="La scaletta non è stata salvata: "+((d.elenco||[]).slice(0,2).join(" · ")||"controlla i campi")+"."; break;
    case "scrittura_non_permessa": testo="Non hai il permesso di modificare questa scaletta."; break;
    case "spazi_spenti": testo="Gli spazi dedicati sono stati spenti: ricarica la pagina per tornare alla scaletta di sempre."; S.ro=true; break;
    case "non_autenticato": testo="Sei uscito dall'account: accedi di nuovo per salvare."; break;
    case "non_trovato": testo="Questo progetto non è più online: la scaletta non è stata salvata."; break;
    default: testo="Non riesco a salvare ("+String((d&&d.errore)||"errore")+"). Le tue modifiche restano qui.";
  }
  S.msg={tipo:"err", testo:testo, riprova:(d&&d.errore==="forma_non_valida")?null:"salva"};
  if(qui){ if(S.ro) spzRender(true); else spzMsgRender(); }
  spzAvvisa(S);
}
function spzChiudi(){
  spzAttesa(false);
  var S=SPZ; if(!S || !S.attivo) return;
  S.conferma=null; clearTimeout(S.timer); S.timer=null;
  if(!S.dirty) return;
  S.avvisato=false;   /* se il salvataggio non riesce lo dice spzAvvisa, quando si sa */
  if(spzSolaLettura()) spzAvvisa(S); else spzFlush(S);
}
/* dopo un'unione i numeri calcolati (microfoni) del server si rileggono, senza toccare ciò che l'utente ha sullo schermo */
function spzRileggiCalcolati(){
  var S=SPZ; if(!S) return; var gen=S.id;
  spzRpc("spazio_leggi", {p_id:S.id, p_spazio:"scaletta"}, function(d, err){
    if(SPZ!==S || err || !d || d.ok!==true || !Array.isArray(d.voci)) return;
    var m={}; d.voci.forEach(function(v){ m[v.id]=v.microfoni; });
    S.voci.forEach(function(v){ if(m[v.id]!==undefined) v.microfoni=m[v.id]; });
    S.base.forEach(function(v){ if(m[v.id]!==undefined) v.microfoni=m[v.id]; });
    spzRender(true);
  });
}
/* dopo un salvataggio i momenti sono gli stessi (cambiano solo gli id provvisori): si aggiornano gli attributi e i testi SENZA rifare i campi, così la tastiera resta aperta */
function spzDopoSalva(){
  if(premutaAspetta(document.getElementById("scRows"), "scaletta", spzDopoSalva)) return;   /* durante un trascinamento le righe non sono nell'ordine dei momenti */
  if(!spzRiallinea()) spzRender(true);
}
/* gli id veri al posto dei provvisori, riga per riga: anche col dito giù la riga premuta resta la sua */
function spzIdRighe(mappa){
  var host=document.getElementById("scRows"); if(!mappa || !host || !host.querySelectorAll) return;
  [].forEach.call(host.querySelectorAll(".spz-row"), function(r){ var id=mappa[r.getAttribute("data-id")]; if(id) r.setAttribute("data-id", id); });
}
/* l'ordine lasciato dal dito; i momenti arrivati intanto da un'altra parte restano dopo quello che avevano davanti */
function spzRiordina(voci, ordine){
  var per={}; voci.forEach(function(v){ per[v.id]=v; });
  var out=ordine.map(function(id){ return per[id]; }).filter(Boolean);
  voci.forEach(function(v,i){ if(ordine.indexOf(v.id)<0) out.splice(i ? out.indexOf(voci[i-1])+1 : 0, 0, v); });
  return out;
}
function spzRiallinea(){
  var S=SPZ, host=document.getElementById("scRows"); if(!S || !host) return false;
  var rows=host.querySelectorAll(".spz-row"); if(rows.length!==S.voci.length) return false;
  for(var i=0;i<rows.length;i++) if(rows[i].getAttribute("data-tipo")!==S.voci[i].tipo) return false;
  for(var j=0;j<rows.length;j++) rows[j].setAttribute("data-id", S.voci[j].id);
  S.firma=JSON.stringify([S.voci.map(function(v){ return [v.id,v.tipo]; }), S.aperta, spzSolaLettura(), S.conferma, S.carico]);
  spzTesti(); spzMsgRender(); return true;
}
/* ---------- le azioni ---------- */
function spzTrova(id){ var S=SPZ; if(!S) return null; for(var i=0;i<S.voci.length;i++) if(S.voci[i].id===id) return S.voci[i]; return null; }
function spzAggiungi(tipo){
  var S=SPZ; if(!S || spzSolaLettura()) return -1;
  if(S.voci.length>=200){ if(window.__toast) window.__toast("La scaletta arriva al massimo a 200 momenti.", true); return -1; }
  var v=spzVoceNuova(tipo); S.voci.push(v); S.aperta=v.id; S.conferma=null;
  spzRender(true); if(!spzVuota(v)) spzProgramma();
  var row=document.querySelector('#scRows .spz-row[data-id="'+v.id+'"]');
  if(row){ var inp=row.querySelector('[data-f="titolo"]'); if(inp && inp.focus) try{ inp.focus({preventScroll:true}); }catch(_e){} try{ row.scrollIntoView({block:"nearest"}); }catch(_e){} }
  return S.voci.length-1;
}
function spzSposta(id, dir){
  var S=SPZ; if(!S || spzSolaLettura()) return false;
  var i=-1; S.voci.forEach(function(v,k){ if(v.id===id) i=k; });
  var j=i+dir; if(i<0 || j<0 || j>=S.voci.length) return false;
  var t=S.voci[i]; S.voci[i]=S.voci[j]; S.voci[j]=t;
  spzRender(true); spzProgramma(300);
  var b=document.querySelector('#scRows .spz-row[data-id="'+id+'"] [data-spz="'+(dir<0?"su":"giu")+'"]'); if(b && b.focus) try{ b.focus({preventScroll:true}); }catch(_e){}
  return true;
}
function spzTogli(id){
  var S=SPZ; if(!S || spzSolaLettura()) return false;
  if(S.conferma!==id){   /* primo tocco: chiede conferma (non c'è Annulla: il server tiene la cronologia, ma meglio non servirsene) */
    S.conferma=id; spzRender(true);
    clearTimeout(S.tConf); S.tConf=setTimeout(function(){ if(SPZ===S && S.conferma===id){ S.conferma=null; spzRender(true); } }, 4000);
    return false;
  }
  var i=-1; S.voci.forEach(function(v,k){ if(v.id===id) i=k; }); if(i<0) return false;
  S.voci.splice(i,1); S.conferma=null; if(S.aperta===id) S.aperta=null;
  spzRender(true); spzProgramma(300); return true;
}
function spzApriRiga(id){
  var S=SPZ; if(!S) return;
  S.aperta=(S.aperta===id) ? null : id; S.conferma=null; spzRender(true);
  if(S.aperta){ var row=document.querySelector('#scRows .spz-row[data-id="'+id+'"]'); if(row){ try{ row.scrollIntoView({block:"nearest"}); }catch(_e){} } }
}
function spzCampo(id, campo, val){
  var S=SPZ, v=spzTrova(id); if(!S || !v || spzSolaLettura()) return;
  var MAX={titolo:100, canta:160, parla:160, note_fonico:160, note:160, fonte:80, dove:40, in_scena_nota:80};
  if(campo==="durata") val=spzDurata(val);
  else if(MAX[campo]) val=spzTesto(val, MAX[campo]);
  else if(campo==="ora") val=spzTesto(val, 14);
  if(val==="" || val==null) delete v[campo]; else v[campo]=val;
  S.msgUnione=null; if(S.msg && S.msg.tipo=="info") S.msg=null;
  spzProgramma(); spzTesti();
}
function spzSetMic(id, n){
  var v=spzTrova(id); if(!v || spzSolaLettura()) return;
  if(n===null){ delete v.microfoni_manuale; }
  else { var o=v.microfoni_manuale && typeof v.microfoni_manuale==="object" ? v.microfoni_manuale : {}; v.microfoni_manuale=Object.assign({}, o, {n:Math.max(0, Math.min(99, n|0))}); }
  spzProgramma(); spzRender(true);
}
/* ---------- il disegno ---------- */
function spzMsgRender(){
  var S=SPZ, el=document.getElementById("spzMsg"); if(!el) return;
  if(!S || !S.attivo){ el.hidden=true; return; }
  var t="", cls="spz-msg", riprova=null, ferma=false;
  if(S.carico){ t="Aggiorno la scaletta…"; }
  else if(S.salvando){ t="Salvo…"; cls+=" spz-info"; }
  else if(S.msg){ t=S.msg.testo; cls+=" spz-"+S.msg.tipo; riprova=S.msg.riprova; }
  else if(S.ferme.length){ var fe=S.ferme[S.ferme.length-1]; ferma=true; cls+=" spz-info"; t=uiT("scaletta.ferma",{quando:spzQuando(fe.t), nomi:spzFermaNomi(fe)}); }
  else if(S.dirty){ t="Da salvare…"; cls+=" spz-info"; }
  el.className=cls; el.hidden=!t; el.textContent=t;
  if(t && riprova){
    var b=document.createElement("button"); b.type="button"; b.className="spz-rip"; b.setAttribute("data-spz","riprova"); b.setAttribute("data-r",riprova); b.textContent="Riprova"; el.appendChild(document.createTextNode(" ")); el.appendChild(b);
  }
  if(ferma && !spzSolaLettura()) [["rimetti", uiT("scaletta.fermaRimetti")], ["scarta", S.scarta ? uiT("scaletta.fermaConferma") : uiT("scaletta.fermaScarta")]].forEach(function(x){
    var k=document.createElement("button"); k.type="button"; k.className="spz-rip"; k.setAttribute("data-spz",x[0]); k.textContent=x[1]; el.appendChild(document.createTextNode(" ")); el.appendChild(k);
  });
}
function spzAddRender(){
  var box=document.getElementById("spzAdd"); if(!box) return;
  var S=SPZ, ro=spzSolaLettura();
  box.hidden=!S || ro;
  if(!S || ro || box.getAttribute("data-fatto")==="1") return;
  box.setAttribute("data-fatto","1"); box.innerHTML="";
  function btn(testo, att, cls){ var b=document.createElement("button"); b.type="button"; b.className=cls||"btn"; b.setAttribute("data-spz-add", att); b.textContent=testo; return b; }
  box.appendChild(btn("+ Brano","brano","btn primary")); box.appendChild(btn("Parlato","parlato")); box.appendChild(btn("Pausa","pausa")); box.appendChild(btn("Bis","bis"));
  var alt=document.createElement("button"); alt.type="button"; alt.className="btn"; alt.id="spzAltro"; alt.setAttribute("data-spz","altro"); alt.setAttribute("aria-expanded","false"); alt.textContent="Altro ▾"; box.appendChild(alt);
  var el=document.createElement("div"); el.className="spz-altri"; el.id="spzAltri"; el.hidden=true;
  [["porte","Apertura porte"],["intro","Intro"],["intervento","Intervento"],["cambio","Cambio palco"],["fine","Fine"]].forEach(function(x){ el.appendChild(btn(x[1], x[0])); });
  box.appendChild(el);
}
/* i testi di ogni riga (titolo, sotto-riga, durata) e il piede: si rifanno a ogni tasto SENZA ricostruire i campi (il cursore resta dov'è) */
function spzOrdina(v){ return v; }
function spzSotto(v, ora){
  var p=[], mc=spzMic(v);
  var chi=v.canta || (v.parla ? v.parla : "");
  if(chi) p.push(chi.length>46 ? chi.slice(0,45)+"…" : chi);
  if(mc.n>0) p.push("🎙"+mc.n+(mc.manuale?" a mano":""));
  if(ora && ora.ora) p.push((ora.stimata?"~":"")+ora.ora.replace(" (TBC)","?"));
  if(v.stato==="da_chiarire") p.push("da chiarire");
  if(v.eseguito===false) p.push("non eseguito");
  return p;
}
function spzTesti(){
  var S=SPZ; if(!S) return;
  var host=document.getElementById("scRows"); if(!host) return;
  var ore=spzOreStimate(S.voci), nn=spzNumeri(S.voci);
  S.voci.forEach(function(v,i){
    var row=host.querySelector('.spz-row[data-id="'+v.id+'"]'); if(!row) return;
    var t=row.querySelector(".spz-t"), s=row.querySelector(".spz-s"), d=row.querySelector(".spz-d"), n=row.querySelector(".spz-n");
    var num=nn[i];
    if(t){
      var tit=(v.titolo||"").trim(), fascia=!spzNumerato(v.tipo), uguale=fascia && (!tit || tit.toLowerCase()===spzEtich(v.tipo).toLowerCase());
      t.textContent = uguale ? spzEtich(v.tipo) : (tit || "(senza titolo)"); t.classList.toggle("spz-vuoto", !tit && !fascia);
      var kk=row.querySelector(".spz-k"); if(kk) kk.hidden=uguale;   /* titolo uguale al nome del tipo (o vuoto): solo l'etichetta, una volta */
    }
    if(n) n.textContent = num ? String(num) : "";
    if(d){ var sec=scalettaSecondi(v.durata); d.textContent = sec ? scalettaFmt(sec) : ""; }
    if(s){ s.textContent=""; var parti=spzSotto(v, ore[i]); s.hidden=!parti.length;
      parti.forEach(function(x,k){ if(k) s.appendChild(document.createTextNode(" · ")); var e=document.createElement(/^~/.test(x)?"i":"span"); if(x==="da chiarire") e.className="spz-dc"; e.textContent=x; s.appendChild(e); }); }
  });
  var tot=document.getElementById("scTot");
  if(tot){
    var T=spzTotale(S.voci.filter(function(v){ return !spzVuota(v); }));
    if(!T.momenti){ tot.textContent=""; tot.hidden=true; }
    else {
      tot.hidden=false; tot.textContent="";
      tot.appendChild(document.createTextNode("Totale ")); var b=document.createElement("b"); b.textContent=T.sec ? T.totTxt : "—"; tot.appendChild(b);
      tot.appendChild(document.createTextNode(" · "+(T.brani+T.bis)+((T.brani+T.bis)===1?" brano":" brani")+" · "+T.momenti+((T.momenti===1)?" momento":" momenti")+(T.maxMic ? " · fino a "+T.maxMic+(T.maxMic===1?" microfono":" microfoni") : "")));
      var det=[]; if(T.senzaDurata) det.push(T.senzaDurata===1?"1 brano senza durata: non è nel totale":T.senzaDurata+" brani senza durata: non sono nel totale"); if(T.daChiarire) det.push(T.daChiarire+" da chiarire");
      if(det.length){ var sm=document.createElement("small"); sm.textContent=det.join(" · "); tot.appendChild(sm); }
    }
  }
  var vu=document.getElementById("scVuota"); if(vu) vu.hidden=true;
  var bp=document.getElementById("bScalettaPdf");
  if(bp){ var Tp=spzTotale(spzVociUsabili()), vuota=!(Tp.brani+Tp.bis); bp.disabled=vuota; bp.title=vuota ? "Aggiungi almeno un brano" : "Scarica o condividi la scaletta per il fonico in PDF"; }
  var vz=document.getElementById("spzVuota"); if(vz) vz.hidden=S.voci.length>0 || S.carico;
}
function spzTotali(){ spzTesti(); spzMsgRender(); }
function spzCampoEl(row, etichetta, campo, valore, opz){
  opz=opz||{};
  var lab=document.createElement("label"); lab.className="spz-f"+(opz.cls?" "+opz.cls:"");
  var sp=document.createElement("span"); sp.textContent=etichetta; lab.appendChild(sp);
  var el;
  if(opz.select){
    el=document.createElement("select");
    opz.select.forEach(function(o){ var op=document.createElement("option"); op.value=o[0]; op.textContent=o[1]; if(o[0]===valore) op.selected=true; el.appendChild(op); });
  } else {
    el=document.createElement("input"); el.type="text"; el.value=valore||""; el.maxLength=opz.max||160; el.autocomplete="off"; el.spellcheck=false;
    if(opz.ph) el.placeholder=opz.ph; if(opz.im) el.inputMode=opz.im;
  }
  el.setAttribute("data-f", campo);
  if(opz.ro){ if(el.tagName==="SELECT") el.disabled=true; else el.readOnly=true; }
  lab.appendChild(el); return lab;
}
function spzRiga(v, i, num, ora, ro){
  var S=SPZ, aperta=(S.aperta===v.id), num_=spzNumerato(v.tipo);
  var row=document.createElement("div"); row.className="spz-row"+(num_?"":" spz-fascia")+(aperta?" spz-apri":"")+(v.stato==="da_chiarire"?" spz-dubbio":""); row.setAttribute("data-id", v.id); row.setAttribute("data-tipo", v.tipo);
  var r1=document.createElement("div"); r1.className="spz-r1";
  var grip=document.createElement("button"); grip.type="button"; grip.className="spz-grip"; grip.setAttribute("data-spz","grip"); grip.setAttribute("aria-label","Trascina per spostare"); grip.title="Trascina per spostare";
  grip.innerHTML='<svg viewBox="0 0 8 14" width="8" height="14" aria-hidden="true" fill="currentColor"><circle cx="1.5" cy="2" r="1.5"/><circle cx="6.5" cy="2" r="1.5"/><circle cx="1.5" cy="7" r="1.5"/><circle cx="6.5" cy="7" r="1.5"/><circle cx="1.5" cy="12" r="1.5"/><circle cx="6.5" cy="12" r="1.5"/></svg>';
  if(ro) grip.disabled=true;
  var main=document.createElement("button"); main.type="button"; main.className="spz-main"; main.setAttribute("data-spz","apri"); main.setAttribute("aria-expanded", aperta?"true":"false");
  main.setAttribute("aria-label", spzEtich(v.tipo)+(num?" "+num:"")+": "+(v.titolo||"senza titolo")+(aperta?" (si chiude)":" (si apre)"));
  var n=document.createElement("span"); n.className="spz-n"; n.setAttribute("aria-hidden","true"); n.textContent=num?String(num):"";
  var tx=document.createElement("span"); tx.className="spz-tx";
  var l1=document.createElement("span"); l1.className="spz-l1";
  if(!num_){ var k=document.createElement("small"); k.className="spz-k"; k.textContent=spzEtich(v.tipo); l1.appendChild(k); }
  var t=document.createElement("span"); t.className="spz-t"; l1.appendChild(t);
  var d=document.createElement("span"); d.className="spz-d"; l1.appendChild(d);
  var s=document.createElement("span"); s.className="spz-s";
  tx.appendChild(l1); tx.appendChild(s); main.appendChild(n); main.appendChild(tx);
  r1.appendChild(grip); r1.appendChild(main); row.appendChild(r1);
  if(aperta){
    var ed=document.createElement("div"); ed.className="spz-ed";
    var tipi=spzTipi().map(function(x){ return [x.k, x.e]; });
    ed.appendChild(spzCampoEl(row,"Tipo","tipo",v.tipo,{select:tipi,ro:ro}));
    ed.appendChild(spzCampoEl(row,"Titolo","titolo",v.titolo,{max:100,ro:ro,ph:num_?"Titolo del brano":"Titolo facoltativo"}));
    var g1=document.createElement("div"); g1.className="spz-2";
    g1.appendChild(spzCampoEl(row,"Ora","ora",v.ora,{max:14,ro:ro,ph:"21:10",im:"numeric"}));
    g1.appendChild(spzCampoEl(row,"Durata","durata",v.durata,{max:8,ro:ro,ph:"m:ss",im:"decimal"}));
    ed.appendChild(g1);
    ed.appendChild(spzCampoEl(row,"Chi canta","canta",v.canta,{max:160,ro:ro,ph:"nomi e cognomi"}));
    ed.appendChild(spzCampoEl(row,"Chi parla","parla",v.parla,{max:160,ro:ro,ph:"presentatrice, ospite…"}));
    var g2=document.createElement("div"); g2.className="spz-2";
    g2.appendChild(spzCampoEl(row,"In scena","in_scena",v.in_scena||"",{select:spzInScena(),ro:ro}));
    g2.appendChild(spzCampoEl(row,"Dove","dove",v.dove,{max:40,ro:ro,ph:"in sala…"}));
    ed.appendChild(g2);
    var mc=spzMic(v), mrow=document.createElement("div"); mrow.className="spz-mic";
    var ml=document.createElement("span"); ml.className="spz-ml"; ml.textContent="Microfoni aperti"; mrow.appendChild(ml);
    var calc=(+v.microfoni>0 ? (+v.microfoni|0) : 0);
    var ctr=document.createElement("span"); ctr.className="spz-ctr";
    function mb(az, testo, lab){ var b=document.createElement("button"); b.type="button"; b.className="spz-mb"; b.setAttribute("data-spz",az); b.textContent=testo; b.setAttribute("aria-label",lab); if(ro) b.disabled=true; return b; }
    ctr.appendChild(mb("mic-","−","Un microfono in meno")); var nv=document.createElement("b"); nv.className="spz-mn"; nv.textContent=String(mc.n); ctr.appendChild(nv); ctr.appendChild(mb("mic+","+","Un microfono in più"));
    mrow.appendChild(ctr);
    var mi=document.createElement("span"); mi.className="spz-mi"; mi.textContent=mc.manuale ? "a mano · calcolati "+calc : "calcolati dal server: "+calc; mrow.appendChild(mi);
    if(mc.manuale && !ro){ var m0=document.createElement("button"); m0.type="button"; m0.className="spz-lnk"; m0.setAttribute("data-spz","mic0"); m0.textContent="usa il calcolo"; mrow.appendChild(m0); }
    ed.appendChild(mrow);
    ed.appendChild(spzCampoEl(row,"Note per il fonico","note_fonico",v.note_fonico,{max:160,ro:ro}));
    ed.appendChild(spzCampoEl(row,"Note interne (non nei PDF)","note",v.note,{max:160,ro:ro}));
    ed.appendChild(spzCampoEl(row,"Fonte","fonte",v.fonte,{max:80,ro:ro,ph:"chi l'ha detto, quando"}));
    var ck=document.createElement("div"); ck.className="spz-ck";
    function chk(az, testo, on){ var l=document.createElement("label"); var c=document.createElement("input"); c.type="checkbox"; c.checked=on; c.setAttribute("data-f", az); if(ro) c.disabled=true; l.appendChild(c); l.appendChild(document.createTextNode(" "+testo)); return l; }
    ck.appendChild(chk("stato","Da chiarire", v.stato==="da_chiarire")); ck.appendChild(chk("eseguito","Non eseguito", v.eseguito===false));
    ed.appendChild(ck);
    if(!ro){
      var az=document.createElement("div"); az.className="spz-az";
      function ab(a, testo, lab, cls, dis){ var b=document.createElement("button"); b.type="button"; b.className="spz-ab"+(cls?" "+cls:""); b.setAttribute("data-spz",a); b.textContent=testo; b.setAttribute("aria-label",lab); if(dis) b.disabled=true; return b; }
      az.appendChild(ab("su","↑","Sposta su","",i===0)); az.appendChild(ab("giu","↓","Sposta giù","",i===S.voci.length-1));
      var conf=(S.conferma===v.id); var tg=ab("via", conf?"Conferma: togli":"Togli","Togli il momento", "spz-via"+(conf?" spz-conf":"")); az.appendChild(tg);
      ed.appendChild(az);
    }
    row.appendChild(ed);
  }
  return row;
}
function spzRender(forza){
  var S=SPZ; if(!S) return;
  var host=document.getElementById("scRows"); if(!host) return;
  if(premutaAspetta(host, "scaletta", function(){ spzRender(true); })) return;   /* mai sotto il dito: si perderebbero il clic o il trascinamento */
  var ro=spzSolaLettura();
  var firma=JSON.stringify([S.voci.map(function(v){ return [v.id,v.tipo]; }), S.aperta, ro, S.conferma, S.carico]);
  if(!forza && firma===S.firma){ spzTotali(); return; }
  S.firma=firma;
  document.body.classList.toggle("sc-ro", ro);
  var af=document.activeElement, memo=null;
  if(af && host.contains(af)){ var rr=af.closest(".spz-row"); memo={id:rr?rr.getAttribute("data-id"):"", f:af.getAttribute("data-f")||"", z:af.getAttribute("data-spz")||"", a:af.selectionStart, b:af.selectionEnd}; }
  host.innerHTML="";
  var ore=spzOreStimate(S.voci), nn=spzNumeri(S.voci);
  S.voci.forEach(function(v,i){ host.appendChild(spzRiga(v, i, nn[i], ore[i], ro)); });
  if(!S.voci.length && !document.getElementById("spzVuota")){
    var p=document.createElement("p"); p.className="sc-vuota"; p.id="spzVuota"; p.textContent="Nessun momento ancora. Aggiungi il primo qui sotto: un brano, un saluto, l'apertura delle porte."; host.parentNode.insertBefore(p, host.nextSibling);
  }
  spzAddRender(); spzTesti(); spzMsgRender();
  if(memo){
    var r2=memo.id ? host.querySelector('.spz-row[data-id="'+memo.id+'"]') : null, el=null;
    if(r2) el=memo.f ? r2.querySelector('[data-f="'+memo.f+'"]') : (memo.z ? r2.querySelector('[data-spz="'+memo.z+'"]') : null);
    if(el && el.focus){ try{ el.focus({preventScroll:true}); if(memo.a!=null && el.setSelectionRange && el.type==="text") el.setSelectionRange(memo.a, memo.b); }catch(_e){} }
  }
}
/* ---------- gli eventi ---------- */
(function(){
  var host=document.getElementById("scRows"); if(!host) return;
  host.addEventListener("input", function(e){
    var t=e.target; if(!spzAttivo() || !t || !t.getAttribute) return;
    var f=t.getAttribute("data-f"); if(!f || t.type==="checkbox" || t.tagName==="SELECT") return;
    var row=t.closest(".spz-row"); if(!row) return;
    spzCampo(row.getAttribute("data-id"), f, t.value);
    if(f==="durata"){ var v=spzTrova(row.getAttribute("data-id")); if(v && (v.durata||"")!==t.value) t.value=v.durata||""; }   /* lettere nella durata: non entrano */
  });
  host.addEventListener("change", function(e){
    var t=e.target; if(!spzAttivo() || !t || !t.getAttribute) return;
    var f=t.getAttribute("data-f"); if(!f) return;
    var row=t.closest(".spz-row"); if(!row) return; var id=row.getAttribute("data-id"), v=spzTrova(id); if(!v) return;
    if(f==="tipo"){ v.tipo=t.value; spzProgramma(); S_render(); return; }
    if(f==="in_scena"){ if(t.value) v.in_scena=t.value; else delete v.in_scena; spzProgramma(); return; }
    if(f==="stato"){ if(t.checked) v.stato="da_chiarire"; else delete v.stato; spzProgramma(); S_render(); return; }
    if(f==="eseguito"){ if(t.checked) v.eseguito=false; else delete v.eseguito; spzProgramma(); spzTesti(); return; }
    if(f==="ora"){   /* «21.10» → «21:10»; un'ora che non è un'ora si segna e non parte */
      var h=spzOra(t.value);
      if(t.value.trim()==="" ){ delete v.ora; t.classList.remove("spz-err"); }
      else if(h===null){ t.classList.add("spz-err"); t.setAttribute("aria-invalid","true"); t.title="Scrivi l'ora così: 21:10"; }
      else { v.ora=h; t.value=h; t.classList.remove("spz-err"); t.removeAttribute("aria-invalid"); t.title=""; }
      spzProgramma(); spzTesti(); return;
    }
    if(f==="durata"){
      var sec=scalettaSecondi(v.durata); if(sec){ var fm=scalettaFmt(sec); if(fm!==v.durata){ v.durata=fm; t.value=fm; spzProgramma(); spzTesti(); } }
    }
  });
  function S_render(){ spzRender(true); }
  host.addEventListener("click", function(e){
    var b=e.target.closest && e.target.closest("[data-spz]"); if(!b || !spzAttivo() || b.disabled) return;
    var az=b.getAttribute("data-spz"), row=b.closest(".spz-row"), id=row?row.getAttribute("data-id"):"";
    if(az==="apri") spzApriRiga(id);
    else if(az==="su") spzSposta(id,-1);
    else if(az==="giu") spzSposta(id,1);
    else if(az==="via") spzTogli(id);
    else if(az==="mic+"){ var v=spzTrova(id); spzSetMic(id, spzMic(v).n+1); }
    else if(az==="mic-"){ var w=spzTrova(id); spzSetMic(id, Math.max(0, spzMic(w).n-1)); }
    else if(az==="mic0") spzSetMic(id, null);
  });
  /* trascinamento: si afferra la maniglia, la riga segue il dito, al rilascio l'ordine nuovo parte */
  var drag=null;
  premutaAscolta(host);
  host.addEventListener("pointerdown", function(e){
    var g=e.target.closest && e.target.closest('[data-spz="grip"]'); if(!g || !spzAttivo() || g.disabled || spzSolaLettura()) return;
    var row=g.closest(".spz-row"); if(!row) return;
    e.preventDefault();
    drag={row:row, id:row.getAttribute("data-id"), pid:e.pointerId, g:g, prima:[].slice.call(host.querySelectorAll(".spz-row"))};
    try{ g.setPointerCapture(e.pointerId); }catch(_e){}
    row.classList.add("spz-drag"); document.body.classList.add("spz-trascina");
  });
  host.addEventListener("pointermove", function(e){
    if(!drag || e.pointerId!==drag.pid) return;
    var y=e.clientY, rows=[].slice.call(host.querySelectorAll(".spz-row")), i=rows.indexOf(drag.row);
    var prev=rows[i-1], next=rows[i+1];
    if(prev){ var pr=prev.getBoundingClientRect(); if(y<pr.top+pr.height/2) host.insertBefore(drag.row, prev); }
    if(next){ var nr=next.getBoundingClientRect(); if(y>nr.top+nr.height/2) host.insertBefore(drag.row, next.nextSibling); }
    var sc=host.closest("#props")||host.parentNode, rc=sc.getBoundingClientRect(), pass=0;   /* ai bordi la colonna scorre */
    if(y<rc.top+36) pass=-12; else if(y>rc.bottom-36) pass=12;
    if(pass){ try{ sc.scrollTop+=pass; }catch(_e){} }
  });
  function fineDrag(e){
    if(!drag || (e && e.pointerId!==drag.pid)) return;
    var d=drag; drag=null;
    try{ d.g.releasePointerCapture(d.pid); }catch(_e){}
    d.row.classList.remove("spz-drag"); document.body.classList.remove("spz-trascina");
    var S=SPZ; if(!S) return;
    var righe=[].slice.call(host.querySelectorAll(".spz-row")), mossa=righe.some(function(r,k){ return r!==d.prima[k]; });
    var nuovo=mossa ? spzRiordina(S.voci, righe.map(function(r){ return r.getAttribute("data-id"); })) : S.voci;
    mossa=nuovo.some(function(v,k){ return v!==S.voci[k]; });
    if(mossa) S.voci=nuovo;
    premutaFine();   /* il dito è su: da qui si ridisegna */
    spzRender(true); if(mossa) spzProgramma(300);
  }
  host.addEventListener("pointerup", fineDrag);
  host.addEventListener("pointercancel", fineDrag);
  var box=document.getElementById("spzAdd");
  if(box) box.addEventListener("click", function(e){
    var b=e.target.closest && e.target.closest("button"); if(!b || !spzAttivo()) return;
    var a=b.getAttribute("data-spz-add");
    if(a){ var altri=document.getElementById("spzAltri"); if(altri) altri.hidden=true; var al=document.getElementById("spzAltro"); if(al) al.setAttribute("aria-expanded","false"); spzAggiungi(a); return; }
    if(b.getAttribute("data-spz")==="altro"){ var el=document.getElementById("spzAltri"); if(el){ el.hidden=!el.hidden; b.setAttribute("aria-expanded", el.hidden?"false":"true"); } }
  });
  var msg=document.getElementById("spzMsg");
  if(msg) msg.addEventListener("click", function(e){
    var f=e.target.closest && e.target.closest('[data-spz="rimetti"],[data-spz="scarta"]');
    if(f){ if(f.getAttribute("data-spz")==="rimetti") spzRimetti(); else spzScarta(); return; }
    var b=e.target.closest && e.target.closest('[data-spz="riprova"]'); if(!b || !SPZ) return;
    SPZ.msg=null; if(b.getAttribute("data-r")==="leggi"){ spzApri(); } else spzFlush();
  });
  document.addEventListener("visibilitychange", function(){ if(document.hidden) spzSubito(); });
  window.addEventListener("pagehide", spzSubito);
  window.addEventListener("online", function(){
    if(spzAttivo() && SPZ.dirty && SPZ.offline && scalettaEdit) spzApri();   /* bozza mostrata in sola lettura: ora si rilegge e parte */
    else if(spzAttivo() && SPZ.dirty && !spzSolaLettura()) spzFlush();
    Object.keys(SPZ_SOSPESE).forEach(function(k){ if(SPZ_SOSPESE[k].dirty) spzFlush(SPZ_SOSPESE[k]); });
  });
})();
/* ---------- il PDF: UN solo disegnatore, quello del foglio per il fonico (S4) ---------- */
function spzPdfCostruisci(){
  return loadJsPDF().then(function(){
    var md=spzMd(spzVociUsabili()); if(!md) throw new Error("scaletta vuota");
    var ctx={J:window.jspdf.jsPDF, ora:new Date(), conTelefoni:true, ev:{titolo:titoloSenzaVersione(state.titolo), luogo:state.luogo, evDate:state.evDate, evTime:state.evTime}};
    var r=schCostruisci("scaletta_fonico", {scaletta:md}, ctx);
    return {doc:r.doc, nome:r.nome};
  });
}
/* dentro l'Esporta (pagina in più del documento): la copia derivata del documento → stesso foglio */
function spzPdfInDoc(doc, opz){
  var md=spzMd(spzDaDoc(scalettaNorm(state.scaletta)).filter(function(v){ return !spzVuota(v); }));
  if(!md) return false;
  try{
    var ev={titolo:(opz && opz.senzaVersione) ? titoloSenzaVersione(state.titolo) : state.titolo, luogo:state.luogo, evDate:state.evDate, evTime:state.evTime};
    var sc={scaletta:md}, info=schInfo(sc, ev);
    doc.addPage("a4","portrait");
    schScalettaFonico(doc, sc, {}, info);
    return true;
  }catch(_e){ return false; }
}
