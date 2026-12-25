-- 0145 · MCP sic_6 (audit di sicurezza 25/12/2026, M5): terzo permesso «Condivisione».
-- NUMERO PROVVISORIO: lo dà l'ordine di merge (la regia rinomina il file al primo numero libero; i test lo cercano con un glob).
--
-- Cosa cambia
--  1. `mcp_chiavi.condivisione` e `mcp_permessi.condivisione`, di serie SPENTO (anche per le righe che esistono già: l'accensione per un
--     collegamento esistente la fa la regia con un comando dopo il `db push`, mai qui).
--  2. `mcp_permesso(..., 'condivisione')` è l'unico punto che lo legge (nessuna riga per l'app = spento).
--  3. Il permesso si IMPONE nel database, non nel modello: `mcp_link_vivo` / `mcp_utente_link_vivo` rifiutano `crea` e `rigenera`,
--     `mcp_scheda_leggi` / `mcp_utente_scheda_leggi` e `mcp_prossimi_eventi` / `mcp_utente_prossimi_eventi` rifiutano `p_telefoni = true`,
--     tutti con `errore: 'condivisione_non_permessa'`. `leggi` e `revoca` del link restano libere (revocare deve sempre funzionare).
--  4. Le funzioni dei permessi (`mcp_permessi_imposta`, `mcp_permessi_mie`, `mcp_chiave_permessi_imposta`, `mcp_chiave_crea`, `mcp_chiavi_mie`)
--     portano il campo nuovo (parametro in coda, facoltativo: i chiamanti vecchi funzionano uguale).
--
-- RITORNO INDIETRO (in ordine):
--   a. rimettere dalla 0116 `mcp_permesso`, `mcp_permessi_imposta`, `mcp_permessi_mie`, `mcp_chiave_permessi_imposta`, `mcp_chiave_crea` (0116), `mcp_chiavi_mie` (0126),
--      `mcp_scheda_leggi`, `mcp_utente_scheda_leggi`; dalla 0121 `mcp_prossimi_eventi`, `mcp_utente_prossimi_eventi`; dalla 0115 `mcp_link_vivo`, `mcp_utente_link_vivo`
--      (prima `drop function` delle firme nuove a 4 parametri di permessi_imposta, chiave_permessi_imposta, chiave_crea);
--   b. alter table public.mcp_chiavi drop column condivisione; alter table public.mcp_permessi drop column condivisione;

alter table public.mcp_chiavi  add column if not exists condivisione boolean not null default false;
alter table public.mcp_permessi add column if not exists condivisione boolean not null default false;

