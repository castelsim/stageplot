-- Schema minimo (colonne e vincoli come la 0044) per provare il trigger dei posti su un Postgres usa-e-getta.
create role anon nologin; create role authenticated nologin;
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
  status text not null default 'open',
  unique (role_id, seat_no),
  constraint orc_staffing_slots_status_chk check (status in ('open','invited','confirmed','reserve','replaced','cancelled'))
);
