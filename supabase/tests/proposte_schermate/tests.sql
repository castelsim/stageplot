-- 0170: chi può chiamare che cosa, e a interruttore spento la risposta di sempre. Il giro intero è in ../proposte/prova.ts. Persone inventate.
\set ON_ERROR_STOP 1
do $$
declare u uuid := gen_random_uuid(); prima jsonb;
begin
  insert into auth.users (id, email, email_confirmed_at) values (u, 'ps@esempio.test', now());
  update public.mcp_impostazioni set valore = 1 where chiave = 'condivisi';
  update public.mcp_impostazioni set valore = 0 where chiave in ('condivisi_proposte', 'condivisi_pasti');
  perform set_config('request.jwt.claim.sub', u::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  prima := public.cnd_miei();
  assert not prima ? 'proposte' and not prima ? 'pasti', 'spento: la risposta è quella di prima ' || prima::text;
  insert into public.mcp_impostazioni (chiave, valore) values ('condivisi_proposte', 1) on conflict (chiave) do update set valore = 1;
  assert public.cnd_miei() = prima || '{"proposte": true}', 'acceso: solo il segno in più ' || public.cnd_miei()::text;
  update public.mcp_impostazioni set valore = 2 where chiave = 'condivisi_proposte';
  assert public.cnd_miei() = prima, 'a 2 chi non è fra gli account di prova non lo vede';
  assert has_function_privilege('authenticated', 'public.prp_vista(uuid)', 'execute') and not has_function_privilege('anon', 'public.prp_vista(uuid)', 'execute')
     and not has_function_privilege('service_role', 'public.prp_vista(uuid)', 'execute'), 'permessi di prp_vista';
  assert has_function_privilege('authenticated', 'public.prp_elenco(uuid)', 'execute') and not has_function_privilege('anon', 'public.prp_elenco(uuid)', 'execute'), 'permessi di prp_elenco';
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated', 'client_id', 'app')::text, true);
  begin perform public.prp_vista(gen_random_uuid()); assert false, 'le app esterne no';
  exception when others then assert sqlerrm like '%token_oauth_non_ammesso%', sqlerrm; end;
end $$;
