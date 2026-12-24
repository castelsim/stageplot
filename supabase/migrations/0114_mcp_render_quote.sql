-- 0114 — MCP L2d: quote dei disegni (tetto globale giornaliero, tetto per account, riserva) e impostazioni. Lotto «MCP L2d VELOCITÀ QUOTE 24-12».
--
-- PERCHÉ. Il connettore è aperto a tutti (0112) e `esporta_stageplot` (0113) apre un Chromium di Cloudflare Browser Rendering. Sul piano Free i minuti
-- di browser sono 10 al giorno IN COMUNE: un solo utente poteva consumarli e lasciare l'organizzatore senza PNG la sera del concerto.
-- Decisione di Simone (24/12/2026): si resta sul piano gratuito finché i numeri non giustificano il pagamento. I tetti stanno in una tabella
-- (`mcp_impostazioni`), si alzano con UNA migrazione di una riga lanciata dalla regia; il database di produzione non si tocca a mano.
--
-- COSA FA
--  1. `mcp_impostazioni(chiave, valore)`: i tre numeri di serie. Nessun permesso ad anon/authenticated, RLS + policy RESTRICTIVE `o3_oauth_nega`.
--       render_tetto_globale  = 32   disegni NUOVI al giorno per chi non è in riserva (tutti insieme)
--       render_tetto_account  = 10   disegni NUOVI al giorno per ogni account fuori dalla riserva
--       render_riserva        = 30   disegni NUOVI al giorno, tutti insieme, per gli account già in `mcp_abilitati`
--     I tetti contano i disegni, non il tempo (un disegno può durare fino a 30 s): per questo 32 + 30 = 62 avvii (~8 s l'uno = ~8,3 minuti nominali dei 10 del Free) e in più
--     la VALVOLA A TEMPO del Worker, che legge i millisecondi di browser del giorno (KV `uso:AAAA-MM-GG`) e oltre 6 minuti ferma chi NON è in riserva. Per questo le RPC di
--     conteggio rispondono `{ok:true, riserva:bool}`: la riserva (30 disegni, ~4 minuti) resta sempre servita.
--  2. `mcp_render_nuovi(giorno, chiave, n)`: i contatori. Un giorno è il giorno UTC (alle 00:00 UTC ricomincia anche la quota di Cloudflare,
--     [DA VERIFICARE nel pannello]); chiave = 'g' (globale), 'r' (riserva), 'u:<uuid>' (un account fuori riserva). Si pota da solo (oltre 2 giorni).
--  3. RPC «conta il disegno nuovo»: la chiama il Worker SOLO a cache mancata e PRIMA di aprire Chromium, con la stessa credenziale del client:
--       · `mcp_utente_render_conta()`      token OAuth, ammessa dal cancello (sesta voce di `sicurezza.oauth_ammessi()`);
--       · `mcp_render_conta(p_chiave)`     chiave personale `spk_…` (solo account abilitati: la chiave è già riservata a loro);
--       · corpo comune `mcp_render_conta_per(uid)` (nessuno lo esegue: riceve l'account già verificato).
--     Esiti: {ok:true} | {ok:false, errore:'limite_servizio'} (tetto globale o riserva finiti: «riprova domani») | {ok:false, errore:'troppe_richieste'}
--     (i 10 dell'account) | gli errori di `apri` (chiave_non_valida, sessione_chiusa, bloccato, …).
--     ATOMICITÀ: un solo comando `insert … on conflict do update … where n < tetto returning n` per contatore (nessuna lettura-poi-scrittura): due chiamate in parallelo
--     si accodano sulla riga e la seconda rilegge il valore nuovo, quindi il tetto non si supera. Prima si conta l'account, poi il globale; se il globale è
--     pieno, il conto dell'account si restituisce: chi chiama a vuoto consuma solo la PROPRIA quota, mai quella degli altri.
--     Un disegno che poi fallisce nel browser resta contato (il browser si è aperto, il minuto è speso).
--  4. `sicurezza.oauth_ammessi()`: dall'ULTIMA definizione (0113, 5 voci) + `POST /rpc/mcp_utente_render_conta`.
--
-- NON CAMBIA: i tetti per account 20/h e 100/g di `mcp_render_uso` (0113, contano ogni disegno, anche quelli serviti dalla cache) restano com'erano.
--
-- RITORNO INDIETRO: togliere SOLO la propria voce dall'elenco ATTUALE (mai ricrearlo a mano: altre migrazioni, come la scheda evento, ci aggiungono le loro). Niente ricorsione:
--   do $r$ declare v text[] := array_remove(sicurezza.oauth_ammessi(), 'POST /rpc/mcp_utente_render_conta');
--   begin execute format('create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable set search_path = '''' as $q$ select %L::text[] $q$', v); end $r$;
-- poi
--   drop function public.mcp_utente_render_conta(), public.mcp_render_conta(text), public.mcp_render_conta_per(uuid);
--   drop table public.mcp_render_nuovi, public.mcp_impostazioni;
set lock_timeout = '5s';

create table if not exists public.mcp_impostazioni (
  chiave text primary key check (chiave ~ '^[a-z_]{1,40}$'),
  valore integer not null check (valore >= 0 and valore <= 100000)
);
alter table public.mcp_impostazioni enable row level security;
revoke all on table public.mcp_impostazioni from public, anon, authenticated;
drop policy if exists o3_oauth_nega on public.mcp_impostazioni;
create policy o3_oauth_nega on public.mcp_impostazioni as restrictive for all to authenticated
  using (not coalesce((select auth.jwt()) ? 'client_id', false))
  with check (not coalesce((select auth.jwt()) ? 'client_id', false));

insert into public.mcp_impostazioni (chiave, valore) values
  ('render_tetto_globale', 32),
  ('render_tetto_account', 10),
  ('render_riserva', 30)
on conflict (chiave) do nothing;

create table if not exists public.mcp_render_nuovi (
  giorno date not null,
  chiave text not null check (chiave ~ '^(g|r|u:[0-9a-f-]{36})$'),
  n integer not null default 0 check (n >= 0),
  primary key (giorno, chiave)
);
alter table public.mcp_render_nuovi enable row level security;
revoke all on table public.mcp_render_nuovi from public, anon, authenticated;
drop policy if exists o3_oauth_nega on public.mcp_render_nuovi;
create policy o3_oauth_nega on public.mcp_render_nuovi as restrictive for all to authenticated
  using (not coalesce((select auth.jwt()) ? 'client_id', false))
  with check (not coalesce((select auth.jwt()) ? 'client_id', false));

-- il corpo comune: `p_uid` è l'account già verificato (dal token o dalla chiave), mai un parametro dell'API
create or replace function public.mcp_render_conta_per(p_uid uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_giorno date := (now() at time zone 'UTC')::date;
  v_glob integer := coalesce((select valore from public.mcp_impostazioni where chiave = 'render_tetto_globale'), 32);
  v_acc integer := coalesce((select valore from public.mcp_impostazioni where chiave = 'render_tetto_account'), 10);
  v_ris integer := coalesce((select valore from public.mcp_impostazioni where chiave = 'render_riserva'), 30);
  v_n integer;
  v_k text := 'u:' || p_uid::text;
begin
  delete from public.mcp_render_nuovi where giorno < v_giorno - 2;

  if exists (select 1 from public.mcp_abilitati a where a.user_id = p_uid) then
    -- riserva: un contatore a parte, i suoi 30 non toccano i 32 degli altri
    if v_ris <= 0 then return jsonb_build_object('ok', false, 'errore', 'limite_servizio'); end if;
    insert into public.mcp_render_nuovi as c (giorno, chiave, n) values (v_giorno, 'r', 1)
      on conflict (giorno, chiave) do update set n = c.n + 1 where c.n < v_ris
      returning c.n into v_n;
    if v_n is null then return jsonb_build_object('ok', false, 'errore', 'limite_servizio'); end if;
    return jsonb_build_object('ok', true, 'riserva', true);
  end if;

  -- 1) la quota dell'account (10): chi la finisce non scopre nulla sul resto
  if v_acc <= 0 then return jsonb_build_object('ok', false, 'errore', 'troppe_richieste'); end if;
  insert into public.mcp_render_nuovi as c (giorno, chiave, n) values (v_giorno, v_k, 1)
    on conflict (giorno, chiave) do update set n = c.n + 1 where c.n < v_acc
    returning c.n into v_n;
  if v_n is null then return jsonb_build_object('ok', false, 'errore', 'troppe_richieste'); end if;

  -- 2) il tetto globale (32): se è pieno, il conto dell'account si restituisce (chi chiama a vuoto non brucia la propria quota per niente né quella altrui)
  v_n := null;
  if v_glob > 0 then
    insert into public.mcp_render_nuovi as c (giorno, chiave, n) values (v_giorno, 'g', 1)
      on conflict (giorno, chiave) do update set n = c.n + 1 where c.n < v_glob
      returning c.n into v_n;
  end if;
  if v_n is null then
    update public.mcp_render_nuovi set n = n - 1 where giorno = v_giorno and chiave = v_k and n > 0;
    return jsonb_build_object('ok', false, 'errore', 'limite_servizio');
  end if;
  return jsonb_build_object('ok', true, 'riserva', false);
end $$;

-- con il token OAuth (peso 1 sul conteggio per minuto, come ogni chiamata)
create or replace function public.mcp_utente_render_conta()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb;
begin
  v_a := public.mcp_utente_apri();
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  return public.mcp_render_conta_per((v_a ->> 'user_id')::uuid);
end $$;

-- con la chiave personale
create or replace function public.mcp_render_conta(p_chiave text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb;
begin
  v_a := public.mcp_chiave_apri(p_chiave);
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  return public.mcp_render_conta_per((v_a ->> 'user_id')::uuid);
end $$;

-- la lista degli ammessi: UNICA fonte (0104 § 2), dall'ULTIMA definizione (0113, 5 voci) con la sesta
create or replace function sicurezza.oauth_ammessi()
returns text[] language sql immutable set search_path = '' as $$
  select array[
    'POST /rpc/mcp_utente_abilitato',
    'POST /rpc/mcp_utente_crea',
    'POST /rpc/mcp_utente_elenco',
    'POST /rpc/mcp_utente_leggi',
    'POST /rpc/mcp_utente_dati_render',
    'POST /rpc/mcp_utente_render_conta'
  ]::text[]
$$;

-- permessi, funzione per funzione (il test «una funzione a cui si toglie l'execute lo ridà alla service_role» legge ogni revoke)
revoke all on function public.mcp_render_conta_per(uuid) from public, anon, authenticated;
grant execute on function public.mcp_render_conta_per(uuid) to service_role;
revoke all on function public.mcp_utente_render_conta() from public, anon, authenticated;
grant execute on function public.mcp_utente_render_conta() to authenticated, service_role;   -- il cancello (0104) la lascia ai soli token con client_id
revoke all on function public.mcp_render_conta(text) from public, anon, authenticated;
grant execute on function public.mcp_render_conta(text) to anon, authenticated, service_role;   -- con la chiave `spk_`, come mcp_dati_render
