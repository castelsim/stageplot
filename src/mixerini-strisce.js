/* MIXERINI (L2, 28/12/2026): le strisce di etichette in misura vera, una per mixerino, da ritagliare.
   Le misure della zona etichetta vengono da analisi/2026-12-27_MIXERINI/MISURE_MIXERINI.md (fonti lì). `stima` = non
   viene da un modello ufficiale provato: nell'app e sul foglio si dice di controllare col righello. La larghezza si
   regola a mano (tutto si scala in proporzione). Prima le funzioni pure (test «ST ·»), poi il disegno e il pannello.
   Coordinate in millimetri dall'angolo alto sinistro della striscia. */
var MX_ST_MIN=100, MX_ST_MAX=267;   /* A4 orizzontale meno 15 mm per lato */
function mxStCampioni(passo, casella, gruppo, stacco, w){   /* n tasti a passo fisso, centrati; fra i gruppi un passo diverso */
  var c=[], x=0;
  for(var i=0;i<16;i++){ if(i) x+=(i%gruppo===0 ? stacco : passo); c.push(x); }
  var m=(w-c[15])/2;
  return c.map(function(v){ return [m+v-casella/2, casella]; });
}
function mxStBordi(b){ return b.slice(0,16).map(function(v,i){ return [v, b[i+1]-v]; }); }
function mxStFila(da, celle){ return celle.map(function(c,i){ return {n:da+i, x:c[0], w:c[1]}; }); }
var MX_STRISCE={
  p16hq:{nome:"Behringer P16-HQ", w:228, h:19, stima:true, celle:function(){ return mxStCampioni(13.6,13.6,4,16,228); }},
  p16m:{nome:"Behringer Powerplay P16-M", w:228, h:19, stima:true, celle:function(){ return mxStCampioni(13.6,13,4,16,228); }},   /* altezza e stacco dall'HQ, che Behringer dichiara di ugual forma */
  a16ii:{nome:"Aviom A-16II", w:215.9, h:12.7, stima:false, celle:function(){ return mxStBordi([0,13.93,27.36,40.78,54.21,67.63,81.06,94.49,107.91,121.34,134.76,148.19,161.61,175.04,188.47,201.89,215.9]); }},
  a320:{nome:"Aviom A320", w:222.66, h:12.38, stima:false, celle:function(){ return mxStBordi([0,15.19,28.91,42.62,56.34,70.05,83.76,97.48,110.94,126.19,139.9,153.62,167.33,181.05,194.76,208.13,222.66]); }},
  a360:{nome:"Aviom A360", w:224.73, h:13.12, stima:false, celle:function(){ return mxStBordi([0,15.02,28.99,42.96,56.93,70.9,84.87,98.84,112.82,126.79,140.76,154.73,168.7,182.67,196.64,210.61,224.73]); }},
  a640:{nome:"Aviom A640", w:249.81, h:14.46, stima:true, celle:function(){ return mxStBordi([0,14,27.76,41.87,55.63,69.39,83.5,97.26,111.37,125.13,139.24,153,167.11,180.87,194.62,208.74,221.08]); }},
  a16cs:{nome:"Aviom A-16CS (A-16R)", w:215.9, h:12.7, stima:true, celle:function(){ return mxStBordi([0,13.93,27.36,40.78,54.21,67.63,81.06,94.49,107.91,121.34,134.76,148.19,161.61,175.04,188.47,201.89,215.9]); }},
  me500:{nome:"Allen & Heath ME-500", w:148, h:19, stima:true, file:2},
  me1:{nome:"Allen & Heath ME-1", w:148, h:19, stima:true, file:2},
  m48:{nome:"Roland M-48", w:197.8, h:13.2, stima:true, m48:true}
};
function mxStrisciaGeo(id, larghezza){
  if(!Object.prototype.hasOwnProperty.call(MX_STRISCE, id)) return null;
  var m=MX_STRISCE[id], w=(typeof larghezza==="number" && isFinite(larghezza)) ? Math.max(MX_ST_MIN, Math.min(MX_ST_MAX, larghezza)) : m.w, k=w/m.w, strisce;
  var fila=function(da, celle, y, h){ return mxStFila(da, celle).map(function(c){ return {n:c.n, x:c.x*k, y:y, w:c.w*k, h:h}; }); };
  var otto=function(passo, casella){ return mxStCampioni(passo,casella,16,passo,passo*15+(m.w-passo*7)).slice(0,8); };   /* otto caselle a passo fisso, centrate */
  if(m.file===2) strisce=[{h:m.h, celle:fila(1,otto(19,19),0,m.h/2).concat(fila(9,otto(19,19),m.h/2,m.h/2))}];
  else if(m.m48) strisce=[9,1].map(function(da){ return {h:m.h, celle:fila(da,otto(25,22.8),0,m.h)}; });
  else strisce=[{h:m.h, celle:fila(1,m.celle(),0,m.h)}];
  return strisce.map(function(s){ return {w:w, h:s.h, celle:s.celle}; });
}

