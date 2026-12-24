-- 0116 — «Scheda evento»: una scheda di testo (Markdown) per ogni progetto, sul server, per Claude (chiave o telefono) e per l'app.
-- Decisioni di Simone (24/12/2026): la scheda comanda (dopo il primo riempimento dal documento), conflitto solo se è cambiata LA STESSA SEZIONE,
-- scrivibile anche a progetto bloccato, ripristino dell'intera scheda o di una sezione, note accese di serie, scrittura spenta di serie,
-- telefoni oscurati in uscita, comunicazioni in un deposito a parte (non qui), accesso del proprietario con chiave `spk_` O con l'app collegata.
--
--  1. `stageplot_schede` (una riga per progetto: la «revisione» progressiva), `stageplot_scheda_sezioni` (le 8 sezioni, versione per sezione),
--     `stageplot_scheda_storico` (il testo intero di ogni versione, immutabile). Solo il proprietario le legge; nessuno le scrive dall'API: scrivono le funzioni.
--  2. Il documento del progetto NON si tocca mai. La scheda non è nel documento: quindi non è nei link di condivisione, in `?view=` né negli export.
--  3. Funzioni gemelle: chiave `mcp_scheda_*`, token OAuth `mcp_utente_scheda_*`, app `scheda_*` (stesso corpo `sch_*_per`).
--  4. Permessi: colonne `mcp_chiavi.scrittura/aggiunte` e tabella `mcp_permessi` (per app collegata); le impostano solo l'app con la sessione normale.
--  5. `sicurezza.oauth_ammessi()`: si AGGIUNGONO le sei funzioni `mcp_utente_scheda_*` all'elenco che c'è (qualunque sia: non dipende dall'ordine di merge).
--  6. Riempimento iniziale di tutti i progetti non nel Cestino (idempotente). `RAISE NOTICE` con i soli conteggi.
--
-- RITORNO INDIETRO: drop function public.mcp_scheda_* (e le gemelle `mcp_utente_scheda_*`, `scheda_*`, `sch_*`, `mcp_permesso`, `mcp_uid_app`, `mcp_peso_*`,
-- `mcp_permessi_imposta`, `mcp_permessi_mie`, `mcp_chiave_permessi_imposta`); drop table stageplot_scheda_storico, stageplot_scheda_sezioni, stageplot_schede, mcp_permessi;
-- alter table mcp_chiavi drop column scrittura, drop column aggiunte; rimettere `mcp_chiave_crea(text)`, `mcp_chiavi_mie()` della 0101, `bgl_account_solo_biglietteria` della 0112
-- e l'elenco `sicurezza.oauth_ammessi()` senza le sei voci `mcp_utente_scheda_*`.
set lock_timeout = '5s';

-- ═══════════════════════════════════════════════ 1. attrezzi puri
create or replace function public.sch_sezione(p text)
returns text language sql immutable set search_path = '' as $$
  select case btrim(regexp_replace(translate(lower(coalesce(p, '')), 'àèéìòù', 'aeeiou'), '[^a-z0-9]+', '_', 'g'), '_')
    when 'info' then 'info' when 'info_evento' then 'info'
    when 'convocazioni' then 'convocazioni' when 'convocazioni_e_orari' then 'convocazioni' when 'orari' then 'convocazioni'
    when 'logistica' then 'logistica' when 'pasti' then 'pasti' when 'scaletta' then 'scaletta'
    when 'mixerini' then 'mixerini' when 'mixerini_personal' then 'mixerini' when 'mixerini_personali' then 'mixerini'
    when 'note' then 'note'
    when 'post_concerto' then 'post_concerto' when 'postconcerto' then 'post_concerto'
    else null end
$$;
create or replace function public.sch_ordine(p text)
returns integer language sql immutable set search_path = '' as $$
  select array_position(array['info','convocazioni','logistica','pasti','scaletta','mixerini','note','post_concerto'], p)
$$;
create or replace function public.sch_nome(p text)
returns text language sql immutable set search_path = '' as $$
  select case p when 'info' then 'Info evento' when 'convocazioni' then 'Convocazioni e orari' when 'logistica' then 'Logistica' when 'pasti' then 'Pasti'
    when 'scaletta' then 'Scaletta' when 'mixerini' then 'Mixerini personal' when 'note' then 'Note' when 'post_concerto' then 'Post-concerto' end
$$;
-- colonne fisse delle tre sezioni a tabella (null = testo libero)
create or replace function public.sch_colonne(p text)
returns text[] language sql immutable set search_path = '' as $$
  select case p when 'scaletta' then array['N°','Titolo','Chi canta','Note'] when 'convocazioni' then array['Ora','Cosa','Chi','Dove','Nota']
    when 'mixerini' then array['Musicista','Canali','Nomi'] end
$$;
create or replace function public.sch_modello(p text)
returns text language sql immutable set search_path = '' as $$
  select case when public.sch_colonne(p) is null then null else
    '| ' || array_to_string(public.sch_colonne(p), ' | ') || E' |\n|' || repeat('---|', cardinality(public.sch_colonne(p))) end
$$;

-- le celle di una riga di tabella Markdown; `\|` è una barra dentro la cella; null = non è una riga di tabella
create or replace function public.sch_celle(p_riga text)
returns text[] language plpgsql immutable set search_path = '' as $$
declare r text := btrim(coalesce(p_riga, '')); v text[]; i integer;
begin
  if char_length(r) < 2 or left(r, 1) <> '|' or right(r, 1) <> '|' then return null; end if;
  v := string_to_array(replace(substr(r, 2, char_length(r) - 2), '\|', E'\x01'), '|');
  for i in 1 .. coalesce(cardinality(v), 0) loop v[i] := btrim(replace(v[i], E'\x01', '|')); end loop;
  return v;
end $$;

create or replace function public.sch_pulisci(p text)
returns text language sql immutable set search_path = '' as $$
  select regexp_replace(regexp_replace(regexp_replace(regexp_replace(replace(replace(coalesce(p, ''), E'\r\n', E'\n'), E'\r', E'\n'),
    E'[\\x01-\\x08\\x0b\\x0c\\x0e-\\x1f\\x7f]', '', 'g'), E'[ \\t]+\\n', E'\n', 'g'), E'^\\s*\\n', ''), E'\\s+$', '')
$$;

-- gli errori di forma di una sezione (elenco vuoto = valida)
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

-- telefoni oscurati in uscita («+39 345 1234567» → «••• 4567»): per forma del numero (7+ cifre), le date non si toccano. È una cautela, non una cassaforte.
create or replace function public.sch_maschera(p text)
returns text language plpgsql immutable set search_path = '' as $$
declare v_copia text; m text; d text; v_out text := p;
begin
  if p is null or p = '' then return p; end if;
  v_copia := regexp_replace(p, '[0-9]{1,4}[/.][0-9]{1,2}[/.][0-9]{2,4}|[0-9]{4}-[0-9]{2}-[0-9]{2}', '#', 'g');
  for m in select q.x from (select distinct x[1] as x from regexp_matches(v_copia, '(\+?[0-9][0-9 /()-]{5,}[0-9])', 'g') x) q order by char_length(q.x) desc loop
    d := regexp_replace(m, '[^0-9]', '', 'g');
    if char_length(d) >= 7 then v_out := replace(v_out, m, '••• ' || right(d, 4)); end if;
  end loop;
  return v_out;
end $$;

-- ═══════════════════════════════════════════════ 2. tabelle
create table if not exists public.stageplot_schede (
  project_id uuid primary key references public.stageplot_projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  revisione integer not null default 0 check (revisione >= 0),
  creata_il timestamptz not null default now()
);
create table if not exists public.stageplot_scheda_sezioni (
  project_id uuid not null references public.stageplot_projects(id) on delete cascade,
  sezione text not null check (sezione in ('info','convocazioni','logistica','pasti','scaletta','mixerini','note','post_concerto')),
  user_id uuid not null references auth.users(id) on delete cascade,
  testo text not null default '' check (char_length(testo) <= 20000),
  versione integer not null default 1 check (versione >= 1),
  aggiornato_il timestamptz not null default now(),
  aggiornato_da text not null default 'app' check (aggiornato_da in ('app','chiave','mcp','riempimento')),
  primary key (project_id, sezione)
);
create table if not exists public.stageplot_scheda_storico (
  id bigint generated always as identity primary key,
  project_id uuid not null references public.stageplot_projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  revisione integer not null check (revisione >= 1),
  sezione text not null check (sezione in ('info','convocazioni','logistica','pasti','scaletta','mixerini','note','post_concerto')),
  versione integer not null check (versione >= 1),
  testo text not null check (char_length(testo) <= 20000),
  quando timestamptz not null default now(),
  fonte text not null check (fonte in ('app','chiave','mcp')),
  client text check (client is null or char_length(client) <= 200),
  tipo text not null check (tipo in ('scrittura','nota','ripristino','riempimento')),
  unique (project_id, revisione, sezione)
);
create index if not exists stageplot_scheda_sezioni_utente on public.stageplot_scheda_sezioni (user_id);
create index if not exists stageplot_scheda_storico_utente on public.stageplot_scheda_storico (user_id);
create index if not exists stageplot_schede_utente on public.stageplot_schede (user_id);

do $$
declare t text;
begin
  foreach t in array array['stageplot_schede','stageplot_scheda_sezioni','stageplot_scheda_storico'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('grant select on table public.%I to authenticated', t);   -- nessuna scrittura dall'API: scrivono le funzioni
    execute format('drop policy if exists "scheda: lettura del proprietario" on public.%I', t);
    execute format('create policy "scheda: lettura del proprietario" on public.%I for select to authenticated using ((select auth.uid()) = user_id)', t);
    execute format('drop policy if exists o3_oauth_nega on public.%I', t);
    execute format($f$create policy o3_oauth_nega on public.%I as restrictive for all to authenticated
      using (not coalesce((select auth.jwt()) ? 'client_id', false)) with check (not coalesce((select auth.jwt()) ? 'client_id', false))$f$, t);
  end loop;
end $$;

-- la cronologia non si modifica (la cancellazione c'è solo a cascata: «elimina per sempre» il progetto, chiusura dell'account)
create or replace function public.sch_trg_storico() returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'la cronologia della scheda non si modifica' using errcode = '42501';
end $$;
drop trigger if exists sch_storico_immutabile on public.stageplot_scheda_storico;
create trigger sch_storico_immutabile before update on public.stageplot_scheda_storico for each row execute function public.sch_trg_storico();

-- ═══════════════════════════════════════════════ 3. primo riempimento dal documento (il documento non si tocca)
create or replace function public.sch_t(p jsonb, p_max integer)
returns text language sql immutable set search_path = '' as $$
  select nullif(btrim(left(regexp_replace(regexp_replace(case when jsonb_typeof(p) in ('string', 'number') then p #>> '{}' else '' end,
    E'[\\x00-\\x1f\\x7f]+', ' ', 'g'), '\s+', ' ', 'g'), p_max)), '')
$$;
create or replace function public.sch_cella(p text)
returns text language sql immutable set search_path = '' as $$ select replace(coalesce(p, ''), '|', '\|') $$;
create or replace function public.sch_ora(p jsonb)
returns text language plpgsql immutable set search_path = '' as $$
declare m text[]; h integer; mi integer;
begin
  if jsonb_typeof(p) not in ('string', 'number') then return null; end if;
  m := regexp_match(p #>> '{}', '^\s*([0-9]{1,2})(?:\s*[:.,]\s*([0-9]{2}))?\s*(\(\s*tbc\s*\)|tbc)?\s*$', 'i');
  if m is null then return null; end if;
  h := m[1]::integer; mi := coalesce(m[2], '0')::integer;
  if h > 23 or mi > 59 then return null; end if;
  return lpad(h::text, 2, '0') || ':' || lpad(mi::text, 2, '0') || case when m[3] is not null then ' (TBC)' else '' end;
end $$;

-- le otto sezioni di partenza, dalla scena (stato piatto) del documento
create or replace function public.sch_seed(p_st jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  o jsonb := '{}'::jsonb; t text; v_data text; r record; n integer := 0; s text;
  v_info text[] := '{}'; v_log text[] := '{}'; v_conv text := ''; v_scal text := '';
begin
  if jsonb_typeof(p_st) is distinct from 'object' then return o; end if;
  t := public.sch_t(p_st -> 'titolo', 120); if t is not null then v_info := v_info || ('Evento: ' || t); end if;
  if jsonb_typeof(p_st -> 'evDate') = 'string' and (p_st ->> 'evDate') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    begin v_data := to_char((p_st ->> 'evDate')::date, 'DD/MM/YYYY'); exception when others then v_data := null; end;
    if v_data is not null then v_info := v_info || ('Data: ' || v_data); end if;
  end if;
  t := public.sch_ora(p_st -> 'evTime'); if t is not null then v_info := v_info || ('Ora: ' || t); end if;
  t := public.sch_t(p_st -> 'luogo', 120); if t is not null then v_info := v_info || ('Luogo: ' || t); end if;
  if cardinality(v_info) > 0 then o := o || jsonb_build_object('info', array_to_string(v_info, E'\n')); end if;

  if jsonb_typeof(p_st -> 'orari') = 'object' then
    for r in select * from (values (1, 'loadIn', 'Load in'), (2, 'allestimento', 'Allestimento'), (3, 'soundcheck', 'Soundcheck'), (4, 'concerto', 'Concerto'), (5, 'loadOut', 'Load out')) q(o, k, c) order by o loop
      t := public.sch_ora(p_st -> 'orari' -> r.k);
      if t is not null then v_conv := v_conv || E'\n| ' || t || ' | ' || r.c || ' | | | |'; end if;
    end loop;
    if v_conv <> '' then o := o || jsonb_build_object('convocazioni', public.sch_modello('convocazioni') || v_conv); end if;
  end if;

  if jsonb_typeof(p_st -> 'scaletta') = 'array' then
    for r in select z.val from jsonb_array_elements(p_st -> 'scaletta') with ordinality z(val, o) where jsonb_typeof(z.val) = 'object' order by z.o limit 100 loop
      declare
        v_tipo text := case when r.val ->> 'tipo' in ('brano','intro','pausa','bis','cambio') then r.val ->> 'tipo' else 'brano' end;
        v_tit text := coalesce(public.sch_t(r.val -> 'titolo', 120), '');
        v_dur text := left(regexp_replace(coalesce(case when jsonb_typeof(r.val -> 'durata') in ('string','number') then r.val ->> 'durata' end, ''), '[^0-9:.'']', '', 'g'), 8);
        v_nt text := public.sch_t(r.val -> 'note', 200);
        v_n text;
      begin
        if v_tipo = 'brano' and v_tit = '' and v_dur = '' and v_nt is null then continue; end if;
        if v_tipo = 'brano' then n := n + 1; v_n := n::text; else v_n := initcap(v_tipo); end if;
        v_scal := v_scal || E'\n| ' || v_n || ' | ' || public.sch_cella(v_tit) || ' | | '
          || public.sch_cella(concat_ws('; ', nullif(case when v_dur <> '' then 'durata ' || v_dur end, ''), v_nt)) || ' |';
      end;
    end loop;
    v_scal := replace(v_scal, '|  |', '| |');
    if v_scal <> '' then o := o || jsonb_build_object('scaletta', public.sch_modello('scaletta') || v_scal); end if;
  end if;

  if jsonb_typeof(p_st -> 'rider') = 'object' then
    t := public.sch_t(p_st -> 'rider' -> 'camerini', 600); if t is not null then v_log := v_log || ('Camerini: ' || t); end if;
    t := public.sch_t(p_st -> 'rider' -> 'parcheggi', 600); if t is not null then v_log := v_log || ('Parcheggio: ' || t); end if;
  end if;
  if jsonb_typeof(p_st -> 'contacts') = 'array' then
    for r in select z.val from jsonb_array_elements(p_st -> 'contacts') with ordinality z(val, o) where jsonb_typeof(z.val) = 'object' order by z.o limit 30 loop
      s := concat_ws(', ', public.sch_t(r.val -> 'name', 80), public.sch_t(r.val -> 'contact', 80));
      if s <> '' then
        v_log := v_log || ('Referente' || coalesce(' (' || public.sch_t(r.val -> 'role', 40) || ')', '') || ': ' || s
                           || coalesce(' — ' || public.sch_t(r.val -> 'note', 120), ''));
      end if;
    end loop;
  end if;
  if cardinality(v_log) > 0 then o := o || jsonb_build_object('logistica', left(array_to_string(v_log, E'\n'), 19000)); end if;
  return o;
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
  foreach s in array array['info','convocazioni','logistica','pasti','scaletta','mixerini','note','post_concerto'] loop
    if v_seed ? s and cardinality(public.sch_errori(s, v_seed ->> s)) > 0 then v_seed := v_seed - s; end if;
  end loop;
  select count(*) into v_ha from jsonb_object_keys(v_seed);
  insert into public.stageplot_schede (project_id, user_id, revisione) values (p_id, v_p.user_id, case when v_ha > 0 then 1 else 0 end) on conflict do nothing;
  get diagnostics v_n = row_count;
  if v_n = 0 then return true; end if;   -- l'ha già creata un altro: niente da fare
  foreach s in array array['info','convocazioni','logistica','pasti','scaletta','mixerini','note','post_concerto'] loop
    v_t := coalesce(v_seed ->> s, '');
    insert into public.stageplot_scheda_sezioni (project_id, sezione, user_id, testo, versione, aggiornato_da) values (p_id, s, v_p.user_id, v_t, 1, 'riempimento') on conflict do nothing;
    if v_t <> '' then
      insert into public.stageplot_scheda_storico (project_id, user_id, revisione, sezione, versione, testo, fonte, tipo) values (p_id, v_p.user_id, 1, s, 1, v_t, 'app', 'riempimento') on conflict do nothing;
    end if;
  end loop;
  return true;
end $$;

-- il progetto è del proprietario e non è nel Cestino; la scheda c'è (si crea alla prima apertura)
create or replace function public.sch_assicura(p_uid uuid, p_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_uid is null or p_id is null then return false; end if;
  if not exists (select 1 from public.stageplot_projects p where p.id = p_id and p.user_id = p_uid and p.deleted_at is null) then return false; end if;
  if not exists (select 1 from public.stageplot_schede s where s.project_id = p_id) then perform public.sch_riempi(p_id); end if;
  return exists (select 1 from public.stageplot_schede s where s.project_id = p_id);
end $$;

-- ═══════════════════════════════════════════════ 4. corpi comuni (`p_uid` è l'account già verificato: mai un parametro dell'API)
create or replace function public.sch_applica(p_id uuid, p_uid uuid, p_sez text, p_testo text, p_rev integer, p_tipo text, p_fonte text, p_client text)
returns integer language plpgsql security definer set search_path = '' as $$
declare v integer;
begin
  update public.stageplot_scheda_sezioni s set testo = p_testo, versione = s.versione + 1, aggiornato_il = now(), aggiornato_da = p_fonte
   where s.project_id = p_id and s.sezione = p_sez returning s.versione into v;
  insert into public.stageplot_scheda_storico (project_id, user_id, revisione, sezione, versione, testo, fonte, client, tipo)
    values (p_id, p_uid, p_rev, p_sez, v, p_testo, p_fonte, p_client, p_tipo);
  return v;
end $$;

create or replace function public.sch_leggi_per(p_uid uuid, p_id uuid, p_sezione text, p_tel boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_sez text; v_rev integer; v_tit text;
begin
  if p_sezione is not null then
    v_sez := public.sch_sezione(p_sezione);
    if v_sez is null then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('sezione sconosciuta')); end if;
  end if;
  if not public.sch_assicura(p_uid, p_id) then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  select s.revisione into v_rev from public.stageplot_schede s where s.project_id = p_id;
  select p.title into v_tit from public.stageplot_projects p where p.id = p_id;
  return jsonb_build_object('ok', true, 'id', p_id, 'progetto', v_tit, 'revisione', v_rev, 'telefoni_oscurati', not coalesce(p_tel, false),
    'sezioni', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'sezione', s.sezione, 'nome', public.sch_nome(s.sezione), 'versione', s.versione, 'aggiornato_il', s.aggiornato_il,
        'testo', case when coalesce(p_tel, false) then s.testo else public.sch_maschera(s.testo) end,
        'formato', case when s.testo = '' then public.sch_modello(s.sezione) end)) order by public.sch_ordine(s.sezione))
      from public.stageplot_scheda_sezioni s where s.project_id = p_id and (v_sez is null or s.sezione = v_sez)), '[]'::jsonb));
