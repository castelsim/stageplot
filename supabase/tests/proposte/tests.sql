-- Proposte dei collaboratori (0167): chi può chiamare che cosa e che cosa si chiude da sé. Persone e luoghi inventati.
\set ON_ERROR_STOP 1
create schema t;
create or replace function t.ok(c boolean, m text) returns void language plpgsql as $$ begin if not coalesce(c, false) then raise exception 'ROSSA: %', m; end if; end $$;
/** l'errore atteso: codice SQL di una chiamata fatta con un certo ruolo */
create or replace function t.err(p_ruolo text, p_uid text, p_claims text, p_sql text) returns text language plpgsql as $$
declare c text := 'nessuno';
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_uid, ''), true); perform set_config('request.jwt.claims', coalesce(p_claims, ''), true);
  begin execute format('set local role %I', p_ruolo); execute p_sql; exception when others then c := sqlstate; end;
  reset role; return c;
end $$;
grant usage on schema t to public; grant execute on all functions in schema t to public;

-- R3, R5: permessi di ogni funzione e della tabella. L'elenco è chiuso: una funzione nuova senza riga qui è rossa
do $$
declare r record; attesi jsonb := '{
  "prp_attivo_per":"", "prp_errore":"", "prp_condiviso_cambia":"", "prp_chiudi_gemelle":"", "prp_chi_riga":"",
  "prp_contesto":"service_role", "prp_registra":"service_role", "prp_scheda":"service_role", "prp_applica":"service_role", "prp_mie":"service_role", "prp_ritira":"service_role",
  "prp_elenco":"authenticated", "prp_prendi":"authenticated", "prp_segna":"authenticated", "prp_annulla":"authenticated", "prp_interruttore":"authenticated", "prp_vista":"authenticated","prp_ruolo":""}';
  n integer := 0;
begin
  for r in select p.proname, coalesce((select string_agg(ru, ',' order by ru) from unnest(array['anon', 'authenticated', 'service_role']) ru where has_function_privilege(ru, p.oid, 'execute')), '') as chi
             from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'prp\_%' loop
    n := n + 1;
    perform t.ok(attesi ? r.proname and attesi ->> r.proname = r.chi, 'permessi di ' || r.proname || ': ' || r.chi);
  end loop;
  perform t.ok(n = (select count(*) from jsonb_object_keys(attesi) k where k not in ('prp_vista', 'prp_ruolo') or to_regprocedure('public.prp_vista(uuid)') is not null), 'funzioni prp_: ' || n);
  foreach r.chi in array array['anon', 'authenticated', 'service_role'] loop
    perform t.ok(not has_table_privilege(r.chi, 'public.stageplot_proposte', 'select,insert,update,delete'), 'la tabella è raggiungibile da ' || r.chi);
  end loop;
  perform t.ok((select relrowsecurity from pg_class where oid = 'public.stageplot_proposte'::regclass), 'RLS spenta');
  perform t.ok((select count(*) from pg_constraint where conrelid = 'public.stageplot_proposte'::regclass and confrelid = 'auth.users'::regclass) = 0, 'la tabella non deve citare auth.users');
end $$;

-- R4: il token di un'app esterna non passa da nessuna porta del proprietario
do $$
declare f text;
begin
  insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-0000000000aa', 'oa@esempio.test', now());
  foreach f in array array['select public.prp_elenco(gen_random_uuid())', 'select public.prp_prendi(gen_random_uuid())', 'select public.prp_segna(gen_random_uuid(), ''rifiutata'')',
                           'select public.prp_annulla(gen_random_uuid())', 'select public.prp_interruttore(gen_random_uuid(), true)'] loop
    perform t.ok(t.err('authenticated', '00000000-0000-0000-0000-0000000000aa', '{"client_id":"app-finta"}', f) = 'PT403', 'app esterna: ' || f);
  end loop;
end $$;

