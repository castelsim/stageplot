/* GLI ORARI A RIGHE (approvati da Simone il 29/12/2026): il foglio di una riga della Giornata con i suoi campi, salvato una riga alla volta
   (`spazio_leggi` / `spazio_modifica` "orari", 0157 e 0162). Lo accende il server: finché risponde di no, tutto resta com'era.
   Il testo delle sezioni resta la fonte. Aprire non scrive niente; un pasto a parole si divide in campi solo se la persona lo cambia, e solo se ogni sua parola
   trova posto: altrimenti si corregge il testo, come prima. Il foglio è quello di scheda-giornata.js: qui ci sono i campi e il salvataggio. */
var ORARI_SPENTI="";   /* l'account per cui il server ha detto di no: non si richiede a ogni apertura */
function orariLeggi(s, dopo){
  if(!s || s.offline || ORARI_SPENTI===s.uid){ if(s) s.orari=null; if(dopo) dopo(); return; }
  schedaRpc("spazio_leggi", {p_id:s.id, p_spazio:"orari"}, function(d, err){
    if(SC!==s) return;
    s.orari=null;
    if(!err && d && d.ok===true && Array.isArray(d.voci)) s.orari={versione:d.versione|0, voci:d.voci};
    else if(!err && d && d.ok===false && d.errore!=="testo_non_convertibile" && d.errore!=="non_trovato" && d.errore!=="non_autenticato") ORARI_SPENTI=s.uid;
    if(dopo) dopo();
  });
}
/* la voce di QUESTA riga di testo: stesso testo, e fra righe uguali lo stesso posto. Se i due lati non dicono la stessa cosa: nessuna voce, si lavora sul testo */
function orariVoce(s, sez, idx){
  if(!s || !s.orari || (sez!=="convocazioni" && sez!=="pasti")) return null;
  var righe=schedaTestoSez(sez).split("\n"), riga=righe[idx], tipo=sez==="pasti"?"pasto":"orario", uguale=function(r){ return r===riga; };
  var voci=s.orari.voci.filter(function(v){ return v.tipo===tipo && v.testo===riga; });
  return voci.length===righe.filter(uguale).length ? voci[righe.slice(0, idx).filter(uguale).length]||null : null;
}

/* ── PASTO UNICO: l'altra riga dello stesso pasto (negli Orari o in Pasti). Solo a orari a righe accesi: la scrittura delle due è una sola, tutte o nessuna. */
function orariGemello(s, e){
  if(!s || !s.orari || !e || !e.voce || (e.sez!=="convocazioni" && e.sez!=="pasti")) return null;
  var m=pianoModello(s.sezioni, {}), conv=e.sez==="convocazioni", piu=m.giornata.some(function(r){ return r.giorno!==m.giornata[0].giorno; });
  var d=giornataGemelli(m, piu).filter(function(x){ return (conv?x.conv:x.pasto)===e.n; })[0]; if(!d) return null;
  var sez=conv?"pasti":"convocazioni", testo="", n=conv?d.pasto:d.conv;
  s.sezioni.forEach(function(z){ if(z.sezione===sez) testo=String(z.testo||""); });
  var idx=pianoRigaIdx(testo, n), voce=idx<0 ? null : orariVoce(s, sez, idx);
  return voce ? {sez:sez, n:n, voce:voce, mia:conv?d.oraConv:d.oraPasto, ora:conv?d.oraPasto:d.oraConv} : null;
}
/* la scelta fra le due ore: si scrive solo la riga che ne ha un'altra (o tutte e due) */
function orariOpsScelta(e, ora){
  var g=e.gemello, out=[];
  if(g.mia!==ora) out.push({op:"cambia", id:e.voce.id, campi:{ora:ora}, scelta:true});
  if(g.ora!==ora) out.push({op:"cambia", id:g.voce.id, campi:{ora:ora}, gemello:true});
  return out;
}
/* salvando l'ora nuova di un pasto che sta in due posti CON LA STESSA ORA parte anche l'altra («segue»). Se le ore erano diverse decide solo il tocco;
   se insieme cambiano nome, chi o giorno non è più lo stesso pasto. */
function orariOpsGemello(e, ops){
  var g=e && e.gemello, nuova="", t=function(c, k){ return pianoUnaRiga((c||{})[k]).trim(); };
  if(!g || g.mia!==g.ora || ops.some(function(o){ return o.gemello || o.op!=="cambia"; })) return ops;
  if(["cosa","chi","giorno","etichetta"].some(function(k){ return t(e.campi,k)!==t(e.campi0,k); })) return ops;
  if(ops.some(function(o){ return o.campi && o.campi.giorno; })) return ops;   /* «18/04 20:00» scritto nella casella Ora */
  ops.forEach(function(o){ if(o.campi && /^\d\d:\d\d$/.test(o.campi.ora||"")) nuova=o.campi.ora; });
  if(e.orario && e.campi.ora!==e.campi0.ora) nuova=oraRigaValore(e.campi.ora);   /* riga a parole: si scrive il testo, l'ora nuova è nel foglio */
  return nuova && nuova!==g.ora ? ops.concat({op:"cambia", id:g.voce.id, campi:{ora:nuova}, gemello:"segue"}) : ops;
}
/* l'ora appena scritta: di un pasto a parole la propria operazione porta il testo, l'ora sta nella gemella */
function orariOraScritta(e, ops){ var x=ops.filter(function(q){ return q.campi && q.campi.ora; })[0]; return x ? x.campi.ora : oraRigaValore(e.campi.ora); }
/* «Annulla»: le righe scritte tornano com'erano SCRITTE, in una scrittura sola. v = la propria voce, g = il gemello, letti prima di scrivere.
   null se è cambiato anche altro dall'ora. */
