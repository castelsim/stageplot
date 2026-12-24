-- dati INVENTATI
insert into auth.users (id) values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');
insert into public.stageplot_projects (id, user_id, title, data) values
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','Concerto Alfa', '{"evDate":"2026-12-27","evTime":"18:00","luogo":"Teatro Finto","titolo":"Alfa"}'),
 ('10000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-00000000000a','Concerto Beta', '{}'),
 ('10000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-00000000000a','Concerto Gamma', '{}'),
 ('10000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-00000000000a','Copia Alfa', '{}'),
 ('10000000-0000-0000-0000-000000000005','00000000-0000-0000-0000-00000000000b','Altro account', '{"evDate":"2026-12-28","luogo":"Sala Altrui"}'),
 ('10000000-0000-0000-0000-000000000006','00000000-0000-0000-0000-00000000000a','Cestinato', '{"evDate":"2026-12-29","luogo":"Sala Cestino"}'),
 ('10000000-0000-0000-0000-000000000007','00000000-0000-0000-0000-00000000000a','Copia Beta', '{}'),
 ('10000000-0000-0000-0000-000000000008','00000000-0000-0000-0000-00000000000a','Due alternative', '{"active":"v2","variants":[{"id":"v1","state":{"evDate":"2026-01-01","luogo":"Sala Uno"}},{"id":"v2","state":{"evDate":"2026-06-06","evTime":"21:00","luogo":"Sala Due"}}]}');
update public.stageplot_projects set deleted_at = now() where id = '10000000-0000-0000-0000-000000000006';

create or replace function pg_temp.come(u text, oauth boolean default false) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', u, true);
  perform set_config('request.jwt.claims', case when oauth then json_build_object('sub', u, 'client_id', 'app-finta')::text else json_build_object('sub', u)::text end, true);
end $$;

do $t$
declare a text := '00000000-0000-0000-0000-00000000000a'; b text := '00000000-0000-0000-0000-00000000000b';
  P1 text := '10000000-0000-0000-0000-000000000001'; P2 text := '10000000-0000-0000-0000-000000000002'; P3 text := '10000000-0000-0000-0000-000000000003';
  P8 text := '10000000-0000-0000-0000-000000000008'; P4 text := '10000000-0000-0000-0000-000000000004'; P5 text := '10000000-0000-0000-0000-000000000005'; P7 text := '10000000-0000-0000-0000-000000000007';
  r jsonb; v integer; n integer; txt text;
