-- Schema minimo (colonne e vincoli come la 0044) per provare il trigger dei posti su un Postgres usa-e-getta.
-- Le tabelle della storia, la sua guardia append-only, orc_assign_slot e orc_release_slot sono quelle VERE (le aggiunge banco.sh dalle migrazioni).
create role anon nologin; create role authenticated nologin;
create schema auth;
create function auth.uid() returns uuid language sql as $$ select '00000000-0000-0000-0000-0000000000aa'::uuid $$;
create table public.orc_musicians (id uuid primary key default gen_random_uuid(), org_id uuid not null, deleted_at timestamptz);
create function public.orc_is_staff(org uuid) returns boolean language sql as $$ select true $$;
create function public.orc_production_org(pid uuid) returns uuid language sql as $$ select '00000000-0000-0000-0000-0000000000bb'::uuid $$;
create table public.orc_productions (id uuid primary key default gen_random_uuid());
create table public.orc_staffing_roles (
  id uuid primary key default gen_random_uuid(),
  production_id uuid not null,
  seats integer not null default 1,
  constraint orc_staffing_roles_seats_chk check (seats between 0 and 200)
);
create table public.orc_staffing_slots (
  id uuid primary key default gen_random_uuid(),
  role_id uuid not null references public.orc_staffing_roles(id) on delete cascade,
  production_id uuid not null,
  seat_no integer not null,
  musician_id uuid references public.orc_musicians(id) on delete set null,
  status text not null default 'open',
  updated_at timestamptz not null default now(),
  unique (role_id, seat_no),
  constraint orc_staffing_slots_status_chk check (status in ('open','invited','confirmed','reserve','replaced','cancelled'))
);
