-- 0156 (28/12/2026) — `elenco_progetti.cerca` trova il titolo per PAROLE, in qualsiasi ordine e senza badare agli accenti.
--
-- Prima: `title ilike '%frase%'`. «natale vicenza» non trovava «Concerto di Natale a Vicenza», «citta» non trovava «Città»; la descrizione dello strumento dice «filters by words of the title».
-- Ora un titolo combacia se contiene la frase (come prima, e senza badare agli accenti). Solo se nessun titolo del titolare la contiene si cercano tutte le parole, in qualsiasi ordine: chi scrive il titolo
-- giusto riceve quello e basta. Le parole di una o due lettere («a», «di», «of») contano solo se non ce n'è di più lunghe; i numeri contano sempre, interi. Con % _ \ vale solo la frase com'è.
--
-- `mcp_elenco_per` è il corpo della 0119 con la sola condizione cambiata (4 punti); firma invariata, quindi permessi e porte (`mcp_elenco`, `mcp_utente_elenco`) restano. Pagine e `totale` seguono la stessa condizione.
-- RITORNO INDIETRO: rieseguire il blocco `mcp_elenco_per` della 0119, poi `drop function public.el_titolo_ha(text, text[]), public.el_parole(text);`
set lock_timeout = '5s';

-- le parole da cercare, senza accenti né punteggiatura
create or replace function public.el_parole(p text)
returns text[] language sql immutable set search_path = '' as $$
  with t as (select x, char_length(x) > 2 or x ~ '[0-9]' as vale from unnest(regexp_split_to_array(public.sch_fold(p), '[^[:alnum:]]+')) x where x <> '')
  select coalesce(array_agg(distinct x), '{}') from t where vale or not exists (select 1 from t where vale)
$$;
-- vero se il titolo contiene tutte le parole (nessuna parola = falso); un numero vale intero: «4» non è «14» né «2024»
create or replace function public.el_titolo_ha(p_titolo text, p_parole text[])
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(cardinality(p_parole), 0) > 0 and not exists (select 1 from unnest(p_parole) x where case when x ~ '^[0-9]+$' then public.sch_fold(p_titolo) !~ ('(^|[^0-9])' || x || '([^0-9]|$)') else strpos(public.sch_fold(p_titolo), x) = 0 end)
$$;
revoke all on function public.el_parole(text) from public, anon, authenticated;
revoke all on function public.el_titolo_ha(text, text[]) from public, anon, authenticated;
grant execute on function public.el_parole(text) to service_role;
grant execute on function public.el_titolo_ha(text, text[]) to service_role;

