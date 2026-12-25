-- C10 (0140, D1): `mcp_leggi_per` esporta la modalità del microfono delle voci. Dati INVENTATI. Gli id di auth/progetti sono quelli del banco (utente ...0a).
insert into public.stageplot_projects (id, user_id, title, data) values
 ('20000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000000a', 'Voci prova',
  '{"_doc":1,"active":"V1","variants":[{"id":"V1","name":"A","state":{"stage":{"w":900,"d":600},"items":[
    {"id":"i1","type":"cantante","x":100,"y":100},
    {"id":"i2","type":"corista","x":200,"y":100,"micMode":"pano"},
    {"id":"i3","type":"cantante","x":300,"y":100,"micMode":"mano","mano":true},
    {"id":"i4","type":"corista","x":400,"y":100,"nomic":true},
    {"id":"i5","type":"cantante","x":500,"y":100,"micMode":"inventato","mano":"si","nomic":1}]}}]}');
do $t$
declare r jsonb := public.mcp_leggi_per('00000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-0000000000c1'); el jsonb;
begin
  assert (r ->> 'ok')::boolean, r::text;
  el := r #> '{scene,0,elementi}';
  assert jsonb_array_length(el) = 5, 'cinque elementi: ' || el::text;
  assert not (el -> 0 ? 'micMode') and not (el -> 0 ? 'mano') and not (el -> 0 ? 'nomic'), 'senza campi: nessuna chiave in più: ' || (el -> 0)::text;
  assert el -> 1 ->> 'micMode' = 'pano', 'micMode pano esportato';
  assert el -> 2 ->> 'micMode' = 'mano' and (el -> 2 ->> 'mano')::boolean, 'micMode mano e flag mano';
  assert (el -> 3 ->> 'nomic')::boolean and not (el -> 3 ? 'micMode'), 'vecchio flag nomic';
  assert not (el -> 4 ? 'micMode') and not (el -> 4 ? 'mano') and not (el -> 4 ? 'nomic'), 'valori di forma sbagliata: assenti: ' || (el -> 4)::text;
end $t$;
