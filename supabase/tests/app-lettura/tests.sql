-- Prove della 0164. Persone inventate: A e B hanno concerti propri, C è un estraneo.
create schema a;
create function a.come(p_ruolo text, p_uid uuid, p_sql text) returns jsonb language plpgsql as $$
declare r jsonb; e text;
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_uid::text, ''), true);
  execute format('set local role %I', p_ruolo);
  begin execute p_sql into r; exception when others then e := sqlstate; end;
  reset role; return case when e is null then r else jsonb_build_object('sqlstate', e) end;
end $$;
create function a.leggi(p uuid, dal date default '2027-01-13', al date default '2027-03-15', solo uuid default null) returns jsonb language sql as $$
  select a.come('service_role', null, format('select public.app_leggi_per(%L, %L, %L, %L)', p, dal, al, solo)) $$;
create function a.ids(r jsonb, k text default 'concerti') returns text language sql as $$ select coalesce(string_agg(right(x ->> 'id', 2), ',' order by o), '') from jsonb_array_elements(r -> k) with ordinality y(x, o) $$;
-- l'impronta di TUTTE le tabelle: se una lettura scrive qualcosa, dovunque, cambia
create function a.impronta() returns text language plpgsql as $$
declare t record; n text; out text := '';
begin
  for t in select c.oid::regclass as nome from pg_class c where c.relkind = 'r' and c.relnamespace in ('public'::regnamespace, 'auth'::regnamespace) order by 1 loop
    execute format('select md5(coalesce(string_agg(x::text, ''|'' order by x::text), '''')) from %s x', t.nome) into n; out := out || t.nome || n;
  end loop; return md5(out);
end $$;

insert into public.mcp_impostazioni (chiave, valore) values ('condivisi', 1), ('spazi', 1) on conflict (chiave) do update set valore = excluded.valore;
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'titolare@esempio.test', now(), '{"full_name":"Marta Prova"}'), ('00000000-0000-0000-0000-0000000000b1', 'collab@esempio.test', now(), '{"full_name":"Tommaso Prova"}'), ('00000000-0000-0000-0000-0000000000c1', 'estraneo@esempio.test', now(), null);
create function a.doc(p_data text, p_ora text default '21:00') returns jsonb language sql as $$
  select jsonb_build_object('_doc', 1, 'active', 'V2', 'variants', jsonb_build_array(
    jsonb_build_object('id', 'V1', 'name', 'Prima', 'state', jsonb_build_object('stage', '{"w":600,"d":400}'::jsonb, 'items', '[{"id":"vecchio","type":"wedge"}]'::jsonb)),
    jsonb_build_object('id', 'V2', 'name', 'Seconda', 'state', jsonb_build_object('evDate', p_data, 'evTime', p_ora, 'luogo', 'Teatro di Montelago', 'stage', '{"w":800,"d":600}'::jsonb,
      'items', '[{"id":"i1","type":"cantante","x":1,"y":2,"persona":"Ugo Prova","cust":{"peso":"XXPESANTE"}}]'::jsonb)))) $$;
insert into public.stageplot_projects (id, user_id, title, data, deleted_at) values
  ('10000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1', 'Con scheda', a.doc('2027-01-16'), null),
  ('10000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a1', 'Senza scheda', a.doc('2027-01-20'), null),
  ('10000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-0000000000a1', 'Nel cestino', a.doc('2027-01-17'), now()),
  ('10000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-0000000000a1', 'Lontano', a.doc('2027-08-01'), null),
  ('10000000-0000-0000-0000-0000000000a5', '00000000-0000-0000-0000-0000000000a1', 'Senza data', a.doc(''), null),
  ('10000000-0000-0000-0000-0000000000a6', '00000000-0000-0000-0000-0000000000a1', 'Due date', a.doc('2027-01-18'), null),
  ('10000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b1', 'Di un altro', a.doc('2027-01-16'), null);
insert into public.stageplot_schede (project_id, user_id, revisione) values ('10000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1', 7), ('10000000-0000-0000-0000-0000000000a6', '00000000-0000-0000-0000-0000000000a1', 1);
insert into public.stageplot_scheda_sezioni (project_id, user_id, sezione, testo) values
  ('10000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1', 'convocazioni', E'| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n| 17:00 | Prova | | | |'), ('10000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1', 'pasti', 'Cena: 19:30'),
  ('10000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1', 'note', 'privata'), ('10000000-0000-0000-0000-0000000000a6', '00000000-0000-0000-0000-0000000000a1', 'info', 'Data: 19/01/2027');
insert into public.stageplot_condivisi (project_id, user_id, email, livello, parti, stato, scade_il) select '10000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'collab@esempio.test', 'guarda', '{orari}', 'attivo', now() + interval '1 day';
insert into public.stageplot_condivisi (project_id, email, livello, parti, stato, scade_il) values
  ('10000000-0000-0000-0000-0000000000a1', 'aperto@esempio.test', 'guarda', '{orari}', 'invitato', now() + interval '1 day'), ('10000000-0000-0000-0000-0000000000a1', 'scaduto@esempio.test', 'guarda', '{orari}', 'invitato', now() - interval '1 day');

do $t$ declare A uuid := '00000000-0000-0000-0000-0000000000a1'; B uuid := '00000000-0000-0000-0000-0000000000b1'; C uuid := '00000000-0000-0000-0000-0000000000c1'; P1 uuid := '10000000-0000-0000-0000-0000000000a1'; P2 uuid := '10000000-0000-0000-0000-0000000000a2';
  r jsonb; c1 jsonb; c2 jsonb; prima text := a.impronta(); ruolo text; f text; begin
  -- chi vede che cosa
  r := a.leggi(A); assert r ->> 'ok' = 'true', r::text;
  assert a.ids(r) = 'a1,a2', 'titolare, nella finestra e in ordine: ' || a.ids(r);
  assert a.ids(r, 'senza_giorno') in ('a5,a6', 'a6,a5'), 'senza giorno: ' || a.ids(r, 'senza_giorno');
  assert (select x -> 'due_date' from jsonb_array_elements(r -> 'senza_giorno') x where x ->> 'titolo' = 'Due date') = 'true', 'due date dette';
  assert a.ids(a.leggi(B)) = 'b1' and a.leggi(B)::text not like '%Con scheda%', 'un collaboratore NON riceve da qui il concerto condiviso';
  assert a.ids(a.leggi(C)) = '' and a.ids(a.leggi(C), 'senza_giorno') = '', 'estraneo: niente';
  assert a.leggi(null) ->> 'ok' = 'false', 'nessuno: niente';
  -- uno solo
  assert a.ids(a.leggi(A, solo => P1)) = 'a1' and a.ids(a.leggi(A, solo => '10000000-0000-0000-0000-0000000000a4')) = 'a4', 'uno solo, anche fuori finestra';
  assert a.ids(a.leggi(B, solo => P1)) = '' and a.ids(a.leggi(C, solo => P1)) = '', 'uno solo: mai quello di un altro';
  assert a.ids(a.leggi(A, solo => '10000000-0000-0000-0000-0000000000a3')) = '', 'uno solo: mai dal cestino';
  -- il corpo
  c1 := r -> 'concerti' -> 0; c2 := r -> 'concerti' -> 1;
  assert c1 ->> 'revisione' = '7' and c1 -> 'sezioni' ->> 'pasti' = 'Cena: 19:30' and c1 ->> 'luogo' = 'Teatro di Montelago' and c1 -> 'evento' ->> 'data' = '2027-01-16', 'corpo: ' || c1::text;
  assert c2 ->> 'revisione' = '0' and jsonb_typeof(c2 -> 'scaletta') = 'array' and jsonb_typeof(c2 -> 'organico') = 'array', 'senza scheda: ricavato, non creato: ' || c2::text;
  assert jsonb_array_length(c1 -> 'versioni') = 2 and c1 -> 'versioni' -> 1 ->> 'attiva' = 'true' and c1 -> 'versioni' -> 0 ->> 'attiva' = 'false', 'versioni';
  assert c1 -> 'elementi' -> 0 ->> 'id' = 'i1' and jsonb_array_length(c1 -> 'elementi') = 1 and r::text not like '%XXPESANTE%', 'elementi della sola versione attiva, senza i disegni';
  assert (select string_agg(x ->> 'email', ',' order by x ->> 'email') from jsonb_array_elements(c1 -> 'collaboratori') x) = 'aperto@esempio.test,collab@esempio.test', 'collaboratori: attivi e inviti non scaduti';
  assert (select count(*) from jsonb_array_elements(c1 -> 'collaboratori') x where x ->> 'nome' is not null) = 1, 'il nome solo di chi ha accettato';
  assert c2 -> 'collaboratori' = '[]', 'nessun collaboratore';
  -- leggere non scrive: identiche TUTTE le tabelle, e Postgres lo garantisce (stable)
  assert a.impronta() = prima, 'una lettura ha scritto';
  assert (select count(*) from public.stageplot_schede where project_id = P2) = 0, 'leggere ha creato la scheda';
  assert (select bool_and(provolatile = 's' and prosecdef and proconfig::text like '%search_path=%') from pg_proc where pronamespace = 'public'::regnamespace and proname like 'app\_%'), 'stable, security definer, search_path vuoto';
  -- permessi: solo la chiave di servizio, e solo la porta
  foreach ruolo in array array['anon', 'authenticated'] loop
    assert a.come(ruolo, A, format('select public.app_leggi_per(%L, ''2027-01-01'', ''2027-03-01'')', A)) ->> 'sqlstate' = '42501', ruolo || ' legge';
    assert a.come(ruolo, A, format('select public.app_concerto(%L)', P1)) ->> 'sqlstate' = '42501', ruolo || ' concerto';
  end loop;
  assert a.come('service_role', null, format('select public.app_concerto(%L)', P1)) ->> 'sqlstate' = '42501', 'app_concerto non si chiama da fuori';
  -- condivisione spenta: niente collaboratori
  update public.mcp_impostazioni set valore = 0 where chiave = 'condivisi';
  assert r ->> 'condivisi' = 'true' and a.leggi(A) ->> 'condivisi' = 'false', 'accesa o spenta, si dice';
  assert a.leggi(A) -> 'concerti' -> 0 -> 'collaboratori' = '[]', 'spenta: nessun collaboratore';
  -- spazi: accesi = lo spazio scritto dall'utente; spenti = dal testo
  insert into public.stageplot_spazi (project_id, user_id, spazio, dati) values (P1, A, 'scaletta', '{"voci":[{"id":"s1","tipo":"brano","titolo":"Dallo spazio"}]}') on conflict (project_id, spazio) do update set dati = excluded.dati;
  assert a.leggi(A)::text like '%Dallo spazio%', 'spazio acceso';
  update public.mcp_impostazioni set valore = 0 where chiave = 'spazi'; assert a.leggi(A)::text not like '%Dallo spazio%', 'spazio spento';
end $t$;

-- il tetto: 40 concerti per volta, e si dice
do $t$ declare A uuid := '00000000-0000-0000-0000-0000000000a1'; r jsonb; begin
  assert not (a.leggi(A) ->> 'in_piu')::boolean, 'non è troncato';
  insert into public.stageplot_projects (user_id, title, data) select A, 'N' || i, a.doc('2027-02-01') from generate_series(1, 39) i;
  r := a.leggi(A); assert jsonb_array_length(r -> 'concerti') = 40 and (r ->> 'in_piu')::boolean, 'tetto: ' || jsonb_array_length(r -> 'concerti');
end $t$;
