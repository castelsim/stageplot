-- 0166 · Inviti: collaboratori salvati e mail d'invito (lotto 1c, 31/12/2026). Progetto: analisi/2026-12-31_INVITI/PROGETTO.md. Solo aggiunte alla 0161/0163, tutto SPENTO.
--
--  1. `stageplot_collaboratori`: la rubrica di chi invita (nome, indirizzo, parti viste l'ultima volta). Privata: nessun permesso diretto a nessuno, solo `cnd_rubrica*`
--     sull'account della sessione. Segue l'interruttore `condivisi`; cancellare si può sempre. Cade con l'account.
--  2. La mail: `condivisi_mail` (0 spento DI SERIE, 2 solo i titolari in prova, 1 tutti; serve anche `condivisi`). Le guardie stanno TUTTE in `cnd_mail_prenota` (solo service_role):
--     3 al giorno per indirizzo da tutto il sito, 20 per account, 40 in tutto il sito, 10 minuti tra due invii dello stesso invito, niente dopo un rifiuto, «Non scrivermi più».
--     Ciò che dipende da chi riceve ha UNA risposta sola (`destinatario`). Non si guarda mai se l'indirizzo ha un account.
--  3. Registro e blocchi tengono l'impronta dell'indirizzo, non l'indirizzo. Il codice di «Non scrivermi più» è l'impronta firmata con una chiave che nasce qui e non esce.
--
-- Dipende da 0161 e 0163. ⚠ La 0165 (cancellazione account) va applicata PRIMA. Ordine: questa, poi la funzione `condiviso-invita`, poi il sito.
-- ACCENSIONE IN PROVA della mail:  update public.mcp_impostazioni set valore = 2 where chiave = 'condivisi_mail';   (il titolare in `stageplot_condivisi_prova`)
-- TOGLIERE un «Non scrivermi più» (solo se lo chiede quella persona):  delete from public.stageplot_mail_no where titolare is null and impronta = public.cnd_impronta_mail('<indirizzo>');
-- SPEGNERE:  update public.mcp_impostazioni set valore = 0 where chiave = 'condivisi_mail';
-- Ritorno completo (perde rubriche, registro e blocchi): spegnere, togliere la funzione `condiviso-invita`, poi le righe qui sotto, poi rieseguire dalla 0161 `cnd_pota` e
-- `bgl_account_solo_biglietteria` (provato in supabase/tests/condivisi/banco.sh).
--   drop trigger cnd_rubrica_visto on public.stageplot_condivisi;
--   drop trigger cnd_mail_rifiuto on public.stageplot_condivisi;
--   drop function public.cnd_rubrica(), public.cnd_rubrica_salva(uuid, text, text, text[]), public.cnd_rubrica_togli(uuid), public.cnd_rubrica_visto(), public.cnd_mail_rifiuto(),
--     public.cnd_mail_attiva_per(uuid), public.cnd_mail_prenota(uuid, uuid), public.cnd_mail_esito(bigint, boolean), public.cnd_mail_codice(text), public.cnd_mail_basta(text), public.cnd_impronta_mail(text),
--     public.account_cancella_passo_collaboratori(uuid, text), public.account_cancella_scarico_collaboratori(uuid);
--   drop table public.stageplot_collaboratori, public.stageplot_mail_inviate, public.stageplot_mail_no, public.stageplot_mail_chiave;
--   delete from public.mcp_impostazioni where chiave = 'condivisi_mail';
set lock_timeout = '5s';

insert into public.mcp_impostazioni (chiave, valore) values ('condivisi_mail', 0) on conflict (chiave) do nothing;

-- ═══════════════════════════════════════════════ 1. tabelle
create table if not exists public.stageplot_collaboratori (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  nome text not null check (char_length(nome) between 1 and 60),
  email text not null check (email = lower(email) and char_length(email) between 3 and 254),
  parti text[] check (parti <@ array['palco', 'orari', 'scaletta', 'nomi', 'note', 'pasti', 'logistica']::text[]),
  creato_il timestamptz not null default now(),
  usato_il timestamptz not null default now(),
  unique (user_id, email)
);
-- un invio tentato. `titolare` si svuota con l'account: il conto per indirizzo e per sito resta
create table if not exists public.stageplot_mail_inviate (
  id bigint generated always as identity primary key,
  invito uuid not null,
  titolare uuid references auth.users(id) on delete set null,
  impronta text not null,
  esito text not null default 'attesa' check (esito in ('attesa', 'inviata', 'fallita')),
  creata_il timestamptz not null default now()
);
create index if not exists stageplot_mail_inviate_quando on public.stageplot_mail_inviate (creata_il);
-- a chi non si scrive: `titolare` null = «Non scrivermi più», vale per tutti
create table if not exists public.stageplot_mail_no (
  impronta text not null,
  titolare uuid references auth.users(id) on delete cascade,
  perche text not null check (perche in ('rifiuto', 'basta')),
  creata_il timestamptz not null default now(),
  unique nulls not distinct (impronta, titolare)
);
create table if not exists public.stageplot_mail_chiave (
  una boolean primary key default true check (una),
  chiave text not null
);
insert into public.stageplot_mail_chiave (chiave) values (replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')) on conflict (una) do nothing;

do $r$ declare t text; begin
  foreach t in array array['stageplot_collaboratori', 'stageplot_mail_inviate', 'stageplot_mail_no', 'stageplot_mail_chiave'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated, service_role', t);
    execute format('drop policy if exists o3_oauth_nega on public.%I', t);
    execute format('create policy o3_oauth_nega on public.%I as restrictive for all to authenticated using (not coalesce((select auth.jwt()) ? ''client_id'', false)) with check (not coalesce((select auth.jwt()) ? ''client_id'', false))', t);
  end loop;
end $r$;

-- ═══════════════════════════════════════════════ 2. la rubrica
create or replace function public.cnd_mail_attiva_per(p_uid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.cnd_attivo_per(p_uid) and case coalesce((select i.valore from public.mcp_impostazioni i where i.chiave = 'condivisi_mail'), 0)
           when 1 then true
           when 2 then exists (select 1 from public.stageplot_condivisi_prova a where a.user_id = p_uid)
           else false end
$$;

create or replace function public.cnd_rubrica()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v jsonb := '[]'::jsonb; v_su boolean;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  v_su := public.cnd_attivo_per(v_uid);
  if v_su then
    select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'email', c.email, 'parti', to_jsonb(c.parti)) order by c.usato_il desc, c.nome, c.id), '[]'::jsonb) into v
      from public.stageplot_collaboratori c where c.user_id = v_uid;
  end if;
  return jsonb_build_object('ok', true, 'attivo', v_su, 'mail', public.cnd_mail_attiva_per(v_uid), 'collaboratori', v);
end $$;

-- `p_id` null = nuovo (o lo stesso indirizzo, che si aggiorna); altrimenti si corregge la voce. `p_parti` null = restano quelle che c'erano
create or replace function public.cnd_rubrica_salva(p_id uuid, p_nome text, p_email text, p_parti text[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v_email text := lower(btrim(coalesce(p_email, ''))); v_parti text[] := public.cnd_parti(p_parti);
  v_nome text := btrim(left(btrim(regexp_replace(regexp_replace(left(coalesce(p_nome, ''), 500), E'[\\x01-\\x1f\\x7f-\\x9f\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]', ' ', 'g'), '\s+', ' ', 'g')), 60)); v_id uuid;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if not public.cnd_attivo_per(v_uid) then return jsonb_build_object('ok', false, 'errore', 'condivisi_spenti'); end if;
  if v_nome = '' or char_length(v_email) > 254 or v_email !~ '^[^[:space:]@<>"(),:;\\]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$' then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi'); end if;
  if exists (select 1 from auth.users u where u.id = v_uid and lower(u.email) = v_email) then return jsonb_build_object('ok', false, 'errore', 'sei_tu'); end if;
  perform pg_advisory_xact_lock(hashtextextended('cnd-rubrica:' || v_uid::text, 0));
  if p_id is not null then
    if not exists (select 1 from public.stageplot_collaboratori c where c.id = p_id and c.user_id = v_uid) then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
    if exists (select 1 from public.stageplot_collaboratori c where c.user_id = v_uid and c.email = v_email and c.id <> p_id) then return jsonb_build_object('ok', false, 'errore', 'gia_salvato'); end if;
    update public.stageplot_collaboratori c set nome = v_nome, email = v_email, parti = coalesce(v_parti, c.parti) where c.id = p_id and c.user_id = v_uid;
    return jsonb_build_object('ok', true, 'id', p_id);
  end if;
  if not exists (select 1 from public.stageplot_collaboratori c where c.user_id = v_uid and c.email = v_email)
     and (select count(*) from public.stageplot_collaboratori c where c.user_id = v_uid) >= 200 then return jsonb_build_object('ok', false, 'errore', 'troppi'); end if;
  insert into public.stageplot_collaboratori as c (user_id, nome, email, parti) values (v_uid, v_nome, v_email, v_parti)
    on conflict (user_id, email) do update set nome = excluded.nome, parti = coalesce(excluded.parti, c.parti), usato_il = now() returning c.id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

-- cancellare si può sempre, anche a interruttore spento
create or replace function public.cnd_rubrica_togli(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v_n integer;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  delete from public.stageplot_collaboratori c where c.id = p_id and c.user_id = v_uid;
  get diagnostics v_n = row_count;
  return case when v_n = 1 then jsonb_build_object('ok', true) else jsonb_build_object('ok', false, 'errore', 'non_trovato') end;
end $$;

-- «che cosa vedeva l'ultima volta»: ogni invito o cambio di parti, da qualunque porta, aggiorna la voce di CHI possiede il progetto
create or replace function public.cnd_rubrica_visto()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.email is not null and new.stato in ('invitato', 'attivo') then
    update public.stageplot_collaboratori c set parti = new.parti, usato_il = clock_timestamp()
      from public.stageplot_projects p where p.id = new.project_id and c.user_id = p.user_id and c.email = new.email;
  end if;
  return new;
end $$;
drop trigger if exists cnd_rubrica_visto on public.stageplot_condivisi;
create trigger cnd_rubrica_visto after insert or update of parti on public.stageplot_condivisi for each row execute function public.cnd_rubrica_visto();

-- ═══════════════════════════════════════════════ 3. a chi non si scrive
-- l'impronta serve solo a guardie e blocchi e vale per la CASELLA: via il «+qualcosa»; su Gmail anche i punti, e googlemail.com è gmail.com. La mail va all'indirizzo scritto.
create or replace function public.cnd_impronta_mail(p_email text)
returns text language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(
      case when d in ('gmail.com', 'googlemail.com') then replace(l, '.', '') || '@gmail.com' else l || '@' || d end, 'UTF8')), 'hex')
    from (select split_part(split_part(lower(btrim(p_email)), '@', 1), '+', 1) as l, split_part(lower(btrim(p_email)), '@', 2) as d) x
$$;

-- «No, grazie» si ricorda anche quando la pulizia svuota l'indirizzo dell'invito; se poi la persona accetta un invito di quel titolare, cade
create or replace function public.cnd_mail_rifiuto()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_tit uuid;
begin
  if new.email is null or old.stato = new.stato then return new; end if;
  select p.user_id into v_tit from public.stageplot_projects p where p.id = new.project_id;
  if new.stato = 'rifiutato' then
    -- già dentro il progetto con un altro invito (`cnd_rispondi` chiude il secondo così): non è un «No, grazie»
    if new.user_id is not null and exists (select 1 from public.stageplot_condivisi x where x.project_id = new.project_id and x.user_id = new.user_id and x.stato = 'attivo' and x.id <> new.id) then return new; end if;
    insert into public.stageplot_mail_no (impronta, titolare, perche) values (public.cnd_impronta_mail(new.email), v_tit, 'rifiuto') on conflict do nothing;
  elsif new.stato = 'attivo' then
    delete from public.stageplot_mail_no n where n.impronta = public.cnd_impronta_mail(new.email) and n.titolare = v_tit and n.perche = 'rifiuto';
  end if;
  return new;
end $$;
drop trigger if exists cnd_mail_rifiuto on public.stageplot_condivisi;
create trigger cnd_mail_rifiuto after update of stato on public.stageplot_condivisi for each row execute function public.cnd_mail_rifiuto();
-- i «No» detti prima di oggi, con le regole del trigger: non conta chi, dopo, ha accettato un invito di quel titolare, né il secondo invito di chi era già dentro. Vale anche rilanciando la migrazione
insert into public.stageplot_mail_no (impronta, titolare, perche)
  select public.cnd_impronta_mail(c.email), p.user_id, 'rifiuto' from public.stageplot_condivisi c join public.stageplot_projects p on p.id = c.project_id
   where c.stato = 'rifiutato' and c.email is not null
     and not exists (select 1 from public.stageplot_condivisi x join public.stageplot_projects q on q.id = x.project_id
                      where q.user_id = p.user_id and x.stato in ('attivo', 'tolto', 'uscito') and x.risposto_il > c.risposto_il
                        and (x.user_id = c.user_id or public.cnd_impronta_mail(x.email) = public.cnd_impronta_mail(c.email)))
     and not exists (select 1 from public.stageplot_condivisi x where x.project_id = c.project_id and x.user_id = c.user_id and x.id <> c.id
                        and x.risposto_il <= c.risposto_il and (x.stato = 'attivo' or x.stato in ('tolto', 'uscito') and x.chiuso_il > c.risposto_il)) on conflict do nothing;

-- ═══════════════════════════════════════════════ 4. l'invio (solo service_role: la funzione `condiviso-invita`)
create or replace function public.cnd_mail_codice(p_impronta text)
returns text language sql stable security definer set search_path = '' as $$
  select p_impronta || encode(sha256(convert_to(k.chiave || '|' || p_impronta, 'UTF8')), 'hex') from public.stageplot_mail_chiave k
$$;

-- tutte le guardie, e il posto occupato nello stesso momento
create or replace function public.cnd_mail_prenota(p_uid uuid, p_invito uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare c record; v_imp text; v_riga bigint; v_ev jsonb;
begin
  select x.id, x.email, x.parti, x.scade_il, x.ancora, x.ancora_gruppo, p.title, p.data, p.id as progetto into c
    from public.stageplot_condivisi x join public.stageplot_projects p on p.id = x.project_id
   where x.id = p_invito and p.user_id = p_uid and p.deleted_at is null and x.stato = 'invitato' and x.scade_il > now() and x.email is not null;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not public.cnd_mail_attiva_per(p_uid) then return jsonb_build_object('ok', false, 'errore', 'spento'); end if;
  v_imp := public.cnd_impronta_mail(c.email);
  perform pg_advisory_xact_lock(hashtextextended('cnd-mail', 0));   -- un invio alla volta: i tetti sono esatti
  if exists (select 1 from public.stageplot_mail_inviate i where (i.invito = p_invito or (i.titolare = p_uid and i.impronta = v_imp)) and i.esito <> 'fallita' and i.creata_il > now() - interval '10 minutes') then
    return jsonb_build_object('ok', false, 'errore', 'presto'); end if;
  -- per account e per sito contano anche i tentativi falliti: ognuno è costato una chiamata
  if (select count(*) from public.stageplot_mail_inviate i where i.titolare = p_uid and i.creata_il > now() - interval '1 day') >= 20
     or (select count(*) from public.stageplot_mail_inviate i where i.creata_il > now() - interval '1 day') >= 40 then
    return jsonb_build_object('ok', false, 'errore', 'troppe'); end if;
  -- tutto ciò che riguarda chi riceve: una risposta sola. L'indirizzo finisce scritto nella mail: solo segni da indirizzo vero, e niente punti nel «+qualcosa»
  if split_part(c.email, '@', 1) !~ '^[a-z0-9._+''-]+$' or split_part(c.email, '@', 1) ~ '\+.*\.'
     or exists (select 1 from public.stageplot_mail_no n where n.impronta = v_imp and (n.titolare is null or n.titolare = p_uid))
     or (select count(*) from public.stageplot_mail_inviate i where i.impronta = v_imp and i.esito <> 'fallita' and i.creata_il > now() - interval '1 day') >= 3 then
    return jsonb_build_object('ok', false, 'errore', 'destinatario'); end if;
  insert into public.stageplot_mail_inviate (invito, titolare, impronta) values (p_invito, p_uid, v_imp) returning id into v_riga;
  v_ev := public.cnd_evento(public.cnd_scelta(c.data, c.ancora, c.ancora_gruppo) -> 'stato',
                            (select s.testo from public.stageplot_scheda_sezioni s where s.project_id = c.progetto and s.sezione = 'info'));
  return jsonb_build_object('ok', true, 'riga', v_riga, 'email', c.email, 'chi', public.cnd_titolare(p_uid), 'titolo', public.cnd_testo(c.title, 120), 'data', v_ev -> 'data',
    'parti', to_jsonb(c.parti), 'scade_il', c.scade_il, 'basta', public.cnd_mail_codice(v_imp));
end $$;

create or replace function public.cnd_mail_esito(p_riga bigint, p_ok boolean)
returns void language sql volatile security definer set search_path = '' as $$
  update public.stageplot_mail_inviate set esito = case when p_ok then 'inviata' else 'fallita' end where id = p_riga and esito = 'attesa'
$$;

create or replace function public.cnd_mail_basta(p_codice text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_codice is null or p_codice !~ '^[0-9a-f]{128}$' or p_codice is distinct from public.cnd_mail_codice(left(p_codice, 64)) then return jsonb_build_object('ok', false); end if;
  insert into public.stageplot_mail_no (impronta, titolare, perche) values (left(p_codice, 64), null, 'basta') on conflict do nothing;
  return jsonb_build_object('ok', true);
end $$;

-- ═══════════════════════════════════════════════ 4 bis. cancellazione dell'account (la 0165 trova queste due dal nome)
-- la rubrica propria va via a cascata; qui il suo indirizzo esce da quelle degli altri. `stageplot_mail_no` resta di proposito (chi non vuole mail deve restare protetto),
-- `stageplot_mail_inviate` si pota da sé dopo 30 giorni: tengono solo impronte
create or replace function public.account_cancella_passo_collaboratori(p_uid uuid, p_email text)
returns void language sql volatile security definer set search_path = '' as $$
  delete from public.stageplot_collaboratori c where c.email = p_email
$$;
create or replace function public.account_cancella_scarico_collaboratori(p_uid uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('stageplot_collaboratori', coalesce(jsonb_agg(to_jsonb(c) - 'user_id' order by c.nome, c.id), '[]'::jsonb)) from public.stageplot_collaboratori c where c.user_id = p_uid
$$;

-- ═══════════════════════════════════════════════ 5. permessi
do $p$ declare f record; begin
  for f in select p.oid::regprocedure as firma, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace
            and p.proname in ('cnd_rubrica', 'cnd_rubrica_salva', 'cnd_rubrica_togli', 'cnd_rubrica_visto', 'cnd_mail_rifiuto', 'cnd_mail_attiva_per', 'cnd_impronta_mail', 'cnd_mail_codice', 'cnd_mail_prenota', 'cnd_mail_esito', 'cnd_mail_basta',
                              'account_cancella_passo_collaboratori', 'account_cancella_scarico_collaboratori') loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.firma);
    if f.proname in ('cnd_rubrica', 'cnd_rubrica_salva', 'cnd_rubrica_togli') then execute format('grant execute on function %s to authenticated', f.firma);
    elsif f.proname in ('cnd_mail_prenota', 'cnd_mail_esito', 'cnd_mail_basta') then execute format('grant execute on function %s to service_role', f.firma); end if;
  end loop;
end $p$;

-- ═══════════════════════════════════════════════ 6. pulizie (dalla 0161, con le cose nuove)
create or replace function public.cnd_pota()
returns integer language plpgsql security definer set search_path = '' as $$
declare a integer; b integer;
begin
  with s as (update public.stageplot_condivisi c set stato = 'scaduto', versione = c.versione + 1, chiuso_il = now()
              where c.stato = 'invitato' and c.scade_il <= now() returning c.id, c.project_id)
  insert into public.stageplot_condivisi_eventi (condiviso_id, project_id, cosa) select s.id, s.project_id, 'scaduto' from s;
  get diagnostics a = row_count;
  update public.stageplot_condivisi c set email = null, user_id = null
   where c.stato in ('rifiutato', 'tolto', 'uscito', 'scaduto') and c.chiuso_il < now() - interval '30 days' and (c.email is not null or c.user_id is not null);
  get diagnostics b = row_count;
  delete from public.stageplot_mail_inviate i where i.creata_il < now() - interval '30 days';
  return a + b;
end $$;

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
     -- condivisione con i collaboratori (0161)
     and not exists (select 1 from public.stageplot_condivisi where user_id = p_uid)
     and not exists (select 1 from public.stageplot_condivisi_eventi where chi = p_uid)
     and not exists (select 1 from public.stageplot_condivisi_prova where user_id = p_uid)
     -- collaboratori salvati e mail d'invito (0166)
     and not exists (select 1 from public.stageplot_collaboratori where user_id = p_uid)
     and not exists (select 1 from public.stageplot_mail_inviate where titolare = p_uid)
     and not exists (select 1 from public.stageplot_mail_no where titolare = p_uid)
$$;
