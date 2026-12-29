-- 0160 (29/12/2026) — il titolo del progetto passa dalla stessa maschera del resto anche in elenco, lettura del progetto, lettura e ricerca della scheda, Cestino.
--
-- `prossimi_eventi` e `controlla_evento` lo facevano già, ma con la maschera dei testi: un titolo che comincia con una data scritta con gli spazi («2026 12 15 Concerto») usciva senza data.
-- `sch_maschera_titolo` = `sch_maschera`, ma le date e le stagioni nelle scritture comuni (spazi, trattini, tutte attaccate) restano intere; se prima c'è un prefisso telefonico vince la maschera. La usano tutti i sette punti.
-- · con i telefoni interi (permesso di condivisione, app) il titolo della scheda torna intero, come i testi;
-- · la ricerca e l'ordine lavorano ancora sul titolo vero: si trova come prima;
-- · nessuna di queste funzioni scrive il titolo; il titolo salvato non cambia. Le etichette del disegno restano come sono (decisione: sono sigle di materiali).
-- Le funzioni sotto sono copie dell'ultima versione con il solo titolo cambiato: stessa firma, permessi e grant restano.
--
-- RITORNO INDIETRO (nessun dato cambia; nessuna Edge Function da toccare): rieseguire, da `create or replace` a `$$;`:
--   `mcp_elenco_voce` → 0119_mcp_elenco_eventi.sql;
--   `mcp_leggi_per` → 0148_mcp_leggi_parti.sql;
--   `sch_leggi_per` → 0125_spazi_dedicati.sql;
--   `sch_cerca_corpo` → 0140_mcp_c10_collaudo.sql;
--   `mcp_cestina_per` → 0143_mcp_cestina_progetto.sql;
--   `pe_eventi_per` → 0154_mcp_eventi_366.sql;
--   `ce_dati_per` → 0129_mcp_controlla_evento.sql;
--   poi `drop function public.sch_maschera_titolo(text);`
set lock_timeout = '5s';

create or replace function public.sch_maschera_titolo(p text)
returns text language plpgsql immutable set search_path = '' as $$
declare
  -- anno-mese-giorno, giorno-mese-anno (lo stesso separatore due volte, o attaccati), stagione o anni «2026-2027», «1813-1901»
  v_data text := '(?<![0-9])(?:(?:19|20)[0-9]{2}( ?[/.‐‑–—-] ?|[ \u00A0])(?:0?[1-9]|1[0-2])\1(?:0?[1-9]|[12][0-9]|3[01])'
    || '|(?:0?[1-9]|[12][0-9]|3[01])( ?[/.‐‑–—-] ?|[ \u00A0])(?:0?[1-9]|1[0-2])\2(?:19|20)[0-9]{2}'
    || '|(?:19|20)[0-9]{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12][0-9]|3[01])|(?:0[1-9]|[12][0-9]|3[01])(?:0[1-9]|1[0-2])(?:19|20)[0-9]{2}'
    || '|(?:1[5-9]|20)[0-9]{2}(?: ?[/‐‑–—-] ?|[ \u00A0])(?:1[5-9]|20)[0-9]{2})(?![0-9])';
  -- un prefisso (internazionale, di città o di cellulare) che arriva fino alla data, con pochi segni in mezzo; «21:02» è un'ora
  v_prefisso text := '(?<![0-9])(?<![0-9]:)(?:(?:\+|00)[1-9][0-9]{0,5}(?:[^[:alnum:]\uE000-\uE009]{1,4}[0-9]{1,4}){0,2}'
    || '|(?:0(?:[26]|[1-9][0-9]{1,3})|3[0-9]{2})(?:[^[:alnum:]\uE000-\uE009:]{1,4}[0-9]{1,4})?)[^[:alnum:]\uE000-\uE009]{0,4}$';
  v text := p; pos integer := 1; s integer; e integer; d text;
