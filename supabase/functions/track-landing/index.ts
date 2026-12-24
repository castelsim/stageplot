// supabase/functions/track-landing/index.ts
//
// Contatore della landing. Riceve al massimo tre parole dal browser — cosa è successo, da quale
// bottone, da quale sito si arrivava — e incrementa un contatore giornaliero. Non scrive righe
// per evento, non salva IP, non mette cookie, non risponde mai con dati.
//
// La porta che la migration 0026 aveva chiuso resta chiusa: il browser NON scrive nel database.
// Scrive questa funzione, con la service key, dopo aver ricondotto tutto a un elenco chiuso.

import { createClient } from "jsr:@supabase/supabase-js@2.108.2";
import { corsHeaders } from "../_shared/cors.ts";
import { eErrore, eUso, validaColpo, validaErrore, validaUso } from "../_shared/landing-metrics.ts";
import { serviceRoleKey } from "../_shared/service-role-key.ts";
import { clientIp } from "../_shared/feedback-limits.ts";
import { leggiJsonLimitato } from "../_shared/corpo-limitato.ts";

/** Un colpo della landing, una misura d'uso o un errore del browser: poche centinaia di byte; 32 KB è un tetto largo. */
const MAX_BODY_LANDING = 32 * 1024;

const TETTO_GLOBALE_ORA = 3000;
/** Il contatore globale usa la stessa tabella dei limiti per IP: la funzione accetta solo impronte di
 *  64 caratteri esadecimali, e questa non può essere l'impronta di nessun IP reale. */
const CHIAVE_GLOBALE = "0".repeat(64);

/** Un contatore non deve MAI disturbare la pagina: qualunque cosa vada storta, esce 204. */
function fine(status = 204) {
  return new Response(null, { status, headers: corsHeaders });
}

async function impronta(ip: string, salt: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip + salt));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return fine(405);

  try {
    // sic_7 (B2): il corpo si legge con un tetto (prima `req.json()` lo teneva per intero in memoria)
    const letto = await leggiJsonLimitato(req, MAX_BODY_LANDING);
    if (letto.troppoGrande) return fine(413);
    const payload = letto.valore;
    // Due famiglie, stesso cancello: i colpi della landing e le misure d'uso dell'editor (0093).
    const err = eErrore(payload);   // terza famiglia (0108): errori del browser, solo parole da elenco chiuso
    const ve = err ? validaErrore(payload) : null;
    const uso = !err && eUso(payload);
    const vu = uso ? validaUso(payload) : null;
    const v = err || uso ? null : validaColpo(payload);
    if (ve && !ve.ok) return fine(400);
    if (vu && !vu.ok) return fine(400);
    if (v && !v.ok) return fine(400);

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      serviceRoleKey(Deno.env),
    );

    // Rate limit sull'impronta dell'IP (mai l'IP). Generoso: una persona che naviga fa una visita
    // e qualche clic; 120 in un'ora è oltre qualunque uso umano e taglia lo spam grossolano.
    // L'IP si legge come in submit-feedback (clientIp): prima le intestazioni che mette il proxy, poi
    // x-forwarded-for. Prima si prendeva il primo valore di x-forwarded-for, che scrive il client:
    // con un IP inventato a ogni colpo il limite non scattava mai (verifica di sicurezza 28/09).
    const ip = clientIp(req.headers);
    const salt = Deno.env.get("LANDING_IP_SALT") || "";
    if (!salt) console.error("throttle landing: LANDING_IP_SALT assente, limite per IP spento");
    if (ip && salt) {
      const { data: n, error } = await supabase.rpc("landing_throttle_hit", {
        p_ip_hash: await impronta(ip, salt),
      });
      if (error) console.error("throttle landing:", error.message);
      else if (typeof n === "number" && n > 120) return fine(429);
    }
    // Tetto globale: anche cambiando IP, oltre questa soglia oraria i contatori non si muovono.
    // Oggi la home fa qualche decina di visite al giorno: 3000 l'ora è cento volte tanto.
    {
      const { data: tot, error } = await supabase.rpc("landing_throttle_hit", { p_ip_hash: CHIAVE_GLOBALE });
      if (error) console.error("throttle globale landing:", error.message);
      else if (typeof tot === "number" && tot > TETTO_GLOBALE_ORA) return fine(429);
    }

    if (ve && ve.ok) {
      // se la migration 0108 non è ancora applicata l'RPC non esiste: si registra l'errore e si esce 204
      const { error } = await supabase.rpc("errore_counter_hit", {
        p_tipo: ve.value.tipo,
        p_build: ve.value.build,
        p_browser: ve.value.browser,
        p_os: ve.value.os,
      });
      if (error) console.error("contatore errori:", error.message);
      return fine();
    }
    if (vu && vu.ok) {
      // se la migration 0093 non è ancora applicata l'RPC non esiste: si registra l'errore e si esce 204
      const { error } = await supabase.rpc("uso_counter_hit", {
        p_event: vu.value.event,
        p_lang: vu.value.lang,
        p_device: vu.value.device,
        p_account: vu.value.account,
      });
      if (error) console.error("contatore uso:", error.message);
      return fine();
    }
    if (!v || !v.ok) return fine(400);
    const { error } = await supabase.rpc("landing_counter_hit", {
      p_event: v.value.event,
      p_source: v.value.source,
      p_ref: v.value.ref,
    });
    if (error) console.error("contatore landing:", error.message);
    return fine();
  } catch (e) {
    console.error("track-landing:", e);
    return fine();
  }
});
