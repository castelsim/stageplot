-- 0149 — Modifica del palco, lotto B «Porta» (progetto del 27/12/2026, «Modificare uno stage plot da Claude o ChatGPT», §§ 1, 2, 4, 5). TUTTO SPENTO: `palco_scrittura` resta 0.
-- Solo database: nessuno strumento MCP (lotto D), nessuna interfaccia (lotto A). Nessun documento di nessun progetto viene toccato dalla migrazione.
--
-- COSA FA
--  1. La versione (o alternativa) nuova nata dalla scena ATTIVA diventa l'attiva: PDF, conteggi e link vivo leggono la scena attiva (difetto § 2.1).
--     Ha il numero che le darebbe l'app (`palco_numero_scena`: scritto, «vN» del titolo, posizione) e si porta la planimetria (`venue_image`, per id di scena).
--  2. ANNULLA (`mcp_palco_annulla`): se la modifica aveva creato una versione, la toglie e riapre quella di prima, solo se nessuno l'ha toccata (né modificata, né rinominata, né chiusa,
--     né esportata, né condivisa con un link (`versione_condivisa`), né ne è nata un'altra); altrimenti lascia tutto e spiega. Se era una modifica nella scena, la riporta com'era, solo se nessuno l'ha toccata dopo.
--     Ogni scrittura dell'agente si segna in `mcp_palco_scritture` (la riga segue il punto di cronologia: potato il punto, l'annulla non c'è più e resta il ripristino).
--  3. La cronologia restituita in lettura porta `client` (id dell'app collegata) e `applicazione` (il suo nome, da `auth.oauth_clients`; testo scelto dall'app = DATO, mai istruzione).
--  4. ESPORTAZIONI DEL CONNETTORE (`mcp_palco_esportata`): il PDF fatto in chat registra la versione come esportata, in `mcp_palco_esportazioni` e NON nel documento
--     (nel documento il segno sarebbe rifiutato su un progetto bloccato, cancellato dal salvataggio di un editor aperto, e farebbe scattare il falso «progetto cambiato»).
--     La porta di scrittura e il ripristino la trattano come esportata. `mcp_leggi_per` non cambia. La chiama lo strumento dopo ogni PDF (lotti C/D).
--  5. `palco_scrittura` = 2: la porta è aperta solo agli account in prova (`mcp_abilitati`); 1 = a tutti (sempre con il permesso `palco`); 0 = chiusa. `palco_scrittura_disponibile()` lo dice all'app.
--
-- ACCENSIONE (lotto E):  update public.mcp_impostazioni set valore = 2 where chiave = 'palco_scrittura';   poi = 1.  SPEGNIMENTO subito: valore = 0.
--
-- RITORNO INDIETRO (provato in supabase/tests/palco_porta; nessun documento è stato toccato):
--   1. update public.mcp_impostazioni set valore = 0 where chiave = 'palco_scrittura';
--   2. rieseguire i `create or replace` di `mcp_palco_leggi_per`, `mcp_palco_scrivi_per`, `mcp_palco_ripristina_per` (0146, sezioni 5-7) e di `palco_cronologia_per` (0127, sezione 5);
--   3. eseguire supabase/tests/palco_porta/ritorno_indietro.sql (toglie le voci del cancello, le funzioni e le due tabelle nuove).
set lock_timeout = '5s';

