-- Prove di «Chi ha quale versione» (0151). Dati INVENTATI: nessun nome, luogo o concerto vero.
grant usage on schema auth to authenticated, anon;
insert into auth.users (id) values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');
insert into public.stageplot_projects (id, user_id, title, data) values
 ('20000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','Progetto di A', '{}'),
 ('20000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-00000000000b','Progetto di B', '{}'),
 ('20000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-00000000000a','Secondo di A', '{}');

create or replace function pg_temp.come(u text, oauth boolean default false) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', u, false);
  perform set_config('request.jwt.claims', case when oauth then json_build_object('sub', u, 'client_id', 'app-finta')::text else json_build_object('sub', u)::text end, false);
end $$;
create or replace function pg_temp.dati(wedge int default 5) returns jsonb language sql as $$
  select jsonb_build_object('v', 1, 'pal', '[1200,900]'::jsonb, 'el', jsonb_build_object('cantante', 5, 'wedge', wedge), 'ped', '{"200x100x40":2}'::jsonb,
    'n', '{"mus":5,"sed":0,"pol":0,"sg":0,"leg":3,"ld":0}'::jsonb,
    'items', '[{"i":"it1","t":"cantante","x":200,"y":760,"w":60,"d":60}]'::jsonb) $$;

-- ═══ 1. interruttore spento, di serie
do $t$
declare r jsonb;
begin
  assert (select valore from public.mcp_impostazioni where chiave = 'invii') = 0, 'di serie spento';
  perform pg_temp.come('00000000-0000-0000-0000-00000000000a');
  assert (public.invii_stato() ->> 'attivo') = 'false' and (public.invii_stato() ->> 'righe') = 'false', 'stato: spento';
  r := public.invii_leggi('20000000-0000-0000-0000-000000000001'); assert r ->> 'spento' = 'true' and jsonb_array_length(r -> 'righe') = 0, r::text;
  assert (public.invii_impronta('20000000-0000-0000-0000-000000000001', 'V1', 1, pg_temp.dati()) ->> 'errore') = 'invii_spenti';
  assert (public.invii_segna('20000000-0000-0000-0000-000000000001', gen_random_uuid(), 'Fonico Uno') ->> 'errore') = 'invii_spenti';
  assert (select count(*) from public.stageplot_impronte) = 0, 'spento non scrive';
end $t$;
update public.mcp_impostazioni set valore = 1 where chiave = 'invii';

-- ═══ 2. elenco chiuso dell'impronta
do $t$
begin
  assert public.invii_impronta_norm(pg_temp.dati()) is not null, 'impronta giusta';
  assert public.invii_impronta_norm(pg_temp.dati() || '{"titolo":"x"}') is null, 'chiave in più';
  assert public.invii_impronta_norm(jsonb_set(pg_temp.dati(), '{items,0,label}', '"Persona Uno"')) is null, 'etichetta in un elemento';
  assert public.invii_impronta_norm(jsonb_set(pg_temp.dati(), '{items,0,x}', '"200"')) is null, 'posizione non numerica';
  assert public.invii_impronta_norm(jsonb_set(pg_temp.dati(), '{el,Persona Uno}', '1')) is null, 'chiave di el con uno spazio';
  assert public.invii_impronta_norm(jsonb_set(pg_temp.dati(), '{el,cantante}', '"Persona Uno"')) is null, 'valore di el non numerico';
  assert public.invii_impronta_norm(jsonb_set(pg_temp.dati(), '{n,nome}', '1')) is null, 'conteggio sconosciuto';
  assert public.invii_impronta_norm(pg_temp.dati() - 'el') is null, 'el manca';
  assert public.invii_impronta_norm(pg_temp.dati() || '{"mic":{"SM58":2}}') is not null, 'microfoni del catalogo';
end $t$;

