-- Prove dello spazio `orari` (0157). Dati INVENTATI: nessun nome, luogo o concerto vero.
insert into auth.users (id) values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');
insert into public.stageplot_projects (id, user_id, title, data) select ('20000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, case when n = 5 then '00000000-0000-0000-0000-00000000000b'::uuid else '00000000-0000-0000-0000-00000000000a' end, 'Prova ' || n, '{}' from generate_series(1, 9) n;
create function pg_temp.come(u text, oauth boolean default false) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', u, true);
  perform set_config('request.jwt.claims', case when oauth then json_build_object('sub', u, 'client_id', 'app-finta')::text else json_build_object('sub', u)::text end, true);
end $$;
create function pg_temp.p(n integer) returns uuid language sql as $$ select ('20000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.t(n integer, s text) returns text language sql as $$ select testo from public.stageplot_scheda_sezioni where project_id = pg_temp.p(n) and sezione = s $$;
create function pg_temp.l(n integer) returns jsonb language sql as $$ select public.spazio_leggi(pg_temp.p(n), 'orari') $$;
-- scrive il testo dalla strada di sempre
create function pg_temp.scrivi(n integer, s text, tx text) returns jsonb language sql as $$
  select public.scheda_aggiorna(pg_temp.p(n), s, tx, (select versione from public.stageplot_scheda_sezioni where project_id = pg_temp.p(n) and sezione = s)) $$;
create function pg_temp.m(n integer, ops jsonb) returns jsonb language sql as $$ select public.spazio_modifica(pg_temp.p(n), 'orari', ops, (pg_temp.l(n) ->> 'versione')::integer) $$;
-- la voce che ha questa parola nel testo
create function pg_temp.v(n integer, parola text) returns jsonb language sql as $$ select z.v from jsonb_array_elements(pg_temp.l(n) -> 'voci') z(v) where z.v ->> 'testo' like '%' || parola || '%' limit 1 $$;
create function pg_temp.c(n integer, parola text, campi jsonb) returns jsonb language sql as $$
  select pg_temp.m(n, jsonb_build_array(jsonb_build_object('op', 'cambia', 'id', pg_temp.v(n, parola) -> 'id', 'campi', campi))) $$;
create function pg_temp.conv() returns text language sql as $$ select
E'| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n| 05/03 09:00-10:00 | Scarico | Service | Retro  | circa 40 min |\n|circa 15:05|Prova archi|Orchestra| | detto da Persona Uno |\n| 16:30 (TBC) | Prova generale | tutti | Palco | |\n| 06/03 11:00 | Smontaggio | Service 345 123 4567 | | a \\| b |' $$;
create function pg_temp.pasti() returns text language sql as $$ select E'- Pranzo: 12:30 al bar di fronte, 14 persone\n\nCena dopo lo spettacolo, forse 23:00 o 23:30\nReferente cucina 345 765 4321' $$;

-- ═══ 1. interruttore spento: tutto come prima
do $t$
declare r jsonb;
begin
  perform pg_temp.come('00000000-0000-0000-0000-00000000000a');
  assert (select valore from public.mcp_impostazioni where chiave = 'spazi_orari') = 0, 'nasce spento';
  insert into public.mcp_impostazioni values ('spazi', 1) on conflict (chiave) do update set valore = 1;
  perform public.scheda_leggi(pg_temp.p(n)) from generate_series(1, 9) n where n <> 5;
  r := public.spazio_leggi(pg_temp.p(1), 'orari'); assert not (r ->> 'ok')::boolean and r ->> 'errore' <> 'spazi_spenti', 'spento: come uno spazio che non esiste: ' || r::text;
  r := public.spazio_modifica(pg_temp.p(1), 'orari', '[{"op":"aggiungi","voce":{"tipo":"orario","cosa":"x"}}]', 1); assert not (r ->> 'ok')::boolean, 'spento: non scrive';
  assert not exists (select 1 from public.stageplot_spazi where spazio = 'orari'), 'spento: nessuna riga';
  assert (public.spazio_leggi(pg_temp.p(1), 'scaletta') ->> 'ok')::boolean, 'la scaletta va come prima';
  assert public.sp_leggi_quale('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'scaletta') = '{"ok":false,"errore":"non_trovato"}', 'spento: la sonda risponde come prima';
  update public.mcp_impostazioni set valore = 1 where chiave = 'spazi_orari';
  assert public.sp_leggi_quale('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'scaletta') = '{"ok":false,"errore":"non_trovato","orari":true}', 'acceso: la sonda lo dice';
  update public.mcp_impostazioni set valore = 0 where chiave = 'spazi';
  assert pg_temp.l(1) ->> 'ok' = 'false', 'serve anche l''interruttore degli spazi';
  update public.mcp_impostazioni set valore = 1 where chiave = 'spazi';
end $t$;

-- ═══ 2. andata e ritorno identici, su testi di ogni forma
do $t$
declare x text; s text;
begin
  foreach x in array array['', E'\n', E'\n\n', ' ', 'una riga', E'a\n', E'\na', E'a\n\nb', pg_temp.conv(), pg_temp.pasti(), E'| a | b |', E'|---|', E'| Ora | Cosa |\n| 1 |', E'  ›  riga\t con spazi  ', E'x\\|y|z', E'| 10:00 | è à ù 🎻 | «» | — | |', E'a\r\nb', chr(1) || 'a'] loop
    foreach s in array array['convocazioni', 'pasti'] loop
      assert public.sp_orari_md(public.sp_orari_righe(s, x), s) = x, 'non identico: ' || quote_literal(x);
      assert public.sp_orari_md(public.sp_orari_allinea('[]', public.sp_orari_righe(s, x), 0), s) = x, 'allineato non identico: ' || quote_literal(x);
    end loop;
  end loop;
end $t$;

-- ═══ 3. leggere non scrive; cambiare una riga lascia identiche le altre
do $t$
declare r jsonb; a text[]; b text[]; i integer; v0 integer; rv integer; q jsonb;
begin
  perform pg_temp.come('00000000-0000-0000-0000-00000000000a');
  assert (pg_temp.scrivi(1, 'convocazioni', pg_temp.conv()) ->> 'ok')::boolean; assert (pg_temp.scrivi(1, 'pasti', pg_temp.pasti()) ->> 'ok')::boolean;
  select revisione into rv from public.stageplot_schede where project_id = pg_temp.p(1);
  r := pg_temp.l(1);
  assert (r ->> 'ok')::boolean and jsonb_array_length(r -> 'voci') = 7, 'sette righe: ' || r::text;
  assert not exists (select 1 from public.stageplot_spazi where spazio = 'orari') and rv = (select revisione from public.stageplot_schede where project_id = pg_temp.p(1)), 'leggere non scrive';
  assert pg_temp.t(1, 'convocazioni') = pg_temp.conv() and pg_temp.t(1, 'pasti') = pg_temp.pasti(), 'testi intatti';
  q := pg_temp.v(1, 'Scarico'); assert q ->> 'ora' = '09:00' and q ->> 'fine' = '10:00' and q ->> 'giorno' = '05/03' and q ->> 'toccata' = 'false', q::text;
  q := pg_temp.v(1, 'archi'); assert not (q ? 'ora') and q ->> 'quando' = 'circa 15:05', '«circa» non è un''ora: ' || q::text;
  r := pg_temp.c(1, 'Scarico', '{"ora":"08:30"}');
  assert (r ->> 'ok')::boolean and (r ->> 'revisione')::int = rv + 1 and (r ->> 'revisione_prima')::int = rv, r::text;
  a := string_to_array(pg_temp.conv(), E'\n'); b := string_to_array(pg_temp.t(1, 'convocazioni'), E'\n');
  assert b[3] = '| 05/03 08:30-10:00 | Scarico | Service | Retro  | circa 40 min |', 'solo la cella dell''ora: ' || b[3];
  for i in 1 .. 6 loop assert i = 3 or a[i] = b[i], 'riga vicina cambiata: ' || b[i]; end loop;
  assert pg_temp.t(1, 'pasti') = pg_temp.pasti(), 'i pasti non si toccano';
  assert jsonb_array_length(r -> 'voci') = 1 and r -> 'voci' -> 0 ->> 'com_era' = a[3] and r -> 'voci' -> 0 ->> 'cambiata_da' = 'app', 'risponde con com''era: ' || r::text;
  assert (select count(*) from public.stageplot_scheda_storico where project_id = pg_temp.p(1) and revisione = rv + 1) = 1, 'una revisione, una sezione';
  -- com'era
  r := pg_temp.m(1, jsonb_build_array(jsonb_build_object('op', 'com_era', 'id', r -> 'voci' -> 0 -> 'id')));
  assert pg_temp.t(1, 'convocazioni') = pg_temp.conv(), 'com_era riporta le parole';
  -- TBC, barra nella cella, telefono nella riga
  r := pg_temp.c(1, 'generale', '{"ora":"17:00"}'); assert pg_temp.t(1, 'convocazioni') like '%| 17:00 (TBC) | Prova generale%', 'TBC resta finché non si conferma';
  r := pg_temp.c(1, 'generale', '{"stato":"confermato"}'); assert pg_temp.t(1, 'convocazioni') like '%| 17:00 | Prova generale%', 'confermato toglie TBC: ' || r::text;
  r := pg_temp.c(1, 'Smontaggio', '{"dove":"Retro | cortile"}'); assert position(E'| 06/03 11:00 | Smontaggio | Service 345 123 4567 | Retro \\| cortile | a \\| b |' in pg_temp.t(1, 'convocazioni')) > 0, pg_temp.t(1, 'convocazioni');
  r := pg_temp.c(1, 'archi', '{"presenza":"a_leggio"}'); assert pg_temp.t(1, 'convocazioni') like '%|circa 15:05| Prova archi, a leggio |Orchestra| | detto da Persona Uno |%', pg_temp.t(1, 'convocazioni');
  r := pg_temp.c(1, 'archi', '{"presenza":"sul_palco"}'); assert pg_temp.t(1, 'convocazioni') like '%| Prova archi, sul palco |%', 'una presenza sola';
  -- detto da + da chiarire, poi confermato
  r := pg_temp.c(1, 'Scarico', '{"stato":"da_chiarire","detto_da":"Persona Due","detto_il":"01/03"}'); assert pg_temp.t(1, 'convocazioni') like '%circa 40 min; da chiarire |%' and pg_temp.v(1, 'Scarico') ->> 'detto_da' = 'Persona Due', pg_temp.t(1, 'convocazioni');
  r := pg_temp.c(1, 'Scarico', '{"stato":"confermato"}'); assert pg_temp.t(1, 'convocazioni') like '%circa 40 min |%' and pg_temp.v(1, 'Scarico') ->> 'stato' = 'confermato', pg_temp.t(1, 'convocazioni');
  -- niente da cambiare = niente revisione
  select revisione into rv from public.stageplot_schede where project_id = pg_temp.p(1);
  r := pg_temp.c(1, 'Scarico', '{"cosa":"Scarico"}'); r := pg_temp.c(1, 'Scarico', '{"cosa":"Scarico"}');
  assert (r ->> 'nessun_cambiamento')::boolean, r::text;
end $t$;

-- ═══ 4. i pasti: testo libero, solo l'ora, campi, chi se ne occupa
do $t$
declare r jsonb; x text;
begin
  perform pg_temp.come('00000000-0000-0000-0000-00000000000a');
  r := pg_temp.c(1, 'Pranzo', '{"ora":"13:00"}'); assert pg_temp.t(1, 'pasti') = replace(pg_temp.pasti(), '12:30', '13:00'), 'solo l''ora';
  x := pg_temp.t(1, 'pasti');
  r := pg_temp.c(1, 'Cena', '{"ora":"22:00"}'); assert r ->> 'errore' = 'forma_non_valida' and r::text like '%testo%' and pg_temp.t(1, 'pasti') = x, 'due ore diverse: non si indovina: ' || r::text;
  r := pg_temp.c(1, 'Cena', '{"dove":"Bar"}'); assert r ->> 'errore' = 'forma_non_valida', 'testo libero: niente parole appese';
  r := pg_temp.c(1, 'Cena', '{"quale":"Cena","per_chi":"orchestra","quanti":"40","ora":"23:15","dove":"Trattoria Prova","nota":null}');
  assert pg_temp.t(1, 'pasti') like E'%\nCena orchestra: 23:15, 40 persone, Trattoria Prova\n%', pg_temp.t(1, 'pasti');
  assert r -> 'voci' -> 0 -> 'manca' = '["se_ne_occupa"]' and r -> 'voci' -> 0 ->> 'com_era' = 'Cena dopo lo spettacolo, forse 23:00 o 23:30', r::text;
  r := pg_temp.c(1, 'Trattoria', '{"se_ne_occupa":"Persona Tre","paga":"organizzatore"}');
  assert pg_temp.t(1, 'pasti') like '%Trattoria Prova, se ne occupa Persona Tre, paga organizzatore%' and not (r -> 'voci' -> 0 ? 'manca'), r::text;
  r := pg_temp.c(1, 'Trattoria', '{"paga":"organizzatore 300 euro"}'); assert r::text like '%mai quanto%', r::text;
  r := pg_temp.m(1, '[{"op":"aggiungi","voce":{"tipo":"pasto","quale":"Merenda","stato":"non_serve"}}]'); assert pg_temp.t(1, 'pasti') like E'%\nMerenda: non serve', pg_temp.t(1, 'pasti');
  assert not (r -> 'voci' -> 0 ? 'manca'), 'un pasto che non serve non ha buchi';
end $t$;

-- ═══ 5. aggiungere, spostare, togliere; il giorno delle altre righe non cambia
do $t$
declare r jsonb; id text; x text;
begin
  perform pg_temp.come('00000000-0000-0000-0000-00000000000a');
  perform public.scheda_leggi(pg_temp.p(2));
  r := pg_temp.m(2, '[{"op":"aggiungi","voce":{"tipo":"orario","ora":"18","cosa":"Prova","chi":"Band"}},{"op":"aggiungi","voce":{"tipo":"orario","ora":"21:00","cosa":"Spettacolo"}},{"op":"aggiungi","voce":{"tipo":"orario","ora":"9:30","cosa":"Scarico"}},{"op":"aggiungi","voce":{"tipo":"orario","ora":"00:30","cosa":"Smontaggio"}}]');
  assert pg_temp.t(2, 'convocazioni') = rtrim(public.sch_modello('convocazioni'), E'\n') || E'\n| 09:30 | Scarico | | | |\n| 18:00 | Prova | Band | | |\n| 21:00 | Spettacolo | | | |\n| 00:30 | Smontaggio | | | |', 'ordine per ora: ' || r::text || pg_temp.t(2, 'convocazioni');
  assert (public.scheda_aggiorna(pg_temp.p(2), 'convocazioni', pg_temp.t(2, 'convocazioni') || ' ', (select versione from public.stageplot_scheda_sezioni where project_id = pg_temp.p(2) and sezione = 'convocazioni')) ->> 'ok')::boolean, 'il testo prodotto è valido per la strada di sempre';
  -- giorno ereditato: si toglie la riga che lo porta, la seguente se lo scrive
  perform pg_temp.scrivi(3, 'convocazioni', E'| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n| 05/03 09:00 | Uno | | | |\n| 10:00 | Due | | | |\n| 06/03 11:00 | Tre | | | |\n| 12:00 | Quattro | | | |');
  r := pg_temp.m(3, jsonb_build_array(jsonb_build_object('op', 'togli', 'id', pg_temp.v(3, 'Uno') -> 'id')));
  assert pg_temp.t(3, 'convocazioni') like '%| 05/03 10:00 | Due | | | |%| 12:00 | Quattro |%', 'il giorno passa sotto: ' || pg_temp.t(3, 'convocazioni');
  r := pg_temp.c(3, 'Tre', '{"giorno":"07/03"}'); assert pg_temp.t(3, 'convocazioni') like '%07/03 11:00 | Tre%06/03 12:00 | Quattro%', 'cambiare il giorno di una riga non sposta le altre: ' || pg_temp.t(3, 'convocazioni');
  id := pg_temp.v(3, 'Quattro') ->> 'id';
  r := pg_temp.m(3, jsonb_build_array(jsonb_build_object('op', 'sposta', 'id', id, 'dopo', 'inizio'))); assert split_part(pg_temp.t(3, 'convocazioni'), E'\n', 3) like '%Quattro%' and pg_temp.v(3, 'Quattro') ->> 'id' = id, 'sposta tiene il codice';
  r := pg_temp.m(3, jsonb_build_array(jsonb_build_object('op', 'togli', 'id', id))); assert r -> 'tolte' = jsonb_build_array(id), r::text;
  r := pg_temp.m(3, '[{"op":"aggiungi","voce":{"tipo":"orario","giorno":"07/03","cosa":"Nuova"}}]'); assert r -> 'voci' -> 0 ->> 'id' <> id, 'un codice non si riusa';
  -- tutte o nessuna
  x := pg_temp.t(3, 'convocazioni');
  r := pg_temp.m(3, jsonb_build_array(jsonb_build_object('op', 'togli', 'id', pg_temp.v(3, 'Tre') -> 'id'), '{"op":"togli","id":"o999"}'::jsonb)); assert not (r ->> 'ok')::boolean and pg_temp.t(3, 'convocazioni') = x, 'tutte o nessuna';
  r := pg_temp.m(3, '[{"op":"sostituisci_tutto","voci":[]}]'); assert r::text like '%non ammessa%' and pg_temp.t(3, 'convocazioni') = x, 'niente «riscrivi tutto»';
  r := pg_temp.m(3, '[{"op":"togli","id":"o1"}]'); assert not (r ->> 'ok')::boolean, 'l''intestazione non si toglie: ' || r::text;
end $t$;

-- ═══ 6. chi scrive il testo passa sempre; codici e campi restano dove le parole sono le stesse
do $t$
declare r jsonb; id1 text; id2 text; x text; ver integer; rv integer;
begin
  perform pg_temp.come('00000000-0000-0000-0000-00000000000a');
  perform pg_temp.scrivi(4, 'convocazioni', pg_temp.conv());
  r := pg_temp.c(4, 'Scarico', '{"presenza":"arrivo"}'); id1 := pg_temp.v(4, 'Scarico') ->> 'id'; id2 := pg_temp.v(4, 'archi') ->> 'id'; ver := (pg_temp.l(4) ->> 'versione')::int; rv := (r ->> 'revisione')::int;
  r := pg_temp.scrivi(4, 'convocazioni', replace(pg_temp.t(4, 'convocazioni'), 'circa 15:05', '15:30') || E'\n| 22:00 | Aggiunta a mano | | | |');
  assert (r ->> 'ok')::boolean, 'il testo si scrive come sempre: ' || r::text;
  assert pg_temp.v(4, 'Scarico') ->> 'id' = id1 and pg_temp.v(4, 'Scarico') ->> 'presenza' = 'arrivo', 'riga uguale: codice e campi';
  assert pg_temp.v(4, 'archi') ->> 'id' = id2 and pg_temp.v(4, 'archi') ->> 'ora' = '15:30' and pg_temp.v(4, 'archi') ->> 'toccata' = 'false', 'una riga cambiata al suo posto tiene il codice';
  assert (pg_temp.v(4, 'Aggiunta') ->> 'id') not in (id1, id2), 'riga nuova, codice nuovo';
  x := pg_temp.t(4, 'convocazioni');
  r := public.spazio_modifica(pg_temp.p(4), 'orari', jsonb_build_array(jsonb_build_object('op', 'togli', 'id', id2)), ver);
  assert r ->> 'errore' = 'versione_cambiata' and jsonb_array_length(r -> 'dati_attuali' -> 'voci') = 5 and pg_temp.t(4, 'convocazioni') = x, 'letto prima della scrittura di un altro: rifiutato: ' || r::text;
  -- ripristino della scheda: tornano testo e campi
  r := pg_temp.c(4, 'Scarico', '{"presenza":"sul_palco"}');
  r := public.scheda_ripristina(pg_temp.p(4), rv, null);
  assert (r ->> 'ok')::boolean and pg_temp.v(4, 'Scarico') ->> 'presenza' = 'arrivo' and pg_temp.v(4, 'Scarico') ->> 'id' = id1, 'ripristino: ' || r::text || pg_temp.l(4)::text;
  -- spento e riacceso: quello scritto nel mezzo vale
  update public.mcp_impostazioni set valore = 0 where chiave = 'spazi_orari';
  perform pg_temp.scrivi(4, 'convocazioni', replace(pg_temp.t(4, 'convocazioni'), 'Prova generale', 'Prova con pubblico'));
  update public.mcp_impostazioni set valore = 1 where chiave = 'spazi_orari';
  assert pg_temp.v(4, 'con pubblico') is not null and pg_temp.v(4, 'generale') is null, 'riacceso: vale il testo';
end $t$;

-- ═══ 7. telefoni: con la chiave o il token mai in chiaro, in nessuna risposta; un numero oscurato non torna nel testo
do $t$
declare r jsonb; u uuid := '00000000-0000-0000-0000-00000000000a'; vv integer; id text; x text;
begin
  perform pg_temp.come(u::text);
  perform pg_temp.scrivi(6, 'convocazioni', pg_temp.conv()); perform pg_temp.scrivi(6, 'pasti', pg_temp.pasti());
  r := public.sp_leggi_quale(u, pg_temp.p(6), 'orari', false); vv := (r ->> 'versione')::int;
  assert (r ->> 'ok')::boolean and r::text !~ '123 4567|765 4321' and r::text like '%•••%' and (r ->> 'telefoni_oscurati')::boolean, 'lettura oscurata: ' || r::text;
  id := pg_temp.v(6, 'Smontaggio') ->> 'id';
  r := public.sp_modifica_quale(u, pg_temp.p(6), 'orari', jsonb_build_array(jsonb_build_object('op', 'cambia', 'id', id, 'campi', '{"ora":"12:00"}'::jsonb)), vv, 'chiave', null, true, false);
  assert (r ->> 'ok')::boolean and r::text !~ '123 4567|765 4321', 'risposta (com''era compreso) oscurata: ' || r::text;
  assert pg_temp.t(6, 'convocazioni') like '%12:00 | Smontaggio | Service 345 123 4567 |%', 'nel testo il numero resta intero';
  r := public.sp_modifica_quale(u, pg_temp.p(6), 'orari', '[{"op":"togli","id":"o1"}]', vv, 'chiave', null, true, false); assert r ->> 'errore' = 'versione_cambiata' and r::text !~ '123 4567|765 4321', 'anche nel conflitto';
  x := pg_temp.t(6, 'convocazioni');
  r := public.sp_modifica_quale(u, pg_temp.p(6), 'orari', jsonb_build_array(jsonb_build_object('op', 'cambia', 'id', id, 'campi', '{"chi":"Service ••• 4567"}'::jsonb)), vv + 1, 'chiave', null, true, false);
  assert r ->> 'errore' = 'forma_non_valida' and r::text like '%lascia fuori questo campo%' and pg_temp.t(6, 'convocazioni') = x, 'numero oscurato rifiutato: ' || r::text;
  r := public.sp_modifica_quale(u, pg_temp.p(6), 'orari', '[{"op":"togli","id":"o3"}]', vv + 1, 'chiave', null, false, false); assert r ->> 'errore' = 'scrittura_non_permessa', 'chiave in sola lettura';
end $t$;

-- le porte vere della chiave e del token: dati oscurati, cancello in regola
do $t$
declare r jsonb; u uuid := '00000000-0000-0000-0000-00000000000a'; sid uuid := '00000000-0000-0000-0000-0000000000c1';
begin
  insert into auth.sessions (id, user_id) values (sid, u);
  perform set_config('request.jwt.claim.sub', u::text, true); perform set_config('request.jwt.claims', json_build_object('sub', u, 'client_id', 'app-finta', 'session_id', sid)::text, true);
  r := public.mcp_utente_spazio_leggi(pg_temp.p(6), 'orari');
  assert (r ->> 'ok')::boolean and (r ->> 'telefoni_oscurati')::boolean and r::text !~ '123 4567|765 4321', 'porta del token: ' || r::text;
  r := public.mcp_spazio_leggi('spk_finta', pg_temp.p(6), 'orari'); assert not coalesce((r ->> 'ok')::boolean, false), 'chiave finta';
end $t$;

-- ═══ 8. due account, Cestino, accesso diretto, token OAuth
do $t$
declare r jsonb; f text;
begin
  perform pg_temp.come('00000000-0000-0000-0000-00000000000b');
  r := pg_temp.l(6); assert r ->> 'errore' = 'non_trovato', 'un altro account non legge';
  r := public.spazio_modifica(pg_temp.p(6), 'orari', '[{"op":"togli","id":"o3"}]', 1); assert r ->> 'errore' = 'non_trovato', 'né scrive';
  perform pg_temp.come('00000000-0000-0000-0000-00000000000a', true);
  begin r := pg_temp.l(6); assert false, 'un token OAuth è passato dalla porta dell''app'; exception when others then assert sqlerrm = 'token_oauth_non_ammesso', sqlerrm; end;
  for f in select p.oid::regprocedure::text from pg_proc p where p.proname like 'sp\_orari\_%' or p.proname in ('sp_leggi_quale', 'sp_modifica_quale') loop
    assert not has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute'), 'aperta a tutti: ' || f;
  end loop;
  for f in select unnest(array['spazio_leggi', 'spazio_modifica']) loop
    assert (select has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') from pg_proc p where p.proname = f), 'permessi della porta: ' || f;
  end loop;
  update public.stageplot_projects set deleted_at = now() where id = pg_temp.p(6);
  perform pg_temp.come('00000000-0000-0000-0000-00000000000a'); r := pg_temp.l(6); assert r ->> 'errore' = 'non_trovato', 'nel Cestino';
  update public.stageplot_projects set deleted_at = null where id = pg_temp.p(6);
end $t$;
begin;
select pg_temp.come('00000000-0000-0000-0000-00000000000b');
set local role authenticated;
do $t$ begin assert (select count(*) from public.stageplot_spazi) = 0, 'RLS: un altro account non vede righe'; end $t$;
do $t$ begin update public.stageplot_spazi set dati = '{}'; assert false, 'scrittura diretta passata'; exception when insufficient_privilege then null; end $t$;
rollback;
begin;
select pg_temp.come('00000000-0000-0000-0000-00000000000a');
set local role authenticated;
do $t$ begin assert (select count(*) from public.stageplot_spazi where spazio = 'orari') > 0, 'RLS: il proprietario vede le sue'; end $t$;
rollback;

-- ═══ 9. a caso: 300 giri di scritture miste (spazio, testo, ripristino). Sempre: specchio = testo, codici unici, versione che cresce
do $t$
declare i integer; k integer; r jsonb; l jsonb; vv integer := 0; id text; x text; righe text[]; n integer := 0;
begin
  perform pg_temp.come('00000000-0000-0000-0000-00000000000a'); perform setseed(0.29);
  perform pg_temp.scrivi(7, 'convocazioni', pg_temp.conv()); perform pg_temp.scrivi(7, 'pasti', pg_temp.pasti());
  for i in 1 .. 300 loop
    l := pg_temp.l(7); assert (l ->> 'ok')::boolean, 'giro ' || i || l::text;
    assert (select count(*) = count(distinct z.v ->> 'id') from jsonb_array_elements(l -> 'voci') z(v)), 'codici doppi al giro ' || i;
    assert (l ->> 'versione')::int >= vv, 'versione indietro'; vv := (l ->> 'versione')::int;
    k := floor(random() * 7); select z.v ->> 'id' into id from jsonb_array_elements(l -> 'voci') z(v) order by random() limit 1; r := null;
    if k = 0 then r := pg_temp.m(7, jsonb_build_array(jsonb_build_object('op', 'cambia', 'id', id, 'campi', jsonb_build_object('ora', lpad(floor(random() * 24)::text, 2, '0') || ':15'))));
    elsif k = 1 then r := pg_temp.m(7, jsonb_build_array(jsonb_build_object('op', 'togli', 'id', id)));
    elsif k = 2 or jsonb_array_length(l -> 'voci') < 4 then r := pg_temp.m(7, jsonb_build_array(jsonb_build_object('op', 'aggiungi', 'voce', case when random() < 0.5 then jsonb_build_object('tipo', 'orario', 'ora', floor(random() * 23)::text || ':00', 'cosa', 'Cosa ' || i) else jsonb_build_object('tipo', 'pasto', 'quale', 'Pasto', 'per_chi', 'gruppo ' || i) end)));
    elsif k = 3 then r := pg_temp.m(7, jsonb_build_array(jsonb_build_object('op', 'sposta', 'id', id, 'dopo', 'inizio')));
    elsif k = 4 then x := pg_temp.t(7, 'convocazioni'); righe := string_to_array(x, E'\n'); if cardinality(righe) > 2 then righe[3 + floor(random() * (cardinality(righe) - 2))::int] := '| 07:0' || floor(random() * 9) || ' | A mano | | | |'; perform pg_temp.scrivi(7, 'convocazioni', array_to_string(righe, E'\n')); end if;
    elsif k = 5 then perform pg_temp.scrivi(7, 'pasti', pg_temp.t(7, 'pasti') || E'\n- nota ' || floor(random() * 3));
    else perform public.scheda_ripristina(pg_temp.p(7), greatest(1, (select revisione - floor(random() * 6)::int from public.stageplot_schede where project_id = pg_temp.p(7))), null); end if;
    if (r ->> 'ok')::boolean and r ? 'revisione_prima' then
      n := n + 1;
      assert (select public.sp_orari_md(s.dati -> 'voci', 'convocazioni') = pg_temp.t(7, 'convocazioni') and public.sp_orari_md(s.dati -> 'voci', 'pasti') = pg_temp.t(7, 'pasti') and s.versione = (pg_temp.l(7) ->> 'versione')::int
                from public.stageplot_spazi s where s.project_id = pg_temp.p(7) and s.spazio = 'orari'), 'specchio diverso dal testo al giro ' || i;
    end if;
  end loop;
  assert n > 80, 'troppo poche scritture riuscite: ' || n;
end $t$;

-- ═══ 9b. quello che i lettori di oggi capiscono (rilettura del 29/12)
do $t$
declare r jsonb; x text; H constant text := E'| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n';
begin
  perform pg_temp.come('00000000-0000-0000-0000-00000000000a');
  -- riga nuova senza giorno in una tabella con più giorni: si chiede; con il giorno va al suo posto
  perform pg_temp.scrivi(9, 'convocazioni', H || E'| 17/04 10:00 | Prova | | | |\n| 21:00 | Concerto | | | |\n| 18/04 09:00 | Rientro | | | |');
  r := pg_temp.m(9, '[{"op":"aggiungi","voce":{"tipo":"orario","ora":"15:00","cosa":"Foto"}}]'); assert not (r ->> 'ok')::boolean and r::text like '%di che giorno è? In questa tabella ci sono 17/04, 18/04%', r::text;
  r := pg_temp.m(9, '[{"op":"aggiungi","voce":{"tipo":"orario","giorno":"17/4","ora":"15:00","cosa":"Foto"}}]');
  assert split_part(pg_temp.t(9, 'convocazioni'), E'\n', 4) = '| 17/04 15:00 | Foto | | | |' and r -> 'voci' -> 0 ->> 'dopo' = pg_temp.v(9, 'Prova') ->> 'id' and pg_temp.v(9, 'Concerto') ->> 'giorno_vale' = '17/04', r::text || pg_temp.t(9, 'convocazioni');
  r := pg_temp.m(9, '[{"op":"aggiungi","voce":{"tipo":"orario","giorno":"31/02","cosa":"x"}}]'); assert not (r ->> 'ok')::boolean, 'il 31/02 non esiste';
  r := pg_temp.c(9, 'Foto', '{"giorno":"sab 17/04"}'); assert pg_temp.t(9, 'convocazioni') not like '%sab%', 'solo la data';
  r := pg_temp.m(9, jsonb_build_array(jsonb_build_object('op', 'sposta', 'id', pg_temp.v(9, 'Foto') -> 'id', 'dopo', pg_temp.v(9, 'Concerto') -> 'id'))); assert r -> 'voci' -> 0 ->> 'id' = pg_temp.v(9, 'Foto') ->> 'id', 'sposta riporta la riga spostata: ' || r::text;
  -- la fine che resta indietro
  perform pg_temp.scrivi(9, 'convocazioni', H || E'| 10:00-12:00 | Prova a leggio | | | |\n| 22:00-23:00 | Festa | | | |\n| 18:00 oppure 19:00 | Trucco | | | |\n| 02:00 | Partenza | | | |');
  r := pg_temp.c(9, 'Prova', '{"ora":"14:00"}'); assert r::text like '%viene prima dell%', r::text;
  r := pg_temp.c(9, 'Prova', '{"ora":"10:30"}'); assert pg_temp.t(9, 'convocazioni') like '%| 10:30-12:00 |%', r::text;
  r := pg_temp.c(9, 'Festa', '{"fine":"01:00"}'); assert (r ->> 'ok')::boolean, 'dopo mezzanotte: ' || r::text;
  r := pg_temp.c(9, 'Prova', '{"presenza":"sul_palco"}'); assert pg_temp.t(9, 'convocazioni') like '%| Prova, sul palco |%', pg_temp.t(9, 'convocazioni');
  r := pg_temp.c(9, 'Prova', '{"cosa":"Prova a leggio"}'); assert pg_temp.t(9, 'convocazioni') like '%| Prova a leggio |%', pg_temp.t(9, 'convocazioni');
  -- confermato vale solo se la riga non ha più dubbi, e decade se cambia l'ora
  r := pg_temp.c(9, 'Trucco', '{"stato":"confermato"}'); assert not (r ->> 'ok')::boolean, '«oppure» non è confermato';
  r := pg_temp.c(9, 'Trucco', '{"stato":"confermato","ora":"18:30","detto_da":"Persona Uno"}'); assert pg_temp.v(9, 'Trucco') ->> 'stato' = 'confermato', r::text;
  r := pg_temp.c(9, 'Trucco', '{"ora":"18:45"}'); assert not (pg_temp.v(9, 'Trucco') ? 'stato') and not (pg_temp.v(9, 'Trucco') ? 'detto_da'), 'la conferma era per l''ora di prima: ' || r::text;
  foreach x in array array['in attesa di risposta', 'proposta di Persona', 'non ancora deciso', 'circa 15:05', 'chi viene?', 'lo dirà domani'] loop assert public.sp_orari_dubbia(x), x; end loop;
  foreach x in array array['circa 40 min', 'server Discord', 'nota', 'non serve'] loop assert not public.sp_orari_dubbia(x), x; end loop;
  -- pasti
  perform pg_temp.scrivi(9, 'pasti', E'- Pranzo: 12:30 al bar di fronte, 14 persone, due celiaci\nCena orchestra al ristorante (chiude 22:30)\nCena band: 19:00-20:00');
  x := pg_temp.t(9, 'pasti');
  r := pg_temp.c(9, 'Pranzo', '{"quale":"Pranzo","se_ne_occupa":"Persona"}'); assert not (r ->> 'ok')::boolean and r::text like '%devono restare%', 'le parole non spariscono in silenzio: ' || r::text;
  r := pg_temp.c(9, 'ristorante', '{"ora":"20:00"}'); assert not (r ->> 'ok')::boolean, 'l''ora di chiusura non è l''ora della cena';
  r := pg_temp.c(9, 'band', '{"ora":"21:00"}'); assert not (r ->> 'ok')::boolean and pg_temp.t(9, 'pasti') = x, 'la fine resterebbe indietro';
  r := pg_temp.c(9, 'band', '{"ora":"19:15"}'); assert pg_temp.t(9, 'pasti') like '%band: 19:15-20:00', pg_temp.t(9, 'pasti');
  r := pg_temp.c(9, 'Pranzo', '{"quale":"Pranzo","ora":"12:30","se_ne_occupa":"Persona","nota":"due celiaci"}'); assert pg_temp.t(9, 'pasti') like '- Pranzo: 12:30, se ne occupa Persona; due celiaci%', pg_temp.t(9, 'pasti');
  r := pg_temp.c(9, 'Pranzo', '{"stato":"non_serve"}'); assert pg_temp.t(9, 'pasti') like E'- Pranzo: non serve; due celiaci\n%' and pg_temp.v(9, 'Pranzo') ->> 'se_ne_occupa' = 'Persona', 'non serve: niente ora nel testo: ' || pg_temp.t(9, 'pasti');
end $t$;

-- ═══ 9c. annullare riporta i campi di allora; numeri che non sono l'ora; Capodanno
do $t$
declare r jsonb; rv integer; x text; id text; H constant text := E'| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n';
begin
  perform pg_temp.come('00000000-0000-0000-0000-00000000000a');
  perform pg_temp.scrivi(9, 'convocazioni', H || E'| 09:00 | A | | | |\n| 10:00 | B | | | |'); id := pg_temp.v(9, '| A |') ->> 'id';
  r := pg_temp.c(9, '| A |', '{"stato":"confermato","detto_da":"Persona Uno"}'); rv := (r ->> 'revisione_prima')::int; x := pg_temp.t(9, 'convocazioni');
  assert pg_temp.v(9, '| A |') ->> 'stato' = 'confermato', r::text;
  r := public.scheda_ripristina(pg_temp.p(9), rv, null);
  assert not (r ? 'nessun_cambiamento') and (r ->> 'revisione')::int = rv + 2 and not (pg_temp.v(9, '| A |') ? 'stato') and pg_temp.v(9, '| A |') ->> 'toccata' = 'false' and pg_temp.t(9, 'convocazioni') = x, 'annullare un solo campo: ' || r::text || pg_temp.l(9)::text;
  assert (public.scheda_ripristina(pg_temp.p(9), rv, null) ->> 'nessun_cambiamento')::boolean, 'già lì: niente da fare';
  r := public.scheda_ripristina(pg_temp.p(9), rv + 1, null); assert pg_temp.v(9, '| A |') ->> 'detto_da' = 'Persona Uno', 'annullare l''annullamento: ' || r::text;
  r := pg_temp.c(9, '| A |', '{"ora":"09:30"}'); r := public.scheda_ripristina(pg_temp.p(9), rv, 'convocazioni');
  assert pg_temp.t(9, 'convocazioni') = x and not (pg_temp.v(9, '| A |') ? 'stato') and pg_temp.v(9, '| A |') ->> 'id' = id, 'la revisione chiesta, non l''ultima con quel testo: ' || pg_temp.l(9)::text;
  -- una nota accodata dopo i campi: i campi restano nella revisione della nota
  r := pg_temp.c(9, '| B |', '{"detto_da":"Persona Due"}'); r := pg_temp.scrivi(9, 'convocazioni', x || E'\n| 11:00 | C | | | |'); rv := (r ->> 'revisione')::int;
  r := pg_temp.c(9, '| B |', '{"detto_da":null}'); r := public.scheda_ripristina(pg_temp.p(9), rv, null); assert pg_temp.v(9, '| B |') ->> 'detto_da' = 'Persona Due', 'campi di allora: ' || pg_temp.l(9)::text;
  -- altre parole nella cella dell'ora
  perform pg_temp.scrivi(9, 'convocazioni', H || E'| 18:00 porte, 18:30 sala | Apertura | | | |\n| verso le 15:05 | Archi | | | |');
  r := pg_temp.c(9, 'Apertura', '{"ora":"18:15"}'); assert not (r ->> 'ok')::boolean and r::text like '%dice anche altro%', r::text;
  r := pg_temp.c(9, 'Archi', '{"ora":"15:10"}'); assert pg_temp.t(9, 'convocazioni') like '%| 15:10 | Archi%', r::text;
  -- febbraio prima di marzo, gennaio dopo dicembre
  perform pg_temp.scrivi(9, 'convocazioni', H || E'| 28/02 09:00 | Uno | | | |\n| 28/02 20:00 | Due | | | |');
  r := pg_temp.m(9, '[{"op":"aggiungi","voce":{"tipo":"orario","giorno":"01/03","ora":"10:00","cosa":"Tre"}}]'); assert pg_temp.t(9, 'convocazioni') like '%Due%Tre%', pg_temp.t(9, 'convocazioni');
  perform pg_temp.scrivi(9, 'convocazioni', H || E'| 31/12 22:00 | Uno | | | |');
  r := pg_temp.m(9, '[{"op":"aggiungi","voce":{"tipo":"orario","giorno":"01/01","ora":"10:00","cosa":"Tre"}}]'); assert pg_temp.t(9, 'convocazioni') like '%Uno%Tre%', pg_temp.t(9, 'convocazioni');
  -- pasti: prezzi, note datate, parole
  perform pg_temp.scrivi(9, 'pasti', E'- Pranzo al bar, 12.50 a testa\n- 28/12/2026 10:41 — Cena alle 21 in sala\n- 28/12/2026 10:45 — Merenda: 16:30 in camerino'); x := pg_temp.t(9, 'pasti');
  r := pg_temp.c(9, 'Pranzo', '{"ora":"13:00"}'); assert not (r ->> 'ok')::boolean, 'un prezzo non è un''ora';
  r := pg_temp.c(9, 'Cena', '{"ora":"22:00"}'); assert not (r ->> 'ok')::boolean and pg_temp.t(9, 'pasti') = x, 'l''ora della nota non è l''ora della cena';
  r := pg_temp.c(9, 'Merenda', '{"ora":"17:00"}'); assert pg_temp.t(9, 'pasti') = replace(x, '16:30', '17:00'), r::text;
  r := pg_temp.scrivi(9, 'pasti', x || E'\nSpuntino: 20:00 o 21:00'); r := pg_temp.c(9, 'Spuntino', '{"ora":"22:00"}'); assert not (r ->> 'ok')::boolean, 'due ore possibili: non si indovina: ' || r::text;
  r := pg_temp.c(9, 'Cena', '{"quale":"Cena","testo":"Cena da qualcuno"}'); assert not (r ->> 'ok')::boolean, 'testo e campi insieme';
end $t$;

-- ═══ 9d. dalla terza rilettura: campi di allora, conferme decadute, giorno delle righe nuove, ore scritte corte
do $t$
declare r jsonb; rv integer; x text; q text; H constant text := E'| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n';
begin
  perform pg_temp.come('00000000-0000-0000-0000-00000000000a');
  -- riga tolta e rimessa dal testo: ciò che la lettura mostrava è ciò che torna
  perform pg_temp.scrivi(9, 'pasti', E'Pranzo: 13:00\nCena: 20:00');
  r := pg_temp.c(9, 'Cena', '{"stato":"confermato","detto_da":"Persona Tre"}'); x := pg_temp.t(9, 'pasti');
  perform pg_temp.scrivi(9, 'pasti', 'Pranzo: 13:00'); perform pg_temp.scrivi(9, 'pasti', x);
  assert pg_temp.v(9, 'Cena') ->> 'detto_da' = 'Persona Tre', pg_temp.l(9)::text;
  r := pg_temp.c(9, 'Pranzo', '{"ora":"13:30"}'); rv := (r ->> 'revisione_prima')::int; r := public.scheda_ripristina(pg_temp.p(9), rv, 'pasti');
  assert pg_temp.t(9, 'pasti') = x and pg_temp.v(9, 'Cena') ->> 'detto_da' = 'Persona Tre' and pg_temp.v(9, 'Cena') ->> 'stato' = 'confermato', 'il ripristino perde ciò che la lettura mostrava: ' || pg_temp.l(9)::text;
  assert (public.scheda_ripristina(pg_temp.p(9), (r ->> 'revisione')::int, 'pasti') ->> 'nessun_cambiamento')::boolean, 'alla revisione attuale non cambia niente';
  -- conferma decaduta, poi le vecchie parole riscritte a mano
  perform pg_temp.scrivi(9, 'convocazioni', H || '| 15:00 | Prova | | | |'); r := pg_temp.c(9, 'Prova', '{"stato":"confermato"}'); x := pg_temp.t(9, 'convocazioni');
  r := pg_temp.c(9, 'Prova', '{"ora":"16:00"}'); perform pg_temp.scrivi(9, 'convocazioni', x);
  assert pg_temp.v(9, 'Prova') ->> 'stato' is distinct from 'confermato', 'conferma tornata da sola: ' || pg_temp.l(9)::text;
  -- ore scritte corte: si cambiano; fasce e altre parole no
  foreach q in array array['ore 18', '18', 'alle 18', 'h18', '18:00 circa', '18:00/18:30', '18:00 oppure 19:00', '18 o 19', '18:00 da confermare', 'ore 18.00', '~18:00'] loop
    perform pg_temp.scrivi(9, 'convocazioni', H || '| ' || q || ' | Corta | | | |'); r := pg_temp.c(9, 'Corta', '{"ora":"19:30"}'); assert pg_temp.t(9, 'convocazioni') like '%| 19:30 | Corta%', q || r::text;
  end loop;
  foreach q in array array['18-20', 'dalle 9 alle 10', 'dalle 18:00 alle 20:00', '18:00 alle ore 20:00', 'dalle ore 18:00 alle ore 20:00', '18:00 - ore 20:00', '18:00 – circa 20:00', '18:00 (circa) - 20:00', 'dalle h18 fino alle h20', '18:00 circa - 20:00', 'dalle 18:00 circa alle 20:00 circa', '18:00 tbc - 20:00', '18:00 (da confermare) - 20:00', '18:00 h - 20:00 h', '18:00 -- 20:00', '18:00 ~ 20:00', '18:00, alle 20:00', '18:00 (alle 20:00)', '18:00 ore 20:00', '18 sala 2', '18 porte'] loop
    perform pg_temp.scrivi(9, 'convocazioni', H || '| ' || q || ' | Lunga | | | |'); r := pg_temp.c(9, 'Lunga', '{"ora":"19:30"}'); assert not (r ->> 'ok')::boolean, q || r::text;
  end loop;
  -- giorno: chiesto anche con `dopo`; scritto se è uno solo; le righe senza giorno restano fra loro
  perform pg_temp.scrivi(9, 'convocazioni', H || E'| 17/04 10:00 | A | | | |\n| 18/04 10:00 | B | | | |'); x := pg_temp.t(9, 'convocazioni');
  r := pg_temp.m(9, '[{"op":"aggiungi","dopo":"inizio","voce":{"tipo":"orario","ora":"09:00","cosa":"Ritrovo"}}]'); assert not (r ->> 'ok')::boolean and r::text like '%di che giorno%' and pg_temp.t(9, 'convocazioni') = x, r::text;
  perform pg_temp.scrivi(9, 'convocazioni', H || E'| 17/04 10:00 | A | | | |\n| 21:00 | B | | | |');
  r := pg_temp.m(9, '[{"op":"aggiungi","voce":{"tipo":"orario","ora":"09:00","cosa":"Ritrovo"}}]'); assert pg_temp.t(9, 'convocazioni') = H || E'| 17/04 09:00 | Ritrovo | | | |\n| 17/04 10:00 | A | | | |\n| 21:00 | B | | | |', pg_temp.t(9, 'convocazioni');
  perform pg_temp.scrivi(9, 'convocazioni', H || E'| 10:00 | A | | | |\n| 21:00 | B | | | |\n| 18/04 18:00 | C | | | |');
  r := pg_temp.m(9, '[{"op":"aggiungi","voce":{"tipo":"orario","ora":"12:00","cosa":"Foto"}}]'); assert pg_temp.t(9, 'convocazioni') = H || E'| 10:00 | A | | | |\n| 12:00 | Foto | | | |\n| 21:00 | B | | | |\n| 18/04 18:00 | C | | | |', pg_temp.t(9, 'convocazioni');
end $t$;

-- ═══ 9e. dalla rilettura finale
do $t$
declare r jsonb; x text; H constant text := E'| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n';
begin
  perform pg_temp.come('00000000-0000-0000-0000-00000000000a');
  -- `ora` null non svuota una cella a parole; toglie un'ora vera
  perform pg_temp.scrivi(9, 'convocazioni', H || E'| 18:00 porte, 18:30 sala | Apertura | | | |\n| 15:00 | Prova | | | |');
  r := pg_temp.c(9, 'Apertura', '{"nota":"x","ora":null,"fine":null}'); assert pg_temp.t(9, 'convocazioni') like '%| 18:00 porte, 18:30 sala | Apertura | | | x |%', r::text;
  r := pg_temp.c(9, 'Prova', '{"ora":null}'); assert pg_temp.t(9, 'convocazioni') like E'%\n| | Prova%' or pg_temp.t(9, 'convocazioni') like E'%\n|  | Prova%', pg_temp.t(9, 'convocazioni');
  -- senza ora e senza giorno: fra le righe senza giorno
  perform pg_temp.scrivi(9, 'convocazioni', H || E'| 10:00 | A | | | |\n| 18/04 09:00 | B | | | |');
  r := pg_temp.m(9, '[{"op":"aggiungi","voce":{"tipo":"orario","quando":"sera","cosa":"Foto"}}]'); assert pg_temp.t(9, 'convocazioni') = H || E'| 10:00 | A | | | |\n| sera | Foto | | | |\n| 18/04 09:00 | B | | | |', pg_temp.t(9, 'convocazioni');
  -- una conferma che la lettura non mostrava più non torna annullando altro
  perform pg_temp.scrivi(9, 'pasti', E'Pranzo: 13:00\nCena: 20:00'); r := pg_temp.c(9, 'Cena', '{"stato":"confermato","detto_da":"Persona Tre"}'); x := pg_temp.t(9, 'pasti');
  perform pg_temp.scrivi(9, 'pasti', replace(x, '20:00', '21:00')); r := pg_temp.c(9, 'Foto', '{"nota":"y"}'); assert (r ->> 'ok')::boolean, r::text;
  perform pg_temp.scrivi(9, 'pasti', x); assert not (pg_temp.v(9, 'Cena') ? 'detto_da'), pg_temp.l(9)::text;
  r := pg_temp.c(9, 'Pranzo', '{"ora":"13:30"}'); r := public.scheda_ripristina(pg_temp.p(9), (r ->> 'revisione_prima')::int, 'pasti');
  assert pg_temp.t(9, 'pasti') = x and not (pg_temp.v(9, 'Cena') ? 'detto_da'), 'conferma tornata annullando: ' || pg_temp.l(9)::text;
end $t$;

-- ═══ 9f. la conferma decade solo se cambia davvero quando
do $t$
declare r jsonb; H constant text := E'| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n';
begin
  perform pg_temp.come('00000000-0000-0000-0000-00000000000a');
  perform pg_temp.scrivi(9, 'convocazioni', H || E'| sera | Uno | | | |\n| 15:00 | Due | | | |');
  r := pg_temp.c(9, 'Uno', '{"stato":"confermato","detto_da":"Persona Tre"}'); r := pg_temp.c(9, 'Uno', '{"nota":"x","ora":null,"fine":null}');
  assert pg_temp.v(9, 'Uno') ->> 'stato' = 'confermato' and pg_temp.v(9, 'Uno') ->> 'detto_da' = 'Persona Tre', r::text;
  r := pg_temp.c(9, 'Due', '{"stato":"confermato","detto_da":"Persona Tre"}'); r := pg_temp.c(9, 'Due', '{"nota":"y","ora":"15:00","fine":null}'); assert pg_temp.v(9, 'Due') ->> 'stato' = 'confermato', r::text;
  r := pg_temp.c(9, 'Due', '{"fine":"16:00"}'); assert not (pg_temp.v(9, 'Due') ? 'detto_da') and pg_temp.v(9, 'Due') ->> 'stato' is distinct from 'confermato', r::text;
  perform pg_temp.scrivi(9, 'pasti', 'Cena in sala alle 20:00'); r := pg_temp.c(9, 'Cena', '{"stato":"confermato"}'); r := pg_temp.c(9, 'Cena', '{"ora":"21:00"}'); assert pg_temp.v(9, 'Cena') ->> 'stato' is distinct from 'confermato', r::text;
  -- la stessa ora scritta in un'altra forma non è un cambiamento
  perform pg_temp.scrivi(9, 'convocazioni', H || E'| 18.00 | Uno | | | |\n| 9:00 | Due | | | |\n| 19:00 (TBC) | Tre | | | |');
  r := pg_temp.c(9, 'Uno', '{"stato":"confermato","detto_da":"Persona Tre"}'); r := pg_temp.c(9, 'Uno', '{"nota":"x","fine":null}'); assert pg_temp.v(9, 'Uno') ->> 'detto_da' = 'Persona Tre' and pg_temp.v(9, 'Uno') ->> 'stato' = 'confermato', r::text;
  r := pg_temp.c(9, 'Due', '{"detto_da":"Persona Tre"}'); r := pg_temp.c(9, 'Due', '{"ora":"09:00"}'); assert pg_temp.v(9, 'Due') ->> 'detto_da' = 'Persona Tre', r::text;
  r := pg_temp.c(9, 'Tre', '{"detto_da":"Persona Tre"}'); r := pg_temp.c(9, 'Tre', '{"stato":"confermato"}'); assert pg_temp.v(9, 'Tre') ->> 'detto_da' = 'Persona Tre' and pg_temp.v(9, 'Tre') ->> 'stato' = 'confermato', r::text;
  assert public.sp_orari_senza_conferme('[]') = '[]'::jsonb and public.sp_orari_senza_conferme(null) is null, 'una sezione vuota resta vuota';
  -- il giorno che si scrive da solo in un'altra riga non toglie la sua conferma
  perform pg_temp.scrivi(9, 'convocazioni', H || E'| 17/04 10:00 | Uno | | | |\n| 18/04 10:00 | Due | | | |\n| 21:00 | Tre | | | |');
  r := pg_temp.c(9, 'Tre', '{"stato":"confermato"}'); r := pg_temp.m(9, jsonb_build_array(jsonb_build_object('op', 'togli', 'id', pg_temp.v(9, 'Due') ->> 'id')));
  assert pg_temp.t(9, 'convocazioni') like '%| 18/04 21:00 | Tre%' and pg_temp.v(9, 'Tre') ->> 'stato' = 'confermato', pg_temp.l(9)::text;
end $t$;

-- ═══ 10. limiti
do $t$
declare r jsonb;
begin
  perform pg_temp.come('00000000-0000-0000-0000-00000000000a'); perform public.scheda_leggi(pg_temp.p(8));
  r := pg_temp.m(8, (select jsonb_agg(jsonb_build_object('op', 'aggiungi', 'voce', jsonb_build_object('tipo', 'orario', 'cosa', 'Riga ' || n))) from generate_series(1, 50) n)); assert (r ->> 'ok')::boolean, r::text;
  r := pg_temp.m(8, (select jsonb_agg(jsonb_build_object('op', 'aggiungi', 'voce', jsonb_build_object('tipo', 'orario', 'cosa', 'Riga ' || n))) from generate_series(1, 20) n)); assert r ->> 'errore' = 'forma_non_valida', 'le stesse 60 righe della strada di sempre: ' || left(r::text, 300);
  r := pg_temp.m(8, '[{"op":"aggiungi","voce":{"tipo":"orario","cosa":"x","ora":"25:00"}}]'); assert r::text like '%ora: scrivila così%' and (r ->> 'posizione')::int = 1, r::text;
  r := pg_temp.m(8, '[{"op":"aggiungi","voce":{"tipo":"orario","cosa":"x","giorno":"40/13"}}]'); assert r::text like '%giorno:%', r::text;
  r := pg_temp.m(8, '[{"op":"aggiungi","voce":{"tipo":"orario","cosa":"x","colore":"y"}}]'); assert r::text like '%campo sconosciuto%', r::text;
  r := pg_temp.m(8, '[]'); assert r ->> 'errore' = 'forma_non_valida', 'nessuna operazione';
end $t$;

-- ═══ 0162 · «chiesto a… il…» come campi
do $t$
declare r jsonb; q jsonb; oggi text := to_char(now() at time zone 'Europe/Rome', 'DD/MM');
begin
  insert into public.stageplot_projects (id, user_id, title, data) values (pg_temp.p(40), '00000000-0000-0000-0000-00000000000a', 'Prova 40', '{}');
  update public.mcp_impostazioni set valore = 1 where chiave in ('spazi', 'spazi_orari');
  perform pg_temp.come('00000000-0000-0000-0000-00000000000a'); perform public.scheda_leggi(pg_temp.p(40));
  perform pg_temp.scrivi(40, 'convocazioni', E'| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n| 09:00 | Scarico | Service | Retro | due furgoni |\n| 15:30 | Prova | | | |');
  perform pg_temp.scrivi(40, 'pasti', E'Cena orchestra: 19:00, 42 persone\nPranzo tecnici: chi se ne occupa, chiesto il 10/04 al teatro, da confermare; senza glutine\nAltro pasto a parole');
  -- letta anche se l'ha scritta «Chiedi»
  q := pg_temp.v(40, 'Pranzo tecnici'); assert q ->> 'chiesto_a' = 'teatro' and q ->> 'chiesto_il' = '10/04', q::text;
  assert not (pg_temp.v(40, 'Scarico') ? 'chiesto_a');
  -- un orario: l'ora e la nota restano
  r := pg_temp.c(40, 'Scarico', '{"chiesto_a":"service","chiesto_il":"9/4"}'); assert (r ->> 'ok')::boolean, r::text;
  assert pg_temp.t(40, 'convocazioni') like '%| 09:00 | Scarico | Service | Retro | due furgoni; chiesto il 09/04 al service, da confermare |%', pg_temp.t(40, 'convocazioni');
  q := pg_temp.v(40, 'Scarico'); assert q ->> 'nota' = 'due furgoni' and q ->> 'ora' = '09:00' and q ->> 'chiesto_a' = 'service' and q ->> 'chiesto_il' = '09/04', q::text;
  r := pg_temp.c(40, 'Scarico', '{"nota":"tre furgoni"}'); assert pg_temp.t(40, 'convocazioni') like '%| tre furgoni; chiesto il 09/04 al service, da confermare |%', 'cambiare la nota non toglie la domanda: ' || pg_temp.t(40, 'convocazioni');
  r := pg_temp.c(40, 'Scarico', '{"nota":"tre furgoni; chiesto il 09/04 al service, da confermare"}'); assert pg_temp.t(40, 'convocazioni') like '%| tre furgoni; chiesto il 09/04 al service, da confermare |%', 'la domanda non si raddoppia: ' || pg_temp.t(40, 'convocazioni');
  r := pg_temp.c(40, 'Scarico', '{"ora":"08:30"}'); assert pg_temp.t(40, 'convocazioni') like '%| 08:30 | Scarico | Service | Retro | tre furgoni; chiesto il 09/04 al service, da confermare |%', pg_temp.t(40, 'convocazioni');
  r := pg_temp.c(40, 'Scarico', '{"chiesto_a":null}'); assert pg_temp.t(40, 'convocazioni') like '%| Retro | tre furgoni |%', pg_temp.t(40, 'convocazioni');
  r := pg_temp.c(40, 'Prova', '{"chiesto_a":"produzione"}'); assert pg_temp.t(40, 'convocazioni') like '%chiesto il ' || oggi || ' alla produzione, da confermare |%', 'senza data vale oggi';
  r := pg_temp.c(40, 'Prova', '{"stato":"confermato"}'); assert (r ->> 'ok')::boolean and pg_temp.t(40, 'convocazioni') like '%| 15:30 | Prova | | | |%', 'confermata: la domanda finisce: ' || r::text || pg_temp.t(40, 'convocazioni');
  -- un pasto a parole: la frase va in coda, le parole restano
  r := pg_temp.c(40, 'Cena orchestra', '{"chiesto_a":"organizzatore","chiesto_il":"10/04"}');
  assert pg_temp.t(40, 'pasti') like E'Cena orchestra: 19:00, 42 persone; chiesto il 10/04 all''organizzatore, da confermare\n%', r::text || pg_temp.t(40, 'pasti');
  r := pg_temp.c(40, 'Cena orchestra', '{"chiesto_a":null}'); assert pg_temp.t(40, 'pasti') like E'Cena orchestra: 19:00, 42 persone\n%', pg_temp.t(40, 'pasti');
  -- la domanda che «Chiedi» ha scritto a metà riga si toglie senza portar via il resto
  r := pg_temp.c(40, 'Pranzo tecnici', '{"chiesto_a":null}'); assert (r ->> 'ok')::boolean, r::text; assert pg_temp.t(40, 'pasti') like '%Pranzo tecnici: chi se ne occupa; senza glutine%', pg_temp.t(40, 'pasti');
  -- un pasto a campi: la risposta chiude la domanda
  r := pg_temp.c(40, 'Cena orchestra', '{"quale":"Cena","per_chi":"orchestra","ora":"19:00","fine":"20:00","quanti":"42","nota":null,"chiesto_a":"teatro","chiesto_il":"10/04"}'); assert (r ->> 'ok')::boolean, r::text;
  assert pg_temp.t(40, 'pasti') like E'Cena orchestra: 19:00-20:00, 42 persone; chiesto il 10/04 al teatro, da confermare\n%', pg_temp.t(40, 'pasti');
  r := pg_temp.c(40, 'Cena orchestra', '{"se_ne_occupa":"il teatro"}'); assert pg_temp.t(40, 'pasti') like E'Cena orchestra: 19:00-20:00, 42 persone, se ne occupa il teatro\n%', pg_temp.t(40, 'pasti');
  assert not (pg_temp.v(40, 'Cena orchestra') ? 'chiesto_a');
  r := pg_temp.m(40, jsonb_build_array(jsonb_build_object('op', 'com_era', 'id', pg_temp.v(40, 'Cena orchestra') -> 'id'))); assert pg_temp.t(40, 'pasti') like E'Cena orchestra: 19:00, 42 persone\n%', 'com''era: ' || pg_temp.t(40, 'pasti');
  -- rifiuti
  assert pg_temp.c(40, 'Scarico', '{"chiesto_a":"Mario Rossi"}') ->> 'errore' = 'forma_non_valida'; assert pg_temp.c(40, 'Scarico', '{"chiesto_il":"10/04"}') ->> 'errore' = 'forma_non_valida', 'la data senza chi';
  assert pg_temp.c(40, 'Scarico', '{"chiesto_a":"teatro","chiesto_il":"45/13"}') ->> 'errore' = 'forma_non_valida';
end $t$;

-- ═══ 0162 · i casi della rilettura: la domanda in «Cosa», chiusa e non tornata, riscritta, doppia, in inglese, stati
create function pg_temp.riga(n integer, sez text, prima text, campi jsonb) returns text language plpgsql as $f$
declare r jsonb;
begin   -- scrive quella sola riga, la cambia, la rilegge
  perform pg_temp.scrivi(n, sez, case when sez = 'convocazioni' then E'| Ora | Cosa | Chi | Dove | Nota |\n|---|---|---|---|---|\n' else '' end || prima);
  r := pg_temp.m(n, jsonb_build_array(jsonb_build_object('op', 'cambia', 'id', (case when sez = 'pasti' then pg_temp.l(n) -> 'voci' -> -1 else pg_temp.l(n) -> 'voci' -> 0 end) -> 'id', 'campi', campi)));
  if not (r ->> 'ok')::boolean then return 'NO ' || (r -> 'elenco' ->> 0); end if;
  return regexp_replace(pg_temp.t(n, sez), '^.*\n', '', 'n');
end $f$;
create function pg_temp.ultima(n integer, sez text) returns text language sql as $f$ select (regexp_match(pg_temp.t(n, sez), '[^\n]*$'))[1] $f$;
create function pg_temp.prova(sez text, prima text, campi jsonb, atteso text) returns void language plpgsql as $f$
declare x text := pg_temp.riga(40, sez, prima, campi);
begin if x not like 'NO %' then x := pg_temp.ultima(40, sez); end if; assert x like atteso, format('%s + %s → %s (atteso %s)', prima, campi, x, atteso); end $f$;
do $t$
declare q jsonb; k constant text := '| | Camerini: chiesto il 10/04 al teatro, da confermare | | | |';
begin
  perform pg_temp.come('00000000-0000-0000-0000-00000000000a');
  perform pg_temp.prova('convocazioni', k, '{"nota":"tre stanze"}', '| | Camerini: chiesto il 10/04 al teatro, da confermare | | | tre stanze |');
  perform pg_temp.prova('convocazioni', k, '{"chiesto_a":null}', '| | Camerini: | | | |');
  perform pg_temp.prova('convocazioni', k, '{"stato":"confermato"}', '| | Camerini: | | | |');
  perform pg_temp.prova('convocazioni', k, '{"chiesto_a":"service","chiesto_il":"11/04"}', '| | Camerini: | | | chiesto il 11/04 al service, da confermare |');
  perform pg_temp.prova('convocazioni', k, '{"cosa":"Camerini: tre"}', '| | Camerini: tre | | | |');
  perform pg_temp.m(40, jsonb_build_array(jsonb_build_object('op', 'cambia', 'id', pg_temp.v(40, 'Camerini') -> 'id', 'campi', '{"nota":"piano terra"}'::jsonb))); assert pg_temp.ultima(40, 'convocazioni') = '| | Camerini: tre | | | piano terra |', 'una domanda chiusa non torna: ' || pg_temp.ultima(40, 'convocazioni');
  perform pg_temp.prova('convocazioni', '| 9:00 | Scarico | | | furgone; chiesto il 09/04 al service, da confermare |', '{"nota":"furgone; chiesto il 11/04 al teatro, da confermare"}', '%| furgone; chiesto il 11/04 al teatro, da confermare |');
  perform pg_temp.prova('convocazioni', '| 9:00 | Scarico | | | x |', '{"chiesto_a":"teatro","chiesto_il":"10/04","nota":"y"}', '%| y; chiesto il 10/04 al teatro, da confermare |');
  -- due domande: non si sceglie e non si staccano dalla loro parola
  perform pg_temp.prova('convocazioni', '| | Varie | | | luci: chiesto il 09/04 al service, da confermare; chiavi: chiesto il 10/04 al teatro, da confermare |', '{"chiesto_a":null}', 'NO chiesto_a: in questa riga%');
  perform pg_temp.prova('convocazioni', '| | Varie | | | luci: chiesto il 09/04 al service, da confermare; chiavi: chiesto il 10/04 al teatro, da confermare |', '{"nota":"luci: chiesto il 09/04 al service, da confermare; chiavi: chiesto il 10/04 al teatro, da confermare; altro"}', '%| luci: chiesto il 09/04 al service, da confermare; chiavi: chiesto il 10/04 al teatro, da confermare; altro |');
  -- pasti
  perform pg_temp.prova('pasti', 'Cena: 19:00', '{"testo":"Cena: 19:30, chiesto il 09/04 al service, da confermare","chiesto_a":"teatro","chiesto_il":"10/04"}', 'Cena: 19:30; chiesto il 10/04 al teatro, da confermare');
  perform pg_temp.prova('pasti', 'Cena: chiesto il 10/04 al teatro, da confermare', '{"quale":"Cena","nota":"chiesto il 10/04 al teatro, da confermare"}', 'Cena: chiesto il 10/04 al teatro, da confermare');
  perform pg_temp.m(40, jsonb_build_array(jsonb_build_object('op', 'cambia', 'id', pg_temp.v(40, 'Cena') -> 'id', 'campi', '{"se_ne_occupa":"il teatro"}'::jsonb))); assert pg_temp.t(40, 'pasti') = 'Cena: se ne occupa il teatro', pg_temp.t(40, 'pasti');
  perform pg_temp.prova('pasti', 'Cena: 19:00 (chiesto il 10/04 al teatro, da confermare)', '{"chiesto_a":null}', 'Cena: 19:00');
  perform pg_temp.prova('pasti', 'Cena: 19:00, chiesto il 10/04 a Persona Uno, da confermare', '{"chiesto_a":"teatro","chiesto_il":"11/04"}', 'NO chiesto_a: in questa riga%');
  perform pg_temp.prova('pasti', 'Cena: 19:00; chiesto il 10/04 al teatro, da confermare', '{"ora":"19:30"}', 'Cena: 19:30; chiesto il 10/04 al teatro, da confermare');
  perform pg_temp.prova('pasti', 'Cena: 19:00; chiesto il 10/04 al teatro, da confermare', '{"chiesto_a":"teatro"}', 'Cena: 19:00; chiesto il 10/04 al teatro, da confermare');   -- la stessa domanda tiene la sua data
  perform pg_temp.prova('pasti', 'Cena: 19:00; chiesto il 10/04 al teatro, da confermare', '{"chiesto_il":null}', 'Cena: 19:00; chiesto il 10/04 al teatro, da confermare');   -- la data da sola non si toglie
  perform pg_temp.prova('pasti', 'Cena: 19:00', '{"chiesto_a":"teatro","stato":"confermato"}', 'NO chiesto_a: se è confermato%');
  -- in inglese
  perform pg_temp.scrivi(40, 'pasti', 'Dinner: asked the venue on 10/04, to be confirmed'); q := pg_temp.l(40) -> 'voci' -> -1; assert q ->> 'chiesto_a' = 'teatro' and q ->> 'chiesto_il' = '10/04', q::text;
  perform pg_temp.prova('pasti', 'Dinner: asked the venue on 10/04, to be confirmed', '{"chiesto_a":"produzione","chiesto_il":"12/04"}', 'Dinner: asked production on 12/04, to be confirmed');
  perform pg_temp.prova('pasti', 'Dinner: 19:00, asked the organiser on 10/04, to be confirmed', '{"chiesto_a":null}', 'Dinner: 19:00');
  -- una domanda nuova: non è più confermato, e «non serve» non vale più
  perform pg_temp.prova('convocazioni', '| 9:00 | Scarico | | | |', '{"stato":"confermato","detto_da":"Persona Uno"}', '%');
  perform pg_temp.m(40, jsonb_build_array(jsonb_build_object('op', 'cambia', 'id', pg_temp.v(40, 'Scarico') -> 'id', 'campi', '{"chiesto_a":"service"}'::jsonb))); q := pg_temp.v(40, 'Scarico'); assert not (q ? 'stato') and not (q ? 'detto_da') and q ->> 'chiesto_a' = 'service', q::text;
  perform pg_temp.prova('pasti', 'Cena:', '{"quale":"Cena","stato":"non_serve"}', 'Cena: non serve');
  perform pg_temp.m(40, jsonb_build_array(jsonb_build_object('op', 'cambia', 'id', pg_temp.v(40, 'Cena') -> 'id', 'campi', '{"chiesto_a":"teatro","chiesto_il":"10/04"}'::jsonb))); assert pg_temp.t(40, 'pasti') = 'Cena: chiesto il 10/04 al teatro, da confermare', pg_temp.t(40, 'pasti');
  perform pg_temp.prova('pasti', 'Cena:', '{"quale":"Cena","ora":"19:00","stato":"da_chiarire","chiesto_a":"teatro","chiesto_il":"10/04"}', 'Cena: 19:00; chiesto il 10/04 al teatro, da confermare');
  -- seconda rilettura: nota fatta solo della domanda, confermato insieme alla domanda, «da chiarire» che si toglie, la domanda in un'altra cella
  perform pg_temp.prova('pasti', 'Cena: chiesto il 10/04 al teatro, da confermare', '{"quale":"Cena","ora":"19:00","nota":"chiesto il 10/04 al teatro, da confermare","chiesto_a":"teatro","chiesto_il":"10/04"}', 'Cena: 19:00; chiesto il 10/04 al teatro, da confermare');
  perform pg_temp.m(40, jsonb_build_array(jsonb_build_object('op', 'cambia', 'id', pg_temp.v(40, 'Cena') -> 'id', 'campi', '{"chiesto_a":null}'::jsonb))); assert pg_temp.t(40, 'pasti') = 'Cena: 19:00', pg_temp.t(40, 'pasti');
  perform pg_temp.prova('pasti', 'Cena:', '{"quale":"Cena","stato":"confermato","nota":"chiesto il 10/04 al teatro, da confermare"}', 'NO %');
  perform pg_temp.prova('pasti', 'Cena:', '{"quale":"Cena","stato":"non_serve","nota":"chiesto il 10/04 al teatro, da confermare"}', 'NO %');
  perform pg_temp.prova('convocazioni', '| 9:00 | Scarico | | | |', '{"stato":"confermato","detto_da":"Persona Uno"}', '%');
  perform pg_temp.m(40, jsonb_build_array(jsonb_build_object('op', 'cambia', 'id', pg_temp.v(40, 'Scarico') -> 'id', 'campi', '{"nota":"chiesto il 10/04 al teatro, da confermare"}'::jsonb))); q := pg_temp.v(40, 'Scarico'); assert not (q ? 'stato') and not (q ? 'detto_da') and q ->> 'chiesto_a' = 'teatro', q::text;
  perform pg_temp.prova('convocazioni', '| 9:00 | Scarico | | | furgone; da chiarire; chiesto il 10/04 al teatro, da confermare |', '{"stato":null}', '%| furgone; %chiesto il 10/04 al teatro, da confermare |');
  perform pg_temp.prova('convocazioni', '| 9:00 | Scarico | | | furgone |', '{"stato":"da_chiarire"}', '%| furgone; da chiarire |');
  perform pg_temp.m(40, jsonb_build_array(jsonb_build_object('op', 'cambia', 'id', pg_temp.v(40, 'Scarico') -> 'id', 'campi', '{"chiesto_a":"teatro","chiesto_il":"10/04"}'::jsonb)));
  perform pg_temp.m(40, jsonb_build_array(jsonb_build_object('op', 'cambia', 'id', pg_temp.v(40, 'Scarico') -> 'id', 'campi', '{"stato":null}'::jsonb))); assert pg_temp.ultima(40, 'convocazioni') like '%| furgone; chiesto il 10/04 al teatro, da confermare |', pg_temp.ultima(40, 'convocazioni');
  perform pg_temp.prova('pasti', 'Cena alle 19:00 al bar', '{"stato":"da_chiarire"}', '%da chiarire');
  perform pg_temp.m(40, jsonb_build_array(jsonb_build_object('op', 'cambia', 'id', pg_temp.v(40, 'Cena') -> 'id', 'campi', '{"chiesto_a":"teatro","chiesto_il":"10/04"}'::jsonb)));
  perform pg_temp.m(40, jsonb_build_array(jsonb_build_object('op', 'cambia', 'id', pg_temp.v(40, 'Cena') -> 'id', 'campi', '{"stato":null}'::jsonb))); assert pg_temp.t(40, 'pasti') = 'Cena alle 19:00 al bar; chiesto il 10/04 al teatro, da confermare', pg_temp.t(40, 'pasti');
  perform pg_temp.prova('convocazioni', '| | x | | | |', '{"cosa":"Luci: chiesto il 10/04 al teatro, da confermare","chiesto_a":"teatro","chiesto_il":"10/04"}', '| | Luci: | | | chiesto il 10/04 al teatro, da confermare |');
  perform pg_temp.prova('convocazioni', k, '{"nota":"tre; chiesto il 10/04 al teatro, da confermare"}', '| | Camerini: | | | tre; chiesto il 10/04 al teatro, da confermare |');
  perform pg_temp.prova('convocazioni', '| | chiesto il 10/04 al teatro, da confermare | | | |', '{"chiesto_a":null}', 'NO chiesto_a: in «cosa»%');
  perform pg_temp.prova('pasti', 'Cena: 19:00; chiesto il 10/04 al teatro e al service, da confermare', '{"chiesto_il":"12/04"}', 'NO chiesto_a: in questa riga%');
  perform pg_temp.prova('convocazioni', '| | Varie | | | luci: chiesto il 09/04 al service, da confermare; altro |', '{"chiesto_a":null}', '%| luci:; altro |');
  perform pg_temp.prova('convocazioni', '| | Scarico | | | furgone; chiesto il 09/04 al teatro, da confermare |', '{"nota":"due furgoni","cosa":"Scarico: chiesto il 10/04 al service, da confermare"}', '| | Scarico: chiesto il 10/04 al service, da confermare | | | due furgoni; chiesto il 09/04 al teatro, da confermare |');
  perform pg_temp.prova('pasti', 'Cena:', '{"quale":"Cena","ora":"19:00","paga":"Persona Uno, Persona Due"}', 'NO paga: %');
  perform pg_temp.prova('pasti', 'Cena:', '{"quale":"Cena","ora":"19:00","paga":"Persona Uno e il teatro","nota":"menu fisso"}', 'Cena: 19:00, paga Persona Uno e il teatro; menu fisso');
  perform pg_temp.prova('pasti', 'Cena 19:00 - chiesto il 10/04 al teatro, da confermare', '{"chiesto_a":null}', 'Cena 19:00');
end $t$;

-- ═══ 0162 · valore 2: solo gli account in prova, solo dall'app
do $t$
declare r jsonb;
begin
  update public.mcp_impostazioni set valore = 2 where chiave = 'spazi_orari';
  perform pg_temp.come('00000000-0000-0000-0000-00000000000a');
  assert not (pg_temp.l(40) ->> 'ok')::boolean, 'nessuno in prova: spento';
  insert into public.sp_orari_prova values ('00000000-0000-0000-0000-00000000000a');
  assert (pg_temp.l(40) ->> 'ok')::boolean, 'in prova, dall''app: acceso';
  perform pg_temp.come('00000000-0000-0000-0000-00000000000b'); assert not (pg_temp.l(5) ->> 'ok')::boolean, 'un altro account: spento';
  perform pg_temp.come('00000000-0000-0000-0000-00000000000a', true); assert not public.sp_orari_attivo(), 'lo stesso account dal connettore: spento';
  r := public.mcp_utente_spazio_leggi('00000000-0000-0000-0000-000000000000', 'scaletta'); assert not (r ? 'orari'), 'la sonda del connettore non li annuncia: ' || r::text;
  r := public.mcp_utente_spazio_modifica(pg_temp.p(40), 'orari', jsonb_build_array(jsonb_build_object('op', 'aggiungi', 'voce', jsonb_build_object('tipo', 'orario', 'cosa', 'Dal connettore'))), 1);
  assert not (r ->> 'ok')::boolean and pg_temp.t(40, 'convocazioni') not like '%Dal connettore%', 'dal connettore non si scrive: ' || r::text;
  perform set_config('request.jwt.claims', '', true); perform set_config('request.jwt.claim.sub', '', true); assert not public.sp_orari_attivo(), 'con una chiave (nessun account): spento';
  assert not has_table_privilege('anon', 'public.sp_orari_prova', 'select') and not has_table_privilege('authenticated', 'public.sp_orari_prova', 'select') and not has_table_privilege('authenticated', 'public.sp_orari_prova', 'insert'), 'l''elenco non si legge e non si scrive da fuori';
  assert not has_function_privilege('authenticated', 'public.sp_orari_chiesto(text)', 'execute');
  update public.mcp_impostazioni set valore = 1 where chiave = 'spazi_orari'; perform pg_temp.come('00000000-0000-0000-0000-00000000000b'); assert public.sp_orari_attivo(), 'valore 1: per tutti';
end $t$;
