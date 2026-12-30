/* ═══ CHI HA QUALE VERSIONE (lotto 7b, 28/12/2026) ═══ Specifica: analisi/2026-12-27_INVII/PROGETTO.md §§ 3-6 (approvata).
   L'utente annota a chi ha mandato lo stage plot; l'app tiene una copia ridotta del palco di quel momento (l'«impronta», elenco CHIUSO di campi: nessuna etichetta,
   quindi nessun nome di musicista) e in «Produzione» dice cosa è cambiato, persona per persona, con il messaggio pronto. L'invio resta sempre all'utente.
   Dati solo sul server (0151, RLS), interruttore `invii` spento di serie: spento, senza account o senza rete non si vede niente.
   I nomi dei destinatari sono dati personali: stanno in memoria, mai in localStorage, né nei contatori d'uso, né nei messaggi d'errore. */
var INVII_SOGLIA_CM=50;      /* sotto mezzo metro uno spostamento è rumore per chi monta (il confronto fra versioni usa 10 cm, per chi disegna) */
var INVII_GIORNI_B=7;        /* gli spostamenti da soli si dicono nell'ultima settimana */
var INVII_RUOLI=["service","teatro","musicisti","direttore","altro"];
var INVII_CANALI=["mail","whatsapp","mano","link"];
var INVII_FORMA_MIC=/^[A-Za-z0-9 .\/+()-]{1,40}$/, INVII_FORMA_ID=/^[A-Za-z0-9_-]{1,40}$/;
/* solo le scene con un codice dato da app o connettore (stessa forma di ID_SCENA in mcp-server.ts e della 0149): in un file modificato a mano può esserci un nome */
var INVII_FORMA_SCENA=/^V[a-z0-9]{1,20}$/;

/* ── l'impronta ── */
function inviiNum(v){ return Math.round((+v||0)*10)/10; }
function inviiElementi(items){
  return (items||[]).filter(function(it){ return it && TYPES[it.type] && !PDF_MUTI[it.type] && INVII_FORMA_ID.test(String(it.type)); }).slice(0,1500).map(function(it){
    var o={t:String(it.type), x:inviiNum(it.x), y:inviiNum(it.y)};
    if(/^i\d{1,12}$/.test(String(it.id))) o.i=String(it.id);   /* solo i codici dati dall'app: in un file modificato a mano può esserci un nome. Senza codice il confronto va per vicinanza */
    ["w","d","h"].forEach(function(k){ if(typeof it[k]==="number" && isFinite(it[k])) o[k]=inviiNum(it[k]); });
    return o;
  });
}
/* «200x100x33.3333» → «200x100x33.3»: il server accetta poche cifre, e sotto il millimetro non cambia niente */
function inviiPedane(ped){
  var m={}; Object.keys(ped||{}).forEach(function(k){ var c=k.replace(/\d+\.\d+/g, function(n){ return String(inviiNum(n)); }).replace(/^(\d+)x(\d+)x([\d.]+)$/, function(t, w, d, h){ return +w<+d ? d+"x"+w+"x"+h : t; }); m[c]=(m[c]||0)+ped[k]; });
  return m;
}
/* `st` = scena (stato). `R` = il riassunto dell'export di `st` se è quella aperta (porta canali, mix e microfoni); senza, si contano solo elementi e pedane. */
function inviiImpronta(st, R){
  var items=(st && st.items)||[], E=riassuntoElementi(items), s=(st && st.stage)||{};
  var o={v:1, pal:[Math.round(+s.w||0), Math.round(+s.d||0)], el:E.el, ped:inviiPedane(E.ped), n:conteggiRiassunto(items), items:inviiElementi(items)};
  if(R){
    if(typeof R.can==="number") o.can=R.can;
    if(typeof R.mix==="number") o.mix=R.mix;
    /* solo i modelli di microfono che l'app conosce: il campo è testo libero, e un nome scritto lì non deve uscire */
    var mic={}; Object.keys(R.mic||{}).forEach(function(k){ if(MIC_DEFAULTS[k] && INVII_FORMA_MIC.test(k)) mic[k]=R.mic[k]; });
    o.mic=mic;
  }
  return o;
}

/* ── cosa è significativo, e per chi (M-109, § 5) ── */
function inviiVociPerRuolo(a, b, ruolo, tecnico){
  if(ruolo==="musicisti" || !a || !b) return [];   /* ai musicisti la pianta non serve (orari e scaletta arrivano col lotto 7d) */
  if(!a.mic || !b.mic){ a=Object.assign({}, a); b=Object.assign({}, b); delete a.mic; delete b.mic; }
  if(ruolo==="teatro"){
    var V=differenzeVoci(a, b, false).filter(function(v){ return v.cat==="palco"||v.cat==="pedane"||v.cat==="sedute"||v.cat==="corrente"; });
    var x=(a.n&&a.n.mus)||0, y=(b.n&&b.n.mus)||0;
    if(x!==y) V.splice(V.length && V[0].cat==="palco" ? 1 : 0, 0, {k:"n:mus", cat:"persone", nome:uiT("cambio.musicisti"), da:x, a:y, testo:uiT("cambio.musicisti")+" "+x+" → "+y});
    return V;
  }
  return differenzeVoci(a, b, tecnico);   /* service, direttore, altro: tutto l'elenco */
}
/* elementi spostati di oltre mezzo metro (B); al teatro interessano solo le pedane, ai musicisti niente */
function inviiSpostati(a, b, ruolo){
  if(ruolo==="musicisti" || !a || !b) return 0;
  return inviiMosse(a, b, ruolo).length;
}
/* gli elementi che a quel ruolo interessano: al teatro solo le pedane */
function inviiElementiPer(imp, ruolo){
  return (imp.items||[]).filter(function(x){ return ruolo!=="teatro" || (TYPES[x.t] && TYPES[x.t].riser); }).map(function(x){ return {id:x.i, type:x.t, x:x.x, y:x.y, w:x.w, d:x.d, h:x.h}; });
}
function inviiMosse(a, b, ruolo){ return confrontaVarianti({items:inviiElementiPer(a, ruolo)}, {items:inviiElementiPer(b, ruolo)}, {soglia:INVII_SOGLIA_CM, nome:function(it){ return String(it.type); }}).spostati; }
/* gli spostamenti come si ricordano dopo «Già detto»: quanti e, in cifre, dove (a passi di mezzo metro). Il solo numero taceva «già spostato, poi spostato altrove» */
function inviiSpostatiValore(a, b, ruolo){
  var n=inviiSpostati(a, b, ruolo); if(!n) return "0";
  var qui={}; inviiElementiPer(b, ruolo).forEach(function(x){ if(x.id) qui[x.id]=Math.round(x.x/INVII_SOGLIA_CM)+","+Math.round(x.y/INVII_SOGLIA_CM); });
  return n+"x"+inviiCifre(inviiSigla("", inviiMosse(a, b, ruolo).map(function(m){ return m.nome+"|"+(m.id && qui[m.id] || Math.round(m.dist/INVII_SOGLIA_CM)); }).sort().join(";")));
}
function inviiValore(v){ return String(v.a); }
function inviiGiorniA(iso, oggi){   /* giorni da oggi alla data dell'evento; null se non c'è */
  var m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso||"")); if(!m) return null;
  return Math.round((Date.UTC(+m[1], +m[2]-1, +m[3]) - Date.UTC(oggi.getFullYear(), oggi.getMonth(), oggi.getDate()))/864e5);
}
/* L'avviso di UNA riga: `vecchia` = impronta mandata, `adesso` = impronta di ciò che vedrebbe oggi. Si tiene fuori ciò che è già stato detto o escluso finché non
   cambia di nuovo. {voci: da dire, escluse: «non serve», spostati, avvisa, cambiata: c'è una differenza qualsiasi} */
function inviiAvviso(riga, vecchia, adesso, opz){
  if(riga.documento==="scaletta") return inviiAvvisoScaletta(riga, vecchia, adesso, (opz && opz.sale) || INVST.pid);
  var foglio=!!(vecchia && vecchia.orari), pv=foglio ? vecchia.palco : vecchia, pa=foglio ? adesso.palco : adesso;
  /* di un foglio conta ciò che c'è scritto sopra, chiunque l'abbia ricevuto; la pianta non c'è, quindi niente «elementi spostati» */
  var chi=foglio && /^foglio_/.test(riga.documento||"") ? riga.documento.slice(7) : riga.ruolo;
  var tutte=inviiVociPerRuolo(pv, pa, chi, !!opz.tecnico), sp=foglio ? 0 : inviiSpostati(pv, pa, riga.ruolo), d=riga.esito_dati||{};
  if(foglio && adesso.orari) tutte=inviiOrariVoci(vecchia.orari, adesso.orari, adesso.tutti).concat(tutte);
  tutte=tutte.concat(inviiTornate(d, tutte, pa, chi, !!opz.tecnico, foglio ? vecchia : null, adesso));
  if(foglio && adesso.h){
    var altro=inviiAltroCambiato(vecchia, adesso);
    if(altro) tutte.push({k:"fg", cat:"foglio", nome:"", altro:true, a:inviiCifre(inviiSigla("", adesso.h2+adesso.hm+(adesso.tutti||[]).map(function(r){ return r.d; }).join(""))), testo:""});
    /* la rete: con «Già detto» si ricorda l'impronta intera. Se poi il foglio cambia e nessuna voce nuova lo racconta, si avvisa lo stesso */
    var intera=inviiCifre(adesso.h), daDire=tutte.some(function(v){ return !detta(v.k, inviiValore(v)); }), sa=Object.keys(d).some(function(k){ return d[k].e==="gia"; });
    /* `sa`: gli ho già detto un cambio, quindi anche tornare al foglio mandato è una novità per lui */
    if(((d["sa:fg"] || (d.fg && d.fg.e==="gia")) && !altro) || (vecchia.h!==adesso.h && !tutte.length) || (!daDire && !detta("fgh", intera) && (vecchia.h!==adesso.h || sa))) tutte.push({k:"fgh", cat:"foglio", nome:"", a:intera, testo:""});
  }
  function detta(k, v){ return [d[k], d["sa:"+k]].some(function(x){ return x && x.v===v; }); }
  var voci=tutte.filter(function(v){ return !detta(v.k, inviiValore(v)); });
  /* «è cambiato anche altro» accanto ad altre voci, «il foglio è cambiato» da solo */
  tutte.forEach(function(v){ if(v.cat==="foglio") v.testo=voci.length>1 ? uiT("invii.ancheAltro") : uiT("invii.foglioCambiato"); });
  var escluse=tutte.filter(function(v){ return d[v.k] && d[v.k].v===inviiValore(v) && d[v.k].e==="non"; }).map(function(v){ return {voce:v, il:d[v.k].il}; });
  /* spostati e detti, poi rimessi com'erano: la persona li sa ancora spostati */
  var spv=foglio ? "0" : inviiSpostatiValore(pv, pa, riga.ruolo), sapeva=d["sa:sp"] || (d.sp && d.sp.e==="gia" ? d.sp : null), torna=!sp && sapeva && sapeva.v!=="0" ? parseInt(sapeva.v, 10) : 0;
  var spost=(sp || torna) && !detta("sp", spv) ? sp||torna : 0;
  function nonDetta(k, v){ return !!d[k] && d[k].e==="non" && d[k].v===v; }
  var g=inviiGiorniA(opz.evDate, opz.oggi||new Date()), vicino=g!==null && g>=0 && g<=INVII_GIORNI_B;
  var cambiata=tutte.length>0 || sp>0 || torna>0;
  /* c'è una differenza che la persona non sa: un «Non serve», o uno spostamento non ancora da dire */
  var nonSa=cambiata && (escluse.length>0 || spost>0 || ((sp || torna) && nonDetta("sp", spv)) || nonDetta("fgh", intera));
  return { nonSa:!!nonSa, spv:spv, intera:foglio && adesso.h ? inviiCifre(adesso.h) : null, voci:voci, escluse:escluse, spostati:spost, tutte:tutte, sp:sp, avvisa:voci.length>0 || (spost>0 && vicino), cambiata:cambiata };
}
/* cosa dice l'elenco di chi non ha avvisi aperti: «lo sa» e «ha la versione di adesso» solo se è vero */
function inviiStatoRiga(av){ return av.avvisa ? "vecchio" : !av.cambiata ? "aggiornato" : av.nonSa ? "" : "loSa"; }
function inviiCifre(sigla){ return String(parseInt(sigla.slice(0,8), 16)); }   /* il server accetta solo cifre */
/* «Già detto» vuol dire che la persona sa il valore nuovo: se poi quella cosa torna com'era sul foglio mandato, la differenza è con ciò che le è stato detto
   («wedge 5 → 7» detto, poi di nuovo 5 = «wedge 7 → 5»). `d` = i valori detti, `tutte` = le voci rispetto al foglio mandato */