-- ═══ 1. un punto solo per sapere se un permesso c'è (da 0116, con il terzo tipo)
create or replace function public.mcp_permesso(p_uid uuid, p_client text, p_chiave text, p_tipo text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare v boolean;
begin
  if p_tipo not in ('scrittura', 'aggiunte', 'condivisione') or p_uid is null then return false; end if;
  if p_chiave is not null then
    select case p_tipo when 'scrittura' then c.scrittura when 'condivisione' then c.condivisione else c.aggiunte end into v
      from public.mcp_chiavi c
     where c.impronta = encode(sha256(convert_to(p_chiave, 'utf8')), 'hex') and c.user_id = p_uid and c.revocata_il is null;
    return coalesce(v, false);
  end if;
  if p_client is null then return false; end if;
  select case p_tipo when 'scrittura' then m.scrittura when 'condivisione' then m.condivisione else m.aggiunte end into v
    from public.mcp_permessi m where m.user_id = p_uid and m.client_id = p_client;
  if not found then return p_tipo = 'aggiunte'; end if;
  return coalesce(v, false);
end $$;

-- (da 0116, tranne `mcp_chiavi_mie` che parte dalla 0126)
-- ═══ 2. le funzioni dell'app: il campo nuovo è un parametro in coda (le firme cambiano: la vecchia si toglie)
drop function if exists public.mcp_permessi_imposta(text, boolean, boolean);
create or replace function public.mcp_permessi_imposta(p_client text, p_scrittura boolean default null, p_aggiunte boolean default null, p_condivisione boolean default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v_r public.mcp_permessi%rowtype; v_c text := btrim(coalesce(p_client, ''));
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if v_c = '' or char_length(v_c) > 200 or v_c ~ E'[\\x01-\\x1f\\x7f]' then return jsonb_build_object('ok', false, 'errore', 'client_non_valido'); end if;
  perform pg_advisory_xact_lock(hashtextextended('mcp_permessi:' || v_uid::text, 0));
  if not exists (select 1 from public.mcp_permessi m where m.user_id = v_uid and m.client_id = v_c)
     and (select count(*) from public.mcp_permessi m where m.user_id = v_uid) >= 20 then
    return jsonb_build_object('ok', false, 'errore', 'troppe_app');
  end if;
  insert into public.mcp_permessi as m (user_id, client_id, scrittura, aggiunte, condivisione)
    values (v_uid, v_c, coalesce(p_scrittura, false), coalesce(p_aggiunte, true), coalesce(p_condivisione, false))
    on conflict (user_id, client_id) do update set scrittura = coalesce(p_scrittura, m.scrittura), aggiunte = coalesce(p_aggiunte, m.aggiunte),
      condivisione = coalesce(p_condivisione, m.condivisione), aggiornato_il = now()
    returning * into v_r;
  return jsonb_build_object('ok', true, 'client_id', v_r.client_id, 'scrittura', v_r.scrittura, 'aggiunte', v_r.aggiunte, 'condivisione', v_r.condivisione);
end $$;

create or replace function public.mcp_permessi_mie()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app();
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  return jsonb_build_object('ok', true, 'app', coalesce((select jsonb_agg(jsonb_build_object('client_id', m.client_id, 'scrittura', m.scrittura,
    'aggiunte', m.aggiunte, 'condivisione', m.condivisione, 'aggiornato_il', m.aggiornato_il) order by m.aggiornato_il desc) from public.mcp_permessi m where m.user_id = v_uid), '[]'::jsonb));
end $$;

drop function if exists public.mcp_chiave_permessi_imposta(uuid, boolean, boolean);
create or replace function public.mcp_chiave_permessi_imposta(p_id uuid, p_scrittura boolean default null, p_aggiunte boolean default null, p_condivisione boolean default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v_r public.mcp_chiavi%rowtype;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  update public.mcp_chiavi c set scrittura = coalesce(p_scrittura, c.scrittura), aggiunte = coalesce(p_aggiunte, c.aggiunte),
         condivisione = coalesce(p_condivisione, c.condivisione)
   where c.id = p_id and c.user_id = v_uid and c.revocata_il is null returning * into v_r;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovata'); end if;
  return jsonb_build_object('ok', true, 'id', v_r.id, 'scrittura', v_r.scrittura, 'aggiunte', v_r.aggiunte, 'condivisione', v_r.condivisione);
end $$;

drop function if exists public.mcp_chiave_crea(text, boolean, boolean);
create or replace function public.mcp_chiave_crea(p_nome text, p_scrittura boolean default false, p_aggiunte boolean default true, p_condivisione boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v_nome text := btrim(coalesce(p_nome, '')); v_chiave text; v_id uuid;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if not exists (select 1 from public.mcp_abilitati a where a.user_id = v_uid) then return jsonb_build_object('ok', false, 'errore', 'non_abilitato'); end if;
  if v_nome = '' then v_nome := 'Agente'; end if;
  if char_length(v_nome) > 60 then v_nome := left(v_nome, 60); end if;
  perform pg_advisory_xact_lock(hashtextextended('mcp_chiave_crea:' || v_uid::text, 0));
  if (select count(*) from public.mcp_chiavi c where c.user_id = v_uid and c.revocata_il is null) >= 5 then return jsonb_build_object('ok', false, 'errore', 'troppe_chiavi'); end if;
  v_chiave := 'spk_' || encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.mcp_chiavi (user_id, impronta, prefisso, nome, scrittura, aggiunte, condivisione)
    values (v_uid, encode(sha256(convert_to(v_chiave, 'utf8')), 'hex'), left(v_chiave, 8), v_nome, coalesce(p_scrittura, false), coalesce(p_aggiunte, true), coalesce(p_condivisione, false)) returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id, 'chiave', v_chiave, 'prefisso', left(v_chiave, 8), 'nome', v_nome,
    'scrittura', coalesce(p_scrittura, false), 'aggiunte', coalesce(p_aggiunte, true), 'condivisione', coalesce(p_condivisione, false));
end $$;

create or replace function public.mcp_chiavi_mie()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app();   -- come la 0126: il token OAuth è respinto qui dentro (403)
begin
  if v_uid is null or not exists (select 1 from public.mcp_abilitati a where a.user_id = v_uid) then return jsonb_build_object('abilitato', false, 'chiavi', '[]'::jsonb); end if;
  return jsonb_build_object('abilitato', true, 'chiavi', coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'prefisso', c.prefisso, 'creata_il', c.creata_il, 'usata_il', c.usata_il, 'revocata_il', c.revocata_il,
                                        'scrittura', c.scrittura, 'aggiunte', c.aggiunte, 'condivisione', c.condivisione) order by c.creata_il desc)
    from public.mcp_chiavi c where c.user_id = v_uid), '[]'::jsonb));
