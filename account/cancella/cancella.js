/* Cancella il tuo account (/account/cancella/). Parte pura esportata per le prove in Node, parte browser sotto.
   Le decisioni stanno nel database (migrazione 0165): qui si mostra, si scarica, si chiede e si annulla. */
(function (root) {
  "use strict";
  var API_PROD = "https://vsodplqkuvnsdiikvmjb.supabase.co";
  /* La stessa anon key dell'editor: è pubblica per costruzione (la RLS e i grant decidono cosa si può fare). */
  var ANON_PROD = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZzb2RwbHFrdXZuc2RpaWt2bWpiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODI2MTkyNjksImV4cCI6MjA5ODE5NTI2OX0.rZmZSvOnrNY3cC2JQ8XnbMTKIfjP5WmtbCtQ6l8zPrc";
  var QUI = "/account/cancella/";

  /* In produzione sempre il server vero: ?api= e ?anon= valgono solo da localhost (prove sullo stack locale). */
  function configura(hostname, search) {
    var cfg = { api: API_PROD, anon: ANON_PROD, locale: false };
    if (hostname !== "localhost" && hostname !== "127.0.0.1") return cfg;
    cfg.locale = true;
    var q = new URLSearchParams(search || "");
    var api = (q.get("api") || "").replace(/\/+$/, "");
    if (/^https?:\/\/[A-Za-z0-9.\-]+(:\d{1,5})?$/.test(api)) cfg.api = api;
    var anon = q.get("anon") || "";
    if (/^[A-Za-z0-9._\-]{1,2000}$/.test(anon)) cfg.anon = anon;
    return cfg;
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
    });
  }
  function giorno(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    return new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Rome" }).format(d);
  }
  function quanti(n, uno, tanti) { return n + " " + (n === 1 ? uno : tanti); }

  /** Le righe «nel tuo account ci sono…», solo quelle con qualcosa dentro. */
  function righeRiepilogo(r) {
    r = r || {};
    var v = [];
    function riga(n, uno, tanti) { if (n > 0) v.push(quanti(n, uno, tanti)); }
    riga(r.progetti, "progetto", "progetti");
    riga(r.cestino, "progetto nel Cestino", "progetti nel Cestino");
    riga(r.inventari, "inventario", "inventari");
    riga(r.spettacoli, "spettacolo in biglietteria", "spettacoli in biglietteria");
    riga(r.orchestre_sole, "orchestra solo tua (si cancella intera)", "orchestre solo tue (si cancellano intere)");
    riga(r.orchestre_altrui, "orchestra di altri (ne esci)", "orchestre di altri (ne esci)");
    return v;
  }
  function righeAttenzione(r) {
    r = r || {};
    var v = [];
    if (r.condivisi_dati > 0) v.push(quanti(r.condivisi_dati, "persona vede", "persone vedono") + " concerti che hai condiviso: non li vedranno più.");
    if (r.inventari_persone > 0) v.push(quanti(r.inventari_persone, "persona usa i tuoi inventari", "persone usano i tuoi inventari") + ": si cancellano anche per loro, registri compresi.");
    if (r.condivisi_ricevuti > 0) v.push("Non vedrai più " + quanti(r.condivisi_ricevuti, "concerto che altri hanno", "concerti che altri hanno") + " condiviso con te.");
    if (r.prenotazioni > 0) v.push(quanti(r.prenotazioni, "tua prenotazione futura sarà disdetta.", "tue prenotazioni future saranno disdette."));
    if (r.consulenze_pagate > 0) v.push("Hai una consulenza pagata: il suo link smette di funzionare. Restano solo i dati del pagamento.");
    return v;
  }
  function frasiBlocco(b) {
    return (Array.isArray(b) ? b : []).map(function (x) {
      if (x && x.tipo === "spettacolo") {
        return "Lo spettacolo «" + x.nome + "» del " + giorno(x.quando) + " ha persone prenotate. Aspetta che sia passato, oppure eliminalo dalla biglietteria (le prenotazioni si cancellano con lui e non parte nessuna mail: avvisa tu chi ha prenotato).";
      }
      if (x && x.tipo === "richieste") return "L'orchestra «" + x.nome + "» ha ricevuto richieste da altre persone: prima di cancellare scrivi a info@stageplot.it.";
      if (x && x.tipo === "orchestra") return "Nell'orchestra «" + x.nome + "» ci sono altre persone e sei l'unico proprietario: rendi proprietario qualcun altro, poi torna qui.";
      if (x && x.tipo === "candidature") return "Nell'orchestra «" + x.nome + "» ci sono candidature ancora da valutare: rispondi o archiviale, poi potrai cancellare.";
      if (x && x.tipo === "convocati") return "Nell'orchestra «" + x.nome + "» ci sono musicisti convocati per date future: annulla le convocazioni (e avvisali) oppure aspetta che le date siano passate.";
      if (x && x.tipo === "preventivo") return "Hai una richiesta a cui «" + x.nome + "» ha già risposto con un preventivo o un evento: per cancellare scrivi a info@stageplot.it.";
      return "C'è qualcosa da sistemare prima: scrivi a info@stageplot.it.";
    });
  }
  var ERRORI = {
    spenta: "La cancellazione da qui non è ancora disponibile: scrivi a info@stageplot.it dall'indirizzo con cui accedi.",
    parola: "Scrivi CANCELLA, tutto maiuscolo, per confermare.",
    accedi_di_nuovo: "Per sicurezza serve un accesso fatto da poco. Entra di nuovo con Google, poi conferma.",
    in_corso: "La cancellazione è già cominciata: non si può più cambiare.",
    bloccata: "Prima c'è qualcosa da sistemare.",
    non_autenticato: "L'accesso è scaduto: entra di nuovo con Google."
  };
  function frasiErrore(codice) { return ERRORI[codice] || "Non ha funzionato. Riprova fra poco; se continua, scrivi a info@stageplot.it."; }

  /* ---- un archivio ZIP senza compressione, scritto qui: nessuna libreria ---- */
  var TAVOLA = null;
  function crc32(b) {
    if (!TAVOLA) {
      TAVOLA = [];
      for (var n = 0; n < 256; n++) {
        var c = n;
        for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        TAVOLA[n] = c >>> 0;
      }
    }
    var x = 0xffffffff;
    for (var i = 0; i < b.length; i++) x = TAVOLA[(x ^ b[i]) & 255] ^ (x >>> 8);
    return (x ^ 0xffffffff) >>> 0;
  }
  function zip(file, quando) {
    var enc = new TextEncoder(), d = quando || new Date();
    var ora = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    var data = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    var parti = [], indice = [], posto = 0;
    function blocco(campi) {
      var lungo = campi.reduce(function (s, c) { return s + c[0]; }, 0), a = new Uint8Array(lungo), v = new DataView(a.buffer), p = 0;
      campi.forEach(function (c) { if (c[0] === 2) v.setUint16(p, c[1], true); else v.setUint32(p, c[1] >>> 0, true); p += c[0]; });
      return a;
    }
    file.forEach(function (f) {
      var nome = enc.encode(f.nome), corpo = enc.encode(f.testo), crc = crc32(corpo);
      var testa = blocco([[4, 0x04034b50], [2, 20], [2, 0x0800], [2, 0], [2, ora], [2, data], [4, crc], [4, corpo.length], [4, corpo.length], [2, nome.length], [2, 0]]);
      parti.push(testa, nome, corpo);
      indice.push(blocco([[4, 0x02014b50], [2, 20], [2, 20], [2, 0x0800], [2, 0], [2, ora], [2, data], [4, crc], [4, corpo.length], [4, corpo.length],
        [2, nome.length], [2, 0], [2, 0], [2, 0], [2, 0], [4, 0], [4, posto]]), nome);
      posto += testa.length + nome.length + corpo.length;
    });
    var lungoIndice = indice.reduce(function (s, a) { return s + a.length; }, 0);
    var fine = blocco([[4, 0x06054b50], [2, 0], [2, 0], [2, file.length], [2, file.length], [4, lungoIndice], [4, posto], [2, 0]]);
    var tutto = parti.concat(indice, [fine]), a = new Uint8Array(tutto.reduce(function (s, x) { return s + x.length; }, 0)), p = 0;
    tutto.forEach(function (x) { a.set(x, p); p += x.length; });
    return a;
  }
  function nomeFile(titolo, n) {
    var t = String(titolo || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9 _-]+/g, " ").trim().replace(/\s+/g, "_").slice(0, 50);
    return ("00" + n).slice(-3) + "_" + (t || "senza_titolo") + ".json";
  }
  var LEGGIMI = "I tuoi lavori di stageplot.it\n\n" +
    "progetti/  un file per progetto: si riapre dall'editor di stageplot.it (serve un accesso).\n" +
    "schede/    orari, organico, scaletta, note e logistica di ogni progetto.\n" +
    "account.json  rubrica, collaboratori salvati, proposte mandate, inventario, programmi di sala, spettacoli.\n\n" +
    "Non ci sono: immagini caricate, locandine, profilo da musicista e curriculum, prenotazioni. Se ti servono, prendili prima.\n" +
    "I PDF si fanno dall'editor: se ti servono, esportali prima di cancellare l'account.\n";

  /** L'elenco dei file dell'archivio, dall'indice del database e da un progetto alla volta. */
  function raccogli(indice, progetto, avanti) {
    var mancano = (indice && indice.mancano) || [];
    var file = [{ nome: "LEGGIMI.txt", testo: LEGGIMI + (mancano.length ? "\nATTENZIONE: manca una parte (" + mancano.join(", ") + "). Prima di cancellare l'account scrivi a info@stageplot.it.\n" : "") }];
    var elenco = (indice && indice.progetti) || [];
    var conto = {};
    Object.keys(indice || {}).forEach(function (k) { if (k !== "ok" && k !== "progetti") conto[k] = indice[k]; });
    file.push({ nome: "account.json", testo: JSON.stringify(conto, null, 1) });
    return elenco.reduce(function (catena, p, i) {
      return catena.then(function () {
        if (avanti) avanti(i + 1, elenco.length);
        return progetto(p.id).then(function (d) {
          if (!d || d.ok !== true) throw new Error("progetto");
          var nome = nomeFile(d.titolo, i + 1);
          file.push({ nome: "progetti/" + nome, testo: JSON.stringify({ data: d.data, venue_image: d.venue_image }) });
          var scheda = { titolo: d.titolo, nel_cestino: d.cestino, schede: d.stageplot_schede, sezioni: d.stageplot_scheda_sezioni, spazi: d.stageplot_spazi };
          file.push({ nome: "schede/" + nome, testo: JSON.stringify(scheda, null, 1) });
        });
      });
    }, Promise.resolve()).then(function () { return file; });
  }

  /** Modifiche dell'editor, in questo browser, non ancora arrivate online. */
  function lavoroNonSalvato(storage) {
    try {
      var o = JSON.parse((storage && storage.getItem("stageplot_v1")) || "null");
      return !!(o && o._local && o._local.cloudPending === true);
    } catch (e) { return false; }
  }

  var CA = { API_PROD: API_PROD, ANON_PROD: ANON_PROD, QUI: QUI, configura: configura, esc: esc, giorno: giorno, righeRiepilogo: righeRiepilogo,
    righeAttenzione: righeAttenzione, frasiBlocco: frasiBlocco, frasiErrore: frasiErrore, crc32: crc32, zip: zip, nomeFile: nomeFile,
    raccogli: raccogli, lavoroNonSalvato: lavoroNonSalvato };
  if (typeof module === "object" && module && module.exports) module.exports = CA;
  if (!root.document) return;

  /* ---- browser ---- */
  var ACC = root.BGLAccesso, cfg = configura(location.hostname, location.search), area = document.getElementById("ca-azione");
  var email = "";

  function disegna(html) { area.innerHTML = html; }
  function su(id, fn) { var el = document.getElementById(id); if (el) el.addEventListener("click", fn); }
  function rpc(fn, args) {
    return ACC.rpcGrezza(cfg, fn, args).then(function (r) {
      if (r.error) {
        var e = new Error(r.error.message || "rpc");
        e.manca = r.error.code === "PGRST202";   /* la migrazione non è ancora online */
        throw e;
      }
      return r.data;
    });
  }
  function chiSei() {
    return "<p class=\"chi\">Sei dentro come <strong>" + esc(email) + "</strong>. <button type=\"button\" class=\"lnk\" id=\"ca-esci\">Esci</button></p>";
  }
  function legaEsci() { su("ca-esci", function () { ACC.esci(cfg).then(avvia); }); }
  function fuori(messaggio) {
    disegna((messaggio ? "<p class=\"errore\">" + esc(messaggio) + "</p>" : "") +
      "<p>Entra con lo stesso account Google che usi su stageplot.it.</p><p><button type=\"button\" class=\"btn primario\" id=\"ca-entra\">Entra con Google</button></p>");
    su("ca-entra", function () { ACC.accedi(cfg, QUI); });
  }
  function riprova(messaggio) {
    disegna("<p class=\"errore\">" + esc(messaggio) + "</p><p><button type=\"button\" class=\"btn\" id=\"ca-riprova\">Riprova</button></p>");
    su("ca-riprova", avvia);
  }
  function perPosta() {
    disegna(chiSei() + "<p>Per ora la cancellazione si chiede per posta: scrivi a <a href=\"mailto:info@stageplot.it?subject=Cancella%20il%20mio%20account\">info@stageplot.it</a> " +
      "dall'indirizzo <strong>" + esc(email) + "</strong>. Cancelliamo tutto e ti rispondiamo.</p>");
    legaEsci();
  }

  function scarica(bottone) {
    var nota = document.getElementById("ca-scarica-nota"), manca = false;
    bottone.disabled = true;
    nota.textContent = "Preparo l'archivio…";
    rpc("account_cancella_esporta", {}).then(function (indice) {
      if (!indice || indice.ok !== true) throw new Error("indice");
      manca = (indice.mancano || []).length > 0;
      return raccogli(indice, function (id) { return rpc("account_cancella_esporta", { p_id: id }); },
        function (i, n) { nota.textContent = "Scarico il progetto " + i + " di " + n + "…"; });
    }).then(function (file) {
      var url = URL.createObjectURL(new Blob([zip(file)], { type: "application/zip" }));
      var a = document.createElement("a");
      a.href = url; a.download = "stageplot-i-miei-lavori.zip";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
      nota.textContent = manca ? "Archivio scaricato, ma ne manca una parte: prima di cancellare scrivi a info@stageplot.it." : "Archivio scaricato. Controlla di averlo prima di cancellare.";
      bottone.disabled = false;
    }, function () {
      nota.textContent = "Il download non è riuscito. Riprova.";
      bottone.disabled = false;
    });
  }
  function bloccoScarica() {
    return "<h2>Prima scarica i tuoi lavori</h2><p>Un archivio con tutti i progetti e le schede. Dopo la cancellazione non li recuperiamo. " +
      "Immagini caricate, locandine e curriculum non ci sono: prendili dalle loro pagine.</p>" +
      "<p><button type=\"button\" class=\"btn\" id=\"ca-scarica\">Scarica i tuoi lavori</button> <span class=\"nota\" id=\"ca-scarica-nota\" role=\"status\"></span></p>";
  }
  function legaScarica() { su("ca-scarica", function () { scarica(document.getElementById("ca-scarica")); }); }

  function inAttesa(s) {
    var q = s.richiesta;
    var blocchi = frasiBlocco(s.blocchi);
    disegna(chiSei() + "<div class=\"avviso\"><p>" + (q.in_corso
      ? "<strong>La cancellazione è cominciata.</strong> Non si può più annullare."
      : "<strong>Il tuo account sarà cancellato dal " + esc(giorno(q.esegui_dal)) + ".</strong> Fino ad allora tutto resta com'è.") + "</p></div>" +
      blocchi.map(function (f) { return "<p class=\"errore\">" + esc(f) + "</p>"; }).join("") +
      (q.in_corso ? "" : "<p><button type=\"button\" class=\"btn primario\" id=\"ca-annulla\">Annulla la cancellazione</button></p><p class=\"errore\" id=\"ca-errore\" role=\"alert\"></p>" + bloccoScarica()));
    legaEsci(); legaScarica();
    su("ca-annulla", function () {
      var b = document.getElementById("ca-annulla"); b.disabled = true;
      rpc("account_cancella_annulla", {}).then(function (r) {
        if (r && r.ok) return avvia("Cancellazione annullata: il tuo account resta.");
        document.getElementById("ca-errore").textContent = frasiErrore(r && r.errore); b.disabled = false;
      }, function () { document.getElementById("ca-errore").textContent = frasiErrore(); b.disabled = false; });
    });
  }

  function modulo(s, messaggio) {
    var blocchi = frasiBlocco(s.blocchi), righe = righeRiepilogo(s.riepilogo), att = righeAttenzione(s.riepilogo);
    var lista = function (v) { return "<ul>" + v.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul>"; };
    disegna((messaggio ? "<div class=\"avviso\"><p>" + esc(messaggio) + "</p></div>" : "") + chiSei() +
      (righe.length ? "<p>Nel tuo account ci sono:</p>" + lista(righe) : "<p>Nel tuo account non ci sono progetti.</p>") +
      (att.length ? "<div class=\"avviso\">" + lista(att) + "</div>" : "") +
      bloccoScarica() +
      (blocchi.length
        ? "<h2>Prima sistema questo</h2>" + lista(blocchi)
        : "<h2>Conferma</h2>" +
          (lavoroNonSalvato(window.localStorage) ? "<p class=\"errore\">In questo browser l'editor ha modifiche non ancora salvate online: aprilo e aspetta «Salvato» prima di continuare.</p>" : "") +
          "<fieldset><legend class=\"sr\">Quando</legend>" +
          "<label class=\"scelta\"><input type=\"radio\" name=\"quando\" value=\"dopo\" checked> <span>Fra 7 giorni. Fino ad allora puoi annullare.</span></label>" +
          "<label class=\"scelta\"><input type=\"radio\" name=\"quando\" value=\"subito\"> <span>Il prima possibile (entro due giorni). Ti scriviamo una mail e il giorno dopo cancelliamo.</span></label></fieldset>" +
          "<label for=\"ca-parola\">Per confermare scrivi <strong>CANCELLA</strong></label>" +
          "<input id=\"ca-parola\" type=\"text\" autocomplete=\"off\" autocapitalize=\"characters\" spellcheck=\"false\">" +
          "<p class=\"errore\" id=\"ca-errore\" role=\"alert\"></p>" +
          "<p><button type=\"button\" class=\"btn pericolo\" id=\"ca-cancella\" disabled>Cancella il mio account</button> " +
          "<button type=\"button\" class=\"btn\" id=\"ca-rientra\" hidden>Entra di nuovo con Google</button></p>"));
    legaEsci(); legaScarica();
    var campo = document.getElementById("ca-parola"), bt = document.getElementById("ca-cancella");
    if (!campo) return;
    campo.addEventListener("input", function () { bt.disabled = campo.value.trim() !== "CANCELLA"; });
    su("ca-rientra", function () { ACC.accedi(cfg, QUI); });   /* il nuovo accesso sostituisce la sessione: uscire prima butterebbe fuori anche l'editor */
    su("ca-cancella", function () {
      var errore = document.getElementById("ca-errore");
      var subito = !!area.querySelector("input[name=quando][value=subito]:checked");
      bt.disabled = true; errore.textContent = "";
      rpc("account_cancella_chiedi", { p_parola: campo.value.trim(), p_subito: subito }).then(function (r) {
        if (r && r.ok) return fatto(r.esegui_dal, subito);
        errore.textContent = frasiErrore(r && r.errore);
        if (r && r.errore === "accedi_di_nuovo") document.getElementById("ca-rientra").hidden = false;
        else if (r && r.errore === "bloccata") return avvia();
        bt.disabled = false;
      }, function () { errore.textContent = frasiErrore(); bt.disabled = false; });
    });
  }

  /* Esce da tutti i dispositivi e dice se è andata: signOut() di supabase-js ingoia alcuni errori (vedi l'editor) */
  function esciOvunque() {
    return ACC.cliente(cfg).then(function (c) {
      /* se /logout risponde male supabase-js può lasciare la sessione salvata: si riprova una volta, poi la chiave si toglie */
      var togli = function () { try { root.localStorage.removeItem(ACC.chiaveSessione(cfg.api)); } catch (e) {} };
      var chiudi = function (volte) {
        var ancora = function () { if (volte > 1) return chiudi(volte - 1); togli(); };
        return c.auth.signOut({ scope: "local" }).then(function (r) { if (r && r.error) return ancora(); }, ancora);
      };
      var locale = function (ok) { return chiudi(2).then(function () { return ok; }); };
      return c.auth.getSession().then(function (s) {
        var t = s && s.data && s.data.session && s.data.session.access_token;
        return t ? c.auth.admin.signOut(t, "global") : { error: true };
      }).then(function (r) { return locale(!(r && r.error)); }, function () { return locale(false); });
    }).then(null, function () { return false; });
  }

  /* Richiesta registrata: si esce da tutti i dispositivi. Per annullare si rientra qui. */
  function fatto(quando, subito) {
    esciOvunque().then(function (ovunque) {
      disegna("<div class=\"avviso\"><p><strong>Richiesta registrata.</strong> " +
        (subito ? "Il tuo account sarà cancellato entro due giorni." : "Il tuo account sarà cancellato dal " + esc(giorno(quando)) + ".") + "</p></div>" +
        "<p>" + (ovunque ? "Sei uscito da tutti i dispositivi." : "Sei uscito da questo browser; non è confermato che gli altri dispositivi siano stati scollegati.") +
        " Ti mandiamo una mail; fino ad allora puoi annullare: torna qui ed entra con Google.</p>" +
        "<p class=\"nota\">Le copie dei progetti rimaste in questo browser restano qui: per toglierle apri l'editor e scegli «Continua senza account».</p>");
      area.scrollIntoView();
    });
  }

  function avvia(messaggio) {
    messaggio = typeof messaggio === "string" ? messaggio : "";
    disegna("<p class=\"nota\" role=\"status\">Un momento…</p>");
    ACC.sessione(cfg).then(function (s) {
      var dove = ACC.statoAccesso(s);
      if (dove === "senza_rete") return riprova("Non c'è rete: riprova quando torni in linea.");
      if (dove !== "dentro") return fuori();
      email = (s.sessione.user && s.sessione.user.email) || "";
      return rpc("account_cancella_stato", {}).then(function (st) {
        if (!st || st.ok !== true) return fuori(frasiErrore(st && st.errore));
        if (!st.attiva) return perPosta();
        return st.richiesta ? inAttesa(st) : modulo(st, messaggio);
      }, function (e) {
        if (e && e.manca) return perPosta();
        return riprova("Il server non ha risposto.");
      });
    });
  }
  avvia();
})(typeof globalThis !== "undefined" ? globalThis : this);
