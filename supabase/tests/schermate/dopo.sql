-- Dopo le righe RITORNO di 0168 e 0169: niente di nuovo resta, e la scheda si salva senza il suo trigger.
\set ON_ERROR_STOP 1
do $$ begin
  assert (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname in ('cnd_pasto_tocca', 'cnd_pasto_scritto', 'cnd_pasto_quando', 'cnd_pasti_scritti', 'cnd_pasti_casa', 'cnd_pasti_spariti') or (p.proname, p.pronargs) in (('cnd_invita', 6), ('cnd_cambia', 5), ('cnd_anteprima', 5), ('cnd_rubrica_salva', 5)))) = 0, 'ritorno: restano funzioni';
  assert (select count(*) from pg_trigger where tgname = 'cnd_pasti_spariti') = 0, 'ritorno: resta il trigger';
end $$;
