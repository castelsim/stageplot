-- 0150 — «Professionisti in zona», lotto 2 (rifiniture): fusioni di comuni.
-- RITORNO INDIETRO: `drop function if exists public.pro_comuni_fusione(text[], text);` (la funzione non tocca altro; le schede già spostate restano sul comune nuovo).
-- NUMERO PROVVISORIO (25/12/2026): main è a 0128, la 0129 è di L9a e altre sessioni usano 0130-0133 in prova; 0150 è volutamente lontano. Il definitivo lo dà la regia al momento del merge.
--
-- Perché: ogni anno l'ISTAT fonde alcuni comuni (i vecchi codici spariscono, ne nasce uno nuovo). `pro_profili.comune_istat` ha una
-- chiave esterna su `geo_comuni`: non si può togliere dal dato un comune vecchio finché qualche scheda lo usa (è voluto: nessuna
-- scheda resta senza luogo). Questa funzione fa le due cose insieme, in una sola transazione: sposta le schede dei comuni vecchi
-- sul comune nuovo (che deve già esistere in `geo_comuni`: lo porta la migrazione dei dati) e toglie i comuni vecchi.
-- Uso: la migrazione che aggiorna i comuni la chiama come ultimo passo, p.es.
--   select public.pro_comuni_fusione(array['012345','012346'], '012999');
-- Chi la chiama: solo il lato server (service_role, migrazioni, SQL di manutenzione). Né l'anonimo né un utente con account.
-- Effetto sulle schede: cambia SOLO `comune_istat` (il trigger `pro_profili_aggiorna` muove `aggiornato_il`, ed è corretto: il dato è cambiato).
-- Se qualcosa non torna (nessun comune vecchio, nuovo sconosciuto, nuovo tra i vecchi, codici non a 6 cifre) l'errore ferma tutto: niente a metà.
-- Idempotente.

create or replace function public.pro_comuni_fusione(p_vecchi text[], p_nuovo text)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare n integer;
begin
  if p_vecchi is null or cardinality(p_vecchi) = 0 then raise exception 'fusione_senza_vecchi' using errcode = 'P0001'; end if;
  if exists (select 1 from unnest(p_vecchi) v where v is null or v !~ '^[0-9]{6}$') or p_nuovo is null or p_nuovo !~ '^[0-9]{6}$' then
    raise exception 'fusione_codice_non_valido' using errcode = 'P0001';
  end if;
  if p_nuovo = any(p_vecchi) then raise exception 'fusione_nuovo_tra_i_vecchi' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.geo_comuni where istat = p_nuovo) then raise exception 'fusione_nuovo_sconosciuto' using errcode = 'P0001'; end if;
  update public.pro_profili set comune_istat = p_nuovo where comune_istat = any(p_vecchi);
  get diagnostics n = row_count;
  delete from public.geo_comuni where istat = any(p_vecchi);
  return n;   -- quante schede sono state spostate
end $$;

revoke all on function public.pro_comuni_fusione(text[], text) from public, anon, authenticated;
grant execute on function public.pro_comuni_fusione(text[], text) to service_role;