/* ── il nome nella casella: a capo, poi la sigla, poi il trattino. Mai tagliato ── */
var MX_SIGLE={batteria:"BATT", chitarra:"CHIT", tastiera:"TAST", tastiere:"TAST", strumenti:"STRUM", sequenze:"SEQ", percussioni:"PERC", direttore:"DIR",
  vocalist:"VOC", ambiente:"AMB", orchestra:"ORCH", acustica:"AC", elettrica:"EL", soliste:"SOL", solisti:"SOL", violini:"VNI", violoncelli:"VC", contrabbasso:"CB"};
function mxStRighe(parole, maxW, maxN, pt, mis, spezza){
  var righe=[], cur="";
  for(var i=0;i<parole.length;i++){
    var p=parole[i];
    if(cur && mis(cur+" "+p, pt)<=maxW){ cur+=" "+p; continue; }
    if(cur){ righe.push(cur); cur=""; }
    if(mis(p, pt)<=maxW){ cur=p; continue; }
    if(!spezza) return null;
    while(mis(p, pt)>maxW){
      var k=p.length-1; while(k>1 && mis(p.slice(0,k)+"-", pt)>maxW) k--;
      if(mis(p.slice(0,k)+"-", pt)>maxW) return null;
      righe.push(p.slice(0,k)+"-"); p=p.slice(k);
    }
    cur=p;
  }
  if(cur) righe.push(cur);
  return righe.length<=maxN ? righe : null;
}
function mxStrisciaTesto(nome, w, h, mis){
  var parole=String(nome==null?"":nome).split(/\s+/).filter(Boolean);
  if(!parole.length) return {righe:[], pt:8};
  var maxW=w-1, alt=h-2.8;
  var prova=function(pp, taglie, spezza){
    for(var i=0;i<taglie.length;i++){
      var pt=taglie[i], r=mxStRighe(pp, maxW, Math.floor(alt/(pt*0.3528*1.05)), pt, mis, spezza);
      if(r) return {righe:r, pt:pt};
    }
    return null;
  };
  var out=prova(parole, [8,7,6,5.5], false); if(out) return out;
  var cambiate=false, corte=parole.map(function(p){
    var s=MX_SIGLE[p.toLowerCase()]; if(!s) return p;
    cambiate=true; return p===p.toUpperCase() ? s : s.charAt(0)+s.slice(1).toLowerCase();
  });
  if(cambiate){ out=prova(corte, [8,7,6,5.5], false); if(out){ out.sigla=true; return out; } }
  out=prova(parole, [6,5.5,5,4.5], true); if(out) return out;
  return {righe:[], pt:4.5, fuori:true};
}

/* ── impaginazione su A4 orizzontale: le strisce di un mixerino restano insieme ── */
var MX_ST_SU=30, MX_ST_GIU=148;
function mxStrisceImpagina(geo, quante){
  var pagine=[[]], y=MX_ST_SU;
  for(var m=0;m<quante;m++){
    var alto=geo.reduce(function(t,s){ return t+4+s.h+2; },-2);
    if(y+alto>MX_ST_GIU && pagine[pagine.length-1].length){ pagine.push([]); y=MX_ST_SU; }
    geo.forEach(function(s){ pagine[pagine.length-1].push({mixer:m, s:s, x:(297-s.w)/2, y:y+4}); y+=4+s.h+2; });
    y+=1;
  }
  return pagine;
}

