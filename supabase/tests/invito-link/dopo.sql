-- Dopo le righe RITORNO della 0169: le porte del link non ci sono più, il sito non le propone, chi era già entrato resta dentro e niente di prima è cambiato.
\set ON_ERROR_STOP 1
do $$ declare s text; begin
  select string_agg(x.cosa || ' ' || x.nome, ', ') into s from (
    (select * from prova.prima except select * from prova.ora) union all
    (select * from prova.ora except select * from prova.prima)) x
   -- restano le colonne (dati) e nient'altro
   where not (x.cosa = 'colonna' and x.nome in ('stageplot_condivisi.link', 'stageplot_condivisi.codice_impronta', 'stageplot_condivisi.etichetta'));
  assert s is null, 'ritorno: diverso da prima: ' || s;
  assert (select count(*) from public.stageplot_condivisi where link and stato = 'attivo') >= 1, 'la prova del ritorno non ha collaboratori entrati col link';
  assert public.cnd_membro('00000000-0000-0000-0000-000000000c33', '40000000-0000-0000-0000-000000000c01'), 'ritorno: chi era entrato deve restare dentro';
  assert t.u('00000000-0000-0000-0000-000000000c11', $q$select public.cnd_chi('40000000-0000-0000-0000-000000000c01')$q$) ->> 'link' = 'false', 'ritorno: il sito non deve proporre più il link';
end $$;
