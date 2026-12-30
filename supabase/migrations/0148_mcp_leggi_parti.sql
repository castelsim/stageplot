-- MCP CONTA (25/12/2026): `mcp_leggi_per` esporta anche le parti dei tipi composti (batteria, timpani, percussioni) e `h`, `leggio2`, `sgab`, `panca`, `poltrona`.
-- Senza, un progetto riletto dall'assistente perdeva i leggii di batteria e timpani e lo sgabello delle percussioni (conteggi diversi da quelli dell'app).
-- Solo additivo: nessuna chiave tolta o rinominata, permessi invariati (create or replace li conserva). Ridefinita dall'ULTIMA versione (0140, sezione 3).
--
-- RITORNO INDIETRO (nessun dato cambia; `create or replace` con la stessa firma: permessi e grant restano; nessuna Edge Function da toccare):
--   `mcp_leggi_per` → 0140_mcp_c10_collaudo.sql, sezione «3. mcp_leggi_per (D1)»: da `create or replace function public.mcp_leggi_per` a `end $$;`.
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
      -- E1 (0127): la versione della scena (per scrivere solo se non è cambiata), il numero vN, bozza/chiusa, esportata sì/no
      'versione_scena', public.palco_impronta_scena(v.val -> 'state'),
      'versione', case when jsonb_typeof(v.val #> '{state,versione}') = 'number' and (v.val #>> '{state,versione}') ~ '^[0-9]{1,3}$' then v.val #> '{state,versione}' end,
      'stato', case when coalesce(v.val #>> '{state,status}', 'bozza') in ('', 'bozza') then 'bozza' else 'chiusa' end,
      'esportata', coalesce((jsonb_typeof(v.val #> '{state,pdfEsportato}') = 'object')
                   or (jsonb_typeof(v.val #> '{state,storico}') = 'array' and (v.val #>> '{state,versione}') is not null
                       and exists (select 1 from jsonb_array_elements(v.val #> '{state,storico}') e where jsonb_typeof(e) = 'object' and e ->> 'v' = v.val #>> '{state,versione}')), false),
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
          'vsec', case when jsonb_typeof(i.val -> 'vsec') = 'number' and i.val ->> 'vsec' in ('1', '2') then i.val -> 'vsec' end,
          -- C6: il microfono proprio di una postazione d'archi (solo booleano): senza, il conto dei microfoni di un progetto riletto non torna con quello alla creazione
          'ownMic', case when jsonb_typeof(i.val -> 'ownMic') = 'boolean' then i.val -> 'ownMic' end,
          -- C10/D1 (0140): la modalità del microfono di una VOCE (cantante, corista…): una voce in panoramica non ha un canale suo; senza questi tre campi ogni voce riletta conta 1 microfono.
          -- Solo valori di forma nota: `micMode` uno dei sei dell'app, `mano` e `nomic` booleani (i vecchi flag); altro = assente
          'micMode', case when i.val ->> 'micMode' in ('tonda', 'giraffa', 'mano', 'pano', 'archetto', 'lavalier') then i.val -> 'micMode' end,
          'mano', case when jsonb_typeof(i.val -> 'mano') = 'boolean' then i.val -> 'mano' end,
          'nomic', case when jsonb_typeof(i.val -> 'nomic') = 'boolean' then i.val -> 'nomic' end,
          -- 0148: ciò che i conteggi dell'app leggono e la lettura perdeva (leggii di batteria e timpani, sgabelli, sedie in poltrona, secondo leggio, panca) e l'altezza delle pedane.
          -- Solo numeri, booleani e valori noti: `parti` tiene le chiavi dei pezzi configurabili dell'app (booleani; toms, crash, congas, count interi 0-9; layout e orient solo i valori dell'app), mai testo libero.
          'h', case when jsonb_typeof(i.val -> 'h') = 'number' then case when (i.val ->> 'h')::numeric between 0 and 2000 then i.val -> 'h' end end,
          'leggio2', case when jsonb_typeof(i.val -> 'leggio2') = 'boolean' then i.val -> 'leggio2' end,
          'sgab', case when jsonb_typeof(i.val -> 'sgab') = 'boolean' then i.val -> 'sgab' end,
          'panca', case when jsonb_typeof(i.val -> 'panca') = 'boolean' then i.val -> 'panca' end,
          'poltrona', case when jsonb_typeof(i.val -> 'poltrona') = 'boolean' then i.val -> 'poltrona' end,
          'parti', case when jsonb_typeof(i.val -> 'parts') = 'object' then (
              select jsonb_object_agg(p.key, p.value) from jsonb_each(i.val -> 'parts') p
               where (jsonb_typeof(p.value) = 'boolean' and p.key in ('mus', 'stool', 'leggio', 'lefty', 'floor', 'floor2', 'hihat', 'ride', 'kick2', 'kickio', 'congaMic', 'bongos', 'chimes', 'campanaccio', 'piatto', 'tavolo'))
                  or (p.key in ('toms', 'crash', 'congas', 'count') and jsonb_typeof(p.value) = 'number' and p.value::text ~ '^[0-9]$')
                  or (p.key = 'layout' and jsonb_typeof(p.value) = 'string' and p.value #>> '{}' in ('arco', 'linea'))
                  or (p.key = 'orient' and jsonb_typeof(p.value) = 'string' and p.value #>> '{}' in ('americano', 'tedesco'))) end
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
                            'bloccato', coalesce(v_p.is_locked, false), 'attiva', v_att, 'scene', v_scene,
                            'versione_palco', public.palco_rev(v_p.updated_at));
end $$;
