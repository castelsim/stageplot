-- 0154 (28/12/2026) — `prossimi_eventi` fino a 366 giorni (il widget «Giornata del concerto» vuole tutti i concerti futuri). Solo additivo.
--
-- Solo `pe_eventi_per` (corpo della 0135): firma invariata, quindi permessi e porte (`mcp_prossimi_eventi`, `mcp_utente_prossimi_eventi`, 0145) restano.
--  · finestra da 1 a 366 giorni (era 31);
--  · fino a 31 giorni: identica a prima (al massimo 10 eventi, `altri` = gli altri);
--  · oltre 31 giorni: al massimo 50 eventi, `altri` = quelli non elencati; la sezione chiesta ha il testo solo sui primi 10, sugli altri `{sezione, oltre: true}`.
--
-- RITORNO INDIETRO: rieseguire il blocco `pe_eventi_per` della 0135 (e rimettere la Edge Function `mcp` di prima, che non chiede più di 31 giorni).
set lock_timeout = '5s';

create or replace function public.pe_eventi_per(p_uid uuid, p_dal date, p_al date, p_sezione text, p_cerca text, p_tel boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_sez text; v_q text := left(btrim(regexp_replace(coalesce(p_cerca, ''), '[[:cntrl:]]', ' ', 'g')), 60); v_tel boolean := coalesce(p_tel, false);
  v_eventi jsonb := '[]'::jsonb; v_tutti jsonb; v_in integer; v_sd integer; v_rec jsonb; r record; v_sezione jsonb; v_f jsonb; v_s record; v_o jsonb; v_max integer; v_n integer := 0;
begin
  if p_dal is null or p_al is null or p_dal > p_al or p_al - p_dal > 365 then
    return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('finestra: da 1 a 366 giorni'));
  end if;
  v_max := case when p_al - p_dal > 30 then 50 else 10 end;   -- fino a 31 giorni: come prima (10 eventi)
  if p_sezione is not null then
    v_sez := public.sch_sezione(p_sezione);
    if v_sez is null then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('sezione sconosciuta')); end if;
  end if;
  if v_q <> '' and v_sez is null then
    return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('cerca richiede sezione'));
  end if;

  -- UNA sola lettura dei documenti del titolare (la parte pesante): per ogni progetto l'evento (regola della 0119) e il luogo; il resto si ricava da questo elenco leggero
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'titolo', p.title, 'agg', p.updated_at, 'ev', e.ev,
                  'luogo', coalesce(nullif(public.sch_t(public.ev_stato_attivo(p.data) -> 'luogo', 120), ''),
                                    (regexp_match(i.testo, '^[ \t]*Luogo[ \t]*:[ \t]*(.+?)[ \t]*$', 'ni'))[1]))), '[]'::jsonb)
    into v_tutti
    from public.stageplot_projects p
    left join public.stageplot_scheda_sezioni i on i.project_id = p.id and i.sezione = 'info'
    cross join lateral (select public.ev_evento(p.data, i.testo) as ev) e
   where p.user_id = p_uid and p.deleted_at is null;

  select count(*) filter (where public.ev_in_finestra(x.ev, p_dal, p_al)),
         count(*) filter (where x.ev ->> 'data' is null and x.ev -> 'date_discordi' is null)
    into v_in, v_sd
    from jsonb_to_recordset(v_tutti) as x(id uuid, titolo text, agg timestamptz, ev jsonb, luogo text);

  -- gli eventi nella finestra, in ordine di data e di ora (senza ora in fondo al giorno); date discordi: per l'ordine conta la data che cade nella finestra
  for r in
    select x.id, x.titolo, x.ev, x.luogo
      from jsonb_to_recordset(v_tutti) as x(id uuid, titolo text, agg timestamptz, ev jsonb, luogo text)
     where public.ev_in_finestra(x.ev, p_dal, p_al)
     order by coalesce((x.ev ->> 'data')::date, (select min(d) from unnest(array[(x.ev #>> '{date_discordi,documento}')::date, (x.ev #>> '{date_discordi,scheda}')::date]) d where d between p_dal and p_al)), coalesce(x.ev ->> 'ora', '99:99'), x.id
     limit v_max
  loop
    v_sezione := null; v_n := v_n + 1;
    if v_sez is not null and v_n > 10 then
      -- oltre i primi 10 la sezione non si apre (niente `sch_assicura` né testo): la risposta dice di leggerla con leggi_scheda
      v_sezione := jsonb_build_object('sezione', v_sez, 'oltre', true);
    elsif v_sez is not null then
      -- come `leggi_scheda`: la scheda si apre alla prima richiesta (proprietario e Cestino li ricontrolla `sch_assicura`)
      if public.sch_assicura(p_uid, r.id) then
        select s.versione, s.testo into v_s from public.stageplot_scheda_sezioni s where s.project_id = r.id and s.sezione = v_sez;
        if found then
          v_f := public.pe_filtra(v_s.testo, v_sez, v_q, v_tel);
          v_sezione := jsonb_build_object('sezione', v_sez, 'nome', public.sch_nome(v_sez), 'versione', v_s.versione, 'righe', v_f -> 'righe',
                                          'testo', v_f ->> 'testo', 'filtro_senza_esito', case when (v_f ->> 'senza_esito')::boolean then true end,
                                          'filtro_ignorato', case when (v_f ->> 'ignorato')::boolean then true end);
        end if;
      end if;
    end if;
    v_o := r.ev || jsonb_build_object('id', r.id, 'titolo', case when v_tel then r.titolo else public.sch_maschera(r.titolo) end,
                   'luogo', case when v_tel then r.luogo else public.sch_maschera(r.luogo) end, 'sezione', v_sezione);
    v_eventi := v_eventi || jsonb_build_array(v_o);
  end loop;

  -- i 5 progetti senza data più recenti: aggiornati nei 30 giorni prima di `dal` (ora di Roma: nessun orologio)
  select coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'titolo', case when v_tel then z.titolo else public.sch_maschera(z.titolo) end, 'aggiornato_il', z.agg)
                            order by z.agg desc, z.id), '[]'::jsonb)
    into v_rec
    from (select x.id, x.titolo, x.agg from jsonb_to_recordset(v_tutti) as x(id uuid, titolo text, agg timestamptz, ev jsonb, luogo text)
           where x.ev ->> 'data' is null and x.ev -> 'date_discordi' is null
             and x.agg >= (p_dal::timestamp at time zone 'Europe/Rome') - interval '30 days'
           order by x.agg desc, x.id limit 5) z;

  return jsonb_build_object('ok', true, 'eventi', jsonb_strip_nulls(v_eventi), 'altri', greatest(v_in - v_max, 0),
                            'senza_data', jsonb_build_object('totale', v_sd, 'recenti', v_rec));
end $$;
