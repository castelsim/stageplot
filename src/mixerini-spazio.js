/* MIXERINI (L1, 28/12/2026): la mappa dei mixer personali, «un tasto = una fonte», uguale per tutti.
   Vive nella sezione «Mixerini» della scheda evento (tabella «Musicista | Canali | Nomi», nessuna migrazione):
     | Tutti | 16 | CLICK |            il tasto 16 porta il click
     | Vocalist 2 | 8-12 | solo voci | regolazione di partenza di una persona
     | Modello | 16 | P16-HQ |         modello e numero di tasti, se il palco non lo dice
   Le righe che non seguono il formato restano come sono. Si scrive una riga alla volta: ogni modifica entra in una coda
   (tasto, valore di prima, valore nuovo) che resta sul telefono finché il server non l'ha presa; prima di scrivere si
   rilegge la sezione e si riapplicano solo i tasti toccati, se uno è cambiato altrove si chiede.
   Sopra le funzioni pure (provate in test/engines.test.mjs, «MX ·»), sotto il pannello. Il testo della scheda è un DATO:
   si mostra solo dopo schedaEsc. */

/* ── il testo ── */
var MX_TESTA=["Musicista","Canali","Nomi"];
var MX_RE_PERSONA=/^\d{1,2}(\s*[-,]\s*\d{1,2})*$/;
var MX_MAX_TASTO=40;
function mxRighe(testo){ return String(testo==null?"":testo).replace(/\r\n?/g,"\n").split("\n"); }
/* la prima tabella del testo: indice della prima riga di dati e di quella dopo l'ultima */
function mxTabella(righe){
  var i=0; while(i<righe.length && !schedaCelle(righe[i])) i++;
  if(i>=righe.length) return null;
  var blocco=[]; for(var k=i;k<righe.length && schedaCelle(righe[k]);k++) blocco.push(schedaCelle(righe[k]));
  var testa=blocco[0].join("|").toLowerCase()===MX_TESTA.join("|").toLowerCase();
  var da=i+(schedaRigaSeparatore(blocco)?2:(testa?1:0));
  return {da:da, a:i+blocco.length};
}
function mxTastoDi(c){
  return c && c.length===3 && /^tutti$/i.test(c[0]) && /^\d{1,2}$/.test(c[1]) && +c[1]>=1 && +c[1]<=MX_MAX_TASTO ? +c[1] : 0;
}
function mxLeggi(testo){
  var righe=mxRighe(testo), t=mxTabella(righe), M={tasti:{}, persone:[], modello:null, altre:[]};
  if(!t) return M;
  var visti={};
  for(var i=t.da;i<t.a;i++){
    var c=schedaCelle(righe[i]), n=mxTastoDi(c);
    if(n && !visti[n]){ visti[n]=1; if(c[2]) M.tasti[n]=c[2]; }
    else if(c.length!==3 || /^tutti$/i.test(c[0])) M.altre.push(righe[i]);
    else if(/^modello$/i.test(c[0]) && !M.modello) M.modello={tasti:parseInt(c[1],10)||0, nome:c[2]};
    else if(MX_RE_PERSONA.test(c[1])) M.persone.push({chi:c[0], tasti:c[1], nota:c[2]});
    else M.altre.push(righe[i]);
  }
  return M;
}
function mxPulito(s){ return String(s==null?"":s).replace(/\s*[\r\n]+\s*/g," ").trim(); }
/* cambia il tasto n e nient'altro; nome vuoto = la riga se ne va */
function mxScrivi(testo, n, nome){
  var x=mxPulito(nome), righe=mxRighe(testo), t=mxTabella(righe);
  var riga=function(){ return schedaRigaMd(["Tutti", String(n), x]); };
  if(!t){
    if(!x) return String(testo==null?"":testo);
    var base=String(testo==null?"":testo).replace(/\s+$/,"");
    return (base?base+"\n":"")+schedaRigaMd(MX_TESTA)+"\n|---|---|---|\n"+riga();
  }
  var dopo=-1, ultimo=-1;
  for(var i=t.da;i<t.a;i++){
    var c=schedaCelle(righe[i]), k=mxTastoDi(c);
    if(k===n){
      if(!x) righe.splice(i,1);
      else if(c[2]!==x) righe[i]=schedaRigaMd([c[0], c[1], x]);
      return righe.join("\n");
    }
    if(k){ ultimo=i; if(k>n && dopo<0) dopo=i; }
  }
  if(!x) return String(testo==null?"":testo);
  righe.splice(dopo>=0 ? dopo : ultimo>=0 ? ultimo+1 : t.a, 0, riga());
  return righe.join("\n");
}
function mxQuanti(M, palco){
  var n=(palco&&palco.tasti) || (M.modello&&M.modello.tasti) || 16;
  Object.keys(M.tasti).forEach(function(k){ n=Math.max(n, +k); });
  return Math.min(MX_MAX_TASTO, n);
}