begin
  if p is null or public.sch_maschera(p) = p then return p; end if;
  if p ~ '[\uE000-\uE009]' then return public.sch_maschera(p); end if;
  -- le cifre delle date si scambiano con segni privati, si oscura, si rimettono: le posizioni non contano
  loop
    s := regexp_instr(v, v_data, pos, 1, 0); exit when s = 0;
    e := regexp_instr(v, v_data, pos, 1, 1); pos := e;
    d := substr(v, s, e - s);
    -- «0422 12 10 2026», «+45 2012 10 15»: se subito prima c'è un prefisso (anche con un altro gruppo in mezzo) è un numero, qualunque cosa ci sia ancora prima
    if right(substr(v, 1, s - 1), 40) ~ v_prefisso then continue; end if;
    -- «02 12 2026 45»: comincia come un prefisso di due cifre e dopo ci sono altre cifre che non sono un'ora né un'altra data
    if d ~ '^0[26]' and (d ~ '^[0-9]+$' or substr(v, e) ~ '^[^[:alnum:]\uE000-\uE009]{1,4}[0-9]{2,}(?![0-9]*[.:][0-9]{2})' and substr(v, e) !~ ('^[^[:alnum:]]{1,4}' || v_data)) then continue; end if;
    v := overlay(v placing translate(d, '0123456789', E'\uE000\uE001\uE002\uE003\uE004\uE005\uE006\uE007\uE008\uE009') from s for e - s);
  end loop;
  return translate(public.sch_maschera(v), E'\uE000\uE001\uE002\uE003\uE004\uE005\uE006\uE007\uE008\uE009', '0123456789');
end $$;
revoke all on function public.sch_maschera_titolo(text) from public, anon, authenticated;
grant execute on function public.sch_maschera_titolo(text) to service_role;

-- mcp_elenco_voce: dalla 0119, cambia solo il titolo
create or replace function public.mcp_elenco_voce(p_id uuid, p_titolo text, p_agg timestamptz, p_creato timestamptz, p_bloccato boolean, p_ev jsonb, p_ha_scheda boolean)
returns jsonb language sql immutable security definer set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object('id', p_id, 'titolo', left(public.sch_maschera_titolo(p_titolo), 120), 'aggiornato_il', p_agg, 'creato_il', p_creato, 'bloccato', coalesce(p_bloccato, false),
           'ha_scheda', coalesce(p_ha_scheda, false)) || coalesce(p_ev, '{}'::jsonb))
$$;

-- mcp_leggi_per: dalla 0148, cambia solo il titolo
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

  return jsonb_build_object('ok', true, 'id', v_p.id, 'titolo', left(public.sch_maschera_titolo(v_p.title), 120), 'aggiornato_il', v_p.updated_at,
                            'bloccato', coalesce(v_p.is_locked, false), 'attiva', v_att, 'scene', v_scene,
                            'versione_palco', public.palco_rev(v_p.updated_at));
end $$;

-- sch_leggi_per: dalla 0125, cambia solo il titolo
create or replace function public.sch_leggi_per(p_uid uuid, p_id uuid, p_sezione text, p_tel boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_sez text; v_rev integer; v_tit text; v_sp boolean := public.sp_attivo();
begin
  if p_sezione is not null then
    v_sez := public.sch_sezione(p_sezione);
    if v_sez is null then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('sezione sconosciuta')); end if;
  end if;
  if not public.sch_assicura(p_uid, p_id) then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  select s.revisione into v_rev from public.stageplot_schede s where s.project_id = p_id;
  select p.title into v_tit from public.stageplot_projects p where p.id = p_id;
  return jsonb_build_object('ok', true, 'id', p_id, 'progetto', case when coalesce(p_tel, false) then v_tit else public.sch_maschera_titolo(v_tit) end, 'revisione', v_rev, 'telefoni_oscurati', not coalesce(p_tel, false),
    'sezioni', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'sezione', s.sezione, 'nome', public.sch_nome(s.sezione), 'versione', s.versione, 'aggiornato_il', s.aggiornato_il,
        'testo', case when coalesce(p_tel, false) then s.testo else public.sch_maschera(s.testo) end,
        'formato', case when s.testo = '' then public.sch_modello(s.sezione) end,
        'spazio', case when v_sp and exists (select 1 from public.stageplot_spazi z where z.project_id = p_id and z.spazio = s.sezione) then s.sezione end,
        'derivata', case when v_sp and exists (select 1 from public.stageplot_spazi z where z.project_id = p_id and z.spazio = s.sezione) then true end)) order by public.sch_ordine(s.sezione))
      from public.stageplot_scheda_sezioni s where s.project_id = p_id and (v_sez is null or s.sezione = v_sez)), '[]'::jsonb));
