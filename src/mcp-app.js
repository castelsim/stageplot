/* ===== MODIFICA DEL PALCO DA UN ASSISTENTE: LA PARTE DELL'APP (lotto A, 27/12/2026) =====
   Progetto: chi ha l'editor aperto mentre un assistente cambia il palco non perde niente. Quattro cose: l'app si aggiorna da sola
   quando non ha modifiche in sospeso; con modifiche in sospeso si tengono come versione nuova dello STESSO progetto (mai una
   copia, mai un progetto nuovo); «Cronologia online» con Annulla o Ripristina; interruttore «Modifica il palco» per connessione.
   INTERRUTTORE: a false l'editor è identico a prima (nessun ascoltatore, nessun intervallo, nessuna richiesta in più).
   Qui stanno solo le funzioni PURE (provate nel sandbox); le richieste e il DOM stanno nel modulo cloud dell'app. */
var MCP_APP_ATTIVO=false;
var MCP_OGNI_MS=60000, MCP_RITENTA_MS=5000;
/* i campi di una scena che non sono disegno: annotazioni dell'app (PDF, storico, permessi del link, area di stampa) */
var MCP_ANNOTAZIONI=["_v","shareOpts","printFrame","pdfEsportato","storico"];

/* JSON con le chiavi in ordine: l'ordine delle chiavi non è contenuto (il database e prepareDoc le riordinano) */
function mcpCanon(x){
  return JSON.stringify(x,function(k,v){
    if(v && typeof v==="object" && !Array.isArray(v)){ var o={}; Object.keys(v).sort().forEach(function(kk){ o[kk]=v[kk]; }); return o; }
    return v;
  });
}
/* impronta del DISEGNO di una scena: senza i campi del documento (uguali in ogni scena) e senza le annotazioni */
function mcpImpronta(st, campiDoc){
  var o=JSON.parse(JSON.stringify(st||{}));
  MCP_ANNOTAZIONI.forEach(function(k){ delete o[k]; });
  (campiDoc||[]).forEach(function(k){ delete o[k]; });
  return mcpCanon(o);
}
function mcpCampiDi(st, campiDoc){
  var o={}; (campiDoc||[]).forEach(function(k){ if(st && st[k]!==undefined) o[k]=JSON.parse(JSON.stringify(st[k])); }); return o;
}
function mcpScenaAttiva(doc){
  var vs=(doc&&doc.variants)||[];
  for(var i=0;i<vs.length;i++){ if(vs[i].id===doc.active) return vs[i]; }
  return vs[0]||null;
}
/* PUÒ CONTROLLARE? (niente richieste a scheda nascosta, senza rete, senza account o progetto online, o dove il documento non è «mio») */
function mcpPuoControllare(f){
  f=f||{};
  return !!(f.acceso && f.utente && f.progetto && f.rev && !f.nascosta && !f.offline && !f.altrui && !f.consulenza && !f.editorElemento
    && !f.conflitto && !f.conflittoSchede && !f.bloccatoDoc && !f.planimetriaMancante && !f.cestino && !f.inVolo);
}
/* PUÒ APPLICARE? Il perché di un no: "sospeso" (ci sono modifiche non online: ci pensa la barra del conflitto) oppure
   "occupato" (si sta trascinando, scrivendo o c'è una finestra aperta: si riprova tra poco). "" = sì. */
function mcpPercheNo(f){
  f=f||{};
  if(f.sospeso) return "sospeso";
  if(f.puntatore || f.scrive || f.finestra) return "occupato";
  return "";
}
/* il campo in cui si scrive (il focus su un interruttore o su un pulsante non è «scrivere») */
function mcpStaScrivendo(el){
  if(!el) return false;
  if(el.isContentEditable===true) return true;
  var t=String(el.tagName||"").toUpperCase();
  if(t==="TEXTAREA" || t==="SELECT") return true;
  if(t!=="INPUT") return false;
  return !/^(button|submit|reset|checkbox|radio|range|color|file|image)$/i.test(String(el.type||"text"));
}

/* ===== LA SCENA NON TOCCATA SI RISCRIVE COM'ERA ARRIVATA (4c, rilettura della #588) =====
   Il primo salvataggio riscrive TUTTE le scene normalizzate da prepareDoc: l'annulla di un assistente, che confronta l'impronta
   della scena, la direbbe «toccata» anche se la persona ha solo cambiato la scaletta. `memoria` = {idScena:{norm, raw}}: com'è
   nell'editor appena adottata e com'era sul server. Se il disegno è ancora quello di `norm`, parte `raw`, con sopra SOLO: i campi
   del documento di adesso (uno solo per tutte le scene, il server non li conta) e le annotazioni davvero cambiate. */
