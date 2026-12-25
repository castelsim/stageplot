/* LE SEZIONI DELLA SCHEDA EVENTO: UNA fonte sola (N12_sem_5, 25/12/2026).
   Elenco ordinato (= ordine della cartellina cartacea), nome italiano, colonne fisse delle sezioni a tabella, forma della maschera dei telefoni.
   Chi lo legge:
   - l'app (`SCHEDA_SEZIONI`, `SCHEDA_NOMI`, `SCHEDA_COLONNE`) e `src/scheda-pdf.js`: questo file è iniettato inline dal build (voce INJECTIONS di build.mjs);
   - il server MCP: `node build.mjs` ne scrive la copia `supabase/functions/_shared/scheda-sezioni.json` (controllata da `--check`) e `_shared/mcp-sezioni.ts` costruisce da lì i testi;
   - il database: `sch_ordine`, `sch_nome`, `sch_colonne`, `sch_maschera` (migrazioni 0116/0117) NON si toccano; il banco SQL (`supabase/tests/scheda/sezioni-sql.mjs`) confronta le loro risposte con questo JSON;
   - il Worker (`workers/mcp-proxy/src/render.js`, `SEZIONI_SCHEDA`): copia dichiarata, confrontata con il JSON da un test.
   Sezione nuova o colonna nuova: si cambia QUI e nell'SQL (nuova migrazione); i test dicono se qualcosa è rimasto indietro.
   Il valore SCHEDA_DEF deve restare JSON puro (niente funzioni): il build lo valuta e lo scrive com'è. */
var SCHEDA_DEF={
  sezioni:[
    {chiave:"info",nome:"Info evento",accettaNote:true,en:"Info evento"},
    {chiave:"convocazioni",nome:"Convocazioni e orari",colonne:["Ora","Cosa","Chi","Dove","Nota"],accettaNote:false,en:"Convocazioni e orari, a table"},
    {chiave:"organico",nome:"Organico",colonne:["Ruolo","Nome","Note"],accettaNote:false,en:"Organico, a table {colonne}",enSenzaSpazi:"Organico: who plays what, a table {colonne}"},
    {chiave:"logistica",nome:"Logistica",accettaNote:true},
    {chiave:"pasti",nome:"Pasti",accettaNote:true},
    {chiave:"scaletta",nome:"Scaletta",colonne:["N°","Titolo","Chi canta","Note"],accettaNote:false,en:"a table"},
    {chiave:"mixerini",nome:"Mixerini personal",nomeApp:"Mixerini",colonne:["Musicista","Canali","Nomi"],accettaNote:false,en:"Mixerini personal, a table"},
    {chiave:"note",nome:"Note",accettaNote:true},
    {chiave:"post_concerto",nome:"Post-concerto",accettaNote:true,en:"Post-concerto"}
  ],
  /* il database oscura i telefoni («+39 345 1234567» → «••• 4567»): `forma` è ciò che produce `sch_maschera`; `togli` è come il PDF li toglie dalle stampe (flag `gi`) */
  maschera:{forma:"•{3} \\d{4}",togli:"[,;]?\\s*(?:(?:tel|telefono|cell|cellulare)\\.?\\s*)?•{3}\\s*\\d{4}",flag:"gi"}
};
var SCHEDA_SEZIONI=SCHEDA_DEF.sezioni.map(function(s){ return s.chiave; });   /* ordine della cartellina cartacea */
var SCHEDA_NOMI=(function(){ var o={}; SCHEDA_DEF.sezioni.forEach(function(s){ o[s.chiave]=s.nomeApp||s.nome; }); return o; })();   /* nome nel pannello (il database e MCP dicono «nome») */
var SCHEDA_COLONNE=(function(){ var o={}; SCHEDA_DEF.sezioni.forEach(function(s){ if(s.colonne) o[s.chiave]=s.colonne.slice(); }); return o; })();
var SCHEDA_RE_MASCHERA=new RegExp(SCHEDA_DEF.maschera.togli,SCHEDA_DEF.maschera.flag);   /* con flag g: usarla solo in replace (lastIndex si azzera da solo) */