end $$;

-- sch_cerca_corpo: dalla 0140, cambia solo il titolo
create or replace function public.sch_cerca_corpo(p_uid uuid, p_tok text[], p_forti text[], p_q integer)
returns jsonb language sql stable security definer set search_path = '' as $$
  with dati as materialized (
    select i.project_id, (regexp_match(i.testo, 'Data:\s*([0-9]{2}/[0-9]{2}/[0-9]{4})'))[1] as data
      from public.stageplot_scheda_sezioni i where i.user_id = p_uid and i.sezione = 'info'
  ), b as materialized (
    select s.project_id, p.title, s.sezione, s.aggiornato_il, s.testo, public.sch_fold(s.testo) as ft,
           public.sch_fold(public.sch_nome(s.sezione) || ' ' || s.sezione) as nome, public.sch_fold(p.title) as titolo, d.data,
           case when d.data is not null then substr(d.data, 7, 4) || substr(d.data, 4, 2) || substr(d.data, 1, 2) end as chiave
      from public.stageplot_scheda_sezioni s join public.stageplot_projects p on p.id = s.project_id left join dati d on d.project_id = s.project_id
     where s.user_id = p_uid and p.user_id = p_uid and p.deleted_at is null
  ), c as materialized (
    select b.*, k.nt, k.nn, k.nx, k.nf
      from b cross join lateral (
        select count(*) filter (where strpos(b.ft, t) > 0) as nt, count(*) filter (where strpos(b.nome, t) > 0) as nn,
               count(*) filter (where strpos(b.ft, t) > 0 or strpos(b.nome, t) > 0 or strpos(b.titolo, t) > 0) as nx,
               (select count(*) from unnest(p_forti) f where strpos(b.ft, f) > 0 or strpos(b.nome, f) > 0) as nf
          from unnest(p_tok) t) k
  ), tutte as (
    select c.*, false as parz from c where c.nx = cardinality(p_tok) and (c.nt > 0 or c.nn > 0)
     order by c.chiave desc nulls last, c.aggiornato_il desc limit p_q
  ), ripiego as (
    select c.*, true as parz from c where not exists (select 1 from tutte) and cardinality(p_forti) > 0 and c.nf > 0 and btrim(c.testo, E' \t\r\n') <> ''
     order by c.nf desc, c.chiave desc nulls last, c.aggiornato_il desc limit p_q
  ), z as (
    select *, nx as ord from tutte union all select *, nf from ripiego
  ), q as (
    select z.*, coalesce((select min(strpos(z.ft, t)) from unnest(case when z.parz then p_forti else p_tok end) t where strpos(z.ft, t) > 0), 0) as pos, public.sch_maschera(z.testo) as m
      from z
  )
  select jsonb_build_object('parziale', coalesce(bool_or(q.parz), false), 'risultati', coalesce(jsonb_agg(jsonb_build_object('id', q.project_id, 'progetto', public.sch_maschera_titolo(q.title), 'data', q.data, 'sezione', q.sezione,
        'nome', public.sch_nome(q.sezione), 'estratto',
           case when public.sch_colonne(q.sezione) is not null and q.pos > 0 then
                  left(coalesce((regexp_match(substr(q.m, 1, q.pos - 1), '[^' || E'\n' || ']*$'))[1], '') || coalesce((regexp_match(substr(q.m, q.pos), '^[^' || E'\n' || ']*'))[1], ''), 400)
                else replace(substr(q.m, greatest(1, case when q.pos > 0 then q.pos - 60 else 1 end), 160), E'\n', ' ') end)
        order by q.ord desc, q.chiave desc nulls last, q.aggiornato_il desc), '[]'::jsonb))
  from q
