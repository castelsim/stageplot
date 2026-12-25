-- 0140 (25/12/2026; numero PROVVISORIO: il definitivo lo dà l'ordine di merge) — C10 dal collaudo MCP del 25/12 (difetti D2 e D3).
--
--  D2. `sch_cerca_corpo` (cerca_schede): nel RIPIEGO `parziale` («almeno una parola forte») una sezione con il testo VUOTO non è mai un risultato (prima «mixerini zzzqwx» restituiva
--      le sezioni «mixerini» di altri eventi trovate dal solo nome, con l'estratto vuoto). Ora: o c'è un estratto vero, o niente. La ricerca con TUTTE le parole resta quella della 0135
--      (il solo nome della sezione, es. «mixerini», elenca ancora le sezioni, come prova C4); l'avviso sulle parole di una lettera ignorate («scaletta 7») lo dà la funzione `mcp`, non il SQL.
--  D3. `sch_maschera`: «ordinanza 456/2008» (numero e anno di un atto, 7 cifre in tutto) veniva oscurato come un telefono («ordinanza ••• 2008»). Ora numero e anno si coprono come le date
--      SOLO se una parola d'atto (ordinanza, ord., delibera, decreto, determina, verbale, protocollo, prot., n., n°, nr., numero, autorizzazione, pratica, permesso, licenza) li precede subito,
--      il numero ha 2-5 cifre e il secondo gruppo è un anno 19xx/20xx isolato (nessuna cifra lo segue, nemmeno dopo uno spazio o un separatore: «n. 049/2019 345» è un telefono). Telefoni veri, con o senza parola davanti («Tel. 0422 123456», «n. 0422/123456»): oscurati come prima.
--      Cambia anche l'uscita di `sp_ha_contatti`, `sp_senza_contatti`, `pe_filtra` e `sch_cerca_corpo`, che chiamano `sch_maschera`: solo per quei numeri-d'atto (più cifre visibili SOLO lì: numero e anno di un atto con la parola d'atto davanti).
--  D1. `mcp_leggi_per`: esporta anche `micMode`, `mano`, `nomic` di ogni elemento (solo valori di forma nota). Il conto dei microfoni conta una VOCE (cantante, corista, relatore, moderatore, attore)
--      come l'app: 1 canale, 0 se è in panoramica. Senza questi campi la lettura di un progetto non distingue un coro panoramico da una voce con il suo microfono.
--
-- RITORNO INDIETRO (nessun dato cambia; `create or replace` con la stessa firma: permessi e grant restano; nessuna Edge Function da toccare):
--   1. `sch_maschera`    → 0138_sic14_scheda_telefoni.sql, da `create or replace function public.sch_maschera(p text)` a `end $$;` (sezione «1. sch_maschera»);
--   2. `sch_cerca_corpo` → 0135_mcp_ricerche_filtri.sql, da `create or replace function public.sch_cerca_corpo` al `grant execute` che lo segue;
--   3. `mcp_leggi_per`    → 0139_mcp_c6_ownmic.sql (stessa firma, senza i tre campi).
set lock_timeout = '5s';

-- ═══════════════════════════════════════════════ 1. sch_maschera (D3)

create or replace function public.sch_maschera(p text)
returns text language plpgsql immutable set search_path = '' as $$
declare
  v_copia text := p; pat text[] := array[
    '\+?[0-9][0-9 /()‐‑-]{5,}[0-9]',
    '(?:\+[0-9]{1,3} )?[0-9]{2,6}([.‐‑–−-])[0-9]{2,10}(?:\1[0-9]{2,10}){0,4}'];
  v_dat text := '[0-9]{1,4}[/.][0-9]{1,2}[/.][0-9]{2,4}|[0-9]{4}-[0-9]{2}-[0-9]{2}';
  v_atto text := '(?<=\m(?:ordinanza|ord\.|delibera|decreto|determina|verbale|protocollo|prot\.|n\.|n°|nr\.|numero|autorizzazione|pratica|permesso|licenza)[ ]{0,2})[0-9]{2,5} ?[/-] ?(?:19|20)[0-9]{2}(?![ ]{0,2}[/.‐‑–−-]?[ ]{0,2}[0-9])';
  a integer[] := '{}'; b integer[] := '{}'; ms integer[] := '{}'; me integer[] := '{}';
  x text; s integer; e integer; pos integer; k integer; cs integer; ce integer; v_out text := ''; cur integer := 1; d text;
begin
  if p is null or p = '' then return p; end if;
  -- le date si coprono con «#» della STESSA lunghezza: le posizioni restano quelle del testo vero
  pos := 1;
  loop
    s := regexp_instr(v_copia, v_dat, pos, 1, 0); exit when s = 0;
    e := regexp_instr(v_copia, v_dat, pos, 1, 1);
    v_copia := overlay(v_copia placing repeat('#', e - s) from s for e - s); pos := e;
  end loop;
  -- D3 (0140): «ordinanza 456/2008», «delibera n. 123-2024»: numero e anno di un atto NON sono un telefono. Si coprono come le date, ma solo se la parola che li annuncia
  -- (ordinanza, delibera, n., prot.…) li precede subito, il numero ha 2-5 cifre e il secondo gruppo è un anno 19xx/20xx isolato: un telefono vero («0422 123456») non ha questa forma.
  pos := 1;
  loop
    s := regexp_instr(v_copia, v_atto, pos, 1, 0, 'i'); exit when s = 0;
    e := regexp_instr(v_copia, v_atto, pos, 1, 1, 'i');
    v_copia := overlay(v_copia placing repeat('#', e - s) from s for e - s); pos := e;
  end loop;
  -- ogni forma: gli intervalli con 7+ cifre
  foreach x in array pat loop
    pos := 1;
    loop
      s := regexp_instr(v_copia, x, pos, 1, 0); exit when s = 0;
      e := regexp_instr(v_copia, x, pos, 1, 1);
      if char_length(regexp_replace(substr(v_copia, s, e - s), '[^0-9]', '', 'g')) >= 7 then a := a || s; b := b || e; end if;
      pos := e;
    end loop;
  end loop;
  if cardinality(a) = 0 then return p; end if;
  -- unione degli intervalli che si sovrappongono (una forma lunga non deve mangiare l'inizio di un'altra e lasciare cifre in chiaro)
  for k in select z.i from unnest(a) with ordinality z(v, i) order by z.v, b[z.i] desc loop
    if cardinality(ms) > 0 and a[k] < me[cardinality(me)] then
      me[cardinality(me)] := greatest(me[cardinality(me)], b[k]);
    else ms := ms || a[k]; me := me || b[k]; end if;
  end loop;
  for k in 1 .. cardinality(ms) loop
    d := regexp_replace(substr(p, ms[k], me[k] - ms[k]), '[^0-9]', '', 'g');
    v_out := v_out || substr(p, cur, ms[k] - cur) || '••• ' || right(d, 4); cur := me[k];
  end loop;
  return v_out || substr(p, cur);
end $$;

-- ═══════════════════════════════════════════════ 2. sch_cerca_corpo (D2)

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
  select jsonb_build_object('parziale', coalesce(bool_or(q.parz), false), 'risultati', coalesce(jsonb_agg(jsonb_build_object('id', q.project_id, 'progetto', q.title, 'data', q.data, 'sezione', q.sezione,
        'nome', public.sch_nome(q.sezione), 'estratto',
           case when public.sch_colonne(q.sezione) is not null and q.pos > 0 then
                  left(coalesce((regexp_match(substr(q.m, 1, q.pos - 1), '[^' || E'\n' || ']*$'))[1], '') || coalesce((regexp_match(substr(q.m, q.pos), '^[^' || E'\n' || ']*'))[1], ''), 400)
                else replace(substr(q.m, greatest(1, case when q.pos > 0 then q.pos - 60 else 1 end), 160), E'\n', ' ') end)
        order by q.ord desc, q.chiave desc nulls last, q.aggiornato_il desc), '[]'::jsonb))
  from q
$$;
revoke all on function public.sch_cerca_corpo(uuid, text[], text[], integer) from public, anon, authenticated;
grant execute on function public.sch_cerca_corpo(uuid, text[], text[], integer) to service_role;

-- ═══════════════════════════════════════════════ 3. mcp_leggi_per (D1)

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
          'nomic', case when jsonb_typeof(i.val -> 'nomic') = 'boolean' then i.val -> 'nomic' end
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