end $$;

create or replace function public.sch_aggiorna_per(p_uid uuid, p_id uuid, p_sezione text, p_testo text, p_versione integer, p_fonte text, p_client text, p_puo boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_sez text := public.sch_sezione(p_sezione); v_t text; v_e text[]; v_rev integer; v_ver integer; v_old text; v_nuova integer;
begin
  if v_sez is null then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('sezione sconosciuta')); end if;
  if not public.sch_assicura(p_uid, p_id) then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not coalesce(p_puo, false) then return jsonb_build_object('ok', false, 'errore', 'scrittura_non_permessa'); end if;
  if p_versione is null or p_versione < 1 then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('versione: serve la versione letta')); end if;
  v_t := public.sch_pulisci(p_testo);
  v_e := public.sch_errori(v_sez, case when p_testo is null then null else v_t end);
  if cardinality(v_e) > 0 then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', to_jsonb(v_e), 'formato', public.sch_modello(v_sez)); end if;
  select s.revisione into v_rev from public.stageplot_schede s where s.project_id = p_id for update;
  select z.versione, z.testo into v_ver, v_old from public.stageplot_scheda_sezioni z where z.project_id = p_id and z.sezione = v_sez for update;
  if v_ver <> p_versione then
    return jsonb_build_object('ok', false, 'errore', 'versione_cambiata', 'sezione', v_sez, 'versione_attuale', v_ver, 'testo_attuale', public.sch_maschera(v_old));
  end if;
  if v_t = v_old then return jsonb_build_object('ok', true, 'nessun_cambiamento', true, 'versione', v_ver, 'revisione', v_rev); end if;
  update public.stageplot_schede s set revisione = s.revisione + 1 where s.project_id = p_id returning s.revisione into v_rev;
  v_nuova := public.sch_applica(p_id, p_uid, v_sez, v_t, v_rev, 'scrittura', p_fonte, p_client);
  return jsonb_build_object('ok', true, 'sezione', v_sez, 'versione', v_nuova, 'revisione', v_rev);
