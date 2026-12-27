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
    -- l'ultima modifica si riconosce dalle righe di cronologia
    assert pg_temp.st('aaaa', p) #> '{ultima,operazioni}' = '["Riga finta"]'::jsonb and pg_temp.st('aaaa', p) #>> '{ultima,scena}' = 'Vst2'
       and (pg_temp.st('aaaa', p) #>> '{ultima,secondi}')::int < 60, 'ultima: ' || pg_temp.st('aaaa', p)::text;
    -- l'impronta della richiesta sta nella scrittura, non nella cronologia che la persona legge
    assert pg_temp.st('aaaa', p) #>> '{ultima,richiesta}' = '0123456789abcdef', 'impronta: ' || pg_temp.st('aaaa', p)::text;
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
      assert public.mcp_utente_palco_stato(p) #>> '{ultima,richiesta}' = 'fedcba9876543210', 'impronta col token';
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
-- dove va il tempo: i pezzi uno per uno, e le alternative per `id_massimo`. Solo numeri, nessuna soglia
do $m$
declare p uuid := '40000000-0000-0000-0000-000000000151'; t0 timestamptz; n bigint; d jsonb;
begin
  select data into d from public.stageplot_projects where id = p;
  t0 := clock_timestamp(); perform public.palco_condivisa_scena(p, d, 'V1');
  raise notice 'F_PEZZO condivise ms=%', round(extract(epoch from clock_timestamp() - t0) * 1000, 1);
  t0 := clock_timestamp(); select sum(octet_length(h.data::text)) into n from public.stageplot_palco_storico h where h.project_id = p;
  raise notice 'F_PEZZO solo_testo_cronologia ms=% byte=%', round(extract(epoch from clock_timestamp() - t0) * 1000, 1), n;
  t0 := clock_timestamp();
  select max(m.x[1]::bigint) into n from (select d::text as t union all select h.data::text from public.stageplot_palco_storico h where h.project_id = p) q, lateral regexp_matches(q.t, '"i([0-9]{1,9})"', 'g') m(x);
  raise notice 'F_PEZZO id_massimo_oggi ms=% n=%', round(extract(epoch from clock_timestamp() - t0) * 1000, 1), n;
  t0 := clock_timestamp();
  select max(substr(v #>> '{}', 2)::bigint) into n from public.stageplot_palco_storico h, lateral jsonb_path_query(h.data, 'strict $.** ? (@.type() == "string" && @ like_regex "^i[0-9]{1,9}$")') v where h.project_id = p;
  raise notice 'F_PEZZO id_massimo_jsonpath ms=% n=%', round(extract(epoch from clock_timestamp() - t0) * 1000, 1), n;
  t0 := clock_timestamp();
  select max(q.x) into n from public.stageplot_palco_storico h, lateral (select max(substr(i.val ->> 'id', 2)::bigint) as x from jsonb_path_query(h.data, '$.variants[*].state.items[*]') i(val) where i.val ->> 'id' ~ '^i[0-9]{1,9}$') q where h.project_id = p;
  raise notice 'F_PEZZO id_massimo_solo_elementi ms=% n=%', round(extract(epoch from clock_timestamp() - t0) * 1000, 1), n;
  t0 := clock_timestamp(); select count(*) into n from (select distinct h.data from public.stageplot_palco_storico h where h.project_id = p) q;
  raise notice 'F_PEZZO documenti_distinti ms=% n=%', round(extract(epoch from clock_timestamp() - t0) * 1000, 1), n;
end $m$;
update public.mcp_impostazioni set valore = 0 where chiave in ('palco_scrittura', 'palco_storico');
delete from public.stageplot_projects where id = '40000000-0000-0000-0000-000000000151';