-- ═══ 3. A scrive e legge
do $t$
declare r jsonb; e_uno uuid; e_due uuid; e_tre uuid; riga uuid; p uuid := '20000000-0000-0000-0000-000000000001';
begin
  perform pg_temp.come('00000000-0000-0000-0000-00000000000a');
  r := public.invii_impronta(p, 'V1', 1, pg_temp.dati()); assert r ->> 'ok' = 'true', r::text; e_uno := (r ->> 'id')::uuid;
  -- la stessa esportazione senza invii = la stessa riga
  r := public.invii_impronta(p, 'V1', 1, pg_temp.dati()); assert (r ->> 'id')::uuid = e_uno, 'ripetuta senza invii: stessa impronta';
  assert (select count(*) from public.stageplot_impronte) = 1;
  r := public.invii_segna(p, e_uno, '  Fonico   Uno ', 'service', 'whatsapp', null); assert r ->> 'ok' = 'true', r::text; riga := (r ->> 'id')::uuid;
  assert (select a = 'Fonico Uno' and ruolo = 'service' and canale = 'whatsapp' and versione = 1 from public.stageplot_invii where id = riga);
  -- tre persone, lo stesso PDF = una sola impronta
  r := public.invii_segna(p, e_uno, 'Teatro Due', 'teatro'); assert r ->> 'ok' = 'true';
  assert (select count(*) from public.stageplot_impronte) = 1 and (select count(*) from public.stageplot_invii where impronta_id = e_uno) = 2;
  -- dopo un invio, un'esportazione uguale è un'altra impronta (altro PDF, altra data)
  r := public.invii_impronta(p, 'V1', 1, pg_temp.dati()); e_due := (r ->> 'id')::uuid; assert e_due <> e_uno, 'impronta nuova dopo un invio';
  -- contatti: rifiutati, e il nome non torna nell'errore
  r := public.invii_segna(p, e_uno, 'Fonico 345 123 4567'); assert r ->> 'errore' = 'contatti', r::text; assert r::text not like '%Fonico%', 'il nome non sta nell''errore';
  r := public.invii_segna(p, e_uno, 'Nome', 'service', null, 'scrivi a prova@example.invalid'); assert r ->> 'errore' = 'contatti';
  r := public.invii_segna(p, e_uno, ''); assert r ->> 'errore' = 'dati_non_validi';
  r := public.invii_segna(p, e_uno, repeat('x', 61)); assert r ->> 'errore' = 'dati_non_validi';
  r := public.invii_segna(p, e_uno, 'Nome', 'pubblico'); assert r ->> 'errore' = 'dati_non_validi';
  -- un'impronta di un altro progetto non si usa
  r := public.invii_impronta('20000000-0000-0000-0000-000000000003', 'V1', 1, pg_temp.dati()); e_tre := (r ->> 'id')::uuid;
  r := public.invii_segna(p, e_tre, 'Nome'); assert r ->> 'errore' = 'impronta_assente', r::text;
  -- cambi
  r := public.invii_cambia(riga, '{"ricevuto":true,"esito":"non_serve","esito_dati":{"el:wedge":{"v":"9","e":"non","il":"2026-12-28T09:00:00.000Z"}}}'); assert r ->> 'ok' = 'true', r::text;
  assert (select ricevuto_il is not null and esito = 'non_serve' and esito_il is not null from public.stageplot_invii where id = riga);
  r := public.invii_cambia(riga, '{"a":"Altro"}'); assert r ->> 'errore' = 'dati_non_validi', 'il nome non si cambia';
  r := public.invii_cambia(riga, '{"esito_dati":{"x":{"v":"Persona Uno","e":"non"}}}'); assert r ->> 'errore' = 'dati_non_validi', 'testo libero nell''esito';
  r := public.invii_leggi(p); assert r ->> 'ok' = 'true' and jsonb_array_length(r -> 'righe') = 2 and not r ? 'impronte', r::text;
  assert not ((r -> 'ultime' -> 0) ? 'dati'), 'l''elenco non porta le copie';
  assert (public.invii_copia(p, e_uno) -> 'dati' ->> 'v') = '1', 'la copia si legge a parte';
  assert jsonb_array_length(r -> 'ultime') = 1, 'una sola scena';
end $t$;

