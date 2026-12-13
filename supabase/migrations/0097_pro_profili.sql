-- 0097 — «Professionisti in zona», lotto 1 (2/2): schede, configurazione, stato.
--
-- Cosa c'è: `pro_profili` (la scheda di chi ha scelto di «Mettiti in elenco»), `pro_config` (una riga: la ricerca è aperta? chi la
-- vede in anteprima), `pro_stato()`. Niente ricerca (lotto 3), niente richieste di contatto (lotto 4), niente interfaccia (lotto 2).
--
-- Chi legge e scrive: SOLO il proprietario della scheda (auth.uid() = user_id), con un account. L'anonimo non ha nessun permesso.
-- `user_id` e `scheda_id` non si possono cambiare né inserire a mano (permessi per colonna): `scheda_id` è l'identificativo
-- casuale che in futuro esce dalla ricerca al posto dell'account.
-- Consenso: la scheda esiste solo con le due dichiarazioni (maggiorenne = vero; versione e data del consenso).
-- Cancellare l'account porta via la scheda (on delete cascade); la pulizia automatica delle utenze «solo biglietteria»
-- (bgl_account_solo_biglietteria) la considera dato di lavoro: chi ha una scheda non viene ripulito.
-- Prova: `orchestre/test/rls-pro.test.mjs` (con Supabase locale).
--
-- Elenchi chiusi (stessi codici di `professionisti/src/ruoli.js`, lotto 2): ruoli (12) e generi del DJ (10). Un ruolo nuovo =
-- migrazione che allarga il vincolo.
-- Idempotente.

-- un elemento solo una volta per elenco (un CHECK non ammette sottoselect: serve una funzione)
create or replace function public.pro_elenco_unico(a text[])
returns boolean language sql immutable set search_path = public, pg_temp as $$
  select cardinality(a) = (select count(distinct x) from unnest(a) x)
$$;
revoke all on function public.pro_elenco_unico(text[]) from public, anon;
grant execute on function public.pro_elenco_unico(text[]) to authenticated;
grant execute on function public.pro_elenco_unico(text[]) to service_role;

create table if not exists public.pro_profili (
  user_id          uuid primary key references auth.users(id) on delete cascade,
  scheda_id        uuid not null unique default gen_random_uuid(),
  nome_mostrato    text not null,
  ruoli            text[] not null,
  strumenti        text[] not null default '{}',
  generi           text[] not null default '{}',
  descrizione      text not null default '',
  comune_istat     text not null references public.geo_comuni(istat),
  raggio_km        integer,
  link             text,
  in_pausa         boolean not null default false,
  maggiorenne      boolean not null,
  consenso_versione text not null,
  consenso_il      timestamptz not null default now(),
  creato_il        timestamptz not null default now(),
  aggiornato_il    timestamptz not null default now(),
  constraint pro_nome_chk   check (btrim(nome_mostrato) = nome_mostrato and char_length(nome_mostrato) between 2 and 60
    and nome_mostrato !~ '[^[:space:]@]+@[^[:space:]@]+'
    and nome_mostrato !~ '[0-9]([[:space:]./()+-]*[0-9]){6,}'),
  constraint pro_ruoli_chk  check (cardinality(ruoli) between 1 and 3
    and ruoli <@ array['fonico_sala','fonico_palco','luci','video','backliner','stage_manager','dir_produzione','rigger','aiuto_palco','dj','musicista','service']),
  constraint pro_ruoli_unici_chk check (public.pro_elenco_unico(ruoli) and public.pro_elenco_unico(strumenti) and public.pro_elenco_unico(generi)),
  -- lo strumento si apre solo per «Musicista» (1-3), i generi solo per «DJ» (0-3)
  constraint pro_strumenti_chk check (
    (('musicista' = any(ruoli)) and cardinality(strumenti) between 1 and 3 and array_to_string(strumenti, '|') ~ '^[a-z0-9_|-]{1,200}$')
    or (not ('musicista' = any(ruoli)) and cardinality(strumenti) = 0)),
  constraint pro_generi_chk check (
    cardinality(generi) <= 3
    and generi <@ array['commerciale','house_elettronica','revival','latino','rock_indie','hiphop_rnb','lounge','liscio','matrimoni','feste_aziendali']
    and (cardinality(generi) = 0 or 'dj' = any(ruoli))),
  -- due righe su di te: niente email, niente numeri di telefono (7 cifre o più, anche separate da spazi, punti, trattini,
  -- parentesi o «+»: rifiuta anche «2019 2024» e «2019-2024», meglio un «riscrivila» in più che un numero di telefono
  -- in chiaro; «dal 2019 al 2024» passa). Gli stessi due controlli valgono per il nome visibile (si vede sempre).
  constraint pro_descrizione_chk check (char_length(descrizione) <= 280
    and descrizione !~ '[^[:space:]@]+@[^[:space:]@]+'
    and descrizione !~ '[0-9]([[:space:]./()+-]*[0-9]){6,}'),
  constraint pro_raggio_chk check (raggio_km is null or raggio_km in (25, 50, 100, 200)),
  constraint pro_link_chk check (link is null or (link ~ '^https://[^[:space:]]+$' and char_length(link) <= 200)),
  constraint pro_maggiorenne_chk check (maggiorenne is true),
  constraint pro_consenso_chk check (char_length(consenso_versione) between 1 and 40)
);

