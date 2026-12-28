-- Prove della cronologia del palco (0127). Dati INVENTATI.
insert into auth.users (id) values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');
insert into public.stageplot_projects (id, user_id, title, data) values
 ('20000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','Alfa',  '{"_doc":1,"active":"V1","variants":[{"id":"V1","name":"Scena 1","state":{"titolo":"Alfa","contacts":[{"name":"SEGRETO_CONTATTO"}],"items":[{"id":"i1","type":"x"}]}}]}'),
 ('20000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-00000000000a','Beta',  '{"_doc":1,"variants":[{"id":"V1","state":{"items":[]}}]}'),
 ('20000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-00000000000a','Gamma', '{"_doc":1,"variants":[{"id":"V1","state":{"items":[]}}]}'),
 ('20000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-00000000000a','Delta', '{"_doc":1,"variants":[{"id":"V1","state":{"items":[]}}]}'),
 ('20000000-0000-0000-0000-000000000005','00000000-0000-0000-0000-00000000000a','Epsilon','{"_doc":1,"variants":[{"id":"V1","state":{"items":[]}}]}'),
 ('20000000-0000-0000-0000-000000000006','00000000-0000-0000-0000-00000000000b','Altrui','{"_doc":1,"variants":[{"id":"V1","state":{"items":[]}}]}'),
 ('20000000-0000-0000-0000-000000000007','00000000-0000-0000-0000-00000000000a','Cestinato','{"_doc":1,"variants":[{"id":"V1","state":{"items":[]}}]}');
grant usage on schema auth to authenticated;
-- nessun punto dalle sole INSERT di sopra
do $t$ begin assert (select count(*) from public.stageplot_palco_storico) = 0, 'nessun punto da una insert'; end $t$;

-- 0. l'INTERRUTTORE è spento di serie: nessuna riga scritta, il documento si salva identico, la lettura dice «cronologia_spenta»
do $t$
declare v_dopo jsonb := '{"_doc":1,"variants":[{"id":"V1","state":{"items":[{"id":"zz"}]}}]}';
begin
  assert (select valore from public.mcp_impostazioni where chiave = 'palco_storico') = 0, 'spento di serie';
  update public.stageplot_projects set data = v_dopo where id = '20000000-0000-0000-0000-000000000002';
  assert (select data from public.stageplot_projects where id = '20000000-0000-0000-0000-000000000002') = v_dopo, 'il salvataggio è identico';
  perform set_config('stageplot.fonte', 'mcp', true);
  update public.stageplot_projects set data = '{"_doc":1,"variants":[{"id":"V1","state":{"items":[{"id":"yy"}]}}]}' where id = '20000000-0000-0000-0000-000000000002';
  assert (select count(*) from public.stageplot_palco_storico) = 0, 'spento: nessuna riga, nemmeno dall''agente';
  assert (select coalesce(sum(n), 0) from public.palco_storico_errori) = 0, 'spento: nessun errore contato';
  assert public.palco_cronologia_per('00000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-000000000002', 20) ->> 'errore' = 'cronologia_spenta', 'la lettura risponde cronologia_spenta';
  assert public.mcp_leggi_per('00000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-000000000002') ->> 'ok' = 'true', 'leggi_progetto non dipende dall''interruttore';
  perform set_config('stageplot.fonte', '', true);
  update public.mcp_impostazioni set valore = 1 where chiave = 'palco_storico';   -- da qui in poi acceso: come oggi
end $t$;

create or replace function pg_temp.n(p text) returns bigint language sql as $$ select count(*) from public.stageplot_palco_storico where project_id = p::uuid $$;
create or replace function pg_temp.d(p text, x jsonb) returns void language sql as $$ update public.stageplot_projects set data = x where id = p::uuid $$;

