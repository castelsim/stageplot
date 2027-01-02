/* La pagina di un invito con un link personale (/invito/#codice, 02/01/2027).
   Aprire non accetta niente: prima si vede che cosa è, si entra con Google e si preme «Accetta». Il titolare vedrà nome e indirizzo: lo si dice prima.
   Il codice: letto da «#», tolto subito dalla barra, tenuto solo in questa scheda (sessionStorage) per il giro da Google, dimenticato appena non serve.
   Non si scrive in nessun registro. Chi può che cosa lo decide il servizio (`condiviso-link`): qui si mostra la sua risposta.
   Script classico; la parte pura è esportata per i test in Node. */
(function (root) {
  "use strict";
  var CODICE = /^[A-Za-z0-9_-]{22}$/;
  var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  /* un link aperto adesso vince su quello di prima; se è scritto male non si ripiega: sarebbe un altro invito */
  function codiceDa(hash, salvato) {
    var h = String(hash || "").replace(/^#/, "");
    if (/^error(_code|_description)?=/.test(h)) h = "";   // il login di riserva tornato male: non è un link nuovo, l'invito resta
    if (h) return CODICE.test(h) ? h : "";
    return CODICE.test(salvato || "") ? salvato : "";
  }
  /* come nel resto del sito: ?lang=, poi la scelta salvata, poi l'italiano */
  function lingua(search, salvata) {
    var m = /[?&]lang=(it|en)(?:&|$)/.exec(String(search || ""));
    return m ? m[1] : salvata === "en" ? "en" : "it";
  }
  var PARTI = { palco: ["stage plot", "stage plot", "m"], orari: ["orari", "schedule", "p"], scaletta: ["scaletta", "set list", "f"], pasti: ["pasti", "meals", "p"], logistica: ["logistica", "logistics", "f"] };
  /* «stage plot, orari e scaletta, sempre aggiornati»; «nomi» e «note» sono modi di vedere le altre, non si contano */
  function cosa(parti, lg) {
    var s = ["palco", "orari", "scaletta", "pasti", "logistica"].filter(function (p) { return (parti || []).indexOf(p) >= 0; });
    if (!s.length) return "";
    var en = lg === "en", n = s.map(function (p) { return PARTI[p][en ? 1 : 0]; });
    var elenco = n.length < 2 ? n.join("") : n.slice(0, -1).join(", ") + (en ? " and " : " e ") + n[n.length - 1];
    if (en) return "the " + elenco + ", always up to date";
    var generi = s.map(function (p) { return PARTI[p][2]; });
    var sempre = generi.length === 1 ? { m: "aggiornato", f: "aggiornata", p: "aggiornati" }[generi[0]] : generi.every(function (g) { return g === "f"; }) ? "aggiornate" : "aggiornati";
    return elenco + ", sempre " + sempre;
  }
  /* i browser dentro un'app in cui Google rifiuta di far entrare */
  function dentroUnApp(ua) { return /FBAN|FBAV|FB_IAB|Instagram|Line\/|MicroMessenger|Snapchat|musical_ly|TikTok|BytedanceWebview|; wv\)/.test(String(ua || "")); }

  if (typeof module !== "undefined" && module.exports) { module.exports = { codiceDa: codiceDa, lingua: lingua, cosa: cosa, dentroUnApp: dentroUnApp }; return; }

  var TESTI = {
    it: {
      titoloPagina: "Invito · stageplot.it", attesa: "Un momento…",
      invitato: "Ti hanno invitato a un concerto", entraPer: "Entra per vedere {cosa}.", entra: "Entra con Google",
      vedra: "Chi ti ha invitato vedrà il nome e l’indirizzo del tuo account.", proponi: "Potrai anche proporre modifiche a orari e pasti.",
      sei: "Sei entrato come", accetta: "Accetta", cambia: "Cambia account",
      usato: "Questo invito è già stato usato.", scaduto: "Questo invito è scaduto.", nuovo: "Chiedi un link nuovo a chi ti ha invitato.",
      giaTu: "L’hai già accettato tu? Entra",
      rotto: "Questo link non è valido.", rottoSotto: "Controlla di averlo aperto intero, oppure chiedine uno nuovo a chi ti ha invitato.",
      tuo: "Questo è un tuo invito.", tuoSotto: "Mandalo a chi vuoi far entrare: se lo apri tu, non si consuma.", apri: "Apri il concerto",
      troppi: "Troppi tentativi.", troppiSotto: "Riprova fra un’ora.",
      rete: "Non riesco a collegarmi.", reteSotto: "Controlla la rete e riprova.", riprova: "Riprova",
      email: "Questo account non ha un indirizzo verificato.", emailSotto: "Entra con un altro account Google.",
      aiuto: "Se Google non ti fa entrare, apri questo link in Safari o Chrome.", copia: "Copia il link", copiato: "Copiato"
    },
    en: {
      titoloPagina: "Invitation · stageplot.it", attesa: "One moment…",
      invitato: "You have been invited to a concert", entraPer: "Sign in to see {cosa}.", entra: "Sign in with Google",
      vedra: "The person who invited you will see your account name and email address.", proponi: "You will also be able to suggest changes to the schedule and meals.",
      sei: "You are signed in as", accetta: "Accept", cambia: "Change account",
      usato: "This invitation has already been used.", scaduto: "This invitation has expired.", nuovo: "Ask the person who invited you for a new link.",
      giaTu: "Already accepted it? Sign in",
      rotto: "This link isn’t valid.", rottoSotto: "Check that you opened the whole link, or ask the person who invited you for a new one.",
      tuo: "This is your own invitation.", tuoSotto: "Send it to the person you want to invite: opening it yourself doesn’t use it up.", apri: "Open the concert",
      troppi: "Too many attempts.", troppiSotto: "Try again in an hour.",
      rete: "I can’t connect.", reteSotto: "Check your connection and try again.", riprova: "Try again",
      email: "This account has no verified email address.", emailSotto: "Sign in with another Google account.",
      aiuto: "If Google won’t let you sign in, open this link in Safari or Chrome.", copia: "Copy link", copiato: "Copied"
    }
  };

  var doc = root.document, loc = root.location, CHIAVE = "sp_invito";
  var cfg = { api: "https://vsodplqkuvnsdiikvmjb.supabase.co", anon: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZzb2RwbHFrdXZuc2RpaWt2bWpiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODI2MTkyNjksImV4cCI6MjA5ODE5NTI2OX0.rZmZSvOnrNY3cC2JQ8XnbMTKIfjP5WmtbCtQ6l8zPrc" };
  function letto(dove, k) { try { return root[dove].getItem(k); } catch (e) { return null; } }

  var codice = codiceDa(loc.hash, letto("sessionStorage", CHIAVE));
  var lg = lingua(loc.search, letto("localStorage", "sp_lang")), T = TESTI[lg];
  /* via dalla barra subito, prima di tutto: niente cronologia, schermate o segnalibri col codice */
  if (loc.hash) { try { root.history.replaceState(null, "", loc.pathname + loc.search); } catch (e) { /* resta nella barra */ } }
  try { if (codice) root.sessionStorage.setItem(CHIAVE, codice); else root.sessionStorage.removeItem(CHIAVE); } catch (e) { /* senza: vale finché la pagina resta aperta */ }
  function dimentica() { try { root.sessionStorage.removeItem(CHIAVE); } catch (e) { /* niente da togliere */ } }

  var A = root.BGLAccesso, utente = null, parti = [], puoProporre = false;
  function fare() { return puoProporre ? el("p", "nota", T.proponi) : null; }
  var main = doc.getElementById("invito");
  doc.documentElement.lang = lg; doc.title = T.titoloPagina;

  /* solo testo: niente di quello che arriva diventa HTML */
  function el(tag, cls, testo) { var n = doc.createElement(tag); if (cls) n.className = cls; if (testo) n.textContent = testo; return n; }
  function bottone(cls, testo, fai) { var b = el("button", cls, testo); b.type = "button"; b.addEventListener("click", function () { fai(b); }); return b; }
  function disegna() {
    main.textContent = "";
    var logo = el("a", "logo"); logo.href = "/"; logo.setAttribute("aria-label", "stageplot.it"); main.appendChild(logo);
    for (var i = 0; i < arguments.length; i++) if (arguments[i]) main.appendChild(arguments[i]);
  }
  function chiSei() {
    if (!utente) return null;
    var p = el("p", "chi", T.sei); p.appendChild(el("b", "", utente.email || "")); return p;
  }
  /* il riquadro per chi apre dentro un'app: lo stesso link, intero, da portare in Safari o Chrome */
  function aiuto() {
    var d = el("div", "aiuto");
    d.appendChild(el("p", "nota", T.aiuto));
    d.appendChild(bottone("lnk", T.copia, function (b) {
      var link = loc.origin + "/invito/" + (lg === "en" ? "?lang=en" : "") + "#" + codice;
      var aMano = function () { var i = el("input"); i.readOnly = true; i.value = link; d.appendChild(i); i.focus(); i.select(); };
      try { root.navigator.clipboard.writeText(link).then(function () { b.textContent = T.copiato; }, aMano); } catch (e) { aMano(); }
    }));
    return d;
  }

  var VISTE = {
    attesa: function () { var p = el("p", "nota", T.attesa); p.setAttribute("role", "status"); disegna(p); },
    entra: function () {
      var che = cosa(parti, lg);
      disegna(el("h1", "", T.invitato), che ? el("p", "lead", T.entraPer.replace("{cosa}", che)) : null, fare(), bottone("bt", T.entra, entra), el("p", "nota", T.vedra),
        dentroUnApp(root.navigator.userAgent) ? aiuto() : null);
    },
    accetta: function () {
      var che = cosa(parti, lg);
      disegna(el("h1", "", T.invitato), che ? el("p", "lead", che.charAt(0).toUpperCase() + che.slice(1) + ".") : null, fare(), chiSei(), bottone("bt", T.accetta, accetta), el("p", "nota", T.vedra),
        bottone("lnk", T.cambia, cambia));
    },
    usato: function () {
      disegna(el("h1", "", T.usato), el("p", "lead", T.nuovo), chiSei(), utente ? bottone("lnk", T.cambia, cambia) : bottone("lnk", T.giaTu, entra));
    },
    scaduto: function () { dimentica(); disegna(el("h1", "", T.scaduto), el("p", "lead", T.nuovo)); },
    non_valido: function () { dimentica(); disegna(el("h1", "", T.rotto), el("p", "lead", T.rottoSotto)); },
    tuo: function (progetto) {
      dimentica();
      var a = el("a", "bt", T.apri); a.href = UUID.test(progetto || "") ? "/app/?p=" + progetto : "/app/";
      disegna(el("h1", "", T.tuo), el("p", "lead", T.tuoSotto), a);
    },
    email: function () { disegna(el("h1", "", T.email), el("p", "lead", T.emailSotto), chiSei(), bottone("bt", T.cambia, cambia)); },
    troppi_tentativi: function () { disegna(el("h1", "", T.troppi), el("p", "lead", T.troppiSotto)); },
    rete: function () { disegna(el("h1", "", T.rete), el("p", "lead", T.reteSotto), bottone("bt", T.riprova, guarda)); }
  };
  function mostra(quale, x) { (Object.prototype.hasOwnProperty.call(VISTE, quale) ? VISTE[quale] : VISTE.rete)(x); }

  /* L'accesso si rilegge prima di ogni chiamata: la pagina può restare aperta più del token (supabase-js lo rinnova da sé) e un'altra scheda può cambiarlo.
     La libreria si scarica solo se in questo browser c'è un accesso, o se si sta tornando dal login di riserva (?code=, che sa scambiare solo lei). */
  var tornato = /[?&]code=/.test(loc.search);
  function leggiAccesso() {
    var salvata = false; try { salvata = A.sessioneSalvata(root.localStorage, cfg.api); } catch (e) { salvata = false; }
    if (!salvata && !tornato) { pulisciBarra(); return Promise.resolve({ sessione: null }); }
    return A.sessione(cfg).then(function (s) {
      if (A.statoAccesso(s) !== "senza_rete") { tornato = false; pulisciBarra(); }
      return s;
    });
  }
  /* via i parametri del ritorno, dopo che la libreria li ha letti; resta solo la lingua */
  function pulisciBarra() {
    if (!/[?&](code|error|error_code|error_description)=/.test(loc.search)) return;
    try { root.history.replaceState(null, "", loc.pathname + (lg === "en" ? "?lang=en" : "")); } catch (e) { /* resta nella barra */ }
  }
  function utenteDa(v) { return v && v.access_token ? { token: v.access_token, id: v.user && v.user.id, email: v.user && v.user.email } : null; }
  /* il 401 con un token che pareva buono: lo si rinnova una volta e si riprova. Mai `esci` da soli: la sessione è la stessa dell'editor. */
  function chiamaComeUtente(azione) {
    return chiama(azione).then(function (x) {
      if (x.st !== 401 || !utente) return x;
      return A.cliente(cfg).then(function (c) { return A.conLimite(c.auth.refreshSession(), A.ATTESA_MS, null); }).then(function (r) {
        var s = { sessione: r && r.data && r.data.session, errore: r ? r.error : { name: "AuthRetryableFetchError" } };
        if (A.statoAccesso(s) === "senza_rete") return { st: 0, d: {} };
        if (!s.sessione) return x;
        utente = utenteDa(s.sessione); return chiama(azione);
      }, function () { return x; });
    });
  }

  function chiama(azione) {
    var h = { "Content-Type": "application/json", apikey: cfg.anon };
    if (utente) h.Authorization = "Bearer " + utente.token;
    var stop = new AbortController(), t = setTimeout(function () { stop.abort(); }, 15000);
    var fine = function (x) { clearTimeout(t); return x; };
    return fetch(cfg.api + "/functions/v1/condiviso-link", { method: "POST", cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", headers: h, signal: stop.signal, body: JSON.stringify({ azione: azione, codice: codice }) })
      .then(function (r) { return r.json().then(function (d) { return { st: r.status, d: d || {} }; }, function () { return { st: r.status, d: {} }; }); })
      .then(fine, function () { return fine({ st: 0, d: {} }); });
  }
  function vaiAlConcerto(progetto) {
    if (!UUID.test(progetto || "")) { mostra("rete"); return; }
    dimentica();
    loc.replace("/app/?condiviso=" + progetto + (lg === "en" ? "&lang=en" : ""));
  }
  /* «ok: false» o un errore del servizio: la vista che porta quel nome, altrimenti «riprova» */
  function negato(x) { mostra(x.st === 429 ? "troppi_tentativi" : x.st === 200 && x.d.ok === false ? x.d.errore : "rete"); }
  function guarda() {
    if (!codice) { mostra("non_valido"); return; }
    mostra("attesa");
    leggiAccesso().then(function (r) {
      if (A.statoAccesso(r) === "senza_rete") { mostra("rete"); return; }   // da fuori, chi è già dentro leggerebbe «già stato usato»
      utente = utenteDa(r.sessione);
      chiamaComeUtente("guarda").then(function (x) {
        if (x.st === 401) { utente = null; mostra("entra"); return; }
        var d = x.d;
        if (x.st !== 200 || d.ok !== true) { negato(x); return; }
        if (d.stato === "dentro") { vaiAlConcerto(d.progetto); return; }
        if (d.stato === "tuo") { mostra("tuo", d.progetto); return; }
        if (d.stato === "aperto") { parti = Array.isArray(d.parti) ? d.parti : []; puoProporre = d.livello === "propone"; mostra(utente ? "accetta" : "entra"); return; }
        mostra(d.stato);
      });
    });
  }
  function accetta(b) {
    b.disabled = true;
    var visto = utente && utente.id;
    leggiAccesso().then(function (r) {
      if (A.statoAccesso(r) === "senza_rete") { mostra("rete"); return; }
      utente = utenteDa(r.sessione);
      if (!utente) { mostra("entra"); return; }
      if (utente.id !== visto) { mostra("accetta"); return; }   // si accetta solo con l'indirizzo che si è letto
      chiamaComeUtente("accetta").then(function (x) {
        if (x.st === 401) { utente = null; mostra("entra"); return; }
        if (x.st === 200 && x.d.ok === true) { vaiAlConcerto(x.d.progetto); return; }
        negato(x);
      });
    });
  }
  function entra(b) {
    b.disabled = true;
    var g = root.spGoogle;
    (g ? g.accedi("/invito/" + (lg === "en" ? "?lang=en" : "")) : Promise.resolve(false)).then(function (ok) {
      if (ok) return;
      b.disabled = false;
      if (!main.querySelector(".aiuto")) main.appendChild(aiuto());
    });
  }
  function cambia(b) { b.disabled = true; A.esci(cfg).then(function () { utente = null; entra(b); }); }

  /* un altro link toccato a pagina aperta, o «Indietro» da Google: si riparte da capo */
  root.addEventListener("hashchange", function () { if (loc.hash) loc.reload(); });
  root.addEventListener("pageshow", function (e) { if (e.persisted) loc.reload(); });

  guarda();
})(typeof window !== "undefined" ? window : globalThis);