create index if not exists pro_profili_comune_idx on public.pro_profili (comune_istat);

alter table public.pro_profili enable row level security;
drop policy if exists pro_profili_proprietario_select on public.pro_profili;
drop policy if exists pro_profili_proprietario_insert on public.pro_profili;
drop policy if exists pro_profili_proprietario_update on public.pro_profili;
drop policy if exists pro_profili_proprietario_delete on public.pro_profili;
create policy pro_profili_proprietario_select on public.pro_profili for select to authenticated using (auth.uid() = user_id);
create policy pro_profili_proprietario_insert on public.pro_profili for insert to authenticated with check (auth.uid() = user_id);
create policy pro_profili_proprietario_update on public.pro_profili for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy pro_profili_proprietario_delete on public.pro_profili for delete to authenticated using (auth.uid() = user_id);

-- permessi espliciti: nessuno ad anon; ad authenticated solo le colonne che il proprietario può scrivere
revoke all on table public.pro_profili from public, anon, authenticated;
grant select, delete on table public.pro_profili to authenticated;
grant insert (user_id, nome_mostrato, ruoli, strumenti, generi, descrizione, comune_istat, raggio_km, link, in_pausa,
              maggiorenne, consenso_versione) on public.pro_profili to authenticated;
grant update (nome_mostrato, ruoli, strumenti, generi, descrizione, comune_istat, raggio_km, link, in_pausa,
              maggiorenne, consenso_versione) on public.pro_profili to authenticated;
-- consenso_il NON è scrivibile dal client: alla creazione vale il default now(), poi lo aggiorna solo il trigger
-- quando cambia la versione del consenso (la data di un consenso la decide il server, non il browser).

create or replace function public.pro_profili_aggiorna()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  new.aggiornato_il := now();
  if new.consenso_versione is distinct from old.consenso_versione then new.consenso_il := now(); end if;
  return new;
end $$;
revoke all on function public.pro_profili_aggiorna() from public, anon, authenticated;
drop trigger if exists pro_profili_aggiorna_trg on public.pro_profili;
create trigger pro_profili_aggiorna_trg before update on public.pro_profili for each row execute function public.pro_profili_aggiorna();

-- ───────────────────────────────────────────────────────────────────── configurazione: una riga
create table if not exists public.pro_config (
  id             boolean primary key default true,
  ricerca_aperta boolean not null default false,
  anteprima      uuid[] not null default '{}',
  constraint pro_config_una_riga_chk check (id)
);
insert into public.pro_config (id) values (true) on conflict (id) do nothing;
alter table public.pro_config enable row level security;
-- nessuna policy e nessun permesso: si cambia con una migrazione (aprire la ricerca = una riga) e la legge solo pro_stato()
revoke all on table public.pro_config from public, anon, authenticated;

-- ───────────────────────────────────────────────────────────────────── pro_stato()
-- «La ricerca è aperta per me?» e quante schede attive ci sono (il numero si dice solo da 10 in su: sotto, sarebbe
-- quasi un elenco di persone). Aperta = ricerca_aperta, oppure il chiamante è tra gli account in anteprima.
create or replace function public.pro_stato()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid(); c public.pro_config; n integer;
begin
  if uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  select * into c from public.pro_config where id;
  select count(*) into n from public.pro_profili where not in_pausa;
  return jsonb_build_object('ok', true,
    'aperta', coalesce(c.ricerca_aperta, false) or uid = any(coalesce(c.anteprima, '{}')),
    'schede', case when n >= 10 then n else null end);
end $$;
revoke all on function public.pro_stato() from public, anon, authenticated;
grant execute on function public.pro_stato() to authenticated;
grant execute on function public.pro_stato() to service_role;

-- ───────────────────────────────────────────────────────────────────── pulizia account (AGENTS.md § 8)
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
$$;
revoke all on function public.bgl_account_solo_biglietteria(uuid) from public, anon, authenticated;
grant execute on function public.bgl_account_solo_biglietteria(uuid) to service_role;
