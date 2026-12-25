-- Prove di sic_11 «spazio contato ovunque» (migrazione 0133). Una transazione, poi rollback: non lascia nulla. Dati INVENTATI.
-- Ogni caso «rifiutato» è uno che PRIMA della migrazione passava.
begin;
create function pg_temp.rifiuta(q text, atteso text default '54000') returns text language plpgsql as $$
begin execute q; return 'PASSATO';
exception when others then if sqlstate = atteso then return 'RIFIUTATO'; else return 'ALTRO ' || sqlstate || ' ' || sqlerrm; end if; end $$;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'a1@example.invalid'), ('00000000-0000-0000-0000-0000000000a2', 'a2@example.invalid');

do $t$
declare a uuid := '00000000-0000-0000-0000-0000000000a1'; b uuid := '00000000-0000-0000-0000-0000000000a2'; r text; n bigint; p uuid; q uuid;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);

  -- 1. rubrica: 80 MB di note (oggi: accettato, contatore a 0) → rifiutato; una nota normale passa. Il trigger vale per OGNI ruolo: si prova con quello del banco
  r := pg_temp.rifiuta(format($q$insert into public.stageplot_contacts (user_id, name, note) values (%L, 'x', repeat('n', 80*1024*1024))$q$, a));
  assert r = 'RIFIUTATO', '1a rubrica 80 MB: ' || r;
  r := pg_temp.rifiuta(format($q$insert into public.stageplot_contacts (user_id, name, note) values (%L, 'x', repeat('n', 6000))$q$, a));
  assert r = 'PASSATO', '1b nota normale: ' || r;
  -- 1c. e non si aggira con UPDATE
  r := pg_temp.rifiuta(format($q$update public.stageplot_contacts set note = repeat('n', 5*1024*1024) where user_id = %L$q$, a));
  assert r = 'RIFIUTATO', '1c update: ' || r;
  -- 1d. 5000 contatti al massimo
  insert into public.stageplot_contacts (user_id, name) select a, 'c' || g from generate_series(1, 4999) g;   -- con quello di 1b sono 5000
  r := pg_temp.rifiuta(format($q$insert into public.stageplot_contacts (user_id, name) values (%L, 'uno di troppo')$q$, a));
  assert r = 'RIFIUTATO', '1d 5001° contatto: ' || r;

  -- 3. segnalazioni: istantanea da 1 MB (oggi accettata dal DB) → rifiutata; 200 KB passa
  r := pg_temp.rifiuta($q$insert into public.feedback (message, project_snapshot) values ('prova', jsonb_build_object('x', repeat('a', 1536*1024)))$q$);
  assert r = 'RIFIUTATO', '3a istantanea da 1,5 MB: ' || r;
  r := pg_temp.rifiuta($q$insert into public.feedback (message, project_snapshot) values ('prova', jsonb_build_object('x', repeat('a', 200*1024)))$q$);
  assert r = 'PASSATO', '3b istantanea 200 KB: ' || r;
  --     retention: SPENTA di serie (valore 0): nemmeno una segnalazione vecchissima viene toccata
  assert (select valore from public.mcp_impostazioni where chiave = 'feedback_snapshot_giorni') = 0, '3c di serie deve essere 0 (spenta)';
  insert into public.feedback (message, project_snapshot, tech_context, created_at) values ('vecchia', '{"x":1}', '{"y":2}', now() - interval '400 days');
  insert into public.feedback (message, project_snapshot, tech_context, created_at) values ('recente', '{"x":1}', '{"y":2}', now() - interval '3 days');
  insert into public.feedback (message, hint, project_snapshot, tech_context, created_at) values ('elemento', 'elemento', '{"x":1}', '{"elemento_json":1}', now() - interval '400 days');
  perform public.stageplot_purge_expired();
  assert (select project_snapshot is not null and tech_context <> '{}'::jsonb from public.feedback where message = 'vecchia'), '3d purga spenta: la vecchia non va toccata';
  --     accesa a 90 giorni: la vecchia perde istantanea e contesto (la riga resta), la recente e l'«elemento» no
  update public.mcp_impostazioni set valore = 90 where chiave = 'feedback_snapshot_giorni';
  perform public.stageplot_purge_expired();
  assert (select project_snapshot is null and tech_context = '{}'::jsonb from public.feedback where message = 'vecchia'), '3e vecchia non azzerata';
  assert (select project_snapshot is not null from public.feedback where message = 'recente'), '3f recente azzerata';
  assert (select tech_context = '{"elemento_json":1}'::jsonb and project_snapshot is not null from public.feedback where message = 'elemento'), '3g un «elemento» non si tocca mai';
  assert (select count(*) from public.feedback where message = 'vecchia') = 1, '3h la riga deve restare';
  update public.mcp_impostazioni set valore = 0 where chiave = 'feedback_snapshot_giorni';

  -- il tetto vero è 30 MB (0147): qui servono 40 MB di cronologia per un account, quindi si alza a 300 MB SOLO in questa sessione di prova (la prova è sul contatore, non sul tetto)
  create or replace function public.stageplot_spazio_tetto() returns bigint language sql immutable set search_path = '' as $f$ select (300::bigint * 1024 * 1024) $f$;
  -- 2. cronologia del palco: 8 progetti da ~5 MB ridotti a {} → la cronologia pesa 38 MB (oggi contatore 0), ora è nel contatore
  for i in 1..8 loop
    insert into public.stageplot_projects (user_id, title, data) values (b, 'p' || i, '{}') returning id into p;
    insert into public.stageplot_palco_storico (project_id, user_id, fonte, tipo, data, impronta, byte)
      select p, b, 'app', 'salvataggio', d, md5(d::text), octet_length(d::text) from (select jsonb_build_object('k', repeat('z', 5*1024*1024 - 10)) as d) s;
  end loop;
  select bytes into n from public.stageplot_spazio where user_id = b;
  assert n = (select sum(byte) from public.stageplot_palco_storico where user_id = b) + 8 * 2, '2a contatore ≠ cronologia: ' || n;
  assert n > 40 * 1024 * 1024 - 1, '2b contatore troppo basso: ' || n;
  --     il ricalcolo (manutenzione) dà lo stesso numero
  perform public.stageplot_spazio_ricalcola();
  assert (select bytes from public.stageplot_spazio where user_id = b) = n, '2c ricalcolo diverso';
  --     cancellare i punti libera i byte; cancellare il progetto libera progetto E cronologia (cascata)
  delete from public.stageplot_palco_storico where project_id = p;
  delete from public.stageplot_projects where user_id = b;
  assert (select bytes from public.stageplot_spazio where user_id = b) = 0, '2d dopo la cancellazione: ' || (select bytes from public.stageplot_spazio where user_id = b);

  -- 2e. FLUSSO VERO con `palco_storico` acceso e il tetto abbassato (1000 byte, solo in questa sessione): il trigger della 0127 scrive i punti, il contatore li conta
  update public.mcp_impostazioni set valore = 1 where chiave = 'palco_storico';
  create or replace function public.stageplot_spazio_tetto() returns bigint language sql immutable set search_path = '' as $f$ select 1000::bigint $f$;
  insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a3', 'a3@example.invalid');
  insert into public.stageplot_projects (user_id, title, data) values ('00000000-0000-0000-0000-0000000000a3', 'q', jsonb_build_object('k', repeat('1', 500))) returning id into q;   -- ~510 byte
  perform set_config('stageplot.fonte', 'mcp', true);    -- dall'agente: SEMPRE un punto (dall'editor solo ogni 10 minuti)
  update public.stageplot_projects set data = jsonb_build_object('k', repeat('2', 100)) where id = q;           -- il punto di PRIMA (~510 byte) entra: 110 + 510 < 1000
  assert (select count(*) from public.stageplot_palco_storico where project_id = q) = 1, '2e il punto che entra';
  assert (select bytes from public.stageplot_spazio where user_id = '00000000-0000-0000-0000-0000000000a3') = (select octet_length(data::text) from public.stageplot_projects where id = q) + (select sum(byte) from public.stageplot_palco_storico where project_id = q), '2e2 contatore = progetto + cronologia';
  update public.stageplot_projects set data = jsonb_build_object('k', repeat('3', 100)) where id = q;           -- il punto di prima (~110) entra ancora: progetto 110 + punti 510 + 110 = 730
  assert (select count(*) from public.stageplot_palco_storico where project_id = q) = 2, '2f due punti';
  update public.stageplot_projects set data = jsonb_build_object('k', repeat('4', 300)) where id = q;           -- il progetto cresce a ~310 (930 in tutto) e il punto di prima (~110) farebbe 1040 > 1000
  assert (select bytes from public.stageplot_spazio where user_id = '00000000-0000-0000-0000-0000000000a3') <= 1000, '2g il contatore non supera mai il tetto: ' || (select bytes from public.stageplot_spazio where user_id = '00000000-0000-0000-0000-0000000000a3');
  assert (select count(*) from public.stageplot_palco_storico where project_id = q) = 2, '2h il punto che sfora cede il passo (restano 2)';
  --     il progetto cresce: con la cronologia che resta sforerebbe → la cronologia si libera e il salvataggio passa
  update public.stageplot_projects set thumbnail = repeat('t', 580) where id = q;
  assert (select count(*) from public.stageplot_palco_storico where project_id = q) = 0, '2i la cronologia doveva cedere il passo (liberata per far entrare il progetto)';
  assert (select bytes from public.stageplot_spazio where user_id = '00000000-0000-0000-0000-0000000000a3') = (select public.stageplot_peso(data, thumbnail, venue_image::text) from public.stageplot_projects where id = q), '2j contatore = solo il progetto';
  --     ma un progetto che da solo sfora resta rifiutato
  r := pg_temp.rifiuta(format($q$update public.stageplot_projects set thumbnail = repeat('t', 1500) where id = %L$q$, q));
  assert r = 'RIFIUTATO', '2j progetto oltre il tetto: ' || r;
  create or replace function public.stageplot_spazio_tetto() returns bigint language sql immutable set search_path = '' as $f$ select (30::bigint * 1024 * 1024) $f$;   -- di nuovo il tetto vero (0147)

  -- 13. Cestino: 500 vivi + 1 nel Cestino, il ripristino sarebbe il 501° → rifiutato (oggi: passava)
  insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a4', 'a4@example.invalid');
  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000000a4', 'role', 'authenticated')::text, true);
  insert into public.stageplot_projects (user_id, title, data, deleted_at) values ('00000000-0000-0000-0000-0000000000a4', 'nel cestino', '{}', now()) returning id into p;
  set local role authenticated;
  insert into public.stageplot_projects (user_id, title, data) select '00000000-0000-0000-0000-0000000000a4', 'v' || g, '{}' from generate_series(1, 500) g;
  r := pg_temp.rifiuta(format($q$update public.stageplot_projects set deleted_at = null where id = %L$q$, p));
  assert r = 'RIFIUTATO', '13a ripristino oltre 500: ' || r;
  r := pg_temp.rifiuta(format($q$update public.stageplot_projects set title = 'rinominato' where id = %L$q$, p));
  assert r = 'PASSATO', '13b rinominare un progetto nel Cestino deve restare possibile: ' || r;
  --     con un posto libero il ripristino passa
  delete from public.stageplot_projects where user_id = '00000000-0000-0000-0000-0000000000a4' and title = 'v1';
  r := pg_temp.rifiuta(format($q$update public.stageplot_projects set deleted_at = null where id = %L$q$, p));
  assert r = 'PASSATO', '13c ripristino con posto libero: ' || r;
  reset role;

  -- 16. storico della scheda: 205 revisioni di una sezione → ne restano 200 (le più recenti)
  insert into public.stageplot_scheda_storico (project_id, user_id, revisione, sezione, versione, testo, fonte, tipo)
    select q, '00000000-0000-0000-0000-0000000000a3', g, 'note', g, 't', 'app', 'scrittura' from generate_series(1, 205) g;
  perform public.stageplot_purge_expired();
  assert (select count(*) from public.stageplot_scheda_storico where project_id = q) = 200, '16a ne restano 200';
  assert (select min(revisione) from public.stageplot_scheda_storico where project_id = q) = 6, '16b devono restare le più recenti';
  --     16c. ripristinare SOTTO la revisione più vecchia rimasta svuoterebbe la sezione: rifiutato con un errore chiaro; sopra la minima la guardia non scatta
  assert (public.sch_ripristina_per('00000000-0000-0000-0000-0000000000a3', q, 3, 'note', 'app', null, true) ->> 'motivo') = 'revisione_troppo_vecchia', '16c ripristino sotto la minima';
  assert (public.sch_ripristina_per('00000000-0000-0000-0000-0000000000a3', q, 3, 'note', 'app', null, true) ->> 'errore') = 'revisione_non_trovata', '16d errore chiaro';
  assert (public.sch_ripristina_per('00000000-0000-0000-0000-0000000000a3', q, 10, 'note', 'app', null, true) ->> 'motivo') is distinct from 'revisione_troppo_vecchia', '16e sopra la minima la guardia non scatta';
