\set ON_ERROR_STOP on
create or replace function pg_temp.chk(c boolean, m text) returns void language plpgsql as $$ begin if c is not true then raise exception 'PROVA FALLITA: %', m; end if; end $$;
create or replace function pg_temp.n(k text) returns integer language sql as $$ select coalesce((select n from public.mcp_render_nuovi where giorno = (now() at time zone 'UTC')::date and chiave = k), 0) $$;
insert into public.mcp_segreti (nome, imp1) values ('vivo', encode(sha256(convert_to(repeat('s', 40), 'utf8')), 'hex'));
insert into auth.users (id, created_at) values ('00000000-0000-0000-0000-0000000000a1', now() - interval '60 days'), ('00000000-0000-0000-0000-0000000000a2', now() - interval '60 days');
-- progetto FINTO con due scene (V1, V2)
insert into public.stageplot_projects (id, user_id, title, data) values
 ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'Progetto finto',
  '{"active":"V1","variants":[{"id":"V1","name":"Scena 1","state":{"items":[]}},{"id":"V2","name":"Scena 2","state":{"items":[]}}]}'),
 ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000a1', 'Altro progetto finto', '{"items":[]}');

do $$
declare
  U uuid := '00000000-0000-0000-0000-0000000000a1'; P1 uuid := '10000000-0000-0000-0000-000000000001'; P2 uuid := '10000000-0000-0000-0000-000000000002';
  S text := repeat('s', 40); r jsonb; c0 text; c1 text; c2 text; cx text; cy text;
