// supabase/functions/_shared/feedback-limits.ts
//
// I LIMITI DELLA CASELLA SEGNALAZIONI (16/09, verifica di sicurezza). submit-feedback è pubblica: chiunque
// su internet può chiamarla, con una schermata da 2 MB e una mail che parte ogni volta. Il limite per IP
// da solo non bastava: l'IP era il PRIMO valore di `x-forwarded-for`, che scrive il client, quindi con un
// IP inventato a ogni richiesta il contatore ripartiva da zero; e senza il salt il limite saltava in
// silenzio. Qui i tre tetti che reggono anche se l'IP è falso.

/** Il corpo più grande che si legge: schermata (2,8 MB di base64) + progetto (1 MB) + margine. */
export const MAX_BODY_BYTES = 4_500_000;

/**
 * Segnalazioni in un'ora da TUTTI gli anonimi (righe senza utente). Oggi ne arrivano poche al giorno: oltre questo è abuso.
 * Dal sic_7 (M7, 25/12/2026) gli anonimi hanno il loro tetto e chi ha un account il suo (sotto): prima un tetto solo
 * valeva per tutti, e 6 IP o 6 account bastavano a far ricevere 429 a ogni utente vero.
 */
export const GLOBAL_MAX_PER_HOUR = 30;

/** Segnalazioni in un'ora da TUTTI gli utenti con account (amministratore escluso): più alto, perché un account costa. */
export const GLOBAL_USER_MAX_PER_HOUR = 120;

/** Ogni campo di `meta` è una stringa corta: finisce nelle colonne e nel corpo della mail. */
export const META_MAX_CHARS = 500;
const META_KEYS = ["app_version", "page_url", "user_agent", "viewport", "language"] as const;

/**
 * L'IP del client e l'intestazione da cui viene. `cf-connecting-ip` e `x-real-ip` li scrive il proxy e sovrascrivono
 * quello che manda il client. Per `x-forwarded-for` si prende l'ULTIMO valore, non il primo (sic_7, B1): il proxy
 * AGGIUNGE in coda l'indirizzo da cui ha ricevuto la richiesta, mentre quello che il client scrive in `x-forwarded-for`
 * resta in testa; con il primo valore un IP inventato a ogni richiesta azzerava il contatore. È comunque l'ultima
 * risorsa: `fonte` dice quale intestazione c'era, così in produzione si verifica e si può togliere il ripiego.
 */
export function clientIpConFonte(headers: Headers): { ip: string; fonte: "cf-connecting-ip" | "x-real-ip" | "x-forwarded-for" | "nessuna" } {
  for (const h of ["cf-connecting-ip", "x-real-ip"] as const) {
    const v = (headers.get(h) || "").trim();
    if (v) return { ip: v, fonte: h };
  }
  const xff = (headers.get("x-forwarded-for") || "").split(",").map((x) => x.trim()).filter(Boolean);
  if (xff.length) return { ip: xff[xff.length - 1], fonte: "x-forwarded-for" };
  return { ip: "", fonte: "nessuna" };
}

export function clientIp(headers: Headers): string {
  return clientIpConFonte(headers).ip;
}

/**
 * Oscura i valori che sono credenziali dentro un indirizzo di pagina (sic_7, B3): `?view=<token>` (link di sola
 * lettura), `#p=` e `#d=` (progetto e disegno incorporati nell'indirizzo), `model=`. Resta il nome del parametro, così
 * si capisce da dove veniva la segnalazione. `p=` e `d=` si oscurano solo dopo il `#`: nella parte prima sono
 * parametri qualunque.
 */
