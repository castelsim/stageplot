-- Prove della 0150 (lotto D, «lo strumento è visibile?»). Girano DOPO tests.sql, sullo stesso database: A e B sono in prova, C è normale. Dati INVENTATI.
create or replace function pg_temp.st(k text, p uuid default null) returns jsonb language sql as $$ select public.mcp_palco_stato('spk_' || repeat(k, 10), p) $$;
do $t$
declare p uuid := '40000000-0000-0000-0000-000000000150'; A uuid := '00000000-0000-0000-0000-00000000000a'; uso integer;
begin
  insert into public.stageplot_projects (id, user_id, title, data) values (p, A, 'Prova 150', '{"_doc":1,"active":"V1","variants":[{"id":"V1","name":"Scena 1","state":{"stage":{"w":800,"d":600},"items":[
     {"id":"i1","type":"violapost","x":100,"y":100,"doppia":true,"label":"Primo Inventato","label2":"Secondo Inventato"},{"id":"i2","type":"violapost","x":200,"y":100,"label2":"Non Doppia"},{"id":"i3","type":"violapost","x":300,"y":100,"doppia":true}]}}]}');
  select coalesce(sum(n), 0) into uso from public.mcp_uso;
  -- 0: chiuso per tutti, e la chiave non si guarda nemmeno
  update public.mcp_impostazioni set valore = 0 where chiave = 'palco_scrittura';
  assert pg_temp.st('aaaa', p) = '{"ok":true,"aperta":false,"visibile":false}'::jsonb, 'spento';
  assert public.mcp_palco_stato('spk_' || repeat('zz', 20)) = '{"ok":true,"aperta":false,"visibile":false}'::jsonb, 'spento, chiave finta';
  -- 2: solo l'account in prova, e lo strumento solo con il permesso
  update public.mcp_impostazioni set valore = 2 where chiave = 'palco_scrittura';
  update public.mcp_impostazioni set valore = 1 where chiave = 'palco_storico';
  assert (pg_temp.st('aaaa') ->> 'visibile')::boolean, 'A con palco';
  assert pg_temp.st('bbbb') = '{"ok":true,"aperta":true,"visibile":false}'::jsonb, 'A senza palco: porta aperta, strumento no';
  assert public.mcp_palco_stato('spk_' || repeat('zz', 20)) = '{"ok":true,"aperta":false,"visibile":false}'::jsonb, 'chiave finta';
  assert pg_temp.st('aaaa', p) -> 'secondi' = '{"V1":{"i1":"Secondo Inventato"}}'::jsonb, pg_temp.st('aaaa', p)::text;
  assert not (pg_temp.st('bbbb', p) ? 'secondi'), 'senza permesso niente nomi';
  assert pg_temp.st('cccc', p) -> 'secondi' = '{}'::jsonb, 'progetto di un altro: niente';
  delete from public.mcp_abilitati where user_id = '00000000-0000-0000-0000-00000000000b';
  assert pg_temp.st('cccc') = '{"ok":true,"aperta":false,"visibile":false}'::jsonb, 'B non piu'' in prova';
  insert into public.mcp_abilitati (user_id) values ('00000000-0000-0000-0000-00000000000b');
  -- cronologia spenta: lo strumento non si mostra (non si potrebbe annullare)
  update public.mcp_impostazioni set valore = 0 where chiave = 'palco_storico';
  assert pg_temp.st('aaaa') = '{"ok":true,"aperta":true,"visibile":false}'::jsonb, 'senza cronologia';
  update public.mcp_impostazioni set valore = 1 where chiave = 'palco_storico';
  -- chiave revocata
  update public.mcp_chiavi set revocata_il = now() where prefisso = 'spk_aaaa';
  assert not (pg_temp.st('aaaa') ->> 'aperta')::boolean, 'revocata';
  update public.mcp_chiavi set revocata_il = null where prefisso = 'spk_aaaa';
  assert (select coalesce(sum(n), 0) from public.mcp_uso) = uso, 'la domanda non consuma richieste';
  -- ciò che serve a non sbagliare una scrittura
  update public.mcp_impostazioni set valore = 1 where chiave = 'palco_storico';
  update public.mcp_impostazioni set valore = 2 where chiave = 'palco_scrittura';
  declare r jsonb; l jsonb; st jsonb;
  begin
    r := pg_temp.st('aaaa', p);
    assert r -> 'condivise' = '[]'::jsonb and r ->> 'link' = 'false' and r ->> 'salvato_da_assistente' = 'false' and (r ->> 'id_massimo')::int = 3 and r -> 'punti' = '{}'::jsonb, r::text;
    l := public.mcp_palco_leggi('spk_' || repeat('aaaa', 10), p, 'V1'); st := l #> '{scena,stato}';
    r := public.mcp_palco_scrivi('spk_' || repeat('aaaa', 10), p, 'V1', l #>> '{scena,versione_scena}', jsonb_set(st, '{items,0,x}', '150'), '{"tipo":"versione","id_nuovo":"Vst1"}'::jsonb);
    assert (r ->> 'ok')::boolean, r::text;
    r := pg_temp.st('aaaa', p);
    assert r ->> 'salvato_da_assistente' = 'true' and (r #>> '{punti,Vst1}') is not null, r::text;
    -- una versione mandata con un link non si scrive in sede
    update public.stageplot_projects set data = jsonb_set(data, '{shareLegacy}', '"Vst1"') where id = p;
    assert pg_temp.st('aaaa', p) -> 'condivise' = '["Vst1"]'::jsonb and pg_temp.st('aaaa', p) ->> 'link' = 'true', 'link fisso';
    l := public.mcp_palco_leggi('spk_' || repeat('aaaa', 10), p, 'Vst1'); st := l #> '{scena,stato}';
    r := public.mcp_palco_scrivi('spk_' || repeat('aaaa', 10), p, 'Vst1', l #>> '{scena,versione_scena}', jsonb_set(st, '{items,0,x}', '160'));
    assert r ->> 'errore' = 'versione_con_link', r::text;
    r := public.mcp_palco_scrivi('spk_' || repeat('aaaa', 10), p, 'Vst1', l #>> '{scena,versione_scena}', jsonb_set(st, '{items,0,x}', '160'), '{"tipo":"versione","id_nuovo":"Vst2"}'::jsonb);
    assert (r ->> 'ok')::boolean, r::text;
    -- la scena detta con spazi o non detta è la stessa: il controllo non si aggira
    update public.stageplot_projects set data = jsonb_set(data, '{active}', '"Vst1"') where id = p;
    l := public.mcp_palco_leggi('spk_' || repeat('aaaa', 10), p, 'Vst1'); st := l #> '{scena,stato}';
    r := public.mcp_palco_scrivi('spk_' || repeat('aaaa', 10), p, ' Vst1 ', l #>> '{scena,versione_scena}', jsonb_set(st, '{items,0,x}', '170'));
    assert r ->> 'errore' = 'versione_con_link', 'scena con spazi: ' || r::text;
    r := public.mcp_palco_scrivi('spk_' || repeat('aaaa', 10), p, null, l #>> '{scena,versione_scena}', jsonb_set(st, '{items,0,x}', '170'));
    assert r ->> 'errore' = 'versione_con_link', 'scena non detta: ' || r::text;
    -- annulla di una modifica in sede dopo che la versione ha avuto un link
    l := public.mcp_palco_leggi('spk_' || repeat('aaaa', 10), p, 'Vst2'); st := l #> '{scena,stato}';
    r := public.mcp_palco_scrivi('spk_' || repeat('aaaa', 10), p, 'Vst2', l #>> '{scena,versione_scena}', jsonb_set(st, '{items,0,x}', '180'));
    assert (r ->> 'ok')::boolean, r::text;
    update public.stageplot_projects set data = jsonb_set(data, '{shareLegacy}', '"Vst2"') where id = p;
    assert public.mcp_palco_annulla('spk_' || repeat('aaaa', 10), p, (r ->> 'punto')::bigint) ->> 'errore' = 'versione_condivisa', 'annulla sotto un link';
    -- le gemelle del token OAuth, con una sessione finta e il permesso acceso
    declare sess uuid := gen_random_uuid(); punto bigint := (r ->> 'punto')::bigint;
    begin
      insert into auth.sessions (id, user_id) values (sess, '00000000-0000-0000-0000-00000000000a');
      insert into public.mcp_permessi (user_id, client_id, scrittura, aggiunte, palco) values ('00000000-0000-0000-0000-00000000000a', '11111111-1111-1111-1111-111111111111', false, true, true)
        on conflict (user_id, client_id) do update set palco = true;
      perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
      perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-00000000000a', 'client_id', '11111111-1111-1111-1111-111111111111', 'session_id', sess)::text, false);
      assert public.mcp_utente_palco_stato(p) -> 'condivise' ? 'Vst2', 'stato col token: ' || public.mcp_utente_palco_stato(p)::text;
      l := public.mcp_utente_palco_leggi(p, 'Vst2'); st := l #> '{scena,stato}';
      r := public.mcp_utente_palco_scrivi(p, 'Vst2', l #>> '{scena,versione_scena}', jsonb_set(st, '{items,0,x}', '190'));
      assert r ->> 'errore' = 'versione_con_link', 'scrivi col token: ' || r::text;
      r := public.mcp_utente_palco_annulla(p, punto);
      assert r ->> 'errore' = 'versione_condivisa', 'annulla col token: ' || r::text;
      perform set_config('request.jwt.claim.sub', '', false);
      perform set_config('request.jwt.claims', '', false);
    end;
    -- un id tolto resta contato dalla cronologia
    update public.stageplot_projects set data = jsonb_set(data, '{variants}', '[{"id":"V1","name":"Scena 1","state":{"items":[]}}]') where id = p;
    assert (pg_temp.st('aaaa', p) ->> 'id_massimo')::int = 3, 'id dalla cronologia: ' || pg_temp.st('aaaa', p)::text;
  end;
  update public.mcp_impostazioni set valore = 2 where chiave = 'palco_scrittura';
  -- senza sessione OAuth
  assert public.mcp_utente_palco_stato() ->> 'visibile' = 'false', 'token senza sessione';
  assert not has_function_privilege('anon', 'public.mcp_palco_stato_per(uuid,boolean,uuid)', 'execute')
     and not has_function_privilege('authenticated', 'public.mcp_palco_stato_per(uuid,boolean,uuid)', 'execute'), 'il corpo non si chiama dall''API';
  assert not has_function_privilege('anon', 'public.mcp_utente_palco_stato(uuid)', 'execute'), 'la gemella del token non è di anon';
  assert 'POST /rpc/mcp_utente_palco_stato' = any (sicurezza.oauth_ammessi()), 'cancello OAuth';
  update public.mcp_impostazioni set valore = 0 where chiave in ('palco_scrittura', 'palco_storico');
end $t$;
