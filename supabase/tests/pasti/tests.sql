-- Un pasto per alcune persone (0168): chi può chiamare che cosa, che cosa si scrive sull'invito e chi lo legge. Persone inventate.
\set ON_ERROR_STOP 1

-- permessi: elenco chiuso, una funzione nuova senza riga qui è rossa
do $$
declare r record; attesi jsonb := '{"cnd_pasti_attivo_per":"", "cnd_pasto_nome":"", "cnd_pasto_giorno":"", "cnd_pasti_di":"", "cnd_pasti_solo":"authenticated", "cnd_pasto_vede":"authenticated",
  "account_cancella_passo_pasti":"", "cnd_mail_prenota":"service_role", "cnd_dati":"service_role", "cnd_anteprima":"service_role", "cnd_miei_per":"service_role", "cnd_miei":"authenticated", "cnd_chi":"authenticated", "prp_mie":"service_role"}';
  n integer := 0;
begin
  for r in select p.proname, coalesce((select string_agg(ru, ',' order by ru) from unnest(array['anon', 'authenticated', 'service_role']) ru where has_function_privilege(ru, p.oid, 'execute')), '') as chi
             from pg_proc p where p.pronamespace = 'public'::regnamespace and attesi ? p.proname loop
    n := n + 1;
    perform t.ok(attesi ->> r.proname = r.chi, 'permessi di ' || r.proname || ': ' || r.chi);
  end loop;
  perform t.ok(n = (select count(*) from jsonb_object_keys(attesi)), 'funzioni: ' || n);
  perform t.ok(t.err('authenticated', gen_random_uuid()::text, '{"client_id":"app-finta"}', 'select public.cnd_pasti_solo(gen_random_uuid(), true)') = 'PT403', 'app esterna: cnd_pasti_solo');
  perform t.ok(t.err('authenticated', gen_random_uuid()::text, '{"client_id":"app-finta"}', 'select public.cnd_pasto_vede(gen_random_uuid(), ''Cena'', true)') = 'PT403', 'app esterna: cnd_pasto_vede');
  perform t.ok((select i.valore from public.mcp_impostazioni i where i.chiave = 'condivisi_pasti') = 0, 'di serie è spento');
end $$;