-- ═══ 4. B non legge né scrive le righe di A
set role authenticated;
do $t$
declare r jsonb; riga uuid; imp uuid; p uuid := '20000000-0000-0000-0000-000000000001'; n int;
begin
  perform pg_temp.come('00000000-0000-0000-0000-00000000000a');
  select id, impronta_id into riga, imp from public.stageplot_invii order by mandato_il limit 1; assert riga is not null, 'A vede le sue';
  assert (select count(*) from public.stageplot_impronte) > 0;
  -- niente scritture dirette, nemmeno del proprietario
  begin insert into public.stageplot_invii (project_id, user_id, a, scena, impronta_id, pdf_del) values (p, auth.uid(), 'x', 'V1', imp, now()); assert false, 'insert diretto'; exception when insufficient_privilege then null; end;
  begin update public.stageplot_invii set a = 'x' where id = riga; assert false, 'update diretto'; exception when insufficient_privilege then null; end;
  begin delete from public.stageplot_invii where id = riga; assert false, 'delete diretto'; exception when insufficient_privilege then null; end;
  begin delete from public.stageplot_impronte where id = imp; assert false, 'delete impronta'; exception when insufficient_privilege then null; end;

  perform pg_temp.come('00000000-0000-0000-0000-00000000000b');
  assert (select count(*) from public.stageplot_invii) = 0, 'B non vede le righe di A';
  assert (select count(*) from public.stageplot_impronte) = 0, 'B non vede le impronte di A';
  assert (public.invii_leggi(p) ->> 'errore') = 'non_trovato';
  assert (public.invii_impronta(p, 'V1', 1, pg_temp.dati()) ->> 'errore') = 'non_trovato';
  assert (public.invii_segna(p, imp, 'Intruso') ->> 'errore') = 'non_trovato';
  assert (public.invii_segna('20000000-0000-0000-0000-000000000002', imp, 'Intruso') ->> 'errore') = 'impronta_assente', 'l''impronta di A non serve sul progetto di B';
  assert (public.invii_cambia(riga, '{"ricevuto":false}') ->> 'errore') = 'non_trovato';
  assert (public.invii_togli(riga) ->> 'errore') = 'non_trovato';
  assert (public.invii_copia(p, imp) ->> 'errore') = 'non_trovato';
  assert (public.invii_copia('20000000-0000-0000-0000-000000000002', imp) ->> 'errore') = 'impronta_assente', 'B non legge la copia di A dal suo progetto';
end $t$;
-- un token OAuth non passa né dalle funzioni né dalle tabelle
do $t$
declare p uuid := '20000000-0000-0000-0000-000000000001';
begin
  perform pg_temp.come('00000000-0000-0000-0000-00000000000a', true);
  assert (select count(*) from public.stageplot_invii) = 0 and (select count(*) from public.stageplot_impronte) = 0, 'token OAuth: niente righe';
  assert (public.invii_leggi(p) ->> 'errore') = 'solo_app';
  assert (public.invii_stato() ->> 'errore') = 'solo_app';
  assert (public.invii_impronta(p, 'V1', 1, pg_temp.dati()) ->> 'errore') = 'solo_app';
  assert (public.invii_segna(p, gen_random_uuid(), 'x') ->> 'errore') = 'solo_app';
  assert (public.invii_copia(p, gen_random_uuid()) ->> 'errore') = 'solo_app';
end $t$;
reset role;
set role anon;
do $t$
begin
  begin perform public.invii_leggi('20000000-0000-0000-0000-000000000001'); assert false, 'anon leggi'; exception when insufficient_privilege then null; end;
  begin perform public.invii_togli(gen_random_uuid()); assert false, 'anon togli'; exception when insufficient_privilege then null; end;
  begin perform public.invii_copia(gen_random_uuid(), gen_random_uuid()); assert false, 'anon copia'; exception when insufficient_privilege then null; end;
  begin perform public.invii_stato(); assert false, 'anon stato'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.stageplot_invii; assert false, 'anon tabella'; exception when insufficient_privilege then null; end;
end $t$;
reset role;

