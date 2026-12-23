-- 0105 — «Professionisti in zona», lotto 2: interruttore della RACCOLTA delle schede (spento di serie).
--
-- Perché: il parere legale sul quesito dell'elenco (PROGETTO § 2.7) non è ancora arrivato, quindi la raccolta non si accende per tutti.
-- Cosa fa: una colonna nuova in `pro_config` (`raccolta_aperta`, falso di serie) e `pro_stato()` che la dice (`raccolta`: aperta per
-- me = interruttore acceso oppure il mio account è tra quelli in `anteprima`). Un trigger rifiuta la CREAZIONE di una scheda a chi
-- non ha la raccolta aperta (solo se chiama dall'API con un account; il lato server non è toccato): la pagina è statica e chiunque potrebbe chiamare l'API a mano. Modificare o cancellare la propria
-- scheda resta sempre possibile (chi ha una scheda può sempre toglierla).
-- Accendere la raccolta per tutti = una riga: `update public.pro_config set raccolta_aperta = true;` (con `db push` di Simone).
-- Idempotente.

alter table public.pro_config add column if not exists raccolta_aperta boolean not null default false;

create or replace function public.pro_raccolta_per(p_uid uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select c.raccolta_aperta or p_uid = any(coalesce(c.anteprima, '{}')) from public.pro_config c where c.id), false)
$$;
revoke all on function public.pro_raccolta_per(uuid) from public, anon, authenticated;
grant execute on function public.pro_raccolta_per(uuid) to service_role;

create or replace function public.pro_profili_solo_se_raccolta()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  /* solo chi chiama dall'API con un account (auth.uid() presente) è soggetto all'interruttore: gli inserimenti lato server
     (migrazioni, SQL di manutenzione, funzioni con la chiave di servizio) non passano da qui e non sono bloccati */
  if auth.uid() is not null and not public.pro_raccolta_per(new.user_id) then
    raise exception 'raccolta_chiusa' using errcode = 'P0001', hint = 'La raccolta delle schede non è ancora aperta.';
  end if;
  return new;
end $$;
revoke all on function public.pro_profili_solo_se_raccolta() from public, anon, authenticated;
drop trigger if exists pro_profili_raccolta_trg on public.pro_profili;
create trigger pro_profili_raccolta_trg before insert on public.pro_profili for each row execute function public.pro_profili_solo_se_raccolta();

-- pro_stato(): stesse regole di prima + `raccolta`
create or replace function public.pro_stato()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid(); c public.pro_config; n integer;
begin
  if uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  select * into c from public.pro_config where id;
  select count(*) into n from public.pro_profili where not in_pausa;
  return jsonb_build_object('ok', true,
    'aperta', coalesce(c.ricerca_aperta, false) or uid = any(coalesce(c.anteprima, '{}')),
    'raccolta', coalesce(c.raccolta_aperta, false) or uid = any(coalesce(c.anteprima, '{}')),
    'schede', case when n >= 10 then n else null end);
end $$;
revoke all on function public.pro_stato() from public, anon, authenticated;
grant execute on function public.pro_stato() to authenticated;
grant execute on function public.pro_stato() to service_role;
