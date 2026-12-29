do $t$ declare s text; begin
  select string_agg(c || '/' || chi || '=' || coalesce(r ->> 'errore', r ->> 'ok', r::text), ' ' order by c, chi) into s from t.corse;
  assert s = 'accetta_accetta/a=true accetta_accetta/b=gia_dentro due_indirizzi/a=true due_indirizzi/b=gia_dentro togli_accetta/a=true togli_accetta/b=non_trovato ventunesimo/a=true ventunesimo/b=troppi', 'corse: ' || s;
  assert (select stato from public.stageplot_condivisi where id = '30000000-0000-0000-0000-000000000001') = 'tolto', 'tolto resta tolto';
  assert (select count(*) from public.stageplot_condivisi where project_id = '20000000-0000-0000-0000-000000000003') = 20, 'venti, non ventuno';
  assert (select count(*) from public.stageplot_condivisi where project_id = '20000000-0000-0000-0000-000000000004' and stato = 'attivo') = 1, 'una sola riga attiva a persona';
end $t$;