do $t$
declare P1 text := '20000000-0000-0000-0000-000000000001'; v jsonb; r record; k text := 'spk_' || repeat('ab12', 12);
begin
  -- 1. l'editor salva 3 volte in un minuto → UN punto, con lo stato di PRIMA
  perform pg_temp.d(P1, '{"_doc":1,"variants":[{"id":"V1","state":{"items":[{"id":"i1"},{"id":"i2"}]}}]}');
  perform pg_temp.d(P1, '{"_doc":1,"variants":[{"id":"V1","state":{"items":[{"id":"i1"},{"id":"i2"},{"id":"i3"}]}}]}');
  perform pg_temp.d(P1, '{"_doc":1,"variants":[{"id":"V1","state":{"items":[{"id":"i1"},{"id":"i2"},{"id":"i3"},{"id":"i4"}]}}]}');
  assert pg_temp.n(P1) = 1, 'tre salvataggi in un minuto = un punto: ' || pg_temp.n(P1);
  select * into r from public.stageplot_palco_storico where project_id = P1::uuid;
  assert r.fonte = 'app' and r.tipo = 'salvataggio', 'fonte app, tipo salvataggio';
  assert r.data -> 'variants' -> 0 -> 'state' ->> 'titolo' = 'Alfa', 'il punto è lo stato di PRIMA';
  assert r.titolo = 'Alfa' and r.byte > 0 and length(r.impronta) = 32 and r.rev ~ '^[0-9]{14,}$', 'colonne: ' || r::text;
  assert r.riassunto = '{"scene":1,"elementi_per_scena":[1]}'::jsonb, 'riassunto editor: ' || r.riassunto::text;
  -- 2. dopo 10 minuti → un secondo punto
  alter table public.stageplot_palco_storico disable trigger palco_storico_immutabile;
  update public.stageplot_palco_storico set quando = now() - interval '11 minutes' where project_id = P1::uuid;
  alter table public.stageplot_palco_storico enable trigger palco_storico_immutabile;
  perform pg_temp.d(P1, '{"_doc":1,"variants":[{"id":"V1","state":{"items":[{"id":"i1"}]}}]}');
  assert pg_temp.n(P1) = 2, 'dopo 10 minuti un secondo punto: ' || pg_temp.n(P1);
  -- 3. dall'agente SEMPRE un punto, anche uno dopo l'altro; poi l'editor subito dopo un punto dell'agente → punto
  perform set_config('stageplot.fonte', 'mcp', true); perform set_config('stageplot.client', 'app-finta', true);
  perform set_config('stageplot.riassunto', '{"scena":"V1","operazioni":["sposta i1","aggiungi i2"],"intruso":"x"}', true);
  perform pg_temp.d(P1, '{"_doc":1,"variants":[{"id":"V1","state":{"items":[{"id":"i1","x":5}]}}]}');
  perform pg_temp.d(P1, '{"_doc":1,"variants":[{"id":"V1","state":{"items":[{"id":"i1","x":6}]}}]}');
  assert pg_temp.n(P1) = 4, 'due scritture dell''agente = due punti: ' || pg_temp.n(P1);
  select * into r from public.stageplot_palco_storico where project_id = P1::uuid order by id desc limit 1;
  assert r.fonte = 'mcp' and r.tipo = 'agente' and r.client = 'app-finta', 'agente: ' || r::text;
  assert r.riassunto = '{"scene":1,"elementi_per_scena":[1],"scena":"V1","operazioni":["sposta i1","aggiungi i2"]}'::jsonb, 'riassunto agente (solo chiavi note): ' || r.riassunto::text;
  perform set_config('stageplot.fonte', '', true); perform set_config('stageplot.client', '', true); perform set_config('stageplot.riassunto', '', true);
  perform pg_temp.d(P1, '{"_doc":1,"variants":[{"id":"V1","state":{"items":[{"id":"i1","x":7}]}}]}');
  assert pg_temp.n(P1) = 5, 'l''editor subito dopo l''agente = punto: ' || pg_temp.n(P1);
  -- ripristino
  perform set_config('stageplot.fonte', 'chiave', true); perform set_config('stageplot.tipo', 'ripristino', true);
  perform pg_temp.d(P1, '{"_doc":1,"variants":[{"id":"V1","state":{"items":[]}}]}');
  perform set_config('stageplot.fonte', '', true); perform set_config('stageplot.tipo', '', true);
  assert (select tipo from public.stageplot_palco_storico where project_id = P1::uuid order by id desc limit 1) = 'ripristino', 'tipo ripristino';
  assert (select fonte from public.stageplot_palco_storico where project_id = P1::uuid order by id desc limit 1) = 'chiave', 'fonte chiave';
  -- una fonte inventata vale «app»
  perform set_config('stageplot.fonte', 'hacker', true);
  perform pg_temp.d(P1, '{"_doc":1,"variants":[{"id":"V1","state":{"items":[{"id":"i1"}]}}]}');
  perform set_config('stageplot.fonte', '', true);
  assert (select fonte from public.stageplot_palco_storico where project_id = P1::uuid order by id desc limit 1) = 'app', 'fonte inventata: vale app (e il punto si scrive)';
  assert (select count(*) from public.stageplot_palco_storico where fonte not in ('app', 'mcp', 'chiave')) = 0, 'solo fonti ammesse';
end $t$;

