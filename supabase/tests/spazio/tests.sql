-- Prove del tetto di spazio (0124). Il tetto vero è 30 MB (0147; 300 MB nella 0124): qui lo si abbassa a 1000 byte SOLO nella sessione di prova
-- (create or replace della sola funzione del tetto), così i casi sono esatti al byte. Dati INVENTATI.
-- peso di una riga = octet_length(data::text) + thumbnail + venue_image; data = '{}' pesa 2 byte.
create or replace function public.stageplot_spazio_tetto() returns bigint language sql immutable set search_path = '' as $$ select 1000::bigint $$;
insert into auth.users (id) values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b'), ('00000000-0000-0000-0000-00000000000c');

-- funzione definer come la via MCP (mcp_crea_per scrive da definer): il tetto deve valere anche lì
create function public.prova_crea_definer(p_uid uuid, p_thumb text) returns void language plpgsql security definer set search_path = '' as $$
begin insert into public.stageplot_projects (user_id, thumbnail) values (p_uid, p_thumb); end $$;

do $t$
declare a uuid := '00000000-0000-0000-0000-00000000000a'; b uuid := '00000000-0000-0000-0000-00000000000b'; c uuid := '00000000-0000-0000-0000-00000000000c';
  f uuid := '00000000-0000-0000-0000-0000000000f0';
  r1 uuid; r2 uuid; r3 uuid; rc uuid; msg text; code text; n bigint;
