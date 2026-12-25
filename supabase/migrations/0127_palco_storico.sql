-- 0127 — Fase E, lotto E1: cronologia del palco SUL SERVER (progetto Opus «BLOCCO3_PROGETTO.md» § 2, 24-25/12/2026).
-- Oggi il server tiene solo l'ultima versione della riga del progetto; la cronologia vive nel browser (30 punti). Qui nasce `stageplot_palco_storico`:
-- a ogni cambio di `data` un trigger AFTER UPDATE salva lo stato di PRIMA (tutte le scene), così ogni modifica, anche futura dell'agente, si può annullare.
--
--  1. Tabella `stageplot_palco_storico` (punti immutabili), RLS come la 0116: select solo al proprietario, `o3_oauth_nega`, nessuna scrittura dall'API.
--     Aggiunta a `bgl_account_solo_biglietteria` (partendo dalla definizione della 0125, che già tiene `stageplot_spazi`: se un lotto entrato prima la ridefinisce, questa va riscritta sopra la sua).
--  2. Trigger `palco_storico_trg`: fonte da `stageplot.fonte` (vuota = app), client/tipo/riassunto da `stageplot.client|tipo|riassunto`.
--     Dall'agente SEMPRE un punto; dall'editor solo se l'ultimo punto ha più di 10 minuti o non è dell'editor; impronta uguale all'ultimo = niente.
--     NON cambia mai `new.data` (è AFTER) e NON fa mai fallire un salvataggio: ogni errore è catturato e contato in `palco_storico_errori`.
--  3. Potatura nella stessa transazione (`palco_storico_pota_progetto`, in un sottoblocco che non può far fallire il salvataggio): sempre gli ultimi 3 punti; entro 30 giorni
--     gli ultimi 20, poi l'ultimo di ogni giorno (ora di Roma) e tutti gli `agente`/`ripristino`; oltre 30 giorni nient'altro. Tetti: 80 punti e 30 MB per progetto (ultimi 3 esclusi), 30 MB per
--     account (`palco_storico_pota_account`) che vale ANCHE sugli ultimi punti, tenendone solo 1 per progetto quando si è al limite. Righe bloccate saltate (`skip locked`), `lock_timeout` 200 ms.
--     `palco_storico_pota()` per i progetti fermi, chiamata da `stageplot_purge_expired()` (retention-purge).
--  4. `palco_campi_documento()` + `palco_impronta_scena(jsonb)`: le prime 12 cifre md5 dello stato di UNA scena senza i campi del documento (la «versione della scena»).
--  5. Letture: `palco_cronologia_per` e le tre porte (`mcp_palco_cronologia` chiave `spk_`, `mcp_utente_palco_cronologia` token OAuth nel cancello, `palco_cronologia` app). MAI `data`.
--  6. `mcp_leggi_per` (da 0120): + `versione_palco` e, per scena, `versione_scena`, `versione`, `stato`, `esportata`. Nient'altro cambia.
--  7. `stageplot_purge_expired()` (da 0072) richiama `palco_storico_pota()` (errore catturato: la pulizia non si ferma).
--  8. INTERRUTTORE `palco_storico` in `mcp_impostazioni` (valore 0 = spento, DI SERIE; 1 = acceso). Spento: il trigger esce subito (niente copia, niente potatura, il salvataggio
--     è identico a main) e `cronologia_palco` risponde «cronologia non ancora attiva». La cronologia conserva copie intere del palco, contatti di terzi compresi:
--     la frase di privacy § 10 la approva Simone. ACCENSIONE (solo dopo il suo ok sulla privacy):  update public.mcp_impostazioni set valore = 1 where chiave = 'palco_storico';
--     SPEGNIMENTO: la stessa con valore = 0 (i punti già scritti restano, la potatura notturna continua a ridurli).
-- Nessun riempimento iniziale: il primo punto arriva al primo salvataggio dopo l'accensione.
--
-- RITORNO INDIETRO (nell'ordine): `drop trigger if exists palco_storico on public.stageplot_projects;` (si smette di scrivere, il documento non è mai stato toccato);
-- rimettere `mcp_leggi_per` della 0120 e `stageplot_purge_expired()` della 0072; togliere dall'elenco `sicurezza.oauth_ammessi()` la voce `POST /rpc/mcp_utente_palco_cronologia`;
-- rimettere `bgl_account_solo_biglietteria` della 0125; poi (solo quando la regia decide) drop function palco_*/mcp_palco_*/mcp_utente_palco_*; drop table stageplot_palco_storico, palco_storico_errori.
set lock_timeout = '5s';

-- ═══════════════════════════════════════════════ 1. tabelle
create table if not exists public.stageplot_palco_storico (
  id bigint generated always as identity primary key,
  project_id uuid not null references public.stageplot_projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  quando timestamptz not null default now(),
  fonte text not null check (fonte in ('app','mcp','chiave')),
  client text check (client is null or char_length(client) <= 200),
  tipo text not null check (tipo in ('salvataggio','agente','ripristino')),
  data jsonb not null,
  titolo text,
  rev text,
  impronta text not null,
  byte integer not null check (byte >= 0),
  riassunto jsonb not null default '{}'::jsonb check (octet_length(riassunto::text) <= 2048)
);
create index if not exists stageplot_palco_storico_progetto on public.stageplot_palco_storico (project_id, quando desc);
create index if not exists stageplot_palco_storico_utente on public.stageplot_palco_storico (user_id);

-- contatore degli errori del trigger (un giorno, un numero): il salvataggio dell'editor passa comunque
create table if not exists public.palco_storico_errori (
  giorno date primary key,
  n integer not null default 0 check (n >= 0)
);

do $$
declare t text;
begin
  foreach t in array array['stageplot_palco_storico','palco_storico_errori'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('drop policy if exists o3_oauth_nega on public.%I', t);
    execute format($f$create policy o3_oauth_nega on public.%I as restrictive for all to authenticated
      using (not coalesce((select auth.jwt()) ? 'client_id', false)) with check (not coalesce((select auth.jwt()) ? 'client_id', false))$f$, t);
  end loop;
end $$;
grant select on table public.stageplot_palco_storico to authenticated;   -- nessuna scrittura dall'API: scrive il trigger
drop policy if exists "palco storico: lettura del proprietario" on public.stageplot_palco_storico;
create policy "palco storico: lettura del proprietario" on public.stageplot_palco_storico for select to authenticated using ((select auth.uid()) = user_id);

-- i punti non si modificano (la cancellazione c'è solo dalla potatura e a cascata: «elimina per sempre», chiusura dell'account)
create or replace function public.palco_storico_immutabile() returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'la cronologia del palco non si modifica' using errcode = '42501';
end $$;
drop trigger if exists palco_storico_immutabile on public.stageplot_palco_storico;
create trigger palco_storico_immutabile before update on public.stageplot_palco_storico for each row execute function public.palco_storico_immutabile();

-- ═══════════════════════════════════════════════ 2. attrezzi puri
-- I campi che appartengono al DOCUMENTO (uguali in ogni scena): copia di `CAMPI_DOCUMENTO` di index.template.html. Un test dell'app confronta le due liste.
create or replace function public.palco_campi_documento()
returns text[] language sql immutable set search_path = '' as $$
  select array['etichette','docLang','docUnits','allegatiRichiesti','dotazioni','misureStile','pedMisure','pdfOrganico','quoteDaTerra','coloreFamiglie',
    'organicoOrdine','titolo','luogo','evDate','evTime','tipoEvento','techContact','contacts','pdfHeader','pdfPesi','statoDoc','latiTeatro','zonaGap',
    'sonorizzazione','orari','scaletta','customModels','sicurezzaSito','funzioniAutore']::text[]
$$;

-- la «versione della scena»: 12 cifre esadecimali dello stato di UNA scena senza i campi del documento (anche senza `funzioniAutore`, che l'editor ritimbra a ogni salvataggio)
create or replace function public.palco_impronta_scena(p_state jsonb)
returns text language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p_state) = 'object' then left(md5((p_state operator(pg_catalog.-) public.palco_campi_documento())::text), 12) end
$$;

-- «versione del palco»: `updated_at` in microsecondi, come testo opaco
create or replace function public.palco_rev(p_t timestamptz)
returns text language sql immutable set search_path = '' as $$
  select (extract(epoch from p_t) * 1000000)::bigint::text
$$;

-- interruttore: spento di serie (la tabella `mcp_impostazioni` è della 0114)
insert into public.mcp_impostazioni (chiave, valore) values ('palco_storico', 0) on conflict (chiave) do nothing;
create or replace function public.palco_storico_attivo()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select i.valore from public.mcp_impostazioni i where i.chiave = 'palco_storico'), 0) = 1
$$;

