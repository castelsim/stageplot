do $t$
declare p uuid := '40000000-0000-0000-0000-000000000901'; A uuid := '00000000-0000-0000-0000-00000000000a'; r jsonb; punto bigint;
begin
  select w.punto into punto from public.mcp_palco_scritture w where w.project_id = p;
  r := public.mcp_palco_annulla_per(A, p, punto, 'chiave', null, true);
  assert r ->> 'errore' = 'versione_toccata', 'l''annulla aspetta l''editor e vede il suo lavoro: ' || r::text;
  assert (select data #>> '{variants,1,state,items,0,x}' from public.stageplot_projects where id = p) = '777', 'il lavoro dell''editor c''è';
end $t$;
