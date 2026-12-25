-- ogni funzione dell'elenco: con un token OAuth → 403 `token_oauth_non_ammesso` (guardia in testa); con la sessione dell'app → NON quel messaggio.
create or replace function pg_temp.come(u text, oauth boolean) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', u, true);
  perform set_config('request.jwt.claims', case when oauth then json_build_object('sub', u, 'client_id', 'app-finta')::text else json_build_object('sub', u)::text end, true);
end $$;

do $t$
declare
  u text := '00000000-0000-0000-0000-00000000000a';
  nomi text[] := array['orc_invite','orc_quote_send','orc_invitation_action','orc_invitation_relink','orc_reconfirm_request','orc_musician_purge',
                       'orc_team_delete','bgl_elimina','orc_export_my_data','orc_request_deletion','mcp_chiave_revoca','mcp_chiavi_mie',
                       'orc_add_member_by_email','inv_membro_aggiungi','orc_set_member_role','bgl_annulla','bgl_sposta','orc_import_musicians'];
  n text; args text; st text; msg text; k integer := 0;
begin
  foreach n in array nomi loop
    select string_agg('null::' || format_type(t, null), ', ' order by o) into args
      from (select unnest(p.proargtypes::oid[]) t, generate_subscripts(p.proargtypes::oid[], 1) o from pg_proc p
             where p.pronamespace = 'public'::regnamespace and p.proname = n) x;
    -- (una sola firma per nome: se un giorno ce ne fossero due, il test se ne accorge)
    assert (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = n) = 1, n || ': più firme o nessuna';
    -- 1. token OAuth
    perform pg_temp.come(u, true);
    msg := null;
    begin execute format('select public.%I(%s)', n, coalesce(args, '')); exception when others then get stacked diagnostics st = returned_sqlstate, msg = message_text; end;
    assert st = 'PT403' and msg = 'token_oauth_non_ammesso', n || ': il token OAuth NON è rifiutato: ' || coalesce(st, 'nessun errore') || ' ' || coalesce(msg, '');
    -- 2. sessione dell'app: la guardia non scatta (la funzione può anche fallire dopo, qui mancano le tabelle: conta che non sia il rifiuto)
    perform pg_temp.come(u, false);
    msg := null; st := null;
    begin execute format('select public.%I(%s)', n, coalesce(args, '')); exception when others then get stacked diagnostics st = returned_sqlstate, msg = message_text; end;
    assert msg is distinct from 'token_oauth_non_ammesso', n || ': la sessione dell''app è rifiutata';
    k := k + 1;
  end loop;
  assert k = 18, 'funzioni provate: ' || k;
  -- la guardia da sola: nessun claim, claims vuoti, service_role senza claim → passa
  perform set_config('request.jwt.claims', '', true); perform sicurezza.rifiuta_token_oauth();
  perform set_config('request.jwt.claims', '{}', true); perform sicurezza.rifiuta_token_oauth();
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true); perform sicurezza.rifiuta_token_oauth();
  -- `client_id` presente come chiave conta anche se nullo (come il cancello della 0104)
  perform set_config('request.jwt.claims', '{"client_id": null}', true);
  begin perform sicurezza.rifiuta_token_oauth(); assert false, 'client_id nullo non rifiutato'; exception when sqlstate 'PT403' then null; end;
end $t$;

-- la sonda del cancello: dice la verità sulla configurazione del ruolo, ed è chiusa a anon e authenticated
do $t$ begin
  assert not public.sic_cancello_attivo(), 'senza impostazione deve dire false';
  alter role authenticator set pgrst.db_pre_request = 'sicurezza.oauth_cancello';
  assert public.sic_cancello_attivo(), 'con l''impostazione deve dire true';
  alter role authenticator set pgrst.db_pre_request = 'altra.funzione';
  assert not public.sic_cancello_attivo(), 'con un''altra funzione deve dire false';
  assert not has_function_privilege('anon', 'public.sic_cancello_attivo()', 'execute'), 'anon non deve poterla chiamare';
  assert not has_function_privilege('authenticated', 'public.sic_cancello_attivo()', 'execute'), 'authenticated non deve poterla chiamare';
  assert has_function_privilege('service_role', 'public.sic_cancello_attivo()', 'execute'), 'service_role deve poterla chiamare';
end $t$;
