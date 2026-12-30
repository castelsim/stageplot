/* Biglietteria — «Un problema? Scrivici» / «Scrivici: bug, idee» (07/10/2026, richiesta approvata da Simone).
   La stessa casella delle segnalazioni dell'editor, su TUTTE le pagine della biglietteria: area dell'organizzatore
   (gestione/), pagina dell'organizzatore e scheda dello spettacolo (index.html, anche ?e= e la disdetta ?c=),
   «Le mie prenotazioni» (mie/). Manda alla stessa Edge Function dell'editor (submit-feedback), senza toccare il server.

   PRIVACY. Nell'indirizzo della disdetta viaggia il codice che disdice i posti (?c=): chi lo legge può disdire. Per
   questo `meta.page_url` tiene SOLO origine, percorso e i parametri o, s, e (indirizzi pubblici dello spettacolo), e
   solo se hanno la forma giusta; `tech_context` dice dove si è (pagina, organizzatore, spettacolo), mai nomi, email o
   codici di prenotazione. La schermata è facoltativa, solo incolla o scegli file (niente cattura dello schermo).

   COMPUTER O TELEFONO (Simone, 07/10, «via di mezzo»). Una regola sola, MEDIA_COMPUTER (la stessa stringa in segnala.css):
   schermo largo almeno 700 px E mouse o trackpad (hover + puntatore fine). Lì: il riquadro in basso a destra che si apre e
   si chiude, come nell'editor. In tutti gli altri casi (telefono, tablet col dito, finestra stretta): NIENTE di fisso sulla
   pagina; una voce di testo nel piè di pagina, accanto a «Privacy» e ai contatti, apre il pannello dal basso con la ✕.
   Così sul telefono nulla galleggia sopra la barra «Avanti / Prenota» né sopra i posti.

   LE PAGINE PUBBLICHE DEL SITO (29/12/2026): la stessa casella, senza bgl.js. biglietteria/scrivici.js prepara
   `SGSito = { api }`, carica segnala.css, scrivici.css e questo file. Lì la pagina è «sito»: testi nella lingua della pagina,
   «Chiudi» a parole, la voce nel piè di pagina vero, nessun token di sessione, e dell'indirizzo restano origine e percorso.

   Il file ha due metà, come bgl.js: funzioni PURE esportate su globalThis.BGLSegnala e, in Node, su module.exports
   (le prova test/bgl-segnala.test.mjs); sotto, la casella vera, che parte solo nel browser. */
