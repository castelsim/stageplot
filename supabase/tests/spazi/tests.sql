-- Prove degli spazi dedicati . Dati INVENTATI: nessun nome, luogo o concerto vero.
insert into auth.users (id) values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');
insert into public.stageplot_projects (id, user_id, title, data) values
 ('20000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','Scheda con 30 righe', '{}'),
 ('20000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-00000000000a','Solo documento', jsonb_build_object('active','V2','variants', jsonb_build_array(
    jsonb_build_object('id','V1','state', jsonb_build_object('scaletta', jsonb_build_array(jsonb_build_object('tipo','brano','titolo','Scena sbagliata uno'), jsonb_build_object('tipo','brano','titolo','Scena sbagliata due')))),
    jsonb_build_object('id','V2','state', jsonb_build_object(
      'scaletta', jsonb_build_array(jsonb_build_object('tipo','intro','titolo','Apertura'), jsonb_build_object('tipo','brano','titolo','Brano A','durata','3:30','note','nota A'),
                                    jsonb_build_object('tipo','brano','titolo','Brano B','durata','x4.00x'), jsonb_build_object('tipo','pausa'), jsonb_build_object('tipo','bis','titolo','Brano Z')),
      'items', jsonb_build_array(jsonb_build_object('id','e1','type','violino','persona','Persona Uno'), jsonb_build_object('id','e2','type','viola','persona','Persona Due'), jsonb_build_object('id','e3','type','cello'))))))),
 ('20000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-00000000000a','Organico 52', '{}'),
 ('20000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-00000000000a','Cestinato', '{}'),
 ('20000000-0000-0000-0000-000000000005','00000000-0000-0000-0000-00000000000b','Di un altro', '{}'),
 ('20000000-0000-0000-0000-000000000006','00000000-0000-0000-0000-00000000000a','Vuoto', '{}');

create or replace function pg_temp.come(u text, oauth boolean default false) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', u, true);
  perform set_config('request.jwt.claims', case when oauth then json_build_object('sub', u, 'client_id', 'app-finta')::text else json_build_object('sub', u)::text end, true);
end $$;
-- messaggio di errore di forma di una norm (null = valida)
create or replace function pg_temp.errs(j jsonb, ids text[] default null) returns text language plpgsql as $$
begin perform public.sp_scaletta_norm(j, ids); return null; exception when sqlstate 'SP001' then return sqlerrm; end $$;
create or replace function pg_temp.erro(j jsonb) returns text language plpgsql as $$
begin perform public.sp_organico_norm(j); return null; exception when sqlstate 'SP001' then return sqlerrm; end $$;
create or replace function pg_temp.v(j jsonb) returns jsonb language sql as $$ select jsonb_build_object('voci', jsonb_build_array(j)) $$;
create or replace function pg_temp.p(j jsonb) returns jsonb language sql as $$ select jsonb_build_object('persone', jsonb_build_array(j)) $$;

-- ═══ 1. validazione pura
do $t$
declare r jsonb; i integer;
begin
  -- scaletta: ogni tipo ammesso, id assegnati s1.., difetti
  r := public.sp_scaletta_norm(jsonb_build_object('voci', (select jsonb_agg(jsonb_build_object('tipo', t)) from unnest(array['brano','intro','pausa','bis','cambio','porte','parlato','intervento','fine']) t)));
  assert jsonb_array_length(r -> 'voci') = 9 and r -> 'voci' -> 0 ->> 'id' = 's1' and r -> 'voci' -> 8 ->> 'id' = 's9', 'nove tipi, id assegnati: ' || r::text;
  assert r -> 'voci' -> 0 = '{"id":"s1","tipo":"brano","titolo":"","stato":"ok","eseguito":true}'::jsonb, 'valori di serie: ' || (r -> 'voci' -> 0)::text;
  r := public.sp_scaletta_norm('{"voci":[{"id":"s7","titolo":"A"},{"titolo":"B"}]}');
  assert r -> 'voci' -> 1 ->> 'id' = 's8', 'gli id mancanti vanno sopra il più alto: ' || r::text;
  assert pg_temp.errs('{"voci":[{"tipo":"canzone"}]}') like '%tipo:%', 'tipo sconosciuto';
  assert pg_temp.errs('{"voci":[{"titolo":"x"}],"altro":1}') like '%forma%', 'chiave sconosciuta nella radice';
  assert pg_temp.errs(pg_temp.v('{"colore":"rosso"}')) like '%campo sconosciuto «colore»%', 'chiave sconosciuta nella voce';
  assert pg_temp.errs(pg_temp.v(jsonb_build_object('titolo', repeat('x', 100)))) is null, 'titolo 100 ok';
  assert pg_temp.errs(pg_temp.v(jsonb_build_object('titolo', repeat('x', 101)))) like '%titolo: oltre 100%', 'titolo 101';
  assert pg_temp.errs(pg_temp.v(jsonb_build_object('canta', repeat('x', 161)))) like '%canta: oltre 160%', 'canta 161';
  assert pg_temp.errs(pg_temp.v(jsonb_build_object('note_fonico', repeat('x', 161)))) like '%note_fonico: oltre 160%', 'note_fonico';
  assert pg_temp.errs(pg_temp.v(jsonb_build_object('fonte', repeat('x', 81)))) like '%fonte: oltre 80%', 'fonte';
  assert pg_temp.errs(pg_temp.v(jsonb_build_object('dove', repeat('x', 41)))) like '%dove: oltre 40%', 'dove';
  assert pg_temp.errs(pg_temp.v('{"titolo":["a"]}')) like '%titolo: deve essere un testo%', 'titolo non testo';
  assert pg_temp.errs(jsonb_build_object('voci', (select jsonb_agg('{}'::jsonb) from generate_series(1, 200)))) is null, '200 voci ok';
  assert pg_temp.errs(jsonb_build_object('voci', (select jsonb_agg('{}'::jsonb) from generate_series(1, 201)))) like '%oltre 200%', '201 voci';
  assert pg_temp.errs('{"voci":[{"id":"s1"},{"id":"s1"}]}') like '%id doppio%', 'id doppio';
  assert pg_temp.errs(pg_temp.v('{"id":"x1"}')) like '%id:%', 'id malformato';
  assert pg_temp.errs(pg_temp.v('{"ora":"25:00"}')) like '%ora:%', 'ora 25';
  assert public.sp_scaletta_norm(pg_temp.v('{"ora":"21.10"}')) -> 'voci' -> 0 ->> 'ora' = '21:10', 'ora normalizzata';
  assert public.sp_scaletta_norm(pg_temp.v('{"ora":"21:10 (TBC)"}')) -> 'voci' -> 0 ->> 'ora' = '21:10 (TBC)', 'ora TBC';
  assert pg_temp.errs(pg_temp.v('{"stato":"forse"}')) like '%stato:%', 'stato';
  assert pg_temp.errs(pg_temp.v('{"eseguito":"si"}')) like '%eseguito:%', 'eseguito non bool';
  assert pg_temp.errs(pg_temp.v('{"in_scena":"tutti"}')) is null and pg_temp.errs(pg_temp.v('{"in_scena":"folla"}')) like '%in_scena:%', 'in_scena';
  assert pg_temp.errs(pg_temp.v('{"durata":"123456789"}')) like '%durata: oltre 8%', 'durata troppo lunga';
  assert public.sp_scaletta_norm(pg_temp.v('{"durata":"x3.30x"}')) -> 'voci' -> 0 ->> 'durata' = '3.30', 'durata ripulita come il pannello';
  assert pg_temp.errs(pg_temp.v('{"microfoni_manuale":{"n":100}}')) like '%microfoni_manuale.n%', 'microfoni a mano 100';
  assert pg_temp.errs(pg_temp.v('{"microfoni_manuale":{"n":3,"tipo":"radio","nota":"in più"}}')) is null, 'microfoni a mano ok';
  assert pg_temp.errs(pg_temp.v('{"microfoni_manuale":{"n":3,"x":1}}')) like '%microfoni_manuale%', 'microfoni a mano chiave sconosciuta';
  -- canta_p: solo id dell'organico di quel progetto; senza organico, vuoti
  assert pg_temp.errs(pg_temp.v('{"canta_p":["p1"]}')) like '%non è nell''organico%', 'senza organico: canta_p rifiutato';
  assert pg_temp.errs(pg_temp.v('{"canta_p":["p1"]}'), array['p1', 'p2']) is null, 'con organico: ok';
  assert pg_temp.errs(pg_temp.v('{"parla_p":["p9"]}'), array['p1']) like '%non è nell''organico%', 'id inesistente';
  assert public.sp_scaletta_norm(pg_temp.v('{"canta_p":["p1","p1"]}'), array['p1']) -> 'voci' -> 0 -> 'canta_p' = '["p1"]'::jsonb, 'duplicati tolti';
  -- il testo è ripulito come pulisciTesto (a capo e tab → spazio, spazi doppi)
  assert public.sp_scaletta_norm(pg_temp.v(jsonb_build_object('titolo', E'  Bella\r\n\tcanzone  '))) -> 'voci' -> 0 ->> 'titolo' = 'Bella canzone', 'testo pulito';
end $t$;

