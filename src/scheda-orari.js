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

/* ── un pasto scritto a parole → i suoi campi, o null se qualcosa non ha un posto sicuro. Mai una parola persa: ciò che non si riconosce va in Nota. */
var ORARI_RE_DOVE=/^(?:(?:al|allo|alla|all['’]|ai|in|nel|nella|nei|presso|da|dal|dalla|at|in the|at the)\s+)?(?:ristorante|trattoria|pizzeria|osteria|locanda|bar|foyer|camerin\w*|sala|salone|mensa|hotel|albergo|agriturismo|teatro|palco|retropalco|backstage|cortile|chiostro|canteen|restaurant|dressing room\w*|green room)\b/i;
var ORARI_COLLA=" se ne occupa ci pensa paga persone persona pasti coperti pax alle ore dalle alla da chiarire confermare definire verificare chi ";
function orariParole(t){ return pianoPiega(String(t||"")).replace(/[^a-z0-9]+/g," ").trim().split(" ").filter(Boolean).map(function(w){ return w.replace(/^0+(?=\d)/,""); }); }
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
  testo.split(/[,;]|\s[–—]\s|\s·\s/).forEach(function(p){
    p=p.trim(); if(!p) return;
    var x;
    if(/^\(?\s*(da (chiarire|confermare|definire|verificare)|tbc|to be confirmed)\s*\)?\.?$/i.test(p)){ dubbio=true; return; }
    if(/^(chi )?(se ne occupa|ci pensa)\s*\??\s*:?\s*(da (chiarire|confermare|definire))?\.?$/i.test(p)){ dubbio=true; c.attesa="chi se ne occupa ci pensa"; return; }
    if(!c.quanti && (x=/^(\d{1,3}) (persone|persona|pasti|coperti|pax)$/i.exec(p)) && +x[1]>0){ c.quanti=x[1]; return; }
    if(!c.se_ne_occupa && (x=/^(?:se ne occupa|ci pensa)\s*:?\s+(.+)$/i.exec(p)) && !/\?/.test(p) && !PIANO_RE_DUBBIO.test(p)){ c.se_ne_occupa=x[1]; return; }
    if(!c.paga && (x=/^paga\s+(.+)$/i.exec(p)) && !/[\d?€$£]/.test(p) && !PIANO_RE_DUBBIO.test(p)){ c.paga=x[1]; return; }
    if(!c.dove && ORARI_RE_DOVE.test(p) && !/[\d?]/.test(p)){ c.dove=p; return; }
    nota.push(p);
  });
  c.nota=nota.join(", "); if(dubbio) c.stato="da_chiarire";
  if(chiesto.length && c.se_ne_occupa) return null;   /* «ci pensa» e una domanda insieme: per il server la prima è la risposta */
  if(chiesto.length) c.stato="da_chiarire";
  if(orariTitolo(c.cosa).quale.length>40 || (c.cosa+" "+c.giorno).length>60) return null;
  /* il controllo che blocca: ogni parola di prima deve stare in un campo (o essere una di quelle che il testo riscrive da sé) */
  var ha={}; Object.keys(c).forEach(function(k){ orariParole(c[k]).forEach(function(w){ ha[w]=(ha[w]||0)+1; }); });
  if(chiesto.length) orariParole(chiesto[0]).forEach(function(w){ ha[w]=(ha[w]||0)+1; });
  var persa=orariParole(intero).some(function(w){ if(ha[w]>0){ ha[w]--; return false; } return ORARI_COLLA.indexOf(" "+w+" ")<0 && w!=="tbc" && w!=="to" && w!=="be" && w!=="confirmed"; });
  return persa ? null : c;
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
    c.cosa=[T("quale"), T("per_chi")].filter(Boolean).join(" "); c.stato=c.stato==="da_chiarire" || v.chiesto_a ? "da_chiarire" : "";
  } else c=orariDividi(e.riga);
  e.voce=v; if(!c) return;   /* a parole: il foglio di sempre, ma si salva la sola riga */
  if(v.tipo==="pasto") e.tipo="pasto";
  e.campi0=c; e.campi=Object.assign({}, c);
}
function orariStatoCampi(c){ return c.stato==="da_chiarire" ? "da_chiarire" : pianoStatoPiano([c.cosa, c.ora, c.dove, c.se_ne_occupa, c.paga, c.nota].join(" | ")); }
/* l'interruttore «Da chiarire» di un pasto: è un campo, non una parola in più nel testo */
function orariStato(e, v){
  if(v==="da_chiarire") e.campi.stato="da_chiarire"; else { e.campi=pianoChiarisci(Object.assign({}, e.campi, {stato:""})); }
  if(v==="chiaro" && orariStatoCampi(e.campi)!=="chiaro") e.msg=uiT("scheda.piano.resta");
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
  return ed.voce && ed.voce.com_era ? '<button type="button" class="pg-comera" data-sc="po-comera"'+(salva?" disabled":"")+'>'+schedaEsc(uiT("scheda.orari.rimetti"))+'</button>' : "";
}

/* ── dai campi cambiati alle operazioni. {ops} o {no:perché}; ops vuoto = niente è cambiato */
function orariOpera(e){
  var v=e.voce, c=e.campi, z=e.campi0, camb={}, t=function(k){ return pianoUnaRiga(c[k]).trim(); }, o={}, primi=[];
  if(!ORARI_CAMPI[v.tipo] || (v.tipo==="pasto" && e.tipo!=="pasto")){   /* un pasto a parole: la riga intera */
    var nuova=pianoRigaModifica(e.riga, {tipo:e.tipo, col:e.col, campi:z}, c); if(nuova===e.riga) return {ops:[]};
    var corpo=pianoPezzi(nuova).corpo; return corpo ? {ops:[{op:"cambia", id:v.id, campi:{testo:corpo}}]} : {no:schedaNo("vuota")};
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
    var s=giornataOraScritta(t("ora"))||t("ora"), p=pianoOraPiano(s), tbc=v.tipo==="orario" && /\(\s*tbc\s*\)/i.test(z.ora) && !/tbc/i.test(s);
    if(p.ora && !/tbc/i.test(s)){
      o.ora=p.ora; if(p.fine) o.fine=p.fine; if(p.giorno) o.giorno=p.giorno;
      /* «(TBC)» va via svuotando la cella e riscrivendola: «confermato» toccherebbe anche gli altri dubbi della riga */
      if(tbc){ primi.push({op:"cambia", id:v.id, campi:{ora:null}}); if(!("fine" in o) && t("fine")) o.fine=giornataOraScritta(t("fine")); }
      if(v.quando) primi.push({op:"cambia", id:v.id, campi:{quando:null}});   /* le parole le ha tolte la persona, davanti a sé */
    } else if(v.tipo==="pasto"){ if(s) return {no:uiT("scheda.orari.no.ora")}; o.ora=null; }
    else if(!s){ if(v.quando) o.quando=null; else o.ora=null; }
    else { if(camb.fine && t("fine")) return {no:uiT("scheda.orari.no.fineSola")}; if(/^\d+$/.test(s)) return {no:uiT("scheda.orari.no.ora")}; o.quando=s; delete o.fine; if(p.giorno && p.quando){ o.giorno=p.giorno; o.quando=p.quando; } }
  }
  if(v.tipo==="orario"){
    ["cosa","chi","dove","nota"].forEach(function(k){ if(camb[k]) testo(k); });
    if(v.stato==="da_chiarire" && pianoStatoCampi(e, c)==="chiaro") o.stato=null;
    return {ops:primi.concat([{op:"cambia", id:v.id, campi:o}])};
  }
  if(camb.quanti && t("quanti") && !/^[1-9]\d{0,2}$/.test(t("quanti"))) return {no:uiT("scheda.orari.no.quanti")};
  if(camb.paga && /[\d€$£]/.test(t("paga"))) return {no:uiT("scheda.orari.no.paga")};
  if(t("paga") && /[,;:|·?()—–]/.test(t("paga"))) return {no:uiT("scheda.orari.no.pagaVirgole")};   /* i fogli per gli altri tolgono «, paga NOME»: con una virgola ne resterebbe metà */
  var tutti=!v.quale;   /* a parole finora: i campi si scrivono tutti insieme, così il testo si ricompone senza perdere niente */
  ["quanti","dove","se_ne_occupa","paga","nota","stato"].forEach(function(k){ if(camb[k] || tutti) testo(k); });
  /* «chi se ne occupa?» era la cosa da chiarire: con un nome è risolta, senza resta scritta */
  if(z.attesa && tutti){ if(!t("se_ne_occupa")) o.nota=["chi se ne occupa?", t("nota")].filter(Boolean).join(", "); else if(!camb.stato) o.stato=null; }
  if(camb.se_ne_occupa && t("se_ne_occupa") && !camb.stato && !z.attesa){
    var senza=t("nota").split(/\s*[,;]\s*/).filter(function(p){ return !/^chi se ne occupa\?$/i.test(p); }).join(", ");
    if(senza!==t("nota")){ o.nota=senza||null; o.stato=null; } else if(orariDomande(e.riga).length) o.stato=null;
  }
  if(camb.cosa || tutti){ var q=orariTitolo(t("cosa")); o.quale=q.quale; o.per_chi=q.per_chi||null; }
  if(!tutti) return {ops:[{op:"cambia", id:v.id, campi:o}]};
  ["giorno","ora","fine"].forEach(function(k){ if(!(k in o)) testo(k); });
  /* solo l'ora di una riga a parole: si cambia quella, il resto della frase resta identico. Se il server non è sicuro, si passa ai campi (`poi`) */
  var pieno=[{op:"cambia", id:v.id, campi:o}];
  return Object.keys(camb).join()==="ora" && o.ora && z.ora && !z.fine ? {ops:[{op:"cambia", id:v.id, campi:{ora:o.ora}}], poi:pieno} : {ops:pieno};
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
/* Le righe del testo che ho davanti sono, una per una, le voci appena lette? → l'indice di riga di ogni voce, altrimenti null */
function orariPosti(sez, testo, voci){
  var righe=testo.split("\n"), da=0, out=[];
  for(var i=0;i<voci.length;i++){ while(da<righe.length && righe[da]!==voci[i].testo) da++; if(da>=righe.length) return null; out.push(da++); }
  return out.length+(sez==="convocazioni" ? 2 : 0)>=righe.filter(function(r){ return r.trim(); }).length ? out : null;
}
/* Una scrittura. `fatto(perché, risposta, testo)`: perché vuoto = salvata.
   Prima si rilegge: i codici delle voci possono essere di un'altra riga se nel frattempo ne è entrata una sopra. La riga si ritrova dal suo TESTO, mai dal codice di prima; se non è
   quella, non si scrive. Se cambia proprio in quell'istante il server rifiuta la versione, e si riprova una volta sola. */
function orariScrivi(e, ops, fatto, seconda){
  var s=SC; schedaVoceRitrova(); if(e.persa){ fatto(schedaNo("sparita")); schedaDisegna(); return; }
  s.salvando=true; schedaDisegna();
  var chiudi=function(no, d, testo){ s.salvando=false; fatto(no, d, testo); schedaDisegna(); };
  var cambiata=function(){ schedaLeggi(function(){ if(SC!==s) return; if(s.ed===e) schedaVoceRitrova(); chiudi(uiT("scheda.piano.cambiata")); orariLeggi(s); }); };
  schedaRpc("spazio_leggi", {p_id:s.id, p_spazio:"orari"}, function(d, err){
    if(SC!==s) return;
    if(err || !d){ chiudi(err==="rete"||!err ? uiT("scheda.serveRete") : schedaErroreTesto(err)); return; }
    if(d.ok!==true || !Array.isArray(d.voci)){ chiudi(orariNo(d), d); return; }
    s.orari={versione:d.versione|0, voci:d.voci};
    var tipo=e.sez==="pasti"?"pasto":"orario", mie=d.voci.filter(function(v){ return v.tipo===tipo; }), v=orariVoce(s, e.sez, e.idx), prima=schedaTestoSez(e.sez), posti=orariPosti(e.sez, prima, mie);
    /* una riga senza «Etichetta:» vale per quella che ha sopra: se intorno è cambiato qualcosa non si scrive */
    if(!v || (!posti && e.sez==="pasti" && e.tipo==="etic" && !e.campi0.etichetta)){ cambiata(); return; }
    e.voce=v;
    schedaRpc("spazio_modifica", {p_id:s.id, p_spazio:"orari", p_operazioni:ops.map(function(o){ return Object.assign({}, o, {id:v.id}); }), p_versione:s.orari.versione}, function(d, err){
      if(SC!==s) return;
      if(err || !d){ chiudi(err==="rete"||!err ? uiT("scheda.serveRete") : schedaErroreTesto(err)); return; }
      if(d.errore==="versione_cambiata"){ s.salvando=false; if(seconda) cambiata(); else orariScrivi(e, ops, fatto, true); return; }
      if(d.ok!==true){ chiudi(orariNo(d), d); return; }
      /* a schermo subito ciò che è salvato, anche se la rilettura non arriva */
      if(d.nessun_cambiamento){ chiudi("", d, prima); return; }
      var via=ops[0].op==="togli", testo=null, tocche=Array.isArray(d.voci)?d.voci:[];   /* tornano solo le voci toccate */
      if(posti && tocche.every(function(x){ return x.tipo!==tipo || mie.some(function(y){ return y.id===x.id; }); })){
        var righe=prima.split("\n"); posti.forEach(function(p, n){ if(via && mie[n].id===v.id){ righe[p]=null; return; } var x=tocche.filter(function(y){ return y.id===mie[n].id; })[0]; if(x) righe[p]=x.testo; });
        testo=righe.filter(function(x){ return x!==null; }).join("\n");
        s.sezioni.forEach(function(z){ if(z.sezione!==e.sez) return; z.testo=testo; (d.sezioni||[]).forEach(function(q){ if(q && q.sezione===e.sez && q.versione) z.versione=q.versione; }); });
        schedaCopiaSalva(s); chiudi("", d, testo); schedaLeggi(); return;
      }
      schedaLeggi(function(){ if(SC!==s) return; chiudi("", d, null); orariLeggi(s); });   /* altre righe erano cambiate: il testo intero si rilegge prima di chiudere il foglio */
    });
  });
}
function orariSalva(e, avvisa){
  var s=SC, x=orariOpera(e);
  if(x.no){ e.msg=x.no; schedaDisegna(); return; }
  if(!x.ops.length){ schedaVoceChiudi(); avvisa(); return; }
  orariManda(e, x.ops, x.poi, avvisa);
}
function orariManda(e, ops, poi, avvisa){
  var s=SC; if(s.offline){ e.msg=uiT("scheda.serveRete"); schedaDisegna(); return; }
  e.msg="";
  orariScrivi(e, ops, function(no, d, testo){
    if(no && poi && d && d.errore==="forma_non_valida"){ orariManda(e, poi, null, avvisa); return; }
    if(no){ if(s.ed===e) e.msg=e.persa?schedaNo("sparita"):no; return; }
    s.ed=null; s.elim=null; if(avvisa) avvisa();
    if(d.nessun_cambiamento) return;
    if(testo===null){ s.cambio=null; schedaAvviso(uiT("scheda.salvata")); return; }   /* con altre modifiche in mezzo «Annulla» toglierebbe anche quelle */
    giornataDopoSalva(s, e, testo); s.cambio.rev=d.revisione_prima|0; s.cambio.revDopo=d.revisione|0;
  });
}
function orariComEra(){
  var s=SC, e=s&&s.ed; if(!e||!e.voce||!e.voce.com_era||s.salvando||schedaSola()) return;
  orariManda(e, [{op:"com_era", id:e.voce.id}], null, null);
}
function orariElimina(e){
  var s=SC, prima=schedaTestoSez(e.sez).split("\n"), idx=e.idx;
  var vicina=function(da, passo){ for(var i=da;i>=0 && i<prima.length;i+=passo) if(prima[i].trim()) return prima[i]; return null; };
  if(s.offline){ e.msg=uiT("scheda.serveRete"); schedaDisegna(); return; }
  e.msg="";
  orariScrivi(e, [{op:"togli", id:e.voce.id}], function(no, d, testo){
    if(no){ if(s.ed===e) e.msg=e.persa?schedaNo("sparita"):no; return; }
    var senza=testo===null ? schedaTestoSez(e.sez) : testo;
    s.ed=null; s.cambio=null; s.elim={sez:e.sez, idx:idx, riga:e.riga, passata:null, msg:"", rev:testo===null?0:d.revisione_prima|0, revDopo:d.revisione|0, anc:{prima:vicina(idx-1,-1), dopo:vicina(idx+1,1), senza:senza}};
  });
}
/* «Annulla»: torna la versione di prima, con i suoi campi, solo se da allora nessuno ha scritto niente nella scheda; altrimenti la strada di sempre, che confronta la versione
   della sezione e non copre le modifiche degli altri. true = ci pensa lui. `strada`: la strada di sempre */
function orariAnnulla(x, dopo, fine, strada){
  var s=SC; if(!x.rev || !x.revDopo || !s.orari || schedaTestoSez(x.sez)!==dopo) return false;
  s.salvando=true; schedaDisegna();
  var male=function(err){ s.salvando=false; fine(err==="rete"?uiT("scheda.serveRete"):uiT("scheda.nonSalvata")); schedaDisegna(); };
  schedaRpc("scheda_leggi", {p_id:s.id}, function(d, err){
    if(SC!==s) return;
    if(err||!d||d.ok!==true){ male(err); return; }
    if((d.revisione|0)!==x.revDopo){ s.salvando=false; x.rev=0; strada(); return; }
    schedaRpc("scheda_ripristina", {p_id:s.id, p_revisione:x.rev, p_sezione:x.sez}, function(d, err){
      if(SC!==s) return;
      if(err||!d||d.ok!==true){ male(err); return; }
      s.salvando=false; fine(""); schedaLeggi();
    });
  });
  return true;
}