begin
  -- 0. il contatore è partito dai byte di prima della migrazione
  assert (select bytes from public.stageplot_spazio where user_id = f) = 100, 'backfill: ' || coalesce((select bytes::text from public.stageplot_spazio where user_id = f), 'nessuna riga');

  -- 1. come utente collegato (ruolo authenticated): sotto la soglia passa, oltre rifiuta con il testo chiaro
  set local role authenticated;
  insert into public.stageplot_projects (user_id, thumbnail) values (a, repeat('x', 398)) returning id into r1;   -- 400
  insert into public.stageplot_projects (user_id, thumbnail) values (a, repeat('x', 398)) returning id into r2;   -- 800
  begin
    insert into public.stageplot_projects (user_id, thumbnail) values (a, repeat('x', 199));   -- 1001: UN byte oltre
    assert false, 'doveva rifiutare a 1001';
  exception when sqlstate '54000' then
    get stacked diagnostics msg = message_text;
    assert msg like 'stageplot: spazio dell''account esaurito (%): svuota il Cestino o togli le planimetrie che non usi', 'messaggio: ' || msg;
  end;
  -- al limite ESATTO (1000) passa: il confronto è «>» e non «>=»
  insert into public.stageplot_projects (user_id, thumbnail) values (a, repeat('x', 198)) returning id into r3;   -- 800 + 200 = 1000
  begin perform 1 from public.stageplot_spazio; assert false, 'authenticated legge il contatore';
  exception when insufficient_privilege then null; end;
  reset role;
  assert (select bytes from public.stageplot_spazio where user_id = a) = 1000, 'contatore a 1000';
  -- un rifiuto non lascia traccia nel contatore (stessa transazione)
  assert (select bytes from public.stageplot_spazio where user_id = a) = 1000, 'rifiuto senza traccia';

  -- 2. un altro account non è toccato dal pieno di a
  set local role authenticated;
  insert into public.stageplot_projects (user_id, thumbnail) values (b, repeat('x', 500));
  reset role;
  assert (select bytes from public.stageplot_spazio where user_id = b) = 502, 'b indipendente';

  -- 3. il Cestino CONTA: mandare una riga nel Cestino non libera spazio, e una riga già nel Cestino non si può ingrandire oltre il tetto
  set local role authenticated;
  update public.stageplot_projects set deleted_at = now() where id = r3;
  begin insert into public.stageplot_projects (user_id, thumbnail) values (a, 'x'); assert false, 'il Cestino deve contare';
  exception when sqlstate '54000' then null; end;
  begin update public.stageplot_projects set thumbnail = repeat('x', 300) where id = r3; assert false, 'ingrandire una riga nel Cestino oltre il tetto';
  exception when sqlstate '54000' then null; end;
  begin insert into public.stageplot_projects (user_id, thumbnail, deleted_at) values (a, 'x', now()); assert false, 'inserire direttamente nel Cestino conta';
  exception when sqlstate '54000' then null; end;
  -- ripristino dal Cestino (stesso peso): passa anche con il conto pieno
  update public.stageplot_projects set deleted_at = null where id = r3;
  update public.stageplot_projects set title = 'rinominato', share_token = 'tok' where id = r1;
  reset role;

  -- 4. la via «definer» (come mcp_crea_per) è coperta: stessa tabella, stesso tetto, qualunque ruolo
  begin perform public.prova_crea_definer(a, 'x'); assert false, 'la via definer deve rispettare il tetto';
  exception when sqlstate '54000' then null; end;
  perform public.prova_crea_definer(c, repeat('x', 998));   -- c esattamente a 1000
  begin perform public.prova_crea_definer(c, 'x'); assert false, 'definer oltre il tetto';
  exception when sqlstate '54000' then null; end;
  -- anche il ruolo del servizio (service_role) rispetta il tetto
  set local role service_role;
  begin insert into public.stageplot_projects (user_id, thumbnail) values (a, 'x'); assert false, 'service_role oltre il tetto';
  exception when sqlstate '54000' then null; end;
  reset role;

  -- 5. si può RIMEDIARE oltre la soglia: il tetto scende (decisione D2 cambiata) e a è oltre; ridurre e cancellare passano, crescere no
  create or replace function public.stageplot_spazio_tetto() returns bigint language sql immutable set search_path = '' as $f$ select 500::bigint $f$;
  set local role authenticated;
  update public.stageplot_projects set thumbnail = repeat('x', 100) where id = r2;                  -- 400 → 102: ridurre passa anche oltre
  begin update public.stageplot_projects set thumbnail = repeat('x', 110) where id = r2; assert false, 'crescere oltre il tetto';
  exception when sqlstate '54000' then null; end;
  update public.stageplot_projects set thumbnail = repeat('x', 60) where id = r2;                    -- ridurre ancora: passa
  delete from public.stageplot_projects where id = r1;                                             -- la cancellazione passa sempre
  reset role;
  -- contatore = somma vera delle righe (cancellazione e riduzioni comprese)
  assert (select bytes from public.stageplot_spazio where user_id = a)
       = (select sum(public.stageplot_peso(data, thumbnail, venue_image)) from public.stageplot_projects where user_id = a),
         'contatore = somma vera: ' || (select bytes from public.stageplot_spazio where user_id = a);
  -- lo spazio liberato torna usabile
  delete from public.stageplot_projects where id = r3;
  set local role authenticated;
  insert into public.stageplot_projects (user_id, thumbnail) values (a, repeat('x', 100));
  reset role;

  -- 6. planimetria e documento contano come la miniatura
  insert into auth.users (id) values ('00000000-0000-0000-0000-00000000000d');
  begin insert into public.stageplot_projects (user_id, venue_image) values ('00000000-0000-0000-0000-00000000000d', repeat('x', 600)); assert false, 'la planimetria conta';
  exception when sqlstate '54000' then null; end;
  begin insert into public.stageplot_projects (user_id, data) values ('00000000-0000-0000-0000-00000000000d', jsonb_build_object('k', repeat('x', 600))); assert false, 'il documento conta';
  exception when sqlstate '54000' then null; end;

  -- 7. l'account eliminato porta via anche il contatore (nessuna riga orfana, nessun errore)
  delete from auth.users where id = c;
  assert not exists (select 1 from public.stageplot_spazio where user_id = c), 'contatore dell''account eliminato';
  assert not exists (select 1 from public.stageplot_projects where user_id = c), 'progetti dell''account eliminato';

  -- 7b. la riga cambia proprietario: libera lo spazio del vecchio e lo addebita al nuovo (con il tetto: anche il nuovo lo rispetta)
  insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000e1');
  assert (select bytes from public.stageplot_spazio where user_id = f) = 100, 'f prima del trasferimento';
  update public.stageplot_projects set user_id = '00000000-0000-0000-0000-0000000000e1' where user_id = f;
  assert (select bytes from public.stageplot_spazio where user_id = f) = 0, 'il vecchio proprietario è liberato: ' || (select bytes::text from public.stageplot_spazio where user_id = f);
  assert (select bytes from public.stageplot_spazio where user_id = '00000000-0000-0000-0000-0000000000e1') = 100, 'il nuovo proprietario è addebitato';
  insert into public.stageplot_projects (user_id, thumbnail) values (f, repeat('x', 448));   -- f a 450
  begin update public.stageplot_projects set user_id = f where user_id = '00000000-0000-0000-0000-0000000000e1'; assert false, 'il trasferimento oltre il tetto del nuovo proprietario';
  exception when sqlstate '54000' then null; end;

  -- 8. il ricalcolo riallinea un contatore sballato
  update public.stageplot_spazio set bytes = 1 where user_id = b;
  perform public.stageplot_spazio_ricalcola();
  assert (select bytes from public.stageplot_spazio where user_id = b) = 502, 'ricalcolo';
end $t$;
