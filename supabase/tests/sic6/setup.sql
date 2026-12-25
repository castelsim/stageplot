-- banco usa-e-getta di sic_6: ruoli, tabelle dei permessi (come la 0116) e stub delle funzioni che la 0145 chiama ma non cambia. Dati inventati.
create role anon nologin; create role authenticated nologin; create role service_role nologin;
create schema auth; create schema extensions; create extension if not exists pgcrypto schema extensions;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create table public.mcp_abilitati (user_id uuid primary key);
create table public.mcp_chiavi (id uuid primary key default gen_random_uuid(), user_id uuid not null, impronta text not null, prefisso text not null, nome text not null,
  creata_il timestamptz not null default now(), usata_il timestamptz, revocata_il timestamptz,
  scrittura boolean not null default false, aggiunte boolean not null default true);
create table public.mcp_permessi (user_id uuid not null, client_id text not null, scrittura boolean not null default false, aggiunte boolean not null default true,
  aggiornato_il timestamptz not null default now(), primary key (user_id, client_id));
-- stub: l'apertura dà l'account (chiave: dall'impronta; token: da auth.uid()); le funzioni a valle registrano com'è stato chiamato
create function public.mcp_uid_app() returns uuid language plpgsql stable as $$
begin
  if coalesce((select auth.jwt()) ? 'client_id', false) then raise sqlstate 'PT403' using message = 'token_oauth_non_ammesso'; end if;
  return auth.uid();
end $$;   -- come la 0116
create function public.mcp_chiave_apri(p_chiave text) returns jsonb language sql stable as $$
  select coalesce((select jsonb_build_object('ok', true, 'user_id', c.user_id) from public.mcp_chiavi c
    where c.impronta = encode(sha256(convert_to(p_chiave, 'utf8')), 'hex') and c.revocata_il is null), jsonb_build_object('ok', false, 'errore', 'chiave_non_valida')) $$;
create function public.mcp_utente_apri() returns jsonb language sql stable as $$ select jsonb_build_object('ok', true, 'user_id', auth.uid()) $$;
create function public.mcp_link_vivo_per(p_uid uuid, p_id uuid, p_azione text, p_scena text) returns jsonb language sql as $$ select jsonb_build_object('ok', true, 'azione', p_azione) $$;
create function public.sch_leggi_per(p_uid uuid, p_id uuid, p_sezione text, p_telefoni boolean) returns jsonb language sql as $$ select jsonb_build_object('ok', true, 'telefoni', p_telefoni) $$;
create function public.pe_eventi_per(p_uid uuid, p_dal date, p_al date, p_sezione text, p_cerca text, p_telefoni boolean) returns jsonb language sql as $$ select jsonb_build_object('ok', true, 'telefoni', p_telefoni) $$;
-- le firme di prima della 0145 (così la migrazione le toglie davvero)
create function public.mcp_permessi_imposta(p_client text, p_scrittura boolean default null, p_aggiunte boolean default null) returns jsonb language sql as $$ select '{}'::jsonb $$;
create function public.mcp_chiave_permessi_imposta(p_id uuid, p_scrittura boolean default null, p_aggiunte boolean default null) returns jsonb language sql as $$ select '{}'::jsonb $$;
create function public.mcp_chiave_crea(p_nome text, p_scrittura boolean default false, p_aggiunte boolean default true) returns jsonb language sql as $$ select '{}'::jsonb $$;
-- righe che ESISTONO GIÀ prima della 0145 (D3: restano spente, le accende la regia con un comando)
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000b1');
insert into public.mcp_chiavi (id, user_id, impronta, prefisso, nome) values ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1', encode(sha256(convert_to('spk_vecchia', 'utf8')), 'hex'), 'spk_vecc', 'vecchia');
insert into public.mcp_permessi (user_id, client_id, scrittura, aggiunte) values ('00000000-0000-0000-0000-0000000000b1', 'app-vecchia', true, true);
