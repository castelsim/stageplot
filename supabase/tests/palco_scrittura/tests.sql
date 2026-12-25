-- Prove della porta di scrittura del palco (0146, E2a). Dati INVENTATI: nessun nome, telefono o evento vero.
insert into auth.users (id) values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');
insert into public.mcp_abilitati (user_id) values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');
-- chiavi: A con permesso palco, A senza permesso, B con permesso palco (di un altro account)
insert into public.mcp_chiavi (user_id, impronta, prefisso, nome, palco) values
  ('00000000-0000-0000-0000-00000000000a', encode(sha256(convert_to('spk_' || repeat('aaaa', 10), 'utf8')), 'hex'), 'spk_aaaa', 'A con palco', true),
  ('00000000-0000-0000-0000-00000000000a', encode(sha256(convert_to('spk_' || repeat('bbbb', 10), 'utf8')), 'hex'), 'spk_bbbb', 'A senza palco', false),
  ('00000000-0000-0000-0000-00000000000b', encode(sha256(convert_to('spk_' || repeat('cccc', 10), 'utf8')), 'hex'), 'spk_cccc', 'B con palco', true);
insert into public.stageplot_projects (id, user_id, title, data, is_locked, deleted_at) values
 ('30000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','Alfa',
  '{"_doc":1,"active":"V1","variants":[
     {"id":"V1","name":"Scena 1","state":{"titolo":"Alfa","luogo":"Sala Finta","contacts":[{"name":"SEGRETO_CONTATTO"}],"scaletta":[{"t":"brano uno"}],"stage":{"w":800,"d":600},
        "items":[{"id":"i1","type":"chair","x":100,"y":100},{"id":"i2","type":"chair","x":200,"y":100}]}},
     {"id":"V2","name":"Scena 2","state":{"titolo":"Alfa","luogo":"Sala Finta","status":"approvato","statusAt":"2026-12-01","approval":{"by":"Fabio Finto","at":"2026-12-01"},"shareOpts":{"a":1},"printFrame":{"b":2},"versione":1,"items":[{"id":"i1","type":"chair","x":1,"y":1}]}}]}', false, null),
 ('30000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-00000000000a','Bloccato','{"_doc":1,"variants":[{"id":"V1","state":{"items":[{"id":"i1"}]}}]}', true, null),
 ('30000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-00000000000a','Cestinato','{"_doc":1,"variants":[{"id":"V1","state":{"items":[{"id":"i1"}]}}]}', false, now()),
 ('30000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-00000000000b','Altrui','{"_doc":1,"variants":[{"id":"V1","state":{"items":[{"id":"i1","x":5}]}}]}', false, null),
 ('30000000-0000-0000-0000-000000000005','00000000-0000-0000-0000-00000000000a','Vecchio','{"items":[{"id":"i1"}]}', false, null),
 ('30000000-0000-0000-0000-000000000006','00000000-0000-0000-0000-00000000000a','Esportata','{"_doc":1,"active":"V1","variants":[{"id":"V1","name":"S","state":{"versione":1,"pdfEsportato":{"at":"2026-12-01","firma":"x"},"items":[{"id":"i1"}]}}]}', false, null);
grant usage on schema auth to authenticated;
-- le tabelle dello spazio (0124/0133) non sono nel banco: un finto minimo, per provare il rifiuto vicino al tetto
create table public.stageplot_spazio (user_id uuid primary key, bytes bigint not null default 0);
create function public.stageplot_spazio_tetto() returns bigint language sql as $$ select 1000000000::bigint $$;

create or replace function pg_temp.come(u text, oauth boolean default false, sess text default null) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', u, true);
  perform set_config('request.jwt.claims', case when oauth then json_build_object('sub', u, 'client_id', 'app-finta', 'session_id', sess)::text else json_build_object('sub', u)::text end, true);
end $$;
create or replace function pg_temp.leggi(p text, sid text default null) returns jsonb language sql as
$$ select public.mcp_palco_leggi_per('00000000-0000-0000-0000-00000000000a', p::uuid, sid, true) $$;
create or replace function pg_temp.n(p text) returns bigint language sql as $$ select count(*) from public.stageplot_palco_storico where project_id = p::uuid $$;
create or replace function pg_temp.data(p text) returns jsonb language sql as $$ select data from public.stageplot_projects where id = p::uuid $$;
create or replace function pg_temp.ver(p text, sid text default null) returns text language sql as $$ select pg_temp.leggi(p, sid) #>> '{scena,versione_scena}' $$;
create or replace function pg_temp.stato(p text, sid text default null) returns jsonb language sql as $$ select pg_temp.leggi(p, sid) #> '{scena,stato}' $$;

do $t$
declare
  A uuid := '00000000-0000-0000-0000-00000000000a'; B uuid := '00000000-0000-0000-0000-00000000000b';
  P1 text := '30000000-0000-0000-0000-000000000001'; P2 text := '30000000-0000-0000-0000-000000000002'; P3 text := '30000000-0000-0000-0000-000000000003';
  P4 text := '30000000-0000-0000-0000-000000000004'; P5 text := '30000000-0000-0000-0000-000000000005'; P6 text := '30000000-0000-0000-0000-000000000006';
  KA text := 'spk_' || repeat('aaaa', 10); KS text := 'spk_' || repeat('bbbb', 10); KB text := 'spk_' || repeat('cccc', 10);
  r jsonb; l jsonb; st jsonb; ver text; dopo jsonb; pre jsonb; npt bigint;
