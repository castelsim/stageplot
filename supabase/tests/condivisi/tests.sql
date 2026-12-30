-- Prove di riservatezza sul database (§ 14 di CONDIVISIONE.md, i punti che si vedono da qui: 1, 2, 3, 6, 7, 8, 10, 12, 13). Solo dati inventati.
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
create function t.err(r jsonb, atteso text, nota text) returns void language plpgsql as $$ begin assert r ->> 'errore' = atteso, nota || ': ' || coalesce(r::text, 'null'); end $$;
create function t.ok(r jsonb, nota text) returns jsonb language plpgsql as $$ begin assert r ->> 'ok' = 'true', nota || ': ' || coalesce(r::text, 'null'); return r; end $$;

create table t.k (n text primary key, id uuid); grant select on t.k to authenticated, service_role;
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'titolare@esempio.test', now(), '{"full_name":"Marta <b>Prova</b> https://male.example/x 345 1234567"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'Collab@Esempio.test', now(), '{"full_name":"Tommaso Prova"}'),
  ('00000000-0000-0000-0000-0000000000c1', 'estraneo@esempio.test', now(), null),
  ('00000000-0000-0000-0000-0000000000d1', 'nonconf@esempio.test', null, null),
  ('00000000-0000-0000-0000-0000000000e1', 'altrotit@esempio.test', now(), null)
on conflict (id) do update set email = excluded.email, email_confirmed_at = excluded.email_confirmed_at, raw_user_meta_data = excluded.raw_user_meta_data;
insert into public.stageplot_projects (id, user_id, title, share_token, venue_image, data) values
  ('10000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1', 'Serata <img src=x> www.male.example tel 345 1234567', 'tok_SENTINELLA_0123456789012', '{"_venueDoc":1,"images":{"V1":{"name":"PIANTA"}}}',
   '{"_doc":1,"active":"V1","shareLinks":{"SENT_LINK":{"v":"V1"}},"variants":[
     {"id":"V1","name":"Versione 1","state":{"versione":1,"evDate":"2027-05-10","evTime":"21:00","luogo":"Teatro Prova, info@teatro.test","items":[{"id":"i1","type":"chair","persona":"SENT_PERSONA"}]}},
     {"id":"B1","name":"Altra","state":{"versione":4,"variante":"Altra","evDate":"2028-01-01","luogo":"Altrove","items":[]}}]}'),
  ('10000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a1', 'Altro progetto', null, null, '{"_doc":1,"active":"V1","variants":[{"id":"V1","name":"Versione 1","state":{}}]}'),
  ('10000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000e1', 'Di un altro', null, null, '{"_doc":1,"active":"V1","variants":[{"id":"V1","name":"Versione 1","state":{}}]}');
insert into public.stageplot_schede (project_id, user_id, revisione) values ('10000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1', 1);
insert into public.stageplot_scheda_sezioni (project_id, sezione, user_id, testo) select '10000000-0000-0000-0000-0000000000a1', s, '00000000-0000-0000-0000-0000000000a1', 'SENT_' || s
  from unnest(array['info','convocazioni','logistica','pasti','scaletta','mixerini','note','post_concerto']) s;

-- ── la scelta della versione: stesse fixture di project-sharing.ts
do $t$ declare c jsonb; s jsonb; n int := 0; begin
  for c in select jsonb_array_elements(j) from fix_versioni loop
    s := public.cnd_scelta(c -> 'doc', c ->> 'ancora', c ->> 'gruppo'); n := n + 1;
    if coalesce((c ->> 'piatto')::boolean, false) then assert s is not null and s ->> 'id' is null, 'versioni: ' || (c ->> 'nome');
    else assert s ->> 'id' is not distinct from c ->> 'atteso', 'versioni: ' || (c ->> 'nome') || ' → ' || coalesce(s ->> 'id', 'null'); end if;
    if c ? 'numero' then assert (s ->> 'numero')::int = (c ->> 'numero')::int, 'numero: ' || (c ->> 'nome') || ' → ' || (s ->> 'numero'); end if;
  end loop;
  assert n >= 24, 'fixture lette: ' || n;
end $t$;

-- ── i testi che escono dal database senza passare dal filtro TypeScript (titolo, luogo, nome)
do $t$ declare r record; begin
  for r in select * from (values
    ('Concerto di prova', 'Concerto di prova'), ('Serata 12/10/2026 v3', 'Serata 12/10/2026 v3'), ('<b>Ciao</b><script>x</script>', 'Ciao x'), ('Vai su https://a.b/c?d=1 ora', 'Vai su ora'),
    ('www.sito.test/x Festa', 'Festa'), ('Festa sito.com/entra', 'Festa'), ('javascript:alert(1) Ciao', 'Ciao'), ('Ada 345 1234567', 'Ada'), ('scrivi a a@b.it', 'scrivi a'), ('a < b > c', 'a c'), ('3 < 4', '3 4'),
    ('Compenso 300', null), ('Serata 500 €', null), ('Auto AB123CD', null), ('IT60 X054 2811 1010 0000 0123 456', null), ('', null), (null, null), (E'Riga\nnuova\u202Etorta', 'Riga nuovatorta'), ('Europa in musica', 'Europa in musica')) x(a, b) loop
    assert public.cnd_testo(r.a, 60) is not distinct from r.b, 'cnd_testo «' || coalesce(r.a, 'null') || '» → «' || coalesce(public.cnd_testo(r.a, 60), 'null') || '»';
  end loop;
  assert char_length(public.cnd_testo(repeat('parola ', 50), 60)) <= 60, 'cnd_testo: lunghezza';
end $t$;

-- ── interruttore a 0: nessuno invita; il titolare lo sa, gli altri no
do $t$ declare A uuid := '00000000-0000-0000-0000-0000000000a1'; C uuid := '00000000-0000-0000-0000-0000000000c1'; begin
  assert (select valore from public.mcp_impostazioni where chiave = 'condivisi') = 0, 'nasce spento';
  perform t.err(t.u(A, $$select public.cnd_invita('10000000-0000-0000-0000-0000000000a1', 'collab@esempio.test', 'guarda', '{palco}')$$), 'condivisi_spenti', 'spento');
  perform t.err(t.u(C, $$select public.cnd_invita('10000000-0000-0000-0000-0000000000a1', 'collab@esempio.test', 'guarda', '{palco}')$$), 'non_trovato', 'spento, estraneo');
  update public.mcp_impostazioni set valore = 2 where chiave = 'condivisi';
  perform t.err(t.u(A, $$select public.cnd_invita('10000000-0000-0000-0000-0000000000a1', 'collab@esempio.test', 'guarda', '{palco}')$$), 'condivisi_spenti', 'in prova, non ammesso');
  insert into public.stageplot_condivisi_prova values (A);
  perform t.err(t.u(A, $$select public.cnd_invita('10000000-0000-0000-0000-0000000000a1', 'collab@esempio.test', 'guarda', '{palco}')$$), 'fuori_prova', 'in prova, invitato fuori elenco');
  -- il resto si prova con l'interruttore per tutti; il valore 2 ha il suo blocco in fondo
  update public.mcp_impostazioni set valore = 1 where chiave = 'condivisi';
end $t$;

-- ── invitare
do $t$ declare A uuid := '00000000-0000-0000-0000-0000000000a1'; r jsonb; q text; x record; begin
  for x in select * from (values
    ('senza chiocciola', $$'collab', 'guarda', '{palco}'$$), ('due indirizzi', $$'a@b.it,c@d.it', 'guarda', '{palco}'$$), ('html', $$'<b>@x.it', 'guarda', '{palco}'$$), ('nullo', $$null, 'guarda', '{palco}'$$),
    ('livello inventato', $$'z@z.it', 'accetta', '{palco}'$$), ('livello nullo', $$'z@z.it', null, '{palco}'$$), ('parte inventata', $$'z@z.it', 'guarda', '{palco,contatti}'$$), ('nessuna parte', $$'z@z.it', 'guarda', '{}'$$),
    ('solo nomi', $$'z@z.it', 'guarda', '{nomi}'$$), ('solo nomi e note', $$'z@z.it', 'guarda', '{note,nomi}'$$), ('parti nulle', $$'z@z.it', 'guarda', null$$), ('parte nulla', $$'z@z.it', 'guarda', array['palco', null]$$)) v(n, a) loop
    perform t.err(t.u(A, format('select public.cnd_invita(%L, %s)', '10000000-0000-0000-0000-0000000000a1', x.a)), 'dati_non_validi', x.n);
  end loop;
  perform t.err(t.u(A, $$select public.cnd_invita('10000000-0000-0000-0000-0000000000a1', ' TITOLARE@esempio.test ', 'guarda', '{palco}')$$), 'sei_tu', 'sei tu');
  perform t.err(t.u(A, $$select public.cnd_invita('10000000-0000-0000-0000-0000000000e1', 'z@z.it', 'guarda', '{palco}')$$), 'non_trovato', 'progetto di altri');
  assert (select count(*) from public.stageplot_condivisi) = 0, 'gli errori non scrivono';
  r := t.ok(t.u(A, $$select public.cnd_invita('10000000-0000-0000-0000-0000000000a1', ' COLLAB@esempio.TEST ', 'guarda', '{scaletta,palco,orari,palco}')$$), 'invito');
  insert into t.k values ('inv', (r ->> 'id')::uuid);
  assert (select array_agg(k order by k) from jsonb_object_keys(r) k) = array['id','ok'], 'la risposta non dice se l''indirizzo ha un account';
  assert (select (email, parti, ancora, ancora_gruppo, stato, versione)::text from public.stageplot_condivisi) = '(collab@esempio.test,"{palco,orari,scaletta}",V1,"",invitato,1)', 'riga: ' || (select x::text from public.stageplot_condivisi x);
  assert (select scade_il - creato_il from public.stageplot_condivisi) = interval '30 days', 'scade a 30 giorni';
  perform t.err(t.u(A, $$select public.cnd_invita('10000000-0000-0000-0000-0000000000a1', 'collab@esempio.test', 'guarda', '{palco}')$$), 'gia_invitato', 'doppio');
  r := t.u(A, $$select public.cnd_invita('10000000-0000-0000-0000-0000000000a1', 'nessun.account@esempio.test', 'guarda', '{palco}')$$);
  assert (select array_agg(k order by k) from jsonb_object_keys(r) k) = array['id','ok'], 'uguale senza account';
  delete from public.stageplot_condivisi where email = 'nessun.account@esempio.test';
