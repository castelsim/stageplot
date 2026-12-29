-- 0160: il titolo del progetto passa dalla maschera in ogni lettura dell'assistente. Dati INVENTATI.
insert into auth.users (id) values ('00000000-0000-0000-0000-00000000000a') on conflict do nothing;
insert into public.stageplot_projects (id, user_id, title, data) values
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','2027 01 10 Alfa Ada 345 1234567', '{"variants":[{"id":"V1","name":"Scena 1","state":{"evDate":"2027-01-10","luogo":"Sala Prova","stage":{"w":800,"d":600},"items":[{"id":"i1","type":"leggio","label":"RX 1234567","x":100,"y":100}]}}]}'),
 ('10000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-00000000000a','01.01.27 Beta, stagione 2026-2027', '{"evDate":"2027-01-11","variants":[]}');

-- ═══ 1. la maschera dei titoli: date e stagioni intere, telefoni oscurati
do $t$
declare t text; c text[];
begin
  foreach t in array array['2026 10 09 Prova', '2026-12-15 Teatro', '20261215 Teatro', '15122026 Teatro', '15 12 2026 Teatro', '15-12-2026', '9 10 2026 Prova', '2026-1-10 Prova', '15 / 12 / 2026 Teatro', E'15\u201112\u20112026', '15-12-2026 21:00', '2026 12 15 21.00 Teatro',
                           '09:30 15-12-2026', '01.01.27 Capodanno', 'Capodanno 01/01/2027', 'Stagione 2026-2027', '2026/2027', 'Stagione 2026 2027', 'Verdi 1813-1901 Gala', 'Banda 1876-2026', E'2026\u00a010\u00a009 X', '2027-01-01 / 2027-01-03', '31-12-2026 01-01-2027',
                           '15-12-2026 40 elementi', '15 12 2026 10x8', 'Stagione 2026-2027 10 concerti', 'Estate 2026 10-07-2026', 'Sala 2 2026 12 15', 'Atto 3 - 15 12 2026', '10-11 12 2026', '2026 12 31 2027 01 01', '02-12-2026 21.00', '02-12-2026 / 06-12-2026', '21:02 15-12-2026', 'ore 21.00 - 15-12-2026', 'Concerto 12', 'Alfa', ''] loop
    assert public.sch_maschera_titolo(t) = t, 'cambiato: ' || t || ' → ' || public.sch_maschera_titolo(t);
  end loop;
  foreach c slice 1 in array array[['Ada 345 1234567', 'Ada ••• 4567'], ['2026 10 09 Ada 345 1234567', '2026 10 09 Ada ••• 4567'], ['2026 10 09 345 1234567', '2026 10 09 ••• 4567'], ['15 12 2026 345 1234567', '15 12 2026 ••• 4567'], [E'345\u00a0123\u00a04567', '••• 4567'],
    ['0422 12 10 2026', '••• 2026'], ['345 12 10 2026', '••• 2026'], ['02 12 2026 45', '••• 2645'], ['34520261009', '••• 1009'], ['0422 123456 – stagione 2026-2027', '••• 3456 – stagione 2026-2027'], ['0422 123456 15-12-2026', '••• 3456 15-12-2026'],
    [E'\uE001 Ada 345 1234567', E'\uE001 Ada ••• 4567']] loop
    assert public.sch_maschera_titolo(c[1]) = c[2], 'atteso ' || c[2] || ' → ' || public.sch_maschera_titolo(c[1]);
  end loop;
  t := public.sch_maschera_titolo('Ada 345 1234567 / 02 20121015'); assert t !~ '20121015' and t !~ '1234567', 'due numeri di fila: ' || t;
  t := public.sch_maschera_titolo('15-12-2026 21:00 02 20121015'); assert t !~ '20121015', 'data, ora e numero: ' || t;
  -- un numero che per caso ha la forma di una data, dopo un prefisso: stessa uscita della maschera dei testi
  foreach t in array array['02 - 20121015', '02 / 20121015', '02  20121015', '(02)  20121015', '+45 - 20121015', '+39 0422 12 10 2026', '0039 0422 12 10 2026', '0422 - 12-10-2026', '0422 / 12 10 2026', '+39 0422 (12-10-2026)', '049 - 2010-2012', '347 - 2010-2012', '347 1 2010 2012', '02 1234 2010 2012', 'Sala 2 - 02 20121015', 'ore 21.00 - 0422 12 10 2026', '18:30 02 20121015', '1. 02 20121015', 'n. 12 +45 20121015', '0045 20121015', '0041 79 2010 2012',
                           E'02\u202f20121015', E'02\u200920121015', E'02\u200b20121015', E'02\u201420121015', E'02\u201120121015'] loop
    assert public.sch_maschera_titolo(t) = public.sch_maschera(t) and public.sch_maschera(t) <> t, 'numero leggibile: ' || t || ' → ' || public.sch_maschera_titolo(t);
  end loop;
  assert public.sch_maschera_titolo(null) is null, 'nullo';