do $t$
declare P2 text := '20000000-0000-0000-0000-000000000002'; n0 bigint; ok boolean := false;
begin
  -- 4. solo titolo / miniatura / blocco → nessun punto
  perform pg_temp.d(P2, '{"_doc":1,"variants":[{"id":"V1","state":{"items":[{"id":"i1"}]}}]}');
  n0 := pg_temp.n(P2);
  update public.stageplot_projects set title = 'Beta 2' where id = P2::uuid;
  update public.stageplot_projects set thumbnail = 'x' where id = P2::uuid;
  update public.stageplot_projects set is_locked = true where id = P2::uuid;
  assert pg_temp.n(P2) = n0, 'titolo, miniatura e blocco non scrivono punti';
  -- 5. progetto bloccato: l'update dei dati è rifiutato come prima, nessun punto
  begin perform pg_temp.d(P2, '{"_doc":1,"variants":[{"id":"V1","state":{"items":[]}}]}'); exception when others then ok := sqlerrm like '%locked%'; end;
  assert ok, 'bloccato: update rifiutato come prima';
  assert pg_temp.n(P2) = n0, 'bloccato: nessun punto';
  update public.stageplot_projects set is_locked = false where id = P2::uuid;
end $t$;

do $t$
declare P3 text := '20000000-0000-0000-0000-000000000003'; S1 jsonb := '{"_doc":1,"variants":[{"id":"V1","state":{"items":[{"id":"i1"}]}}]}'; S2 jsonb := '{"_doc":1,"variants":[{"id":"V1","state":{"items":[{"id":"i1"},{"id":"i2"}]}}]}';
begin
  -- 6. impronta uguale all'ultimo punto → niente (anche dall'agente)
  perform pg_temp.d(P3, S1);              -- punto di {items:[]}
  perform pg_temp.d(P3, S2);              -- nessun punto (editor < 10 min)
  perform pg_temp.d(P3, S1);              -- ancora nessuno
  assert pg_temp.n(P3) = 1, 'preparazione: un punto';
  alter table public.stageplot_palco_storico disable trigger palco_storico_immutabile;
  update public.stageplot_palco_storico set impronta = md5(S1::text), data = S1 where project_id = P3::uuid;
  alter table public.stageplot_palco_storico enable trigger palco_storico_immutabile;
  perform set_config('stageplot.fonte', 'mcp', true);
  perform pg_temp.d(P3, S2);              -- old = S1, uguale all'ultimo punto: niente
  perform set_config('stageplot.fonte', '', true);
  assert pg_temp.n(P3) = 1, 'impronta uguale = niente punto';
end $t$;

-- 7. potatura
do $t$
declare P4 text := '20000000-0000-0000-0000-000000000004'; i int; v_n int;
  -- mezzogiorno italiano di cinque giorni fa: la potatura raggruppa per giorno di Roma, e tre punti presi da now() fra le 00:00 e le 00:20
  -- cadevano in due giorni diversi (ne restava uno in più)
  v_g timestamptz := (date_trunc('day', now() at time zone 'Europe/Rome') - interval '5 days' + interval '12 hours') at time zone 'Europe/Rome';
