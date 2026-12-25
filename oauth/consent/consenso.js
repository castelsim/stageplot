/* Pagina di consenso OAuth di stageplot.it (O2, 22/12/2026).
   Il server OAuth di Supabase porta qui chi sta collegando un'app (Claude, ChatGPT…) con `?authorization_id=…`.
   La pagina: (1) chiede l'accesso se l'utente non è dentro, tornando qui con lo stesso id; (2) legge i dettagli
   della richiesta; (3) fa scegliere Consenti / Nega e rimanda l'utente a `redirect_url`.

   Niente localStorage né sessionStorage SUOI: l'id vive solo nell'indirizzo. (La sessione dell'account la tiene
   supabase-js come in tutto il sito; sessionStorage lo usa solo avvio.js per il ritorno da Google e lo svuota.)
   Script classico, nessuna dipendenza: la logica (`leggiId`, `redirectSicuro`, `flusso`) è pura e si prova in Node
   (module.exports); la parte con la pagina parte solo dentro un browser. */
(function (root) {
  "use strict";
  var SB_URL = "https://vsodplqkuvnsdiikvmjb.supabase.co";
  var SB_ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZzb2RwbHFrdXZuc2RpaWt2bWpiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODI2MTkyNjksImV4cCI6MjA5ODE5NTI2OX0.rZmZSvOnrNY3cC2JQ8XnbMTKIfjP5WmtbCtQ6l8zPrc";
  var PERCORSO = "/oauth/consent/";
  /* P8 (25/12/2026): email e password del solo account d'ESEMPIO, per chi rivede il connettore. SPENTO di serie: nessun modulo, nessuna
     chiamata. Acceso, il modulo compare solo se anche il server è acceso (segreti REVISORE_*, funzione `accesso-revisore`): togliere il
     segreto basta a spegnere. Solo in questa pagina, mai nell'editor. Il controllo vero è tutto nella funzione. */
  var ACCESSO_REVISORE = false;

  /* L'id finisce in un percorso dell'API (/oauth/authorizations/<id>): solo caratteri innocui, mai «/», «.», «?». */
  function leggiId(search) {
    var m = /(?:^|[?&])authorization_id=([^&#]*)/.exec(String(search || ""));
    if (!m) return null;
    var v;
    try { v = decodeURIComponent(m[1]); } catch (e) { return null; }
    return /^[A-Za-z0-9_-]{6,256}$/.test(v) ? v : null;
  }

  /* Dove si può essere rimandati: https, oppure http su questo computer (Claude Code ascolta su localhost).
     Mai javascript:, data:, credenziali nell'indirizzo, altri http. */
  function redirectSicuro(url) {
    var u;
    try { u = new URL(String(url)); } catch (e) { return null; }
    if (u.username || u.password) return null;
    if (u.protocol === "https:") return u.href;
    if (u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "[::1]")) return u.href;
    return null;
  }

  /* Ritorno dall'accesso di riserva (PKCE): Supabase torna con `?code=…` e va scambiato, altrimenti la sessione non nasce e si gira in tondo. */
  function leggiCode(search) {
    var m = /(?:^|[?&])code=([^&#]*)/.exec(String(search || ""));
    if (!m) return null;
    var v;
    try { v = decodeURIComponent(m[1]); } catch (e) { return null; }
    return /^[A-Za-z0-9._~-]{6,512}$/.test(v) ? v : null;
  }

  function hostDi(url) { try { return new URL(String(url)).host; } catch (e) { return ""; } }

  var TESTI = {
    it: {
      caricamento: "Un attimo…",
      loginTitolo: "Accedi per continuare",
      loginTesto: "Un'app vuole collegarsi al tuo account stageplot.it. Per decidere devi prima entrare.",
      loginGoogle: "Accedi con Google", loginRiserva: "Usa l'accesso di riserva", loginPartenza: "Ti porto su Google…",
      titolo: "{app} vuole collegarsi al tuo account",
      senzaNome: "Un'app",
      come: "Sei dentro come {email}",
      potra: "Potrà", nonPotra: "Non potrà",
      p1: "creare nuovi stage plot nel tuo account", p2: "vedere l'elenco dei tuoi progetti e leggerli",
      n1: "cancellare i tuoi progetti né sostituire quello che hai già disegnato", n2: "usare le altre parti del tuo account: rubrica, Orchestre, biglietteria, pagamenti",
      nota: "Dopo la scelta tornerai su {host}. Puoi togliere il permesso quando vuoi da «Collega un agente», sezione «App collegate».",
      notaSenzaHost: "Puoi togliere il permesso quando vuoi da «Collega un agente», sezione «App collegate».",
      esci: "Non sei tu? Esci e ricomincia dall'app",
      loginSessione: "La sessione è scaduta. Accedi di nuovo per continuare.",
      consenti: "Consenti", nega: "Nega", invio: "Un attimo…",
      vai: "Ti riporto all'app…",
      eManca: "Questa pagina serve a collegare un'app e si apre solo da quell'app. Torna all'app e riprova.",
      eScaduta: "La richiesta è scaduta o è già stata usata. Torna all'app e ripeti il collegamento.",
      eDest: "L'indirizzo a cui tornare non è sicuro: per prudenza non ti ci porto. Chiudi questa pagina e riprova dall'app.",
      eRete: "Il server non risponde. Controlla la connessione e riprova.",
      eLib: "Il browser non ha caricato la libreria di accesso. Ricarica la pagina.",
      eInvio: "Non è andata: riprova fra poco.",
      riprova: "Riprova",
      revApri: "Accesso per i revisori", revEmail: "Email", revPassword: "Password", revEntra: "Entra",
      revNo: "Email o password non corrette.", revTroppe: "Troppi tentativi: riprova fra un'ora."
    },
    en: {
      caricamento: "One moment…",
      loginTitolo: "Sign in to continue",
      loginTesto: "An app wants to connect to your stageplot.it account. Sign in first to decide.",
      loginGoogle: "Sign in with Google", loginRiserva: "Use the backup sign-in", loginPartenza: "Taking you to Google…",
      titolo: "{app} wants to connect to your account",
      senzaNome: "An app",
      come: "Signed in as {email}",
      potra: "It will be able to", nonPotra: "It will not be able to",
      p1: "create new stage plots in your account", p2: "see the list of your projects and read them",
      n1: "delete your projects or replace what you have already drawn", n2: "use the other parts of your account: contacts, Orchestre, ticketing, payments",
      nota: "After you choose, you will go back to {host}. You can remove the permission at any time from «Connect an agent», section «Connected apps».",
      notaSenzaHost: "You can remove the permission at any time from «Connect an agent», section «Connected apps».",
      esci: "Not you? Sign out and start again from the app",
      loginSessione: "Your session has expired. Sign in again to continue.",
      consenti: "Allow", nega: "Deny", invio: "One moment…",
      vai: "Taking you back to the app…",
      eManca: "This page connects an app and only opens from that app. Go back to the app and try again.",
      eScaduta: "The request has expired or was already used. Go back to the app and connect again.",
      eDest: "The address to return to is not safe, so I will not take you there. Close this page and retry from the app.",
      eRete: "The server is not responding. Check your connection and try again.",
      eLib: "The browser did not load the sign-in library. Reload the page.",
      eInvio: "That did not work: try again in a moment.",
      riprova: "Try again",
      revApri: "Reviewer sign-in", revEmail: "Email", revPassword: "Password", revEntra: "Sign in",
      revNo: "Wrong email or password.", revTroppe: "Too many attempts: try again in an hour."
    }
  };
  function testi(lingua) { return TESTI[String(lingua || "").slice(0, 2).toLowerCase() === "en" ? "en" : "it"]; }
  function riempi(s, d) { return String(s).replace(/\{(\w+)\}/g, function (_, k) { return d && d[k] != null ? d[k] : ""; }); }

  /* L'accesso del revisore visto da qui: `stato()` → il server lo tiene acceso?; `entra(email, password)` → { token_hash } oppure { errore }. */
  function revisoreDa(fetchFn, url) {
    return {
      stato: function () { return fetchFn(url).then(function (r) { return r.json(); }).then(function (d) { return !!(d && d.attivo === true); }); },
      entra: function (email, password) {
        return fetchFn(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: email, password: password }) })
          .then(function (r) {
            return r.json().then(function (d) {
              if (r.ok && d && d.token_hash) return { token_hash: d.token_hash };
              return { errore: r.status === 429 ? "revTroppe" : r.status === 401 ? "revNo" : "eInvio" };
            });
          });
      }
    };
  }

  /* Il flusso, senza pagina. env = { id, sb, accedi(back)→Promise<boolean>, riserva(back), revisore? }.
     ui  = { caricamento(), login({accedi(), riserva()}), revisore?(entra), errore(codice, riprova?), consenso(info, {consenti(), nega()}), vai(url) }. */
  function flusso(env, ui) {
    var id = env.id, sb = env.sb, occupato = false;
    if (!id) { ui.errore("eManca"); return Promise.resolve(); }
    if (!sb || !sb.auth || !sb.auth.oauth) { ui.errore("eLib"); return Promise.resolve(); }
    var back = PERCORSO + "?authorization_id=" + encodeURIComponent(id);
    ui.caricamento();
    function pulisci() { if (env.pulisci) { try { env.pulisci(back); } catch (e) { /* solo l'indirizzo */ } } }
    /* C1: ritorno con ?code= → scambio, poi si toglie il code dall'indirizzo. Se lo scambio fallisce si prosegue: senza sessione esce il login. */
    var scambio = Promise.resolve();
    if (env.code && sb.auth.exchangeCodeForSession) {
      scambio = Promise.resolve().then(function () { return sb.auth.exchangeCodeForSession(env.code); }).then(pulisci, pulisci);
    }

    function dopoScelta(r) {
      if (!r || r.error || !r.data || !r.data.redirect_url) { ui.errore("eInvio"); return false; }
      var u = redirectSicuro(r.data.redirect_url);
      if (!u) { ui.errore("eDest"); return false; }
      ui.vai(u);
      return true;
    }
    function scegli(azione) {
      if (occupato) return Promise.resolve();
      occupato = true;
      /* skipBrowserRedirect: il rimando lo decide questa pagina, dopo aver controllato dove va */
      return Promise.resolve().then(function () { return azione(id, { skipBrowserRedirect: true }); })
        .then(function (r) { if (!dopoScelta(r)) occupato = false; }, function () { occupato = false; ui.errore("eRete"); });
    }

    function login(avviso) {
      ui.login({
        accedi: function () { return Promise.resolve(env.accedi(back)).then(function (ok) { if (!ok) env.riserva(back); return ok; }); },
        riserva: function () { env.riserva(back); }
      }, avviso);
      if (env.revisore && ui.revisore) env.revisore.stato().then(function (acceso) { if (acceso) ui.revisore(entraRevisore); }).then(null, function () { /* resta l'accesso con Google */ });
    }
    /* → null se è entrato (e si passa al consenso), altrimenti il codice del messaggio da mostrare */
    function entraRevisore(email, password) {
      return env.revisore.entra(email, password).then(function (r) {
        if (!r.token_hash) return r.errore;
        return sb.auth.verifyOtp({ token_hash: r.token_hash, type: "magiclink" }).then(function (v) {
          if (!v || v.error || !v.data || !v.data.session) return "eInvio";
          prosegui();
          return null;
        });
      }).then(null, function () { return "eRete"; });
    }
    /* chiude la sessione di questo browser e basta (scope local: gli altri dispositivi restano dentro) */
    function esciLocale() {
      return Promise.resolve().then(function () { return sb.auth.signOut ? sb.auth.signOut({ scope: "local" }) : null; }).then(null, function () { /* si prosegue lo stesso */ });
    }

    function prosegui() { return sb.auth.getSession().then(function (r) {
      var sessione = r && r.data && r.data.session;
      if (!sessione) { login(); return; }
      return sb.auth.oauth.getAuthorizationDetails(id).then(function (r2) {
        var d = r2 && r2.data;
        /* D3: sessione revocata o scaduta a metà (401/403): non è la richiesta a essere scaduta, si rifà l'accesso con lo stesso id */
        if (r2 && r2.error && (r2.error.status === 401 || r2.error.status === 403)) { return esciLocale().then(function () { login("loginSessione"); }); }
        if (!r2 || r2.error || !d) { ui.errore("eScaduta"); return; }
        /* niente authorization_id ma un redirect_url: l'utente ha già deciso, si rimanda subito */
        if (!d.authorization_id && d.redirect_url) { dopoScelta({ data: { redirect_url: d.redirect_url } }); return; }
        if (!d.authorization_id) { ui.errore("eScaduta"); return; }
        /* D1: il rimando si controlla PRIMA di far approvare, non solo dopo: niente consenso salvato verso un indirizzo che poi non si può usare */
        if (!redirectSicuro(d.redirect_uri)) { ui.errore("eDest"); return; }
        var client = d.client || {};
        var emailChi = String((d.user && d.user.email) || (sessione.user && sessione.user.email) || "");
        ui.consenso(
          { app: String(client.name || ""), host: hostDi(d.redirect_uri || "") || hostDi(client.uri || ""), email: emailChi },
          {
            /* D2: account sbagliato → si chiude la sessione e si torna al login con lo stesso authorization_id */
            esci: function () { return esciLocale().then(function () { login(); }); },
            consenti: function () { return scegli(function (i, o) { return sb.auth.oauth.approveAuthorization(i, o); }); },
            nega: function () { return scegli(function (i, o) { return sb.auth.oauth.denyAuthorization(i, o); }); }
          }
        );
      }, function () { ui.errore("eRete"); });
    }, function () { ui.errore("eRete"); }); }

    return scambio.then(prosegui);
  }

  var api = { PERCORSO: PERCORSO, leggiId: leggiId, leggiCode: leggiCode, redirectSicuro: redirectSicuro, testi: testi, flusso: flusso, revisoreDa: revisoreDa, ACCESSO_REVISORE: ACCESSO_REVISORE };
  if (typeof module !== "undefined" && module.exports) { module.exports = api; return; }
  root.spConsenso = api;

  /* ---- la pagina ---- */
  var doc = root.document;
  if (!doc || !doc.getElementById("app")) return;
  var app = doc.getElementById("app");
  var T = testi(root.navigator && root.navigator.language);
  doc.documentElement.lang = T === TESTI.en ? "en" : "it";
  function nodo(tag, cls, testo) { var n = doc.createElement(tag); if (cls) n.className = cls; if (testo != null) n.textContent = testo; return n; }
  function pulisci() { while (app.firstChild) app.removeChild(app.firstChild); app.className = "o-wrap narrow"; app.removeAttribute("data-login"); }
  function bottone(testo, cls, fn) { var b = nodo("button", "btn " + cls, testo); b.type = "button"; b.addEventListener("click", fn); return b; }
  function elenco(titolo, righe, cls) {
    var box = nodo("div", cls);
    box.appendChild(nodo("h2", "", titolo));
    var ul = nodo("ul");
    righe.forEach(function (t) { var li = nodo("li"); li.appendChild(nodo("span", "seg", cls === "si" ? "✓" : "×")); li.appendChild(nodo("span", "", t)); ul.appendChild(li); });
    box.appendChild(ul);
    return box;
  }

  var ui = {
    caricamento: function () { pulisci(); var n = nodo("div", "loading", T.caricamento); n.setAttribute("role", "status"); app.appendChild(n); },
    errore: function (codice) {
      pulisci();
      app.appendChild(nodo("div", "err", T[codice] || T.eInvio)).setAttribute("role", "alert");
      if (codice === "eRete" || codice === "eInvio") app.appendChild(bottone(T.riprova, "block", function () { root.location.reload(); }));
    },
    vai: function (url) { pulisci(); var n = nodo("div", "loading", T.vai); n.setAttribute("role", "status"); app.appendChild(n); root.location.replace(url); },
    login: function (a, avviso) {
      pulisci();
      app.appendChild(nodo("h1", "", T.loginTitolo));
      if (avviso && T[avviso]) app.appendChild(nodo("p", "muted", T[avviso])).setAttribute("role", "status");
      app.appendChild(nodo("p", "muted", T.loginTesto));
      var g = bottone(T.loginGoogle, "primary block", function () { g.disabled = true; g.textContent = T.loginPartenza; a.accedi().then(null, function () { g.disabled = false; g.textContent = T.loginGoogle; }); });
      app.appendChild(g);
      app.appendChild(bottone(T.loginRiserva, "ghost block", a.riserva));
      app.setAttribute("data-login", "");
    },
    /* P8: un collegamento piccolo in fondo alla schermata di accesso; il modulo si apre solo se lo si tocca */
    revisore: function (entra) {
      if (!app.hasAttribute("data-login") || app.querySelector(".rev")) return;
      var box = nodo("div", "rev");
      box.appendChild(bottone(T.revApri, "ghost block esci", function () { box.replaceChild(modulo(), box.firstChild); box.querySelector("input").focus(); }));
      app.appendChild(box);
      function campo(id, testo, tipo, auto) {
        var c = nodo("div", "field"), l = nodo("label", "", testo), i = nodo("input");
        l.htmlFor = i.id = id; i.type = tipo; i.autocomplete = auto; i.required = true; i.maxLength = 200;
        c.appendChild(l); c.appendChild(i); return c;
      }
      function modulo() {
        var f = nodo("form"), e = campo("rev-email", T.revEmail, "email", "username"), p = campo("rev-password", T.revPassword, "password", "current-password");
        var b = nodo("button", "btn block", T.revEntra), av = nodo("p", "err"); b.type = "submit"; av.hidden = true; av.setAttribute("role", "alert");
        [e, p, av, b].forEach(function (n) { f.appendChild(n); });
        f.addEventListener("submit", function (ev) {
          ev.preventDefault();
          if (b.disabled) return;
          b.disabled = true; b.textContent = T.invio; av.hidden = true;
          entra(e.lastChild.value, p.lastChild.value).then(function (errore) {
            if (!errore) return;
            b.disabled = false; b.textContent = T.revEntra; av.textContent = T[errore] || T.eInvio; av.hidden = false;
          });
        });
        return f;
      }
    },
    consenso: function (info, az) {
      pulisci(); app.classList.add("cons");
      var h1 = nodo("h1", "", riempi(T.titolo, { app: info.app || T.senzaNome })); h1.tabIndex = -1; app.appendChild(h1);
      if (info.email) app.appendChild(nodo("p", "chi", riempi(T.come, { email: info.email })));
      app.appendChild(elenco(T.potra, [T.p1, T.p2], "si"));
      app.appendChild(elenco(T.nonPotra, [T.n1, T.n2], "no"));
      /* D8: una sola nota, piccola */
      app.appendChild(nodo("p", "nota", info.host ? riempi(T.nota, { host: info.host }) : T.notaSenzaHost));
      var box = nodo("div", "azioni");
      var si = bottone(T.consenti, "primary big", function () { blocca(true); az.consenti().then(function () { blocca(false); }); });
      var no = bottone(T.nega, "big", function () { blocca(true); az.nega().then(function () { blocca(false); }); });
      function blocca(on) { si.disabled = on; no.disabled = on; if (on) si.textContent = T.invio; else si.textContent = T.consenti; }
      box.appendChild(si); box.appendChild(no);
      app.appendChild(box);
      app.appendChild(bottone(T.esci, "ghost block esci", function () { blocca(true); az.esci(); }));
      /* il fuoco sul titolo, mai su «Consenti»: un Invio premuto mentre la pagina si apre non deve approvare */
      try { h1.focus({ preventScroll: true }); } catch (e) { /* il fuoco è un di più */ }
    }
  };

  var lib = root.supabase, G = root.spGoogle;
  var sb = lib && lib.createClient ? lib.createClient(SB_URL, SB_ANON, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, flowType: "pkce" } }) : null;
  flusso({
    id: leggiId(root.location.search), sb: sb, code: leggiCode(root.location.search),
    revisore: ACCESSO_REVISORE ? revisoreDa(function (u, o) { return root.fetch(u, o); }, SB_URL + "/functions/v1/accesso-revisore") : null,
    pulisci: function (back) { if (root.history && root.history.replaceState) root.history.replaceState(null, "", back); },
    accedi: function (back) { return G ? G.accedi(back) : Promise.resolve(false); },
    riserva: function (back) { if (sb) sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: root.location.origin + back } }); }
  }, ui);
})(typeof window !== "undefined" ? window : globalThis);
