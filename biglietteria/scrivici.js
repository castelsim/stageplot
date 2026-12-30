/* «Scrivici: bug, idee» sulle pagine pubbliche del sito (29/12/2026). Una riga per pagina:
   <script src="/biglietteria/scrivici.js?v=1" defer></script>
   Carica la casella della biglietteria (segnala.js + segnala.css) con i colori propri (scrivici.css): niente app, niente
   librerie. Manda alla stessa submit-feedback, con gli stessi limiti. Sta sotto /biglietteria/ perché il service worker
   quella cartella la lascia sempre alla rete. La CSP della pagina deve avere script-src 'self', style-src 'self' e
   connect-src verso il progetto qui sotto (test/scrivici-pagine.test.mjs). */
(function (w, d) {
  "use strict";
  if (w.SGSito || w.self !== w.top) return;   /* pagina incorniciata: niente */
  w.SGSito = { api: "https://vsodplqkuvnsdiikvmjb.supabase.co" };
  var mancano = 2;
  function js() {
    if (--mancano) return;
    var s = d.createElement("script"); s.src = "/biglietteria/segnala.js?v=3"; d.body.appendChild(s);
  }
  ["segnala.css?v=1", "scrivici.css?v=1"].forEach(function (f) {
    var l = d.createElement("link"); l.rel = "stylesheet"; l.href = "/biglietteria/" + f; l.onload = js; d.head.appendChild(l);
  });
})(window, document);
