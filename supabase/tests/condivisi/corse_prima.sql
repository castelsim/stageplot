insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-0000000000a1', 'titolare@esempio.test', now());
insert into public.stageplot_condivisi_prova values ('00000000-0000-0000-0000-0000000000a1');
insert into public.stageplot_projects (id, user_id, title, data) select ('20000000-0000-0000-0000-00000000000' || k)::uuid, '00000000-0000-0000-0000-0000000000a1', 'Corsa', '{"_doc":1,"active":"V1","variants":[{"id":"V1","name":"Versione 1","state":{}}]}' from generate_series(1, 4) k;
insert into public.stageplot_condivisi (id, project_id, email, parti, ancora) values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'collab@esempio.test', '{palco}', 'V1'), ('30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002', 'collab@esempio.test', '{palco}', 'V1'),
  ('30000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000004', 'collab@esempio.test', '{palco}', 'V1'), ('30000000-0000-0000-0000-000000000005', '20000000-0000-0000-0000-000000000004', 'secondo@esempio.test', '{palco}', 'V1');
insert into public.stageplot_condivisi (project_id, email, parti, ancora) select '20000000-0000-0000-0000-000000000003', 'q' || k || '@esempio.test', '{palco}', 'V1' from generate_series(1, 19) k;
create table t.corse (c text, chi text, r jsonb);
-- la richiesta di ognuna delle due sessioni
create function t.passo(c text, chi text) returns void language plpgsql as $$
declare A uuid := '00000000-0000-0000-0000-0000000000a1'; B uuid := '00000000-0000-0000-0000-0000000000b1'; r jsonb; begin
  r := case c
    when 'togli_accetta' then case chi when 'a' then t.u(A, 'select public.cnd_togli(''30000000-0000-0000-0000-000000000001'')') else t.u(B, 'select public.cnd_rispondi(''30000000-0000-0000-0000-000000000001'', true)') end
    when 'accetta_accetta' then t.u(B, 'select public.cnd_rispondi(''30000000-0000-0000-0000-000000000002'', true)')
    when 'ventunesimo' then t.u(A, format('select public.cnd_invita(''20000000-0000-0000-0000-000000000003'', %L, ''guarda'', ''{palco}'')', 'ultimo-' || chi || '@esempio.test'))
    when 'due_indirizzi' then t.u(B, format('select public.cnd_rispondi(%L, true)', case chi when 'a' then '30000000-0000-0000-0000-000000000004' else '30000000-0000-0000-0000-000000000005' end)) end;
  insert into t.corse values (c, chi, r);
end $$;
