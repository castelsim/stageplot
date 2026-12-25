-- 0142 (25/12/2026; numero PROVVISORIO: il definitivo lo dà l'ordine di merge) — ACCENSIONE della cronologia del palco (migrazione E1, «palco_storico», PR #429, spenta di serie).
-- Via libera di Simone il 25/12/2026: la privacy (§ 10) ora dice «Conserviamo per 30 giorni copie delle versioni precedenti del palco dei tuoi progetti…».
-- Idempotente: se la riga c'è la porta a 1, se manca (ordine di merge diverso) la crea a 1; rilanciarla non cambia nulla.
--
-- RITORNO INDIETRO (basta questo, subito; i punti già scritti restano e la potatura notturna continua):
--   update public.mcp_impostazioni set valore = 0 where chiave = 'palco_storico';
--   (altri passi, solo se serve: ops/palco_storico_ritorno_indietro.sql)
set lock_timeout = '5s';

insert into public.mcp_impostazioni (chiave, valore) values ('palco_storico', 1)
on conflict (chiave) do update set valore = 1;
