-- 0120 (24/12/2026) — MCP Q5b: `mcp_leggi_per` esporta anche `doppia`, `sep`, `posa`, `look`, `vsec` di ogni elemento.
-- Motivo: senza `doppia` il controllo conta una persona per ogni postazione doppia («Vl I 1-2» = 2 persone): Trevignano dava 28 musicisti invece di 34.
-- Parte dall'ULTIMA definizione (0111: scena attiva e alternativa). Cambia solo il corpo: firma e permessi invariati (le RPC con chiave e con token OAuth la chiamano da qui).
-- Solo valori di forma nota: `doppia` booleano, `sep` numero 0-1000, `posa` solo «piedi», `look` solo «schematico», `vsec` solo 1 o 2. Nessun testo libero in più.
-- RITORNO INDIETRO: ripetere la definizione di `mcp_leggi_per` della 0111 (senza questi cinque campi).

set lock_timeout = '5s';

create or replace function public.mcp_leggi_per(p_uid uuid, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_p record;
  v_vars jsonb;
  v_scene jsonb;
  v_att text;
begin
  select p.id, p.title, p.updated_at, p.is_locked, p.data into v_p from public.stageplot_projects p
    where p.id = p_id and p.user_id = p_uid and p.deleted_at is null;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;

  -- documento con scene (`variants`) oppure vecchio stato nudo (una scena sola); altro = nessuna scena
  if jsonb_typeof(v_p.data -> 'variants') = 'array' then v_vars := v_p.data -> 'variants';
  elsif jsonb_typeof(v_p.data) = 'object' then
    v_vars := jsonb_build_array(jsonb_build_object('id', 'V1', 'name', 'Scena 1', 'state', v_p.data));
  else v_vars := '[]'::jsonb;
  end if;

  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id', case when jsonb_typeof(v.val -> 'id') in ('string', 'number') then left(v.val ->> 'id', 40) end,
      'nome', case when jsonb_typeof(v.val -> 'name') = 'string' then left(v.val ->> 'name', 80) end,
      'alternativa', case when jsonb_typeof(v.val #> '{state,variante}') = 'string' then left(v.val #>> '{state,variante}', 80) end,
      'palco', case when jsonb_typeof(v.val #> '{state,stage}') = 'object' then jsonb_build_object(
                 'w', case when jsonb_typeof(v.val #> '{state,stage,w}') = 'number' then v.val #> '{state,stage,w}' end,
                 'd', case when jsonb_typeof(v.val #> '{state,stage,d}') = 'number' then v.val #> '{state,stage,d}' end) end,
      'elementi_totali', (select count(*) from jsonb_array_elements(case when jsonb_typeof(v.val #> '{state,items}') = 'array' then v.val #> '{state,items}' else '[]'::jsonb end) z where jsonb_typeof(z) = 'object'),
      'elementi', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
          'id', case when jsonb_typeof(i.val -> 'id') in ('string', 'number') then left(i.val ->> 'id', 40) end,
          'tipo', case when jsonb_typeof(i.val -> 'type') = 'string' then left(i.val ->> 'type', 60) end,
          'etichetta', case when jsonb_typeof(i.val -> 'label') = 'string' then left(i.val ->> 'label', 80) end,
          'x', case when jsonb_typeof(i.val -> 'x') = 'number' then i.val -> 'x' end,
          'y', case when jsonb_typeof(i.val -> 'y') = 'number' then i.val -> 'y' end,
          'rot', case when jsonb_typeof(i.val -> 'rot') = 'number' then i.val -> 'rot' end,
          'w', case when jsonb_typeof(i.val -> 'w') = 'number' then i.val -> 'w' end,
          'd', case when jsonb_typeof(i.val -> 'd') = 'number' then i.val -> 'd' end,
          'sedia', case when jsonb_typeof(i.val -> 'sedia') = 'boolean' then i.val -> 'sedia' end,
          'leggio', case when jsonb_typeof(i.val -> 'leggio') = 'boolean' then i.val -> 'leggio' end,
          'ampli', case when jsonb_typeof(i.val -> 'ampli') = 'boolean' then i.val -> 'ampli' end,
          -- Q5b: i campi che cambiano persone, sedute e ingombro di una postazione (come li usa l'app); valori fuori elenco = assenti
          'doppia', case when jsonb_typeof(i.val -> 'doppia') = 'boolean' then i.val -> 'doppia' end,
          'sep', case when jsonb_typeof(i.val -> 'sep') = 'number' then case when (i.val ->> 'sep')::numeric between 0 and 1000 then i.val -> 'sep' end end,
          'posa', case when i.val ->> 'posa' = 'piedi' then to_jsonb('piedi'::text) end,
          'look', case when i.val ->> 'look' = 'schematico' then to_jsonb('schematico'::text) end,
          'vsec', case when jsonb_typeof(i.val -> 'vsec') = 'number' and i.val ->> 'vsec' in ('1', '2') then i.val -> 'vsec' end
        )) order by i.o), '[]'::jsonb)
        from (select z.val, z.o from jsonb_array_elements(case when jsonb_typeof(v.val #> '{state,items}') = 'array' then v.val #> '{state,items}' else '[]'::jsonb end)
                with ordinality as z(val, o) where jsonb_typeof(z.val) = 'object' order by z.o limit 300) i)
    )) order by v.o), '[]'::jsonb)
    into v_scene
    from (select z.val, z.o from jsonb_array_elements(v_vars) with ordinality as z(val, o) where jsonb_typeof(z.val) = 'object' order by z.o limit 20) v;

  -- scena aperta nell'editor all'ultimo salvataggio: solo se ha la forma di un id scena E sta tra le scene restituite
  v_att := case when jsonb_typeof(v_p.data -> 'active') = 'string' then v_p.data ->> 'active' end;
  if v_att is null or v_att !~ '^V[a-z0-9]{1,20}$'
     or not exists (select 1 from jsonb_array_elements(v_scene) q where q ->> 'id' = v_att) then v_att := null; end if;

  return jsonb_build_object('ok', true, 'id', v_p.id, 'titolo', left(v_p.title, 120), 'aggiornato_il', v_p.updated_at,
                            'bloccato', coalesce(v_p.is_locked, false), 'attiva', v_att, 'scene', v_scene);
end $$;
