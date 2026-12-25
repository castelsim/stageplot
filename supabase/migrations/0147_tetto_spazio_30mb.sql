-- 0147 — Tetto di spazio per account: da 300 MB a 30 MB (decisione D2 di Simone, 25/12/2026).
--
-- PERCHÉ: Supabase è sul piano gratuito (500 MB di database in tutto) e oggi il DB pesa ~108 MB; le planimetrie stanno come base64
-- in `venue_image` (30 MB su 36 progetti, la più grande 9,7 MB). Con 300 MB un solo account poteva riempire mezzo database.
-- Misura in produzione (sola lettura, 25/12/2026, stesso conteggio della 0124: data + thumbnail + venue_image, Cestino compreso):
-- 117 account con progetti, il più grande ~25,9 MB, mediana ~66 KB → NESSUN account oltre i 30 MB: nessuno resta bloccato.
--
-- COSA: ridefinisce SOLO la funzione del tetto della 0124. Il trigger la richiama a ogni scrittura e il messaggio d'errore calcola i MB
-- da lì: «spazio dell'account esaurito (30 MB)». Nessun dato toccato, nessun ricalcolo.
--
-- RITORNO INDIETRO (in testa, come da regola):
--   create or replace function public.stageplot_spazio_tetto() returns bigint language sql immutable set search_path = '' as $$ select (300::bigint * 1024 * 1024) $$;

create or replace function public.stageplot_spazio_tetto()
returns bigint language sql immutable set search_path = '' as $$ select (30::bigint * 1024 * 1024) $$;