begin
  -- 0. DI SERIE: porta chiusa, permesso spento, tetti
  assert (select valore from public.mcp_impostazioni where chiave = 'palco_scrittura') = 0, 'palco_scrittura spento di serie';
  assert (select valore from public.mcp_impostazioni where chiave = 'palco_scritture_minuto') = 30 and (select valore from public.mcp_impostazioni where chiave = 'palco_scritture_giorno') = 300, 'tetti 30/300';
  assert (select column_default from information_schema.columns where table_name = 'mcp_chiavi' and column_name = 'palco') = 'false', 'palco = false di serie nelle chiavi';
  assert (select column_default from information_schema.columns where table_name = 'mcp_permessi' and column_name = 'palco') = 'false', 'palco = false di serie nei permessi';
  assert pg_temp.leggi(P1) ->> 'errore' = 'scrittura_palco_spenta', 'la lettura cruda con la porta chiusa: ' || pg_temp.leggi(P1)::text;
  assert public.mcp_palco_leggi(KA, P1::uuid) ->> 'errore' = 'scrittura_palco_spenta', 'la gemella a chiave rispetta l''interruttore anche in lettura';
  l := jsonb_build_object('scena', jsonb_build_object('versione_scena', 'aaaaaaaaaaaa', 'stato', '{"items":[]}'::jsonb));
  r := public.mcp_palco_scrivi_per(A, P1::uuid, null, l #>> '{scena,versione_scena}', l #> '{scena,stato}', null, null, 'chiave', null, true);
  assert r ->> 'errore' = 'scrittura_palco_spenta', 'porta chiusa: ' || r::text;
  r := public.mcp_palco_ripristina_per(A, P1::uuid, 1, null, false, 'x', 'chiave', null, true);
  assert r ->> 'errore' = 'scrittura_palco_spenta', 'ripristino con la porta chiusa: ' || r::text;
  r := public.mcp_palco_scrivi(KA, P1::uuid, null, l #>> '{scena,versione_scena}', l #> '{scena,stato}');
  assert r ->> 'errore' = 'scrittura_palco_spenta', 'la gemella a chiave rispetta l''interruttore: ' || r::text;
  assert pg_temp.n(P1) = 0, 'nessun punto, nessuna scrittura';

  -- si accendono l'interruttore e la cronologia (da qui in poi acceso: come dopo l'accensione); tetti larghi, la quota ha il suo blocco
  update public.mcp_impostazioni set valore = 1 where chiave in ('palco_scrittura', 'palco_storico');
  update public.mcp_impostazioni set valore = 1000 where chiave = 'palco_scritture_minuto';
  update public.mcp_impostazioni set valore = 100000 where chiave = 'palco_scritture_giorno';

  -- 1. LETTURA: la scena senza i campi del documento, le intestazioni, nessun contatto
  l := pg_temp.leggi(P1);
  assert l ->> 'scrittura_attiva' = 'true' and l ->> 'cronologia_attiva' = 'true', 'interruttori letti';
  assert l #>> '{scena,id}' = 'V1' and (l #>> '{scena,indice}')::int = 1, 'di serie la scena attiva';
  assert not (l::text like '%SEGRETO_CONTATTO%') and not (l::text like '%brano uno%') and not (l::text like '%Sala Finta%'), 'né contatti, né scaletta, né luogo nella lettura: ' || l::text;
  assert not (l #> '{scena,stato}' ? 'titolo') and not (l #> '{scena,stato}' ? 'contacts') and not (l #> '{scena,stato}' ? 'scaletta'), 'stato senza campi del documento';
  assert jsonb_array_length(l -> 'scene') = 2 and l #>> '{scene,0,stato}' = 'bozza' and l #>> '{scene,1,stato}' = 'chiusa', 'intestazioni: ' || (l -> 'scene')::text;
  assert (l #>> '{scene,1,esportata}') = 'false' and (l #>> '{scene,0,bozza_agente_recente}') = 'false', 'bozza dell''utente non è «bozza dell''agente»';
  assert length(l #>> '{scena,versione_scena}') = 12 and l #>> '{scena,versione_scena}' = public.palco_impronta_scena(pg_temp.data(P1) #> '{variants,0,state}'), 'versione_scena = impronta della scena';
  assert public.mcp_palco_leggi_per(A, P1::uuid, 'V9', true) ->> 'errore' = 'scena_non_trovata', 'scena sconosciuta';
  assert public.mcp_palco_leggi_per(B, P1::uuid, null, true) ->> 'errore' = 'non_trovato', 'B non legge il progetto di A';
  assert public.mcp_palco_leggi_per(A, P5::uuid, null, true) ->> 'errore' = 'documento_senza_scene', 'documento vecchio';
  assert public.mcp_palco_leggi_per(A, P3::uuid, null, true) ->> 'errore' = 'non_trovato', 'Cestino non si legge';

  -- 2. PERMESSO e account: senza permesso = rifiuto; l'utente B non scrive sul progetto di A
  st := l #> '{scena,stato}'; ver := l #>> '{scena,versione_scena}';
  st := jsonb_set(st, '{items,0,x}', '150');
  pre := pg_temp.data(P1);
  r := public.mcp_palco_scrivi_per(A, P1::uuid, null, ver, st, null, null, 'chiave', null, false);
  assert r ->> 'errore' = 'scrittura_palco_non_permessa', 'permesso spento = rifiuto: ' || r::text;
  r := public.mcp_palco_scrivi(KS, P1::uuid, null, ver, st);
  assert r ->> 'errore' = 'scrittura_palco_non_permessa', 'la chiave senza `palco` non scrive: ' || r::text;
  assert public.mcp_palco_leggi(KS, P1::uuid) ->> 'errore' = 'scrittura_palco_non_permessa', 'e non legge lo stato crudo';
  assert public.mcp_palco_leggi_per(A, P1::uuid, null, false) ->> 'errore' = 'scrittura_palco_non_permessa', 'p_puo falso = niente lettura cruda';
  assert public.mcp_palco_leggi(KA, P1::uuid) ->> 'ok' = 'true', 'con il permesso sì';
  r := public.mcp_palco_scrivi(KB, P1::uuid, null, ver, st);
  assert r ->> 'errore' = 'non_trovato', 'B con permesso NON scrive sul progetto di A: ' || r::text;
  r := public.mcp_palco_scrivi_per(B, P1::uuid, null, ver, st, null, null, 'chiave', null, true);
  assert r ->> 'errore' = 'non_trovato', 'B (per uid) non scrive su A: ' || r::text;
  r := public.mcp_palco_ripristina_per(B, P1::uuid, 1, null, true, '1', 'chiave', null, true);
  assert r ->> 'errore' = 'non_trovato', 'B non ripristina su A: ' || r::text;
  assert pg_temp.data(P1) = pre and pg_temp.n(P1) = 0, 'nulla è cambiato';
  r := public.mcp_palco_scrivi('spk_' || repeat('zzzz', 10), P1::uuid, null, ver, st);
  assert r ->> 'errore' = 'chiave_non_valida', 'chiave sconosciuta: ' || r::text;
  r := public.mcp_palco_scrivi_per(A, P1::uuid, null, ver, st, null, null, 'altro', null, true);
  assert r ->> 'errore' = 'forma_non_valida', 'fonte sconosciuta: ' || r::text;

  -- 3. SCRITTURA in sede (chiave con permesso): sposta i1; i campi del documento NON si toccano; il punto di PRIMA c'è
  st := jsonb_set(st, '{titolo}', '"HACK"') || '{"contacts":[{"name":"HACK"}],"scaletta":[{"t":"HACK"}],"status":"approvato","pdfEsportato":{"at":"x","firma":"y"},"versione":99,"agenteIl":1,"cosaCambiato":"hack"}'::jsonb;
  r := public.mcp_palco_scrivi(KA, P1::uuid, null, ver, st, null, '{"scena":"V1","operazioni":["sposta i1","intruso"],"altro":"x"}');
  assert r ->> 'ok' = 'true', 'scrittura: ' || r::text;
  dopo := pg_temp.data(P1);
  assert dopo #>> '{variants,0,state,items,0,x}' = '150', 'i1 spostato';
  assert dopo #>> '{variants,0,state,titolo}' = 'Alfa' and dopo #>> '{variants,0,state,contacts,0,name}' = 'SEGRETO_CONTATTO' and dopo #>> '{variants,0,state,scaletta,0,t}' = 'brano uno', 'campi del documento intatti: ' || (dopo #> '{variants,0,state}')::text;
  assert not (dopo #> '{variants,0,state}' ? 'status') and not (dopo #> '{variants,0,state}' ? 'pdfEsportato') and not (dopo #> '{variants,0,state}' ? 'versione') and not (dopo #> '{variants,0,state}' ? 'agenteIl') and not (dopo #> '{variants,0,state}' ? 'cosaCambiato'),
    'i campi riservati non si scrivono dall''esterno: ' || (dopo #> '{variants,0,state}')::text;
  assert dopo -> 'variants' -> 1 = pre -> 'variants' -> 1, 'la scena chiusa è identica';
  assert dopo ->> 'active' = 'V1', 'active invariato';
  assert pg_temp.n(P1) = 1, 'un punto';
  assert (select fonte || '/' || tipo from public.stageplot_palco_storico where project_id = P1::uuid) = 'chiave/agente', 'punto: fonte chiave, tipo agente';
  assert (select data from public.stageplot_palco_storico where project_id = P1::uuid) = pre, 'il punto è lo stato di PRIMA, intero';
  assert (select riassunto from public.stageplot_palco_storico where project_id = P1::uuid) = '{"scene":2,"elementi_per_scena":[2,1],"scena":"V1","operazioni":["sposta i1","intruso"]}'::jsonb,
    'riassunto: ' || (select riassunto::text from public.stageplot_palco_storico where project_id = P1::uuid);
  assert r ->> 'versione_palco' = public.palco_rev((select updated_at from public.stageplot_projects where id = P1::uuid)), 'versione_palco = updated_at nuovo';
  assert (r #>> '{scena,versione_scena}') = public.palco_impronta_scena(dopo #> '{variants,0,state}') and (r #>> '{scena,versione_scena}') <> ver, 'versione_scena nuova';
  assert (r ->> 'punto')::bigint = (select id from public.stageplot_palco_storico where project_id = P1::uuid), 'punto citato';
  update public.stageplot_projects set title = title where id = P1::uuid;   -- solo titolo: nessun punto
  assert pg_temp.n(P1) = 1, 'solo titolo: niente punto';

  -- 4. CONFLITTO solo se è cambiata la STESSA scena
  r := public.mcp_palco_scrivi(KA, P1::uuid, null, ver, st);
  assert r ->> 'errore' = 'conflitto' and r ->> 'versione_attuale' = public.palco_impronta_scena(pg_temp.data(P1) #> '{variants,0,state}'), 'versione vecchia = conflitto: ' || r::text;
  l := pg_temp.leggi(P1); ver := l #>> '{scena,versione_scena}';
  -- un cambio dei campi del documento (l'editor ricopia il luogo) NON è un conflitto
  update public.stageplot_projects set data = jsonb_set(data, '{variants,0,state,luogo}', '"Altra Sala"') where id = P1::uuid;
  assert pg_temp.ver(P1) = ver, 'i campi del documento non cambiano la versione della scena';
  -- un cambio di un'ALTRA scena non è un conflitto
  update public.stageplot_projects set data = jsonb_set(data, '{variants,1,state,items,0,x}', '2') where id = P1::uuid;
  st := jsonb_set(l #> '{scena,stato}', '{items,1,y}', '222');
  r := public.mcp_palco_scrivi(KA, P1::uuid, null, ver, st);
  assert r ->> 'ok' = 'true', 'un''altra scena cambiata non è conflitto: ' || r::text;
  assert pg_temp.data(P1) #>> '{variants,0,state,items,1,y}' = '222' and pg_temp.data(P1) #>> '{variants,1,state,items,0,x}' = '2', 'entrambe le modifiche ci sono';
  -- nessun cambiamento = nessun punto
  npt := pg_temp.n(P1);
  r := public.mcp_palco_scrivi(KA, P1::uuid, null, pg_temp.ver(P1), pg_temp.stato(P1));
  assert r ->> 'ok' = 'true' and r ->> 'nessun_cambiamento' = 'true', 'stato identico: ' || r::text;
  assert pg_temp.n(P1) = npt, 'nessun punto in più';

  -- 5. VERSIONI: chiusa / esportata in sede = rifiuto; versione nuova dalla chiusa = scena nuova, la chiusa non cambia
  st := jsonb_set(pg_temp.stato(P1, 'V2'), '{items,0,x}', '77');
  pre := pg_temp.data(P1);
  r := public.mcp_palco_scrivi(KA, P1::uuid, 'V2', pg_temp.ver(P1, 'V2'), st);
  assert r ->> 'errore' = 'versione_chiusa', 'chiusa in sede: ' || r::text;
  l := pg_temp.leggi(P6);
  r := public.mcp_palco_scrivi_per(A, P6::uuid, null, l #>> '{scena,versione_scena}', jsonb_set(l #> '{scena,stato}', '{items,0,x}', '7'), null, null, 'chiave', null, true);
  assert r ->> 'errore' = 'versione_esportata', 'esportata in sede: ' || r::text;
  assert (l #>> '{scene,0,esportata}') = 'true', 'leggi dice esportata';
  r := public.mcp_palco_scrivi(KA, P1::uuid, 'V2', pg_temp.ver(P1, 'V2'), st, '{"tipo":"versione","id_nuovo":"Vnuova1","cosa_cambiato":"  sposta   il primo\u0001 elemento  "}', '{"scena":"V2","operazioni":["sposta i1"]}');
  assert r ->> 'ok' = 'true' and (r #>> '{scena,nuova}') = 'true' and r #>> '{scena,id}' = 'Vnuova1' and (r #>> '{scena,indice}')::int = 3, 'versione nuova: ' || r::text;
  dopo := pg_temp.data(P1);
  assert jsonb_array_length(dopo -> 'variants') = 3 and dopo ->> 'active' = 'V1', 'scena in fondo, active invariato';
  assert dopo #> '{variants,1}' = pre #> '{variants,1}', 'la versione chiusa è identica';
  assert dopo #>> '{variants,2,state,status}' = 'bozza' and dopo #>> '{variants,2,state,versione}' = '2' and not (dopo #> '{variants,2,state}' ? 'nataDa')
     and dopo #>> '{variants,2,state,cosaCambiato}' = 'sposta   il primo elemento' and (dopo #>> '{variants,2,state,agenteIl,t}') ~ '^[0-9]{10}$' and dopo #>> '{variants,2,state,agenteIl,scena}' = 'Vnuova1' and dopo #>> '{variants,2,name}' = 'Versione 2',
     'annotazioni della versione nuova: ' || (dopo #> '{variants,2}')::text;
  assert dopo #> '{variants,2,state,approval}' = '{"by":"","at":""}'::jsonb and not (dopo #> '{variants,2,state}' ? 'statusAt') and dopo #> '{variants,2,state,shareOpts}' = '{"a":1}'::jsonb and dopo #> '{variants,2,state,printFrame}' = '{"b":2}'::jsonb,
     'come createVariant: approvazione vuota, niente statusAt, shareOpts e printFrame dalla scena di partenza: ' || (dopo #> '{variants,2,state}')::text;
  -- una copia fatta dall'APP porta il segno della scena madre: non conta come «bozza dell'agente recente»
  update public.stageplot_projects set data = jsonb_set(data, '{variants}', (data -> 'variants') || jsonb_build_array(jsonb_build_object('id', 'Vcopia', 'name', 'Copia', 'state', data #> '{variants,2,state}'))) where id = P1::uuid;
  assert (select z ->> 'bozza_agente_recente' from jsonb_array_elements(pg_temp.leggi(P1) -> 'scene') z where z ->> 'id' = 'Vcopia') = 'false', 'la copia dell''app non è «bozza dell''agente»';
  assert (select z ->> 'bozza_agente_recente' from jsonb_array_elements(pg_temp.leggi(P1) -> 'scene') z where z ->> 'id' = 'Vnuova1') = 'true', 'l''originale sì';
  update public.stageplot_projects set data = jsonb_set(data, '{variants}', (select jsonb_agg(z) from jsonb_array_elements(data -> 'variants') z where z ->> 'id' <> 'Vcopia')) where id = P1::uuid;
  assert jsonb_array_length(pg_temp.data(P1) -> 'variants') = 3, 'copia tolta';
  assert dopo #>> '{variants,2,state,titolo}' = 'Alfa' and dopo #>> '{variants,2,state,luogo}' = 'Altra Sala' and dopo #>> '{variants,2,state,contacts,0,name}' = 'SEGRETO_CONTATTO', 'campi del documento dalla scena ATTIVA di adesso';
  assert not (dopo #> '{variants,2,state}' ? 'storico') and not (dopo #> '{variants,2,state}' ? 'pdfEsportato'), 'mai esportata';
  l := pg_temp.leggi(P1);
  assert (select z ->> 'bozza_agente_recente' from jsonb_array_elements(l -> 'scene') z where z ->> 'id' = 'Vnuova1') = 'true', 'la bozza dell''agente è «recente»';
  assert (select z ->> 'versione' from jsonb_array_elements(l -> 'scene') z where z ->> 'id' = 'Vnuova1') = '2', 'versione 2';
  -- un ritocco in sede della bozza dell'agente tiene le annotazioni (versione, nataDa, cosaCambiato) e non ne accetta di nuove
  r := public.mcp_palco_scrivi(KA, P1::uuid, 'Vnuova1', pg_temp.ver(P1, 'Vnuova1'), jsonb_set(pg_temp.stato(P1, 'Vnuova1'), '{items,0,x}', '88') || '{"versione":50,"nataDa":"X","approval":{"by":"hack","at":"x"},"statusAt":"hack","shareOpts":{"a":9},"printFrame":{"b":9}}'::jsonb);
  assert r ->> 'ok' = 'true', 'ritocco in sede: ' || r::text;
  dopo := pg_temp.data(P1);
  assert dopo #>> '{variants,2,state,items,0,x}' = '88' and dopo #>> '{variants,2,state,versione}' = '2'
     and dopo #>> '{variants,2,state,cosaCambiato}' = 'sposta   il primo elemento' and dopo #>> '{variants,2,state,status}' = 'bozza'
     and dopo #> '{variants,2,state,approval}' = '{"by":"","at":""}'::jsonb and not (dopo #> '{variants,2,state}' ? 'statusAt') and dopo #> '{variants,2,state,shareOpts}' = '{"a":1}'::jsonb and dopo #> '{variants,2,state,printFrame}' = '{"b":2}'::jsonb
     and not (dopo #> '{variants,2,state}' ? 'nataDa'), 'le annotazioni restano: ' || (dopo #> '{variants,2,state}')::text;
  -- nuove non valide: id duplicato / di forma sbagliata / senza tipo / alternativa senza nome
  ver := pg_temp.ver(P1, 'V2'); st := pg_temp.stato(P1, 'V2');
  for r in select public.mcp_palco_scrivi(KA, P1::uuid, 'V2', ver, st, x, null) from unnest(array['{"tipo":"versione","id_nuovo":"Vnuova1"}', '{"tipo":"versione","id_nuovo":"nuova"}', '{"tipo":"versione"}',
        '{"tipo":"boh","id_nuovo":"Vabc"}', '{"tipo":"alternativa","id_nuovo":"Valt1"}', '{"tipo":"alternativa","id_nuovo":"Valt1","variante":" \u0001 "}']::jsonb[]) x loop
    assert r ->> 'errore' = 'forma_non_valida', 'nuova non valida: ' || r::text;
  end loop;
  -- alternativa nuova: versione 1, poi lo stesso nome = rifiuto; versione nuova di un'alternativa = numero successivo e nome «Alt · v2»
  r := public.mcp_palco_scrivi(KA, P1::uuid, 'V1', pg_temp.ver(P1), pg_temp.stato(P1), '{"tipo":"alternativa","id_nuovo":"Valt1","variante":"Senza pedane","cosa_cambiato":"niente pedane"}');
  assert r ->> 'ok' = 'true', 'alternativa: ' || r::text;
  dopo := pg_temp.data(P1);
  assert dopo #>> '{variants,3,state,variante}' = 'Senza pedane' and dopo #>> '{variants,3,state,versione}' = '1' and dopo #>> '{variants,3,name}' = 'Versione 1' and dopo #>> '{variants,3,state,nataDa}' = 'Scena 1', 'alternativa: ' || (dopo #> '{variants,3}')::text;
  r := public.mcp_palco_scrivi(KA, P1::uuid, 'V1', pg_temp.ver(P1), pg_temp.stato(P1), '{"tipo":"alternativa","id_nuovo":"Valt2","variante":"senza PEDANE"}');
  assert r ->> 'errore' = 'alternativa_esistente', 'nome doppio: ' || r::text;
  r := public.mcp_palco_scrivi(KA, P1::uuid, 'Valt1', pg_temp.ver(P1, 'Valt1'), pg_temp.stato(P1, 'Valt1'), '{"tipo":"versione","id_nuovo":"Valt2"}');
  assert r ->> 'ok' = 'true' and pg_temp.data(P1) #>> '{variants,4,state,versione}' = '2' and pg_temp.data(P1) #>> '{variants,4,name}' = 'Versione 2' and pg_temp.data(P1) #>> '{variants,4,state,nataDa}' = 'Scena 1', 'versione 2 dell''alternativa: ' || r::text;
  assert pg_temp.data(P1) #>> '{variants,4,state,variante}' = 'Senza pedane', 'stessa alternativa';

  -- 6. BLOCCATO / Cestino / documento vecchio / forma
  l := pg_temp.leggi(P2);
  r := public.mcp_palco_scrivi_per(A, P2::uuid, null, l #>> '{scena,versione_scena}', l #> '{scena,stato}', null, null, 'chiave', null, true);
  assert r ->> 'errore' = 'bloccato_progetto', 'bloccato: ' || r::text;
  r := public.mcp_palco_scrivi_per(A, P3::uuid, null, 'aaaaaaaaaaaa', '{"items":[]}', null, null, 'chiave', null, true);
  assert r ->> 'errore' = 'non_trovato', 'Cestino: ' || r::text;
  r := public.mcp_palco_scrivi_per(A, P5::uuid, null, 'aaaaaaaaaaaa', '{"items":[]}', null, null, 'chiave', null, true);
  assert r ->> 'errore' = 'documento_senza_scene', 'documento vecchio: ' || r::text;
  ver := pg_temp.ver(P1); st := pg_temp.stato(P1); pre := pg_temp.data(P1);
  for r in select public.mcp_palco_scrivi_per(A, P1::uuid, null, q.v, q.s, null, null, 'chiave', null, true)
           from (values (ver, '{"items":[{"id":"i1"},{"id":"i1"}]}'::jsonb), (ver, '{"items":[{"x":1}]}'::jsonb), (ver, '{"items":[{"id":"x9"}]}'::jsonb), (ver, '{"items":"no"}'::jsonb),
                        (ver, '{"nonitems":1}'::jsonb), (ver, '[1]'::jsonb), ('xyz', st), (null, st)) q(v, s) loop
    assert r ->> 'errore' = 'forma_non_valida', 'forma: ' || r::text;
  end loop;
  assert pg_temp.data(P1) = pre, 'le forme sbagliate non cambiano nulla';
  r := public.mcp_palco_scrivi_per(A, P1::uuid, null, ver, jsonb_set(st, '{items}', (select jsonb_agg(jsonb_build_object('id', 'i' || g)) from generate_series(1, 1501) g)), null, null, 'chiave', null, true);
  assert r ->> 'errore' = 'forma_non_valida' and r::text like '%oltre 1500%', '1501 elementi: ' || left(r::text, 200);
  r := public.mcp_palco_scrivi_per(A, P1::uuid, 'V77', ver, st, null, null, 'chiave', null, true);
  assert r ->> 'errore' = 'scena_non_trovata', 'scena che non c''è: ' || r::text;

  -- 7. QUOTA: tetti da `mcp_impostazioni`
  update public.mcp_impostazioni set valore = 2 where chiave = 'palco_scritture_minuto';
  delete from public.mcp_palco_uso;
  r := public.mcp_palco_scrivi_per(A, P1::uuid, null, pg_temp.ver(P1), jsonb_set(pg_temp.stato(P1), '{items,0,x}', '1'), null, null, 'chiave', null, true);
  assert r ->> 'ok' = 'true', 'prima: ' || r::text;
  r := public.mcp_palco_scrivi_per(A, P1::uuid, null, pg_temp.ver(P1), jsonb_set(pg_temp.stato(P1), '{items,0,x}', '2'), null, null, 'chiave', null, true);
  assert r ->> 'ok' = 'true', 'seconda: ' || r::text;
  r := public.mcp_palco_scrivi_per(A, P1::uuid, null, pg_temp.ver(P1), jsonb_set(pg_temp.stato(P1), '{items,0,x}', '3'), null, null, 'chiave', null, true);
  assert r ->> 'errore' = 'troppe_scritture_palco', 'terza nello stesso minuto: ' || r::text;
  assert pg_temp.data(P1) #>> '{variants,0,state,items,0,x}' = '2', 'la terza non ha scritto';
  update public.mcp_impostazioni set valore = 1000 where chiave = 'palco_scritture_minuto';
  update public.mcp_impostazioni set valore = 3 where chiave = 'palco_scritture_giorno';
  r := public.mcp_palco_scrivi_per(A, P1::uuid, null, pg_temp.ver(P1), jsonb_set(pg_temp.stato(P1), '{items,0,x}', '3'), null, null, 'chiave', null, true);
  assert r ->> 'errore' = 'troppe_scritture_palco', 'tetto del giorno: ' || r::text;
  update public.mcp_impostazioni set valore = 100000 where chiave = 'palco_scritture_giorno';
  delete from public.mcp_palco_uso;
  r := public.mcp_palco_scrivi_per(A, P1::uuid, null, pg_temp.ver(P1), pg_temp.stato(P1), null, null, 'chiave', null, false);
  assert (select coalesce(sum(n), 0) from public.mcp_palco_uso) = 0, 'senza permesso nessun conteggio';
end $t$;

-- 7b. SPAZIO: vicino al tetto la porta rifiuta PRIMA di scrivere (il trigger della 0133 non deve liberare la cronologia dell'account)
do $t$
declare A uuid := '00000000-0000-0000-0000-00000000000a'; P1 text := '30000000-0000-0000-0000-000000000001'; r jsonb; pre jsonb; n bigint; ult bigint;
begin
  pre := pg_temp.data(P1); n := pg_temp.n(P1);
  select max(id) into ult from public.stageplot_palco_storico where project_id = P1::uuid;
  insert into public.stageplot_spazio (user_id, bytes) values (A, 999999000) on conflict (user_id) do update set bytes = 999999000;
  r := public.mcp_palco_scrivi_per(A, P1::uuid, null, pg_temp.ver(P1), jsonb_set(pg_temp.stato(P1), '{items,0,x}', '4242'), null, null, 'chiave', null, true);
  assert r ->> 'errore' = 'spazio_esaurito', 'vicino al tetto di spazio: ' || r::text;
  r := public.mcp_palco_ripristina_per(A, P1::uuid, ult, null, false, pg_temp.ver(P1), 'chiave', null, true);
  assert r ->> 'errore' = 'spazio_esaurito', 'anche il ripristino: ' || r::text;
  assert pg_temp.data(P1) = pre and pg_temp.n(P1) = n, 'documento e cronologia come prima';
  update public.stageplot_spazio set bytes = 0 where user_id = A;
  r := public.mcp_palco_scrivi_per(A, P1::uuid, null, pg_temp.ver(P1), jsonb_set(pg_temp.stato(P1), '{items,0,y}', '101'), null, null, 'chiave', null, true);
  assert r ->> 'ok' = 'true' and pg_temp.n(P1) = n + 1, 'con spazio libero scrive: ' || r::text;
end $t$;

-- 8. IL PUNTO DI SICUREZZA È OBBLIGATORIO: se il trigger non lo scrive, la modifica NON passa
do $t$
declare A uuid := '00000000-0000-0000-0000-00000000000a'; P1 text := '30000000-0000-0000-0000-000000000001'; r jsonb; l jsonb; pre jsonb; n bigint;
begin
  l := pg_temp.leggi(P1); pre := pg_temp.data(P1); n := pg_temp.n(P1);
  alter table public.stageplot_projects disable trigger palco_storico;
  r := public.mcp_palco_scrivi_per(A, P1::uuid, null, l #>> '{scena,versione_scena}', jsonb_set(l #> '{scena,stato}', '{items,0,x}', '999'), null, null, 'chiave', null, true);
  alter table public.stageplot_projects enable trigger palco_storico;
  assert r ->> 'errore' = 'cronologia_non_scritta', 'senza punto niente scrittura: ' || r::text;
  assert pg_temp.data(P1) = pre and pg_temp.n(P1) = n, 'il documento è com''era';
  assert coalesce(current_setting('stageplot.fonte', true), '') = '', 'le impostazioni locali sono azzerate';
  -- cronologia spenta = rifiuto con messaggio
  update public.mcp_impostazioni set valore = 0 where chiave = 'palco_storico';
  r := public.mcp_palco_scrivi_per(A, P1::uuid, null, l #>> '{scena,versione_scena}', jsonb_set(l #> '{scena,stato}', '{items,0,x}', '999'), null, null, 'chiave', null, true);
  assert r ->> 'errore' = 'cronologia_spenta', 'cronologia spenta: ' || r::text;
  r := public.mcp_palco_ripristina_per(A, P1::uuid, 1, null, true, '1', 'chiave', null, true);
  assert r ->> 'errore' = 'cronologia_spenta', 'ripristino a cronologia spenta: ' || r::text;
  update public.mcp_impostazioni set valore = 1 where chiave = 'palco_storico';
end $t$;

-- 9. RIPRISTINO
do $t$
declare A uuid := '00000000-0000-0000-0000-00000000000a'; B uuid := '00000000-0000-0000-0000-00000000000b'; KA text := 'spk_' || repeat('aaaa', 10); KS text := 'spk_' || repeat('bbbb', 10);
  P1 text := '30000000-0000-0000-0000-000000000001'; P4 text := '30000000-0000-0000-0000-000000000004';
  r jsonb; l jsonb; pre jsonb; punto bigint; dopo jsonb; n bigint;
begin
  -- il primo punto del progetto: lo stato di prima della prima scrittura (i1 a x=100, due scene, luogo «Sala Finta»)
  select h.id into punto from public.stageplot_palco_storico h where h.project_id = P1::uuid order by h.id limit 1;
  update public.stageplot_projects set data = jsonb_set(data, '{variants,0,state,scaletta,0,t}', '"brano nuovo"') where id = P1::uuid;   -- l'editor cambia la scaletta DOPO
  l := pg_temp.leggi(P1); pre := pg_temp.data(P1); n := pg_temp.n(P1);
  assert pre #>> '{variants,0,state,items,0,x}' = '2', 'i1 è a x=2 prima del ripristino';
  -- permesso, account, punto
  assert public.mcp_palco_ripristina(KS, P1::uuid, punto, null, false, l #>> '{scena,versione_scena}') ->> 'errore' = 'scrittura_palco_non_permessa', 'senza permesso';
  assert public.mcp_palco_ripristina(KA, P4::uuid, punto, null, false, 'x') ->> 'errore' = 'non_trovato', 'altro progetto (di B)';
  assert public.mcp_palco_ripristina_per(A, P1::uuid, 999999, null, false, l #>> '{scena,versione_scena}', 'chiave', null, true) ->> 'errore' = 'punto_non_trovato', 'punto che non c''è';
  assert public.mcp_palco_ripristina_per(B, P1::uuid, punto, null, false, 'x', 'chiave', null, true) ->> 'errore' = 'non_trovato', 'B non ripristina su A';
  -- il punto di un altro progetto non vale
  insert into public.stageplot_palco_storico (project_id, user_id, fonte, tipo, data, impronta, byte) values (P4::uuid, B, 'app', 'salvataggio', '{"_doc":1,"variants":[{"id":"V1","state":{"items":[{"id":"i1"}]}}]}', 'x', 10);
  assert public.mcp_palco_ripristina_per(A, P1::uuid, (select max(id) from public.stageplot_palco_storico where project_id = P4::uuid), null, false, l #>> '{scena,versione_scena}', 'chiave', null, true) ->> 'errore' = 'punto_non_trovato', 'il punto di B non è di A';
  -- versione vecchia = conflitto
  assert public.mcp_palco_ripristina(KA, P1::uuid, punto, null, false, 'aaaaaaaaaaaa') ->> 'errore' = 'conflitto', 'conflitto';
  -- una scena: V1 torna com'era (i1.x = 100), la scaletta resta QUELLA DI ADESSO
  r := public.mcp_palco_ripristina(KA, P1::uuid, punto, null, false, l #>> '{scena,versione_scena}');
  assert r ->> 'ok' = 'true', 'ripristino: ' || r::text;
  dopo := pg_temp.data(P1);
  assert dopo #>> '{variants,0,state,items,0,x}' = '100', 'i1 riportato a 100: ' || (dopo #> '{variants,0,state,items,0}')::text;
  assert dopo #>> '{variants,0,state,scaletta,0,t}' = 'brano nuovo' and dopo #>> '{variants,0,state,luogo}' = 'Altra Sala', 'campi del documento di ADESSO: ' || (dopo #> '{variants,0,state}')::text;
  assert dopo -> 'variants' -> 1 = pre -> 'variants' -> 1 and jsonb_array_length(dopo -> 'variants') = jsonb_array_length(pre -> 'variants'), 'le altre scene non cambiano';
  assert pg_temp.n(P1) = n + 1 and (select tipo || '/' || fonte from public.stageplot_palco_storico where project_id = P1::uuid order by id desc limit 1) = 'ripristino/chiave', 'prima nasce il punto «ripristino»';
  assert (select data from public.stageplot_palco_storico where project_id = P1::uuid order by id desc limit 1) = pre, 'il punto è lo stato di prima del ripristino (si annulla con un altro ripristino)';
  assert (select riassunto -> 'operazioni' ->> 0 from public.stageplot_palco_storico where project_id = P1::uuid order by id desc limit 1) = 'ripristino al punto ' || punto, 'riassunto';
  -- annullare il ripristino = un altro ripristino
  r := public.mcp_palco_ripristina(KA, P1::uuid, (select id from public.stageplot_palco_storico where project_id = P1::uuid order by id desc limit 1), null, false, pg_temp.ver(P1));
  assert r ->> 'ok' = 'true' and pg_temp.data(P1) #>> '{variants,0,state,items,0,x}' = '2', 'annullato: i1 torna a 2 (' || (pg_temp.data(P1) #>> '{variants,0,state,items,0,x}') || ')';
  -- scena chiusa: si rifiuta; scena non nel punto: si rifiuta
  assert public.mcp_palco_ripristina(KA, P1::uuid, punto, 'V2', false, pg_temp.ver(P1, 'V2')) ->> 'errore' = 'versione_chiusa', 'chiusa non si ripristina';
  assert public.mcp_palco_ripristina(KA, P1::uuid, punto, 'Valt1', false, 'x') ->> 'errore' = 'scena_non_nel_punto', 'nel punto la scena non c''era';
  -- TUTTO: richiede la versione del palco; le scene nate dopo il punto spariscono (lo dice), le chiuse restano
  r := public.mcp_palco_ripristina(KA, P1::uuid, punto, null, true, 'x');
  assert r ->> 'errore' = 'conflitto', 'tutto senza versione_palco giusta: ' || r::text;
  r := public.mcp_palco_ripristina(KA, P1::uuid, punto, null, true, public.palco_rev((select updated_at from public.stageplot_projects where id = P1::uuid)));
  assert r ->> 'ok' = 'true', 'tutto: ' || r::text;
  dopo := pg_temp.data(P1);
  assert r -> 'scene_tolte' @> '["Vnuova1","Valt1","Valt2"]'::jsonb and r -> 'scene_non_toccate' @> '["V2"]'::jsonb, 'tolte e non toccate: ' || r::text;
  assert (select array_agg(z ->> 'id' order by o) from jsonb_array_elements(dopo -> 'variants') with ordinality q(z, o)) = array['V1', 'V2'], 'restano V1 e V2 (la chiusa non si perde): ' || (dopo -> 'variants')::text;
  assert dopo #>> '{variants,0,state,items,0,x}' = '100', 'V1 com''era al punto';
  assert dopo #>> '{variants,1,state,status}' = 'approvato', 'V2 chiusa intatta';
  assert dopo #>> '{variants,1,state,items,0,x}' = '2', 'V2 chiusa: gli elementi NON tornano al punto (' || (dopo #>> '{variants,1,state,items,0,x}') || ')';
  -- un punto in cui V2 era ancora una BOZZA: oggi V2 è chiusa, quindi «tutto» non la riporta indietro
  insert into public.stageplot_palco_storico (project_id, user_id, fonte, tipo, data, impronta, byte)
    values (P1::uuid, A, 'app', 'salvataggio', jsonb_set(jsonb_set(pg_temp.data(P1), '{variants,1,state,items,0,x}', '999'), '{variants,1,state}', (pg_temp.data(P1) #> '{variants,1,state}') - 'status' || '{"items":[{"id":"i1","x":999}]}'::jsonb), 'zz1', 10);
  r := public.mcp_palco_ripristina(KA, P1::uuid, (select max(id) from public.stageplot_palco_storico where project_id = P1::uuid), null, true, public.palco_rev((select updated_at from public.stageplot_projects where id = P1::uuid)));
  assert r ->> 'ok' = 'true' and pg_temp.data(P1) #>> '{variants,1,state,items,0,x}' = '2' and pg_temp.data(P1) #>> '{variants,1,state,status}' = 'approvato', 'V2 chiusa oggi non torna bozza: ' || r::text;
  -- l'annullamento di «tutto» riporta le scene nate dopo (un altro ripristino)
  r := public.mcp_palco_ripristina(KA, P1::uuid, (select id from public.stageplot_palco_storico where project_id = P1::uuid and tipo = 'ripristino' order by id desc limit 1), null, true,
         public.palco_rev((select updated_at from public.stageplot_projects where id = P1::uuid)));
  assert r ->> 'ok' = 'true' and r -> 'scene_riportate' @> '["Vnuova1"]'::jsonb and jsonb_array_length(pg_temp.data(P1) -> 'variants') = 5, 'annullo di «tutto»: ' || r::text;
  -- una scena sparita torna come scena nuova in fondo
  update public.stageplot_projects set data = jsonb_set(data, '{variants}', (select jsonb_agg(z) from jsonb_array_elements(data -> 'variants') z where z ->> 'id' <> 'Vnuova1')) where id = P1::uuid;
  select id into punto from public.stageplot_palco_storico where project_id = P1::uuid and data -> 'variants' @> '[{"id":"Vnuova1"}]' order by id desc limit 1;
  assert punto is not null, 'ho un punto con Vnuova1';
  r := public.mcp_palco_ripristina_per(A, P1::uuid, punto, 'Vnuova1', false, null, 'chiave', null, true);
  assert r ->> 'ok' = 'true' and r -> 'scene_riportate' @> '["Vnuova1"]'::jsonb and exists (select 1 from jsonb_array_elements(pg_temp.data(P1) -> 'variants') z where z ->> 'id' = 'Vnuova1'), 'scena sparita ritorna: ' || r::text;
end $t$;

-- 10. OAUTH: il token vale solo con il permesso `palco` della SUA app; il permesso lo cambia solo la sessione normale
do $t$
declare A uuid := '00000000-0000-0000-0000-00000000000a'; P1 text := '30000000-0000-0000-0000-000000000001'; sess uuid := gen_random_uuid(); r jsonb; l jsonb;
begin
  insert into auth.sessions (id, user_id) values (sess, A);
  perform pg_temp.come(A::text, true, sess::text);
  assert public.mcp_utente_palco_leggi(P1::uuid, null) ->> 'errore' = 'scrittura_palco_non_permessa', 'lettura cruda OAuth senza `palco` = rifiuto';
  l := pg_temp.leggi(P1);
  r := public.mcp_utente_palco_scrivi(P1::uuid, null, l #>> '{scena,versione_scena}', jsonb_set(l #> '{scena,stato}', '{items,1,x}', '5'));
  assert r ->> 'errore' = 'scrittura_palco_non_permessa', 'OAuth senza `palco` = rifiuto: ' || r::text;
  assert public.mcp_utente_palco_ripristina(P1::uuid, 1, null, false, null) ->> 'errore' = 'scrittura_palco_non_permessa', 'ripristino OAuth senza `palco`';
  -- il token NON può darsi il permesso
  begin perform public.mcp_permessi_imposta('app-finta', p_palco => true); assert false, 'il token ha cambiato i permessi';
  exception when sqlstate 'PT403' then null; end;
  -- l'app (sessione normale) lo accende; `scrittura` resta spenta e `aggiunte` accesa
  perform pg_temp.come(A::text);
  r := public.mcp_permessi_imposta('app-finta', p_palco => true);
  assert r ->> 'ok' = 'true' and (r ->> 'palco')::boolean and not (r ->> 'scrittura')::boolean and (r ->> 'aggiunte')::boolean, 'permessi: ' || r::text;
  assert public.mcp_permessi_mie() #>> '{app,0,palco}' = 'true', 'permessi_mie porta palco';
  r := public.mcp_permessi_imposta('altra-app', true, null);   -- la chiamata con due soli argomenti resta valida (una sola firma)
  assert r ->> 'ok' = 'true' and r ->> 'palco' = 'false', 'palco spento di serie per un''app nuova: ' || r::text;
  perform pg_temp.come(A::text, true, sess::text);
  assert public.mcp_utente_palco_leggi(P1::uuid, null) ->> 'ok' = 'true' and not (public.mcp_utente_palco_leggi(P1::uuid, null)::text like '%SEGRETO_CONTATTO%'), 'lettura OAuth con `palco`';
  r := public.mcp_utente_palco_scrivi(P1::uuid, null, l #>> '{scena,versione_scena}', jsonb_set(l #> '{scena,stato}', '{items,1,x}', '5'), null, '{"scena":"V1","operazioni":["sposta i2"]}');
  assert r ->> 'ok' = 'true', 'OAuth con `palco`: ' || r::text;
  assert (select fonte || '/' || client from public.stageplot_palco_storico where project_id = P1::uuid order by id desc limit 1) = 'mcp/app-finta', 'punto: fonte mcp e client';
  -- un'altra app (senza il permesso) con lo stesso account non scrive
  update public.mcp_permessi set palco = false where client_id = 'app-finta';
  assert public.mcp_utente_palco_scrivi(P1::uuid, null, pg_temp.ver(P1), pg_temp.stato(P1)) ->> 'errore' = 'scrittura_palco_non_permessa', 'permesso tolto = rifiuto';
  -- sessione chiusa = niente
  delete from auth.sessions where id = sess;
  assert public.mcp_utente_palco_scrivi(P1::uuid, null, 'aaaaaaaaaaaa', '{"items":[]}') ->> 'errore' = 'sessione_chiusa', 'sessione chiusa';
  perform pg_temp.come(A::text);
  -- l'app senza token non può usare le funzioni OAuth
  assert public.mcp_utente_palco_leggi(P1::uuid, null) ->> 'errore' = 'solo_oauth', 'la sessione normale non passa da mcp_utente_palco_*';
end $t$;

-- 11. CHIAVE REVOCATA = rifiuto; permesso della chiave si cambia dall'app
do $t$
declare A uuid := '00000000-0000-0000-0000-00000000000a'; P1 text := '30000000-0000-0000-0000-000000000001'; KS text := 'spk_' || repeat('bbbb', 10); r jsonb; kid uuid;
begin
  perform pg_temp.come(A::text);
  select id into kid from public.mcp_chiavi where prefisso = 'spk_bbbb';
  r := public.mcp_chiave_permessi_imposta(kid, p_palco => true);
  assert r ->> 'ok' = 'true' and (r ->> 'palco')::boolean, 'chiave: ' || r::text;
  r := public.mcp_palco_scrivi(KS, P1::uuid, null, pg_temp.ver(P1), jsonb_set(pg_temp.stato(P1), '{items,1,x}', '6'));
  assert r ->> 'ok' = 'true', 'con il permesso acceso scrive: ' || r::text;
  update public.mcp_chiavi set revocata_il = now() where id = kid;
  assert public.mcp_palco_scrivi(KS, P1::uuid, null, pg_temp.ver(P1), pg_temp.stato(P1)) ->> 'errore' = 'chiave_non_valida', 'chiave revocata = rifiuto';
  assert public.mcp_palco_ripristina(KS, P1::uuid, 1) ->> 'errore' = 'chiave_non_valida', 'ripristino con chiave revocata = rifiuto';
  assert public.mcp_palco_leggi(KS, P1::uuid) ->> 'errore' = 'chiave_non_valida', 'lettura con chiave revocata = rifiuto';
  assert (select (e ->> 'palco')::boolean from jsonb_array_elements(public.mcp_chiavi_mie() -> 'chiavi') e where e ->> 'prefisso' = 'spk_bbbb') is true, 'chiavi_mie porta palco';
  assert public.mcp_permesso(A, null, KS, 'palco') = false, 'permesso di una chiave revocata = falso';
  assert public.mcp_permesso(A, null, 'spk_' || repeat('aaaa', 10), 'palco') = true and public.mcp_permesso(A, null, 'spk_' || repeat('aaaa', 10), 'scrittura') = false, 'i permessi sono indipendenti';
  assert public.mcp_permesso(A, 'app-mai-vista', null, 'palco') = false and public.mcp_permesso(A, 'app-mai-vista', null, 'aggiunte') = true and public.mcp_permesso(A, null, null, 'palco') = false
     and public.mcp_permesso(A, 'x', null, 'boh') = false, 'app senza riga: palco falso';
end $t$;

-- 12. POTATURA: il tetto per ACCOUNT non scende sotto gli ultimi 3 punti di ogni progetto (la 0127 ne teneva 1)
do $t$
declare C uuid := '00000000-0000-0000-0000-0000000000c1'; Q1 uuid := '30000000-0000-0000-0000-0000000000c1'; Q2 uuid := '30000000-0000-0000-0000-0000000000c2'; n integer;
begin
  insert into auth.users (id) values (C);
  insert into public.stageplot_projects (id, user_id, title, data) values (Q1, C, 'Cap1', '{}'), (Q2, C, 'Cap2', '{}');
  insert into public.stageplot_palco_storico (project_id, user_id, quando, fonte, tipo, data, impronta, byte)
    select q, C, now() - g * interval '1 hour', 'app', 'salvataggio', '{}', md5(q::text || g), 20000000 from generate_series(1, 5) g, unnest(array[Q1, Q2]) q;
  assert (select sum(byte) from public.stageplot_palco_storico where user_id = C) = 200000000, 'dieci punti da 20 MB';
  n := public.palco_storico_pota_account(C);
  assert n = 4, 'tolti i 4 punti non protetti (2 per progetto): ' || n;
  assert (select count(*) from public.stageplot_palco_storico where project_id = Q1) = 3 and (select count(*) from public.stageplot_palco_storico where project_id = Q2) = 3, 'restano gli ultimi 3 di OGNI progetto';
  assert (select min(id) from public.stageplot_palco_storico where project_id = Q1) = (select id from public.stageplot_palco_storico where project_id = Q1 order by id desc offset 2 limit 1), 'sono i 3 più recenti';
  assert public.palco_storico_pota_account(C) = 0, 'idempotente: gli ultimi 3 non si toccano nemmeno sopra il tetto';
  -- e la potatura del progetto, con punti vecchi di mesi, tiene gli ultimi 3
  alter table public.stageplot_palco_storico disable trigger palco_storico_immutabile;
  update public.stageplot_palco_storico set quando = now() - interval '90 days' where project_id = Q1;
  alter table public.stageplot_palco_storico enable trigger palco_storico_immutabile;
  assert public.palco_storico_pota_progetto(Q1) = 0 and (select count(*) from public.stageplot_palco_storico where project_id = Q1) = 3, 'ultimi 3 anche oltre i 30 giorni';
end $t$;

-- 13. PERMESSI DELLE FUNZIONI e CANCELLO
do $t$
declare v text[];
begin
  assert not has_function_privilege('anon', 'public.mcp_palco_scrivi_per(uuid, uuid, text, text, jsonb, jsonb, jsonb, text, text, boolean)', 'execute'), 'anon non chiama la funzione interna';
  assert not has_function_privilege('authenticated', 'public.mcp_palco_scrivi_per(uuid, uuid, text, text, jsonb, jsonb, jsonb, text, text, boolean)', 'execute'), 'authenticated non chiama la funzione interna (p_uid)';
  assert not has_function_privilege('authenticated', 'public.mcp_palco_ripristina_per(uuid, uuid, bigint, text, boolean, text, text, text, boolean)', 'execute'), 'idem il ripristino interno';
  assert not has_function_privilege('authenticated', 'public.mcp_palco_leggi_per(uuid, uuid, text, boolean)', 'execute'), 'idem la lettura interna';
  assert not has_function_privilege('authenticated', 'public.palco_quota_scrittura(uuid)', 'execute'), 'la quota non si chiama dall''API';
  assert not has_function_privilege('authenticated', 'public.palco_spazio_ok(uuid, bigint)', 'execute'), 'il controllo dello spazio non si chiama dall''API';
  assert pg_get_functiondef('public.palco_storico_pota()'::regprocedure) like '%having count(*) > 3)%', 'la potatura notturna salta gli account già a 3 punti per progetto';
  assert has_function_privilege('anon', 'public.mcp_palco_scrivi(text, uuid, text, text, jsonb, jsonb, jsonb)', 'execute'), 'con la chiave spk_ la porta c''è';
  assert has_function_privilege('authenticated', 'public.mcp_utente_palco_scrivi(uuid, text, text, jsonb, jsonb, jsonb)', 'execute')
     and not has_function_privilege('anon', 'public.mcp_utente_palco_scrivi(uuid, text, text, jsonb, jsonb, jsonb)', 'execute'), 'OAuth: solo authenticated';
  assert has_function_privilege('authenticated', 'public.mcp_permessi_imposta(text, boolean, boolean, boolean, boolean)', 'execute')
     and not has_function_privilege('anon', 'public.mcp_permessi_imposta(text, boolean, boolean, boolean, boolean)', 'execute'), 'permessi: solo l''app';
  v := sicurezza.oauth_ammessi();
  assert v @> array['POST /rpc/mcp_utente_palco_leggi', 'POST /rpc/mcp_utente_palco_scrivi', 'POST /rpc/mcp_utente_palco_ripristina']::text[], 'le tre voci del cancello: ' || v::text;
  assert not v @> array['POST /rpc/mcp_palco_scrivi']::text[] and not v @> array['POST /rpc/mcp_permessi_imposta']::text[], 'né la chiave né i permessi nel cancello OAuth';
  assert not has_table_privilege('authenticated', 'public.mcp_palco_uso', 'select') and not has_table_privilege('anon', 'public.mcp_palco_uso', 'insert'), 'mcp_palco_uso chiusa';
  assert (select relrowsecurity from pg_class where oid = 'public.mcp_palco_uso'::regclass), 'RLS accesa';
  assert exists (select 1 from pg_policies where tablename = 'mcp_palco_uso' and policyname = 'o3_oauth_nega' and permissive = 'RESTRICTIVE'), 'policy o3_oauth_nega';
  assert (select count(*) from pg_proc where proname in ('mcp_permessi_imposta', 'mcp_chiave_permessi_imposta', 'mcp_chiave_crea') and pronamespace = 'public'::regnamespace) = 3, 'una sola firma per funzione';
end $t$;

-- 14. IL DOCUMENTO SCRITTO SI RILEGGE: nessun elemento perso, id intatti
do $t$
declare A uuid := '00000000-0000-0000-0000-00000000000a'; P1 text := '30000000-0000-0000-0000-000000000001'; l jsonb; st jsonb; r jsonb;
begin
  perform pg_temp.come(A::text);
  l := pg_temp.leggi(P1); st := l #> '{scena,stato}';
  st := jsonb_set(st, '{items}', (st -> 'items') || '[{"id":"i3","type":"chair","x":300,"y":100,"label":"Nuovo"}]'::jsonb);
  r := public.mcp_palco_scrivi_per(A, P1::uuid, null, l #>> '{scena,versione_scena}', st, null, null, 'chiave', null, true);
  assert r ->> 'ok' = 'true', 'aggiunta: ' || r::text;
  l := pg_temp.leggi(P1);
  assert (select string_agg(z ->> 'id', ',' order by o) from jsonb_array_elements(l #> '{scena,stato,items}') with ordinality q(z, o)) = 'i1,i2,i3', 'id intatti e nuovo presente';
  assert l #>> '{scena,stato,items,2,label}' = 'Nuovo', 'campo del nuovo elemento';
  st := jsonb_set(l #> '{scena,stato}', '{items}', (select jsonb_agg(z) from jsonb_array_elements(l #> '{scena,stato,items}') z where z ->> 'id' <> 'i2'));
  r := public.mcp_palco_scrivi_per(A, P1::uuid, null, l #>> '{scena,versione_scena}', st, null, null, 'chiave', null, true);
  assert r ->> 'ok' = 'true' and (select count(*) from jsonb_array_elements(pg_temp.data(P1) #> '{variants,0,state,items}')) = 2, 'tolto i2: ' || r::text;
  assert (select title from public.stageplot_projects where id = P1::uuid) = 'Alfa' and pg_temp.data(P1) ->> '_doc' = '1', 'titolo e _doc intatti';
end $t$;