function mcpComeArrivate(doc, memoria, campiDoc){
  var campi=campiDoc||[], n=0, out=JSON.parse(JSON.stringify(doc));
  ((out&&out.variants)||[]).forEach(function(v){
    var m=memoria && Object.prototype.hasOwnProperty.call(memoria,v.id) ? memoria[v.id] : null;
    if(!m || !v.state || mcpImpronta(v.state,campi)!==mcpImpronta(m.norm,campi)) return;
    if(m.raw.venue && m.raw.venue._dataUrl && !(m.norm.venue && m.norm.venue._dataUrl)) return;   /* vecchi progetti con l'immagine dentro `data`: non la si rispedisce a ogni salvataggio */
    var st=JSON.parse(JSON.stringify(m.raw));
    function metti(k){ if(v.state[k]===undefined) delete st[k]; else st[k]=v.state[k]; }
    campi.forEach(metti);
    MCP_ANNOTAZIONI.forEach(function(k){ if(mcpCanon(v.state[k])!==mcpCanon(m.norm[k])) metti(k); });
    v.state=st; n++;
  });
  return {doc:out, comeArrivate:n};
}
/* la memoria dopo aver adottato (o spedito) `dati`, che nell'editor è `norm` */
function mcpMemoria(dati, norm){
  var raw={}, m={};
  ((dati&&dati.variants)||[]).forEach(function(v){ if(v && v.state && v.id!=null) raw[String(v.id)]=v.state; });
  ((norm&&norm.variants)||[]).forEach(function(v){ if(Object.prototype.hasOwnProperty.call(raw,v.id)) m[v.id]={norm:v.state, raw:JSON.parse(JSON.stringify(raw[v.id]))}; });
  return m;
}

/* ===== «TIENI LE MIE COME VERSIONE NUOVA» =====
   `mie` e `online` = documenti {active, variants:[{id,name,state}]} già passati da prepareDoc; `base` = l'ultima versione che questa
   scheda sapeva online (stessa forma) o null (dopo una ricarica non si sa). Si parte dal documento ONLINE.
   CAMPI DEL DOCUMENTO e, sulle scene, nome / area di stampa / segno del PDF: confronto a tre, campo per campo. Cambiato solo da me →
   il mio; solo dall'altro → il suo; da entrambi, o senza base → resta l'online e il mio si DICE (`persi`: sta nel punto di ripristino).
   DISEGNO: la scena che ho toccato entra come versione NUOVA (bozza, mai «esportata») con un numero libero; quella che non ho toccato
   resta com'è online (anche se l'altro l'ha tolta); la versione che ho tolto io, intatta online, resta tolta.
   opz: {campiDoc, nuovoId(), numero(variants, alternativa)->n, numeroDi(v,i)->{n}, nomeDiSerie(nome), nomeVersione(n)} */
