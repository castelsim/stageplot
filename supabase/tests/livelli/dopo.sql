-- Dopo il ritorno: le porte nuove non ci sono, il link torna a «guarda» e col vincolo, le funzioni di prima rispondono.
\set ON_ERROR_STOP 1
do $$ begin
  assert to_regprocedure('public.cnd_livello(uuid,text)') is null and to_regprocedure('public.cnd_diretto(uuid,uuid,text[],text)') is null and to_regprocedure('public.cnd_lavorato(uuid)') is null
     and to_regprocedure('public.cnd_link_crea(uuid,uuid,uuid,text[],text,text,text)') is null and to_regprocedure('public.prp_livelli()') is null, 'ritorno: restano funzioni';
  assert not exists (select 1 from public.stageplot_condivisi where link and (livello <> 'guarda' or auto_accetta)), 'ritorno: link sopra guarda';
  assert pg_get_functiondef('public.cnd_membro(uuid,uuid)'::regprocedure) !~ 'destinatario' and pg_get_functiondef('public.cnd_chi(uuid)'::regprocedure) !~ 'chiede_modifica'
     and pg_get_functiondef('public.cnd_miei()'::regprocedure) !~ 'finestra' and pg_get_functiondef('public.prp_elenco(uuid)'::regprocedure) !~ 'da_confermare'
     and pg_get_functiondef('public.prp_mie(uuid,uuid)'::regprocedure) !~ 'subito', 'ritorno: le funzioni sono ancora nuove';
  assert pg_get_functiondef('public.cnd_invitato(uuid,uuid)'::regprocedure) !~ 'destinatario', 'ritorno: cnd_invitato è ancora nuova';
  assert exists (select 1 from pg_constraint where conname = 'stageplot_condivisi_link_guarda' and pg_get_constraintdef(oid) ~ 'livello = ''guarda'''), 'ritorno: il vincolo del link';
end $$;
