-- La fotografia prima della 0169: `dopo.sql` la confronta dopo il ritorno indietro.
create schema prova;
create view prova.ora as
  select 'funzione' as cosa, p.oid::regprocedure::text as nome,
         coalesce((select string_agg(r, ',' order by r) from unnest(array['anon', 'authenticated', 'service_role']) r where has_function_privilege(r, p.oid, 'execute')), '') as com_e
    from pg_proc p where p.pronamespace = 'public'::regnamespace
  union all select 'colonna', table_name || '.' || column_name, data_type from information_schema.columns where table_schema = 'public';
create table prova.prima as select * from prova.ora;