export function urlSenzaCredenziali(u: string): string {
  const i = u.indexOf("#");
  const prima = i < 0 ? u : u.slice(0, i);
  const dopo = i < 0 ? "" : u.slice(i);
  const a = prima.replace(/([?&](?:view|model)=)[^&#]*/gi, "$1***");
  const b = dopo.replace(/([#&;](?:view|model|p|d)=)[^&#]*/gi, "$1***");
  return a + b;
}

/** Tiene solo i campi noti, solo se sono stringhe, tagliati a META_MAX_CHARS. */
export function metaPulito(x: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!x || typeof x !== "object") return out;
  const o = x as Record<string, unknown>;
  for (const k of META_KEYS) {
    if (typeof o[k] !== "string") continue;
    // l'indirizzo si ripulisce PRIMA del taglio: un token a cavallo del limite resterebbe in parte
    const v = k === "page_url" ? urlSenzaCredenziali(o[k] as string) : (o[k] as string);
    out[k] = v.slice(0, META_MAX_CHARS);
  }
  return out;
}

/** Il corpo dichiarato (o letto) è oltre il tetto? */
export function corpoTroppoGrande(bytes: number): boolean {
  return Number.isFinite(bytes) && bytes > MAX_BODY_BYTES;
}

/** Il tetto orario della fascia di chi invia: anonimi (senza utente) o utenti con account. */
export function tettoGlobale(userId: string | null | undefined): number {
  return userId ? GLOBAL_USER_MAX_PER_HOUR : GLOBAL_MAX_PER_HOUR;
}

/** Con `n` segnalazioni della sua fascia nell'ultima ora, la prossima va rifiutata? Senza `userId`: fascia anonimi. */
export function oraPiena(n: number | null | undefined, userId?: string | null): boolean {
  return typeof n === "number" && n >= tettoGlobale(userId);
}

// LIMITE PER CHI INVIA (17/11, decisione di Simone: «alza il limite»). Alla 6ª segnalazione dell'ora
// arrivava «troppi invii» anche a chi stava correggendo uno stage plot con l'account. Tre fasce:
// anonimo 5/ora per IP, utente con accesso 30/ora per utente, amministratore nessun limite per invio.
// Il tetto GLOBALE (GLOBAL_MAX_PER_HOUR) resta per tutti.

/** Segnalazioni/ora per chi non ha fatto l'accesso (per IP). */
export const ANON_MAX_PER_HOUR = 5;
/** Segnalazioni/ora per un utente autenticato (per id utente). */
export const USER_MAX_PER_HOUR = 30;
/** Stesso id usato da get-shared-project e save-shared-project per riconoscere l'amministratore. */
export const ADMIN_USER_ID = "4b899cba-3cc2-4b26-9ef0-c3e915929277";

export type LimiteInvio =
  | { kind: "admin" }                       // nessun limite per chi invia
  | { kind: "user"; key: string; max: number }
  | { kind: "ip"; key: string; max: number };

/**
 * Sceglie chi si conta e quanto: `userId` è l'id ricavato dal JWT VERIFICATO (mai dal payload).
 * Chiave = prefisso + id/IP, da hashare prima di usarla (la funzione SQL vuole 64 esadecimali).
 */
export function limiteInvio(userId: string | null | undefined, ip: string): LimiteInvio | null {
  if (userId) {
    if (userId === ADMIN_USER_ID) return { kind: "admin" };
    return { kind: "user", key: "u:" + userId, max: USER_MAX_PER_HOUR };
  }
  if (ip) return { kind: "ip", key: ip, max: ANON_MAX_PER_HOUR };
  return null; // anonimo senza IP: resta solo il tetto globale
}

/** Con il contatore a `count` (già incrementato), questo invio va rifiutato? */
export function oltreLimite(count: unknown, max: number): boolean {
  return typeof count === "number" && count > max;
}

/** L'amministratore non è soggetto al tetto globale, e le sue righe non lo fanno salire per gli altri. */
export function soggettoAlTettoGlobale(userId: string | null | undefined): boolean {
  return userId !== ADMIN_USER_ID;
}

/** Filtro PostgREST: tutte le righe tranne quelle dell'amministratore (le righe senza utente restano). */
export const FILTRO_SENZA_ADMIN = `user_id.is.null,user_id.neq.${ADMIN_USER_ID}`;

/**
 * Chi si conta nel tetto globale di CHI INVIA (M7): un anonimo conta le righe senza utente, un utente quelle con utente
 * (amministratore escluso). Così gli anonimi non consumano il tetto degli utenti, né il contrario. Senza SQL nuovo:
 * cambia solo il filtro del conteggio.
 */
export function fasciaTettoGlobale(userId: string | null | undefined): { solo: "anonimi" | "utenti"; filtroOr: string } {
  return userId
    ? { solo: "utenti", filtroOr: `user_id.neq.${ADMIN_USER_ID}` }   // user_id null: neq non lo include, quindi restano solo gli utenti
    : { solo: "anonimi", filtroOr: "user_id.is.null" };
}
