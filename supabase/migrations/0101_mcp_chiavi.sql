-- 0101 — Server MCP di stageplot.it, lotto 1: chiavi personali e «crea progetto» (progetto del 21/12/2026, § 3).
--
-- PERCHÉ. Un agente (Claude Code, claude.ai) deve poter creare un progetto nell'account di Simone senza che la Edge Function
-- `mcp` abbia la service role né altri segreti. Quindi: una chiave personale `spk_…` generata dall'account e mostrata UNA volta;
-- nel database resta solo la sua impronta (sha256). La funzione chiama RPC `security definer` che ricevono la chiave IN CHIARO,
-- ne calcolano l'impronta da sole e toccano solo i progetti del PROPRIETARIO della chiave. Se accettassero l'impronta, una copia
-- del database (backup non cifrati) basterebbe a usare la chiave.
--
-- COSA NON CAMBIA PER GLI UTENTI: nessuna tabella o funzione esistente è toccata. Chi non è in `mcp_abilitati` non vede e non
-- può fare niente (nel repo pubblico non c'è nessun uid: Simone si aggiunge con una riga SQL sua).
--
-- 1. Tabelle `mcp_abilitati`, `mcp_chiavi`, `mcp_uso` (RLS accesa; nessun permesso diretto: si passa dalle RPC).
-- 2. RPC per gli utenti con account: `mcp_chiave_crea`, `mcp_chiave_revoca`, `mcp_chiavi_mie`.
-- 3. RPC per l'agente (la chiama la Edge Function con la sola chiave pubblica del sito): `mcp_crea_progetto`.
--
-- Le RPC rispondono con un json `{ok:false, errore:'…'}` invece di sollevare un'eccezione: il conteggio delle richieste
-- (`mcp_uso`) deve restare scritto anche quando la richiesta è rifiutata, e un'eccezione annullerebbe la transazione.
--
-- Prova: `orchestre/test/rls-mcp.test.mjs` (Supabase locale); `rls-difese-anon` elenca `mcp_crea_progetto` fra le RPC di anon.
-- Idempotente: si può ripassare senza effetti.

-- ═══════════════════════════════════════════════════════════════ 1. tabelle
create table if not exists public.mcp_abilitati (
  user_id uuid primary key references auth.users(id) on delete cascade,
  creato_il timestamptz not null default now()
);

create table if not exists public.mcp_chiavi (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  impronta text not null unique check (impronta ~ '^[0-9a-f]{64}$'),   -- sha256 della chiave: mai la chiave
  prefisso text not null check (char_length(prefisso) between 4 and 12),
  nome text not null check (char_length(nome) between 1 and 60),
  creata_il timestamptz not null default now(),
  usata_il timestamptz,
  revocata_il timestamptz
);
create index if not exists mcp_chiavi_user_idx on public.mcp_chiavi (user_id, creata_il desc);

-- una riga per chiave e per minuto: tiene i limiti di frequenza
create table if not exists public.mcp_uso (
  chiave_id uuid not null references public.mcp_chiavi(id) on delete cascade,
  minuto timestamptz not null,
  n integer not null default 0,
  primary key (chiave_id, minuto)
);

alter table public.mcp_abilitati enable row level security;
alter table public.mcp_chiavi enable row level security;
alter table public.mcp_uso enable row level security;

-- Nessuno legge o scrive queste tabelle direttamente, tranne ciò che segue: la chiave (anche l'impronta) non esce mai da una SELECT.
revoke all on table public.mcp_abilitati, public.mcp_chiavi, public.mcp_uso from public, anon, authenticated;
-- Ognuno può vedere SE stesso è abilitato (nessun altro dato).
grant select on table public.mcp_abilitati to authenticated;
drop policy if exists "mcp_abilitati: la propria riga" on public.mcp_abilitati;
create policy "mcp_abilitati: la propria riga" on public.mcp_abilitati
  for select to authenticated using (user_id = auth.uid());

-- ═══════════════════════════════════════════════════════════════ 2. gestione delle chiavi (utenti con account)
-- Crea una chiave: 32 byte casuali, mostrata UNA volta in questa risposta. Al massimo 5 attive.
create or replace function public.mcp_chiave_crea(p_nome text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_nome text := btrim(coalesce(p_nome, ''));
  v_chiave text;
  v_id uuid;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if not exists (select 1 from public.mcp_abilitati a where a.user_id = v_uid) then
    return jsonb_build_object('ok', false, 'errore', 'non_abilitato');
  end if;
  if v_nome = '' then v_nome := 'Agente'; end if;
  if char_length(v_nome) > 60 then v_nome := left(v_nome, 60); end if;
  -- il controllo e l'inserimento stanno nella stessa transazione: si serializza per account
  perform pg_advisory_xact_lock(hashtextextended('mcp_chiave_crea:' || v_uid::text, 0));
  if (select count(*) from public.mcp_chiavi c where c.user_id = v_uid and c.revocata_il is null) >= 5 then
    return jsonb_build_object('ok', false, 'errore', 'troppe_chiavi');
  end if;
  v_chiave := 'spk_' || encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.mcp_chiavi (user_id, impronta, prefisso, nome)
    values (v_uid, encode(sha256(convert_to(v_chiave, 'utf8')), 'hex'), left(v_chiave, 8), v_nome)
    returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id, 'chiave', v_chiave, 'prefisso', left(v_chiave, 8), 'nome', v_nome);
end $$;

create or replace function public.mcp_chiave_revoca(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_n integer;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  update public.mcp_chiavi set revocata_il = now()
    where id = p_id and user_id = v_uid and revocata_il is null;
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', v_n = 1);
end $$;

-- L'elenco delle proprie chiavi, SENZA impronta. `abilitato` decide se l'editor mostra la voce «Collega un agente».
create or replace function public.mcp_chiavi_mie()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_ab boolean;
begin
  if v_uid is null then return jsonb_build_object('abilitato', false, 'chiavi', '[]'::jsonb); end if;
  v_ab := exists (select 1 from public.mcp_abilitati a where a.user_id = v_uid);
  if not v_ab then return jsonb_build_object('abilitato', false, 'chiavi', '[]'::jsonb); end if;
  return jsonb_build_object('abilitato', true, 'chiavi', coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'prefisso', c.prefisso, 'creata_il', c.creata_il,
                                        'usata_il', c.usata_il, 'revocata_il', c.revocata_il) order by c.creata_il desc)
    from public.mcp_chiavi c where c.user_id = v_uid), '[]'::jsonb));
