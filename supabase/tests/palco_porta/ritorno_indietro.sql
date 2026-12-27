-- Ritorno indietro della 0149 (passo 3 della testata). Prima: interruttore a 0 e `create or replace` delle quattro funzioni di 0146/0127.
update public.mcp_impostazioni set valore = 0 where chiave = 'palco_scrittura';
do $$
declare v text[];
begin
  v := array(select x from unnest(sicurezza.oauth_ammessi()) with ordinality q(x, o) where x not in ('POST /rpc/mcp_utente_palco_annulla', 'POST /rpc/mcp_utente_palco_esportata') order by o);
  execute format('create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable set search_path = '''' as $q$ select %L::text[] $q$', v);
end $$;
drop function if exists public.mcp_palco_annulla(text, uuid, bigint);
drop function if exists public.mcp_utente_palco_annulla(uuid, bigint);
drop function if exists public.mcp_palco_annulla_per(uuid, uuid, bigint, text, text, boolean);
drop function if exists public.mcp_palco_esportata(text, uuid, text);
drop function if exists public.mcp_utente_palco_esportata(uuid, text);
drop function if exists public.mcp_palco_esportata_per(uuid, uuid, text, text);
drop function if exists public.palco_scrittura_disponibile();
drop function if exists public.palco_esportata_scena(uuid, text, jsonb);
drop function if exists public.palco_scrittura_attiva_per(uuid);
drop function if exists public.palco_impronta_variante(jsonb);
drop function if exists public.palco_numero_scena(jsonb, integer);
drop function if exists public.palco_venue_copia(text, text, text, boolean);
drop function if exists public.palco_venue_togli(text, text);
drop function if exists public.palco_condivisa_scena(uuid, jsonb, text);
drop function if exists public.palco_nome_app(text);
drop table if exists public.mcp_palco_scritture;
drop table if exists public.mcp_palco_esportazioni;
