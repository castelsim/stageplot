/* ============ I18N (lotto L2, 30/11/2026): i testi dell'interfaccia in più lingue, UNA modifica sola ============
   Fonte unica: i18n/it.json (l'italiano). Le altre lingue sono file con le STESSE chiavi: i18n/en.json, …
   Una chiave che manca in una lingua mostra l'italiano (mai un campo vuoto) e il test i18n la segnala.

   Tre strade, un solo catalogo:
   1. HTML: nel template si scrive ⟦chiave⟧ al posto del testo (anche dentro title, aria-label, placeholder, alt).
      Il build mette l'italiano preso da it.json e segna l'elemento (data-t, data-t-title…). Qui sotto, in italiano
      NON si tocca niente (zero lavoro per chi usa l'app oggi); in un'altra lingua i testi si sostituiscono, e
      l'italiano originale resta memorizzato per tornare indietro.
   2. JS, interfaccia: uiT(«chiave», {n: 3}) → testo nella lingua dell'app.
   3. JS, documento (PDF, liste): docT(«chiave», …) → stessa cosa nella lingua del DOCUMENTO (docLingua()).
   Perché uiT/docT e non t/td (L3.0, 06/12/2026): «t» è già una variabile locale in 380 funzioni del bundle; una chiamata t(«…») dentro una di
   quelle darebbe «t is not a function» solo su quel percorso. uiT e docT non sono dichiarati da nessun'altra parte (lo controlla il test).
   Plurali: chiave_one / chiave_other (altre categorie secondo Intl.PluralRules) con segnaposto {n}; segnaposto {nome}.
   Mai chiavi costruite a pezzi (uiT(«a.»+x)): il test cerca ogni chiave scritta per intero, tra virgolette.

   Lingua dell'app: con ?lang=en (inglese, si ricorda: vedi più sotto) o ?lang=xx (pseudo-lingua: ogni testo diventa «[Ŝàlvà~~~]», più
   lungo del 35 %, per vedere subito cosa non è estratto e cosa trabocca; non si ricorda mai). Nessun selettore, nessun rilevamento dal
   browser: sono L3.5. La lingua dell'app è una preferenza della persona, MAI nel progetto (docLang resta quella del documento). */
var I18N_BUILD=/*__I18N_BUILD__*/{};
var I18N={lang:"it", dict:{it:(I18N_BUILD.it||{})}, caricando:{}, orig:(typeof WeakMap==="function"?new WeakMap():null)};

