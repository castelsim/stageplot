-- Tre livelli e invito diretto (0172) sul database: chi può che cosa, il link che non parte mai da «Modifica», l'invito diretto che non dice niente di nessun indirizzo.
-- Persone e concerti inventati.  M titolare (in prova) · A collaboratrice (NON in prova) · B un'altra · X estraneo · O altro titolare
\set ON_ERROR_STOP 1
create schema t; grant usage on schema t to anon, authenticated, service_role;
create function t.come(p_ruolo text, p_uid uuid, p_sql text, p_oauth boolean default false) returns jsonb language plpgsql as $$
declare r jsonb; e text;
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_uid::text, ''), true);
  perform set_config('request.jwt.claims', (case when p_oauth then '{"client_id":"app","role":"authenticated"}' else '{"role":"authenticated"}' end), true);
  execute format('set local role %I', p_ruolo);
  begin execute p_sql into r; exception when others then e := sqlstate; end;
  reset role;
  perform set_config('request.jwt.claim.sub', '', true);
  return case when e is not null then jsonb_build_object('sqlstate', e) else r end;
end $$;
create function t.u(p uuid, p_sql text) returns jsonb language sql as $$ select t.come('authenticated', p, p_sql) $$;
create function t.srv(p_sql text) returns jsonb language sql as $$ select t.come('service_role', null, p_sql) $$;
create function t.ok(r jsonb, nota text) returns jsonb language plpgsql as $$ begin assert r ->> 'ok' = 'true', nota || ': ' || coalesce(r::text, 'null'); return r; end $$;
create function t.err(r jsonb, atteso text, nota text) returns void language plpgsql as $$ begin assert r ->> 'errore' = atteso, nota || ': ' || coalesce(r::text, 'null'); end $$;
create function t.p(p_n text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-000000000d' || p_n)::uuid $$;
create function t.pr(p_n text) returns uuid language sql immutable as $$ select ('40000000-0000-0000-0000-000000000d' || p_n)::uuid $$;
create function t.i(p_n text) returns uuid language sql immutable as $$ select ('50000000-0000-0000-0000-000000000d' || p_n)::uuid $$;
create function t.imp(p_n text) returns text language sql immutable as $$ select md5(p_n) || md5(p_n) $$;
create function t.riga(p_id uuid) returns public.stageplot_condivisi language sql as $$ select * from public.stageplot_condivisi where id = p_id $$;
create function t.crea(p_prog uuid, p_id uuid, p_liv text) returns jsonb language sql as $$
  select t.srv(format('select public.cnd_link_crea(%L, %L, %L, %L, %L, %L, %L)', t.p('11'), p_prog, p_id, '{palco,orari,pasti}', 'Nome dato', t.imp(p_id::text), p_liv)) $$;
create function t.accetta(p_id uuid, p_uid uuid) returns jsonb language sql as $$ select t.srv(format('select public.cnd_link_accetta(%L, %L)', t.imp(p_id::text), p_uid)) $$;
create function t.liv(p_uid uuid, p_id uuid, p_liv text) returns jsonb language sql as $$ select t.u(p_uid, format('select public.cnd_livello(%L, %L)', p_id, p_liv)) $$;
create function t.membro(p_uid uuid, p_prog uuid) returns boolean language sql as $$ select public.cnd_membro(p_uid, p_prog) $$;
create function t.lavorato(p_prog uuid, p_uid uuid default t.p('11')) returns jsonb language sql as $$ select t.u(p_uid, format('select public.cnd_lavorato(%L)', p_prog)) $$;
create function t.diretto(p_prog uuid, p_persona uuid, p_liv text, p_uid uuid default t.p('11')) returns jsonb language sql as $$
  select t.u(p_uid, format('select public.cnd_diretto(%L, %L, %L, %L)', p_prog, p_persona, '{palco,orari}', p_liv)) $$;

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  (t.p('11'), 'marta@esempio.test', now(), '{"full_name":"Marta Prova"}'),
  (t.p('22'), 'anna@esempio.test', now(), '{"full_name":"Anna Prova"}'),
  (t.p('33'), 'bruno@esempio.test', now(), '{"full_name":"Bruno Prova"}'),
  (t.p('44'), 'estraneo@esempio.test', now(), null),
  (t.p('55'), 'altra@esempio.test', now(), null);
insert into public.stageplot_condivisi_prova (user_id) values (t.p('11')), (t.p('55'));
insert into public.mcp_impostazioni (chiave, valore) values ('condivisi', 2) on conflict (chiave) do update set valore = 2;
update public.mcp_impostazioni set valore = 2 where chiave = 'condivisi_proposte';
insert into public.stageplot_projects (id, user_id, title, data)
  select t.pr(n), t.p(u), 'Serata di prova ' || n,
         '{"_doc":1,"active":"V1","variants":[{"id":"V1","name":"Versione 1","state":{"versione":2,"evDate":"2027-05-10","evTime":"21:00","luogo":"Teatro Prova","items":[]}}]}'::jsonb
    from (values ('01','11'), ('02','11'), ('03','11'), ('04','11'), ('05','11'), ('06','11'), ('07','11'), ('10','11'), ('08','55')) x(n, u);

-- 1. chi chiama che cosa
do $$ begin
  assert has_function_privilege('authenticated', 'public.cnd_livello(uuid,text)', 'execute') and has_function_privilege('authenticated', 'public.cnd_diretto(uuid,uuid,text[],text)', 'execute')
     and has_function_privilege('authenticated', 'public.cnd_lavorato(uuid)', 'execute'), 'il titolare non può chiamare le porte';
  assert not has_function_privilege('authenticated', 'public.cnd_lavorato_di(uuid)', 'execute') and not has_function_privilege('service_role', 'public.cnd_lavorato_di(uuid)', 'execute'), 'la funzione interna è aperta';
  assert not has_function_privilege('authenticated', 'public.cnd_link_crea(uuid,uuid,uuid,text[],text,text,text)', 'execute') and not has_function_privilege('anon', 'public.cnd_link_crea(uuid,uuid,uuid,text[],text,text,text)', 'execute')
     and has_function_privilege('service_role', 'public.cnd_link_crea(uuid,uuid,uuid,text[],text,text,text)', 'execute'), 'cnd_link_crea: permessi';
  assert not has_function_privilege('anon', 'public.cnd_livello(uuid,text)', 'execute') and not has_function_privilege('anon', 'public.cnd_diretto(uuid,uuid,text[],text)', 'execute'), 'anon può';
  assert t.come('authenticated', t.p('11'), format('select public.cnd_lavorato(%L)', t.pr('01')), true) ->> 'sqlstate' = 'PT403', 'token di un''app esterna passato';
  assert t.come('authenticated', t.p('11'), format('select public.cnd_livello(%L, %L)', t.i('01'), 'modifica'), true) ->> 'sqlstate' = 'PT403', 'token di un''app esterna passato';
end $$;

-- 2. il link: «Propone» vale dall'accettazione, «Modifica» aspetta la conferma
do $$ begin
  perform t.err(t.crea(t.pr('01'), t.i('09'), 'padrone'), 'dati_non_validi', 'livello inventato');
  perform t.ok(t.crea(t.pr('01'), t.i('01'), 'modifica'), 'link con modifica');
  assert (t.riga(t.i('01'))).livello = 'propone' and (t.riga(t.i('01'))).chiede_modifica and not (t.riga(t.i('01'))).auto_accetta, 'link: parte da Modifica';
  assert t.srv(format('select public.cnd_link_guarda(%L)', t.imp(t.i('01')::text))) ->> 'livello' = 'propone', 'la pagina del link non dice che si potrà proporre';
  -- finché nessuno è entrato «Modifica» non si accende, in nessun modo
  perform t.ok(t.liv(t.p('11'), t.i('01'), 'modifica'), 'modifica in attesa');
  assert not (t.riga(t.i('01'))).auto_accetta and (t.riga(t.i('01'))).chiede_modifica, 'modifica diretta da un link in attesa';
  perform t.err(t.u(t.p('11'), format('select public.prp_interruttore(%L, true)', t.i('01'))), 'non_collaboratore', 'interruttore su un link in attesa');
  begin
    update public.stageplot_condivisi set auto_accetta = true where id = t.i('01');
    raise exception 'ROSSA: il vincolo lascia passare Modifica su un link in attesa';
  exception when check_violation then null; end;
  perform t.ok(t.accetta(t.i('01'), t.p('22')), 'Anna entra col link');
  assert (t.riga(t.i('01'))).livello = 'propone' and not (t.riga(t.i('01'))).auto_accetta and (t.riga(t.i('01'))).chiede_modifica, 'appena entrata: solo Propone';
  -- un link entrato senza conferma non ha Modifica nemmeno forzando la riga
  begin
    update public.stageplot_condivisi set auto_accetta = true where id = t.i('01');
    raise exception 'ROSSA: Modifica senza conferma su un link';
  exception when check_violation then null; end;
end $$;
do $$ declare r jsonb; v jsonb; begin
  r := t.ok(t.u(t.p('11'), format('select public.prp_elenco(%L)', t.pr('01'))), 'elenco');
  assert jsonb_array_length(r -> 'da_confermare') = 1 and r -> 'da_confermare' -> 0 ->> 'email' = 'anna@esempio.test', 'la conferma non dice l''indirizzo vero: ' || r::text;
  r := t.ok(t.u(t.p('11'), format('select public.cnd_chi(%L)', t.pr('01'))), 'chi');
  assert r -> 'condivisi' -> 0 ->> 'chiede_modifica' = 'true' and r -> 'condivisi' -> 0 ->> 'auto' = 'false', 'cnd_chi: livello: ' || r::text;
  -- un altro non conferma
  perform t.err(t.liv(t.p('22'), t.i('01'), 'modifica'), 'non_trovato', 'la collaboratrice si dà Modifica da sé');
  perform t.err(t.liv(t.p('55'), t.i('01'), 'modifica'), 'non_trovato', 'un altro titolare');
  perform t.ok(t.liv(t.p('11'), t.i('01'), 'modifica'), 'conferma');
  assert (t.riga(t.i('01'))).auto_accetta and (t.riga(t.i('01'))).modifica_confermata and not (t.riga(t.i('01'))).chiede_modifica, 'confermata';
  assert jsonb_array_length(t.u(t.p('11'), format('select public.prp_elenco(%L)', t.pr('01'))) -> 'da_confermare') = 0, 'resta da confermare';
  v := t.u(t.p('22'), 'select public.cnd_miei()');
  assert v -> 'concerti' -> 0 ->> 'puo' = 'modifica' and v -> 'concerti' -> 0 ->> 'livello' = 'propone', 'chi collabora non lo sa: ' || v::text;
  assert t.srv(format('select public.prp_mie(%L, %L)', t.p('22'), t.pr('01'))) ->> 'subito' = 'true', 'prp_mie: subito';
  -- giù di livello: tutto si spegne
  perform t.ok(t.liv(t.p('11'), t.i('01'), 'propone'), 'torna a propone');
  assert not (t.riga(t.i('01'))).auto_accetta and not (t.riga(t.i('01'))).modifica_confermata, 'resta Modifica';
  assert not (t.srv(format('select public.prp_mie(%L, %L)', t.p('22'), t.pr('01'))) ? 'subito'), 'subito resta';
  perform t.ok(t.liv(t.p('11'), t.i('01'), 'modifica'), 'ancora');
  perform t.ok(t.liv(t.p('11'), t.i('01'), 'guarda'), 'solo guardare');
  assert (t.riga(t.i('01'))).livello = 'guarda' and not (t.riga(t.i('01'))).auto_accetta and not (t.riga(t.i('01'))).chiede_modifica, 'guarda non spegne';
  perform t.err(t.liv(t.p('11'), t.i('01'), 'boss'), 'dati_non_validi', 'livello inventato');
end $$;

-- 3. «Hai già lavorato con» e l'invito diretto
do $$ declare r jsonb; v jsonb; id uuid; begin
  -- Anna è dentro nel concerto 01: non si ripropone lì, si ripropone negli altri
  assert jsonb_array_length(t.lavorato(t.pr('01')) -> 'persone') = 0, 'già dentro, riproposta';
  r := t.lavorato(t.pr('02'));
  assert jsonb_array_length(r -> 'persone') = 1 and r -> 'persone' -> 0 ->> 'email' = 'anna@esempio.test' and r -> 'persone' -> 0 ->> 'nome' = 'Nome dato', 'lavorato: ' || r::text;
  id := (r -> 'persone' -> 0 ->> 'id')::uuid;
  assert jsonb_array_length(t.lavorato(t.pr('08'), t.p('55')) -> 'persone') = 0, 'un altro titolare vede le persone di Marta';
  perform t.err(t.lavorato(t.pr('02'), t.p('55')), 'non_trovato', 'concerto di un altro');
  -- a un indirizzo qualsiasi non si arriva: si passa un id di riga, e ciò che non va ha sempre la stessa risposta
  perform t.err(t.diretto(t.pr('02'), gen_random_uuid(), 'guarda'), 'non_trovato', 'id inventato');
  perform t.err(t.diretto(t.pr('08'), id, 'guarda', t.p('55')), 'non_trovato', 'la riga di un altro titolare');
  perform t.err(t.diretto(t.pr('08'), id, 'guarda'), 'non_trovato', 'concerto di un altro');
  perform t.err(t.diretto(t.pr('02'), id, 'boss'), 'dati_non_validi', 'livello inventato');
  r := t.ok(t.diretto(t.pr('02'), id, 'modifica'), 'invito diretto con Modifica');
  assert (t.riga((r ->> 'id')::uuid)).auto_accetta and (t.riga((r ->> 'id')::uuid)).destinatario = t.p('22') and (t.riga((r ->> 'id')::uuid)).email = 'anna@esempio.test', 'riga diretta';
  perform t.err(t.diretto(t.pr('02'), id, 'guarda'), 'gia_invitato', 'due volte');
  assert jsonb_array_length(t.lavorato(t.pr('02')) -> 'persone') = 0, 'già invitata, riproposta';
  -- non ancora accettato: non vede niente; vede l'invito con la finestra
  assert not t.membro(t.p('22'), t.pr('02')), 'dentro senza accettare';
  v := t.u(t.p('22'), 'select public.cnd_miei()');
  assert v -> 'inviti' -> 0 ->> 'finestra' = 'true' and v -> 'inviti' -> 0 ->> 'puo' = 'modifica', 'finestra: ' || v::text;
  perform t.ok(t.u(t.p('22'), format('select public.cnd_rispondi(%L, true)', r ->> 'id')), 'Anna accetta');
  -- con Modifica vale subito, e per lei (non in prova) basta che sia abilitata Marta
  assert t.membro(t.p('22'), t.pr('02')), 'invito diretto: resta fuori';
  assert (t.riga((r ->> 'id')::uuid)).auto_accetta, 'Modifica persa accettando';
  assert t.srv(format('select public.prp_mie(%L, %L)', t.p('22'), t.pr('02'))) ->> 'subito' = 'true', 'subito, diretto';
end $$;

-- 3b. per indirizzo resta com'era: chi non è in prova non può accettare
do $$ declare r jsonb; begin
  insert into public.stageplot_condivisi_prova (user_id) values (t.p('44'));
  r := t.ok(t.u(t.p('11'), format('select public.cnd_invita(%L, %L, %L, %L)', t.pr('06'), 'estraneo@esempio.test', 'guarda', '{orari}')), 'per indirizzo');
  delete from public.stageplot_condivisi_prova where user_id = t.p('44');   -- non è più in prova
  assert t.u(t.p('44'), format('select public.cnd_rispondi(%L, true)', coalesce(r ->> 'id', (select id::text from public.stageplot_condivisi where email = 'estraneo@esempio.test')))) ->> 'ok' = 'false', 'fuori prova, invito per indirizzo accettato: ' || r::text;
  update public.stageplot_condivisi set stato = 'tolto', chiuso_il = now() where email = 'estraneo@esempio.test';
end $$;

-- 4. chi è tolto perde tutto subito; chi è uscito o ha detto no non si ripropone
do $$ declare r jsonb; id uuid; riga uuid; begin
  select c.id into riga from public.stageplot_condivisi c where c.project_id = t.pr('02') and c.user_id = t.p('22');
  perform t.ok(t.u(t.p('11'), format('select public.cnd_togli(%L)', riga)), 'Marta toglie');
  assert not (t.riga(riga)).auto_accetta and (t.riga(riga)).destinatario is null and not t.membro(t.p('22'), t.pr('02')), 'tolta, resta qualcosa';
  assert t.srv(format('select public.prp_mie(%L, %L)', t.p('22'), t.pr('02'))) ->> 'errore' = 'non_trovato', 'tolta, legge ancora le proposte';
  -- tolta da un concerto, si può rinvitare
  assert jsonb_array_length(t.lavorato(t.pr('02')) -> 'persone') = 1, 'tolta, non si ripropone';
  -- Bruno entra e poi esce
  perform t.ok(t.crea(t.pr('03'), t.i('03'), 'guarda'), 'link a Bruno'); perform t.ok(t.accetta(t.i('03'), t.p('33')), 'Bruno entra');
  id := (select (x ->> 'id')::uuid from jsonb_array_elements(t.lavorato(t.pr('04')) -> 'persone') x where x ->> 'email' = 'bruno@esempio.test');
  assert id is not null, 'Bruno manca';
  perform t.ok(t.u(t.p('33'), format('select public.cnd_esci(%L)', t.pr('03'))), 'Bruno esce');
  assert not exists (select 1 from jsonb_array_elements(t.lavorato(t.pr('04')) -> 'persone') x where x ->> 'email' = 'bruno@esempio.test'), 'uscito, riproposto';
  perform t.err(t.diretto(t.pr('04'), id, 'guarda'), 'non_trovato', 'invito diretto a chi è uscito');
end $$;
do $$ declare id uuid; riga jsonb; begin
  -- Anna dice «no»: fuori dall'elenco
  id := (select (x ->> 'id')::uuid from jsonb_array_elements(t.lavorato(t.pr('04')) -> 'persone') x where x ->> 'email' = 'anna@esempio.test');
  riga := t.ok(t.diretto(t.pr('04'), id, 'propone'), 'invito che rifiuterà');
  perform t.ok(t.u(t.p('22'), format('select public.cnd_rispondi(%L, false)', riga ->> 'id')), 'Anna rifiuta');
  assert not exists (select 1 from jsonb_array_elements(t.lavorato(t.pr('06')) -> 'persone') x where x ->> 'email' = 'anna@esempio.test'), 'ha detto no, riproposta';
  perform t.err(t.diretto(t.pr('06'), id, 'guarda'), 'non_trovato', 'invito diretto a chi ha detto no');
end $$;

-- 5. a interruttore spento: le porte nuove dicono «spento», le vecchie rispondono come prima
do $$ declare r jsonb; v jsonb; begin
  perform t.ok(t.crea(t.pr('06'), t.i('06'), 'guarda'), 'link prima di spegnere');
  perform t.ok(t.accetta(t.i('06'), t.p('22')), 'Anna entra ancora');
  perform t.ok(t.diretto(t.pr('07'), (select (x ->> 'id')::uuid from jsonb_array_elements(t.lavorato(t.pr('07')) -> 'persone') x where x ->> 'email' = 'anna@esempio.test'), 'propone'), 'invito che resta in attesa');
  update public.mcp_impostazioni set valore = 0 where chiave = 'condivisi_proposte';
  perform t.err(t.liv(t.p('11'), t.i('06'), 'modifica'), 'spento', 'livello a spento');
  perform t.err(t.lavorato(t.pr('07')), 'spento', 'lavorato a spento');
  perform t.err(t.diretto(t.pr('07'), t.i('06'), 'guarda'), 'spento', 'diretto a spento');
  perform t.err(t.crea(t.pr('07'), t.i('07'), 'propone'), 'condivisi_spenti', 'link con un livello a spento');
  assert not exists (select 1 from public.stageplot_condivisi where id = t.i('07')), 'il link rifiutato è stato creato lo stesso';
  r := t.ok(t.u(t.p('11'), format('select public.cnd_chi(%L)', t.pr('06'))), 'chi a spento');
  assert not (r -> 'condivisi' -> 0 ?| array['auto','chiede_modifica','diretto']), 'cnd_chi a spento ha voci nuove: ' || r::text;
  v := t.u(t.p('22'), 'select public.cnd_miei()');
  assert jsonb_array_length(v -> 'inviti') = 1, 'l''invito in attesa manca a spento';
  assert not (v ? 'proposte') and not exists (select 1 from jsonb_array_elements((v -> 'inviti') || (v -> 'concerti')) x where x ?| array['puo','finestra']), 'cnd_miei a spento: ' || v::text;
  update public.mcp_impostazioni set valore = 2 where chiave = 'condivisi_proposte';
end $$;
-- lasciati per il ritorno: un link che propone (entrato) e un invito diretto aperto
do $$ begin
  perform t.ok(t.crea(t.pr('07'), t.i('08'), 'propone'), 'link che propone');
  perform t.ok(t.accetta(t.i('08'), t.p('33')), 'Bruno rientra');
end $$;
-- 2b. «solo guardare» scelto dalla modifica della riga (la porta di prima) spegne tutto lo stesso
do $$ begin
  perform t.ok(t.crea(t.pr('05'), t.i('0a'), 'modifica'), 'secondo link');
  perform t.ok(t.accetta(t.i('0a'), t.p('33')), 'Bruno entra');
  perform t.ok(t.liv(t.p('11'), t.i('0a'), 'modifica'), 'confermato');
  perform t.ok(t.u(t.p('11'), format('select public.cnd_cambia(%L, %L, %L)', t.i('0a'), 'guarda', '{palco,orari}')), 'riga: solo guardare');
  assert not (t.riga(t.i('0a'))).auto_accetta and not (t.riga(t.i('0a'))).modifica_confermata and not (t.riga(t.i('0a'))).chiede_modifica, 'solo guardare: resta un pezzo di Modifica';
  perform t.ok(t.u(t.p('11'), format('select public.cnd_togli(%L)', t.i('0a'))), 'via Bruno');
end $$;

-- 6. «non scrivermi più», indirizzo non confermato, tetto dei 20, e l'invito diretto accettato da un altro account con lo stesso indirizzo
do $$ declare id uuid; r jsonb; begin
  id := (select (x ->> 'id')::uuid from jsonb_array_elements(t.lavorato(t.pr('10')) -> 'persone') x where x ->> 'email' = 'bruno@esempio.test');
  assert id is not null, 'Bruno manca nel concerto 10';
  insert into public.stageplot_mail_no (impronta, titolare, perche) values (public.cnd_impronta_mail('bruno@esempio.test'), t.p('11'), 'basta');
  assert not exists (select 1 from jsonb_array_elements(t.lavorato(t.pr('10')) -> 'persone') x where x ->> 'email' = 'bruno@esempio.test'), 'ha detto «non scrivermi», riproposto';
  perform t.err(t.diretto(t.pr('10'), id, 'guarda'), 'non_trovato', 'invito a chi ha detto «non scrivermi»');
  delete from public.stageplot_mail_no;
  update auth.users set email_confirmed_at = null where auth.users.id = t.p('33');
  perform t.err(t.diretto(t.pr('10'), id, 'guarda'), 'non_trovato', 'indirizzo non confermato');
  update auth.users set email_confirmed_at = now() where auth.users.id = t.p('33');
  insert into public.stageplot_condivisi (project_id, email, livello, parti, ancora_gruppo)
    select t.pr('10'), 'pieno' || n || '@esempio.test', 'guarda', '{orari}', '' from generate_series(1, 20) n;
  perform t.err(t.diretto(t.pr('10'), id, 'guarda'), 'troppi', 'tetto dei 20');
  delete from public.stageplot_condivisi where project_id = t.pr('10');
  r := t.ok(t.diretto(t.pr('10'), id, 'modifica'), 'diretto a Bruno');
  -- l'indirizzo passa a un account nuovo: può accettare (è in prova), ma non parte da «Modifica»
  update auth.users set email = 'vecchio@esempio.test' where auth.users.id = t.p('33');
  insert into auth.users (id, email, email_confirmed_at) values (t.p('66'), 'bruno@esempio.test', now());
  insert into public.stageplot_condivisi_prova (user_id) values (t.p('66'));
  perform t.ok(t.u(t.p('66'), format('select public.cnd_rispondi(%L, true)', r ->> 'id')), 'il nuovo account accetta');
  assert not (t.riga((r ->> 'id')::uuid)).auto_accetta and (t.riga((r ->> 'id')::uuid)).destinatario is null, 'un altro account eredita «Modifica»';
end $$;