function inviiTornate(d, tutte, palco, ruolo, tecnico, foglio, adesso){
  var c={}, prima, out=[], sa={}; tutte.forEach(function(v){ c[v.k]=1; });
  Object.keys(d).forEach(function(k){ var n=k.replace(/^sa:/, ""); if(d[k].e==="gia" && !c[n]) sa[n]=d[k].v; });
  var ks=Object.keys(sa);
  if(palco){
    prima=Object.assign({}, palco, {el:Object.assign({}, palco.el), ped:Object.assign({}, palco.ped), n:Object.assign({}, palco.n)}); if(palco.mic) prima.mic=Object.assign({}, palco.mic);
    ks.forEach(function(k){
      var m=/^(el|ped|n|mic):(.+)$/.exec(k), v=sa[k];
      if(m){ if(prima[m[1]]) prima[m[1]][m[2]]=+v||0; } else if(k==="pal"){ prima.pal=v.split("x").map(Number); } else if(k==="can" || k==="mix") prima[k]=+v||0;
    });
    out=inviiVociPerRuolo(prima, palco, ruolo, tecnico).filter(function(v){ return ks.indexOf(v.k)>=0; });
  }
  if(foglio && adesso.orari){
    var ora=inviiOraChiavi(adesso.tutti||adesso.orari);
    ks.forEach(function(k){
      if(k.indexOf("or:")!==0) return;
      var x=ora[k], v=sa[k], a=x ? inviiOraValore(x.o) : "x"; if(a===v) return;
      var h=/^\d{1,2}\.\d{2}$/.test(v) ? v.replace(".",":") : null, nome=x ? [x.c, x.k].filter(Boolean).join(" ")||"—" : h ? uiT("invii.voceDelle",{o:h}) : uiT("invii.voceSenzaOra");
      out.push({k:k, cat:"orari", nome:nome, prima:h, dopo:x ? x.o : null, parole:!!x && !h && v!=="x", da:v, a:a, testo:nome+(x && h ? " "+h : "")+" → "+(x ? x.o||"—" : uiT("invii.tolto"))});
    });
  }
  return out;
}
/* ciò che «Già detto» / «Non serve» mettono da parte: i valori di adesso */
function inviiMettiDaParte(riga, av, tipo, quando){
  var d=Object.assign({}, riga.esito_dati||{});
  /* «Non serve» dopo un «Già detto» non cancella ciò che la persona sa: il valore detto resta in `sa:<voce>` */
  av.voci.forEach(function(v){
    var s="sa:"+v.k; if(tipo==="gia") delete d[s]; else if(d[v.k] && d[v.k].e==="gia") d[s]=d[v.k];
    d[v.k]={v:inviiValore(v), e:tipo, il:quando};
  });
  if(tipo==="gia" && av.intera && !av.tutte.some(function(v){ return v.k==="fg"; })){ delete d.fg; delete d["sa:fg"]; }   /* tornato com'era e detto: non lo si ripete */
  if(av.intera) d.fgh={v:av.intera, e:tipo, il:quando};
  if(av.spostati){ if(tipo==="gia") delete d["sa:sp"]; else if(d.sp && d.sp.e==="gia") d["sa:sp"]=d.sp; d.sp={v:av.spv, e:tipo, il:quando}; }
  return d;
}
/* l'ultima riga di ogni persona (e documento): l'avviso è per persona, non per documento */
function inviiUltimePerPersona(righe){
  var m={};
  (righe||[]).forEach(function(r){ var k=String(r.a||"").trim().toLowerCase()+"|"+r.documento; if(!m[k] || String(r.mandato_il)>=String(m[k].mandato_il)) m[k]=r; });
  return Object.keys(m).map(function(k){ return m[k]; }).sort(function(a,b){ return String(a.a).localeCompare(String(b.a)); });
}
/* la versione con cui confrontare: l'ultima della STESSA alternativa della scena mandata (una prova in un'altra alternativa non fa scattare niente) */
function inviiScenaCorrente(scena, varianti, stato){
  var i, idx=-1; for(i=0;i<varianti.length;i++) if(varianti[i].id===scena){ idx=i; break; }
  if(idx<0) return null;
  function vista(j){ return {id:varianti[j].id, name:varianti[j].name, state:stato(varianti[j].id)}; }
  var alt=varianteDi(vista(idx), idx), best=null;
  for(i=0;i<varianti.length;i++){
    var v=vista(i); if(!v.state || varianteDi(v,i)!==alt) continue;
    var n=versioneNumeroDi(v,i).n; if(!best || n>=best.n) best={id:v.id, n:n, state:v.state, alt:alt, nome:v.name};
  }
  return best;
}

/* chiavi scritte per intero: il build porta in app.js solo quelle */
function inviiRuoloT(r){ return r==="service" ? uiT("invii.ruolo.service") : r==="teatro" ? uiT("invii.ruolo.teatro") : r==="musicisti" ? uiT("invii.ruolo.musicisti") : r==="direttore" ? uiT("invii.ruolo.direttore") : uiT("invii.ruolo.altro"); }
function inviiCanaleT(c){ return c==="mail" ? uiT("invii.canale.mail") : c==="whatsapp" ? uiT("invii.canale.whatsapp") : c==="mano" ? uiT("invii.canale.mano") : uiT("invii.canale.link"); }
function inviiParolaT(k, uno){
  if(k==="mus") return uno ? uiT("invii.n.mus1") : uiT("invii.n.mus");
  if(k==="sed") return uno ? uiT("invii.n.sed1") : uiT("invii.n.sed");
  if(k==="pol") return uno ? uiT("invii.n.pol1") : uiT("invii.n.pol");
  if(k==="sg") return uno ? uiT("invii.n.sg1") : uiT("invii.n.sg");
  if(k==="leg") return uno ? uiT("invii.n.leg1") : uiT("invii.n.leg");
  if(k==="ld") return uno ? uiT("invii.n.ld1") : uiT("invii.n.ld");
  if(k==="can") return uno ? uiT("invii.n.can1") : uiT("invii.n.can");
  return uno ? uiT("invii.n.mix1") : uiT("invii.n.mix");
}

