-- 0126 · sic_5 (M8): difesa nelle RPC che mandano mail a terzi, cancellano o esportano — il token OAuth del connettore viene rifiutato DENTRO la funzione.
-- Oggi l'isolamento dei token OAuth sta in `alter role authenticator set pgrst.db_pre_request = 'sicurezza.oauth_cancello'` (0104). Un ripristino da backup,
-- un `reset all` o un aggiornamento della piattaforma lo toglierebbero in silenzio: questa migrazione toglie il «punto unico». L'app (sessione del browser,
-- senza claim `client_id`) si comporta come prima; le chiavi `spk_` non passano di qui.
-- Già coperte (usano `public.mcp_uid_app()` della 0116, che rifiuta il token): mcp_chiave_crea, mcp_chiave_permessi_imposta, mcp_permessi_imposta.
-- Passano da `mcp_uid_app()` in questa migrazione: mcp_chiave_revoca (0101) e mcp_chiavi_mie (0116, usava auth.uid()).
-- Ridefinite qui, ognuna dall'ULTIMA definizione + una riga in testa al corpo: orc_invite (0099), orc_quote_send (0060), orc_invitation_action (0068),
-- orc_invitation_relink (0087), orc_reconfirm_request (0099), orc_musician_purge (0088), orc_team_delete (0089), bgl_elimina (0074),
-- orc_export_my_data (0048, da `language sql` a plpgsql), orc_request_deletion (0048), orc_add_member_by_email (0099: aggiunge come admin
-- qualunque account = accesso permanente alla rubrica), inv_membro_aggiungi (0085), orc_set_member_role (0099), bgl_annulla (0072), bgl_sposta (0077),
-- orc_import_musicians (0043). Nessuna è usata dal connettore: l'MCP passa solo da mcp_utente_*.
-- RITORNO INDIETRO: rieseguire le definizioni dei file indicati accanto a ciascuna funzione (grant invariati: `create or replace` li conserva) e
--   `drop function sicurezza.rifiuta_token_oauth();` per ultimo. Funzione nuova, nessuna tabella toccata.

-- ═══ 1. la guardia
create or replace function sicurezza.rifiuta_token_oauth()
returns void language plpgsql stable security invoker set search_path = '' as $$
begin
  if coalesce((select auth.jwt()) ? 'client_id', false) then
    raise sqlstate 'PT403' using message = 'token_oauth_non_ammesso';
  end if;
end $$;
revoke all on function sicurezza.rifiuta_token_oauth() from public;
grant execute on function sicurezza.rifiuta_token_oauth() to anon, authenticated, service_role;