-- ═══════════════════════════════════════════════ 3. potatura
-- Regole (tutte con la durata VERA: oltre 30 giorni resta solo l'ultima manciata):
--   sempre gli ultimi 3 punti (anche più vecchi di 30 giorni);
--   entro 30 giorni: gli ultimi 20, poi l'ultimo di ogni giorno (ora di Roma) e tutti gli `agente`/`ripristino`;
--   sopra queste: tetto 80 punti e 30 MB per progetto, (ultimi 3 esclusi) e 30 MB per account, che vale anche sugli ultimi punti: al limite resta 1 punto per progetto
--   (la cronologia non supera mai una copia di ogni progetto: dentro il tetto di spazio dei progetti).
-- La cancellazione salta le righe bloccate da un'altra transazione (`for update skip locked`) e ogni funzione ha un `lock_timeout` brevissimo:
-- un salvataggio non aspetta mai la pulizia notturna.
create or replace function public.palco_storico_pota_progetto(p_id uuid)
returns integer language plpgsql security definer set search_path = '' set lock_timeout = '200ms' as $$
declare v_n integer;
begin
  with r as (
    select h.id, h.quando, h.tipo, h.byte,
           row_number() over (order by h.id desc) as rn,
           row_number() over (partition by (h.quando at time zone 'Europe/Rome')::date order by h.id desc) as rg
      from public.stageplot_palco_storico h where h.project_id = p_id
  ), k as (
    select r.id, r.rn, r.byte,
           (r.rn <= 3 or (r.quando > now() - interval '30 days' and (r.rn <= 20 or r.tipo <> 'salvataggio' or r.rg = 1))) as tieni
      from r
  ), k2 as (
    select k.id, k.rn, k.tieni,
           sum(k.byte) filter (where k.tieni) over (order by k.rn) as cum,
           count(*) filter (where k.tieni) over (order by k.rn) as n_tenuti
      from k
  ), da_togliere as (
    select k2.id from k2 where not k2.tieni or (k2.rn > 3 and (k2.n_tenuti > 80 or k2.cum > 31457280))
  ), via as (
    delete from public.stageplot_palco_storico h
     where h.id in (select s.id from public.stageplot_palco_storico s where s.id in (select d.id from da_togliere d) for update skip locked)
    returning 1
  )
  select count(*) into v_n from via;
  return v_n;
end $$;

-- tetto per account: se tutti i punti dell'account superano 30 MB, via i più vecchi, salvo l'ultimo di ogni progetto
create or replace function public.palco_storico_pota_account(p_uid uuid)
returns integer language plpgsql security definer set search_path = '' set lock_timeout = '200ms' as $$
declare v_n integer := 0;
begin
  if coalesce((select sum(h.byte) from public.stageplot_palco_storico h where h.user_id = p_uid), 0) <= 31457280 then return 0; end if;
  with r as (
    select h.id, h.byte, row_number() over (partition by h.project_id order by h.id desc) as rp
      from public.stageplot_palco_storico h where h.user_id = p_uid
  ), t as (select sum(r.byte) as tot from r),
  c as (select r.id, r.byte, sum(r.byte) over (order by r.id) as cs from r where r.rp > 1),
  da_togliere as (select c.id from c, t where t.tot - (c.cs - c.byte) > 31457280),
  via as (
    delete from public.stageplot_palco_storico h
     where h.id in (select s.id from public.stageplot_palco_storico s where s.id in (select d.id from da_togliere d) for update skip locked)
    returning 1
  )
  select count(*) into v_n from via;
  return v_n;
end $$;

-- progetti fermi (la pulizia quotidiana): chi ha punti da togliere (oltre i 30 giorni salvo gli ultimi 3, o oltre i tetti). In ordine di progetto, al massimo 500 a giro;
-- poi gli account sopra i 30 MB.
create or replace function public.palco_storico_pota()
returns integer language plpgsql security definer set search_path = '' as $$
declare r record; v_tot integer := 0;
begin
  for r in select q.project_id from (
             select h.project_id from public.stageplot_palco_storico h
              group by h.project_id
             having (count(*) filter (where h.quando < now() - interval '30 days') > 0 and count(*) > 3) or count(*) > 80 or sum(h.byte) > 31457280) q
            order by q.project_id limit 500 loop
    v_tot := v_tot + public.palco_storico_pota_progetto(r.project_id);
  end loop;
  for r in select h.user_id from public.stageplot_palco_storico h group by h.user_id having sum(h.byte) > 31457280 order by h.user_id limit 100 loop
    v_tot := v_tot + public.palco_storico_pota_account(r.user_id);
  end loop;
  return v_tot;
end $$;

-- ═══════════════════════════════════════════════ 4. il trigger
create or replace function public.palco_storico_trg()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_fonte text; v_tipo text; v_client text; v_imp text; v_ult record; v_ris jsonb; v_x jsonb; v_ops jsonb; v_scene integer; v_el jsonb; v_vars jsonb; v_txt text;
begin
  begin
    if not public.palco_storico_attivo() then return null; end if;   -- spento (di serie): né copia né potatura
    if old.data is null then return null; end if;
    v_fonte := coalesce(nullif(current_setting('stageplot.fonte', true), ''), 'app');
    if v_fonte not in ('app', 'mcp', 'chiave') then v_fonte := 'app'; end if;
    v_tipo := case when v_fonte = 'app' then 'salvataggio' when current_setting('stageplot.tipo', true) = 'ripristino' then 'ripristino' else 'agente' end;
    select h.id, h.fonte, h.quando, h.impronta into v_ult from public.stageplot_palco_storico h where h.project_id = old.id order by h.id desc limit 1;
    if v_ult.id is not null and v_fonte = 'app' and v_ult.fonte = 'app' and v_ult.quando > now() - interval '10 minutes' then return null; end if;   -- prima del calcolo dell'impronta: è il caso più comune
    v_imp := md5(old.data::text);
    if v_ult.id is not null and v_ult.impronta = v_imp then return null; end if;

    -- riassunto: scene ed elementi per scena (sempre), operazioni e scena dell'agente (solo forme note, lunghezze limitate)
    if jsonb_typeof(old.data -> 'variants') = 'array' then v_vars := old.data -> 'variants';
    elsif jsonb_typeof(old.data) = 'object' then v_vars := jsonb_build_array(jsonb_build_object('state', old.data));
    else v_vars := '[]'::jsonb; end if;
    v_scene := jsonb_array_length(v_vars);
    select coalesce(jsonb_agg(case when jsonb_typeof(z.val #> '{state,items}') = 'array' then jsonb_array_length(z.val #> '{state,items}') else 0 end order by z.o), '[]'::jsonb)
      into v_el from (select y.val, y.o from jsonb_array_elements(v_vars) with ordinality y(val, o) order by y.o limit 30) z;
    v_ris := jsonb_build_object('scene', v_scene, 'elementi_per_scena', v_el);
    if v_fonte <> 'app' then
      begin
        v_x := nullif(current_setting('stageplot.riassunto', true), '')::jsonb;
      exception when others then v_x := null;
      end;
      if jsonb_typeof(v_x) = 'object' then
        if jsonb_typeof(v_x -> 'scena') = 'string' then v_ris := v_ris || jsonb_build_object('scena', left(regexp_replace(v_x ->> 'scena', E'[\\x00-\\x1f\\x7f]', '', 'g'), 40)); end if;
        if jsonb_typeof(v_x -> 'operazioni') = 'array' then
          select coalesce(jsonb_agg(to_jsonb(left(regexp_replace(q.t, E'[\\x00-\\x1f\\x7f]', '', 'g'), 100)) order by q.o), '[]'::jsonb) into v_ops
            from (select z.val #>> '{}' as t, z.o from jsonb_array_elements(v_x -> 'operazioni') with ordinality z(val, o) where jsonb_typeof(z.val) = 'string' order by z.o limit 12) q;
          v_ris := v_ris || jsonb_build_object('operazioni', v_ops);
        end if;
      end if;
      if octet_length(v_ris::text) > 2000 then v_ris := v_ris - 'operazioni'; end if;
    end if;

    v_client := left(regexp_replace(coalesce(current_setting('stageplot.client', true), ''), E'[\\x00-\\x1f\\x7f]', '', 'g'), 200);
    v_txt := old.data::text;
    insert into public.stageplot_palco_storico (project_id, user_id, fonte, client, tipo, data, titolo, rev, impronta, byte, riassunto)
      values (old.id, old.user_id, v_fonte, nullif(v_client, ''), v_tipo, old.data, old.title, public.palco_rev(old.updated_at), v_imp, octet_length(v_txt), v_ris);
    -- la potatura sta nella stessa transazione ma in un sottoblocco suo: se non riesce (righe bloccate, tempo scaduto) il punto resta e il salvataggio passa
    begin
      perform public.palco_storico_pota_progetto(old.id);
      perform public.palco_storico_pota_account(old.user_id);
    exception when lock_not_available or query_canceled or others then
      begin
        insert into public.palco_storico_errori as e (giorno, n) values ((now() at time zone 'Europe/Rome')::date, 1)
          on conflict (giorno) do update set n = e.n + 1;
      exception when others then null;
      end;
    end;
  exception when query_canceled or others then
    begin
      insert into public.palco_storico_errori as e (giorno, n) values ((now() at time zone 'Europe/Rome')::date, 1)
        on conflict (giorno) do update set n = e.n + 1;
    exception when others then null;
    end;
  end;
  return null;
end $$;

drop trigger if exists palco_storico on public.stageplot_projects;
create trigger palco_storico after update of data on public.stageplot_projects
  for each row when (old.data is distinct from new.data) execute function public.palco_storico_trg();

-- ═══════════════════════════════════════════════ 5. letture
create or replace function public.palco_cronologia_per(p_uid uuid, p_id uuid, p_quante integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_q integer := least(greatest(coalesce(p_quante, 20), 1), 50); v_p record; v_tot integer;
begin
  if not public.palco_storico_attivo() then return jsonb_build_object('ok', false, 'errore', 'cronologia_spenta'); end if;
  select p.id, p.updated_at into v_p from public.stageplot_projects p where p.id = p_id and p.user_id = p_uid and p.deleted_at is null;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  select count(*) into v_tot from public.stageplot_palco_storico h where h.project_id = p_id and h.user_id = p_uid;
  return jsonb_build_object('ok', true, 'id', p_id, 'versione_palco', public.palco_rev(v_p.updated_at), 'totale', v_tot,
    'punti', coalesce((select jsonb_agg(jsonb_build_object(
        'punto', h.id, 'quando', h.quando, 'quando_roma', to_char(h.quando at time zone 'Europe/Rome', 'DD/MM/YYYY HH24:MI'),
        'fonte', h.fonte, 'tipo', h.tipo,
        'scene', coalesce((h.riassunto ->> 'scene')::integer, 0), 'elementi_per_scena', coalesce(h.riassunto -> 'elementi_per_scena', '[]'::jsonb),
        'riassunto', h.riassunto - 'scene' - 'elementi_per_scena') order by h.id desc)
      from (select z.* from public.stageplot_palco_storico z where z.project_id = p_id and z.user_id = p_uid order by z.id desc limit v_q) h), '[]'::jsonb));
end $$;

create or replace function public.mcp_palco_cronologia(p_chiave text, p_id uuid, p_quante integer default 20)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb;
begin
  v_a := public.mcp_chiave_apri(p_chiave);
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  return public.palco_cronologia_per((v_a ->> 'user_id')::uuid, p_id, p_quante);
end $$;

create or replace function public.mcp_utente_palco_cronologia(p_id uuid, p_quante integer default 20)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb;
begin
  v_a := public.mcp_utente_apri();
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  return public.palco_cronologia_per((v_a ->> 'user_id')::uuid, p_id, p_quante);
end $$;

create or replace function public.palco_cronologia(p_id uuid, p_quante integer default 20)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app();
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  return public.palco_cronologia_per(v_uid, p_id, p_quante);
end $$;

-- ═══════════════════════════════════════════════ 6. permessi delle funzioni
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sg from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname in ('palco_campi_documento','palco_impronta_scena','palco_rev','palco_storico_attivo','palco_storico_pota_progetto','palco_storico_pota_account','palco_storico_pota',
                                                         'palco_storico_trg','palco_storico_immutabile','palco_cronologia_per') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sg);
    execute format('grant execute on function %s to service_role', f.sg);
  end loop;
end $$;
revoke all on function public.mcp_palco_cronologia(text, uuid, integer) from public, anon, authenticated;
grant execute on function public.mcp_palco_cronologia(text, uuid, integer) to anon, authenticated, service_role;   -- con la chiave `spk_`
revoke all on function public.mcp_utente_palco_cronologia(uuid, integer) from public, anon, authenticated;
grant execute on function public.mcp_utente_palco_cronologia(uuid, integer) to authenticated, service_role;   -- il cancello (0104) la lascia ai soli token con client_id
revoke all on function public.palco_cronologia(uuid, integer) from public, anon, authenticated;
grant execute on function public.palco_cronologia(uuid, integer) to authenticated, service_role;   -- app: sessione normale, i token OAuth sono respinti nel corpo

do $$
declare v text[]; x text;
begin
  v := sicurezza.oauth_ammessi();
  foreach x in array array['POST /rpc/mcp_utente_palco_cronologia'] loop
    if not (x = any (v)) then v := v || x; end if;
  end loop;
  execute format('create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable set search_path = '''' as $q$ select %L::text[] $q$', v);
end $$;

-- ═══════════════════════════════════════════════ 7. la pulizia degli account «solo biglietteria» guarda anche la tabella nuova (definizione della 0125 + una riga: tiene `stageplot_spazi` e `stageplot_palco_storico`)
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
$$;

-- ═══════════════════════════════════════════════ 8. `mcp_leggi_per`: dalla definizione della 0120, più `versione_palco` e i quattro campi per scena (firma e permessi invariati)
create or replace function public.mcp_leggi_per(p_uid uuid, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_p record;
  v_vars jsonb;
  v_scene jsonb;
  v_att text;
begin
  select p.id, p.title, p.updated_at, p.is_locked, p.data into v_p from public.stageplot_projects p
    where p.id = p_id and p.user_id = p_uid and p.deleted_at is null;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;

  -- documento con scene (`variants`) oppure vecchio stato nudo (una scena sola); altro = nessuna scena
  if jsonb_typeof(v_p.data -> 'variants') = 'array' then v_vars := v_p.data -> 'variants';
  elsif jsonb_typeof(v_p.data) = 'object' then
    v_vars := jsonb_build_array(jsonb_build_object('id', 'V1', 'name', 'Scena 1', 'state', v_p.data));
  else v_vars := '[]'::jsonb;
  end if;

  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id', case when jsonb_typeof(v.val -> 'id') in ('string', 'number') then left(v.val ->> 'id', 40) end,
      'nome', case when jsonb_typeof(v.val -> 'name') = 'string' then left(v.val ->> 'name', 80) end,
      'alternativa', case when jsonb_typeof(v.val #> '{state,variante}') = 'string' then left(v.val #>> '{state,variante}', 80) end,
      -- E1 (0127): la versione della scena (per scrivere solo se non è cambiata), il numero vN, bozza/chiusa, esportata sì/no
      'versione_scena', public.palco_impronta_scena(v.val -> 'state'),
      'versione', case when jsonb_typeof(v.val #> '{state,versione}') = 'number' and (v.val #>> '{state,versione}') ~ '^[0-9]{1,3}$' then v.val #> '{state,versione}' end,
      'stato', case when coalesce(v.val #>> '{state,status}', 'bozza') in ('', 'bozza') then 'bozza' else 'chiusa' end,
      'esportata', coalesce((jsonb_typeof(v.val #> '{state,pdfEsportato}') = 'object')
                   or (jsonb_typeof(v.val #> '{state,storico}') = 'array' and (v.val #>> '{state,versione}') is not null
                       and exists (select 1 from jsonb_array_elements(v.val #> '{state,storico}') e where jsonb_typeof(e) = 'object' and e ->> 'v' = v.val #>> '{state,versione}')), false),
      'palco', case when jsonb_typeof(v.val #> '{state,stage}') = 'object' then jsonb_build_object(
                 'w', case when jsonb_typeof(v.val #> '{state,stage,w}') = 'number' then v.val #> '{state,stage,w}' end,
                 'd', case when jsonb_typeof(v.val #> '{state,stage,d}') = 'number' then v.val #> '{state,stage,d}' end) end,
      'elementi_totali', (select count(*) from jsonb_array_elements(case when jsonb_typeof(v.val #> '{state,items}') = 'array' then v.val #> '{state,items}' else '[]'::jsonb end) z where jsonb_typeof(z) = 'object'),
      'elementi', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
          'id', case when jsonb_typeof(i.val -> 'id') in ('string', 'number') then left(i.val ->> 'id', 40) end,
          'tipo', case when jsonb_typeof(i.val -> 'type') = 'string' then left(i.val ->> 'type', 60) end,
          'etichetta', case when jsonb_typeof(i.val -> 'label') = 'string' then left(i.val ->> 'label', 80) end,
          'x', case when jsonb_typeof(i.val -> 'x') = 'number' then i.val -> 'x' end,
          'y', case when jsonb_typeof(i.val -> 'y') = 'number' then i.val -> 'y' end,
          'rot', case when jsonb_typeof(i.val -> 'rot') = 'number' then i.val -> 'rot' end,
          'w', case when jsonb_typeof(i.val -> 'w') = 'number' then i.val -> 'w' end,
          'd', case when jsonb_typeof(i.val -> 'd') = 'number' then i.val -> 'd' end,
          'sedia', case when jsonb_typeof(i.val -> 'sedia') = 'boolean' then i.val -> 'sedia' end,
          'leggio', case when jsonb_typeof(i.val -> 'leggio') = 'boolean' then i.val -> 'leggio' end,
          'ampli', case when jsonb_typeof(i.val -> 'ampli') = 'boolean' then i.val -> 'ampli' end,
          -- Q5b: i campi che cambiano persone, sedute e ingombro di una postazione (come li usa l'app); valori fuori elenco = assenti
          'doppia', case when jsonb_typeof(i.val -> 'doppia') = 'boolean' then i.val -> 'doppia' end,
          'sep', case when jsonb_typeof(i.val -> 'sep') = 'number' then case when (i.val ->> 'sep')::numeric between 0 and 1000 then i.val -> 'sep' end end,
          'posa', case when i.val ->> 'posa' = 'piedi' then to_jsonb('piedi'::text) end,
          'look', case when i.val ->> 'look' = 'schematico' then to_jsonb('schematico'::text) end,
          'vsec', case when jsonb_typeof(i.val -> 'vsec') = 'number' and i.val ->> 'vsec' in ('1', '2') then i.val -> 'vsec' end
        )) order by i.o), '[]'::jsonb)
        from (select z.val, z.o from jsonb_array_elements(case when jsonb_typeof(v.val #> '{state,items}') = 'array' then v.val #> '{state,items}' else '[]'::jsonb end)
                with ordinality as z(val, o) where jsonb_typeof(z.val) = 'object' order by z.o limit 300) i)
    )) order by v.o), '[]'::jsonb)
    into v_scene
    from (select z.val, z.o from jsonb_array_elements(v_vars) with ordinality as z(val, o) where jsonb_typeof(z.val) = 'object' order by z.o limit 20) v;

  -- scena aperta nell'editor all'ultimo salvataggio: solo se ha la forma di un id scena E sta tra le scene restituite
  v_att := case when jsonb_typeof(v_p.data -> 'active') = 'string' then v_p.data ->> 'active' end;
  if v_att is null or v_att !~ '^V[a-z0-9]{1,20}$'
     or not exists (select 1 from jsonb_array_elements(v_scene) q where q ->> 'id' = v_att) then v_att := null; end if;

  return jsonb_build_object('ok', true, 'id', v_p.id, 'titolo', left(v_p.title, 120), 'aggiornato_il', v_p.updated_at,
                            'bloccato', coalesce(v_p.is_locked, false), 'attiva', v_att, 'scene', v_scene,
                            'versione_palco', public.palco_rev(v_p.updated_at));
end $$;

-- ═══════════════════════════════════════════════ 9. la pulizia quotidiana (da 0072) richiama la potatura dei progetti fermi
create or replace function public.stageplot_purge_expired()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare a int; f int; l int; bp int; bi int; bt int; pp int := 0;
begin
  delete from public.analytics_events  where created_at   < now() - interval '30 days';
  get diagnostics a = row_count;
  delete from public.feedback_throttle where window_start < now() - interval '7 days';
  get diagnostics f = row_count;
  delete from public.landing_throttle  where window_start < now() - interval '7 days';
  get diagnostics l = row_count;
  update public.bgl_prenotazioni p
     set nome = null, cognome = null, email = null, email_norm = null, token_hash = null, ip_hash = null,
         anonimizzata_il = now()
    from public.bgl_eventi e
   where p.evento_id = e.id and p.anonimizzata_il is null and e.inizio < now() - interval '30 days';
  get diagnostics bp = row_count;
  update public.bgl_prenotazioni p set ip_hash = null
    from public.bgl_eventi e
   where p.evento_id = e.id and p.ip_hash is not null and e.inizio < now() - interval '1 day';
  get diagnostics bi = row_count;
  delete from public.bgl_throttle where window_start < now() - interval '7 days';
  get diagnostics bt = row_count;
  -- cronologia del palco (0127): i progetti fermi; un errore non ferma la pulizia
  begin pp := public.palco_storico_pota(); exception when others then pp := -1; end;
  return jsonb_build_object('analytics_events', a, 'feedback_throttle', f, 'landing_throttle', l,
    'bgl_anonimizzate', bp, 'bgl_impronte', bi, 'bgl_throttle', bt, 'palco_storico_potati', pp);
end;
$$;
