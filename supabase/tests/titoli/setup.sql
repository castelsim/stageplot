-- in più rispetto al banco degli spazi (auth, ruoli, mcp_*, stageplot_projects minima): colonne di produzione e tabelle minime che la 0127 e la 0143 nominano
alter table public.stageplot_projects add column if not exists is_locked boolean not null default false;
alter table public.stageplot_projects add column if not exists created_at timestamptz not null default now();
alter table public.stageplot_projects add column if not exists schema_version integer not null default 1;
alter table public.stageplot_projects add column if not exists thumbnail text;
create table if not exists public.analytics_events (created_at timestamptz);
create table if not exists public.feedback_throttle (window_start timestamptz);
create table if not exists public.landing_throttle (window_start timestamptz);
create table if not exists public.bgl_throttle (window_start timestamptz);
create table if not exists public.bgl_eventi (id uuid primary key default gen_random_uuid(), inizio timestamptz, project_id uuid);
create table if not exists public.bgl_prenotazioni (id uuid primary key default gen_random_uuid(), evento_id uuid, nome text, cognome text, email text, email_norm text, token_hash text, ip_hash text, anonimizzata_il timestamptz);
create table if not exists public.stageplot_dept_assign (id uuid primary key default gen_random_uuid(), project_id uuid not null);
create table if not exists public.stageplot_item_contacts (project_id uuid not null, item_id text not null, primary key (project_id, item_id));
create table if not exists public.sp_requests (id uuid primary key default gen_random_uuid(), project_id uuid not null);
create table if not exists public.consultation_requests (id uuid primary key default gen_random_uuid(), project_id uuid);
create table if not exists public.orc_stageplot_links (id uuid primary key default gen_random_uuid(), project_id uuid not null);
