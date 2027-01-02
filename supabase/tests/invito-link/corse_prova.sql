do $$ declare s text; begin
  select string_agg(chi || '=' || coalesce(r ->> 'errore', r ->> 'ok', r::text), ' ' order by chi) into s from prova.corse;
  assert s = 'b=true c=usato', 'corse: ' || s;
  assert (select user_id from public.stageplot_condivisi where id = '50000000-0000-0000-0000-000000000c09') = '00000000-0000-0000-0000-000000000c22', 'corse: vince la prima';
  assert (select count(*) from public.stageplot_condivisi where project_id = '40000000-0000-0000-0000-000000000c07' and stato = 'attivo') = 1, 'corse: un solo collaboratore';
  -- la stessa persona con due link insieme: entra una volta, e il secondo link non si consuma né va in errore
  select string_agg(chi || '=' || coalesce(r ->> 'errore', r ->> 'ok', r::text), ' ' order by chi) into s from prova.corse2;
  assert s = 'primo=true secondo=true', 'corse, due link: ' || s;
  assert (select count(*) from public.stageplot_condivisi where project_id = '40000000-0000-0000-0000-000000000c09' and stato = 'attivo') = 1
     and (select count(*) from public.stageplot_condivisi where project_id = '40000000-0000-0000-0000-000000000c09' and stato = 'invitato') = 1, 'corse, due link: righe';
end $$;
