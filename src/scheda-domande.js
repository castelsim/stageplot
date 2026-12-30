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
    return {cod:v.cod, sez:(v.cerca||[]).concat(v.scrivi||[], "logistica"), re:new RegExp("(^|\\|)\\s*(?:[-*•]\\s+)?(?:\\d{1,2}[:.]\\d\\d(?:-\\d{1,2}[:.]\\d\\d)?\\s+)?(?:"+nomi.join("|")+")\\s*(?=[:|,]|$)")};
  }));
}
/* le righe di tutte le sezioni, piegate; senza intestazione e separatore delle tabelle. L'etichetta di una voce vale solo per lei, e solo nelle sue sezioni («Scarico» negli Orari
   non è la porta dello scarico della Logistica) e sempre in Logistica, dove le righe si scrivono a mano: agli altri conta il resto.
   `riga` è la riga com'è scritta: serve a ritrovarla e a leggere quando e a chi è stato chiesto. */
function pianoRighe(sezioni){
  var out=[];
  (sezioni||[]).forEach(function(z){
    if(!z || typeof z.sezione!=="string") return;
    var k=0, tecnici=false;
    String(z.testo||"").split("\n").forEach(function(riga){
      if(!riga.trim()) return;
      var c=schedaCelle(riga), n=k++;
      if(c && (c.every(function(x){ return /^:?-*:?$/.test(x); }) || /^(ora|orario)$/i.test(c[0]||""))) return;
      var t=pianoPiega(riga).trim(), di="", resto=t;
      pianoEtichette().forEach(function(e){ if(!di && e.sez.indexOf(z.sezione)>=0 && e.re.test(t)){ di=e.cod; resto=t.replace(e.re,"$1"); } });
      if(!di) resto=pianoPiega(pianoSenzaChiesto(riga)).trim();
      out.push({sez:z.sezione, riga:riga, t:t, di:di, resto:resto, n:n, tecnici:tecnici});
      if(!di && /^[^:|]{1,40}:$/.test(t)) tecnici=/tecnic|service|fonic|\bcrew\b|\bstaff\b/.test(t);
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
/* aperta: per il lettore prudente del piano (cella Ora compresa), «18:00 oppure 19:00», o la sola etichetta senza niente */
function pianoAperta(r){
  var c=schedaCelle(r.riga), ora=c ? c[0]||"" : "";
  if(pianoStatoPiano(r.riga, ora)==="da_chiarire" || /\boppure\b|\d\s+(o|or)\s+\d|\?/i.test(ora)) return true;
  return !!r.di && !r.resto.replace(/[|:,\s*•—–-]/g,"");
}
/* la riga è di questa voce e di nessun'altra: ha la sua etichetta, o è scritta a mano e la nomina lei sola */
function pianoSoloDi(v, r){
  if(r.di) return r.di===v.cod;
  if(r.tecnici && v.cod==="pasto_musicisti") return false;
  return pianoNomina(v, r) && !PIANO_VOCI.some(function(w){ return w!==v && pianoNomina(w, r); });
}
/* come si chiama la riga scritta a mano («Cena»), per dirlo nella riga in attesa */
function pianoEtichettaRiga(r){
  var c=schedaCelle(r.riga), t=c ? (c[1]||"") : r.riga.replace(/^\s*(?:[-*•]\s+)?/,"").split(":")[0];
  t=pianoSenzaChiesto(t).replace(/[\s,·]*(da confermare|to be confirmed)\s*$/i,"").trim();
  return t.length && t.length<=40 ? t : "";
}
var PIANO_RE_DUBBIO=/[\s,;·-]*\b(?:da (?:confermare|chiarire|definire|decidere|sapere)|to be (?:confirmed|defined)|tbc|tbd)\s*\.?\s*$/i;
/* la riga di testo scritta a mano su cui segnare la domanda (o la risposta), senza perdere ciò che c'è; null = meglio una riga a parte.
   Mai nelle tabelle né su una riga con un orario dentro: la risposta potrebbe far passare per certa un'ora che non lo è. */
function pianoSegnaChiesto(sez, testo, riga, cosa, chiede){
  if(sez==="convocazioni" || schedaCelle(riga) || /\b\d{1,2}[:.]\d{2}\b|\b(?:alle|ore|dalle)\s+\d{1,2}\b/i.test(riga.replace(PIANO_RE_CHIESTO[0],"").replace(PIANO_RE_CHIESTO[1],""))) return null;
  var pre=/^\s*(?:[-*•]\s+)?/.exec(riga)[0], corpo=riga.slice(pre.length).replace(/\s+$/,""), m=/^([^:|]{1,60}):(?:\s+(.*))?$/.exec(corpo);
  var et=m ? m[1] : corpo.replace(PIANO_RE_DUBBIO,""), val=m ? (m[2]||"") : "";
  if(!m && et===corpo && (corpo.split(/\s+/).length>3 || /\?/.test(corpo))) return chiede ? pianoChiudibile(sez, testo, pre+corpo+" · "+cosa) : null;   /* una frase, non un'etichetta */
  et=et.replace(/[\s:]+$/,""); var nl=null;
  if(!val || PIANO_RE_SEGNAPOSTO.test(corpo) || /^\?+$/.test(val)) nl=pre+et+(cosa?": "+cosa:"");
  else if(PIANO_RE_DUBBIO.test(val)){ var resto=val.replace(PIANO_RE_DUBBIO,""); nl=pre+et+": "+(resto?resto+", ":"")+cosa; }
  else if(chiede) nl=pre+corpo+" · "+cosa;
  return nl && chiede ? pianoChiudibile(sez, testo, nl) : nl;
}
/* la riga segnata va bene solo se, avuta la risposta, non resta aperta («18:00 oppure 19:00», «da confermare con Anna»): se no, riga a parte */
function pianoChiudibile(sez, testo, riga){ return pianoAperta({riga:pianoRispondi(sez, testo, riga, "ok", ""), di:"", resto:""}) ? null : riga; }
/* la riga di testo dei Pasti e la riga degli Orari dello stesso pasto: stesse parole di «cosa + chi» (il «· 42» delle persone non conta) */
function pianoStessoPasto(conv, testo){
  var c=schedaCelle(conv.riga); if(!c || conv.sez!=="convocazioni" || testo.sez!=="pasti" || testo.tecnici || schedaCelle(testo.riga)) return false;
  var parole=giornataParole(testo.riga.replace(/^\s*(?:[-*•]\s+)?/,"").split(":")[0]);
  return !!parole && giornataParole((c[1]||"")+((c[2]||"").trim()?" "+c[2]:""))===parole;
}
/* gemelle solo se UNA negli Orari e UNA in Pasti: con due giorni o due righe uguali non si sa quale sia */
function pianoGemella(conv, testo, righe){
  return pianoStessoPasto(conv, testo) && righe.filter(function(r){ return pianoStessoPasto(r, testo); }).length===1 &&
    righe.filter(function(r){ return pianoStessoPasto(conv, r); }).length===1;
}
/* «se ne occupa da chiarire»: la riga su cui «Chiedi» può scrivere senza aprirne una seconda */
function pianoPastoDaChiedere(r){ return /:\s*se ne occupa\s*[—-]?\s*da chiarire\.?$/i.test(r.riga.trim()); }
/* e la sua risposta, nella sola forma che scrive l'app («se ne occupa, …»): una frase scritta a mano in altro modo non chiude niente */
function pianoPastoDetto(r, righe){
  return righe.some(function(x){
    var m=/:\s*se ne occupa,\s*(.+)$/i.exec(x.riga.trim());
    return !!m && !/\?|\bchi\b|\bnessun|\bnon\b(?! serve)|\bda (chiarire|confermare|definire|sapere)\b/i.test(m[1]) && !pianoChiesto(x.riga) && pianoGemella(r, x, righe);
  });
}
/* {stato:"chiedi"|"attesa"|"fatta"}. La riga con l'etichetta della voce (scritta dal piano) decide; senza, basta una riga aperta che la nomina per chiedere. */
function pianoVoceStato(v, righe){
  var mie=righe.filter(function(r){ return r.di===v.cod && (v.cerca.indexOf(r.sez)>=0 || r.sez===v.scrivi || r.sez==="logistica"); });
  for(var i=0;i<mie.length;i++){ var m=pianoChiesto(mie[i].riga); if(m) return {stato:"attesa", r:mie[i], il:m.il, a:m.a}; }
  var sue=righe.filter(function(r){ return !r.di && pianoChiesto(r.riga) && pianoSoloDi(v, r); })[0];
  if(sue){ var k=pianoChiesto(sue.riga); return {stato:"attesa", r:sue, il:k.il, a:k.a}; }
  if(mie.some(function(r){ return !pianoAperta(r); })) return {stato:"fatta"};
  var altre=righe.filter(function(r){ return r.di!==v.cod && pianoNomina(v, r); });
  var aperte=mie.concat(altre).filter(function(r){ return pianoAperta(r) && !(v.scrivi==="pasti" && pianoPastoDetto(r, righe)); });
  if(mie.length || aperte.length) return {stato:"chiedi", aperte:aperte};
  return {stato:altre.length ? "fatta" : "chiedi", aperte:[]};
}
/* {chiedi:[voci in ordine di priorità], attesa:[{v, sez, riga, il, a}]}. Conferenze, senza data, data passata o discorde: niente. */
function pianoDomande(sezioni, opz){
  opz=opz||{};
  var out={chiedi:[], attesa:[], righe:[], coperte:[]};   /* righe: ogni riga aperta con la sua voce · coperte: righe aperte di un punto già chiesto */
  if(opz.conferenza) return out;
  var info=(sezioni||[]).filter(function(z){ return z && z.sezione==="info"; })[0];
  if(pianoGiorni(pianoData(info?info.testo:"", opz.evDate), opz.oggi)===null) return out;
  var righe=pianoRighe(sezioni), palco=opz.palco||{};
  var conOra=!!opz.evTime || righe.some(function(r){ return r.sez==="info" && /^ora\s*:\s*\d/.test(r.t); });
  PIANO_VOCI.forEach(function(v){
    var s=pianoVoceStato(v, righe);
    if(s.stato==="attesa"){
      out.attesa.push({v:v, sez:s.r.sez, riga:s.r.riga, n:s.r.n, il:s.il, a:s.a, et:s.r.di?"":pianoEtichettaRiga(s.r)});   /* ciò che è stato chiesto resta, qualunque taglia sia ora */
      /* solo le righe con l'etichetta della voce: una riga scritta a mano con altre parole resta aperta (meglio una in più che una persa) */
      righe.forEach(function(r){ if(r!==s.r && r.di===v.cod && pianoAperta(r)) out.coperte.push({sez:r.sez, riga:r.riga, n:r.n}); });
      return;
    }
    if(s.stato==="chiedi") s.aperte.forEach(function(r){ if(!(r.tecnici && v.cod==="pasto_musicisti")) out.righe.push({v:v, sez:r.sez, riga:r.riga, n:r.n}); });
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
  /* solo le righe del giorno dell'evento (senza giorno scritto = quello sopra): la prova di ieri non è «la prova» */
  var g="", suo=opz.iso ? opz.iso.slice(8,10)+"/"+opz.iso.slice(5,7) : "";
  var gi=function(x){ var m=/^(\d{1,2})\/(\d{1,2})/.exec(x||""); return m ? ("0"+m[1]).slice(-2)+"/"+("0"+m[2]).slice(-2) : ""; };
  giornata=giornata.slice().sort(function(a,b){ return a.n-b.n; }).filter(function(x){ g=gi(x.giorno)||g; return !suo || !g || g===suo; });
  var diRiga=function(re){ var r=giornata.filter(function(x){ return re.test(pianoPiega(x.cosa).trim()); }); return r.some(function(x){ return x.stato==="da_chiarire"||x.nota||!x.ora; }) ? "" : una(r.map(function(x){ return x.ora; })); };
  var inizio=[], dubbio=false;
  if(opz.evTime) inizio.push(String(opz.evTime));
  info.forEach(function(v){ if(!/^ora$|^orario$|^time$/.test(pianoPiega(v.etichetta))) return; var p=pianoInizio(v.testo); if(v.stato==="da_chiarire"||v.nota||!p) dubbio=true; else inizio.push(p.ora); });
  giornata.forEach(function(x){ if(!/^(il )?concerto$|^(the )?(concert|show)$|^inizio( (del )?concerto| e durata)?(:.*)?$|^(concert )?start$/.test(pianoPiega(x.cosa).trim())) return; if(x.stato==="da_chiarire"||x.nota||!x.ora) dubbio=true; else inizio.push(x.ora); });
  var d={inizio:dubbio?"":una(inizio), prova:diRiga(/^(la )?(prov[ae]|sound ?check|(dress )?rehearsals?)( (generale|d'orchestra|orchestra|band|coro|audio|suono|voci))?$/), fine:diRiga(/^fine( (del )?concerto)?$|^end( of (the )?(concert|show))?$/)};
  var c=opz.conti||{};
  ["musicisti","sedie","leggii","pedane","spie"].forEach(function(k){ if(c[k]>0) d[k]=c[k]; });
  return d;
}
/* i pezzi fra [ ] restano solo se tutti i loro dati ci sono: senza, la frase sta in piedi da sola */
function pianoRiempi(modello, d){
  return String(modello).replace(/\[([^\]]*)\]/g, function(_, pezzo){
    var tutti=(pezzo.match(/\{(\w+)\}/g)||[]).every(function(k){ var x=d[k.slice(1,-1)]; return !!x && x!==1; });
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
/* una riga che ha solo l'etichetta e un segnaposto («Camerini: da definire»): niente di scritto da perdere. Tabelle escluse. */
var PIANO_RE_SEGNAPOSTO=/^[^:|]{1,60}(?::\s*(?:(?:da (?:definire|confermare|chiarire|decidere|sapere)|tbc|tbd|to be (?:confirmed|defined)|\?+)\s*\.?)?)?\s*$/i;
/* azione: "chiedi" · "ho" (me l'hanno confermato, `det` = cosa hanno detto) · "non". Con un dettaglio la parola «confermato» non si scrive: la terrebbe fuori dai fogli. */
function pianoRigaVoce(v, azione, det, oggi, lang){
  var en=lang==="en", t=en?v.en:v.it, cosa;
  if(azione==="chiedi") cosa=en ? "asked "+PIANO_A.en[v.a][1]+" on "+pianoGGMM(oggi)+", to be confirmed" : "chiesto il "+pianoGGMM(oggi)+" "+PIANO_A.it[v.a][1]+", da confermare";
  else if(azione==="non") cosa=en?"not needed":"non serve";
  else cosa=pianoUnaRiga(det) || (en?"confirmed":"confermato");
  return {etichetta:t.etichetta, cosa:cosa, chi:t.chi||""};
}
/* un'ora in testa alla risposta («16:00», «alle 18:30 in sala»); un'ora sola: «18:00 e 20:00» o «1.30» restano testo */
function pianoRispostaOra(det){
  var t=String(det).replace(/^(alle|dalle|ore|at|from)\s+(?=\d)/i,""), p=/^\d{1,2}:\d\d|^\d{1,2}\.(00|15|30|45)\s*(?=$|[-–—])/.test(t) ? pianoInizio(t) : null;
  if(!p || /^(e|o|and|or)\b|\d[:.]\d\d/i.test(p.cosa)) return null;
  return p;
}
/* la riga in attesa con la risposta al posto di «chiesto il… da confermare»: celle, nota e coda scritte a mano restano dove sono */
/* la risposta chiude il dubbio di quella riga di testo: «(da confermare)» o il «da chiarire» in coda. Il resto non si tocca. */
function pianoSenzaDubbio(t){
  return String(t).replace(/\s*\(\s*(?:da (?:confermare|chiarire|definire)|to be (?:confirmed|defined)|tbc|tbd)\s*\)/gi,"")
    .replace(/[\s,;·-]*\b(?:da (?:confermare|chiarire|definire)|to be (?:confirmed|defined)|tbc|tbd)(?=\s*\u0001|\s*$)/i,"");
}
function pianoRispondi(sez, testo, riga, cosa, ora){
  var tab=!!schedaCelle(riga), valore=tab ? schedaCella(cosa) : cosa;
  var nuova=riga;
  PIANO_RE_CHIESTO.forEach(function(re){ nuova=nuova.replace(re, "\u0001"); });
  if(!tab) nuova=pianoSenzaDubbio(nuova);
  nuova=nuova.replace("\u0001", function(){ return valore; });
  if(tab && sez==="convocazioni"){
    if(ora){ var c=pianoCampi(sez, nuova, pianoColonne(testo)), g=/^\s*\d{1,2}\/\d{1,2}(\/\d{2,4})?/.exec(c.campi.ora||""), x=Object.assign({}, c.campi); x.ora=(g?g[0].trim()+" ":"")+ora; nuova=pianoRigaModifica(nuova, c, x); }
  }
  return cosa ? nuova : nuova.replace(/:[ \t]*(\||$)/, function(_, fine){ return fine ? " "+fine : ""; });   /* la risposta era solo un'ora */
}
/* la sezione da salvare: {sez, testo} oppure {errore}. Se la domanda era in attesa, si riscrive solo il pezzo «chiesto…» della sua riga. `iso` = giorno dell'evento. */
function pianoScrivi(sezioni, cod, azione, det, oggi, lang, iso, riga){
  var v=pianoVoce(cod); if(!v) return null;
  var di=function(k){ var z=(sezioni||[]).filter(function(y){ return y.sezione===k; })[0]; return z?String(z.testo||""):""; };
  var prima=pianoVoceStato(v, pianoRighe(sezioni));
  var x=pianoRigaVoce(v, azione, det, oggi, lang);
  if(prima.stato==="attesa"){
    var s=prima.r.sez, t=di(s), cosa=x.cosa, ora="";
    if(azione==="chiedi") return {sez:s, testo:t};   /* già chiesto: la data della prima richiesta resta */
    var p=(s==="convocazioni" && azione==="ho" && schedaCelle(prima.r.riga)) ? pianoRispostaOra(pianoUnaRiga(det)) : null;
    if(p){ ora=pianoOraTesto(p); cosa=p.cosa; }
    var r=pianoRigaSostituisci(t, pianoRigaIdx(t, prima.r.n), prima.r.riga, pianoRispondi(s, t, prima.r.riga, cosa, ora));
    if(!r) return {errore:"sparita"};
    var no=pianoControlla(s, r.testo);
    return no ? {errore:no} : {sez:s, testo:r.testo, n:prima.r.n};
  }
  /* il punto è già scritto a mano: la domanda (o la risposta) va su quella riga. `riga` = quella toccata; senza, solo se ce n'è una sola. */
  var cand=pianoRighe(sezioni).filter(function(r){ return pianoSoloDi(v, r) && pianoAperta(r); });
  var sue=cand.filter(function(r){ return r.di===v.cod; });
  var w=riga ? cand.filter(function(r){ return r.sez===riga.sez && r.n===riga.n; })[0] : (sue.length===1 ? sue[0] : (cand.length===1 ? cand[0] : null));
  /* un pasto già scritto in Pasti: la domanda va lì, non in una seconda riga (né quando si tocca la sua gemella negli Orari, né dal riquadro) */
  if(v.scrivi==="pasti" && (!w || w.sez==="convocazioni")){
    var tutte=pianoRighe(sezioni), convAperte=cand.filter(function(r){ return r.sez==="convocazioni"; });
    var scritte=cand.filter(function(r){
      if(r.sez!=="pasti" || !pianoPastoDaChiedere(r)) return false;
      /* dalla voce: solo la sua gemella; dal riquadro: solo se negli Orari non è aperto un altro pasto */
      return riga ? !!w && pianoGemella(w, r, tutte) : convAperte.every(function(c){ return pianoGemella(c, r, tutte); });
    });
    if(scritte.length===1 && pianoSegnaChiesto("pasti", di("pasti"), scritte[0].riga, x.cosa, azione==="chiedi")!==null) w=scritte[0];
  }
  if(w){
    var tw=di(w.sez), nl=pianoSegnaChiesto(w.sez, tw, w.riga, x.cosa, azione==="chiedi");
    if(nl!==null){
      var rw=pianoRigaSostituisci(tw, pianoRigaIdx(tw, w.n), w.riga, nl);
      if(!rw) return {errore:"sparita"};
      var nw=pianoControlla(w.sez, rw.testo);
      return nw ? {errore:nw} : {sez:w.sez, testo:rw.testo, n:w.n};
    }
  }
  var sez=(azione==="non" && v.scrivi==="convocazioni") ? "logistica" : v.scrivi;
  var componi=function(tabella){
    var d=x.cosa, ora="";
    if(tabella && azione==="ho"){ var p=pianoRispostaOra(d); if(p){ ora=pianoOraTesto(p); d=p.cosa; } }
    return (ora?ora+" ":"")+x.etichetta+(d?": "+d:"");
  };
  var tab=sez==="convocazioni", n=pianoRigaNuova(sez, di(sez), componi(tab), x.chi);
  if(n.errore==="libera"){ sez="logistica"; tab=false; n=pianoRigaNuova(sez, di(sez), componi(false)); }
  if(n.errore) return {errore:n.errore};
  /* in una tabella con più giorni la riga nuova porta il giorno dell'evento: senza, prenderebbe quello della riga sopra */
  if(tab && iso && /^\s*\|\s*\d{1,2}\/\d{1,2}/m.test(di(sez))){
    var righe=n.testo.split("\n"), u=righe.length-1, c=pianoCampi(sez, righe[u], pianoColonne(n.testo)), y=Object.assign({}, c.campi);
    y.ora=(iso.slice(8,10)+"/"+iso.slice(5,7)+" "+y.ora).trim(); righe[u]=pianoRigaModifica(righe[u], c, y); n.testo=righe.join("\n");
  }
  return {sez:sez, testo:n.testo, n:n.testo.split("\n").filter(function(r){ return r.trim(); }).length-1};
}
/* A SCHERMO «se ne occupa, chiesto il 11/04 …» diventa «Chiesto l'11/04 …». Il testo salvato resta com'è: lo legge il piano. */
function pianoArticolo(t){ return String(t).replace(/\b([Ii])l (?=0?(?:8|11)\/)/g, function(_, i){ return i==="I" ? "L'" : "l'"; }); }
function pianoMostraChiesto(t){
  var s=String(t||""); if(!pianoChiesto(s)) return s;
  s=s.replace(/(^|:\s*)(?:se ne occupa[\s,]+)?(chiesto il |asked )/i, function(_, prima, c){ return prima+c.charAt(0).toUpperCase()+c.slice(1); });
  return pianoArticolo(s);
}
/* ── i pezzi comuni al riquadro (telefono) e alla lista «Da chiudere» (computer). o={lang, messaggio(v), salvando} ── */
function pianoTasto(az, testo, cls, cod, extra){ return '<button type="button" class="'+cls+'" data-sc="'+az+'" data-v="'+cod+'"'+(extra||"")+'>'+schedaEsc(testo)+'</button>'; }
function pianoCasella(cod, dom, o){ return '<input type="text" class="pp-dom-in"'+(o.salvando?' readonly':'')+' value="'+schedaEsc(dom.apri===cod?(dom.det||""):"")+'" placeholder="'+schedaEsc(uiT("scheda.dom.cosa"))+'" aria-label="'+schedaEsc(uiT("scheda.dom.cosa"))+'" maxlength="200" autocomplete="off" enterkeyhint="done">'; }
function pianoErrore(cod, dom){ return dom.cod===cod && dom.msg ? '<div class="pp-msg" role="alert">'+schedaEsc(dom.msg)+'</div>' : ""; }
/* il messaggio pronto e le sue risposte */
function pianoCorpo(v, dom, o){
  var lang=o.lang==="en"?"en":"it", c=v.cod, h='<p class="pp-dmsg">'+schedaEsc(o.messaggio(v))+'</p>';
  if(dom.apri===c) h+=pianoCasella(c, dom, o)+'<div class="pp-daz">'+pianoTasto("dom-ho", uiT("scheda.salva"), "sc-b sc-pri", c)+pianoTasto("dom-apri", uiT("scheda.annulla"), "sc-b sc-ghost", c)+'</div>';
  else h+='<div class="pp-daz">'+pianoTasto("dom-copia", uiT("scheda.dom.copia", {a:PIANO_A[lang][v.a][0]}), "sc-b sc-pri", c)+pianoTasto("dom-non", uiT("scheda.dom.nonServe"), "sc-b sc-ghost", c)+'</div>'+
    pianoTasto("dom-apri", uiT("scheda.dom.confermato"), "pp-dl", c);
  return h+pianoErrore(c, dom);
}
function pianoAttesaHtml(x, dom, o){
  var lang=o.lang==="en"?"en":"it", c=x.v.cod, aperta=dom.apri===c;
  var h='<button type="button" class="pp-da" data-sc="dom-apri" data-v="'+c+'" aria-expanded="'+aperta+'"><b>'+schedaEsc(x.et||x.v[lang].etichetta)+'</b><span>'+schedaEsc(pianoArticolo(uiT("scheda.dom.chiesto", {quando:x.il, a:x.a})))+'</span></button>';
  if(aperta) h+=pianoCasella(c, dom, o)+'<div class="pp-daz">'+pianoTasto("dom-ho", uiT("scheda.dom.confermato"), "sc-b sc-pri", c)+pianoTasto("dom-copia", uiT("scheda.dom.ricopia"), "sc-b sc-ghost", c)+pianoTasto("dom-non", uiT("scheda.dom.nonServe"), "sc-b sc-ghost", c)+'</div>';
  return h+pianoErrore(c, dom);
}
/* ── il riquadro: una domanda da fare, sotto quelle in attesa di risposta ── */
function pianoDomandaHtml(q, dom, o){
  var v=q.chiedi[0]; if(!v && !q.attesa.length) return "";
  dom=dom||{};
  var lang=o.lang==="en"?"en":"it";
  var h='<div class="pp-bl pp-dom"><div class="pp-h">'+schedaEsc(uiT("scheda.dom.titolo"))+(q.chiedi.length>1?'<i>'+schedaEsc(uiT("scheda.dom.altre", {n:q.chiedi.length-1}))+'</i>':'')+'</div>';
  if(v) h+='<p class="pp-dq">'+schedaEsc(v[lang].domanda)+'</p>'+pianoCorpo(v, dom, o);
  if(q.attesa.length) h+='<div class="pp-dat">'+q.attesa.map(function(x){ return pianoAttesaHtml(x, dom, o); }).join("")+'</div>';
  return h+'</div>';
}
/* ── sul computer una lista sola, «Da chiudere»: le righe aperte (con «Chiedi» se sono una delle voci), poi la domanda non scritta più urgente, in fondo ciò che è stato chiesto.
   voci = [{sez, n, html}] le righe aperte della Giornata. Il numero in testa conta solo quelle che si vedono come aperte. ── */
function pianoStessaRiga(w, x){ return (w.sez===x.sez && w.n===x.n) || (!!x.gemello && w.sez===x.gemello.sez && w.n===x.gemello.n); }
/* una riga con il suo «Chiedi» (e, se aperto, il messaggio sotto) */
function pianoChiediHtml(v, riga, coda, da, dom, o){
  dom=dom||{};
  var c=v.cod, aperta=dom.vedi===c;
  return '<div class="pg-chiedi"><div class="pg-cont">'+riga+pianoTasto("dom-vedi", uiT("scheda.dom.chiedi"), "pg-tel pg-ch", c, ' aria-expanded="'+aperta+'"'+(da?' data-s="'+da.sez+'" data-n="'+da.n+'"':''))+'</div>'+
    (aperta?'<div class="pg-msgd">'+pianoCorpo(v, dom, o)+'</div>':pianoErrore(c, dom))+(coda||"")+'</div>';
}
function pianoListaHtml(voci, q, dom, o){
  dom=dom||{};
  var lang=o.lang==="en"?"en":"it", usate={}, viste=0;
  var chiedi=function(v, riga, coda, da){ return pianoChiediHtml(v, riga, coda, da, dom, o); };
  var h=voci.map(function(x){
    if(!x.tieni && q.attesa.some(function(r){ return pianoStessaRiga(r, x); })) return "";   /* la riga in attesa sta solo in fondo; «40 o 42?» o una seconda domanda restano */
    var w=q.righe.filter(function(r){ return !usate[r.v.cod] && pianoStessaRiga(r, x); })[0];
    var altra=q.righe.some(function(r){ return pianoStessaRiga(r, x); });
    if(!altra && !x.tieni && q.coperte.some(function(r){ return pianoStessaRiga(r, x); })) return "";   /* già chiesto: la riga «chiesto il…» in fondo lo dice */
    viste++;
    if(!w) return x.html;
    usate[w.v.cod]=1;
    return chiedi(w.v, x.html, "", w);
  }).join("");
  var coda=q.chiedi.filter(function(v){ return !voci.some(function(x){ return q.righe.some(function(r){ return r.v.cod===v.cod && pianoStessaRiga(r, x); }); }); });
  if(coda.length){
    var v=coda[0];
    h+=chiedi(v, '<button type="button" class="pg-v" data-sc="dom-vedi" data-v="'+v.cod+'"><span class="pg-et">'+schedaEsc(v[lang].etichetta)+'</span><span class="pp-c"><span class="pg-val">'+schedaEsc(v[lang].domanda)+'</span></span></button>',
      coda.length>1?'<div class="pg-altre">'+schedaEsc(uiT("scheda.dom.altre", {n:coda.length-1}))+'</div>':"");
  }
  h+=q.attesa.map(function(x){ return '<div class="pg-attesa">'+pianoAttesaHtml(x, dom, o)+'</div>'; }).join("");
  if(o.nudo) return h;
  return h ? '<div class="pg-bl pg-lista"><div class="pg-h">'+schedaEsc(uiT("scheda.piano.daChiudere"))+(viste?'<i>'+viste+'</i>':'')+'</div>'+h+'</div>' : "";
}
/* ── nel pannello ── */
function schedaDomStato(){ return SC.dom || (SC.dom={apri:"", vedi:"", det:"", testi:{}, cod:"", msg:"", quando:0}); }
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
  var s=SC, vuoto={chiedi:[], attesa:[], righe:[], coperte:[]};
  if(!s || !s.sezioni.length || s.vista!=="lista" || s.tutte || s.foglio || schedaSola() || !s.scena) return vuoto;
  return pianoDomande(s.sezioni, schedaDomOpz());
}
function schedaDomMessaggio(v){
  var s=SC, o=schedaDomOpz();
  return pianoMessaggio(v, pianoFatti(s.sezioni, {evTime:o.evTime, conti:schedaDomConti(s)}), o.iso, schedaDomLingua());
}
function schedaDomandeHtml(){
  var q=schedaDomandeOra(); if(!q.chiedi.length && !q.attesa.length) return "";
  return pianoDomandaHtml(q, SC.dom, {lang:schedaDomLingua(), messaggio:schedaDomMessaggio, salvando:SC.salvando});
}
/* per la lista del computer: le domande di adesso con ciò che serve a disegnarle; null se non si può chiedere */
function schedaDomandeLista(){
  var q=schedaDomandeOra(); if(!q.chiedi.length && !q.attesa.length && !q.righe.length) return null;
  return {q:q, dom:SC.dom, o:{lang:schedaDomLingua(), messaggio:schedaDomMessaggio, salvando:SC.salvando}};
}
/* un solo messaggio aperto alla volta, casella compresa */
function schedaDomandaVedi(cod, da){ var d=schedaDomStato(); d.vedi=d.vedi===cod?"":cod; d.riga=da||null; d.apri=""; d.det=""; d.msg=""; }
/* apre o richiude la casella di una domanda: ciò che era scritto per un'altra non passa a questa */
function schedaDomandaApri(cod){ var d=schedaDomStato(); if(d.vedi!==cod) d.vedi=""; d.apri=d.apri===cod?"":cod; d.det=(d.apri && d.testi[d.apri])||""; d.msg=""; }
function schedaDomandaTesto(t){ var d=schedaDomStato(); d.det=String(t); if(d.apri) d.testi[d.apri]=d.det; d.msg=""; }
/* c'è una risposta scritta e non ancora salvata, in una casella qualunque */
function schedaDomSporca(){ var d=SC&&SC.dom; return !!d && Object.keys(d.testi).some(function(k){ var v=pianoVoce(k); return !!d.testi[k].trim() && !!v && pianoVoceStato(v, pianoRighe(SC.sezioni)).stato!=="fatta"; }); }
function schedaDomandaSalva(cod, azione){
  var s=SC; if(!s||s.salvando) return;
  var d=schedaDomStato();
  var w=pianoScrivi(s.sezioni, cod, azione, d.testi[cod]||"", schedaOggi(), schedaDomLingua(), schedaDomOpz().iso, d.vedi===cod ? d.riga : null);
  if(!w) return;
  var base=w.errore ? "" : schedaTestoSez(w.sez);
  d.cod=cod; d.msg="";
  if(w.errore){ d.msg=schedaNo(w.errore); schedaDisegna(); return; }
  schedaScrivi(w.sez, w.testo, function(no){
    if(no){
      var vv=pianoVoce(cod);
      /* nel frattempo il punto si è chiuso: la domanda non si disegna più, l'errore si dice e non resta niente da scartare */
      if(vv && pianoVoceStato(vv, pianoRighe(s.sezioni)).stato==="fatta"){ delete d.testi[cod]; d.apri=""; d.vedi=""; d.det=""; d.cod=""; schedaAvviso(no); }
      else d.msg=no;
      return;
    }
    if(d.apri===cod){ d.apri=""; d.det=""; }
    delete d.testi[cod]; if(d.vedi===cod) d.vedi=""; d.cod=""; d.quando=Date.now(); s.elim=null;
    if(giornataAttiva(s)) s.cambio=azione==="chiedi" ? null : {sez:w.sez, n:w.n, prima:base, dopo:w.testo, frase:uiT("scheda.salvata"), msg:""};   /* «Annulla», come nella Giornata */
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
  if(a!=="dom-apri" && a!=="dom-vedi" && SC.dom && Date.now()-SC.dom.quando<600) return true;
  if(a==="dom-copia") schedaDomandaCopia(v);
  else if(a==="dom-ho") schedaDomandaSalva(v, "ho");
  else if(a==="dom-non") schedaDomandaSalva(v, "non");
  else if(a==="dom-apri" || a==="dom-vedi"){
    if(a==="dom-vedi"){ var ds=b.getAttribute("data-s"), dn=b.getAttribute("data-n"); schedaDomandaVedi(v, /^\d+$/.test(dn||"") ? {sez:ds, n:+dn} : null); }
    else schedaDomandaApri(v);
    schedaDisegna();
    var ov=document.getElementById("schedaOv"), x=ov&&ov.querySelector&&ov.querySelector('[data-sc="'+a+'"][data-v="'+v+'"]');
    if(x) try{ x.focus({preventScroll:true}); }catch(e){}
  }
  return true;
}
