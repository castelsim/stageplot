-- O-3 (caccia errori Orchestre, 25/12/2026, difetto #8): i numeri dei posti non cambiano più.
-- NUMERO PROVVISORIO: il numero libero lo dà l'ordine di merge (0143 = Q7 Cestino, 0144 = MCP E2a).
--
-- Prima (0044): riducendo i posti di un ruolo si toglievano i posti aperti dal numero più alto e poi si
-- RINUMERAVANO tutti i rimasti, anche quelli occupati: con i posti 1 e 3 occupati e il 2 aperto, scendere a 2 posti
-- faceva diventare «posto 2» chi era «posto 3» (un numero già detto al musicista o stampato non tornava).
-- Ora: nessuna rinumerazione e nessuna cancellazione.
--   · i posti APERTI con numero oltre i nuovi posti passano a «cancelled» (non si cancellano: la loro storia in
--     orc_slot_events è append-only anche in cascata, 0044/0088, e serve alle statistiche delle 0045 e 0047);
--   · se un posto occupato (né aperto né annullato) ha un numero oltre i nuovi posti, il cambio è rifiutato
--     («prima liberalo»): è un rifiuto NUOVO, prima quella riduzione passava rinumerando;
--   · quando i posti aumentano, i «cancelled» con numero entro i nuovi posti si riaprono, poi si creano i numeri mancanti.
-- Stessa firma, stesso trigger, stessi permessi della 0044/0067: si ridefinisce solo il corpo.

create or replace function public.orc_roles_sync_slots()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  oltre int;
begin
  -- due modifiche contemporanee dello stesso ruolo si mettono in fila
  perform 1 from public.orc_staffing_slots where role_id = new.id for update;
  select min(s.seat_no) into oltre from public.orc_staffing_slots s
   where s.role_id = new.id and s.status not in ('open', 'cancelled') and s.seat_no > new.seats;
  if oltre is not null then
    raise exception 'il posto % è occupato: prima liberalo', oltre using errcode = '23514';
  end if;
  update public.orc_staffing_slots s set status = 'cancelled'
   where s.role_id = new.id and s.status = 'open' and s.seat_no > new.seats;
  update public.orc_staffing_slots s set status = 'open'
   where s.role_id = new.id and s.status = 'cancelled' and s.seat_no <= new.seats;
  insert into public.orc_staffing_slots (role_id, production_id, seat_no)
    select new.id, new.production_id, g from generate_series(1, new.seats) g
     where not exists (select 1 from public.orc_staffing_slots s where s.role_id = new.id and s.seat_no = g);
  return new;
end $$;

revoke execute on function public.orc_roles_sync_slots() from public, anon;