-- R12, R14: che cosa si chiude quando cambia l'invito. Una riga per caso, su inviti nuovi
do $$
declare p uuid := gen_random_uuid(); tit uuid := gen_random_uuid(); col uuid := gen_random_uuid(); c uuid; caso record; st text; mo text; au boolean; msg text;
begin
  insert into auth.users (id, email, email_confirmed_at) values (tit, 'tit@esempio.test', now()), (col, 'col@esempio.test', now());
  insert into public.stageplot_projects (id, user_id, title, data) values (p, tit, 'Prova', '{"items":[]}');
  for caso in select * from (values
      ('tolto',   'stato = ''tolto''',            array['orari'], 'chiusa', 'tolto',  false),
      ('uscito',  'stato = ''uscito''',           array['orari'], 'chiusa', 'uscito', false),
      ('scaduto', 'stato = ''scaduto''',          array['orari'], 'chiusa', 'scaduto', false),
      ('sola lettura', 'livello = ''guarda''',    array['orari'], 'chiusa', 'ruolo',  false),
      ('parte spenta', 'parti = array[''palco'']', array['orari'], 'chiusa', 'parte', true),
      ('altra parte spenta', 'parti = array[''orari'']', array['orari'], 'in_attesa', null, true),
      ('pasto fra gli orari, pasti spenti', 'parti = array[''orari'']', array['orari','pasti'], 'chiusa', 'parte', true),
      ('solo la versione', 'versione = versione + 1', array['orari'], 'in_attesa', null, true)
    ) v(nome, modifica, parti, stato, motivo, auto) loop
    insert into public.stageplot_condivisi (project_id, email, user_id, livello, parti, stato, auto_accetta)
      values (p, 'c' || substr(gen_random_uuid()::text, 1, 8) || '@esempio.test', null, 'propone', array['orari','pasti'], 'invitato', true) returning id into c;
    insert into public.stageplot_proposte (invio, project_id, condiviso_id, gesto, campi, parti, prima, voluto, messaggio) values (gen_random_uuid(), p, c, '{}', array['ora'], caso.parti, '{}', '{}', 'ciao');
    execute format('update public.stageplot_condivisi set %s where id = %L', caso.modifica, c);
    select stato, motivo into st, mo from public.stageplot_proposte where condiviso_id = c;
    select auto_accetta into au from public.stageplot_condivisi where id = c;
    perform t.ok(st = caso.stato and mo is not distinct from caso.motivo, caso.nome || ': proposta ' || st || ' ' || coalesce(mo, ''));
    perform t.ok(au = caso.auto, caso.nome || ': interruttore ' || au);
    delete from public.stageplot_condivisi where id = c;
    perform t.ok(not exists (select 1 from public.stageplot_proposte where condiviso_id = c), caso.nome || ': la proposta resta senza invito');
  end loop;
  -- account del collaboratore cancellato: ciò che non è mai entrato sparisce, ciò che è entrato resta senza messaggio
  insert into public.stageplot_condivisi (project_id, email, user_id, livello, parti, stato, auto_accetta) values (p, 'col@esempio.test', col, 'propone', array['orari'], 'attivo', true) returning id into c;
  insert into public.stageplot_proposte (invio, project_id, condiviso_id, gesto, campi, parti, prima, voluto, messaggio) values (gen_random_uuid(), p, c, '{}', array['ora'], array['orari'], '{}', '{}', 'il mio messaggio');
  insert into public.stageplot_proposte (invio, project_id, condiviso_id, gesto, campi, parti, prima, voluto, messaggio, stato) values (gen_random_uuid(), p, c, '{}', array['ora'], array['orari'], '{}', '{}', 'un altro messaggio', 'entrata');
  delete from auth.users where id = col;
  select string_agg(stato, ' '), string_agg(messaggio, ' ') into st, msg from public.stageplot_proposte where condiviso_id = c;
  perform t.ok(st = 'entrata' and msg is null, 'account cancellato: ' || coalesce(st, '') || ' / ' || coalesce(msg, ''));
  delete from public.stageplot_projects where id = p;
  perform t.ok(not exists (select 1 from public.stageplot_proposte), 'col progetto cancellato restano proposte');
