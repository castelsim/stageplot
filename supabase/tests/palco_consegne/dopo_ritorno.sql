do $t$
begin
  assert to_regprocedure('public.palco_consegne_mie(uuid)') is null, 'la funzione è rimasta';
  assert to_regprocedure('public.palco_esportata_scena(uuid,text,jsonb)') is not null and to_regprocedure('public.palco_condivisa_scena(uuid,jsonb,text)') is not null, 'la 0149 non si tocca';
end $t$;
