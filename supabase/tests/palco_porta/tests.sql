-- Prove della 0149 (modifica del palco, lotto B «Porta»). Dati INVENTATI: nessun nome, telefono o evento vero.
-- A = account in prova (in `mcp_abilitati`), B = altro account in prova, C = account normale.
insert into auth.users (id) values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b'), ('00000000-0000-0000-0000-00000000000c');
insert into public.mcp_abilitati (user_id) values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');
insert into public.mcp_chiavi (user_id, impronta, prefisso, nome, palco) values
  ('00000000-0000-0000-0000-00000000000a', encode(sha256(convert_to('spk_' || repeat('aaaa', 10), 'utf8')), 'hex'), 'spk_aaaa', 'A con palco', true),
  ('00000000-0000-0000-0000-00000000000a', encode(sha256(convert_to('spk_' || repeat('bbbb', 10), 'utf8')), 'hex'), 'spk_bbbb', 'A senza palco', false),
  ('00000000-0000-0000-0000-00000000000b', encode(sha256(convert_to('spk_' || repeat('cccc', 10), 'utf8')), 'hex'), 'spk_cccc', 'B con palco', true);
grant usage on schema auth to authenticated;
-- come in produzione: l'elenco delle app collegate (serve solo il nome)
create table auth.oauth_clients (id uuid primary key, client_name text);
insert into auth.oauth_clients values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'App Maiuscole'), ('11111111-1111-1111-1111-111111111111', E'App\u0001 Finta'), ('22222222-2222-2222-2222-222222222222', repeat('n', 200));
create table public.stageplot_spazio (user_id uuid primary key, bytes bigint not null default 0);
create function public.stageplot_spazio_tetto() returns bigint language sql as $$ select 1000000000::bigint $$;

create or replace function pg_temp.come(u text, oauth boolean default false, sess text default null) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', u, false);
  perform set_config('request.jwt.claims', case when oauth then json_build_object('sub', u, 'client_id', '11111111-1111-1111-1111-111111111111', 'session_id', sess)::text else json_build_object('sub', u)::text end, false);
end $$;
-- un progetto nuovo di A: V1 bozza (attiva), V2 chiusa
create or replace function pg_temp.nuovo(n integer, attiva boolean default true) returns uuid language plpgsql as $$
declare v uuid := ('40000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid; d jsonb;
begin
  d := '{"_doc":1,"active":"V1","variants":[
     {"id":"V1","name":"Scena 1","state":{"titolo":"Prova","luogo":"Sala Finta","scaletta":[{"t":"uno"}],"stage":{"w":800,"d":600},"items":[{"id":"i1","type":"chair","x":100,"y":100},{"id":"i2","type":"chair","x":200,"y":100}]}},
     {"id":"V2","name":"Scena 2","state":{"titolo":"Prova","luogo":"Sala Finta","scaletta":[{"t":"uno"}],"status":"approvato","versione":1,"items":[{"id":"i1","type":"chair","x":1,"y":1}]}}]}';
  if not attiva then d := d - 'active'; end if;
  insert into public.stageplot_projects (id, user_id, title, data) values (v, '00000000-0000-0000-0000-00000000000a', 'Prova ' || n, d);
  return v;
