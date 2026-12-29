/* ===== La scaletta «da un altro concerto»: elenco → anteprima → copia / aggiungi in fondo / sostituisci. La pulizia è di scalettaCopiaPulisci (condivisa con l'MCP). ===== */
var SPZ_ALTRO = null;   /* {id:progetto aperto, righe, errore, q, scelto:{id,titolo,voci,errore}, persone, conNote} */

/* si usa solo sullo spazio dedicato: nel pannello di sempre chi canta e microfoni si perderebbero. Ritorna "" = acceso, "no" = non si mostra, altrimenti il motivo */
function altroScalettaMotivo(){
  var C = window.__cloud, u = null; try{ u = C && C.user && C.user(); }catch(_e){}
  if(!u || document.body.classList.contains("consult-viewer") || window.__projLocked) return "no";
  if(!spzProgetto()) return uiT("altro.salvaPrima");
  if(navigator.onLine === false || (spzAttivo() && SPZ.offline)) return uiT("scheda.serveRete");
  return spzAttivo() && !SPZ.ro ? "" : "no";
}
function altroScalettaRender(){
  var sec = document.getElementById("scalettaSec"), box = document.getElementById("scAltro"), b = document.getElementById("bScAltro"), m = document.getElementById("scAltroMotivo");
  if(!sec || !box || !b) return;
  var motivo = altroScalettaMotivo(), a = SPZ_ALTRO;
  if(a && (motivo || !SPZ || a.id !== SPZ.id)) a = SPZ_ALTRO = null;
  b.hidden = motivo === "no" || !!a; b.disabled = !!motivo;
  if(m){ m.hidden = b.hidden || !motivo; m.textContent = motivo === "no" ? "" : motivo; }
  sec.classList.toggle("da-aperto", !!a); box.hidden = !a;
  if(!a){ box.innerHTML = ""; return; }
  var h = '<div class="da-testa"><b>'+schedaEsc(uiT("mx.altro"))+'</b>'+(a.scelto ? '<button type="button" class="da-lnk da-ind" data-da="indietro">'+schedaEsc(uiT("altro.indietro"))+'</button>' : '')+'<button type="button" class="da-lnk" data-da="chiudi">'+schedaEsc(uiT("scheda.annulla"))+'</button></div>';
  box.innerHTML = h + (a.scelto ? altroScalettaAnteprimaHtml(a) : altroElencoHtml(a, "scaletta", "data-da"));
}
function altroScalettaAnteprimaHtml(a){
  var x = a.scelto, h = '<p class="da-tit">'+schedaEsc(x.titolo || uiT("mx.senzaTitolo"))+(x.dove ? ' <span>'+schedaEsc(x.dove)+'</span>' : '')+'</p>';
  if(x.errore) return h+'<p class="sc-vuota">'+schedaEsc(x.errore)+'</p>';
  if(!x.voci) return h+'<p class="sc-vuota">'+schedaEsc(uiT("scheda.carico"))+'</p>';
  if(!x.voci.length) return h+'<p class="sc-vuota">'+schedaEsc(uiT("altro.nessunaScaletta"))+'</p>';
  var nn = spzNumeri(x.voci);
  h += '<ol class="da-ante">'+x.voci.map(function(v, i){
    var chi = [v.canta || "", v.parla || ""].filter(Boolean).join(" · ");
    var et = spzEtich(v.tipo), tit = v.tipo === "brano" ? (v.titolo || "—") : [et, altroPiega(v.titolo) === altroPiega(et) ? "" : v.titolo].filter(Boolean).join(" · ");
    return '<li class="'+(nn[i] ? "" : "da-mom")+'"><i>'+(nn[i] || "")+'</i><b>'+schedaEsc(tit)+'</b><span>'+schedaEsc(chi)+'</span></li>';
  }).join("")+'</ol>';
  if(x.voci.some(function(v){ return v.note; })) h += '<div class="spz-ck da-ck"><label><input type="checkbox" data-da-note'+(a.conNote ? " checked" : "")+'>'+schedaEsc(uiT("altro.conNote"))+'</label></div>';
  h += '<p class="da-nota">'+schedaEsc(uiT("altro.copiaNota"))+(x.voci.some(function(v){ return v.ora; }) ? " "+schedaEsc(uiT("altro.senzaOrari")) : "")+'</p>';
  function t(az, testo, cls){ return '<button type="button" class="btn'+cls+'" data-da="'+az+'">'+schedaEsc(testo)+'</button>'; }
  return h+'<div class="da-az">'+(spzVociUsabili().length ? t("aggiungi", uiT("altro.aggiungi"), " primary")+t("sostituisci", uiT("altro.sostituisci"), "") : t("sostituisci", uiT("altro.copia"), " primary"))+'</div>';
}
function altroScalettaApri(){
  if(altroScalettaMotivo()) return;
  var S = SPZ, a = SPZ_ALTRO = {id:S.id, righe:null, q:"", scelto:null, persone:[], conNote:false};
  altroScalettaRender();
  altroCarica("scaletta", S.id, function(righe){ if(SPZ_ALTRO !== a) return; a.righe = righe; a.errore = !righe; altroScalettaRender(); });
  if(S.organico) spzRpc("spazio_leggi", {p_id:S.id, p_spazio:"organico"}, function(d){ if(d && Array.isArray(d.persone)) a.persone = d.persone; });
}
function altroScalettaScegli(id){
  var a = SPZ_ALTRO, r = a && (a.righe || []).filter(function(x){ return x.id === id; })[0]; if(!r) return;
  var x = a.scelto = {id:id, titolo:r.titolo, dove:altroDove(r), voci:null};
  altroScalettaRender();
  spzRpc("spazio_leggi", {p_id:id, p_spazio:"scaletta"}, function(d, err){
    if(SPZ_ALTRO !== a || a.scelto !== x) return;
    if(!err && d && d.ok === true && Array.isArray(d.voci)) x.voci = d.voci; else x.errore = schedaErroreTesto(err || "vuota");
    altroScalettaRender();
  });
}
/* «Annulla» rimette i momenti di prima SOLO se la scaletta è ancora quella uscita dalla copia: se nel frattempo è arrivato altro (scritto qui,
   da un altro dispositivo o dall'agente) rimetterli lo cancellerebbe. Allora non fa niente e lo dice; la versione di prima resta nella cronologia. */
