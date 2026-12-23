-- 0112 — Connettori ufficiali, lotto U4: il connettore OAuth si apre a TUTTI gli account di stageplot.it
-- (decisione di Simone, 24/12/2026 ~01:30: «sì, apriamolo a tutti»). Lotto «MCP U4 APERTURA 24-12».
--
-- PERCHÉ. La directory di Claude e quella di ChatGPT mandano gli utenti a collegare stageplot.it: con «deve stare in `mcp_abilitati`»
-- chiunque non fosse in elenco leggeva «Questo account non è abilitato». Ora la regola è rovesciata per il TOKEN OAUTH:
-- passa ogni account con una sessione OAuth viva, tranne quelli in `mcp_bloccati` (elenco di blocco, lo gestisce solo il service role).
-- La chiave personale `spk_…` NON cambia: `mcp_chiave_apri`, `mcp_chiavi_mie` e `mcp_chiave_crea` guardano ancora `mcp_abilitati`,
-- quindi la chiave resta solo agli abilitati.
--
-- COSA CAMBIA
--  1. tabella `mcp_bloccati(user_id, motivo, creato_il)`: RLS accesa, nessun permesso a anon/authenticated (solo service role e postgres),
--     policy RESTRICTIVE `o3_oauth_nega` come ogni tabella di `public` (0104 § 6, lo verifica rls-difese-oauth).
--  2. `mcp_utente_apri()`: dalla 0107, con «non deve stare in mcp_bloccati» al posto di «deve stare in mcp_abilitati» (errore `bloccato`).
--     I limiti di frequenza (60/min, 2000/24 h) e la revoca immediata (sessione viva, 0107) restano IDENTICI.
--  3. `mcp_utente_abilitato()`: stessa condizione («non bloccato», sessione viva). Il nome resta: è quello che chiama la funzione `mcp`.
--  4. `mcp_utente_crea()`: tetto di 50 progetti creati nelle ultime 24 ore dall'account (errore `troppi_progetti_oggi`). Si contano le righe
--     di `stageplot_projects` con `created_at` nelle 24 ore, Cestino compreso (creare e cestinare in giro non aggira il tetto); il tetto vale
--     per la via OAuth (le chiavi `spk_` e l'editor non cambiano). Stesso lock per account di `mcp_crea_per`, quindi conteggio e inserimento
--     non si possono sorpassare con due chiamate in parallelo.
--  5. `bgl_account_solo_biglietteria()`: guarda anche `mcp_bloccati` (il test «ogni tabella che punta a un account» lo pretende).
--
-- PARTE DALL'ULTIMA DEFINIZIONE (lezione 23/12): apri/abilitato = 0107; crea = 0104; bgl_account_solo_biglietteria = 0104.
-- Per il blocco CARTELLINA (permessi di scrittura separati, `mcp_permessi`): niente qui lo impedisce; il tetto vale per i soli progetti creati.
--
-- RITORNO INDIETRO (in quest'ordine, dopo aver tolto eventuali righe): ripetere `mcp_utente_apri`/`mcp_utente_abilitato` della 0107,
-- `mcp_utente_crea` e `bgl_account_solo_biglietteria` della 0104, poi `drop table public.mcp_bloccati;`.
set lock_timeout = '5s';

create table if not exists public.mcp_bloccati (
  user_id uuid primary key references auth.users(id) on delete cascade,
  motivo text,
  creato_il timestamptz not null default now()
);
alter table public.mcp_bloccati enable row level security;
revoke all on table public.mcp_bloccati from public, anon, authenticated;

-- Seconda serratura dei token OAuth (0104 § 6): una tabella nata dopo la 0104 la vuole.
drop policy if exists o3_oauth_nega on public.mcp_bloccati;
create policy o3_oauth_nega on public.mcp_bloccati as restrictive for all to authenticated
  using (not coalesce((select auth.jwt()) ? 'client_id', false))
  with check (not coalesce((select auth.jwt()) ? 'client_id', false));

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

-- `abilitato` è una funzione sql (non passa da `mcp_utente_apri`): sessione viva E non bloccato.
create or replace function public.mcp_utente_abilitato()
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (
    select 1 from auth.sessions s
    where s.user_id = auth.uid()
      and s.id = (case when (select auth.jwt()) ->> 'session_id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                       then ((select auth.jwt()) ->> 'session_id')::uuid end)
  ) and not exists (select 1 from public.mcp_bloccati b where b.user_id = auth.uid())
$$;

-- Tetto giornaliero dei progetti creati dal connettore OAuth (50 nelle ultime 24 ore, per account).
create or replace function public.mcp_utente_crea(p_titolo text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb;
begin
  v_a := public.mcp_utente_apri();
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  -- stesso lock di mcp_crea_per (riconosciuto nella stessa transazione): conteggio e inserimento non si sorpassano
  perform pg_advisory_xact_lock(hashtextextended('mcp_crea_progetto:' || (v_a ->> 'user_id'), 0));
  if (select count(*) from (select 1 from public.stageplot_projects p
        where p.user_id = (v_a ->> 'user_id')::uuid and p.created_at > now() - interval '24 hours' limit 50) x) >= 50 then
    return jsonb_build_object('ok', false, 'errore', 'troppi_progetti_oggi');
  end if;
  return public.mcp_crea_per((v_a ->> 'user_id')::uuid, p_titolo, p_data);
end $$;

-- (0104 + una riga: mcp_bloccati)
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
$$;

-- Permessi: `create or replace` conserva quelli della 0104. Le due funzioni nuove di questa migrazione non ne hanno altri da dare.