end $$;

-- ═══ 3. il permesso si impone qui: link permanenti (crea | rigenera) e numeri di telefono in chiaro
create or replace function public.mcp_utente_link_vivo(p_id uuid, p_azione text, p_scena text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_uid uuid; v_client text := (select auth.jwt()) ->> 'client_id';
begin
  v_a := public.mcp_utente_apri();
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;
  if p_azione in ('crea', 'rigenera') and not public.mcp_permesso(v_uid, v_client, null, 'condivisione') then
    return jsonb_build_object('ok', false, 'errore', 'condivisione_non_permessa');
  end if;
  return public.mcp_link_vivo_per(v_uid, p_id, p_azione, p_scena);
end $$;

create or replace function public.mcp_link_vivo(p_chiave text, p_id uuid, p_azione text, p_scena text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_uid uuid;
begin
  v_a := public.mcp_chiave_apri(p_chiave);
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;
  if p_azione in ('crea', 'rigenera') and not public.mcp_permesso(v_uid, null, p_chiave, 'condivisione') then
    return jsonb_build_object('ok', false, 'errore', 'condivisione_non_permessa');
  end if;
  return public.mcp_link_vivo_per(v_uid, p_id, p_azione, p_scena);
end $$;

create or replace function public.mcp_scheda_leggi(p_chiave text, p_id uuid, p_sezione text default null, p_telefoni boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_uid uuid; v_r jsonb;
begin
  v_a := public.mcp_chiave_apri(p_chiave);
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;
  if coalesce(p_telefoni, false) and not public.mcp_permesso(v_uid, null, p_chiave, 'condivisione') then
    return jsonb_build_object('ok', false, 'errore', 'condivisione_non_permessa');
  end if;
  v_r := public.sch_leggi_per(v_uid, p_id, p_sezione, p_telefoni);

  return v_r;
end $$;

create or replace function public.mcp_utente_scheda_leggi(p_id uuid, p_sezione text default null, p_telefoni boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_uid uuid; v_r jsonb; v_client text := (select auth.jwt()) ->> 'client_id';
begin
  v_a := public.mcp_utente_apri();
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;
  if coalesce(p_telefoni, false) and not public.mcp_permesso(v_uid, v_client, null, 'condivisione') then
    return jsonb_build_object('ok', false, 'errore', 'condivisione_non_permessa');
  end if;
  v_r := public.sch_leggi_per(v_uid, p_id, p_sezione, p_telefoni);

  return v_r;
end $$;

create or replace function public.mcp_prossimi_eventi(p_chiave text, p_dal date, p_al date, p_sezione text default null, p_cerca text default null, p_telefoni boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_uid uuid;
begin
  v_a := public.mcp_chiave_apri(p_chiave);
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;
  if coalesce(p_telefoni, false) and not public.mcp_permesso(v_uid, null, p_chiave, 'condivisione') then
    return jsonb_build_object('ok', false, 'errore', 'condivisione_non_permessa');
  end if;
  return public.pe_eventi_per(v_uid, p_dal, p_al, p_sezione, p_cerca, p_telefoni);
end $$;

create or replace function public.mcp_utente_prossimi_eventi(p_dal date, p_al date, p_sezione text default null, p_cerca text default null, p_telefoni boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_uid uuid; v_client text := (select auth.jwt()) ->> 'client_id';
begin
  v_a := public.mcp_utente_apri();
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;
  if coalesce(p_telefoni, false) and not public.mcp_permesso(v_uid, v_client, null, 'condivisione') then
    return jsonb_build_object('ok', false, 'errore', 'condivisione_non_permessa');
  end if;
  return public.pe_eventi_per(v_uid, p_dal, p_al, p_sezione, p_cerca, p_telefoni);
end $$;

-- ═══ 4. permessi delle funzioni con firma nuova (identici a quelli di oggi: vedi 0116 righe 827-836)
revoke all on function public.mcp_permessi_imposta(text, boolean, boolean, boolean) from public, anon, authenticated;
grant execute on function public.mcp_permessi_imposta(text, boolean, boolean, boolean) to authenticated, service_role;
revoke all on function public.mcp_chiave_permessi_imposta(uuid, boolean, boolean, boolean) from public, anon, authenticated;
grant execute on function public.mcp_chiave_permessi_imposta(uuid, boolean, boolean, boolean) to authenticated, service_role;
revoke all on function public.mcp_chiave_crea(text, boolean, boolean, boolean) from public, anon, authenticated;
grant execute on function public.mcp_chiave_crea(text, boolean, boolean, boolean) to authenticated, service_role;
