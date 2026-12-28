-- C4 (25/12/2026): ricerche e filtri. Dati INVENTATI. Difetto 7 (pe_filtra: numero di brano, parola scartata) e 8 (cerca_schede: nome della sezione, ripiego, 7 parole, ordine prima del limite).
insert into auth.users (id) values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');
insert into public.stageplot_projects (id, user_id, title, data) values
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','Concerto Alfa', '{"evDate":"2027-01-10","luogo":"Sala Prova"}'),
 ('10000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-00000000000a','Concerto Beta', '{"evDate":"2027-01-05","luogo":"Sala Test"}'),
 ('10000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-00000000000b','Altro account', '{"evDate":"2027-01-12"}'),
 ('10000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-00000000000a','Cestinato', '{"evDate":"2027-01-11"}');
update public.stageplot_projects set deleted_at = now() where id = '10000000-0000-0000-0000-000000000004';

do $t$
declare a uuid := '00000000-0000-0000-0000-00000000000a'; b uuid := '00000000-0000-0000-0000-00000000000b';
  P1 uuid := '10000000-0000-0000-0000-000000000001'; P2 uuid := '10000000-0000-0000-0000-000000000002'; P3 uuid := '10000000-0000-0000-0000-000000000003'; P4 uuid := '10000000-0000-0000-0000-000000000004';
  scal text; r jsonb; n integer; i integer;
