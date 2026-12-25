-- O-3 (caccia errori Orchestre, 25/12/2026, difetto #8): i numeri dei posti non cambiano più.
-- NUMERO PROVVISORIO: il numero libero lo dà l'ordine di merge (0143 = Q7 Cestino, 0144 = MCP E2a).
--
-- Prima (0044): riducendo i posti di un ruolo si toglievano i posti aperti dal numero più alto e poi si
-- RINUMERAVANO tutti i rimasti, anche quelli occupati: con i posti 1 e 3 occupati e il 2 aperto, scendere a 2 posti
-- faceva diventare «posto 2» chi era «posto 3» (un numero già detto al musicista o stampato non tornava).
-- Ora: nessuna rinumerazione.
--   · si tolgono solo i posti APERTI con numero oltre i nuovi posti;
--   · se un posto occupato ha un numero oltre i nuovi posti, il cambio è rifiutato («prima liberalo»);
--   · se mancano numeri tra 1 e i posti (per esempio dopo un vecchio taglio), si riaprono quelli mancanti.
-- Stessa firma, stesso trigger, stesse regole di accesso della 0044/0067: si ridefinisce solo il corpo.

create or replace function public.orc_roles_sync_slots()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  oltre int;
begin
  select min(s.seat_no) into oltre from public.orc_staffing_slots s
   where s.role_id = new.id and s.status <> 'open' and s.seat_no > new.seats;
  if oltre is not null then
    raise exception 'il posto % è occupato: prima liberalo', oltre using errcode = '23514';
  end if;
  delete from public.orc_staffing_slots s where s.role_id = new.id and s.status = 'open' and s.seat_no > new.seats;
  insert into public.orc_staffing_slots (role_id, production_id, seat_no)
    select new.id, new.production_id, g from generate_series(1, new.seats) g
     where not exists (select 1 from public.orc_staffing_slots s where s.role_id = new.id and s.seat_no = g);
  return new;
end $$;

revoke execute on function public.orc_roles_sync_slots() from public, anon;