$$;

-- mcp_cestina_per: dalla 0143, cambia solo il titolo
create or replace function public.mcp_cestina_per(p_uid uuid, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_p record;
  v_ora timestamptz := now();
begin
  -- la riga si blocca: due richieste insieme non si sorpassano, e un salvataggio dell'editor in corso aspetta o ci precede
  select p.id, p.title, p.creato_da_mcp, p.created_at, p.updated_at, p.deleted_at, p.is_locked, p.share_token into v_p
    from public.stageplot_projects p
   where p.id = p_id and p.user_id = p_uid
     for update;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if v_p.creato_da_mcp is not true then
    -- nel Cestino e dell'editor: per lo strumento «non esiste» (come per le altre RPC); vivo e dell'editor: errore chiaro
    if v_p.deleted_at is not null then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
    return jsonb_build_object('ok', false, 'errore', 'creato_nell_editor');
  end if;
  -- già nel Cestino (di questo strumento o dell'utente): idempotente, nessuna scrittura
  if v_p.deleted_at is not null then
    return jsonb_build_object('ok', true, 'id', v_p.id, 'titolo', left(public.sch_maschera_titolo(v_p.title), 120), 'cestinato_il', v_p.deleted_at, 'gia_nel_cestino', true);
  end if;
  if v_p.created_at < v_ora - interval '24 hours' then return jsonb_build_object('ok', false, 'errore', 'oltre_24_ore'); end if;
  -- mai toccato dall'editor: ogni update (trigger 0011) porta updated_at a now(); alla creazione i due istanti sono uguali
  if v_p.updated_at is distinct from v_p.created_at or v_p.is_locked is true or v_p.share_token is not null then
    return jsonb_build_object('ok', false, 'errore', 'modificato_nell_editor');
  end if;
  -- lavoro UMANO sul progetto che non passa dalla riga del progetto (nessun update, quindi `updated_at` non si muove): la scheda scritta dall'app, i contatti e i reparti,
  -- le richieste di setup, i biglietti, la consulenza, i collegamenti di Orchestre. Il «riempimento» automatico della scheda all'apertura non conta (lo fa l'app da sola).
  if exists (select 1 from public.stageplot_scheda_storico x where x.project_id = v_p.id and x.fonte = 'app' and x.tipo <> 'riempimento')
     or exists (select 1 from public.stageplot_dept_assign x where x.project_id = v_p.id)
     or exists (select 1 from public.stageplot_item_contacts x where x.project_id = v_p.id)
     or exists (select 1 from public.sp_requests x where x.project_id = v_p.id)
     or exists (select 1 from public.bgl_eventi x where x.project_id = v_p.id)
     or exists (select 1 from public.consultation_requests x where x.project_id = v_p.id)
     or exists (select 1 from public.orc_stageplot_links x where x.project_id = v_p.id) then
    return jsonb_build_object('ok', false, 'errore', 'lavoro_nell_app');
  end if;

  begin
    update public.stageplot_projects set deleted_at = v_ora where id = v_p.id and user_id = p_uid and deleted_at is null;
  exception when sqlstate '23503' then   -- guardia 0023: consulenza attiva sul progetto
    return jsonb_build_object('ok', false, 'errore', 'consulenza_attiva');
  end;
  return jsonb_build_object('ok', true, 'id', v_p.id, 'titolo', left(public.sch_maschera_titolo(v_p.title), 120), 'cestinato_il', v_ora, 'gia_nel_cestino', false);
end $$;

-- pe_eventi_per: dalla 0154, cambia solo il titolo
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
    v_o := r.ev || jsonb_build_object('id', r.id, 'titolo', case when v_tel then r.titolo else public.sch_maschera_titolo(r.titolo) end,
                   'luogo', case when v_tel then r.luogo else public.sch_maschera(r.luogo) end, 'sezione', v_sezione);
    v_eventi := v_eventi || jsonb_build_array(v_o);
  end loop;

  -- i 5 progetti senza data più recenti: aggiornati nei 30 giorni prima di `dal` (ora di Roma: nessun orologio)
  select coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'titolo', case when v_tel then z.titolo else public.sch_maschera_titolo(z.titolo) end, 'aggiornato_il', z.agg)
                            order by z.agg desc, z.id), '[]'::jsonb)
    into v_rec
    from (select x.id, x.titolo, x.agg from jsonb_to_recordset(v_tutti) as x(id uuid, titolo text, agg timestamptz, ev jsonb, luogo text)
           where x.ev ->> 'data' is null and x.ev -> 'date_discordi' is null
             and x.agg >= (p_dal::timestamp at time zone 'Europe/Rome') - interval '30 days'
           order by x.agg desc, x.id limit 5) z;

  return jsonb_build_object('ok', true, 'eventi', jsonb_strip_nulls(v_eventi), 'altri', greatest(v_in - v_max, 0),
                            'senza_data', jsonb_build_object('totale', v_sd, 'recenti', v_rec));
