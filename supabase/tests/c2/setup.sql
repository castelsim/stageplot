-- banco usa-e-getta di C2: ruoli, schemi e tabelle minime (le funzioni provate sono quelle VERE della migrazione 0137). Dati inventati.
create role anon nologin; create role authenticated nologin; create role service_role nologin;
create schema auth; create schema sicurezza;
create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
create table auth.users (id uuid primary key, created_at timestamptz not null default now());
create table public.mcp_impostazioni (chiave text primary key, valore integer);
create table public.mcp_abilitati (user_id uuid primary key);
create table public.mcp_render_nuovi (giorno date not null, chiave text not null, n integer not null default 0 check (n >= 0), primary key (giorno, chiave));
create table public.mcp_render_uso (user_id uuid not null, quando timestamptz not null default now());
create table public.stageplot_projects (id uuid primary key, user_id uuid, title text, data jsonb, venue_image jsonb, deleted_at timestamptz);
create table public.mcp_link_vivi (id uuid primary key default gen_random_uuid(), hash_in_corso text, in_corso_fino timestamptz);
create function sicurezza.oauth_ammessi() returns text[] language sql immutable set search_path = '' as $$ select array['POST /rpc/mcp_utente_render_conta']::text[] $$;
-- chi sta chiamando (le porte vere verificano chiave o token: qui un'identità fissa, scelta dal test)
create table public.c2_chi (u uuid);
create function public.mcp_utente_apri() returns jsonb language sql as $$ select jsonb_build_object('ok', true, 'user_id', (select u from public.c2_chi)) $$;
create function public.mcp_chiave_apri(p_chiave text) returns jsonb language sql as $$ select jsonb_build_object('ok', true, 'user_id', (select u from public.c2_chi)) $$;
create function public.mcp_vivo_segreto_ok(p_segreto text) returns boolean language sql as $$ select p_segreto = 'segreto-finto' $$;
create function public.mcp_link_vivo_risolvi(p_codice text) returns jsonb language sql as $$
  select jsonb_build_object('ok', true, 'link_id', (select id from public.mcp_link_vivi limit 1), 'uid', (select u from public.c2_chi)) $$;
