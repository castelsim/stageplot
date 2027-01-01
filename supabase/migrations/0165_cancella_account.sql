-- 0165 — Cancella il mio account (Apple 5.1.1(v), Google Play «account deletion»).
--
-- La persona chiede dalla pagina /account/cancella/ (o dal menu dell'account): la richiesta resta 7 giorni (o nasce già scaduta, se
-- sceglie «subito») e si annulla finché non parte. La esegue il giro notturno di retention-purge: il database prepara i dati
-- (`account_cancella_prepara`), la funzione toglie i file e l'account, il database fa il resto a cascata. SPENTA di serie
-- (`mcp_impostazioni.cancella_account`: 0 spenta, 1 per tutti, 2 solo gli account in `account_cancella_prova`).
--
-- La tabella delle richieste NON ha la chiave esterna verso auth.users: deve sopravvivere all'account (se si ripristina una copia di
-- sicurezza, le cancellazioni si rifanno) e si pota dopo 8 settimane, quanto durano le copie.
--
-- LE TABELLE CHE VENGONO DOPO: una migrazione nuova che tiene dati di una persona non riscrive queste funzioni, porta le sue:
--   `account_cancella_passo_<cosa>(p_uid uuid, p_email text) returns void`  ciò che la cascata dell'account non fa da sola (ripetibile; p_email può essere null);
--   `account_cancella_scarico_<cosa>(p_uid uuid) returns jsonb`             ciò che la persona ha scritto, da mettere nell'archivio (chiavi nuove).
-- `account_cancella_prepara` ed `account_cancella_esporta` le trovano dal nome. Nessuno le chiama direttamente: chi le crea revoca execute a tutti.
--
-- RITORNO INDIETRO (spegnere basta: `update public.mcp_impostazioni set valore = 0 where chiave = 'cancella_account';`). Per togliere:
--   drop function public.account_cancella_stato(), public.account_cancella_chiedi(text, boolean), public.account_cancella_annulla(), public.account_cancella_esporta(uuid),
--     public.account_cancella_avvisi(integer), public.account_cancella_avvisata(uuid, timestamptz), public.account_cancella_prendi(integer), public.account_cancella_prepara(uuid),
--     public.account_cancella_cancellata(uuid), public.account_cancella_fatta(uuid), public.account_cancella_fallita(uuid), public.account_cancella_pota(),
--     public.account_cancella_blocchi(uuid), public.account_cancella_attiva_per(uuid);
--   drop table public.account_cancellazioni, public.account_cancella_prova;
--   delete from public.mcp_impostazioni where chiave = 'cancella_account';
set lock_timeout = '5s';

-- ═══════════════════════════════════════════════ 1. tabelle
create table if not exists public.account_cancellazioni (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  email text check (char_length(email) <= 320),           -- solo il tempo di mandare la conferma
  stato text not null default 'attesa' check (stato in ('attesa', 'in_corso', 'cancellata', 'fatta', 'respinta')),
  motivo text,                                            -- di una 'respinta': 'bloccata' o 'scaduta'
  preparata_il timestamptz,                               -- i dati sono già stati toccati: da qui si va fino in fondo
  richiesta_il timestamptz not null default now(),
  esegui_dal timestamptz not null,
  avvisata_il timestamptz,
  preso_il timestamptz,
  tentativi integer not null default 0,
  file jsonb not null default '[]'::jsonb,                -- file fuori dalle cartelle dell'utente, da togliere
  fatta_il timestamptz
);
create unique index if not exists account_cancellazioni_aperta on public.account_cancellazioni (user_id) where stato <> 'fatta';

create table if not exists public.account_cancella_prova (
  user_id uuid primary key,
  creato_il timestamptz not null default now()
);

