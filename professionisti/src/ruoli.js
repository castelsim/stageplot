/* «Professionisti in zona» — elenchi chiusi (lotto 2). Gli stessi codici dei vincoli della migrazione 0097 (pro_ruoli_chk,
   pro_generi_chk) e di `orc_instruments` (migrazione 0042): un test (test/professionisti.test.mjs) li confronta con i file SQL.
   Parole da fornitori di servizi (PROGETTO § 2.7): mai «offerte di lavoro», «candidati», «curriculum». */
(function (root) {
  "use strict";
  var RUOLI = [
    ["fonico_sala", "Fonico di sala (FOH)"], ["fonico_palco", "Fonico di palco"], ["luci", "Tecnico luci"], ["video", "Tecnico video / LED"],
    ["backliner", "Backliner"], ["stage_manager", "Stage manager"], ["dir_produzione", "Direttore di produzione"], ["rigger", "Rigger"],
    ["aiuto_palco", "Aiuto palco"], ["dj", "DJ"], ["musicista", "Musicista"], ["service", "Service / noleggio"]
  ];
  var GENERI = [
    ["commerciale", "Commerciale"], ["house_elettronica", "House ed elettronica"], ["revival", "Revival ’70-’80-’90"], ["latino", "Latino"],
    ["rock_indie", "Rock e indie"], ["hiphop_rnb", "Hip hop e R&B"], ["lounge", "Lounge e aperitivo"], ["liscio", "Liscio e ballo"],
    ["matrimoni", "Matrimoni"], ["feste_aziendali", "Feste aziendali"]
  ];
  /* i 51 strumenti di Orchestre, nell'ordine della famiglia */
  var STRUMENTI = [
    ["violino", "Violino"], ["viola", "Viola"], ["violoncello", "Violoncello"], ["contrabbasso", "Contrabbasso"], ["arpa", "Arpa"],
    ["flauto", "Flauto"], ["ottavino", "Ottavino"], ["oboe", "Oboe"], ["corno_inglese", "Corno inglese"], ["clarinetto", "Clarinetto"],
    ["clarinetto_basso", "Clarinetto basso"], ["fagotto", "Fagotto"], ["controfagotto", "Controfagotto"], ["sax_soprano", "Sax soprano"],
    ["sax_alto", "Sax alto"], ["sax_tenore", "Sax tenore"], ["sax_baritono", "Sax baritono"], ["corno", "Corno"], ["tromba", "Tromba"],
    ["trombone", "Trombone"], ["trombone_basso", "Trombone basso"], ["tuba", "Tuba"], ["eufonio", "Eufonio"], ["timpani", "Timpani"],
    ["percussioni", "Percussioni"], ["batteria", "Batteria"], ["glockenspiel", "Glockenspiel"], ["xilofono", "Xilofono"], ["vibrafono", "Vibrafono"],
    ["marimba", "Marimba"], ["pianoforte", "Pianoforte"], ["tastiere", "Tastiere"], ["organo_hammond", "Organo Hammond"], ["celesta", "Celesta"],
    ["clavicembalo", "Clavicembalo"], ["fisarmonica", "Fisarmonica"], ["chitarra_classica", "Chitarra classica"], ["chitarra_acustica", "Chitarra acustica"],
    ["chitarra_elettrica", "Chitarra elettrica"], ["basso_elettrico", "Basso elettrico"], ["mandolino", "Mandolino"], ["soprano", "Soprano"],
    ["mezzosoprano", "Mezzosoprano"], ["contralto", "Contralto"], ["tenore", "Tenore"], ["baritono", "Baritono"], ["basso_voce", "Basso (voce)"],
    ["cantante", "Cantante"], ["corista", "Corista"], ["direttore", "Direttore"], ["maestro_del_coro", "Maestro del coro"]
  ];
  var RAGGI = [[25, "25 km"], [50, "50 km"], [100, "100 km"], [200, "200 km"], [null, "Tutta Italia"]];
  var RAGGIO_DI_SERIE = 100;
  var MAX_RUOLI = 3, MAX_STRUMENTI = 3, MAX_GENERI = 3, MAX_DESCRIZIONE = 280, MAX_LINK = 200;
  /* versione del testo del consenso: «bozza» finché Simone non approva informativa e regole (L2_TESTI_LEGALI_BOZZA.md) */
  var CONSENSO_VERSIONE = "2026-12-bozza";

  function nome(elenco, codice) { for (var i = 0; i < elenco.length; i++) if (elenco[i][0] === codice) return elenco[i][1]; return codice; }
  var API = { RUOLI: RUOLI, GENERI: GENERI, STRUMENTI: STRUMENTI, RAGGI: RAGGI, RAGGIO_DI_SERIE: RAGGIO_DI_SERIE, MAX_RUOLI: MAX_RUOLI, MAX_STRUMENTI: MAX_STRUMENTI,
    MAX_GENERI: MAX_GENERI, MAX_DESCRIZIONE: MAX_DESCRIZIONE, MAX_LINK: MAX_LINK, CONSENSO_VERSIONE: CONSENSO_VERSIONE, nome: nome };
  root.PROruoli = API;
  if (typeof module === "object" && module && module.exports) module.exports = API;
})(typeof globalThis !== "undefined" ? globalThis : this);