-- ═══ 5. togli, pulizia, cestino, cancellazione, account
do $t$
declare r jsonb; e_uno uuid; vecchia uuid; p uuid := '20000000-0000-0000-0000-000000000001'; righe uuid[];
begin
  perform pg_temp.come('00000000-0000-0000-0000-00000000000a');
  select array_agg(id order by mandato_il) into righe from public.stageplot_invii;
  select impronta_id into e_uno from public.stageplot_invii where id = righe[1];
  r := public.invii_togli(righe[1]); assert r ->> 'ok' = 'true', r::text;
  assert exists (select 1 from public.stageplot_impronte where id = e_uno), 'un''altra riga la usa: l''impronta resta';
  r := public.invii_togli(righe[2]); assert r ->> 'ok' = 'true';
  assert not exists (select 1 from public.stageplot_impronte where id = e_uno), 'nessuna riga la usa: via anche la copia del palco';

  -- pulizia: via le non collegate oltre 30 giorni, restano quelle collegate e le recenti
  r := public.invii_impronta(p, 'V2', 2, pg_temp.dati()); vecchia := (r ->> 'id')::uuid;
  update public.stageplot_impronte set esportata_il = now() - interval '31 days' where id = vecchia;
  r := public.invii_impronta(p, 'V3', 3, pg_temp.dati()); e_uno := (r ->> 'id')::uuid;
  assert not exists (select 1 from public.stageplot_impronte where id = vecchia), 'non collegata da 31 giorni: tolta';
  r := public.invii_segna(p, e_uno, 'Terzo'); assert r ->> 'ok' = 'true';
  update public.stageplot_impronte set esportata_il = now() - interval '90 days' where id = e_uno;
  perform public.invii_pota(); assert exists (select 1 from public.stageplot_impronte where id = e_uno), 'collegata: resta anche se vecchia';

  -- account: chi ha invii o copie non è «solo biglietteria»
  insert into auth.users (id) values ('00000000-0000-0000-0000-00000000000c');
  insert into public.bgl_pubblico (user_id) values ('00000000-0000-0000-0000-00000000000c');
  assert public.bgl_account_solo_biglietteria('00000000-0000-0000-0000-00000000000c'), 'C senza invii';
  insert into public.stageplot_impronte (project_id, user_id, scena, dati, impronta) values ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000c', 'V1', pg_temp.dati(), repeat('a', 64));
  assert not public.bgl_account_solo_biglietteria('00000000-0000-0000-0000-00000000000c'), 'con una copia del palco non si pulisce';

  -- cestino: le porte non rispondono; progetto eliminato: righe e copie eliminate
  update public.stageplot_projects set deleted_at = now() where id = p;
  assert (public.invii_leggi(p) ->> 'errore') = 'non_trovato';
  update public.stageplot_projects set deleted_at = null where id = p;
  delete from public.stageplot_projects where id = p;
  assert (select count(*) from public.stageplot_invii where project_id = p) = 0 and (select count(*) from public.stageplot_impronte where project_id = p) = 0, 'cascata';
end $t$;

