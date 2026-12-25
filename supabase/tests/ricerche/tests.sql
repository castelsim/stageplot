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