do $t$
declare r jsonb;
begin
  r := public.sp_organico_norm('{"persone":[{"nome":"Persona Uno","ruolo":"Violino I","posto":{"item":"e1","seat":1}},{"nome":"Persona Due","posto":{"item":"e1","seat":2},"quanti":2,"microfono":"nessuno","famiglia":"archi"}]}');
  assert r -> 'persone' -> 0 ->> 'id' = 'p1' and r -> 'persone' -> 1 -> 'posto' = '{"item":"e1","seat":2}'::jsonb and r -> 'persone' -> 1 ->> 'quanti' = '2', 'organico ok: ' || r::text;
  assert pg_temp.erro('{"persone":[{"nome":"A","posto":{"item":"e1","seat":1}},{"nome":"B","posto":{"item":"e1","seat":1}}]}') like '%già di un''altra persona%', 'due persone sullo stesso item+seat';
  assert pg_temp.erro('{"persone":[{"nome":"A","posto":{"item":"e1","seat":3}}]}') like '%seat%', 'seat 3';
  assert pg_temp.erro('{"persone":[{"nome":"A","posto":null}]}') is null, 'posto null = senza elemento';
  assert pg_temp.erro('{"persone":[{"nome":"A","telefono":"345 123 4567"}]}') like '%niente telefoni né email%', 'nessun campo telefono';
  assert pg_temp.erro('{"persone":[{"nome":"A","email":"a@example.invalid"}]}') like '%niente telefoni né email%', 'nessun campo email';
  assert pg_temp.erro('{"persone":[{"nome":"Persona 345 123 4567"}]}') like '%contiene un telefono%', 'telefono dentro il nome';
  assert pg_temp.erro('{"persone":[{"nome":"A","note":"scrivere a prova@example.invalid"}]}') like '%contiene un telefono o un''email%', 'email dentro le note';
  assert pg_temp.erro('{"persone":[{"nome":"A","note":"concerto del 24/12/2026"}]}') is null, 'una data non è un telefono';
  assert pg_temp.erro('{"persone":[{"note":"x"}]}') like '%almeno il ruolo o il nome%', 'serve ruolo o nome';
  assert pg_temp.erro('{"persone":[{"nome":"A","famiglia":"fiati"}]}') like '%famiglia%', 'famiglia';
  assert pg_temp.erro('{"persone":[{"nome":"A","microfono":"lavalier"}]}') like '%microfono%', 'microfono';
  assert pg_temp.erro('{"persone":[{"nome":"A","quanti":0}]}') like '%quanti%', 'quanti 0';
  assert pg_temp.erro('{"persone":[{"nome":"A","stato":"boh"}]}') like '%stato%', 'stato';
  assert pg_temp.erro(jsonb_build_object('persone', (select jsonb_agg(jsonb_build_object('nome', 'N' || g)) from generate_series(1, 300) g))) is null, '300 ok';
  assert pg_temp.erro(jsonb_build_object('persone', (select jsonb_agg(jsonb_build_object('nome', 'N' || g)) from generate_series(1, 301) g))) like '%oltre 300%', '301';
  assert pg_temp.erro('{"persone":[{"nome":"A","fonte":"x"}],"extra":1}') like '%forma%', 'chiave sconosciuta nella radice';
end $t$;

-- ═══ 2. interruttore spento: tutto come oggi
do $t$
declare a text := '00000000-0000-0000-0000-00000000000a'; P1 uuid := '20000000-0000-0000-0000-000000000001'; r jsonb; v integer;
begin
  perform pg_temp.come(a);
  assert (select valore from public.mcp_impostazioni where chiave = 'spazi') = 0, 'spento di serie';
  r := public.spazio_leggi(P1, 'scaletta');
  assert r ->> 'errore' = 'spazi_spenti', 'leggi spento: ' || r::text;
  r := public.spazio_modifica(P1, 'scaletta', '[{"op":"aggiungi","voce":{"titolo":"x"}}]', 1);
  assert r ->> 'errore' = 'spazi_spenti', 'modifica spenta: ' || r::text;
  assert not exists (select 1 from public.stageplot_spazi), 'niente righe a interruttore spento';
  -- la scheda si scrive come sempre, anche se esistesse una riga negli spazi (provato dopo)
  r := public.scheda_leggi(P1);
  v := (select (z ->> 'versione')::int from jsonb_array_elements(r -> 'sezioni') z where z ->> 'sezione' = 'scaletta');
  r := public.scheda_aggiorna(P1, 'scaletta', E'| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n| 1 | Spento | | |', v);
  assert (r ->> 'ok')::boolean, 'aggiorna a interruttore spento: ' || r::text;
end $t$;

-- ═══ 3. riempimento dalle righe della scheda (30 righe: una PAUSA, un BIS, tre «da chiarire»)
update public.mcp_impostazioni set valore = 1 where chiave = 'spazi';   -- non esiste ancora la riga: va creata
insert into public.mcp_impostazioni (chiave, valore) values ('spazi', 1) on conflict (chiave) do update set valore = 1;

do $t$
declare a text := '00000000-0000-0000-0000-00000000000a'; P1 uuid := '20000000-0000-0000-0000-000000000001'; r jsonb; v integer; tx text; rev0 integer; rev1 integer; n integer;
begin
  perform pg_temp.come(a);
  r := public.scheda_leggi(P1);
  v := (select (z ->> 'versione')::int from jsonb_array_elements(r -> 'sezioni') z where z ->> 'sezione' = 'scaletta');
  tx := E'| N° | Titolo | Chi canta | Note |\n|---|---|---|---|' ||
        (select string_agg(E'\n| ' || case when g = 10 then '' when g = 30 then '' else g::text end || ' | ' ||
            case when g = 10 then 'PAUSA · Intervallo' when g = 30 then 'Ultimo (BIS)' when g in (4, 5, 6) then 'Brano ' || g || ' da chiarire' else 'Brano ' || g end || ' | ' ||
            case when g % 2 = 0 then 'Persona ' || g else '' end || ' | ' || case when g = 3 then 'WA 14/12' when g = 7 then 'durata 3:30; con nota' else '' end || ' |', '' order by g)
           from generate_series(1, 30) g);
  r := public.scheda_aggiorna(P1, 'scaletta', tx, v);
  assert (r ->> 'ok')::boolean, 'scrittura della scheda prima degli spazi: ' || r::text;
  select revisione into rev0 from public.stageplot_schede where project_id = P1;
  r := public.spazio_leggi(P1, 'scaletta');
  assert (r ->> 'ok')::boolean, 'leggi: ' || r::text;
  assert r ->> 'momenti' = '30', '30 momenti: ' || (r ->> 'momenti');
  assert (select count(*) from jsonb_array_elements(r -> 'voci') z where z ->> 'tipo' = 'pausa') = 1, 'una pausa';
  assert (select count(*) from jsonb_array_elements(r -> 'voci') z where z ->> 'tipo' = 'bis') = 1, 'un bis';
  assert (select count(*) from jsonb_array_elements(r -> 'voci') z where z ->> 'stato' = 'da_chiarire') = 3, 'tre da chiarire (celle e titoli con la parola)';
  assert r ->> 'brani' = '29', '28 brani + 1 bis numerati: ' || (r ->> 'brani');
  assert (select z ->> 'n' from jsonb_array_elements(r -> 'voci') z where z ->> 'tipo' = 'bis') = '29', 'il bis continua la numerazione';
  assert (select z ->> 'fonte' from jsonb_array_elements(r -> 'voci') z where z ->> 'titolo' = 'Brano 3') = 'WA 14/12', 'la nota con data diventa fonte';
  assert (select z ->> 'durata' || '/' || (z ->> 'note') from jsonb_array_elements(r -> 'voci') z where z ->> 'titolo' = 'Brano 7') = '3:30/con nota', 'durata e nota del primo riempimento';
  assert (select z ->> 'canta' from jsonb_array_elements(r -> 'voci') z where z ->> 'titolo' = 'Brano 2') = 'Persona 2', 'chi canta';
  -- C8 (0132): la LETTURA non ha scritto niente; il testo della sezione resta scrivibile
  assert not exists (select 1 from public.stageplot_spazi where project_id = P1), 'C8: la lettura non crea lo spazio';
  assert (select revisione from public.stageplot_schede where project_id = P1) = rev0, 'C8: la lettura non alza la revisione';
  assert not exists (select 1 from public.stageplot_scheda_storico where project_id = P1 and tipo = 'riempimento'), 'C8: nessuna riga di cronologia dalla lettura';
  r := public.scheda_aggiorna(P1, 'scaletta', replace(tx, 'Brano 8 |', 'Brano 8 (letto) |'), (select (z ->> 'versione')::int from jsonb_array_elements(public.scheda_leggi(P1) -> 'sezioni') z where z ->> 'sezione' = 'scaletta'));
  assert (r ->> 'ok')::boolean, 'C8: dopo una lettura il testo si scrive ancora: ' || r::text;
  r := public.spazio_leggi(P1, 'scaletta');
  assert r ->> 'momenti' = '30' and (r ->> 'versione')::int = (select z.versione from public.stageplot_scheda_sezioni z where z.project_id = P1 and z.sezione = 'scaletta') and r ->> 'aggiornato_da' = 'riempimento' and (select count(*) from jsonb_array_elements(r -> 'voci') z where z ->> 'titolo' = 'Brano 8 (letto)') = 1, 'C8: la lettura segue il testo nuovo (versione 1, riempimento): ' || r::text;
  r := public.scheda_aggiorna(P1, 'scaletta', tx, (select (z ->> 'versione')::int from jsonb_array_elements(public.scheda_leggi(P1) -> 'sezioni') z where z ->> 'sezione' = 'scaletta'));   -- si rimette il testo di prima
  assert (r ->> 'ok')::boolean, 'C8: ripristino del testo: ' || r::text;
  rev0 := (select revisione from public.stageplot_schede where project_id = P1);
  -- il riempimento vero è della prima modifica (qui `sp_assicura` direttamente: la scrittura sta nei test dopo)
  assert public.sp_assicura(a::uuid, P1, 'scaletta'), 'riempimento';
  -- idempotenza: una seconda lettura non crea altro
  select revisione into rev1 from public.stageplot_schede where project_id = P1;
  assert rev1 = rev0 + 1, 'il riempimento alza la revisione di uno: ' || rev0 || ' → ' || rev1;
  r := public.spazio_leggi(P1, 'scaletta');
  assert (select revisione from public.stageplot_schede where project_id = P1) = rev1, 'seconda lettura: stessa revisione';
  select count(*) into n from public.stageplot_spazi where project_id = P1 and spazio = 'scaletta';
  assert n = 1, 'una sola riga';
  assert (select count(*) from public.stageplot_scheda_storico where project_id = P1 and sezione = 'scaletta' and tipo = 'riempimento' and dati is not null) = 1, 'una sola riga di cronologia «riempimento» con i dati';
  assert (select testo from public.stageplot_scheda_sezioni where project_id = P1 and sezione = 'scaletta') = public.sp_scaletta_md((select dati from public.stageplot_spazi where project_id = P1 and spazio = 'scaletta'), null), 'specchio = md(dati) dopo il riempimento';
