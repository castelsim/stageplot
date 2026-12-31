/* Cloud FINTO per i banchi del salvataggio (20/12/2026): nessuna rete, nessun dato vero. Il «database» sta in questo processo Node
   e lo condividono tutte le schede/contesti del banco: così si riproducono i casi a due schede o due dispositivi.
   Replica ciò che conta del vero: filtri eq/is/in, `.select().single()` con PGRST116 se 0 righe, `updated_at` che cambia a OGNI update
   (trigger 0011, anche per titolo/lucchetto/Cestino). Non replica RLS, trigger né vincoli. Mai progetti di utenti.
   `occulti` (23/12/2026) = righe che ESISTONO (l'INSERT con quell'id dà 23505) ma che le letture non vedono: un progetto di un altro account sotto RLS. */
export const USER = { id: "11111111-1111-4111-8111-111111111111", email: "prova@collaudo.invalid" };
export const PID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
export class Db {
  constructor() { this.t = Date.parse("2026-12-20T10:00:00Z"); this.rows = []; this.dropNextUpdate = false; this.dropNextInsert = false; this.hangNext = null; this.ritardo = 0; this.errNext = []; this.log = []; this.offline = new Set(); this.occulti = []; }
  now() { this.t += 1000; return new Date(this.t).toISOString(); }
  seed(titolo = "Prova", items = 1) {
    const it = []; for (let i = 0; i < items; i++) it.push({ id: "i" + (i + 1), type: "cantante", x: 300 + i * 100, y: 300, rot: 0, label: "Voce " + (i + 1) });
    this.rows = [{ id: PID, user_id: USER.id, title: titolo, is_locked: false, deleted_at: null, share_token: null, schema_version: 5, thumbnail: null, venue_image: null,
      created_at: this.now(), updated_at: this.now(),
      data: { _doc: 1, active: "v1", variants: [{ id: "v1", name: "Versione 1", state: { titolo, stage: { w: 1000, d: 800, blocks: [{ x: 0, y: 0, w: 1000, d: 800 }] }, items: it, inputs: [], outputs: [] } }] } }];
    return this.rows[0];
  }
  riga() { return this.rows[0]; }
  nItems() { return this.rows[0].data.variants[0].state.items.length; }
  /* modifiche «da fuori» (un altro dispositivo): cambiano sempre updated_at, come il trigger vero */
  esterno(campi) { Object.assign(this.rows[0], campi); this.rows[0].updated_at = this.now(); }
  contenutoEsterno(fn) { fn(this.rows[0].data.variants[0].state); this.rows[0].updated_at = this.now(); }
  /* rete LENTA (23/12/2026): `ritardo` = millisecondi di attesa prima di rispondere a una SCRITTURA (la richiesta arriva e viene eseguita subito, è la risposta che tarda) */
  run(st, scheda) { const r = this.runSync(st, scheda); return this.ritardo && st.op !== "select" && r && !(r instanceof Promise) ? new Promise((ok) => setTimeout(() => ok(r), this.ritardo)) : r; }
  runSync(st, scheda) {
    if (this.offline.has(scheda)) return { __drop: true, soloPrima: true };
    const match = (r) => st.f.every((f) => { const v = r[f.c]; switch (f.k) { case "eq": return f.v === null ? v == null : v === f.v; case "is": return f.v === null ? v == null : v === f.v; case "neq": return v !== f.v; case "in": return f.v.indexOf(v) >= 0; default: return true; } });
    const cl = (x) => (x == null ? x : JSON.parse(JSON.stringify(x)));
    let out;
    this.log.push({ scheda, tab: st.table, op: st.op, f: st.f.map((x) => x.k + ":" + x.c), chiavi: st.payload ? Object.keys(st.payload) : null, id: st.payload && st.payload.id || null, cols: st.cols || null });
    /* prove di errore (23/12/2026): `errNext` = coda di risposte d'errore del server per la prossima scrittura (op = "insert"|"update"), `hangNext` = "update"|"insert": la richiesta non risponde MAI */
    if (this.hangNext && this.hangNext === st.op) { this.hangNext = null; return new Promise(() => {}); }
    const ie = this.errNext.findIndex((e) => e.op === st.op); if (ie >= 0) { const e = this.errNext.splice(ie, 1)[0]; return { data: null, error: e.error, status: e.status }; }
    if (st.table !== "stageplot_projects") out = [];
    else if (st.op === "insert") { const p = cl(st.payload);
      if (p.id && this.rows.concat(this.occulti).some((r) => r.id === p.id)) return { data: null, error: { code: "23505", message: 'duplicate key value violates unique constraint "stageplot_projects_pkey"', details: "Key (id)=(" + p.id + ") already exists." }, status: 409 };   /* come Postgres: chiave primaria già presente */ const r = Object.assign({ id: "bbbbbbbb-bbbb-4bbb-8bbb-" + String(this.rows.length).padStart(12, "0"), created_at: this.now(), updated_at: this.now(), is_locked: false, deleted_at: null, share_token: null }, p); this.rows.push(r); out = [r]; }
    else if (st.op === "update") { out = this.rows.filter(match); out.forEach((r) => { Object.assign(r, cl(st.payload)); r.updated_at = this.now(); }); }
    else if (st.op === "delete") { out = this.rows.filter(match); this.rows = this.rows.filter((r) => !out.includes(r)); }
    else { out = this.rows.filter(match); st.ord.forEach((o) => { out = out.slice().sort((a, b) => (a[o.c] > b[o.c] ? 1 : a[o.c] < b[o.c] ? -1 : 0) * (o.asc ? 1 : -1)); }); if (st.lim != null) out = out.slice(0, st.lim); }
    const ret = st.op === "select" || st.ret; let data = ret ? cl(out) : null;
    if (data && st.cols) { const cc = st.cols.split(",").map((x) => x.trim()); data = data.map((r) => { const o = {}; cc.forEach((c) => { o[c] = r[c]; }); return o; }); }   /* `.select("a,b")` rimanda solo quelle colonne, come PostgREST */
    const drop = (st.op === "update" && this.dropNextUpdate && out.length > 0) || (st.op === "insert" && this.dropNextInsert); if (drop) { this.dropNextUpdate = false; this.dropNextInsert = false; }
    if (st.mode === "single") { if (!ret) return { data: null, error: null }; if (data.length !== 1) return { data: null, error: { message: "JSON object requested, multiple (or no) rows returned", code: "PGRST116" } }; data = data[0]; }
    if (st.mode === "maybe") data = data && data[0] || null;
    return drop ? { __drop: true } : { data, error: null };   /* __drop dopo l'esecuzione = risposta persa (A1-02) */
  }
}
/* script che sostituisce /vendor/supabase.min.js nella pagina; `window.__scheda` = nome della scheda, `window.__dbRun` = ponte verso Db.run */
export const FINTO_JS = `(function(){
  var KEY="sb-vsodplqkuvnsdiikvmjb-auth-token";
  var USER=${JSON.stringify(USER)}; USER.app_metadata={}; USER.user_metadata={};
  function sessione(){ try{ if(!localStorage.getItem(KEY)) return null; }catch(e){} return {access_token:"finto",refresh_token:"finto",expires_in:99999,expires_at:Math.floor(Date.now()/1000)+99999,token_type:"bearer",user:USER}; }
  function builder(table){
    var st={table:table,op:"select",f:[],ord:[],lim:null,mode:null,payload:null,ret:false};
    function run(){ return window.__dbRun(JSON.stringify(st),window.__scheda||"?").then(function(r){ if(r&&r.__drop) throw new TypeError("Failed to fetch"); return r; }); }
    var b=new Proxy({},{get:function(_,k){
      if(k==="then") return function(res,rej){ return run().then(res,rej); };
      if(k==="select"){ return function(c){ if(st.op!=="select") st.ret=true; if(typeof c==="string"&&c!=="*") st.cols=c; return b; }; }
      if(k==="insert"||k==="update"||k==="upsert"){ return function(p){ st.op=k; st.payload=p; return b; }; }
      if(k==="delete"){ return function(){ st.op="delete"; return b; }; }
      if(["eq","neq","is","in"].indexOf(k)>=0){ return function(c,v){ st.f.push({k:k,c:c,v:v}); return b; }; }
      if(k==="not"){ return function(){ return b; }; }
      if(k==="order"){ return function(c,o){ st.ord.push({c:c,asc:!(o&&o.ascending===false)}); return b; }; }
      if(k==="limit"){ return function(n){ st.lim=n; return b; }; }
      if(k==="single"){ return function(){ st.mode="single"; return b; }; }
      if(k==="maybeSingle"){ return function(){ st.mode="maybe"; return b; }; }
      return function(){ return b; };
    }});
    return b;
  }
  var chan=new Proxy(function(){},{get:function(_,k){ if(k==="then") return undefined; return function(){ return chan; }; },apply:function(){ return chan; }});
  var subs=[];
  window.addEventListener("storage",function(e){ if(e.key===KEY && !e.newValue) subs.forEach(function(cb){ try{ cb("SIGNED_OUT",null); }catch(x){} }); });
  var client={ from:builder, rpc:function(fn, args){ var f=window.__rpcFinte&&window.__rpcFinte[fn]; return Promise.resolve({data:f?f(args):null,error:null}); },
    functions:{invoke:function(){ return Promise.resolve({data:null,error:{message:"funzione non disponibile (cloud finto)"}}); }},
    auth:{ getSession:function(){ return Promise.resolve({data:{session:sessione()},error:null}); }, getUser:function(){ var s=sessione(); return Promise.resolve({data:{user:s?USER:null},error:null}); },
      onAuthStateChange:function(cb){ subs.push(cb); setTimeout(function(){ var s=sessione(); cb("INITIAL_SESSION",s); },0); return {data:{subscription:{unsubscribe:function(){}}}}; },
      signOut:function(){ try{ localStorage.removeItem(KEY); }catch(e){} return Promise.resolve({error:null}); }, updateUser:function(){ return Promise.resolve({data:{user:USER},error:null}); },
      signInWithOAuth:function(){ return Promise.resolve({data:{},error:null}); }, refreshSession:function(){ return Promise.resolve({data:{session:sessione()},error:null}); } },
    channel:function(){ return chan; }, removeChannel:function(){ return Promise.resolve("ok"); }, removeAllChannels:function(){ return Promise.resolve([]); },
    storage:{from:function(){ return new Proxy({},{get:function(){ return function(){ return Promise.resolve({data:null,error:null}); }; }}); }} };
  window.supabase={createClient:function(){ return client; }};
})();`;
