-- 0147: cronologia del palco ed eccezione per account. Dati INVENTATI. Gira DOPO tests.sql (qui il tetto si rimette a 1000 byte).
create or replace function public.stageplot_spazio_tetto() returns bigint language sql immutable set search_path = '' as $$ select 1000::bigint $$;
create trigger palco_spazio_ins after insert on public.stageplot_palco_storico for each row execute function public.palco_spazio_ins();
create function public.prova_del() returns trigger language plpgsql as $$ begin
  update public.stageplot_spazio set bytes = greatest(0, bytes - old.byte) where user_id = old.user_id; return null; end $$;
create trigger palco_spazio_del after delete on public.stageplot_palco_storico for each row execute function public.prova_del();
do $t$
declare u uuid := '00000000-0000-0000-0000-00000000ce11'; p uuid;
begin
  insert into auth.users (id) values (u);
  insert into public.stageplot_projects (user_id, thumbnail) values (u, repeat('x', 398)) returning id into p;   -- 400
  for i in 1..3 loop insert into public.stageplot_palco_storico (user_id, byte) values (u, 300); end loop;       -- cronologia 900
  -- il progetto cresce fino al limite esatto: passa anche se con la cronologia il totale è 1900, e la cronologia resta intera
  update public.stageplot_projects set thumbnail = repeat('x', 998) where id = p;
  assert (select count(*) from public.stageplot_palco_storico where user_id = u) = 3, 'S1 cronologia cancellata';
  begin
    update public.stageplot_projects set thumbnail = repeat('x', 999) where id = p;
    assert false, 'S2 un byte oltre doveva rifiutare';
  exception when sqlstate '54000' then null; end;
  -- limite duro: 2 volte il tetto (2000). 900 + 1100 = 2000 passa, il byte dopo si scarta
  insert into public.stageplot_palco_storico (user_id, byte) values (u, 1100);
  assert (select count(*) from public.stageplot_palco_storico where user_id = u) = 4, 'S3 al limite duro esatto deve restare';
  insert into public.stageplot_palco_storico (user_id, byte) values (u, 1);
  assert (select count(*) from public.stageplot_palco_storico where user_id = u) = 4, 'S4 oltre il limite duro doveva scartare';
  assert (select bytes from public.stageplot_spazio where user_id = u) = 1000 + 2000, 'S5 contatore';
  -- eccezione per account: solo dal servizio
  set local role authenticated;
  begin
    update public.stageplot_spazio set tetto = 5000 where user_id = u;
    assert false, 'S6 un utente non si alza il tetto';
  exception when insufficient_privilege then null; end;
  set local role service_role;
  update public.stageplot_spazio set tetto = 5000 where user_id = u;
  reset role;
  update public.stageplot_projects set thumbnail = repeat('x', 2998) where id = p;                               -- 3000 ≤ 5000
  assert (select octet_length(thumbnail) from public.stageplot_projects where id = p) = 2998, 'S7 eccezione non applicata';
end $t$;
