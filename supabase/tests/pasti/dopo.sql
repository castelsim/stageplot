-- Dopo le righe RITORNO della 0168: chi era su «solo dove è segnato» non vede i pasti, né con le funzioni nuove né con quelle vecchie.
\set ON_ERROR_STOP 1
do $$ begin
  assert (select count(*) from public.stageplot_condivisi where pasti_solo) >= 2, 'la prova del ritorno non ha inviti su «solo»';
  assert (select count(*) from public.stageplot_condivisi where pasti_solo and stato in ('invitato', 'attivo') and 'pasti' = any(parti)) = 0, 'ritorno: qualcuno vede di nuovo i pasti';
  assert (select count(*) from public.mcp_impostazioni where chiave = 'condivisi_pasti') = 0, 'ritorno: resta l''interruttore';
end $$;
