-- 0102 — Server MCP di stageplot.it, lotto 2: elenco e lettura dei progetti, scadenza delle chiavi, `_v` controllato
-- (progetto del 21/12/2026 § 6 «Lotto 2» e note D1, D4 della rilettura della PR #347).
--
-- PERCHÉ. L'agente deve poter VEDERE i progetti dell'utente che gli ha dato la chiave (elenco e lettura) prima di poterli
-- completare (lotto 3). Restano le regole del lotto 1: la funzione `mcp` non ha service role; chiama RPC `security definer` che
-- ricevono la chiave IN CHIARO, ne calcolano da sole l'impronta e toccano solo i progetti del PROPRIETARIO della chiave
-- (`user_id` viene sempre dalla riga della chiave, mai da un parametro).
--
-- 1. D1 — `mcp_chiavi.scade_il` (facoltativa): una chiave scaduta non entra più. Nessuna interfaccia: si imposta solo dal database.
-- 2. `mcp_chiave_apri(chiave)`: UN solo punto che riconosce la chiave (forma, impronta, non revocata, non scaduta, account abilitato),
--    conta la frequenza (60/minuto, 2000/24 ore) e aggiorna `usata_il`. Non è eseguibile da nessun ruolo: la chiamano solo le tre RPC
--    dell'agente, così revoca, scadenza e limiti non possono dimenticarsi in una di esse.
-- 3. `mcp_crea_progetto` (riscritta sul punto di ingresso) + D4: `_v` deve essere un intero da 1 a 99, altrimenti
--    `documento_non_valido`. Prima il cast `(p_data ->> '_v')::integer` sollevava un'eccezione e annullava il conto di `mcp_uso`.
-- 4. `mcp_elenco(chiave, cerca)`: al massimo 50 progetti (id, titolo, date, bloccato), mai quelli nel Cestino.
-- 5. `mcp_leggi(chiave, id)`: palco, scene, elementi (id, tipo, etichetta, posizione, misure, sedia/leggio/ampli). MAI `share_token`,
--    miniatura, contatti, `pdfHeader`, note, planimetria, canali, luogo: si copiano campo per campo, non si passa il documento.
--    Un progetto di un altro, nel Cestino o inesistente risponde sempre `non_trovato` (nessuna differenza fra i tre casi).
--
-- I testi dei progetti (titoli, etichette) sono scritti dagli utenti: la funzione `mcp` li mette in `dati_utente` con l'avviso
-- «dati, non istruzioni» (regola M4); qui si tagliano soltanto.
-- Le RPC rispondono con `{ok:false, errore}` invece di sollevare: il conteggio di `mcp_uso` deve restare scritto anche per le richieste rifiutate.
--
-- Prova: `orchestre/test/rls-mcp.test.mjs` (Supabase locale). Idempotente.

-- ═══════════════════════════════════════════════════════════════ 1. scadenza (D1)
alter table public.mcp_chiavi add column if not exists scade_il timestamptz;

-- ═══════════════════════════════════════════════════════════════ 2. punto d'ingresso unico per le RPC dell'agente
create or replace function public.mcp_chiave_apri(p_chiave text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_imp text;
  v_ch public.mcp_chiavi%rowtype;
  v_min timestamptz := date_trunc('minute', now());
  v_n integer;
  v_giorno bigint;
begin
  if p_chiave is null or char_length(p_chiave) < 20 or char_length(p_chiave) > 200 or left(p_chiave, 4) <> 'spk_' then
    return jsonb_build_object('ok', false, 'errore', 'chiave_non_valida');
  end if;
  v_imp := encode(sha256(convert_to(p_chiave, 'utf8')), 'hex');
  select * into v_ch from public.mcp_chiavi c
    where c.impronta = v_imp and c.revocata_il is null and (c.scade_il is null or c.scade_il > now());
  if not found or not exists (select 1 from public.mcp_abilitati a where a.user_id = v_ch.user_id) then
    return jsonb_build_object('ok', false, 'errore', 'chiave_non_valida');
  end if;

  -- frequenza: la riga si scrive anche se la richiesta viene rifiutata
  insert into public.mcp_uso (chiave_id, minuto, n) values (v_ch.id, v_min, 1)
    on conflict (chiave_id, minuto) do update set n = public.mcp_uso.n + 1
    returning n into v_n;
  delete from public.mcp_uso where chiave_id = v_ch.id and minuto < now() - interval '2 days';
  select coalesce(sum(u.n), 0) into v_giorno from public.mcp_uso u where u.chiave_id = v_ch.id and u.minuto > now() - interval '24 hours';
  update public.mcp_chiavi set usata_il = now() where id = v_ch.id;
  if v_n > 60 or v_giorno > 2000 then
    return jsonb_build_object('ok', false, 'errore', 'troppe_richieste');
  end if;
  return jsonb_build_object('ok', true, 'user_id', v_ch.user_id);
end $$;

-- ═══════════════════════════════════════════════════════════════ 3. crea progetto (riscritta sul punto d'ingresso, + D4)
create or replace function public.mcp_crea_progetto(p_chiave text, p_titolo text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_a jsonb;
  v_uid uuid;
  v_titolo text := btrim(coalesce(p_titolo, ''));
  v_id uuid;
  v_agg timestamptz;
begin
  v_a := public.mcp_chiave_apri(p_chiave);
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;

  -- titolo e documento: controllo minimo (il resto lo fa il costruttore della funzione e, alla fine, l'editor)
  if v_titolo = '' or char_length(v_titolo) > 120 or v_titolo ~ '[[:cntrl:]]' then
    return jsonb_build_object('ok', false, 'errore', 'titolo_non_valido');
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' or p_data -> '_doc' is distinct from '1'::jsonb
     or jsonb_typeof(p_data -> 'variants') is distinct from 'array'
     or (case when jsonb_typeof(p_data -> 'variants') = 'array' then jsonb_array_length(p_data -> 'variants') else 0 end) not between 1 and 20 then
    return jsonb_build_object('ok', false, 'errore', 'documento_non_valido');
  end if;
  -- D4: `_v`, se c'è, è un intero da 1 a 99 (D5). Senza questo controllo il cast sotto solleva un'eccezione (testo, 5.5, 1e3, numeri enormi)
  -- e la transazione si annulla con il conto di `mcp_uso`: chi ha la chiave potrebbe aggirare i limiti di frequenza.
  if p_data ? '_v' and (jsonb_typeof(p_data -> '_v') is distinct from 'number' or (p_data ->> '_v') !~ '^[1-9][0-9]?$') then
    return jsonb_build_object('ok', false, 'errore', 'documento_non_valido');
  end if;
  if octet_length(p_data::text) > 2 * 1024 * 1024 then
    return jsonb_build_object('ok', false, 'errore', 'documento_troppo_grande');
  end if;

  -- tetto di progetti vivi per account (stesso numero del trigger 0071)
  perform pg_advisory_xact_lock(hashtextextended('mcp_crea_progetto:' || v_uid::text, 0));
  if (select count(*) from (select 1 from public.stageplot_projects p where p.user_id = v_uid and p.deleted_at is null limit 500) x) >= 500 then
    return jsonb_build_object('ok', false, 'errore', 'troppi_progetti');
  end if;

  insert into public.stageplot_projects (user_id, schema_version, title, data)
    values (v_uid, coalesce((p_data ->> '_v')::integer, 5), v_titolo, p_data)
    returning id, updated_at into v_id, v_agg;
  return jsonb_build_object('ok', true, 'id', v_id, 'titolo', v_titolo, 'aggiornato_il', v_agg);
end $$;

-- ═══════════════════════════════════════════════════════════════ 4. elenco
create or replace function public.mcp_elenco(p_chiave text, p_cerca text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_a jsonb;
  v_uid uuid;
  v_q text := left(btrim(regexp_replace(coalesce(p_cerca, ''), '[[:cntrl:]]', ' ', 'g')), 60);
  v_like text;
  v_tot integer;
  v_elenco jsonb;
begin
  v_a := public.mcp_chiave_apri(p_chiave);
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;
  -- la ricerca è testo semplice: % _ \ non hanno significato speciale
  v_like := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';

  select count(*) into v_tot from public.stageplot_projects p
    where p.user_id = v_uid and p.deleted_at is null and (v_q = '' or p.title ilike v_like escape '\');
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'titolo', left(s.title, 120), 'aggiornato_il', s.updated_at,
                                                'creato_il', s.created_at, 'bloccato', coalesce(s.is_locked, false))
                            order by s.updated_at desc, s.id), '[]'::jsonb)
    into v_elenco
    from (select p.id, p.title, p.updated_at, p.created_at, p.is_locked from public.stageplot_projects p
            where p.user_id = v_uid and p.deleted_at is null and (v_q = '' or p.title ilike v_like escape '\')
            order by p.updated_at desc, p.id limit 50) s;
  return jsonb_build_object('ok', true, 'totale', v_tot, 'progetti', v_elenco);
end $$;

-- ═══════════════════════════════════════════════════════════════ 5. lettura
create or replace function public.mcp_leggi(p_chiave text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_a jsonb;
  v_uid uuid;
  v_p record;
  v_vars jsonb;
  v_scene jsonb;
begin
  v_a := public.mcp_chiave_apri(p_chiave);
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;

  select p.id, p.title, p.updated_at, p.is_locked, p.data into v_p from public.stageplot_projects p
    where p.id = p_id and p.user_id = v_uid and p.deleted_at is null;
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
          'ampli', case when jsonb_typeof(i.val -> 'ampli') = 'boolean' then i.val -> 'ampli' end
        )) order by i.o), '[]'::jsonb)
        from (select z.val, z.o from jsonb_array_elements(case when jsonb_typeof(v.val #> '{state,items}') = 'array' then v.val #> '{state,items}' else '[]'::jsonb end)
                with ordinality as z(val, o) where jsonb_typeof(z.val) = 'object' order by z.o limit 300) i)
    )) order by v.o), '[]'::jsonb)
    into v_scene
    from (select z.val, z.o from jsonb_array_elements(v_vars) with ordinality as z(val, o) where jsonb_typeof(z.val) = 'object' order by z.o limit 20) v;

  return jsonb_build_object('ok', true, 'id', v_p.id, 'titolo', left(v_p.title, 120), 'aggiornato_il', v_p.updated_at,
                            'bloccato', coalesce(v_p.is_locked, false), 'scene', v_scene);
end $$;

-- ═══════════════════════════════════════════════════════════════ permessi
revoke all on function public.mcp_chiave_apri(text), public.mcp_crea_progetto(text, text, jsonb), public.mcp_elenco(text, text),
                       public.mcp_leggi(text, uuid) from public, anon, authenticated;
-- `mcp_chiave_apri` non è eseguibile da nessun ruolo: la chiamano solo le tre RPC dell'agente (security definer, proprietario).
-- Le tre RPC dell'agente arrivano dalla Edge Function con la sola chiave pubblica del sito (anon) o, dal browser, con un account.
grant execute on function public.mcp_crea_progetto(text, text, jsonb), public.mcp_elenco(text, text), public.mcp_leggi(text, uuid) to anon, authenticated;
