/* Scheda di una produzione: Dati · Date · Repertorio · Organico · Matching · Convocazioni · Feedback · stageplot.it · Storia.
   ?id= apre, ?new=1 crea (con ?p=<progetto> nasce già collegata a stageplot.it), ?t= sceglie la scheda (così il refresh resta dove eri). */
import { BASE } from "../config.js";
import { esc, el, toast, confirm, setState, errMsg, fmtDate, fmtDateTime, avvia, safeHttpUrl } from "../ui.js";
import { requireStaff, mountTopbar } from "../auth.js";
import { tabs, REP_KIND } from "../nav.js";
import { roleForItem, PROD_STATUS, PROD_STATUS_PILL, PROD_KIND, DATE_KIND, PART, SLOT_STATUS, SLOT_PILL, EVENT, INV_STATUS, INV_PILL, INV_EVENT, TEMPLATES, templateSeats, groupStaffing, staffingCounts, suggestedStatus } from "../domain/staffing.js";
import * as api from "../api/productions.js";
import * as match from "../api/matching.js";
import * as inv from "../api/invitations.js";
import { changedNames, reconfirmSummary, reconfirmText, versionTitle } from "../domain/conditions.js";
import * as fb from "../api/feedback.js";
import { rankCandidates, applyOverrides, explain, fitLabel, reasonsText, ENGINE_VERSION } from "../domain/matching.js";
import { catalogs, list as listMusicians, phoneOf } from "../api/musicians.js";
import { toLocalInput, fromLocalInput } from "../domain/fuso.js";
import { messaggioConvocazione, messaggioPromemoria, daSollecitare, messaggiInsieme, dicePosto, strumentiPerFamiglia, parteDaNome, linkWhatsApp, riepilogoInviti, filtraInviti, RIEPILOGO, chiaveRiepilogoValida, famigliaDi, etichettaFamiglia } from "../domain/convocare.js";
import * as sp from "../api/stageplot.js";
import * as casc from "../api/cascata.js";
import { perRuolo } from "../domain/cascata.js";
import { cascataRuolo, matchingLista, squadreCard } from "./cascata-ui.js";
import { typeMapFrom, docVariants, extractPositions, proposeRoles, diffProposal, importGroups, importSummary, isUuid } from "../domain/stageplot-import.js";

const app = document.getElementById("app");
const q = new URLSearchParams(location.search);
let ctx = null, p = null, cat = null, tab = q.get("t") || "dati";
const TABS = [["dati", "Dati"], ["date", "Date"], ["repertorio", "Repertorio"], ["organico", "Organico"], ["cerca", "Cerca"], ["matching", "Matching"], ["convocazioni", "Convocazioni"], ["feedback", "Feedback"], ["stageplot", "stageplot.it"], ["storia", "Storia"]];

/* Condizioni versionate (V1/d). Compenso, luogo, date e il resto di ciò che il musicista vede sono versionati dal
   database: se cambiano dopo che qualcuno ha risposto, quella persona risulta «da riconfermare». Chi salva lo vede
   subito: si scrive il motivo (resta nella storia) e si può chiedere la riconferma. Mai bloccante: se il controllo
   non riesce, il salvataggio è già fatto e resta com'è. */
const maxVersion = (rows) => (rows || []).reduce((m, r) => Math.max(m, Number(r.version) || 0), 0);
async function withConditions(save) {
  let before = null;
  try { if (p && p.id) before = maxVersion(await inv.conditionsHistory(p.id)); } catch { before = null; }
  await save();
  if (before !== null) afterConditions(before).catch(() => {});
}
async function afterConditions(before) {
  const hist = await inv.conditionsHistory(p.id);
  if (maxVersion(hist) <= before) return;                       /* nessuna versione nuova: nessuno era stato interpellato, o non è cambiato niente */
  const nuove = hist.filter((h) => Number(h.version) > before && !h.reason);
  const rows = await inv.reconfirmNeeded(p.id);
  const sum = reconfirmSummary(rows);
  if (nuove.length) {
    const motivo = prompt("Cosa è cambiato e perché? (resta nella storia; vuoto = salta)", "");
    if (motivo && motivo.trim()) for (const h of nuove) { try { await inv.setConditionReason(h.id, motivo.trim()); } catch { /* il motivo è un di più */ } }
  }
  if (!sum.total) return;
  const nomi = changedNames(rows.flatMap((r) => r.changed));
  const yes = await confirm({ title: "Chiedi la riconferma?", text: `Questa modifica (${nomi}) riguarda ${sum.total} ${sum.total === 1 ? "persona già interpellata" : "persone già interpellate"}: hanno risposto con le condizioni di prima. Chi è confermato resta confermato finché non dice di no. Puoi chiedere la riconferma anche dopo, dalla scheda Convocazioni.`, ok: "Chiedi la riconferma", cancel: "Più tardi" });
  if (!yes) { toast(reconfirmText(sum.total) + ": la scheda Convocazioni li elenca."); return; }
  await chiediRiconferma(rows.filter((r) => !r.requested_at).map((r) => r.invitation_id));
}
/* la richiesta vera: nuovo link e email, che parte subito (se no la riprende il worker) */
async function chiediRiconferma(ids) {
  if (!ids.length) return toast("Nessuno da sollecitare: la riconferma è già stata chiesta.");
  const nota = prompt("Una nota per chi riceve l'email? (facoltativa)", "");
  if (nota === null) return;
  try {
    const n = await inv.reconfirmRequest(p.id, ids, nota.trim());
    const esito = n ? inv.esitoEmail(await inv.notifyNow(p.id)) : "";
    toast((n ? "Riconferma chiesta a " + n + (n === 1 ? " persona. " : " persone. ") : "Nessuna richiesta partita (email già in coda). ") + esito);
    if (tab === "convocazioni") await loadConvocazioni();
  } catch (e) { toast(errMsg(e), { err: true }); }
}

async function main() {
  ctx = await requireStaff();
  if (!ctx) return;
  mountTopbar(ctx, { active: "produzioni" });
  app.className = "o-wrap";
  try {
    cat = await catalogs();
    if (q.get("new")) { p = { id: null, title: "", client: "", description: "", kind: "concerto", conductor: "", manager: "", venue: "", address: "", status: "draft", fee_note: "", conditions: "", dress_code: "", reply_deadline: null, notes: "", stageplot_project_id: isUuid(q.get("p")) ? q.get("p") : null }; tab = "dati"; paint(); return; }
    p = await api.get(q.get("id"));
    if (!p || p.org_id !== ctx.org.org_id) { location.replace(BASE + "/admin/produzioni/"); return; }
    paint();
  } catch (e) { app.innerHTML = tabs("produzioni"); const d = el(`<div class="err"></div>`); d.textContent = errMsg(e); app.appendChild(d); }
}

function paint() {
  app.innerHTML = tabs("produzioni") + `
    <p class="small"><a class="back" href="${BASE}/admin/produzioni/">← Produzioni</a></p>
    <div class="row"><h1 id="h"></h1><span class="spacer"></span><span class="pill ${PROD_STATUS_PILL[p.status] || ""}" id="stPill"></span></div>
    <div class="riepilogo" id="riep" aria-label="Riepilogo delle risposte" hidden></div>
    <nav class="nav-tabs sub" aria-label="Sezioni della produzione" id="subtabs"></nav>
    <div id="panel"></div>`;
  app.querySelector("#h").textContent = p.id ? p.title : "Nuova produzione";
  app.querySelector("#stPill").textContent = PROD_STATUS[p.status] || p.status;
  const nav = app.querySelector("#subtabs");
  for (const [k, label] of TABS) {
    const a = el(`<a href="?id=${esc(p.id || "")}&t=${k}">${label}</a>`);
    if (!p.id && k !== "dati") a.setAttribute("aria-disabled", "true");
    if (k === tab) a.setAttribute("aria-current", "page");
    a.onclick = (e) => { if (!p.id) { e.preventDefault(); return; } e.preventDefault(); tab = k; history.replaceState(null, "", "?id=" + p.id + "&t=" + k); paint(); };
    nav.appendChild(a);
  }
  if (p.id && tab !== "convocazioni") paintRiepilogo();
  ({ dati: paintDati, date: paintDate, repertorio: paintRepertorio, organico: paintOrganico, cerca: paintCerca, matching: paintMatching, convocazioni: paintConvocazioni, feedback: paintFeedback, stageplot: paintStageplot, storia: paintStoria })[tab]();
}

/* Riepilogo in cima (lotto P · I6): quante persone per casella; ogni numero porta alle convocazioni già filtrate. */
let cvFiltro = chiaveRiepilogoValida(q.get("f")) ? q.get("f") : "";
async function paintRiepilogo(righe) {
  const box = app.querySelector("#riep");
  if (!box) return;
  try {
    const rows = righe || await inv.list(p.id);
    const c = riepilogoInviti(rows);
    if (!c.totale) { box.hidden = true; return; }
    box.innerHTML = "";
    for (const [k, label, cls] of RIEPILOGO) {
      const a = el(`<a class="riep-box" href="#"><span class="n"></span><span class="l"></span></a>`);
      a.href = "?id=" + p.id + "&t=convocazioni&f=" + k;
      a.querySelector(".n").textContent = c[k]; a.querySelector(".l").textContent = label;
      if (cls) a.classList.add(cls);
      if (!c[k]) a.classList.add("zero");
      if (tab === "convocazioni" && cvFiltro === k) a.setAttribute("aria-current", "true");
      a.onclick = (e) => { e.preventDefault(); cvFiltro = k; tab = "convocazioni"; history.replaceState(null, "", "?id=" + p.id + "&t=convocazioni&f=" + k); paint(); };
      box.appendChild(a);
    }
    box.hidden = false;
  } catch { box.hidden = true; }
}
/* colore per famiglia di strumenti (lotto P · I8): un segno sobrio accanto al nome del ruolo */
function famChip(code) {
  const f = famigliaDi(code, cat && cat.instruments);
  return f ? `<span class="fam fam-${f}" title="${esc(etichettaFamiglia(f))}" aria-label="${esc(etichettaFamiglia(f))}"></span>` : "";
}

/* ---------------------------------------------------------------- Dati */
function field(id, label, value, { type = "text", opts = null, hint = "" } = {}) {
  const f = el(`<div class="field"><label for="${id}">${esc(label)}</label></div>`);
  let inp;
  if (opts) { inp = el(`<select id="${id}">${opts.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join("")}</select>`); inp.value = value ?? ""; }
  else if (type === "textarea") { inp = el(`<textarea id="${id}"></textarea>`); inp.value = value ?? ""; }
  else { inp = el(`<input id="${id}" type="${type}">`); inp.value = value ?? ""; }
  f.appendChild(inp);
  if (hint) f.appendChild(el(`<span class="hint">${esc(hint)}</span>`));
  return f;
}
const val = (id) => app.querySelector("#" + id).value;

