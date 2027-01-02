-- Prove della 0166 (collaboratori salvati e mail d'invito) sul database. Girano dopo tests.sql, di cui usano gli aiuti `t.*`. Solo dati inventati.
create or replace function t.srv(p_sql text) returns jsonb language sql as $$ select t.come('service_role', null, p_sql) $$;
create or replace function t.prenota(p_uid uuid, p_invito uuid) returns jsonb language sql as $$ select t.srv(format('select public.cnd_mail_prenota(%L, %L)', p_uid, p_invito)) $$;

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000611', 'rub-titolare@esempio.test', now(), '{"full_name":"Marta Prova"}'),
  ('00000000-0000-0000-0000-000000000622', 'rub-altro@esempio.test', now(), '{"full_name":"Ugo Prova"}'),
  ('00000000-0000-0000-0000-000000000633', 'rub-terzo@esempio.test', now(), null);
insert into public.stageplot_projects (id, user_id, title, data)
  select ('10000000-0000-0000-0000-000000000' || n)::uuid, ('00000000-0000-0000-0000-000000000' || u)::uuid, 'Serata di prova',
         '{"_doc":1,"active":"V1","variants":[{"id":"V1","name":"Versione 1","state":{"evDate":"2027-05-10","evTime":"21:00","luogo":"Teatro Prova"}}]}'::jsonb
    from (values ('601', '611'), ('602', '611'), ('603', '611'), ('604', '611'), ('605', '622')) x(n, u);

do $t$ declare A uuid := '00000000-0000-0000-0000-000000000611'; B uuid := '00000000-0000-0000-0000-000000000622'; r jsonb; k uuid; q text; begin
  update public.mcp_impostazioni set valore = 0 where chiave = 'condivisi';
  assert (select valore from public.mcp_impostazioni where chiave = 'condivisi_mail') = 0, 'la mail nasce spenta';
  -- ── rubrica, spenta
  r := t.ok(t.u(A, 'select public.cnd_rubrica()'), 'spenta: risponde'); assert r ->> 'attivo' = 'false' and r ->> 'mail' = 'false' and r -> 'collaboratori' = '[]', 'spenta: vuota ' || r::text;
  perform t.err(t.u(A, $$select public.cnd_rubrica_salva(null, 'Anna', 'anna@esempio.test', null)$$), 'condivisi_spenti', 'spenta: non salva');
  update public.mcp_impostazioni set valore = 1 where chiave = 'condivisi';
  assert t.u(A, 'select public.cnd_rubrica()') ->> 'mail' = 'false', 'rubrica accesa, mail no';
  -- ── salvare, ripulire, non doppiare
  r := t.ok(t.u(A, $$select public.cnd_rubrica_salva(null, E'  Anna\n Prova ', ' Anna@Esempio.TEST ', '{orari,palco}')$$), 'salva'); k := (r ->> 'id')::uuid;
  r := t.u(A, 'select public.cnd_rubrica()') #> '{collaboratori,0}';
  assert r - 'id' = '{"nome":"Anna Prova","email":"anna@esempio.test","parti":["palco","orari"]}'::jsonb, 'voce: ' || r::text;
  assert t.ok(t.u(A, $$select public.cnd_rubrica_salva(null, 'Anna P.', 'anna@esempio.test', null)$$), 'risalva') ->> 'id' = k::text, 'stesso indirizzo = stessa voce';
  r := t.u(A, 'select public.cnd_rubrica()') -> 'collaboratori';
  assert jsonb_array_length(r) = 1 and r #>> '{0,nome}' = 'Anna P.' and r #> '{0,parti}' = '["palco","orari"]', 'risalvare senza parti tiene le vecchie: ' || r::text;
  foreach q in array array[$$null, '', 'x@esempio.test'$$, $$null, 'Senza', 'non-un-indirizzo'$$, $$null, null, 'x@esempio.test'$$] loop
    perform t.err(t.u(A, format('select public.cnd_rubrica_salva(%s, null)', q)), 'dati_non_validi', 'dati: ' || q);
  end loop;
  perform t.err(t.u(A, $$select public.cnd_rubrica_salva(null, 'Io', 'RUB-titolare@esempio.test', null)$$), 'sei_tu', 'non me stesso');
  -- ── privata: un altro utente non legge, non corregge, non cancella, non tocca le tabelle
  assert t.u(B, 'select public.cnd_rubrica()') -> 'collaboratori' = '[]', 'altro: elenco vuoto';
  perform t.err(t.u(B, format('select public.cnd_rubrica_salva(%L, ''Rubata'', ''ladro@esempio.test'', null)', k)), 'non_trovato', 'altro: non corregge');
  perform t.err(t.u(B, format('select public.cnd_rubrica_togli(%L)', k)), 'non_trovato', 'altro: non cancella');
  foreach q in array array['stageplot_collaboratori', 'stageplot_mail_inviate', 'stageplot_mail_no', 'stageplot_mail_chiave'] loop
    assert t.u(A, format('select to_jsonb(count(*)) from public.%I', q)) ->> 'sqlstate' = '42501', 'tabella chiusa al titolare: ' || q;
    assert t.come('anon', null, format('select to_jsonb(count(*)) from public.%I', q)) ->> 'sqlstate' = '42501', 'tabella chiusa agli anonimi: ' || q;
    assert t.srv(format('select to_jsonb(count(*)) from public.%I', q)) ->> 'sqlstate' = '42501', 'tabella chiusa anche al servizio: ' || q;
    assert (select relrowsecurity from pg_class where oid = ('public.' || q)::regclass), 'RLS: ' || q;
  end loop;
  -- app esterna (OAuth) e anonimi: niente
  assert coalesce(t.come('authenticated', A, 'select public.cnd_rubrica()', true) ->> 'ok', 'false') <> 'true', 'OAuth: niente rubrica';
  assert t.come('anon', null, 'select public.cnd_rubrica()') ->> 'sqlstate' = '42501', 'anonimo: negata';
  -- le porte di servizio non si chiamano dal browser
  foreach q in array array['select public.cnd_mail_prenota(gen_random_uuid(), gen_random_uuid())', 'select to_jsonb(public.cnd_mail_esito(1, true))', 'select public.cnd_mail_basta(''x'')'] loop
    assert t.u(A, q) ->> 'sqlstate' = '42501', 'servizio soltanto: ' || q;
  end loop;
  -- ── correggere
  perform t.ok(t.u(A, format('select public.cnd_rubrica_salva(%L, ''Anna Nuova'', ''anna2@esempio.test'', null)', k)), 'corregge');
  perform t.ok(t.u(A, $$select public.cnd_rubrica_salva(null, 'Bruno', 'bruno@esempio.test', null)$$), 'secondo');
  perform t.err(t.u(A, format('select public.cnd_rubrica_salva(%L, ''Anna'', ''bruno@esempio.test'', null)', k)), 'gia_salvato', 'indirizzo di un altro contatto');
  -- ── l'ultima volta: invitare o cambiare le parti aggiorna la voce di CHI invita, non quelle altrui
  perform t.ok(t.u(B, $$select public.cnd_rubrica_salva(null, 'Anna di Ugo', 'anna2@esempio.test', '{pasti}')$$), 'voce di un altro');
  r := t.ok(t.u(A, $$select public.cnd_invita('10000000-0000-0000-0000-000000000601', 'anna2@esempio.test', 'guarda', '{scaletta,logistica}')$$), 'invita');
  assert (select v -> 'parti' from jsonb_array_elements(t.u(A, 'select public.cnd_rubrica()') -> 'collaboratori') v where v ->> 'email' = 'anna2@esempio.test') = '["scaletta","logistica"]', 'parti dopo l''invito';
  assert (t.u(B, 'select public.cnd_rubrica()') #> '{collaboratori,0,parti}') = '["pasti"]', 'la voce dell''altro non si tocca';
  perform t.ok(t.u(A, format('select public.cnd_cambia(%L, ''guarda'', ''{palco}'')', r ->> 'id')), 'cambia');
  assert (select v -> 'parti' from jsonb_array_elements(t.u(A, 'select public.cnd_rubrica()') -> 'collaboratori') v where v ->> 'email' = 'anna2@esempio.test') = '["palco"]', 'parti dopo il cambio';
  assert t.u(A, 'select public.cnd_rubrica()') #>> '{collaboratori,0,email}' = 'anna2@esempio.test', 'il più usato di recente viene prima';
  -- ── cancellare, anche a interruttore spento
  update public.mcp_impostazioni set valore = 0 where chiave = 'condivisi';
  perform t.ok(t.u(A, format('select public.cnd_rubrica_togli(%L)', k)), 'cancella da spento');
  update public.mcp_impostazioni set valore = 1 where chiave = 'condivisi';
  assert jsonb_array_length(t.u(A, 'select public.cnd_rubrica()') -> 'collaboratori') = 1, 'cancellata';
  -- ── tetto della rubrica
  insert into public.stageplot_collaboratori (user_id, nome, email) select A, 'P' || g, 'p' || g || '@esempio.test' from generate_series(1, 199) g;
  perform t.err(t.u(A, $$select public.cnd_rubrica_salva(null, 'Uno di troppo', 'troppo@esempio.test', null)$$), 'troppi', 'tetto 200');
  perform t.ok(t.u(A, $$select public.cnd_rubrica_salva(null, 'P1 nuovo', 'p1@esempio.test', null)$$), 'a tetto pieno si aggiorna');
end $t$;

-- ══════════════ la mail
create temp table ik (n text primary key, v text);
do $t$ declare A uuid := '00000000-0000-0000-0000-000000000611'; B uuid := '00000000-0000-0000-0000-000000000622'; C uuid := '00000000-0000-0000-0000-000000000633';
  i1 uuid; i2 uuid; i3 uuid; i4 uuid; ib uuid; r jsonb; n int; codice text; begin
  i1 := (t.u(A, $$select public.cnd_invita('10000000-0000-0000-0000-000000000601', 'dest@esempio.test', 'guarda', '{palco,orari}')$$) ->> 'id')::uuid;
  assert (select valore from public.mcp_impostazioni where chiave = 'condivisi_mail') = 0, 'la mail nasce spenta';
  perform t.err(t.prenota(A, i1), 'spento', 'mail a 0');
  update public.mcp_impostazioni set valore = 2 where chiave = 'condivisi_mail';
  perform t.err(t.prenota(A, i1), 'spento', 'mail in prova, titolare non in elenco');
  assert t.u(A, 'select public.cnd_rubrica()') ->> 'mail' = 'false', 'in prova, non ammesso: il pannello non la offre';
  insert into public.stageplot_condivisi_prova (user_id) values (A) on conflict do nothing;
  assert t.u(A, 'select public.cnd_rubrica()') ->> 'mail' = 'true', 'in prova, ammesso';
  update public.mcp_impostazioni set valore = 1 where chiave = 'condivisi_mail';
  update public.mcp_impostazioni set valore = 0 where chiave = 'condivisi';
  perform t.err(t.prenota(A, i1), 'spento', 'condivisione spenta, mail accesa');
  update public.mcp_impostazioni set valore = 1 where chiave = 'condivisi';
  -- solo il titolare, solo un invito aperto
  perform t.err(t.prenota(B, i1), 'non_trovato', 'non è suo');
  perform t.err(t.prenota(A, gen_random_uuid()), 'non_trovato', 'inesistente');
  update public.stageplot_projects set deleted_at = now() where id = '10000000-0000-0000-0000-000000000601';
  perform t.err(t.prenota(A, i1), 'non_trovato', 'Cestino');
  update public.stageplot_projects set deleted_at = null where id = '10000000-0000-0000-0000-000000000601';
  update public.stageplot_condivisi set scade_il = now() - interval '1 second' where id = i1;
  perform t.err(t.prenota(A, i1), 'non_trovato', 'scaduto');
  update public.stageplot_condivisi set scade_il = now() + interval '30 days' where id = i1;
  r := t.ok(t.prenota(A, i1), 'prenota');
  assert r ->> 'email' = 'dest@esempio.test' and r #>> '{chi,email}' = 'rub-titolare@esempio.test' and r #>> '{chi,nome}' = 'Marta Prova' and r ->> 'titolo' = 'Serata di prova'
     and r ->> 'data' = '2027-05-10' and r -> 'parti' = '["palco","orari"]' and r ->> 'basta' ~ '^[0-9a-f]{128}$' and r ? 'scade_il' and r ? 'riga', 'contenuto: ' || r::text;
  codice := r ->> 'basta'; insert into ik values ('basta', codice);
  -- ── stesso invito: non prima di dieci minuti; una mail NON partita non conta
  perform t.err(t.prenota(A, i1), 'presto', 'subito di nuovo');
  -- un invito nuovo allo stesso indirizzo non salta i dieci minuti
  i2 := (t.u(A, $$select public.cnd_invita('10000000-0000-0000-0000-000000000603', 'dest@esempio.test', 'guarda', '{palco}')$$) ->> 'id')::uuid;
  perform t.err(t.prenota(A, i2), 'presto', 'stesso indirizzo, invito nuovo');
  perform t.srv(format('select to_jsonb(public.cnd_mail_esito(%s, false))', r ->> 'riga'));
  r := t.ok(t.prenota(A, i1), 'dopo un invio fallito si riprova');
  perform t.srv(format('select to_jsonb(public.cnd_mail_esito(%s, true))', r ->> 'riga'));
  update public.stageplot_mail_inviate set creata_il = now() - interval '11 minutes';
  r := t.ok(t.prenota(A, i1), 'dopo dieci minuti');
  update public.stageplot_mail_inviate set creata_il = now() - interval '11 minutes';
  r := t.ok(t.prenota(A, i1), 'terza del giorno');
  update public.stageplot_mail_inviate set creata_il = now() - interval '11 minutes';
  perform t.err(t.prenota(A, i1), 'destinatario', '3 al giorno allo stesso indirizzo');
  -- il tetto dell'indirizzo vale per tutto il sito
  ib := (t.u(B, $$select public.cnd_invita('10000000-0000-0000-0000-000000000605', 'dest@esempio.test', 'guarda', '{palco}')$$) ->> 'id')::uuid;
  perform t.err(t.prenota(B, ib), 'destinatario', 'stesso indirizzo, altro titolare');
  update public.stageplot_mail_inviate set creata_il = now() - interval '25 hours';
  perform t.ok(t.prenota(B, ib), 'il giorno dopo');
  -- ── tetto per account (20) e del sito (40); contano anche i tentativi falliti
  delete from public.stageplot_mail_inviate;
  insert into public.stageplot_mail_inviate (invito, titolare, impronta, esito) select gen_random_uuid(), A, 'x' || g, 'fallita' from generate_series(1, 20) g;
  perform t.err(t.prenota(A, i1), 'troppe', '20 al giorno per account');
  perform t.ok(t.prenota(B, ib), 'un altro account può ancora');
  delete from public.stageplot_mail_inviate;
  insert into public.stageplot_mail_inviate (invito, titolare, impronta, esito) select gen_random_uuid(), null, 'x' || g, 'inviata' from generate_series(1, 40) g;
  perform t.err(t.prenota(A, i1), 'troppe', '40 al giorno in tutto il sito');
  delete from public.stageplot_mail_inviate;
  -- ── dopo un «No, grazie» quel titolare non scrive più a quell'indirizzo, nemmeno con un invito nuovo
  i3 := (t.u(A, $$select public.cnd_invita('10000000-0000-0000-0000-000000000603', 'rub-terzo@esempio.test', 'guarda', '{palco}')$$) ->> 'id')::uuid;
  perform t.ok(t.u(C, format('select public.cnd_rispondi(%L, false)', i3)), 'dice di no');
  i4 := (t.u(A, $$select public.cnd_invita('10000000-0000-0000-0000-000000000604', 'rub-terzo@esempio.test', 'guarda', '{palco}')$$) ->> 'id')::uuid;
  perform t.err(t.prenota(A, i4), 'destinatario', 'dopo il rifiuto');
  -- la memoria del rifiuto resta anche quando la pulizia svuota l'indirizzo
  update public.stageplot_condivisi set chiuso_il = now() - interval '31 days' where id = i3;
  perform t.srv('select to_jsonb(public.cnd_pota())');
  assert (select email from public.stageplot_condivisi where id = i3) is null, 'potato';
  perform t.err(t.prenota(A, i4), 'destinatario', 'rifiuto ricordato');
  -- un altro titolare può; e se poi accetta un invito, il rifiuto a quel titolare cade
  ib := (t.u(B, $$select public.cnd_invita('10000000-0000-0000-0000-000000000605', 'rub-terzo@esempio.test', 'guarda', '{palco}')$$) ->> 'id')::uuid;
  perform t.ok(t.prenota(B, ib), 'altro titolare');
  perform t.ok(t.u(C, format('select public.cnd_rispondi(%L, true)', i4)), 'ci ripensa e accetta');
  assert not exists (select 1 from public.stageplot_mail_no where titolare = A), 'il rifiuto cade';
  perform t.err(t.prenota(A, i4), 'non_trovato', 'già accettato: non si scrive più');
  -- ── «Non scrivermi più»: il codice è firmato, vale per tutti e per sempre
  delete from public.stageplot_mail_inviate;
  assert t.srv(format('select public.cnd_mail_basta(%L)', left(codice, 64) || repeat('0', 64))) ->> 'ok' = 'false', 'firma sbagliata';
  assert t.srv(format('select public.cnd_mail_basta(%L)', repeat('a', 64) || right(codice, 64))) ->> 'ok' = 'false', 'firma di un altro indirizzo';
  assert t.srv('select public.cnd_mail_basta(null)') ->> 'ok' = 'false', 'vuoto';
  assert not exists (select 1 from public.stageplot_mail_no where titolare is null), 'niente bloccato';
  perform t.ok(t.srv(format('select public.cnd_mail_basta(%L)', codice)), 'basta');
  perform t.ok(t.srv(format('select public.cnd_mail_basta(%L)', codice)), 'due volte va bene');
  assert (select count(*) from public.stageplot_mail_no where titolare is null) = 1, 'una riga sola';
  perform t.err(t.prenota(A, i1), 'destinatario', 'bloccato per il primo');
  i2 := (t.u(B, $$select public.cnd_invita('10000000-0000-0000-0000-000000000605', 'DEST2@esempio.test', 'guarda', '{palco}')$$) ->> 'id')::uuid;
  perform t.ok(t.prenota(B, i2), 'un altro indirizzo non è toccato');
  -- le varianti dello stesso indirizzo sono la stessa casella: «+qualcosa» ovunque, i punti su Gmail
  i2 := (t.u(B, $$select public.cnd_invita('10000000-0000-0000-0000-000000000605', 'dest+uno@esempio.test', 'guarda', '{palco}')$$) ->> 'id')::uuid;
  perform t.err(t.prenota(B, i2), 'destinatario', 'il +qualcosa non aggira il blocco');
  assert public.cnd_impronta_mail('anna.rossi@gmail.com') = public.cnd_impronta_mail('AnnaRossi+2@GoogleMail.com'), 'Gmail: punti, +, dominio';
  assert public.cnd_impronta_mail('anna.rossi@esempio.test') <> public.cnd_impronta_mail('annarossi@esempio.test'), 'altrove i punti contano';
  -- un indirizzo che porterebbe un link o segni strani nella mail: l'invito resta, la mail no
  i2 := (t.u(B, $$select public.cnd_invita('10000000-0000-0000-0000-000000000605', 'vittima+www.male.test@esempio.test', 'guarda', '{palco}')$$) ->> 'id')::uuid;
  perform t.err(t.prenota(B, i2), 'destinatario', 'link nel tag');
  i2 := (t.u(B, $$select public.cnd_invita('10000000-0000-0000-0000-000000000605', 'a/paga@esempio.test', 'guarda', '{palco}')$$) ->> 'id')::uuid;
  perform t.err(t.prenota(B, i2), 'destinatario', 'segni che non stanno in un indirizzo vero');
  -- chi è già dentro e accetta un secondo invito viene chiuso come «rifiutato»: non è un «No, grazie»
  i2 := (t.u(A, $$select public.cnd_invita('10000000-0000-0000-0000-000000000604', 'secondo.indirizzo@esempio.test', 'guarda', '{palco}')$$) ->> 'id')::uuid;
  update public.stageplot_condivisi set stato = 'rifiutato', user_id = C where id = i2;
  assert not exists (select 1 from public.stageplot_mail_no where titolare = A), 'chi è già dentro non ha rifiutato';
  -- ── il registro non tiene indirizzi, e dopo 30 giorni si pota
  assert not exists (select 1 from public.stageplot_mail_inviate i where to_jsonb(i)::text ~ '@'), 'nessun indirizzo nel registro';
  assert not exists (select 1 from public.stageplot_mail_no i where to_jsonb(i)::text ~ '@'), 'nessun indirizzo nei blocchi';
  update public.stageplot_mail_inviate set creata_il = now() - interval '31 days';
  perform t.srv('select to_jsonb(public.cnd_pota())');
  assert not exists (select 1 from public.stageplot_mail_inviate) and exists (select 1 from public.stageplot_mail_no), 'potato il registro, non i blocchi';
  -- ── l'account cancellato si porta via rubrica e blocchi suoi; chi ha chiesto «basta» resta protetto
  insert into public.stageplot_mail_no (impronta, titolare, perche) values ('y', B, 'rifiuto');
  assert not public.bgl_account_solo_biglietteria(B), 'B ha dati';
  delete from public.stageplot_projects where user_id = B;
  delete from auth.users where id = B;
  assert not exists (select 1 from public.stageplot_collaboratori where user_id = B) and not exists (select 1 from public.stageplot_mail_no where titolare = B)
     and exists (select 1 from public.stageplot_mail_no where perche = 'basta'), 'cancellazione';
end $t$;

-- i due pezzi della cancellazione dell'account (0165): l'indirizzo esce dalle rubriche degli altri, la propria si scarica, i «No» restano
do $t$ declare A uuid := '00000000-0000-0000-0000-000000000611'; C uuid := '00000000-0000-0000-0000-000000000633'; r jsonb; n integer; f text; begin
  delete from public.stageplot_collaboratori;
  insert into public.stageplot_collaboratori (user_id, nome, email, parti) values (A, 'Terzo', 'rub-terzo@esempio.test', '{palco}'), (A, 'Altra', 'altra@esempio.test', null), (C, 'Marta', 'rub-titolare@esempio.test', null);
  insert into public.stageplot_mail_no (impronta, titolare, perche) values (public.cnd_impronta_mail('rub-terzo@esempio.test'), A, 'rifiuto') on conflict do nothing;
  r := public.account_cancella_scarico_collaboratori(C);
  assert jsonb_array_length(r -> 'stageplot_collaboratori') = 1 and r #>> '{stageplot_collaboratori,0,email}' = 'rub-titolare@esempio.test' and r::text not like '%' || C || '%', 'scarico: solo la sua rubrica ' || r::text;
  assert public.account_cancella_scarico_collaboratori(gen_random_uuid()) = '{"stageplot_collaboratori":[]}', 'scarico: vuoto';
  select count(*) into n from public.stageplot_mail_no;
  perform public.account_cancella_passo_collaboratori(C, null);
  assert (select count(*) from public.stageplot_collaboratori) = 3, 'passo: senza indirizzo non tocca niente';
  perform public.account_cancella_passo_collaboratori(C, 'rub-terzo@esempio.test');
  assert (select string_agg(email, ' ' order by email) from public.stageplot_collaboratori) = 'altra@esempio.test rub-titolare@esempio.test', 'passo: esce solo il suo indirizzo';
  assert (select count(*) from public.stageplot_mail_no) = n, 'passo: chi non vuole mail resta protetto';
  foreach f in array array['account_cancella_passo_collaboratori(uuid, text)', 'account_cancella_scarico_collaboratori(uuid)'] loop
    assert not (has_function_privilege('anon', 'public.' || f, 'execute') or has_function_privilege('authenticated', 'public.' || f, 'execute') or has_function_privilege('service_role', 'public.' || f, 'execute')), 'non la chiama nessuno: ' || f;
  end loop;
end $t$;

-- un account con la sola rubrica o un solo invio non è «solo biglietteria»
do $t$ declare D uuid := '00000000-0000-0000-0000-000000000644'; begin
  insert into auth.users (id, email, email_confirmed_at) values (D, 'rub-d@esempio.test', now());
  insert into public.bgl_pubblico (user_id) values (D);
  assert public.bgl_account_solo_biglietteria(D), 'base: solo biglietteria';
  insert into public.stageplot_collaboratori (user_id, nome, email) values (D, 'X', 'x@esempio.test');
  assert not public.bgl_account_solo_biglietteria(D), 'con la rubrica no';
  delete from public.stageplot_collaboratori where user_id = D;
  insert into public.stageplot_mail_inviate (invito, titolare, impronta, esito) values (gen_random_uuid(), D, 'z', 'inviata');
  assert not public.bgl_account_solo_biglietteria(D), 'con un invio no';
  delete from public.stageplot_mail_inviate where titolare = D;
  insert into public.stageplot_mail_no (impronta, titolare, perche) values ('z', D, 'rifiuto');
  assert not public.bgl_account_solo_biglietteria(D), 'con un blocco no';
end $t$;
update public.mcp_impostazioni set valore = 0 where chiave = 'condivisi_mail';