-- ═══ 6. tetti, palco grande, funzione spenta
do $t$
declare r jsonb; imp uuid; riga uuid; p uuid := '20000000-0000-0000-0000-000000000003'; grande jsonb;
begin
  perform pg_temp.come('00000000-0000-0000-0000-00000000000a');
  -- 1500 elementi, quanti ne ammette l'app
  grande := jsonb_set(pg_temp.dati(), '{items}', (select jsonb_agg(jsonb_build_object('i', lpad(g::text, 40, 'e'), 't', 'sediapubblico_con_un_tipo_lungo', 'x', 12345.6, 'y', 12345.6, 'w', 123.4, 'd', 123.4, 'h', 123.4)) from generate_series(1, 1500) g));
  r := public.invii_impronta(p, 'V9', 9, grande); assert r ->> 'ok' = 'true', 'palco da 1500 elementi: ' || r::text;
  r := public.invii_impronta(p, 'V1', 1, pg_temp.dati()); imp := (r ->> 'id')::uuid;
  r := public.invii_segna(p, imp, 'Quarto'); assert r ->> 'ok' = 'true', r::text; riga := (r ->> 'id')::uuid;
  insert into public.stageplot_invii (project_id, user_id, a, scena, impronta_id, pdf_del)
    select p, '00000000-0000-0000-0000-00000000000a', 'N' || g, 'V1', imp, now() from generate_series(1, 199) g;
  assert (public.invii_segna(p, imp, 'Di troppo') ->> 'errore') = 'troppe', 'tetto di 200 righe';
  -- funzione spenta: il proprietario legge e toglie le sue, niente di più
  update public.mcp_impostazioni set valore = 0 where chiave = 'invii';
  assert (public.invii_stato() ->> 'righe') = 'true';
  r := public.invii_leggi(p); assert r ->> 'spento' = 'true' and jsonb_array_length(r -> 'righe') = 200, 'spento: le righe si leggono';
  assert (public.invii_segna(p, imp, 'x') ->> 'errore') = 'invii_spenti';
  perform pg_temp.come('00000000-0000-0000-0000-00000000000b');
  assert (public.invii_leggi(p) ->> 'errore') = 'invii_spenti', 'spento: B non legge le righe di A';
  assert (public.invii_togli(riga) ->> 'errore') = 'non_trovato';
  perform pg_temp.come('00000000-0000-0000-0000-00000000000a', true);
  assert (public.invii_togli(riga) ->> 'errore') = 'solo_app';
  perform pg_temp.come('00000000-0000-0000-0000-00000000000a');
  assert (public.invii_cambia(riga, '{"ricevuto":true}') ->> 'errore') = 'invii_spenti', 'spento: non si cambia';
  assert (public.invii_copia(p, imp) ->> 'errore') = 'invii_spenti';
  update public.stageplot_projects set deleted_at = now() where id = p;
  assert (public.invii_leggi(p) ->> 'errore') = 'invii_spenti', 'spento e nel Cestino: niente righe';
  update public.stageplot_projects set deleted_at = null where id = p;
  r := public.invii_togli(riga); assert r ->> 'ok' = 'true', 'spento: si toglie ' || r::text;
  assert (select count(*) from public.stageplot_invii where id = riga) = 0;
  update public.mcp_impostazioni set valore = 1 where chiave = 'invii';
end $t$;

-- il tetto dei 15 MB si misura sul testo: copie grandi ma molto comprimibili, tutte legate a un invio
insert into public.stageplot_projects (id, user_id, title, data) values ('20000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-00000000000a', 'Terzo di A', '{}');
do $t$
declare p uuid := '20000000-0000-0000-0000-000000000004'; a uuid := '00000000-0000-0000-0000-00000000000a'; grande jsonb; imp uuid;
begin
  perform pg_temp.come(a::text);
  grande := jsonb_set(pg_temp.dati(), '{items}', (select jsonb_agg(jsonb_build_object('i', lpad(g::text, 40, 'e'), 't', 'sediapubblico_con_un_tipo_lungo', 'x', 12345.6, 'y', 12345.6, 'w', 123.4, 'd', 123.4, 'h', 123.4)) from generate_series(1, 1500) g));
  for n in 1..100 loop
    insert into public.stageplot_impronte (project_id, user_id, scena, dati, impronta) values (p, a, 'V1', grande, repeat('b', 64)) returning id into imp;
    insert into public.stageplot_invii (project_id, user_id, a, scena, impronta_id, pdf_del) values (p, a, 'N' || n, 'V1', imp, now());
  end loop;
  assert (select sum(octet_length(dati::text)) from public.stageplot_impronte where project_id = p) >= 15000000, 'premessa: oltre 15 MB di testo';
  assert (select sum(pg_column_size(dati)) from public.stageplot_impronte where project_id = p) < 15000000, 'premessa: compressi stanno sotto';
  assert (public.invii_impronta(p, 'V2', 2, pg_temp.dati()) ->> 'errore') = 'troppe', 'tetto dei 15 MB';
end $t$;

