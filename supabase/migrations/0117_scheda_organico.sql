-- 0117 (24/12/2026) — Scheda evento: 9ª sezione «Organico» (tabella a colonne fisse `Ruolo | Nome | Note`), dopo «Convocazioni e orari».
-- Decisione di Simone: «sì, aggiungi la sezione Organico» (la domanda «domenica chi ci sarà alla tastiera?» deve avere risposta subito via MCP).
-- Parte dalle ULTIME definizioni (0116). Nessun dato: la sezione parte vuota (solo intestazione per chi scrive) in tutte le schede esistenti e nelle nuove.
--
-- RITORNO INDIETRO (testo dell'Organico: se serve, copiarlo prima da `stageplot_scheda_sezioni`):
--   delete from public.stageplot_scheda_storico where sezione = 'organico';
--   delete from public.stageplot_scheda_sezioni where sezione = 'organico';
--   alter table public.stageplot_scheda_sezioni drop constraint stageplot_scheda_sezioni_sezione_check;
--   alter table public.stageplot_scheda_sezioni add constraint stageplot_scheda_sezioni_sezione_check check (sezione in ('info','convocazioni','logistica','pasti','scaletta','mixerini','note','post_concerto'));
--   (idem per `stageplot_scheda_storico_sezione_check` sulla tabella storico) e rimettere le sette funzioni (`sch_sezione`, `sch_ordine`, `sch_nome`, `sch_colonne`, `sch_errori`,
--   `sch_riempi`, `sch_ripristina_per`) come nella 0116.
set lock_timeout = '5s';

-- ═══ 1. vincoli: la nuova chiave di sezione
alter table public.stageplot_scheda_sezioni drop constraint if exists stageplot_scheda_sezioni_sezione_check;
alter table public.stageplot_scheda_sezioni add constraint stageplot_scheda_sezioni_sezione_check
  check (sezione in ('info','convocazioni','organico','logistica','pasti','scaletta','mixerini','note','post_concerto'));
alter table public.stageplot_scheda_storico drop constraint if exists stageplot_scheda_storico_sezione_check;
alter table public.stageplot_scheda_storico add constraint stageplot_scheda_storico_sezione_check
  check (sezione in ('info','convocazioni','organico','logistica','pasti','scaletta','mixerini','note','post_concerto'));

-- ═══ 2. funzioni (stesse firme e stessi permessi della 0116: `create or replace` li conserva)
create or replace function public.sch_sezione(p text)
returns text language sql immutable set search_path = '' as $$
  select case btrim(regexp_replace(translate(lower(coalesce(p, '')), 'àèéìòù', 'aeeiou'), '[^a-z0-9]+', '_', 'g'), '_')
    when 'info' then 'info' when 'info_evento' then 'info'
    when 'convocazioni' then 'convocazioni' when 'convocazioni_e_orari' then 'convocazioni' when 'orari' then 'convocazioni'
    when 'organico' then 'organico'
    when 'logistica' then 'logistica' when 'pasti' then 'pasti' when 'scaletta' then 'scaletta'
    when 'mixerini' then 'mixerini' when 'mixerini_personal' then 'mixerini' when 'mixerini_personali' then 'mixerini'
    when 'note' then 'note'
    when 'post_concerto' then 'post_concerto' when 'postconcerto' then 'post_concerto'
    else null end
$$;

create or replace function public.sch_ordine(p text)
returns integer language sql immutable set search_path = '' as $$
  select array_position(array['info','convocazioni','organico','logistica','pasti','scaletta','mixerini','note','post_concerto'], p)
$$;

create or replace function public.sch_nome(p text)
returns text language sql immutable set search_path = '' as $$
  select case p when 'info' then 'Info evento' when 'convocazioni' then 'Convocazioni e orari' when 'organico' then 'Organico' when 'logistica' then 'Logistica' when 'pasti' then 'Pasti'
    when 'scaletta' then 'Scaletta' when 'mixerini' then 'Mixerini personal' when 'note' then 'Note' when 'post_concerto' then 'Post-concerto' end
$$;

create or replace function public.sch_colonne(p text)
returns text[] language sql immutable set search_path = '' as $$
  select case p when 'scaletta' then array['N°','Titolo','Chi canta','Note'] when 'convocazioni' then array['Ora','Cosa','Chi','Dove','Nota']
    when 'mixerini' then array['Musicista','Canali','Nomi'] when 'organico' then array['Ruolo','Nome','Note'] end
$$;

create or replace function public.sch_errori(p_sez text, p_testo text)
returns text[] language plpgsql immutable set search_path = '' as $$
declare e text[] := '{}'; col text[] := public.sch_colonne(p_sez); righe text[]; i integer; c text[]; max_r integer;
begin
  if p_testo is null then return array['testo: assente']; end if;
  if char_length(p_testo) > 20000 then e := e || 'testo: oltre 20000 caratteri'::text; end if;
  if position('••' in p_testo) > 0 then
    e := e || 'testo: contiene numeri oscurati (•••): rileggi la sezione con i numeri interi (con_telefoni) e riscrivi quelli veri'::text;
  end if;
  if col is null or btrim(p_testo) = '' then return e; end if;
  righe := string_to_array(p_testo, E'\n');
  max_r := case p_sez when 'scaletta' then 100 when 'convocazioni' then 60 else 80 end;
  if cardinality(righe) - 2 > max_r then e := e || ('tabella: oltre ' || max_r || ' righe'); end if;
  for i in 1 .. least(cardinality(righe), max_r + 2) loop
    c := public.sch_celle(righe[i]);
    if c is null then e := e || ('riga ' || i || ': deve cominciare e finire con |'); continue; end if;
    if i = 1 then
      if (select array_agg(lower(x)) from unnest(c) x) is distinct from (select array_agg(lower(x)) from unnest(col) x) then
        e := e || ('riga 1: intestazione attesa «| ' || array_to_string(col, ' | ') || ' |»');
      end if;
    elsif i = 2 then
      if cardinality(c) <> cardinality(col) or exists (select 1 from unnest(c) x where x !~ '^:?-{3,}:?$') then
        e := e || 'riga 2: serve la riga dei trattini (|---|---|…) con lo stesso numero di colonne'::text;
      end if;
    elsif cardinality(c) <> cardinality(col) then
      e := e || ('riga ' || i || ': attese ' || cardinality(col) || ' colonne, trovate ' || cardinality(c));
    end if;
    exit when cardinality(e) >= 10;
  end loop;
  return e;
end $$;

create or replace function public.sch_riempi(p_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_p record; v_vars jsonb; v_st jsonb; v_att text; v_seed jsonb; v_n integer; s text; v_t text; v_ha integer := 0;
begin
  select p.id, p.user_id, p.data into v_p from public.stageplot_projects p where p.id = p_id and p.deleted_at is null;
  if not found then return false; end if;
  if jsonb_typeof(v_p.data -> 'variants') = 'array' and jsonb_array_length(v_p.data -> 'variants') > 0 then
    v_vars := v_p.data -> 'variants';
    v_att := case when jsonb_typeof(v_p.data -> 'active') = 'string' then v_p.data ->> 'active' end;
    v_st := coalesce((select z.val -> 'state' from jsonb_array_elements(v_vars) z(val) where z.val ->> 'id' = v_att limit 1), v_vars -> 0 -> 'state');
  elsif jsonb_typeof(v_p.data) = 'object' then v_st := v_p.data;
  end if;
  v_seed := public.sch_seed(v_st);
  -- una sezione di partenza che le regole rifiutano resta vuota: nessun progetto blocca il riempimento
  foreach s in array array['info','convocazioni','organico','logistica','pasti','scaletta','mixerini','note','post_concerto'] loop
    if v_seed ? s and cardinality(public.sch_errori(s, v_seed ->> s)) > 0 then v_seed := v_seed - s; end if;
  end loop;
  select count(*) into v_ha from jsonb_object_keys(v_seed);
  insert into public.stageplot_schede (project_id, user_id, revisione) values (p_id, v_p.user_id, case when v_ha > 0 then 1 else 0 end) on conflict do nothing;
  get diagnostics v_n = row_count;
  if v_n = 0 then return true; end if;   -- l'ha già creata un altro: niente da fare
  foreach s in array array['info','convocazioni','organico','logistica','pasti','scaletta','mixerini','note','post_concerto'] loop
    v_t := coalesce(v_seed ->> s, '');
    insert into public.stageplot_scheda_sezioni (project_id, sezione, user_id, testo, versione, aggiornato_da) values (p_id, s, v_p.user_id, v_t, 1, 'riempimento') on conflict do nothing;
    if v_t <> '' then
      insert into public.stageplot_scheda_storico (project_id, user_id, revisione, sezione, versione, testo, fonte, tipo) values (p_id, v_p.user_id, 1, s, 1, v_t, 'app', 'riempimento') on conflict do nothing;
    end if;
  end loop;
  return true;
end $$;

create or replace function public.sch_ripristina_per(p_uid uuid, p_id uuid, p_revisione integer, p_sezione text, p_fonte text, p_client text, p_puo boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_sez text; v_rev integer; r record; v_target text; v_cur text; v_camb text[] := '{}'; v_out jsonb := '[]'::jsonb; v_nuova integer; s text;
begin
  if p_sezione is not null then
    v_sez := public.sch_sezione(p_sezione);
    if v_sez is null then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('sezione sconosciuta')); end if;
  end if;
  if not public.sch_assicura(p_uid, p_id) then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not coalesce(p_puo, false) then return jsonb_build_object('ok', false, 'errore', 'scrittura_non_permessa'); end if;
  select h.revisione into v_rev from public.stageplot_schede h where h.project_id = p_id for update;
  if p_revisione is null or p_revisione < 1 or p_revisione > v_rev then
    return jsonb_build_object('ok', false, 'errore', 'revisione_non_trovata', 'revisione_attuale', v_rev);
  end if;
  foreach s in array array['info','convocazioni','organico','logistica','pasti','scaletta','mixerini','note','post_concerto'] loop
    if v_sez is not null and s <> v_sez then continue; end if;
    select z.testo into v_cur from public.stageplot_scheda_sezioni z where z.project_id = p_id and z.sezione = s for update;
    v_target := coalesce((select h.testo from public.stageplot_scheda_storico h where h.project_id = p_id and h.sezione = s and h.revisione <= p_revisione order by h.revisione desc limit 1), '');
    if v_target is distinct from v_cur then v_camb := v_camb || s; end if;
  end loop;
  if cardinality(v_camb) = 0 then return jsonb_build_object('ok', true, 'nessun_cambiamento', true, 'revisione', v_rev); end if;
  update public.stageplot_schede h set revisione = h.revisione + 1 where h.project_id = p_id returning h.revisione into v_rev;
  foreach s in array v_camb loop
    v_target := coalesce((select h.testo from public.stageplot_scheda_storico h where h.project_id = p_id and h.sezione = s and h.revisione <= p_revisione order by h.revisione desc limit 1), '');
    v_nuova := public.sch_applica(p_id, p_uid, s, v_target, v_rev, 'ripristino', p_fonte, p_client);
    v_out := v_out || jsonb_build_array(jsonb_build_object('sezione', s, 'nome', public.sch_nome(s), 'versione', v_nuova));
  end loop;
  return jsonb_build_object('ok', true, 'revisione', v_rev, 'ripristinate_a', p_revisione, 'sezioni', v_out);
end $$;

-- ═══ 3. le schede esistenti: la sezione Organico vuota (nessuna revisione, nessuna riga di storico: non cambia nulla per chi legge la cronologia)
do $$
declare n integer;
begin
  insert into public.stageplot_scheda_sezioni (project_id, sezione, user_id, testo, versione, aggiornato_da)
    select s.project_id, 'organico', s.user_id, '', 1, 'riempimento' from public.stageplot_schede s on conflict do nothing;
  get diagnostics n = row_count;
  raise notice 'scheda evento: sezione Organico aggiunta a % schede', n;
end $$;