begin
  for i in 1 .. 21 loop
    insert into public.stageplot_palco_storico (project_id, user_id, quando, fonte, tipo, data, impronta, byte)
      values (P4::uuid, '00000000-0000-0000-0000-00000000000a', now(), 'app', 'salvataggio', '{}', md5(i::text), 100);
  end loop;
  perform public.palco_storico_pota_progetto(P4::uuid);
  assert pg_temp.n(P4) = 20, '21 punti di oggi → 20: ' || pg_temp.n(P4);
  -- 20 recenti + 3 di 5 giorni fa (2 salvataggi + 1 agente) + 1 di 40 giorni fa
  delete from public.stageplot_palco_storico where project_id = P4::uuid;
  insert into public.stageplot_palco_storico (project_id, user_id, quando, fonte, tipo, data, impronta, byte) values
    (P4::uuid, '00000000-0000-0000-0000-00000000000a', now() - interval '40 days', 'app', 'salvataggio', '{}', 'a40', 100),
    (P4::uuid, '00000000-0000-0000-0000-00000000000a', v_g - interval '20 minutes', 'app', 'salvataggio', '{}', 'a5a', 100),
    (P4::uuid, '00000000-0000-0000-0000-00000000000a', v_g - interval '10 minutes', 'mcp', 'agente', '{}', 'a5b', 100),
    (P4::uuid, '00000000-0000-0000-0000-00000000000a', v_g, 'app', 'salvataggio', '{}', 'a5c', 100);
  for i in 1 .. 20 loop
    insert into public.stageplot_palco_storico (project_id, user_id, quando, fonte, tipo, data, impronta, byte)
      values (P4::uuid, '00000000-0000-0000-0000-00000000000a', now(), 'app', 'salvataggio', '{}', md5('r' || i), 100);
  end loop;
  perform public.palco_storico_pota_progetto(P4::uuid);
  assert pg_temp.n(P4) = 22, '20 + l''ultimo del giorno + l''agente; il vecchio di 40 giorni via: ' || pg_temp.n(P4);
  assert not exists (select 1 from public.stageplot_palco_storico where project_id = P4::uuid and impronta in ('a40', 'a5a')), 'via i vecchi di 40 giorni e il non-ultimo del giorno';
  -- tetto di 80 punti
  delete from public.stageplot_palco_storico where project_id = P4::uuid;
  for i in 1 .. 100 loop
    insert into public.stageplot_palco_storico (project_id, user_id, quando, fonte, tipo, data, impronta, byte)
      values (P4::uuid, '00000000-0000-0000-0000-00000000000a', now(), 'mcp', 'agente', '{}', md5('t' || i), 100);
  end loop;
  perform public.palco_storico_pota_progetto(P4::uuid);
  assert pg_temp.n(P4) = 80, 'tetto 80 punti: ' || pg_temp.n(P4);
  assert (select max(id) from public.stageplot_palco_storico where project_id = P4::uuid) = (select max(id) from public.stageplot_palco_storico), 'restano i più recenti';
  -- tetto di 30 MB (oltre i 20 protetti)
  delete from public.stageplot_palco_storico where project_id = P4::uuid;
  for i in 1 .. 25 loop
    insert into public.stageplot_palco_storico (project_id, user_id, quando, fonte, tipo, data, impronta, byte)
      values (P4::uuid, '00000000-0000-0000-0000-00000000000a', now(), 'mcp', 'agente', '{}', md5('b' || i), 2000000);
  end loop;
  perform public.palco_storico_pota_progetto(P4::uuid);
  assert pg_temp.n(P4) = 15, 'tetto 30 MB: 15 punti da 2 MB (30.000.000 B) stanno sotto 31.457.280: ' || pg_temp.n(P4);
  assert (select count(*) from public.stageplot_palco_storico where project_id = P4::uuid and id >= (select max(id) - 2 from public.stageplot_palco_storico)) = 3, 'gli ultimi 3 restano comunque';
  -- 8 punti vecchi da 100 KB + 20 da 2 MB: i 2 MB riempiono il tetto, i vecchi cadono
  delete from public.stageplot_palco_storico where project_id = P4::uuid;
  for i in 1 .. 8 loop
    insert into public.stageplot_palco_storico (project_id, user_id, quando, fonte, tipo, data, impronta, byte)
      values (P4::uuid, '00000000-0000-0000-0000-00000000000a', now(), 'mcp', 'agente', '{}', md5('c' || i), 100000);
  end loop;
  for i in 1 .. 20 loop
    insert into public.stageplot_palco_storico (project_id, user_id, quando, fonte, tipo, data, impronta, byte)
      values (P4::uuid, '00000000-0000-0000-0000-00000000000a', now(), 'mcp', 'agente', '{}', md5('d' || i), 2000000);
  end loop;
  perform public.palco_storico_pota_progetto(P4::uuid);
  assert pg_temp.n(P4) = 15 and not exists (select 1 from public.stageplot_palco_storico where project_id = P4::uuid and byte = 100000), '8 vecchi da 100 KB cadono per i 30 MB: ' || pg_temp.n(P4);
  -- tre punti giganti (40 MB l'uno): restano TUTTI e tre (gli ultimi 3 non contano nel tetto), il quarto cade
  delete from public.stageplot_palco_storico where project_id = P4::uuid;
  for i in 1 .. 4 loop
    insert into public.stageplot_palco_storico (project_id, user_id, quando, fonte, tipo, data, impronta, byte)
      values (P4::uuid, '00000000-0000-0000-0000-00000000000a', now(), 'mcp', 'agente', '{}', md5('g' || i), 40000000);
  end loop;
  perform public.palco_storico_pota_progetto(P4::uuid);
  assert pg_temp.n(P4) = 3, 'oltre il tetto restano solo gli ultimi 3: ' || pg_temp.n(P4);
  -- la pulizia dei progetti fermi
  delete from public.stageplot_palco_storico where project_id = P4::uuid;
  for i in 1 .. 25 loop
    insert into public.stageplot_palco_storico (project_id, user_id, quando, fonte, tipo, data, impronta, byte)
      values (P4::uuid, '00000000-0000-0000-0000-00000000000a', now() - interval '40 days' + i * interval '1 minute', 'mcp', 'agente', '{}', md5('p' || i), 100);
  end loop;
  v_n := public.palco_storico_pota();
  assert v_n = 22 and pg_temp.n(P4) = 3, 'pota() sui fermi: oltre 30 giorni restano solo gli ultimi 3: ' || v_n || '/' || pg_temp.n(P4);
  for i in 1 .. 25 loop
    insert into public.stageplot_palco_storico (project_id, user_id, quando, fonte, tipo, data, impronta, byte)
      values (P4::uuid, '00000000-0000-0000-0000-00000000000a', now() - interval '41 days' + i * interval '1 minute', 'mcp', 'agente', '{}', md5('q' || i), 100);
  end loop;
  v_n := (public.stageplot_purge_expired() ->> 'palco_storico_potati')::int;
  assert v_n = 25, 'la pulizia quotidiana chiama la potatura: ' || v_n;
  assert pg_temp.n(P4) = 3, 'dopo la pulizia quotidiana: 3';
end $t$;

do $t$
declare P5 text := '20000000-0000-0000-0000-000000000005'; P7 text := '20000000-0000-0000-0000-000000000007'; ok boolean := false; e0 bigint;
begin
  -- 8. un errore nel trigger NON fa fallire il salvataggio (e si conta)
  alter table public.stageplot_palco_storico add constraint forza_errore check (false) not valid;
  perform pg_temp.d(P5, '{"_doc":1,"variants":[{"id":"V1","state":{"items":[{"id":"i9"}]}}]}');
  alter table public.stageplot_palco_storico drop constraint forza_errore;
  assert (select data -> 'variants' -> 0 -> 'state' -> 'items' -> 0 ->> 'id' from public.stageplot_projects where id = P5::uuid) = 'i9', 'salvataggio passato nonostante l''errore';
  assert pg_temp.n(P5) = 0, 'nessun punto';
  assert (select n from public.palco_storico_errori where giorno = (now() at time zone 'Europe/Rome')::date) = 1, 'errore contato';
  -- 9. i punti non si modificano
  begin update public.stageplot_palco_storico set data = '{}' where project_id = '20000000-0000-0000-0000-000000000001'; exception when insufficient_privilege then ok := true; end;
  assert ok, 'update vietato';
  -- 10. cascata: «elimina per sempre» il progetto porta via i punti; le chiavi esterne sono a cascata
  perform pg_temp.d(P7, '{"_doc":1,"variants":[{"id":"V1","state":{"items":[{"id":"z"}]}}]}');
  assert pg_temp.n(P7) = 1, 'punto del progetto da eliminare';
  delete from public.stageplot_projects where id = P7::uuid;
  assert pg_temp.n(P7) = 0, 'cascata sul progetto';
  assert (select count(*) from pg_constraint where conrelid = 'public.stageplot_palco_storico'::regclass and contype = 'f' and confdeltype = 'c') = 2, 'due chiavi esterne a cascata (progetto, account)';
  -- la funzione del trigger non cambia MAI new.data (è AFTER) e non è un BEFORE
  assert (select tgtype & 2 from pg_trigger where tgname = 'palco_storico' and not tgisinternal) = 0, 'AFTER, non BEFORE';
end $t$;

-- 11. RLS: il proprietario legge i suoi punti, un altro account no, un token OAuth no, nessuno scrive dall'API
create or replace function pg_temp.come(u text, oauth boolean default false) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', u, true);
  perform set_config('request.jwt.claims', case when oauth then json_build_object('sub', u, 'client_id', 'app-finta')::text else json_build_object('sub', u)::text end, true);
end $$;
do $t$
declare a text := '00000000-0000-0000-0000-00000000000a'; b text := '00000000-0000-0000-0000-00000000000b'; n int; ok boolean;
begin
  perform pg_temp.come(a); set local role authenticated;
  select count(*) into n from public.stageplot_palco_storico; assert n > 0, 'il proprietario legge i suoi punti';
  perform pg_temp.come(b);
  select count(*) into n from public.stageplot_palco_storico; assert n = 0, 'un altro account non legge';
  perform pg_temp.come(a, true);
  select count(*) into n from public.stageplot_palco_storico; assert n = 0, 'il token OAuth non legge la tabella';
  ok := false; begin select count(*) into n from public.palco_storico_errori; exception when insufficient_privilege then ok := true; end; assert ok, 'la tabella degli errori non si legge';
  perform pg_temp.come(a);
  ok := false; begin insert into public.stageplot_palco_storico (project_id, user_id, fonte, tipo, data, impronta, byte) values ('20000000-0000-0000-0000-000000000001', a::uuid, 'app', 'salvataggio', '{}', 'x', 1); exception when insufficient_privilege then ok := true; end; assert ok, 'insert vietato all''API';
  ok := false; begin delete from public.stageplot_palco_storico; exception when insufficient_privilege then ok := true; end; assert ok, 'delete vietato all''API';
  ok := false; begin update public.stageplot_palco_storico set quando = now(); exception when insufficient_privilege then ok := true; end; assert ok, 'update vietato all''API';
  reset role;
end $t$;

-- 12. letture: le tre porte, mai il documento
do $t$
declare a text := '00000000-0000-0000-0000-00000000000a'; b text := '00000000-0000-0000-0000-00000000000b'; P1 text := '20000000-0000-0000-0000-000000000001';
  r jsonb; k text := 'spk_' || repeat('ab12', 12); s uuid := gen_random_uuid(); ok boolean := false;
begin
  insert into public.mcp_abilitati (user_id) values (a::uuid);
  insert into public.mcp_chiavi (user_id, impronta, prefisso, nome) values (a::uuid, encode(sha256(convert_to(k, 'utf8')), 'hex'), 'spk_', 'prova');
  insert into auth.sessions (id, user_id) values (s, a::uuid);
  -- app
  perform pg_temp.come(a);
  r := public.palco_cronologia(P1::uuid, 3);
  assert (r ->> 'ok')::boolean and jsonb_array_length(r -> 'punti') = 3, 'app: tre punti: ' || r::text;
  assert (r -> 'punti' -> 0 ->> 'punto')::bigint > (r -> 'punti' -> 1 ->> 'punto')::bigint, 'dal più recente';
  assert r::text not like '%SEGRETO_CONTATTO%' and r::text not like '%"data"%', 'mai il documento: ' || r::text;
  assert (r -> 'punti' -> 0) ? 'quando_roma' and (r -> 'punti' -> 0) ? 'scene' and (r -> 'punti' -> 0) ? 'elementi_per_scena' and r ? 'versione_palco' and (r ->> 'totale')::int >= 3, 'forma: ' || r::text;
  assert jsonb_array_length((public.palco_cronologia(P1::uuid, 500)) -> 'punti') <= 50, 'tetto 50';
  -- un altro account, e il Cestino
  perform pg_temp.come(b);
  assert public.palco_cronologia(P1::uuid, 5) ->> 'errore' = 'non_trovato', 'altro account: non_trovato';
  perform pg_temp.come(a);
  update public.stageplot_projects set deleted_at = now() where id = '20000000-0000-0000-0000-000000000003';
  assert public.palco_cronologia('20000000-0000-0000-0000-000000000003', 5) ->> 'errore' = 'non_trovato', 'nel Cestino: non_trovato';
  -- chiave spk_
  r := public.mcp_palco_cronologia(k, P1::uuid, 2);
  assert (r ->> 'ok')::boolean and jsonb_array_length(r -> 'punti') = 2, 'chiave: ' || r::text;
  assert public.mcp_palco_cronologia('spk_sbagliata00000000000000', P1::uuid, 2) ->> 'errore' = 'chiave_non_valida', 'chiave sbagliata';
  -- token OAuth: la RPC mcp_utente_* sì, quella dell'app no (403)
  perform set_config('request.jwt.claim.sub', a, true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'client_id', 'app-finta', 'session_id', s)::text, true);
  r := public.mcp_utente_palco_cronologia(P1::uuid, 2);
  assert (r ->> 'ok')::boolean and jsonb_array_length(r -> 'punti') = 2, 'token: ' || r::text;
  begin perform public.palco_cronologia(P1::uuid, 2); exception when sqlstate 'PT403' then ok := true; end; assert ok, 'l''app rifiuta il token OAuth (403)';
  -- anon e authenticated non vedono le funzioni interne
  ok := has_function_privilege('anon', 'public.palco_cronologia_per(uuid, uuid, integer)', 'execute'); assert not ok, 'palco_cronologia_per interna';
  assert not has_function_privilege('authenticated', 'public.palco_storico_pota()', 'execute'), 'pota interna';
  assert has_function_privilege('anon', 'public.mcp_palco_cronologia(text, uuid, integer)', 'execute'), 'chiave: anon sì';
  assert not has_function_privilege('anon', 'public.mcp_utente_palco_cronologia(uuid, integer)', 'execute'), 'token: non anon';
  assert not has_function_privilege('anon', 'public.palco_cronologia(uuid, integer)', 'execute'), 'app: non anon';
