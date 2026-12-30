-- l'editor salva e tiene la riga per qualche secondo
begin;
update public.stageplot_projects set data = jsonb_set(data, '{variants,1,state,items,0,x}', '777') where id = '40000000-0000-0000-0000-000000000901';
select pg_sleep(4);
commit;
