-- Prove di Q7. Ogni istruzione di primo livello è una transazione a sé (come le richieste vere): `updated_at` può differire da `created_at` solo così. Dati INVENTATI.
create function pg_temp.chk(c boolean, m text) returns void language plpgsql as $$ begin if c is not true then raise exception 'PROVA FALLITA: %', m; end if; end $$;
create function pg_temp.come(u text, oauth boolean default false) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', u, false);
  perform set_config('request.jwt.claims', case when oauth then json_build_object('sub', u, 'client_id', 'app-finta', 'session_id', '00000000-0000-4000-8000-0000000000aa')::text else json_build_object('sub', u)::text end, false);
end $$;
create function pg_temp.k(n text) returns text language sql as $$ select 'spk_' || repeat(n, 16) $$;

insert into auth.users (id) values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');
insert into public.mcp_abilitati (user_id) select id from auth.users;
insert into public.mcp_chiavi (id, user_id, impronta) values
  ('c0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', encode(sha256(convert_to(pg_temp.k('aa11'), 'utf8')), 'hex')),
  ('c0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', encode(sha256(convert_to(pg_temp.k('bb22'), 'utf8')), 'hex')),
  ('c0000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000a', encode(sha256(convert_to(pg_temp.k('cc33'), 'utf8')), 'hex'));
insert into auth.sessions (id, user_id) values ('00000000-0000-4000-8000-0000000000aa', '00000000-0000-0000-0000-00000000000a');
create function pg_temp.doc() returns jsonb language sql as $$ select '{"_doc":1,"_v":5,"variants":[{"id":"V1","name":"Scena 1","state":{"_v":5,"items":[]}}]}'::jsonb $$;

-- 0. il segno di origine: lo mette solo mcp_crea_per; l'API non lo falsifica (né in inserimento né in modifica, né dall'editor né con la service role)
select public.mcp_crea_per('00000000-0000-0000-0000-00000000000a', 'Bozza uno', pg_temp.doc()) as r \gset p1_
select pg_temp.chk((:'p1_r'::jsonb ->> 'ok')::boolean, 'crea: ' || :'p1_r');
select (:'p1_r'::jsonb ->> 'id') as p1 \gset
select pg_temp.chk((select creato_da_mcp and updated_at = created_at from public.stageplot_projects where id = :'p1'), 'creato dal connettore e intatto');

set role authenticated;
insert into public.stageplot_projects (id, user_id, title, data, creato_da_mcp) values ('10000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-00000000000a', 'Fatto a mano', pg_temp.doc(), true);
reset role;
select pg_temp.chk(not (select creato_da_mcp from public.stageplot_projects where id = '10000000-0000-0000-0000-0000000000e1'), 'authenticated: il valore true in inserimento è forzato a false');
set role service_role;
insert into public.stageplot_projects (id, user_id, title, data, creato_da_mcp) values ('10000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-00000000000a', 'Fatto da una funzione', pg_temp.doc(), true);
reset role;
select pg_temp.chk(not (select creato_da_mcp from public.stageplot_projects where id = '10000000-0000-0000-0000-0000000000e2'), 'service_role: false anche per lei');
set role authenticated;
update public.stageplot_projects set creato_da_mcp = true where id = '10000000-0000-0000-0000-0000000000e1';
reset role;
select pg_temp.chk(not (select creato_da_mcp from public.stageplot_projects where id = '10000000-0000-0000-0000-0000000000e1'), 'in modifica non diventa true');
select public.mcp_crea_per('00000000-0000-0000-0000-00000000000a', 'Bozza segno', pg_temp.doc()) ->> 'id' as px \gset
update public.stageplot_projects set creato_da_mcp = false where id = :'px';
select pg_temp.chk((select creato_da_mcp from public.stageplot_projects where id = :'px'), 'nemmeno un amministratore lo toglie dopo la creazione (il segno resta)');