-- ═══ 7. fogli (0153): interruttore proprio, elenco chiuso, contatti, un altro account
do $t$
declare r jsonb; e_foglio uuid; p uuid := '20000000-0000-0000-0000-000000000003'; d jsonb;
begin
  d := jsonb_build_object('v', 2, 'orari', jsonb_build_array(jsonb_build_object('g', '20/03', 'o', '21:00–23:00', 'r', repeat('a', 16), 'd', repeat('d', 16)), jsonb_build_object('g', '', 'o', '#' || repeat('1', 16), 'r', repeat('e', 16), 'd', repeat('d', 16))), 'h', repeat('b', 16), 'h2', repeat('b', 16), 'hm', repeat('b', 16), 'sc', 'V1', 'ver', 1,
    'ri', jsonb_build_array(repeat('c', 16)), 'tel', '', 'piu', false, 'palco', pg_temp.dati());
  assert (select valore from public.mcp_impostazioni where chiave = 'invii_fogli') = 0, 'fogli spenti di serie';
  perform pg_temp.come('00000000-0000-0000-0000-00000000000a');
  assert (public.invii_stato() ->> 'fogli') = 'false';
  assert (public.invii_foglio(p, 'foglio_service', d) ->> 'errore') = 'fogli_spenti';
  update public.mcp_impostazioni set valore = 1 where chiave = 'invii_fogli';
  assert (public.invii_stato() ->> 'fogli') = 'true';
  r := public.invii_foglio(p, 'foglio_service', d); assert r ->> 'ok' = 'true', r::text; e_foglio := (r ->> 'id')::uuid;
  r := public.invii_segna(p, e_foglio, 'Fonico Due'); assert r ->> 'ok' = 'true', r::text;
  assert (select documento from public.stageplot_invii where id = (r ->> 'id')::uuid) = 'foglio_service';
  assert (public.invii_foglio(p, 'foglio_me', d) ->> 'errore') = 'dati_non_validi', 'il foglio «per me» non si manda';
  assert (public.invii_foglio(p, 'foglio_service', d || '{"note":"x"}') ->> 'errore') = 'dati_non_validi', 'chiave in più';
  assert (public.invii_foglio(p, 'foglio_service', jsonb_set(d, '{orari,0,nota}', '"x"')) ->> 'errore') = 'dati_non_validi', 'colonna in più';
  assert (public.invii_foglio(p, 'foglio_service', jsonb_set(d, '{orari,0,c}', '"Soundcheck"')) ->> 'errore') = 'dati_non_validi', '«Cosa» in chiaro non entra';
  assert (public.invii_foglio(p, 'foglio_service', jsonb_set(d, '{orari,0,r}', '"Anna Inventata"')) ->> 'errore') = 'dati_non_validi', 'al posto dell''impronta non entra un nome';
  assert (public.invii_foglio(p, 'foglio_service', jsonb_set(d, '{h}', '"Anna"')) ->> 'errore') = 'dati_non_validi';
  assert (public.invii_foglio(p, 'foglio_service', jsonb_set(d, '{ri}', '["Anna"]')) ->> 'errore') = 'dati_non_validi';
  assert (public.invii_foglio(p, 'foglio_service', jsonb_set(d, '{orari,0,o}', '"dopo Anna Inventata"')) ->> 'errore') = 'dati_non_validi', 'testo libero in «ora»';
  assert (public.invii_foglio(p, 'foglio_service', jsonb_set(d, '{orari,0,g}', '"sabato"')) ->> 'errore') = 'dati_non_validi', 'testo libero in «giorno»';
  assert (public.invii_foglio(p, 'foglio_service', jsonb_set(d, '{orari,0,o}', '"345 123 4567"')) ->> 'errore') = 'contatti';
  assert (public.invii_foglio(p, 'foglio_service', jsonb_set(d, '{orari,0,g}', '"345 123 4567"')) ->> 'errore') = 'contatti';
  perform pg_temp.come('00000000-0000-0000-0000-00000000000b');
  assert (public.invii_foglio(p, 'foglio_service', d) ->> 'errore') = 'non_trovato', 'B non scrive sul progetto di A';
  update public.mcp_impostazioni set valore = 0 where chiave = 'invii_fogli';
end $t$;

