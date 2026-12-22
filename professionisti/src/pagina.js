/* «Professionisti in zona» — la pagina (lotto 2). Tre stati, uno solo alla volta:
     · raccolta SPENTA (di serie) o visitatore senza accesso: la spiegazione e «Siamo all'inizio, apriamo presto», niente modulo;
     · raccolta aperta per me (account in anteprima, o interruttore acceso): il modulo «Metti la tua scheda in elenco» in due passi;
     · raccolta chiusa ma ho già una scheda: solo «Togli la scheda» (chi ha una scheda può sempre toglierla).
   Si disegna SOLO con createElement/textContent (mai innerHTML). Regole pure in src/valida.js, dati in src/api.js. */
(function () {
  "use strict";
  var ACC = window.BGLAccesso, R = window.PROruoli, V = window.PROvalida, C = window.PROcomuni, A = window.PROapi;
  var app = document.getElementById("pro-app");
  var cfg = A.configura(location.hostname, location.search);
  var api = A.crea(cfg);
  var S = { uid: null, stato: null, mia: null, f: V.vuota(), ind: null, passo: 1, conferma: false, occupato: false, errore: "", lista: [], listaAperta: false, sel: -1 };

  /* ---------------------------------------------------------------- attrezzi DOM */
  function h(tag, attr, figli) {
    var e = document.createElement(tag);
    Object.keys(attr || {}).forEach(function (k) {
      var v = attr[k];
      if (k === "class") e.className = v; else if (k === "text") e.textContent = v;
      else if (k.slice(0, 2) === "on" && typeof v === "function") e.addEventListener(k.slice(2), v);
      else if (v === true) e.setAttribute(k, ""); else if (v !== false && v != null) e.setAttribute(k, v);
    });
    (figli || []).forEach(function (f) { if (f != null) e.appendChild(typeof f === "string" ? document.createTextNode(f) : f); });
    return e;
  }
  function vuota(n) { while (n.firstChild) n.removeChild(n.firstChild); }
  var tt = null;
  function toast(m) { var t = document.getElementById("pro-toast"); t.textContent = m; t.hidden = false; clearTimeout(tt); tt = setTimeout(function () { t.hidden = true; }, 3400); }
  function titolo(lead) { return [h("h1", { text: "Professionisti in zona" }), h("p", { class: "lead", text: lead })]; }
  function disegna(nodi) { vuota(app); nodi.forEach(function (n) { if (n) app.appendChild(n); }); }

  /* ---------------------------------------------------------------- stati senza modulo */
  function spiegazione(extra) {
    return h("div", { class: "pro-spiega" }, [
      h("p", { text: "Chi usa stageplot.it lavora nello spettacolo: tecnici, musicisti, DJ, aziende di noleggio. Chi vuole può mettere una piccola scheda in elenco, con pochi dati, per essere trovato da chi cerca un professionista in una certa zona." }),
      h("ul", {}, [
        h("li", { text: "Volontario: nome, ruoli, comune e raggio d'azione. Il resto solo se lo scrivi tu." }),
        h("li", { text: "Mai email, telefono o indirizzo in vista: i contatti passano da stageplot.it." }),
        h("li", { text: "Solo per maggiorenni; la scheda la vedono gli utenti registrati e non compare su Google." }),
        h("li", { text: "Si toglie con un clic, e la scheda viene cancellata." })
      ]),
      extra || null
    ]);
  }
  function avvisoInizio(piccolo) {
    return h("p", { class: "pro-inizio" }, [h("span", {}, [h("strong", { text: "Siamo all'inizio, apriamo presto. " }), piccolo || "Stiamo preparando l'elenco: non serve fare niente adesso."])]);
  }
  function statoSpento(fuori) {
    var extra = [avvisoInizio()];
    if (fuori) extra.push(h("p", {}, [h("button", { class: "pro-link-btn", type: "button", text: "Hai già un account? Accedi", onclick: accedi })]));
    disegna(titolo("Un elenco volontario di chi lavora nello spettacolo, per zona e raggio d'azione.").concat([spiegazione(h("div", {}, extra))]));
  }
  function statoSenzaRete() {
    disegna(titolo("Un elenco volontario di chi lavora nello spettacolo.").concat([
      h("p", { class: "pro-nota", text: "Non riesco a collegarmi. Controlla la rete e riprova." }),
      h("button", { class: "btn", type: "button", text: "Riprova", onclick: avvia })]));
  }
  function accedi() { ACC.accedi(cfg, "/professionisti/").then(null, function () { toast("Non riesco ad aprire l'accesso: riprova."); }); }

  /* ---------------------------------------------------------------- solo «togli» (raccolta chiusa, scheda già presente) */
  function statoSoloTogli() {
    var nome = S.mia && S.mia.nome_mostrato;
    disegna(titolo("Hai una scheda in elenco.").concat([
      h("p", { class: "pro-nota", text: "«" + (nome || "") + "» · la raccolta delle schede è ferma per ora: puoi solo toglierla." }),
      avvisoInizio("Le modifiche riapriranno con l'elenco."),
      S.errore ? h("p", { class: "errore", role: "alert", text: S.errore }) : null,
      h("div", { class: "pro-azioni" }, [azioneTogli()])]));
  }

  /* ---------------------------------------------------------------- il modulo */
  function comuneScelto() { return S.ind && S.f.comune ? S.ind.perIstat[S.f.comune] || null : null; }
  function aggiorna() { ridisegnaAnteprima(); aggiornaAzioni(); }
  function cambia(x) { S.f = V.ripulisci(Object.assign({}, S.f, x)); S.errore = ""; }

  function chipRuoli() {
    var pieno = S.f.ruoli.length >= R.MAX_RUOLI;
    return R.RUOLI.map(function (r) {
      var on = S.f.ruoli.indexOf(r[0]) >= 0;
      return h("button", { class: "chip", type: "button", "aria-pressed": on ? "true" : "false", disabled: !on && pieno, text: r[1],
        onclick: function () {
          var n = on ? S.f.ruoli.filter(function (x) { return x !== r[0]; }) : S.f.ruoli.concat([r[0]]);
          cambia({ ruoli: n }); ridisegnaPasso1();
        } });
    });
  }
  function sottoRuoli() {
    var out = [];
    if (S.f.ruoli.indexOf("musicista") >= 0) {
      var sel = h("select", { id: "pro-strumento", "aria-label": "Aggiungi uno strumento" }, [h("option", { value: "", text: "Aggiungi uno strumento (fino a " + R.MAX_STRUMENTI + ")…" })]);
      R.STRUMENTI.forEach(function (s) { if (S.f.strumenti.indexOf(s[0]) < 0) sel.appendChild(h("option", { value: s[0], text: s[1] })); });
      sel.disabled = S.f.strumenti.length >= R.MAX_STRUMENTI;
      sel.addEventListener("change", function () { if (sel.value) { cambia({ strumenti: S.f.strumenti.concat([sel.value]) }); ridisegnaPasso1(); } });
      out.push(h("div", { class: "pro-campo pro-sub pro-strum" }, [
        h("div", { class: "etic" }, [h("span", { text: "Strumento" }), h("span", { class: "nota", text: "fino a " + R.MAX_STRUMENTI })]),
        h("div", { class: "pro-chips", style: S.f.strumenti.length ? "margin-bottom:6px" : null }, S.f.strumenti.map(function (c) {
          return h("button", { class: "chip x", type: "button", "aria-label": "Togli " + R.nome(R.STRUMENTI, c), text: R.nome(R.STRUMENTI, c),
            onclick: function () { cambia({ strumenti: S.f.strumenti.filter(function (x) { return x !== c; }) }); ridisegnaPasso1(); } });
        })), sel]));
    }
    if (S.f.ruoli.indexOf("dj") >= 0) {
      var pieno = S.f.generi.length >= R.MAX_GENERI;
      out.push(h("div", { class: "pro-campo pro-sub" }, [
        h("div", { class: "etic" }, [h("span", { text: "Generi" }), h("span", { class: "nota", text: "facoltativo, fino a " + R.MAX_GENERI })]),
        h("div", { class: "pro-chips" }, R.GENERI.map(function (g) {
          var on = S.f.generi.indexOf(g[0]) >= 0;
          return h("button", { class: "chip", type: "button", "aria-pressed": on ? "true" : "false", disabled: !on && pieno, text: g[1],
            onclick: function () { cambia({ generi: on ? S.f.generi.filter(function (x) { return x !== g[0]; }) : S.f.generi.concat([g[0]]) }); ridisegnaPasso1(); } });
        }))]));
    }
    return out;
  }
  function segRaggio() {
    return h("div", { class: "pro-seg", role: "radiogroup", "aria-label": "Fin dove ti sposti" }, R.RAGGI.map(function (r) {
      return h("button", { type: "button", role: "radio", "aria-checked": S.f.raggio === r[0] ? "true" : "false", text: r[0] == null ? "Italia" : String(r[0]),
        title: r[1], "aria-label": r[1], onclick: function () { cambia({ raggio: r[0] }); ridisegnaPasso1(); } });
    }));
  }

  /* campo «Comune di base»: casella + elenco di suggerimenti (si carica comuni.json alla prima digitazione) */
  function campoComune() {
    var c = comuneScelto();
    var inp = h("input", { type: "text", id: "pro-comune", autocomplete: "off", autocapitalize: "off", spellcheck: "false", role: "combobox", "aria-expanded": "false", "aria-controls": "pro-lista", "aria-autocomplete": "list",
      placeholder: "Scrivi il nome del comune", value: c ? C.etichetta(c) : (S._testoComune || "") });
    var lista = h("ul", { class: "pro-lista", id: "pro-lista", role: "listbox", hidden: true });
    function mostra(voci, vuoto) {
      vuota(lista); S.lista = voci; S.sel = voci.length ? 0 : -1;
      voci.forEach(function (v, i) {
        lista.appendChild(h("li", { role: "presentation" }, [h("button", { type: "button", role: "option", "aria-selected": i === 0 ? "true" : "false", onmousedown: function (e) { e.preventDefault(); scegli(v); }, onclick: function () { scegli(v); } },
          [h("span", { text: v.nome }), h("span", { class: "prov", text: v.prov + " · " + v.regione })])]));
      });
      if (!voci.length && vuoto) lista.appendChild(h("li", { class: "vuoto", text: vuoto }));
      lista.hidden = !(voci.length || vuoto); inp.setAttribute("aria-expanded", lista.hidden ? "false" : "true");
    }
    function chiudi() { lista.hidden = true; inp.setAttribute("aria-expanded", "false"); }
    function scegli(v) { S._testoComune = ""; cambia({ comune: v.istat }); inp.value = C.etichetta(v); chiudi(); aggiorna(); }
    function evidenzia(n) {
      var bs = lista.querySelectorAll("button"); if (!bs.length) return;
      S.sel = (n + bs.length) % bs.length;
      Array.prototype.forEach.call(bs, function (b, i) { b.setAttribute("aria-selected", i === S.sel ? "true" : "false"); });
      bs[S.sel].scrollIntoView({ block: "nearest" });
    }
    inp.addEventListener("input", function () {
      S._testoComune = inp.value;
      if (S.f.comune) { cambia({ comune: "" }); aggiorna(); }
      if (C.norma(inp.value).length < 2) { chiudi(); return; }
      C.carica().then(function (ind) { S.ind = ind; mostra(C.cerca(ind, inp.value, 8), "Nessun comune con questo nome."); },
        function () { mostra([], "Non riesco a caricare l'elenco dei comuni: riprova."); });
    });
    inp.addEventListener("keydown", function (e) {
      if (lista.hidden) return;
      if (e.key === "ArrowDown") { e.preventDefault(); evidenzia(S.sel + 1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); evidenzia(S.sel - 1); }
      else if (e.key === "Enter") { if (S.lista[S.sel]) { e.preventDefault(); scegli(S.lista[S.sel]); } }
      else if (e.key === "Escape") { chiudi(); }
    });
    inp.addEventListener("blur", function () { setTimeout(chiudi, 120); });
    return h("div", { class: "pro-campo" }, [h("label", { for: "pro-comune" }, [h("span", { text: "Comune di base" })]), h("div", { class: "pro-combo" }, [inp, lista]),
      h("p", { class: "aiuto", text: "Si vede il comune, mai l'indirizzo." })]);
  }

  function passo1() {
    var nome = h("input", { type: "text", id: "pro-nome", maxlength: "60", autocomplete: "off", value: S.f.nome, placeholder: "Nome e cognome, nome d'arte o azienda" });
    nome.addEventListener("input", function () { S.f.nome = nome.value; aggiorna(); });
    return h("section", { class: "pro-passo passo-1", "aria-labelledby": "pro-p1" }, [
      h("h2", { id: "pro-p1" }, ["Cosa fai e dove", h("span", { class: "pro-n", text: " · 1 di 2" })]),
      h("div", { class: "pro-campo" }, [h("label", { for: "pro-nome" }, [h("span", { text: "Nome che si vede" })]), nome]),
      h("div", { class: "pro-campo", id: "pro-ruoli" }, [h("div", { class: "etic" }, [h("span", { text: "Cosa fai" }), h("span", { class: "nota", text: "fino a " + R.MAX_RUOLI })]),
        h("div", { class: "pro-chips", id: "pro-chips-ruoli" }, chipRuoli()), h("div", { id: "pro-sotto" }, sottoRuoli())]),
      h("div", { id: "pro-comune-box" }, [campoComune()]),
      h("div", { class: "pro-campo" }, [h("div", { class: "etic" }, [h("span", { text: "Fin dove ti sposti" }), h("span", { class: "nota", text: "chilometri dal comune" })]), h("div", { id: "pro-raggio" }, [segRaggio()])]),
      h("div", { class: "pro-azioni solo-tel" }, [h("button", { class: "btn primary", id: "pro-avanti", type: "button", text: "Avanti", onclick: function () { vaiPasso(2); } })])
    ]);
  }
  function ridisegnaPasso1() {
    var a = document.getElementById("pro-chips-ruoli"), b = document.getElementById("pro-sotto"), c = document.getElementById("pro-raggio");
    if (!a) return;
    vuota(a); chipRuoli().forEach(function (n) { a.appendChild(n); });
    vuota(b); sottoRuoli().forEach(function (n) { b.appendChild(n); });
    vuota(c); c.appendChild(segRaggio());
    aggiorna();
  }

  function cardAnteprima() {
    var p = V.anteprima(S.f, comuneScelto());
    var vuotaCard = !p.nome && !p.ruoli.length;
    if (vuotaCard) return h("div", { class: "pro-card", "aria-label": "Anteprima" }, [h("p", { class: "vuota", text: "Man mano che compili, qui vedi la scheda così come la vedono gli altri." })]);
    var chip = p.ruoli.map(function (t) { return h("span", { class: "chip piccola", text: t }); })
      .concat(p.strumenti.map(function (t) { return h("span", { class: "chip piccola", text: t }); }), p.generi.map(function (t) { return h("span", { class: "chip piccola", text: t }); }));
    return h("div", { class: "pro-card", "aria-label": "Anteprima della scheda" }, [
      h("div", { class: "testa" }, [h("div", { class: "avatar", "aria-hidden": "true", text: p.iniziali }),
        h("div", { class: "chi" }, [h("strong", { text: p.nome || "Il tuo nome" }), h("span", { text: (p.luogo ? p.luogo + " · " : "") + p.raggio })])]),
      chip.length ? h("div", { class: "chip-riga" }, chip) : null,
      p.descrizione ? h("p", { class: "desc", text: p.descrizione }) : null,
      p.link ? h("p", { class: "desc", text: p.link }) : null,
      h("div", { class: "piede" }, [h("span", { class: "finto", "aria-hidden": "true", text: "Chiedi contatto · presto" }), h("span", { text: "Su stageplot.it dal 2026" })])]);
  }
  function ridisegnaAnteprima() {
    var box = document.getElementById("pro-anteprima"); if (box) { vuota(box); box.appendChild(cardAnteprima()); }
    var st = document.getElementById("pro-stato");
    if (st) { st.textContent = V.rigaStato(S.f, comuneScelto(), !!S.mia); st.setAttribute("data-on", S.mia && !S.f.inPausa ? "true" : "false"); st.setAttribute("data-pub", S.mia ? "true" : "false"); }
    var cnt = document.getElementById("pro-conta"); if (cnt) cnt.textContent = V.lungh(S.f.descrizione) + " / " + R.MAX_DESCRIZIONE;
    var er = document.getElementById("pro-err-descr"), v = V.valida(S.f).errori;
    if (er) { er.textContent = v.descrizione || ""; er.hidden = !v.descrizione; }
    var d = document.getElementById("pro-descr"); if (d) d.setAttribute("aria-invalid", v.descrizione ? "true" : "false");
    var el = document.getElementById("pro-err-link"); if (el) { el.textContent = v.link || ""; el.hidden = !v.link; }
  }
  function primoMancante() {
    var v = V.valida(S.f).errori;
    if (v.nome) return v.nome; if (v.ruoli) return v.ruoli; if (v.strumenti) return v.strumenti; if (v.comune) return v.comune; if (v.raggio) return v.raggio;
    if (v.descrizione) return v.descrizione; if (v.link) return v.link;
    if (!S.f.maggiorenne) return "Conferma di avere almeno 18 anni.";
    if (!S.f.consenso) return "Per pubblicare serve il tuo consenso.";
    return "";
  }
  function aggiornaAzioni() {
    var b = document.getElementById("pro-pubblica"), w = document.getElementById("pro-perche"), ok = V.puoPubblicare(S.f);
    if (b) { b.disabled = !ok || S.occupato; }
    if (w) w.textContent = ok ? "" : primoMancante();
  }

  function azioneTogli() {
    if (S.conferma) {
      return h("span", { class: "pro-conferma" }, [h("span", { text: "Cancellare la scheda?" }),
        h("button", { class: "btn pericolo", type: "button", id: "pro-togli-si", text: "Sì, togli", onclick: togli }),
        h("button", { class: "btn secondario", type: "button", text: "No", onclick: function () { S.conferma = false; riDisegnaTutto(); } })]);
    }
    return h("button", { class: "btn secondario", type: "button", id: "pro-togli", text: "Togli la scheda", onclick: function () { S.conferma = true; var t = document.getElementById("pro-toast"); if (t) t.hidden = true; riDisegnaTutto(); } });
  }

  function passo2() {
    var descr = h("textarea", { id: "pro-descr", rows: "2", maxlength: String(R.MAX_DESCRIZIONE + 40), placeholder: "Es.: fonico di sala e di palco, 12 anni tra teatri e piazze." }, []);
    descr.value = S.f.descrizione;
    descr.addEventListener("input", function () { S.f.descrizione = descr.value; aggiorna(); });
    var c18 = h("input", { type: "checkbox", id: "pro-18" }); c18.checked = !!S.f.maggiorenne;
    c18.addEventListener("change", function () { S.f.maggiorenne = c18.checked; aggiornaAzioni(); });
    var cc = h("input", { type: "checkbox", id: "pro-consenso" }); cc.checked = !!S.f.consenso;
    cc.addEventListener("change", function () { S.f.consenso = cc.checked; aggiornaAzioni(); });
    var link = h("input", { type: "url", id: "pro-link", placeholder: "https://…", value: S.f.link, autocomplete: "off" });
    link.addEventListener("input", function () { S.f.link = link.value; aggiorna(); });
    var pausa = h("input", { type: "checkbox", id: "pro-pausa" }); pausa.checked = !!S.f.inPausa;
    pausa.addEventListener("change", function () { S.f.inPausa = pausa.checked; aggiorna(); });
    var esiste = !!S.mia;
    return h("section", { class: "pro-passo passo-2", "aria-labelledby": "pro-p2" }, [
      h("h2", { id: "pro-p2" }, ["Così ti vedono gli altri", h("span", { class: "pro-n", text: " · 2 di 2" })]),
      h("div", { id: "pro-anteprima" }, [cardAnteprima()]),
      h("div", { class: "pro-campo" }, [h("label", { for: "pro-descr" }, [h("span", { text: "Due righe su di te" }), h("span", { class: "nota" }, [h("span", { id: "pro-conta", text: V.lungh(S.f.descrizione) + " / " + R.MAX_DESCRIZIONE })])]), descr,
        h("p", { class: "errore", id: "pro-err-descr", hidden: true })]),
      h("div", { class: "pro-check" }, [c18, h("label", { for: "pro-18", text: "Ho almeno 18 anni e lavoro nello spettacolo, in proprio o con un'azienda." })]),
      h("div", { class: "pro-check" }, [cc, h("label", { for: "pro-consenso" }, ["Acconsento a mostrare questa scheda agli utenti registrati di stageplot.it. Email e telefono non si vedono mai. Posso toglierla quando voglio. ",
        h("a", { href: "/privacy/", target: "_blank", rel: "noopener", text: "Informativa" })])]),
      h("details", { class: "pro-altre" }, [h("summary", { text: "Altre opzioni" }),
        h("div", { class: "pro-campo", style: "margin-top:8px" }, [h("label", { for: "pro-link" }, [h("span", { text: "Sito o pagina" }), h("span", { class: "nota", text: "facoltativo" })]), link, h("p", { class: "errore", id: "pro-err-link", hidden: true })]),
        h("div", { class: "pro-check" }, [pausa, h("label", { for: "pro-pausa", text: "In pausa: non compari, la scheda resta." })])]),
      h("p", { class: "pro-stato", id: "pro-stato", "data-on": "false", "data-pub": "false", text: V.rigaStato(S.f, comuneScelto(), !!S.mia) }),
      S.stato && !S.stato.ricerca ? avvisoInizio(h("span", {}, ["La ricerca si apre quando in una zona ci sono abbastanza persone.", h("span", { class: "solo-pc", text: " Te lo diciamo qui, senza mandarti mail." })])) : null,
      h("div", { class: "pro-azioni" }, [
        h("button", { class: "btn secondario solo-tel", type: "button", text: "Indietro", onclick: function () { vaiPasso(1); } }),
        S.conferma ? null : h("button", { class: "btn primary", id: "pro-pubblica", type: "button", text: esiste ? "Salva le modifiche" : "Pubblica la scheda", disabled: true, onclick: pubblica }),
        esiste ? h("span", { id: "pro-togli-box" }, [azioneTogli()]) : null]),
      h("p", { class: "pro-perche", id: "pro-perche", "aria-live": "polite" }),
      S.errore ? h("p", { class: "errore", role: "alert", text: S.errore }) : null
    ]);
  }

  function vaiPasso(n) { S.passo = n; var f = document.getElementById("pro-form"); if (f) f.setAttribute("data-passo", String(n)); window.scrollTo(0, 0); }
  function riDisegnaTutto() { if (S.stato && S.stato.raccolta) disegnaForm(); else statoSoloTogli(); }   /* a raccolta chiusa la conferma resta nella schermata «solo togli», non apre il modulo */
  function disegnaForm() {
    var nuovo = !S.mia;
    disegna([h("h1", { text: "Professionisti in zona" }),
      h("p", { class: "lead form-lead", text: nuovo ? "Metti la tua scheda in elenco: pochi dati, solo se vuoi, e la togli quando vuoi." : "La tua scheda in elenco. Puoi cambiarla o toglierla quando vuoi." }),
      h("div", { class: "pro-form", id: "pro-form", "data-passo": String(S.passo) }, [passo1(), passo2()])]);
    aggiorna();
  }

  /* ---------------------------------------------------------------- azioni */
  function pubblica() {
    if (!V.puoPubblicare(S.f) || S.occupato) return;
    S.occupato = true; aggiornaAzioni();
    var esisteva = !!S.mia;
    api.salva(V.aRiga(S.f), S.uid, esisteva).then(function (riga) {
      S.mia = riga; S.occupato = false; S.errore = ""; toast(esisteva ? "Modifiche salvate." : "Scheda pubblicata."); disegnaForm();
    }, function (e) { S.occupato = false; S.errore = A.messaggioErrore(e); disegnaForm(); });
  }
  function togli() {
    S.occupato = true;
    api.togli(S.uid).then(function () {
      S.mia = null; S.conferma = false; S.occupato = false; S.f = V.vuota(); S.passo = 1; S._testoComune = "";
      toast("Scheda tolta: è stata cancellata.");
      if (S.stato && S.stato.raccolta) disegnaForm(); else statoSpento(false);
    }, function (e) { S.occupato = false; S.conferma = false; S.errore = A.messaggioErrore(e); if (S.stato && S.stato.raccolta) disegnaForm(); else statoSoloTogli(); });
  }

  /* ---------------------------------------------------------------- avvio */
  function avvia() {
    disegna([h("h1", { text: "Professionisti in zona" }), h("p", { class: "pro-carico", role: "status", text: "Un momento…" })]);
    ACC.sessione(cfg).then(function (r) {
      var st = ACC.statoAccesso(r);
      if (st === "senza_rete") return statoSenzaRete();
      if (st !== "dentro") return statoSpento(true);
      S.uid = r.sessione.user && r.sessione.user.id;
      return Promise.all([api.stato(), api.mia()]).then(function (x) {
        S.stato = x[0]; S.mia = x[1]; S.f = V.daRiga(S.mia);
        if (!S.stato.raccolta) return S.mia ? statoSoloTogli() : statoSpento(false);
        var pronto = S.mia ? C.carica().then(function (ind) { S.ind = ind; }, function () {}) : Promise.resolve();
        return pronto.then(disegnaForm);
      }, statoSenzaRete);   /* lettura della scheda fallita = niente modulo vuoto (si rischierebbe un conflitto di chiave) */
    }, statoSenzaRete);
  }
  avvia();
})();