begin
  -- un link che segue la scena attiva, uno su V1, uno su V2
  c0 := (public.mcp_link_vivo_per(U, P1, 'crea', null) ->> 'codice');
  c1 := (public.mcp_link_vivo_per(U, P1, 'crea', 'V1') ->> 'codice');
  c2 := (public.mcp_link_vivo_per(U, P1, 'crea', 'V2') ->> 'codice');
  perform pg_temp.chk(c0 is not null and c1 is not null and c2 is not null, 'tre link creati');
  cx := (public.mcp_link_vivo_per(U, P2, 'crea', null) ->> 'codice');
  perform pg_temp.chk((public.mcp_link_vivo_dati(c0, S) ->> 'ok')::boolean and (public.mcp_link_vivo_dati(c1, S) ->> 'ok')::boolean and (public.mcp_link_vivo_dati(c2, S) ->> 'ok')::boolean, 'prima della revoca i tre link si aprono');

  -- revoca con una scena: solo quella
  r := public.mcp_link_vivo_per(U, P1, 'revoca', 'V2');
  perform pg_temp.chk((r ->> 'revocati')::int = 1 and (r ->> 'rimasti')::int = 2, 'revoca di V2: 1 spento, 2 rimasti');
  perform pg_temp.chk((public.mcp_link_vivo_dati(c2, S) ->> 'errore') = 'non_disponibile' and (public.mcp_link_vivo_dati(c1, S) ->> 'ok')::boolean, 'V2 morto, V1 vivo');

  -- revoca SENZA scena: TUTTI i link del progetto (difetto 7), e non quelli di un altro progetto
  r := public.mcp_link_vivo_per(U, P1, 'revoca', null);
  perform pg_temp.chk((r ->> 'revocati')::int = 2 and (r ->> 'rimasti')::int = 0, 'revoca senza scena: 2 spenti, 0 rimasti');
  perform pg_temp.chk((public.mcp_link_vivo_dati(c0, S) ->> 'errore') = 'non_disponibile', '404: link che segue la scena');
  perform pg_temp.chk((public.mcp_link_vivo_dati(c1, S) ->> 'errore') = 'non_disponibile', '404: link di scena V1');
  perform pg_temp.chk((public.mcp_link_vivo_dati(c2, S) ->> 'errore') = 'non_disponibile', '404: link di scena V2');
  perform pg_temp.chk((public.mcp_link_vivo_stato(c1, S) ->> 'ok')::boolean is not true, '404 anche per lo stato');
  perform pg_temp.chk((public.mcp_link_vivo_dati(cx, S) ->> 'ok')::boolean, 'il link dell''altro progetto resta vivo');
  perform pg_temp.chk(jsonb_array_length(public.mcp_link_vivo_per(U, P1, 'leggi', null) -> 'link') = 0, 'leggi: nessun link attivo');

  -- rigenera: il vecchio muore, il nuovo vive, e il link di un''altra scena non si tocca
  c0 := (public.mcp_link_vivo_per(U, P1, 'crea', null) ->> 'codice');
  c1 := (public.mcp_link_vivo_per(U, P1, 'crea', 'V1') ->> 'codice');
  r := public.mcp_link_vivo_per(U, P1, 'rigenera', 'V1'); cy := r ->> 'codice';
  perform pg_temp.chk(cy is not null and cy <> c1, 'rigenera dà un codice nuovo');
  perform pg_temp.chk((public.mcp_link_vivo_dati(c1, S) ->> 'errore') = 'non_disponibile', 'rigenera: il vecchio link è morto');
  perform pg_temp.chk((public.mcp_link_vivo_dati(cy, S) ->> 'ok')::boolean, 'rigenera: il nuovo vive');
  perform pg_temp.chk((public.mcp_link_vivo_dati(c0, S) ->> 'ok')::boolean, 'rigenera di V1 non tocca il link che segue la scena');
  c2 := (public.mcp_link_vivo_per(U, P1, 'rigenera', null) ->> 'codice');
  perform pg_temp.chk((public.mcp_link_vivo_dati(c0, S) ->> 'errore') = 'non_disponibile' and (public.mcp_link_vivo_dati(cy, S) ->> 'ok')::boolean, 'rigenera senza scena: solo il link senza scena');
  -- un account non vede né spegne i link di un altro
  r := public.mcp_link_vivo_per('00000000-0000-0000-0000-0000000000a2', P1, 'revoca', null);
  perform pg_temp.chk((r ->> 'errore') = 'non_trovato', 'progetto altrui: non_trovato');
  perform pg_temp.chk((public.mcp_link_vivo_dati(cy, S) ->> 'ok')::boolean, 'il link resta vivo dopo il tentativo altrui');

  -- pulizia dei revocati (difetto 15): fino a 90 giorni restano, oltre si cancellano alla prima azione di scrittura
  update public.mcp_link_vivi set revocato_il = now() - interval '89 days' where revocato_il is not null;
  perform public.mcp_link_vivo_per(U, P2, 'crea', null);
  perform pg_temp.chk((select count(*) from public.mcp_link_vivi where revocato_il is not null) > 0, 'revocati di 89 giorni restano');
  update public.mcp_link_vivi set revocato_il = now() - interval '91 days' where revocato_il is not null;
  perform public.mcp_link_vivo_per(U, P2, 'leggi', null);
  perform pg_temp.chk((select count(*) from public.mcp_link_vivi where revocato_il is not null and revocato_il < now() - interval '90 days') > 0, 'leggi non pota');
  perform public.mcp_link_vivo_per(U, P2, 'crea', null);
  perform pg_temp.chk((select count(*) from public.mcp_link_vivi where revocato_il is not null) = 0, 'revocati oltre 90 giorni cancellati');
  perform pg_temp.chk((select count(*) from public.mcp_link_vivi where revocato_il is null) > 0, 'i link attivi restano');
end $$;

-- quota del link vivo (difetto 6): per account 3, per account nuovi 4 in comune, globale 10
do $$
declare
  A uuid := '00000000-0000-0000-0000-0000000000a1'; B uuid := '00000000-0000-0000-0000-0000000000a2';
  N1 uuid := '00000000-0000-0000-0000-0000000000b1'; N2 uuid := '00000000-0000-0000-0000-0000000000b2'; N3 uuid := '00000000-0000-0000-0000-0000000000b3'; N4 uuid := '00000000-0000-0000-0000-0000000000b4';
  i int; r jsonb;