do $r$ declare t text; begin
  foreach t in array array['account_cancellazioni', 'account_cancella_prova'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated, service_role', t);
    execute format('drop policy if exists o3_oauth_nega on public.%I', t);
    execute format('create policy o3_oauth_nega on public.%I as restrictive for all to authenticated using (not coalesce((select auth.jwt()) ? ''client_id'', false)) with check (not coalesce((select auth.jwt()) ? ''client_id'', false))', t);
  end loop;
end $r$;

insert into public.mcp_impostazioni (chiave, valore) values ('cancella_account', 0) on conflict (chiave) do nothing;

-- ═══════════════════════════════════════════════ 2. attrezzi
create or replace function public.account_cancella_attiva_per(p_uid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select case coalesce((select i.valore from public.mcp_impostazioni i where i.chiave = 'cancella_account'), 0)
           when 1 then true
           when 2 then exists (select 1 from public.account_cancella_prova a where a.user_id = p_uid)
           else false end
$$;

-- Due registri «che non si toccano» di Orchestre fermerebbero la cascata dell'account (i posti di una richiesta cliente rifiutano
-- qualunque cancellazione; le versioni delle condizioni anche il solo svuotamento dell'autore): si aprono SOLO dentro la transazione
-- di `account_cancella_prepara`. Gli altri registri di Orchestre usano già `orc.purge_musician`.
create or replace function public.orc_client_request_slots_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and current_setting('orc.purge_account', true) = 'on' then return old; end if;
  raise exception 'i posti della richiesta non si modificano' using errcode = '42501';
end $$;

create or replace function public.orc_condition_versions_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.reason = '' and new.reason <> '' and (to_jsonb(new) - 'reason') = (to_jsonb(old) - 'reason') then return new; end if;
  if current_setting('orc.purge_account', true) = 'on' then
    if tg_op = 'DELETE' then return old; end if;
    if new.changed_by is null and (to_jsonb(new) - 'changed_by') = (to_jsonb(old) - 'changed_by') then return new; end if;
  end if;
  raise exception 'orc_condition_versions è append-only' using errcode = '55000';
end $$;

-- Ciò che va sistemato PRIMA, perché la cancellazione toglierebbe qualcosa ad altri
create or replace function public.account_cancella_blocchi(p_uid uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(b), '[]'::jsonb) from (
    -- spettacoli futuri con persone prenotate: vanno eliminati o lasciati passare
    select jsonb_build_object('tipo', 'spettacolo', 'nome', e.titolo, 'quando', e.inizio) as b
      from public.bgl_eventi e
     where e.user_id = p_uid and e.inizio > now()
       and exists (select 1 from public.bgl_prenotazioni p where p.evento_id = e.id and p.stato = 'attiva' and p.user_id is distinct from p_uid)
    union all
    -- un'orchestra con altre persone di cui è l'unico proprietario: prima si passa la proprietà
    select jsonb_build_object('tipo', 'orchestra', 'nome', o.name)
      from public.orc_organizations o join public.orc_memberships m on m.org_id = o.id and m.user_id = p_uid and m.role = 'owner'
     where exists (select 1 from public.orc_memberships x where x.org_id = o.id and x.user_id <> p_uid)
       and not exists (select 1 from public.orc_memberships x where x.org_id = o.id and x.user_id <> p_uid and x.role = 'owner')
    union all
    -- un'orchestra di una persona sola che ha ricevuto richieste da altri: spariscono anche quelle, si decide a mano
    select jsonb_build_object('tipo', 'richieste', 'nome', o.name)
      from public.orc_organizations o join public.orc_memberships m on m.org_id = o.id and m.user_id = p_uid
     where not exists (select 1 from public.orc_memberships x where x.org_id = o.id and x.user_id <> p_uid)
       and exists (select 1 from public.orc_client_requests r where r.org_id = o.id and r.user_id <> p_uid)
    union all
    -- un'orchestra di una persona sola con musicisti convocati per date future: perderebbero la convocazione senza saperlo
    select jsonb_build_object('tipo', 'convocati', 'nome', o.name)
      from public.orc_organizations o join public.orc_memberships m on m.org_id = o.id and m.user_id = p_uid
     where not exists (select 1 from public.orc_memberships x where x.org_id = o.id and x.user_id <> p_uid)
       and exists (select 1 from public.orc_invitations i join public.orc_productions p on p.id = i.production_id
                    where i.org_id = o.id and i.status in ('sent', 'viewed', 'available', 'partial', 'confirmed', 'reserve')
                      and p.status not in ('done', 'cancelled', 'archived')
                      and (not exists (select 1 from public.orc_production_dates d where d.production_id = p.id)
                           or exists (select 1 from public.orc_production_dates d where d.production_id = p.id and d.starts_at > now())))
    union all
    -- un'orchestra di una persona sola con candidature di altri ancora da valutare: sparirebbero senza una risposta
    select jsonb_build_object('tipo', 'candidature', 'nome', o.name)
      from public.orc_organizations o join public.orc_memberships m on m.org_id = o.id and m.user_id = p_uid
     where not exists (select 1 from public.orc_memberships x where x.org_id = o.id and x.user_id <> p_uid)
       and exists (select 1 from public.orc_applications a join public.orc_musician_profiles mp on mp.id = a.profile_id
                    where a.org_id = o.id and mp.user_id is distinct from p_uid
                      and a.status in ('submitted', 'evaluating', 'interview_to_schedule', 'interview_scheduled', 'audition_to_schedule', 'audition_scheduled', 'reserve'))
    union all
    -- richieste mandate a un'orchestra che ci ha già lavorato (preventivo spedito o evento creato): sono documenti anche suoi
    select jsonb_build_object('tipo', 'preventivo', 'nome', o.name)
      from public.orc_client_requests r join public.orc_organizations o on o.id = r.org_id
     where r.user_id = p_uid
       and exists (select 1 from public.orc_memberships m where m.org_id = r.org_id and m.user_id <> p_uid)   -- un'orchestra di altri, o anche di altri
       and (r.production_id is not null or exists (select 1 from public.orc_quotes q where q.request_id = r.id and q.status <> 'draft'))
  ) x
$$;

-- ═══════════════════════════════════════════════ 3. per la persona
create or replace function public.account_cancella_stato()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); r public.account_cancellazioni%rowtype; v_email text;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  select * into r from public.account_cancellazioni where user_id = v_uid and stato in ('attesa', 'in_corso', 'cancellata');
  if r.id is null and not public.account_cancella_attiva_per(v_uid) then return jsonb_build_object('ok', true, 'attiva', false); end if;
  select lower(u.email) into v_email from auth.users u where u.id = v_uid;
  return jsonb_build_object('ok', true, 'attiva', true,
    'richiesta', case when r.id is null then null else jsonb_build_object('esegui_dal', r.esegui_dal, 'in_corso',
      not (r.stato = 'attesa' or (r.stato = 'in_corso' and r.preparata_il is null and (r.preso_il is null or r.preso_il < now() - interval '20 minutes')))) end,
    'blocchi', public.account_cancella_blocchi(v_uid),
    'riepilogo', jsonb_build_object(
      'progetti', (select count(*) from public.stageplot_projects where user_id = v_uid and deleted_at is null),
      'cestino', (select count(*) from public.stageplot_projects where user_id = v_uid and deleted_at is not null),
      'condivisi_dati', (select count(distinct c.user_id) from public.stageplot_condivisi c join public.stageplot_projects p on p.id = c.project_id
                          where p.user_id = v_uid and c.stato = 'attivo'),
      'condivisi_ricevuti', (select count(*) from public.stageplot_condivisi c where c.user_id = v_uid and c.stato = 'attivo'),
      'inventari', (select count(*) from public.inv_inventari where user_id = v_uid),
      'spettacoli', (select count(*) from public.bgl_eventi where user_id = v_uid),
      'prenotazioni', (select count(*) from public.bgl_prenotazioni p join public.bgl_eventi e on e.id = p.evento_id
                        where p.user_id = v_uid and p.stato = 'attiva' and e.inizio > now()),
      'inventari_persone', (select count(distinct m.email) from public.inv_membri m join public.inv_inventari i on i.id = m.inventario_id
                             where i.user_id = v_uid and m.email is distinct from v_email),
      'orchestre_sole', (select count(*) from public.orc_memberships m where m.user_id = v_uid
                          and not exists (select 1 from public.orc_memberships x where x.org_id = m.org_id and x.user_id <> v_uid)),
      'orchestre_altrui', (select count(*) from public.orc_memberships m where m.user_id = v_uid
                            and exists (select 1 from public.orc_memberships x where x.org_id = m.org_id and x.user_id <> v_uid)),
      'consulenze_pagate', (select count(*) from public.consultation_requests q where q.paid is true and (q.user_id = v_uid or (q.user_id is null and lower(q.email) = v_email)))));
end $$;

-- Solo chi è entrato da poco: il momento dell'accesso sta nel token (claim `amr`, che il rinnovo del token non sposta)
create or replace function public.account_cancella_chiedi(p_parola text, p_subito boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v_amr jsonb; v_quando numeric; v_blocchi jsonb; v_dal timestamptz; v_stato text;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if not public.account_cancella_attiva_per(v_uid) then return jsonb_build_object('ok', false, 'errore', 'spenta'); end if;
  if p_parola is distinct from 'CANCELLA' then return jsonb_build_object('ok', false, 'errore', 'parola'); end if;
  v_amr := (select auth.jwt()) -> 'amr';
  select max((m ->> 'timestamp')::numeric) into v_quando
    from jsonb_array_elements(case when jsonb_typeof(v_amr) = 'array' then v_amr else '[]'::jsonb end) m
   where coalesce(m ->> 'method', '') <> 'token_refresh' and (m ->> 'timestamp') ~ '^[0-9]+(\.[0-9]+)?$';
  if v_quando is null or v_quando < extract(epoch from now()) - 900 then return jsonb_build_object('ok', false, 'errore', 'accedi_di_nuovo'); end if;
  perform pg_advisory_xact_lock(hashtext('account_cancella:' || v_uid::text));
  select stato into v_stato from public.account_cancellazioni where user_id = v_uid and stato <> 'fatta' for update;
  if v_stato is not null and v_stato not in ('attesa', 'respinta') then return jsonb_build_object('ok', false, 'errore', 'in_corso'); end if;
  v_blocchi := public.account_cancella_blocchi(v_uid);
  if jsonb_array_length(v_blocchi) > 0 then return jsonb_build_object('ok', false, 'errore', 'bloccata', 'blocchi', v_blocchi); end if;
  v_dal := case when coalesce(p_subito, false) then now() else now() + interval '7 days' end;
  insert into public.account_cancellazioni (user_id, esegui_dal) values (v_uid, v_dal)
    on conflict (user_id) where stato <> 'fatta' do update set stato = 'attesa', esegui_dal = excluded.esegui_dal, richiesta_il = now(),
      avvisata_il = null, motivo = null, email = null, preso_il = null, tentativi = 0;
  return jsonb_build_object('ok', true, 'esegui_dal', v_dal);
end $$;

-- Annullare non chiede un accesso recente: non toglie niente a nessuno. Vale anche a interruttore spento
create or replace function public.account_cancella_annulla()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); n integer;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  delete from public.account_cancellazioni where user_id = v_uid and (stato in ('attesa', 'respinta')
     or (stato = 'in_corso' and preparata_il is null and (preso_il is null or preso_il < now() - interval '20 minutes')));
  get diagnostics n = row_count;
  if n = 0 and exists (select 1 from public.account_cancellazioni where user_id = v_uid and stato in ('in_corso', 'cancellata')) then
    return jsonb_build_object('ok', false, 'errore', 'in_corso');
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- «Scarica i tuoi lavori». Senza id: l'elenco dei progetti e ciò che è dell'account; con id: un progetto intero (solo il proprio).
-- Niente dati di chi ha prenotato o di altri: solo ciò che la persona ha scritto
create or replace function public.account_cancella_esporta(p_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v jsonb; r jsonb; t text; v_mancano text[] := '{}';
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if p_id is not null then
    select jsonb_build_object('ok', true, 'titolo', p.title, 'cestino', p.deleted_at is not null, 'data', p.data, 'venue_image', p.venue_image)
      into v from public.stageplot_projects p where p.id = p_id and p.user_id = v_uid;
    if v is null then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
    foreach t in array array['stageplot_schede', 'stageplot_scheda_sezioni', 'stageplot_spazi'] loop
      execute format('select coalesce(jsonb_agg(to_jsonb(x) - ''user_id''), ''[]''::jsonb) from public.%I x where x.project_id = $1', t) into r using p_id;
      v := v || jsonb_build_object(t, r);
    end loop;
    return v;
  end if;
  v := jsonb_build_object('ok', true, 'progetti', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'titolo', p.title, 'cestino', p.deleted_at is not null)
                                                     order by p.updated_at desc), '[]'::jsonb) from public.stageplot_projects p where p.user_id = v_uid));
  foreach t in array array['stageplot_contacts', 'stageplot_item_contacts', 'stageplot_dept_assign', 'inv_inventari', 'prg_programmi', 'bgl_organizzatori', 'bgl_eventi', 'pro_profili'] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x) - ''user_id''), ''[]''::jsonb) from public.%I x where x.user_id = $1', t) into r using v_uid;
    v := v || jsonb_build_object(t, r);
  end loop;
  foreach t in array array['inv_tipi', 'inv_articoli', 'inv_movimenti'] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.%I x where x.inventario_id in (select i.id from public.inv_inventari i where i.user_id = $1)', t) into r using v_uid;
    v := v || jsonb_build_object(t, r);
  end loop;
  -- chi ha mosso gli articoli di un inventario condiviso resta fuori, se non è la persona stessa
  v := jsonb_set(v, '{inv_movimenti}', (select coalesce(jsonb_agg(case when lower(m ->> 'autore') = (select lower(u.email) from auth.users u where u.id = v_uid) then m else m - 'autore' end), '[]'::jsonb)
                                          from jsonb_array_elements(v -> 'inv_movimenti') m));
  -- le tabelle nate dopo portano il loro pezzo; non possono cambiare ciò che c'è già. Un pezzo che si rompe non toglie il resto: si dice che manca
  for t in select p.proname from pg_catalog.pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'account\_cancella\_scarico\_%'
              and p.proargtypes = '2950'::pg_catalog.oidvector order by p.proname loop
    begin
      execute format('select public.%I($1)', t) into r using v_uid;
      v := coalesce(r, '{}'::jsonb) || v;
    exception when others then
      raise warning 'scarico dei lavori, %: %', t, sqlerrm;
      v_mancano := v_mancano || replace(t, 'account_cancella_scarico_', '');
    end;
  end loop;
  if v_mancano <> '{}' then v := v || jsonb_build_object('mancano', to_jsonb(v_mancano)); end if;
  return v;
