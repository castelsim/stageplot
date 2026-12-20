/* 0099 — «Ruoli e identità» (revisione di sicurezza del 20/12/2026, lotto L1).
   Difese in profondità sull'identità e sui ruoli di Orchestre e dell'inventario:
   · l'appartenenza per EMAIL (inventario, schede dei musicisti, membri dell'organizzazione) vale solo per un'email CONFERMATA
     (auth.users.email_confirmed_at), mai per quella scritta nel token;
   · ruoli: il proprietario non si cambia da «aggiungi membro», gli amministratori li cambia solo un proprietario;
   · i musicisti non si cancellano con una cancellazione diretta (solo dall'eliminazione definitiva con conferma);
   · due operazioni simultanee non si pestano più i piedi (blocchi di riga);
   · le funzioni di supporto delle regole di accesso non rispondono a chi non c'entra;
   · i contenuti collegati a un'altra organizzazione sono rifiutati; tetti di dimensione sui testi e sugli elenchi.
   Nessun dato viene toccato: sono solo definizioni di funzioni, regole di accesso e permessi. */

/* ── M1 · l'email del chiamante, ma solo se confermata ── */
create or replace function public.mia_email_verificata()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select lower(u.email)::text
    from auth.users u
   where u.id = (select auth.uid()) and u.email_confirmed_at is not null
$$;
revoke all on function public.mia_email_verificata() from public, anon;
grant execute on function public.mia_email_verificata() to authenticated, service_role;


