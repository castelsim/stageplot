-- 0118 (24/12/2026) — Scheda evento: la ricerca ignora singolare/plurale e accenti; l'estratto di una tabella è l'INTERA riga trovata.
-- Collaudo di Trevignano: cerca_schede("tastiera") non trovava «Tastiere | …» nell'Organico, «tastiere» sì; l'estratto cominciava a metà riga.
--  1. `sch_fold(testo)`: minuscolo e senza accenti, STESSA lunghezza (le posizioni restano valide).
--  2. `sch_radice(parola)`: la parola «piegata» senza la vocale finale (a e i o u), se resta di almeno 2 lettere: tastiera/tastiere → tastier,
--     violino/violini → violin, voce/voci → voc, chitarra/chitarre → chitarr. Si cerca la radice dentro il testo piegato (una parola di 4 lettere o meno
--     trova anche le sue derivate: «voce» → «vocalist»: accettato). Niente estensioni (unaccent, pg_trgm): solo funzioni pure.
--  3. `sch_cerca_per`: stessa firma, stesso filtro (proprietario, Cestino, tutte le parole nella stessa sezione, telefoni oscurati, ordine); l'estratto di una
--     sezione a tabella è la riga che contiene la prima parola (max 400 caratteri), negli altri casi la finestra di 160 caratteri di prima.
-- RITORNO INDIETRO: rimettere `sch_cerca_per` della 0116 e `drop function public.sch_radice(text), public.sch_fold(text);`
set lock_timeout = '5s';

create or replace function public.sch_fold(p text)
returns text language sql immutable set search_path = '' as $$
  select translate(lower(coalesce(p, '')), 'àáâäèéêëìíîïòóôöùúûüç', 'aaaaeeeeiiiioooouuuuc')
$$;
create or replace function public.sch_radice(p text)
returns text language sql immutable set search_path = '' as $$
  select case when char_length(public.sch_fold(p)) >= 3 and public.sch_fold(p) ~ '[aeiou]$' then left(public.sch_fold(p), char_length(public.sch_fold(p)) - 1) else public.sch_fold(p) end
$$;
revoke all on function public.sch_fold(text) from public, anon, authenticated;
revoke all on function public.sch_radice(text) from public, anon, authenticated;
grant execute on function public.sch_fold(text) to service_role;
grant execute on function public.sch_radice(text) to service_role;

create or replace function public.sch_cerca_per(p_uid uuid, p_parole text, p_quante integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_tok text[]; v_q integer := least(greatest(coalesce(p_quante, 10), 1), 20);
begin
  select coalesce(array_agg(public.sch_radice(x)), '{}') into v_tok
    from (select x from unnest(regexp_split_to_array(lower(btrim(coalesce(p_parole, ''))), '\s+')) x where char_length(x) >= 2 limit 6) q;
  if cardinality(v_tok) = 0 or char_length(coalesce(p_parole, '')) > 100 then
    return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('parole: da 2 a 100 caratteri'));
  end if;
  return jsonb_build_object('ok', true, 'risultati', coalesce((select jsonb_agg(jsonb_build_object('id', y.project_id, 'progetto', y.title, 'data', y.data, 'sezione', y.sezione,
        'nome', public.sch_nome(y.sezione), 'estratto', y.estratto) order by y.chiave desc nulls last, y.aggiornato_il desc) from (
      select z.project_id, z.title, z.sezione, z.aggiornato_il, z.data,
             case when z.data is not null then substr(z.data, 7, 4) || substr(z.data, 4, 2) || substr(z.data, 1, 2) end as chiave,
             case when public.sch_colonne(z.sezione) is not null and z.pos > 0 then
                    left(coalesce((regexp_match(substr(z.m, 1, z.pos - 1), '[^' || E'\n' || ']*$'))[1], '') || coalesce((regexp_match(substr(z.m, z.pos), '^[^' || E'\n' || ']*'))[1], ''), 400)
                  else replace(substr(z.m, greatest(1, case when z.pos > 0 then z.pos - 60 else 1 end), 160), E'\n', ' ') end as estratto
        from (select s.project_id, p.title, s.sezione, s.aggiornato_il, public.sch_maschera(s.testo) as m,
                     strpos(public.sch_fold(public.sch_maschera(s.testo)), v_tok[1]) as pos,
                     (select (regexp_match(i.testo, 'Data:\s*([0-9]{2}/[0-9]{2}/[0-9]{4})'))[1] from public.stageplot_scheda_sezioni i
                       where i.project_id = s.project_id and i.sezione = 'info') as data
                from public.stageplot_scheda_sezioni s join public.stageplot_projects p on p.id = s.project_id
               where s.user_id = p_uid and p.user_id = p_uid and p.deleted_at is null
                 and not exists (select 1 from unnest(v_tok) t where strpos(public.sch_fold(s.testo), t) = 0)
               order by s.aggiornato_il desc limit v_q) z) y), '[]'::jsonb));
end $$;
