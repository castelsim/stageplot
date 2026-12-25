-- colonne e tabelle in più rispetto al banco della scheda (che fornisce auth, ruoli, mcp_*, stageplot_projects minima)
alter table public.stageplot_projects add column if not exists is_locked boolean not null default false;
alter table public.stageplot_projects add column if not exists created_at timestamptz not null default now();
alter table public.stageplot_projects add column if not exists thumbnail text;
create table if not exists public.mcp_impostazioni (chiave text primary key, valore integer not null);   -- 0114: gli interruttori
-- tabelle minime per la pulizia quotidiana (0072): stageplot_purge_expired le tocca
create table public.analytics_events (created_at timestamptz);
create table public.feedback_throttle (window_start timestamptz);
create table public.landing_throttle (window_start timestamptz);
create table public.bgl_throttle (window_start timestamptz);
create table public.bgl_eventi (id uuid primary key default gen_random_uuid(), inizio timestamptz);
create table public.bgl_prenotazioni (id uuid primary key default gen_random_uuid(), evento_id uuid, nome text, cognome text, email text, email_norm text,
  token_hash text, ip_hash text, anonimizzata_il timestamptz);
