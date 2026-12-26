/* TESTI DELL'EDITOR COSTRUITI DAL CODICE (26/12, lotto L6): pannello dell'elemento, finestre e righe scritte dal JS. Stesso schema di
   AVVISI_EN: la frase nasce in italiano e si traduce SOLO quando si scrive a video e solo con l'app in inglese (uiTr). Frase non in
   elenco = resta com'è; i nomi scritti dall'utente passano in $1. Le scritte del markup stanno in i18n/*.json. */
var UI_EN={
  /* catalogo e nomi sul pannello */
  "Prese":"Power outlets", "Rettangolo":"Rectangle", "Cerchio":"Circle", "Freccia":"Arrow", "Linea":"Line", "Solo testo":"Text only",
  "Violini I":"Violins I", "Violini II":"Violins II", "Viole":"Violas", "Violoncelli":"Cellos", "Contrabbassi":"Double basses", "Flauti":"Flutes", "Oboi":"Oboes",
  "Clarinetti":"Clarinets", "Fagotti":"Bassoons", "Corni":"Horns", "Trombe":"Trumpets", "Tromboni":"Trombones", "Tuba":"Tuba", "Arpa":"Harp",
  "Pianoforte":"Piano", "Celesta":"Celesta", "Timpani (set 4)":"Timpani (set of 4)", "Gran cassa":"Bass drum", "Piatti":"Cymbals", "Rullante":"Snare drum",
  "Campane tubolari":"Tubular bells", "Tam-tam":"Tam-tam", "Celli":"Cellos",
  /* organici pronti */
  "Quartetto archi — 2.0.1.1":"String quartet — 2.0.1.1",
  "Quartetto classico: 2 violini, viola e violoncello. Ideale per piccoli palchi o cerimonie.":"Classic quartet: 2 violins, viola and cello. Good for small stages or ceremonies.",
  "Ensemble archi compatto — 2.2.1.1":"Compact string ensemble — 2.2.1.1",
  "Piccolo ensemble archi per palchi ridotti; buona base per eventi cameristici.":"Small string ensemble for tight stages; a good starting point for chamber events.",
  "Orchestra da camera — archi 4.4.3.2.1":"Chamber orchestra — strings 4.4.3.2.1",
  "Camera orchestra: archi piccoli, legni a uno, due corni; patch list a spot/area.":"Chamber orchestra: small string section, woodwinds in ones, two horns; spot/area patch list.",
  "Sinfonica ridotta — archi 6.5.4.3.2":"Reduced symphony orchestra — strings 6.5.4.3.2",
  "Sinfonica ridotta per teatro/piazza: legni a due, ottoni essenziali, arpa e timpani.":"Reduced symphony orchestra for theatre or square: woodwinds in pairs, essential brass, harp and timpani.",
  "Archi 12-12-6-6-4":"Strings 12-12-6-6-4", "Archi 7-6-4-4-2":"Strings 7-6-4-4-2", "Archi 3-3-2-2":"Strings 3-3-2-2", "Archi 1-1-1-1":"Strings 1-1-1-1",
  "Sezione archi di una grande orchestra (taglia dei fogli di convocazione): 12 violini I, 12 violini II, 6 viole, 6 violoncelli, 4 contrabbassi. Nessun fiato.":"String section of a large orchestra: 12 first violins, 12 second violins, 6 violas, 6 cellos, 4 double basses. No winds.",
  "Sezione archi media: 7 violini I, 6 violini II, 4 viole, 4 violoncelli, 2 contrabbassi. Nessun fiato.":"Medium string section: 7 first violins, 6 second violins, 4 violas, 4 cellos, 2 double basses. No winds.",
  "Piccola sezione archi senza contrabbasso: 3 violini I, 3 violini II, 2 viole, 2 violoncelli.":"Small string section without double bass: 3 first violins, 3 second violins, 2 violas, 2 cellos.",
  "Quartetto d'archi, un leggio per sezione.":"String quartet, one music stand per section.",
  "Sinfonica completa — archi 12.10.8.6.4":"Full symphony orchestra — strings 12.10.8.6.4",
  "Organico standard completo. Richiede un palco ampio o l'adattamento automatico del palco.":"Full standard lineup. Needs a large stage or the automatic stage fit.",
  /* colori */
  "Colore testo":"Text colour", "Nero":"Black", "Grigio":"Grey", "Rosso":"Red", "Arancione":"Orange", "Giallo scuro":"Dark yellow", "Verde":"Green", "Blu":"Blue",
  "Viola":"Purple", "Bianco":"White", "Ambra":"Amber", "Argento":"Silver", "Nera":"Black", "Rossa":"Red",
  "Truss in alluminio, il colore di serie":"Aluminium truss, the default colour", "Truss nera verniciata":"Black painted truss",
  "Tendaggio nero, il colore di serie":"Black drape, the default colour", "Tendaggio rosso":"Red drape", "Tendaggio grigio":"Grey drape", "Tendaggio bianco":"White drape",
  "Linea rossa, il colore di serie":"Red line, the default colour", "Linea nera: si legge meglio in stampa in bianco e nero":"Black line: reads better in black-and-white print",
  /* posti, platea, pedana ad arco */
  "I posti non sono ancora numerati.":"Seats are not numbered yet.",
  "Senza numero: è stata aggiunta o copiata dopo la numerazione. Rinumera i posti per dargliene uno.":"No number: it was added or copied after numbering. Renumber the seats to give it one.",
  "Numera tutti i posti…":"Number all seats…", "Rinumera tutti i posti…":"Renumber all seats…",
  "Corda (cm)":"Chord (cm)", "Freccia (cm)":"Rise (cm)", "Corda (ft-in)":"Chord (ft-in)", "Freccia (ft-in)":"Rise (ft-in)", "Canali del dimmer":"Dimmer channels",
  /* elemento personalizzato */
  "Salva come modello":"Save as template", "Aggiorna il modello":"Update the template",
  "Lo trovi poi nel catalogo, fra gli «Elementi di questo progetto».":"You will find it in the catalog, under “Items in this project”.",
  "Non conta nelle liste.":"Not counted in the lists.",
  "Non conta nelle liste: potenza, ingressi e backline si cambiano dal computer con «Modifica elemento».":"Not counted in the lists: set power, inputs and backline on a computer with “Edit item”.",
  "Non conta nelle liste: potenza, ingressi e backline si danno con «Modifica elemento».":"Not counted in the lists: set power, inputs and backline with “Edit item”.",
  /* rack, rete, mixer, modelli */
  "Togli dal rack (torna sul palco)":"Remove from rack (back on stage)", "Vuoto — aggiungi dal palco o crea un apparecchio nuovo.":"Empty — add from the stage or create a new unit.",
  "— aggiungi apparecchio —":"— add unit —", "Dal palco":"From the stage", "Nuovo":"New",
  "Nessuna tratta di rete (attiva il cablaggio con mixer e stage box digitali).":"No network runs (turn on cabling with a digital mixer and stage boxes).",
  "niente Dante":"no Dante", "Elettrico":"Power", "Rete / Dante":"Network / Dante",
  "Usa misura e dati di scheda":"Use size and data from the spec sheet", "Usa questo modello":"Use this model", "Cambiano anche peso e consumo nelle liste.":"Weight and power draw in the lists change too.",
  /* guide, account, punti di ripristino, funzioni */
  "Guide per questo punto":"Guides for this step (in Italian)",
  "Accedi per salvare i tuoi stage plot online e ritrovarli da qualsiasi dispositivo. Il login è facoltativo: il tool funziona anche senza.":"Sign in to save your stage plots online and find them on any device. Signing in is optional: the tool works without it.",
  "Accedi con Google":"Sign in with Google", "Accedendo accetti la":"By signing in you accept the", "Punti di ripristino…":"Restore points…",
  "Nessun punto di ripristino.":"No restore points.", "Ripristina":"Restore", "Elimina il punto di ripristino":"Delete the restore point",
  "Per questo palco non c'è niente di ipotizzato da controllare":"There is nothing assumed to check on this stage",
  "Funzioni avanzate":"Advanced features",
  "stageplot.it parte con l'essenziale: palco, pedane, musicisti ed esportazione. Qui accendi il resto, quando ti serve. La scelta resta salvata":"stageplot.it starts with the essentials: stage, risers, musicians and export. Turn on the rest here, when you need it. Your choice is saved",
  "su questo dispositivo":"on this device", "su questo dispositivo (accedi per ritrovarla ovunque)":"on this device (sign in to have it everywhere)",
  "Abilita tutte le funzioni":"Turn on all features", "Oppure scegli solo quelle che ti servono:":"Or pick only the ones you need:",
  "Connessioni":"Connections", "I pallini sugli elementi, per collegarli":"The dots on items, to connect them",
  "Liste tecniche":"Technical lists", "Input, Output, elettrico, monitoraggio, luci":"Input, output, power, monitoring, lighting",
  "Opzioni complete dell'elemento":"Full item options", "Microfono, ascolto, installazione, dettagli tecnici":"Microphone, monitoring, installation, technical details",
  "Esporta avanzato":"Advanced export", "Pagine tecniche, area di stampa, scala, intestazione":"Technical pages, print area, scale, header",
  "Controllo tecnico":"Technical check", "Il richiamo agli aspetti tecnici da definire":"The reminder about technical points still to define",
  "· sul computer":"· on a computer",
  "Accendere una funzione la mostra: cablaggio ed elettrico si accendono ancora progetto per progetto, dalle liste.":"Turning a feature on shows it: cabling and power are still enabled project by project, from the lists.",
  "Accendi":"Turn on", "Accendo le funzioni che il progetto usa":"Turn on the features this project uses", "Non ora":"Not now",
  "Vuoi vedere cavi e corrente?":"Want to see cables and power?", "Mostra":"Show",
  "Aggiungo io una stage box e un quadro e traccio i collegamenti":"I add a stage box and a distro and draw the connections",
  "Aggiungo io una stage box e traccio i collegamenti":"I add a stage box and draw the connections",
  "Aggiungo io un quadro e traccio i collegamenti":"I add a distro and draw the connections",
  "Aggiungi almeno un brano":"Add at least one song", "Scarica o condividi la sola scaletta in PDF":"Download or share just the setlist as PDF"
};
/* con pezzi variabili: [frase intera, inglese] */
var UI_EN_RE=[
  [/^(.+) ×2 \+ leggio$/, function(m,a){ return uiTr(a)+" ×2 + music stand"; }],
  [/^(\d+) archi \+ (\d+) leggi[oi]$/, "$1 strings + $2 music stand"],
  [/^(\d+) post[oi] · (\d+) fil[ae] × (\d+) · (.+) di sedie$/, "$1 seats · $2 rows × $3 · $4 of chairs"],
  [/^Corda e freccia sono quelle dell'arco esterno \(freccia al massimo mezza corda: (.+?)\)\. Spessore: da 0 \(pedana piena\) a (.+?)\.( Ingombro vero (.+?) × (.+?)(\.|: la fascia sporge di (.+?) oltre la corda\.))?$/,
    function(m,a,b,c,w,d,e,s){ return "Chord and rise refer to the outer arc (rise at most half the chord: "+a+"). Depth: from 0 (solid riser) to "+b+"."+(c ? " True footprint "+w+" × "+d+(s ? ": the band extends "+s+" beyond the chord." : ".") : ""); }],
  [/^Viene da «(.+)», fra gli «Elementi di questo progetto» nel catalogo\.$/, "From “$1”, under “Items in this project” in the catalog."],
  [/^(\d+) ingress[oi] (linea|microfono)$/, function(m,n,t){ return n+" "+(t==="linea"?"line":"mic")+(n==="1"?" input":" inputs"); }],
  [/^(\d+)\/(\d+)U occupate · (\d+)U libere(  ⚠ rack troppo piccolo)?$/, function(m,a,b,c,d){ return a+"/"+b+"U used · "+c+"U free"+(d?"  ⚠ rack too small":""); }],
  [/^(\d+) apparecchi( · .+)?$/, function(m,n,r){ return n+(n==="1"?" unit":" units")+(r||""); }],
  [/^(\d+) ingressi mic\/line$/, "$1 mic/line inputs"],
  [/^(\d+) uscite$/, "$1 outputs"],
  [/^Misura di scheda (.+) \(qui (.+)\)\.$/, "Spec sheet size $1 (here $2)."],
  [/^Questo progetto usa (.+) \(spente\)$/, function(m,a){ return "This project uses "+a.split(/ e |, /).map(uiTr).join(" and ")+" (turned off)"; }]
];
function uiTr(s){
  if(typeof I18N==="undefined" || I18N.lang!=="en" || !s) return s;
  var k=String(s).trim(); if(!k) return s;
  if(UI_EN.hasOwnProperty(k)) return String(s).replace(k, UI_EN[k]);
  if(k.indexOf(" + ")>0 && k.split(" + ").every(function(p){ return UI_EN.hasOwnProperty(p); })) return k.split(" + ").map(function(p){ return UI_EN[p]; }).join(" + ");
  for(var i=0;i<UI_EN_RE.length;i++) if(UI_EN_RE[i][0].test(k)) return String(s).replace(k, k.replace(UI_EN_RE[i][0], UI_EN_RE[i][1]));
  return s;
}
