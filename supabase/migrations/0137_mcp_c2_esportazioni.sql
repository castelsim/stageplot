-- 0137 (25/12/2026; numero dato dalla regia) — MCP C2: esportazioni una alla volta (difetti 2, 14, 5 del rapporto del 25/12).
--
--  1. RESTITUZIONE DEL CONTO. Ogni disegno NUOVO conta nelle quote (`mcp_render_conta_per`, `mcp_render_conta_vivo`). Se poi il browser non parte, il conto va restituito.
--     Per non lasciare a nessuno un «azzera la mia quota», il conto restituisce una RICEVUTA (uuid casuale, monouso, legata all'account e al giorno) con le chiavi dei contatori
--     toccati; `mcp_render_rendi_ricevuta` la consuma e toglie 1 da quei contatori (mai sotto zero). Senza ricevuta valida non si restituisce niente.
--     Porte: `mcp_render_rendi(chiave, ricevuta)` e `mcp_utente_render_rendi(ricevuta)` (token OAuth, nell'elenco `sicurezza.oauth_ammessi()`, che si AMPLIA senza riscriverlo).
--  2. CODICE `limite_disegni`: la quota giornaliera dei disegni dell'account non è più `troppe_richieste` (limite di frequenza: «riprova tra un minuto»), ma `limite_disegni`.
--     Ordine di messa online: PRIMA Worker e funzione `mcp` (capiscono i due codici), POI questa migrazione.
--  2b. I tetti 20/ora e 100/giorno di `mcp_dati_render_per` e la quota dell'account di `mcp_render_conta_vivo` rispondono anch'essi `limite_disegni`.
--  3. LINK VIVO: `mcp_link_vivo_conta` restituisce anche la ricevuta; `mcp_link_vivo_rilascia(codice, segreto, hash, ricevuta)` libera la presa (se è ancora la nostra) e restituisce il conto.
--
-- ORDINE DI PUBBLICAZIONE: 1) funzione `mcp`, 2) Worker (`wrangler deploy`), 3) questa migrazione (`db push`).
-- RITORNO INDIETRO, in ORDINE INVERSO alla pubblicazione:
--   1. IL DATABASE per primo (il Worker nuovo che chiama una RPC sparita non si rompe: la restituzione del conto è un di più e gli errori sono ignorati):
--      a. togliere la voce dall'elenco: do $r$ declare v text[] := array_remove(sicurezza.oauth_ammessi(), 'POST /rpc/mcp_utente_render_rendi');
--           begin execute format('create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable set search_path = %L as $f$ select %L::text[] $f$', '', v); end $r$;
--      b. rimettere le versioni precedenti (rieseguire quelle `create or replace`): `mcp_render_conta_per` = 0128:134-191; `mcp_render_conta_vivo` = 0136 sic13 (0136_sic13_link_vivo_revoca.sql:28-71, con i
--         suoi revoke/grant alle righe 134-135); `mcp_link_vivo_conta` = 0115:215-232; `mcp_dati_render_per` = 0113:40-102;
--      c. drop function public.mcp_link_vivo_rilascia(text, text, text, uuid), public.mcp_utente_render_rendi(uuid), public.mcp_render_rendi(text, uuid), public.mcp_render_rendi_ricevuta(uuid, uuid);
--         drop table public.mcp_render_ricevute;
--   2. POI il Worker: `cd workers/mcp-proxy && npx wrangler rollback` (torna alla versione precedente; `npx wrangler deployments list` mostra l'elenco);
--   3. INFINE la funzione `mcp`: rimettere la versione precedente.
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
  delete from public.mcp_render_ricevute where id = p_ricevuta and user_id = p_uid returning giorno, chiavi into r;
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

-- ═══════════════════════════════════════════════ 3. link vivo: `mcp_render_conta_vivo` dall'ULTIMA definizione (0136 sic13) + ricevuta; `mcp_link_vivo_conta` dalla 0115 (sic13 non la tocca); e il rilascio della presa
-- (dall'ULTIMA definizione: 0136 sic13; C2 aggiunge SOLO la ricevuta [x:uid, 'w' se nuovo, 'v'] e `limite_disegni` sul rifiuto della quota per account)
create or replace function public.mcp_render_conta_vivo(p_uid uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_giorno date := (now() at time zone 'UTC')::date;
  v_viv integer := coalesce((select valore from public.mcp_impostazioni where chiave = 'render_tetto_vivo'), 10);
  v_acc integer := coalesce((select valore from public.mcp_impostazioni where chiave = 'render_tetto_vivo_account'), 3);
  v_nuo integer := coalesce((select valore from public.mcp_impostazioni where chiave = 'render_tetto_vivo_nuovi'), 4);
  v_fuori boolean := not exists (select 1 from public.mcp_abilitati a where a.user_id = p_uid);
  v_nuovo boolean := exists (select 1 from auth.users u where u.id = p_uid and u.created_at > now() - interval '7 days');
  v_k text := 'x:' || p_uid::text;
  v_n integer;
  v_r uuid;
begin
  delete from public.mcp_render_nuovi where giorno < v_giorno - 2;
  if v_fuori then
    if v_acc <= 0 then return jsonb_build_object('ok', false, 'errore', 'limite_disegni'); end if;
    insert into public.mcp_render_nuovi as c (giorno, chiave, n) values (v_giorno, v_k, 1)
      on conflict (giorno, chiave) do update set n = c.n + 1 where c.n < v_acc returning c.n into v_n;
    if v_n is null then return jsonb_build_object('ok', false, 'errore', 'limite_disegni'); end if;
    if v_nuovo then   -- account creato da meno di 7 giorni: tetto comune ai nuovi, che lascia il resto del globale a chi c'è già
      v_n := null;
      if v_nuo > 0 then
        insert into public.mcp_render_nuovi as c (giorno, chiave, n) values (v_giorno, 'w', 1)
          on conflict (giorno, chiave) do update set n = c.n + 1 where c.n < v_nuo returning c.n into v_n;
      end if;
      if v_n is null then
        update public.mcp_render_nuovi set n = n - 1 where giorno = v_giorno and chiave = v_k and n > 0;
        return jsonb_build_object('ok', false, 'errore', 'limite_servizio');
      end if;
    end if;
  end if;
  v_n := null;
  if v_viv > 0 then
    insert into public.mcp_render_nuovi as c (giorno, chiave, n) values (v_giorno, 'v', 1)
      on conflict (giorno, chiave) do update set n = c.n + 1 where c.n < v_viv returning c.n into v_n;
  end if;
  if v_n is null then   -- chi chiama a vuoto non brucia le proprie quote
    if v_fuori then
      update public.mcp_render_nuovi set n = n - 1 where giorno = v_giorno and chiave = v_k and n > 0;
      if v_nuovo then update public.mcp_render_nuovi set n = n - 1 where giorno = v_giorno and chiave = 'w' and n > 0; end if;
    end if;
    return jsonb_build_object('ok', false, 'errore', 'limite_servizio');
  end if;
  insert into public.mcp_render_ricevute (user_id, giorno, chiavi)
    values (p_uid, v_giorno, case when v_fuori and v_nuovo then array[v_k, 'w', 'v'] when v_fuori then array[v_k, 'v'] else array['v'] end) returning id into v_r;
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

-- ═══════════════════════════════════════════════ 4. i tetti 20/ora e 100/giorno dei disegni (dall'ULTIMA definizione, 0113:40-102): `limite_disegni`, non più `troppe_richieste` («riprova tra un minuto»)
create or replace function public.mcp_dati_render_per(p_uid uuid, p_id uuid, p_scena text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_p record;
  v_vars jsonb;
  v_idx integer := null;
  v_att text;
  v_v jsonb;
  v_st jsonb;
  v_campi jsonb;
  v_ora integer;
  v_giorno integer;
  v_chiavi text[] := array['etichette','docLang','docUnits','allegatiRichiesti','dotazioni','misureStile','pedMisure','pdfOrganico','quoteDaTerra','coloreFamiglie',
    'organicoOrdine','titolo','luogo','evDate','evTime','tipoEvento','techContact','contacts','pdfHeader','pdfPesi','statoDoc','latiTeatro','zonaGap','sonorizzazione',
    'orari','scaletta','customModels','sicurezzaSito','funzioniAutore'];
begin
  -- tetto dei disegni: prima di tutto, così un account fermo non scopre nulla sui progetti
  delete from public.mcp_render_uso where quando < now() - interval '2 days';
  select count(*) filter (where quando > now() - interval '1 hour'), count(*) into v_ora, v_giorno
    from public.mcp_render_uso where user_id = p_uid and quando > now() - interval '24 hours';
  if v_ora >= 20 or v_giorno >= 100 then return jsonb_build_object('ok', false, 'errore', 'limite_disegni'); end if;

  select p.title, p.data, p.venue_image into v_p from public.stageplot_projects p
    where p.id = p_id and p.user_id = p_uid and p.deleted_at is null;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;

  if jsonb_typeof(v_p.data -> 'variants') = 'array' then v_vars := v_p.data -> 'variants';
  elsif jsonb_typeof(v_p.data) = 'object' then
    v_vars := jsonb_build_array(jsonb_build_object('id', 'V1', 'name', 'Scena 1', 'state', v_p.data));
  else return jsonb_build_object('ok', false, 'errore', 'non_trovato');
  end if;
  if jsonb_array_length(v_vars) = 0 then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;

  -- la scena: indice (0…19), id, oppure (senza `p_scena`) la scena aperta nell'editor all'ultimo salvataggio, altrimenti la prima
  if p_scena is null or btrim(p_scena) = '' then
    v_att := case when jsonb_typeof(v_p.data -> 'active') = 'string' then v_p.data ->> 'active' end;
    select (z.o - 1)::integer into v_idx from jsonb_array_elements(v_vars) with ordinality as z(val, o)
      where v_att is not null and z.val ->> 'id' = v_att limit 1;
    v_idx := coalesce(v_idx, 0);
  elsif p_scena ~ '^[0-9]{1,2}$' then
    v_idx := p_scena::integer;
  elsif p_scena ~ '^[A-Za-z][A-Za-z0-9]{0,39}$' then
    select (z.o - 1)::integer into v_idx from jsonb_array_elements(v_vars) with ordinality as z(val, o)
      where z.val ->> 'id' = p_scena limit 1;
  else
    return jsonb_build_object('ok', false, 'errore', 'scena_non_valida');
  end if;
  if v_idx is null or v_idx < 0 or v_idx > 19 or v_idx >= jsonb_array_length(v_vars) then
    return jsonb_build_object('ok', false, 'errore', 'scena_non_trovata');
  end if;
  v_v := v_vars -> v_idx;
  v_st := case when jsonb_typeof(v_v -> 'state') = 'object' then v_v -> 'state' else null end;
  if v_st is null then return jsonb_build_object('ok', false, 'errore', 'scena_non_trovata'); end if;

  select coalesce(jsonb_object_agg(k.key, k.value), '{}'::jsonb) into v_campi
    from jsonb_each(v_st) k where k.key = any (v_chiavi);

  insert into public.mcp_render_uso (user_id) values (p_uid);

  return jsonb_build_object('ok', true, 'titolo', left(v_p.title, 120), 'scena_indice', v_idx,
    'scena_id', case when jsonb_typeof(v_v -> 'id') in ('string', 'number') then left(v_v ->> 'id', 40) end,
    'scena', v_st, 'documento_campi', v_campi, 'venue_image', v_p.venue_image);
end $$;

-- ═══════════════════════════════════════════════ permessi, funzione per funzione
revoke all on function public.mcp_render_rendi_ricevuta(uuid, uuid) from public, anon, authenticated;
grant execute on function public.mcp_render_rendi_ricevuta(uuid, uuid) to service_role;
revoke all on function public.mcp_utente_render_rendi(uuid) from public, anon, authenticated;
grant execute on function public.mcp_utente_render_rendi(uuid) to authenticated, service_role;   -- il cancello (0104) la lascia ai soli token con client_id
revoke all on function public.mcp_render_rendi(text, uuid) from public, anon, authenticated;
grant execute on function public.mcp_render_rendi(text, uuid) to anon, authenticated, service_role;   -- con la chiave `spk_`
revoke all on function public.mcp_dati_render_per(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.mcp_dati_render_per(uuid, uuid, text) to service_role;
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
