-- 0124 — Tetto di SPAZIO per account (audit di sicurezza 25/12/2026, M3, lotto sic_3).
--
-- PERCHÉ: la 0071 limita i progetti vivi a 500 per account ma non i byte. Per riga `data` ≤ 6 MB, `thumbnail` ≤ 1 MB,
-- `venue_image` ≤ 16 MB: ~11 GB per account, e le righe nel Cestino non contavano. Con il disco pieno il database passa in
-- sola lettura per TUTTI. Oggi il database pesa 107 MB e l'account più grande 26 MB.
--
-- COSA: un contatore dei byte per account (tabella `stageplot_spazio`, aggiornata dal trigger nella stessa transazione) e un
-- trigger su `stageplot_projects` che rifiuta una scrittura che FA CRESCERE lo spazio oltre il tetto. Il Cestino conta (righe con
-- `deleted_at` incluse): si libera spazio svuotandolo. Il contatore evita la somma su 500 righe da MB a ogni salvataggio automatico.
--
-- TETTO PROVVISORIO: 300 MB = decisione D2 di Simone (da prendere). Se sceglie un altro numero, si cambia SOLO la funzione
-- `stageplot_spazio_tetto()` qui sotto (e il messaggio si adegua da solo).
--
-- REGOLE:
--  · vale per OGNI ruolo (utente, funzioni definer come `mcp_crea_per`, service role): a differenza del tetto dei 500 della 0071
--    (che salta le funzioni) qui lo spazio è dell'account comunque lo si riempia, anche dalla via MCP;
--  · un UPDATE che RIDUCE lo spazio, lo lascia uguale (ripristino dal Cestino, share_token, titolo) o un DELETE passano SEMPRE,
--    anche con l'account oltre il tetto: così l'utente può rimediare;
--  · pesa quanto il tetto per riga della 0071: octet_length(data::text) + thumbnail + venue_image.
--
-- RITORNO INDIETRO (in testa, come da regola):
--   drop trigger if exists stageplot_spazio_trg on public.stageplot_projects;
--   drop trigger if exists stageplot_spazio_del_trg on public.stageplot_projects;
--   drop function if exists public.stageplot_spazio_trg(), public.stageplot_spazio_del_trg(), public.stageplot_spazio_ricalcola(),
--                           public.stageplot_spazio_tetto(), public.stageplot_peso(jsonb, text, text);
--   drop table if exists public.stageplot_spazio;

-- UNA transazione esplicita: il lucchetto sui progetti (più sotto) vale solo dentro una transazione, e la CLI non ne apre una da sé.
begin;

-- il tetto, in UN solo punto (provvisorio: D2)
create or replace function public.stageplot_spazio_tetto()
returns bigint language sql immutable set search_path = '' as $$ select (300::bigint * 1024 * 1024) $$;

-- il peso di una riga: gli stessi tre campi dei vincoli della 0071 (la planimetria può essere text o jsonb: sempre ::text)
create or replace function public.stageplot_peso(p_data jsonb, p_thumbnail text, p_venue text)
returns bigint language sql immutable set search_path = '' as $$
  select octet_length(p_data::text)::bigint + coalesce(octet_length(p_thumbnail), 0) + coalesce(octet_length(p_venue), 0)
$$;

-- tetto e peso li chiamano solo le funzioni qui sotto (definer): nessun utente, nemmeno anon, le esegue (test 0095 delle RPC pubbliche)
revoke all on function public.stageplot_spazio_tetto(), public.stageplot_peso(jsonb, text, text) from public, anon, authenticated;
grant execute on function public.stageplot_spazio_tetto(), public.stageplot_peso(jsonb, text, text) to service_role;

-- il contatore: una riga per account. RLS accesa e NESSUNA policy, nessun permesso a anon/authenticated: lo tocca solo il trigger.
create table if not exists public.stageplot_spazio (
  user_id uuid primary key references auth.users(id) on delete cascade,
  bytes bigint not null default 0 check (bytes >= 0)
);
alter table public.stageplot_spazio enable row level security;
revoke all on public.stageplot_spazio from public, anon, authenticated;
-- come ogni tabella di public (test O3 del catalogo): i token OAuth dei connettori non passano, qualunque cosa si aggiunga un domani
drop policy if exists o3_oauth_nega on public.stageplot_spazio;
create policy o3_oauth_nega on public.stageplot_spazio as restrictive for all to authenticated
  using (not coalesce((select auth.jwt()) ? 'client_id', false)) with check (not coalesce((select auth.jwt()) ? 'client_id', false));