do $$
declare p uuid := gen_random_uuid(); tit uuid := gen_random_uuid(); col uuid := gen_random_uuid(); alt uuid := gen_random_uuid(); c uuid; c2 uuid; r jsonb; v integer; i integer;
begin
  insert into auth.users (id, email, email_confirmed_at) values (tit, 'pt@esempio.test', now()), (col, 'pc@esempio.test', now()), (alt, 'pa@esempio.test', now());
  insert into public.stageplot_projects (id, user_id, title, data) values (p, tit, 'Cena di gala ore 20:30', '{"evDate":"2027-01-16","items":[]}');
  update public.mcp_impostazioni set valore = 1 where chiave = 'condivisi';
  insert into public.stageplot_condivisi (project_id, email, user_id, livello, parti, stato) values (p, 'pc@esempio.test', col, 'guarda', '{orari,pasti}', 'attivo') returning id into c;
  insert into public.stageplot_condivisi (project_id, email, user_id, livello, parti, stato) values (p, 'pa@esempio.test', alt, 'guarda', '{pasti}', 'attivo') returning id into c2;
  perform t.ok((select not x.pasti_solo and x.pasti_segnati = '[]' from public.stageplot_condivisi x where x.id = c), 'un invito nasce con «tutti»');

  perform set_config('request.jwt.claim.sub', tit::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', tit, 'role', 'authenticated')::text, true);
  -- interruttore spento: non si accende «solo» e non si segna
  perform t.ok(public.cnd_pasti_solo(c, true) ->> 'errore' = 'spento', 'solo a interruttore spento');
  perform t.ok(public.cnd_pasto_vede(c, 'Cena', true) ->> 'errore' = 'spento', 'segno a interruttore spento');
  update public.mcp_impostazioni set valore = 1 where chiave = 'condivisi_pasti';
  select x.versione into v from public.stageplot_condivisi x where x.id = c;
  perform t.ok((public.cnd_pasti_solo(c, true) ->> 'ok')::boolean, 'solo acceso');
  perform t.ok((select x.pasti_solo and x.versione = v + 1 and x.pasti_ristretti_il is not null from public.stageplot_condivisi x where x.id = c), 'versione e momento della stretta');
  r := public.cnd_pasto_vede(c, 'La Cena · 8', true);
  perform t.ok(r -> 'segnati' = '[{"nome":"cena","giorno":null}]', 'nome salvato pulito: ' || r::text);
  r := public.cnd_pasto_vede(c, 'cena', true);
  perform t.ok(jsonb_array_length(r -> 'segnati') = 1, 'due tocchi, un segno');
  r := public.cnd_pasto_vede(c, 'Pranzo 17/01', true);
  perform t.ok(r -> 'segnati' -> 1 = '{"nome":"pranzo","giorno":"17/01"}', 'la data nel nome diventa il giorno: ' || r::text);
  r := public.cnd_pasto_vede(c, 'Pranzo', true, '2027-01-18');
  perform t.ok(jsonb_array_length(r -> 'segnati') = 3, 'stesso nome, altro giorno: due segni');
  -- togliere: senza giorno via tutti quelli con quel nome; scritto in un altro modo, via lo stesso
  perform t.ok(public.cnd_pasto_vede(c, 'CENA · 12', false) -> 'segnati' @> '[{"nome":"cena"}]' = false, 'tolto anche se scritto diversamente');
  perform t.ok(jsonb_array_length(public.cnd_pasto_vede(c, 'Pranzo', false, '2027-01-17') -> 'segnati') = 1, 'togliere un giorno lascia l''altro');
  perform t.ok(public.cnd_pasto_vede(c, 'pranzo', false) -> 'segnati' = '[]', 'togliere senza giorno toglie tutti');
  perform public.cnd_pasto_vede(c, 'Merenda', true, '2027-01-17'); perform public.cnd_pasto_vede(c, 'Merenda', true, '2027-01-18');
  perform t.ok(not (public.cnd_pasto_vede(c, 'Merenda', false) -> 'segnati' @> '[{"nome":"merenda"}]'), 'senza giorno si tolgono tutti i giorni insieme');
  -- dati non validi e tetto
  perform t.ok(public.cnd_pasto_vede(c, '  · 8 ', true) ->> 'errore' = 'dati_non_validi', 'nome vuoto');
  perform t.ok(public.cnd_pasto_vede(c, repeat('a', 121), true) ->> 'errore' = 'dati_non_validi', 'nome lunghissimo');
  perform t.ok(public.cnd_pasto_vede(c, 'Cena', true, 'domani') ->> 'errore' = 'dati_non_validi', 'giorno che non è un giorno');
  for i in 1..40 loop perform public.cnd_pasto_vede(c, 'Cena ' || chr(96 + (i - 1) / 26 + 1) || chr(96 + (i - 1) % 26 + 1), true); end loop;
  perform t.ok(public.cnd_pasto_vede(c, 'Merenda', true) ->> 'errore' = 'troppi', 'al massimo quaranta');
  update public.stageplot_condivisi x set pasti_segnati = '[]' where x.id = c;
  select x.versione into v from public.stageplot_condivisi x where x.id = c;
  perform public.cnd_pasto_vede(c, 'Cena', true);
  perform t.ok((select x.versione = v + 1 from public.stageplot_condivisi x where x.id = c), 'un segno cambia la versione: app e sito rileggono');
  -- chi legge: ognuno il suo; il proprietario tutti
  r := public.cnd_dati(col, p);
  perform t.ok((r ->> 'pasti_solo')::boolean and r -> 'pasti_segnati' = '[{"nome":"cena","giorno":null}]', 'il filtro riceve i suoi segni');
  r := public.cnd_dati(alt, p);
  perform t.ok(not (r ->> 'pasti_solo')::boolean and r -> 'pasti_segnati' = '[]', 'l''altro non riceve i segni altrui');
  r := public.cnd_anteprima(tit, p, array['pasti'], c);
  perform t.ok((r ->> 'pasti_solo')::boolean, 'l''anteprima di un invitato usa i suoi segni');
  r := public.cnd_chi(p);
  perform t.ok((select (x ->> 'pasti_solo')::boolean and jsonb_array_length(x -> 'pasti_segnati') = 1 from jsonb_array_elements(r -> 'condivisi') x where x ->> 'id' = c::text), 'il proprietario vede chi è segnato');
  r := public.cnd_miei_per(col);
  perform t.ok((r -> 'concerti' -> 0 ->> 'pasti_solo')::boolean, 'l''elenco sa che è su «solo»');
  perform set_config('request.jwt.claim.sub', col::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', col, 'role', 'authenticated')::text, true);
  perform t.ok(public.cnd_miei() -> 'concerti' -> 0 ->> 'id' is not null and public.cnd_miei()::text not like '%pasti_solo%', 'il browser dell''invitato non sa di essere su «solo»');

  -- un altro non tocca i segni, e non sa se l'invito c'è
  perform set_config('request.jwt.claim.sub', alt::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', alt, 'role', 'authenticated')::text, true);
  perform t.ok(public.cnd_pasto_vede(c, 'Pranzo', true) ->> 'errore' = 'non_trovato', 'segnare sull''invito di un altro');
  perform t.ok(public.cnd_pasti_solo(c, false) ->> 'errore' = 'non_trovato', 'allargare l''invito di un altro');
  perform t.ok(public.cnd_pasto_vede(gen_random_uuid(), 'Pranzo', true) ->> 'errore' = 'non_trovato', 'invito che non c''è: stessa risposta');
  perform set_config('request.jwt.claim.sub', col::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', col, 'role', 'authenticated')::text, true);
  perform t.ok(public.cnd_pasti_solo(c, false) ->> 'errore' = 'non_trovato', 'l''invitato non si allarga da solo');

  -- interruttore di nuovo spento: chi è su «solo» ci resta; togliere e tornare a «tutti» si può
  perform set_config('request.jwt.claim.sub', tit::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', tit, 'role', 'authenticated')::text, true);
  update public.mcp_impostazioni set valore = 0 where chiave = 'condivisi_pasti';
  perform t.ok((public.cnd_dati(col, p) ->> 'pasti_solo')::boolean, 'spegnere non allarga nessuno');
  perform t.ok((public.cnd_pasto_vede(c, 'Cena', false) ->> 'ok')::boolean, 'togliere a interruttore spento');
  perform t.ok((public.cnd_pasti_solo(c, false) ->> 'ok')::boolean, 'tornare a tutti a interruttore spento');
  -- tolto e reinvitato: riparte senza segni
  update public.mcp_impostazioni set valore = 1 where chiave = 'condivisi_pasti';
  perform public.cnd_pasti_solo(c, true); perform public.cnd_pasto_vede(c, 'Cena', true);
  update public.stageplot_condivisi x set stato = 'tolto', chiuso_il = now() where x.id = c;
  perform t.ok(public.cnd_pasto_vede(c, 'Pranzo', true) ->> 'errore' = 'non_trovato', 'non si segna su un invito chiuso');
  insert into public.stageplot_condivisi (project_id, email, user_id, livello, parti, stato) values (p, 'pc@esempio.test', col, 'guarda', '{pasti}', 'attivo');
  r := public.cnd_dati(col, p);
  perform t.ok(not (r ->> 'pasti_solo')::boolean and r -> 'pasti_segnati' = '[]', 'il nuovo invito non eredita i segni');
  update public.mcp_impostazioni set valore = 0 where chiave = 'condivisi_pasti';
  -- per `dopo.sql`: un invito con la sola parte Pasti lasciato su «solo», che il ritorno indietro deve chiudere
  update public.stageplot_condivisi x set pasti_solo = true where x.id = c2;
end $$;

-- la mail d'invito sa se i pasti si vedono tutti; chi cancella l'account non lascia scritto a quali pasti andava
do $$
declare p uuid := gen_random_uuid(); tit uuid := gen_random_uuid(); col uuid := gen_random_uuid(); alt uuid := gen_random_uuid(); m uuid; c uuid[]; r jsonb; v_solo boolean;
  segni jsonb := '[{"nome":"cena","giorno":null}]';
begin
  insert into auth.users (id, email, email_confirmed_at) values (tit, 'mt@esempio.test', now()), (col, 'mc@esempio.test', now()), (alt, 'ma@esempio.test', now());
  insert into public.stageplot_projects (id, user_id, title, data) values (p, tit, 'Cena di gala ore 20:30', '{"items":[]}');
  update public.mcp_impostazioni set valore = 1 where chiave in ('condivisi', 'condivisi_mail');
  foreach v_solo in array array[true, false] loop
    insert into public.stageplot_condivisi (project_id, email, livello, parti, stato, pasti_solo) values (p, 'mail' || v_solo || '@esempio.test', 'guarda', '{pasti}', 'invitato', v_solo) returning id into m;
    r := public.cnd_mail_prenota(tit, m);
    perform t.ok((r ->> 'ok')::boolean and (r ->> 'pasti_solo')::boolean = v_solo and r ->> 'titolo' is not null, 'mail d''invito con «solo» ' || v_solo || ': ' || r::text);
  end loop;

  with x as (insert into public.stageplot_condivisi (project_id, email, user_id, livello, parti, stato, pasti_solo, pasti_segnati) values
      (p, 'mc@esempio.test', col, 'guarda', '{pasti}', 'attivo', true, segni), (p, 'mc@esempio.test', null, 'guarda', '{pasti}', 'scaduto', true, segni), (p, 'ma@esempio.test', alt, 'guarda', '{pasti}', 'attivo', true, segni) returning id)
    select array_agg(id) into c from x;
  perform public.account_cancella_passo_pasti(col, null);
  perform t.ok((select string_agg(case when x.pasti_segnati = '[]' then 'via' else 'resta' end, ' ' order by x.stato, x.email) from public.stageplot_condivisi x where x.id = any (c)) = 'resta via resta', 'passo dei pasti senza indirizzo: solo gli inviti col suo account');
  perform public.account_cancella_passo_pasti(col, 'mc@esempio.test');
  perform t.ok((select string_agg(case when x.pasti_segnati = '[]' then 'via' else 'resta' end, ' ' order by x.stato, x.email) from public.stageplot_condivisi x where x.id = any (c)) = 'resta via via', 'passo dei pasti: anche gli inviti al suo indirizzo, mai quelli di un altro');
  perform t.ok((select bool_and(x.pasti_solo) from public.stageplot_condivisi x where x.id = any (c)), 'passo dei pasti: nessuno passa a «tutti»');
  delete from public.stageplot_projects where id = p;
  delete from auth.users where id in (tit, col, alt);
  update public.mcp_impostazioni set valore = 0 where chiave in ('condivisi', 'condivisi_mail');
end $$;
