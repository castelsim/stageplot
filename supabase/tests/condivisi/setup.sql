-- ciò che il banco `spazi` non ha: indirizzi degli account, immagini vive, e i permessi che Supabase dà DI SERIE a ogni tabella e funzione nuova (così le revoche si provano davvero)
alter table auth.users add column email text, add column email_confirmed_at timestamptz, add column raw_user_meta_data jsonb;
create table public.mcp_link_vivi (id uuid primary key default gen_random_uuid(), project_id uuid not null references public.stageplot_projects(id) on delete cascade, revocato_il timestamptz);
grant usage on schema public, auth to anon, authenticated, service_role;
grant execute on all functions in schema auth to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
alter table public.stageplot_projects enable row level security;
create policy "progetti del proprietario" on public.stageplot_projects for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.stageplot_projects to authenticated, service_role;
