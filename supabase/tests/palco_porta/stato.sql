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
    r := public.mcp_palco_scrivi('spk_' || repeat('aaaa', 10), p, 'Vst2', l #>> '{scena,versione_scena}', jsonb_set(st, '{items,0,x}', '180'), null, '{"scena":"Prova","operazioni":["Riga finta"],"impronta":"0123456789abcdef"}'::jsonb);
    assert (r ->> 'ok')::boolean, r::text;
    -- ciò che è stato mosso sta nella scrittura, non nella cronologia che la persona legge
    assert pg_temp.st('aaaa', p) #>> '{recenti,0,richiesta}' = '0123456789abcdef' and (pg_temp.st('aaaa', p) #>> '{recenti,0,secondi}')::int < 60
       and jsonb_array_length(pg_temp.st('aaaa', p) -> 'recenti') between 1 and 60 and not (pg_temp.st('aaaa', p) ? 'ultima'), 'recenti: ' || pg_temp.st('aaaa', p)::text;
    assert not exists (select 1 from public.stageplot_palco_storico h where h.project_id = p and h.riassunto ? 'impronta'), 'impronta finita in cronologia';
    update public.stageplot_projects set data = jsonb_set(data, '{shareLegacy}', '"Vst2"') where id = p;
    assert public.mcp_palco_annulla('spk_' || repeat('aaaa', 10), p, (r ->> 'punto')::bigint) ->> 'errore' = 'versione_condivisa', 'annulla sotto un link';
    -- nemmeno il ripristino di quella scena sola
    assert public.mcp_palco_ripristina('spk_' || repeat('aaaa', 10), p, (r ->> 'punto')::bigint, 'Vst2') ->> 'errore' = 'versione_condivisa', 'ripristino sotto un link';
    update public.stageplot_projects set data = jsonb_set(data, '{active}', '"Vst2"') where id = p;
    assert public.mcp_palco_ripristina('spk_' || repeat('aaaa', 10), p, (r ->> 'punto')::bigint) ->> 'errore' = 'versione_condivisa', 'ripristino della scena attiva sotto un link';
    -- senza permesso la risposta è quella del permesso, non quella del link
    assert public.mcp_palco_annulla('spk_' || repeat('bbbb', 10), p, (r ->> 'punto')::bigint) ->> 'errore' = 'scrittura_palco_non_permessa', 'annulla senza permesso';
    assert public.mcp_palco_scrivi('spk_' || repeat('bbbb', 10), p, 'Vst2', 'aaaaaaaaaaaa', '{"items":[]}'::jsonb) ->> 'errore' = 'scrittura_palco_non_permessa', 'scrivi senza permesso';
    assert public.mcp_palco_ripristina('spk_' || repeat('bbbb', 10), p, (r ->> 'punto')::bigint, 'Vst2') ->> 'errore' = 'scrittura_palco_non_permessa', 'ripristino senza permesso';
    -- e il rifiuto per il link sta nella quota delle scritture
    insert into public.mcp_impostazioni (chiave, valore) values ('palco_scritture_minuto', 0) on conflict (chiave) do update set valore = 0;
    assert public.mcp_palco_annulla('spk_' || repeat('aaaa', 10), p, (r ->> 'punto')::bigint) ->> 'errore' = 'troppe_scritture_palco', 'quota: annulla';
    assert public.mcp_palco_scrivi('spk_' || repeat('aaaa', 10), p, 'Vst2', 'aaaaaaaaaaaa', '{"items":[]}'::jsonb) ->> 'errore' = 'troppe_scritture_palco', 'quota: scrivi';
    assert public.mcp_palco_ripristina('spk_' || repeat('aaaa', 10), p, (r ->> 'punto')::bigint, 'Vst2') ->> 'errore' = 'troppe_scritture_palco', 'quota: ripristino';
    update public.mcp_impostazioni set valore = 100000 where chiave = 'palco_scritture_minuto';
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
      r := public.mcp_utente_palco_ripristina(p, punto, 'Vst2');
      assert r ->> 'errore' = 'versione_condivisa', 'ripristino col token: ' || r::text;
      -- anche la scrittura col token segna l'impronta
      r := public.mcp_utente_palco_scrivi(p, 'Vst2', l #>> '{scena,versione_scena}', jsonb_set(st, '{items,0,x}', '190'), '{"tipo":"versione","id_nuovo":"Vst3"}'::jsonb, '{"impronta":"fedcba9876543210"}'::jsonb);
      assert (r ->> 'ok')::boolean, 'versione nuova col token: ' || r::text;
      assert public.mcp_utente_palco_stato(p) #>> '{recenti,0,richiesta}' = 'fedcba9876543210', 'impronta col token';
      -- un'impronta lunga resta intera e non porta via le righe di cronologia (il riassunto oltre 2048 byte si svuota)
      declare lunga text := repeat('0a1b2c3d.0a1b2c3d.0a1b2c3d,', 600); r2 jsonb;
      begin
        l := public.mcp_utente_palco_leggi(p, 'Vst3'); st := l #> '{scena,stato}';
        r2 := public.mcp_utente_palco_scrivi(p, 'Vst3', l #>> '{scena,versione_scena}', jsonb_set(st, '{items,0,x}', '191'), '{"tipo":"versione","id_nuovo":"Vst4"}'::jsonb, jsonb_build_object('operazioni', jsonb_build_array('Riga lunga'), 'impronta', lunga));
        assert (r2 ->> 'ok')::boolean, 'impronta lunga: ' || r2::text;
        assert public.mcp_utente_palco_stato(p) #>> '{recenti,0,richiesta}' = lunga, 'impronta tagliata';
        assert (select h.riassunto -> 'operazioni' from public.stageplot_palco_storico h where h.id = (r2 ->> 'punto')::bigint) = '["Riga lunga"]'::jsonb, 'cronologia svuotata dall''impronta';
        assert (public.mcp_utente_palco_stato(p) #>> '{recenti,0,punto}')::bigint = (r2 ->> 'punto')::bigint, 'punto nelle recenti';
        -- oltre il tetto si rifiuta, non si taglia; e l'impronta pesa nello spazio dell'account (liberi: quelle già salvate + 100 byte)
        declare troppa jsonb; piena jsonb; prima_v text;
        begin
          l := public.mcp_utente_palco_leggi(p, 'Vst4'); st := l #> '{scena,stato}'; prima_v := l #>> '{scena,versione_scena}';
          troppa := public.mcp_utente_palco_scrivi(p, 'Vst4', prima_v, jsonb_set(st, '{items,0,x}', '192'), null, jsonb_build_object('impronta', repeat('a', 20001)));
          assert troppa ->> 'errore' = 'impronta_troppo_lunga', 'tetto: ' || troppa::text;
          -- taratura sulla funzione presente (la 0147 non conta la cronologia, la 0146 sì): liberi = le impronte già salvate + 100 byte
          declare gia bigint;
          begin
            select coalesce(sum(octet_length(w.richiesta)), 0) into gia from public.mcp_palco_scritture w join public.stageplot_projects pr on pr.id = w.project_id where pr.user_id = '00000000-0000-0000-0000-00000000000a';
            insert into public.stageplot_spazio (user_id, bytes) values ('00000000-0000-0000-0000-00000000000a', 0) on conflict (user_id) do nothing;
            update public.stageplot_spazio set bytes = public.stageplot_spazio_tetto() - gia - 100 where user_id = '00000000-0000-0000-0000-00000000000a';
            if public.palco_spazio_ok('00000000-0000-0000-0000-00000000000a', gia + 101) then
              update public.stageplot_spazio set bytes = bytes + coalesce((select sum(h.byte) from public.stageplot_palco_storico h where h.user_id = '00000000-0000-0000-0000-00000000000a'), 0) where user_id = '00000000-0000-0000-0000-00000000000a';
            end if;
            assert public.palco_spazio_ok('00000000-0000-0000-0000-00000000000a', gia + 100) and not public.palco_spazio_ok('00000000-0000-0000-0000-00000000000a', gia + 101), 'taratura dello spazio';
          end;
          piena := public.mcp_utente_palco_scrivi(p, 'Vst4', prima_v, jsonb_set(st, '{items,0,x}', '192'), null, jsonb_build_object('impronta', repeat('a', 5000)));
          assert piena ->> 'errore' = 'spazio_esaurito', 'spazio: ' || piena::text;
          update public.stageplot_spazio set bytes = 0 where user_id = '00000000-0000-0000-0000-00000000000a';
          assert public.mcp_utente_palco_leggi(p, 'Vst4') #>> '{scena,versione_scena}' = prima_v, 'scritto lo stesso';
        end;
        -- un'annullata esce dalle recenti e lascia il segno dell'annullo
        assert public.mcp_utente_palco_stato(p) -> 'ultimo_annullo' = 'null'::jsonb, 'annullo prima del tempo';
        r2 := public.mcp_utente_palco_annulla(p, (r2 ->> 'punto')::bigint);
        assert (r2 ->> 'ok')::boolean, 'annulla: ' || r2::text;
        assert (public.mcp_utente_palco_stato(p) #>> '{recenti,0,annullata}')::boolean and not (public.mcp_utente_palco_stato(p) #>> '{recenti,1,annullata}')::boolean, 'annullata non segnata';
        assert (public.mcp_utente_palco_stato(p) ->> 'ultimo_annullo')::bigint > 0, 'ultimo_annullo';
        -- dopo un quarto d'ora non è più «recente»
        update public.mcp_palco_scritture set fatto_il = now() - interval '16 minutes' where project_id = p;
        assert jsonb_array_length(public.mcp_utente_palco_stato(p) -> 'recenti') = 0, 'finestra: ' || public.mcp_utente_palco_stato(p)::text;
        update public.mcp_palco_scritture set fatto_il = now() where project_id = p;
      end;
      perform set_config('request.jwt.claim.sub', '', false);
      perform set_config('request.jwt.claims', '', false);
    end;
    -- un id tolto resta contato dalla cronologia
    update public.stageplot_projects set data = jsonb_set(data, '{variants}', '[{"id":"V1","name":"Scena 1","state":{"items":[]}}]') where id = p;
    assert (pg_temp.st('aaaa', p) ->> 'id_massimo')::int = 3, 'id dalla cronologia: ' || pg_temp.st('aaaa', p)::text;
    -- anche un documento del formato vecchio (elementi in cima) conta
    insert into public.stageplot_palco_storico (project_id, user_id, fonte, tipo, data, titolo, rev, impronta, byte, riassunto)
      values (p, '00000000-0000-0000-0000-00000000000a', 'app', 'salvataggio', '{"items":[{"id":"i77","type":"chair"}]}', 'vecchio', public.palco_rev(now()), 'formato-vecchio', 40, '{}');
    assert (pg_temp.st('aaaa', p) ->> 'id_massimo')::int = 77, 'formato vecchio: ' || pg_temp.st('aaaa', p)::text;
    delete from public.stageplot_palco_storico where project_id = p and impronta = 'formato-vecchio';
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

-- quarta rilettura, difetto 4: i punti appena scritti dall'assistente non si potano; se la cronologia non ha posto, si rifiuta PRIMA di scrivere
update public.mcp_impostazioni set valore = 2 where chiave = 'palco_scrittura';
update public.mcp_impostazioni set valore = 1 where chiave = 'palco_storico';
do $q$
declare A uuid := '00000000-0000-0000-0000-00000000000a'; p uuid := '40000000-0000-0000-0000-000000000152'; l jsonb; r jsonb; v text; punti bigint[] := '{}'; n integer;
begin
  insert into public.stageplot_projects (id, user_id, title, data) values (p, A, 'Prova potatura', '{"_doc":1,"active":"V1","variants":[{"id":"V1","name":"Scena 1","state":{"stage":{"w":1600,"d":1200},"items":[{"id":"i1","type":"violapost","x":100,"y":100}]}}]}');
  for n in 1..6 loop
    l := public.mcp_palco_leggi('spk_' || repeat('aaaa', 10), p, 'V1');
    r := public.mcp_palco_scrivi('spk_' || repeat('aaaa', 10), p, 'V1', l #>> '{scena,versione_scena}', jsonb_set(l #> '{scena,stato}', '{items,0,x}', to_jsonb(100 + n * 10)), null, '{"impronta":"aa:1"}');
    assert (r ->> 'ok')::boolean, 'scrittura ' || n || ': ' || r::text;
    punti := punti || (r ->> 'punto')::bigint;
  end loop;
  -- solo qui, per dare ai punti un peso finto senza scrivere documenti da megabyte: la cronologia di norma non si modifica
  alter table public.stageplot_palco_storico disable trigger palco_storico_immutabile;
  -- i primi due diventano vecchi; tutti «pesano» 9 MB: anche il quarto punto fresco sfora i 30 MB del progetto
  update public.mcp_palco_scritture set fatto_il = now() - interval '20 minutes' where punto = any (punti[1:2]);
  update public.stageplot_palco_storico set byte = 9000000 where project_id = p;
  perform public.palco_storico_pota_progetto(p);
  perform public.palco_storico_pota_account(A);
  select count(*) into n from public.stageplot_palco_storico h where h.id = any (punti[3:6]);
  assert n = 4, 'un punto appena scritto è stato potato: ' || n;
  assert not exists (select 1 from public.stageplot_palco_storico h where h.id = any (punti[1:2])), 'i vecchi si potano ancora';
  -- la cronologia piena di punti freschi: rifiutata, e niente è cambiato
  update public.stageplot_palco_storico set byte = 10490000 where id = any (punti[3:6]);
  l := public.mcp_palco_leggi('spk_' || repeat('aaaa', 10), p, 'V1'); v := l #>> '{scena,versione_scena}';
  r := public.mcp_palco_scrivi('spk_' || repeat('aaaa', 10), p, 'V1', v, jsonb_set(l #> '{scena,stato}', '{items,0,x}', '500'), null, '{"impronta":"aa:2"}');
  assert r ->> 'errore' = 'cronologia_piena', 'cronologia piena: ' || r::text;
  assert public.mcp_palco_leggi('spk_' || repeat('aaaa', 10), p, 'V1') #>> '{scena,versione_scena}' = v, 'scritta lo stesso';
  -- le ultime tre versioni di ogni progetto non si toccano (privacy): se da sole non ci stanno, aspettare non serve e lo si dice
  alter table public.stageplot_palco_storico disable trigger palco_storico_immutabile;
  update public.stageplot_palco_storico set byte = 14000000 where id = any (punti[4:6]);
  r := public.mcp_palco_scrivi('spk_' || repeat('aaaa', 10), p, 'V1', v, jsonb_set(l #> '{scena,stato}', '{items,0,x}', '500'), null, '{"impronta":"aa:2"}');
  assert r ->> 'errore' = 'cronologia_piena_progetti', 'piena senza uscita: ' || r::text;
  delete from public.stageplot_projects where id = p;
  alter table public.stageplot_palco_storico enable trigger palco_storico_immutabile;
  update public.mcp_impostazioni set valore = 0 where chiave in ('palco_scrittura', 'palco_storico');
end $q$;

-- F (terzo controllo): quanto costa `id_massimo` su un progetto grande. 600 elementi, 200 punti di cronologia con lo stesso documento. Si stampa il tempo, non è una soglia da test.
update public.mcp_impostazioni set valore = 2 where chiave = 'palco_scrittura';
update public.mcp_impostazioni set valore = 1 where chiave = 'palco_storico';
do $f$
declare A uuid := '00000000-0000-0000-0000-00000000000a'; p uuid := '40000000-0000-0000-0000-000000000151'; d jsonb; t0 timestamptz; r jsonb; ms numeric;
begin
  select jsonb_build_object('_doc', 1, 'active', 'V1', 'variants', jsonb_build_array(jsonb_build_object('id', 'V1', 'name', 'Grande', 'state', jsonb_build_object('stage', jsonb_build_object('w', 2000, 'd', 1500),
           'items', jsonb_agg(jsonb_build_object('id', 'i' || n, 'type', 'violapost', 'x', n % 1900, 'y', n % 1400, 'rot', 0, 'label', 'Musicista finto ' || n) order by n))))) into d from generate_series(1, 600) n;
  insert into public.stageplot_projects (id, user_id, title, data) values (p, A, 'Prova grande', d);
  insert into public.stageplot_palco_storico (project_id, user_id, fonte, tipo, data, titolo, rev, impronta, byte, riassunto)
    select p, A, 'app', 'salvataggio', d, 'Prova grande', public.palco_rev(now()), md5(n::text), octet_length(d::text), '{}'::jsonb from generate_series(1, 200) n;
  t0 := clock_timestamp();
  r := public.mcp_palco_stato_per(A, true, p);
  ms := round(extract(epoch from clock_timestamp() - t0) * 1000);
  assert r ->> 'ok' = 'true', r::text;
  raise notice 'F_MISURA elementi=600 punti=200 byte_documento=% byte_cronologia=% id_massimo=% ms=%', octet_length(d::text), octet_length(d::text) * 200, r ->> 'id_massimo', ms;
end $f$;
update public.mcp_impostazioni set valore = 0 where chiave in ('palco_scrittura', 'palco_storico');
delete from public.stageplot_projects where id = '40000000-0000-0000-0000-000000000151';