end $t$;

-- riempimento dal documento: la scena ATTIVA (V2), non la prima
do $t$
declare a text := '00000000-0000-0000-0000-00000000000a'; P2 uuid := '20000000-0000-0000-0000-000000000002'; r jsonb; o jsonb;
begin
  perform pg_temp.come(a);
  perform public.scheda_leggi(P2);   -- la scheda nasce dal documento (scena attiva) con la scaletta già scritta nella sezione…
  update public.stageplot_scheda_sezioni set testo = '' where project_id = P2 and sezione = 'scaletta';   -- …la si svuota: così il riempimento deve leggere il DOCUMENTO
  r := public.spazio_leggi(P2, 'scaletta');
  assert (r ->> 'ok')::boolean and r ->> 'momenti' = '5', 'cinque voci dalla scena attiva (non le due di V1): ' || r::text;
  assert (select string_agg(z ->> 'tipo', ',' order by ord) from jsonb_array_elements(r -> 'voci') with ordinality q(z, ord)) = 'intro,brano,brano,pausa,bis', 'tipi dal documento';
  assert (select z ->> 'durata' from jsonb_array_elements(r -> 'voci') z where z ->> 'titolo' = 'Brano B') = '4.00', 'durata ripulita';
  assert r -> 'voci' -> 1 ->> 'note' = 'nota A', 'nota del documento';
  assert not exists (select 1 from public.stageplot_spazi where project_id = P2), 'C8: la lettura dal documento non salva niente';
  assert (select testo from public.stageplot_scheda_sezioni where project_id = P2 and sezione = 'scaletta') = '', 'C8: il testo non è stato riscritto dalla lettura';
  perform public.sp_assicura(a::uuid, P2, 'scaletta');   -- il riempimento vero è della prima modifica
  assert (select testo from public.stageplot_scheda_sezioni where project_id = P2 and sezione = 'scaletta') like '%(BIS)%', 'lo specchio ha il bis';
  -- il documento non si tocca
  assert (select data from public.stageplot_projects where id = P2) ->> 'active' = 'V2', 'documento intatto';
  o := public.spazio_leggi(P2, 'organico');
  assert o #>> '{conti,persone}' = '2' and o #>> '{conti,con_posto}' = '2', 'organico dai nomi degli elementi (l''elemento senza nome non conta): ' || o::text;
  assert o -> 'persone' -> 0 -> 'posto' = '{"item":"e1","seat":1}'::jsonb, 'posto = elemento + lato 1';
end $t$;

-- riempimento dell'organico da 52 righe (una «—»)
do $t$
declare a text := '00000000-0000-0000-0000-00000000000a'; P3 uuid := '20000000-0000-0000-0000-000000000003'; r jsonb; v integer; tx text; n integer;
begin
  perform pg_temp.come(a);
  r := public.scheda_leggi(P3);
  v := (select (z ->> 'versione')::int from jsonb_array_elements(r -> 'sezioni') z where z ->> 'sezione' = 'organico');
  tx := E'| Ruolo | Nome | Note |\n|---|---|---|' || (select string_agg(E'\n| Violino ' || g || ' | ' || case when g = 52 then '—' else 'Persona ' || g end ||
        ' | ' || case when g = 5 then 'chiamare 345 123 4567' when g = 6 then 'prova@example.invalid' when g = 7 then 'WA 20/12' else '' end || ' |', '' order by g) from generate_series(1, 52) g);
  r := public.scheda_aggiorna(P3, 'organico', tx, v);
  assert (r ->> 'ok')::boolean, 'scrittura organico: ' || r::text;
  r := public.spazio_leggi(P3, 'organico');
  assert (r ->> 'ok')::boolean, 'leggi organico: ' || r::text;
  assert jsonb_array_length(r -> 'persone') = 52, '52 persone: ' || jsonb_array_length(r -> 'persone');
  assert (select count(*) from jsonb_array_elements(r -> 'persone') z where z ->> 'stato' = 'da_chiarire' and not z ? 'nome') = 1, 'la riga «—» = da chiarire senza nome';
  assert r #>> '{conti,persone}' = '52' and r #>> '{conti,senza_posto}' = '52' and r #>> '{conti,con_posto}' = '0' and r #>> '{conti,da_chiarire}' = '1', 'conti: ' || (r -> 'conti')::text;
  assert r::text not like '%123 4567%' and r::text not like '%@example%', 'telefoni e email delle note non entrano nei dati';
  assert (select z ->> 'fonte' from jsonb_array_elements(r -> 'persone') z where z ->> 'nome' = 'Persona 7') = 'WA 20/12', 'fonte';
  select count(*) into n from public.stageplot_spazi where project_id = P3;
  assert n = 0, 'C8: la lettura non crea niente';
  perform public.sp_assicura(a::uuid, P3, 'organico');
  select count(*) into n from public.stageplot_spazi where project_id = P3;
  assert n = 1, 'solo l''organico (la scaletta non è stata chiesta)';
end $t$;

-- ═══ 4. operazioni sulla scaletta di P1
do $t$
declare a text := '00000000-0000-0000-0000-00000000000a'; b text := '00000000-0000-0000-0000-00000000000b'; P1 uuid := '20000000-0000-0000-0000-000000000001'; P4 uuid := '20000000-0000-0000-0000-000000000004';
  P5 uuid := '20000000-0000-0000-0000-000000000005'; r jsonb; v integer; rev integer; d0 jsonb; ids text[];
