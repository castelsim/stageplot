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
  -- limite duro della cronologia: 40 MB FISSI, anche con un tetto piccolo (qui 1000 byte). 900 già scritti
  insert into public.stageplot_palco_storico (user_id, byte) values (u, 41943040 - 900);
  assert (select count(*) from public.stageplot_palco_storico where user_id = u) = 4, 'S3 ai 40 MB esatti deve restare';
  insert into public.stageplot_palco_storico (user_id, byte) values (u, 1);
  assert (select count(*) from public.stageplot_palco_storico where user_id = u) = 4, 'S4 oltre i 40 MB doveva scartare';
  assert (select bytes from public.stageplot_spazio where user_id = u) = 1000 + 41943040, 'S5 contatore';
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

-- palco_spazio_ok (il controllo dell'agente) ed eccezione: tetto vero di 30 MB
create or replace function public.stageplot_spazio_tetto() returns bigint language sql immutable set search_path = '' as $$ select (30::bigint * 1024 * 1024) $$;
do $t$
declare u uuid := '00000000-0000-0000-0000-00000000ce12';
begin
  insert into auth.users (id) values (u);
  insert into public.stageplot_projects (user_id, thumbnail) values (u, repeat('x', 10 * 1024 * 1024));
  for i in 1..11 loop insert into public.stageplot_palco_storico (user_id, byte) values (u, 2 * 1024 * 1024); end loop;   -- 22 MB di cronologia
  assert public.palco_spazio_ok(u, 5 * 1024 * 1024), 'O1 10 MB di progetti e 22 di cronologia devono passare';
  assert not public.palco_spazio_ok(u, 21 * 1024 * 1024), 'O2 oltre i 30 MB di progetti deve rifiutare';
  insert into public.stageplot_spazio (user_id, tetto) values (u, 100::bigint * 1024 * 1024) on conflict (user_id) do update set tetto = excluded.tetto;
  assert public.palco_spazio_ok(u, 80 * 1024 * 1024), 'O3 eccezione a 100 MB non rispettata';
  -- eccezione a 100 MB, ma la cronologia resta a 40 MB: 22 + 18 passa, 1 byte in più no
  insert into public.stageplot_palco_storico (user_id, byte) values (u, 18 * 1024 * 1024);
  insert into public.stageplot_palco_storico (user_id, byte) values (u, 1);
  assert (select sum(byte) from public.stageplot_palco_storico where user_id = u) = 40 * 1024 * 1024, 'O4 la cronologia segue l''eccezione invece dei 40 MB';
  -- comando per un account senza riga
  insert into auth.users (id) values ('00000000-0000-0000-0000-00000000ce13');
  insert into public.stageplot_spazio (user_id, tetto) values ('00000000-0000-0000-0000-00000000ce13', 5) on conflict (user_id) do update set tetto = excluded.tetto;
  assert (select tetto from public.stageplot_spazio where user_id = '00000000-0000-0000-0000-00000000ce13') = 5, 'O5';
end $t$;
