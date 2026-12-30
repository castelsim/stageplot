-- Dopo il ritorno indietro della 0150: le sei porte pubbliche sono di nuovo quelle di prima e le tre `stato` non ci sono più.
do $t$
declare nomi text[] := array['mcp_palco_scrivi', 'mcp_utente_palco_scrivi', 'mcp_palco_annulla', 'mcp_utente_palco_annulla', 'mcp_palco_ripristina', 'mcp_utente_palco_ripristina'];
begin
  assert (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = any (nomi)) = 6, 'sei porte, nessun doppione';
  assert not exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = any (nomi) and prosrc like '%palco_condivisa_scena%'), 'è rimasto il controllo della 0150';
  assert not exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname like '%palco_stato%'), 'le stato sono via';
  assert not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'mcp_palco_scritture' and column_name = 'richiesta'), 'colonna richiesta rimasta';
  assert not ('POST /rpc/mcp_utente_palco_stato' = any (sicurezza.oauth_ammessi())), 'cancello OAuth';
  assert has_function_privilege('anon', 'public.mcp_palco_scrivi(text,uuid,text,text,jsonb,jsonb,jsonb)', 'execute'), 'i permessi delle porte restano';
end $t$;

do $p$
begin
  assert (select count(*) from pg_proc where proname like 'palco_storico_pota_%' and prosrc like '%mcp_palco_scritture%') = 0, 'la potatura è tornata quella di prima';
end $p$;
