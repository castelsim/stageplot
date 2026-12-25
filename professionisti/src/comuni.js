/* «Professionisti in zona» — i comuni (lotto 2). `comuni.json` (7.894 righe, ~450 KB) si carica SOLO quando serve: alla prima digitazione
   nel campo «Comune di base» o quando c'è già una scheda da mostrare. Formato di ogni riga: [istat, nome, sigla provincia, regione, lat, lng].
   Il testo cercato si confronta senza maiuscole, accenti e apostrofi, così «forli», «Forlì» e «forlì» sono la stessa cosa. */
(function (root) {
  "use strict";
  function norma(t) {
    return String(t == null ? "" : t).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[’']/g, " ").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  }
  /* Da elenco grezzo a indice: righe pronte + mappa per codice. */
  function indice(righe) {
    var l = (righe || []).map(function (r) { return { istat: r[0], nome: r[1], prov: r[2], regione: r[3], n: norma(r[1]) }; });
    var m = {}; l.forEach(function (c) { m[c.istat] = c; });
    return { lista: l, perIstat: m };
  }
  /* Suggerimenti: prima chi INIZIA con il testo, poi chi lo contiene (a inizio parola), ordinati per nome; al massimo `max`.
     Nessuna ricerca sotto 2 caratteri (7.894 voci non si elencano). */
  function cerca(ind, testo, max) {
    var q = norma(testo), out = [], dopo = [];
    max = max || 8;
    if (q.length < 2) return [];
    for (var i = 0; i < ind.lista.length; i++) {
      var c = ind.lista[i];
      if (c.n.indexOf(q) === 0) out.push(c);
      else if (c.n.indexOf(" " + q) >= 0) dopo.push(c);
    }
    out.sort(function (a, b) { return a.n.length - b.n.length || (a.nome < b.nome ? -1 : 1); });
    return out.concat(dopo).slice(0, max);
  }
  function etichetta(c) { return c ? c.nome + " (" + c.prov + ")" : ""; }
  /* Riconosce il comune dentro un testo libero (il «luogo» di un progetto, p.es. «Villa Rossi, Bassano del Grappa»). Pura: non tocca niente,
     non scrive il progetto. Regole (PROGETTO § 1.4, lotto 3):
       · conta un nome che compare come PAROLA INTERA (o parole intere di fila): «Padova» sì, «Padovana» no;
       · un nome contenuto in un nome più lungo trovato nello stesso testo non conta («Bassano» dentro «Bassano del Grappa»);
       · due comuni diversi nel testo («Treviso, Villorba») = non si sceglie: si chiede;
       · omonimi (stesso nome, province diverse): se nel testo c'è la sigla di UNO solo («Calliano TN», «Calliano (TN)») si risolve, altrimenti si chiede.
     Ritorna { stato: "uno" | "piu" | "nessuno", comune, comuni }: `comune` solo se «uno»; `comuni` = le scelte per «Quale comune?» (al massimo 8;
     con «nessuno», i suggerimenti per prefisso dell'intero testo, se ce ne sono). */
  function riconosci(ind, testo) {
    var raw = String(testo == null ? "" : testo), t = " " + norma(raw) + " ";
    if (t.trim().length < 3) return { stato: "nessuno", comune: null, comuni: [] };
    var trovati = [];
    for (var i = 0; i < ind.lista.length; i++) { var c = ind.lista[i]; if (c.n.length >= 3 && t.indexOf(" " + c.n + " ") >= 0) trovati.push(c); }
    var nomi = [];
    trovati.forEach(function (c) { if (nomi.indexOf(c.n) < 0) nomi.push(c.n); });
    nomi = nomi.filter(function (n) { return !nomi.some(function (m) { return m !== n && (" " + m + " ").indexOf(" " + n + " ") >= 0; }); });
    if (!nomi.length) return { stato: "nessuno", comune: null, comuni: cerca(ind, raw, 8) };
    var scelte = trovati.filter(function (c) { return nomi.indexOf(c.n) >= 0; });
    scelte.sort(function (a, b) { return a.nome < b.nome ? -1 : a.nome > b.nome ? 1 : a.prov < b.prov ? -1 : 1; });
    if (nomi.length === 1 && scelte.length > 1) {
      /* sigle SOLO se isolate (maiuscole, non dentro una parola: «Co» di «Comune» non conta) o tra parentesi */
      var sigle = [], re = /(^|[^A-Za-z])([A-Z]{2})(?=[^A-Za-z]|$)|\(\s*([A-Za-z]{2})\s*\)/g, mm;
      while ((mm = re.exec(raw))) sigle.push((mm[2] || mm[3]).toUpperCase());
      var perSigla = scelte.filter(function (c) { return sigle.indexOf(c.prov) >= 0; });
      if (perSigla.length === 1) scelte = perSigla;
    }
    if (nomi.length === 1 && scelte.length === 1) return { stato: "uno", comune: scelte[0], comuni: scelte };
    return { stato: "piu", comune: null, comuni: scelte.slice(0, 8) };
  }
  var promessa = null;
  function carica(url) {
    if (promessa) return promessa;
    promessa = fetch(url || "/professionisti/comuni.json", { credentials: "omit" }).then(function (r) {
      if (!r.ok) throw new Error("comuni " + r.status);
      return r.json();
    }).then(indice).then(null, function (e) { promessa = null; throw e; });
    return promessa;
  }
  var API = { norma: norma, indice: indice, cerca: cerca, etichetta: etichetta, riconosci: riconosci, carica: carica };
  root.PROcomuni = API;
  if (typeof module === "object" && module && module.exports) module.exports = API;
})(typeof globalThis !== "undefined" ? globalThis : this);
