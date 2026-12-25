/* FOGLI PER GLI ALTRI (PDP 3b, 26/12/2026): dalla scheda e dal palco i fogli per il teatro, il service, i musicisti e «per me».
   Riservatezza: in un foglio per altri entra SOLO ciò che sta in un elenco chiuso (le sezioni e le etichette qui sotto) ed è «chiaro»; il resto resta fuori e si conta.
   Il telefono è al massimo UNO, scelto ogni volta. Nessun DOM e nessuna rete: scheda, disegno e jsPDF arrivano dagli argomenti.
   Usa schedaCelle / schedaEsc / dataIsoValida (template), schPulisci / schFont / schBlocco / schTab / schIntestazione (scheda-pdf.js), pianoVoci / pianoGiornata / pianoStato / pianoPiega / pianoData (scheda-piano.js). */

var FOGLI_TIPI=["teatro","service","musicisti","me"];
/* le etichette di Logistica ammesse, foglio per foglio (senza accenti, minuscole, dall'inizio). Ciò che non è qui resta fuori. */
var FOGLI_LOGISTICA={
  teatro:/^(scarico|carico|unloading|load[ -]?(in|out)|camerin[oi]|dressing rooms?|sedie?|chairs?|leggii?|music stands?|pedan[ae]|risers?|prese|corrente|alimentazione|power)\b/,
  service:/^(scarico|carico|unloading|load[ -]?(in|out)|corrente|prese|alimentazione|power|ascolti|spie|monitors?|in-?ears?|wedges?|squadra|tecnici|facchini|crew|sedie?|chairs?|leggii?|music stands?|pedan[ae]|risers?|backline|microfoni|microphones?|strumenti|instruments|luci|lights|audio|impianto|pa)\b/,
  musicisti:/^(parcheggio|parking|ztl|ingresso|entrata|entrance|artists?'? entrance|stage door|abito|abbigliamento|dress)\b/
};
/* della Logistica del service, ciò che va sotto «Chi porta cosa» */
var FOGLI_MATERIALE=/^(sedie?|chairs?|leggii?|music stands?|pedan[ae]|risers?|ascolti|spie|monitors?|in-?ears?|wedges?|backline|microfoni|microphones?|strumenti|instruments|luci|lights|audio|impianto|pa)\b/;

/* ---------- il filtro ---------- */
/* Telefono: 7 o più cifre di fila (anche con spazi, punti, barre, parentesi). Date, orari e stagioni si tolgono prima, parola per parola. */
function fogliHaTelefono(t){
  var tempo="(?:\\d{1,2}[:.]\\d{2}|\\d{1,2}[\\/.\\-]\\d{1,2}(?:[\\/.\\-]\\d{2,4})?|\\d{4}-\\d{2}-\\d{2}|(?:19|20)\\d\\d(?:[\\/\\-](?:19|20)?\\d\\d)?)";
  var intero=new RegExp("^\\(?"+tempo+"(?:[-–—]"+tempo+")?[)\\],.;:]?$");
  var resto=String(t).split(/\s+/).map(function(p){ return intero.test(p) ? "|" : p; }).join(" ");
  return (resto.match(/\+?\(?\d(?:[\d .\-\/()]*\d)?/g)||[]).some(function(x){ return x.replace(/\D/g,"").length>=7; });
}
/* codici di accesso (porta, cancello, allarme, Wi-Fi, password) e codice fiscale: chi ha il foglio non deve poter entrare né identificare qualcuno */
function fogliCodice(t){
  t=String(t==null?"":t);
  return /\b(codic[ei]|password|passwd|pwd|passcode|passphrase|wi-?fi|tastierino|keypad|combinazione|chiave (di )?rete|network key)\b/i.test(t)
    || /\bcodes?\b/i.test(t.replace(/\b(dress|zip|post) codes?\b/gi," "))   /* niente lookbehind: app.js resta ES2017 */
    || /\bpin\b[^.;|]{0,10}\d{3,}/i.test(t)
    || /\b(porta|portone|cancell(o|etto)|allarme|antifurto|serratura|lucchetto|sbarra|gate|alarm|door|lock)\b[^.;|,\d]{0,14}\d{3,8}(?![\d.,:x×]| ?(cm|mm|m|metri|kg|a|w|v|x|×)\b)/i.test(t)   /* non le misure né gli orari */
    || /\d{3,}\s?#|#\s?\d{3,}/.test(t)
    || /\b[A-Z]{3} ?[A-Z]{3} ?[\dLMNPQRSTUV]{2}[A-EHLMPRST][\dLMNPQRSTUV]{2} ?[A-Z][\dLMNPQRSTUV]{3}[A-Z]\b/i.test(t) || /\bc\.f\.|\bcf\s*:|\b(tax|fiscal) code\b/i.test(t);
}
function fogliRiservato(t){
  t=String(t==null?"":t);
  return fogliHaTelefono(t)
    || fogliCodice(t)
    || /\S@\S+\.\w{2,}/.test(t)                                                            /* indirizzi di posta */
    || /•|\*{2,}\d|\d\*{2,}|\bxxx+\d*/i.test(t)                                           /* numeri oscurati */
    || /\b[A-Z]{2}\d{3}[A-Z]{2}\b/i.test(t) || /\b[A-Z]{2}[ -]\d{3}[ -]?[A-Z]{2}\b/.test(t) || /\b(targa|targhe|targat[aoie]|number plate|licen[cs]e plate)\b/i.test(t)
    || /[€$£]|\b(euro|eur|chf|usd|gbp|compens\w*|cachet|fattur\w*|rimbors\w*|pagament\w*|pagat\w*|pagher\w*|paga|pagano|bonific\w*|iban|preventiv\w*|prezz\w*|costo|costi|costa|costano|fees?|paid|payment|invoice|price|costs?|budget|acconto|saldo|contanti|cash)\b|\d\s*a testa\b/i.test(t)
    || /\b(nota privata|private note|solo per (me|te|noi)|non dir(e|lo|gli|le)|tra di noi|confidenziale|confidential|uso interno|non mandare|do not share)\b/i.test(t)
    || /\b(allergi\w*|celiac\w*|intolleran\w*|diabet\w*|coeliac)\b/i.test(t)                /* dati di salute */
    || /\b(whats?app|telefonata|al telefono|per telefono|nota vocale|messaggio vocale|sms|dice|dicono|ha detto|hanno detto|detto da|ha scritto|riferisce|mi ha|confermat[oaie] da|confirmed by|said|told me|according to|via mail|per mail|via e-?mail)\b|\bfont[ei]\s*:/i.test(t)
    || /\bWA\b/.test(t) || /\b[Ss]econdo [A-ZÀ-Ý]/.test(t);
}
function fogliIncerto(t){
  t=String(t==null?"":t);
  return pianoStato(t)==="da_chiarire" || /\b(dedotto|forse|boh|non so|non si sa|in forse|da vedere|da capire|maybe|unconfirmed|not confirmed|tbd)\b/i.test(t) || /\?(?=\s|$|[)\]»"'|])/.test(t);
}
/* "" = può uscire · "riservato" · "chiarire". L'incertezza si guarda sul testo com'è (una nota «(da chiarire)» vale), il resto su quello pulito dalle fonti. */
function fogliGiudica(grezzo, pulito){
  if(fogliRiservato(pulito===undefined ? schPulisci(grezzo) : pulito)) return "riservato";
  return fogliIncerto(grezzo) ? "chiarire" : "";
}

/* ---------- la scheda a righe ---------- */
function fogliRighe(testo){
  var out=[], testa=false;
  String(testo==null?"":testo).split("\n").forEach(function(r){
    var t=r.trim(); if(!t) return;
    var c=schedaCelle(t);
    if(!c){ out.push(t.replace(/^[-*•]\s+/,"")); return; }
    if(c.every(function(x){ return x===""||/^:?-{2,}:?$/.test(x); })) return;
    if(!testa){ testa=true; return; }   /* l'intestazione delle colonne */
    out.push(c.filter(Boolean).join(" · "));
  });
  return out;
}
/* i numeri di telefono scritti in Logistica e Info, ognuno col nome che lo precede sulla sua riga (se si può dire) */
function fogliNumeri(sc){
  var out=[];
  ["logistica","info"].forEach(function(k){
    fogliRighe(sc[k]).forEach(function(riga){
      var v=pianoVoci(riga)[0]; if(!v) return;
      var re=/\+?\d(?:[ .\-\/]?\d){7,14}(?!\d)/g, m, prima=0;
      while((m=re.exec(v.testo))){
        var n=m[0];
        if(/^\d{1,2}[.\-\/]\d{1,2}[.\-\/]\d{2,4}$/.test(n) || !/^[+03]/.test(n)) continue;
        if(fogliCodice(v.etichetta+": "+v.testo.slice(prima, m.index+n.length))) continue;   /* un codice lungo non è un telefono da offrire */
        var nome=schPulisci(v.testo.slice(prima, m.index)).replace(/^[\s,;:()\/+\-–]+|[\s,;:()\/+\-–]+$/g,"").replace(/^(oppure|o|e|or|and)\s+/i,"").replace(/\s+(cell?|tel|telefono|phone|al|n)\.?$/i,"").trim();
        prima=m.index+n.length;
        var et=fogliRiservato(v.etichetta) ? "" : v.etichetta;
        out.push({id:out.length, sez:k, riga:riga, etichetta:et, nome:(nome.length<=60 && !fogliRiservato(nome)) ? nome : "", numero:n});
      }
    });
  });
  return out;
}

/* ---------- il modello di un foglio ----------
   ctx = {ev:{titolo,luogo,evDate}, disegno:{sezioni (foglioTeatroDati), persone, ascolti}, tel: id del numero scelto} */
function foglioModello(tipo, scheda, ctx){
  if(FOGLI_TIPI.indexOf(tipo)<0) throw new Error("foglio non previsto: "+tipo);
  ctx=ctx||{}; var sc=scheda||{}, ev=ctx.ev||{}, dis=ctx.disegno||{}, perMe=(tipo==="me");
  var M={tipo:tipo, titolo:"", data:"", dataIso:"", ora:"", luogo:"", orari:[], logistica:[], chiporta:[], pasti:[], materiali:[], contatto:"", sezioni:[], fuori:[], numeri:fogliNumeri(sc), scheda:0};
  var scelto=M.numeri.filter(function(x){ return x.id===ctx.tel; })[0]||null;
  var fuori=function(sez, riga, motivo){ if(scelto && scelto.sez===sez && scelto.riga===riga) return; if(!perMe) M.fuori.push({sez:sez, testo:riga, motivo:motivo}); };

  /* testata: Evento, Data, Ora, Luogo dalla sezione Info; altrimenti dal documento. Un campo incerto o riservato si lascia vuoto. */
  var campi={}, altreInfo=[];
  fogliRighe(sc.info).forEach(function(riga){
    var m=/^([^:]{2,20}):\s*(.+)$/.exec(riga), k=m ? pianoPiega(m[1]).trim() : "";
    k=({evento:"titolo",titolo:"titolo",data:"data",ora:"ora",luogo:"luogo"})[k];
    if(!k || campi[k]!==undefined){ altreInfo.push(riga); return; }
    var j=perMe ? "" : fogliGiudica(riga);
    if(j){ campi[k]=""; fuori("info", riga, j); return; }
    campi[k]=perMe ? m[2].trim() : schPulisci(m[2]); M.scheda++;
  });
  var buono=function(x){ x=String(x||"").trim(); return (perMe || !fogliGiudica(x)) ? x : ""; };
  M.titolo=campi.titolo!==undefined ? campi.titolo : buono(titoloSenzaVersione(ev.titolo||""));
  M.luogo=campi.luogo!==undefined ? campi.luogo : buono(ev.luogo);
  M.ora=campi.ora||"";
  if(campi.data!=="") M.dataIso=pianoData(sc.info, ev.evDate)||"";
  M.data=M.dataIso ? M.dataIso.split("-").reverse().join("/") : "";

  /* convocazioni e orari: Ora, Cosa, Chi, Dove; la colonna Nota non esce mai */
  if(!perMe) pianoGiornata(sc.convocazioni).forEach(function(r){
    if(!r.cosa && !r.ora && !r.quando && !r.chi && !r.dove) return;
    var c={giorno:r.giorno, ora:r.ora ? r.ora+(r.fine?"–"+r.fine:"") : schPulisci(r.quando), cosa:schPulisci(r.cosa), chi:schPulisci(r.chi), dove:schPulisci(r.dove)};
    var riga=[c.giorno, c.ora, r.cosa, r.chi, r.dove].filter(Boolean).join(" · ");
    var j=fogliRiservato([c.cosa,c.chi,c.dove,schPulisci(r.quando)].join(" | ")) ? "riservato"
        : (r.stato!=="chiaro" || !c.ora || !c.cosa || fogliIncerto([r.quando,r.cosa,r.chi,r.dove].join(" | "))) ? "chiarire" : "";
    if(!j && tipo==="musicisti" && /^(service|tecnic|facchin|crew|sala)/.test(pianoPiega(c.chi))) j="altro";   /* lo scarico non è una convocazione dei musicisti */
    if(j) fuori("convocazioni", riga, j); else { M.orari.push(c); M.scheda++; }
  });

  /* logistica: solo le etichette ammesse per quel foglio */
  if(!perMe) fogliRighe(sc.logistica).forEach(function(riga){
    var v=pianoVoci(riga)[0]; if(!v) return;
    var e=pianoPiega(v.etichetta), pulito=schPulisci(v.testo), j=fogliGiudica(riga, schPulisci(v.etichetta+": "+v.testo));
    if(!j && (!e || !FOGLI_LOGISTICA[tipo].test(e) || !pulito)) j="altro";
    if(j){ fuori("logistica", riga, j); return; }
    (tipo==="service" && FOGLI_MATERIALE.test(e) ? M.chiporta : M.logistica).push({k:v.etichetta, v:pulito}); M.scheda++;
  });
  if(!perMe) fogliRighe(sc.pasti).forEach(function(riga){
    var pulito=schPulisci(riga), j=fogliGiudica(riga, pulito);
    if(!j && (tipo!=="musicisti" || !pulito)) j="altro";
    if(j) fuori("pasti", riga, j); else { M.pasti.push(pulito); M.scheda++; }
  });
  /* le altre sezioni non entrano in nessun foglio per altri */
  if(!perMe){
    altreInfo.forEach(function(riga){ fuori("info", riga, fogliGiudica(riga)||"altro"); });
    ["organico","scaletta","mixerini","note","post_concerto"].forEach(function(k){ fogliRighe(sc[k]).forEach(function(riga){ fuori(k, riga, "altro"); }); });
  } else {
    ["info","convocazioni","organico","logistica","pasti","scaletta","mixerini","note","post_concerto"].forEach(function(k){
      var righe=fogliRighe(sc[k]); if(righe.length){ M.sezioni.push({sez:k, righe:righe}); M.scheda+=righe.length; }
    });
  }

  /* dal palco: le stesse righe del «Foglio per il teatro» (nessun conto nuovo) */
  if(tipo!=="musicisti"){
    var persone=dis.persone|0;
    if(persone) M.materiali.push({t:"Persone", righe:[["Persone sul palco", String(persone)]]});
    (dis.sezioni||[]).forEach(function(z){
      if(tipo==="service" && z.t==="Dal teatro") return;
      var righe=z.righe.filter(function(r){
        if(perMe) return true;
        var testoUtente=/^(Alimentazione|Dal teatro|Sedie senza braccioli)$/.test(r[0]);
        var j=fogliRiservato(r[1]) ? "riservato" : (testoUtente && fogliIncerto(r[1])) ? "chiarire" : "";
        if(j) M.fuori.push({sez:"palco", testo:r[0]+": "+r[1], motivo:j});
        return !j;
      });
      if(righe.length) M.materiali.push({t:z.t, righe:righe});
    });
    if((tipo==="service" || perMe) && dis.ascolti){   /* al service gli ascolti servono per primi */
      var asc={t:"Ascolti", righe:[["Ascolti", String(dis.ascolti).replace(/^Ascolti:\s*/,"")]]};
      if(tipo==="service") M.materiali.splice(persone?1:0, 0, asc); else M.materiali.push(asc);
    }
  }
  if(scelto && !perMe) M.contatto=(scelto.etichetta ? scelto.etichetta+": " : "")+(scelto.nome ? scelto.nome+" " : "")+scelto.numero;
  return M;
}

/* ---------- i titoli, nella lingua del documento (PDF) e in quella dell'app (pannello) ---------- */
function fogliTitoliDoc(){
  return {teatro:docT("foglio.teatro"), service:docT("foglio.service"), musicisti:docT("foglio.musicisti"), me:docT("foglio.me"), evento:docT("foglio.evento"),
    orari:docT("foglio.orari"), convocazioni:docT("foglio.convocazioni"), ora:docT("foglio.ora"), cosa:docT("foglio.cosa"), chi:docT("foglio.chi"), dove:docT("foglio.dove"),
    logistica:docT("foglio.logistica"), luogo:docT("foglio.luogo"), chiporta:docT("foglio.chiporta"), pasti:docT("foglio.pasti"), persone:docT("foglio.persone"), personeSulPalco:docT("foglio.personeSulPalco"),
    ascolti:docT("foglio.ascolti"), contatto:docT("foglio.contatto"), inizio:docT("foglio.inizio"), nota:docT("foglio.nota"), nonDaMandare:docT("foglio.nonDaMandare"), vuoto:docT("foglio.vuoto"),
    sez:{info:docT("foglio.sez.info"), convocazioni:docT("foglio.sez.convocazioni"), organico:docT("foglio.sez.organico"), logistica:docT("foglio.sez.logistica"), pasti:docT("foglio.sez.pasti"),
      scaletta:docT("foglio.sez.scaletta"), mixerini:docT("foglio.sez.mixerini"), note:docT("foglio.sez.note"), post_concerto:docT("foglio.sez.post_concerto")}};
}
function fogliTitoliUi(){
  return {teatro:uiT("foglio.teatro"), service:uiT("foglio.service"), musicisti:uiT("foglio.musicisti"), me:uiT("foglio.me"), evento:uiT("foglio.evento"),
    orari:uiT("foglio.orari"), convocazioni:uiT("foglio.convocazioni"), ora:uiT("foglio.ora"), cosa:uiT("foglio.cosa"), chi:uiT("foglio.chi"), dove:uiT("foglio.dove"),
    logistica:uiT("foglio.logistica"), luogo:uiT("foglio.luogo"), chiporta:uiT("foglio.chiporta"), pasti:uiT("foglio.pasti"), persone:uiT("foglio.persone"), personeSulPalco:uiT("foglio.personeSulPalco"),
    ascolti:uiT("foglio.ascolti"), contatto:uiT("foglio.contatto"), inizio:uiT("foglio.inizio"),
    sez:{info:uiT("foglio.sez.info"), convocazioni:uiT("foglio.sez.convocazioni"), organico:uiT("foglio.sez.organico"), logistica:uiT("foglio.sez.logistica"), pasti:uiT("foglio.sez.pasti"),
      scaletta:uiT("foglio.sez.scaletta"), mixerini:uiT("foglio.sez.mixerini"), note:uiT("foglio.sez.note"), post_concerto:uiT("foglio.sez.post_concerto")}};
}
function fogliTitoloLogistica(M, L){ return M.tipo==="musicisti" ? L.luogo : L.logistica; }
function fogliVuoto(M){ return !M.orari.length && !M.logistica.length && !M.chiporta.length && !M.pasti.length && !M.materiali.length && !M.sezioni.length && !M.contatto; }
function fogliGiorno(iso, lingua){
  if(!dataIsoValida(iso)) return "";
  try{ return new Date(iso+"T12:00:00Z").toLocaleDateString(lingua==="en"?"en-GB":"it-IT",{weekday:"long", timeZone:"UTC"}); }catch(e){ return ""; }
}

/* ---------- il PDF (A4 verticale, solo testo vettoriale). opz = {L: fogliTitoliDoc(), lingua, utente(testo): lo protegge dalla traduzione} ----------
   Il piè di pagina («GG/MM/AAAA HH:MM · 1 di N», credito, a 16 mm dal bordo) lo mette chi chiama. */
function foglioDisegna(doc, M, opz){
  var L=opz.L, utente=opz.utente||function(){}, X=18, W=174, YMAX=270, y=18;
  var nuova=function(h){ if(y+h>YMAX){ doc.addPage("a4","portrait"); y=18; } };
  /* testo a capo in w mm: mio = scritto dall'utente (non si traduce). Torna le righe già spezzate. */
  var spezza=function(t, w, pt, bold, mio){
    schFont(doc, pt, bold); t=String(t);
    if(mio) utente(t);
    var r=doc.splitTextToSize(t, w); if(mio) r.forEach(utente);
    return r;
  };
  var scrivi=function(righe, x, yy, pt, bold, grigio){
    schFont(doc, pt, bold); if(grigio) doc.setTextColor(85,85,85);
    righe.forEach(function(r,i){ doc.text(r, x, yy+pt*SCH_MM_PT*0.82+i*pt*SCH_MM_PT*1.22); });
    return righe.length*pt*SCH_MM_PT*1.22;
  };
  var pezzo=function(t, pt, bold, mio, grigio){ var r=spezza(t, W, pt, bold, mio), h=r.length*pt*SCH_MM_PT*1.22; nuova(h); scrivi(r, X, y, pt, bold, grigio); y+=h; };
  var sezione=function(t, mio){
    y+=4; nuova(18);   /* il titolo non resta solo in fondo alla pagina */
    var r=spezza(t, W, 11, true, mio); y+=scrivi(r, X, y, 11, true)+1;
    doc.setDrawColor(209,213,219); doc.setLineWidth(0.25); doc.line(X, y, X+W, y); y+=2.6;
  };
  /* coppie etichetta · valore; una voce senza etichetta occupa la riga intera */
  var coppie=function(lista, mioK, mioV){
    lista.forEach(function(c){
      if(!c.k){ pezzo(c.v, 10, false, mioV); y+=1.6; return; }
      var k=spezza(c.k, 46, 10, true, mioK), v=spezza(c.v, W-50, 10, false, mioV), h=Math.max(k.length, v.length)*10*SCH_MM_PT*1.22+1.6;
      nuova(h); scrivi(k, X, y, 10, true); scrivi(v, X+50, y, 10, false); y+=h;
    });
  };

  pezzo(String(L[M.tipo]).toUpperCase()+(M.tipo==="me" ? " · "+L.nonDaMandare.toUpperCase() : "")+(opz.stato ? " · "+String(opz.stato).toUpperCase() : ""), 9, true, false, true); y+=1.2;
  pezzo(M.titolo||L.evento, 17, true, !!M.titolo); y+=0.8;
  var quando=[M.data, fogliGiorno(M.dataIso, opz.lingua), M.ora ? L.inizio+" "+M.ora : ""].filter(Boolean).join(" · ");
  if(quando) pezzo(quando, 10.5, false);
  if(M.luogo) pezzo(M.luogo, 10.5, false, true);
  y+=2; doc.setDrawColor(31,41,55); doc.setLineWidth(0.5); doc.line(X, y, X+W, y); y+=1;

  if(M.orari.length){
    sezione(M.tipo==="musicisti" ? L.convocazioni : L.orari);
    var col=[24,74,44,32], piuGiorni=M.orari.some(function(r){ return r.giorno && r.giorno!==(M.data||"").slice(0,5); });
    var righe=M.orari.map(function(r){ return {c:[(piuGiorni && r.giorno ? r.giorno+" " : "")+r.ora, r.cosa, r.chi, r.dove]}; });
    righe.forEach(function(r){ r.c.forEach(function(t,k){ spezza(t, col[k]-3.2, 10, false, true); }); });   /* le celle le spezza schTab: qui si proteggono i pezzi */
    var t=schTab(doc, {x:X, y:y, col:col, testa:[L.ora, L.cosa, L.chi, L.dove], righe:righe, pt:10, yMax:YMAX, nuovaPagina:function(){ doc.addPage("a4","portrait"); return 18; }});
    y=t.y+1;
  }
  if(M.logistica.length){ sezione(fogliTitoloLogistica(M, L)); coppie(M.logistica, true, true); }
  if(M.chiporta.length){ sezione(L.chiporta); coppie(M.chiporta, true, true); }
  if(M.pasti.length){ sezione(L.pasti); coppie(M.pasti.map(function(p){ return {k:"", v:p}; }), false, true); }
  M.sezioni.forEach(function(z){ sezione(L.sez[z.sez]||z.sez); coppie(z.righe.map(function(r){ return {k:"", v:r}; }), false, true); });
  M.materiali.forEach(function(z){
    sezione(z.t==="Persone" ? L.persone : z.t==="Ascolti" ? L.ascolti : z.t);
    coppie(z.righe.map(function(r){ return {k:r[0]==="Persone sul palco" ? L.personeSulPalco : r[0]==="Ascolti" ? L.ascolti : r[0], v:r[1]}; }), false, false);
  });
  if(M.contatto){ sezione(L.contatto); pezzo(M.contatto, 11, true, true); }
  if(fogliVuoto(M)){ y+=5; pezzo(L.vuoto, 10, false); }
  if(M.materiali.length){ y+=3; pezzo(L.nota, 8.5, false, false, true); }
}

/* ---------- l'anteprima nel pannello: cosa entrerà, cosa resta fuori, il numero ---------- */
function fogliBloccoHtml(){
  var L=fogliTitoliUi();
  return '<div class="pp-bl pp-fg"><div class="pp-h">'+schedaEsc(uiT("foglio.daMandare"))+'<i>PDF</i></div><div class="pp-fgb">'+
    FOGLI_TIPI.map(function(t){ return '<button type="button" class="sc-b sc-ghost" data-sc="fg-apri" data-s="'+t+'">'+schedaEsc(L[t])+'</button>'; }).join("")+'</div></div>';
}
function fogliAnteprimaHtml(M, stato){
  var L=fogliTitoliUi(), en=(typeof I18N!=="undefined" && I18N.lang==="en"), h="";
  var app=function(t){ return uTxt(en ? (_docEnTrad(String(t))||String(t)) : String(t)); };   /* le righe fatte dall'app, nella lingua dell'app */
  var bl=function(t, righe){ if(righe.length) h+='<div class="pp-bl"><div class="pp-h">'+schedaEsc(t)+'</div>'+righe.join("")+'</div>'; };
  var rg=function(k, v){ return '<div class="pp-fr">'+(k?'<b>'+schedaEsc(k)+'</b> ':'')+schedaEsc(v)+'</div>'; };
  h+='<div class="pp-fn">'+schedaEsc(M.tipo==="me" ? uiT("foglio.avvisoMe") : uiT("foglio.avvisoAltri"))+'</div>';
  if(M.titolo||M.data||M.luogo||M.ora) h+='<div class="pp-ft"><b>'+schedaEsc(M.titolo||L.evento)+'</b><span>'+schedaEsc([M.data, M.ora ? L.inizio+" "+M.ora : "", M.luogo].filter(Boolean).join(" · "))+'</span></div>';
  bl(M.tipo==="musicisti" ? L.convocazioni : L.orari, M.orari.map(function(r){ return rg([r.giorno, r.ora].filter(Boolean).join(" "), [r.cosa, r.chi, r.dove].filter(Boolean).join(" · ")); }));
  bl(fogliTitoloLogistica(M, L), M.logistica.map(function(c){ return rg(c.k, c.v); }));
  bl(L.chiporta, M.chiporta.map(function(c){ return rg(c.k, c.v); }));
  bl(L.pasti, M.pasti.map(function(p){ return rg("", p); }));
  M.sezioni.forEach(function(z){ bl(L.sez[z.sez]||z.sez, z.righe.map(function(r){ return rg("", r); })); });
  M.materiali.forEach(function(z){
    bl(z.t==="Persone" ? L.persone : z.t==="Ascolti" ? L.ascolti : app(z.t), z.righe.map(function(r){
      return rg(r[0]==="Persone sul palco" ? L.personeSulPalco : r[0]==="Ascolti" ? L.ascolti : app(r[0]), app(r[1])); }));
  });
  if(M.contatto) bl(L.contatto, [rg("", M.contatto)]);
  if(M.fuori.length){
    var motivi=[["chiarire", uiT("foglio.fuoriChiarire")], ["riservato", uiT("foglio.fuoriRiservato")], ["altro", uiT("foglio.fuoriAltro")]];
    h+='<details class="pp-fuori"'+(stato.apertoFuori?" open":"")+'><summary>'+schedaEsc(uiT("foglio.fuori",{n:M.fuori.length}))+'</summary>'+motivi.map(function(m){
      var l=M.fuori.filter(function(f){ return f.motivo===m[0]; });
      return l.length ? '<div class="pp-fm">'+schedaEsc(m[1])+' ('+l.length+')</div>'+l.map(function(f){ return rg("", f.testo); }).join("") : "";
    }).join("")+'</details>';
  } else if(M.tipo!=="me") h+='<div class="pp-fn">'+schedaEsc(uiT("foglio.fuoriNiente"))+'</div>';
  if(M.tipo!=="me" && M.numeri.length){
    h+='<label class="pp-tel"><span>'+schedaEsc(uiT("foglio.telefono"))+'</span><select data-fg="tel"><option value="">'+schedaEsc(uiT("foglio.nessunNumero"))+'</option>'+
      M.numeri.map(function(x){ return '<option value="'+x.id+'"'+(stato.tel===x.id?" selected":"")+'>'+schedaEsc([x.nome||x.etichetta, x.numero].filter(Boolean).join(" · "))+'</option>'; }).join("")+'</select></label>';
  }
  h+='<div class="pp-fa"><button type="button" class="sc-b sc-pri" data-sc="fg-scarica"'+(stato.inCorso||fogliVuoto(M)?" disabled":"")+'>'+schedaEsc(uiT("foglio.scarica"))+'</button></div>'+
    (stato.msg?'<div class="sc-av'+(stato.msg.ko?" sc-err":"")+'" role="status">'+schedaEsc(stato.msg.testo)+'</div>':'');
  return h;
}