end $$;

-- ═══════════════════════════════════════════════ 4. per il giro notturno (solo service_role)
create or replace function public.account_cancella_avvisi(p_limite integer default 20)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'email', x.email, 'esegui_dal', x.esegui_dal)), '[]'::jsonb) from (
    select c.id, u.email, c.esegui_dal from public.account_cancellazioni c join auth.users u on u.id = c.user_id
     where c.stato = 'attesa' and c.avvisata_il is null and u.email is not null and public.account_cancella_attiva_per(c.user_id)
     order by c.richiesta_il limit greatest(1, least(coalesce(p_limite, 20), 200))) x
$$;

-- vale solo per la data scritta nella mail: se nel frattempo la richiesta è stata rifatta, se ne manda un'altra
create or replace function public.account_cancella_avvisata(p_id uuid, p_dal timestamptz)
returns void language sql volatile security definer set search_path = '' as $$
  update public.account_cancellazioni set avvisata_il = now() where id = p_id and stato = 'attesa' and esegui_dal = p_dal
$$;

-- Le richieste da fare adesso. A interruttore spento non ne parte nessuna nuova; quelle già cominciate si finiscono.
-- Si cancella solo DOPO la mail di avviso (almeno 12 ore: anche «subito» si fa al giro seguente); se la mail non parte, comunque
-- dopo 3 giorni. Una data passata da più di 7 giorni (interruttore spento, giro fermo) non vale più: si avvisa e si richiede.
create or replace function public.account_cancella_prendi(p_limite integer default 20)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v jsonb;
begin
  update public.account_cancellazioni c set stato = 'respinta', motivo = 'scaduta', preso_il = null
   where (c.stato = 'attesa' or (c.stato = 'in_corso' and c.preparata_il is null and (c.preso_il is null or c.preso_il < now() - interval '20 minutes')))
     and c.esegui_dal < now() - interval '7 days' and public.account_cancella_attiva_per(c.user_id);
  with scelte as (
    select c.id from public.account_cancellazioni c
     where ((c.stato = 'attesa' and c.esegui_dal <= now() and public.account_cancella_attiva_per(c.user_id)
             and case when c.avvisata_il is not null then c.avvisata_il <= now() - interval '12 hours'
                      else c.richiesta_il <= now() - interval '3 days' end)
            or (c.stato = 'in_corso' and (c.preparata_il is not null or public.account_cancella_attiva_per(c.user_id)))
            or c.stato in ('cancellata', 'respinta'))
       and (c.preso_il is null or c.preso_il < now() - interval '20 minutes')
     order by c.tentativi, c.esegui_dal
     limit greatest(1, least(coalesce(p_limite, 20), 200))
     for update skip locked
  ), prese as (
    update public.account_cancellazioni c set preso_il = now(), stato = case when c.stato = 'attesa' then 'in_corso' else c.stato end,
           email = coalesce(c.email, (select u.email from auth.users u where u.id = c.user_id))
      from scelte s where c.id = s.id
    returning c.id, c.user_id, c.email, c.stato, c.motivo
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'uid', user_id, 'email', email, 'stato', stato, 'motivo', motivo)), '[]'::jsonb) into v from prese;
  return v;
