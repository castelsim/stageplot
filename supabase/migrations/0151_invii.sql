-- 0151 — Chi ha quale versione (lotto 7b, 28/12/2026). Specifica: analisi/2026-12-27_INVII/PROGETTO.md §§ 3, 4, 6, 8 (approvata).
-- L'utente annota a chi ha mandato un foglio; l'app tiene una copia ridotta del palco di quel momento (l'«impronta») per dire cosa è cambiato. Niente invii automatici,
-- niente MCP (lotto 7c). Il documento del progetto NON si tocca mai.
--
--  1. `stageplot_impronte`: copia ridotta del palco (elenco CHIUSO di campi, nessuna etichetta: nessun nome di musicista). `stageplot_invii`: la riga «a chi».
--     Solo il proprietario legge; nessuna scrittura dall'API; `on delete cascade` sul progetto e sull'account.
--  2. Porte dell'app (sessione normale: i token OAuth li respinge il cancello `oauth_ammessi`, e le funzioni stesse): invii_stato, invii_leggi, invii_copia, invii_impronta, invii_segna,
--     invii_cambia, invii_togli. Errori come codici, mai col testo scritto dall'utente (il nome del destinatario è un dato personale).
--  3. Nome e nota senza telefoni né email (come l'organico, 0125). «finché non togli la riga»: togliendo l'ultima riga che usa un'impronta, se ne va anche l'impronta.
--     Le impronte mai collegate a una riga si cancellano dopo 30 giorni (a ogni nuova impronta e in `stageplot_purge_expired`).
--  4. INTERRUTTORE `invii` in `mcp_impostazioni`: 0 = spento, DI SERIE; 1 = acceso. Spento: le porte rispondono `invii_spenti`; restano solo leggere e togliere le proprie righe.
--  5. `bgl_account_solo_biglietteria` e `stageplot_purge_expired` partono dalle definizioni della 0146 e aggiungono le tabelle nuove.
--
-- ACCENSIONE (con la frase di privacy online, approvata da Simone il 27/12):  update public.mcp_impostazioni set valore = 1 where chiave = 'invii';
-- RITORNO INDIETRO (le righe restano, il documento non è mai toccato):        update public.mcp_impostazioni set valore = 0 where chiave = 'invii';
-- Ritorno completo (solo se la regia lo decide): rimettere bgl_account_solo_biglietteria e stageplot_purge_expired della 0146, poi
--   drop function public.invii_stato(), public.invii_copia(uuid,uuid), public.invii_leggi(uuid), public.invii_impronta(uuid,text,integer,jsonb,timestamptz), public.invii_segna(uuid,uuid,text,text,text,text),
--     public.invii_cambia(uuid,jsonb), public.invii_togli(uuid), public.invii_pota(), public.invii_attivo(), public.invii_impronta_norm(jsonb), public.invii_apri(uuid);
--   drop table public.stageplot_invii, public.stageplot_impronte;  delete from public.mcp_impostazioni where chiave = 'invii';
set lock_timeout = '5s';

-- ═══════════════════════════════════════════════ 1. tabelle
create table if not exists public.stageplot_impronte (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.stageplot_projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  documento text not null default 'stageplot' check (documento in ('stageplot')),
  scena text not null check (scena ~ '^[A-Za-z0-9_-]{1,64}$'),
  versione integer check (versione between 1 and 999),
  esportata_il timestamptz not null default now(),
  dati jsonb not null check (jsonb_typeof(dati) = 'object' and pg_column_size(dati) <= 400000),
  impronta text not null check (impronta ~ '^[0-9a-f]{64}$')
);
create index if not exists stageplot_impronte_scena on public.stageplot_impronte (project_id, scena, esportata_il desc);
create index if not exists stageplot_impronte_utente on public.stageplot_impronte (user_id);

create table if not exists public.stageplot_invii (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.stageplot_projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  a text not null check (char_length(a) between 1 and 60),
  ruolo text not null default 'service' check (ruolo in ('service', 'teatro', 'musicisti', 'direttore', 'altro')),
  documento text not null default 'stageplot' check (documento in ('stageplot')),
  scena text not null check (scena ~ '^[A-Za-z0-9_-]{1,64}$'),
  versione integer check (versione between 1 and 999),
  impronta_id uuid not null references public.stageplot_impronte(id) on delete cascade,
  pdf_del timestamptz not null,
  mandato_il timestamptz not null default now(),
  canale text check (canale in ('mail', 'whatsapp', 'mano', 'link')),
  nota text check (char_length(nota) <= 200),
  ricevuto_il timestamptz,
  esito text check (esito in ('gia_detto', 'non_serve')),
  esito_il timestamptz,
  esito_dati jsonb check (esito_dati is null or (jsonb_typeof(esito_dati) = 'object' and pg_column_size(esito_dati) <= 20000))
);
create index if not exists stageplot_invii_progetto on public.stageplot_invii (project_id, mandato_il desc);
create index if not exists stageplot_invii_utente on public.stageplot_invii (user_id);
create index if not exists stageplot_invii_impronta on public.stageplot_invii (impronta_id);

alter table public.stageplot_impronte enable row level security;
alter table public.stageplot_invii enable row level security;
revoke all on table public.stageplot_impronte, public.stageplot_invii from public, anon, authenticated;
grant select on table public.stageplot_impronte, public.stageplot_invii to authenticated;   -- nessuna scrittura dall'API: scrivono le funzioni
drop policy if exists "impronte: lettura del proprietario" on public.stageplot_impronte;
create policy "impronte: lettura del proprietario" on public.stageplot_impronte for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "invii: lettura del proprietario" on public.stageplot_invii;
create policy "invii: lettura del proprietario" on public.stageplot_invii for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists o3_oauth_nega on public.stageplot_impronte;
create policy o3_oauth_nega on public.stageplot_impronte as restrictive for all to authenticated
  using (not coalesce((select auth.jwt()) ? 'client_id', false)) with check (not coalesce((select auth.jwt()) ? 'client_id', false));
drop policy if exists o3_oauth_nega on public.stageplot_invii;
create policy o3_oauth_nega on public.stageplot_invii as restrictive for all to authenticated
  using (not coalesce((select auth.jwt()) ? 'client_id', false)) with check (not coalesce((select auth.jwt()) ? 'client_id', false));

-- ═══════════════════════════════════════════════ 2. interruttore e attrezzi
insert into public.mcp_impostazioni (chiave, valore) values ('invii', 0) on conflict (chiave) do nothing;

create or replace function public.invii_attivo()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select i.valore from public.mcp_impostazioni i where i.chiave = 'invii'), 0) = 1
$$;

