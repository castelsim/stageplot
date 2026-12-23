/* «Professionisti in zona» — accesso ai dati (lotto 2). Legge, salva e cancella SOLO la propria riga di `pro_profili` (RLS: solo il
   proprietario) e chiede a `pro_stato()` se la raccolta è aperta per chi chiama. Stesso progetto e stessa sessione dell'editor
   (BGLAccesso, /biglietteria/accesso.js). In localhost si può puntare a uno stack locale con ?api=…&anon=… (prove). */
(function (root) {
  "use strict";
  var API_PROD = "https://vsodplqkuvnsdiikvmjb.supabase.co";
  /* La stessa anon key del resto del sito: pubblica per costruzione (decidono la RLS e i permessi). */
  var ANON_PROD = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZzb2RwbHFrdXZuc2RpaWt2bWpiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODI2MTkyNjksImV4cCI6MjA5ODE5NTI2OX0.rZmZSvOnrNY3cC2JQ8XnbMTKIfjP5WmtbCtQ6l8zPrc";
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
  /* Esito di pro_stato(): aperta = ricerca (lotto 3), raccolta = si possono creare schede. Qualunque cosa strana = tutto chiuso. */
  function leggiStato(d) {
    if (!d || d.ok !== true) return { ok: false, raccolta: false, ricerca: false };
    return { ok: true, raccolta: d.raccolta === true, ricerca: d.aperta === true, schede: typeof d.schede === "number" ? d.schede : null };
  }
  /* Messaggio per l'utente da un errore del database. */
  function messaggioErrore(e) {
    var t = JSON.stringify(e || {});
    if (/raccolta_chiusa/.test(t)) return "La raccolta delle schede non è ancora aperta.";
    if (/togli_0/.test(t)) return "La scheda non risulta tolta: riprova fra poco.";
    if (/pro_nome_chk/.test(t)) return "Il nome non è valido: niente email né numeri di telefono.";
    if (/pro_descrizione_chk/.test(t)) return "Nella descrizione niente email né numeri di telefono.";
    if (/pro_link_chk/.test(t)) return "Metti un sito o una pagina social (https://), non un numero di telefono o una chat.";
    if (/pro_[a-z_]*chk|23514/.test(t)) return "Controlla i campi: qualcosa non è valido.";
    return "Non è andata: riprova fra poco.";
  }
  function crea(cfg) {
    var ACC = root.BGLAccesso;
    function c() { return ACC.cliente(cfg); }
    function stato() {
      return c().then(function (cl) { return cl.rpc("pro_stato", {}); }).then(function (r) { return r.error ? leggiStato(null) : leggiStato(r.data); }, function () { return leggiStato(null); });
    }
    function mia() {
      return c().then(function (cl) { return cl.from("pro_profili").select("*").maybeSingle(); }).then(function (r) { if (r.error) throw r.error; return r.data || null; });
    }
    /* salva: se la riga c'è si aggiorna, altrimenti si crea (user_id = chi è dentro). */
    function salva(riga, uid, esiste) {
      return c().then(function (cl) {
        var q = esiste ? cl.from("pro_profili").update(riga).eq("user_id", uid) : cl.from("pro_profili").insert(Object.assign({ user_id: uid }, riga));
        return q.select().single();
      }).then(function (r) { if (r.error) throw r.error; return r.data; });
    }
    /* togli: la riga viene CANCELLATA, non nascosta (PROGETTO § 1.6). Si controlla che sia sparita davvero. */
    function togli(uid) {
      return c().then(function (cl) { return cl.from("pro_profili").delete().eq("user_id", uid).select(); })
        .then(function (r) {
          if (r.error) throw r.error;
          if (!r.data || r.data.length !== 1) throw { message: "togli_0" };   /* 0 righe cancellate = NON è stata tolta: mai dire «tolta» */
          return true;
        });
    }
    return { stato: stato, mia: mia, salva: salva, togli: togli };
  }
  var API = { configura: configura, leggiStato: leggiStato, messaggioErrore: messaggioErrore, crea: crea };
  root.PROapi = API;
  if (typeof module === "object" && module && module.exports) module.exports = API;
})(typeof globalThis !== "undefined" ? globalThis : this);
