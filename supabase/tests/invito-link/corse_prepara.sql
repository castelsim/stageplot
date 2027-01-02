\set ON_ERROR_STOP 1
insert into public.stageplot_condivisi (id, project_id, link, codice_impronta, parti, ancora, scade_il) values
  ('50000000-0000-0000-0000-000000000c09', '40000000-0000-0000-0000-000000000c07', true, repeat('9', 64), '{orari}', 'V1', now() + interval '7 days');
-- e due link diversi dello stesso concerto, per la stessa persona
insert into public.stageplot_condivisi (id, project_id, link, codice_impronta, parti, ancora, scade_il)
  select ('50000000-0000-0000-0000-000000000c1' || k)::uuid, '40000000-0000-0000-0000-000000000c09', true, md5('corsa' || k) || md5('corsa' || k), '{orari}', 'V1', now() + interval '7 days' from generate_series(1, 2) k;
create table prova.corse (chi text, r jsonb);
