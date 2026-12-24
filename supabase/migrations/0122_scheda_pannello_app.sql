-- 0122 (24/12/2026) — S3: il pannello «Scheda evento» nell'app. Due funzioni nuove, SOLO per l'app (sessione normale; i token OAuth sono respinti con 403 dentro `mcp_uid_app`):
--   · `scheda_eventi_miei()`  → per «I tuoi progetti»: data, ora e luogo che dice la sezione Info della scheda, per ogni progetto dell'utente che ha una scheda.
--     Legge SOLO la sezione `info` con le stesse funzioni della 0119 (`ev_data_scheda`, `ev_ora_scheda`): la regola «documento + scheda» (stessa data → una sola, diverse → discordi,
--     mai scegliere) la applica l'app, che ha già la data del documento nell'elenco; così non si rilegge il documento di ogni progetto a ogni apertura della lista.
--   · `scheda_copia(p_da, p_a)` → duplica «progetto nuovo»: la scheda dell'originale si copia nella copia, SENZA cronologia (la nuova scheda parte alla revisione 1, ogni sezione con testo
--     ha una sola riga di storico «riempimento»), con in coda alla sezione Note la riga «DD/MM/AAAA HH:MM — Scheda copiata da «titolo»» (ora di Roma). Non tocca l'originale.
--     Originale senza scheda → nulla da copiare (la copia avrà la sua al primo riempimento dal documento); copia che ha già una scheda → rifiutata, mai sovrascritta.
-- Nessuna tabella nuova, nessun permesso nuovo: le tabelle restano scrivibili solo dalle funzioni. NON cambia la Edge Function `mcp`.
-- Parte dalle ULTIME definizioni (0116-0119): usa `mcp_uid_app`, `sch_assicura` (no: qui NON riempie), `ev_data_scheda`, `ev_ora_scheda`.
--
-- RITORNO INDIETRO (le due funzioni non hanno dati propri; l'app senza di loro continua con la data del documento e senza copia della scheda):
--   drop function if exists public.scheda_copia(uuid, uuid);
--   drop function if exists public.scheda_eventi_miei();
--   drop function if exists public.sch_luogo(text);
set lock_timeout = '5s';

-- «Luogo: …» della sezione Info (prima riga che comincia così); nullo se manca o è vuoto
create or replace function public.sch_luogo(p_info text)
returns text language plpgsql immutable set search_path = '' as $$
declare m text[];
begin
  m := regexp_match(coalesce(p_info, ''), '^[ \t]*Luogo[ \t]*:[ \t]*(.+)$', 'ni');
  if m is null then return null; end if;
  return nullif(left(btrim(m[1]), 120), '');
end $$;

create or replace function public.scheda_eventi_miei()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app();
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  return jsonb_build_object('ok', true, 'eventi', coalesce((
    select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', x.project_id, 'data', x.d, 'ora', x.o, 'luogo', x.l)))
      from (select z.project_id,
                   public.ev_data_scheda(z.testo) as d, public.ev_ora_scheda(z.testo) as o, public.sch_luogo(z.testo) as l
              from public.stageplot_scheda_sezioni z
              join public.stageplot_projects p on p.id = z.project_id and p.user_id = v_uid and p.deleted_at is null
             where z.sezione = 'info' and z.user_id = v_uid
             order by z.project_id limit 1000) x
     where x.d is not null or x.o is not null or x.l is not null), '[]'::jsonb));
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
revoke all on function public.sch_luogo(text) from public, anon, authenticated;
grant execute on function public.sch_luogo(text) to service_role;
revoke all on function public.scheda_eventi_miei() from public, anon, authenticated;
grant execute on function public.scheda_eventi_miei() to authenticated, service_role;
revoke all on function public.scheda_copia(uuid, uuid) from public, anon, authenticated;
grant execute on function public.scheda_copia(uuid, uuid) to authenticated, service_role;