end $$;

create or replace function public.sch_nota_per(p_uid uuid, p_id uuid, p_testo text, p_sezione text, p_fonte text, p_client text, p_puo boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_sez text := case when p_sezione is null then 'note' else public.sch_sezione(p_sezione) end; v_t text; v_old text; v_rev integer; v_riga text; v_nuovo text; v_nuova integer; v_quando text;
begin
  if v_sez is null then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('sezione sconosciuta')); end if;
  if not public.sch_assicura(p_uid, p_id) then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not coalesce(p_puo, false) then return jsonb_build_object('ok', false, 'errore', 'aggiunte_non_permesse'); end if;
  if public.sch_colonne(v_sez) is not null then
    return jsonb_build_object('ok', false, 'errore', 'sezione_a_tabella', 'messaggio', 'una nota non entra in una tabella: scrivila in Note o in Post-concerto, oppure usa aggiorna_sezione');
  end if;
  v_t := public.sch_pulisci(p_testo);
  if v_t = '' then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('nota: vuota')); end if;
  if char_length(v_t) > 2000 then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('nota: oltre 2000 caratteri')); end if;
  if position('••' in v_t) > 0 then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('nota: contiene numeri oscurati (•••)')); end if;
  select s.revisione into v_rev from public.stageplot_schede s where s.project_id = p_id for update;
  select z.testo into v_old from public.stageplot_scheda_sezioni z where z.project_id = p_id and z.sezione = v_sez for update;
  v_quando := to_char(now() at time zone 'Europe/Rome', 'DD/MM/YYYY HH24:MI');
  v_riga := '- ' || v_quando || ' — ' || replace(v_t, E'\n', E'\n  ');
  v_nuovo := case when v_old = '' then v_riga else v_old || E'\n' || v_riga end;
  if char_length(v_nuovo) > 20000 then return jsonb_build_object('ok', false, 'errore', 'sezione_piena'); end if;
  update public.stageplot_schede s set revisione = s.revisione + 1 where s.project_id = p_id returning s.revisione into v_rev;
  v_nuova := public.sch_applica(p_id, p_uid, v_sez, v_nuovo, v_rev, 'nota', p_fonte, p_client);
  return jsonb_build_object('ok', true, 'sezione', v_sez, 'versione', v_nuova, 'revisione', v_rev, 'aggiunta_il', v_quando);