end $t$;

-- ── chi legge: invitato non accettato, estraneo, titolare senza «come», progetto inesistente, nulli
create function t.legge(p uuid, p_prog uuid default '10000000-0000-0000-0000-0000000000a1', p_come uuid default null) returns jsonb language sql as $$
  select t.come('service_role', null, format('select public.cnd_dati(%L, %L, %L)', p, p_prog, p_come)) $$;
create function t.segno(p uuid, p_prog uuid default '10000000-0000-0000-0000-0000000000a1', p_come uuid default null) returns jsonb language sql as $$
  select t.come('service_role', null, format('select to_jsonb(public.cnd_segno(%L, %L, %L))', p, p_prog, p_come)) $$;
create function t.chiuso(p uuid, nota text) returns void language plpgsql as $$ begin
  assert t.legge(p) = '{"ok":false,"errore":"non_trovato"}'::jsonb, nota || ': ' || coalesce(t.legge(p)::text, 'null');
  assert t.segno(p) is null, nota || ': segno';
end $$;
do $t$ declare A uuid := '00000000-0000-0000-0000-0000000000a1'; B uuid := '00000000-0000-0000-0000-0000000000b1'; C uuid := '00000000-0000-0000-0000-0000000000c1'; D uuid := '00000000-0000-0000-0000-0000000000d1'; r jsonb; inv uuid := (select id from t.k where n = 'inv'); begin
  perform t.chiuso(B, 'invitato non accettato'); perform t.chiuso(C, 'estraneo'); perform t.chiuso(A, 'titolare'); perform t.chiuso(null, 'nullo');
  assert t.legge(C, '99999999-0000-0000-0000-000000000000') = t.legge(C), 'inesistente = come le altre';
  assert not public.cnd_invitato(C, inv) and public.cnd_invitato(B, inv) and not public.cnd_invitato(null, inv), 'cnd_invitato: solo l''indirizzo invitato';
  -- 10. indirizzo: maiuscole sì, diverso no, non confermato né elenco né accettazione
  r := t.ok(t.u(B, 'select public.cnd_miei()'), 'miei');
  assert jsonb_array_length(r -> 'inviti') = 1 and r -> 'concerti' = '[]', 'l''invito si vede: ' || r::text;
  -- al browser niente titolo e niente luogo: li dà la porta, filtrati, da cnd_miei_per
  assert not (r #> '{inviti,0}') ?| array['titolo', 'luogo'] and public.cnd_miei_per(B) #- '{inviti,0,titolo}' #- '{inviti,0,luogo}' = r, 'le stesse righe senza titolo e luogo: ' || r::text;
  r := public.cnd_miei_per(B);
  assert (r #> '{inviti,0}') - 'id' = '{"titolo":"Serata tel","data":"2027-05-10","ora":"21:00","luogo":"Teatro Prova","livello":"guarda","parti":["palco","orari","scaletta"],"data_da_chiarire":false,"ora_da_chiarire":false,"titolare":{"nome":"Marta Prova","email":"titolare@esempio.test"}}'::jsonb, 'voce: ' || r::text;
  assert t.u(C, 'select public.cnd_miei()') = '{"ok":true,"attivo":true,"inviti":[],"concerti":[]}'::jsonb, 'estraneo: elenco vuoto: ' || (t.u(C, 'select public.cnd_miei()'))::text;
  assert (t.u(A, 'select public.cnd_chi(''10000000-0000-0000-0000-0000000000a1'')') #> '{condivisi,0}') @> '{"stato":"invitato","nome":null}' and public.cnd_titolare(B) ->> 'nome' is not null, 'prima di accettare il titolare non vede il nome';
  perform t.err(t.u(C, format('select public.cnd_rispondi(%L, true)', inv)), 'altro_indirizzo', 'altro indirizzo');
  perform t.err(t.u(C, 'select public.cnd_rispondi(gen_random_uuid(), true)'), 'non_trovato', 'invito inventato');
  perform t.err(t.u(B, format('select public.cnd_rispondi(%L, null)', inv)), 'dati_non_validi', 'risposta nulla');
  update auth.users set email_confirmed_at = null where id = B;
  assert t.u(B, 'select public.cnd_miei()') -> 'inviti' = '[]', 'non confermato: elenco vuoto';
  perform t.err(t.u(B, format('select public.cnd_rispondi(%L, true)', inv)), 'non_trovato', 'non confermato: non accetta');
  update auth.users set email_confirmed_at = now() where id = B;
  update public.stageplot_condivisi set scade_il = now() - interval '1 second' where id = inv;
  assert t.u(B, 'select public.cnd_miei()') -> 'inviti' = '[]', 'scaduto: elenco vuoto';
  perform t.err(t.u(B, format('select public.cnd_rispondi(%L, true)', inv)), 'non_trovato', 'scaduto: non accetta');
  perform t.err(t.u(C, format('select public.cnd_rispondi(%L, true)', inv)), 'non_trovato', 'scaduto, altro indirizzo: come inesistente');
  perform t.chiuso(B, 'scaduto');
  assert t.legge(A, p_come := inv) ->> 'ok' = 'false', 'un invito scaduto non si prova';
  update public.stageplot_condivisi set scade_il = now() + interval '1 day' where id = inv;
  update public.stageplot_projects set deleted_at = now() where id = '10000000-0000-0000-0000-0000000000a1';
  assert t.u(B, 'select public.cnd_miei()') -> 'inviti' = '[]', 'Cestino: elenco vuoto';
  perform t.err(t.u(B, format('select public.cnd_rispondi(%L, true)', inv)), 'non_trovato', 'Cestino: non accetta');
  update public.stageplot_projects set deleted_at = null where id = '10000000-0000-0000-0000-0000000000a1';
  -- accettare
  r := t.ok(t.u(B, format('select public.cnd_rispondi(%L, true)', inv)), 'accetta');
  assert r ->> 'progetto' = '10000000-0000-0000-0000-0000000000a1', 'accetta: progetto';
  perform t.err(t.u(B, format('select public.cnd_rispondi(%L, true)', inv)), 'gia_dentro', 'accetta due volte');
  perform t.err(t.u(C, format('select public.cnd_rispondi(%L, true)', inv)), 'non_trovato', 'riga attiva di un altro');
  r := t.u(B, 'select public.cnd_miei()');
  assert r -> 'inviti' = '[]' and r #>> '{concerti,0,id}' = '10000000-0000-0000-0000-0000000000a1', 'ora è fra i concerti';
  assert r #>> '{concerti,0,invito}' = inv::text, 'dal link dell''invito si torna al concerto';
end $t$;

-- ── cosa esce da cnd_dati, parte per parte
do $t$ declare A uuid := '00000000-0000-0000-0000-0000000000a1'; B uuid := '00000000-0000-0000-0000-0000000000b1'; r jsonb; s text; s2 text; inv uuid := (select id from t.k where n = 'inv'); prima text; n int; begin
  select coalesce((select count(*) from public.stageplot_schede), 0) + (select count(*) from public.stageplot_scheda_sezioni) + (select count(*) from public.stageplot_condivisi_eventi) into n;
  r := t.ok(t.legge(B), 'il collaboratore legge');
  assert r -> 'sezioni' = '{"convocazioni":"SENT_convocazioni","scaletta":"SENT_scaletta"}'::jsonb, 'solo le parti accese: ' || (r -> 'sezioni')::text;
  assert r::text not like '%SENT_LINK%' and r::text not like '%tok_SENTINELLA%' and r::text not like '%SENT_info%' and r::text not like '%SENT_note%', 'link, token e note non escono nemmeno grezzi';
  assert r #>> '{eventi,V1,data}' = '2027-05-10' and r #>> '{eventi,B1,data}' = '2028-01-01' and r::text not like '%fonte_%', 'eventi per versione';
  assert r -> 'planimetria' is not null and r #>> '{documento,variants,0,state,items,0,id}' = 'i1', 'palco acceso';
  assert r ->> 'segno' = (t.segno(B) #>> '{}') and r ->> 'segno' ~ '^[0-9a-f]{64}$', 'il segno dei dati = il segno del rinfresco';
  -- 12. leggere non scrive
  assert n = (select count(*) from public.stageplot_schede) + (select count(*) from public.stageplot_scheda_sezioni) + (select count(*) from public.stageplot_condivisi_eventi), 'leggere non crea righe';
  assert not exists (select 1 from public.stageplot_schede where project_id = '10000000-0000-0000-0000-0000000000a2'), 'nessuna scheda creata';
  -- 7. cambia un orario senza salvare il palco: cambia il segno
  s := r ->> 'segno';
  update public.stageplot_scheda_sezioni set testo = 'NUOVO_ORARIO' where project_id = '10000000-0000-0000-0000-0000000000a1' and sezione = 'convocazioni';
  update public.stageplot_schede set revisione = revisione + 1 where project_id = '10000000-0000-0000-0000-0000000000a1';
  s2 := t.segno(B) #>> '{}'; assert s2 <> s, 'orario cambiato: segno nuovo'; s := s2;
  assert t.legge(B) #>> '{sezioni,convocazioni}' = 'NUOVO_ORARIO', 'orario nuovo';
  assert t.segno(B) #>> '{}' = s, 'niente cambiato: segno uguale';
  -- cambiare le parti: versione su, segno nuovo; palco spento = né disegno né planimetria, nemmeno grezzi
  r := t.ok(t.u(A, format('select public.cnd_cambia(%L, ''propone'', ''{pasti,logistica}'')', inv)), 'cambia');
  assert (r ->> 'versione')::int = 3, 'versione: ' || r::text;
  assert t.segno(B) #>> '{}' <> s, 'parti cambiate: segno nuovo';
  r := t.legge(B);
  assert r -> 'planimetria' = 'null' and r::text not like '%i1%' and r::text not like '%SENT_PERSONA%' and r::text not like '%PIANTA%', 'palco spento: ' || r::text;
  assert r -> 'sezioni' = '{"pasti":"SENT_pasti","logistica":"SENT_logistica"}'::jsonb and r ->> 'livello' = 'propone', 'pasti e logistica';
  perform t.err(t.u(B, format('select public.cnd_cambia(%L, ''propone'', ''{palco}'')', inv)), 'non_trovato', 'il collaboratore non si cambia i permessi');
  perform t.err(t.u(B, format('select public.cnd_togli(%L)', inv)), 'non_trovato', 'il collaboratore non toglie');
  perform t.err(t.u(B, 'select public.cnd_chi(''10000000-0000-0000-0000-0000000000a1'')'), 'non_trovato', 'il collaboratore non vede chi c''è');
  perform t.err(t.u(B, 'select public.cnd_invita(''10000000-0000-0000-0000-0000000000a1'', ''z@z.it'', ''guarda'', ''{palco}'')'), 'non_trovato', 'il collaboratore non invita');
  perform t.err(t.u(A, format('select public.cnd_cambia(%L, ''guarda'', ''{contatti}'')', inv)), 'dati_non_validi', 'cambia: parte inventata');
  perform t.ok(t.u(A, format('select public.cnd_cambia(%L, ''guarda'', ''{palco,orari}'')', inv)), 'cambia di nuovo');
  -- 8. il titolare apre un'altra alternativa: chi guarda non salta (né versione né data nell'elenco)
  update public.stageplot_projects set data = jsonb_set(data, '{active}', '"B1"') where id = '10000000-0000-0000-0000-0000000000a1';
  assert t.u(B, 'select public.cnd_miei()') #>> '{concerti,0,data}' = '2027-05-10', 'l''elenco non salta';
  assert t.u(A, 'select public.cnd_chi(''10000000-0000-0000-0000-0000000000a1'')') #> '{condivisi,0,vede}' = '{"id":"V1","numero":1,"nome":"Versione 1"}'::jsonb, 'il titolare sa quale versione vede: ' || (t.u(A, 'select public.cnd_chi(''10000000-0000-0000-0000-0000000000a1'')'))::text;
  -- l'alternativa sparisce: nessun ripiego, il titolare lo legge
  update public.stageplot_projects set data = data #- '{variants,0}' where id = '10000000-0000-0000-0000-0000000000a1';
  assert t.u(B, 'select public.cnd_miei()') #> '{concerti,0}' ? 'data' = false, 'niente data di un''altra alternativa';
  assert t.u(A, 'select public.cnd_chi(''10000000-0000-0000-0000-0000000000a1'')') #> '{condivisi,0,vede}' = 'null', 'il titolare vede che manca';
  update public.stageplot_projects set data = '{"_doc":1,"active":"V1","variants":[{"id":"V1","name":"Versione 1","state":{"evDate":"2027-05-10"}}]}' where id = '10000000-0000-0000-0000-0000000000a1';
end $t$;

-- ── «Prova come»: solo il titolare di QUEL progetto, solo con un invito aperto di quel progetto
do $t$ declare A uuid := '00000000-0000-0000-0000-0000000000a1'; B uuid := '00000000-0000-0000-0000-0000000000b1'; E uuid := '00000000-0000-0000-0000-0000000000e1'; inv uuid := (select id from t.k where n = 'inv'); begin
  perform t.ok(t.legge(A, p_come := inv), 'il titolare prova');
  assert t.legge(A, p_come := inv) ->> 'segno' = t.segno(A, p_come := inv) #>> '{}', 'segno della prova';
  assert t.legge(B, p_come := inv) ->> 'ok' = 'false', 'il collaboratore non usa «come»';
  assert t.legge(E, p_come := inv) ->> 'ok' = 'false', 'un altro titolare no';
  assert t.legge(E, '10000000-0000-0000-0000-0000000000e1', inv) ->> 'ok' = 'false', 'invito di un altro progetto sul proprio';
  assert t.legge(A, '10000000-0000-0000-0000-0000000000a2', inv) ->> 'ok' = 'false', 'invito di un altro progetto dello stesso titolare';
end $t$;

-- ── l'anteprima PRIMA dell'invito (0163): solo il titolare, con le parti che sceglie, senza lasciare niente; e dice le stesse cose che dirà l'invito
do $t$ declare A uuid := '00000000-0000-0000-0000-0000000000a1'; B uuid := '00000000-0000-0000-0000-0000000000b1'; E uuid := '00000000-0000-0000-0000-0000000000e1';
  P1 uuid := '10000000-0000-0000-0000-0000000000a1'; inv uuid := (select id from t.k where n = 'inv'); v_attiva jsonb := (select data -> 'active' from public.stageplot_projects where id = '10000000-0000-0000-0000-0000000000a1'); r jsonb; v jsonb; n int; v0 int := (select valore from public.mcp_impostazioni where chiave = 'condivisi'); begin
  n := (select count(*) from public.stageplot_condivisi) + (select count(*) from public.stageplot_condivisi_eventi) + (select count(*) from public.stageplot_schede);
  r := t.ok(public.cnd_anteprima(A, P1, '{palco,orari}'), 'il titolare guarda prima di invitare');
  v := t.legge(A, p_come := inv);   -- l'invito aperto ha le stesse parti
  assert r ->> 'visto' ~ '^[0-9a-f]{64}$' and not v ? 'visto' and not t.legge(B) ? 'visto', 'l''impronta solo nell''anteprima del titolare';
  assert r - 'segno' - 'visto' = v - 'segno', 'anteprima e invito dicono le stesse cose: ' || (r - 'segno')::text || ' / ' || (v - 'segno')::text;
  -- cambiare le parti a chi c'è già: la versione dell'invito, anche se il titolare adesso ne ha aperta un'altra
  update public.stageplot_projects set data = jsonb_set(jsonb_set(data, '{variants}', (data -> 'variants') || '[{"id":"Z9","name":"Altra sera","state":{"gruppo":"zeta","titolo":"SENT_altra"}}]'), '{active}', '"Z9"') where id = P1;
  v := t.legge(A, p_come := inv);
  assert t.ok(public.cnd_anteprima(A, P1, '{palco,orari}', inv), 'con l''invito') - 'segno' - 'visto' = v - 'segno', 'anteprima con l''invito: la sua versione';
  assert public.cnd_anteprima(A, P1, '{palco,orari}') - 'segno' - 'visto' <> v - 'segno', 'senza l''invito: quella aperta adesso';
  assert public.cnd_anteprima(A, P1, '{palco}', gen_random_uuid()) ->> 'ok' = 'false', 'un invito che non c''è';
  -- l'invito vale solo per la versione guardata: se intanto quella aperta è un'altra si guarda di nuovo, e non resta niente
  assert public.cnd_anteprima(A, P1, '{palco}') ->> 'ancora' = 'Z9', 'l''anteprima dice quale versione ha mostrato';
  perform t.err(t.u(A, format('select public.cnd_invita(%L, ''guardata@esempio.test'', ''guarda'', ''{palco}'', %L)', P1, r ->> 'visto')), 'versione_cambiata', 'versione cambiata dopo l''anteprima');
  perform t.err(t.u(A, format('select public.cnd_invita(%L, ''guardata@esempio.test'', ''guarda'', ''{palco}'', '''')', P1)), 'versione_cambiata', 'impronta vuota');
  assert not exists (select 1 from public.stageplot_condivisi where email = 'guardata@esempio.test'), 'nessun invito a metà';
  perform t.ok(t.u(A, format('select public.cnd_invita(%L, ''guardata@esempio.test'', ''guarda'', ''{palco}'', %L)', P1, public.cnd_anteprima(A, P1, '{palco}') ->> 'visto')), 'la versione guardata');
  assert (select ancora from public.stageplot_condivisi where email = 'guardata@esempio.test') = 'Z9', 'e l''invito è legato a quella';
  delete from public.stageplot_condivisi_eventi where condiviso_id in (select id from public.stageplot_condivisi where email = 'guardata@esempio.test'); delete from public.stageplot_condivisi where email = 'guardata@esempio.test';
  update public.stageplot_projects set data = jsonb_set(data #- '{variants,-1}', '{active}', v_attiva) where id = P1;
  -- la prova vale per ciò che si è guardato: un salvataggio o una scrittura nella scheda la annullano, per il primo, per il secondo invitato e per le parti di chi c'è già
  declare s0 text; s1 text; s2 text; i int := 0; begin
    s0 := public.cnd_anteprima(A, P1, '{palco,orari}') ->> 'visto';
    assert s0 = public.cnd_anteprima(A, P1, '{palco,orari}') ->> 'visto', 'niente è cambiato: la stessa impronta';
    perform t.ok(t.u(A, format('select public.cnd_invita(%L, ''primo@esempio.test'', ''guarda'', ''{palco,orari}'', %L)', P1, s0)), 'primo invitato');
    assert s0 = public.cnd_anteprima(A, P1, '{palco,orari}') ->> 'visto', 'invitare non annulla la prova';
    perform t.err(t.u(A, format('select public.cnd_invita(%L, ''secondo@esempio.test'', ''guarda'', ''{palco,orari,pasti}'', %L)', P1, s0)), 'versione_cambiata', 'con una parte in più di quelle guardate');
    perform t.err(t.u(A, format('select public.cnd_cambia(%L, ''guarda'', ''{palco,orari,pasti}'', %L)', inv, public.cnd_anteprima(A, P1, '{palco,orari}', inv) ->> 'visto')), 'versione_cambiata', 'una parte in più a chi c''è già');
    set local session_replication_role = replica;   -- qui è tutto una transazione sola: il segnatempo si sposta a mano
    update public.stageplot_projects set updated_at = updated_at + interval '1 second' where id = P1; set local session_replication_role = origin;
    s1 := public.cnd_anteprima(A, P1, '{palco,orari}') ->> 'visto'; assert s1 <> s0, 'salvato di nuovo: altra impronta';
    perform t.err(t.u(A, format('select public.cnd_invita(%L, ''secondo@esempio.test'', ''guarda'', ''{palco,orari}'', %L)', P1, s0)), 'versione_cambiata', 'secondo invitato dopo un salvataggio');
    perform t.err(t.u(A, format('select public.cnd_cambia(%L, ''guarda'', ''{palco}'', %L)', inv, s0)), 'versione_cambiata', 'parti cambiate dopo un salvataggio');
    s2 := public.cnd_anteprima(A, P1, '{palco}', inv) ->> 'visto';
    update public.stageplot_schede set revisione = revisione + 1 where project_id = P1;
    assert public.cnd_anteprima(A, P1, '{palco,orari}') ->> 'visto' <> s1, 'scheda riscritta: altra impronta';
    perform t.err(t.u(A, format('select public.cnd_invita(%L, ''secondo@esempio.test'', ''guarda'', ''{palco,orari}'', %L)', P1, s1)), 'versione_cambiata', 'secondo invitato dopo una scrittura nella scheda');
    perform t.err(t.u(A, format('select public.cnd_cambia(%L, ''guarda'', ''{palco}'', %L)', inv, s2)), 'versione_cambiata', 'parti cambiate dopo una scrittura nella scheda');
    s1 := public.cnd_anteprima(A, P1, '{palco,orari}') ->> 'visto';
    insert into public.stageplot_spazi (project_id, spazio, user_id, dati) values (P1, 'organico', A, '{"v":1}'); s2 := public.cnd_anteprima(A, P1, '{palco,orari}') ->> 'visto'; assert s1 <> s2, 'uno spazio nuovo';
    update public.stageplot_spazi set versione = versione + 1 where project_id = P1; assert public.cnd_anteprima(A, P1, '{palco,orari}') ->> 'visto' <> s2, 'uno spazio riscritto'; assert public.cnd_visto(P1, 'V1', '{palco}') <> public.cnd_visto(P1, 'V2', '{palco}'), 'un''altra versione: altra impronta'; delete from public.stageplot_spazi where project_id = P1;
    assert (select parti from public.stageplot_condivisi where id = inv) = '{palco,orari}', 'le parti sono quelle di prima';
    assert not exists (select 1 from public.stageplot_condivisi where email = 'secondo@esempio.test'), 'nessun secondo invito';
    perform t.ok(t.u(A, format('select public.cnd_cambia(%L, ''guarda'', ''{palco,orari}'', %L)', inv, public.cnd_anteprima(A, P1, '{palco,orari}', inv) ->> 'visto')), 'guardato di nuovo');
    delete from public.stageplot_condivisi_eventi where id = (select max(id) from public.stageplot_condivisi_eventi where condiviso_id = inv);   -- il registro resta quello delle altre prove
    delete from public.stageplot_condivisi_eventi where condiviso_id in (select id from public.stageplot_condivisi where email = 'primo@esempio.test'); delete from public.stageplot_condivisi where email = 'primo@esempio.test';
    n := (select count(*) from public.stageplot_condivisi) + (select count(*) from public.stageplot_condivisi_eventi) + (select count(*) from public.stageplot_schede);
  end;
  r := t.ok(public.cnd_anteprima(A, P1, '{pasti}'), 'altre parti');
  assert r -> 'sezioni' = '{"pasti":"SENT_pasti"}'::jsonb and r -> 'planimetria' = 'null', 'solo le parti chieste: ' || r::text;
  update public.mcp_impostazioni set valore = 1 where chiave = 'condivisi';   -- aperto a tutti: a fermare gli altri dev'essere la proprietà, non l'interruttore
  assert public.cnd_anteprima(B, P1, '{palco}') = '{"ok":false,"errore":"non_trovato"}'::jsonb, 'il collaboratore non sceglie le parti da sé';
  assert public.cnd_anteprima(E, P1, '{palco}') ->> 'ok' = 'false', 'un altro titolare no';
  assert public.cnd_anteprima(null, P1, '{palco}') ->> 'ok' = 'false', 'nessuno';
  assert public.cnd_anteprima(A, P1, '{contatti}') ->> 'ok' = 'false' and public.cnd_anteprima(A, P1, '{nomi}') ->> 'ok' = 'false' and public.cnd_anteprima(A, P1, null) ->> 'ok' = 'false', 'parti inventate o da sole';
  update public.stageplot_projects set deleted_at = now() where id = P1;
  assert public.cnd_anteprima(A, P1, '{palco}') ->> 'ok' = 'false', 'progetto nel Cestino';
  update public.stageplot_projects set deleted_at = null where id = P1;
  update public.mcp_impostazioni set valore = 0 where chiave = 'condivisi';
  assert public.cnd_anteprima(A, P1, '{palco}') ->> 'ok' = 'false', 'interruttore spento';
  update public.mcp_impostazioni set valore = v0 where chiave = 'condivisi';
  assert n = (select count(*) from public.stageplot_condivisi) + (select count(*) from public.stageplot_condivisi_eventi) + (select count(*) from public.stageplot_schede), 'guardare non lascia righe';
  assert t.u(A, $$select public.cnd_anteprima('00000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000a1', '{palco}')$$) ->> 'sqlstate' = '42501', 'anteprima da authenticated';
  assert t.u(B, $$select public.cnd_corpo('10000000-0000-0000-0000-0000000000a1', 'guarda', '{palco}', null, '', '')$$) ->> 'sqlstate' = '42501', 'il corpo da authenticated';
  -- l'elenco del collaboratore dice le parti; quello del titolare il nome solo di chi ha accettato
  assert t.u(B, 'select public.cnd_miei()') #> '{concerti,0,parti}' = '["palco","orari"]'::jsonb, 'parti nell''elenco: ' || (t.u(B, 'select public.cnd_miei()'))::text;
  v := t.u(A, 'select public.cnd_chi(''10000000-0000-0000-0000-0000000000a1'')');
  assert (select bool_and(z ? 'nome' and (z ->> 'stato' = 'attivo' or z -> 'nome' = 'null')) and bool_or(z ->> 'nome' is not null) from jsonb_array_elements(v -> 'condivisi') z), 'nome di chi ha accettato: ' || v::text;
end $t$;

-- ── 2 e 3. collaboratore, anonimo e token OAuth davanti a ogni tabella e funzione
do $t$ declare A uuid := '00000000-0000-0000-0000-0000000000a1'; B uuid := '00000000-0000-0000-0000-0000000000b1'; r record; j jsonb; ru text; begin
  for r in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname like 'stageplot\_%' loop
    if r.relname like 'stageplot\_condivisi%' or r.relname in ('stageplot_projects', 'stageplot_schede', 'stageplot_scheda_sezioni', 'stageplot_scheda_storico', 'stageplot_spazi') then
      j := t.u(B, format('select to_jsonb(count(*)) from public.%I', r.relname));
      assert j = '0' or j ->> 'sqlstate' = '42501', 'il collaboratore legge ' || r.relname || ': ' || j::text;
    end if;
    if r.relname like 'stageplot\_condivisi%' then
      foreach ru in array array['anon', 'authenticated', 'service_role'] loop
        assert t.come(ru, A, format('select to_jsonb(count(*)) from public.%I', r.relname)) ->> 'sqlstate' = '42501', ru || ' legge ' || r.relname;
        assert not has_table_privilege(ru, 'public.' || r.relname, 'insert') and not has_table_privilege(ru, 'public.' || r.relname, 'update') and not has_table_privilege(ru, 'public.' || r.relname, 'delete'), ru || ' scrive ' || r.relname;
      end loop;
      assert (select c.relrowsecurity from pg_class c where c.oid = ('public.' || r.relname)::regclass), 'RLS su ' || r.relname;
      assert exists (select 1 from pg_policy p where p.polrelid = ('public.' || r.relname)::regclass and p.polname = 'o3_oauth_nega' and not p.polpermissive), 'o3_oauth_nega su ' || r.relname;
    end if;
  end loop;
  -- le porte: elenco chiuso di chi può chiamare che cosa
  for r in select p.oid, p.proname, p.prosecdef, p.proconfig from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'cnd\_%' loop
    assert not has_function_privilege('anon', r.oid, 'execute'), 'anon può ' || r.proname;
    assert has_function_privilege('authenticated', r.oid, 'execute') = (r.proname in ('cnd_invita','cnd_cambia','cnd_togli','cnd_chi','cnd_miei','cnd_rispondi','cnd_esci')), 'authenticated e ' || r.proname;
    assert has_function_privilege('service_role', r.oid, 'execute') = (r.proname in ('cnd_dati','cnd_anteprima','cnd_miei_per','cnd_segno','cnd_pota')), 'service_role e ' || r.proname;
    assert r.proconfig @> array['search_path=""'], 'search_path di ' || r.proname;
  end loop;
  assert t.u(B, $$select public.cnd_dati('00000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-0000000000a1', null)$$) ->> 'sqlstate' = '42501', 'cnd_dati da authenticated';
  assert t.u(B, $$select public.cnd_miei_per('00000000-0000-0000-0000-0000000000b1')$$) ->> 'sqlstate' = '42501' and t.u(B, $$select to_jsonb(public.cnd_visto('10000000-0000-0000-0000-0000000000a1', null, null))$$) ->> 'sqlstate' = '42501', 'titoli non filtrati e impronta da authenticated';
  assert t.come('anon', null, $$select public.cnd_dati('00000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-0000000000a1', null)$$) ->> 'sqlstate' = '42501', 'cnd_dati da anon';
  -- senza sessione e con un token OAuth
  for r in select * from (values ('cnd_invita(gen_random_uuid(), ''a@b.it'', ''guarda'', ''{palco}'')'), ('cnd_cambia(gen_random_uuid(), ''guarda'', ''{palco}'')'), ('cnd_togli(gen_random_uuid())'), ('cnd_chi(gen_random_uuid())'),
      ('cnd_miei()'), ('cnd_rispondi(gen_random_uuid(), true)'), ('cnd_esci(gen_random_uuid())')) f(c) loop
    perform t.err(t.u(null, 'select public.' || r.c), 'non_autenticato', r.c);
    assert t.come('authenticated', B, 'select public.' || r.c, true) ->> 'sqlstate' = 'PT403', 'token OAuth: ' || r.c;
  end loop;
end $t$;

-- ── le strade del connettore, nella loro ultima versione, chiamate come fa il server MCP. Ognuna deve dare i dati al titolare (se no «vuoto» sembrerebbe «vietato»)
--    e niente al collaboratore accettato. Nessun errore si inghiotte: una funzione che manca o che si rompe ferma il banco
do $t$ declare A uuid := '00000000-0000-0000-0000-0000000000a1'; B uuid := '00000000-0000-0000-0000-0000000000b1'; P uuid := '10000000-0000-0000-0000-0000000000a1'; r record; j jsonb; begin
  insert into public.mcp_impostazioni (chiave, valore) values ('spazi', 1), ('spazi_orari', 1), ('palco_scrittura', 1), ('palco_storico', 1) on conflict (chiave) do update set valore = 1;
  insert into public.stageplot_palco_storico (project_id, user_id, fonte, tipo, data, impronta, byte, riassunto) values (P, A, 'app', 'salvataggio', '{}', 'x', 2, '{"nota":"SENT_storico"}');
  insert into public.mcp_link_vivi (user_id, project_id, codice) values (A, P, 'SENTcodice01');
  insert into public.stageplot_spazi (project_id, spazio, user_id, dati) values (P, 'scaletta', A, '{"v":1,"voci":[{"id":"v1","tipo":"brano","titolo":"SENT_spazio"}]}') on conflict (project_id, spazio) do update set dati = excluded.dati;
  assert t.ok(public.cnd_dati(B, P, null), 'il collaboratore è dentro') is not null;
  for r in select * from (values
      ('mcp_leggi_per(%L, %L)', P::text), ('mcp_elenco_per(%L)', P::text), ('mcp_elenco_per(%L, null, ''2027-01-01'', ''2027-12-31'')', P::text), ('pe_eventi_per(%L, ''2027-05-01'', ''2027-05-31'', ''pasti'', null, true)', 'SENT_pasti'),
      ('sch_leggi_per(%L, %L, ''pasti'', true)', 'SENT_pasti'), ('sch_leggi_per(%L, %L, null, true)', 'SENT_logistica'), ('sch_cerca_per(%L, ''SENT_pasti'', 10)', 'SENT_pasti'), ('sch_cronologia_per(%L, %L, null, 20)', P::text),
      ('sp_leggi_per(%L, %L, ''scaletta'', true)', 'SENT_spazio'),
      ('sp_orari_leggi_per(%L, %L, true)', '"voci"'), ('mcp_palco_leggi_per(%L, %L, null, true)', '"ok": true'), ('palco_cronologia_per(%L, %L, 20)', 'SENT_storico'), ('ce_dati_per(%L, null, null, %L)', P::text),
      ('mcp_dati_render_per(%L, %L, null)', '"ok": true'), ('mcp_link_vivo_per(%L, %L, ''leggi'', null)', 'SENTcodice01'), ('mcp_palco_stato_per(%L, true, %L)', '"link"')) f(c, segno) loop
    execute format('select to_jsonb(x) from public.' || r.c || ' x', A, P) into j;
    assert j::text ilike '%' || r.segno || '%', 'il titolare non riceve i dati, la prova non dice niente: ' || r.c || ' → ' || left(coalesce(j::text, 'null'), 300);
    execute format('select to_jsonb(x) from public.' || r.c || ' x', B, P) into j;
    assert coalesce(j::text, '') !~* '(SENT|10000000-0000-0000-0000-0000000000a1)' and coalesce(j::text, '') not ilike '%' || r.segno || '%', 'il connettore dà al collaboratore: ' || r.c || ' → ' || left(j::text, 300);
  end loop;
  delete from public.stageplot_spazi where project_id = P; delete from public.stageplot_palco_storico where project_id = P; delete from public.mcp_link_vivi where project_id = P;
  update public.mcp_impostazioni set valore = 0 where chiave in ('spazi', 'spazi_orari', 'palco_scrittura', 'palco_storico');
end $t$;

-- ── interruttore: spento e in prova valgono anche per chi è già dentro
do $t$ declare A uuid := '00000000-0000-0000-0000-0000000000a1'; B uuid := '00000000-0000-0000-0000-0000000000b1'; inv uuid := (select id from t.k where n = 'inv'); begin
  perform t.ok(t.legge(B), 'prima si legge');
  update public.mcp_impostazioni set valore = 0 where chiave = 'condivisi';
  perform t.chiuso(B, 'interruttore spento'); assert t.legge(A, p_come := inv) ->> 'ok' = 'false', 'spento: nemmeno la prova';
  assert t.u(B, 'select public.cnd_miei()') -> 'concerti' = '[]', 'spento: elenco vuoto';
  perform t.err(t.u(A, format('select public.cnd_cambia(%L, ''guarda'', ''{palco}'')', inv)), 'condivisi_spenti', 'spento: non si cambia');
  assert t.u(B, 'select public.cnd_miei()') = '{"ok":true,"attivo":false,"inviti":[],"concerti":[]}'::jsonb and t.u(A, 'select public.cnd_miei()') ->> 'attivo' = 'false', 'spento: l''app non mostra niente';
  assert t.u(A, 'select public.cnd_chi(''10000000-0000-0000-0000-0000000000a1'')') ->> 'attivo' = 'false', 'spento: il titolare vede chi c''è, per toglierlo';
  update public.mcp_impostazioni set valore = 7 where chiave = 'condivisi'; perform t.chiuso(B, 'valore strano = spento');
  update public.mcp_impostazioni set valore = 1 where chiave = 'condivisi'; perform t.ok(t.legge(B), 'per tutti');
  update public.mcp_impostazioni set valore = 2 where chiave = 'condivisi'; delete from public.stageplot_condivisi_prova;
  insert into public.stageplot_condivisi_prova values (B); perform t.chiuso(B, 'in prova solo chi guarda');
  insert into public.stageplot_condivisi_prova values (A); perform t.ok(t.legge(B), 'in prova tutti e due');
  delete from public.stageplot_condivisi_prova where user_id = B; perform t.chiuso(B, 'in prova solo il titolare');
  update public.mcp_impostazioni set valore = 1 where chiave = 'condivisi'; perform t.ok(t.legge(B), 'di nuovo per tutti');
  -- Cestino
  update public.stageplot_projects set deleted_at = now() where id = '10000000-0000-0000-0000-0000000000a1';
  perform t.chiuso(B, 'nel Cestino'); assert t.u(B, 'select public.cnd_miei()') -> 'concerti' = '[]', 'Cestino: elenco'; assert t.legge(A, p_come := inv) ->> 'ok' = 'false', 'Cestino: prova';
  perform t.err(t.u(A, 'select public.cnd_invita(''10000000-0000-0000-0000-0000000000a1'', ''z@z.it'', ''guarda'', ''{palco}'')'), 'non_trovato', 'Cestino: non si invita');
  update public.stageplot_projects set deleted_at = null where id = '10000000-0000-0000-0000-0000000000a1';
end $t$;

-- ── togliere, uscire, rifiutare; poi un invito nuovo sullo stesso indirizzo
do $t$ declare A uuid := '00000000-0000-0000-0000-0000000000a1'; B uuid := '00000000-0000-0000-0000-0000000000b1'; C uuid := '00000000-0000-0000-0000-0000000000c1'; E uuid := '00000000-0000-0000-0000-0000000000e1'; r jsonb; i uuid := (select id from t.k where n = 'inv'); begin
  insert into public.mcp_link_vivi (project_id, revocato_il) values ('10000000-0000-0000-0000-0000000000a1', null), ('10000000-0000-0000-0000-0000000000a1', now());
  perform t.err(t.u(E, format('select public.cnd_togli(%L)', i)), 'non_trovato', 'togli da un altro titolare');
  r := t.ok(t.u(A, format('select public.cnd_togli(%L)', i)), 'togli'); assert (r ->> 'link_attivi')::int = 2, 'link e immagini vive ancora accesi: ' || r::text;
  perform t.chiuso(B, 'tolto'); perform t.err(t.u(A, format('select public.cnd_togli(%L)', i)), 'non_trovato', 'togli due volte');
  perform t.err(t.u(B, format('select public.cnd_rispondi(%L, true)', i)), 'non_trovato', 'chi è stato tolto non rientra con lo stesso invito');
  perform t.err(t.u(A, format('select public.cnd_cambia(%L, ''guarda'', ''{palco}'')', i)), 'non_trovato', 'una riga chiusa non si cambia');
  assert t.legge(A, p_come := i) ->> 'ok' = 'false', 'una riga chiusa non si prova';
  r := t.ok(t.u(A, $$select public.cnd_invita('10000000-0000-0000-0000-0000000000a1', 'collab@esempio.test', 'guarda', '{palco}')$$), 'invito nuovo dopo il tolto'); i := (r ->> 'id')::uuid;
  r := t.ok(t.u(B, format('select public.cnd_rispondi(%L, false)', i)), 'rifiuta'); assert r = '{"ok":true}'::jsonb, 'il rifiuto non dice il progetto';
  perform t.chiuso(B, 'rifiutato'); perform t.err(t.u(B, format('select public.cnd_rispondi(%L, true)', i)), 'non_trovato', 'dopo il rifiuto non si accetta');
  r := t.u(A, $$select public.cnd_invita('10000000-0000-0000-0000-0000000000a1', 'collab@esempio.test', 'guarda', '{palco}')$$); i := (r ->> 'id')::uuid;
  perform t.ok(t.u(B, format('select public.cnd_rispondi(%L, true)', i)), 'riaccetta'); perform t.ok(t.legge(B), 'rilegge');
  perform t.err(t.u(C, 'select public.cnd_esci(''10000000-0000-0000-0000-0000000000a1'')'), 'non_trovato', 'esce chi non c''è');
  update public.mcp_impostazioni set valore = 0 where chiave = 'condivisi';
  perform t.ok(t.u(B, 'select public.cnd_esci(''10000000-0000-0000-0000-0000000000a1'')'), 'esce, anche a interruttore spento');
  update public.mcp_impostazioni set valore = 1 where chiave = 'condivisi';
  perform t.chiuso(B, 'uscito');
  -- scaduto: il nuovo invito passa e la riga vecchia si segna
  r := t.u(A, $$select public.cnd_invita('10000000-0000-0000-0000-0000000000a1', 'collab@esempio.test', 'guarda', '{palco}')$$); i := (r ->> 'id')::uuid;
  update public.stageplot_condivisi set scade_il = now() - interval '1 day' where id = i;
  assert (select x ->> 'stato' from jsonb_array_elements(t.u(A, 'select public.cnd_chi(''10000000-0000-0000-0000-0000000000a1'')') -> 'condivisi') x where x ->> 'id' = i::text) = 'scaduto', 'chi: scaduto anche prima della pulizia';
  perform t.err(t.u(A, format('select public.cnd_cambia(%L, ''guarda'', ''{palco}'')', i)), 'non_trovato', 'uno scaduto non si cambia');
  perform t.ok(t.u(A, $$select public.cnd_invita('10000000-0000-0000-0000-0000000000a1', 'collab@esempio.test', 'guarda', '{palco}')$$), 'invito nuovo dopo lo scaduto');
  assert (select stato from public.stageplot_condivisi where id = i) = 'scaduto', 'la vecchia è segnata';
  assert (select array_agg(cosa order by id) from public.stageplot_condivisi_eventi) = array['invitato','accettato','cambiato','cambiato','tolto','invitato','rifiutato','invitato','accettato','uscito','invitato','scaduto','invitato'], 'registro: ' || (select array_agg(cosa order by id)::text from public.stageplot_condivisi_eventi);
end $t$;

-- ── tetti: 20 aperti per progetto (gli scaduti non contano), 30 inviti creati al giorno per account
do $t$ declare A uuid := '00000000-0000-0000-0000-0000000000a1'; r jsonb; k int; n int; begin
  delete from public.stageplot_condivisi;
  for k in 1..20 loop perform t.ok(t.u(A, format('select public.cnd_invita(''10000000-0000-0000-0000-0000000000a1'', %L, ''guarda'', ''{palco}'')', 'p' || k || '@esempio.test')), 'invito ' || k); end loop;
  perform t.err(t.u(A, $$select public.cnd_invita('10000000-0000-0000-0000-0000000000a1', 'p21@esempio.test', 'guarda', '{palco}')$$), 'troppi', 'ventunesimo');
  update public.stageplot_condivisi set scade_il = now() - interval '1 day' where email = 'p1@esempio.test';
  perform t.ok(t.u(A, $$select public.cnd_invita('10000000-0000-0000-0000-0000000000a1', 'p21@esempio.test', 'guarda', '{palco}')$$), 'lo scaduto libera il posto');
  for k in 22..30 loop perform t.ok(t.u(A, format('select public.cnd_invita(''10000000-0000-0000-0000-0000000000a2'', %L, ''guarda'', ''{palco}'')', 'p' || k || '@esempio.test')), 'invito ' || k); end loop;
  perform t.err(t.u(A, $$select public.cnd_invita('10000000-0000-0000-0000-0000000000a2', 'p31@esempio.test', 'guarda', '{palco}')$$), 'troppi', 'trentunesimo del giorno');
  update public.stageplot_condivisi_eventi set quando = now() - interval '25 hours';
  perform t.ok(t.u(A, $$select public.cnd_invita('10000000-0000-0000-0000-0000000000a2', 'p31@esempio.test', 'guarda', '{palco}')$$), 'il giorno dopo si riprende');
  delete from public.stageplot_condivisi;
end $t$;

-- ── due inviti a indirizzi diversi che portano alla stessa persona; il titolare che si accetta da solo
do $t$ declare A uuid := '00000000-0000-0000-0000-0000000000a1'; B uuid := '00000000-0000-0000-0000-0000000000b1'; i uuid; j uuid; begin
  i := (t.u(A, $$select public.cnd_invita('10000000-0000-0000-0000-0000000000a1', 'collab@esempio.test', 'guarda', '{palco}')$$) ->> 'id')::uuid;
  j := (t.u(A, $$select public.cnd_invita('10000000-0000-0000-0000-0000000000a1', 'collab2@esempio.test', 'guarda', '{palco,nomi}')$$) ->> 'id')::uuid;
  perform t.ok(t.u(B, format('select public.cnd_rispondi(%L, true)', i)), 'primo indirizzo');
  update auth.users set email = 'collab2@esempio.test' where id = B;
  perform t.err(t.u(B, format('select public.cnd_rispondi(%L, true)', j)), 'gia_dentro', 'secondo indirizzo');
  perform t.ok(t.legge(B), 'dopo l''accettazione comanda l''account, non l''indirizzo');
  update auth.users set email = 'collab@esempio.test' where id = B;
  j := (t.u(A, $$select public.cnd_invita('10000000-0000-0000-0000-0000000000a1', 'collab2@esempio.test', 'guarda', '{palco}')$$) ->> 'id')::uuid;
  update auth.users set email = 'collab2@esempio.test' where id = A;
  perform t.err(t.u(A, format('select public.cnd_rispondi(%L, true)', j)), 'gia_dentro', 'il titolare non diventa collaboratore di sé stesso');
  update auth.users set email = 'titolare@esempio.test' where id = A;
  -- 13. progetto duplicato: nessun collaboratore ereditato
  insert into public.stageplot_projects (id, user_id, title, data) select '10000000-0000-0000-0000-0000000000a9', user_id, title, data from public.stageplot_projects where id = '10000000-0000-0000-0000-0000000000a1';
  assert t.legge(B, '10000000-0000-0000-0000-0000000000a9') ->> 'ok' = 'false', 'la copia non si vede';
  assert t.legge(B) ->> 'titolo' = 'Serata tel', 'il titolo esce ripulito: ' || coalesce(t.legge(B) ->> 'titolo', '-');
  assert t.u(A, 'select public.cnd_chi(''10000000-0000-0000-0000-0000000000a9'')') -> 'condivisi' = '[]', 'la copia non ha collaboratori';
end $t$;

-- ── account e progetti cancellati, pulizie
do $t$ declare A uuid := '00000000-0000-0000-0000-0000000000a1'; B uuid := '00000000-0000-0000-0000-0000000000b1'; C uuid := '00000000-0000-0000-0000-0000000000c1'; i uuid; v text; begin
  insert into public.bgl_pubblico (user_id) values (B), (C);
  assert not public.bgl_account_solo_biglietteria(B), 'chi collabora non è «solo biglietteria»'; assert public.bgl_account_solo_biglietteria(C), 'chi non collabora sì';
  insert into public.stageplot_condivisi (project_id, email, user_id, parti, stato) values ('10000000-0000-0000-0000-0000000000a2', 'altro@esempio.test', C, '{palco}', 'attivo') returning id into i;
  assert not public.bgl_account_solo_biglietteria(C), 'chi collabora, anche senza registro, non è «solo biglietteria»';
  assert public.cnd_membro(C, '10000000-0000-0000-0000-0000000000a2') and not public.cnd_membro(C, '10000000-0000-0000-0000-0000000000a1') and not public.cnd_membro(A, '10000000-0000-0000-0000-0000000000a2')
     and not public.cnd_membro(null, '10000000-0000-0000-0000-0000000000a2'), 'cnd_membro: solo il suo account, solo quel progetto';
  delete from public.stageplot_condivisi where id = i;
  insert into public.stageplot_condivisi_prova values (C); assert not public.bgl_account_solo_biglietteria(C), 'chi è in prova no'; delete from public.stageplot_condivisi_prova where user_id = C;
  insert into public.stageplot_condivisi_eventi (condiviso_id, project_id, chi, cosa) select id, project_id, C, 'tolto' from public.stageplot_condivisi limit 1;
  assert not public.bgl_account_solo_biglietteria(C), 'chi è nel registro no'; delete from public.stageplot_condivisi_eventi where chi = C;
  delete from public.bgl_pubblico where user_id in (B, C);
  -- 13. collaboratore cancellato: account e indirizzo svuotati, riga chiusa, registro senza di lui
  select id into i from public.stageplot_condivisi where user_id = B and stato = 'attivo';
  delete from auth.users where id = B;
  assert (select (email is null, user_id is null, stato, chiuso_il is not null)::text from public.stageplot_condivisi where id = i) = '(t,t,uscito,t)', 'account cancellato: ' || (select x::text from public.stageplot_condivisi x where id = i);
  assert (select cosa from public.stageplot_condivisi_eventi order by id desc limit 1) = 'account_tolto' and not exists (select 1 from public.stageplot_condivisi_eventi where chi = B), 'registro';
  insert into auth.users (id, email, email_confirmed_at) values (B, 'collab@esempio.test', now()); perform t.chiuso(B, 'un account nuovo con lo stesso indirizzo non rientra');
  -- pulizia: scaduti segnati, indirizzi svuotati dopo 30 giorni, aperti intatti
  select id into i from public.stageplot_condivisi where stato = 'invitato';
  update public.stageplot_condivisi set scade_il = now() - interval '1 minute' where id = i;
  assert public.cnd_pota() = 1, 'pota: uno scaduto'; assert (select stato from public.stageplot_condivisi where id = i) = 'scaduto' and (select email is not null from public.stageplot_condivisi where id = i), 'scaduto, indirizzo ancora lì';
  update public.stageplot_condivisi set chiuso_il = now() - interval '31 days' where id = i;
  perform t.ok(t.u(A, $$select public.cnd_invita('10000000-0000-0000-0000-0000000000a1', 'collab@esempio.test', 'guarda', '{palco}')$$), 'uno aperto');
  update public.stageplot_condivisi set chiuso_il = now() - interval '31 days' where stato = 'invitato';   -- una data di chiusura rimasta su un invito aperto non lo svuota
  assert public.cnd_pota() = 1, 'pota: un indirizzo';
  assert (select email is null from public.stageplot_condivisi where id = i), 'dopo 30 giorni l''indirizzo se ne va';
  assert (select count(*) from public.stageplot_condivisi where stato = 'invitato' and email = 'collab@esempio.test') = 1, 'gli aperti restano';
  select pg_get_functiondef('public.stageplot_purge_expired()'::regprocedure) into v; assert v like '%public.cnd_pota()%' and v like '%public.invii_pota()%', 'la pulizia giornaliera la chiama';
  -- progetto cancellato e titolare cancellato: sparisce tutto
  delete from public.stageplot_projects where id = '10000000-0000-0000-0000-0000000000a1';
  assert (select count(*) from public.stageplot_condivisi) = 0 and (select count(*) from public.stageplot_condivisi_eventi) = 0, 'progetto cancellato';
  perform t.ok(t.u(A, $$select public.cnd_invita('10000000-0000-0000-0000-0000000000a2', 'collab@esempio.test', 'guarda', '{palco}')$$), 'un altro');
  delete from public.stageplot_schede where user_id = A; delete from public.stageplot_scheda_sezioni where user_id = A; delete from public.stageplot_projects where user_id = A;   -- nel guscio la chiave dei progetti non è a cascata sull'account
  delete from auth.users where id = A;
  assert (select count(*) from public.stageplot_condivisi) = 0 and (select count(*) from public.stageplot_condivisi_prova) = 0, 'titolare cancellato';
end $t$;

-- ── rilettura indipendente (29/12): ciò che usciva e non doveva
do $t$ declare x text; begin
  foreach x in array array['Serata FH-874-SK', 'Serata FH 874 SK', 'Festa £300', 'Festa CHF 300', 'Serata, PIN 4821 cancello', 'Codice 4821', 'Pranzo, allergici: Ugo', 'Serata RSSMRA80A01H501U', 'Serata 347:111:2233', 'Serata 3_4_7_1_1_1_2', 'Serata 347|111|2233', 'Serata ３４７１１１２２３３', 'rimborso 300', 'Festa cod. cancello 4821', 'Combinazione cancello 4821', 'PSW 4821', 'Chiave sotto il vaso', 'Serata TV 123456', 'vegani: Ugo', 'trecento a testa', 'nota privata: non dirlo a Ugo', 'Serata 347 1951 2033', 'Serata 347|1951|2033', 'Serata 1951|2033|347', 'Serata 345|11|2033', 'PIN 1984', 'Festa cancello 1984', 'codice 2045', 'PIN 12 34', 'porta 1984', 'portone 4821', 'wifi: 1984', 'pass 1984', 'serratura 4821', '34, 71, 11, 22, 33 maggio', '34, 11, 22, 23, 24 maggio', '12, 34, 56, 78, 90 gennaio', 'Serata 1951 2033 347'] loop
    assert coalesce(public.cnd_testo(x, 120), 'Serata') = 'Serata', 'esce: ' || x || ' → ' || public.cnd_testo(x, 120);
  end loop;
  foreach x in array array['evil.zip', 'evil.foo/x', 'evil.ru/x', 'evil.cloud/login', 'bit.ai/x'] loop assert public.cnd_testo('Serata ' || x, 120) = 'Serata', 'indirizzo web: ' || public.cnd_testo('Serata ' || x, 120); end loop;
  foreach x in array array['Concerto 31/12/2026 21:00', 'Stagione 2026/27', '80 anni di canzoni', 'Teatro Prova, Via Roma 12, 31033 Castelfranco', 'Opera n. 5', 'Verdi 1813-1901', 'Beatles 1962–1970', 'Queen 1975 2025', 'Concerto 31 12 2026', 'Tour 28, 29, 30, 31 dicembre', 'Codice Rosso', 'Pin Floyd'] loop
    assert public.cnd_testo(x, 120) = x, 'perso: ' || x || ' → ' || coalesce(public.cnd_testo(x, 120), 'null');
  end loop;
end $t$;
do $t$ declare A uuid := '00000000-0000-0000-0000-00000000d101'; B uuid := '00000000-0000-0000-0000-00000000d102'; P uuid := '10000000-0000-0000-0000-0000000000f1'; i1 uuid; i2 uuid; r jsonb; v jsonb; begin
  insert into auth.users (id, email, email_confirmed_at) values (A, 'titolare2@esempio.test', now()), (B, 'rilett@esempio.test', now());
  insert into public.stageplot_projects (id, user_id, title, data) values (P, A, 'Riletto', '{"variants":[{"id":"V1","name":"Versione 1","state":{"_v":5,"items":[]}}],"active":"V1"}');
  update public.mcp_impostazioni set valore = 1 where chiave = 'condivisi';
  i1 := (t.ok(t.u(A, format('select public.cnd_invita(%L, ''rilett@esempio.test'', ''guarda'', ''{scaletta}'')', P)), 'invito') ->> 'id')::uuid;
  i2 := (t.ok(t.u(A, format('select public.cnd_invita(%L, ''rilett2@esempio.test'', ''guarda'', ''{scaletta}'')', P)), 'secondo invito') ->> 'id')::uuid;
  perform t.ok(t.u(B, format('select public.cnd_rispondi(%L, true)', i1)), 'accetta il primo');
  -- le note della scaletta
  v := '{"voci":[{"id":"s1","tipo":"brano","titolo":"Prova","canta":"Pia","note_fonico":"radio blu","ora":"21:10","fonte":"SENT_FONTE 27/12 14:30","note":"SENT_COMMENTO","stato":"ok"}]}';
  insert into public.stageplot_schede (project_id, user_id) values (P, A) on conflict do nothing;
  insert into public.stageplot_scheda_sezioni (project_id, user_id, sezione, testo) values (P, A, 'scaletta', public.sp_scaletta_md(v)) on conflict (project_id, sezione) do update set testo = excluded.testo;
  assert public.sp_scaletta_md(v) like '%SENT_FONTE%SENT_COMMENTO%', 'il caso è quello vero';
  r := public.cnd_dati(B, P); assert r ->> 'scaletta_note' = 'false', 'senza spazio le note non sono leggibili';
  insert into public.stageplot_spazi (project_id, spazio, user_id, dati) values (P, 'scaletta', A, v);
  assert public.cnd_dati(B, P) ->> 'scaletta_note' = 'false', 'note spente di serie';
  update public.stageplot_condivisi set parti = parti || '{note}'::text[] where id = i1;
  r := public.cnd_dati(B, P);
  assert r ->> 'scaletta_note' = 'true' and r::text not like '%SENT_%' and r #>> '{sezioni,scaletta}' like '%Prova%radio blu · 21:10%', 'note della scaletta: ' || (r -> 'sezioni')::text;
  update public.stageplot_scheda_sezioni set testo = testo || E'\n| 2 | Altro | | SENT_MANO |' where project_id = P and sezione = 'scaletta';
  assert public.cnd_dati(B, P) ->> 'scaletta_note' = 'false', 'testo cambiato a mano: non viene dallo spazio';
  -- il secondo invito alla stessa persona si chiude da solo
  update auth.users set email = 'rilett2@esempio.test' where id = B;
  perform t.err(t.u(B, format('select public.cnd_rispondi(%L, true)', i2)), 'gia_dentro', 'secondo indirizzo');
  assert (select stato from public.stageplot_condivisi where id = i2) = 'rifiutato', 'il secondo invito si chiude';
  assert t.u(A, format('select public.cnd_togli(%L)', i1)) ->> 'inviti_aperti' = '0', 'togli conta gli inviti aperti';
  perform t.err(t.u(B, format('select public.cnd_rispondi(%L, true)', i2)), 'non_trovato', 'dopo «Togli» non rientra');
  assert public.cnd_dati(B, P) ->> 'ok' = 'false', 'fuori';
  update auth.users set email = 'rilett@esempio.test' where id = B;
  delete from public.stageplot_projects where id = P;
end $t$;

-- ── interruttore a 2: solo le persone in elenco, tutte e due. T titolare, U invitato, V un terzo fuori elenco con il link in mano
do $t$ declare T uuid := '00000000-0000-0000-0000-00000000d201'; U uuid := '00000000-0000-0000-0000-00000000d202'; V uuid := '00000000-0000-0000-0000-00000000d203'; P uuid := '10000000-0000-0000-0000-0000000000d2'; i uuid; j uuid; r jsonb; n int; begin
  insert into auth.users (id, email, email_confirmed_at) values (T, 'prova-t@esempio.test', now()), (U, 'prova-u@esempio.test', now()), (V, 'prova-v@esempio.test', now());
  insert into public.stageplot_projects (id, user_id, title, data) values (P, T, 'In prova', '{"variants":[{"id":"V1","name":"Versione 1","state":{"_v":5,"items":[]}}],"active":"V1"}');
  delete from public.stageplot_condivisi_prova; insert into public.stageplot_condivisi_prova values (T), (U); update public.mcp_impostazioni set valore = 2 where chiave = 'condivisi';
  -- invitare
  select count(*) into n from public.stageplot_condivisi;
  perform t.err(t.u(T, format('select public.cnd_invita(%L, ''prova-v@esempio.test'', ''guarda'', ''{palco}'')', P)), 'fuori_prova', 'account fuori elenco');
  perform t.err(t.u(T, format('select public.cnd_invita(%L, ''prova-nessuno@esempio.test'', ''guarda'', ''{palco}'')', P)), 'fuori_prova', 'indirizzo senza account');
  assert (select count(*) from public.stageplot_condivisi) = n, 'un invito rifiutato non lascia righe';
  i := (t.ok(t.u(T, format('select public.cnd_invita(%L, '' PROVA-U@esempio.test '', ''guarda'', ''{palco}'')', P)), 'in elenco si invita') ->> 'id')::uuid;
  -- il terzo ha il link: non vede, non accetta, non legge
  assert t.u(V, 'select public.cnd_miei()') = '{"ok":true,"attivo":false,"inviti":[],"concerti":[]}'::jsonb, 'terzo: elenco vuoto';
  perform t.err(t.u(V, format('select public.cnd_rispondi(%L, true)', i)), 'altro_indirizzo', 'terzo: il link non basta'); perform t.err(t.legge(V, P), 'non_trovato', 'terzo: non legge'); assert t.segno(V, P) is null, 'terzo: nemmeno il segno';
  perform t.err(t.legge(V, P, i), 'non_trovato', 'terzo: nemmeno come prova');
  -- un invito nato quando era per tutti, verso chi non è in elenco
  update public.mcp_impostazioni set valore = 1 where chiave = 'condivisi';
  j := (t.ok(t.u(T, format('select public.cnd_invita(%L, ''prova-v@esempio.test'', ''guarda'', ''{palco}'')', P)), 'per tutti si invita') ->> 'id')::uuid;
  assert jsonb_array_length(t.u(V, 'select public.cnd_miei()') -> 'inviti') = 1, 'per tutti: si vede';
  update public.mcp_impostazioni set valore = 2 where chiave = 'condivisi';
  assert t.u(V, 'select public.cnd_miei()') -> 'inviti' = '[]' and public.cnd_miei_per(V) -> 'inviti' = '[]' and not public.cnd_invitato(V, j), 'fuori elenco: il suo invito non si vede';
  perform t.err(t.u(V, format('select public.cnd_rispondi(%L, true)', j)), 'non_trovato', 'fuori elenco: non accetta');
  assert (select stato from public.stageplot_condivisi where id = j) = 'invitato', 'fuori elenco: niente è cambiato';
  -- chi è in elenco: vede, accetta, legge
  assert jsonb_array_length(t.u(U, 'select public.cnd_miei()') -> 'inviti') = 1, 'in elenco: vede l''invito';
  perform t.ok(t.u(U, format('select public.cnd_rispondi(%L, true)', i)), 'in elenco: accetta'); perform t.ok(t.legge(U, P), 'in elenco: legge'); assert t.segno(U, P) is not null, 'in elenco: il segno';
  -- tolto dall'elenco dopo aver accettato: smette subito, e può sempre uscire
  delete from public.stageplot_condivisi_prova where user_id = U;
  perform t.err(t.legge(U, P), 'non_trovato', 'tolto dall''elenco: non legge'); assert t.segno(U, P) is null and not public.cnd_membro(U, P), 'tolto dall''elenco: nemmeno il segno';
  assert t.u(U, 'select public.cnd_miei()') = '{"ok":true,"attivo":false,"inviti":[],"concerti":[]}'::jsonb, 'tolto dall''elenco: elenco vuoto';
  insert into public.stageplot_condivisi_prova values (U); perform t.ok(t.legge(U, P), 'rimesso: legge di nuovo');
  delete from public.stageplot_condivisi_prova where user_id = T; perform t.err(t.legge(U, P), 'non_trovato', 'tolto il titolare: non legge più nessuno');
  delete from public.stageplot_condivisi_prova where user_id = U; perform t.ok(t.u(U, format('select public.cnd_esci(%L)', P)), 'fuori elenco: può uscire');
  delete from public.stageplot_projects where id = P; delete from auth.users where id in (T, U, V); update public.mcp_impostazioni set valore = 1 where chiave = 'condivisi';
end $t$;