-- ricalcolo (anche come manutenzione se il contatore si disallineasse, p. es. dopo un TRUNCATE): solo service role / proprietario
create or replace function public.stageplot_spazio_ricalcola()
returns void language sql security definer set search_path = '' as $$
  insert into public.stageplot_spazio (user_id, bytes)
    select p.user_id, sum(public.stageplot_peso(p.data, p.thumbnail, p.venue_image::text))
    from public.stageplot_projects p group by p.user_id
  on conflict (user_id) do update set bytes = excluded.bytes;
$$;
revoke all on function public.stageplot_spazio_ricalcola() from public, anon, authenticated;
grant execute on function public.stageplot_spazio_ricalcola() to service_role;   -- il «revoke from public» la toglie anche a lei (regola del repo, test engines)

-- Avvio senza corse: i salvataggi aspettano (la tabella dei progetti si blocca in scrittura fino alla fine della migrazione, ~40 ms), così
-- il ricalcolo finale vede TUTTO e nessuna scrittura tra «ricalcolo» e «trigger» resta fuori dal conto.
lock table public.stageplot_projects in share row exclusive mode;

create or replace function public.stageplot_spazio_trg()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_nuovo bigint;
  v_vecchio bigint := 0;
  v_delta bigint;
  v_tot bigint;
  v_tetto bigint := public.stageplot_spazio_tetto();
begin
  if tg_op = 'UPDATE' then
    -- colonne che pesano invariate (ripristino dal Cestino, titolo, share_token): niente da contare
    if new.user_id is not distinct from old.user_id
       and new.data is not distinct from old.data
       and new.thumbnail is not distinct from old.thumbnail
       and new.venue_image::text is not distinct from old.venue_image::text then
      return new;
    end if;
    v_vecchio := public.stageplot_peso(old.data, old.thumbnail, old.venue_image::text);
    if new.user_id is distinct from old.user_id then
      -- la riga cambia proprietario: libera lo spazio del vecchio, e per il nuovo conta tutta
      update public.stageplot_spazio set bytes = greatest(0, bytes - v_vecchio) where user_id = old.user_id;
      v_vecchio := 0;
    end if;
  end if;
  v_nuovo := public.stageplot_peso(new.data, new.thumbnail, new.venue_image::text);
  v_delta := v_nuovo - v_vecchio;
  if v_delta = 0 then return new; end if;

  -- un solo comando atomico: due salvataggi dello stesso account in parallelo si mettono in fila sulla riga del contatore
  insert into public.stageplot_spazio as s (user_id, bytes) values (new.user_id, greatest(v_delta, 0))
    on conflict (user_id) do update set bytes = greatest(0, s.bytes + v_delta)
    returning s.bytes into v_tot;

  if v_delta > 0 and v_tot > v_tetto then
    raise exception using errcode = '54000',
      message = format('stageplot: spazio dell''account esaurito (%s MB): svuota il Cestino o togli le planimetrie che non usi',
                       v_tetto / (1024 * 1024));
  end if;
  return new;
end $$;
revoke all on function public.stageplot_spazio_trg() from public, anon, authenticated;
drop trigger if exists stageplot_spazio_trg on public.stageplot_projects;
create trigger stageplot_spazio_trg before insert or update on public.stageplot_projects
  for each row execute function public.stageplot_spazio_trg();

-- cancellazione definitiva (dal Cestino, retention, account eliminato): libera lo spazio
create or replace function public.stageplot_spazio_del_trg()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.stageplot_spazio
     set bytes = greatest(0, bytes - public.stageplot_peso(old.data, old.thumbnail, old.venue_image::text))
   where user_id = old.user_id;
  return old;
end $$;
revoke all on function public.stageplot_spazio_del_trg() from public, anon, authenticated;
drop trigger if exists stageplot_spazio_del_trg on public.stageplot_projects;
create trigger stageplot_spazio_del_trg after delete on public.stageplot_projects
  for each row execute function public.stageplot_spazio_del_trg();

-- partenza: i byte di oggi, Cestino compreso. DOPO i trigger e sotto il lucchetto: niente scrittura sfugge al conto
select public.stageplot_spazio_ricalcola();

commit;