end $$;

create or replace function public.sch_cronologia_per(p_uid uuid, p_id uuid, p_sezione text, p_quante integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_sez text; v_q integer := least(greatest(coalesce(p_quante, 20), 1), 100);
begin
  if p_sezione is not null then
    v_sez := public.sch_sezione(p_sezione);
    if v_sez is null then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('sezione sconosciuta')); end if;
  end if;
  if not public.sch_assicura(p_uid, p_id) then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  return jsonb_build_object('ok', true, 'id', p_id,
    'revisione_attuale', (select s.revisione from public.stageplot_schede s where s.project_id = p_id),
    'revisioni', coalesce((select jsonb_agg(x.j order by x.rev desc) from (
      select h.revisione as rev, jsonb_build_object('revisione', h.revisione, 'quando', min(h.quando),
        'quando_roma', to_char(min(h.quando) at time zone 'Europe/Rome', 'DD/MM/YYYY HH24:MI'), 'fonte', min(h.fonte), 'client', min(h.client), 'tipo', min(h.tipo),
        'riassunto', initcap(min(h.tipo)) || ': ' || string_agg(public.sch_nome(h.sezione), ', ' order by public.sch_ordine(h.sezione)),
        'sezioni', jsonb_agg(jsonb_build_object('sezione', h.sezione, 'nome', public.sch_nome(h.sezione), 'versione', h.versione, 'caratteri', char_length(h.testo))
                             order by public.sch_ordine(h.sezione))) as j
        from public.stageplot_scheda_storico h where h.project_id = p_id and (v_sez is null or h.sezione = v_sez)
       group by h.revisione order by h.revisione desc limit v_q) x), '[]'::jsonb));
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
  foreach s in array array['info','convocazioni','logistica','pasti','scaletta','mixerini','note','post_concerto'] loop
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