function paintDati() {
  const panel = app.querySelector("#panel");
  const card = el(`<section class="card"></section>`);
  const g = el(`<div class="grid2 tight"></div>`);
  g.appendChild(field("title", "Titolo", p.title));
  g.appendChild(field("client", "Cliente", p.client));
  g.appendChild(field("kind", "Tipologia", p.kind, { opts: Object.entries(PROD_KIND) }));
  g.appendChild(field("status", "Stato", p.status, { opts: Object.entries(PROD_STATUS) }));
  g.appendChild(field("conductor", "Direttore", p.conductor));
  g.appendChild(field("manager", "Responsabile", p.manager));
  g.appendChild(field("venue", "Luogo", p.venue));
  g.appendChild(field("address", "Indirizzo", p.address));
  g.appendChild(field("fee_note", "Compenso uguale per tutti i ruoli", p.fee_note, { hint: "lo leggono tutti i convocati: se i ruoli sono pagati diversamente, scrivilo nel ruolo (Organico)" }));
  g.appendChild(field("dress_code", "Dress code", p.dress_code));
  g.appendChild(field("reply_deadline", "Scadenza per rispondere", toLocalInput(p.reply_deadline), { type: "datetime-local" }));
  card.appendChild(g);
  card.appendChild(field("description", "Descrizione", p.description, { type: "textarea" }));
  card.appendChild(field("conditions", "Condizioni", p.conditions, { type: "textarea" }));
  card.appendChild(field("notes", "Note interne", p.notes, { type: "textarea" }));
  if (!p.id && p.stageplot_project_id) card.appendChild(el(`<p class="small muted">Nasce collegata al progetto stageplot.it da cui arrivi: dopo il salvataggio potrai importare le postazioni.</p>`));
  const act = el(`<div class="row"><button type="button" class="btn primary" id="save">Salva</button></div>`);
  act.querySelector("#save").onclick = async () => {
    const f = {};
    for (const k of ["title", "client", "kind", "status", "conductor", "manager", "venue", "address", "fee_note", "dress_code", "description", "conditions", "notes"]) f[k] = val(k);
    f.reply_deadline = fromLocalInput(val("reply_deadline"));
    if (!f.title.trim()) return toast("Serve un titolo.", { err: true });
    try {
      if (!p.id) {
        if (p.stageplot_project_id) f.stageplot_project_id = p.stageplot_project_id;
        const id = await api.create(ctx.org.org_id, f);
        location.replace(BASE + "/admin/produzioni/scheda/?id=" + id + "&t=" + (p.stageplot_project_id ? "stageplot" : "date")); return;
      }
      await withConditions(() => api.update(p.id, f)); Object.assign(p, f);
      app.querySelector("#h").textContent = p.title; app.querySelector("#stPill").textContent = PROD_STATUS[p.status]; app.querySelector("#stPill").className = "pill " + (PROD_STATUS_PILL[p.status] || "");
      toast("Salvato.");
    } catch (e) { toast(errMsg(e), { err: true }); }
  };
  if (p.id) {
    const arch = el(`<button type="button" class="btn small danger">Archivia</button>`);
    arch.onclick = async () => {
      const yes = await confirm({ title: "Archiviare la produzione?", text: "Sparisce dall'elenco; date, organico e storia restano.", ok: "Archivia", danger: true });
      if (!yes) return;
      try { await api.archive(p.id); location.href = BASE + "/admin/produzioni/"; } catch (e) { toast(errMsg(e), { err: true }); }
    };
    act.appendChild(arch);
  }
  card.appendChild(act);
  panel.appendChild(card);
}

