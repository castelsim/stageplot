// supabase/functions/_shared/condivisi-link.ts
//
// L'invito con un link personale (`condiviso-link`, 02/01/2027): il giro di una richiesta, senza rete né database propri, così si prova.
// Azioni: `crea` e `copia` (il titolare), `guarda` (chi apre il link, anche prima di entrare), `accetta` (chi entra). Annullare e togliere restano `cnd_togli`.
//
// IL CODICE. 128 bit: HMAC-SHA256 dell'id dell'invito con una chiave del servizio, i primi 16 byte. Il database riceve e conserva SOLO la sua impronta SHA-256:
// un dump o un backup non contengono niente di usabile. «Copia di nuovo» lo ricalcola dall'id e controlla che l'impronta torni: nessun segreto nuovo da
// configurare, nessun codice conservato. Se un giorno la chiave cambia, si perde solo la ricopia («crea un invito nuovo»), non l'accettazione.
// Il codice sta nel link dopo «#»: non arriva ai server con la richiesta della pagina e le anteprime dei messaggi non lo vedono. Qui non si scrive mai nei registri.
//
// 200  risposta letta adesso, `ok` dice com'è andata · 400 richiesta scritta male · 401 senza accesso (o token di un'app esterna)
// 429  troppi tentativi · 503 database o contatore che non risponde (si NEGA: dietro ci sono dati di altri)
import { leggiCorpoLimitato } from "./corpo-limitato.ts";
import { rifiutaTokenOAuth } from "./rifiuta-token-oauth.ts";
import { CORS_CONDIVISO } from "./condivisi-porta.ts";

export type LinkDeps = {
  /** l'utente del token, verificato da Supabase Auth; null = nessun utente (anche la chiave pubblica); un'eccezione = servizio che non risponde */
  utente: (jwt: string) => Promise<string | null>;
  /** chiamata al database con la chiave di servizio */
  rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
  /** chiave del servizio da cui si ricava il codice (quella di `serviceRoleKey()`) */
  chiave: string;
  /** indirizzo del chiamante e sale per l'impronta: senza, il limite per indirizzo è spento (resta quello per account) */
  ip: string;
  salt: string;
  nuovoId?: () => string;
  log?: (m: string) => void;
};

/** Richieste in un'ora: del titolare (crea e copia), tentativi di accettare, aperture di un link; e per indirizzo (aperture più tentativi). */
export const TITOLARE_ORA = 60;
export const ACCETTA_ORA = 20;
export const GUARDA_ORA = 60;
export const IP_ORA = 120;

const SITO = "https://stageplot.it/invito/#";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODICE = /^[A-Za-z0-9_-]{22}$/;
const PARTI = ["palco", "orari", "scaletta", "nomi", "note", "pasti", "logistica"];
const PRINCIPALI = ["palco", "orari", "scaletta", "pasti", "logistica"];

const testo = new TextEncoder();

export async function codiceInvito(chiave: string, id: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", testo.encode(chiave), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const firma = new Uint8Array(await crypto.subtle.sign("HMAC", k, testo.encode("stageplot:invito-link:v1:" + id.toLowerCase())));
  return btoa(String.fromCharCode(...firma.subarray(0, 16))).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

async function impronta(s: string): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", testo.encode(s)))].map((x) => x.toString(16).padStart(2, "0")).join("");
}
export const improntaCodice = (codice: string): Promise<string> => impronta(codice);

/* ── il messaggio da inoltrare: il testo approvato, senza il titolo del concerto. In inglese il link dice anche in che lingua aprire la pagina ── */
const NOMI_IT: Record<string, [string, "m" | "f" | "p"]> = { palco: ["stage plot", "m"], orari: ["orari", "p"], scaletta: ["scaletta", "f"], pasti: ["pasti", "p"], logistica: ["logistica", "f"] };
const NOMI_EN: Record<string, string> = { palco: "stage plot", orari: "schedule", scaletta: "set list", pasti: "meals", logistica: "logistics" };
const elenco = (v: string[], e: string) => v.length < 2 ? v.join("") : v.slice(0, -1).join(", ") + " " + e + " " + v[v.length - 1];

