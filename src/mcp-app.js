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
   scheda sapeva online (stessa forma) o null (dopo una ricarica non si sa: allora ogni scena diversa è «mia», per non perderne).
   Si parte dal documento ONLINE e si aggiunge ciò che qui è cambiato: la scena identica non si ripete, quella che ho toccato
   entra come versione NUOVA (bozza, mai «esportata»), quella che non ho toccato resta com'è online (anche se l'altro l'ha
   tolta). I campi del documento (titolo, orari, contatti…) sono uno solo: vincono i miei se li ho cambiati, sennò gli online.
   opz: {campiDoc, nuovoId(), numero(variants, alternativa)->n, nomeVersione(n)} */
function mcpUnisciMie(mie, online, base, opz){
  var campi=opz.campiDoc||[], out=JSON.parse(JSON.stringify((online&&online.variants)||[]));
  var baseImp={}, baseDoc=null;
  if(base && base.variants){ base.variants.forEach(function(v){ baseImp[v.id]=mcpImpronta(v.state,campi); });
    var ba=mcpScenaAttiva(base); baseDoc=ba?mcpCanon(mcpCampiDi(ba.state,campi)):null; }
  var am=mcpScenaAttiva(mie), ao=mcpScenaAttiva(online);
  var docMie=mcpCampiDi(am&&am.state,campi), docOnline=mcpCampiDi(ao&&ao.state,campi);
  var doc=(baseDoc!==null && mcpCanon(docMie)===baseDoc) ? docOnline : docMie;
  var docCambiati=mcpCanon(doc)!==mcpCanon(docOnline);
  var aggiunte=[], mappa={};
  ((mie&&mie.variants)||[]).forEach(function(m){
    var o=null; for(var i=0;i<out.length;i++){ if(out[i].id===m.id) o=out[i]; }
    var imp=mcpImpronta(m.state,campi);
    if(o && mcpImpronta(o.state,campi)===imp){ mappa[m.id]=o.id; return; }
    if(base && base.variants && baseImp[m.id]!==undefined && baseImp[m.id]===imp) return;   /* non l'ho toccata: vale quella online (o la sua rimozione) */
    var copia=JSON.parse(JSON.stringify(m));
    if(!o && !(base && base.variants && baseImp[m.id]!==undefined)){ out.push(copia); aggiunte.push({da:m.id, id:copia.id, nuova:true}); mappa[m.id]=copia.id; return; }
    var st=copia.state||{}, n=opz.numero(out, st.variante||"");
    copia.id=opz.nuovoId();
    st.versione=n; st.status="bozza"; delete st.statusAt; st.approval={by:"",at:""}; delete st.pdfEsportato; delete st.cosaCambiato; delete st.storico;
    copia.name=opz.nomeVersione(n);
    out.push(copia); aggiunte.push({da:m.id, id:copia.id, nuova:false, n:n}); mappa[m.id]=copia.id;
  });
  out.forEach(function(v){ if(!v.state) return; campi.forEach(function(k){ delete v.state[k]; if(doc[k]!==undefined) v.state[k]=JSON.parse(JSON.stringify(doc[k])); }); });
  var attiva=(mie && mappa[mie.active]) || (online&&online.active) || (out[0]&&out[0].id);
  return {active:attiva, variants:out, aggiunte:aggiunte, niente:!aggiunte.length && !docCambiati};
}
/* il numero della versione nuova dentro la sua alternativa, sull'elenco dato (un numero mancante = la posizione, come nella barra) */
function mcpNumeroNuovo(variants, alt){
  var chiave=String(alt||"").trim().toLowerCase(), m=0;
  variants.forEach(function(v,i){ var st=(v&&v.state)||{}; if(String(st.variante||"").trim().toLowerCase()===chiave) m=Math.max(m, +st.versione>0 ? +st.versione : i+1); });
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
function mcpRipristina(attuale, punto, campiDoc, haLink){
  var campi=campiDoc||[], vars=(attuale&&attuale.variants)||[], pv=(punto&&punto.variants)||[];
  var av=mcpScenaAttiva(attuale), docF=mcpCampiDi(av&&av.state,campi);
  function conDoc(s){ var c=JSON.parse(JSON.stringify(s)); c.state=c.state||{}; campi.forEach(function(k){ delete c.state[k]; if(docF[k]!==undefined) c.state[k]=JSON.parse(JSON.stringify(docF[k])); }); return c; }
  var out=[], saltate=[], tolte=[], riportate=[], tornate=[];
  vars.forEach(function(v){
    if(mcpChiusa(v.state)||mcpEsportata(v.state)){ out.push(v); saltate.push(v.id); return; }
    var p=null; pv.forEach(function(x){ if(x.id===v.id) p=x; });
    if(!p){ if(haLink && haLink(v.id)){ out.push(v); saltate.push(v.id); } else tolte.push(v.id); return; }   /* come `versione_condivisa`: una versione con un link non sparisce */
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
  return {active:att, variants:out, saltate:saltate, tolte:tolte, riportate:riportate, tornate:tornate, cambia:cambia};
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
