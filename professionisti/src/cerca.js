/* «Professionisti in zona» — la ricerca (lotto 3): le regole PURE, senza dati di nessuno. Nessun accesso al DOM, alla rete o al database: lo prova Node.
   Sono la specifica scritta del PROGETTO § 1.4 (gruppi, allargamento, distanze) e del § 4.2 (distanza); la funzione SQL `pro_cerca` (quando si scrive) deve
   dare gli stessi risultati. Qui NON c'è nessuna scheda: chi legge le schede degli altri è un'altra parte del lotto, che aspetta le decisioni di Simone. */
(function (root) {
  "use strict";
  var RAGGI_CERCA = [25, 50, 100, 200];   /* «entro N km» che si possono scegliere; di serie 50 */
  var RAGGIO_DI_SERIE = 50;
  var MAX_LUOGO = 80;                      /* come `state.luogo` dell'editor (testo libero di 80 caratteri) */
  var R_TERRA_KM = 6371;
  /* Distanza in linea d'aria tra due punti (emisenoverso), come la funzione SQL `pro_distanza_km`. */
  function distanzaKm(lat1, lng1, lat2, lng2) {
    var r = Math.PI / 180, dl = (lat2 - lat1) * r, dg = (lng2 - lng1) * r;
    var a = Math.sin(dl / 2) * Math.sin(dl / 2) + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dg / 2) * Math.sin(dg / 2);
    return 2 * R_TERRA_KM * Math.asin(Math.sqrt(Math.min(1, a)));
  }
  /* «a circa 25 km»: il dato è il comune, non la casa → distanze arrotondate a 5 km. */
  function arrotonda5(d) { return Math.round(Math.max(0, d) / 5) * 5; }
  function etichettaDistanza(d) { var k = arrotonda5(d); return k < 5 ? "nello stesso comune o qui accanto" : "a circa " + k + " km"; }
  /* Gruppo di una scheda rispetto alla ricerca (PROGETTO § 1.4): «entro» = d ≤ N e d ≤ raggio del professionista; «lontani» = d > N ma d ≤ raggio suo;
     chi ha la base vicina ma non si sposta fin lì (d > raggio suo) non compare. Raggio nullo = si sposta in tutta Italia. */
  function gruppo(d, n, raggioPro) {
    var arriva = raggioPro == null || d <= raggioPro;
    if (!arriva) return null;
    return d <= n ? "entro" : "lontani";
  }
  /* Raggio successivo da provare quando entro N non c'è nessuno; nullo se si è già a 200. */
  function allarga(n) { for (var i = 0; i < RAGGI_CERCA.length; i++) if (RAGGI_CERCA[i] > n) return RAGGI_CERCA[i]; return null; }
  /* La frase di «mai 0 risultati nudo»: dice cosa è successo, una riga (regola 6). `cosa` = «Nessun rigger», `dove` = «Belluno». */
  function fraseAllargato(cosa, dove, da, a, quanti) {
    return cosa + " entro " + da + " km da " + dove + ". Ho allargato a " + a + " km: " + quanti + ".";
  }
  function fraseSoloPochi() { return "In questa zona siamo ancora pochi. Se lavori nello spettacolo, puoi metterti in elenco."; }
  /* Da «?luogo=…&data=…» (la riga «Professionisti in zona» dell'editor): testo del luogo (al massimo 80 caratteri, senza a capo) e data ISO valida. Mai fidarsi dell'indirizzo. */
  function leggiRichiesta(search) {
    var q; try { q = new URLSearchParams(String(search || "")); } catch (e) { return { luogo: "", data: null }; }
    var luogo = String(q.get("luogo") || "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
    luogo = Array.from(luogo).slice(0, MAX_LUOGO).join("");
    var d = String(q.get("data") || "").trim(), data = null;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
    if (m) { var y = +m[1], mo = +m[2], g = +m[3], t = new Date(Date.UTC(y, mo - 1, g)); if (y >= 2000 && y <= 2100 && t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === g) data = d; }
    return { luogo: luogo, data: data };
  }
  var API = { RAGGI_CERCA: RAGGI_CERCA, RAGGIO_DI_SERIE: RAGGIO_DI_SERIE, MAX_LUOGO: MAX_LUOGO, distanzaKm: distanzaKm, arrotonda5: arrotonda5, etichettaDistanza: etichettaDistanza,
    gruppo: gruppo, allarga: allarga, fraseAllargato: fraseAllargato, fraseSoloPochi: fraseSoloPochi, leggiRichiesta: leggiRichiesta };
  root.PROcerca = API;
  if (typeof module === "object" && module && module.exports) module.exports = API;
})(typeof globalThis !== "undefined" ? globalThis : this);
