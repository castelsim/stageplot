-- 0107 — Connettori ufficiali, lotto U1: la revoca dell'agente vale subito anche sulle quattro RPC `mcp_utente_*`
-- (progetto «MCP U1 REVOCA», 23/12/2026).
--
-- PERCHÉ. Quando un utente revoca l'agente da «App collegate», Supabase chiude la sessione OAuth (la riga sparisce da `auth.sessions`, il refresh
-- muore, `GET /auth/v1/user` dà 403 `session_not_found`) e la funzione `mcp` lo vede subito. Ma il JWT già emesso, usato direttamente su PostgREST,
-- continuava a chiamare le 4 RPC ammesse dal cancello fino alla scadenza (≤ 60 min). Il token OAuth vero porta il claim `session_id`
-- (verificato dal vivo il 23/12): ora `mcp_utente_apri()` e `mcp_utente_abilitato()` pretendono che quella sessione esista ancora in
-- `auth.sessions` e sia dell'account del token. Nessun'altra modifica: stessi grant, stessa funzione, un controllo in più.
--
-- RITORNO INDIETRO: ripetere le due `create or replace function` della 0104 (§ 5 «l'ingresso del TOKEN OAUTH»).
set lock_timeout = '5s';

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
  -- revoca immediata: la sessione del token deve esistere ancora ed essere di questo account (manca, non è un uuid o è sparita = chiusa)
  if v_sid is null or v_sid !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return jsonb_build_object('ok', false, 'errore', 'sessione_chiusa');
  end if;
  if not exists (select 1 from auth.sessions s where s.id = v_sid::uuid and s.user_id = v_uid) then
    return jsonb_build_object('ok', false, 'errore', 'sessione_chiusa');
  end if;
  if not exists (select 1 from public.mcp_abilitati a where a.user_id = v_uid) then
    return jsonb_build_object('ok', false, 'errore', 'non_abilitato');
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

-- `abilitato` è una funzione sql (non passa da `mcp_utente_apri`): stessa condizione di sessione viva.
-- Con una sessione chiusa risponde false, come per un account non abilitato (la funzione `mcp` controlla prima `sessioneViva`).
create or replace function public.mcp_utente_abilitato()
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (
    select 1 from auth.sessions s
    where s.user_id = auth.uid()
      and s.id = (case when (select auth.jwt()) ->> 'session_id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                       then ((select auth.jwt()) ->> 'session_id')::uuid end)
  ) and exists (select 1 from public.mcp_abilitati a where a.user_id = auth.uid())
$$;

-- Permessi: nessuna modifica. La `create or replace` conserva quelli della 0104 (apri: nessuno tranne le funzioni interne; abilitato: authenticated).
