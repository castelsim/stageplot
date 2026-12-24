-- 0122 (24/12/2026) — S3: il pannello «Scheda evento» nell'app. Due funzioni nuove, SOLO per l'app (sessione normale; i token OAuth sono respinti con 403 dentro `mcp_uid_app`):
--   · `scheda_eventi_miei()`  → per «I tuoi progetti»: per OGNI progetto dell'utente (non cestinato) l'evento con la STESSA regola dell'MCP (0119/0121): data e ora = `ev_evento(documento, sezione Info)`
--     sull'alternativa ATTIVA del documento (`ev_stato_attivo`), date o ore diverse = `date_discordi` / `ore_discordi` (mai scegliere); luogo = quello del documento (alternativa attiva) e,
--     se manca, la riga «Luogo:» della scheda (stessa formula della 0121, `pe_eventi_per`). L'app mostra questi valori così come arrivano, senza ricalcolarli. NON apre schede.
--   · `scheda_copia(p_da, p_a)` → duplica «progetto nuovo»: la scheda dell'originale si copia nella copia, SENZA cronologia (la nuova scheda parte alla revisione 1, ogni sezione con testo
--     ha una sola riga di storico «riempimento»), con in coda alla sezione Note la riga «DD/MM/AAAA HH:MM — Scheda copiata da «titolo»» (ora di Roma). Non tocca l'originale.
--     Originale senza scheda → nulla da copiare (la copia avrà la sua al primo riempimento dal documento); copia che ha già una scheda → rifiutata, mai sovrascritta.
-- Nessuna tabella nuova, nessun permesso nuovo: le tabelle restano scrivibili solo dalle funzioni. NON cambia la Edge Function `mcp`.
-- Parte dalle ULTIME definizioni (0116-0121): usa `mcp_uid_app`, `ev_evento`, `ev_stato_attivo`, `sch_t`.
--
-- RITORNO INDIETRO (le due funzioni non hanno dati propri; l'app senza di loro continua con la data del documento e senza copia della scheda):
--   drop function if exists public.scheda_copia(uuid, uuid);
--   drop function if exists public.scheda_eventi_miei();
set lock_timeout = '5s';

create or replace function public.scheda_eventi_miei()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app();
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  return jsonb_build_object('ok', true, 'eventi', coalesce((
    select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', x.id, 'data', x.ev -> 'data', 'ora', x.ev -> 'ora', 'luogo', x.luogo,
                                                          'date_discordi', x.ev -> 'date_discordi', 'ore_discordi', x.ev -> 'ore_discordi')))
      from (select p.id, e.ev,
                   -- il luogo come nella 0121: PRIMA il documento (alternativa attiva), poi la riga «Luogo:» della scheda
                   coalesce(nullif(public.sch_t(public.ev_stato_attivo(p.data) -> 'luogo', 120), ''),
                            (regexp_match(i.testo, '^[ \t]*Luogo[ \t]*:[ \t]*(.+?)[ \t]*$', 'ni'))[1]) as luogo
              from public.stageplot_projects p
              left join public.stageplot_scheda_sezioni i on i.project_id = p.id and i.sezione = 'info' and i.user_id = v_uid
              cross join lateral (select public.ev_evento(p.data, i.testo) as ev) e
             where p.user_id = v_uid and p.deleted_at is null
             order by p.updated_at desc, p.id limit 1000) x
     where x.ev ->> 'data' is not null or x.ev ->> 'ora' is not null or x.luogo is not null or x.ev ? 'date_discordi' or x.ev ? 'ore_discordi'), '[]'::jsonb));
end $$;

create or replace function public.scheda_copia(p_da uuid, p_a uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.mcp_uid_app();
  v_tit text; v_n integer; v_t text; v_nota text; v_ins integer := 0; s text;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if p_da is null or p_a is null or p_da = p_a then
    return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('originale e copia devono essere due progetti diversi'));
  end if;
  select p.title into v_tit from public.stageplot_projects p where p.id = p_da and p.user_id = v_uid and p.deleted_at is null;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not exists (select 1 from public.stageplot_projects p where p.id = p_a and p.user_id = v_uid and p.deleted_at is null) then
    return jsonb_build_object('ok', false, 'errore', 'non_trovato');
  end if;
  if not exists (select 1 from public.stageplot_schede c where c.project_id = p_da and c.user_id = v_uid) then
    return jsonb_build_object('ok', true, 'copiata', false, 'motivo', 'originale_senza_scheda');
  end if;
  insert into public.stageplot_schede (project_id, user_id, revisione) values (p_a, v_uid, 1) on conflict do nothing;
  get diagnostics v_n = row_count;
  if v_n = 0 then return jsonb_build_object('ok', false, 'errore', 'scheda_gia_presente'); end if;
  v_nota := '- ' || to_char(now() at time zone 'Europe/Rome', 'DD/MM/YYYY HH24:MI') || ' — Scheda copiata da «' || left(btrim(coalesce(v_tit, '')), 80) || '»';
  foreach s in array array['info','convocazioni','organico','logistica','pasti','scaletta','mixerini','note','post_concerto'] loop
    select z.testo into v_t from public.stageplot_scheda_sezioni z where z.project_id = p_da and z.sezione = s;
    v_t := coalesce(v_t, '');
    if s = 'note' and char_length(v_t) + char_length(v_nota) + 1 <= 20000 then
      v_t := case when v_t = '' then v_nota else v_t || E'\n' || v_nota end;
    end if;
    insert into public.stageplot_scheda_sezioni (project_id, sezione, user_id, testo, versione, aggiornato_da) values (p_a, s, v_uid, v_t, 1, 'riempimento');
    if v_t <> '' then
      insert into public.stageplot_scheda_storico (project_id, user_id, revisione, sezione, versione, testo, fonte, tipo) values (p_a, v_uid, 1, s, 1, v_t, 'app', 'riempimento');
      v_ins := v_ins + 1;
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'copiata', true, 'sezioni', v_ins);
end $$;

-- permessi: solo l'app (sessione normale) e service_role; mai anon; i token OAuth sono respinti nel corpo (`mcp_uid_app`)
revoke all on function public.scheda_eventi_miei() from public, anon, authenticated;
grant execute on function public.scheda_eventi_miei() to authenticated, service_role;
revoke all on function public.scheda_copia(uuid, uuid) from public, anon, authenticated;
grant execute on function public.scheda_copia(uuid, uuid) to authenticated, service_role;