end $$;

-- ═══════════════════════════════════════════════════════════════ 3. l'agente: crea un progetto
-- Riconosce la chiave (impronta calcolata QUI), applica i limiti (60 al minuto, 2000 nelle ultime 24 ore), controlla il documento
-- e inserisce il progetto per il PROPRIETARIO della chiave. `user_id` non è mai un parametro e non si legge dal documento.
-- Il trigger dei 500 progetti (0071) scatta solo per il ruolo `authenticated`: qui il tetto si ricontrolla a mano.
create or replace function public.mcp_crea_progetto(p_chiave text, p_titolo text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_imp text;
  v_ch public.mcp_chiavi%rowtype;
  v_min timestamptz := date_trunc('minute', now());
  v_n integer;
  v_giorno bigint;
  v_titolo text := btrim(coalesce(p_titolo, ''));
  v_id uuid;
  v_agg timestamptz;
begin
  if p_chiave is null or char_length(p_chiave) < 20 or char_length(p_chiave) > 200 or left(p_chiave, 4) <> 'spk_' then
    return jsonb_build_object('ok', false, 'errore', 'chiave_non_valida');
  end if;
  v_imp := encode(sha256(convert_to(p_chiave, 'utf8')), 'hex');
  select * into v_ch from public.mcp_chiavi c where c.impronta = v_imp and c.revocata_il is null;
  if not found or not exists (select 1 from public.mcp_abilitati a where a.user_id = v_ch.user_id) then
    return jsonb_build_object('ok', false, 'errore', 'chiave_non_valida');
  end if;

  -- frequenza: la riga si scrive anche se la richiesta viene rifiutata
  insert into public.mcp_uso (chiave_id, minuto, n) values (v_ch.id, v_min, 1)
    on conflict (chiave_id, minuto) do update set n = public.mcp_uso.n + 1
    returning n into v_n;
  delete from public.mcp_uso where chiave_id = v_ch.id and minuto < now() - interval '2 days';
  select coalesce(sum(u.n), 0) into v_giorno from public.mcp_uso u where u.chiave_id = v_ch.id and u.minuto > now() - interval '24 hours';
  update public.mcp_chiavi set usata_il = now() where id = v_ch.id;
  if v_n > 60 or v_giorno > 2000 then
    return jsonb_build_object('ok', false, 'errore', 'troppe_richieste');
  end if;

  -- titolo e documento: controllo minimo (il resto lo fa il costruttore della funzione e, alla fine, l'editor)
  if v_titolo = '' or char_length(v_titolo) > 120 or v_titolo ~ '[[:cntrl:]]' then
    return jsonb_build_object('ok', false, 'errore', 'titolo_non_valido');
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' or p_data -> '_doc' is distinct from '1'::jsonb
     or jsonb_typeof(p_data -> 'variants') is distinct from 'array'
     or (case when jsonb_typeof(p_data -> 'variants') = 'array' then jsonb_array_length(p_data -> 'variants') else 0 end) not between 1 and 20 then
    return jsonb_build_object('ok', false, 'errore', 'documento_non_valido');
  end if;
  if octet_length(p_data::text) > 2 * 1024 * 1024 then
    return jsonb_build_object('ok', false, 'errore', 'documento_troppo_grande');
  end if;

  -- tetto di progetti vivi per account (stesso numero del trigger 0071)
  perform pg_advisory_xact_lock(hashtextextended('mcp_crea_progetto:' || v_ch.user_id::text, 0));
  if (select count(*) from (select 1 from public.stageplot_projects p where p.user_id = v_ch.user_id and p.deleted_at is null limit 500) x) >= 500 then
    return jsonb_build_object('ok', false, 'errore', 'troppi_progetti');
  end if;

  insert into public.stageplot_projects (user_id, schema_version, title, data)
    values (v_ch.user_id, coalesce((p_data ->> '_v')::integer, 5), v_titolo, p_data)
    returning id, updated_at into v_id, v_agg;
  return jsonb_build_object('ok', true, 'id', v_id, 'titolo', v_titolo, 'aggiornato_il', v_agg);
end $$;

-- ═══════════════════════════════════════════════════════════════ permessi
revoke all on function public.mcp_chiave_crea(text), public.mcp_chiave_revoca(uuid), public.mcp_chiavi_mie(),
                       public.mcp_crea_progetto(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.mcp_chiave_crea(text), public.mcp_chiave_revoca(uuid), public.mcp_chiavi_mie() to authenticated;
-- La chiamata dell'agente arriva dalla Edge Function con la sola chiave pubblica del sito (anon) o, dal browser, con un account.
grant execute on function public.mcp_crea_progetto(text, text, jsonb) to anon, authenticated;

-- La pulizia degli account «solo biglietteria» (0078…0097) deve guardare anche le tabelle nuove: un riferimento ad
-- auth.users non elencato lì farebbe sparire la chiave (cascade) senza che l'utente lo sappia. Il test D9 lo verifica.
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
$$;
