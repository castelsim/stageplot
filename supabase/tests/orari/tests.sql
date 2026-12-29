-- Prove dello spazio `orari` (0158). Dati INVENTATI: nessun nome, luogo o concerto vero.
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
  update public.mcp_impostazioni set valore = 1 where chiave = 'spazi_orari';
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
  r := pg_temp.c(1, 'Scarico', '{"stato":"da_chiarire","detto_da":"Persona Due","detto_il":"01/03"}'); assert pg_temp.t(1, 'convocazioni') like '%circa 40 min; detto da Persona Due il 01/03; da chiarire |%', pg_temp.t(1, 'convocazioni');
  r := pg_temp.c(1, 'Scarico', '{"stato":"confermato"}'); assert pg_temp.t(1, 'convocazioni') like '%circa 40 min; detto da Persona Due il 01/03 |%', pg_temp.t(1, 'convocazioni');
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
  r := pg_temp.c(1, 'Cena', '{"quale":"Cena","per_chi":"orchestra","quanti":"40","ora":"23:15","dove":"Trattoria Prova"}');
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
  r := pg_temp.m(3, '[{"op":"aggiungi","voce":{"tipo":"orario","cosa":"Nuova"}}]'); assert r -> 'voci' -> 0 ->> 'id' <> id, 'un codice non si riusa';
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

-- ═══ 10. limiti
do $t$
declare r jsonb;
begin
  perform pg_temp.come('00000000-0000-0000-0000-00000000000a'); perform public.scheda_leggi(pg_temp.p(8));
  r := pg_temp.m(8, (select jsonb_agg(jsonb_build_object('op', 'aggiungi', 'voce', jsonb_build_object('tipo', 'orario', 'cosa', 'Riga ' || n))) from generate_series(1, 50) n)); assert (r ->> 'ok')::boolean, r::text;
  r := pg_temp.m(8, (select jsonb_agg(jsonb_build_object('op', 'aggiungi', 'voce', jsonb_build_object('tipo', 'orario', 'cosa', 'Riga ' || n))) from generate_series(1, 20) n)); assert r ->> 'errore' = 'forma_non_valida', 'le stesse 60 righe della strada di sempre: ' || left(r::text, 300);
  r := pg_temp.m(8, '[{"op":"aggiungi","voce":{"tipo":"orario","cosa":"x","ora":"25:00"}}]'); assert r::text like '%ora: attesa%', r::text;
  r := pg_temp.m(8, '[{"op":"aggiungi","voce":{"tipo":"orario","cosa":"x","giorno":"40/13"}}]'); assert r::text like '%giorno:%', r::text;
  r := pg_temp.m(8, '[{"op":"aggiungi","voce":{"tipo":"orario","cosa":"x","colore":"y"}}]'); assert r::text like '%campo sconosciuto%', r::text;
  r := pg_temp.m(8, '[]'); assert r ->> 'errore' = 'forma_non_valida', 'nessuna operazione';
end $t$;
