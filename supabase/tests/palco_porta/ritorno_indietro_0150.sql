-- Ritorno indietro della 0150. PRIMA: `create or replace` delle `scrivi` e `ripristina` pubbliche della 0146, delle `annulla` pubbliche della 0149,
-- di `palco_storico_pota_progetto` (0127) e `palco_storico_pota_account` (0146)
-- (le estrae `banco.sh` dalle migrazioni). POI questo file. Ripetibile.
do $$
declare v text[];
begin
  v := array(select x from unnest(sicurezza.oauth_ammessi()) with ordinality q(x, o) where x <> 'POST /rpc/mcp_utente_palco_stato' order by o);
  execute format('create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable set search_path = '''' as $q$ select %L::text[] $q$', v);
end $$;
drop function if exists public.mcp_utente_palco_stato(uuid);
alter table public.mcp_palco_scritture drop column if exists richiesta;   -- dopo aver rimesso le `scrivi` della 0146, che non la usano
drop function if exists public.mcp_palco_stato(text, uuid);
drop function if exists public.mcp_palco_stato_per(uuid, boolean, uuid);
