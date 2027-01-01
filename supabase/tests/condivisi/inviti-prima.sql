-- I «No» detti prima della 0166: si scrivono le righe già chiuse, si rilancia la migrazione e si guarda chi è rimasto bloccato. Solo dati inventati.
delete from public.stageplot_mail_no;
insert into auth.users (id, email, email_confirmed_at) select ('00000000-0000-0000-0000-00000000070' || n)::uuid, 'prima-' || n || '@esempio.test', now() from generate_series(1, 8) n;   -- 7 e 8 sono i titolari
insert into public.stageplot_projects (id, user_id, title, data) select ('10000000-0000-0000-0000-00000000070' || n)::uuid, ('00000000-0000-0000-0000-00000000070' || u)::uuid, 'Serata di prova', '{"_doc":1}'::jsonb
  from (values (1, 7), (2, 7), (3, 8)) x(n, u);
insert into public.stageplot_condivisi (project_id, email, user_id, parti, stato, risposto_il, chiuso_il)
  select ('10000000-0000-0000-0000-00000000070' || p)::uuid, coalesce(m, 'prima-' || n || '@esempio.test'), ('00000000-0000-0000-0000-00000000070' || n)::uuid, '{palco}', s, now() - r * interval '1 day', now() - c * interval '1 day'
    from (values
      (1, 1, null, 'rifiutato', 9, 9),                                                     -- 1: ha detto no e basta
      (2, 1, null, 'rifiutato', 9, 9), (2, 2, null, 'attivo', 1, null),                    -- 2: no, poi sì allo stesso titolare
      (3, 1, null, 'rifiutato', 9, 9), (3, 2, null, 'uscito', 5, 2),                       -- 3: no, poi sì, poi è uscito
      (4, 1, null, 'attivo', 9, null), (4, 2, null, 'rifiutato', 1, 1),                    -- 4: sì, poi no a un altro concerto
      (5, 1, null, 'attivo', 9, null), (5, 1, 'prima.cinque@esempio.test', 'rifiutato', 1, 1),   -- 5: già dentro, il secondo invito si è chiuso da solo
      (6, 1, null, 'rifiutato', 9, 9), (6, 3, null, 'attivo', 1, null)                     -- 6: no a un titolare, sì a un altro
    ) x(n, p, m, s, r, c);