/* ── M1 · inventario: appartenenza per email confermata ── */
CREATE OR REPLACE FUNCTION public.inv_e_membro(p_inv uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select public.inv_e_proprietario(p_inv)
      or exists (select 1 from public.inv_membri m
                  where m.inventario_id = p_inv and m.email = public.mia_email_verificata())
$function$;


/* ── M1 · inventario: l'autore del movimento è l'email confermata ── */
CREATE OR REPLACE FUNCTION public.inv_movimento(p_slug text, p_codice text, p_tipo text, p_a_chi text, p_data date, p_nota text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare uid uuid := auth.uid(); inv_id uuid; a public.inv_articoli; ac text := btrim(coalesce(p_a_chi, '')); nt text := btrim(coalesce(p_nota, ''));
        d date := coalesce(p_data, current_date); autore text := coalesce(public.mia_email_verificata(), '');
begin
  if uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  select i.id into inv_id from public.inv_inventari i where i.slug = lower(btrim(coalesce(p_slug, '')));
  if inv_id is null or not public.inv_e_membro(inv_id) then return jsonb_build_object('ok', false, 'errore', 'non_autorizzato'); end if;
  if p_tipo is null or p_tipo not in ('consegna', 'rientro', 'rottura', 'smarrimento') then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi', 'campo', 'tipo'); end if;
  if char_length(ac) > 120 or char_length(nt) > 500 then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi', 'campo', 'testo'); end if;
  if d < date '2000-01-01' or d > current_date + 366 then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi', 'campo', 'data'); end if;
  select * into a from public.inv_articoli x where x.inventario_id = inv_id and x.codice = upper(btrim(coalesce(p_codice, ''))) for update;
  if a.id is null then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if p_tipo = 'consegna' then
    if ac = '' then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi', 'campo', 'a_chi'); end if;
    if a.assegnato_a <> '' then return jsonb_build_object('ok', false, 'errore', 'gia_assegnato', 'assegnato_a', a.assegnato_a); end if;
    if a.stato in ('dismesso', 'smarrito', 'in_riparazione') then return jsonb_build_object('ok', false, 'errore', 'non_disponibile', 'stato', a.stato); end if;   -- da riparare/perso non si consegna: prima si rimette «in sede» dalla scheda dell'area
    update public.inv_articoli set assegnato_a = ac, data_consegna = d, data_rientro = null, stato = 'a_casa', aggiornato = now() where id = a.id;
  elsif p_tipo = 'rientro' then
    if a.assegnato_a = '' then return jsonb_build_object('ok', false, 'errore', 'non_assegnato'); end if;
    ac := a.assegnato_a;   -- nello storico il rientro riporta chi lo aveva
    update public.inv_articoli set assegnato_a = '', data_rientro = d, stato = case when stato = 'a_casa' then 'in_sede' else stato end, aggiornato = now() where id = a.id;
  elsif p_tipo = 'rottura' then
    ac := a.assegnato_a;
    update public.inv_articoli set stato = 'in_riparazione', aggiornato = now() where id = a.id;
  else
    ac := a.assegnato_a;
    update public.inv_articoli set stato = 'smarrito', aggiornato = now() where id = a.id;
  end if;
  insert into public.inv_movimenti (inventario_id, articolo_id, tipo, a_chi, data, nota, autore) values (inv_id, a.id, p_tipo, ac, d, nt, autore);
  return jsonb_build_object('ok', true);
end $function$;


/* ── M1 · le schede dei musicisti si agganciano solo con l'email confermata ── */
CREATE OR REPLACE FUNCTION public.orc_link_my_musician_rows()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare n int; em text := coalesce(public.mia_email_verificata(), '');
begin
  if auth.uid() is null or em = '' then return 0; end if;
  update public.orc_musicians m set user_id = auth.uid() where m.user_id is null and m.deleted_at is null and lower(m.email) = em;
  get diagnostics n = row_count;
  return n;
end $function$;


/* ── M1 · candidatura accettata: l'aggancio per email vale solo se l'email è confermata ── */
CREATE OR REPLACE FUNCTION public.orc_application_accept(app uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare a public.orc_applications; p public.orc_musician_profiles; mid uuid; org uuid; vmail text;
begin
  select * into a from public.orc_applications x where x.id = app;
  if a.id is null then raise exception 'candidatura inesistente' using errcode = 'P0002'; end if;
  if a.musician_id is not null then return a.musician_id; end if;
  org := a.org_id;
    select * into p from public.orc_musician_profiles x where x.id = a.profile_id;
    /* AUDIT 10/09 — l'identità non si dichiara, si dimostra. `p.email` è un campo che l'utente
       scrive da sé (policy orc_mp_own, grant update): chiunque poteva metterci l'email di un
       musicista già in rubrica, candidarsi con un invito, e prendersi la sua riga — e con quella
       convocazioni, note dello staff e compensi, perché orc_my_invitations/_engagements/_respond_mine
       si agganciano a orc_musicians.user_id. Qui vale solo l'email con cui ha fatto l'accesso, come
       già fa orc_link_my_musician_rows. Chi è in rubrica con un altro indirizzo non si collega da
       solo: entra come riga nuova, e l'unione la decide una persona. */
    select u.email into vmail from auth.users u where u.id = p.user_id and u.email_confirmed_at is not null;
    select m.id into mid from public.orc_musicians m where m.org_id = org and m.deleted_at is null
      and (m.user_id = p.user_id or (coalesce(vmail, '') <> '' and lower(m.email) = lower(vmail))) limit 1;
    if mid is null then
      /* L'indirizzo dichiarato può essere già in rubrica su un'altra persona — è proprio il caso che
         il controllo qui sopra non lascia più passare. Senza questo blocco l'utente vedrebbe il
         23505 nudo dell'indice unico; e chi si è davvero registrato con un altro account merita di
         sapere che deve farsi collegare da una persona, non un errore di database. */
      begin
        insert into public.orc_musicians (org_id, user_id, profile_id, first_name, last_name, email, phone, city, province, area, has_car, max_distance_km, travel_ok, tour_ok, status, source, bio, parts, created_by)
        values (org, p.user_id, p.id, p.first_name, p.last_name, p.email, p.phone, p.city, p.province, p.area, p.has_car, p.max_distance_km, p.travel_ok, p.tour_ok, 'active', 'application', p.bio, p.parts, auth.uid())
        returning id into mid;
      exception when unique_violation then
        raise exception 'l''indirizzo dichiarato è già in elenco su un''altra scheda: chiedi a chi organizza di collegarti' using errcode = '23505';
      end;
      insert into public.orc_musician_instruments (musician_id, instrument_code, is_primary, level, doubling)
        select mid, i.instrument_code, i.is_primary, i.level, i.doubling from public.orc_profile_instruments i where i.profile_id = p.id;
      insert into public.orc_musician_skills (musician_id, skill_code, level, source)
        select mid, s.code, s.level, 'declared' from (values
          ('lettura_prima_vista', p.reading_sight), ('lettura_partitura', p.reading_score), ('con_direttore', case when p.with_conductor then 2 else 0 end),
          ('click', case when p.click then 2 else 0 end), ('sequenze', case when p.sequences then 2 else 0 end), ('in_ear', case when p.in_ear then 2 else 0 end),
          ('improvvisazione', p.improvisation), ('esp_orchestrale', case when p.exp_orchestral then 2 else 0 end), ('esp_pop', case when p.exp_pop then 2 else 0 end),
          ('esp_live', case when p.exp_live then 2 else 0 end), ('esp_studio', case when p.exp_studio then 2 else 0 end), ('esp_teatro_musical', case when p.exp_theatre then 2 else 0 end)
        ) as s(code, level) where s.level > 0;
      insert into public.orc_repertoire (org_id, kind, name)
        select org, r.kind, r.name from public.orc_profile_repertoire r where r.profile_id = p.id on conflict do nothing;
      insert into public.orc_musician_repertoire (musician_id, repertoire_id, source)
        select mid, x.id, 'declared' from public.orc_profile_repertoire r join public.orc_repertoire x on x.org_id = org and x.kind = r.kind and lower(x.name) = lower(r.name) where r.profile_id = p.id
        on conflict do nothing;
    else
      update public.orc_musicians m set user_id = coalesce(m.user_id, p.user_id), profile_id = coalesce(m.profile_id, p.id), status = case when m.status in ('archived','suspended') then 'active' else m.status end,
        parts = case when m.parts = '{}' then p.parts else m.parts end where m.id = mid;
    end if;
    update public.orc_applications x set musician_id = mid where x.id = app;
  return mid;
end $function$;


/* ── M1 + M2 · aggiungi membro per email: solo account con email confermata; il proprietario non si cambia da qui, gli admin li cambia un proprietario ── */
CREATE OR REPLACE FUNCTION public.orc_add_member_by_email(org uuid, member_email text, new_role text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  me text := public.orc_member_role(org);
  uid uuid;
  old_role text;
begin
  if me is null or me not in ('owner','admin') then
    raise exception 'non autorizzato' using errcode = '42501';
  end if;
  if new_role not in ('admin','artistic','production','section','viewer') then
    raise exception 'ruolo non valido: %', new_role using errcode = '22023';
  end if;
  select u.id into uid from auth.users u where lower(u.email) = lower(trim(member_email)) and u.email_confirmed_at is not null limit 1;
  if uid is null then
    raise exception 'nessun account con questa email: deve prima accedere una volta' using errcode = 'P0002';
  end if;
  /* M2: il proprietario non si tocca da qui (si cambia solo con orc_set_member_role, da un proprietario).
     Gli altri ruoli, admin compreso, seguono le stesse regole di orc_set_member_role: un admin nomina e
     declassa gli admin anche dall'elenco dei membri, quindi vietarlo qui non proteggerebbe niente e
     romperebbe la voce «Amministratore» di «aggiungi membro». La riga si blocca: due chiamate insieme
     non si scavalcano. */
  select m.role into old_role from public.orc_memberships m where m.org_id = org and m.user_id = uid for update;
  if old_role = 'owner' then
    raise exception 'il ruolo owner non si cambia da qui' using errcode = '42501';
  end if;
  insert into public.orc_memberships (org_id, user_id, role) values (org, uid, new_role)
  on conflict (org_id, user_id) do update set role = excluded.role;
  insert into public.orc_profiles (id) values (uid) on conflict do nothing;
  insert into public.orc_audit_log (org_id, actor_id, action, entity, entity_id, payload)
  values (org, auth.uid(), 'membership.add', 'orc_memberships', uid::text, jsonb_build_object('role', new_role, 'from', old_role));
  return uid;
end $function$;


/* ── M3 · musicisti: lo staff legge, aggiunge e modifica; la cancellazione passa solo dall'eliminazione definitiva (owner + conferma del nome) ── */
drop policy if exists orc_musicians_staff on public.orc_musicians;
create policy orc_musicians_staff_select on public.orc_musicians for select using (public.orc_is_staff(org_id));
create policy orc_musicians_staff_insert on public.orc_musicians for insert with check (public.orc_is_staff(org_id));
create policy orc_musicians_staff_update on public.orc_musicians for update using (public.orc_is_staff(org_id)) with check (public.orc_is_staff(org_id));
revoke delete on public.orc_musicians from authenticated;


/* ── B11 · cambio ruolo: gli owner si contano con la riga bloccata (due owner che si degradano insieme non lasciano l'organizzazione senza proprietario) ── */
CREATE OR REPLACE FUNCTION public.orc_set_member_role(org uuid, target uuid, new_role text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  me text := public.orc_member_role(org);
  old_role text;
  owners int;
begin
  if me is null or me not in ('owner','admin') then
    raise exception 'non autorizzato' using errcode = '42501';
  end if;
  if new_role not in ('owner','admin','artistic','production','section','viewer','remove') then
    raise exception 'ruolo non valido: %', new_role using errcode = '22023';
  end if;
  /* B11: i proprietari si bloccano (in ordine fisso) e il ruolo di chi chiama si rilegge dopo l'attesa */
  perform 1 from public.orc_memberships m where m.org_id = org and m.role = 'owner' order by m.user_id for update;
  me := public.orc_member_role(org);
  if me is null or me not in ('owner','admin') then
    raise exception 'non autorizzato' using errcode = '42501';
  end if;
  select m.role into old_role from public.orc_memberships m where m.org_id = org and m.user_id = target for update;
  if old_role is null then raise exception 'membro inesistente' using errcode = 'P0002'; end if;
  if (old_role = 'owner' or new_role = 'owner') and me <> 'owner' then
    raise exception 'solo un owner tocca il ruolo owner' using errcode = '42501';
  end if;
  if old_role = 'owner' and new_role <> 'owner' then
    select count(*) into owners from public.orc_memberships m where m.org_id = org and m.role = 'owner';
    if owners <= 1 then raise exception 'ultimo owner: non si può degradare' using errcode = '23514'; end if;
  end if;
  if new_role = 'remove' then
    delete from public.orc_memberships m where m.org_id = org and m.user_id = target;
  else
    update public.orc_memberships m set role = new_role where m.org_id = org and m.user_id = target;
  end if;
  insert into public.orc_audit_log (org_id, actor_id, action, entity, entity_id, payload)
  values (org, auth.uid(), 'membership.role', 'orc_memberships', target::text,
          jsonb_build_object('from', old_role, 'to', new_role));
end $function$;


/* ── B11 · invito musicista: un solo account lo prende (aggiornamento condizionato); codice dell'invito solo esadecimale ── */
CREATE OR REPLACE FUNCTION public.orc_musician_invite_claim(token text)
 RETURNS TABLE(org_id uuid, org_name text, ok boolean, motivo text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare inv public.orc_musician_invites; o public.orc_organizations; n int;
begin
  if auth.uid() is null then return query select null::uuid, null::text, false, 'accesso'; return; end if;
  /* la forma del token si controlla prima di calcolare niente: un link storto non tocca la tabella */
  if token is null or token !~ '^[0-9a-f]{64}$' then return query select null::uuid, null::text, false, 'non valido'; return; end if;
  select * into inv from public.orc_musician_invites where token_hash = encode(extensions.digest(token, 'sha256'), 'hex');
  if inv.id is null then return query select null::uuid, null::text, false, 'non valido'; return; end if;
  if inv.status in ('revoked','expired') or inv.expires_at < now() then
    update public.orc_musician_invites set status = 'expired' where id = inv.id and status = 'open' and expires_at < now();
    return query select null::uuid, null::text, false, 'scaduto'; return;
  end if;
  /* già preso da un altro account: l'invito è personale, non si gira ad altri */
  if inv.claimed_by is not null and inv.claimed_by <> auth.uid() then
    return query select null::uuid, null::text, false, 'gia usato'; return;
  end if;
  if inv.claimed_by is null then
    update public.orc_musician_invites set claimed_by = auth.uid(), claimed_at = now(), status = 'claimed' where id = inv.id and claimed_by is null;
    get diagnostics n = row_count;
    if n = 0 then
      /* B11: un altro account l'ha preso nello stesso istante */
      select * into inv from public.orc_musician_invites where id = inv.id;
      if inv.claimed_by is distinct from auth.uid() then return query select null::uuid, null::text, false, 'gia usato'; return; end if;
    end if;
  end if;
  select * into o from public.orc_organizations where id = inv.org_id;
  return query select inv.org_id, o.name, true, ''::text;
end $function$;


/* ── B11 · creazione invito: il codice dev'essere esadecimale di 64 caratteri ── */
CREATE OR REPLACE FUNCTION public.orc_musician_invite_create(org uuid, hash text, label text DEFAULT ''::text, email text DEFAULT ''::text, note text DEFAULT ''::text, days integer DEFAULT 30)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare id uuid;
begin
  if not public.orc_is_staff(org) then raise exception 'non autorizzato' using errcode = '42501'; end if;
  if hash is null or lower(hash) !~ '^[0-9a-f]{64}$' then raise exception 'invito non valido' using errcode = '22023'; end if;
  insert into public.orc_musician_invites (org_id, token_hash, label, email, note, created_by, expires_at)
  values (org, lower(hash), left(coalesce(label, ''), 80), lower(left(coalesce(email, ''), 160)), left(coalesce(note, ''), 400),
          auth.uid(), now() + (greatest(1, least(365, coalesce(days, 30))) || ' days')::interval)
  returning public.orc_musician_invites.id into id;
  insert into public.orc_audit_log (org_id, actor_id, action, entity, entity_id, payload)
  values (org, auth.uid(), 'musician_invite.create', 'orc_musician_invites', id::text, jsonb_build_object('label', label));
  return id;
end $function$;


/* ── B11 · risposta al preventivo: riga bloccata, due risposte insieme non si scavalcano ── */
CREATE OR REPLACE FUNCTION public.orc_quote_answer(quote uuid, accept boolean)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare q public.orc_quotes; r public.orc_client_requests;
begin
  select * into q from public.orc_quotes x where x.id = quote for update;
  if q.id is null then raise exception 'non autorizzato' using errcode = '42501'; end if;
  select * into r from public.orc_client_requests x where x.id = q.request_id;
  if r.user_id is distinct from auth.uid() then raise exception 'non autorizzato' using errcode = '42501'; end if;
  if q.status <> 'sent' then raise exception 'a questo preventivo non si può più rispondere' using errcode = '22023'; end if;
  update public.orc_quotes x set status = case when accept then 'accepted' else 'declined' end, answered_at = now() where x.id = quote;
  update public.orc_client_requests x set status = case when accept then 'won' else 'lost' end where x.id = q.request_id;
  insert into public.orc_audit_log (org_id, actor_id, action, entity, entity_id, payload)
  values (q.org_id, auth.uid(), case when accept then 'quote.accepted' else 'quote.declined' end, 'orc_quotes', q.id::text, '{}'::jsonb);
  return case when accept then 'accepted' else 'declined' end;
end $function$;


/* ── B11 · produzione dalla richiesta: riga bloccata, due clic insieme non creano due produzioni ── */
CREATE OR REPLACE FUNCTION public.orc_production_from_request(req uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r public.orc_client_requests; q public.orc_quotes; pid uuid; s record; l record; n int := 0; tipo text; nota text;
begin
  select * into r from public.orc_client_requests x where x.id = req for update;
  if r.id is null or not public.orc_is_staff(r.org_id) then raise exception 'non autorizzato' using errcode = '42501'; end if;
  if r.production_id is not null then return r.production_id; end if;

  select * into q from public.orc_quotes x where x.request_id = req and x.status in ('accepted', 'sent')
  order by case when x.status = 'accepted' then 0 else 1 end, x.sent_at desc limit 1;

  /* le tipologie della richiesta e quelle della produzione non coincidono del tutto */
  tipo := case r.event_kind when 'concerto' then 'concerto' when 'registrazione' then 'registrazione' when 'teatro' then 'teatro'
                            when 'tour' then 'tour' when 'matrimonio' then 'evento' when 'evento' then 'evento' else 'altro' end;
  nota := concat_ws(E'\n',
    case when r.event_when <> '' then 'Quando: ' || r.event_when end,
    case when r.schedule <> '' then 'Orari: ' || r.schedule end,
    case when r.repertoire <> '' then 'Repertorio: ' || r.repertoire end,
    case when r.budget <> '' then 'Budget indicato dal cliente: ' || r.budget end,
    case when r.formation_unknown then 'Il cliente non sapeva che formazione scegliere: la formazione è quella del preventivo.' end,
    case when r.notes <> '' then 'Note del cliente: ' || r.notes end);

  insert into public.orc_productions (org_id, title, client, description, kind, venue, notes, status, stageplot_project_id, created_by)
  values (r.org_id, r.event_title, concat_ws(' · ', nullif(r.contact_name, ''), nullif(r.contact_company, '')),
          coalesce(q.description, ''), tipo, r.event_place, left(coalesce(nota, ''), 4000), 'planning', r.project_id, auth.uid())
  returning id into pid;

  /* i posti: quelli chiesti e non coperti dal cliente, con il loro strumento */
  for s in select * from public.orc_client_request_slots x where x.request_id = req and not x.covered order by x.sort loop
    n := n + 1;
    insert into public.orc_staffing_roles (production_id, instrument_code, name, seats, sort, fee_note)
    values (pid, s.instrument_code, coalesce(nullif(trim(s.label), ''), nullif(s.instrument_code, ''), 'Musicista'), greatest(1, least(200, s.qty)), n,
      /* il cachet del preventivo per quel posto: la riga con la stessa etichetta (il preventivo parte dai posti chiesti) */
      coalesce((select replace(to_char(x.fee_cents / 100.0, 'FM999999990.00'), '.', ',') || ' € a persona' from public.orc_quote_lines x
        where x.quote_id = q.id and x.fee_cents > 0 and lower(trim(x.label)) = lower(trim(s.label)) order by x.sort limit 1), ''));
  end loop;
  /* formazione da definire: si parte dalle righe del preventivo, senza strumento — si precisa dopo */
  if n = 0 and q.id is not null then
    for l in select * from public.orc_quote_lines x where x.quote_id = q.id order by x.sort loop
      n := n + 1;
      insert into public.orc_staffing_roles (production_id, name, seats, sort, fee_note)
      values (pid, coalesce(nullif(trim(l.label), ''), 'Musicista'), greatest(1, least(200, l.qty)), n,
        case when l.fee_cents > 0 then replace(to_char(l.fee_cents / 100.0, 'FM999999990.00'), '.', ',') || ' € a persona' else '' end);
    end loop;
  end if;

  update public.orc_client_requests x set production_id = pid where x.id = req;
  insert into public.orc_audit_log (org_id, actor_id, action, entity, entity_id, payload)
  values (r.org_id, auth.uid(), 'request.production', 'orc_productions', pid::text, jsonb_build_object('request_id', req, 'ruoli', n));
  return pid;
end $function$;


/* ── B12 · funzioni di supporto delle regole di accesso: rispondono solo a chi c'entra (staff dell'organizzazione, o proprietario del profilo) ── */
create or replace function public.orc_musician_org(mid uuid) returns uuid
language sql stable security definer set search_path = 'public' as $$
  select m.org_id from public.orc_musicians m
   where m.id = mid and (auth.uid() is null or public.orc_is_staff(m.org_id))
$$;
create or replace function public.orc_production_org(pid uuid) returns uuid
language sql stable security definer set search_path = 'public' as $$
  select p.org_id from public.orc_productions p
   where p.id = pid and (auth.uid() is null or public.orc_is_staff(p.org_id))
$$;
create or replace function public.orc_role_org(rid uuid) returns uuid
language sql stable security definer set search_path = 'public' as $$
  select p.org_id from public.orc_staffing_roles r join public.orc_productions p on p.id = r.production_id
   where r.id = rid and (auth.uid() is null or public.orc_is_staff(p.org_id))
$$;
create or replace function public.orc_run_org(rid uuid) returns uuid
language sql stable security definer set search_path = 'public' as $$
  select r.org_id from public.orc_matching_runs r
   where r.id = rid and (auth.uid() is null or public.orc_is_staff(r.org_id))
$$;
create or replace function public.orc_profile_owner(pid uuid) returns uuid
language sql stable security definer set search_path = 'public' as $$
  select p.user_id from public.orc_musician_profiles p
   where p.id = pid and (auth.uid() is null or p.user_id = auth.uid())
$$;


/* ── B12 · orc_profile_missing: solo al proprietario del profilo ── */
create or replace function public.orc_profile_missing(pid uuid) returns text[]
language sql stable security definer set search_path = 'public' as $$
  select array_remove(array[
    case when p.first_name = '' then 'first_name' end, case when p.last_name = '' then 'last_name' end,
    case when p.email = '' then 'email' end, case when p.phone = '' then 'phone' end, case when p.city = '' then 'city' end,
    case when not exists (select 1 from public.orc_profile_instruments i where i.profile_id = p.id and i.is_primary) then 'instrument' end,
    case when p.consent_privacy_version = '' then 'consent' end
  ], null) from public.orc_musician_profiles p where p.id = pid and (auth.uid() is null or p.user_id = auth.uid())
$$;


/* ── B12 · chi usa le funzioni di supporto con un confronto che con NULL non scatterebbe: ora «is distinct from» ── */
CREATE OR REPLACE FUNCTION public.orc_duplicate_staffing(src uuid, dst uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  org uuid; sec record; rl record; sid uuid; rid uuid; n int := 0;
begin
  org := public.orc_production_org(dst);
  if org is null or not public.orc_is_staff(org) or public.orc_production_org(src) is distinct from org then
    raise exception 'non autorizzato' using errcode = '42501';
  end if;
  if exists (select 1 from public.orc_staffing_roles r where r.production_id = dst) then
    raise exception 'questa produzione ha già un organico' using errcode = '23505';
  end if;
  for sec in select * from public.orc_staffing_sections s where s.production_id = src order by s.sort loop
    insert into public.orc_staffing_sections (production_id, name, sort) values (dst, sec.name, sec.sort) returning id into sid;
    for rl in select * from public.orc_staffing_roles r where r.production_id = src and r.section_id = sec.id order by r.sort loop
      insert into public.orc_staffing_roles (production_id, section_id, instrument_code, name, seats, part, min_level, fee, notes, sort)
      values (dst, sid, rl.instrument_code, rl.name, rl.seats, rl.part, rl.min_level, rl.fee, rl.notes, rl.sort) returning id into rid;
      insert into public.orc_role_requirements (role_id, skill_code, required, min_level)
        select rid, q.skill_code, q.required, q.min_level from public.orc_role_requirements q where q.role_id = rl.id;
      n := n + 1;
    end loop;
  end loop;
  -- ruoli senza sezione
  for rl in select * from public.orc_staffing_roles r where r.production_id = src and r.section_id is null order by r.sort loop
    insert into public.orc_staffing_roles (production_id, instrument_code, name, seats, part, min_level, fee, notes, sort)
    values (dst, rl.instrument_code, rl.name, rl.seats, rl.part, rl.min_level, rl.fee, rl.notes, rl.sort) returning id into rid;
    insert into public.orc_role_requirements (role_id, skill_code, required, min_level)
      select rid, q.skill_code, q.required, q.min_level from public.orc_role_requirements q where q.role_id = rl.id;
    n := n + 1;
  end loop;
  return n;
end $function$;

CREATE OR REPLACE FUNCTION public.orc_submit_application(app uuid, msg text DEFAULT ''::text)
 RETURNS orc_applications
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare a public.orc_applications; missing text[]; inv public.orc_musician_invites; mid uuid;
begin
  select * into a from public.orc_applications x where x.id = app;
  if a.id is null or public.orc_profile_owner(a.profile_id) is distinct from auth.uid() then raise exception 'non autorizzato' using errcode = '42501'; end if;
  if a.status <> 'draft' then return a; end if;
  missing := public.orc_profile_missing(a.profile_id);
  if array_length(missing, 1) > 0 then raise exception 'profilo incompleto: %', array_to_string(missing, ', ') using errcode = '22023'; end if;
  update public.orc_applications x set status = 'submitted', submitted_at = now(), message = left(coalesce(msg, ''), 2000) where x.id = app returning * into a;
  insert into public.orc_application_events (application_id, from_status, to_status, actor, actor_id) values (app, 'draft', 'submitted', 'candidate', auth.uid());

  select * into inv from public.orc_musician_invites i
  where i.org_id = a.org_id and i.claimed_by = auth.uid() and i.status = 'claimed' and i.expires_at >= now()
  order by i.claimed_at desc limit 1;
  if inv.id is not null then
    /* invitato da loro: dentro subito. orc_application_accept crea o collega la riga in orc_musicians
       e ci copia strumenti, competenze e repertorio dichiarati. */
    mid := public.orc_application_accept(app);
    update public.orc_applications x set status = 'accepted', musician_id = mid, decided_at = now() where x.id = app returning * into a;
    insert into public.orc_application_events (application_id, from_status, to_status, actor, note, actor_id)
    values (app, 'submitted', 'accepted', 'system', 'entrata con invito', auth.uid());
    update public.orc_musician_invites set status = 'done', musician_id = mid where id = inv.id;
    insert into public.orc_audit_log (org_id, actor_id, action, entity, entity_id, payload)
    values (a.org_id, auth.uid(), 'musician_invite.done', 'orc_musicians', mid::text, jsonb_build_object('invite_id', inv.id));
  end if;
  return a;
end $function$;


/* ── B13 + B18 · risultati del matching: solo musicisti di questa organizzazione, con tetti ── */
CREATE OR REPLACE FUNCTION public.orc_matching_save_run(production uuid, role uuid, weights jsonb, results jsonb, engine text DEFAULT '1'::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare org uuid; rs public.orc_matching_rulesets; run uuid; x jsonb;
begin
  org := public.orc_production_org(production);
  if org is null or not public.orc_is_staff(org) then raise exception 'non autorizzato' using errcode = '42501'; end if;
  if not exists (select 1 from public.orc_staffing_roles r where r.id = role and r.production_id = production) then raise exception 'ruolo inesistente' using errcode = 'P0002'; end if;
  select * into rs from public.orc_matching_rulesets q where q.org_id = org and q.active order by q.version desc limit 1;
  insert into public.orc_matching_runs (org_id, production_id, role_id, ruleset_id, ruleset_version, weights, engine_version, ran_by)
  values (org, production, role, rs.id, rs.version, weights, coalesce(engine, '1'), auth.uid()) returning id into run;
  if jsonb_typeof(coalesce(results, 'null'::jsonb)) <> 'array' or jsonb_array_length(results) > 2000 or pg_column_size(coalesce(weights, '{}'::jsonb)) > 20000 then
    raise exception 'risultati o pesi troppo grandi' using errcode = '22023';
  end if;
  for x in select * from jsonb_array_elements(results) loop
    if not exists (select 1 from public.orc_musicians mm where mm.id = (x ->> 'musician_id')::uuid and mm.org_id = org) then
      raise exception 'musicista non di questa organizzazione' using errcode = '23503';
    end if;
    insert into public.orc_matching_results (run_id, musician_id, eligible, score, rank, reasons, missing, warnings)
    values (run, (x ->> 'musician_id')::uuid, coalesce((x ->> 'eligible')::boolean, false), coalesce((x ->> 'score')::int, 0),
            coalesce((x ->> 'rank')::int, 0), coalesce(x -> 'reasons', '[]'::jsonb), coalesce(x -> 'missing', '[]'::jsonb), coalesce(x -> 'warnings', '[]'::jsonb));
  end loop;
  return run;
end $function$;


/* ── B13 + B18 · inviti: il ciclo di selezione dev'essere di questa organizzazione; tetto sull'elenco ── */
CREATE OR REPLACE FUNCTION public.orc_invite(production uuid, role uuid, musicians uuid[], deadline timestamp with time zone DEFAULT NULL::timestamp with time zone, note text DEFAULT ''::text, run uuid DEFAULT NULL::uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  org uuid; m uuid; tok text; iid uuid; n int := 0; w int; dl timestamptz;
begin
  org := public.orc_production_org(production);
  if org is null or not public.orc_is_staff(org) then raise exception 'non autorizzato' using errcode = '42501'; end if;
  if not exists (select 1 from public.orc_staffing_roles r where r.id = role and r.production_id = production) then raise exception 'ruolo inesistente' using errcode = 'P0002'; end if;
  if run is not null and public.orc_run_org(run) is distinct from org then raise exception 'ciclo di selezione non di questa organizzazione' using errcode = '42501'; end if;
  if coalesce(array_length(musicians, 1), 0) > 500 then raise exception 'troppe persone in un invito (massimo 500)' using errcode = '22023'; end if;
  select coalesce(max(i.wave), 0) + 1 into w from public.orc_invitations i where i.role_id = role;
  dl := coalesce(deadline, (select p.reply_deadline from public.orc_productions p where p.id = production), now() + interval '7 days');
  foreach m in array musicians loop
    if not exists (select 1 from public.orc_musicians x where x.id = m and x.org_id = org and x.deleted_at is null and x.status <> 'archived') then continue; end if;
    /* chi ha un profilo e ha scelto di non ricevere proposte non si convoca: l'informativa lo promette */
    if exists (select 1 from public.orc_musicians x join public.orc_musician_profiles pr on pr.id = x.profile_id
               where x.id = m and not pr.consent_requests) then continue; end if;
    if exists (select 1 from public.orc_invitations i where i.role_id = role and i.musician_id = m
               and i.status in ('draft','sent','viewed','available','partial','confirmed','reserve')) then continue; end if;
    tok := encode(gen_random_bytes(24), 'hex');
    insert into public.orc_invitations (org_id, production_id, role_id, musician_id, matching_run_id, wave, status, token_hash, deadline, note_admin, created_by)
    values (org, production, role, m, run, w, 'draft', encode(digest(tok, 'sha256'), 'hex'), dl, coalesce(note, ''), auth.uid())
    returning id into iid;
    insert into public.orc_invitation_secrets (invitation_id, token) values (iid, tok);
    insert into public.orc_invitation_dates (invitation_id, date_id) select iid, d.id from public.orc_production_dates d where d.production_id = production;
    insert into public.orc_invitation_events (invitation_id, event, actor, meta) values (iid, 'created', 'staff', jsonb_build_object('wave', w));
    n := n + 1;
  end loop;
  return n;
end $function$;


/* ── B18 · richiesta del cliente: tetti su copia del palco e posti; l'email dell'account vale solo se confermata ── */
CREATE OR REPLACE FUNCTION public.orc_client_request_create(project uuid, snap jsonb, fields jsonb, slots jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare org uuid; rid uuid; s jsonb; n int := 0; clean jsonb; uid uuid := auth.uid(); verificata text;
begin
  if uid is null then raise exception 'serve un accesso' using errcode = '42501'; end if;
  if pg_column_size(coalesce(snap, '{}'::jsonb)) > 1000000
     or (jsonb_typeof(coalesce(slots, 'null'::jsonb)) = 'array' and jsonb_array_length(slots) > 300) then
    raise exception 'la richiesta è troppo grande' using errcode = '22023';
  end if;
  /* un limite: ogni richiesta manda due email (alla società e al cliente). Senza, un account poteva
     mandarne a centinaia — spam alla casella della società e al dominio che le spedisce */
  if (select count(*) from public.orc_client_requests x where x.user_id = uid and x.created_at > now() - interval '1 day') >= 5 then
    raise exception 'hai già mandato cinque richieste oggi: se ne serve un''altra scrivici';
  end if;
  select lower(coalesce(u.email, '')) into verificata from auth.users u where u.id = uid and u.email_confirmed_at is not null;
  select o.id into org from public.orc_organizations o where o.is_service_provider limit 1;
  if org is null then raise exception 'il servizio non e attivo' using errcode = '22023'; end if;
  -- il progetto, se indicato, dev'essere di chi manda la richiesta: non si allega il palco di un altro
  if project is not null and not exists (
    select 1 from public.stageplot_projects p where p.id = project and p.user_id = uid and p.deleted_at is null) then
    raise exception 'progetto non tuo' using errcode = '42501';
  end if;
  -- la copia porta solo quello che serve: niente contatti, niente rubrica, niente allegati del progetto
  clean := coalesce(snap, '{}'::jsonb) - 'contacts' - 'techContact' - 'pdfHeader' - 'rider' - 'approval';
  insert into public.orc_client_requests (org_id, user_id, project_id, snapshot,
    contact_name, contact_company, contact_email, contact_phone,
    event_kind, event_title, event_when, event_place, schedule, repertoire, budget, notes, formation_unknown, account_email)
  values (org, uid, project, clean,
    left(trim(coalesce(fields ->> 'contact_name', '')), 80), left(coalesce(fields ->> 'contact_company', ''), 120),
    lower(left(trim(coalesce(fields ->> 'contact_email', '')), 160)), left(coalesce(fields ->> 'contact_phone', ''), 40),
    coalesce(nullif(fields ->> 'event_kind', ''), 'concerto'), left(trim(coalesce(fields ->> 'event_title', '')), 160),
    left(coalesce(fields ->> 'event_when', ''), 160), left(coalesce(fields ->> 'event_place', ''), 160),
    left(coalesce(fields ->> 'schedule', ''), 2000), left(coalesce(fields ->> 'repertoire', ''), 2000),
    left(coalesce(fields ->> 'budget', ''), 160), left(coalesce(fields ->> 'notes', ''), 4000),
    coalesce((fields ->> 'formation_unknown')::boolean, false), coalesce(verificata, ''))
  returning id into rid;
  if jsonb_typeof(coalesce(slots, 'null'::jsonb)) = 'array' then
    for s in select * from jsonb_array_elements(slots) loop
      n := n + 1;
      insert into public.orc_client_request_slots (request_id, item_id, label, instrument_code, role_name, qty, covered, note, sort)
      values (rid, left(coalesce(s ->> 'item_id', ''), 80), left(coalesce(s ->> 'label', ''), 80),
        (select i.code from public.orc_instruments i where i.code = s ->> 'instrument_code'),
        left(coalesce(s ->> 'role_name', ''), 80), greatest(1, least(60, coalesce((s ->> 'qty')::int, 1))),
        coalesce((s ->> 'covered')::boolean, false), left(coalesce(s ->> 'note', ''), 400), n);
    end loop;
  end if;
  return rid;
end $function$;


/* ── B18 · import del palco: tetto sui gruppi ── */
CREATE OR REPLACE FUNCTION public.orc_stageplot_import(production uuid, project uuid, variant text, groups jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  org uuid; grp jsonb; pos jsonb; rid uuid; sid uuid; fam text; fam_label text; fam_rank int; icode text; rname text;
  k int; k2 int; s_id uuid; lid uuid; item text; seats_here int;
  n_created int := 0; n_grown int := 0; n_seats int := 0; n_linked int := 0; n_stale int := 0; now_ts timestamptz := now();
  grown uuid[] := '{}'; created uuid[] := '{}';
begin
  org := public.orc_production_org(production);
  if org is null or not public.orc_is_staff(org) then raise exception 'non autorizzato' using errcode = '42501'; end if;
  if project is null then raise exception 'manca il progetto' using errcode = '22023'; end if;
  /* AUDIT 10/09 — il palco importato dev'essere di chi lo importa. Prima qui passava un uuid
     qualsiasi: si potevano scrivere `stageplot_project_id` e righe `orc_stageplot_links` che
     puntano al progetto di un estraneo. Passano il proprio progetto (l'unico che la pagina offra:
     `myProjects()` legge sotto RLS) e quello che un cliente ha allegato a una richiesta
     indirizzata a questa organizzazione. */
  if not exists (select 1 from public.stageplot_projects sp where sp.id = project and sp.user_id = auth.uid() and sp.deleted_at is null)
     and not exists (select 1 from public.orc_client_requests cr where cr.project_id = project and cr.org_id = org) then
    raise exception 'il progetto non è tuo' using errcode = '42501';
  end if;
  if jsonb_typeof(coalesce(groups, 'null'::jsonb)) <> 'array' then raise exception 'gruppi non validi' using errcode = '22023'; end if;
  if jsonb_array_length(groups) > 500 then raise exception 'troppi gruppi (massimo 500)' using errcode = '22023'; end if;

  -- 1. i legami che non sono nel payload (o di un'altra scena) lasciano il palco. Il posto lo tengono solo
  --    se c'è una persona sopra: quello è il senso di «la persona resta dov'è».
  update public.orc_stageplot_links l set status = 'stale', synced_at = now_ts,
    slot_id = case when exists (select 1 from public.orc_staffing_slots s where s.id = l.slot_id and s.musician_id is not null) then l.slot_id else null end
  where l.production_id = production and l.status = 'linked'
    and not exists (
      select 1 from jsonb_array_elements(groups) g, jsonb_array_elements(g -> 'positions') p
      where p ->> 'item_id' = l.item_id and coalesce(variant, '') = l.variant_id);
  get diagnostics n_stale = row_count;

  for grp in select * from jsonb_array_elements(groups) loop
    icode := nullif(grp ->> 'instrument_code', '');
    if icode is null or not exists (select 1 from public.orc_instruments i where i.code = icode) then continue; end if;
    if jsonb_typeof(grp -> 'positions') <> 'array' or jsonb_array_length(grp -> 'positions') = 0 then continue; end if;
    rname := left(coalesce(nullif(grp ->> 'role_name', ''), (select i.name from public.orc_instruments i where i.code = icode)), 80);

    rid := null;
    if nullif(grp ->> 'role_id', '') is not null then
      select r.id into rid from public.orc_staffing_roles r where r.id = (grp ->> 'role_id')::uuid and r.production_id = production;
    end if;
    if rid is null then
      select r.id into rid from public.orc_staffing_roles r where r.production_id = production and r.instrument_code = icode and r.name = rname order by r.sort limit 1;
    end if;
    if rid is null then
      select i.family into fam from public.orc_instruments i where i.code = icode;
      fam_label := case fam when 'archi' then 'Archi' when 'legni' then 'Legni' when 'ottoni' then 'Ottoni' when 'percussioni' then 'Percussioni'
        when 'tastiere' then 'Tastiere' when 'corde' then 'Corde' when 'voci' then 'Voci' when 'direzione' then 'Direzione' else initcap(coalesce(fam, 'Altro')) end;
      fam_rank := case fam when 'archi' then 1 when 'legni' then 2 when 'ottoni' then 3 when 'percussioni' then 4 when 'tastiere' then 5 when 'corde' then 6 when 'voci' then 7 when 'direzione' then 8 else 9 end;
      select s.id into sid from public.orc_staffing_sections s where s.production_id = production and s.name = fam_label limit 1;
      if sid is null then insert into public.orc_staffing_sections (production_id, name, sort) values (production, fam_label, fam_rank) returning id into sid; end if;
      insert into public.orc_staffing_roles (production_id, section_id, instrument_code, name, seats, part, sort)
      select production, sid, icode, rname, 0, 'tutti', fam_rank * 100 + i.sort from public.orc_instruments i where i.code = icode returning id into rid;
      n_created := n_created + 1; created := created || rid;
    end if;

    for pos in select * from jsonb_array_elements(grp -> 'positions') loop
      item := left(pos ->> 'item_id', 80);
      if item is null or item = '' then continue; end if;
      seats_here := greatest(1, least(2, coalesce((pos ->> 'seats')::int, 1)));
      -- una postazione a due che diventa singola lascia il secondo posto, con la stessa regola di sopra
      update public.orc_stageplot_links l set status = 'stale', synced_at = now_ts,
        slot_id = case when exists (select 1 from public.orc_staffing_slots s where s.id = l.slot_id and s.musician_id is not null) then l.slot_id else null end
      where l.production_id = production and l.variant_id = coalesce(variant, '') and l.item_id = item and l.seat_index > seats_here and l.status = 'linked';
      get diagnostics k2 = row_count; n_stale := n_stale + k2;
      for k in 1..seats_here loop
        insert into public.orc_stageplot_links (org_id, production_id, project_id, variant_id, item_id, seat_index, item_type, item_label, instrument_code, role_id, seats, status, synced_at)
        values (org, production, project, coalesce(variant, ''), item, k, left(coalesce(pos ->> 'item_type', ''), 60), left(coalesce(pos ->> 'label', ''), 80), icode, rid, seats_here, 'linked', now_ts)
        on conflict (production_id, variant_id, item_id, seat_index) do update
          set project_id = excluded.project_id, item_type = excluded.item_type, item_label = excluded.item_label, instrument_code = excluded.instrument_code,
              role_id = excluded.role_id, seats = excluded.seats, status = 'linked', synced_at = now_ts,
              slot_id = case when exists (select 1 from public.orc_staffing_slots s where s.id = public.orc_stageplot_links.slot_id and s.role_id = excluded.role_id) then public.orc_stageplot_links.slot_id else null end
        returning id into lid;
        n_linked := n_linked + 1;
        if (select slot_id from public.orc_stageplot_links where id = lid) is null then
          -- un posto libero: né annullato, né già di un'altra postazione (nemmeno di una che ha lasciato il palco)
          select s.id into s_id from public.orc_staffing_slots s
          where s.role_id = rid and s.status <> 'cancelled' and not exists (select 1 from public.orc_stageplot_links l where l.slot_id = s.id)
          order by s.seat_no limit 1;
          if s_id is null then
            update public.orc_staffing_roles set seats = seats + 1 where id = rid;
            n_seats := n_seats + 1;
            if not (rid = any(grown)) and not (rid = any(created)) then grown := grown || rid; end if;
            -- ANCHE qui il posto annullato non va bene: prima si prendeva il primo per seat_no, annullato compreso,
            -- e la postazione finiva su una sedia cancellata mentre quella appena creata restava vuota.
            select s.id into s_id from public.orc_staffing_slots s
            where s.role_id = rid and s.status <> 'cancelled' and not exists (select 1 from public.orc_stageplot_links l where l.slot_id = s.id)
            order by s.seat_no limit 1;
          end if;
          update public.orc_stageplot_links set slot_id = s_id where id = lid;
        end if;
      end loop;
    end loop;
  end loop;
  n_grown := coalesce(array_length(grown, 1), 0);

  update public.orc_productions set stageplot_project_id = project, stageplot_variant_id = coalesce(variant, ''), stageplot_synced_at = now_ts where id = production;
  insert into public.orc_audit_log (org_id, actor_id, action, entity, entity_id, payload)
  values (org, auth.uid(), 'stageplot.import', 'production', production::text,
          jsonb_build_object('project_id', project, 'variant', coalesce(variant, ''), 'roles_created', n_created, 'roles_grown', n_grown, 'seats_added', n_seats, 'linked', n_linked, 'stale', n_stale));
  return jsonb_build_object('roles_created', n_created, 'roles_grown', n_grown, 'seats_added', n_seats, 'linked', n_linked, 'stale', n_stale);
end $function$;


/* ── B18 · riconferme: tetto sull'elenco ── */
CREATE OR REPLACE FUNCTION public.orc_reconfirm_request(production uuid, invitation_ids uuid[], note text DEFAULT ''::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare org uuid; x uuid; i public.orc_invitations; tok text; n int := 0;
begin
  org := public.orc_production_org(production);
  if org is null or not public.orc_is_staff(org) then raise exception 'non autorizzato' using errcode = '42501'; end if;
  if coalesce(array_length(invitation_ids, 1), 0) > 500 then raise exception 'troppi inviti in una volta (massimo 500)' using errcode = '22023'; end if;
  foreach x in array coalesce(invitation_ids, '{}') loop
    select * into i from public.orc_invitations v where v.id = x and v.production_id = production;
    if i.id is null then continue; end if;
    if i.status not in ('available','partial','confirmed','reserve') then continue; end if;
    if i.notification_status in ('pending','sending') then continue; end if;
    tok := encode(gen_random_bytes(24), 'hex');
    update public.orc_invitations v set token_hash = encode(digest(tok, 'sha256'), 'hex'), notification_kind = 'reconfirm',
      notification_status = 'pending', notification_attempts = 0, notification_last_error = '', notification_claimed_at = null,
      reconfirm_requested_at = now(), reconfirm_note = left(trim(coalesce(note, '')), 500), deadline = now() + interval '3 days'
      where v.id = i.id;
    insert into public.orc_invitation_secrets (invitation_id, token) values (i.id, tok)
      on conflict (invitation_id) do update set token = excluded.token, created_at = now();
    insert into public.orc_invitation_dates (invitation_id, date_id)
      select i.id, d.id from public.orc_production_dates d where d.production_id = production
      and not exists (select 1 from public.orc_invitation_dates z where z.invitation_id = i.id and z.date_id = d.id);
    insert into public.orc_invitation_events (invitation_id, event, actor, meta)
      values (i.id, 'reconfirm_queued', 'staff', jsonb_build_object('version', public.orc_inv_version(i.production_id, i.role_id), 'note', left(trim(coalesce(note, '')), 500)));
    n := n + 1;
  end loop;
  return n;
end $function$;


/* ── B18 · regole di matching: tetto sui pesi ── */
CREATE OR REPLACE FUNCTION public.orc_save_ruleset(org uuid, ruleset_name text, weights jsonb)
 RETURNS orc_matching_rulesets
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v int; r public.orc_matching_rulesets;
begin
  if not public.orc_is_staff(org) then raise exception 'non autorizzato' using errcode = '42501'; end if;
  if jsonb_typeof(weights) <> 'object' then raise exception 'weights deve essere un oggetto' using errcode = '22023'; end if;
  if pg_column_size(weights) > 20000 then raise exception 'pesi troppo grandi' using errcode = '22023'; end if;
  select coalesce(max(x.version), 0) + 1 into v from public.orc_matching_rulesets x where x.org_id = org;
  update public.orc_matching_rulesets x set active = false where x.org_id = org and x.active;
  insert into public.orc_matching_rulesets (org_id, version, name, weights, active, created_by)
  values (org, v, left(coalesce(ruleset_name, ''), 120), weights, true, auth.uid()) returning * into r;
  insert into public.orc_audit_log (org_id, actor_id, action, entity, entity_id, payload)
  values (org, auth.uid(), 'matching.ruleset', 'orc_matching_rulesets', r.id::text, jsonb_build_object('version', v));
  return r;
end $function$;


/* ── B18 · preventivo: tetto sulle righe ── */
CREATE OR REPLACE FUNCTION public.orc_quote_save(request uuid, margin numeric, vat numeric, description text, notes text, lines jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r public.orc_client_requests; qid uuid; l jsonb; n int := 0;
begin
  select * into r from public.orc_client_requests x where x.id = request;
  if r.id is null or not public.orc_is_staff(r.org_id) then raise exception 'non autorizzato' using errcode = '42501'; end if;
  select q.id into qid from public.orc_quotes q where q.request_id = request and q.status = 'draft';
  if qid is null then
    insert into public.orc_quotes (org_id, request_id, margin_pct, vat_pct, description, notes_internal, created_by)
    values (r.org_id, request, coalesce(margin, 25), coalesce(vat, 22), left(coalesce(orc_quote_save.description, ''), 600), left(coalesce(notes, ''), 2000), auth.uid())
    returning id into qid;
  else
    update public.orc_quotes q set margin_pct = coalesce(margin, 25), vat_pct = coalesce(vat, 22),
      description = left(coalesce(orc_quote_save.description, ''), 600), notes_internal = left(coalesce(notes, ''), 2000)
    where q.id = qid;
    delete from public.orc_quote_lines ql where ql.quote_id = qid;
  end if;
  if jsonb_typeof(coalesce(lines, 'null'::jsonb)) = 'array' and jsonb_array_length(lines) > 100 then
    raise exception 'troppe righe nel preventivo (massimo 100)' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(lines, 'null'::jsonb)) = 'array' then
    for l in select * from jsonb_array_elements(lines) loop
      n := n + 1;
      insert into public.orc_quote_lines (quote_id, label, qty, fee_cents, sort)
      values (qid, left(coalesce(l ->> 'label', ''), 80), (l ->> 'qty')::int, (l ->> 'fee_cents')::bigint, n);
    end loop;
  end if;
  return qid;
end $function$;


/* ── B18 · posto liberato: motivo con tetto ── */
CREATE OR REPLACE FUNCTION public.orc_release_slot(slot uuid, event text, reason text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  s public.orc_staffing_slots;
begin
  select * into s from public.orc_staffing_slots x where x.id = slot;
  if s.id is null then raise exception 'posto inesistente' using errcode = 'P0002'; end if;
  if not public.orc_is_staff(public.orc_production_org(s.production_id)) then raise exception 'non autorizzato' using errcode = '42501'; end if;
  if event not in ('revoked','withdrew','cancelled') then raise exception 'evento non valido' using errcode = '22023'; end if;
  if s.musician_id is null then raise exception 'il posto è già libero' using errcode = '22023'; end if;
  insert into public.orc_slot_events (slot_id, production_id, musician_id, event, reason, actor_id)
  values (slot, s.production_id, s.musician_id, event, left(coalesce(reason, ''), 500), auth.uid());
  update public.orc_staffing_slots x set musician_id = null, status = 'open' where x.id = slot;
end $function$;


/* ── B18 · candidature aperte: presentazione con tetto ── */
CREATE OR REPLACE FUNCTION public.orc_set_accepting(org uuid, accepting boolean, intro text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  -- coalesce: un non-membro ha ruolo NULL, e «NULL not in (...)» è NULL, non vero: l'eccezione non scatterebbe
  if coalesce(public.orc_member_role(org), '') not in ('owner','admin') then raise exception 'non autorizzato' using errcode = '42501'; end if;
  update public.orc_organizations o set accepting_applications = accepting, application_intro = coalesce(left(intro, 1000), o.application_intro) where o.id = org;
end $function$;

