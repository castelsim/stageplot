-- 0131 (25/12/2026; numero PROVVISORIO: il definitivo lo dà l'ordine di merge) — MCP C2: esportazioni una alla volta (difetti 2, 14, 5 del rapporto del 25/12).
--
--  1. RESTITUZIONE DEL CONTO. Ogni disegno NUOVO conta nelle quote (`mcp_render_conta_per`, `mcp_render_conta_vivo`). Se poi il browser non parte, il conto va restituito.
--     Per non lasciare a nessuno un «azzera la mia quota», il conto restituisce una RICEVUTA (uuid casuale, monouso, legata all'account e al giorno) con le chiavi dei contatori
--     toccati; `mcp_render_rendi_ricevuta` la consuma e toglie 1 da quei contatori (mai sotto zero). Senza ricevuta valida non si restituisce niente.
--     Porte: `mcp_render_rendi(chiave, ricevuta)` e `mcp_utente_render_rendi(ricevuta)` (token OAuth, nell'elenco `sicurezza.oauth_ammessi()`, che si AMPLIA senza riscriverlo).
--  2. CODICE `limite_disegni`: la quota giornaliera dei disegni dell'account non è più `troppe_richieste` (limite di frequenza: «riprova tra un minuto»), ma `limite_disegni`.
--     Ordine di messa online: PRIMA Worker e funzione `mcp` (capiscono i due codici), POI questa migrazione.
--  3. LINK VIVO: `mcp_link_vivo_conta` restituisce anche la ricevuta; `mcp_link_vivo_rilascia(codice, segreto, hash, ricevuta)` libera la presa (se è ancora la nostra) e restituisce il conto.
--
-- RITORNO INDIETRO (in quest'ordine):
--   1. rimettere le versioni precedenti del Worker e della funzione `mcp` (non chiamano le RPC nuove);
--   2. togliere la voce dall'elenco: do $r$ declare v text[] := array_remove(sicurezza.oauth_ammessi(), 'POST /rpc/mcp_utente_render_rendi');
--        begin execute format('create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable set search_path = %L as $f$ select %L::text[] $f$', '', v); end $r$;
--   3. rimettere le versioni di `mcp_render_conta_per` (0128) e `mcp_render_conta_vivo` / `mcp_link_vivo_conta` (0115);
--   4. drop function public.mcp_link_vivo_rilascia(text, text, text, uuid), public.mcp_utente_render_rendi(uuid), public.mcp_render_rendi(text, uuid), public.mcp_render_rendi_ricevuta(uuid, uuid);
--      drop table public.mcp_render_ricevute;
set lock_timeout = '5s';

create table if not exists public.mcp_render_ricevute (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  giorno date not null,
  chiavi text[] not null,
  creato_il timestamptz not null default now()
);
alter table public.mcp_render_ricevute enable row level security;
revoke all on table public.mcp_render_ricevute from public, anon, authenticated;
drop policy if exists o3_oauth_nega on public.mcp_render_ricevute;
create policy o3_oauth_nega on public.mcp_render_ricevute as restrictive for all to authenticated
  using (not coalesce((select auth.jwt()) ? 'client_id', false))
  with check (not coalesce((select auth.jwt()) ? 'client_id', false));

-- ═══════════════════════════════════════════════ 1. restituire il conto di una ricevuta (corpo comune)
create or replace function public.mcp_render_rendi_ricevuta(p_ricevuta uuid, p_uid uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r record; k text;
begin
  delete from public.mcp_render_ricevute where id = p_ricevuta and (p_uid is null or user_id = p_uid) returning giorno, chiavi into r;
  if not found then return jsonb_build_object('ok', true, 'restituito', false); end if;
  foreach k in array r.chiavi loop
    update public.mcp_render_nuovi set n = n - 1 where giorno = r.giorno and chiave = k and n > 0;
  end loop;
  return jsonb_build_object('ok', true, 'restituito', true);
end $$;

create or replace function public.mcp_utente_render_rendi(p_ricevuta uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb;
begin
  v_a := public.mcp_utente_apri();
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  return public.mcp_render_rendi_ricevuta(p_ricevuta, (v_a ->> 'user_id')::uuid);
end $$;

create or replace function public.mcp_render_rendi(p_chiave text, p_ricevuta uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb;
begin
  v_a := public.mcp_chiave_apri(p_chiave);
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  return public.mcp_render_rendi_ricevuta(p_ricevuta, (v_a ->> 'user_id')::uuid);
end $$;

-- ═══════════════════════════════════════════════ 2. il conto degli export: dall'ULTIMA definizione (0128) + ricevuta + codice `limite_disegni`
create or replace function public.mcp_render_conta_per(p_uid uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_giorno date := (now() at time zone 'UTC')::date;
  v_glob integer := coalesce((select valore from public.mcp_impostazioni where chiave = 'render_tetto_globale'), 32);
  v_acc integer := coalesce((select valore from public.mcp_impostazioni where chiave = 'render_tetto_account'), 10);
  v_ris integer := coalesce((select valore from public.mcp_impostazioni where chiave = 'render_riserva'), 30);
  v_nuo integer := coalesce((select valore from public.mcp_impostazioni where chiave = 'render_tetto_nuovi'), 16);
  v_nuovo boolean := exists (select 1 from auth.users u where u.id = p_uid and u.created_at > now() - interval '7 days');
  v_n integer;
  v_k text := 'u:' || p_uid::text;
  v_r uuid;
begin
  delete from public.mcp_render_nuovi where giorno < v_giorno - 2;
  delete from public.mcp_render_ricevute where giorno < v_giorno - 2;

  if exists (select 1 from public.mcp_abilitati a where a.user_id = p_uid) then
    if v_ris <= 0 then return jsonb_build_object('ok', false, 'errore', 'limite_servizio'); end if;
    insert into public.mcp_render_nuovi as c (giorno, chiave, n) values (v_giorno, 'r', 1)
      on conflict (giorno, chiave) do update set n = c.n + 1 where c.n < v_ris
      returning c.n into v_n;
    if v_n is null then return jsonb_build_object('ok', false, 'errore', 'limite_servizio'); end if;
    insert into public.mcp_render_ricevute (user_id, giorno, chiavi) values (p_uid, v_giorno, array['r']) returning id into v_r;
    return jsonb_build_object('ok', true, 'riserva', true, 'ricevuta', v_r);
  end if;

  -- 1) la quota dell'account (10): finita, è `limite_disegni` (NON più `troppe_richieste`, che è il limite di frequenza al minuto)
  if v_acc <= 0 then return jsonb_build_object('ok', false, 'errore', 'limite_disegni'); end if;
  insert into public.mcp_render_nuovi as c (giorno, chiave, n) values (v_giorno, v_k, 1)
    on conflict (giorno, chiave) do update set n = c.n + 1 where c.n < v_acc
    returning c.n into v_n;
  if v_n is null then return jsonb_build_object('ok', false, 'errore', 'limite_disegni'); end if;

  -- 2) account creato da meno di 7 giorni: il suo tetto comune (16)
  if v_nuovo then
    v_n := null;
    if v_nuo > 0 then
      insert into public.mcp_render_nuovi as c (giorno, chiave, n) values (v_giorno, 'n', 1)
        on conflict (giorno, chiave) do update set n = c.n + 1 where c.n < v_nuo
        returning c.n into v_n;
    end if;
    if v_n is null then
      update public.mcp_render_nuovi set n = n - 1 where giorno = v_giorno and chiave = v_k and n > 0;
      return jsonb_build_object('ok', false, 'errore', 'limite_servizio');
    end if;
  end if;

  -- 3) il tetto globale (32): se è pieno, si restituiscono i conti presi
  v_n := null;
  if v_glob > 0 then
    insert into public.mcp_render_nuovi as c (giorno, chiave, n) values (v_giorno, 'g', 1)
      on conflict (giorno, chiave) do update set n = c.n + 1 where c.n < v_glob
      returning c.n into v_n;
  end if;
  if v_n is null then
    update public.mcp_render_nuovi set n = n - 1 where giorno = v_giorno and chiave = v_k and n > 0;
    if v_nuovo then update public.mcp_render_nuovi set n = n - 1 where giorno = v_giorno and chiave = 'n' and n > 0; end if;
    return jsonb_build_object('ok', false, 'errore', 'limite_servizio');
  end if;
  insert into public.mcp_render_ricevute (user_id, giorno, chiavi)
    values (p_uid, v_giorno, case when v_nuovo then array[v_k, 'n', 'g'] else array[v_k, 'g'] end) returning id into v_r;
  return jsonb_build_object('ok', true, 'riserva', false, 'ricevuta', v_r);
end $$;

-- ═══════════════════════════════════════════════ 3. link vivo: dall'ULTIMA definizione (0115) + ricevuta; e il rilascio della presa
create or replace function public.mcp_render_conta_vivo(p_uid uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_giorno date := (now() at time zone 'UTC')::date;
  v_viv integer := coalesce((select valore from public.mcp_impostazioni where chiave = 'render_tetto_vivo'), 10);
  v_acc integer := coalesce((select valore from public.mcp_impostazioni where chiave = 'render_tetto_account'), 10);
  v_fuori boolean := not exists (select 1 from public.mcp_abilitati a where a.user_id = p_uid);
  v_k text := 'u:' || p_uid::text;
  v_n integer;
  v_r uuid;
begin
  delete from public.mcp_render_nuovi where giorno < v_giorno - 2;
  if v_fuori then
    if v_acc <= 0 then return jsonb_build_object('ok', false, 'errore', 'troppe_richieste'); end if;
    insert into public.mcp_render_nuovi as c (giorno, chiave, n) values (v_giorno, v_k, 1)
      on conflict (giorno, chiave) do update set n = c.n + 1 where c.n < v_acc returning c.n into v_n;
    if v_n is null then return jsonb_build_object('ok', false, 'errore', 'troppe_richieste'); end if;
  end if;
  v_n := null;
  if v_viv > 0 then
    insert into public.mcp_render_nuovi as c (giorno, chiave, n) values (v_giorno, 'v', 1)
      on conflict (giorno, chiave) do update set n = c.n + 1 where c.n < v_viv returning c.n into v_n;
  end if;
  if v_n is null then
    if v_fuori then update public.mcp_render_nuovi set n = n - 1 where giorno = v_giorno and chiave = v_k and n > 0; end if;
    return jsonb_build_object('ok', false, 'errore', 'limite_servizio');
  end if;
  insert into public.mcp_render_ricevute (user_id, giorno, chiavi)
    values (p_uid, v_giorno, case when v_fuori then array[v_k, 'v'] else array['v'] end) returning id into v_r;
  return jsonb_build_object('ok', true, 'ricevuta', v_r);
end $$;

create or replace function public.mcp_link_vivo_conta(p_codice text, p_segreto text, p_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb; v_id uuid; v_q jsonb;
begin
  if not public.mcp_vivo_segreto_ok(p_segreto) or p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then return jsonb_build_object('ok', false, 'errore', 'non_disponibile'); end if;
  v := public.mcp_link_vivo_risolvi(p_codice);
  if (v ->> 'ok')::boolean is not true then return v; end if;
  update public.mcp_link_vivi set hash_in_corso = p_hash, in_corso_fino = now() + interval '90 seconds'
    where id = (v ->> 'link_id')::uuid and (hash_in_corso is distinct from p_hash or in_corso_fino is null or in_corso_fino < now())
    returning id into v_id;
  if v_id is null then return jsonb_build_object('ok', false, 'errore', 'in_corso'); end if;
  v_q := public.mcp_render_conta_vivo((v ->> 'uid')::uuid);
  if (v_q ->> 'ok')::boolean is not true then
    update public.mcp_link_vivi set hash_in_corso = null, in_corso_fino = null where id = v_id;
    return v_q;
  end if;
  return jsonb_build_object('ok', true, 'ricevuta', v_q -> 'ricevuta');
end $$;

-- il browser non è partito: si libera la presa (solo se è ancora la nostra) e si restituisce il conto
create or replace function public.mcp_link_vivo_rilascia(p_codice text, p_segreto text, p_hash text, p_ricevuta uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  if not public.mcp_vivo_segreto_ok(p_segreto) or p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then return jsonb_build_object('ok', false, 'errore', 'non_disponibile'); end if;
  v := public.mcp_link_vivo_risolvi(p_codice);
  if (v ->> 'ok')::boolean is not true then return v; end if;
  update public.mcp_link_vivi set hash_in_corso = null, in_corso_fino = null where id = (v ->> 'link_id')::uuid and hash_in_corso = p_hash;
  if p_ricevuta is not null then perform public.mcp_render_rendi_ricevuta(p_ricevuta, (v ->> 'uid')::uuid); end if;
  return jsonb_build_object('ok', true);
end $$;

-- ═══════════════════════════════════════════════ permessi, funzione per funzione
revoke all on function public.mcp_render_rendi_ricevuta(uuid, uuid) from public, anon, authenticated;
grant execute on function public.mcp_render_rendi_ricevuta(uuid, uuid) to service_role;
revoke all on function public.mcp_utente_render_rendi(uuid) from public, anon, authenticated;
grant execute on function public.mcp_utente_render_rendi(uuid) to authenticated, service_role;   -- il cancello (0104) la lascia ai soli token con client_id
revoke all on function public.mcp_render_rendi(text, uuid) from public, anon, authenticated;
grant execute on function public.mcp_render_rendi(text, uuid) to anon, authenticated, service_role;   -- con la chiave `spk_`
revoke all on function public.mcp_render_conta_per(uuid) from public, anon, authenticated;
grant execute on function public.mcp_render_conta_per(uuid) to service_role;
revoke all on function public.mcp_render_conta_vivo(uuid) from public, anon, authenticated;
grant execute on function public.mcp_render_conta_vivo(uuid) to service_role;
revoke all on function public.mcp_link_vivo_conta(text, text, text) from public, anon, authenticated;
grant execute on function public.mcp_link_vivo_conta(text, text, text) to anon, service_role;
revoke all on function public.mcp_link_vivo_rilascia(text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.mcp_link_vivo_rilascia(text, text, text, uuid) to anon, service_role;   -- come `mcp_link_vivo_conta`: protetta dal segreto

do $$
declare v text[]; x text;
begin
  v := sicurezza.oauth_ammessi();
  foreach x in array array['POST /rpc/mcp_utente_render_rendi'] loop
    if not (x = any (v)) then v := v || x; end if;
  end loop;
  execute format('create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable set search_path = '''' as $q$ select %L::text[] $q$', v);
end $$;