/* ── il disegno ── */
function mxStrisceDisegna(doc, o){
  var m=MX_STRISCE[o.modello], geo=mxStrisciaGeo(o.modello, o.larghezza), pagine=mxStrisceImpagina(geo, o.quante);
  var mis=function(s,pt){ doc.setFontSize(pt); return doc.getTextWidth(s); };
  var testo=function(s,x,y,pt,grassetto,opz){ doc.setFont("helvetica", grassetto?"bold":"normal"); doc.setFontSize(pt); if(opz) doc.text(s,x,y,opz); else doc.text(s,x,y); };
  var tratto=function(a,b,c,d,sp){ doc.setLineWidth(sp||0.1); doc.line(a,b,c,d); };
  doc.setTextColor(0,0,0); doc.setDrawColor(0,0,0);
  pagine.forEach(function(pezzi, i){
    if(i) doc.addPage("a4","landscape");
    testo([docT("mx.titolo"), o.titolo, m.nome].filter(Boolean).join(" · "), 15, 20, 12, true);
    testo(m.stima ? docT("mx.st.stima") : docT("mx.st.stampa100"), 15, 26, 9, false);
    pezzi.forEach(function(z){
      var x=z.x, y=z.y, w=z.s.w, h=z.s.h, chi=(o.nomi||[])[z.mixer];
      testo([docT("mx.st.mixerino",{n:z.mixer+1, t:o.quante}), chi].filter(Boolean).join(" · "), x, y-1.2, 7, false);
      doc.setLineWidth(0.2); doc.rect(x,y,w,h);                       /* la linea di taglio */
      var fuori=Math.min(3, x-15);
      [y, y+h].forEach(function(v){ if(fuori>0.5){ tratto(x-fuori,v,x-0.6,v,0.15); tratto(x+w+0.6,v,x+w+fuori,v,0.15); } });
      var mezzo=z.s.celle.some(function(c){ return c.y>0; });
      if(mezzo) tratto(x, y+h/2, x+w, y+h/2);
      z.s.celle.forEach(function(c){
        var cx=x+c.x, cy=y+c.y;
        tratto(cx,cy,cx,cy+c.h); tratto(cx+c.w,cy,cx+c.w,cy+c.h);
        testo(String(c.n), cx+c.w/2, cy+2.2, 5, false, {align:"center"});
        doc.setFont("helvetica","bold");
        var t=mxStrisciaTesto(o.tasti[c.n]||"", c.w, c.h, mis), passo=t.pt*0.3528*1.05, su=cy+2.8+Math.max(0,(c.h-2.8-t.righe.length*passo)/2);
        t.righe.forEach(function(r,k){ testo(r, cx+c.w/2, su+passo*(k+0.8), t.pt, true, {align:"center"}); });
      });
    });
    /* il righello: se non misura 10 cm, la stampa è stata ridotta o ingrandita */
    tratto(15,157,115,157,0.2);
    for(var mm=0;mm<=100;mm+=10) tratto(15+mm,157,15+mm,mm%50 ? 154.8 : 154, 0.2);
    testo("0", 15, 160.6, 7, false); testo("10 cm", 115, 160.6, 7, false, {align:"right"});
    testo(docT("mx.st.righello"), 122, 157, 8, false);
  });
  /* l'elenco con i nomi interi: serve al fonico, e garantisce che nessun nome vada perso in una casella stretta */
  var tasti=Object.keys(o.tasti).map(Number).sort(function(a,b){ return a-b; }), y=168, col=0, alta=0;
  tasti.forEach(function(n){
    doc.setFont("helvetica","normal");
    var righe=mxStRighe((n+"  "+o.tasti[n]).split(/\s+/), 62, 99, 8, mis, true)||[String(n)];
    if(y+righe.length*3.4>189){ doc.addPage("a4","landscape"); y=20; col=0; alta=0; }
    righe.forEach(function(r,k){ testo(r, 15+col*67, y+k*3.4, 8, false); });
    alta=Math.max(alta, righe.length);
    if(++col===4){ col=0; y+=alta*3.4+0.6; alta=0; }
  });
}

