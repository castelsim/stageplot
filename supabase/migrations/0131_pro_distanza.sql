-- 0131 — «Professionisti in zona», lotto 3 (ricerca), parte senza dati personali: la DISTANZA tra due punti.
-- RITORNO INDIETRO: `drop function if exists public.pro_distanza_km(double precision, double precision, double precision, double precision);` (nessun dato toccato; finché `pro_cerca` non la usa, niente dipende da lei).
--
-- Cosa fa: una funzione di sola matematica, `pro_distanza_km(lat1, lng1, lat2, lng2)` = distanza in linea d'aria in km (formula dell'emisenoverso,
-- raggio medio 6371 km, PROGETTO § 4.2). Non legge nessuna tabella, non vede nessuna scheda: la useranno `pro_cerca` e `pro_scheda` (parte del lotto 3
-- che aspetta le decisioni di Simone) tra le coordinate dei comuni di `geo_comuni`. Resta uguale a `professionisti/src/cerca.js` (`distanzaKm`): lo prova un test.
-- Chi la chiama: solo il lato server e le funzioni SECURITY DEFINER che la usano (service_role); né l'anonimo né un utente con account la chiamano da fuori.
-- Idempotente.

create or replace function public.pro_distanza_km(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
returns double precision language sql immutable strict parallel safe set search_path = public, pg_temp as $$
  select 2 * 6371 * asin(sqrt(least(1,
    power(sin(radians(lat2 - lat1) / 2), 2) + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2))))
$$;
revoke all on function public.pro_distanza_km(double precision, double precision, double precision, double precision) from public, anon, authenticated;
grant execute on function public.pro_distanza_km(double precision, double precision, double precision, double precision) to service_role;
