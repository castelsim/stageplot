-- banco usa-e-getta di Q7: schemi e tabelle minime; `mcp_chiave_apri` / `mcp_utente_apri` sono le funzioni vere (copia in ../scheda/apri.sql); il trigger 0011 e la 0143 sono i file veri.
create role anon nologin; create role authenticated nologin; create role service_role nologin; create role authenticator nologin;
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
-- come in produzione (0008 + 0012): created_at/updated_at con default now(), blocco e link di condivisione
create table public.stageplot_projects (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id), title text not null, data jsonb not null,
  schema_version integer not null default 1, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz,
  thumbnail text, share_token text, is_locked boolean not null default false, venue_image jsonb);
grant select, insert, update on public.stageplot_projects to authenticated, service_role;
-- la guardia 0023 (consulenza attiva) è un trigger che solleva 23503: qui un sostituto con lo stesso codice, comandato da una tabella
create table public.finta_consulenza (project_id uuid primary key);
create function public.finta_guardia() returns trigger language plpgsql as $$
begin
  if old.deleted_at is null and new.deleted_at is not null and exists (select 1 from public.finta_consulenza c where c.project_id = old.id) then
    raise exception using errcode = '23503', message = 'stageplot: project has an active consultation';
  end if;
  return new;
end $$;
create trigger finta_guardia_t before update of deleted_at on public.stageplot_projects for each row execute function public.finta_guardia();

-- tabelle con `project_id` dove sta il lavoro umano (colonne minime; in produzione sono quelle delle migrazioni 0016, 0017, 0034, 0072, 0002/0003, 0049)
create table public.stageplot_scheda_storico (id bigint generated always as identity primary key, project_id uuid not null references public.stageplot_projects(id) on delete cascade,
  fonte text not null check (fonte in ('app','chiave','mcp')), tipo text not null check (tipo in ('scrittura','nota','ripristino','riempimento')));
create table public.stageplot_dept_assign (id uuid primary key default gen_random_uuid(), project_id uuid not null);
create table public.stageplot_item_contacts (project_id uuid not null, item_id text not null, primary key (project_id, item_id));
create table public.sp_requests (id uuid primary key default gen_random_uuid(), project_id uuid not null references public.stageplot_projects(id) on delete cascade);
create table public.bgl_eventi (id uuid primary key default gen_random_uuid(), project_id uuid references public.stageplot_projects(id) on delete set null);
create table public.consultation_requests (id uuid primary key default gen_random_uuid(), project_id uuid references public.stageplot_projects(id) on delete set null);
create table public.orc_stageplot_links (id uuid primary key default gen_random_uuid(), project_id uuid not null);