-- 1. il titolare crea e cestina: nel Cestino, non cancellato; il secondo colpo è sicuro
select public.mcp_cestina_progetto(pg_temp.k('aa11'), :'p1') as r \gset c1_
select pg_temp.chk((:'c1_r'::jsonb ->> 'ok')::boolean and (:'c1_r'::jsonb ->> 'gia_nel_cestino')::boolean is false and :'c1_r'::jsonb ->> 'titolo' = 'Bozza uno', 'cestina: ' || :'c1_r');
select pg_temp.chk((select deleted_at is not null from public.stageplot_projects where id = :'p1'), 'deleted_at scritto');
select pg_temp.chk(exists (select 1 from public.stageplot_projects where id = :'p1'), 'la riga ESISTE ancora: niente cancellazione definitiva');
select count(*) as n0 from public.stageplot_projects \gset
select public.mcp_cestina_progetto(pg_temp.k('aa11'), :'p1') as r \gset c2_
select pg_temp.chk((:'c2_r'::jsonb ->> 'ok')::boolean and (:'c2_r'::jsonb ->> 'gia_nel_cestino')::boolean, 'idempotente: ' || :'c2_r');
select pg_temp.chk((select count(*) from public.stageplot_projects) = :n0, 'nessuna riga in meno');
-- ripristino dal Cestino dell'editor (come il bottone: deleted_at = null)
update public.stageplot_projects set deleted_at = null where id = :'p1';
select pg_temp.chk((select deleted_at is null from public.stageplot_projects where id = :'p1'), 'ripristino');

-- 2. un altro account: stessa risposta di un id che non esiste (nessun oracolo)
select public.mcp_cestina_progetto(pg_temp.k('bb22'), :'p1') as r \gset b_
select pg_temp.chk(:'b_r'::jsonb ->> 'errore' = 'non_trovato', 'B: ' || :'b_r');
select pg_temp.chk(public.mcp_cestina_progetto(pg_temp.k('bb22'), gen_random_uuid()) ->> 'errore' = 'non_trovato', 'id inesistente = stessa risposta');
select pg_temp.chk((select deleted_at is null from public.stageplot_projects where id = :'p1'), 'il progetto di A è intatto');

-- 3. progetto fatto nell'editor: rifiutato; se è già nel Cestino, per lo strumento non esiste
select pg_temp.chk(public.mcp_cestina_progetto(pg_temp.k('aa11'), '10000000-0000-0000-0000-0000000000e1') ->> 'errore' = 'creato_nell_editor', 'editor');
update public.stageplot_projects set deleted_at = now() where id = '10000000-0000-0000-0000-0000000000e1';
select pg_temp.chk(public.mcp_cestina_progetto(pg_temp.k('aa11'), '10000000-0000-0000-0000-0000000000e1') ->> 'errore' = 'non_trovato', 'editor e già nel Cestino = non esiste');

-- 4. toccato dall'editor: ogni salvataggio (titolo, dati, blocco, link di condivisione) porta updated_at oltre created_at
select public.mcp_crea_per('00000000-0000-0000-0000-00000000000a', 'Bozza due', pg_temp.doc()) ->> 'id' as p2 \gset
select public.mcp_crea_per('00000000-0000-0000-0000-00000000000a', 'Bozza tre', pg_temp.doc()) ->> 'id' as p3 \gset
select public.mcp_crea_per('00000000-0000-0000-0000-00000000000a', 'Bozza quattro', pg_temp.doc()) ->> 'id' as p4 \gset
select public.mcp_crea_per('00000000-0000-0000-0000-00000000000a', 'Bozza cinque', pg_temp.doc()) ->> 'id' as p5 \gset
select pg_sleep(0.05);
set role authenticated;
update public.stageplot_projects set title = 'Rinominata' where id = :'p2';
update public.stageplot_projects set data = data || '{"ritocco":1}' where id = :'p3';
update public.stageplot_projects set is_locked = true where id = :'p4';
update public.stageplot_projects set share_token = 'tok-finto-1' where id = :'p5';
reset role;
select pg_temp.chk(public.mcp_cestina_progetto(pg_temp.k('aa11'), :'p2') ->> 'errore' = 'modificato_nell_editor', 'titolo cambiato');
select pg_temp.chk(public.mcp_cestina_progetto(pg_temp.k('aa11'), :'p3') ->> 'errore' = 'modificato_nell_editor', 'dati cambiati');
select pg_temp.chk(public.mcp_cestina_progetto(pg_temp.k('aa11'), :'p4') ->> 'errore' = 'modificato_nell_editor', 'bloccato');
select pg_temp.chk(public.mcp_cestina_progetto(pg_temp.k('aa11'), :'p5') ->> 'errore' = 'modificato_nell_editor', 'condiviso');
select pg_temp.chk((select count(*) from public.stageplot_projects where id in (:'p2', :'p3', :'p4', :'p5') and deleted_at is not null) = 0, 'nessuno dei quattro è stato cestinato');
-- un salvataggio che non cambia nulla è comunque un salvataggio dell'editor (updated_at si muove sempre)
select public.mcp_crea_per('00000000-0000-0000-0000-00000000000a', 'Bozza sei', pg_temp.doc()) ->> 'id' as p6 \gset
select pg_sleep(0.05);
set role authenticated; update public.stageplot_projects set title = title where id = :'p6'; reset role;
select pg_temp.chk(public.mcp_cestina_progetto(pg_temp.k('aa11'), :'p6') ->> 'errore' = 'modificato_nell_editor', 'salvataggio senza cambiamenti');