begin
  perform pg_temp.come(a);
  r := public.spazio_leggi(P1, 'scaletta'); v := (r ->> 'versione')::int; select revisione into rev from public.stageplot_schede where project_id = P1;
  select dati into d0 from public.stageplot_spazi where project_id = P1 and spazio = 'scaletta';
  -- tutte o nessuna: la terza è sbagliata → le prime due non restano
  r := public.spazio_modifica(P1, 'scaletta', '[{"op":"aggiungi","voce":{"titolo":"Nuovo uno"}},{"op":"aggiungi","voce":{"titolo":"Nuovo due"}},{"op":"cambia","id":"s999","campi":{"titolo":"x"}}]', v);
  assert r ->> 'errore' = 'forma_non_valida' and r::text like '%s999%', 'terza sbagliata: ' || r::text;
  assert (select dati from public.stageplot_spazi where project_id = P1 and spazio = 'scaletta') = d0, 'nessuna delle prime due è rimasta';
  assert (select versione from public.stageplot_spazi where project_id = P1 and spazio = 'scaletta') = v and (select revisione from public.stageplot_schede where project_id = P1) = rev, 'versione e revisione ferme';
  r := public.spazio_modifica(P1, 'scaletta', '[{"op":"aggiungi","voce":{"titolo":"Buono"}},{"op":"aggiungi","voce":{"tipo":"canzone"}}]', v);
  assert r ->> 'errore' = 'forma_non_valida' and r::text like '%tipo:%', 'la seconda ha un tipo sbagliato: ' || r::text;
  assert (select dati from public.stageplot_spazi where project_id = P1 and spazio = 'scaletta') = d0, 'e la prima non è rimasta';
  -- una scrittura buona: versione +1, revisione +1, cronologia con i dati, specchio uguale
  r := public.spazio_modifica(P1, 'scaletta', '[{"op":"aggiungi","voce":{"tipo":"parlato","titolo":"Saluti","ora":"21:05","id":"s500"},"dopo":"inizio"},{"op":"cambia","id":"s2","campi":{"canta":"Persona Nuova","note":null}}]', v);
  assert (r ->> 'ok')::boolean, 'scrittura: ' || r::text;
  assert (r ->> 'versione')::int = v + 1 and (r ->> 'revisione')::int = rev + 1, 'versione e revisione +1: ' || r::text;
  assert (select dati from public.stageplot_scheda_storico where project_id = P1 and sezione = 'scaletta' and revisione = rev + 1) = (select dati from public.stageplot_spazi where project_id = P1 and spazio = 'scaletta'), 'la cronologia ha i dati interi';
  assert (select testo from public.stageplot_scheda_sezioni where project_id = P1 and sezione = 'scaletta') = public.sp_scaletta_md((select dati from public.stageplot_spazi where project_id = P1 and spazio = 'scaletta'), null), 'specchio = md(dati)';
  assert (select testo from public.stageplot_scheda_sezioni where project_id = P1 and sezione = 'scaletta') like E'| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n|  | ▸ Parlato · Saluti |  | 21:05 |%', 'intestazione identica a sch_colonne e il parlato in testa';
  assert split_part((select testo from public.stageplot_scheda_sezioni where project_id = P1 and sezione = 'scaletta'), E'\n', 1) = '| ' || array_to_string(public.sch_colonne('scaletta'), ' | ') || ' |', 'intestazione = sch_colonne';
  assert (select testo from public.stageplot_scheda_sezioni where project_id = P1 and sezione = 'scaletta') like '%| 29 | Ultimo (BIS) |%', 'il bis continua la numerazione con (BIS) in coda';
  assert (select testo from public.stageplot_scheda_sezioni where project_id = P1 and sezione = 'scaletta') like '%da chiarire%', 'la parola «da chiarire» c''è';
  -- sposta: in coda (senza «dopo») e in testa
  r := public.spazio_leggi(P1, 'scaletta'); v := (r ->> 'versione')::int;
  r := public.spazio_modifica(P1, 'scaletta', '[{"op":"sposta","id":"s500"}]', v);
  assert (r ->> 'ok')::boolean and r -> 'voci' -> 30 ->> 'id' = 's500', 'sposta in coda: ' || (r -> 'voci' -> 30 ->> 'id');
  r := public.spazio_modifica(P1, 'scaletta', '[{"op":"sposta","id":"s500","dopo":"inizio"}]', (r ->> 'versione')::int);
  assert (r ->> 'ok')::boolean and r -> 'voci' -> 0 ->> 'id' = 's500', 'sposta in testa';
  r := public.spazio_modifica(P1, 'scaletta', '[{"op":"sposta","id":"s500","dopo":"s500"}]', (r ->> 'versione')::int);
  assert r ->> 'errore' = 'forma_non_valida', 'non si sposta dopo se stesso';
  -- conflitto: versione vecchia → i dati attuali, senza scrivere
  r := public.spazio_modifica(P1, 'scaletta', '[{"op":"togli","id":"s1"}]', v);
  assert r ->> 'errore' = 'versione_cambiata' and (r ->> 'versione_attuale')::int > v and jsonb_array_length(r #> '{dati_attuali,voci}') = 31, 'conflitto: ' || left(r::text, 200);
  assert exists (select 1 from public.stageplot_spazi, jsonb_array_elements(dati -> 'voci') z where project_id = P1 and spazio = 'scaletta' and z ->> 'id' = 's1'), 's1 è ancora lì';
  -- il conflitto è solo sullo STESSO spazio: scrivere l'organico non rende vecchia la versione della scaletta
  r := public.spazio_leggi(P1, 'scaletta'); v := (r ->> 'versione')::int;
  r := public.spazio_leggi(P1, 'organico');
  r := public.spazio_modifica(P1, 'organico', '[{"op":"aggiungi","persona":{"nome":"Persona Nuovissima","ruolo":"Ospite"}}]', (r ->> 'versione')::int);
  assert (r ->> 'ok')::boolean, 'organico: ' || r::text;
  r := public.spazio_modifica(P1, 'scaletta', '[{"op":"cambia","id":"s1","campi":{"dove":"in sala"}}]', v);
  assert (r ->> 'ok')::boolean, 'versione della scaletta ancora buona: ' || r::text;
  -- sostituisci_tutto passa dalla validazione
  r := public.spazio_leggi(P1, 'scaletta'); d0 := (select dati from public.stageplot_spazi where project_id = P1 and spazio = 'scaletta');
  r := public.spazio_modifica(P1, 'scaletta', '[{"op":"sostituisci_tutto","voci":[{"titolo":"ok"},{"tipo":"canzone"}]}]', (r ->> 'versione')::int);
  assert r ->> 'errore' = 'forma_non_valida', 'sostituisci_tutto validato';
  assert (select dati from public.stageplot_spazi where project_id = P1 and spazio = 'scaletta') = d0, 'e non ha scritto';
  r := public.spazio_modifica(P1, 'scaletta', '[{"op":"mangia"}]', (public.spazio_leggi(P1, 'scaletta') ->> 'versione')::int);
  assert r ->> 'errore' = 'forma_non_valida', 'operazione sconosciuta';
  r := public.spazio_modifica(P1, 'scaletta', '[{"op":"importa","righe":[]}]', (public.spazio_leggi(P1, 'scaletta') ->> 'versione')::int);
  assert r ->> 'errore' = 'forma_non_valida', 'importa non esiste per la scaletta';
  -- più di 50 operazioni
  r := public.spazio_modifica(P1, 'scaletta', (select jsonb_agg('{"op":"aggiungi","voce":{}}'::jsonb) from generate_series(1, 51)), (public.spazio_leggi(P1, 'scaletta') ->> 'versione')::int);
  assert r ->> 'errore' = 'forma_non_valida', 'oltre 50 operazioni';
  -- nessun cambiamento: niente revisione
  v := (public.spazio_leggi(P1, 'scaletta') ->> 'versione')::int; select revisione into rev from public.stageplot_schede where project_id = P1;
  r := public.spazio_modifica(P1, 'scaletta', '[{"op":"cambia","id":"s1","campi":{"dove":"in sala"}}]', v);
  assert (r ->> 'nessun_cambiamento')::boolean and (select revisione from public.stageplot_schede where project_id = P1) = rev, 'nessun cambiamento = nessuna revisione';
  -- permessi: senza scrittura rifiuta; altro account e Cestino = non trovato (sulla funzione interna col permesso)
  r := public.sp_modifica_per(a::uuid, P1, 'scaletta', '[{"op":"togli","id":"s1"}]', v, 'chiave', null, false);
  assert r ->> 'errore' = 'scrittura_non_permessa', 'senza permesso di scrittura';
  perform pg_temp.come(b);
  r := public.spazio_leggi(P1, 'scaletta'); assert r ->> 'errore' = 'non_trovato', 'altro account: leggi';
  r := public.spazio_modifica(P1, 'scaletta', '[{"op":"togli","id":"s1"}]', 1); assert r ->> 'errore' = 'non_trovato', 'altro account: modifica';
  perform pg_temp.come(a);
  r := public.spazio_leggi(P5, 'scaletta'); assert r ->> 'errore' = 'non_trovato', 'progetto di un altro';
  update public.stageplot_projects set deleted_at = now() where id = P4;
  r := public.spazio_leggi(P4, 'scaletta'); assert r ->> 'errore' = 'non_trovato', 'Cestino: leggi';
  r := public.spazio_modifica(P4, 'scaletta', '[{"op":"aggiungi","voce":{}}]', 1); assert r ->> 'errore' = 'non_trovato', 'Cestino: modifica';
  r := public.spazio_leggi(P1, 'palco'); assert r ->> 'errore' = 'forma_non_valida', 'spazio sconosciuto';
end $t$;

-- ═══ 5. specchi protetti
do $t$
declare a text := '00000000-0000-0000-0000-00000000000a'; P1 uuid := '20000000-0000-0000-0000-000000000001'; r jsonb; v integer; k jsonb; z jsonb;
begin
  perform pg_temp.come(a);
  r := public.scheda_leggi(P1, 'scaletta');
  v := (r #>> '{sezioni,0,versione}')::int;
  assert r #>> '{sezioni,0,derivata}' = 'true' and r #>> '{sezioni,0,spazio}' = 'scaletta', 'la lettura segnala lo specchio: ' || r::text;
  r := public.scheda_aggiorna(P1, 'scaletta', E'| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n| 1 | A mano | | |', v);
  assert r ->> 'errore' = 'spazio_dedicato' and r ->> 'usa' = 'modifica_scaletta', 'rifiutata: ' || r::text;
  r := public.scheda_aggiorna(P1, 'organico', E'| Ruolo | Nome | Note |\n|---|---|---|\n| X | Y | |', 1);
  assert r ->> 'errore' = 'spazio_dedicato', 'anche l''organico';
  -- le altre sezioni restano scrivibili
  r := public.scheda_leggi(P1, 'note'); v := (r #>> '{sezioni,0,versione}')::int;
  r := public.scheda_aggiorna(P1, 'note', 'una nota', v); assert (r ->> 'ok')::boolean, 'le note sì: ' || r::text;
  r := public.scheda_leggi(P1, 'info'); assert (r #>> '{sezioni,0,derivata}') is null, 'info non è uno specchio';
  -- interruttore spento: si scrive come oggi
  update public.mcp_impostazioni set valore = 0 where chiave = 'spazi';
  r := public.scheda_leggi(P1, 'scaletta'); v := (r #>> '{sezioni,0,versione}')::int;
  assert (r #>> '{sezioni,0,derivata}') is null, 'spento: niente avviso';
  r := public.scheda_aggiorna(P1, 'scaletta', E'| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n| 1 | A mano | | |', v);
  assert (r ->> 'ok')::boolean, 'spento: scrivibile come oggi: ' || r::text;
  update public.mcp_impostazioni set valore = 1 where chiave = 'spazi';
  -- (la sezione ora è diversa dallo specchio: la prossima scrittura dello spazio la riallinea)
  r := public.spazio_modifica(P1, 'scaletta', '[{"op":"cambia","id":"s1","campi":{"dove":"dietro"}}]', (public.spazio_leggi(P1, 'scaletta') ->> 'versione')::int);
  assert (r ->> 'ok')::boolean and (select testo from public.stageplot_scheda_sezioni where project_id = P1 and sezione = 'scaletta') = public.sp_scaletta_md((select dati from public.stageplot_spazi where project_id = P1 and spazio = 'scaletta'), (select dati from public.stageplot_spazi where project_id = P1 and spazio = 'organico')), 'riallineata';
end $t$;

-- ═══ 6. organico → scaletta (id, nomi, microfoni, riallineamento nella stessa revisione)
do $t$
declare a text := '00000000-0000-0000-0000-00000000000a'; P6 uuid := '20000000-0000-0000-0000-000000000006'; r jsonb; vo integer; vs integer; rev integer; sc jsonb;
begin
  perform pg_temp.come(a);
  r := public.spazio_leggi(P6, 'organico'); vo := (r ->> 'versione')::int;
  assert r #>> '{conti,persone}' = '0', 'organico vuoto';
  r := public.spazio_modifica(P6, 'organico', '[{"op":"importa","righe":[{"ruolo":"Soprano","nome":"Anna Rossi"},{"ruolo":"Tenore","nome":"Luca Bianchi"},{"ruolo":"Basso","nome":"—"}]},
      {"op":"cambia","id":"p1","campi":{"microfono":"radio_mano","posto":{"item":"e1","seat":1}}},{"op":"cambia","id":"p2","campi":{"microfono":"nessuno"}},{"op":"aggiungi","persona":{"nome":"Associazione Prova","ruolo":"Ospiti","quanti":3,"microfono":"radio_asta"}}]', vo);
  assert (r ->> 'ok')::boolean, 'importa e cambia: ' || r::text;
  assert r -> 'persone' -> 2 ->> 'stato' = 'da_chiarire' and not (r -> 'persone' -> 2) ? 'nome', 'importa: «—» = da chiarire senza nome';
  r := public.spazio_leggi(P6, 'organico');
  assert r #>> '{conti,persone}' = '6' and r #>> '{conti,con_posto}' = '1' and r #>> '{conti,senza_posto}' = '5', 'conti (il gruppo di 3 conta 3): ' || (r -> 'conti')::text;
  assert (select testo from public.stageplot_scheda_sezioni where project_id = P6 and sezione = 'organico') = public.sp_organico_md((select dati from public.stageplot_spazi where project_id = P6 and spazio = 'organico')), 'specchio organico';
  assert split_part((select testo from public.stageplot_scheda_sezioni where project_id = P6 and sezione = 'organico'), E'\n', 1) = '| ' || array_to_string(public.sch_colonne('organico'), ' | ') || ' |', 'intestazione organico = sch_colonne';
  -- posto doppio rifiutato anche nelle operazioni
  r := public.spazio_modifica(P6, 'organico', '[{"op":"cambia","id":"p2","campi":{"posto":{"item":"e1","seat":1}}}]', (r ->> 'versione')::int);
  assert r ->> 'errore' = 'forma_non_valida' and r::text like '%già di un''altra persona%', 'posto doppio: ' || r::text;
  -- scaletta con canta_p: il testo si compone dai nomi; i microfoni si calcolano
  r := public.spazio_leggi(P6, 'scaletta'); vs := (r ->> 'versione')::int;
  r := public.spazio_modifica(P6, 'scaletta', '[{"op":"aggiungi","voce":{"titolo":"Duetto","canta_p":["p1","p2"]}},{"op":"aggiungi","voce":{"tipo":"intervento","titolo":"Ospiti","parla_p":["p4"]}},
      {"op":"aggiungi","voce":{"titolo":"Tutti","canta_p":["p1","p2","p4"],"microfoni_manuale":{"n":2,"nota":"a mano"}}}]', vs);
  assert (r ->> 'ok')::boolean, 'scaletta con canta_p: ' || r::text;
  r := public.spazio_leggi(P6, 'scaletta');
  assert r -> 'voci' -> 0 ->> 'canta' = 'Anna Rossi e Luca Bianchi', 'testo composto dai nomi: ' || (r -> 'voci' -> 0 ->> 'canta');
  assert (r -> 'voci' -> 0 ->> 'microfoni')::int = 1, 'p1 radio, p2 nessuno = 1';
  assert (r -> 'voci' -> 1 ->> 'microfoni')::int = 3, 'il gruppo di 3 = 3 microfoni';
  assert (r -> 'voci' -> 2 ->> 'microfoni')::int = 2, 'la correzione a mano vince';
  assert (r ->> 'max_microfoni')::int = 3, 'max microfoni: ' || (r ->> 'max_microfoni');
  assert (select testo from public.stageplot_scheda_sezioni where project_id = P6 and sezione = 'scaletta') like '%| 1 microfono |%' or (select testo from public.stageplot_scheda_sezioni where project_id = P6 and sezione = 'scaletta') like '%1 microfono%', 'i microfoni sono nello specchio';
  -- togliere una persona dall'organico: la scaletta perde l'id, nella STESSA revisione, e lo specchio si rifà
  r := public.spazio_leggi(P6, 'organico'); vo := (r ->> 'versione')::int; select revisione into rev from public.stageplot_schede where project_id = P6;
  select (public.spazio_leggi(P6, 'scaletta') ->> 'versione')::int into vs;
  r := public.spazio_modifica(P6, 'organico', '[{"op":"togli","id":"p1"}]', vo);
  assert (r ->> 'ok')::boolean and (r ->> 'revisione')::int = rev + 1, 'una sola revisione: ' || r::text;
  select dati into sc from public.stageplot_spazi where project_id = P6 and spazio = 'scaletta';
  assert not (sc::text like '%"p1"%'), 'p1 non è più in nessuna voce: ' || sc::text;
  assert (select versione from public.stageplot_spazi where project_id = P6 and spazio = 'scaletta') = vs + 1, 'la scaletta ha una versione in più';
  assert sc #>> '{voci,0,canta}' = 'Anna Rossi e Luca Bianchi', 'il testo scritto resta';
  assert (select count(*) from public.stageplot_scheda_storico where project_id = P6 and revisione = rev + 1) = 2, 'due righe di cronologia nella stessa revisione (organico e scaletta)';
  assert (select testo from public.stageplot_scheda_sezioni where project_id = P6 and sezione = 'scaletta') = public.sp_scaletta_md(sc, (select dati from public.stageplot_spazi where project_id = P6 and spazio = 'organico')), 'specchio rifatto';
  r := public.spazio_modifica(P6, 'scaletta', '[{"op":"cambia","id":"s1","campi":{"canta_p":["p1"]}}]', (public.spazio_leggi(P6, 'scaletta') ->> 'versione')::int);
  assert r ->> 'errore' = 'forma_non_valida', 'p1 non esiste più: non si può riusare';
end $t$;

-- ═══ 7. ripristino di una revisione con spazio
do $t$
declare a text := '00000000-0000-0000-0000-00000000000a'; P6 uuid := '20000000-0000-0000-0000-000000000006'; r jsonb; rev_prima integer; d_prima jsonb; vs integer;
begin
  perform pg_temp.come(a);
  select revisione into rev_prima from public.stageplot_schede where project_id = P6;
  select dati into d_prima from public.stageplot_spazi where project_id = P6 and spazio = 'scaletta';
  vs := (public.spazio_leggi(P6, 'scaletta') ->> 'versione')::int;
  r := public.spazio_modifica(P6, 'scaletta', '[{"op":"togli","id":"s1"},{"op":"cambia","id":"s2","campi":{"titolo":"Cambiato"}}]', vs);
  assert (r ->> 'ok')::boolean, 'modifica prima del ripristino: ' || r::text;
  r := public.scheda_ripristina(P6, rev_prima, 'scaletta');
  assert (r ->> 'ok')::boolean, 'ripristino: ' || r::text;
  assert (select dati from public.stageplot_spazi where project_id = P6 and spazio = 'scaletta') = d_prima, 'i DATI sono tornati quelli della revisione';
  assert (select testo from public.stageplot_scheda_sezioni where project_id = P6 and sezione = 'scaletta') = public.sp_scaletta_md(d_prima, (select dati from public.stageplot_spazi where project_id = P6 and spazio = 'organico')), 'e lo specchio è rigenerato';
  assert (select tipo from public.stageplot_scheda_storico where project_id = P6 and sezione = 'scaletta' order by revisione desc limit 1) = 'ripristino', 'riga di cronologia «ripristino»';
  -- ripristinare una revisione precedente agli spazi: i dati si rileggono dal testo di allora
  r := public.scheda_ripristina(P6, 1, 'scaletta');
  assert (r ->> 'ok')::boolean, 'ripristino alla revisione 1: ' || r::text;
  assert jsonb_array_length((select dati -> 'voci' from public.stageplot_spazi where project_id = P6 and spazio = 'scaletta')) = 0, 'prima degli spazi la scaletta era vuota';
  -- la cronologia unica li mostra
  r := public.sch_cronologia_per('00000000-0000-0000-0000-00000000000a'::uuid, P6, 'scaletta', 50);
  assert (r ->> 'ok')::boolean and jsonb_array_length(r -> 'revisioni') >= 3, 'cronologia: ' || left(r::text, 200);
end $t$;

-- ═══ 8. app collegata (OAuth) respinta sulle due porte dell'app; il proprietario del progetto non si falsifica
do $t$
declare a text := '00000000-0000-0000-0000-00000000000a'; b text := '00000000-0000-0000-0000-00000000000b'; P1 uuid := '20000000-0000-0000-0000-000000000001'; ok boolean := false;
begin
  perform pg_temp.come(a, true);
  begin perform public.spazio_leggi(P1, 'scaletta'); exception when sqlstate 'PT403' then ok := true; end;
  assert ok, 'spazio_leggi con token OAuth: 403';
  ok := false;
  begin perform public.spazio_modifica(P1, 'scaletta', '[]', 1); exception when sqlstate 'PT403' then ok := true; end;
  assert ok, 'spazio_modifica con token OAuth: 403';
  ok := false;
  begin insert into public.stageplot_spazi (project_id, spazio, user_id, dati) values ('20000000-0000-0000-0000-000000000005', 'scaletta', a::uuid, '{"voci":[]}'); exception when sqlstate '42501' then ok := true; end;
  assert ok, 'la riga di un altro account non si crea (trigger sul proprietario)';
  ok := false;
  begin insert into public.stageplot_spazi (project_id, spazio, user_id, dati) values (P1, 'palco', a::uuid, '{}'); exception when check_violation then ok := true; end;
  assert ok, 'solo scaletta e organico';
end $t$;

-- ═══ 9. specchio d'esempio (la STESSA stringa è provata lato S4 in test/spazi-specchio.test.mjs: il PDF del fonico legge N°, Titolo, Chi canta e non stampa le Note)
do $t$
declare atteso text := E'| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n|  | ▸ Parlato · Saluti | parla: Presentatrice Finta | 21:05 |\n| 1 | Primo Brano | Anna Verdi | chitarra in rilievo · 21:10 |\n|  | PAUSA · Pausa breve |  |  |\n| 2 | Secondo Brano | da chiarire | da chiarire |\n| 3 | Ultimo Brano (BIS) | Tutti |  |\n|  | FINE |  |  |';
  d jsonb := public.sp_scaletta_norm('{"voci":[{"tipo":"parlato","titolo":"Saluti","ora":"21:05","parla":"Presentatrice Finta"},{"titolo":"Primo Brano","canta":"Anna Verdi","ora":"21:10","note_fonico":"chitarra in rilievo"},
     {"tipo":"pausa","titolo":"Pausa breve"},{"titolo":"Secondo Brano","stato":"da_chiarire"},{"tipo":"bis","titolo":"Ultimo Brano","canta":"Tutti"},{"tipo":"fine"}]}');
begin
  assert public.sp_scaletta_md(d, null) = atteso, 'specchio d''esempio: ' || public.sp_scaletta_md(d, null);
end $t$;

-- ═══ 10. il cancello dei token OAuth ha le due porte nuove (e non ha perso le vecchie)
do $t$
begin
  assert 'POST /rpc/mcp_utente_spazio_leggi' = any (sicurezza.oauth_ammessi()) and 'POST /rpc/mcp_utente_spazio_modifica' = any (sicurezza.oauth_ammessi()), 'cancello: le due porte OAuth degli spazi';
  assert 'POST /rpc/mcp_utente_abilitato' = any (sicurezza.oauth_ammessi()) and 'POST /rpc/mcp_utente_scheda_leggi' = any (sicurezza.oauth_ammessi()), 'cancello: le voci vecchie ci sono ancora';
end $t$;

-- ═══ 11. (rilettura Opus) gli id non si riusano MAI; telefoni oscurati sulle porte chiave/token; interruttore spento + riga già negli spazi; troncamento visibile; potatura
insert into public.stageplot_projects (id, user_id, title, data) values ('20000000-0000-0000-0000-000000000007','00000000-0000-0000-0000-00000000000a','Id e privacy', '{}');
do $t$
declare a text := '00000000-0000-0000-0000-00000000000a'; ua uuid := '00000000-0000-0000-0000-00000000000a'; P7 uuid := '20000000-0000-0000-0000-000000000007'; r jsonb; vo integer; vs integer;
begin
  perform pg_temp.come(a);
  r := public.spazio_leggi(P7, 'organico'); vo := (r ->> 'versione')::int;
  r := public.spazio_modifica(P7, 'organico', '[{"op":"importa","righe":[{"ruolo":"Voce","nome":"Anna Prova"},{"ruolo":"Voce","nome":"Luca Prova"},{"ruolo":"Voce","nome":"Mara Prova"}]}]', vo);
  assert (r ->> 'ok')::boolean and r #>> '{persone,2,id}' = 'p3', 'tre persone p1..p3: ' || r::text;
  -- togli l'ultima e aggiungi nella STESSA chiamata: la nuova NON eredita p3
  r := public.spazio_modifica(P7, 'organico', '[{"op":"togli","id":"p3"},{"op":"aggiungi","persona":{"nome":"Gamma Prova"}}]', (r ->> 'versione')::int);
  assert (r ->> 'ok')::boolean and r #>> '{persone,2,id}' = 'p4' and r #>> '{persone,2,nome}' = 'Gamma Prova', 'togli p3 + aggiungi nella stessa chiamata → p4: ' || r::text;
  -- togli la più alta, chiamata a parte: la prossima aggiunta salta anche p4
  r := public.spazio_modifica(P7, 'organico', '[{"op":"togli","id":"p4"}]', (r ->> 'versione')::int);
  r := public.spazio_modifica(P7, 'organico', '[{"op":"aggiungi","persona":{"nome":"Delta Prova"}}]', (r ->> 'versione')::int);
  assert r #>> '{persone,2,id}' = 'p5', 'il contatore non torna indietro: ' || r::text;
  -- un id già dato (e tolto) non si può scegliere a mano; uno mai dato sì
  r := public.spazio_modifica(P7, 'organico', '[{"op":"aggiungi","persona":{"id":"p4","nome":"Riuso"}}]', (r ->> 'versione')::int);
  assert r ->> 'errore' = 'forma_non_valida' and r::text like '%già usato in passato%', 'id p4 già dato: ' || r::text;
  r := public.spazio_leggi(P7, 'organico');
  r := public.spazio_modifica(P7, 'organico', '[{"op":"sostituisci_tutto","persone":[{"id":"p1","nome":"Anna Prova"},{"nome":"Senza id"},{"id":"p3","nome":"Riuso 3"}]}]', (r ->> 'versione')::int);
  assert r ->> 'errore' = 'forma_non_valida' and r::text like '%già stato usato%', 'sostituisci_tutto con p3 (tolto) rifiutato: ' || r::text;
  r := public.spazio_leggi(P7, 'organico');
  r := public.spazio_modifica(P7, 'organico', '[{"op":"sostituisci_tutto","persone":[{"id":"p1","nome":"Anna Prova"},{"nome":"Senza id"}]}]', (r ->> 'versione')::int);
  assert (r ->> 'ok')::boolean and r #>> '{persone,1,id}' = 'p6', 'sostituisci_tutto: l''id mancante è p6, non p2: ' || r::text;
  -- scaletta: stessa regola
  r := public.spazio_leggi(P7, 'scaletta'); vs := (r ->> 'versione')::int;
  r := public.spazio_modifica(P7, 'scaletta', '[{"op":"aggiungi","voce":{"titolo":"Uno"}},{"op":"aggiungi","voce":{"titolo":"Due"}}]', vs);
  r := public.spazio_modifica(P7, 'scaletta', '[{"op":"togli","id":"s2"},{"op":"aggiungi","voce":{"titolo":"Tre"}}]', (r ->> 'versione')::int);
  assert r #>> '{voci,1,id}' = 's3', 'scaletta: nuova = s3, non s2: ' || r::text;
  -- il ritorno al DB dopo la scrittura: il contatore sta nella riga
  assert (select ultimo_n from public.stageplot_spazi where project_id = P7 and spazio = 'organico') = 6, 'ultimo_n organico';
  assert (select ultimo_n from public.stageplot_spazi where project_id = P7 and spazio = 'scaletta') = 3, 'ultimo_n scaletta';
end $t$;

do $t$
declare a text := '00000000-0000-0000-0000-00000000000a'; ua uuid := '00000000-0000-0000-0000-00000000000a'; P7 uuid := '20000000-0000-0000-0000-000000000007'; r jsonb; vs integer;
begin
  perform pg_temp.come(a);
  r := public.spazio_leggi(P7, 'scaletta'); vs := (r ->> 'versione')::int;
  r := public.spazio_modifica(P7, 'scaletta', '[{"op":"cambia","id":"s1","campi":{"canta":"Anna, tel +39 345 1234567","note":"scrivere a anna.prova@example.invalid","note_fonico":"cell 3451234567"}}]', vs);
  assert (r ->> 'ok')::boolean, 'scrittura: ' || r::text;
  assert r::text like '%1234567%', 'l''app (proprietario) vede i telefoni interi';
  assert public.spazio_leggi(P7, 'scaletta')::text like '%1234567%', 'spazio_leggi dell''app: interi';
  -- porte della chiave e dei token (sp_leggi_per senza p_tel): oscurati, anche l'email
  r := public.sp_leggi_per(ua, P7, 'scaletta');
  assert not (r::text like '%1234567%' or r::text like '%@example%') and r::text like '%•••%' and (r ->> 'telefoni_oscurati')::boolean, 'lettura da chiave/token: telefoni e email oscurati: ' || r::text;
  r := public.sp_leggi_per(ua, P7, 'scaletta', true);
  assert r::text like '%1234567%' and not (r ->> 'telefoni_oscurati')::boolean, 'con p_tel: interi';
  -- conflitto: dati_attuali oscurati dalla chiave, interi dall'app
  r := public.sp_modifica_per(ua, P7, 'scaletta', '[{"op":"togli","id":"s1"}]', vs, 'chiave', null, true);
  assert r ->> 'errore' = 'versione_cambiata' and not (r::text like '%1234567%' or r::text like '%@example%'), 'versione_cambiata dalla chiave: dati_attuali senza contatti: ' || r::text;
  r := public.spazio_modifica(P7, 'scaletta', '[{"op":"togli","id":"s1"}]', vs);
  assert r ->> 'errore' = 'versione_cambiata' and r::text like '%1234567%', 'versione_cambiata dall''app: interi';
  -- la risposta di una scrittura della chiave non rimanda i contatti
  r := public.spazio_leggi(P7, 'scaletta');
  r := public.sp_modifica_per(ua, P7, 'scaletta', '[{"op":"cambia","id":"s3","campi":{"titolo":"Tre bis"}}]', (r ->> 'versione')::int, 'chiave', null, true);
  assert (r ->> 'ok')::boolean and not (r::text like '%1234567%'), 'risposta della chiave senza telefoni: ' || r::text;
end $t$;

-- interruttore SPENTO con la riga già negli spazi: la scheda torna una scheda di prima (ripristino e scrittura normali), gli spazi non si toccano
do $t$
declare a text := '00000000-0000-0000-0000-00000000000a'; P7 uuid := '20000000-0000-0000-0000-000000000007'; r jsonb; rev1 integer; d_prima jsonb; t_prima text; vs integer;
begin
  perform pg_temp.come(a);
  select revisione into rev1 from public.stageplot_schede where project_id = P7;
  select testo into t_prima from public.stageplot_scheda_sezioni where project_id = P7 and sezione = 'scaletta';
  vs := (public.spazio_leggi(P7, 'scaletta') ->> 'versione')::int;
  r := public.spazio_modifica(P7, 'scaletta', '[{"op":"aggiungi","voce":{"titolo":"Dopo la revisione"}}]', vs);
  assert (r ->> 'ok')::boolean, 'modifica: ' || r::text;
  select dati into d_prima from public.stageplot_spazi where project_id = P7 and spazio = 'scaletta';
  update public.mcp_impostazioni set valore = 0 where chiave = 'spazi';
  r := public.scheda_ripristina(P7, rev1, 'scaletta');
  assert (r ->> 'ok')::boolean, 'ripristino a interruttore spento: ' || r::text;
  assert (select dati from public.stageplot_spazi where project_id = P7 and spazio = 'scaletta') = d_prima, 'spento: gli spazi NON si toccano dal ripristino';
  assert (select testo from public.stageplot_scheda_sezioni where project_id = P7 and sezione = 'scaletta') = t_prima, 'spento: la sezione torna al testo di quella revisione';
  r := public.scheda_aggiorna(P7, 'scaletta', (select testo || E'\n| 9 | Scritto a mano | | |' from public.stageplot_scheda_sezioni where project_id = P7 and sezione = 'scaletta'), (select versione from public.stageplot_scheda_sezioni where project_id = P7 and sezione = 'scaletta'));
  assert (r ->> 'ok')::boolean, 'spento: la scheda si scrive come prima: ' || r::text;
  update public.mcp_impostazioni set valore = 1 where chiave = 'spazi';
end $t$;

-- troncamento: si taglia a una riga intera e SI DICE
do $t$
declare t text := public.sp_tronca_md(repeat('| 1 | Brano lungo lungo lungo | Voce | nota |' || E'\n', 900), 'scaletta'); n text := repeat('| 1 | Brano |' || E'\n', 5);
begin
  assert char_length(t) <= 20000 and t like E'%\n| ⚠ troncato:%', 'troncato con avviso in fondo: ' || right(t, 120);
  assert right(t, 4) = '| | ' or right(t, 3) = '| |', 'la riga di avviso ha le colonne della scaletta: [' || right(t, 6) || ']';
  assert public.sp_tronca_md(n, 'scaletta') = n, 'sotto il limite non cambia';
end $t$;

-- tetto della cronologia: sotto 100.000 caratteri la riga tiene i dati; oltre, solo il testo (e il ripristino rilegge dal testo)
do $t$
declare P7 uuid := '20000000-0000-0000-0000-000000000007'; ua uuid := '00000000-0000-0000-0000-00000000000a'; grande jsonb; piccolo jsonb := '{"voci":[{"id":"s1","tipo":"brano","titolo":"Uno"}]}'::jsonb; r jsonb;
begin
  select jsonb_build_object('voci', jsonb_agg(jsonb_build_object('id', 's' || g, 'tipo', 'brano', 'titolo', 'T' || g, 'note_fonico', repeat('x', 160), 'note', repeat('y', 160), 'fonte', repeat('z', 80), 'in_scena_nota', repeat('w', 80), 'dove', repeat('k', 40))))
    into grande from generate_series(1, 200) g;
  assert char_length(grande::text) > 100000, 'caso grande davvero grande: ' || char_length(grande::text);
  perform public.sp_sezione_scrivi(P7, ua, 'scaletta', piccolo, 9001, 'app', null, 'scrittura');
  perform public.sp_sezione_scrivi(P7, ua, 'scaletta', grande, 9002, 'app', null, 'scrittura');
  assert (select dati from public.stageplot_scheda_storico where project_id = P7 and sezione = 'scaletta' and revisione = 9001) = piccolo, 'piccolo: dati nella cronologia';
  assert (select dati from public.stageplot_scheda_storico where project_id = P7 and sezione = 'scaletta' and revisione = 9002) is null, 'grande: solo il testo';
end $t$;

-- ═══ 12. (seconda rilettura) niente riscrittura di testi oscurati; id dal testo per NOME; riga «troncato» con le colonne giuste
do $t$
declare a text := '00000000-0000-0000-0000-00000000000a'; ua uuid := '00000000-0000-0000-0000-00000000000a'; P7 uuid := '20000000-0000-0000-0000-000000000007'; r jsonb; vs integer; ver integer; cur jsonb;
begin
  perform pg_temp.come(a);
  r := public.spazio_leggi(P7, 'scaletta'); vs := (r ->> 'versione')::int;
  r := public.spazio_modifica(P7, 'scaletta', '[{"op":"aggiungi","voce":{"titolo":"Con numero","canta":"Mara, tel +39 348 7654321"}}]', vs);
  assert (r ->> 'ok')::boolean, 'scrittura dell''app: ' || r::text;
  r := public.sp_leggi_per(ua, P7, 'scaletta');   -- chiave/token: oscurato
  assert r::text like '%••• 4321%' and not (r::text like '%7654321%'), 'letto oscurato: ' || left(r::text, 200);
  ver := (r ->> 'versione')::int;
  -- riscrivere il testo oscurato (aggiungi, cambia, sostituisci_tutto) dalla chiave: rifiutato, i numeri veri restano
  r := public.sp_modifica_per(ua, P7, 'scaletta', '[{"op":"aggiungi","voce":{"titolo":"Copia","canta":"Mara, tel ••• 4321"}}]', ver, 'chiave', null, true);
  assert r ->> 'errore' = 'forma_non_valida' and r::text like '%oscurati%', 'aggiungi con testo oscurato: ' || r::text;
  r := public.sp_modifica_per(ua, P7, 'scaletta', '[{"op":"cambia","id":"s1","campi":{"note":"da ••• 4321"}}]', ver, 'chiave', null, true);
  assert r ->> 'errore' = 'forma_non_valida' and r::text like '%oscurati%', 'cambia con testo oscurato: ' || r::text;
  select jsonb_agg(z.v - 'n' - 'microfoni' order by z.o) into cur from jsonb_array_elements(public.sp_leggi_per(ua, P7, 'scaletta') -> 'voci') with ordinality z(v, o);   -- n e microfoni sono calcolati: si tolgono, il resto è la lettura oscurata
  r := public.sp_modifica_per(ua, P7, 'scaletta', jsonb_build_array(jsonb_build_object('op', 'sostituisci_tutto', 'voci', cur)), ver, 'mcp', 'client-finto', true);
  assert r ->> 'errore' = 'forma_non_valida' and r::text like '%oscurati%', 'sostituisci_tutto con la lettura oscurata: ' || r::text;
  assert (select dati::text from public.stageplot_spazi where project_id = P7 and spazio = 'scaletta') like '%7654321%', 'il numero vero è ancora lì';
  -- ma una modifica che NON riscrive il testo oscurato passa (il numero vero resta nelle voci non toccate)
  r := public.sp_modifica_per(ua, P7, 'scaletta', '[{"op":"cambia","id":"s1","campi":{"titolo":"Primo titolo nuovo"}}]', ver, 'chiave', null, true);
  assert (r ->> 'ok')::boolean, 'cambia un campo qualsiasi dalla chiave: ' || r::text;
  assert (select dati::text from public.stageplot_spazi where project_id = P7 and spazio = 'scaletta') like '%7654321%', 'dopo la modifica il numero vero resta';
  -- l'app può scrivere tutto
  r := public.spazio_modifica(P7, 'scaletta', '[{"op":"aggiungi","voce":{"titolo":"Dall''app","note":"scritto ••• 4321 a mano"}}]', (public.spazio_leggi(P7, 'scaletta') ->> 'versione')::int);
  assert (r ->> 'ok')::boolean, 'l''app scrive anche testi con •••: ' || r::text;
end $t$;

-- ripristino dal TESTO: gli id si rifanno per nome sulle persone di adesso, i nuovi dal contatore; canta_p non cambia persona
insert into public.stageplot_projects (id, user_id, title, data) values ('20000000-0000-0000-0000-000000000008','00000000-0000-0000-0000-00000000000a','Ripristino dal testo', '{}');
do $t$
declare a text := '00000000-0000-0000-0000-00000000000a'; P8 uuid := '20000000-0000-0000-0000-000000000008'; r jsonb; r1 integer; org jsonb; sc jsonb; v integer; hdr text := E'| Ruolo | Nome | Note |\n|---|---|---|\n';
begin
  perform pg_temp.come(a);
  update public.mcp_impostazioni set valore = 0 where chiave = 'spazi';
  perform public.scheda_leggi(P8);
  r := public.scheda_aggiorna(P8, 'organico', hdr || '| Voce | Anna Prova | |' || E'\n' || '| Voce | Luca Prova | |' || E'\n' || '| Voce | Zeno Prova | |', (select versione from public.stageplot_scheda_sezioni where project_id = P8 and sezione = 'organico'));
  assert (r ->> 'ok')::boolean, 'testo 1 (prima degli spazi): ' || r::text;
  select revisione into r1 from public.stageplot_schede where project_id = P8;
  r := public.scheda_aggiorna(P8, 'organico', hdr || '| Voce | Anna Prova | |' || E'\n' || '| Voce | Luca Prova | |' || E'\n' || '| Voce | Carla Prova | |', (select versione from public.stageplot_scheda_sezioni where project_id = P8 and sezione = 'organico'));
  assert (r ->> 'ok')::boolean, 'testo 2: ' || r::text;
  update public.mcp_impostazioni set valore = 1 where chiave = 'spazi';
  r := public.spazio_leggi(P8, 'organico');   -- dal testo 2: p1 Anna, p2 Luca, p3 Carla
  assert r #>> '{persone,2,id}' = 'p3' and r #>> '{persone,2,nome}' = 'Carla Prova', 'riempimento: p3 è Carla: ' || r::text;
  v := (public.spazio_leggi(P8, 'scaletta') ->> 'versione')::int;
  r := public.spazio_modifica(P8, 'scaletta', '[{"op":"aggiungi","voce":{"titolo":"Di Carla","canta_p":["p3"]}}]', v);
  assert (r ->> 'ok')::boolean, 'voce che punta a p3: ' || r::text;
  -- ripristino dell'organico alla revisione col testo 1 (Anna, Luca, ZENO): Zeno NON deve prendere p3
  r := public.scheda_ripristina(P8, r1, 'organico');
  assert (r ->> 'ok')::boolean, 'ripristino: ' || r::text;
  select dati into org from public.stageplot_spazi where project_id = P8 and spazio = 'organico';
  assert org #>> '{persone,0,id}' = 'p1' and org #>> '{persone,1,id}' = 'p2', 'Anna e Luca tengono i loro id: ' || org::text;
  assert org #>> '{persone,2,nome}' = 'Zeno Prova' and org #>> '{persone,2,id}' = 'p4', 'Zeno è NUOVO (p4), non eredita p3: ' || org::text;
  select dati into sc from public.stageplot_spazi where project_id = P8 and spazio = 'scaletta';
  assert not (sc::text like '%"p3"%') and not (sc::text like '%"p4"%'), 'la voce non punta a Zeno: ' || sc::text;
end $t$;

-- riga «troncato»: STESSO numero di colonne della tabella (sia scaletta sia organico); riletta non diventa un momento/una persona
do $t$
declare big_s text := public.sch_modello('scaletta') || E'\n' || repeat('| 1 | Brano lungo lungo lungo | Voce | nota |' || E'\n', 900); big_o text := public.sch_modello('organico') || E'\n' || repeat('| Voce | Persona lunga lunga lunga | nota |' || E'\n', 900);
        ts text := public.sp_tronca_md(big_s, 'scaletta'); to_ text := public.sp_tronca_md(big_o, 'organico'); celle integer;
begin
  celle := cardinality(public.sch_celle(split_part(ts, E'\n', 1)));
  assert cardinality(public.sch_celle((string_to_array(ts, E'\n'))[array_length(string_to_array(ts, E'\n'), 1)])) = celle, 'scaletta: la riga d''avviso ha le colonne dell''intestazione (' || celle || ')';
  celle := cardinality(public.sch_celle(split_part(to_, E'\n', 1)));
  assert cardinality(public.sch_celle((string_to_array(to_, E'\n'))[array_length(string_to_array(to_, E'\n'), 1)])) = celle, 'organico: la riga d''avviso ha le colonne dell''intestazione (' || celle || ')';
  assert jsonb_array_length(public.sp_da_testo_scaletta(ts) -> 'voci') = least(200, cardinality(string_to_array(ts, E'\n')) - 3), 'la scaletta riletta ha SOLO le righe dati (non l''avviso): ' || jsonb_array_length(public.sp_da_testo_scaletta(ts) -> 'voci') || ' voci su ' || (cardinality(string_to_array(ts, E'\n')) - 3) || ' righe';
  assert jsonb_array_length(public.sp_da_testo_organico(to_) -> 'persone') = least(300, cardinality(string_to_array(to_, E'\n')) - 3), 'l''organico riletto ha SOLO le righe dati: ' || jsonb_array_length(public.sp_da_testo_organico(to_) -> 'persone');
  declare tab text := public.sp_tronca_md(public.sch_modello('scaletta') || E'\n' || repeat('| 1 | ' || repeat('x', 190) || ' | Voce | n |' || E'\n', 98), 'scaletta');
  begin
    assert tab like E'%\n| ⚠ troncato%', 'la tabella di prova è davvero troncata';
    assert jsonb_array_length(public.sp_da_testo_scaletta(tab) -> 'voci') = cardinality(string_to_array(tab, E'\n')) - 3, 'tabella sotto i 200 momenti: la riga d''avviso non diventa un momento';
    assert cardinality(public.sch_errori('scaletta', tab)) = 0, 'la scheda accetta la tabella troncata (colonne giuste): ' || array_to_string(public.sch_errori('scaletta', tab), ' / ');
  end;
end $t$;

-- ═══ 13. C8 (0132): leggere uno spazio non lo crea; il permesso si guarda prima di crearlo
insert into public.stageplot_projects (id, user_id, title, data) values ('20000000-0000-0000-0000-000000000009','00000000-0000-0000-0000-00000000000a','Lettura che non scrive', '{}');
do $t$
declare a text := '00000000-0000-0000-0000-00000000000a'; ua uuid := '00000000-0000-0000-0000-00000000000a'; P9 uuid := '20000000-0000-0000-0000-000000000009'; r jsonb; v integer; rev0 integer; tx text; ver_t integer; vl integer; vt integer;
begin
  perform pg_temp.come(a);
  perform public.scheda_leggi(P9);
  tx := E'| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n| 1 | Brano Uno | | |\n| 2 | Brano Due | | |';
  ver_t := (select versione from public.stageplot_scheda_sezioni where project_id = P9 and sezione = 'scaletta');
  assert (public.scheda_aggiorna(P9, 'scaletta', tx, ver_t) ->> 'ok')::boolean, 'testo di partenza';
  select revisione into rev0 from public.stageplot_schede where project_id = P9;
  -- lettura: la risposta c'è, ricavata dal testo, e non c'è nessuna riga nuova
  r := public.sp_leggi_per(ua, P9, 'scaletta');
  assert (r ->> 'ok')::boolean and r ->> 'momenti' = '2', 'lettura dal testo: ' || r::text;
  r := public.sp_leggi_per(ua, P9, 'organico'); assert (r ->> 'ok')::boolean, 'lettura organico: ' || r::text;
  assert not exists (select 1 from public.stageplot_spazi where project_id = P9), 'la lettura non ha creato nessuna riga';
  assert (select revisione from public.stageplot_schede where project_id = P9) = rev0, 'e non ha alzato la revisione';
  assert (public.scheda_aggiorna(P9, 'scaletta', replace(tx, 'Brano Due', 'Brano Due bis'), (select versione from public.stageplot_scheda_sezioni where project_id = P9 and sezione = 'scaletta')) ->> 'ok')::boolean, 'il testo si scrive ancora dopo la lettura';
  select revisione into rev0 from public.stageplot_schede where project_id = P9;
  vl := (public.sp_leggi_per(ua, P9, 'scaletta') ->> 'versione')::int;   -- la versione di uno spazio non creato è quella del TESTO
  assert vl = (select z.versione from public.stageplot_scheda_sezioni z where z.project_id = P9 and z.sezione = 'scaletta'), 'versione virtuale = versione del testo';
  -- modifica senza permesso: rifiutata, e lo spazio NON si crea
  r := public.sp_modifica_per(ua, P9, 'scaletta', '[{"op":"aggiungi","voce":{"titolo":"Nuovo"}}]', vl, 'chiave', null, false);
  assert r ->> 'errore' = 'scrittura_non_permessa', 'senza permesso: ' || r::text;
  assert not exists (select 1 from public.stageplot_spazi where project_id = P9), 'senza permesso non si crea niente';
  assert (select revisione from public.stageplot_schede where project_id = P9) = rev0, 'senza permesso la revisione resta';
  -- forma sbagliata, nessun cambiamento, versione sbagliata: niente spazio
  r := public.sp_modifica_per(ua, P9, 'scaletta', '[{"op":"mangia"}]', vl, 'app', null, true);
  assert r ->> 'errore' = 'forma_non_valida' and not exists (select 1 from public.stageplot_spazi where project_id = P9), 'forma sbagliata: niente spazio';
  r := public.sp_modifica_per(ua, P9, 'scaletta', '[{"op":"cambia","id":"s1","campi":{"titolo":"Brano Uno"}}]', vl, 'app', null, true);
  assert (r ->> 'nessun_cambiamento')::boolean and not exists (select 1 from public.stageplot_spazi where project_id = P9), 'nessun cambiamento: niente spazio ' || r::text;
  r := public.sp_modifica_per(ua, P9, 'scaletta', '[{"op":"aggiungi","voce":{"titolo":"Nuovo"}}]', 7, 'app', null, true);
  assert r ->> 'errore' = 'versione_cambiata' and (r ->> 'versione_attuale')::int = vl and not exists (select 1 from public.stageplot_spazi where project_id = P9), 'versione sbagliata: niente spazio';
  assert (select revisione from public.stageplot_schede where project_id = P9) = rev0, 'le prove respinte non toccano la revisione';
  -- la prima modifica valida lo crea (versione 1 letta senza crearlo)
  -- GARA: letto s1 «Brano Uno», qualcuno riscrive il testo (riordina), poi «togli s1» con la versione letta → conflitto, nessun cambiamento e nessuno spazio
  assert (public.scheda_aggiorna(P9, 'scaletta', E'| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n| 1 | Brano Due bis | | |\n| 2 | Brano Uno | | |', (select versione from public.stageplot_scheda_sezioni where project_id = P9 and sezione = 'scaletta')) ->> 'ok')::boolean, 'il testo viene riordinato';
  r := public.sp_modifica_per(ua, P9, 'scaletta', '[{"op":"togli","id":"s1"}]', vl, 'app', null, true);
  assert r ->> 'errore' = 'versione_cambiata' and not exists (select 1 from public.stageplot_spazi where project_id = P9), 'gara sul testo: conflitto, niente spazio: ' || r::text;
  -- il conflitto dà i dati di adesso (oscurati per chi non ha p_tel): un telefono nella nota non esce
  assert (public.scheda_aggiorna(P9, 'scaletta', E'| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n| 1 | Brano Due bis | Mara 345 123 4567 | |\n| 2 | Brano Uno | | |', (select versione from public.stageplot_scheda_sezioni where project_id = P9 and sezione = 'scaletta')) ->> 'ok')::boolean, 'testo con un telefono';
  r := public.sp_modifica_per(ua, P9, 'scaletta', '[{"op":"togli","id":"s1"}]', vl, 'chiave', null, true, false);
  assert r ->> 'errore' = 'versione_cambiata' and r::text not like '%123 4567%' and r::text like '%•••%', 'conflitto su spazio non creato: telefono oscurato: ' || r::text;
  r := public.sp_modifica_per(ua, P9, 'scaletta', '[{"op":"togli","id":"s1"}]', vl, 'app', null, true, true);
  assert r ->> 'errore' = 'versione_cambiata' and r::text like '%123 4567%', 'con i telefoni (app) intero';
  vl := (public.sp_leggi_per(ua, P9, 'scaletta') ->> 'versione')::int;
  -- la prima modifica valida lo crea, alla versione letta
  r := public.sp_modifica_per(ua, P9, 'scaletta', '[{"op":"aggiungi","voce":{"titolo":"Nuovo"}}]', vl, 'app', null, true, true);
  assert (r ->> 'ok')::boolean and (r ->> 'versione')::int = vl + 1, 'la prima modifica valida crea lo spazio: ' || r::text;
  assert (select count(*) from public.stageplot_spazi where project_id = P9 and spazio = 'scaletta') = 1 and not exists (select 1 from public.stageplot_spazi where project_id = P9 and spazio = 'organico'), 'solo la scaletta, ora';
  -- altro account o Cestino: non trovato, senza creare
  update public.stageplot_projects set deleted_at = now() where id = P9;
  r := public.sp_leggi_per(ua, P9, 'organico'); assert r ->> 'errore' = 'non_trovato', 'Cestino: ' || r::text;
  update public.stageplot_projects set deleted_at = null where id = P9;
end $t$;
