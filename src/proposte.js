/* PROPOSTE DEI COLLABORATORI (01/01/2027). Chi collabora propone un'ora o un pasto, il proprietario decide. Dietro `condivisi_proposte`: da spento `cnd_miei` non porta
   «proposte» e nessuno ha il ruolo «propone», quindi qui non si disegna e non si chiede niente.
   Che cosa si può proporre, che cosa vale e che cosa è cambiato nel frattempo lo decide SOLO il server (funzione `proposte`): qui si mostra e si manda.
   CND.V.prp = chi collabora; PRP = il proprietario, per il progetto aperto. Tutto in memoria. */
var PRP=null, PRP_GIORNI=7;
function prpPorta(corpo, cb){ var C=window.__cloud; if(!C || !C.condivisi || !C.condivisi.proposte){ cb(0,null); return; } C.condivisi.proposte(corpo, cb); }
function prpChiave(t){ return String(t||"").toLowerCase().replace(/[\s!-\/:-@\[-`{-~«»“”‘’…–—·•]+/g," ").trim(); }
function prpOraPiu(ora, min){ var a=/^(\d\d):(\d\d)$/.exec(String(ora||"")); if(!a) return ""; var t=((+a[1]*60+ +a[2]+min)%1440+1440)%1440; return ("0"+Math.floor(t/60)).slice(-2)+":"+("0"+t%60).slice(-2); }
/* l'ora scritta a mano: «17:15», «17.15», «1715», «9:15»; «17» vale 17:00 solo quando si è finito di scrivere. Un campo di testo e non `type=time`, che in un browser inglese mostra «05:15 PM» */
function prpOraDa(t, finita){ var a=/^\s*(\d{1,2})(?:\s*[:.,]?\s*(\d\d))?\s*$/.exec(String(t||"")); return !a || a[2]===undefined && !finita || +a[1]>23 || +(a[2]||0)>59 ? "" : ("0"+a[1]).slice(-2)+":"+(a[2]||"00"); }
/* «le 17:15», «42 persone», «Bar Ponte»: solo i campi toccati */
function prpCosa(v){
  v=v||{}; var a=[]; if(v.ora) a.push(uiT("prp.leOre",{ora:v.ora})); if(v.persone) a.push(uiT("prp.persone",{n:v.persone})); if(v.fornitore) a.push("«"+v.fornitore+"»");
  return a.join(", ");
}
function prpQuando(iso){
  var d=new Date(iso||""); if(isNaN(d)) return ""; var oggi=new Date(); oggi.setHours(0,0,0,0); var g=new Date(d); g.setHours(0,0,0,0); var n=Math.round((oggi-g)/864e5), ora=cndOra(d.getTime());
  return n===0 ? uiT("prp.oggi",{ora:ora}) : n===1 ? uiT("prp.ieri",{ora:ora}) : ("0"+d.getDate()).slice(-2)+"/"+("0"+(d.getMonth()+1)).slice(-2)+", "+ora;
}

/* ══ CHI COLLABORA ══ */
function prpSua(){ var V=CND.V, S=V && V.prp; return S && S.si && V.dati && V.dati.livello==="propone" ? S : null; }
/* le sue proposte e le righe che può toccare. Un «no» (interruttore spento, ruolo tolto) vale finché la pagina resta aperta o il ruolo cambia */
function prpMie(V){
  if(!V || V.prova || !V.dati || V.dati.livello!=="propone"){ if(V) V.prp=null; return; }
  var S=V.prp||(V.prp={si:false, no:false, righe:[], mie:[], modo:false, boz:{}, messaggio:"", busy:false, msg:"", n:0, giri:0}); if(S.no) return;
  var n=++S.n; S.giri=0;
  prpPorta({azione:"mie", concerto:V.p, righe:true}, function(st, d){
    if(CND.V!==V || V.prp!==S || S.n!==n || !V.dati || S.busy) return;   /* mentre si manda le bozze non cambiano riga: dopo si rilegge comunque */
    if(st===403){ S.no=true; S.si=S.modo=false; cndVistaDisegna(); return; }
    if(st!==200 || !d || d.ok!==true) return;
    var firma=JSON.stringify([d.righe,d.proposte,d.subito===true]); S.si=true; S.subito=d.subito===true; if(firma===S.firma) return;
    S.firma=firma; S.righe=d.righe||[]; S.mie=d.proposte||[]; prpRiallinea(S); cndVistaDisegna();
  });
}
/* dopo «niente di nuovo»: gli esiti non cambiano il segno del concerto, quindi ogni tanto si chiedono */
function prpGiro(V){ var S=V.prp; if(!S || S.no || S.busy) return; if(!S.si){ prpMie(V); return; }   /* la prima lettura non era riuscita: si riprova */
  if(++S.giri>=4 && S.mie.some(function(p){ return p.stato==="in_attesa"; })) prpMie(V); }
function prpNomeRiga(x){ return String((x.prima&&(x.prima.titolo||x.prima.nome))||""); }
/* la riga del server che corrisponde a quella a schermo. Se le due letture non sono della stessa versione i posti non tornano: niente «Cambia», mai sulla riga sbagliata */
function prpRiga(S, sez, i, r){
  if(r.nascosta) return null;
  var x=S.righe.filter(function(z){ return z.sez===sez && z.i===i; })[0]; if(!x) return null;
  var a=prpChiave(prpNomeRiga(x)), b=prpChiave(sez==="orari" ? r.cosa : r.etichetta||r.testo); if(!a || !b || b.indexOf(a)<0 && a.indexOf(b)<0) return null;
  return sez==="orari" && (x.prima.ora ? x.prima.ora!==r.ora : /^\d\d:\d\d$/.test(r.ora||"")) ? null : x;
}
/* le sue proposte su quella riga: tutte quelle in attesa, o l'ultima decisa negli ultimi giorni. Due righe con lo stesso nome si distinguono dall'ora */
function prpStati(S, x){
  var nome=prpNomeRiga(x), ora=(x.prima&&x.prima.ora)||"", sole=prpOmonime(S, x).length<2, da=Date.now()-PRP_GIORNI*864e5;
  var sue=S.mie.filter(function(p){
    if(p.nome!==nome || !p.voluto || p.stato==="ritirata" || x.sez==="orari" && !(p.campi||[]).every(function(c){ return c==="ora"; })) return false;
    if(p.stato!=="in_attesa" && !(new Date(p.decisa_il||p.creata_il).getTime()>da)) return false;
    return sole || ora===((p.stato==="accettata"||p.stato==="entrata") && p.voluto.ora || p.stato==="altra_ora" && p.altra_ora || (p.prima||{}).ora || "");
  }), att=sue.filter(function(p){ return p.stato==="in_attesa"; });
  return att.length ? att : sue.slice(0,1);
}
function prpStatoFrase(p, chi){
  var cosa=prpCosa(p.voluto);
  return p.stato==="in_attesa" ? uiT("prp.haiProposto",{cosa:cosa,chi:chi}) : p.stato==="accettata" ? uiT("prp.haAccettato",{chi:chi}) : p.stato==="rifiutata" ? uiT("prp.nonHaAccettato",{chi:chi,cosa:cosa}) :
    p.stato==="altra_ora" ? uiT("prp.haMesso",{chi:chi,ora:p.altra_ora||""}) : p.stato==="entrata" ? uiT("prp.entrataSubito",{cosa:cosa}) : p.stato==="annullata" ? uiT("prp.haAnnullato",{chi:chi}) : uiT("prp.nonVale");
}
/* le bozze: per ogni riga aperta i valori di partenza e quelli nuovi. Conta solo ciò che è diverso */
function prpCambi(b){ var v={}; ["ora","persone","fornitore"].forEach(function(k){ if(b.v[k]!==undefined && b.v[k]!=="" && String(b.v[k])!==String(b.prima[k]===undefined?"":b.prima[k])) v[k]=b.v[k]; }); return v; }
function prpPronte(S){ return Object.keys(S.boz).filter(function(k){ return Object.keys(prpCambi(S.boz[k])).length; }); }
/* la riga di una bozza fra quelle di adesso. I codici dipendono da titolo e posizione: un'omonima messa sopra prende quello di prima. Come `ritrova` sul server si va per
   contenuto: identica = è lei; era l'unica con quel nome e lo è ancora = è lei, ritoccata; altrimenti non si indovina */
function prpOmonime(S, x){ var n=prpNomeRiga(x); return S.righe.filter(function(z){ return z.sez===x.sez && prpNomeRiga(z)===n; }); }
function prpStessa(S, k, b){
  var tutte=prpOmonime(S, b), prima=JSON.stringify(b.prima), uguali=tutte.filter(function(z){ return JSON.stringify(z.prima)===prima; });
  return uguali.length===1 ? uguali[0] : uguali.length ? (tutte.length===b.omonime && uguali.filter(function(z){ return z.riga===k; })[0] || null) : tutte.length===1 && b.omonime===1 ? tutte[0] : null;
}
/* il concerto è cambiato mentre si scriveva: la bozza resta sulla sua riga, coi valori di adesso; se la riga non c'è più (o non si sa quale sia) si toglie e si dice */
function prpRiallinea(S){
  var nuove={};
  Object.keys(S.boz).forEach(function(k){
    var b=S.boz[k], x=prpStessa(S, k, b); if(!x || nuove[x.riga]){ S.msg=uiT("prp.rigaSparita"); return; }
    if(JSON.stringify(x.prima)!==JSON.stringify(b.prima)) prpBozzaNuova(b, x.prima); b.omonime=prpOmonime(S, x).length; nuove[x.riga]=b;
  });
  S.boz=nuove;
}
function prpBozzaNuova(b, prima){ var era=prpCambi(b); b.prima=prima; b.v={ora:prima.ora||"", persone:prima.persone||"", fornitore:prima.fornitore||""}; Object.keys(era).forEach(function(k){ b.v[k]=era[k]; }); b.nota=prpCosa(prima) ? uiT("prp.adesso",{cosa:prpCosa(prima)}) : uiT("prp.riguarda"); }
function prpOraHtml(b, ora){ var n=b && prpCambi(b).ora; return n ? '<span class="prp-n">'+esc(n)+'</span>'+(ora?'<small class="prp-v">'+esc(ora)+'</small>':"") : ""; }
/* ciò che si aggiunge a una riga degli orari o dei pasti; null = la riga resta com'è sempre stata */
function prpDi(sez, i, r){
  var S=prpSua(); if(!S || sez!=="orari" && sez!=="pasti") return null; var x=prpRiga(S, sez, i, r); if(!x) return null;
  var chi=cndChiNome(CND.V.dati), b=S.modo && S.boz[x.riga], id=esc(x.riga), h="", lato="", fermo=S.busy?" disabled":"";
  if(!S.modo) prpStati(S, x).forEach(function(p){ h+='<span class="prp-st'+(p.stato==="in_attesa"?" b":"")+'">'+esc(prpStatoFrase(p, chi))+'</span>'; if(p.stato==="in_attesa") lato+='<button type="button" class="cnd-lnk" data-cnd="prpRitira" data-id="'+esc(p.id)+'"'+(S.busy?" disabled":"")+'>'+esc(uiT("prp.ritira"))+'</button>'; });
  else if(!b) lato='<button type="button" class="cnd-lnk" data-cnd="prpCambia" data-id="'+id+'" aria-label="'+esc(uiT("prp.cambiaCosa",{cosa:prpNomeRiga(x)}))+'">'+esc(uiT("prp.cambia"))+'</button>';
  else {
    var nome=esc(prpNomeRiga(x));
    h='<span class="prp-c"><button type="button" data-cnd="prpMeno" data-id="'+id+'"'+fermo+' aria-label="'+esc(uiT("prp.meno15"))+'">−15</button><input type="text" inputmode="numeric" maxlength="5" autocomplete="off" class="ora" id="prpO-'+id+'"'+fermo+' data-prp="ora" data-id="'+id+'" aria-label="'+esc(uiT("prp.oraDi",{cosa:prpNomeRiga(x)}))+'" value="'+esc(b.v.ora)+'"><button type="button" data-cnd="prpPiu" data-id="'+id+'"'+fermo+' aria-label="'+esc(uiT("prp.piu15"))+'">+15</button></span>'+
      (sez==="pasti" ? '<span class="prp-c"><label><span>'+esc(uiT("prp.quanti"))+'</span><input type="text" inputmode="numeric" maxlength="3" class="corto" id="prpP-'+id+'"'+fermo+' data-prp="persone" data-id="'+id+'" value="'+esc(b.v.persone)+'"></label><label class="largo"><span>'+esc(uiT("prp.seNeOccupa"))+'</span><input type="text" maxlength="100" autocomplete="off" id="prpF-'+id+'"'+fermo+' data-prp="fornitore" data-id="'+id+'" value="'+esc(b.v.fornitore)+'"></label></span>' : "")+
      (b.nota?'<span class="prp-st am">'+esc(b.nota)+'</span>':"");
  }
  return {sotto:h, lato:lato?'<span class="prp-l">'+lato+'</span>':"", cl:b?"prp-su":"", ora:b?prpOraHtml(b, r.ora):""};
}
/* in fondo all'elenco, mentre si propone */
function prpFondo(p){
  var S=prpSua(); if(!S || !S.modo || p!=="orari" && p!=="pasti") return ""; var chi=cndChiNome(CND.V.dati);
  return '<div class="prp-m"><label for="prpMsg">'+esc(uiT("prp.messaggioPer",{chi:chi}))+'</label><input class="cnd-f" type="text" id="prpMsg"'+(S.busy?" disabled":"")+' maxlength="300" autocomplete="off" value="'+esc(S.messaggio)+'"></div><p class="cnd-no">'+esc(S.subito?uiT("prp.entraENota",{chi:chi}):uiT("prp.nienteCambia",{chi:chi}))+'</p>';
}
/* in attesa su una riga che non c'è più, o non è più quella: `sez` lo dice il server. Non sparisce, si dice e si può ritirare */
function prpOrfane(p){
  var S=prpSua(); if(!S || S.modo || p!=="orari" && p!=="pasti") return ""; var chi=cndChiNome(CND.V.dati), viste={};
  S.righe.forEach(function(x){ prpStati(S, x).forEach(function(z){ viste[z.id]=1; }); });
  return S.mie.filter(function(z){ return z.stato==="in_attesa" && z.nome && z.voluto && !viste[z.id] && z.sez===p; }).map(function(z){
    return '<div class="cnd-r prp-orf"><div><b>'+esc(z.nome)+'</b><span class="prp-st">'+esc(uiT("prp.nonCePiu"))+'</span><span class="prp-st b">'+esc(prpStatoFrase(z, chi))+'</span></div><span class="prp-l"><button type="button" class="cnd-lnk" data-cnd="prpRitira" data-id="'+esc(z.id)+'"'+(S.busy?" disabled":"")+'>'+esc(uiT("prp.ritira"))+'</button></span></div>'; }).join("");
}
function prpPuo(p){ var S=prpSua(); return !!(S && (p==="orari"||p==="pasti") && S.righe.some(function(x){ return x.sez===p; })); }
function prpQuanteMie(n){ return n===1?uiT("prp.unaModifica"):n?uiT("prp.nModifiche",{n:n}):uiT("prp.nessunaModifica"); }
function prpPieHtml(){   /* il piè mentre si propone */
  var S=prpSua(), n=prpPronte(S).length;
  return '<small role="status">'+esc(S.msg||prpQuanteMie(n))+'</small><button type="button" class="cnd-bt n" data-cnd="prpAnnulla"'+(S.busy?" disabled":"")+'>'+esc(uiT("cnd.annulla"))+'</button><button type="button" class="cnd-bt p" data-cnd="prpManda"'+(S.busy||!n?" disabled":"")+'>'+esc(S.subito?uiT("cnd.salva"):uiT("prp.manda"))+'</button>';
}
/* un tocco o una lettera: si aggiornano solo l'ora a sinistra e il piè, così il campo in cui si scrive resta dov'è */
function prpRitocca(id){
  var S=prpSua(), b=S && S.boz[id], e=document.getElementById("cndVista"), i=document.getElementById("prpO-"+id); if(!b || !e) return;
  var o=i && i.closest(".cnd-r") && i.closest(".cnd-r").querySelector(".cnd-o"); if(o) o.innerHTML=prpOraHtml(b, b.prima.ora)||(b.prima.ora?esc(b.prima.ora):'<i>'+esc(uiT("cnd.oraManca"))+'</i>');
  /* i due tasti restano gli stessi: uscendo dal campo dell'ora con un tocco su «Manda», un tasto rifatto in quel momento perderebbe il tocco */
  S.msg=""; var n=prpPronte(S).length, f=e.querySelector(".cnd-ft small"), m=e.querySelector('.cnd-ft [data-cnd="prpManda"]'); if(f) f.textContent=prpQuanteMie(n); if(m) m.disabled=S.busy||!n;
}
function prpScrive(e){
  var i=e.target, k=i && i.getAttribute && i.getAttribute("data-prp"), S=prpSua(); if(i && i.id==="prpAltra"){ if(PRP && PRP.ora) PRP.ora.v=i.value; return; }
  if(!S || !S.modo || S.busy) return; if(i.id==="prpMsg"){ S.messaggio=i.value; return; }
  var b=k && S.boz[i.getAttribute("data-id")]; if(!b) return;
  if(k==="persone"){ var n=i.value.replace(/\D/g,"").replace(/^0+/,""); if(n!==i.value) i.value=n; b.v.persone=n?+n:""; } else if(k==="ora") b.v.ora=prpOraDa(i.value); else b.v[k]=i.value.replace(/[,;|•]/g," ").replace(/\s+/g," ").trim();
  prpRitocca(i.getAttribute("data-id"));
}
/* finito di scrivere: l'ora si vede com'è stata capita; se non si capisce torna quella di prima */
function prpFinita(i){
  if(i.id==="prpAltra"){ var v=prpOraDa(i.value, true); if(v){ i.value=v; if(PRP && PRP.ora) PRP.ora.v=v; } return; }
  var S=prpSua(), b=S && i.getAttribute("data-prp")==="ora" && S.boz[i.getAttribute("data-id")]; if(!b || S.busy) return; b.v.ora=prpOraDa(i.value, true)||b.prima.ora||""; i.value=b.v.ora; prpRitocca(i.getAttribute("data-id"));
}
function prpPasso(id, min){ var S=prpSua(), b=S && S.boz[id], i=document.getElementById("prpO-"+id); if(!b || S.busy) return; b.v.ora=prpOraPiu(b.v.ora, min); if(i) i.value=b.v.ora; prpRitocca(id); }
function prpCambia(id){
  var S=prpSua(), x=S && S.righe.filter(function(z){ return z.riga===id; })[0]; if(!x || S.busy) return;
  S.boz[id]={sez:x.sez, omonime:prpOmonime(S, x).length, prima:x.prima, v:{}}; prpBozzaNuova(S.boz[id], x.prima); S.boz[id].nota=""; S.msg=""; cndVistaDisegna(); var i=document.getElementById("prpO-"+id); if(i) i.focus({preventScroll:true});
}
function prpModo(su){ var S=prpSua(); if(!S || S.busy) return; S.modo=su; S.boz={}; S.msg=""; if(!su) S.messaggio=""; cndVistaDisegna(); }
function prpErroreMio(st, d){ var e=d && d.error; return e==="testo_non_ammesso"?uiT("prp.eTesto"):st===429?uiT("prp.eTroppe"):st===403?uiT("prp.eNonPuoi"):e==="senza_giorno"?uiT("prp.eSenzaGiorno"):uiT("cnd.eRete"); }
function prpManda(){
  var V=CND.V, S=prpSua(); if(!S || S.busy) return; var k=prpPronte(S); if(!k.length) return;
  if(k.length>20){ S.msg=uiT("prp.eTroppeInsieme"); cndVistaDisegna(); return; }
  var voci=k.map(function(id){ var b=S.boz[id], q=prpCambi(b); q.prima=b.prima; if(b.prima.titolo!==undefined){ q.gesto="ora"; q.orario=id; } else { q.gesto="pasto"; q.pasto=id; } return q; });
  S.busy=true; S.msg=uiT("prp.mando"); cndVistaDisegna();
  prpPorta({azione:"manda", concerto:V.p, messaggio:S.messaggio.trim(), voci:voci}, function(st, d){
    if(CND.V!==V || V.prp!==S) return; S.busy=false;
    if(st!==200 || !d || d.ok!==true){ S.msg=prpErroreMio(st, d); cndVistaDisegna(); prpMie(V); return; }
    var n={mandata:0, entrata:0, gia_cosi:0, riga_sparita:0, cambiato:0, troppe:0}, chi=cndChiNome(V.dati);
    (d.voci||[]).forEach(function(v, i){
      n[v.esito]=(n[v.esito]||0)+1; if(v.esito!=="cambiato" && v.esito!=="troppe") delete S.boz[k[i]];
    });
    var resta=n.cambiato+n.troppe>0; S.msg=n.troppe?uiT("prp.eTroppe"):n.cambiato?uiT("prp.riguarda"):"";
    if(!resta){ S.modo=false; S.boz={}; S.messaggio=""; }
    var detto=[n.entrata ? uiT("prp.entrata") : n.mandata ? uiT("prp.mandata",{chi:chi}) : "", n.riga_sparita ? uiT("prp.rigaSparita") : "", resta ? S.msg : ""].filter(Boolean);
    if(window.__toast) window.__toast(detto.join(" ")||uiT("prp.giaCosi"), n.riga_sparita>0 || resta);
    cndVistaDisegna(); prpMie(V); if(n.entrata || n.cambiato || n.riga_sparita) cndVistaLeggi();
  });
}
function prpRitira(id){
  var V=CND.V, S=prpSua(); if(!S || S.busy) return; S.busy=true; cndVistaDisegna();
  prpPorta({azione:"ritira", proposta:id}, function(st, d){
    if(CND.V!==V || V.prp!==S) return; S.busy=false; var ok=st===200 && d && d.ok===true;
    if(window.__toast) window.__toast(ok?uiT("prp.ritirata"):st===403||st===409?uiT("prp.giaDecisa"):prpErroreMio(st, d), !ok);
    cndVistaDisegna(); prpMie(V); if(!ok) cndVistaLeggi();
  });
}
/* ridisegnando tutto, chi sta scrivendo resta nel suo campo */
function prpFuoco(){ var a=document.activeElement, id=a && /^prp/.test(a.id||"") ? a.id : "", s=null; try{ s=id && a.selectionStart; }catch(e){} return function(){ var b=id && document.getElementById(id); if(!b) return; b.focus({preventScroll:true}); try{ if(s!==null) b.setSelectionRange(s,s); }catch(e){} }; }

/* ══ IL PROPRIETARIO ══ */
function prpServe(){ var C=window.__cloud; return !!(CND.proposte && !CND.V && !CND.I && C && C.condivisi && C.condivisi.proposte && C.currentId && C.currentId() && !window.__consultMode); }
/* il progetto aperto è un altro (o si sa adesso che l'interruttore è acceso) */
function prpProgetto(){
  if(!PRP && !CND.proposte) return; var id=prpServe() ? window.__cloud.currentId() : null;
  if(!id){ if(PRP){ PRP=null; prpSegno(); } return; }
  if(PRP && PRP.id===id) return;
  PRP={id:id, lista:null, auto:null, n:0, letto:0, busy:"", msg:"", ora:null, zitto:false, no:false, errore:false}; prpSegno(); prpLeggi();
  if(!prpProgetto.ascolta){ prpProgetto.ascolta=true; document.addEventListener("visibilitychange", function(){ if(!document.hidden && PRP && !PRP.busy && Date.now()-PRP.letto>60000) prpLeggi(); }); }
}
function prpLeggi(poi){
  var Q=PRP; if(!Q || Q.no) return; var n=++Q.n; Q.letto=Date.now();
  prpPorta({azione:"elenco", concerto:Q.id}, function(st, d){
    if(PRP!==Q || Q.n!==n) return; var ok=st===200 && d && d.ok===true;
    if(ok){ Q.lista=d.proposte||[]; Q.auto=d.auto||[]; Q.conf=d.da_confermare||[]; } else if(st===403){ Q.lista=[]; Q.auto=null; Q.conf=[]; Q.no=true; } Q.errore=!ok && !Q.no;
    prpSegno(); if(CND.P) cndPanDisegna(); if(poi) poi(ok);
  });
}
function prpDaDecidere(){ return ((PRP&&PRP.lista)||[]).filter(function(p){ return p.stato==="in_attesa"; }); }
function prpEntrate(){ return ((PRP&&PRP.lista)||[]).filter(function(p){ return p.stato==="entrata"; }); }
function prpQuante(){
  var a=prpDaDecidere().length, b=prpEntrate().length, k=prpDaConfermare().length;
  return [a===1?uiT("prp.unaDaDecidere"):a?uiT("prp.nDaDecidere",{n:a}):"", b===1?uiT("prp.unaEntrata"):b?uiT("prp.nEntrate",{n:b}):"", k===1?uiT("prp.unaDaConfermare"):k?uiT("prp.nDaConfermare",{n:k}):""].filter(Boolean).join(", ");
}
/* quante aspettano: sul pulsante «Condividi», sulla voce del menu del telefono e, dal telefono, una riga in basso */
function prpSegno(){
  var n=prpDaDecidere().length+prpEntrate().length+prpDaConfermare().length, c=document.querySelectorAll ? document.querySelectorAll("#bShareHdr,#mobileMenu [data-act=share],.mrow[data-act=share]") : [];
  Array.prototype.forEach.call(c, function(b){
    var s=b.querySelector(".prp-num"); if(!n){ if(s){ s.remove(); if(b.prpEra!==undefined){ if(b.prpEra===null) b.removeAttribute("aria-label"); else b.setAttribute("aria-label", b.prpEra); b.prpEra=undefined; } } return; }
    if(!s){ s=document.createElement("span"); s.className="prp-num"; s.setAttribute("aria-hidden","true"); b.appendChild(s); b.prpEra=b.getAttribute("aria-label"); }
    s.textContent=n; b.setAttribute("aria-label", uiT("barra.condividi")+", "+prpQuante());
  });
  if(n && !PRP.zitto && !CND.P && window.innerWidth<=880 && !document.getElementById("cndAvviso")) cndEl("prpAvviso","cnd-avv").innerHTML='<p role="status"><b>'+esc(cndMaiusc(prpQuante()))+'</b></p><div class="cnd-due"><button type="button" class="cnd-bt s" data-cnd="prpApri">'+esc(uiT("prp.vedi"))+'</button><button type="button" class="cnd-bt s n" data-cnd="prpZitto">'+esc(uiT("cnd.nonOra"))+'</button></div>';
  else cndVia("prpAvviso");
}
function prpIngresso(){   /* in cima al pannello «Condividi» */
  var q=CND.proposte && PRP && CND.P && CND.P.id===PRP.id && prpDaDecidere().length+prpEntrate().length ? prpQuante() : "";   /* le conferme stanno già nel pannello */
  return q ? '<div class="prp-ing"><b>'+esc(cndMaiusc(q))+'</b><button type="button" class="cnd-bt s p" data-cnd="prpVedi">'+esc(uiT("prp.vedi"))+'</button></div>' : "";
}
/* i ruoli */
function prpRuoloHtml(livello, dove, parti){
  if(!CND.proposte) return "";
  return '<div class="prp-ruolo" role="radiogroup" aria-label="'+esc(uiT("prp.ruolo"))+'">'+[["guarda",uiT("cnd.solaLettura")],["propone",uiT("prp.collaboratore")]].map(function(x){ return '<button type="button" role="radio" data-cnd="prpRuolo" data-dove="'+dove+'" data-v="'+x[0]+'" aria-checked="'+(x[0]===livello)+'">'+esc(x[1])+'</button>'; }).join("")+'</div>'+
    (livello==="propone" && parti.indexOf("orari")<0 && parti.indexOf("pasti")<0 ? '<p class="cnd-no am">'+esc(uiT("prp.serveOrari"))+'</p>' : "");
}
function prpFraseRuolo(livello){ return livello==="propone" ? uiT("prp.fraseColl") : uiT("prp.fraseSola"); }
function prpAutoHtml(c, chi){
  if(!CND.proposte || c.livello!=="propone" || !PRP || !PRP.auto) return ""; var su=PRP.auto.indexOf(c.id)>=0;
  return '<button type="button" class="prp-auto" role="switch" data-cnd="prpAuto" data-id="'+esc(c.id)+'" aria-checked="'+su+'"'+(PRP.busy?" disabled":"")+'><i aria-hidden="true"></i><span><b>'+esc(uiT("prp.auto"))+'</b>'+esc(su?uiT("prp.autoSu",{chi:chi}):uiT("prp.autoGiu",{chi:chi}))+(su && (c.parti||[]).indexOf("pasti")>=0?" "+esc(uiT("prp.autoPasti")):"")+'</span></button>';
}
function prpRuolo(dove, v){
  var P=CND.P; if(!P || P.busy || !PRP) return;
  if(dove!=="riga"){ P.livello=v; cndPanDisegna(); var b=document.querySelector('#cndPan [data-cnd="prpRuolo"][data-dove="nuovo"][aria-checked="true"]'); if(b) b.focus(); return; }
  var c=cndRigaDi(P.aperta); if(!c || c.livello===v || !cndPanVale(P)) return;
  /* il ruolo non cambia ciò che si vede: niente anteprima da riguardare, vale subito */
  var vai=function(){
    if(CND.P!==P || P.busy) return; P.busy=true; cndPanDisegna(); var q={p_id:c.id, p_livello:v, p_parti:cndPartiOrdina(c.parti), p_visto:null}; if(CND.pasti) q.p_solo=c.pasti_solo===true;
    window.__cloud.condivisi.rpc("cnd_cambia",q,function(d){ if(CND.P!==P) return; cndDi(d && d.ok===true ? uiT("cnd.salvato") : cndErrore(d&&d.errore)); cndChi(); prpLeggi(); });
  };
  if(v==="guarda" && prpDaDecidere().some(function(p){ return p.condiviso===c.id; })) cndConferma({icon:"warn", title:uiT("prp.toglieTitolo"), message:uiT("prp.toglieMsg",{chi:cndPrimoNome(c.nome||c.email)}), confirmText:uiT("cnd.solaLettura"), cancelText:uiT("cnd.annulla")}, vai); else vai();
}
/* I TRE LIVELLI (02/01/2027): «Solo guardare» · «Propone, decido io» · «Modifica» (le sue entrano subito). Da un link «Modifica» aspetta la conferma del proprietario. */
var PRP_LIVELLI=["guarda","propone","modifica"];
function prpLivelloDi(c){ return c.livello!=="propone" ? "guarda" : c.auto||c.chiede_modifica ? "modifica" : "propone"; }
function prpLivelloNome(v){ return v==="modifica" ? uiT("prp.lvModifica") : v==="propone" ? uiT("prp.lvPropone") : uiT("prp.lvGuarda"); }
function prpLivelliHtml(v, dove, parti){
  if(!CND.proposte) return "";
  return '<div class="prp-liv" role="radiogroup" aria-label="'+esc(uiT("prp.puoFare"))+'">'+PRP_LIVELLI.map(function(x){ return '<button type="button" role="radio" data-cnd="prpLivello" data-dove="'+esc(dove)+'" data-v="'+x+'" aria-checked="'+(x===v)+'"><b>'+esc(prpLivelloNome(x))+'</b>'+(x==="modifica"?'<span>'+esc(uiT("prp.lvModificaSotto"))+'</span>':"")+'</button>'; }).join("")+'</div>'+
    (v!=="guarda" && (parti||[]).indexOf("orari")<0 && (parti||[]).indexOf("pasti")<0 ? '<p class="cnd-no am">'+esc(uiT("prp.serveOrari"))+'</p>' : "");
}
function prpLivello(dove, v){
  var P=CND.P; if(!P || P.busy || !CND.proposte || PRP_LIVELLI.indexOf(v)<0) return;
  if(dove==="nuovo"){ P.livello=v; cndPanDisegna(); var b=document.querySelector('#cndPan .cnd-fg .prp-liv [data-v="'+v+'"]'); if(b) b.focus(); return; }
  var c=cndRigaDi(dove); if(!c || prpLivelloDi(c)===v || !cndPanVale(P)) return;
  var vai=function(){ prpMettiLivello(c.id, v, uiT("cnd.salvato")); };
  if(v==="guarda" && prpDaDecidere().some(function(p){ return p.condiviso===c.id; })) cndConferma({icon:"warn", title:uiT("prp.toglieTitolo"), message:uiT("prp.toglieMsg",{chi:cndPrimoNome(cndNomeRiga(c))}), confirmText:uiT("prp.lvGuarda"), cancelText:uiT("cnd.annulla")}, vai); else vai();
}
function prpMettiLivello(id, v, detto){
  var P=CND.P; if(!P || P.busy || !cndPanVale(P)) return; P.busy=true; cndPanDisegna();
  window.__cloud.condivisi.rpc("cnd_livello",{p_condiviso:id, p_livello:v},function(d){ if(CND.P!==P) return; cndDi(d && d.ok===true ? detto : cndErrore(d&&d.errore)); cndChi(); prpLeggi(); });
}
/* entrato col link dopo che il proprietario aveva scelto «Modifica»: si conferma con l'indirizzo vero davanti */
function prpDaConfermare(){ return (PRP&&PRP.conf)||[]; }
function prpConfermeHtml(a){
  var P=CND.P, fermo=P&&P.busy?" disabled":"";
  return (a||[]).map(function(x){ return '<div class="prp-conf"><p><b>'+esc(uiT("prp.oraCe",{chi:x.email||x.nome||""}))+'</b></p>'+(x.nome && x.email ? '<p class="cnd-no">'+esc(x.nome)+'</p>' : "")+'<div class="cnd-az"><button type="button" class="cnd-bt s p" data-cnd="prpSi" data-id="'+esc(x.condiviso)+'"'+fermo+'>'+esc(uiT("prp.siModifica"))+'</button><button type="button" class="cnd-bt s n" data-cnd="prpNo" data-id="'+esc(x.condiviso)+'"'+fermo+'>'+esc(uiT("prp.noPropone"))+'</button></div></div>'; }).join("");
}

/* ── la pagina «Proposte», nello stesso posto del pannello ── */
function prpValori(p){   /* «17:00 → 17:15», un campo per riga */
  var a=p.prima||{}, v=p.voluto||{}, sola=p.stato==="entrata", riga=function(era, nuovo){ return '<p class="prp-da'+(sola?" fatta":"")+'"><s>'+esc(era||uiT("prp.niente"))+'</s><span aria-hidden="true">→</span><b>'+esc(nuovo)+'</b></p>'; };
  return (v.ora?riga(a.ora||a.quando, v.ora):"")+(v.persone?riga(a.persone?uiT("prp.persone",{n:a.persone}):"", uiT("prp.persone",{n:v.persone})):"")+(v.fornitore?riga(a.fornitore, v.fornitore):"");
}
function prpOstacolo(p){
  var a=p.adesso, b=p.prima||{}; if(!p.ostacolo) return "";
  if(p.ostacolo==="riga_sparita") return uiT("prp.oSparita"); if(p.ostacolo!=="cambiata" || !a) return uiT("prp.oSulSito");
  if(a.ora && a.ora!==b.ora) return uiT("prp.oAdesso",{cosa:uiT("prp.leOre",{ora:a.ora})}); var c={}; ["ora","persone","fornitore"].forEach(function(k){ if(a[k]!==b[k]) c[k]=a[k]; });
  return prpCosa(c) ? uiT("prp.oAdesso",{cosa:prpCosa(c)}) : Object.keys(c).length ? uiT("prp.oCambiata") : uiT("prp.oDoppia",{nome:p.nome||"", ora:b.ora||b.quando||uiT("prp.niente")});
}
/* da accettare in un colpo: niente ostacoli, e una sola proposta su quella riga */
function prpLisce(){ var d=prpDaDecidere(), per={}; d.forEach(function(p){ var k=p.riga||p.id; per[k]=(per[k]||0)+1; }); return d.filter(function(p){ return !p.ostacolo && per[p.riga||p.id]===1; }); }
function prpVoceHtml(p){
  var Q=PRP, no=Q.busy?" disabled":"", id=' data-id="'+esc(p.id)+'"', o=prpOstacolo(p), chi=cndPrimoNome(p.chi||""), bt=function(cosa, cl, t){ return '<button type="button" class="'+cl+'" data-cnd="'+cosa+'"'+id+no+'>'+esc(t)+'</button>'; }, az="";
  if(p.stato==="entrata") az=(p.annullabile===false?"":bt("prpTorna","cnd-bt s n",uiT("cnd.annulla")))+bt("prpVista","cnd-lnk",uiT("cnd.vaBene"));
  else if(Q.ora && Q.ora.id===p.id) az='<input type="text" inputmode="numeric" maxlength="5" autocomplete="off" class="cnd-f prp-ora" id="prpAltra" aria-label="'+esc(uiT("prp.altraOra"))+'" value="'+esc(Q.ora.v)+'">'+bt("prpMetti","cnd-bt s p",uiT("prp.metti"))+bt("prpLascia","cnd-bt s n",uiT("cnd.annulla"));
  else if(o) az=(p.ostacolo==="cambiata" && p.adesso?bt("prpComunque","cnd-bt s n",uiT("prp.comunque",{cosa:prpCorto(p.voluto)})):"")+bt("prpRifiuta","cnd-bt s n",uiT("prp.rifiuta"));
  else az=bt("prpAccetta","cnd-bt s p",uiT("prp.accetta"))+bt("prpRifiuta","cnd-bt s n",uiT("prp.rifiuta"))+((p.campi||[]).join()==="ora"?bt("prpAltraOra","cnd-lnk",uiT("prp.altraOra")):"");
  return '<div class="prp-p">'+prpValori(p)+'<p class="prp-chi">'+esc([p.stato==="entrata"?p.nome:"", chi, prpQuando(p.stato==="entrata"?p.decisa_il||p.creata_il:p.creata_il)].filter(Boolean).join(" · "))+'</p>'+(p.messaggio?'<p class="prp-dice">«'+esc(p.messaggio)+'»</p>':"")+(o?'<p class="prp-o">'+esc(o)+'</p>':"")+'<div class="cnd-az">'+az+'</div></div>';
}
function prpCorto(v){ return [v.ora, v.persone?uiT("prp.persone",{n:v.persone}):"", v.fornitore].filter(Boolean).join(", "); }
function prpTelefono(){ return window.innerWidth<=880; }
function prpPaginaHtml(P){
  var Q=PRP, d=prpDaDecidere(), e=prpEntrate(), l=prpLisce(), gruppi=[], per={}, tit=String(state.titolo||"").trim()||uiT("cnd.senzaTitolo");
  d.forEach(function(p){ var k=p.riga||p.id; if(!per[k]){ per[k]=[]; gruppi.push(per[k]); } per[k].push(p); });
  return '<div class="cnd-hd"><button type="button" class="cnd-bk" data-cnd="prpIndietro" aria-label="'+esc(prpTelefono()?uiT("cnd.indietro"):uiT("cnd.chiudi"))+'">'+CND_INDIETRO+CND_CHIUDI+'</button><div class="cnd-ht"><h1 id="cndPanT">'+esc(uiT("prp.proposte"))+'</h1><p>'+esc(tit+(d.length?" · "+(d.length===1?uiT("prp.unaDaDecidereCorta"):uiT("prp.nDaDecidereCorta",{n:d.length})):""))+'</p></div></div><div class="cnd-c">'+
    (Q && Q.msg?'<p class="cnd-no prp-msg" role="status">'+esc(Q.msg)+'</p>':Q && Q.errore?'<p class="cnd-no am">'+esc(uiT("cnd.eRete"))+'</p>':"")+prpConfermeHtml(prpDaConfermare())+
    gruppi.map(function(g){ return '<h2 class="cnd-h"><span>'+esc((g[0].nome||"")+(g.length>1?" · "+uiT("prp.nProposte",{n:g.length}):""))+'</span></h2>'+g.map(prpVoceHtml).join(""); }).join("")+
    (e.length?'<h2 class="cnd-h"><span>'+esc(e.length===1?uiT("prp.entrataDaSola"):uiT("prp.entrateDaSole"))+'</span></h2>'+e.map(prpVoceHtml).join(""):"")+
    (d.length||e.length||prpDaConfermare().length?"":'<p class="cnd-vuoto">'+esc(Q && Q.lista?uiT("prp.nessuna"):uiT("cnd.leggo"))+'</p>')+'</div>'+
    (d.length?'<div class="cnd-ft prp-f"><small>'+esc(uiT("prp.entranoSubito"))+'</small>'+(l.length>1?'<button type="button" class="cnd-bt n" data-cnd="prpTutte"'+(Q.busy?" disabled":"")+'>'+esc(l.length===d.length?uiT("prp.accettaTutte",{n:l.length}):uiT("prp.accettaLisce",{n:l.length}))+'</button>':"")+'</div>':"");
}
function prpErrore(st, d, scrive){
  var e=d && d.error;
  return e==="cambiata"||e==="cambiato"?uiT("prp.oCambiata"):e==="riga_sparita"?uiT("prp.oSparita"):e==="sul_sito"?uiT("prp.oSulSito"):e==="gia_decisa"||e==="non_trovato"?uiT("prp.giaDecisa"):e==="in_corso"?uiT("prp.eInCorso"):e==="non_collaboratore"?uiT("prp.eNonCollabora"):
    st===429?uiT("prp.eTroppe"):scrive && (st===0||e==="incerto")?uiT("prp.eIncerto"):uiT("cnd.eRete");
}
function prpScheda(){ if(typeof SC!=="undefined" && SC && PRP && SC.id===PRP.id && !SC.ed && !SC.salvando) schedaLeggi(); }   /* Produzione aperta sotto: si rilegge; con una riga aperta ci pensa il salvataggio */
/* un gesto alla volta; dopo, sempre l'elenco vero */
function prpFai(corpo, fatto){
  var Q=PRP, P=CND.P; if(!Q || Q.busy || !P || !cndPanVale(P)) return; var scrive=/^(accetta|altra_ora|annulla)$/.test(corpo.azione);
  Q.busy=corpo.proposta||corpo.condiviso; Q.msg=""; cndPanDisegna();
  prpPorta(corpo, function(st, d){
    if(PRP!==Q) return; Q.busy=""; var ok=st===200 && d && d.ok===true; if(ok) Q.ora=null;
    else if(corpo.azione==="altra_ora" && Q.ora && d && d.error==="cambiata") Q.ora.adesso=d.adesso;   /* adesso si sa com'è la riga: «Metti» di nuovo è la conferma */
    Q.msg=ok?fatto(d):corpo.azione==="annulla" && d && d.error==="cambiata"?uiT("prp.eAnnulla"):prpErrore(st, d, scrive); if(scrive) prpScheda(); if(CND.P) cndPanDisegna(); prpLeggi();
  });
}
function prpFatto(p, v){ return function(d){ return d.esito==="gia_cosi" ? uiT("prp.eraGia") : uiT("prp.fatto",{nome:p.nome||"", cosa:prpCosa(v)})+(d.rimasta?" "+uiT("prp.rimasta"):""); }; }
function prpTutte(){
  var Q=PRP, P=CND.P, l=prpLisce(), ok=0; if(!Q || Q.busy || !P || !cndPanVale(P) || !l.length) return; Q.busy="tutte"; Q.msg=""; cndPanDisegna();
  (function giro(i){
    if(PRP!==Q) return;
    if(i===l.length){ Q.busy=""; Q.msg=ok===l.length?uiT("prp.accettateN",{n:ok}):uiT("prp.accettateParte",{n:ok, tot:l.length}); prpScheda(); if(CND.P) cndPanDisegna(); prpLeggi(); return; }
    prpPorta({azione:"accetta", proposta:l[i].id}, function(st, d){ if(st===200 && d && d.ok===true) ok++; giro(i+1); });
  })(0);
}
/* i tocchi: true = era nostro */
function prpTocco(a, b){
  if(!/^prp/.test(a)) return false; var id=b.getAttribute("data-id"), P=CND.P, Q=PRP, p=((Q&&Q.lista)||[]).filter(function(x){ return x.id===id; })[0];
  if(a==="prpModo") prpModo(true); else if(a==="prpAnnulla") prpModo(false); else if(a==="prpManda") prpManda(); else if(a==="prpCambia") prpCambia(id);
  else if(a==="prpMeno") prpPasso(id,-15); else if(a==="prpPiu") prpPasso(id,15); else if(a==="prpRitira") prpRitira(id);
  else if(a==="prpRuolo") prpRuolo(b.getAttribute("data-dove"), b.getAttribute("data-v"));
  else if(a==="prpLivello") prpLivello(b.getAttribute("data-dove"), b.getAttribute("data-v"));
  else if(a==="prpSi") prpMettiLivello(id, "modifica", uiT("prp.oraPuo"));
  else if(a==="prpNo") prpMettiLivello(id, "propone", uiT("prp.restaPropone"));
  else if(a==="prpAuto") prpFai({azione:"interruttore", condiviso:id, acceso:b.getAttribute("aria-checked")!=="true"}, function(){ return ""; });
  else if(a==="prpZitto"){ if(Q) Q.zitto=true; prpSegno(); }
  else if(a==="prpApri"){ if(cndApri() && CND.P){ CND.P.prp=CND.P.prpSola=true; prpSegno(); cndPanDisegna(); } }
  else if(a==="prpVedi"){ if(P && Q){ P.prp=true; Q.msg=""; cndPanDisegna(); var c=document.querySelector("#cndPan .cnd-c"); if(c) c.scrollTop=0; prpLeggi(); } }
  else if(a==="prpIndietro"){ if(P && prpTelefono() && !P.prpSola){ P.prp=false; if(Q){ Q.msg=""; Q.ora=null; } cndPanDisegna(); } else cndPanChiudi(); }
  else if(a==="prpTutte") prpTutte();
  else if(!p) return true;
  else if(a==="prpAccetta") prpFai({azione:"accetta", proposta:id}, prpFatto(p, p.voluto));
  else if(a==="prpComunque") prpFai({azione:"accetta", proposta:id, confermo:p.adesso}, prpFatto(p, p.voluto));
  else if(a==="prpRifiuta") prpFai({azione:"rifiuta", proposta:id}, function(){ return uiT("prp.rifiutata",{chi:cndPrimoNome(p.chi||"")}); });
  else if(a==="prpTorna") prpFai({azione:"annulla", proposta:id}, function(){ return uiT("prp.rimesso",{nome:p.nome||""}); });
  else if(a==="prpVista") prpFai({azione:"vista", proposta:id}, function(){ return ""; });
  else if(a==="prpAltraOra"){ Q.ora={id:id, v:(p.voluto||{}).ora||""}; Q.msg=""; cndPanDisegna(); var i=document.getElementById("prpAltra"); if(i) i.focus(); }
  else if(a==="prpLascia"){ Q.ora=null; cndPanDisegna(); }
  else if(a==="prpMetti"){ var v=prpOraDa(Q.ora && Q.ora.v, true); if(v) { var c=Q.ora.adesso||(p.ostacolo==="cambiata" && p.adesso), q={azione:"altra_ora", proposta:id, ora:v}; if(c) q.confermo=c; prpFai(q, prpFatto(p, {ora:v})); } }
  return true;
}
