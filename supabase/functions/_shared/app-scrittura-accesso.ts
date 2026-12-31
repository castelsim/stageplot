// supabase/functions/_shared/app-scrittura-accesso.ts
//
// Gli interruttori della scrittura dall'app, gli stessi per `app-scrivi` e per il campo `scrivi` di `app-leggi`:
//   · `mcp_impostazioni.app_scrittura` = 1 (si legge con la chiave di servizio; riga assente o errore = spento);
//   · orari a righe attivi per l'account (`spazi_orari`), chiesti col suo token alla sonda che il connettore usa già: la regola sta solo nella SQL.
import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2.108.2";

export async function scritturaAccesa(servizio: SupabaseClient): Promise<boolean> {
  const { data, error } = await servizio.from("mcp_impostazioni").select("valore").eq("chiave", "app_scrittura").maybeSingle();
  return !error && data?.valore === 1;
}

/** un client che parla col token dell'utente: le funzioni del sito vedono lui, non la chiave di servizio */
export const comeUtente = (jwt: string): SupabaseClient =>
  createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: "Bearer " + jwt } } });

export async function puoScrivere(servizio: SupabaseClient, jwt: string): Promise<boolean> {
  if (!await scritturaAccesa(servizio)) return false;
  const { data, error } = await comeUtente(jwt).rpc("spazio_leggi", { p_id: "00000000-0000-0000-0000-000000000000", p_spazio: "scaletta" });
  return !error && data?.orari === true;
}
