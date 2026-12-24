-- 0113 — MCP L2b: i dati di UNA scena per il disegno (esporta_stageplot). Lotto «MCP L2b ESPORTA 24-12».
--
-- COSA FA. Il Worker `mcp.stageplot.it` (rotta `/_render`) deve portare nel Chromium headless la scena da disegnare. La legge con due RPC gemelle,
-- chiamate con la STESSA credenziale con cui il client ha chiamato lo strumento:
--   · `mcp_utente_dati_render(p_id, p_scena)`        token OAuth (account = `auth.uid()`), ammessa dal cancello (`sicurezza.oauth_ammessi()`);
--   · `mcp_dati_render(p_chiave, p_id, p_scena)`     chiave personale `spk_…`.
-- Entrambe passano dal punto d'ingresso unico (`mcp_utente_apri` / `mcp_chiave_apri`: sessione viva, abilitazione o blocco, frequenza 60/min e 2000/24 h)
-- e poi dal corpo comune `mcp_dati_render_per(uid, id, scena)`.
--
-- COSA RESTITUISCONO: {ok, titolo, scena_indice, scena_id, scena (lo state della variante scelta; senza `p_scena` la ATTIVA), documento_campi (i
-- CAMPI_DOCUMENTO del documento, quelli che l'editor tiene uguali in ogni scena), venue_image (la planimetria, colonna a parte, o null)}.
-- MAI `share_token`, `user_id`, email, né altre colonne. Progetto altrui o nel Cestino = `non_trovato` (come `mcp_leggi_per`).
--
-- LIMITI (progetto § 5.4): ogni disegno riuscito vale 10 nel conteggio per minuto (si aggiungono 9 al peso 1 di `apri`, DOPO il successo), e c'è un tetto proprio:
-- 20 disegni all'ora e 100 al giorno per account, `troppe_richieste` oltre. I disegni si contano in `mcp_render_uso` (una riga per disegno riuscito;
-- chi non trova il progetto non consuma). NOTA: l'RPC gira PRIMA della cache del Worker (la chiave della cache si calcola dai dati), quindi anche un
-- disegno servito dalla cache conta: è più prudente di § 5.4 («quelli serviti dalla cache non contano»), da rivedere dopo le misure.
--
-- TABELLA `mcp_render_uso(user_id, quando)`: SENZA riferimento ad auth.users (come un registro che si pota da solo: a ogni chiamata si cancellano le righe
-- di oltre 2 giorni), RLS accesa, nessun permesso ad anon/authenticated, policy RESTRICTIVE `o3_oauth_nega` come ogni tabella di `public` (0104 § 6).
--
-- RITORNO INDIETRO: ripetere `sicurezza.oauth_ammessi()` della 0104 (4 voci), poi
--   drop function public.mcp_utente_dati_render(uuid, text), public.mcp_dati_render(text, uuid, text), public.mcp_dati_render_per(uuid, uuid, text);
--   drop table public.mcp_render_uso;
set lock_timeout = '5s';

create table if not exists public.mcp_render_uso (
  user_id uuid not null,
  quando timestamptz not null default now()
);
create index if not exists mcp_render_uso_utente on public.mcp_render_uso (user_id, quando);
alter table public.mcp_render_uso enable row level security;
revoke all on table public.mcp_render_uso from public, anon, authenticated;
drop policy if exists o3_oauth_nega on public.mcp_render_uso;
create policy o3_oauth_nega on public.mcp_render_uso as restrictive for all to authenticated
  using (not coalesce((select auth.jwt()) ? 'client_id', false))
  with check (not coalesce((select auth.jwt()) ? 'client_id', false));

-- il corpo comune: `p_uid` è l'account già verificato (dal token o dalla chiave), mai un parametro dell'API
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
  if v_ora >= 20 or v_giorno >= 100 then return jsonb_build_object('ok', false, 'errore', 'troppe_richieste'); end if;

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

-- con il token OAuth: peso 10 sul conteggio per minuto (apri ha già contato 1)
create or replace function public.mcp_utente_dati_render(p_id uuid, p_scena text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_r jsonb;
begin
  v_a := public.mcp_utente_apri();
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_r := public.mcp_dati_render_per((v_a ->> 'user_id')::uuid, p_id, p_scena);
  -- il peso 10 si paga solo per un disegno vero (chi non trova il progetto o sbaglia la scena resta a peso 1)
  if (v_r ->> 'ok')::boolean is true then
    update public.mcp_uso_utente set n = n + 9 where user_id = (v_a ->> 'user_id')::uuid and minuto = date_trunc('minute', now());
  end if;
  return v_r;
end $$;

-- con la chiave personale
create or replace function public.mcp_dati_render(p_chiave text, p_id uuid, p_scena text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_r jsonb;
begin
  v_a := public.mcp_chiave_apri(p_chiave);
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_r := public.mcp_dati_render_per((v_a ->> 'user_id')::uuid, p_id, p_scena);
  if (v_r ->> 'ok')::boolean is true then
    update public.mcp_uso set n = n + 9 where minuto = date_trunc('minute', now())
      and chiave_id = (select c.id from public.mcp_chiavi c where c.impronta = encode(sha256(convert_to(p_chiave, 'utf8')), 'hex'));
  end if;
  return v_r;
end $$;

-- la lista degli ammessi: UNICA fonte (0104 § 2), ora con la quinta voce
create or replace function sicurezza.oauth_ammessi()
returns text[] language sql immutable set search_path = '' as $$
  select array[
    'POST /rpc/mcp_utente_abilitato',
    'POST /rpc/mcp_utente_crea',
    'POST /rpc/mcp_utente_elenco',
    'POST /rpc/mcp_utente_leggi',
    'POST /rpc/mcp_utente_dati_render'
  ]::text[]
$$;

-- permessi, funzione per funzione (il test «una funzione a cui si toglie l'execute lo ridà alla service_role» legge ogni revoke)
revoke all on function public.mcp_dati_render_per(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.mcp_dati_render_per(uuid, uuid, text) to service_role;
revoke all on function public.mcp_utente_dati_render(uuid, text) from public, anon, authenticated;
grant execute on function public.mcp_utente_dati_render(uuid, text) to authenticated, service_role;   -- il cancello (0104) la lascia ai soli token con client_id
revoke all on function public.mcp_dati_render(text, uuid, text) from public, anon, authenticated;
grant execute on function public.mcp_dati_render(text, uuid, text) to anon, authenticated, service_role;   -- con la chiave `spk_`, come mcp_leggi
