-- 0130 · sic_2 (audit sicurezza 25/12/2026, M2): `bgl_prenota` non rivela più quanti posti ha già un'email.
-- Chiedendo 4 posti con l'email di un'altra persona la risposta `limite_email` portava `gia` (i suoi posti per lo
-- spettacolo): bastava per sapere se andava e con quanti. Ora `gia` esce solo se la richiesta è fatta con l'account
-- E con l'email di quell'account; negli altri casi `{ok:false, errore:'limite_email', max:4}`.
-- Invariati: tetto per account (`limite_account`, il numero è dell'account stesso) e per connessione (`limite_connessione`).
-- Il tetto per email sta DOPO il controllo dei posti già presi (chiusura completa dell'oracolo: serve D1, conferma con clic).
-- Parte dalla definizione della 0078 (ultima: nessuna migrazione successiva la ridefinisce; 0123-0129 non la toccano).
-- Dipende da: 0072 (bgl_email_norm), 0078 (firma a 8 argomenti, user_id su bgl_prenotazioni).
--
-- RITORNO INDIETRO: rieseguire il blocco `create or replace function public.bgl_prenota` della 0078
-- (supabase/migrations/0078_bgl_area_google.sql, righe 24-184) seguito dai suoi revoke/grant.

create or replace function public.bgl_prenota(p_slug text, p_posti text[], p_nome text, p_cognome text, p_email text,
                                              p_ip_hash text default null, p_token text default null, p_user_id uuid default null)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  e public.bgl_eventi; v_posti text[]; v_nome text; v_cognome text; v_email text; v_email_norm text;
  v_chiavi text[]; v_mancanti text[]; v_riservati text[]; v_presi text[]; v_gia int; v_gia_ip int; v_gia_u int;
  v_codice text; v_token text; v_pid uuid; v_vincolo text; v_prima public.bgl_prenotazioni;
  v_mail_dest int; v_disdette int; v_mail boolean;
begin
  -- 1. normalizza e valida (seconda serratura dopo la Edge Function)
  select coalesce(array_agg(x order by i), '{}') into v_posti
    from (select distinct on (x) x, i from unnest(coalesce(p_posti, '{}')) with ordinality u(x, i) order by x, i) d;
  if cardinality(v_posti) = 0 then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi', 'campo', 'posti'); end if;
  if cardinality(v_posti) > 4 then return jsonb_build_object('ok', false, 'errore', 'troppi_posti'); end if;
  if exists (select 1 from unnest(v_posti) x where not public.bgl_chiave_ok(x)) then
    return jsonb_build_object('ok', false, 'errore', 'dati_non_validi', 'campo', 'posti');
  end if;
  v_nome := public.bgl_testo(p_nome, 1, 60);
  if v_nome is null or not public.bgl_nome_ok(v_nome) then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi', 'campo', 'nome'); end if;
  v_cognome := public.bgl_testo(p_cognome, 1, 60);
  if v_cognome is null or not public.bgl_nome_ok(v_cognome) then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi', 'campo', 'cognome'); end if;
  v_email := public.bgl_testo(p_email, 3, 254);
  if v_email is null or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    return jsonb_build_object('ok', false, 'errore', 'dati_non_validi', 'campo', 'email');
  end if;
  v_email_norm := public.bgl_email_norm(v_email);
  if p_ip_hash is not null and p_ip_hash !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('ok', false, 'errore', 'dati_non_validi', 'campo', 'connessione');
  end if;
  if p_token is not null and p_token !~ '^[0-9a-f]{32}$' then
    return jsonb_build_object('ok', false, 'errore', 'dati_non_validi', 'campo', 'token');
  end if;

  -- 2. lo spettacolo: esiste, è PUBBLICATO (0078) ed è aperto. FOR SHARE come nella 0072.
  if p_slug is null or p_slug !~ '^[a-z2-9]{10}$' then return jsonb_build_object('ok', false, 'errore', 'evento_inesistente'); end if;
  select * into e from public.bgl_eventi where slug = p_slug for share;
  if e.id is null or not e.pubblicato then return jsonb_build_object('ok', false, 'errore', 'evento_inesistente'); end if;
  if public.bgl_stato_pubblico(e.stato, e.inizio, e.chiusura) <> 'aperta' then
    return jsonb_build_object('ok', false, 'errore', 'prenotazioni_chiuse');
  end if;

  -- 3. posti della pianta e non tenuti da parte
  v_chiavi := public.bgl_chiavi(e.pianta);
  select coalesce(array_agg(x), '{}') into v_mancanti from unnest(v_posti) x where not (x = any(v_chiavi));
  if cardinality(v_mancanti) > 0 then
    return jsonb_build_object('ok', false, 'errore', 'posto_inesistente', 'posti', to_jsonb(v_mancanti));
  end if;
  select coalesce(array_agg(x), '{}') into v_riservati from unnest(v_posti) x where x = any(e.riservati);
  if cardinality(v_riservati) > 0 then
    return jsonb_build_object('ok', false, 'errore', 'posto_riservato', 'posti', to_jsonb(v_riservati));
  end if;

  -- 4. in fila: connessione, ACCOUNT, email (sempre in quest'ordine: niente stalli)
  if p_ip_hash is not null then
    perform pg_advisory_xact_lock(hashtextextended(e.id::text || '|ip|' || p_ip_hash, 0));
  end if;
  if p_user_id is not null then
    perform pg_advisory_xact_lock(hashtextextended(e.id::text || '|u|' || p_user_id::text, 0));
  end if;
  perform pg_advisory_xact_lock(hashtextextended(e.id::text || '|' || v_email_norm, 0));

  -- 5. la stessa richiesta ripetuta: stessa prenotazione (anche lo stesso account)
  if p_token is not null then
    select * into v_prima from public.bgl_prenotazioni where token_hash = public.bgl_impronta(p_token);
    if v_prima.id is not null then
      if v_prima.evento_id = e.id and v_prima.email_norm = v_email_norm and v_prima.stato = 'attiva'
         and v_prima.user_id is not distinct from p_user_id
         and (select array_agg(x order by x) from unnest(v_prima.posti) x) = (select array_agg(x order by x) from unnest(v_posti) x) then
        return jsonb_build_object('ok', true, 'ripetuta', true, 'mail', false, 'prenotazione_id', v_prima.id,
          'codice', v_prima.codice, 'token', p_token, 'posti', to_jsonb(v_prima.posti),
          'evento', jsonb_build_object('slug', e.slug, 'titolo', e.titolo, 'inizio', e.inizio, 'luogo', e.luogo, 'note', e.note),
          'nome', v_prima.nome, 'cognome', v_prima.cognome, 'email', v_prima.email);
      end if;
      return jsonb_build_object('ok', false, 'errore', 'dati_non_validi', 'campo', 'token');
    end if;
  end if;

  -- 6b. tetto per ACCOUNT (0078): 4 posti per account e per spettacolo, qualunque email abbia scritto
  if p_user_id is not null then
    select count(*) into v_gia_u
      from public.bgl_posti b join public.bgl_prenotazioni p on p.id = b.prenotazione_id
     where b.evento_id = e.id and p.user_id = p_user_id and p.stato = 'attiva';
    if v_gia_u + cardinality(v_posti) > 4 then
      return jsonb_build_object('ok', false, 'errore', 'limite_account', 'gia', v_gia_u, 'max', 4);
    end if;
  end if;

  -- 7. tetto per connessione
  if p_ip_hash is not null then
    select count(*) into v_gia_ip
      from public.bgl_posti b join public.bgl_prenotazioni p on p.id = b.prenotazione_id
     where b.evento_id = e.id and p.ip_hash = p_ip_hash and p.stato = 'attiva';
    if v_gia_ip + cardinality(v_posti) > 8 then
      return jsonb_build_object('ok', false, 'errore', 'limite_connessione', 'gia', v_gia_ip, 'max', 8);
    end if;
  end if;

  -- 8. posti già presi
  select coalesce(array_agg(posto order by posto), '{}') into v_presi
    from public.bgl_posti where evento_id = e.id and posto = any(v_posti);
  if cardinality(v_presi) > 0 then
    return jsonb_build_object('ok', false, 'errore', 'posto_preso', 'presi', to_jsonb(v_presi));
  end if;

  -- 6. tetto per email — SPOSTATO dopo il passo 8 (0130, 2° giro audit M2): prima dei «posti già presi» (pubblici) faceva da oracolo:
  --    chiedendo k posti occupati con l'email della vittima, `limite_email` o `posto_preso` dicevano quanti posti ha. Ora per
  --    saperlo bisogna prenotare davvero (e la persona riceve la mail). Resta prima dell'insert, sotto gli stessi lucchetti.
  select count(*) into v_gia
    from public.bgl_posti b join public.bgl_prenotazioni p on p.id = b.prenotazione_id
   where b.evento_id = e.id and p.email_norm = v_email_norm and p.stato = 'attiva';
  if v_gia + cardinality(v_posti) > 4 then
    -- 0130 (audit M2): il numero di posti già presi da un'email è un dato di quella persona. Lo vede solo chi è
    -- entrato con l'account E scrive l'email dell'account; chiunque altro riceve solo il tetto.
    if p_user_id is not null and v_email_norm is not distinct from
         (select public.bgl_email_norm(u.email) from auth.users u where u.id = p_user_id) then
      return jsonb_build_object('ok', false, 'errore', 'limite_email', 'gia', v_gia, 'max', 4);
    end if;
    return jsonb_build_object('ok', false, 'errore', 'limite_email', 'max', 4);
  end if;

  -- 9. inserisce (con l'account, se c'è)
  for tentativo in 1..5 loop
    v_codice := public.bgl_casuale('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 6);
    v_token := coalesce(p_token, replace(gen_random_uuid()::text, '-', ''));
    begin
      insert into public.bgl_prenotazioni (evento_id, codice, token_hash, nome, cognome, email, email_norm, posti, ip_hash, user_id)
      values (e.id, v_codice, public.bgl_impronta(v_token), v_nome, v_cognome, v_email, v_email_norm, v_posti, p_ip_hash, p_user_id)
      returning id into v_pid;
      insert into public.bgl_posti (evento_id, posto, prenotazione_id)
      select e.id, x, v_pid from unnest(v_posti) x;
      exit;
    exception when unique_violation then
      get stacked diagnostics v_vincolo = constraint_name;
      v_pid := null;
      if v_vincolo = 'bgl_posti_pkey' then
        select coalesce(array_agg(posto order by posto), '{}') into v_presi
          from public.bgl_posti where evento_id = e.id and posto = any(v_posti);
        return jsonb_build_object('ok', false, 'errore', 'posto_preso', 'presi', to_jsonb(v_presi));
      end if;
      if v_vincolo = 'bgl_prenotazioni_token_hash_key' and p_token is not null then
        return jsonb_build_object('ok', false, 'errore', 'dati_non_validi', 'campo', 'token');
      end if;
    end;
  end loop;
  if v_pid is null then raise exception 'bgl_prenota: codice unico non trovato'; end if;

  -- 9b. l'origine «biglietteria» (D2): solo per chi non usa l'editor; l'ultimo uso serve alla pulizia dei 12 mesi
  if p_user_id is not null then
    insert into public.bgl_pubblico (user_id)
    select p_user_id where not exists (select 1 from public.stageplot_projects where user_id = p_user_id)
    on conflict (user_id) do update set ultimo_il = now();
  end if;

  -- 10. la mail (stesse regole della 0072)
  select count(*) into v_mail_dest from public.bgl_prenotazioni
   where email_norm = v_email_norm and creata_il > now() - interval '24 hours';
  v_disdette := 0;
  if p_ip_hash is not null then
    select count(*) into v_disdette from public.bgl_prenotazioni
     where ip_hash = p_ip_hash and stato = 'disdetta' and chiusa_il > now() - interval '1 hour';
  end if;
  v_mail := v_mail_dest <= 3 and v_disdette < 2;

  -- 11. l'unica volta in cui il token esce dal database
  return jsonb_build_object('ok', true, 'ripetuta', false, 'mail', v_mail, 'prenotazione_id', v_pid, 'codice', v_codice,
    'token', v_token, 'posti', to_jsonb(v_posti),
    'evento', jsonb_build_object('slug', e.slug, 'titolo', e.titolo, 'inizio', e.inizio, 'luogo', e.luogo, 'note', e.note),
    'nome', v_nome, 'cognome', v_cognome, 'email', v_email);
end $$;
revoke all on function public.bgl_prenota(text, text[], text, text, text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.bgl_prenota(text, text[], text, text, text, text, text, uuid) to service_role;
