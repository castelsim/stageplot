/* VOCI A DUE COLONNE (31/12/2026): Logistica, Pasti e Info, aprendo la sezione intera, si modificano «Voce | Testo»; i due punti li scrive l'app.
   Il testo salvato resta «Voce: testo», una riga per voce: MCP, PDF, condivisione e app leggono come prima. Nessun DOM, nessuna rete: il disegno sta in scheda-voci-vista.js.
   REGOLA: ogni riga del testo si conserva com'è (`raw`) e si riscrive solo se la si tocca (pianoRigaModifica). Titoli, note accodate e righe vuote non si toccano;
   con una tabella o un blocco di codice la sezione si apre come testo. Aprire e salvare senza toccare nulla ridà il testo identico.
   Usa pianoCampi / pianoPezzi / pianoRigaModifica / pianoUnaRiga / PIANO_RE_NOTA / PIANO_RE_ETIC / PIANO_V_GRUPPO (scheda-piano.js) e schedaCelle (template). */
function vociSezione(sez){ return sez==="logistica" || sez==="pasti" || sez==="info"; }

/* le voci comuni: [id, parole che la riconoscono (la prima è il nome italiano)] */
var VOCI_NOTE={
  logistica:[["scarico",["scarico","carico e scarico","load-in"]],["parcheggio",["parcheggio","parcheggi","parking"]],["ztl",["ztl"]],["camerini",["camerini","camerino","dressing rooms","dressing room"]],
    ["hotel",["hotel","albergo"]],["referente",["referente","referenti","contact"]],["rete",["rete elettrica","corrente","alimentazione","power"]],["wifi",["wi-fi","wifi","wi fi"]]],
  pasti:[["colazione",["colazione","breakfast"]],["pranzo",["pranzo","lunch"]],["cena",["cena","dinner"]],["catering",["catering"]],["acqua",["acqua","water"]]],
  info:[["evento",["evento","titolo","event"]],["data",["data","date"]],["ora",["ora","time"]],["luogo",["luogo","teatro","venue"]],["indirizzo",["indirizzo","address"]],["referente",["referente","contact"]],["organizzatore",["organizzatore","organiser","organizer"]]]
};
/* la pagina legge in Info solo «Evento», «Data», «Ora», «Luogo» (schInfo): in inglese non si propongono, sarebbero righe mute */
var VOCI_SOLO_IT={evento:1, data:1, ora:1, luogo:1};
function vociNome(id){
  var n={scarico:uiT("voci.v.scarico"), parcheggio:uiT("voci.v.parcheggio"), ztl:uiT("voci.v.ztl"), camerini:uiT("voci.v.camerini"), hotel:uiT("voci.v.hotel"), referente:uiT("voci.v.referente"), rete:uiT("voci.v.rete"), wifi:uiT("voci.v.wifi"),
    colazione:uiT("voci.v.colazione"), pranzo:uiT("voci.v.pranzo"), cena:uiT("voci.v.cena"), catering:uiT("voci.v.catering"), acqua:uiT("voci.v.acqua"),
    evento:uiT("voci.v.evento"), data:uiT("voci.v.data"), ora:uiT("voci.v.ora"), luogo:uiT("voci.v.luogo"), indirizzo:uiT("voci.v.indirizzo"), organizzatore:uiT("voci.v.organizzatore")};
  return n[id]||"";
}
/* il suggerimento in grigio della casella vuota: non si salva mai */
function vociSuggerimento(sez, etichetta){
  var c=vociCorrisponde(sez, etichetta);
  var s=c ? {scarico:uiT("voci.s.scarico"), parcheggio:uiT("voci.s.parcheggio"), ztl:uiT("voci.s.ztl"), camerini:uiT("voci.s.camerini"), hotel:uiT("voci.s.hotel"), referente:uiT("voci.s.referente"), rete:uiT("voci.s.rete"), wifi:uiT("voci.s.wifi"),
    colazione:uiT("voci.s.colazione"), pranzo:uiT("voci.s.pranzo"), cena:uiT("voci.s.cena"), catering:uiT("voci.s.catering"), acqua:uiT("voci.s.acqua"),
    evento:uiT("voci.s.evento"), data:uiT("voci.s.data"), ora:uiT("voci.s.ora"), luogo:uiT("voci.s.luogo"), indirizzo:uiT("voci.s.indirizzo"), organizzatore:uiT("voci.s.organizzatore")}[c.id] : "";
  return s||uiT("voci.s.altro");
}
/* la voce nota con cui comincia `testo` → {id, lung}; dopo la parola serve un confine («Scarico-merci» non è «Scarico») */
function vociCorrisponde(sez, testo){
  var t=String(testo==null?"":testo).trim(), basso=t.toLowerCase(), elenco=VOCI_NOTE[sez]||[];
  for(var i=0;i<elenco.length;i++) for(var j=0;j<elenco[i][1].length;j++){
    var p=elenco[i][1][j];
    if(basso.slice(0,p.length)===p && /^($|[\s:;,=–—(\/.])/.test(t.slice(p.length))) return {id:elenco[i][0], lung:p.length};
  }
  return null;
}
/* «parcheggio dietro al teatro» → {etichetta:"Parcheggio", testo:"dietro al teatro"}. Le parole restano quelle di chi scrive; nel dubbio null. */
function vociSpezza(sez, testo){
  var t=String(testo==null?"":testo).trim(), c=vociCorrisponde(sez, t); if(!c) return null;
  var lung=c.lung, g=new RegExp("^"+PIANO_V_GRUPPO, "i").exec(t.slice(lung)); if(g) lung+=g[0].length;   /* «pranzo tecnici», «camerini artisti» */
  var resto=t.slice(lung), sep=/^(\s*[:;,=–—]\s*|\s+-\s+|\s+)/.exec(resto); if(!sep) return null;
  var dopo=resto.slice(sep[0].length).trim();
  if(!dopo || /^(e|ed|o|and|or|&|\+|di|del|dello|della|dei|degli|delle|of)(\s|$)/i.test(dopo)) return null;
  var et=c.id==="ztl" ? "ZTL"+t.slice(3,lung) : t.charAt(0).toUpperCase()+t.slice(1,lung);
  return et.length>60 ? null : {etichetta:et, testo:dopo};
}
var VOCI_RE_TABELLA=/^\s*\|/;
function vociNota(riga){ return PIANO_RE_NOTA.test(riga.trim()) || /^\s+›/.test(riga); }
/* righe che non si scrivono nelle due colonne */
function vociFissa(riga){
  return !pianoPezzi(riga).corpo.trim() || /^\s*#{1,6}(\s|$)/.test(riga) || /^\s*([-*_])\1{2,}\s*$/.test(riga) || vociNota(riga) || VOCI_RE_TABELLA.test(riga);
}
function vociRigaLetta(sez, raw){
  if(vociFissa(raw)) return {k:"fissa", raw:raw};
  var c=pianoCampi(sez, raw, null);
  return {k:"riga", raw:raw, c:c, campi:{etichetta:c.campi.etichetta, testo:c.campi.testo}};
}
function vociModello(sez, testo){
  var t=String(testo==null?"":testo), righe=t.split("\n"), perche="";
  righe.forEach(function(r){
    if(perche) return;
    if(VOCI_RE_TABELLA.test(r) || schedaCelle(r)) perche="tabella";
    else if(/^\s*```/.test(r)) perche="codice";
    else if(/\r(?!$)/.test(r)) perche="righe";
  });
  return {sez:sez, orig:t, perche:perche, righe:righe.map(function(r){ var x=vociRigaLetta(sez, r); x.orig=true; return x; })};
}
/* fra due cifre i due punti diventano un punto («13:30» resta un'ora); gli altri, e le barre, romperebbero la riga. Niente tagli: una voce lunga si salva intera */
function vociEtichetta(v){ return pianoUnaRiga(v).replace(/(\d):(?=\d)/g,"$1.").replace(/[:|]/g," ").trim(); }
/* La Voce con dentro un indirizzo web o un'ora si scrive in un altro modo: l'indirizzo com'è, senza i due punti nostri; solo un'ora → «13:30 pranzo
   tecnici»; «Pranzo 13:30» → «Pranzo: 13:30, …». Così l'ora resta leggibile dalla Giornata. null = scrittura di sempre «Voce: testo» */
var VOCI_RE_WEB=/https?:\/\/|www\./i;
var VOCI_RE_SOLO_ORA=/^((?:ore|alle|dalle)\s+)?([01]?\d|2[0-3])[:.][0-5]\d(\s*[-–—]\s*([01]?\d|2[0-3])[:.][0-5]\d)?$/i;
var VOCI_RE_ORA_IN_FONDO=/^([^:|]*[^\s\d:|.,-])\s+((?:[01]?\d|2[0-3])[:.][0-5]\d)$/;
function vociSpeciale(voce, testo){
  var v=pianoUnaRiga(voce), due=function(t){ return t.replace(/(\d)\.(?=\d)/g,"$1:"); }, m;
  if(VOCI_RE_WEB.test(v)) return v+" "+testo;
  if(VOCI_RE_SOLO_ORA.test(v)) return due(v)+" "+testo;
  m=VOCI_RE_ORA_IN_FONDO.exec(v); return m ? m[1]+": "+due(m[2])+", "+testo : null;
}
/* la riga da scrivere, o null se non va scritta */
function vociRiga(r){
  if(r.k==="fissa") return r.raw;
  var testo=pianoUnaRiga(r.campi.testo), et;
  if(r.nuova){ et=vociEtichetta(r.campi.etichetta);
    var x=testo ? vociSpeciale(r.campi.etichetta, testo) : null; if(x!==null) return x;
    /* solo la Voce: se l'ha scritta la persona resta com'è; quella del pulsante, vuota, no */
    return testo ? (et ? et+": " : "")+testo : r.battuta ? pianoUnaRiga(r.campi.etichetta)||null : null; }
  var cambiata=r.campi.etichetta!==r.c.campi.etichetta, p=pianoPezzi(r.raw);
  /* svuotata: non finisce nel concerto. Se però nella Voce è stato scritto qualcosa, quello resta */
  if(!testo && pianoUnaRiga(r.c.campi.testo)) return cambiata && pianoUnaRiga(r.campi.etichetta) ? p.pre+pianoUnaRiga(r.campi.etichetta)+p.post : null;
  if(!cambiata && r.campi.testo===r.c.campi.testo) return r.raw;
  et=vociEtichetta(r.campi.etichetta);
  if(cambiata){
    var v=pianoUnaRiga(r.campi.etichetta), sp=testo ? vociSpeciale(v, testo) : null;
    if(sp!==null) return p.pre+sp+p.post;
    /* senza testo: un nome corretto tiene i due punti, una frase resta com'è scritta (la modifica di una riga taglierebbe a 60) */
    if(!testo && v && (/[:|]/.test(v) || v.length>60)) return p.pre+v+p.post;
    if(testo && et.length>60) return p.pre+et+": "+testo+p.post;
  }
  var nuova=pianoRigaModifica(r.raw, r.c, {etichetta:cambiata ? et : r.campi.etichetta, testo:r.campi.testo});
  return pianoPezzi(nuova).corpo.trim() ? nuova : null;
}
function vociTesto(m){
  var vuoto=!m.orig.trim(), out=[], orig=[];
  m.righe.forEach(function(r){ var x=vociRiga(r); if(x===null) return; out.push(x); orig.push(r.k==="fissa" && !!r.orig && !x.trim()); });
  if(vuoto){   /* partendo da una sezione vuota le righe bianche di prima non restano fra quelle nuove; senza righe nuove il testo è quello di prima */
    if(!out.some(function(x){ return x.trim(); })) return m.orig;
    out=out.filter(function(x, i){ return !orig[i]; });
  }
  return out.join("\n");
}
function vociImposta(m, i, k, v){ var r=m.righe[i]; if(r && r.k==="riga"){ r.campi[k]=String(v); if(k==="etichetta") r.battuta=true; } }
function vociNuova(etichetta){ return {k:"riga", raw:"", nuova:true, c:{tipo:"etic", col:null, campi:{etichetta:"", testo:""}}, campi:{etichetta:etichetta||"", testo:""}}; }
/* dopo l'ultima riga scritta, prima delle note accodate e delle righe vuote in fondo */
function vociDove(m){
  var j=m.righe.length;
  while(j>0 && m.righe[j-1].k==="fissa" && (!m.righe[j-1].raw.trim() || vociNota(m.righe[j-1].raw))) j--;
  return j;
}
function vociAggiungi(m, etichetta){ var j=vociDove(m); m.righe.splice(j,0,vociNuova(etichetta)); return j; }
function vociTogli(m, i){ if(m.righe[i] && m.righe[i].k==="riga") m.righe.splice(i,1); }
/* le voci comuni che mancano (una riga senza voce ma che ne comincia con una nota conta come presente) */
function vociMancanti(m){
  var c={};
  m.righe.forEach(function(r){
    if(r.k!=="riga") return;
    var et=pianoUnaRiga(r.campi.etichetta), x=et ? vociCorrisponde(m.sez, et) : vociSpezza(m.sez, r.campi.testo);
    if(x && !et) x=vociCorrisponde(m.sez, x.etichetta);
    if(x) c[x.id]=1;
  });
  var inglese=typeof I18N!=="undefined" && I18N.lang==="en";
  return (VOCI_NOTE[m.sez]||[]).filter(function(v){ return !c[v[0]] && !(inglese && m.sez==="info" && VOCI_SOLO_IT[v[0]]); }).map(function(v){ return {id:v[0], nome:vociNome(v[0])}; });
}
/* la divisione proposta per una riga senza voce: mai applicata da sola */
function vociProposta(m, i){
  var r=m.righe[i];
  return !r || r.k!=="riga" || r.no || pianoUnaRiga(r.campi.etichetta) ? null : vociSpezza(m.sez, r.campi.testo);
}
function vociAccetta(m, i){ var p=vociProposta(m, i); if(p){ m.righe[i].campi.etichetta=p.etichetta; m.righe[i].campi.testo=p.testo; } }
function vociRifiuta(m, i){ if(m.righe[i]) m.righe[i].no=true; }
/* INCOLLARE più righe (WhatsApp, mail): ognuna diventa una riga, scritta com'è; nessuna si perde e niente si divide da solo.
   `i`/`k` = la casella, `prima`/`dopo` = ciò che sta attorno al cursore. La prima riga, se non ha una voce sua, riempie la casella Testo.
   Ritorna l'indice dell'ultima riga toccata, o null se è una riga sola (la gestisce la casella). */
function vociIncolla(m, i, k, prima, incollato, dopo){
  var linee=String(incollato==null?"":incollato).replace(/\r\n?/g,"\n").split("\n");
  if(linee.filter(function(x){ return x.trim(); }).length<2) return null;
  while(!linee[0].trim()) linee.shift();
  while(!linee[linee.length-1].trim()) linee.pop();
  var r=m.righe[i]; if(!r || r.k!=="riga") return null;
  var dove=i;
  if(k==="testo"){
    var sua=vociFissa(linee[0]) || vociSpezza(m.sez, pianoPezzi(linee[0]).corpo) || (PIANO_RE_ETIC.exec(pianoPezzi(linee[0]).corpo)||[])[1];
    if(sua){ r.campi.testo=prima+dopo; }
    else { r.campi.testo=prima+linee.shift(); linee[linee.length-1]+=dopo; }
    dove=i+1;
    /* la casella rimasta vuota e senza voce se ne va: le righe prendono il suo posto */
    if(r.nuova && !pianoUnaRiga(r.campi.etichetta) && !pianoUnaRiga(r.campi.testo)){ m.righe.splice(i,1); dove=i; }
  } else if(r.nuova && !pianoUnaRiga(r.campi.etichetta) && !pianoUnaRiga(r.campi.testo)){ m.righe.splice(i,1); }
  var nuove=linee.map(function(x){ return vociRigaLetta(m.sez, x); });
  Array.prototype.splice.apply(m.righe, [dove,0].concat(nuove));
  return dove+nuove.length-1;
}
