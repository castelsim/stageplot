-- banco usa-e-getta: ruoli, schema auth e tabella minima come in produzione (dati INVENTATI)
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid());
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
-- come Supabase: le tabelle nuove di public danno tutto a anon/authenticated/service_role (la migrazione deve toglierlo dove serve)
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
create table public.stageplot_projects (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 't', data jsonb not null default '{}', thumbnail text, venue_image text, deleted_at timestamptz,
  updated_at timestamptz not null default now(), share_token text);
alter table public.stageplot_projects enable row level security;
create policy "miei" on public.stageplot_projects for all to authenticated using (true) with check (true);
-- una riga già presente PRIMA della migrazione: il contatore parte dai byte di oggi
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000f0');
insert into public.stageplot_projects (user_id, thumbnail) values ('00000000-0000-0000-0000-0000000000f0', repeat('x', 98));   -- 98 + '{}' = 100 byte

-- cronologia del palco ridotta all'osso: la 0147 la legge quando un salvataggio sfora, e il suo limite duro vive su palco_spazio_ins (trigger creato in storico.sql)
create table public.stageplot_palco_storico (id bigserial primary key, user_id uuid not null, byte int not null);
