-- RITORNO INDIETRO della cronologia del palco (migrazione E1, «palco_storico»). Da lanciare come amministratore, in ordine; ogni passo è sicuro da solo.
-- Passo 0 (il più semplice, basta questo per fermare tutto) — interruttore spento: il trigger esce subito, `cronologia_palco` risponde «non ancora attiva». Riaccendere = valore 1 (solo dopo l'ok di Simone sulla privacy).
update public.mcp_impostazioni set valore = 0 where chiave = 'palco_storico';
-- Passo 1 — si smette di scrivere i punti. Il documento dei progetti non è mai stato toccato, quindi non c'è niente da ripristinare.
drop trigger if exists palco_storico on public.stageplot_projects;
-- Passo 2 — lo strumento `cronologia_palco` smette di funzionare con il token OAuth: si toglie la voce dal cancello (le altre voci restano come sono adesso).
do $$
declare v text[];
begin
  v := array_remove(sicurezza.oauth_ammessi(), 'POST /rpc/mcp_utente_palco_cronologia');
  execute format('create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable set search_path = '''' as $q$ select %L::text[] $q$', v);
end $$;
-- Passo 3 (facoltativo, solo quando la regia lo decide) — via le letture e i dati:
--   revoke execute on function public.mcp_palco_cronologia(text, uuid, integer), public.mcp_utente_palco_cronologia(uuid, integer), public.palco_cronologia(uuid, integer) from anon, authenticated;
--   drop table public.stageplot_palco_storico, public.palco_storico_errori;
-- `mcp_leggi_per` (campi in più, innocui) e `stageplot_purge_expired()` (richiama la potatura con errore catturato) restano com'erano: non serve toccarli.