end $$;

-- ce_dati_per: dalla 0129, cambia solo il titolo
create or replace function public.ce_dati_per(p_uid uuid, p_dal date, p_al date, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_tutti jsonb; v_in integer; v_eventi jsonb := '[]'::jsonb; r record; v_sez jsonb; v_pal jsonb; v_lp jsonb; v_sc jsonb; v_att text;
  v_tok text[]; v_rad text[]; v_data date;
begin
  if p_id is null and (p_dal is null or p_al is null or p_dal > p_al or p_al - p_dal > 30) then
    return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('finestra: da 1 a 31 giorni'));
  end if;

  -- UNA sola lettura dei documenti (la parte pesante), come `pe_eventi_per`: con `p_id` solo quel progetto, senza solo i progetti del titolare non nel Cestino
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'titolo', p.title, 'ev', e.ev,
                  'luogo', coalesce(nullif(public.sch_t(public.ev_stato_attivo(p.data) -> 'luogo', 120), ''),
                                    (regexp_match(i.testo, '^[ \t]*Luogo[ \t]*:[ \t]*(.+?)[ \t]*$', 'ni'))[1]))), '[]'::jsonb)
    into v_tutti
    from public.stageplot_projects p
    left join public.stageplot_scheda_sezioni i on i.project_id = p.id and i.sezione = 'info'
    cross join lateral (select public.ev_evento(p.data, i.testo) as ev) e
   where p.user_id = p_uid and p.deleted_at is null and (p_id is null or p.id = p_id);

  if p_id is not null then
    if jsonb_array_length(v_tutti) = 0 then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
    v_in := 1;
  else
    select count(*) filter (where public.ev_in_finestra(x.ev, p_dal, p_al)) into v_in
      from jsonb_to_recordset(v_tutti) as x(id uuid, titolo text, ev jsonb, luogo text);
  end if;

  for r in
    select x.id, x.titolo, x.ev, x.luogo
      from jsonb_to_recordset(v_tutti) as x(id uuid, titolo text, ev jsonb, luogo text)
     where p_id is not null or public.ev_in_finestra(x.ev, p_dal, p_al)
     order by coalesce((x.ev ->> 'data')::date, (select min(d) from unnest(array[(x.ev #>> '{date_discordi,documento}')::date, (x.ev #>> '{date_discordi,scheda}')::date]) d where p_id is not null or d between p_dal and p_al)),
              coalesce(x.ev ->> 'ora', '99:99'), x.id
     limit 5
  loop
    -- la scheda (nove sezioni, testo oscurato): si apre come fa `leggi_scheda`; senza scheda utilizzabile resta vuota
    v_sez := '{}'::jsonb;
    if public.sch_assicura(p_uid, r.id) then
      select coalesce(jsonb_object_agg(s.sezione, public.sch_maschera(s.testo)), '{}'::jsonb) into v_sez
        from public.stageplot_scheda_sezioni s where s.project_id = r.id;
    end if;

    -- la scena attiva dal risultato di `mcp_leggi_per` (ultima definizione 0127): quella con l'id di `attiva`, altrimenti la prima
    v_pal := public.mcp_leggi_per(p_uid, r.id);
    v_att := v_pal ->> 'attiva';
    v_sc := null;
    if (v_pal ->> 'ok')::boolean is true and jsonb_typeof(v_pal -> 'scene') = 'array' then
      select z.val into v_sc from jsonb_array_elements(v_pal -> 'scene') with ordinality as z(val, o)
       where v_att is null or z.val ->> 'id' = v_att order by z.o limit 1;
    end if;

    -- dal_luogo: altri progetti PASSATI dello stesso titolare con lo stesso luogo (le due parole più lunghe del luogo, senza «teatro», «comunale», «piazza», «via»…, cifre escluse)
    v_lp := '[]'::jsonb;
    v_data := coalesce((r.ev ->> 'data')::date, (r.ev #>> '{date_discordi,documento}')::date, (r.ev #>> '{date_discordi,scheda}')::date);
    if coalesce(r.luogo, '') <> '' and v_data is not null then
      select array_agg(w order by char_length(w) desc, w) into v_tok
        from (select w from (select distinct w from regexp_split_to_table(regexp_replace(public.sch_fold(r.luogo), '[^a-z]+', ' ', 'g'), ' ') w
               where char_length(w) >= 4 and w not in ('teatro', 'comunale', 'piazza', 'via', 'viale', 'corso', 'largo', 'sala', 'palazzo', 'auditorium', 'chiesa', 'della', 'delle', 'degli', 'dello')) d
               order by char_length(w) desc, w limit 2) q;
      if v_tok is not null and cardinality(v_tok) > 0 then
        select array_agg(public.sch_radice(t)) into v_rad from unnest(v_tok) t;
        select coalesce(jsonb_agg(jsonb_build_object('data', y.data, 'sezione', y.sezione, 'estratto', y.estratto) order by y.d desc, y.sezione), '[]'::jsonb) into v_lp from (
          select z.d, to_char(z.d, 'YYYY-MM-DD') as data, z.sezione, left(replace(z.t, E'\n', ' '), 300) as estratto
            from (
              select public.ev_data_scheda(i.testo) as d, s.sezione,
                     case when s.sezione = 'note'
                          then (select string_agg(l, E'\n') from (select l from regexp_split_to_table(public.sch_maschera(s.testo), E'\n') l
                                 where public.sch_fold(l) ~ '(da chiarire|da verificare|da confermare|discord|problem)' limit 2) q2)
                          else btrim(public.sch_maschera(s.testo)) end as t
                from public.stageplot_projects p2
                join public.stageplot_scheda_sezioni i on i.project_id = p2.id and i.sezione = 'info'
                join public.stageplot_scheda_sezioni s on s.project_id = p2.id and s.sezione in ('post_concerto', 'note')
               where p2.user_id = p_uid and p2.deleted_at is null and p2.id <> r.id and s.user_id = p_uid
                 and not exists (select 1 from unnest(v_rad) t where strpos(public.sch_fold(coalesce((regexp_match(i.testo, '^[ \t]*Luogo[ \t]*:[ \t]*(.+?)[ \t]*$', 'ni'))[1], '')), t) = 0)
            ) z
           where z.d is not null and z.d < v_data and coalesce(z.t, '') <> ''
           order by z.d desc, z.sezione limit 3) y;
      end if;
    end if;

    v_eventi := v_eventi || jsonb_build_array(r.ev || jsonb_build_object('id', r.id, 'titolo', public.sch_maschera_titolo(r.titolo), 'luogo', public.sch_maschera(r.luogo),
                   'sezioni', v_sez, 'scena', v_sc, 'dal_luogo', v_lp));
  end loop;

  return jsonb_build_object('ok', true, 'eventi', jsonb_strip_nulls(v_eventi), 'altri', greatest(v_in - 5, 0));
end $$;
