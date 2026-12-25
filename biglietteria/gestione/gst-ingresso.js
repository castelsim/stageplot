/* Biglietteria — «INGRESSO» dal telefono (25/12/2026, fase 1): la sera dello spettacolo, l'elenco delle prenotazioni per
   cognome con ricerca (cognome, codice, posto) e una spunta «arrivato» per prenotazione, con il contatore presenti/attesi.
   Le spunte stanno SOLO su questo telefono (localStorage, una voce per spettacolo) e contengono SOLO gli id delle
   prenotazioni: nessun nome, nessuna email. Non partono per la rete: due telefoni all'ingresso non si vedono (fase
   successiva, con il database). Le parti pure sono esportate per i test in Node. */
(function (root) {
  "use strict";
  var nodo = typeof module === "object" && module && module.exports;
  var G = root.GST || (nodo ? require("./gst.js") : null);
  var PP = typeof root.piantaPostiModulo === "function" ? root.piantaPostiModulo() : (nodo ? require("../pianta-posti.js") : null);
  var PREFISSO = "bgl-ingresso:";

  function attive(lista) { return (lista || []).filter(function (p) { return p.stato === "attiva"; }); }
  /* solo le prenotazioni attive (chi ha disdetto non si aspetta), per cognome; la ricerca ignora accenti e maiuscole e guarda
     cognome, nome, codice e posti scritti come sulla lista («B 2») */
  function elencoIngresso(lista, filtro) {
    var q = G.bglSenzaAccenti(filtro);
    return attive(lista).sort(function (a, b) {
      return G.bglCmp((a.cognome || "") + " " + (a.nome || ""), (b.cognome || "") + " " + (b.nome || ""));
    }).filter(function (p) {
      return !q || G.bglSenzaAccenti([p.nome, p.cognome, p.codice, PP.bglPostiNomi(p.posti)].join(" ")).indexOf(q) >= 0;
    });
  }
  /* presenti e attesi si contano in PERSONE (posti), non in prenotazioni: all'ingresso conta quante ne sono entrate.
     Le spunte di prenotazioni disdette nel frattempo non contano. */
  function contatori(lista, spunte) {
    var s = {}; (spunte || []).forEach(function (id) { s[id] = true; });
    var c = { attesi: 0, presenti: 0, prenotazioni: 0, arrivate: 0 };
    attive(lista).forEach(function (p) {
      var n = (p.posti || []).length; c.attesi += n; c.prenotazioni++;
      if (s[p.id]) { c.presenti += n; c.arrivate++; }
    });
    return c;
  }
  function conSpunta(spunte, id, si) {
    var o = (spunte || []).filter(function (x) { return x !== id; });
    if (si) o.push(id);
    return o;
  }
  /* dal contenuto salvato: solo stringhe, niente doppioni (una voce rovinata non rompe la pagina) */
  function pulisci(x) {
    var visti = {}, o = [];
    (Array.isArray(x) ? x : []).forEach(function (id) { if (typeof id === "string" && id.length <= 64 && !visti[id]) { visti[id] = 1; o.push(id); } });
    return o;
  }
  function chiave(eventoId) { return PREFISSO + eventoId; }
  function leggi(eventoId, mem) {
    try { var m = mem || root.localStorage; return pulisci(JSON.parse(m.getItem(chiave(eventoId)) || "[]")); } catch (e) { return []; }
  }
  function scrivi(eventoId, ids, mem) {
    try { var m = mem || root.localStorage; if (!ids.length) m.removeItem(chiave(eventoId)); else m.setItem(chiave(eventoId), JSON.stringify(pulisci(ids))); return true; }
    catch (e) { return false; }
  }
  var PURO = { elencoIngresso: elencoIngresso, contatori: contatori, conSpunta: conSpunta, pulisci: pulisci, chiave: chiave, leggi: leggi, scrivi: scrivi };
  if (nodo) { module.exports = PURO; return; }
  var A = G && G.app; if (!A) return;
  G.ingresso = PURO;
  var BGL = root.BGL, esc = BGL.esc, S = { id: null, dati: null, filtro: "", spunte: [], seq: 0, salvabile: true };

  A.registra("ingresso", { disegna: function (q) { S.filtro = ""; carica(q.get("id")); } });

  function carica(id) {
    S.id = id; var mio = ++S.seq;
    A.corpo('<p class="carico" role="status">Carico le prenotazioni…</p>');
    return G.api.prenotati(id).then(function (r) {
      if (mio !== S.seq) return;
      if (!r.ok) return A.corpo('<section class="gst-centro"><h1>Ingresso</h1><p>' + esc(G.messaggio(r)) + '</p><p><a href="?" data-az="tutti">← I miei spettacoli</a></p></section>');
      S.dati = r; S.spunte = leggi(id); disegna();
    });
  }
  function riga(p, fatta) {
    return '<li class="gst-ing-riga' + (fatta ? " fatta" : "") + '"><label><input type="checkbox" data-ing="' + esc(p.id) + '"' + (fatta ? " checked" : "") + ">" +
      '<span class="gst-ing-chi"><b>' + esc(G.bglNomeCompleto(p)) + '</b><span class="gst-aiuto">' + esc(PP.bglPostiNomi(p.posti)) + " · " + esc(p.codice || "") +
      '</span></span><span class="gst-ing-n">' + (p.posti || []).length + "</span></label></li>";
  }
  function disegna() {
    var ev = S.dati.evento;
    document.title = "Ingresso — " + ev.titolo;
    A.corpo('<section class="gst-scheda gst-ingresso"><p class="ev-marchio"><a href="?v=scheda&id=' + esc(ev.id) + '" data-az="apri" data-id="' + esc(ev.id) + '">← ' + esc(ev.titolo) + "</a></p>" +
      "<h1>Ingresso</h1>" +
      '<p class="gst-ing-cont" id="gst-ing-cont" role="status" aria-live="polite"></p>' +
      '<input type="search" id="gst-ing-filtro" class="gst-filtro-in" placeholder="Cognome, codice o posto" aria-label="Cerca fra le prenotazioni" autocomplete="off" value="' + esc(S.filtro) + '">' +
      '<ul class="gst-ing-elenco" id="gst-ing-elenco"></ul>' +
      '<p class="gst-aiuto">Le spunte restano su questo telefono (nessun nome viene salvato, solo la spunta) e non si vedono sugli altri telefoni.</p>' +
      '<div class="gst-azioni gst-fondo"><button type="button" class="btn piccolo" data-az="ing-aggiorna">Aggiorna</button> ' +
      '<button type="button" class="btn piccolo pericolo" data-az="ing-azzera">Azzera le spunte</button></div></section>');
    document.getElementById("gst-ing-filtro").addEventListener("input", function (e) { S.filtro = e.target.value; elenco(); });
    document.getElementById("gst-ing-elenco").addEventListener("change", function (e) {
      var id = e.target && e.target.getAttribute && e.target.getAttribute("data-ing"); if (!id) return;
      S.spunte = conSpunta(S.spunte, id, e.target.checked);
      if (!scrivi(S.id, S.spunte) && S.salvabile) { S.salvabile = false; A.avviso("Su questo telefono le spunte non si possono salvare: restano finché la pagina è aperta.", "err"); }
      elenco();
    });
    elenco();
  }
  function elenco() {
    var D = S.dati, l = elencoIngresso(D.prenotazioni, S.filtro), c = contatori(D.prenotazioni, S.spunte), fatte = {};
    S.spunte.forEach(function (id) { fatte[id] = true; });
    document.getElementById("gst-ing-cont").innerHTML = "<b>" + c.presenti + "</b> su " + c.attesi + (c.attesi === 1 ? " persona" : " persone") + " arrivate";
    var ul = document.getElementById("gst-ing-elenco"), y = window.scrollY;
    ul.innerHTML = l.length ? l.map(function (p) { return riga(p, !!fatte[p.id]); }).join("")
      : '<li class="gst-vuoto">' + (c.prenotazioni ? "Nessuna prenotazione corrisponde." : "Nessuna prenotazione attiva.") + "</li>";
    window.scrollTo(0, y);
  }
  A.azione("ingresso", function (el) { A.vai("ingresso", { id: el.getAttribute("data-id") }); });
  A.azione("ing-aggiorna", function () {
    var mio = ++S.seq;
    G.api.prenotati(S.id).then(function (r) {
      if (mio !== S.seq) return;
      if (!r.ok) return A.avviso(G.messaggio(r), "err");
      S.dati = r; elenco(); A.avviso("Aggiornato");
    });
  });
  A.azione("ing-azzera", function () {
    A.conferma({ titolo: "Azzerare le spunte?", testo: "Si tolgono tutte le spunte «arrivato» su questo telefono. Le prenotazioni non cambiano.", si: "Azzera", pericolo: true }).then(function (si) {
      if (!si) return;
      S.spunte = []; scrivi(S.id, []); elenco(); A.avviso("Spunte azzerate");
    });
  });
})(typeof globalThis !== "undefined" ? globalThis : this);
