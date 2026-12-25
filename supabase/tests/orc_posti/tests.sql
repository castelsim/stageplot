-- Prove del trigger orc_roles_sync_slots (0144, O-3 #8): i numeri dei posti occupati non cambiano mai, nessun posto si cancella
-- (la storia è append-only, anche in cascata), i posti oltre il numero passano a «cancelled» e tornano aperti se i posti crescono.
-- Occupare e liberare si fa con orc_assign_slot e orc_release_slot VERE; la storia ha la guardia VERA (0044 + 0088).
\set ON_ERROR_STOP on
create or replace function pg_temp.ck(ok boolean, msg text) returns void language plpgsql as $$
begin if not ok then raise exception 'PROVA FALLITA: %', msg; end if; end $$;
-- posti «vivi» (non annullati) e tutti i posti
create or replace function pg_temp.nums(r uuid) returns text language sql as $$
  select coalesce(string_agg(seat_no::text, ',' order by seat_no), '') from public.orc_staffing_slots where role_id = r and status <> 'cancelled' $$;
create or replace function pg_temp.tutti(r uuid) returns text language sql as $$
  select coalesce(string_agg(seat_no::text, ',' order by seat_no), '') from public.orc_staffing_slots where role_id = r $$;
create or replace function pg_temp.slot(r uuid, n int) returns uuid language sql as $$
  select id from public.orc_staffing_slots where role_id = r and seat_no = n $$;
create or replace function pg_temp.stato(r uuid, n int) returns text language sql as $$
  select status from public.orc_staffing_slots where role_id = r and seat_no = n $$;

do $$
declare
  r uuid; p uuid := gen_random_uuid(); org uuid := '00000000-0000-0000-0000-0000000000bb';
  m1 uuid; m3 uuid; id2 uuid; ok boolean; n int;
begin
  insert into orc_productions (id) values (p);
  insert into orc_musicians (org_id) values (org) returning id into m1;
  insert into orc_musicians (org_id) values (org) returning id into m3;

  -- 1. nascita: tre posti 1,2,3
  insert into orc_staffing_roles (production_id, seats) values (p, 3) returning id into r;
  perform pg_temp.ck(pg_temp.nums(r) = '1,2,3', 'nascita 1,2,3: ' || pg_temp.nums(r));

  -- 2. il caso del difetto: occupati 1 e 3 (assegna vero), aperto 2; scendere a 2 NON deve rinumerare il 3 in 2
  perform orc_assign_slot(pg_temp.slot(r, 1), m1, 'prova');
  perform orc_assign_slot(pg_temp.slot(r, 3), m3, 'prova');
  ok := false;
  begin update orc_staffing_roles set seats = 2 where id = r;
  exception when check_violation then ok := true; end;
  perform pg_temp.ck(ok, 'scendere a 2 con il posto 3 occupato va rifiutato');
  perform pg_temp.ck(pg_temp.tutti(r) = '1,2,3' and pg_temp.nums(r) = '1,2,3', 'dopo il rifiuto i posti sono intatti: ' || pg_temp.tutti(r));
  perform pg_temp.ck(pg_temp.stato(r, 3) = 'confirmed', 'il posto occupato resta il 3, confermato');

  -- 3. «prima liberalo → riduci» con la storia di mezzo: il 3 ha eventi, la cascata della delete sarebbe bloccata (55000)
  perform orc_release_slot(pg_temp.slot(r, 3), 'revoked', 'prova');
  update orc_staffing_roles set seats = 2 where id = r;
  perform pg_temp.ck(pg_temp.nums(r) = '1,2' and pg_temp.tutti(r) = '1,2,3', 'riduzione a 2: vivi 1,2 e il 3 annullato, non cancellato: ' || pg_temp.tutti(r));
  perform pg_temp.ck(pg_temp.stato(r, 3) = 'cancelled', 'il posto 3 liberato è annullato');
  select count(*) into n from orc_slot_events where slot_id = pg_temp.slot(r, 3);
  perform pg_temp.ck(n = 2, 'la storia del posto 3 è intatta (assegnato + revocato): ' || n);
  perform pg_temp.ck(pg_temp.stato(r, 1) = 'confirmed', 'il posto 1 resta confermato e numero 1');

  -- 3b. un posto aperto che non si tocca mantiene l'identità; uno annullato torna lo stesso posto (stesso id, stessa storia)
  id2 := pg_temp.slot(r, 2);
  update orc_staffing_roles set seats = 3 where id = r;
  perform pg_temp.ck(pg_temp.nums(r) = '1,2,3' and pg_temp.stato(r, 3) = 'open', 'crescita a 3 riapre il 3 annullato');
  update orc_staffing_roles set seats = 2 where id = r;
  perform pg_temp.ck(pg_temp.slot(r, 2) = id2, 'il posto aperto 2 mantiene lo stesso id');
  select count(*) into n from orc_slot_events where slot_id = pg_temp.slot(r, 3);
  perform pg_temp.ck(n = 2, 'la storia del 3 non si è persa nel va e vieni');

  -- 4. crescita oltre: i numeri nuovi si creano, l'occupato non si muove
  update orc_staffing_roles set seats = 5 where id = r;
  perform pg_temp.ck(pg_temp.nums(r) = '1,2,3,4,5', 'crescita a 5: ' || pg_temp.nums(r));
  perform pg_temp.ck(pg_temp.stato(r, 1) = 'confirmed', 'il posto 1 resta 1 dopo la crescita');

  -- 5. buchi (vecchio taglio): occupato il 4 (assegna vero), tolgo a mano il 2 (senza storia), si riaprono i mancanti
  perform orc_assign_slot(pg_temp.slot(r, 4), m3, 'prova');
  delete from orc_staffing_slots where role_id = r and seat_no = 2;
  update orc_staffing_roles set seats = seats where id = r;
  perform pg_temp.ck(pg_temp.nums(r) = '1,2,3,4,5', 'buchi riempiti: ' || pg_temp.nums(r));
  perform pg_temp.ck(pg_temp.stato(r, 4) = 'confirmed', 'il 4 occupato resta il 4');

  -- 6. scendere a 4 annulla il 5 aperto; scendere a 3 è rifiutato (4 occupato)
  update orc_staffing_roles set seats = 4 where id = r;
  perform pg_temp.ck(pg_temp.nums(r) = '1,2,3,4' and pg_temp.stato(r, 5) = 'cancelled', 'scesa a 4: ' || pg_temp.nums(r));
  ok := false;
  begin update orc_staffing_roles set seats = 3 where id = r;
  exception when check_violation then ok := true; end;
  perform pg_temp.ck(ok, 'scendere a 3 con il 4 occupato va rifiutato');

  -- 7. zero posti: gli occupati bloccano; liberati, tutto è annullato (nessuna riga cancellata)
  ok := false;
  begin update orc_staffing_roles set seats = 0 where id = r;
  exception when check_violation then ok := true; end;
  perform pg_temp.ck(ok, 'zero posti con occupati va rifiutato');
  perform orc_release_slot(pg_temp.slot(r, 1), 'revoked', 'prova');
  perform orc_release_slot(pg_temp.slot(r, 4), 'withdrew', 'prova');
  update orc_staffing_roles set seats = 0 where id = r;
  perform pg_temp.ck(pg_temp.nums(r) = '' and pg_temp.tutti(r) = '1,2,3,4,5', 'zero posti = tutti annullati, nessuna riga persa: ' || pg_temp.tutti(r));

  -- 8. permessi: la funzione resta chiusa ad anon/public
  perform pg_temp.ck(not has_function_privilege('anon', 'public.orc_roles_sync_slots()', 'execute'), 'anon non esegue il trigger');
end $$;
select 'ORC_POSTI_OK';
