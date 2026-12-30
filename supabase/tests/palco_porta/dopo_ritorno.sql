-- Dopo il ritorno indietro tutto è come con 0146 + 0127.
do $t$
declare A uuid := '00000000-0000-0000-0000-0000000000d1'; P1 uuid := '30000000-0000-0000-0000-0000000000d1'; r jsonb; l jsonb;
begin
  assert (select valore from public.mcp_impostazioni where chiave = 'palco_scrittura') = 0, 'interruttore a 0';
  assert to_regclass('public.mcp_palco_scritture') is null and to_regclass('public.mcp_palco_esportazioni') is null, 'tabelle tolte';
  assert not exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname in ('mcp_palco_annulla', 'mcp_palco_esportata_per', 'palco_scrittura_attiva_per', 'palco_nome_app')), 'funzioni tolte';
  assert not exists (select 1 from unnest(sicurezza.oauth_ammessi()) x where x ~ '(annulla|esportata)'), 'cancello come prima';
  assert sicurezza.oauth_ammessi() @> array['POST /rpc/mcp_utente_palco_leggi', 'POST /rpc/mcp_utente_palco_scrivi', 'POST /rpc/mcp_utente_palco_ripristina']::text[], 'le voci di prima restano';
  assert pg_get_functiondef('public.palco_cronologia_per(uuid, uuid, integer)'::regprocedure) not like '%applicazione%', 'cronologia di prima';
  insert into auth.users (id) values (A);
  insert into public.mcp_abilitati (user_id) values (A);
  insert into public.stageplot_projects (id, user_id, title, data) values (P1, A, 'Ritorno', '{"_doc":1,"active":"V1","variants":[{"id":"V1","name":"S","state":{"items":[{"id":"i1","x":1}]}}]}');
  update public.mcp_impostazioni set valore = 2 where chiave = 'palco_scrittura';
  assert public.mcp_palco_leggi_per(A, P1, null, true) ->> 'errore' = 'scrittura_palco_spenta', 'con la 0146 il valore 2 è chiuso';
  update public.mcp_impostazioni set valore = 1 where chiave in ('palco_scrittura', 'palco_storico');
  l := public.mcp_palco_leggi_per(A, P1, null, true);
  r := public.mcp_palco_scrivi_per(A, P1, null, l #>> '{scena,versione_scena}', l #> '{scena,stato}', '{"tipo":"versione","id_nuovo":"Vdopo"}', null, 'chiave', null, true);
  assert r ->> 'ok' = 'true' and (select data ->> 'active' from public.stageplot_projects where id = P1) = 'V1', 'scrive come prima: ' || r::text;
  update public.mcp_impostazioni set valore = 0 where chiave in ('palco_scrittura', 'palco_storico');
end $t$;
