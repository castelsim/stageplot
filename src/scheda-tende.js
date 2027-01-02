/* PRODUZIONE IN UNA PAGINA (30/12/2026): a sinistra la Giornata, a destra una tendina per sezione.
   Qui si decide solo che cosa si vede a schermo: il testo della scheda, i PDF e gli strumenti MCP non cambiano.
   ?produzione=vecchia torna alla pagina di prima (scheda-giornata.js). */
var TENDE_ORDINE=["logistica","contatti","pasti","organico","scaletta","mixerini","materiali","note","info","post_concerto"];

/* ── LE REGOLE DEL TESTO A SCHERMO ── */
/* un contatto senza il numero lascia virgole, punti e parentesi orfani: si ripuliscono e si divide nome e resto */
/* si toglie proprio il numero di «Chiama», non il primo gruppo di cifre («dalle 14.00-18.00, 347…»); il segno dice dov'era */
function tendeNumeroVia(testo){
  var t=String(testo==null?"":testo), tel=pianoTel(t), re=/\+?\d(?:[ .\-]?\d){7,14}(?!\d)/g, m;
  while(tel && (m=re.exec(t))) if(m[0].replace(/[^\d+]/g,"")===tel) return t.slice(0,m.index)+"\u0001"+t.slice(m.index+m[0].length).replace(/^\/\d{1,3}(?!\d)/,"");   /* «…456/7» */
  return t;
}
function tendeTaglia(x){ return String(x).replace(/^[\s,;·—–-]+|[\s,;·—–-]+$/g,"").replace(/\s{2,}/g," "); }
/* i segni rimasti orfani quando si toglie un numero (schermo E fogli): si toccano solo virgole, trattini e parentesi vuote, mai una parola */
function tendePunteggiatura(testo){
  var t=String(testo==null?"":testo);
  t=t.replace(/[\s,;·—–]+(?=\))/g,"").replace(/\(\s*\)/g,"");
  t=t.replace(/\s*(?:[,;·—–]|-(?=\s|$))(?:\s*(?:[,;·—–]|-(?=\s|$)))+\s*/g, function(m){ return m.indexOf("·")>=0 ? " · " : /[—–]/.test(m) ? " — " : ", "; });
  return tendeTaglia(t);
}
function tendeContatto(testo){
  var t=String(testo==null?"":testo);
  /* «tel.» e «cell» vanno via solo se sono rimaste senza numero: accanto a quello tolto, o da sole fra due segni. «Non risponde al telefono» resta. */
  t=t.replace(/(?:\b(?:tel|telefono|cell|cellulare)\b\.?\s*:?\s*)?\u0001/gi,"");
  t=t.replace(/(^|[,;·—–(]\s*)(?:tel|telefono|cell|cellulare)\b\.?\s*:?\s*(?=$|[,;·—–)])/gi,"$1");
  t=tendePunteggiatura(t);
  var aperte=0, pari="", i, c;
  for(i=0;i<t.length;i++){ c=t.charAt(i); if(c==="(") aperte++; else if(c===")"){ if(!aperte) continue; aperte--; } pari+=c; }
  var m=/^([^·—–(,;]*[^·—–(,;\s])\s*(?:[·—–,;]|(\())\s*([\s\S]*)$/.exec(pari);
  if(!m) return {nome:pari, resto:""};
  return {nome:m[1], resto:tendeTaglia(m[2] ? m[3].replace(")","") : m[3])};
}
/* «da chiarire» via dal testo, ma non quando lascerebbe una parola appesa dopo un'altra frase («… a mano. Permesso») */
function tendeSenzaAppese(testo){
  var orig=String(testo==null?"":testo), tolto=pianoTogli(orig);
  if(tolto===orig) return orig;
  var m=new RegExp(PIANO_RE_TAG.source,"i").exec(orig); if(!m) return tolto;
  var prima=orig.slice(0,m.index), taglio=prima.search(/[.;!?]\s+(?=[^.;!?]*$)/);
  if(taglio<0) return tolto;
  var coda=prima.slice(taglio+1).replace(/[\s,;:(—–-]+$/,"").trim();
  return (coda && coda.split(/\s+/).length<=3 && !/\d/.test(coda)) ? orig : tolto;
}
/* nei Pasti le righe «# …» e «## …» sono i titoli del documento incollato, non voci */
function tendeTitoloPasti(v){
  var et=String((v&&v.etichetta)||""), t=String((v&&v.testo)||""), m;
  if(et){ m=/^#{1,6}\s*(.*)$/.exec(et); return m ? {etichetta:m[1]} : null; }
  m=/^(#{1,6})\s+(.*)$/.exec(t); if(!m) return null;
  /* si nasconde solo il titolo del documento («Pasti», «Pasti del concerto di…»): «Pasti non previsti» dice qualcosa e resta */
  if(m[1].length===1 && /^(pasti|meals)(\s+(del|dell['’]|della|of the)\s*(concerto|evento|serata|concert|event)(\s+(di|del|of)\s+[a-zà-ÿ]+)?)?\s*$/i.test(m[2]) && v.stato!=="da_chiarire") return {nascondi:true};
  return {sotto:m[2]};
}
/* le righe di tabella (o tutte le altre) di un testo: ciò che le voci e il riquadro dei mixerini non sanno mostrare si legge sotto, impaginato */
function tendeSoloTabelle(testo){ return String(testo||"").split("\n").filter(function(r){ return r.trim().charAt(0)==="|"; }).join("\n"); }
function tendeSenzaTabelle(testo){ return String(testo||"").split("\n").filter(function(r){ return r.trim().charAt(0)!=="|"; }).join("\n"); }
function tendeMd(testo){ return schedaVuota(testo) ? "" : '<div class="sc-md">'+schedaMdHtml(testo)+'</div>'; }
function tendeTabella(testo){
  var r=String(testo||"").split("\n").map(function(x){ return x.trim(); }).filter(function(x){ return x.charAt(0)==="|"; });
  if(r.length<2) return null;
  var celle=function(x){ return x.replace(/^\||\|$/g,"").split("|").map(function(c){ return c.trim(); }); };
  return {colonne:celle(r[0]).map(pianoPiega), righe:r.slice(1).filter(function(x){ return !/^\|[\s:|-]+\|?$/.test(x); }).map(celle)};
}
/* ciò che può stare nella riga di riassunto: niente telefoni, targhe, importi o note private (lo stesso riconoscimento di «Esporta») */
function tendeDicibile(t){ return !!t && !esportaSegno(t) && !esportaExtra(t) && !esportaIncerto(t); }
/* il giudizio si dà sulla riga INTERA, prima di tagliarla: «Tizio 1.500, netti» non diventa «Tizio 1.500» */
function tendeRigaDicibile(t){ var x=String(pianoTogli(String(t==null?"":t))).trim(); return !x || tendeDicibile(x); }
function tendePrimo(t){ return String(pianoTogli(String(t||""))).replace(/^\s*(?:[-*•]\s+|#{1,6}\s*)/,"").split(/[,;]|\.(?=\s|$)|\s[—–·]\s/)[0].trim(); }
function tendeRighe(testo){ return String(testo||"").split("\n").filter(function(x){ var r=x.trim(); return r && !/^\|[\s:|-]+\|?$/.test(r); }).length; }
/* Il riassunto di una tendina chiusa: solo pezzi presi dal testo; se non c'è niente da dire, quante righe. */
function tendeRiassunto(k, d){
  var testo=String((d&&d.testo)||""), m=(d&&d.m)||{}, tab=tendeTabella(testo), out=[];
  var conta=function(n){ return n ? uiT("tende.righe",{n:n}) : ""; };
  var unisci=function(l, quante){ var vis=l.slice(0,quante||3); return vis.join(" · ")+(l.length>vis.length?" · +"+(l.length-vis.length):""); };
  if(k==="materiali") return unisci(((d&&d.materiali)||[]).map(function(r){ return (r.n===""||r.n==null) ? r.nome : r.nome+" "+r.n; }), 4);
  if(schedaVuota(testo)) return "";
  if(k==="logistica"){
    (m.luogo||[]).forEach(function(v){
      if(/targ|telefon|cell|iban|compens|document/i.test(v.etichetta)) return;
      var p=tendePrimo(v.testo); if(!p || !tendeRigaDicibile((v.etichetta?v.etichetta+": ":"")+v.testo)) return;
      var x=(v.etichetta?v.etichetta+": ":"")+p;
      if(tendeDicibile(p) && tendeDicibile(x)) out.push(x);
    });
    return out.length ? out.slice(0,2).join(" · ") : conta((m.luogo||[]).length);
  }
  if(k==="contatti"){
    (m.contatti||[]).forEach(function(v){
      var n=tendeContatto(pianoTogli(tendeNumeroVia(v.testo))).nome;
      if(n && !/\d{5}/.test(n) && tendeDicibile(n)) out.push(n);
    });
    return out.length ? unisci(out) : conta((m.contatti||[]).length);
  }
  if(k==="pasti"){
    var righe=(m.pasti||[]).filter(function(v){ return !tendeTitoloPasti(v); }), altre=[];
    righe.forEach(function(v){
      var q=giornataLetto(v), p=giornataPasto(q), n=v.letto && q.etichetta==="Pasto" ? uiT("foglio.pasto") : q.etichetta||tendePrimo(q.testo);
      if(!n || !tendeDicibile(n) || (!q.etichetta && !tendeRigaDicibile(q.testo))) return;
      /* con un prezzo o un dubbio nella riga non è un orario «da giornata», ma l'ora che la apre si può dire */
      var h=p ? p.ora : (/^\s*(?:(?:alle(?: ore)?|ore)\s+)?((?:[01]?\d|2[0-3]):[0-5]\d)(?![\d:])/i.exec(String(q.testo))||[])[1];
      if(h) out.push(n.indexOf(h)===0 ? n : n+" "+h); else altre.push(n);   /* «19:00 …» non ripete l'ora */
    });
    return out.length ? unisci(out) : altre.length ? unisci(altre,2) : conta(righe.length);
  }
  if(tab && (k==="organico" || k==="scaletta" || k==="mixerini")){
    var col=function(re){ for(var i=0;i<tab.colonne.length;i++) if(re.test(tab.colonne[i])) return i; return -1; };
    if(k==="organico"){
      var iN=col(/^nome|^name/), senza=iN<0 ? 0 : tab.righe.filter(function(r){ return !r[iN] || pianoStatoPiano(r[iN])==="da_chiarire"; }).length;
      return uiT("tende.persone",{n:tab.righe.length})+(senza?" · "+uiT("tende.senzaNome",{n:senza}):"");
    }
    if(k==="scaletta"){
      var iT=col(/^titol|^title/), primo=(iT>=0 && tab.righe[0]) ? tab.righe[0][iT] : "";
      return uiT("tende.scaletta",{n:tab.righe.length})+(primo && tendeDicibile(primo) ? " · "+uiT("tende.apre",{t:primo}) : "");
    }
    tab.righe.forEach(function(r){ var x=(r[0]+" "+(r[1]||"")).trim(); if(tendeDicibile(r[0]) && r.every(tendeRigaDicibile)) out.push(x); });
    return out.length ? unisci(out,2) : conta(tab.righe.length);
  }
  if(k==="info"){
    var voci=pianoVoci(testo);
    [/^data$|^date$/i, /^ora$|^time$/i, /^luogo$|^venue$/i].forEach(function(re){
      var v=voci.filter(function(x){ return re.test(x.etichetta); })[0], p=(v && tendeRigaDicibile(v.testo)) ? tendePrimo(v.testo) : "";
      if(p && tendeDicibile(p)) out.push(p);
    });
    if(out.length) return out.join(" · ");
  }
  var prima=testo.split("\n").filter(function(x){ return x.trim().charAt(0)!=="|" && tendeRigaDicibile(x); }).map(tendePrimo).filter(function(x){ return x.charAt(0)!=="|" && tendeDicibile(x); })[0];
  return prima || conta(tendeRighe(testo));
}
/* le righe ancora aperte di una sezione senza voci proprie (organico, scaletta, note…): quante sono e quali */
/* In scaletta valgono solo i segni di chi scrive: un titolo col punto di domanda, o «Proposta», non sono cose da chiarire. */
function tendeAperte(testo, sezione){
  var out=[], testa=null, n=0, inTab=0, titoli={}, scaletta=sezione==="scaletta";
  /* parole intere: «Football» non contiene «tba»; il corsivo («_tba_») sì (senza lookbehind: i Safari vecchi non lo leggono) */
  var segno=function(x){ return new RegExp("(?:^|[^a-zà-ÿ0-9])(?:"+PIANO_RE_TAG.source+")(?![a-zà-ÿ0-9])","i").test(x); };
  /* in una cella del titolo serve un segno di chi scrive, o un titolo che è esso stesso un dubbio («?», «A oppure B?») */
  var titoloAperto=function(x){ var t=x.trim(); return segno(t) || /^\?+$/.test(t) || /\boppure\b.*\?$/i.test(t) || /^(titolo|brano|title|song)\b.*(non ancora|\?)/i.test(t); };
  var celle=function(r){ return r.replace(/^\||\|$/g,"").split("|"); };
  var apertaRiga=function(r){
    if(!scaletta) return pianoStatoPiano(r)==="da_chiarire";
    return pianoStato("| "+celle(r).map(function(c,i){ return !titoli[i] ? c.trim() : titoloAperto(c) ? "da chiarire" : "x"; }).join(" | ")+" |")==="da_chiarire";
  };
  String(testo||"").split("\n").forEach(function(x){
    var r=x.trim();
    if(r.charAt(0)==="|"){
      inTab++;
      if(inTab===1){ testa=[x]; titoli={}; celle(r).forEach(function(c,i){ if(/titol|title|bran[oi]|canzon|song/.test(pianoPiega(c))) titoli[i]=true; }); return; }
      if(/^\|[\s:|-]+\|?$/.test(r)){ if(testa) testa.push(x); return; }
      if(apertaRiga(r)){ if(testa){ out=out.concat(testa); testa=null; } out.push(x); n++; }
      return;
    }
    inTab=0; testa=null;
    if(r && !/^#/.test(r) && (scaletta ? segno(r) : pianoStatoPiano(r)==="da_chiarire")){ out.push("", x); n++; }
  });
  return {n:n, testo:out.join("\n")};
}

/* ── LE TENDINE APERTE: un numero per progetto, in una sola chiave corta; se non si può scrivere, pazienza ── */
var TENDE_BIT=TENDE_ORDINE.concat("convocazioni");
var TENDE_CHIAVE="stageplot_v1_tende";   /* comincia con «stageplot_v1_»: all'uscita dall'account si cancella */
function tendeCassa(){ try{ return String(localStorage.getItem(TENDE_CHIAVE)||"").split(",").filter(Boolean); }catch(e){ return []; } }
function tendeApertiLeggi(id){
  var k=String(id||"").slice(0,8), o={};
  tendeCassa().forEach(function(v){
    var p=v.split(":"); if(p[0]!==k) return;
    var m=parseInt(p[1],36)||0;
    TENDE_BIT.forEach(function(s,i){ if(m&(1<<i)) o[s]=true; });
  });
  return o;
}
function tendeApertiSalva(id, aperte){
  var k=String(id||"").slice(0,8), m=0;
  TENDE_BIT.forEach(function(s,i){ if(aperte && aperte[s]) m|=(1<<i); });
  var l=tendeCassa().filter(function(v){ return v.split(":")[0]!==k; });
  if(m) l.unshift(k+":"+m.toString(36));
  l=l.slice(0,20);
  try{ if(l.length) localStorage.setItem(TENDE_CHIAVE, l.join(",")); else localStorage.removeItem(TENDE_CHIAVE); }catch(e){}
}

/* ── LA PAGINA ── */
/* la riga già chiesta sta solo fra le attese: non si conta due volte */
function tendeVociVisibili(voci, q){
  if(!q) return voci;
  return voci.filter(function(x){
    if(x.tieni) return true;
    var su=function(r){ return pianoStessaRiga(r, x); };
    if(q.attesa.some(su)) return false;
    return q.righe.some(su) || !q.coperte.some(su);
  });
}
function tendeIcone(k, z, sola, nome){
  return (sola||(z&&z.spazio)?"":schedaIco("mod",SCHEDA_ICO_MOD,uiT("scheda.modificaSez",{s:nome}),' data-s="'+schedaEsc(k)+'"'))+
    schedaIco("cron",SCHEDA_ICO_CRON,uiT("scheda.cronologia")+" · "+nome,' data-s="'+schedaEsc(k)+'"');
}
function tendeConto(k, n){ return n ? '<span class="pp-k pu-n" data-s="'+schedaEsc(k)+'" data-n="'+n+'">'+schedaEsc(uiT("scheda.piano.daChiarireN",{n:n}))+'</span>' : ""; }
/* quante righe aperte per tendina e in tutto: la pagina Produzione e il connettore contano qui (scheda-conto.js è generato da queste righe) */
function tendeSomma(sezioni, m, voci){
  var sez={}; (sezioni||[]).forEach(function(z){ if(z) sez[z.sezione]=z; });
  var testo=function(x){ return sez[x] ? String(sez[x].testo||"") : ""; };
  var contattiN={}; m.contatti.forEach(function(v){ contattiN[v.n]=1; });
  var per={}; voci.forEach(function(x){ var q=x.sez==="logistica"&&contattiN[x.n] ? "contatti" : x.sez; (per[q]||(per[q]=[])).push(x); });
  var elenco=TENDE_ORDINE.concat((sezioni||[]).map(function(z){ return z.sezione; }).filter(function(x){ return x!=="convocazioni" && TENDE_ORDINE.indexOf(x)<0; }));
  var aperteDi={}, conti={}, totale=(per.convocazioni||[]).length;
  elenco.forEach(function(x){
    if(x==="logistica"||x==="contatti"||x==="pasti"||x==="info") conti[x]=(per[x]||[]).length;
    else if(x==="materiali") conti[x]=0;
    else { aperteDi[x]=tendeAperte(testo(x), x); conti[x]=aperteDi[x].n; }
    totale+=conti[x];
  });
  return {per:per, elenco:elenco, aperteDi:aperteDi, conti:conti, totale:totale};
}
/* il numero «da chiarire» della pagina, per chi non la disegna (connettore). Le note «lasciate» stanno solo sul dispositivo di chi le ha chiuse: qui non ci sono. */
function schedaDaChiarire(sezioni, opz){
  opz=opz||{};
  var G=giornataModello(sezioni, {adesso:{giorno:opz.oggi, ora:opz.ora||""}, evDate:opz.evDate||""}), m=G.m, voci=[];
  if(!m.vuoto){
    var proposte={}; G.righe.forEach(function(r){ var x=giornataSmentita(r); if(x) proposte[r.n]={ora:r.ora, nuova:x.nuova}; });
    var C=giornataChiaviAperte(G, m, {}, proposte);
    voci=tendeVociVisibili(C.aperte.map(function(x){ return {sez:x.sez, n:x.n, tieni:C.tieni(x)}; }), pianoDomande(sezioni, {oggi:opz.oggi, evDate:opz.evDate||""}));
  }
  var T=tendeSomma(sezioni, m, voci), per={};
  ["convocazioni"].concat(Object.keys(T.conti)).forEach(function(k){
    var n=k==="convocazioni" ? (T.per.convocazioni||[]).length : T.conti[k], z=k==="contatti" ? "logistica" : k;   /* i contatti stanno scritti dentro Logistica */
    if(n) per[z]=(per[z]||0)+n;
  });
  return {totale:T.totale, per_sezione:per};
}
function tendePaginaHtml(s, sola, opz, computer){
  var G=opz.G || giornataModello(s.sezioni, {adesso:{giorno:opz.oggi, ora:opz.ora}, evDate:opz.evDate}), m=G.m;
  var ed=s.ed, apri=!!ed && (!sola || s.offline), c=s.cambio, k=opz.chiedi;
  var cambiata=function(sez, n){ return (c && c.sez===sez && c.n===n ? " cambiata" : "")+(apri && ed.voce && ed.sez===sez && ed.n===n ? " scelta" : ""); };
  if(!s.tendeLette){ s.tendeLette=true; s.aperte=Object.assign(tendeApertiLeggi(s.id), s.aperte||{}); }
  var foglio=apri ? giornataFoglio(ed, s.salvando, s.chiedi==="scarta-voce", G.piuGiorni) : "";
  var sez={}; (s.sezioni||[]).forEach(function(z){ if(z) sez[z.sezione]=z; });
  var testo=function(x){ return sez[x] ? String(sez[x].testo||"") : ""; };
  var nomeSez=function(x){ return SCHEDA_NOMI[x] ? uiNome(SCHEDA_NOMI[x]) : ((sez[x]&&sez[x].nome)||x); };
  /* la domanda del riquadro «Chiedi a chi lo sa» del telefono non si ripete sulla riga */
  if(!computer && !s.soloAperte && k && opz.domande && k.q.chiedi[0]) (k.usate||(k.usate={}))[k.q.chiedi[0].cod]=1;
  var R={html:"", senza:{}, proposte:{}};
  if(!m.vuoto) R=computer ? giornataRigheComputer(s, G, sola, opz, cambiata) : giornataRigheTelefono(G, opz, cambiata);
  var voci=m.vuoto ? [] : tendeVociVisibili(giornataVociAperte(G, m, R.senza, R.proposte, cambiata, s.sezioni), k&&k.q);
  /* le domande senza una riga aperta e quelle in attesa di risposta */
  var extra="";
  if(k) extra=pianoListaHtml([], {chiedi:k.q.chiedi.filter(function(v){ return !voci.some(function(x){ return k.q.righe.some(function(r){ return r.v.cod===v.cod && pianoStessaRiga(r, x); }); }); }), attesa:k.q.attesa, righe:k.q.righe, coperte:k.q.coperte}, k.dom, Object.assign({nudo:true}, k.o));
  var extraSotto=m.vuoto;
  var T=tendeSomma(s.sezioni, m, voci), per=T.per, elenco=T.elenco, aperteDi=T.aperteDi, conti=T.conti, totale=T.totale;
  var domandeFuori=!!extra && (computer || s.soloAperte);
  if(!totale && !domandeFuori) s.soloAperte=false;
  var solo=!!s.soloAperte;
  var conto=(totale||domandeFuori) ? '<div class="pg-conto"><button type="button" class="pg-contob'+(solo?' on':'')+'" data-sc="pg-aperte" aria-pressed="'+solo+'">'+schedaEsc(totale?uiT("scheda.piano.conto",{n:totale}):uiT("scheda.piano.daChiudere"))+(solo?' ×':'')+'</button></div>' : "";
  var Elenchi=giornataElenchi(m, cambiata, computer, opz), E=Elenchi.righe, P=Elenchi.per;
  /* IL FILTRO: per ogni voce aperta la riga della pagina (orario, cartellino, «Chiedi», contatto pulito); la voce composta solo quando dice più della riga.
     `usate` si azzera: le domande le hanno già «consumate» le righe disegnate sopra, che nel filtro non ci sono. */
  var opzF=k ? Object.assign({}, opz, {chiedi:Object.assign({}, k, {usate:{}})}) : opz;
  var rigaDi=function(x){
    var r=x.sez==="convocazioni" ? (R.per&&R.per[x.n]&&R.per[x.n].html) : x.sez==="pasti" ? P.pasti[x.n] : x.sez==="logistica" ? (P.luogo[x.n]||P.contatti[x.n]) : "";
    return (!x.composta && r) || giornataChiedi(opzF, x.sez, x.n, x.html);
  };
  var filtrate=function(l){ return (l||[]).map(rigaDi).join(""); };
  var giornataFiltrata=function(l){
    var giorno=null;
    return (l||[]).map(function(x){
      var d=R.per&&R.per[x.n], testa="";
      if(G.piuGiorni && d && d.giorno && d.giorno!==giorno){ giorno=d.giorno; testa='<div class="pg-d">'+schedaEsc(d.iso?giornataGiornoNome(d.iso):d.giorno)+'</div>'; }
      return testa+rigaDi(x);
    }).join("");
  };
  var tende=elenco.map(function(x){
    var diLog=(x==="logistica"||x==="contatti"), z=sez[diLog?"logistica":x];
    var nome=x==="logistica" ? uiT("scheda.piano.luogoLogistica") : x==="contatti" ? uiT("scheda.piano.contatti") : x==="materiali" ? uiT("scheda.mat.titolo") : x==="pasti" ? uiT("scheda.piano.pasti") : nomeSez(x);
    var fuori=(x==="logistica" && !extraSotto && computer) || (x==="logistica" && solo && !extraSotto) ? extra : "";
    var n=conti[x], vuota, corpo="", riass="";
    if(x==="materiali"){ if(!opz.materiali) return null; vuota=false; }
    else if(x==="logistica") vuota=!m.luogo.length && !fuori;
    else if(x==="contatti") vuota=!m.contatti.length;
    else if(x==="mixerini") vuota=schedaVuota(testo(x)) && String(opz.mixerini||"").indexOf("mx-card")<0;
    else vuota=schedaVuota(testo(x));
    if(solo && !n && !fuori) return null;
    var aperta=solo || !!s.aperte[x];
    if(!vuota && !solo) riass=tendeRiassunto(x, {testo:testo(diLog?"logistica":x), m:m, materiali:opz.materialiM});
    if(aperta){
      if(solo) corpo=(x==="logistica"||x==="contatti"||x==="pasti"||x==="info") ? filtrate(per[x])+fuori : '<div class="sc-md">'+schedaMdHtml(aperteDi[x].testo)+'</div>';
      else if(x==="logistica") corpo=E.luogo+tendeMd(tendeSoloTabelle(testo(x)))+fuori;
      else if(x==="contatti") corpo=E.contatti;
      else if(x==="pasti") corpo=E.pasti+tendeMd(tendeSoloTabelle(testo(x)));
      else if(x==="materiali") corpo=opz.materiali;
      else if(x==="mixerini") corpo=(opz.mixerini||"")+tendeMd(String(opz.mixerini||"").indexOf("mx-card")>=0 ? tendeSenzaTabelle(testo(x)) : testo(x));
      else corpo=vuota ? "" : (z?schedaSpecchioHtml(z):"")+'<div class="sc-md">'+schedaMdHtml(testo(x))+'</div>';
      if(x==="organico" && !solo) corpo+=opz.piede!==undefined ? opz.piede : schedaPiedeLink(s);
      if(!corpo || (vuota && x!=="organico" && x!=="mixerini")) corpo='<p class="sc-vuota">'+schedaEsc(uiT("scheda.vuota"))+'</p>'+(x==="organico"?corpo:"");
    }
    var id=schedaEsc(x), dentro='<span class="sc-car" aria-hidden="true">▸</span><span class="pu-tit"><b>'+schedaEsc(nome)+'</b>'+(riass&&!aperta?'<span class="pu-riass">'+schedaEsc(riass)+'</span>':'')+'</span>'+tendeConto(x, n);
    return {vuota:vuota, html:'<section class="pu-t'+(aperta?" aperta":"")+(vuota?" vuota":"")+'" data-s="'+id+'"><div class="pu-h"><h3>'+
      (solo ? '<span class="pu-b">'+dentro+'</span>' : '<button type="button" class="pu-b" data-sc="apri" data-s="'+id+'" aria-expanded="'+aperta+'"'+(aperta?' aria-controls="pu-c-'+id+'"':'')+'>'+dentro+'</button>')+
      '</h3>'+(aperta && !solo && x!=="materiali" ? tendeIcone(diLog?"logistica":x, z, sola, nome) : "")+'</div>'+
      (aperta ? '<div class="pu-c" id="pu-c-'+id+'" role="region" aria-label="'+schedaEsc(nome)+'">'+corpo+'</div>' : "")+'</section>'};
  }).filter(Boolean);
  var dx='<div class="pu-dx">'+tende.filter(function(t){ return !t.vuota; }).concat(tende.filter(function(t){ return t.vuota; })).map(function(t){ return t.html; }).join("")+'</div>';
  /* la Giornata: è la sezione «Convocazioni e orari», con la sua matita e la sua cronologia */
  var nConv=(per.convocazioni||[]).length, nomeG=nomeSez("convocazioni");
  /* giornata pronta (02/01): al posto di «Apri orari» sul vuoto, e le voci che mancano fra le righe */
  var gp=solo ? null : prontaGiornata(s);
  var righe=solo ? giornataFiltrata(per.convocazioni) : gp.invito ? gp.sopra+(m.vuoto?"":R.html)+gp.invito : m.vuoto ? '<p class="sc-vuota pp-inv">'+schedaEsc(uiT("scheda.piano.vuoto"))+(sola?"":' <button type="button" class="sc-b sc-pri" data-sc="mod" data-s="convocazioni">'+schedaEsc(uiT("scheda.piano.apriOrari"))+'</button>')+'</p>' : gp.sopra+prontaInnesta(R.html, R.per, testo("convocazioni"), gp.offerta)+gp.sotto;
  var giornata=(solo && !nConv) ? "" : '<div class="pg-bl pu-g"><div class="pg-h"><h3>'+schedaEsc(uiT("scheda.piano.giornata"))+'</h3><span class="pu-hz">'+tendeConto("convocazioni", nConv)+tendeIcone("convocazioni", sez.convocazioni, sola, nomeG)+'</span></div>'+(computer||solo?righe:'<div class="pg-giornata">'+righe+'</div>')+'</div>';
  /* scheda vuota: le domande stanno sotto la Giornata (al telefono solo nel filtro, di solito le mostra il riquadro in cima) */
  /* mentre si prepara la giornata il riquadro delle domande aspetta: molte diventano la riga stessa */
  var preparo=!!gp && (gp.invito+gp.sotto).indexOf("gp-pan")>=0;
  var sotto=(extra && extraSotto && !preparo && (computer || solo) ? '<div class="pg-bl pg-lista"><div class="pg-h">'+schedaEsc(uiT("scheda.piano.daChiudere"))+'</div>'+extra+'</div>' : "")+(solo ? "" : opz.invii||"");
  if(computer) return '<div class="pg pg-pc pu-pag">'+conto+'<div class="pu"><div class="pg-col pu-sx">'+giornata+sotto+'</div>'+dx+'</div></div>'+foglio;
  var testa="";
  if(!solo){
    if(G.prossima){
      var p=G.righe[G.prossima.i];
      testa+='<div class="pg-pros"><span class="pg-pl">'+schedaEsc(uiT("scheda.giornata.prossima"))+(p.tag?' · '+schedaEsc(uiT("scheda.piano.daChiarireTag")):'')+'</span><b>'+schedaEsc(p.ora+" "+p.cosa)+'</b><span class="pg-tra">'+schedaEsc(giornataTra(G.prossima))+'</span></div>';
    }
    testa+=preparo ? "" : opz.domande||"";
  }
  return '<div class="pg pu-pag">'+conto+testa+giornata+sotto+dx+'</div>'+foglio;
}
/* «mostra tutto» resta solo dove il testo è davvero tagliato (si misura a pagina disegnata) */
function tendeDopoDisegno(ov){
  if(!ov || !ov.querySelectorAll) return;
  Array.prototype.forEach.call(ov.querySelectorAll('.pu-tutto[aria-expanded="false"]'), function(b){
    var t=b.parentNode && b.parentNode.querySelector ? b.parentNode.querySelector(".pu-lunga .pg-val") : null;
    if(t && t.scrollHeight && t.scrollHeight<=t.clientHeight+2) b.remove();
  });
}
