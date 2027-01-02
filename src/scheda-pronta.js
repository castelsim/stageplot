/* LA GIORNATA PRONTA (02/01/2027, lotto 1, approvata da Simone): le voci che un concerto ha di sicuro, e dove vanno.
   Solo regole: nessun DOM, nessuna rete, nessun salvataggio; «oggi» e la lingua arrivano da fuori. Nessuna ora inventata: l'unica che si scrive
   è quella d'inizio, se è data. Le righe già scritte non si toccano: si aggiungono righe, o si riempie una cella di una riga pronta.
   La usano il sito e, nella copia generata supabase/functions/_shared/scheda-pronta.js, il connettore. Catalogo: src/giornata-voci.json.
   Usa pianoPiega, pianoColonne, pianoCampi, pianoRigaModifica, pianoControlla, pianoOraPiano, pianoNaturale, pianoVoci, pianoPastiLetti,
   pianoData, pianoGiorni (scheda-piano.js), giornataSenzaOra, giornataDateIn, giornataGruppiPasto (scheda-giornata.js), ORARI_RE_DOVE
   (scheda-orari.js), schedaCelle, schedaRigaMd, organicoGruppoDi, organicoPosti (template). */
var PRONTA_VOCI=/*__GIORNATA_VOCI__*/null;
var PRONTA_TESTA="| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|";
/* cena dell'orchestra: dalle 20:30 fra prova e concerto; dalle 18:30 «prima o dopo»; prima non c'è. Quella dei tecnici, se si comincia prima
   delle 18:30, è dopo il concerto. Prima delle 15 (mattina, primo pomeriggio) nessuna cena. */
var PRONTA_CENA_FRA=20*60+30, PRONTA_CENA_DUBBIO=18*60+30, PRONTA_CENA_MAI=15*60;
/* «solo se è sicuro»: meno archi possono essere un quartetto, pochi coristi i vocalist di una band */
var PRONTA_ARCHI_MINIMI=8, PRONTA_CORO_MINIMO=12;

