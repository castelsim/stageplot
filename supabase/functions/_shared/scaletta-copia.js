// deno-lint-ignore-file no-var -- ES5: la build incolla il file in app.js
/* «Da un altro concerto» — la pulizia della scaletta, UNA SOLA per il tasto dell'app e per `copia_da` dell'MCP (29/12/2026).
   La build incolla questo file in app.js togliendo la riga `export`; la funzione lo importa così com'è. Puro: nessun DOM, nessuna rete.
   Regole: gli id li rifà chi scrive; niente ora assoluta, fonte, scena, «non eseguito»; note private solo se chieste; mai canta_p/parla_p di partenza
   (il nome resta testo, collegato a una persona di arrivo solo se il nome intero coincide con UNA sola); i microfoni calcolati diventano un numero scritto. */

function scalettaNomeChiave(s){ return String(s == null ? "" : s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase(); }

/* `persone` = organico del concerto di ARRIVO. Ritorna {voci, fuori:{ore,note,fonti}, collegati, soloTesto}: nomi diversi, non momenti. */
function scalettaCopiaPulisci(voci, opz){
  var o = opz || {}, per = {}, fuori = { ore: 0, note: 0, fonti: 0 }, si = {}, no = {};
  (Array.isArray(o.persone) ? o.persone : []).forEach(function(p){
    var k = p && scalettaNomeChiave(p.nome);
    if (k && p.id) per[k] = (k in per) ? null : p.id;   /* due con lo stesso nome: nessun collegamento */
  });
  var out = (Array.isArray(voci) ? voci : []).filter(function(v){ return v && typeof v === "object" && !Array.isArray(v); }).slice(0, 200).map(function(v){
    var n = { tipo: v.tipo || "brano", titolo: typeof v.titolo === "string" ? v.titolo : "" };
    ["canta", "parla", "in_scena", "in_scena_nota", "dove", "durata", "note_fonico"].forEach(function(k){ if (typeof v[k] === "string" && v[k].trim()) n[k] = v[k]; });
    if (v.stato === "da_chiarire") n.stato = v.stato;
    if (v.ora) fuori.ore++;
    if (v.fonte) fuori.fonti++;
    if (v.note) { if (o.conNote) n.note = v.note; else fuori.note++; }
    var man = v.microfoni_manuale;
    if (man && typeof man === "object") n.microfoni_manuale = JSON.parse(JSON.stringify(man));
    else if (+v.microfoni > 0) n.microfoni_manuale = { n: Math.min(99, +v.microfoni | 0) };   /* il server accetta 0-99 */
    [["canta", "canta_p"], ["parla", "parla_p"]].forEach(function(c){
      if (!n[c[0]]) return;
      var ids = [];
      n[c[0]].split(/\s*[,;+\/&]\s*|\s+e\s+/).forEach(function(nome){
        var k = scalettaNomeChiave(nome); if (!k) return;
        if (per[k]) { si[k] = 1; if (ids.indexOf(per[k]) < 0) ids.push(per[k]); } else no[k] = 1;
      });
      if (ids.length) n[c[1]] = ids.slice(0, 40);
    });
    return n;
  });
  return { voci: out, fuori: fuori, collegati: Object.keys(si).length, soloTesto: Object.keys(no).length };
}

export { scalettaCopiaPulisci };
