-- Prove della 0152. Dati INVENTATI. A = proprietario, B = un altro account.
insert into auth.users (id) values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');
grant usage on schema auth to authenticated;

create or replace function pg_temp.come(u text, oauth boolean default false) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', u, false);
  perform set_config('request.jwt.claims', case when u = '' then '' when oauth then json_build_object('sub', u, 'client_id', '11111111-1111-1111-1111-111111111111')::text else json_build_object('sub', u)::text end, false);
end $$;

-- una scena per ciascun segno, più quelle che NON sono consegnate
insert into public.stageplot_projects (id, user_id, title, data) values
 ('40000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Prova', '{"_doc":1,"active":"Vpulita",
   "shareLinks":{"tokfinto":{"v":"Vfisso"}},"shareLegacy":"Vvecchio","variants":[
   {"id":"Vpulita","state":{"items":[]}},
   {"id":"Vassistente","state":{"items":[]}},
   {"id":"Vvivo","state":{"items":[]}},
   {"id":"Vrevocato","state":{"items":[]}},
   {"id":"Vapp","state":{"pdfEsportato":{},"items":[]}},
   {"id":"Vfisso","state":{"items":[]}},
   {"id":"Vrinumerata","state":{"versione":3,"items":[]}},
   {"id":"Vvecchio","state":{"items":[]}}]}'),
 ('40000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000b', 'Di B', '{"_doc":1,"variants":[{"id":"Vpulita","state":{"items":[]}}]}'),
 ('40000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000a', 'Senza versioni', '{"items":[]}');
insert into public.mcp_palco_esportazioni (project_id, scena_id, versione, fonte) values
 ('40000000-0000-0000-0000-000000000001', 'Vassistente', 0, 'mcp'),
 ('40000000-0000-0000-0000-000000000001', 'Vrinumerata', 2, 'mcp'),        -- consegnata la v2, ora è la v3
 ('40000000-0000-0000-0000-000000000002', 'Vpulita', 0, 'chiave');         -- di un altro progetto: non conta per quello di A
insert into public.mcp_link_vivi (project_id, scena, revocato_il) values
 ('40000000-0000-0000-0000-000000000001', 'Vvivo', null),
 ('40000000-0000-0000-0000-000000000001', 'Vrevocato', now());

do $t$
declare A constant text := '00000000-0000-0000-0000-00000000000a'; P1 constant uuid := '40000000-0000-0000-0000-000000000001'; r jsonb; rotto boolean;
begin
  perform pg_temp.come(A);
  r := public.palco_consegne_mie(P1);
  assert r = '{"ok":true,"fisse":["Vassistente","Vvivo","Vapp","Vfisso","Vvecchio"]}'::jsonb, 'fisse: ' || r::text;
  r := public.palco_consegne_mie('40000000-0000-0000-0000-000000000003');
  assert r = '{"ok":true,"fisse":[]}'::jsonb, 'senza versioni: ' || r::text;
  assert public.palco_consegne_mie('40000000-0000-0000-0000-000000000002') ->> 'errore' = 'non_trovato', 'progetto di un altro';
  assert public.palco_consegne_mie(gen_random_uuid()) ->> 'errore' = 'non_trovato', 'inesistente';
  update public.stageplot_projects set deleted_at = now() where id = '40000000-0000-0000-0000-000000000003';
  assert public.palco_consegne_mie('40000000-0000-0000-0000-000000000003') ->> 'errore' = 'non_trovato', 'nel cestino';
  perform pg_temp.come('');
  r := public.palco_consegne_mie(P1);
  assert r ->> 'errore' = 'sessione_richiesta', 'senza sessione: ' || r::text;
  perform pg_temp.come(A, true);
  rotto := false;
  begin r := public.palco_consegne_mie(P1); exception when sqlstate 'PT403' then rotto := true; end;
  assert rotto, 'token OAuth accettato: ' || r::text;
  assert not has_function_privilege('anon', 'public.palco_consegne_mie(uuid)', 'execute'), 'anon non la chiama';
  assert has_function_privilege('authenticated', 'public.palco_consegne_mie(uuid)', 'execute'), 'authenticated sì';
end $t$;

-- col ruolo vero dell'app: la funzione risponde, le tabelle restano chiuse
select pg_temp.come('00000000-0000-0000-0000-00000000000a');
set role authenticated;
do $t$
declare n integer; chiusa boolean := false;
begin
  assert public.palco_consegne_mie('40000000-0000-0000-0000-000000000001') ->> 'ok' = 'true', 'ruolo authenticated';
  begin select count(*) into n from public.mcp_palco_esportazioni; chiusa := n = 0; exception when insufficient_privilege then chiusa := true; end;
  assert chiusa, 'le esportazioni si leggono direttamente';
end $t$;
reset role;
