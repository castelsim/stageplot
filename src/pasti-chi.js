/* CHI VEDE UN PASTO (01/01/2027, disegno approvato da Simone il 31/12: «sì, tocco i nomi di chi vede il pasto»). Tutto dietro `condivisi_pasti`: finché `cnd_miei` non
   dice `pasti:true` qui non si disegna e non si chiede niente.
   Nel pannello «Condividi»: Pasti = Spento · Dove è segnato · Tutti. Nel foglio del pasto: i nomi degli invitati, pieno = lo vede. Un pasto nuovo non lo vede nessuno.
   Il segno sta sul NOME del pasto e sul suo giorno, sul server: qui si mostra e si tocca, che cosa esce lo decide condiviso-leggi. */
var PASTI_CHI=null;   /* {id:progetto, uid, lista:invitati, rubrica, msg, busy}: in memoria, mai nello spazio locale */
var PASTI_NON={"":1,nota:1,note:1,dove:1,ora:1,orario:1,info:1,allergie:1,diete:1};
function pastiChiAttivi(){ return !!(CND.attivo && CND.pasti); }
/* gemella di `nomePasto` (condivisi.ts) e di `cnd_pasto_nome` (0168): stesso risultato, si prova nei test */
function pastoChiave(t){
  return String(t==null?"":t).replace(/\*/g,"").replace(/·\s*\d+\s*$/,"").replace(/\d{1,2}\/\d{1,2}(\/\d{2,4})?/g," ").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"")
    .replace(/([a-z])(\d)/g,"$1 $2").replace(/[^a-z0-9]+/g," ").trim().replace(/^(?:(?:pausa|la|il) )+/,"");
}
/* «Cena» con «orchestra» in «Chi» è la «cena orchestra»: gemella di `nomeRiga` */
function pastoChiaveRiga(cosa, chi){
  var n=pastoChiave(cosa), c=pastoChiave(chi);
  return c && !/^(tutti|tutte|all|everyone|\d+( (persone|pax|coperti))?)$/.test(c) && !c.split(" ").every(function(w){ return (" "+n+" ").indexOf(" "+w+" ")>=0; }) ? pastoChiave(cosa+" "+chi) : n;
}
/* tutti i pasti scritti nella scheda, da Pasti e da Orari: {sez, n, nome, giorno}. Negli Orari è un pasto ciò che comincia con un pasto o si chiama come una voce di Pasti */
function pastiScritti(sezioni){
  var m=pianoModello(sezioni, {}), out=[], nomi={}, comincia=new RegExp("^"+PIANO_PASTI.source);
  m.pasti.forEach(function(v){
    var k=pastoChiave(v.etichetta); if(!v.etichetta || PASTI_NON[k]) return;
    var g=/(\d{1,2})\/(\d{1,2})/.exec(v.etichetta); nomi[k]=1; out.push({sez:"pasti", n:v.n, nome:k, giorno:g?pianoDue(+g[1])+"/"+pianoDue(+g[2]):""});
  });
  m.giornata.forEach(function(r){
    var k=pastoChiaveRiga(r.cosa, r.chi); if(!k || !(comincia.test(pastoChiave(r.cosa)) || nomi[k])) return;
    out.push({sez:"convocazioni", n:r.n, nome:k, giorno:r.giorno||""});
  });
  return out;
}
/* il pasto del foglio aperto: i segni da mettere (la riga e la sua gemella, ognuna col suo giorno) e se un altro si chiama uguale. null = questa riga non è un pasto */
function pastoDelFoglio(sezioni, e){
  if(!e || e.persa) return null;
  var tutti=pastiScritti(sezioni), mio=tutti.filter(function(p){ return p.sez===e.sez && p.n===e.n; })[0]; if(!mio) return null;
  var uguali=tutti.filter(function(p){ return p.nome===mio.nome && (p.giorno===mio.giorno || !p.giorno || !mio.giorno); }), visti={}, segni=[];
  uguali.forEach(function(p){ if(!visti[p.giorno]){ visti[p.giorno]=1; segni.push({nome:p.nome, giorno:p.giorno||null}); } });
  return {nome:mio.nome, segni:segni.slice(0,4), doppio:uguali.filter(function(p){ return p.sez==="pasti"; }).length>1 || uguali.filter(function(p){ return p.sez!=="pasti"; }).length>1};
}
function pastoSegnato(c, segni){ return segni.length>0 && segni.every(function(s){ return (c.pasti_segnati||[]).some(function(x){ return x.nome===s.nome && (x.giorno||null)===(s.giorno||null); }); }); }
function pastoPosizione(c){ return (c.parti||[]).indexOf("pasti")<0 ? "no" : c.pasti_solo ? "solo" : "tutti"; }
function pastoVede(c, segni){ var p=pastoPosizione(c); return p==="tutti" || p==="solo" && pastoSegnato(c, segni); }
/* il nome da mettere sul bottone: il primo, o per intero se due persone si chiamano uguale */
function pastoNomi(lista, rubrica){
  var intero=function(c){ var r=(rubrica||[]).filter(function(x){ return x.email===c.email; })[0]; return (r&&r.nome)||c.nome||cndNomeDaEmail(c.email)||c.email; }, corto=function(c){ return cndPrimoNome(intero(c)); };
  return lista.map(function(c){
    var uguali=function(f){ return lista.filter(function(x){ return f(x).toLowerCase()===f(c).toLowerCase(); }).length>1; };
    return !uguali(corto) ? corto(c) : !uguali(intero) ? intero(c) : c.email;
  });
}
function pastoElenco(nomi){ return nomi.length<2 ? nomi.join("") : nomi.slice(0,-1).join(", ")+" "+uiT("cnd.e")+" "+nomi[nomi.length-1]; }
/* «Lo vedono Tommaso e Luca. Anna no.» */
function pastoFrase(si, no){
  var a=si.length ? (si.length>1 ? uiT("cnd.pastoVedono",{chi:pastoElenco(si)}) : uiT("cnd.pastoVede",{chi:si[0]})) : uiT("cnd.pastoNessuno");
  return si.length && no.length ? a+" "+uiT("cnd.pastoNo",{chi:pastoElenco(no)}) : a;
}
function pastoChiHtml(s, e, salva){
  var D=PASTI_CHI; if(!pastiChiAttivi() || !D || !s || D.id!==s.id || !D.lista || !D.lista.length) return "";
  var p=pastoDelFoglio(s.sezioni, e); if(!p) return "";
  var nomi=pastoNomi(D.lista, D.rubrica), si=[], no=[], tutti=[], tasti="";
  D.lista.forEach(function(c, i){
    if(pastoPosizione(c)==="tutti"){ tutti.push(nomi[i]); return; }
    var v=!p.doppio && pastoVede(c, p.segni); (v?si:no).push(nomi[i]);
    tasti+='<button type="button" data-sc="po-vede" data-v="'+schedaEsc(c.id)+'" aria-pressed="'+v+'"'+(salva||D.busy||p.doppio?" disabled":"")+'>'+schedaEsc(nomi[i])+'</button>';
  });
  var sotto=p.doppio ? uiT("cnd.pastoDoppio") : tasti ? pastoFrase(si, no) : "", allarme=p.doppio || !si.length;
  return '<div class="pg-chi" id="pgChi" role="group" aria-label="'+schedaEsc(uiT("cnd.pastoChi"))+'"><span>'+schedaEsc(uiT("cnd.pastoChi"))+'</span>'+(tasti?'<div>'+tasti+'</div>':"")+
    (sotto?'<p class="'+(allarme?"am":"")+'" role="status">'+schedaEsc(sotto)+'</p>':"")+(tutti.length?'<p>'+schedaEsc(tutti.length>1 ? uiT("cnd.pastoTuttiN",{chi:pastoElenco(tutti)}) : uiT("cnd.pastoTutti1",{chi:tutti[0]}))+'</p>':"")+
    (D.msg?'<p class="am" role="alert">'+schedaEsc(D.msg)+'</p>':"")+'</div>';
}
/* ridisegna solo i nomi: chi sta scrivendo nel foglio non perde il cursore */
function pastoChiAggiorna(){
  var s=SC, e=s&&s.ed, qui=document.getElementById("pgChi"); if(!e) return;
  var h=pastoChiHtml(s, e, s.salvando), a=document.activeElement, v=qui && a && qui.contains(a) ? a.getAttribute("data-v") : null;
  if(qui) qui.outerHTML=h; else { var era=document.querySelector("#schedaOv .pg-foglio .pg-era"); if(era && h) era.insertAdjacentHTML("beforebegin", h); }
  if(v){ var b=document.querySelector('#pgChi [data-v="'+v+'"]'); if(b) b.focus(); }
}
/* aprendo un pasto: chi è invitato, adesso. Intanto si vede ciò che si sapeva */
function pastoChiLeggi(s, e){
  var C=window.__cloud; if(!pastiChiAttivi() || !s || s.offline || !C || !C.condivisi || !pastoDelFoglio(s.sezioni, e)) return;
  var D=PASTI_CHI && PASTI_CHI.id===s.id && PASTI_CHI.uid===CND.uid ? PASTI_CHI : (PASTI_CHI={id:s.id, uid:CND.uid, lista:null, rubrica:null, msg:"", busy:null}); D.msg="";
  C.condivisi.rpc("cnd_chi",{p_progetto:s.id},function(d){
    if(PASTI_CHI!==D || D.busy) return;
    if(d && d.ok===true) D.lista=(d.condivisi||[]).filter(function(c){ return c.stato==="attivo"||c.stato==="invitato"; }).reverse();   /* il primo invitato per primo: i nomi non cambiano posto */
    if(SC===s) pastoChiAggiorna();
  });
  if(!D.rubrica) C.condivisi.rpc("cnd_rubrica",{},function(d){ if(PASTI_CHI!==D) return; D.rubrica=d && d.ok===true ? d.collaboratori||[] : []; if(SC===s) pastoChiAggiorna(); });
}
function pastoCampiNome(c){ return [c.cosa, c.etichetta, c.chi, c.giorno].map(function(x){ return String(x||"").trim(); }).join("|"); }
/* il tocco vale subito, non aspetta «Salva»: cambia chi vede, non il testo della scheda */
function pastoChiTocca(id){
  var s=SC, e=s&&s.ed, D=PASTI_CHI, C=window.__cloud; if(!e || !D || D.busy || s.salvando || D.id!==s.id || !pastiChiAttivi()) return;
  var c=(D.lista||[]).filter(function(x){ return x.id===id; })[0], p=pastoDelFoglio(s.sezioni, e); if(!c || !p || p.doppio) return;
  if(pastoCampiNome(e.campi)!==pastoCampiNome(e.campi0)){ D.msg=uiT("cnd.pastoSalvaPrima"); pastoChiAggiorna(); return; }   /* il nome è il segno: prima si salva quello nuovo */
  var vede=!pastoVede(c, p.segni); D.busy=id; D.msg=""; pastoChiAggiorna();
  C.condivisi.rpc("cnd_pasto_tocca",{p_invito:id, p_pasti:p.segni, p_vede:vede},function(d){
    if(PASTI_CHI!==D) return; D.busy=null;
    if(d && d.ok===true) pastoScrivi(c, d.segnati||[]); else D.msg=d && d.errore==="troppi" ? uiT("cnd.pastoTroppi") : cndErrore(d&&d.errore);
    if(SC===s) pastoChiAggiorna();
    if(!d || d.ok!==true) return pastoRileggi(D, s);
  });
}
function pastoScrivi(c, segnati){ c.pasti_segnati=segnati; c.pasti_solo=true; if(c.parti.indexOf("pasti")<0) c.parti=cndPartiOrdina(c.parti.concat("pasti")); }
/* dopo un no si riparte da ciò che dice il server: un nome acceso a schermo e spento di là sarebbe peggio */
function pastoRileggi(D, s){
  window.__cloud.condivisi.rpc("cnd_chi",{p_progetto:D.id},function(d){
    if(PASTI_CHI!==D || !d || d.ok!==true) return;
    D.lista=(d.condivisi||[]).filter(function(c){ return c.stato==="attivo"||c.stato==="invitato"; }).reverse(); if(SC===s) pastoChiAggiorna();
  });
}
/* ── un pasto che cambia nome: per il server è un altro pasto, e il segno di prima cade. Chi lo vedeva lo vede ancora ── */
function pastoPrimaDiSalvare(s, e){
  var D=PASTI_CHI, p; e.vedevano=null; if(!pastiChiAttivi() || !D || D.id!==s.id || !D.lista || pastoCampiNome(e.campi)===pastoCampiNome(e.campi0) || !(p=pastoDelFoglio(s.sezioni, e)) || p.doppio) return;
  var ids=D.lista.filter(function(c){ return pastoPosizione(c)==="solo" && pastoSegnato(c, p.segni); }).map(function(c){ return c.id; }); if(ids.length) e.vedevano={nome:p.nome, ids:ids};
}
function pastoDopoSalvato(s, e){
  var v=e && e.vedevano, D=PASTI_CHI; if(!v || !D || D.id!==s.id) return; e.vedevano=null;
  var nome=e.sez==="pasti" && !e.campi.cosa ? pastoChiave(e.campi.etichetta) : pastoChiaveRiga(e.campi.cosa, e.sez==="pasti" ? "" : e.campi.chi);
  var uguali=pastiScritti(s.sezioni).filter(function(p){ return p.nome===nome && p.sez===e.sez; }), p=uguali.length===1 ? pastoDelFoglio(s.sezioni, {sez:e.sez, n:uguali[0].n}) : null;
  if(!nome || nome===v.nome && p) return;
  if(!p || p.doppio){ schedaAvviso(uiT("cnd.pastoRiscegli")); return; }
  var male=false, resta=v.ids.length;
  v.ids.forEach(function(id){ window.__cloud.condivisi.rpc("cnd_pasto_tocca",{p_invito:id, p_pasti:p.segni, p_vede:true},function(d){
    if(!d || d.ok!==true) male=true; if(--resta===0 && male) schedaAvviso(uiT("cnd.pastoRiscegli"));
  }); });
}

