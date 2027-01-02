-- I pasti per persona nelle schermate (0170): posizione di «Pasti» dall'invito, tocco sul nome, rubrica che ricorda, segno che cade col pasto. Persone inventate.
\set ON_ERROR_STOP 1

-- permessi, firma per firma: una funzione nuova senza riga qui è rossa
do $$
declare r record; n integer := 0; attesi jsonb := '{"cnd_invita/5":"authenticated", "cnd_invita/6":"authenticated", "cnd_cambia/4":"authenticated", "cnd_cambia/5":"authenticated", "cnd_anteprima/4":"service_role", "cnd_anteprima/5":"service_role",
  "cnd_rubrica_salva/4":"authenticated", "cnd_rubrica_salva/5":"authenticated", "cnd_pasto_tocca/3":"authenticated", "cnd_pasto_scritto/3":"", "cnd_pasto_quando/1":"", "cnd_pasti_scritti/2":"", "cnd_pasti_casa/1":"", "cnd_pasti_spariti/0":"", "cnd_miei/0":"authenticated", "cnd_rubrica/0":"authenticated"}';
begin
  for r in select p.proname || '/' || p.pronargs as k, coalesce((select string_agg(ru, ',' order by ru) from unnest(array['anon', 'authenticated', 'service_role']) ru where has_function_privilege(ru, p.oid, 'execute')), '') as chi
             from pg_proc p where p.pronamespace = 'public'::regnamespace and exists (select 1 from jsonb_object_keys(attesi) a where split_part(a, '/', 1) = p.proname) loop
    n := n + 1;
    perform t.ok(attesi ->> r.k is not distinct from r.chi, 'permessi di ' || r.k || ': ' || r.chi);
  end loop;
  perform t.ok(n = (select count(*) from jsonb_object_keys(attesi)), 'funzioni: ' || n);
  perform t.ok(t.err('authenticated', gen_random_uuid()::text, '{"client_id":"app-finta"}', 'select public.cnd_pasto_tocca(gen_random_uuid(), ''[{"nome":"Cena"}]'', true)') = 'PT403', 'app esterna: cnd_pasto_tocca');
  perform t.ok((select i.valore from public.mcp_impostazioni i where i.chiave = 'condivisi_pasti') = 0, 'resta spento');
end $$;

do $$
declare p uuid := gen_random_uuid(); tit uuid := gen_random_uuid(); col uuid := gen_random_uuid(); alt uuid := gen_random_uuid(); c uuid; c2 uuid; c3 uuid; r jsonb; v integer; n integer; altro text; quando timestamptz;
  cena jsonb := '[{"nome":"Cena"}]'; pranzo jsonb := '[{"nome":"Pranzo · 5"}]';
