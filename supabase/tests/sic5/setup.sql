-- banco usa-e-getta: ruoli, schemi e tabelle minime (le funzioni sono quelle vere). Dati inventati.
create role anon nologin; create role authenticated nologin; create role service_role nologin;
create schema auth; create schema sicurezza;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
-- tipi e tabelle citati nelle firme / nei corpi delle funzioni (servono solo perché esistano; i corpi girano solo dopo la guardia)
create table public.orc_quotes (id uuid primary key);
create table public.mcp_chiavi (id uuid primary key default gen_random_uuid(), user_id uuid not null, revocata_il timestamptz);
create table public.orc_invitations (id uuid primary key);
create table public.orc_musicians (id uuid primary key);
create table public.orc_teams (id uuid primary key);
create table public.bgl_prenotazioni (id uuid primary key); create table public.bgl_eventi (id uuid primary key);
create function public.orc_member_role(uuid) returns text language sql as $$ select null::text $$;  -- usata negli inizializzatori di DECLARE (girano prima della guardia: sola lettura)
create role authenticator nologin;