-- l'elenco chiuso dell'impronta: {v, pal, el, ped, n, can?, mix?, mic?, items}. Qualunque altra chiave = rifiuto. Null = non valida.
create or replace function public.invii_impronta_norm(p jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare r record; x record; k text;
begin
  if jsonb_typeof(p) is distinct from 'object' or pg_column_size(p) > 400000 then return null; end if;
  for k in select jsonb_object_keys(p) loop
    if k not in ('v', 'pal', 'el', 'ped', 'n', 'can', 'mix', 'mic', 'items') then return null; end if;
  end loop;
  if (p -> 'v') is distinct from to_jsonb(1) then return null; end if;
  if jsonb_typeof(p -> 'pal') is distinct from 'array' or jsonb_array_length(p -> 'pal') <> 2
     or exists (select 1 from jsonb_array_elements(p -> 'pal') z(v) where jsonb_typeof(z.v) <> 'number') then return null; end if;
  -- mappe di soli numeri, con chiavi da catalogo (tipo di elemento, misura di pedana, conteggio, modello di microfono)
  for r in select * from (values ('el', '^[A-Za-z0-9_-]{1,40}$'), ('ped', '^[0-9]{1,5}x[0-9]{1,5}x[0-9.]{1,6}(a[0-9]{1,5})?$'),
                                 ('n', '^(mus|sed|pol|sg|leg|ld)$'), ('mic', '^[A-Za-z0-9 ./+()-]{1,40}$')) t(campo, forma) loop
    if p ? r.campo then
      if jsonb_typeof(p -> r.campo) is distinct from 'object' then return null; end if;
      for x in select z.key, z.value from jsonb_each(p -> r.campo) z loop
        if x.key !~ r.forma or jsonb_typeof(x.value) <> 'number' then return null; end if;
      end loop;
    end if;
  end loop;
  if not (p ? 'el') or not (p ? 'ped') or not (p ? 'n') then return null; end if;
  for k in select unnest(array['can', 'mix']) loop
    if p ? k and jsonb_typeof(p -> k) <> 'number' then return null; end if;
  end loop;
  -- elementi: solo identificativo, tipo, posizione e misure
  if jsonb_typeof(p -> 'items') is distinct from 'array' or jsonb_array_length(p -> 'items') > 1500 then return null; end if;
  for r in select z.v from jsonb_array_elements(p -> 'items') z(v) loop
    if jsonb_typeof(r.v) <> 'object' then return null; end if;
    for x in select z.key, z.value from jsonb_each(r.v) z loop
      if x.key in ('i', 't') then
        if jsonb_typeof(x.value) <> 'string' or (x.value #>> '{}') !~ '^[A-Za-z0-9_-]{1,40}$' then return null; end if;
      elsif x.key not in ('x', 'y', 'w', 'd', 'h') or jsonb_typeof(x.value) <> 'number' then return null;
      end if;
    end loop;
  end loop;
  return p;
end $$;

-- le impronte mai collegate a una riga, più vecchie di 30 giorni
create or replace function public.invii_pota()
returns integer language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  delete from public.stageplot_impronte m
   where m.esportata_il < now() - interval '30 days' and not exists (select 1 from public.stageplot_invii i where i.impronta_id = m.id);
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public.invii_pota() from public, anon, authenticated;
grant execute on function public.invii_pota() to service_role;

-- chi chiama, l'interruttore e il progetto: null = si può andare avanti, altrimenti il codice dell'errore
create or replace function public.invii_apri(p_id uuid)
returns text language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then return 'non_autenticato'; end if;
  if coalesce((select auth.jwt()) ? 'client_id', false) then return 'solo_app'; end if;
  if not public.invii_attivo() then return 'invii_spenti'; end if;
  if not exists (select 1 from public.stageplot_projects p where p.id = p_id and p.user_id = v_uid and p.deleted_at is null) then return 'non_trovato'; end if;
  return null;
end $$;
revoke all on function public.invii_apri(uuid) from public, anon, authenticated;
grant execute on function public.invii_apri(uuid) to service_role;
revoke all on function public.invii_attivo() from public, anon, authenticated;
grant execute on function public.invii_attivo() to service_role;
revoke all on function public.invii_impronta_norm(jsonb) from public, anon, authenticated;
grant execute on function public.invii_impronta_norm(jsonb) to service_role;

-- ═══════════════════════════════════════════════ 3. porte dell'app
create or replace function public.invii_stato()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if coalesce((select auth.jwt()) ? 'client_id', false) then return jsonb_build_object('ok', false, 'errore', 'solo_app'); end if;
  -- `righe`: ha righe sue? Serve a funzione spenta, perché possa toglierle
  return jsonb_build_object('ok', true, 'attivo', public.invii_attivo(),
    'righe', exists (select 1 from public.stageplot_invii i where i.user_id = auth.uid()));
end $$;

-- le righe del progetto e, per ogni scena, quale è l'ultima impronta (per «segna un invio»). Le copie NON viaggiano qui: si leggono una alla volta (invii_copia)
create or replace function public.invii_leggi(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_e text := public.invii_apri(p_id); v_spento boolean := false;
begin
  -- a funzione spenta il proprietario legge ancora le sue righe: «finché non togli la riga» (privacy)
  if v_e = 'invii_spenti' and exists (select 1 from public.stageplot_projects p where p.id = p_id and p.user_id = auth.uid() and p.deleted_at is null) then v_spento := true;
  elsif v_e is not null then return jsonb_build_object('ok', false, 'errore', v_e); end if;
  return jsonb_build_object('ok', true, 'spento', v_spento,
    'righe', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'a', i.a, 'ruolo', i.ruolo, 'documento', i.documento, 'scena', i.scena, 'versione', i.versione,
        'impronta', i.impronta_id, 'pdf_del', i.pdf_del, 'mandato_il', i.mandato_il, 'canale', i.canale, 'nota', i.nota, 'ricevuto_il', i.ricevuto_il,
        'esito', i.esito, 'esito_il', i.esito_il, 'esito_dati', i.esito_dati) order by i.mandato_il, i.id)
      from public.stageplot_invii i where i.project_id = p_id), '[]'::jsonb),
    'ultime', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'scena', u.scena, 'versione', u.versione, 'esportata_il', u.esportata_il))
      from (select distinct on (m.scena) m.* from public.stageplot_impronte m where m.project_id = p_id order by m.scena, m.esportata_il desc) u), '[]'::jsonb));