var MCP_SEGNI=["pdfEsportato","storico"];
/* confronto a tre di un valore: {v: quello da tenere, mio: true se è il mio, perso: true se il mio resta fuori} */
function mcpTre(mio, online, base, conBase){
  if(mcpCanon(mio)===mcpCanon(online)) return {v:online};
  if(conBase && mcpCanon(mio)===mcpCanon(base)) return {v:online};
  if(conBase && mcpCanon(online)===mcpCanon(base)) return {v:mio, mio:true};
  return {v:online, perso:true};
}
function mcpUnisciMie(mie, online, base, opz){
  var campi=opz.campiDoc||[], out=JSON.parse(JSON.stringify((online&&online.variants)||[]));
  var conBase=!!(base && base.variants), baseV={}, docBase={};
  if(conBase){ base.variants.forEach(function(v){ baseV[v.id]=v; }); var ba=mcpScenaAttiva(base); docBase=mcpCampiDi(ba&&ba.state,campi); }
  var am=mcpScenaAttiva(mie), ao=mcpScenaAttiva(online);
  var docMie=mcpCampiDi(am&&am.state,campi), docOnline=mcpCampiDi(ao&&ao.state,campi), doc={}, campiPersi=[], persi=[], cambiati=0, tolte=0;
  campi.forEach(function(k){ var r=mcpTre(docMie[k], docOnline[k], docBase[k], conBase); if(r.v!==undefined) doc[k]=r.v; if(r.perso) campiPersi.push(k); });
  var docCambiati=mcpCanon(doc)!==mcpCanon(docOnline);
  var aggiunte=[], mappa={};
  function perso(cosa){ if(persi.indexOf(cosa)<0) persi.push(cosa); }
  /* nome, area di stampa e segno del PDF sulla scena ONLINE `o` (i segni solo se il disegno è lo stesso: non si dà per consegnato un altro disegno) */
  function annota(m, o, b, stessoDisegno){
    var r=mcpTre(m.name, o.name, b&&b.name, !!b);
    if(r.mio){ o.name=r.v; cambiati++; } else if(r.perso) perso("nome");
    r=mcpTre(m.state.printFrame, o.state.printFrame, b&&b.state.printFrame, !!b);
    if(r.mio){ if(r.v===undefined) delete o.state.printFrame; else o.state.printFrame=JSON.parse(JSON.stringify(r.v)); cambiati++; } else if(r.perso) perso("areaStampa");
    MCP_SEGNI.forEach(function(k){
      var t=mcpTre(m.state[k], o.state[k], b&&b.state[k], !!b);
      if(t.mio && stessoDisegno){ if(t.v===undefined) delete o.state[k]; else o.state[k]=JSON.parse(JSON.stringify(t.v)); cambiati++; }
      else if(t.mio || t.perso) perso("segnoPdf");
    });
  }
  function numeroDi(v,i){ return opz.numeroDi ? opz.numeroDi(v,i).n : mcpNumeroDi(v,i); }
  function alternativa(st){ return String((st&&st.variante)||"").trim().toLowerCase(); }
  function nomeSerie(n){ return opz.nomeDiSerie ? opz.nomeDiSerie(n) : /^(?:Variante|Versione)\s+\d+$/i.test(String(n||"").trim()); }
  function numera(copia, n){ copia.state.versione=n; if(nomeSerie(copia.name)) copia.name=opz.nomeVersione(n); }
  ((mie&&mie.variants)||[]).forEach(function(m, im){
    var o=null; for(var i=0;i<out.length;i++){ if(out[i].id===m.id) o=out[i]; }
    var b=baseV[m.id]||null, imp=mcpImpronta(m.state,campi);
    var disegnoFermo=!!b && mcpImpronta(b.state,campi)===imp;
    if(o){
      var stesso=mcpImpronta(o.state,campi)===imp;
      if(stesso || disegnoFermo){ annota(m, o, b, stesso); mappa[m.id]=o.id; return; }
    } else if(disegnoFermo && m.name===b.name) return;   /* tolta online e io non l'ho toccata: resta tolta */
    var copia=JSON.parse(JSON.stringify(m)), st=copia.state||{};
    copia.state=st;
    if(!o && !b){   /* versione nata qui: entra com'è; se il suo numero è già preso nella sua alternativa ne prende uno libero */
      var mio=numeroDi(m,im), preso=out.some(function(v,i){ return alternativa(v.state)===alternativa(st) && numeroDi(v,i)===mio; });
      if(preso) numera(copia, opz.numero(out, st.variante||""));
      out.push(copia); aggiunte.push({da:m.id, id:copia.id, nuova:true}); mappa[m.id]=copia.id; return;
    }
    var n=opz.numero(out, st.variante||"");
    if(MCP_SEGNI.some(function(k){ return b && mcpCanon(m.state[k])!==mcpCanon(b.state[k]); })) perso("segnoPdf");
    copia.id=opz.nuovoId(); numera(copia, n);
    st.status="bozza"; delete st.statusAt; st.approval={by:"",at:""}; delete st.pdfEsportato; delete st.cosaCambiato; delete st.storico;
    out.push(copia); aggiunte.push({da:m.id, id:copia.id, nuova:false, n:n}); mappa[m.id]=copia.id;
  });
  if(conBase) base.variants.forEach(function(b){   /* quelle che ho tolto io */
    if((mie.variants||[]).some(function(v){ return v.id===b.id; })) return;
    for(var i=0;i<out.length;i++){ if(out[i].id!==b.id) continue;
      var o=out[i], intatta=o.name===b.name && mcpImpronta(o.state,campi)===mcpImpronta(b.state,campi) && MCP_SEGNI.every(function(k){ return mcpCanon(o.state[k])===mcpCanon(b.state[k]); });
      if(intatta && out.length>1){ out.splice(i,1); tolte++; } else perso("versioneTolta");
      return;
    }
  });
  out.forEach(function(v){ if(!v.state) return; campi.forEach(function(k){ delete v.state[k]; if(doc[k]!==undefined) v.state[k]=JSON.parse(JSON.stringify(doc[k])); }); });
  var voluta=(mie && mappa[mie.active]) || (online&&online.active);
  var attiva=out.some(function(v){ return v.id===voluta; }) ? voluta : (out[0]&&out[0].id);
  var salva=!!(aggiunte.length || docCambiati || cambiati || tolte);
  return {active:attiva, variants:out, aggiunte:aggiunte, salva:salva, conBase:conBase, campiPersi:campiPersi, persi:persi,
    niente:!salva && !campiPersi.length && !persi.length};
}
/* il numero di una versione quando l'app non lo dice (prove secche): quello scritto, il «Versione N», la posizione */
function mcpNumeroDi(v, i){
  var x=+(v&&v.state&&v.state.versione), m=/(?:Variante|Versione)\s+(\d+)$/i.exec(String((v&&v.name)||""));
  return x>0 ? x : (m ? +m[1] : (i||0)+1);
}
/* il numero della versione nuova dentro la sua alternativa, sull'elenco dato (`numeroDi` = la regola dell'app: conta anche il «vN» del titolo) */
function mcpNumeroNuovo(variants, alt, numeroDi){
  var chiave=String(alt||"").trim().toLowerCase(), m=0;
  variants.forEach(function(v,i){ var st=(v&&v.state)||{}; if(String(st.variante||"").trim().toLowerCase()===chiave) m=Math.max(m, numeroDi ? numeroDi(v,i).n : mcpNumeroDi(v,i)); });
  return m+1;
}

