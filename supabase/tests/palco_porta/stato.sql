-- Prove della 0150 (lotto D, «lo strumento è visibile?»). Girano DOPO tests.sql, sullo stesso database: A e B sono in prova, C è normale. Dati INVENTATI.
create or replace function pg_temp.st(k text, p uuid default null) returns jsonb language sql as $$ select public.mcp_palco_stato('spk_' || repeat(k, 10), p) $$;
do $t$
declare p uuid := '40000000-0000-0000-0000-000000000150'; A uuid := '00000000-0000-0000-0000-00000000000a'; uso integer;
begin
  insert into public.stageplot_projects (id, user_id, title, data) values (p, A, 'Prova 150', '{"_doc":1,"active":"V1","variants":[{"id":"V1","name":"Scena 1","state":{"items":[
     {"id":"i1","type":"violapost","doppia":true,"label":"Primo Inventato","label2":"Secondo Inventato"},{"id":"i2","type":"violapost","label2":"Non Doppia"},{"id":"i3","type":"violapost","doppia":true}]}}]}');
  select coalesce(sum(n), 0) into uso from public.mcp_uso;
  -- 0: chiuso per tutti, e la chiave non si guarda nemmeno
  update public.mcp_impostazioni set valore = 0 where chiave = 'palco_scrittura';
  assert pg_temp.st('aaaa', p) = '{"ok":true,"aperta":false,"visibile":false}'::jsonb, 'spento';
  assert public.mcp_palco_stato('spk_' || repeat('zz', 20)) = '{"ok":true,"aperta":false,"visibile":false}'::jsonb, 'spento, chiave finta';
  -- 2: solo l'account in prova, e lo strumento solo con il permesso
  update public.mcp_impostazioni set valore = 2 where chiave = 'palco_scrittura';
  update public.mcp_impostazioni set valore = 1 where chiave = 'palco_storico';
  assert (pg_temp.st('aaaa') ->> 'visibile')::boolean, 'A con palco';
  assert pg_temp.st('bbbb') = '{"ok":true,"aperta":true,"visibile":false}'::jsonb, 'A senza palco: porta aperta, strumento no';
  assert public.mcp_palco_stato('spk_' || repeat('zz', 20)) = '{"ok":true,"aperta":false,"visibile":false}'::jsonb, 'chiave finta';
  assert pg_temp.st('aaaa', p) -> 'secondi' = '{"V1":{"i1":"Secondo Inventato"}}'::jsonb, pg_temp.st('aaaa', p)::text;
  assert not (pg_temp.st('bbbb', p) ? 'secondi'), 'senza permesso niente nomi';
  assert pg_temp.st('cccc', p) -> 'secondi' = '{}'::jsonb, 'progetto di un altro: niente';
  delete from public.mcp_abilitati where user_id = '00000000-0000-0000-0000-00000000000b';
  assert pg_temp.st('cccc') = '{"ok":true,"aperta":false,"visibile":false}'::jsonb, 'B non piu'' in prova';
  insert into public.mcp_abilitati (user_id) values ('00000000-0000-0000-0000-00000000000b');
  -- cronologia spenta: lo strumento non si mostra (non si potrebbe annullare)
  update public.mcp_impostazioni set valore = 0 where chiave = 'palco_storico';
  assert pg_temp.st('aaaa') = '{"ok":true,"aperta":true,"visibile":false}'::jsonb, 'senza cronologia';
  update public.mcp_impostazioni set valore = 1 where chiave = 'palco_storico';
  -- chiave revocata
  update public.mcp_chiavi set revocata_il = now() where prefisso = 'spk_aaaa';
  assert not (pg_temp.st('aaaa') ->> 'aperta')::boolean, 'revocata';
  update public.mcp_chiavi set revocata_il = null where prefisso = 'spk_aaaa';
  assert (select coalesce(sum(n), 0) from public.mcp_uso) = uso, 'la domanda non consuma richieste';
  -- senza sessione OAuth
  assert public.mcp_utente_palco_stato() ->> 'visibile' = 'false', 'token senza sessione';
  assert not has_function_privilege('anon', 'public.mcp_palco_stato_per(uuid,boolean,uuid)', 'execute')
     and not has_function_privilege('authenticated', 'public.mcp_palco_stato_per(uuid,boolean,uuid)', 'execute'), 'il corpo non si chiama dall''API';
  assert not has_function_privilege('anon', 'public.mcp_utente_palco_stato(uuid)', 'execute'), 'la gemella del token non è di anon';
  assert 'POST /rpc/mcp_utente_palco_stato' = any (sicurezza.oauth_ammessi()), 'cancello OAuth';
  update public.mcp_impostazioni set valore = 0 where chiave in ('palco_scrittura', 'palco_storico');
end $t$;