create or replace function public.sch_cerca_per(p_uid uuid, p_parole text, p_quante integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_tok text[]; v_q integer := least(greatest(coalesce(p_quante, 10), 1), 20);
begin
  select coalesce(array_agg(x), '{}') into v_tok from (select x from unnest(regexp_split_to_array(lower(btrim(coalesce(p_parole, ''))), '\s+')) x where char_length(x) >= 2 limit 6) q;
  if cardinality(v_tok) = 0 or char_length(coalesce(p_parole, '')) > 100 then
    return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('parole: da 2 a 100 caratteri'));
  end if;
  return jsonb_build_object('ok', true, 'risultati', coalesce((select jsonb_agg(jsonb_build_object('id', y.project_id, 'progetto', y.title, 'data', y.data, 'sezione', y.sezione,
        'nome', public.sch_nome(y.sezione), 'estratto', y.estratto) order by y.chiave desc nulls last, y.aggiornato_il desc) from (
      select z.project_id, z.title, z.sezione, z.aggiornato_il, z.data,
             case when z.data is not null then substr(z.data, 7, 4) || substr(z.data, 4, 2) || substr(z.data, 1, 2) end as chiave,
             replace(substr(z.m, greatest(1, case when strpos(lower(z.m), v_tok[1]) > 0 then strpos(lower(z.m), v_tok[1]) - 60 else 1 end), 160), E'\n', ' ') as estratto
        from (select s.project_id, p.title, s.sezione, s.aggiornato_il, public.sch_maschera(s.testo) as m,
                     (select (regexp_match(i.testo, 'Data:\s*([0-9]{2}/[0-9]{2}/[0-9]{4})'))[1] from public.stageplot_scheda_sezioni i
                       where i.project_id = s.project_id and i.sezione = 'info') as data
                from public.stageplot_scheda_sezioni s join public.stageplot_projects p on p.id = s.project_id
               where s.user_id = p_uid and p.user_id = p_uid and p.deleted_at is null
                 and not exists (select 1 from unnest(v_tok) t where strpos(lower(s.testo), t) = 0)
               order by s.aggiornato_il desc limit v_q) z) y), '[]'::jsonb));
end $$;

-- ═══════════════════════════════════════════════ 5. permessi: scrittura e aggiunte (chiave `spk_` e app collegata)
-- Di serie: scrittura SPENTA, aggiunte (note) ACCESE (Simone, 24/12/2026).
alter table public.mcp_chiavi
  add column if not exists scrittura boolean not null default false,
  add column if not exists aggiunte boolean not null default true;

create table if not exists public.mcp_permessi (
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id text not null check (char_length(client_id) between 1 and 200),
  scrittura boolean not null default false,
  aggiunte boolean not null default true,
  aggiornato_il timestamptz not null default now(),
  primary key (user_id, client_id)
);
alter table public.mcp_permessi enable row level security;
revoke all on table public.mcp_permessi from public, anon, authenticated;
grant select on table public.mcp_permessi to authenticated;   -- scrivono solo le funzioni (sessione normale)
drop policy if exists "permessi: lettura del proprietario" on public.mcp_permessi;
create policy "permessi: lettura del proprietario" on public.mcp_permessi for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists o3_oauth_nega on public.mcp_permessi;
create policy o3_oauth_nega on public.mcp_permessi as restrictive for all to authenticated
  using (not coalesce((select auth.jwt()) ? 'client_id', false)) with check (not coalesce((select auth.jwt()) ? 'client_id', false));

-- UN punto solo per sapere se un permesso c'è. `p_chiave` = la chiave `spk_` in chiaro (null per il token OAuth); `p_client` = `client_id` del token.
create or replace function public.mcp_permesso(p_uid uuid, p_client text, p_chiave text, p_tipo text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare v boolean;
begin
  if p_tipo not in ('scrittura', 'aggiunte') or p_uid is null then return false; end if;
  if p_chiave is not null then
    select case p_tipo when 'scrittura' then c.scrittura else c.aggiunte end into v
      from public.mcp_chiavi c
     where c.impronta = encode(sha256(convert_to(p_chiave, 'utf8')), 'hex') and c.user_id = p_uid and c.revocata_il is null;
    return coalesce(v, false);
  end if;
  if p_client is null then return false; end if;
  select case p_tipo when 'scrittura' then m.scrittura else m.aggiunte end into v from public.mcp_permessi m where m.user_id = p_uid and m.client_id = p_client;
  if not found then return p_tipo = 'aggiunte'; end if;
  return coalesce(v, false);
end $$;

-- l'utente dell'app: la sessione normale. I token OAuth sono respinti QUI, dentro il corpo (oltre al cancello): 403.
create or replace function public.mcp_uid_app()
returns uuid language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce((select auth.jwt()) ? 'client_id', false) then raise sqlstate 'PT403' using message = 'token_oauth_non_ammesso'; end if;
  return auth.uid();
end $$;

-- le scritture pesano 2 nel conteggio per minuto (la lettura pesa 1 e l'ha già pagato l'apertura)
create or replace function public.mcp_peso_chiave(p_chiave text, p_n integer)
returns void language sql security definer set search_path = '' as $$
  update public.mcp_uso set n = n + p_n where minuto = date_trunc('minute', now())
     and chiave_id = (select c.id from public.mcp_chiavi c where c.impronta = encode(sha256(convert_to(p_chiave, 'utf8')), 'hex'))
$$;
create or replace function public.mcp_peso_utente(p_uid uuid, p_n integer)
returns void language sql security definer set search_path = '' as $$
  update public.mcp_uso_utente set n = n + p_n where user_id = p_uid and minuto = date_trunc('minute', now())
$$;

create or replace function public.mcp_permessi_imposta(p_client text, p_scrittura boolean default null, p_aggiunte boolean default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v_r public.mcp_permessi%rowtype; v_c text := btrim(coalesce(p_client, ''));
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if v_c = '' or char_length(v_c) > 200 or v_c ~ E'[\\x01-\\x1f\\x7f]' then return jsonb_build_object('ok', false, 'errore', 'client_non_valido'); end if;
  perform pg_advisory_xact_lock(hashtextextended('mcp_permessi:' || v_uid::text, 0));
  if not exists (select 1 from public.mcp_permessi m where m.user_id = v_uid and m.client_id = v_c)
     and (select count(*) from public.mcp_permessi m where m.user_id = v_uid) >= 20 then
    return jsonb_build_object('ok', false, 'errore', 'troppe_app');
  end if;
  insert into public.mcp_permessi as m (user_id, client_id, scrittura, aggiunte) values (v_uid, v_c, coalesce(p_scrittura, false), coalesce(p_aggiunte, true))
    on conflict (user_id, client_id) do update set scrittura = coalesce(p_scrittura, m.scrittura), aggiunte = coalesce(p_aggiunte, m.aggiunte), aggiornato_il = now()
    returning * into v_r;
  return jsonb_build_object('ok', true, 'client_id', v_r.client_id, 'scrittura', v_r.scrittura, 'aggiunte', v_r.aggiunte);
end $$;

create or replace function public.mcp_permessi_mie()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app();
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  return jsonb_build_object('ok', true, 'app', coalesce((select jsonb_agg(jsonb_build_object('client_id', m.client_id, 'scrittura', m.scrittura,
    'aggiunte', m.aggiunte, 'aggiornato_il', m.aggiornato_il) order by m.aggiornato_il desc) from public.mcp_permessi m where m.user_id = v_uid), '[]'::jsonb));
end $$;

create or replace function public.mcp_chiave_permessi_imposta(p_id uuid, p_scrittura boolean default null, p_aggiunte boolean default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v_r public.mcp_chiavi%rowtype;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  update public.mcp_chiavi c set scrittura = coalesce(p_scrittura, c.scrittura), aggiunte = coalesce(p_aggiunte, c.aggiunte)
   where c.id = p_id and c.user_id = v_uid and c.revocata_il is null returning * into v_r;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovata'); end if;
  return jsonb_build_object('ok', true, 'id', v_r.id, 'scrittura', v_r.scrittura, 'aggiunte', v_r.aggiunte);
end $$;

-- creazione della chiave con i flag (di serie: sola lettura + note). Una sola firma: la vecchia (text) si toglie, i chiamanti con {p_nome} funzionano uguale.
drop function if exists public.mcp_chiave_crea(text);
create or replace function public.mcp_chiave_crea(p_nome text, p_scrittura boolean default false, p_aggiunte boolean default true)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v_nome text := btrim(coalesce(p_nome, '')); v_chiave text; v_id uuid;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if not exists (select 1 from public.mcp_abilitati a where a.user_id = v_uid) then return jsonb_build_object('ok', false, 'errore', 'non_abilitato'); end if;
  if v_nome = '' then v_nome := 'Agente'; end if;
  if char_length(v_nome) > 60 then v_nome := left(v_nome, 60); end if;
  perform pg_advisory_xact_lock(hashtextextended('mcp_chiave_crea:' || v_uid::text, 0));
  if (select count(*) from public.mcp_chiavi c where c.user_id = v_uid and c.revocata_il is null) >= 5 then return jsonb_build_object('ok', false, 'errore', 'troppe_chiavi'); end if;
  v_chiave := 'spk_' || encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.mcp_chiavi (user_id, impronta, prefisso, nome, scrittura, aggiunte)
    values (v_uid, encode(sha256(convert_to(v_chiave, 'utf8')), 'hex'), left(v_chiave, 8), v_nome, coalesce(p_scrittura, false), coalesce(p_aggiunte, true)) returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id, 'chiave', v_chiave, 'prefisso', left(v_chiave, 8), 'nome', v_nome,
    'scrittura', coalesce(p_scrittura, false), 'aggiunte', coalesce(p_aggiunte, true));
end $$;

create or replace function public.mcp_chiavi_mie()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null or not exists (select 1 from public.mcp_abilitati a where a.user_id = v_uid) then return jsonb_build_object('abilitato', false, 'chiavi', '[]'::jsonb); end if;
  return jsonb_build_object('abilitato', true, 'chiavi', coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'prefisso', c.prefisso, 'creata_il', c.creata_il, 'usata_il', c.usata_il, 'revocata_il', c.revocata_il,
                                        'scrittura', c.scrittura, 'aggiunte', c.aggiunte) order by c.creata_il desc)
    from public.mcp_chiavi c where c.user_id = v_uid), '[]'::jsonb));
