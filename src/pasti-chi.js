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
/* «17 gennaio», «17 gen.», «Jan 17», «2027-01-17» → «17/01»: le stesse forme che legge condiviso-leggi (`inCifre`). «2 set» è una parte del concerto */
var PASTO_MESI={gen:1,jan:1,feb:2,mar:3,apr:4,mag:5,may:5,giu:6,jun:6,lug:7,jul:7,ago:8,aug:8,set:9,sep:9,ott:10,oct:10,nov:11,dic:12,dec:12}, PASTO_MESI_EN="january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sept|sep|october|oct|november|nov|december|dec";
function pastoInCifre(t){
  var cifre=function(g, m){ return " "+pianoDue(+g)+"/"+pianoDue(PASTO_MESI[m.slice(0,3).toLowerCase()])+" "; };
  return t.replace(new RegExp("(^|[^\\d:./])(0?[1-9]|[12]\\d|3[01])(?:°|º|st|nd|rd|th)?\\s+(?:of\\s+)?(gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre|"+PASTO_MESI_EN+"|genn?|febb?|magg?|giu|lug|ago|sett?|ott|dic)\\b(?!\\.?\\s*\\d{1,2}/)\\.?(?:\\s+20\\d\\d\\b)?","gi"), function(x, a, g, m){ return /^set$/i.test(m) && +g<4 ? x : a+cifre(g, m); })
    .replace(new RegExp("\\b("+PASTO_MESI_EN.replace("|mar|","|")+")\\.?\\s+(0?[1-9]|[12]\\d|3[01])(?:st|nd|rd|th)?(?!\\d|[:.]\\d)","gi"), function(x, m, g){ return cifre(g, m); })
    .replace(/(^|\D)\d{4}-(\d\d)-(\d\d)(?!\d)/g,"$1 $3/$2 ");
}
/* il giorno di una riga, «gg/mm»: "" non detto, "?" scritto in un modo che condiviso-leggi non sa a chi dare («domenica», due date): là quel pasto resta coperto.
   Il giorno della settimana del concerto non dice niente di nuovo. Una data dopo «confermato» o dentro un indirizzo («via Roma 12/3», «via 4 Novembre») non è il giorno del pasto */