end $$;

-- cancellazione dell'account (0165): ciò che ha scritto chi se ne va. Un concerto dove vede ancora, uno da cui è stato tolto, uno di cui non vede più gli orari
do $$
declare tit uuid := gen_random_uuid(); col uuid := gen_random_uuid(); altro uuid := gen_random_uuid(); p uuid[] := array[gen_random_uuid(), gen_random_uuid(), gen_random_uuid()]; c uuid[] := '{}'; ca uuid; k uuid; i integer; s text; r jsonb; v jsonb; f text;
begin
  update public.mcp_impostazioni set valore = 1 where chiave in ('condivisi', 'condivisi_proposte');
  insert into auth.users (id, email, email_confirmed_at) values (tit, 'tit3@esempio.test', now()), (col, 'col3@esempio.test', now()), (altro, 'altro3@esempio.test', now());
  for i in 1..3 loop
    insert into public.stageplot_projects (id, user_id, title, data) values (p[i], tit, 'Titolo del titolare', '{"items":[]}');
    insert into public.stageplot_condivisi (project_id, email, user_id, livello, parti, stato) values (p[i], 'col3@esempio.test', col, 'propone', array['orari','pasti'], 'attivo') returning id into k;
    c := c || k;
    foreach s in array array['in_attesa', 'accettata', 'rifiutata', 'altra_ora', 'ritirata', 'chiusa', 'entrata', 'annullata'] loop
      insert into public.stageplot_proposte (invio, project_id, condiviso_id, gesto, campi, parti, nome, prima, voluto, messaggio, riga_titolare, base, stato, altra_ora)
        values (gen_random_uuid(), p[i], k, '{"g":"segreto"}', array['ora'], array['orari'], 'NOME ' || i, '{"ora":"PRIMA"}', '{"ora":"21:00"}', 'mio ' || s, 'segreto', '{"nome":"segreto"}', s, case when s = 'altra_ora' then '22:00' end);
    end loop;
  end loop;
  insert into public.stageplot_condivisi (project_id, email, user_id, livello, parti, stato) values (p[1], 'altro3@esempio.test', altro, 'propone', array['orari'], 'attivo') returning id into ca;
  insert into public.stageplot_proposte (invio, project_id, condiviso_id, gesto, campi, parti, prima, voluto, messaggio) values (gen_random_uuid(), p[1], ca, '{}', array['ora'], array['orari'], '{}', '{}', 'di un altro');
  update public.stageplot_condivisi set stato = 'tolto' where id = c[2];
  update public.stageplot_condivisi set parti = array['palco'] where id = c[3];

  r := public.account_cancella_scarico_proposte(col) -> 'stageplot_proposte';
  perform t.ok(jsonb_array_length(r) = 24, 'scarico: tutte le sue, ' || jsonb_array_length(r));
  perform t.ok(r::text not like '%segreto%' and r::text not like '%di un altro%' and r::text not like '%Titolo%' and r::text not like '%' || tit || '%' and r::text not like '%@%', 'scarico: niente del proprietario né di altri');
  for v in select z from jsonb_array_elements(r) z loop
    perform t.ok(v #>> '{voluto,ora}' = '21:00' and v ->> 'messaggio' like 'mio %', 'scarico: ciò che ha scritto c''è sempre');
    if v ->> 'concerto' = p[1]::text then perform t.ok(v ->> 'nome' = 'NOME 1' and v #>> '{prima,ora}' = 'PRIMA' and v ? 'stato', 'scarico: dove vede ancora, tutto ' || v::text);
    else perform t.ok(not (v ? 'nome' or v ? 'prima' or v ? 'altra_ora'), 'scarico: dove non vede più, solo ciò che ha scritto ' || v::text); end if;
    if v ->> 'concerto' = p[2]::text then perform t.ok(not (v ? 'stato' or v ? 'decisa_il'), 'scarico: da dove è stato tolto non sa com''è finita'); end if;
  end loop;
  perform t.ok(public.account_cancella_scarico_proposte(tit) = '{"stageplot_proposte":[]}', 'scarico: il proprietario non scarica quelle degli altri');
  update public.mcp_impostazioni set valore = 0 where chiave = 'condivisi_proposte';
  perform t.ok(jsonb_array_length(public.account_cancella_scarico_proposte(col) -> 'stageplot_proposte') = 24, 'scarico: anche a interruttore spento');

  update public.stageplot_proposte set presa_il = now() where condiviso_id = c[1] and stato = 'in_attesa';
  perform public.account_cancella_passo_proposte(col, null);
  perform t.ok((select string_agg(x.stato, ' ' order by x.stato) from public.stageplot_proposte x where x.condiviso_id = c[1]) = 'accettata annullata entrata in_attesa', 'passo: restano le entrate e quella che si sta accettando');
  perform t.ok((select string_agg(x.stato, ' ' order by x.stato) from public.stageplot_proposte x where x.condiviso_id = c[2]) = 'accettata annullata entrata', 'passo: anche dove era stato tolto');
  perform t.ok((select count(*) from public.stageplot_proposte where condiviso_id = any (c) and messaggio is not null) = 0, 'passo: nessun suo messaggio');
  perform t.ok((select messaggio from public.stageplot_proposte where condiviso_id = ca) = 'di un altro', 'passo: quelle di un altro non si toccano');
  -- mandata fra il passo e la cancellazione vera; e l'invito chiuso da più di un mese, che la pulizia stacca dalla persona prima che cancelli l'account
  insert into public.stageplot_proposte (invio, project_id, condiviso_id, gesto, campi, parti, prima, voluto, messaggio) values (gen_random_uuid(), p[1], c[1], '{}', array['ora'], array['orari'], '{}', '{}', 'ultima');
  insert into public.stageplot_proposte (invio, project_id, condiviso_id, gesto, campi, parti, prima, voluto, messaggio, stato) values (gen_random_uuid(), p[2], c[2], '{}', array['ora'], array['orari'], '{}', '{}', 'vecchia', 'rifiutata');
  update public.stageplot_condivisi set chiuso_il = now() - interval '31 days' where id = c[2];
  perform public.cnd_pota();
  perform t.ok((select string_agg(x.stato, ' ' order by x.stato) from public.stageplot_proposte x where x.condiviso_id = c[2]) = 'accettata annullata entrata', 'pulizia: via la riga non entrata di un invito chiuso da un mese');
  update public.stageplot_proposte set presa_il = null where condiviso_id = c[1];
  delete from auth.users where id = col;
  perform t.ok((select string_agg(x.stato, ' ' order by x.stato) from public.stageplot_proposte x where x.condiviso_id = c[1]) = 'accettata annullata entrata', 'account cancellato: via anche quella mandata dopo il passo');
  perform t.ok((select count(*) from public.stageplot_proposte where condiviso_id = any (c) and messaggio is not null) = 0, 'account cancellato: nessun suo messaggio');
  foreach f in array array['account_cancella_passo_proposte(uuid, text)', 'account_cancella_scarico_proposte(uuid)'] loop
    perform t.ok(not (has_function_privilege('anon', 'public.' || f, 'execute') or has_function_privilege('authenticated', 'public.' || f, 'execute') or has_function_privilege('service_role', 'public.' || f, 'execute')), 'non la chiama nessuno: ' || f);
  end loop;
  delete from public.stageplot_projects where user_id = tit;
  delete from auth.users where id in (tit, col, altro);
  update public.mcp_impostazioni set valore = 0 where chiave in ('condivisi', 'condivisi_proposte');
end $$;