end $t$;

-- 13. versione della scena e campi nuovi di leggi_progetto (ogni passo in una transazione sua: `updated_at` cambia solo tra una transazione e l'altra)
create table public.t_scratch (k text primary key, v text);
insert into public.stageplot_projects (id, user_id, title, data) values ('20000000-0000-0000-0000-000000000008', '00000000-0000-0000-0000-00000000000a', 'Scene',
    '{"_doc":1,"active":"V1","variants":[
       {"id":"V1","name":"Uno","state":{"titolo":"T","versione":2,"status":"bozza","items":[{"id":"i1","x":1}],"scaletta":[{"titolo":"a"}],"funzioniAutore":{"x":true}}},
       {"id":"V2","name":"Due","state":{"versione":1,"status":"approvato","pdfEsportato":{"at":"2026-01-01T00:00:00Z","firma":"f"},"items":[]}},
       {"id":"V3","name":"Tre","state":{"versione":3,"items":[],"storico":[{"f":1,"v":3,"at":"2026-01-01T00:00:00Z","r":{}}]}}]}');
do $t$
declare r jsonb := public.mcp_leggi_per('00000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-000000000008');
begin
  assert (r ->> 'ok')::boolean, 'leggi: ' || r::text;
  assert r ->> 'versione_palco' ~ '^[0-9]{14,}$', 'versione_palco: ' || r::text;
  assert (r -> 'scene' -> 0 ->> 'versione_scena') ~ '^[0-9a-f]{12}$', 'versione_scena di 12 cifre';
  assert r -> 'scene' -> 0 ->> 'stato' = 'bozza' and r -> 'scene' -> 1 ->> 'stato' = 'chiusa' and r -> 'scene' -> 2 ->> 'stato' = 'bozza', 'stato';
  assert (r -> 'scene' -> 0 ->> 'versione')::int = 2 and (r -> 'scene' -> 1 ->> 'versione')::int = 1, 'versione vN';
  assert (r -> 'scene' -> 0 ->> 'esportata')::boolean = false and (r -> 'scene' -> 1 ->> 'esportata')::boolean and (r -> 'scene' -> 2 ->> 'esportata')::boolean, 'esportata: pdf o storico: ' || r::text;
  insert into public.t_scratch values ('v1', r -> 'scene' -> 0 ->> 'versione_scena'), ('v2', r -> 'scene' -> 1 ->> 'versione_scena'), ('rev', r ->> 'versione_palco');