function prontaPiana(s){ return pianoPiega(s).replace(/[’'`]/g," ").replace(/\s+/g," ").trim(); }
function prontaLingua(l){ return l==="en" ? "en" : "it"; }
function prontaDaChiarire(lang){ return prontaLingua(lang)==="en" ? "to be confirmed" : "da chiarire"; }
function prontaOraNetta(x){ var m=/^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(x||"").trim()); return m ? pianoDue(+m[1])+":"+m[2] : ""; }
function prontaVoceCatalogo(cod){ return PRONTA_VOCI.filter(function(v){ return v.cod===cod; })[0]; }
/* i nomi degli ospiti; `true` = ci sono ospiti ma non si sa chi (una voce sola) */
function prontaOspiti(x){
  if(x===true) return [""];
  var visti={};
  return (Array.isArray(x)?x:[]).map(function(n){ return String(n==null?"":n).replace(/\s+/g," ").trim(); })
    .filter(function(n){ var k=prontaPiana(n); if(!n || visti[k]) return false; visti[k]=true; return true; });
}
function prontaChiaveOspite(nome){ return nome ? "arrivo_ospite:"+prontaPiana(nome) : "arrivo_ospite"; }

/* ── le voci di QUESTO concerto, in ordine ──
   opz = {inizio:"HH:MM"|"", attori:{band, orchestra, vocalist, coro, service}, ospiti:[nomi]|true, luogo, lang}
   → [{chiave, cod, ordine, argomento, celle:{ora, cosa, chi, dove, nota}}] */
function prontaVoci(opz){
  var o=opz||{}, a=o.attori||{}, L=prontaLingua(o.lang), C=prontaOraNetta(o.inizio), min=C ? +C.slice(0,2)*60 + +C.slice(3) : null;
  var orchestra=!!(a.orchestra||a.vocalist), service=!!a.service, out=[];
  var metti=function(v, ordine, chiave, celle){ out.push({chiave:chiave, cod:v.cod, ordine:ordine, argomento:v.argomento, celle:celle}); };
  PRONTA_VOCI.forEach(function(v){
    var t=v[L], q=v.quando, nota="", ordine=v.ordine;
    var celle={ora:prontaDaChiarire(L), cosa:t.cosa, chi:v.chi_da_service && !service ? "" : t.chi, dove:t.dove, nota:""};
    if(q==="ospite"){
      prontaOspiti(o.ospiti).forEach(function(n){
        metti(v, ordine, prontaChiaveOspite(n), {ora:celle.ora, cosa:n ? t.cosa.replace("{nome}", function(){ return n; }) : t.cosa_senza, chi:n || t.chi_senza, dove:t.dove, nota:""});
      });
      return;
    }
    if(q==="service" && !service) return;
    if(q==="coro" && !a.coro) return;
    if(q==="band" && !a.band) return;
    if(q==="orchestra" && !orchestra) return;
    if(q==="prova" && (a.band || orchestra)) return;
    if(q==="cena_orchestra"){
      if(!orchestra || (min!==null && min<PRONTA_CENA_DUBBIO)) return;
      celle.nota=min===null ? t.se_ce : min<PRONTA_CENA_FRA ? t.prima_o_dopo : "";
    }
    if(q==="cena_tecnici"){
      if(!service || (min!==null && min<PRONTA_CENA_MAI)) return;
      if(min!==null && min<PRONTA_CENA_DUBBIO) ordine=prontaVoceCatalogo("concerto").ordine+5;   /* dopo il concerto */
    }
    if(v.cod==="concerto"){ if(C) celle.ora=C; celle.dove=String(o.luogo||"").replace(/\s+/g," ").trim(); }
    metti(v, ordine, v.cod, celle);
  });
  return out.sort(function(x,y){ return x.ordine-y.ordine; });   /* l'ordine di partenza resta fra voci pari (gli ospiti) */
}

/* ── che cosa copre una riga scritta: le chiavi delle voci che non vanno aggiunte (italiano e inglese) ── */
var PRONTA_GRUPPI={
  band:/\bband\b/, orchestra:/\b(orchestra|orchestrali|archi|fiati|ottoni|legni|percussioni|strings|brass|vocalist\w*|cantant[ei]|singers?|vocals)\b/,
  musicisti:/\b(musicisti|musicians|artisti|artists|cast)\b/, tutti:/\b(tutti|everyone)\b/, coro:/\b(coro|corale|coristi|choir)\b/,
  tecnici:/\b(tecnic[aio]|tecnici|service|fonic\w*|crew|staff|technicians)\b/, ospiti:/\b(ospit[ei]|guests?|solist[aie]|soloists?)\b/
};
function prontaGruppi(t){ var g={}; Object.keys(PRONTA_GRUPPI).forEach(function(k){ g[k]=PRONTA_GRUPPI[k].test(t); }); return g; }
function prontaCopre(cosa, chi, ospiti){
  var c=prontaPiana(cosa), h=prontaPiana(chi), g=prontaGruppi(c+" · "+h), out=[];
  var su=function(k){ if(out.indexOf(k)<0) out.push(k); };
  var musicisti=function(){
    if(g.band || g.musicisti || g.tutti) su("band_leggio");
    if(g.orchestra || g.musicisti || g.tutti) su("orchestra_leggio");
  };
  if(/smontagg|\bload.?out\b|\bstrike\b|tear.?down/.test(c)) su("smontaggio");
  if(/scaric|\bload.?in\b|\bget.?in\b/.test(c)) su("arrivo_scarico");
  if(/palco pronto|palco finito|fine (del )?montaggio|stage ready|stage set\b/.test(c)) su("palco_pronto");
  if(/\bcen[ae]\b|\bdinner\b|\bsupper\b/.test(c)){
    /* «Cena» per tutti, o senza dire di chi, vale le due cene */
    var tutti=g.tutti || !(g.band || g.orchestra || g.musicisti || g.coro || g.tecnici || g.ospiti);
    if(tutti || g.orchestra || g.musicisti) su("cena_orchestra");
    if(tutti || g.tecnici) su("cena_tecnici");
    return out;
  }
  var prova=/sound.?check|line.?check|\bprov[ae]\b|\brehearsals?\b/.test(c);
  var arrivo=/\barriv[oi]\b|\barrival\b/.test(c), chiamata=/\ba leggio\b|on the stand|\bconvocazion|\bcall\b|\britrovo\b|\bsul palco\b/.test(c);
  var nomi=prontaOspiti(ospiti).filter(function(n){ return !!n; });
  /* l'arrivo di un ospite; se la riga è di prove vale anche come «Prova» */
  var suoi=nomi.filter(function(n){
    var k=prontaPiana(n).replace(/[.*+?^${}()|[\]\\]/g,"\\$&"), re=new RegExp("(^|[^a-z0-9])"+k+"($|[^a-z0-9])");
    return c===prontaPiana(n) || ((arrivo || chiamata) && (re.test(c) || re.test(h)));
  });
  if(!suoi.length && g.ospiti && (arrivo || chiamata)) suoi=nomi.length ? nomi : [""];
  suoi.forEach(function(n){ su(prontaChiaveOspite(n)); });
  if(suoi.length && !prova) return out;
  if(prova){ su("prova"); if(g.band || g.musicisti) su("band_leggio"); if(g.orchestra || g.musicisti) su("orchestra_leggio"); return out; }
  if(!/brindisi|rinfresc|\btoast\b|\breception\b|\bporte\b|\bdoors\b/.test(c) && /^(inizio (del |dello )?)?(concerto|spettacolo)\b|^(start of (the )?)?(concert|show)\b/.test(c)) su("concerto");
  if(arrivo || chiamata){
    musicisti();
    if(g.coro || g.tutti) su("arrivo_coro");
    if(g.tecnici) su("arrivo_scarico");
    if(!(g.band || g.orchestra || g.musicisti || g.tutti || g.coro || g.tecnici)){
      if(chiamata){ su("band_leggio"); su("orchestra_leggio"); }
      /* «Arrivo» da solo è l'arrivo e scarico; «Arrivo di Nico» è l'arrivo di una persona */
      else if(!h || h==="service") { if(!/\b(arrivo|arrival) (di|del|della|dei|degli|dell|of) /.test(c)) su("arrivo_scarico"); }
    }
  }
  return out;
}

/* ── la tabella degli orari ── */
/* «GG/MM» del concerto, "" se non si sa */
function prontaGiorno(info, evDate){ var iso=pianoData(info, evDate); return iso ? iso.slice(8,10)+"/"+iso.slice(5,7) : ""; }
/* {errore} oppure {col, righe:[{i, riga, ora (cella), giorno, cosa, chi, dove, nota}], giorni:bool} */
function prontaLeggi(conv){
  var t=String(conv==null?"":conv);
  if(t.trim()){ var no=pianoControlla("convocazioni", t); if(no) return {errore:no}; }
  var col=pianoColonne(t), righe=[], ultimo="";
  t.split("\n").forEach(function(riga, i){
    var c=schedaCelle(riga); if(!c) return;
    if(c.every(function(x){ return /^:?-*:?$/.test(x); }) || /^(ora|orario)$/i.test(c[0]||"")) return;
    var v=function(k){ return col[k]>=0 ? (c[col[k]]||"") : ""; };
    ultimo=pianoOraPiano(v("ora")).giorno || ultimo;
    righe.push({i:i, riga:riga, ora:v("ora"), giorno:ultimo, cosa:v("cosa"), chi:v("chi"), dove:v("dove"), nota:v("nota")});
  });
  return {col:col, righe:righe};
}
/* il giorno del concerto fra le righe: {casa, piu (ci sono altri giorni), dentro(riga)} o {errore:"giorno"} */
function prontaCasa(righe, casa){
  var giorni=righe.map(function(r){ return r.giorno; }).filter(function(g, i, a){ return g && a.indexOf(g)===i; });
  if(!casa && giorni.length>1) return {errore:"giorno"};
  var piu=!!casa && giorni.some(function(g){ return g!==casa; });
  /* una riga senza giorno è del giorno del concerto */
  return {casa:casa, piu:piu, dentro:function(r){ return !piu || (r.giorno||casa)===casa; }};
}
function prontaNomiRiga(r){ var m=/^(?:arrivo di|arrival of)\s+(.+)$/i.exec(String(r.cosa||"").trim()); return m ? [m[1].trim()] : []; }
/* l'indice di riga del testo davanti al quale inserire una voce di ordine `x` */
function prontaPosto(testo, righe, D, x, inizio, ospiti){
  var concerto=prontaVoceCatalogo("concerto").ordine, lo=null, hi=null;
  var blocco=righe.filter(D.dentro);
  blocco.forEach(function(r){
    var ordini=prontaCopre(r.cosa, r.chi, ospiti.concat(prontaNomiRiga(r))).map(function(k){ return prontaVoceCatalogo(k.split(":")[0]).ordine; });
    var rango=ordini.length ? Math.min.apply(null, ordini) : null;
    /* una riga che non si riconosce ma ha un'ora dal concerto in poi: ciò che viene prima del concerto va sopra di lei */
    var ora=pianoOraPiano(r.ora).ora, poi=rango===null && !!inizio && !!ora && (ora>=inizio || (ora<"05:00" && inizio>="18:00"));
    if(rango!==null && rango<=x) lo=r;
    if(!hi && ((rango!==null && rango>x) || (poi && x<=concerto))) hi=r;
  });
  if(lo && (!hi || lo.i<hi.i)) return lo.i+1;
  if(hi) return hi.i;
  if(lo) return lo.i+1;
  if(blocco.length) return blocco[blocco.length-1].i+1;
  var dopo=righe.filter(function(r){ return D.casa && r.giorno && prontaDopo(r.giorno, D.casa); })[0];
  if(dopo) return dopo.i;
  var l=testo.split("\n"), n=l.length; while(n && !l[n-1].trim()) n--;
  return n;
}
/* il giorno «GG/MM» `a` viene dopo `b` (a cavallo d'anno gennaio viene dopo dicembre) */
function prontaDopo(a, b){
  var k=function(g){ return +g.slice(3)*100 + +g.slice(0,2); }, d=k(a)-k(b);
  return d>600 ? false : d<-600 ? true : d>0;
}
function prontaMetti(conv, voce, D, inizio, ospiti){
  var testo=String(conv==null?"":conv); if(!testo.trim()) testo=PRONTA_TESTA;
  var L=prontaLeggi(testo); if(L.errore) return {errore:L.errore};
  var righe=testo.split("\n"), testa=schedaCelle(righe.filter(function(r){ return r.trim(); })[0]);
  var celle=testa.map(function(){ return ""; });
  Object.keys(voce.celle).forEach(function(k){ var j=L.col[k]; if(j>=0 && j<celle.length) celle[j]=voce.celle[k]; });
  if(D.piu && L.col.ora>=0) celle[L.col.ora]=D.casa+" "+celle[L.col.ora];
  var idx=prontaPosto(testo, L.righe, D, voce.ordine, inizio, ospiti);
  righe.splice(idx, 0, schedaRigaMd(celle)+(/\r\n/.test(testo) && idx<righe.length ? "\r" : ""));
  var out=righe.join("\n"), no=pianoControlla("convocazioni", out);
  return no ? {errore:no} : {testo:out, idx:idx};
}

/* i pasti già scritti nella sezione Pasti (e nelle righe libere che la Giornata legge): le cene coperte */
function prontaCenePasti(pasti, casa){
  var out=[];
  pianoPastiLetti(pianoVoci(pasti)).forEach(function(v){
    var q=v.letto || v; if(!q.etichetta) return;
    var date=giornataDateIn(q.etichetta); if(casa && date.length && date[0].giorno!==casa) return;
    var gruppi=giornataGruppiPasto({etichetta:q.etichetta, testo:String(q.testo||"").replace(/(^|[,;·(]\s*)(?:solo|only)\s+/gi,"$1")});
    prontaCopre(q.etichetta, gruppi).forEach(function(k){ if(/^cena_/.test(k)) out.push(k); });
  });
  return out;
}

/* tutto ciò che serve per proporre e aggiungere: {errore} oppure {L, D, inizio, opz, voci, presenti} */
function prontaQuadro(testi, opz){
  var t=testi||{}, o=opz||{};
  if(o.conferenza) return {errore:"conferenza"};
  var iso=pianoData(t.info, o.evDate);
  if(o.oggi && iso && pianoGiorni(iso, o.oggi)===null) return {errore:"passata"};
  var L=prontaLeggi(t.convocazioni); if(L.errore) return {errore:L.errore};
  var D=prontaCasa(L.righe, prontaGiorno(t.info, o.evDate)); if(D.errore) return {errore:D.errore};
  var ospiti=prontaOspiti(o.ospiti), coperte={}, scritte=[];
  L.righe.filter(D.dentro).forEach(function(r){
    prontaCopre(r.cosa, r.chi, ospiti).forEach(function(k){
      coperte[k]=true;
      var ora=k==="concerto" && pianoOraPiano(r.ora).ora; if(ora && scritte.indexOf(ora)<0) scritte.push(ora);
    });
  });
  prontaCenePasti(t.pasti, D.casa).forEach(function(k){ coperte[k]=true; });
  /* l'ora d'inizio: quella dell'evento o quella della riga Concerto; se non dicono la stessa cosa non si sceglie */
  var data=prontaOraNetta(o.inizio);
  if(data && scritte.indexOf(data)<0) scritte.push(data);
  var inizio=scritte.length===1 ? scritte[0] : "";
  var voci=prontaVoci({inizio:inizio, attori:o.attori, ospiti:o.ospiti, luogo:o.luogo, lang:o.lang});
  return {L:L, D:D, inizio:inizio, ospiti:ospiti.filter(function(n){ return !!n; }), voci:voci,
    presenti:voci.filter(function(v){ return coperte[v.chiave]; }).map(function(v){ return v.chiave; })};
}
/* ── che cosa manca ──
   testi = {convocazioni, pasti, info} (il testo delle sezioni); opz = quelle di prontaVoci più {evDate, oggi, conferenza, offerte:[chiavi già offerte]}
   → {errore:"conferenza"|"passata"|"libera"|"giorno"|"righe"|"piena"|"nascosti"}
   oppure {mancanti:[voce + {dopo: indice della riga del testo dopo cui va, -1 in testa}], presenti:[chiavi], inizio, giorno} */
function prontaDaAggiungere(testi, opz){
  var Q=prontaQuadro(testi, opz); if(Q.errore) return {errore:Q.errore};
  var offerte=(opz&&opz.offerte)||[], conv=String((testi&&testi.convocazioni)||"");
  var mancanti=Q.voci.filter(function(v){ return Q.presenti.indexOf(v.chiave)<0 && offerte.indexOf(v.chiave)<0; });
  mancanti.forEach(function(v){ v.dopo=prontaPosto(conv, Q.L.righe, Q.D, v.ordine, Q.inizio, Q.ospiti)-1; });
  return {mancanti:mancanti, presenti:Q.presenti, inizio:Q.inizio, giorno:Q.D.casa};
}
/* una voce sola al suo posto: {testo, idx} o {errore}. opz = {info, evDate, inizio, ospiti} */
function prontaInserisci(conv, voce, opz){
  var o=opz||{}, L=prontaLeggi(conv); if(L.errore) return {errore:L.errore};
  var D=prontaCasa(L.righe, prontaGiorno(o.info, o.evDate)); if(D.errore) return {errore:D.errore};
  return prontaMetti(conv, voce, D, prontaOraNetta(o.inizio), prontaOspiti(o.ospiti));
}
/* le aggiunge tutte (o solo le chiavi di `scelte`): {testo, aggiunte:[voci], presenti, inizio} o {errore} (e allora non si scrive niente) */
function prontaPrepara(testi, opz, scelte){
  var Q=prontaQuadro(testi, opz); if(Q.errore) return {errore:Q.errore};
  var d=prontaDaAggiungere(testi, opz), testo=String((testi&&testi.convocazioni)||""), aggiunte=[];
  for(var i=0;i<d.mancanti.length;i++){
    var v=d.mancanti[i]; if(scelte && scelte.indexOf(v.chiave)<0) continue;
    var r=prontaMetti(testo, v, Q.D, Q.inizio, Q.ospiti); if(r.errore) return {errore:r.errore};
    testo=r.testo; aggiunte.push(v);
  }
  return {testo:testo, aggiunte:aggiunte, presenti:Q.presenti, inizio:Q.inizio};
}

/* ── LA RIGA VELOCE RIEMPIE LA VOCE PRONTA («19 cena») ── */
var PRONTA_RE_PAROLE_VUOTE=/^(a|al|alla|di|del|della|dell|dei|degli|il|la|the|of|on|leggio|stand|arrivo|arrival)$/;
/* la cella Dove o Nota scritta da noi, in una delle due lingue */
function prontaNostra(cella, campo){
  var x=String(cella||"").trim(), v=prontaVoceCatalogo("cena_orchestra");
  return ["it","en"].some(function(l){ return campo==="dove" ? x===v[l].dove : x===v[l].prima_o_dopo || x===v[l].se_ce; });
}
/* le righe pronte (senza ora) a cui la riga scritta si riferisce */
function prontaCandidate(conv, n, opz){
  var o=opz||{}, L=prontaLeggi(conv); if(L.errore) return null;
  var D=prontaCasa(L.righe, prontaGiorno(o.info, o.evDate)); if(D.errore) return null;
  var attese=L.righe.filter(function(r){ return D.dentro(r) && giornataSenzaOra(r.ora); });
  /* un ospite si chiama per nome, anche solo in parte: «17:30 arrivo Nico» */
  var parole=prontaPiana(n.cosa).split(/[^a-z0-9]+/).filter(function(w){ return w && !PRONTA_RE_PAROLE_VUOTE.test(w); });
  var ospiti=parole.length ? attese.filter(function(r){
    var nome=prontaNomiRiga(r)[0]; if(!nome) return false;
    var sue=prontaPiana(nome).split(/[^a-z0-9]+/);
    return parole.every(function(w){ return sue.indexOf(w)>=0; });
  }) : [];
  var chiesto=prontaCopre(n.cosa, "");
  /* solo il gruppo («15:00 band»): il suo leggio */
  var solo=prontaPiana(n.cosa);
  if(/^(band|orchestra|coro|choir|vocalist)$/.test(solo)) chiesto=[solo==="band" ? "band_leggio" : /^(coro|choir)$/.test(solo) ? "arrivo_coro" : "orchestra_leggio"];
  var righe=ospiti.length ? ospiti : attese.filter(function(r){
    return prontaCopre(r.cosa, r.chi, prontaNomiRiga(r)).some(function(k){ return chiesto.indexOf(k)>=0; });
  });
  return {L:L, righe:righe};
}
/* solo le celle che cambiano: l'ora (il giorno resta) e, se si è scritto di più, il posto in Dove o il resto in Nota */
function prontaCompila(conv, L, r, n){
  var c=pianoCampi("convocazioni", r.riga, L.col), campi=Object.assign({}, c.campi);
  var giorno=/^\d{1,2}\/\d{1,2}(?:\/\d{2,4})?(?=\s|$)/.exec(campi.ora.trim());
  campi.ora=(giorno ? giorno[0]+" " : "")+n.ora;
  if(prontaNostra(campi.nota, "nota")) campi.nota="";
  var resto=n.cosa, m=new RegExp("^(?:"+PIANO_V_DI+"\\s+)?(?:"+PIANO_V_PASTO+"|"+PIANO_V_ALTRO+")"+PIANO_V_FINE+PIANO_V_GRUPPO,"i").exec(resto);
  if(m) resto=resto.slice(m[0].length);
  var note=" "+prontaPiana(r.cosa+" "+r.chi).replace(/[^a-z0-9]+/g," ")+" ", w;
  for(;;){
    resto=resto.replace(/^[\s,;:.·–—-]+/,"");
    w=/^[A-Za-zÀ-ÿ’']+/.exec(resto); if(!w) break;
    var k=prontaPiana(w[0]);
    if(!PRONTA_RE_PAROLE_VUOTE.test(k) && note.indexOf(" "+k+" ")<0) break;
    resto=resto.slice(w[0].length);
  }
  resto=resto.trim();
  if(resto){
    if(L.col.dove>=0 && ORARI_RE_DOVE.test(resto) && (!campi.dove.trim() || prontaNostra(campi.dove, "dove"))) campi.dove=resto;
    else if(L.col.nota>=0) campi.nota=campi.nota.trim() ? campi.nota.trim()+"; "+resto : resto;
    else campi.cosa=campi.cosa+", "+resto;
  }
  var nuova=pianoRigaModifica(r.riga, c, campi), righe=String(conv).split("\n");
  righe[r.i]=nuova;
  return {tipo:"riempi", idx:r.i, prima:r.riga, riga:nuova, testo:righe.join("\n")};
}
/* null = non c'è una voce pronta da riempire (la riga va dove andava prima: pianoSmista)
   {tipo:"riempi", idx, prima, riga, testo} · {tipo:"ambiguo", candidati:[{idx, riga, cosa}]} = si chiede quale, poi prontaRiempiRiga */
function prontaRiempi(conv, scritta, opz){
  var n=pianoNaturale(String(scritta==null?"":scritta).trim()); if(!n) return null;
  var C=prontaCandidate(conv, n, opz); if(!C || !C.righe.length) return null;
  if(C.righe.length>1) return {tipo:"ambiguo", candidati:C.righe.map(function(r){ return {idx:r.i, riga:r.riga, cosa:r.cosa}; })};
  return prontaCompila(conv, C.L, C.righe[0], n);
}
function prontaRiempiRiga(conv, idx, scritta, opz){
  var n=pianoNaturale(String(scritta==null?"":scritta).trim()); if(!n) return null;
  var C=prontaCandidate(conv, n, opz); if(!C) return null;
  var r=C.righe.filter(function(x){ return x.i===idx; })[0];
  return r ? prontaCompila(conv, C.L, r, n) : null;
}

/* ── ATTORE TOLTO (proposta della specifica): solo le righe rimaste come sono nate, di chi non c'è più. Si chiede, non si toglie da soli ── */
function prontaComeNata(r){
  var x=function(s){ return String(s||"").trim(); };
  if(!/^(\d{1,2}\/\d{1,2} )?(da chiarire|to be confirmed)$/i.test(x(r.ora))) return null;
  var trovata=null;
  PRONTA_VOCI.forEach(function(v){
    ["it","en"].forEach(function(l){
      if(trovata) return;
      var t=v[l], nome="";
      if(v.quando==="ospite"){
        nome=prontaNomiRiga(r)[0]||"";
        if(x(r.cosa)!==(nome ? t.cosa.replace("{nome}", function(){ return nome; }) : t.cosa_senza) || x(r.chi)!==(nome||t.chi_senza)) return;
      } else if(x(r.cosa)!==t.cosa || (x(r.chi)!==t.chi && !(v.chi_da_service && !x(r.chi)))) return;
      if(x(r.dove)!==t.dove || (x(r.nota) && !prontaNostra(r.nota, "nota"))) return;
      trovata={cod:v.cod, chiave:v.quando==="ospite" ? prontaChiaveOspite(nome) : v.cod};
    });
  });
  return trovata;
}
function prontaDaTogliere(conv, opz){
  var o=opz||{}, L=prontaLeggi(conv); if(L.errore) return [];
  /* le voci di chi c'è adesso, con un'ora d'inizio che le lascia tutte: l'ora non è un attore */
  var restano=prontaVoci({inizio:"21:00", attori:o.attori, ospiti:o.ospiti, lang:o.lang}).map(function(v){ return v.chiave; });
  return L.righe.map(function(r){ var n=prontaComeNata(r); return n && restano.indexOf(n.chiave)<0 ? {idx:r.i, riga:r.riga, cod:n.cod, chiave:n.chiave} : null; })
    .filter(Boolean);
}

/* ── CHI C'È, dal disegno (elementi della scena) e dalla sezione Organico: solo ciò che è sicuro, altrimenti niente ──
   → {attori:{band?, orchestra?, coro?, service?}, ospiti:[nomi scritti nell'organico], conta:{band?, orchestra?, coro?}} (persone sul palco) */
function prontaAttori(items, organico){
  var d={archi:0, orchestra:0, batteria:0, armonia:0, coro:0}, s={archi:0, batteria:0, armonia:0, coro:0}, coro=false, service=false, ospiti=[];
  (items||[]).forEach(function(it){
    var g=organicoGruppoDi(it); if(!g) return;
    var n=organicoPosti(it);
    if(/^(v1|v2|vg|vle|vc|cb)$/.test(g)) d.archi+=n;
    if(/^(v1|v2|vg|vle|vc|cb|cor|tr|tbn|tba|fl|ob|cl|fg|sxa|sxt|sxb|arp)$/.test(g)) d.orchestra+=n;
    if(g==="bat") d.batteria+=n;
    if(/^(chi|bas|pf|tas)$/.test(g)) d.armonia+=n;
    if(g==="cori") d.coro+=n;
  });
  String(organico==null?"":organico).split("\n").forEach(function(riga){
    var c=schedaCelle(riga); if(!c || /^(ruolo|role)$/i.test(c[0]||"") || c.every(function(x){ return /^:?-*:?$/.test(x); })) return;
    var ruolo=prontaPiana(c[0]), nome=String(c[1]||"").trim();
    if(/^(ospit[ei]|guests?|solista|soloist)\b/.test(ruolo)){ if(nome && !/^[—–?.\-\s]*$/.test(nome) && pianoStatoPiano(nome)==="chiaro") ospiti.push(nome); return; }
    if(/\bservice\b/.test(ruolo)) service=true;
    if(/^(coro|corale|choir)\b/.test(ruolo)) coro=true;
    else if(/^corist/.test(ruolo)) s.coro++;
    else if(/^(violin|viol[ae]\b|violoncell|contrabbass|cell[oi]\b|double bass)/.test(ruolo)) s.archi++;
    else if(/^(batteria|batterista|drums|drummer)\b/.test(ruolo)) s.batteria++;
    else if(/^(basso( elettrico)?|bassista|bass( guitar)?)$|^(chitarr|guitar|tastier|keyboard|pianoforte|pianista|piano\b)/.test(ruolo)) s.armonia++;
  });
  /* disegno e organico raccontano le stesse persone: vale il numero più alto, mai la somma */
  var archi=Math.max(d.archi, s.archi), batteria=Math.max(d.batteria, s.batteria), armonia=Math.max(d.armonia, s.armonia), coristi=Math.max(d.coro, s.coro);
  var out={attori:{}, ospiti:prontaOspiti(ospiti), conta:{}};
  if(batteria && armonia){ out.attori.band=true; out.conta.band=batteria+armonia; }
  if(archi>=PRONTA_ARCHI_MINIMI){ out.attori.orchestra=true; out.conta.orchestra=Math.max(d.orchestra, s.archi); }
  if(coro || coristi>=PRONTA_CORO_MINIMO){ out.attori.coro=true; if(coristi>=PRONTA_CORO_MINIMO) out.conta.coro=coristi; }
  if(service) out.attori.service=true;
  return out;
}
