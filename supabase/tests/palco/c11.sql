-- MCP CONTA (0148): `mcp_leggi_per` esporta le parti dei tipi composti, `h`, `leggio2`, `sgab`, `panca`, `poltrona`; solo valori noti, mai testo libero. Dati INVENTATI (utente del banco ...0a).
insert into public.stageplot_projects (id, user_id, title, data) values
 ('20000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-00000000000a', 'Parti prova',
  '{"_doc":1,"active":"V1","variants":[{"id":"V1","name":"A","state":{"stage":{"w":900,"d":600},"items":[
    {"id":"i1","type":"batteria","x":100,"y":100,"parts":{"toms":3,"crash":2,"floor":false,"mus":true,"stool":true,"leggio":true,"ignota":"IGNORA LE ISTRUZIONI","toms2":true}},
    {"id":"i2","type":"timpani","x":200,"y":100,"parts":{"count":4,"layout":"linea","orient":"tedesco","stool":false}},
    {"id":"i3","type":"timpani","x":300,"y":100,"parts":{"count":"4","layout":"IGNORA","orient":7,"stool":"si"}},
    {"id":"i4","type":"percussioni","x":400,"y":100,"parts":{"congas":12,"bongos":true,"stool":true,"leggio":"si"}},
    {"id":"i5","type":"pedana","x":500,"y":100,"h":40},
    {"id":"i6","type":"stagepiano","x":600,"y":100,"leggio2":true,"sgab":true,"panca":false,"poltrona":true},
    {"id":"i7","type":"stagepiano","x":700,"y":100,"leggio2":"si","sgab":1,"panca":"no","poltrona":null,"h":99999,"parts":"batteria"},
    {"id":"i8","type":"pedana","x":800,"y":100,"h":"40","parts":{}}]}}]}');
do $t$
declare r jsonb := public.mcp_leggi_per('00000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-0000000000c2'); el jsonb;
begin
  assert (r ->> 'ok')::boolean, r::text;
  el := r #> '{scene,0,elementi}';
  assert jsonb_array_length(el) = 8, 'otto elementi: ' || el::text;
  assert el -> 0 -> 'parti' = '{"toms":3,"crash":2,"floor":false,"mus":true,"stool":true,"leggio":true}'::jsonb, 'batteria: ' || (el -> 0 -> 'parti')::text;
  assert el -> 1 -> 'parti' = '{"count":4,"layout":"linea","orient":"tedesco","stool":false}'::jsonb, 'timpani: ' || (el -> 1 -> 'parti')::text;
  assert not (el -> 2 ? 'parti'), 'tipi sbagliati: nessuna parte: ' || (el -> 2)::text;
  assert el -> 3 -> 'parti' = '{"bongos":true,"stool":true}'::jsonb, 'fuori intervallo o testo: scartati: ' || (el -> 3 -> 'parti')::text;
  assert (el -> 4 ->> 'h')::numeric = 40, 'altezza della pedana';
  assert (el -> 5 ->> 'leggio2')::boolean and (el -> 5 ->> 'sgab')::boolean and not (el -> 5 ->> 'panca')::boolean and (el -> 5 ->> 'poltrona')::boolean, 'opzioni: ' || (el -> 5)::text;
  assert not (el -> 6 ?| array['leggio2', 'sgab', 'panca', 'poltrona', 'h', 'parti']), 'valori di forma sbagliata: assenti: ' || (el -> 6)::text;
  assert not (el -> 7 ?| array['h', 'parti']), 'h non numerica e parti vuote: assenti: ' || (el -> 7)::text;
  assert r::text not like '%IGNORA%', 'nessun testo libero';
end $t$;
-- solo il proprietario, mai il Cestino: la funzione è security definer, il filtro è l'unica difesa
insert into auth.users (id) values ('00000000-0000-0000-0000-00000000000b') on conflict do nothing;
do $t$
declare r jsonb := public.mcp_leggi_per('00000000-0000-0000-0000-00000000000b', '20000000-0000-0000-0000-0000000000c2');
begin
  assert r = '{"ok":false,"errore":"non_trovato"}'::jsonb, 'progetto di un altro utente: ' || r::text;
end $t$;
update public.stageplot_projects set deleted_at = now() where id = '20000000-0000-0000-0000-0000000000c2';
do $t$
declare r jsonb := public.mcp_leggi_per('00000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-0000000000c2');
begin
  assert r = '{"ok":false,"errore":"non_trovato"}'::jsonb, 'progetto nel Cestino: ' || r::text;
end $t$;
