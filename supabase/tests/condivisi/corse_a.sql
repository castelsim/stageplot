begin; select t.passo(:'c', 'a') \g /dev/null
select pg_sleep(2) \g /dev/null
commit;
