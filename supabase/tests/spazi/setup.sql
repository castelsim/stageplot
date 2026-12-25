-- banco usa-e-getta: schemi minimi + tabelle minime (le funzioni apri e la 0114 sono quelle vere)
create role anon nologin; create role authenticated nologin; create role service_role nologin;
create schema auth; create schema sicurezza;
create table auth.users (id uuid primary key default gen_random_uuid());
create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid not null);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create table public.mcp_abilitati (user_id uuid primary key references auth.users(id), creato_il timestamptz not null default now());
create table public.mcp_bloccati (user_id uuid primary key references auth.users(id), motivo text, creato_il timestamptz default now());
create table public.mcp_chiavi (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id), impronta text not null unique,
  prefisso text, nome text, creata_il timestamptz default now(), usata_il timestamptz, revocata_il timestamptz, scade_il timestamptz);
create table public.mcp_uso (chiave_id uuid not null references public.mcp_chiavi(id), minuto timestamptz not null, n integer not null default 0, primary key (chiave_id, minuto));
create table public.mcp_uso_utente (user_id uuid not null references auth.users(id), minuto timestamptz not null, n integer not null default 0, primary key (user_id, minuto));
create table public.stageplot_projects (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id), title text, data jsonb, venue_image jsonb,
  deleted_at timestamptz, updated_at timestamptz not null default now(), share_token text);
create table public.mcp_impostazioni (chiave text primary key check (chiave ~ '^[a-z_]{1,40}$'), valore integer not null check (valore >= 0 and valore <= 100000));