end $t$;
-- cambia un campo del DOCUMENTO e funzioniAutore
update public.stageplot_projects set data = jsonb_set(jsonb_set(jsonb_set(data, '{variants,0,state,scaletta}', '[{"titolo":"b"}]'), '{variants,0,state,titolo}', '"Nuovo"'), '{variants,0,state,funzioniAutore}', '{"y":true}')
  where id = '20000000-0000-0000-0000-000000000008';
do $t$
declare r jsonb := public.mcp_leggi_per('00000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-000000000008');
begin
  assert r -> 'scene' -> 0 ->> 'versione_scena' = (select v from public.t_scratch where k = 'v1'), 'campi del documento non cambiano la versione della scena';
  assert r ->> 'versione_palco' <> (select v from public.t_scratch where k = 'rev'), 'ma la versione del palco sì';
end $t$;
-- cambia la scena: la versione cambia, quella delle altre no
update public.stageplot_projects set data = jsonb_set(data, '{variants,0,state,items,0,x}', '2') where id = '20000000-0000-0000-0000-000000000008';
do $t$
declare r jsonb := public.mcp_leggi_per('00000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-000000000008');
begin
  assert r -> 'scene' -> 0 ->> 'versione_scena' <> (select v from public.t_scratch where k = 'v1'), 'la scena cambia → versione diversa';
  assert r -> 'scene' -> 1 ->> 'versione_scena' = (select v from public.t_scratch where k = 'v2'), 'le altre scene no';
  assert public.palco_impronta_scena('[1]') is null and public.palco_impronta_scena(null) is null, 'non oggetto → null';
