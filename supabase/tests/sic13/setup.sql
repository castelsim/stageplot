-- banco usa-e-getta di sic_13: ruoli, schemi e tabelle minime (le funzioni e la tabella dei link sono quelle vere, dalle migrazioni). Dati inventati.
create role anon nologin; create role authenticated nologin; create role service_role nologin;
create schema auth; create schema sicurezza;
create table auth.users (id uuid primary key, created_at timestamptz not null default now());
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create table public.stageplot_projects (id uuid primary key default gen_random_uuid(), user_id uuid not null, title text, data jsonb, venue_image text,
  updated_at timestamptz not null default now(), deleted_at timestamptz);
create table public.mcp_abilitati (user_id uuid primary key);
create table public.mcp_bloccati (user_id uuid primary key);
create table public.mcp_impostazioni (chiave text primary key, valore integer not null);
create table public.mcp_render_nuovi (giorno date not null, chiave text not null, n integer not null default 0, primary key (giorno, chiave),
  constraint mcp_render_nuovi_chiave_check check (chiave ~ '^(g|r|v|n|u:[0-9a-f-]{36})$'));