-- ═══════════════════════════════════════════════ 1. tabelle
-- versioni consegnate dal connettore come PDF: chiave = scena + numero di versione (cambiare numero nell'editor = versione nuova, non più esportata)
create table if not exists public.mcp_palco_esportazioni (
  project_id uuid not null references public.stageplot_projects(id) on delete cascade,
  scena_id text not null check (char_length(scena_id) between 1 and 80),
  versione integer not null default 0 check (versione between 0 and 999),
  quando timestamptz not null default now(),
  fonte text not null check (fonte in ('mcp', 'chiave')),
  primary key (project_id, scena_id, versione)
);
-- ciò che serve ad annullare una scrittura dell'agente; segue il punto di cronologia (stessa vita)
create table if not exists public.mcp_palco_scritture (
  punto bigint primary key references public.stageplot_palco_storico(id) on delete cascade,
  project_id uuid not null references public.stageplot_projects(id) on delete cascade,
  scena text not null,            -- la scena scritta (quella nuova, se è nata una versione)
  scena_da text,                  -- la scena letta
  nata boolean not null,          -- è nata una versione o alternativa
  impronta_dopo text not null,    -- nome + contenuto della scena appena scritta: diversa = qualcuno l'ha toccata
  attiva_prima text,
  fatto_il timestamptz not null default now(),
  annullata_il timestamptz
);
create index if not exists mcp_palco_scritture_progetto on public.mcp_palco_scritture (project_id);

do $$
declare t text;
begin
  foreach t in array array['mcp_palco_esportazioni', 'mcp_palco_scritture'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('drop policy if exists o3_oauth_nega on public.%I', t);
    execute format($f$create policy o3_oauth_nega on public.%I as restrictive for all to authenticated
      using (not coalesce((select auth.jwt()) ? 'client_id', false)) with check (not coalesce((select auth.jwt()) ? 'client_id', false))$f$, t);
  end loop;
end $$;

-- ═══════════════════════════════════════════════ 2. attrezzi
-- l'interruttore per account: 1 = tutti, 2 = solo gli account in prova (`mcp_abilitati`), altro = chiuso
create or replace function public.palco_scrittura_attiva_per(p_uid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select case coalesce((select i.valore from public.mcp_impostazioni i where i.chiave = 'palco_scrittura'), 0)
           when 1 then true
           when 2 then exists (select 1 from public.mcp_abilitati a where a.user_id = p_uid)
           else false end
$$;

-- il numero di una versione come lo vede l'app (`versioneNumeroDi`): quello scritto, poi il «vN» in fondo al titolo, poi la posizione nella barra (da 1)
create or replace function public.palco_numero_scena(p_state jsonb, p_pos integer)
returns integer language plpgsql immutable set search_path = '' as $$
declare v numeric; m text[];
begin
  if jsonb_typeof(p_state -> 'versione') = 'number' then
    v := (p_state ->> 'versione')::numeric;
    if v = trunc(v) and v between 1 and 999 then return v::integer; end if;
  end if;
  if jsonb_typeof(p_state -> 'titolo') = 'string' then
    m := regexp_match(p_state ->> 'titolo', '\s*\yv(\d{1,3})\y(?:\s*[·\-–—]\s*\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4})?\s*$', 'i');
    if m is not null and m[1]::integer between 1 and 999 then return m[1]::integer; end if;
  end if;
  return greatest(coalesce(p_pos, 0), 0);
end $$;

-- la planimetria sta in `venue_image`, per id di scena. Copia la voce di `p_da` sotto `p_a`.
-- Risponde {esito: copiata|assente|troppo_grande, venue: testo nuovo (solo se copiata)}.
create or replace function public.palco_venue_copia(p_venue text, p_da text, p_a text, p_era_attiva boolean)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare j jsonb; r jsonb; v_img jsonb; v_no jsonb := jsonb_build_object('esito', 'assente');
begin
  if p_venue is null or p_venue = '' then return v_no; end if;
  begin j := p_venue::jsonb; exception when others then return v_no; end;
  if coalesce(jsonb_typeof(j), '') <> 'object' then return v_no; end if;
  if (j ->> '_venueDoc') in ('1', '2') then
    if coalesce(jsonb_typeof(j -> 'images'), '') <> 'object' or not ((j -> 'images') ? p_da) then return v_no; end if;
    r := jsonb_set(j, array['images', p_a], j -> 'images' -> p_da, true);
  elsif p_era_attiva and j ? '_dataUrl' then
    -- formato vecchio (una sola immagine, che l'app lega alla scena ATTIVA): con la nuova attiva la vecchia la perderebbe. Si passa al formato 1 (quello del cloud:
    -- il link pubblico, `projectVenueForPublicShare`, legge solo quello), con la voce intera sotto i due id.
    v_img := jsonb_build_object('name', coalesce(j -> 'name', '""'::jsonb), '_dataUrl', j -> '_dataUrl', '_imgW', j -> '_imgW', '_imgH', j -> '_imgH');
    r := jsonb_build_object('_venueDoc', 1, 'active', p_a, 'images', jsonb_build_object(p_da, v_img, p_a, v_img));
  else
    return v_no;
  end if;
  if octet_length(r::text) > 16777216 then return jsonb_build_object('esito', 'troppo_grande'); end if;   -- il tetto per riga (0071): la versione nasce senza sfondo, e si dice
  return jsonb_build_object('esito', 'copiata', 'venue', r::text);
end $$;

-- toglie la voce di una scena che non c'è più (e la sua immagine, se non la usa nessun'altra); null = niente da cambiare
create or replace function public.palco_venue_togli(p_venue text, p_scena text)
returns text language plpgsql immutable set search_path = '' as $$
declare j jsonb; r jsonb; v_asset text;
begin
  if p_venue is null or p_venue = '' then return null; end if;
  begin j := p_venue::jsonb; exception when others then return null; end;
  if coalesce(jsonb_typeof(j), '') <> 'object' or coalesce((j ->> '_venueDoc') in ('1', '2'), false) = false then return null; end if;
  if coalesce(jsonb_typeof(j -> 'images'), '') <> 'object' or not ((j -> 'images') ? p_scena) then return null; end if;
  v_asset := j -> 'images' -> p_scena ->> 'asset';
  r := j #- array['images', p_scena];
  if v_asset is not null and not exists (select 1 from jsonb_each(r -> 'images') i where i.value ->> 'asset' = v_asset) then r := r #- array['assets', v_asset]; end if;
  return r::text;
end $$;

-- nome + contenuto di UNA scena (senza i campi del documento): per sapere se qualcuno l'ha toccata
create or replace function public.palco_impronta_variante(p_scena jsonb)
returns text language sql immutable set search_path = '' as $$
  select left(md5(coalesce(p_scena ->> 'name', '') || E'\n' || coalesce(public.palco_impronta_scena(p_scena -> 'state'), '')), 12)
$$;

-- esportata = dall'app (segni nel documento, 0146) oppure dal connettore (tabella)
-- il segno del connettore vale per il NUMERO consegnato (scritto o nel titolo). Senza numero si registra 0 e vale per quella scena, sempre: la posizione cambia
-- quando se ne toglie una prima, e «Numera» gliene dà uno nuovo. Nel dubbio nasce una versione in più, mai una consegnata riscritta.
create or replace function public.palco_esportata_scena(p_project uuid, p_scena text, p_state jsonb)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.palco_esportata(p_state) or exists (select 1 from public.mcp_palco_esportazioni e
    where e.project_id = p_project and e.scena_id = left(p_scena, 80) and (e.versione = 0 or public.palco_numero_scena(p_state, 0) in (0, e.versione)))
$$;

-- già mandata con un link: fisso (`shareLinks`, `shareLegacy`, nel documento) o vivo (0115)
create or replace function public.palco_condivisa_scena(p_project uuid, p_data jsonb, p_scena text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((p_data ->> 'shareLegacy') = p_scena, false)
      or exists (select 1 from jsonb_each(case when jsonb_typeof(p_data -> 'shareLinks') = 'object' then p_data -> 'shareLinks' else '{}'::jsonb end) l where l.value ->> 'v' = p_scena)
      or exists (select 1 from public.mcp_link_vivi v where v.project_id = p_project and v.scena = p_scena and v.revocato_il is null)
$$;

-- il nome dell'app collegata; l'ha scelto l'app stessa: senza controlli, max 80, da trattare come dato
create or replace function public.palco_nome_app(p_client text)
returns text language plpgsql stable security definer set search_path = '' as $$
declare v text;
begin
  if p_client is null or to_regclass('auth.oauth_clients') is null then return null; end if;
  begin
    execute 'select c.client_name::text from auth.oauth_clients c where c.id = $1::uuid limit 1' into v using p_client;
  exception when others then return null;
  end;
  return nullif(public.palco_pulisci(v, 80), '');
end $$;

-- ═══════════════════════════════════════════════ 3. le funzioni di 0146 e 0127 ridefinite (stessa firma e stessi permessi; cambiano solo le righe di questo lotto)
create or replace function public.mcp_palco_leggi_per(p_uid uuid, p_id uuid, p_scena text, p_puo boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_p record; v_vars jsonb; v_att text; v_sid text; v_pos integer; v_sc jsonb; v_ore integer := coalesce((select i.valore from public.mcp_impostazioni i where i.chiave = 'palco_bozza_agente_ore'), 12);
  v_ult timestamptz;
begin
  select p.id, p.title, p.updated_at, p.is_locked, p.data, (p.share_token is not null) as link into v_p from public.stageplot_projects p
    where p.id = p_id and p.user_id = p_uid and p.deleted_at is null;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  -- la lettura cruda (stato delle scene con i campi di disegno) serve solo a chi può scrivere: interruttore acceso e permesso `palco`
  if not public.palco_scrittura_attiva_per(p_uid) then return jsonb_build_object('ok', false, 'errore', 'scrittura_palco_spenta', 'messaggio', 'la modifica del palco è temporaneamente spenta'); end if;
  if not coalesce(p_puo, false) then
    return jsonb_build_object('ok', false, 'errore', 'scrittura_palco_non_permessa', 'messaggio', 'accendi «Modifica il palco» per questa connessione nell''app (App collegate)');
  end if;
  if coalesce(jsonb_typeof(v_p.data -> 'variants'), '') <> 'array' then
    return jsonb_build_object('ok', false, 'errore', 'documento_senza_scene', 'messaggio', 'progetto in formato vecchio: aprilo e salvalo una volta nell''editor');
  end if;
  v_vars := v_p.data -> 'variants';
  v_att := case when jsonb_typeof(v_p.data -> 'active') = 'string' then v_p.data ->> 'active' end;
  v_sid := coalesce(nullif(public.palco_pulisci(p_scena, 80), ''), v_att);
  select z.o into v_pos from jsonb_array_elements(v_vars) with ordinality z(val, o) where jsonb_typeof(z.val) = 'object' and z.val ->> 'id' = v_sid;
  if v_pos is null and p_scena is null then
    select z.o into v_pos from jsonb_array_elements(v_vars) with ordinality z(val, o) where jsonb_typeof(z.val) = 'object' order by z.o limit 1;
  end if;
  if v_pos is null then return jsonb_build_object('ok', false, 'errore', 'scena_non_trovata'); end if;
  v_sc := v_vars -> (v_pos - 1);
  select max(h.quando) into v_ult from public.stageplot_palco_storico h where h.project_id = p_id and h.fonte = 'app';
  return jsonb_build_object('ok', true, 'id', p_id, 'titolo', left(v_p.title, 120), 'versione_palco', public.palco_rev(v_p.updated_at),
    'aggiornato_il', v_p.updated_at, 'salvato_da_secondi', greatest(0, floor(extract(epoch from now() - v_p.updated_at))::integer),
    'bloccato', coalesce(v_p.is_locked, false), 'link_attivi', v_p.link, 'ultimo_salvataggio_editor', v_ult,
    'scrittura_attiva', public.palco_scrittura_attiva_per(p_uid), 'cronologia_attiva', public.palco_storico_attivo(),
    'attiva', v_att,
    'scena', jsonb_build_object('id', v_sc ->> 'id', 'indice', v_pos, 'nome', public.palco_pulisci(v_sc ->> 'name', 80),
        'versione_scena', public.palco_impronta_scena(v_sc -> 'state'), 'stato', public.palco_senza_campi_doc(v_sc -> 'state')),
    'scene', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', left(z.val ->> 'id', 80), 'indice', z.o, 'nome', public.palco_pulisci(z.val ->> 'name', 80),
        'alternativa', case when jsonb_typeof(z.val #> '{state,variante}') = 'string' then left(z.val #>> '{state,variante}', 80) end,
        'versione', case when (z.val #>> '{state,versione}') ~ '^[0-9]{1,3}$' then (z.val #>> '{state,versione}')::integer end,
        'stato', case when public.palco_chiusa(z.val -> 'state') then 'chiusa' else 'bozza' end,
        'esportata', public.palco_esportata_scena(p_id, z.val ->> 'id', z.val -> 'state'),
        'versione_scena', public.palco_impronta_scena(z.val -> 'state'),
        -- una bozza che l'agente ha creato da meno di `palco_bozza_agente_ore` ore (e che nessuno ha ancora chiuso): la scelta «auto» di E2b ci resta dentro
        -- il segno è `agenteIl = {t, scena}`: vale solo se `scena` è l'id di QUESTA scena (una copia fatta dall'app porta il segno della madre e non conta)
        'bozza_agente_recente', coalesce(case when jsonb_typeof(z.val #> '{state,agenteIl}') = 'object' and (z.val #>> '{state,agenteIl,scena}') = (z.val ->> 'id')
                  and (z.val #>> '{state,agenteIl,t}') ~ '^[0-9]{1,12}$'
             then (not public.palco_chiusa(z.val -> 'state')) and not public.palco_esportata_scena(p_id, z.val ->> 'id', z.val -> 'state')
                  and (z.val #>> '{state,agenteIl,t}')::bigint > floor(extract(epoch from now()))::bigint - v_ore * 3600 end, false),
        'elementi_totali', case when jsonb_typeof(z.val #> '{state,items}') = 'array' then jsonb_array_length(z.val #> '{state,items}') else 0 end
      )) order by z.o) from jsonb_array_elements(v_vars) with ordinality z(val, o) where jsonb_typeof(z.val) = 'object'), '[]'::jsonb));
end $$;

create or replace function public.mcp_palco_scrivi_per(p_uid uuid, p_id uuid, p_scena text, p_versione_scena text, p_stato jsonb, p_nuova jsonb, p_riassunto jsonb,
                                                     p_fonte text, p_client text, p_puo boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_p record; v_vars jsonb; v_att text; v_sid text; v_pos integer; v_sc jsonb; v_old jsonb; v_ver_attuale text;
  v_docf jsonb; v_base jsonb; v_new jsonb; v_scena_nuova jsonb; v_nvars jsonb; v_ndata jsonb; v_e text[];
  v_tipo text; v_var text; v_numero integer; v_idn text; v_cosa text; v_nome text; v_imp_old text; v_punto bigint; v_upd timestamptz; v_k text; v_ris jsonb;
  v_ora bigint := floor(extract(epoch from now()))::bigint; v_secondi integer;
  v_era_attiva boolean := false;
  v_venue text;
  v_pl jsonb;
begin
  if not public.palco_scrittura_attiva_per(p_uid) then return jsonb_build_object('ok', false, 'errore', 'scrittura_palco_spenta', 'messaggio', 'la modifica del palco è temporaneamente spenta'); end if;
  if p_fonte is null or p_fonte not in ('mcp', 'chiave') then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('fonte sconosciuta')); end if;
  -- il progetto: dell'account, non nel Cestino; altrimenti `non_trovato` (nessun oracolo sugli id altrui). Si blocca la riga fino alla fine.
  select p.id, p.title, p.updated_at, p.is_locked, p.data, p.venue_image::text as venue, (p.share_token is not null) as link into v_p from public.stageplot_projects p
    where p.id = p_id and p.user_id = p_uid and p.deleted_at is null for update;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not coalesce(p_puo, false) then
    return jsonb_build_object('ok', false, 'errore', 'scrittura_palco_non_permessa', 'messaggio', 'accendi «Modifica il palco» per questa connessione nell''app (App collegate)');
  end if;
  if not public.palco_storico_attivo() then
    return jsonb_build_object('ok', false, 'errore', 'cronologia_spenta', 'messaggio', 'senza la cronologia del palco non si può annullare: la modifica non è consentita');
  end if;
  if not public.palco_quota_scrittura(p_uid) then return jsonb_build_object('ok', false, 'errore', 'troppe_scritture_palco'); end if;
  if coalesce(v_p.is_locked, false) then return jsonb_build_object('ok', false, 'errore', 'bloccato_progetto', 'messaggio', 'il progetto è bloccato: sbloccalo nell''editor'); end if;
  if p_versione_scena is null or p_versione_scena !~ '^[0-9a-f]{12}$' then
    return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('versione: serve la versione_scena letta (12 caratteri)'));
  end if;
  if coalesce(jsonb_typeof(p_stato), '') <> 'object' then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('stato: serve la scena (oggetto)')); end if;
  if coalesce(jsonb_typeof(v_p.data -> 'variants'), '') <> 'array' then
    return jsonb_build_object('ok', false, 'errore', 'documento_senza_scene', 'messaggio', 'progetto in formato vecchio: aprilo e salvalo una volta nell''editor');
  end if;
  v_vars := v_p.data -> 'variants';
  if jsonb_array_length(v_vars) > 30 then return jsonb_build_object('ok', false, 'errore', 'troppe_scene'); end if;

  -- la scena
  v_att := case when jsonb_typeof(v_p.data -> 'active') = 'string' then v_p.data ->> 'active' end;
  v_sid := coalesce(nullif(public.palco_pulisci(p_scena, 80), ''), v_att);
  select z.o into v_pos from jsonb_array_elements(v_vars) with ordinality z(val, o) where jsonb_typeof(z.val) = 'object' and z.val ->> 'id' = v_sid;
  if v_pos is null and p_scena is null then
    select z.o into v_pos from jsonb_array_elements(v_vars) with ordinality z(val, o) where jsonb_typeof(z.val) = 'object' order by z.o limit 1;
  end if;
  if v_pos is null then return jsonb_build_object('ok', false, 'errore', 'scena_non_trovata'); end if;
  v_sc := v_vars -> (v_pos - 1);
  v_old := coalesce(v_sc -> 'state', '{}'::jsonb);
  if coalesce(jsonb_typeof(v_old), '') <> 'object' then v_old := '{}'::jsonb; end if;
  -- la scena letta è quella che l'editor apre? (l'attiva, o la prima se `active` manca o non porta a niente)
  if v_att is not null and exists (select 1 from jsonb_array_elements(v_vars) z where z ->> 'id' = v_att) then v_era_attiva := coalesce(v_sc ->> 'id' = v_att, false);
  else v_era_attiva := v_pos = (select min(z.o) from jsonb_array_elements(v_vars) with ordinality z(val, o) where jsonb_typeof(z.val) = 'object'); end if;

  -- conflitto: SOLO se è cambiata questa scena (i campi del documento e le altre scene non contano)
  v_ver_attuale := public.palco_impronta_scena(v_old);
  if v_ver_attuale <> p_versione_scena then
    return jsonb_build_object('ok', false, 'errore', 'conflitto', 'versione_attuale', v_ver_attuale, 'versione_palco', public.palco_rev(v_p.updated_at),
      'messaggio', 'la scena è cambiata dopo la lettura: rileggila e riprova');
  end if;

  -- in sede: solo una bozza non ancora esportata
  if p_nuova is null then
    if public.palco_chiusa(v_old) then return jsonb_build_object('ok', false, 'errore', 'versione_chiusa', 'messaggio', 'la versione è chiusa: crea una versione nuova (dove = nuova_versione)'); end if;
    if public.palco_esportata_scena(p_id, v_sc ->> 'id', v_old) then return jsonb_build_object('ok', false, 'errore', 'versione_esportata', 'messaggio', 'la versione è già stata esportata (PDF): crea una versione nuova (dove = nuova_versione)'); end if;
  else
    if coalesce(jsonb_typeof(p_nuova), '') <> 'object' or coalesce(p_nuova ->> 'tipo', '') not in ('versione', 'alternativa') then
      return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('nuova: serve {tipo: versione|alternativa}'));
    end if;
    v_tipo := p_nuova ->> 'tipo';
    v_cosa := public.palco_pulisci(case when jsonb_typeof(p_nuova -> 'cosa_cambiato') = 'string' then p_nuova ->> 'cosa_cambiato' end, 200);
    v_idn := case when jsonb_typeof(p_nuova -> 'id_nuovo') = 'string' then p_nuova ->> 'id_nuovo' end;
    if v_idn is null or v_idn !~ '^V[a-z0-9]{1,20}$' or exists (select 1 from jsonb_array_elements(v_vars) z where z ->> 'id' = v_idn) then
      return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('nuova.id_nuovo: serve un id nuovo (V e lettere/cifre minuscole, al massimo 21 caratteri)'));
    end if;
    if jsonb_array_length(v_vars) >= 30 then return jsonb_build_object('ok', false, 'errore', 'troppe_scene'); end if;
    if v_tipo = 'alternativa' then
      v_var := public.palco_pulisci(case when jsonb_typeof(p_nuova -> 'variante') = 'string' then p_nuova ->> 'variante' end, 60);
      if v_var = '' then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('nuova.variante: serve il nome dell''alternativa')); end if;
      if exists (select 1 from jsonb_array_elements(v_vars) z where lower(coalesce(z #>> '{state,variante}', '')) = lower(v_var)) then
        return jsonb_build_object('ok', false, 'errore', 'alternativa_esistente', 'messaggio', 'esiste già un''alternativa con questo nome: fai una versione nuova di quella');
      end if;
      v_numero := 1;
      v_nome := 'Versione 1';
    else
      v_var := case when jsonb_typeof(v_old -> 'variante') = 'string' then left(v_old ->> 'variante', 60) else '' end;
      select coalesce(max(public.palco_numero_scena(q.z -> 'state', q.o::integer)), 0) + 1 into v_numero
        from jsonb_array_elements(v_vars) with ordinality q(z, o) where jsonb_typeof(q.z) = 'object' and coalesce(q.z #>> '{state,variante}', '') = v_var;
      if v_numero > 999 then return jsonb_build_object('ok', false, 'errore', 'troppe_versioni'); end if;
      v_nome := 'Versione ' || v_numero;
    end if;
  end if;

  -- lo stato nuovo = quello dato (senza campi del documento e senza i campi riservati) + i campi del documento della scena ATTIVA di adesso
  v_base := public.palco_senza_campi_doc(p_stato) operator(pg_catalog.-) public.palco_campi_riservati();
  select coalesce(z.val -> 'state', '{}'::jsonb) into v_docf from jsonb_array_elements(v_vars) with ordinality z(val, o)
    where jsonb_typeof(z.val) = 'object' and (z.val ->> 'id' = v_att or (v_att is null and z.o = 1)) limit 1;
  v_docf := public.palco_campi_doc_di(coalesce(v_docf, '{}'::jsonb));
  if p_nuova is null then
    -- in sede: le annotazioni della versione restano quelle della scena
    foreach v_k in array public.palco_campi_riservati() loop
      if v_old ? v_k then v_base := v_base || jsonb_build_object(v_k, v_old -> v_k); end if;
    end loop;
    v_new := v_base || v_docf;
    v_scena_nuova := v_sc || jsonb_build_object('state', v_new);
    v_nvars := (select jsonb_agg(case when z.o = v_pos then v_scena_nuova else z.val end order by z.o) from jsonb_array_elements(v_vars) with ordinality z(val, o));
  else
    -- come `createVariant` dell'app: bozza, approvazione vuota, niente `statusAt` né `pdfEsportato`; `shareOpts` e `printFrame` dalla scena di partenza;
    -- lo `storico` si copia solo per una versione di un'alternativa già avviata (numero > 1); `nataDa` solo se la scheda ha un'alternativa
    v_new := v_base || jsonb_build_object('status', 'bozza', 'approval', jsonb_build_object('by', '', 'at', ''), 'versione', v_numero,
                                          'agenteIl', jsonb_build_object('t', v_ora, 'scena', v_idn));
    if v_old ? 'shareOpts' then v_new := v_new || jsonb_build_object('shareOpts', v_old -> 'shareOpts'); end if;
    if v_old ? 'printFrame' then v_new := v_new || jsonb_build_object('printFrame', v_old -> 'printFrame'); end if;
    if v_numero > 1 and jsonb_typeof(v_old -> 'storico') = 'array' then v_new := v_new || jsonb_build_object('storico', v_old -> 'storico'); end if;
    if v_var <> '' then
      v_new := v_new || jsonb_build_object('variante', v_var);
      if v_tipo = 'alternativa' then v_new := v_new || jsonb_build_object('nataDa', public.palco_pulisci(v_sc ->> 'name', 80));
      elsif jsonb_typeof(v_old -> 'nataDa') = 'string' then v_new := v_new || jsonb_build_object('nataDa', v_old -> 'nataDa'); end if;
    end if;
    if v_cosa <> '' then v_new := v_new || jsonb_build_object('cosaCambiato', v_cosa); end if;
    v_new := v_new || v_docf;
    v_scena_nuova := jsonb_build_object('id', v_idn, 'name', v_nome, 'state', v_new);
    v_nvars := v_vars || jsonb_build_array(v_scena_nuova);
  end if;

  -- forma e dimensioni (prima di scrivere)
  v_e := public.palco_errori_scena(v_new);
  v_ndata := jsonb_set(v_p.data, '{variants}', v_nvars);
  -- la versione nata da quella attiva diventa l'attiva, come nell'app (`attivaVersioneNuova`)
  if p_nuova is not null and v_era_attiva then v_ndata := jsonb_set(v_ndata, '{active}', to_jsonb(v_idn), true); end if;
  if octet_length(v_ndata::text) > 5242880 then v_e := v_e || 'documento: oltre 5 MB'::text; end if;
  if cardinality(v_e) > 0 then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', to_jsonb(v_e)); end if;

  -- nessun cambiamento = nessuna scrittura (e nessun punto di cronologia)
  if p_nuova is null and v_ndata = v_p.data then
    return jsonb_build_object('ok', true, 'nessun_cambiamento', true, 'versione_palco', public.palco_rev(v_p.updated_at), 'scena', jsonb_build_object('id', v_sc ->> 'id', 'indice', v_pos, 'versione_scena', v_ver_attuale));
  end if;

  -- si scrive: fonte, client e riassunto vanno al trigger della cronologia (0127); il punto di PRIMA deve esserci, altrimenti la modifica non passa e la riga resta com'era
  -- lo spazio: il punto (copia dello stato di prima) + la crescita del documento
  if p_nuova is not null then v_pl := public.palco_venue_copia(v_p.venue, v_sc ->> 'id', v_idn, v_era_attiva); v_venue := v_pl ->> 'venue'; end if;
  if not public.palco_spazio_ok(p_uid, octet_length(v_p.data::text) + (octet_length(v_ndata::text) - octet_length(v_p.data::text))
      + coalesce(octet_length(v_venue) - octet_length(v_p.venue), 0)) then
    return jsonb_build_object('ok', false, 'errore', 'spazio_esaurito', 'messaggio', 'lo spazio dell''account è quasi pieno: libera spazio o elimina progetti vecchi, poi riprova');
  end if;
  v_imp_old := md5(v_p.data::text);
  v_secondi := greatest(0, floor(extract(epoch from now() - v_p.updated_at))::integer);
  v_ris := case when jsonb_typeof(p_riassunto) = 'object' and octet_length(p_riassunto::text) <= 2048 then p_riassunto else '{}'::jsonb end;
  begin
    perform set_config('stageplot.fonte', p_fonte, true);
    perform set_config('stageplot.client', coalesce(left(p_client, 200), ''), true);
    perform set_config('stageplot.tipo', 'agente', true);
    perform set_config('stageplot.riassunto', v_ris::text, true);
    update public.stageplot_projects p set data = v_ndata, venue_image = coalesce(v_venue, p.venue_image) where p.id = p_id returning p.updated_at into v_upd;
    select h.id into v_punto from public.stageplot_palco_storico h where h.project_id = p_id and h.impronta = v_imp_old order by h.id desc limit 1;
    if v_punto is null then raise exception using errcode = 'P0001', message = 'cronologia_non_scritta'; end if;
    -- ciò che serve ad annullare (stesso punto riusato = vale l'ultima scrittura)
    if (v_scena_nuova ->> 'id') is not null then
      insert into public.mcp_palco_scritture as w (punto, project_id, scena, scena_da, nata, impronta_dopo, attiva_prima)
        values (v_punto, p_id, v_scena_nuova ->> 'id', v_sc ->> 'id', p_nuova is not null, public.palco_impronta_variante(v_scena_nuova), v_att)
        on conflict (punto) do update set project_id = excluded.project_id, scena = excluded.scena, scena_da = excluded.scena_da, nata = excluded.nata,
          impronta_dopo = excluded.impronta_dopo, attiva_prima = excluded.attiva_prima, fatto_il = now(), annullata_il = null;
    end if;
  exception when raise_exception then
    perform set_config('stageplot.fonte', '', true); perform set_config('stageplot.client', '', true); perform set_config('stageplot.tipo', '', true); perform set_config('stageplot.riassunto', '', true);
    if sqlerrm = 'cronologia_non_scritta' then
      return jsonb_build_object('ok', false, 'errore', 'cronologia_non_scritta', 'messaggio', 'la copia di sicurezza non si è potuta salvare (spazio?): nessuna modifica fatta');
    end if;
    raise;
  end;
  perform set_config('stageplot.fonte', '', true); perform set_config('stageplot.client', '', true); perform set_config('stageplot.tipo', '', true); perform set_config('stageplot.riassunto', '', true);
  return jsonb_build_object('ok', true, 'versione_palco', public.palco_rev(v_upd), 'punto', v_punto, 'link_attivi', v_p.link, 'salvato_da_secondi_prima', v_secondi,
    'attivata', p_nuova is not null and v_era_attiva, 'attiva_prima', v_att, 'planimetria', v_pl ->> 'esito',
    'scena', jsonb_build_object('id', v_scena_nuova ->> 'id', 'indice', case when p_nuova is null then v_pos else jsonb_array_length(v_nvars) end,
        'nuova', p_nuova is not null, 'versione_scena', public.palco_impronta_scena(v_new),
        'versione', case when jsonb_typeof(v_new -> 'versione') = 'number' then v_new -> 'versione' end,
        'nome', public.palco_pulisci(v_scena_nuova ->> 'name', 80)),
    -- le funzioni avanzate (channel list, monitor list…) che l'autore ha aperto non vengono aggiornate da questa porta: lo strumento lo dice all'utente
    'funzioni_avanzate_aperte', case when jsonb_typeof(v_docf -> 'funzioniAutore') = 'object'
        then exists (select 1 from jsonb_each(v_docf -> 'funzioniAutore') fe where fe.value = 'true'::jsonb) else false end);
end $$;

create or replace function public.mcp_palco_ripristina_per(p_uid uuid, p_id uuid, p_punto bigint, p_scena text, p_tutto boolean, p_versione text,
                                                         p_fonte text, p_client text, p_puo boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_p record; v_h record; v_vars jsonb; v_hvars jsonb; v_att text; v_sid text; v_pos integer; v_sc jsonb; v_old jsonb; v_hsc jsonb; v_docf jsonb; v_new jsonb; v_nvars jsonb; v_ndata jsonb;
  v_e text[]; v_imp_old text; v_punto bigint; v_upd timestamptz; v_saltate jsonb := '[]'::jsonb; v_tolte jsonb := '[]'::jsonb; v_riportate jsonb := '[]'::jsonb; v_tocc jsonb := '[]'::jsonb;
  z record; v_cur jsonb; v_hs jsonb; v_ris jsonb; v_nuovo_att text;
begin
  if not public.palco_scrittura_attiva_per(p_uid) then return jsonb_build_object('ok', false, 'errore', 'scrittura_palco_spenta', 'messaggio', 'la modifica del palco è temporaneamente spenta'); end if;
  if p_fonte is null or p_fonte not in ('mcp', 'chiave') then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('fonte sconosciuta')); end if;
  select p.id, p.updated_at, p.is_locked, p.data, (p.share_token is not null) as link into v_p from public.stageplot_projects p
    where p.id = p_id and p.user_id = p_uid and p.deleted_at is null for update;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not coalesce(p_puo, false) then
    return jsonb_build_object('ok', false, 'errore', 'scrittura_palco_non_permessa', 'messaggio', 'accendi «Modifica il palco» per questa connessione nell''app (App collegate)');
  end if;
  if not public.palco_storico_attivo() then return jsonb_build_object('ok', false, 'errore', 'cronologia_spenta'); end if;
  if not public.palco_quota_scrittura(p_uid) then return jsonb_build_object('ok', false, 'errore', 'troppe_scritture_palco'); end if;
  if coalesce(v_p.is_locked, false) then return jsonb_build_object('ok', false, 'errore', 'bloccato_progetto', 'messaggio', 'il progetto è bloccato: sbloccalo nell''editor'); end if;
  if coalesce(jsonb_typeof(v_p.data -> 'variants'), '') <> 'array' then return jsonb_build_object('ok', false, 'errore', 'documento_senza_scene'); end if;
  v_vars := v_p.data -> 'variants';
  -- il punto: di questo progetto e di questo account
  select h.id, h.data, h.quando into v_h from public.stageplot_palco_storico h where h.id = p_punto and h.project_id = p_id and h.user_id = p_uid;
  if not found then return jsonb_build_object('ok', false, 'errore', 'punto_non_trovato'); end if;
  if coalesce(jsonb_typeof(v_h.data -> 'variants'), '') <> 'array' then return jsonb_build_object('ok', false, 'errore', 'punto_non_ripristinabile', 'messaggio', 'il punto è in un formato vecchio'); end if;
  v_hvars := v_h.data -> 'variants';
  v_att := case when jsonb_typeof(v_p.data -> 'active') = 'string' then v_p.data ->> 'active' end;
  -- i campi del documento di ADESSO (scena attiva)
  select coalesce(z2.val -> 'state', '{}'::jsonb) into v_docf from jsonb_array_elements(v_vars) with ordinality z2(val, o)
    where jsonb_typeof(z2.val) = 'object' and (z2.val ->> 'id' = v_att or (v_att is null and z2.o = 1)) limit 1;
  v_docf := public.palco_campi_doc_di(coalesce(v_docf, '{}'::jsonb));

  if coalesce(p_tutto, false) then
    -- TUTTO: la versione del palco letta deve essere quella di adesso
    if p_versione is null or p_versione <> public.palco_rev(v_p.updated_at) then
      return jsonb_build_object('ok', false, 'errore', 'conflitto', 'versione_palco', public.palco_rev(v_p.updated_at), 'messaggio', 'il palco è cambiato dopo la lettura: rileggilo e riprova');
    end if;
    v_nvars := '[]'::jsonb;
    -- 1. le scene di adesso: chiuse/esportate restano; le altre tornano com'erano nel punto (o spariscono se nel punto non c'erano)
    for z in select s.val, s.o from jsonb_array_elements(v_vars) with ordinality s(val, o) where jsonb_typeof(s.val) = 'object' order by s.o loop
      v_cur := coalesce(z.val -> 'state', '{}'::jsonb);
      if public.palco_chiusa(v_cur) or public.palco_esportata_scena(p_id, z.val ->> 'id', v_cur) or (public.palco_condivisa_scena(p_id, v_p.data, z.val ->> 'id') and not exists (select 1 from jsonb_array_elements(v_hvars) hn(val) where hn.val ->> 'id' = z.val ->> 'id')) then
        v_nvars := v_nvars || jsonb_build_array(z.val);
        v_saltate := v_saltate || to_jsonb(left(z.val ->> 'id', 80));
        continue;
      end if;
      select hs.val into v_hsc from jsonb_array_elements(v_hvars) hs(val) where jsonb_typeof(hs.val) = 'object' and hs.val ->> 'id' = z.val ->> 'id' limit 1;
      if v_hsc is null then v_tolte := v_tolte || to_jsonb(left(z.val ->> 'id', 80)); continue; end if;
      -- una scena che nel punto era CHIUSA (poi riaperta?) non si richiude da qui: si tiene com'è adesso
      if public.palco_chiusa(coalesce(v_hsc -> 'state', '{}'::jsonb)) then
        v_nvars := v_nvars || jsonb_build_array(z.val); v_saltate := v_saltate || to_jsonb(left(z.val ->> 'id', 80)); continue;
      end if;
      v_nvars := v_nvars || jsonb_build_array(v_hsc || jsonb_build_object('state', public.palco_senza_campi_doc(v_hsc -> 'state') || v_docf));
      v_tocc := v_tocc || to_jsonb(left(z.val ->> 'id', 80));
    end loop;
    -- 2. le scene che c'erano nel punto e ora no tornano in fondo (se i posti bastano), purché non chiuse né esportate nel punto
    for z in select hs.val, hs.o from jsonb_array_elements(v_hvars) with ordinality hs(val, o) where jsonb_typeof(hs.val) = 'object' order by hs.o loop
      continue when exists (select 1 from jsonb_array_elements(v_vars) c where c ->> 'id' = z.val ->> 'id');
      continue when public.palco_chiusa(coalesce(z.val -> 'state', '{}'::jsonb)) or public.palco_esportata_scena(p_id, z.val ->> 'id', coalesce(z.val -> 'state', '{}'::jsonb));
      continue when (z.val ->> 'id') is null or (z.val ->> 'id') !~ '^V[a-z0-9]{1,40}$';
      if jsonb_array_length(v_nvars) >= 30 then exit; end if;
      v_nvars := v_nvars || jsonb_build_array(z.val || jsonb_build_object('state', public.palco_senza_campi_doc(z.val -> 'state') || v_docf));
      v_riportate := v_riportate || to_jsonb(left(z.val ->> 'id', 80));
    end loop;
    if jsonb_array_length(v_nvars) = 0 then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('il ripristino lascerebbe il progetto senza scene')); end if;
    v_nuovo_att := v_att;
    -- l'attiva di adesso non c'è più (per esempio una versione nata dalla modifica): si torna a quella del punto
    if v_nuovo_att is not null and not exists (select 1 from jsonb_array_elements(v_nvars) c where c ->> 'id' = v_nuovo_att)
       and jsonb_typeof(v_h.data -> 'active') = 'string' then v_nuovo_att := v_h.data ->> 'active'; end if;
    if v_nuovo_att is null or not exists (select 1 from jsonb_array_elements(v_nvars) c where c ->> 'id' = v_nuovo_att) then v_nuovo_att := v_nvars -> 0 ->> 'id'; end if;
    v_ndata := jsonb_set(jsonb_set(v_p.data, '{variants}', v_nvars), '{active}', to_jsonb(v_nuovo_att));
  else
    -- UNA SCENA: quella chiesta (di serie l'attiva); nel punto deve esserci la scena con lo stesso id
    v_sid := coalesce(nullif(public.palco_pulisci(p_scena, 80), ''), v_att);
    select s.val into v_hsc from jsonb_array_elements(v_hvars) s(val) where jsonb_typeof(s.val) = 'object' and s.val ->> 'id' = v_sid limit 1;
    if v_hsc is null then return jsonb_build_object('ok', false, 'errore', 'scena_non_nel_punto', 'messaggio', 'nel punto scelto questa scena non c''era'); end if;
    select s.o into v_pos from jsonb_array_elements(v_vars) with ordinality s(val, o) where jsonb_typeof(s.val) = 'object' and s.val ->> 'id' = v_sid;
    if v_pos is not null then
      v_sc := v_vars -> (v_pos - 1);
      v_old := coalesce(v_sc -> 'state', '{}'::jsonb);
      if p_versione is null or p_versione <> public.palco_impronta_scena(v_old) then
        return jsonb_build_object('ok', false, 'errore', 'conflitto', 'versione_attuale', public.palco_impronta_scena(v_old), 'versione_palco', public.palco_rev(v_p.updated_at),
          'messaggio', 'la scena è cambiata dopo la lettura: rileggila e riprova');
      end if;
      if public.palco_chiusa(v_old) then return jsonb_build_object('ok', false, 'errore', 'versione_chiusa', 'messaggio', 'la versione è chiusa'); end if;
      if public.palco_esportata_scena(p_id, v_sid, v_old) then return jsonb_build_object('ok', false, 'errore', 'versione_esportata', 'messaggio', 'la versione è già stata esportata (PDF)'); end if;
    else
      -- la scena non c'è più: torna come scena nuova in fondo (la versione letta non c'è: si ignora)
      if jsonb_array_length(v_vars) >= 30 then return jsonb_build_object('ok', false, 'errore', 'troppe_scene'); end if;
      if v_sid !~ '^V[a-z0-9]{1,40}$' then return jsonb_build_object('ok', false, 'errore', 'scena_non_trovata'); end if;
    end if;
    if public.palco_chiusa(coalesce(v_hsc -> 'state', '{}'::jsonb)) or public.palco_esportata_scena(p_id, v_sid, coalesce(v_hsc -> 'state', '{}'::jsonb)) then
      return jsonb_build_object('ok', false, 'errore', 'punto_non_ripristinabile', 'messaggio', 'nel punto quella versione era già chiusa o esportata: non si riporta');
    end if;
    v_new := public.palco_senza_campi_doc(v_hsc -> 'state') || v_docf;
    v_hsc := v_hsc || jsonb_build_object('state', v_new);
    if v_pos is not null then
      v_nvars := (select jsonb_agg(case when s.o = v_pos then v_hsc else s.val end order by s.o) from jsonb_array_elements(v_vars) with ordinality s(val, o));
    else
      v_nvars := v_vars || jsonb_build_array(v_hsc);
      v_riportate := v_riportate || to_jsonb(left(v_sid, 80));
    end if;
    v_tocc := jsonb_build_array(left(v_sid, 80));
    v_ndata := jsonb_set(v_p.data, '{variants}', v_nvars);
  end if;

  -- forma e dimensioni: ogni scena toccata deve poter essere letta dall'editor
  v_e := '{}';
  for z in select s.val from jsonb_array_elements(v_nvars) s(val) where jsonb_typeof(s.val) = 'object' loop
    continue when not (v_tocc ? left(z.val ->> 'id', 80));
    v_e := v_e || public.palco_errori_scena(coalesce(z.val -> 'state', '{}'::jsonb));
  end loop;
  if octet_length(v_ndata::text) > 5242880 then v_e := v_e || 'documento: oltre 5 MB'::text; end if;
  if cardinality(v_e) > 0 then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', to_jsonb(v_e)); end if;
  if v_ndata = v_p.data then return jsonb_build_object('ok', true, 'nessun_cambiamento', true, 'versione_palco', public.palco_rev(v_p.updated_at)); end if;

  if not public.palco_spazio_ok(p_uid, octet_length(v_p.data::text) + (octet_length(v_ndata::text) - octet_length(v_p.data::text))) then
    return jsonb_build_object('ok', false, 'errore', 'spazio_esaurito', 'messaggio', 'lo spazio dell''account è quasi pieno: libera spazio o elimina progetti vecchi, poi riprova');
  end if;
  v_imp_old := md5(v_p.data::text);
  v_ris := jsonb_build_object('operazioni', jsonb_build_array('ripristino al punto ' || p_punto::text), 'scena', case when coalesce(p_tutto, false) then 'tutte' else left(v_sid, 40) end);
  begin
    perform set_config('stageplot.fonte', p_fonte, true);
    perform set_config('stageplot.client', coalesce(left(p_client, 200), ''), true);
    perform set_config('stageplot.tipo', 'ripristino', true);
    perform set_config('stageplot.riassunto', v_ris::text, true);
    update public.stageplot_projects p set data = v_ndata where p.id = p_id returning p.updated_at into v_upd;
    select h.id into v_punto from public.stageplot_palco_storico h where h.project_id = p_id and h.impronta = v_imp_old order by h.id desc limit 1;
    if v_punto is null then raise exception using errcode = 'P0001', message = 'cronologia_non_scritta'; end if;
  exception when raise_exception then
    perform set_config('stageplot.fonte', '', true); perform set_config('stageplot.client', '', true); perform set_config('stageplot.tipo', '', true); perform set_config('stageplot.riassunto', '', true);
    if sqlerrm = 'cronologia_non_scritta' then
      return jsonb_build_object('ok', false, 'errore', 'cronologia_non_scritta', 'messaggio', 'la copia di sicurezza non si è potuta salvare (spazio?): nessuna modifica fatta');
    end if;
    raise;
  end;
  perform set_config('stageplot.fonte', '', true); perform set_config('stageplot.client', '', true); perform set_config('stageplot.tipo', '', true); perform set_config('stageplot.riassunto', '', true);
  return jsonb_build_object('ok', true, 'versione_palco', public.palco_rev(v_upd), 'punto', v_punto, 'ripristinato_al_punto', p_punto, 'link_attivi', v_p.link,
    'scene_ripristinate', v_tocc, 'scene_non_toccate', v_saltate, 'scene_tolte', v_tolte, 'scene_riportate', v_riportate);
end $$;

create or replace function public.palco_cronologia_per(p_uid uuid, p_id uuid, p_quante integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_q integer := least(greatest(coalesce(p_quante, 20), 1), 50); v_p record; v_tot integer;
begin
  if not public.palco_storico_attivo() then return jsonb_build_object('ok', false, 'errore', 'cronologia_spenta'); end if;
  select p.id, p.updated_at into v_p from public.stageplot_projects p where p.id = p_id and p.user_id = p_uid and p.deleted_at is null;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  select count(*) into v_tot from public.stageplot_palco_storico h where h.project_id = p_id and h.user_id = p_uid;
  return jsonb_build_object('ok', true, 'id', p_id, 'versione_palco', public.palco_rev(v_p.updated_at), 'totale', v_tot,
    'punti', coalesce((select jsonb_agg(jsonb_build_object(
        'punto', h.id, 'quando', h.quando, 'quando_roma', to_char(h.quando at time zone 'Europe/Rome', 'DD/MM/YYYY HH24:MI'),
        'fonte', h.fonte, 'tipo', h.tipo, 'client', h.client, 'applicazione', public.palco_nome_app(h.client),
        'scene', coalesce((h.riassunto ->> 'scene')::integer, 0), 'elementi_per_scena', coalesce(h.riassunto -> 'elementi_per_scena', '[]'::jsonb),
        'riassunto', h.riassunto - 'scene' - 'elementi_per_scena') order by h.id desc)
      from (select z.* from public.stageplot_palco_storico z where z.project_id = p_id and z.user_id = p_uid order by z.id desc limit v_q) h), '[]'::jsonb));
end $$;

-- ═══════════════════════════════════════════════ 4. ANNULLA: mcp_palco_annulla_per
-- p_punto = il `punto` restituito dalla scrittura. Stessi controlli della porta; non si sovrascrive mai il lavoro di qualcun altro: nel dubbio lascia tutto e dice perché.
create or replace function public.mcp_palco_annulla_per(p_uid uuid, p_id uuid, p_punto bigint, p_fonte text, p_client text, p_puo boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_p record; v_w record; v_h record; v_vars jsonb; v_nvars jsonb; v_ndata jsonb; v_pos integer; v_sc jsonb; v_old jsonb; v_hsc jsonb; v_docf jsonb;
  v_att text; v_nuovo_att text; v_imp_old text; v_punto bigint; v_upd timestamptz; v_ris jsonb; v_e text[]; v_venue text; v_prima text;
begin
  if not public.palco_scrittura_attiva_per(p_uid) then return jsonb_build_object('ok', false, 'errore', 'scrittura_palco_spenta', 'messaggio', 'la modifica del palco è temporaneamente spenta'); end if;
  if p_fonte is null or p_fonte not in ('mcp', 'chiave') then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('fonte sconosciuta')); end if;
  select p.id, p.updated_at, p.is_locked, p.data, p.venue_image::text as venue, (p.share_token is not null) as link into v_p from public.stageplot_projects p
    where p.id = p_id and p.user_id = p_uid and p.deleted_at is null for update;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not coalesce(p_puo, false) then
    return jsonb_build_object('ok', false, 'errore', 'scrittura_palco_non_permessa', 'messaggio', 'accendi «Modifica il palco» per questa connessione nell''app (App collegate)');
  end if;
  if not public.palco_storico_attivo() then return jsonb_build_object('ok', false, 'errore', 'cronologia_spenta'); end if;
  if not public.palco_quota_scrittura(p_uid) then return jsonb_build_object('ok', false, 'errore', 'troppe_scritture_palco'); end if;   -- anche l'annulla conta
  if coalesce(v_p.is_locked, false) then return jsonb_build_object('ok', false, 'errore', 'bloccato_progetto', 'messaggio', 'il progetto è bloccato: sbloccalo nell''editor'); end if;
  if coalesce(jsonb_typeof(v_p.data -> 'variants'), '') <> 'array' then return jsonb_build_object('ok', false, 'errore', 'documento_senza_scene'); end if;
  v_vars := v_p.data -> 'variants';
  v_att := case when jsonb_typeof(v_p.data -> 'active') = 'string' then v_p.data ->> 'active' end;

  select w.* into v_w from public.mcp_palco_scritture w where w.punto = p_punto and w.project_id = p_id;
  if not found then
    return jsonb_build_object('ok', false, 'errore', 'non_annullabile', 'messaggio', 'per questo punto non c''è una modifica dell''assistente da annullare (o è troppo vecchia): usa il ripristino di un punto della cronologia');
  end if;
  if v_w.annullata_il is not null then return jsonb_build_object('ok', false, 'errore', 'gia_annullata', 'messaggio', 'questa modifica è già stata annullata'); end if;
  select h.data into v_h from public.stageplot_palco_storico h where h.id = p_punto and h.project_id = p_id and h.user_id = p_uid;
  if not found then return jsonb_build_object('ok', false, 'errore', 'punto_non_trovato'); end if;

  select s.o into v_pos from jsonb_array_elements(v_vars) with ordinality s(val, o) where jsonb_typeof(s.val) = 'object' and s.val ->> 'id' = v_w.scena limit 1;
  if v_pos is null then return jsonb_build_object('ok', false, 'errore', 'scena_non_trovata', 'messaggio', 'la scena di quella modifica non c''è più: niente da annullare'); end if;
  v_sc := v_vars -> (v_pos - 1);
  v_old := coalesce(v_sc -> 'state', '{}'::jsonb);
  v_prima := case when v_w.nata and exists (select 1 from jsonb_array_elements(v_vars) z where z ->> 'id' = v_w.scena_da)
                  then ' La versione di prima è ancora nel progetto: basta riaprirla.' else '' end;
  if public.palco_chiusa(v_old) then return jsonb_build_object('ok', false, 'errore', 'versione_chiusa', 'scena', v_w.scena, 'messaggio', 'la versione nel frattempo è stata chiusa: l''ho lasciata com''è'); end if;
  if public.palco_esportata_scena(p_id, v_w.scena, v_old) then
    return jsonb_build_object('ok', false, 'errore', 'versione_esportata', 'scena', v_w.scena, 'messaggio', 'la versione nel frattempo è stata esportata (PDF): l''ho lasciata com''è');
  end if;
  if public.palco_impronta_variante(v_sc) <> v_w.impronta_dopo then
    return jsonb_build_object('ok', false, 'errore', case when v_w.nata then 'versione_toccata' else 'scena_toccata' end, 'scena', v_w.scena,
      'messaggio', 'dopo la modifica il progetto è stato salvato dall''editor e questa versione non è più identica: l''ho lasciata com''è.'
        || case when v_w.nata then v_prima else ' Per tornare a prima si può ripristinare il punto ' || p_punto::text || ' della cronologia.' end);
  end if;

  if v_w.nata then
    -- già mandata con un link: toglierla romperebbe il link di chi l'ha ricevuto
    if public.palco_condivisa_scena(p_id, v_p.data, v_w.scena) then
      return jsonb_build_object('ok', false, 'errore', 'versione_condivisa', 'scena', v_w.scena, 'messaggio', 'questa versione è già condivisa con un link: l''ho lasciata, per non rompere il link a chi l''ha ricevuto.' || v_prima);
    end if;
    -- dopo di lei ne è nata un'altra (dall'assistente o nell'editor): una scena che nel punto non c'era
    if exists (select 1 from jsonb_array_elements(v_vars) z where z ->> 'id' <> v_w.scena
                 and not exists (select 1 from jsonb_array_elements(case when jsonb_typeof(v_h.data -> 'variants') = 'array' then v_h.data -> 'variants' else '[]'::jsonb end) y where y ->> 'id' = z ->> 'id')) then
      return jsonb_build_object('ok', false, 'errore', 'versione_superata', 'scena', v_w.scena, 'messaggio', 'dopo questa versione ne è già nata un''altra: l''ho lasciata.' || v_prima);
    end if;
    select coalesce(jsonb_agg(s.val order by s.o), '[]'::jsonb) into v_nvars from jsonb_array_elements(v_vars) with ordinality s(val, o) where s.o <> v_pos;
    if not exists (select 1 from jsonb_array_elements(v_nvars) z where jsonb_typeof(z) = 'object') then
      return jsonb_build_object('ok', false, 'errore', 'versione_toccata', 'scena', v_w.scena, 'messaggio', 'è l''unica scena rimasta nel progetto: l''ho lasciata');
    end if;
    -- si riapre quella di prima solo se l'attiva è ancora quella appena nata (o non c'è più): se la persona è passata altrove, resta dov'è
    v_nuovo_att := v_att;
    if v_att is null or v_att = v_w.scena or not exists (select 1 from jsonb_array_elements(v_nvars) z where z ->> 'id' = v_att) then
      select c.id into v_nuovo_att from unnest(array[v_w.attiva_prima, v_w.scena_da]) with ordinality c(id, o)
        where c.id is not null and exists (select 1 from jsonb_array_elements(v_nvars) z where z ->> 'id' = c.id) order by c.o limit 1;
      v_nuovo_att := coalesce(v_nuovo_att, v_nvars -> 0 ->> 'id');
    end if;
    -- i campi del documento (scaletta, organico, luogo…) vivono nella scena attiva: se si toglie l'attiva, passano a quella che si riapre
    if v_att = v_w.scena then
      v_docf := public.palco_campi_doc_di(v_old);
      select coalesce(jsonb_agg(case when s.val ->> 'id' = v_nuovo_att and jsonb_typeof(s.val -> 'state') = 'object'
                                     then s.val || jsonb_build_object('state', public.palco_senza_campi_doc(s.val -> 'state') || v_docf) else s.val end order by s.o), '[]'::jsonb)
        into v_nvars from jsonb_array_elements(v_nvars) with ordinality s(val, o);
    end if;
    v_ndata := jsonb_set(v_p.data, '{variants}', v_nvars);
    if v_nuovo_att is not null then v_ndata := jsonb_set(v_ndata, '{active}', to_jsonb(v_nuovo_att), true); end if;
  else
    select s.val into v_hsc from jsonb_array_elements(case when jsonb_typeof(v_h.data -> 'variants') = 'array' then v_h.data -> 'variants' else '[]'::jsonb end) s(val)
      where jsonb_typeof(s.val) = 'object' and s.val ->> 'id' = v_w.scena limit 1;
    if v_hsc is null then return jsonb_build_object('ok', false, 'errore', 'scena_non_nel_punto', 'messaggio', 'nel punto di prima questa scena non c''era'); end if;
    if public.palco_chiusa(coalesce(v_hsc -> 'state', '{}'::jsonb)) or public.palco_esportata(coalesce(v_hsc -> 'state', '{}'::jsonb)) then
      return jsonb_build_object('ok', false, 'errore', 'punto_non_ripristinabile', 'messaggio', 'nel punto quella versione era già chiusa o esportata: non si riporta');
    end if;
    -- i campi del documento restano quelli di adesso (scena attiva)
    select coalesce(z.val -> 'state', '{}'::jsonb) into v_docf from jsonb_array_elements(v_vars) with ordinality z(val, o)
      where jsonb_typeof(z.val) = 'object' and (z.val ->> 'id' = v_att or (v_att is null and z.o = 1)) limit 1;
    v_docf := public.palco_campi_doc_di(coalesce(v_docf, v_old));
    v_hsc := v_hsc || jsonb_build_object('state', public.palco_senza_campi_doc(v_hsc -> 'state') || v_docf);
    v_nvars := (select jsonb_agg(case when s.o = v_pos then v_hsc else s.val end order by s.o) from jsonb_array_elements(v_vars) with ordinality s(val, o));
    v_ndata := jsonb_set(v_p.data, '{variants}', v_nvars);
    v_e := public.palco_errori_scena(v_hsc -> 'state');
    if cardinality(v_e) > 0 then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', to_jsonb(v_e)); end if;
  end if;
  if octet_length(v_ndata::text) > 5242880 then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('documento: oltre 5 MB')); end if;
  if v_ndata = v_p.data then
    update public.mcp_palco_scritture w set annullata_il = now() where w.punto = p_punto;
    return jsonb_build_object('ok', true, 'nessun_cambiamento', true, 'versione_palco', public.palco_rev(v_p.updated_at));
  end if;

  if not public.palco_spazio_ok(p_uid, octet_length(v_p.data::text) + (octet_length(v_ndata::text) - octet_length(v_p.data::text))) then
    return jsonb_build_object('ok', false, 'errore', 'spazio_esaurito', 'messaggio', 'lo spazio dell''account è quasi pieno: libera spazio o elimina progetti vecchi, poi riprova');
  end if;
  v_imp_old := md5(v_p.data::text);
  v_ris := jsonb_build_object('operazioni', jsonb_build_array('annullata la modifica al punto ' || p_punto::text), 'scena', left(v_w.scena, 40));
  begin
    perform set_config('stageplot.fonte', p_fonte, true);
    perform set_config('stageplot.client', coalesce(left(p_client, 200), ''), true);
    perform set_config('stageplot.tipo', 'ripristino', true);
    perform set_config('stageplot.riassunto', v_ris::text, true);
    if v_w.nata then v_venue := public.palco_venue_togli(v_p.venue, v_w.scena); end if;
    update public.stageplot_projects p set data = v_ndata, venue_image = coalesce(v_venue, p.venue_image) where p.id = p_id returning p.updated_at into v_upd;
    select h.id into v_punto from public.stageplot_palco_storico h where h.project_id = p_id and h.impronta = v_imp_old order by h.id desc limit 1;
    if v_punto is null then raise exception using errcode = 'P0001', message = 'cronologia_non_scritta'; end if;
    update public.mcp_palco_scritture w set annullata_il = now() where w.punto = p_punto;
  exception when raise_exception then
    perform set_config('stageplot.fonte', '', true); perform set_config('stageplot.client', '', true); perform set_config('stageplot.tipo', '', true); perform set_config('stageplot.riassunto', '', true);
    if sqlerrm = 'cronologia_non_scritta' then
      return jsonb_build_object('ok', false, 'errore', 'cronologia_non_scritta', 'messaggio', 'la copia di sicurezza non si è potuta salvare (spazio?): nessuna modifica fatta');
    end if;
    raise;
  end;
  perform set_config('stageplot.fonte', '', true); perform set_config('stageplot.client', '', true); perform set_config('stageplot.tipo', '', true); perform set_config('stageplot.riassunto', '', true);
  return jsonb_build_object('ok', true, 'versione_palco', public.palco_rev(v_upd), 'punto', v_punto, 'annullato_punto', p_punto, 'link_attivi', v_p.link,
    'versione_tolta', case when v_w.nata then v_w.scena end, 'scena', case when v_w.nata then v_nuovo_att else v_w.scena end,
    'attiva', v_ndata ->> 'active');
end $$;

-- ═══════════════════════════════════════════════ 5. ESPORTAZIONI DEL CONNETTORE
-- p_scena come nel disegno (`mcp_dati_render_per`): id, indice (0…19) oppure vuoto = la scena attiva, altrimenti la prima. Non chiede il permesso `palco`: esportare è lettura.
create or replace function public.mcp_palco_esportata_per(p_uid uuid, p_id uuid, p_scena text, p_fonte text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_p record; v_vars jsonb; v_idx integer; v_att text; v_sc jsonb; v_sid text; v_v integer; v_n integer;
begin
  if p_fonte is null or p_fonte not in ('mcp', 'chiave') then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('fonte sconosciuta')); end if;
  select p.data into v_p from public.stageplot_projects p where p.id = p_id and p.user_id = p_uid and p.deleted_at is null;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  -- documento vecchio (senza scene): la porta non lo scrive comunque
  if coalesce(jsonb_typeof(v_p.data -> 'variants'), '') <> 'array' then return jsonb_build_object('ok', true, 'registrata', false); end if;
  v_vars := v_p.data -> 'variants';
  if p_scena is null or btrim(p_scena) = '' then
    v_att := case when jsonb_typeof(v_p.data -> 'active') = 'string' then v_p.data ->> 'active' end;
    select (z.o - 1)::integer into v_idx from jsonb_array_elements(v_vars) with ordinality as z(val, o) where v_att is not null and z.val ->> 'id' = v_att limit 1;
    v_idx := coalesce(v_idx, 0);
  elsif p_scena ~ '^[0-9]{1,2}$' then
    v_idx := p_scena::integer;
  else
    select (z.o - 1)::integer into v_idx from jsonb_array_elements(v_vars) with ordinality as z(val, o) where z.val ->> 'id' = p_scena limit 1;
  end if;
  if v_idx is null or v_idx < 0 or v_idx >= jsonb_array_length(v_vars) then return jsonb_build_object('ok', false, 'errore', 'scena_non_trovata'); end if;
  v_sc := v_vars -> v_idx;
  v_sid := left(v_sc ->> 'id', 80);
  if coalesce(v_sid, '') = '' or coalesce(jsonb_typeof(v_sc -> 'state'), '') <> 'object' then return jsonb_build_object('ok', false, 'errore', 'scena_non_trovata'); end if;
  v_v := public.palco_numero_scena(v_sc -> 'state', 0);
  insert into public.mcp_palco_esportazioni (project_id, scena_id, versione, fonte) values (p_id, v_sid, v_v, p_fonte) on conflict do nothing;
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', true, 'registrata', true, 'nuova', v_n = 1, 'scena', v_sid, 'versione', v_v);
end $$;

-- ═══════════════════════════════════════════════ 6. le gemelle (chiave `spk_` e token OAuth) e la domanda dell'app
create or replace function public.mcp_palco_annulla(p_chiave text, p_id uuid, p_punto bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_uid uuid; v_r jsonb;
begin
  v_a := public.mcp_chiave_apri(p_chiave);
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;
  v_r := public.mcp_palco_annulla_per(v_uid, p_id, p_punto, 'chiave', null, public.mcp_permesso(v_uid, null, p_chiave, 'palco'));
  perform public.mcp_peso_chiave(p_chiave, 1);
  return v_r;
end $$;

create or replace function public.mcp_utente_palco_annulla(p_id uuid, p_punto bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_uid uuid; v_r jsonb; v_client text := (select auth.jwt()) ->> 'client_id';
begin
  v_a := public.mcp_utente_apri();
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;
  v_r := public.mcp_palco_annulla_per(v_uid, p_id, p_punto, 'mcp', v_client, public.mcp_permesso(v_uid, v_client, null, 'palco'));
  perform public.mcp_peso_utente(v_uid, 1);
  return v_r;
end $$;

create or replace function public.mcp_palco_esportata(p_chiave text, p_id uuid, p_scena text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb;
begin
  v_a := public.mcp_chiave_apri(p_chiave);
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  return public.mcp_palco_esportata_per((v_a ->> 'user_id')::uuid, p_id, p_scena, 'chiave');
end $$;

create or replace function public.mcp_utente_palco_esportata(p_id uuid, p_scena text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb;
begin
  v_a := public.mcp_utente_apri();
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  return public.mcp_palco_esportata_per((v_a ->> 'user_id')::uuid, p_id, p_scena, 'mcp');
end $$;

-- per l'app (sessione normale): l'interruttore «Modifica il palco» si mostra solo se la porta è aperta per questo account
create or replace function public.palco_scrittura_disponibile()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app();
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  return jsonb_build_object('ok', true, 'disponibile', public.palco_scrittura_attiva_per(v_uid) and public.palco_storico_attivo());
end $$;

-- ═══════════════════════════════════════════════ 7. permessi delle funzioni (le ridefinite conservano i loro: create or replace)
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sg from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname in ('palco_scrittura_attiva_per','palco_numero_scena','palco_venue_copia','palco_venue_togli','palco_condivisa_scena','palco_impronta_variante','palco_esportata_scena','palco_nome_app',
                                                         'mcp_palco_annulla_per','mcp_palco_esportata_per') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sg);
    execute format('grant execute on function %s to service_role', f.sg);
  end loop;
end $$;
revoke all on function public.mcp_palco_annulla(text, uuid, bigint) from public, anon, authenticated;
grant execute on function public.mcp_palco_annulla(text, uuid, bigint) to anon, authenticated, service_role;   -- con la chiave `spk_`
revoke all on function public.mcp_utente_palco_annulla(uuid, bigint) from public, anon, authenticated;
grant execute on function public.mcp_utente_palco_annulla(uuid, bigint) to authenticated, service_role;   -- il cancello (0104) la lascia ai soli token con client_id
revoke all on function public.mcp_palco_esportata(text, uuid, text) from public, anon, authenticated;
grant execute on function public.mcp_palco_esportata(text, uuid, text) to anon, authenticated, service_role;   -- con la chiave `spk_`
revoke all on function public.mcp_utente_palco_esportata(uuid, text) from public, anon, authenticated;
grant execute on function public.mcp_utente_palco_esportata(uuid, text) to authenticated, service_role;
revoke all on function public.palco_scrittura_disponibile() from public, anon, authenticated;
grant execute on function public.palco_scrittura_disponibile() to authenticated, service_role;   -- app: sessione normale, i token OAuth sono respinti nel corpo

do $$
declare v text[]; x text;
begin
  v := sicurezza.oauth_ammessi();
  foreach x in array array['POST /rpc/mcp_utente_palco_annulla','POST /rpc/mcp_utente_palco_esportata'] loop
    if not (x = any (v)) then v := v || x; end if;
  end loop;
  execute format('create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable set search_path = '''' as $q$ select %L::text[] $q$', v);
end $$;
