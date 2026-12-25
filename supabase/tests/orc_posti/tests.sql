-- Prove del trigger orc_roles_sync_slots (0145, O-3 #8): i numeri dei posti occupati non cambiano mai.
\set ON_ERROR_STOP on
create or replace function pg_temp.ck(ok boolean, msg text) returns void language plpgsql as $$
begin if not ok then raise exception 'PROVA FALLITA: %', msg; end if; end $$;
create or replace function pg_temp.nums(r uuid) returns text language sql as $$
  select coalesce(string_agg(seat_no::text, ',' order by seat_no), '') from public.orc_staffing_slots where role_id = r $$;

do $$
declare r uuid; p uuid := gen_random_uuid(); id1 uuid; id2 uuid; id3 uuid; ok boolean; n int;
begin
  -- 1. nascita: tre posti 1,2,3
  insert into orc_staffing_roles (production_id, seats) values (p, 3) returning id into r;
  perform pg_temp.ck(pg_temp.nums(r) = '1,2,3', 'nascita 1,2,3: ' || pg_temp.nums(r));

  -- 2. il caso del difetto: occupati 1 e 3, aperto 2; scendere a 2 posti NON deve rinumerare il 3 in 2
  update orc_staffing_slots set status = 'confirmed' where role_id = r and seat_no in (1, 3);
  select id into id3 from orc_staffing_slots where role_id = r and seat_no = 3;
  ok := false;
  begin update orc_staffing_roles set seats = 2 where id = r;
  exception when check_violation then ok := true; end;
  perform pg_temp.ck(ok, 'scendere a 2 con il posto 3 occupato va rifiutato');
  perform pg_temp.ck(pg_temp.nums(r) = '1,2,3', 'dopo il rifiuto i posti sono intatti: ' || pg_temp.nums(r));
  perform pg_temp.ck((select seat_no from orc_staffing_slots where id = id3) = 3, 'il posto occupato resta il 3');

  -- 3. liberato il 3, la riduzione a 2 toglie solo il 3 aperto; l'1 occupato resta 1
  update orc_staffing_slots set status = 'open' where id = id3;
  select id into id1 from orc_staffing_slots where role_id = r and seat_no = 1;
  update orc_staffing_roles set seats = 2 where id = r;
  perform pg_temp.ck(pg_temp.nums(r) = '1,2', 'dopo la riduzione 1,2: ' || pg_temp.nums(r));
  perform pg_temp.ck((select status from orc_staffing_slots where id = id1) = 'confirmed' and (select seat_no from orc_staffing_slots where id = id1) = 1, 'il posto 1 resta occupato e numero 1');

  -- 3b. un posto aperto che non si tocca non cambia identità (la sua storia è agganciata all'id)
  select id into id2 from orc_staffing_slots where role_id = r and seat_no = 2;
  update orc_staffing_roles set seats = 3 where id = r;
  update orc_staffing_roles set seats = 2 where id = r;
  perform pg_temp.ck((select id from orc_staffing_slots where role_id = r and seat_no = 2) = id2, 'il posto aperto 2 mantiene lo stesso id');

  -- 4. crescita: i posti nuovi sono i numeri mancanti, l'occupato non si muove
  update orc_staffing_roles set seats = 5 where id = r;
  perform pg_temp.ck(pg_temp.nums(r) = '1,2,3,4,5', 'crescita a 5: ' || pg_temp.nums(r));
  perform pg_temp.ck((select seat_no from orc_staffing_slots where id = id1) = 1, 'il posto 1 resta 1 dopo la crescita');

  -- 5. buchi (vecchio taglio): occupato il 4, tolgo a mano il 2 e il 3, si riaprono i mancanti senza urtare l'unicità
  update orc_staffing_slots set status = 'invited' where role_id = r and seat_no = 4;
  delete from orc_staffing_slots where role_id = r and seat_no in (2, 3);
  update orc_staffing_roles set seats = seats where id = r;
  perform pg_temp.ck(pg_temp.nums(r) = '1,2,3,4,5', 'buchi riempiti: ' || pg_temp.nums(r));
  perform pg_temp.ck((select status from orc_staffing_slots where role_id = r and seat_no = 4) = 'invited', 'il 4 invitato resta il 4');

  -- 6. riduzione con occupato in coda: scendere a 4 toglie solo il 5 aperto; scendere a 3 è rifiutato (4 invitato)
  update orc_staffing_roles set seats = 4 where id = r;
  perform pg_temp.ck(pg_temp.nums(r) = '1,2,3,4', 'scesa a 4: ' || pg_temp.nums(r));
  ok := false;
  begin update orc_staffing_roles set seats = 3 where id = r;
  exception when check_violation then ok := true; end;
  perform pg_temp.ck(ok, 'scendere a 3 con il 4 invitato va rifiutato');

  -- 7. zero posti: si tolgono solo gli aperti, gli occupati bloccano
  ok := false;
  begin update orc_staffing_roles set seats = 0 where id = r;
  exception when check_violation then ok := true; end;
  perform pg_temp.ck(ok, 'zero posti con occupati va rifiutato');
  update orc_staffing_slots set status = 'open' where role_id = r;
  update orc_staffing_roles set seats = 0 where id = r;
  select count(*) into n from orc_staffing_slots where role_id = r;
  perform pg_temp.ck(n = 0, 'zero posti = nessuna riga');

  -- 8. permessi: la funzione resta chiusa ad anon/public
  perform pg_temp.ck(not has_function_privilege('anon', 'public.orc_roles_sync_slots()', 'execute'), 'anon non esegue il trigger');
end $$;
select 'ORC_POSTI_OK';