end $t$;

-- 5. storage orc-files: senza profilo musicista l'upload è negato; col profilo passa fino a 21 oggetti (20 file + la foto che si sostituisce), poi no
do $t$
declare u uuid := '00000000-0000-0000-0000-0000000000a5'; r text;
begin
  insert into auth.users (id, email) values (u, 'a5@example.invalid');
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  insert into storage.buckets (id, name, public) values ('orc-files', 'orc-files', false) on conflict (id) do nothing;
  set local role authenticated;
  r := pg_temp.rifiuta(format($q$insert into storage.objects (bucket_id, name, owner) values ('orc-files', 'profiles/%s/a.pdf', %L)$q$, u, u), '42501');
  assert r = 'RIFIUTATO', '5a senza profilo: ' || r;
  reset role;
  insert into public.orc_musician_profiles (user_id) values (u);
  set local role authenticated;
  for i in 1..21 loop
    insert into storage.objects (bucket_id, name, owner) values ('orc-files', format('profiles/%s/f%s.pdf', u, i), u);
  end loop;
  r := pg_temp.rifiuta(format($q$insert into storage.objects (bucket_id, name, owner) values ('orc-files', 'profiles/%s/f22.pdf', %L)$q$, u, u), '42501');
  assert r = 'RIFIUTATO', '5b ventiduesimo oggetto: ' || r;
  r := pg_temp.rifiuta(format($q$insert into storage.objects (bucket_id, name, owner) values ('orc-files', 'profiles/%s/x.pdf', %L)$q$, '00000000-0000-0000-0000-0000000000ff', u), '42501');
  assert r = 'RIFIUTATO', '5c cartella altrui: ' || r;
  reset role;
end $t$;

rollback;
select 'SPAZIO_OVUNQUE_OK';