end $$;

create or replace function public.invii_copia(p_id uuid, p_impronta uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_e text := public.invii_apri(p_id); v_d jsonb;
begin
  if v_e is not null then return jsonb_build_object('ok', false, 'errore', v_e); end if;
  select m.dati into v_d from public.stageplot_impronte m where m.id = p_impronta and m.project_id = p_id;
  if v_d is null then return jsonb_build_object('ok', false, 'errore', 'impronta_assente'); end if;
  return jsonb_build_object('ok', true, 'dati', v_d);
end $$;

-- un'impronta per esportazione. `p_quando` (facoltativo): l'ora dell'esportazione se l'app la sa (rimandarla dopo «Annulla» non la sposta), mai nel futuro né oltre 30 giorni fa.
create or replace function public.invii_impronta(p_id uuid, p_scena text, p_versione integer, p_dati jsonb, p_quando timestamptz default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_e text := public.invii_apri(p_id); v_uid uuid := auth.uid(); v_dati jsonb; v_h text; v_u public.stageplot_impronte%rowtype;
  v_q timestamptz := case when p_quando is not null and p_quando <= now() and p_quando > now() - interval '30 days' then p_quando else now() end; v_new uuid;
begin
  if v_e is not null then return jsonb_build_object('ok', false, 'errore', v_e); end if;
  v_dati := public.invii_impronta_norm(p_dati);
  if v_dati is null or p_scena is null or p_scena !~ '^[A-Za-z0-9_-]{1,64}$' or (p_versione is not null and p_versione not between 1 and 999) then
    return jsonb_build_object('ok', false, 'errore', 'dati_non_validi');
  end if;
  v_h := encode(sha256(convert_to(v_dati::text, 'utf8')), 'hex');
  perform public.invii_pota();
  perform pg_advisory_xact_lock(hashtextextended('invii:' || p_id::text, 0));
  select * into v_u from public.stageplot_impronte m where m.project_id = p_id and m.scena = p_scena order by m.esportata_il desc limit 1;
  if found and v_u.impronta = v_h and not exists (select 1 from public.stageplot_invii i where i.impronta_id = v_u.id) then
    update public.stageplot_impronte set esportata_il = v_q, versione = p_versione where id = v_u.id;
    return jsonb_build_object('ok', true, 'id', v_u.id, 'esportata_il', v_q);
  end if;
  -- tetto per progetto: si scartano le più vecchie non usate
  delete from public.stageplot_impronte m where m.id in (
    select x.id from public.stageplot_impronte x where x.project_id = p_id and not exists (select 1 from public.stageplot_invii i where i.impronta_id = x.id)
     order by x.esportata_il desc offset 40);
  -- il tetto si misura sul testo (compresso conterebbe un quarto). Il numero di copie è già limitato: le 200 righe più le 40 non usate
  if (select coalesce(sum(octet_length(m.dati::text)), 0) from public.stageplot_impronte m where m.project_id = p_id) >= 15000000 then return jsonb_build_object('ok', false, 'errore', 'troppe'); end if;
  insert into public.stageplot_impronte (project_id, user_id, scena, versione, esportata_il, dati, impronta)
    values (p_id, v_uid, p_scena, p_versione, v_q, v_dati, v_h) returning id into v_new;
  return jsonb_build_object('ok', true, 'id', v_new, 'esportata_il', v_q);
end $$;

create or replace function public.invii_segna(p_id uuid, p_impronta uuid, p_a text, p_ruolo text default 'service', p_canale text default null, p_nota text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_e text := public.invii_apri(p_id); v_uid uuid := auth.uid(); v_a text; v_n text; v_m public.stageplot_impronte%rowtype; v_new uuid;
begin
  if v_e is not null then return jsonb_build_object('ok', false, 'errore', v_e); end if;
  v_a := btrim(regexp_replace(regexp_replace(coalesce(p_a, ''), E'[\\x00-\\x1f\\x7f]+', ' ', 'g'), '\s+', ' ', 'g'));
  v_n := nullif(btrim(regexp_replace(regexp_replace(coalesce(p_nota, ''), E'[\\x00-\\x1f\\x7f]+', ' ', 'g'), '\s+', ' ', 'g')), '');
  if v_a = '' or char_length(v_a) > 60 or char_length(coalesce(v_n, '')) > 200
     or coalesce(p_ruolo, '') not in ('service', 'teatro', 'musicisti', 'direttore', 'altro')
     or (p_canale is not null and p_canale not in ('mail', 'whatsapp', 'mano', 'link')) then
    return jsonb_build_object('ok', false, 'errore', 'dati_non_validi');
  end if;
  if public.sp_ha_contatti(v_a) or public.sp_ha_contatti(v_n) then return jsonb_build_object('ok', false, 'errore', 'contatti'); end if;
  -- il blocco PRIMA di leggere la copia: un «togli» in corso non deve poterla cancellare sotto la riga nuova
  perform pg_advisory_xact_lock(hashtextextended('invii:' || p_id::text, 0));
  select * into v_m from public.stageplot_impronte m where m.id = p_impronta and m.project_id = p_id;
  if not found then return jsonb_build_object('ok', false, 'errore', 'impronta_assente'); end if;
  if (select count(*) from public.stageplot_invii i where i.project_id = p_id) >= 200 then return jsonb_build_object('ok', false, 'errore', 'troppe'); end if;
  insert into public.stageplot_invii (project_id, user_id, a, ruolo, documento, scena, versione, impronta_id, pdf_del, canale, nota)
    values (p_id, v_uid, v_a, p_ruolo, v_m.documento, v_m.scena, v_m.versione, v_m.id, v_m.esportata_il, p_canale, v_n) returning id into v_new;
  return jsonb_build_object('ok', true, 'id', v_new);
end $$;

-- cambi ammessi: ricevuto (vero/falso), nota, canale, ruolo, esito + esito_dati. `esito_dati`: {chiave:{v:testo, e:'gia'|'non', il:ora}}
create or replace function public.invii_cambia(p_riga uuid, p_campi jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_r public.stageplot_invii%rowtype; v_e text; k text; v_n text; x record;
begin
  select * into v_r from public.stageplot_invii where id = p_riga and user_id = auth.uid();
  if not found then
    v_e := case when auth.uid() is null then 'non_autenticato' else 'non_trovato' end;
    return jsonb_build_object('ok', false, 'errore', v_e);
  end if;
  v_e := public.invii_apri(v_r.project_id);
  if v_e is not null then return jsonb_build_object('ok', false, 'errore', v_e); end if;
  if jsonb_typeof(p_campi) is distinct from 'object' then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi'); end if;
  for k in select jsonb_object_keys(p_campi) loop
    if k not in ('ricevuto', 'nota', 'canale', 'ruolo', 'esito', 'esito_dati') then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi'); end if;
  end loop;
  if p_campi ? 'ricevuto' then
    if jsonb_typeof(p_campi -> 'ricevuto') <> 'boolean' then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi'); end if;
    v_r.ricevuto_il := case when (p_campi ->> 'ricevuto')::boolean then coalesce(v_r.ricevuto_il, now()) else null end;
  end if;
  if p_campi ? 'nota' then
    v_n := nullif(btrim(regexp_replace(regexp_replace(coalesce(p_campi ->> 'nota', ''), E'[\\x00-\\x1f\\x7f]+', ' ', 'g'), '\s+', ' ', 'g')), '');
    if char_length(coalesce(v_n, '')) > 200 then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi'); end if;
    if public.sp_ha_contatti(v_n) then return jsonb_build_object('ok', false, 'errore', 'contatti'); end if;
    v_r.nota := v_n;
  end if;
  if p_campi ? 'canale' then
    if (p_campi ->> 'canale') is not null and (p_campi ->> 'canale') not in ('mail', 'whatsapp', 'mano', 'link') then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi'); end if;
    v_r.canale := p_campi ->> 'canale';
  end if;
  if p_campi ? 'ruolo' then
    if coalesce(p_campi ->> 'ruolo', '') not in ('service', 'teatro', 'musicisti', 'direttore', 'altro') then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi'); end if;
    v_r.ruolo := p_campi ->> 'ruolo';
  end if;
  if p_campi ? 'esito' then
    if (p_campi ->> 'esito') is not null and (p_campi ->> 'esito') not in ('gia_detto', 'non_serve') then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi'); end if;
    v_r.esito := p_campi ->> 'esito';
    v_r.esito_il := case when v_r.esito is null then null else now() end;
  end if;
  if p_campi ? 'esito_dati' then
    if jsonb_typeof(p_campi -> 'esito_dati') = 'null' then v_r.esito_dati := null;
    else
      if jsonb_typeof(p_campi -> 'esito_dati') <> 'object' or (select count(*) from jsonb_object_keys(p_campi -> 'esito_dati')) > 100 then
        return jsonb_build_object('ok', false, 'errore', 'dati_non_validi'); end if;
      for x in select z.key, z.value from jsonb_each(p_campi -> 'esito_dati') z loop
        -- chiavi e valori sono conteggi e nomi di catalogo, mai testo dell'utente
        if x.key !~ '^[A-Za-z0-9 ._:/+()|-]{1,80}$' or jsonb_typeof(x.value) <> 'object'
           or exists (select 1 from jsonb_object_keys(x.value) q where q not in ('v', 'e', 'il'))
           or coalesce(x.value ->> 'e', '') not in ('gia', 'non')
           or coalesce(x.value ->> 'v', '') !~ '^[0-9.x|]{1,40}$'
           or coalesce(x.value ->> 'il', '') !~ '^[0-9T:.Z+-]{1,30}$' then
          return jsonb_build_object('ok', false, 'errore', 'dati_non_validi'); end if;
      end loop;
      v_r.esito_dati := p_campi -> 'esito_dati';
    end if;
  end if;
  update public.stageplot_invii set ricevuto_il = v_r.ricevuto_il, nota = v_r.nota, canale = v_r.canale, ruolo = v_r.ruolo,
         esito = v_r.esito, esito_il = v_r.esito_il, esito_dati = v_r.esito_dati where id = v_r.id;
  return jsonb_build_object('ok', true);
end $$;

-- «finché non togli la riga»: se nessun'altra riga usa quella copia del palco, se ne va anche la copia
create or replace function public.invii_togli(p_riga uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_r public.stageplot_invii%rowtype; v_e text;
begin
  select * into v_r from public.stageplot_invii where id = p_riga and user_id = auth.uid();
  if not found then
    v_e := case when auth.uid() is null then 'non_autenticato' else 'non_trovato' end;
    return jsonb_build_object('ok', false, 'errore', v_e);
  end if;
  -- togliere si può sempre, anche a funzione spenta; ai token OAuth no
  if coalesce((select auth.jwt()) ? 'client_id', false) then return jsonb_build_object('ok', false, 'errore', 'solo_app'); end if;
  perform pg_advisory_xact_lock(hashtextextended('invii:' || v_r.project_id::text, 0));
  delete from public.stageplot_invii where id = v_r.id;
  delete from public.stageplot_impronte m where m.id = v_r.impronta_id and not exists (select 1 from public.stageplot_invii i where i.impronta_id = m.id);
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.invii_stato(), public.invii_copia(uuid, uuid), public.invii_leggi(uuid), public.invii_impronta(uuid, text, integer, jsonb, timestamptz),
  public.invii_segna(uuid, uuid, text, text, text, text), public.invii_cambia(uuid, jsonb), public.invii_togli(uuid) from public, anon;
grant execute on function public.invii_stato(), public.invii_copia(uuid, uuid), public.invii_leggi(uuid), public.invii_impronta(uuid, text, integer, jsonb, timestamptz),
  public.invii_segna(uuid, uuid, text, text, text, text), public.invii_cambia(uuid, jsonb), public.invii_togli(uuid) to authenticated, service_role;


-- ═══════════════════════════════════════════════ 4. pulizie condivise (dalla 0146, con le tabelle nuove)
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
     -- spazi dedicati
     and not exists (select 1 from public.stageplot_spazi where user_id = p_uid)
     -- cronologia del palco (0127)
     and not exists (select 1 from public.stageplot_palco_storico where user_id = p_uid)
     -- E2a (0146): i conteggi di frequenza delle scritture del palco
     and not exists (select 1 from public.mcp_palco_uso where user_id = p_uid)
     -- chi ha quale versione (0151)
     and not exists (select 1 from public.stageplot_impronte where user_id = p_uid)
     and not exists (select 1 from public.stageplot_invii where user_id = p_uid)
$$;

create or replace function public.stageplot_purge_expired()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare a int; f int; l int; bp int; bi int; bt int; pp int := 0; fs int := 0; ss int := 0; g int; pu int := 0; im int := 0;
begin
  delete from public.analytics_events  where created_at   < now() - interval '30 days';
  get diagnostics a = row_count;
  delete from public.feedback_throttle where window_start < now() - interval '7 days';
  get diagnostics f = row_count;
  delete from public.landing_throttle  where window_start < now() - interval '7 days';
  get diagnostics l = row_count;
  update public.bgl_prenotazioni p
     set nome = null, cognome = null, email = null, email_norm = null, token_hash = null, ip_hash = null,
         anonimizzata_il = now()
    from public.bgl_eventi e
   where p.evento_id = e.id and p.anonimizzata_il is null and e.inizio < now() - interval '30 days';
  get diagnostics bp = row_count;
  update public.bgl_prenotazioni p set ip_hash = null
    from public.bgl_eventi e
   where p.evento_id = e.id and p.ip_hash is not null and e.inizio < now() - interval '1 day';
  get diagnostics bi = row_count;
  delete from public.bgl_throttle where window_start < now() - interval '7 days';
  get diagnostics bt = row_count;
  begin pp := public.palco_storico_pota(); exception when others then pp := -1; end;
  -- segnalazioni: la riga resta (testo, stato, risposta), l'istantanea del progetto e il contesto tecnico no. SPENTA di serie (valore 0): la accende Simone.
  -- Le segnalazioni «elemento» (hint) portano l'elemento in revisione in `tech_context`: non si toccano.
  begin
    select coalesce((select i.valore from public.mcp_impostazioni i where i.chiave = 'feedback_snapshot_giorni'), 0) into g;
    if g > 0 then
      update public.feedback fb set project_snapshot = null, tech_context = '{}'::jsonb
       where fb.created_at < now() - make_interval(days => g) and coalesce(fb.hint, '') <> 'elemento'
         and (fb.project_snapshot is not null or fb.tech_context <> '{}'::jsonb);
      get diagnostics fs = row_count;
    end if;
  exception when others then fs := -1; end;
  -- storico della scheda e degli spazi: ultime 200 revisioni per progetto e sezione
  begin
    delete from public.stageplot_scheda_storico h
     where h.id in (select r.id from (select s.id, row_number() over (partition by s.project_id, s.sezione order by s.id desc) as rn
                                        from public.stageplot_scheda_storico s) r where r.rn > 200);
    get diagnostics ss = row_count;
  exception when others then ss := -1; end;
  -- E2a (0146): i conteggi delle scritture del palco oltre i 2 giorni
  begin
    delete from public.mcp_palco_uso u where u.minuto < now() - interval '2 days';
    get diagnostics pu = row_count;
  exception when others then pu := -1; end;
  -- chi ha quale versione (0151): copie del palco mai collegate a un invio, oltre 30 giorni
  begin im := public.invii_pota(); exception when others then im := -1; end;
  return jsonb_build_object('analytics_events', a, 'feedback_throttle', f, 'landing_throttle', l,
    'bgl_anonimizzate', bp, 'bgl_impronte', bi, 'bgl_throttle', bt, 'palco_storico_potati', pp,
    'feedback_istantanee_tolte', fs, 'scheda_storico_potato', ss, 'palco_uso_tolto', pu, 'impronte_tolte', im);
end;
$$;
revoke all on function public.stageplot_purge_expired() from public, anon, authenticated;
grant execute on function public.stageplot_purge_expired() to service_role;