end $t$;

-- 14. E1 (revisione 25/12): la potatura gira DENTRO il trigger; il tetto per account; il massimo dei 50 punti letti
insert into auth.users (id) values ('00000000-0000-0000-0000-00000000000d');
insert into public.stageplot_projects (id, user_id, title, data) values
 ('20000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-00000000000d','Tetto 1','{"_doc":1,"variants":[{"id":"V1","state":{"items":[]}}]}'),
 ('20000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-00000000000d','Tetto 2','{"_doc":1,"variants":[{"id":"V1","state":{"items":[]}}]}');
do $t$
declare PA text := '20000000-0000-0000-0000-0000000000a1'; PB text := '20000000-0000-0000-0000-0000000000a2'; U uuid := '00000000-0000-0000-0000-00000000000d'; v_n int; r jsonb;
begin
  -- 14a. 85 punti dell'agente già lì: un salvataggio dell'agente ne aggiunge uno e il TRIGGER, nella stessa transazione, porta il totale all'80
  insert into public.stageplot_palco_storico (project_id, user_id, quando, fonte, tipo, data, impronta, byte)
    select PA::uuid, U, now() - i * interval '1 minute', 'mcp', 'agente', '{}', md5('x' || i), 100 from generate_series(1, 85) i;
  perform set_config('stageplot.fonte', 'mcp', true);
  perform pg_temp.d(PA, '{"_doc":1,"variants":[{"id":"V1","state":{"items":[{"id":"z"}]}}]}');
  assert pg_temp.n(PA) = 80, 'la potatura del trigger porta 86 punti a 80: ' || pg_temp.n(PA);
  -- 14b. massimo di 50 punti in lettura, anche chiedendone 500; il totale dice la verità
  r := public.palco_cronologia_per(U, PA::uuid, 500);
  assert jsonb_array_length(r -> 'punti') = 50 and (r ->> 'totale')::int = 80, 'al massimo 50 punti letti: ' || jsonb_array_length(r -> 'punti') || '/' || (r ->> 'totale');
  -- 14c. tetto di 30 MB per account: 10 punti da 15 MB in un progetto (150 MB) → via i più vecchi finché si sta sotto; l'ultimo (anche gli ultimi 3 non protetti dal tetto di account) conta
  delete from public.stageplot_palco_storico where user_id = U;
  insert into public.stageplot_palco_storico (project_id, user_id, quando, fonte, tipo, data, impronta, byte)
    select PB::uuid, U, now() - (11 - i) * interval '1 minute', 'mcp', 'agente', '{}', md5('acc' || i), 15000000 from generate_series(1, 10) i;
  v_n := public.palco_storico_pota_account(U);
  assert v_n = 8 and pg_temp.n(PB) = 2, 'tetto per account: via 8 su 10: ' || v_n || '/' || pg_temp.n(PB);
  assert (select sum(byte) from public.stageplot_palco_storico where user_id = U) = 30000000, 'a 30 MB';
  assert public.palco_storico_pota_account(U) = 0, 'sotto il tetto: niente';
  -- due progetti, 3 punti da 40 MB ciascuno: al limite resta UN punto per progetto (l'ultimo), mai zero
  delete from public.stageplot_palco_storico where user_id = U;
  insert into public.stageplot_palco_storico (project_id, user_id, quando, fonte, tipo, data, impronta, byte)
    select p::uuid, U, now() - i * interval '1 minute', 'mcp', 'agente', '{}', md5(p || i), 40000000 from generate_series(1, 3) i, (values (PA), (PB)) v(p);
  assert public.palco_storico_pota_account(U) = 4 and pg_temp.n(PA) = 1 and pg_temp.n(PB) = 1, 'al limite un punto per progetto';
  -- 14d. la pulizia dei progetti fermi guarda anche gli account sopra il tetto: 5 progetti da 25 MB (5 punti da 5 MB) = 125 MB → si scende a 30 MB
  delete from public.stageplot_palco_storico where user_id = U;
  for i in 1 .. 5 loop
    insert into public.stageplot_projects (id, user_id, title, data) values (('20000000-0000-0000-0000-0000000000b' || i)::uuid, U, 'Cumulo ' || i, '{"_doc":1,"variants":[]}');
    insert into public.stageplot_palco_storico (project_id, user_id, quando, fonte, tipo, data, impronta, byte)
      select ('20000000-0000-0000-0000-0000000000b' || i)::uuid, U, now() - (11 - j) * interval '1 minute', 'mcp', 'agente', '{}', md5('cum' || i || j), 5000000 from generate_series(1, 5) j;
  end loop;
  v_n := public.palco_storico_pota();
  assert v_n = 19 and (select sum(byte) from public.stageplot_palco_storico where user_id = U) = 30000000, 'pota() porta l''account a 30 MB: ' || v_n;
  assert (select min(c) from (select count(*) c from public.stageplot_palco_storico where user_id = U group by project_id) q) >= 1 and (select count(distinct project_id) from public.stageplot_palco_storico where user_id = U) >= 1, 'mai un progetto senza l''ultimo punto, se ne ha';
end $t$;