-- 4b. difesa in profondità: anche se un blocco o un link di condivisione arrivassero senza muovere updated_at (trigger spento), lo strumento rifiuta lo stesso
select public.mcp_crea_per('00000000-0000-0000-0000-00000000000a', 'Bozza blocco', pg_temp.doc()) ->> 'id' as pb \gset
select public.mcp_crea_per('00000000-0000-0000-0000-00000000000a', 'Bozza link', pg_temp.doc()) ->> 'id' as pl \gset
alter table public.stageplot_projects disable trigger stageplot_projects_touch;
update public.stageplot_projects set is_locked = true where id = :'pb';
update public.stageplot_projects set share_token = 'tok-finto-2' where id = :'pl';
alter table public.stageplot_projects enable trigger stageplot_projects_touch;
select pg_temp.chk((select updated_at = created_at from public.stageplot_projects where id = :'pb'), 'premessa: updated_at fermo');
select pg_temp.chk(public.mcp_cestina_progetto(pg_temp.k('aa11'), :'pb') ->> 'errore' = 'modificato_nell_editor', 'bloccato senza updated_at mosso');
select pg_temp.chk(public.mcp_cestina_progetto(pg_temp.k('aa11'), :'pl') ->> 'errore' = 'modificato_nell_editor', 'condiviso senza updated_at mosso');