export function messaggiInvito(parti: string[], link: string): { it: string; en: string } {
  const scelte = PRINCIPALI.filter((p) => parti.includes(p));
  const generi = scelte.map((p) => NOMI_IT[p][1]);
  const sempre = generi.length === 1 ? { m: "aggiornato", f: "aggiornata", p: "aggiornati" }[generi[0]] : generi.every((g) => g === "f") ? "aggiornate" : "aggiornati";
  const it = elenco(scelte.map((p) => NOMI_IT[p][0]), "e"), en = "the " + elenco(scelte.map((p) => NOMI_EN[p]), "and");
  return {
    it: `Ciao, ti ho dato accesso a un mio concerto su stageplot.it: vedi ${it}, sempre ${sempre}.\n\nApri questo link ed entra con il tuo account Google:\n${link}\n\nÈ gratuito. Il link è personale e vale 7 giorni.`,
    en: `Hi, I've given you access to one of my concerts on stageplot.it: you can see ${en}, always up to date.\n\nOpen this link and sign in with your Google account:\n${link.replace("/invito/#", "/invito/?lang=en#")}\n\nIt's free. The link is personal and valid for 7 days.`,
  };
}

/* ── la porta ── */
function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_CONDIVISO, "Content-Type": "application/json", "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff" },
  });
}
const no = (errore: string, status = 200) => json({ ok: false, errore }, status);
const riprova = () => no("riprova", 503);

