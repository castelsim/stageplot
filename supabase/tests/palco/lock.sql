-- E1: un salvataggio NON aspetta la pulizia. Un'altra transazione (la potatura notturna, qui simulata) tiene bloccate le righe dello storico del progetto:
-- l'update del progetto deve riuscire in meno di 2 secondi (con statement_timeout a 4) e il punto nuovo deve esserci. Dati INVENTATI.
set statement_timeout = '4s';
do $t$
declare t0 timestamptz := clock_timestamp(); n0 bigint; n1 bigint; e0 bigint;
begin
  select count(*) into n0 from public.stageplot_palco_storico where project_id = '20000000-0000-0000-0000-000000000009';
  select coalesce(sum(n), 0) into e0 from public.palco_storico_errori;
  perform set_config('stageplot.fonte', 'mcp', true);
  update public.stageplot_projects set data = '{"_doc":1,"variants":[{"id":"V1","state":{"items":[{"id":"nuovo"}]}}]}' where id = '20000000-0000-0000-0000-000000000009';
  assert clock_timestamp() - t0 < interval '2 seconds', 'il salvataggio non aspetta la pulizia: ' || (clock_timestamp() - t0);
  select count(*) into n1 from public.stageplot_palco_storico where project_id = '20000000-0000-0000-0000-000000000009';
  assert n1 = n0 + 1, 'il punto nuovo c''è anche se la potatura non ha potuto lavorare: ' || n0 || ' -> ' || n1;
end $t$;