-- 4c. lavoro umano che NON muove updated_at: scheda scritta dall'app, reparti, contatti, richieste, biglietti, consulenza, Orchestre → `lavoro_nell_app`; il riempimento automatico no
select public.mcp_crea_per('00000000-0000-0000-0000-00000000000a', 'Bozza riempita', pg_temp.doc()) ->> 'id' as pf \gset
insert into public.stageplot_scheda_storico (project_id, fonte, tipo) values (:'pf', 'app', 'riempimento'), (:'pf', 'mcp', 'nota'), (:'pf', 'chiave', 'scrittura');
select pg_temp.chk((select updated_at = created_at from public.stageplot_projects where id = :'pf'), 'premessa: la scheda non muove la riga del progetto');
select pg_temp.chk((public.mcp_cestina_progetto(pg_temp.k('aa11'), :'pf') ->> 'ok')::boolean, 'riempimento automatico e scritture del connettore NON bloccano il Cestino');
select public.mcp_crea_per('00000000-0000-0000-0000-00000000000a', 'Bozza scheda app', pg_temp.doc()) ->> 'id' as ps \gset
insert into public.stageplot_scheda_storico (project_id, fonte, tipo) values (:'ps', 'app', 'riempimento'), (:'ps', 'app', 'scrittura');
select pg_temp.chk(public.mcp_cestina_progetto(pg_temp.k('aa11'), :'ps') ->> 'errore' = 'lavoro_nell_app', 'scheda scritta dall''app');
select public.mcp_crea_per('00000000-0000-0000-0000-00000000000a', 'Bozza ripristino app', pg_temp.doc()) ->> 'id' as pn \gset
insert into public.stageplot_scheda_storico (project_id, fonte, tipo) values (:'pn', 'app', 'ripristino');
select pg_temp.chk(public.mcp_cestina_progetto(pg_temp.k('aa11'), :'pn') ->> 'errore' = 'lavoro_nell_app', 'ripristino della scheda dall''app');
select public.mcp_crea_per('00000000-0000-0000-0000-00000000000a', 'Bozza reparti', pg_temp.doc()) ->> 'id' as pd \gset
insert into public.stageplot_dept_assign (project_id) values (:'pd');
select pg_temp.chk(public.mcp_cestina_progetto(pg_temp.k('aa11'), :'pd') ->> 'errore' = 'lavoro_nell_app', 'reparti');
select public.mcp_crea_per('00000000-0000-0000-0000-00000000000a', 'Bozza contatti', pg_temp.doc()) ->> 'id' as pt \gset
insert into public.stageplot_item_contacts (project_id, item_id) values (:'pt', 'i1');
select pg_temp.chk(public.mcp_cestina_progetto(pg_temp.k('aa11'), :'pt') ->> 'errore' = 'lavoro_nell_app', 'contatti');
select public.mcp_crea_per('00000000-0000-0000-0000-00000000000a', 'Bozza richieste', pg_temp.doc()) ->> 'id' as pq2 \gset
insert into public.sp_requests (project_id) values (:'pq2');
select pg_temp.chk(public.mcp_cestina_progetto(pg_temp.k('aa11'), :'pq2') ->> 'errore' = 'lavoro_nell_app', 'richieste di setup');
select public.mcp_crea_per('00000000-0000-0000-0000-00000000000a', 'Bozza biglietti', pg_temp.doc()) ->> 'id' as pg \gset
insert into public.bgl_eventi (project_id) values (:'pg');
select pg_temp.chk(public.mcp_cestina_progetto(pg_temp.k('aa11'), :'pg') ->> 'errore' = 'lavoro_nell_app', 'biglietteria');
select public.mcp_crea_per('00000000-0000-0000-0000-00000000000a', 'Bozza consulenza due', pg_temp.doc()) ->> 'id' as pk \gset
insert into public.consultation_requests (project_id) values (:'pk');
select pg_temp.chk(public.mcp_cestina_progetto(pg_temp.k('aa11'), :'pk') ->> 'errore' = 'lavoro_nell_app', 'consulenza');
select public.mcp_crea_per('00000000-0000-0000-0000-00000000000a', 'Bozza orchestre', pg_temp.doc()) ->> 'id' as po \gset
insert into public.orc_stageplot_links (project_id) values (:'po');
select pg_temp.chk(public.mcp_cestina_progetto(pg_temp.k('aa11'), :'po') ->> 'errore' = 'lavoro_nell_app', 'Orchestre');
select pg_temp.chk((select count(*) from public.stageplot_projects where id in (:'ps', :'pn', :'pd', :'pt', :'pq2', :'pg', :'pk', :'po') and deleted_at is not null) = 0, 'nessuno degli otto cestinato');

-- 5. le 24 ore: a 25 ore rifiutato (anche se intatto), a 23 ore va
select public.mcp_crea_per('00000000-0000-0000-0000-00000000000a', 'Bozza vecchia', pg_temp.doc()) ->> 'id' as pv \gset
select public.mcp_crea_per('00000000-0000-0000-0000-00000000000a', 'Bozza quasi', pg_temp.doc()) ->> 'id' as pq \gset
alter table public.stageplot_projects disable trigger stageplot_projects_touch;
update public.stageplot_projects set created_at = now() - interval '25 hours', updated_at = now() - interval '25 hours' where id = :'pv';
update public.stageplot_projects set created_at = now() - interval '23 hours', updated_at = now() - interval '23 hours' where id = :'pq';
alter table public.stageplot_projects enable trigger stageplot_projects_touch;
select pg_temp.chk(public.mcp_cestina_progetto(pg_temp.k('aa11'), :'pv') ->> 'errore' = 'oltre_24_ore', '25 ore');
select pg_temp.chk((select deleted_at is null from public.stageplot_projects where id = :'pv'), '25 ore: non cestinato');
select pg_temp.chk((public.mcp_cestina_progetto(pg_temp.k('aa11'), :'pq') ->> 'ok')::boolean, '23 ore va');

-- 6. consulenza attiva: la guardia solleva 23503 → errore chiaro, nulla cestinato
select public.mcp_crea_per('00000000-0000-0000-0000-00000000000a', 'Bozza consulenza', pg_temp.doc()) ->> 'id' as pc \gset
insert into public.finta_consulenza values (:'pc');
select pg_temp.chk(public.mcp_cestina_progetto(pg_temp.k('aa11'), :'pc') ->> 'errore' = 'consulenza_attiva', 'consulenza attiva');
select pg_temp.chk((select deleted_at is null from public.stageplot_projects where id = :'pc'), 'consulenza: non cestinato');

