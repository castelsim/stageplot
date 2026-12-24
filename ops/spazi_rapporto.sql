-- Rapporto in SOLA LETTURA (N8-1, 24/12/2026): per ogni progetto con scheda, la scaletta e l'organico del DOCUMENTO (scena attiva) contro le righe delle sezioni della SCHEDA.
-- Serve alla regia prima di accendere l'interruttore `spazi` (mcp_impostazioni): dove le due fonti sono diverse il riempimento degli spazi sceglie la scheda (decisione di Simone, 24/12 12:15),
-- e la regia decide caso per caso se va bene. Esce SOLO: id del progetto, conteggi, posizione della prima differenza. Mai un titolo, un nome o un testo.
-- Uso:  ops/sp-db.sh -f ops/spazi_rapporto.sql   (o psql in sola lettura). Non scrive niente; funziona prima e dopo la migrazione degli spazi.
with prog as (
  select p.id, public.ev_stato_attivo(p.data) as st
    from public.stageplot_projects p
   where p.deleted_at is null and exists (select 1 from public.stageplot_schede s where s.project_id = p.id)
),
doc_scaletta as (   -- le voci non vuote del pannello, nell'ordine, come le legge il riempimento (un brano senza niente scritto non conta)
  select g.id, array_agg(lower(btrim(coalesce(z.val ->> 'titolo', ''))) order by z.o) as titoli
    from prog g
    cross join lateral jsonb_array_elements(case when jsonb_typeof(g.st -> 'scaletta') = 'array' then g.st -> 'scaletta' else '[]'::jsonb end) with ordinality z(val, o)
   where jsonb_typeof(z.val) = 'object'
     and not (coalesce(z.val ->> 'tipo', 'brano') not in ('intro', 'pausa', 'bis', 'cambio')
              and btrim(coalesce(z.val ->> 'titolo', '')) = '' and btrim(coalesce(z.val ->> 'durata', '')) = '' and btrim(coalesce(z.val ->> 'note', '')) = '')
   group by g.id
),
sch_scaletta as (   -- le righe di dati della tabella della sezione (dopo intestazione e trattini), titolo in minuscolo senza « (BIS)»
  select s.project_id as id, array_agg(lower(btrim(regexp_replace(split_part(r.riga, '|', 3), '\(\s*bis\s*\)\s*$', '', 'i'))) order by r.o) as titoli
    from public.stageplot_scheda_sezioni s
    cross join lateral unnest(string_to_array(s.testo, E'\n')) with ordinality r(riga, o)
   where s.sezione = 'scaletta' and r.o > 2 and btrim(r.riga) like '|%'
   group by s.project_id
),
doc_org as (
  select g.id, count(*) as n
    from prog g
    cross join lateral jsonb_array_elements(case when jsonb_typeof(g.st -> 'items') = 'array' then g.st -> 'items' else '[]'::jsonb end) z(val)
   where jsonb_typeof(z.val) = 'object' and btrim(coalesce(z.val ->> 'persona', '')) <> ''
   group by g.id
),
sch_org as (
  select s.project_id as id, count(*) as n
    from public.stageplot_scheda_sezioni s
    cross join lateral unnest(string_to_array(s.testo, E'\n')) with ordinality r(riga, o)
   where s.sezione = 'organico' and r.o > 2 and btrim(r.riga) like '|%'
   group by s.project_id
)
select g.id as progetto,
       coalesce(cardinality(d.titoli), 0) as scaletta_documento, coalesce(cardinality(c.titoli), 0) as scaletta_scheda,
       -- posizione (da 1) della prima voce diversa; 0 = uguali; solo numeri
       coalesce((select min(i) from generate_series(1, greatest(coalesce(cardinality(d.titoli), 0), coalesce(cardinality(c.titoli), 0))) i
                  where d.titoli[i] is distinct from c.titoli[i]), 0) as prima_differenza,
       coalesce(o.n, 0) as organico_documento, coalesce(q.n, 0) as organico_scheda,
       case when coalesce(cardinality(d.titoli), 0) <> coalesce(cardinality(c.titoli), 0) then 'scaletta: conteggi diversi'
            when coalesce((select min(i) from generate_series(1, coalesce(cardinality(d.titoli), 0)) i where d.titoli[i] is distinct from c.titoli[i]), 0) > 0 then 'scaletta: stesso numero, titoli diversi'
            else 'scaletta: uguale' end as esito_scaletta,
       case when coalesce(o.n, 0) = 0 then 'organico: documento senza nomi' when coalesce(o.n, 0) <> coalesce(q.n, 0) then 'organico: conteggi diversi' else 'organico: uguale' end as esito_organico
  from prog g
  left join doc_scaletta d on d.id = g.id left join sch_scaletta c on c.id = g.id
  left join doc_org o on o.id = g.id left join sch_org q on q.id = g.id
 where coalesce(cardinality(d.titoli), 0) > 0 or coalesce(cardinality(c.titoli), 0) > 0 or coalesce(o.n, 0) > 0 or coalesce(q.n, 0) > 0
 order by (coalesce(cardinality(d.titoli), 0) <> coalesce(cardinality(c.titoli), 0)) desc, g.id;
