-- «due indirizzi»: la seconda sessione arriva quando l'account ha già l'altro indirizzo
select case when :'c' = 'due_indirizzi' then 'update auth.users set email = ''secondo@esempio.test'' where id = ''00000000-0000-0000-0000-0000000000b1''' else 'set lock_timeout = ''30s''' end \gexec
select t.passo(:'c', 'b') \g /dev/null
