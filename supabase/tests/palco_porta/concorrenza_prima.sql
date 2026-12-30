-- due sessioni (M5): si prepara una versione nata dall'assistente
do $t$
declare p uuid := '40000000-0000-0000-0000-000000000901'; A uuid := '00000000-0000-0000-0000-00000000000a'; l jsonb; r jsonb;
begin
  insert into public.stageplot_projects (id, user_id, title, data) values (p, A, 'Due sessioni', '{"_doc":1,"active":"V1","variants":[{"id":"V1","name":"S","state":{"items":[{"id":"i1","type":"chair","x":1,"y":1}]}}]}');
  l := public.mcp_palco_leggi_per(A, p, 'V1', true);
  r := public.mcp_palco_scrivi_per(A, p, 'V1', l #>> '{scena,versione_scena}', jsonb_set(l #> '{scena,stato}', '{items,0,x}', '2'), '{"tipo":"versione","id_nuovo":"Vn1"}', null, 'chiave', null, true);
  assert r ->> 'ok' = 'true', 'preparazione: ' || r::text;
end $t$;