(function (root) {
  "use strict";

  /* ================================================================== 1. FUNZIONI PURE */

  var MIN = 5, MAX = 1000;                   /* gli stessi limiti del server (feedback-validation.ts) */
  var HINTS = ["bug", "missing", "idea"];
  var MAX_SHOT_CHARS = 2800000;              /* ≈ 2 MB di immagine: il tetto del server; si riduce prima di arrivarci */
  var LATO_MAX = 1600;                       /* come l'editor */
  var CONTATTO = "info@stageplot.it";
  var MEDIA_COMPUTER = "(min-width: 700px) and (hover: hover) and (pointer: fine)";

  var RE_ORG = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;   /* slugOk di indirizzi.js (o, s) */
  var RE_SLUG10 = /^[a-z2-9]{10}$/;                    /* lo slug del link ?e= (slugValido di bgl.js) */
  function slugOk(s) { return typeof s === "string" && RE_ORG.test(s) && s.indexOf("--") < 0; }
  function slug10Ok(s) { return typeof s === "string" && RE_SLUG10.test(s); }

  /* Quale pagina è: lo dicono il percorso e i parametri (gli stessi che legge bgl.js) */
  function paginaDa(pathname, search) {
    var p = String(pathname || "");
    if (/\/biglietteria\/gestione(\/|$)/.test(p)) return "gestione";
    if (/\/biglietteria\/mie(\/|$)/.test(p)) return "mie";
    var q = new URLSearchParams(search || "");
    if (q.get("c") && q.get("e")) return "disdetta";
    if (q.get("e") || (q.get("o") && q.get("s"))) return "scheda";
    if (q.get("o")) return "organizzatore";
    return "ingresso";   /* /biglietteria/ senza spettacolo */
  }

  /* Sulle pagine del sito l'indirizzo è solo origine + percorso: niente query né frammento. Un pezzo del percorso che
     somiglia a un codice (lungo e con cifre) o a un'email diventa «…»: la 404 risponde a qualunque indirizzo. */
  function percorsoPulito(pathname) {
    return String(pathname || "").split("/").map(function (x) {
      return /@|%40/i.test(x) || (x.length >= 16 && /\d/.test(x)) || x.length >= 48 ? "…" : x;
    }).join("/");
  }

  /* L'indirizzo della pagina senza niente di sensibile: origine + percorso + o, s, e (solo se ben fatti). Niente
     ?c= (il codice che disdice), niente frammento, niente altri parametri (?id=, ?p= dell'area, ?api=, …). */
  function urlPulito(href, pagina) {
    var u;
    try { u = new URL(String(href || "")); } catch (e) { return ""; }
    if (!/^https?:$/.test(u.protocol)) return "";
    if (pagina === "sito") return u.origin + percorsoPulito(u.pathname);
    var tieni = [];
    var o = (u.searchParams.get("o") || "").toLowerCase(), s = (u.searchParams.get("s") || "").toLowerCase(), e = u.searchParams.get("e") || "";
    if (slugOk(o)) tieni.push("o=" + o);
    if (slugOk(s)) tieni.push("s=" + s);
    if (slug10Ok(e)) tieni.push("e=" + e);
    return u.origin + u.pathname + (tieni.length ? "?" + tieni.join("&") : "");
  }

  /* Dove si è, per chi legge la segnalazione. Solo indirizzi pubblici e il nome della vista: nessun dato di persone. */
  var VISTE = ["elenco", "nuovo", "modifica", "scheda", "sala", "sposta", "organizzatore"];
  function contestoTecnico(pagina, d) {
    d = d || {};
    if (pagina === "sito") return { origine: "sito", pagina: "sito" };
    var c = { origine: "biglietteria", pagina: String(pagina || "") };
    var org = String(d.org || "").toLowerCase(), sp = String(d.spettacolo || "").toLowerCase();
    if (slugOk(org)) c.org = org;
    if (slugOk(sp)) c.spettacolo = sp;
    if (slug10Ok(d.slug)) c.slug = d.slug;
    if (VISTE.indexOf(d.vista) >= 0) c.vista = d.vista;
    if (d.schermata === "pianta" || d.schermata === "modulo") c.schermata = d.schermata;
    return c;
  }

  /* I testi: nell'area dell'organizzatore come nell'editor; al pubblico più semplici */
  function inglese(lingua) { return /^en\b/i.test(String(lingua || "")); }
  /* /guida/novita/ ha le due lingue nella stessa pagina (html lang="it", l'inglese si sceglie con #en): la casella segue l'ancora */
  function linguaSito(langPagina, haAncoraEn, hash) { return haAncoraEn && hash === "#en" ? "en" : langPagina; }
  function testi(pagina, lingua) {
    var sito = pagina === "sito", area = pagina === "gestione" || sito;
    var T = {
      titolo: area ? "Scrivici: bug, idee" : "Un problema? Scrivici",
      segnaposto: area ? "Scrivi cosa manca, cosa non funziona o cosa vorresti migliorare…"
        : "Scrivi cosa non funziona o cosa non si capisce…",
      tipi: [["bug", "Bug"], ["missing", "Manca qualcosa"], ["idea", "Idea"]],
      etichetta: "Il tuo messaggio", tipiNome: "Di che si tratta",
      schermata: "Allega un'immagine (facoltativo)",
      schermataCome: "Incolla uno screenshot o tocca per sceglierlo",
      schermataAlt: "Immagine allegata", togli: "Togli",
      nonImmagine: "Questo file non è un'immagine.", immagineNo: "Non riesco a usare questa immagine: provane un'altra.",
      invia: "Invia", inviando: "Invio…",
      nota: "Inviando, accetti che il messaggio e alcuni dati tecnici anonimi vengano usati per migliorare stageplot.it.",
      notaSchermata: "Inviando, accetti che il messaggio, la schermata allegata e alcuni dati tecnici vengano usati per migliorare stageplot.it. Controlla che la schermata non mostri cose tue.",
      notaPubblico: area ? "" : "Per domande sullo spettacolo o sulla tua prenotazione scrivi all'organizzatore o a " + CONTATTO + ": da qui non possiamo risponderti.",
      grazie: "Grazie, l'abbiamo ricevuto.",
      grazieDopo: "Le leggiamo una per una.",
      chiudi: "Chiudi"
    };
    if (sito && inglese(lingua)) {
      T.titolo = "Write to us: bugs, ideas";
      T.segnaposto = "Tell us what is missing, what does not work or what you would improve…";
      T.tipi = [["bug", "Bug"], ["missing", "Something missing"], ["idea", "Idea"]];
      T.etichetta = "Your message"; T.tipiNome = "What is it about";
      T.schermata = "Attach an image (optional)"; T.schermataCome = "Paste a screenshot or tap to choose one";
      T.schermataAlt = "Attached image"; T.togli = "Remove";
      T.nonImmagine = "This file is not an image."; T.immagineNo = "I can't use this image: try another one.";
      T.invia = "Send"; T.inviando = "Sending…";
      T.nota = "By sending, you agree that the message and some anonymous technical data are used to improve stageplot.it.";
      T.notaSchermata = "By sending, you agree that the message, the attached screenshot and some technical data are used to improve stageplot.it. Check that the screenshot shows nothing private.";
      T.grazie = "Thank you, we got it."; T.grazieDopo = "We read them one by one.";
      T.chiudi = "Close";
    }
    return T;
  }

  function hintValido(h) { return HINTS.indexOf(h) >= 0 ? h : null; }

  /* null = va bene; altrimenti la frase da mostrare */
  function erroreMessaggio(testo, lingua) {
    var t = String(testo == null ? "" : testo).trim(), en = inglese(lingua);
    if (t.length < MIN) return en ? "Write at least " + MIN + " characters." : "Scrivi almeno " + MIN + " caratteri.";
    if (t.length > MAX) return en ? "At most " + MAX + " characters." : "Al massimo " + MAX + " caratteri.";
    return null;
  }

  /* Il corpo per submit-feedback (campi di feedback-validation.ts). Niente project_snapshot, niente project_id,
     niente user_id/email: l'account, se c'è, lo ricava il server dal token. */
  function corpo(o) {
    o = o || {};
    var shot = typeof o.screenshot === "string" && /^data:image\/(jpeg|webp|png);base64,/.test(o.screenshot) &&
      o.screenshot.length <= MAX_SHOT_CHARS ? o.screenshot : null;
    return {
      message: String(o.messaggio == null ? "" : o.messaggio).trim().slice(0, MAX),
      hint: hintValido(o.hint),
      honeypot: String(o.honeypot || ""),
      tech_context: contestoTecnico(o.pagina, o.dove),
      meta: {
        app_version: o.pagina === "sito" ? "sito" : "biglietteria/" + String(o.pagina || ""),
        page_url: urlPulito(o.href, o.pagina),
        user_agent: String(o.userAgent || "").slice(0, 500),
        viewport: String(o.viewport || ""),
        language: String(o.lingua || "")
      },
      screenshot: shot
    };
  }

  function urlInvio(api) { return String(api || "").replace(/\/+$/, "") + "/functions/v1/submit-feedback"; }

  /* La risposta del server, in parole */
  function esitoInvio(status, j, lingua) {
    if (status === 200 && j && j.ok) return { ok: true };
    if (inglese(lingua)) return { ok: false, testo: status === 429 ? "You have just written, try again later."
      : status === 413 ? "The image is too heavy: remove it and try again."
      : status === 400 ? "The message is not valid: write at least " + MIN + " characters."
      : "It was not sent: check your connection and try again." };
    if (status === 429) return { ok: false, testo: "Hai già scritto da poco, riprova più tardi." };
    if (status === 413) return { ok: false, testo: "L'immagine è troppo pesante: togli l'immagine e riprova." };
    if (status === 400) return { ok: false, testo: "Il messaggio non va bene: scrivi almeno " + MIN + " caratteri." };
    return { ok: false, testo: "Non è partito: controlla la connessione e riprova." };
  }

  /* Misure dell'immagine ridotta: il lato lungo al massimo `max`, mai ingrandita */
  function misureRidotte(w, h, max) {
    w = +w || 0; h = +h || 0; max = +max || LATO_MAX;
    if (w <= 0 || h <= 0) return { w: 0, h: 0 };
    var k = Math.min(1, max / Math.max(w, h));
    return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
  }

  var SG = {
    MEDIA_COMPUTER: MEDIA_COMPUTER, MIN: MIN, MAX: MAX, HINTS: HINTS, MAX_SHOT_CHARS: MAX_SHOT_CHARS, LATO_MAX: LATO_MAX,
    paginaDa: paginaDa, urlPulito: urlPulito, contestoTecnico: contestoTecnico, testi: testi, linguaSito: linguaSito, hintValido: hintValido,
    percorsoPulito: percorsoPulito, erroreMessaggio: erroreMessaggio, corpo: corpo, urlInvio: urlInvio, esitoInvio: esitoInvio, misureRidotte: misureRidotte
  };
  root.BGLSegnala = SG;
  if (typeof module === "object" && module && module.exports) module.exports = SG;

  /* ================================================================== 2. LA CASELLA */

  if (typeof document === "undefined" || !document.body || root.__bglSegnala) return;
  root.__bglSegnala = true;
  var SITO = root.SGSito || null;          /* lo prepara scrivici.js sulle pagine del sito: niente bgl.js */
  var BGL = root.BGL, ACC = SITO ? null : root.BGLAccesso;
  if (!SITO && !(BGL && BGL.configura)) return;
  var cfg = SITO ? { api: SITO.api } : BGL.configura(location.hostname, location.search);
  var pagina = SITO ? "sito" : paginaDa(location.pathname, location.search);
  function linguaOra() { return SITO ? linguaSito(document.documentElement.lang, !!document.querySelector("span#en"), location.hash) : "it"; }
  var lingua = linguaOra();
  var T = testi(pagina, lingua);
  var esc = SITO ? function (s) { return String(s).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); } : BGL.esc;
  var mia = SITO ? " sg-autonomo" : "";      /* colori e forme propri (scrivici.css): la pagina sotto non ha quelli di bgl.css */
  var hint = null, shot = null, aperto = false, inviando = false;
  var computer = root.matchMedia ? root.matchMedia(MEDIA_COMPUTER) : { matches: true };
  var chiamante = null;   /* chi ha aperto il pannello (il pulsante del riquadro o la voce del piè di pagina): lì torna il fuoco */

  var ICONA = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linejoin="round" d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4A1.5 1.5 0 0 1 4 14.5z"/>' +
    '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M8.5 8h7M8.5 11.5h4.5"/></svg>';

  var tasto = document.createElement("button");
  tasto.type = "button"; tasto.id = "sg-tasto"; tasto.className = "sg-tasto" + mia;
  tasto.setAttribute("aria-expanded", "false"); tasto.setAttribute("aria-controls", "sg-pannello");
  tasto.setAttribute("aria-label", T.titolo);
  tasto.innerHTML = ICONA + '<span class="sg-tasto-t">' + esc(T.titolo) + '</span><span class="sg-freccia" aria-hidden="true">▴</span>';

  var velo = document.createElement("div"); velo.className = "sg-velo" + mia; velo.hidden = true;

  var pan = document.createElement("div");
  pan.id = "sg-pannello"; pan.className = "sg-pannello" + mia; pan.hidden = true;
  pan.setAttribute("role", "dialog"); pan.setAttribute("aria-labelledby", "sg-titolo");
  pan.innerHTML =
    '<div class="sg-testa"><h2 id="sg-titolo">' + esc(T.titolo) + '</h2>' +
    (SITO ? '<button type="button" class="sg-x sg-x-parola" id="sg-chiudi">' + esc(T.chiudi) + "</button></div>"
      : '<button type="button" class="sg-x" id="sg-chiudi" aria-label="Chiudi">✕</button></div>') +
    '<div class="sg-corpo" id="sg-modulo">' +
      '<label class="sg-vis" for="sg-msg">' + esc(T.etichetta) + '</label>' +
      '<textarea id="sg-msg" maxlength="' + MAX + '" rows="4" placeholder="' + esc(T.segnaposto) + '" aria-describedby="sg-conta"></textarea>' +
      '<div class="sg-conta" id="sg-conta"><span id="sg-n">0</span>/' + MAX + '</div>' +
      '<div class="sg-tipi" role="group" aria-label="' + esc(T.tipiNome) + '">' +
        T.tipi.map(function (t) { return '<button type="button" class="sg-tipo" data-hint="' + t[0] + '" aria-pressed="false">' + esc(t[1]) + "</button>"; }).join("") +
      "</div>" +
      '<div class="sg-shot" id="sg-shot"></div>' +
      '<input type="file" id="sg-file" accept="image/*" hidden>' +
      '<input type="text" id="sg-hp" class="sg-hp" tabindex="-1" aria-hidden="true" autocomplete="off">' +
      '<button type="button" class="' + (SITO ? "" : "btn primario ") + 'sg-invia" id="sg-invia">' + esc(T.invia) + "</button>" +
      '<p class="sg-esito" id="sg-esito" role="alert" hidden></p>' +
      '<p class="sg-nota" id="sg-nota"></p>' +
      (T.notaPubblico ? '<p class="sg-nota">' + esc(T.notaPubblico) + "</p>" : "") +
    "</div>" +
    '<div class="sg-corpo sg-grazie" id="sg-grazie" hidden><p class="sg-grazie-t" tabindex="-1" id="sg-grazie-t">' + esc(T.grazie) + "</p>" +
      "<p>" + esc(T.grazieDopo) + '</p><button type="button" class="' + (SITO ? "" : "btn ") + 'sg-ok" id="sg-ok">' + esc(T.chiudi) + "</button></div>";

  document.body.appendChild(velo); document.body.appendChild(pan); document.body.appendChild(tasto);

  /* --- la voce nel piè di pagina (telefono, tablet, finestra stretta) ---
     Le pagine riscrivono il loro contenuto a ogni schermata (piè di pagina compreso): un osservatore rimette la voce nel
     <footer class="piede"> della pagina, subito dopo «Privacy». Dove la pagina non ne ha (l'area dell'organizzatore, i
     caricamenti) c'è un piè di pagina tutto suo, dopo il <main>. Sul computer la voce non si vede: c'è il riquadro. */
  var main = document.querySelector("main");
  var mioPiede = document.createElement(SITO ? "div" : "footer");   /* sul sito un div: le regole di «footer» della pagina non lo toccano */
  mioPiede.className = "piede sg-piede" + mia; mioPiede.hidden = true;
  if (main && main.parentNode) main.parentNode.insertBefore(mioPiede, main.nextSibling); else document.body.appendChild(mioPiede);
  function voce() {
    var b = document.createElement("button");
    b.type = "button"; b.className = "sg-voce" + mia; b.textContent = T.titolo;
    b.setAttribute("aria-controls", "sg-pannello"); b.setAttribute("aria-expanded", String(aperto));
    b.setAttribute("aria-haspopup", "dialog");
    b.addEventListener("click", function () { if (aperto) chiudi(); else apri(b); });
    return b;
  }
  /* Sul sito la voce sta nel VERO piè di pagina, nell'elenco dei link (quello che ha «Privacy», o il primo con due link),
     col carattere e il colore dei link accanto. Un «informativa privacy» dentro una frase non è un elenco. */
  function nelPiede(f) {
    var link = [].slice.call(f.querySelectorAll("a[href]"));
    var elenco = function (a) { return [].filter.call(a.parentNode.children, function (x) { return x.tagName === "A"; }).length > 1; };
    var priv = link.filter(function (a) { return /^\/privacy\//.test(a.getAttribute("href")) && elenco(a); })[0];
    var vicino = priv || link.filter(elenco)[0];
    var b = voce(), dove = vicino ? vicino.parentNode : f, prima = priv ? priv.nextSibling : null;
    var punto = vicino && [].some.call(dove.childNodes, function (x) { return x.nodeType === 3 && x.nodeValue.trim() === "·"; });
    if (punto) {   /* in uno span: al computer sparisce insieme alla voce (scrivici.css), se no resta «Privacy · · Termini» */
      var sep = document.createElement("span"); sep.className = "sg-punto"; sep.textContent = " · ";
      dove.insertBefore(sep, prima);
    }
    dove.insertBefore(b, prima);
    if (vicino && root.getComputedStyle) {
      var s = root.getComputedStyle(vicino);
      b.style.color = s.color; b.style.fontSize = s.fontSize; b.style.fontWeight = s.fontWeight;
      b.style.textDecorationLine = s.textDecorationLine;
    }
    f.classList.add("sg-fondo");   /* al computer un po' di spazio in fondo: il tasto non copre l'ultima riga */
  }
  function sistemaVoce() {
    var f = SITO ? [].slice.call(document.querySelectorAll("footer")).pop() : main && main.querySelector("footer.piede");
    if (f) {
      if (!f.querySelector(".sg-voce")) {
        if (SITO) nelPiede(f);
        else {
          var priv = f.querySelector('a[href^="/privacy/"]');
          f.insertBefore(voce(), priv ? priv.nextSibling : null);
        }
      }
      mioPiede.hidden = true;
    } else {
      if (!mioPiede.querySelector(".sg-voce")) mioPiede.appendChild(voce());
      mioPiede.hidden = false;
    }
    if (SITO) document.body.classList.toggle("sg-col-piede", !!f);
  }
  var osserva = SITO ? document.body : main;
  if (osserva && root.MutationObserver) new root.MutationObserver(sistemaVoce).observe(osserva, { childList: true, subtree: true });
  sistemaVoce();
  document.body.classList.add("sg-on");
  if (SITO) document.body.classList.add("sg-sito");

  var $ = function (id) { return document.getElementById(id); };
  var msg = $("sg-msg"), n = $("sg-n"), invia = $("sg-invia"), esito = $("sg-esito"), file = $("sg-file"), boxShot = $("sg-shot");

  function nota() {
    $("sg-nota").innerHTML = esc(shot ? T.notaSchermata : T.nota) + ' <a href="/privacy/" target="_blank" rel="noopener">Privacy</a>';
  }
  function shotVuoto() {
    shot = null;
    boxShot.className = "sg-shot";
    boxShot.innerHTML = '<button type="button" class="sg-scegli" id="sg-scegli"><span class="sg-shot-t">' + esc(T.schermata) +
      '</span><span class="sg-shot-s">' + esc(T.schermataCome) + "</span></button>";
    $("sg-scegli").addEventListener("click", function () { file.click(); });
    nota();
  }
  function shotPieno(r) {
    shot = r.url;
    boxShot.className = "sg-shot pieno";
    boxShot.innerHTML = '<img alt="' + esc(T.schermataAlt) + '" src="' + r.url + '"><div class="sg-shot-riga"><span>' + r.w + "×" + r.h + " · " + r.kb +
      ' KB</span><button type="button" class="' + (SITO ? "" : "btn piccolo ") + 'sg-togli" id="sg-togli">' + esc(T.togli) + "</button></div>";
    $("sg-togli").addEventListener("click", function () { shotVuoto(); try { $("sg-scegli").focus(); } catch (e) { /* niente */ } });
    nota();
  }

  /* Ridotta e compressa PRIMA di partire, come nell'editor: lato lungo 1600 px, JPEG; se resta troppo pesante si
     scende di qualità e di misura. Fondo bianco: un PNG trasparente in JPEG verrebbe nero. */
  function disegna(sorgente, w, h) {
    var tentativi = [[LATO_MAX, 0.75], [LATO_MAX, 0.6], [1200, 0.6], [900, 0.5]];
    for (var i = 0; i < tentativi.length; i++) {
      var m = misureRidotte(w, h, tentativi[i][0]);
      var c = document.createElement("canvas"); c.width = m.w; c.height = m.h;
      var g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, m.w, m.h); g.drawImage(sorgente, 0, 0, m.w, m.h);
      var url = c.toDataURL("image/jpeg", tentativi[i][1]);
      if (/^data:image\/jpeg;base64,/.test(url) && url.length <= MAX_SHOT_CHARS) return { url: url, w: m.w, h: m.h, kb: Math.round(url.length * 0.75 / 1024) };
    }
    return null;
  }
  function daFile(blob) {
    if (root.createImageBitmap) {
      return root.createImageBitmap(blob).then(function (b) { return disegna(b, b.width, b.height); }, function () { return daFileLento(blob); });
    }
    return daFileLento(blob);
  }
  /* senza createImageBitmap: FileReader → data: (la CSP delle pagine ammette data:, non blob:) */
  function daFileLento(blob) {
    return new Promise(function (ok, no) {
      var fr = new FileReader();
      fr.onload = function () {
        var im = new Image();
        im.onload = function () { ok(disegna(im, im.naturalWidth, im.naturalHeight)); };
        im.onerror = no; im.src = fr.result;
      };
      fr.onerror = no; fr.readAsDataURL(blob);
    });
  }
  function metti(blob) {
    if (!blob || !/^image\//.test(blob.type || "")) return mostraEsito(T.nonImmagine);
    return daFile(blob).then(function (r) {
      if (!r) return mostraEsito(T.immagineNo);
      esito.hidden = true; shotPieno(r);
    }, function () { mostraEsito(T.immagineNo); });
  }
  file.addEventListener("change", function () { if (file.files && file.files[0]) metti(file.files[0]); file.value = ""; });
  /* cambio di lingua sulla stessa pagina (#it / #en): si riscrivono solo le parole, il messaggio scritto resta */
  if (SITO) root.addEventListener("hashchange", function () {
    var l = linguaOra(); if (l === lingua) return;
    lingua = l; T = testi(pagina, lingua);
    var q = function (sel, testo) { [].forEach.call(document.querySelectorAll(sel), function (x) { x.textContent = testo; }); };
    q(".sg-tasto-t, #sg-titolo, .sg-voce", T.titolo); tasto.setAttribute("aria-label", T.titolo);
    q("#sg-chiudi, #sg-ok", T.chiudi); q('label[for="sg-msg"]', T.etichetta); msg.placeholder = T.segnaposto;
    pan.querySelector(".sg-tipi").setAttribute("aria-label", T.tipiNome);
    T.tipi.forEach(function (t) { q('.sg-tipo[data-hint="' + t[0] + '"]', t[1]); });
    q("#sg-invia", inviando ? T.inviando : T.invia); q("#sg-grazie-t", T.grazie); q("#sg-grazie-t + p", T.grazieDopo);
    if (shot) { q("#sg-togli", T.togli); boxShot.querySelector("img").alt = T.schermataAlt; nota(); } else shotVuoto();
    mostraEsito("");
  });

  /* incolla: solo col pannello aperto, e solo se negli appunti c'è un'immagine (il testo va nella casella come sempre) */
  document.addEventListener("paste", function (e) {
    if (!aperto) return;
    var it = [].slice.call((e.clipboardData || {}).items || []).filter(function (i) { return i.kind === "file" && /^image\//.test(i.type || ""); })[0];
    if (it) { e.preventDefault(); metti(it.getAsFile()); }
  });

  function mostraEsito(t) { esito.textContent = t; esito.hidden = !t; }

  /* --- sul computer il riquadro sta sopra la barra «Avanti / Prenota» della scheda: mai coprirla --- */
  var barra = $("bgl-barra");
  function posiziona() {
    var h = barra && !barra.hidden ? barra.getBoundingClientRect().height : 0;
    if (h > 0) document.body.style.setProperty("--sg-giu", Math.ceil(h + 12) + "px");
    else document.body.style.removeProperty("--sg-giu");
  }
  if (barra) {
    if (root.ResizeObserver) new root.ResizeObserver(posiziona).observe(barra);
    if (root.MutationObserver) new root.MutationObserver(posiziona).observe(barra, { attributes: true, attributeFilter: ["hidden"], childList: true, subtree: true });
  }
  root.addEventListener("resize", posiziona);
  posiziona();

  /* --- aprire e chiudere --- */
  function focalizzabili() {
    return [].slice.call(pan.querySelectorAll("button, textarea, input:not([type=hidden]):not([tabindex='-1']), a[href]"))
      .filter(function (x) { return !x.disabled && x.offsetParent !== null; });
  }
  function espanso(v) {
    tasto.setAttribute("aria-expanded", String(v));
    [].forEach.call(document.querySelectorAll(".sg-voce"), function (b) { b.setAttribute("aria-expanded", String(v)); });
  }
  function apri(da) {
    if (aperto) return;
    aperto = true;
    chiamante = da || tasto;
    posiziona();
    pan.hidden = false;
    var modale = !computer.matches;
    velo.hidden = !modale;
    pan.setAttribute("aria-modal", modale ? "true" : "false");
    document.body.classList.toggle("sg-aperto", modale);
    espanso(true);
    if (!$("sg-grazie").hidden) { $("sg-grazie").hidden = true; $("sg-modulo").hidden = false; }
    setTimeout(function () { try { msg.focus({ preventScroll: true }); } catch (e) { msg.focus(); } }, 30);
  }
  function chiudi(rimettiFuoco) {
    if (!aperto) return;
    aperto = false;
    pan.hidden = true; velo.hidden = true;
    document.body.classList.remove("sg-aperto");
    espanso(false);
    var dove = chiamante && document.contains(chiamante) && chiamante.offsetParent !== null ? chiamante
      : (computer.matches ? tasto : document.querySelector(".sg-voce"));
    if (rimettiFuoco !== false && dove) { try { dove.focus({ preventScroll: true }); } catch (e) { dove.focus(); } }
  }
  tasto.addEventListener("click", function () { if (aperto) chiudi(); else apri(tasto); });
  $("sg-chiudi").addEventListener("click", function () { chiudi(); });
  $("sg-ok").addEventListener("click", function () { chiudi(); });
  velo.addEventListener("click", function () { chiudi(); });
  /* Esc chiude, ovunque sia il fuoco; ma una finestra di conferma dell'area aperta sopra ha la precedenza */
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape" || !aperto || document.querySelector(".gst-dlg-ov")) return;
    e.preventDefault(); chiudi(pan.contains(document.activeElement) || document.activeElement === chiamante || document.activeElement === document.body);
  });
  pan.addEventListener("keydown", function (e) {
    if (e.key === "Tab" && pan.getAttribute("aria-modal") === "true") {   /* sul telefono il fuoco resta nel pannello */
      var f = focalizzabili(); if (!f.length) return;
      var primo = f[0], ultimo = f[f.length - 1];
      if (e.shiftKey && document.activeElement === primo) { e.preventDefault(); ultimo.focus(); }
      else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primo.focus(); }
    }
  });
  /* passando da computer a telefono (o ruotando) col pannello aperto: si riapre nella forma giusta */
  var cambio = function () { if (aperto) { var c = chiamante; chiudi(false); apri(c); } };
  if (computer.addEventListener) computer.addEventListener("change", cambio); else if (computer.addListener) computer.addListener(cambio);

  msg.addEventListener("input", function () { n.textContent = msg.value.length; if (!esito.hidden && msg.value.trim().length >= MIN) mostraEsito(""); });
  [].forEach.call(pan.querySelectorAll(".sg-tipo"), function (b) {
    b.addEventListener("click", function () {
      hint = hint === b.getAttribute("data-hint") ? null : b.getAttribute("data-hint");
      [].forEach.call(pan.querySelectorAll(".sg-tipo"), function (x) { x.setAttribute("aria-pressed", String(x.getAttribute("data-hint") === hint)); });
    });
  });

  /* --- dove si è (letto al momento dell'invio: l'area cambia vista senza ricaricare) --- */
  function dove() {
    var q = new URLSearchParams(location.search), d = {};
    if (pagina === "gestione") {
      var A = root.GST && root.GST.app, D = A && A.dati;
      d.vista = q.get("v") || "elenco";
      if (D && D.org) d.org = D.org.slug;
      var id = q.get("id"), ev = id && D && (D.spettacoli || []).filter(function (x) { return x.id === id; })[0];
      if (ev) { d.spettacolo = ev.slug_breve; d.slug = ev.slug; }
    } else if (pagina !== "mie" && pagina !== "sito") {
      d.org = q.get("o"); d.spettacolo = q.get("s"); d.slug = q.get("e");
      var b = barra && !barra.hidden && barra.getAttribute("data-modo");
      if (b) d.schermata = b;
    }
    return d;
  }
  /* Con una sessione (Google del pubblico o organizzatore) il server ricava l'account dal token, come nell'editor;
     senza, nessuna intestazione (come l'editor: submit-feedback non chiede il JWT). supabase-js si carica solo se
     nel browser c'è davvero una sessione salvata, e si aspetta al massimo 5 secondi. */
  function tokenSessione() {
    var c = false;
    try { c = !!(ACC && ACC.sessioneSalvata(root.localStorage, cfg.api)); } catch (e) { c = false; }
    if (!c) return Promise.resolve(null);
    return ACC.conLimite(ACC.token(cfg), 5000, null).then(null, function () { return null; });
  }

  invia.addEventListener("click", function () {
    if (inviando) return;
    var err = erroreMessaggio(msg.value, lingua);
    if (err) { mostraEsito(err); msg.focus(); return; }
    inviando = true; invia.disabled = true; invia.textContent = T.inviando; mostraEsito("");
    var body = corpo({
      messaggio: msg.value, hint: hint, honeypot: $("sg-hp").value, screenshot: shot, pagina: pagina, dove: dove(),
      href: location.href, userAgent: navigator.userAgent, viewport: innerWidth + "x" + innerHeight, lingua: navigator.language
    });
    tokenSessione().then(function (tok) {
      var h = { "Content-Type": "application/json" };
      if (tok) h.Authorization = "Bearer " + tok;
      return fetch(urlInvio(cfg.api), { method: "POST", headers: h, body: JSON.stringify(body), credentials: "omit", referrerPolicy: "no-referrer" });
    }).then(function (r) {
      return r.json().then(function (j) { return { status: r.status, j: j }; }, function () { return { status: r.status, j: {} }; });
    }).then(function (r) {
      var e = esitoInvio(r.status, r.j, lingua);
      if (!e.ok) return mostraEsito(e.testo);
      msg.value = ""; n.textContent = "0"; hint = null; shotVuoto();
      [].forEach.call(pan.querySelectorAll(".sg-tipo"), function (x) { x.setAttribute("aria-pressed", "false"); });
      $("sg-modulo").hidden = true; $("sg-grazie").hidden = false;
      try { $("sg-grazie-t").focus(); } catch (x) { /* niente */ }
    }, function () {
      mostraEsito(esitoInvio(0, null, lingua).testo);
    }).then(function () { inviando = false; invia.disabled = false; invia.textContent = T.invia; });
  });

  shotVuoto();
})(typeof globalThis !== "undefined" ? globalThis : this);