/* ── gli avvisi: segnalano, non bloccano ── */
var MX_RITMICA=[["batteria",/\b(drum|batt)/i],["basso",/\b(bass\b|basso\b)/i],["chitarra",/\b(guit|gtr|chit)/i],["tastiere",/\b(key|tast|piano|kb\b)/i]];
var MX_VOCI=/\b(vox|voci|soli|solisti|soliste)\b/i;
var MX_ARCHI=/\b(archi|string)/i;
var MX_VOCALIST=/\b(?:voc(?:al(?:ist)?)?s?|cantant[ei]|cant|choir|coro)\s*\.?\s*(?=\d)/i;
function mxParti(s){ return String(s).split(/\s*(?:\+|,|\/|&|\s[eE]\s)\s*/).filter(Boolean); }
/* «VOC 1-3», «vocalist 1, 2, 3» → [1,2,3] */
function mxVocalist(s){
  var m=MX_VOCALIST.exec(s); if(!m) return [];
  var r=/^\d{1,2}(?:\s*(?:[-–+,\/&]|\se\s)\s*\d{1,2})*/.exec(s.slice(m.index+m[0].length)); if(!r) return [];
  var out=[], re=/(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?/g, x;
  while((x=re.exec(r[0]))){
    var a=+x[1], b=x[2]?+x[2]:a; if(b<a||b-a>30) b=a;
    for(var v=a;v<=b;v++) if(out.indexOf(v)<0) out.push(v);
  }
  return out;
}
function mxLibero(M, tot, da){ for(var i=da||1;i<=tot;i++) if(!M.tasti[i]) return i; return 0; }
function mxAvvisi(M, tot, palco){
  var out=[], chiavi=Object.keys(M.tasti).map(Number).sort(function(a,b){ return a-b; }), libero=mxLibero(M,tot);
  if(!chiavi.length) return out;
  chiavi.forEach(function(n){
    var x=M.tasti[n];
    var rit=MX_RITMICA.filter(function(f){ return f[1].test(x); }).map(function(f){ return f[0]; });
    if(rit.length>1){ out.push({tipo:"ritmica", tasto:n, parole:rit, libero:libero}); return; }
    var v=mxVocalist(x);
    if(v.length>2){ out.push({tipo:"vocalist", tasto:n, numeri:v, libero:libero}); return; }
    var p=mxParti(x);
    if(libero && p.length>1 && p.some(function(y){ return MX_VOCI.test(y); }) && p.some(function(y){ return !MX_VOCI.test(y) && !/^\d+$/.test(y); }))
      out.push({tipo:"vocimix", tasto:n, libero:libero});
  });
  var nomi=chiavi.map(function(n){ return M.tasti[n]; });
  if(palco&&palco.voci && !nomi.some(function(x){ return MX_VOCI.test(x); })) out.push({tipo:"manca_voci"});
  if(palco&&palco.archi && !nomi.some(function(x){ return MX_ARCHI.test(x); })) out.push({tipo:"manca_archi"});
  return out;
}
/* le modifiche di «Separa»: [{tasto, nome}], null se non c'è posto o non si capisce dove tagliare */
function mxSepara(M, a){
  var x=M.tasti[a.tasto]; if(!x || !a.libero) return null;
  if(a.tipo==="vocalist"){
    var m=MX_VOCALIST.exec(x), prefisso=x.slice(0, m.index+m[0].length), v=a.numeri;
    var due=function(g){ return prefisso+(g.length===2 ? g[0]+(g[1]===g[0]+1?"-":"+")+g[1] : g.join("+")); };
    return [{tasto:a.tasto, nome:due(v.slice(0,2))}, {tasto:a.libero, nome:due(v.slice(2))}];
  }
  var p=mxParti(x); if(p.length<2) return null;
  if(a.tipo==="vocimix") p.sort(function(u,w){ return (MX_VOCI.test(w)?1:0)-(MX_VOCI.test(u)?1:0); });
  return [{tasto:a.tasto, nome:p[0]}, {tasto:a.libero, nome:p.slice(1).join(" + ")}];
}

/* ── il palco: chi ha un mixerino e che cosa si suona ── */
var MX_BATTERIA={batteria:1, edrums:1, musBatteria:1, batteristaR:1, kickdrum:1, kickR:1};
var MX_BASSO={bassstand:1, bassamp:1, musBasso:1};
var MX_CHITARRA={gtstand:1, gtacustica:1, comboamp:1, stack:1, musChitElettrica:1, musChitAcustica:1, musChitClassica:1};
var MX_TASTIERE={tastiera:1, doppiatastiera:1, stagepiano:1, grancoda:1, mezzacoda:1, pianoverticale:1, moogsub37:1, organohammond:1, musPianoGranCoda:1, musPianoMezzaCoda:1, musTastiera:1};
var MX_GENERICO=/^(pm|p\.?m\.?|mix|mixer|mixerino|hearback|personal( mixer| monitor)?)\s*\d*$/i;
function mxPalco(items){
  var P={mixer:0, lista:[], nomi:[], senzaNome:0, tasti:0, modello:"", tastiere:false, batteria:false, basso:false, chitarra:false, archi:false, fiati:false, cantanti:0, coristi:0, direttore:false, voci:false};
  var perAscolto={}, modelli={};
  (items||[]).forEach(function(it){ if(it && it.ascoltoId && it.type!=="hearback") (perAscolto[it.ascoltoId]=perAscolto[it.ascoltoId]||[]).push(it); });
  (items||[]).forEach(function(it){
    if(!it) return;
    var k=it.type, sub=(TYPES[k]&&TYPES[k].cat==="Orchestra")?TYPES[k].sub:"";
    if(MX_BATTERIA[k]) P.batteria=true;
    if(MX_BASSO[k]) P.basso=true;
    if(MX_CHITARRA[k]) P.chitarra=true;
    if(MX_TASTIERE[k]) P.tastiere=true;
    if(sub==="Archi") P.archi=true;
    if(sub==="Legni"||sub==="Ottoni") P.fiati=true;
    if(k==="cantante") P.cantanti++;
    if(k==="corista") P.coristi++;
    if(k==="direttore"||k==="musDirettore") P.direttore=true;
    if(k!=="hearback") return;
    P.mixer++;
    if(it.pm && PM_DB[it.pm]) modelli[it.pm]=(modelli[it.pm]||0)+1;
    var nome=typeof it.perChi==="string" ? it.perChi.trim() : "";
    var pers=(perAscolto[it.id]||[]).map(function(p){ return mxPulito(p.persona) || mxPulito(p.label); }).filter(Boolean);
    if(!nome && pers.length) nome=pers[0];
    if(!nome){ var l=mxPulito(it.label); if(l && !MX_GENERICO.test(l)) nome=l; }
    P.lista.push({nome:nome.slice(0,40), pm:it.pm||""});
    if(nome) P.nomi.push(nome.slice(0,40)); else P.senzaNome++;
  });
  var m=Object.keys(modelli).sort(function(a,b){ return modelli[b]-modelli[a]; })[0];
  if(m){ P.tasti=m==="hbocto"?8:16; P.modello=PM_DB[m].brand+" "+PM_DB[m].model; }
  P.voci=P.cantanti+(P.coristi<=6?P.coristi:0)>=2;
  return P;
}
/* «Prepara dal palco»: l'ordine che i service usano già; click e sequenze non si vedono nel disegno. */
function mxProposta(P, tot){
  var coro=P.coristi>6, V=P.cantanti+(coro?0:P.coristi), base=[];
  if(P.tastiere) base.push("TAST L","TAST R");
  if(P.batteria) base.push("BATTERIA");
  if(P.basso) base.push("BASSO");
  if(P.chitarra) base.push("CHITARRA");
  if(P.archi) base.push("ARCHI");
  if(P.fiati) base.push("FIATI");
  if(coro) base.push("CORO");
  var famiglie=[P.tastiere,P.batteria,P.basso,P.chitarra,P.archi,P.fiati].filter(Boolean).length;
  var mix=V>=2 ? ["VOCI SOLI"] : [];
  /* oltre i tasti, i vocalist a due a due (solo quanti servono): la ritmica mai */
  var coppie=Math.min(Math.floor(V/2), Math.max(0, base.length+mix.length+V-tot)), voc=[];
  for(var i=1;i<=V;i++){ if(coppie>0 && i<V){ voc.push("VOC "+i+"-"+(i+1)); i++; coppie--; } else voc.push("VOC "+i); }
  var out=base.concat(mix, voc).slice(0,tot);
  if(famiglie>=2 && out.length<tot) out.push("STRUMENTI");
  if(P.direttore){
    var j=out.indexOf("VOCI SOLI");
    if(out.length && out.length<tot) out.push("DIRETTORE");
    else if(j>=0) out[j]="VOCI SOLI + DIRETTORE";   /* tasti pieni: il direttore sta con le voci soliste (Simone 27/12) */
  }
  return out.map(function(nome,k){ return {tasto:k+1, nome:nome}; });
}

/* ── la coda delle modifiche ── */
function mxCoda(coda, n, prima, dopo){
  var out=(coda||[]).map(function(o){ return {tasto:o.tasto, prima:o.prima, dopo:o.dopo}; });
  var i=out.map(function(o){ return o.tasto; }).indexOf(n);
  if(i<0){ if(dopo!==prima) out.push({tasto:n, prima:prima, dopo:dopo}); }
  else { out[i].dopo=dopo; if(dopo===out[i].prima) out.splice(i,1); }
  return out;
}
function mxApplica(testo, coda){ return (coda||[]).reduce(function(t,o){ return mxScrivi(t, o.tasto, o.dopo); }, String(testo==null?"":testo)); }
/* sul testo appena riletto: passano i tasti che nessun altro ha cambiato; gli altri tornano come domande */
function mxRiconcilia(testo, coda){
  var ora=mxLeggi(testo).tasti, t=String(testo==null?"":testo), conflitti=[];
  (coda||[]).forEach(function(o){
    var suo=ora[o.tasto]||"", mio=mxPulito(o.dopo);
    if(suo===mio) return;
    if(suo!==mxPulito(o.prima)) conflitti.push({tasto:o.tasto, mio:o.dopo, suo:suo});
    else t=mxScrivi(t, o.tasto, o.dopo);
  });
  return {testo:t, conflitti:conflitti};
}
function mxTesto(M, titolo){
  var r=[uiT("mx.titolo")+(titolo?" · "+titolo:"")];
  Object.keys(M.tasti).map(Number).sort(function(a,b){ return a-b; }).forEach(function(n){ r.push(n+" "+M.tasti[n]); });
  M.persone.forEach(function(p){ r.push(p.chi+": "+p.tasti+(p.nota?" ("+p.nota+")":"")); });
  return r.join("\n");
}

/* ── il pannello ── */
function mxChiave(id){ return "stageplot_v1_mixerini_"+id; }   /* comincia con LS_KEY+"_": all'uscita dall'account si cancella */
function mxStato(id, uid){
  var coda=[];
  try{
    var c=JSON.parse(localStorage.getItem(mxChiave(id))||"null");
    if(c && c.uid===uid && Array.isArray(c.coda)) coda=c.coda.filter(function(o){ return o && o.tasto>=1 && o.tasto<=MX_MAX_TASTO && typeof o.prima==="string" && typeof o.dopo==="string"; });
  }catch(e){}
  return {coda:coda, conflitti:[], sel:0, val:"", invio:false, ancora:false, msg:"", altro:null, timer:null, disegna:false};
}
function mxDi(s){ return s.mx || (s.mx=mxStato(s.id, s.uid)); }
function mxPersisti(s){
  try{
    var C=window.__cloud; if(C && C.user && (C.user()||{}).id!==s.uid) return;   /* uscito dall'account: non si riscrive niente */
    if(s.mx.coda.length) localStorage.setItem(mxChiave(s.id), JSON.stringify({uid:s.uid, coda:s.mx.coda}));
    else localStorage.removeItem(mxChiave(s.id));
  }catch(e){}
}
function mxBase(){ return schedaTestoSez("mixerini"); }
function mxTestoVisto(){ return SC ? mxApplica(mxBase(), mxDi(SC).coda) : ""; }
/* il palco che si ha davanti è di QUESTO progetto? (con più scene, quella aperta) */
function mxPalcoAperto(){
  try{ var C=window.__cloud; if(SC && C && C.currentId && C.currentId()===SC.id) return mxPalco(state.items); }catch(e){}
  return null;
}
function mxSolaLettura(){ return !SC || schedaSolaLettura(window.__projLocked===true, true); }   /* fuori rete si scrive: la coda aspetta */
function mxMetti(n, nome){
  var s=SC; if(!s||mxSolaLettura()) return;
  var mx=mxDi(s), ora=mxLeggi(mxTestoVisto()).tasti[n]||"";
  mx.coda=mxCoda(mx.coda, n, ora, mxPulito(nome));
  mx.conflitti=mx.conflitti.filter(function(c){ if(c.tasto!==n) return true; c.mio=mxPulito(nome); return mx.coda.some(function(o){ return o.tasto===n; }); });
  mxPersisti(s);
}
/* la sezione appena letta o scritta entra nella scheda in memoria */
function mxTieni(s, testo, versione){
  var z=s.sezioni.filter(function(x){ return x.sezione==="mixerini"; })[0];
  if(z){ z.testo=testo; z.versione=versione; } else s.sezioni=schedaOrdina(s.sezioni.concat([{sezione:"mixerini", testo:testo, versione:versione}]));
}
function mxFatto(s, mandate, testo, versione){
  var mx=s.mx;
  mxTieni(s, testo, versione);
  mandate.forEach(function(m){
    for(var i=mx.coda.length-1;i>=0;i--){
      var o=mx.coda[i]; if(o.tasto!==m.tasto || mx.conflitti.some(function(c){ return c.tasto===m.tasto; })) continue;
      if(o.dopo===m.dopo) mx.coda.splice(i,1); else o.prima=m.dopo;   /* nel frattempo si è scritto ancora */
    }
  });
  mx.invio=false; mx.msg=""; mxPersisti(s); schedaCopiaSalva(s);
  if(mx.ancora){ mx.ancora=false; mxSalva(0, s); }
  mxRidisegna(s);
}
/* prosegue anche se il pannello viene chiuso a metà; se intanto si è riaperto lo STESSO progetto, la coda è di quello nuovo */
function mxSalva(giro, di){
  var s=di||SC; if(!s||schedaSolaLettura(window.__projLocked===true, true)) return;
  var mx=mxDi(s);
  try{ clearTimeout(mx.timer); }catch(e){}
  var lasciato=function(){ return !!(SC && SC!==s && SC.id===s.id); };
  if(mx.invio){ mx.ancora=true; return; }
  var mandate=mx.coda.filter(function(o){ return !mx.conflitti.some(function(c){ return c.tasto===o.tasto; }); })
    .map(function(o){ return {tasto:o.tasto, prima:o.prima, dopo:o.dopo}; });
  if(!mandate.length) return;
  mx.invio=true;
  var fermo=function(msg){ mx.invio=false; mx.ancora=false; mx.msg=msg||""; mxRidisegna(s); };
  schedaRpc("scheda_leggi", {p_id:s.id, p_sezione:"mixerini"}, function(f, err){
    if(lasciato()) return;
    var z=(!err && f && f.ok===true && Array.isArray(f.sezioni) && f.sezioni[0])||null;
    if(!z){ fermo(err==="rete" ? "" : schedaErroreTesto(err||(f&&f.errore)||"vuota")); return; }
    var testo=String(z.testo||""), r=mxRiconcilia(testo, mandate);
    s.offline=false;
    r.conflitti.forEach(function(c){ mx.conflitti=mx.conflitti.filter(function(x){ return x.tasto!==c.tasto; }).concat([c]); });
    if(r.testo===testo){ mxFatto(s, mandate, testo, z.versione|0); return; }
    schedaRpc("scheda_aggiorna", {p_id:s.id, p_sezione:"mixerini", p_testo:r.testo, p_versione:z.versione|0}, function(d, err2){
      if(lasciato()) return;
      if(err2){ mxTieni(s, testo, z.versione|0); fermo(err2==="rete" ? "" : schedaErroreTesto(err2)); return; }
      var e=schedaEsito(d);
      if(e.tipo==="ok"){ mxFatto(s, mandate, r.testo, e.versione|0); return; }
      mxTieni(s, testo, z.versione|0);
      if(e.tipo==="conflitto"){ mx.invio=false; if((giro|0)<3) mxSalva((giro|0)+1, s); else fermo(uiT("scheda.nonSalvata")); return; }
      fermo(e.tipo==="forma" ? (e.elenco.join(" · ")||uiT("scheda.nonValida")) : uiT("scheda.nonSalvata"));
    });
  });
}
function mxScegli(n, chi){
  var s=SC; if(!s) return;
  var mx=mxDi(s), c=mx.conflitti.filter(function(x){ return x.tasto===n; })[0]; if(!c) return;
  mx.conflitti=mx.conflitti.filter(function(x){ return x!==c; });
  mx.coda=mx.coda.filter(function(o){
    if(o.tasto!==n) return true;
    if(chi!=="mio") return false;
    o.prima=c.suo; return o.dopo!==c.suo;
  });
  mxPersisti(s); mxRidisegna(s); mxSalva();
}
function mxPrepara(){
  var s=SC; if(!s||mxSolaLettura()) return;
  var M=mxLeggi(mxTestoVisto()), P=mxPalcoAperto(); if(!P || Object.keys(M.tasti).length) return;
  mxProposta(P, mxQuanti(M,P)).forEach(function(x){ mxMetti(x.tasto, x.nome); });
  mxRidisegna(s); mxSalva();
}
/* «Da un altro concerto»: si copiano i tasti; le righe personali di questo concerto restano */
function mxCopiaDa(testo){
  var s=SC; if(!s||mxSolaLettura()) return;
  var mio=mxLeggi(mxTestoVisto()).tasti, suo=mxLeggi(testo).tasti, tutti={};
  Object.keys(mio).concat(Object.keys(suo)).forEach(function(n){ tutti[n]=1; });
  Object.keys(tutti).forEach(function(n){ mxMetti(+n, suo[n]||""); });
  mxDi(s).altro=null; mxRidisegna(s); mxSalva();
}
function mxAltroApri(){
  var s=SC; if(!s) return;
  var mx=mxDi(s), C=window.__cloud; mx.altro={elenco:null}; mx.sel=0; mxRidisegna(s);
  if(!C||!C.elencoProgetti){ mx.altro={elenco:[], errore:true}; mxRidisegna(s); return; }
  C.elencoProgetti(function(lista){
    if(SC!==s||!mx.altro) return;
    mx.altro={elenco:(lista||[]).filter(function(p){ return p.id!==s.id; }), errore:!lista}; mxRidisegna(s);
  });
}
function mxAltroScegli(id){
  var s=SC, mx=s&&s.mx; if(!mx||!mx.altro) return;
  var p=(mx.altro.elenco||[]).filter(function(x){ return x.id===id; })[0]; if(!p) return;
  mx.altro.scelto={id:id, titolo:p.title, testo:null}; mxRidisegna(s);
  schedaRpc("scheda_leggi", {p_id:id, p_sezione:"mixerini"}, function(f, err){
    if(SC!==s||!mx.altro||!mx.altro.scelto||mx.altro.scelto.id!==id) return;
    var z=(!err && f && f.ok===true && f.sezioni && f.sezioni[0])||null;
    if(!z) mx.altro.scelto.errore=schedaErroreTesto(err||"vuota"); else mx.altro.scelto.testo=String(z.testo||"");
    mxRidisegna(s);
  });
}

/* ── la vista (solo testo HTML) ── */
function mxBtn(az, testo, cls, extra){ return '<button type="button" class="'+cls+'" data-mx="'+az+'"'+(extra||"")+'>'+schedaEsc(testo)+'</button>'; }
function mxStatoHtml(mx){
  var t=mx.coda.length ? uiT("mx.daSalvare") : uiT("mx.salvato");
  return '<span class="mx-stato'+(mx.coda.length?" da":"")+'" role="status">'+schedaEsc((mx.coda.length?"":"✓ ")+t)+'</span>';
}
function mxFrase(a, M){
  var F={batteria:uiT("mx.fonte.batteria"), basso:uiT("mx.fonte.basso"), chitarra:uiT("mx.fonte.chitarra"), tastiere:uiT("mx.fonte.tastiere")};
  var parole=(a.parole||[]).map(function(p){ return F[p]; }).join(" + ");
  var t=a.tipo==="ritmica" ? uiT("mx.av.ritmica",{n:a.tasto, f:parole}) : a.tipo==="vocalist" ? uiT("mx.av.vocalist",{n:a.tasto, q:a.numeri.length})
    : a.tipo==="vocimix" ? uiT("mx.av.vocimix",{n:a.tasto, x:M.tasti[a.tasto]}) : a.tipo==="manca_voci" ? uiT("mx.av.voci") : uiT("mx.av.archi");
  return t+(a.libero && mxSepara(M,a) ? " "+uiT("mx.av.libero",{n:a.libero}) : "");
}
function mxAvvisiHtml(M, tot, P, sola){
  return mxAvvisi(M, tot, P).map(function(a){
    return '<div class="mx-av"><span>'+schedaEsc(mxFrase(a,M))+'</span>'+(!sola && a.tasto && mxSepara(M,a) ? mxBtn("separa",uiT("mx.separa"),"sc-b mx-sep",' data-n="'+a.tasto+'"') : "")+'</div>';
  }).join("");
}
var MX_SUGGERITI=["CLICK","SEQUENZE","STRUMENTI","DIRETTORE","VOCI SOLI","ARCHI","PERCUSSIONI","CORO","AMBIENTE"];
function mxSuggHtml(M){
  var usati=Object.keys(M.tasti).map(function(n){ return M.tasti[n].toUpperCase(); }).join("|");
  return MX_SUGGERITI.filter(function(x){ return usati.indexOf(x)<0; }).slice(0,4).map(function(x){ return mxBtn("sugg",x,"mx-sg",' data-v="'+x+'"'); }).join("");
}
function mxTastoTesto(n, M, mx){ return n===mx.sel ? mx.val : (M.tasti[n]||""); }
function mxAltroHtml(a){
  var h='<div class="mx-altro"><div class="mx-riga"><b>'+schedaEsc(uiT("mx.altro"))+'</b>'+mxBtn("altro-chiudi",uiT("scheda.annulla"),"mx-lnk")+'</div>';
  if(a.scelto){
    var x=a.scelto;
    if(x.errore) return h+'<p class="sc-vuota">'+schedaEsc(x.errore)+'</p></div>';
    if(x.testo===null) return h+'<p class="sc-vuota">'+schedaEsc(uiT("scheda.carico"))+'</p></div>';
    var M=mxLeggi(x.testo), n=Object.keys(M.tasti).map(Number).sort(function(u,w){ return u-w; });
    h+='<p class="mx-tit">'+schedaEsc(x.titolo||uiT("mx.senzaTitolo"))+'</p>';
    if(!n.length) return h+'<p class="sc-vuota">'+schedaEsc(uiT("mx.nessunaMappa"))+'</p></div>';
    return h+'<ol class="mx-ante">'+n.map(function(k){ return '<li><i>'+k+'</i> '+schedaEsc(M.tasti[k])+'</li>'; }).join("")+'</ol>'+mxBtn("usa",uiT("mx.usa"),"sc-b sc-pri",' data-id="'+schedaEsc(x.id)+'"')+'</div>';
  }
  if(!a.elenco) return h+'<p class="sc-vuota">'+schedaEsc(uiT("scheda.carico"))+'</p></div>';
  if(!a.elenco.length) return h+'<p class="sc-vuota">'+schedaEsc(a.errore?uiT("scheda.serveRete"):uiT("mx.nessunAltro"))+'</p></div>';
  return h+'<div class="mx-prog">'+a.elenco.map(function(p){ return mxBtn("scegli",p.title||uiT("mx.senzaTitolo"),"mx-pr",' data-id="'+schedaEsc(p.id)+'"'); }).join("")+'</div></div>';
}
function mxHtml(s, sola){
  var mx=mxDi(s); if(mx.altro && !sola) return '<div class="mx">'+mxAltroHtml(mx.altro)+'</div>';
  if(mx.st && mx.st.aperto) return '<div class="mx">'+mxStrisceHtml(s)+'</div>';
  var M=mxLeggi(mxApplica(schedaTestoSez("mixerini"), mx.coda)), P=mxPalcoAperto(), tot=mxQuanti(M,P), vuota=!Object.keys(M.tasti).length;
  if(sola) mx.sel=0;
  var h='<div class="mx'+(mx.sel?" scrive":"")+'">';
  var modello=(P&&P.modello) || (M.modello&&M.modello.nome) || "";
  h+='<div class="mx-riga mx-info"><span>'+(modello?'<b>'+schedaEsc(modello)+'</b> · ':'')+schedaEsc(uiT("mx.tasti",{n:tot}))+'</span>'+(sola?'':mxBtn("altro",uiT("mx.altro"),"mx-lnk"))+'</div>';
  if(mx.msg) h+='<div class="sc-av sc-err" role="alert">'+schedaEsc(mx.msg)+'</div>';
  h+=mx.conflitti.map(function(c){
    return '<div class="sc-av sc-conf" role="alert"><span>'+schedaEsc(uiT("mx.conflitto",{n:c.tasto, s:c.suo||uiT("mx.libero"), m:c.mio||uiT("mx.libero")}))+'</span><div class="sc-azr">'+
      mxBtn("mio",uiT("scheda.tieniIl"),"sc-b sc-pri",' data-n="'+c.tasto+'"')+mxBtn("suo",uiT("scheda.prendiNuovo"),"sc-b sc-ghost",' data-n="'+c.tasto+'"')+'</div></div>';
  }).join("");
  var conSep={}; mxAvvisi(M,tot,P).forEach(function(a){ if(a.tasto) conSep[a.tasto]=1; });
  var tasti="";
  for(var n=1;n<=tot;n++){
    var x=mxTastoTesto(n,M,mx);
    tasti+='<button type="button" class="mx-k'+(x?"":" v")+(mx.sel===n?" on":"")+(conSep[n]?" w":"")+'" data-mx="tasto" data-n="'+n+'"'+(sola?" disabled":"")+' aria-pressed="'+(mx.sel===n)+'"><i>'+n+'</i><span>'+schedaEsc(x||(mx.sel===n?"":uiT("mx.libero")))+'</span></button>';
  }
  h+='<div class="mx-tasti" style="--mx-r:'+Math.ceil(tot/2)+'">'+tasti+'</div>';
  if(mx.sel) h+='<div class="mx-ed"><div class="mx-c"><span class="mx-n">'+mx.sel+'</span><input type="text" class="mx-in" maxlength="24" value="'+schedaEsc(mx.val)+'" aria-label="'+schedaEsc(uiT("mx.cosa",{n:mx.sel}))+'" autocomplete="off" spellcheck="false" autocapitalize="characters" enterkeyhint="next">'+
    mxBtn("avanti",uiT("mx.avanti"),"sc-b sc-pri")+mxBtn("fine",uiT("mx.fine"),"sc-b sc-ghost")+'</div><div class="mx-sug">'+mxSuggHtml(M)+'</div></div>';
  h+='<div class="mx-resto">';
  if(vuota && !sola && P && mxProposta(P,tot).length) h+='<div class="mx-av"><span>'+schedaEsc(uiT("mx.vuota"))+'</span>'+mxBtn("prepara",uiT("mx.prepara"),"sc-b sc-pri")+'</div>';
  h+='<div class="mx-avvisi">'+mxAvvisiHtml(M,tot,P,sola)+'</div>';
  if(P && P.mixer){
    var chi=P.nomi.concat(P.senzaNome ? [uiT("mx.senzaNome",{n:P.senzaNome})] : []).join(", ");
    h+='<div class="mx-chi"><div class="mx-riga"><b>'+schedaEsc(uiT("mx.chi"))+'</b><small>'+schedaEsc(uiT("mx.dalPalco",{n:P.mixer}))+'</small></div><p>'+schedaEsc(chi)+'</p></div>';
  }
  h+=M.persone.map(function(p){
    var via=!!(P && !P.senzaNome && !P.nomi.some(function(x){ return x.toLowerCase()===p.chi.toLowerCase(); }));
    return '<div class="mx-per'+(via?" via":"")+'"><b>'+schedaEsc(p.chi)+'</b><span>'+schedaEsc(p.nota)+(via?(p.nota?" · ":"")+schedaEsc(uiT("mx.nonSulPalco")):"")+'</span><em>'+schedaEsc(uiT("mx.tastiDi",{t:p.tasti}))+'</em></div>';
  }).join("");
  if(M.altre.length) h+='<details class="mx-altre"><summary>'+schedaEsc(uiT("mx.altreRighe",{n:M.altre.length}))+'</summary>'+M.altre.map(function(r){ return '<div>'+schedaEsc((schedaCelle(r)||[r]).filter(Boolean).join(" · "))+'</div>'; }).join("")+'</details>';
  if(!vuota || M.persone.length) h+='<div class="mx-az">'+mxBtn("copia",uiT("mx.copia"),"sc-b sc-ghost")+(vuota?'':mxBtn("st-apri",uiT("mx.st.apri"),"sc-b sc-ghost"))+'</div>';
  return h+'</div></div>';
}
/* in «Produzione»: a tutta larghezza il riquadro intero; sul telefono una riga che apre la vista */
function mxIngresso(s, sola, largo){
  var mx=mxDi(s), M=mxLeggi(mxApplica(schedaTestoSez("mixerini"), mx.coda)), P=mxPalcoAperto(), q=Object.keys(M.tasti).length;
  if(largo && (q || M.persone.length || mx.sel || mx.altro || (mx.st&&mx.st.aperto) || mx.coda.length || (P&&P.mixer)))
    return '<div class="pp-bl mx-card"><div class="pp-h">'+schedaEsc(uiT("mx.titolo"))+mxStatoHtml(mx)+'</div>'+mxHtml(s, sola)+'</div>';
  return '<button type="button" class="mx-apri" data-mx="apri"><b>'+schedaEsc(uiT("mx.titolo"))+'</b><span>'+schedaEsc(q?uiT("mx.assegnati",{n:q}):P&&P.mixer?uiT("mx.dalPalco",{n:P.mixer}):"")+(mx.coda.length?" · "+schedaEsc(uiT("mx.daSalvare")):"")+'</span><i aria-hidden="true">›</i></button>';
}

/* ── il DOM ── */
function mxOv(){ return document.getElementById("schedaOv"); }
function mxCampo(){ var ov=mxOv(); return ov&&ov.querySelector ? ov.querySelector(".mx-in") : null; }
/* ridisegna; se si sta scrivendo aggiorna solo ciò che cambia: togliere la casella a fuoco chiuderebbe la tastiera del telefono */
function mxRidisegna(s){
  if(SC!==s) return;
  var ov=mxOv(), c=mxCampo();
  if(premutaAspetta(ov, "mx", function(){ mxRidisegna(s); })) return;   /* mai sotto il dito: il clic andrebbe perso */
  if(c && document.activeElement===c && s.mx.sel && !s.mx.altro){ mxInPosto(s); return; }
  s.mx.disegna=true; try{ schedaDisegna(); }finally{ s.mx.disegna=false; }
}
function mxInPosto(s){
  var ov=mxOv(), mx=s.mx; if(!ov||!ov.querySelectorAll) return;
  var M=mxLeggi(mxTestoVisto()), P=mxPalcoAperto(), tot=mxQuanti(M,P), conSep={};
  mxAvvisi(M,tot,P).forEach(function(a){ if(a.tasto) conSep[a.tasto]=1; });
  var k=ov.querySelectorAll(".mx-k");
  for(var i=0;i<k.length;i++){
    var n=+k[i].getAttribute("data-n"), x=mxTastoTesto(n,M,mx), sp=k[i].querySelector("span");
    k[i].className="mx-k"+(x?"":" v")+(mx.sel===n?" on":"")+(conSep[n]?" w":""); k[i].setAttribute("aria-pressed", mx.sel===n?"true":"false");
    if(sp) sp.textContent=x||(mx.sel===n?"":uiT("mx.libero"));
  }
  var num=ov.querySelector(".mx-n"); if(num) num.textContent=String(mx.sel);
  var sg=ov.querySelector(".mx-sug"); if(sg) sg.innerHTML=mxSuggHtml(M);
  var av=ov.querySelector(".mx-avvisi"); if(av) av.innerHTML=mxAvvisiHtml(M,tot,P,false);
  var st=ov.querySelector(".mx-stato"); if(st) st.outerHTML=mxStatoHtml(mx);
}
/* il tasto scelto resta sopra la casella, anche con la tastiera del telefono aperta */
function mxVedi(){
  var ov=mxOv(); if(!SC||!SC.mx||!SC.mx.sel||!ov||!ov.querySelector) return;
  var c=ov.querySelector(".sc-body"), k=ov.querySelector(".mx-k.on"), ed=ov.querySelector(".mx-ed");
  if(!c||!k||!ed||!k.getBoundingClientRect) return;
  var sotto=k.getBoundingClientRect().bottom-ed.getBoundingClientRect().top;
  if(sotto>0 && getComputedStyle(ed).position==="sticky") c.scrollTop+=sotto+2;
}
function mxSeleziona(n){
  var s=SC; if(!s||mxSolaLettura()) return;
  var mx=mxDi(s), M=mxLeggi(mxTestoVisto()), c=mxCampo();
  mx.sel=n; mx.val=M.tasti[n]||"";
  if(c){ c.value=mx.val; c.setAttribute("aria-label", uiT("mx.cosa",{n:n})); mxInPosto(s); }
  else mxRidisegna(s);
  c=mxCampo(); if(c){ try{ c.focus({preventScroll:true}); c.select(); }catch(e){} }
  mxVedi();
  mxSalva();
}
function mxChiudiEditor(){
  var s=SC; if(!s||!s.mx) return;
  var c=mxCampo(); s.mx.sel=0; if(c) c.blur();
  s.mx.disegna=true; try{ schedaDisegna(); }finally{ s.mx.disegna=false; }
  mxSalva();
}
function mxDigita(v){
  var s=SC; if(!s||!s.mx||!s.mx.sel) return;
  s.mx.val=v; mxMetti(s.mx.sel, v); mxInPosto(s);
  try{ clearTimeout(s.mx.timer); s.mx.timer=setTimeout(function(){ mxSalva(); }, 2500); }catch(e){}
}
function mxAvanti(){
  var s=SC; if(!s||!s.mx||!s.mx.sel) return;
  var M=mxLeggi(mxTestoVisto());
  if(s.mx.sel<mxQuanti(M,mxPalcoAperto())) mxSeleziona(s.mx.sel+1); else mxChiudiEditor();
}
function mxCopia(){
  var t=mxTesto(mxLeggi(mxTestoVisto()), SC&&SC.titolo);
  var fatto=function(){ try{ window.__toast&&window.__toast(uiT("mx.copiato")); }catch(e){} };
  var no=function(){ try{ window.__toast&&window.__toast(uiT("mx.nonCopiato")); }catch(e){} };
  try{ navigator.clipboard.writeText(t).then(fatto, no); }catch(e){ no(); }
}
function mxClic(b){
  var s=SC; if(!s) return;
  var a=b.getAttribute("data-mx"), n=parseInt(b.getAttribute("data-n"),10);
  if(a==="apri"){ s.vista="mx"; mxDi(s); mxRidisegna(s); mxSalva(); }
  else if(a==="indietro"){ mxDi(s).sel=0; s.mx.altro=null; if(s.mx.st) s.mx.st.aperto=false; s.vista="lista"; mxSalva(); schedaDisegna(); }
  else if(a==="tasto") mxSeleziona(n);
  else if(a==="avanti") mxAvanti();
  else if(a==="fine") mxChiudiEditor();
  else if(a==="sugg"){ var c=mxCampo(), v=b.getAttribute("data-v"); if(c){ c.value=v; mxDigita(v); c.focus(); } }
  else if(a==="separa"){ var M=mxLeggi(mxTestoVisto()), av=mxAvvisi(M, mxQuanti(M,mxPalcoAperto()), {}).filter(function(x){ return x.tasto===n; })[0], mod=av&&mxSepara(M,av);
    if(mod){ mod.forEach(function(x){ mxMetti(x.tasto, x.nome); }); mxDi(s).sel=0; mxRidisegna(s); mxSalva(); } }
  else if(a==="prepara") mxPrepara();
  else if(a==="altro") mxAltroApri();
  else if(a==="altro-chiudi"){ mxDi(s).altro=null; mxRidisegna(s); }
  else if(a==="scegli") mxAltroScegli(b.getAttribute("data-id"));
  else if(a==="usa"){ var x=s.mx.altro&&s.mx.altro.scelto; if(x&&typeof x.testo==="string") mxCopiaDa(x.testo); }
  else if(a==="mio"||a==="suo") mxScegli(n, a);
  else if(a==="copia") mxCopia();
  else if(a==="st-apri") mxStrisceApri();
  else if(a==="st-chiudi") mxStrisceChiudi();
  else if(a==="st-pdf") mxStrisceScarica();
}
/* true = il tasto era per la casella dei mixerini */
function mxTasto(e){
  if(!e.target||!e.target.classList||!e.target.classList.contains("mx-in")) return false;
  if(e.key==="Enter"){ e.preventDefault(); mxAvanti(); return true; }
  if(e.key==="Escape"){ e.preventDefault(); e.stopPropagation(); mxChiudiEditor(); return true; }
  return false;
}
function mxAscolta(ov){
  ov.addEventListener("focusout", function(e){ if(e.target&&e.target.classList&&e.target.classList.contains("mx-in") && SC&&SC.mx&&!SC.mx.disegna) mxSalva(); });
  /* la tastiera che si apre abbassa la finestra: dopo che il pannello si è adattato (schedaTastiera) */
  var poi=function(){ setTimeout(mxVedi, 60); };
  window.addEventListener("resize", poi);
  if(window.visualViewport && window.visualViewport.addEventListener) window.visualViewport.addEventListener("resize", poi);
  ov.addEventListener("change", function(e){ var k=e.target&&e.target.getAttribute&&e.target.getAttribute("data-st"); if(k) mxStrisceCampo(k, e.target.value); });
  window.addEventListener("online", function(){ mxSalva(); });
  window.addEventListener("pagehide", function(){ mxSalva(); });
  /* dal campo Mixerini al pannello delle proprietà: la mappa si apre da un mixerino disegnato */
  var b=document.getElementById("pMxApri"); if(b) b.addEventListener("click", mxApriDaPalco);
}
/* dal palco, toccando un mixerino: a tutta larghezza il riquadro è già in cima a «Produzione», sul telefono si apre la vista */
function mxApriDaPalco(){
  schedaApri(); if(!SC) return;
  if(!schedaPieno()){ SC.vista="mx"; SC.foglio=null; }
  mxDi(SC); mxRidisegna(SC);
}