/* ── nell'app ── */
var MX_ST_CHIAVE="stageplot_v1_strisce";
function mxStLarghezze(){ try{ var x=JSON.parse(localStorage.getItem(MX_ST_CHIAVE)||"null"); return x && typeof x==="object" ? x : {}; }catch(e){ return {}; } }
function mxStrisceOpzioni(s){
  var st=mxDi(s).st||{}, P=mxPalcoAperto(), lista=(P&&P.lista)||[];
  var conta={}; lista.forEach(function(x){ if(MX_STRISCE[x.pm]) conta[x.pm]=(conta[x.pm]||0)+1; });
  var piu=Object.keys(conta).sort(function(a,b){ return conta[b]-conta[a]; })[0], modello=MX_STRISCE[st.modello] ? st.modello : (piu||"p16hq");
  var suoi=lista.filter(function(x){ return x.pm===modello; }); if(!suoi.length) suoi=lista.filter(function(x){ return !x.pm; });
  var larg=mxStLarghezze()[modello];
  return {modello:modello, larghezza:(typeof larg==="number" && larg>=MX_ST_MIN && larg<=MX_ST_MAX) ? larg : MX_STRISCE[modello].w,
    quante:st.quante || suoi.length || 1, nomi:suoi.map(function(x){ return x.nome; }), stima:MX_STRISCE[modello].stima};
}
function mxStrisceApri(){ var s=SC; if(!s) return; var mx=mxDi(s); mx.sel=0; mx.altro=null; mx.st=mx.st||{}; mx.st.aperto=true; mxRidisegna(s); }
function mxStrisceChiudi(){ var s=SC; if(!s) return; mxDi(s).st.aperto=false; mxRidisegna(s); }
function mxStrisceCampo(campo, v){
  var s=SC; if(!s) return; var mx=mxDi(s); mx.st=mx.st||{};
  if(campo==="modello"){ mx.st.modello=v; mx.st.quante=0; }
  else if(campo==="quante"){ var q=parseInt(v,10); mx.st.quante=isFinite(q) ? Math.max(1,Math.min(40,q)) : 0; }
  else if(campo==="larghezza"){
    var n=parseFloat(String(v).replace(",",".")), id=mxStrisceOpzioni(s).modello, tutte=mxStLarghezze();
    if(isFinite(n)) tutte[id]=Math.round(Math.max(MX_ST_MIN,Math.min(MX_ST_MAX,n))*100)/100; else delete tutte[id];
    try{ localStorage.setItem(MX_ST_CHIAVE, JSON.stringify(tutte)); }catch(e){}
  }
  mxRidisegna(s);
}
function mxStrisceHtml(s){
  var o=mxStrisceOpzioni(s);
  var opz=Object.keys(MX_STRISCE).map(function(k){ return '<option value="'+k+'"'+(k===o.modello?" selected":"")+'>'+schedaEsc(MX_STRISCE[k].nome)+'</option>'; }).join("");
  return '<div class="mx-st"><div class="mx-riga"><b>'+schedaEsc(uiT("mx.st.titolo"))+'</b>'+mxBtn("st-chiudi",uiT("scheda.annulla"),"mx-lnk")+'</div>'+
    '<label class="mx-fl"><span>'+schedaEsc(uiT("mx.st.modello"))+'</span><select data-st="modello">'+opz+'</select></label>'+
    '<div class="mx-duo"><label class="mx-fl"><span>'+schedaEsc(uiT("mx.st.larghezza"))+'</span><input type="text" inputmode="decimal" data-st="larghezza" value="'+String(o.larghezza)+'"></label>'+
    '<label class="mx-fl"><span>'+schedaEsc(uiT("mx.st.quante"))+'</span><input type="number" min="1" max="40" inputmode="numeric" data-st="quante" value="'+o.quante+'"></label></div>'+
    (o.stima ? '<p class="mx-stima">'+schedaEsc(uiT("mx.st.stima"))+'</p>' : '')+
    mxBtn("st-pdf",uiT("mx.st.scarica"),"sc-b sc-pri")+'</div>';
}
function mxStrisceScarica(){
  var s=SC; if(!s) return Promise.resolve(false);
  var o=mxStrisceOpzioni(s); o.tasti=mxLeggi(mxTestoVisto()).tasti; o.titolo=s.titolo||"";
  return loadJsPDF().then(function(){
    var doc=new window.jspdf.jsPDF({orientation:"landscape", unit:"mm", format:"a4", compress:true});
    mxStrisceDisegna(doc, o);
    var ora=pdfPieOra(); pdfCredit(doc,{ora:ora, destra:282});
    var g=/^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2})/.exec(ora), quando=g ? g[3]+"-"+g[2]+"-"+g[1]+" "+g[4]+g[5] : "";
    var nome=[uiT("mx.st.file"), o.titolo, quando].filter(Boolean).join(" - ").replace(/[\\\/:*?"<>|]+/g," ").slice(0,120);
    pdfSave(doc, nome+".pdf");
    return true;
  }).catch(function(e){ try{ window.__toast&&window.__toast(uiT("esporta.errore",{msg:(e&&e.message)||String(e)})); }catch(x){} return false; });
}