create or replace function public.mcp_elenco_per(p_uid uuid, p_cerca text default null, p_dal date default null, p_al date default null, p_cursore text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_q text := left(btrim(regexp_replace(coalesce(p_cerca, ''), '[[:cntrl:]]', ' ', 'g')), 60);
  v_frase text;
  v_parole text[];
  v_tot integer;
  v_elenco jsonb;
  v_n integer;
  v_cur_t timestamptz;
  v_cur_id uuid;
  v_prossimo text;
begin
  -- la ricerca è testo semplice (strpos): % _ \ non hanno significato speciale
  v_frase := public.sch_fold(v_q);
  -- le parole contano solo se NESSUN titolo contiene la frase («gruppo b» non deve trovare anche «gruppo a»); mai con % _ \, che le parole perdono («100%» troverebbe «100x»)
  -- con una finestra di date conta solo chi ci sta dentro: «natale vicenza» dal 2026 non si ferma sul «Natale Vicenza» del 2025
  if v_q <> '' and v_q !~ '[%_\\]' and not exists (
       select 1 from public.stageplot_projects p left join public.stageplot_scheda_sezioni i on i.project_id = p.id and i.sezione = 'info'
        where p.user_id = p_uid and p.deleted_at is null and strpos(public.sch_fold(p.title), v_frase) > 0
          and case when p_dal is null and p_al is null then true else public.ev_in_finestra(public.ev_evento(p.data, i.testo), p_dal, p_al) end) then
    v_parole := public.el_parole(v_q);
  end if;
  if p_dal is not null and p_al is not null and p_dal > p_al then return jsonb_build_object('ok', false, 'errore', 'finestra_non_valida'); end if;
  if p_cursore is not null then
    begin
      if p_cursore !~ '^[0-9]{1,18}_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'cursore'; end if;
      v_cur_t := timestamptz 'epoch' + split_part(p_cursore, '_', 1)::bigint * interval '1 microsecond';
      v_cur_id := split_part(p_cursore, '_', 2)::uuid;
    exception when others then return jsonb_build_object('ok', false, 'errore', 'cursore_non_valido');
    end;
  end if;

  if p_dal is null and p_al is null then
    select count(*) into v_tot from public.stageplot_projects p
      where p.user_id = p_uid and p.deleted_at is null and (v_q = '' or strpos(public.sch_fold(p.title), v_frase) > 0 or public.el_titolo_ha(p.title, v_parole));
    -- 51 chiavi (senza il documento), poi si legge il documento solo dei 50 che escono; la 51ª dice solo che c'è una pagina dopo
    with k as (select p.id, p.updated_at from public.stageplot_projects p
                where p.user_id = p_uid and p.deleted_at is null and (v_q = '' or strpos(public.sch_fold(p.title), v_frase) > 0 or public.el_titolo_ha(p.title, v_parole))
                  and (v_cur_id is null or (p.updated_at < v_cur_t or (p.updated_at = v_cur_t and p.id > v_cur_id)))
                order by p.updated_at desc, p.id limit 51),
         pag as (select id, updated_at from k order by updated_at desc, id limit 50)
    select (select count(*) from k),
           coalesce(jsonb_agg(public.mcp_elenco_voce(s.id, s.title, s.updated_at, s.created_at, s.is_locked,
                      public.ev_evento(s.data, i.testo), exists (select 1 from public.stageplot_schede sc where sc.project_id = s.id and sc.revisione > 0))
                    order by s.updated_at desc, s.id), '[]'::jsonb)
      into v_n, v_elenco
      from pag join public.stageplot_projects s on s.id = pag.id
      left join public.stageplot_scheda_sezioni i on i.project_id = s.id and i.sezione = 'info';
    if v_n > 50 then
      select (extract(epoch from q.updated_at) * 1000000)::bigint::text || '_' || q.id::text into v_prossimo
        from (select updated_at, id from (select p.updated_at, p.id from public.stageplot_projects p
                where p.user_id = p_uid and p.deleted_at is null and (v_q = '' or strpos(public.sch_fold(p.title), v_frase) > 0 or public.el_titolo_ha(p.title, v_parole))
                  and (v_cur_id is null or (p.updated_at < v_cur_t or (p.updated_at = v_cur_t and p.id > v_cur_id)))
                order by p.updated_at desc, p.id limit 50) z order by updated_at asc, id desc limit 1) q;
    end if;
  else
    -- con la finestra bisogna leggere la data di TUTTI i progetti del titolare (poi si prendono i primi 50 della pagina)
    with t as (select p.id, p.title, p.updated_at, p.created_at, p.is_locked, e.ev,
                      exists (select 1 from public.stageplot_schede sc where sc.project_id = p.id and sc.revisione > 0) as ha
                 from public.stageplot_projects p
                 left join public.stageplot_scheda_sezioni i on i.project_id = p.id and i.sezione = 'info'
                 cross join lateral (select public.ev_evento(p.data, i.testo) as ev) e
                where p.user_id = p_uid and p.deleted_at is null and (v_q = '' or strpos(public.sch_fold(p.title), v_frase) > 0 or public.el_titolo_ha(p.title, v_parole))
                  and public.ev_in_finestra(e.ev, p_dal, p_al)),
         pag as (select * from t where (v_cur_id is null or (t.updated_at < v_cur_t or (t.updated_at = v_cur_t and t.id > v_cur_id))) order by t.updated_at desc, t.id limit 51)
    select (select count(*) from t),
           (select count(*) from pag),
           coalesce((select jsonb_agg(public.mcp_elenco_voce(x.id, x.title, x.updated_at, x.created_at, x.is_locked, x.ev, x.ha) order by x.updated_at desc, x.id)
                       from (select * from pag order by updated_at desc, id limit 50) x), '[]'::jsonb),
           (select (extract(epoch from y.updated_at) * 1000000)::bigint::text || '_' || y.id::text
              from (select * from pag order by updated_at desc, id limit 50) y order by y.updated_at asc, y.id desc limit 1)
      into v_tot, v_n, v_elenco, v_prossimo;
    if v_n <= 50 then v_prossimo := null; end if;
  end if;
  return jsonb_strip_nulls(jsonb_build_object('ok', true, 'totale', v_tot, 'progetti', v_elenco, 'prossimo_cursore', v_prossimo));
end $$;