/* Pseudo-lingua: lettere accentate, testo più lungo del 35 %, segnaposto {x}, tag e &entità intatti */
function i18nPseudo(s){
  var m={a:"à",b:"ƀ",c:"ç",d:"ď",e:"é",f:"ƒ",g:"ĝ",h:"ĥ",i:"î",j:"ĵ",k:"ķ",l:"ļ",n:"ñ",o:"ö",p:"ƥ",q:"ǫ",r:"ŕ",s:"š",t:"ţ",u:"ü",v:"ṽ",w:"ŵ",x:"ẋ",y:"ý",z:"ž"};
  var out=String(s).replace(/(\{[A-Za-z0-9_]+\}|<[^>]*>|&[a-z#0-9]+;)|([A-Za-z])/g,function(x,tieni,l){
    if(tieni) return tieni;
    var u=l.toLowerCase(), r=m[u]||l; return l===u ? r : r.toUpperCase();
  });
  var extra=Math.ceil(String(s).length*0.35), tilde="";
  for(var i=0;i<extra;i++) tilde+="~";
  return "["+out+tilde+"]";
}
/* categoria di plurale (one / other / …) della lingua; la pseudo-lingua segue l'italiano */
function i18nCat(lang,n){
  try{ return new Intl.PluralRules(lang==="xx"?"it":lang).select(n); }catch(e){ return n===1?"one":"other"; }
}
/* il testo grezzo di una chiave in una lingua (con plurale se c'è {n}); null = non c'è */
function i18nCerca(lang,key,p){
  var d=I18N.dict[lang]; if(!d) return null;
  if(p && typeof p.n==="number"){
    var s=d[key+"_"+i18nCat(lang,p.n)];
    if(s==null) s=d[key+"_other"];
    if(s!=null) return s;
  }
  return d[key]==null ? null : d[key];
}
/* segnaposto {nome} → valore (un segnaposto senza valore resta com'è: si vede, non si perde) */
function i18nSostituisci(s,p){
  if(!p) return s;
  return String(s).replace(/\{([A-Za-z0-9_]+)\}/g,function(m,k){ return p[k]!=null ? String(p[k]) : m; });
}
/* il testo di una chiave nella lingua data: lingua → italiano → la chiave stessa (si nota subito) */
function i18nTesto(lang,key,p){
  var s=null;
  if(lang!=="it" && lang!=="xx") s=i18nCerca(lang,key,p);
  if(s==null){ s=i18nCerca("it",key,p); if(s!=null && lang==="xx") s=i18nPseudo(s); }
  if(s==null) return key;
  return i18nSostituisci(s,p);
}
/* con l'app in inglese il separatore decimale è il punto (26/12). Solo davanti a un'unità di misura o a «×»: i nomi scritti dall'utente
   dentro la frase («Sala 2,5») restano com'erano. Solo scritte a video: il documento ha le sue regole (documento-estero.js). */
function uiDecimali(s){
  if(typeof I18N==="undefined" || I18N.lang!=="en" || typeof s!=="string") return s;
  return s.replace(/(\d),(\d{1,3})(?=\s?(?:m²|mm²|m|cm|kW|kVA|A|kg|t|%|MB|dB|pt)(?![A-Za-zÀ-ÿ])|\s?[×x]\s?\d)/g,"$1.$2");
}
function uiT(key,p){ return uiDecimali(i18nTesto(I18N.lang,key,p)); }
function docT(key,p){ return i18nTesto((typeof docLingua==="function") ? docLingua() : "it", key, p); }

/* scarica una lingua (una volta sola); il file è /i18n/<lingua>.json, nel precache del service worker */
function i18nCarica(lang){
  if(lang==="it" || lang==="xx" || I18N.dict[lang]) return Promise.resolve();
  if(!I18N.caricando[lang]){
    I18N.caricando[lang]=fetch("/i18n/"+lang+".json",{credentials:"same-origin"}).then(function(r){
      if(!r.ok) throw new Error("i18n "+r.status);
      return r.json();
    }).then(function(d){ I18N.dict[lang]=d; }).catch(function(){ I18N.caricando[lang]=null; });
  }
  return I18N.caricando[lang];
}
/* i testi dell'HTML: gli slot sono il testo dell'elemento (data-t) e gli attributi (data-t-title, …) */
var I18N_SLOT_ATTR=["title","aria-label","placeholder","alt"];
function i18nNodoTesto(el){
  for(var c=el.firstChild; c; c=c.nextSibling){ if(c.nodeType===3 && /\S/.test(c.nodeValue)) return c; }
  return null;
}
function i18nDaSlot(lang,key,it){
  if(lang==="it") return it;
  var s=(lang==="xx") ? i18nPseudo(it) : i18nCerca(lang,key);
  return s==null ? it : s;
}
function i18nApplica(root){
  var lang=I18N.lang, rad=root||document;
  var els=rad.querySelectorAll("[data-t],[data-t-title],[data-t-aria-label],[data-t-placeholder],[data-t-alt]");
  for(var i=0;i<els.length;i++){
    var el=els[i], o=I18N.orig ? I18N.orig.get(el) : null;
    if(!o){ o={}; if(I18N.orig) I18N.orig.set(el,o); }
    var kt=el.getAttribute("data-t");
    if(kt){
      var nodo=i18nNodoTesto(el);
      if(nodo){
        var v=nodo.nodeValue, m=/^(\s*)([\s\S]*?)(\s*)$/.exec(v);
        /* primo passaggio, o il JS ha riscritto il testo dopo di noi: quello di adesso è il nuovo «italiano» di partenza */
        if(!o.t || o.t.w==null || o.t.lead+o.t.w+o.t.trail!==v) o.t={lead:m[1], it:m[2], trail:m[3], w:null};
        var nv=i18nDaSlot(lang,kt,o.t.it);
        nodo.nodeValue=o.t.lead+nv+o.t.trail; o.t.w=nv;
      }
    }
    for(var j=0;j<I18N_SLOT_ATTR.length;j++){
      var a=I18N_SLOT_ATTR[j], ka=el.getAttribute("data-t-"+a);
      if(!ka) continue;
      var cur=el.getAttribute(a);
      if(cur==null) continue;                                /* il JS ha tolto l'attributo: non lo si rimette */
      if(!o[a] || o[a].w!==cur) o[a]={it:cur, w:null};       /* il JS l'ha cambiato dopo di noi: vale il suo */
      var na=i18nDaSlot(lang,ka,o[a].it);
      el.setAttribute(a,na); o[a].w=na;
    }
  }
}
/* cambia la lingua dell'app (scarica il file, poi riscrive i testi dell'HTML). Chiamata dal selettore (L4). */
function i18nImposta(lang){
  var ok=(lang==="it" || lang==="xx" || (I18N_BUILD.lingue||[]).indexOf(lang)>-1);
  if(!ok) lang="it";
  return i18nCarica(lang).then(function(){
    I18N.lang=(lang==="it" || lang==="xx" || I18N.dict[lang]) ? lang : "it";
    try{ document.documentElement.lang=(I18N.lang==="xx" ? "it" : I18N.lang); }catch(e){}
    i18nApplica();
    try{ if(typeof i18nLinguaCambiata==="function") i18nLinguaCambiata(); }catch(e){}   /* palco, badge e Esporta seguono l'app se il progetto non ha scelto */
  });
}
/* La lingua scelta si ricorda (L3.0, 06/12/2026): localStorage["sp_lang"] è una preferenza della PERSONA su questo browser, mai del progetto.
   Ordine all'avvio: ?lang= dell'URL → sp_lang → italiano. ?lang=en la salva; ?lang=it la cancella; ?lang=xx (pseudo) non si salva mai.
   Una lingua che non c'è in lingue.json o il cui file non si scarica = italiano, e la chiave si cancella. localStorage sempre in try/catch
   (Safari privato, sandbox): senza, l'app resta com'è, in italiano. */
function i18nRicorda(lang){
  try{
    if(lang==="it") localStorage.removeItem("sp_lang");
    else if(lang!=="xx") localStorage.setItem("sp_lang",lang);
  }catch(e){}
}
/* avvio: in italiano senza ?lang= e senza sp_lang (tutti gli utenti di oggi) non succede NIENTE, nemmeno una lettura del DOM. */
(function(){
  var l="it", dalUrl=false;
  try{ var m=/[?&]lang=([a-z]{2})(?:&|#|$)/.exec(location.search); if(m){ l=m[1]; dalUrl=true; } }catch(e){}
  if(!dalUrl){
    var salvata=null;
    try{ salvata=localStorage.getItem("sp_lang"); }catch(e){}
    if(salvata==null) return;                            /* nessuna scelta: italiano, e non si tocca niente */
    l=salvata;
  }
  var nota=((l==="xx" && dalUrl) || (I18N_BUILD.lingue||[]).indexOf(l)>-1);   /* «xx» vale solo dall'URL: nello storage non si accende */
  if(l==="it" || !nota){                                 /* italiano scelto, o lingua che non c'è (anche una chiave vecchia o sporca) */
    i18nRicorda("it");
    return;
  }
  if(l==="xx") I18N.lang="xx";                           /* senza file: subito, così anche i testi costruiti da JS partono in pseudo */
  var vai=function(){
    i18nImposta(l).then(function(){
      if(l!=="xx") i18nRicorda(I18N.lang===l ? l : "it");  /* il file non è arrivato: italiano e chiave cancellata */
    });
  };
  if(document.readyState==="loading") document.addEventListener("DOMContentLoaded",vai); else vai();
})();
