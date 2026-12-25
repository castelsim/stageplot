-- Prove SQL di C2 (migrazione 0137): ricevuta monouso, ricevuta di un altro account, contatori mai sotto zero, `limite_disegni`, link vivo, permessi.
create or replace function pg_temp.chi(u uuid) returns void language sql as $$ delete from public.c2_chi; insert into public.c2_chi values (u) $$;
create or replace function pg_temp.n(k text) returns integer language sql as $$ select coalesce((select n from public.mcp_render_nuovi where giorno = (now() at time zone 'UTC')::date and chiave = k), 0) $$;

do $t$
declare
  a uuid := '00000000-0000-4000-8000-00000000000a'; b uuid := '00000000-0000-4000-8000-00000000000b';
  ka text := 'u:' || a::text; kx text := 'x:' || a::text; r jsonb; ric uuid; i integer; v jsonb;
begin
  insert into auth.users (id, created_at) values (a, now() - interval '30 days'), (b, now() - interval '30 days');
  perform pg_temp.chi(a);

  -- 1. il conto dà una ricevuta e prende i contatori dell'account e del globale
  r := public.mcp_render_conta_per(a);
  assert (r ->> 'ok')::boolean and (r ->> 'ricevuta') is not null, 'conto: niente ricevuta ' || r::text;
  ric := (r ->> 'ricevuta')::uuid;
  assert pg_temp.n(ka) = 1 and pg_temp.n('g') = 1, 'conto: contatori non a 1';

  -- 2. la ricevuta di un ALTRO account non restituisce niente (e non la consuma)
  perform pg_temp.chi(b);
  assert (public.mcp_utente_render_rendi(ric) ->> 'restituito')::boolean is false, 'un altro account ha restituito la ricevuta altrui';
  assert (public.mcp_render_rendi('chiave-finta', ric) ->> 'restituito')::boolean is false, 'un altro account (chiave) ha restituito la ricevuta altrui';
  assert pg_temp.n(ka) = 1, 'contatore toccato da un altro account';

  -- 3. il proprietario la rende UNA volta sola (monouso)
  perform pg_temp.chi(a);
  assert (public.mcp_utente_render_rendi(ric) ->> 'restituito')::boolean is true, 'il proprietario non riesce a restituire';
  assert pg_temp.n(ka) = 0 and pg_temp.n('g') = 0, 'contatori non tornati a zero';
  assert (public.mcp_render_rendi('chiave-finta', ric) ->> 'restituito')::boolean is false, 'ricevuta usata due volte';
  assert pg_temp.n(ka) = 0, 'contatore sotto zero dopo il secondo uso';

  -- 4. una ricevuta inventata non fa niente; i contatori non scendono MAI sotto zero (anche con un contatore già azzerato a mano)
  assert (public.mcp_utente_render_rendi(gen_random_uuid()) ->> 'restituito')::boolean is false, 'ricevuta inventata accettata';
  r := public.mcp_render_conta_per(a); ric := (r ->> 'ricevuta')::uuid;
  update public.mcp_render_nuovi set n = 0 where chiave = ka;
  perform public.mcp_utente_render_rendi(ric);
  assert pg_temp.n(ka) = 0, 'contatore sotto zero (check n >= 0 avrebbe dato errore)';

  -- 5. la quota dell'account (10) è `limite_disegni`, e un conto rifiutato non cambia i contatori
  delete from public.mcp_render_nuovi;
  for i in 1..10 loop r := public.mcp_render_conta_per(a); assert (r ->> 'ok')::boolean, 'conto ' || i || ' rifiutato'; end loop;
  r := public.mcp_render_conta_per(a);
  assert r ->> 'errore' = 'limite_disegni', 'quota finita: ' || r::text;
  assert pg_temp.n(ka) = 10, 'il conto rifiutato ha cambiato il contatore';

  -- 6. i tetti 20/ora e 100/giorno di mcp_dati_render_per sono `limite_disegni`
  insert into public.mcp_render_uso (user_id, quando) select b, now() from generate_series(1, 20);
  r := public.mcp_dati_render_per(b, gen_random_uuid(), null);
  assert r ->> 'errore' = 'limite_disegni', 'tetto orario: ' || r::text;
  delete from public.mcp_render_uso;
  insert into public.mcp_render_uso (user_id, quando) select b, now() - interval '5 hours' from generate_series(1, 100);
  r := public.mcp_dati_render_per(b, gen_random_uuid(), null);
  assert r ->> 'errore' = 'limite_disegni', 'tetto giornaliero: ' || r::text;
  delete from public.mcp_render_uso;
  r := public.mcp_dati_render_per(b, gen_random_uuid(), null);
  assert r ->> 'errore' = 'non_trovato', 'sotto il tetto deve passare al progetto: ' || r::text;

  -- 7. il link vivo (0136 sic13: quota per account 3 sul contatore `x:`, tetto dei nuovi `w` 4): la quota dell'account finita è `limite_disegni`; presa e ricevuta si rilasciano solo con l'hash giusto
  delete from public.mcp_render_nuovi;
  for i in 1..3 loop r := public.mcp_render_conta_vivo(a); assert (r ->> 'ok')::boolean, 'vivo ' || i || ' rifiutato: ' || r::text; end loop;
  r := public.mcp_render_conta_vivo(a);
  assert r ->> 'errore' = 'limite_disegni', 'vivo, quota account: ' || r::text;
  assert pg_temp.n(kx) = 3 and pg_temp.n('v') = 3, 'vivo: il rifiuto ha cambiato i contatori';
  delete from public.mcp_render_nuovi;
  insert into public.mcp_link_vivi (hash_in_corso, in_corso_fino) values (repeat('a', 64), now() + interval '90 seconds');
  r := public.mcp_link_vivo_conta('x', 'segreto-finto', repeat('b', 64));
  assert r ->> 'ok' = 'true' and r ->> 'ricevuta' is not null, 'vivo conta: ' || r::text;
  ric := (r ->> 'ricevuta')::uuid;
  assert pg_temp.n(kx) = 1 and pg_temp.n('v') = 1 and pg_temp.n(ka) = 0, 'vivo: contatori (x e v a 1, mai u:)';
  perform public.mcp_link_vivo_rilascia('x', 'segreto-sbagliato', repeat('b', 64), ric);
  assert pg_temp.n(kx) = 1, 'rilascio con segreto sbagliato ha restituito';
  perform public.mcp_link_vivo_rilascia('x', 'segreto-finto', repeat('c', 64), null);
  assert (select hash_in_corso from public.mcp_link_vivi) = repeat('b', 64), 'la presa di un altro contenuto è stata liberata';
  perform public.mcp_link_vivo_rilascia('x', 'segreto-finto', repeat('b', 64), ric);
  assert (select hash_in_corso from public.mcp_link_vivi) is null and pg_temp.n(kx) = 0 and pg_temp.n('v') = 0, 'rilascio: presa o conto non tornati';
  -- account nuovo: la ricevuta restituisce anche `w`
  insert into auth.users (id, created_at) values ('00000000-0000-4000-8000-00000000000c', now());
  r := public.mcp_render_conta_vivo('00000000-0000-4000-8000-00000000000c');
  assert pg_temp.n('w') = 1, 'account nuovo: tetto w non contato';
  perform public.mcp_render_rendi_ricevuta((r ->> 'ricevuta')::uuid, '00000000-0000-4000-8000-00000000000c');
  assert pg_temp.n('w') = 0 and pg_temp.n('x:00000000-0000-4000-8000-00000000000c') = 0 and pg_temp.n('v') = 0, 'ricevuta del nuovo: w, x e v non tornati';

  -- 8. permessi e cancello OAuth
  assert not has_function_privilege('anon', 'public.mcp_render_rendi_ricevuta(uuid, uuid)', 'execute'), 'anon esegue il corpo comune';
  assert not has_function_privilege('authenticated', 'public.mcp_render_rendi_ricevuta(uuid, uuid)', 'execute'), 'authenticated esegue il corpo comune';
  assert not has_function_privilege('authenticated', 'public.mcp_render_conta_per(uuid)', 'execute'), 'authenticated esegue conta_per';
  assert not has_function_privilege('anon', 'public.mcp_utente_render_rendi(uuid)', 'execute'), 'anon esegue la porta del token';
  assert has_function_privilege('authenticated', 'public.mcp_utente_render_rendi(uuid)', 'execute'), 'authenticated non esegue la porta del token';
  assert has_function_privilege('anon', 'public.mcp_render_rendi(text, uuid)', 'execute'), 'la porta della chiave non è eseguibile';
  assert has_function_privilege('service_role', 'public.mcp_render_rendi_ricevuta(uuid, uuid)', 'execute'), 'service_role senza execute';
  assert has_function_privilege('anon', 'public.mcp_link_vivo_rilascia(text, text, text, uuid)', 'execute'), 'vivo_rilascia non eseguibile (la protegge il segreto, come vivo_conta)';
  assert not has_table_privilege('authenticated', 'public.mcp_render_ricevute', 'select'), 'authenticated legge le ricevute';
  assert not has_table_privilege('anon', 'public.mcp_render_ricevute', 'select'), 'anon legge le ricevute';
  assert 'POST /rpc/mcp_utente_render_rendi' = any (sicurezza.oauth_ammessi()), 'voce OAuth mancante';
  assert 'POST /rpc/mcp_utente_render_conta' = any (sicurezza.oauth_ammessi()), 'la voce preesistente è sparita: l elenco si AMPLIA';
end $t$;