function orariRitorno(v, g, ops){
  if(ops.some(function(o){ var k=Object.keys(o.campi||{}).join(); return o.op!=="cambia" || (k!=="ora" && (k!=="testo" || o.gemello)); })) return null;   /* «testo» = un pasto a parole: torna la sua riga */
  return ops.map(function(o){
    var x=o.gemello ? g.voce : v, c={};
    if(x.quale) c.ora=x.ora;   /* a campi: con «testo» il server li butterebbe; la riga la ricompone lui */
    else if(x.tipo==="orario"){   /* la cella dell'ora, senza il giorno che il server lascia dov'è */
      var cella=String(x.testo).trim().split("|")[1], giorno=new RegExp("^"+PIANO_RE_GIORNO_SETT+"\\d{1,2}\\/\\d{1,2}(\\/\\d{2,4})?\\s+","i");
      cella=String(cella||"").trim().replace(giorno,"").replace(/^\d{1,2}\/\d{1,2}(\/\d{2,4})?\s+/,"");
      if(!cella || /^\d\d:\d\d$/.test(cella) || /\d\/\d/.test(cella)) c.ora=x.ora || cella; else c.quando=cella;
    } else c.testo=String(x.testo).replace(/^\s*[-•*]\s+/,"");   /* il trattino lo rimette il server */
    if(x.stato==="confermato") c.stato="confermato";   /* cambiando l'ora decade: tornando torna */
    if(x.detto_da) c.detto_da=x.detto_da; if(x.detto_il) c.detto_il=x.detto_il;
    return {op:"cambia", id:x.id, campi:c};
  });
}
function orariScegliOra(ora){
  var s=SC, e=s&&s.ed; if(!e||!e.gemello||!e.voce||s.salvando||schedaSola()) return;
  if(schedaVoceSporca()){ e.msg=uiT("scheda.orari.no.salvaPrima"); schedaDisegna(); return; }   /* ciò che è scritto e non salvato non si butta */
  var ops=orariOpsScelta(e, ora); if(!ops.length){ schedaVoceChiudi(); return; }
  orariManda(e, ops, null, null);
}
function orariAnnullaDoppio(c){
  var s=SC; if(s.offline){ c.msg=uiT("scheda.serveRete"); schedaPiede(); return; }
  s.salvando=true; schedaDisegna();
  schedaRpc("spazio_modifica", {p_id:s.id, p_spazio:"orari", p_operazioni:c.doppio.ops, p_versione:c.doppio.versione}, function(d, err){
    s.salvando=false; if(SC!==s) return;
    if(err || !d){ c.msg=err==="rete"||!err ? uiT("scheda.serveRete") : schedaErroreTesto(err); schedaDisegna(); return; }
    if(d.ok!==true){ c.msg=d.errore==="versione_cambiata" ? uiT("scheda.piano.cambiata") : orariNo(d); schedaDisegna(); return; }
    s.cambio=null; schedaLeggi(function(){ if(SC===s){ schedaDisegna(); orariLeggi(s); } });
  });
}
/* «Annulla» di un pasto a campi: la revisione di prima, se nel frattempo nessuno ha cambiato quella sezione. `altrimenti` = cosa fare se è cambiata */
function orariTornaRevisione(x, fatto, altrimenti){
  var s=SC, k=x.campi; if(s.offline){ x.msg=uiT("scheda.serveRete"); schedaPiede(); return; }
  var no=function(err){ s.salvando=false; x.msg=err==="rete"||!err ? uiT("scheda.serveRete") : schedaErroreTesto(err); schedaDisegna(); };
  s.salvando=true; schedaDisegna();
  schedaRpc("scheda_leggi", {p_id:s.id}, function(d, err){
    if(SC!==s){ s.salvando=false; return; }
    if(err || !d || !Array.isArray(d.sezioni)){ no(err); return; }
    if(!d.sezioni.some(function(z){ return z.sezione===k.sez && z.versione===k.versione; })){ s.salvando=false; altrimenti(); return; }
    schedaRpc("scheda_ripristina", {p_id:s.id, p_revisione:k.prima, p_sezione:k.sez}, function(d, err){
      if(SC!==s){ s.salvando=false; return; }
      if(err || !d){ no(err); return; }
      if(d.ok!==true){ s.salvando=false; x.msg=orariNo(d); schedaDisegna(); return; }
      /* il ripristino non ha una versione attesa: se la sezione è salita di più di uno, in mezzo ha scritto un altro. Si rimette il suo e si dice */
      if((d.sezioni||[]).some(function(q){ return q && q.sezione===k.sez && q.versione>k.versione+1; })){
        schedaRpc("scheda_ripristina", {p_id:s.id, p_revisione:d.revisione-1, p_sezione:k.sez}, function(d, err){
          if(SC!==s){ s.salvando=false; return; }
          if(err || !d || d.ok!==true){ no(err); return; }
          s.salvando=false; k.versione=-1; x.msg=uiT("scheda.piano.cambiata"); schedaLeggi(function(){ if(SC===s){ schedaDisegna(); orariLeggi(s); } });
        });
        return;
      }
      s.salvando=false; fatto(); schedaLeggi(function(){ if(SC===s){ schedaDisegna(); orariLeggi(s); } });
    });
  });
}
/* «19:00 40 persone»: il nome si sceglie con un tocco e la riga diventa «Cena: 19:00, 40 persone» */
function orariScegliNome(nome){
  var s=SC, e=s&&s.ed; if(!e||!e.senzaNome||s.salvando||schedaSola()) return;
  if(schedaVoceSporca()){ e.msg=uiT("scheda.orari.no.salvaPrima"); schedaDisegna(); return; }
  var riga=nome+": "+e.senzaNome;
  if(e.voce){ orariManda(e, [{op:"cambia", id:e.voce.id, campi:{testo:riga}}], null, null); return; }
  var prima=schedaTestoSez(e.sez), righe=prima.split("\n"); if(righe[e.idx]!==e.riga){ e.msg=uiT("scheda.piano.cambiata"); schedaDisegna(); return; }
  righe[e.idx]=riga; var testo=righe.join("\n");
  schedaScrivi(e.sez, testo, function(no, davanti){ if(no){ e.msg=no; return; } s.ed=null; giornataDopoSalva(s, e, testo, davanti); });
}
/* «19:00 o 19:30?» e il nome del pasto, nel foglio della riga */
function orariPastoHtml(ed, salva){
  ed.gemello=orariGemello(SC, ed);   /* ciò che si vede è ciò che si scriverà: dopo una rilettura la coppia si ricalcola */
  var x="", tasto=function(a, v){ return '<button type="button" class="sc-b sc-ghost" data-sc="'+a+'" data-v="'+schedaEsc(v)+'"'+(salva?" disabled":"")+'>'+schedaEsc(v)+'</button>'; };
  var g=ed.gemello;
  if(g && g.mia!==g.ora) x+='<div class="pg-scelta"><span>'+schedaEsc(uiT("scheda.pasto.qualeOra"))+'</span>'+[g.mia, g.ora].sort().map(function(o){ return tasto("po-ora", o); }).join("")+'</div>';
  if(ed.senzaNome) x+='<div class="pg-scelta"><span>'+schedaEsc(uiT("scheda.pasto.nome"))+'</span>'+[uiT("scheda.pasto.colazione"), uiT("scheda.pasto.pranzo"), uiT("scheda.pasto.cena")].map(function(n){ return tasto("po-nome", n); }).join("")+'</div>';
  return x;
}
/* una riga di Pasti con l'ora ma senza il nome del pasto: il testo da mettere dopo «Cena: », oppure "" */
function pastoSenzaNome(sezioni, n){
  var v=pianoModello(sezioni, {}).pasti[n];
  return v && v.letto && v.letto.etichetta==="Pasto" ? v.letto.testo : "";
}