end $$;

-- ═══════════════════════════════════════════════ 6. le sei funzioni, in tre versioni (chiave, token OAuth, app)

create or replace function public.mcp_scheda_leggi(p_chiave text, p_id uuid, p_sezione text default null, p_telefoni boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_uid uuid; v_r jsonb;
begin
  v_a := public.mcp_chiave_apri(p_chiave);
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;
  v_r := public.sch_leggi_per(v_uid, p_id, p_sezione, p_telefoni);

  return v_r;
end $$;

create or replace function public.mcp_utente_scheda_leggi(p_id uuid, p_sezione text default null, p_telefoni boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_uid uuid; v_r jsonb; v_client text := (select auth.jwt()) ->> 'client_id';
begin
  v_a := public.mcp_utente_apri();
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;
  v_r := public.sch_leggi_per(v_uid, p_id, p_sezione, p_telefoni);

  return v_r;
end $$;

create or replace function public.scheda_leggi(p_id uuid, p_sezione text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app();
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  return public.sch_leggi_per(v_uid, p_id, p_sezione, true);
end $$;

create or replace function public.mcp_scheda_aggiorna(p_chiave text, p_id uuid, p_sezione text, p_testo text, p_versione integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_uid uuid; v_r jsonb;
begin
  v_a := public.mcp_chiave_apri(p_chiave);
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;
  v_r := public.sch_aggiorna_per(v_uid, p_id, p_sezione, p_testo, p_versione, 'chiave', null, public.mcp_permesso(v_uid, null, p_chiave, 'scrittura'));
  perform public.mcp_peso_chiave(p_chiave, 1);
  return v_r;
end $$;

create or replace function public.mcp_utente_scheda_aggiorna(p_id uuid, p_sezione text, p_testo text, p_versione integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_uid uuid; v_r jsonb; v_client text := (select auth.jwt()) ->> 'client_id';
begin
  v_a := public.mcp_utente_apri();
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;
  v_r := public.sch_aggiorna_per(v_uid, p_id, p_sezione, p_testo, p_versione, 'mcp', v_client, public.mcp_permesso(v_uid, v_client, null, 'scrittura'));
  perform public.mcp_peso_utente(v_uid, 1);
  return v_r;
end $$;

create or replace function public.scheda_aggiorna(p_id uuid, p_sezione text, p_testo text, p_versione integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app();
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  return public.sch_aggiorna_per(v_uid, p_id, p_sezione, p_testo, p_versione, 'app', null, true);
end $$;

create or replace function public.mcp_scheda_nota(p_chiave text, p_id uuid, p_testo text, p_sezione text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_uid uuid; v_r jsonb;
begin
  v_a := public.mcp_chiave_apri(p_chiave);
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;
  v_r := public.sch_nota_per(v_uid, p_id, p_testo, p_sezione, 'chiave', null, public.mcp_permesso(v_uid, null, p_chiave, 'aggiunte'));
  perform public.mcp_peso_chiave(p_chiave, 1);
  return v_r;
end $$;

create or replace function public.mcp_utente_scheda_nota(p_id uuid, p_testo text, p_sezione text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_uid uuid; v_r jsonb; v_client text := (select auth.jwt()) ->> 'client_id';
begin
  v_a := public.mcp_utente_apri();
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;
  v_r := public.sch_nota_per(v_uid, p_id, p_testo, p_sezione, 'mcp', v_client, public.mcp_permesso(v_uid, v_client, null, 'aggiunte'));
  perform public.mcp_peso_utente(v_uid, 1);
  return v_r;
end $$;

create or replace function public.scheda_nota(p_id uuid, p_testo text, p_sezione text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app();
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  return public.sch_nota_per(v_uid, p_id, p_testo, p_sezione, 'app', null, true);
end $$;

create or replace function public.mcp_scheda_cronologia(p_chiave text, p_id uuid, p_sezione text default null, p_quante integer default 20)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_uid uuid; v_r jsonb;
begin
  v_a := public.mcp_chiave_apri(p_chiave);
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;
  v_r := public.sch_cronologia_per(v_uid, p_id, p_sezione, p_quante);

  return v_r;
end $$;

create or replace function public.mcp_utente_scheda_cronologia(p_id uuid, p_sezione text default null, p_quante integer default 20)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_uid uuid; v_r jsonb; v_client text := (select auth.jwt()) ->> 'client_id';
begin
  v_a := public.mcp_utente_apri();
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;
  v_r := public.sch_cronologia_per(v_uid, p_id, p_sezione, p_quante);

  return v_r;
end $$;

create or replace function public.scheda_cronologia(p_id uuid, p_sezione text default null, p_quante integer default 20)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app();
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  return public.sch_cronologia_per(v_uid, p_id, p_sezione, p_quante);
end $$;

create or replace function public.mcp_scheda_ripristina(p_chiave text, p_id uuid, p_revisione integer, p_sezione text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_uid uuid; v_r jsonb;
begin
  v_a := public.mcp_chiave_apri(p_chiave);
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;
  v_r := public.sch_ripristina_per(v_uid, p_id, p_revisione, p_sezione, 'chiave', null, public.mcp_permesso(v_uid, null, p_chiave, 'scrittura'));
  perform public.mcp_peso_chiave(p_chiave, 1);
  return v_r;
end $$;

create or replace function public.mcp_utente_scheda_ripristina(p_id uuid, p_revisione integer, p_sezione text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_uid uuid; v_r jsonb; v_client text := (select auth.jwt()) ->> 'client_id';
begin
  v_a := public.mcp_utente_apri();
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;
  v_r := public.sch_ripristina_per(v_uid, p_id, p_revisione, p_sezione, 'mcp', v_client, public.mcp_permesso(v_uid, v_client, null, 'scrittura'));
  perform public.mcp_peso_utente(v_uid, 1);
  return v_r;
end $$;

create or replace function public.scheda_ripristina(p_id uuid, p_revisione integer, p_sezione text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app();
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  return public.sch_ripristina_per(v_uid, p_id, p_revisione, p_sezione, 'app', null, true);
end $$;

create or replace function public.mcp_scheda_cerca(p_chiave text, p_parole text, p_quante integer default 10)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_uid uuid; v_r jsonb;
begin
  v_a := public.mcp_chiave_apri(p_chiave);
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;
  v_r := public.sch_cerca_per(v_uid, p_parole, p_quante);

  return v_r;
end $$;

create or replace function public.mcp_utente_scheda_cerca(p_parole text, p_quante integer default 10)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_uid uuid; v_r jsonb; v_client text := (select auth.jwt()) ->> 'client_id';
begin
  v_a := public.mcp_utente_apri();
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;
  v_r := public.sch_cerca_per(v_uid, p_parole, p_quante);

  return v_r;
end $$;

create or replace function public.scheda_cerca(p_parole text, p_quante integer default 10)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app();
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  return public.sch_cerca_per(v_uid, p_parole, p_quante);
end $$;

create or replace function public.scheda_apri(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app();
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if not public.sch_assicura(v_uid, p_id) then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- ═══════════════════════════════════════════════ 7. permessi delle funzioni, funzione per funzione
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sg from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and (p.proname like 'sch\_%' or p.proname in ('mcp_permesso', 'mcp_uid_app', 'mcp_peso_chiave', 'mcp_peso_utente')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sg);
    execute format('grant execute on function %s to service_role', f.sg);
  end loop;
end $$;
revoke all on function public.mcp_scheda_leggi(text, uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.mcp_scheda_leggi(text, uuid, text, boolean) to anon, authenticated, service_role;   -- con la chiave `spk_`
revoke all on function public.mcp_utente_scheda_leggi(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.mcp_utente_scheda_leggi(uuid, text, boolean) to authenticated, service_role;   -- il cancello (0104) la lascia ai soli token con client_id
revoke all on function public.scheda_leggi(uuid, text) from public, anon, authenticated;
grant execute on function public.scheda_leggi(uuid, text) to authenticated, service_role;   -- app: sessione normale, i token OAuth sono respinti nel corpo
revoke all on function public.mcp_scheda_aggiorna(text, uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.mcp_scheda_aggiorna(text, uuid, text, text, integer) to anon, authenticated, service_role;   -- con la chiave `spk_`
revoke all on function public.mcp_utente_scheda_aggiorna(uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.mcp_utente_scheda_aggiorna(uuid, text, text, integer) to authenticated, service_role;   -- il cancello (0104) la lascia ai soli token con client_id
revoke all on function public.scheda_aggiorna(uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.scheda_aggiorna(uuid, text, text, integer) to authenticated, service_role;   -- app: sessione normale, i token OAuth sono respinti nel corpo
revoke all on function public.mcp_scheda_nota(text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.mcp_scheda_nota(text, uuid, text, text) to anon, authenticated, service_role;   -- con la chiave `spk_`
revoke all on function public.mcp_utente_scheda_nota(uuid, text, text) from public, anon, authenticated;
grant execute on function public.mcp_utente_scheda_nota(uuid, text, text) to authenticated, service_role;   -- il cancello (0104) la lascia ai soli token con client_id
revoke all on function public.scheda_nota(uuid, text, text) from public, anon, authenticated;
grant execute on function public.scheda_nota(uuid, text, text) to authenticated, service_role;   -- app: sessione normale, i token OAuth sono respinti nel corpo
revoke all on function public.mcp_scheda_cronologia(text, uuid, text, integer) from public, anon, authenticated;
grant execute on function public.mcp_scheda_cronologia(text, uuid, text, integer) to anon, authenticated, service_role;   -- con la chiave `spk_`
revoke all on function public.mcp_utente_scheda_cronologia(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.mcp_utente_scheda_cronologia(uuid, text, integer) to authenticated, service_role;   -- il cancello (0104) la lascia ai soli token con client_id
revoke all on function public.scheda_cronologia(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.scheda_cronologia(uuid, text, integer) to authenticated, service_role;   -- app: sessione normale, i token OAuth sono respinti nel corpo
revoke all on function public.mcp_scheda_ripristina(text, uuid, integer, text) from public, anon, authenticated;
grant execute on function public.mcp_scheda_ripristina(text, uuid, integer, text) to anon, authenticated, service_role;   -- con la chiave `spk_`
revoke all on function public.mcp_utente_scheda_ripristina(uuid, integer, text) from public, anon, authenticated;
grant execute on function public.mcp_utente_scheda_ripristina(uuid, integer, text) to authenticated, service_role;   -- il cancello (0104) la lascia ai soli token con client_id
revoke all on function public.scheda_ripristina(uuid, integer, text) from public, anon, authenticated;
grant execute on function public.scheda_ripristina(uuid, integer, text) to authenticated, service_role;   -- app: sessione normale, i token OAuth sono respinti nel corpo
revoke all on function public.mcp_scheda_cerca(text, text, integer) from public, anon, authenticated;
grant execute on function public.mcp_scheda_cerca(text, text, integer) to anon, authenticated, service_role;   -- con la chiave `spk_`
revoke all on function public.mcp_utente_scheda_cerca(text, integer) from public, anon, authenticated;
grant execute on function public.mcp_utente_scheda_cerca(text, integer) to authenticated, service_role;   -- il cancello (0104) la lascia ai soli token con client_id
revoke all on function public.scheda_cerca(text, integer) from public, anon, authenticated;
grant execute on function public.scheda_cerca(text, integer) to authenticated, service_role;   -- app: sessione normale, i token OAuth sono respinti nel corpo
revoke all on function public.scheda_apri(uuid) from public, anon, authenticated;
grant execute on function public.scheda_apri(uuid) to authenticated, service_role;
revoke all on function public.mcp_permessi_imposta(text, boolean, boolean) from public, anon, authenticated;
grant execute on function public.mcp_permessi_imposta(text, boolean, boolean) to authenticated, service_role;
revoke all on function public.mcp_permessi_mie() from public, anon, authenticated;
grant execute on function public.mcp_permessi_mie() to authenticated, service_role;
revoke all on function public.mcp_chiave_permessi_imposta(uuid, boolean, boolean) from public, anon, authenticated;
grant execute on function public.mcp_chiave_permessi_imposta(uuid, boolean, boolean) to authenticated, service_role;
revoke all on function public.mcp_chiave_crea(text, boolean, boolean) from public, anon, authenticated;
grant execute on function public.mcp_chiave_crea(text, boolean, boolean) to authenticated, service_role;
revoke all on function public.mcp_chiavi_mie() from public, anon, authenticated;
grant execute on function public.mcp_chiavi_mie() to authenticated, service_role;

-- ═══════════════════════════════════════════════ 8. il cancello dei token OAuth: si AGGIUNGONO le sei voci all'elenco che c'è
do $$
declare v text[]; x text;
begin
  v := sicurezza.oauth_ammessi();
  foreach x in array array['POST /rpc/mcp_utente_scheda_leggi','POST /rpc/mcp_utente_scheda_aggiorna','POST /rpc/mcp_utente_scheda_nota',
                           'POST /rpc/mcp_utente_scheda_cronologia','POST /rpc/mcp_utente_scheda_ripristina','POST /rpc/mcp_utente_scheda_cerca'] loop
    if not (x = any (v)) then v := v || x; end if;
  end loop;
  execute format('create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable set search_path = '''' as $q$ select %L::text[] $q$', v);
end $$;

-- la pulizia degli account «solo biglietteria» guarda anche le tabelle nuove
create or replace function public.bgl_account_solo_biglietteria(p_uid uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.bgl_pubblico where user_id = p_uid)
     and not exists (select 1 from public.stageplot_projects where user_id = p_uid)
     and not exists (select 1 from public.stageplot_contacts where user_id = p_uid)
     and not exists (select 1 from public.bgl_organizzatori where user_id = p_uid)
     and not exists (select 1 from public.bgl_eventi where user_id = p_uid)
     and not exists (select 1 from public.orc_profiles where id = p_uid)
     and not exists (select 1 from public.orc_memberships where user_id = p_uid)
     and not exists (select 1 from public.orc_musician_profiles where user_id = p_uid)
     -- e nessun altro dato che la cancellazione dell'account porterebbe via con sé (on delete cascade) o
     -- staccherebbe da lui: richieste, consensi, file, musicisti, reparti, consulenze. Meglio un «scrivici» in più
     -- che un dato di lavoro perso per una pulizia automatica.
     and not exists (select 1 from public.sp_requests where user_id = p_uid)
     and not exists (select 1 from public.orc_client_requests where user_id = p_uid)
     and not exists (select 1 from public.orc_consents where user_id = p_uid)
     and not exists (select 1 from public.orc_files where owner_user_id = p_uid)
     and not exists (select 1 from public.orc_musicians where user_id = p_uid)
     and not exists (select 1 from public.stageplot_dept_assign where user_id = p_uid)
     and not exists (select 1 from public.stageplot_item_contacts where user_id = p_uid)
     and not exists (select 1 from public.consultation_requests where user_id = p_uid)
     -- revisione T23: una segnalazione dall'editor (feedback, on delete set null) terrebbe l'email in chiaro staccata
     -- dall'account; e le colonne «creato da» di Orchestre. Un test controlla che ogni riferimento ad auth.users sia qui.
     and not exists (select 1 from public.feedback where user_id = p_uid)
     and not exists (select 1 from public.sp_request_versions where reopened_by = p_uid)
     and not exists (select 1 from public.orc_organizations where created_by = p_uid)
     and not exists (select 1 from public.orc_musicians where created_by = p_uid)
     and not exists (select 1 from public.orc_musician_exclusions where created_by = p_uid)
     and not exists (select 1 from public.orc_productions where created_by = p_uid)
     and not exists (select 1 from public.orc_matching_rulesets where created_by = p_uid)
     and not exists (select 1 from public.orc_matching_runs where ran_by = p_uid)
     and not exists (select 1 from public.orc_invitations where created_by = p_uid)
     and not exists (select 1 from public.orc_performance_feedback where author_id = p_uid)
     and not exists (select 1 from public.orc_evaluations where author_id = p_uid)
     and not exists (select 1 from public.orc_musician_invites where claimed_by = p_uid)
     and not exists (select 1 from public.prg_programmi where user_id = p_uid)
     and not exists (select 1 from public.orc_condition_versions where changed_by = p_uid)
     and not exists (select 1 from public.inv_inventari where user_id = p_uid)
     and not exists (select 1 from public.pro_profili where user_id = p_uid)
     -- server MCP (0101): chi è abilitato o ha una chiave non è «solo biglietteria»
     and not exists (select 1 from public.mcp_abilitati where user_id = p_uid)
     and not exists (select 1 from public.mcp_chiavi where user_id = p_uid)
     -- server MCP, token OAuth (0104): i conteggi di frequenza dell'account
     and not exists (select 1 from public.mcp_uso_utente where user_id = p_uid)
     -- U4 (0112): l'elenco di blocco del connettore (un account bloccato non è «solo biglietteria»)
     and not exists (select 1 from public.mcp_bloccati where user_id = p_uid)
     -- scheda evento (0116) e permessi per app collegata
     and not exists (select 1 from public.stageplot_schede where user_id = p_uid)
     and not exists (select 1 from public.stageplot_scheda_sezioni where user_id = p_uid)
     and not exists (select 1 from public.stageplot_scheda_storico where user_id = p_uid)
     and not exists (select 1 from public.mcp_permessi where user_id = p_uid)
$$;

-- ═══════════════════════════════════════════════ 9. riempimento iniziale: tutti i progetti non nel Cestino (la regia lo lancia dopo un backup fermo, con `db push`)
do $$
declare r record; n integer := 0; t integer := 0; k integer := 0;
begin
  for r in select p.id from public.stageplot_projects p where p.deleted_at is null loop
    t := t + 1;
    begin
      if public.sch_riempi(r.id) then n := n + 1; end if;
    exception when others then k := k + 1;
    end;
  end loop;
  raise notice 'schede evento: % progetti, % con scheda, % saltati', t, n, k;
end $$;
