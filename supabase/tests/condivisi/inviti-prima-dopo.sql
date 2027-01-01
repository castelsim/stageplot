do $t$ declare v text; begin
  select string_agg(u.email, ' ' order by u.email) into v from auth.users u join public.stageplot_mail_no n on n.impronta = public.cnd_impronta_mail(u.email) and n.titolare = '00000000-0000-0000-0000-000000000707' and n.perche = 'rifiuto';
  assert v = 'prima-1@esempio.test prima-4@esempio.test prima-6@esempio.test', 'i «No» di prima: ' || coalesce(v, 'nessuno');
  assert (select count(*) from public.stageplot_mail_no where titolare in ('00000000-0000-0000-0000-000000000707', '00000000-0000-0000-0000-000000000708')) = 3, 'nessun altro blocco';
end $t$;
