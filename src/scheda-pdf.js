/* DALLA SCHEDA EVENTO AI PDF DELLA CARTELLINA (24/12/2026, lotto S4 del blocco «cartellina dal telefono»).
   Dalle sezioni di testo della scheda (Markdown: info, convocazioni, pasti, logistica, scaletta…) escono quattro fogli:
     scaletta_fonico     A4, UNA facciata, tabella con bordi: N° · Titolo · Chi canta (bis indicato). Il foglio gira: niente note, fonti, «da chiarire».
     convocazioni_orari  A4: Ora · Cosa · Chi · Dove (convocazioni «a leggio») + riquadro «Cibo dell'orchestra» e, a parte, i pasti dei tecnici e «Altro sui pasti». Qui «da chiarire» si vede (il foglio è per Simone).
     logistica           A4 dalla sezione Logistica, senza fonti.
     cartellina_a3       retro dell'A3 v2 (M-123): a sinistra intestazione, Convocazioni e orari, Cibo, contatti in piccolo; a destra la scaletta per il fonico.
                         Il fronte (lo stage plot) lo disegna chi chiama con pdfCostruisciDoc, poi si aggiunge il retro con schCartellinaRetro.
   Regole di questo file: SOLO dichiarazioni di funzione (all'avvio una `var` scritta più in basso vale undefined, AGENTS §8 «Boot»); nessun dato dell'app letto
   da qui (tutto arriva dagli argomenti), così lo stesso codice gira nell'editor, nel modo rendering (?render=1) e nei test con jsPDF vero.
   Fogli: piede «GG/MM/AAAA HH:MM · 1 di N» (ora di generazione, fuso di Roma), margini ≥ 15 mm, nome «Scaletta - Luogo GG.MM.AA - AAAA-MM-GG HHMM.pdf».
   Righe prudenti: ciò che non si capisce va nel PDF così com'è (senza la fonte), mai inventato. */