end $$;
create or replace function pg_temp.data(p uuid) returns jsonb language sql as $$ select data from public.stageplot_projects where id = p $$;
create or replace function pg_temp.scena(p uuid, sid text) returns jsonb language sql as $$ select z from jsonb_array_elements(pg_temp.data(p) -> 'variants') z where z ->> 'id' = sid $$;
create or replace function pg_temp.leggi(p uuid, sid text default null) returns jsonb language sql as
$$ select public.mcp_palco_leggi_per('00000000-0000-0000-0000-00000000000a', p, sid, true) $$;
-- scrive spostando il primo elemento di `sid` a x; con `idn` crea una versione (o l'alternativa `alt`)
create or replace function pg_temp.scrivi(p uuid, sid text, x integer, idn text default null, alt text default null) returns jsonb language plpgsql as $$
declare l jsonb := pg_temp.leggi(p, sid); n jsonb;
begin
  if idn is not null then
    n := jsonb_build_object('tipo', case when alt is null then 'versione' else 'alternativa' end, 'id_nuovo', idn);
    if alt is not null then n := n || jsonb_build_object('variante', alt); end if;
  end if;
  return public.mcp_palco_scrivi_per('00000000-0000-0000-0000-00000000000a', p, sid, l #>> '{scena,versione_scena}', jsonb_set(l #> '{scena,stato}', '{items,0,x}', to_jsonb(x)), n, null, 'chiave', null, true);
end $$;
create or replace function pg_temp.annulla(p uuid, punto bigint) returns jsonb language sql as
$$ select public.mcp_palco_annulla_per('00000000-0000-0000-0000-00000000000a', p, punto, 'chiave', null, true) $$;
-- come fa l'editor: cambia un pezzo del documento (senza fonte dell'agente)
create or replace function pg_temp.editor(p uuid, sid text, campo text, valore jsonb) returns void language sql as $$
  update public.stageplot_projects set data = jsonb_set(data, '{variants}', (select jsonb_agg(case when z ->> 'id' = sid then jsonb_set(z, string_to_array(campo, ','), valore, true) else z end order by o)
    from jsonb_array_elements(data -> 'variants') with ordinality q(z, o))) where id = p
$$;

-- 0. DI SERIE: tutto spento
do $t$
declare A uuid := '00000000-0000-0000-0000-00000000000a'; p uuid := pg_temp.nuovo(0);
begin
  assert (select valore from public.mcp_impostazioni where chiave = 'palco_scrittura') = 0, 'la 0149 non accende niente';
  assert not public.palco_scrittura_attiva_per(A), 'con 0 nemmeno l''account in prova';
  assert pg_temp.annulla(p, 1) ->> 'errore' = 'scrittura_palco_spenta', 'annulla spento';
  assert pg_temp.leggi(p) ->> 'errore' = 'scrittura_palco_spenta', 'lettura cruda spenta';
  perform pg_temp.come(A::text);
  assert public.palco_scrittura_disponibile() ->> 'disponibile' = 'false', 'l''app non mostra l''interruttore';
  assert (select count(*) from public.mcp_palco_scritture) = 0 and (select count(*) from public.mcp_palco_esportazioni) = 0, 'tabelle vuote';
end $t$;

-- 1. INTERRUTTORE 0 / 1 / 2
do $t$
declare A uuid := '00000000-0000-0000-0000-00000000000a'; C uuid := '00000000-0000-0000-0000-00000000000c'; p uuid := pg_temp.nuovo(1); sess uuid := gen_random_uuid(); v integer;
begin
  update public.mcp_impostazioni set valore = 1 where chiave = 'palco_storico';
  update public.mcp_impostazioni set valore = 2 where chiave = 'palco_scrittura';
  assert public.palco_scrittura_attiva_per(A) and not public.palco_scrittura_attiva_per(C), '2 = solo gli account in prova';
  assert pg_temp.leggi(p) ->> 'ok' = 'true' and pg_temp.leggi(p) ->> 'scrittura_attiva' = 'true', 'A legge: ' || pg_temp.leggi(p)::text;
  -- la lettura cerca prima il progetto (su quello di A, C avrebbe `non_trovato`): a C serve un progetto suo
  insert into public.stageplot_projects (id, user_id, title, data) values ('40000000-0000-0000-0000-0000000000c1', C, 'Di C', '{"_doc":1,"variants":[{"id":"V1","state":{"items":[{"id":"i1"}]}}]}');
  assert public.mcp_palco_leggi_per(C, '40000000-0000-0000-0000-0000000000c1', null, true) ->> 'errore' = 'scrittura_palco_spenta', 'C no (lettura)';
  assert public.mcp_palco_scrivi_per(C, p, null, 'aaaaaaaaaaaa', '{"items":[]}', null, null, 'mcp', 'x', true) ->> 'errore' = 'scrittura_palco_spenta', 'C no (scrittura)';
  assert public.mcp_palco_ripristina_per(C, p, 1, null, false, 'x', 'mcp', 'x', true) ->> 'errore' = 'scrittura_palco_spenta', 'C no (ripristino)';
  insert into auth.sessions (id, user_id) values (sess, C);
  perform pg_temp.come(C::text, true, sess::text);
  assert public.mcp_utente_palco_annulla(p, 1) ->> 'errore' = 'scrittura_palco_spenta', 'C no (annulla con token)';
  perform pg_temp.come(C::text);
  assert public.palco_scrittura_disponibile() ->> 'disponibile' = 'false', 'app di C';
  perform pg_temp.come(A::text);
  assert public.palco_scrittura_disponibile() ->> 'disponibile' = 'true', 'app di A';
  update public.mcp_impostazioni set valore = 0 where chiave = 'palco_storico';
  assert public.palco_scrittura_disponibile() ->> 'disponibile' = 'false', 'senza cronologia non si offre';
  update public.mcp_impostazioni set valore = 1 where chiave = 'palco_storico';
  update public.mcp_impostazioni set valore = 1 where chiave = 'palco_scrittura';
  assert public.palco_scrittura_attiva_per(A) and public.palco_scrittura_attiva_per(C), '1 = tutti';
  update public.mcp_impostazioni set valore = 3 where chiave = 'palco_scrittura';
  assert not public.palco_scrittura_attiva_per(A), 'un valore sconosciuto = chiuso';
  -- da qui: acceso per tutti, tetti larghi
  update public.mcp_impostazioni set valore = 1 where chiave = 'palco_scrittura';
  update public.mcp_impostazioni set valore = 1000 where chiave = 'palco_scritture_minuto';
  update public.mcp_impostazioni set valore = 100000 where chiave = 'palco_scritture_giorno';
end $t$;

-- 2. LA VERSIONE NUOVA NATA DALL'ATTIVA DIVENTA L'ATTIVA
do $t$
declare p uuid; r jsonb;
begin
  p := pg_temp.nuovo(2);
  r := pg_temp.scrivi(p, 'V1', 111, 'Vn1');
  assert r ->> 'ok' = 'true' and r ->> 'attivata' = 'true' and r ->> 'attiva_prima' = 'V1' and pg_temp.data(p) ->> 'active' = 'Vn1', 'versione dall''attiva: ' || r::text;
  r := pg_temp.scrivi(p, 'V2', 5, 'Vn2');
  assert r ->> 'ok' = 'true' and r ->> 'attivata' = 'false' and pg_temp.data(p) ->> 'active' = 'Vn1', 'da una scena non attiva l''attiva resta: ' || r::text;
  r := pg_temp.scrivi(p, 'Vn1', 112, 'Va1', 'Senza pedane');
  assert r ->> 'ok' = 'true' and r ->> 'attivata' = 'true' and pg_temp.data(p) ->> 'active' = 'Va1', 'anche l''alternativa: ' || r::text;
  r := pg_temp.scrivi(p, 'Va1', 113);
  assert r ->> 'ok' = 'true' and r ->> 'attivata' = 'false' and pg_temp.data(p) ->> 'active' = 'Va1', 'in sede non cambia l''attiva';
  p := pg_temp.nuovo(21, false);
  r := pg_temp.scrivi(p, 'V1', 9, 'Vn3');
  assert r ->> 'ok' = 'true' and r ->> 'attivata' = 'true' and pg_temp.data(p) ->> 'active' = 'Vn3', 'senza `active` la prima scena è quella aperta: ' || r::text;
end $t$;

-- 3. ANNULLA una versione appena nata
do $t$
declare p uuid; r jsonb; a jsonb; pre jsonb; punto bigint;
begin
  p := pg_temp.nuovo(3); pre := pg_temp.data(p);
  r := pg_temp.scrivi(p, 'V1', 111, 'Vn1'); punto := (r ->> 'punto')::bigint;
  a := pg_temp.annulla(p, punto);
  assert a ->> 'ok' = 'true' and a ->> 'versione_tolta' = 'Vn1' and a ->> 'scena' = 'V1' and a ->> 'attiva' = 'V1', 'annulla: ' || a::text;
  assert pg_temp.data(p) = pre, 'il documento è come prima: ' || pg_temp.data(p)::text;
  assert (select tipo from public.stageplot_palco_storico where project_id = p order by id desc limit 1) = 'ripristino' and (a ->> 'punto')::bigint > punto, 'prima nasce un punto: si può tornare indietro';
  assert pg_temp.annulla(p, punto) ->> 'errore' = 'gia_annullata', 'due volte no';

  -- toccata dall'editor: resta tutto
  p := pg_temp.nuovo(31); r := pg_temp.scrivi(p, 'V1', 111, 'Vn1'); punto := (r ->> 'punto')::bigint;
  perform pg_temp.editor(p, 'Vn1', 'state,items,0,x', '999'); pre := pg_temp.data(p);
  a := pg_temp.annulla(p, punto);
  assert a ->> 'errore' = 'versione_toccata' and length(a ->> 'messaggio') > 20 and pg_temp.data(p) = pre, 'modificata: ' || a::text;
  -- solo rinominata: è toccata
  p := pg_temp.nuovo(32); r := pg_temp.scrivi(p, 'V1', 111, 'Vn1'); punto := (r ->> 'punto')::bigint;
  perform pg_temp.editor(p, 'Vn1', 'name', '"La mia"'); pre := pg_temp.data(p);
  assert pg_temp.annulla(p, punto) ->> 'errore' = 'versione_toccata' and pg_temp.data(p) = pre, 'rinominata';
  -- chiusa
  p := pg_temp.nuovo(33); r := pg_temp.scrivi(p, 'V1', 111, 'Vn1'); punto := (r ->> 'punto')::bigint;
  perform pg_temp.editor(p, 'Vn1', 'state,status', '"approvato"'); pre := pg_temp.data(p);
  assert pg_temp.annulla(p, punto) ->> 'errore' = 'versione_chiusa' and pg_temp.data(p) = pre, 'chiusa';
  -- esportata dall'app
  p := pg_temp.nuovo(34); r := pg_temp.scrivi(p, 'V1', 111, 'Vn1'); punto := (r ->> 'punto')::bigint;
  perform pg_temp.editor(p, 'Vn1', 'state,pdfEsportato', '{"at":"2026-12-27","firma":"x"}'); pre := pg_temp.data(p);
  assert pg_temp.annulla(p, punto) ->> 'errore' = 'versione_esportata' and pg_temp.data(p) = pre, 'PDF dall''app';
  -- esportata dal connettore
  p := pg_temp.nuovo(35); r := pg_temp.scrivi(p, 'V1', 111, 'Vn1'); punto := (r ->> 'punto')::bigint;
  assert public.mcp_palco_esportata_per('00000000-0000-0000-0000-00000000000a', p, null, 'mcp') ->> 'scena' = 'Vn1', 'il PDF disegna l''attiva';
  pre := pg_temp.data(p);
  assert pg_temp.annulla(p, punto) ->> 'errore' = 'versione_esportata' and pg_temp.data(p) = pre, 'PDF dal connettore';
  -- ne è nata un'altra: prima quella
  p := pg_temp.nuovo(36); r := pg_temp.scrivi(p, 'V1', 111, 'Vn1'); punto := (r ->> 'punto')::bigint;
  r := pg_temp.scrivi(p, 'Vn1', 112, 'Vn2'); pre := pg_temp.data(p);
  assert pg_temp.annulla(p, punto) ->> 'errore' = 'versione_superata' and pg_temp.data(p) = pre, 'superata';
  assert pg_temp.annulla(p, (r ->> 'punto')::bigint) ->> 'ok' = 'true' and pg_temp.data(p) ->> 'active' = 'Vn1', 'si annulla la più recente';
  assert pg_temp.annulla(p, punto) ->> 'ok' = 'true' and pg_temp.data(p) ->> 'active' = 'V1' and jsonb_array_length(pg_temp.data(p) -> 'variants') = 2, 'poi quella di prima';
  -- l'utente è passato a un'altra scena: resta dov'è
  p := pg_temp.nuovo(37); r := pg_temp.scrivi(p, 'V1', 111, 'Vn1'); punto := (r ->> 'punto')::bigint;
  update public.stageplot_projects set data = jsonb_set(data, '{active}', '"V2"') where id = p;
  a := pg_temp.annulla(p, punto);
  assert a ->> 'ok' = 'true' and pg_temp.data(p) ->> 'active' = 'V2' and pg_temp.scena(p, 'Vn1') is null, 'resta su V2: ' || a::text;
  -- campi del documento cambiati sulla versione attiva (scaletta scritta dopo): non si perdono
  p := pg_temp.nuovo(38); r := pg_temp.scrivi(p, 'V1', 111, 'Vn1'); punto := (r ->> 'punto')::bigint;
  perform pg_temp.editor(p, 'Vn1', 'state,scaletta', '[{"t":"due"}]');
  a := pg_temp.annulla(p, punto);
  assert a ->> 'ok' = 'true' and pg_temp.scena(p, 'V1') #>> '{state,scaletta,0,t}' = 'due' and pg_temp.scena(p, 'V1') #>> '{state,items,0,x}' = '100', 'scaletta di adesso, disegno di prima: ' || a::text;
end $t$;

-- 4. ANNULLA una modifica nella scena: riporta com'era, mai sopra il lavoro altrui
do $t$
declare p uuid; r jsonb; r2 jsonb; a jsonb; pre jsonb; punto bigint;
begin
  p := pg_temp.nuovo(4); pre := pg_temp.data(p);
  r := pg_temp.scrivi(p, 'V1', 111); punto := (r ->> 'punto')::bigint;
  a := pg_temp.annulla(p, punto);
  assert a ->> 'ok' = 'true' and a ->> 'versione_tolta' is null and a ->> 'scena' = 'V1' and pg_temp.data(p) = pre, 'in sede: ' || a::text;
  -- due modifiche: si annullano a ritroso
  p := pg_temp.nuovo(41); pre := pg_temp.data(p);
  r := pg_temp.scrivi(p, 'V1', 111); r2 := pg_temp.scrivi(p, 'V1', 222);
  assert pg_temp.annulla(p, (r ->> 'punto')::bigint) ->> 'errore' = 'scena_toccata', 'la prima non si annulla sopra la seconda';
  assert pg_temp.annulla(p, (r2 ->> 'punto')::bigint) ->> 'ok' = 'true' and pg_temp.scena(p, 'V1') #>> '{state,items,0,x}' = '111', 'la seconda';
  assert pg_temp.annulla(p, (r ->> 'punto')::bigint) ->> 'ok' = 'true' and pg_temp.data(p) = pre, 'poi la prima';
  -- RIPRISTINO A METÀ DEL LAVORO ALTRUI: la persona ha lavorato sulla stessa scena
  p := pg_temp.nuovo(42); r := pg_temp.scrivi(p, 'V1', 111); punto := (r ->> 'punto')::bigint;
  perform pg_temp.editor(p, 'V1', 'state,items,1,y', '555'); pre := pg_temp.data(p);
  a := pg_temp.annulla(p, punto);
  assert a ->> 'errore' = 'scena_toccata' and pg_temp.data(p) = pre, 'il lavoro altrui resta: ' || a::text;
  -- lavoro su un'ALTRA scena: si annulla, e quell'altro resta
  p := pg_temp.nuovo(43); r := pg_temp.scrivi(p, 'V1', 111); punto := (r ->> 'punto')::bigint;
  perform pg_temp.editor(p, 'V2', 'state,items,0,x', '77');
  assert pg_temp.annulla(p, punto) ->> 'ok' = 'true' and pg_temp.scena(p, 'V1') #>> '{state,items,0,x}' = '100' and pg_temp.scena(p, 'V2') #>> '{state,items,0,x}' = '77', 'l''altra scena resta';
  -- chiusa o esportata dopo
  p := pg_temp.nuovo(44); r := pg_temp.scrivi(p, 'V1', 111); perform pg_temp.editor(p, 'V1', 'state,status', '"approvato"');
  assert pg_temp.annulla(p, (r ->> 'punto')::bigint) ->> 'errore' = 'versione_chiusa', 'chiusa dopo';
  p := pg_temp.nuovo(45); r := pg_temp.scrivi(p, 'V1', 111);
  perform public.mcp_palco_esportata_per('00000000-0000-0000-0000-00000000000a', p, 'V1', 'chiave');
  assert pg_temp.annulla(p, (r ->> 'punto')::bigint) ->> 'errore' = 'versione_esportata', 'esportata dopo';
  -- progetto bloccato
  p := pg_temp.nuovo(46); r := pg_temp.scrivi(p, 'V1', 111);
  update public.stageplot_projects set is_locked = true where id = p;
  assert pg_temp.annulla(p, (r ->> 'punto')::bigint) ->> 'errore' = 'bloccato_progetto', 'bloccato';
  assert pg_temp.scena(p, 'V1') #>> '{state,items,0,x}' = '111', 'niente scritto';
end $t$;

-- 5. ANNULLA: permessi e account
do $t$
declare A uuid := '00000000-0000-0000-0000-00000000000a'; B uuid := '00000000-0000-0000-0000-00000000000b'; p uuid; q uuid; r jsonb; pre jsonb; punto bigint; app bigint; sess uuid := gen_random_uuid();
begin
  p := pg_temp.nuovo(5); r := pg_temp.scrivi(p, 'V1', 111, 'Vn1'); punto := (r ->> 'punto')::bigint; pre := pg_temp.data(p);
  q := pg_temp.nuovo(51);
  assert public.mcp_palco_annulla_per(A, p, punto, 'chiave', null, false) ->> 'errore' = 'scrittura_palco_non_permessa', 'permesso spento';
  assert public.mcp_palco_annulla('spk_' || repeat('bbbb', 10), p, punto) ->> 'errore' = 'scrittura_palco_non_permessa', 'chiave senza `palco`';
  assert public.mcp_palco_annulla('spk_' || repeat('zzzz', 10), p, punto) ->> 'errore' = 'chiave_non_valida', 'chiave sconosciuta';
  assert public.mcp_palco_annulla('spk_' || repeat('cccc', 10), p, punto) ->> 'errore' = 'non_trovato', 'B non annulla su A';
  assert public.mcp_palco_annulla_per(B, p, punto, 'chiave', null, true) ->> 'errore' = 'non_trovato', 'B per uid';
  assert pg_temp.annulla(q, punto) ->> 'errore' = 'non_annullabile', 'il punto di un altro progetto';
  perform pg_temp.editor(q, 'V1', 'state,items,0,x', '5');
  select max(id) into app from public.stageplot_palco_storico where project_id = q;
  assert app is null or pg_temp.annulla(q, app) ->> 'errore' = 'non_annullabile', 'un salvataggio della persona non si «annulla»';
  update public.mcp_impostazioni set valore = 0 where chiave = 'palco_storico';
  assert pg_temp.annulla(p, punto) ->> 'errore' = 'cronologia_spenta', 'cronologia spenta';
  update public.mcp_impostazioni set valore = 1 where chiave = 'palco_storico';
  assert pg_temp.data(p) = pre, 'nessun rifiuto scrive';
  -- via OAuth: con il permesso della sua app
  insert into auth.sessions (id, user_id) values (sess, A);
  perform pg_temp.come(A::text, true, sess::text);
  assert public.mcp_utente_palco_annulla(p, punto) ->> 'errore' = 'scrittura_palco_non_permessa', 'app senza `palco`';
  insert into public.mcp_permessi (user_id, client_id, scrittura, aggiunte, palco) values (A, '11111111-1111-1111-1111-111111111111', false, true, true);
  r := public.mcp_utente_palco_annulla(p, punto);
  assert r ->> 'ok' = 'true', 'app con `palco`: ' || r::text;
  assert (select fonte || '/' || tipo || '/' || client from public.stageplot_palco_storico where project_id = p order by id desc limit 1) = 'mcp/ripristino/11111111-1111-1111-1111-111111111111', 'il punto porta l''app';
  perform pg_temp.come(A::text);
  assert public.mcp_utente_palco_annulla(p, punto) ->> 'errore' = 'solo_oauth', 'la sessione normale non passa';
end $t$;

-- 6. ESPORTAZIONI DEL CONNETTORE
do $t$
declare A uuid := '00000000-0000-0000-0000-00000000000a'; C uuid := '00000000-0000-0000-0000-00000000000c'; p uuid := pg_temp.nuovo(6); r jsonb; pre jsonb; upd timestamptz; punto bigint; l jsonb;
begin
  pre := pg_temp.data(p); upd := (select updated_at from public.stageplot_projects where id = p);
  r := public.mcp_palco_esportata('spk_' || repeat('bbbb', 10), p);   -- non serve il permesso `palco`: fare un PDF è lettura
  assert r ->> 'ok' = 'true' and r ->> 'registrata' = 'true' and r ->> 'nuova' = 'true' and r ->> 'scena' = 'V1' and r ->> 'versione' = '0', 'registrata: ' || r::text;
  assert public.mcp_palco_esportata('spk_' || repeat('aaaa', 10), p, 'V1') ->> 'nuova' = 'false', 'due volte = una riga';
  assert pg_temp.data(p) = pre and (select updated_at from public.stageplot_projects where id = p) = upd, 'il documento non si tocca';
  l := pg_temp.leggi(p);
  assert l #>> '{scene,0,esportata}' = 'true', 'la lettura lo dice';
  r := pg_temp.scrivi(p, 'V1', 7);
  assert r ->> 'errore' = 'versione_esportata', 'in sede no: ' || r::text;
  r := pg_temp.scrivi(p, 'V1', 7, 'Vn1');
  assert r ->> 'ok' = 'true' and pg_temp.leggi(p, 'Vn1') #>> '{scena,indice}' = '3', 'versione nuova sì: ' || r::text;
  punto := (r ->> 'punto')::bigint;
  assert public.mcp_palco_ripristina_per(A, p, punto, 'V1', false, pg_temp.leggi(p, 'V1') #>> '{scena,versione_scena}', 'chiave', null, true) ->> 'errore' = 'versione_esportata', 'nemmeno il ripristino la riscrive';
  -- cambiato il numero SCRITTO nell'editor = versione non ancora consegnata (V2 ha il numero 1)
  assert public.mcp_palco_esportata_per(A, p, 'V2', 'mcp') ->> 'versione' = '1', 'col numero scritto si registra quello';
  assert pg_temp.leggi(p, 'V1') #>> '{scene,1,esportata}' = 'true', 'consegnata';
  perform pg_temp.editor(p, 'V2', 'state,versione', '4');
  assert pg_temp.leggi(p, 'V1') #>> '{scene,1,esportata}' = 'false', 'vale per la versione consegnata';
  -- la scena: per indice, vuota = attiva; sconosciuta = errore
  assert public.mcp_palco_esportata_per(A, p, '1', 'mcp') ->> 'scena' = 'V2' and public.mcp_palco_esportata_per(A, p, '', 'mcp') ->> 'scena' = 'Vn1', 'indice e attiva';
  assert public.mcp_palco_esportata_per(A, p, 'V9', 'mcp') ->> 'errore' = 'scena_non_trovata' and public.mcp_palco_esportata_per(A, p, '19', 'mcp') ->> 'errore' = 'scena_non_trovata', 'sconosciuta';
  assert public.mcp_palco_esportata_per(C, p, null, 'mcp') ->> 'errore' = 'non_trovato', 'altro account';
  assert public.mcp_palco_esportata('spk_' || repeat('cccc', 10), p) ->> 'errore' = 'non_trovato', 'B con la sua chiave';
  assert public.mcp_palco_esportata('spk_' || repeat('zzzz', 10), p) ->> 'errore' = 'chiave_non_valida', 'chiave sconosciuta';
  -- con l'interruttore a 0 si registra lo stesso (quando si accenderà, il PDF già fatto conta)
  update public.mcp_impostazioni set valore = 0 where chiave = 'palco_scrittura';
  assert public.mcp_palco_esportata_per(A, pg_temp.nuovo(61), null, 'mcp') ->> 'registrata' = 'true', 'registra anche a porta chiusa';
  update public.mcp_impostazioni set valore = 1 where chiave = 'palco_scrittura';
  delete from public.stageplot_projects where id = p;
  assert (select count(*) from public.mcp_palco_esportazioni where project_id = p) = 0, 'via col progetto';
end $t$;

-- 7. CRONOLOGIA: si vede l'applicazione
do $t$
declare A uuid := '00000000-0000-0000-0000-00000000000a'; p uuid := pg_temp.nuovo(7); c jsonb; l jsonb;
begin
  l := pg_temp.leggi(p);
  perform public.mcp_palco_scrivi_per(A, p, null, l #>> '{scena,versione_scena}', jsonb_set(l #> '{scena,stato}', '{items,0,x}', '1'), null, null, 'mcp', '11111111-1111-1111-1111-111111111111', true);
  l := pg_temp.leggi(p);
  perform public.mcp_palco_scrivi_per(A, p, null, l #>> '{scena,versione_scena}', jsonb_set(l #> '{scena,stato}', '{items,0,x}', '2'), null, null, 'mcp', 'client-ignoto', true);
  c := public.palco_cronologia_per(A, p, 10);
  assert c #>> '{punti,0,client}' = 'client-ignoto' and c #>> '{punti,0,applicazione}' is null, 'app sconosciuta: ' || c::text;
  assert c #>> '{punti,1,applicazione}' = 'App Finta', 'nome dell''app, senza caratteri di controllo: ' || c::text;
  assert length(public.palco_nome_app('22222222-2222-2222-2222-222222222222')) = 80, 'al massimo 80';
  assert public.palco_nome_app('AAAAAAAA-AAAA-AAAA-AAAA-AAAAAAAAAAAA') = 'App Maiuscole', 'confronto fra uuid (usa la chiave primaria)';
  alter table auth.oauth_clients rename to oauth_clients_via;
  assert public.palco_nome_app('11111111-1111-1111-1111-111111111111') is null, 'senza la tabella la cronologia non si rompe';
  alter table auth.oauth_clients_via rename to oauth_clients;
end $t$;

-- 8. PERMESSI e CANCELLO
do $t$
declare v text[]; f text; t text;
begin
  foreach f in array array['public.mcp_palco_annulla_per(uuid, uuid, bigint, text, text, boolean)', 'public.mcp_palco_esportata_per(uuid, uuid, text, text)', 'public.palco_scrittura_attiva_per(uuid)',
                           'public.palco_esportata_scena(uuid, text, jsonb)', 'public.palco_nome_app(text)', 'public.mcp_palco_scrivi_per(uuid, uuid, text, text, jsonb, jsonb, jsonb, text, text, boolean)',
                           'public.mcp_palco_leggi_per(uuid, uuid, text, boolean)', 'public.mcp_palco_ripristina_per(uuid, uuid, bigint, text, boolean, text, text, text, boolean)', 'public.palco_cronologia_per(uuid, uuid, integer)'] loop
    assert not has_function_privilege('anon', f, 'execute') and not has_function_privilege('authenticated', f, 'execute'), 'interna chiusa: ' || f;
  end loop;
  foreach f in array array['public.mcp_palco_annulla(text, uuid, bigint)', 'public.mcp_palco_esportata(text, uuid, text)'] loop
    assert has_function_privilege('anon', f, 'execute'), 'con la chiave: ' || f;
  end loop;
  foreach f in array array['public.mcp_utente_palco_annulla(uuid, bigint)', 'public.mcp_utente_palco_esportata(uuid, text)', 'public.palco_scrittura_disponibile()'] loop
    assert has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute'), 'solo con accesso: ' || f;
  end loop;
  assert not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosecdef and p.proname like '%palco%' and coalesce(p.proconfig::text, '') not like '%search_path%'), 'search_path fissato';
  foreach t in array array['mcp_palco_scritture', 'mcp_palco_esportazioni'] loop
    assert not has_table_privilege('authenticated', 'public.' || t, 'select') and not has_table_privilege('anon', 'public.' || t, 'select'), 'tabella chiusa: ' || t;
    assert (select relrowsecurity from pg_class where oid = ('public.' || t)::regclass), 'RLS: ' || t;
    assert exists (select 1 from pg_policies where tablename = t and policyname = 'o3_oauth_nega' and permissive = 'RESTRICTIVE'), 'o3_oauth_nega: ' || t;
  end loop;
  v := sicurezza.oauth_ammessi();
  assert v @> array['POST /rpc/mcp_utente_palco_annulla', 'POST /rpc/mcp_utente_palco_esportata']::text[], 'cancello: ' || v::text;
  assert (select count(*) from unnest(v) x where x ~ '(annulla|esportata)') = 2 and cardinality(v) = (select count(distinct x) from unnest(v) x), 'senza doppioni anche dopo due applicazioni';
  begin
    perform pg_temp.come('00000000-0000-0000-0000-00000000000a', true, gen_random_uuid()::text);
    perform public.palco_scrittura_disponibile(); assert false, 'un token OAuth non chiede per l''app';
  exception when sqlstate 'PT403' then null; end;
end $t$;

-- ───────────────────────────────────────────── le correzioni della rilettura della PR
-- un progetto di A con le scene date
create or replace function pg_temp.con(n integer, scene jsonb, extra jsonb default '{}') returns uuid language plpgsql as $$
declare v uuid := ('40000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid;
begin
  insert into public.stageplot_projects (id, user_id, title, data) values (v, '00000000-0000-0000-0000-00000000000a', 'Prova ' || n, jsonb_build_object('_doc', 1, 'active', scene -> 0 ->> 'id', 'variants', scene) || extra);
  return v;
end $$;
create or replace function pg_temp.sc(sid text, extra jsonb default '{}') returns jsonb language sql as
$$ select jsonb_build_object('id', sid, 'name', sid, 'state', '{"stage":{"w":800,"d":600},"items":[{"id":"i1","type":"chair","x":100,"y":100}]}'::jsonb || extra) $$;
create or replace function pg_temp.venue(p uuid) returns jsonb language sql as $$ select venue_image::jsonb from public.stageplot_projects where id = p $$;

-- R1. NUMERO della versione nuova: come lo conta l'app
do $t$
declare p uuid; r jsonb;
begin
  p := pg_temp.con(801, jsonb_build_array(pg_temp.sc('V1')));
  r := pg_temp.scrivi(p, 'V1', 1, 'Vn1');
  assert r #>> '{scena,versione}' = '2' and r #>> '{scena,nome}' = 'Versione 2', 'scena sola senza numero: l''app la mostra come 1: ' || r::text;
  p := pg_temp.con(802, jsonb_build_array(pg_temp.sc('V1'), pg_temp.sc('V2'), pg_temp.sc('V3')));
  assert pg_temp.scrivi(p, 'V1', 1, 'Vn1') #>> '{scena,versione}' = '4', 'conta la posizione';
  p := pg_temp.con(803, jsonb_build_array(pg_temp.sc('V1', '{"titolo":"Concerto v7 - 27/12/2026"}')));
  assert pg_temp.scrivi(p, 'V1', 1, 'Vn1') #>> '{scena,versione}' = '8', 'il «vN» in fondo al titolo';
  p := pg_temp.con(804, jsonb_build_array(pg_temp.sc('V1', '{"titolo":"Concerto v7 di prova","versione":3}')));
  assert pg_temp.scrivi(p, 'V1', 1, 'Vn1') #>> '{scena,versione}' = '4', 'il numero scritto vince; un «v7» a metà titolo non conta';
end $t$;

-- R2. PLANIMETRIA sulla versione nuova
do $t$
declare A uuid := '00000000-0000-0000-0000-00000000000a'; p uuid; r jsonb; v text; punto bigint;
begin
  p := pg_temp.con(811, jsonb_build_array(pg_temp.sc('V1'), pg_temp.sc('V2')));
  v := '{"_venueDoc":2,"active":"V1","assets":{"a1":{"_dataUrl":"data:image/png;base64,AAAA","_imgW":1,"_imgH":1}},"images":{"V1":{"name":"pianta","asset":"a1"}}}';
  update public.stageplot_projects set venue_image = v where id = p;
  r := pg_temp.scrivi(p, 'V1', 1, 'Vn1');
  assert r ->> 'planimetria' = 'copiata' and pg_temp.venue(p) #>> '{images,Vn1,asset}' = 'a1' and pg_temp.venue(p) #>> '{images,V1,asset}' = 'a1', 'copiata: ' || r::text;
  assert pg_temp.annulla(p, (r ->> 'punto')::bigint) ->> 'ok' = 'true' and pg_temp.venue(p) = v::jsonb, 'l''annulla la toglie: ' || pg_temp.venue(p)::text;
  r := pg_temp.scrivi(p, 'V2', 1, 'Vn2');
  assert r ->> 'planimetria' = 'assente' and pg_temp.venue(p) = v::jsonb, 'da una scena senza sfondo non si tocca: ' || r::text;
  -- formato vecchio: una sola immagine, legata all'attiva
  p := pg_temp.con(812, jsonb_build_array(pg_temp.sc('V1')));
  update public.stageplot_projects set venue_image = '{"name":"pianta","_dataUrl":"data:image/png;base64,BBBB","_imgW":1,"_imgH":1}' where id = p;
  r := pg_temp.scrivi(p, 'V1', 1, 'Vn1');
  assert pg_temp.venue(p) ->> '_venueDoc' = '1' and pg_temp.venue(p) #>> '{images,V1,_dataUrl}' = 'data:image/png;base64,BBBB' and pg_temp.venue(p) #>> '{images,Vn1,_dataUrl}' = 'data:image/png;base64,BBBB',
    'formato 1 (lo legge il link pubblico), vecchia e nuova la tengono: ' || pg_temp.venue(p)::text;
  -- contata nello spazio
  p := pg_temp.con(813, jsonb_build_array(pg_temp.sc('V1')));
  update public.stageplot_projects set venue_image = jsonb_build_object('_venueDoc', 1, 'images', jsonb_build_object('V1', jsonb_build_object('_dataUrl', repeat('a', 1000000))))::text where id = p;
  insert into public.stageplot_spazio (user_id, bytes) values (A, 999500000) on conflict (user_id) do update set bytes = 999500000;
  r := pg_temp.scrivi(p, 'V1', 1, 'Vn1');
  assert r ->> 'errore' = 'spazio_esaurito', 'la copia dell''immagine pesa: ' || left(r::text, 200);
  update public.stageplot_spazio set bytes = 0 where user_id = A;
end $t$;

-- R3. già condivisa con un link: resta
do $t$
declare p uuid; punto bigint; caso integer;
begin
  for caso in 1..3 loop
    p := pg_temp.con(820 + caso, jsonb_build_array(pg_temp.sc('V1')));
    punto := (pg_temp.scrivi(p, 'V1', 1, 'Vn1') ->> 'punto')::bigint;
    if caso = 1 then update public.stageplot_projects set data = data || '{"shareLinks":{"chiaveFinta":{"v":"Vn1"}}}' where id = p;
    elsif caso = 2 then update public.stageplot_projects set data = data || '{"shareLegacy":"Vn1"}' where id = p;
    else insert into public.mcp_link_vivi (project_id, scena) values (p, 'Vn1'); end if;
    assert pg_temp.annulla(p, punto) ->> 'errore' = 'versione_condivisa' and pg_temp.scena(p, 'Vn1') is not null, 'condivisa, caso ' || caso;
  end loop;
  update public.mcp_link_vivi set revocato_il = now() where project_id = p;
  update public.stageplot_projects set data = data || '{"shareLinks":{"altra":{"v":"V1"}}}' where id = p;
  assert pg_temp.annulla(p, punto) ->> 'ok' = 'true', 'link revocato o di un''altra versione non ferma';
end $t$;

-- R4. il messaggio non accusa nessuno e propone il ripristino; R6. figlia nata nell'editor
do $t$
declare p uuid; a jsonb; punto bigint;
begin
  p := pg_temp.con(831, jsonb_build_array(pg_temp.sc('V1')));
  punto := (pg_temp.scrivi(p, 'V1', 1, 'Vn1') ->> 'punto')::bigint;
  perform pg_temp.editor(p, 'Vn1', 'state,items,0,y', '5');
  a := pg_temp.annulla(p, punto);
  assert a ->> 'errore' = 'versione_toccata' and a ->> 'messaggio' like '%basta riaprirla%' and a ->> 'messaggio' not like '%ripristin%' and a ->> 'messaggio' not like '%qualcuno%', 'versione nata: ' || a::text;
  p := pg_temp.con(833, jsonb_build_array(pg_temp.sc('V1')));
  punto := (pg_temp.scrivi(p, 'V1', 1) ->> 'punto')::bigint;
  perform pg_temp.editor(p, 'V1', 'state,items,0,y', '5');
  a := pg_temp.annulla(p, punto);
  assert a ->> 'errore' = 'scena_toccata' and a ->> 'messaggio' like '%ripristinare il punto ' || punto || '%', 'modifica nella scena: ' || a::text;
  p := pg_temp.con(832, jsonb_build_array(pg_temp.sc('V1')));
  punto := (pg_temp.scrivi(p, 'V1', 1, 'Vn1') ->> 'punto')::bigint;
  update public.stageplot_projects set data = jsonb_set(data, '{variants}', (data -> 'variants') || pg_temp.sc('Vapp')) where id = p;
  assert pg_temp.annulla(p, punto) ->> 'errore' = 'versione_superata' and pg_temp.scena(p, 'Vn1') is not null, 'una figlia fatta nell''app ferma l''annulla';
end $t$;

-- R5. il segno resta quando l'app scrive il numero
do $t$
declare p uuid;
begin
  p := pg_temp.con(841, jsonb_build_array(pg_temp.sc('V1'), pg_temp.sc('V2')));
  perform public.mcp_palco_esportata_per('00000000-0000-0000-0000-00000000000a', p, 'V2', 'mcp');
  perform pg_temp.editor(p, 'V2', 'state,versione', '2');
  assert pg_temp.scrivi(p, 'V2', 1) ->> 'errore' = 'versione_esportata', 'numerata dall''app: resta consegnata';
end $t$;

-- M2. annulla in sede con la scaletta cambiata dopo
do $t$
declare p uuid; punto bigint; a jsonb;
begin
  p := pg_temp.con(851, jsonb_build_array(pg_temp.sc('V1', '{"scaletta":[{"t":"uno"}]}')));
  punto := (pg_temp.scrivi(p, 'V1', 7) ->> 'punto')::bigint;
  perform pg_temp.editor(p, 'V1', 'state,scaletta', '[{"t":"due"}]');
  a := pg_temp.annulla(p, punto);
  assert a ->> 'ok' = 'true' and pg_temp.scena(p, 'V1') #>> '{state,items,0,x}' = '100' and pg_temp.scena(p, 'V1') #>> '{state,scaletta,0,t}' = 'due', 'disegno di prima, scaletta di adesso: ' || a::text;
end $t$;

-- M3. ripristino di TUTTO: attiva del punto, consegnate dal connettore
do $t$
declare A uuid := '00000000-0000-0000-0000-00000000000a'; p uuid; punto bigint; dopo bigint; r jsonb;
begin
  p := pg_temp.con(861, jsonb_build_array(pg_temp.sc('V1'), pg_temp.sc('V2')), '{"active":"V2"}');   -- attiva la SECONDA: il ripiego sulla prima non basta
  punto := (pg_temp.scrivi(p, 'V2', 7, 'Vn1') ->> 'punto')::bigint;
  r := public.mcp_palco_ripristina_per(A, p, punto, null, true, public.palco_rev((select updated_at from public.stageplot_projects where id = p)), 'chiave', null, true);
  assert r ->> 'ok' = 'true' and pg_temp.scena(p, 'Vn1') is null and pg_temp.data(p) ->> 'active' = 'V2', 'si torna all''attiva del punto: ' || r::text;
  p := pg_temp.con(862, jsonb_build_array(pg_temp.sc('V1'), pg_temp.sc('V2')));
  punto := (pg_temp.scrivi(p, 'V1', 7, 'Vn1') ->> 'punto')::bigint;
  dopo := (pg_temp.scrivi(p, 'V2', 8) ->> 'punto')::bigint;   -- un punto che contiene Vn1
  perform pg_temp.editor(p, 'V1', 'state,items,0,x', '55');
  perform public.mcp_palco_esportata_per(A, p, 'V1', 'mcp');
  perform public.mcp_palco_esportata_per(A, p, 'Vn1', 'mcp');
  update public.stageplot_projects set data = jsonb_set(data, '{variants}', (select jsonb_agg(z) from jsonb_array_elements(data -> 'variants') z where z ->> 'id' <> 'Vn1')) where id = p;
  r := public.mcp_palco_ripristina_per(A, p, dopo, null, true, public.palco_rev((select updated_at from public.stageplot_projects where id = p)), 'chiave', null, true);
  assert r ->> 'ok' = 'true' and pg_temp.scena(p, 'V1') #>> '{state,items,0,x}' = '55', 'la consegnata non si riscrive: ' || r::text;
  assert pg_temp.scena(p, 'Vn1') is null, 'una consegnata tolta non si riporta: ' || r::text;
end $t$;

-- M4. punto potato; quota finita
do $t$
declare p uuid; punto bigint;
begin
  p := pg_temp.con(871, jsonb_build_array(pg_temp.sc('V1')));
  punto := (pg_temp.scrivi(p, 'V1', 7) ->> 'punto')::bigint;
  delete from public.stageplot_palco_storico where id = punto;
  assert pg_temp.annulla(p, punto) ->> 'errore' = 'non_annullabile', 'punto potato';
  punto := (pg_temp.scrivi(p, 'V1', 8) ->> 'punto')::bigint;
  delete from public.mcp_palco_uso;
  update public.mcp_impostazioni set valore = 1 where chiave = 'palco_scritture_minuto';
  assert pg_temp.scrivi(p, 'V1', 9) ->> 'ok' = 'true', 'l''unica del minuto';
  punto := (select max(id) from public.stageplot_palco_storico where project_id = p);
  assert pg_temp.annulla(p, punto) ->> 'errore' = 'troppe_scritture_palco', 'anche l''annulla rispetta la quota';
  update public.mcp_impostazioni set valore = 1000 where chiave = 'palco_scritture_minuto';
  delete from public.mcp_palco_uso;
end $t$;

-- A. ripristino di TUTTO: una versione condivisa con un link resta
do $t$
declare A uuid := '00000000-0000-0000-0000-00000000000a'; p uuid; punto bigint; r jsonb; caso integer;
begin
  for caso in 1..2 loop
    p := pg_temp.con(880 + caso, jsonb_build_array(pg_temp.sc('V1'), pg_temp.sc('V2')));
    punto := (pg_temp.scrivi(p, 'V1', 7, 'Vn1') ->> 'punto')::bigint;
    if caso = 1 then update public.stageplot_projects set data = data || '{"shareLinks":{"chiaveFinta":{"v":"Vn1"}}}' where id = p;
    else insert into public.mcp_link_vivi (project_id, scena) values (p, 'Vn1'); end if;
    perform pg_temp.editor(p, 'V2', 'state,items,0,x', '55');   -- così «tutto» ha qualcosa da riportare
    r := public.mcp_palco_ripristina_per(A, p, punto, null, true, public.palco_rev((select updated_at from public.stageplot_projects where id = p)), 'chiave', null, true);
    assert r ->> 'ok' = 'true' and pg_temp.scena(p, 'Vn1') is not null and r -> 'scene_non_toccate' @> '["Vn1"]'::jsonb and pg_temp.scena(p, 'V2') #>> '{state,items,0,x}' = '100', 'condivisa tenuta, caso ' || caso || ': ' || r::text;
  end loop;
end $t$;

-- C. il segno di una scena senza numero non segue la posizione
do $t$
declare p uuid;
begin
  p := pg_temp.con(891, jsonb_build_array(pg_temp.sc('V1'), pg_temp.sc('V2'), pg_temp.sc('V3')));
  assert public.mcp_palco_esportata_per('00000000-0000-0000-0000-00000000000a', p, 'V2', 'mcp') ->> 'versione' = '0', 'senza numero = 0';
  update public.stageplot_projects set data = jsonb_set(data, '{variants}', (data -> 'variants') - 0) where id = p;   -- tolta una versione prima
  assert pg_temp.scrivi(p, 'V2', 1) ->> 'errore' = 'versione_esportata', 'tolta una prima: resta consegnata';
  perform pg_temp.editor(p, 'V2', 'state,versione', '5');   -- «Numera»
  assert pg_temp.scrivi(p, 'V2', 1) ->> 'errore' = 'versione_esportata', 'dopo «Numera» resta consegnata';
  assert pg_temp.scrivi(p, 'V3', 1) ->> 'ok' = 'true', 'il segno è di quella scena sola';
end $t$;

-- D. planimetria oltre il tetto: la versione nasce, senza sfondo, e la risposta lo dice
do $t$
declare p uuid; r jsonb; v text;
begin
  p := pg_temp.con(895, jsonb_build_array(pg_temp.sc('V1')));
  v := jsonb_build_object('_venueDoc', 1, 'images', jsonb_build_object('V1', jsonb_build_object('_dataUrl', repeat('a', 9000000))))::text;
  update public.stageplot_projects set venue_image = v where id = p;
  r := pg_temp.scrivi(p, 'V1', 1, 'Vn1');
  assert r ->> 'ok' = 'true' and r ->> 'planimetria' = 'troppo_grande' and (select venue_image from public.stageplot_projects where id = p) = v, 'troppo grande: ' || left(r::text, 300);
end $t$;

-- A (seguito). una versione condivisa che nel punto c'era si riporta com'era, anche se è l'unica
do $t$
declare A uuid := '00000000-0000-0000-0000-00000000000a'; p uuid; punto bigint; r jsonb;
begin
  p := pg_temp.con(897, jsonb_build_array(pg_temp.sc('V1')));
  punto := (pg_temp.scrivi(p, 'V1', 7) ->> 'punto')::bigint;
  update public.stageplot_projects set data = data || '{"shareLinks":{"chiaveFinta":{"v":"V1"}}}' where id = p;
  r := public.mcp_palco_ripristina_per(A, p, punto, null, true, public.palco_rev((select updated_at from public.stageplot_projects where id = p)), 'chiave', null, true);
  assert r ->> 'ok' = 'true' and pg_temp.scena(p, 'V1') #>> '{state,items,0,x}' = '100', 'condivisa che nel punto c''era: riportata: ' || r::text;
end $t$;
