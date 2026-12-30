/* ===== «DA UN ALTRO CONCERTO» (29/12/2026) =====
   Una strada sola per scaletta e mixerini: l'elenco dei MIEI progetti con ricerca, data, luogo e quanto c'è dentro; i più vicini nel tempo in testa.
   Prima le funzioni pure (provate in test/engines.test.mjs), poi il caricamento, l'elenco e la parte della scaletta. Il testo è un DATO: solo dopo schedaEsc. */

function altroPiega(s){ return String(s == null ? "" : s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }
/* quanti brani (e momenti) in una tabella di scaletta scritta a testo, come li conta il server: numero o BIS nella prima cella */
function altroContaTesto(testo){
  var b = 0, m = 0;
  String(testo || "").split("\n").forEach(function(r){
    var c = r.trim(); if(c.charAt(0) !== "|") return;
    c = c.replace(/^\||\|$/g, "").split("|").map(function(x){ return x.trim(); });
    if(c.length < 2 || c.every(function(x){ return /^:?-{2,}:?$/.test(x) || x === ""; })) return;
    if(altroPiega(c[0]) === "n°" && altroPiega(c[1]) === "titolo") return;
    if(c[0].indexOf("⚠") === 0) return;
    m++; if(/^[0-9]+$/.test(c[0]) || /^bis($|[^a-z])/i.test(c[0]) || /\(\s*bis\s*\)\s*$/i.test(c[1])) b++;
  });
  return {brani:b, momenti:m};
}
/* raw = {testi:[{project_id,testo}], spazi:[{project_id,voci}], doc:[{id,att,s,i0,v0,…}]}: per ogni progetto conta la prima fonte che c'è
   (spazio dedicato, testo della scheda, documento), come fa il server quando lo legge. null = non si sa (più alternative di quelle lette). */
function altroConti(sezione, raw){
  var out = {}, mappa = sezione === "mixerini";
  function daVoci(a){ a = Array.isArray(a) ? a : []; return {brani:a.filter(function(v){ return v && (v.tipo === "brano" || v.tipo === "bis" || !v.tipo); }).length, momenti:a.length}; }
  (raw && raw.spazi || []).forEach(function(z){ out[z.project_id] = daVoci(z.voci); });
  (raw && raw.testi || []).forEach(function(z){
    if(out[z.project_id]) return;
    var c = mappa ? {tasti:Object.keys(mxLeggi(z.testo).tasti).length} : altroContaTesto(z.testo);
    if(mappa || c.momenti) out[z.project_id] = c;
  });
  if(!mappa) (raw && raw.doc || []).forEach(function(d){
    if(out[d.id]) return;
    var a = d.s, i = 0, ignota = false;
    if(d.i0){
      while(i < 6 && d["i"+i] && d["i"+i] !== d.att) i++;
      if(i < 6 && d["i"+i]) a = d["v"+i]; else if(d.att && d.i5) ignota = true; else a = d.v0;
    }
    if(ignota) out[d.id] = null; else if(Array.isArray(a) && a.length) out[d.id] = daVoci(a);
  });
  return out;
}
/* righe dell'elenco: senza il progetto aperto; prima quelle con la data più vicina a `rif`, poi quelle senza data dall'ultimo salvataggio */
function altroRighe(progetti, eventi, conti, qui, rif){
  var ev = {}, t = Date.parse(rif);
  (eventi || []).forEach(function(e){ if(e && e.id) ev[e.id] = e; });
  return (progetti || []).filter(function(p){ return p && p.id !== qui; }).map(function(p){
    var e = ev[p.id] || {}, data = /^\d{4}-\d{2}-\d{2}$/.test(e.data || "") ? e.data : "";
    return {id:p.id, titolo:String(p.title || ""), data:data, luogo:String(e.luogo || "").trim().slice(0, 80), agg:String(p.updated_at || ""),
      conta: !conti ? null : (p.id in conti ? conti[p.id] : {brani:0, momenti:0, tasti:0})};
  }).sort(function(a, b){
    if(!!a.data !== !!b.data) return a.data ? -1 : 1;
    if(a.data && !isNaN(t)){ var d = Math.abs(Date.parse(a.data) - t) - Math.abs(Date.parse(b.data) - t); if(d) return d; }
    return a.agg < b.agg ? 1 : a.agg > b.agg ? -1 : 0;
  });
}
/* quanto c'è, in parole; `spento` = non si può scegliere */
function altroQuanto(sezione, c){
  if(!c) return {testo:"", spento:false};
  if(sezione === "mixerini") return c.tasti ? {testo:uiT("mx.tasti", {n:c.tasti}), spento:false} : {testo:uiT("altro.nessunaMappa"), spento:true};
  if(!c.momenti) return {testo:uiT("altro.nessunaScaletta"), spento:true};
  if(!c.brani) return {testo:uiT("altro.momenti", {n:c.momenti}), spento:false};
  return {testo: c.brani === 1 ? uiT("altro.unBrano") : uiT("altro.brani", {n:c.brani}), spento:false};
}
function altroDove(r){ return [r.data ? versioneDataIt(r.data) : "", r.luogo].filter(Boolean).join(" · "); }
function altroTrova(r, q){
  var h = altroPiega([r.titolo, r.luogo, altroDove(r), r.data].join(" "));
  return altroPiega(q).split(/\s+/).every(function(p){ return h.indexOf(p) >= 0; });
}
/* `attr` = l'attributo dei tasti di chi la usa ("data-mx" o "data-da") */
function altroElencoHtml(a, sezione, attr){
  if(!a.righe) return '<p class="sc-vuota">'+schedaEsc(a.errore ? uiT("scheda.serveRete") : uiT("scheda.carico"))+'</p>';
  if(!a.righe.length) return '<p class="sc-vuota">'+schedaEsc(uiT("mx.nessunAltro"))+'</p>';
  return '<input type="search" class="da-cerca" data-da-cerca value="'+schedaEsc(a.q||"")+'" placeholder="'+schedaEsc(uiT("altro.cerca"))+'" aria-label="'+schedaEsc(uiT("altro.cerca"))+'">'+
    '<div class="da-lista">'+a.righe.map(function(r){
      var q = altroQuanto(sezione, r.conta), dove = altroDove(r);
      return '<button type="button" class="da-pr" '+attr+'="scegli" data-id="'+schedaEsc(r.id)+'"'+(q.spento?' disabled':'')+(altroTrova(r, a.q||"")?'':' hidden')+'>'+
        '<b>'+schedaEsc(r.titolo || uiT("mx.senzaTitolo"))+'</b><span>'+schedaEsc(dove)+'</span><i>'+schedaEsc(q.testo)+'</i></button>';
    }).join("")+'</div>';
}
/* la ricerca nasconde le righe senza rifarle: il cursore resta dov'è */
function altroFiltraDom(campo, a){
  if(!a) return; a.q = campo.value;
  var l = campo.parentNode && campo.parentNode.querySelector(".da-lista"); if(!l) return;
  (a.righe||[]).forEach(function(r){ var b = l.querySelector('[data-id="'+r.id+'"]'); if(b) b.hidden = !altroTrova(r, a.q); });
}
/* elenco, date e conteggi. cb(null) = senza rete */
function altroCarica(sezione, qui, cb){
  var C = window.__cloud;
  if(!C || !C.elencoProgetti){ cb(null); return; }
  C.elencoProgetti(function(lista){
    if(!lista){ cb(null); return; }
    (C.eventiMiei || function(f){ f(null); })(function(eventi){
      function fine(raw){ cb(altroRighe(lista, eventi, raw ? altroConti(sezione, raw) : null, qui, (typeof state!=="undefined" && state && state.evDate) || schedaOggi())); }
      if(C.contenutiProgetti) C.contenutiProgetti(sezione, fine); else fine(null);
    });
  });
}
