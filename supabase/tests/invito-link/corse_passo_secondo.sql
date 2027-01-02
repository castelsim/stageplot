\set ON_ERROR_STOP 1
insert into prova.corse values (:'c', t.srv(format('select public.cnd_link_accetta(%L, %L)', repeat('9', 64), '00000000-0000-0000-0000-000000000c33'))) \g /dev/null