end $$;

-- Tutto ciò che la cancellazione dell'account a cascata non fa da sola. Una sola transazione, ripetibile.
create or replace function public.account_cancella_prepara(p_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare r public.account_cancellazioni%rowtype; v_uid uuid; v_email text; v_file jsonb := '[]'::jsonb; t text;
begin
  select * into r from public.account_cancellazioni where id = p_id and stato = 'in_corso' for update;
  if r.id is null then return jsonb_build_object('ok', false, 'errore', 'non_trovata'); end if;
  v_uid := r.user_id;
  -- l'indirizzo vale solo se è suo e confermato, e solo finché l'account c'è: un indirizzo ricordato può essere già di un altro
  select lower(u.email) into v_email from auth.users u where u.id = v_uid and u.email_confirmed_at is not null;
  -- prima del controllo si fermano i suoi spettacoli e le sue orchestre: una prenotazione, un membro o una richiesta che arrivano
  -- in questo momento o sono già confermati (e il controllo li vede) o aspettano che qui si sia finito
  perform 1 from public.bgl_eventi e where e.user_id = v_uid order by e.id for update;
  perform 1 from public.orc_organizations o
   where exists (select 1 from public.orc_memberships m where m.org_id = o.id and m.user_id = v_uid) order by o.id for update;
  -- un blocco nato dopo la richiesta la chiude (con una mail), non la rimanda in silenzio. Se invece i dati erano già stati
  -- toccati non si torna indietro e non si va avanti: il giro diventa rosso e si decide a mano
  if jsonb_array_length(public.account_cancella_blocchi(v_uid)) > 0 then
    if r.preparata_il is not null then return jsonb_build_object('ok', false, 'errore', 'da_guardare'); end if;
    update public.account_cancellazioni set stato = 'respinta', motivo = 'bloccata', preso_il = null where id = p_id;
    return jsonb_build_object('ok', false, 'errore', 'bloccata');
  end if;

  perform set_config('orc.purge_account', 'on', true);
  perform set_config('orc.purge_musician', 'on', true);

  -- segnalazioni: la chiave esterna le staccherebbe lasciando nome ed email in chiaro. Si cancellano, con le schermate
  select v_file || coalesce(jsonb_agg(jsonb_build_object('bucket', 'feedback-shots', 'path', f.screenshot_path)), '[]'::jsonb) into v_file
    from public.feedback f where (f.user_id = v_uid or (f.user_id is null and lower(f.user_email) = v_email)) and f.screenshot_path is not null;
  delete from public.feedback f where f.user_id = v_uid or (f.user_id is null and lower(f.user_email) = v_email);

  -- consulenze: le non pagate si cancellano; di quelle pagate resta solo ciò che serve alla contabilità (10 anni). Il link si spegne
  select v_file || coalesce(jsonb_agg(jsonb_build_object('bucket', 'consultation-uploads', 'path', coalesce(a.v ->> 'path', a.v #>> '{}'))), '[]'::jsonb) into v_file
    from public.consultation_requests q cross join lateral jsonb_array_elements(case when jsonb_typeof(q.attachments) = 'array' then q.attachments else '[]'::jsonb end) a(v)
   where q.user_id = v_uid or (q.user_id is null and lower(q.email) = v_email);
  delete from public.consultation_requests q where (q.user_id = v_uid or (q.user_id is null and lower(q.email) = v_email)) and q.paid is not true;
  -- un link di consulenza acceso su un suo progetto (anche chiesto con un altro indirizzo) fermerebbe la cascata
  update public.consultation_requests q set project_id = null, share_token = null, share_revoked_at = coalesce(q.share_revoked_at, now())
   where q.project_id in (select p.id from public.stageplot_projects p where p.user_id = v_uid);
  update public.consultation_requests q set project_id = null, share_token = null, share_revoked_at = coalesce(q.share_revoked_at, now()),
         event_type = null, date_place = null, lineup = null, materials = null, notes = null, attachments = '[]'::jsonb, user_id = null
   where q.user_id = v_uid or (q.user_id is null and lower(q.email) = v_email);

  -- i suoi spettacoli ancora da fare non prendono più prenotazioni, anche se il giro si ferma a metà
  update public.bgl_eventi set stato = 'chiusa' where user_id = v_uid and inizio > now() and stato = 'aperta';

  -- biglietteria, come spettatore: le prenotazioni future si disdicono, poi nome ed email spariscono
  perform 1 from public.bgl_prenotazioni where user_id = v_uid for update;
  delete from public.bgl_posti b using public.bgl_prenotazioni p, public.bgl_eventi e
   where b.prenotazione_id = p.id and p.evento_id = e.id and p.user_id = v_uid and p.stato = 'attiva' and e.inizio > now();
  update public.bgl_prenotazioni p set stato = 'disdetta', chiusa_il = now()
    from public.bgl_eventi e where e.id = p.evento_id and p.user_id = v_uid and p.stato = 'attiva' and e.inizio > now();
  update public.bgl_prenotazioni set nome = null, cognome = null, email = null, email_norm = null, token_hash = null, ip_hash = null, anonimizzata_il = now()
   where user_id = v_uid and anonimizzata_il is null;

  -- le tabelle nate dopo portano il loro passo. Prima delle condivisioni: qui sotto gli inviti perdono l'indirizzo
  for t in select p.proname from pg_catalog.pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'account\_cancella\_passo\_%'
              and p.proargtypes = '2950 25'::pg_catalog.oidvector order by p.proname loop
    execute format('select public.%I($1, $2)', t) using v_uid, v_email;
  end loop;

  -- condivisioni ricevute: le righe di altri restano, senza il suo indirizzo (quelle col suo id le sistema il trigger della 0161)
  insert into public.stageplot_condivisi_eventi (condiviso_id, project_id, cosa)
    select c.id, c.project_id, 'account_tolto' from public.stageplot_condivisi c where c.email = v_email and c.user_id is null and c.stato = 'invitato';
  update public.stageplot_condivisi set stato = 'uscito', chiuso_il = now(), versione = versione + 1, email = null where email = v_email and user_id is null and stato = 'invitato';
  update public.stageplot_condivisi set email = null where email = v_email and user_id is null and stato <> 'invitato';

  -- inventari di altri: non ne è più membro; nei movimenti resta il fatto, non l'indirizzo
  delete from public.inv_membri where email = v_email;
  update public.inv_movimenti set autore = 'account cancellato' where lower(autore) = v_email;

  -- Orchestre: le richieste che ha mandato come cliente e il profilo da musicista (con candidature) se ne vanno; nelle produzioni
  -- restano le condizioni, senza l'autore
  delete from public.orc_client_requests where user_id = v_uid;
  update public.orc_condition_versions set changed_by = null where changed_by = v_uid;
  delete from public.orc_musician_profiles where user_id = v_uid;

  -- orchestre in cui è l'unica persona: sono lavoro suo, spariscono intere. Nelle altre resta l'elenco dell'orchestra
  delete from public.orc_organizations o
   where exists (select 1 from public.orc_memberships m where m.org_id = o.id and m.user_id = v_uid)
     and not exists (select 1 from public.orc_memberships m where m.org_id = o.id and m.user_id <> v_uid);
  update public.orc_audit_log set actor_id = null where actor_id = v_uid;

  -- contatori e registri senza chiave esterna
  delete from public.analytics_events where user_id = v_uid;
  -- assistenti: chiavi, permessi, abilitazioni e contatori vanno via a cascata con l'account (come i collegamenti OAuth in `auth`);
  -- questi invece non hanno chiave esterna, e il primo tiene l'id dentro un testo
  delete from public.mcp_render_nuovi where chiave = 'u:' || v_uid::text;
  delete from public.mcp_render_uso where user_id = v_uid;
  delete from public.mcp_render_ricevute where user_id = v_uid;
  delete from public.mcp_link_vivi where user_id = v_uid;
  delete from public.account_cancella_prova where user_id = v_uid;

  select coalesce(jsonb_agg(distinct x), '[]'::jsonb) into v_file from jsonb_array_elements(r.file || v_file) x;
  update public.account_cancellazioni set file = v_file, email = coalesce(email, v_email), preparata_il = coalesce(preparata_il, now()) where id = p_id;
  return jsonb_build_object('ok', true, 'file', v_file);
end $$;

-- L'account non c'è più: si toglie anche il suo passaggio dal registro degli accessi di Supabase (nome e indirizzo stanno lì).
-- Se sul server non fosse permesso, la cancellazione va avanti lo stesso e resta una riga nel log del database.
create or replace function public.account_cancella_cancellata(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare r public.account_cancellazioni%rowtype;
begin
  if exists (select 1 from public.account_cancellazioni c join auth.users u on u.id = c.user_id where c.id = p_id) then
    raise exception 'account_cancella: l''account c''è ancora';
  end if;
  update public.account_cancellazioni set stato = 'cancellata', file = '[]'::jsonb where id = p_id and stato = 'in_corso' returning * into r;
  if r.id is null then return; end if;
  begin
    delete from auth.audit_log_entries a
     where position(r.user_id::text in a.payload::text) > 0
        or (r.email is not null and position('"' || lower(r.email) || '"' in lower(a.payload::text)) > 0);
  exception when query_canceled or others then    -- «others» da solo non prende il limite di tempo
    raise warning 'account_cancella: registro degli accessi non ripulito (%)', sqlstate;
  end;
end $$;

-- la mail è partita: la cancellata resta 8 settimane senza indirizzo; la respinta sparisce
create or replace function public.account_cancella_fatta(p_id uuid)
returns void language sql volatile security definer set search_path = '' as $$
  update public.account_cancellazioni set stato = 'fatta', email = null, file = '[]'::jsonb, preso_il = null, fatta_il = now() where id = p_id and stato = 'cancellata';
  delete from public.account_cancellazioni where id = p_id and stato = 'respinta';
$$;

-- si riprova al prossimo giro; se non va solo la mail di conferma, dopo 5 volte si lascia perdere e si toglie l'indirizzo
create or replace function public.account_cancella_fallita(p_id uuid)
returns void language sql volatile security definer set search_path = '' as $$
  update public.account_cancellazioni set tentativi = tentativi + 1, preso_il = null,
         stato = case when stato = 'cancellata' and tentativi >= 4 then 'fatta' else stato end,
         email = case when stato = 'cancellata' and tentativi >= 4 then null else email end,
         fatta_il = case when stato = 'cancellata' and tentativi >= 4 then now() else fatta_il end
   where id = p_id and stato <> 'fatta';
  delete from public.account_cancellazioni where id = p_id and stato = 'respinta' and tentativi >= 5
$$;

create or replace function public.account_cancella_pota()
returns void language sql volatile security definer set search_path = '' as $$
  delete from public.account_cancellazioni where (stato = 'fatta' and fatta_il < now() - interval '8 weeks')
      or (stato = 'respinta' and richiesta_il < now() - interval '8 weeks')
$$;

-- ═══════════════════════════════════════════════ 5. permessi
do $r$ declare f record; begin
  for f in select p.oid::regprocedure as firma, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'account\_cancella\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.firma);
    if f.proname in ('account_cancella_stato', 'account_cancella_chiedi', 'account_cancella_annulla', 'account_cancella_esporta') then
      execute format('grant execute on function %s to authenticated', f.firma);
    elsif f.proname not in ('account_cancella_attiva_per', 'account_cancella_blocchi') and f.proname !~ '^account_cancella_(passo|scarico)_' then   -- i pezzi delle migrazioni dopo non li chiama nessuno, nemmeno se questa si rilancia
      execute format('grant execute on function %s to service_role', f.firma);
    end if;
  end loop;
end $r$;