/** Il nome che il titolare dà all'invito («Per chi è?»): lo rivede solo lui. Niente caratteri di controllo né di direzione, al massimo 60. */
function etichetta(x: unknown): string | null {
  if (typeof x !== "string") return null;
  // deno-lint-ignore no-control-regex
  const s = x.replace(/[\u0000-\u0008\u000e-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "").replace(/\s+/g, " ").trim();
  return [...s].slice(0, 60).join("").trim() || null;
}

type Risposta = Record<string, unknown> & { ok?: unknown; errore?: unknown };

export async function gestisciLink(req: Request, deps: LinkDeps): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_CONDIVISO });
  if (req.method !== "POST") return no("metodo_non_ammesso", 405);
  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\b\s*/i, "").trim();
  if (jwt) {
    const oauth = rifiutaTokenOAuth(jwt, CORS_CONDIVISO);
    if (oauth) return oauth;
  }
  const dire = deps.log ?? console.error;
  /** il database: la risposta, o null se non ha risposto come deve */
  const chiama = async (fn: string, args: Record<string, unknown>): Promise<Risposta | null> => {
    const r = await deps.rpc(fn, args);
    const d = r.data as Risposta | null;
    if (r.error || !d || typeof d !== "object" || typeof d.ok !== "boolean") { dire("condiviso-link, " + fn + ": " + (r.error?.message ?? "risposta inattesa")); return null; }
    return d;
  };
  /** conta un tentativo; nel contatore va solo un'impronta */
  const conta = async (chi: string, max: number): Promise<Response | null> => {
    const r = await deps.rpc("landing_throttle_hit", { p_ip_hash: await impronta(chi) });
    if (r.error || typeof r.data !== "number") { dire("condiviso-link, contatore: " + (r.error?.message ?? "risposta inattesa")); return riprova(); }
    return r.data > max ? no("troppi_tentativi", 429) : null;
  };
  const contaIndirizzo = async () => deps.ip && deps.salt ? await conta("cnl-ip:" + deps.ip + deps.salt, IP_ORA) : null;

  try {
    let q: Record<string, unknown> | null = null;
    try { const x = JSON.parse((await leggiCorpoLimitato(req, 2000)).testo); if (x && typeof x === "object" && !Array.isArray(x)) q = x; } catch { /* 400 qui sotto */ }
    const azione = q?.azione;
    if (!q || (azione !== "crea" && azione !== "copia" && azione !== "guarda" && azione !== "accetta")) return no("richiesta_non_valida", 400);

    let uid = jwt ? await deps.utente(jwt) : null;
    if (uid && !UUID.test(uid)) uid = null;
    if (!uid && azione !== "guarda") return no("non_autenticato", 401);

    if (azione === "crea" || azione === "copia") {
      const troppi = await conta("cnl:" + uid, TITOLARE_ORA); if (troppi) return troppi;
      const link = (id: string, codice: string, d: Risposta) => {
        const indirizzo = SITO + codice;
        return json({ ok: true, id, link: indirizzo, messaggio: messaggiInvito(d.parti as string[], indirizzo), scade: d.scade_il, parti: d.parti, nome: d.nome ?? null });
      };
      const errore = (d: Risposta) => no(d.errore === "condivisi_spenti" ? "spento" : String(d.errore));

      if (azione === "copia") {
        if (typeof q.invito !== "string" || !UUID.test(q.invito)) return no("non_trovato");
        const d = await chiama("cnd_link_copia", { p_uid: uid, p_id: q.invito });
        if (!d) return riprova();
        if (!d.ok) return errore(d);
        const codice = await codiceInvito(deps.chiave, q.invito);
        return await improntaCodice(codice) === d.impronta ? link(q.invito, codice, d) : no("da_rifare");
      }

      const parti = q.parti;
      if (typeof q.concerto !== "string" || !UUID.test(q.concerto) || !Array.isArray(parti) || !parti.length || parti.length > PARTI.length ||
        !parti.every((p) => typeof p === "string" && PARTI.includes(p)) || !parti.some((p) => PRINCIPALI.includes(p))) return no("dati_non_validi");
      /* che cosa potrà fare (0172): «modifica» da un link resta «propone» finché il titolare non conferma. Senza, la chiamata di prima */
      const livello = q.livello ?? "guarda";
      if (livello !== "guarda" && livello !== "propone" && livello !== "modifica") return no("dati_non_validi");
      const id = (deps.nuovoId ?? (() => crypto.randomUUID()))();
      const codice = await codiceInvito(deps.chiave, id);
      const d = await chiama("cnd_link_crea", { p_uid: uid, p_progetto: q.concerto, p_id: id, p_parti: parti, p_nome: etichetta(q.nome), p_impronta: await improntaCodice(codice), ...(livello === "guarda" ? {} : { p_livello: livello }) });
      if (!d) return riprova();
      return d.ok ? link(id, codice, d) : errore(d);
    }

    /* chi ha il link: prima i contatori (anche un codice scritto male è un tentativo), poi il codice */
    if (uid) { const troppi = await conta(azione === "accetta" ? "cnl-a:" + uid : "cnl-g:" + uid, azione === "accetta" ? ACCETTA_ORA : GUARDA_ORA); if (troppi) return troppi; }
    const troppi = await contaIndirizzo(); if (troppi) return troppi;
    if (typeof q.codice !== "string" || !CODICE.test(q.codice)) return no("non_valido");
    const d = await chiama(azione === "accetta" ? "cnd_link_accetta" : "cnd_link_guarda", { p_impronta: await improntaCodice(q.codice), p_uid: uid });
    if (!d) return riprova();
    if (!d.ok) return no(String(d.errore));
    if (azione === "accetta") return json({ ok: true, progetto: d.progetto });
    const stato = String(d.stato);
    return json({ ok: true, stato, ...(stato === "aperto" ? { parti: d.parti, ...(d.livello === "propone" ? { livello: "propone" } : {}) } : {}), ...(uid && (stato === "dentro" || stato === "tuo") ? { progetto: d.progetto } : {}) });
  } catch (e) {
    dire("condiviso-link: " + (e instanceof Error ? e.name : "errore"));   // mai il messaggio: può contenere il codice
    return riprova();
  }
}