begin
  insert into auth.users (id, email, email_confirmed_at) values (tit, 'st@esempio.test', now()), (col, 'sc@esempio.test', now()), (alt, 'sa@esempio.test', now());
  insert into public.stageplot_projects (id, user_id, title, data) values (p, tit, 'Concerto di prova', '{"evDate":"2027-01-16","items":[]}');
  insert into public.stageplot_schede (project_id, user_id) values (p, tit) on conflict do nothing;
  insert into public.stageplot_scheda_sezioni (project_id, user_id, sezione, testo) values (p, tit, 'pasti', E'Pranzo: 13:00\nCena: 19:45, trattoria'), (p, tit, 'convocazioni', E'| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n| 19:45 | Cena | | | |\n| 23:30 | Rinfresco | orchestra | | |')
    on conflict (project_id, sezione) do update set testo = excluded.testo;
  update public.mcp_impostazioni set valore = 1 where chiave = 'condivisi';
  perform set_config('request.jwt.claim.sub', tit::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', tit, 'role', 'authenticated')::text, true);

  -- interruttore spento: il sito lo sa, e non si invita con «solo». Dell'invito rifiutato non resta niente
  perform t.ok(not public.cnd_miei() ? 'pasti', 'spento: la risposta è quella di prima');
  r := public.cnd_invita(p, 'sc@esempio.test', 'guarda', '{orari,pasti}', null, true);
  perform t.ok(r ->> 'errore' = 'spento', 'invito con «solo» a interruttore spento: ' || r::text);
  perform t.ok((select count(*) from public.stageplot_condivisi x where x.project_id = p) = 0 and (select count(*) from public.stageplot_condivisi_eventi e where e.project_id = p) = 0, 'invito rifiutato: nessuna riga e nessun evento');
  perform t.ok((public.cnd_invita(p, 'sa@esempio.test', 'guarda', '{orari,pasti}', null, false) ->> 'ok')::boolean, 'a interruttore spento «tutti» passa');
  perform t.ok((select count(*) > 0 and bool_and(not public.cnd_pasti_di(x.id) ? 'pasti_accesi') from public.stageplot_condivisi x), 'spento: la porta non sa niente in più');
  update public.mcp_impostazioni set valore = 1 where chiave = 'condivisi_pasti';
  perform t.ok(public.cnd_miei() -> 'pasti' = 'true', 'acceso: il sito lo sa');
  perform t.ok((select count(*) > 0 and bool_and(public.cnd_pasti_di(x.id) -> 'pasti_accesi' = 'true') from public.stageplot_condivisi x join public.stageplot_projects y on y.id = x.project_id where y.user_id = tit), 'acceso: la porta sa dire la frase uguale per tutti');

  -- invito che nasce su «dove è segnato», e la rubrica se lo ricorda
  perform t.ok(public.cnd_invita(p, 'sc@esempio.test', 'guarda', '{orari,pasti}', null, null) ->> 'errore' = 'dati_non_validi', 'posizione non detta');
  perform public.cnd_rubrica_salva(null, 'Tommaso', 'sc@esempio.test', '{orari,pasti}');
  r := public.cnd_invita(p, 'sc@esempio.test', 'guarda', '{orari,pasti}', null, true); c := (r ->> 'id')::uuid;
  perform t.ok((select x.pasti_solo and x.pasti_segnati = '[]' from public.stageplot_condivisi x where x.id = c), 'nasce su «dove è segnato», senza nessun pasto: ' || r::text);
  update public.mcp_impostazioni set valore = 1 where chiave = 'condivisi_mail';
  perform t.ok(public.cnd_mail_prenota(tit, c) -> 'pasti_solo' = 'true', 'la mail parte già filtrata');
  perform t.ok((select (x ->> 'pasti_solo')::boolean from jsonb_array_elements(public.cnd_rubrica() -> 'collaboratori') x where x ->> 'email' = 'sc@esempio.test'), 'la rubrica ricorda «dove è segnato»');
  update public.stageplot_condivisi x set stato = 'attivo', user_id = col where x.id = c;

  -- anteprima: la posizione scelta, non quella salvata; chi non è ancora invitato non vede nessun pasto
  r := public.cnd_anteprima(tit, p, array['pasti'], null::uuid, true);
  perform t.ok((r ->> 'pasti_solo')::boolean and r -> 'pasti_segnati' = '[]' and r ? 'visto', 'anteprima di un invito nuovo su «dove è segnato»: ' || left(r::text, 300));
  r := public.cnd_anteprima(tit, p, array['pasti'], null::uuid, null::boolean);
  perform t.ok(not r ? 'pasti_solo' and r = public.cnd_anteprima(tit, p, array['pasti'], null::uuid), 'posizione non detta: la risposta di sempre');
  perform public.cnd_pasto_tocca(c, cena, true);
  r := public.cnd_anteprima(tit, p, array['pasti'], c, false);
  perform t.ok(r -> 'pasti_solo' = 'false' and r -> 'pasti_segnati' = '[{"nome":"cena","giorno":null}]', 'anteprima di «tutti» su chi è su «dove è segnato»');
  perform t.ok(public.cnd_anteprima(col, p, array['pasti'], c, true) ->> 'errore' = 'non_trovato', 'l''anteprima è solo del proprietario');

  -- cambio in un colpo solo; un no del secondo passo riporta indietro il primo
  select x.versione into v from public.stageplot_condivisi x where x.id = c;
  r := public.cnd_cambia(c, 'guarda', '{pasti}', null, false);
  perform t.ok((r ->> 'ok')::boolean and (select not x.pasti_solo and x.parti = '{pasti}' from public.stageplot_condivisi x where x.id = c), 'passa a «tutti»');
  update public.mcp_impostazioni set valore = 0 where chiave = 'condivisi_pasti';
  select count(*) into n from public.stageplot_condivisi_eventi e where e.condiviso_id = c;
  r := public.cnd_cambia(c, 'guarda', '{orari,pasti}', null, true);
  perform t.ok(r ->> 'errore' = 'spento' and (select x.parti = '{pasti}' from public.stageplot_condivisi x where x.id = c)
    and (select count(*) from public.stageplot_condivisi_eventi e where e.condiviso_id = c) = n, 'un no annulla anche le parti');
  update public.mcp_impostazioni set valore = 1 where chiave = 'condivisi_pasti';
  r := public.cnd_cambia(c, 'guarda', '{orari,pasti}', null, true);
  perform t.ok((r ->> 'ok')::boolean and (select x.pasti_solo from public.stageplot_condivisi x where x.id = c), 'torna a «dove è segnato»');
  perform t.ok(public.cnd_cambia(c, 'guarda', '{orari,pasti}', repeat('0', 64), true) ->> 'errore' = 'versione_cambiata', 'l''impronta vale ancora');
  perform t.ok(public.cnd_invita(p, 'altro@esempio.test', 'guarda', '{pasti}', repeat('0', 64), true) ->> 'errore' = 'versione_cambiata', 'anche per l''invito');

  -- il tocco sul nome
  select x.id into c2 from public.stageplot_condivisi x where x.project_id = p and x.email = 'sa@esempio.test';
  perform t.ok(public.cnd_pasto_tocca(c2, cena, true) ->> 'errore' = 'tutti' and public.cnd_pasto_tocca(c2, cena, false) ->> 'errore' = 'tutti', 'chi li vede tutti non si tocca dal pasto');
  perform set_config('request.jwt.claim.sub', col::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', col, 'role', 'authenticated')::text, true);
  perform t.ok(public.cnd_pasto_tocca(c2, cena, true) ->> 'errore' = 'non_trovato', 'l''invito di un altro: non si sa nemmeno com''è messo');
  perform set_config('request.jwt.claim.sub', tit::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', tit, 'role', 'authenticated')::text, true);
  update public.stageplot_condivisi x set parti = '{orari}', pasti_solo = true, pasti_segnati = '[{"nome":"pranzo","giorno":null}]' where x.id = c2;   -- aveva «Pasti» spento, con un segno di prima
  r := public.cnd_pasto_tocca(c2, cena, true);
  perform t.ok((select x.parti @> '{orari,pasti}' and x.pasti_solo and x.pasti_segnati = '[{"nome":"cena","giorno":null}]' from public.stageplot_condivisi x where x.id = c2), 'da «spento»: vede questo pasto e nessun altro: ' || r::text);
  r := public.cnd_pasto_tocca(c2, '[{"nome":"Pranzo"},{"nome":"Merenda","giorno":"domani"}]', true);
  perform t.ok(r ->> 'errore' = 'dati_non_validi'
    and (select jsonb_array_length(x.pasti_segnati) = 1 from public.stageplot_condivisi x where x.id = c2), 'tutti i nomi o nessuno');
  perform t.ok(public.cnd_pasto_tocca(c2, '[]', true) ->> 'errore' = 'dati_non_validi' and public.cnd_pasto_tocca(c2, '{"nome":"Cena"}', true) ->> 'errore' = 'dati_non_validi'
    and public.cnd_pasto_tocca(c2, '["Cena"]', true) ->> 'errore' = 'dati_non_validi' and public.cnd_pasto_tocca(c2, '[{"nome":"a"},{"nome":"b"},{"nome":"c"},{"nome":"d"},{"nome":"e"}]', true) ->> 'errore' = 'dati_non_validi', 'elenco fatto male');
  r := public.cnd_pasto_tocca(c2, cena, false);
  perform t.ok((r ->> 'ok')::boolean and (select x.pasti_segnati = '[]' and x.pasti_solo and 'pasti' = any(x.parti) from public.stageplot_condivisi x where x.id = c2), 'ritoccato: non lo vede più, e non passa a «tutti»');
  update public.mcp_impostazioni set valore = 0 where chiave = 'condivisi_pasti';
  update public.stageplot_condivisi x set parti = '{orari}' where x.id = c2;
  r := public.cnd_pasto_tocca(c2, cena, true);
  perform t.ok(r ->> 'errore' = 'spento' and (select x.parti = '{orari}' from public.stageplot_condivisi x where x.id = c2), 'tocco a interruttore spento: non cambia niente');
  update public.stageplot_condivisi x set parti = '{orari,pasti}' where x.id = c2;
  update public.mcp_impostazioni set valore = 1 where chiave = 'condivisi_pasti';
  perform set_config('request.jwt.claim.sub', col::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', col, 'role', 'authenticated')::text, true);
  perform t.ok(public.cnd_pasto_tocca(c, pranzo, true) ->> 'errore' = 'non_trovato', 'l''invitato non si segna da solo');
  perform t.ok(public.cnd_cambia(c, 'guarda', '{pasti}', null, false) ->> 'errore' = 'non_trovato', 'né si allarga');
  perform set_config('request.jwt.claim.sub', tit::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', tit, 'role', 'authenticated')::text, true);

  -- rubrica: a mano, con la posizione; con «Pasti» spento non c'è niente da ricordare
  perform public.cnd_rubrica_salva(null, 'Anna', 'anna@esempio.test', '{palco,pasti}', true);
  perform public.cnd_rubrica_salva(null, 'Luca', 'luca@esempio.test', '{palco}', true);
  perform t.ok((select string_agg((x ->> 'nome') || ':' || (x ->> 'pasti_solo'), ' ' order by x ->> 'nome') from jsonb_array_elements(public.cnd_rubrica() -> 'collaboratori') x where x ->> 'nome' in ('Anna', 'Luca')) = 'Anna:true Luca:false', 'rubrica a mano');
  perform t.ok(public.cnd_rubrica_salva(null, '', 'x@esempio.test', '{palco}', true) ->> 'errore' = 'dati_non_validi', 'rubrica: il no di sempre');

  -- cancellato il pasto cade il segno; rifatto, è nuovo
  update public.stageplot_condivisi x set pasti_segnati = '[]' where x.id in (c, c2);
  perform public.cnd_pasto_tocca(c, '[{"nome":"Cena"},{"nome":"Rinfresco orchestra"}]', true); perform public.cnd_pasto_tocca(c2, pranzo, true);
  update public.stageplot_scheda_sezioni s set testo = E'Pranzo: 13:30, mensa\nCena: 20:00' where s.project_id = p and s.sezione = 'pasti';
  perform t.ok((select jsonb_array_length(x.pasti_segnati) = 2 from public.stageplot_condivisi x where x.id = c) and (select jsonb_array_length(x.pasti_segnati) = 1 from public.stageplot_condivisi x where x.id = c2), 'cambiare l''ora non toglie i segni');
  update public.stageplot_scheda_sezioni s set testo = 'Pranzo: 13:30, mensa' where s.project_id = p and s.sezione = 'pasti';
  perform t.ok((select x.pasti_segnati @> '[{"nome":"cena"}]' from public.stageplot_condivisi x where x.id = c), 'la cena è ancora negli orari: il segno resta');
  select x.versione into v from public.stageplot_condivisi x where x.id = c;
  select x.versione into n from public.stageplot_condivisi x where x.id = c2;
  update public.stageplot_scheda_sezioni s set testo = E'| Ora | Cosa | Chi |\n|---|---|---|\n| 23:30 | Rinfresco | orchestra |' where s.project_id = p and s.sezione = 'convocazioni';
  perform t.ok((select x.pasti_segnati = '[{"nome":"rinfresco orchestra","giorno":null}]' and x.versione = v + 1 from public.stageplot_condivisi x where x.id = c), 'cancellata la cena, cade solo il suo segno');
  perform t.ok((select x.versione = n from public.stageplot_condivisi x where x.id = c2), 'chi non c''entra non cambia versione');
  update public.stageplot_scheda_sezioni s set testo = E'Pranzo: 13:30, mensa\nCena: 21:00' where s.project_id = p and s.sezione = 'pasti';
  perform t.ok((select not x.pasti_segnati @> '[{"nome":"cena"}]' from public.stageplot_condivisi x where x.id = c), 'la cena rifatta è un pasto nuovo');
  delete from public.stageplot_scheda_sezioni s where s.project_id = p and s.sezione = 'convocazioni';
  perform t.ok((select x.pasti_segnati = '[]' from public.stageplot_condivisi x where x.id = c), 'via tutta la sezione, via il segno');
  -- rilettura dell'1/1: il segno sta sul nome esatto e sul suo giorno
  update public.stageplot_condivisi x set pasti_segnati = '[]' where x.id in (c, c2);
  update public.stageplot_scheda_sezioni s set testo = E'Cena: 19:00, Lanterna\nCena 17/01: 20:00, Faro' where s.project_id = p and s.sezione = 'pasti';
  perform public.cnd_pasto_tocca(c, '[{"nome":"Cena","giorno":"16/01"}]', true); perform public.cnd_pasto_tocca(c, '[{"nome":"Cena","giorno":"17/01"}]', true);
  update public.stageplot_scheda_sezioni s set testo = E'Cena: 19:00, Lanterna' where s.project_id = p and s.sezione = 'pasti';
  perform t.ok((select x.pasti_segnati = '[{"nome":"cena","giorno":"16/01"}]' from public.stageplot_condivisi x where x.id = c), 'tolta la cena del 17 resta il segno di quella del concerto, scritta senza data');
  update public.stageplot_scheda_sezioni s set testo = E'Cena tecnici: 19:00, Lanterna' where s.project_id = p and s.sezione = 'pasti';
  perform t.ok((select x.pasti_segnati = '[]' from public.stageplot_condivisi x where x.id = c), 'rinominata «Cena tecnici», il segno di «Cena» cade: la prossima «Cena» è un pasto nuovo');
  perform t.ok(public.cnd_pasto_tocca(c, cena, true) ->> 'errore' = 'pasto_sparito' and (select x.pasti_segnati = '[]' from public.stageplot_condivisi x where x.id = c), 'un pasto che non c''è più non si segna');
  perform t.ok((public.cnd_pasto_tocca(c, cena, false) ->> 'ok')::boolean, 'ma toglierlo si può sempre');
  update public.stageplot_scheda_sezioni s set testo = E'Cena: 19:00, Lanterna\nCena 17/01: 20:00, Faro' where s.project_id = p and s.sezione = 'pasti';
  perform public.cnd_pasto_tocca(c, cena, true); perform public.cnd_pasto_tocca(c, '[{"nome":"Cena","giorno":"17/01"}]', true);
  r := public.cnd_pasto_tocca(c, '[{"nome":"Cena","giorno":"17/01"}]', false);
  perform t.ok(r -> 'segnati' = '[{"nome":"cena","giorno":null}]' and (select x.pasti_segnati = r -> 'segnati' from public.stageplot_condivisi x where x.id = c), 'tolta quella del 17 resta quella di stasera: ' || r::text);
  r := public.cnd_pasto_tocca(c, '[{"nome":"Cena","giorno":"16/01"}]', false);
  perform t.ok(r -> 'segnati' = '[]', 'quella del concerto si toglie anche se il segno era senza giorno: ' || r::text);
  -- seconda rilettura: un civico, una conferma, una scadenza o un telefono non sono il giorno del pasto, e il segno resta
  perform t.ok((select bool_and(public.cnd_pasto_quando(x.a) = x.b) from (values ('via Roma 12/3, Lanterna', ''), ('confermato il 12/01', ''), ('prenotata 10/01, 8 coperti', ''), ('entro il 10/01/2027', ''), ('tel 0424/12345', ''), ('tel 24/12345', ''), ('Piazza Duomo, 3/b', ''),
      ('17/01, via Roma 12/3', '17/01'), ('7/1/2027', '07/01'), ('2027-01-17 ore 20', '17/01'), ('16/01 o 17/01', '?'), ('', ''), (null, '')) x(a, b)), 'il giorno scritto in una riga');
  -- le forme che lo schermo sa segnare non fanno cadere il segno al salvataggio seguente
  foreach altro in array array['2027-01-17', 'Jan 17', '17 genn', '17th Jan', '17 gennaio', '17 gen', '17/01'] loop
    update public.stageplot_scheda_sezioni s set testo = 'Cena: ' || altro || ', 20:00' where s.project_id = p and s.sezione = 'pasti'; perform public.cnd_pasto_tocca(c, '[{"nome":"Cena","giorno":"17/01"}]', true);
    update public.stageplot_scheda_sezioni s set testo = s.testo || E'\nColazione: 08:00' where s.project_id = p and s.sezione = 'pasti';
    perform t.ok((select x.pasti_segnati = '[{"nome":"cena","giorno":"17/01"}]' from public.stageplot_condivisi x where x.id = c), 'il segno del 17 resta con: ' || altro);
    update public.stageplot_condivisi x set pasti_segnati = '[]' where x.id = c;
  end loop;
  perform t.ok((select string_agg(z.nome || ':' || z.giorno, ',') = 'pranzo:17/01,buffet:,cena:18/01,merenda:18/01' from public.cnd_pasti_scritti('', E'| 2027-01-17 10:00 | Pranzo | | |\n| 13:00 | Buffet | | |\n| 18/01 20:00 | Cena | | |\n| 22:00 | Merenda | | |') z), 'il giorno scritto 2027-01-17 vale per la sua riga, come sul sito');
  perform t.ok((select string_agg(z.nome, ',') = 'pranzo,cena' from public.cnd_pasti_scritti('', E'13:00 Pausa pranzo\nore 20:00 la cena') z), 'riga libera: «Pausa pranzo» è il pranzo');
  foreach altro in array array['Cena: 19:00, via Roma 12/3', 'Cena: 19:00, confermata il 12/01', 'Cena: 19:00, prenotata 10/01', 'Cena: 19:00, tel 0424/12345'] loop
    update public.stageplot_scheda_sezioni s set testo = 'Cena: 19:00, Lanterna' where s.project_id = p and s.sezione = 'pasti'; perform public.cnd_pasto_tocca(c, cena, true);
    update public.stageplot_scheda_sezioni s set testo = altro where s.project_id = p and s.sezione = 'pasti';
    perform t.ok((select x.pasti_segnati = '[{"nome":"cena","giorno":null}]' from public.stageplot_condivisi x where x.id = c), 'il segno resta con: ' || altro);
  end loop;
  -- una riga libera degli Orari tiene il segno solo se comincia col pasto
  perform t.ok(public.cnd_pasto_scritto('{"nome":"cena"}', '[{"nome":"cena al volo","giorno":"?","largo":true}]', '{}') and not public.cnd_pasto_scritto('{"nome":"cena"}', '[{"nome":"smontaggio dopo la cena","giorno":"?","largo":true}]', '{}'), 'riga libera');
  -- una scheda enorme si salva in fretta: la lettura è una sola, per quanti segni ci siano
  update public.stageplot_condivisi x set pasti_segnati = (select jsonb_agg(jsonb_build_object('nome', 'pasto ' || g, 'giorno', null)) from generate_series(1, 40) g) where x.id in (c, c2);
  insert into public.stageplot_scheda_sezioni(project_id, user_id, sezione, testo) values (p, tit, 'convocazioni', '') on conflict do nothing;
  quando := clock_timestamp();
  update public.stageplot_scheda_sezioni s set testo = E'| Ora | Cosa | Chi |\n|---|---|---|\n' || (select string_agg('| 20:00 | Pasto ' || g || ' | |', E'\n') from generate_series(1, 400) g) where s.project_id = p and s.sezione = 'convocazioni';
  perform t.ok((select jsonb_array_length(x.pasti_segnati) = 40 from public.stageplot_condivisi x where x.id = c) and clock_timestamp() - quando < interval '1500 ms', 'scheda enorme: ' || (clock_timestamp() - quando));
  delete from public.stageplot_scheda_sezioni s where s.project_id = p and s.sezione = 'convocazioni'; update public.stageplot_condivisi x set pasti_segnati = '[]' where x.id in (c, c2);
  -- che cosa si legge nella scheda: le stesse righe di `pastiScritti` nel sito
  perform t.ok((select string_agg(z.giorno || '/' || z.nome || case when z.largo then '*' else '' end, ', ') from public.cnd_pasti_scritti(E'- **Cena tecnici**: 19:00\nCena 17/01: Faro\nCena: 18/01, Faro\nCena domenica: Faro\nsenza due punti\nPranzo:13:00',
      E'| Orario | Chi | Cosa | Dove |\n| --- | --- | --- | --- |\n| 20:00 | orchestra | Cena | A \\| B |\n| 17/01 13:00 | tutti | La pausa pranzo | |\n| 20:00 | 8 persone | Cena | |\n20:30 cena al volo') z)
    = '/cena tecnici, 17/01/cena, 18/01/cena, ?/cena domenica, /cena orchestra, 17/01/pranzo, 17/01/cena, ?/cena al volo*', 'pasti scritti: ' || (select string_agg(z.giorno || '/' || z.nome || case when z.largo then '*' else '' end, ', ') from public.cnd_pasti_scritti(E'- **Cena tecnici**: 19:00\nCena 17/01: Faro\nCena: 18/01, Faro\nCena domenica: Faro\nsenza due punti\nPranzo:13:00',
      E'| Orario | Chi | Cosa | Dove |\n| --- | --- | --- | --- |\n| 20:00 | orchestra | Cena | A \\| B |\n| 17/01 13:00 | tutti | La pausa pranzo | |\n| 20:00 | 8 persone | Cena | |\n20:30 cena al volo') z));
  update public.stageplot_scheda_sezioni s set testo = E'Pranzo: 13:30, mensa' where s.project_id = p and s.sezione = 'pasti';
  -- la scheda si salva anche se togliere il segno non riesce
  perform public.cnd_pasto_tocca(c2, pranzo, true);
  alter table public.stageplot_condivisi add constraint prova_rotta check (pasti_segnati <> '[]'::jsonb) not valid;
  update public.stageplot_scheda_sezioni s set testo = 'Merenda: 17:00' where s.project_id = p and s.sezione = 'pasti';
  perform t.ok((select s.testo = 'Merenda: 17:00' from public.stageplot_scheda_sezioni s where s.project_id = p and s.sezione = 'pasti'), 'la scheda si salva sempre');
  perform t.ok((select jsonb_array_length(x.pasti_segnati) = 1 from public.stageplot_condivisi x where x.id = c2), 'la prova ha davvero fatto fallire il segno');
  alter table public.stageplot_condivisi drop constraint prova_rotta;

  delete from public.stageplot_projects where id = p;
  delete from auth.users where id in (tit, col, alt);
  update public.mcp_impostazioni set valore = 0 where chiave in ('condivisi', 'condivisi_pasti', 'condivisi_mail');
end $$;
