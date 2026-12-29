-- Ritorno COMPLETO della 0157 (di norma basta l'interruttore a 0). Il testo della scheda non si tocca: è già quello giusto.
-- Prima si riportano le sei porte alla 0125 e la guardia del ripristino alla 0133 (stesso corpo), poi si tolgono funzioni, righe e interruttore.
update public.mcp_impostazioni set valore = 0 where chiave = 'spazi_orari';
do $$
declare f record;
begin
  for f in select pg_get_functiondef(p.oid) as d from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
            and p.proname in ('spazio_leggi', 'mcp_spazio_leggi', 'mcp_utente_spazio_leggi', 'spazio_modifica', 'mcp_spazio_modifica', 'mcp_utente_spazio_modifica', 'sch_ripristina_per') loop
    execute replace(replace(replace(f.d, 'public.sp_leggi_quale(', 'public.sp_leggi_per('), 'public.sp_modifica_quale(', 'public.sp_modifica_per('), 'public.sp_orari_ripristina(', 'public.sch_ripristina_per_int(');
  end loop;
  drop trigger if exists sp_orari_ripristino on public.stageplot_scheda_storico;
  for f in select p.oid::regprocedure as d from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and (p.proname like 'sp\_orari\_%' or p.proname in ('sp_leggi_quale', 'sp_modifica_quale')) loop
    execute 'drop function ' || f.d;
  end loop;
end $$;
drop table if exists public.sp_orari_prova;   -- 0162
delete from public.stageplot_spazi where spazio = 'orari';
alter table public.stageplot_spazi drop constraint stageplot_spazi_spazio_check;
alter table public.stageplot_spazi add constraint stageplot_spazi_spazio_check check (spazio in ('scaletta', 'organico'));
delete from public.mcp_impostazioni where chiave = 'spazi_orari';