/* ===== RIPRISTINO DA UN PUNTO DELLA CRONOLOGIA =====
   Stesse regole del ripristino «tutto» del server (0146 § 7): le scene chiuse o già esportate di adesso NON si toccano; le altre
   tornano com'erano nel punto (o spariscono se nel punto non c'erano); quelle che c'erano e ora no tornano in fondo, salvo chiuse o
   esportate. I campi del documento restano quelli di ADESSO. */
function mcpChiusa(st){ var k=st && st.status; return !!k && k!=="bozza"; }
function mcpEsportata(st){
  if(!st) return false;
  if(st.pdfEsportato && typeof st.pdfEsportato==="object") return true;
  return Array.isArray(st.storico) && st.versione!=null && st.storico.some(function(e){ return e && typeof e==="object" && String(e.v)===String(st.versione); });
}
function mcpRipristina(attuale, punto, campiDoc, haLink, opz){
  var campi=campiDoc||[], vars=(attuale&&attuale.variants)||[], pv=(punto&&punto.variants)||[];
  var av=mcpScenaAttiva(attuale), docF=mcpCampiDi(av&&av.state,campi);
  function conDoc(s){ var c=JSON.parse(JSON.stringify(s)); c.state=c.state||{}; campi.forEach(function(k){ delete c.state[k]; if(docF[k]!==undefined) c.state[k]=JSON.parse(JSON.stringify(docF[k])); }); return c; }
  var out=[], saltate=[], bloccate=[], tolte=[], riportate=[], tornate=[];
  /* opz.incerto: dal server non si sa quali scene sono consegnate (link vivo, PDF dell'assistente). Non si riscrive e non si toglie
     NIENTE: ciò che il punto aveva di diverso torna come versione nuova, in bozza. opz: {incerto, nuovoId, numero, nomeDiSerie, nomeVersione} */
  if(opz && opz.incerto){
    var tutte=vars.slice(), mappa={};
    pv.forEach(function(p){
      if(mcpChiusa(p.state)) return;
      var imp=mcpImpronta(p.state,campi), gia=null, stessaId=false;
      tutte.forEach(function(v){ if(v.id===p.id) stessaId=true; if(!gia && mcpImpronta(v.state,campi)===imp) gia=v; });
      if(gia){ mappa[p.id]=gia.id; return; }
      var c=conDoc(p);
      if(stessaId){
        var n=opz.numero(tutte, c.state.variante||"");
        c.id=opz.nuovoId(); c.state.versione=n; if(opz.nomeDiSerie(c.name)) c.name=opz.nomeVersione(n);
        c.state.status="bozza"; delete c.state.statusAt; c.state.approval={by:"",at:""}; delete c.state.pdfEsportato; delete c.state.storico; delete c.state.cosaCambiato;
      }
      tutte.push(c); mappa[p.id]=c.id; riportate.push(c.id);
    });
    var voluta=(punto&&mappa[punto.active])||(attuale&&attuale.active);
    return {active:voluta, variants:tutte, saltate:[], bloccate:[], tolte:[], riportate:riportate, tornate:[], cambia:riportate.length>0};
  }
  vars.forEach(function(v){
    var p=null; pv.forEach(function(x){ if(x.id===v.id) p=x; });
    /* versione consegnata (chiusa, esportata, con un link): non si riporta indietro SUL POSTO, resta com'è; `bloccate` = quelle che il punto avrebbe cambiato */
    if(mcpChiusa(v.state)||mcpEsportata(v.state)||(haLink && haLink(v.id))){ out.push(v); saltate.push(v.id); if(!p || mcpImpronta(p.state,campi)!==mcpImpronta(v.state,campi)) bloccate.push(v.id); return; }
    if(!p){ tolte.push(v.id); return; }
    if(mcpChiusa(p.state)){ out.push(v); saltate.push(v.id); return; }
    out.push(conDoc(p)); tornate.push(v.id);
  });
  pv.forEach(function(p){
    if(vars.some(function(v){ return v.id===p.id; })) return;
    if(mcpChiusa(p.state)||mcpEsportata(p.state)) return;
    out.push(conDoc(p)); riportate.push(p.id);
  });
  var att=punto&&punto.active;
  if(!out.some(function(v){ return v.id===att; })) att=attuale&&attuale.active;
  if(!out.some(function(v){ return v.id===att; })) att=out[0]&&out[0].id;
  var cambia=mcpCanon(out.map(function(v){ return [v.id, mcpImpronta(v.state,campi)]; }))!==mcpCanon(vars.map(function(v){ return [v.id, mcpImpronta(v.state,campi)]; })) || att!==(attuale&&attuale.active);
  return {active:att, variants:out, saltate:saltate, bloccate:bloccate, tolte:tolte, riportate:riportate, tornate:tornate, cambia:cambia};
}

