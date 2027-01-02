-- L'invito con link (0169) sul database: chi può chiamare che cosa, il giro completo, i rifiuti, i tetti. Persone e luoghi inventati.
\set ON_ERROR_STOP 1
create schema t; grant usage on schema t to anon, authenticated, service_role;
-- chiama come un utente vero: ruolo del database + JWT. Un errore torna come {"sqlstate": …}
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
create function t.err(r jsonb, atteso text, nota text) returns void language plpgsql as $$ begin assert r ->> 'errore' = atteso, nota || ': ' || coalesce(r::text, 'null'); end $$;
create function t.ok(r jsonb, nota text) returns jsonb language plpgsql as $$ begin assert r ->> 'ok' = 'true', nota || ': ' || coalesce(r::text, 'null'); return r; end $$;
-- A titolare (in prova) · B collaboratore (NON in prova) · C un altro · D indirizzo non confermato · E titolare non abilitato
create function t.p(p_n text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-000000000c' || p_n)::uuid $$;
create function t.pr(p_n text) returns uuid language sql immutable as $$ select ('40000000-0000-0000-0000-000000000c' || p_n)::uuid $$;
create function t.imp(p_c text) returns text language sql immutable as $$ select repeat(p_c, 64) $$;
create function t.crea(p_uid uuid, p_prog uuid, p_id uuid, p_parti text, p_nome text, p_imp text) returns jsonb language sql as $$
  select t.srv(format('select public.cnd_link_crea(%L, %L, %L, %L, %L, %L)', p_uid, p_prog, p_id, p_parti, p_nome, p_imp)) $$;
create function t.guarda(p_imp text, p_uid uuid default null) returns jsonb language sql as $$ select t.srv(format('select public.cnd_link_guarda(%L, %L)', p_imp, p_uid)) $$;
create function t.accetta(p_imp text, p_uid uuid) returns jsonb language sql as $$ select t.srv(format('select public.cnd_link_accetta(%L, %L)', p_imp, p_uid)) $$;
create function t.copia(p_uid uuid, p_id uuid) returns jsonb language sql as $$ select t.srv(format('select public.cnd_link_copia(%L, %L)', p_uid, p_id)) $$;
create function t.riga(p_id uuid) returns public.stageplot_condivisi language sql as $$ select * from public.stageplot_condivisi where id = p_id $$;
create function t.i(p_n text) returns uuid language sql immutable as $$ select ('50000000-0000-0000-0000-000000000c' || p_n)::uuid $$;

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  (t.p('11'), 'marta@esempio.test', now(), '{"full_name":"Marta Prova"}'),
  (t.p('22'), 'Anna.Prova@Esempio.test', now(), '{"full_name":"Anna Prova"}'),
  (t.p('33'), 'carlo@esempio.test', now(), null),
  (t.p('44'), 'nonconf@esempio.test', null, null),
  (t.p('55'), 'fuori@esempio.test', now(), null),
  (t.p('66'), 'sesto@esempio.test', now(), null);
insert into public.stageplot_condivisi_prova (user_id) values (t.p('11'));
insert into public.mcp_impostazioni (chiave, valore) values ('condivisi', 2) on conflict (chiave) do update set valore = 2;
insert into public.stageplot_projects (id, user_id, title, data)
  select t.pr(n), t.p(u), 'Serata di prova ' || n,
         '{"_doc":1,"active":"V2","variants":[{"id":"V1","name":"Versione 1","state":{"evDate":"2027-05-10"}},{"id":"V2","name":"Versione 2","state":{"versione":2,"evDate":"2027-05-10","evTime":"21:00","luogo":"Teatro Prova","items":[]}}]}'::jsonb
    from (values ('01', '11'), ('02', '11'), ('03', '11'), ('04', '55'), ('05', '11'), ('06', '11'), ('07', '11'), ('09', '11')) x(n, u);
update public.stageplot_projects set deleted_at = now() where id = t.pr('05');

-- ── permessi e vincoli
do $$ declare r record; n int := 0; begin
  for r in select p.oid, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'cnd\_link\_%' loop
    n := n + 1;
    assert not has_function_privilege('anon', r.oid, 'execute') and not has_function_privilege('authenticated', r.oid, 'execute'), 'aperta al browser: ' || r.proname;
    assert has_function_privilege('service_role', r.oid, 'execute'), 'chiusa al servizio: ' || r.proname;
    assert (select prosecdef and proconfig @> array['search_path=""'] from pg_proc where oid = r.oid), 'senza definer o search_path: ' || r.proname;
  end loop;
  assert n = 4, 'porte del link: ' || n;
  assert not has_table_privilege('authenticated', 'public.stageplot_condivisi', 'select,insert,update,delete') and not has_table_privilege('anon', 'public.stageplot_condivisi', 'select'), 'tabella raggiungibile';
end $$;

-- ── creare
do $$ declare A uuid := t.p('11'); P uuid := t.pr('01'); r jsonb; c public.stageplot_condivisi; begin
  r := t.ok(t.crea(A, P, t.i('01'), '{scaletta,palco,orari,palco}', 'Anna', t.imp('1')), 'crea');
  assert r -> 'parti' = '["palco","orari","scaletta"]' and r ->> 'nome' = 'Anna', 'risposta: ' || r::text;
  assert (r ->> 'scade_il')::timestamptz between now() + interval '7 days' - interval '1 minute' and now() + interval '7 days' + interval '1 minute', 'sette giorni';
  c := t.riga(t.i('01'));
  assert c.link and c.stato = 'invitato' and c.livello = 'guarda' and c.email is null and c.user_id is null and c.etichetta = 'Anna' and c.codice_impronta = t.imp('1') and c.ancora = 'V2', 'riga: ' || to_jsonb(c)::text;
  assert (select count(*) from public.stageplot_condivisi_eventi e where e.condiviso_id = c.id and e.cosa = 'invitato' and e.chi = A) = 1, 'registro';
  perform t.err(t.crea(t.p('33'), P, t.i('91'), '{orari}', null, t.imp('e')), 'non_trovato', 'non è il suo concerto');
  perform t.err(t.crea(A, t.pr('05'), t.i('91'), '{orari}', null, t.imp('e')), 'non_trovato', 'nel cestino');
  perform t.err(t.crea(t.p('55'), t.pr('04'), t.i('91'), '{orari}', null, t.imp('e')), 'condivisi_spenti', 'titolare non abilitato');
  perform t.err(t.crea(A, P, t.i('91'), '{nomi,note}', null, t.imp('e')), 'dati_non_validi', 'solo nomi e note');
  perform t.err(t.crea(A, P, t.i('91'), '{telefoni}', null, t.imp('e')), 'dati_non_validi', 'parte inventata');
  perform t.err(t.crea(A, P, t.i('91'), '{orari}', null, 'abc'), 'dati_non_validi', 'impronta storta');
  perform t.err(t.crea(A, P, t.i('91'), '{orari}', repeat('n', 61), t.imp('e')), 'dati_non_validi', 'nome lungo');
  perform t.err(t.srv(format('select public.cnd_link_crea(null, %L, %L, %L, null, %L)', P, t.i('91'), '{orari}', t.imp('e'))), 'non_autenticato', 'senza utente');
  assert (select count(*) from public.stageplot_condivisi where project_id in (P, t.pr('05'), t.pr('04'))) = 1, 'i rifiuti non lasciano righe';
  assert t.crea(A, P, t.i('92'), '{orari}', null, t.imp('1')) ->> 'sqlstate' = '23505', 'due inviti con lo stesso codice: no';
end $$;

-- ── copiare di nuovo
do $$ declare A uuid := t.p('11'); r jsonb; begin
  r := t.ok(t.copia(A, t.i('01')), 'copia');
  assert r ->> 'impronta' = t.imp('1') and r -> 'parti' = '["palco","orari","scaletta"]' and r ->> 'nome' = 'Anna' and r ? 'scade_il', 'copia: ' || r::text;
  perform t.err(t.copia(t.p('33'), t.i('01')), 'non_trovato', 'non è il titolare');
  perform t.err(t.copia(A, t.i('99')), 'non_trovato', 'invito che non c''è');
end $$;

-- ── guardare: prima dell'accesso niente concerto né persone
do $$ declare r jsonb; begin
  r := t.guarda(t.imp('1'));
  assert r = '{"ok":true,"stato":"aperto","parti":["palco","orari","scaletta"]}', 'aperto: ' || r::text;
  r := t.guarda(t.imp('1'), t.p('22'));
  assert r ->> 'stato' = 'aperto' and not r ? 'progetto', 'aperto, da dentro: ' || r::text;
  r := t.guarda(t.imp('1'), t.p('11'));
  assert r ->> 'stato' = 'tuo' and r ->> 'progetto' = t.pr('01')::text, 'tuo: ' || r::text;
  perform t.err(t.guarda(t.imp('f')), 'non_valido', 'codice inventato');
end $$;

-- ── accettare: chi non è in prova entra, se è abilitato il titolare; e legge solo quel concerto
do $$ declare A uuid := t.p('11'); B uuid := t.p('22'); P uuid := t.pr('01'); r jsonb; c public.stageplot_condivisi; begin
  perform t.err(t.accetta(t.imp('1'), A), 'tuo', 'il titolare non accetta il proprio');
  perform t.err(t.accetta(t.imp('1'), t.p('44')), 'email', 'indirizzo non confermato');
  perform t.err(t.accetta(t.imp('f'), B), 'non_valido', 'codice inventato');
  perform t.err(t.srv(format('select public.cnd_link_accetta(%L, null)', t.imp('1'))), 'non_autenticato', 'senza utente');
  assert (t.riga(t.i('01'))).stato = 'invitato', 'i rifiuti non consumano';
  assert not public.cnd_membro(B, P), 'prima non è dentro';
  r := t.ok(t.accetta(t.imp('1'), B), 'accetta');
  assert r ->> 'progetto' = P::text, 'progetto';
  c := t.riga(t.i('01'));
  assert c.stato = 'attivo' and c.user_id = B and c.email = 'anna.prova@esempio.test' and c.risposto_il is not null and c.livello = 'guarda' and c.versione = 2, 'riga: ' || to_jsonb(c)::text;
  assert (select count(*) from public.stageplot_condivisi_eventi e where e.condiviso_id = c.id and e.cosa = 'accettato' and e.chi = B) = 1, 'registro';
  assert public.cnd_membro(B, P) and not public.cnd_membro(B, t.pr('02')), 'dentro quel concerto, non negli altri';
  r := public.cnd_dati(B, P);
  assert r ->> 'ok' = 'true' and r -> 'parti' = '["palco","orari","scaletta"]' and r ->> 'livello' = 'guarda', 'legge: ' || left(r::text, 300);
  perform t.err(public.cnd_dati(B, t.pr('02')), 'non_trovato', 'un altro concerto del titolare');
  r := public.cnd_miei_per(B);
  assert r ->> 'attivo' = 'false' and jsonb_array_length(r -> 'concerti') = 1 and r #>> '{concerti,0,id}' = P::text, 'condivisi con me, senza i comandi del titolare: ' || r::text;
  -- né invitare né altro: sul concerto altrui e sui propri
  perform t.err(t.crea(B, P, t.i('91'), '{orari}', null, t.imp('e')), 'non_trovato', 'chi guarda non crea inviti');
  perform t.err(t.u(B, format('select public.cnd_invita(%L, %L, %L, %L)', P, 'x@esempio.test', 'guarda', '{orari}')), 'non_trovato', 'né per indirizzo');
  insert into public.stageplot_projects (id, user_id, title, data) values (t.pr('22'), B, 'Di Anna', '{"_doc":1,"active":"V1","variants":[{"id":"V1","name":"Versione 1","state":{}}]}');
  perform t.err(t.crea(B, t.pr('22'), t.i('91'), '{orari}', null, t.imp('e')), 'condivisi_spenti', 'sui suoi resta spenta');
  -- ripetere non cambia niente; per gli altri il link è finito
  r := t.ok(t.accetta(t.imp('1'), B), 'di nuovo, la stessa persona');
  assert (t.riga(t.i('01'))).versione = 2, 'non ha riscritto';
  perform t.err(t.accetta(t.imp('1'), t.p('33')), 'usato', 'un''altra persona');
  assert t.guarda(t.imp('1')) = '{"ok":true,"stato":"usato"}', 'senza accesso: ' || t.guarda(t.imp('1'))::text;
  assert t.guarda(t.imp('1'), t.p('33')) ->> 'stato' = 'usato' and not t.guarda(t.imp('1'), t.p('33')) ? 'progetto', 'a un altro niente concerto';
  r := t.guarda(t.imp('1'), B);
  assert r ->> 'stato' = 'dentro' and r ->> 'progetto' = P::text, 'il suo: ' || r::text;
  perform t.err(t.copia(A, t.i('01')), 'non_trovato', 'accettato: non si ricopia');
end $$;

-- ── per indirizzo resta com'era: in prova deve essere abilitato anche chi guarda (il link non allarga gli altri inviti)
do $$ declare A uuid := t.p('11'); C uuid := t.p('33'); P uuid := t.pr('06'); r jsonb; begin
  update public.mcp_impostazioni set valore = 1 where chiave = 'condivisi';
  r := t.ok(t.u(A, format('select public.cnd_invita(%L, %L, %L, %L)', P, 'carlo@esempio.test', 'guarda', '{orari}')), 'per indirizzo');
  perform t.ok(t.u(C, format('select public.cnd_rispondi(%L, true)', r ->> 'id')), 'accetta');
  assert public.cnd_membro(C, P), 'acceso per tutti: dentro';
  update public.mcp_impostazioni set valore = 2 where chiave = 'condivisi';
  assert not public.cnd_membro(C, P), 'in prova, per indirizzo, chi guarda non abilitato resta fuori';
  delete from public.stageplot_condivisi where project_id = P;
  delete from public.stageplot_condivisi_eventi where chi = A;
end $$;

-- ── il titolare vede chi è entrato
do $$ declare A uuid := t.p('11'); P uuid := t.pr('01'); r jsonb; x jsonb; begin
  perform t.ok(t.crea(A, P, t.i('02'), '{orari,logistica}', 'Luca', t.imp('2')), 'secondo invito');
  r := t.ok(t.u(A, format('select public.cnd_chi(%L)', P)), 'chi');
  assert r ->> 'link' = 'true', 'il sito sa che c''è il link';
  select y into x from jsonb_array_elements(r -> 'condivisi') y where y ->> 'id' = t.i('01')::text;
  assert x ->> 'link' = 'true' and x ->> 'etichetta' = 'Anna' and x ->> 'email' = 'anna.prova@esempio.test' and x ->> 'nome' = 'Anna Prova' and x ->> 'stato' = 'attivo' and x ->> 'risposto_il' is not null and not x ? 'codice_impronta', 'entrata: ' || x::text;
  select y into x from jsonb_array_elements(r -> 'condivisi') y where y ->> 'id' = t.i('02')::text;
  assert x ->> 'link' = 'true' and x ->> 'etichetta' = 'Luca' and x -> 'email' = 'null' and x -> 'nome' = 'null' and x ->> 'stato' = 'invitato' and x ->> 'scade_il' is not null, 'in attesa: ' || x::text;
  assert position(t.imp('2') in r::text) = 0, 'l''impronta non esce';
  -- l'etichetta è del titolare: a chi guarda non arriva
  assert position('Luca' in public.cnd_dati(t.p('22'), P)::text) = 0 and position('Luca' in public.cnd_miei_per(t.p('22'))::text) = 0, 'etichetta fuori';
  -- l'app: in attesa non c'è, chi è entrato ha un nome
  r := public.app_concerto(P) -> 'collaboratori';
  assert jsonb_array_length(r) = 1 and r #>> '{0,nome}' = 'Anna' and r #>> '{0,email}' = 'anna.prova@esempio.test' and r #>> '{0,stato}' = 'attivo' and not r -> 0 ? 'link', 'app: ' || r::text;
end $$;

-- ── solo «guarda»
do $$ declare A uuid := t.p('11'); r jsonb; begin
  r := t.u(A, format('select public.cnd_cambia(%L, %L, %L)', t.i('01'), 'propone', '{orari}'));
  assert r ->> 'sqlstate' = '23514' and (t.riga(t.i('01'))).livello = 'guarda', 'propone a un invito con link: ' || r::text;
  perform t.ok(t.u(A, format('select public.cnd_cambia(%L, %L, %L)', t.i('01'), 'guarda', '{orari}')), 'le parti si cambiano');
  assert public.cnd_dati(t.p('22'), t.pr('01')) -> 'parti' = '["orari"]', 'parti nuove';
end $$;

-- ── annullare, togliere, uscire
do $$ declare A uuid := t.p('11'); B uuid := t.p('22'); P uuid := t.pr('01'); begin
  perform t.ok(t.u(A, format('select public.cnd_togli(%L)', t.i('02'))), 'annulla');
  perform t.err(t.guarda(t.imp('2')), 'non_valido', 'annullato = come inventato');
  perform t.err(t.accetta(t.imp('2'), t.p('33')), 'non_valido', 'annullato');
  perform t.err(t.copia(A, t.i('02')), 'non_trovato', 'annullato: non si ricopia');
  perform t.ok(t.u(A, format('select public.cnd_togli(%L)', t.i('01'))), 'togli');
  assert not public.cnd_membro(B, P), 'tolto';
  perform t.err(t.guarda(t.imp('1'), B), 'non_valido', 'tolto: il link non dice più niente');
  perform t.err(t.accetta(t.imp('1'), B), 'non_valido', 'tolto: non si rientra');
  perform t.ok(t.crea(A, P, t.i('03'), '{orari}', null, t.imp('3')), 'terzo');
  perform t.ok(t.accetta(t.imp('3'), B), 'rientra con un link nuovo');
  perform t.ok(t.u(B, format('select public.cnd_esci(%L)', P)), 'esce');
  assert not public.cnd_membro(B, P) and t.guarda(t.imp('3')) ->> 'stato' = 'usato', 'uscito: il link resta usato';
  perform t.err(t.accetta(t.imp('3'), B), 'usato', 'non rientra da solo');
end $$;

-- ── chi è già dentro non consuma il link; un invito per indirizzo in attesa si chiude
do $$ declare A uuid := t.p('11'); B uuid := t.p('22'); C uuid := t.p('33'); P uuid := t.pr('03'); r jsonb; begin
  update public.mcp_impostazioni set valore = 1 where chiave = 'condivisi';
  r := t.ok(t.u(A, format('select public.cnd_invita(%L, %L, %L, %L)', P, 'anna.prova@esempio.test', 'guarda', '{orari}')), 'per indirizzo');
  perform t.ok(t.crea(A, P, t.i('04'), '{scaletta}', 'Anna', t.imp('4')), 'e col link');
  perform t.ok(t.accetta(t.imp('4'), B), 'entra col link');
  assert (t.riga((r ->> 'id')::uuid)).stato = 'scaduto' and (select count(*) from public.stageplot_condivisi where project_id = P and stato in ('invitato', 'attivo')) = 1, 'l''altro invito si chiude';
  perform t.ok(t.crea(A, P, t.i('05'), '{orari}', null, t.imp('5')), 'un altro link');
  assert t.guarda(t.imp('5'), B) ->> 'stato' = 'dentro', 'già dentro';
  assert t.ok(t.accetta(t.imp('5'), B), 'già dentro') ->> 'progetto' = P::text, 'porta al concerto';
  assert (t.riga(t.i('05'))).stato = 'invitato' and (t.riga(t.i('04'))).parti = '{scaletta}', 'non consuma e non cambia le parti';
  perform t.ok(t.accetta(t.imp('5'), C), 'il link resta buono per chi non c''è');
  -- e al contrario: chi è entrato col link non si invita di nuovo per indirizzo
  perform t.err(t.u(A, format('select public.cnd_invita(%L, %L, %L, %L)', P, 'anna.prova@esempio.test', 'guarda', '{orari}')), 'gia_invitato', 'già dentro per indirizzo');
  update public.mcp_impostazioni set valore = 2 where chiave = 'condivisi';
end $$;

-- ── scadenza, cestino, interruttore
do $$ declare A uuid := t.p('11'); B uuid := t.p('22'); C uuid := t.p('33'); P uuid := t.pr('02'); begin
  perform t.ok(t.crea(A, P, t.i('06'), '{orari}', 'Bea', t.imp('6')), 'crea');
  update public.stageplot_condivisi set scade_il = now() - interval '1 second' where id = t.i('06');
  assert t.guarda(t.imp('6')) = '{"ok":true,"stato":"scaduto"}', 'scaduto';
  perform t.err(t.accetta(t.imp('6'), C), 'scaduto', 'scaduto');
  perform t.err(t.copia(A, t.i('06')), 'scaduto', 'scaduto');
  assert t.u(A, format('select public.cnd_chi(%L)', P)) #>> '{condivisi,0,stato}' = 'scaduto', 'al titolare risulta scaduto';
  perform t.ok(t.crea(A, P, t.i('07'), '{orari}', null, t.imp('7')), 'crea');
  assert (t.riga(t.i('06'))).stato = 'scaduto', 'creandone uno, i vecchi si chiudono';
  assert t.guarda(t.imp('6')) ->> 'stato' = 'scaduto', 'resta scaduto';
  update public.stageplot_projects set deleted_at = now() where id = P;
  perform t.err(t.guarda(t.imp('7')), 'non_valido', 'nel cestino');
  perform t.err(t.accetta(t.imp('7'), C), 'non_valido', 'nel cestino');
  perform t.err(t.copia(A, t.i('07')), 'non_trovato', 'nel cestino');
  update public.stageplot_projects set deleted_at = null where id = P;
  perform t.ok(t.accetta(t.imp('7'), C), 'ripristinato: torna buono');
  update public.stageplot_projects set deleted_at = now() where id = P;
  assert not public.cnd_membro(C, P), 'cestinato: non si legge';
  perform t.err(t.accetta(t.imp('7'), C), 'non_valido', 'cestinato dopo l''accettazione');
  update public.stageplot_projects set deleted_at = null where id = P;
  perform t.ok(t.crea(A, P, t.i('08'), '{orari}', null, t.imp('8')), 'crea');
  update public.mcp_impostazioni set valore = 0 where chiave = 'condivisi';
  perform t.err(t.guarda(t.imp('8')), 'non_valido', 'interruttore spento');
  perform t.err(t.accetta(t.imp('8'), C), 'non_valido', 'interruttore spento');
  perform t.err(t.copia(A, t.i('08')), 'condivisi_spenti', 'interruttore spento');
  assert not public.cnd_membro(C, P), 'spento: chi era entrato non legge';
  update public.mcp_impostazioni set valore = 2 where chiave = 'condivisi';
  delete from public.stageplot_condivisi_prova where user_id = A;
  assert not public.cnd_membro(C, P), 'titolare fuori dalla prova: chi era entrato non legge';
  perform t.err(t.guarda(t.imp('8')), 'non_valido', 'titolare fuori dalla prova');
  insert into public.stageplot_condivisi_prova (user_id) values (A);
  assert public.cnd_membro(C, P), 'di nuovo dentro';
end $$;

-- ── tetti: 20 aperti per concerto, 30 inviti al giorno
do $$ declare A uuid := t.p('11'); P uuid := t.pr('06'); n int; begin
  delete from public.stageplot_condivisi_eventi where chi = A;
  insert into public.stageplot_condivisi (project_id, link, codice_impronta, parti, ancora, scade_il)
    select P, true, md5(k::text) || md5(k::text), '{orari}', 'V2', now() + interval '7 days' from generate_series(1, 19) k;
  perform t.ok(t.crea(A, P, t.i('20'), '{orari}', null, t.imp('a')), 'il ventesimo');
  perform t.err(t.crea(A, P, t.i('21'), '{orari}', null, t.imp('b')), 'troppi', 'il ventunesimo');
  delete from public.stageplot_condivisi where project_id = P;
  delete from public.stageplot_condivisi_eventi where chi = A;
  insert into public.stageplot_condivisi_eventi (condiviso_id, project_id, chi, cosa) select t.i('01'), t.pr('01'), A, 'invitato' from generate_series(1, 30);
  perform t.err(t.crea(A, P, t.i('22'), '{orari}', null, t.imp('b')), 'troppi', 'trentunesimo del giorno');
  delete from public.stageplot_condivisi_eventi where chi = A;
end $$;

-- ── account cancellato e pulizia: nome dato, indirizzo e impronta se ne vanno
do $$ declare A uuid := t.p('11'); F uuid := t.p('66'); P uuid := t.pr('06'); c public.stageplot_condivisi; begin
  perform t.ok(t.crea(A, P, t.i('30'), '{orari}', 'Sesta', t.imp('c')), 'crea');
  perform t.ok(t.accetta(t.imp('c'), F), 'entra');
  delete from auth.users where id = F;
  c := t.riga(t.i('30'));
  assert c.stato = 'uscito' and c.user_id is null and c.email is null and c.etichetta is null and c.codice_impronta is null, 'account tolto: ' || to_jsonb(c)::text;
  perform t.err(t.guarda(t.imp('c')), 'non_valido', 'account tolto');
  perform t.ok(t.crea(A, P, t.i('31'), '{orari}', 'Vecchio', t.imp('d')), 'crea');
  update public.stageplot_condivisi set scade_il = now() - interval '1 day' where id = t.i('31');
  perform public.cnd_pota();
  assert (t.riga(t.i('31'))).stato = 'scaduto' and (t.riga(t.i('31'))).etichetta = 'Vecchio', 'scaduto, ancora con il nome';
  update public.stageplot_condivisi set chiuso_il = now() - interval '31 days' where id = t.i('31');
  perform public.cnd_pota();
  c := t.riga(t.i('31'));
  assert c.etichetta is null and c.codice_impronta is null, 'dopo un mese: ' || to_jsonb(c)::text;
  perform t.err(t.guarda(t.imp('d')), 'non_valido', 'dopo un mese è come inventato');
end $$;

-- ── per il ritorno indietro: Carlo resta dentro il concerto 01
do $$ begin
  perform t.ok(t.crea(t.p('11'), t.pr('01'), t.i('40'), '{orari}', 'Carlo', md5('r') || md5('r')), 'crea');
  perform t.ok(t.accetta(md5('r') || md5('r'), t.p('33')), 'entra');
end $$;