-- 7. chiave revocata o scaduta: rifiutata, nulla cestinato
select public.mcp_crea_per('00000000-0000-0000-0000-00000000000a', 'Bozza revoca', pg_temp.doc()) ->> 'id' as pr \gset
update public.mcp_chiavi set revocata_il = now() where id = 'c0000000-0000-0000-0000-00000000000c';
select pg_temp.chk(public.mcp_cestina_progetto(pg_temp.k('cc33'), :'pr') ->> 'errore' = 'chiave_non_valida', 'chiave revocata');
select pg_temp.chk(public.mcp_cestina_progetto('spk_sbagliata_sbagliata_sbagliata', :'pr') ->> 'errore' = 'chiave_non_valida', 'chiave sconosciuta');
select pg_temp.chk((select deleted_at is null from public.stageplot_projects where id = :'pr'), 'revoca: non cestinato');

-- 8. il token OAuth: la sua RPC, stesse regole; la sessione normale no; l'account bloccato no
select pg_temp.come('00000000-0000-0000-0000-00000000000b', true);
select pg_temp.chk(public.mcp_utente_cestina_progetto(:'pr') ->> 'errore' in ('sessione_chiusa', 'non_trovato'), 'token di B: sessione non sua o progetto non suo');
select pg_temp.come('00000000-0000-0000-0000-00000000000a');
select pg_temp.chk(public.mcp_utente_cestina_progetto(:'pr') ->> 'errore' = 'solo_oauth', 'sessione normale');
select pg_temp.come('00000000-0000-0000-0000-00000000000a', true);
select pg_temp.chk(public.mcp_utente_cestina_progetto(gen_random_uuid()) ->> 'errore' = 'non_trovato', 'token di A, id inesistente');
select pg_temp.chk((public.mcp_utente_cestina_progetto(:'pr') ->> 'ok')::boolean, 'token di A: il suo progetto va nel Cestino');
select pg_temp.chk((select deleted_at is not null from public.stageplot_projects where id = :'pr'), 'cestinato col token');
insert into public.mcp_bloccati (user_id) values ('00000000-0000-0000-0000-00000000000a');
select pg_temp.chk(public.mcp_utente_cestina_progetto(:'p1') ->> 'errore' = 'bloccato', 'account bloccato');
delete from public.mcp_bloccati;

-- 9. quote: ogni chiamata si conta, anche se fallisce; oltre 60 al minuto = troppe_richieste (e nulla si cestina)
select public.mcp_crea_per('00000000-0000-0000-0000-00000000000a', 'Bozza quote', pg_temp.doc()) ->> 'id' as pz \gset
do $t$ declare r jsonb; i int; begin
  for i in 1..70 loop r := public.mcp_cestina_progetto(repeat('spk_', 1) || repeat('bb22', 16), gen_random_uuid()); exit when r ->> 'errore' = 'troppe_richieste'; end loop;
  assert r ->> 'errore' = 'troppe_richieste', 'quota: ' || r::text;
end $t$;
select pg_temp.chk((select deleted_at is null from public.stageplot_projects where id = :'pz'), 'quote: nulla cestinato');

-- 10. permessi e cancello
select pg_temp.chk(not has_function_privilege('anon', 'public.mcp_cestina_per(uuid, uuid)', 'execute') and not has_function_privilege('authenticated', 'public.mcp_cestina_per(uuid, uuid)', 'execute'), 'il corpo unico non è eseguibile da anon né authenticated');
select pg_temp.chk(has_function_privilege('anon', 'public.mcp_cestina_progetto(text, uuid)', 'execute') and not has_function_privilege('anon', 'public.mcp_utente_cestina_progetto(uuid)', 'execute'), 'chiave: anon; token: solo authenticated');
select pg_temp.chk('POST /rpc/mcp_utente_cestina_progetto' = any (sicurezza.oauth_ammessi()) and 'POST /rpc/mcp_utente_abilitato' = any (sicurezza.oauth_ammessi()), 'cancello OAuth: voce aggiunta, le altre restano');
select 'CESTINA_PROVE_FINITE' as fine;
