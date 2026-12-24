create or replace function public.mcp_utente_apri()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_min timestamptz := date_trunc('minute', now());
  v_n integer;
  v_giorno bigint;
  v_sid text := (select auth.jwt()) ->> 'session_id';
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if not coalesce((select auth.jwt()) ? 'client_id', false) then return jsonb_build_object('ok', false, 'errore', 'solo_oauth'); end if;
  -- revoca immediata (0107): la sessione del token deve esistere ancora ed essere di questo account
  if v_sid is null or v_sid !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return jsonb_build_object('ok', false, 'errore', 'sessione_chiusa');
  end if;
  if not exists (select 1 from auth.sessions s where s.id = v_sid::uuid and s.user_id = v_uid) then
    return jsonb_build_object('ok', false, 'errore', 'sessione_chiusa');
  end if;
  -- U4: aperto a tutti, salvo l'elenco di blocco
  if exists (select 1 from public.mcp_bloccati b where b.user_id = v_uid) then
    return jsonb_build_object('ok', false, 'errore', 'bloccato');
  end if;
  insert into public.mcp_uso_utente (user_id, minuto, n) values (v_uid, v_min, 1)
    on conflict (user_id, minuto) do update set n = public.mcp_uso_utente.n + 1
    returning n into v_n;
  delete from public.mcp_uso_utente where user_id = v_uid and minuto < now() - interval '2 days';
  select coalesce(sum(u.n), 0) into v_giorno from public.mcp_uso_utente u where u.user_id = v_uid and u.minuto > now() - interval '24 hours';
  if v_n > 60 or v_giorno > 2000 then
    return jsonb_build_object('ok', false, 'errore', 'troppe_richieste');
  end if;
  return jsonb_build_object('ok', true, 'user_id', v_uid);
end $$;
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
