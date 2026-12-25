/* «Professionisti in zona» — regole pure della scheda (lotto 2). Le stesse dei vincoli del database (migrazione 0097): il database
   resta l'ultima parola, qui si dice all'utente PRIMA che cosa non va. Nessun accesso al DOM né alla rete: lo prova Node. */
(function (root) {
  "use strict";
  var R = root.PROruoli || (typeof require === "function" ? require("./ruoli.js") : null);
  var RE_EMAIL = /[^\s@]+@[^\s@]+/;
  var RE_TEL = /[0-9]([\s./()+-]*[0-9]){6,}/;   // 7 cifre o più, anche separate: rifiuta pure «2019 2024» (meglio un «riscrivila» in più)
  var RE_ANNI = /(^|[^0-9])(19|20)[0-9]{2}\s*[-\u2013\u2014./ ]\s*(19|20)[0-9]{2}([^0-9]|$)/;   // «2019-2024», «2019 2024», «2019/2024»: due anni di fila
  var MSG_ANNI = "Gli anni scrivili con «dal 2019 al 2024»: due anni di fila sembrano un numero di telefono.";
  var MSG_CONTATTI = "Email e numeri di telefono non si scrivono qui: i contatti passano da stageplot.it.";

  /* Nel campo «sito» non vanno scorciatoie verso un numero o una chat privata: tel:, wa.me, t.me e numeri di 7 cifre o più (ok di Simone 22/12/2026).
     Stessa regola del vincolo pro_link_chk (migrazione 0109). */
  var RE_LINK_CHAT = /^(https?:\/\/)?([^\/?#@\s]*@)?(www\.)?(wa\.me|t\.me)([\/:?#]|$)/i;
  var MSG_LINK_CONTATTO = "Metti un sito o una pagina social, non un numero di telefono o una chat.";
  function contattoDiretto(l) { l = String(l || "").trim(); return /^tel:/i.test(l) || RE_LINK_CHAT.test(l) || RE_TEL.test(l); }
  function lungh(t) { return Array.from(String(t == null ? "" : t)).length; }
  function contieneContatto(t) { t = String(t == null ? "" : t); return RE_EMAIL.test(t) || RE_TEL.test(t); }
  function unici(a) { var v = {}, ok = true; (a || []).forEach(function (x) { if (v[x]) ok = false; v[x] = 1; }); return ok; }
  function dentro(a, elenco) { return (a || []).every(function (x) { return elenco.some(function (e) { return e[0] === x; }); }); }

  /* Scheda vuota di serie: niente caselle spuntate (PROGETTO § 2.2). */
  function vuota() {
    return { nome: "", ruoli: [], strumenti: [], generi: [], descrizione: "", comune: "", raggio: R.RAGGIO_DI_SERIE, link: "", inPausa: false, maggiorenne: false, consenso: false };
  }
  /* Rimette in ordine una scheda dopo un cambio di ruoli: lo strumento vive solo con «Musicista», i generi solo con «DJ». */
  function ripulisci(f) {
    var x = Object.assign({}, f);
    x.ruoli = (x.ruoli || []).slice(0, R.MAX_RUOLI);
    if (x.ruoli.indexOf("musicista") < 0) x.strumenti = []; else x.strumenti = (x.strumenti || []).slice(0, R.MAX_STRUMENTI);
    if (x.ruoli.indexOf("dj") < 0) x.generi = []; else x.generi = (x.generi || []).slice(0, R.MAX_GENERI);
    return x;
  }
  /* Ritorna { ok, errori: {campo: messaggio} } sui soli campi di contenuto (nome, ruoli, strumenti, generi, comune, raggio, descrizione, link). */
  function valida(f) {
    var e = {}, n = String(f.nome || "").trim();
    if (lungh(n) < 2 || lungh(n) > 60) e.nome = "Scrivi il nome che si vede (da 2 a 60 caratteri).";
    else if (contieneContatto(n)) e.nome = "Nel nome non vanno email né numeri di telefono.";
    var ru = f.ruoli || [];
    if (ru.length < 1) e.ruoli = "Scegli almeno un ruolo.";
    else if (ru.length > R.MAX_RUOLI) e.ruoli = "Al massimo " + R.MAX_RUOLI + " ruoli.";
    else if (!dentro(ru, R.RUOLI) || !unici(ru)) e.ruoli = "Ruolo non valido.";
    var st = f.strumenti || [];
    if (ru.indexOf("musicista") >= 0) {
      if (st.length < 1) e.strumenti = "Scegli almeno uno strumento.";
      else if (st.length > R.MAX_STRUMENTI || !dentro(st, R.STRUMENTI) || !unici(st)) e.strumenti = "Da 1 a " + R.MAX_STRUMENTI + " strumenti dell'elenco.";
    } else if (st.length) e.strumenti = "Lo strumento vale solo per «Musicista».";
    var ge = f.generi || [];
    if (ge.length && (ru.indexOf("dj") < 0 || ge.length > R.MAX_GENERI || !dentro(ge, R.GENERI) || !unici(ge))) e.generi = "Generi: fino a " + R.MAX_GENERI + ", solo per «DJ».";
    if (!/^[0-9]{6}$/.test(String(f.comune || ""))) e.comune = "Scegli il comune dall'elenco.";
    if (!R.RAGGI.some(function (r) { return r[0] === f.raggio; })) e.raggio = "Scegli fin dove ti sposti.";
    var d = String(f.descrizione || "");
    if (lungh(d) > R.MAX_DESCRIZIONE) e.descrizione = "Al massimo " + R.MAX_DESCRIZIONE + " caratteri.";
    else if (contieneContatto(d)) e.descrizione = !RE_EMAIL.test(d) && RE_ANNI.test(d) && !RE_TEL.test(d.replace(RE_ANNI, " ")) ? MSG_ANNI : MSG_CONTATTI;   /* solo se a far scattare il rifiuto sono gli anni, non un vero numero */
    var l = String(f.link || "").trim();
    if (l && contattoDiretto(l)) e.link = MSG_LINK_CONTATTO;
    else if (l && (!/^https:\/\/[^\s"'<>]+$/.test(l) || lungh(l) > R.MAX_LINK)) e.link = "Scrivi un indirizzo che inizia con https://";
    return { ok: Object.keys(e).length === 0, errori: e };
  }
  /* «Pubblica» è acceso solo con i contenuti validi E le due caselle (PROGETTO § 2.2: separate, vuote di serie). */
  function puoPubblicare(f) { return !!(f.maggiorenne === true && f.consenso === true && valida(f).ok); }

  /* Da form a riga del database (solo le colonne che il proprietario può scrivere; user_id lo mette l'api alla creazione). */
  function aRiga(f) {
    var x = ripulisci(f), l = String(x.link || "").trim();
    return { nome_mostrato: String(x.nome).trim(), ruoli: x.ruoli, strumenti: x.strumenti, generi: x.generi, descrizione: String(x.descrizione || "").trim(),
      comune_istat: x.comune, raggio_km: x.raggio, link: l || null, in_pausa: !!x.inPausa, maggiorenne: true, consenso_versione: R.CONSENSO_VERSIONE };
  }
  /* Da riga a form. Le due caselle tornano vuote se la versione del consenso è cambiata: si riaccettano. */
  function daRiga(r) {
    if (!r) return vuota();
    var ok = r.consenso_versione === R.CONSENSO_VERSIONE;
    return { nome: r.nome_mostrato || "", ruoli: r.ruoli || [], strumenti: r.strumenti || [], generi: r.generi || [], descrizione: r.descrizione || "",
      comune: r.comune_istat || "", raggio: r.raggio_km == null ? null : r.raggio_km, link: r.link || "", inPausa: !!r.in_pausa, maggiorenne: ok, consenso: ok };
  }
  function iniziali(nome) {
    var p = String(nome || "").trim().split(/\s+/).filter(Boolean);
    if (!p.length) return "?";
    return (Array.from(p[0])[0] + (p.length > 1 ? Array.from(p[p.length - 1])[0] : "")).toUpperCase();
  }
  /* L'anteprima «Così ti vedono gli altri»: ESATTAMENTE i dati che escono, niente di più (PROGETTO § 1.2). */
  function anteprima(f, comune) {
    var x = ripulisci(f), r = R.RAGGI.filter(function (g) { return g[0] === x.raggio; })[0];
    var luogo = comune ? comune.nome + " (" + comune.prov + ")" : "";
    return {
      iniziali: iniziali(x.nome), nome: String(x.nome || "").trim(), luogo: luogo,
      raggio: x.raggio == null ? "si sposta in tutta Italia" : "si sposta fino a " + x.raggio + " km",
      ruoli: x.ruoli.map(function (c) { return R.nome(R.RUOLI, c); }),
      strumenti: x.strumenti.map(function (c) { return R.nome(R.STRUMENTI, c); }),
      generi: x.generi.map(function (c) { return R.nome(R.GENERI, c); }),
      descrizione: String(x.descrizione || "").trim(), link: String(x.link || "").trim(), raggioNome: r ? r[1] : ""
    };
  }
  /* La riga di stato (regola 7): una sola frase. */
  function rigaStato(f, comune, pubblicata) {
    if (!pubblicata) return "Non sei ancora in elenco";
    var n = (f.ruoli || []).length, c = comune ? comune.nome : "";
    var r = f.raggio == null ? "tutta Italia" : f.raggio + " km";
    return (f.inPausa ? "Scheda in pausa · non compari" : "Scheda attiva · visibile agli utenti registrati") + (c ? " · " + c + ", " + r : "") + " · " + n + (n === 1 ? " ruolo" : " ruoli");
  }
  var API = { vuota: vuota, ripulisci: ripulisci, valida: valida, puoPubblicare: puoPubblicare, aRiga: aRiga, daRiga: daRiga, anteprima: anteprima, rigaStato: rigaStato,
    iniziali: iniziali, contieneContatto: contieneContatto, lungh: lungh };
  root.PROvalida = API;
  if (typeof module === "object" && module && module.exports) module.exports = API;
})(typeof globalThis !== "undefined" ? globalThis : this);