var PASTO_SETTIMANA=["domenica|dom|sunday|sun","lunedi|lun|monday|mon","martedi|mar|tuesday|tues?","mercoledi|mer|wednesday|wed","giovedi|gio|thursday|thu|thurs?","venerdi|ven|friday|fri","sabato|sab|saturday|sat"];
function pastoGiorno(t, iso){
  t=String(t||"").replace(/\s+/g," ").replace(/\b(via|viale|piazza|piazzale|corso|largo)\s+(?:[IVXL]+|\d{1,2})\s+(?:gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre)\b/gi," ").replace(/\b(?:(?:chiest|richiest|confermat|prenotat|sentit|aggiornat|chiamat)[oaie]|entro)\s+(il\s+)?(?:\d{4}-\d\d-\d\d|\d{1,2}\/\d{1,2}(\/\d{2,4})?)/gi," ").replace(/\b(via|viale|piazza|piazzale|corso|largo|vicolo)\s+[^,;|\d]{2,40}?,?\s*\d{1,4}\/[a-z1-9](?![a-z\d])/gi," ").replace(/\b(?:(?:chiest|richiest|confermat|prenotat|sentit|aggiornat|chiamat)[oaie]|entro)\s+il\s+\d{1,2}(?![\d:./])/gi," "); t=pastoInCifre(t);
  var date={}, n=0, re=/(^|\D)(\d{1,2})\/(\d{1,2})(\/\d{2,4})?(?!\d)/g, m, g="";
  while((m=re.exec(t))){ g=pianoDue(+m[2])+"/"+pianoDue(+m[3]); if(!date[g]){ date[g]=1; n++; } }
  var resto=pastoPiega(t.replace(/\d{1,2}\/\d{1,2}(\/\d{2,4})?/g," ")), oggi=iso?PASTO_SETTIMANA[new Date(iso+"T00:00:00Z").getUTCDay()]:"";
  /* «sab 23», «il 17»: un numero che non è il giorno del concerto. «Il 2° piano», «il 30% vegetariani» non sono un giorno: le stesse code di `IL_GIORNO` (condivisi.ts) */
  var num=new RegExp("\\b(?:(?:"+PASTO_SETTIMANA.join("|")+")\\.?,?\\s+(\\d{1,2})(?![\\d./]|:\\d|\\s*(?:persone|pax|coperti|posti)\\b)|il\\s+(0?[1-9]|[12]\\d|3[01])(?=\\s*(?:$|[,;.)|]|:(?!\\d)|(?:ore|alle|h|sera|mattina|pomeriggio)\\b)))","g"), altro=false, crudo=t.replace(/\d{1,2}\/\d{1,2}(\/\d{2,4})?/g," ").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,""); while((m=num.exec(crudo))) if(pianoDue(+(m[1]||m[2]))!==String(iso||"").slice(8,10)) altro=true;
  if(oggi) resto=resto.replace(new RegExp("\\b("+oggi+")\\b","g")," ");
  return n>1 || altro || new RegExp("\\b("+PASTO_SETTIMANA.join("|")+"|gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre|domani|dopodomani|ieri|(mon|tues|wednes|thurs|fri|satur|sun)day|tomorrow)\\b|\\b\\d{1,2} (gen|feb|apr|mag|giu|lug|ago|ott|nov|dic)\\b").test(resto) ? "?" : g;
}
function pastoPiega(t){ return t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g," ").trim(); }
/* la data del concerto, «aaaa-mm-gg» o "": la stessa che legge condiviso-leggi, cioè quella della versione del palco che QUELL'invitato vede. Due versioni possono avere giorni diversi */
function pastiData(sezioni, id, c){
  var info=(sezioni||[]).filter(function(z){ return z.sezione==="info"; })[0], ev=""; try{ if(window.__cloud.currentId()===id){ ev=state.evDate||""; var sua=c && c.vede && c.vede.id; if(sua && sua!==activeVar) VARIANTS.forEach(function(v){ if(v.id===sua) ev=(v.state && v.state.evDate)||""; }); } }catch(x){}
  return pianoData(info?info.testo:"", ev);
}
/* tutti i pasti scritti nella scheda, da Pasti e da Orari: {sez, n, nome, giorno}. Negli Orari è un pasto ciò che comincia con un pasto o si chiama come una voce di Pasti.
   Gemella di `cnd_pasti_scritti` (0169), che fa cadere i segni dei pasti che non ci sono più */
function pastiScritti(sezioni, iso){
  var m=pianoModello(sezioni, {}), out=[], nomi={}, comincia=new RegExp("^"+PIANO_PASTI.source);
  m.pasti.forEach(function(v){
    var k=pastoChiave(v.etichetta); if(!v.etichetta || PASTI_NON[k]) return;
    nomi[k]=1; out.push({sez:"pasti", n:v.n, nome:k, giorno:pastoGiorno(v.etichetta+": "+v.testo, iso)});
  });
  m.giornata.forEach(function(r){
    var k=pastoChiaveRiga(r.cosa, r.chi); if(!k || !(comincia.test(pastoChiave(r.cosa)) || nomi[k])) return;
    var g=pastoGiorno([r.quando, r.cosa, r.chi, r.dove, r.appunto].concat(r.extra||[]).join(" | "), iso);
    out.push({sez:"convocazioni", n:r.n, nome:k, giorno:g && r.giorno && g!==r.giorno ? "?" : g||r.giorno||""});
  });
  return out;
}
/* il pasto del foglio aperto, nel suo giorno: un pasto senza giorno è di quello del concerto. Lo stesso nome in un altro giorno è un altro pasto.
   `segni` = che cosa si manda toccando un nome: senza giorno finché basta, con la data quando serve a distinguere. `vale(x)` = quel segno accende questo pasto. null = la riga non è un pasto */
