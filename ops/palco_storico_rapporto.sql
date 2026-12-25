-- Rapporto della cronologia del palco (E1): da lanciare in sola lettura (ops/sp-db.sh) a mano o dal rapporto quotidiano.
-- 1) errori del trigger degli ultimi 14 giorni (dovrebbe essere vuoto: ogni riga è un salvataggio che NON ha potuto scrivere o potare il suo punto)
select giorno, n as errori from public.palco_storico_errori where giorno > current_date - 14 order by giorno desc;
-- 2) peso della cronologia: punti, MB, i 5 account più pesanti (solo numeri, nessun nome)
select count(*) as punti, round(sum(byte) / 1048576.0, 1) as mb, count(distinct project_id) as progetti, count(distinct user_id) as account from public.stageplot_palco_storico;
select row_number() over (order by sum(byte) desc) as n, count(*) as punti, round(sum(byte) / 1048576.0, 1) as mb
  from public.stageplot_palco_storico group by user_id order by sum(byte) desc limit 5;
-- 3) punti per fonte e per tipo (quanti dall'editor, quanti dagli agenti)
select fonte, tipo, count(*) as punti from public.stageplot_palco_storico group by fonte, tipo order by punti desc;