/* ---------------------------------------------------------------- Date */
async function paintDate() {
  const panel = app.querySelector("#panel");
  panel.innerHTML = `<ul class="list" id="dates"><li class="loading">Un attimo…</li></ul>
    <section class="card"><h3>Aggiungi una data</h3><div class="grid2 tight" id="df"></div><button type="button" class="btn" id="addD">Aggiungi</button></section>`;
  const df = panel.querySelector("#df");
  df.appendChild(field("d_kind", "Tipo", "rehearsal", { opts: Object.entries(DATE_KIND) }));
  df.appendChild(field("d_venue", "Luogo", p.venue));
  df.appendChild(field("d_start", "Inizio", "", { type: "datetime-local" }));
  df.appendChild(field("d_end", "Fine", "", { type: "datetime-local" }));
  df.appendChild(field("d_note", "Nota", ""));
  panel.querySelector("#addD").onclick = async () => {
    const starts_at = fromLocalInput(val("d_start")); if (!starts_at) return toast("Serve l'inizio.", { err: true });
    try { await withConditions(() => api.addDate(p.id, { kind: val("d_kind"), starts_at, ends_at: fromLocalInput(val("d_end")), venue: val("d_venue"), note: val("d_note") })); toast("Data aggiunta."); await loadDates(); }
    catch (e) { toast(errMsg(e), { err: true }); }
  };
  await loadDates();
}
async function loadDates() {
  const ul = app.querySelector("#dates");
  try {
    const rows = await api.listDates(p.id);
    ul.innerHTML = "";
    if (!rows.length) { ul.appendChild(el(`<li class="empty">Nessuna data: prove, concerto, registrazione, viaggio.</li>`)); return; }
    for (const d of rows) {
      const li = el(`<li class="list-item"><div class="grow"><div class="title"></div><div class="sub"></div></div><div class="actions"><button type="button" class="btn small ghost">Togli</button></div></li>`);
      li.querySelector(".title").textContent = (DATE_KIND[d.kind] || d.kind) + " · " + fmtDateTime(d.starts_at) + (d.ends_at ? " → " + (fmtDate(d.ends_at) === fmtDate(d.starts_at) ? new Date(d.ends_at).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" }) : fmtDateTime(d.ends_at)) : "");
      li.querySelector(".sub").textContent = [d.venue, d.note].filter(Boolean).join(" · ");
      li.querySelector("button").onclick = async () => { try { await withConditions(() => api.deleteDate(d.id)); await loadDates(); } catch (e) { toast(errMsg(e), { err: true }); } };
      ul.appendChild(li);
    }
  } catch (e) { ul.innerHTML = ""; setState(ul, "err", errMsg(e)); }
}

/* ---------------------------------------------------------------- Repertorio */
async function paintRepertorio() {
  const panel = app.querySelector("#panel");
  panel.innerHTML = `<p class="small muted">Compositori, programmi, brani o generi di questa produzione. Servono al matching: chi li ha già eseguiti sale.</p>
    <ul class="list" id="reps"><li class="loading">Un attimo…</li></ul>
    <section class="card"><div class="form-row">
      <div class="field"><label for="repName">Aggiungi</label><input id="repName" placeholder="es. Nicola Piovani" autocomplete="off"></div>
      <div class="field"><label for="repKind">Tipo</label><select id="repKind">${Object.entries(REP_KIND).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></div>
      <button type="button" class="btn" id="repBtn">Aggiungi</button></div></section>`;
  panel.querySelector("#repBtn").onclick = async () => {
    const name = val("repName").trim(); if (!name) return;
    try { await api.addRepertoire(ctx.org.org_id, p.id, { kind: val("repKind"), name }); app.querySelector("#repName").value = ""; await loadReps(); } catch (e) { toast(errMsg(e), { err: true }); }
  };
  await loadReps();
}
async function loadReps() {
  const ul = app.querySelector("#reps");
  try {
    const rows = await api.listRepertoire(p.id);
    ul.innerHTML = "";
    if (!rows.length) { ul.appendChild(el(`<li class="empty">Nessun repertorio ancora.</li>`)); return; }
    for (const r of rows) {
      const li = el(`<li class="list-item"><div class="grow"><div class="title"></div><div class="sub"></div></div><div class="actions"><button type="button" class="btn small ghost">Togli</button></div></li>`);
      li.querySelector(".title").textContent = r.name; li.querySelector(".sub").textContent = REP_KIND[r.kind] || r.kind;
      li.querySelector("button").onclick = async () => { try { await api.removeRepertoire(p.id, r.id); await loadReps(); } catch (e) { toast(errMsg(e), { err: true }); } };
      ul.appendChild(li);
    }
  } catch (e) { ul.innerHTML = ""; setState(ul, "err", errMsg(e)); }
}

/* ---------------------------------------------------------------- Organico */
let sections = [], musicians = null;
async function paintOrganico() {
  const panel = app.querySelector("#panel");
  panel.innerHTML = `<div id="summary" class="row"></div><div id="org"><div class="loading">Un attimo…</div></div>`;
  await loadOrganico();
}
async function loadOrganico() {
  const box = app.querySelector("#org"), sum = app.querySelector("#summary");
  try {
    const [righe, compensi] = await Promise.all([api.staffing(p.id), api.roleFees(p.id).catch(() => ({}))]);
    sections = groupStaffing(righe);
    for (const s of sections) for (const r of s.roles) r.fee_note = compensi[r.id] || "";
    const c = staffingCounts(sections);
    sum.innerHTML = "";
    if (c.seats) {
      sum.appendChild(el(`<span class="pill ${c.open ? "warn" : "ok"}">${c.filled === 1 ? "1 confermato" : c.filled + " confermati"} su ${c.seats}</span>`));
      if (c.open) sum.appendChild(el(`<span class="pill warn">${c.open} ${c.open === 1 ? "posto scoperto" : "posti scoperti"}</span>`));
      const sug = suggestedStatus(c, p.status);
      if (sug !== p.status) {
        const b = el(`<button type="button" class="btn small ghost">Segna «${esc(PROD_STATUS[sug])}»</button>`);
        b.onclick = async () => { try { await api.update(p.id, { status: sug }); p.status = sug; paint(); } catch (e) { toast(errMsg(e), { err: true }); } };
        sum.appendChild(b);
      }
    }
    box.innerHTML = "";
    if (!sections.length) { paintEmptyOrganico(box); return; }
    for (const s of sections) box.appendChild(sectionCard(s));
    box.appendChild(addRoleCard());
    box.appendChild(stampeCard());
    box.appendChild(squadreCard({ p, orgId: ctx.org.org_id, dopo: () => {} }));
  } catch (e) { box.innerHTML = ""; setState(box, "err", errMsg(e)); }
}

/* Stampe interne (avanzate, chiuse di serie: le apre chi serve). Ogni stampa porta «vN · data»: stesso organico =
   stessa versione, organico cambiato = versione nuova, con l'elenco di cosa è cambiato. Hanno i nomi: solo staff. */
function stampeCard() {
  const d = el(`<details class="card avanzate" id="stampe"><summary><b>Stampe e versioni</b> <span class="small muted">foglio interno, con i nomi</span></summary>
    <p class="small muted">Ogni foglio porta «vN · data · 1 di N». Se l'organico non è cambiato esce la stessa versione; se è cambiato nasce la successiva e il foglio dice cosa è cambiato. Con i nomi: solo per lo staff, mai nel pacchetto per il service.</p>
    <div class="row"><a class="btn" id="stOrg">Organico con nomi (PDF)</a><a class="btn" id="stCon">Lista dei convocati (PDF)</a></div></details>`);
  for (const [id, k] of [["#stOrg", "organico"], ["#stCon", "convocati"]]) {
    const a = d.querySelector(id);
    a.href = BASE + "/admin/produzioni/scheda/stampa/?id=" + encodeURIComponent(p.id) + "&k=" + k; a.target = "_blank"; a.rel = "noopener";
  }
  return d;
}

function paintEmptyOrganico(box) {
  const c = el(`<section class="card"><h3>Parti da un modello</h3><p class="small muted">Sezioni e ruoli già pronti; poi correggi quantità e parti. Nessuna persona viene assegnata.</p><div class="stack" id="tpls"></div>
    <h3>Oppure copia l'organico di un'altra produzione</h3><div class="form-row"><div class="field"><label for="dupSrc">Produzione</label><select id="dupSrc"><option value="">Carico…</option></select></div><div></div><button type="button" class="btn" id="dupBtn">Copia</button></div>
    <h3>Oppure aggiungi i ruoli a mano</h3></section>`);
  const tp = c.querySelector("#tpls");
  for (const t of Object.values(TEMPLATES)) {
    const li = el(`<div class="list-item"><div class="grow"><div class="title"></div><div class="sub"></div></div><div class="actions"><button type="button" class="btn small">Usa</button></div></div>`);
    li.querySelector(".title").textContent = t.name + " · " + templateSeats(t) + " posti"; li.querySelector(".sub").textContent = t.note;
    li.querySelector("button").onclick = async () => {
      try { const n = await api.applyTemplate(p.id, t.sections); toast(n + " ruoli creati."); await loadOrganico(); } catch (e) { toast(errMsg(e), { err: true }); }
    };
    tp.appendChild(li);
  }
  api.list(ctx.org.org_id).then((rows) => {
    const sel = c.querySelector("#dupSrc"); sel.innerHTML = `<option value="">— scegli —</option>`;
    for (const r of rows.filter((x) => x.id !== p.id && Number(x.n_seats) > 0)) { const o = document.createElement("option"); o.value = r.id; o.textContent = r.title + " (" + r.n_seats + " posti)"; sel.appendChild(o); }
  }).catch(() => {});
  c.querySelector("#dupBtn").onclick = async () => {
    const src = c.querySelector("#dupSrc").value; if (!src) return;
    try { const n = await api.duplicateStaffing(src, p.id); toast(n + " ruoli copiati."); await loadOrganico(); } catch (e) { toast(errMsg(e), { err: true }); }
  };
  box.appendChild(c);
  box.appendChild(addRoleCard());
}

function sectionCard(s) {
  const card = el(`<section class="card"><div class="row"><h3></h3><span class="spacer"></span></div><div class="roles"></div></section>`);
  card.querySelector("h3").textContent = s.name;
  if (s.id) {
    const ren = el(`<button type="button" class="btn small ghost">Rinomina</button>`);
    ren.onclick = async () => { const n = prompt("Nome della sezione", s.name); if (!n || n === s.name) return; try { await api.renameSection(s.id, n.trim()); await loadOrganico(); } catch (e) { toast(errMsg(e), { err: true }); } };
    card.querySelector(".row").appendChild(ren);
  }
  const roles = card.querySelector(".roles");
  for (const r of s.roles) roles.appendChild(roleBlock(r));
  return card;
}

function roleBlock(r) {
  const filled = r.slots.filter((x) => x.status === "confirmed").length;
  const b = el(`<details class="role"><summary>${famChip(r.instrument_code)}<span class="title"></span><span class="pill ${filled === r.slots.length && r.slots.length ? "ok" : "warn"}">${filled}/${r.slots.length}</span><span class="sub"></span></summary><div class="role-body"></div></details>`);
  b.querySelector(".title").textContent = r.name;
  b.querySelector(".sub").textContent = [r.instrument_name, PART[r.part], r.min_level ? "livello ≥ " + r.min_level : ""].filter(Boolean).join(" · ");
  const body = b.querySelector(".role-body");
  const edit = el(`<div class="form-row three">
    <div class="field"><label>Posti</label><input type="number" min="0" max="200" class="seats"></div>
    <div class="field"><label>Parte</label><select class="part">${Object.entries(PART).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></div>
    <div class="field"><label>Livello minimo</label><select class="lvl"><option value="">—</option>${[1, 2, 3, 4, 5].map((n) => `<option>${n}</option>`).join("")}</select></div>
    <div class="field fee-f"><label>Compenso per questo ruolo</label><input class="fee" maxlength="200" placeholder="es. 250 € a persona"><span class="hint">Lo vede solo chi è convocato su questo ruolo.</span></div>
    <button type="button" class="btn small save">Salva</button><button type="button" class="btn small danger del">Togli ruolo</button></div>`);
  edit.querySelector(".seats").value = r.seats; edit.querySelector(".part").value = r.part; edit.querySelector(".lvl").value = r.min_level || ""; edit.querySelector(".fee").value = r.fee_note || "";
  edit.querySelector(".save").onclick = async () => {
    try { await withConditions(() => api.updateRole(r.id, { seats: Number(edit.querySelector(".seats").value), part: edit.querySelector(".part").value, min_level: Number(edit.querySelector(".lvl").value) || null, fee_note: edit.querySelector(".fee").value.trim().slice(0, 200) })); toast("Ruolo aggiornato."); await loadOrganico(); }
    catch (e) { toast(errMsg(e), { err: true }); }
  };
  edit.querySelector(".del").onclick = async () => {
    const yes = await confirm({ title: "Togliere il ruolo «" + r.name + "»?", text: filled ? "Ha " + filled + " confermati: le assegnazioni e la loro storia vengono perse." : "Nessuna persona assegnata.", ok: "Togli", danger: true });
    if (!yes) return;
    try { await api.deleteRole(r.id); await loadOrganico(); } catch (e) { toast(errMsg(e), { err: true }); }
  };
  body.appendChild(edit);
  const ul = el(`<ul class="list compact"></ul>`);
  for (const sl of r.slots) {
    const li = el(`<li class="list-item"><div class="grow"><div class="title"></div><div class="sub"></div></div><div class="actions"></div></li>`);
    li.querySelector(".title").textContent = sl.musician_name || "Posto " + sl.seat_no;
    li.querySelector(".sub").textContent = [sl.musician_name ? "Posto " + sl.seat_no : "", sl.item_label ? "postazione «" + sl.item_label + "»" : ""].filter(Boolean).join(" · ");
    const act = li.querySelector(".actions");
    act.appendChild(el(`<span class="pill ${SLOT_PILL[sl.status] || ""}">${esc(SLOT_STATUS[sl.status] || sl.status)}</span>`));
    if (sl.musician_id) {
      const rel = el(`<button type="button" class="btn small ghost">Libera</button>`);
      rel.onclick = () => releaseDialog(sl);
      act.appendChild(rel);
    } else {
      const asg = el(`<button type="button" class="btn small">Assegna</button>`);
      asg.onclick = () => assignDialog(r, sl);
      act.appendChild(asg);
    }
    ul.appendChild(li);
  }
  body.appendChild(ul);
  return b;
}

/* il nome di battesimo dalla riga del roster (first_name), per salutare nei messaggi; vuoto se non si trova */
async function nomeProprioDi(musicianId) {
  try {
    if (!musicians) musicians = await listMusicians(ctx.org.org_id);
    const m = (musicians || []).find((x) => x.id === musicianId);
    return m && m.first_name ? String(m.first_name) : "";
  } catch { return ""; }
}
async function assignDialog(role, slot) {
  if (!musicians) { try { musicians = await listMusicians(ctx.org.org_id); } catch (e) { return toast(errMsg(e), { err: true }); } }
  const taken = new Set(sections.flatMap((s) => s.roles.flatMap((r) => r.slots.map((x) => x.musician_id))).filter(Boolean));
  const same = musicians.filter((m) => !taken.has(m.id) && m.status !== "archived" && m.status !== "suspended" && (!role.instrument_name || (m.instruments || []).includes(role.instrument_name)));
  const others = musicians.filter((m) => !taken.has(m.id) && !same.includes(m) && m.status !== "archived" && m.status !== "suspended");
  const ov = el(`<div class="modal-ov" role="dialog" aria-modal="true"><div class="modal"><h2>Assegna: ${esc(role.name)}, posto ${slot.seat_no}</h2>
    <div class="field"><label for="asgSel">Musicista</label><select id="asgSel">
      ${same.length ? `<optgroup label="Con lo strumento">${same.map((m) => `<option value="${m.id}">${esc(m.last_name + " " + m.first_name)}${m.status === "reserve" ? " (riserva)" : ""}</option>`).join("")}</optgroup>` : ""}
      ${others.length ? `<optgroup label="Altri">${others.map((m) => `<option value="${m.id}">${esc(m.last_name + " " + m.first_name)} · ${esc(m.primary_instrument || "")}</option>`).join("")}</optgroup>` : ""}
    </select><span class="hint">Assegnazione diretta: il posto risulta confermato senza chiedere niente al musicista. Per chiedergli la disponibilità usa Matching → Convoca.</span></div>
    <div class="field"><label for="asgWhy">Nota</label><input id="asgWhy" placeholder="facoltativa"></div>
    <div class="actions"><button type="button" class="btn" id="no">Annulla</button><button type="button" class="btn primary" id="ok">Assegna</button></div></div></div>`);
  if (!same.length && !others.length) ov.querySelector("#asgSel").innerHTML = `<option value="">Nessun musicista disponibile nel pool</option>`;
  const close = () => ov.remove();
  ov.querySelector("#no").onclick = close;
  ov.addEventListener("click", (e) => { if (e.target === ov) close(); });
  ov.querySelector("#ok").onclick = async () => {
    const mid = ov.querySelector("#asgSel").value; if (!mid) return;
    try { await api.assignSlot(slot.id, mid, ov.querySelector("#asgWhy").value); close(); toast("Assegnato."); await loadOrganico(); } catch (e) { toast(errMsg(e), { err: true }); }
  };
  document.body.appendChild(ov); ov.querySelector("#asgSel").focus();
}

function releaseDialog(slot) {
  const ov = el(`<div class="modal-ov" role="dialog" aria-modal="true"><div class="modal"><h2>Liberare il posto di ${esc(slot.musician_name)}?</h2>
    <div class="field"><label for="relEv">Perché</label><select id="relEv"><option value="withdrew">Ha rinunciato</option><option value="revoked">Decisione dell'organizzazione</option><option value="cancelled">Posto annullato</option></select></div>
    <div class="field"><label for="relWhy">Nota</label><input id="relWhy" placeholder="facoltativa"></div>
    <p class="small muted">Il posto torna scoperto. La storia resta: chi c'era e perché è uscito.</p>
    <div class="actions"><button type="button" class="btn" id="no">Annulla</button><button type="button" class="btn danger" id="ok">Libera</button></div></div></div>`);
  const close = () => ov.remove();
  ov.querySelector("#no").onclick = close;
  ov.addEventListener("click", (e) => { if (e.target === ov) close(); });
  ov.querySelector("#ok").onclick = async () => {
    try { await api.releaseSlot(slot.id, ov.querySelector("#relEv").value, ov.querySelector("#relWhy").value); close(); toast("Posto liberato."); await loadOrganico(); } catch (e) { toast(errMsg(e), { err: true }); }
  };
  document.body.appendChild(ov);
}

function addRoleCard() {
  const secOpts = sections.filter((s) => s.id).map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join("");
  const c = el(`<section class="card"><h3>Aggiungi un ruolo</h3><div class="grid2 tight">
    <div class="field"><label for="nrSec">Sezione</label><select id="nrSec">${secOpts}<option value="__new">Nuova sezione…</option><option value="">Senza sezione</option></select></div>
    <div class="field" id="nrSecNameF" hidden><label for="nrSecName">Nome della sezione</label><input id="nrSecName"></div>
    <div class="field"><label for="nrInst">Strumento</label><select id="nrInst"><option value="">—</option>${strumentiPerFamiglia(cat.instruments).map((g) => `<optgroup label="${esc(g.etichetta)}">${g.strumenti.map((i) => `<option value="${i.code}">${esc(i.name)}</option>`).join("")}</optgroup>`).join("")}</select></div>
    <div class="field"><label for="nrName">Nome del ruolo</label><input id="nrName" placeholder="es. Violini secondi"></div>
    <div class="field"><label for="nrSeats">Posti</label><input id="nrSeats" type="number" min="0" max="200" value="1"></div>
    <div class="field"><label for="nrPart">Parte</label><select id="nrPart">${Object.entries(PART).map(([k, v]) => `<option value="${k}"${k === "tutti" ? " selected" : ""}>${v}</option>`).join("")}</select></div>
    </div><button type="button" class="btn" id="nrAdd">Aggiungi ruolo</button></section>`);
  const sec = c.querySelector("#nrSec");
  sec.onchange = () => { c.querySelector("#nrSecNameF").hidden = sec.value !== "__new"; };
  /* senza sezioni si parte da «Senza sezione»; e il campo del nome segue la scelta fin da subito */
  if (!sections.some((s) => s.id)) sec.value = "";
  sec.onchange();
  /* la parte segue il nome («Violini primi» → prima parte) finché non la scegli tu */
  let parteScelta = false;
  c.querySelector("#nrPart").onchange = () => { parteScelta = true; };
  c.querySelector("#nrName").oninput = (e) => { if (!parteScelta) c.querySelector("#nrPart").value = parteDaNome(e.target.value); };
  c.querySelector("#nrInst").onchange = (e) => { const n = c.querySelector("#nrName"); if (!n.value) { n.value = cat.instruments.find((i) => i.code === e.target.value)?.name || ""; n.oninput({ target: n }); } };
  c.querySelector("#nrAdd").onclick = async () => {
    const name = c.querySelector("#nrName").value.trim(); if (!name) return toast("Serve il nome del ruolo.", { err: true });
    try {
      let section_id = sec.value || null;
      if (section_id === "__new") { const sn = c.querySelector("#nrSecName").value.trim(); if (!sn) return toast("Serve il nome della sezione.", { err: true }); section_id = await api.addSection(p.id, sn, sections.length + 1); }
      const sort = sections.flatMap((s) => s.roles).length + 1;
      await api.addRole(p.id, { section_id, instrument_code: c.querySelector("#nrInst").value || null, name, seats: Number(c.querySelector("#nrSeats").value) || 0, part: c.querySelector("#nrPart").value, sort });
      toast("Ruolo aggiunto."); await loadOrganico();
    } catch (e) { toast(errMsg(e), { err: true }); }
  };
  return c;
}


/* ---------------------------------------------------------------- Matching */
let mRole = q.get("role") || "", mRun = null, mWeights = null, mRuleset = null;
async function paintMatching() {
  const panel = app.querySelector("#panel");
  panel.innerHTML = `<div class="loading">Un attimo…</div>`;
  try {
    sections = groupStaffing(await api.staffing(p.id));
    mRuleset = await match.activeRuleset(ctx.org.org_id);
    mWeights = mRuleset.weights;
  } catch (e) { setState(panel.firstElementChild, "err", errMsg(e)); return; }
  const roles = sections.flatMap((s) => s.roles.map((r) => ({ ...r, section: s.name, open: r.slots.filter((x) => x.status === "open").length })));
  panel.innerHTML = "";
  if (!roles.length) { panel.appendChild(el(`<div class="empty">Prima definisci l'organico: il matching lavora su un ruolo alla volta.</div>`)); return; }
  /* deep link dall'editor: ?item=<postazione> sceglie il ruolo e mette in evidenza il posto (una volta sola) */
  const fromItem = q.get("item") ? roleForItem(sections, q.get("item")) : null;
  if (fromItem) mRole = fromItem.role.id;
  if (!mRole || !roles.find((r) => r.id === mRole)) mRole = (roles.find((r) => r.open > 0) || roles[0]).id;
  const head = el(`<section class="card"><div class="form-row">
    <div class="field"><label for="mRole">Ruolo</label><select id="mRole">${roles.map((r) => `<option value="${r.id}">${esc(r.section + " · " + r.name)} (${r.open} ${r.open === 1 ? "scoperto" : "scoperti"} su ${r.slots.length})</option>`).join("")}</select></div>
    <div class="field"><label>Pesi</label><span class="pill">${esc(mRuleset.name || "Pesi")} · v${mRuleset.version}</span></div>
    <button type="button" class="btn primary" id="mGo">Calcola</button></div>
    <p class="small muted">In cima chi va bene per il ruolo, in ordine; accanto a ognuno il perché. Chi non si può convocare resta in fondo, con il motivo. Ogni calcolo resta salvato: la convocazione citerà questa proposta.</p></section>`);
  head.querySelector("#mRole").value = mRole;
  if (fromItem) {
    const t = fromItem.target, lab = t.item_label || fromItem.role.name;
    const note = el(`<p class="small focus-seat" role="status"></p>`);
    note.textContent = "Dalla postazione «" + lab + "» del palco: posto " + t.seat_no + " di «" + fromItem.role.name + "» (" + (SLOT_STATUS[t.status] || t.status).toLowerCase() + (t.musician_name ? ", ora " + t.musician_name : "") + ").";
    head.appendChild(note);
    q.delete("item"); history.replaceState(null, "", "?id=" + p.id + "&t=matching&role=" + mRole);
  }
  head.querySelector("#mRole").onchange = (e) => { mRole = e.target.value; history.replaceState(null, "", "?id=" + p.id + "&t=matching&role=" + mRole); loadLastRun(); };
  head.querySelector("#mGo").onclick = compute;
  panel.appendChild(head);
  panel.appendChild(el(`<div id="mOut"></div>`));   /* el() rende UN elemento: il contenitore va appeso a parte */
  /* da «Convoca altri»: un calcolo nuovo, non quello salvato prima delle risposte */
  if (q.get("ricalcola")) { history.replaceState(null, "", "?id=" + p.id + "&t=matching&role=" + mRole); await compute(); }
  else await loadLastRun();
}
async function loadLastRun() {
  const out = app.querySelector("#mOut");
  out.innerHTML = `<div class="loading">Un attimo…</div>`;
  try {
    mRun = await match.lastRun(mRole);
    if (!mRun) { out.innerHTML = ""; out.appendChild(el(`<div class="empty">Nessun calcolo ancora per questo ruolo. Premi «Calcola».</div>`)); return; }
    paintResults(out);
  } catch (e) { setState(out.firstElementChild, "err", errMsg(e)); }
}
async function compute() {
  const out = app.querySelector("#mOut");
  out.innerHTML = `<div class="loading">Calcolo…</div>`;
  try {
    const data = await match.candidates(p.id, mRole);
    data.skillNames = Object.fromEntries(cat.skills.map((s) => [s.code, s.name]));
    const results = rankCandidates(data, mWeights, new Date());
    const runId = await match.saveRun(p.id, mRole, mWeights, results, ENGINE_VERSION);
    toast(`${results.filter((r) => r.eligible).length} idonei su ${results.length}. Proposta salvata.`);
    mRun = { id: runId, at: new Date().toISOString(), weights: mWeights, ruleset_version: mRuleset.version, results };
    paintResults(out);
  } catch (e) { out.innerHTML = ""; const d = el(`<div class="err"></div>`); d.textContent = errMsg(e); out.appendChild(d); }
}
function paintResults(out) {
  const role = sections.flatMap((s) => s.roles).find((r) => r.id === mRole);
  const openSlots = role ? role.slots.filter((x) => x.status === "open") : [];
  const ordered = applyOverrides(mRun.results.map((r) => ({ ...r })));
  out.innerHTML = "";
  out.appendChild(el(`<p class="small muted">Calcolato il ${esc(fmtDateTime(mRun.at))}${mRun.ruleset_version ? ", pesi v" + mRun.ruleset_version : ", pesi di partenza"}. ${openSlots.length ? openSlots.length + (openSlots.length === 1 ? " posto scoperto" : " posti scoperti") : "Nessun posto scoperto"}.</p>`));
  const bar = el(`<div class="row invite-bar"><span class="small muted" id="selCount">Seleziona chi convocare</span><span class="spacer"></span><button type="button" class="btn primary" id="inviteSel" disabled>Convoca i selezionati</button></div>`);
  out.appendChild(bar);
  const ul = el(`<ul class="list" id="mList"></ul>`);
  const selected = new Set();
  const ml = matchingLista({ bar, productionId: p.id, roleId: mRole, ordinati: ordered, selezione: selected, dopo: () => {} });
  const refreshBar = () => { ml.aggiorna(selected.size); bar.querySelector("#selCount").textContent = selected.size ? selected.size + (selected.size === 1 ? " selezionato" : " selezionati") : "Seleziona chi convocare"; bar.querySelector("#inviteSel").disabled = !selected.size; };
  bar.querySelector("#inviteSel").onclick = () => inviteDialog([...selected]);
  ordered.forEach((r, i) => {
    const pos = i + 1;
    const li = el(`<li class="list-item match${r.eligible ? "" : " off"}"><label class="pick"><input type="checkbox" aria-label="Seleziona"></label><div class="rank"></div><div class="grow"><div class="title"></div><div class="sub"></div><div class="why small"></div></div><div class="actions"></div></li>`);
    const cb = li.querySelector("input");
    if (!r.eligible) cb.disabled = true;
    cb.onchange = () => { if (cb.checked) selected.add(r.musician_id); else selected.delete(r.musician_id); refreshBar(); };
    li.querySelector(".rank").textContent = pos;
    li.querySelector(".title").textContent = r.name;
    li.querySelector(".sub").innerHTML = `<span class="pill ${r.eligible ? (r.score >= 70 ? "ok" : r.score >= 50 ? "accent" : "warn") : "danger"}">${r.eligible ? r.score + "/100" : "non idoneo"}</span>` +
      (r.override_rank ? ` <span class="pill warn" title="${esc(r.override_reason)}">scelta manuale</span>` : "") +
      (r.warnings || []).map((w) => ` <span class="pill">${esc(w)}</span>`).join("");
    li.querySelector(".why").textContent = explain(r).replace(/^[^—]+— \d+\/100\.\s*/, "");
    const act = li.querySelector(".actions");
    if (r.eligible && openSlots.length) {
      const b = el(`<button type="button" class="btn small primary">Assegna</button>`);
      b.onclick = async () => {
        const yes = await confirm({ title: "Assegnare " + r.name + "?", text: `${role.name}, posto ${openSlots[0].seat_no}. Assegnazione diretta: il posto risulta confermato.`, ok: "Assegna" });
        if (!yes) return;
        try { await api.assignSlot(openSlots[0].id, r.musician_id, "dal matching, posizione " + pos); toast("Assegnato."); sections = groupStaffing(await api.staffing(p.id)); paintResults(out); }
        catch (e) { toast(errMsg(e), { err: true }); }
      };
      act.appendChild(b);
    }
    if (!r.override_rank && pos > 1) {
      const up = el(`<button type="button" class="btn small ghost" title="Metti in cima, con un motivo">In cima</button>`);
      up.onclick = () => overrideDialog(r, out);
      act.appendChild(up);
    }
    ul.appendChild(li);
  });
  out.appendChild(ul);
}
function overrideDialog(r, out) {
  const ov = el(`<div class="modal-ov" role="dialog" aria-modal="true"><div class="modal"><h2>Mettere ${esc(r.name)} in cima?</h2>
    <p class="small muted">La proposta del sistema resta salvata; la tua scelta le si sovrappone con il motivo, che finisce nel registro.</p>
    <div class="field"><label for="ovWhy">Motivo</label><input id="ovWhy" placeholder="es. richiesta del direttore"></div>
    <div class="actions"><button type="button" class="btn" id="no">Annulla</button><button type="button" class="btn primary" id="ok">Conferma</button></div></div></div>`);
  const close = () => ov.remove();
  ov.querySelector("#no").onclick = close;
  ov.addEventListener("click", (e) => { if (e.target === ov) close(); });
  ov.querySelector("#ok").onclick = async () => {
    const why = ov.querySelector("#ovWhy").value.trim();
    if (why.length < 3) return toast("Serve un motivo.", { err: true });
    try {
      await match.override(mRun.id, r.musician_id, 1, why);
      for (const x of mRun.results) if (x.override_rank === 1) { x.override_rank = null; }
      const me = mRun.results.find((x) => x.musician_id === r.musician_id); me.override_rank = 1; me.override_reason = why;
      close(); toast("Scelta registrata."); paintResults(out);
    } catch (e) { toast(errMsg(e), { err: true }); }
  };
  document.body.appendChild(ov); ov.querySelector("#ovWhy").focus();
}


function inviteDialog(musicianIds) {
  const role = sections.flatMap((s) => s.roles).find((r) => r.id === mRole);
  const dflt = p.reply_deadline ? toLocalInput(p.reply_deadline) : toLocalInput(new Date(Date.now() + 7 * 86400000).toISOString());
  const ov = el(`<div class="modal-ov" role="dialog" aria-modal="true"><div class="modal"><h2>Convocare ${musicianIds.length} ${musicianIds.length === 1 ? "musicista" : "musicisti"}?</h2>
    <p class="small muted">Ruolo: ${esc(role?.name || "")}. Ognuno riceve un'email con un link per rispondere dal telefono: sì, no, o solo alcune date. La risposta arriva qui, nella scheda Convocazioni.</p>
    <div class="field"><label for="invDl">Scadenza per rispondere</label><input id="invDl" type="datetime-local"></div>
    <div class="field"><label for="invNote">Nota nell'email</label><textarea id="invNote" rows="2" placeholder="facoltativa, es. prove obbligatorie"></textarea></div>
    <div class="actions"><button type="button" class="btn" id="no">Annulla</button><button type="button" class="btn primary" id="ok">Convoca</button></div></div></div>`);
  ov.querySelector("#invDl").value = dflt;
  const close = () => ov.remove();
  ov.querySelector("#no").onclick = close;
  ov.addEventListener("click", (e) => { if (e.target === ov) close(); });
  ov.querySelector("#ok").onclick = async () => {
    const deadline = fromLocalInput(ov.querySelector("#invDl").value);
    try {
      const n = await inv.invite(p.id, mRole, musicianIds, { deadline, note: ov.querySelector("#invNote").value.trim(), runId: mRun?.id || null });
      const saltati = musicianIds.length - n;
      close();
      const esito = n ? inv.esitoEmail(await inv.notifyNow(p.id)) : "";
      toast(n + (n === 1 ? " convocazione creata" : " convocazioni create")
        + (saltati > 0 ? "; " + saltati + (saltati === 1 ? " non convocato" : " non convocati") + ": già convocati per questo ruolo o hanno scelto di non ricevere proposte" : "")
        + ". " + esito);
      tab = "convocazioni"; history.replaceState(null, "", "?id=" + p.id + "&t=convocazioni"); paint();
    } catch (e) { toast(errMsg(e), { err: true }); }
  };
  document.body.appendChild(ov);
}

/* ---------------------------------------------------------------- Cerca (V1/c)
   Tutti i posti scoperti in una schermata: per ogni ruolo chi va bene e perché (fascia e ragioni, mai un punteggio),
   si spunta chi interpellare e si manda una sola richiesta di disponibilità. Usa le stesse RPC del Matching. */
const cSel = new Map();   /* roleId -> Set(musicianId) */
const cRun = new Map();   /* roleId -> runId del calcolo salvato */
async function paintCerca() {
  const panel = app.querySelector("#panel");
  panel.innerHTML = `<div class="loading">Un attimo…</div>`;
  cSel.clear(); cRun.clear();
  try {
    sections = groupStaffing(await api.staffing(p.id));
    mRuleset = await match.activeRuleset(ctx.org.org_id); mWeights = mRuleset.weights;
  } catch (e) { setState(panel.firstElementChild, "err", errMsg(e)); return; }
  const roles = sections.flatMap((s) => s.roles.map((r) => ({ ...r, section: s.name, open: r.slots.filter((x) => x.status === "open" || x.status === "replaced").length }))).filter((r) => r.open > 0);
  panel.innerHTML = "";
  if (!roles.length) { panel.appendChild(el(`<div class="empty">Nessun posto scoperto. Quando ce ne sono, qui trovi chi interpellare per tutti insieme.</div>`)); return; }
  const tot = roles.reduce((n, r) => n + r.open, 0);
  panel.appendChild(el(`<p class="small muted">${tot} ${tot === 1 ? "posto scoperto" : "posti scoperti"} in ${roles.length} ${roles.length === 1 ? "ruolo" : "ruoli"}. Apri un ruolo per vedere chi va bene e perché; spunta più persone di quanti sono i posti, se vuoi un margine: la prima risposta positiva occupa il posto.</p>`));
  const bar = el(`<div class="row invite-bar"><span class="small muted" id="cCount">Spunta chi vuoi interpellare</span><span class="spacer"></span><button type="button" class="btn primary" id="cGo" disabled>Chiedi disponibilità</button></div>`);
  panel.appendChild(bar);
  const refresh = () => {
    const n = [...cSel.values()].reduce((a, x) => a + x.size, 0), r = [...cSel.values()].filter((x) => x.size).length;
    bar.querySelector("#cCount").textContent = n ? n + (n === 1 ? " persona" : " persone") + " per " + r + (r === 1 ? " ruolo" : " ruoli") : "Spunta chi vuoi interpellare";
    bar.querySelector("#cGo").disabled = !n;
  };
  bar.querySelector("#cGo").onclick = () => cercaDialog(roles);
  for (const r of roles) {
    const d = el(`<details class="role"><summary>${famChip(r.instrument_code)}<span class="title"></span><span class="pill warn"></span><span class="sub"></span></summary><div class="role-body"><div class="loading">Un attimo…</div></div></details>`);
    d.querySelector(".title").textContent = r.section + " · " + r.name;
    d.querySelector(".pill").textContent = r.open + (r.open === 1 ? " scoperto" : " scoperti");
    d.querySelector(".sub").textContent = [r.instrument_name, PART[r.part], r.min_level ? "livello ≥ " + r.min_level : ""].filter(Boolean).join(" · ");
    let loaded = false;
    d.addEventListener("toggle", async () => { if (!d.open || loaded) return; loaded = true; await cercaRole(d.querySelector(".role-body"), r, refresh); });
    panel.appendChild(d);
    if (r.id === q.get("role")) d.open = true;
  }
}
async function cercaRole(body, role, refresh) {
  try {
    const data = await match.candidates(p.id, role.id);
    data.skillNames = Object.fromEntries(cat.skills.map((s) => [s.code, s.name]));
    const results = rankCandidates(data, mWeights, new Date());
    try { cRun.set(role.id, await match.saveRun(p.id, role.id, mWeights, results, ENGINE_VERSION)); } catch (_) { /* la proposta resta a schermo anche se il salvataggio fallisce */ }
    body.innerHTML = "";
    const ok = results.filter((x) => x.eligible), no = results.filter((x) => !x.eligible);
    if (!ok.length) body.appendChild(el(`<div class="empty">Nessuno in elenco va bene per questo ruolo.</div>`));
    const ul = el(`<ul class="list"></ul>`);
    const row = (r, convocabile) => {
      const li = el(`<li class="list-item match${convocabile ? "" : " off"}"><label class="pick"><input type="checkbox" aria-label="Seleziona"></label><div class="grow"><div class="title"></div><div class="sub"></div><div class="why small"></div></div></li>`);
      const cb = li.querySelector("input"); if (!convocabile) cb.disabled = true;
      cb.onchange = () => { const set = cSel.get(role.id) || new Set(); if (cb.checked) set.add(r.musician_id); else set.delete(r.musician_id); cSel.set(role.id, set); refresh(); };
      li.querySelector(".title").textContent = r.name;
      li.querySelector(".sub").innerHTML = `<span class="pill ${convocabile ? (r.score >= 70 ? "ok" : r.score >= 50 ? "accent" : "warn") : "danger"}">${esc(fitLabel(r))}</span>` + (r.warnings || []).map((w) => ` <span class="pill">${esc(w)}</span>`).join("");
      li.querySelector(".why").textContent = reasonsText(r);
      return li;
    };
    ok.forEach((r) => ul.appendChild(row(r, true)));
    body.appendChild(ul);
    if (no.length) {
      const more = el(`<details class="role"><summary><span class="title"></span></summary><ul class="list"></ul></details>`);
      more.querySelector(".title").textContent = "Non convocabili (" + no.length + ")";
      no.forEach((r) => more.querySelector("ul").appendChild(row(r, false)));
      body.appendChild(more);
    }
  } catch (e) { body.innerHTML = ""; const d = el(`<div class="err"></div>`); d.textContent = errMsg(e); body.appendChild(d); }
}
function cercaDialog(roles) {
  const picks = roles.map((r) => ({ role: r, ids: [...(cSel.get(r.id) || [])] })).filter((x) => x.ids.length);
  if (!picks.length) return;
  const posti = picks.reduce((n, x) => n + x.role.open, 0), persone = picks.reduce((n, x) => n + x.ids.length, 0);
  const dflt = p.reply_deadline ? toLocalInput(p.reply_deadline) : toLocalInput(new Date(Date.now() + 7 * 86400000).toISOString());
  const ov = el(`<div class="modal-ov" role="dialog" aria-modal="true"><div class="modal"><h2></h2>
    <p class="small muted">Ognuno riceve un'email con un link per rispondere dal telefono: sì, no, o solo alcune date. Le risposte arrivano nella scheda Convocazioni.</p>
    <ul class="small" id="cList"></ul>
    <div class="field"><label for="cDl">Scadenza per rispondere</label><input id="cDl" type="datetime-local"></div>
    <div class="field"><label for="cNote">Nota nell'email</label><textarea id="cNote" rows="2" placeholder="facoltativa, es. prove obbligatorie"></textarea></div>
    <div class="actions"><button type="button" class="btn" id="no">Annulla</button><button type="button" class="btn primary" id="ok">Invia</button></div></div></div>`);
  ov.querySelector("h2").textContent = posti + (posti === 1 ? " posto" : " posti") + " · " + persone + (persone === 1 ? " persona" : " persone") + " da interpellare";
  for (const x of picks) { const li = document.createElement("li"); li.textContent = x.role.name + ": " + x.ids.length + (x.ids.length === 1 ? " persona" : " persone") + " per " + x.role.open + (x.role.open === 1 ? " posto" : " posti"); ov.querySelector("#cList").appendChild(li); }
  ov.querySelector("#cDl").value = dflt;
  const close = () => ov.remove();
  ov.querySelector("#no").onclick = close;
  ov.addEventListener("click", (e) => { if (e.target === ov) close(); });
  ov.querySelector("#ok").onclick = async () => {
    const deadline = fromLocalInput(ov.querySelector("#cDl").value), note = ov.querySelector("#cNote").value.trim();
    let creati = 0, saltati = 0;
    try {
      for (const x of picks) { const n = await inv.invite(p.id, x.role.id, x.ids, { deadline, note, runId: cRun.get(x.role.id) || null }); creati += n; saltati += x.ids.length - n; }
      close();
      const esito = creati ? inv.esitoEmail(await inv.notifyNow(p.id)) : "";
      toast(posti + (posti === 1 ? " posto" : " posti") + " · " + creati + (creati === 1 ? " persona contattata" : " persone contattate")
        + (saltati > 0 ? "; " + saltati + (saltati === 1 ? " non contattata" : " non contattate") + ": già convocate per quel ruolo o senza consenso alle proposte" : "") + ". " + esito);
      tab = "convocazioni"; history.replaceState(null, "", "?id=" + p.id + "&t=convocazioni"); paint();
    } catch (e) { close(); toast(errMsg(e) + (creati ? " (" + creati + " già create: controlla Convocazioni)" : ""), { err: true }); }
  };
  document.body.appendChild(ov);
}

/* ---------------------------------------------------------------- Convocazioni */
async function paintConvocazioni() {
  const panel = app.querySelector("#panel");
  panel.innerHTML = `<div id="cvSummary" class="row"></div><div id="cv"><div class="loading">Un attimo…</div></div>`;
  await loadConvocazioni();
}
async function loadConvocazioni() {
  const box = app.querySelector("#cv"), sum = app.querySelector("#cvSummary");
  try {
    if (!musicians) { try { musicians = await listMusicians(ctx.org.org_id); } catch { musicians = []; } }
    const [rows, st, need, riserve, listaRiserve] = await Promise.all([inv.list(p.id), api.staffing(p.id), inv.reconfirmNeeded(p.id).catch(() => []), inv.reserveFlags(p.id).catch(() => new Set()), casc.list(p.id).catch(() => [])]);
    const cascate = perRuolo(listaRiserve);
    for (const r of rows) r.reserve_only = riserve.has(r.id);
    paintRiepilogo(rows);
    sections = groupStaffing(st);
    const c = staffingCounts(sections);
    const waiting = rows.filter((r) => ["draft", "sent", "viewed"].includes(r.status)).length;
    const yes = rows.filter((r) => ["available", "partial"].includes(r.status)).length;
    const noReply = rows.filter((r) => ["no_reply", "expired"].includes(r.status)).length;
    sum.innerHTML = "";
    if (c.seats) sum.appendChild(el(`<span class="pill ${c.open ? "warn" : "ok"}">${c.open ? c.open + (c.open === 1 ? " posto scoperto" : " posti scoperti") : "organico completo"}</span>`));
    if (waiting) sum.appendChild(el(`<span class="pill accent">${waiting} in attesa</span>`));
    if (yes) sum.appendChild(el(`<span class="pill ok">${yes} da confermare</span>`));
    if (noReply) sum.appendChild(el(`<span class="pill warn">${noReply} senza risposta</span>`));
    box.innerHTML = "";
    /* condizioni cambiate dopo la risposta: chi manca e cosa è cambiato; la riconferma la chiede lo staff */
    const rc = reconfirmSummary(need);
    if (rc.total) {
      const nomi = changedNames(need.flatMap((r) => r.changed));
      const b = el(`<div class="banner" id="rcBanner"><p></p><div class="row"></div></div>`);
      b.querySelector("p").textContent = `Condizioni cambiate (v${rc.version}: ${nomi}) · ${reconfirmText(rc.total)}` + (rc.asked ? ` · riconferma già chiesta a ${rc.asked}` : "") + ". Chi è confermato resta confermato finché non risponde.";
      const act = b.querySelector(".row");
      const all = need.filter((r) => !r.requested_at && r.notification_status !== "pending" && r.notification_status !== "sending").map((r) => r.invitation_id);
      if (all.length) { const bt = el(`<button type="button" class="btn small primary">Chiedi riconferma a tutti (${all.length})</button>`); bt.onclick = () => chiediRiconferma(all); act.appendChild(bt); }
      box.appendChild(b);
    }
    if (!rows.length && !cascate.size) {
      box.appendChild(el(`<div class="empty">Nessuna convocazione ancora. Dal Matching scegli chi chiamare e premi «Convoca i selezionati».</div>`));
      box.appendChild(el(`<p><a class="btn primary" href="?id=${esc(p.id)}&t=matching">Vai al Matching</a></p>`));
      return;
    }
    const sol = daSollecitare(rows);
    if (sol.length && !cvFiltro) box.appendChild(promemoriaCard(sol));
    const viste = filtraInviti(rows, cvFiltro);
    if (cvFiltro) {
      const nome = (RIEPILOGO.find(([k]) => k === cvFiltro) || [])[1] || "";
      const fb = el(`<div class="row filtro-attivo"><span class="pill accent"></span><button type="button" class="btn small ghost">Mostra tutti</button></div>`);
      fb.querySelector(".pill").textContent = "Filtro: " + nome + " (" + viste.length + ")";
      fb.querySelector("button").onclick = () => { cvFiltro = ""; history.replaceState(null, "", "?id=" + p.id + "&t=convocazioni"); paint(); };
      box.insertBefore(fb, box.firstChild);
      if (!viste.length) box.appendChild(el(`<div class="empty">Nessuna convocazione in questa casella.</div>`));
    }
    const byRole = new Map();
    for (const r of viste) { if (!byRole.has(r.role_id)) byRole.set(r.role_id, { name: r.role_name, rows: [] }); byRole.get(r.role_id).rows.push(r); }
    /* un ruolo con la lista di riserve ma ancora nessun invito ha comunque la sua scheda (non con un filtro attivo) */
    if (!cvFiltro) for (const roleId of cascate.keys()) if (!byRole.has(roleId)) { const rl = sections.flatMap((s) => s.roles).find((r) => r.id === roleId); if (rl) byRole.set(roleId, { name: rl.name, rows: [] }); }
    for (const [roleId, g] of byRole) {
      const role = sections.flatMap((s) => s.roles).find((r) => r.id === roleId);
      const open = role ? role.slots.filter((x) => x.status === "open").length : 0;
      const card = el(`<section class="card"><div class="row">${famChip(role && role.instrument_code)}<h3></h3><span class="pill ${open ? "warn" : "ok"}">${open ? open + (open === 1 ? " scoperto" : " scoperti") : "completo"}</span><span class="spacer"></span><a class="btn small" href="?id=${esc(p.id)}&t=matching&role=${esc(roleId)}&ricalcola=1">Convoca altri</a></div><ul class="list compact"></ul></section>`);
      card.querySelector("h3").textContent = g.name;
      const ul = card.querySelector("ul");
      for (const r of g.rows) ul.appendChild(invitationRow(r, open));
      /* cascata di riserve: «Chiama il prossimo» nella riga del titolo, la lista sotto (chiusa di serie) */
      if (role) {
        const ultimaNota = rows.filter((x) => x.role_id === roleId).reverse().map((x) => x.note_admin).find(Boolean) || "";
        const cs = cascataRuolo({ p, role, open, lista: cascate.get(roleId) || [], ultimaNota, pool: musicians, dopo: loadConvocazioni });
        if (cs.bottone) card.querySelector(".row .spacer").after(cs.bottone);
        card.appendChild(cs.dettagli);
      }
      box.appendChild(card);
    }
  } catch (e) { box.innerHTML = ""; setState(box, "err", errMsg(e)); }
}
/* Promemoria a chi non ha risposto (I7): avanzata, chiusa di serie. Nessuna email parte da qui: per ognuno si fa un link nuovo
   (il vecchio smette di valere) e si prepara il messaggio da mandare a mano, uno alla volta o tutti insieme. */
function promemoriaCard(sol) {
  const d = el(`<details class="card avanzate" id="promemoria"><summary><b>Promemoria a chi non ha risposto</b> <span class="pill warn"></span></summary>
    <p class="small muted">Scegli chi sollecitare: per ognuno si crea un link nuovo (quello di prima smette di funzionare) e ti preparo il messaggio per WhatsApp. Non parte nessuna email.</p>
    <ul class="list" id="pmList"></ul>
    <div class="row"><button type="button" class="btn primary" id="pmGo">Prepara i messaggi</button></div>
    <div id="pmOut"></div></details>`);
  d.querySelector(".pill").textContent = String(sol.length);
  const ul = d.querySelector("#pmList");
  for (const r of sol) {
    const li = el(`<li class="list-item"><label class="grow"><input type="checkbox" checked> <span class="title"></span></label></li>`);
    li.querySelector("input").dataset.id = r.id;
    li.querySelector(".title").textContent = r.musician_name + " · " + (INV_STATUS[r.status] || r.status);
    ul.appendChild(li);
  }
  d.querySelector("#pmGo").onclick = async () => {
    const scelti = sol.filter((r) => d.querySelector(`input[data-id="${r.id}"]`).checked);
    if (!scelti.length) { toast("Scegli almeno una persona.", { err: true }); return; }
    const yes = await confirm({ title: "Preparare " + scelti.length + (scelti.length === 1 ? " messaggio?" : " messaggi?"), text: "Ognuno riceve un link nuovo e quello di prima smette di funzionare. I messaggi li mandi tu.", ok: "Prepara" });
    if (!yes) return;
    const out = d.querySelector("#pmOut"); out.innerHTML = `<div class="loading">Un attimo…</div>`;
    const voci = []; let falliti = 0;
    for (const r of scelti) {
      try {
        const tok = await inv.relink(r.id);
        const url = location.origin + BASE + "/rispondi/?t=" + encodeURIComponent(tok);
        let tel = ""; try { tel = await phoneOf(r.musician_id); } catch { /* senza numero si sceglie il contatto */ }
        voci.push({ nome: r.musician_name, tel, testo: messaggioPromemoria({ nomeCompleto: r.musician_name, nome: await nomeProprioDi(r.musician_id), titolo: p.title, url, nota: r.note_admin }) });
      } catch { falliti++; }
    }
    out.innerHTML = "";
    if (falliti) out.appendChild(el(`<p class="small">${falliti} su ${scelti.length} non preparati: riprova da «Copia link» sulla riga.</p>`));
    out.appendChild(el(`<p class="small muted">Questi link non si rivedono: copiali ora.</p>`));
    for (const v of voci) {
      const li = el(`<div class="list-item"><div class="grow"><div class="title"></div></div><div class="actions"><a class="btn small" target="_blank" rel="noopener">Apri WhatsApp</a><button type="button" class="btn small">Copia</button></div></div>`);
      li.querySelector(".title").textContent = v.nome;
      li.querySelector("a").href = safeHttpUrl(linkWhatsApp(v.tel, v.testo));
      li.querySelector("button").onclick = async () => { try { await navigator.clipboard.writeText(v.testo); toast("Copiato."); } catch { toast("Non riesco a copiare: apri WhatsApp.", { err: true }); } };
      out.appendChild(li);
    }
    if (voci.length > 1) {
      const all = el(`<button type="button" class="btn">Copia tutti i messaggi</button>`);
      all.onclick = async () => { try { await navigator.clipboard.writeText(messaggiInsieme(voci)); toast("Copiati " + voci.length + " messaggi."); } catch { toast("Non riesco a copiare.", { err: true }); } };
      out.appendChild(all);
    }
  };
  return d;
}
function invitationRow(r, openSlots) {
  const li = el(`<li class="list-item"><div class="grow"><div class="title"></div><div class="sub"></div></div><div class="actions"></div></li>`);
  li.querySelector(".title").textContent = r.musician_name + (r.wave > 1 ? " · onda " + r.wave : "");
  const bits = [];
  if (r.deadline && ["draft", "sent", "viewed"].includes(r.status)) bits.push("entro " + fmtDateTime(r.deadline));
  if (r.responded_at) bits.push("risposto " + fmtDateTime(r.responded_at));
  if (r.status === "partial") bits.push(`${r.dates_yes} date su ${r.dates_total}`);
  if (r.reserve_only && r.status === "available") bits.push("disponibile solo se manca qualcuno");
  if (r.note_musician) bits.push("«" + r.note_musician + "»");
  if (r.notification_status === "pending") bits.push("email in coda");
  if (r.notification_status === "sending") bits.push("email in spedizione");
  if (r.notification_status === "failed") bits.push("email NON consegnata" + (r.notification_last_error ? " (" + r.notification_last_error + ")" : ""));
  if (dicePosto(r)) bits.push("posto " + r.slot_seat);
  /* il link è una chiave: se inoltrato, qualcun altro può cambiare la risposta. Non si impedisce, si vede */
  if (Number(r.n_answers) > 1) bits.push("ha cambiato risposta " + (r.n_answers - 1 === 1 ? "una volta" : (r.n_answers - 1) + " volte") + " (la storia è in «…»)");
  li.querySelector(".sub").textContent = bits.join(" · ");
  const act = li.querySelector(".actions");
  act.appendChild(el(`<span class="pill ${INV_PILL[r.status] || ""}">${esc(INV_STATUS[r.status] || r.status)}</span>`));
  if (r.stale) act.appendChild(el(`<span class="pill warn" title="Le condizioni sono cambiate da quando ha risposto (v${esc(r.accepted_version)} → v${esc(r.current_version)})">${r.reconfirm_requested_at ? "Riconferma chiesta" : "Da riconfermare"}</span>`));
  const btn = (label, cls, fn) => { const b = el(`<button type="button" class="btn small ${cls}">${label}</button>`); b.onclick = fn; act.appendChild(b); };
  /* conferme, revoche e promemoria mettono un'email in coda: parte subito, e si dice com'è andata */
  const doAction = async (action, reason, okMsg) => {
    try {
      await inv.action(r.id, action, reason);
      const esito = ["confirm", "revoke", "remind"].includes(action) ? inv.esitoEmail(await inv.notifyNow(p.id)) : "";
      toast((okMsg + " " + esito).trim()); await loadConvocazioni();
    } catch (e) { toast(errMsg(e), { err: true }); }
  };
  if (["available", "partial", "reserve"].includes(r.status) && openSlots > 0) btn("Conferma", "primary", async () => {
    const yes = await confirm({ title: "Confermare " + r.musician_name + "?", text: "Prende il primo posto scoperto del ruolo. Il musicista non potrà più cambiare la risposta da solo.", ok: "Conferma" });
    if (yes) doAction("confirm", "", "Confermato: il musicista riceve l'email con il posto e le date.");
  });
  if (r.stale && !r.reconfirm_requested_at && r.notification_status !== "pending" && r.notification_status !== "sending") btn("Chiedi riconferma", "", () => chiediRiconferma([r.id]));
  if (["available", "partial"].includes(r.status)) btn("Riserva", "", () => doAction("reserve", "", "In riserva."));
  if (["sent", "viewed"].includes(r.status) && r.notification_status !== "pending" && r.notification_status !== "sending") btn("Promemoria", "", () => doAction("remind", "", "Promemoria mandato."));
  if (r.status === "confirmed") btn("Revoca", "danger", async () => {
    const why = await dialogoTesto({ title: "Revocare la conferma di " + r.musician_name + "?", text: "Il posto torna scoperto e il musicista riceve l'avviso. Il motivo resta nella storia.", label: "Motivo", ok: "Revoca", danger: true });
    if (why === null) return;
    doAction("revoke", why, "Conferma revocata: il posto è di nuovo scoperto.");
  });
  /* il link è una chiave: per rimandarlo (WhatsApp, email finita in spam) se ne fa uno nuovo e quello di prima smette di valere */
  if (["sent", "viewed", "available", "partial", "unavailable", "no_reply", "confirmed", "reserve"].includes(r.status)) btn("Copia link", "ghost", async () => {
    const yes = await confirm({ title: "Nuovo link per " + r.musician_name + "?", text: "Il link che ha ricevuto finora smette di funzionare: da adesso vale solo quello nuovo, che ti mostro subito per mandarlo tu (WhatsApp, SMS).", ok: "Crea il link nuovo" });
    if (!yes) return;
    try {
      const tok = await inv.relink(r.id);
      const url = location.origin + BASE + "/rispondi/?t=" + encodeURIComponent(tok);
      const testo = messaggioConvocazione({ nomeCompleto: r.musician_name, nome: await nomeProprioDi(r.musician_id), titolo: p.title, url, nota: r.note_admin });
      let tel = ""; try { tel = await phoneOf(r.musician_id); } catch { /* senza numero resta «Copia» */ }
      await mostraLink(testo, r.musician_name, tel);
      await loadConvocazioni();
    } catch (e) { toast(errMsg(e), { err: true }); }
  });
  if (!["confirmed", "cancelled", "revoked", "replaced"].includes(r.status)) btn("Annulla", "ghost", async () => {
    const yes = await confirm({ title: "Annullare la convocazione?", text: "Il link smette di funzionare. Se ha già risposto, la risposta resta nella storia.", ok: "Annulla convocazione", danger: true });
    if (yes) doAction("cancel", "", "Annullata.");
  });
  const hist = el(`<button type="button" class="btn small ghost" title="Storia">…</button>`);
  hist.onclick = async () => {
    try {
      const evs = await inv.events(r.id);
      const ov = el(`<div class="modal-ov" role="dialog" aria-modal="true"><div class="modal"><h2>${esc(r.musician_name)}</h2><ul class="plain small" id="evl"></ul><div class="actions"><button type="button" class="btn" id="no">Chiudi</button></div></div></div>`);
      for (const e of evs) { const li2 = document.createElement("li"); li2.textContent = fmtDateTime(e.at) + " · " + (INV_EVENT[e.event] || e.event) + (e.meta?.answer ? " (" + (INV_STATUS[e.meta.answer] || e.meta.answer) + ")" : "") + (e.meta?.reason ? " · " + e.meta.reason : ""); ov.querySelector("#evl").appendChild(li2); }
      ov.querySelector("#no").onclick = () => ov.remove(); ov.addEventListener("click", (e) => { if (e.target === ov) ov.remove(); });
      document.body.appendChild(ov);
    } catch (e) { toast(errMsg(e), { err: true }); }
  };
  act.appendChild(hist);
  return li;
}


/* Finestra con un campo di testo (al posto di prompt()); restituisce il testo o null se si annulla. */
function dialogoTesto({ title, text = "", label = "", ok = "Conferma", danger = false }) {
  return new Promise((resolve) => {
    const ov = el(`<div class="modal-ov" role="dialog" aria-modal="true"><div class="modal"><h2></h2><p class="muted"></p><div class="field"><label for="dtx"></label><textarea id="dtx" rows="3" maxlength="500"></textarea></div>
      <div class="actions"><button type="button" class="btn" data-x="0">Annulla</button><button type="button" class="btn ${danger ? "danger" : "primary"}" data-x="1"></button></div></div></div>`);
    ov.querySelector("h2").textContent = title; ov.querySelector("p").textContent = text; ov.querySelector("label").textContent = label; ov.querySelector("[data-x='1']").textContent = ok;
    const done = (v) => { ov.remove(); document.removeEventListener("keydown", onKey); resolve(v); };
    const onKey = (e) => { if (e.key === "Escape") done(null); };
    ov.querySelector("[data-x='0']").onclick = () => done(null);
    ov.querySelector("[data-x='1']").onclick = () => done(ov.querySelector("#dtx").value.trim());
    ov.addEventListener("click", (e) => { if (e.target === ov) done(null); });
    document.addEventListener("keydown", onKey); document.body.appendChild(ov); ov.querySelector("#dtx").focus();
  });
}
/* Il link nuovo, già dentro un messaggio da incollare. Non si conserva da nessuna parte: se chiudi senza copiare se ne fa un altro. */
function mostraLink(messaggio, nome, tel = "") {
  return new Promise((resolve) => {
    const ov = el(`<div class="modal-ov" role="dialog" aria-modal="true"><div class="modal"><h2></h2><p class="muted">Il link di prima non vale più. Copia il messaggio e mandalo tu: questo link non si rivede.</p>
      <div class="field"><label for="lkm">Messaggio</label><textarea id="lkm" rows="4" readonly></textarea></div>
      <div class="actions"><button type="button" class="btn" data-x="0">Chiudi</button><a class="btn" data-x="wa" target="_blank" rel="noopener" hidden>Apri WhatsApp</a><button type="button" class="btn primary" data-x="1">Copia messaggio</button></div></div></div>`);
    ov.querySelector("h2").textContent = "Link nuovo per " + nome;
    const wa = ov.querySelector("[data-x='wa']");
    wa.href = safeHttpUrl(linkWhatsApp(tel, messaggio)); wa.hidden = false;
    if (!tel) wa.title = "Senza numero in scheda si sceglie il contatto in WhatsApp"; ov.querySelector("textarea").value = messaggio;
    const done = () => { ov.remove(); document.removeEventListener("keydown", onKey); resolve(); };
    const onKey = (e) => { if (e.key === "Escape") done(); };
    ov.querySelector("[data-x='0']").onclick = done;
    ov.querySelector("[data-x='1']").onclick = async () => {
      const t = ov.querySelector("textarea");
      try { await navigator.clipboard.writeText(messaggio); toast("Copiato."); } catch { t.select(); toast("Selezionato: copia con ⌘C.", { err: true }); }
    };
    document.addEventListener("keydown", onKey); document.body.appendChild(ov);
  });
}

/* ---------------------------------------------------------------- Feedback */
const SCORES = [["punctuality", "Puntualità"], ["preparation", "Preparazione"], ["artistic", "Qualità artistica"], ["professionalism", "Professionalità"], ["overall", "Complessivo"]];
async function paintFeedback() {
  const panel = app.querySelector("#panel");
  panel.innerHTML = `<p class="small muted">Per ogni musicista confermato: com'è andata davvero. I fatti (presenza, problemi) e il giudizio restano separati dallo storico dei posti, che non si tocca. Le medie che ne derivano dicono sempre su quante produzioni sono calcolate.</p>
    <div id="fbState" class="row"></div><div id="fbList"><div class="loading">Un attimo…</div></div>`;
  const state = panel.querySelector("#fbState");
  if (!["done", "running", "confirmed", "complete"].includes(p.status)) {
    state.appendChild(el(`<span class="pill warn">La produzione non è ancora conclusa</span>`));
    const b = el(`<button type="button" class="btn small">Segna «Conclusa»</button>`);
    b.onclick = async () => { try { await api.update(p.id, { status: "done" }); p.status = "done"; paint(); } catch (e) { toast(errMsg(e), { err: true }); } };
    state.appendChild(b);
  }
  const box = panel.querySelector("#fbList");
  try {
    const rows = await fb.roster(p.id);
    box.innerHTML = "";
    if (!rows.length) { box.appendChild(el(`<div class="empty">Nessun musicista confermato in questa produzione.</div>`)); return; }
    const done = rows.filter((r) => r.feedback_id).length;
    state.appendChild(el(`<span class="pill ${done === rows.length ? "ok" : "accent"}">${done} feedback su ${rows.length}</span>`));
    for (const r of rows) box.appendChild(feedbackRow(r));
  } catch (e) { box.innerHTML = ""; setState(box, "err", errMsg(e)); }
}
function feedbackRow(r) {
  const d = el(`<details class="role fb"><summary><span class="title"></span><span class="pill ${r.feedback_id ? (r.attended === false ? "danger" : "ok") : ""}">${r.feedback_id ? (r.attended === false ? "assente" : (r.overall ? r.overall + "/5" : "registrato")) : "da fare"}</span><span class="sub"></span></summary><div class="role-body"></div></details>`);
  d.querySelector(".title").textContent = r.musician_name;
  d.querySelector(".sub").textContent = r.role_name + " · posto " + r.seat_no;
  const body = d.querySelector(".role-body");
  const form = el(`<div class="fb-form">
    <div class="row"><label class="check-line"><input type="checkbox" class="att"> <span>Presente</span></label><label class="check-line"><input type="checkbox" class="rehire"> <span>Da richiamare</span></label></div>
    <div class="scores"></div>
    <div class="field"><label>Problemi verificati</label><input class="issues" placeholder="es. in ritardo alla prova generale"></div>
    <div class="field"><label>Note private</label><textarea class="note" rows="2"></textarea></div>
    <div class="row"><button type="button" class="btn primary save">Salva</button><span class="small muted saved"></span></div></div>`);
  form.querySelector(".att").checked = r.attended !== false;
  form.querySelector(".rehire").checked = r.rehire !== false;
  form.querySelector(".issues").value = r.issues || ""; form.querySelector(".note").value = r.note || "";
  const sc = form.querySelector(".scores");
  for (const [k, label] of SCORES) {
    const row = el(`<div class="score-row"><span></span><div class="seg"></div></div>`);
    row.querySelector("span").textContent = label;
    for (let n = 1; n <= 5; n++) { const b = el(`<button type="button" class="btn small" data-k="${k}" data-n="${n}">${n}</button>`); if (r[k] === n) b.classList.add("primary"); b.onclick = () => { row.querySelectorAll("button").forEach((x) => x.classList.remove("primary")); b.classList.add("primary"); }; row.querySelector(".seg").appendChild(b); }
    sc.appendChild(row);
  }
  form.querySelector(".save").onclick = async () => {
    const fields = { attended: form.querySelector(".att").checked, rehire: form.querySelector(".rehire").checked, issues: form.querySelector(".issues").value.trim(), note: form.querySelector(".note").value.trim() };
    for (const [k] of SCORES) { const sel = sc.querySelector(`button.primary[data-k="${k}"]`); fields[k] = sel ? Number(sel.dataset.n) : null; }
    try { await fb.save(ctx.org.org_id, p.id, r.musician_id, fields); toast("Feedback salvato."); form.querySelector(".saved").textContent = "Salvato"; d.querySelector("summary .pill").textContent = fields.attended === false ? "assente" : (fields.overall ? fields.overall + "/5" : "registrato"); d.querySelector("summary .pill").className = "pill " + (fields.attended === false ? "danger" : "ok"); }
    catch (e) { toast(errMsg(e), { err: true }); }
  };
  body.appendChild(form);
  return d;
}

/* ---------------------------------------------------------------- stageplot.it */
const editorUrl = (id) => "/app/?p=" + encodeURIComponent(id);
async function paintStageplot() {
  const panel = app.querySelector("#panel");
  panel.innerHTML = `<div id="sp"><div class="loading">Un attimo…</div></div>`;
  const box = panel.querySelector("#sp");
  try {
    if (!p.stageplot_project_id) { await paintSpLink(box); return; }
    const [proj, lk] = await Promise.all([sp.project(p.stageplot_project_id).catch(() => null), sp.links(p.id)]);
    box.innerHTML = "";
    const card = el(`<section class="card"><div class="row"><h3>Progetto collegato</h3><span class="spacer"></span><span class="pill accent" id="spPill"></span></div><p id="spInfo"></p><p class="small muted" id="spHint"></p><div class="row" id="spAct"></div></section>`);
    card.querySelector("#spPill").textContent = proj ? "tuo" : "di un altro account";
    card.querySelector("#spInfo").textContent = proj ? proj.title + " · aggiornato il " + fmtDate(proj.updated_at) : "Il progetto non è nel tuo account stageplot.it (o è stato eliminato): si apre solo da chi lo possiede, e solo da lì si importano le postazioni.";
    const linked = lk.filter((l) => l.status === "linked"), stale = lk.filter((l) => l.status === "stale");
    card.querySelector("#spHint").textContent = p.stageplot_synced_at
      ? `Postazioni importate il ${fmtDateTime(p.stageplot_synced_at)}: ${linked.length} collegate` + (stale.length ? `, ${stale.length} non più sul palco` : "") + "."
      : "Nessuna postazione importata ancora. Le postazioni-persona del disegno diventano posti dell'organico; i posti non si tolgono mai da qui.";
    const act = card.querySelector("#spAct");
    act.appendChild(el(`<a class="btn" href="${esc(editorUrl(p.stageplot_project_id))}" target="_blank" rel="noopener">Apri in stageplot.it</a>`));
    if (proj) { const b = el(`<button type="button" class="btn primary">Importa postazioni…</button>`); b.onclick = () => paintSpImport(box, proj); act.appendChild(b); }
    const un = el(`<button type="button" class="btn small ghost">Scollega</button>`);
    un.onclick = async () => {
      const yes = await confirm({ title: "Scollegare il progetto?", text: "L'organico resta com'è; spariscono solo i collegamenti alle postazioni.", ok: "Scollega", danger: true });
      if (!yes) return;
      try { await sp.unlink(p.id); Object.assign(p, { stageplot_project_id: null, stageplot_variant_id: null, stageplot_synced_at: null }); toast("Scollegato."); paint(); } catch (e) { toast(errMsg(e), { err: true }); }
    };
    act.appendChild(un);
    box.appendChild(card);
    if (lk.length) {
      const lc = el(`<section class="card"><h3>Postazioni collegate</h3><p class="small muted">Ogni postazione del disegno copre un posto dell'organico (una postazione a due ne copre due). Chi sparisce dal palco tiene il posto e la persona: ricollegalo a un'altra postazione o reimporta.</p><ul class="list" id="lk"></ul></section>`);
      const ul = lc.querySelector("#lk");
      const names = new Map((cat.instruments || []).map((i) => [i.code, i.name]));
      const slotInfo = new Map(); for (const sec of groupStaffing(await api.staffing(p.id))) for (const r of sec.roles) for (const sl of r.slots) slotInfo.set(sl.id, { role: r.name, seat: sl.seat_no, who: sl.musician_name, status: sl.status });
      for (const l of lk) {
        const li = el(`<li class="list-item"><div class="grow"><div class="title"></div><div class="sub"></div></div><div class="actions"></div></li>`);
        const si = slotInfo.get(l.slot_id);
        li.querySelector(".title").textContent = (l.item_label || l.item_type) + (l.seats === 2 ? " · " + (l.seat_index === 1 ? "sinistra" : "destra") : "");
        li.querySelector(".sub").textContent = si ? [si.role + " · posto " + si.seat, si.who ? si.who + " (" + (SLOT_STATUS[si.status] || si.status).toLowerCase() + ")" : "scoperto"].join(" · ") : [names.get(l.instrument_code) || l.instrument_code, "senza posto"].join(" · ");
        const act = li.querySelector(".actions");
        act.appendChild(el(l.status === "stale" ? `<span class="pill warn">non più sul palco</span>` : `<span class="pill ok">collegata</span>`));
        if (l.status === "stale") {
          const rl = el(`<button type="button" class="btn small ghost">Ricollega…</button>`);
          rl.onclick = () => relinkDialog(l, proj);
          act.appendChild(rl);
        }
        ul.appendChild(li);
      }
      box.appendChild(lc);
    }
  } catch (e) { box.innerHTML = ""; setState(box, "err", errMsg(e)); }
}

async function paintSpLink(box) {
  const mine = await sp.myProjects();
  box.innerHTML = "";
  const c = el(`<section class="card"><h3>Collega un progetto stageplot.it</h3>
    <p class="small muted">Il disegno del palco e l'organico si parlano: le postazioni-persona del progetto diventano posti da coprire, e dall'editor arrivi qui con File → Organico (Orchestre).</p>
    <div class="form-row"><div class="field"><label for="spSel">Progetto</label><select id="spSel"></select></div><div></div><button type="button" class="btn primary" id="spGo">Collega</button></div></section>`);
  const sel = c.querySelector("#spSel");
  if (!mine.length) { sel.appendChild(new Option("Nessun progetto nel tuo account stageplot.it", "")); c.querySelector("#spGo").disabled = true; c.appendChild(el(`<p class="small muted">Disegna il palco nell'<a href="/app/" target="_blank" rel="noopener">editor</a> e salvalo nel cloud: comparirà qui.</p>`)); }
  else { sel.appendChild(new Option("— scegli —", "")); for (const m of mine) sel.appendChild(new Option(m.title + " · " + fmtDate(m.updated_at), m.id)); }
  c.querySelector("#spGo").onclick = async () => {
    const id = sel.value; if (!id) return toast("Scegli un progetto.", { err: true });
    try { await api.update(p.id, { stageplot_project_id: id }); p.stageplot_project_id = id; toast("Collegato."); paint(); } catch (e) { toast(errMsg(e), { err: true }); }
  };
  box.appendChild(c);
}

async function paintSpImport(box, proj) {
  const old = box.querySelector("#spImp"); if (old) old.remove();
  const c = el(`<section class="card" id="spImp"><h3>Importa le postazioni</h3>
    <div class="form-row"><div class="field"><label for="spVar">Scena del progetto</label><select id="spVar"></select></div><div></div><span></span></div>
    <p class="small" id="spSum"></p><ul class="list" id="spDiff"></ul><ul class="list" id="spUn"></ul>
    <div class="row"><button type="button" class="btn primary" id="spDo">Importa</button><button type="button" class="btn ghost" id="spNo">Annulla</button></div></section>`);
  box.appendChild(c);
  c.scrollIntoView({ block: "start", behavior: "smooth" });
  const instr = await sp.instruments(), typeMap = typeMapFrom(instr);
  const roles = groupStaffing(await api.staffing(p.id)).flatMap((s) => s.roles.map((r) => ({ id: r.id, name: r.name, instrument_code: r.instrument_code, seats: r.seats, slots: r.slots.map((sl) => ({ item_id: sl.item_id })) })));
  const variants = docVariants(proj.data);
  const sel = c.querySelector("#spVar");
  for (const v of variants) sel.appendChild(new Option(v.name + (v.active ? " (attiva)" : ""), v.id));
  sel.value = (variants.find((v) => v.id === p.stageplot_variant_id) || variants.find((v) => v.active) || variants[0] || {}).id || "";
  let cur = null;
  const preview = () => {
    const ex = extractPositions(proj.data, sel.value, typeMap);
    const diff = diffProposal(proposeRoles(ex.positions, instr), roles);
    cur = { ...ex, diff };
    c.querySelector("#spSum").textContent = "Se importi: " + importSummary(diff, ex.unmapped);
    const ul = c.querySelector("#spDiff"); ul.innerHTML = "";
    diff.forEach((d, n) => {
      const li = el(`<li class="list-item"><div class="grow"><div class="title"></div><div class="sub"></div></div><div class="actions"></div></li>`);
      li.querySelector(".title").textContent = d.instrument_name + (d.part ? " · " + d.part : "") + " · " + (d.seats === 1 ? "1 posto sul palco" : d.seats + " posti sul palco");
      li.querySelector(".sub").textContent = d.labels.join(", ");
      const act = li.querySelector(".actions");
      /* il ruolo di destinazione si può cambiare: gli altri ruoli dello strumento, o uno nuovo */
      const sel = el(`<select class="small" aria-label="Ruolo di destinazione"></select>`);
      for (const o of d.options) sel.appendChild(new Option(o.name, o.id));
      sel.appendChild(new Option("Nuovo ruolo «" + d.name + "»", ""));
      sel.value = d.role_id || "";
      sel.onchange = () => { const chosen = roles.find((r) => r.id === sel.value) || null; const re = diffProposal([d], chosen ? [chosen] : []); Object.assign(cur.diff[n], re[0], { role_id: chosen ? chosen.id : null, role_name: chosen ? chosen.name : d.name, ambiguous: false }); paintPills(); };
      act.appendChild(sel);
      const pill = el(`<span class="pill"></span>`); act.appendChild(pill);
      li._pill = pill; li._n = n;
      ul.appendChild(li);
    });
    const paintPills = () => {
      for (const li of ul.children) { const d = cur.diff[li._n]; li._pill.className = "pill " + (d.ambiguous ? "danger" : d.action === "new" ? "accent" : d.action === "grow" ? "warn" : "ok"); li._pill.textContent = d.ambiguous ? "scegli il ruolo" : d.action === "new" ? "ruolo nuovo" : d.action === "grow" ? `+${d.add} ${d.add === 1 ? "posto" : "posti"} (ne hai ${d.current})` : `già coperto (${d.current})`; }
      c.querySelector("#spSum").textContent = "Se importi: " + importSummary(cur.diff, cur.unmapped);
      c.querySelector("#spDo").disabled = !cur.positions.length || cur.diff.some((d) => d.ambiguous);
    };
    paintPills();
    const un = c.querySelector("#spUn"); un.innerHTML = "";
    if (ex.unmapped.length) { const li = el(`<li class="empty"></li>`); li.textContent = "Fuori dall'organico (nessuno strumento in catalogo): " + ex.unmapped.map((u) => u.label || u.item_type).join(", ") + "."; un.appendChild(li); }
  };
  sel.onchange = preview; preview();
  c.querySelector("#spNo").onclick = () => c.remove();
  c.querySelector("#spDo").onclick = async () => {
    if (!cur || !cur.positions.length) return;
    try {
      const r = await sp.importGroups(p.id, proj.id, sel.value, importGroups(cur.diff));
      Object.assign(p, { stageplot_variant_id: sel.value, stageplot_synced_at: new Date().toISOString() });
      toast(`Importate: ${r.roles_created} ruoli nuovi, ${r.roles_grown} allargati, ${r.seats_added} posti in più, ${r.linked} posti collegati` + (r.stale ? `, ${r.stale} non più sul palco.` : "."));
      paint();
    } catch (e) { toast(errMsg(e), { err: true }); }
  };
}

async function relinkDialog(l, proj) {
  const wrap = el(`<div class="modal-ov" role="dialog" aria-modal="true" aria-labelledby="rlT"><div class="modal"><h2 id="rlT">Ricollega la postazione</h2><p class="small muted"></p><div class="field"><label for="rlSel">Postazione del disegno</label><select id="rlSel"></select></div><div class="actions"><button type="button" class="btn ghost">Annulla</button><button type="button" class="btn primary">Ricollega</button></div></div></div>`);
  wrap.querySelector("p").textContent = "«" + (l.item_label || l.item_type) + "» non è più sul palco. Il suo posto e la persona restano: scegli quale postazione lo copre adesso.";
  const sel = wrap.querySelector("#rlSel");
  let cands = [];
  if (proj) {
    const instr = await sp.instruments(), typeMap = typeMapFrom(instr);
    const ex = extractPositions(proj.data, p.stageplot_variant_id, typeMap);
    const taken = new Set((await sp.links(p.id)).filter((x) => x.status === "linked").map((x) => x.item_id));
    cands = ex.positions.filter((x) => x.instrument_code === l.instrument_code && !taken.has(x.item_id));
  }
  if (!cands.length) sel.appendChild(new Option("Nessuna postazione libera di questo strumento nel disegno", ""));
  for (const c of cands) sel.appendChild(new Option((c.label || c.item_type) + " (" + c.item_type + ")", c.item_id));
  document.body.appendChild(wrap);
  const close = () => wrap.remove();
  wrap.querySelector(".btn.ghost").onclick = close;
  wrap.querySelector(".btn.primary").onclick = async () => {
    const it = cands.find((x) => x.item_id === sel.value); if (!it) return toast("Scegli una postazione.", { err: true });
    try { await sp.relink(l.id, it.item_id, it.item_type, it.label); close(); toast("Ricollegata."); paint(); } catch (e) { toast(errMsg(e), { err: true }); }
  };
}

/* ---------------------------------------------------------------- Storia */
async function paintStoria() {
  const panel = app.querySelector("#panel");
  panel.innerHTML = `<p class="small muted">Tutto quello che è successo ai posti di questa produzione. Non si modifica e non si cancella.</p><div id="ev" class="loading">Un attimo…</div>`;
  const box = panel.querySelector("#ev");
  try {
    /* le versioni delle condizioni (compenso, luogo, date…) cambiate dopo le prime convocazioni */
    try {
      const cv = await inv.conditionsHistory(p.id);
      if (cv.length) {
        const sec = el(`<section class="card"><h3>Condizioni</h3><ul class="plain small" id="cvl"></ul></section>`);
        for (const h of cv) {
          const li = document.createElement("li");
          li.textContent = fmtDateTime(h.changed_at) + " · " + versionTitle(h) + (h.material ? " · importante" : "") + (h.reason ? " · " + h.reason : "");
          sec.querySelector("#cvl").appendChild(li);
        }
        panel.insertBefore(sec, box);
      }
    } catch { /* la storia dei posti c'è comunque */ }
    const rows = await api.slotEvents(p.id);
    if (!rows.length) { setState(box, "empty", "Nessun evento ancora."); return; }
    setState(box, ""); box.className = "table-wrap";
    box.innerHTML = `<table class="table"><thead><tr><th>Quando</th><th>Chi</th><th>Cosa</th><th>Dove</th><th>Nota</th></tr></thead><tbody></tbody></table>`;
    const tb = box.querySelector("tbody");
    for (const e of rows) {
      const tr = el(`<tr><td class="mono small"></td><td></td><td></td><td class="small muted"></td><td class="small muted"></td></tr>`);
      tr.children[0].textContent = fmtDateTime(e.at); tr.children[1].textContent = e.musician; tr.children[2].textContent = EVENT[e.event] || e.event;
      tr.children[3].textContent = e.role ? e.role + " · posto " + e.seat_no : ""; tr.children[4].textContent = e.reason;
      tb.appendChild(tr);
    }
  } catch (e) { setState(box, "err", errMsg(e)); }
}

avvia(main);