begin
  perform pg_temp.come(a);
  -- 0. prima di ogni scheda: gli eventi vengono dai DOCUMENTI con la regola della 0119/0121 (alternativa ATTIVA), e la lista NON apre schede
  r := public.scheda_eventi_miei();
  assert (r ->> 'ok')::boolean, 'ok: ' || r::text;
  assert (select e from jsonb_array_elements(r -> 'eventi') e where e ->> 'id' = P1) = jsonb_build_object('id', P1, 'data', '2026-12-27', 'ora', '18:00', 'luogo', 'Teatro Finto'), 'alfa dal documento: ' || r::text;
  assert (select e from jsonb_array_elements(r -> 'eventi') e where e ->> 'id' = P8) = jsonb_build_object('id', P8, 'data', '2026-06-06', 'ora', '21:00', 'luogo', 'Sala Due'),
    'due alternative: conta la ATTIVA (la seconda), non variants[0]: ' || r::text;
  assert not exists (select 1 from jsonb_array_elements(r -> 'eventi') e where e ->> 'id' in (P2, P3, P5, '10000000-0000-0000-0000-000000000006')), 'senza data né luogo, altrui e cestino non compaiono: ' || r::text;
  assert not exists (select 1 from public.stageplot_schede), 'scheda_eventi_miei non apre schede';
  -- 1. si apre la scheda di Alfa (riempimento dal documento) e si corregge Info a mano
  r := public.scheda_leggi(P1::uuid);
  assert (r ->> 'ok')::boolean, 'leggi: ' || r::text;
  v := (select (z ->> 'versione')::int from jsonb_array_elements(r -> 'sezioni') z where z ->> 'sezione' = 'info');
  r := public.scheda_aggiorna(P1::uuid, 'info', E'Evento: Concerto Alfa\nData: 28/12/2026 (domenica)\nOra: 18.30\nLuogo: Teatro Vero Finto', v);
  assert (r ->> 'ok')::boolean, 'aggiorna: ' || r::text;
  -- conflitto: la stessa versione letta di nuovo = versione_cambiata, con il testo attuale
  r := public.scheda_aggiorna(P1::uuid, 'info', 'Data: 01/01/2027', v);
  assert r ->> 'errore' = 'versione_cambiata' and r ->> 'testo_attuale' like '%Teatro Vero Finto%', 'conflitto: ' || r::text;
  -- 2. eventi dalla scheda: solo Alfa, data/ora/luogo della scheda; non Beta (nessuna scheda), non altri, non cestino
  perform public.scheda_leggi(P2::uuid);   -- Beta: scheda con info vuota
  perform pg_temp.come(b); perform public.scheda_leggi(P5::uuid); perform pg_temp.come(a);
  -- un progetto finito nel Cestino con la sua scheda (la scheda restava: si cancella solo con «elimina per sempre»)
  insert into public.stageplot_schede (project_id, user_id, revisione) values ('10000000-0000-0000-0000-000000000006', a::uuid, 1);
  insert into public.stageplot_scheda_sezioni (project_id, sezione, user_id, testo) values ('10000000-0000-0000-0000-000000000006', 'info', a::uuid, E'Data: 29/12/2026\nLuogo: Sala Cestino');
  r := public.scheda_eventi_miei();
  -- Alfa: la data della scheda (28/12) e quella del documento (27/12) sono diverse → discordi, mai scelta; il luogo è PRIMA quello del documento (come la 0121)
  assert (select e from jsonb_array_elements(r -> 'eventi') e where e ->> 'id' = P1) = jsonb_build_object('id', P1, 'luogo', 'Teatro Finto',
    'date_discordi', jsonb_build_object('documento', '2026-12-27', 'scheda', '2026-12-28'), 'ore_discordi', jsonb_build_object('documento', '18:00', 'scheda', '18:30')), 'alfa discordi: ' || r::text;
  -- Beta: il documento non dice niente, la scheda sì → data, ora e luogo della scheda
  perform public.scheda_aggiorna(P2::uuid, 'info', E'Data: 30/12/2026\nOra: 20:15\nLuogo: Sala Solo Scheda', (select (z ->> 'versione')::int from jsonb_array_elements(public.scheda_leggi(P2::uuid) -> 'sezioni') z where z ->> 'sezione' = 'info'));
  r := public.scheda_eventi_miei();
  assert (select e from jsonb_array_elements(r -> 'eventi') e where e ->> 'id' = P2) = jsonb_build_object('id', P2, 'data', '2026-12-30', 'ora', '20:15', 'luogo', 'Sala Solo Scheda'), 'beta dalla scheda: ' || r::text;
  assert r::text not like '%0000000005%' and r::text not like '%0000000006%', 'altrui e cestino non compaiono: ' || r::text;

  -- 3. copia: Alfa → Copia Alfa
  perform public.scheda_aggiorna(P1::uuid, 'logistica', 'Camerini: due, al piano terra', (select (z ->> 'versione')::int from jsonb_array_elements(public.scheda_leggi(P1::uuid) -> 'sezioni') z where z ->> 'sezione' = 'logistica'));
  r := public.scheda_copia(P1::uuid, P4::uuid);
  assert (r ->> 'ok')::boolean and (r ->> 'copiata')::boolean, 'copia: ' || r::text;
  assert (select revisione from public.stageplot_schede where project_id = P4::uuid) = 1, 'la copia parte dalla revisione 1';
  assert (select count(*) from public.stageplot_scheda_sezioni where project_id = P4::uuid) = 9, 'nove sezioni';
  assert (select testo from public.stageplot_scheda_sezioni where project_id = P4::uuid and sezione = 'logistica') = 'Camerini: due, al piano terra', 'logistica copiata';
  assert (select testo from public.stageplot_scheda_sezioni where project_id = P4::uuid and sezione = 'note') ~ '^- [0-9]{2}/[0-9]{2}/[0-9]{4} [0-9]{2}:[0-9]{2} — Scheda copiata da «Concerto Alfa»$', 'riga copiata da: ' || (select testo from public.stageplot_scheda_sezioni where project_id = P4::uuid and sezione = 'note');
  assert (select count(*) from public.stageplot_scheda_storico where project_id = P4::uuid and revisione <> 1) = 0, 'nessuna cronologia dell''originale';
  assert (select count(*) from public.stageplot_scheda_sezioni where project_id = P4::uuid and versione <> 1) = 0, 'versione 1 ovunque';
  -- l'originale è intatto (revisione e testo)
  assert (select revisione from public.stageplot_schede where project_id = P1::uuid) = 3, 'originale: revisione intatta';
  assert (select testo from public.stageplot_scheda_sezioni where project_id = P1::uuid and sezione = 'note') !~ 'copiata', 'originale: nota non toccata';
  -- la cronologia della copia: una riga per sezione con testo, tutte «riempimento» e revisione 1
  r := public.scheda_cronologia(P4::uuid);
  assert jsonb_array_length(r -> 'revisioni') = 1 and r #>> '{revisioni,0,tipo}' = 'riempimento', 'cronologia copia: ' || r::text;
  -- 4. rifiuti
  assert public.scheda_copia(P1::uuid, P4::uuid) ->> 'errore' = 'scheda_gia_presente', 'seconda copia rifiutata';
  assert public.scheda_copia(P1::uuid, P1::uuid) ->> 'errore' = 'forma_non_valida', 'stesso progetto';
  assert public.scheda_copia(P1::uuid, P5::uuid) ->> 'errore' = 'non_trovato', 'copia verso progetto altrui';
  assert public.scheda_copia(P5::uuid, P7::uuid) ->> 'errore' = 'non_trovato', 'originale altrui';
  assert public.scheda_copia(P1::uuid, '10000000-0000-0000-0000-0000000000ff'::uuid) ->> 'errore' = 'non_trovato', 'copia inesistente';
  r := public.scheda_copia(P3::uuid, P7::uuid);   -- Gamma non ha scheda
  assert (r ->> 'ok')::boolean and not (r ->> 'copiata')::boolean and r ->> 'motivo' = 'originale_senza_scheda', 'origine senza scheda: ' || r::text;
  assert not exists (select 1 from public.stageplot_schede where project_id = P7::uuid), 'nessuna scheda creata a vuoto';
  -- 5. ripristino e cronologia dall'app (rev 1 = riempimento, la 2 info, la 3 logistica)
  r := public.scheda_ripristina(P1::uuid, 1, 'info');
  assert (r ->> 'ok')::boolean and r ->> 'revisione' = '4', 'ripristino: ' || r::text;
  assert (select testo from public.stageplot_scheda_sezioni where project_id = P1::uuid and sezione = 'info') like '%Data: 27/12/2026%', 'info tornata al riempimento';
  -- 6. i token OAuth sono respinti (403) da tutte le funzioni dell'app
  perform pg_temp.come(a, true);
  declare f text; sqls text[] := array[
    'select public.scheda_eventi_miei()', 'select public.scheda_copia(''' || P1 || '''::uuid, ''' || P7 || '''::uuid)',
    'select public.scheda_leggi(''' || P1 || '''::uuid)', 'select public.scheda_aggiorna(''' || P1 || '''::uuid, ''note'', ''x'', 1)',
    'select public.scheda_cronologia(''' || P1 || '''::uuid)', 'select public.scheda_ripristina(''' || P1 || '''::uuid, 1)',
    'select public.scheda_nota(''' || P1 || '''::uuid, ''x'')'];
  begin
    foreach f in array sqls loop
      begin execute f; raise exception 'NON respinta: %', f;
      exception when sqlstate 'PT403' then null; end;
    end loop;
  end;
  perform pg_temp.come(a);
  -- 7. senza sessione: non_autenticato
  perform set_config('request.jwt.claim.sub', '', true); perform set_config('request.jwt.claims', '{}', true);
  assert public.scheda_eventi_miei() ->> 'errore' = 'non_autenticato' and public.scheda_copia(P1::uuid, P7::uuid) ->> 'errore' = 'non_autenticato', 'senza sessione';
end $t$;

-- permessi: anon non può eseguirle; authenticated sì
do $t$ begin
  assert not has_function_privilege('anon', 'public.scheda_eventi_miei()', 'execute'), 'anon eventi';
  assert not has_function_privilege('anon', 'public.scheda_copia(uuid, uuid)', 'execute'), 'anon copia';
  assert has_function_privilege('authenticated', 'public.scheda_eventi_miei()', 'execute') and has_function_privilege('authenticated', 'public.scheda_copia(uuid, uuid)', 'execute'), 'authenticated sì';
end $t$;