function pastoDelFoglio(sezioni, e, iso){
  if(!e || e.persa) return null;
  var casa=iso?iso.slice(8,10)+"/"+iso.slice(5,7):"", vero=function(g){ return g||casa; };
  var tutti=pastiScritti(sezioni, iso), mio=tutti.filter(function(p){ return p.sez===e.sez && p.n===e.n; })[0]; if(!mio) return null;
  var omonimi=tutti.filter(function(p){ return p.nome===mio.nome; }), uguali=omonimi.filter(function(p){ return vero(p.giorno)===vero(mio.giorno) || p.giorno==="?"; });
  var g=vero(mio.giorno), datato=omonimi.some(function(p){ return p.sez==="pasti" && p.giorno && p.giorno===casa; }), segno=g!==casa ? g : datato || omonimi.length>uguali.length ? casa||null : null;
  return {nome:mio.nome, segni:mio.giorno==="?" ? [] : [{nome:mio.nome, giorno:segno}], incerto:mio.giorno==="?", vale:function(x){ return x.nome===mio.nome && (x.giorno ? x.giorno===g : g===casa && !datato); },
    doppio:uguali.filter(function(p){ return p.sez==="pasti"; }).length>1 || uguali.filter(function(p){ return p.sez!=="pasti"; }).length>1};
}
/* lo stesso pasto come lo conta la versione di quell'invitato */
function pastoPer(s, e, c){ return pastoDelFoglio(s.sezioni, e, pastiData(s.sezioni, s.id, c)); }
function pastoSegnato(c, p){ return !p.doppio && (c.pasti_segnati||[]).some(p.vale); }
function pastoPosizione(c){ return (c.parti||[]).indexOf("pasti")<0 ? "no" : c.pasti_solo ? "solo" : "tutti"; }
function pastoVede(c, p){ var q=pastoPosizione(c); return q==="tutti" || q==="solo" && pastoSegnato(c, p); }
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
  var p=pastoDelFoglio(s.sezioni, e, pastiData(s.sezioni, s.id)); if(!p) return ""; var suoi=D.lista.map(function(c){ return pastoPer(s, e, c)||p; }); p=suoi.concat(p).filter(function(x){ return x.incerto||x.doppio; })[0]||p; var fermo=p.doppio||p.incerto;
  var nomi=pastoNomi(D.lista, D.rubrica), si=[], no=[], tutti=[], tasti="";
  D.lista.forEach(function(c, i){
    if(pastoPosizione(c)==="tutti"){ tutti.push(nomi[i]); return; }
    var v=pastoVede(c, suoi[i]); (v?si:no).push(nomi[i]);
    tasti+='<button type="button" data-sc="po-vede" data-v="'+schedaEsc(c.id)+'" aria-pressed="'+v+'"'+(salva||D.busy||fermo?" disabled":"")+'>'+schedaEsc(nomi[i])+'</button>';
  });
  var sotto=p.incerto ? uiT("cnd.pastoGiorno") : p.doppio ? uiT("cnd.pastoDoppio") : tasti ? pastoFrase(si, no) : "", allarme=fermo || !si.length;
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
  var C=window.__cloud; if(!pastiChiAttivi() || !s || s.offline || !C || !C.condivisi || !pastoDelFoglio(s.sezioni, e, pastiData(s.sezioni, s.id))) return;
  var D=PASTI_CHI && PASTI_CHI.id===s.id && PASTI_CHI.uid===CND.uid ? PASTI_CHI : (PASTI_CHI={id:s.id, uid:CND.uid, lista:null, rubrica:null, msg:"", busy:null, tocchi:0}), tocchi=D.tocchi; D.msg="";
  C.condivisi.rpc("cnd_chi",{p_progetto:s.id},function(d){
    if(PASTI_CHI!==D || D.busy || D.tocchi!==tocchi) return;   /* chiesta prima di un tocco: direbbe com'era */
    if(d && d.ok===true) D.lista=(d.condivisi||[]).filter(function(c){ return c.stato==="attivo"||c.stato==="invitato"; }).reverse();   /* il primo invitato per primo: i nomi non cambiano posto */
    if(SC===s) pastoChiAggiorna();
  });
  if(!D.rubrica) C.condivisi.rpc("cnd_rubrica",{},function(d){ if(PASTI_CHI!==D) return; D.rubrica=d && d.ok===true ? d.collaboratori||[] : []; if(SC===s) pastoChiAggiorna(); });
}
function pastoCampiNome(c){ return [c.cosa, c.etichetta, c.chi, c.giorno].map(function(x){ return String(x||"").trim(); }).join("|"); }
/* il tocco vale subito, non aspetta «Salva»: cambia chi vede, non il testo della scheda */
function pastoChiTocca(id){
  var s=SC, e=s&&s.ed, D=PASTI_CHI, C=window.__cloud; if(!e || !D || D.busy || s.salvando || D.id!==s.id || !pastiChiAttivi()) return;
  var c=(D.lista||[]).filter(function(x){ return x.id===id; })[0], p=c && pastoPer(s, e, c); if(!p || p.doppio || p.incerto) return;
  if(pastoCampiNome(e.campi)!==pastoCampiNome(e.campi0)){ D.msg=uiT("cnd.pastoSalvaPrima"); pastoChiAggiorna(); return; }   /* il nome è il segno: prima si salva quello nuovo */
  var vede=!pastoVede(c, p); D.busy=id; D.tocchi++; D.msg=""; pastoChiAggiorna();
  C.condivisi.rpc("cnd_pasto_tocca",{p_invito:id, p_pasti:p.segni, p_vede:vede},function(d){
    if(PASTI_CHI!==D) return; D.busy=null;
    if(d && d.ok===true) pastoScrivi(c, d.segnati||[]); else D.msg=d && d.errore==="troppi" ? uiT("cnd.pastoTroppi") : d && d.errore==="pasto_sparito" ? uiT("cnd.pastoSparito") : cndErrore(d&&d.errore);
    if(SC===s) pastoChiAggiorna();
    if(!d || d.ok!==true) return pastoRileggi(D, s);
  });
}
function pastoScrivi(c, segnati){ c.pasti_segnati=segnati; c.pasti_solo=true; if(c.parti.indexOf("pasti")<0) c.parti=cndPartiOrdina(c.parti.concat("pasti")); }
/* dopo un no si riparte da ciò che dice il server: un nome acceso a schermo e spento di là sarebbe peggio */
function pastoRileggi(D, s){
  var tocchi=D.tocchi; window.__cloud.condivisi.rpc("cnd_chi",{p_progetto:D.id},function(d){
    if(PASTI_CHI!==D || D.tocchi!==tocchi || !d || d.ok!==true) return;
    D.lista=(d.condivisi||[]).filter(function(c){ return c.stato==="attivo"||c.stato==="invitato"; }).reverse(); if(SC===s) pastoChiAggiorna();
  });
}
/* ── un pasto che cambia nome: per il server è un altro pasto, e il segno di prima cade. Chi lo vedeva lo vede ancora ── */
function pastoPrimaDiSalvare(s, e){
  var D=PASTI_CHI, p; e.vedevano=null; if(!pastiChiAttivi() || !D || D.id!==s.id || !D.lista || !(p=pastoDelFoglio(s.sezioni, e, pastiData(s.sezioni, s.id))) || p.doppio) return;
  /* il pasto com'è adesso, per ogni invitato. Il nome e il giorno possono cambiare in qualunque campo («17/01 20:00» nell'ora): si guarda dopo, sul pasto salvato */
  e.vedevano={nome:p.nome, per:{}}; D.lista.forEach(function(c){ e.vedevano.per[c.id]=pastoPer(s, e, c); });
}
function pastoDopoSalvato(s, e){
  var v=e && e.vedevano, D=PASTI_CHI; if(!v || !D || D.id!==s.id) return;
  if(D.busy){ setTimeout(function(){ pastoDopoSalvato(s, e); }, 120); return; }   /* un tocco è ancora in volo: chi lo vedeva si sa solo dopo */
  e.vedevano=null; var lista=D.lista.filter(function(c){ return pastoPosizione(c)==="solo" && v.per[c.id] && pastoSegnato(c, v.per[c.id]); }); if(!lista.length) return;
  var nome=e.sez==="pasti" && !e.campi.cosa ? pastoChiave(e.campi.etichetta) : pastoChiaveRiga(e.campi.cosa, e.sez==="pasti" ? "" : e.campi.chi), iso=pastiData(s.sezioni, s.id);
  var uguali=pastiScritti(s.sezioni, iso).filter(function(p){ return p.nome===nome && p.sez===e.sez; }), p=null, dove=null;
  /* la riga salvata: la stessa di prima se c'è ancora, se no l'unica con quel nome */
  if(nome) p=pastoDelFoglio(s.sezioni, dove={sez:e.sez, n:uguali.length===1 ? uguali[0].n : e.n}, iso);
  if(!nome) return;
  if(!p || p.nome!==nome || p.doppio || p.incerto){ schedaAvviso(uiT("cnd.pastoRiscegli")); return; }
  lista=lista.filter(function(c){ return nome!==v.nome || !pastoSegnato(c, pastoPer(s, dove, c)||p); });   /* stesso nome, stesso giorno: il segno di prima vale ancora */
  var male=false, resta=lista.length; D.tocchi++;
  lista.forEach(function(c){ window.__cloud.condivisi.rpc("cnd_pasto_tocca",{p_invito:c.id, p_pasti:(pastoPer(s, dove, c)||p).segni, p_vede:true},function(d){
    if(d && d.ok===true) pastoScrivi(c, d.segnati||[]); else male=true; if(--resta===0 && male) schedaAvviso(uiT("cnd.pastoRiscegli"));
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
  return '<div class="cnd-tre"><b id="cndTre-'+dove+'">'+esc(cndParteNome("pasti"))+'</b><div role="radiogroup" aria-labelledby="cndTre-'+dove+'">'+v.map(function(x){ return '<button type="button" role="radio" data-cnd="pasti" data-dove="'+dove+'" data-v="'+x[0]+'" aria-checked="'+(x[0]===modo)+'">'+esc(x[1])+'</button>'; }).join("")+'</div>'+
    sotto.map(function(t){ return '<p class="cnd-no">'+esc(t)+'</p>'; }).join("")+'</div>';
}
function cndPastiScegli(dove, modo){
  var P=CND.P, c=dove==="riga" ? cndRigaDi(P&&P.aperta) : null; if(!P || dove==="riga" && !c) return;
  var a=(c ? (P.modifica||c.parti||[]) : P.parti).filter(function(p){ return p!=="pasti"; }); if(modo!=="no") a.push("pasti"); a=cndPartiOrdina(a);
  if(c){ P.modifica=a; P.modSolo=modo==="solo"; } else { P.parti=a; P.solo=modo==="solo"; }
  cndPanDisegna(); var k=document.querySelector('#cndPan [data-cnd="pasti"][data-dove="'+dove+'"][data-v="'+modo+'"]'); if(k) k.focus();
}
/* chi collabora e non ha nessun pasto: «non li ha ancora scritti» a interruttore acceso potrebbe essere falso. Lo dice la risposta (`pasti_vuoto`), uguale per tutti */
function cndPastiVuoto(d, chi){ return d.pasti_vuoto===true ? '<p class="cnd-vuoto">'+esc(uiT("cnd.pastiVuoto"))+'</p>' : cndVuoto("pasti", chi); }