/* ---------- ora e nomi ---------- */
function schOraRoma(d){
  d=d instanceof Date&&!isNaN(d.getTime()) ? d : new Date();
  var p={};
  new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Rome", year:"numeric", month:"2-digit", day:"2-digit", hour:"2-digit", minute:"2-digit", hourCycle:"h23"})
    .formatToParts(d).forEach(function(x){ p[x.type]=x.value; });
  return {testo:p.day+"/"+p.month+"/"+p.year+" "+p.hour+":"+p.minute, file:p.year+"-"+p.month+"-"+p.day+" "+p.hour+p.minute};
}
var SCH_TITOLI={scaletta_fonico:"Scaletta", convocazioni_orari:"Convocazioni e orari", logistica:"Logistica", cartellina_a3:"Cartellina A3"};
function schDocumentiValidi(){ return ["scaletta_fonico","convocazioni_orari","logistica","cartellina_a3"]; }
function schNomeFile(tipo, info, ora){
  var luogo=(info.citta||info.luogoBreve||"").replace(/[\\\/:*?"<>|\u0000-\u001f]+/g," ").replace(/\s+/g," ").trim();
  var m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(info.dataIso||""), data=m?m[3]+"."+m[2]+"."+m[1].slice(2):"";
  var parti=[SCH_TITOLI[tipo]||"Scheda"];
  var mezzo=[luogo, data].filter(Boolean).join(" ");
  if(mezzo) parti.push(mezzo);
  parti.push(ora.file);
  return parti.join(" - ")+".pdf";
}

/* ---------- pulizia delle righe ---------- */
/* Una nota è «interna» (non deve finire in un PDF che gira) se cita un canale o una fonte (mail, WA, locandina…), un nome proprio seguito da una data
   («Anna Rossi 15/12», «Simone il 17/12»), oppure è un'etichetta di lavoro («DA VERIFICARE», «da chiarire», «dedotto», e in quadre anche «CERTO», «scheda»).
   «(ordinanza n. 2 del 02/02/2024)» resta: la data viene dopo una parola minuscola. Vale per le parentesi tonde e per le quadre. */
function schParentesiFonte(c){
  return /\b(font[ei]|WA|WhatsApp|e-?mail|mail|locandina|checklist|verbale|telefonata|chiamata|vocale)\b/i.test(c)
    || /[A-ZÀ-Ý][a-zà-ÿ]+,?\s+(?:il\s+)?\d{1,2}\/\d{1,2}/.test(c);
}
function schNotaInterna(c, quadra){
  return schParentesiFonte(c) || /\b(da\s+verificare|da\s+chiarire|dedotto|simone\s+il)\b/i.test(c) || (quadra && /\b(certo|scheda)\b/i.test(c));
}
function schTogliMaschere(s){
  var n=0;
  s=String(s==null?"":s).replace(SCHEDA_RE_MASCHERA, function(){ n++; return ""; });
  return {testo:s, tolte:n};
}
/* Lettura a parentesi BILANCIATE: se un livello (anche annidato) cita una fonte, via tutto il blocco; altrimenti il blocco resta e si puliscono i livelli dentro.
   «Brano (fonte: WA (Mario) 12/12)» → «Brano». Parentesi non chiuse: il testo resta com'è. */
function schToglieBlocchi(s){
  var out="", i=0, n=s.length;
  while(i<n){
    var ch=s.charAt(i), chiusa=ch==="("?")":ch==="["?"]":"";
    if(!chiusa){ out+=ch; i++; continue; }
    var liv=0, j=i, k;
    for(k=i;k<n;k++){ var c=s.charAt(k); if(c==="("||c==="[") liv++; else if(c===")"||c==="]"){ liv--; if(liv===0){ j=k; break; } } }
    if(liv!==0 || j===i){ out+=ch; i++; continue; }                       /* non bilanciata: lasciata */
    var dentro=s.slice(i+1,j), quadra=ch==="[";
    if(s.charAt(j)!==chiusa){ out+=ch; i++; continue; }
    if(schNotaInterna(dentro, quadra)) out=out.replace(/[ \t]+$/,"");
    else out+=ch+schToglieBlocchi(dentro)+s.charAt(j);
    i=j+1;
  }
  return out;
}
function schPulisci(s){
  s=schToglieBlocchi(String(s==null?"":s));
  s=s.replace(/\s*\bFont[ei]:[^\n]*?(?:\.(?=\s|$)|$)/gi, "");                                         /* frasi «Fonte: …» fino al punto (i punti dentro un dominio non chiudono) */
  s=s.replace(/\s*\b[A-ZÀ-Ý][a-zà-ÿ]+\s+il\s+\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\s*:?[^\n]*?(?:\.(?=\s|$)|$)/g, "");   /* «Simone il 17/12: …» fino al punto */
  s=s.replace(/\s+[—–-]\s*(?:font[ei]|WA|WhatsApp|e-?mail|mail|locandina|checklist|verbale|telefonata|chiamata|vocale)\b[^\n]*$/i, "");   /* «… — WA 21/12», «… — fonte …» in coda */
  s=s.replace(/\s*\b(?:DA VERIFICARE|DEDOTTO|CERTO)\b/g, "");                                            /* etichette di lavoro scritte in maiuscolo senza parentesi */
  return s.replace(/[ \t]{2,}/g," ").replace(/\s+([,.;:])/g,"$1").replace(/[,;:\s]+$/,"").trim();
}
function schChi(s){
  var t=schPulisci(s).replace(/\bda\s+(?:chiarire|sapere|verificare)\b/gi,"").replace(/[ \t]{2,}/g," ").replace(/^[\s,;:+\/-]+|[\s,;:+\/-]+$/g,"").trim();
  return /^(—|-|–)?$/.test(t) ? "" : t;
}

/* ---------- tabelle Markdown ---------- */
function schCelle(riga){
  var t=String(riga==null?"":riga).trim();
  if(t.charAt(0)!=="|") return null;
  t=t.slice(1).replace(/\|\s*$/,"");
  var out=[], cur="", i, c;
  for(i=0;i<t.length;i++){
    c=t.charAt(i);
    if(c==="\\" && t.charAt(i+1)==="|"){ cur+="|"; i++; }
    else if(c==="|"){ out.push(cur.trim()); cur=""; }
    else cur+=c;
  }
  out.push(cur.trim());
  return out;
}
function schTabella(testo){
  var righe=[], testa=null;
  String(testo==null?"":testo).split("\n").forEach(function(r){
    var c=schCelle(r); if(!c) return;
    if(c.every(function(x){ return /^:?-{2,}:?$/.test(x); })) return;   /* la riga di separazione */
    if(!testa){ testa=c; return; }
    righe.push(c);
  });
  return {testa:testa||[], righe:righe};
}
function schColonna(testa, nomi, def){
  var i, k;
  for(i=0;i<testa.length;i++){ var h=String(testa[i]).toLowerCase().replace(/[^a-zà-ÿ0-9°]+/g,""); for(k=0;k<nomi.length;k++){ if(h===nomi[k]) return i; } }
  if(def>=0 && def<testa.length && /^(note|nota|fonte|fonti|annotazioni)$/.test(String(testa[def]).toLowerCase().replace(/[^a-zà-ÿ0-9°]+/g,""))) return -1;
  return def;
}
function schCella(r, i){ return i>=0 && i<r.length ? r[i] : ""; }

/* ---------- le sezioni ---------- */
function schSezioni(scheda){
  var o={}, ok=SCHEDA_SEZIONI;
  if(scheda && typeof scheda==="object") ok.forEach(function(k){ if(typeof scheda[k]==="string") o[k]=scheda[k]; });
  return o;
}
var SCH_GIORNI=["domenica","lunedì","martedì","mercoledì","giovedì","venerdì","sabato"];
function schInfo(sc, ev){
  ev=ev||{};
  var o={titolo:"", data:"", dataIso:"", giorno:"", ora:"", luogo:"", luogoBreve:"", citta:""}, extra="";
  String(sc.info||"").split("\n").forEach(function(r){
    var m=/^\s*([A-Za-zÀ-ÿ ]{2,20}):\s*(.+)$/.exec(r); if(!m) return;
    var k=m[1].toLowerCase().trim(), v=m[2].trim();
    if((k==="evento"||k==="titolo") && !o.titolo) o.titolo=schPulisci(v);
    else if(k==="data" && !o.data){
      var d=/(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(v);
      if(d){ o.dataIso=d[3]+"-"+("0"+d[2]).slice(-2)+"-"+("0"+d[1]).slice(-2); o.data=("0"+d[1]).slice(-2)+"/"+("0"+d[2]).slice(-2)+"/"+d[3]; }
      var g=/\(([a-zà-ÿ]+)\)/i.exec(v); if(g) extra=g[1].toLowerCase();
    }
    else if(k==="ora" && !o.ora){ var h=/(\d{1,2})[:.](\d{2})/.exec(v); if(h) o.ora=("0"+h[1]).slice(-2)+":"+h[2]; }
    else if(k==="luogo" && !o.luogo) o.luogo=schPulisci(v);
  });
  if(!o.titolo) o.titolo=schPulisci(ev.titolo||"");
  if(!o.luogo) o.luogo=schPulisci(ev.luogo||"");
  if(!o.dataIso && /^\d{4}-\d{2}-\d{2}$/.test(ev.evDate||"")){ var e=ev.evDate.split("-"); o.dataIso=ev.evDate; o.data=e[2]+"/"+e[1]+"/"+e[0]; }
  if(!o.ora && /^\d{1,2}[:.]\d{2}$/.test(ev.evTime||"")) o.ora=ev.evTime.replace(".",":");
  if(o.dataIso){
    var dt=new Date(o.dataIso+"T12:00:00Z");
    o.giorno=extra||(isNaN(dt.getTime())?"":SCH_GIORNI[dt.getUTCDay()]);
  }
  var cap=/\b\d{5}\s+([A-Za-zÀ-ÿ' ]+?)\s*(?:\(|,|$)/.exec(o.luogo);
  o.citta=cap?cap[1].trim():"";
  o.luogoBreve=o.luogo.split(",")[0].trim();
  return o;
}

function schScaletta(sc){
  var t=schTabella(sc.scaletta), cn=schColonna(t.testa,["n°","n","num","numero"],0), ct=schColonna(t.testa,["titolo","brano"],1), cc=schColonna(t.testa,["chicanta","voce","cantante","chi"],-1);
  var righe=[], brani=0, bis=0;
  t.righe.forEach(function(r){
    var num=schPulisci(schCella(r,cn)), tit=schChi(schCella(r,ct)), chi=schChi(schCella(r,cc));
    if(!num && !tit) return;
    var eBis=/^bis\b/i.test(num) || /\(\s*bis\s*\)/i.test(tit);
    if(eBis){ bis++; righe.push({tipo:"bis", n:"BIS", titolo:tit.replace(/\s*\(\s*bis\s*\)/i,"").trim(), chi:chi}); }
    else if(/^\d+$/.test(num)){ brani++; righe.push({tipo:"brano", n:num, titolo:tit, chi:chi}); }
    else righe.push({tipo:"riga", testo:[num,tit].filter(Boolean).join(": ")});   /* Pausa, Intro, Cambio, parlati */
  });
  return {righe:righe, brani:brani, bis:bis};
}
/* CHIEDI A CHI LO SA (scheda-domande.js): le forme di una domanda in attesa. Stanno qui perché i fogli che girano la devono riconoscere anche da soli. */
var PIANO_RE_CHIESTO=[/chiesto il \d{1,2}\/\d{1,2} [^,;|·]+?, da confermare/i, /asked [^,;|·]+? on \d{1,2}\/\d{1,2}, to be confirmed/i];
/* la riga di una domanda in attesa, nelle due lingue → {il, a} */
function pianoChiesto(riga){
  var m=/chiesto il (\d{1,2}\/\d{1,2}) ([^,;|·]+?), da confermare/i.exec(riga); if(m) return {il:m[1], a:m[2]};
  m=/asked ([^,;|·]+?) on (\d{1,2}\/\d{1,2}), to be confirmed/i.exec(riga); return m ? {il:m[2], a:m[1]} : null;
}
/* nei fogli che girano «chiesto il… a…» è una nota di chi organizza (regola del 16/12): resta solo «da confermare» */
function pianoSenzaChiesto(riga){ return String(riga).replace(PIANO_RE_CHIESTO[0], "da confermare").replace(PIANO_RE_CHIESTO[1], "to be confirmed"); }
function schConvocazioni(sc, senzaLeggio){
  var t=schTabella(sc.convocazioni), co=schColonna(t.testa,["ora","orario"],0), cc=schColonna(t.testa,["cosa"],1), ch=schColonna(t.testa,["chi"],2), cd=schColonna(t.testa,["dove"],3);
  var righe=[];
  t.righe.forEach(function(r){
    r=r.map(pianoSenzaChiesto);
    var o={ora:schPulisci(schCella(r,co)), cosa:schPulisci(schCella(r,cc)), chi:schPulisci(schCella(r,ch)), dove:schPulisci(schCella(r,cd))};
    if(!o.ora && !o.cosa) return;
    o.leggio=/leggio/i.test(o.cosa+" "+o.chi);
    righe.push(o);
  });
  /* M-122: la convocazione a leggio c'è sempre; se la scheda non la dice, il foglio lo dice */
  if(!senzaLeggio && righe.length && !righe.some(function(r){ return r.leggio; })) righe.push({ora:"da chiarire", cosa:"Convocazione a leggio", chi:"", dove:"", leggio:true});
  return righe;
}
function schRigheTesto(testo, conTel){
  var tolte=0, out=[];
  String(testo==null?"":testo).split("\n").forEach(function(r){
    var m=schTogliMaschere(pianoSenzaChiesto(r)); tolte+=m.tolte;
    var p=schPulisci(m.testo.replace(/^\s*[-*•]\s+/,"")); if(p) out.push(p);
  });
  return {righe:out, tolte:tolte};
}
/* Il riquadro dice chi porta il cibo all'ORCHESTRA (Simone, 22/12/2026). I pasti dei soli tecnici escono a parte, sotto, mai persi; se c'è solo il loro,
   quello dell'orchestra è «da chiarire» (come il punto P1 dell'MCP). Nel dubbio una riga resta nel riquadro. Regola dei tecnici: src/scheda-fogli.js. */
function schCibo(sc){
  var tec=[], resto=[], sotto="";
  /* questi fogli si inoltrano: chi paga resta nella scheda e nel foglio «Per me» */
  schRigheTesto(String(sc.pasti==null?"":sc.pasti).split("\n").map(function(r){ return fogliSenzaPaga(r, true); }).join("\n")).righe.forEach(function(x){
    x=fogliSenzaPaga(x, true);   /* e di nuovo dopo la pulizia: la fonte in coda nascondeva la fine del pezzo */
    var m=/^([^:\d]{2,60}):\s*(.*)$/.exec(x);
    var suo=fogliRitrovoTecnici(x)==="altro" || (!!m && fogliSoloTecnici(m[1], m[2])==="altro");
    /* «Pranzo tecnici» o «Cena» e sotto «ore 13:00»: l'ora è di quella riga */
    var segue=!suo && !!sotto && !m && !FOGLI_ARTISTI.test(pianoPiega(x)) && !schPastoDetto(x) && !schPastoRiservato(x);
    if(segue && sotto==="orchestra") resto.push({x:x, orch:true});
    else if(suo || segue) tec.push(x);
    else resto.push({x:x, orch:/^(orchestra|band|musicist|cibo|cena|pranzo|pasti)/i.test(x) || FOGLI_ARTISTI.test(pianoPiega(x.split(":")[0]))});
    if(!segue) sotto=/\d/.test(x) ? "" : suo ? "tecnici" : resto[resto.length-1].orch ? "orchestra" : "";
  });
  var testo=function(r){ return r.x; }, c=resto.some(function(r){ return r.orch; }), riservate=0;
  /* una riga riservata non si scrive, si conta. Resta se è lei a dire il pasto («Buffet alle 19, Ada è celiaca»): toglierla nasconderebbe quello */
  resto=resto.filter(function(r){ if(r.orch || !schPastoRiservato(r.x) || (!c && /^(buffet|catering|panin|pizz|colazion|rinfresc)/i.test(r.x))) return true; riservate++; return false; });
  tec=tec.filter(function(x){ if(!schPastoRiservato(x) || /\d[:.]\d\d|\balle \d/.test(x)) return true; riservate++; return false; });
  var scelte=(c ? resto.filter(function(r){ return r.orch; }) : resto).map(testo);
  var altro=c ? resto.filter(function(r){ return !r.orch; }).map(testo) : [];
  if(!scelte.length || (tec.length && !scelte.some(function(x){ return schPastoDetto(x) || FOGLI_ARTISTI.test(pianoPiega(x)); }))) scelte=["da chiarire"].concat(scelte);
  return {orchestra:scelte, tecnici:tec, altro:altro, riservate:riservate};
}
/* salute, diete e note private. Non fogliRiservato: è per i fogli che vanno ad altri, e «due bottigliette a testa» gli sembra un prezzo */
function schPastoRiservato(x){ return fogliSalute(fogliNorm(x)) || fogliPrivata(fogliNorm(x)) || (/\b(senza|in bianco|speciale)\b/i.test(x) && /\bper\s+[A-ZÀ-Ý][a-zà-ÿ]/.test(x)); }
function schPastoDetto(x){ return /\b(cibo|cen[ae]|pranz|past[oi]\b|colazion|catering|buffet|panin|pizz|mangi|ristor|buon[oi]\b|lunch|dinner|meal|food)/.test(pianoPiega(x)); }
function schLogistica(sc){
  var r=schRigheTesto(sc.logistica), out=[];
  r.righe.forEach(function(x){
    var m=/^([^:\d]{2,48}):\s+(.+)$/.exec(x);
    out.push(m?{label:m[1].trim(), testo:m[2].trim()}:{label:"", testo:x});
  });
  return {voci:out, tolte:r.tolte};
}
function schContatti(sc){
  return schLogistica(sc).voci.filter(function(v){ return /^(referente|contatt|luogo|teatro|comune|produzione|service|organizzazione|ufficio)/i.test(v.label); });
}

/* ---------- disegno ---------- */
function schFont(doc, pt, bold, italic){
  doc.setFont("helvetica", bold ? (italic?"bolditalic":"bold") : (italic?"italic":"normal"));
  doc.setFontSize(pt); doc.setTextColor("#000000");
}
var SCH_MM_PT=0.3528;
/* testo a capo in w mm; torna la y sotto l'ultima riga. dis===false: solo si misura */
function schBlocco(doc, testo, x, y, w, pt, bold, dis, opz){
  opz=opz||{};
  var lh=pt*SCH_MM_PT*(opz.lh||1.22);
  schFont(doc, pt, bold, opz.italic);
  var righe=doc.splitTextToSize(String(testo==null?"":testo), w), i;
  if(dis!==false){ if(opz.grigio) doc.setTextColor("#555555"); for(i=0;i<righe.length;i++) doc.text(righe[i], x, y+pt*SCH_MM_PT*0.82+i*lh); }
  return y+righe.length*lh;
}
/* tabella con bordi. cfg = {x, y, col:[mm], testa:[..]|null, righe:[{c:[..], b, hl, fill, span, i}], al:["left"|"center"|"right"], pt, yMax, nuovaPagina:fn()→y, dis}
   torna {y, pagine}; con dis===false misura soltanto (nessuna nuova pagina) */
function schTab(doc, cfg){
  var pt=cfg.pt, lh=pt*SCH_MM_PT*1.22, pad=Math.max(0.8, pt*0.105), px=1.6, y=cfg.y, pagine=1, dis=cfg.dis!==false;
  var tot=cfg.col.reduce(function(a,b){ return a+b; },0);
  var righe=(cfg.testa?[{c:cfg.testa, b:true, fill:"#e5e7eb", testa:true}]:[]).concat(cfg.righe);
  righe.forEach(function(r){
    var cols=r.span ? [tot] : cfg.col;
    schFont(doc, pt, r.b||r.hl, r.i);
    var linee=cols.map(function(w,k){ return doc.splitTextToSize(String(r.c[k]==null?"":r.c[k]), w-2*px); });
    var n=Math.max.apply(null, linee.map(function(l){ return Math.max(1,l.length); }));
    var h=n*lh+2*pad;
    if(dis && y+h>cfg.yMax && cfg.nuovaPagina){
      y=cfg.nuovaPagina(); pagine++;
      if(cfg.testa && !r.testa){   /* la riga passa di pagina intera, con l'intestazione delle colonne */
        var ht=lh+2*pad; schFont(doc, pt, true); doc.setDrawColor("#000000"); doc.setLineWidth(0.25); doc.setFillColor("#e5e7eb");
        var xx=cfg.x; cfg.col.forEach(function(w,k){ doc.setFillColor("#e5e7eb"); doc.rect(xx,y,w,ht,"FD"); doc.text(String(cfg.testa[k]||""), xx+px, y+pad+pt*SCH_MM_PT*0.82); xx+=w; });
        y+=ht; schFont(doc, pt, r.b||r.hl, r.i);
      }
    }
    if(dis){
      var x=cfg.x;
      doc.setDrawColor("#000000"); doc.setLineWidth(r.hl?0.5:0.25);
      cols.forEach(function(w,k){
        if(r.fill){ doc.setFillColor(r.fill); doc.rect(x,y,w,h,"FD"); } else doc.rect(x,y,w,h,"S");
        var al=(cfg.al&&cfg.al[k])||"left", tx=al==="center"?x+w/2:(al==="right"?x+w-px:x+px);
        schFont(doc, pt, r.b||r.hl, r.i);
        linee[k].forEach(function(t,j){ doc.text(t, tx, y+pad+pt*SCH_MM_PT*0.82+j*lh, al==="left"?undefined:{align:al}); });
        x+=w;
      });
    }
    y+=h;
  });
  return {y:y, pagine:pagine};
}
/* il corpo più grande (fino a ptMax) con cui la tabella sta in hMax mm; se nemmeno a ptMin ci sta, ptMin e `sta:false` */
function schAdatta(doc, mk, hMax, ptMax, ptMin){
  var pt;
  for(pt=ptMax; pt>=ptMin-0.001; pt-=0.5){
    var c=mk(pt); c.dis=false; var r=schTab(doc, c);
    if(r.y-c.y<=hMax) return {pt:pt, sta:true};
  }
  return {pt:ptMin, sta:false};
}
function schPiede(doc, oraTesto, primo){
  var n=doc.getNumberOfPages(), i;
  for(i=primo||1;i<=n;i++){
    doc.setPage(i);
    var ps=doc.internal.pageSize, ph=ps.getHeight(), cx=ps.getWidth()>300 ? 105 : ps.getWidth()/2;
    doc.setFont("helvetica","normal"); doc.setFontSize(8); doc.setTextColor(107,114,128);
    doc.text(oraTesto+" · "+(primo?i-primo+1:i)+" di "+(primo?n-primo+1:n), cx, ph-16.2, {align:"center"});
  }
  doc.setPage(n);
}
/* Cartellina A3 in un PDF solo: «1 di 2» piccolo nel margine basso del fronte (il disegno non si tocca), «2 di 2» sul retro con il resto del piede.
   Regola: «N di M» su ogni pagina. */
function schPiedeRetro(doc, oraTesto, i, tot){
  var ps=doc.internal.pageSize, cx=ps.getWidth()>300 ? 105 : ps.getWidth()/2;   /* centro della metà sinistra, come schPiede: 210 cadrebbe sulla piega */
  doc.setFont("helvetica","normal"); doc.setFontSize(8); doc.setTextColor(107,114,128);
  doc.text(oraTesto+" · "+i+" di "+tot, cx, ps.getHeight()-16.2, {align:"center"});
}
function schNumeroFronte(doc, totale){
  doc.setPage(1);
  var ps=doc.internal.pageSize;
  doc.setFont("helvetica","normal"); doc.setFontSize(8); doc.setTextColor(107,114,128);
  doc.text("1 di "+totale, ps.getWidth()/2, ps.getHeight()-16.2, {align:"center"});
  doc.setPage(doc.getNumberOfPages());
}
function schIntestazione(doc, etichetta, info, oraAgg, x0, w){
  var y=18;
  schFont(doc, 9, true); doc.text(etichetta.toUpperCase(), x0, y+3);
  if(oraAgg){ schFont(doc, 8.5, false); doc.text("aggiornato al "+oraAgg, x0+w, y+3, {align:"right"}); }
  y=schBlocco(doc, info.titolo||"Evento", x0, y+6, w, 17, true);
  var sotto=[[info.data, info.giorno].filter(Boolean).join(" "), info.luogoBreve||info.luogo].filter(Boolean).join(" · ");
  if(sotto) y=schBlocco(doc, sotto, x0, y+1, w, 10.5, false);
  doc.setDrawColor("#000000"); doc.setLineWidth(0.5); doc.line(x0, y+2.5, x0+w, y+2.5);
  return y+6;
}

var SCH_X=16, SCH_W=178, SCH_YMAX=270;

function schRigheScaletta(s){
  return s.righe.map(function(r){
    return r.tipo==="riga" ? {c:[r.testo], span:true, fill:"#eeeeee", i:true} : {c:[r.n, r.titolo, r.chi], b:r.tipo==="bis"};
  });
}
function schScalettaFonico(doc, sc, ctx, info){
  var s=schScaletta(sc);
  if(!s.brani && !s.bis) throw new Error("scheda_vuota: scaletta");
  var y=schIntestazione(doc, "Scaletta per il fonico", info, "", SCH_X, SCH_W);
  var col=[14,112,52], righe=schRigheScaletta(s);
  var mk=function(pt){ return {x:SCH_X, y:y, col:col, testa:["N°","Titolo","Chi canta"], righe:righe, al:["center","left","left"], pt:pt, yMax:SCH_YMAX}; };
  var a=schAdatta(doc, mk, SCH_YMAX-y, 12, 6.5), avvisi=[];
  var c=mk(a.pt); c.nuovaPagina=function(){ doc.addPage("a4","portrait"); return 20; };
  schTab(doc, c);
  if(!a.sta) avvisi.push("scaletta su più pagine: troppe righe per una facciata");
  return {avvisi:avvisi, brani:s.brani};
}
/* quante righe di «Altro sui pasti» stanno prima di yMax: è lui ad accorciarsi, mai orari e contatti. misura(n) → y */
function schAltroQuante(cibo, misura, yMax){ for(var n=cibo.altro.length; n>0; n--) if(misura(n)<=yMax) return n; return 0; }
function schAltroRighe(cibo, n){
  var tot=cibo.altro.length, out=cibo.altro.slice(0, n), fuori=tot-out.length;
  if(fuori) out.push(n ? (fuori===1 ? "… un'altra nella scheda" : "… altre "+fuori+" nella scheda") : (tot===1 ? "1 riga" : tot+" righe")+": nella scheda");
  if(cibo.riservate) out.push((cibo.riservate===1 ? "1 riga riservata" : cibo.riservate+" righe riservate")+": nella scheda");
  return out;
}
function schCiboRiquadro(doc, x, y, w, cibo, pt, dis, nAltro){
  var h0=y, yy=y;
  if(cibo.orchestra.length){
    yy=y+2.2; yy=schBlocco(doc, "CIBO DELL'ORCHESTRA", x+3, yy, w-6, pt*0.75, true, dis);
    cibo.orchestra.forEach(function(r){ yy=schBlocco(doc, r, x+3, yy+0.6, w-6, pt, true, dis); });
    yy+=2.2;
    if(dis!==false){ doc.setDrawColor("#000000"); doc.setLineWidth(0.6); doc.rect(x, h0, w, yy-h0, "S"); }
  }
  /* fuori dal riquadro e in chiaro: non si scambiano con quelli dell'orchestra */
  [["PASTI DEI TECNICI", cibo.tecnici], ["ALTRO SUI PASTI", schAltroRighe(cibo, nAltro==null ? cibo.altro.length : nAltro)]].forEach(function(b){
    if(!b[1].length) return;
    yy=schBlocco(doc, b[0], x+3, yy+2.6, w-6, Math.max(SCH_PT_MIN, pt*0.68), true, dis);
    b[1].forEach(function(r){ yy=schBlocco(doc, r, x+3, yy+0.5, w-6, Math.max(SCH_PT_MIN, pt*0.85), false, dis); });
  });
  return yy;
}
function schConvocazioniA4(doc, sc, ctx, info){
  var r=schConvocazioni(sc);
  if(!r.length) throw new Error("scheda_vuota: convocazioni");
  var y=schIntestazione(doc, "Convocazioni e orari", info, ctx.ora.testo, SCH_X, SCH_W);
  var righe=r.map(function(x){ return {c:[x.ora, x.cosa, x.chi, x.dove], hl:x.leggio}; });
  var t=schTab(doc, {x:SCH_X, y:y, col:[28,72,44,34], testa:["Ora","Cosa","Chi","Dove"], righe:righe, pt:10, yMax:SCH_YMAX-30, nuovaPagina:function(){ doc.addPage("a4","portrait"); return 20; }});
  var cibo=schCibo(sc), yy=t.y+7, misura=function(n){ return schCiboRiquadro(doc, SCH_X, yy, SCH_W, cibo, 11, false, n); };
  if(misura(0)>SCH_YMAX){ doc.addPage("a4","portrait"); yy=20; }
  schCiboRiquadro(doc, SCH_X, yy, SCH_W, cibo, 11, true, schAltroQuante(cibo, misura, SCH_YMAX));
  return {avvisi:[]};
}
function schLogisticaA4(doc, sc, ctx, info){
  var l=schLogistica(sc);
  if(!l.voci.length) throw new Error("scheda_vuota: logistica");
  var y=schIntestazione(doc, "Logistica", info, "", SCH_X, SCH_W);
  l.voci.forEach(function(v){
    var wl=v.label?44:0, pt=10.5, hl=v.label?schBlocco(doc, v.label, SCH_X, y, wl-3, pt, true, false):y, ht=schBlocco(doc, v.testo, SCH_X+wl, y, SCH_W-wl, pt, false, false);
    var h=Math.max(hl,ht)-y;
    if(y+h>SCH_YMAX){ doc.addPage("a4","portrait"); y=20; }
    if(v.label) schBlocco(doc, v.label, SCH_X, y, wl-3, pt, true);
    schBlocco(doc, v.testo, SCH_X+wl, y, SCH_W-wl, pt, false);
    y+=h+2.2;
    doc.setDrawColor("#cccccc"); doc.setLineWidth(0.2); doc.line(SCH_X, y-1.1, SCH_X+SCH_W, y-1.1);
  });
  return {avvisi:[]};
}

/* retro dell'A3: metà sinistra = intestazione, Convocazioni e orari, Cibo, contatti in piccolo; metà destra = scaletta per il fonico (cartellina A3 v2, M-123).
   Il corpo si riduce fino a SCH_PT_MIN (7 pt); se non basta il resto va su pagine A3 in più (mai testo fuori dal foglio, 25/12/2026). */
var SCH_PT_MIN=7;
/* gli orari come li scrive il retro dell'A3: ora e cosa, con «chi» accodato se serve (il «dove» non c'è) */
function schOrariRetro(conv){
  return conv.map(function(x){
    var cosa=x.cosa; if(x.chi && cosa.toLowerCase().indexOf(x.chi.toLowerCase())<0 && !/^(tutti|band|orchestra)$/i.test(x.chi)) cosa+=" — "+x.chi;
    return {c:[x.ora, cosa], hl:x.leggio};
  });
}
function schCartellinaRetro(doc, sc, ctx, info){
  var conv=schConvocazioni(sc, ctx.senzaLeggio), scal=schScaletta(sc), avvisi=[];
  if(!conv.length && !scal.brani && !scal.bis) throw new Error("scheda_vuota: convocazioni e scaletta");
  doc.addPage("a3","landscape");
  var primo=doc.getNumberOfPages();
  var X0=20, W=175, XR=228, WR=176, YMAX=272;
  /* pagina i-esima del retro (1 = la prima): si crea se non c'è, e ci si posiziona */
  function pagRetro(i){ while(doc.getNumberOfPages()<primo+i-1) doc.addPage("a3","landscape"); doc.setPage(primo+i-1); }
  var cibo=schCibo(sc), cont=schContatti(sc);
  if(ctx.senzaCiboDaChiarire) cibo.orchestra=cibo.orchestra.filter(function(x){ return x!=="da chiarire"; });
  var righeOrari=schOrariRetro(conv);
  var sx=1, fatto=false, s, pagSx=1, nAltro=0;   /* la scala si sceglie con «Altro sui pasti» su una riga: si allunga dopo, solo nello spazio che resta */
  function corpo(base, k){ return Math.max(SCH_PT_MIN, base*k); }
  /* sinistra: dis===false misura (tutto su una facciata); pag===true disegna andando a pagina nuova quando serve */
  function sinistra(k, dis, pag){
    var y=22, kc=corpo(12,k), kcb=corpo(13,k), kct=corpo(8.5,k);
    function nuova(){ pagSx++; pagRetro(pagSx); return schBlocco(doc, "Convocazioni, cibo e contatti (segue)", X0, 22, W, corpo(9,k), true)+3; }
    y=schBlocco(doc, "CONCERTO", X0, y, W, 11*k, true, dis);
    y=schBlocco(doc, (info.data||"").replace(/\//g,"."), X0, y+2, W, 42*k, true, dis, {lh:1.05});
    if(info.giorno) y=schBlocco(doc, info.giorno, X0, y+1, W, 19*k, false, dis);
    y=schBlocco(doc, info.titolo||"Evento", X0, y+7*k, W, 30*k, true, dis, {lh:1.1});
    var sotto=info.luogoBreve||info.luogo; if(sotto) y=schBlocco(doc, sotto, X0, y+2, W, 14*k, false, dis);
    if(dis!==false){ doc.setDrawColor("#000000"); doc.setLineWidth(0.6); doc.line(X0, y+4, X0+W, y+4); }
    y+=9;
    if(righeOrari.length){
      y=schBlocco(doc, "CONVOCAZIONI E ORARI", X0, y, W, corpo(10,k), true, dis);
      if(dis!==false){ schFont(doc, corpo(9,k), false); doc.text("aggiornato al "+ctx.ora.testo, X0+W, y-3.4*k, {align:"right"}); }
      var t=schTab(doc, {x:X0, y:y+1.5, col:[30*k+4, W-30*k-4], righe:righeOrari, pt:kc, yMax:YMAX, dis:dis, nuovaPagina:(pag && dis!==false)?nuova:null});
      y=t.y+5;
    }
    if(!ctx.senzaCibo){   /* tolto a mano dalla finestra «Esporta» */
      if(pag && dis!==false && schCiboRiquadro(doc, X0, y, W, cibo, kcb, false, nAltro)>YMAX) y=nuova();
      y=schCiboRiquadro(doc, X0, y, W, cibo, kcb, dis, nAltro)+5;
    }
    if(cont.length){
      if(pag && dis!==false && y+12>YMAX) y=nuova();
      y=schBlocco(doc, "CONTATTI", X0, y, W, corpo(8,k), true, dis);
      cont.forEach(function(v){
        var tx=(v.label?v.label+": ":"")+v.testo;
        if(pag && dis!==false && schBlocco(doc, tx, X0, y+0.8, W, kct, false, false)>YMAX) y=nuova();
        y=schBlocco(doc, tx, X0, y+0.8, W, kct, false, dis);
      });
    }
    return y;
  }
  for(sx=1; sx>=0.55; sx-=0.05){ if(sinistra(sx, false, false)<=YMAX){ fatto=true; break; } }
  if(!fatto) sx=0.55;
  s=Math.max(0.55, sx);
  if(fatto) nAltro=schAltroQuante(cibo, function(n){ nAltro=n; return sinistra(s, false, false); }, YMAX);
  pagRetro(1); sinistra(s, true, !fatto);
  /* destra: la scaletta per il fonico, sempre a partire dalla prima pagina del retro */
  pagRetro(1);
  var y=18, pagDx=1; y=schBlocco(doc, "Scaletta per il fonico", XR, y, WR, 13, true); y=schBlocco(doc, [info.titolo, info.data].filter(Boolean).join(" · "), XR, y+0.5, WR, 9, false)+3;
  if(scal.brani||scal.bis){
    var col=[12,100,64], righe=schRigheScaletta(scal);
    var mk=function(pt){ return {x:XR, y:y, col:col, testa:["N°","Titolo","Chi canta"], righe:righe, al:["center","left","left"], pt:pt, yMax:YMAX}; };
    var a=schAdatta(doc, mk, YMAX-y, 11, SCH_PT_MIN);
    var cfg=mk(a.pt);
    if(!a.sta) cfg.nuovaPagina=function(){ pagDx++; pagRetro(pagDx); var yy=schBlocco(doc, "Scaletta per il fonico (segue)", XR, 18, WR, 11, true); return yy+3; };
    schTab(doc, cfg);
  } else if(!ctx.senzaScalettaDaChiarire) schBlocco(doc, "da chiarire", XR, y, WR, 11, false);
  var ultimo=doc.getNumberOfPages();
  if(ultimo>primo) avvisi.push("cartellina su "+(ultimo)+" pagine A3: convocazioni o scaletta non stanno in una facciata a corpo leggibile");
  /* tacche di piega al centro, su ogni pagina del retro */
  var i; for(i=primo;i<=ultimo;i++){ doc.setPage(i); doc.setDrawColor("#000000"); doc.setLineWidth(0.4); doc.line(210, 6, 210, 14); doc.line(210, 283, 210, 291); }
  doc.setPage(ultimo);
  return {avvisi:avvisi};
}

/* ---------- ingresso unico ----------
   ctx = {J: costruttore jsPDF, ora: Date (di serie adesso), ev: {titolo,luogo,evDate,evTime} dal documento, conTelefoni: bool}
   Torna {doc, nome, avvisi[], info, ora}. cartellina_a3: il doc con il fronte lo passa chi chiama (ctx.doc), qui si aggiunge il retro. */
function schCostruisci(tipo, scheda, ctx){
  if(schDocumentiValidi().indexOf(tipo)<0) throw new Error("documento non supportato: "+tipo);
  var sc=schSezioni(scheda), avvisi=[], tolte=0;
  var o=ctx.ora instanceof Date ? ctx.ora : new Date(); ctx=Object.assign({}, ctx, {ora:schOraRoma(o)});
  if(!ctx.conTelefoni){   /* telefoni: in uscita erano già oscurati dal server; qui si tolgono le maschere («••• 4567») invece di stamparle */
    Object.keys(sc).forEach(function(k){ var m=schTogliMaschere(sc[k]); if(k==="logistica") tolte+=m.tolte; sc[k]=m.testo; });   /* l'avviso conta solo dove i numeri servirebbero */
  }
  var info=schInfo(sc, ctx.ev);
  var doc=ctx.doc || new ctx.J({orientation:"portrait", unit:"mm", format:"a4", compress:true}), r, nPrima=doc.getNumberOfPages();
  if(tipo==="scaletta_fonico") r=schScalettaFonico(doc, sc, ctx, info);
  else if(tipo==="convocazioni_orari") r=schConvocazioniA4(doc, sc, ctx, info);
  else if(tipo==="logistica") r=schLogisticaA4(doc, sc, ctx, info);
  else r=schCartellinaRetro(doc, sc, ctx, info);
  if(tipo==="cartellina_a3"){
    var tot=doc.getNumberOfPages();
    var i; for(i=nPrima+1;i<=tot;i++){ doc.setPage(i); schPiedeRetro(doc, ctx.ora.testo, i, tot); }   /* solo le pagine del retro: quelle del fronte hanno già il loro piè */
    doc.setPage(tot);
    if(!ctx.fronteNumerato) schNumeroFronte(doc, tot);   /* il fronte dell'editor ha già il suo «1 di N» (pdfCredit, totale forzato); qui solo se il fronte arriva senza numero */
  } else schPiede(doc, ctx.ora.testo, 1);
  if(tolte && (tipo==="logistica"||tipo==="cartellina_a3")) avvisi.push("numeri di telefono lasciati fuori ("+tolte+"): chiedili con con_telefoni");
  r.avvisi.forEach(function(a){ avvisi.push(a); });
  try{ doc.setProperties({title:SCH_TITOLI[tipo]+" — "+(info.titolo||"")}); }catch(e){}
  return {doc:doc, nome:schNomeFile(tipo, info, ctx.ora), avvisi:avvisi, info:info, ora:ctx.ora};
}