/* ── nel pannello «Condividi» ── */
function cndPastiModo(parti, solo){ return (parti||[]).indexOf("pasti")<0 ? "no" : solo ? "solo" : "tutti"; }
function cndPastiHtml(modo, dove, segnati){
  var v=[["no",uiT("cnd.pastiNo")],["solo",uiT("cnd.pastiSolo")],["tutti",uiT("cnd.pastiTutti")]], sotto=[];
  if(modo==="no") sotto.push(uiT("cnd.pastiSpenti"));
  if(modo==="solo"){
    var adesso=segnati && (segnati.length ? pastoElenco(segnati.map(function(x){ return x.nome+(x.giorno?" ("+x.giorno+")":""); })) : uiT("cnd.pastiAdessoNessuno"));
    sotto.push(uiT("cnd.pastiSoloSotto")+(adesso ? " "+uiT("cnd.pastiAdesso",{quali:adesso}) : ""), uiT("cnd.pastiNuovo"));
  }
  return '<div class="cnd-tre"><b id="cndTre-'+dove+'">'+esc(cndParteNome("pasti"))+'</b><div role="radiogroup" aria-labelledby="cndTre-'+dove+'">'+v.map(function(x){ return '<button type="button" role="radio" data-cnd="pasti" data-dove="'+dove+'" data-v="'+x[0]+'" aria-checked="'+(x[0]===modo)+'" tabindex="'+(x[0]===modo?0:-1)+'">'+esc(x[1])+'</button>'; }).join("")+'</div>'+
    sotto.map(function(t){ return '<p class="cnd-no">'+esc(t)+'</p>'; }).join("")+'</div>';
}
function cndPastiScegli(dove, modo){
  var P=CND.P, c=dove==="riga" ? cndRigaDi(P&&P.aperta) : null; if(!P || dove==="riga" && !c) return;
  var a=(c ? (P.modifica||c.parti||[]) : P.parti).filter(function(p){ return p!=="pasti"; }); if(modo!=="no") a.push("pasti"); a=cndPartiOrdina(a);
  if(c){ P.modifica=a; P.modSolo=modo==="solo"; } else { P.parti=a; P.solo=modo==="solo"; }
  cndPanDisegna(); var k=document.querySelector('#cndPan [data-cnd="pasti"][data-dove="'+dove+'"][data-v="'+modo+'"]'); if(k) k.focus();
}
/* chi collabora e non ha nessun pasto: a interruttore acceso «non li ha ancora scritti» potrebbe essere falso, e dirlo solo a chi ne ha alcuni nascosti li rivelerebbe. La stessa frase per tutti.
   Se è acceso lo dice `cnd_miei`, chiesto una volta e solo qui; finché non si sa non si scrive niente */
function cndPastiVuoto(chi){
  var V=CND.V; if(!V) return cndVuoto("pasti", chi);
  if(V.pasti===undefined){
    V.pasti=null; var C=window.__cloud;
    if(C && C.condivisi) C.condivisi.rpc("cnd_miei",{},function(d){ if(CND.V!==V) return; V.pasti=!(d && d.ok===true && d.pasti!==true); if(V.dati && V.scheda==="pasti") cndVistaDisegna(); });
  }
  return V.pasti===null ? "" : V.pasti ? '<p class="cnd-vuoto">'+esc(uiT("cnd.pastiVuoto"))+'</p>' : cndVuoto("pasti", chi);
}