/* ── il messaggio ── */
function inviiNomeQ(v, q){
  if(v.k.indexOf("el:")===0){ var t=v.k.slice(3); if(t==="hearback" && q===1) return uiT("invii.n.hearback1"); return v.cat==="ascolti" ? v.nome : nomeConta(t, q); }
  if(v.k.indexOf("n:")===0) return inviiParolaT(v.k.slice(2), q===1);
  if(v.k.indexOf("ped:")===0) return (q===1 ? uiT("invii.n.pedana1") : uiT("invii.n.pedana"))+" "+diffPedanaEtichetta(v.k.slice(4));
  if(v.k.indexOf("mic:")===0) return v.k.slice(4);
  return inviiParolaT(v.k, q===1);
}
function inviiMetri(s){ var p=String(s).split("x"); return diffMetri(+p[0])+"×"+diffMetri(+p[1])+" m"; }
function inviiCosa(v){
  if(v.cat==="foglio") return v.testo===uiT("invii.ancheAltro") ? v.testo : uiT("invii.msg.foglioCambiato");
  if(v.cat==="scaletta") return v.testo;
  if(v.cat==="orari") return v.dopo===null ? uiT("invii.msg.oraTolta", {nome:v.nome}) : v.parole ? uiT("invii.msg.oraOra", {nome:v.nome, a:v.dopo||"—"}) : v.prima===null ? uiT("invii.msg.oraNuova", {nome:v.nome, a:v.dopo||"—"}) : uiT("invii.msg.ora", {nome:v.nome, a:v.dopo||"—", da:v.prima||"—"});
  if(v.k==="pal") return uiT("invii.msg.palco", {a:inviiMetri(v.a), da:inviiMetri(v.da)});
  return uiT("invii.msg.invece", {q:v.a, nome:inviiNomeQ(v, v.a), prima:v.da});
}
function inviiData(iso){ var d=new Date(iso); if(isNaN(d)) return ""; var l="it"; try{ if(I18N.lang==="en") l="en"; }catch(_e){} return d.toLocaleDateString(l,{day:"2-digit",month:"2-digit"}); }   /* la forma della lingua dell'app, come la data del concerto */
function inviiDataOra(iso){ var d=new Date(iso); if(isNaN(d)) return ""; var p=function(n){ return String(n).padStart(2,"0"); }; return inviiData(iso)+" "+p(d.getHours())+":"+p(d.getMinutes()); }
function inviiSpostatiTesto(n){ return n===1 ? uiT("invii.spostati1") : uiT("invii.spostati", {n:n}); }
function inviiMessaggio(riga, av, titolo, link){
  var cose=av.voci.map(inviiCosa); if(av.spostati) cose.push(inviiSpostatiTesto(av.spostati));
  var p={nome:inviiSaluto(riga.a), titolo:titolo||uiT("invii.msg.senzaTitolo"), d:inviiData(riga.pdf_del), cose:cose.join(", ")};
  var foglio=riga.documento && riga.documento!=="stageplot", solo=foglio && av.voci.length===1 && av.voci[0].cat==="foglio";   /* niente da elencare: «è cambiato» si dice una volta */
  var t=riga.documento==="scaletta" ? uiT("invii.sc.msg", p) : link ? uiT("invii.msg.link", p) : solo ? uiT("invii.msg.soloFoglio", p) : foglio ? uiT("invii.msg.foglio", p) : uiT("invii.msg.inizio", p);
  return p.nome ? t : t.replace(/^(\S+) ,/, "$1,");
}
/* il nome da salutare: «Andrea Prova» → «Andrea»; di «Service Rossi», «Teatro Verdi», «Gli archi» niente, resta «Ciao,» */
function inviiSaluto(a){
  var n=String(a||"").trim().split(/\s+/)[0];
  return /^(service|teatro|theat(re|er)|venue|comune|studio|audio|luci|sound|band|orchestra|coro|choir|direttore|direttrice|fonic[oai]|tecnic[oi]|produzione|il|lo|la|i|gli|le|the|l['’].*)$/i.test(n) ? "" : n;
}

/* ── gli orari dei fogli (lotto 7d, interruttore `invii_fogli`): «ha l'orario vecchio: band 15:30, ora 16:00» ── */
/* impronta corta di un testo, con il progetto come sale: nella copia di un foglio non restano né nomi né parole scritte */
function inviiSigla(sale, t){
  var s=String(sale)+"\u0001"+String(t), h=5381, f=2166136261, i, c;
  for(i=0;i<s.length;i++){ c=s.charCodeAt(i); h=((h<<5)+h+c)>>>0; f=Math.imul(f^c, 16777619)>>>0; }
  return ("0000000"+h.toString(16)).slice(-8)+("0000000"+f.toString(16)).slice(-8);
}
/* «Ora» e «Giorno» sono campi liberi («dopo Mario Rossi»): in chiaro si salvano solo cifre e segni, il resto come impronta. La stessa regola è nel server */
function inviiSalvabile(sale, t){ return /^[0-9 .:~+\/–-]{0,40}$/.test(t) ? t : "#"+inviiSigla(sale, t.toLowerCase().replace(/\s+/g," ")); }
/* le righe del foglio com'è uscito (già filtrate, senza telefoni). `r` riconosce la voce (giorno, cosa, chi), `s` è l'ora come si può salvare, `d` il «Dove»; `c`, `k`, `o` restano solo in memoria */
function inviiOrari(righe, sale){
  var t=function(x){ return String(x==null?"":x).trim(); };
  return (righe||[]).slice(0,80).map(function(r){
    var g=t(r.giorno), c=t(r.cosa), k=t(r.chi);
    var o=t(r.ora);
    return {g:inviiSalvabile(sale, g), o:o, s:inviiSalvabile(sale, o), c:c, k:k, d:inviiSigla(sale, t(r.dove).toLowerCase()), r:inviiSigla(sale, [g,c,k].join("|").toLowerCase().replace(/\s+/g," "))};
  });
}
/* tutto ciò che è uscito sul foglio (mai data e ora di stampa), più le righe che aspettano in «Da rileggere»: se cambia qualcosa, l'impronta cambia */
function inviiContenutoFoglio(M){
  return JSON.stringify([M.titolo, M.data, M.ora, M.luogo, M.orari, M.logistica, M.chiporta, M.pasti, M.materiali, M.contatto, M.sezioni,
    (M.rileggere||[]).map(function(x){ return [x.key, !!x.dentro]; })]);
}
function inviiContattoDi(n){ return (n.etichetta ? n.etichetta+": " : "")+(n.nome ? n.nome+" " : "")+n.numero; }
/* ciò che né le voci degli orari né il confronto del palco sanno dire: testata, logistica, pasti, contatto, righe in attesa (dell'ora di quelle entrate parlano già gli orari) */
function inviiContenutoResto(M){
  return JSON.stringify([M.titolo, M.data, M.ora, M.luogo, M.logistica, M.chiporta, M.pasti, M.contatto, M.sezioni,
    (M.rileggere||[]).map(function(x){ return !x.dentro ? [x.key, 0] : [x.sez==="convocazioni" ? (x.nota||"") : x.key, 1]; })]);
}
/* dei materiali, ciò che le voci del palco («wedge 5 → 6») non raccontano: corrente, scale, parapetti, sedie scritte nel rider, quote da terra. Si tolgono SOLO le righe
   riconosciute, che sono conteggi già detti; una riga nuova o cambiata di forma resta dentro, quindi nel dubbio si avvisa (28/12/2026) */
function inviiMaterialiResto(materiali, conti){
  var sed=String((conti||{}).sed|0);
  return JSON.stringify((materiali||[]).map(function(z){
    if(z.t==="Persone" || z.t==="Ascolti") return null;
    var righe=z.righe.map(function(r){
      if(r[0]==="Sedie senza braccioli" && String(r[1]).replace(/\./g,"")===sed) return null;   /* solo se è il numero disegnato: «40» scritto nel rider la voce non lo sa */
      if(r[0]==="Sedie con braccioli" && /^([\d.]+ poltron[ae]|nessuna)$/.test(r[1])) return null;
      if(r[0]==="Leggii") return r[1].replace(/^\d+ leggi[io]?/,"").replace(/ · più \d+ legg\S+ grand[ei] del direttore$/,"");   /* resta «, tutti con luce» */
      if(r[0]==="Sgabelli" && !/[(,]/.test(r[1])) return r[1].replace(/\d+/g,"").replace(/[aeio]\b/g,"");   /* il numero lo dice la voce, il tipo no */
      if(z.t==="Pedane e scalette"){   /* coro e quota da terra la voce non li dice: quelle righe restano intere */
        if(/^(Moduli 2×1 m|Pedane ad arco)$/.test(r[0])) return null;
        if(/^\d+ pedan[ae]( ad arco)?$/.test(r[0]) && !/ da terra\)/.test(r[1])) return null;
      }
      return r;
    }).filter(Boolean);
    return righe.length || z.mie ? [z.t, righe, z.mie||[]] : null;
  }).filter(Boolean));
}
/* la copia che si salva: {v:2, orari:[{g,o,r,d}], h, h2, hm, sc, ver, ri, tel, piu, palco} */
function inviiCopiaFoglio(M, sale, palco, scena, versione){
  var scelto=(M.numeri||[]).filter(function(n){ return M.contatto && inviiContattoDi(n)===M.contatto; })[0];
  return {v:2, orari:inviiOrari(M.orari, sale).map(function(r){ return {g:r.g, o:r.s, r:r.r, d:r.d}; }), h:inviiSigla(sale, inviiContenutoFoglio(M)), h2:inviiSigla(sale, inviiContenutoResto(M)), hm:inviiSigla(sale, inviiMaterialiResto(M.materiali, palco && palco.n)), sc:scena, ver:versione||null,
    ri:(M.rileggere||[]).filter(function(x){ return x.dentro; }).slice(0,80).map(function(x){ return inviiSigla(sale, x.key); }),
    tel:scelto ? inviiSigla(sale, scelto.id) : "", piu:(M.orari||[]).length>80, palco:palco};
}
function inviiOraChiavi(righe){   /* la stessa voce si riconosce da giorno, cosa e chi; l'ora è ciò che cambia */
  var visti={}, m={};
  (righe||[]).forEach(function(r){ var n=visti[r.r]=(visti[r.r]||0)+1; m["or:"+r.r+"."+n]=r; });
  return m;
}
/* per «Non serve» / «Già detto»: solo cifre; un orario a parole («sera», «mattina») ha il suo numero */
function inviiOraValore(o){
  var n=String(o||"").replace(/:/g,".").replace(/[–-]/g,"|").replace(/[^0-9.x|]/g,"").slice(0,40);
  return /\d/.test(n) ? n : "x"+parseInt(inviiSigla("", String(o||"").toLowerCase().trim()).slice(0,8), 16);
}
/* `tutti` = ogni riga che la scheda ha ancora (anche quelle da rileggere): serve a non dire «tolta» una riga rimessa a mano; `base` = il foglio di adesso, per le nuove.
   Il testo di una voce viene dalla riga di OGGI: di una riga tolta resta solo l'ora */
function inviiOrariVoci(vecchi, base, tutti){
  var a=inviiOraChiavi(vecchi), c=inviiOraChiavi(tutti||base), b=inviiOraChiavi(base), out=[];
  function salvata(r){ return r.s===undefined ? r.o : r.s; }
  function voce(k, r, da, ora){
    var tolta=ora===null, parole=da!==null && da.charAt(0)==="#";
    var nome=tolta ? (parole ? uiT("invii.voceSenzaOra") : uiT("invii.voceDelle",{o:da||"—"})) : [r.c, r.k].filter(Boolean).join(" ") || "—";
    /* il messaggio pronto si manda fuori: una voce che la finestra «Esporta» non spunterebbe da sé non si ripete per nome */
    if(!tolta && produzioneUnicaAttiva() && (esportaIncerto(nome) || esportaExtra(nome))) nome=uiT("invii.voceRiservata");
    var prima=da===null ? "" : parole ? uiT("invii.oraAParole")+" " : (da||"—")+" ";
    out.push({k:k, cat:"orari", nome:nome, prima:da, dopo:ora, parole:parole, da:da===null?"x":inviiOraValore(da), a:tolta?"x":inviiOraValore(ora),
      testo:tolta ? nome+" → "+uiT("invii.tolto") : nome+" "+prima+"→ "+(ora||"—")});
  }
  Object.keys(a).forEach(function(k){ if(!c[k]) voce(k, a[k], a[k].o, null); else if(salvata(c[k])!==a[k].o) voce(k, c[k], a[k].o, c[k].o); });
  Object.keys(b).forEach(function(k){ if(!a[k]) voce(k, b[k], null, b[k].o); });
  return out;
}
/* è cambiato qualcosa che gli orari non dicono? I materiali contano sempre, anche accanto a un cambio di palco, tranne i conteggi che le voci del palco dicono già (inviiMaterialiResto) */
function inviiAltroCambiato(vecchia, adesso){
  if(vecchia.h2!==adesso.h2 || vecchia.hm!==adesso.hm) return true;
  var c=inviiOraChiavi(adesso.tutti), a=inviiOraChiavi(vecchia.orari);
  return Object.keys(a).some(function(k){ return c[k] && a[k].d!==c[k].d; });
}
/* i dati del disegno di una scena che non è quella aperta: si presta lo stato per il solo calcolo */
function inviiDisegnoDi(st){
  var prima=state, cab=__cabRes, el=__elecRes, mo=__mondRes;
  try{ state=st; __cabRes=null; __elecRes=null; __mondRes=null; return fogliDisegnoDati(new Date()); } finally { state=prima; __cabRes=cab; __elecRes=el; __mondRes=mo; }
}
/* il foglio di quel tipo com'uscirebbe adesso, dalla stessa scena, con lo stesso contatto e le stesse righe rimesse. Null = non si può controllare */
function inviiFoglioAdesso(tipo, vecchia, scena){
  if(typeof SC==="undefined" || !SC || SC.id!==inviiProgetto() || SC.carico || !SC.letta || !scena) return null;
  try{
    var sale=SC.id, mappa=fogliSchedaMappa(SC), ev={titolo:state.titolo, luogo:state.luogo, evDate:state.evDate, evTime:state.evTime};
    var dis=scena.id===activeVar ? fogliDisegnoDati(new Date()) : inviiDisegnoDi(scena.state);
    var tel=fogliNumeri(mappa).filter(function(n){ return inviiSigla(sale, n.id)===vecchia.tel; })[0];
    var fai=function(rimessi){ return foglioModello(tipo, mappa, {ev:ev, disegno:dis, tel:tel ? tel.id : null, rimessi:rimessi}); };
    var rimessi={}, tutti={};
    (fai({}).rileggere||[]).forEach(function(x){ tutti[x.key]=true; if((vecchia.ri||[]).indexOf(inviiSigla(sale, x.key))>=0) rimessi[x.key]=true; });
    var M=fai(rimessi);
    return {orari:inviiOrari(M.orari, sale), tutti:inviiOrari(fai(tutti).orari, sale), h:inviiSigla(sale, inviiContenutoFoglio(M)),
      h2:inviiSigla(sale, inviiContenutoResto(M)), hm:inviiSigla(sale, inviiMaterialiResto(M.materiali, conteggiRiassunto(((scena.id===activeVar ? state : scena.state)||{}).items||[])))};
  }catch(_e){ return null; }
}
/* ── la scaletta nello stesso registro (interruttore `invii_scaletta`) ──
   Il foglio della scaletta è un documento come gli altri: chi l'ha avuto e quando. Della copia restano solo il tipo di riga, il numero e le impronte di titolo,
   di chi canta e (PDF del pannello di sempre) di durata e note: nessun testo. I titoli che si leggono negli avvisi sono quelli di ADESSO, tenuti in memoria.
   Si confronta solo con ciò che ha la persona, mai modifica per modifica. */
function inviiScalettaDaMd(md){
  var n=0;
  return schScaletta({scaletta:md||""}).righe.map(function(r){
    if(r.tipo==="riga") return {k:"riga", n:0, t:r.testo, c:"", x:""};
    n=r.tipo==="brano" && +r.n<1000 ? +r.n : n+1;   /* il bis sul foglio non ha numero: vale quello che segue */
    return {k:r.tipo, n:n, t:r.titolo==="(senza titolo)"?"":r.titolo, c:r.chi, x:""};
  });
}
function inviiScalettaDaLista(arr){
  var n=0;
  var voci=scalettaNorm(arr).filter(function(v){ return !scalettaVuota(v); });
  return scalettaList(arr).rows.map(function(r, i){
    var x=[r.durata, r.note].filter(Boolean).join(" · "), bis=r.tipo==="bis";
    /* un momento si scrive come sul foglio (in ogni lingua): così la copia non deve ricordare da quale PDF è uscita */
    if(r.segno && !bis){ var m=inviiScalettaDaMd(spzMd(spzDaDoc(scalettaNorm([voci[i]]))))[0]; return {k:"riga", n:0, t:m ? m.t : r.testo, c:"", x:x}; }
    n=r.segno ? n+1 : +r.n||n+1;
    /* nel PDF di sempre il bis è una riga «Bis · titolo»; il titolo si pulisce come sul foglio, o le due strade darebbero due scalette diverse */
    var tit=r.segno ? (r.testo.indexOf(" · ")<0 ? "" : r.testo.slice(r.testo.indexOf(" · ")+3)) : r.testo;
    tit=schChi(tit).replace(/\s*\(\s*bis\s*\)/i,"").trim();
    return {k:bis?"bis":"brano", n:n, t:tit==="(senza titolo)"?"":tit, c:"", x:x};
  });
}
/* le righe del foglio per il fonico o del PDF del pannello: quelle del documento (chi le scrive nello spazio dedicato è il foglio) */
function inviiScalettaDelDocumento(){
  if(!scalettaV2(state.scaletta)) return {f:"lista", righe:inviiScalettaDaLista(state.scaletta||[])};
  return {f:"foglio", righe:inviiScalettaDaMd(spzMd(spzDaDoc(scalettaNorm(state.scaletta))))};
}
/* ciò che il tasto «PDF» del pannello stampa in questo momento (con lo spazio dedicato, i suoi momenti) */
function inviiScalettaDelPannello(){
  if(typeof spzAttivo==="function" && spzAttivo()) return {f:"foglio", righe:inviiScalettaDaMd(spzMd(spzVociUsabili()))};
  return inviiScalettaDelDocumento();
}
/* la scaletta com'è ADESSO, per il confronto. Null = non si può controllare (scheda non letta): mai «ha quella di adesso» per sentito dire.
   Con lo spazio dedicato la sezione della scheda è la copia del server (vale anche se il documento è rimasto indietro) */
function inviiScalettaFonte(){
  /* con il pannello dello spazio aperto comanda lui: la sezione della scheda in memoria può essere quella di prima */
  /* SPZ resta in memoria anche a pannello chiuso: comanda solo se è aperto, ha modifiche in corso o ha salvato DOPO l'ultima lettura della scheda */
  if(typeof spzAttivo==="function" && spzAttivo() && (scalettaEdit || SPZ.dirty || SPZ.salvando || (SPZ.ok>0 && !(SC && SC.id===SPZ.id && SC.lettaIl>=SPZ.ok))))
    return SPZ.offline || SPZ.carico || SPZ.daCopia ? null : {f:"foglio", righe:inviiScalettaDaMd(spzMd(spzVociUsabili()))};   /* copia del dispositivo = non è «adesso» */
  if(typeof SC==="undefined" || !SC || SC.id!==inviiProgetto() || SC.carico || !SC.letta || SC.offline) return null;
  try{
    var z=(SC.sezioni||[]).filter(function(x){ return x && x.sezione==="scaletta"; })[0];
    var scheda={f:"foglio", righe:inviiScalettaDaMd(z ? z.testo : "")};
    if(z && z.spazio) return scheda;
    /* senza spazio dedicato pannello e scheda sono due testi a sé, e il registro non salva da dove è uscita: se non coincidono per intero
       (brani, momenti, numeri, chi canta) non si dice niente. `due` = coincidono, ma durate e note le ha solo il pannello */
    var doc=inviiScalettaDelDocumento(), tutto=function(f){ return JSON.stringify(f.righe.map(function(r){ return [r.k, r.n, String(r.t).toLowerCase().replace(/\s+/g," ").trim(), String(r.c).toLowerCase().trim()]; })); };
    if(!scheda.righe.length) return doc;
    if(!doc.righe.length) return scheda;
    if(tutto(doc)!==tutto(scheda)) return null;
    doc.due=true; return doc;
  }catch(_e){ return null; }
}
function inviiScalettaCopia(fonte, sale){
  var h=function(t){ return inviiSigla(sale, String(t).toLowerCase().replace(/\s+/g," ").trim()); };
  /* c e x su ogni riga, anche vuoti: in chiaro non si vede quale ha un cantante o delle note */
  return {v:3, righe:fonte.righe.slice(0,200).map(function(r){ return {k:r.k, n:r.n, h:h(r.t), c:h(r.c||""), x:h(r.x||"")}; })};
}
/* «l'11», «il 7»: i numeri che in italiano si leggono con la vocale davanti */
function inviiIl(n){
  var en=false; try{ en=I18N.lang==="en"; }catch(_e){}
  if(en) return "no. "+n;
  return (n===1 || n===8 || n===11 || (n>=80 && n<90) || (n>=800 && n<900) ? "l'" : "il ")+n;
}
/* Allinea le due scalette. `m[j]` = indice vecchio della riga nuova j (o -1); `mosse[j]` = c'è anche di là, ma fuori posto.
   1) la sottosequenza comune più pesante (ordine conservato; fra doppioni vince chi ha anche voce e note uguali)
   2) le rimaste con lo stesso titolo = spostate  3) le rimaste nello stesso buco = stesso posto, titolo cambiato */
function inviiScalettaAllinea(a, b){
  function gruppo(r){ return r.k==="riga" ? "m" : "b"; }
  function peso(o, n){ return gruppo(o)!==gruppo(n) || o.h!==n.h ? 0 : (n.k==="riga" ? 2 : 8)+((o.c||"")===(n.c||"") && (o.x||"")===(n.x||"") ? 1 : 0); }
  var na=a.length, nb=b.length, D=[], i, j;
  for(i=0;i<=na;i++){ D[i]=[]; for(j=0;j<=nb;j++) D[i][j]=0; }
  for(i=na-1;i>=0;i--) for(j=nb-1;j>=0;j--){ var w=peso(a[i], b[j]); D[i][j]=Math.max(D[i+1][j], D[i][j+1], w ? D[i+1][j+1]+w : 0); }
  var m=[], mosse=[], usate=[]; for(j=0;j<nb;j++) m[j]=-1;
  for(i=0,j=0; i<na && j<nb;){
    var p=peso(a[i], b[j]);
    if(p && D[i][j]===D[i+1][j+1]+p){ m[j]=i; usate[i]=true; i++; j++; }
    else if(D[i][j]===D[i+1][j]) i++; else j++;
  }
  for(j=0;j<nb;j++) if(m[j]<0) for(i=0;i<na;i++) if(!usate[i] && peso(a[i], b[j])){ m[j]=i; mosse[j]=true; usate[i]=true; break; }
  var prima=-1;   /* ultimo indice vecchio rimasto al suo posto */
  for(j=0;j<nb;j++){
    if(m[j]>=0){ if(!mosse[j]) prima=m[j]; continue; }
    for(i=prima+1;i<na;i++){
      if(usate[i]){ if(mosse[m.indexOf(i)]) continue; break; }
      if(gruppo(a[i])===gruppo(b[j])){ m[j]=i; usate[i]=true; prima=i; break; }
    }
  }
  return {m:m, mosse:mosse, usate:usate};
}
/* il numero del brano dopo il quale sta la riga i (0 = in testa) */
function inviiScalettaDopo(righe, i){ for(var k=i-1;k>=0;k--) if(righe[k].k!=="riga") return righe[k].n; return 0; }
/* durata e note ci sono solo nel PDF di sempre: se la carta le aveva e adesso non ce n'è nessuna (passati al foglio, o tolte tutte), non si confrontano.
   Con due fonti uguali vale anche al contrario: la carta può essere il foglio della scheda, che non le stampa */
function inviiScalettaNoteCieche(vecchia, adesso, sale){
  var vuoto=inviiSigla(sale, ""), con=function(righe){ return (righe||[]).some(function(r){ return r.x && r.x!==vuoto; }); };
  var prima=con(vecchia.righe), ora=con(adesso.copia.righe);
  return (prima && !ora) || (!!adesso.due && !prima && ora);
}
/* cosa è cambiato dal foglio che la persona ha in mano (`vecchia`) a adesso: {copia, righe coi titoli} */
function inviiScalettaVoci(vecchia, adesso, sale){
  var a=vecchia.righe||[], b=adesso.copia.righe, T=adesso.righe, note=!inviiScalettaNoteCieche(vecchia, adesso, sale), hash=inviiCifre(inviiSigla("", JSON.stringify(b)));
  function voce(testo){ return {k:"sl", cat:"scaletta", nome:"", a:hash, testo:testo}; }
  if(a.some(function(r){ return r.k!=="riga"; }) && !b.length) return [voce(uiT("invii.sc.vuota"))];
  var A_=inviiScalettaAllinea(a, b), bis=[], out=[];
  var tolte=[]; a.forEach(function(r, i){ if(!A_.usate[i]) tolte.push(i); });
  var fatte=0;
  /* sul foglio il bis non ha numero, c'è scritto BIS: con un solo bis si chiama così */
  function come(righe, r){ return r.k==="bis" && righe.filter(function(x){ return x.k==="bis"; }).length===1 ? uiT("invii.sc.ilBis") : inviiIl(r.n); }
  function toltiFinoA(limite){
    while(fatte<tolte.length && tolte[fatte]<limite){
      var i=tolte[fatte++], r=a[i], d=inviiScalettaDopo(a, i);
      out.push(voce(r.k!=="riga" ? uiT("invii.sc.tolto",{il:come(a, r)}) : d ? uiT("invii.sc.toltoMomento",{il:inviiIl(d)}) : uiT("invii.sc.toltoMomentoInTesta")));
    }
  }
  b.forEach(function(n, j){
    var i=A_.m[j], r=T[j], dopo=inviiScalettaDopo(b, j);
    if(i>=0) toltiFinoA(i);
    if(i<0){ out.push(voce(n.k!=="riga" ? uiT("invii.sc.aggiunto",{il:inviiIl(n.n), t:r.t||"—"}) : dopo ? uiT("invii.sc.aggiuntoMomento",{il:inviiIl(dopo), t:r.t}) : uiT("invii.sc.aggiuntoMomentoInTesta",{t:r.t}))); return; }
    var o=a[i];
    if(n.k==="bis" && o.k==="brano") out.push(voce(uiT("invii.sc.diventaBis",{il:inviiIl(o.n)})));
    else if(n.k==="brano" && o.k==="bis") out.push(voce(uiT("invii.sc.nonPiuBis",{il:inviiIl(n.n)})));
    else if(n.k==="bis" && o.n!==n.n){ bis.push(voce(uiT("invii.sc.bis",{a:inviiIl(n.n), da:inviiIl(o.n)}))); }
    else if(A_.mosse[j] && (n.k==="riga" || o.n!==n.n)) out.push(voce(n.k!=="riga" ? uiT("invii.sc.spostato",{da:inviiIl(o.n), a:inviiIl(n.n)}) : dopo ? uiT("invii.sc.spostatoMomento",{il:inviiIl(dopo), t:r.t}) : uiT("invii.sc.spostatoMomentoInTesta",{t:r.t})));
    if(o.h!==n.h) out.push(voce(n.k!=="riga" ? uiT("invii.sc.titolo",{il:come(a, o), t:r.t||"—"}) : uiT("invii.sc.momento",{t:r.t})));
    else {
      if((o.c||"")!==(n.c||"")) out.push(voce(uiT("invii.sc.voce",{il:come(a, o)})));
      if(note && (o.x||"")!==(n.x||"")) out.push(voce(n.k!=="riga" ? uiT("invii.sc.note",{il:come(a, o)}) : uiT("invii.sc.momento",{t:r.t})));
    }
  });
  toltiFinoA(a.length);
  out=out.concat(bis);
  /* stesse righe, numeri diversi (riscritti a mano nella scheda) */
  if(!out.length && b.some(function(n, j){ return n.k!=="riga" && A_.m[j]>=0 && a[A_.m[j]].n!==n.n; })) out.push(voce(uiT("invii.sc.numeri")));
  else if(!out.length && b.some(function(n, j){ return n.k!=="riga" && A_.mosse[j]; })) out.push(voce(uiT("invii.sc.ordine")));
  return out;
}
/* «Già detto» vale per la scaletta detta: un altro cambio la ridice tutta rispetto al foglio che ha; se torna com'era il foglio, dice che è tornata */
function inviiAvvisoScaletta(riga, vecchia, adesso, sale){
  var voci=[], dd=riga.esito_dati||{}, d=dd.sl, sapeva=inviiScalettaSaputa(riga), tutte=[], nonSa=false, cieco=false;
  if(adesso && vecchia && vecchia.v===3){
    tutte=inviiScalettaVoci(vecchia, adesso, sale);
    var hash=inviiCifre(inviiSigla("", JSON.stringify(adesso.copia.righe)));
    /* note non confrontabili: di questa carta non si può dire né «di adesso» né «lo sa», né che è tornata com'era */
    cieco=inviiScalettaNoteCieche(vecchia, adesso, sale);
    if(!tutte.length && sapeva && sapeva!==hash) tutte=[{k:"sl", cat:"scaletta", nome:"", a:hash, testo:cieco ? uiT("invii.sc.tornataOrdine") : uiT("invii.sc.tornata")}];
    voci=tutte.filter(function(v){ return ![d, dd["sa:sl"]].some(function(x){ return x && x.v===v.a; }); });
    nonSa=!voci.length && tutte.length>0 && sapeva!==hash;
  }
  return {voci:voci, escluse:[], spostati:0, tutte:tutte, sp:0, spv:"0", intera:null, nonSa:nonSa||cieco, avvisa:voci.length>0, cambiata:tutte.length>0||cieco};
}
/* la scaletta che la persona SA, se non è quella del foglio: l'ultima detta, anche quando poi si è toccato «Non serve» */
function inviiScalettaSaputa(riga){
  var dd=riga.esito_dati||{}; return dd["sa:sl"] ? dd["sa:sl"].v : dd.sl && dd.sl.e==="gia" ? dd.sl.v : null;
}
/* in giro ci sono due ordini diversi? Conta chi c'è e in che posto; un titolo ritoccato o una voce cambiata no. «Non serve» = quella persona non interessa */
function inviiScalettaOrdini(avvisi){
  var gruppi=[];
  avvisi.forEach(function(x){
    if(x.riga.documento!=="scaletta" || !x.copia || x.riga.esito==="non_serve") return;
    if(!x.adesso && inviiScalettaSaputa(x.riga)) return;   /* le è stato detto altro, e adesso non si sa quale sia: non si conta col foglio vecchio */
    var sua=x.copia.righe;
    if(x.adesso && inviiScalettaSaputa(x.riga)===inviiCifre(inviiSigla("", JSON.stringify(x.adesso.copia.righe)))) sua=x.adesso.copia.righe;
    function brani(r){ return r.filter(function(v){ return v.k!=="riga"; }); }
    function uguale(p, q){ var A_=inviiScalettaAllinea(p, q); return p.length===q.length && q.every(function(_n, j){ return A_.m[j]>=0 && !A_.mosse[j]; }); }
    var mie=brani(sua), g=gruppi.filter(function(y){ return uguale(y.brani, mie); })[0];
    if(!g) gruppi.push(g={brani:mie, nomi:[], il:x.riga.pdf_del, attuale:!!x.adesso && uguale(mie, brani(x.adesso.copia.righe))});
    g.nomi.push(x.riga.a); if(String(x.riga.pdf_del)<String(g.il)) g.il=x.riga.pdf_del;
  });
  if(gruppi.length<2) return "";
  return (gruppi.length===2 ? function(p){ return uiT("invii.sc.dueOrdini",p); } : function(p){ return uiT("invii.sc.piuOrdini",p); })({n:gruppi.length, elenco:gruppi.map(function(g){ return g.nomi.join(", ")+": "+(g.attuale ? uiT("invii.sc.ordineAdesso") : uiT("invii.sc.ordineDel",{d:inviiData(g.il)})); }).join("; ")});
}

/* ── stato in memoria e chiamate ── */
var INVST={uid:null, attivo:null, fogli:false, scaletta:false, chiedo:null, pid:null, righe:[], impronte:{}, ultime:{}, caricato:false, errore:"", locale:null, conferma:null, testo:null, card:null, righeProprie:false, rimando:false};
/* scene la cui ultima esportazione non ha più (o non ha mai avuto) una copia: la precedente non deve valere al suo posto, nemmeno dopo una ricarica. Solo progetto e scena */
var INVII_PERSE="sp_invii_perse", INVII_PERSE_MEM={};
function inviiPerse(){ try{ var a=JSON.parse(localStorage.getItem(INVII_PERSE)||"[]"); if(Array.isArray(a)) return a; }catch(_e){} return []; }
function inviiEPersa(pid, scena){ var k=pid+"|"+scena; return INVII_PERSE_MEM[k]===true || (INVII_PERSE_MEM[k]!==false && inviiPerse().indexOf(k)>=0); }
function inviiPersa(pid, scena, si){
  var k=pid+"|"+scena, a=inviiPerse().filter(function(x){ return x!==k; }); if(si) a.push(k);
  INVII_PERSE_MEM[k]=!!si; try{ localStorage.setItem(INVII_PERSE, JSON.stringify(a.slice(-60))); }catch(_e){}
}
function inviiCloud(){ return window.__cloud; }
function inviiUtente(){ try{ var C=inviiCloud(), u=C && C.user && C.user(); return u ? u.id : null; }catch(_e){ return null; } }
function inviiProgetto(){ try{ var C=inviiCloud(); return C && C.currentId ? C.currentId() : null; }catch(_e){ return null; } }
function inviiRpc(fn, args, cb){
  var C=inviiCloud(); if(!C || !C.invii){ cb(null,"rete"); return; }
  C.invii.rpc(fn, args, function(d, err){
    if(d && d.errore==="invii_spenti" && INVST.attivo){ INVST.attivo=false; INVST.righeProprie=INVST.righe.length>0; inviiCardChiudi(); inviiRidisegna(); }
    cb(d, err);
  });
}
function inviiAzzera(uid){ INVST={uid:uid, attivo:null, fogli:false, scaletta:false, chiedo:null, pid:null, righe:[], impronte:{}, ultime:{}, caricato:false, errore:"", locale:null, conferma:null, testo:null, card:INVST.card, righeProprie:false, rimando:false}; inviiCardChiudi(); inviiPunto(); }
/* interruttore `invii`: una domanda per account; senza rete si riprova alla prossima occasione, ogni altro errore (funzione assente) = spento */
function inviiAttivo(cb){
  var uid=inviiUtente(); if(!uid || foreignDoc()){ cb(false); return; }
  if(INVST.uid!==uid) inviiAzzera(uid);
  if(INVST.attivo!==null){ cb(INVST.attivo); return; }
  if(INVST.chiedo){ INVST.chiedo.push(cb); return; }
  INVST.chiedo=[cb];
  inviiRpc("invii_stato", {}, function(d, err){
    var attesa=INVST.chiedo||[]; INVST.chiedo=null;
    if(d && d.ok===true){ INVST.attivo=d.attivo===true; INVST.righeProprie=d.righe===true; INVST.fogli=d.fogli===true; INVST.scaletta=d.scaletta===true; } else if(err!=="rete") INVST.attivo=false;
    attesa.forEach(function(f){ f(INVST.attivo===true); });
  });
}
function inviiErrore(d, err){ return err==="rete" ? "rete" : ((d && d.errore) || "errore"); }
function inviiErroreTesto(c){
  return c==="rete" ? uiT("invii.serveRete") : c==="contatti" ? uiT("invii.contatti") : c==="troppe" ? uiT("invii.troppi") : c==="impronta_assente" ? uiT("invii.serveEsport") : uiT("invii.errore");
}
function inviiToast(t, err, azione){ try{ window.__toast && window.__toast(t, !!err, azione); }catch(_e){} }
function inviiRileggi(dopo){
  inviiAttivo(function(si){
    var pid=inviiProgetto();
    if((!si && !INVST.righeProprie) || !pid){ inviiPunto(); if(dopo) dopo(); return; }
    if(INVST.pid!==pid){ INVST.pid=pid; INVST.righe=[]; INVST.impronte={}; INVST.ultime={}; INVST.caricato=false; INVST.conferma=null; INVST.testo=null; }
    inviiRpc("invii_leggi", {p_id:pid}, function(d, err){
      if(INVST.pid!==pid) return;
      if(d && d.ok===true){
        INVST.righe=Array.isArray(d.righe)?d.righe:[]; INVST.ultime={};
        if(d.spento===true){ INVST.attivo=false; INVST.righeProprie=INVST.righe.length>0; }
        (d.ultime||[]).forEach(function(u){ INVST.ultime[u.scena]=u; });
        INVST.caricato=true; INVST.errore="";
      } else INVST.errore=inviiErrore(d, err);
      inviiRidisegna(); if(dopo) dopo();
      inviiCopieMancanti(pid);
    });
  });
}
/* una copia del palco alla volta (può pesare): si tiene in memoria finché il progetto è quello */
function inviiCopia(pid, id, cb){
  if(INVST.impronte[id]){ cb(INVST.impronte[id]); return; }
  inviiRpc("invii_copia", {p_id:pid, p_impronta:id}, function(d, err){
    if(INVST.pid===pid && d && d.ok===true && d.dati) INVST.impronte[id]=d.dati;
    cb(d && d.ok===true ? d.dati : null, inviiErrore(d, err));
  });
}
/* per gli avvisi servono solo le copie dell'ultimo invio di ogni persona */
function inviiCopieMancanti(pid){
  if(!INVST.attivo || INVST.pid!==pid) return;
  var mancanti=inviiUltimePerPersona(INVST.righe).map(function(r){ return r.impronta; }).filter(function(id, i, a){ return id && !INVST.impronte[id] && a.indexOf(id)===i; });
  (function prossima(){
    var id=mancanti.shift(); if(!id || INVST.pid!==pid) return;
    inviiCopia(pid, id, function(dati){ if(dati) inviiRidisegna(); prossima(); });   /* una che non si legge non ferma le altre */
  })();
}
function inviiRidisegna(){
  inviiPunto();
  try{ if(typeof SC!=="undefined" && SC && SC.aperto && !SC.nascosta && SC.vista==="lista" && !SC.ed && !SC.foglio) schedaDisegna(); }catch(_e){}
}

/* ── la copia ridotta del palco di adesso ── */
/* canali, mix e microfoni si contano solo sulla scena aperta e solo a funzioni avanzate aperte (M-113, M-118) */
function inviiImprontaDiScena(id, st){
  var R=null;
  if(id===activeVar && funzExportTecnico()){ try{ R=riassuntoDocumento(); }catch(_e){} }
  return inviiImpronta(st, R);
}
/* copia di un foglio (orari) o della scaletta: non è la pianta, e non vale come «ultima esportazione» dello stage plot */
function inviiNonPianta(dati){ return !!(dati && (dati.orari || dati.v===3)); }
function inviiCrea(scena, versione, dati, quando, cb){
  var pid=inviiProgetto(); if(!pid){ cb(null,"errore"); return; }
  var foglio=!!(dati && dati.orari), sl=!!(dati && dati.v===3); if(!sl && !INVII_FORMA_SCENA.test(String(foglio ? dati.sc : scena))){ cb(null,"errore"); return; }   /* da qui passa ogni copia, anche quella di «Rimandato»; la scaletta è del documento, non di una scena */
  inviiRpc(sl ? "invii_scaletta" : foglio ? "invii_foglio" : "invii_impronta", sl ? {p_id:pid, p_dati:dati, p_quando:quando||null} : foglio ? {p_id:pid, p_documento:scena, p_dati:dati, p_quando:quando||null} : {p_id:pid, p_scena:scena, p_versione:versione||null, p_dati:dati, p_quando:quando||null}, function(d, err){
    if(d && d.ok===true && inviiEPersa(pid, scena)) inviiPersa(pid, scena, false);
    if(d && d.ok===true) cb({id:d.id, pid:pid, scena:scena, versione:versione||null, quando:d.esportata_il, dati:dati}, null); else cb(null, inviiErrore(d, err));
  });
}
/* l'ultima esportazione che vale per «Segna un invio»: di QUESTO progetto e di quella scena, e solo se dopo non ce n'è stata una rimasta senza copia */
function inviiUltimaEsport(scena){
  var pid=inviiProgetto(), l=INVST.locale, u=INVST.pid===pid ? INVST.ultime[scena] : null;
  if(!pid || inviiEPersa(pid, scena)) return null;
  if(l && l.scena===scena && l.pid===pid) return l;
  return u ? {id:u.id, pid:pid, scena:scena, versione:u.versione, quando:u.esportata_il, dati:INVST.impronte[u.id]||null} : null;
}
/* dopo un'esportazione o una condivisione: si salva la copia del palco e si chiede a chi è andata. `canale` solo per la condivisione («link»). */
function inviiDopoEsportazione(canale, foglio, conScaletta){
  if(window.__RENDER===true || !INVII_FORMA_SCENA.test(String(activeVar))) return;
  var pidUscito=inviiProgetto(), scenaUscita=activeVar;   /* ciò che è uscito: se intanto si cambia progetto o scena, la copia sarebbe di un altro palco */
  var tipo=foglio && foglio.tipo;
  /* la pagina «Scaletta» dentro il PDF dello stage plot: chi lo riceve ha anche quella. Si fotografa adesso, mentre la casella è ancora quella dell'export */
  var pagina=null;
  try{ if(!canale && !foglio && (conScaletta===undefined ? window.__pdfScaletta===true : conScaletta) && scalettaList().count>0) pagina=inviiScalettaDelDocumento(); }catch(_e){}
  inviiAttivo(function(si){
    if(si && pidUscito && !canale && (inviiProgetto()!==pidUscito || activeVar!==scenaUscita)){
      if(!foglio || (tipo==="scaletta" ? INVST.scaletta : INVST.fogli)) inviiPersa(pidUscito, !foglio ? scenaUscita : tipo==="scaletta" ? "scaletta" : "foglio_"+tipo, true);
      if(pagina && INVST.scaletta) inviiPersa(pidUscito, "scaletta", true);
      return;
    }
    if(!si || !inviiProgetto() || inviiProgetto()!==pidUscito || activeVar!==scenaUscita || (canale && !inviiShareCorrente())) return;
    if(foglio && (!(tipo==="scaletta" ? INVST.scaletta : INVST.fogli) || foglio.pid!==inviiProgetto() || foglio.scena!==activeVar)) return;   /* un foglio non vale mai come stage plot */
    var comeFoglio=!!foglio, f=foglio, sl=tipo==="scaletta";
    var scena=sl ? "scaletta" : comeFoglio ? "foglio_"+f.tipo : activeVar, versione=comeFoglio ? null : versioneNumero()||null, share=!!canale;
    var dati=sl ? inviiScalettaCopia(f.fonte, f.pid) : inviiImprontaDiScena(activeVar, state); if(comeFoglio && !sl) dati=inviiCopiaFoglio(f.M, f.pid, dati, f.scena, versioneNumero());
    var pidEsport=inviiProgetto();   /* il segno «senza copia» va su QUESTO, anche se nel frattempo si cambia progetto */
    var card=INVST.card={share:share, canale:canale||null, ruolo:comeFoglio && !sl ? f.tipo : "service", sl:sl, fase:"carico", esp:null, forma:false, errore:""};
    inviiCardDisegna();
    inviiCrea(scena, versione, dati, null, function(esp, err){
      if(!esp && (err==="fogli_spenti" || err==="scaletta_spenta")){ if(err==="fogli_spenti") INVST.fogli=false; else INVST.scaletta=false; if(INVST.card===card) inviiCardChiudi(); return; }
      if(!esp) inviiPersa(pidEsport, scena, true);   /* anche se il riquadro non c'è più */
      if(!esp){ if(INVST.card!==card) return; if(!comeFoglio) INVST.locale=null; card.fase="errore"; card.errore=err; inviiCardDisegna(); return; }   /* l'esportazione senza copia non lascia valere quella prima */
      inviiPersa(esp.pid, scena, false);
      var chiedi=function(){
        if(INVST.card!==card) return;
        if(!comeFoglio) INVST.locale=esp;
        card.esp=esp; card.fase="chiedi";
        inviiRileggi(inviiCardDisegna);
        inviiCardDisegna();
      };
      if(!pagina || !INVST.scaletta || esp.pid!==inviiProgetto()){ chiedi(); return; }
      inviiCrea("scaletta", null, inviiScalettaCopia(pagina, esp.pid), null, function(anche, err2){
        if(anche) esp.anche=anche; else inviiPersa(esp.pid, "scaletta", true);
        if(anche) inviiPersa(esp.pid, "scaletta", false);
        chiedi();
      });
    });
  });
}
/* la scaletta è uscita da sola: dal tasto «PDF» del pannello (`da` «pannello») o dalla scheda (`da` «scheda») */
function inviiDopoScaletta(fonte){
  if(!fonte || !fonte.righe.length) return;
  inviiDopoEsportazione(null, {tipo:"scaletta", fonte:fonte, pid:inviiProgetto(), scena:activeVar});
}
/* un foglio della scheda è uscito (teatro, service, musicisti): il suo riquadro, con gli orari com'erano. «Per me» non si manda */
function inviiDopoFoglio(tipo, M){ if(tipo==="me" || !M) return; inviiDopoEsportazione(null, {tipo:tipo, M:M, pid:inviiProgetto(), scena:activeVar}); }

/* un telefono o una mail nel nome e nella nota; le date («21/12», «21/12/2026») non sono telefoni. La guardia vera è sul server */
function inviiSembraContatto(t){
  var s=String(t||"").replace(/\b\d{1,2}\/\d{1,2}(\/(?:19|20)?\d{2})?\b/g," ").replace(/\b\d{1,2}[.-]\d{1,2}[.-](?:19|20)\d{2}\b/g," ");
  return /\d[\d\s.\/-]{5,}\d|\S+@\S+\.\S+/.test(s);
}

/* ── il riquadro «L'hai mandato a qualcuno?» ── */
function inviiNomiUsati(){ return inviiUltimePerPersona(INVST.righe).map(function(r){ return {a:r.a, ruolo:r.ruolo}; }).slice(0,12); }
function inviiCardHtml(){
  var c=INVST.card; if(!c) return "";
  var x='<button type="button" class="avv-chiudi inv-x" data-inv="chiudi">'+esc(uiT("invii.card.chiudi"))+'</button>';
  var v=c.val||{};
  if(c.fase==="carico") return "";
  if(c.fase==="errore") return '<div class="inv-ch"><span>'+esc(inviiErroreTesto(c.errore))+'</span>'+x+'</div>';
  if(c.fase==="fatto") return '<p class="inv-esito">'+esc(c.esito)+'</p>'+(c.esp && c.esp.dati && c.esp.dati.orari && c.esp.dati.piu ? '<p class="inv-nota">'+esc(uiT("invii.piuDi80"))+'</p>' : "")+(c.nonTolta ? '<p class="inv-nota inv-err" role="alert">'+esc(inviiErroreTesto(c.nonTolta))+'</p>' : "")+'<div class="inv-az inv-due"><button type="button" class="btn danger" data-inv="annulla">'+esc(uiT("invii.annulla"))+'</button><button type="button" class="btn primary" data-inv="chiudi">'+esc(uiT("invii.card.chiudi"))+'</button></div>';
  var h='<div class="inv-ch"><b>'+esc(c.sl ? uiT("invii.sc.cardTitolo") : uiT("invii.card.titolo"))+'</b>'+x+'</div>';
  if(c.esp && c.esp.anche) h+='<p class="inv-nota">'+esc(uiT("invii.sc.anche"))+'</p>';
  if(c.cambiato) h+='<p class="inv-nota">'+esc(uiT("invii.cambiatoDopo"))+'</p>';
  if(c.errore) h+='<p class="inv-nota inv-err" role="alert">'+esc(inviiErroreTesto(c.errore))+'</p>';
  if(c.esp && !c.share) h+='<p class="inv-nota">'+esc(uiT("invii.vale",{quando:inviiDataOra(c.esp.quando)}))+'</p>';
  if(!c.forma){
    h+='<div class="inv-chips">'+inviiNomiUsati().map(function(n, i){ return '<button type="button" class="inv-chip" data-inv="nome" data-i="'+i+'">'+esc(n.a)+'</button>'; }).join("")+
      '<button type="button" class="inv-chip inv-altro" data-inv="altro">'+esc(inviiNomiUsati().length ? uiT("invii.card.altro") : uiT("invii.card.primo"))+'</button></div>';
  } else {
    h+='<form class="inv-forma" data-inv="forma" autocomplete="off"><label><span>'+esc(uiT("invii.nome"))+'</span><input type="text" name="a" maxlength="60" required value="'+esc(v.a||"")+'"></label>'+
      '<div class="inv-ruoli" role="radiogroup">'+INVII_RUOLI.map(function(r, i){ return '<label><input type="radio" name="ruolo" value="'+r+'"'+(r===(v.ruolo||c.ruolo||"service")?" checked":"")+'><span>'+esc(inviiRuoloT(r))+'</span></label>'; }).join("")+'</div>'+
      (c.share ? "" : '<label><span>'+esc(uiT("invii.canale"))+'</span><select name="canale"><option value="">—</option>'+INVII_CANALI.filter(function(k){ return k!=="link"; }).map(function(k){ return '<option value="'+k+'"'+(v.canale===k?" selected":"")+'>'+esc(inviiCanaleT(k))+'</option>'; }).join("")+'</select></label>')+
      '<label><span>'+esc(uiT("invii.nota"))+'</span><input type="text" name="nota" maxlength="200" value="'+esc(v.nota||"")+'"></label><button type="submit" class="inv-b inv-pri"'+(c.inCorso?" disabled":"")+'>'+esc(uiT("invii.segna"))+'</button></form>';
  }
  return h;
}
function inviiCardEl(){
  var c=INVST.card; if(!c) return null;
  if(c.share) return document.getElementById("shareInvii");
  var el=document.getElementById("inviiCard");
  if(!el){ el=document.createElement("div"); el.id="inviiCard"; el.className="inv-card"; el.setAttribute("role","region"); el.setAttribute("aria-label",uiT("invii.card.titolo")); document.body.appendChild(el); inviiCardAscolta(el); inviiCardFuori(el); }
  return el;
}
/* la risposta della rete può arrivare mentre si scrive: ciò che è nel modulo si rilegge prima di ridisegnare, e il cursore torna dov'era */
function inviiCardDisegna(){
  var el=inviiCardEl(); if(!el) return;
  var stava=inviiCardDentro(el), dove=stava ? inviiCardChiave(document.activeElement) : "";
  var c=INVST.card, f=c && el.__card===c && el.querySelector && el.querySelector("form"), fuoco=null;
  if(f && f.elements && f.elements.a){
    var E=f.elements;
    c.val={a:E.a.value, ruolo:E.ruolo.value, canale:E.canale ? E.canale.value : "", nota:E.nota.value};
    var att=typeof document!=="undefined" && document.activeElement;
    if(att && att.form===f && (att.name==="a" || att.name==="nota")) fuoco={nome:att.name, da:att.selectionStart, a:att.selectionEnd};
  }
  var h=inviiCardHtml();
  if(!(el.__card===c && el.__html===h)){   /* ridisegnare uguale toglierebbe solo il fuoco a chi è lì dentro */
    el.innerHTML=h; el.hidden=!h; el.__card=c; el.__html=h;
    if(fuoco && c.fase==="chiedi") try{ var i=el.querySelector('input[name="'+fuoco.nome+'"]'); i.focus(); i.setSelectionRange(fuoco.da, fuoco.a); }catch(_e){}
    else if(stava && c){ if(c.fase==="fatto" && !c.share) inviiCardFuocoIndietro(el); else try{ var q=null; [dove, 'button[type="submit"]:not([disabled])', '[data-inv="altro"]', '[data-inv="chiudi"]'].forEach(function(k){ if(!q && k) q=el.querySelector(k); }); q.focus({preventScroll:true}); }catch(_e){} }
  }
  inviiCardConto();
}
/* ── quando se ne va il riquadro che galleggia (Simone 29/12/2026). Quello dentro «Condividi» no: sta nella finestra e non copre niente.
   Conferma «Segnato»: da sola dopo 6 secondi, ferma finché il puntatore o il fuoco è lì; se dice che qualcosa non è riuscito, resta.
   Domanda: mai a tempo; toccando altrove si chiude, tranne con un nome o una nota già scritti. Il tocco fuori fa anche il suo lavoro. */
var INVII_CONTO_MS=6000;
function inviiCardDentro(el){ try{ return !!(el && el.contains && document.activeElement && el.contains(document.activeElement)); }catch(_e){ return false; } }
/* dov'era il fuoco, per ritrovarlo nel riquadro ridisegnato: mai su «Chiudi» se non era lì (un Invio in più perderebbe il nome) */
function inviiCardChiave(n){
  if(n.name==="ruolo") return 'input[name="ruolo"]:checked'; if(n.name) return '[name="'+n.name+'"]';
  var k=n.getAttribute("data-inv"); return k ? '[data-inv="'+k+'"]'+(n.hasAttribute("data-i") ? '[data-i="'+n.getAttribute("data-i")+'"]' : "") : "";
}
function inviiCardGuasto(c){ return c.fase==="errore" || (c.fase==="fatto" && !!(c.errore || c.nonTolta)); }
function inviiCardConto(){
  var c=INVST.card; if(!c || c.share) return;
  var el=document.getElementById("inviiCard"), orari=c.esp && c.esp.dati && c.esp.dati.orari && c.esp.dati.piu;   /* con l'avviso degli 80 orari c'è da leggere: niente conto */
  if(!(c.fase==="fatto" && !c.inCorso && !inviiCardGuasto(c) && !orari && el && !el.__sopra && !inviiCardDentro(el))){ clearTimeout(c.conto); c.conto=null; return; }
  if(!c.conto) c.conto=setTimeout(function(){ c.conto=null; if(INVST.card===c) inviiCardChiudi(); }, INVII_CONTO_MS);
}
function inviiCardScritto(el){
  var f=el.querySelector && el.querySelector("form"), E=f && f.elements; return !!(E && E.a && (E.a.value.trim() || E.nota.value.trim()));
}
function inviiCardToccoFuori(el, dove){
  var c=INVST.card; if(!c || c.share || c.fase==="carico" || c.inCorso || el.hidden || el.contains(dove)) return;
  if(inviiCardGuasto(c) || (c.fase==="chiedi" && inviiCardScritto(el))) return;
  if(c.fase==="chiedi" && dove && dove.closest && dove.closest("#pdfModal,#pkgModal")) return;   /* compare sopra Esporta ancora aperta: chiudere quella non è rispondere */
  inviiCardChiudi();
}
/* il fuoco torna dov'era prima di entrare nel riquadro; mai in un campo di testo (sul telefono si aprirebbe la tastiera) */
function inviiCardFuocoIndietro(el){
  try{ var p=el.__prima; if(p && p.isConnected && p.getClientRects().length && !/^(INPUT|TEXTAREA|SELECT)$/.test(p.tagName) && !p.isContentEditable) p.focus({preventScroll:true}); else if(inviiCardDentro(el)) document.activeElement.blur(); }catch(_e){}
}
function inviiCardFuori(el){
  var premuto=false, px=null, py=null;
  /* conta il mouse che si muove lì sopra, non quello rimasto fermo dove ha cliccato «Segna» */
  el.addEventListener("pointermove", function(e){ var mosso=px!==e.screenX || py!==e.screenY; px=e.screenX; py=e.screenY; if(mosso && e.pointerType!=="touch" && !el.__sopra){ el.__sopra=true; inviiCardConto(); } });
  el.addEventListener("pointerleave", function(){ el.__sopra=false; inviiCardConto(); });
  el.addEventListener("focusin", function(e){ if(e.relatedTarget && !el.contains(e.relatedTarget)) el.__prima=e.relatedTarget; inviiCardConto(); });
  el.addEventListener("focusout", function(){ setTimeout(inviiCardConto, 0); });
  window.addEventListener("pointerdown", function(e){ premuto=true; inviiCardToccoFuori(el, e.target); }, true);
  window.addEventListener("click", function(e){ if(premuto){ premuto=false; return; } inviiCardToccoFuori(el, e.target); }, true);   /* tastiera e lettori di schermo: un clic senza puntatore */
  window.addEventListener("keydown", function(e){
    var c=INVST.card; premuto=false;
    if(e.key!=="Escape" || e.isComposing || !c || c.share || c.fase==="carico" || el.hidden) return;
    var att=document.activeElement, altro=att && !el.contains(att) && (/^(INPUT|TEXTAREA|SELECT)$/.test(att.tagName) || att.isContentEditable);
    if(c.fase==="chiedi" && inviiCardScritto(el) && (altro || (typeof _dragCtx!=="undefined" && _dragCtx))) return;   /* si sta annullando altro: il nome scritto non si perde */
    var suo=c.fase!=="fatto" || inviiCardDentro(el);   /* la conferma se ne va e basta: Esc fa anche il resto */
    inviiCardChiudi();
    if(suo){ e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
}
function inviiCardChiudi(){
  var c0=INVST.card; if(c0) clearTimeout(c0.conto);
  INVST.card=null;
  try{ var a=document.getElementById("inviiCard"); if(a){ if(inviiCardDentro(a)) inviiCardFuocoIndietro(a); a.hidden=true; a.innerHTML=""; a.__html=""; a.__sopra=false; a.__prima=null; } var s=document.getElementById("shareInvii"); if(s){ s.hidden=true; s.innerHTML=""; s.__html=""; } }catch(_e){}
}
function inviiShareAzzera(){ if(INVST.card && INVST.card.share) inviiCardChiudi(); }
function inviiSegna(esp, a, ruolo, canale, nota, cb){
  if(!esp.id){   /* dopo «Annulla» sul server non c'è più niente: la copia parte insieme alla riga nuova */
    if(esp.pid!==inviiProgetto()){ cb(null, "errore"); return; }
    inviiCrea(esp.scena, esp.versione, esp.dati, esp.quando, function(e, err){
      if(!e){ cb(null, err); return; }
      esp.id=e.id; inviiPersa(esp.pid, esp.scena, false); if(!inviiNonPianta(esp.dati)) INVST.locale=esp;
      inviiSegna(esp, a, ruolo, canale, nota, cb);
    });
    return;
  }
  inviiRpc("invii_segna", {p_id:esp.pid||inviiProgetto(), p_impronta:esp.id, p_a:a, p_ruolo:ruolo, p_canale:canale||null, p_nota:nota||null}, function(d, err){
    if(d && d.ok===true) cb(d.id, null); else cb(null, inviiErrore(d, err));
  });
}
function inviiCardSegna(a, ruolo, canale, nota){
  var c=INVST.card; if(!c || !c.esp || c.inCorso) return;
  if(inviiSembraContatto(a+" "+(nota||""))){ c.errore="contatti"; inviiCardDisegna(); return; }
  canale=c.share ? (c.canale||"link") : (canale||null);
  c.errore=""; c.inCorso=true;
  inviiSegna(c.esp, a, ruolo, canale, nota, function(id, err){
    c.inCorso=false;
    if(INVST.card!==c) return;
    if(!id){ c.errore=err; if(err==="impronta_assente"){ c.fase="errore"; } inviiCardDisegna(); return; }
    var fatto=function(){
      c.fase="fatto"; c.riga=id;
      c.esito=c.share ? uiT("invii.segnato.link",{a:a}) : c.sl ? uiT("invii.sc.segnato",{a:a, quando:inviiDataOra(c.esp.quando)}) : c.esp.dati && c.esp.dati.orari ? uiT("invii.segnato.foglio",{a:a, quando:inviiDataOra(c.esp.quando)}) : uiT("invii.segnato",{a:a, quando:inviiDataOra(c.esp.quando)});
      if(c.esp.anche && !c.riga2) c.esito+=" "+uiT("invii.sc.nonSegnata");
      try{ a11yAnnounce(c.esito); }catch(_e){}
      var ec=inviiCardEl(); if(ec) ec.__sopra=false;
      inviiCardDisegna(); inviiRileggi(inviiCardDisegna);
    };
    if(!c.esp.anche){ fatto(); return; }
    c.inCorso=true;
    inviiSegna(c.esp.anche, a, ruolo, canale, nota, function(id2, err2){ c.inCorso=false; if(INVST.card!==c) return; c.riga2=id2; if(!id2) c.errore=err2; fatto(); });
  });
}
/* «Annulla»: la riga si toglie e con lei la copia del palco. Ciò che serve a segnare un altro nome resta solo qui, in memoria */
function inviiCardAnnulla(){
  var c=INVST.card; if(!c || !c.riga || c.inCorso) return;
  c.inCorso=true; c.nonTolta=""; inviiCardConto();
  var togliAnche=function(){
    if(!c.riga2) return;
    var due=c.riga2; c.riga2=null;
    inviiRpc("invii_togli", {p_riga:due}, function(d){
      if(!d || d.ok!==true) inviiToast(uiT("invii.sc.nonTolta"), true);
      var e2=c.esp && c.esp.anche;
      if(d && d.ok===true && e2 && !INVST.righe.some(function(r){ return r.id!==due && r.impronta===e2.id; })){ delete INVST.impronte[e2.id]; inviiPersa(e2.pid, "scaletta", true); e2.id=null; }
    });
  };
  inviiRpc("invii_togli", {p_riga:c.riga}, function(d, err){
    c.inCorso=false;
    if(INVST.card!==c) return;
    if(!d || d.ok!==true){ c.nonTolta=inviiErrore(d, err); inviiCardDisegna(); return; }
    c.errore="";
    var e=c.esp; if(INVST.locale && INVST.locale.id===e.id) INVST.locale=null;
    togliAnche();
    if(!INVST.righe.some(function(r){ return r.id!==c.riga && r.impronta===e.id; })){
      c.esp={id:null, pid:e.pid, scena:e.scena, versione:e.versione, quando:e.quando, dati:e.dati, anche:e.anche}; inviiPersa(e.pid, e.scena, true); delete INVST.impronte[e.id];
    }
    c.fase="chiedi"; c.riga=null; c.forma=false; c.val=null; inviiRileggi(inviiCardDisegna); inviiCardDisegna();
  });
}
function inviiCardAscolta(el){
  el.addEventListener("click", function(e){
    var b=e.target.closest && e.target.closest("[data-inv]"); if(!b || b.tagName==="FORM" || !INVST.card) return;
    var a=b.getAttribute("data-inv");
    if(a==="chiudi") inviiCardChiudi();
    else if(a==="altro"){ INVST.card.forma=true; INVST.card.errore=""; inviiCardDisegna(); try{ el.querySelector('input[name="a"]').focus(); }catch(_e){} }
    else if(a==="nome"){ var n=inviiNomiUsati()[+b.getAttribute("data-i")]; if(n) inviiCardSegna(n.a, n.ruolo, null, null); }   /* il ruolo è quello della persona, già scelto */
    else if(a==="annulla") inviiCardAnnulla();
  });
  el.addEventListener("submit", function(e){
    var f=e.target; if(!f || f.getAttribute("data-inv")!=="forma") return;
    e.preventDefault();
    var el2=f.elements, nome=String(el2.a.value||"").trim(); if(!nome) return;
    inviiCardSegna(nome, el2.ruolo.value||"service", el2.canale ? el2.canale.value : null, String(el2.nota.value||"").trim());
  });
}
/* «Segna un invio» dal blocco di Produzione: vale l'ultima esportazione della scena aperta, anche di un'ora fa */
function inviiSegnaDalBlocco(){
  var scena=activeVar, esp=inviiUltimaEsport(scena);
  if(!esp){ inviiToast(uiT("invii.serveEsport"), true); return; }
  function apri(dati){
    var ora=inviiImprontaDiScena(scena, state); esp.dati=dati;
    INVST.card={share:false, canale:null, fase:"chiedi", esp:esp, forma:false, errore:"", cambiato:inviiVociPerRuolo(dati, ora, "service", funzExportTecnico()).length>0 || inviiSpostati(dati, ora, "service")>0};
    inviiCardDisegna();
  }
  if(esp.dati) apri(esp.dati);
  else inviiCopia(esp.pid, esp.id, function(dati, err){ if(!dati){ inviiToast(inviiErroreTesto(err), true); return; } if(esp.pid===inviiProgetto()) apri(dati); });
}

/* ── gli avvisi ── */
function inviiAvvisi(){
  if(!INVST.attivo || INVST.pid!==inviiProgetto()) return [];
  var cache={}, ultime=inviiUltimePerPersona(INVST.righe), tecnico=funzExportTecnico(), alt={};
  var out=ultime.map(function(r){
    var vecchia=INVST.impronte[r.impronta];
    if(r.documento==="scaletta"){
      if(!vecchia) return null;
      var ora=inviiScalettaFonte(), sa=ora && {copia:inviiScalettaCopia(ora, INVST.pid), righe:ora.righe, due:ora.due};
      return {riga:r, av:inviiAvviso(r, vecchia, sa, {}), adesso:sa, copia:vecchia, scena:{id:activeVar, alt:""}, incerto:!sa, link:false};
    }
    var foglio=r.documento!=="stageplot", c=vecchia && inviiScenaCorrente(foglio ? vecchia.sc : r.scena, VARIANTS, variantStateOf);
    if(!vecchia || !c) return null;
    var adesso=cache[c.id] || (cache[c.id]=inviiImprontaDiScena(c.id, c.state)), incerto=false;
    if(foglio){
      var o=inviiFoglioAdesso(r.documento.slice(7), vecchia, c);
      incerto=!o; adesso=o ? {palco:adesso, orari:o.orari, tutti:o.tutti, h:o.h, h2:o.h2, hm:o.hm} : {palco:adesso};
    }
    var av=inviiAvviso(r, vecchia, adesso, {tecnico:tecnico, evDate:state.evDate, oggi:new Date()});
    alt[r.id]=foglio ? "" : c.alt;
    return {riga:r, av:av, adesso:adesso, scena:c, incerto:incerto, link:r.canale==="link" && c.id===r.scena};
  }).filter(Boolean);
  out.forEach(function(x){ x.altraAlternativa=x.riga.documento==="stageplot" && out.some(function(y){ return y.riga.documento==="stageplot" && alt[y.riga.id]!==alt[x.riga.id]; }); });
  return out;
}
/* c'è almeno un avviso di versione aperto su questo progetto: «tutto chiaro» non si può dire */
function inviiAperti(pid){
  try{ return pid===inviiProgetto() && inviiAvvisi().some(function(x){ return x.av.avvisa; }); }catch(_e){ return false; }
}
function inviiPunto(){
  var n=0; try{ n=inviiAvvisi().filter(function(x){ return x.av.avvisa; }).length; }catch(_e){}
  ["pdpTabProd","bScheda"].forEach(function(id){ var b=document.getElementById(id); if(b && b.classList) b.classList.toggle("inv-punto", n>0); });
}
/* il messaggio si rifà dall'avviso di adesso: dopo «Non serve» o un'altra modifica non resta quello di prima */
function inviiTesto(x){ return inviiMessaggio(x.riga, x.av, state.titolo||state.luogo, x.link); }
function inviiAvvisoHtml(x){
  var r=x.riga, av=x.av, d=inviiData(r.pdf_del), cose=av.voci.map(function(v){ return v.testo; }); if(av.spostati) cose.push(inviiSpostatiTesto(av.spostati));
  var b=function(az, t, cls){ return '<button type="button" class="sc-b '+(cls||"sc-ghost")+'" data-sc="'+az+'" data-r="'+esc(r.id)+'">'+esc(t)+'</button>'; };
  return '<div class="inv-avv" data-r="'+esc(r.id)+'"><b>'+esc(x.link ? uiT("invii.haLink",{a:r.a}) : r.documento==="stageplot" ? uiT("invii.haPdf",{a:r.a, d:d}) : r.documento==="scaletta" ? uiT("invii.sc.ha",{a:r.a, d:inviiDataOra(r.pdf_del)}) : uiT("invii.haFoglio",{a:r.a, d:d}))+'</b>'+
    '<p>'+esc(uiT("invii.daAllora"))+' '+esc(cose.join(r.documento==="scaletta" ? ", " : " · "))+'</p>'+
    (av.escluse.length ? '<p class="inv-fuori">'+esc(uiT("invii.fuori",{elenco:av.escluse.map(function(e){ return e.voce.testo; }).join(" · "), d:inviiData(av.escluse[0].il)}))+'</p>' : "")+
    (x.altraAlternativa ? '<p class="inv-fuori">'+esc(uiT("invii.altraAlt"))+'</p>' : "")+
    (INVST.testo===r.id ? '<textarea class="inv-testo" readonly rows="4">'+esc(inviiTesto(x))+'</textarea>' : "")+
    '<div class="inv-az">'+b("inv-copia", uiT("invii.btn.copia"), "sc-pri")+b("inv-rimandato", uiT("invii.btn.rimandato"))+b("inv-detto", uiT("invii.btn.detto"))+b("inv-nonserve", uiT("invii.btn.nonserve"))+'</div></div>';
}
function inviiElencoHtml(avvisi, soloTogli){
  var per={}; avvisi.forEach(function(x){ per[x.riga.id]=x; });
  var righe=INVST.righe.slice().sort(function(a,b){ return String(b.mandato_il).localeCompare(String(a.mandato_il)); });
  return '<details class="inv-elenco"'+(INVST.apertoElenco||soloTogli?" open":"")+'><summary>'+esc(uiT("invii.elenco",{n:righe.length}))+'</summary><ul>'+righe.map(function(r){
    var x=per[r.id], stato="";
    var sc=r.documento==="stageplot" ? r.scena : (INVST.impronte[r.impronta]||{}).sc;
    if(!soloTogli && sc && !VARIANTS.some(function(v){ return v.id===sc; })) stato=uiT("invii.scenaSparita");
    else if(x && x.incerto && !x.av.avvisa) stato=uiT("invii.nonControllo");
    else if(x && (r.ruolo!=="musicisti" || r.documento!=="stageplot")) stato={vecchio:uiT("invii.vecchio"), loSa:uiT("invii.loSa"), aggiornato:uiT("invii.aggiornato")}[inviiStatoRiga(x.av)]||"";
    return '<li data-r="'+esc(r.id)+'"><div><b>'+esc(r.a)+'</b> <span>'+esc([r.documento==="scaletta" ? uiT("invii.sc.doc") : "", inviiRuoloT(r.ruolo), inviiData(r.mandato_il), r.canale ? inviiCanaleT(r.canale) : ""].filter(Boolean).join(" · "))+'</span>'+
      (stato ? ' <i class="'+(x && x.av.avvisa?"inv-vec":"")+'">'+esc(stato)+'</i>' : "")+(r.nota ? '<br><span class="inv-nt">'+esc(r.nota)+'</span>' : "")+'</div>'+
      '<div class="inv-az">'+(soloTogli ? "" : '<button type="button" class="sc-b sc-ghost'+(r.ricevuto_il?" on":"")+'" data-sc="inv-ricevuto" data-r="'+esc(r.id)+'" aria-pressed="'+(r.ricevuto_il?"true":"false")+'">'+(r.ricevuto_il?"✓ ":"")+esc(uiT("invii.ricevuto"))+'</button>')+
      '<button type="button" class="sc-b sc-ghost" data-sc="inv-togli" data-r="'+esc(r.id)+'">'+esc(INVST.conferma===r.id ? uiT("invii.togliConferma") : uiT("invii.togli"))+'</button></div></li>';
  }).join("")+'</ul></details>';
}
/* il blocco di «Produzione», prima di «Da chiudere». "" = niente (spento, altro progetto, o niente da dire) */
function inviiBloccoHtml(pid){
  if(pid!==inviiProgetto() || pid!==INVST.pid) return "";
  if(INVST.attivo===false) return INVST.righeProprie && INVST.righe.length ? '<div class="pp-bl inv-bl"><div class="inv-h">'+esc(uiT("invii.blocco"))+'</div><p class="inv-nota">'+esc(uiT("invii.spento"))+'</p>'+inviiElencoHtml([], true)+'</div>' : "";
  if(!INVST.attivo) return "";
  if(!INVST.caricato) return INVST.errore==="rete" ? '<div class="pp-bl inv-bl"><p class="inv-nota">'+esc(uiT("invii.serveRete"))+'</p></div>' : "";
  var tutti=inviiAvvisi(), avvisi=tutti.filter(function(x){ return x.av.avvisa; }), puoSegnare=!!(inviiUltimaEsport(activeVar) || inviiEPersa(pid, activeVar));
  if(!INVST.righe.length && !puoSegnare) return "";
  return '<div class="pp-bl inv-bl"><div class="inv-h">'+esc(uiT("invii.blocco"))+'</div>'+
    (INVST.errore ? '<p class="inv-nota inv-err" role="alert">'+esc(inviiErroreTesto(INVST.errore))+'</p>' : "")+
    avvisi.map(inviiAvvisoHtml).join("")+
    (inviiScalettaOrdini(tutti) ? '<p class="inv-nota inv-err">'+esc(inviiScalettaOrdini(tutti))+'</p>' : "")+
    (tutti.some(function(x){ return x.incerto; }) ? '<p class="inv-nota">'+esc(uiT("invii.nonControllo"))+'</p>' : "")+
    (INVST.righe.length ? inviiElencoHtml(tutti) : "")+
    '<button type="button" class="sc-add" data-sc="inv-segna">'+esc(uiT("invii.segnaNuovo"))+'</button></div>';
}
function inviiCambia(riga, campi){
  inviiRpc("invii_cambia", {p_riga:riga, p_campi:campi}, function(d, err){
    if(!d || d.ok!==true){ inviiToast(inviiErroreTesto(inviiErrore(d, err)), true); return; }
    inviiRileggi();
  });
}
function inviiTrova(id){ return inviiAvvisi().filter(function(x){ return x.riga.id===id; })[0]; }
/* togliendo l'unica riga, il server toglie anche la copia e l'app non la rifà («finché non togli la riga»): se era l'ultima esportazione, la precedente non vale al suo posto */
function inviiDopoTogli(r){
  var u=INVST.ultime[r.scena];
  if(INVST.locale && INVST.locale.id===r.impronta) INVST.locale=null;
  if(INVST.righe.some(function(v){ return v.id!==r.id && v.impronta===r.impronta; })) return;
  delete INVST.impronte[r.impronta];
  if(u && u.id===r.impronta) inviiPersa(inviiProgetto(), r.scena, true);
}
/* i tocchi del blocco (data-sc="inv-…"): true = era nostro */
function inviiClic(a, b){
  if(a.indexOf("inv-")!==0) return false;
  var id=b.getAttribute("data-r"), x, r=INVST.righe.filter(function(v){ return v.id===id; })[0];
  try{ var d=document.querySelector("#schedaOv .inv-elenco"); INVST.apertoElenco=!!(d && d.open); }catch(_e){}
  if(a!=="inv-togli") INVST.conferma=null;
  if(a==="inv-segna"){ inviiSegnaDalBlocco(); return true; }
  if(!r) return true;
  if(a==="inv-ricevuto"){ inviiCambia(id, {ricevuto:!r.ricevuto_il}); return true; }
  if(a==="inv-togli"){
    if(INVST.conferma!==id){ INVST.conferma=id; schedaDisegna(); return true; }
    INVST.conferma=null;
    inviiRpc("invii_togli", {p_riga:id}, function(d, err){
      if(!d || d.ok!==true){ inviiToast(inviiErroreTesto(inviiErrore(d, err)), true); return; }
      inviiDopoTogli(r); inviiRileggi();
    });
    return true;
  }
  x=inviiTrova(id); if(!x) return true;
  var oraIso=new Date().toISOString();
  if(a==="inv-detto" || a==="inv-nonserve") INVST.testo=null;
  if(a==="inv-detto"){ inviiCambia(id, {esito:"gia_detto", esito_dati:inviiMettiDaParte(r, x.av, "gia", oraIso)}); return true; }
  if(a==="inv-nonserve"){ inviiCambia(id, {esito:"non_serve", esito_dati:inviiMettiDaParte(r, x.av, "non", oraIso)}); return true; }
  if(a==="inv-copia"){
    var t=inviiTesto(x);
    var mostra=function(){ INVST.testo=id; schedaDisegna(); var ta=document.querySelector("#schedaOv .inv-testo"); if(ta){ try{ ta.focus(); ta.select(); }catch(_e){} } };
    var fatto=function(){ INVST.testo=id; schedaDisegna(); inviiToast(uiT("invii.copiato")); };
    if(navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(fatto, mostra); else mostra();
    return true;
  }
  if(a==="inv-rimandato"){ inviiRimandato(r, x); return true; }
  return true;
}
/* «Rimandato»: riga nuova con la pianta appena esportata; chi ha il link vede il palco di adesso, quindi la copia si fa ora */
function inviiRimandato(r, x){
  if(INVST.rimando) return;
  if(r.documento==="scaletta"){
    var p2=inviiProgetto(), u2=INVST.pid===p2 && !inviiEPersa(p2, "scaletta") ? INVST.ultime.scaletta : null, n2=x.adesso;
    if(!u2 || !n2){ inviiToast(uiT("invii.sc.esporta"), true); return; }
    inviiCopia(p2, u2.id, function(dati, err){
      if(!dati){ inviiToast(inviiErroreTesto(err), true); return; }
      if(inviiScalettaNoteCieche(dati, {copia:n2.copia}, INVST.pid) || inviiScalettaVoci(dati, n2, INVST.pid).length){ inviiToast(uiT("invii.sc.esporta"), true); return; }
      INVST.rimando=true;
      inviiSegna({id:u2.id, pid:p2}, r.a, r.ruolo, r.canale, null, function(nuova, err){
        INVST.rimando=false;
        if(!nuova){ inviiToast(inviiErroreTesto(err), true); return; }
        inviiToast(uiT("invii.sc.segnato",{a:r.a, quando:inviiDataOra(u2.esportata_il)})); inviiRileggi();
      });
    });
    return;
  }
  if(r.documento!=="stageplot"){
    var pid=inviiProgetto(), u=INVST.pid===pid && !inviiEPersa(pid, r.documento) ? INVST.ultime[r.documento] : null, n=x.adesso;
    if(!u || x.incerto){ inviiToast(uiT("invii.esportaFoglio"), true); return; }
    inviiCopia(pid, u.id, function(dati, err){
      if(!dati){ inviiToast(inviiErroreTesto(err), true); return; }
      if(!n || dati.h!==n.h || inviiOrariVoci(dati.orari, n.orari, n.tutti).length || inviiVociPerRuolo(dati.palco, n.palco, "service", funzExportTecnico()).length){ inviiToast(uiT("invii.esportaFoglio"), true); return; }
      INVST.rimando=true;
      inviiSegna({id:u.id, pid:pid}, r.a, r.ruolo, r.canale, null, function(nuova, err){
        INVST.rimando=false;
        if(!nuova){ inviiToast(inviiErroreTesto(err), true); return; }
        inviiToast(uiT("invii.segnato.foglio",{a:r.a, quando:inviiDataOra(u.esportata_il)})); inviiRileggi();
      });
    });
    return;
  }
  var scena=x.scena.id, esp=inviiUltimaEsport(scena);
  if(esp && !esp.dati){ inviiCopia(esp.pid, esp.id, function(dati, err){ if(!dati){ inviiToast(inviiErroreTesto(err), true); return; } rimanda(Object.assign({}, esp, {dati:dati})); }); return; }
  rimanda(esp);
  function rimanda(esp){
  var tecnico=funzExportTecnico(), aggiornata=esp && !inviiVociPerRuolo(esp.dati, x.adesso, "service", tecnico).length && !inviiSpostati(esp.dati, x.adesso, "service");
  function segna(e){
    INVST.rimando=true;
    inviiSegna(e, r.a, r.ruolo, r.canale, null, function(nuova, err){
      INVST.rimando=false;
      if(!nuova){ inviiToast(inviiErroreTesto(err), true); return; }
      inviiToast(uiT("invii.segnato",{a:r.a, quando:inviiDataOra(e.quando)}));
      inviiRileggi();
    });
  }
  if(aggiornata) segna(esp);
  else if(r.canale==="link") inviiCrea(scena, x.scena.n, x.adesso, null, function(e, err){ if(e) segna(e); else inviiToast(inviiErroreTesto(err), true); });
  else inviiToast(uiT("invii.esporta"), true);
  }
}

/* la modale Condividi si apre anche per un ALTRO progetto (lista «I miei progetti»): la copia sarebbe di quello aperto, quindi lì non si chiede niente */
function inviiShareCorrente(){ try{ return !!(window.__shareCorrente && window.__shareCorrente()); }catch(_e){ return false; } }

/* ── avvio: canali di condivisione e il punto sulla scheda «Produzione» ── */
function inviiIniziaUi(){
  var s=document.getElementById("shareInvii"); if(s && !s.__inv){ s.__inv=1; inviiCardAscolta(s); }
  ["shareCopy","shareEmail","shareWa","shareNative","shareShowQr"].forEach(function(id){
    var b=document.getElementById(id); if(b && !b.__inv){ b.__inv=1; b.addEventListener("click", function(){ if(b.disabled || !inviiShareCorrente()) return; if(!(INVST.card && INVST.card.share)) inviiDopoEsportazione("link"); }); }
  });
  var ultimo=null;
  setInterval(function(){
    try{
      var pid=inviiProgetto(), uid=inviiUtente();
      if(!uid){ if(INVST.uid) inviiAzzera(null); return; }
      var c=INVST.card; if(c && c.esp && c.esp.pid!==pid) inviiCardChiudi();
      if(uid+"|"+pid!==ultimo){ ultimo=uid+"|"+pid; inviiRileggi(); }
      else if(INVST.righe.length) inviiPunto();
    }catch(_e){}
  }, 5000);
}
if(typeof window!=="undefined" && window.__RENDER!==true && typeof document!=="undefined") inviiIniziaUi();