begin
  perform public.sch_assicura(a, P1); perform public.sch_assicura(a, P2); perform public.sch_assicura(b, P3);
  scal := E'| N° | Titolo | Chi canta | Note |\n|---|---|---|---|';
  for i in 1 .. 20 loop scal := scal || E'\n| ' || i || ' | Brano numero ' || i || ' | Voce ' || (i % 3) || ' | orchestra 17:00 |'; end loop;
  update public.stageplot_scheda_sezioni set testo = scal where project_id = P1 and sezione = 'scaletta';
  update public.stageplot_scheda_sezioni set testo = E'Piero: canale 1 (vocalist uno)\nGino: canale 2 (vocalist due)\nMix archi: canale 9' where project_id = P1 and sezione = 'mixerini';
  update public.stageplot_scheda_sezioni set testo = 'Portare zibaldone per tutti' where project_id = P1 and sezione = 'note';
  update public.stageplot_scheda_sezioni set testo = 'Portare zibaldone anche qui', aggiornato_il = now() + interval '1 hour' where project_id = P2 and sezione = 'note';
  update public.stageplot_scheda_sezioni set testo = 'zibaldone altrui' where project_id = P3 and sezione = 'note';

  -- ── difetto 7: pe_filtra
  r := public.pe_filtra(scal, 'scaletta', '7', false);
  assert (r ->> 'righe')::int = 1 and r ->> 'testo' like '%| 7 | Brano numero 7 |%' and r ->> 'testo' not like '%Brano numero 17%' and (r ->> 'senza_esito')::boolean = false, '«7» = il solo brano 7 (non 17, non 17:00): ' || r::text;
  r := public.pe_filtra(scal, 'scaletta', '07', false);
  assert (r ->> 'righe')::int = 1 and r ->> 'testo' like '%| 7 | Brano numero 7 |%', '«07» = brano 7: ' || r::text;
  r := public.pe_filtra(scal, 'scaletta', '17, 3', false);
  assert (r ->> 'righe')::int = 2, 'due numeri = due brani: ' || r::text;
  r := public.pe_filtra(scal, 'scaletta', '99', false);
  assert (r ->> 'senza_esito')::boolean and (r ->> 'righe')::int = 20, 'un numero che non c''è = tutte le righe + senza_esito: ' || r::text;
  r := public.pe_filtra(scal, 'scaletta', 'a', false);
  assert (r ->> 'ignorato')::boolean and not (r ->> 'senza_esito')::boolean and (r ->> 'righe')::int = 20, 'una lettera sola: filtro IGNORATO, detto: ' || r::text;
  r := public.pe_filtra(scal, 'scaletta', '', false);
  assert not (r ->> 'ignorato')::boolean and (r ->> 'righe')::int = 20, 'nessuna richiesta = nessun «ignorato»: ' || r::text;
  r := public.pe_filtra(scal, 'scaletta', 'brano voce', false);
  assert (r ->> 'righe')::int = 20 and not (r ->> 'ignorato')::boolean, 'le parole di prima funzionano uguale: ' || r::text;
  r := public.pe_filtra(E'Arrivo ore 7:30\nPranzo 17:00\nCena 2027', 'logistica', '7', false);
  assert (r ->> 'righe')::int = 1 and r ->> 'testo' like 'Arrivo%', 'testo libero: «7» è un numero intero a sé (non 17, non 2027): ' || r::text;

  -- ── difetto 7 attraverso pe_eventi_per: `filtro_ignorato` e il filtro per numero
  r := public.pe_eventi_per(a, '2027-01-01', '2027-01-31', 'scaletta', '7', false);
  assert (r #>> '{eventi,0,sezione,righe}')::int = 1 or (r #>> '{eventi,1,sezione,righe}')::int = 1, 'pe_eventi_per: un solo brano: ' || r::text;
  r := public.pe_eventi_per(a, '2027-01-01', '2027-01-31', 'scaletta', 'a', false);
  assert (select bool_or((e #>> '{sezione,filtro_ignorato}')::boolean) from jsonb_array_elements(r -> 'eventi') e), 'filtro_ignorato arriva alla risposta: ' || r::text;
  assert not exists (select 1 from jsonb_array_elements(r -> 'eventi') e where e #>> '{sezione,filtro_senza_esito}' = 'true'), 'ignorato non è «senza esito»: ' || r::text;

  -- ── difetto 8: cerca_schede
  r := public.sch_cerca_per(a, 'mixerini vocalist', 10);
  assert (r ->> 'ok')::boolean and jsonb_array_length(r -> 'risultati') = 1 and r #>> '{risultati,0,sezione}' = 'mixerini' and r -> 'parziale' is null, 'nome della sezione + parola del testo: ' || r::text;
  r := public.sch_cerca_per(a, 'mixerini', 10);
  assert jsonb_array_length(r -> 'risultati') = 2 and not exists (select 1 from jsonb_array_elements(r -> 'risultati') x where x ->> 'sezione' <> 'mixerini'), 'solo il nome della sezione: trova le sezioni Mixerini (una per progetto), nient''altro: ' || r::text;
  r := public.sch_cerca_per(a, 'alfa', 10);
  assert jsonb_array_length(r -> 'risultati') = 0, 'una parola del solo TITOLO non fa trovare ogni sezione: ' || r::text;
  r := public.sch_cerca_per(a, 'alfa vocalist', 10);
  assert jsonb_array_length(r -> 'risultati') = 1 and r #>> '{risultati,0,sezione}' = 'mixerini', 'titolo + testo: la sezione col testo: ' || r::text;
  r := public.sch_cerca_per(a, 'vocalist qqqqzz', 10);
  assert (r ->> 'parziale')::boolean and jsonb_array_length(r -> 'risultati') = 1, 'zero risultati con due parole: ripiego «almeno una», dichiarato: ' || r::text;
  -- C10/D2 (0140): il ripiego non restituisce sezioni vuote (il progetto Beta ha la sezione mixerini vuota: trovata dal solo nome); ogni risultato ha un estratto vero
  r := public.sch_cerca_per(a, 'mixerini qqqqzz', 10);
  assert (r ->> 'parziale')::boolean and jsonb_array_length(r -> 'risultati') = 1 and r #>> '{risultati,0,id}' = P1::text and length(r #>> '{risultati,0,estratto}') > 0, 'ripiego: niente sezioni vuote, estratto vero: ' || r::text;
  update public.stageplot_scheda_sezioni set testo = E' \n\t \r\n' where project_id = P2 and sezione = 'mixerini';
  r := public.sch_cerca_per(a, 'mixerini qqqqzz', 10);
  assert jsonb_array_length(r -> 'risultati') = 1 and r #>> '{risultati,0,id}' = P1::text, 'ripiego: una sezione di soli spazi/a capo/tab non conta: ' || r::text;
  assert not exists (select 1 from jsonb_array_elements(public.sch_cerca_per(a, 'mixerini qqqqzz', 10) -> 'risultati') x where btrim(coalesce(x ->> 'estratto', '')) = ''), 'ripiego: nessun estratto vuoto';
  r := public.sch_cerca_per(a, 'qqqqzz wwwwyy', 10);
  assert jsonb_array_length(r -> 'risultati') = 0 and coalesce((r ->> 'parziale')::boolean, false) = false, 'zero e zero: nessun parziale: ' || r::text;
  r := public.sch_cerca_per(a, 'uno due tre quattro cinque sei sette', 10);
  assert not (r ->> 'ok')::boolean and r ->> 'errore' = 'forma_non_valida' and r::text like '%al massimo 6%', '7 parole: errore chiaro (non zero risultati): ' || r::text;
  r := public.sch_cerca_per(a, 'uno due tre quattro cinque sei', 10);
  assert (r ->> 'ok')::boolean, '6 parole vanno: ' || r::text;
  r := public.sch_cerca_per(a, 'x', 10);
  assert not (r ->> 'ok')::boolean and r ->> 'errore' = 'forma_non_valida', 'una lettera: errore di forma: ' || r::text;
  r := public.sch_cerca_per(a, 'zibaldone', 1);
  assert jsonb_array_length(r -> 'risultati') = 1 and r #>> '{risultati,0,id}' = P1::text, 'il limite DOPO l''ordine: vince l''evento con la data più alta (Alfa 10/01), non la scheda modificata per ultima (Beta): ' || r::text;
  r := public.sch_cerca_per(a, 'zibaldone', 10);
  assert jsonb_array_length(r -> 'risultati') = 2 and not exists (select 1 from jsonb_array_elements(r -> 'risultati') x where x ->> 'id' in (P3::text, P4::text)), 'solo il proprietario, mai il Cestino: ' || r::text;
  assert r #>> '{risultati,0,estratto}' like '%zibaldone%', 'estratto: ' || r::text;
end $t$;

-- ── rilettura Opus (25/12/2026): ripiego ordinato per parole trovate e senza parole vuote; titolo + nome di sezione; numeri «7a»; riservatezza del ripiego; tempo
do $t$
declare a uuid := '00000000-0000-0000-0000-00000000000a'; b uuid := '00000000-0000-0000-0000-00000000000b';
  P1 uuid := '10000000-0000-0000-0000-000000000001'; P3 uuid := '10000000-0000-0000-0000-000000000003'; P4 uuid := '10000000-0000-0000-0000-000000000004';
  r jsonb; i integer; id uuid; t0 timestamptz; ms numeric; tab text;
begin
  -- telefono finto dentro la sezione dei mixerini di P1; il Cestino e l'altro account contengono la parola cercata
  update public.stageplot_scheda_sezioni set testo = replace(testo, 'Piero: canale 1', 'Piero tel 333 1234567 canale 1') where project_id = P1 and sezione = 'mixerini';
  perform public.sch_assicura(b, P3);
  update public.stageplot_projects p set deleted_at = null where p.id = P4;   -- la scheda si apre solo fuori dal Cestino: poi ci torna con la sua nota
  perform public.sch_assicura(a, P4);
  update public.stageplot_scheda_sezioni set testo = 'vocalist nel cestino' where project_id = P4 and sezione = 'note';
  update public.stageplot_projects p set deleted_at = now() where p.id = P4;
  update public.stageplot_scheda_sezioni set testo = 'vocalist altrui' where project_id = P3 and sezione = 'note';
  -- 12 progetti più recenti con una nota «pasta per tutti»: prima della correzione il ripiego su «per» li metteva davanti per data
  for i in 1 .. 12 loop
    id := gen_random_uuid();
    insert into public.stageplot_projects (id, user_id, title, data) values (id, a, 'Pranzo ' || i, jsonb_build_object('evDate', '2027-03-' || lpad(i::text, 2, '0')));
    perform public.sch_assicura(a, id);
    update public.stageplot_scheda_sezioni set testo = 'pasta per tutti' where project_id = id and sezione = 'note';
  end loop;

  r := public.sch_cerca_per(a, 'vocalist per spie', 10);
  assert (r ->> 'parziale')::boolean, 'ripiego dichiarato: ' || r::text;
  assert r #>> '{risultati,0,id}' = P1::text and r #>> '{risultati,0,sezione}' = 'mixerini', '«vocalist per spie»: PRIMA la nota con vocalist, non 10 righe «pasta per tutti»: ' || r::text;
  assert not exists (select 1 from jsonb_array_elements(r -> 'risultati') x where x ->> 'estratto' like '%pasta per tutti%'), 'le parole vuote («per») non riempiono la risposta: ' || r::text;
  assert not exists (select 1 from jsonb_array_elements(r -> 'risultati') x where x ->> 'id' in (P3::text, P4::text)), 'il ripiego non mostra il Cestino né un altro account: ' || r::text;
  assert r::text not like '%1234567%' and r #>> '{risultati,0,estratto}' like '%tel ••• 4567%', 'né telefoni in chiaro (il numero compare oscurato): ' || r::text;
  assert (select count(*) from public.stageplot_scheda_sezioni where project_id = P4 and testo = 'vocalist nel cestino') = 1 and (select count(*) from public.stageplot_scheda_sezioni where project_id = P3 and testo = 'vocalist altrui') = 1, 'i dati del Cestino e dell''altro account esistono davvero (la prova non è vuota)';
  r := public.sch_cerca_per(a, 'zibaldone vocalist mixerini', 10);
  assert (r ->> 'parziale')::boolean and r #>> '{risultati,0,id}' = P1::text and r #>> '{risultati,0,sezione}' = 'mixerini', 'ripiego: prima la sezione con PIÙ parole trovate (due), poi le altre: ' || r::text;
  r := public.sch_cerca_per(a, 'per tutti', 10);
  assert jsonb_array_length(r -> 'risultati') = 10 and coalesce((r ->> 'parziale')::boolean, false) = false, 'tutte le parole nella stessa sezione: nessun ripiego: ' || r::text;
  r := public.sch_cerca_per(a, 'spie tutti', 10);
  assert jsonb_array_length(r -> 'risultati') = 0, '«tutti» è una parola vuota anche se di 5 lettere: non riempie il ripiego: ' || r::text;
  r := public.sch_cerca_per(a, 'per della', 10);
  assert jsonb_array_length(r -> 'risultati') = 0, 'solo parole vuote: nessun ripiego: ' || r::text;

  -- titolo + nome della sezione
  r := public.sch_cerca_per(a, 'convocazioni alfa', 10);
  assert jsonb_array_length(r -> 'risultati') = 1 and r #>> '{risultati,0,sezione}' = 'convocazioni' and r #>> '{risultati,0,id}' = P1::text and r -> 'parziale' is null, '«convocazioni <titolo>» = 1 risultato: ' || r::text;
  r := public.sch_cerca_per(a, 'alfa', 10);
  assert jsonb_array_length(r -> 'risultati') = 0, 'il titolo da solo non basta: ' || r::text;

  -- numeri di brano scritti in modi diversi
  tab := E'| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n| 7a | Primo | x | |\n| 17 | Altro | x | |\n| n.8 | Terzo | x | |\n| #9 | Quarto | x | |\n| 7 bis | Quinto | x | |\n| 70 | Sesto | x | |';
  assert (public.pe_filtra(tab, 'scaletta', '7', false) ->> 'righe')::int = 2, '«7» = 7a e 7 bis, non 17 né 70: ' || public.pe_filtra(tab, 'scaletta', '7', false)::text;
  assert (public.pe_filtra(tab, 'scaletta', '8', false) ->> 'righe')::int = 1 and (public.pe_filtra(tab, 'scaletta', '9', false) ->> 'righe')::int = 1, 'n.8 e #9';

  -- tempo: 200 progetti, 6 parole senza esito (corpo + ripiego) sotto 300 ms (il tetto della 0121)
  for i in 1 .. 200 loop
    id := gen_random_uuid();
    insert into public.stageplot_projects (id, user_id, title, data) values (id, a, 'Serata numero ' || i, jsonb_build_object('evDate', '2026-0' || (1 + i % 9) || '-1' || (i % 9)));
    perform public.sch_assicura(a, id);
    update public.stageplot_scheda_sezioni set testo = repeat('Riga di testo inventato con parole varie e un numero 0423 123456 in mezzo. ', 6) where project_id = id;
  end loop;
  t0 := clock_timestamp();
  r := public.sch_cerca_per(a, 'qqqqaa wwwwbb eeeecc rrrrdd ttttee yyyyff', 10);
  ms := extract(epoch from clock_timestamp() - t0) * 1000;
  assert jsonb_array_length(r -> 'risultati') = 0, 'nessun esito: ' || r::text;
  assert ms < 300, '6 parole senza esito su 200 progetti: ' || ms::int || ' ms (tetto 300)';
  raise notice 'TEMPO 6 parole senza esito, 200+ progetti: % ms', ms::int;
end $t$;

-- ── 0154: `prossimi_eventi` fino a 366 giorni. Fino a 31 come prima (10 eventi); oltre, 50 eventi e sezione solo sui primi 10. Dati INVENTATI, account nuovo.
insert into auth.users (id) values ('00000000-0000-0000-0000-00000000000c');
insert into public.stageplot_projects (id, user_id, title, data)
  select ('20000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, '00000000-0000-0000-0000-00000000000c', 'Data ' || i,
         jsonb_build_object('evDate', to_char(date '2027-01-01' + (case when i <= 15 then i else 40 + i end), 'YYYY-MM-DD'))
    from generate_series(1, 70) i;
do $t$
declare c uuid := '00000000-0000-0000-0000-00000000000c'; r jsonb;
begin
  -- 31 giorni: identico a prima (10 eventi, `altri` = i restanti nella finestra, sezione su tutti)
  r := public.pe_eventi_per(c, '2027-01-01', '2027-01-31', 'convocazioni', null, false);
  assert jsonb_array_length(r -> 'eventi') = 10 and (r ->> 'altri')::int = 5, '31 giorni: 10 eventi e 5 altri: ' || r::text;
  assert not exists (select 1 from jsonb_array_elements(r -> 'eventi') e where e #> '{sezione,oltre}' is not null), '31 giorni: nessun «oltre»';
  -- 366 giorni: 50 eventi, altri = 20; sezione vera sui primi 10, `oltre` dal 11°
  r := public.pe_eventi_per(c, '2027-01-01', '2028-01-01', 'convocazioni', null, false);
  assert jsonb_array_length(r -> 'eventi') = 50 and (r ->> 'altri')::int = 20, '366 giorni: 50 e 20: ' || (r ->> 'altri');
  assert (select count(*) from jsonb_array_elements(r -> 'eventi') with ordinality e(x, n) where x #>> '{sezione,oltre}' = 'true' and n > 10) = 40, 'oltre dal 11° evento';
  assert not exists (select 1 from jsonb_array_elements(r -> 'eventi') with ordinality e(x, n) where x #>> '{sezione,testo}' is null and n <= 10), 'i primi 10 hanno il testo';
  -- la scheda si apre solo per i primi 10 (niente righe create per gli altri)
  assert (select count(distinct project_id) from public.stageplot_scheda_sezioni where project_id::text like '20000000-%') <= 15, 'sch_assicura oltre il 10° evento';
  -- 367 giorni: rifiutato
  r := public.pe_eventi_per(c, '2027-01-01', '2028-01-02', null, null, false);
  assert not (r ->> 'ok')::boolean and r ->> 'errore' = 'forma_non_valida', '367 giorni rifiutati: ' || r::text;
end $t$;

-- ── 0156: `elenco_progetti.cerca` per PAROLE (ordine libero, senza accenti). Dati INVENTATI, account nuovo.
insert into auth.users (id) values ('00000000-0000-0000-0000-00000000000d'), ('00000000-0000-0000-0000-00000000000e');
insert into public.stageplot_projects (id, user_id, title, data, updated_at)
  select ('30000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, '00000000-0000-0000-0000-00000000000d', t, '{"evDate":"2027-01-09"}'::jsonb, timestamptz '2026-12-01' + n * interval '1 hour'
    from unnest(array['Concerto di Natale a Vicenza', 'Città Esempio', 'Perché no?', 'Sconto 50% e a_b', 'Natale in piazza', 'Trio 4 maggio', 'L''Orchestra d''archi']) with ordinality u(t, n);
insert into public.stageplot_projects (id, user_id, title, data) values ('30000000-0000-0000-0000-0000000000ff', '00000000-0000-0000-0000-00000000000e', 'Natale a Vicenza di un altro', '{}');
insert into public.stageplot_projects (id, user_id, title, data, updated_at)
  select ('31000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, '00000000-0000-0000-0000-00000000000d', 'Banda ' || i || ' del Paese', '{"evDate":"2027-01-20"}', timestamptz '2026-11-01' + i * interval '1 minute' from generate_series(1, 60) i;
do $t$
declare d uuid := '00000000-0000-0000-0000-00000000000d'; r jsonb; r2 jsonb; k record;
begin
  for k in select * from (values
      ('natale vicenza', 'Concerto di Natale a Vicenza'), ('vicenza natale', 'Concerto di Natale a Vicenza'), ('VICENZA, concerto', 'Concerto di Natale a Vicenza'), ('concerto a vicenza', 'Concerto di Natale a Vicenza'),
      ('citta', 'Città Esempio'), ('città esempio', 'Città Esempio'), ('esempio città', 'Città Esempio'), ('perche no', 'Perché no?'), ('50%', 'Sconto 50% e a_b'), ('a_b', 'Sconto 50% e a_b'), ('trio 4', 'Trio 4 maggio'), ('orchestra archi', 'L''Orchestra d''archi'),
      ('di natale a', 'Concerto di Natale a Vicenza'), ('a di', 'Concerto di Natale a Vicenza')) v(cerca, titolo)
  loop
    r := public.mcp_elenco_per(d, k.cerca);
    assert exists (select 1 from jsonb_array_elements(r -> 'progetti') x where x ->> 'titolo' = k.titolo), k.cerca || ' trova ' || k.titolo || ': ' || (r -> 'progetti')::text;
    -- la finestra delle date passa per l'altro ramo della funzione: stesso esito
    r2 := public.mcp_elenco_per(d, k.cerca, '2027-01-01', '2027-01-31');
    assert (r ->> 'totale') = (r2 ->> 'totale'), k.cerca || ': senza e con finestra ' || (r ->> 'totale') || ' ' || (r2 ->> 'totale');
  end loop;
  assert (public.mcp_elenco_per(d, 'natale vicenza') ->> 'totale')::int = 1, 'servono TUTTE le parole; mai i progetti di un altro account';
  assert (public.mcp_elenco_per(d, 'natale') ->> 'totale')::int = 2, 'una parola sola: come prima';
  assert (public.mcp_elenco_per(d, 'natale padova') ->> 'totale')::int = 0, 'una parola che non c''è: niente';
  assert (public.mcp_elenco_per(d, 'trio 5') ->> 'totale')::int = 0, 'il numero conta';
  assert (public.mcp_elenco_per(d, '%') ->> 'totale')::int = 1 and (public.mcp_elenco_per(d, '?!') ->> 'totale')::int = 0, 'solo punteggiatura: la frase com''è, mai tutto';
  assert (public.mcp_elenco_per(d, 'trio 4%') ->> 'totale')::int = 0 and (public.mcp_elenco_per(d, 'trio_4') ->> 'totale')::int = 0 and (public.mcp_elenco_per(d, 'trio\4') ->> 'totale')::int = 0, 'con % _ \ vale solo la frase com''è: «trio 4%» non trova «Trio 4 maggio»';
  assert (public.mcp_elenco_per(d, '') ->> 'totale')::int = 67, 'senza ricerca: tutti';
  -- la frase intera vince: chi cerca «saggio gruppo b» non riceve anche A e C; un numero vale intero
  insert into public.stageplot_projects (user_id, title, data) select d, t, '{}' from unnest(array['Saggio gruppo A', 'Saggio gruppo B', 'Saggio gruppo C', 'Quartetto 14 archi', 'Serata 2024 sul lago', 'Citta vecchia']) t;
  r := public.mcp_elenco_per(d, 'saggio gruppo b');
  assert (r ->> 'totale')::int = 1 and r -> 'progetti' -> 0 ->> 'titolo' = 'Saggio gruppo B', 'la frase intera: solo quello, ' || (r ->> 'totale');
  assert (public.mcp_elenco_per(d, 'gruppo saggio') ->> 'totale')::int = 3, 'le parole invertite: tutti e tre';
  assert (public.mcp_elenco_per(d, 'archi 4') ->> 'totale')::int = 0 and (public.mcp_elenco_per(d, 'archi 14') ->> 'totale')::int = 1 and (public.mcp_elenco_per(d, 'lago 4') ->> 'totale')::int = 0, 'un numero vale intero';
  assert (public.mcp_elenco_per(d, 'città') ->> 'totale')::int = 2 and (public.mcp_elenco_per(d, 'citta') ->> 'totale')::int = 2, 'con e senza accento: gli stessi';
  assert (public.mcp_elenco_per(d, 'città v') ->> 'totale')::int = 1, 'la frase con l''accento trova il titolo senza, e solo quello';
  -- con una finestra di date la frase conta solo se sta dentro: il progetto vecchio non nasconde quello che si cerca
  insert into public.stageplot_projects (user_id, title, data) values (d, 'Ballo Verona', '{"evDate":"2025-05-10"}'), (d, 'Gran ballo a Verona', '{"evDate":"2027-05-10"}');
  r := public.mcp_elenco_per(d, 'ballo verona', date '2027-01-01', date '2027-12-31');
  assert (r ->> 'totale')::int = 1 and r -> 'progetti' -> 0 ->> 'titolo' = 'Gran ballo a Verona', 'la finestra: ' || r::text;
  r := public.mcp_elenco_per(d, 'ballo verona', date '2025-01-01', null);
  assert (r ->> 'totale')::int = 1 and r -> 'progetti' -> 0 ->> 'titolo' = 'Ballo Verona', 'nella finestra larga la frase vince ancora: ' || r::text;
  delete from public.stageplot_projects where user_id = d and title in ('Ballo Verona', 'Gran ballo a Verona');
  delete from public.stageplot_projects where user_id = d and title in ('Saggio gruppo A', 'Saggio gruppo B', 'Saggio gruppo C', 'Quartetto 14 archi', 'Serata 2024 sul lago', 'Citta vecchia');
  -- pagine: 60 progetti trovati per parole in ordine inverso, 50 + 10, nessuno ripetuto
  r := public.mcp_elenco_per(d, 'paese banda');
  r2 := public.mcp_elenco_per(d, 'paese banda', null, null, r ->> 'prossimo_cursore');
  assert (r ->> 'totale')::int = 60 and jsonb_array_length(r -> 'progetti') = 50 and jsonb_array_length(r2 -> 'progetti') = 10 and r2 ->> 'prossimo_cursore' is null, 'pagine';
  assert (select count(distinct x ->> 'id') from jsonb_array_elements((r -> 'progetti') || (r2 -> 'progetti')) x) = 60, 'nessun progetto ripetuto o perso fra le pagine';
  assert not has_function_privilege('authenticated', 'public.el_parole(text)', 'execute') and not has_function_privilege('anon', 'public.el_titolo_ha(text,text[])', 'execute'), 'gli aiuti non si chiamano da fuori';
end $t$;