begin
  insert into auth.users (id) values (N1), (N2), (N3), (N4);   -- creati adesso = nuovi
  delete from public.mcp_render_nuovi;
  -- un account già vecchio e non abilitato: 3 e poi basta (non brucia il globale oltre 3)
  for i in 1..3 loop perform pg_temp.chk((public.mcp_render_conta_vivo(A) ->> 'ok')::boolean, 'quota account ' || i); end loop;
  r := public.mcp_render_conta_vivo(A);
  perform pg_temp.chk((r ->> 'errore') = 'troppe_richieste', 'la quarta dello stesso account è rifiutata');
  perform pg_temp.chk(pg_temp.n('v') = 3, 'il globale ha preso 3, non di più: ' || pg_temp.n('v'));
  perform pg_temp.chk((public.mcp_render_conta_vivo(B) ->> 'ok')::boolean, 'un secondo account vecchio passa ancora');
  -- gli account nuovi: tetto comune 4, il globale resta a chi c''era già
  delete from public.mcp_render_nuovi;
  for i in 1..3 loop perform public.mcp_render_conta_vivo(N1); end loop;
  perform pg_temp.chk((public.mcp_render_conta_vivo(N2) ->> 'ok')::boolean, 'quarto conto dei nuovi');
  r := public.mcp_render_conta_vivo(N3);
  perform pg_temp.chk((r ->> 'errore') = 'limite_servizio', 'oltre il tetto dei nuovi: limite_servizio');
  perform pg_temp.chk(pg_temp.n('v') = 4 and pg_temp.n('w') = 4, 'globale e tetto nuovi a 4: v=' || pg_temp.n('v') || ' w=' || pg_temp.n('w'));
  perform pg_temp.chk(pg_temp.n('x:' || N3) = 0, 'chi è stato rifiutato non brucia la propria quota');
  perform pg_temp.chk((public.mcp_render_conta_vivo(A) ->> 'ok')::boolean, 'un account vecchio passa mentre i nuovi sono al tetto');
  -- la soglia dei 7 giorni: uno di 3 giorni è ancora nuovo, uno di 8 no
  insert into auth.users (id, created_at) values ('00000000-0000-0000-0000-0000000000c3', now() - interval '3 days'), ('00000000-0000-0000-0000-0000000000c8', now() - interval '8 days');
  delete from public.mcp_render_nuovi;
  insert into public.mcp_render_nuovi (giorno, chiave, n) values ((now() at time zone 'UTC')::date, 'w', 4);
  perform pg_temp.chk((public.mcp_render_conta_vivo('00000000-0000-0000-0000-0000000000c3') ->> 'errore') = 'limite_servizio', 'account di 3 giorni = nuovo, tetto dei nuovi pieno');
  perform pg_temp.chk((public.mcp_render_conta_vivo('00000000-0000-0000-0000-0000000000c8') ->> 'ok')::boolean, 'account di 8 giorni = non nuovo, passa');
  -- i dodici hash di un solo account nuovo non esauriscono più il globale
  delete from public.mcp_render_nuovi;
  for i in 1..12 loop perform public.mcp_render_conta_vivo(N4); end loop;
  perform pg_temp.chk(pg_temp.n('v') = 3, 'un solo account nuovo prende al massimo 3 del globale: ' || pg_temp.n('v'));
  -- la quota del link vivo non si confonde con quella dei disegni, e chi è fermato dal globale riprende i suoi conti
  delete from public.mcp_render_nuovi;
  insert into public.mcp_render_nuovi (giorno, chiave, n) values ((now() at time zone 'UTC')::date, 'u:' || A, 5);
  perform pg_temp.chk((public.mcp_render_conta_vivo(A) ->> 'ok')::boolean, 'cinque disegni già fatti non tolgono la quota del link vivo');
  update public.mcp_render_nuovi set n = 10 where chiave = 'v';
  r := public.mcp_render_conta_vivo(A);
  perform pg_temp.chk((r ->> 'errore') = 'limite_servizio', 'globale pieno');
  perform pg_temp.chk(pg_temp.n('x:' || A) = 1, 'globale pieno: la quota dell''account torna com''era: ' || pg_temp.n('x:' || A));
  delete from public.mcp_render_nuovi;
  insert into public.mcp_render_nuovi (giorno, chiave, n) values ((now() at time zone 'UTC')::date, 'v', 10);
  r := public.mcp_render_conta_vivo(N1);
  perform pg_temp.chk(pg_temp.n('x:' || N1) = 0 and pg_temp.n('w') = 0, 'globale pieno: un account nuovo riprende anche la quota dei nuovi');
  -- un account abilitato non paga la quota per account
  insert into public.mcp_abilitati values (B);
  delete from public.mcp_render_nuovi;
  for i in 1..10 loop perform pg_temp.chk((public.mcp_render_conta_vivo(B) ->> 'ok')::boolean, 'abilitato ' || i); end loop;
  perform pg_temp.chk((public.mcp_render_conta_vivo(B) ->> 'errore') = 'limite_servizio', 'abilitato: si ferma solo al globale');
end $$;
select 'ok' as esito;
