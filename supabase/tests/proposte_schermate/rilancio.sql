-- 0170, ritorno: rilanciate 0167, 0168 e 0169 le funzioni ridefinite sono quelle di prima, e `prp_mie` resta quella stretta dei pasti per persona.
\set ON_ERROR_STOP 1
do $$
declare f text;
begin
  foreach f in array array['public.cnd_dati(uuid,uuid,uuid)', 'public.cnd_miei()', 'public.prp_elenco(uuid)', 'public.prp_segna(uuid,text,text)'] loop
    assert pg_get_functiondef(f::regprocedure) !~ 'prp_ruolo|vista_il|''proposte'': true|"proposte": true|in \(''accettata'', ''altra_ora''\) then', 'ritorno: ' || f || ' è ancora quella della 0170';
  end loop;
  assert pg_get_functiondef('public.prp_mie(uuid,uuid)'::regprocedure) !~ '''sez''', 'ritorno: prp_mie è ancora quella della 0170';
  assert pg_get_functiondef('public.prp_mie(uuid,uuid)'::regprocedure) ~ 'pasti_ristretti_il', 'ritorno: prp_mie è tornata a prima dei pasti per persona';
end $$;