/* ── un pasto scritto a parole → i suoi campi, o null se qualcosa non ha un posto sicuro. Mai una parola persa: ciò che non si riconosce va in Nota. */
var ORARI_RE_DOVE=/^(?:(?:al|allo|alla|all['’]|ai|in|nel|nella|nei|presso|da|dal|dalla|at|in the|at the)\s+)?(?:ristorante|trattoria|pizzeria|osteria|locanda|bar|foyer|camerin\w*|sala|salone|mensa|hotel|albergo|agriturismo|teatro|palco|retropalco|backstage|cortile|chiostro|canteen|restaurant|dressing room\w*|green room)\b/i;
function orariParole(t){ return String(t||"").replace(/[\s!"#'()*,\-.\/:;<=>?@\[\\\]^_`{|}~«»“”‘’·–—…]+/g," ").trim().split(" ").filter(Boolean).map(function(w){ return w.replace(/^0+(?=\d)/,""); }); }
/* la domanda in attesa, nelle due sole forme che il server riconosce e rimette da sé (sp_orari_domande, 0162) */
var ORARI_DOMANDA="(?:chiesto il \\d{1,2}/\\d{1,2} [^,;|·]+, da confermare|asked [^,;|·]+ on \\d{1,2}/\\d{1,2}, to be confirmed)";
function orariDomande(t){ return String(t||"").match(new RegExp(ORARI_DOMANDA,"gi"))||[]; }
function orariDividi(riga){
  var corpo=pianoPezzi(riga).corpo, intero=corpo, chiesto=orariDomande(corpo); if(chiesto.length>1) return null;
  if(chiesto.length) corpo=corpo.replace(new RegExp("\\s*\\(\\s*"+ORARI_DOMANDA+"\\s*\\)|\\s*[;,—·]?\\s*"+ORARI_DOMANDA,"i"), function(x, i, tutto){ return /:\s*$/.test(tutto.slice(0,i)) ? " " : ""; });
  var m=PIANO_RE_ETIC.exec(corpo.replace(/\s+$/,"")); if(!m || !PIANO_PASTI.test(pianoPiega(m[1]))) return null;
  var et=m[1].trim(), testo=String(m[3]||"").trim(), c={cosa:"", giorno:"", ora:"", fine:"", quanti:"", dove:"", se_ne_occupa:"", paga:"", nota:"", stato:"", attesa:""};
  if(/\([^)]*[,;]/.test(testo) || pianoOreIn(et).length) return null;
  /* la data è del pasto solo nell'etichetta o in testa: più avanti può essere quella di una mail o di un menu, e resta dov'è scritta */
  var date=giornataDateIn(et), qui=giornataDateIn(testo)[0], inTesta=!!qui && testo.indexOf(qui.scritta)===0; if(date.length+(inTesta?1:0)>1) return null;
  if(inTesta) date=[qui];
  if(date.length){ c.giorno=date[0].giorno; if(!/^\D*\d{1,2}\/\d{1,2}$/.test(date[0].scritta)) return null; et=et.replace(date[0].scritta," "); if(inTesta) testo=testo.slice(qui.scritta.length); }
  var n=/^(.*?)\s*·\s*(\d{1,3})\s*$/.exec(et); if(n){ et=n[1]; c.quanti=n[2]; }
  c.cosa=et.replace(/\s+/g," ").trim(); if(!c.cosa) return null;
  var ore=pianoOreIn(testo), fascia=/(?:\b(?:alle ore|alle|dalle ore|dalle|ore|at)\s+)?([01]?\d|2[0-3])[:.]([0-5]\d)(?:\s*(?:[-–—]|alle(?: ore)?)\s*([01]?\d|2[0-3])[:.]([0-5]\d))?/i.exec(testo);
  if(ore.length){
    if(!fascia || ore.length!==(fascia[3]?2:1) || GIORNATA_RE_NON_PASTO.test(pianoPiega(testo))) return null;   /* un prezzo, una scadenza, due turni: non si sceglie */
    if(!/(^|[,;–—-])\s*$/.test(testo.slice(0, fascia.index)) || !/^\s*(\(\s*tbc\s*\)\s*)?($|[,;–—-])/i.test(testo.slice(fascia.index+fascia[0].length))) return null;
    c.ora=pianoDue(+fascia[1])+":"+fascia[2]; if(fascia[3]) c.fine=pianoDue(+fascia[3])+":"+fascia[4];
    testo=testo.slice(0, fascia.index)+","+testo.slice(fascia.index+fascia[0].length);
  }
  var nota=[], dubbio=false;
  /* la virgola fra due cifre è di un numero («12,50», «1,5 litri»): non divide */
  testo.replace(/(\d),(?=\d)/g,"$1\u0001").split(/[,;]|\s[–—]\s|\s·\s/).forEach(function(p){
    p=p.replace(/\u0001/g,",").trim(); if(!p) return;
    var x;
    if(/^\(?\s*(da (chiarire|confermare|definire|verificare)|tbc|to be confirmed)\s*\)?\.?$/i.test(p)){ dubbio=true; return; }
    if(/^(chi )?(se ne occupa|ci pensa)\s*\??\s*:?\s*(da (chiarire|confermare|definire))?\.?$/i.test(p)){ c.attesa="chi se ne occupa ci pensa"; return; }
    if(!c.quanti && (x=/^(\d{1,3}) (persone|persona|pasti|coperti|pax)$/i.exec(p)) && +x[1]>0){ c.quanti=x[1]; return; }
    if(!c.se_ne_occupa && (x=/^(?:se ne occupa|ci pensa)\s*:?\s+(.+)$/i.exec(p)) && !/\?/.test(p) && !PIANO_RE_DUBBIO.test(p)){ c.se_ne_occupa=x[1]; return; }
    if(!c.paga && (x=/^paga\s+(.+)$/i.exec(p)) && !/[\d?€$£()|]/.test(p) && !PIANO_RE_DUBBIO.test(p)){ c.paga=x[1]; return; }
    if(!c.dove && ORARI_RE_DOVE.test(p) && !/[\d?]/.test(p)){ c.dove=p; return; }
    nota.push(p);
  });
  c.nota=nota.join(", "); if(dubbio||c.attesa) c.stato="da_chiarire";
  if(chiesto.length && c.se_ne_occupa) return null;   /* «ci pensa» e una domanda insieme: per il server la prima è la risposta */
  if(chiesto.length) c.stato="da_chiarire";
  if(orariTitolo(c.cosa).quale.length>40 || (c.cosa+" "+c.giorno).length>60) return null;
  /* un nome E «chi se ne occupa?» (delle bibite): i campi ne tengono uno solo. Segni nell'etichetta («**Cena**», «Cena-buffet») e spazi doppi: ricomposti si romperebbero */
  var et2=orariTitolo(c.cosa); if((c.attesa && c.se_ne_occupa) || [et2.quale, et2.per_chi].filter(Boolean).join(" ")!==c.cosa || /\(\s*\)/.test(c.cosa) || /\S\s{2,}\S/.test(intero)) return null;
  /* il controllo che blocca: composta dai campi, la riga deve avere ancora TUTTE le parole di prima, com'erano. «30 pasti», «dalle 19:30», «da confermare» diventerebbero
     altre parole: la riga resta intera. Cambiano solo l'ordine, i segni fra un pezzo e l'altro e la forma dell'ora («9.00» → «09:00») */
  var ha={}; orariParole(orariComposta(c, dubbio && !chiesto.length)+" "+(chiesto[0]||"")).forEach(function(w){ ha[w]=(ha[w]||0)+1; });
  if(orariParole(intero).some(function(w){ return !(ha[w]-->0); })) return null;
  c.esplicito=dubbio ? "1" : "";   /* «da chiarire» scritto da qualcuno: non lo risolve sapere chi se ne occupa */
  return c;
}
/* la riga di un pasto come la compone il server dai campi (sp_orari_riga_pasto, 0157): «da chiarire» in coda solo se la riga non dice già che qualcosa è aperto (anche con una domanda «chiesto il…», 0162) */
function orariComposta(c, dubbio){
  var x=[c.ora+(c.fine?"-"+c.fine:""), c.quanti && c.quanti+(c.quanti==="1"?" persona":" persone"), c.dove, c.se_ne_occupa && "se ne occupa "+c.se_ne_occupa, c.paga && "paga "+c.paga].filter(Boolean).join(", ");
  x=[x, [c.nota, c.attesa && "chi se ne occupa?"].filter(Boolean).join(", ")].filter(Boolean).join("; ");
  return [c.cosa, c.giorno].filter(Boolean).join(" ")+": "+x+(dubbio && pianoStatoPiano(x)==="chiaro" ? "; da chiarire" : "");
}
/* «Cena orchestra» → {quale:"Cena", per_chi:"orchestra"}: fino alla parola del pasto, il resto è per chi */
function orariTitolo(t){
  t=pianoUnaRiga(t).replace(/[:|]/g," ").replace(/\s+/g," ").trim(); var m=PIANO_PASTI.exec(pianoPiega(t)), i=m && pianoPiega(t).length===t.length ? m.index+m[0].length : t.length;
  return {quale:t.slice(0,i).trim(), per_chi:t.slice(i).trim()};
}

/* ── aprire: la riga diventa una voce, se il server la conosce. Chiamata da schedaVoceApri. */
var ORARI_CAMPI={orario:["giorno","ora","fine","cosa","chi","dove","nota"], pasto:["cosa","giorno","ora","fine","quanti","dove","se_ne_occupa","paga","nota","stato"]};
function orariApri(s, e){
  if(!giornataAttiva(s)) return;
  var v=orariVoce(s, e.sez, e.idx), c=null, T=function(k){ return String(v[k]||""); }; if(!v) return;
  if(v.tipo==="orario"){
    if(e.tipo!=="tab" || !v.cosa) return;
    c={}; ORARI_CAMPI.orario.forEach(function(k){ c[k]=T(k); });
    if(!c.ora) c.ora=T("quando"); else if(/\(\s*tbc\s*\)\s*$/i.test(e.campi0.ora)) c.ora+=" (TBC)";
    c.nota=e.campi0.nota;   /* com'è nella riga, compresa la domanda in attesa: ciò che si vede è ciò che si salva */
  } else if(v.quale){
    c={}; ORARI_CAMPI.pasto.forEach(function(k){ c[k]=T(k); });
    c.cosa=[T("quale"), T("per_chi")].filter(Boolean).join(" "); c.esplicito=c.stato==="da_chiarire" ? "1" : ""; c.stato=c.esplicito || v.chiesto_a ? "da_chiarire" : "";
  } else c=orariDividi(e.riga);
  e.voce=v; if(!c) return;   /* a parole: il foglio di sempre, ma si salva la sola riga */
  if(v.tipo==="pasto") e.tipo="pasto";
  e.campi0=c; e.campi=Object.assign({}, c);
}
/* se mancava solo chi ci pensa, o la risposta a una domanda, un nome basta (e «chi se ne occupa?» senza un nome non si spegne); un «da chiarire» scritto resta finché non lo si spegne */
function orariStatoCampi(c){ var senza=!String(c.se_ne_occupa||"").trim(); return (c.stato==="da_chiarire" && (c.esplicito || senza)) || (c.attesa && senza) ? "da_chiarire" : pianoStatoPiano([c.cosa, c.ora, c.dove, c.se_ne_occupa, c.paga, c.nota].join(" | ")); }
/* l'interruttore «Da chiarire» di un pasto: è un campo, non una parola in più nel testo */
function orariStato(e, v){
  var era=e.campi, chi=!String(era.se_ne_occupa||"").trim() && (era.attesa || /chi se ne occupa\?/i.test(era.nota||""));
  if(v==="da_chiarire"){ e.campi.stato="da_chiarire"; e.campi.esplicito="1"; } else e.campi=pianoChiarisci(Object.assign({}, e.campi, {stato:"", esplicito:""}));
  if(v==="chiaro" && (chi || orariStatoCampi(e.campi)!=="chiaro")){ e.campi=era; e.msg=uiT("scheda.piano.resta"); }   /* non si spegne: niente è cambiato, e «Salva» non chiude una domanda in attesa */
  schedaDisegna();
}

/* ── i campi nel foglio (dopo l'ora) */
function orariCampiHtml(ed, voce, piuGiorni){
  var c=ed.campi, k0=ed.campi0, pasto=ed.tipo==="pasto", h="";
  var campo=function(k, nome, extra){ return voce(k, nome, extra); };
  if(piuGiorni || k0.giorno || c.giorno) h+=campo("giorno", uiT("scheda.orari.giorno"), ' inputmode="numeric" placeholder="'+schedaEsc(uiT("scheda.orari.giornoEs"))+'"');
  h+=campo("fine", uiT("scheda.orari.fine"), ' inputmode="numeric" placeholder="--:--"');
  if(!pasto) return h+campo("chi", uiT("scheda.piano.campo.chi"))+campo("dove", uiT("scheda.piano.campo.dove"))+((k0.nota||c.nota)?campo("nota", uiT("scheda.piano.campo.nota")):"");
  var ch=pianoChiesto(ed.riga), a=ch ? uiT("scheda.orari.chiesto",{a:pianoUnaRiga(ch.a), il:ch.il}) : uiT("scheda.orari.chi");
  return h+campo("quanti", uiT("scheda.orari.quanti"), ' inputmode="numeric"')+campo("dove", uiT("scheda.piano.campo.dove"))+
    campo("se_ne_occupa", uiT("scheda.orari.ciPensa"), ' placeholder="'+schedaEsc(a)+'"')+campo("paga", uiT("scheda.orari.paga"))+
    campo("nota", uiT("scheda.piano.campo.nota"));
}
function orariEraHtml(ed, salva){
  var x=orariEra(ed); if(!x) return "";
  return '<span class="pg-prima">'+schedaEsc(uiT("scheda.orari.primaEra"))+'</span><q>'+schedaEsc(x.riga.split("|").map(function(t){ return t.trim(); }).filter(Boolean).join(" · "))+'</q><button type="button" class="pg-comera" data-sc="po-comera"'+(salva?" disabled":"")+'>'+schedaEsc(uiT("scheda.orari.rimetti"))+'</button>';
}
/* «Rimetti com'era»: come torna la riga e con quali operazioni; null = niente da rimettere. Il server ricorda la riga com'era scritta, ma il giorno può averlo aggiunto lui
   quando è sparita quella sopra: se la riga di prima un giorno suo non l'aveva, tiene quello in cui cade adesso. Se non è certo quale, non si propone. */
function orariEra(e){
  var era=e && !e.persa && e.voce && e.voce.com_era, ops=[{op:"com_era"}]; if(!era || era===e.riga) return null;
  if(e.sez!=="convocazioni") return {riga:era, ops:ops};
  var testo=schedaTestoSez(e.sez), righe=testo.split("\n"), k=pianoColonne(testo).ora, celle=schedaCelle(era); if(righe[e.idx]!==e.riga || !celle || k<0) return null;
  var suo=pianoLeggiGiorno(celle[k]); if(suo.giorno && !suo.vago) return {riga:era, ops:ops};
  var qui=pianoDiCheGiorno(e.sez, testo)[e.idx]; righe[e.idx]=era; var poi=pianoDiCheGiorno(e.sez, righe.join("\n"))[e.idx];
  if(suo.vago || qui.dubbio || poi.dubbio) return null;
  if(qui.giorno===poi.giorno) return {riga:era, ops:ops};
  if(!/^\d\d\/\d\d$/.test(qui.giorno)) return null;
  celle[k]=(qui.giorno+" "+celle[k]).trim();
  var nette=function(c){ return c.map(function(t){ return String(t).trim(); }).join("|"); };
  return nette(celle)===nette(schedaCelle(e.riga)||[]) ? null : {riga:"| "+celle.join(" | ")+" |", ops:ops.concat({op:"cambia", campi:{giorno:qui.giorno}})};
}

/* la Nota senza «chi se ne occupa?»; tutto il resto, segni compresi, com'è scritto */
function orariSenzaDomanda(n){ return String(n).replace(/(^|\s*[,;]\s*)chi se ne occupa\?(?=\s*([,;]|$))/gi,"").replace(/^\s*[,;]\s*/,"").trim(); }
/* ── dai campi cambiati alle operazioni. {ops} o {no:perché}; ops vuoto = niente è cambiato */
function orariOpera(e){
  var v=e.voce, c=e.campi, z=e.campi0, camb={}, t=function(k){ return pianoUnaRiga(c[k]).trim(); }, o={}, primi=[];
  if(!ORARI_CAMPI[v.tipo] || (v.tipo==="pasto" && e.tipo!=="pasto")){   /* un pasto a parole: la riga intera */
    var nuova=pianoRigaModifica(e.riga, {tipo:e.tipo, col:e.col, campi:z}, c); if(nuova===e.riga) return {ops:[]};
    var corpo=pianoPezzi(nuova).corpo, testa=/^\d{1,2}\/\d{1,2}(\/\d{2,4})?\s+\d{1,2}:\d{2}\s*[—–-]\s*/.exec(pianoPezzi(e.riga).corpo);
    if(testa){ if(corpo.indexOf(testa[0])!==0) return {testo:true}; corpo=corpo.slice(testa[0].length); }   /* data e ora in testa le rimette il server: se sono cambiate, si scrive il testo della sezione */
    return corpo ? {ops:[{op:"cambia", id:v.id, campi:{testo:corpo}}]} : {no:schedaNo("vuota")};
  }
  ORARI_CAMPI[v.tipo].forEach(function(k){ if(t(k)!==pianoUnaRiga(z[k]).trim()) camb[k]=1; });
  if(!Object.keys(camb).length) return {ops:[]};
  if(!t("cosa")) return {no:schedaNo("vuota")};
  var testo=function(k){ o[k]=t(k)||null; };
  /* la domanda in attesa che la persona ha tolto (dalla Nota, o spegnendo «Da chiarire») si chiude: il server da solo la rimetterebbe */
  if(v.tipo==="orario" ? camb.nota && orariDomande(z.nota).length===1 && !orariDomande(c.nota).length : camb.stato && !t("stato") && orariDomande(e.riga).length===1) o.chiesto_a=null;
  if(camb.giorno){ if(t("giorno") && !/^\d{1,2}\/\d{1,2}(\/\d{2,4})?$/.test(t("giorno").replace(new RegExp("^"+PIANO_RE_GIORNO_SETT,"i"),""))) return {no:uiT("scheda.orari.no.giorno")}; testo("giorno"); }
  if(camb.fine){ o.fine=t("fine") ? giornataOraScritta(t("fine")) : null; if(o.fine==="") return {no:uiT("scheda.orari.no.ora")}; }
  if(camb.ora){
    var s=giornataOraScritta(t("ora"))||t("ora"), p=pianoOraPiano(s), era=v.tipo==="orario" && /\(\s*tbc\s*\)/i.test(z.ora), tbc=era && !/tbc/i.test(s);
    /* «16:00 (TBC)»: l'ora è precisa, il dubbio resta scritto e «Fino alle» non si perde */
    var pt=v.tipo==="orario" && /\(\s*tbc\s*\)$/i.test(s) ? pianoOraPiano(s.replace(/\s*\(\s*tbc\s*\)$/i,"")) : null; if(pt && !pt.ora) pt=null;
    if((pt||p).fine && camb.fine && t("fine") && (pt||p).fine!==o.fine) return {no:uiT("scheda.orari.no.ora")};   /* due fini diverse: non si sceglie */
    if(pt){
      if(era){ o.ora=pt.ora; if(pt.fine) o.fine=pt.fine; }
      else { var f=pt.fine || (t("fine") ? giornataOraScritta(t("fine")) : ""); delete o.fine; o.quando=pt.ora+(f?"-"+f:"")+" (TBC)"; }
      if(pt.giorno) o.giorno=pt.giorno;
    } else if(p.ora && !/tbc/i.test(s)){
      o.ora=p.ora; if(p.fine) o.fine=p.fine; if(p.giorno) o.giorno=p.giorno;
      /* «(TBC)» va via svuotando la cella e riscrivendola: «confermato» toccherebbe anche gli altri dubbi della riga */
      if(tbc){ primi.push({op:"cambia", id:v.id, campi:{ora:null}}); if(!("fine" in o) && t("fine")) o.fine=giornataOraScritta(t("fine")); }
      if(v.quando) primi.push({op:"cambia", id:v.id, campi:{quando:null}});   /* le parole le ha tolte la persona, davanti a sé */
    } else if(t("fine") && !/^\d+$/.test(s) && (v.tipo==="orario" || !s)) return {no:uiT("scheda.orari.no.fineSola")};   /* il server toglierebbe anche «Fino alle», che è lì a schermo */
    else if(v.tipo==="pasto"){ if(s) return {no:uiT("scheda.orari.no.ora")}; o.ora=null; }
    else if(!s){ if(v.quando) o.quando=null; else o.ora=null; }
    else { if(/^\d+$/.test(s)) return {no:uiT("scheda.orari.no.ora")}; o.quando=s; delete o.fine; if(p.giorno && p.quando){ o.giorno=p.giorno; o.quando=p.quando; } }
  }
  if(v.tipo==="orario"){
    ["cosa","chi","dove","nota"].forEach(function(k){ if(camb[k]) testo(k); });
    /* «a leggio», «sul palco», «arrivo» messi dall'assistente sono un campo: se la persona li toglie dalla riga, senza dirlo il server li riscrive */
    if(camb.cosa && v.presenza && !/(^|[^a-zà-ù])(a leggio|sul palco|arrivo)(?![a-zà-ù])/i.test(t("cosa"))) o.presenza=null;
    var adesso=pianoStatoCampi(e, c); if(v.stato==="da_chiarire" && adesso==="chiaro") o.stato=null;
    if(v.stato==="confermato" && adesso==="da_chiarire" && pianoStatoCampi(e, z)==="chiaro") o.stato=null;   /* non è più confermato, e che cosa è aperto lo dice già il testo: con «da_chiarire» il server aggiungerebbe parole sue */
    return {ops:primi.concat([{op:"cambia", id:v.id, campi:o}])};
  }
  if(camb.quanti && t("quanti") && !/^[1-9]\d{0,2}$/.test(t("quanti"))) return {no:uiT("scheda.orari.no.quanti")};
  if(camb.paga && /[\d€$£]/.test(t("paga"))) return {no:uiT("scheda.orari.no.paga")};
  if(t("paga") && /[,;:|·?()—–]/.test(t("paga"))) return {no:uiT("scheda.orari.no.pagaVirgole")};   /* i fogli per gli altri tolgono «, paga NOME»: con una virgola ne resterebbe metà */
  var tutti=!v.quale;   /* a parole finora: i campi si scrivono tutti insieme, così il testo si ricompone senza perdere niente */
  ["quanti","dove","se_ne_occupa","paga","nota","stato"].forEach(function(k){ if(camb[k] || tutti) testo(k); });
  /* «da chiarire» si scrive se l'ha detto qualcuno: se manca solo chi ci pensa, o una risposta, lo dice già la riga */
  if(!camb.stato && (tutti || (c.esplicito||"")!==(z.esplicito||""))) o.stato=c.esplicito ? "da_chiarire" : null;
  /* «chi se ne occupa?» era la cosa da chiarire: con un nome è risolta, senza resta scritta */
  if(z.attesa && tutti){ if(!t("se_ne_occupa")) o.nota=[t("nota"), "chi se ne occupa?"].filter(Boolean).join(", "); }
  if(camb.se_ne_occupa && t("se_ne_occupa") && !camb.stato && !z.attesa){
    var senza=orariSenzaDomanda(t("nota"));
    if(senza!==t("nota")) o.nota=senza||null;
  }
  /* la domanda si riconosce solo in fondo alla riga: scritto altro dopo, resta comunque l'ultima */
  if(o.nota && /(^|[,;]\s*)chi se ne occupa\?\s*[,;]/i.test(o.nota)) o.nota=[orariSenzaDomanda(o.nota), "chi se ne occupa?"].filter(Boolean).join(", ");
  if(v.stato==="confermato" && !("stato" in o) && orariStatoCampi(c)==="da_chiarire" && orariStatoCampi(z)==="chiaro") o.stato=null;
  if(camb.cosa || tutti){ var q=orariTitolo(t("cosa")); o.quale=q.quale; o.per_chi=q.per_chi||null; }
  if(!tutti) return {ops:[{op:"cambia", id:v.id, campi:o}]};
  ["giorno","ora","fine"].forEach(function(k){ if(!(k in o)) testo(k); });
  /* solo l'ora di una riga a parole: si cambia quella, il resto della frase resta identico. Se il server non è sicuro, si passa ai campi (`poi`) */
  var pieno=[{op:"cambia", id:v.id, campi:o}];
  return Object.keys(camb).join()==="ora" && o.ora && !o.fine && !o.giorno && z.ora && !z.fine ? {ops:[{op:"cambia", id:v.id, campi:{ora:o.ora}}], poi:pieno} : {ops:pieno};
}
/* il perché di un rifiuto, con parole di chi legge il foglio */
function orariNo(d){
  if(d.errore==="testo_non_convertibile") return uiT("scheda.orari.no.testo");
  if(d.errore!=="forma_non_valida") return d.errore==="non_trovato" ? uiT("scheda.nonTrovata") : uiT("scheda.nonSalvata");
  var t=(d.elenco||[]).join(" ");
  return /viene prima dell'inizio/.test(t)?uiT("scheda.orari.no.fine"):/fine: serve/.test(t)?uiT("scheda.orari.no.fineSola"):/^paga: scrivi/.test(t)?uiT("scheda.orari.no.pagaVirgole"):/^paga:/.test(t)?uiT("scheda.orari.no.paga"):/^quanti:/.test(t)?uiT("scheda.orari.no.quanti"):
    /^giorno: scrivi/.test(t)?uiT("scheda.orari.no.giorno"):/^giorno: di che/.test(t)?uiT("scheda.orari.no.qualeGiorno"):/^giorno: le righe sotto/.test(t)?uiT("scheda.orari.no.sotto"):/ancora che qualcosa/.test(t)?uiT("scheda.piano.resta"):
    /oltre \d+ caratteri|troppe righe/.test(t)?uiT("scheda.orari.no.lunga"):uiT("scheda.nonValida");
}
/* l'indice di riga di ogni voce nel testo (letti alla stessa versione); null = non si ricompone, si rilegge */
function orariPosti(testo, voci){
  var righe=testo.split("\n"), da=0, out=[];
  for(var i=0;i<voci.length;i++){ while(da<righe.length && righe[da]!==voci[i].testo) da++; if(da>=righe.length) return null; out.push(da++); }
  return out;
}
/* Una scrittura. `fatto(perché, risposta, testo)`: perché vuoto = salvata.
   Prima si rilegge: i codici delle voci possono essere di un'altra riga. Si scrive solo se il server è ALLA STESSA VERSIONE del testo che si ha davanti: allora la riga è quella,
   anche fra due uguali in giorni diversi. Altrimenti si ricarica e lo si dice, come nelle altre schede. Se cambia proprio in quell'istante, il server rifiuta la versione. */
function orariScrivi(e, ops, fatto, strada){
  var s=SC, visto=e.gemello; schedaVoceRitrova(); if(e.persa){ fatto(schedaNo("sparita")); schedaDisegna(); return; }
  var davanti=schedaTestoSez(e.sez), posto=e.idx, sua=e.riga; s.salvando=true;   /* fissati al tocco: durante l'attesa non si spostano */ schedaDisegna();
  var chiudi=function(no, d, testo){ s.salvando=false; fatto(no, d, testo); schedaDisegna(); };
  var cambiata=function(){ schedaLeggi(function(){ if(SC!==s){ s.salvando=false; return; } if(s.ed===e) schedaVoceRitrova(); chiudi(uiT("scheda.piano.cambiata")); orariLeggi(s); }); };
  schedaRpc("spazio_leggi", {p_id:s.id, p_spazio:"orari"}, function(d, err){
    if(SC!==s){ s.salvando=false; return; }
    if(err || !d){ chiudi(err==="rete"||!err ? uiT("scheda.serveRete") : schedaErroreTesto(err)); return; }
    /* spento mentre la scheda era aperta: si torna alla strada di sempre */
    if(d.ok!==true && /^(spaz|forma_non_valida)/.test(d.errore||"")){ s.orari=null; e.voce=null; if(strada){ s.salvando=false; strada(); } else { e.persa=true; chiudi(schedaNo("sparita")); } return; }   /* salvando: giorno, fine e campi dei pasti lì non hanno un posto, si riapre la riga */
    if(d.ok!==true || !Array.isArray(d.voci)){ chiudi(orariNo(d), d); return; }
    s.orari={versione:d.versione|0, voci:d.voci};
    /* una rilettura in ritardo può aver cambiato il testo durante l'attesa: quel posto ora è di un'altra riga */
    if(schedaTestoSez(e.sez)!==davanti || davanti.split("\n")[posto]!==sua || (d.versione|0)!==schedaVersioneSez("convocazioni")+schedaVersioneSez("pasti")){ cambiata(); return; }
    var tipo=e.sez==="pasti"?"pasto":"orario", mie=d.voci.filter(function(v){ return v.tipo===tipo; }), v=orariVoce(s, e.sez, posto), prima=schedaTestoSez(e.sez), posti=orariPosti(prima, mie);
    if(!v){ cambiata(); return; }
    e.voce=v;
    /* due righe: l'altra si ritrova ADESSO, coi codici appena letti, e deve essere ancora quella che si vedeva */
    var g=null, due=ops.some(function(o){ return o.gemello || o.scelta; });   /* le due righe di un pasto: scritte insieme, o una allineata all'altra col tocco */
    if(due){
      g=orariGemello(s, {sez:e.sez, n:e.n, voce:v});
      if(!g || !visto || g.voce.testo!==visto.voce.testo || g.mia!==visto.mia || g.ora!==visto.ora){ cambiata(); return; }
    }
    var manda=function(ops, sola){ schedaRpc("spazio_modifica", {p_id:s.id, p_spazio:"orari", p_operazioni:ops.map(function(o){ var x=Object.assign({}, o); x.id=x.gemello ? g.voce.id : v.id; delete x.gemello; delete x.scelta; return x; }), p_versione:s.orari.versione}, function(d, err){
      if(SC!==s){ s.salvando=false; return; }
      if(err || !d){ chiudi(err==="rete"||!err ? uiT("scheda.serveRete") : schedaErroreTesto(err)); return; }
      if(d.errore==="versione_cambiata"){ cambiata(); return; }
      /* il server non sa cambiare l'altra riga: la propria si salva lo stesso, e si dice che l'altra è rimasta com'era */
      if(d.ok!==true && ops.some(function(o){ return o.gemello==="segue"; })){ manda(ops.filter(function(o){ return !o.gemello; }), true); return; }
      if(d.ok!==true){ chiudi(orariNo(d), d); return; }
      if(ops.some(function(o){ return o.gemello || o.scelta; })) d.doppio={ritorno:orariRitorno(v, g, ops), altra:e.sez==="pasti"?"convocazioni":"pasti"};
      if(sola) d.sola=e.sez==="pasti"?"convocazioni":"pasti";
      /* un pasto, a campi o confermato: rimettendo il solo testo il server non saprebbe ricostruirli. «Annulla» ripristina la revisione di prima (testo e campi) */
      if(!ops.some(function(o){ return o.gemello || o.scelta; }) && v.tipo==="pasto" && d.revisione_prima) (d.sezioni||[]).forEach(function(q){ if(q && q.sezione===e.sez) d.campi={prima:d.revisione_prima, versione:q.versione, sez:e.sez}; });
      /* a schermo subito ciò che è salvato, anche se la rilettura non arriva */
      if(d.nessun_cambiamento){ chiudi("", d, prima); return; }
      var via=ops[0].op==="togli", testo=null, tocche=Array.isArray(d.voci)?d.voci:[];   /* tornano solo le voci toccate */
      /* scritte due righe di due sezioni: non si ricompone da qui, si rilegge tutto */
      if(posti && !ops.some(function(o){ return o.gemello || o.scelta; }) && tocche.every(function(x){ return x.tipo!==tipo || mie.some(function(y){ return y.id===x.id; }); })){
        var righe=prima.split("\n"); posti.forEach(function(p, n){ if(via && mie[n].id===v.id){ righe[p]=null; return; } var x=tocche.filter(function(y){ return y.id===mie[n].id; })[0]; if(x) righe[p]=x.testo; });
        testo=righe.filter(function(x){ return x!==null; }).join("\n");
        s.sezioni.forEach(function(z){ if(z.sezione!==e.sez) return; z.testo=testo; (d.sezioni||[]).forEach(function(q){ if(q && q.sezione===e.sez && q.versione) z.versione=q.versione; }); });
        s.rev=Math.max(s.rev|0, d.revisione|0); d.davanti=prima; schedaCopiaSalva(s); chiudi("", d, testo); schedaLeggi(); return;
      }
      schedaLeggi(function(){ if(SC!==s){ s.salvando=false; return; } chiudi("", d, null); orariLeggi(s); });    /* non si ricompone da qui: il testo intero si rilegge prima di chiudere il foglio */
    }); };
    manda(ops);
  });
}
function orariSalva(e, avvisa){
  var s=SC, x=orariOpera(e);
  if(x.no){ e.msg=x.no; schedaDisegna(); return; }
  if(x.testo){ e.voce=null; schedaVoceSalva(); return; }
  if(!x.ops.length){ schedaVoceChiudi(); avvisa(); return; }
  orariManda(e, orariOpsGemello(e, x.ops), x.poi ? orariOpsGemello(e, x.poi) : null, avvisa);
}
function orariManda(e, ops, poi, avvisa){
  var s=SC; if(s.offline){ e.msg=uiT("scheda.serveRete"); schedaDisegna(); return; }
  e.msg="";
  orariScrivi(e, ops, function(no, d, testo){
    if(no && poi && d && d.errore==="forma_non_valida"){ orariManda(e, poi, null, avvisa); return; }
    if(no){ if(s.ed===e) e.msg=e.persa?schedaNo("sparita"):no; return; }
    s.ed=null; s.elim=null; if(avvisa) avvisa();
    if(d.nessun_cambiamento) return;
    pastoDopoSalvato(s, e);
    if(testo===null){
      /* scritte insieme le due righe di un pasto: «Annulla» le rimette tutte e due, in una scrittura sola */
      var x=d.doppio, ritorno=x && x.ritorno;
      s.cambio=ritorno ? {doppio:{versione:d.versione, ops:ritorno}, sez:e.sez, n:e.n, frase:uiT("scheda.pasto.allineati",{ora:orariOraScritta(e, ops)}), msg:""} : null;
      if(ritorno) schedaDisegna(); else schedaAvviso(x ? uiT("scheda.pasto.anche",{dove:schedaDoveNome(x.altra)}) : uiT("scheda.salvata"));
      return;
    }   /* con altre modifiche in mezzo «Annulla» toglierebbe anche quelle */
    giornataDopoSalva(s, e, testo, d.davanti);
    if(d.campi) s.cambio.campi=d.campi;
    if(d.sola) schedaAvviso(uiT("scheda.pasto.rimasta",{dove:schedaDoveNome(d.sola)}));
  });
}
function orariComEra(){
  var s=SC, e=s&&s.ed; if(!e||!e.voce||!e.voce.com_era||s.salvando||schedaSola()) return;
  /* ciò che è scritto e non salvato non si butta senza chiedere */
  if(schedaVoceSporca()){ e.msg=uiT("scheda.orari.no.salvaPrima"); schedaDisegna(); return; }
  schedaVoceRitrova(); var x=orariEra(e); if(!x){ e.msg=e.persa?schedaNo("sparita"):""; schedaDisegna(); return; }
  orariManda(e, x.ops, null, null);
}
function orariElimina(e){
  schedaVoceRitrova();
  var s=SC, prima=schedaTestoSez(e.sez).split("\n"), idx=e.idx;
  var vicina=function(da, passo){ for(var i=da;i>=0 && i<prima.length;i+=passo) if(prima[i].trim()) return prima[i]; return null; };
  if(s.offline){ e.msg=uiT("scheda.serveRete"); schedaDisegna(); return; }
  e.msg="";
  orariScrivi(e, [{op:"togli", id:e.voce.id}], function(no, d, testo){
    if(no){ if(s.ed===e) e.msg=e.persa?schedaNo("sparita"):no; return; }
    s.ed=null; s.cambio=null; s.elim={sez:e.sez, era:prima.join("\n"), idx:idx, riga:e.riga, passata:null, msg:"", anc:{prima:vicina(idx-1,-1), dopo:vicina(idx+1,1), senza:testo}, campi:d.campi||null};   /* testo null: torna fra le sue vicine, non a quel numero di riga */
  }, schedaVoceElimina);
}
