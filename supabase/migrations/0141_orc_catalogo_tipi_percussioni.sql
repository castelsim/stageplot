-- 0141 · Orchestre: i tipi «persona» dell'editor per percussioni e batteria entrano nel catalogo strumenti.
-- Prima restavano «senza strumento in catalogo» e l'import dal palco li lasciava fuori dall'organico.
--
-- RITORNO INDIETRO (se serve annullare, a mano):
--   update public.orc_instruments set stageplot_types = array_remove(array_remove(array_remove(stageplot_types,'timpani2'),'timpani3'),'timpsingolo') where code = 'timpani';
--   update public.orc_instruments set stageplot_types = array_remove(stageplot_types,'batteristaR') where code = 'batteria';
--   update public.orc_instruments set stageplot_types = array_remove(stageplot_types,'percussionistaR') where code = 'percussioni';
--
-- Solo catalogo (nessun dato utente). Idempotente: si aggiunge un tipo solo se manca.
update public.orc_instruments
   set stageplot_types = stageplot_types || array(select t from unnest('{timpani2,timpani3,timpsingolo}'::text[]) t where t <> all (stageplot_types))
 where code = 'timpani';
update public.orc_instruments
   set stageplot_types = stageplot_types || array(select t from unnest('{batteristaR}'::text[]) t where t <> all (stageplot_types))
 where code = 'batteria';
update public.orc_instruments
   set stageplot_types = stageplot_types || array(select t from unnest('{percussionistaR}'::text[]) t where t <> all (stageplot_types))
 where code = 'percussioni';