function altroScalettaAnnulla(id, prima, dopo){
  var S = SPZ;
  if(!S || S.id !== id || !spzAttivo() || spzSolaLettura() || spzImpronta(S.voci) !== dopo){
    if(window.__toast) window.__toast(uiT("altro.nonAnnullo"), true);
    return false;
  }
  var ci = {}; S.voci.forEach(function(v){ ci[v.id] = 1; });
  /* un id tolto dal server non si riusa: chi non c'è più torna con un id nuovo */
  S.voci = spzClona(prima).map(function(v){ if(!ci[v.id]) v.id = spzNuovoId(); return v; });
  S.aperta = null; spzRender(true); spzProgramma(0);
  return true;
}
/* come = "aggiungi" | "sostituisci". La scrittura è quella di sempre (versione, unione, cronologia); «Annulla» rimette i momenti di prima */
function altroScalettaPrendi(come){
  var S = SPZ, a = SPZ_ALTRO;
  if(!a || !a.scelto || !a.scelto.voci || !spzAttivo() || a.id !== S.id || spzSolaLettura()) return false;
  var pul = scalettaCopiaPulisci(a.scelto.voci, {persone:a.persone, conNote:a.conNote});
  if(!pul.voci.length) return false;
  var nuove = pul.voci.map(function(v){ v.id = spzNuovoId(); return v; });
  var prima = spzClona(S.voci), tenute = come === "sostituisci" ? [] : S.voci.filter(function(v){ return !spzVuota(v); });
  if(tenute.length + nuove.length > 200){ if(window.__toast) window.__toast(uiT("altro.troppi"), true); return false; }
  S.voci = tenute.concat(nuove); S.aperta = null; SPZ_ALTRO = null;
  S.msg = null; S.copiaZitta = true;   /* dopo la copia parla solo «Copiati N brani», non anche «Salvato» */
  spzRender(true); spzProgramma(0);
  var brani = nuove.filter(function(v){ return spzNumerato(v.tipo); }).length;
  var msg = brani === 1 ? uiT("altro.copiatoUno") : uiT("altro.copiati", {n:brani});
  var dopo = spzImpronta(S.voci);
  if(window.__toast) window.__toast(msg, false, {label:uiT("barra.annulla"), run:function(){ altroScalettaAnnulla(S.id, prima, dopo); }});
  return true;
}
(function(){
  var sec = document.getElementById("scalettaSec"); if(!sec) return;
  sec.addEventListener("click", function(e){
    var b = e.target.closest && e.target.closest("#bScAltro, [data-da]"); if(!b || b.disabled) return;
    var az = b.id === "bScAltro" ? "apri" : b.getAttribute("data-da");
    if(az === "apri") altroScalettaApri();
    else if(az === "chiudi"){ SPZ_ALTRO = null; altroScalettaRender(); }
    else if(az === "indietro"){ SPZ_ALTRO.scelto = null; altroScalettaRender(); }
    else if(az === "scegli") altroScalettaScegli(b.getAttribute("data-id"));
    else altroScalettaPrendi(az);
  });
  sec.addEventListener("input", function(e){ var t = e.target; if(t && t.hasAttribute && t.hasAttribute("data-da-cerca")) altroFiltraDom(t, SPZ_ALTRO); });
  sec.addEventListener("change", function(e){ var t = e.target; if(t && t.hasAttribute && t.hasAttribute("data-da-note") && SPZ_ALTRO) SPZ_ALTRO.conNote = t.checked; });
  window.addEventListener("online", altroScalettaRender); window.addEventListener("offline", altroScalettaRender);
})();