-- ═══ 2. mcp_chiave_revoca (0101): usava auth.uid() senza guardia
create or replace function public.mcp_chiave_revoca(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v_n integer;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  update public.mcp_chiavi set revocata_il = now()
    where id = p_id and user_id = v_uid and revocata_il is null;
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', v_n = 1);
end $$;

-- ═══ orc_invite (ultima definizione: 0099_ruoli_e_identita.sql)
CREATE OR REPLACE FUNCTION public.orc_invite(production uuid, role uuid, musicians uuid[], deadline timestamp with time zone DEFAULT NULL::timestamp with time zone, note text DEFAULT ''::text, run uuid DEFAULT NULL::uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  org uuid; m uuid; tok text; iid uuid; n int := 0; w int; dl timestamptz;
begin
  perform sicurezza.rifiuta_token_oauth();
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

-- ═══ orc_quote_send (ultima definizione: 0060_orc_avviso_preventivo.sql)
create or replace function public.orc_quote_send(quote uuid)
returns public.orc_quotes language plpgsql security definer set search_path = public as $$
declare q public.orc_quotes; costo bigint; netto bigint; imposta bigint;
begin
  perform sicurezza.rifiuta_token_oauth();
  select * into q from public.orc_quotes x where x.id = quote;
  if q.id is null or not public.orc_is_staff(q.org_id) then raise exception 'non autorizzato' using errcode = '42501'; end if;
  if q.status <> 'draft' then raise exception 'questo preventivo è già stato mandato' using errcode = '22023'; end if;
  select coalesce(sum(l.qty::bigint * l.fee_cents), 0) into costo from public.orc_quote_lines l where l.quote_id = quote;
  if costo <= 0 then raise exception 'il preventivo è vuoto: aggiungi almeno un posto con il suo cachet' using errcode = '22023'; end if;
  netto := round(costo * (1 + q.margin_pct / 100.0));
  imposta := round(netto * q.vat_pct / 100.0);
  update public.orc_quotes x set status = 'superseded' where x.request_id = q.request_id and x.status = 'sent';
  update public.orc_quotes x set status = 'sent', sent_at = now(), net_cents = netto, vat_cents = imposta, total_cents = netto + imposta,
    notify_status = 'pending', notify_attempts = 0
  where x.id = quote returning * into q;
  update public.orc_client_requests r set status = 'quoted' where r.id = q.request_id and r.status in ('new','taken','quoted');
  insert into public.orc_audit_log (org_id, actor_id, action, entity, entity_id, payload)
  values (q.org_id, auth.uid(), 'quote.send', 'orc_quotes', q.id::text, jsonb_build_object('total_cents', q.total_cents));
  return q;
end $$;

-- ═══ orc_invitation_action (ultima definizione: 0068_orc_convocazioni_avvisi.sql)
create or replace function public.orc_invitation_action(invitation uuid, action text, reason text default '')
returns void language plpgsql security definer set search_path = public, extensions as $$
declare
  i public.orc_invitations; slot uuid; tok text;
begin
  perform sicurezza.rifiuta_token_oauth();
  select * into i from public.orc_invitations x where x.id = invitation;
  if i.id is null then raise exception 'invito inesistente' using errcode = 'P0002'; end if;
  if not public.orc_is_staff(i.org_id) then raise exception 'non autorizzato' using errcode = '42501'; end if;
  if action = 'confirm' then
    if i.status not in ('available','partial','reserve') then raise exception 'si conferma solo chi si è detto disponibile' using errcode = '22023'; end if;
    select s.id into slot from public.orc_staffing_slots s where s.role_id = i.role_id and s.status = 'open' order by s.seat_no limit 1;
    if slot is null then raise exception 'nessun posto scoperto in questo ruolo' using errcode = '23505'; end if;
    perform public.orc_assign_slot(slot, i.musician_id, coalesce(nullif(reason, ''), 'convocazione accettata'));
    /* e glielo si dice: prima notification_status = 'none', e il musicista confermato non riceveva niente */
    update public.orc_invitations x set status = 'confirmed', slot_id = slot, notification_kind = 'confirmed', notification_status = 'pending',
      notification_attempts = 0, notification_last_error = '', notification_claimed_at = null where x.id = invitation;
    insert into public.orc_invitation_events (invitation_id, event, actor, meta) values (invitation, 'confirmed', 'staff', jsonb_build_object('slot_id', slot));
  elsif action = 'reserve' then
    if i.status not in ('available','partial') then raise exception 'in riserva va chi si è detto disponibile' using errcode = '22023'; end if;
    update public.orc_invitations x set status = 'reserve' where x.id = invitation;
    insert into public.orc_invitation_events (invitation_id, event, actor, meta) values (invitation, 'reserve_set', 'staff', jsonb_build_object('reason', coalesce(reason, '')));
  elsif action = 'cancel' then
    if i.status in ('confirmed','cancelled','revoked') then raise exception 'non annullabile in questo stato' using errcode = '22023'; end if;
    update public.orc_invitations x set status = 'cancelled', notification_status = 'none' where x.id = invitation;
    delete from public.orc_invitation_secrets s where s.invitation_id = invitation;
    insert into public.orc_invitation_events (invitation_id, event, actor, meta) values (invitation, 'cancelled', 'staff', jsonb_build_object('reason', coalesce(reason, '')));
  elsif action = 'remind' then
    if i.status not in ('sent','viewed') then raise exception 'il promemoria vale per chi non ha ancora risposto' using errcode = '22023'; end if;
    if i.notification_status in ('pending','sending') then raise exception 'una spedizione è già in coda' using errcode = '22023'; end if;
    tok := encode(gen_random_bytes(24), 'hex');
    update public.orc_invitations x set token_hash = encode(digest(tok, 'sha256'), 'hex'), notification_kind = 'reminder',
      notification_status = 'pending', notification_attempts = 0, notification_last_error = '', notification_claimed_at = null where x.id = invitation;
    insert into public.orc_invitation_secrets (invitation_id, token) values (invitation, tok) on conflict (invitation_id) do update set token = excluded.token, created_at = now();
    insert into public.orc_invitation_events (invitation_id, event, actor) values (invitation, 'reminder_queued', 'staff');
  elsif action = 'revoke' then
    if i.status <> 'confirmed' then raise exception 'si revoca solo una conferma' using errcode = '22023'; end if;
    if i.slot_id is not null then perform public.orc_release_slot(i.slot_id, 'revoked', coalesce(reason, '')); end if;
    update public.orc_invitations x set status = 'revoked', notification_kind = 'revoked', notification_status = 'pending',
      notification_attempts = 0, notification_last_error = '', notification_claimed_at = null where x.id = invitation;
    insert into public.orc_invitation_events (invitation_id, event, actor, meta) values (invitation, 'revoked', 'staff', jsonb_build_object('reason', coalesce(reason, '')));
  else
    raise exception 'azione non valida: %', action using errcode = '22023';
  end if;
end $$;

-- ═══ orc_invitation_relink (ultima definizione: 0087_orc_link_e_riserva.sql)
create or replace function public.orc_invitation_relink(invitation uuid)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare i public.orc_invitations; tok text;
begin
  perform sicurezza.rifiuta_token_oauth();
  select * into i from public.orc_invitations x where x.id = invitation;
  if i.id is null then raise exception 'invito inesistente' using errcode = 'P0002'; end if;
  if not public.orc_is_staff(i.org_id) then raise exception 'non autorizzato' using errcode = '42501'; end if;
  if i.status not in ('sent','viewed','available','partial','unavailable','no_reply','confirmed','reserve') then
    raise exception 'il link si rigenera solo per un invito già partito e ancora aperto' using errcode = '22023';
  end if;
  tok := encode(gen_random_bytes(24), 'hex');
  update public.orc_invitations x set token_hash = encode(digest(tok, 'sha256'), 'hex'),
    notification_status = case when x.notification_status in ('pending','sending') then 'none' else x.notification_status end,
    notification_claimed_at = null where x.id = invitation;
  delete from public.orc_invitation_secrets s where s.invitation_id = invitation;
  insert into public.orc_invitation_events (invitation_id, event, actor) values (invitation, 'link_regenerated', 'staff');
  return tok;
end $$;

-- ═══ orc_reconfirm_request (ultima definizione: 0099_ruoli_e_identita.sql)
CREATE OR REPLACE FUNCTION public.orc_reconfirm_request(production uuid, invitation_ids uuid[], note text DEFAULT ''::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare org uuid; x uuid; i public.orc_invitations; tok text; n int := 0;
begin
  perform sicurezza.rifiuta_token_oauth();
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

-- ═══ orc_musician_purge (ultima definizione: 0088_orc_musicisti_archivio.sql)
create or replace function public.orc_musician_purge(musician uuid, confirm_name text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare m public.orc_musicians; n_inv integer;
begin
  perform sicurezza.rifiuta_token_oauth();
  select * into m from public.orc_musicians x where x.id = musician;
  if m.id is null or public.orc_member_role(m.org_id) is distinct from 'owner' then raise exception 'solo il proprietario può cancellare per sempre' using errcode = '42501'; end if;
  if m.deleted_at is null then raise exception 'si cancella solo un musicista già archiviato' using errcode = '22023'; end if;
  if lower(trim(coalesce(confirm_name, ''))) <> lower(m.last_name || ' ' || m.first_name) then raise exception 'il nome scritto non coincide' using errcode = '22023'; end if;
  select count(*) into n_inv from public.orc_invitations i where i.musician_id = musician;
  insert into public.orc_audit_log (org_id, actor_id, action, entity, entity_id, payload)
  values (m.org_id, auth.uid(), 'musician.purge', 'orc_musicians', musician::text,
    jsonb_build_object('archived_at', m.deleted_at, 'had_account', m.user_id is not null, 'invitations', n_inv));
  perform set_config('orc.purge_musician', 'on', true);
  delete from public.orc_musicians x where x.id = musician;
  perform set_config('orc.purge_musician', 'off', true);
  return jsonb_build_object('ok', true, 'invitations', n_inv);
end $$;

-- ═══ orc_team_delete (ultima definizione: 0089_orc_cascata_riserve.sql)
create or replace function public.orc_team_delete(team uuid)
returns void language plpgsql security definer set search_path = public as $$
declare t public.orc_teams;
begin
  perform sicurezza.rifiuta_token_oauth();
  select * into t from public.orc_teams x where x.id = team;
  if t.id is null or not public.orc_is_staff(t.org_id) then raise exception 'non autorizzato' using errcode = '42501'; end if;
  delete from public.orc_teams x where x.id = team;
  insert into public.orc_audit_log (org_id, actor_id, action, entity, entity_id, payload)
  values (t.org_id, auth.uid(), 'team.delete', 'orc_teams', team::text, '{}'::jsonb);
end $$;

-- ═══ bgl_elimina (ultima definizione: 0074_bgl_area_organizzatori.sql)
create or replace function public.bgl_elimina(p_evento_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid(); eid uuid; v_loc text; n int;
begin
  perform sicurezza.rifiuta_token_oauth();
  if uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  select id, locandina_path into eid, v_loc from public.bgl_eventi where id = p_evento_id and user_id = uid for update;
  if eid is null then return jsonb_build_object('ok', false, 'errore', 'non_tuo'); end if;
  select count(*) into n from public.bgl_prenotazioni where evento_id = eid;
  delete from public.bgl_eventi where id = eid;
  -- il file della locandina lo toglie il browser con la Storage API (D4); se non ci riesce, la purga di notte
  return jsonb_build_object('ok', true, 'eliminate', n,
    'locandina', case when not public.bgl_file_citato(v_loc) then v_loc end);   -- citata altrove: resta
end $$;

-- ═══ orc_export_my_data (ultima definizione: 0048_orc_applications.sql)
create or replace function public.orc_export_my_data()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform sicurezza.rifiuta_token_oauth();
  return (
select jsonb_build_object(
    'exported_at', now(),
    'profile', (select to_jsonb(p) - 'id' from public.orc_musician_profiles p where p.user_id = auth.uid()),
    'instruments', coalesce((select jsonb_agg(to_jsonb(i) - 'profile_id') from public.orc_profile_instruments i join public.orc_musician_profiles p on p.id = i.profile_id where p.user_id = auth.uid()), '[]'::jsonb),
    'repertoire', coalesce((select jsonb_agg(to_jsonb(r) - 'profile_id') from public.orc_profile_repertoire r join public.orc_musician_profiles p on p.id = r.profile_id where p.user_id = auth.uid()), '[]'::jsonb),
    'files', coalesce((select jsonb_agg(jsonb_build_object('kind', f.kind, 'name', f.name, 'size', f.size, 'created_at', f.created_at)) from public.orc_files f where f.owner_user_id = auth.uid()), '[]'::jsonb),
    'applications', coalesce((select jsonb_agg(jsonb_build_object('organization', o.name, 'status', public.orc_public_status(a.status), 'submitted_at', a.submitted_at, 'message', a.message)) from public.orc_applications a join public.orc_organizations o on o.id = a.org_id join public.orc_musician_profiles p on p.id = a.profile_id where p.user_id = auth.uid()), '[]'::jsonb),
    'consents', coalesce((select jsonb_agg(to_jsonb(c) - 'user_id' - 'id') from public.orc_consents c where c.user_id = auth.uid()), '[]'::jsonb),
    'invitations', coalesce((select jsonb_agg(jsonb_build_object('organization', v.org_name, 'production', v.title, 'role', v.role_name, 'status', v.status, 'responded_at', v.responded_at)) from public.orc_my_invitations() v), '[]'::jsonb),
    'engagements', coalesce((select jsonb_agg(jsonb_build_object('organization', e.org_name, 'production', e.title, 'role', e.role_name, 'first_date', e.first_date)) from public.orc_my_engagements() e), '[]'::jsonb))
  );
end $$;

-- ═══ orc_request_deletion (ultima definizione: 0048_orc_applications.sql)
create or replace function public.orc_request_deletion()
returns void language plpgsql security definer set search_path = public as $$
begin
  perform sicurezza.rifiuta_token_oauth();
  update public.orc_musician_profiles p set deletion_requested_at = coalesce(p.deletion_requested_at, now()) where p.user_id = auth.uid();
  insert into public.orc_audit_log (org_id, actor_id, action, entity, entity_id) values (null, auth.uid(), 'privacy.deletion_requested', 'orc_musician_profiles', auth.uid()::text);
end $$;

-- ═══ orc_add_member_by_email (ultima definizione: 0099_ruoli_e_identita.sql)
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
  perform sicurezza.rifiuta_token_oauth();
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

-- ═══ inv_membro_aggiungi (ultima definizione: 0085_inventario.sql)
create or replace function public.inv_membro_aggiungi(p_inv uuid, p_email text)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid(); em text := lower(btrim(coalesce(p_email, '')));
begin
  perform sicurezza.rifiuta_token_oauth();
  if uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if not public.inv_e_proprietario(p_inv) then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if char_length(em) > 120 or em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi', 'campo', 'email'); end if;
  if (select count(*) from public.inv_membri where inventario_id = p_inv) >= 20 and not exists (select 1 from public.inv_membri where inventario_id = p_inv and email = em) then
    return jsonb_build_object('ok', false, 'errore', 'troppi_membri');
  end if;
  insert into public.inv_membri (inventario_id, email) values (p_inv, em) on conflict do nothing;
  return jsonb_build_object('ok', true, 'email', em);
end $$;

-- ═══ orc_set_member_role (ultima definizione: 0099_ruoli_e_identita.sql)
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
  perform sicurezza.rifiuta_token_oauth();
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

-- ═══ bgl_annulla (ultima definizione: 0072_biglietteria.sql)
create or replace function public.bgl_annulla(p_prenotazione_id uuid, p_posti text[] default null)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid(); p public.bgl_prenotazioni; n int; resto int;
begin
  perform sicurezza.rifiuta_token_oauth();
  if uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  select p0.* into p from public.bgl_prenotazioni p0 join public.bgl_eventi e on e.id = p0.evento_id
   where p0.id = p_prenotazione_id and e.user_id = uid for update of p0;
  if p.id is null then return jsonb_build_object('ok', false, 'errore', 'non_tuo'); end if;
  if p.stato <> 'attiva' then return jsonb_build_object('ok', false, 'errore', 'gia_disdetta'); end if;
  if p_posti is null then
    delete from public.bgl_posti where prenotazione_id = p.id;
  else
    delete from public.bgl_posti where prenotazione_id = p.id and posto = any(p_posti);
  end if;
  get diagnostics n = row_count;
  select count(*) into resto from public.bgl_posti where prenotazione_id = p.id;
  if resto = 0 then
    update public.bgl_prenotazioni set stato = 'annullata', chiusa_il = now() where id = p.id;
  end if;
  return jsonb_build_object('ok', true, 'liberati', n);
end $$;

-- ═══ bgl_sposta (ultima definizione: 0077_bgl_area_sposta.sql)
create or replace function public.bgl_sposta(p_prenotazione_id uuid, p_posti text[])
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid(); e public.bgl_eventi; p public.bgl_prenotazioni;
  v_posti text[]; v_ora text[]; v_chiavi text[]; v_mancanti text[]; v_presi text[];
begin
  perform sicurezza.rifiuta_token_oauth();
  if uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if not public.bgl_abilitato_uid(uid) then return jsonb_build_object('ok', false, 'errore', 'non_abilitato'); end if;
  select e0.* into e from public.bgl_eventi e0
   where e0.id = (select q.evento_id from public.bgl_prenotazioni q where q.id = p_prenotazione_id) and e0.user_id = uid
   for update;
  if e.id is null then return jsonb_build_object('ok', false, 'errore', 'non_tuo'); end if;
  select * into p from public.bgl_prenotazioni where id = p_prenotazione_id for update;
  if p.stato <> 'attiva' then return jsonb_build_object('ok', false, 'errore', 'gia_disdetta'); end if;
  if public.bgl_stato_pubblico(e.stato, e.inizio, e.chiusura) = 'conclusa' then
    return jsonb_build_object('ok', false, 'errore', 'evento_concluso');
  end if;
  select coalesce(array_agg(x order by i), '{}') into v_posti
    from (select distinct on (x) x, i from unnest(coalesce(p_posti, '{}')) with ordinality u(x, i) order by x, i) d;
  if cardinality(v_posti) = 0 or exists (select 1 from unnest(v_posti) x where not public.bgl_chiave_ok(x)) then
    return jsonb_build_object('ok', false, 'errore', 'dati_non_validi', 'campo', 'posti');
  end if;
  select coalesce(array_agg(posto order by posto), '{}') into v_ora from public.bgl_posti where prenotazione_id = p.id;
  if cardinality(v_posti) <> cardinality(v_ora) then
    return jsonb_build_object('ok', false, 'errore', 'numero_diverso', 'prima', cardinality(v_ora));
  end if;
  v_chiavi := public.bgl_chiavi(e.pianta);
  select coalesce(array_agg(x), '{}') into v_mancanti from unnest(v_posti) x where not (x = any(v_chiavi));
  if cardinality(v_mancanti) > 0 then return jsonb_build_object('ok', false, 'errore', 'posto_inesistente', 'posti', to_jsonb(v_mancanti)); end if;
  select coalesce(array_agg(posto order by posto), '{}') into v_presi
    from public.bgl_posti where evento_id = e.id and posto = any(v_posti) and prenotazione_id <> p.id;
  if cardinality(v_presi) > 0 then return jsonb_build_object('ok', false, 'errore', 'posto_preso', 'presi', to_jsonb(v_presi)); end if;
  begin
    delete from public.bgl_posti where prenotazione_id = p.id;
    insert into public.bgl_posti (evento_id, posto, prenotazione_id) select e.id, x, p.id from unnest(v_posti) x;
  exception when unique_violation then
    select coalesce(array_agg(posto order by posto), '{}') into v_presi
      from public.bgl_posti where evento_id = e.id and posto = any(v_posti) and prenotazione_id <> p.id;
    return jsonb_build_object('ok', false, 'errore', 'posto_preso', 'presi', to_jsonb(v_presi));
  end;
  update public.bgl_prenotazioni set posti = v_posti, spostata_il = now() where id = p.id;
  update public.bgl_eventi
     set riservati = coalesce((select array_agg(r order by i) from unnest(riservati) with ordinality u(r, i) where not (r = any(v_posti))), '{}'),
         riservati_per = riservati_per - v_posti, aggiornato_il = now()
   where id = e.id;
  return jsonb_build_object('ok', true, 'prima', to_jsonb(v_ora), 'posti', to_jsonb(v_posti));
end $$;

-- ═══ orc_import_musicians (ultima definizione: 0043_orc_roster.sql)
create or replace function public.orc_import_musicians(org uuid, rows jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r jsonb; ins jsonb; sk jsonb; rp jsonb; tg jsonb;
  mid uuid; rid uuid;
  n_new int := 0; n_upd int := 0; n_err int := 0;
  errs jsonb := '[]'::jsonb;
  em text; fn text; ln text; was_new boolean;
begin
  perform sicurezza.rifiuta_token_oauth();
  if not public.orc_is_staff(org) then raise exception 'non autorizzato' using errcode = '42501'; end if;
  if jsonb_typeof(rows) <> 'array' then raise exception 'rows deve essere un array' using errcode = '22023'; end if;
  for r in select * from jsonb_array_elements(rows) loop
    begin
      fn := trim(coalesce(r ->> 'first_name', '')); ln := trim(coalesce(r ->> 'last_name', ''));
      em := lower(trim(coalesce(r ->> 'email', '')));
      if fn = '' or ln = '' then raise exception 'nome o cognome mancante'; end if;
      mid := null;
      if em <> '' then
        select m.id into mid from public.orc_musicians m where m.org_id = org and lower(m.email) = em and m.deleted_at is null;
      end if;
      if mid is null then
        insert into public.orc_musicians (org_id, first_name, last_name, email, phone, city, province, area, has_car,
          max_distance_km, travel_ok, tour_ok, status, source, bio, notes_private, created_by)
        values (org, fn, ln, em, coalesce(r ->> 'phone', ''), coalesce(r ->> 'city', ''), coalesce(r ->> 'province', ''),
          coalesce(r ->> 'area', ''), coalesce((r ->> 'has_car')::boolean, false), nullif(r ->> 'max_distance_km', '')::int,
          coalesce((r ->> 'travel_ok')::boolean, true), coalesce((r ->> 'tour_ok')::boolean, false),
          coalesce(nullif(r ->> 'status', ''), 'active'), 'import', coalesce(r ->> 'bio', ''), coalesce(r ->> 'notes_private', ''), auth.uid())
        returning id into mid;
        was_new := true;
      else
        update public.orc_musicians set first_name = fn, last_name = ln,
          phone = coalesce(r ->> 'phone', phone), city = coalesce(r ->> 'city', city), province = coalesce(r ->> 'province', province),
          area = coalesce(r ->> 'area', area), has_car = coalesce((r ->> 'has_car')::boolean, has_car),
          max_distance_km = coalesce(nullif(r ->> 'max_distance_km', '')::int, max_distance_km),
          travel_ok = coalesce((r ->> 'travel_ok')::boolean, travel_ok), tour_ok = coalesce((r ->> 'tour_ok')::boolean, tour_ok),
          status = coalesce(nullif(r ->> 'status', ''), status), bio = coalesce(r ->> 'bio', bio),
          notes_private = coalesce(r ->> 'notes_private', notes_private)
        where id = mid;
        was_new := false;
      end if;
      if r ? 'instruments' then
        delete from public.orc_musician_instruments where musician_id = mid;
        for ins in select * from jsonb_array_elements(r -> 'instruments') loop
          insert into public.orc_musician_instruments (musician_id, instrument_code, is_primary, level, doubling)
          values (mid, ins ->> 'code', coalesce((ins ->> 'primary')::boolean, false), nullif(ins ->> 'level', '')::int, coalesce((ins ->> 'doubling')::boolean, false))
          on conflict (musician_id, instrument_code) do update set is_primary = excluded.is_primary, level = excluded.level, doubling = excluded.doubling;
        end loop;
      end if;
      if r ? 'skills' then
        delete from public.orc_musician_skills where musician_id = mid;
        for sk in select * from jsonb_array_elements(r -> 'skills') loop
          insert into public.orc_musician_skills (musician_id, skill_code, level, source)
          values (mid, sk ->> 'code', coalesce(nullif(sk ->> 'level', '')::int, 1), coalesce(nullif(sk ->> 'source', ''), 'declared'))
          on conflict (musician_id, skill_code) do update set level = excluded.level, source = excluded.source;
        end loop;
      end if;
      if r ? 'repertoire' then
        delete from public.orc_musician_repertoire where musician_id = mid;
        for rp in select * from jsonb_array_elements(r -> 'repertoire') loop
          select x.id into rid from public.orc_repertoire x where x.org_id = org and x.kind = (rp ->> 'kind') and lower(x.name) = lower(trim(rp ->> 'name'));
          if rid is null then
            insert into public.orc_repertoire (org_id, kind, name) values (org, rp ->> 'kind', trim(rp ->> 'name')) returning id into rid;
          end if;
          insert into public.orc_musician_repertoire (musician_id, repertoire_id, source, note)
          values (mid, rid, coalesce(nullif(rp ->> 'source', ''), 'declared'), coalesce(rp ->> 'note', ''))
          on conflict (musician_id, repertoire_id) do update set source = excluded.source, note = excluded.note;
        end loop;
      end if;
      if r ? 'tags' then
        delete from public.orc_musician_tags where musician_id = mid;
        for tg in select * from jsonb_array_elements(r -> 'tags') loop
          insert into public.orc_musician_tags (musician_id, tag) values (mid, trim(tg #>> '{}')) on conflict do nothing;
        end loop;
      end if;
      -- i contatori si toccano solo a riga completata: un errore più sotto annulla la sotto-transazione
      -- (musicista compreso), ma non le variabili
      if was_new then n_new := n_new + 1; else n_upd := n_upd + 1; end if;
    exception when others then
      n_err := n_err + 1;
      errs := errs || jsonb_build_object('row', coalesce(fn || ' ' || ln, '?'), 'error', sqlerrm);
    end;
  end loop;
  insert into public.orc_audit_log (org_id, actor_id, action, entity, payload)
  values (org, auth.uid(), 'musicians.import', 'orc_musicians', jsonb_build_object('new', n_new, 'updated', n_upd, 'errors', n_err));
  return jsonb_build_object('new', n_new, 'updated', n_upd, 'errors', n_err, 'details', errs);
end $$;

-- ═══ mcp_chiavi_mie (ultima definizione: 0116_scheda_evento.sql)
create or replace function public.mcp_chiavi_mie()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app();
begin
  if v_uid is null or not exists (select 1 from public.mcp_abilitati a where a.user_id = v_uid) then return jsonb_build_object('abilitato', false, 'chiavi', '[]'::jsonb); end if;
  return jsonb_build_object('abilitato', true, 'chiavi', coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'prefisso', c.prefisso, 'creata_il', c.creata_il, 'usata_il', c.usata_il, 'revocata_il', c.revocata_il,
                                        'scrittura', c.scrittura, 'aggiunte', c.aggiunte) order by c.creata_il desc)
    from public.mcp_chiavi c where c.user_id = v_uid), '[]'::jsonb));
end $$;

-- ═══ sonda del cancello per il presidio (sola lettura, solo service_role)
-- Il presidio giornaliero (fuori dal repo) chiede con la chiave di servizio se `pgrst.db_pre_request` punta ancora al cancello della 0104.
-- Non è eseguibile da anon né authenticated: un token OAuth (che passa da `authenticated`) non può nemmeno chiamarla.
create or replace function public.sic_cancello_attivo()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select 'pgrst.db_pre_request=sicurezza.oauth_cancello' = any (r.rolconfig) from pg_catalog.pg_roles r where r.rolname = 'authenticator'), false)
$$;
revoke all on function public.sic_cancello_attivo() from public, anon, authenticated;
grant execute on function public.sic_cancello_attivo() to service_role;
