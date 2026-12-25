-- Fissa il tetto a 30 MB (0147, decisione D2). Gira PRIMA di tests.sql, che poi abbassa il tetto a 1000 byte per i casi al byte.
do $t$
begin
  assert public.stageplot_spazio_tetto() = 31457280, 'il tetto deve essere 30 MB: ' || public.stageplot_spazio_tetto();
end $t$;