-- ═══ 8. scaletta (0158): interruttore proprio, elenco chiuso, nessun testo, un altro account
insert into public.stageplot_projects (id, user_id, title, data) values ('20000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-00000000000a', 'Quarto di A', '{}');
do $t$
declare r jsonb; e uuid; riga uuid; p uuid := '20000000-0000-0000-0000-000000000005'; d jsonb;
begin
  d := jsonb_build_object('v', 3, 'da', 'pannello', 'f', 'foglio', 'piu', false, 'righe', jsonb_build_array(
    jsonb_build_object('k', 'brano', 'n', 1, 'h', repeat('a', 16), 'c', repeat('c', 16)), jsonb_build_object('k', 'riga', 'n', 0, 'h', repeat('b', 16)),
    jsonb_build_object('k', 'bis', 'n', 2, 'h', repeat('e', 16), 'x', repeat('f', 16))));
  assert (select valore from public.mcp_impostazioni where chiave = 'invii_scaletta') = 0, 'scaletta spenta di serie';
  perform pg_temp.come('00000000-0000-0000-0000-00000000000a');
  assert (public.invii_stato() ->> 'scaletta') = 'false';
  assert (public.invii_scaletta(p, d) ->> 'errore') = 'scaletta_spenta';
  update public.mcp_impostazioni set valore = 1 where chiave = 'invii_scaletta';
  assert (public.invii_stato() ->> 'scaletta') = 'true';
  r := public.invii_scaletta(p, d); assert r ->> 'ok' = 'true', r::text; e := (r ->> 'id')::uuid;
  assert (public.invii_scaletta(p, d) ->> 'id')::uuid = e, 'ripetuta senza invii: stessa copia';
  r := public.invii_segna(p, e, 'Fonico Tre', 'musicisti'); assert r ->> 'ok' = 'true', r::text; riga := (r ->> 'id')::uuid;
  assert (select documento = 'scaletta' and scena = 'scaletta' and versione is null from public.stageplot_invii where id = riga);
  assert (public.invii_scaletta(p, d) ->> 'id')::uuid <> e, 'una copia già mandata non si sposta';
  assert (public.invii_scaletta(p, d || '{"titolo":"x"}') ->> 'errore') = 'dati_non_validi', 'chiave in più';
  assert (public.invii_scaletta(p, jsonb_set(d, '{righe,0,t}', '"Aurora"')) ->> 'errore') = 'dati_non_validi', 'un titolo non entra';
  assert (public.invii_scaletta(p, jsonb_set(d, '{righe,0,h}', '"Aurora"')) ->> 'errore') = 'dati_non_validi', 'al posto dell''impronta non entra un titolo';
  assert (public.invii_scaletta(p, jsonb_set(d, '{righe,0,c}', '"Anna Inventata"')) ->> 'errore') = 'dati_non_validi', 'né un nome';
  assert (public.invii_scaletta(p, jsonb_set(d, '{righe,0,k}', '"Aurora"')) ->> 'errore') = 'dati_non_validi';
  assert (public.invii_scaletta(p, jsonb_set(d, '{righe,0,n}', '3451234567')) ->> 'errore') = 'dati_non_validi', 'un numero di telefono non è un numero di brano';
  assert (public.invii_scaletta(p, jsonb_set(d, '{da}', '"Anna"')) ->> 'errore') = 'dati_non_validi';
  assert (public.invii_scaletta(p, jsonb_set(d, '{righe}', (select jsonb_agg(d -> 'righe' -> 0) from generate_series(1, 201)))) ->> 'errore') = 'dati_non_validi', 'oltre 200 righe';
  perform pg_temp.come('00000000-0000-0000-0000-00000000000a', true);
  assert (public.invii_scaletta(p, d) ->> 'errore') = 'solo_app', 'token OAuth respinto';
  perform pg_temp.come('00000000-0000-0000-0000-00000000000b');
  assert (public.invii_scaletta(p, d) ->> 'errore') = 'non_trovato', 'B non scrive sul progetto di A';
  perform pg_temp.come('00000000-0000-0000-0000-00000000000a');
  assert public.invii_togli(riga) ->> 'ok' = 'true';
  assert not exists (select 1 from public.stageplot_impronte where id = e), 'togliendo la riga se ne va la copia';
  update public.mcp_impostazioni set valore = 0 where chiave = 'invii_scaletta';
end $t$;