/* ===== CRONOLOGIA: chi ha scritto e cosa è cambiato =====
   Il punto p è lo stato PRIMA di una modifica fatta `quando` da `fonte`. «Dopo» = il punto più recente di quello (o il documento aperto
   per il primo): serve a dire «elementi 40 → 39» quando il riassunto non c'è. Tutto ciò che viene dal server è DATO: chi disegna fa esc(). */
function mcpCronoChi(p, T){
  var a=p && typeof p.applicazione==="string" ? p.applicazione.trim() : "";
  if(a) return a.slice(0,60);
  return p && p.fonte==="app" ? T.editor : T.assistente;
}
function mcpCronoRighe(p, dopo, T){
  var r=(p&&p.riassunto)||{}, ops=Array.isArray(r) ? r : (Array.isArray(r.operazioni) ? r.operazioni : (Array.isArray(r.righe) ? r.righe : []));
  ops=ops.filter(function(x){ return typeof x==="string" && x; });
  if(p && p.tipo==="ripristino") return [T.ripristino];
  if(ops.some(function(x){ return /^annullata la modifica al punto/.test(x); })) return [T.annullamento];
  if(ops.length) return ops.slice(0,4).map(function(x){ return x.slice(0,120); });
  var somma=function(a){ return (a||[]).reduce(function(s,n){ return s+(+n||0); },0); };
  var out=[];
  if(p && dopo){
    var sp=+p.scene||(p.elementi_per_scena||[]).length, sd=+dopo.scene||(dopo.elementi_per_scena||[]).length;
    if(sp && sd && sp!==sd) out.push(T.versioni(sp,sd));
    var ep=somma(p.elementi_per_scena), ed=somma(dopo.elementi_per_scena);
    if(ep!==ed) out.push(T.elementi(ep,ed));
  }
  return out.length ? out : [T.modifica];
}
/* il bottone della riga: «Annulla» solo sull'ultima modifica se l'ha fatta un assistente (non c'è niente dopo da perdere); altrimenti «Ripristina» */
function mcpCronoAzione(p, indice){ return indice===0 && p && p.fonte!=="app" ? "annulla" : "ripristina"; }