end $t$;

-- ═══ 2. ogni lettura
do $t$
declare a uuid := '00000000-0000-0000-0000-00000000000a'; P1 uuid := '10000000-0000-0000-0000-000000000001'; P2 uuid := '10000000-0000-0000-0000-000000000002'; r jsonb; x record; n integer := 0;
  T1 constant text := '2027 01 10 Alfa Ada ••• 4567'; T2 constant text := '01.01.27 Beta, stagione 2026-2027'; prima text;
begin
  select string_agg(title, '|' order by id) into prima from public.stageplot_projects;
  perform public.sch_assicura(a, P1); perform public.sch_assicura(a, P2);
  update public.stageplot_scheda_sezioni set testo = 'zibaldone per tutti' where project_id in (P1, P2) and sezione = 'note';
  for x in select * from (values
    ('mcp_leggi_per', public.mcp_leggi_per(a, P1), public.mcp_leggi_per(a, P2)),
    ('sch_leggi_per', public.sch_leggi_per(a, P1, 'note', false), public.sch_leggi_per(a, P2, 'note', false)),
    ('sch_cerca_corpo', public.sch_cerca_corpo(a, array['zibaldone'], '{}', 10), null),
    ('mcp_elenco_per', public.mcp_elenco_per(a), null),
    ('pe_eventi_per', public.pe_eventi_per(a, '2027-01-01', '2027-01-31', null, null, false), null),
    ('ce_dati_per', public.ce_dati_per(a, '2027-01-01', '2027-01-31', null), null)) z(nome, uno, due) loop
    assert strpos(x.uno::text, T1) > 0, x.nome || ': titolo oscurato: ' || left(x.uno::text, 400);
    assert strpos(x.uno::text || coalesce(x.due::text, ''), T2) > 0, x.nome || ': la data resta';
    assert strpos(x.uno::text, '345 1234567') = 0, x.nome || ': nessun telefono'; n := n + 1;
  end loop;
  assert n = 6, 'letture provate: ' || n;
  -- le etichette del disegno restano come sono
  assert strpos(public.mcp_leggi_per(a, P1)::text, 'RX 1234567') > 0, 'etichetta intera';
  -- con i telefoni interi il titolo torna intero
  assert public.sch_leggi_per(a, P1, 'note', true) ->> 'progetto' = '2027 01 10 Alfa Ada 345 1234567', 'scheda con i telefoni';
  assert strpos(public.pe_eventi_per(a, '2027-01-01', '2027-01-31', null, null, true)::text, 'Ada 345 1234567') > 0, 'eventi con i telefoni';
  -- la ricerca per titolo trova come prima, anche dalla data
  assert jsonb_array_length(public.mcp_elenco_per(a, 'alfa') -> 'progetti') = 1, 'cerca per parola';
  assert jsonb_array_length(public.mcp_elenco_per(a, '2027 01 10') -> 'progetti') = 1, 'cerca per data';
  -- nessuna lettura ha toccato il titolo salvato
  assert (select string_agg(title, '|' order by id) from public.stageplot_projects) = prima, 'titoli salvati intatti';
end $t$;

-- ═══ 3. Cestino: risposta oscurata, titolo salvato intero; la seconda volta uguale
do $t$
declare a uuid := '00000000-0000-0000-0000-00000000000a'; r jsonb; v uuid;
begin
  r := public.mcp_crea_per(a, 'Bozza Ada 345 1234567', '{"_doc":1,"_v":5,"variants":[{"id":"V1","state":{}}]}'::jsonb); v := (r ->> 'id')::uuid;
  assert v is not null, r::text;
  for i in 1 .. 2 loop
    r := public.mcp_cestina_per(a, v); assert r ->> 'titolo' = 'Bozza Ada ••• 4567' and (r ->> 'gia_nel_cestino')::boolean = (i = 2), r::text;
  end loop;
  assert (select title from public.stageplot_projects where id = v) = 'Bozza Ada 345 1234567', 'titolo salvato intero';
end $t$;

-- ═══ 4. permessi (la revoca di `mcp_leggi_per` sta nella 0104, che questo banco non carica): nessuna di queste funzioni è chiamabile da chi non è il server
do $t$
declare f record; n integer := 0;
begin
  for f in select p.oid, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('sch_maschera_titolo', 'mcp_elenco_voce', 'sch_leggi_per', 'sch_cerca_corpo', 'mcp_cestina_per', 'pe_eventi_per', 'ce_dati_per') loop
    assert not has_function_privilege('anon', f.oid, 'execute') and not has_function_privilege('authenticated', f.oid, 'execute'), 'permesso di troppo: ' || f.proname; n := n + 1;
  end loop;
  assert n = 7, 'funzioni: ' || n;
  assert has_function_privilege('service_role', 'public.sch_maschera_titolo(text)', 'execute'), 'il server la esegue';
end $t$;
